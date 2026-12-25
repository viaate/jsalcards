"""The forecast highs the state test needs (snowlight.predict.state_highs): the days asked, the file
taken, what is written of a high that is not there, and a run that is stopped and goes on.

SYNTHETIC: every GRIB message, district and alert here is made up; no real forecast is read and no
closing is named."""

import hashlib
import json
from collections.abc import Mapping
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import httpx
import polars as pl
import pytest

from predict import world
from predict.test_after_storm import ADVISORY, COLD, WARNING, State
from predict.test_forecast_high import Host, kelvin
from snowlight.cli import main
from snowlight.predict import artifact, ndfd, state_highs, state_test_high
from snowlight.predict import forecast_history as history
from snowlight.predict.after_storm import LIMITS
from snowlight.predict.config import PIPELINE_ROOT
from snowlight.predict.situations import WeatherClass
from snowlight.predict.state_highs import HostError, Reader, Why, candidates

WED = date(2026, 1, 7)
THU = date(2026, 1, 8)
OLD = date(2019, 1, 23)  # NCEI's archive: a Wednesday
MISSOURI = ("2900001", "2900002", "2900003")


class Archive(Host):
    """Both history hosts: AWS's bucket, and NCEI's day folders from ``ncei_from`` on."""

    ncei_from = date(2018, 6, 1)
    down_for: str = ""

    def __init__(self) -> None:
        super().__init__()
        self.requests, self.bytes = 7, 2_000_000

    def get(self, url: str) -> bytes:
        if self.down_for and self.down_for in url:
            self.asked.append(url)
            raise ndfd.NdfdError("HTTP 503")
        if not url.startswith(ndfd.NCEI_ROOT):
            return super().get(url)
        self.asked.append(url)
        day = url.split("/")[-2]
        if day < f"{self.ncei_from:%Y%m%d}":
            raise ndfd.NotFoundError(f"HTTP 404 for {url}")
        rows = "".join(
            f'<dataset name="{name}" ID="x" urlPath="{ndfd.NCEI_DATASET}/{day}/{name}">'
            for key in self.files
            if (name := key.split("/")[-1]).split("_")[-1].startswith(day)
        )
        return f"<catalog>{rows}</catalog>".encode()

    def open(self, listed: ndfd.Listed) -> ndfd.Ranged:
        if self.down_for and self.down_for in listed.url:
            return self.no_answer
        self.opened.append(f"{listed.stamp:%Y%m%d%H%M}")
        name = listed.url.split("/")[-1]
        return ndfd.bytes_reader(next(v for k, v in self.files.items() if k.endswith(name)))

    def no_answer(self, offset: int, size: int) -> bytes:
        del offset, size
        raise ndfd.NdfdError("HTTP 503")

    def asked_open(self, listed: ndfd.Listed) -> ndfd.Ranged:
        return state_highs.asked(self.open)(listed)

    def opener(self) -> history.Opener:
        return self.open


def reader(archive: Archive) -> Reader:
    return Reader(
        state_highs.asked(archive.get),
        archive.asked_open,
        history.deciding_schools(world.directory(), world.model()),
        0.5,
    )


def alerts(*days: date, code: str = "MO") -> State:
    """Three made-up districts of the world's, each with an advisory on the day before each day."""
    state = State(code)
    for day in days:
        for leaid in MISSOURI:
            state.calls.setdefault(leaid, {})
            state.classes[leaid, day - timedelta(days=1)] = ADVISORY
    return state


# --- the days -------------------------------------------------------------------------------------


def test_the_days_asked_come_from_the_alerts_alone() -> None:
    a, b, c = MISSOURI
    monday = date(2025, 1, 13)
    state = State("MO")
    state.classes = {
        (a, monday): WARNING,  # Tuesday
        (b, monday): COLD,
        (b, monday + timedelta(days=1)): ADVISORY,  # its Tuesday has an alert of its own
        (c, monday): int(WeatherClass.TROPICAL),
        (c, monday - timedelta(days=3)): ADVISORY,  # Friday: asked of Monday, but that has one
        (a, monday - timedelta(days=3)): ADVISORY,  # the same
        (b, monday - timedelta(days=2)): ADVISORY,  # a Saturday is no school day
        (a, date(2024, 12, 19)): ADVISORY,  # the winter break comes after it
        (a, date(2020, 3, 3)): ADVISORY,  # the pandemic months
        (a, date(2015, 2, 3)): ADVISORY,  # before the first school year
        (a, date(2026, 11, 3)): ADVISORY,
        (a, date(2025, 2, 4)): ADVISORY,
    }
    state.left = {(a, date(2025, 2, 5))}  # its own alert was called off
    assert candidates(state.history(), LIMITS) == {
        monday + timedelta(days=1): (a,),
        monday + timedelta(days=2): (b,),
    }


# --- the reads ------------------------------------------------------------------------------------


def evenings(archive: Archive, day: date, tmp_path: Path) -> state_highs.Read:
    return state_highs.read_all(
        reader(archive),
        {day: (*MISSOURI, "4900005", "9999999")},
        state_highs.Part(tmp_path / f"{day}.json", "k"),
    )


def highs(read: state_highs.Read) -> dict[str, int | str | None]:
    return {leaid: why if high is None else high for leaid, _, high, why in read.rows()}


def test_the_nine_pm_file_s_high_on_each_district_s_clock(tmp_path: Path) -> None:
    """03:00Z is 9 PM in Missouri and 04:00Z in Utah. A file stamped 02:46Z counts at the first,
    and 03:46Z only at the second; the morning's never does."""
    archive = Archive()
    archive.put("202601070246", {WED: kelvin(31.0), THU: kelvin(50.0)})
    archive.put("202601070346", {WED: kelvin(28.0)})
    archive.put("202601071146", {WED: kelvin(60.0)})
    read = evenings(archive, WED, tmp_path)
    assert highs(read) == {**dict.fromkeys(MISSOURI, 31), "4900005": 28, "9999999": Why.NO_ZONE}
    assert read.unanswered == ()
    assert archive.opened == ["202601070246", "202601070346"]
    assert (one := read.evenings[WED, "America/Chicago"]).stamp == "2026-01-07T02:46Z"
    assert one.host == "aws"


def test_the_older_archive_is_read_the_same(tmp_path: Path) -> None:
    archive = Archive()
    archive.put("201901230246", {OLD: kelvin(20.0)})
    archive.put("201901230346", {OLD: kelvin(24.0)})
    read = evenings(archive, OLD, tmp_path)
    assert highs(read)["2900001"] == 20
    assert highs(read)["4900005"] == 24
    assert {one.host for (_, zone), one in read.evenings.items() if zone} == {"ncei"}
    assert all(url.startswith(ndfd.NCEI_ROOT) for url in archive.asked)
    assert len(archive.asked) == 1  # both evenings lie in one UTC day


def test_the_day_before_is_listed_only_where_it_can_matter(tmp_path: Path) -> None:
    """In summer time Missouri's 9 PM is 02:00Z: a file of 23:16Z the day before still counts."""
    day = date(2026, 3, 11)
    archive = Archive()
    archive.put("202603102316", {day: kelvin(30.0)})
    (tmp_path / "one").mkdir()
    assert highs(evenings(archive, day, tmp_path / "one"))["2900001"] == 30
    assert ["2026/03/10" in url for url in archive.asked] == [False, True]
    archive.put("202603110016", {day: kelvin(33.0)})
    archive.put("202603110116", {day: kelvin(35.0)})
    archive.asked.clear()
    assert highs(evenings(archive, day, tmp_path))["2900001"] == 35
    assert len(archive.asked) == 1


def test_an_archive_copy_counts_from_its_stamp(tmp_path: Path) -> None:
    """The bucket's own late files never count, but where it was filled all at once, the write time
    says when the archive was made."""
    archive = Archive()
    archive.put("202601070246", {WED: kelvin(31.0)}, late=30 * 24 * 60)
    assert highs(evenings(archive, WED, tmp_path))["2900001"] == Why.NO_FILE
    for minute in range(ndfd.ARCHIVE_FILL_MIN):
        name = f"20260107{5 + minute // 60:02d}{minute % 60:02d}"
        archive.put(name, {}, late=30 * 24 * 60 - minute)
    (tmp_path / "again").mkdir()
    assert highs(evenings(archive, WED, tmp_path / "again"))["2900001"] == 31


def test_a_high_that_is_not_there_has_its_reason(tmp_path: Path) -> None:
    archive = Archive()
    before = date(2017, 1, 11)
    assert set(highs(evenings(archive, before, tmp_path)).values()) == {Why.NO_ARCHIVE, Why.NO_ZONE}
    archive.put("202601070346", {WED: kelvin(31.0)})  # after Missouri's 9 PM
    assert highs(evenings(archive, WED, tmp_path))["2900001"] == Why.NO_FILE
    # The file before stands in for one that does not read; then neither reads.
    archive.put("202601080246", {date(2026, 1, 9): kelvin(31.0)})
    archive.put("202601080216", {THU: kelvin(33.0)})
    assert highs(evenings(archive, THU, tmp_path))["2900001"] == 33
    archive.files = dict.fromkeys(archive.files, b"not a file")
    (tmp_path / "again").mkdir()
    assert highs(evenings(archive, THU, tmp_path / "again"))["2900001"] == Why.NOT_READ


def test_a_value_the_grid_lacks_is_no_high(tmp_path: Path) -> None:
    archive = Archive()
    archive.put("202601070246", {WED: float("nan")})
    assert highs(evenings(archive, WED, tmp_path))["2900001"] == Why.NO_VALUE


# --- the command ----------------------------------------------------------------------------------


class Bench:
    def __init__(self, root: Path, archive: Archive, capsys: pytest.CaptureFixture[str]) -> None:
        self.root, self.archive, self.capsys = root, archive, capsys
        (root / "site").mkdir()
        (root / "site" / "meta.json").write_bytes(world.meta_bytes())
        (root / "site" / "points.bin").write_bytes(world.points_bytes())

    def run(self, *more: str, out: Path | None = None) -> tuple[int, str, str]:
        args = ["--state", "mo", "--weather", str(self.root / "MO" / "weather.parquet")]
        args += ["--out", str(out or self.root / "MO"), "--site-data", str(self.root / "site")]
        code = main(["predict", "state-highs", *args, *more])
        said = self.capsys.readouterr()
        return code, said.out, said.err

    def kept(self) -> Any:
        return json.loads((self.root / "MO" / "highs.json").read_text("utf-8"))


@pytest.fixture
def bench(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> Bench:
    archive = Archive()
    monkeypatch.setattr(state_highs, "fetcher", lambda: archive)
    monkeypatch.setattr(artifact, "load", world.model)
    alerts(date(2017, 1, 11), OLD, WED, THU).write(tmp_path)
    archive.put("201901230246", {OLD: kelvin(20.0)})
    archive.put("202601070246", {WED: kelvin(31.0)})
    archive.put("202601080246", {THU: kelvin(40.0)})
    return Bench(tmp_path, archive, capsys)


def table(root: Path) -> Mapping[date, set[int | str | None]]:
    found: dict[date, set[int | str | None]] = {}
    for _, day, high, why in pl.read_parquet(root / "MO" / "highs.parquet").iter_rows():
        found.setdefault(day, set()).add(why if high is None else high)
    return found


def test_the_command_writes_the_highs_and_why_there_is_none(bench: Bench) -> None:
    code, out, _ = bench.run()
    assert code == 0
    # Wednesday's own advisory (Thursday's day before) leaves it no row.
    assert table(bench.root) == {date(2017, 1, 11): {Why.NO_ARCHIVE}, OLD: {20}, THU: {40}}
    kept = bench.kept()
    data = (bench.root / "MO" / "highs.parquet").read_bytes()
    assert kept["sha256"] == hashlib.sha256(data).hexdigest()
    assert kept["rule_sha256"] == state_test_high.RULE_SHA256
    assert kept["district_days"] == {
        "2016-17": {Why.NO_ARCHIVE: 3}, "2018-19": {"read": 3}, "2025-26": {"read": 3},
    }  # fmt: skip
    assert kept["evenings"][0] == {
        "day": "2017-01-11", "zone": "America/Chicago", "districts": 3, "host": "ncei",
        "file": None, "why": Why.NO_ARCHIVE,
    }  # fmt: skip
    assert out.splitlines()[:2] == [
        "predict state-highs: MO: 9 district-days on 3 dates that could be a row; 7 requests, 2 MB"
        " in this run",
        f"  2016-17: {Why.NO_ARCHIVE} 3",
    ]
    assert not [leaid for leaid in MISSOURI if leaid in out]
    assert not (bench.root / "MO" / state_highs.PART).exists()
    # The scorer takes it, against the same alert history.
    found = state_test_high.read_highs(bench.root / "MO" / "highs.parquet", "MO")
    assert found.by_day[MISSOURI[0], THU] == 40
    assert found.by_day[MISSOURI[0], date(2017, 1, 11)] is None
    assert set(found.history) == {"weather.parquet", "weather-off.parquet", "weather-left.parquet"}


def test_a_run_the_archive_did_not_answer_writes_nothing_and_goes_on_later(bench: Bench) -> None:
    bench.archive.down_for = "20190123/YGUZ98"  # one file: its day still lists
    code, out, err = bench.run()
    assert (code, out) == (1, "")
    assert "no answer: the evening before 2019-01-23: HTTP 503" in err
    assert "1 reads got no answer, so no file was written: run it again" in err
    assert not (bench.root / "MO" / "highs.json").exists()
    assert (bench.root / "MO" / state_highs.PART).exists()
    asked, opened = len(bench.archive.asked), list(bench.archive.opened)
    bench.archive.down_for = ""
    assert bench.run()[0] == 0
    assert len(bench.archive.asked) == asked  # nothing is listed twice
    assert bench.archive.opened == [*opened, "201901230246"]
    assert table(bench.root)[OLD] == {20}


def test_a_day_that_does_not_list_is_no_answer_until_it_is_accepted(bench: Bench) -> None:
    bench.archive.down_for = "maxt/2026/01/08"
    code, _, err = bench.run()
    assert code == 1
    assert "no answer: the files of 2026-01-08: HTTP 503" in err
    assert bench.run("--accept-gaps")[0] == 0
    assert table(bench.root)[THU] == {Why.NO_ANSWER}
    assert bench.kept()["evenings"][-1]["why"] == Why.NO_ANSWER


def test_what_was_read_for_another_history_is_not_kept(bench: Bench) -> None:
    bench.archive.down_for = "maxt/2026/01/08"
    assert bench.run()[0] == 1
    asked = len(bench.archive.asked)
    alerts(OLD, THU).write(bench.root)
    bench.archive.down_for = ""
    assert bench.run()[0] == 0
    assert len(bench.archive.asked) > asked + 1
    assert set(table(bench.root)) == {OLD, THU}
    part = bench.root / "MO" / state_highs.PART
    part.write_text("not json", "utf-8")
    assert bench.run()[0] == 0


def test_the_files_never_go_into_the_repository(bench: Bench) -> None:
    code, out, err = bench.run(out=PIPELINE_ROOT / "data")
    assert (code, out) == (1, "")
    assert "inside the repository" in err
    (bench.root / "MO" / "weather.parquet").write_bytes(b"changed")
    code, _, err = bench.run()
    assert code == 1
    assert "changed since" in err


def test_the_client_names_no_contact_and_keeps_its_pace() -> None:
    made = state_highs.fetcher()
    assert made.client.headers["User-Agent"] == "snowlight-predict"
    (pace,) = made.client.event_hooks["request"]
    assert pace.gap >= 1  # type: ignore[attr-defined]
    made.client.close()


def test_a_missing_file_is_told_from_a_host_that_does_not_answer() -> None:
    def fail(error: Exception) -> None:
        raise error

    ask = state_highs.asked(fail)
    with pytest.raises(ndfd.NotFoundError):
        ask(ndfd.NotFoundError("404"))
    with pytest.raises(HostError, match="503"):
        ask(ndfd.NdfdError("503"))


class Asked:
    """An opener as the command wraps it."""

    def __init__(self, opener: history.Opener) -> None:
        self.opener = opener

    def __call__(self, listed: ndfd.Listed) -> ndfd.Ranged:
        return state_highs.asked(self.opener(listed))


def test_a_listed_file_that_is_gone_gives_way_to_the_one_before(tmp_path: Path) -> None:
    """Through the archive's own client: a 404 on the newest file is the host's answer, so the one
    before it is read, as on a pass; a 503 is no answer."""
    archive = Archive()
    archive.put("202601070216", {WED: kelvin(38.0)})
    archive.put("202601070246", {WED: kelvin(31.0)})
    for status, said in ((404, {38}), (503, {Why.NO_ANSWER})):

        def answer(request: httpx.Request, status: int = status) -> httpx.Response:
            name = request.url.path.rsplit("/", 1)[-1]
            if name.endswith("0246"):
                return httpx.Response(status)
            whole = next(body for key, body in archive.files.items() if key.endswith(name))
            first, last = (int(n) for n in request.headers["Range"][6:].split("-"))
            part = whole[first : last + 1]
            held = f"bytes {first}-{first + len(part) - 1}/{len(whole)}"
            return httpx.Response(206, content=part, headers={"Content-Range": held})

        with httpx.Client(transport=httpx.MockTransport(answer)) as client:
            opener = history.Fetcher(client, attempts=1, range_attempts=1).opener()
            asking = Reader(
                state_highs.asked(archive.get),
                Asked(opener),
                history.deciding_schools(world.directory(), world.model()),
                0.5,
            )
            part_file = state_highs.Part(tmp_path / f"{status}.json", "k")
            read = state_highs.read_all(asking, {WED: MISSOURI}, part_file)
        assert set(highs(read).values()) == said

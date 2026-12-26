"""When a pass publishes, and every way it stays dark."""

import gzip
import json
import time
from collections.abc import Collection, Mapping
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Literal

import httpx
import pytest

from predict import world
from snowlight.live.publishers import PublishError, blob_etag
from snowlight.predict import cli, frozen, learn, nbm, ndfd, parts
from snowlight.predict.alerts_live import UgcIndex
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_high import HighReader, ReadHighs
from snowlight.predict.forecast_values import Highs
from snowlight.predict.inputs import directory_from_files, read_local
from snowlight.predict.publish import (
    Dark,
    DarkError,
    Mode,
    State,
    blank_file,
    check_alert_age,
    check_budget,
    check_collapse,
    check_coverage,
    checked,
    content_digest,
    due,
    mode_of,
    stamp_file,
    upload,
)
from snowlight.predict.serve import DeployedDirectory, ServeModel
from snowlight.schemas.directory import DirectoryEdition, written_edition
from snowlight.schemas.predictions import Forecast, PredictionsFile
from snowlight.schemas.vocab import Reason, Status
from snowlight.sources.nws.alerts import ActiveFeed, parse_active

SETTINGS = world.CONFIG.serve
NOW = world.utc("2026-01-07T02:00:00")


class MemoryHost:
    """A host in memory; ``broken`` makes reads give other bytes."""

    def __init__(self, broken: bool = False) -> None:
        self.files: dict[str, bytes] = {}
        self.broken = broken
        self.writes = 0

    def read(self, key: str) -> bytes | None:
        found = self.files.get(key)
        return b"{}" if self.broken and found is not None else found

    def write(self, files: Mapping[str, bytes]) -> None:
        self.writes += 1
        self.files.update(files)


def feed(updated: str = "2026-01-07T01:55:00+00:00", alerts: int = 1) -> ActiveFeed:
    features = [
        world.feature(
            f"/O.NEW.KEAX.WS.W.{i:04d}.260107T0600Z-260108T0000Z/",
            ("MOZ028",),
            sent="2026-01-06T20:00:00+00:00",
            onset="2026-01-07T06:00:00+00:00",
            ends="2026-01-08T00:00:00+00:00",
        )
        for i in range(1, alerts + 1)
    ]
    return parse_active(world.feed_bytes(features, updated))


def make_pass(  # noqa: PLR0913 - every input a test may swap
    host: MemoryHost | None = None,
    *,
    mode: Mode = Mode.ON,
    alerts: ActiveFeed | None = None,
    directory: DeployedDirectory | None = None,
    config: PredictConfig | None = None,
    now: datetime = NOW,
) -> cli.Pass:
    lon, lat = world.lon_lat()

    def read_directory() -> DeployedDirectory:
        if directory is None:
            raise DarkError(Dark.EDITION, "test")
        return directory

    return cli.Pass(
        config=world.CONFIG if config is None else config,
        mode=mode,
        host=host,
        directory=read_directory,
        alerts=lambda: (alerts or feed(), True),
        ugcs=lambda _d: UgcIndex.build(lon, lat, world.ugc_areas()),
        zone_fallback=lambda _lon, _lat: None,
        model=world.model,
        state=State(),
        now=lambda: now,
        history=lambda _start, _end: [],
    )


def test_a_pass_publishes_then_waits_for_a_change_or_the_heartbeat(capsys: Any) -> None:
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    assert cli.one_pass(run) == 0
    key = "v1/predictions/latest.json"
    assert key in host.files
    published = PredictionsFile.from_json_bytes(host.files[key])
    assert published.generated_at == NOW
    assert len(published.districts) == 5
    # The same content a minute later: not uploaded again.
    run.now = lambda: NOW + timedelta(minutes=1)
    assert cli.one_pass(run) == 0
    assert host.writes == 1
    # The heartbeat (with a feed as fresh as ever).
    run.now = lambda: NOW + timedelta(minutes=31)
    run.alerts = lambda: (feed(updated="2026-01-07T02:30:00+00:00"), True)
    assert cli.one_pass(run) == 0
    assert host.writes == 2
    assert "uploaded v1/predictions/latest.json" in capsys.readouterr().out


def test_a_private_school_with_no_time_zone_is_said_on_every_pass(capsys: Any) -> None:
    # The first private school has no zone in the model and the point lookup finds none: its
    # today is unknown, so it gets no chance, and the pass says so rather than drop it quietly.
    committed = world.model()
    first = world.PRIVATE_IDS[0]
    private = dict(committed.private)
    private[first] = private[first].model_copy(update={"time_zone": None})
    changed = committed.model_copy(update={"private": private})
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    run.model = lambda: changed
    assert cli.one_pass(run) == 0
    published = PredictionsFile.from_json_bytes(host.files["v1/predictions/latest.json"])
    served = [entry.school for entry in published.schools]
    assert world.FIRST_PRIVATE not in served
    assert served == [world.FIRST_PRIVATE + 1, world.FIRST_PRIVATE + 2]
    found = capsys.readouterr()
    assert "2 private schools" in found.out
    assert "warning: 1 private schools of the contiguous states have no time zone" in found.err


def test_off_and_shadow() -> None:
    host = MemoryHost()
    assert cli.one_pass(make_pass(host, mode=Mode.OFF, directory=world.directory())) == 0
    assert host.files == {}
    assert cli.one_pass(make_pass(host, mode=Mode.SHADOW, directory=world.directory())) == 0
    # The shadow folder only: the file and the stamp every upload puts beside it.
    assert sorted(host.files) == [
        "v1-shadow/predictions/latest.json",
        "v1-shadow/predictions/stamp.json",
    ]
    assert mode_of(None) is Mode.OFF
    assert mode_of("on") is Mode.ON
    with pytest.raises(ValueError, match="maybe"):
        mode_of("maybe")


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"alerts": "stale"}, "alerts_stale"),
        ({"directory": None}, "edition_unreadable"),
        ({"coverage": True}, "coverage"),
        ({"broken": True}, "read_back"),
        ({"budget": True}, "size"),
    ],
)
def test_every_refusal_publishes_nothing(
    change: dict[str, Any], reason: str, capsys: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(time, "sleep", lambda _seconds: None)  # the read-back's waits
    host = MemoryHost(broken=bool(change.get("broken")))
    config = world.CONFIG
    if change.get("budget"):
        config = config.model_copy(
            update={"serve": SETTINGS.model_copy(update={"budget_raw_bytes": 100})}
        )
    directory: DeployedDirectory | None = world.directory()
    if "directory" in change:
        directory = None
    run = make_pass(
        host,
        alerts=feed(updated="2026-01-07T01:00:00+00:00") if change.get("alerts") else None,
        directory=directory,
        config=config,
    )
    if change.get("coverage"):
        bare = world.model()
        run.model = lambda: bare.model_copy(
            update={"districts": dict(list(bare.districts.items())[:4])}
        )
        run.zone_fallback = lambda _lon, _lat: "America/Denver"
    assert cli.one_pass(run) == cli.EXIT_DARK
    assert reason in capsys.readouterr().err
    if not change.get("broken"):
        assert host.files == {}


class LaggingHost(MemoryHost):
    """A host whose next ``behind`` reads of a file after a write give the bytes it held before
    (GitHub's API a second or two behind a branch it just moved)."""

    def __init__(self, behind: int) -> None:
        super().__init__()
        self.behind = behind
        self.lag: dict[str, tuple[int, bytes | None]] = {}

    def write(self, files: Mapping[str, bytes]) -> None:
        self.lag = {key: (self.behind, self.files.get(key)) for key in files}
        super().write(files)

    def read(self, key: str) -> bytes | None:
        left, before = self.lag.get(key, (0, None))
        if left == 0:
            return super().read(key)
        self.lag[key] = (left - 1, before)
        return before


class FailingReadHost(LaggingHost):
    """A :class:`LaggingHost` whose read of a file after its ``behind`` lagging reads fails (a
    502 on a read-back after the commit)."""

    def read(self, key: str) -> bytes | None:
        left, _before = self.lag.get(key, (-1, None))
        if left == 0:
            raise PublishError(f"read {key}: HTTP 502 (server)")
        return super().read(key)


def lagging_pass(
    behind: int, monkeypatch: pytest.MonkeyPatch, host: LaggingHost | None = None
) -> tuple[LaggingHost, cli.Pass, list[float], list[datetime]]:
    slept: list[float] = []
    monkeypatch.setattr(time, "sleep", slept.append)
    host = LaggingHost(behind) if host is None else host
    run = make_pass(host, directory=world.directory())
    notified: list[datetime] = []

    def notify(_made: PredictionsFile, _directory: DeployedDirectory, now: datetime) -> str:
        notified.append(now)
        return "notify: SYNTHETIC"

    run.notify = notify
    return host, run, slept, notified


@pytest.mark.parametrize(("behind", "waits"), [(0, []), (1, [2.0]), (3, [2.0, 4.0, 8.0])])
def test_a_read_back_that_meets_a_lagging_copy_tries_again_and_the_pass_publishes(
    behind: int, waits: list[float], monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    host, run, slept, notified = lagging_pass(behind, monkeypatch)
    assert cli.one_pass(run) == 0
    said = capsys.readouterr()
    assert "dark" not in said.err
    assert "predict: uploaded v1/predictions/latest.json" in said.out
    assert slept == waits  # a copy that answers at once is confirmed at once
    assert run.state.digest == content_digest(host.files["v1/predictions/latest.json"])
    assert run.state.uploaded_at == NOW
    assert notified == [NOW]  # the chance notifications run on the file the site shows


def test_a_read_back_that_never_matches_is_dark_and_says_each_read(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    host, run, slept, notified = lagging_pass(4, monkeypatch)
    assert cli.one_pass(run) == cli.EXIT_DARK
    sent = blob_etag(host.files["v1/predictions/latest.json"]).strip('"')[:12]
    assert capsys.readouterr().err.splitlines()[0] == (
        "predict: dark (read_back: v1/predictions/latest.json written, not confirmed "
        f"(4 reads, none the blob {sent} sent: no file, no file, no file, no file))"
    )
    assert slept == [2.0, 4.0, 8.0]
    assert run.state.digest is None
    assert run.state.uploaded_at is None
    assert notified == []


@pytest.mark.parametrize("stale", [0, 1])
def test_a_read_back_that_fails_after_the_commit_is_the_read_back_dark(
    stale: int, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    host, run, slept, notified = lagging_pass(stale, monkeypatch, FailingReadHost(stale))
    assert cli.one_pass(run) == cli.EXIT_DARK
    assert capsys.readouterr().err.splitlines()[0] == (
        "predict: dark (read_back: v1/predictions/latest.json written, not confirmed "
        "(read failed: read v1/predictions/latest.json: HTTP 502 (server)))"
    )
    assert "v1/predictions/latest.json" in host.files  # the file went up
    assert slept == [2.0] * stale  # no read is tried after a failed one
    assert run.state.uploaded_at is None
    assert notified == []


def held(state: State) -> int | None:
    return state.held_count


def test_an_alert_collapse_waits_for_the_next_pass() -> None:
    state = State(winter_alerts=60)
    with pytest.raises(DarkError, match="alert_collapse"):
        check_collapse(5, state, SETTINGS)
    assert held(state) == 5
    check_collapse(6, state, SETTINGS)  # the next pass confirms it
    assert state.winter_alerts == 6
    assert held(state) is None
    small = State(winter_alerts=40)
    check_collapse(0, small, SETTINGS)  # from 50 or fewer, no hold
    assert small.winter_alerts == 0
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    run.state = State(winter_alerts=80)
    assert cli.one_pass(run) == cli.EXIT_DARK
    assert host.files == {}
    assert cli.one_pass(run) == 0
    assert host.files


def test_the_small_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    slept: list[float] = []
    monkeypatch.setattr(time, "sleep", slept.append)
    check_alert_age(NOW, NOW, SETTINGS)
    with pytest.raises(DarkError, match="alerts_stale"):
        check_alert_age(None, NOW, SETTINGS)
    with pytest.raises(DarkError, match="coverage"):
        check_coverage(0.98, SETTINGS)
    check_coverage(0.99, SETTINGS)
    with pytest.raises(DarkError, match="invalid"):
        checked(b'{"schema_version": 1}')
    data = blank_file(world.STAMP, (date(2026, 1, 7), date(2026, 1, 8)), NOW)
    assert checked(data).districts == ()
    assert check_budget(data, SETTINGS) == len(gzip.compress(data, mtime=0))
    later = json.loads(data) | {"generated_at": "2026-01-07T03:00:00Z"}
    assert content_digest(data) == content_digest(json.dumps(later).encode())
    state = State(digest=content_digest(data), uploaded_at=NOW)
    assert not due(state, content_digest(data), NOW + timedelta(minutes=29), SETTINGS, grid=False)
    assert due(state, content_digest(data), NOW + timedelta(minutes=30), SETTINGS, grid=False)
    assert due(state, "other", NOW, SETTINGS, grid=False)
    with pytest.raises(DarkError, match="read_back"):
        upload(MemoryHost(broken=True), "v1/predictions/latest.json", data)
    assert slept == [2.0, 4.0, 8.0]
    kept = State.from_json(State(digest="x", uploaded_at=NOW, winter_alerts=3).as_json())
    assert kept.uploaded_at == NOW
    assert kept.winter_alerts == 3
    assert State.from_json({"memory": "nope"}).memory == []


def test_directory_files_must_be_the_deployed_edition(tmp_path: Path) -> None:
    meta, points = world.meta_bytes(), world.points_bytes()
    edition = written_edition(meta, points)
    directory, _meta = directory_from_files(edition, meta, points)
    assert directory.stamp == edition.stamp()
    other = DirectoryEdition(
        schema_version=1,
        generated_on=edition.generated_on,
        schools=edition.schools,
        districts=edition.districts,
        content_sha256="0" * 64,
    )
    with pytest.raises(DarkError, match="edition"):
        directory_from_files(other, meta, points)
    with pytest.raises(DarkError, match="edition"):
        directory_from_files(edition, meta, points[:-1])
    (tmp_path / "meta.json").write_bytes(meta)
    (tmp_path / "points.bin").write_bytes(points)
    assert read_local(tmp_path).stamp == edition.stamp()
    (tmp_path / "edition.json").write_bytes(other.to_json_bytes())
    with pytest.raises(DarkError, match="edition"):
        read_local(tmp_path)


def test_a_pass_reads_the_day_after_from_the_hosts_day_timeline() -> None:
    host = MemoryHost()
    host.files["v1/live/days/2026-01-06.json"] = world.timeline().to_json_bytes()
    host.files["v1/live/days/2026-01-05.json"] = b"{}"
    run = make_pass(host, directory=world.directory())
    built = run.serve_model(world.directory())
    closed = cli._closed_on(run, built)
    assert closed(date(2026, 1, 6)) == frozenset({1})
    # A file that does not validate is not "no closings": the pass would publish from fewer
    # inputs, so it goes dark (only a file the host does not hold means none).
    with pytest.raises(DarkError, match="day_file"):
        closed(date(2026, 1, 5))
    assert cli.one_pass(run) == cli.EXIT_DARK
    assert "v1/predictions/latest.json" not in host.files
    del host.files["v1/live/days/2026-01-05.json"]
    assert closed(date(2026, 1, 2)) is None  # none published
    assert cli._closed_on(make_pass(None, mode=Mode.OFF), built)(date(2026, 1, 6)) is None
    assert cli.one_pass(run) == 0


def test_the_day_after_counts_a_closing_with_no_reason_under_the_snapshot_s_alert_class() -> None:
    """SYNTHETIC: school 4 (district 3) closed with no reason named on Jan 6. It counts once the
    snapshot record the passes keep (the labels' own class) holds an alert class for district 3
    that day, taken at its snapshot; a class taken too early, or none, leaves it out."""
    host = MemoryHost()
    host.files["v1/live/days/2026-01-06.json"] = world.timeline().to_json_bytes()
    run = make_pass(host, directory=world.directory())
    built = run.serve_model(world.directory())
    assert cli._closed_on(run, built)(date(2026, 1, 6)) == frozenset({1})
    content = learn.content_key(built.directory)
    taken = dict.fromkeys(set(built.time_zone), "2026-01-06T02:30:00+00:00")
    run.state.snapshots = {
        "2026-01-06": {"content": content, "classes": "00010", "taken": taken},
    }
    assert cli._closed_on(run, built)(date(2026, 1, 6)) == frozenset({1, 3})
    early = dict.fromkeys(set(built.time_zone), "2026-01-05T20:00:00+00:00")
    run.state.snapshots = {
        "2026-01-06": {"content": content, "classes": "00010", "taken": early},
    }
    assert cli._closed_on(run, built)(date(2026, 1, 6)) == frozenset({1})
    run.state.snapshots = {
        "2026-01-06": {"content": content, "classes": "00000", "taken": taken},
    }
    assert cli._closed_on(run, built)(date(2026, 1, 6)) == frozenset({1})


def test_a_pass_says_how_its_day_after_was_counted(capsys: pytest.CaptureFixture[str]) -> None:
    """SYNTHETIC: one line says, for each day, the districts counted closed the school day
    before, how many by a closing that names a reason, for how many the day's class was known
    (none: the snapshot record does not hold the day) and the days served from a state's
    record, so a pass that fell back on reasons alone says so."""
    host = MemoryHost()
    host.files["v1/live/days/2026-01-06.json"] = world.timeline().to_json_bytes()
    run = make_pass(host, directory=world.directory())
    built = run.serve_model(world.directory())
    assert cli.one_pass(run) == 0
    lines = [line for line in capsys.readouterr().out.splitlines() if "day after:" in line]
    assert lines == [
        "predict: day after: 2026-01-06: 0 closed 2026-01-05 (0 naming a reason; classes known"
        " for 0 of 5), 0 from a state's record; 0 alert days from a state's record (0 after a"
        " day with no school); 0 alert days at the day after's floor; 2026-01-07: 1 closed"
        " 2026-01-06 (1 naming a reason; classes known for 0 of 5), 0 from a state's record; 0"
        " alert days from a state's record (0 after a day with no school); 0 alert days at the"
        " day after's floor"
    ]
    taken = dict.fromkeys(set(built.time_zone), "2026-01-06T04:30:00+00:00")
    again = make_pass(host, directory=world.directory())
    again.state.snapshots = {
        "2026-01-06": {
            "content": learn.content_key(built.directory), "classes": "00010", "taken": taken
        },
    }  # fmt: skip
    assert cli.one_pass(again) == 0
    made = PredictionsFile.from_json_bytes(host.files["v1/predictions/latest.json"])
    d = made.days.index(date(2026, 1, 7))
    recorded = sum(
        1
        for entry in made.districts
        if isinstance(item := entry.days[d], Forecast) and item.why.base.kind == "state_record"
    )
    lines = [line for line in capsys.readouterr().out.splitlines() if "day after:" in line]
    assert lines == [
        "predict: day after: 2026-01-06: 0 closed 2026-01-05 (0 naming a reason; classes known"
        " for 0 of 5), 0 from a state's record; 0 alert days from a state's record (0 after a"
        " day with no school); 0 alert days at the day after's floor; 2026-01-07: 2 closed"
        f" 2026-01-06 (1 naming a reason; classes known for 5 of 5), {recorded} from a state's"
        " record; 0 alert days from a state's record (0 after a day with no school); 0 alert"
        " days at the day after's floor"
    ]


def _after_a_closing(
    host: MemoryHost,
    highs: ReadHighs | None,
    config: PredictConfig | None = None,
    classes: str = "00010",
) -> cli.Pass:
    """SYNTHETIC: a pass whose host says districts 1 and 3 closed on Tuesday Jan 6, 3 alone under
    a winter alert (1 names a reason, but no alert covered it, unless ``classes``, a digit for each
    district, says so); no alert is out now."""
    host.files["v1/live/days/2026-01-06.json"] = world.timeline().to_json_bytes()
    run = make_pass(host, directory=world.directory(), config=config, alerts=feed(alerts=0))
    built = run.serve_model(world.directory())
    run.state.snapshots = {
        "2026-01-06": {
            "content": learn.content_key(built.directory), "classes": classes,
            "taken": dict.fromkeys(set(built.time_zone), "2026-01-06T04:30:00+00:00"),
        },
    }  # fmt: skip
    run.highs = highs
    return run


def _reads(high: int | None) -> ReadHighs:
    """A reader of ``high`` in every district it is asked for (``None``: nothing reads)."""

    def read(_model: ServeModel, wanted: Mapping[date, Collection[int]], _now: datetime) -> Highs:
        if high is None:
            return Highs()
        return Highs({day: dict.fromkeys(rows, high) for day, rows in wanted.items()})

    return read


def _half_an_hour_on(run: cli.Pass) -> None:
    now = run.now() + timedelta(minutes=30)
    updated = (now - timedelta(minutes=5)).isoformat()
    run.now, run.alerts = lambda: now, lambda: (feed(updated, alerts=0), True)


def _day_after_base(host: MemoryHost, district: int) -> Any:
    made = PredictionsFile.from_json_bytes(host.files["v1/predictions/latest.json"])
    item = made.districts[district].days[made.days.index(date(2026, 1, 7))]
    assert isinstance(item, Forecast)
    return item.why.base


def test_a_pass_asks_for_the_highs_of_the_districts_right_after_a_winter_closing_alone(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The read is asked for the one district-day the rule covers, and its high is served and
    counted in the pass's line. A pass with no such day, and one with the switch off, asks for
    nothing."""
    on = world.day_after_high(world.CONFIG)
    asked: list[dict[date, frozenset[int]]] = []

    def read(_model: ServeModel, wanted: Mapping[date, Collection[int]], _now: datetime) -> Highs:
        asked.append({day: frozenset(rows) for day, rows in wanted.items()})
        return Highs({day: dict.fromkeys(rows, 25) for day, rows in wanted.items()})

    host = MemoryHost()
    assert cli.one_pass(_after_a_closing(host, read, on)) == 0
    assert asked == [{date(2026, 1, 7): frozenset({3})}]
    base = _day_after_base(host, 3)
    assert (base.kind, base.points, base.high) == ("after_high", 49, 25)
    assert _day_after_base(host, 1).kind != "after_high"
    said = capsys.readouterr().out
    assert "; 1 by the day's forecast high (0 not read) and 0 alert days held up by it" in said
    asked.clear()
    quiet = make_pass(MemoryHost(), directory=world.directory(), config=on)
    quiet.highs = read
    assert cli.one_pass(quiet) == 0
    off = _after_a_closing(MemoryHost(), read, world.day_after_lent(world.CONFIG, "alert_days"))
    assert cli.one_pass(off) == 0
    assert asked == []


@pytest.mark.parametrize(
    ("leaid", "flat_asks"),
    [
        ("2900001", None),
        ("2100004", None),
        ("5400004", frozenset({1})),
        ("3900004", frozenset({1})),
    ],
    ids=["missouri", "kentucky", "west virginia", "ohio"],
)
def test_no_high_is_asked_for_a_state_at_the_flat_number(
    monkeypatch: pytest.MonkeyPatch, leaid: str, flat_asks: frozenset[int] | None
) -> None:
    """SYNTHETIC: districts 1 (of ``leaid``) and 3 (Missouri) both closed under a winter alert.
    Both are asked for as shipped; with ``mo_ky`` flat, no district of Missouri or Kentucky is, so
    a pass with no other such day asks for nothing."""
    monkeypatch.setattr(world, "DISTRICTS", (world.DISTRICTS[0], leaid, *world.DISTRICTS[2:]))
    monkeypatch.setitem(world.ZONES, leaid, world.ZONES["2900001"])
    asked: list[frozenset[int]] = []

    def read(_model: ServeModel, wanted: Mapping[date, Collection[int]], _now: datetime) -> Highs:
        asked.extend(frozenset(rows) for rows in wanted.values())
        return Highs({day: dict.fromkeys(rows, 25) for day, rows in wanted.items()})

    def asks(mo_ky: float | Literal["flat"]) -> list[frozenset[int]]:
        asked.clear()
        config = world.day_after_high(world.CONFIG, "mo", "ky", mo_ky=mo_ky)
        host = MemoryHost()
        assert cli.one_pass(_after_a_closing(host, read, config, classes="01010")) == 0
        kind = "state_record" if mo_ky == "flat" else "after_high"
        assert _day_after_base(host, 3).kind == kind
        return list(asked)

    assert asks(0) == asks(0.9) == [frozenset({1, 3})]
    assert asks("flat") == ([] if flat_asks is None else [flat_asks])


def test_a_high_that_does_not_read_never_holds_up_a_pass(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The pass serves Missouri's flat number and warns; the next pass keeps the last good high
    of the same day when its own read fails."""
    on = world.day_after_high(world.CONFIG)

    def broken(_model: ServeModel, _wanted: object, _now: datetime) -> Highs:
        raise RuntimeError("the bucket is gone")

    host = MemoryHost()
    run = _after_a_closing(host, broken, on)
    assert cli.one_pass(run) == 0
    base = _day_after_base(host, 3)
    assert (base.kind, base.points, base.high) == ("after_high", 32, None)
    said = capsys.readouterr()
    assert "day after: RuntimeError: no forecast high read this pass" in said.err
    assert "the bucket is gone" not in said.err
    assert "; 1 by the day's forecast high (1 not read)" in said.out
    run.highs = lambda _model, wanted, _now: Highs(
        {day: dict.fromkeys(rows, 40) for day, rows in wanted.items()}
    )
    _half_an_hour_on(run)
    assert cli.one_pass(run) == 0
    assert (_day_after_base(host, 3).points, _day_after_base(host, 3).high) == (18, 40)
    run.highs = lambda _model, _wanted, _now: Highs(problems=("Jan 7: nothing listed",))
    _half_an_hour_on(run)
    assert cli.one_pass(run) == 0
    assert (_day_after_base(host, 3).points, _day_after_base(host, 3).high) == (18, 40)
    assert "day after: Jan 7: nothing listed" in capsys.readouterr().err


def test_the_frozen_record_keeps_the_high_and_the_rule_s_unrounded_chance(tmp_path: Path) -> None:
    """The evening's record of such a day: what January is judged on."""
    on = world.day_after_high(world.CONFIG)
    day, now = date(2026, 1, 7), NOW + timedelta(minutes=8)
    for high, chance in ((38, 0.2413), (None, 0.3249)):
        run = _after_a_closing(MemoryHost(), _reads(high), on)
        run.frozen = tmp_path / str(high)
        run.now, run.alerts = lambda: now, lambda: (feed("2026-01-07T02:05:00+00:00", 0), True)
        assert cli.one_pass(run) == 0
        found = {row.leaid: row for row in frozen.rows(day, day, run.frozen)[day].rows}
        kept = found.pop(world.DISTRICTS[3])
        assert (kept.base, kept.situation, kept.high) == ("after_high", "none_after", high)
        assert kept.served
        assert kept.p_raw == pytest.approx(chance, abs=5e-5)
        assert found
        assert {row.high for row in found.values()} == {None}


def test_the_reader_of_the_highs_is_made_only_while_its_switch_is_on() -> None:
    assert cli._high_reader(world.day_after_lent(world.CONFIG, "alert_days")) is None
    assert isinstance(cli._high_reader(world.day_after_high(world.CONFIG)), HighReader)


def test_a_silent_host_holds_the_read_of_the_highs_no_longer_than_its_seconds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Every try waits at most the seconds left when it starts: 10 of 15 the first time, then 5."""
    clock, waits = [0.0], list[float]()

    def silent(request: httpx.Request) -> httpx.Response:
        limits = request.extensions["timeout"]
        assert limits["connect"] <= 5.0
        waits.append(limits["read"])
        clock[0] += limits["read"]
        raise httpx.ReadTimeout("silent", request=request)

    client = httpx.Client(transport=httpx.MockTransport(silent))
    monkeypatch.setattr(nbm, "bounded_client", lambda *_, **__: client)
    monkeypatch.setattr(time, "sleep", lambda _: None)
    read = cli._high_reader(world.day_after_high(world.CONFIG))
    assert isinstance(read, HighReader)
    read.budget.clock = lambda: clock[0]
    read.budget.start()
    with pytest.raises(ndfd.NdfdError, match="silent"):
        read.get("https://example.com/")
    with pytest.raises(ndfd.NdfdError, match="15 s of forecast reads are up"):
        read.get("https://example.com/")
    assert waits == [10.0, 5.0]


def test_the_waits_between_the_tries_for_a_high_end_with_its_seconds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A host that answers 503 half a second before the time is up is waited on for that half
    second, not for the whole second between two tries, and is not asked again."""
    clock, slept, asked = [0.0], list[float](), list[str]()

    def busy(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        clock[0] += 14.5
        return httpx.Response(503)

    def sleep(seconds: float) -> None:
        slept.append(seconds)
        clock[0] += seconds

    client = httpx.Client(transport=httpx.MockTransport(busy))
    monkeypatch.setattr(nbm, "bounded_client", lambda *_, **__: client)
    monkeypatch.setattr(time, "sleep", sleep)
    read = cli._high_reader(world.day_after_high(world.CONFIG))
    assert isinstance(read, HighReader)
    read.budget.clock = lambda: clock[0]
    read.budget.start()
    with pytest.raises(ndfd.NdfdError, match="15 s of forecast reads are up"):
        read.get("https://example.com/")
    assert slept == [0.5]
    assert len(asked) == 1


def test_a_pass_counts_a_closing_the_morning_saw_though_its_line_went_dark(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """SYNTHETIC: the pass reads each school's status at the morning read's end (09:30, the
    labels' read window) as well as at the day's last change: district 2's school and private
    school 7 closed for snow at 05:00 and went dark at 18:00, when the source swapped the day's
    line for the next day's. Both had the day off, and the pass's line counts the district."""
    host = MemoryHost()
    snow = Reason.WINTER_STORM
    host.files["v1/live/days/2026-01-06.json"] = world.changes_timeline({
        2: ((300, Status.CLOSED, snow), (1080, None, None)),
        7: ((300, Status.CLOSED, snow), (1080, None, None)),
    }).to_json_bytes()  # fmt: skip
    run = make_pass(host, directory=world.directory())
    built = run.serve_model(world.directory())
    assert cli._closed_on(run, built)(date(2026, 1, 6)) == frozenset({2})
    assert cli._closed_on(run, built, private=True)(date(2026, 1, 6)) == frozenset({7})
    assert cli.one_pass(run) == 0
    lines = [line for line in capsys.readouterr().out.splitlines() if "day after:" in line]
    assert len(lines) == 1
    assert "2026-01-07: 1 closed 2026-01-06 (1 naming a reason;" in lines[0]


def test_the_stamp_is_made_from_the_file_s_own_bytes() -> None:
    days = (date(2026, 1, 7), date(2026, 1, 8))
    empty = blank_file(world.STAMP, days, NOW)
    assert stamp_file(empty) == (
        b'{"districts":0,"generated_at":"2026-01-07T02:00:00Z","schema_version":1}\n'
    )
    host = MemoryHost()
    assert cli.one_pass(make_pass(host, directory=world.directory())) == 0
    assert stamp_file(host.files["v1/predictions/latest.json"]) == (
        b'{"districts":5,"generated_at":"2026-01-07T02:00:00Z","schema_version":1}\n'
    )
    for cut in (b"", b"{"):
        with pytest.raises(json.JSONDecodeError):
            stamp_file(cut)
    for other in (
        b"[]",
        b'{"districts":[]}',
        b'{"generated_at":7,"districts":[]}',
        b'{"generated_at":"2026-01-07T02:00:00Z","districts":5}',
    ):
        with pytest.raises(ValueError, match="not a predictions file"):
            stamp_file(other)
    with pytest.raises(ValueError, match="does not parse"):
        stamp_file(b"[" * 200_000)


def test_an_upload_gives_the_host_the_file_and_its_stamp_in_one_write() -> None:
    key, beside_it = "v1/predictions/latest.json", "v1/predictions/stamp.json"
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    assert cli.one_pass(run) == 0
    assert host.writes == 1
    # The parts of the file go up with it (test_parts.py).
    parts_up = {f"v1/predictions/{name}" for name in parts.NAMES}
    assert set(host.files) == {key, beside_it, *parts_up}
    assert host.files[beside_it] == stamp_file(host.files[key])
    first = json.loads(host.files[beside_it])
    assert first == {"districts": 5, "generated_at": "2026-01-07T02:00:00Z", "schema_version": 1}
    # The heartbeat: a new file and a new stamp, again in one write, with the same instant.
    run.now = lambda: NOW + timedelta(minutes=31)
    run.alerts = lambda: (feed(updated="2026-01-07T02:30:00+00:00"), True)
    assert cli.one_pass(run) == 0
    assert host.writes == 2
    served = json.loads(host.files[key])
    assert json.loads(host.files[beside_it])["generated_at"] == served["generated_at"]
    assert served["generated_at"] == "2026-01-07T02:31:00Z"
    # The shadow folder gets its own stamp beside its own file.
    shadow = MemoryHost()
    assert cli.one_pass(make_pass(shadow, mode=Mode.SHADOW, directory=world.directory())) == 0
    assert set(shadow.files) == {
        "v1-shadow/predictions/latest.json",
        "v1-shadow/predictions/stamp.json",
    }


def test_a_stamp_that_cannot_be_made_never_touches_the_pass(
    monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    assert cli._stamp("v1/predictions/latest.json", b"not a file") == {}
    assert capsys.readouterr().err.count("no stamp this pass (JSONDecodeError)") == 1
    plain = MemoryHost()
    assert cli.one_pass(make_pass(plain, directory=world.directory())) == 0

    def broken(_data: bytes) -> bytes:
        raise ZeroDivisionError

    monkeypatch.setattr(cli, "stamp_file", broken)
    host = MemoryHost()
    assert cli.one_pass(make_pass(host, directory=world.directory())) == 0
    # The file and its parts went up, with no stamp.
    del plain.files["v1/predictions/stamp.json"]
    assert len(plain.files) == 1 + len(parts.NAMES)
    assert host.files == plain.files
    assert host.writes == 1
    assert capsys.readouterr().err.count("no stamp this pass (ZeroDivisionError)") == 1

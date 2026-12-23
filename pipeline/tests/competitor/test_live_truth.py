"""What the boards' truth calls an open day: a status taken back, a morning nobody read, and a
day the live host has let go of (every value made up: no real district, school or day)."""

import argparse
import json
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import polars as pl
import pytest

from competitor import test_places_truth as fixtures
from competitor.test_leaderboard import _c_file
from competitor.test_pass import _index, _world, _zips
from snowlight.competitor import (
    blend,
    cli,
    fair,
    leaderboard,
    leadtime,
    pairs,
    places,
    trial_board,
    trial_issue,
    truth,
)
from snowlight.competitor.pairs import Issue, PairFile
from snowlight.competitor.truth import Outcome
from snowlight.live.publishers import DirPublisher
from snowlight.predict import morning_reads
from snowlight.predict.config import PredictConfig
from snowlight.predict.morning_reads import MorningReads
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.vocab import Status

LABELS = PredictConfig.load().labels
A, B = 0, 1  # district 0 has two eligible schools (4, 5), district 1 three (0, 1, 2)
LEAIDS = ("2700001", "3600001")
MON, TUE, WED = date(2027, 1, 4), date(2027, 1, 5), date(2027, 1, 6)
CLOSED = [(300, Status.CLOSED)]
BACK = [(300, Status.CLOSED), (400, None)]  # taken back at 06:40

type Changes = Mapping[int, Sequence[tuple[int, Status | None]]]


def showing(day: date, changes: Changes) -> DayTimeline:
    return fixtures._dark(dict(sorted(changes.items())), day.isoformat())


def over(
    timelines: Mapping[date, DayTimeline],
    reads: MorningReads | None = None,
    now: str = "2027-01-20T12:00:00Z",
    listed: Iterable[date] | None = None,
) -> cli.LiveDays:
    """The host's days at ``now``, its index listing ``listed`` (every timeline's by default)."""
    days = sorted(timelines if listed is None else listed, reverse=True)
    index = _index([(d.isoformat(), True) for d in days], now)
    return cli.live_days(
        index, timelines.get, fixtures._directory(), reads, datetime.fromisoformat(now)
    )


def did(days: cli.LiveDays, day: date) -> dict[int, Outcome]:
    return dict(cli._outcomes_of(days, fixtures._directory())(day))


def read_on(*entries: tuple[date, Sequence[str]]) -> MorningReads:
    found = MorningReads.empty()
    for day, leaids in entries:
        found = found.with_day(day, leaids)
    return found


# --- a status taken back --------------------------------------------------------------------------


def test_a_district_with_a_status_taken_back_is_never_open() -> None:
    schools = truth.district_schools(fixtures._directory())
    day = date(2026, 12, 7)
    carried = {A: day, B: day}
    # A line of district 0 taken back before 9:30, and one of a school no district counts (3).
    told = truth.told(showing(day, {3: BACK, 4: BACK}), LABELS)
    assert told.taken_back == {3, 4}
    assert told.shown == {}
    read = truth.outcomes({}, schools, day, carried)
    assert read == {A: Outcome.OPEN, B: Outcome.OPEN}  # as the boards read it until now
    found = truth.outcomes(told.shown, schools, day, carried, taken_back=told.taken_back)
    assert found == {B: Outcome.OPEN}
    # It is unknown, not closed; and a closing its other schools still show stands.
    told = truth.told(showing(day, {4: BACK, 5: CLOSED}), LABELS)
    found = truth.outcomes(told.shown, schools, day, carried, taken_back=told.taken_back)
    assert found == {A: Outcome.NO_SCHOOL, B: Outcome.OPEN}


def test_every_board_leaves_out_a_district_whose_status_was_taken_back() -> None:
    before, day = date(2026, 12, 4), date(2026, 12, 7)
    shown = {before: showing(before, {4: CLOSED, 5: CLOSED})}
    later = date(2026, 12, 8)
    shown[later] = showing(later, {4: CLOSED, 5: CLOSED})
    quiet = over({**shown, day: showing(day, {3: CLOSED})}, now="2026-12-10T12:00:00Z")
    back = over({**shown, day: showing(day, {3: CLOSED, 4: BACK})}, now="2026-12-10T12:00:00Z")
    assert did(quiet, day) == {A: Outcome.OPEN}
    assert did(back, day) == {}
    # The fair board counts it among the rows it leaves out because a line was taken down.
    world = _world(fixtures._predictions())
    zips = _zips(world)
    pair = replace(cli.pair_for(world, zips, date(2026, 12, 8), Issue.MORNING), day=day)
    lists = fair.Lists({"gray-made": frozenset({LEAIDS[A]})}, 2026)
    files = {(day, "morning"): _c_file(day, "morning", [(A, 70)], world.directory.stamp())}
    files[(day, "morning")] = replace(
        files[(day, "morning")],
        rows=(replace(files[(day, "morning")].rows[0], leaid=LEAIDS[A]),),
    )
    trialed = trial_board.Result(c_files=files)
    for days, rows, left in ((quiet, 1, 0), (back, 0, 1)):
        key = cli.fair_board(None, [pair], days, world.directory, zips, trialed, lambda: lists)
        assert key is not None
        for choice in ("fair", "lists", "every", "board"):
            assert key["sets"]["trial"][choice]["rows"] == rows, choice
        assert key["left_out"]["trial"] == {"dark": left, "part": 0}


# --- a morning nobody read ------------------------------------------------------------------------


CARRIED = {  # both districts shown on two days that are over
    date(2026, 12, 10): showing(date(2026, 12, 10), {4: CLOSED, 5: CLOSED, 0: CLOSED}),
    date(2026, 12, 11): showing(date(2026, 12, 11), {4: CLOSED, 5: CLOSED, 0: CLOSED}),
}


def test_from_the_first_day_open_needs_a_whole_read_that_morning() -> None:
    quiet = {**CARRIED, MON: showing(MON, {3: CLOSED}), TUE: showing(TUE, {4: CLOSED, 5: CLOSED})}
    days = over(quiet, read_on((MON, [LEAIDS[B]]), (TUE, [])))
    assert {MON, TUE} <= days.final
    assert did(days, MON) == {B: Outcome.OPEN}  # district 0 is unknown: nobody read its list
    # A closing needs no read: a list said it.
    assert did(days, TUE) == {A: Outcome.NO_SCHOOL}
    # A district the file names and this directory does not is nobody's.
    odd = over(quiet, read_on((MON, [LEAIDS[A], "9900001"]), (TUE, [])))
    assert did(odd, MON) == {A: Outcome.OPEN}


def test_a_day_before_the_first_keeps_the_reading_it_had() -> None:
    day = date(2026, 12, 14)
    assert day < morning_reads.FIRST_DAY
    quiet = {**CARRIED, day: showing(day, {3: CLOSED})}
    for reads in (None, MorningReads.empty(), read_on((MON, [LEAIDS[A]]))):
        days = over(quiet, reads)
        assert days.read_on(day) is None
        assert day in days.final
        assert did(days, day) == {A: Outcome.OPEN, B: Outcome.OPEN}


@pytest.mark.parametrize("quiet_day", ["listed", "nothing shown"])
def test_a_day_with_no_entry_waits_72_hours_and_then_calls_nobody_open(
    quiet_day: str, capsys: pytest.CaptureFixture[str]
) -> None:
    timelines = {**CARRIED, TUE: showing(TUE, {4: CLOSED, 5: CLOSED})}
    if quiet_day == "listed":
        timelines[MON] = showing(MON, {3: CLOSED})
    reads = read_on((TUE, LEAIDS))
    # Monday is over everywhere on Tuesday at 10:00 UTC: it waits until Friday at 10:00, as
    # Wednesday, on which no list showed anything, waits until Sunday.
    waits = over(timelines, reads, "2027-01-08T09:59:00Z")
    assert waits.waiting == {MON, WED}
    assert MON not in waits.final | waits.other_final | waits.gone
    assert TUE in waits.final
    assert "2027-01-04 waits for the list of districts read that morning" in capsys.readouterr().out
    ends = over(timelines, reads, "2027-01-08T10:00:00Z")
    assert ends.waiting == {WED}
    assert MON in ends.final
    assert ends.read_on(MON) == frozenset()
    assert did(ends, MON) == {}
    assert "never came: none counts as open" in capsys.readouterr().out
    # An entry that comes late still counts.
    late = over(timelines, reads.with_day(MON, [LEAIDS[A]]), "2027-01-14T10:00:00Z")
    assert did(late, MON) == {A: Outcome.OPEN}


def test_no_file_at_all_never_gives_an_open_day() -> None:
    quiet = {**CARRIED, MON: showing(MON, {3: CLOSED}), TUE: showing(TUE, {3: CLOSED})}
    days = over(quiet, None)
    assert did(days, MON) == did(days, TUE) == {}
    # Nor does a LiveDays made by hand with no word of who was read.
    bare = cli.LiveDays(timelines=quiet, final=frozenset(quiet))
    assert did(bare, MON) == {}
    assert did(replace(bare, read={MON: frozenset({A})}), MON) == {A: Outcome.OPEN}


def test_the_job_reads_the_file_from_the_public_copy_and_stops_where_it_does_not_read(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    world = _world(fixtures._predictions())
    index = _index([("2027-01-04", True)], "2027-01-06T12:00:00Z")
    monday = showing(MON, {4: CLOSED, 5: CLOSED})
    files: dict[str, bytes] = {
        cli.PREDICTIONS_KEY: json.dumps(fixtures._predictions()).encode(),
        "v1/live/days/index.json": index.model_dump_json().encode(),
        "v1/live/days/2027-01-04.json": monday.model_dump_json().encode(),
        "v1/predictions/morning-reads.json": b"{",
    }

    class Public:
        def get(self, url: str) -> bytes:
            key = url.removeprefix("https://live.invalid/")
            if key not in files:
                raise blend.MissingFileError(key)
            return files[key]

    class Clock(datetime):
        @classmethod
        def now(cls, tz: Any = None) -> Any:
            return datetime(2027, 1, 6, 12, tzinfo=tz)

    store = DirPublisher(tmp_path / "host")
    monkeypatch.setattr(cli, "_http", Public)
    monkeypatch.setattr(cli, "_store", lambda _args, _http: store)
    monkeypatch.setattr(cli, "_directory", lambda _args: world.directory)
    monkeypatch.setattr(cli, "predictions_history", lambda _http, _token: NoVersions())
    monkeypatch.setattr(cli, "datetime", Clock)
    monkeypatch.setattr(places, "load_zctas", lambda: world.zctas)
    args = argparse.Namespace(
        live_root="https://live.invalid/", frame=None, backtest=tmp_path / "none", out=tmp_path
    )
    with pytest.raises(SystemExit, match="nothing done this run"):
        cli.run_score(args)
    assert not (tmp_path / "host").exists()  # nothing written
    # Without it the day waits; with it the day is scored.
    del files["v1/predictions/morning-reads.json"]
    assert cli.run_score(args) == 0
    assert "2027-01-04 waits" in capsys.readouterr().out
    files["v1/predictions/morning-reads.json"] = read_on((MON, LEAIDS)).to_bytes()
    assert cli.run_score(args) == 0
    assert "2027-01-04 waits" not in capsys.readouterr().out
    assert store.read(pairs.SCOREBOARD_KEY) is not None


def test_a_planned_day_off_waits_for_nothing() -> None:
    planned = date(2027, 1, 18)  # Martin Luther King Jr. Day
    days = over({**CARRIED, planned: showing(planned, {3: CLOSED})}, None, "2027-01-19T12:00:00Z")
    assert planned in days.final
    assert planned not in days.waiting
    assert did(days, planned) == {}


def test_a_waiting_day_holds_the_trial_s_rule_and_a_closing_waits_with_it() -> None:
    shut = {**CARRIED, MON: showing(MON, {4: CLOSED, 5: CLOSED})}
    waits = over(shut, None, "2027-01-06T12:00:00Z")
    assert MON not in cli.over_for_the_trial(waits, {})
    ends = over(shut, None, "2027-01-08T12:00:00Z")
    assert MON in cli.over_for_the_trial(ends, {})
    assert did(ends, MON) == {A: Outcome.NO_SCHOOL}


def _fair_run(
    day: date, days: cli.LiveDays, held: bytes | None = None, *, earlier: bool = False
) -> dict[str, Any]:
    """The fair board of one quiet day, district 0 on a past list (or only shown earlier)."""
    world = _world(fixtures._predictions())
    zips = _zips(world)
    pair = replace(cli.pair_for(world, zips, date(2026, 12, 8), Issue.MORNING), day=day)
    names = frozenset() if earlier else frozenset({LEAIDS[A]})
    lists = fair.Lists({"gray-made": names}, 2026)
    made = _c_file(day, "morning", [(A, 70)], world.directory.stamp())
    made = replace(made, rows=(replace(made.rows[0], leaid=LEAIDS[A]),))
    trialed = trial_board.Result(c_files={(day, "morning"): made})
    key = cli.fair_board(held, [pair], days, world.directory, zips, trialed, lambda: lists)
    assert key is not None
    return key


@pytest.mark.parametrize("earlier", [False, True])
@pytest.mark.parametrize("shut", [False, True])
def test_the_fair_choice_asks_who_was_read_for_both_its_parts(*, earlier: bool, shut: bool) -> None:
    # The same test for a closing and a quiet day, on a past list or shown on an earlier day.
    shown = showing(MON, {4: CLOSED, 5: CLOSED} if shut else {3: CLOSED})
    timelines = {**CARRIED, MON: shown}
    rows = {}
    for name, reads in (
        ("read", read_on((MON, [LEAIDS[A]]))),
        ("not read", read_on((MON, [LEAIDS[B]]))),
        ("no entry", None),
    ):
        key = _fair_run(MON, over(timelines, reads), earlier=earlier)
        rows[name] = key["sets"]["trial"]["fair"]["rows"]
        assert key["days"][-1]["listed"] is (name != "no entry")
        assert key["sets"]["trial"]["every"]["rows"] == 1  # the check beside it asks nobody
        # The present boards' own choice is what they score: a closing needs no read.
        assert key["sets"]["trial"]["board"]["rows"] == int(shut or name == "read")
    assert rows == {"read": 1, "not read": 0, "no entry": 0}


def test_the_lists_typed_by_hand_end_where_the_file_begins(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Before the first day a list known to go unread is out by hand; from it on, only the file says.
    monkeypatch.setattr(fair, "UNREAD_LISTS", (("gray-", date(2026, 12, 1), date(2027, 6, 30)),))
    last = date(2026, 12, 14)
    before = over({**CARRIED, last: showing(last, {3: CLOSED})})
    assert _fair_run(last, before)["sets"]["trial"]["fair"] == {"rows": 0}
    assert _fair_run(last, before)["days"][-1]["listed"] is None
    after = over({**CARRIED, MON: showing(MON, {3: CLOSED})}, read_on((MON, [LEAIDS[A]])))
    assert _fair_run(MON, after)["sets"]["trial"]["fair"]["rows"] == 1


def test_a_fair_day_scored_without_the_list_is_scored_again_when_it_comes() -> None:
    timelines = {**CARRIED, MON: showing(MON, {3: CLOSED})}
    without = _fair_run(MON, over(timelines, None))
    assert without["sets"]["trial"]["fair"] == {"rows": 0}
    held = json.dumps({"fair": without}).encode()
    came = _fair_run(MON, over(timelines, read_on((MON, [LEAIDS[A]]))), held)
    assert came["sets"]["trial"]["fair"]["rows"] == 1
    # Once scored with it, a run that finds no entry leaves the day as it is.
    held = json.dumps({"fair": came}).encode()
    lost = _fair_run(MON, over(timelines, None), held)
    assert lost["sets"]["trial"]["fair"] == came["sets"]["trial"]["fair"]


# --- a day the host lets go of --------------------------------------------------------------------


FRI, MONDAY, TUESDAY = date(2026, 12, 11), date(2026, 12, 14), date(2026, 12, 15)
SEASON = {
    FRI: showing(FRI, {4: CLOSED, 5: CLOSED}),
    MONDAY: showing(MONDAY, {0: CLOSED, 1: CLOSED, 2: CLOSED}),
    TUESDAY: showing(TUESDAY, {4: CLOSED, 5: CLOSED, 0: CLOSED, 1: CLOSED, 2: CLOSED}),
}
"""District 0 closes on Friday and Tuesday and is quiet on Monday; 1 closes on both of the last."""


class NoVersions:
    """No version of our file is read: what is asked for is said by the listing."""

    def __init__(self) -> None:
        self.asked = 0

    def commits(self, since: datetime, until: datetime) -> list[tuple[datetime, str]]:  # noqa: ARG002 - its protocol
        self.asked += 1
        return [(since - timedelta(minutes=5), "v")]

    def read(self, version: str) -> bytes:
        body = json.loads(json.dumps(fixtures._predictions()))
        assert version == "v"
        return json.dumps(body).encode()


def run(
    store: DirPublisher, days: cli.LiveDays, now: datetime, passes: NoVersions | None = None
) -> cli.Scored:
    """One score run on the season's pairs and C files, written to ``store``."""
    world = _world(fixtures._predictions())
    zips = _zips(world)
    base = [cli.pair_for(world, zips, date(2026, 12, 8), issue) for issue in Issue]
    found: list[PairFile] = [
        replace(p, day=day, issued_at=pairs.issued_at(day, p.issue)) for day in SEASON for p in base
    ]
    held = {m: store.read(pairs.kept_key(m)) for m in cli.kept_months(cli.LAUNCH, now.date())}
    done = cli.score_days(
        store,
        found,
        cli.with_kept(days, held, world.directory),
        world.directory,
        zips,
        world.zctas,
        held,
        None,
        passes or NoVersions(),
        now,
    )
    store.write(done.files)
    return done


def by_day(frame: pl.DataFrame) -> dict[date, list[tuple[int, float]]]:
    rows = frame.select("day", "district", "y").unique().sort("day", "district", "y")
    found: dict[date, list[tuple[int, float]]] = {}
    for day, district, y in rows.iter_rows():
        found.setdefault(day, []).append((district, y))
    return found


ALL = {
    FRI: [(A, 1.0)],
    MONDAY: [(A, 0.0), (B, 1.0)],
    TUESDAY: [(A, 1.0), (B, 1.0)],
}


def with_c_files(store: DirPublisher) -> None:
    """A C file of both districts at every issue of the season, listed in the trial's index."""
    stamp = fixtures._directory().stamp()
    made: dict[str, bytes] = {}
    index = trial_issue.Index()
    for day in SEASON:
        for issue in Issue:
            cf = _c_file(day, issue.value, [(A, 70), (B, 70)], stamp)
            states = {A: "MN", B: "NY"}
            rows = tuple(replace(r, leaid=LEAIDS[r.k], state=states[r.k]) for r in cf.rows)
            key = trial_issue.key_of(day, issue)
            made[key] = trial_issue.to_bytes(replace(cf, rows=rows))
            index.made[(day.isoformat(), issue.value)] = {
                "day": day.isoformat(),
                "issue": issue.value,
                "key": key,
                "districts": len(rows),
            }
    store.write({**made, trial_issue.INDEX_KEY: index.to_bytes(NOW)})


NOW = datetime(2026, 12, 21, 12, tzinfo=UTC)
LATER = datetime(2027, 2, 2, 12, tzinfo=UTC)
LEFT = {TUESDAY: SEASON[TUESDAY]}


def listing(
    timelines: Mapping[date, DayTimeline], listed: Iterable[date], now: datetime = NOW
) -> cli.LiveDays:
    return over(timelines, None, now.isoformat().replace("+00:00", "Z"), listed)


def test_a_day_the_host_lets_go_of_keeps_its_rows_on_every_board(tmp_path: Path) -> None:
    store = DirPublisher(tmp_path)
    with_c_files(store)
    first = run(store, listing(SEASON, SEASON), NOW)
    assert by_day(first.frame) == ALL
    trial = first.board["trial"]
    assert (trial["rows"], trial["closed_district_days"]) == (10, 4)
    boards = {k: store.read(k) for k in (leaderboard.KEY, trial_issue.FITS_KEY)}
    leads = leadtime.days_of(store.read(leadtime.KEY))
    assert set(leads) == set(SEASON)
    emptied = {d: fixtures._timeline(d.isoformat(), []) for d in SEASON}
    # Off the index with the file still there or not; on it with the file emptied or not there;
    # and an index that lists nothing at all.
    for name, days in {
        "off the index": listing(SEASON, [TUESDAY]),
        "off the index, no file": listing(LEFT, [TUESDAY]),
        "emptied": listing({**emptied, **LEFT}, SEASON),
        "no file": listing(LEFT, SEASON),
        "nothing listed": listing({}, []),
    }.items():
        assert {FRI, MONDAY} <= days.gone, name
        assert not days.gone & days.final, name
        passes = NoVersions()
        again = run(store, days, NOW, passes)
        assert by_day(again.frame) == ALL, name
        for key in ("live", "live_winter", "fair"):
            assert again.board[key] == first.board[key], (name, key)
        assert again.board["trial"] | {"fits": 3} == trial | {"fits": 3}, name
        assert {k: store.read(k) for k in boards} == boards, name
        # How early: the days are as they were counted, and no version is asked for again.
        assert leadtime.days_of(store.read(leadtime.KEY)) == leads, name
        assert passes.asked == 0, name


def test_a_day_let_go_of_that_was_never_kept_is_no_open_day(tmp_path: Path) -> None:
    # Nothing kept of it (the rows of Nov 2, 2026 were lost that way): it has no row, and the
    # trial's rule gives it up as it does a day that never ends, where it was over with nothing
    # shown before.
    store = DirPublisher(tmp_path)
    with_c_files(store)
    days = listing(LEFT, [TUESDAY])
    done = run(store, days, NOW)
    assert by_day(done.frame) == {TUESDAY: ALL[TUESDAY]}
    assert {"2026-12-11", "2026-12-14"} <= set(done.board["trial"]["gave_up"])
    assert done.board["trial"]["rows"] == 4
    assert cli.over_for_the_trial(days, {}).isdisjoint({FRI, MONDAY})
    kept = {(FRI, "morning"): trial_board.Kept({}, {})}
    assert FRI in cli.over_for_the_trial(days, kept)
    # A planned day off has no outcome either way: it is over, not given up.
    planned = date(2026, 12, 18)
    off = replace(
        days, gone=days.gone | {planned}, other_final=days.other_final | {planned}
    )  # fmt: skip
    assert planned in cli.over_for_the_trial(off, {})


def test_the_days_still_listed_keep_their_open_rows_when_an_earlier_one_goes(
    tmp_path: Path,
) -> None:
    # District 0 is carried by Friday and Tuesday. With Friday gone only Tuesday says so, and its
    # open Monday would leave the boards while every closing stayed.
    store = DirPublisher(tmp_path)
    with_c_files(store)
    run(store, listing(SEASON, SEASON), NOW)
    days = listing(SEASON, [MONDAY, TUESDAY])
    assert did(days, MONDAY) == {B: Outcome.NO_SCHOOL}  # without the kept rows
    again = run(store, days, NOW)
    assert (FRI, "morning") not in cli.fresh_issues([], days, fixtures._directory())
    assert by_day(again.frame) == ALL
    held = {"2026-12": store.read(pairs.kept_key("2026-12"))}
    known = cli.with_kept(days, held, fixtures._directory())
    assert known.shown_then == {FRI: frozenset({A})}
    assert known.carried == {A: MONDAY}
    # A closing kept of the day let go of is a showing: with one after it, the district is carried.
    quiet = {MONDAY: showing(MONDAY, {3: CLOSED}), TUESDAY: SEASON[TUESDAY]}
    alone = listing(quiet, quiet)
    only = [k for k in pairs.kept_from(held["2026-12"] or b"") if k.day == FRI]
    known = cli.with_kept(alone, {"2026-12": pairs.kept_bytes(only)}, fixtures._directory())
    assert did(alone, MONDAY) == {}
    assert did(known, MONDAY) == {A: Outcome.OPEN}
    # Rows of another edition point elsewhere, and a month that does not read says nothing.
    other = [replace(k, directory={**k.directory, "generated_on": "2026-01-01"}) for k in only]
    for data in (pairs.kept_bytes(other), b"{", None):
        assert did(cli.with_kept(alone, {"2026-12": data}, fixtures._directory()), MONDAY) == {}


def test_a_district_once_read_open_stays_carried_from_that_day(tmp_path: Path) -> None:
    # On Friday district 0 sent its schools home early: shown that day, but no closing or delay, so
    # no row of it is kept. Its open Monday says all the same that it was carried by then.
    store = DirPublisher(tmp_path)
    with_c_files(store)
    early = [(500, Status.EARLY_DISMISSAL)]
    season = {**SEASON, FRI: showing(FRI, {4: early, 5: early})}
    first = run(store, listing(season, season), NOW)
    assert by_day(first.frame) == {k: v for k, v in ALL.items() if k != FRI}
    again = run(store, listing(season, [MONDAY, TUESDAY]), NOW)
    assert by_day(again.frame) == by_day(first.frame)
    # And again, now that the row itself is all that says so.
    assert by_day(run(store, listing(season, [MONDAY, TUESDAY]), NOW).frame) == by_day(first.frame)


def test_a_finished_day_missing_between_two_the_index_lists_keeps_its_rows(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # The host makes its index from the live change log. A log brought back without Monday leaves
    # it out between Friday and Tuesday, and its kept closing says that it was no quiet day.
    store = DirPublisher(tmp_path)
    with_c_files(store)
    first = run(store, listing(SEASON, SEASON), NOW)
    boards = {k: store.read(k) for k in (leaderboard.KEY, trial_issue.FITS_KEY)}
    days = listing({d: SEASON[d] for d in (FRI, TUESDAY)}, [FRI, TUESDAY])
    # By the index alone it is a day with nothing shown: an open row, and the closing is gone.
    assert MONDAY in days.final - days.gone
    assert did(days, MONDAY) == {A: Outcome.OPEN}
    capsys.readouterr()
    passes = NoVersions()
    again = run(store, days, NOW, passes)
    assert "the host tells less of 2026-12-14 than the rows kept" in capsys.readouterr().out
    assert by_day(again.frame) == ALL
    for key in ("live", "live_winter", "fair"):
        assert again.board[key] == first.board[key], key
    assert again.board["trial"] | {"fits": 3} == first.board["trial"] | {"fits": 3}
    assert {k: store.read(k) for k in boards} == boards
    assert passes.asked == 0
    held = {"2026-12": store.read(pairs.kept_key("2026-12"))}
    known = cli.with_kept(days, held, fixtures._directory())
    assert known.gone - days.gone == {MONDAY}  # and every day before the first listed, as ever
    assert MONDAY in known.other_final - known.final
    assert known.shown_then == {MONDAY: frozenset({B})}
    # So do rows kept in an earlier edition, which say who closed there and nobody here.
    kept = [k for k in pairs.kept_from(held["2026-12"] or b"") if k.day == MONDAY]
    other = [replace(k, directory={**k.directory, "generated_on": "2026-01-01"}) for k in kept]
    known = cli.with_kept(days, {"2026-12": pairs.kept_bytes(other)}, fixtures._directory())
    assert known.gone - days.gone == {MONDAY}
    assert not known.shown_then


def test_a_quiet_day_the_index_does_not_list_is_still_read_as_quiet(tmp_path: Path) -> None:
    # Nobody closed or was delayed on Monday, so the index never listed it: its kept open rows do
    # not freeze it, and a district carried since then still gets its open row.
    store = DirPublisher(tmp_path)
    with_c_files(store)
    season = {FRI: SEASON[FRI], TUESDAY: SEASON[TUESDAY]}
    first = run(store, listing(season, season), NOW)
    assert by_day(first.frame)[MONDAY] == [(A, 0.0)]
    held = {"2026-12": store.read(pairs.kept_key("2026-12"))}
    assert MONDAY not in cli.with_kept(listing(season, season), held, fixtures._directory()).gone
    later = date(2026, 12, 16)
    more = {**season, later: showing(later, {0: CLOSED, 1: CLOSED, 2: CLOSED})}
    again = run(store, listing(more, more), NOW)
    assert by_day(again.frame)[MONDAY] == [(A, 0.0)]  # district 1 is carried from Tuesday only
    assert MONDAY in cli.with_kept(listing(more, more), held, fixtures._directory()).final


@pytest.mark.parametrize("now", ["2027-01-06T12:00:00Z", "2027-01-20T12:00:00Z"])
def test_a_day_whose_list_of_reads_is_gone_again_keeps_its_open_rows(now: str) -> None:
    # Monday was scored with its entry: its kept open row is no false one. A run that finds no
    # file, or one the learning step has started again, keeps it, in the 72 hours and after them.
    timelines = {**CARRIED, MON: showing(MON, {4: CLOSED, 5: CLOSED})}
    stamp = fixtures._directory().stamp()

    def row(district: int, y: int) -> tuple[Any, ...]:
        values = {"district": district, "y": y, "delayed": 0}
        return tuple(values.get(name, 0) for name in pairs.KEPT_COLUMNS)

    def held(*rows: tuple[Any, ...]) -> dict[str, bytes | None]:
        return {"2027-01": pairs.kept_bytes([pairs.KeptIssue(MON, "morning", stamp, rows)])}

    directory = fixtures._directory()
    for reads in (None, read_on((TUE, LEAIDS))):
        days = over(timelines, reads, now)
        known = cli.with_kept(days, held(row(A, 1), row(B, 0)), directory)
        assert MON in known.gone & known.other_final
        assert MON not in known.final | known.waiting
        assert MON in cli.over_for_the_trial(known, {(MON, "morning"): trial_board.Kept({}, {})})
        # A day kept with closings alone was scored without an entry: it still asks for one, and
        # calls nobody open.
        shut = cli.with_kept(days, held(row(A, 1)), directory)
        assert (shut.final, shut.waiting, shut.gone) == (days.final, days.waiting, days.gone)
        assert Outcome.OPEN not in did(shut, MON).values()
    # With its entry there the day is read as ever.
    days = over(timelines, read_on((MON, [LEAIDS[B]])), now)
    assert MON in cli.with_kept(days, held(row(A, 1), row(B, 0)), directory).final


def test_a_month_of_kept_rows_that_does_not_read_scores_no_trial(tmp_path: Path) -> None:
    # Without them the rule would count fewer storms than there were, and could move on that.
    store = DirPublisher(tmp_path)
    with_c_files(store)
    run(store, listing(SEASON, SEASON), NOW)
    switch = store.read(trial_issue.SWITCH_KEY)
    fits = store.read(trial_issue.FITS_KEY)
    store.write({pairs.kept_key("2026-12"): b"{"})
    done = run(store, listing(SEASON, [TUESDAY]), LATER)
    assert "the kept rows of 2026-12 do not read" in done.board["trial"]["error"]
    assert not {trial_issue.SWITCH_KEY, trial_issue.FITS_KEY} & set(done.files)
    assert (store.read(trial_issue.SWITCH_KEY), store.read(trial_issue.FITS_KEY)) == (switch, fits)
    # With every day of the trial still listed (from Dec 10), that month is not asked for.
    whole = {**SEASON, date(2026, 12, 10): showing(date(2026, 12, 10), {3: CLOSED})}
    done = run(store, listing(whole, whole), NOW)
    assert done.board["trial"]["rows"] == 10


def test_the_trial_s_storms_do_not_forget_a_day_let_go_of(tmp_path: Path) -> None:
    store = DirPublisher(tmp_path)
    with_c_files(store)
    now = run(store, listing(SEASON, SEASON), NOW).board["trial"]
    later = run(store, listing({}, []), LATER).board["trial"]
    for key in ("rows", "closed_district_days", "storms", "closing_storms", "measures", "gain"):
        assert later[key] == now[key], key

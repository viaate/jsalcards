"""One issue's pair, the index, the live scoring and the backtest's parts (every value made up)."""

import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import polars as pl
import pytest

from competitor import test_places_truth as fixtures
from competitor.fakes import FakeReader
from snowlight.competitor import (
    backtest,
    blend,
    cli,
    pairs,
    places,
    score,
    served,
    trial_board,
    truth,
)
from snowlight.competitor.pairs import Issue
from snowlight.competitor.rows import Ours, Theirs
from snowlight.competitor.truth import Outcome
from snowlight.live.publishers import DirPublisher
from snowlight.schemas.live import DayIndex
from snowlight.schemas.vocab import Status

DAY = date(2026, 12, 7)


def _world(predictions: dict[str, Any]) -> cli.World:
    directory = fixtures._directory()
    data = json.dumps(predictions).encode()
    return cli.World(
        directory=directory,
        zctas=fixtures._zctas(),
        reader=FakeReader(3),  # type: ignore[arg-type]
        predictions_at=lambda _moment: data,
    )


def _zips(world: cli.World) -> places.ZipPlaces:
    zones = ["America/New_York"] * 4 + ["America/Chicago"] * 2 + ["America/Denver"]
    return places.zip_places(world.zctas, world.directory, zones)


def test_the_issue_times_and_keys() -> None:
    assert pairs.issued_at(DAY, Issue.EVENING) == datetime(2026, 12, 7, 3, tzinfo=UTC)
    assert pairs.latest_issue(datetime(2026, 12, 7, 2, tzinfo=UTC)) == (
        date(2026, 12, 6),
        Issue.MORNING,
    )
    assert pairs.latest_issue(datetime(2026, 12, 7, 5, tzinfo=UTC)) == (DAY, Issue.EVENING)
    assert pairs.latest_issue(datetime(2026, 12, 7, 16, tzinfo=UTC)) == (DAY, Issue.MORNING)
    assert pairs.key_of(DAY, Issue.MORNING) == "v1/competitor/days/2026-12-07-morning.json"
    found = cli.missing_issues(
        [("2026-12-04", "evening")],
        date(2026, 12, 4),
        datetime(2026, 12, 7, 5, tzinfo=UTC),
        limit=10,
    )
    assert found == [
        (date(2026, 12, 4), Issue.MORNING),
        (DAY, Issue.EVENING),
    ]


def test_a_pair_round_trips_and_names_its_zip_code_list() -> None:
    world = _world(fixtures._predictions())
    zips = _zips(world)
    pair = cli.pair_for(world, zips, DAY, Issue.MORNING)
    assert pair.cycle == datetime(2026, 12, 7, 9, tzinfo=UTC)
    assert pair.ours.p == {1: 0.62}
    assert pair.theirs.storm.all()
    data = pairs.to_bytes(pair, 2)
    back = pairs.from_bytes(data, world.zctas)
    assert back.ours.p == {1: 0.62}
    assert back.ours.alert == {1: True}
    assert back.ours.delay == {1: 0.0}
    np.testing.assert_allclose(back.theirs.value, np.round(pair.theirs.value, 1))
    assert set(back.storm_inputs) == {"0", "1", "2"}
    assert back.theirs.wintry is not None
    assert back.theirs.wintry.tolist() == [True, True, True]
    other = places.Zctas(("99999",) * 3, world.zctas.lat, world.zctas.lon)
    with pytest.raises(pairs.PairError, match="another ZIP code list"):
        pairs.from_bytes(data, other)
    with pytest.raises(pairs.PairError, match="schema_version"):
        pairs.from_bytes(b'{"schema_version": 9}', world.zctas)
    with pytest.raises(pairs.PairError, match="does not read"):
        pairs.from_bytes(b"[]", world.zctas)
    early = cli.pair_for(world, zips, DAY, Issue.EVENING, datetime(2026, 12, 6, 16, tzinfo=UTC))
    assert early.issued_at == datetime(2026, 12, 6, 16, tzinfo=UTC)


def test_run_issues_writes_each_pair_with_the_index_and_skips_what_fails(tmp_path: Path) -> None:
    world = _world(fixtures._predictions())
    store = DirPublisher(tmp_path / "host")
    kept: dict[str, bytes] = {}
    clock = lambda: datetime(2026, 12, 7, 16, tzinfo=UTC)  # noqa: E731
    written = cli.run_issues(
        world,
        store,
        _zips(world),
        [(DAY, Issue.MORNING), (date(2026, 12, 9), Issue.MORNING)],
        clock,
        kept.__setitem__,
    )
    assert written == 1
    assert list(kept) == [pairs.key_of(DAY, Issue.MORNING)]
    entries = pairs.index_entries(store.read(pairs.INDEX_KEY))
    assert entries == [
        {"day": "2026-12-07", "issue": "morning", "key": pairs.key_of(DAY, Issue.MORNING)}
    ]
    assert pairs.index_entries(None) == []
    assert pairs.index_entries(b"{}") == []


def _index(days: list[tuple[str, bool]], generated: str) -> DayIndex:
    body = {
        "schema_version": 1,
        "generated_at": generated,
        "days": [{"day": d, "final": f, "schools": 1} for d, f in days],
    }
    return DayIndex.model_validate_json(json.dumps(body))


def test_live_scoring_counts_only_days_that_are_over() -> None:
    world = _world(fixtures._predictions())
    zips = _zips(world)
    closed = fixtures._timeline(
        "2026-12-07", [(0, [(Status.CLOSED, 0)]), (1, [(Status.CLOSED, 0)])]
    )
    earlier = fixtures._timeline(
        "2026-11-17", [(0, [(Status.CLOSED, 0)]), (4, [(Status.CLOSED, 0)])]
    )
    later = fixtures._timeline("2026-11-18", [(4, [(Status.CLOSED, 0)])])
    timelines = {date(2026, 12, 7): closed, date(2026, 11, 17): earlier, date(2026, 11, 18): later}
    index = _index(
        [("2026-12-07", True), ("2026-11-18", True), ("2026-11-17", True)],
        "2026-12-08T12:00:00Z",
    )
    days = cli.live_days(index, timelines.get, world.directory)
    assert date(2026, 12, 7) in days.final
    assert date(2026, 12, 2) in days.final  # no timeline, and long over
    pair = cli.pair_for(world, zips, DAY, Issue.MORNING)
    found = cli.scored_rows([pair], days, world.directory, zips, world.zctas)
    assert found["district"].to_list() == [1]
    assert found["y"].to_list() == [1.0]
    assert found["weight"].to_list() == [3.0]
    unfinished = cli.LiveDays(timelines=days.timelines, final=frozenset())
    assert cli.scored_rows([pair], unfinished, world.directory, zips, world.zctas).is_empty()
    assert found["winter"].to_list() == [True]
    board = cli.scoreboard(found, {"units": {}}, datetime(2026, 12, 8, 12, tzinfo=UTC))
    assert board["live"]["since"] == "2026-12-07"
    assert board["live_winter"]["units"]["school_day"]["rows"] == 1
    assert board["backtest"] == {"units": {}}
    assert (
        cli.scoreboard(score.frame_of([]), None, datetime(2026, 12, 8, tzinfo=UTC))["backtest"]
        is None
    )


def test_the_backtest_keeps_only_aggregate_scores() -> None:
    directory = fixtures._directory()
    scored = pl.DataFrame(
        {
            "district": ["3600001", "2700001", "9999999"],
            "day": [DAY, DAY, DAY],
            "outcome": ["no_school", "open", "open"],
            "p": [0.9, 0.05, 0.1],
            "q": [0.5, None, 0.2],
            "weather": [5, 0, 0],
        }
    )
    labeled = backtest.ours_by_day(scored, directory)
    outcomes, ours = labeled[DAY]
    assert outcomes == {1: Outcome.NO_SCHOOL, 0: Outcome.OPEN}
    assert ours.alert == {1: True, 0: False}
    assert ours.delay == pytest.approx({1: 0.05, 0: 0.0})
    cached = {"value": np.array([95.0, 10.0, np.nan]), "storm_hours": np.array([5, 0, 0])}
    theirs = backtest.theirs_of(cached)
    assert theirs.storm.tolist() == [True, False, False]
    assert theirs.wintry is None
    snowy = backtest.theirs_of({**cached, "snow": np.array([2.0, 0, 0]), "ice": np.zeros(3)})
    assert snowy.wintry is not None
    assert snowy.wintry.tolist() == [True, False, False]
    zones = ["America/New_York"] * 4 + ["America/Chicago"] * 2 + ["America/Denver"]
    zctas = fixtures._zctas()
    zips = places.zip_places(zctas, directory, zones)
    frame = backtest.frame_for(
        labeled, {(DAY, Issue.MORNING): cached, (date(2026, 12, 8), Issue.MORNING): cached},
        directory, zips, zctas,
    )  # fmt: skip
    assert frame.height == 2
    board = backtest.public_board(score.board(frame))
    assert "worst" not in board
    assert "theirs_gains" not in board
    assert all("closed" not in row for row in board["zip_wins"]["theirs_most"])
    # A ZIP code's own scores over fewer than three days at both issues stay private.
    many = {"zip_wins": {"theirs_most": [{"zip": "00001", "rows": 6}, {"zip": "00002", "rows": 2}]}}
    assert [r["zip"] for r in backtest.public_board(many)["zip_wins"]["theirs_most"]] == ["00001"]
    picked = backtest.public_board(score.board(frame), frame)["zip_wins"]["theirs_most"]
    assert picked == []  # each ZIP code here has two rows


def test_rows_skip_unknown_districts_and_values_off_the_grid() -> None:
    directory = fixtures._directory()
    zctas = fixtures._zctas()
    zones = ["America/New_York"] * 4 + ["America/Chicago"] * 2 + ["America/Denver"]
    zips = places.zip_places(zctas, directory, zones)
    from snowlight.competitor.rows import rows_of  # noqa: PLC0415

    found = rows_of(
        DAY,
        "evening",
        {1: Outcome.UNKNOWN, 0: Outcome.DELAYED},
        Ours(p={0: 0.2, 1: 0.5}, alert={}),
        Theirs(value=np.array([50.0, np.nan, 1.0]), storm=np.zeros(3, dtype=bool)),
        directory,
        zips,
        zctas,
    )
    assert found == []
    found = rows_of(
        DAY,
        "evening",
        {0: Outcome.DELAYED},
        Ours(p={0: 0.2}, alert={}),
        Theirs(value=np.array([50.0, 60.0, 1.0]), storm=np.zeros(3, dtype=bool)),
        directory,
        zips,
        zctas,
    )
    assert [(r["zip"], r["delayed"], r["theirs"]) for r in found] == [("55401", 1.0, 0.6)]


def _other_edition(predictions: dict[str, Any]) -> dict[str, Any]:
    return {
        **predictions,
        "directory": {"districts": 3, "generated_on": "2026-12-01", "schools": 9},
    }


def test_a_file_of_another_directory_edition_is_never_paired(tmp_path: Path) -> None:
    world = _world(_other_edition(fixtures._predictions()))
    zips = _zips(_world(fixtures._predictions()))
    with pytest.raises(served.ServedError, match="another edition"):
        cli.pair_for(world, zips, DAY, Issue.MORNING)
    with pytest.raises(served.ServedError, match="another edition"):
        cli.zips_of(
            world.directory,
            world.zctas,
            json.dumps(_other_edition(fixtures._predictions())).encode(),
        )
    store = DirPublisher(tmp_path / "host")
    clock = lambda: datetime(2026, 12, 7, 16, tzinfo=UTC)  # noqa: E731
    assert cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], clock) == 0
    held = store.read(pairs.INDEX_KEY)
    # Skipped for good: recorded, so the backfill does not ask for it again.
    assert pairs.index_entries(held) == []
    assert [(e["day"], e["issue"]) for e in pairs.index_skipped(held)] == [
        ("2026-12-07", "morning")
    ]
    assert "another edition" in pairs.index_skipped(held)[0]["why"]
    have = [(e["day"], e["issue"]) for e in pairs.index_skipped(held)]
    assert cli.missing_issues(have, DAY, datetime(2026, 12, 7, 16, tzinfo=UTC), 10) == [
        (DAY, Issue.EVENING)
    ]
    # An early (preview) issue that fails is not recorded either.
    other = DirPublisher(tmp_path / "other")
    early = datetime(2026, 12, 6, 16, tzinfo=UTC)
    assert cli.run_issues(world, other, zips, [(DAY, Issue.EVENING)], clock, None, early) == 0
    assert other.read(pairs.INDEX_KEY) is None
    assert pairs.index_skipped(None) == []
    assert pairs.index_skipped(b"[]") == []


def test_an_early_issue_is_a_preview_kept_off_the_live_host(tmp_path: Path) -> None:
    world = _world(fixtures._predictions())
    store = DirPublisher(tmp_path / "host")
    kept: dict[str, bytes] = {}
    clock = lambda: datetime(2026, 12, 6, 16, tzinfo=UTC)  # noqa: E731
    early = datetime(2026, 12, 6, 16, tzinfo=UTC)
    made = cli.run_issues(
        world, store, _zips(world), [(DAY, Issue.EVENING)], clock, kept.__setitem__, early
    )
    assert made == 1
    assert list(kept) == [pairs.key_of(DAY, Issue.EVENING)]
    # The issue itself is still made at its moment.
    assert store.read(pairs.INDEX_KEY) is None
    assert store.read(pairs.key_of(DAY, Issue.EVENING)) is None


def test_a_pair_naming_a_district_past_the_directory_does_not_write() -> None:
    world = _world(fixtures._predictions())
    pair = cli.pair_for(world, _zips(world), DAY, Issue.MORNING)
    with pytest.raises(pairs.PairError, match="district 1 of a directory of 1"):
        pairs.to_bytes(pair, 1)


def test_scoring_leaves_out_pairs_and_timelines_of_another_edition() -> None:
    world = _world(fixtures._predictions())
    zips = _zips(world)
    pair = cli.pair_for(world, zips, DAY, Issue.MORNING)
    closed = fixtures._timeline(
        "2026-12-07", [(0, [(Status.CLOSED, 0)]), (1, [(Status.CLOSED, 0)])]
    )
    moved = closed.model_copy(
        update={"directory": closed.directory.model_copy(update={"schools": 9})}
    )
    index = _index([("2026-12-07", True)], "2026-12-09T12:00:00Z")
    days = cli.live_days(index, {DAY: moved}.get, world.directory)
    # Neither scored nor read as a day with nothing shown (everyone open).
    assert DAY in days.other_edition
    assert DAY not in days.final
    assert cli.scored_rows([pair], days, world.directory, zips, world.zctas).is_empty()
    same = cli.live_days(index, {DAY: closed}.get, world.directory)
    stale = replace(pair, directory={**pair.directory, "generated_on": "2026-01-01"})
    assert cli.scored_rows([stale], same, world.directory, zips, world.zctas).is_empty()
    assert cli.scored_rows([pair], same, world.directory, zips, world.zctas).height == 1


def test_the_audience_is_read_from_days_that_are_over_only() -> None:
    world = _world(fixtures._predictions())
    zips = _zips(world)
    # One of district 1's three schools shows a status: that district is unknown, 0 is quiet.
    open_day = fixtures._timeline("2026-12-07", [(0, [(Status.DELAYED, 0)])])
    earlier = fixtures._timeline("2026-12-04", [(4, [(Status.CLOSED, 0)])])
    later = fixtures._timeline("2026-12-08", [(4, [(Status.CLOSED, 0)])])
    timelines = {DAY: open_day, date(2026, 12, 4): earlier, date(2026, 12, 8): later}
    pair = cli.pair_for(world, zips, date(2026, 12, 8), Issue.MORNING)
    stays = replace(pair, day=DAY)
    # Dec 8 still in progress: district 0 was shown on one day that is over, not yet carried.
    index = _index(
        [("2026-12-08", False), ("2026-12-07", True), ("2026-12-04", True)],
        "2026-12-08T15:00:00Z",
    )
    days = cli.live_days(index, timelines.get, world.directory)
    assert cli.scored_rows([stays], days, world.directory, zips, world.zctas).is_empty()
    over = _index(
        [("2026-12-08", True), ("2026-12-07", True), ("2026-12-04", True)],
        "2026-12-10T15:00:00Z",
    )
    days = cli.live_days(over, timelines.get, world.directory)
    found = cli.scored_rows([stays], days, world.directory, zips, world.zctas)
    assert found["district"].to_list() == [0]
    assert found["y"].to_list() == [0.0]


class _GoneReader(FakeReader):
    """A bucket that holds no file of any cycle asked."""

    def read(self, wanted: Any) -> Any:  # noqa: ARG002 - nothing is held, whatever is asked
        raise blend.MissingFileError("not in the bucket")


def test_a_blend_file_gone_or_a_file_that_does_not_read_is_given_up_after_two_days(
    tmp_path: Path,
) -> None:
    gone = replace(_world(fixtures._predictions()), reader=_GoneReader(3))  # type: ignore[arg-type]
    cut = replace(_world(fixtures._predictions()), predictions_at=lambda _moment: b'{"days": [')
    zips = _zips(gone)
    issue_at = pairs.issued_at(DAY, Issue.MORNING)
    for world in (gone, cut):
        store = DirPublisher(tmp_path / f"host-{id(world)}")
        # A day later: asked for again next run, nothing recorded.
        soon = lambda: issue_at + cli.GIVE_UP_AFTER  # noqa: E731
        assert cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], soon) == 0
        assert store.read(pairs.INDEX_KEY) is None
        # Past two days: recorded as skipped, so the backfill stops asking.
        late = lambda: issue_at + cli.GIVE_UP_AFTER + timedelta(minutes=1)  # noqa: E731
        assert cli.run_issues(world, store, zips, [(DAY, Issue.MORNING)], late) == 0
        skipped = pairs.index_skipped(store.read(pairs.INDEX_KEY))
        assert [(e["day"], e["issue"]) for e in skipped] == [("2026-12-07", "morning")]
        assert skipped[0]["why"].startswith("given up after 2 days")
    with pytest.raises(served.UnreadableError):
        served.parse(b"[]")


def _scored(world: cli.World, pair: pairs.PairFile) -> tuple[cli.LiveDays, pl.DataFrame]:
    zips = _zips(world)
    closed = fixtures._timeline(
        "2026-12-07", [(0, [(Status.CLOSED, 0)]), (1, [(Status.CLOSED, 0)])]
    )
    index = _index([("2026-12-07", True)], "2026-12-09T12:00:00Z")
    days = cli.live_days(index, {DAY: closed}.get, world.directory)
    return days, cli.scored_rows([pair], days, world.directory, zips, world.zctas)


def test_kept_rows_score_an_issue_whose_pair_is_of_another_edition() -> None:
    world = _world(fixtures._predictions())
    pair = cli.pair_for(world, _zips(world), DAY, Issue.MORNING)
    days, frame = _scored(world, pair)
    fresh = cli.fresh_issues([pair], days, world.directory)
    assert fresh == {(DAY, "morning")}
    rows, files = cli.kept_rows(frame, fresh, world.directory, {"2026-12": None})
    assert rows.equals(frame)
    key = pairs.kept_key("2026-12")
    assert list(files) == [key] == ["v1/competitor/rows/2026-12.json"]
    kept = pairs.kept_from(files[key])
    assert [(k.day, k.issue, len(k.rows)) for k in kept] == [(DAY, "morning", 1)]
    assert kept[0].directory == world.directory.stamp()
    # Nothing new: nothing written.
    held = {"2026-12": files[key]}
    assert cli.kept_rows(frame, fresh, world.directory, held)[1] == {}
    # After a directory deploy the pair no longer reads by index: its kept rows score it.
    stale = replace(pair, directory={**pair.directory, "generated_on": "2026-01-01"})
    days, gone = _scored(world, stale)
    assert gone.is_empty()
    assert cli.fresh_issues([stale], days, world.directory) == set()
    rows, files = cli.kept_rows(gone, set(), world.directory, held)
    assert files == {}
    assert rows.select(sorted(rows.columns)).equals(frame.select(sorted(frame.columns)))
    board = cli.scoreboard(rows, None, datetime(2026, 12, 9, 12, tzinfo=UTC))
    assert board["live"]["units"]["school_day"]["rows"] == 1


def test_kept_rows_of_a_planned_break_day_are_never_scored_again() -> None:
    # An earlier run kept an issue of another edition (its indexes no longer read) on a day the
    # truth now leaves out: neither the board, nor the leaderboard's issues, nor the trial's
    # outcomes read it again. The same rows held for a school day still score.
    world = _world(fixtures._predictions())
    pair = cli.pair_for(world, _zips(world), DAY, Issue.MORNING)
    days, frame = _scored(world, pair)
    fresh = cli.fresh_issues([pair], days, world.directory)
    _, files = cli.kept_rows(frame, fresh, world.directory, {"2026-12": None})
    (kept,) = pairs.kept_from(files[pairs.kept_key("2026-12")])
    earlier = replace(kept, directory={**kept.directory, "generated_on": "2026-01-01"})
    start = datetime(2026, 10, 27, tzinfo=UTC)
    held_day = date(2026, 12, 18)
    assert truth.scored(DAY)
    assert not truth.scored(held_day)
    on_break = {"2026-12": pairs.kept_bytes([replace(earlier, day=held_day)])}
    rows, written = cli.kept_rows(frame.clear(), set(), world.directory, on_break)
    assert rows.is_empty()
    assert written == {}
    board = cli.board_issues(
        frame.clear(), set(), world.directory, on_break, start, keep=cli._every_row
    )
    assert board == []
    assert trial_board.kept_by_issue(on_break) == {}
    on_school_day = {"2026-12": pairs.kept_bytes([earlier])}
    rows, _ = cli.kept_rows(frame.clear(), set(), world.directory, on_school_day)
    assert rows.height == 1
    board = cli.board_issues(
        frame.clear(), set(), world.directory, on_school_day, start, keep=cli._every_row
    )
    assert [(b.day, b.issue, b.rows.height) for b in board] == [(DAY, "morning", 1)]
    assert list(trial_board.kept_by_issue(on_school_day)) == [(DAY, "morning")]


def test_kept_rows_of_a_month_that_does_not_read_are_left_as_they_are() -> None:
    world = _world(fixtures._predictions())
    pair = cli.pair_for(world, _zips(world), DAY, Issue.MORNING)
    days, frame = _scored(world, pair)
    fresh = cli.fresh_issues([pair], days, world.directory)
    rows, files = cli.kept_rows(frame, fresh, world.directory, {"2026-12": b"{"})
    assert files == {}
    assert rows.equals(frame)
    with pytest.raises(pairs.PairError, match="columns"):
        pairs.kept_from(b'{"schema_version": 1, "columns": ["day"], "issues": []}')
    with pytest.raises(pairs.PairError, match="every column"):
        pairs.kept_from(
            json.dumps(
                {
                    "schema_version": 1,
                    "columns": list(pairs.KEPT_COLUMNS),
                    "issues": [
                        {"day": "2026-12-07", "issue": "morning", "directory": {}, "rows": [[1]]}
                    ],
                }
            ).encode()
        )
    assert cli.kept_months(date(2026, 10, 27), date(2027, 1, 4)) == [
        "2026-10",
        "2026-11",
        "2026-12",
        "2027-01",
    ]


def test_a_scoreboard_with_nothing_new_is_not_written_again() -> None:
    board = {"schema_version": 1, "generated_at": "2026-12-08T01:00:00Z", "live": {"rows": 0}}
    held = json.dumps({**board, "generated_at": "2026-12-07T01:00:00Z"}).encode()
    assert not cli.scoreboard_changed(held, board)
    assert cli.scoreboard_changed(held, {**board, "live": {"rows": 1}})
    assert cli.scoreboard_changed(None, board)
    assert cli.scoreboard_changed(b"{", board)
    assert cli.scoreboard_changed(b"[]", board)


def test_the_index_and_the_kept_months_are_read_through_the_writer(tmp_path: Path) -> None:
    # The public copy (made up, offline) still holds the run before's files, as Pages can for a
    # few minutes after a deploy; the writer holds the last run's. The index and the month files
    # of kept rows are read from the writer, so a stale month never drops the rows kept the run
    # before; every other file is read from the public copy.
    december = pairs.kept_key("2026-12")
    public = {
        pairs.INDEX_KEY: b"index before",
        december: b"rows before",
        cli.PREDICTIONS_KEY: b"our file",
    }

    def answer(request: httpx.Request) -> httpx.Response:
        found = public.get(request.url.path.removeprefix("/"))
        return httpx.Response(404) if found is None else httpx.Response(200, content=found)

    writer = DirPublisher(tmp_path)
    writer.write({pairs.INDEX_KEY: b"index now", december: b"rows now"})
    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        http = cli.Http(client)
        store = cli.PagesStore(http, "https://live.invalid/", writer)
        assert store.read(december) == b"rows now"
        assert store.read(pairs.INDEX_KEY) == b"index now"
        assert store.read(pairs.kept_key("2026-11")) is None
        assert store.read(cli.PREDICTIONS_KEY) == b"our file"
        assert store.read("v1/live/days/index.json") is None
        store.write({december: b"rows next"})
        public_only = cli.PagesStore(http, "https://live.invalid/", None)
        assert public_only.read(december) == b"rows before"
        public_only.write({december: b"nowhere"})
    assert writer.read(december) == b"rows next"


def test_the_archive_truth_counts_unnamed_winter_statuses_on_any_day() -> None:
    from snowlight.predict import labels  # noqa: PLC0415
    from snowlight.predict.labels import LitStatus  # noqa: PLC0415
    from snowlight.predict.situations import WeatherClass  # noqa: PLC0415
    from snowlight.schemas.vocab import Reason  # noqa: PLC0415

    unnamed = LitStatus(Status.CLOSED, None)
    flood = LitStatus(Status.CLOSED, Reason.FLOODING)
    assert not labels.weather_positive(unnamed, WeatherClass.NONE)
    assert backtest.live_positive(unnamed, WeatherClass.NONE)
    assert backtest.live_positive(LitStatus(Status.DELAYED, Reason.ICE), WeatherClass.NONE)
    assert not backtest.live_positive(flood, WeatherClass.SNOW_WARNING)
    assert not backtest.live_positive(LitStatus(Status.EARLY_DISMISSAL, None), WeatherClass.NONE)
    saved = labels.weather_positive
    with backtest.live_rule():
        shares = labels.shares(["a", "b"], {"a": unnamed, "b": unnamed}, WeatherClass.NONE)
        assert shares.no_school == 1.0
    assert labels.weather_positive is saved
    assert labels.shares(["a"], {"a": unnamed}, WeatherClass.NONE).no_school == 0.0


def test_each_fold_s_training_and_its_thin_flag() -> None:
    from snowlight.predict.pool import Rows  # noqa: PLC0415

    rows = Rows(
        district=np.zeros(1500, dtype=np.int64),
        situation=np.zeros(1500, dtype=np.int64),
        season=np.array([2018] * 600 + [2020] * 900, dtype=np.int64),
        y=np.array([1.0] * 100 + [0.0] * 1400),
    )
    found = backtest.folds_of(rows, [2020, 2021])
    assert found == {
        "2020-21": {"training_rows": 600, "training_closings": 100, "thin": True},
        "2021-22": {"training_rows": 1500, "training_closings": 100, "thin": False},
    }


def test_rows_our_rule_left_unknown_take_their_fold_s_chance() -> None:
    from snowlight.predict.pool import Rows  # noqa: PLC0415

    scored = pl.DataFrame(
        {"district": ["A"], "day": [DAY], "p": [0.3], "q": [0.1], "outcome": ["open"]}
    )
    truth = pl.DataFrame(
        {
            "district": ["A", "B", "C", "A"],
            "day": [DAY, DAY, DAY, date(2019, 1, 7)],
            "outcome": ["no_school", "no_school", "unknown", "open"],
        }
    )
    labels = pl.DataFrame(
        {
            "district": ["A", "B", "C", "A"],
            "day": [DAY, DAY, DAY, date(2019, 1, 7)],
            "season": [2026, 2026, 2026, 2018],
            "weather": [0, 0, 0, 0],
            "after": [False, False, False, False],
        }
    )
    asked: list[pl.DataFrame] = []

    def chances(cells: pl.DataFrame) -> pl.DataFrame:
        asked.append(cells)
        return cells.with_columns(pl.lit(0.02).alias("p"), pl.lit(0.0).alias("q"))

    found = backtest.truth_rows(scored, truth, labels, chances)
    # A keeps its walk-forward chance with the truth's outcome; B (unknown under our rule) asks
    # its fold; C stays unknown; a day before the blend's archive is left out.
    assert found.select("district", "outcome", "p").rows() == [
        ("A", "no_school", 0.3),
        ("B", "no_school", 0.02),
    ]
    assert asked[0]["district"].to_list() == ["B"]

    class Known:
        def position(self) -> dict[str, int]:
            return {"A": 0, "B": 1}

    rows = Rows(
        np.array([0, 1], dtype=np.int64),
        np.zeros(2, dtype=np.int64),
        np.array([2025, 2026], dtype=np.int64),
        np.array([1.0, 0.0]),
    )
    seen: list[list[int]] = []

    def fit(*args: Any) -> tuple[Any, Any, Any, Any, Any]:
        seen.append(list(args[4]))
        n = len(args[2])
        return None, None, None, np.full(n, 0.07), np.full(n, 0.01)

    cells = pl.DataFrame(
        {"district": ["B", "A", "Z"], "situation": [0, 0, 0], "season": [2026, 2025, 2026]}
    )
    out = backtest.fold_chances(rows, rows, Known(), cells, None, fit=fit)  # type: ignore[arg-type]
    # 2025 has nothing before it; Z is no district the places know.
    assert out.select("district", "p").rows() == [("B", 0.07)]
    assert seen == [[2025]]


def test_the_archive_board_scores_the_live_rule_s_rows_with_their_folds() -> None:
    from competitor.test_score import _row  # noqa: PLC0415

    frame = score.frame_of(
        [
            _row(day=date(2021, 1, 5), y=1.0, ours=0.3, theirs=0.9, winter=True, alert=True),
            _row(day=date(2021, 1, 5), district=1, y=1.0, ours=0.01, theirs=0.0),
            _row(day=date(2024, 1, 9), district=2, zip="55401", y=0.0, ours=0.1, theirs=0.6),
        ]
    )
    kept = backtest.archive_rows(frame, live=True)
    # An unnamed closing where neither side saw winter weather is unknown, as on the winter board.
    assert kept["district"].to_list() == [0, 2]
    assert backtest.archive_rows(frame, live=False).height == 3
    folds = {
        "2020-21": {"training_rows": 507, "training_closings": 316, "thin": True},
        "2021-22": {"training_rows": 757, "training_closings": 497, "thin": True},
        "2023-24": {"training_rows": 1860, "training_closings": 640, "thin": False},
    }
    board = backtest.archive_board(kept, folds, live=True)
    assert board["rule"] == "live_winter"
    assert set(board["folds"]) == {"2020-21", "2023-24"}
    assert set(board["breakdowns"]["season"]) == {"2020-21", "2023-24"}
    assert (board["since"], board["through"]) == ("2021-01-05", "2024-01-09")
    assert backtest.archive_board(kept.clear(), folds, live=True) == {"rows": 0}
    assert backtest.archive_board(frame, folds, live=False)["rule"] == "labels"

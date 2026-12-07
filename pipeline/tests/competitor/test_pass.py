"""One issue's pair, the index, the live scoring and the backtest's parts (every value made up)."""

import json
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl
import pytest

from competitor import test_places_truth as fixtures
from competitor.fakes import FakeReader
from snowlight.competitor import backtest, cli, pairs, places, score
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
        stamp={"districts": 2, "generated_on": "2026-10-14", "schools": 7},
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
    days = cli.live_days(index, timelines.get)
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

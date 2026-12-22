"""Who's winning (live): the per-day histograms of A, B and C, their measures, the file and the
web's golden fixture (every value made up: no real district, school, ZIP code or day)."""

import json
import math
import os
from collections.abc import Mapping, Sequence
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import numpy.typing as npt
import polars as pl
import pytest

from competitor.test_pass import DAY, _world, _zips
from competitor.test_trial_board import _days, _host_with_c
from competitor.test_trial_pass import START, _maker, _predictions, _settings
from snowlight.competitor import (
    calibration,
    cli,
    leaderboard,
    pairs,
    score,
    trial_board,
    trial_issue,
    trial_score,
)
from snowlight.competitor.leaderboard import Totals
from snowlight.competitor.pairs import Issue
from snowlight.competitor.trial_board import BoardIssue
from snowlight.competitor.trial_score import Row
from snowlight.live.publishers import DirPublisher
from snowlight.predict import trial

type Floats = npt.NDArray[np.float64]

EXACT = 1e-12
GOLDEN = (
    Path(__file__).resolve().parents[3]
    / "web"
    / "src"
    / "admin"
    / "tests"
    / "fixtures"
    / "leaderboard-golden.json"
)


# --- rows as the files hold them ------------------------------------------------------------------


def _whole(rng: np.random.Generator, n: int, storm: float) -> Floats:
    """Whole-percent chances (A and C: 1% to 99%), as the pairs and C files hold them."""
    raw = np.clip(np.round(rng.beta(0.3 + 4 * storm, 5.0, n) * 100), 1, 99)
    return np.asarray(raw / 100, dtype=np.float64)


def _tenths(rng: np.random.Generator, n: int, storm: float) -> Floats:
    """B: the competitor's value in tenths, as a pair holds it, clipped to 0 to 99 as
    :func:`formula.chance` does (many calm values are under 0)."""
    value = np.round(rng.normal(-30 + 120 * storm, 35, n) * 10) / 10
    return np.asarray(np.clip(value, 0.0, 99.0) / 100.0, dtype=np.float64)


def _outcomes(rng: np.random.Generator, p: Floats) -> Floats:
    return (rng.random(len(p)) < p).astype(np.float64)


def _weights(rng: np.random.Generator, n: int) -> Floats:
    return rng.integers(1, 30, n).astype(np.float64)


def _assert_same(found: Mapping[str, float | None], want: Mapping[str, float | None]) -> None:
    assert list(found) == list(want)
    for name, value in want.items():
        got = found[name]
        if value is None or got is None:
            assert got is None, name
            assert value is None, name
        else:
            assert got == pytest.approx(value, abs=EXACT, rel=0), name


def _all_measures(
    chances: Mapping[str, Floats], y: Floats, w: Floats
) -> dict[str, dict[str, float | None]]:
    """The rule's own measures on the rows (``trial_score.measures``: score.py, calibration.py)."""
    a = chances["A"]
    return {m: trial_score.measures(p, y, w, a, of_a=m == "A") for m, p in chances.items()}


# --- the measures ---------------------------------------------------------------------------------


@pytest.mark.parametrize("seed", range(12))
def test_the_histogram_measures_equal_the_row_measures_on_random_rows(seed: int) -> None:
    rng = np.random.default_rng(seed)
    n = int(rng.integers(5, 400))
    storm = float(rng.random())
    chances = {"A": _whole(rng, n, storm), "B": _tenths(rng, n, storm), "C": _whole(rng, n, storm)}
    y = _outcomes(rng, chances["A"])
    w = _weights(rng, n)
    want = _all_measures(chances, y, w)
    sums = {m: Totals.of(p, y, w) for m, p in chances.items()}
    found = leaderboard.scores(sums)
    for m, p in chances.items():
        _assert_same(found[m], want[m])
        # Each measure against its own module too.
        values = found[m]
        assert values["brier"] == pytest.approx(score.brier(p, y, w), abs=EXACT, rel=0)
        assert values["log_loss"] == pytest.approx(score.log_loss(p, y, w), abs=EXACT, rel=0)
        auc = score.auc(p, y, w)
        assert (values["auc"] is None) == (auc is None)
        if auc is not None:
            assert values["auc"] == pytest.approx(auc, abs=EXACT, rel=0)
        ece = calibration.ece_mce(calibration.bins(calibration.bin_of(p), p, y, w))[0]
        assert values["ece"] == pytest.approx(ece, abs=EXACT, rel=0)
        assert leaderboard.calls(sums[m]) == pytest.approx(trial_score.calls(p, w), abs=EXACT)


def test_the_measures_of_many_days_added_equal_those_of_their_rows_together() -> None:
    rng = np.random.default_rng(7)
    parts: list[tuple[dict[str, Floats], Floats, Floats]] = []
    for day in range(40):
        n = int(rng.integers(1, 60))
        storm = 0.8 if day % 9 == 0 else 0.05
        chances = {"A": _whole(rng, n, storm), "B": _tenths(rng, n, storm)}
        parts.append((chances, _outcomes(rng, chances["A"]), _weights(rng, n)))
    added = {m: Totals.empty() for m in ("A", "B")}
    for chances, y, w in parts:
        for m, p in chances.items():
            added[m].add(Totals.of_hist(Totals.of(p, y, w).hist()))
    together = {m: np.concatenate([c[m] for c, _, _ in parts]) for m in ("A", "B")}
    y = np.concatenate([part[1] for part in parts])
    w = np.concatenate([part[2] for part in parts])
    want = _all_measures(together, y, w)
    found = leaderboard.scores(added)
    for m in ("A", "B"):
        _assert_same(found[m], want[m])


def test_the_edges_no_closing_every_closing_no_high_calls_and_a_s_recall_zero() -> None:
    a = np.array([0.01, 0.2, 0.3])
    b = np.array([0.0, 0.951, 0.4])
    w = np.array([3.0, 2.0, 1.0])
    for y in (np.zeros(3), np.ones(3), np.array([1.0, 0.0, 0.0])):
        want = _all_measures({"A": a, "B": b}, y, w)
        found = leaderboard.scores({"A": Totals.of(a, y, w), "B": Totals.of(b, y, w)})
        for m in ("A", "B"):
            _assert_same(found[m], want[m])
    # Nothing closed: no AUC and no false alarms at A's recall; A never at 50%: its recall is 0.
    none = leaderboard.scores({"A": Totals.of(a, np.zeros(3), w), "B": Totals.of(b, 0 * w, w)})
    assert none["A"]["auc"] is None
    assert none["B"]["fa_at_a_recall"] is None
    some = leaderboard.scores(
        {"A": Totals.of(a, np.array([1.0, 0, 0]), w), "B": Totals.of(b, np.array([1.0, 0, 0]), w)}
    )
    assert some["A"]["prec50"] is None
    assert some["B"]["fa_at_a_recall"] is None
    assert some["B"]["prec90"] == 0.0
    with pytest.raises(ValueError, match="no bin"):
        Totals.of(np.array([1.2]), np.ones(1), np.ones(1))


def test_wins_count_a_measure_only_when_one_is_strictly_best() -> None:
    values: dict[str, dict[str, float | None]] = {
        "A": {"auc": 0.8, "brier": 0.1, "ece": 0.02, "prec50": 0.9, "fa_at_a_recall": 3.0,
              "prec90": None, "prec99": 1.0, "log_loss": 0.3},
        "B": {"auc": 0.7, "brier": 0.1, "ece": 0.01, "prec50": 0.95, "fa_at_a_recall": 2.0,
              "prec90": 0.9, "prec99": 0.5, "log_loss": 0.4},
    }  # fmt: skip
    # AUC, precision at 99% and log loss to A; ECE, precision at 50% and false alarms to B; the
    # Brier score ties and precision at 90% is A's to lack: neither counts.
    assert leaderboard.wins(values) == {"A": 3, "B": 3}


# --- the comparisons' rows ------------------------------------------------------------------------


def _board_frame(rng: np.random.Generator, day: date, issue: str, districts: int) -> pl.DataFrame:
    """A made-up live board issue: each district's schools in one to three ZIP codes."""
    rows: list[dict[str, Any]] = []
    a = _whole(rng, districts, 0.4)
    y = _outcomes(rng, a)
    for k in range(districts):
        for z in range(int(rng.integers(1, 4))):
            b = float(_tenths(rng, 1, 0.4)[0])
            rows.append(
                {
                    "day": day,
                    "issue": issue,
                    "district": k,
                    "zip": f"{10000 + 10 * k + z}",
                    "state": "NY",
                    "region": "northeast",
                    "alert": True,
                    "storm": True,
                    "winter": True,
                    "y": float(y[k]),
                    "delayed": 0.0,
                    "ours": float(a[k]),
                    "ours_any": float(a[k]),
                    "theirs": b,
                    "value": b * 100,
                    "weight": float(rng.integers(1, 12)),
                }
            )
    return score.frame_of(rows)


def _rows_of(blocks: Mapping[leaderboard.Key, Mapping[str, Any]], unit: str) -> dict[str, Totals]:
    """Each model's totals over every issue of one comparison's blocks."""
    models = next(iter(blocks.values()))[unit]["models"]
    return {
        m: _sum([Totals.of_hist(b[unit]["models"][m]) for b in blocks.values()]) for m in models
    }


def _sum(found: Sequence[Totals]) -> Totals:
    total = Totals.empty()
    for t in found:
        total.add(t)
    return total


def test_a_and_b_on_the_live_board_s_rows_by_school_days_and_district_days() -> None:
    rng = np.random.default_rng(11)
    frame = pl.concat(
        [
            _board_frame(rng, date(2026, 12, d), i, 25)
            for d in (7, 8)
            for i in ("evening", "morning")
        ]
    )
    blocks = leaderboard.board_blocks(frame)
    assert sorted(blocks) == [
        (date(2026, 12, d), i) for d in (7, 8) for i in ("evening", "morning")
    ]
    # School-days: the board's own rows exactly; its school-day scores over every issue.
    school = _rows_of(blocks, "school_day")
    pair = score.school_pair(frame)
    want = _all_measures({"A": pair.ours, "B": pair.theirs}, pair.y, pair.w)
    found = leaderboard.scores(school)
    for m in ("A", "B"):
        _assert_same(found[m], want[m])
    board = score.board(frame)["units"]
    assert round(found["A"]["brier"] or 0, 5) == board["school_day"]["ours"]["brier"]
    assert round(found["B"]["brier"] or 0, 5) == board["school_day"]["theirs"]["brier"]
    assert sum(b["school_day"]["rows"] for b in blocks.values()) == frame.height
    # District-days: the board's district rows, B (a mean over ZIP codes) to its nearest tenth of
    # a percent: within 0.0005 of the board's.
    districts = score.district_frame(frame)
    held_b = leaderboard.bin_of(districts["theirs"].to_numpy()) / leaderboard.SCALE
    assert np.max(np.abs(held_b - districts["theirs"].to_numpy())) <= 0.0005 + EXACT
    want = _all_measures(
        {"A": districts["ours"].to_numpy(), "B": held_b},
        districts["y"].to_numpy(),
        np.ones(districts.height),
    )
    found = leaderboard.scores(_rows_of(blocks, "district_day"))
    for m in ("A", "B"):
        _assert_same(found[m], want[m])
    assert found["A"]["brier"] == pytest.approx(
        score.brier(
            districts["ours"].to_numpy(), districts["y"].to_numpy(), np.ones(districts.height)
        ),
        abs=EXACT,
    )
    assert sum(b["district_day"]["rows"] for b in blocks.values()) == districts.height
    assert leaderboard.board_blocks(score.frame_of([])) == {}


def _trial_rows(rng: np.random.Generator, day: date, issue: str, n: int) -> list[Row]:
    a, c = _whole(rng, n, 0.5), _whole(rng, n, 0.5)
    y = _outcomes(rng, a)
    return [
        Row(f"36{k:05d}", "NY", "northeast", day, issue, float(rng.integers(1, 20)),
            None if k % 7 == 3 else int(y[k]), float(a[k]), float(c[k]))
        for k in range(n)
    ]  # fmt: skip


def test_a_and_c_on_the_trial_s_rows_only_where_the_outcome_is_known() -> None:
    rng = np.random.default_rng(5)
    rows = [
        r
        for d in (10, 11)
        for i in ("evening", "morning")
        for r in _trial_rows(rng, date(2026, 12, d), i, 30)
    ]
    blocks = leaderboard.trial_blocks(rows)
    known = [r for r in rows if r.y is not None]
    a = np.array([r.a for r in known])
    c = np.array([r.c for r in known])
    y = np.array([float(r.y or 0) for r in known])
    w = np.array([r.w for r in known])
    found = leaderboard.scores(_rows_of(blocks, "school_day"))
    want = _all_measures({"A": a, "C": c}, y, w)
    for m in ("A", "C"):
        _assert_same(found[m], want[m])
    # The rule's own measures on the same rows (school-days).
    judged = trial_score.measures(c, y, w, a, of_a=False)
    _assert_same(found["C"], judged)
    found = leaderboard.scores(_rows_of(blocks, "district_day"))
    want = _all_measures({"A": a, "C": c}, y, np.ones(len(y)))
    for m in ("A", "C"):
        _assert_same(found[m], want[m])
    assert leaderboard.trial_blocks([replace(r, y=None) for r in rows]) == {}


def _c_file(
    day: date, issue: str, rows: Sequence[tuple[int, int]], stamp: Mapping[str, Any]
) -> trial_issue.CFile:
    moment = pairs.issued_at(day, Issue(issue))
    return trial_issue.CFile(
        day=day,
        issue=Issue(issue),
        issued_at=moment,
        predictions_at=trial_issue.zulu(moment - timedelta(minutes=23)),
        cycle=moment - timedelta(hours=3),
        pair_cycle=moment - timedelta(hours=2),
        directory=dict(stamp),
        model="m",
        morning=1,
        fit=None,
        served="A",
        rows=tuple(
            trial_issue.CRow(k, f"36{k:05d}", "NY", 3, 50, c, c, 300, 0, 1, 50) for k, c in rows
        ),
    )


def test_all_three_on_the_board_s_rows_of_the_districts_a_c_file_holds() -> None:
    rng = np.random.default_rng(9)
    stamp = {"generated_on": "2026-10-14", "schools": 9, "districts": 9}
    day = date(2026, 12, 10)
    part = _board_frame(rng, day, "morning", 12)
    files = {(day, "morning"): _c_file(day, "morning", [(1, 70), (4, 20), (9, 99)], stamp)}
    issues = [BoardIssue(day, "morning", stamp, part)]
    blocks = leaderboard.all_three_blocks(issues, files)
    [(key, units)] = blocks.items()
    assert key == (day, "morning")
    held = part.filter(pl.col("district").is_in([1, 4, 9]))
    assert units["school_day"]["rows"] == held.height
    c = held["district"].replace_strict({1: 0.7, 4: 0.2, 9: 0.99}).to_numpy().astype(np.float64)
    want = _all_measures(
        {"A": held["ours"].to_numpy(), "B": held["theirs"].to_numpy(), "C": c},
        held["y"].to_numpy(),
        held["weight"].to_numpy(),
    )
    found = leaderboard.scores(_rows_of(blocks, "school_day"))
    for m in ("A", "B", "C"):
        _assert_same(found[m], want[m])
    assert units["district_day"]["rows"] == 3
    c_hist = Totals.of_hist(units["district_day"]["models"]["C"])
    assert {int(i) for i in np.flatnonzero(c_hist.closed + c_hist.open)} == {700, 200, 990}
    # Another edition than the C file's, or no C file: no rows of all three.
    other = [replace(issues[0], directory={**stamp, "schools": 8})]
    assert leaderboard.all_three_blocks(other, files) == {}
    assert leaderboard.all_three_blocks(issues, {}) == {}


# --- the file -------------------------------------------------------------------------------------


def _blocks(n: int) -> dict[str, Any]:
    rng = np.random.default_rng(n)
    rows = leaderboard.Rows(
        {"A": _whole(rng, n, 0.3), "B": _tenths(rng, n, 0.3)},
        _outcomes(rng, _whole(rng, n, 0.3)),
        _weights(rng, n),
    )
    return {"school_day": rows.block(), "district_day": rows.block()}


def test_the_file_appends_replaces_what_is_scored_again_and_never_prunes() -> None:
    now = datetime(2026, 12, 9, 13, tzinfo=UTC)
    first = {(date(2026, 12, 7), "morning"): {"ab": _blocks(5)}}
    data = leaderboard.update(None, first, now)
    assert data is not None
    assert leaderboard.days_of(data) == first
    body = json.loads(data)
    assert body["scale"] == leaderboard.SCALE
    assert body["comparisons"] == {"ab": ["A", "B"], "ac": ["A", "C"], "abc": ["A", "B", "C"]}
    # Aggregates only: no district, school or ZIP code anywhere.
    assert set(body["days"][0]) == {"day", "issue", "ab"}
    assert set(body["days"][0]["ab"]["school_day"]) == {"rows", "models"}
    # Nothing new: nothing written.
    assert leaderboard.update(data, first, now + timedelta(hours=8)) is None
    assert leaderboard.update(data, {}, now + timedelta(hours=8)) is None
    # A new issue is appended, an issue scored again replaced, one not scored this run kept.
    second = {
        (date(2026, 12, 8), "evening"): {
            "ab": _blocks(6),
            "ac": {"school_day": {"rows": 1, "models": {"A": [[10, 1, 0]], "C": [[20, 1, 0]]}}},
        },
    }
    later = leaderboard.update(data, second, now + timedelta(days=1))
    assert later is not None
    held = leaderboard.days_of(later)
    assert held == {**first, **second}
    replaced = {(date(2026, 12, 8), "evening"): {"ab": _blocks(7)}}
    again = leaderboard.days_of(leaderboard.update(later, replaced, now) or b"")
    assert again[(date(2026, 12, 8), "evening")]["ab"] == _blocks(7)
    assert (
        again[(date(2026, 12, 8), "evening")]["ac"] == second[(date(2026, 12, 8), "evening")]["ac"]
    )
    assert again[(date(2026, 12, 7), "morning")] == first[(date(2026, 12, 7), "morning")]
    assert [d["day"] for d in json.loads(later)["days"]] == ["2026-12-07", "2026-12-08"]


def test_an_issue_on_a_planned_break_day_is_dropped_as_the_truth_no_longer_scores_it() -> None:
    # A file held from before the truth left out planned break days: Thanksgiving week's Tuesday
    # and the first day of the winter break beside a school day like any other.
    now = datetime(2026, 12, 21, 13, tzinfo=UTC)
    school_day = {(date(2026, 12, 17), "morning"): {"ab": _blocks(5)}}
    breaks = {
        (date(2026, 11, 24), "evening"): {"ab": _blocks(6)},
        (date(2026, 12, 18), "morning"): {
            "ab": _blocks(7),
            "ac": {"school_day": {"rows": 1, "models": {"A": [[10, 1, 0]], "C": [[20, 1, 0]]}}},
        },
    }
    held = leaderboard.body_of({**school_day, **breaks}, now - timedelta(days=2))
    # Nothing new scored this run: the file is written once more, without the break days.
    after = leaderboard.update(held, {}, now)
    assert after is not None
    assert leaderboard.days_of(after) == school_day
    assert leaderboard.update(after, {}, now) is None
    # A break day's issue never enters, scored or not.
    assert leaderboard.update(after, breaks, now) is None


@pytest.mark.parametrize(
    "data",
    [
        b"not json",
        b"[]",
        b'{"schema_version": 2, "scale": 1000, "days": []}',
        b'{"schema_version": 1, "scale": 100, "days": []}',
        b'{"schema_version": 1, "scale": 1000, "days": [{"day": "x", "issue": "morning"}]}',
        json.dumps(
            {
                "schema_version": 1,
                "scale": 1000,
                "days": [
                    {
                        "day": "2026-12-07",
                        "issue": "morning",
                        "ab": {"school_day": {"rows": 1, "models": {"A": []}}},
                    }
                ],
            }
        ).encode(),
    ],
)
def test_a_file_that_does_not_read_is_never_written_over(data: bytes) -> None:
    with pytest.raises(leaderboard.LeaderboardError):
        leaderboard.update(data, {}, datetime(2026, 12, 9, tzinfo=UTC))


def test_the_leaderboard_is_kept_for_good_and_read_through_the_writer(tmp_path: Path) -> None:
    assert leaderboard.KEY == "v1/competitor/leaderboard.json"
    assert leaderboard.KEY.startswith(pairs.KEPT_FOR_GOOD)
    assert not leaderboard.KEY.startswith(pairs.PRUNABLE)
    assert not any(
        kept.startswith(prune) or prune.startswith(kept)
        for kept in pairs.KEPT_FOR_GOOD
        for prune in pairs.PRUNABLE
    )
    writer = DirPublisher(tmp_path)
    writer.write({leaderboard.KEY: b"now"})

    def answer(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"stale")

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        store = cli.PagesStore(cli.Http(client), "https://live.invalid/", writer)
        assert store.read(leaderboard.KEY) == b"now"


# --- in competitor score ------------------------------------------------------------------------


def _scored(tmp_path: Path) -> tuple[DirPublisher, Any, Any, set[cli.Key], trial_board.Result]:
    world = _world(_predictions())
    store = _host_with_c(tmp_path, world)
    days = _days(world)
    # As competitor score reads them: from the pair files, the competitor's value in tenths.
    districts = len(world.directory.district_ids)
    found_pairs = [
        pairs.from_bytes(
            pairs.to_bytes(cli.issue_parts(world, _zips(world), DAY, i)[0], districts), world.zctas
        )
        for i in Issue
    ]
    fresh_frame = cli.scored_rows(found_pairs, days, world.directory, _zips(world), world.zctas)
    fresh = cli.fresh_issues(found_pairs, days, world.directory)
    issues = cli.board_issues(fresh_frame, fresh, world.directory, {}, START)
    trialed = trial_board.score_trial(
        store,
        world.directory,
        days.final,
        cli.trial_outcomes(days, world.directory, {}),
        issues,
        datetime(2026, 12, 8, 13, tzinfo=UTC),
        _settings(),
    )
    return store, world, fresh_frame, fresh, trialed


def test_competitor_score_writes_the_leaderboard_once_and_nothing_when_nothing_is_new(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    store, world, fresh_frame, fresh, trialed = _scored(tmp_path)
    settings = _settings()
    monkeypatch.setattr(trial, "load_settings", lambda: settings)
    assert len(trialed.rows) == 2  # one district at both issues, with its outcome
    assert sorted(trialed.c_files) == [(DAY, "evening"), (DAY, "morning")]
    now = datetime(2026, 12, 8, 13, tzinfo=UTC)
    files = cli.leaderboard_files(
        store, fresh_frame, fresh_frame, fresh, world.directory, {}, trialed, now
    )
    assert sorted(files) == [leaderboard.KEY]
    days = leaderboard.days_of(files[leaderboard.KEY])
    assert sorted(days) == [(DAY, "evening"), (DAY, "morning")]
    for comparisons in days.values():
        assert sorted(comparisons) == ["ab", "abc", "ac"]
    # A and C on the trial's rows: the scoreboard's trial key, to its 6 places.
    sums, rows = leaderboard.totals(days, "ac", "school_day")
    assert rows == trialed.key["rows"]
    found = leaderboard.scores(sums)
    for m in ("A", "C"):
        for name, value in trialed.key["measures"][m].items():
            if name in leaderboard.MEASURES:
                got = found[m][name]
                assert (got is None and value is None) or round(got or 0, 6) == value, name
    # A and B: the live board's school-day scores.
    sums, rows = leaderboard.totals(days, "ab", "school_day")
    assert rows == fresh_frame.height
    board = score.board(fresh_frame)["units"]["school_day"]
    assert round(leaderboard.scores(sums)["B"]["brier"] or 0, 5) == board["theirs"]["brier"]
    store.write(files)
    # Nothing new: nothing written.
    again = cli.leaderboard_files(
        store,
        fresh_frame,
        fresh_frame,
        fresh,
        world.directory,
        {},
        trialed,
        now + timedelta(hours=8),
    )
    assert again == {}
    # The trial's part failed this run: A and B are still scored, A and C kept as held.
    failed = trial_board.Result(key={"error": "x"})
    kept = cli.leaderboard_files(
        store, fresh_frame, fresh_frame, fresh, world.directory, {}, failed, now
    )
    assert kept == {}
    # A held file that does not read is never written over, and nothing stops the board.
    store.write({leaderboard.KEY: b"broken"})
    assert (
        cli.leaderboard_files(
            store, fresh_frame, fresh_frame, fresh, world.directory, {}, trialed, now
        )
        == {}
    )
    assert store.read(leaderboard.KEY) == b"broken"


def test_trial_settings_that_do_not_read_leave_out_all_three_but_never_a_and_b(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store, world, fresh_frame, fresh, _ = _scored(tmp_path)

    def broken() -> trial.Settings:
        raise trial.TrialError("the trial's settings do not read")

    monkeypatch.setattr(trial, "load_settings", broken)
    failed = trial_board.Result(key={"error": "the trial's settings do not read"})
    now = datetime(2026, 12, 8, 13, tzinfo=UTC)
    files = cli.leaderboard_files(
        store, fresh_frame, fresh_frame, fresh, world.directory, {}, failed, now
    )
    assert "all three not scored this run" in capsys.readouterr().out
    days = leaderboard.days_of(files[leaderboard.KEY])
    assert sorted(days) == [(DAY, "evening"), (DAY, "morning")]
    assert [sorted(comparisons) for comparisons in days.values()] == [["ab"], ["ab"]]
    _, rows = leaderboard.totals(days, "ab", "school_day")
    assert rows == fresh_frame.height


def test_a_weekday_open_or_given_up_for_the_rule_enters_neither_a_and_c_nor_all_three(
    tmp_path: Path,
) -> None:
    """Only the evening issue has its C file and the morning's is neither made nor skipped: the
    weekday is open for the rule until it is given up, 72 hours after it is over. Scored while
    open, its evening rows would be kept for good once it is given up, so they wait, and never
    enter."""
    world = _world(_predictions())
    store = DirPublisher(tmp_path / "host")
    maker = _maker()
    pair, found, inputs = cli.issue_parts(world, _zips(world), DAY, Issue.EVENING)
    maker.add(pair, found, world.directory, _zips(world), inputs)
    store.write(maker.files(START))
    days = _days(world)
    seen = []
    for now in (datetime(2026, 12, 8, 13, tzinfo=UTC), datetime(2026, 12, 14, 13, tzinfo=UTC)):
        trialed = trial_board.score_trial(
            store,
            world.directory,
            days.final,
            cli.trial_outcomes(days, world.directory, {}),
            [],
            now,
            _settings(),
        )
        seen.append(DAY.isoformat() in trialed.key["gave_up"])
        assert trialed.rows == []
        assert trialed.c_files == {}
    assert seen == [False, True]
    # With both files the weekday is final for the rule and enters (as in competitor score).
    _, _, _, _, trialed = _scored(tmp_path / "both")
    assert sorted({(r.day, r.issue) for r in trialed.rows}) == [(DAY, "evening"), (DAY, "morning")]
    assert sorted(trialed.c_files) == [(DAY, "evening"), (DAY, "morning")]


# --- the web's golden fixture ---------------------------------------------------------------------


GOLDEN_START = date(2026, 10, 28)
GOLDEN_TRIAL = date(2026, 12, 10)
GOLDEN_END = date(2026, 12, 18)
GOLDEN_CASES: Sequence[tuple[str, str, str | None, str | None, str]] = (
    ("ab", "school_day", None, None, "both"),
    ("ab", "district_day", None, None, "both"),
    ("ab", "school_day", "2026-11-01", "2026-11-30", "evening"),
    ("ab", "school_day", "2026-12-01", "2026-12-18", "morning"),
    ("ac", "school_day", None, None, "both"),
    ("ac", "district_day", "2026-12-14", "2026-12-18", "both"),
    ("ac", "school_day", "2026-12-10", "2026-12-11", "evening"),
    ("abc", "school_day", None, None, "both"),
    ("abc", "district_day", None, None, "morning"),
    ("abc", "school_day", "2026-12-15", "2026-12-15", "both"),
)
"""Each case: the comparison, the unit, the first and last day (``None``: open) and the issue."""


def _golden_rows() -> dict[leaderboard.Key, dict[str, dict[str, leaderboard.Rows]]]:
    """SYNTHETIC: made-up rows of every weekday issue from Oct 28 to Dec 18, 2026, on the files'
    own grids (A and C whole percents, B tenths), a storm now and then."""
    rng = np.random.default_rng(20261209)
    found: dict[leaderboard.Key, dict[str, dict[str, leaderboard.Rows]]] = {}
    day = GOLDEN_START
    while day <= GOLDEN_END:
        storm = 0.85 if rng.random() < 0.25 else 0.05  # a storm day now and then
        for issue in ("evening", "morning"):
            if day.isoweekday() > 5:  # weekdays only
                continue
            comparisons: dict[str, dict[str, leaderboard.Rows]] = {}
            for name, n in (("ab", 20), ("ac", 12), ("abc", 8)):
                if name != "ab" and day < GOLDEN_TRIAL:
                    continue
                units: dict[str, leaderboard.Rows] = {}
                for unit in leaderboard.UNITS:
                    m = int(rng.integers(max(1, n // 2), n + 1))
                    a = _whole(rng, m, storm)
                    chances = {"A": a}
                    if "B" in leaderboard.COMPARISONS[name]:
                        chances["B"] = _tenths(rng, m, storm)
                    if "C" in leaderboard.COMPARISONS[name]:
                        chances["C"] = _whole(rng, m, storm)
                    weight = _weights(rng, m) if unit == "school_day" else np.ones(m)
                    # The truth half A's and half C's where C is: a closer race.
                    truth = (a + chances["C"]) / 2 if "C" in chances else a
                    units[unit] = leaderboard.Rows(chances, _outcomes(rng, truth), weight)
                comparisons[name] = units
            found[(day, issue)] = comparisons
        day += timedelta(days=1)
    return found


def _picked(key: leaderboard.Key, first: str | None, last: str | None, issue: str) -> bool:
    day = key[0].isoformat()
    return (
        (first is None or day >= first)
        and (last is None or day <= last)
        and (issue == "both" or key[1] == issue)
    )


def golden() -> dict[str, Any]:
    """The web's golden fixture: a SYNTHETIC leaderboard and, for each case, every model's 8
    measures and calls as the rule's own measures (score.py, calibration.py) give them on the
    rows of that case's issues together."""
    rows = _golden_rows()
    days = {
        key: {name: {u: r.block() for u, r in units.items()} for name, units in comparisons.items()}
        for key, comparisons in rows.items()
    }
    body = json.loads(leaderboard.body_of(days, datetime(2026, 12, 19, 13, tzinfo=UTC)))
    cases: list[dict[str, Any]] = []
    for name, unit, first, last, issue in GOLDEN_CASES:
        picked = [
            units[name][unit]
            for key, units in sorted(rows.items())
            if name in units and _picked(key, first, last, issue)
        ]
        chances = {
            m: np.concatenate([r.chances[m] for r in picked]) for m in leaderboard.COMPARISONS[name]
        }
        y = np.concatenate([r.y for r in picked])
        w = np.concatenate([r.w for r in picked])
        cases.append(
            {
                "comparison": name,
                "unit": unit,
                "from": first,
                "to": last,
                "issue": issue,
                "rows": len(y),
                "weight": float(np.sum(w)),
                "closed": float(np.sum(w * y)),
                "measures": _all_measures(chances, y, w),
                "calls": {m: trial_score.calls(p, w) for m, p in chances.items()},
            }
        )
    return {"leaderboard": body, "cases": cases}


def _close(found: Any, want: Any) -> bool:
    if isinstance(want, dict):
        return (
            isinstance(found, dict)
            and found.keys() == want.keys()
            and all(_close(found[k], want[k]) for k in want)
        )
    if isinstance(want, list):
        return (
            isinstance(found, list)
            and len(found) == len(want)
            and all(_close(f, w) for f, w in zip(found, want, strict=True))
        )
    if isinstance(want, float) and isinstance(found, (int, float)):
        return math.isclose(found, want, rel_tol=0, abs_tol=EXACT)
    return bool(found == want)


def test_the_web_s_golden_fixture_is_the_one_python_makes() -> None:
    made = json.loads(json.dumps(golden()))
    if os.environ.get("SNOWLIGHT_WRITE_FIXTURES") == "1":
        GOLDEN.write_text(json.dumps(made, indent=2) + "\n", encoding="utf-8")
    held = json.loads(GOLDEN.read_text(encoding="utf-8"))
    assert held["leaderboard"]["days"] == made["leaderboard"]["days"]
    assert _close(held, made)
    # Its histograms give the same measures in Python, to 1e-12.
    days = leaderboard.days_of(json.dumps(held["leaderboard"]).encode())
    for case in held["cases"]:
        keys = [k for k in days if _picked(k, case["from"], case["to"], case["issue"])]
        sums, rows = leaderboard.totals(days, case["comparison"], case["unit"], keys)
        assert rows == case["rows"]
        found = leaderboard.scores(sums)
        for m, want in case["measures"].items():
            _assert_same(found[m], want)

"""The fair board: districts chosen before the day, their sums and scores, and its key in the
scoreboard (every value made up: no real district, school, ZIP code or day)."""

import hashlib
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
import pytest

from competitor import test_places_truth as fixtures
from competitor.test_leaderboard import _c_file
from competitor.test_pass import DAY, _index, _world, _zips
from competitor.test_trial_board import _days
from snowlight.competitor import cli, fair, pairs, score, trial_board, truth
from snowlight.competitor.pairs import Issue
from snowlight.live.publishers import DirPublisher
from snowlight.predict import live_read
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.vocab import Status

GOLDEN = (
    Path(__file__).resolve().parents[3]
    / "web"
    / "src"
    / "admin"
    / "tests"
    / "fixtures"
    / "fair-golden.json"
)
CLOSED = truth.Shown(Status.CLOSED, None)
DELAYED = truth.Shown(Status.DELAYED, None)
SCHOOLS = 2


def _places(count: int, region: str = "northeast", schools: int = SCHOOLS) -> fair.Districts:
    """``count`` districts of ``schools`` schools each, district k's schools in a row."""
    return fair.Districts(
        weight=np.full(count, float(schools)),
        region=np.array([region] * count),
        schools=[np.arange(k * schools, (k + 1) * schools) for k in range(count)],
        at={f"36{k:05d}": k for k in range(count)},
    )


def _lit(ks: Sequence[int], status: truth.Shown, schools: int = SCHOOLS) -> dict[int, truth.Shown]:
    return {k * schools + s: status for k in ks for s in range(schools)}


def _mask(count: int, ks: Sequence[int]) -> fair.Mask:
    found = np.zeros(count, dtype=bool)
    found[list(ks)] = True
    return found


def _taken(chosen: fair.Chosen, choice: str) -> list[int]:
    return [int(k) for k in np.flatnonzero(chosen.take[choice])]


# --- the choice -----------------------------------------------------------------------------------


def test_a_district_is_chosen_by_what_was_known_before_the_day_whatever_it_did() -> None:
    # 0 to 2 are on a past list, 3 to 5 were shown on an earlier day, 6 to 8 on neither; in each
    # three one closed, one was delayed and one was quiet. The present board takes every closing
    # and delay and only the quiet district it calls carried (2).
    count = 9
    places = _places(count)
    shown = _lit([0, 3, 6], CLOSED) | _lit([1, 4, 7], DELAYED)
    ever = np.array([2.0, 2, 0, 2, 2, 0, 2, 2, 0])
    past, earlier = _mask(count, [0, 1, 2]), _mask(count, [3, 4, 5])
    chosen = fair.choose(DAY, truth.Told(shown), ever, places, past, earlier, {2: DAY})
    assert _taken(chosen, "fair") == [0, 1, 2, 3, 4, 5]
    assert _taken(chosen, "lists") == [0, 1, 2]
    assert _taken(chosen, "every") == list(range(9))
    assert _taken(chosen, "board") == [0, 1, 2, 3, 4, 6, 7]
    assert np.flatnonzero(chosen.closed).tolist() == [0, 3, 6]
    assert np.flatnonzero(chosen.delayed).tolist() == [1, 4, 7]
    # The same districts on a day that ended the other way round: the fair ones are the same.
    turned = fair.choose(
        DAY,
        truth.Told(_lit([2, 5, 8], CLOSED)),
        np.array([0.0, 0, 2, 0, 0, 2, 0, 0, 2]),
        places,
        _mask(count, [0, 1, 2]),
        _mask(count, [3, 4, 5]),
        {2: DAY},
    )
    assert _taken(turned, "fair") == _taken(chosen, "fair")
    assert _taken(turned, "board") == [2, 5, 8]  # the present board's change with the outcome


def test_a_district_whose_lines_went_dark_or_that_was_partly_shown_is_never_open() -> None:
    count = 3
    places = _places(count, schools=10)
    # 0 showed a status on 2 of 10 schools that is gone by the day's end, 1 on one of ten, 2
    # still shows 3 of 10.
    ever = np.array([2.0, 1.0, 3.0])
    shown = {20 + s: CLOSED for s in range(3)}
    everyone = _mask(count, [0, 1, 2])
    told = truth.Told(shown)
    chosen = fair.choose(DAY, told, ever, places, everyone, everyone, dict.fromkeys(range(3), DAY))
    assert _taken(chosen, "fair") == _taken(chosen, "every") == [1]
    assert _taken(chosen, "board") == [0, 1]  # the present board reads the gone lines as open
    # The two left out are counted, by why; one nothing chose beforehand is not.
    assert {w: np.flatnonzero(m).tolist() for w, m in chosen.left_out.items()} == {
        "dark": [0],
        "part": [2],
    }
    nobody = np.zeros(count, dtype=bool)
    unpicked = fair.choose(DAY, told, ever, places, nobody, nobody, {})
    assert not any(m.any() for m in unpicked.left_out.values())
    # Both issues' rows, where they have a chance: district 2 has none of the competitor's.
    chances = fair.Chances(
        a=np.full(count, 0.2),
        b=np.array([0.5, 0.5, np.nan]),
        c=np.array([0.3, 0.3, 0.3]),
        alert=everyone,
        wintry=nobody,
    )
    day = fair.day_of(DAY, chosen, [chances, chances], places)
    assert day["left_out"] == {"trial": [2, 0], "winter": [2, 0]}
    key = fair.board([day, {**day, "day": "2026-12-08"}])
    assert key["left_out"] == {"trial": {"dark": 4, "part": 0}, "winter": {"dark": 4, "part": 0}}


def test_one_school_of_many_taken_back_leaves_its_district_out_as_gone_dark() -> None:
    # One of 20 schools is under the tenth that still reads as open: only its being taken back
    # says the district is unknown.
    places = _places(2, schools=20)
    everyone = _mask(2, [0, 1])
    told = truth.Told({}, frozenset({7}))
    ever = np.array([1.0, 1.0])
    chosen = fair.choose(DAY, told, ever, places, everyone, everyone, {0: DAY, 1: DAY})
    for choice in fair.CHOICES:
        assert _taken(chosen, choice) == [1], choice
    assert np.flatnonzero(chosen.left_out["dark"]).tolist() == [0]
    assert not chosen.left_out["part"].any()


def test_shown_before_counts_finished_days_strictly_before_in_the_same_school_year() -> None:
    lit = {
        date(2026, 5, 20): {0},  # the school year before
        date(2026, 12, 4): {1},
        DAY: {2},
        date(2026, 12, 8): {3},
    }
    assert np.flatnonzero(fair.shown_before(lit, DAY, 5)).tolist() == [1]
    assert np.flatnonzero(fair.shown_before(lit, date(2026, 12, 8), 5)).tolist() == [1, 2]
    assert not fair.shown_before({}, DAY, 5).any()


def test_a_list_known_to_go_unread_chooses_no_district_of_its_own_on_those_days() -> None:
    lists = fair.Lists(
        {
            "tegna-aaaa": frozenset({"3600000", "3600001"}),
            "gray-bbbb": frozenset({"3600001", "3600002", "9900000"}),
        },
        2026,
    )
    at = {f"36{k:05d}": k for k in range(4)}
    first, last = date(2026, 12, 17), date(2026, 12, 22)
    for day in (first, last):
        assert np.flatnonzero(lists.carry(day, at)).tolist() == [1, 2]
        assert np.flatnonzero(lists.silent(day, at)).tolist() == [0]
    for day in (first - timedelta(days=1), last + timedelta(days=1)):
        assert np.flatnonzero(lists.carry(day, at)).tolist() == [0, 1, 2]
        assert not lists.silent(day, at).any()


def test_a_change_to_the_unread_lists_raises_the_reading() -> None:
    # A day scored before the change is held as it was until READING says to score it again.
    # With a new entry: raise fair.READING by one, then put both here.
    unread = (("tegna-", date(2026, 12, 17), date(2026, 12, 22)),)
    assert fair.READING == 3
    assert unread == fair.UNREAD_LISTS


def test_the_past_lists_are_the_ones_built_before_the_winter() -> None:
    # The choice is fair only because no closing of this winter can put a district on a list. A
    # file built again during the winter would hold this winter's lists: such a build must not
    # reach the fair board (keep the older file for it, or start a new rule), so this digest is
    # never changed for a build made after the year's first closings.
    digest = hashlib.sha256(live_read.AUDIENCES_PATH.read_bytes()).hexdigest()
    assert digest == "a8723baf4bff8177a58b4bf204fe1cadb11ba1658c8d27b90ef3f4e65787151b"
    lists = fair.Lists.load()
    assert lists.season == 2026
    assert len(lists.audiences) == 71


def test_absent_past_lists_are_refused(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="absent"):
        fair.Lists.load(tmp_path / "audiences.json.gz")


# --- sums and scores ------------------------------------------------------------------------------


def _chances(rng: np.random.Generator, count: int, *, trial: bool = True) -> fair.Chances:
    def whole() -> fair.Floats:
        return np.asarray(rng.integers(1, 100, count) / 100, dtype=np.float64)

    return fair.Chances(
        a=whole(),
        b=np.asarray(rng.integers(0, 991, count) / 1000, dtype=np.float64),
        c=whole() if trial else np.full(count, np.nan),
        alert=np.ones(count, dtype=bool),
        wintry=np.zeros(count, dtype=bool),
    )


def _made(  # one made-up day, every district chosen
    rng: np.random.Generator, day: date, places: fair.Districts, closed: fair.Mask
) -> tuple[fair.Day, list[fair.Chances]]:
    count = len(places.weight)
    take = np.ones(count, dtype=bool)
    nobody = np.zeros(count, dtype=bool)
    unknown = dict.fromkeys(fair.LEFT_OUT, nobody)
    chosen = fair.Chosen(dict.fromkeys(fair.CHOICES, take), closed, nobody, unknown)
    issues = [_chances(rng, count), _chances(rng, count)]
    return fair.day_of(day, chosen, issues, places), issues


def test_the_scores_from_the_days_sums_equal_those_of_the_rows() -> None:
    rng = np.random.default_rng(1)
    count = 30
    places = replace(
        _places(count),
        weight=rng.integers(1, 9, count).astype(np.float64),
        region=np.array(["northeast", "south", "west"] * 10),
    )
    days, rows = [], []
    right = pairs_in = 0.0
    for d in range(3):
        closed = rng.random(count) < 0.4
        day, issues = _made(rng, DAY + timedelta(days=d), places, closed)
        days.append(day)
        y = closed.astype(np.float64)
        for chances in issues:
            rows.append((chances, y, places.weight))
            up, down = chances.a[closed], chances.a[~closed]
            pairs_in += len(up) * len(down)
            right += sum(float(u > v) + 0.5 * float(u == v) for u in up for v in down)
    found = fair.scores(days, "trial", "fair", fair.storms_of(days))
    y, w = np.concatenate([r[1] for r in rows]), np.concatenate([r[2] for r in rows])
    for name in ("a", "b", "c"):
        p = np.concatenate([getattr(r[0], name) for r in rows])
        mine = found["models"][name.upper()]
        assert mine["brier"] == pytest.approx(score.brier(p, y, w), abs=2e-5)
        assert mine["log_loss"] == pytest.approx(score.log_loss(p, y, w), abs=2e-5)
        assert mine["mean"] == pytest.approx(float(np.average(p, weights=w)), abs=2e-5)
        for label, threshold in (("25", 0.25), ("50", 0.5)):
            assert mine[f"made{label}"] == int(np.sum(p >= threshold))
            assert mine[f"right{label}"] == int(np.sum(y[p >= threshold]))
    assert found["models"]["A"]["order"] == pytest.approx(right / pairs_in, abs=1e-5)
    assert found["rows"] == 180
    assert found["days"] == 90  # a district once a day, over both issues
    assert found["closed_days"] == int(np.sum(y)) // 2
    assert found["schools"] == int(np.sum(w))
    assert found["closed_share"] == pytest.approx(float(np.average(y, weights=w)), abs=1e-5)
    assert [(g["of"], g["less"]) for g in found["gaps"]] == [("A", "B"), ("A", "C"), ("B", "C")]
    gap = found["gaps"][1]
    a, c = found["models"]["A"]["brier"], found["models"]["C"]["brier"]
    assert gap["brier"] == pytest.approx(a - c, abs=2e-5)
    assert gap["range"][0] <= gap["brier"] <= gap["range"][1]
    assert fair.scores([], "trial", "fair", {}) == {"rows": 0}


def test_saying_80_for_everything_wins_on_the_present_choice_and_not_on_the_fair_one() -> None:
    # 100 districts, 40 of them closing, each side blind to which. A says 40% for all, B 80%. The
    # present choice takes the 40 closings and 5 quiet districts; the fair one takes all 100.
    count = 100
    places = _places(count)
    closed = _mask(count, range(40))
    chances = fair.Chances(
        a=np.full(count, 0.4),
        b=np.full(count, 0.8),
        c=np.full(count, np.nan),
        alert=np.ones(count, dtype=bool),
        wintry=np.zeros(count, dtype=bool),
    )
    everyone = _mask(count, range(count))
    chosen = fair.choose(
        DAY,
        truth.Told(_lit(range(40), CLOSED)),
        np.where(closed, 2.0, 0.0),
        places,
        everyone,
        everyone,
        dict.fromkeys(range(40, 45), DAY),
    )
    day = fair.day_of(DAY, chosen, [chances], places)
    gaps = {
        choice: fair.scores([day], "winter", choice, fair.storms_of([day]))["gaps"][0]["brier"]
        for choice in ("fair", "board")
    }
    assert gaps["board"] > 0.2  # B, who only says more, looks far better
    assert gaps["fair"] < -0.1  # and is the worse of the two


def test_the_winter_rows_need_an_alert_or_snow_whatever_the_district_did() -> None:
    count = 4
    places = _places(count)
    nan = np.full(count, np.nan)
    chances = fair.Chances(
        a=np.full(count, 0.2),
        b=np.array([0.5, 0.5, 0.5, np.nan]),
        c=nan,
        alert=_mask(count, [0, 3]),
        wintry=_mask(count, [1]),
    )
    everyone = _mask(count, range(count))
    unknown = dict.fromkeys(fair.LEFT_OUT, ~everyone)
    chosen = fair.Chosen(
        dict.fromkeys(fair.CHOICES, everyone), _mask(count, [2]), ~everyone, unknown
    )
    day = fair.day_of(DAY, chosen, [chances], places)
    # 2 closed with no winter weather in sight, 3 has no value of the competitor's: neither is in.
    assert day["rows"]["winter"]["fair"]["northeast"][:6] == [2, 4, 0, 2, 0, 0]
    assert "trial" not in day["rows"]
    assert (day["issues"], day["c_issues"], day["alert"]) == (1, 0, ["northeast"])
    # A district outside the contiguous states has no region: it is no row.
    outside = replace(places, region=np.array([""] * count))
    assert fair.day_of(DAY, chosen, [chances], outside)["rows"] == {}


def test_days_in_a_row_in_a_region_are_one_storm() -> None:
    days = [
        {"day": day, "alert": alert}
        for day, alert in (
            ("2026-12-14", ["south"]),
            ("2026-12-15", ["south", "west"]),
            ("2026-12-17", ["south"]),
            ("2026-12-18", ["south"]),
        )
    ]
    assert fair.storms_of(days) == {
        ("south", "2026-12-14"): "south:2026-12-14",
        ("south", "2026-12-15"): "south:2026-12-14",
        ("south", "2026-12-17"): "south:2026-12-17",
        ("south", "2026-12-18"): "south:2026-12-17",
        ("west", "2026-12-15"): "west:2026-12-15",
    }


def test_no_side_is_named_better_before_eight_storms_or_while_the_range_holds_0() -> None:
    schools = np.full(12, 10.0)
    worse, better = np.full(12, 4.0), np.full(12, 1.0)
    errors = {"A": worse, "C": better}
    few = fair.gap("A", "C", errors, schools, fair.MIN_STORMS - 1)
    assert few["brier"] == 0.3
    assert few["range"] == [0.3, 0.3]
    assert few["ahead"] is None
    assert fair.gap("A", "C", errors, schools, fair.MIN_STORMS)["ahead"] == "C"
    turned = {"A": better, "C": worse}
    assert fair.gap("A", "C", turned, schools, fair.MIN_STORMS)["ahead"] == "A"
    mixed = {"A": np.array([9.0, 0.0] * 6), "C": np.array([0.0, 9.0] * 6)}
    level = fair.gap("A", "C", mixed, schools, 12)
    assert level["range"][0] < 0 < level["range"][1]
    assert level["ahead"] is None
    alone = fair.gap("A", "C", {"A": worse[:1], "C": better[:1]}, schools[:1], 12)
    assert (alone["range"], alone["ahead"]) == (None, None)


# --- the days kept --------------------------------------------------------------------------------


def _item(day: str, issues: int, c_issues: int, mark: str = "") -> fair.Day:
    return {
        "day": day,
        "reading": fair.READING,
        "issues": issues,
        "c_issues": c_issues,
        "alert": [mark] if mark else [],
        "listed": None,
        "rows": {"winter": {"fair": {"south": [mark]}, "board": {"south": [mark]}}} if mark else {},
        "order": {"winter": {"fair": [mark], "board": [mark]}} if mark else {},
        "left_out": {},
    }


def test_a_day_scored_in_full_keeps_its_sums_and_one_that_scores_more_takes_new_ones() -> None:
    monday, tuesday = date(2026, 12, 14), date(2026, 12, 15)
    planned = date(2026, 12, 21)
    held = {
        monday: _item("2026-12-14", 2, 2, "held"),
        tuesday: _item("2026-12-15", 2, 2, "held"),
        planned: _item("2026-12-21", 2, 0, "held"),
    }
    # Monday's again as much, Tuesday's without its C file; a day not scored before.
    new = {
        monday: _item("2026-12-14", 2, 2, "new"),
        tuesday: _item("2026-12-15", 2, 1, "new"),
        date(2026, 12, 16): _item("2026-12-16", 1, 0, "new"),
    }
    found = fair.merged(held, new)
    assert [(d["day"], d["alert"]) for d in found] == [
        ("2026-12-14", ["held"]),
        ("2026-12-15", ["held"]),
        ("2026-12-16", ["new"]),
    ]
    # Monday's own choice is as it was, and only the present boards' is the new one; Tuesday's
    # is all as it was.
    assert found[0]["rows"] == {
        "winter": {"fair": {"south": ["held"]}, "board": {"south": ["new"]}}
    }
    assert found[0]["order"] == {"winter": {"fair": ["held"], "board": ["new"]}}
    assert found[1] == held[tuesday]
    assert held[monday] == _item("2026-12-14", 2, 2, "held")  # what was read is not changed
    # Its second issue read since, or its C file, or the timelines read another way: all new.
    for before in (
        _item("2026-12-14", 1, 1, "held"),
        _item("2026-12-14", 2, 1, "held"),
        {**_item("2026-12-14", 2, 2, "held"), "reading": fair.READING - 1},
    ):
        assert fair.merged({monday: before}, {monday: new[monday]}) == [new[monday]]
    # But another reading of fewer never does.
    other = {**_item("2026-12-15", 2, 2, "held"), "reading": fair.READING - 1}
    assert fair.merged({tuesday: other}, {tuesday: new[tuesday]}) == [other]
    # A day that no longer reads by index stays as held (the planned day off never does).
    assert [d["day"] for d in fair.merged(held, {})] == ["2026-12-14", "2026-12-15"]


def test_the_days_held_read_back_and_what_does_not_read_is_refused() -> None:
    rng = np.random.default_rng(2)
    day, _ = _made(rng, DAY, _places(6), _mask(6, [0, 1]))
    key = fair.board([day])
    body = {"schema_version": 1, "fair": key}
    assert fair.held_days(json.dumps(body).encode()) == {DAY: day}
    assert fair.board(list(fair.held_days(json.dumps(body).encode()).values())) == key
    assert fair.held_days(None) == {}
    assert fair.held_days(b'{"schema_version": 1}') == {}  # a scoreboard from before this board
    other = {**body, "fair": {**key, "rule": fair.RULE + 1}}
    assert fair.held_days(json.dumps(other).encode()) == {}
    narrow = json.loads(json.dumps(body))
    narrow["fair"]["days"][0]["rows"]["trial"]["fair"]["northeast"].pop()
    unordered = json.loads(json.dumps(body))
    unordered["fair"]["days"][0]["order"]["trial"]["fair"].pop()
    miscounted = json.loads(json.dumps(body))
    miscounted["fair"]["days"][0]["left_out"]["trial"] = [1]
    unread = json.loads(json.dumps(body))
    del unread["fair"]["days"][0]["reading"]
    for broken in (narrow, unordered, miscounted, unread, {"fair": {"rule": fair.RULE}}, [1]):
        with pytest.raises(ValueError, match="do not read"):
            fair.held_days(json.dumps(broken).encode())
    with pytest.raises(ValueError, match="do not read"):
        fair.held_days(b"{")


# --- in competitor score --------------------------------------------------------------------------


LISTS = fair.Lists({"gray-made": frozenset({"3600001"})}, 2026)


def _run() -> tuple[cli.World, list[pairs.PairFile], cli.LiveDays]:
    world = _world(fixtures._predictions())
    found = [cli.pair_for(world, _zips(world), DAY, issue) for issue in Issue]
    return world, found, _days(world)


def _with_c() -> trial_board.Result:
    stamp = {"districts": 2, "generated_on": "2026-10-14", "schools": 7}
    made = {}
    for issue in Issue:
        cf = _c_file(DAY, issue.value, [(1, 70)], stamp)
        made[(DAY, issue.value)] = replace(cf, rows=(replace(cf.rows[0], leaid="3600001"),))
    return trial_board.Result(c_files=made)


def test_competitor_score_keeps_the_fair_board_under_its_own_key() -> None:
    world, found, days = _run()
    zips = _zips(world)
    key = cli.fair_board(None, found, days, world.directory, zips, _with_c(), lambda: LISTS)
    assert key is not None
    assert (key["rule"], key["since"], key["through"]) == (1, "2026-12-07", "2026-12-07")
    scored = key["sets"]["trial"]["fair"]
    # District 1 (three schools, closed) at both issues: A 62%, C 70%.
    assert (scored["rows"], scored["days"], scored["closed_days"]) == (2, 1, 1)
    assert scored["schools"] == 6
    assert scored["models"]["A"]["brier"] == pytest.approx(0.38**2)
    assert scored["models"]["C"]["brier"] == pytest.approx(0.3**2)
    assert key["sets"]["winter"]["fair"]["rows"] == 2
    assert key["since_change"] == {"trial": {"rows": 0}, "winter": {"rows": 0}}
    # On no list and not shown before the day, it is out of the fair choice, closed as it was,
    # and the present board's choice still takes it.
    nowhere = fair.Lists({}, 2026)
    out = cli.fair_board(None, found, days, world.directory, zips, _with_c(), lambda: nowhere)
    assert out is not None
    assert out["sets"]["trial"]["fair"] == {"rows": 0}
    assert out["sets"]["trial"]["board"]["rows"] == 2
    # No district, school or ZIP code in what is published.
    text = json.dumps(key)
    assert not any(name in text for name in ("3600001", "2700001", "10001", "55401", "leaid"))
    # Beside the other boards, which are as they were without it.
    now = datetime(2026, 12, 9, 12, tzinfo=UTC)
    frame = cli.scored_rows(found, days, world.directory, zips, world.zctas)
    before = cli.scoreboard(frame, None, now, {"rows": 0})
    after = cli.scoreboard(frame, None, now, {"rows": 0}, key)
    assert "fair" not in before
    assert {k: v for k, v in after.items() if k != "fair"} == before
    assert after["schema_version"] == 1
    # A run with nothing new says nothing new; one that reads no pair keeps the days.
    held = json.dumps(after, sort_keys=True).encode()
    again = cli.fair_board(held, found, days, world.directory, zips, _with_c(), lambda: LISTS)
    assert not cli.scoreboard_changed(held, cli.scoreboard(frame, None, now, {"rows": 0}, again))
    assert again == cli.fair_board(held, [], days, world.directory, zips, _with_c(), lambda: LISTS)
    # The trial's part failed this run: the day keeps its rows with C.
    failed = trial_board.Result(key={"error": "x"})
    kept = cli.fair_board(held, found, days, world.directory, zips, failed, lambda: LISTS)
    assert kept == again


def test_only_a_finished_day_of_the_lists_school_year_and_of_this_edition_is_chosen() -> None:
    world, found, days = _run()
    zips = _zips(world)

    def scored(
        some: Sequence[pairs.PairFile], over: cli.LiveDays, lists: fair.Lists
    ) -> Mapping[date, Any]:
        key = cli.fair_board(None, some, over, world.directory, zips, _with_c(), lambda: lists)
        assert key is not None
        return {date.fromisoformat(d["day"]): d for d in key["days"]}

    assert list(scored(found, days, LISTS)) == [DAY]
    assert scored(found, replace(days, final=frozenset()), LISTS) == {}
    # Lists built for the next school year have seen this winter's closings.
    assert scored(found, days, replace(LISTS, season=2027)) == {}
    stale = [replace(p, directory={**p.directory, "generated_on": "2026-01-01"}) for p in found]
    assert scored(stale, days, LISTS) == {}
    planned = date(2026, 12, 21)
    off = [replace(p, day=planned) for p in found]
    assert scored(off, replace(days, final=days.final | {planned}), LISTS) == {}


def _over(
    world: cli.World, days: Sequence[str], timelines: Mapping[date, DayTimeline]
) -> cli.LiveDays:
    """The host's days a season later, its index listing ``days`` alone."""
    index = _index([(day, True) for day in days], "2027-02-02T12:00:00Z")
    return cli.live_days(index, timelines.get, world.directory)


def test_a_day_the_host_has_let_go_of_keeps_its_sums_and_is_never_read_as_all_open() -> None:
    world, found, days = _run()
    zips = _zips(world)
    first = cli.fair_board(None, found, days, world.directory, zips, _with_c(), lambda: LISTS)
    assert first is not None
    assert first["sets"]["trial"]["fair"]["closed_days"] == 1
    held = json.dumps({"fair": first}).encode()
    later = date(2026, 12, 8)
    quiet = fixtures._timeline("2026-12-08", [(4, [(Status.CLOSED, 0)])])
    closed = days.timelines[DAY]
    emptied = fixtures._timeline("2026-12-07", [])
    # Off the index (the file emptied or not); still on it with its file emptied, or not there;
    # and an index that lists nothing.
    for let_go in (
        _over(world, ["2026-12-08"], {later: quiet}),
        _over(world, ["2026-12-08"], {later: quiet, DAY: closed}),
        _over(world, ["2026-12-08", "2026-12-07"], {later: quiet, DAY: emptied}),
        _over(world, ["2026-12-08", "2026-12-07"], {later: quiet}),
        _over(world, [], {}),
    ):
        assert DAY in let_go.other_final & let_go.gone  # over, and scored from its kept rows alone
        assert DAY not in let_go.final
        again = cli.fair_board(held, found, let_go, world.directory, zips, _with_c(), lambda: LISTS)
        assert again == first
        # Nothing held for it: left out, never open.
        none = cli.fair_board(None, found, let_go, world.directory, zips, _with_c(), lambda: LISTS)
        assert none is not None
        assert none["days"] == []
    # A quiet day between listed ones is over with nothing shown, and is scored.
    between = _over(world, ["2026-12-08", "2026-12-04"], {later: quiet, date(2026, 12, 4): quiet})
    assert DAY in between.final - between.gone
    scored = cli.fair_board(None, found, between, world.directory, zips, _with_c(), lambda: LISTS)
    assert scored is not None
    assert scored["sets"]["trial"]["fair"]["closed_days"] == 0
    assert scored["sets"]["trial"]["fair"]["rows"] == 2


def test_the_days_the_host_lets_go_of_change_no_later_day_s_districts() -> None:
    # District 1 was shown on Dec 4 and is on no past list: it is in on Dec 7 by that alone.
    world, found, days = _run()
    zips = _zips(world)
    nowhere = fair.Lists({}, 2026)
    earlier = fixtures._timeline("2026-12-04", [(0, [(Status.DELAYED, 0)])])
    timelines = {date(2026, 12, 4): earlier, DAY: days.timelines[DAY]}

    def scored(held: bytes | None, over: cli.LiveDays) -> dict[str, Any]:
        key = cli.fair_board(held, found, over, world.directory, zips, _with_c(), lambda: nowhere)
        assert key is not None
        return key

    first = scored(None, _over(world, ["2026-12-07", "2026-12-04"], timelines))
    assert first["sets"]["trial"]["fair"]["rows"] == 2
    short = _over(world, ["2026-12-07"], timelines)
    assert scored(None, short)["sets"]["trial"]["fair"] == {"rows": 0}
    assert scored(json.dumps({"fair": first}).encode(), short)["days"] == first["days"]


def test_a_district_only_an_unread_list_carried_is_out_that_day_also_when_shown_before() -> None:
    world, found, days = _run()
    zips = _zips(world)
    earlier = fixtures._timeline("2026-12-04", [(0, [(Status.DELAYED, 0)])])
    timelines = {date(2026, 12, 4): earlier, DAY: days.timelines[DAY]}
    over = _over(world, ["2026-12-07", "2026-12-04"], timelines)
    unread = (("gray-", DAY, DAY),)
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(fair, "UNREAD_LISTS", unread)
        key = cli.fair_board(None, found, over, world.directory, zips, _with_c(), lambda: LISTS)
        other = fair.Lists({**LISTS.audiences, "tv-made": frozenset({"3600001"})}, 2026)
        two = cli.fair_board(None, found, over, world.directory, zips, _with_c(), lambda: other)
    assert key is not None
    assert two is not None
    assert key["sets"]["trial"]["fair"] == {"rows": 0}
    assert two["sets"]["trial"]["fair"]["rows"] == 2


def test_a_failure_leaves_the_fair_board_as_held_and_never_stops_the_run(
    capsys: pytest.CaptureFixture[str],
) -> None:
    world, found, days = _run()
    zips = _zips(world)

    def broken() -> fair.Lists:
        raise ValueError("the past lists do not read")

    held = json.dumps({"fair": {"rule": 1, "days": [], "sets": "as it was"}}).encode()
    kept = cli.fair_board(held, found, days, world.directory, zips, _with_c(), broken)
    assert kept == {"rule": 1, "days": [], "sets": "as it was"}
    assert "::warning::competitor: fair board: not scored" in capsys.readouterr().out
    # Nothing held, or a scoreboard that does not read: no key, and the run goes on.
    for none in (None, b"{", b"[1]", b"{}"):
        assert cli.fair_board(none, found, days, world.directory, zips, _with_c(), broken) is None


def test_the_scoreboard_is_read_through_the_writer(tmp_path: Path) -> None:
    # The public copy can lag a deploy: a stale one would lose the fair board's newest days.
    writer = DirPublisher(tmp_path)
    writer.write({pairs.SCOREBOARD_KEY: b"now"})

    def answer(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"stale")

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        store = cli.PagesStore(cli.Http(client), "https://live.invalid/", writer)
        assert store.read(pairs.SCOREBOARD_KEY) == b"now"
        public = cli.PagesStore(cli.Http(client), "https://live.invalid/", None)
        assert public.read(pairs.SCOREBOARD_KEY) == b"stale"


# --- the web's fixture ----------------------------------------------------------------------------


def golden() -> dict[str, Any]:
    """The web's golden fixture: the ``fair`` key of SYNTHETIC days in the shape of a winter's
    start (three storms, most quiet districts out of the present choice, none since A changed)."""
    rng = np.random.default_rng(20261223)
    count = 60
    places = replace(
        _places(count), region=np.array(["upper_midwest", "ohio_valley", "south"] * 20)
    )
    days = []
    for d in range(4):
        day = date(2026, 12, 14) + timedelta(days=d)
        closed = rng.random(count) < 0.3
        past = np.arange(count) < 30
        earlier = np.arange(count) % 7 == 0
        chosen = fair.choose(
            day,
            truth.Told(_lit(np.flatnonzero(closed).tolist(), CLOSED)),
            np.where(closed | (np.arange(count) % 10 == 3), 2.0, 0.0),
            places,
            past,
            earlier,
            {58: day, 59: day},
        )
        days.append(fair.day_of(day, chosen, [_chances(rng, count) for _ in Issue], places))
    return {**fair.board(days), "days": []}  # the page reads the scores alone


def _close(found: Any, want: Any) -> bool:
    if isinstance(want, dict):
        return found.keys() == want.keys() and all(_close(found[k], v) for k, v in want.items())
    if isinstance(want, list):
        return len(found) == len(want) and all(
            _close(f, w) for f, w in zip(found, want, strict=True)
        )
    if isinstance(want, float):
        return math.isclose(found, want, rel_tol=0, abs_tol=2e-4)
    return bool(found == want)


def test_the_web_s_golden_fixture_is_the_one_python_makes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The fixture's own day, whatever the committed config serves today.
    monkeypatch.setattr(fair, "a_changed", lambda: fair.A_CHANGED)
    made = json.loads(json.dumps(golden()))
    if os.environ.get("SNOWLIGHT_WRITE_FIXTURES") == "1":
        GOLDEN.write_text(json.dumps(made, indent=2) + "\n", encoding="utf-8")
    assert _close(json.loads(GOLDEN.read_text(encoding="utf-8")), made)


def test_the_run_s_line_says_the_fair_choice_s_scores() -> None:
    assert fair.summary_line(fair.board([])) == "no rows with a trial chance"
    line = fair.summary_line(golden())
    assert "3 or more closed district-days: Brier A " in line

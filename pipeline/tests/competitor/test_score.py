"""Scoring both sides on the same rows, the units, the breakdowns and the scoreboard."""

from datetime import date
from typing import Any

import numpy as np
import pytest

from snowlight.competitor import score


def _row(**kwargs: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "day": date(2026, 12, 3),
        "issue": "morning",
        "district": 0,
        "zip": "10001",
        "state": "NY",
        "region": "northeast",
        "alert": False,
        "storm": False,
        "winter": False,
        "y": 0.0,
        "delayed": 0.0,
        "ours": 0.01,
        "ours_any": 0.02,
        "theirs": 0.0,
        "value": -3.0,
        "weight": 1.0,
    }
    base.update(kwargs)
    return base


def _rows() -> list[dict[str, Any]]:
    return [
        _row(
            district=0, zip="10001", y=1.0, ours=0.8, theirs=0.9, value=90.0, alert=True,
            storm=True, weight=3.0,
        ),
        _row(
            district=0, zip="10002", y=1.0, ours=0.8, theirs=0.4, value=40.0, alert=True,
            storm=True,
        ),
        _row(
            district=1, zip="10003", y=0.0, ours=0.1, theirs=0.7, value=70.0, delayed=1.0,
            storm=True,
        ),
        _row(district=2, zip="55401", state="MN", region="upper_midwest", day=date(2026, 12, 4)),
        _row(
            district=3, zip="55402", state="MN", region="upper_midwest", y=1.0, ours=0.02,
            theirs=0.8, value=80.0, day=date(2026, 12, 4), issue="evening", storm=True,
        ),
    ]  # fmt: skip


def test_the_basic_scores() -> None:
    p = np.array([0.9, 0.2, 0.6, 0.6])
    y = np.array([1.0, 0.0, 1.0, 0.0])
    w = np.array([1.0, 1.0, 2.0, 1.0])
    assert score.brier(p, y, w) == pytest.approx((0.01 + 0.04 + 2 * 0.16 + 0.36) / 5)
    assert score.log_loss(np.array([0.0, 1.0]), np.array([0.0, 1.0]), np.ones(2)) == pytest.approx(
        -np.log(0.99)
    )
    # Positives 0.9 (w 1) and 0.6 (w 2); negatives 0.2 (w 1) and 0.6 (w 1, a tie).
    assert score.auc(p, y, w) == pytest.approx((1 * 2 + 2 * 1.5) / (3 * 2))
    assert score.auc(p, np.zeros(4), w) is None
    calls = score.calls(p, y, w)
    assert calls == {"caught": 1.0, "precision": pytest.approx(0.75), "false_alarms": 1.0}
    assert score.calls(np.zeros(2), np.zeros(2), np.ones(2)) == {
        "caught": None,
        "precision": None,
        "false_alarms": 0.0,
    }
    bins = score.reliability(np.array([0.05, 0.95, 1.0]), np.array([0.0, 1.0, 1.0]), np.ones(3))
    assert [b["low"] for b in bins] == [0.0, 0.9]
    assert bins[1]["weight"] == 2.0
    assert score.winner(0.1, 0.10005) == "tie"
    assert score.winner(0.1, 0.2) == "ours"
    assert score.winner(0.3, 0.2) == "theirs"
    # Our 1% floor against the competitor's 0 on rows that stayed open: 0.01 squared is even.
    assert score.winner(0.01**2, 0.0) == "tie"
    assert score.winner(0.0002, 0.0) == "theirs"
    # Nothing closed: no side can be called better at calling closings.
    assert score.winner(0.0004, 0.0, closed=0.0) == "none"


def test_the_margin_interval_resamples_days() -> None:
    pair = score.Pair(
        ours=np.array([0.1, 0.9, 0.2, 0.3]),
        theirs=np.array([0.5, 0.5, 0.5, 0.5]),
        y=np.array([0.0, 1.0, 0.0, 0.0]),
        w=np.ones(4),
        day=np.array([1, 1, 2, 3]),
    )
    low, high = score.margin_interval(pair, draws=200) or [0.0, 0.0]
    assert low <= high < 0
    one_day = score.Pair(pair.ours, pair.theirs, pair.y, pair.w, np.ones(4, dtype=np.int64))
    assert score.margin_interval(one_day) is None
    assert score.metrics(score.Pair(*(np.array([]),) * 5)) == {"rows": 0}


def test_the_units_weigh_schools_and_group_zip_codes_and_districts() -> None:
    frame = score.frame_of(_rows())
    zips = score.zip_frame(frame)
    assert zips.height == 5
    districts = score.district_frame(frame)
    first = districts.filter(districts["district"] == 0)
    # District 0's competitor chance is its schools' mean over its two ZIP codes.
    assert first["theirs"].to_list() == pytest.approx([(3 * 0.9 + 0.4) / 4])
    school = score.metrics(score.school_pair(frame))
    assert school["weight"] == 7.0
    assert school["closed"] == 5.0
    # A closing or a delay: the delayed district counts as a disruption here.
    disrupted = score.metrics(score.any_pair(frame))
    assert disrupted["closed"] == 6.0


def test_the_board_holds_every_part() -> None:
    frame = score.frame_of(_rows())
    found = score.board(frame)
    assert set(found) == {
        "units",
        "breakdowns",
        "zip_breakdowns",
        "bands",
        "days",
        "zip_wins",
        "theirs_gains",
        "worst",
    }
    assert set(found["breakdowns"]) == {
        "season",
        "issue",
        "region",
        "state",
        "month",
        "alert",
        "storm",
    }
    assert set(found["breakdowns"]["season"]) == {"2026-27"}
    assert set(found["breakdowns"]["alert"]) == {"alert", "no_alert"}
    assert "reliability" not in found["breakdowns"]["state"]["NY"]["ours"]
    bands = {b["band"]: b for b in found["bands"]}
    assert bands["no_school"]["weight"] == 3.0
    assert bands["delay_likely"]["delayed"] == 1.0
    assert bands["possible_no_school"]["no_school"] == 1.0
    assert [d["day"] for d in found["days"]] == ["2026-12-03", "2026-12-04", "2026-12-04"]
    wins = found["zip_wins"]
    assert wins["zips"] == 5
    assert wins["theirs"] + wins["ours"] + wins["tie"] == 5
    assert wins["theirs_most"][0]["zip"] == "55402"
    assert found["theirs_gains"][0]["zip"] == "55402"
    assert found["worst"]["ours"][0]["zip"] == "55402"
    assert found["worst"]["theirs"][0]["zip"] == "10003"
    assert "school-days 7 on 2 days" in score.summary_line(found)
    assert score.board(score.frame_of([])) == {"rows": 0}
    assert score.summary_line({}) == "no rows scored"


def test_the_winter_board_drops_closings_with_no_winter_weather_either_side_saw() -> None:
    frame = score.frame_of(
        [
            _row(district=0, y=1.0, winter=True),
            _row(district=1, y=1.0),
            _row(district=2, delayed=1.0),
            _row(district=3),
        ]
    )
    assert score.winter_only(frame)["district"].to_list() == [0, 3]
    assert score.winter_only(score.frame_of([])).is_empty()


def test_the_school_year_runs_july_to_june() -> None:
    frame = score.frame_of(
        [_row(day=date(2021, 6, 30)), _row(day=date(2021, 7, 1)), _row(day=date(2020, 12, 17))]
    )
    assert score.season_of(frame).to_list() == ["2020-21", "2021-22", "2020-21"]
    assert score.season_label(1999) == "1999-00"


def test_a_group_with_no_closing_has_no_winner_and_a_floor_gap_is_even() -> None:
    frame = score.frame_of(
        [
            _row(district=0, zip="10001", ours=0.01, theirs=0.0),
            _row(district=1, zip="55401", state="MN", region="upper_midwest", y=1.0, ours=0.9),
            _row(district=2, zip="55402", state="MN", region="upper_midwest", ours=0.01),
        ]
    )
    found = score.board(frame)
    assert found["breakdowns"]["region"]["northeast"]["winner"] == "none"
    assert found["breakdowns"]["region"]["upper_midwest"]["winner"] == "ours"
    # Each open ZIP code: ours 1% against 0 is a gap of 0.0001, even.
    wins = found["zip_wins"]
    assert (wins["ours"], wins["theirs"], wins["tie"]) == (1, 0, 2)


def test_the_board_does_not_hang_on_the_order_of_its_rows() -> None:
    # Ties in the lists (the same error at both issues), and values in halves and quarters,
    # whose sums are exact in any order: a shuffle can then change only the board's own order
    # (its groups, and the ties of its lists, broken by issue), and this holds that it does not.
    # It does not hold that a sum of other values comes out the same to the last digit in any
    # order of the rows; that is not needed, since the score command builds its rows in one
    # fixed order from the same files (the index's pairs, then the kept months by day and issue).
    rows = [
        _row(issue=issue, district=k, zip=f"1000{k}", y=y, ours=ours, theirs=theirs, weight=w)
        for issue in ("evening", "morning")
        for k, (y, ours, theirs, w) in enumerate(
            [(1.0, 0.25, 0.5, 2.0), (0.0, 0.5, 0.75, 1.0), (1.0, 0.75, 0.25, 4.0)]
        )
    ] + [_row(day=date(2026, 12, 4), district=4, zip="10004", y=1.0, ours=0.5, theirs=0.5)]
    frame = score.frame_of(rows)
    board = score.board(frame)
    for seed in range(5):
        assert score.board(frame.sample(fraction=1.0, shuffle=True, seed=seed)) == board
    worst = board["worst"]["ours"]
    assert [(w["day"], w["issue"], w["zip"]) for w in worst[:2]] == [
        ("2026-12-03", "evening", "10000"),
        ("2026-12-03", "morning", "10000"),
    ]
    zips = score.zip_frame(frame.reverse())
    assert zips.select("day", "issue", "zip").rows() == sorted(
        zips.select("day", "issue", "zip").rows()
    )

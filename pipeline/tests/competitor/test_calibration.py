"""Calibration of every model on the board's units: bins, ECE and MCE, the recalibration fit,
the cumulative calls, the precision targets, the date bootstrap and the command."""

import json
import math
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl
import pytest

from snowlight.cli import build_parser
from snowlight.competitor import calibration, score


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
        "winter": True,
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


def _frame(rows: list[dict[str, Any]], **extra: list[float | None]) -> pl.DataFrame:
    frame = score.frame_of(rows)
    for name, values in extra.items():
        frame = frame.with_columns(pl.Series(name, values, dtype=pl.Float64))
    return frame


def _rows() -> list[dict[str, Any]]:
    return [
        _row(district=0, zip="10001", y=1.0, ours=0.8, ours_any=0.9, theirs=0.9, weight=3.0),
        _row(district=0, zip="10002", y=1.0, ours=0.8, ours_any=0.9, theirs=0.4),
        _row(district=1, zip="10003", y=0.0, ours=0.1, theirs=0.7, delayed=1.0),
        _row(district=2, zip="55401", day=date(2026, 12, 4)),
        _row(district=3, zip="55402", y=1.0, ours=0.02, theirs=0.8, day=date(2026, 12, 4)),
        _row(district=4, zip="55402", y=0.0, ours=0.6, theirs=0.3, day=date(2026, 12, 5)),
    ]


def test_the_bin_edges_are_exact() -> None:
    assert calibration.EDGES == (
        0.0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7,
        0.75, 0.8, 0.85, 0.9, 0.95, 0.97, 0.98, 0.99, 0.995, 1.0,
    )  # fmt: skip
    p = np.array([0.0, 0.0499, 0.05, 0.15, 0.8999, 0.9, 0.95, 0.97, 0.98, 0.99, 0.995, 1.0])
    assert calibration.bin_of(p).tolist() == [0, 0, 1, 3, 17, 18, 19, 20, 21, 22, 23, 23]
    # a mean of equal chances a last digit under an edge is on it
    assert calibration.bin_of(np.array([(0.99 * 3 + 0.99) / 4 - 1e-15]))[0] == 22


def test_ece_and_mce_by_hand() -> None:
    p = np.array([0.02, 0.02, 0.12, 0.92, 0.96])
    y = np.array([0.0, 0.0, 1.0, 1.0, 0.0])
    w = np.array([1.0, 1.0, 2.0, 1.0, 1.0])
    found = calibration.bins(calibration.bin_of(p), p, y, w)
    ece, mce, thick = calibration.ece_mce(found)
    assert ece == pytest.approx((2 * 0.02 + 2 * 0.88 + 0.08 + 0.96) / 6)
    assert mce == pytest.approx(0.96)
    assert math.isnan(thick)  # no bin weighs 30
    table = calibration.table(calibration.Model.of(p), y, w)
    assert len(table) == len(calibration.EDGES) - 1
    assert table[2] == {
        "low": 0.1, "high": 0.15, "rows": 1, "weight": 2.0, "mean_predicted": 0.12,
        "observed": 1.0, "error": 0.88,
    }  # fmt: skip
    assert table[1]["rows"] == 0
    assert table[1]["mean_predicted"] is None
    heavy = calibration.ece_mce(calibration.bins(calibration.bin_of(p), p, y, w * 30))
    assert heavy[2] == pytest.approx(0.96)


def test_the_recalibration_fit_on_calibrated_and_overconfident_chances() -> None:
    rng = np.random.default_rng(3)
    p = rng.uniform(0.02, 0.98, 20000)
    y = (rng.uniform(size=p.size) < p).astype(np.float64)
    w = rng.integers(1, 4, p.size).astype(np.float64)
    a, b = calibration.recalibration(calibration.logit(p), y, w)
    assert a == pytest.approx(0.0, abs=0.06)
    assert b == pytest.approx(1.0, abs=0.06)
    assert calibration.in_the_large(calibration.logit(p), y, w) == pytest.approx(0.0, abs=0.06)
    sharp = 1 / (1 + np.exp(-2 * calibration.logit(p)))
    _, slope = calibration.recalibration(calibration.logit(sharp), y, w)
    assert slope == pytest.approx(0.5, abs=0.05)
    assert calibration.logit(np.array([0.0]))[0] == pytest.approx(math.log(1e-6 / (1 - 1e-6)))


def _grid_fit(x: np.ndarray, y: np.ndarray, w: np.ndarray) -> tuple[float, float]:
    """The logistic fit by brute force: the loss's least point on a grid, narrowed six times."""
    a0, b0, half_a, half_b = 0.0, 1.0, 4.0, 2.0
    for _ in range(6):
        aa, bb = np.meshgrid(
            np.linspace(a0 - half_a, a0 + half_a, 81), np.linspace(b0 - half_b, b0 + half_b, 81)
        )
        z = aa[..., None] + bb[..., None] * x
        loss = np.sum(w * (np.logaddexp(0.0, z) - y * z), axis=-1)
        i = np.unravel_index(int(np.argmin(loss)), loss.shape)
        a0, b0 = float(aa[i]), float(bb[i])
        half_a, half_b = half_a / 8, half_b / 8
    return a0, b0


def test_the_recalibration_fit_converges_on_an_overconfident_resample() -> None:
    # A resample of whole dates (most weights 0, some 2 or 3) of chances twice as sharp as the
    # outcome (slope about 0.45), published in whole percent and capped at 99%: the logit of the
    # 0% rows is -13.8, and a full Newton step from slope 1 overshoots until the fit breaks.
    rng = np.random.default_rng(0)
    day = np.repeat(np.arange(60), 40)
    t = rng.normal(-1.5, 1.5, 60)[day] + rng.normal(0.0, 1.0, day.size)
    y = (rng.uniform(size=day.size) < 1 / (1 + np.exp(-t))).astype(np.float64)
    p = np.clip(np.round(1 / (1 + np.exp(-t / 0.45)), 2), 0.0, 0.99)
    w = np.bincount(rng.integers(0, 60, 60), minlength=60)[day].astype(np.float64)
    x = calibration.logit(p)
    a, b = calibration.recalibration(x, y, w)
    assert math.isfinite(a)
    assert math.isfinite(b)
    grid_a, grid_b = _grid_fit(x, y, w)
    assert a == pytest.approx(grid_a, abs=2e-3)
    assert b == pytest.approx(grid_b, abs=2e-3)
    assert 0.2 < b < 0.6
    mu = 1 / (1 + np.exp(-(a + b * x)))
    assert float(np.sum(w * (y - mu))) == pytest.approx(0.0, abs=1e-6)
    assert float(np.sum(w * (y - mu) * x)) == pytest.approx(0.0, abs=1e-6)
    start = calibration.in_the_large(x, y, w)
    assert math.isfinite(start)
    assert float(np.sum(w * (y - 1 / (1 + np.exp(-(start + x)))))) == pytest.approx(0.0, abs=1e-6)


def test_the_cumulative_calls_and_the_precision_targets() -> None:
    p = np.array([0.3, 0.55, 0.65, 0.75, 0.85, 0.95, 0.99])
    y = np.array([1.0, 0.0, 1.0, 0.0, 1.0, 1.0, 1.0])
    w = np.ones(p.size)
    model = calibration.Model.of(p)
    table = {t["threshold"]: t for t in calibration.thresholds(model, y, w)}
    assert table[0.5] == {
        "threshold": 0.5, "rows": 6, "weight": 6.0, "true_positives": 4.0,
        "false_alarms": 2.0, "precision": round(4 / 6, 6), "recall": 0.8,
    }  # fmt: skip
    assert table[0.6]["precision"] == 0.8
    assert table[0.7]["precision"] == 0.75
    assert table[0.8]["rows"] == 3
    assert table[0.8]["precision"] == 1.0
    assert table[0.85]["rows"] == 3  # at or above
    assert table[0.99]["rows"] == 1
    assert table[0.995]["rows"] == 0
    assert table[0.995]["precision"] is None
    under = calibration.Model.of(np.where(p == 0.99, 0.99 - 1e-12, p))
    assert {t["threshold"]: t for t in calibration.thresholds(under, y, w)}[0.99]["rows"] == 1
    found = calibration.targets(model, y, w)
    assert found["0.95"]["lowest"]["threshold"] == 0.8
    assert found["0.95"]["lowest"]["recall"] == 0.6
    assert found["0.995"]["stable"]["threshold"] == 0.8


def test_lowest_and_stable_thresholds_differ_when_precision_dips() -> None:
    p = np.array([0.6, 0.9, 0.95])
    y = np.array([1.0, 0.0, 1.0])
    w = np.array([10.0, 1.0, 1.0])
    model = calibration.Model.of(p)
    made = calibration.calls(model.order, model.p, y, w, model.grid)
    lowest, stable = calibration.reached(made, 0.9)
    assert lowest is not None
    assert stable is not None
    assert model.grid[lowest] == 0.5
    assert model.grid[stable] == 0.95
    assert calibration.reached(made, 1.01) == (None, None)


def test_every_model_gets_the_same_rows_when_one_has_no_chance() -> None:
    rows = _rows()
    frame = _frame(rows, c=[0.5, 0.5, None, 0.2, float("nan"), 0.4])
    models = {"A": "ours", "B": "theirs", "C": "c"}
    unit = calibration.unit_of(calibration.unit_frames(frame, models)["school_day"], list(models))
    assert len(unit) == 4
    assert {len(p) for p in unit.chances.values()} == {4}
    assert unit.dropped == {"rows": 2, "weight": 2.0, "reasons": {"no_chance_C": 2}}
    alone = calibration.unit_of(
        calibration.unit_frames(frame.filter(pl.col("c").is_not_nan()), {"A": "ours"})[
            "school_day"
        ],
        ["A"],
    )
    assert np.array_equal(alone.chances["A"], unit.chances["A"])
    assert np.array_equal(alone.w, unit.w)
    districts = calibration.unit_of(
        calibration.unit_frames(frame, models)["district_day"], list(models)
    )
    assert districts.dropped["reasons"] == {"no_chance_C": 2}  # districts 1 and 3


def test_units_match_the_board_and_a_third_model_aggregates() -> None:
    frame = _frame(_rows(), c=[0.5, 0.2, 0.3, 0.1, 0.4, 0.6], c_any=[0.6] * 6)
    models = {"A": "ours", "B": "theirs", "C": "c"}
    frames = calibration.unit_frames(frame, models)
    board = score.board(frame, details=False)["units"]
    for name in calibration.UNITS:
        unit = calibration.unit_of(frames[name], list(models))
        assert len(unit) == board[name]["rows"]
        assert float(np.sum(unit.w)) == board[name]["weight"]
        for model, side in (("A", "ours"), ("B", "theirs")):
            found = round(score.brier(unit.chances[model], unit.y, unit.w), 5)
            assert found == board[name][side]["brier"]
    district = frames["district_day"]
    # district 0's C: school-weighted over its two ZIP rows (weights 3 and 1)
    assert district["p:C"][0] == pytest.approx((3 * 0.5 + 0.2) / 4)
    assert frames["school_day_any"]["p:C"].to_list() == [0.6] * 6
    assert frames["school_day_any"]["p:B"].to_list() == frame["theirs"].to_list()
    assert frames["school_day_any"]["y"].to_list() == [1.0, 1.0, 1.0, 0.0, 1.0, 0.0]
    report = calibration.evaluate(frame, models, reps=20, seed=1)
    school = report["units"]["school_day"]
    assert set(school["models"]) == {"A", "B", "C"}
    assert set(school["differences"]) == {"B-A", "C-A"}
    assert report["inputs"]["models"]["C"] == {"column": "c", "any_column": "c_any"}
    page = calibration.html(report)
    assert "#8f5cc2" in page
    assert "<script" not in page


def test_the_bootstrap_draws_whole_dates_and_repeats_with_its_seed() -> None:
    day = np.array([5, 5, 7, 9, 9, 9], dtype=np.int64)
    position, counts = calibration.resample_counts(day, 50, 11)
    assert position.tolist() == [0, 0, 1, 2, 2, 2]
    assert counts.shape == (50, 3)
    assert set(counts.sum(axis=1).tolist()) == {3}
    again = calibration.resample_counts(day, 50, 11)[1]
    assert np.array_equal(counts, again)
    rows = [
        _row(day=date(2026, 12, 1) + timedelta(days=i % 6), district=i, y=float(i % 3 == 0),
             ours=0.1 + 0.8 * (i % 5) / 4, theirs=0.05 + 0.9 * (i % 7) / 6)
        for i in range(60)
    ]  # fmt: skip
    frame = _frame(rows)
    one = calibration.evaluate(frame, reps=40, seed=5)
    two = calibration.evaluate(frame, reps=40, seed=5)
    other = calibration.evaluate(frame, reps=40, seed=6)
    one["generated"] = two["generated"] = other["generated"] = ""
    assert one == two
    assert one != other
    unit = one["units"]["school_day"]
    assert unit["clusters"] == 6
    assert one["inputs"]["clusters"]["by"] == "date"
    assert unit["models"]["A"]["ece"]["ci"][0] <= unit["models"]["A"]["ece"]["ci"][1]
    # 4 of the 40 resamples draw only dates with no closing: no slope to fit, and said so.
    assert unit["models"]["A"]["slope"]["nan_draws"] == 4
    assert unit["models"]["A"]["ece"]["nan_draws"] == 0
    assert unit["differences"]["B-A"]["slope"]["nan_draws"] == 4
    assert unit["models"]["A"]["thresholds"][0]["precision_nan_draws"] == 0
    assert "B-A" in unit["differences"]


def test_an_interval_marks_a_target_never_reached() -> None:
    assert calibration.interval([0.8, 0.9, math.inf, math.inf]) == [pytest.approx(0.8075), None]
    assert calibration.interval([math.inf, math.inf]) == [None, None]
    assert calibration.interval([math.nan]) is None
    assert calibration.interval([0.5] * 10) == [0.5, 0.5]


def test_models_parse() -> None:
    assert calibration.parse_models("A=ours, B=theirs,C=c") == {
        "A": "ours", "B": "theirs", "C": "c",
    }  # fmt: skip
    for bad in ("A", "A=ours,A=theirs", "=x"):
        with pytest.raises(ValueError, match="model"):
            calibration.parse_models(bad)
    with pytest.raises(ValueError, match="no column"):
        calibration.unit_frames(_frame(_rows()), {"A": "nope"})


def test_the_command_writes_the_report_and_the_diagrams(tmp_path: Path) -> None:
    frame = _frame(_rows(), c=[0.5, 0.2, 0.3, 0.1, 0.4, 0.6])
    frame.write_parquet(tmp_path / "frame.parquet")
    out, page = tmp_path / "out" / "calibration.json", tmp_path / "reliability.html"
    args = build_parser(competitor=True).parse_args(
        [
            "competitor", "calibrate", "--frame", str(tmp_path / "frame.parquet"),
            "--models", "A=ours,B=theirs,C=c", "--out", str(out), "--html", str(page),
            "--reps", "10", "--seed", "2", "--winter-only",
        ]
    )  # fmt: skip
    assert args.handler(args) == 0
    report = json.loads(out.read_text())
    assert report["schema_version"] == calibration.SCHEMA_VERSION
    assert report["inputs"]["reps"] == 10
    assert report["inputs"]["winter_only"] is True
    assert set(report["units"]) == set(calibration.UNITS)
    assert page.read_text().startswith("<!doctype html>")

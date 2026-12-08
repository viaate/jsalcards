"""How well each model's chances are calibrated, on the scoreboard's own units and rows.

A **model** is a column of chances on a scored frame (:data:`score.ROW_COLUMNS`): model A is
``ours``, model B ``theirs`` (our competitor's formula), and any further model is one more
column beside them (``--models A=ours,B=theirs,C=<column>``). Every model is scored on the same
units the board scores (:func:`score.district_frame`, the school-day rows,
:func:`score.zip_frame`, and the school-day rows on any disruption) and, within a unit, on the
same rows with the same weights: a row any model has no finite chance for is left out for all of
them, and the count is reported.

* **School-day, any disruption**: ``y`` is 1 on a closing or a delay, and a model's chance is its
  ``<column>_any`` column where the frame has one (ours: ``ours_any``), else its one number (our
  competitor's covers both).
* **District-day and ZIP-day**: ``ours`` and ``theirs`` are the board's own; a further model's
  chance is its value where it is the same over the group's rows, else the school-weighted mean.

Per unit and model: a calibration table in :data:`EDGES` (5% bins, finer from 90%: each bin's
rows, weight, weighted mean chance, weighted share that closed and their gap), the expected and
the maximum calibration error, the calibration intercept and slope (a weighted logistic fit of
the outcome on the chance's logit) and calibration-in-the-large (the intercept with the slope
held at 1), the cumulative calls at each of :data:`THRESHOLDS` (chance at or above it) and the
lowest threshold whose calls closed at each of :data:`TARGETS` or more. The 95% intervals come
from resampling whole dates (clusters: closings on one date are one storm's), every model on the
same resampled rows. :func:`html` draws the reliability diagrams.
"""

import argparse
import html as escape
import json
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Final

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.competitor import score

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

SCHEMA_VERSION: Final = 1
EDGES: Final = (
    *(round(i * 0.05, 2) for i in range(19)),
    0.95,
    0.97,
    0.98,
    0.99,
    0.995,
    1.0,
)
"""The bin edges: [0, 0.05), [0.05, 0.10), ... [0.85, 0.90), then [0.90, 0.95), [0.95, 0.97),
[0.97, 0.98), [0.98, 0.99), [0.99, 0.995) and [0.995, 1.0] (1 itself falls in the last)."""
THRESHOLDS: Final = (0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.97, 0.98, 0.99, 0.995)
TARGETS: Final = (0.95, 0.99, 0.995)
SEARCH_FROM: Final = 0.5
"""The precision-target search looks at every chance at or above this, and every threshold."""
CLIP: Final = 1e-6
"""Chances are held to [CLIP, 1 - CLIP] before their logit is taken."""
MIN_BIN_WEIGHT: Final = 30.0
"""``mce_thick`` is the largest gap over bins of at least this weight."""
REPS: Final = 1000
SEED: Final = score.SEED
DEFAULT_MODELS: Final = {"A": "ours", "B": "theirs"}
UNITS: Final = ("district_day", "school_day", "school_day_any", "zip_day")
COLORS: Final = {"A": "#257de0", "B": "#f47230", "C": "#8f5cc2"}
OTHER_COLOR: Final = "#8a8a8a"
SLACK: Final = 1e-12
TOL: Final = 1e-9
"""A chance this close under a bin edge or a threshold counts as on it: a mean of equal chances
(a ZIP-day of 99% districts) can land a last digit under them."""
NEWTON_STEPS: Final = 200
NEWTON_TOL: Final = 1e-10
HALVINGS: Final = 60
"""A Newton step is halved at most this often while the fit's loss would rise."""
ROUND: Final = 6


# --- the rows ---------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Unit:
    """One unit's rows that every model has a chance for: each model's chances, the outcome,
    the weight, each row's date (the cluster), and what was left out."""

    chances: Mapping[str, Floats]
    y: Floats
    w: Floats
    day: Ints
    dropped: Mapping[str, Any]

    def __len__(self) -> int:
        return int(self.y.shape[0])


def parse_models(text: str) -> dict[str, str]:
    """``A=ours,B=theirs,C=col`` as a name -> column mapping (in that order)."""
    found: dict[str, str] = {}
    for part in text.split(","):
        name, sep, column = part.strip().partition("=")
        if not sep or not name.strip() or not column.strip():
            raise ValueError(f"a model is NAME=COLUMN, not {part!r}")
        if name.strip() in found:
            raise ValueError(f"model {name.strip()!r} is named twice")
        found[name.strip()] = column.strip()
    if not found:
        raise ValueError("no models")
    return found


def any_column(frame: pl.DataFrame, column: str) -> str:
    """A model's column on the any-disruption unit: ``<column>_any`` where the frame has it."""
    return f"{column}_any" if f"{column}_any" in frame.columns else column


def _as_float(frame: pl.DataFrame, columns: Sequence[str]) -> pl.DataFrame:
    """The columns as floats, a missing value as NaN (so a sum over it is NaN, not skipped)."""
    return frame.with_columns(
        pl.col(c).cast(pl.Float64).fill_null(float("nan")) for c in sorted(set(columns))
    )


def _grouped(column: str) -> pl.Expr:
    """A further model's chance over a group: its value where it is the same on every row, else
    the school-weighted mean (NaN when any row has none)."""
    value = pl.col(column)
    weighted = (value * pl.col("weight")).sum() / pl.col("weight").sum()
    return (
        pl.when(value.is_nan().any())
        .then(float("nan"))
        .when(value.max() == value.min())
        .then(value.first())
        .otherwise(weighted)
        .alias(column)
    )


def _unit_of(
    frame: pl.DataFrame, base: pl.DataFrame, keys: Sequence[str], columns: Sequence[str]
) -> pl.DataFrame:
    """``base`` (a board unit frame keyed by ``keys``) with every other model column added."""
    extra = [c for c in dict.fromkeys(columns) if c not in base.columns]
    if not extra:
        return base
    found = frame.group_by(*keys).agg(_grouped(c) for c in extra)
    return base.join(found, on=list(keys), how="left").sort(*keys)


def unit_frames(frame: pl.DataFrame, models: Mapping[str, str]) -> dict[str, pl.DataFrame]:
    """Each unit's frame: ``day``, ``y``, ``weight`` and one column ``p:<model>`` per model."""
    columns = list(models.values())
    missing = [c for c in columns if c not in frame.columns]
    if missing:
        raise ValueError(f"the frame has no column {', '.join(missing)}")
    anys = [any_column(frame, c) for c in columns]
    frame = _as_float(frame, [*columns, *anys])

    def pick(unit: pl.DataFrame, chosen: Sequence[str]) -> pl.DataFrame:
        return unit.select(
            "day",
            pl.col("y").cast(pl.Float64),
            pl.col("weight").cast(pl.Float64),
            *(pl.col(c).alias(f"p:{m}") for m, c in zip(models, chosen, strict=True)),
        )

    anyframe = frame.with_columns(pl.max_horizontal("y", "delayed").alias("y"))
    district = ("day", "issue", "district")
    zipkey = ("day", "issue", "zip")
    return {
        "district_day": pick(
            _unit_of(frame, score.district_frame(frame), district, columns), columns
        ),
        "school_day": pick(frame, columns),
        "school_day_any": pick(anyframe, anys),
        "zip_day": pick(_unit_of(frame, score.zip_frame(frame), zipkey, columns), columns),
    }


def unit_of(part: pl.DataFrame, models: Sequence[str]) -> Unit:
    """A unit frame's rows every model has a finite chance (in [0, 1]) for, a finite outcome
    and a positive weight; the rest counted by reason."""
    y = part["y"].to_numpy().astype(np.float64)
    w = part["weight"].to_numpy().astype(np.float64)
    chances = {m: part[f"p:{m}"].to_numpy().astype(np.float64) for m in models}
    keep = np.isfinite(y) & np.isfinite(w) & (w > 0)
    reasons: dict[str, int] = {"no_outcome_or_weight": int(np.sum(~keep))}
    for m, p in chances.items():
        bad = ~(np.isfinite(p) & (p >= 0) & (p <= 1))
        reasons[f"no_chance_{m}"] = int(np.sum(bad))
        keep &= ~bad
    day = part["day"].cast(pl.Date).cast(pl.Int64).to_numpy().astype(np.int64)
    dropped = {
        "rows": int(np.sum(~keep)),
        "weight": round(float(np.sum(np.where(np.isfinite(w), w, 0.0)[~keep])), 1),
        "reasons": {k: v for k, v in reasons.items() if v},
    }
    return Unit(
        chances={m: p[keep] for m, p in chances.items()},
        y=y[keep],
        w=w[keep],
        day=day[keep],
        dropped=dropped,
    )


# --- the measures -----------------------------------------------------------------------------


def bin_of(p: Floats) -> Ints:
    """Each chance's bin in :data:`EDGES` (1 in the last)."""
    edges = np.asarray(EDGES)
    return np.clip(np.searchsorted(edges, p + TOL, side="right") - 1, 0, len(EDGES) - 2).astype(
        np.int64
    )


@dataclass(frozen=True, slots=True)
class Bins:
    """Each bin's rows, weight, weighted sum of chances and of outcomes."""

    rows: Floats
    weight: Floats
    chance: Floats
    closed: Floats

    def gaps(self) -> Floats:
        """Each bin's |mean chance - share closed| (NaN where the bin is empty)."""
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.where(
                self.weight > 0, np.abs(self.chance - self.closed) / self.weight, np.nan
            )


def bins(where: Ints, p: Floats, y: Floats, w: Floats) -> Bins:
    """The bins of chances already placed (:func:`bin_of`)."""
    size = len(EDGES) - 1
    return Bins(
        rows=np.bincount(where, (w > 0).astype(np.float64), size),
        weight=np.bincount(where, w, size),
        chance=np.bincount(where, w * p, size),
        closed=np.bincount(where, w * y, size),
    )


def ece_mce(found: Bins) -> tuple[float, float, float]:
    """The expected calibration error, the largest gap over non-empty bins, and the largest over
    bins of at least :data:`MIN_BIN_WEIGHT`."""
    gaps = found.gaps()
    total = float(np.sum(found.weight))
    full = found.weight > 0
    thick = found.weight >= MIN_BIN_WEIGHT
    ece = float(np.sum(found.weight[full] * gaps[full]) / total) if total > 0 else math.nan
    mce = float(np.max(gaps[full])) if np.any(full) else math.nan
    mce_thick = float(np.max(gaps[thick])) if np.any(thick) else math.nan
    return ece, mce, mce_thick


def logit(p: Floats) -> Floats:
    """The logit of chances held to [CLIP, 1 - CLIP]."""
    q = np.clip(p, CLIP, 1 - CLIP)
    return np.asarray(np.log(q / (1 - q)), dtype=np.float64)


def _sigmoid(x: Floats) -> Floats:
    return np.asarray(0.5 * (1 + np.tanh(0.5 * x)), dtype=np.float64)


def _loss(x: Floats, y: Floats, w: Floats, a: float, b: float) -> float:
    """The weighted negative log-likelihood of ``y ~ a + b * x``."""
    z = a + b * x
    return float(np.sum(w * (np.logaddexp(0.0, z) - y * z)))


def recalibration(x: Floats, y: Floats, w: Floats) -> tuple[float, float]:
    """The weighted logistic fit ``y ~ a + b * x`` (``x`` the logit of the chance), by Newton's
    method from calibration-in-the-large and slope 1, each step halved until the loss does not
    rise: ``(a, b)``, NaN where the fit has no finite optimum or does not converge."""
    start = in_the_large(x, y, w)
    a, b = (start if math.isfinite(start) else 0.0), 1.0
    loss = _loss(x, y, w, a, b)
    for _ in range(NEWTON_STEPS):
        mu = _sigmoid(a + b * x)
        r = w * (y - mu)
        v = w * mu * (1 - mu)
        g0, g1 = float(np.sum(r)), float(np.sum(r * x))
        h00, h01, h11 = float(np.sum(v)), float(np.sum(v * x)), float(np.sum(v * x * x))
        det = h00 * h11 - h01 * h01
        if not det > 0:
            return math.nan, math.nan
        da = (h11 * g0 - h01 * g1) / det
        db = (h00 * g1 - h01 * g0) / det
        step = 1.0
        for _ in range(HALVINGS):
            new = _loss(x, y, w, a + step * da, b + step * db)
            if new <= loss:
                break
            step /= 2
        else:
            return a, b  # no step lowers the loss: the optimum, to the float's precision
        a, b, loss = a + step * da, b + step * db, new
        if abs(step * da) < NEWTON_TOL and abs(step * db) < NEWTON_TOL:
            return a, b
    return math.nan, math.nan


def in_the_large(x: Floats, y: Floats, w: Floats) -> float:
    """Calibration-in-the-large: ``a`` in ``y ~ a + x`` (the slope held at 1), by Newton's
    method with the step halved until the loss does not rise."""
    a = 0.0
    loss = _loss(x, y, w, a, 1.0)
    for _ in range(NEWTON_STEPS):
        mu = _sigmoid(a + x)
        g, h = float(np.sum(w * (y - mu))), float(np.sum(w * mu * (1 - mu)))
        if not h > 0:
            return math.nan
        step = g / h
        for _ in range(HALVINGS):
            new = _loss(x, y, w, a + step, 1.0)
            if new <= loss:
                break
            step /= 2
        else:
            return a
        a, loss = a + step, new
        if abs(step) < NEWTON_TOL:
            return a
    return math.nan


@dataclass(frozen=True, slots=True)
class Calls:
    """Cumulative calls (chance at or above each threshold of ``grid``): rows, weight, the
    weight that closed, and the weight of every closing."""

    grid: Floats
    rows: Floats
    weight: Floats
    hits: Floats
    positives: float

    def precision(self) -> Floats:
        """The share of calls that closed (NaN where none was made)."""
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.where(self.weight > 0, self.hits / self.weight, np.nan)

    def recall(self) -> Floats:
        """The share of closings called (NaN where nothing closed)."""
        if self.positives <= 0:
            return np.full(self.grid.shape, np.nan)
        return self.hits / self.positives


def calls(order: Ints, p: Floats, y: Floats, w: Floats, grid: Floats) -> Calls:
    """The calls at every threshold of ``grid``; ``order`` sorts ``p`` ascending."""
    ps = p[order]
    ws, hs = w[order], (w * y)[order]
    weight = np.concatenate(([0.0], np.cumsum(ws)))
    hits = np.concatenate(([0.0], np.cumsum(hs)))
    rows = np.concatenate(([0.0], np.cumsum((ws > 0).astype(np.float64))))
    at = np.searchsorted(ps, grid - TOL, side="left")
    return Calls(
        grid=grid,
        rows=rows[-1] - rows[at],
        weight=weight[-1] - weight[at],
        hits=hits[-1] - hits[at],
        positives=float(hits[-1]),
    )


def search_grid(p: Floats) -> Floats:
    """Every chance at or above :data:`SEARCH_FROM`, and every threshold, ascending."""
    found = np.round(p[p >= SEARCH_FROM - TOL], 9)
    return np.unique(np.concatenate((found, np.asarray(THRESHOLDS))))


def reached(found: Calls, target: float) -> tuple[int | None, int | None]:
    """The index into ``found.grid`` of the lowest threshold whose calls closed at ``target``
    or more, and of the lowest from which every higher threshold's calls also did (``None``
    where none does). Thresholds with no calls are skipped."""
    precision = found.precision()
    made = found.weight > 0
    ok = made & (precision >= target - SLACK)
    lowest = int(np.argmax(ok)) if np.any(ok) else None
    failed = np.flatnonzero(made & ~ok)
    if not failed.size:
        stable = lowest
    else:
        above = np.flatnonzero(made & (np.arange(len(made)) > failed[-1]))
        stable = int(above[0]) if above.size else None
    return lowest, stable


# --- one model on one set of weights ----------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Model:
    """One model's chances on a unit, prepared once: its bins, logit, order and search grid."""

    p: Floats
    where: Ints
    x: Floats
    order: Ints
    grid: Floats
    fixed: Ints
    """The index of each of :data:`THRESHOLDS` in ``grid``."""

    @classmethod
    def of(cls, p: Floats) -> "Model":
        """Prepare ``p``."""
        grid = search_grid(p)
        return cls(
            p=p,
            where=bin_of(p),
            x=logit(p),
            order=np.argsort(p, kind="stable").astype(np.int64),
            grid=grid,
            fixed=np.searchsorted(grid, np.asarray(THRESHOLDS)).astype(np.int64),
        )


def scalars(model: Model, y: Floats, w: Floats) -> dict[str, float]:
    """The numbers an interval is drawn for, on weights ``w`` (a resample's, or the rows')."""
    ece, mce, mce_thick = ece_mce(bins(model.where, model.p, y, w))
    a, b = recalibration(model.x, y, w)
    found: dict[str, float] = {
        "ece": ece,
        "mce": mce,
        "mce_thick": mce_thick,
        "intercept": a,
        "slope": b,
        "in_the_large": in_the_large(model.x, y, w),
    }
    made = calls(model.order, model.p, y, w, model.grid)
    precision, recall = made.precision(), made.recall()
    for t, i in zip(THRESHOLDS, model.fixed, strict=True):
        found[f"precision@{t}"] = float(precision[i])
        found[f"recall@{t}"] = float(recall[i])
        found[f"false_alarms@{t}"] = float(made.weight[i] - made.hits[i])
    for target in TARGETS:
        lowest, stable = reached(made, target)
        found[f"lowest@{target}"] = math.inf if lowest is None else float(model.grid[lowest])
        found[f"stable@{target}"] = math.inf if stable is None else float(model.grid[stable])
    return found


def _r(value: float | None, digits: int = ROUND) -> float | None:
    if value is None or not math.isfinite(value):
        return None
    return round(float(value), digits)


def table(model: Model, y: Floats, w: Floats) -> list[dict[str, Any]]:
    """The calibration table: each bin of :data:`EDGES`, empty ones too."""
    found = bins(model.where, model.p, y, w)
    gaps = found.gaps()
    rows: list[dict[str, Any]] = []
    for i in range(len(EDGES) - 1):
        weight = float(found.weight[i])
        rows.append(
            {
                "low": EDGES[i],
                "high": EDGES[i + 1],
                "rows": int(found.rows[i]),
                "weight": round(weight, 1),
                "mean_predicted": _r(found.chance[i] / weight) if weight > 0 else None,
                "observed": _r(found.closed[i] / weight) if weight > 0 else None,
                "error": _r(float(gaps[i])) if weight > 0 else None,
            }
        )
    return rows


def thresholds(model: Model, y: Floats, w: Floats) -> list[dict[str, Any]]:
    """The cumulative calls at each of :data:`THRESHOLDS`."""
    made = calls(model.order, model.p, y, w, model.grid)
    precision, recall = made.precision(), made.recall()
    return [
        {
            "threshold": t,
            "rows": int(made.rows[i]),
            "weight": round(float(made.weight[i]), 1),
            "true_positives": round(float(made.hits[i]), 1),
            "false_alarms": round(float(made.weight[i] - made.hits[i]), 1),
            "precision": _r(float(precision[i])),
            "recall": _r(float(recall[i])),
        }
        for t, i in zip(THRESHOLDS, model.fixed, strict=True)
    ]


def _at(made: Calls, i: int | None) -> dict[str, Any] | None:
    if i is None:
        return None
    return {
        "threshold": _r(float(made.grid[i])),
        "precision": _r(float(made.precision()[i])),
        "recall": _r(float(made.recall()[i])),
        "rows": int(made.rows[i]),
        "weight": round(float(made.weight[i]), 1),
        "false_alarms": round(float(made.weight[i] - made.hits[i]), 1),
    }


def targets(model: Model, y: Floats, w: Floats) -> dict[str, dict[str, Any]]:
    """Each precision target: the lowest threshold whose calls closed at it or more, and the
    lowest from which every higher threshold's calls also did."""
    made = calls(model.order, model.p, y, w, model.grid)
    found: dict[str, dict[str, Any]] = {}
    for target in TARGETS:
        lowest, stable = reached(made, target)
        found[str(target)] = {"lowest": _at(made, lowest), "stable": _at(made, stable)}
    return found


# --- the bootstrap ----------------------------------------------------------------------------


def resample_counts(day: Ints, reps: int, seed: int) -> tuple[Ints, Ints]:
    """Each row's cluster (its date's position) and, per resample, how many times each date was
    drawn (dates drawn with replacement, as many as there are)."""
    days, position = np.unique(day, return_inverse=True)
    rng = np.random.default_rng(seed)
    picks = rng.integers(0, len(days), size=(reps, len(days)))
    counts = np.stack([np.bincount(row, minlength=len(days)) for row in picks]).astype(np.int64)
    return position.astype(np.int64), counts


def interval(values: Sequence[float]) -> list[float | None] | None:
    """The 2.5th and 97.5th percentiles; a bound that is infinite (never reached) is ``None``;
    NaN draws (nothing to measure in that resample) are left out."""
    found = np.asarray(values, dtype=np.float64)
    found = found[~np.isnan(found)]
    if not found.size:
        return None
    finite = found[np.isfinite(found)]
    if not finite.size:
        return [None, None]
    low, high = float(np.min(finite)), float(np.max(finite))
    span = high - low + 1.0
    held = np.clip(found, low - span, high + span)
    bounds = np.percentile(held, [2.5, 97.5])
    return [None if not low <= b <= high else _r(float(b)) for b in bounds]


def bootstrap(
    unit: Unit, models: Mapping[str, Model], reps: int, seed: int
) -> dict[str, list[dict[str, float]]]:
    """Each model's :func:`scalars` on ``reps`` resamples of whole dates, every model on the
    same resampled rows."""
    position, counts = resample_counts(unit.day, reps, seed)
    found: dict[str, list[dict[str, float]]] = {m: [] for m in models}
    for row in counts:
        w = unit.w * row[position]
        for name, model in models.items():
            found[name].append(scalars(model, unit.y, w))
    return found


# --- the report -------------------------------------------------------------------------------


def nan_draws(values: Sequence[float]) -> int:
    """How many resamples gave no number (nothing to measure, or a fit that failed): they are
    left out of the interval, so the report says how many."""
    return int(np.sum(np.isnan(np.asarray(values, dtype=np.float64))))


def _with(value: float, draws: Sequence[float]) -> dict[str, Any]:
    return {"value": _r(value), "ci": interval(draws), "nan_draws": nan_draws(draws)}


def evaluate_unit(unit: Unit, reps: int = REPS, seed: int = SEED) -> dict[str, Any]:
    """Every model's calibration on one unit's rows, with intervals."""
    if not len(unit) or float(np.sum(unit.w)) <= 0:
        return {"rows": 0, "dropped": unit.dropped}
    models = {m: Model.of(p) for m, p in unit.chances.items()}
    draws = bootstrap(unit, models, reps, seed) if reps > 0 else {m: [] for m in models}
    names = list(models)
    found: dict[str, Any] = {
        "rows": len(unit),
        "weight": round(float(np.sum(unit.w)), 1),
        "clusters": len(np.unique(unit.day)),
        "closed": round(float(np.sum(unit.w * unit.y)), 1),
        "closed_share": _r(float(np.sum(unit.w * unit.y) / np.sum(unit.w))),
        "dropped": unit.dropped,
        "models": {},
        "differences": {},
    }
    point: dict[str, dict[str, float]] = {}
    for name, model in models.items():
        here = scalars(model, unit.y, unit.w)
        point[name] = here
        drawn = draws[name]

        def ci(key: str, drawn: list[dict[str, float]] = drawn) -> list[float | None] | None:
            return interval([d[key] for d in drawn]) if drawn else None

        def nans(key: str, drawn: list[dict[str, float]] = drawn) -> int:
            return nan_draws([d[key] for d in drawn])

        rows_thresholds = thresholds(model, unit.y, unit.w)
        for entry in rows_thresholds:
            t = entry["threshold"]
            for stat in ("precision", "recall", "false_alarms"):
                entry[f"{stat}_ci"] = ci(f"{stat}@{t}")
                entry[f"{stat}_nan_draws"] = nans(f"{stat}@{t}")
        reached_at = targets(model, unit.y, unit.w)
        for target, entry in reached_at.items():
            for kind in ("lowest", "stable"):
                key = f"{kind}@{float(target)}"
                values = [d[key] for d in drawn]
                entry[f"{kind}_ci"] = ci(key)
                entry[f"{kind}_nan_draws"] = nans(key)
                entry[f"{kind}_reached_share"] = (
                    _r(float(np.mean(np.isfinite(values))), 4) if values else None
                )
        found["models"][name] = {
            "brier": _r(score.brier(model.p, unit.y, unit.w)),
            "mean_predicted": _r(float(np.sum(unit.w * model.p) / np.sum(unit.w))),
            **{
                key: {"value": _r(here[key]), "ci": ci(key), "nan_draws": nans(key)}
                for key in ("ece", "mce", "mce_thick", "intercept", "slope", "in_the_large")
            },
            "bins": table(model, unit.y, unit.w),
            "thresholds": rows_thresholds,
            "precision_targets": reached_at,
        }
    reference = names[0]
    for name in names[1:]:
        found["differences"][f"{name}-{reference}"] = {
            key: _with(
                point[name][key] - point[reference][key],
                [a[key] - b[key] for a, b in zip(draws[name], draws[reference], strict=True)],
            )
            for key in ("ece", "slope")
        }
    return found


def evaluate(  # noqa: PLR0913 - the frame, the models and the run's settings
    frame: pl.DataFrame,
    models: Mapping[str, str] = DEFAULT_MODELS,
    *,
    reps: int = REPS,
    seed: int = SEED,
    units: Sequence[str] = UNITS,
    source: str | None = None,
    winter_only: bool = False,
) -> dict[str, Any]:
    """The whole calibration report of a scored frame (see the module)."""
    rows_in = frame.height
    if winter_only:
        frame = score.winter_only(frame)
    frames = unit_frames(frame, models)
    found: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "generated": datetime.now(UTC).isoformat(timespec="seconds"),
        "inputs": {
            "frame": source,
            "frame_rows": rows_in,
            "winter_only": winter_only,
            "rows": frame.height,
            "weight": round(float(frame["weight"].sum()), 1),
            "models": {
                m: {"column": c, "any_column": any_column(frame, c)} for m, c in models.items()
            },
            "reference_model": next(iter(models)),
            "clusters": {
                "by": "date",
                "note": (
                    "Resamples draw whole dates with replacement: the frame holds no storm-event "
                    "id, and closings on one date are mostly one storm's."
                ),
                "count": int(frame["day"].n_unique()),
            },
            "reps": reps,
            "seed": seed,
            "interval": "2.5th to 97.5th percentile of the resamples",
            "bins": list(EDGES),
            "thresholds": list(THRESHOLDS),
            "precision_targets": list(TARGETS),
            "logit_clip": CLIP,
            "min_bin_weight": MIN_BIN_WEIGHT,
        },
        "units": {},
    }
    for name in units:
        found["units"][name] = evaluate_unit(unit_of(frames[name], list(models)), reps, seed)
    return found


# --- the reliability diagrams -----------------------------------------------------------------


def color(name: str) -> str:
    """A model's color: A, B and C their own, every other model gray."""
    return COLORS.get(name, OTHER_COLOR)


@dataclass(frozen=True, slots=True)
class Panel:
    """One plot's ranges and pixel box."""

    low: float
    y_low: float
    size: int = 300
    pad: int = 56

    def sx(self, v: float) -> float:
        """x pixel of a chance."""
        return self.pad + (v - self.low) / (1 - self.low) * self.size

    def sy(self, v: float) -> float:
        """y pixel of a share."""
        return self.pad + (1 - (v - self.y_low) / (1 - self.y_low)) * self.size


def _ticks(low: float) -> list[float]:
    step = 0.2 if low < 0.5 else 0.02  # noqa: PLR2004 - the full view or the top
    count = round((1 - low) / step)
    return [round(low + i * step, 3) for i in range(count + 1)]


def _svg(unit: Mapping[str, Any], low: float, title: str) -> str:
    points: dict[str, list[dict[str, Any]]] = {
        name: [
            b
            for b in model["bins"]
            if b["weight"] > 0 and b["mean_predicted"] is not None and b["mean_predicted"] >= low
        ]
        for name, model in unit["models"].items()
    }
    seen = [b["observed"] for found in points.values() for b in found]
    y_low = low if not seen else min(low, math.floor(min(seen) * 20) / 20)
    panel = Panel(low=low, y_low=y_low)
    total = max((float(unit["weight"]), 1.0))
    full = panel.size + 2 * panel.pad
    parts = [
        f'<svg viewBox="0 0 {full} {full}" role="img" aria-label="{escape.escape(title)}">',
        f"<title>{escape.escape(title)}</title>",
    ]
    for t in _ticks(low):
        x = panel.sx(t)
        parts.append(
            f'<line class="grid" x1="{x:.1f}" y1="{panel.pad}" x2="{x:.1f}" '
            f'y2="{panel.pad + panel.size}"/>'
            f'<text class="tick" x="{x:.1f}" y="{panel.pad + panel.size + 16}" '
            f'text-anchor="middle">{t:.0%}</text>'
        )
    for t in _ticks(y_low):
        y = panel.sy(t)
        parts.append(
            f'<line class="grid" x1="{panel.pad}" y1="{y:.1f}" x2="{panel.pad + panel.size}" '
            f'y2="{y:.1f}"/>'
            f'<text class="tick" x="{panel.pad - 6}" y="{y + 4:.1f}" '
            f'text-anchor="end">{t:.0%}</text>'
        )
    d0 = max(low, y_low)
    parts.append(
        f'<line class="diag" x1="{panel.sx(d0):.1f}" y1="{panel.sy(d0):.1f}" '
        f'x2="{panel.sx(1):.1f}" y2="{panel.sy(1):.1f}"/>'
    )
    for name, found in points.items():
        hue = color(name)
        if len(found) > 1:
            path = " ".join(
                f"{panel.sx(b['mean_predicted']):.1f},{panel.sy(b['observed']):.1f}" for b in found
            )
            parts.append(f'<polyline class="series" stroke="{hue}" points="{path}"/>')
        for b in found:
            radius = 4 + 10 * math.sqrt(b["weight"] / total)
            tip = (
                f"{name}: {b['low']:.1%} to {b['high']:.1%}, mean chance "
                f"{b['mean_predicted']:.2%}, closed {b['observed']:.2%}, gap {b['error']:.2%}, "
                f"{b['rows']} rows, weight {b['weight']:g}"
            )
            parts.append(
                f'<circle class="dot" cx="{panel.sx(b["mean_predicted"]):.1f}" '
                f'cy="{panel.sy(b["observed"]):.1f}" r="{radius:.1f}" fill="{hue}">'
                f"<title>{escape.escape(tip)}</title></circle>"
            )
    parts.append(
        f'<text class="axis" x="{panel.pad + panel.size / 2}" y="{full - 4}" '
        'text-anchor="middle">mean chance in the bin</text>'
        f'<text class="axis" transform="rotate(-90)" x="{-(panel.pad + panel.size / 2)}" '
        'y="16" text-anchor="middle">share that closed</text></svg>'
    )
    return "".join(parts)


def _value(entry: Mapping[str, Any], digits: int = 4, *, html: bool = True) -> str:
    value, ci = entry.get("value"), entry.get("ci")
    if value is None:
        return "-"
    text = f"{value:.{digits}f}"
    if ci:
        low = "-" if ci[0] is None else f"{ci[0]:.{digits}f}"
        high = "-" if ci[1] is None else f"{ci[1]:.{digits}f}"
        text += f' <span class="ci">({low} to {high})</span>' if html else f" ({low} to {high})"
    return text


def _target_cell(entry: Mapping[str, Any]) -> str:
    lowest = entry.get("lowest")
    if lowest is None:
        return "never"
    ci = entry.get("lowest_ci")
    text = f"{lowest['threshold']:.2%}"
    if ci:
        low = "-" if ci[0] is None else f"{ci[0]:.2%}"
        high = "never" if ci[1] is None else f"{ci[1]:.2%}"
        text += f' <span class="ci">({low} to {high})</span>'
    return text


STYLE: Final = """
:root{--bg:#fbfbfa;--fg:#1d1d1b;--muted:#6b6b66;--grid:#e3e3df;--card:#ffffff;
--line:#d6d6d1;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--fg:#ececea;--muted:#a3a39e;
--grid:#2e2e2b;--card:#1f1f1d;--line:#3a3a37}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif}
main{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:8px 0}h2{font-size:17px;margin:28px 0 8px}
.note,.ci,.tick,.axis{color:var(--muted);fill:var(--muted)}.tick,.axis{font-size:11px}
.legend{display:flex;gap:16px;flex-wrap:wrap;margin:8px 0}
.key{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;
vertical-align:-1px}
.panels{display:flex;gap:16px;flex-wrap:wrap}
.panels figure{margin:0;background:var(--card);border:1px solid var(--line);border-radius:8px;
padding:8px;flex:1 1 300px;max-width:420px}
figcaption{font-size:12px;color:var(--muted)}svg{width:100%;height:auto}
.grid{stroke:var(--grid);stroke-width:1}.diag{stroke:var(--muted);stroke-dasharray:4 4}
.series{fill:none;stroke-width:2}.dot{stroke:var(--card);stroke-width:2;fill-opacity:.9}
.wrap{overflow-x:auto}
table{border-collapse:collapse;font-size:12px;margin:8px 0}
th,td{padding:3px 8px;border-bottom:1px solid var(--line);text-align:right}
th:first-child,td:first-child{text-align:left}
"""


def html(report: Mapping[str, Any]) -> str:
    """The reliability diagrams of a report: per unit, the whole range and the top (90% up),
    each model a line through its bins' dots (sized by weight), the summary and a table."""
    inputs = report["inputs"]
    names = list(inputs["models"])
    legend = "".join(
        f'<span><span class="key" style="background:{color(n)}"></span>{escape.escape(n)} '
        f'<span class="note">({escape.escape(inputs["models"][n]["column"])})</span></span>'
        for n in names
    )
    out = [
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>Calibration diagrams</title><style>{STYLE}</style></head><body><main>",
        "<h1>Calibration diagrams</h1>",
        f'<p class="note">{inputs["rows"]} rows, {inputs["clusters"]["count"]} dates; '
        f"95% intervals from {inputs['reps']} resamples of whole dates (seed "
        f"{inputs['seed']}). Dots sit at each bin's weighted mean chance and share closed; "
        "their area follows the bin's weight; the dashed line is perfect calibration.</p>",
        f'<div class="legend">{legend}</div>',
    ]
    for unit_name, unit in report["units"].items():
        out.append(f"<h2>{escape.escape(unit_name)}</h2>")
        if not unit.get("rows"):
            out.append('<p class="note">No rows.</p>')
            continue
        out.append(
            f'<p class="note">{unit["rows"]} rows, weight {unit["weight"]:g}, '
            f"{unit['clusters']} dates, {unit['dropped']['rows']} rows left out.</p>"
        )
        out.append(
            '<div class="panels">'
            f"<figure>{_svg(unit, 0.0, unit_name + ': whole range')}"
            "<figcaption>Whole range</figcaption></figure>"
            f"<figure>{_svg(unit, 0.9, unit_name + ': 90% and up')}"
            "<figcaption>90% and up</figcaption></figure></div>"
        )
        head = (
            "<tr><th>Model</th><th>ECE</th><th>MCE</th><th>MCE (weight 30+)</th>"
            "<th>Intercept</th><th>Slope</th><th>In the large</th>"
            + "".join(f"<th>{t:.1%} precision at</th>" for t in TARGETS)
            + "</tr>"
        )
        body = "".join(
            f"<tr><td>{escape.escape(n)}</td><td>{_value(m['ece'])}</td><td>{_value(m['mce'])}</td>"
            f"<td>{_value(m['mce_thick'])}</td><td>{_value(m['intercept'], 3)}</td>"
            f"<td>{_value(m['slope'], 3)}</td><td>{_value(m['in_the_large'], 3)}</td>"
            + "".join(f"<td>{_target_cell(m['precision_targets'][str(t)])}</td>" for t in TARGETS)
            + "</tr>"
            for n, m in unit["models"].items()
        )
        out.append(f'<div class="wrap"><table>{head}{body}</table></div>')
        rows = "".join(
            f"<tr><td>{escape.escape(n)}</td><td>{b['low']:.1%} to {b['high']:.1%}</td>"
            f"<td>{b['rows']}</td><td>{b['weight']:g}</td>"
            + "".join(
                "<td>-</td>" if b[k] is None else f"<td>{b[k]:.4f}</td>"
                for k in ("mean_predicted", "observed", "error")
            )
            + "</tr>"
            for n, m in unit["models"].items()
            for b in m["bins"]
        )
        out.append(
            "<details><summary>Table view</summary><div class='wrap'><table><tr><th>Model</th>"
            "<th>Bin</th><th>Rows</th><th>Weight</th><th>Mean chance</th><th>Closed</th>"
            f"<th>Gap</th></tr>{rows}</table></div></details>"
        )
    out.append("</main></body></html>")
    return "".join(out)


# --- the command ------------------------------------------------------------------------------


def run(args: argparse.Namespace) -> int:
    """Run ``competitor calibrate``."""
    frame = pl.read_parquet(args.frame)
    report = evaluate(
        frame,
        parse_models(args.models),
        reps=args.reps,
        seed=args.seed,
        source=str(args.frame),
        winter_only=args.winter_only,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    if args.html is not None:
        args.html.parent.mkdir(parents=True, exist_ok=True)
        args.html.write_text(html(report), encoding="utf-8")
    for name, unit in report["units"].items():
        if not unit.get("rows"):
            continue
        line = ", ".join(
            f"{m} ECE {_value(v['ece'], 4, html=False)} slope {_value(v['slope'], 3, html=False)}"
            for m, v in unit["models"].items()
        )
        print(f"competitor calibrate: {name}: {line}")  # noqa: T201 - the command's output
    return 0


def register(actions: Any) -> None:
    """Add ``competitor calibrate``."""
    parser = actions.add_parser("calibrate", help="each model's calibration on a scored frame")
    parser.add_argument("--frame", type=Path, required=True, help="a scored frame (parquet)")
    parser.add_argument(
        "--models",
        default=",".join(f"{k}={v}" for k, v in DEFAULT_MODELS.items()),
        help="NAME=COLUMN pairs, the first the reference (default A=ours,B=theirs)",
    )
    parser.add_argument("--out", type=Path, required=True, help="the report (JSON)")
    parser.add_argument("--html", type=Path, default=None, help="the reliability diagrams")
    parser.add_argument("--reps", type=int, default=REPS, help="resamples of whole dates")
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument(
        "--winter-only",
        action="store_true",
        help="score only the rows the live rule scores (the archive board's rows)",
    )
    parser.set_defaults(handler=run)

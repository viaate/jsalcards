"""Who's winning (live): A, B and C on every finished live school day, kept as per-day sufficient
statistics, so the admin view scores any stretch of days exactly (docs/competitor.md, "Who's
winning (live)").

``competitor score`` writes ``v1/competitor/leaderboard.json`` on the live host. For each finished
live school day and issue, each **comparison** (every model in it on identical rows):

* ``ab``: A (the chance without the test step) and B (the competitor's formula) on the live
  board's own rows (``score.board``'s ``live``: each labeled district's eligible schools in each
  ZIP code, scored by the board's truth rule, every closing);
* ``ac``: A and C (the trial) on the trial's rows (:mod:`trial_score`: every active district-issue
  of a C file with a known outcome, from ``trial.start``, of a weekday final for the rule: one
  still open waits, and one given up never enters, :attr:`trial_board.Result.rows`);
* ``abc``: A, B and C on the live board's rows of the districts a C file holds at that issue (of
  a weekday final for the rule, as ``ac``), A and B the board's, C the file's;

each **unit** (``school_day``: every row weighted by its schools; ``district_day``: one row per
district, weight 1, its B the school-weighted mean over its ZIP codes as
:func:`score.district_frame` has it) and each model: the weight that closed (no school) and the
weight that stayed open (open or delayed) at each chance, in tenths of a percent (:data:`SCALE`).
A and C are whole percents (every tenth bin), B the competitor's value in tenths, as the pairs hold
it; a district-day's B, a mean, is held to its nearest tenth of a percent. From those sums every
measure of :func:`measures` is exact for any set of days (:func:`totals` adds them), except B's at
district days, which are close but not exact (a mean just under 50%, 90% or 99% rounds up into
the calls there, and close means can tie for AUC): the tests hold the sums to ``score.py``,
``calibration.py`` and the rule's own measures on random rows.

The file holds aggregates only: no district, school or ZIP code. It is written only when what it
says changes, and kept for good (:data:`pairs.KEPT_FOR_GOOD`): an issue's comparison scored this
run replaces the one held (so it follows the board's truth as it stands), and one not scored this
run is kept as held, so days are appended and never pruned, but for an issue on a planned break
day, which the truth gives no outcome (:func:`truth.scored`): it is dropped. A file that does not
read is never written over.
"""

import json
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Final

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.competitor import calibration, pairs, score, trial_score, truth
from snowlight.competitor.trial_board import BoardIssue, same_edition
from snowlight.competitor.trial_issue import CFile, zulu
from snowlight.competitor.trial_score import Row
from snowlight.predict import trial

type Floats = npt.NDArray[np.float64]
type Key = tuple[date, str]
"""An issue: its school day and ``evening`` or ``morning``."""
type Block = dict[str, Any]
"""One comparison's rows of one issue and unit: ``rows`` and each model's histogram."""

KEY: Final = pairs.LEADERBOARD_KEY
SCHEMA_VERSION: Final = 1
SCALE: Final = 1000
"""A histogram's bins: tenths of a percent, 0 to 1000."""
GRID: Final = np.arange(SCALE + 1, dtype=np.float64) / SCALE
"""Each bin's chance."""
COMPARISONS: Final[Mapping[str, tuple[str, ...]]] = {
    "ab": ("A", "B"),
    "ac": ("A", "C"),
    "abc": ("A", "B", "C"),
}
UNITS: Final = ("school_day", "district_day")
REFERENCE: Final = "A"
"""The model whose recall at 50% the false-alarm measure meets (DECISIONS Addendum 2.2)."""
MEASURES: Final = trial.MEASURES
LOWER_IS_BETTER: Final = trial_score.LOWER_IS_BETTER
THRESHOLDS: Final[Mapping[str, float]] = {"prec50": 0.5, "prec90": 0.9, "prec99": 0.99}
CALLS: Final[Mapping[str, float]] = {"calls50": 0.5, "calls90": 0.9, "calls99": 0.99}
TOL: Final = trial_score.TOL
RECALL_TOL: Final = trial_score.RECALL_TOL
ECE_BIN: Final = calibration.bin_of(GRID)
"""Each bin's calibration bin (:data:`calibration.EDGES`)."""
ECE_BINS: Final = len(calibration.EDGES) - 1


class LeaderboardError(ValueError):
    """A leaderboard file that does not read."""


# --- histograms and their measures ---------------------------------------------------------------


def bin_of(p: Floats) -> npt.NDArray[np.int64]:
    """Each chance's bin: its nearest tenth of a percent."""
    return np.rint(np.asarray(p, dtype=np.float64) * SCALE).astype(np.int64)


@dataclass(frozen=True, slots=True)
class Totals:
    """One model's closed and open weight at every bin (:data:`GRID`)."""

    closed: Floats
    open: Floats

    @classmethod
    def empty(cls) -> "Totals":
        """No weight anywhere."""
        return cls(np.zeros(SCALE + 1), np.zeros(SCALE + 1))

    @classmethod
    def of(cls, p: Floats, y: Floats, w: Floats) -> "Totals":
        """The totals of rows: chances ``p``, outcomes ``y`` (1 closed) and weights ``w``.

        Raises:
            ValueError: a chance is outside 0 to 1.
        """
        where = bin_of(p)
        if where.size and (int(where.min()) < 0 or int(where.max()) > SCALE):
            raise ValueError("a chance outside 0 to 1 has no bin")
        closed = np.asarray(y, dtype=np.float64) > 0.5  # noqa: PLR2004 - a 0/1 label
        weight = np.asarray(w, dtype=np.float64)
        return cls(
            np.bincount(where, np.where(closed, weight, 0.0), SCALE + 1),
            np.bincount(where, np.where(closed, 0.0, weight), SCALE + 1),
        )

    @classmethod
    def of_hist(cls, hist: Iterable[Sequence[float]]) -> "Totals":
        """The totals of a stored histogram (``[bin, closed, open]`` items)."""
        closed, opened = np.zeros(SCALE + 1), np.zeros(SCALE + 1)
        for at, c, o in hist:
            closed[int(at)] += float(c)
            opened[int(at)] += float(o)
        return cls(closed, opened)

    def add(self, other: "Totals") -> None:
        """Add ``other``'s weight in place."""
        np.add(self.closed, other.closed, out=self.closed)
        np.add(self.open, other.open, out=self.open)

    def hist(self) -> list[list[float | int]]:
        """The sparse histogram: ``[bin, closed, open]`` for each bin with weight."""
        return [
            [int(at), _number(self.closed[at]), _number(self.open[at])]
            for at in np.flatnonzero((self.closed + self.open) > 0).tolist()
        ]


def _number(value: float) -> float | int:
    """A weight as stored: an integer where it is one (every weight is a count of schools)."""
    found = float(value)
    return int(found) if found.is_integer() else found


def _precision(found: Totals, threshold: float) -> float | None:
    calls = threshold - TOL <= GRID
    made = float(np.sum(found.closed[calls] + found.open[calls]))
    return None if made <= 0 else float(np.sum(found.closed[calls]) / made)


def _auc(found: Totals) -> float | None:
    """``score.auc`` on the totals: ties (one bin) count half."""
    wp, wn = float(np.sum(found.closed)), float(np.sum(found.open))
    if wp == 0 or wn == 0:
        return None
    below = np.cumsum(found.open) - found.open
    return float(np.sum(found.closed * (below + 0.5 * found.open)) / (wp * wn))


def _ece(found: Totals) -> float:
    """The calibration module's ECE (:func:`calibration.ece_mce`) on the totals."""
    weight = found.closed + found.open
    bins = calibration.Bins(
        rows=np.bincount(ECE_BIN, (weight > 0).astype(np.float64), ECE_BINS),
        weight=np.bincount(ECE_BIN, weight, ECE_BINS),
        chance=np.bincount(ECE_BIN, weight * GRID, ECE_BINS),
        closed=np.bincount(ECE_BIN, found.closed, ECE_BINS),
    )
    return calibration.ece_mce(bins)[0]


def _fa_at(found: Totals, recall: float) -> float:
    """The open weight at the highest bin whose calls (that bin and above) reach ``recall``."""
    positives = float(np.sum(found.closed))
    caught = np.cumsum(found.closed[::-1])[::-1]
    opened = np.cumsum(found.open[::-1])[::-1]
    present = (found.closed + found.open) > 0
    ok = np.flatnonzero(present & (caught / positives >= recall - RECALL_TOL))
    return float(opened[ok[-1]]) if ok.size else float(np.sum(found.open))


def measures(found: Totals, a: Totals, *, of_a: bool) -> dict[str, float | None]:
    """The 8 measures of one model's totals (``a``: A's on the same rows; ``of_a``: these are
    A's), as :func:`trial_score.measures` has them on the rows."""
    weight = float(np.sum(found.closed + found.open))
    q = np.clip(GRID, score.EPS, 1 - score.EPS)
    values: dict[str, float | None] = {
        "auc": _auc(found),
        "brier": float(np.sum(found.closed * (GRID - 1) ** 2 + found.open * GRID**2) / weight),
        "ece": _ece(found),
        **{name: _precision(found, t) for name, t in THRESHOLDS.items()},
        "log_loss": float(-np.sum(found.closed * np.log(q) + found.open * np.log(1 - q)) / weight),
    }
    positives = float(np.sum(a.closed))
    a_calls = 0.5 - TOL <= GRID  # A's recall at 50%
    recall = None if positives <= 0 else float(np.sum(a.closed[a_calls]) / positives)
    if recall is None or recall <= 0:
        values["fa_at_a_recall"] = None  # Addendum 1.1: A's recall 0 is neutral
    elif of_a:
        values["fa_at_a_recall"] = float(np.sum(a.open[a_calls]))
    else:
        values["fa_at_a_recall"] = _fa_at(found, recall)
    return {name: values[name] for name in MEASURES}


def calls(found: Totals) -> dict[str, float]:
    """The weight of the calls at 50%, 90% and 99% or more."""
    weight = found.closed + found.open
    return {name: float(np.sum(weight[t - TOL <= GRID])) for name, t in CALLS.items()}


def scores(models: Mapping[str, Totals]) -> dict[str, dict[str, float | None]]:
    """Every model's 8 measures on one set of rows (A first among them)."""
    a = models[REFERENCE]
    return {name: measures(t, a, of_a=name == REFERENCE) for name, t in models.items()}


def wins(values: Mapping[str, Mapping[str, float | None]]) -> dict[str, int]:
    """How many of the 8 measures each model is strictly the best on (a measure any model has
    no value for counts for none)."""
    found = dict.fromkeys(values, 0)
    for name in MEASURES:
        got = {m: v[name] for m, v in values.items()}
        if any(v is None for v in got.values()):
            continue
        sign = 1.0 if name in LOWER_IS_BETTER else -1.0
        ranked = sorted(got.items(), key=lambda item: sign * float(item[1] or 0.0))
        if len(ranked) > 1 and ranked[0][1] != ranked[1][1]:
            found[ranked[0][0]] += 1
    return found


# --- the rows of each comparison -----------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Rows:
    """One comparison's rows of one issue and unit: each model's chances, the outcome, the
    weight."""

    chances: Mapping[str, Floats]
    y: Floats
    w: Floats

    def block(self) -> Block:
        """The rows' count and each model's histogram."""
        return {
            "rows": len(self.y),
            "models": {m: Totals.of(p, self.y, self.w).hist() for m, p in self.chances.items()},
        }


def _rows(part: pl.DataFrame, models: Mapping[str, str], weight: str | None) -> Rows:
    w = np.ones(part.height) if weight is None else part[weight].to_numpy().astype(np.float64)
    return Rows(
        chances={m: part[c].to_numpy().astype(np.float64) for m, c in models.items()},
        y=part["y"].to_numpy().astype(np.float64),
        w=w,
    )


def _by_issue(frame: pl.DataFrame) -> Iterable[tuple[Key, pl.DataFrame]]:
    for (day, issue), part in sorted(
        frame.group_by("day", "issue"), key=lambda item: (str(item[0][0]), str(item[0][1]))
    ):
        found = day if isinstance(day, date) else date.fromisoformat(str(day))
        yield (found, str(issue)), part


def _units(
    frame: pl.DataFrame, models: Mapping[str, str], districts: pl.DataFrame
) -> dict[Key, dict[str, Block]]:
    """Each issue's blocks, school-days from ``frame``, district-days from ``districts``."""
    found: dict[Key, dict[str, Block]] = {}
    for key, part in _by_issue(frame):
        if part.height:
            found.setdefault(key, {})["school_day"] = _rows(part, models, "weight").block()
    for key, part in _by_issue(districts):
        if part.height:
            found.setdefault(key, {})["district_day"] = _rows(part, models, None).block()
    return found


def board_blocks(frame: pl.DataFrame) -> dict[Key, dict[str, Block]]:
    """``ab``: A and B on the live board's rows (a scored frame, :data:`score.ROW_COLUMNS`)."""
    if frame.is_empty():
        return {}
    models = {"A": "ours", "B": "theirs"}
    return _units(frame, models, score.district_frame(frame))


def trial_blocks(rows: Sequence[Row]) -> dict[Key, dict[str, Block]]:
    """``ac``: A and C on the trial's rows (each with a known outcome)."""
    scored = [r for r in rows if r.y is not None]
    if not scored:
        return {}
    frame = pl.DataFrame(
        {
            "day": [r.day for r in scored],
            "issue": [r.issue for r in scored],
            "y": [float(r.y or 0) for r in scored],
            "weight": [r.w for r in scored],
            "a": [r.a for r in scored],
            "c": [r.c for r in scored],
        },
        schema={
            "day": pl.Date,
            "issue": pl.String,
            "y": pl.Float64,
            "weight": pl.Float64,
            "a": pl.Float64,
            "c": pl.Float64,
        },
    ).sort("day", "issue", maintain_order=True)
    # A C file holds one row per district: the district-days are the same rows, weight 1.
    return _units(frame, {"A": "a", "C": "c"}, frame)


def all_three_blocks(
    issues: Sequence[BoardIssue], files: Mapping[Key, CFile]
) -> dict[Key, dict[str, Block]]:
    """``abc``: A, B and C on the live board's rows (``issues``, each in its own edition) of the
    districts the issue's C file holds, where the file is of the same edition."""
    parts: list[pl.DataFrame] = []
    for bi in issues:
        cf = files.get((bi.day, bi.issue))
        if cf is None or not same_edition(cf.directory, bi.directory) or bi.rows.is_empty():
            continue
        c_of = {r.k: r.c / 100 for r in cf.rows}
        part = bi.rows.filter(pl.col("district").is_in(list(c_of)))
        if part.is_empty():
            continue
        c = [c_of[int(k)] for k in part["district"].to_list()]
        parts.append(part.with_columns(pl.Series("c", c, dtype=pl.Float64)))
    if not parts:
        return {}
    frame = pl.concat(parts, how="diagonal_relaxed").sort(
        "day", "issue", "district", maintain_order=True
    )
    districts = score.district_frame(frame).join(
        frame.group_by("day", "issue", "district").agg(pl.col("c").first()),
        on=["day", "issue", "district"],
        how="left",
    )
    return _units(frame, {"A": "ours", "B": "theirs", "C": "c"}, districts)


def computed(
    frame: pl.DataFrame,
    trial_rows: Sequence[Row],
    issues: Sequence[BoardIssue],
    files: Mapping[Key, CFile],
) -> dict[Key, dict[str, dict[str, Block]]]:
    """Every issue's comparisons scored this run: issue -> comparison -> unit -> block."""
    found: dict[Key, dict[str, dict[str, Block]]] = {}
    for name, blocks in (
        ("ab", board_blocks(frame)),
        ("ac", trial_blocks(trial_rows)),
        ("abc", all_three_blocks(issues, files)),
    ):
        for key, units in blocks.items():
            found.setdefault(key, {})[name] = units
    return found


# --- the file ------------------------------------------------------------------------------------


def days_of(data: bytes | None) -> dict[Key, dict[str, dict[str, Block]]]:
    """The issues a held file holds (none when there is no file).

    Raises:
        LeaderboardError: it does not read (it is then never written over).
    """
    if data is None:
        return {}
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise LeaderboardError("the leaderboard does not read: not an object of this schema")
        if body.get("scale") != SCALE:
            raise LeaderboardError(f"the leaderboard's bins are of {body.get('scale')!r}")
        found: dict[Key, dict[str, dict[str, Block]]] = {}
        for entry in body["days"]:
            key = (date.fromisoformat(entry["day"]), str(entry["issue"]))
            comparisons: dict[str, dict[str, Block]] = {}
            for name, models in COMPARISONS.items():
                units = entry.get(name)
                if units is None:
                    continue
                comparisons[name] = {u: _block(units[u], models) for u in UNITS if u in units}
            found[key] = comparisons
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, LeaderboardError):
            raise
        raise LeaderboardError(f"the leaderboard does not read: {type(error).__name__}") from error
    return found


def _block(raw: Mapping[str, Any], models: Sequence[str]) -> Block:
    held = raw["models"]
    if sorted(held) != sorted(models):
        raise LeaderboardError(f"a block holds models {sorted(held)}, not {list(models)}")
    return {
        "rows": int(raw["rows"]),
        "models": {m: [[int(a), _number(c), _number(o)] for a, c, o in held[m]] for m in models},
    }


def merged(
    held: Mapping[Key, Mapping[str, Mapping[str, Block]]],
    new: Mapping[Key, Mapping[str, Mapping[str, Block]]],
) -> dict[Key, dict[str, dict[str, Block]]]:
    """``held`` with each comparison scored this run in place of its held one: an issue or a
    comparison not scored this run is kept as held (never pruned), but an issue on a day the
    truth does not score (a planned break day, :func:`truth.scored`) is dropped."""
    found = {key: dict(value) for key, value in held.items()}
    for key, comparisons in new.items():
        found.setdefault(key, {}).update(comparisons)
    return {
        key: {k: dict(v) for k, v in found[key].items()}
        for key in sorted(found)
        if truth.scored(key[0])
    }


def body_of(days: Mapping[Key, Mapping[str, Mapping[str, Block]]], updated: datetime) -> bytes:
    """``v1/competitor/leaderboard.json``: the issues, oldest first."""
    body = {
        "schema_version": SCHEMA_VERSION,
        "updated_at": zulu(updated),
        "scale": SCALE,
        "comparisons": {name: list(models) for name, models in COMPARISONS.items()},
        "units": list(UNITS),
        "reference": REFERENCE,
        "days": [
            {"day": key[0].isoformat(), "issue": key[1], **days[key]}
            for key in sorted(days, key=lambda k: (k[0], k[1]))
        ],
    }
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def update(
    held: bytes | None,
    new: Mapping[Key, Mapping[str, Mapping[str, Block]]],
    now: datetime,
) -> bytes | None:
    """The file to write, or ``None`` when it would say nothing the held one does not.

    Raises:
        LeaderboardError: the held file does not read (it is never written over).
    """
    before = days_of(held)
    after = merged(before, new)
    if held is not None and after == before:
        return None
    return body_of(after, now)


def totals(
    days: Mapping[Key, Mapping[str, Mapping[str, Block]]],
    comparison: str,
    unit: str,
    keys: Iterable[Key] | None = None,
) -> tuple[dict[str, Totals], int]:
    """Each model's totals over ``keys`` (every issue by default) of one comparison and unit,
    and the rows they hold."""
    found = {m: Totals.empty() for m in COMPARISONS[comparison]}
    rows = 0
    for key in days if keys is None else keys:
        block = days.get(key, {}).get(comparison, {}).get(unit)
        if block is None:
            continue
        rows += int(block["rows"])
        for m, hist in block["models"].items():
            found[m].add(Totals.of_hist(hist))
    return found, rows

"""The school day right after a winter closing, by that day's forecast high (the ruling of
2026-12-25; docs/predict.md, "The day after a winter closing, by the forecast high").

**The rule** (``config/predict.yaml`` ``model.day_after_high``): on the days Missouri's record
counts as the next day (:func:`snowlight.predict.day_after.closed_day`), with no alert class of
their own, the chance follows ``H``, the day's high in the Weather Service's grid as it stood at
9 PM the evening before (:mod:`snowlight.predict.forecast_high`)::

    c = (warm - H) / (warm - cold), held between 0 and 1
    chance = 1 / (1 + exp(-(at_warm + cooling * c - L)))

``L`` is 0 in the states of ``full`` (Missouri, and Kentucky, whose own files were never in the fit)
and ``lower`` in every other. ``mo_ky`` is Missouri's and Kentucky's own ``L`` in place of that 0,
or ``"flat"``: no high is asked there (:meth:`~snowlight.predict.config.DayAfterHigh.less`). A high
not read is never taken as a warm or a cold one: the day starts at the record's flat share
(``model.day_after``), less the same ``L`` (:func:`unread_level`).

``snowlight predict day-after-high`` counts ``at_warm`` and ``cooling`` from Missouri's committed
school record (:func:`snowlight.predict.day_after.pairs`), the forecast highs of its 52 dates
(``data/predict/mo-highs.csv.gz``: weather alone, every Missouri district on every date, never which
of them had a pair) and the archive's class history (never committed: the config pins its SHA-256).
It prints the constants, the chances they give and the held-out scores, and with ``--check`` fails
when the config's numbers differ.

**The fit** is a logistic one of closed on ``c``. A date with ``n`` pairs weighs ``n / (n + 20)``
shared by its pairs, so a storm that closed 400 districts does not speak for all, and the slope has
a normal prior of sd 3. **Held out** are whole storms (:func:`storms`: closings and next days that
overlap or lie at most 4 days apart are one), and whole school years. A held-out chance is said in
whole percent, 1% to 85%. The yardstick is the Brier score with every date alike; by pairs it stands
beside it. ``lower`` is not counted here: no other state's record counts its open days.

**The highs**: the grid's own on 41 dates (from November 2018), at the middle point of each
district; on the 11 before that no grid is kept, and the nearest airports' forecast high stands in.
The file marks each date ``g`` or ``s``. Its lines hold counts by date only.
"""

import argparse
import gzip
import hashlib
import math
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Final

import numpy as np
import numpy.typing as npt

from snowlight.predict import day_after
from snowlight.predict.config import PIPELINE_ROOT, DayAfterHigh, PredictConfig

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

HIGHS_PATH: Final = PIPELINE_ROOT / "data" / "predict" / "mo-highs.csv.gz"
DATE_PRIOR: Final = 20.0
"""A date of ``n`` pairs weighs ``n / (n + DATE_PRIOR)``."""
SLOPE_SD: Final = 3.0
"""The standard deviation of the normal prior on ``cooling``."""
HELD_LOW: Final = 0.01
HELD_HIGH: Final = 0.85
"""The bounds of a held-out chance."""
STEPS: Final = 60
SETTLED: Final = 1e-10
ROUND: Final = 3
"""The decimals the config keeps of the constants."""
SHOWN: Final = (45, 43, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32)
"""The highs the command prints a chance for."""


class HighsError(ValueError):
    """The committed highs are not the pinned file, or lack a pair's high."""


# --- the rule -----------------------------------------------------------------------------------


def _share(odds: float) -> float:
    return 1.0 / (1.0 + math.exp(-odds))


def coldness(high: float, warm: float, cold: float) -> float:
    """``c``: 0 at ``warm`` degrees or more, 1 at ``cold`` or less, a straight line between."""
    return min(max((warm - high) / (warm - cold), 0.0), 1.0)


def level(settings: DayAfterHigh, high: int, *, full: bool) -> float:
    """The chance on a day whose forecast high is ``high`` (degrees F), before rounding;
    ``full``: in a state at the level of Missouri's record."""
    return level_less(settings, high, 0.0 if full else settings.lower)


def level_less(settings: DayAfterHigh, high: int, less: float) -> float:
    """:func:`level` in a state whose log odds are ``less`` less than the record's."""
    odds = settings.at_warm + settings.cooling * coldness(high, settings.warm, settings.cold)
    return _share(odds - less)


def unread_level(settings: DayAfterHigh, share: float, *, full: bool) -> float:
    """The chance where no high was read: the record's flat ``share`` (``model.day_after``), and
    in a state not at its level the same number ``lower`` down."""
    return unread_less(share, 0.0 if full else settings.lower)


def unread_less(share: float, less: float) -> float:
    """:func:`unread_level` in a state whose log odds are ``less`` less than the record's."""
    return share if less == 0 else _share(math.log(share / (1.0 - share)) - less)


# --- the record's rows --------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Rows:
    """The record's pairs the pass would serve, with each next day's forecast high."""

    closed: npt.NDArray[np.bool_]
    high: Floats
    on: Ints
    """Each row's next day, as a position in ``dates``."""
    dates: tuple[date, ...]
    season: Ints
    storm: Ints


def read_highs(data: bytes, sha256: str) -> dict[tuple[str, date], float]:
    """The committed highs by LEAID and date, from the file's uncompressed bytes.

    Raises:
        HighsError: not the pinned bytes, or not the file's form.
    """
    if hashlib.sha256(data).hexdigest() != sha256:
        raise HighsError("the committed highs are not the ones config/predict.yaml pins")
    lines = data.decode().splitlines()
    head = lines[0].split(",") if lines else []
    if head[:1] != ["leaid"] or any(name[-1:] not in {"g", "s"} for name in head[1:]):
        raise HighsError("not a file of forecast highs")
    days = [date.fromisoformat(name[:-1]) for name in head[1:]]
    found: dict[tuple[str, date], float] = {}
    for line in lines[1:]:
        leaid, *values = line.split(",")
        for day, value in zip(days, values, strict=True):
            found[leaid, day] = float(value)
    return found


def storms(spans: Sequence[tuple[date, date]]) -> dict[date, int]:
    """Each next day's storm: closings to next days (``spans``) that overlap, or begin at most
    :data:`~snowlight.predict.day_after.MAX_GAP_DAYS` days after the last one ended, are one."""
    found: dict[date, int] = {}
    storm = -1
    until: date | None = None
    for day, after in sorted(set(spans)):
        if until is None or day - until > timedelta(days=day_after.MAX_GAP_DAYS):
            storm += 1
            until = after
        until = max(until, after)
        found[after] = max(storm, found.get(after, storm))
    return found


def rows_of(pairs: Sequence[day_after.Pair], highs: Mapping[tuple[str, date], float]) -> Rows:
    """The pairs whose next day the pass serves (:func:`~snowlight.predict.day_after.closed_day`
    of it is the pair's closing: a closing on a day most districts have off gives none), with
    their highs.

    Raises:
        HighsError: a pair's high is not in the file.
    """
    served = [pair for pair in pairs if day_after.closed_day(pair.after) == pair.day]
    lacking = sorted({pair.after for pair in served if (pair.leaid, pair.after) not in highs})
    if lacking or not served:
        raise HighsError(f"no forecast high for pairs of {lacking}" if served else "no pairs")
    served.sort(key=lambda pair: (pair.after, pair.leaid))
    dates = tuple(sorted({pair.after for pair in served}))
    at = {day: k for k, day in enumerate(dates)}
    # Every pair ties its storm together, the few the pass would not serve too.
    storm = storms([(pair.day, pair.after) for pair in pairs])
    return Rows(
        closed=np.array([pair.closed for pair in served], dtype=np.bool_),
        high=np.array([highs[pair.leaid, pair.after] for pair in served], dtype=np.float64),
        on=np.array([at[pair.after] for pair in served], dtype=np.int64),
        dates=dates,
        season=np.array([pair.season for pair in served], dtype=np.int64),
        storm=np.array([storm[pair.after] for pair in served], dtype=np.int64),
    )


# --- the fit and its scores ---------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Fit:
    """The two constants of the rule."""

    at_warm: float
    cooling: float

    def chances(self, cool: Floats) -> Floats:
        """The chance at each coldness."""
        return np.asarray(1.0 / (1.0 + np.exp(-(self.at_warm + self.cooling * cool))))


def fit(cool: Floats, closed: npt.NDArray[np.bool_], dates: Ints) -> Fit:
    """The logistic fit of ``closed`` on ``cool`` by Newton's steps (the module's weights and
    prior)."""
    count = np.bincount(dates)[dates].astype(np.float64)
    weight = 1.0 / (count + DATE_PRIOR)
    y = closed.astype(np.float64)
    design = np.column_stack([np.ones_like(cool), cool])
    prior = np.diag([0.0, 1.0 / SLOPE_SD**2])
    share = float(weight @ y / weight.sum())
    b = np.array([math.log(share / (1.0 - share)), 0.0])
    for _ in range(STEPS):
        p = 1.0 / (1.0 + np.exp(-(design @ b)))
        gradient = design.T @ (weight * (y - p)) - prior @ b
        curve = (design * (weight * p * (1.0 - p))[:, None]).T @ design + prior
        step = np.linalg.solve(curve, gradient)
        b = b + step
        if float(np.abs(step).max()) < SETTLED:
            break
    return Fit(float(b[0]), float(b[1]))


def held_out(rows: Rows, cool: Floats, groups: Ints) -> Floats:
    """Each row's chance from a fit without its group, in whole percent."""
    found = np.empty_like(cool)
    for group in np.unique(groups).tolist():
        out = groups == group
        learned = fit(cool[~out], rows.closed[~out], rows.on[~out])
        found[out] = np.round(np.clip(learned.chances(cool[out]), HELD_LOW, HELD_HIGH), 2)
    return found


@dataclass(frozen=True, slots=True)
class Score:
    """One way of saying the chance, held against what happened."""

    name: str
    dates: float
    """The Brier score with every date alike."""
    pairs: float
    """... and with every pair alike."""
    log: float
    """The log loss with every date alike."""


def _by_date(values: Floats, rows: Rows) -> float:
    total = np.bincount(rows.on, values) / np.bincount(rows.on)
    return float(total.mean())


def score(name: str, chances: Floats, rows: Rows) -> Score:
    """The scores of ``chances`` over the rows."""
    y = rows.closed.astype(np.float64)
    brier = (chances - y) ** 2
    clipped = np.clip(chances, HELD_LOW, 1.0 - HELD_LOW)
    log = -(y * np.log(clipped) + (1.0 - y) * np.log(1.0 - clipped))
    return Score(name, _by_date(brier, rows), float(brier.mean()), _by_date(log, rows))


@dataclass(frozen=True, slots=True)
class Counted:
    """What the command counts."""

    fit: Fit
    rows: Rows
    scores: tuple[Score, ...]
    """The flat 1%, the record's flat share, the best flat number (picked with the answers), then
    the rule with whole storms and whole school years held out."""

    @property
    def better(self) -> bool:
        """Whether the rule, held out either way, beats every flat number with dates alike."""
        *flat, storm, year = self.scores
        return max(storm.dates, year.dates) < min(item.dates for item in flat)


def count(rows: Rows, warm: float, cold: float, flat: float) -> Counted:
    """The constants over every row, and the held-out scores beside the flat numbers'."""
    cool = np.clip((warm - rows.high) / (warm - cold), 0.0, 1.0)
    best = _by_date(rows.closed.astype(np.float64), rows)

    def same(share: float) -> Floats:
        return np.full_like(cool, share)

    return Counted(
        fit=fit(cool, rows.closed, rows.on),
        rows=rows,
        scores=(
            score("1% on every day", same(0.01), rows),
            score(f"{flat:.0%} on every day", same(round(flat, 2)), rows),
            score(f"the best flat number, {best:.0%}, picked with the answers", same(best), rows),
            score("the high, whole storms held out", held_out(rows, cool, rows.storm), rows),
            score("the high, whole school years held out", held_out(rows, cool, rows.season), rows),
        ),
    )


# --- the command --------------------------------------------------------------------------------


def lines(found: Counted, settings: DayAfterHigh, weather_sha256: str) -> list[str]:
    """What the command prints: the rows, the scores, the chances and the config's lines."""
    rows = found.rows
    counted = settings.model_copy(
        update={
            "at_warm": round(found.fit.at_warm, ROUND),
            "cooling": round(found.fit.cooling, ROUND),
        }
    )

    def said(less: float) -> str:
        return ", ".join(f"{high} F {level_less(counted, high, less):.0%}" for high in SHOWN)

    own = counted.mo_ky
    judged = [state for state in counted.full if state in {"mo", "ky"}]

    return [
        f"predict day-after-high: mo: {rows.closed.size:,} pairs, {int(rows.closed.sum()):,}"
        f" closed, {len(rows.dates)} dates, {np.unique(rows.storm).size} storms,"
        f" {np.unique(rows.season).size} school years",
        "  Brier score with dates alike / pairs alike, log loss with dates alike:",
        *(
            f"  {item.name}: {item.dates:.4f} / {item.pairs:.4f}, {item.log:.4f}"
            for item in found.scores
        ),
        f"  {'better than' if found.better else 'NOT better than'} every flat number held out",
        f"  at the record's level, in {', '.join(counted.full)}: {said(0.0)}",
        *(
            [f"  but in {', '.join(judged)} the flat number, whatever the high"]
            if own == "flat"
            else [f"  but {own} lower in {', '.join(judged)}: {said(own)}"]
            if own
            else []
        ),
        f"  {counted.lower} lower, in every other state: {said(counted.lower)}",
        "config/predict.yaml model.day_after_high:",
        f"    at_warm: {counted.at_warm}",
        f"    cooling: {counted.cooling}",
        f"    highs_sha256: {settings.highs_sha256}",
        f"    weather_sha256: {weather_sha256}",
    ]


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict day-after-high``."""
    parser = actions.add_parser(
        "day-after-high",
        help="the next day's chance by its forecast high, from Missouri's school record"
        " (model.day_after_high)",
    )
    parser.add_argument(
        "--weather",
        type=Path,
        required=True,
        help="the labels run's class history (weather.parquet)",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="fail when config/predict.yaml's model.day_after_high differs from the count",
    )
    parser.set_defaults(handler=run)


def record_pairs(weather: Path) -> list[day_after.Pair]:
    """Missouri's pairs, as ``predict day-after-level`` counts them.

    Raises:
        ValueError: the state has no open-day rule, or its day file is not one.
        StateRecordError: the committed record does not read.
    """
    from snowlight.predict import state_records  # noqa: PLC0415

    state = state_records.load().states[day_after.STATE]
    rule = state.open_days
    if rule is None:
        raise ValueError("mo: no open-day rule")
    calls = day_after.read_calls(state_records.read_derived(state, state.derived[0].name))
    complete = [int(label[:4]) for label in rule.complete_years]
    prefix = next(iter(state.ids.values()))[:2]
    return day_after.pairs(calls, day_after.history(weather, prefix), complete)


def run(
    args: argparse.Namespace, read_pairs: Callable[[Path], list[day_after.Pair]] = record_pairs
) -> int:
    """Run ``predict day-after-high``."""
    from snowlight.predict.state_records import StateRecordError  # noqa: PLC0415

    config = PredictConfig.load(args.config)
    settings = config.model.day_after_high
    flat = config.model.day_after.get(day_after.STATE)
    if settings is None or flat is None:
        sys.stderr.write("predict day-after-high: config/predict.yaml has no such block\n")
        return 1
    try:
        highs = read_highs(gzip.decompress(HIGHS_PATH.read_bytes()), settings.highs_sha256)
        rows = rows_of(read_pairs(args.weather), highs)
        digest = hashlib.sha256(args.weather.read_bytes()).hexdigest()
        found = count(rows, settings.warm, settings.cold, flat.level)
    except (OSError, ValueError, KeyError, StateRecordError) as error:
        sys.stderr.write(f"predict day-after-high: {type(error).__name__}: {error}\n")
        return 1
    for line in lines(found, settings, digest):
        sys.stdout.write(line + "\n")
    if not found.better:
        sys.stderr.write("predict day-after-high: a flat number does as well held out\n")
        return 1
    counted = (round(found.fit.at_warm, ROUND), round(found.fit.cooling, ROUND), digest)
    if args.check and counted != (settings.at_warm, settings.cooling, settings.weather_sha256):
        sys.stderr.write(
            "predict day-after-high: config/predict.yaml model.day_after_high differs from the"
            " count\n"
        )
        return 1
    return 0

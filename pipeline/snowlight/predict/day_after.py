"""The day after a winter closing in Missouri (the lead's ruling of 2026-12-14; it overrules
LR-9 for this one use; docs/predict.md, "The day after a winter closing in Missouri").

``snowlight predict day-after-level`` counts the level ``config/predict.yaml``
(``model.day_after``) serves, from Missouri's committed school record
(``data/records/mo/mo-days-ed1.csv.gz``, pinned in ``config/state-records.yaml``) joined to the
archive's alert-class history (the labels run's ``weather.parquet``, never committed: the config
pins its SHA-256). It prints the count, the held-out check and the config's lines, and with
``--check`` fails when the config's numbers differ.

**A pair** is a Missouri LEA's no-school day D (call ``C`` closed or ``H`` school at home) in a
complete school year of the record (``open_days.complete_years``), from October to May, whose
class in the history is a winter alert class (any but none and the hurricane and tropical storm
warnings' class, which Missouri's history never holds), and the LEA's next school day after it,
whose class is none, at most 4 days later (a weekend and one day off: the record holds no pair
over a longer break). The pair closed when that next day's call is ``C`` or ``H``. A next day
with no row counts as school held (the record lists only days lost or made up), so the level is
a floor.

**The next school day** is the next weekday that is not a day most Missouri districts have off:
Monday to Friday of Thanksgiving week, December 20 to January 2, Martin Luther King Jr. Day,
Presidents' Day, Good Friday and Easter Monday. The pass serves the level by the same calendar
(:func:`closed_day`), so the days it serves are the days the record counts.

**The level** is the share of pairs that closed, over every school year. **The held-out check**
learns the share on all school years but one and scores it on that one, for each year (Brier
score and log loss, the chance clipped to [0.001, 0.999] for the log), against the 1% floor the
pass served before. One pooled level: splitting it by D's class did worse held out.

With the config's ``model.day_after_high`` on, a day with no alert follows its forecast high in
every state (:mod:`snowlight.predict.after_high`, counted from these same pairs). This level is then
what the day says while its high is not read, in Missouri and in a state at its level
(``model.day_after_high.full``), and the floor of a day with an alert. That block's ``mo_ky`` can
lower Missouri's and Kentucky's days or put them back at this level (``"flat"``).

What a district of every other state takes of it, until its state has a record of its own, is the
config's ``model.day_after_lent`` (``serve.after_records``, its base ``borrowed``). ``"on"``: the
same level on the same days (the lead's ruling of 2026-12-15), and as the floor under a day with an
alert. ``"alert_days"``: that floor alone, a day with no alert keeping the chain's day after
(``none_after``) where it has no high to follow. ``"off"``: neither. docs/predict.md says which is
served.

Codes, dates and counts only: no district name. Its lines hold counts by school year only.
"""

import argparse
import hashlib
import math
import sys
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Final

from snowlight.predict.calendar import season_label, season_of
from snowlight.predict.situations import WeatherClass

NO_SCHOOL_CALLS: Final = frozenset({"C", "H"})
"""The record's calls with no school: closed, or school at home."""
FLOOR: Final = 0.01
"""The chance the pass served on such a day before (the none fallback's floor)."""
LOG_CLIP: Final = 0.001
OUT_OF_SEASON: Final = frozenset({6, 7, 8, 9})
"""June to September: no winter closing is counted."""
STATE: Final = "mo"
MAX_GAP_DAYS: Final = 4
"""A pair's next school day is at most this many days after its no-school day."""
WINTER: Final = frozenset(
    int(c) for c in WeatherClass if c not in (WeatherClass.NONE, WeatherClass.TROPICAL)
)
"""The winter alert classes: a pair's no-school day has one."""


def _nth_weekday(year: int, month: int, weekday: int, nth: int) -> date:
    first = date(year, month, 1)
    return first + timedelta(days=(weekday - first.weekday()) % 7 + 7 * (nth - 1))


def _easter(year: int) -> date:
    """Western Easter (the anonymous Gregorian rule)."""
    a, b, c = year % 19, year // 100, year % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    el = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * el) // 451
    month = (h + el - 7 * m + 114) // 31
    return date(year, month, (h + el - 7 * m + 114) % 31 + 1)


def day_off(day: date) -> bool:
    """Whether ``day`` is one most Missouri districts have off (see the module)."""
    year = day.year
    if (day.month == 12 and day.day >= 20) or (day.month == 1 and day.day <= 2):  # noqa: PLR2004
        return True
    if day in (_nth_weekday(year, 1, 0, 3), _nth_weekday(year, 2, 0, 3)):
        return True
    thanksgiving = _nth_weekday(year, 11, 3, 4)
    if thanksgiving - timedelta(days=3) <= day <= thanksgiving + timedelta(days=1):
        return True
    easter = _easter(year)
    return day in (easter - timedelta(days=2), easter + timedelta(days=1))


def next_school_day(day: date) -> date:
    """The next weekday after ``day`` that is not a day off (:func:`day_off`)."""
    found = day + timedelta(days=1)
    while found.weekday() >= 5 or day_off(found):  # noqa: PLR2004 - Saturday
        found += timedelta(days=1)
    return found


def closed_day(day: date) -> date | None:
    """The no-school day a pair ending on ``day`` starts from: the weekday before it that is not
    a day off, so ``next_school_day`` of it is ``day``. ``None`` where no pair ends on ``day``: a
    weekend day or a day off, a day more than :data:`MAX_GAP_DAYS` after that weekday, or one
    whose weekday falls from June to September."""
    if day.weekday() >= 5 or day_off(day):  # noqa: PLR2004 - Saturday
        return None
    found = day - timedelta(days=1)
    while found.weekday() >= 5 or day_off(found):  # noqa: PLR2004 - Saturday
        found -= timedelta(days=1)
    if (day - found).days > MAX_GAP_DAYS or found.month in OUT_OF_SEASON:
        return None
    return found


def days_off_before(day: date) -> tuple[date, ...]:
    """The days off between the school day before ``day`` and ``day`` (:func:`closed_day`); none
    where the two are next to each other, or where no day before it is counted."""
    school = closed_day(day)
    if school is None:
        return ()
    return tuple(school + timedelta(days=n) for n in range(1, (day - school).days))


@dataclass(frozen=True, slots=True)
class Pair:
    """A no-school day under an alert class, and whether the next school day (no alert class)
    had no school too."""

    leaid: str
    day: date
    after: date
    klass: int
    closed: bool

    @property
    def season(self) -> int:
        """The school year of the no-school day (2016 for 2016-17)."""
        return season_of(self.day)


def read_calls(data: bytes) -> dict[str, dict[date, str]]:
    """The record's calls by LEAID and day (``leaid,date,call,scope,weather``).

    Raises:
        ValueError: not the record's day file.
    """
    lines = data.decode().splitlines()
    if not lines or lines[0] != "leaid,date,call,scope,weather":
        raise ValueError("not the record's day file")
    found: dict[str, dict[date, str]] = defaultdict(dict)
    for line in lines[1:]:
        leaid, day, call, _scope, _weather = line.split(",")
        found[leaid][date.fromisoformat(day)] = call
    return dict(found)


def pairs(
    calls: Mapping[str, Mapping[date, str]],
    classes: Mapping[tuple[str, date], int],
    complete: Iterable[int],
) -> list[Pair]:
    """Every pair of the record (see the module), in LEAID and day order. ``classes``: the
    history's class of each (LEAID, day) it holds (a day it does not hold has no alert class);
    ``complete``: the school years the record holds whole."""
    years = frozenset(complete)
    found: list[Pair] = []
    for leaid in sorted(calls):
        days = calls[leaid]
        for day in sorted(days):
            if days[day] not in NO_SCHOOL_CALLS or season_of(day) not in years:
                continue
            if day.month in OUT_OF_SEASON:
                continue
            klass = classes.get((leaid, day), 0)
            after = next_school_day(day)
            if klass not in WINTER or classes.get((leaid, after), 0) != 0:
                continue
            if (after - day).days > MAX_GAP_DAYS:
                continue
            found.append(Pair(leaid, day, after, klass, days.get(after) in NO_SCHOOL_CALLS))
    return found


def brier(chances: Sequence[float], closed: Sequence[bool]) -> float:
    """The mean squared error of ``chances`` against what happened."""
    return sum((p - y) ** 2 for p, y in zip(chances, closed, strict=True)) / len(closed)


def log_loss(chances: Sequence[float], closed: Sequence[bool]) -> float:
    """The mean negative log of the chance given to what happened (clipped)."""
    total = 0.0
    for p, y in zip(chances, closed, strict=True):
        q = min(max(p, LOG_CLIP), 1 - LOG_CLIP)
        total -= math.log(q) if y else math.log(1 - q)
    return total / len(closed)


@dataclass(frozen=True, slots=True)
class Fold:
    """One school year held out: its pairs, the level learned without it, and the scores."""

    season: int
    days: int
    closed: int
    learned: float
    brier_floor: float
    brier_learned: float
    log_floor: float
    log_learned: float


@dataclass(frozen=True, slots=True)
class Check:
    """The level over every pair, and the held-out check by school year and pooled."""

    closed: int
    days: int
    folds: tuple[Fold, ...]
    brier_floor: float
    brier_learned: float
    log_floor: float
    log_learned: float

    @property
    def level(self) -> float:
        """The pooled share."""
        return self.closed / self.days

    @property
    def better(self) -> bool:
        """Whether the learned level beats the floor held out, on Brier and log loss pooled."""
        return self.brier_learned < self.brier_floor and self.log_learned < self.log_floor


def check(found: Sequence[Pair]) -> Check:
    """The level and its leave-one-school-year-out check.

    Raises:
        ValueError: no pairs, or a school year whose others hold none.
    """
    if not found:
        raise ValueError("no pairs")
    by_season: dict[int, list[Pair]] = defaultdict(list)
    for pair in found:
        by_season[pair.season].append(pair)
    folds: list[Fold] = []
    every: list[bool] = []
    floor: list[float] = []
    learned: list[float] = []
    for season in sorted(by_season):
        test = by_season[season]
        train = [pair for pair in found if pair.season != season]
        if not train:
            raise ValueError("one school year alone cannot be held out")
        level = sum(pair.closed for pair in train) / len(train)
        closed = [pair.closed for pair in test]
        floors, levels = [FLOOR] * len(test), [level] * len(test)
        folds.append(
            Fold(
                season,
                len(test),
                sum(closed),
                level,
                brier(floors, closed),
                brier(levels, closed),
                log_loss(floors, closed),
                log_loss(levels, closed),
            )
        )
        every += closed
        floor += floors
        learned += levels
    return Check(
        closed=sum(every),
        days=len(every),
        folds=tuple(folds),
        brier_floor=brier(floor, every),
        brier_learned=brier(learned, every),
        log_floor=log_loss(floor, every),
        log_learned=log_loss(learned, every),
    )


def lines(found: Check, weather_sha256: str) -> list[str]:
    """What the step prints: the held-out table, the pooled scores and the config's lines."""
    said = [
        "predict day-after-level: mo: school year, days, closed, level learned without it,"
        " Brier 1% / learned, log loss 1% / learned",
    ]
    for fold in found.folds:
        worse = "" if fold.brier_learned < fold.brier_floor else " (worse than 1%)"
        said.append(
            f"  {season_label(fold.season)}: {fold.days} days, {fold.closed} closed,"
            f" learned {fold.learned:.4f}; Brier {fold.brier_floor:.4f} / {fold.brier_learned:.4f};"
            f" log loss {fold.log_floor:.4f} / {fold.log_learned:.4f}{worse}"
        )
    said += [
        f"  pooled: {found.days} days, {found.closed} closed; Brier {found.brier_floor:.4f} /"
        f" {found.brier_learned:.4f}; log loss {found.log_floor:.4f} / {found.log_learned:.4f};"
        f" {'better than' if found.better else 'NOT better than'} 1% on both",
        f"predict day-after-level: mo: level {found.level:.4f} ({found.closed} of {found.days})",
        "config/predict.yaml model.day_after:",
        "  mo:",
        f"    closed: {found.closed}",
        f"    days: {found.days}",
        f"    weather_sha256: {weather_sha256}",
    ]
    return said


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict day-after-level``."""
    parser = actions.add_parser(
        "day-after-level",
        help="Missouri's day-after level from its school record (model.day_after)",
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
        help="fail when config/predict.yaml's model.day_after differs from the count",
    )
    parser.set_defaults(handler=run)


def history(path: Path, prefix: str) -> dict[tuple[str, date], int]:
    """The class history's classes of the LEAIDs that start with ``prefix``."""
    import polars as pl  # noqa: PLC0415

    frame = pl.read_parquet(path).filter(pl.col("district").str.starts_with(prefix))
    found: dict[tuple[str, date], int] = {}
    for leaid, day, klass in frame.select("district", "day", "weather").iter_rows():
        found[str(leaid), day if isinstance(day, date) else date.fromisoformat(str(day))] = int(
            klass
        )
    return found


def run(args: argparse.Namespace) -> int:
    """Run ``predict day-after-level``."""
    from snowlight.predict import state_records  # noqa: PLC0415
    from snowlight.predict.config import PredictConfig  # noqa: PLC0415

    config = PredictConfig.load(args.config)
    try:
        state = state_records.load().states[STATE]
        rule = state.open_days
        if rule is None:
            raise ValueError("mo: no open-day rule")
        calls = read_calls(state_records.read_derived(state, state.derived[0].name))
        complete = [int(label[:4]) for label in rule.complete_years]
        prefix = next(iter(state.ids.values()))[:2]
        digest = hashlib.sha256(args.weather.read_bytes()).hexdigest()
        found = check(pairs(calls, history(args.weather, prefix), complete))
    except (OSError, ValueError, KeyError, state_records.StateRecordError) as error:
        sys.stderr.write(f"predict day-after-level: {type(error).__name__}: {error}\n")
        return 1
    for line in lines(found, digest):
        sys.stdout.write(line + "\n")
    if not found.better:
        sys.stderr.write("predict day-after-level: the level is not better than 1% held out\n")
        return 1
    if args.check:
        pinned = config.model.day_after.get(STATE)
        counted = (found.closed, found.days, digest)
        if pinned is None or (pinned.closed, pinned.days, pinned.weather_sha256) != counted:
            sys.stderr.write(
                "predict day-after-level: config/predict.yaml model.day_after.mo differs from"
                " the count\n"
            )
            return 1
    return 0

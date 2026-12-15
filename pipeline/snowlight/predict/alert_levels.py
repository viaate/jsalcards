"""Missouri's own levels for its winter alert days (the lead's ruling of 2026-12-15; it
overrules LR-9 and the region delta's clip for Missouri only; docs/predict.md, "Missouri's
alert days from its own record").

``snowlight predict alert-levels`` counts the levels ``config/predict.yaml``
(``model.alert_levels``) serves, from Missouri's committed school record
(``data/records/mo/mo-days-ed1.csv.gz``, pinned in ``config/state-records.yaml``) joined to the
archive's alert-class history (the labels run's ``weather.parquet``, never committed: the config
pins its SHA-256, the same file as ``model.day_after``'s). It prints the counts, the held-out
check by school year and the config's lines, and with ``--check`` fails when the config's
numbers differ.

**A day** is a Missouri LEA's school day in a complete school year of the record
(``open_days.complete_years``), October to May, a weekday that is not one of the record's days
off (:func:`snowlight.predict.day_after.day_off`), whose class in the history is an alert
class. It had no school when the record calls it ``C`` (closed) or ``H`` (school at home); a
day with no row counts as school held, so each level is a floor. It is a **later day** when the
LEA had no school on the record's school day before it (:func:`snowlight.predict.day_after.
closed_day`: a weekend and one day off back at most), else a **first day**.

**The levels.** For each served class, the share of its first days that had no school, and the
share of its later days: advisory (winter weather, freezing rain and lake effect snow
advisories), snow warning (winter storm warnings) and cold (extreme cold and wind chill
warnings). Ice storm and blizzard warning days are counted and printed, never served: held out
by the ruling, as not clearly better than the class level in most school years.

**The held-out check.** For each class and school year, the levels are learned on the other
years and scored on that one (Brier score and log loss, the chance clipped to [0.001, 0.999]
for the log), in two forms: one level for all the class's days, and first and later days
apart. Both are scored against the level A serves a typical district of the class with no live
label (the registered prior target: ``live_score.prior``). The step fails when, for a served
class, first and later days apart is not better than one level on the pooled Brier score, or
not better than the class level on the pooled Brier score and log loss.

Codes, dates and counts only: no district name. Its lines hold counts by class and school year.
"""

import argparse
import hashlib
import sys
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final

from snowlight.predict import day_after
from snowlight.predict.calendar import season_label, season_of
from snowlight.predict.situations import WeatherClass

STATE: Final = "mo"
SERVED: Final = (WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING, WeatherClass.COLD)
"""The classes a Missouri district takes the record's levels on."""
SHOWN: Final = (WeatherClass.ICE, WeatherClass.BLIZZARD)
"""The classes the step counts and prints, never served (held out by the ruling)."""
FORMS: Final = ("one level", "first and later apart")


@dataclass(frozen=True, slots=True)
class Day:
    """An LEA's school day with an alert class, whether it had no school, and whether the
    record's school day before it had none (a later day)."""

    leaid: str
    day: date
    klass: int
    closed: bool
    later: bool

    @property
    def season(self) -> int:
        """The school year (2016 for 2016-17)."""
        return season_of(self.day)


def record_day(day: date) -> bool:
    """Whether the record counts ``day``: a weekday that is not one of its days off, October
    to May."""
    return (
        day.weekday() < 5  # noqa: PLR2004 - Saturday
        and day.month not in day_after.OUT_OF_SEASON
        and not day_after.day_off(day)
    )


def alert_days(
    calls: Mapping[str, Mapping[date, str]],
    classes: Mapping[tuple[str, date], int],
    complete: Iterable[int],
) -> list[Day]:
    """Every alert day of the record (see the module), in LEAID and day order. ``classes``: the
    history's class of each (LEAID, day) it holds; ``complete``: the school years the record
    holds whole."""
    years = frozenset(complete)
    found: list[Day] = []
    for (leaid, day), klass in sorted(classes.items()):
        if klass == int(WeatherClass.NONE) or leaid not in calls:
            continue
        if season_of(day) not in years or not record_day(day):
            continue
        mine = calls[leaid]
        before = day_after.closed_day(day)
        later = before is not None and mine.get(before) in day_after.NO_SCHOOL_CALLS
        found.append(Day(leaid, day, klass, mine.get(day) in day_after.NO_SCHOOL_CALLS, later))
    return found


@dataclass(frozen=True, slots=True)
class Count:
    """Days and those with no school."""

    closed: int
    days: int

    @property
    def level(self) -> float:
        """The share with no school."""
        return self.closed / self.days


def count(found: Sequence[Day]) -> Count:
    """The days' count."""
    return Count(sum(item.closed for item in found), len(found))


@dataclass(frozen=True, slots=True)
class Fold:
    """One school year of a class held out: its days, and each form's and the class level's
    scores on them."""

    season: int
    days: int
    closed: int
    brier: tuple[float, float, float]
    """The class level's, one level's, first and later apart's."""
    log: tuple[float, float, float]


@dataclass(frozen=True, slots=True)
class ClassCheck:
    """A class's counts and its held-out check."""

    klass: int
    first: Count
    later: Count
    target: float
    """The class level A serves a typical district (the registered prior target)."""
    folds: tuple[Fold, ...]
    brier: tuple[float, float, float]
    log: tuple[float, float, float]

    @property
    def better(self) -> bool:
        """Whether first and later apart beats one level on the pooled Brier score, and the
        class level on the pooled Brier score and log loss."""
        return self.brier[2] < self.brier[1] and all(
            scores[2] < scores[0] for scores in (self.brier, self.log)
        )


def _split(found: Sequence[Day]) -> tuple[list[Day], list[Day]]:
    return [d for d in found if not d.later], [d for d in found if d.later]


def check_class(klass: int, found: Sequence[Day], target: float) -> ClassCheck:
    """A class's levels and their leave-one-school-year-out check.

    Raises:
        ValueError: no day of the class, or a school year whose others hold none.
    """
    if not found:
        raise ValueError(f"no day of class {klass}")
    by_season: dict[int, list[Day]] = defaultdict(list)
    for item in found:
        by_season[item.season].append(item)
    folds: list[Fold] = []
    every: list[bool] = []
    chances: tuple[list[float], list[float], list[float]] = ([], [], [])
    for season in sorted(by_season):
        test = by_season[season]
        train = [item for item in found if item.season != season]
        if not train:
            raise ValueError("one school year alone cannot be held out")
        one = count(train).level
        first, later = _split(train)
        apart = (
            count(first).level if first else one,
            count(later).level if later else one,
        )
        closed = [item.closed for item in test]
        made = (
            [target] * len(test),
            [one] * len(test),
            [apart[item.later] for item in test],
        )
        folds.append(
            Fold(
                season,
                len(test),
                sum(closed),
                tuple(day_after.brier(m, closed) for m in made),  # type: ignore[arg-type]
                tuple(day_after.log_loss(m, closed) for m in made),  # type: ignore[arg-type]
            )
        )
        every += closed
        for into, m in zip(chances, made, strict=True):
            into.extend(m)
    first, later = _split(found)
    return ClassCheck(
        klass=klass,
        first=count(first),
        later=count(later),
        target=target,
        folds=tuple(folds),
        brier=tuple(day_after.brier(m, every) for m in chances),  # type: ignore[arg-type]
        log=tuple(day_after.log_loss(m, every) for m in chances),  # type: ignore[arg-type]
    )


def lines(checks: Sequence[ClassCheck], weather_sha256: str) -> list[str]:
    """What the step prints: each class's held-out table, the pooled scores and the config's
    lines."""
    said = [
        "predict alert-levels: mo: class, school year, days, closed; Brier and log loss of the"
        " class level / one level / first and later apart, learned without the year",
    ]
    for found in checks:
        name = WeatherClass(found.klass).label
        held = "" if found.klass in {int(c) for c in SERVED} else " (held out, not served)"
        said.append(
            f"  {name}{held}: first days {found.first.closed} of {found.first.days},"
            f" later days {found.later.closed} of {found.later.days}; class level"
            f" {found.target:.2f}"
        )
        for fold in found.folds:
            said.append(
                f"    {season_label(fold.season)}: {fold.days} days, {fold.closed} closed;"
                f" Brier {' / '.join(f'{v:.4f}' for v in fold.brier)};"
                f" log loss {' / '.join(f'{v:.4f}' for v in fold.log)}"
            )
        said.append(
            f"    pooled: Brier {' / '.join(f'{v:.4f}' for v in found.brier)};"
            f" log loss {' / '.join(f'{v:.4f}' for v in found.log)};"
            f" first and later apart {'better' if found.better else 'NOT better'}"
        )
    said += ["config/predict.yaml model.alert_levels:", "  mo:"]
    for found in checks:
        if found.klass not in {int(c) for c in SERVED}:
            continue
        said += [
            f"    {WeatherClass(found.klass).label}:",
            f"      first: {{closed: {found.first.closed}, days: {found.first.days}}}",
            f"      later: {{closed: {found.later.closed}, days: {found.later.days}}}",
        ]
    said.append(f"    weather_sha256: {weather_sha256}")
    return said


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict alert-levels``."""
    parser = actions.add_parser(
        "alert-levels",
        help="Missouri's alert-day levels from its school record (model.alert_levels)",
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
        help="fail when config/predict.yaml's model.alert_levels differs from the count",
    )
    parser.set_defaults(handler=run)


def run(args: argparse.Namespace) -> int:
    """Run ``predict alert-levels``."""
    from snowlight.predict import state_records  # noqa: PLC0415
    from snowlight.predict.anchor import AnchorSettings  # noqa: PLC0415
    from snowlight.predict.config import PredictConfig  # noqa: PLC0415

    config = PredictConfig.load(args.config)
    try:
        settings = AnchorSettings.of(config)
        state = state_records.load().states[STATE]
        rule = state.open_days
        if rule is None:
            raise ValueError("mo: no open-day rule")
        calls = day_after.read_calls(state_records.read_derived(state, state.derived[0].name))
        complete = [int(label[:4]) for label in rule.complete_years]
        prefix = next(iter(state.ids.values()))[:2]
        digest = hashlib.sha256(args.weather.read_bytes()).hexdigest()
        found = alert_days(calls, day_after.history(args.weather, prefix), complete)
        # A held-out class with no day is not printed; a served one with none is an error.
        checks = [
            check_class(
                int(klass),
                [item for item in found if item.klass == int(klass)],
                settings.priors[settings.class_of[klass.label]].target,
            )
            for klass in (*SERVED, *SHOWN)
            if klass in SERVED or any(item.klass == int(klass) for item in found)
        ]
    except (OSError, ValueError, KeyError, state_records.StateRecordError) as error:
        sys.stderr.write(f"predict alert-levels: {type(error).__name__}: {error}\n")
        return 1
    for line in lines(checks, digest):
        sys.stdout.write(line + "\n")
    served = [found for found in checks if found.klass in {int(c) for c in SERVED}]
    if not all(found.better for found in served):
        sys.stderr.write("predict alert-levels: a served class's levels are not better held out\n")
        return 1
    if args.check:
        pinned = config.model.alert_levels.get(STATE)
        counted = {
            WeatherClass(found.klass).label: (
                (found.first.closed, found.first.days),
                (found.later.closed, found.later.days),
            )
            for found in served
        }
        if (
            pinned is None
            or pinned.weather_sha256 != digest
            or {
                name: ((c.first.closed, c.first.days), (c.later.closed, c.later.days))
                for name, c in pinned.classes().items()
            }
            != counted
        ):
            sys.stderr.write(
                "predict alert-levels: config/predict.yaml model.alert_levels.mo differs from"
                " the count\n"
            )
            return 1
    return 0

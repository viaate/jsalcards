"""A state's own level of its alert days, from its own records (docs/predict.md, "A state's own
level"): the second switch of ``own_part:`` (``state_level``), by state, class and kind of day,
off everywhere as committed.

A storm class's level is one number for the nation. A state's own records may say that its schools
close far more or far less often than that: with the switch on, the districts of the state start
such a day from the state's own share instead, as Missouri's do from its record
(``model.alert_levels``, whose numbers stay what they are). Advisory days and storm, ice storm,
blizzard and lake effect warning days are apart, and so are first days and later days (right after a
day without school). A day whose switch is off is served as if the state had no level at all.

The counts are in ``data/records/own/own-levels-ed<edition>.csv``, pinned by the SHA-256 of its
bytes (``own_part.levels_sha256``): one line per state, class and kind of day, whole states only, no
date and no district. Two steps lead from a share to a level (:func:`level_of`): the days without
school that the records are known to miss are added, by at most a fifth; and the share counts in
full only with many storms, the class level holding the rest. With fewer than five storms the class
level stays; later days with fewer than five take the share of all days.

It is never called proven: the states' shares were looked at before the rule was written. A kind of
day is switched on only where its walk-forward check (each winter from the winters before it) says
that it is better than the class level.
"""

import csv
import hashlib
import io
import math
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Final, Literal, cast

from snowlight.predict.config import OWN_LEVEL_STATES, LevelClass, LevelDay, OwnPartSettings
from snowlight.predict.own_part import FOLDER

type DayKind = Literal["all", "first", "later"]

COLUMNS: Final = ("state", "class", "day", "closed", "days", "storms", "missing")
CLASSES: Final[tuple[LevelClass, ...]] = ("advisory", "warning")
DAY_KINDS: Final[tuple[DayKind, ...]] = ("all", "first", "later")
OFF: Final = "STATE LEVEL OFF"
"""How the log line begins of a pass that should have served a state's level and did not."""

LEAST_STORMS: Final = 5
"""Below it, the records say nothing of such a day."""
GROWTH: Final = 4.0
"""A share of ``N`` storms counts ``N / (N + 4)``, in log odds from the class level."""
MOST_UP: Final = 1.2
"""The most that what the records miss may add to a share."""
_COUNT: Final = re.compile(r"\d{1,6}")
_SHARE: Final = re.compile(r"0\.\d{2}")
_MOST_MISSING: Final = 0.5


class StateLevelError(ValueError):
    """The file is not one that may be used, or a state's level fails a check."""


@dataclass(frozen=True, slots=True)
class Counted:
    """A kind of day of one class in a state's records."""

    closed: int
    days: int
    storms: int


@dataclass(frozen=True, slots=True)
class StateCounts:
    """One state's lines of the file."""

    state: str
    missing: float
    """The share of its days without school that its records are known to miss."""
    counts: Mapping[tuple[LevelClass, DayKind], Counted]


@dataclass(frozen=True, slots=True)
class Level:
    """The level of a class's first or later days in a state, and the days it is counted over."""

    level: float
    days: int


def path_of(edition: int, root: Path = FOLDER) -> Path:
    """Where an edition of the file is."""
    return root / f"own-levels-ed{edition}.csv"


def _line(cells: list[str]) -> tuple[str, LevelClass, DayKind, Counted, float]:
    if len(cells) != len(COLUMNS):
        raise StateLevelError(f"a line of {len(cells)} values")
    state, klass, day = cells[:3]
    if state not in OWN_LEVEL_STATES:
        raise StateLevelError(f"no level is served for {state!r}")
    if klass not in CLASSES or day not in DAY_KINDS:
        raise StateLevelError("a class or a kind of day it does not have")
    if any(_COUNT.fullmatch(cell) is None for cell in cells[3:6]) or not _SHARE.fullmatch(cells[6]):
        raise StateLevelError("a number that is not one")
    closed, days, storms = (int(cell) for cell in cells[3:6])
    missing = float(cells[6])
    if closed > days or storms > days or missing > _MOST_MISSING:
        raise StateLevelError("a count out of its range")
    return state, klass, day, Counted(closed, days, storms), missing


def read(data: bytes, sha256: str) -> dict[str, StateCounts]:
    """The file from its bytes, by state.

    Raises:
        StateLevelError: other bytes than the pinned ones, or not what the form says: one bad line
            and nothing of it is used.
    """
    found = hashlib.sha256(data).hexdigest()
    if found != sha256:
        raise StateLevelError(f"its SHA-256 is {found[:12]}, not the pinned {sha256[:12]}")
    try:
        lines = list(csv.reader(io.StringIO(data.decode("utf-8"), newline=""), strict=True))
    except (UnicodeDecodeError, csv.Error) as error:
        raise StateLevelError("it does not read") from error
    if not lines or tuple(lines[0]) != COLUMNS:
        raise StateLevelError("its header is another one")
    counts: dict[str, dict[tuple[LevelClass, DayKind], Counted]] = {}
    missing: dict[str, float] = {}
    for cells in lines[1:]:
        state, klass, day, counted, share = _line(cells)
        mine = counts.setdefault(state, {})
        if (klass, day) in mine or missing.setdefault(state, share) != share:
            raise StateLevelError(f"{state}: a line twice, or two shares missed")
        mine[klass, day] = counted
    for state, mine in counts.items():
        for klass in CLASSES:
            if any((klass, day) not in mine for day in DAY_KINDS):
                raise StateLevelError(f"{state}: not every kind of day")
            both = [mine[klass, day] for day in ("first", "later")]
            whole = mine[klass, "all"]
            if (whole.closed, whole.days) != (
                sum(one.closed for one in both),
                sum(one.days for one in both),
            ):
                raise StateLevelError(f"{state}: its first and later days are not all its days")
    return {state: StateCounts(state, missing[state], mine) for state, mine in counts.items()}


def load(
    settings: OwnPartSettings, warn: Callable[[str], None], root: Path = FOLDER
) -> dict[str, StateCounts]:
    """The counts of the states that are switched on for any day; none where no state is. A file
    that can't be used is said in one loud line, and every state keeps the class levels. It never
    raises."""
    if not settings.state_level or settings.levels_sha256 is None:
        return {}
    path = path_of(settings.edition, root)
    try:
        found = read(path.read_bytes(), settings.levels_sha256)
        left_out = sorted(set(settings.state_level) - set(found))
        if left_out:
            raise StateLevelError(f"no line for {', '.join(left_out)}")
    except (OSError, StateLevelError) as error:
        said = type(error).__name__ if isinstance(error, OSError) else str(error)
        warn(f"{OFF}: {path.name} can't be used ({said}); every state keeps the class levels")
        return {}
    return {state: found[state] for state in sorted(settings.state_level)}


def _sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def _logit(p: float) -> float:
    return math.log(p / (1.0 - p))


def level_of(counted: Counted, missing: float, klass: float) -> float:
    """The level of days counted over ``counted.storms`` storms, where the class level is
    ``klass``: the share with what the records miss (never less than the share, at most
    :data:`MOST_UP` times it), as far from the class level as its storms carry it."""
    if not counted.days:
        return klass
    share = counted.closed / counted.days
    share = min(share / (1.0 - missing), MOST_UP * share)
    # No level is a certainty: half a day either way where every day was one or the other.
    share = min(max(share, 0.5 / counted.days), 1.0 - 0.5 / counted.days)
    weight = counted.storms / (counted.storms + GROWTH)
    start = _logit(klass)
    return _sigmoid(start + weight * (_logit(share) - start))


def level_on(found: StateCounts, klass: LevelClass, day: LevelDay, level: float) -> Level | None:
    """The state's level of the class's first or later days, where ``level`` is the class's;
    ``None``: too few storms, so the class level stays. Later days with too few of their own take
    the share of all days."""
    mine = found.counts[klass, day]
    counted = mine if mine.storms >= LEAST_STORMS else found.counts[klass, "all"]
    if counted.storms < LEAST_STORMS or (day == "first" and counted is not mine):
        return None
    return Level(level_of(counted, found.missing, level), mine.days)


def postal(state: str) -> Literal["IL", "ND", "OH", "RI", "SC"]:
    """The state's postal code as the predictions file writes it."""
    if state not in OWN_LEVEL_STATES:
        raise StateLevelError(f"no level is served for {state!r}")
    return cast('Literal["IL", "ND", "OH", "RI", "SC"]', state.upper())

"""How easily a district closes beside the districts around it, in the same storms: the five
tiers of the page's "How cooked are you" (docs/predict.md, "How easily a school closes").

Everything is counted inside the same storms, so more snow never reads as an easier school:

* **Around here** (:func:`compare`): the regular districts (never a charter, never a private
  school) of the same state within 25 miles, middle of a district's schools to middle; fewer than
  8 there: within 35 miles, then 50. Fixed per district, not per storm.
* **Days**: school days with a snow or ice alert out by 9 PM the evening before (a day of extreme
  cold alone is no storm) and a known outcome, on which at least 5 of those districts had the same
  kind of alert and a known outcome. Closed and school at home are both "no school"; a late start
  or a short day is a day with school.
* **A storm**: a district's days on school days in a row. Sureness counts storms, the sentence
  counts days.
* **A toss-up day**: 20% to 80% of the districts around it had no school. Where all close or none
  does, nobody shows a habit.
* **The own part** (:class:`OwnPart`): one number a district, on the log-odds scale, how much more
  readily it has no school than the districts around it, with its spread. It comes from outside
  this module (:mod:`snowlight.predict.habit_own`), so the tier and the chance can read one number.

A tier needs 6 storms, 2 of them with a toss-up day (:func:`tag`). 3 says the gap in days is under
a small step; 2 and 4 that it is a small step or more and 80% sure; 1 and 5 that it is a big step,
95% sure and at the end of the districts around it. **Anything else is no tier**: a gap that luck
could explain is never called "like the rest". A closing nobody filed looks exactly like a strict
school, so 1 and 2 pass :attr:`Tag.strict` first (the filing guard), and no charter gets one.

A tier that is on the page moves one step at a time and only after new storms (:func:`settle`).

**No row, ever**, of West Virginia or New Mexico (:data:`SEALED`): neither their districts nor the
private schools there, until the lead lifts it.

Ids, days, counts and tiers only. The counts of real districts go to the live host and never into
the repository; the own part, its spread and the sureness go nowhere.
"""

import math
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from typing import Final

import numpy as np
import numpy.typing as npt

from snowlight.predict.calendar import previous_school_day, season_of
from snowlight.schemas.habits import SEALED_FIPS, borne_out

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]
type Bools = npt.NDArray[np.bool_]

RULE_VERSION: Final = 1
"""The rule's version: part of every stamp, so a changed rule is a new stamp."""

STORM_KINDS: Final = frozenset({"advisory", "warning"})
NO_SCHOOL: Final = frozenset({"closed", "remote"})
AT_HOME: Final = "remote"
KNOWN: Final = NO_SCHOOL | {"short", "open", "makeup", "delayed"}
"""The outcomes that say whether there was school; any other day is left out."""
SEALED: Final = frozenset({"WV", "NM"})
"""The states with no row, by postal code (a district's by its id: ``SEALED_FIPS``)."""

MILES: Final = (25.0, 35.0, 50.0)
ENOUGH_AROUND: Final = 8
"""The fewest districts within a radius for it to be the district's."""
ENOUGH_THAT_DAY: Final = 5
"""The fewest of them to compare a day with, and with an own part to be at an end among."""
TOSS_UP: Final = (0.2, 0.8)
STORMS: Final = 6
TOSS_UP_STORMS: Final = 2
SMALL: Final = (1.0, 0.15)
"""A small step: this many days, or this share of the toss-up days where that is more."""
BIG: Final = (2.0, 0.3)
SURE: Final = 0.80
VERY_SURE: Final = 0.95
END: Final = 0.1
"""Tiers 1 and 5 are among this share at the low or high end of the districts around."""
STRICTEST_SHARE: Final = 2 / 3
"""Tier 1 had at most this share of the days without school of those around it."""
ODD_SHARE: Final = 0.9
ODD_AROUND: Final = 8
ODD_DAYS: Final = 2
ODD_MOST: Final = 0.1
"""The filing guard: "had school" on this many days or more, and on over this share of the days,
when ``ODD_SHARE`` of ``ODD_AROUND`` or more around it had none, is a sloppy file, not a habit."""
EARTH_MILES: Final = 3958.8
_FAR: Final = 1e9

MIDDLE: Final = 3
STRICT: Final = 2


@dataclass(frozen=True, slots=True)
class LabelRow:
    """What one district (or private school) did on one school day with an alert."""

    unit: str
    """A district's 7-digit id, or a private school's own of 8 characters."""
    day: date
    kind: str
    """The kind of alert (:data:`snowlight.predict.open_days.Kind`)."""
    outcome: str
    """:data:`snowlight.predict.open_days.Outcome`, or ``delayed``."""


@dataclass(frozen=True, slots=True)
class Place:
    """Where a district or private school is, and what it is."""

    lon: float
    lat: float
    charter: bool = False
    """Every school of the district is a charter school."""
    private: bool = False
    state: str | None = None
    """A private school's state by the directory (its id does not say it); not known: no row."""

    @property
    def yardstick(self) -> bool:
        """Whether others are compared with it: a regular district."""
        return not self.charter and not self.private


def sealed(unit: str, place: Place) -> bool:
    """Whether the unit may have no row at all (:data:`SEALED`)."""
    if place.private:
        return place.state is None or place.state in SEALED
    return unit[:2] in SEALED_FIPS


@dataclass(frozen=True, slots=True)
class Compared:
    """One state's days, each beside the districts around it. ``unit`` to ``storm`` are one
    value a day, sorted by unit and day; ``miles`` and ``radius`` are by unit."""

    units: tuple[str, ...]
    places: tuple[Place, ...]
    miles: Floats
    """From each unit (row) to each regular district (column); any other column is far."""
    radius: Floats
    unit: Ints
    none: Bools
    """It had no school."""
    home: Bools
    around: Ints
    """How many districts around it had the same kind of day."""
    around_none: Ints
    """... and no school."""
    season: Ints
    storm: Ints

    @property
    def share(self) -> Floats:
        """The share of the districts around it that had no school."""
        return self.around_none / self.around

    @property
    def tilt(self) -> Floats:
        """The same share as log odds, half a district added to each side."""
        return np.log((self.around_none + 0.5) / (self.around - self.around_none + 0.5))

    @property
    def toss_up(self) -> Bools:
        share = self.share
        return (share >= TOSS_UP[0]) & (share <= TOSS_UP[1])

    def by_unit(self, values: npt.NDArray[np.generic]) -> Floats:
        """The sum of a value a day over each unit's days."""
        return np.bincount(self.unit, values.astype(np.float64), len(self.units))

    def storms(self, days: Bools) -> Ints:
        """How many storms each unit has with one of ``days`` in them."""
        _storm, first = np.unique(self.storm[days], return_index=True)
        return np.bincount(self.unit[days][first], minlength=len(self.units)).astype(np.int64)


@dataclass(frozen=True, slots=True)
class OwnPart:
    """How much more readily each unit has no school than the districts around it in the same
    storm (log odds), by id. The one number both the tier and the chance read."""

    theta: Mapping[str, float]
    spread: Mapping[str, float]
    above: Mapping[str, float]
    """How sure it is that ``theta`` is over 0."""

    @classmethod
    def normal(cls, theta: Mapping[str, float], spread: Mapping[str, float]) -> "OwnPart":
        """An own part that gives a middle and a spread alone (a normal curve)."""
        above = {
            unit: 0.5 * (1.0 + math.erf(middle / (spread[unit] * math.sqrt(2.0))))
            for unit, middle in theta.items()
        }
        return cls(theta, spread, above)


@dataclass(frozen=True, slots=True)
class Tag:
    """What is known of one unit."""

    unit: str
    tier: int
    """1 closes least easily, 3 like the rest, 5 most easily; 0: not known, so no row."""
    days: int
    none: int
    """Of the days, those it had no school."""
    home: int
    """... those taught at home among them."""
    near: int
    """The days the districts around it had no school, on average, on the same days, rounded."""
    storms: int
    winters: int
    charter: bool = False
    private: bool = False
    strict: bool = True
    """Whether it may be called strict at all: the filing guard, and never a charter."""

    def fits(self, tier: int) -> bool:
        """Whether its own counts bear a tier out (:func:`~snowlight.schemas.habits.borne_out`)."""
        if tier < MIDDLE and not self.strict:
            return False
        return borne_out(tier, self.days, self.none, self.near)


def _miles(points: Floats) -> Floats:
    """Miles between every two points (longitude and latitude in degrees)."""
    lon, lat = np.radians(points[:, 0]), np.radians(points[:, 1])
    x = (lon[:, None] - lon[None, :]) * np.cos((lat[:, None] + lat[None, :]) / 2)
    y = lat[:, None] - lat[None, :]
    miles: Floats = EARTH_MILES * np.hypot(x, y)
    return miles


def _storms(unit: Sequence[int], days: Sequence[date]) -> list[int]:
    """Each day's storm: a unit's days on school days in a row are one."""
    found: list[int] = []
    storm = 0
    for i, day in enumerate(days):
        if not (i and unit[i] == unit[i - 1] and previous_school_day(day) <= days[i - 1]):
            storm += 1
        found.append(storm)
    return found


def compare(rows: Iterable[LabelRow], places: Mapping[str, Place]) -> Compared:
    """One state's label rows, each beside the districts around it (see the module). A unit
    with no place, or one that may have no row (:func:`sealed`), is left out first, so no
    other is compared with it either."""
    known = sorted(
        (
            row
            for row in rows
            if row.kind in STORM_KINDS
            and row.outcome in KNOWN
            and row.unit in places
            and not sealed(row.unit, places[row.unit])
        ),
        key=lambda row: (row.unit, row.day),
    )
    units = tuple(sorted({row.unit for row in known}))
    where = tuple(places[unit] for unit in units)
    miles = _miles(np.array([(p.lon, p.lat) for p in where], dtype=np.float64).reshape(-1, 2))
    np.fill_diagonal(miles, _FAR)
    miles[:, [not p.yardstick for p in where]] = _FAR
    radius = np.full(len(units), MILES[-1])
    for step in reversed(MILES[:-1]):
        radius[(miles <= step).sum(axis=1) >= ENOUGH_AROUND] = step
    at = {unit: i for i, unit in enumerate(units)}
    unit = np.array([at[row.unit] for row in known], dtype=np.int64)
    none = np.array([row.outcome in NO_SCHOOL for row in known], dtype=np.bool_)
    same: dict[tuple[date, str], list[int]] = defaultdict(list)
    for i, row in enumerate(known):
        same[row.day, row.kind].append(i)
    around = np.zeros(len(known), dtype=np.int64)
    around_none = np.zeros(len(known), dtype=np.int64)
    for group in same.values():
        index = np.array(group)
        there = unit[index]
        near = miles[np.ix_(there, there)] <= radius[there][:, None]
        around[index] = near.sum(axis=1)
        around_none[index] = near @ none[index].astype(np.int64)
    kept = np.flatnonzero(around >= ENOUGH_THAT_DAY)
    days = [known[i].day for i in kept.tolist()]
    return Compared(
        units=units,
        places=where,
        miles=miles,
        radius=radius,
        unit=unit[kept],
        none=none[kept],
        home=np.array([known[i].outcome == AT_HOME for i in kept.tolist()], dtype=np.bool_),
        around=around[kept],
        around_none=around_none[kept],
        season=np.array([season_of(day) for day in days], dtype=np.int64),
        storm=np.array(_storms(unit[kept].tolist(), days), dtype=np.int64),
    )


def _half_up(value: float) -> int:
    return math.floor(value + 0.5)


def _strict(found: Compared) -> Bools:
    """The filing guard, and the charters: whether each unit may be called strict."""
    share, toss_up = found.share, found.toss_up
    crowd = (share >= ODD_SHARE) & (found.around >= ODD_AROUND)
    odd = found.by_unit(crowd & ~found.none)
    sloppy = (odd >= ODD_DAYS) & (odd > ODD_MOST * found.by_unit(crowd))
    fewer = found.by_unit(np.where(toss_up, share - found.none, 0.0))
    charter = np.array([place.charter for place in found.places], dtype=np.bool_)
    return ~sloppy & ~(fewer < 1.0) & ~charter


def _places_among(found: Compared, theta: Floats, known: Bools) -> Floats:
    """Each unit's place: the share of the known districts around it with a lower own part
    (NaN with fewer than :data:`ENOUGH_THAT_DAY` of them)."""
    near = (found.miles <= found.radius[:, None]) & known[None, :]
    count = near.sum(axis=1)
    lower = (near & (theta[None, :] < theta[:, None])).sum(axis=1)
    return np.where(count >= ENOUGH_THAT_DAY, lower / np.maximum(count, 1), np.nan)


def tags(found: Compared, own: OwnPart) -> list[Tag]:
    """Every unit's tag, sorted by id (tier 0 where nothing may be said)."""
    if not found.unit.size:
        return []
    theta = np.array([own.theta.get(unit, np.nan) for unit in found.units])
    above = np.array([own.above.get(unit, np.nan) for unit in found.units])
    every = np.ones(found.unit.size, dtype=np.bool_)
    storms = found.storms(every)
    known = (storms >= STORMS) & (found.storms(found.toss_up) >= TOSS_UP_STORMS) & ~np.isnan(theta)
    none, average = found.by_unit(found.none), found.by_unit(found.share)
    gap, toss_ups = none - average, found.by_unit(found.toss_up)
    small = np.maximum(SMALL[0], SMALL[1] * toss_ups)
    big = np.maximum(BIG[0], BIG[1] * toss_ups)
    place = _places_among(found, theta, known)
    strict = _strict(found)
    tier = np.zeros(len(found.units), dtype=np.int64)
    tier[known & (np.abs(gap) < small)] = MIDDLE
    easy = known & (above >= SURE) & (gap >= small)
    tier[easy] = 4
    tier[easy & (above >= VERY_SURE) & (gap >= big) & (place >= 1 - END)] = 5
    hard = known & (above <= 1 - SURE) & (gap <= -small)
    tier[hard] = STRICT
    hardest = hard & (above <= 1 - VERY_SURE) & (gap <= -big) & (place <= END)
    tier[hardest & (none <= STRICTEST_SHARE * average)] = 1
    tier[(tier > 0) & (tier < MIDDLE) & ~strict] = 0
    days, home = found.by_unit(every), found.by_unit(found.home)
    winters = [len(set(found.season[found.unit == i].tolist())) for i in range(len(found.units))]
    return [
        Tag(
            unit=unit,
            tier=int(tier[i]),
            days=int(days[i]),
            none=int(none[i]),
            home=int(home[i]),
            near=_half_up(float(average[i])),
            storms=int(storms[i]),
            winters=winters[i],
            charter=found.places[i].charter,
            private=found.places[i].private,
            strict=bool(strict[i]),
        )
        for i, unit in enumerate(found.units)
    ]


type Said = Mapping[str, tuple[int, int]]
"""What the page last said, by id: the tier and the storms it rested on."""


def settle(found: Tag, before: Said) -> Tag:
    """The tag as the page says it. With no new storm since ``before`` it keeps its tier; with
    one or more it moves one step toward the tier found. A tier the counts in the same row do not
    bear out (:meth:`Tag.fits`) is passed over, and a tag that is not known any more goes at
    once: neither waits for a storm."""
    last = before.get(found.unit)
    if last is None or not found.tier:
        return found
    tier, storms = last
    step = (found.tier > tier) - (found.tier < tier)
    if step and found.storms > storms:
        tier += step
    while tier != found.tier and not found.fits(tier):
        tier += step
    return replace(found, tier=tier)

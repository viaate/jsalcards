"""Where a very cold morning with no cold warning out starts (docs/predict.md, "A very cold morning
with no warning"; ``config/predict.yaml`` ``cold_morning``, one switch of its own).

The rule, from a place's three counts (:mod:`snowlight.predict.cold_places`) and the feel at 7 AM:

* **How rare such cold is there** (:meth:`Line.mornings`): the school mornings a winter forecast to
  feel this cold or colder. Up to one a winter the day starts at ``first``, a state in ``states`` at
  its own number; from ``often_from`` a winter it starts at ``common``, the chance every such day
  read before; between the two on the straight line, on the log-odds and the log of the count.
* **How cold it is** (:meth:`Line.part`): not at all from ``feels_none`` on, in full from
  ``feels_full`` down, straight between on the log-odds.
* **Never over a cold warning** (``cap``): what a first extreme cold warning day would start at on
  the same morning (:mod:`snowlight.predict.cold_start`).
* **A spell of such mornings** (:func:`after_these`): each earlier one with school held lowers the
  next, by the run rule of the warning days, each with the start it had.
* **No advisory out**: the day takes ``strength`` of the way from ``common`` to that start, on the
  log-odds. With a cold weather advisory out for the school's area it takes all of it.

It is never more than a start: the day is served from the greater of this and what it read without
(:func:`snowlight.predict.serve.forecast_file`). A cold warning day keeps its own rule, untouched.
Nothing learns these numbers: they are rulings, and only a new plan raises one. With ``cold_start``
off this is off too, as it leans on that rule's numbers."""

import functools
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime
from typing import Final, Literal

import numpy as np
import numpy.typing as npt

from snowlight.predict.cold_places import near_lines
from snowlight.predict.cold_start import logit, middle, share_nodes, sigmoid_of
from snowlight.predict.config import ColdMorningSettings, PredictConfig

type Floats = npt.NDArray[np.float64]
type Out = Literal["advisory", "over"]
"""A cold weather advisory for the day: it is out, or it was and is over."""

FEW: Final = 0.5
"""Under this many school mornings a winter the page says that it almost never gets this cold."""


def between(low: float, high: float, w: float) -> float:
    """The share ``w`` of the way from ``low`` to ``high``, straight on the log-odds."""
    if w <= 0:
        return low
    if w >= 1:
        return high
    return sigmoid_of((1 - w) * logit(low) + w * logit(high))


def on_steps(feels: float, at: Sequence[float], counts: Sequence[float]) -> float:
    """``counts`` at the falling degrees ``at``, read at ``feels``: straight between them, flat
    outside."""
    return float(np.interp(feels, at[::-1], counts[::-1]))


@dataclass(frozen=True, slots=True)
class Line:
    """The settings as the numbers they give (:func:`line_of`)."""

    settings: ColdMorningSettings
    lean: float
    run_gap: int
    """The warning days' run rule (``cold_start.lean`` and ``run_gap``)."""

    def mornings(self, feels: int, counts: Sequence[float]) -> float:
        """The school mornings a winter as cold as this one or colder, for the start: each count
        stands at the usual feel of its step (``stands``)."""
        return on_steps(feels, self.settings.stands, counts)

    def part(self, feels: int) -> float:
        """How much of the start a morning that feels like ``feels`` takes."""
        full, none = self.settings.feels_full, self.settings.feels_none
        return min(max((none - feels) / (none - full), 0.0), 1.0)

    def cold(self, feels: int | None) -> bool:
        """Whether the rule says anything of a morning that feels like ``feels``."""
        return feels is not None and feels <= self.settings.feels_none

    def start(self, feels: int, counts: Sequence[float], rare: float) -> float:
        """A first such morning's start at a place whose rare cold starts at ``rare``."""
        common = self.settings.common
        way = math.log(max(self.mornings(feels, counts), 1.0)) / math.log(self.settings.often_from)
        return max(between(common, between(rare, common, way), self.part(feels)), common)

    def served(self, start: float, *, advisory: bool, state: str | None) -> float:
        """The chance a morning takes from its ``start``: all of it with an advisory out, else
        ``strength`` of the way, and in a state put down by hand (``by_hand``, lower case) that
        share of either."""
        way = 1.0 if advisory else self.settings.strength
        return between(self.settings.common, start, way * self.settings.by_hand.get(state or "", 1))

    def often(self, feels: int, counts: Sequence[float]) -> int | None:
        """What the page says of how often it gets this cold: the school mornings a winter, each
        count read where it was counted (``counted``), 0 where that is under :data:`FEW`. Nothing
        above the warmest of those, nor below the coldest step, where nobody counted; but a place
        that almost never gets the coldest step almost never gets colder either."""
        at = self.settings.counted
        if feels > at[0]:
            return None
        found = on_steps(feels, at, counts)
        if found < FEW:
            return 0
        return None if feels < self.settings.stands[-1] else math.floor(found + 0.5)


def line_of(config: PredictConfig) -> Line | None:
    """The line; ``None`` with its switch off, no block, or ``cold_start`` off."""
    found, warned = config.cold_morning, config.cold_start
    if found is None or found.serve != "on" or warned is None or warned.serve != "on":
        return None
    return Line(found, warned.lean, warned.run_gap)


def after_these(p: float, held: Sequence[float], lean: float, floor: float) -> float:
    """A start of ``p`` after earlier cold mornings of the same spell with school held, each with
    the start it had: the run rule of the warning days (:meth:`snowlight.predict.cold_start.
    Line.in_a_run`) for mornings that are not alike. One lean of the place lasts through them."""
    if not held:
        return p
    return max(_after(round(p, 6), tuple(sorted(round(v, 6) for v in held)), lean), floor)


@functools.lru_cache(maxsize=65536)
def _after(p: float, held: tuple[float, ...], lean: float) -> float:
    def closed(at: float) -> Floats:
        return share_nodes(middle(at, lean), lean)[0]

    weights = share_nodes(0.0, lean)[1].copy()
    for v in held:
        weights *= 1.0 - closed(v)
    return float((closed(p) @ weights) / weights.sum())


def rare_starts(  # noqa: PLR0913, PLR0917 - the line, the districts, where they are and their states
    line: Line,
    ids: Sequence[str],
    states: Sequence[str | None],
    lat: Floats,
    lon: Floats,
    regular: npt.NDArray[np.bool_],
) -> Floats:
    """What each district's rare cold starts at: ``first``, or its state's own number. A state's
    number that ``fades`` runs into its neighbor's over ``near_km`` on each side of the line: half
    and half there, by how far the nearest district of the other state is."""
    settings = line.settings

    def of(state: str | None) -> float:
        return settings.states.get((state or "").lower(), settings.first)

    found = np.array([of(state) for state in states], dtype=np.float64)
    fading = {state.upper() for state in settings.fades}
    for i, (other, km) in near_lines(ids, lat, lon, regular, fading, settings.near_km).items():
        found[i] = between(of(other), of(states[i]), min(0.5 + km / (2 * settings.near_km), 1.0))
    return found


@dataclass(frozen=True, slots=True)
class Morning:
    """One district's very cold morning with no warning, as the pass knows it."""

    p: float
    """The chance it takes, unrounded, after the run and the advisory's part."""
    start: float
    """The same before the advisory's part: what the frozen record keeps."""
    feels: int
    n: float
    """The school mornings a winter that cold or colder, as the start reads them."""
    often: int | None = None
    own: bool = False
    """The number is its state's own."""
    out: Out | None = None
    seen: datetime | None = None
    """When the advisory was first seen."""
    back: int | None = None
    """How many days back the last such morning with school held was, by the district's own list,
    where that one felt about as cold or colder."""
    earlier: int = 0
    """The earlier mornings of the spell with school held that lowered it."""
    how: Literal["list", "near"] | None = None
    """How the last of them is known: the district's own list, or its neighbors'."""
    warned: bool = False
    """An extreme cold warning is out: the day keeps that rule, and this is for the record."""

    def of_a_school(self) -> "Morning":
        """The same for a private school next door: nothing shows that it was open itself."""
        return replace(self, back=None)


@dataclass(frozen=True, slots=True)
class Mornings:
    """The very cold mornings of a pass's days, by unit and the day's place among them."""

    districts: Mapping[tuple[int, int], Morning] = field(default_factory=dict)
    schools: Mapping[tuple[int, int], Morning] = field(default_factory=dict)
    """By private school, in the model's own order: the public district's next door."""
    steady: frozenset[tuple[int, int]] | None = None
    """The district-days whose feel the pass that made the last file knew, with the rule on;
    ``None``: that file was made without the rule. A day of no such one that moves onto this start
    or off it moved for another reason than its weather."""
    steady_schools: frozenset[tuple[int, int]] | None = None


NO_MORNINGS: Final = Mornings()

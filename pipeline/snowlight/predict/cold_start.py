"""Where an extreme cold warning day starts (docs/predict.md, "Where an extreme cold warning day
starts"; ``config/predict.yaml`` ``cold_start``, one switch).

The numbers here move with nothing but the settings and the live labels:

* **A first day** (:meth:`Line.first`). A district that gets up to ``rare_until`` cold warning
  school days a winter starts at what schools in three states did, one that gets ``often_from`` or
  more at what schools of the ``often`` state did (never more than the rare place's), and one
  between the two on the straight line between them, on the scale of the log-odds and of the log of
  how often it gets them. A state in ``states`` keeps its own number in its own districts.
* **A run of cold days** (:meth:`Line.in_a_run`): after cold days on which school was held, what is
  left of the districts that would have closed, ``E[p (1 - p)^k] / E[(1 - p)^k]``.
* **The day after a day with no school** (:meth:`Line.after`): the same line from the ``after``
  numbers, never under the first day's.
* **How cold the morning feels** (:meth:`Line.felt`): in full at ``feels_full`` or colder, not at
  all from ``feels_none`` on, and straight between on the log-odds, down to the class level the day
  had before (:meth:`Line.usual`). With no forecast read it is that level.

A state with its own record of its cold days (``model.alert_levels``) takes none of it, and
neither does a place whose cold days a winter are not known. The class's live labels move the whole
line together, as they moved the class level, and only a **true first day** that felt at least as
cold as ``feels_full`` teaches it (:func:`teaches`): a third cold day in a row with school held
says nothing of a first one."""

import functools
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Final, Literal

import numpy as np
import numpy.typing as npt

from snowlight.predict.config import ColdStartSettings, PredictConfig

type Floats = npt.NDArray[np.float64]
type Rests = Literal["three_states", "between", "often", "own", "winter"]
"""What a place's start rests on: the three states' records, the line between them and the often
state's, that state's records for another state's district, a state's own records for its own
districts, or a number set by hand after this winter's cold days (``by_hand``)."""
type Felt = Literal["part", "none", "unread"]
"""Why a cold day does not take its start in full: the morning is not cold enough for all of it, or
for any of it, or no forecast of it was read."""

NODES: Final = 40
SPREAD: Final = 1.5
"""The spread of the districts of one kind (``live_score.prior.tau``: a test holds them equal)."""
_STEP: Final = 0.001
_REACH: Final = 15.0


def logit(p: float) -> float:
    """The log-odds of a share."""
    return math.log(p / (1 - p))


def sigmoid_of(value: float) -> float:
    """The share of a log-odds."""
    return 1 / (1 + math.exp(-value))


def _sigmoid(value: Floats) -> Floats:
    return np.asarray(1.0 / (1.0 + np.exp(-np.clip(value, -60, 60))), dtype=np.float64)


@functools.cache
def _nodes() -> tuple[Floats, Floats]:
    z, w = np.polynomial.hermite.hermgauss(NODES)
    return np.asarray(z, dtype=np.float64), np.asarray(w / w.sum(), dtype=np.float64)


@functools.cache
def _table(spread: float) -> tuple[Floats, Floats]:
    """The middle log-odds by thousandths, and the share of districts each gives."""
    at = np.arange(-_REACH, _REACH + _STEP / 2, _STEP)
    z, w = _nodes()
    return at, _sigmoid(at[:, None] + math.sqrt(2.0) * spread * z) @ w


def share_nodes(at: float, spread: float) -> tuple[Floats, Floats]:
    """The share of each kind of district with no school where the middle one's log-odds are
    ``at``, and how many of each kind there are."""
    z, w = _nodes()
    return _sigmoid(at + math.sqrt(2.0) * spread * z), w


def share(at: float, spread: float = SPREAD) -> float:
    """The share of districts with no school where the middle one's log-odds are ``at``."""
    z, w = _nodes()
    return float(_sigmoid(at + math.sqrt(2.0) * spread * z) @ w)


def middle(p: float, spread: float = SPREAD) -> float:
    """The middle district's log-odds where the share is ``p`` (:func:`share` turned round)."""
    at, shares = _table(spread)
    return float(np.interp(p, shares, at))


@dataclass(frozen=True, slots=True)
class Line:
    """The settings as the numbers they give (:func:`line_of`)."""

    settings: ColdStartSettings
    usual_at: float
    """The class level before (``live_score.prior.cold.alpha_mean``), at the usual place."""
    beta: float
    offset: float
    usual_days: float
    """The usual place's cold days a winter (the exposure file's own)."""
    own: frozenset[str]
    """The states (lower case) whose own records serve their cold days."""

    @property
    def base(self) -> float:
        """The middle log-odds of the rare place's first day: the class's own start."""
        return middle(self.settings.rare.first)

    def moved(self, days: float) -> float:
        """How far the class level before moves for a place with ``days`` cold days a winter."""
        return -self.beta * math.log((days + self.offset) / (self.usual_days + self.offset))

    def usual(self, days: float) -> float:
        """The first cold day of a place with ``days`` of them a winter at the level before."""
        return share(self.usual_at + self.moved(days))

    def way(self, days: float) -> float:
        """How far a place lies from the rare kind (0) to the often kind (1)."""
        low, high = self.settings.rare_until, self.settings.often_from
        found = math.log((days + self.offset) / (low + self.offset)) / math.log(
            (high + self.offset) / (low + self.offset)
        )
        return min(max(found, 0.0), 1.0)

    def _between(self, days: float, state: str | None, *, after: bool) -> float:
        """The middle log-odds on the straight line, by the first day's numbers or the others."""

        def number(name: str) -> float:
            kept = self.settings.rare if name == "rare" else self.settings.states[name]
            return kept.after if after else kept.first

        if state in self.settings.states:
            return middle(number(state))
        rare = number("rare")
        far = min(number(self.settings.often), rare)
        w = self.way(days)
        return (1 - w) * middle(rare) + w * middle(far)

    def first(self, days: float, state: str | None) -> float:
        """The middle log-odds of a first day (``state`` in lower case)."""
        return self._between(days, state, after=False)

    def after(self, days: float, state: str | None) -> float:
        """The same for the day after a day with no school."""
        return self._between(days, state, after=True)

    def rests(self, days: float, state: str | None) -> Rests:
        """What a place's start rests on, but for a number set by hand."""
        if state in self.settings.states:
            return "own"
        w = self.way(days)
        return "three_states" if w <= 0 else "often" if w >= 1 else "between"

    def keeps_record(self, state: str | None) -> bool:
        """Whether a district of ``state`` is served from its state's own record."""
        return state in self.own

    def in_a_run(self, p: float, went: int) -> float:
        """The chance of a place that starts at ``p`` after ``went`` cold days of the run on which
        it had school. One lean of the place lasts through the run (``lean``)."""
        return _in_a_run(round(p, 6), went, self.settings.lean)

    def weight(self, feels: int | None) -> float:
        """How much of the start a morning that feels like ``feels`` takes (none read: none)."""
        if feels is None:
            return 0.0
        full, none = self.settings.feels_full, self.settings.feels_none
        return min(max((none - feels) / (none - full), 0.0), 1.0)

    def felt(self, p: float, usual: float, feels: int | None) -> float:
        """``p`` as far as the morning's feel lets it count over the level before, ``usual``."""
        g = self.weight(feels)
        if g >= 1:
            return p
        if g <= 0:
            return usual
        return share((1 - g) * middle(usual) + g * middle(p))

    def said_felt(self, feels: int | None) -> Felt | None:
        """What the base says of the feel: nothing where the start counts in full."""
        if feels is None:
            return "unread"
        g = self.weight(feels)
        return None if g >= 1 else "none" if g <= 0 else "part"

    def teaches(self, *, first: bool, feels: int | None) -> bool:
        """Whether a live cold day's outcome says anything of the start: a true first day (no
        cold day in the days just before, school held the school day before) on which the start
        counted in full."""
        return first and self.weight(feels) >= 1


@functools.lru_cache(maxsize=65536)
def _in_a_run(p: float, went: int, lean: float) -> float:
    if went <= 0:
        return p
    q, w = share_nodes(middle(p, lean), lean)
    stay = (1.0 - q) ** went
    return float(((q * stay) @ w) / (stay @ w))


def line_of(config: PredictConfig, usual_days: float) -> Line | None:
    """The line, or ``None`` with its switch off (or no ``cold_start`` block). ``usual_days``: the
    exposure file's cold days a winter of the usual place.

    Raises:
        ValueError: the registered block does not hold the class's numbers.
    """
    found = config.cold_start
    if found is None or found.serve != "on":
        return None
    score = config.live_score
    prior, standing = score["prior"]["cold"], score["standing"]
    if not isinstance(prior, dict):
        raise ValueError("live_score prior cold is not a mapping")
    numbers = (prior["alpha_mean"], standing["exposure_beta"], standing["exposure_offset"])
    at, beta, offset = (float(str(value)) for value in numbers)
    own = frozenset(
        state
        for state, kept in (config.model.alert_levels or {}).items()
        if "cold" in kept.classes()
    )
    return Line(found, at, beta, offset, usual_days, own)


@dataclass(frozen=True, slots=True, eq=False)
class Starts:
    """Each unit's cold day numbers as a model serves them, in the units' own order. A unit whose
    ``rests`` is ``None`` takes none (its state's record or its class level serves the day)."""

    line: Line
    first: Floats
    """A first day's chance: the line, moved by the live labels, held at the limit a winter."""
    after: Floats
    usual: Floats
    """The level the day had before (:meth:`day` takes the start itself where that is lower, so no
    day reads more for feeling warmer)."""
    rests: tuple[Rests | None, ...]
    q_rate: Floats

    def take(self, rows: npt.NDArray[np.int64]) -> "Starts":
        """The same for the units at ``rows``."""
        return Starts(
            self.line,
            self.first[rows],
            self.after[rows],
            self.usual[rows],
            tuple(self.rests[i] for i in rows.tolist()),
            self.q_rate[rows],
        )

    def day(self, index: int, kind: "Before", feels: int | None) -> "ColdDay | None":
        """A cold warning day of the unit at ``index``: after ``kind``, with the morning's
        ``feels`` (``None``: not read)."""
        rests = self.rests[index]
        if rests is None:
            return None
        first, usual = float(self.first[index]), float(self.usual[index])
        start = (
            max(float(self.after[index]), first)
            if kind.closed
            else self.line.in_a_run(first, kind.went)
        )
        usual = min(usual, start)
        return ColdDay(
            level=self.line.felt(start, usual, feels),
            start=start,
            q_rate=float(self.q_rate[index]),
            rests=rests,
            went=0 if kind.closed else kind.went,
            closed=kind.closed,
            felt=self.line.said_felt(feels),
        )


@dataclass(frozen=True, slots=True)
class Before:
    """What came just before a cold warning day."""

    closed: bool = False
    """The unit had no school on the school day before."""
    went: int = 0
    """The cold warning days of this run on which the unit is known to have had school (0: a first
    day, or it is not known)."""
    first: bool = True
    """A true first day: known to have no cold warning day of a run before it, and no closing on
    the school day before. Only such a day teaches the line (:meth:`Line.teaches`)."""


FIRST: Final = Before()


@dataclass(frozen=True, slots=True)
class ColdDay:
    """One cold warning day's chance and what its base says of it."""

    level: float
    """The chance, unrounded."""
    start: float
    """Where the day starts, before how cold it feels."""
    q_rate: float
    rests: Rests
    went: int
    closed: bool
    felt: Felt | None


@dataclass(frozen=True, slots=True)
class ColdNote:
    """What an extreme cold warning day was served with, for the live labels to be read by
    (:mod:`snowlight.predict.cold_days`)."""

    first: bool
    """A true first day (:attr:`Before.first`)."""
    feels: int | None
    start: float | None
    """Where the day started, before the feel (``None``: its state's record served it)."""
    said: float | None
    """The chance as published the evening before."""


@dataclass(frozen=True, slots=True)
class ColdBefore:
    """What came before each day's cold warnings (:func:`snowlight.predict.cold_days.before`), and
    how cold each morning is forecast to feel, as a pass gives them to its file."""

    districts: Mapping[tuple[int, int], Before] = field(default_factory=dict)
    """By district index and the day's place among the file's days; none there: a first day."""
    feels: Mapping[tuple[int, int], int] = field(default_factory=dict)
    """The feel at 7 AM a district's day was last forecast with (none there: never read)."""
    school_feels: Mapping[tuple[int, int], int] = field(default_factory=dict)
    """The same by private school, in the model's own order of them, read next door. Nothing shows
    that a private school was open on a day, so none has a run."""
    beside: frozenset[tuple[int, int]] = frozenset()
    """District-days with a stronger alert's class and a cold warning too."""
    advisories: frozenset[tuple[int, int]] = frozenset()
    """District-days with the cold warning's class and a winter advisory too."""
    schools_beside: frozenset[tuple[int, int]] = frozenset()
    schools_advisories: frozenset[tuple[int, int]] = frozenset()
    other_over: frozenset[tuple[int, int]] = frozenset()
    """Of ``beside`` and ``advisories``: the days whose cold warning (``beside``) or advisory
    (``advisories``), the alert the day's class is not made of, is over
    (:class:`snowlight.predict.serve.AlertsOver`)."""
    schools_other_over: frozenset[tuple[int, int]] = frozenset()


NO_COLD: Final = ColdBefore()


def hand_shift(at: Sequence[float], wanted: float, spread: float = SPREAD) -> float:
    """The one step on the log-odds that makes the mean share of places at the middle log-odds
    ``at`` the ``wanted`` one (``by_hand``: a state's districts keep their order)."""
    low, high = -2 * _REACH, 2 * _REACH
    z, w = _nodes()
    odds = np.asarray(at, dtype=np.float64)[:, None] + math.sqrt(2.0) * spread * z
    for _ in range(60):
        step = (low + high) / 2
        if float((_sigmoid(odds + step) @ w).mean()) < wanted:
            low = step
        else:
            high = step
    return (low + high) / 2

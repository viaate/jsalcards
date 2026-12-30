"""One serving pass: every deployed district's chance of no school today and tomorrow.

The pass reads the deployed directory (its ``meta.json`` and ``points.bin``, checked
against its ``edition.json``), the committed model (:mod:`snowlight.predict.artifact`),
the live alerts (:mod:`snowlight.predict.alerts_live`) and, where published, the day
before's closings (the day after a closing), and writes a
:class:`~snowlight.schemas.predictions.PredictionsFile`:

* ``days``: today in ``forecast_zone`` (Los Angeles) and the day after: every contiguous
  district's today is one of them;
* per district and day: ``no_threat`` on a day that is not a school day (contract C1);
  otherwise a ``forecast``: the weather class of its eligible schools at this moment
  (alerts issued so far), its situation, the pooled chance (``p_no_school`` at least
  the floor, every school day), the why (the base alone, piece 1), its record under an
  own base, its neighbors, its time zone, and ``previous`` from the last published
  file when the whole percent moved (kept from that file while it holds).

A file over the size budget is made again with less (:class:`Fit`): first without the record
days under each own base, then also without previous chances. Every chance and every why
stays the same in each; only a file over the budget even without both is dark.

Nothing here touches the network: the caller hands every input in.
"""

import functools
import math
from collections import defaultdict
from collections.abc import Callable, Container, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime
from enum import Enum
from itertools import product
from typing import Final, Protocol, cast
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt

from snowlight.directory.points import NO_DISTRICT, Points
from snowlight.predict import (
    after_high,
    alert_levels,
    day_after,
    forecast_adjust,
    forecast_values,
    own_part,
    state_levels,
    trial_guard,
)
from snowlight.predict import standing as standing_file
from snowlight.predict.alerts_live import LiveEvent, Starts, UgcIndex, first_starts
from snowlight.predict.anchor import (
    NOTHING,
    STANDINGS,
    Anchor,
    Grid,
    OnTop,
    Plausible,
    Unit,
    UnitRates,
    implied_summary,
)
from snowlight.predict.anchor import failing as failing_clauses
from snowlight.predict.announce import announces_at
from snowlight.predict.artifact import (
    SITUATION_KEYS,
    DistrictModel,
    Learned,
    ModelArtifact,
    RecordDay,
    Settings,
)
from snowlight.predict.calendar import forecast_days, is_school_day
from snowlight.predict.cold_morning import NO_MORNINGS, Morning, Mornings, Out
from snowlight.predict.cold_start import (
    NO_COLD,
    Before,
    ColdBefore,
    ColdDay,
    Rests,
    middle,
    share,
)
from snowlight.predict.cold_start import Starts as ColdStarts
from snowlight.predict.config import (
    DayAfterHigh,
    LabelSettings,
    LevelClass,
    LevelDay,
    OwnPartSettings,
    PredictConfig,
)
from snowlight.predict.exposure import CLASS_OF_WEATHER, CLASSES
from snowlight.predict.forecast_values import NO_FORECASTS, NO_HIGHS, Forecasts, Highs
from snowlight.predict.geography import REGION_OF, districts_near, neighbors, state_of_leaid
from snowlight.predict.habit_record import FullRow
from snowlight.predict.labels import NO_SCHOOL, WEATHER_REASONS
from snowlight.predict.night_serve import NO_NIGHTS, Nights
from snowlight.predict.nowcast import UNREAD, Neighbors
from snowlight.predict.opens import NOTHING_SAID, SaidOpen
from snowlight.predict.pool import (
    SCOPES,
    Chain,
    Floats,
    Level,
    LevelCounts,
    Places,
    Rules,
    Scope,
    Strengths,
    chain,
    delay_rules,
    level_counts,
    level_days,
    make_places,
    named_counts,
    propensities,
    publish_rates,
)
from snowlight.predict.reasons import DayInputs, Moved, moved
from snowlight.predict.share import points_of, says_true
from snowlight.predict.situations import (
    SITUATIONS,
    Event,
    Group,
    HeadsUp,
    Situation,
    WeatherClass,
    Window,
    counts,
    district_class,
    heads_up_strength,
    in_effect,
)
from snowlight.predict.terms import NO_TERMS
from snowlight.predict.terms import Model as TermsModel
from snowlight.predict.why import (
    ALERT_KIND,
    DAYS_OFF_STORM,
    LATE_ALERT,
    WATCH_NAME,
    WEATHER_NAME,
    ColdMorningSaid,
    ColdWords,
    Of,
    Standing,
    percent,
    reasons_for,
    record_for,
    sayable,
    why_for,
)
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.predictions import (
    MAX_OUTLOOKS,
    MAX_SCHOOL_NEIGHBORS,
    MAX_ZONES,
    AfterHighBase,
    AlertFrom,
    AlertRecordState,
    ClassBase,
    ColdMorningBase,
    ColdStartBase,
    DaysOffBase,
    DaysOffStorm,
    DayWatch,
    DistrictForecast,
    Forecast,
    NoThreat,
    OutlookReason,
    PlausibilityClause,
    PredictionsFile,
    PreviousChance,
    RecordState,
    SchoolForecast,
    StateRecordBase,
    TrialReason,
    Why,
    trial_line,
    without_trial,
)
from snowlight.schemas.vocab import Reason

SCHEMA_VERSION: Final = 1
PRIVATE: Final = 0x01
CHARTER: Final = 0x02
VIRTUAL: Final = 0x04
_E6: Final = 1e-6
FLOOR: Final = 0.01
"""The chance of no school a unit that said school is on is given: the contract's floor."""
CONTIGUOUS: Final = (-125.0, 24.3, -66.8, 49.5)
"""The contiguous states' box (west, south, east, north), for a school with no known state."""
SITUATION_POSITION: Final = {item.key: i for i, item in enumerate(SITUATIONS)}
OUTLOOK_REASON: Final = (Reason.WINTER_STORM, Reason.ICE, Reason.EXTREME_COLD)
"""The weather an outlook line's forecast kind names (snow, ice, feels)."""


class TrialPlan(Protocol):
    """C on one pass (:class:`snowlight.predict.trial_serve.Plan`, docs/predict.md "The trial on
    the passes"): the one day ``day`` whose C phase is open, whether C is ``served`` (else the
    dry run: computed and noted, the file unchanged), and the regime (the fit's sha256 and the
    phase) a previous chance is never made across."""

    @property
    def day(self) -> date: ...

    @property
    def served(self) -> bool: ...

    @property
    def regime(self) -> str: ...

    def ok(self, index: int) -> bool:
        """Whether the district can take C: a state with a climate region, snow on the grid
        and an eligible school (the job's ``c_file`` keeps the same)."""
        ...

    def held_at(self, index: int) -> bool:
        """Whether the district is held at A (stage 3, where C serves): C is computed and noted
        for it, but its day carries no trial step."""
        ...

    def active(self, item: Forecast) -> float | None:
        """The day's warning input where C applies to it (``trial.active_of``), else ``None``."""
        ...

    def chances(
        self,
        index: npt.NDArray[np.int64],
        a: npt.NDArray[np.int64],
        warning: npt.NDArray[np.float64],
    ) -> npt.NDArray[np.int64]:
        """C in whole percent for every active district of the file, in one vector call; ``a``
        the A it reads (:class:`TrialReads`)."""
        ...

    def line(self, index: int, points: int, delay_before: float | None) -> TrialReason:
        """The district's trial step."""
        ...

    @property
    def failed(self) -> Callable[[Exception], None]:
        """Told when the dry computation raised (the run's latch): the file is made as A."""
        ...


@dataclass(frozen=True, slots=True)
class TrialLast:
    """The last file's trial regime, as the process that made it knows it (``None`` after a
    restart: another regime wherever either file has a trial step)."""

    generated_at: datetime
    regime: str


@dataclass(slots=True)
class TrialReads:
    """The A that C, the trial, reads (docs/predict.md, "The A that C reads"): each alert
    district-day's chance at the class levels C was fitted on (:attr:`ServeModel.earlier_model`),
    made by the same steps as the file's own days, never published itself. What C is compared
    with, and what it takes the place of where it serves, is A as published."""

    kept: "Kept | None" = None
    """Given: the days the forecast moved in the last pass's A at those levels, for a day whose
    forecast does not read now (:func:`_kept`'s place, which holds A as published). ``None``:
    not known, and the last file's are taken where that file was made before the levels moved."""
    a: dict[tuple[int, date], int] = field(default_factory=dict)
    """Made: each alert district-day's chance, in whole percent."""
    moved: "Kept" = field(default_factory=dict)
    """Made: the days its forecast moved (the next pass's ``kept``)."""
    failed: str | None = None
    """Made: why none could be made (the trial is then off for the run)."""


class EarlierModelError(Exception):
    """The model at the earlier levels (:attr:`ServeModel.earlier_model`) failed on a no-alert
    day: the pass drops it and makes the whole file again on the served model alone
    (:meth:`ServeModel.drop_earlier`), so no file holds no-alert days of both. Its text is the
    failure's type."""


class OutlookLines(Protocol):
    """The outlook's chances and lines a file carries (S7-F,
    :class:`snowlight.predict.outlook_serve.Chances`): by (district, day index)."""

    @property
    def p(self) -> npt.NDArray[np.float64]: ...

    @property
    def delay(self) -> npt.NDArray[np.float64]: ...

    @property
    def lines(self) -> Mapping[tuple[int, int], OutlookReason]: ...


class ServeError(RuntimeError):
    """A pass cannot give a true file (the caller publishes nothing: fail dark)."""


class TableError(ServeError):
    """The private schools name more distinct outlooks or time zones than the file's shared
    tables may hold: raised before any school's entry is made, so the pass steps down the
    :class:`Fit` ladder (:func:`snowlight.predict.cli.fitted`) rather than go dark."""


class Fit(Enum):
    """What a pass's file holds, from the whole file to the least it publishes rather than
    go dark, in the order tried: a file over the size budget, or whose private schools name
    more outlooks than the file may hold (:class:`TableError`), is made with the next one.

    Each keeps every chance and every why it holds (its base sentence counts its own days, so
    it stays true without the record days listed): the size budget can never darken a storm's
    chances while the file with no record days and no previous chances fits
    (:attr:`NO_PREVIOUS`: ``tests/predict/test_loop.py`` asserts that it does in the worst
    case, every district with an own base and the table full),
    and the private schools can never darken the districts' (the last two leave them out)."""

    WHOLE = "whole"
    NO_RECORDS = "no_records"
    """No record days under any own base (a learned file may give every district one)."""
    NO_NIGHTS = "no_nights"
    """As :attr:`NO_RECORDS`, with no night charts (docs/predict.md, "The night chart"): tried
    only when the pass has nights, so every later step is the file it was before the chart."""
    NO_PRIVATE_PREVIOUS = "no_private_previous"
    """No record days, and no previous chances for private schools: a previous chance makes
    each (chance, previous) pair an outlook of its own, which can overflow the shared table
    (``tests/predict/test_private.py`` bounds the outlooks without one)."""
    NO_PREVIOUS = "no_previous"
    """No record days and no previous chances either."""
    NO_REASONS = "no_reasons"
    """As :attr:`NO_PREVIOUS`, and the districts' chances are the base alone, with no reason
    lines (piece 3's reasons add up to at most about 320 bytes a district-day): the file before the
    reasons, which the size worst case holds (``tests/predict/test_loop.py``). Each chance it
    holds is the model's base, true of its sentence; the reasons' terms only are left out."""
    NO_SCHOOLS = "no_schools"
    """The districts only, as the whole file holds them (the file before private schools)."""
    NO_SCHOOLS_NO_RECORDS = "no_schools_no_records"
    """The districts only, with no record days."""

    @property
    def records(self) -> bool:
        """Whether its forecasts carry the record days under an own base."""
        return self in {Fit.WHOLE, Fit.NO_SCHOOLS}

    @property
    def nights(self) -> bool:
        """Whether its districts' forecasts carry the night chart (when the pass has nights)."""
        return self in {Fit.WHOLE, Fit.NO_RECORDS}

    @property
    def previous(self) -> bool:
        """Whether its districts' forecasts carry the previous chance."""
        return self not in {Fit.NO_PREVIOUS, Fit.NO_REASONS}

    @property
    def reasons(self) -> bool:
        """Whether its districts' chances carry the reasons (when the pass gives them)."""
        return self in {
            Fit.WHOLE,
            Fit.NO_RECORDS,
            Fit.NO_NIGHTS,
            Fit.NO_PRIVATE_PREVIOUS,
            Fit.NO_PREVIOUS,
        }

    @property
    def private_previous(self) -> bool:
        """Whether its private schools' forecasts carry the previous chance."""
        return self in {Fit.WHOLE, Fit.NO_RECORDS, Fit.NO_NIGHTS}

    @property
    def schools(self) -> bool:
        """Whether it holds the private schools."""
        return self not in {Fit.NO_SCHOOLS, Fit.NO_SCHOOLS_NO_RECORDS}

    @property
    def left_out(self) -> str:
        """What it leaves out, as the pass's warning says it."""
        return {
            Fit.WHOLE: "nothing",
            Fit.NO_RECORDS: "record days",
            Fit.NO_NIGHTS: "record days or night charts",
            Fit.NO_PRIVATE_PREVIOUS: "record days or private schools' previous chances",
            Fit.NO_PREVIOUS: "record days or previous chances",
            Fit.NO_REASONS: "record days, previous chances or reasons",
            Fit.NO_SCHOOLS: "private schools",
            Fit.NO_SCHOOLS_NO_RECORDS: "private schools or record days",
        }[self]


@dataclass(frozen=True, slots=True)
class DeployedDirectory:
    """The deployed directory: its stamp, district ids and every school's point."""

    stamp: DirectoryStamp
    district_ids: tuple[str, ...]
    points: Points
    content_sha256: str | None = None
    """The deployed edition's content digest (two contents can share one stamp); ``None``
    when the folder named none (a local dry run)."""
    school_ids: tuple[str, ...] | None = None
    """Every school's NCES id, in points order (``meta.json`` ids); ``None`` when not read
    (then no private school is known to the model: each takes the rates around it)."""

    def __post_init__(self) -> None:
        if len(self.district_ids) != self.stamp.districts or len(self.points) != self.stamp.schools:
            raise ServeError("the directory's ids and points disagree with its stamp")
        if self.school_ids is not None and len(self.school_ids) != self.stamp.schools:
            raise ServeError("the directory's school ids disagree with its stamp")
        if self.points.district_count != len(self.district_ids):
            raise ServeError("points.bin counts other districts than meta.json")


@dataclass(slots=True)
class PrivateServe:
    """The private schools a pass gives a chance (contract C3): every private school of the
    contiguous states, each its own unit, with its rates per situation.

    A situation the private schools hold enough recorded days of itself (the private chain's
    own nation minimum) is counted over private schools only (``of`` private schools: the
    school's own record, private schools nearby, in its county, state, region or the
    nation). One they hold too few of is counted over the districts around the school where
    the districts hold enough days of that situation itself, as a district with no record
    of its own would be (``of`` districts); only where neither does, it takes the private
    chain's fallback when that can be said truly, else the districts'. So every private
    school has a chance every school day, counted over the day's own weather wherever any
    chain holds it, and its sentence is true of the days it counts (:func:`_private_model`)."""

    positions: npt.NDArray[np.int64]
    """Directory positions, sorted."""
    time_zone: tuple[str, ...]
    neighbors: tuple[tuple[int, ...], ...]
    """The districts next door as published (nearest first, at most MAX_SCHOOL_NEIGHBORS)."""
    p: npt.NDArray[np.float64]
    q: npt.NDArray[np.float64]
    own: npt.NDArray[np.bool_]
    scope: npt.NDArray[np.int64]
    of_private: tuple[bool, ...]
    """Per situation, whether it is counted over private schools (else over districts)."""
    effective: tuple[int, ...]
    """Per situation, the situation whose rates and sentence it publishes."""
    live: tuple[bool, ...]
    """Per situation, whether its days are days the live pipeline read (districts' only)."""
    records: tuple[Mapping[str, tuple[RecordDay, ...]], ...]
    named_y: npt.NDArray[np.float64]
    named_n: npt.NDArray[np.float64]
    known: int
    """Private schools the model knows by id."""
    whole: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros((0, 0), dtype=np.bool_))
    """Per school and situation, whether the days its base counts are all the place's days of
    their weather (:func:`whole_weather`); empty: none is, and no base names its weather."""
    thin: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros((0, 0), dtype=np.bool_))
    """Per school and situation, whether its base names the nation for want of its region's
    days (:func:`snowlight.predict.pool.thin_cells`); empty: none does."""
    left_out: int = 0
    """Private schools of the contiguous states left out (no time zone): the pass says how
    many (:func:`snowlight.predict.cli.one_pass`), as a left-out school gets no chance."""
    classed: tuple[bool, ...] = ()
    """Per situation, whether it is served from its storm class's level (the class anchor,
    the districts' own, with no private offset); empty: none is."""
    tropical: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros(0, dtype=np.bool_))
    """Per school, whether its county's exposure holds a tropical storm or hurricane warning
    day (:meth:`~snowlight.predict.exposure.Exposure.has_tropical`); empty: none does."""
    cold: ColdStarts | None = None
    """Where each school's extreme cold warning days start, by its county's days
    (:mod:`snowlight.predict.cold_start`); ``None``: at the class level."""

    def __len__(self) -> int:
        return int(self.positions.size)


@dataclass(frozen=True, slots=True)
class AfterRecord:
    """A deployed district's day after a winter closing from its state's own school records
    (``model.day_after``), or from Missouri's where its state has none of its own and the config
    lends it (``model.day_after_lent``): the chance and late start it publishes, and the record's
    days it is said over (``closed`` of ``days``)."""

    state: RecordState
    """The state whose record it is."""
    level: float
    """The record's share before publishing rounds it (the frozen record's ``pr``)."""
    p: float
    q: float
    q_rate: float
    closed: int
    days: int
    borrowed: bool = False
    """The district is in another state, which has no record of its own: ``state``'s is lent
    to it (``model.day_after_lent``; its base says so)."""
    floor_only: bool = False
    """It is lent as the floor under an alert day alone (``model.day_after_lent``
    ``"alert_days"``): a day with no alert class keeps the chain's ``none_after``."""


@dataclass(frozen=True, slots=True)
class HighStart:
    """Where a district's day right after a winter closing starts, by its forecast high
    (:class:`HighRule`)."""

    level: float
    """The rule's chance before publishing rounds it (the frozen record's ``pr``)."""
    p: float
    q: float
    q_rate: float
    high: int | None
    """The day's forecast high it follows (degrees F); ``None``: not read."""
    lower: bool
    """The district's state starts lower than the record's."""


@dataclass(frozen=True, slots=True)
class HighRule:
    """The day after a winter closing by its forecast high, in every state
    (``model.day_after_high`` with its switch on, :mod:`snowlight.predict.after_high`)."""

    settings: DayAfterHigh
    share: float
    """The record's flat share (``model.day_after``), where a high not read starts from."""
    less: tuple[float | None, ...]
    """By deployed district index: how much less its state's log odds are than the record's
    (``settings.less``; 0: at the record's level), or ``None``: its days take the flat record, not
    the high's chance (``settings.mo_ky`` ``"flat"``)."""
    q_rate: tuple[float, ...]
    """By deployed district index: its ``none_after`` late-start rate."""
    floor: float
    ceiling: float

    def start(self, index: int, high: int | None, q_rate: float | None = None) -> HighStart | None:
        """The day's start at ``high``, published as the chain's chances are
        (:func:`publish_rates`); ``q_rate``: the day's own late-start rate, for an alert day.
        ``None`` where the district's state takes the flat record."""
        less = self.less[index]
        if less is None:
            return None
        level = (
            after_high.unread_less(self.share, less)
            if high is None
            else after_high.level_less(self.settings, high, less)
        )
        late = self.q_rate[index] if q_rate is None else q_rate
        p, q = publish_rates(np.array([level]), np.array([late]), self.floor, self.ceiling)
        return HighStart(level, float(p[0]), float(q[0]), late, high, lower=less > 0)


RECORD_CLASSES: Final = frozenset(
    {WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING, WeatherClass.COLD}
)
"""The alert classes a state's record may serve in place of the class's level
(``model.alert_levels``)."""
ADJUSTED_RECORD: Final = frozenset({WeatherClass.ADVISORY})
"""The record's classes whose days the forecast still moves, as on any advisory day: held out
with the served engine, the snow shift helped Missouri's advisory days and not its snow warning
days (cold days take no forecast term)."""
FLOORED_RECORD: Final = frozenset({WeatherClass.ICE, WeatherClass.BLIZZARD})
"""The warning classes whose days, in a district whose state's record serves its advisory days,
start no lower than that record's advisory chance for the same day, first or later: the class
order (PHYS-R3-S1) held inside the state (the lead's ruling of 2026-12-15). Lake effect snow
warnings do not come to Missouri."""


@dataclass(frozen=True, slots=True)
class AlertLevel:
    """A deployed district's day of one alert class from its state's own school records
    (``model.alert_levels``): its first days, or its later days (no school the school day
    before); the chance and late start it publishes before any forecast term, and the record's
    days it is said over (``closed`` of ``days``). In a :attr:`ServeModel.level_model`: a state's
    own level (:mod:`snowlight.predict.state_levels`), where ``closed`` is what the level gives
    over its ``days`` and no word says it."""

    state: AlertRecordState
    weather: WeatherClass
    later: bool
    level: float
    """The record's share before publishing rounds it."""
    p: float
    q: float
    q_rate: float
    closed: float
    days: int
    on: bool = True
    """Whether such a day is served from it; not so: the class's level, for the kind of day of a
    state's class that is not switched on."""


@dataclass(frozen=True, slots=True)
class RecordCheck:
    """G6 (Addendum A item 5) with a state's record levels in place of its districts' class
    levels: the national clauses and ``district_max`` on each class's chance a winter (the
    record's share over all its days of the class; the warning class at the larger of the
    snow warning's share and the district's class level), every deployed district with known
    days. The class levels leave room for the record (:func:`_on_top`), so a level at a national
    limit never drops it. Where a clause fails all the same, no district takes the record and the
    pass says so."""

    summary: Mapping[str, float]
    failing: tuple[str, ...]
    districts: int
    """The districts the record would serve."""

    def line(self) -> str:
        """One log line."""
        said = self.summary
        text = (
            f"state record plausibility: {self.districts:,} districts; advisory mean "
            f"{said.get('advisory_mean', 0):.3f} p99 {said.get('advisory_p99', 0):.3f}, "
            f"advisory and warning mean {said.get('advisory_warning_mean', 0):.3f}, most "
            f"{said.get('district_max', 0):.2f}"
        )
        if self.failing:
            text += f"; FAILS {', '.join(self.failing)}: the class levels serve, no record"
        return text


@dataclass(slots=True)
class ServeModel:
    """The rates of every deployed district per situation, and its place and schools: built
    once per directory and model, used by every pass."""

    directory: DeployedDirectory
    artifact: ModelArtifact
    time_zone: tuple[str, ...]
    """IANA zone per deployed district (index order)."""
    neighbors: tuple[tuple[int, ...], ...]
    """Neighbor indexes per deployed district."""
    eligible: tuple[npt.NDArray[np.int64], ...]
    """School positions whose class decides each district's (its eligible schools, or all of
    its schools when it has none)."""
    p: npt.NDArray[np.float64]
    """Published chance of no school, (deployed districts, situations)."""
    q: npt.NDArray[np.float64]
    """Published delay chance, (deployed districts, situations)."""
    own: npt.NDArray[np.bool_]
    scope: npt.NDArray[np.int64]
    effective: tuple[int, ...]
    """Per situation, the situation whose rates and sentence it publishes (its own, or its
    fallback's when the nation has too few labeled days of it)."""
    known: int
    """Deployed districts the model knows."""
    records: tuple[Mapping[str, tuple[RecordDay, ...]], ...] = field(default=())
    named_y: npt.NDArray[np.float64] = field(default_factory=lambda: np.zeros((0, 0)))
    named_n: npt.NDArray[np.float64] = field(default_factory=lambda: np.zeros((0, 0)))
    """The recorded days (``named_y`` closed or remote of ``named_n``) of the place each
    cell's base names, (deployed districts, situations): its sentence is true of them."""
    anchored: tuple[bool, ...] = ()
    """Per situation, whether it is counted over the days the live pipeline read
    (:class:`~snowlight.predict.artifact.Learned`); empty: none is."""
    private: PrivateServe | None = None
    """The private schools' rates (contract C3); ``None``: the pass gives them none."""
    whole: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros((0, 0), dtype=np.bool_))
    """Per deployed district and situation, whether the days its base counts are all the
    place's days of their weather (:func:`whole_weather`); empty: none is."""
    thin: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros((0, 0), dtype=np.bool_))
    """Per deployed district and situation, whether its base names the nation because its
    region holds too few labeled days of the situation (spec addendum 2026-10-24 e, E3b:
    the base's ``thin`` flag); empty: none does."""
    terms: TermsModel = NO_TERMS
    """The reasons' terms (piece 3, :mod:`snowlight.predict.terms`); none: the base alone."""
    q_rate: npt.NDArray[np.float64] = field(default_factory=lambda: np.zeros((0, 0)))
    """The delay rate among days with school before rounding, (deployed districts, situations):
    the reasons keep it when they move the chance of no school (empty: taken from ``q``)."""
    p_rate: npt.NDArray[np.float64] = field(default_factory=lambda: np.zeros((0, 0)))
    """The chance of no school before rounding, (deployed districts, situations): the outlook
    (S7-F) mixes these, then rounds once (empty: taken from ``p``)."""
    announce: tuple[int | None, ...] = ()
    """Per deployed district, its usual posting time in minutes from the school day's midnight
    (:mod:`snowlight.predict.announce`), or ``None``; empty: none known."""
    classed: tuple[bool, ...] = ()
    """Per situation, whether it is served from its storm class's level (the class anchor,
    :mod:`snowlight.predict.anchor`); empty: none is."""
    standing: npt.NDArray[np.int8] = field(default_factory=lambda: np.zeros((0, 0), dtype=np.int8))
    """(deployed districts, situations): the district's standing in a classed situation's
    class (the index in :data:`~snowlight.predict.anchor.STANDINGS`); empty: usual."""
    anchor: Anchor | None = None
    """The class anchor the classed situations are served from."""
    usual: tuple[float, ...] = ()
    """Per situation, a classed situation's class level at the reference district as served
    (after any shrink), which a standing sentence is said against; empty: none is classed."""
    plausible: Plausible | None = None
    """What the plausibility check (G6) found and did over the deployed districts before
    serving (:class:`~snowlight.predict.anchor.Plausible`); ``None``: no class anchor."""
    tropical: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros(0, dtype=np.bool_))
    """Per deployed district, whether the exposure it takes holds a tropical storm or hurricane
    warning day, so its warning-class sentence names storm warnings, not winter storm warnings
    alone (:meth:`~snowlight.predict.exposure.Exposure.has_tropical`); empty: none does."""
    usual_snow: npt.NDArray[np.float64] = field(default_factory=lambda: np.zeros((0, 0)))
    """(deployed districts, situations): the snow usual for the district on days of a classed
    situation's class (:mod:`snowlight.predict.forecast_adjust`), NaN where the forecast does
    not move that situation; empty: the forecast moves none."""
    snow_usual: npt.NDArray[np.float64] = field(default_factory=lambda: np.zeros((0, 0)))
    """As ``usual_snow``, with the district's ice days of the class taken as quiet: its usual
    snow alone, the snow line's second bar only (PHYS-R2-S1; never the snow term's anchor, the
    lead's ruling of Nov 1); NaN where none balances."""
    adjust_check: "AdjustCheck | None" = None
    """The plausibility check (G6) on the forecast adjustment's chances as published, averaged
    over each district's days (PHYS-R3-S3); ``None``: no adjustment."""
    usual_cause: npt.NDArray[np.int8] = field(
        default_factory=lambda: np.zeros((0, 0), dtype=np.int8)
    )
    """(deployed districts, situations): why a situation has no usual snow
    (:func:`_usual_snow`'s ``cause``); empty: not known."""
    steps: "standing_file.Built | None" = None
    """The standing file of the why's steps (:mod:`snowlight.predict.standing`), stamped
    when built (its ``generated_at`` is set when published); ``None``: no class anchor."""
    steps_error: str | None = None
    """Why the standing file could not be built (the pass says so; every panel keeps today's
    why); ``None``: it was, or there is no class anchor."""
    after_record: Mapping[int, AfterRecord] = field(default_factory=dict)
    """By deployed district index: its state's own record of the day after a winter closing
    (``model.day_after``), or Missouri's where its state has none and the config lends it
    (``model.day_after_lent``), which a day with no alert class right after a day it had no
    school under a winter alert class publishes (:func:`forecast_file`), but for one lent as a
    floor alone (``floor_only``). A district not here keeps the chain's ``none_after``, and no
    floor under its alert days."""
    after_high: HighRule | None = None
    """The day after a winter closing by its forecast high (``model.day_after_high``). Where it is
    set, every district's day with no alert class right after such a closing starts there, in the
    place of ``after_record``, and an alert day that ``after_record`` holds up starts no lower
    than it either. ``None``: its switch is off."""
    days_off_record: Mapping[int, Mapping[WeatherClass, AfterRecord]] = field(default_factory=dict)
    """By deployed district index, only where its own state's record has its switch on
    (``model.days_off``, ``serve: "on"``): that record of the first school day after days off a
    winter storm was out over, by the strongest class of those days (:func:`days_off_records`).
    Empty with the switch off: no chance reads the days off then."""
    alert_record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]] = field(default_factory=dict)
    """By deployed district index: its state's own record of its alert days
    (``model.alert_levels``), by class and whether a day is a later day; its first days' levels
    (and the advisory's later days') are in ``p`` already, so the forecast moves an advisory
    day from them. A district not here keeps its class levels."""
    record_check: RecordCheck | None = None
    """G6 with the record levels (``None``: no record configured, or no class anchor)."""
    class_model: "ServeModel | None" = None
    """Where a state's record serves (``alert_record``), the same model at the class levels:
    a no-alert day's raise is capped at the advisory chance they give (:func:`_no_alert`), so
    the record moves no day with no alert class. ``None``: no district takes a record."""
    cold: ColdStarts | None = None
    """Where each deployed district's extreme cold warning days start
    (:mod:`snowlight.predict.cold_start`, ``config/predict.yaml`` ``cold_start``); ``None``: at the
    class level, as where the switch is off."""
    earlier_model: "ServeModel | None" = None
    """The same model at the class levels before Dec 22, 2026 (``live_score.earlier_levels``,
    :func:`with_earlier`), which two parts are still worked out on: every no-alert day (its rise
    capped at the advisory chance that model gives, so the new levels move no day with no alert
    class) and the A that C, the trial, reads (:class:`TrialReads`). ``None``: no other levels
    are kept (this model serves them), or that model did not build (``earlier_error``)."""
    earlier_error: str | None = None
    """Why ``earlier_model`` did not build, or was dropped (:meth:`drop_earlier`): no A that C
    reads is known then (the trial is off for the run) and the no-alert days take this model's
    cap."""
    plain: "ServeModel | None" = None
    """Where districts' own parts are in this model's chances (:mod:`snowlight.predict.own_part`),
    the same model without them: what every fit and score reads (the frozen record's ``prb``),
    what a no-alert day and the A that C reads are worked out on where there is no
    ``earlier_model``, and what serves a district the morning after its own day without school
    where its part would lower it (:func:`served_from`). ``None``: no part is in."""
    numbered: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros(0, dtype=np.bool_))
    """Beside ``plain``: the deployed districts with a number of their own. Their levels may move
    alone, so they say nothing of their class's (:func:`_class_moves`). Empty: no part is in."""
    part_note: str | None = None
    """What the districts' own parts moved, one log line (``None``: none was given)."""
    part_error: str | None = None
    """Why no part is in though some were given (a check it did not pass, or a failure): the
    pass says so and serves the chances without it."""
    level_model: "ServeModel | None" = None
    """Where a state's own level is switched on (:mod:`snowlight.predict.state_levels`): the same
    model with those levels in, in ``alert_record``, which only the days they are switched on for
    are served from (:func:`served_from`). Every other day, those of the same districts among
    them, stays this model's. ``None``: no state has one."""
    level_note: str | None = None
    """The states' own levels, one log line (``None``: none is in)."""
    level_error: str | None = None
    """Why no state's own level is in though some were given (a national check it did not pass, or
    a failure): the pass says so and serves the class levels."""
    own_level: bool = False
    """This is a :attr:`level_model`."""

    def first(self, weather: WeatherClass) -> list[int]:
        """The districts whose first days of ``weather`` are served from their state's own level
        (of a :attr:`level_model`)."""
        key = (int(weather), False)
        return sorted(i for i, mine in self.alert_record.items() if key in mine and mine[key].on)

    def drop_earlier(self, why: str) -> None:
        """Serve without ``earlier_model`` from here on, as where it did not build: it failed on
        a no-alert day (:class:`EarlierModelError`), ``why`` the exception's type."""
        self.earlier_model, self.earlier_error = None, why

    @property
    def coverage(self) -> float:
        """The share of deployed districts the model knows."""
        total = len(self.directory.district_ids)
        return self.known / total if total else 0.0


def record_state(state: str) -> RecordState:
    """The record state a postal code names.

    Raises:
        ServeError: no state record of the day after is published for it.
    """
    if state != "MO":
        raise ServeError(f"no day-after record is published for {state}")
    return "MO"


def after_records(
    deployed: Sequence[str],
    q_rate: npt.NDArray[np.float64],
    config: PredictConfig,
    settings: Settings,
) -> dict[int, AfterRecord]:
    """Each deployed district's state record of the day after a winter closing
    (``model.day_after``), its chance published as the chain's are (:func:`publish_rates`,
    with the district's ``none_after`` late-start rate in ``q_rate``, one per district).

    Unless ``model.day_after_lent`` is ``"off"``, a district whose state has no record of its own
    takes Missouri's, the same counts, marked ``borrowed``; so does one whose LEAID names no state
    (a Bureau of Indian Education LEA, ``59...``), whose state can have no record. ``"on"`` lends
    it for both kinds of day (the lead's ruling of Dec 15, 2026), ``"alert_days"`` as the floor
    under a day with an alert class alone (``floor_only``): docs/predict.md, "The day after a
    winter closing in every state", says which is served and why. Off, neither has a record here.
    A state whose days are back at the flat number while the others follow the forecast high
    (``model.day_after_high.mo_ky`` ``"flat"``: Kentucky) takes it for both kinds of day, whatever
    that setting.

    Raises:
        ServeError: a record's share as the website says it is not true of its days.
    """
    found: dict[int, AfterRecord] = {}
    levels = config.model.day_after
    if not levels:
        return found
    lent = config.model.day_after_lent
    lender = levels.get(day_after.STATE)
    lent_by = day_after.STATE.upper()
    by_high = config.model.day_after_high
    for index, leaid in enumerate(deployed):
        state = state_of_leaid(leaid)
        own = levels.get(state.lower()) if state is not None else None
        flat = by_high is not None and by_high.serve == "on" and by_high.less(state) is None
        record = own if own is not None else lender if flat or lent != "off" else None
        if record is None:
            continue
        p, q = publish_rates(
            np.array([record.level]), np.array([float(q_rate[index])]), settings.floor,
            settings.ceiling,
        )  # fmt: skip
        found[index] = AfterRecord(
            state=record_state(state if state is not None and own is not None else lent_by),
            level=record.level,
            p=float(p[0]),
            q=float(q[0]),
            q_rate=float(q_rate[index]),
            closed=record.closed,
            days=record.days,
            borrowed=own is None,
            floor_only=own is None and lent == "alert_days" and not flat,
        )
    if found:
        cells = list(found.values())
        true = says_true(
            points_of(np.array([c.p for c in cells])),
            np.array([float(c.closed) for c in cells]),
            np.array([float(c.days) for c in cells]),
            settings.almost_share,
        )
        if not bool(np.all(true)):
            raise ServeError("a day-after record's share is not true of its days")
    return found


def high_rule(
    deployed: Sequence[str],
    q_rate: npt.NDArray[np.float64],
    config: PredictConfig,
    settings: Settings,
) -> HighRule | None:
    """The day after a winter closing by its forecast high (``model.day_after_high``) for the
    deployed districts (``q_rate``: each one's ``none_after`` late-start rate), or ``None`` where
    its switch is off. A district whose LEAID names no state (a Bureau of Indian Education LEA)
    has the other states' level."""
    by_high = config.model.day_after_high
    if by_high is None or by_high.serve != "on":
        return None
    return HighRule(
        settings=by_high,
        share=config.model.day_after[day_after.STATE].level,
        less=tuple(by_high.less(state_of_leaid(leaid)) for leaid in deployed),
        q_rate=tuple(q_rate.tolist()),
        floor=settings.floor,
        ceiling=settings.ceiling,
    )


def days_off_records(
    deployed: Sequence[str],
    q_rate: npt.NDArray[np.float64],
    config: PredictConfig,
    settings: Settings,
) -> dict[int, dict[WeatherClass, AfterRecord]]:
    """Each deployed district's state record of the first school day after days off that a winter
    storm was out over (``model.days_off``), by the strongest class of those days
    (:data:`snowlight.predict.why.DAYS_OFF_STORM`), its chance published as the day after's is
    (:func:`after_records`; ``q_rate``: the district's ``none`` late-start rate, one per
    district). Only a state's own districts, and only with its switch on: no record is lent to
    another state, and one switched off gives nothing.

    Raises:
        ServeError: a record's share as the website says it is not true of its days.
    """
    found: dict[int, dict[WeatherClass, AfterRecord]] = {}
    for index, leaid in enumerate(deployed):
        state = state_of_leaid(leaid)
        own = config.model.days_off.get(state.lower()) if state is not None else None
        if state is None or own is None or own.serve != "on":
            continue
        found[index] = {}
        for weather in DAYS_OFF_STORM:
            record = own.advisory if weather is WeatherClass.ADVISORY else own.warning
            p, q = publish_rates(
                np.array([record.level]), np.array([float(q_rate[index])]), settings.floor,
                settings.ceiling,
            )  # fmt: skip
            found[index][weather] = AfterRecord(
                state=record_state(state),
                level=record.level,
                p=float(p[0]),
                q=float(q[0]),
                q_rate=float(q_rate[index]),
                closed=record.closed,
                days=record.days,
            )
    cells = [cell for by_storm in found.values() for cell in by_storm.values()]
    if cells:
        true = says_true(
            points_of(np.array([c.p for c in cells])),
            np.array([float(c.closed) for c in cells]),
            np.array([float(c.days) for c in cells]),
            settings.almost_share,
        )
        if not bool(np.all(true)):
            raise ServeError("a days off record's share is not true of its days")
    return found


def alert_records(  # noqa: PLR0912, PLR0913, PLR0917 - the districts, the config, G6's inputs
    deployed: Sequence[str],
    q_rate: npt.NDArray[np.float64],
    config: PredictConfig,
    settings: Settings,
    anchor: Anchor | None,
    class_p: npt.NDArray[np.float64],
    days: npt.NDArray[np.float64],
) -> tuple[dict[int, dict[tuple[int, bool], AlertLevel]], RecordCheck | None]:
    """Each deployed district's state record of its alert days (``model.alert_levels``), its
    chances published as the chain's are (:func:`publish_rates`, with the district's class delay
    share in ``q_rate``, one row per district by situation), and G6 with them
    (:class:`RecordCheck`: ``class_p`` the districts' class levels and ``days`` their days a
    winter, both by :data:`CLASSES`, NaN where not known). Where G6 fails, none.

    Raises:
        ServeError: a record's share as the website says it is not true of its days.
    """
    found: dict[int, dict[tuple[int, bool], AlertLevel]] = {}
    levels = config.model.alert_levels
    if not levels or anchor is None:
        return found, None
    for index, leaid in enumerate(deployed):
        state = state_of_leaid(leaid)
        record = levels.get(state.lower()) if state is not None else None
        if state is None or record is None:
            continue
        mine: dict[tuple[int, bool], AlertLevel] = {}
        for name, kept in record.classes().items():
            weather = WeatherClass[name.upper()]
            if weather not in RECORD_CLASSES or anchor.class_of(weather.label) is None:
                continue
            for later, count in ((False, kept.first), (True, kept.later)):
                k = SITUATION_POSITION[Situation.of(weather, later).key]
                p, q = publish_rates(
                    np.array([count.level]), np.array([float(q_rate[index, k])]),
                    settings.floor, settings.ceiling,
                )  # fmt: skip
                mine[int(weather), later] = AlertLevel(
                    state=record_state(state),
                    weather=weather,
                    later=later,
                    level=count.level,
                    p=float(p[0]),
                    q=float(q[0]),
                    q_rate=float(q_rate[index, k]),
                    closed=count.closed,
                    days=count.days,
                )
        if mine:
            found[index] = mine
    if not found:
        return found, None
    cells = [level for mine in found.values() for level in mine.values()]
    true = says_true(
        points_of(np.array([c.p for c in cells])),
        np.array([float(c.closed) for c in cells]),
        np.array([float(c.days) for c in cells]),
        settings.almost_share,
    )
    if not bool(np.all(true)):
        raise ServeError("an alert record's share is not true of its days")
    # Each class's chance a winter with the record: its share over all its days (first and
    # later), the warning class at the larger of the snow warning's and the class level.
    p = np.array(class_p, dtype=np.float64, copy=True)
    for index, mine in found.items():
        for weather, j in (
            (WeatherClass.ADVISORY, CLASSES.index("advisory")),
            (WeatherClass.SNOW_WARNING, CLASSES.index("warning")),
            (WeatherClass.COLD, CLASSES.index("cold")),
        ):
            both = [
                mine[key] for key in ((int(weather), False), (int(weather), True)) if key in mine
            ]
            if both:
                share = sum(c.closed for c in both) / sum(c.days for c in both)
                p[index, j] = max(share, p[index, j]) if j == CLASSES.index("warning") else share
    rules = anchor.settings.plausibility
    mask = np.isfinite(days).all(axis=1)
    known = np.nan_to_num(days)
    failing = list(failing_clauses(p, known, mask, rules))
    if mask.any() and bool(((p[mask] * known[mask]).sum(axis=1) > rules.district_max + 1e-9).any()):
        failing.append("district_max")
    check = RecordCheck(implied_summary(p, known, mask), tuple(failing), len(found))
    return ({} if failing else found), check


def _strengths(artifact: ModelArtifact, outcome: str) -> Strengths:
    return Strengths(cast("dict[Level, dict[Group, float]]", artifact.strengths[outcome]))


def _live_counts(places: Places, learned: Learned) -> tuple[Floats, Floats]:
    """The live-read days ``y`` of ``n`` per district and situation (zero where none)."""
    shape = (places.size, len(SITUATION_KEYS))
    y, n = np.zeros(shape), np.zeros(shape)
    for i, leaid in enumerate(places.districts):
        found = learned.live.get(leaid)
        if found is not None:
            y[i], n[i] = found.y, found.n
    return y, n


def _anchored_counts(
    places: Places, learned: Learned, archive: tuple[Floats, Floats, Floats, Floats]
) -> tuple[npt.NDArray[np.bool_], tuple[Floats, Floats, Floats, Floats]]:
    """The anchored situations, and the counts the chain runs on: the live days' in an
    anchored situation's column, the archive's in every other."""
    anchored = np.zeros(len(SITUATION_KEYS), dtype=np.bool_)
    for key in learned.anchored:
        anchored[SITUATION_POSITION[key]] = True
    live = tuple(np.zeros(archive[0].shape) for _ in range(4))
    for i, leaid in enumerate(places.districts):
        found = learned.live.get(leaid)
        if found is not None:
            live[0][i], live[1][i], live[2][i], live[3][i] = found.y, found.n, found.yd, found.nd
    mixed = tuple(
        np.where(anchored[None, :], mine, theirs)
        for mine, theirs in zip(live, archive, strict=True)
    )
    return anchored, (mixed[0], mixed[1], mixed[2], mixed[3])


def _ratios(
    archive: LevelCounts, strengths: Strengths, rules: Rules, anchored: npt.NDArray[np.bool_]
) -> dict[str, Floats]:
    """The archive's relative propensities in the anchored columns; 1 (none) elsewhere."""
    found: Chain = chain(archive, strengths, rules=rules)
    return {
        level: np.where(anchored[None, :], ratio, 1.0)
        for level, ratio in propensities(found).items()
    }


@dataclass(frozen=True, slots=True)
class _Served:
    """The private schools a pass serves, before their rates: positions, ids, places, zones."""

    positions: npt.NDArray[np.int64]
    ids: tuple[str | None, ...]
    state: tuple[str | None, ...]
    county: tuple[str | None, ...]
    zones: tuple[str, ...]
    left_out: int

    def unit(self, i: int) -> str:
        """The school's unit in the chains: its id, or its position when the model has none."""
        found = self.ids[i]
        return found if found is not None else f"~{int(self.positions[i]):07d}"


def _contiguous(lon: float, lat: float) -> bool:
    """Whether a point lies in the contiguous states' box (for a school with no known state)."""
    return CONTIGUOUS[0] <= lon <= CONTIGUOUS[2] and CONTIGUOUS[1] <= lat <= CONTIGUOUS[3]


def _private_served(
    directory: DeployedDirectory,
    artifact: ModelArtifact,
    lon: npt.NDArray[np.float64],
    lat: npt.NDArray[np.float64],
    zone_fallback: Callable[[float, float], str | None],
) -> _Served:
    """Every private school (no district, the private flag) of the contiguous states, with
    its place from the model (by id) or, for one the model does not know, its zone from its
    point and no state (its chains then name only what its point shows)."""
    points = directory.points
    private = np.flatnonzero((points.district == NO_DISTRICT) & ((points.kind & PRIVATE) != 0))
    ids = directory.school_ids
    positions: list[int] = []
    found_ids: list[str | None] = []
    states: list[str | None] = []
    counties: list[str | None] = []
    zones: list[str] = []
    left_out = 0
    for position in private.tolist():
        school = ids[position] if ids is not None else None
        entry = artifact.private.get(school) if school is not None else None
        state = entry.state if entry is not None else None
        x, y = float(lon[position]), float(lat[position])
        if state is not None and state not in REGION_OF:
            continue
        if state is None and not _contiguous(x, y):
            continue
        zone = entry.time_zone if entry is not None and entry.time_zone else zone_fallback(x, y)
        if zone is None:
            left_out += 1
            continue
        positions.append(position)
        found_ids.append(school if entry is not None else None)
        states.append(state)
        counties.append(entry.county if entry is not None else None)
        zones.append(zone)
    return _Served(
        np.array(positions, dtype=np.int64),
        tuple(found_ids),
        tuple(states),
        tuple(counties),
        tuple(zones),
        left_out,
    )


@dataclass(frozen=True, slots=True)
class _Rates:
    """One chain's published rates for a set of units, per situation."""

    p: npt.NDArray[np.float64]
    q: npt.NDArray[np.float64]
    own: npt.NDArray[np.bool_]
    scope: npt.NDArray[np.int64]
    effective: tuple[int, ...]
    """Per situation, the situation it publishes, or -1 when none is backed."""
    named_y: npt.NDArray[np.float64]
    named_n: npt.NDArray[np.float64]
    whole: npt.NDArray[np.bool_]
    """Per unit and situation, whether the base may name its weather (:func:`whole_weather`)."""
    thin: npt.NDArray[np.bool_] = field(default_factory=lambda: np.zeros((0, 0), dtype=np.bool_))
    """Whether each base names the nation for want of the region's days."""


def whole_weather(
    found: Chain,
    archive: LevelCounts,
    live: LevelCounts | None,
    anchored: npt.NDArray[np.bool_],
) -> npt.NDArray[np.bool_]:
    """Per cell of a chain, whether the days its base counts are all the place's days of
    their weather, so the sentence may name it ("recorded winter advisory days", addendum e,
    E2): the level the base names holds no day of another situation of the same weather
    (the advisory days after a snow day beside the other advisory days), in the same source
    as the counted days (``live`` when the counted situation is ``anchored``, else the
    ``archive``). A cell counted over a situation with no weather name, or over the days
    after a snow day, is ``False`` (it says "days like this")."""
    target = np.maximum(found.situation, 0)
    whole = np.zeros(target.shape, dtype=np.bool_)
    for t, counted in enumerate(SITUATIONS):
        if counted.after or counted.weather not in WEATHER_NAME:
            continue
        source = live if live is not None and bool(anchored[t]) else archive
        others = np.zeros(target.shape)
        for j, other in enumerate(SITUATIONS):
            if j != t and other.weather == counted.weather:
                others += level_days(source, found, j)
        whole |= (target == t) & (others == 0)
    return whole


def _check_true(rates: _Rates, rules: Rules, classed: Sequence[bool] = ()) -> None:
    """Every served base sentence is true of the recorded days of the place it names (a
    ``classed`` situation's base names no recorded days: it is not checked)."""
    if rules.almost_share is None or not rates.p.size:
        return
    true = says_true(points_of(rates.p), rates.named_y, rates.named_n, rules.almost_share)
    if classed:
        true |= np.asarray(classed, dtype=np.bool_)[None, :]
    if not true.all():
        raise ServeError(
            f"{int((~true).sum())} served base sentences are not true of the recorded "
            "days of the place they name"
        )


def _private_chain(
    artifact: ModelArtifact,
    served: _Served,
    lon: npt.NDArray[np.float64],
    lat: npt.NDArray[np.float64],
    miles: float,
) -> _Rates | None:
    """The private schools' chain over private schools only, for the served schools (in
    their order), or ``None`` when the model holds no private counts."""
    if not artifact.private or not artifact.private_strengths:
        return None
    units = sorted(set(artifact.private) | {served.unit(i) for i in range(len(served.ids))})
    position = {unit: i for i, unit in enumerate(units)}
    owner = np.full(lon.shape[0], -1, dtype=np.int64)
    for i, school in enumerate(served.positions.tolist()):
        owner[school] = position[served.unit(i)]
    near = neighbors(lon, lat, owner, miles)
    entry = artifact.private
    found = {served.unit(i): i for i in range(len(served.ids))}
    states = [
        entry[u].state if u in entry else served.state[found[u]] if u in found else None
        for u in units
    ]
    places = make_places(
        units,
        region=[_region(state) for state in states],
        state=states,
        county=[entry[u].county if u in entry else None for u in units],
        neighbors={units[d]: [units[e] for e in es] for d, es in near.items()},
    )
    shape = (places.size, len(SITUATION_KEYS))
    y, n, yd, nd = (np.zeros(shape) for _ in range(4))
    for i, unit in enumerate(units):
        model = entry.get(unit)
        if model is None or model.y is None:
            continue
        y[i], n[i], yd[i], nd[i] = model.y, model.n, model.yd, model.nd
    rules = artifact.settings.rules(private=True)
    counts = level_counts(places, y, n)
    strengths = Strengths(
        cast("dict[Level, dict[Group, float]]", artifact.private_strengths["no_school"])
    )
    no_school = chain(counts, strengths, rules=rules)
    effective = no_school.situation[0] if no_school.situation.shape[0] else None
    delay = chain(
        level_counts(places, yd, nd),
        Strengths(cast("dict[Level, dict[Group, float]]", artifact.private_strengths["delay"])),
        rules=delay_rules(rules),
        effective=np.maximum(effective, 0) if effective is not None else None,
    )
    p, q = publish_rates(no_school.p, delay.p, rules.floor, rules.ceiling)
    named_y, named_n = named_counts(counts, no_school)
    whole = whole_weather(no_school, counts, None, np.zeros(len(SITUATION_KEYS), dtype=np.bool_))
    rows = np.array([position[served.unit(i)] for i in range(len(served.ids))], dtype=np.int64)
    return _Rates(
        p=p[rows],
        q=q[rows],
        own=no_school.own[rows],
        scope=no_school.scope[rows],
        effective=tuple(int(k) for k in effective)
        if effective is not None
        else (-1,) * len(SITUATION_KEYS),
        named_y=named_y[rows],
        named_n=named_n[rows],
        whole=whole[rows],
        thin=no_school.thin[rows],
    )


def counted_over_private(
    private: Sequence[int] | None, districts: Sequence[int]
) -> tuple[bool, ...]:
    """Per situation, whether a private school's rates come from the private chain (else the
    districts' around it), given each chain's effective situation per situation (``-1``: none
    backed): the private chain where it holds the situation itself; else the districts' where
    they do; else the private chain's fallback where it can be said truly
    (:func:`~snowlight.predict.why.sayable`), else the districts'."""

    def mine(k: int) -> bool:
        if private is None or private[k] < 0:
            return False
        if private[k] == k:
            return True
        if districts[k] == k:
            return False
        return sayable(SITUATIONS[k], SITUATIONS[private[k]])

    return tuple(mine(k) for k in range(len(districts)))


def _private_model(  # noqa: PLR0913 - the served schools, both chains and the model
    served: _Served,
    *,
    districts: _Rates,
    district_live: tuple[bool, ...],
    private: _Rates | None,
    artifact: ModelArtifact,
    near: Sequence[tuple[int, ...]],
    classed: Sequence[bool] = (),
) -> PrivateServe:
    """Each served private school's rates, per situation: the private chain's where private
    schools hold enough recorded days of the situation itself; else the districts' around it
    where the districts do (the day's own weather over another weather's private days: an
    extreme cold warning is counted over cold days, not private winter storm warning days);
    else whichever chain can say its fallback truly, the private one first."""
    rules = artifact.settings.rules(private=True)
    count = len(SITUATION_KEYS)
    of_private = counted_over_private(
        private.effective if private is not None else None, districts.effective
    )
    use = np.array(of_private, dtype=np.bool_)[None, :]

    def pick[T: np.generic](mine: npt.NDArray[T], theirs: npt.NDArray[T]) -> npt.NDArray[T]:
        return np.asarray(np.where(use, mine, theirs), dtype=theirs.dtype)

    mine = private if private is not None else districts
    rates = _Rates(
        p=pick(mine.p, districts.p),
        q=pick(mine.q, districts.q),
        own=pick(mine.own, np.zeros_like(districts.own)),
        scope=pick(mine.scope, districts.scope),
        effective=tuple(
            mine.effective[k] if of_private[k] else districts.effective[k] for k in range(count)
        ),
        named_y=pick(mine.named_y, districts.named_y),
        named_n=pick(mine.named_n, districts.named_n),
        whole=pick(mine.whole, districts.whole),
        thin=pick(mine.thin, districts.thin),
    )
    _check_true(rates, rules, classed)
    entry = artifact.private
    records = tuple(
        dict(entry[school].record) if school is not None and school in entry else {}
        for school in served.ids
    )
    return PrivateServe(
        positions=served.positions,
        time_zone=served.zones,
        neighbors=tuple(tuple(found[:MAX_SCHOOL_NEIGHBORS]) for found in near),
        p=rates.p,
        q=rates.q,
        own=rates.own,
        scope=rates.scope,
        of_private=of_private,
        effective=rates.effective,
        live=tuple(
            not of_private[k] and bool(district_live and district_live[rates.effective[k]])
            for k in range(count)
        ),
        records=records,
        named_y=rates.named_y,
        named_n=rates.named_n,
        known=sum(1 for school in served.ids if school is not None),
        thin=rates.thin,
        left_out=served.left_out,
        whole=rates.whole,
    )


def build_model(  # noqa: PLR0912, PLR0913, PLR0915 - the steps of one model, in order
    directory: DeployedDirectory,
    artifact: ModelArtifact,
    config: PredictConfig,
    zone_fallback: Callable[[float, float], str | None],
    learned: Learned | None = None,
    *,
    anchor: Anchor | None = None,
    full: Mapping[str, Mapping[str, FullRow]] | None = None,
    steps: bool = True,
    own: own_part.Parts | None = None,
    levels: Mapping[str, state_levels.StateCounts] | None = None,
) -> ServeModel:
    """Every deployed district's rates per situation (see the module docstring), and every
    private school's of the contiguous states (:class:`PrivateServe`).

    ``full``: each LEAID's complete records by class (records-mo,
    :func:`snowlight.predict.standing.full_records`), shown in the standing file's
    ``record_full`` and never read by a chance; ``None``: none.

    ``zone_fallback(lon, lat)`` gives the zone of a district the model does not know.
    ``learned`` adds what the live-read days taught: its anchored situations are counted over
    the live days, the archive giving relative propensities only (:func:`_anchored_counts`).
    ``anchor``: each storm-class situation (``live_score.classes``) is served from its class's
    level instead (:mod:`snowlight.predict.anchor`: capture-corrected priors, the district's
    exposure, the live labels, the plausibility pull), never from an archive closure share;
    the private schools take the same levels with no private offset. ``steps``: whether the
    standing file of the why's steps is built (never for a model no file names). ``own``: the
    deployed districts' own parts, which move the chance of a snow or ice alert day at the
    strengths of ``own_part:`` (:func:`_with_parts`); the model without them is kept beside it
    (:attr:`ServeModel.plain`). Where they fail a check, or fail at all, no part is in and
    ``part_error`` says why. ``None``: no part (every model but the served one). ``levels``: the
    records of the states whose own level is switched on for some of their days
    (``own_part.state_level``), which those days alone are served from (:func:`_with_levels`,
    :attr:`ServeModel.level_model`); where they fail a check, no state has one and
    ``level_error`` says why.

    Raises:
        ServeError: a deployed district has no time zone.
    """
    points = directory.points
    lon = points.lon_e6.astype(np.float64) * _E6
    lat = points.lat_e6.astype(np.float64) * _E6
    district = points.district.astype(np.int64)
    district[points.district == NO_DISTRICT] = -1
    deployed = directory.district_ids
    miles = config.serve.neighbor_miles
    near = neighbors(lon, lat, district, miles)
    served = _private_served(directory, artifact, lon, lat, zone_fallback)
    private_near = districts_near(lon, lat, district, served.positions, miles)
    # Each private school is also a district with no record of its own in the districts'
    # chain: the rates around it, for the situations private schools have too few days of.
    pseudo = [f"~{int(position):07d}" for position in served.positions.tolist()]
    leaids = sorted(set(deployed) | set(artifact.districts) | set(pseudo))
    entry = artifact.districts
    pseudo_place = {unit: (served.state[i], served.county[i]) for i, unit in enumerate(pseudo)}
    states = [
        pseudo_place[d][0]
        if d in pseudo_place
        else entry[d].state
        if d in entry
        else state_of_leaid(d)
        for d in leaids
    ]
    nearby = {deployed[d]: [deployed[e] for e in es] for d, es in near.items()}
    nearby.update({unit: [deployed[e] for e in private_near[i]] for i, unit in enumerate(pseudo)})
    places = make_places(
        leaids,
        region=[_region(state) for state in states],
        state=states,
        county=[
            pseudo_place[d][1] if d in pseudo_place else entry[d].county if d in entry else None
            for d in leaids
        ],
        neighbors=nearby,
    )
    size = places.size
    shape = (size, len(SITUATION_KEYS))
    y, n, yd, nd = (np.zeros(shape) for _ in range(4))
    for i, leaid in enumerate(places.districts):
        found = entry.get(leaid)
        if found is None or found.y is None:
            continue
        y[i], n[i], yd[i], nd[i] = found.y, found.n, found.yd, found.nd
    settings = artifact.settings
    rules = settings.rules()
    anchored = np.zeros(len(SITUATION_KEYS), dtype=np.bool_)
    ratios: dict[str, Floats] | None = None
    delay_ratios: dict[str, Floats] | None = None
    archive_counts: LevelCounts | None = None
    live_counts: LevelCounts | None = None
    if learned is not None and learned.anchored:
        archive = (y, n, yd, nd)
        anchored, (y, n, yd, nd) = _anchored_counts(places, learned, archive)
        archive_counts = level_counts(places, archive[0], archive[1])
        live_y, live_n = _live_counts(places, learned)
        live_counts = level_counts(places, live_y, live_n)
        ratios = _ratios(
            archive_counts,
            _strengths(artifact, "no_school"),
            rules,
            anchored,
        )
        delay_ratios = _ratios(
            level_counts(places, archive[2], archive[3]),
            _strengths(artifact, "delay"),
            delay_rules(rules),
            anchored,
        )
    counts = level_counts(places, y, n)
    no_school = chain(counts, _strengths(artifact, "no_school"), rules=rules, ratios=ratios)
    if (no_school.situation < 0).any():
        raise ServeError("a situation has no labeled days to publish from, nor a fallback")
    if no_school.situation.shape[0]:
        for k, target in enumerate(no_school.situation[0]):
            if not sayable(SITUATIONS[k], SITUATIONS[int(target)]):
                raise ServeError(
                    f"{SITUATIONS[k].key} cannot be said over {SITUATIONS[int(target)].key}"
                )
    delay = chain(
        level_counts(places, yd, nd),
        _strengths(artifact, "delay"),
        rules=delay_rules(rules),
        effective=no_school.situation[0] if no_school.situation.shape[0] else None,
        ratios=delay_ratios,
    )
    position = places.position()
    rows = np.array([position[d] for d in deployed], dtype=np.int64)
    p_rate = np.array(no_school.p, dtype=np.float64)
    q_rate = np.array(delay.p, dtype=np.float64)
    own_rate = np.array(no_school.own, dtype=np.bool_)
    classed, standing, plausible, tropical, unit_rates, units = _classed_rates(
        anchor,
        places,
        states,
        frozenset(pseudo),
        rows,
        (p_rate, q_rate, own_rate),
        Grid(settings.floor, settings.ceiling),
        _on_top(
            anchor,
            places.size,
            rows,
            deployed,
            config,
            settings,
            _levels_at_most(anchor, places, states, rows, deployed, config, settings, levels),
        ),
    )
    # A state's own record of its alert days (model.alert_levels) in place of its districts'
    # class levels: each class's first days, and the advisory's later days, whose situation is
    # its own (the forecast moves them as any advisory day); later days of the other classes
    # are served from the record by forecast_file.
    alert_record, record_check = alert_records(
        deployed,
        q_rate[rows],
        config,
        settings,
        anchor,
        unit_rates.p[rows] if unit_rates is not None else np.zeros((len(deployed), len(CLASSES))),
        np.array(
            [
                anchor.exposure.of(unit.leaid, unit.county)[0] or (np.nan,) * len(CLASSES)
                for unit in (units[r] for r in rows.tolist())
            ],
            dtype=np.float64,
        ).reshape(len(deployed), len(CLASSES))
        if anchor is not None and units
        else np.full((len(deployed), len(CLASSES)), np.nan),
    )
    # The class levels before the record, which a no-alert day's raise is still capped at.
    class_rate = np.array(p_rate, copy=True) if alert_record else None
    for index, by_day in alert_record.items():
        for (weather, later), level in by_day.items():
            situation = Situation.of(WeatherClass(weather), later)
            if situation.after == later:
                p_rate[rows[index], SITUATION_POSITION[situation.key]] = level.level
    p, q = publish_rates(p_rate, q_rate, settings.floor, settings.ceiling)
    named_y, named_n = named_counts(counts, no_school)
    whole = whole_weather(
        no_school, archive_counts if archive_counts is not None else counts, live_counts, anchored
    )
    effective = tuple(
        k if classed[k] else int(target)
        for k, target in enumerate(
            no_school.situation[0] if no_school.situation.shape[0] else range(len(SITUATION_KEYS))
        )
    )
    flags = tuple(bool(value) for value in classed)
    # The chain names a place only when its share is true; check it again on the served
    # neighbors and the published (floored) chance, so a false base sentence never ships.
    _check_true(
        _Rates(p[rows], q[rows], own_rate[rows], no_school.scope[rows], effective,
               named_y[rows], named_n[rows], whole[rows]),
        rules,
        flags,
    )  # fmt: skip
    zones: list[str] = []
    eligible: list[npt.NDArray[np.int64]] = []
    by_district = _schools_by_district(district, len(deployed))
    open_flags = (points.kind & (PRIVATE | CHARTER | VIRTUAL)) == 0
    mixed = np.zeros(len(deployed), dtype=np.bool_)
    for index, leaid in enumerate(deployed):
        schools = by_district[index]
        mine = schools[open_flags[schools]] if schools.size else schools
        eligible.append(mine if mine.size else schools)
        mixed[index] = 0 < mine.size < schools.size
        zone = entry[leaid].time_zone if leaid in entry else None
        if zone is None and schools.size:
            zone = zone_fallback(float(lon[schools[0]]), float(lat[schools[0]]))
        if zone is None:
            raise ServeError(f"district {leaid} has no time zone")
        zones.append(zone)
    live = tuple(bool(value) for value in anchored)
    counties = places_county(places)
    climate_places = [(places.districts[r], counties[r], _region(states[r])) for r in rows.tolist()]
    usual_cause = np.full((rows.size, len(SITUATION_KEYS)), -1, dtype=np.int8)
    recorded = np.zeros(rows.size, dtype=np.bool_)
    recorded[sorted(alert_record)] = True

    def before_line(table: Floats) -> Floats | None:
        """The deployed districts' levels as they would be without the cold start's line."""
        if unit_rates is None or unit_rates.before is None:
            return None
        return _before_line(table, unit_rates, unit_rates.before)[rows]

    usual_snow, snow_usual, adjust_check = _usual_snow(
        anchor,
        p[rows],
        climate_places,
        zones,
        Grid(settings.floor, settings.ceiling),
        usual_cause,
        recorded if alert_record else None,
        before_line(p),
    )
    at_class: _AtClass | None = None
    if class_rate is not None:
        # The same solve at the class levels: where a state's record serves, a no-alert day's
        # raise is still capped at the advisory chance the class gives (the record moves no day
        # with no alert class). The record never turns the forecast's adjustment on or off for
        # the nation: where the national check passes with it and not without it (or the other
        # way), the class levels serve and no district takes the record.
        class_p, class_q = publish_rates(class_rate, q_rate, settings.floor, settings.ceiling)
        class_cause = np.full((rows.size, len(SITUATION_KEYS)), -1, dtype=np.int8)
        class_usual, class_alone, class_check = _usual_snow(
            anchor,
            class_p[rows],
            climate_places,
            zones,
            Grid(settings.floor, settings.ceiling),
            class_cause,
            None,
            before_line(class_p),
        )
        if _failing(adjust_check) != _failing(class_check):
            alert_record = {}
            if record_check is not None:
                record_check = replace(record_check, failing=(*record_check.failing, ADJUST_CLAUSE))
            p, q, p_rate = class_p, class_q, class_rate
            usual_snow, snow_usual, adjust_check = class_usual, class_alone, class_check
            usual_cause = class_cause
        else:
            at_class = _AtClass(
                class_p[rows], class_q[rows], class_rate[rows], class_usual, class_alone,
                class_cause, class_check,
            )  # fmt: skip
    private = None
    if served.positions.size:
        prow = np.array([position[unit] for unit in pseudo], dtype=np.int64)
        around = _Rates(
            p=p[prow],
            q=q[prow],
            own=np.zeros((prow.size, len(SITUATION_KEYS)), dtype=np.bool_),
            scope=no_school.scope[prow],
            effective=effective,
            named_y=named_y[prow],
            named_n=named_n[prow],
            whole=whole[prow],
            thin=no_school.thin[prow],
        )
        private = _private_model(
            served,
            districts=around,
            district_live=live,
            private=_private_chain(artifact, served, lon, lat, miles),
            artifact=artifact,
            near=private_near,
            classed=flags,
        )
        if classed.any():
            private = _classed_private(private, p[prow], q[prow], classed, tropical[prow])
    # The states' own levels (state_levels) and the districts' own parts (own_part), last and
    # beside it: everything above is what it was.
    before = _AtClass(
        p[rows], q[rows], p_rate[rows], usual_snow, snow_usual, usual_cause, adjust_check
    )
    with_levels: _WithLevels | None = None
    level_error: str | None = None
    if levels and anchor is not None and unit_rates is not None and usual_snow.size:
        try:
            with_levels = _with_levels(
                anchor, before, q_rate[rows], unit_rates.p[rows], alert_record, climate_places,
                zones, Grid(settings.floor, settings.ceiling), levels, config.own_part,
                None if unit_rates.before is None else unit_rates.before.p[rows],
            )  # fmt: skip
        except Exception as error:  # a level never darkens a pass: the class's is served
            level_error = f"{type(error).__name__}: {error}"[:200]
    with_parts: _WithParts | None = None
    level_parts: _WithParts | None = None
    part_error: str | None = None
    if own is not None and anchor is not None and usual_snow.size:
        try:
            with_parts = _with_parts(
                anchor, before, q_rate[rows], alert_record, climate_places, zones,
                Grid(settings.floor, settings.ceiling), own, config.own_part,
            )  # fmt: skip
            if with_levels is not None:
                level_parts = _with_parts(
                    anchor, with_levels.at, q_rate[rows], {**alert_record, **with_levels.cells},
                    climate_places, zones, Grid(settings.floor, settings.ceiling),
                    own.only(with_levels.cells), config.own_part, with_levels.own,
                )  # fmt: skip
        except Exception as error:  # a part never darkens a pass: today's chance is served
            with_parts = level_parts = None
            part_error = f"{type(error).__name__}: {error}"[:200]
    standing_built: standing_file.Built | None = None
    steps_error: str | None = None
    if steps and anchor is not None and unit_rates is not None and classed.any():
        steps_p, steps_usual, steps_alone = _class_columns(
            alert_record, rows, p, usual_snow, snow_usual
        )
        if with_parts is not None:
            shown = np.array(p, copy=True)
            shown[rows] = with_parts.at.p
            steps_p, steps_usual, steps_alone = _class_columns(
                with_parts.alert_record, rows, shown, with_parts.at.usual_snow,
                with_parts.at.snow_usual,
            )  # fmt: skip
        try:
            steps_anchor, steps_rates = anchor.at_class_levels(unit_rates)
            if unit_rates.before is not None:
                steps_p = _before_line(steps_p, unit_rates, unit_rates.before, ("cold",))
            standing_built = _steps(
                steps_anchor, steps_rates, units, rows, position, pseudo, served, artifact,
                deployed, mixed, eligible, climate_places, zones, steps_p, steps_usual, steps_alone,
                settings, directory, full or {},
            )  # fmt: skip
        except Exception as error:  # the why's steps only: never the chances
            steps_error = f"{type(error).__name__}: {error}"[:200]
    after = after_records(
        deployed, q_rate[rows][:, SITUATION_POSITION["none_after"]], config, settings
    )
    starts = (
        None if anchor is None or unit_rates is None else cold_starts(anchor, unit_rates, units)
    )
    if starts is not None and private is not None:
        private = replace(
            private, cold=starts.take(np.array([position[u] for u in pseudo], dtype=np.int64))
        )
    model = ServeModel(
        directory=directory,
        artifact=artifact,
        time_zone=tuple(zones),
        neighbors=tuple(near.get(i, ()) for i in range(len(deployed))),
        eligible=tuple(eligible),
        p=p[rows],
        q=q[rows],
        q_rate=q_rate[rows],
        p_rate=p_rate[rows],
        own=own_rate[rows],
        scope=no_school.scope[rows],
        effective=effective,
        known=sum(1 for d in deployed if d in entry),
        records=tuple(_records(entry, learned, d) for d in deployed),
        named_y=named_y[rows],
        named_n=named_n[rows],
        anchored=live,
        private=private,
        whole=whole[rows],
        thin=np.where(classed[None, :], False, no_school.thin[rows]),
        classed=flags if classed.any() else (),
        standing=standing[rows],
        anchor=anchor,
        usual=tuple(
            plausible.levels[klass] if (klass := anchor.class_of(s.key)) is not None else 0.0
            for s in SITUATIONS
        )
        if anchor is not None and plausible is not None
        else (),
        plausible=plausible,
        tropical=tropical[rows],
        usual_snow=usual_snow,
        snow_usual=snow_usual,
        adjust_check=adjust_check,
        usual_cause=usual_cause,
        steps=standing_built,
        steps_error=steps_error,
        after_record=after,
        after_high=high_rule(
            deployed, q_rate[rows][:, SITUATION_POSITION["none_after"]], config, settings
        ),
        days_off_record=days_off_records(
            deployed, q_rate[rows][:, SITUATION_POSITION["none"]], config, settings
        ),
        alert_record=alert_record,
        record_check=record_check,
        cold=None if starts is None else starts.take(rows),
    )
    if at_class is not None:
        model.class_model = replace(
            model,
            p=at_class.p,
            q=at_class.q,
            p_rate=at_class.p_rate,
            usual_snow=at_class.usual_snow,
            snow_usual=at_class.snow_usual,
            usual_cause=at_class.cause,
            adjust_check=at_class.check,
            alert_record={},
            record_check=None,
        )
    model.part_error, model.level_error = part_error, level_error
    if with_levels is not None:
        model.level_model = replace(
            _at(model, with_levels.at),
            alert_record=with_levels.cells,
            own_level=True,
            class_model=None,
            steps=None,
        )
        model.level_note = with_levels.note
    if with_parts is None:
        return model
    moved = replace(
        _at(model, with_parts.at),
        alert_record=with_parts.alert_record,
        plain=model,
        numbered=with_parts.numbered,
        part_note=with_parts.note,
    )
    if level_parts is not None and with_levels is not None and model.level_model is not None:
        moved.level_model = replace(
            _at(model.level_model, level_parts.at),
            alert_record={i: level_parts.alert_record[i] for i in with_levels.cells},
            plain=model.level_model,
        )
        moved.part_note = f"{with_parts.note}; on the states' own levels, {level_parts.note}"
    if standing_built is not None:
        try:
            moved.steps = standing_file.with_history(standing_built, *_history(moved))
        except Exception as error:  # the why's steps only: never the chances
            moved.steps, moved.steps_error = None, f"{type(error).__name__}: {error}"[:200]
    return moved


def _at(model: ServeModel, at: "_AtClass") -> ServeModel:
    """``model`` with these rates of its deployed districts."""
    return replace(
        model,
        p=at.p,
        q=at.q,
        p_rate=at.p_rate,
        usual_snow=at.usual_snow,
        snow_usual=at.snow_usual,
        usual_cause=at.cause,
        adjust_check=at.check,
    )


HISTORY_DAY: Final = date(2026, 1, 7)
"""A day a state's record counts: the rows of a district's own history are worked out on it."""
HISTORY_WEATHER: Final = (WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING, WeatherClass.ICE)
"""The kinds of day a row of it names; a blizzard's and a lake effect snow warning's are the last
one's (one class level, one move)."""


def _history(
    model: ServeModel,
) -> tuple[list[tuple[int, int, int, int, int, int, int]], npt.NDArray[np.int64]]:
    """What each district's own part adds to the start of its days, in the points the pass
    publishes (the standing file's ``history``), by the pass's own rule for the morning after its
    own day without school (:func:`served_from`); and the starts, for the file's guard."""
    plain = model.plain
    if plain is None:
        raise ValueError("no part is in")

    def points(of: ServeModel, index: int, weather: WeatherClass, after: bool) -> int:
        kept = of.alert_record.get(index, {}).get((int(weather), after))
        k = SITUATION_POSITION[Situation.of(weather, after).key]
        return percent(float(of.p[index, k]) if kept is None else kept.p)

    alike = [SITUATION_POSITION[key] for key in ("ice", "blizzard", "lake_snow")]
    if not all(np.array_equal(model.p[:, k], model.p[:, alike[0]]) for k in alike):
        raise ValueError("the warnings of one class start from different chances")
    rows: list[tuple[int, int, int, int, int, int, int]] = []
    for index in range(len(model.p)):
        found: list[int] = []
        for weather in HISTORY_WEATHER:
            for after in (False, True):
                serving = served_from(model, index, HISTORY_DAY, weather, after=after)
                bare = served_from(plain, index, HISTORY_DAY, weather, after=after)
                found.append(
                    points(serving, index, weather, after) - points(bare, index, weather, after)
                )
        if any(found):
            one, two, three, four, five, six = found
            rows.append((index, one, two, three, four, five, six))
    starts = np.column_stack(
        [
            np.asarray(np.round(100 * model.p[:, k]), dtype=np.int64)
            for k in (OWN_COLUMNS[0], alike[0])
        ]
    )
    starts[sorted(model.alert_record), 0] = -1
    if model.level_model is not None:  # these start from their state's own level
        starts[model.level_model.first(WeatherClass.ADVISORY), 0] = -1
        starts[model.level_model.first(WeatherClass.ICE), 1] = -1
    return rows, starts


HALF_A_POINT: Final = 0.005
"""What rounding to the published hundredth moves a chance at most."""


def cold_starts(anchor: Anchor, rates: UnitRates, units: Sequence[Unit]) -> ColdStarts | None:
    """Where each unit's extreme cold warning days start (``None``: ``cold_start`` is off): a first
    day at the class's rate as the anchor gives it (the line, the live labels, a state set by hand,
    the limit a winter), and the day after a closing on its own line, moved as far on the log-odds
    as those moved the first. The first is kept before its rounding (the published hundredth where
    the limit lowered it), so that a run of cold days falls from the line's own number. A district
    whose state's own record serves its cold days, and a unit whose cold days a winter are not
    known, take none."""
    line = anchor.settings.cold
    if line is None or rates.lined is None:
        return None
    j = CLASSES.index("cold")
    count = len(units)
    first, after = np.zeros(count), np.zeros(count)
    raw = rates.p if rates.raw is None else rates.raw
    usual = rates.p[:, j] if rates.before is None else rates.before.p[:, j]
    rests: list[Rests | None] = [None] * count
    made: dict[tuple[float, float, str | None], tuple[float, Rests]] = {}
    for i in np.flatnonzero(rates.lined).tolist():
        unit = units[i]
        days = anchor.exposure.of(unit.leaid, unit.county)[0]
        if days is None:
            continue
        said, unrounded = float(rates.p[i, j]), float(raw[i, j])
        first[i] = unrounded if abs(unrounded - said) <= HALF_A_POINT else said
        key = (days[j], float(first[i]), unit.state)
        if key not in made:
            moved = middle(key[1]) - line.first(days[j], unit.state)
            by_hand = unit.state in line.settings.by_hand
            made[key] = (
                share(line.after(days[j], unit.state) + moved),
                "winter" if by_hand else line.rests(days[j], unit.state),
            )
        after[i], rests[i] = made[key]
    return ColdStarts(line, first, after, usual, tuple(rests), np.full(count, rates.q[j]))


def with_earlier(
    model: ServeModel,
    anchor: Anchor | None,
    config: PredictConfig,
    zone_fallback: Callable[[float, float], str | None],
    learned: Learned | None = None,
) -> None:
    """Give ``model`` its model at the earlier levels (:attr:`ServeModel.earlier_model`): built
    once more by :func:`build_model` from ``anchor``
    (:func:`snowlight.predict.anchor_labels.earlier_anchor`) on the same directory, rates,
    learned file and time zones, with no standing file (no why names its levels). ``anchor``
    ``None``: nothing keeps other levels. It never raises: a build that fails leaves none and
    says why, and the pass serves."""
    if anchor is None:
        return
    try:
        model.earlier_model = build_model(
            model.directory, model.artifact, config, zone_fallback, learned, anchor=anchor,
            steps=False,
        )  # fmt: skip
    except Exception as error:  # nothing in the second model may darken a pass
        model.earlier_error = type(error).__name__


ADJUST_CLAUSE: Final = "the forecast adjustment's check"
""":class:`RecordCheck`'s failing clause where the national check of the forecast's adjustment
passes with the record and not without it, or the other way."""


@dataclass(frozen=True, slots=True)
class _AtClass:
    """A model's deployed rows at the class levels where a state's record serves."""

    p: Floats
    q: Floats
    p_rate: Floats
    usual_snow: Floats
    snow_usual: Floats
    cause: npt.NDArray[np.int8]
    check: "AdjustCheck | None"


OWN_COLUMNS: Final = tuple(
    SITUATION_POSITION[key]
    for key in ("advisory", "advisory_after", "snow_warning", "ice", "blizzard", "lake_snow")
)
"""The situations a district's own part moves: a winter snow or ice alert's. Never a cold or a
tropical day, never one with no alert."""
OWN_KINDS: Final[tuple[own_part.Kind, ...]] = (
    *("advisory", "advisory"),
    *("warning", "warning", "warning", "warning"),
    "warning",
)
""":data:`OWN_COLUMNS`' kinds, and that of the one level that is no situation of its own: a state
record's storm warning day right after a day without school (``alert_record``)."""
OWN_WARNINGS: Final = (
    WeatherClass.SNOW_WARNING,
    WeatherClass.ICE,
    WeatherClass.BLIZZARD,
    WeatherClass.LAKE_SNOW,
)
"""The storm warnings of :data:`OWN_COLUMNS`: one class, one level."""
OWN_LATER: Final = (int(WeatherClass.SNOW_WARNING), True)
OWN_CLOSE: Final = 0.001
"""How far a state's average may move with its districts' parts, in chance: .1 point."""
OWN_TURNS: Final = 24
"""How often the parts are worked out again without the districts that lost the forecast to them."""
NO_USUAL: Final = 9
SILENT: Final = (4, NO_USUAL)
"""Why (``usual_cause``) a district's day keeps its level whatever the forecast says: with the
forecast in them its days come over ``district_max`` (4), or no usual snow fits the level
(:data:`NO_USUAL`: an advisory day so near the district's storm warning day that its days can't
average it, as none of them may go over the warning day's chance for the same snow)."""
LEVEL_STEP: Final = 0.01
"""How far a state's own level goes back toward the class's at a time, where no usual snow fits
it."""


@dataclass(frozen=True, slots=True)
class _WithParts:
    """A model's deployed rows with the districts' own parts in them."""

    at: _AtClass
    alert_record: dict[int, dict[tuple[int, bool], AlertLevel]]
    note: str
    numbered: npt.NDArray[np.bool_]
    """The districts with a number of their own (:attr:`ServeModel.numbered`)."""


def _days_a_winter(anchor: Anchor, places: Sequence[forecast_adjust.Place]) -> Floats:
    """(districts, classes): each one's days of a class a winter, NaN where not known."""
    return np.array(
        [
            anchor.exposure.of(leaid, county)[0] or (np.nan,) * len(CLASSES)
            for leaid, county, _ in places
        ],
        dtype=np.float64,
    ).reshape(len(places), len(CLASSES))


def _level_days(
    anchor: Anchor,
    p: Floats,
    later: Floats,
    record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]],
) -> Floats:
    """(districts, classes): each class's chance a day, as the national check counts it
    (:func:`_usual_snow`): its highest situation. A district on its state's record counts first
    and later days by the record's own days of each (``later``: its later storm warning days'
    chance): for a storm warning where that is more than its highest, unless its state's own level
    is every warning's (:func:`_own_levels`)."""
    found = np.zeros((p.shape[0], len(CLASSES)))
    recorded = np.zeros(p.shape[0], dtype=np.bool_)
    recorded[sorted(record)] = True
    for k, situation in enumerate(SITUATIONS):
        klass = anchor.class_of(situation.key)
        if klass is not None:
            j = CLASSES.index(klass)
            counted = ~recorded if situation.after else np.ones(p.shape[0], dtype=np.bool_)
            found[:, j] = np.where(counted, np.maximum(found[:, j], p[:, k]), found[:, j])
    advisory, after = SITUATION_POSITION["advisory"], SITUATION_POSITION["advisory_after"]
    for weather, first, second, j in (
        (WeatherClass.ADVISORY, p[:, advisory], p[:, after], CLASSES.index("advisory")),
        (WeatherClass.SNOW_WARNING, p[:, OWN_COLUMNS[2]], later, CLASSES.index("warning")),
    ):
        for index, mine in record.items():
            one, two = mine.get((int(weather), False)), mine.get((int(weather), True))
            if one is not None and two is not None:
                share = first[index] * one.days + second[index] * two.days
                share /= one.days + two.days
                whole = weather is WeatherClass.ADVISORY or (int(WeatherClass.ICE), False) in mine
                found[index, j] = share if whole else max(found[index, j], share)
    return found


class _Bounds:
    """What the districts' parts may not break (:class:`snowlight.predict.own_part.Limit`), and
    each class's chance a day with them. ``level``: the chances they start from (districts by
    :data:`OWN_KINDS`, NaN where a district has no such day)."""

    def __init__(
        self,
        anchor: Anchor,
        p: Floats,
        alert_record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]],
        days: Floats,
    ) -> None:
        self.anchor, self.p, self.record = anchor, p, alert_record
        self.known = np.nan_to_num(days)
        self.level = np.full((p.shape[0], len(OWN_KINDS)), np.nan)
        for column, k in enumerate(OWN_COLUMNS):
            if anchor.class_of(SITUATION_KEYS[k]) == OWN_KINDS[column]:
                self.level[:, column] = p[:, k]
        for index, mine in alert_record.items():
            if OWN_LATER in mine:
                self.level[index, -1] = mine[OWN_LATER].p
        self.here = np.isfinite(self.level)
        most = anchor.settings.plausibility.district_max
        self.most = np.maximum((self.known * self.by_class(self.level)).sum(axis=1), most)
        self.orderly = [self.level[:, c] <= self._lowest(self.level, c) for c in (0, 1)]

    def by_class(self, p: Floats) -> Floats:
        """(districts, classes): a class's chance a day with these chances in it."""
        found = np.array(self.p, copy=True)
        for column, k in enumerate(OWN_COLUMNS):
            found[:, k] = np.where(self.here[:, column], p[:, column], found[:, k])
        return _level_days(self.anchor, found, p[:, -1], self.record)

    def _lowest(self, p: Floats, advisory: int) -> Floats:
        """Each district's lowest winter warning day, which its ``advisory`` day is not over; for
        a day after one without school (1), a record's own such storm warning day's."""
        found = p[:, 2:-1].copy()
        if advisory == 1:
            found[:, 0] = np.where(self.here[:, -1], p[:, -1], found[:, 0])
        return np.asarray(np.where(np.isfinite(found), found, np.inf).min(axis=1))

    def over(self, p: Floats) -> npt.NDArray[np.bool_]:
        """The districts these chances are too high for, and were not without the part."""
        found = (self.known * self.by_class(p)).sum(axis=1) > self.most + 1e-9
        for c in (0, 1):
            high = p[:, c] > self._lowest(p, c) + 1e-9
            found |= self.orderly[c] & self.here[:, c] & high
        return np.asarray(found)


@dataclass(frozen=True, slots=True)
class _WithLevels:
    """A model's deployed rows with the states' own levels in them."""

    at: _AtClass
    cells: dict[int, dict[tuple[int, bool], AlertLevel]]
    """By district of a state with one: each class it is switched on for, both kinds of day."""
    own: npt.NDArray[np.bool_]
    """(districts, :data:`OWN_KINDS`): the levels that are a state's own."""
    note: str


def _own_levels(  # noqa: PLR0913, PLR0917 - the districts, their rates and the states' records
    leaids: Sequence[str],
    q_rate: Floats,
    class_p: Floats,
    grid: Grid,
    levels: Mapping[str, state_levels.StateCounts],
    switched: Mapping[str, Mapping[LevelClass, Sequence[LevelDay]]],
    usual: Floats | None = None,
) -> tuple[dict[int, dict[tuple[int, bool], AlertLevel]], list[str]]:
    """The districts of the states whose own level is switched on for a class, each with its
    first and its later days' (:func:`snowlight.predict.state_levels.level_on`), and what they
    are in words for the log. A kind of day that is not switched on, or has too few storms, keeps
    the class's level (``on`` false). The class level a state's leans toward is the mean of its
    districts' own (``usual``: as they are without the cold start's line, where that holds some of
    them lower: it moves no state's level). An advisory day is never over the district's own storm
    warning day, whichever of the two that starts from (the class order)."""
    found: dict[int, dict[tuple[int, bool], AlertLevel]] = {}
    said: list[str] = []
    warned = int(WeatherClass.SNOW_WARNING)
    names = np.array([(state_of_leaid(leaid) or "").lower() for leaid in leaids], dtype=np.str_)
    for state, records in levels.items():
        rows = np.flatnonzero(names == state).tolist()
        # The warnings first: the advisories are held under them.
        for klass, kinds in sorted(switched.get(state, {}).items(), reverse=True):
            if not rows:
                continue
            j = CLASSES.index(klass)
            start = float((class_p if usual is None else usual)[rows, j].mean())
            days_of: tuple[tuple[bool, LevelDay], ...] = ((False, "first"), (True, "later"))
            own = {
                later: state_levels.level_on(records, klass, day, start) if day in kinds else None
                for later, day in days_of
            }
            if not any(own.values()):
                continue
            said += [
                f"{state} {klass} {'later' if later else 'first'} days "
                f"{100 * start:.0f}% to {100 * one.level:.0f}%"
                for later, one in own.items()
                if one is not None
            ]
            weathers = (WeatherClass.ADVISORY,) if klass == "advisory" else OWN_WARNINGS
            for later, one in own.items():
                days = records.counts[klass, "later" if later else "first"].days
                for weather in weathers:
                    k = SITUATION_POSITION[Situation.of(weather, later).key]
                    for index in rows:
                        level = float(class_p[index, j]) if one is None else one.level
                        if klass == "advisory" and one is not None:
                            above = found.get(index, {}).get((warned, later))
                            most = float(class_p[index, CLASSES.index("warning")])
                            level = min(level, most if above is None else above.level)
                        p, q = publish_rates(
                            np.array([level]), q_rate[index, k : k + 1], grid.floor, grid.ceiling
                        )
                        found.setdefault(index, {})[int(weather), later] = AlertLevel(
                            state=state_levels.postal(state),
                            weather=weather,
                            later=later,
                            level=level,
                            p=float(p[0]),
                            q=float(q[0]),
                            q_rate=float(q_rate[index, k]),
                            closed=level * days,
                            days=days,
                            on=one is not None,
                        )
    return found, said


def _fit_levels(  # noqa: PLR0913, PLR0917 - the model's rows and the levels to fit
    anchor: Anchor,
    plain: _AtClass,
    q_rate: Floats,
    cells: dict[int, dict[tuple[int, bool], AlertLevel]],
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    recorded: npt.NDArray[np.bool_],
) -> int:
    """The states' own levels (``cells``, in place) where the forecast can still move the day: one
    no usual snow fits (:data:`NO_USUAL`), where one fits the class's level, goes back toward that
    a point at a time until one does. A district would otherwise show the same chance for an inch
    of snow as for a foot. The storm warnings are one class with one level, so they go together.
    How many districts start nearer the class's level for it."""
    nearer: set[int] = set()
    wanted = sorted(cells)
    while wanted:
        p_rate = np.array(plain.p_rate[wanted], copy=True)
        firsts = [
            {
                SITUATION_POSITION[Situation.of(WeatherClass(weather), later).key]: cell
                for (weather, later), cell in cells[index].items()
                if cell.on and Situation.of(WeatherClass(weather), later).after == later
            }
            for index in wanted
        ]
        for row, mine in enumerate(firsts):
            for k, cell in mine.items():
                p_rate[row, k] = cell.level
        p, _ = publish_rates(p_rate, q_rate[wanted], grid.floor, grid.ceiling)
        cause = np.full(p.shape, -1, dtype=np.int8)
        _solve_usual(
            anchor, p, [places[i] for i in wanted], [zones[i] for i in wanted], grid, cause,
            recorded[wanted],
        )  # fmt: skip
        again: list[int] = []
        for row, (index, mine) in enumerate(zip(wanted, firsts, strict=True)):
            stuck = {
                anchor.class_of(SITUATION_KEYS[k])
                for k in mine
                if cause[row, k] == NO_USUAL and plain.cause[index, k] != NO_USUAL
            }
            for k, cell in mine.items():
                start = float(plain.p_rate[index, k])
                if anchor.class_of(SITUATION_KEYS[k]) not in stuck or cell.level == start:
                    continue
                step = LEVEL_STEP if start > cell.level else -LEVEL_STEP
                level = round(round(cell.level, 2) + step, 2)
                level = min(level, start) if step > 0 else max(level, start)
                rate, late = publish_rates(
                    np.array([level]), q_rate[index, k : k + 1], grid.floor, grid.ceiling
                )
                cells[index][int(cell.weather), cell.later] = replace(
                    cell, level=level, p=float(rate[0]), q=float(late[0]), closed=level * cell.days
                )
                if index not in again:
                    again.append(index)
        nearer.update(again)
        wanted = again
    return len(nearer)


def _with_levels(  # noqa: PLR0913, PLR0917 - the model's rows, the records and what is on
    anchor: Anchor,
    plain: _AtClass,
    q_rate: Floats,
    class_p: Floats,
    alert_record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]],
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    levels: Mapping[str, state_levels.StateCounts],
    settings: OwnPartSettings,
    usual: Floats | None = None,
) -> _WithLevels | None:
    """The model ``plain`` with the states' own levels in the place of the class's
    (:mod:`snowlight.predict.state_levels`) on the days they are switched on for, and each of
    their districts' usual snow solved again at them, so the forecast moves such a day as it
    moves any (:func:`_fit_levels`); ``None`` where none is on. Later days of a storm warning have
    no level of their own in the rates: they are served from the record as it is, as Missouri's are.

    A district that would come to more days without school a winter than ``district_max`` with it
    has no level of its state's: it keeps the class's, and every other its own. Then what the levels
    had to pass is asked again with them: the national clauses, which the class levels leave room
    for (:func:`_on_top`), and the forecast adjustment's own check.

    Raises:
        StateLevelError: a check fails (no state's own level is then served).
        OwnPartError: the forecast's check fails without them already.
    """
    cells, said = _own_levels(
        [leaid or "" for leaid, _, _ in places], q_rate, class_p, grid, levels,
        settings.state_level, usual,
    )  # fmt: skip
    days = _days_a_winter(anchor, places)
    mask, known = np.isfinite(days).all(axis=1), np.nan_to_num(days)
    rules = anchor.settings.plausibility
    kept = 0
    while True:
        if not cells:
            return None
        records = {**alert_record, **cells}
        recorded, mine_ = np.zeros((2, len(places)), dtype=np.bool_)
        recorded[sorted(records)] = True
        mine_[sorted(cells)] = True
        nearer = _fit_levels(anchor, plain, q_rate, cells, places, zones, grid, recorded)
        p_rate = np.array(plain.p_rate, copy=True)
        own = np.zeros((len(places), len(OWN_KINDS)), dtype=np.bool_)
        for index, mine in cells.items():
            for (weather, later), cell in mine.items():
                situation = Situation.of(WeatherClass(weather), later)
                if not cell.on:
                    continue
                if situation.after == later:
                    k = SITUATION_POSITION[situation.key]
                    p_rate[index, k] = cell.level
                    own[index, OWN_COLUMNS.index(k)] = True
                else:
                    own[index, -1] = True
        p, q = publish_rates(p_rate, q_rate, grid.floor, grid.ceiling)
        second = np.array(
            [records[i][OWN_LATER].p if OWN_LATER in records.get(i, {}) else np.nan
             for i in range(len(places))]
        )  # fmt: skip
        chance = _level_days(anchor, p, second, records)
        over = mask & mine_ & ((chance * known).sum(axis=1) > rules.district_max + 1e-9)
        if not over.any():
            break
        kept += int(over.sum())
        for index in np.flatnonzero(over).tolist():
            del cells[index]
    if failing := failing_clauses(chance, known, mask, rules):
        raise state_levels.StateLevelError(f"the national check fails: {', '.join(failing)}")
    solved, cause = _solved_again(anchor, plain, p, mine_, places, zones, grid, recorded)
    check = _hold_usual(anchor, solved, days, cause)
    if check.failing:
        raise state_levels.StateLevelError(
            f"the forecast's check fails with it: {', '.join(check.failing)}"
        )
    held = int((np.isin(cause, SILENT) & ~np.isin(plain.cause, SILENT)).any(axis=1).sum())
    return _WithLevels(
        _AtClass(p, q, p_rate, solved.usual, solved.alone, cause, check),
        cells,
        own,
        f"state levels: {len(cells):,} districts, {', '.join(said)}; {nearer:,} of them start"
        f" nearer the class level, so the forecast still moves them; {held:,} keep it whatever the"
        " forecast"
        + (f"; {kept:,} more keep the class level for the most days a winter" if kept else ""),
    )


def _with_parts(  # noqa: PLR0913, PLR0917 - the model's rows, the parts and what they may do
    anchor: Anchor,
    plain: _AtClass,
    q_rate: Floats,
    alert_record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]],
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    parts: own_part.Parts,
    settings: OwnPartSettings,
    own_level: npt.NDArray[np.bool_] | None = None,
) -> _WithParts | None:
    """The model ``plain`` with each district's own part in the level of its snow and ice alert
    days (:func:`snowlight.predict.own_part.moved`), and each one's usual snow solved again at
    its new level, so the forecast moves the day as it did before; ``None`` where no strength is
    on for any of them. ``own_level`` (districts, :data:`OWN_KINDS`): the levels of ``plain``
    that are a state's own.

    A raise is cut where a district would come to more days without school a winter than
    ``district_max``, or where its advisory day would come over its own warning day, unless it is
    so without the part. Then everything the levels had to pass is asked again: the national
    clauses, the forecast adjustment's, and each state's average.

    Raises:
        OwnPartError: a check fails (nothing of the part is then served).
    """
    size = plain.p.shape[0]
    recorded = np.zeros(size, dtype=np.bool_)
    recorded[sorted(alert_record)] = True
    days = _days_a_winter(anchor, places)
    bounds = _Bounds(anchor, plain.p, alert_record, days)
    level = bounds.level

    def published(p: Floats) -> Floats:
        return np.asarray(np.clip(np.round(p, 2), grid.floor, grid.ceiling))

    limit = own_part.Limit(over=bounds.over, published=published)
    t = np.array(parts.t, copy=True)
    for _turn in range(OWN_TURNS):
        moves = own_part.moved(
            level, replace(parts, t=t), settings, OWN_KINDS, limit, own_level=own_level
        )
        if not moves.shift:
            return None
        p_rate = np.array(plain.p_rate, copy=True)
        for column, k in enumerate(OWN_COLUMNS):
            p_rate[:, k] = np.where(moves.touched[:, column], moves.p[:, column], p_rate[:, k])
        p, q = publish_rates(p_rate, q_rate, grid.floor, grid.ceiling)
        solved, cause = _solved_again(
            anchor, plain, p, moves.touched.any(axis=1), places, zones, grid, recorded
        )
        check = _hold_usual(anchor, solved, days, cause)
        check = replace(check, capped=int((cause == 4).any(axis=1).sum()))  # noqa: PLR2004
        # A district whose own part alone takes the forecast out of its days (:data:`SILENT`) has no
        # part: the forecast says more.
        lost = (np.isin(cause, SILENT) & ~np.isin(plain.cause, SILENT)).any(axis=1)
        lost &= moves.touched.any(axis=1)
        if not lost.any():
            break
        t[lost] = np.nan
    else:
        raise own_part.OwnPartError("some districts still lose the forecast to their part")
    kept = replace(parts, t=t)
    _check_parts(moves, kept, level, check)
    after = published(moves.p)
    _check_nation(anchor, days, bounds.by_class(level), bounds.by_class(after))
    return _WithParts(
        _AtClass(p, q, p_rate, solved.usual, solved.alone, cause, check),
        _moved_record(alert_record, moves, grid),
        own_part.describe(moves, level, after, kept),
        np.isfinite(parts.t),
    )


def _solved_again(  # noqa: PLR0913, PLR0917 - the model, its new levels and who has one
    anchor: Anchor,
    plain: _AtClass,
    p: Floats,
    moved_rows: npt.NDArray[np.bool_],
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    recorded: npt.NDArray[np.bool_],
) -> tuple["_Solved", npt.NDArray[np.int8]]:
    """The usual snow of the districts whose level moved, solved at it, beside what ``plain`` has
    for every other: what one solve of them all gives (each district's is its own)."""
    rows = np.flatnonzero(moved_rows)
    cause = np.array(plain.cause, copy=True)
    mine = np.full((rows.size, cause.shape[1]), -1, dtype=np.int8)
    again = _solve_usual(
        anchor, p[rows], [places[i] for i in rows.tolist()], [zones[i] for i in rows.tolist()],
        grid, mine, recorded[rows] if recorded.any() else None,
    )  # fmt: skip
    cause[rows] = mine
    check = plain.check
    if check is None or check.failing or check.mean is None or check.level is None:
        raise own_part.OwnPartError("the forecast's check fails without it")
    found = _Solved(
        usual=np.array(plain.usual_snow, copy=True),
        alone=np.array(plain.snow_usual, copy=True),
        level=np.array(check.level, copy=True),
        mean=np.array(check.mean, copy=True),
    )
    found.usual[rows], found.alone[rows] = again.usual, again.alone
    # Its cold days count as they did: neither a part nor a state's own level moves them, and with
    # the cold start's line they count at the level before it (:func:`_as_before`).
    snow = [j for j, klass in enumerate(CLASSES) if klass != "cold"]
    found.level[np.ix_(rows, snow)] = again.level[:, snow]
    found.mean[np.ix_(rows, snow)] = again.mean[:, snow]
    return found, cause


def _check_nation(anchor: Anchor, days: Floats, before: Floats, after: Floats) -> None:
    """The levels' own national check (G6) with the parts in them: no clause may fail that is
    worse with them (``before`` and ``after``: each class's chance a day).

    Raises:
        OwnPartError: one does.
    """
    mask, known = np.isfinite(days).all(axis=1), np.nan_to_num(days)
    summary, was = implied_summary(after, known, mask), implied_summary(before, known, mask)
    failing = [
        clause
        for clause in failing_clauses(after, known, mask, anchor.settings.plausibility)
        if summary[clause] > was[clause] + 1e-9
    ]
    if failing:
        raise own_part.OwnPartError(f"the national check fails with it: {', '.join(failing)}")


def _check_parts(
    moves: own_part.Moved,
    parts: own_part.Parts,
    level: Floats,
    check: "AdjustCheck",
) -> None:
    """The parts leave each state's average where it was, on every kind of day, and the
    forecast's national check passes with them.

    Raises:
        OwnPartError: not so.
    """
    if check.failing:
        raise own_part.OwnPartError(
            f"the forecast's check fails with it: {', '.join(check.failing)}"
        )
    names = np.array(parts.state, dtype=np.str_)
    for state in moves.shift:
        for column, kind in enumerate(OWN_KINDS):
            mine = moves.touched[:, column] & (names == state) & ~parts.charter
            if not mine.any():
                continue
            change = float((moves.p[mine, column] - level[mine, column]).mean())
            if not abs(change) <= OWN_CLOSE:
                raise own_part.OwnPartError(
                    f"{state}'s average on {kind} days moves by {100 * change:+.2f} points"
                )


def _moved_record(
    record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]], moves: own_part.Moved, grid: Grid
) -> dict[int, dict[tuple[int, bool], AlertLevel]]:
    """A state's record of its alert days with its districts' own parts in it: the chance and
    the late start of each day the part moves; every other level is the record's own."""
    column_of = {
        (int(SITUATIONS[k].weather), SITUATIONS[k].after): column
        for column, k in enumerate(OWN_COLUMNS)
    } | {(int(weather), True): len(OWN_KINDS) - 1 for weather in OWN_WARNINGS}
    found: dict[int, dict[tuple[int, bool], AlertLevel]] = {}
    for index, mine in record.items():
        found[index] = dict(mine)
        for key, kept in mine.items():
            column = column_of.get(key)
            if column is None or not moves.touched[index, column]:
                continue
            level = float(moves.p[index, column])
            p, q = publish_rates(
                np.array([level]), np.array([kept.q_rate]), grid.floor, grid.ceiling
            )
            found[index][key] = replace(kept, level=level, p=float(p[0]), q=float(q[0]))
    return found


def _failing(check: "AdjustCheck | None") -> bool:
    return check is not None and bool(check.failing)


def _class_columns(
    alert_record: Mapping[int, Mapping[tuple[int, bool], AlertLevel]],
    rows: npt.NDArray[np.int64],
    p: Floats,
    usual_snow: Floats,
    snow_usual: Floats,
) -> tuple[Floats, Floats, Floats]:
    """The levels and usual snows the standing file reads (``p`` by place, the usual snows by
    deployed district), where a state's record serves: the warning class's columns there are
    its ice storm warning's, the warning days still served from the class (the record's snow
    warning days are its own). Elsewhere every warning situation shares one level."""
    if not alert_record:
        return p, usual_snow, snow_usual
    warning, ice = SITUATION_POSITION["snow_warning"], SITUATION_POSITION["ice"]
    picked = np.array(sorted(alert_record), dtype=np.int64)
    found_p = np.array(p, copy=True)
    found_p[rows[picked], warning] = p[rows[picked], ice]
    found: list[Floats] = []
    for table in (usual_snow, snow_usual):
        copied = np.array(table, copy=True)
        if copied.size:
            copied[picked, warning] = table[picked, ice]
        found.append(copied)
    return found_p, found[0], found[1]


def _before_line(
    p: Floats, rates: UnitRates, before: UnitRates, classes: Sequence[str] = CLASSES
) -> Floats:
    """``p`` (units by situation, as published) with these ``classes`` as they would be without the
    line extreme cold warning days start on (``before``, :attr:`UnitRates.before`): the cold days
    at their class level, and the few levels that the limit of closures a winter then holds no
    lower. A cell served from anything but its class (a state's own record) stays."""
    found = np.array(p, copy=True)
    for k, situation in enumerate(SITUATIONS):
        klass = CLASS_OF_WEATHER.get(int(situation.weather))
        if klass is None or klass not in classes:
            continue
        j = CLASSES.index(klass)
        moved = np.isclose(p[:, k], rates.p[:, j]) & ~np.isclose(before.p[:, j], rates.p[:, j])
        found[moved, k] = before.p[moved, j]
    return found


def _steps(  # noqa: PLR0913, PLR0917 - what build_model holds, in its order
    anchor: Anchor,
    unit_rates: UnitRates,
    units: list[Unit],
    rows: npt.NDArray[np.int64],
    position: Mapping[str, int],
    pseudo: list[str],
    served: _Served,
    artifact: ModelArtifact,
    deployed: tuple[str, ...],
    mixed: npt.NDArray[np.bool_],
    eligible: list[npt.NDArray[np.int64]],
    places: list[forecast_adjust.Place],
    zones: list[str],
    p: Floats,
    usual_snow: Floats,
    snow_usual: Floats,
    settings: Settings,
    directory: DeployedDirectory,
    full: Mapping[str, Mapping[str, FullRow]],
) -> standing_file.Built:
    """The standing file of the why's steps (:func:`snowlight.predict.standing.build`)."""
    return standing_file.build(
        standing_file.Inputs(
            anchor=anchor,
            rates=unit_rates,
            units=units,
            rows=rows,
            private_rows=np.array([position[unit] for unit in pseudo], dtype=np.int64),
            private_ids=served.ids,
            artifact=artifact,
            district_ids=deployed,
            mixed=mixed,
            one=np.array([found.size == 1 for found in eligible], dtype=np.bool_),
            places=places,
            zones=zones,
            p=p[rows],
            usual_snow=usual_snow,
            snow_usual=snow_usual,
            grid=Grid(settings.floor, settings.ceiling),
            full=full,
        ),
        directory.stamp,
        STANDING_TIME,
    )


STANDING_TIME: Final = datetime(2026, 1, 1, tzinfo=UTC)
"""The standing file's time as built: a pass sets its own when it writes the file (the stamp
leaves the time out)."""

ORDERED: Final = frozenset({"snow_warning", "lake_snow", "ice", "blizzard"})
"""The winter warning situations an advisory day's chance is never over for the same forecast
(the class order, PHYS-R3-S1; a tropical storm or hurricane warning's hazard is not the
snow)."""


@dataclass(frozen=True, slots=True)
class AdjustCheck:
    """G6 (Addendum A item 5) on the forecast adjustment (PHYS-R3-S3): the national implied
    closures a winter with the adjusted chances as published, averaged over each deployed
    district's days and mornings of each class (:func:`snowlight.predict.forecast_adjust.
    expected`), every clause asserted. Where one fails, the fewest districts are held back at
    their class levels that make it pass (:func:`_hold_back`); where nothing does, no district is
    adjusted (the class levels serve). The pass warns of both."""

    summary: Mapping[str, float]
    """:func:`snowlight.predict.anchor.implied_summary` of the adjusted means."""
    failing: tuple[str, ...]
    """The clauses that fail (:data:`snowlight.predict.anchor.CLAUSES` and ``district_max``)."""
    capped: int
    """Districts left unadjusted for ``district_max`` alone."""
    mean: Floats | None = field(default=None, compare=False, repr=False)
    """(districts, classes): the means the check judged (each class's adjusted mean, its level
    where not adjusted), kept for the trial's own check on C (stage 2)."""
    level: Floats | None = field(default=None, compare=False, repr=False)
    """(districts, classes): the class levels."""
    days: Floats | None = field(default=None, compare=False, repr=False)
    """(districts, classes): each district's exposure days a winter (NaN where not known)."""
    held_back: int = 0
    """Districts left unadjusted for the national clauses."""

    def line(self) -> str:
        """One log line."""
        said = self.summary
        text = (
            f"forecast adjustment plausibility: advisory mean "
            f"{said.get('advisory_mean', 0):.3f} p99 {said.get('advisory_p99', 0):.3f}, "
            f"advisory and warning mean {said.get('advisory_warning_mean', 0):.3f}, most "
            f"{said.get('district_max', 0):.2f}; {self.capped:,} districts at their class "
            f"levels for the most"
        )
        if self.held_back:
            text += f"; {self.held_back:,} more held back at them for the national limits"
        if self.failing:
            text += f"; FAILS {', '.join(self.failing)}: the class levels serve, no adjustment"
        return text


def _usual_snow(  # noqa: PLR0913, PLR0917 - each class's solve, then the check
    anchor: Anchor | None,
    p: Floats,
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    cause: npt.NDArray[np.int8] | None = None,
    recorded: npt.NDArray[np.bool_] | None = None,
    before: Floats | None = None,
) -> tuple[Floats, Floats, AdjustCheck | None]:
    """Each deployed district's usual snow per situation (:func:`snowlight.predict.
    forecast_adjust.usual_snow`): the forecast at which its adjusted chance is the situation's
    class level ``p``, calibrated on its own days of the class, solved for each distinct level
    (the situations of a class share one today, but each is solved at its own); NaN where a
    situation is not adjusted (the chain, cold, tropical, blizzard, no usual snow) and where
    the anchor carries no climate (empty: none adjusted).

    The plausibility check (G6) is held on the adjusted chances as published, averaged over
    each district's days (a class's days at its highest situation's average; for a district in
    ``recorded``, whose later days its state's record serves, the day after a closing left out:
    the record's share over all its days is held by :class:`RecordCheck`): a
    district whose days would then come to more closures a winter than ``district_max`` (and
    more than at its class levels) is not adjusted at all. Then every clause of G6 is asserted
    on the adjusted means (PHYS-R3-S3: the national advisory mean and p99, advisory and warning
    mean, and the most of any district); where one fails, the districts the adjustment adds the
    most closures to are held back at their class levels, as few as it takes (:func:`_hold_back`,
    :class:`AdjustCheck`). The class levels leave room for what the adjustment can add
    (:func:`_on_top`), so a level at a limit holds no district back.

    Also each one's usual snow alone (its ice days of the class taken as quiet,
    :func:`snowlight.predict.forecast_adjust.ice_as_quiet`), for the snow line's comparison
    only (PHYS-R2-S1). Each zone's even snow has its timing term in the solve
    (:func:`snowlight.predict.forecast_adjust.even_factor`, PHYS-R2-S2).

    ``cause``: where given (districts, situations), why each adjusted situation has no usual
    snow, in place: 0 it has one, 4 the district's days held out by ``district_max``, 5 its days
    held back for a national clause (or every district's, where nothing else helps), 8 no 9 PM
    forecasts of the class's days, 9 none balances them; -1 where the situation is not adjusted
    (the why's ``fc``)."""
    if anchor is None or anchor.climate is None or anchor.adjust is None:
        return np.zeros((0, 0)), np.zeros((0, 0)), None
    solved = _solve_usual(anchor, p, places, zones, grid, cause, recorded)
    days = _days_a_winter(anchor, places)
    held = (
        None
        if before is None
        else _as_before(anchor, solved, days, p, before, places, zones, grid, recorded)
    )
    check = _hold_usual(anchor, solved, days, cause, held)
    return solved.usual, solved.alone, check


def _as_before(  # noqa: PLR0913, PLR0917 - as _usual_snow
    anchor: Anchor,
    solved: "_Solved",
    days: Floats,
    p: Floats,
    before: Floats,
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    recorded: npt.NDArray[np.bool_] | None,
) -> npt.NDArray[np.bool_]:
    """What the cold start's line changes in :func:`_usual_snow`'s check (``before``: the levels
    without it). A cold day counts at the level it had (docs/predict.md, "Where an extreme cold
    warning day starts"), in place in ``solved``: its own start never takes the forecast from a
    district's snow days, nor gives it back. And the districts to hold out by ``district_max``
    whatever they come to now: the few whose snow days that limit holds lower for the line, where
    they were out before it."""
    kind = [anchor.class_of(situation.key) for situation in SITUATIONS]
    cold = [k for k, klass in enumerate(kind) if klass == "cold"]
    others = [k for k, klass in enumerate(kind) if klass not in {None, "cold"}]
    j = CLASSES.index("cold")
    moved = (before[:, cold] != p[:, cold]).any(axis=1)
    solved.level[moved, j] = solved.mean[moved, j] = before[np.ix_(moved, cold)].max(axis=1)
    held = np.zeros(p.shape[0], dtype=np.bool_)
    lower = np.flatnonzero((before[:, others] != p[:, others]).any(axis=1))
    if lower.size:
        picked = lower.tolist()
        was = _solve_usual(
            anchor, before[lower], [places[i] for i in picked], [zones[i] for i in picked], grid,
            None, None if recorded is None else recorded[lower],
        )  # fmt: skip
        held[lower] = was.over(days[lower], anchor.settings.plausibility.district_max)
    return held


@dataclass(frozen=True, slots=True, eq=False)
class _Solved:
    """:func:`_solve_usual`'s tables: each situation's usual snow and usual snow alone, and each
    class's level and its chance a day with the forecast in it (NaN: not known)."""

    usual: Floats
    alone: Floats
    level: Floats
    mean: Floats

    def over(self, days: Floats, limit: float) -> npt.NDArray[np.bool_]:
        """The districts whose days a winter (``days``, by class) come to more than ``limit``
        closures with the forecast, and to more than at their levels."""
        implied = np.nansum(days * self.mean, axis=1)
        return (implied > limit + 1e-9) & (implied > np.nansum(days * self.level, axis=1) + 1e-9)


def _solve_usual(  # noqa: PLR0913, PLR0917 - as _usual_snow
    anchor: Anchor,
    p: Floats,
    places: Sequence[forecast_adjust.Place],
    zones: Sequence[str],
    grid: Grid,
    cause: npt.NDArray[np.int8] | None,
    recorded: npt.NDArray[np.bool_] | None,
) -> _Solved:
    """:func:`_usual_snow` before its check: each district by itself, whatever the others are."""
    settings, climate = anchor.adjust, anchor.climate
    if settings is None or climate is None:
        raise ServeError("no usual snow is solved without a climate")
    found = np.full(p.shape, np.nan)
    alone = np.full(p.shape, np.nan)
    scale = np.array([climate.scale(zone) for zone in zones])
    factors = {zone: forecast_adjust.even_factor(zone, settings) for zone in set(zones)}
    even = np.array([factors[zone] for zone in zones])
    level = np.full((len(places), len(CLASSES)), -np.inf)
    mean = np.full((len(places), len(CLASSES)), -np.inf)
    counts: dict[str, Floats] = {}
    solved: dict[tuple[str, bytes], Floats] = {}
    snow_alone: dict[tuple[str, bytes], Floats] = {}
    # The warning class first: an advisory day is never over the same district's warning day
    # for the same forecast (the class order, PHYS-R3-S1), so its solve takes their chances.
    warned: list[Floats] = []
    order = sorted(
        range(len(SITUATIONS)),
        key=lambda k: anchor.class_of(SITUATIONS[k].key) != "warning",
    )
    for k in order:
        situation = SITUATIONS[k]
        klass = anchor.class_of(situation.key)
        if klass is None:
            continue
        j = CLASSES.index(klass)
        # A class's days at its highest situation's average. Where a state's record serves a
        # district's later days (model.alert_levels), the day after a closing is left out: the
        # record's check holds its share over all its days. Elsewhere every situation counts.
        counted = (
            ~recorded if recorded is not None and situation.after else np.ones(len(places), bool)
        )
        level[:, j] = np.where(counted, np.maximum(level[:, j], p[:, k]), level[:, j])
        ordered = klass == "warning" and situation.key in ORDERED
        if klass not in settings.classes or situation.key in forecast_adjust.SKIP:
            mean[:, j] = np.where(counted, np.maximum(mean[:, j], p[:, k]), mean[:, j])
            if ordered:
                warned.append(
                    np.broadcast_to(
                        p[:, k, None, None],
                        (len(places), forecast_adjust.CODES - 1, len(forecast_adjust.COLD_FEELS)),
                    )
                )
            continue
        if klass not in counts:
            counts[klass] = np.array(
                [climate.counts(klass, place, settings) for place in places]
            ).reshape(len(places), forecast_adjust.CODES - 1)
        most = (
            forecast_adjust.order_cap(p[:, k], warned)
            if klass == "advisory" and "warning" in settings.classes and warned
            else None
        )
        key = (klass, p[:, k].tobytes())
        if key not in solved:
            # The snow alone first (its ice days as quiet: the snow line's second bar,
            # PHYS-R2-S1), then the usual with its ice days. The snow term is NOT anchored at
            # the snow alone's (the lead's ruling of Nov 1, round 4 by hand: the anchor's flat
            # stretch let more snow lower the chance where ice is forecast; PHYS-R3-S1 (i) is a
            # documented limit until a total that stays monotone replaces it).
            snow_alone[key] = forecast_adjust.usual_snow(
                p[:, k],
                forecast_adjust.ice_as_quiet(counts[klass]),
                scale,
                klass,
                settings,
                even=even,
                most=most,
            )
            solved[key] = forecast_adjust.usual_snow(
                p[:, k],
                counts[klass],
                scale,
                klass,
                settings,
                even=even,
                alone=snow_alone[key] if settings.snow_amount else None,
                most=most,
            )
        usual = solved[key]
        # With ``snow_amount`` on, the snow alone's floor in the solve, as serving applies it.
        floor_at = snow_alone[key] if settings.snow_amount else None
        if ordered:
            warned.append(
                forecast_adjust.climate_chances(
                    p[:, k], usual, scale, klass, settings, even, floor_at
                )
            )
        days = forecast_adjust.expected(
            p[:, k],
            counts[klass],
            scale,
            usual,
            klass,
            settings,
            grid.floor,
            grid.ceiling,
            even=even,
            alone=floor_at,
            most=most,
        )
        mean[:, j] = np.where(counted, np.maximum(mean[:, j], days), mean[:, j])
        found[:, k] = usual
        alone[:, k] = np.where(np.isfinite(usual), snow_alone[key], np.nan)
        if cause is not None:
            empty = counts[klass].sum(axis=1) <= 0
            cause[:, k] = np.where(np.isfinite(usual), 0, np.where(empty, 8, 9))
    level = np.where(np.isfinite(level), level, np.nan)
    mean = np.where(np.isfinite(mean), mean, np.nan)
    return _Solved(found, alone, level, mean)


def _hold_usual(
    anchor: Anchor,
    solved: _Solved,
    days: Floats,
    cause: npt.NDArray[np.int8] | None,
    held: npt.NDArray[np.bool_] | None = None,
) -> AdjustCheck:
    """:func:`_usual_snow`'s check on what it solved, in place: a district held out by
    ``district_max`` (``held``: these too), and those held back for a national clause
    (:func:`_hold_back`)."""
    found, alone, level, mean = solved.usual, solved.alone, solved.level, solved.mean
    over = solved.over(days, anchor.settings.plausibility.district_max)
    if held is not None:
        over |= held
    found[over, :] = np.nan
    alone[over, :] = np.nan
    back, check = _hold_back(
        anchor, np.where(over[:, None], level, mean), level, days, int(over.sum())
    )
    found[back, :] = np.nan
    alone[back, :] = np.nan
    if cause is not None:
        cause[over[:, None] & (cause >= 0)] = 4
        cause[back[:, None] & (cause >= 0)] = 5
    return check


def _hold_back(
    anchor: Anchor, mean: Floats, level: Floats, days: Floats, capped: int
) -> tuple[npt.NDArray[np.bool_], AdjustCheck]:
    """The districts held back at their class levels so that every national clause holds on the
    adjusted means (:func:`_adjust_check`), and the check as they are then served: none where it
    passes. The districts whose closures a winter the adjustment raises the most go first (the
    larger of its advisory and its advisory and warning closures over the same at their levels;
    alike, in the directory's order), as few of them as it takes; where ``advisory_p99`` alone
    fails, those over that limit before any other. The rest keep the forecast.

    With every district it raises held back no clause can come to more than the levels do. Should
    one fail even so, every district is held (the last resort) and the check names the clause."""
    none = np.zeros(mean.shape[0], dtype=np.bool_)
    check = _adjust_check(anchor, mean, level, days, capped)
    if not check.failing:
        return none, check
    j, k = CLASSES.index("advisory"), CLASSES.index("warning")
    more = np.nan_to_num((mean - level) * days)
    most = np.maximum(more[:, j], more[:, j] + more[:, k])
    tries = [most > 0]
    if check.failing == ("advisory_p99",):
        limit = anchor.settings.plausibility.advisory_p99
        tries.insert(0, (most > 0) & (np.nan_to_num(mean[:, j] * days[:, j]) > limit))
    for raised in tries:
        order = np.argsort(np.where(raised, -most, 0.0), kind="stable")[: int(raised.sum())]

        def first(
            count: int, order: npt.NDArray[np.int64] = order
        ) -> tuple[npt.NDArray[np.bool_], AdjustCheck]:
            held = none.copy()
            held[order[:count]] = True
            served = np.where(held[:, None], level, mean)
            return held, _adjust_check(anchor, served, level, days, capped)

        low, high = 0, order.size
        held, found = first(high)
        if found.failing:
            continue
        while high - low > 1:
            middle = (low + high) // 2
            fewer = first(middle)
            if fewer[1].failing:
                low = middle
            else:
                high, (held, found) = middle, fewer
        return held, replace(found, held_back=high)
    return ~none, check


def _adjust_check(
    anchor: Anchor, mean: Floats, level: Floats, days: Floats, capped: int
) -> AdjustCheck:
    """Every G6 clause on the adjusted means (districts by class: a class not adjusted at its
    level), over the districts whose days are known (PHYS-R3-S3). A clause fails where the
    adjusted chances break it and come to more than the class levels do (as ``district_max``
    is held per district): the class levels' own check is the anchor's."""
    rules = anchor.settings.plausibility
    level = np.nan_to_num(level)
    mean = np.where(np.isfinite(mean), mean, level)
    mask = np.isfinite(days).all(axis=1)
    known = np.nan_to_num(days)
    summary = implied_summary(mean, known, mask)
    held = implied_summary(level, known, mask)
    failing = [
        clause
        for clause in failing_clauses(mean, known, mask, rules)
        if summary[clause] > held[clause] + 1e-9
    ]
    if mask.any():
        most = (mean[mask] * known[mask]).sum(axis=1)
        at_level = (level[mask] * known[mask]).sum(axis=1)
        if bool(((most > rules.district_max + 1e-9) & (most > at_level + 1e-9)).any()):
            failing.append("district_max")
    return AdjustCheck(summary, tuple(failing), capped, mean=mean, level=level, days=days)


def _classed_rates(  # noqa: PLR0913, PLR0917 - the anchor, the places and their rates
    anchor: Anchor | None,
    places: Places,
    states: Sequence[str | None],
    pseudo: frozenset[str],
    rows: npt.NDArray[np.int64],
    rates: tuple[Floats, Floats, npt.NDArray[np.bool_]],
    grid: Grid,
    on_top: Sequence[OnTop] = (NOTHING,),
) -> tuple[
    npt.NDArray[np.bool_],
    npt.NDArray[np.int8],
    Plausible | None,
    npt.NDArray[np.bool_],
    UnitRates | None,
    list[Unit],
]:
    """Serve each storm-class situation from its class's level (``anchor``), in place in
    ``rates`` (chance of no school, delay rate, own record) per place: the situations so
    served, each place's standing in their class and what the plausibility check did (G6:
    every place with known days held to ``district_max``, the deployed districts (``rows``) to
    the national clauses, all on the chances as published on ``grid``, which publishing then
    keeps), and whether each place's exposure holds a tropical storm or hurricane warning day;
    a private school's pseudo-district takes its county's exposure. Also the anchor's rates
    and the units, for the why's steps (:mod:`snowlight.predict.standing`). ``on_top``: what the
    national clauses leave room for (:func:`_on_top`), the first of them they can hold with."""
    p_rate, q_rate, own_rate = rates
    classed = np.zeros(len(SITUATION_KEYS), dtype=np.bool_)
    standing = np.zeros(p_rate.shape, dtype=np.int8)
    tropical = np.zeros(places.size, dtype=np.bool_)
    if anchor is None:
        return classed, standing, None, tropical, None, []
    units = _units(places, states, pseudo)
    tropical[:] = [anchor.exposure.has_tropical(unit.leaid, unit.county) for unit in units]
    pull = np.zeros(places.size, dtype=np.bool_)
    pull[rows] = True

    def rates_of(
        anchor: Anchor, rooms: Sequence[OnTop], before: UnitRates | None = None
    ) -> tuple[UnitRates, Sequence[OnTop]]:
        """The rates with the first of ``rooms`` they can hold with, and the rooms from it on."""
        found = anchor.rates(units, pull=pull, grid=grid, on_top=rooms[0], settled=before)
        while found.plausible.pull.failing and len(rooms) > 1:
            rooms = rooms[1:]
            found = anchor.rates(units, pull=pull, grid=grid, on_top=rooms[0], settled=before)
        return found, rooms

    if anchor.settings.cold is None:
        served, _ = rates_of(anchor, on_top)
    else:
        # First without the cold line, so the national limits are settled as if every cold day were
        # at its class level: where cold days start then moves no other day but by the limit a
        # winter.
        before, rooms = rates_of(anchor.without_line(), on_top)
        served = replace(rates_of(anchor, rooms, before)[0], before=before)
    for k, situation in enumerate(SITUATIONS):
        klass = anchor.class_of(situation.key)
        if klass is None:
            continue
        j = CLASSES.index(klass)
        classed[k] = True
        p_rate[:, k] = served.p[:, j]
        q_rate[:, k] = served.q[j]
        standing[:, k] = served.standing[:, j]
        own_rate[:, k] = False
    return classed, standing, served.plausible, tropical, served, units


def _units(
    places: Places, states: Sequence[str | None], pseudo: frozenset[str] = frozenset()
) -> list[Unit]:
    """The anchor's unit of each place, in :attr:`Places.districts` order (a private school's
    pseudo-district has its county alone)."""
    return [
        Unit(None if d in pseudo else d, county, _region(state))
        for d, state, county in zip(places.districts, states, places_county(places), strict=True)
    ]


def _on_top(  # noqa: PLR0913, PLR0917 - the anchor, the places and what serves on their levels
    anchor: Anchor | None,
    size: int,
    rows: npt.NDArray[np.int64],
    deployed: Sequence[str],
    config: PredictConfig,
    settings: Settings,
    own: Mapping[int, Mapping[tuple[int, bool], AlertLevel]] | None = None,
) -> tuple[OnTop, ...]:
    """What the national clauses leave room for over the class levels of ``size`` places
    (docs/predict.md, "Room under the national limits"): the forecast's adjustment of an average
    day, and each state's own record of its alert days, at the higher of its first days' chance
    as published and its share over all its days (the two its checks count: :func:`_usual_snow`,
    :func:`alert_records`), and its own level (``own``: :func:`_levels_at_most`). Then less and
    less, for levels no pull can bring under the limits with it: without the states' own levels,
    without the records, and with nothing."""
    if anchor is None:
        return (NOTHING,)
    adjusted = anchor.climate is not None and anchor.adjust is not None
    forecast = OnTop(forecast_adjust.ROUNDED if adjusted else 0.0)
    records = np.full((size, len(CLASSES)), np.nan)
    grid = Grid(settings.floor, settings.ceiling)
    for index, leaid in enumerate(deployed):
        state = state_of_leaid(leaid)
        record = (config.model.alert_levels or {}).get(state.lower()) if state else None
        for name, kept in record.classes().items() if record is not None else ():
            klass = anchor.class_of(WeatherClass[name.upper()].label)
            if klass is None:
                continue
            both = (kept.first, kept.later)
            share = sum(c.closed for c in both) / sum(c.days for c in both)
            first = float(grid.round(np.array([kept.first.level]))[0])
            records[rows[index], CLASSES.index(klass)] = max(first, share)
    every = np.array(records, copy=True)
    for index, mine in (own or {}).items():
        for (weather, _later), cell in mine.items():
            klass = anchor.class_of(WeatherClass(weather).label)
            if cell.on and klass is not None:
                at = rows[index], CLASSES.index(klass)
                every[at] = np.fmax(every[at], max(cell.p, cell.level))
    tried = [replace(forecast, records=every)] if own else []
    if not np.isnan(records).all():
        tried.append(replace(forecast, records=records))
    return (*tried, forecast, NOTHING) if tried or adjusted else (NOTHING,)


def _levels_at_most(  # noqa: PLR0913, PLR0917 - the anchor, the places and the states' records
    anchor: Anchor | None,
    places: Places,
    states: Sequence[str | None],
    rows: npt.NDArray[np.int64],
    deployed: Sequence[str],
    config: PredictConfig,
    settings: Settings,
    levels: Mapping[str, state_levels.StateCounts] | None,
) -> dict[int, dict[tuple[int, bool], AlertLevel]]:
    """The states' own levels (:func:`_own_levels`) at the class levels before any room is made for
    them: a state's leans toward the class's, so with the room it comes to no more. Without the
    line that extreme cold warning days start on (:meth:`Anchor.without_line`), which takes no room
    from them. None where they can't be worked out: no room is then made for them, and what serves
    them says why."""
    if anchor is None or not levels:
        return {}
    try:
        grid, units = Grid(settings.floor, settings.ceiling), _units(places, states)
        bare = anchor.without_line()
        class_p = bare.rates([units[row] for row in rows.tolist()], grid=grid).p
        delays = np.zeros((rows.size, len(SITUATION_KEYS)))
        return _own_levels(deployed, delays, class_p, grid, levels, config.own_part.state_level)[0]
    except Exception:  # a level never darkens a pass (build_model's own words for it follow)
        return {}


def places_county(places: Places) -> list[str | None]:
    """Each place's county FIPS, in :attr:`Places.districts` order."""
    names = places.counties
    return [names[int(code)] if code >= 0 else None for code in places.county.tolist()]


def _classed_private(
    private: PrivateServe,
    p: npt.NDArray[np.float64],
    q: npt.NDArray[np.float64],
    classed: npt.NDArray[np.bool_],
    tropical: npt.NDArray[np.bool_],
) -> PrivateServe:
    """The private schools with each classed situation served from the class level at the
    school's own place (its pseudo-district's rates ``p`` and ``q``, and whether its county's
    exposure holds a tropical warning day): no private offset."""
    use = classed[None, :]
    effective = tuple(k if classed[k] else e for k, e in enumerate(private.effective))
    return replace(
        private,
        p=np.where(use, p, private.p),
        q=np.where(use, q, private.q),
        own=np.where(use, False, private.own),
        effective=effective,
        of_private=tuple(False if classed[k] else v for k, v in enumerate(private.of_private)),
        live=tuple(False if classed[k] else v for k, v in enumerate(private.live)),
        thin=np.where(use, False, private.thin) if private.thin.size else private.thin,
        classed=tuple(bool(value) for value in classed),
        tropical=tropical,
    )


def with_terms(model: ServeModel, terms: TermsModel, announce: Mapping[str, int]) -> None:
    """Give a built model the reasons' terms and each deployed district's usual posting time
    (LEAID to minutes, :mod:`snowlight.predict.announce`)."""
    models = [each for each in (model, model.plain) if each is not None]
    for one in [each.level_model for each in models]:
        models += [each for each in (one, one.plain if one is not None else None) if each]
    for each in models:
        if each is not None:
            each.terms = terms
            each.announce = tuple(announce.get(leaid) for leaid in each.directory.district_ids)


def _records(
    entry: Mapping[str, DistrictModel], learned: Learned | None, leaid: str
) -> Mapping[str, tuple[RecordDay, ...]]:
    """A district's record days: the archive's, and the live days' for anchored situations."""
    found = dict(entry[leaid].record) if leaid in entry else {}
    if learned is None:
        return found
    for key in learned.anchored:
        found.pop(key, None)
    found.update(learned.records.get(leaid, {}))
    return found


def _region(state: str | None) -> str | None:
    return None if state is None else REGION_OF.get(state)


def _schools_by_district(
    district: npt.NDArray[np.int64], count: int
) -> list[npt.NDArray[np.int64]]:
    order = np.argsort(district, kind="stable")
    sorted_district = district[order]
    found: list[npt.NDArray[np.int64]] = []
    for index in range(count):
        low = np.searchsorted(sorted_district, index, side="left")
        high = np.searchsorted(sorted_district, index, side="right")
        found.append(np.sort(order[low:high]).astype(np.int64))
    return found


def reached_by(
    event: LiveEvent,
    ugcs: UgcIndex,
    heights: npt.NDArray[np.float64] | None,
    margin: float,
) -> tuple[npt.NDArray[np.int64], int]:
    """The schools ``event`` reaches: those of its zones, and when the alert names heights for
    where it applies, only those within them (``margin`` feet to spare), and how many of those
    it counted with no known height (an unknown height is reached). ``heights``: feet per
    school position, NaN where not known; ``None``: none known."""
    reached = ugcs.reached(event.ugcs)
    limit = event.elevation
    if limit is None or not reached.size:
        return reached, 0
    feet = np.full(reached.size, np.nan, dtype=np.float64) if heights is None else heights[reached]
    return reached[limit.reaches(feet, margin)], int(np.isnan(feet).sum())


def _school_zones(model: ServeModel) -> tuple[list[str], npt.NDArray[np.int64]]:
    """The time zones the units are in, and each school's by position there: its district's, a
    private school's own; -1 for a school no unit counts."""
    school_zone = np.full(len(model.directory.points), -1, dtype=np.int64)
    private = model.private
    zone_names = sorted(set(model.time_zone) | set(private.time_zone if private else ()))
    zone_index = {name: i for i, name in enumerate(zone_names)}
    for index, schools in enumerate(model.eligible):
        school_zone[schools] = zone_index[model.time_zone[index]]
    if private is not None:
        for position, zone in zip(private.positions.tolist(), private.time_zone, strict=True):
            school_zone[position] = zone_index[zone]
    return zone_names, school_zone


def school_classes(  # noqa: PLR0913, PLR0917 - the model, the alerts and the day window
    model: ServeModel,
    events: Sequence[LiveEvent],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    heights: npt.NDArray[np.float64] | None = None,
    margin: float = 0.0,
) -> npt.NDArray[np.int64]:
    """Each school's class per day, (schools, days), read in its district's zone, or a
    private school's own zone (schools no unit counts stay ``none``). An alert that names
    heights reaches only the schools within them (:func:`reached_by`)."""
    zone_names, school_zone = _school_zones(model)
    found = np.zeros((len(model.directory.points), len(days)), dtype=np.int64)
    for item in events:
        weather = item.event.weather
        if weather is None:
            continue
        reached, _unknown = reached_by(item, ugcs, heights, margin)
        if not reached.size:
            continue
        reached = reached[school_zone[reached] >= 0]
        for z, name in enumerate(zone_names):
            group = reached[school_zone[reached] == z]
            for d, day in enumerate(days):
                if group.size and counts(item.event, day, name, window, now):
                    found[group, d] = np.maximum(found[group, d], int(weather))
    return found


def unit_classes(  # noqa: PLR0913, PLR0917 - the model, the alerts and the day window
    model: ServeModel,
    events: Sequence[LiveEvent],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    heights: npt.NDArray[np.float64] | None = None,
    margin: float = 0.0,
) -> tuple[npt.NDArray[np.int64], npt.NDArray[np.int64]]:
    """Each deployed district's weather class per day, (districts, days), by the same
    covered-share rule as the history (:func:`snowlight.predict.situations.district_class`),
    and each served private school's, (private schools, days): its own school's class
    (``heights`` and ``margin``: :func:`school_classes`)."""
    by_school = school_classes(model, events, ugcs, days, now, window, heights, margin)
    found = np.zeros((len(model.eligible), len(days)), dtype=np.int64)
    for index, schools in enumerate(model.eligible):
        if not schools.size or not by_school[schools].any():
            continue
        for d in range(len(days)):
            mine = [WeatherClass(int(value)) for value in by_school[schools, d].tolist()]
            found[index, d] = int(district_class(mine, share))
    private = model.private
    own = (
        by_school[private.positions]
        if private is not None
        else np.zeros((0, len(days)), dtype=np.int64)
    )
    return found, own


def district_classes(  # noqa: PLR0913, PLR0917 - the model, the alerts and the day window
    model: ServeModel,
    events: Sequence[LiveEvent],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
) -> npt.NDArray[np.int64]:
    """Each deployed district's weather class per day (:func:`unit_classes`)."""
    return unit_classes(model, events, ugcs, days, now, window, share)[0]


@dataclass(frozen=True, slots=True)
class AlertsOut:
    """The units a winter alert is out for now (:func:`alerts_out`)."""

    districts: frozenset[int] = frozenset()
    """Deployed districts, by index."""
    schools: frozenset[int] = frozenset()
    """Served private schools, by directory position."""


NO_ALERTS_OUT: Final = AlertsOut()


def _winter_out(event: Event, now: datetime) -> WeatherClass | None:
    """The class of an alert that is a winter one and out at ``now``: sent by then and not over
    (no end: not over); else ``None``. Watches, the codes that make no class and hurricane and
    tropical storm warnings are not winter alerts here."""
    weather = event.weather
    if weather is None or weather is WeatherClass.TROPICAL or event.issued > now:
        return None
    return None if event.end is not None and event.end <= now else weather


def alerts_out(  # noqa: PLR0913, PLR0917 - the model, the alerts and the class rule
    model: ServeModel,
    events: Sequence[LiveEvent],
    ugcs: UgcIndex,
    now: datetime,
    share: float,
    heights: npt.NDArray[np.float64] | None = None,
    margin: float = 0.0,
) -> AlertsOut:
    """The deployed districts and served private schools a winter alert is out for at ``now``:
    one sent by then and not over (:func:`_winter_out`), reaching at least ``share`` of a
    district's eligible schools, as a class does, or the private school itself (an alert that
    names heights reaching only the schools within them)."""
    out = np.zeros(len(model.directory.points), dtype=np.bool_)
    for item in events:
        if _winter_out(item.event, now) is None:
            continue
        reached, _unknown = reached_by(item, ugcs, heights, margin)
        out[reached] = True
    private = model.private
    return AlertsOut(
        districts=frozenset(
            index
            for index, schools in enumerate(model.eligible)
            if schools.size and int(out[schools].sum()) >= share * schools.size
        ),
        schools=frozenset(
            position
            for position in (private.positions.tolist() if private else ())
            if out[position]
        ),
    )


@dataclass(frozen=True, slots=True)
class AlertsFrom:
    """The winter alert that starts on each unit-day too late to count for it
    (:func:`alerts_from`), by ``(unit, position in the pass's days)``."""

    districts: Mapping[tuple[int, int], AlertFrom] = field(default_factory=dict)
    """Deployed districts, by index."""
    schools: Mapping[tuple[int, int], AlertFrom] = field(default_factory=dict)
    """Served private schools, by their order in ``model.private``."""


NO_ALERTS_FROM: Final = AlertsFrom()
_NEVER: Final = np.iinfo(np.int64).max


def alerts_from(  # noqa: PLR0913, PLR0917 - as alerts_out, and the days, their hours and the starts
    model: ServeModel,
    events: Sequence[LiveEvent],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    heights: npt.NDArray[np.float64] | None = None,
    margin: float = 0.0,
    starts: Starts | None = None,
) -> AlertsFrom:
    """The winter alert out at ``now`` that starts on each unit-day once the hours that count for
    it are over (``window.window_until`` on the day, in the unit's own zone, to the end of that
    local day), for the words alone (``why.alert_from``). Only a day with no alert class says it
    (:func:`_forecast`); the rest of the pass never reads it.

    ``starts``: when each alert starts or started in each of its zones
    (:attr:`~snowlight.predict.alerts_live.Memory.starts`; ``None``: what ``events`` alone tell).
    An alert under way gives the time of its last update as its start, so ``event.start`` is never
    read here, and an alert whose start is not known in a zone names nothing there.

    Which one, where several start that day: the class is taken as the day's own class is
    (:func:`~snowlight.predict.situations.district_class`: the strongest that, with the stronger
    ones, reaches ``share`` of the district's eligible schools; a private school's strongest), and
    the time is the class's own start by the time that share is reached, so it is always a time an
    alert of the class named does start in the district."""
    known = first_starts(events) if starts is None else starts
    zone_names, school_zone = _school_zones(model)
    begins: npt.NDArray[np.int64] | None = None
    for item in events:
        weather = _winter_out(item.event, now)
        if weather is None:
            continue
        by_start: dict[datetime, set[str]] = defaultdict(set)
        for ugc in item.ugcs:
            kept = known.get(item.key, {}).get(ugc)
            if kept is not None and kept.at is not None:
                by_start[kept.at].add(ugc)
        for start, zones in by_start.items():
            late = [
                (z, d)
                for z, name in enumerate(zone_names)
                for d, day in enumerate(days)
                if start >= window.span(day, name)[1]
                and start.astimezone(ZoneInfo(name)).date() == day
            ]
            if not late:
                continue
            if begins is None:
                shape = (len(model.directory.points), len(days), len(WeatherClass))
                begins = np.full(shape, _NEVER, dtype=np.int64)
            reached, _unknown = reached_by(
                replace(item, ugcs=frozenset(zones)), ugcs, heights, margin
            )
            for z, d in late:
                group = reached[school_zone[reached] == z]
                begins[group, d, weather] = np.minimum(
                    begins[group, d, weather], int(start.timestamp())
                )
    if begins is None:
        return NO_ALERTS_FROM
    found, strongest_first = begins, sorted(LATE_ALERT, reverse=True)

    def every(units: Iterable[npt.NDArray[np.int64]]) -> dict[tuple[int, int], AlertFrom]:
        return {
            unit_day: AlertFrom(alert=LATE_ALERT[WeatherClass(kind)], at=at)
            for unit_day, (kind, at) in _reaching(found, units, strongest_first, share).items()
        }

    private = model.private
    return AlertsFrom(
        districts=every(model.eligible),
        schools={} if private is None else every(private.positions[:, None]),
    )


def _reaching(
    begins: npt.NDArray[np.int64],
    units: Iterable[npt.NDArray[np.int64]],
    kinds: Sequence[int],
    share: float,
) -> dict[tuple[int, int], tuple[int, datetime]]:
    """What reaches ``share`` of each unit's schools on each day, by ``(unit, day)``, and when it
    starts. ``begins``: the earliest start (seconds, :data:`_NEVER` for none) by school, day and
    kind, a stronger kind at a higher place; ``kinds``: the ones to name, strongest first. The
    kind is the strongest that, with the stronger ones, reaches the share; the time is that kind's
    own start by the time the share is reached, so one of it does start then in the unit."""
    found: dict[tuple[int, int], tuple[int, datetime]] = {}
    for unit, schools in enumerate(units):
        needed = math.ceil(share * schools.size)
        for d in range(begins.shape[1]):
            mine = begins[schools, d]
            if (mine == _NEVER).all():
                continue
            for kind in kinds:
                by = np.sort(mine[:, kind:].min(axis=1))[needed - 1]
                if by == _NEVER:
                    continue
                own = mine[:, kind]
                at = datetime.fromtimestamp(int(own[own <= by].max()), UTC)
                found[unit, d] = (int(kind), at)
                break
    return found


@dataclass(frozen=True, slots=True)
class Watches:
    """The watch out for each unit-day (:func:`watches_on`), by ``(unit, position in the pass's
    days)``."""

    districts: Mapping[tuple[int, int], DayWatch] = field(default_factory=dict)
    """Deployed districts, by index."""
    schools: Mapping[tuple[int, int], DayWatch] = field(default_factory=dict)
    """Served private schools, by their order in ``model.private``."""


NO_WATCHES: Final = Watches()


def watches_on(  # noqa: PLR0913, PLR0917 - as unit_classes: the model, the watches and the day window
    model: ServeModel,
    heads: Sequence[LiveEvent],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    heights: npt.NDArray[np.float64] | None = None,
    margin: float = 0.0,
) -> Watches:
    """The winter storm watch or extreme cold watch (:data:`~snowlight.predict.why.WATCH_NAME`)
    out at ``now`` for each unit-day, for the words alone (``why.watch``): in effect in the hours
    that count for the day (``window``, in the unit's own zone, as for a class) over at least
    ``share`` of a district's eligible schools, or the private school itself, by the rule a class
    has (:func:`~snowlight.predict.situations.district_heads_up`, the heads-ups' own order). Only a
    day with no alert class, which its unit did not say is on, says it (:func:`_forecast`); the
    rest of the pass never reads it.

    ``heads``: the heads-ups of the feed the pass read, less what its newer messages take back
    (:func:`~snowlight.predict.alerts_live.heads_ups_out`); no memory and no history. A watch
    under way gives the time of its last update as its start, and so it is named with that."""
    zone_names, school_zone = _school_zones(model)
    strongest_first = [heads_up_strength(kind) for kind in WATCH_NAME]
    begins: npt.NDArray[np.int64] | None = None
    for item in heads:
        event = item.event
        if event.heads_up not in WATCH_NAME or (event.end is not None and event.end <= now):
            continue
        on = [
            (z, d)
            for z, name in enumerate(zone_names)
            for d, day in enumerate(days)
            if in_effect(event, day, name, window, now)
        ]
        if not on:
            continue
        if begins is None:
            shape = (len(model.directory.points), len(days), len(HeadsUp))
            begins = np.full(shape, _NEVER, dtype=np.int64)
        reached, _unknown = reached_by(item, ugcs, heights, margin)
        kind, start = heads_up_strength(event.heads_up), int(event.start.timestamp())
        for z, d in on:
            group = reached[school_zone[reached] == z]
            begins[group, d, kind] = np.minimum(begins[group, d, kind], start)
    if begins is None:
        return NO_WATCHES
    found, name_of = begins, {heads_up_strength(kind): name for kind, name in WATCH_NAME.items()}

    def every(units: Iterable[npt.NDArray[np.int64]]) -> dict[tuple[int, int], DayWatch]:
        return {
            unit_day: DayWatch(alert=name_of[kind], at=at)
            for unit_day, (kind, at) in _reaching(found, units, strongest_first, share).items()
        }

    private = model.private
    return Watches(
        districts=every(model.eligible),
        schools={} if private is None else every(private.positions[:, None]),
    )


@dataclass(frozen=True, slots=True)
class AlertsOver:
    """The unit-days whose alert class comes only from alerts that are over
    (:func:`alerts_over`): ``(unit, position in the pass's days)``."""

    districts: frozenset[tuple[int, int]] = frozenset()
    """Deployed districts, by index."""
    schools: frozenset[tuple[int, int]] = frozenset()
    """Served private schools, by their order in ``model.private``."""


NO_ALERTS_OVER: Final = AlertsOver()


type RunningOut = Sequence[tuple[str, frozenset[str], datetime]]
"""The alerts about to run out (:func:`~snowlight.predict.alerts_live.running_out`)."""


def standing_at(
    events: Sequence[LiveEvent], now: datetime, ending: RunningOut = ()
) -> list[LiveEvent]:
    """The events not over at ``now``: in the feed and not ended (no end: not ended), one sent
    and not begun with them. An alert the memory keeps after it left the feed ends when it was
    last seen (:meth:`~snowlight.predict.alerts_live.Memory.update`), so it is over here.

    ``ending``: the alerts whose newest message in the feed says they are about to run out. That
    message takes the place of the alert before its end, so the memory ends the alert when it was
    last seen; it is in force until the end the message gives, in the zones it names, as its newest
    form there gave it (the message names no heights).

    An alert that stands is taken from its first known start. Each update of one that has begun
    gives its own time as the start, so by the afternoon a warning on since the night before reads
    as one that began after the morning; the memory's earlier forms of the same event say when it
    began, for the zones they share. One still to come whose start was moved later is taken from
    its first start too, where the day is still counted from that (the memory leaves it out if the
    move came before it): it is out, so its words must not say it is over."""
    found = [item for item in events if item.event.end is None or item.event.end > now]
    forms: dict[str, list[LiveEvent]] = defaultdict(list)
    for item in events:
        forms[item.key].append(item)
    for key, zones, end in ending:
        left = zones if end > now else frozenset[str]()
        for form in sorted(forms[key], key=lambda item: item.event.issued, reverse=True):
            shared = left & form.ugcs
            if shared:
                found.append(replace(form, ugcs=shared, event=replace(form.event, end=end)))
                left -= shared
    for item in list(found):
        for form in forms[item.key]:
            shared = item.ugcs & form.ugcs
            if form.event.start < item.event.start and shared:
                event = replace(item.event, start=form.event.start)
                found.append(replace(item, ugcs=shared, event=event))
    return found


def alerts_over(  # noqa: PLR0913, PLR0917 - as unit_classes, and the classes it gave
    model: ServeModel,
    events: Sequence[LiveEvent],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    classes: npt.NDArray[np.int64],
    private_classes: npt.NDArray[np.int64] | None,
    heights: npt.NDArray[np.float64] | None = None,
    margin: float = 0.0,
    ending: RunningOut = (),
) -> AlertsOver:
    """The unit-days whose class, worked out again (:func:`unit_classes`) from the alerts still
    standing at ``now`` alone (:func:`standing_at`, with ``ending``), is lower than the one they
    are served: nothing that would give the day its class, or a stronger one, is in force or to
    come. It changes no class: a day keeps the one its ended or called-off alert gave it (the
    alert memory), and only its words say the alert is over (``why.alert_over``)."""
    if all(item.event.end is None or item.event.end > now for item in events):
        return NO_ALERTS_OVER
    standing = standing_at(events, now, ending)
    districts, private = unit_classes(
        model, standing, ugcs, days, now, window, share, heights, margin
    )

    def lower(
        left: npt.NDArray[np.int64], mine: npt.NDArray[np.int64]
    ) -> frozenset[tuple[int, int]]:
        return frozenset((unit, d) for unit, d in np.argwhere(left < mine).tolist())

    return AlertsOver(
        districts=lower(districts, classes),
        schools=frozenset() if private_classes is None else lower(private, private_classes),
    )


type StormsOff = Callable[[date], Sequence[WeatherClass | None]]
"""Each deployed district's strongest winter class over the days off just before a school day, or
``None`` where it is not known or there are none (:func:`forecast_file` ``storms_off``)."""
type ClosedOn = Callable[[date], frozenset[int] | None]
"""The deployed districts (or private schools, by directory position) that had no school for
weather on a day, or ``None`` when not published (then none counts as the day after)."""

type Earlier = tuple[float, PreviousChance | None, datetime, bool, bool, bool]
"""A unit's chance of no school on a day in the last file, its previous, that file's time,
whether that chance was served from its storm class's level (a ``class`` base), whether that
day was stormy then (it named forecast weather), and whether lines moved it off its base (on a
``class`` base only the forecast adjustment's do)."""

type LastBases = dict[tuple[int, date], tuple[str, int]]
"""Each unit-day the last file served from a storm class's level: that class and the base's
points (the unit's class-level chance in whole percent)."""

_WEATHER_OF_ALERT: Final = {alert: weather for weather, alert in ALERT_KIND.items()}
_WEATHER_OF_NAME: Final = {name: weather for weather, name in WEATHER_NAME.items()}


COLD_START: Final = "cold_start"
COLD_UNREAD: Final = "cold_unread"
"""What :func:`_class_base` calls an extreme cold warning day that starts by ``cold_start``, with
its morning's feel read and not."""


def _cold_moved(last: tuple[str, int] | None, now: ColdDay | None, weather: WeatherClass) -> bool:
    """Whether a cold warning day's chance moved for another reason than its weather: onto its
    start from the class level or off it to there (a deploy, the switch), or a forecast of the
    morning that was read and is not, or the other way."""
    was = None if last is None else last[0]
    if now is None:
        return was in {COLD_START, COLD_UNREAD} and weather is WeatherClass.COLD
    return was == "cold" or (
        was in {COLD_START, COLD_UNREAD} and (was == COLD_UNREAD) != (now.felt == "unread")
    )


def _named_weather(base: ClassBase | StateRecordBase) -> WeatherClass | None:
    """The class of the days a base names, by its alert or its weather; ``None``: neither."""
    if base.alert is not None:
        return _WEATHER_OF_ALERT.get(base.alert)
    return None if base.weather is None else _WEATHER_OF_NAME.get(base.weather)


def _class_base(item: Forecast) -> tuple[str, int] | None:
    """The storm class a forecast's class base names (by its alert or its weather) and the
    base's points, with a name of its own for a cold start (:data:`COLD_START`); ``None`` for any
    other base."""
    base = item.why.base
    if isinstance(base, ColdStartBase):
        return COLD_UNREAD if base.felt == "unread" else COLD_START, base.points
    if not isinstance(base, ClassBase):
        return None
    weather = _named_weather(base)
    klass = None if weather is None else CLASS_OF_WEATHER.get(int(weather))
    return None if klass is None else (klass, base.points)


def _earlier(item: Forecast, at: datetime) -> Earlier:
    # The chance shown (C where the trial's step served), and whether A had lines: a trial step
    # alone never reads as A having had lines (A's own rules, the forecast arriving or a
    # lost read, see A's lines only).
    return (
        item.p_no_school,
        item.previous,
        at,
        item.why.base.kind in {"class", COLD_START},
        bool(item.reasons),
        any(reason.kind != TRIAL_KIND for reason in item.why.reasons),
    )


TRIAL_KIND: Final = "trial"


class _Every:
    """Every district-day: what counts as stepped where even the last file's days do not read
    (no previous chance is made from any of them)."""

    def __contains__(self, _item: object) -> bool:
        return True


EVERY: Final[Container[tuple[int, date]]] = _Every()


class TrialReadError(Exception):
    """A reader of A fell back on the last file's trial steps while the plan serves C: the C
    file is refused, so the pass serves A's ladder and the trial latches (S3)."""


def _trial_lined(last: PredictionsFile | None) -> frozenset[tuple[int, date]]:
    """The district-days the last file served C on (a trial step)."""
    if last is None:
        return frozenset()
    return frozenset(
        (entry.district, day)
        for entry in last.districts
        for day, item in zip(last.days, entry.days, strict=True)
        if isinstance(item, Forecast) and trial_line(item) is not None
    )


def _stepped_days(last: PredictionsFile | None) -> frozenset[tuple[int, date]]:
    """The last file's district-days that may carry a trial step (:func:`trial_guard.stepped`:
    a day that does not read counts): the fallback of :func:`_trial_lined`, so a fault there
    makes no previous chance from a chance C may have shown (stage 3)."""
    if last is None:
        return frozenset()
    return frozenset(
        (entry.district, day)
        for entry in last.districts
        for day, item in zip(last.days, entry.days, strict=True)
        if isinstance(item, Forecast) and trial_guard.stepped(item)
    )


def _previous(last: PredictionsFile | None) -> tuple[dict[tuple[int, date], Earlier], LastBases]:
    """Each district-day's chance in the last file, and the class bases it served."""
    found: dict[tuple[int, date], Earlier] = {}
    bases: LastBases = {}
    if last is None:
        return found, bases
    for entry in last.districts:
        for day, item in zip(last.days, entry.days, strict=True):
            if isinstance(item, Forecast):
                found[(entry.district, day)] = _earlier(item, last.generated_at)
                base = _class_base(item)
                if base is not None:
                    bases[(entry.district, day)] = base
    return found, bases


def _recorded_days(
    last: PredictionsFile | None, *, alert: bool = False
) -> frozenset[tuple[int, date]]:
    """The district-days the last file served from a state's record of the day after, or
    (``alert``) of an alert class, or from the day after's floor under it."""
    if last is None:
        return frozenset()
    return frozenset(
        (entry.district, day)
        for entry in last.districts
        for day, item in zip(last.days, entry.days, strict=True)
        if isinstance(item, Forecast)
        and (
            isinstance(item.why.base, StateRecordBase)
            or (alert and isinstance(item.why.base, AfterHighBase))
        )
        and (item.why.base.alert is not None or item.why.base.weather is not None) == alert
    )


def _very_cold_days(last: PredictionsFile | None) -> frozenset[tuple[int, date]]:
    """The district-days the last file served from their very cold morning."""
    if last is None:
        return frozenset()
    return frozenset(
        (entry.district, day)
        for entry in last.districts
        for day, item in zip(last.days, entry.days, strict=True)
        if isinstance(item, Forecast) and isinstance(item.why.base, ColdMorningBase)
    )


def _very_cold_schools(last: PredictionsFile | None) -> frozenset[tuple[int, date]]:
    """The same by private school (its place in the directory)."""
    if last is None:
        return frozenset()
    named = {
        k
        for k, item in enumerate(last.outlooks)
        if isinstance(item, Forecast) and isinstance(item.why.base, ColdMorningBase)
    }
    return frozenset(
        (entry.school, day)
        for entry in (last.schools if named else ())
        for day, k in zip(last.days, entry.days, strict=True)
        if k in named
    )


type RecordBases = Mapping[tuple[int, date], tuple[tuple[WeatherClass, bool, bool], int]]
"""The district-days the last file served from a state's record of their alert class: the class,
whether it is a later day, whether the record's advisory days are its floor, and the base's
points."""


def _record_bases(last: PredictionsFile | None) -> RecordBases:
    """The last file's alert days on a state's record (:data:`RecordBases`)."""
    found: dict[tuple[int, date], tuple[tuple[WeatherClass, bool, bool], int]] = {}
    if last is None:
        return found
    for entry in last.districts:
        for day, item in zip(last.days, entry.days, strict=True):
            base = item.why.base if isinstance(item, Forecast) else None
            if not isinstance(base, StateRecordBase) or base.floor == "day_after":
                continue
            weather = _named_weather(base)
            if weather is not None:
                key = (weather, base.after, base.floor == "advisory")
                found[(entry.district, day)] = (key, base.points)
    return found


type HighBases = Mapping[tuple[int, date], AfterHighBase]


def _high_bases(last: PredictionsFile | None) -> HighBases:
    """The base of each district-day the last file started from its forecast high."""
    if last is None:
        return {}
    return {
        (entry.district, day): item.why.base
        for entry in last.districts
        for day, item in zip(last.days, entry.days, strict=True)
        if isinstance(item, Forecast) and isinstance(item.why.base, AfterHighBase)
    }


def _names_none(base: AfterHighBase) -> bool:
    """Whether the base is a no-alert day's."""
    return base.alert is None and base.weather is None


def _start_moved(last: AfterHighBase, now: HighStart) -> bool:
    """Whether a day that follows its forecast high in the last file and in this one starts
    elsewhere for another cause than that high: it was read or lost, or the rule changed."""
    if (last.high is None) != (now.high is None) or last.lower != now.lower:
        return True
    return last.high == now.high and last.points != percent(now.p)


def _days_off_days(last: PredictionsFile | None) -> frozenset[tuple[int, date]]:
    """The district-days the last file served from a state's record of the days off."""
    if last is None:
        return frozenset()
    return frozenset(
        (entry.district, day)
        for entry in last.districts
        for day, item in zip(last.days, entry.days, strict=True)
        if isinstance(item, Forecast) and isinstance(item.why.base, DaysOffBase)
    )


def _off_records(
    model: ServeModel,
    day: date,
    storms: Sequence[WeatherClass | None],
    closed_on: ClosedOn | None,
) -> dict[int, tuple[AfterRecord, DaysOffStorm]]:
    """The districts whose school day ``day`` starts at their state's record of the days off, were
    it to have no alert class of its own: the record's days are first days back from days off that
    a winter storm was out over (``storms``: each district's strongest class over them, ``None``
    not known or no such days), after a school day the district held and with no closing said on
    the days off either (``closed_on``; the site gives Martin Luther King Jr. Day a chance, and
    so a closing)."""
    closed = closed_before(closed_on, day)
    if closed_on is not None:
        for off in day_after.days_off_before(day):
            if is_school_day(off):
                closed |= closed_on(off) or frozenset()
    found: dict[int, tuple[AfterRecord, DaysOffStorm]] = {}
    for index, records in model.days_off_record.items():
        storm = storms[index]
        if storm is None or storm not in records or index in closed:
            continue
        found[index] = (records[storm], DAYS_OFF_STORM[storm])
    return found


def _class_moves(
    model: ServeModel,
    classes: npt.NDArray[np.int64],
    days: Sequence[date],
    after_sets: Mapping[date, frozenset[int]],
    bases: LastBases,
) -> Mapping[str, bool]:
    """The storm classes some district-day holds a class base of in the last file and in this
    pass, each with whether its level moved since the last file (predict-next ONE-STORM): some
    such base's points differ (lines on either base or not). Within a process the base never
    changes, so a class moved only on the first file after a refit moved its level (a new labeled
    date, a take-back, tier B entering or leaving) or after a deploy changed the levels. It reads
    the last public file only.

    Where the districts' own parts are in, a district with a number of its own says nothing here
    (``ServeModel.numbered``): a new storm, a morning after its own day without school or another
    strength moves its level alone, which is its own day's rule (:func:`_restarted`)."""
    if not bases or not model.classed:
        return {}
    position = {day: d for d, day in enumerate(days)}
    found: dict[str, bool] = {}
    for (index, day), (klass, points) in bases.items():
        d = position.get(day)
        if d is None or found.get(klass) or (model.numbered.size and model.numbered[index]):
            continue
        weather = WeatherClass(int(classes[index, d]))
        if CLASS_OF_WEATHER.get(int(weather)) != klass:
            continue
        recorded = index in model.alert_record
        if weather in RECORD_CLASSES and recorded and alert_levels.record_day(day):
            continue  # served from its state's record: the record's own rule (forecast_file)
        # The class levels serve a record's district on the record's days off.
        after = index in after_sets[day]
        k = SITUATION_POSITION[Situation.of(weather, after).key]
        serving = served_from(model, index, day, weather, after=after)
        if serving.own_level:
            continue  # served from its state's own level, as from a record
        if model.classed[k]:
            found[klass] = points != percent(float(serving.p[index, k]))
    return found


def _moved_private(
    private: PrivateServe,
    classes: npt.NDArray[np.int64],
    days: Sequence[date],
    after_sets: Mapping[date, frozenset[int]],
    bases: LastBases,
) -> frozenset[str]:
    """:func:`_class_moves` read from the private schools' own days (``bases`` by directory
    position), so a level that moved is known where no public district's day is served from the
    class (Missouri's are served from the state's record)."""
    if not bases or not private.classed:
        return frozenset()
    row = {position: i for i, position in enumerate(private.positions.tolist())}
    column = {day: d for d, day in enumerate(days)}
    moved: set[str] = set()
    for (position, day), (klass, points) in bases.items():
        i, d = row.get(position), column.get(day)
        if i is None or d is None or klass in moved:
            continue
        weather = WeatherClass(int(classes[i, d]))
        if CLASS_OF_WEATHER.get(int(weather)) != klass:
            continue
        k = SITUATION_POSITION[Situation.of(weather, position in after_sets[day]).key]
        if private.classed[k] and percent(float(private.p[i, k])) != points:
            moved.add(klass)
    return frozenset(moved)


def _of_level(
    model: ServeModel, index: int, day: date, weather: WeatherClass, *, after: bool
) -> ServeModel | None:
    """The model with the states' own levels (:attr:`ServeModel.level_model`) where the
    district's day is served from its state's, or ``None``: its class and kind of day is not
    switched on, or the day is one of the days off no record counts."""
    own = model.level_model
    if own is None or not alert_levels.record_day(day):
        return None
    cell = own.alert_record.get(index, {}).get((int(weather), after))
    return own if cell is not None and cell.on else None


def _on_day(model: ServeModel, index: int, day: date) -> ServeModel:
    """The model a district's day is served from: a state's record of its alert days serves
    only the days it counts, so on one of its days off (or June to September) the district
    takes its class levels as before the record (:attr:`ServeModel.class_model`)."""
    if (
        model.class_model is not None
        and index in model.alert_record
        and not alert_levels.record_day(day)
    ):
        return model.class_model
    return model


@dataclass(slots=True)
class BareDays:
    """Each district's day as the pass's file would have said it without the districts' own parts
    (:mod:`snowlight.predict.own_part`). Worked out when asked, by the pass's own steps on
    :attr:`ServeModel.plain`: a freeze asks it of the days it takes, no other pass does."""

    made: Callable[[int, date], Forecast | None] | None = None
    """The last build's own (:func:`forecast_file`); ``None``: no file was made with it."""

    def day(self, index: int, day: date) -> Forecast | None:
        """The day without the part, or ``None`` where the file's own is that."""
        return None if self.made is None else self.made(index, day)


def served_from(
    model: ServeModel, index: int, day: date, weather: WeatherClass, *, after: bool
) -> ServeModel:
    """The model a district's day is served from (:func:`_of_level`, :func:`_on_day`), and where
    the districts' own parts are in, the one without them (:attr:`ServeModel.plain`) on the
    morning after a day the district itself had no school (``after``), if its part lowers that
    morning: a district that has just closed is never said less likely to for how it was in other
    years. Its warning days count too on an advisory day, which they hold down (the class
    order)."""
    serving = _of_level(model, index, day, weather, after=after) or _on_day(model, index, day)
    plain = serving.plain
    k = SITUATION_POSITION[Situation.of(weather, after).key]
    if plain is None or not after or k not in OWN_COLUMNS:
        return serving

    def level(of: ServeModel) -> float:
        """Its chance before the forecast: its state's record's of a later day, or its class's."""
        kept = of.alert_record.get(index, {}).get((int(weather), True))
        return float(of.p[index, k]) if kept is None else kept.p

    holds = OWN_COLUMNS[2:] if weather is WeatherClass.ADVISORY else ()
    lower = level(serving) < level(plain) or any(
        float(serving.p[index, c]) < float(plain.p[index, c]) for c in holds
    )
    return plain if lower else serving


def _calm_model(model: ServeModel, index: int, day: date) -> ServeModel:
    """The model a district's no-alert day is worked out on: the one at the earlier levels
    (:attr:`ServeModel.earlier_model`), or the day's own where its national check fails: the
    forecast is then out of every chance, no-alert days included, so none rises over an alert day
    held at its class level. A district the served model alone holds at its class levels (its own
    ``district_max``, or one held back for a national clause: :func:`_hold_back`) is not: its
    no-alert day still rises, over its advisory day on much snow (at the starts 3 districts, and 7
    more by a point: docs/predict.md, "The levels of Dec 22")."""
    serving = _on_day(model, index, day)
    check = serving.adjust_check
    if model.earlier_model is None or (check is not None and check.failing):
        # Never on the districts' own parts: they move no day with no alert.
        return serving.plain or serving
    return _on_day(model.earlier_model, index, day)


def _previous_schools(
    last: PredictionsFile | None,
) -> tuple[dict[tuple[int, date], Earlier], LastBases]:
    """Each private school's days in the last file, as :func:`_previous`."""
    found: dict[tuple[int, date], Earlier] = {}
    bases: LastBases = {}
    if last is None:
        return found, bases
    for entry in last.schools:
        for day, item in zip(last.days, last.outlook_of(entry), strict=True):
            if isinstance(item, Forecast):
                found[(entry.school, day)] = _earlier(item, last.generated_at)
                base = _class_base(item)
                if base is not None:
                    bases[(entry.school, day)] = base
    return found, bases


def forecast_file(  # noqa: PLR0912, PLR0913, PLR0915 - the model, the classes, the days, the lookups
    model: ServeModel,
    classes: npt.NDArray[np.int64],
    days: Sequence[date],
    now: datetime,
    *,
    closed_on: ClosedOn,
    last: PredictionsFile | None,
    private_classes: npt.NDArray[np.int64] | None = None,
    closed_schools: ClosedOn | None = None,
    said: SaidOpen = NOTHING_SAID,
    fit: Fit = Fit.WHOLE,
    forecasts: Forecasts = NO_FORECASTS,
    posted: Neighbors = UNREAD,
    reasons: bool = False,
    announces: bool = False,
    outlook: "OutlookLines | None" = None,
    forecast_at: datetime | None = None,
    nights: Nights = NO_NIGHTS,
    adjust: bool = False,
    read_last: frozenset[tuple[int, date]] | None = None,
    noted: dict[tuple[int, date], "Noted"] | None = None,
    standing: str | None = None,
    habits: str | None = None,
    trial: TrialPlan | None = None,
    trial_last: TrialLast | None = None,
    trial_out: list[tuple[int, int, int]] | None = None,
    trial_a: dict[tuple[int, date], Forecast] | None = None,
    trial_reads: TrialReads | None = None,
    closed_alerted: ClosedOn | None = None,
    highs: Highs = NO_HIGHS,
    storms_off: StormsOff | None = None,
    alert_out: AlertsOut = NO_ALERTS_OUT,
    alert_over: AlertsOver = NO_ALERTS_OVER,
    alert_from: AlertsFrom = NO_ALERTS_FROM,
    watches: Watches = NO_WATCHES,
    cold: ColdBefore = NO_COLD,
    mornings: Mornings = NO_MORNINGS,
    bare: "BareDays | None" = None,
) -> PredictionsFile:
    """The predictions file of one pass (see the module docstring): every district, and with
    ``private_classes`` (from :func:`unit_classes`) every served private school; ``fit``: what
    it leaves out to fit the size budget.

    ``reasons``: the districts' chances carry the reasons' terms (piece 3: the forecast read,
    ``forecasts``, and the districts next door that posted, ``posted``),
    where ``fit`` allows; off, every chance is the base alone, as before piece 3. Private
    schools keep the base alone (each school's own amounts would make each outlook its own and
    overflow the shared table). ``announces``: each district's usual posting time, where known,
    is its forecasts' ``announces_at``. ``outlook``: the night-before outlook's chances and
    lines (S7-F, :mod:`snowlight.predict.outlook_serve`): a district-day with a line publishes
    the outlook's chance, its base the class issued's own (never on a day said open), and the
    file names the forecast's time, ``forecast_at``; a ``fit`` with no reasons carries no line
    (every chance the issued-alerts-only one, as with no outlook). ``nights``: the night charts
    the pass built (:mod:`snowlight.predict.night_serve`), each on its district's day where
    ``fit`` carries them, and the file names their cycle, ``night_at``; nothing here computes a
    night, so no chart code runs inside the file's making. ``adjust``: the forecast read
    (``forecasts``: each pass's newest run before the day's class snapshot, 9 PM the evening
    before, and the snapshot's from then on) moves each advisory and warning day of a district
    within its class (advisory-sane L5, :mod:`snowlight.predict.forecast_adjust`), and with the
    snow follow raises its no-alert days, with its lines, where ``fit`` carries reasons, from the
    first pass whose file holds the day: no hour starts it. A district-day with no forecast read
    keeps its class level (its chain's chance), unless the last file holds its lines at the same
    class level (a pass whose read fails gives the last read's chance, never a swing to the class
    level and back, from 9 PM too until a read from the snapshot works: :func:`_kept`); and so
    does every day where ``fit`` carries none. ``read_last``: the district-days
    whose forecast the pass that made ``last`` read (``None``: not known, as after a restart):
    a day at its class level in ``last`` that this pass's forecast moves shows no previous
    chance unless that pass read it too (S-R2-3: a read that failed, then one that worked, is
    not a change in the weather). ``noted``: where given, each adjusted district-day's class
    order cap and terms are noted in it (the frozen record reads it; nothing served does).
    ``bare``: where given, says each day as the file would have made it without the districts'
    own parts (:class:`BareDays`: the frozen record asks it; nothing served does).

    The morning a level moves (predict-next ONE-STORM): where a storm class's level itself
    moved since ``last`` (:func:`_class_moves`: a refit on a new labeled date, a take-back,
    a deploy that changes the levels), no day served from that class in both files makes a
    new previous chance from ``last``, a private school's neither: the level moving is not a
    change in the weather. A previous chance ``last`` already carried stays only while the
    chance now shown is on the same side of it. The next file compares as before.

    ``habits``: the stamp of the habit files (:mod:`snowlight.predict.habit_files`), which the
    file names; no chance reads it.

    ``standing``: the stamp of the standing file whose numbers the storm-class days' steps
    are made of (:mod:`snowlight.predict.standing`), its guard passed; the file names it. A
    district's advisory or warning day says what its forecast step read (WHY-TRANSPARENT:
    the why's ``fc``, or ``snow``, ``feels``, ``ice`` and ``held``), and where any day's
    forecast is left out for a failing plausibility clause (``fc`` 5), the file names them.

    ``trial`` (stage 2, docs/predict.md "The trial on the passes"): C on the day whose C phase
    is open. Once every district-day is made as A, C is computed in one vector call over the
    day's active districts (each noted in ``trial_out``, cleared first, as ``(k, a, c)``); where
    C is served and differs from A, that day is made again with the trial's step last, its
    chance C and its late start held under 1 - C. Dry, nothing in the file changes. A previous
    chance is never made across a regime change (C served on one file and not the other, or
    another fit or phase: ``trial_last``, the last file's regime this process knows), the
    level-moved rule's way. With no trial step in either file, nothing here changes a byte.
    A district the plan holds at A (stage 3, ``trial.held_at``) is noted but never stepped: its
    day is A's to the byte. ``trial_a``: where given (cleared first), A's own day of each cell
    that took the step, as it was made before the step (the readers of A of this pass's file
    take A from it, never from the file). C reads A at the class levels it was fitted on
    (``trial_reads``, :class:`TrialReads`, filled here for every alert district-day; with none
    given, made for ``trial`` alone), and is compared with A as published.

    ``closed_alerted``: the districts that had no school under a winter alert class on a day
    (:func:`closed_districts`, ``alerted``). A district with its state's record of the day
    after (``model.after_record``: Missouri's own, lent to every state with none of its own only
    while ``model.day_after_lent`` is on) publishes that record on a day with no alert class
    right after such a day, by the record's own calendar
    (:func:`snowlight.predict.day_after.closed_day`: never on a day the record counts as most
    districts' day off, and over a weekend and one day off at most), with a base of its own
    kind (``state_record``), the forecast's snow still able to raise it as on any no-alert day.
    A no-alert day that moves onto or off the record since ``last``, with no alert then either,
    makes no new previous chance (the level-moved rule's way): the record coming or going is
    not a change in the weather. A day with an alert class of its own right after such a day
    (the same calendar) starts no lower than the district's record (own or borrowed), whatever
    the class (:func:`_after_floor`, the lead's ruling of Dec 19, 2026); a day that moves onto
    that floor or off it since ``last`` makes no new previous chance either. Where the setting is
    ``"alert_days"``, another state has the floor alone (``floor_only``) and its day with no alert
    class is the chain's. A district with no such record has neither: its day after is the
    chain's, its alert days its classes'.

    ``highs``: the forecast high of each day right after such a closing
    (:mod:`snowlight.predict.forecast_high`). Where the model holds the rule (``model.after_high``:
    its switch is on), every district's day with no alert class right after a closing starts from
    it instead (base ``after_high``), in every state but one put back at the flat record
    (``mo_ky``), and an alert day held up by the record starts
    no lower than it either. A high this pass did not read is the last file's for the same day, and
    with none there, the base says it was not read. A new high is a change in the weather, with a
    previous chance; a high read for the first time or lost, or a start that moved under the same
    high, is not.

    ``storms_off``: each deployed district's strongest winter class over the days off just before a
    school day (:func:`snowlight.predict.days_off.strongest_before`). Read only where the model
    holds a record of such days (``model.days_off_record``: its state's switch is on): a day with
    no alert class whose days off had a winter advisory or a storm warning, with no closing the
    school day before or on the days off, publishes that record, with a base of its own kind
    (``days_off``), the forecast's snow still able to raise it as on the day after. A day that
    moves onto it or off it since ``last`` makes no new previous chance.

    A district whose state's record serves its alert days (``model.alert_levels``) publishes the
    record's first or later level on an advisory, snow warning or cold day the record counts
    (:func:`snowlight.predict.alert_levels.record_day`), a later day by the record's own
    calendar; on a day it does not count (its days off), the class levels as before the record
    (:attr:`ServeModel.class_model`). Its ice storm and blizzard warning days start no lower
    than the record's advisory level for the same day (:func:`_record_floor`). A day that moves
    onto or off the record since ``last`` makes no new previous chance either.

    ``alert_out``: the districts and private schools a winter alert is out for now
    (:func:`alerts_out`): each of their days with no alert class says so (``why.alert_out``),
    so its words never say none is. ``alert_over``: the unit-days whose class comes only from
    alerts that are over (:func:`alerts_over`): each says so (``why.alert_over``), so its words
    say the alert was out, never that it is. ``alert_from``: the winter alert that starts on each
    unit-day too late to count for it (:func:`alerts_from`): a day that says a winter alert is out
    names it (``why.alert_from``). ``watches``: the watch out for each unit-day
    (:func:`watches_on`): a day with no alert class names it (``why.watch``). Nothing else reads
    the four: no chance moves. The private schools' shared table is made again without the watches
    named, then without the late alerts named, then with no alert said to be over either, where
    they alone overflow the table.

    ``cold``: what came before each day's extreme cold warning, how cold its morning is forecast to
    feel and the other alerts out beside one (:mod:`snowlight.predict.cold_days`). Read only where
    the model holds the cold starts (``model.cold``: the switch is on). Such a day starts there, no
    lower than the day after a closing's floors; where a stronger alert, or an advisory, is out too,
    the greater of the two chances is the day's, with that one's base. The A that C reads knows
    none of it (``model.earlier_model`` holds none).

    ``mornings``: the very cold mornings of the days with no cold warning out, each with its own
    chance (:mod:`snowlight.predict.cold_spell`; none with ``cold_morning`` off). A day that has one
    is served from the greater of that and what every other rule gives it (:func:`_or_very_cold`),
    but one with a cold warning too (its own rule stands) or one said open. The A that C reads
    knows none of them either, and no such day is a day of the trial. The private schools' shared
    table says less of these mornings first where it overflows.

    Raises:
        TableError: the private schools' outlooks are more than the file may hold.
        EarlierModelError: the model at the earlier levels failed on a no-alert day.
        TrialReadError: a served ``trial`` where a reader of A fell back on the last file's
            trial steps (:mod:`snowlight.predict.trial_guard`): the pass serves A's ladder.
    """
    generated = now.astimezone(UTC).replace(microsecond=0)
    same = last if last is not None and last.directory == model.directory.stamp else None
    earlier, bases = _previous(same) if fit.previous else ({}, {})
    # A's readers of the last file's trial steps never fail (S3, trial_guard): a fault reads
    # the last file as it is, and a served plan then serves A (the ladder's C file fails).
    faults = trial_guard.count()
    kept = _kept(same, model) if adjust else {}
    # How far the forecast moves a state record's day moves with the class levels (its usual snow
    # is solved under the class order), though the record's own level holds: the standing file's
    # stamp, which names every level and usual snow, says they moved since the last file.
    restood = (
        same is not None
        and same.standing is not None
        and standing is not None
        and same.standing != standing
    )
    after_sets = {day: closed_before(closed_on, day) for day in days}
    class_moves = _class_moves(model, classes, days, after_sets, bases)
    moved = frozenset(klass for klass, went in class_moves.items() if went)
    # With the districts' own parts in, one district's new number changes that stamp too: the
    # levels then held where the last file shows it of both snow classes.
    classes_held = model.plain is not None and all(
        class_moves.get(klass) is False for klass in standing_file.SNOW_CLASSES
    )
    # The record's own calendar (day_after.closed_day): the no-school day its pairs read the
    # day after from, so the days served are the days the record counts.
    alerted_sets: dict[date, frozenset[int]] = dict.fromkeys(days, frozenset())
    if closed_alerted is not None and (model.after_record or model.after_high is not None):
        for day in days:
            closed = day_after.closed_day(day) if is_school_day(day) else None
            if closed is not None:
                alerted_sets[day] = closed_alerted(closed) or frozenset()
    off_records: dict[date, dict[int, tuple[AfterRecord, DaysOffStorm]]] = {}
    if storms_off is not None and model.days_off_record:
        off_records = {
            day: _off_records(model, day, storms_off(day), closed_on)
            for day in days
            if is_school_day(day)
        }
    off_last = _days_off_days(same) if fit.previous else frozenset()
    recorded_last = _recorded_days(same) if fit.previous else frozenset()
    alerted_last = _recorded_days(same, alert=True) if fit.previous else frozenset()
    high_last = _high_bases(same)
    cold_last = _very_cold_days(same) if fit.previous else frozenset()

    def day_high(index: int, day: date) -> int | None:
        """The day's forecast high: this pass's, else the last file's. Where the snow did not
        read and the last file's raise is kept, its high is too: a raise is kept only over the
        start it was made on."""
        before = high_last.get((index, day))
        if before is not None and (index, day) in kept and forecasts.get(day, index) is None:
            return before.high
        found = highs.get(day, index)
        return before.high if found is None and before is not None else found

    stood = same is not None and same.standing is not None and same.standing == standing
    steady = stood and model.plain is None and model.level_model is None
    records_last = {} if steady else _record_bases(same)
    lined: Container[tuple[int, date]] = trial_guard.lazily(
        "the last file's trial steps", lambda: _stepped_days(same), EVERY, _trial_lined, same
    )
    if trial is not None and trial.served and trial_guard.count() != faults:
        raise TrialReadError("a reader of A failed on the last file's trial steps")

    def other_alert(  # noqa: PLR0913, PLR0917 - the models, the cell and where it starts
        of: ServeModel,
        serving: ServeModel,
        index: int,
        day: date,
        weather: WeatherClass,
        by_cold: bool,
    ) -> bool:
        """Whether the day's own alert is of another storm class than in the last file (an
        advisory became a warning, or the other way), where its state's own level serves it in
        one of the two: it starts elsewhere because the weather changed. So it did where one of
        the two starts at the cold start (``by_cold``: now) and the other does not. A state's record
        of its alert days (Missouri's) keeps its rule: onto it or off it is another method."""
        last_class, last_record = bases.get((index, day)), records_last.get((index, day))
        if index in of.alert_record or not (serving.own_level or last_record is not None):
            return False
        now = COLD_START if by_cold else CLASS_OF_WEATHER.get(int(weather))
        then = last_class[0] if last_class is not None else None
        then = COLD_START if then == COLD_UNREAD else then
        if last_record is not None:
            then = CLASS_OF_WEATHER.get(int(last_record[0][0]))
        return now is not None and then is not None and now != then

    def day_call(  # noqa: PLR0913, PLR0917, PLR0912, PLR0915 - the model, the cell and what it keeps and notes
        of: ServeModel,
        index: int,
        d: int,
        day: date,
        kept_now: Kept,
        noted_now: dict[tuple[int, date], Noted] | None,
        served_as: WeatherClass | None = None,
        by_morning: bool = True,
    ) -> functools.partial[Forecast]:
        """One district's school day from ``of`` (the served model, or the one at the earlier
        levels), as the file makes it: the day's forecast, made when called. ``served_as``: as a
        day of this class, one that is out too, not of its strongest (the winter advisory beside a
        cold warning). ``by_morning``: with its very cold morning (``mornings``)."""
        weather = WeatherClass(int(classes[index, d])) if served_as is None else served_as
        serving = served_from(of, index, day, weather, after=index in after_sets[day])
        follows = index in alerted_sets[day]
        by_high = (
            serving.after_high.start(index, day_high(index, day))
            if serving.after_high is not None and follows and weather is WeatherClass.NONE
            else None
        )
        record = (
            serving.after_record.get(index)
            if weather is WeatherClass.NONE and follows and by_high is None
            else None
        )
        if record is not None and record.floor_only:
            record = None  # lent to the days with an alert class alone
        started = by_high if by_high is not None else record
        # The first day back from days off a winter storm was out over (its switch on), where the
        # day after a closing does not say more.
        off = (
            off_records[day].get(index)
            if off_records and weather is WeatherClass.NONE and started is None
            else None
        )
        levels = serving.alert_record.get(index)
        alert_level = (
            levels.get((int(weather), index in after_sets[day]))
            if levels is not None and (weather in RECORD_CLASSES or serving.own_level)
            else None
        )
        # A day the record of the day after serves is one, and an alert day from a state's record
        # is a later day, by the calendar every day before is told by (closed_before).
        situation = (
            Situation.of(weather, alert_level.later)
            if alert_level is not None
            else Situation.of(weather, started is not None or index in after_sets[day])
        )
        k = SITUATION_POSITION[situation.key]
        counted = serving.effective[k]
        extra = (
            DayInputs(forecasts.get(day, index), posted.get(day, index))
            if reasons and fit.reasons
            else None
        )
        usual = serving.announce[index] if announces and serving.announce else None
        line = outlook.lines.get((index, d)) if outlook is not None and fit.reasons else None
        moved_by, forecast_read, read = (
            _adjusted(serving, index, k, day, forecasts, situation, kept_now, noted_now)
            if adjust
            and fit.reasons
            and line is None
            and (
                alert_level is None
                or weather in ADJUSTED_RECORD
                or (serving.own_level and not alert_level.later)
            )
            else (None, None, None)
        )
        if (
            moved_by is None
            and adjust
            and fit.reasons
            and line is None
            and weather is WeatherClass.NONE
        ):
            calm = _calm_model(of, index, day)
            try:
                moved_by, forecast_read = _no_alert(
                    calm, index, k, day, forecasts, situation, kept_now,
                    started if off is None else off[0],
                )  # fmt: skip
            except Exception as error:
                if calm is serving or of.earlier_model is None:
                    raise  # the served model itself: as before there were two
                raise EarlierModelError(type(error).__name__) from error
        if line is None and (not adjust or not fit.reasons):
            # The forecast is out of every chance: why, by the same order (fc 1: to fit).
            read = left_out(serving, index, k, situation, adjust=adjust)
            if read is None and adjust and serving.anchor is not None:
                klass = serving.anchor.class_of(situation.key)
                if klass in forecast_adjust.CLASSES[:2] and (
                    situation.key not in forecast_adjust.SKIP
                ):
                    read = Read(fc=1)
        # The class order inside the state (PHYS-R3-S1): an ice storm or blizzard warning
        # day starts no lower than the record's advisory chance for the same day.
        floored = (
            _record_floor(serving, index, weather, k, index in after_sets[day], moved_by)
            if levels is not None and line is None
            else None
        )
        if floored is not None:
            moved_by, forecast_read, read = None, None, None
            alert_level = floored
        # Where an extreme cold warning day starts (its switch on): on such a day, or beside a
        # stronger alert, whose day it then starts no lower than.
        beside = (index, d) in cold.beside
        cold_now = (
            _cold_day(
                serving.cold, cold, (index, d), index in after_sets[day], serving.artifact.settings
            )
            if serving.cold is not None
            and line is None
            and (weather is WeatherClass.COLD or beside)
            else None
        )
        own_cold = None if beside else cold_now
        # The day after a winter closing (the lead's ruling of Dec 19, 2026): an alert class
        # day right after a day the district had no school under a winter alert class, by
        # the record's own calendar, starts no lower than its record of the day after, own
        # or borrowed (none where nothing is lent: model.day_after_lent), as an ice storm or
        # blizzard warning day starts no lower than above.
        after_floor = (
            _after_floor(serving, index, k, own_cold or alert_level, moved_by)
            if weather is not WeatherClass.NONE and follows and line is None
            else None
        )
        # ... nor than its forecast high gives such a day, where that says more still.
        high_floor = (
            _high_floor(serving, index, k, own_cold or alert_level, moved_by, day_high(index, day))
            if weather is not WeatherClass.NONE and follows and line is None
            else None
        )
        if high_floor is not None:
            after_floor, by_high = None, high_floor
        if after_floor is not None or high_floor is not None:
            moved_by, forecast_read, read = None, None, None
            alert_level, record = None, after_floor
        if cold_now is not None:
            other = (
                high_floor.p
                if high_floor is not None
                else after_floor.p
                if after_floor is not None
                else None
                if own_cold is not None
                else moved_by.p_no_school
                if moved_by is not None
                else alert_level.p
                if alert_level is not None
                else float(serving.p[index, k])
            )
            if other is not None and percent(other) > percent(cold_now.p):
                cold_now = None
            else:
                moved_by, forecast_read, read = None, None, None
                alert_level = record = after_floor = by_high = high_floor = None
        if own_cold is not None and (index, d) in cold.advisories:
            # A winter advisory is out too: the day is that one's where its chance is greater.
            as_advisory = functools.partial(
                day_call, of, index, d, day, kept_now, served_as=WeatherClass.ADVISORY
            )
            floored_at = high_floor or after_floor
            shown = own_cold.p if floored_at is None else floored_at.p
            if percent(as_advisory(noted_now=None)().p_no_school) > percent(shown):
                return as_advisory(noted_now=noted_now)
        cell = _cold_cell(cold_now, situation) if cold_now is not None else None
        cell = cell or (
            _alert_cell(alert_level, situation, floor=floored is not None)
            if alert_level is not None
            else None
        )
        cell = cell or (_days_off_cell(*off, situation) if off is not None else None)
        cell = cell or (_high_cell(by_high, situation) if by_high is not None else None)
        cell = cell or (
            _Cell(
                p=float(serving.p[index, k]),
                q=float(serving.q[index, k]),
                q_rate=float(serving.q_rate[index, k]) if serving.q_rate.size else None,
                own=bool(serving.own[index, k]),
                scope=SCOPES[int(serving.scope[index, k])],
                counted=SITUATIONS[counted],
                live=bool(serving.anchored and serving.anchored[counted]),
                records=serving.records[index] if fit.records else {},
                of="districts",
                whole=bool(serving.whole[index, k]) if serving.whole.size else False,
                thin=bool(serving.thin.size and serving.thin[index, k]),
                classed=bool(serving.classed and serving.classed[k]),
                standing=STANDINGS[int(serving.standing[index, k])]
                if serving.standing.size
                else "usual",
                usual=serving.usual[k] if serving.usual else None,
                tropical=bool(serving.tropical.size and serving.tropical[index]),
            )
            if record is None
            else _Cell(
                p=record.p,
                q=record.q,
                q_rate=record.q_rate,
                own=False,
                scope="state",
                counted=situation,
                live=False,
                records={},
                of="districts",
                after=record.state,
                lent=record.borrowed,
                after_floor=after_floor is not None,
            )
        )
        before = high_last.get((index, day))
        floored_now, alert_changed = (
            after_floor is not None or high_floor is not None,
            other_alert(of, serving, index, day, weather, cold_now is not None),
        )
        today = functools.partial(
            _forecast,
            cell,
            situation,
            day,
            earlier.get((index, day)),
            generated,
            said_open=said.district(day, index),
            terms=model.terms if extra is not None else NO_TERMS,
            extra=extra,
            limits=(model.artifact.settings.floor, model.artifact.settings.ceiling),
            announces=announces_at(usual, day, model.time_zone[index]),
            outlook=None
            if line is None or outlook is None
            else (float(outlook.p[index, d]), float(outlook.delay[index, d]), line),
            adjusted=moved_by,
            forecast_read=forecast_read,
            last_read=read_last is not None and (index, day) in read_last,
            level_moved=_level_moved(moved, bases.get((index, day)), weather),
            read=read,
            record_moved=_cold_moved(
                bases.get((index, day)), cold_now.day if cold_now is not None else None, weather
            )
            # Onto a cold start from a day after's floor, or a start that moved. From its state's
            # own level (records_last), as from its class's, the weather changed.
            or (
                cold_now is not None
                and (restood or ((index, day) in alerted_last and (index, day) not in records_last))
            )
            or (
                weather is WeatherClass.NONE
                and (index, day) not in bases
                and (
                    (record is not None) != ((index, day) in recorded_last)
                    or (off is not None) != ((index, day) in off_last)
                    or (by_high is not None) != (before is not None and _names_none(before))
                )
            )
            # The same start read or lost, or another rule's number under the same high.
            or (by_high is not None and before is not None and _start_moved(before, by_high))
            # Onto an alert record (or the day after's floor) from the class's level, or off
            # it to the class's: the method changed, not the weather. So it did from one of the
            # day after's floors to the other.
            or (floored_now and (index, day) in bases)
            or (alert_level is not None and (index, day) in bases and not alert_changed)
            or (
                alert_level is None
                and not floored_now
                and weather is not WeatherClass.NONE
                and (index, day) in alerted_last
                and not alert_changed
            )
            or (
                floored_now
                and (index, day) in alerted_last
                and (high_floor is not None) != (before is not None)
            )
            or (
                alert_level is not None
                and forecast_read is not None
                and restood
                and not classes_held
                and not alert_changed
            )
            # The district's own part started or stopped counting for the day.
            or _restarted(
                of,
                serving,
                (index, k, weather),
                bases.get((index, day)),
                records_last.get((index, day)),
                alert_level,
                floored is not None,
            ),
            alert_changed=alert_changed,
            alert_out=weather is WeatherClass.NONE and index in alert_out.districts,
            alert_over=(index, d)
            in (
                cold.other_over
                if served_as is not None or (beside and cold_now is not None)
                else alert_over.districts
            ),
            alert_from=alert_from.districts.get((index, d)),
            watch=watches.districts.get((index, d)),
        )
        own_rule = (
            weather is WeatherClass.COLD or beside or served_as is not None or line is not None
        )
        return _or_very_cold(
            today,
            mornings.districts.get((index, d))
            if by_morning and not own_rule and not said.district(day, index)
            else None,
            serving.artifact.settings,
            steady=mornings.steady is not None and (index, d) in mornings.steady,
            was=(index, day) in cold_last,
        )

    def bare_day(index: int, day: date) -> Forecast | None:
        """The day without its district's own part, by the steps that made the file's own."""
        d = days.index(day)
        after = index in after_sets[day]
        weather = WeatherClass(int(classes[index, d]))
        if model.cold is not None and (index, d) in cold.advisories:
            weather = WeatherClass.ADVISORY  # beside the cold: its chance may be the greater
        serving = served_from(model, index, day, weather, after=after)
        k = SITUATION_POSITION[Situation.of(weather, after).key]
        if model.plain is None or serving.plain is None or k not in OWN_COLUMNS:
            return None  # made without it as it is
        return day_call(model.plain, index, d, day, kept, None)()

    if bare is not None:
        bare.made = bare_day
    held_calls: dict[int, Callable[..., Forecast]] = {}
    entries: list[DistrictForecast] = []
    carried = 0
    for index in range(len(model.directory.district_ids)):
        outlooks: list[Forecast | NoThreat] = []
        for d, day in enumerate(days):
            if not is_school_day(day):
                outlooks.append(NoThreat(state="no_threat"))
                continue
            call = day_call(model, index, d, day, kept, noted)
            # A on every day first; a day the last file served C on is another regime now.
            outlooks.append(call(trial_moved=(index, day) in lined))
            if trial is not None and trial.served and day == trial.day:
                held_calls[index] = call
            night = nights.get(day, index) if fit.nights else None
            made = outlooks[-1]
            if night is not None and isinstance(made, Forecast):
                outlooks[-1] = made.model_copy(update={"night": night})
                carried += 1
        entries.append(
            DistrictForecast(
                district=index,
                time_zone=model.time_zone[index],
                neighbors=model.neighbors[index],
                days=tuple(outlooks),
            )
        )
    if trial_out is not None:
        trial_out.clear()
    if trial_a is not None:
        trial_a.clear()
    reads = trial_reads if trial_reads is not None else TrialReads() if trial is not None else None

    def read_a(found: TrialReads) -> None:
        """Every alert district-day's A at the levels C reads (:class:`TrialReads`), by the
        steps that made the file's own days."""
        of = model.earlier_model or model.plain or model
        last_kept = found.kept
        if last_kept is None:
            # The last file's own lines where it was made before the levels moved, never after.
            last_kept = kept if of is not model.earlier_model or restood else {}
        for index, d in np.argwhere(classes != int(WeatherClass.NONE)).tolist():
            day = days[d]
            if not is_school_day(day):
                continue
            call = day_call(of, index, d, day, last_kept, None, by_morning=False)
            item = call()
            found.a[(index, day)] = round(item.p_no_school * 100)
            lines: Moved | None = call.keywords["adjusted"]
            if lines is not None and not call.keywords["said_open"]:
                base = item.why.base
                named = (base.points, getattr(base, "alert", None), getattr(base, "weather", None))
                found.moved[(index, day)] = (named, lines, None)

    if reads is not None:
        reads.a.clear()
        reads.moved.clear()
        try:
            if model.earlier_error is None:
                read_a(reads)
        except Exception as error:  # the A that C reads never touches the file
            reads.a.clear()
            reads.moved.clear()
            reads.failed = type(error).__name__
    if trial is not None and trial.day in days:
        regime = (
            trial_last.regime
            if trial_last is not None
            and same is not None
            and trial_last.generated_at == same.generated_at
            else None
        )
        try:
            _with_trial(
                entries,
                list(days),
                trial,
                held_calls,
                nights if fit.nights else None,
                lined,
                regime,
                reads.a if reads is not None else {},
                trial_out,
                trial_a,
            )
        except Exception as error:  # the dry C never touches the file; a served one is retried as A
            if trial.served:
                raise
            if trial_out is not None:
                trial_out.clear()
            if trial_a is not None:
                trial_a.clear()
            trial.failed(error)
    schools: tuple[SchoolForecast, ...] = ()
    table: tuple[Forecast | NoThreat, ...] = ()
    zones: tuple[str, ...] = ()
    if fit.schools and model.private is not None and private_classes is not None:
        last_schools, school_bases = _previous_schools(same) if fit.private_previous else ({}, {})
        private_days = functools.partial(
            _schools,
            model.private,
            private_classes,
            days,
            generated,
            earlier=last_schools,
            closed_on=closed_schools,
            said=said,
            records=fit.records,
            bases=school_bases,
            moved=moved,
            alert_out=alert_out.schools,
            cold=cold,
            settings=model.artifact.settings,
            restood=restood,
            mornings=mornings,
            cold_last=_very_cold_schools(same) if fit.private_previous else frozenset(),
            words="none",
        )
        # An alert that is over, and the name and start of a late one or of a watch, tell two
        # outlooks apart: they never cost the file a school. The watch goes first (its day has no
        # alert), then the late one's name (its day still says that an alert is out), and last the
        # word that an alert is over (without it the day says that it still is).
        tries = [private_days]
        if alert_over.schools:
            tries.append(functools.partial(tries[-1], alert_over=alert_over.schools))
        if alert_from.schools:
            tries.append(functools.partial(tries[-1], alert_from=alert_from.schools))
        if watches.schools:
            tries.append(functools.partial(tries[-1], watches=watches.schools))
        if mornings.schools:  # how cold it feels and how often goes before any of those
            tries.append(functools.partial(tries[-1], words="feels"))
            tries.append(functools.partial(tries[-1], words="all"))
        while True:
            private_table = tries.pop()
            try:
                schools, table, zones = private_table()
                break
            except TableError:
                if not tries:
                    raise
    return PredictionsFile(
        schema_version=SCHEMA_VERSION,
        generated_at=generated,
        directory=model.directory.stamp,
        days=tuple(days),
        districts=tuple(entries),
        schools=schools,
        outlooks=table,
        zones=zones,
        forecast_at=forecast_at
        if forecast_at is not None and outlook is not None and outlook.lines and fit.reasons
        else None,
        night_at=nights.at if carried else None,
        standing=standing,
        habits=habits,
        forecast_check=_forecast_check(model, entries),
    )


def _with_trial(  # noqa: PLR0913, PLR0917 - the file's days, the plan and what it reads
    entries: list[DistrictForecast],
    days: list[date],
    trial: TrialPlan,
    calls: Mapping[int, Callable[..., Forecast]],
    nights: Nights | None,
    lined: Container[tuple[int, date]],
    regime: str | None,
    reads: Mapping[tuple[int, date], int],
    out: list[tuple[int, int, int]] | None,
    kept: dict[tuple[int, date], Forecast] | None = None,
) -> None:
    """C on the trial's day (:func:`forecast_file`'s ``trial``): the day's active districts as
    made (A), C for them all in one vector call on the A it reads (``reads``,
    :class:`TrialReads`), noted; where served, C is not A and the district
    is not held at A, the day is made again with the trial's step (``calls``: each district's day
    as it was made), and A's day as made is kept in ``kept`` where the new day has the step."""
    d = days.index(trial.day)
    picked: list[tuple[int, int, float]] = []
    for index, entry in enumerate(entries):
        item = entry.days[d]
        if not isinstance(item, Forecast) or not trial.ok(index):
            continue
        warning = trial.active(item)
        if warning is not None:
            picked.append((index, round(item.p_no_school * 100), warning))
    if not picked:
        return
    ks = np.array([index for index, _a, _w in picked], dtype=np.int64)
    a = np.array([a for _index, a, _w in picked], dtype=np.int64)
    read = np.array([reads[(index, trial.day)] for index, _a, _w in picked], dtype=np.int64)
    c = trial.chances(ks, read, np.array([w for _index, _a, w in picked], dtype=np.float64))
    if out is not None:
        out.extend(zip(ks.tolist(), a.tolist(), c.tolist(), strict=True))
    if not trial.served:
        return
    for index, a_k, c_k in zip(ks.tolist(), a.tolist(), c.tolist(), strict=True):
        if c_k == a_k or trial.held_at(index):
            continue  # a held district carries no trial step: its day is A's
        a_now = entries[index].days[d]
        if isinstance(a_now, Forecast) and isinstance(a_now.why.base, ColdStartBase):
            continue  # C was fitted before a cold warning day started there: its day is A's
        same = (index, trial.day) in lined and regime == trial.regime
        made = calls[index](trial=(c_k, index, trial.line), trial_moved=not same)
        night = nights.get(trial.day, index) if nights is not None else None
        if night is not None:
            made = made.model_copy(update={"night": night})
        entry = entries[index]
        a_day = entry.days[d]
        if kept is not None and isinstance(a_day, Forecast) and trial_line(made) is not None:
            kept[(index, trial.day)] = a_day
        changed = (*entry.days[:d], made, *entry.days[d + 1 :])
        entries[index] = entry.model_copy(update={"days": changed})


def _forecast_check(
    model: ServeModel, entries: Sequence[DistrictForecast]
) -> tuple[PlausibilityClause, ...]:
    """The plausibility clauses the forecast broke, where any day says so (``fc`` 5)."""
    check = model.adjust_check
    if check is None or not check.failing:
        return ()
    if not any(
        isinstance(day, Forecast) and day.why.fc == 5  # noqa: PLR2004
        for entry in entries
        for day in entry.days
    ):
        return ()
    return tuple(PlausibilityClause(c) for c in check.failing if c in FORECAST_CLAUSES)


FORECAST_CLAUSES: Final = ("advisory_mean", "advisory_p99", "advisory_warning_mean", "district_max")
"""The clauses a file names in ``forecast_check``."""


type Kept = dict[tuple[int, date], tuple[tuple[int, str | None, str | None], Moved, "Read | None"]]
"""Each district-day the last file moved by the forecast adjustment: its class level (whole
percent) with the alert or weather its base names, and its chance, delay and lines."""

ADJUST_KINDS: Final = frozenset({"snow_total", "timing", "snow_hours", "ice", "wind_chill"})
"""The line kinds the forecast adjustment gives (:func:`snowlight.predict.forecast_adjust.
adjusted`)."""


NO_ALERT_KINDS: Final = frozenset({"snow_total", "ice"})
"""The line kinds the snow-follow switch gives a no-alert day (:func:`_no_alert`)."""


def _calm_base(item: Forecast) -> bool:
    """Whether a day's base is a no-alert day's (no alert or weather named)."""
    base = item.why.base
    return getattr(base, "alert", None) is None and getattr(base, "weather", None) is None


def follow_note(made: PredictionsFile, model: ServeModel, forecasts: Forecasts) -> str | None:
    """A pass's note of the snow-follow switch on its no-alert district-days: how many, how many
    the forecast raised, and how many had no read this pass (a missing or failed read: the last
    file's raise kept, else the chain's chance as with the switch off). ``None`` where the
    switch is off or the file has none."""
    anchor = model.anchor
    if anchor is None or anchor.adjust is None or anchor.adjust.no_alert_slope <= 0:
        return None
    calm = raised = unread = kept = 0
    for entry in made.districts:
        for day, item in zip(made.days, entry.days, strict=True):
            if (
                not isinstance(item, Forecast)
                or item.why.base.kind == "class"
                or not _calm_base(item)
            ):
                continue
            calm += 1
            moved = bool(item.why.reasons) and all(
                reason.kind in NO_ALERT_KINDS for reason in item.why.reasons
            )
            if forecasts.get(day, entry.district) is None:
                unread += 1
                kept += moved
            else:
                raised += moved
    if not calm:
        return None
    return (
        f"snow follow: {calm:,} no-alert district-days, {raised:,} raised by this"
        f" pass's read, {unread:,} with no read ({kept:,} kept the last file's raise, the rest"
        " the chain's chance)"
    )


def _kept(last: PredictionsFile | None, model: ServeModel) -> Kept:
    """The last file's adjusted district-days, alert days and no-alert days alike, for a pass
    whose own read fails (PHYS-S7: never a swing to the start and back). Before the day's class
    snapshot that is the newest read a pass has. From the snapshot on it is the snapshot's read
    where a file since the snapshot read the day (its lines, or none where that read gave none);
    where none has (the pass at 9 PM and every one since failed its read), the last read before
    it, kept until a read from the snapshot works, which then holds (the lead's rulings of Dec 20
    and 21, 2026)."""
    if last is None or len(last.districts) != len(model.time_zone):
        return {}
    found: Kept = {}
    calm = (
        model.anchor is not None
        and model.anchor.adjust is not None
        and model.anchor.adjust.no_alert_slope > 0
    )
    for entry in last.districts:
        for day, shown in zip(last.days, entry.days, strict=True):
            # A's lines and chance (P-B3): a C pass keeps exactly what an A pass would. The read
            # never fails (S3): a fault keeps the day as it is where it has no step, and keeps
            # nothing of a day that may carry one (stage 3: never C's lines as A's).
            item = (
                trial_guard.a_day("the kept lines", shown, without_trial)
                if isinstance(shown, Forecast)
                else shown
            )
            if item is None:
                continue
            if (
                calm
                and isinstance(item, Forecast)
                and item.why.base.kind != "class"
                and _calm_base(item)
                and item.why.reasons
                and all(reason.kind in NO_ALERT_KINDS for reason in item.why.reasons)
            ):
                moved = Moved(
                    p_no_school=item.p_no_school, p_delay=item.p_delay, reasons=item.why.reasons
                )
                found[(entry.district, day)] = ((item.why.base.points, None, None), moved, None)
                continue
            # A state record's alert day the forecast moved (model.alert_levels) keeps its lines
            # the same way as a class's.
            if (
                not isinstance(item, Forecast)
                or not (
                    item.why.base.kind == "class"
                    or (isinstance(item.why.base, StateRecordBase) and not _calm_base(item))
                )
                or not item.why.reasons
                or not all(reason.kind in ADJUST_KINDS for reason in item.why.reasons)
            ):
                continue
            moved = Moved(
                p_no_school=item.p_no_school, p_delay=item.p_delay, reasons=item.why.reasons
            )
            base = item.why.base
            why = item.why
            read = (
                Read(fc=why.fc, snow=why.snow, feels=why.feels, ice=why.ice, held=why.held)
                if why.fc is not None or why.snow is not None
                else None
            )
            alert = getattr(base, "alert", None)
            weather = getattr(base, "weather", None)
            found[(entry.district, day)] = ((base.points, alert, weather), moved, read)
    return found


@dataclass(frozen=True, slots=True)
class Read:
    """What a district's storm-class day says of its forecast step (the why's ``fc``,
    ``snow``, ``feels``, ``ice`` and ``held``, WHY-TRANSPARENT): ``fc`` where the forecast is
    not in the chance, else what it read."""

    fc: int | None = None
    snow: float | None = None
    feels: int | None = None
    ice: float | None = None
    held: str | None = None

    def fields(self) -> dict[str, object]:
        """The why's fields (only those given)."""
        found = {
            "fc": self.fc,
            "snow": self.snow,
            "feels": self.feels,
            "ice": self.ice,
            "held": self.held,
        }
        return {key: value for key, value in found.items() if value is not None}


FEELS_MIN: Final = -99
"""The coldest feel a why states ("-99 F or colder")."""


def read_of(found: forecast_values.DistrictForecast, parts: forecast_adjust.TermParts) -> Read:
    """What a read forecast's terms say: the snow floored to tenths, the feel raised to whole
    degrees and clamped at -99 where the cold counts, the ice floored to hundredths where it
    counts, and what held the total; ``fc`` 6 where the bus hour timing served (its lines
    say the rest)."""
    if parts.raw[1] != 0.0:
        return Read(fc=6)
    feels = None
    if found.feels is not None and parts.raw[3] > 0 and found.feels_read is not None:
        feels = max(FEELS_MIN, math.ceil(found.feels_read))
    ice = None
    if parts.ice > 0 and found.ice_read is not None:
        ice = min(math.floor(round(found.ice_read * 100, 6)) / 100, 9.99)
    return Read(
        snow=min(math.floor(round(parts.snow * 10, 6)) / 10, 120.0),
        feels=feels,
        ice=ice,
        held=parts.held,
    )


def left_out(
    model: ServeModel,
    index: int,
    k: int,
    situation: Situation,
    *,
    adjust: bool,
) -> Read | None:
    """Why a district's advisory or warning day leaves its forecast out, by the order
    7, 5, 4, 8, 9 (the rest are known only once its forecast is looked for), or ``None``:
    not such a day (cold, blizzard and tropical days take no forecast term and say so by
    their alert), or one the forecast may move."""
    anchor = model.anchor
    if anchor is None:
        return None
    klass = anchor.class_of(situation.key)
    if klass not in forecast_adjust.CLASSES[:2] or situation.key in forecast_adjust.SKIP:
        return None
    if not adjust or anchor.adjust is None or not model.usual_snow.size:
        return Read(fc=7)
    if not math.isfinite(float(model.usual_snow[index, k])):
        cause = int(model.usual_cause[index, k]) if model.usual_cause.size else -1
        return Read(fc=cause if cause in {4, 5, 8, 9} else 7)
    return None


def _adjusted(  # noqa: PLR0913, PLR0917 - the model, the cell, the day and its forecast
    model: ServeModel,
    index: int,
    k: int,
    day: date,
    forecasts: Forecasts,
    situation: Situation,
    kept: Kept,
    noted: dict[tuple[int, date], "Noted"] | None = None,
) -> tuple[Moved | None, bool | None, Read | None]:
    """A district's storm-class day with the forecast on top of its class level
    (:func:`snowlight.predict.forecast_adjust.adjusted`), or ``None`` where the forecast does
    not move it: not an adjusted situation, no forecast read, or no term worth a point; whether
    its forecast was read for the adjustment (adjusted or not, or the last file's lines kept
    where this pass's read failed; ``None`` where the day is not adjusted); and what the why says
    of the forecast step (:class:`Read`; ``None`` where it says nothing). The read is the pass's
    newest before the day's class snapshot (9 PM the evening before on the school's clock) and
    the snapshot's from then on (:mod:`snowlight.predict.forecast_live`)."""
    anchor = model.anchor
    out = left_out(model, index, k, situation, adjust=True)
    if anchor is None or anchor.adjust is None or not model.usual_snow.size:
        return None, None, out
    usual = float(model.usual_snow[index, k])
    klass = anchor.class_of(situation.key)
    if klass is None or not math.isfinite(usual):
        return None, None, out
    zone = model.time_zone[index]
    p0 = float(model.p[index, k])
    found = forecasts.get(day, index)
    if found is None:
        last = kept.get((index, day))
        # The last read's lines only for the same situation at the same level (PHYS-R2-S4):
        # a lake effect warning's lines are never a winter storm warning's at the same level.
        named = (
            round(p0 * 100),
            ALERT_KIND.get(situation.weather),
            None if situation.weather in ALERT_KIND else WEATHER_NAME.get(situation.weather),
        )
        if last is not None and last[0] == named:
            return last[1], True, last[2]
        return None, False, Read(fc=2)
    settings = model.artifact.settings
    cap = _order_cap(model, anchor, index, klass, day, zone, found)
    parts: list[forecast_adjust.TermParts] = []
    moved = forecast_adjust.adjusted(
        p0,
        float(model.q_rate[index, k]) if model.q_rate.size else 0.0,
        klass,
        usual,
        found,
        day,
        zone,
        anchor.adjust,
        settings.floor,
        settings.ceiling,
        snow_usual=float(model.snow_usual[index, k]) if model.snow_usual.size else None,
        cap=cap,
        noted=parts,
    )
    if noted is not None:
        noted[(index, day)] = Noted(cap, parts[0] if parts else None)
    read = read_of(found, parts[0]) if parts else Read(fc=3)
    return moved, True, read


def _no_alert(  # noqa: PLR0911, PLR0913, PLR0917 - the cell, the day, its forecast; each case
    model: ServeModel,
    index: int,
    k: int,
    day: date,
    forecasts: Forecasts,
    situation: Situation,
    kept: Kept,
    record: AfterRecord | HighStart | None = None,
) -> tuple[Moved | None, bool | None]:
    """A no-alert day's chance with the forecast snow (the snow-follow switch, A-F1c:
    :func:`snowlight.predict.forecast_adjust.no_alert_chance`), from the read :func:`_adjusted`
    takes (the pass's newest before the class snapshot, the snapshot's from then on), never over
    ``model``'s chance of the same district as an advisory day (``advisory_after`` after a day off)
    with the same read (:func:`_adjusted`, which writes nothing here; the pass gives the model at
    the earlier levels, whose advisory day is not the served one: :func:`_calm_model`), at the
    class's level
    where a state's record serves its advisory days (:attr:`ServeModel.class_model`); ``None``
    where it does not rise, and on a pass whose national check fails (the forecast is then out
    of every chance). Where this pass's read failed, the last file's raise at the same level
    is kept, as on alert days. Then whether the forecast was read for it (``None``: the switch
    off or no anchor). ``record``: the day's chance is its state's record of the day after, or
    the one its forecast high gives such a day, which the forecast raises from instead of the
    chain's."""
    anchor = model.anchor
    if (
        anchor is None
        or anchor.adjust is None
        or anchor.climate is None
        or anchor.adjust.no_alert_slope <= 0
    ):
        return None, None
    check = model.adjust_check
    if check is not None and check.failing:
        # The national check failed: the forecast is out of every chance this pass, a kept raise
        # from the last file included (its usual snow is all NaN, not empty: _usual_snow).
        return None, False
    p0 = float(model.p[index, k]) if record is None else record.p
    found = forecasts.get(day, index)
    if found is None:
        last = kept.get((index, day))
        if last is not None and last[0] == (round(p0 * 100), None, None):
            return last[1], True
        return None, False
    settings = model.artifact.settings
    scale = anchor.climate.scale(model.time_zone[index])
    follow = anchor.adjust

    def ramp(cap: float) -> float | None:
        return forecast_adjust.no_alert_chance(
            p0,
            found.code,
            scale,
            follow,
            cap=cap,
            floor=settings.floor,
            ceiling=settings.ceiling,
        )

    # The cap only lowers the ramp, so a day the uncapped ramp leaves alone needs no advisory read.
    shown = ramp(settings.ceiling)
    if shown is not None:
        advisory = Situation.of(WeatherClass.ADVISORY, situation.after)
        ka = SITUATION_POSITION[advisory.key]
        # Where a state's record serves the district's advisory days, the cap is still the
        # class's advisory chance: the record moves no day with no alert class.
        capped = model.class_model if index in model.alert_record else None
        capped = capped or model
        as_advisory, _, _ = _adjusted(capped, index, ka, day, forecasts, advisory, kept, None)
        shown = ramp(float(capped.p[index, ka]) if as_advisory is None else as_advisory.p_no_school)
    if shown is None:
        return None, True
    reason = forecast_adjust.no_alert_line(round(shown * 100) - round(p0 * 100), found)
    if reason is None:
        # A raise the why cannot name is not served: every why adds up to its chance.
        return None, True
    q0 = float(model.q[index, k]) if record is None else record.q
    moved = Moved(p_no_school=shown, p_delay=min(q0, round(1 - shown, 2)), reasons=(reason,))
    return moved, True


@dataclass(frozen=True, slots=True)
class Noted:
    """What the file noted of an adjusted district-day for the frozen record: its class order
    cap and its terms (``None``: no term), as the file applied them."""

    cap: float | None
    parts: forecast_adjust.TermParts | None


@dataclass(frozen=True, slots=True)
class AdjustDetail:
    """What the forecast adjustment did with one district's storm-class day, for the frozen
    record (:mod:`snowlight.predict.frozen`): the serving class and its level (as published,
    ``p0``), the forecast read (``None``: none this pass), its terms and the chance they give
    before rounding (``None``: no term)."""

    klass: str
    level: float
    forecast: forecast_values.DistrictForecast | None = None
    parts: forecast_adjust.TermParts | None = None
    raw: float | None = None


def adjust_detail(  # noqa: PLR0913, PLR0917 - the model, the cell, the day and its forecast
    model: ServeModel,
    index: int,
    k: int,
    day: date,
    forecasts: Forecasts,
    noted: Mapping[tuple[int, date], Noted] | None = None,
) -> AdjustDetail | None:
    """:func:`_adjusted`'s inputs and terms for a district-day (``k`` its situation's
    position): the terms the file noted (``noted``), else worked out again from the same model
    and forecast; ``None`` where the day is not an adjusted one. Nothing served reads it."""
    anchor = model.anchor
    if anchor is None or anchor.adjust is None or not model.usual_snow.size:
        return None
    usual = float(model.usual_snow[index, k])
    klass = anchor.class_of(SITUATIONS[k].key)
    if klass is None or not math.isfinite(usual):
        return None
    zone = model.time_zone[index]
    p0 = float(model.p[index, k])
    found = forecasts.get(day, index)
    if found is None:
        return AdjustDetail(klass, p0)
    kept = noted.get((index, day)) if noted is not None else None
    if kept is not None:
        parts = kept.parts
        raw = None if parts is None else forecast_adjust.chance_of(p0, parts)
        return AdjustDetail(klass, p0, found, parts, raw)
    cap = _order_cap(model, anchor, index, klass, day, zone, found)
    parts, raw = forecast_adjust.terms_detail(
        p0, klass, usual, found, day, zone, anchor.adjust, cap, _alone(model, index, k)
    )
    return AdjustDetail(klass, p0, found, parts, raw)


def arm_chance(
    model: ServeModel,
    index: int,
    k: int,
    day: date,
    forecasts: Forecasts,
) -> float | None:
    """The model's own chance of no school for a district-day before publishing rounds it,
    through the served path (:func:`adjust_detail`, worked out from ``model``'s anchor and
    its settings: the class order cap as served), for the live switch's shadow arm
    (predict-next TIMING-AUTO); ``None`` where the forecast adjustment read no forecast (not
    an adjusted day, or no forecast this pass). Where no term moves the day, the class level
    before rounding. Nothing served reads it."""
    detail = adjust_detail(model, index, k, day, forecasts)
    if detail is None or detail.forecast is None:
        return None
    if detail.raw is not None:
        return detail.raw
    return float(model.p_rate[index, k]) if model.p_rate.size else detail.level


def arm_chances(
    model: ServeModel,
    cells: Sequence[tuple[int, int]],
    day: date,
    forecasts: Forecasts,
) -> list[float | None]:
    """:func:`arm_chance` of many district-days of ``day`` at once (each cell a district's
    index and its situation's position): the same steps, with every term (the class order
    caps' first) worked out over arrays (:func:`snowlight.predict.forecast_adjust.chances`),
    so the frozen record's shadow arm costs a few array operations a freeze, not one served
    path a row (a test holds the numbers equal to :func:`arm_chance`'s). Nothing served reads
    it."""
    found: list[float | None] = [None] * len(cells)
    anchor = model.anchor
    if anchor is None or anchor.adjust is None or not model.usual_snow.size:
        return found
    settings = anchor.adjust
    rows: list[tuple[int, int, int, str, forecast_values.DistrictForecast]] = []
    caps: list[forecast_adjust.Job] = []
    owned: dict[int, tuple[list[float], list[int]]] = {}
    for j, (index, k) in enumerate(cells):
        klass = anchor.class_of(SITUATIONS[k].key)
        if klass is None or not math.isfinite(float(model.usual_snow[index, k])):
            continue
        forecast = forecasts.get(day, index)
        if forecast is None:
            continue
        rows.append((j, index, k, klass, forecast))
        if klass == "advisory" and "warning" in settings.classes:
            owned[j] = _cap_jobs(model, anchor, index, forecast, caps)
    capped = forecast_adjust.chances(caps, day, settings)
    jobs: list[forecast_adjust.Job] = []
    for j, index, k, klass, forecast in rows:
        cap: float | None = None
        if j in owned:
            levels, picks = owned[j]
            worked = [caps[at].p0 if capped[at] is None else capped[at] for at in picks]
            lowest = [*levels, *(value for value in worked if value is not None)]
            cap = min(lowest) if lowest else None
        p0, usual = float(model.p[index, k]), float(model.usual_snow[index, k])
        alone, zone = _alone(model, index, k), model.time_zone[index]
        jobs.append(forecast_adjust.Job(p0, klass, usual, forecast, zone, alone, cap))
    worked_out = forecast_adjust.chances(jobs, day, settings)
    for (j, index, k, _klass, _forecast), raw in zip(rows, worked_out, strict=True):
        if raw is not None:
            found[j] = raw
        elif model.p_rate.size:
            found[j] = float(model.p_rate[index, k])
        else:
            found[j] = float(model.p[index, k])
    return found


def _cap_jobs(
    model: ServeModel,
    anchor: Anchor,
    index: int,
    forecast: forecast_values.DistrictForecast,
    caps: list[forecast_adjust.Job],
) -> tuple[list[float], list[int]]:
    """An advisory day's warning situations, as :func:`_order_cap` takes them: the levels kept
    as they are, and the positions in ``caps`` of the chances to work out (added to it)."""
    levels: list[float] = []
    picks: list[int] = []
    known: dict[tuple[float, float, float | None], int] = {}
    zone = model.time_zone[index]
    for w, situation in enumerate(SITUATIONS):
        if anchor.class_of(situation.key) != "warning" or situation.key not in ORDERED:
            continue
        p0 = float(model.p[index, w])
        usual = float(model.usual_snow[index, w])
        if situation.key in forecast_adjust.SKIP or not math.isfinite(usual):
            levels.append(p0)
            continue
        alone = _alone(model, index, w)
        key = (p0, usual, alone)
        if key not in known:
            known[key] = len(caps)
            caps.append(forecast_adjust.Job(p0, "warning", usual, forecast, zone, alone))
        picks.append(known[key])
    return levels, picks


def arms_agree(
    model: ServeModel,
    first: forecast_adjust.AdjustSettings,
    second: forecast_adjust.AdjustSettings,
) -> bool:
    """Whether two arms of the forecast adjustment share ``model``'s usual and snow-alone usual
    and its G6 check: every zone holding a solved district has the same even factor under
    both (the solve and G6 see the arm only through it, :func:`_usual_snow`)."""
    if not model.usual_snow.size:
        return True
    solved = np.isfinite(model.usual_snow).any(axis=1)
    zones = {model.time_zone[i] for i in np.flatnonzero(solved).tolist()}
    return all(
        forecast_adjust.even_factor(zone, first) == forecast_adjust.even_factor(zone, second)
        for zone in sorted(zones)
    )


def exposure_offsets(model: ServeModel) -> npt.NDArray[np.float64]:
    """Each deployed district's offset per serving class (:data:`CLASSES` order) from its
    exposure and region (:meth:`snowlight.predict.anchor.Anchor.offsets`), as the class
    levels are made; NaN with no anchor. Read only by the frozen record."""
    ids = model.directory.district_ids
    found = np.full((len(ids), len(CLASSES)), np.nan, dtype=np.float64)
    anchor = model.anchor
    if anchor is None:
        return found
    entry = model.artifact.districts
    for i, leaid in enumerate(ids):
        known = entry.get(leaid)
        state = known.state if known is not None else state_of_leaid(leaid)
        county = known.county if known is not None else None
        found[i] = anchor.offsets(Unit(leaid, county, _region(state)))[0]
    return found


def _alone(model: ServeModel, index: int, k: int) -> float | None:
    """The district's usual snow alone for situation ``k`` (its ice days as quiet), ``None``
    where not known: the snow alone's floor (:func:`snowlight.predict.forecast_adjust.
    floor_lift`, with ``snow_amount`` on) and the snow line's second bar."""
    return float(model.snow_usual[index, k]) if model.snow_usual.size else None


def _order_cap(  # noqa: PLR0913, PLR0917 - the model, the district, its day and forecast
    model: ServeModel,
    anchor: Anchor,
    index: int,
    klass: str,
    day: date,
    zone: str,
    found: forecast_values.DistrictForecast,
) -> float | None:
    """On an advisory day, the lowest chance (unrounded) the same district's winter warning
    situations would have with the same forecast, which the advisory day's is never over (the
    class order, PHYS-R3-S1; as the solve counts it, :data:`ORDERED`); ``None`` otherwise."""
    settings = anchor.adjust
    if klass != "advisory" or settings is None or "warning" not in settings.classes:
        return None
    found_any: list[float] = []
    # The warning situations of a district share their level and usual today (each is solved
    # at its own, PHYS-S4): a chance already worked out for the same inputs is the same.
    known: dict[tuple[float, float, float | None], float] = {}
    for k, situation in enumerate(SITUATIONS):
        if anchor.class_of(situation.key) != "warning" or situation.key not in ORDERED:
            continue
        p0 = float(model.p[index, k])
        usual = float(model.usual_snow[index, k])
        if situation.key in forecast_adjust.SKIP or not math.isfinite(usual):
            found_any.append(p0)
            continue
        alone = _alone(model, index, k)
        key = (p0, usual, alone)
        if key not in known:
            known[key] = forecast_adjust.raw_chance(
                p0, "warning", usual, found, day, zone, settings, alone
            )
        found_any.append(known[key])
    return min(found_any) if found_any else None


def _schools(  # noqa: PLR0913 - the private schools, their classes, the days and lookups
    private: PrivateServe,
    classes: npt.NDArray[np.int64],
    days: Sequence[date],
    generated: datetime,
    *,
    earlier: Mapping[tuple[int, date], Earlier],
    closed_on: ClosedOn | None,
    said: SaidOpen,
    records: bool = True,
    bases: LastBases | None = None,
    moved: frozenset[str] = frozenset(),
    alert_out: frozenset[int] = frozenset(),
    alert_over: frozenset[tuple[int, int]] = frozenset(),
    alert_from: Mapping[tuple[int, int], AlertFrom] | None = None,
    watches: Mapping[tuple[int, int], DayWatch] | None = None,
    cold: ColdBefore = NO_COLD,
    settings: Settings | None = None,
    restood: bool = False,
    mornings: Mornings = NO_MORNINGS,
    cold_last: frozenset[tuple[int, date]] = frozenset(),
    words: ColdWords = "all",
) -> tuple[tuple[SchoolForecast, ...], tuple[Forecast | NoThreat, ...], tuple[str, ...]]:
    """Every served private school's days, and the distinct outlooks and time zones they name,
    each in the order first named; ``records``: with the record days under own bases;
    ``bases``: the class bases the last file served the schools from (with ``earlier``,
    :func:`_previous_schools`); ``moved``: the storm classes whose level moved since the last
    file as the districts' days show it (:func:`_class_moves`), to which the schools' own days
    add theirs (:func:`_moved_private`); ``alert_out``: the schools (by directory
    position) a winter alert is out for now, whose days with no alert class say so;
    ``alert_over``: the days (by the school's order here and the day's) whose alert is over;
    ``alert_from``: the late alert of each day that has one, by the same two; ``watches``: the
    watch out for each day that has one, the same way; ``cold``: how cold each morning is forecast
    to feel and the other alerts beside a cold warning (read with ``private.cold`` only, with
    ``settings``, the published floor and ceiling), as the districts' days take them; ``restood``:
    the levels moved since the last file; ``mornings``: their very cold mornings with no cold
    warning, as the districts' days take them (``cold_last``: the days the last file served from
    one; ``words``: how much such a day says of its morning).

    Raises:
        TableError: more outlooks or time zones than the file may hold, found before any
            school's entry is made (its index would not validate).
    """
    last_bases = bases or {}
    late, watched = alert_from or {}, watches or {}
    after_sets = {day: closed_before(closed_on, day) for day in days}
    moved |= _moved_private(private, classes, days, after_sets, last_bases)
    table: dict[Forecast | NoThreat, int] = {}
    zones: dict[str, int] = {}
    rows: list[tuple[int, int, tuple[int, ...]]] = []
    for i, position in enumerate(private.positions.tolist()):
        named: list[int] = []
        for d, day in enumerate(days):
            outlook: Forecast | NoThreat
            if not is_school_day(day):
                outlook = NoThreat(state="no_threat")
            else:
                weather = WeatherClass(int(classes[i, d]))
                closed = position in after_sets[day]
                started = (
                    _private_cold(private, cold, (i, d), weather, closed, settings)
                    if private.cold is not None and settings is not None
                    else None
                )
                if isinstance(started, WeatherClass):  # the advisory beside a cold warning
                    weather, started, other = started, None, True
                else:
                    other = started is not None and (i, d) in cold.schools_beside
                situation = Situation.of(weather, closed)
                k = SITUATION_POSITION[situation.key]
                today = functools.partial(
                    _forecast,
                    _cold_cell(started, situation, "private_schools")
                    if started is not None
                    else _Cell(
                        p=float(private.p[i, k]),
                        q=float(private.q[i, k]),
                        own=bool(private.own[i, k]),
                        scope=SCOPES[int(private.scope[i, k])],
                        counted=SITUATIONS[private.effective[k]],
                        live=private.live[k],
                        records=private.records[i] if records else {},
                        of="private_schools"
                        if private.of_private[k] or bool(private.classed and private.classed[k])
                        else "districts",
                        whole=bool(private.whole[i, k]) if private.whole.size else False,
                        thin=bool(private.thin.size and private.thin[i, k]),
                        classed=bool(private.classed and private.classed[k]),
                        tropical=bool(private.tropical.size and private.tropical[i]),
                    ),
                    situation,
                    day,
                    earlier.get((position, day)),
                    generated,
                    said_open=said.school(day, position),
                    level_moved=_level_moved(moved, last_bases.get((position, day)), weather),
                    record_moved=_cold_moved(
                        last_bases.get((position, day)),
                        started.day if started is not None else None,
                        weather,
                    )
                    or (started is not None and restood),
                    alert_out=weather is WeatherClass.NONE and position in alert_out,
                    alert_over=(i, d) in (cold.schools_other_over if other else alert_over),
                    alert_from=late.get((i, d)),
                    watch=watched.get((i, d)),
                )
                own_rule = weather is WeatherClass.COLD or (i, d) in cold.schools_beside or other
                outlook = (
                    today()
                    if settings is None
                    else _or_very_cold(
                        today,
                        None
                        if own_rule or said.school(day, position)
                        else mornings.schools.get((i, d)),
                        settings,
                        steady=mornings.steady_schools is not None
                        and (i, d) in mornings.steady_schools,
                        was=(position, day) in cold_last,
                        words=words,
                    )()
                )
            named.append(table.setdefault(outlook, len(table)))
        if len(table) > MAX_OUTLOOKS:
            raise TableError(f"the private schools name over {MAX_OUTLOOKS:,} distinct outlooks")
        zone = zones.setdefault(private.time_zone[i], len(zones))
        if len(zones) > MAX_ZONES:
            raise TableError(f"the private schools name over {MAX_ZONES} time zones")
        rows.append((position, zone, tuple(named)))
    entries = tuple(
        SchoolForecast(school=position, zone=zone, neighbors=private.neighbors[i], days=named)
        for i, (position, zone, named) in enumerate(rows)
    )
    return entries, tuple(table), tuple(zones)


def _private_cold(  # noqa: PLR0913, PLR0917 - the unit, its day and what is known of both
    private: PrivateServe,
    cold: ColdBefore,
    cell: tuple[int, int],
    weather: WeatherClass,
    closed: bool,
    settings: Settings,
) -> "ColdPublished | WeatherClass | None":
    """A private school's day under an extreme cold warning, as a district's (:func:`forecast_file`,
    ``cold``): where it starts; ``ADVISORY`` where a winter advisory is out too and its chance is
    greater; ``None`` where the day is its class's (no cold warning, or a stronger alert whose
    chance is greater)."""
    beside = cell in cold.schools_beside
    if private.cold is None or not (weather is WeatherClass.COLD or beside):
        return None
    i = cell[0]
    found = _published_cold(
        private.cold.day(i, Before(closed=closed), cold.school_feels.get(cell)), settings
    )
    if found is None:
        return None
    other = weather if beside else WeatherClass.ADVISORY
    if not beside and cell not in cold.schools_advisories:
        return found
    theirs = float(private.p[i, SITUATION_POSITION[Situation.of(other, closed).key]])
    if percent(theirs) <= percent(found.p):
        return found
    return None if beside else other


def possible_outlooks(
    private: PrivateServe,
    days: Sequence[date],
    settings: Settings | None = None,
    coldest: float | None = None,
) -> frozenset[Forecast | NoThreat]:
    """Every outlook a pass with no previous chance for private schools
    (:attr:`Fit.NO_PRIVATE_PREVIOUS`) can give them on ``days``: each school in every
    situation (each weather, the day after or not), with the scope and own record its rates
    name there, said open or not, a winter alert out now or not on a day with no alert class, its
    alert over or not on a day with one, and the no-threat day. Such a pass's shared table is a
    subset once no late alert and no watch is named in it (``why.alert_from``, ``why.watch``: a
    start can be any minute, so :func:`forecast_file` makes a table that overflows again without
    them), so while there are no more than :data:`MAX_OUTLOOKS` that step never overflows.
    ``settings``: the published floor and ceiling, for the extreme cold warning days that start by
    ``cold_start`` (``private.cold``): each school's, at each feel of the morning, after a closing
    or not, and beside each stronger alert. ``coldest``: with ``cold_morning`` on, the most a very
    cold morning with no warning starts at; the days that start by it are then in too, with no word
    of how cold it feels or how often it does (:data:`~snowlight.predict.why.ColdWords`)."""
    generated = datetime(2000, 1, 1, tzinfo=UTC)
    found: set[Forecast | NoThreat] = {NoThreat(state="no_threat")}
    for k, situation in enumerate(SITUATIONS):
        counted = SITUATIONS[private.effective[k]]
        classed = bool(private.classed and private.classed[k])
        of: Of = "private_schools" if private.of_private[k] or classed else "districts"
        cells: set[tuple[float, float, bool, int, tuple[RecordDay, ...], bool, bool, bool]] = set()
        for i in range(len(private)):
            own = bool(private.own[i, k])
            record = tuple(private.records[i].get(counted.key, ())) if own else ()
            cells.add(
                (
                    float(private.p[i, k]),
                    float(private.q[i, k]),
                    own,
                    int(private.scope[i, k]),
                    record,
                    bool(private.whole[i, k]) if private.whole.size else False,
                    bool(private.thin.size and private.thin[i, k]),
                    bool(private.tropical.size and private.tropical[i]),
                )
            )
        for p, q, own, scope, record, whole, thin, tropical in cells:
            cell = _Cell(
                p=p,
                q=q,
                own=own,
                scope=SCOPES[scope],
                counted=counted,
                live=private.live[k],
                records={counted.key: record} if record else {},
                of=of,
                whole=whole,
                thin=thin,
                classed=classed,
                tropical=tropical,
            )
            # A day with no alert class may say a winter alert is out now, one with a class that
            # its alert is over.
            calm = situation.weather is WeatherClass.NONE
            for day in days:
                for said_open in (False, True):
                    for says in (False, True):
                        found.add(
                            _forecast(
                                cell, situation, day, None, generated, said_open=said_open,
                                alert_out=says and calm, alert_over=says and not calm,
                            )
                        )  # fmt: skip
    if private.cold is not None and settings is not None:
        found |= _possible_cold(private.cold, days, generated, settings)
    if coldest is not None and settings is not None:
        found |= _possible_mornings(private, days, generated, settings, coldest)
    return frozenset(found)


def _possible_mornings(
    private: PrivateServe,
    days: Sequence[date],
    generated: datetime,
    settings: Settings,
    most: float,
) -> set[Forecast | NoThreat]:
    """The outlooks of :func:`possible_outlooks` on a very cold morning with no cold warning out:
    in each situation, over each chance and late start a school has there, every whole percent the
    morning can give up to ``most``, with an advisory out, over or not, and its state's own number
    or not (which a day with a snow alert does not say)."""
    found: set[Forecast | NoThreat] = set()
    for k, situation in enumerate(SITUATIONS):
        if situation.weather is WeatherClass.COLD:
            continue
        calm = situation.weather is WeatherClass.NONE
        cells = {
            (float(p), float(q)) for p, q in zip(private.p[:, k], private.q[:, k], strict=True)
        }
        outs: tuple[Out | None, ...] = ("advisory", "over", None) if calm else ("advisory", None)
        for p, q in cells:
            cell = _Cell(
                p=p, q=q, own=False, scope="state", counted=situation, live=False, records={},
                of="private_schools",
            )  # fmt: skip
            for points, out, own, says in product(
                range(percent(p), percent(most) + 1), outs, (False, True) if calm else (False,),
                (False, True),
            ):  # fmt: skip
                today = functools.partial(
                    _forecast, cell, situation, days[0], None, generated,
                    alert_out=says and calm, alert_over=says and not calm,
                )  # fmt: skip
                morning = Morning(p=points / 100, start=most, feels=0, n=1.0, own=own, out=out)
                found.add(
                    _or_very_cold(today, morning, settings, steady=True, was=False, words="none")()
                )
    return found


def _possible_cold(
    starts: ColdStarts, days: Sequence[date], generated: datetime, settings: Settings
) -> set[Forecast | NoThreat]:
    """The outlooks of :func:`possible_outlooks` on an extreme cold warning day."""
    found: set[Forecast | NoThreat] = set()
    full, none = starts.line.settings.feels_full, starts.line.settings.feels_none
    named = [w for w in WeatherClass if w not in {WeatherClass.NONE, WeatherClass.ADVISORY}]
    kinds = {
        (float(starts.first[i]), float(starts.after[i]), float(starts.usual[i]), rests): i
        for i, rests in enumerate(starts.rests)
        if rests is not None
    }
    for i in kinds.values():
        for closed in (False, True):
            for feels in (None, *range(full, none + 1)):
                day = _published_cold(starts.day(i, Before(closed=closed), feels), settings)
                assert day is not None  # noqa: S101
                for weather in named:
                    cell = _cold_cell(day, situation := Situation.of(weather, closed))
                    for over, said_open in ((False, False), (True, False), (False, True)):
                        found.add(
                            _forecast(
                                cell, situation, days[0], None, generated, said_open=said_open,
                                alert_over=over,
                            )
                        )  # fmt: skip
    return found


@dataclass(frozen=True, slots=True)
class _Cell:
    """One unit's rates in one situation, and what its base says of them."""

    p: float
    q: float
    own: bool
    scope: Scope
    counted: Situation
    """The situation whose rates it publishes."""
    live: bool
    records: Mapping[str, tuple[RecordDay, ...]]
    of: Of
    whole: bool = False
    """The counted days are all the place's days of their weather (:func:`whole_weather`)."""
    thin: bool = False
    """The base names the nation for want of the region's days (never with ``live``: a
    situation counted over days read live names the nation's live record)."""
    q_rate: float | None = None
    """The delay rate among days with school, unrounded (``None``: taken from ``q``)."""
    classed: bool = False
    """The day is served from its storm class's level (:mod:`snowlight.predict.anchor`)."""
    standing: Standing = "usual"
    """The unit's standing in that class (a private school's is always usual)."""
    usual: float | None = None
    """The class's level at a usual district, which a standing is said against."""
    tropical: bool = False
    """The unit's exposure holds a tropical storm or hurricane warning day (a warning-class
    base says so: :func:`~snowlight.predict.why.class_base`)."""
    after: RecordState | None = None
    """The rates are this state's own record of the day after a winter closing (its base says
    so: :func:`~snowlight.predict.why.base_for`)."""
    lent: bool = False
    """With ``after``: the record is lent to a district of another state (its base says
    ``borrowed``)."""
    alert_record: tuple[AlertRecordState, bool] | None = None
    """The rates are this state's own record of the day's alert class, its later days where
    the flag is set (its base says so: :func:`~snowlight.predict.why.base_for`)."""
    record_floor: bool = False
    """With ``alert_record``: the rates are the record's advisory days', which the day's ice
    storm or blizzard warning starts no lower than (:data:`FLOORED_RECORD`)."""
    after_floor: bool = False
    """With ``after``: the day has an alert class of its own, right after a winter closing, and
    the rates are the record of the day after's, which it starts no lower than
    (:func:`_after_floor`)."""
    days_off: tuple[RecordState, DaysOffStorm] | None = None
    """The rates are this state's own record of the first school day after days off, and what was
    out over them (its base says so: :func:`~snowlight.predict.why.base_for`)."""
    by_high: HighStart | None = None
    """The rates are the ones the day's forecast high gives a day right after a winter closing
    (its base says so: :func:`~snowlight.predict.why.after_high_base`)."""
    cold: ColdDay | None = None
    """The rates are where the day's extreme cold warning starts it (its base says so:
    :func:`~snowlight.predict.why.cold_start_base`)."""
    morning: ColdMorningSaid | None = None
    """The rates are a very cold morning's with no cold warning out (its base says so:
    :func:`~snowlight.predict.why.cold_morning_base`)."""


@dataclass(frozen=True, slots=True)
class ColdPublished:
    """An extreme cold warning day (:class:`~snowlight.predict.cold_start.ColdDay`) with its
    chance and late start as published."""

    day: ColdDay
    p: float
    q: float


def _cold_day(
    starts: ColdStarts,
    cold: ColdBefore,
    cell: tuple[int, int],
    closed: bool,
    settings: Settings,
) -> ColdPublished | None:
    """A deployed district's extreme cold warning day (``cell``: its index and the day's place in
    the file), ``closed``: it had no school the school day before; ``None`` where the district
    takes no start (:func:`cold_starts`)."""
    kind = Before(closed=True) if closed else cold.districts.get(cell, Before())
    return _published_cold(starts.day(cell[0], kind, cold.feels.get(cell)), settings)


def _published_cold(day: ColdDay | None, settings: Settings) -> ColdPublished | None:
    if day is None:
        return None
    p, q = publish_rates(
        np.array([day.level]), np.array([day.q_rate]), settings.floor, settings.ceiling
    )
    return ColdPublished(day, float(p[0]), float(q[0]))


def _cold_cell(found: ColdPublished, situation: Situation, of: Of = "districts") -> _Cell:
    """An extreme cold warning day where it starts, named by the day's own class (a stronger
    alert's, where one is out beside the cold)."""
    return _Cell(
        p=found.p,
        q=found.q,
        q_rate=found.day.q_rate,
        own=False,
        scope="state",
        counted=situation,
        live=False,
        records={},
        of=of,
        cold=found.day,
    )


def _or_very_cold(  # noqa: PLR0913 - the day as without it, its morning and what the page has room for
    today: "functools.partial[Forecast]",
    morning: Morning | None,
    settings: Settings,
    *,
    steady: bool,
    was: bool,
    words: ColdWords = "all",
) -> "functools.partial[Forecast]":
    """The day as it is served: ``today``, as every other rule makes it, or its very cold morning
    with no cold warning (:mod:`snowlight.predict.cold_morning`) where that gives it more, in whole
    points. Never the sum, and never less. With a cold weather advisory out and both the same, a
    day of no other kind names the cold too. The late start stays the day's own share of the days
    with school.

    ``was``: the last file served the day from such a morning. A day that moves onto one or off
    one makes a new previous chance only where the last file's pass knew its feel (``steady``):
    else it moved for a switch, a new version or a forecast read for the first time."""
    if was:
        today = functools.partial(today, record_moved=not steady, alert_changed=True)
    if morning is None:
        return today
    item, cell = today(), today.args[0]
    share = cell.q_rate if cell.q_rate is not None else cell.q / (1.0 - cell.p)
    ps, qs = publish_rates(
        np.array([morning.p]), np.array([share]), settings.floor, settings.ceiling
    )
    p, q = float(ps[0]), float(qs[0])
    now, without = percent(p), percent(item.p_no_school)
    situation: Situation = today.args[1]
    calm = situation.weather is WeatherClass.NONE
    plain = calm and not item.why.reasons and item.why.base.kind in {"similar_days", "pooled"}
    if now < without or (now == without and not (plain and morning.out == "advisory")):
        return today
    said = ColdMorningSaid(
        morning,
        without=without if morning.out != "advisory" and (without > 1 or not calm) else None,
        words=words,
    )
    return functools.partial(
        today,
        adjusted=None,
        forecast_read=None,
        read=None,
        terms=NO_TERMS,
        extra=None,
        record_moved=not was and not steady,
        alert_changed=True,
        very_cold=_Cell(
            p=p, q=q, q_rate=share, own=False, scope="state", counted=situation, live=False,
            records={}, of=cell.of, morning=said,
        ),
    )  # fmt: skip


def _record_floor(  # noqa: PLR0913, PLR0917 - the model, the cell and what the forecast made
    model: ServeModel,
    index: int,
    weather: WeatherClass,
    k: int,
    later: bool,
    moved: Moved | None,
) -> AlertLevel | None:
    """An ice storm or blizzard warning day's floor (:data:`FLOORED_RECORD`) in a district whose
    state's record serves its advisory days: the record's advisory level for the same day (a
    later day after a day with no school), with the day's own late-start share, where it is
    over the chance the class and the forecast give the day (whole percent); else ``None``."""
    mine = model.alert_record.get(index)
    if mine is None or weather not in FLOORED_RECORD:
        return None
    advisory = mine.get((int(WeatherClass.ADVISORY), later))
    if advisory is None or not advisory.on:
        return None
    if model.plain is not None:
        # A floor stays one: a district's own part raises it with its advisory days, never less.
        bare = model.plain.alert_record.get(index, {}).get((int(WeatherClass.ADVISORY), later))
        advisory = max(advisory, bare or advisory, key=lambda level: level.p)
    shown = moved.p_no_school if moved is not None else float(model.p[index, k])
    if percent(advisory.p) <= percent(shown):
        return None
    q_rate = float(model.q_rate[index, k])
    settings = model.artifact.settings
    p, q = publish_rates(
        np.array([advisory.level]), np.array([q_rate]), settings.floor, settings.ceiling
    )
    return replace(advisory, p=float(p[0]), q=float(q[0]), q_rate=q_rate)


def _after_floor(
    model: ServeModel,
    index: int,
    k: int,
    level: "AlertLevel | ColdPublished | None",
    moved: Moved | None,
) -> AfterRecord | None:
    """An alert class day's floor right after a winter closing (the lead's ruling of Dec 19,
    2026): the district's record of the day after (``model.after_record``, its own state's or
    Missouri's lent), with the day's own late-start share, where it is over the chance the
    day's class (or its state's record of the class, ``level``) and the forecast give it
    (whole percent); else ``None``, as where the district has no such record. Missouri's alert
    days on its record are all over it."""
    record = model.after_record.get(index)
    if record is None:
        return None
    shown = (
        moved.p_no_school
        if moved is not None
        else level.p
        if level is not None
        else float(model.p[index, k])
    )
    if percent(record.p) <= percent(shown):
        return None
    q_rate = float(model.q_rate[index, k]) if model.q_rate.size else record.q_rate
    settings = model.artifact.settings
    p, q = publish_rates(
        np.array([record.level]), np.array([q_rate]), settings.floor, settings.ceiling
    )
    return replace(record, p=float(p[0]), q=float(q[0]), q_rate=q_rate)


def _high_floor(  # noqa: PLR0913, PLR0917 - as _after_floor, and the day's high
    model: ServeModel,
    index: int,
    k: int,
    level: "AlertLevel | ColdPublished | None",
    moved: Moved | None,
    high: int | None,
) -> HighStart | None:
    """An alert class day's floor right after a winter closing by its forecast ``high``
    (``model.after_high``), with the day's own late-start share, where it says more than the day's
    own chance and than the flat record that holds the day up (:func:`_after_floor`; whole
    percent); else ``None``, as where the district has no such record, its state takes the flat
    number alone or the high was not read."""
    rule, record = model.after_high, model.after_record.get(index)
    if rule is None or record is None or high is None:
        return None
    shown = (
        moved.p_no_school
        if moved is not None
        else level.p
        if level is not None
        else float(model.p[index, k])
    )
    q_rate = float(model.q_rate[index, k]) if model.q_rate.size else record.q_rate
    start = rule.start(index, high, q_rate)
    if start is None or percent(start.p) <= percent(max(shown, record.p)):
        return None
    return start


def _high_cell(start: HighStart, situation: Situation) -> _Cell:
    """A district's day right after a winter closing at the chance its forecast high gives it
    (``model.day_after_high``), with an alert class of its own or with none."""
    return _Cell(
        p=start.p,
        q=start.q,
        q_rate=start.q_rate,
        own=False,
        scope="state",
        counted=situation,
        live=False,
        records={},
        of="districts",
        by_high=start,
    )


def _alert_cell(level: AlertLevel, situation: Situation, *, floor: bool = False) -> _Cell:
    """A district's alert day from its state's own record (``model.alert_levels``): the
    record's chance and late start, said over the state's days of the class (``floor``: of its
    advisory days, an ice storm or blizzard warning day's floor)."""
    return _Cell(
        p=level.p,
        q=level.q,
        q_rate=level.q_rate,
        own=False,
        scope="state",
        counted=situation,
        live=False,
        records={},
        of="districts",
        alert_record=(level.state, level.later),
        record_floor=floor,
    )


def _days_off_cell(record: AfterRecord, storm: DaysOffStorm, situation: Situation) -> _Cell:
    """A district's first school day after days off a winter storm was out over, from its state's
    own record (``model.days_off``), said over the state's days like it."""
    return _Cell(
        p=record.p,
        q=record.q,
        q_rate=record.q_rate,
        own=False,
        scope="state",
        counted=situation,
        live=False,
        records={},
        of="districts",
        days_off=(record.state, storm),
    )


def _restarted(  # noqa: PLR0913, PLR0917 - the models, the cell and what the last file said of it
    model: ServeModel,
    serving: ServeModel,
    cell: tuple[int, int, WeatherClass],
    last_class: tuple[str, int] | None,
    last_record: tuple[tuple[WeatherClass, bool, bool], int] | None,
    alert_level: AlertLevel | None,
    floored: bool,
) -> bool:
    """Whether the level under a district's alert day differs from the last file's though the day
    is of the same kind: its own part started or stopped counting for it (:func:`served_from`:
    the morning after its own day without school), or its state's record moved with the part. Not
    a change in the weather, so no new previous chance. ``last_class`` and ``last_record``: the
    base the last file gave the day (:data:`LastBases`, :data:`RecordBases`)."""
    index, k, weather = cell
    if alert_level is not None:
        mine = ((weather, alert_level.later, floored), percent(alert_level.p))
        return last_record is not None and last_record[0] == mine[0] and last_record != mine
    return (
        model.plain is not None
        and last_class is not None
        and last_class[0] == CLASS_OF_WEATHER.get(int(weather))
        and last_class[1] != percent(float(serving.p[index, k]))
    )


def _level_moved(
    moved: frozenset[str], last: tuple[str, int] | None, weather: WeatherClass
) -> bool:
    """Whether the last file served the unit-day from the storm class ``weather`` is in now,
    and that class's level moved since (:func:`_class_moves`)."""
    return last is not None and last[0] in moved and last[0] == CLASS_OF_WEATHER.get(int(weather))


def _forecast(  # noqa: PLR0912, PLR0913, PLR0915 - one unit, one day, and its last chance
    cell: _Cell,
    situation: Situation,
    day: date,
    earlier: Earlier | None,
    generated: datetime,
    *,
    said_open: bool = False,
    terms: TermsModel = NO_TERMS,
    extra: DayInputs | None = None,
    limits: tuple[float, float] = (FLOOR, 0.99),
    announces: datetime | None = None,
    outlook: tuple[float, float, OutlookReason] | None = None,
    adjusted: Moved | None = None,
    forecast_read: bool | None = None,
    last_read: bool = False,
    level_moved: bool = False,
    read: Read | None = None,
    trial: tuple[int, int, Callable[[int, int, float | None], TrialReason]] | None = None,
    trial_moved: bool = False,
    record_moved: bool = False,
    alert_changed: bool = False,
    alert_out: bool = False,
    alert_over: bool = False,
    alert_from: AlertFrom | None = None,
    watch: DayWatch | None = None,
    very_cold: _Cell | None = None,
) -> Forecast:
    """One unit's forecast for one school day. ``said_open``: the unit said school is on that
    day, so its chance of no school is the floor and of a delay 0 (:mod:`snowlight.predict.
    opens`), with the line that takes the rest of the base away, and no previous chance: the
    line shows what the chance was and why it fell (contract C3; it keeps the file's worst
    case within budget). ``terms`` and ``extra``: the reasons on top of the base
    (:mod:`snowlight.predict.reasons`, never on a day said open); ``limits``: the published
    floor and ceiling; ``announces``: the unit's usual posting time that day. ``adjusted``:
    the day's chance and lines with the forecast on its class level (advisory-sane L5), never
    on a day said open; ``forecast_read``: its forecast was read for that (moved or not;
    ``None``: the adjustment is not on for it); ``last_read``: the pass that made the last file
    read its forecast too; ``level_moved``: the last file served the day from the same storm
    class's level, and that level moved since (:func:`_level_moved`). ``trial``: C in whole
    percent, the district and its step's maker (stage 2): the chance shown is C, the late start
    A's held under 1 - C, and the trial's step is the last line; ``trial_moved``: the last file
    and this one differ in whether C served the day, or served it under another fit or phase (a
    regime change, never a change in the weather: no new previous chance, the level-moved rule's
    way); ``record_moved``: one of the last file and this one serves the day from its state's
    record of the day after (or of the days off) and the other does not (the same: not a change in
    the weather); ``alert_changed``: the day's own alert is another than in the last file, and one
    of the two is served from its state's own level and not its class's (a change in the weather,
    whatever each starts from: its previous chance is made).
    ``alert_out``: a winter alert is out for the unit now though none counts for the day
    (``why.alert_out``), and ``alert_from`` the one that starts on the day too late to count
    (``why.alert_from``, only with the other). ``alert_over``: the day's class comes only from
    alerts that are over (``why.alert_over``, where the base names the day's alert or weather).
    ``watch``: the watch out for the day (``why.watch``, only on a day with no alert class, and
    never on a day said open: the page says that a warning would raise the chance, and there none
    does). ``very_cold``: the cell of its very cold morning, which the day is served from in the
    place of ``cell`` (:func:`_or_very_cold`)."""
    if very_cold is not None:
        cell = very_cold
    if said_open:
        watch = None
    p, q = cell.p, cell.q
    floor = FLOOR if said_open else None
    lines = None
    if floor is None and outlook is not None:
        lines = Moved(p_no_school=outlook[0], p_delay=outlook[1], reasons=(outlook[2],))
    elif floor is None and adjusted is not None:
        lines = adjusted
    elif floor is None and extra is not None:
        lines = moved(
            p,
            q,
            situation.weather,
            cell.counted.weather,
            terms,
            extra,
            limits[0],
            limits[1],
            q_rate=cell.q_rate,
        )
    shown = floor if floor is not None else p if lines is None else lines.p_no_school
    delay = 0.0 if said_open else q if lines is None else lines.p_delay
    step: TrialReason | None = None
    if trial is not None and floor is None:
        c, index, make_step = trial
        held = min(delay, round(1 - c / 100, 2))
        step = make_step(index, c - round(shown * 100), delay if held < delay else None)
        shown, delay = c / 100, held
    record = record_for(cell.records.get(cell.counted.key, ()), day) if cell.own else None
    previous: PreviousChance | None = None
    if earlier is not None and not said_open:
        last_p, last_previous, last_at, last_classed, last_stormy, last_lines = earlier
        storm = situation.weather != WeatherClass.NONE
        # A storm-class day's chance moved by the forecast against one at its class level
        # with no forecast read (advisory-sane L5) is not a change in the weather: the forecast
        # arriving (the last pass did not read it, or is not known to have: its read failed, or
        # another process made its file, so its class level may be a failed read's: S-R2-3) or
        # this pass's read failing with no last lines to keep.
        # A class-level chance with lines is a moved one: no other line is said on a class base.
        # Kept where both passes read it: a forecast that moved the chance less than a point the
        # pass before and moves it now is a change.
        # A no-alert day the snow-follow switch adjusts is held to the same rule: its raise
        # arriving, or lost to a failed read, is not the weather; and so is a state record's
        # alert day the forecast moves (its base names the record, not the class). A day's first
        # file has no last chance at all, so the forecast it opens with is never a change.
        adjusts = forecast_read is not None
        follow = adjusts and (not storm or cell.alert_record is not None)
        last_moved = (last_classed or follow) and last_lines
        now_moved = lines is not None
        arrived = now_moved and adjusts and not last_moved and not last_read
        lost = last_moved and not now_moved and not forecast_read
        unread_change = arrived or lost
        if (
            last_at >= generated
            or (
                last_classed != (cell.classed or cell.cold is not None)
                and last_stormy
                and storm
                and not alert_changed
            )
            or (cell.classed and last_classed and storm and unread_change)
            or (follow and unread_change)
        ):
            # A storm day's chance from the other method (the chain's before its class level
            # served, or the class level's after ``serve.anchor`` is turned off) is not an
            # earlier forecast: "Down from 93%" would read as the storm weakening, "Up from 7%"
            # as it worsening. A quiet day's chance before an alert came, or a storm day's
            # before it passed, is one: "Up from 3% at 5 PM" stays.
            previous = None
        elif (level_moved and cell.classed) or trial_moved or record_moved:
            # The class level itself moved since the last file (a refit on a newly labeled
            # date, a take-back, a deploy): not a change in the weather, so no new "Up from"
            # is made from the last file. A previous chance that file already carried stays
            # only where it was made before this file and the chance now shown is on the same
            # side of it as the last file's chance was, in whole percents: "Up from 44%",
            # carried at 45%, stays at 47% and goes at 38% or 44%.
            if last_previous is not None and last_previous.at < generated:
                was = round(last_previous.p_no_school * 100)
                before, now = round(last_p * 100), round(shown * 100)
                if (before > was and now > was) or (before < was and now < was):
                    previous = last_previous
        elif round(last_p * 100) != round(shown * 100):
            previous = PreviousChance(p_no_school=last_p, at=last_at)
        elif last_previous is not None and last_previous.at < generated:
            previous = last_previous
    why = why_for(
        cell.counted,
        p,
        cell.own,
        cell.scope,
        situation,
        live=cell.live,
        of=cell.of,
        said_open=floor,
        whole=cell.whole,
        thin=cell.thin and not cell.live and not cell.classed,
        classed=cell.standing if cell.classed else None,
        usual=cell.usual,
        tropical=cell.tropical,
        after=cell.after,
        alert_record=cell.alert_record,
        record_floor=cell.record_floor,
        lent=cell.lent,
        after_floor=cell.after_floor,
        days_off=cell.days_off,
        by_high=None if cell.by_high is None else (cell.by_high.high, cell.by_high.lower),
        cold=cell.cold,
        morning=None if cell.morning is None else _advisory_news(cell.morning, previous, shown),
    )
    if lines is not None:
        why = Why(base=why.base, reasons=lines.reasons)
    if step is not None:
        why = Why(base=why.base, reasons=(*why.reasons, step))
    if (
        read is not None
        and floor is None
        and outlook is None
        and cell.classed
        and cell.of == "districts"
        and why.base.kind == "class"
    ):
        # What the forecast step read (WHY-TRANSPARENT): a forecast left out, or what it read.
        why = Why(base=why.base, reasons=why.reasons, **read.fields())  # type: ignore[arg-type]
    if (
        (alert_out or watch is not None)
        and situation.weather is WeatherClass.NONE
        and getattr(why.base, "alert", None) is None
        and getattr(why.base, "weather", None) is None
    ):
        # Only a base that names no alert's days can be read as "none is out" (a calm day).
        why = Why(
            base=why.base,
            reasons=why.reasons,
            alert_out=alert_out,
            alert_from=alert_from if alert_out else None,
            watch=watch,
        )
    if alert_over and (
        getattr(why.base, "alert", None) is not None
        or getattr(why.base, "weather", None) is not None
    ):
        # Every base that names the day's alert is said as "is out"; this one was, and is over.
        why = why.model_copy(update={"alert_over": True})
    weather = reasons_for(situation.weather)
    if outlook is not None and floor is None and outlook[2].f is not None:
        # The outlook's forecast is weather forecast (spec-f s. 8): snow, ice or cold.
        named = OUTLOOK_REASON[outlook[2].f[0]]
        weather = weather if named in weather else (*weather, named)
    return Forecast(
        state="forecast",
        p_no_school=shown,
        p_delay=delay,
        reasons=weather,
        previous=previous,
        announces_at=announces,
        why=why,
        record=record,
    )


def _advisory_news(
    said: ColdMorningSaid, previous: PreviousChance | None, shown: float
) -> ColdMorningSaid:
    """``said``, its advisory as new where it came out after the chance the day shows as its last,
    and the chance went up from there."""
    one = said.morning
    new = (
        one.out == "advisory"
        and one.seen is not None
        and previous is not None
        and previous.at < one.seen
        and percent(previous.p_no_school) < percent(shown)
    )
    return replace(said, new=True) if new else said


def pass_days(now: datetime, config: PredictConfig) -> tuple[date, date]:
    """The days a pass forecasts."""
    return forecast_days(now, config.serve.forecast_zone)


def _alerted(weather: WeatherClass | None, *, winter: bool = False) -> bool:
    """Whether a unit's class for a day is an alert class (``None``: not known, so it is not);
    ``winter``: a winter one, not a hurricane or tropical storm warning's."""
    if weather is None or weather is WeatherClass.NONE:
        return False
    return not (winter and weather is WeatherClass.TROPICAL)


def closed_before(closed_on: ClosedOn | None, day: date) -> frozenset[int]:
    """The units that had no school for weather on the school day before ``day``. One calendar
    tells that day everywhere, the record of the day after's
    (:func:`snowlight.predict.day_after.closed_day`): a weekend and one day off back at most, so
    no closing before a longer break is ever "the day before", and a day most Missouri districts
    have off has none."""
    if closed_on is None or not is_school_day(day):
        return frozenset()
    found = day_after.closed_day(day)
    return frozenset() if found is None else closed_on(found) or frozenset()


def morning_minute(labels: LabelSettings) -> int:
    """The minute of the day (local) a school's morning status is read at: the labels' read
    window's end (``labels.read_until``, 09:30), the minute the labels' record of a day off
    reads too. Taken from the settings here: no pass reads any part of the record."""
    return labels.read_until.hour * 60 + labels.read_until.minute


def _no_school_schools(
    timeline: DayTimeline, served: Container[int] | None = None, morning: int | None = None
) -> tuple[set[int], set[int]]:
    """The schools (of ``served`` where given) that showed closed or remote on the timeline's
    day: those for a weather reason, and those with no reason named. A school counts when its
    status at the morning read's end (its last change before minute ``morning`` of the day,
    local, :func:`morning_minute`) or at the day's last change is closed or remote, each view
    with its own reason, as the labels' record counts a day off: a source that swaps a day's
    line for the next day's before midnight takes the day's status back at its last change.
    ``morning`` ``None``: the day's last change alone."""
    reasoned: set[int] = set()
    unreasoned: set[int] = set()
    start = 0
    for school, count in zip(timeline.schools(), timeline.counts, strict=True):
        if served is not None and school not in served:
            start += count
            continue
        views = [start + count - 1]
        if morning is not None:
            before = [p for p in range(start, start + count) if timeline.minutes[p] < morning]
            views += before[-1:]
        for view in views:
            status, reason = timeline.statuses[view], timeline.reasons[view]
            if status not in NO_SCHOOL:
                continue
            if reason in WEATHER_REASONS:
                reasoned.add(school)
            elif reason is None:
                unreasoned.add(school)
        start += count
    return reasoned, unreasoned


def _other_directory(timeline: DayTimeline, model: ServeModel) -> bool:
    own = model.directory.content_sha256
    return timeline.directory != model.directory.stamp or (
        own is not None and timeline.content_sha256 is not None and timeline.content_sha256 != own
    )


def closed_districts(  # noqa: PLR0913 - the timeline, the model, the share and the rules
    timeline: DayTimeline,
    model: ServeModel,
    share: float,
    classes: Sequence[WeatherClass | None] | None = None,
    *,
    alerted: bool = False,
    morning: int | None = None,
) -> frozenset[int]:
    """The deployed districts that had no school for weather on the timeline's day: at least
    ``share`` of their eligible schools showed closed or remote at the morning read's end
    (minute ``morning`` of the day, local; ``None``: not read) or at the day's last change
    (:func:`_no_school_schools`), for a weather reason, or with no reason named on a day the
    district's weather class was an alert class (the label rule,
    :func:`snowlight.predict.labels.weather_positive`). ``classes``: each deployed district's
    class that day, in index order; a district whose class is not known (``None``, or no
    ``classes``) counts only closings that name a weather reason. ``alerted``: only the
    districts whose class that day is a winter alert class, not a hurricane or tropical storm
    warning's (the day after a winter closing that a state's record counts,
    :class:`AfterRecord`).

    The timeline's school indexes must be the deployed directory's: the same stamp and, when
    both name one, the same content digest. An emptied timeline (no digest) holds no school.

    Raises:
        ServeError: the timeline is for another directory and shows a closing for a weather
            reason (its indexes cannot be read against this one: the pass goes dark rather
            than drop the day after). Closings with no reason named on such a timeline are
            left out, as before.
        ValueError: ``classes`` does not hold one class for each deployed district.
    """
    closed, unreasoned = _no_school_schools(timeline, morning=morning)
    if _other_directory(timeline, model):
        if closed:
            raise ServeError(f"the day timeline of {timeline.day} indexes another directory")
        return frozenset()
    if classes is not None and len(classes) != len(model.eligible):
        raise ValueError("a class is needed for each deployed district")
    found: set[int] = set()
    either = closed | unreasoned  # made once: a storm day's sets hold thousands of schools
    for index, schools in enumerate(model.eligible):
        known = classes[index] if classes is not None else None
        under = _alerted(known)
        if not schools.size or (alerted and not _alerted(known, winter=True)):
            continue
        counted = either if under else closed
        if sum(1 for s in schools.tolist() if s in counted) >= share * schools.size:
            found.add(index)
    return frozenset(found)


def closed_private(
    timeline: DayTimeline,
    model: ServeModel,
    classes: Mapping[int, WeatherClass | None] | None = None,
    *,
    morning: int | None = None,
) -> frozenset[int]:
    """The served private schools (directory positions) that showed closed or remote at the
    morning read's end (minute ``morning`` of the day, local; ``None``: not read) or at the
    day's last change (:func:`_no_school_schools`), for a weather reason, or with no reason
    named on a day the school's weather class was an alert class (``classes``, by directory
    position; a school whose class is not known counts only a weather reason). A timeline for
    another directory gives none (:func:`closed_districts` darkens the pass for it when it
    shows a closing)."""
    private = model.private
    if private is None or _other_directory(timeline, model):
        return frozenset()
    served = frozenset(private.positions.tolist())
    closed, unreasoned = _no_school_schools(timeline, served, morning)
    known = classes if classes is not None else {}
    return frozenset(closed | {s for s in unreasoned if _alerted(known.get(s))})

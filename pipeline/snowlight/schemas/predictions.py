"""``predictions/latest.json``: the chance of a weather closure or delay, per district and day.

Each district has one entry per day in ``days``, in the same order, and its own IANA
``time_zone``: every local day and wall-clock time of the district is in it. An entry
is one of two states, told apart by ``state``:

* ``forecast``: a school day; the entry gives ``p_no_school`` (closed or remote, from
  0.01 to 0.99: never a certainty) and ``p_delay`` (a delayed start), the weather behind
  them (none when none is forecast), and always how the chance adds up. The two outcomes
  exclude each other, so their sum is at most 1. Every school day has one, weather or
  not: every school gets a chance every school day.
* ``no_threat``: a day that is not a school day (a weekend, Thanksgiving Thursday and
  Friday, 24 December to 1 January): no school, so no chance to give.

There is no "not enough data": the site always gives a number. A storm-class day (an
advisory, a warning, a cold warning) starts from the class's level (``ClassBase``); a day with
no alert from the district's own record, or, where that is too short, a pooled base, the record
of the districts around it (``PooledBase``). A district without an entry has no forecast yet,
and the site shows none for it.

What the school panel's chance section shows, and what a forecast carries for it
(every part may be null where the engine cannot give it; the site then leaves that
part out, and never fills it in):

* ``previous``: the chance the run before gave the same district and day, and when
  that run was made ("Up from 41% at 5 PM"). A day whose chance a ``said_open`` line takes
  down carries none: the line already shows what the chance was and why it fell, and the
  file's worst case stays within its size budget.
* ``announces_at`` and ``buses_at``: when the district usually posts its decision
  for this day (that day or the evening before, before the buses), and when its first
  buses usually run that day (on the day, in the district's time zone).
* ``hours``: one weather measure an hour up to the bus hour, for the chart: the
  snow on the ground since the storm began (with its low-to-high range at the bus
  hour), or how cold it will feel.
* ``why``: how the chance adds up. A base chance with its reason, then reasons of
  typed kinds, each with its whole-number points, and each kind's points on the side
  its weather pushes (sun always takes away; ice always adds). The base plus every
  reason's points is exactly the chance of no school in whole percent. The file
  carries only kinds and numbers; the site writes every sentence (``web/src/copy.ts``).
* ``record``: the district's own record in days like this one (the date, the snow
  and what the district did), shown under the reason it proves.
* ``events``: weather that already happened, with its time ("Snow stopped, 8
  inches in all").

A district's ``neighbors`` are the districts next door, whose posted statuses in
``live/closings.json`` the site lists as the evening's early signals: every other
district with a school within :data:`NEIGHBOR_MILES` miles of one of this district's
schools, nearest first, at most :data:`MAX_NEIGHBORS`.
"""

from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, time, timedelta
from enum import StrEnum
from itertools import pairwise
from typing import Annotated, ClassVar, Final, Literal, Self
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AfterValidator, BeforeValidator, Field, model_validator

from snowlight.schemas.base import EXACT_INT, CompactModel, exact_int
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.scalars import (
    ChanceOfNoSchool,
    DistrictIndex,
    LocalDate,
    Percent,
    Probability,
    SchemaVersion,
    SchoolIndex,
    UtcInstant,
)
from snowlight.schemas.vocab import Reason, Status

MAX_DAYS = 3
# Districts next door: a school within this many miles of one of the district's schools.
NEIGHBOR_MILES = 10
MAX_NEIGHBORS = 12
# A private school's districts next door: a short list (the panel shows the first few that post).
MAX_SCHOOL_NEIGHBORS = 4
# The distinct outlooks the private schools' days name. Once a learned file counts a situation
# over the districts around each school, each school's nearby rates are its own, and the
# outlooks with no previous chance can number in the thousands; the size budget holds this
# many of the longest with no previous chance (serve.Fit.NO_PREVIOUS, tests/predict/
# test_loop.py), each index still of four digits.
MAX_OUTLOOKS = 9000
# The distinct time zones the private schools name (the contiguous states hold about 30).
MAX_ZONES = 64
# The small files predictions/latest.json is also cut into (snowlight.predict.parts).
PARTS: Final = 127
# The chart runs at most a day and a half, an hour a bar.
MAX_HOURS = 36
# The district's record under a reason: its most recent days like this one.
MAX_RECORD_DAYS = 8
_HOUR = timedelta(hours=1)
_WHOLE = 100
# A winter alert counts for a day when it starts before 9:00 on it, on the school's own clock
# (config/predict.yaml weather.window_until; tests/predict/test_alert_from.py holds the two equal).
ALERT_COUNTS_UNTIL = time(9)
# An IANA zone name, as the site's Intl reads it: "America/Chicago".
TIME_ZONE_PATTERN = r"^[A-Z][A-Za-z_]+(/[A-Z][A-Za-z0-9_+-]+)+$"


def _known_zone(value: str) -> str:
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValueError(f"{value!r} is not an IANA time zone") from error
    return value


def _tenths(value: float) -> float:
    if round(value, 1) != value:
        raise ValueError(f"a measure is given in tenths, not {value!r}")
    return value


type Inches = Annotated[
    float,
    Field(ge=0.0, le=120.0, description="Inches of snow or ice, in tenths (6.5, not 6.53)."),
    AfterValidator(_tenths),
]

type TimeZoneName = Annotated[
    str,
    Field(
        pattern=TIME_ZONE_PATTERN,
        description="An IANA time zone: every local day and wall-clock time of the district.",
    ),
    AfterValidator(_known_zone),
]

type Fahrenheit = Annotated[
    int, Field(ge=-80, le=130, description="How cold or warm it feels, in whole degrees F.")
]

type Points = Annotated[
    int,
    Field(
        ge=-100,
        le=100,
        description="Whole percentage points a reason adds to the chance, or below 0 takes away.",
    ),
]

type AlertKind = Annotated[
    Literal[
        "winter_storm_warning",
        "winter_weather_advisory",
        "ice_storm_warning",
        "blizzard_warning",
        "extreme_cold_warning",
    ],
    Field(description="The weather alert a district's base chance is counted over."),
]


type CountedWeather = Annotated[
    Literal["advisory", "cold", "lake_snow", "tropical"],
    Field(
        description=(
            "The weather of the days a base counts, for a class whose alerts have no one "
            "alert kind: advisory (winter weather, freezing rain and lake effect snow "
            "advisories), cold (extreme cold and wind chill warnings), lake_snow (lake "
            "effect snow warnings), tropical (hurricane and tropical storm warnings)."
        )
    ),
]


class PreviousChance(CompactModel):
    """The chance of no school the run before this one gave the same district and day."""

    p_no_school: ChanceOfNoSchool
    at: UtcInstant = Field(description="When that run was made.")


class HourSpan(CompactModel):
    """Hours of an hourly series, by position: first to last, both included."""

    first: Annotated[int, Field(ge=0, lt=MAX_HOURS)]
    last: Annotated[int, Field(ge=0, lt=MAX_HOURS)]


class Hours(CompactModel):
    """One weather measure, an hour at a time from ``start`` to the bus hour, for the chart.

    ``snow_total``: the snow on the ground since the storm began, in inches, at each
    hour (snow that fell before ``start`` included, so the first value may be above 0);
    ``low`` and ``high`` bound it at the bus hour; ``heavy`` marks the hours the snow
    falls fastest (value i is the snow on the ground at ``start`` + i hours, so the
    heaviest snow falls from ``start`` + (first - 1) hours to ``start`` + last hours).
    ``wind_chill``: how cold it will feel each hour, in degrees F; no range, no heavy hours.
    """

    kind: Literal["snow_total", "wind_chill"]
    start: UtcInstant = Field(description="The first value's hour, on the hour.")
    values: Annotated[
        tuple[Annotated[float, Field(ge=-80.0, le=130.0), AfterValidator(_tenths)], ...],
        Field(
            min_length=2,
            max_length=MAX_HOURS,
            description=(
                "One value an hour, in tenths: inches of snow on the ground since the storm "
                "began, or degrees F."
            ),
        ),
    ]
    low: Inches | None = None
    high: Inches | None = None
    heavy: HourSpan | None = None

    @model_validator(mode="after")
    def _check(self) -> Self:
        if self.start.minute or self.start.second:
            raise ValueError("hourly start must be on the hour")
        if (self.low is None) != (self.high is None):
            raise ValueError("hourly low and high come together")
        last = self.values[-1]
        if self.kind == "wind_chill":
            if self.low is not None or self.heavy is not None:
                raise ValueError("a wind chill series has no range and no heavy hours")
            return self
        if any(value < 0 for value in self.values):
            raise ValueError("a snow total is never below 0")
        if any(later < earlier for earlier, later in pairwise(self.values)):
            raise ValueError("snow on the ground since the storm began never goes down")
        if self.low is not None and self.high is not None and not self.low <= last <= self.high:
            raise ValueError("the total at the bus hour is outside its low-to-high range")
        if self.heavy is not None:
            span = self.heavy
            if not 1 <= span.first <= span.last < len(self.values):
                raise ValueError("heavy hours must lie within the series, after its first hour")
        return self

    def hour(self, position: int) -> datetime:
        """The moment value ``position`` is for."""
        return self.start + position * _HOUR


# The night chart (docs/predict.md, "The night chart"): one definition of its day and window,
# shared by the pipeline, the validators and (as web/src/data/night.ts) the site.

NIGHT_AHEAD: Final = timedelta(hours=17)
"""The night day of a moment is the local date of the moment plus this: from 07:00 local on
D-1 to before 07:00 local on D, the day is D."""
NIGHT_FROM: Final = time(18)
"""A night chart never starts before 18:00 local on the evening before its day."""
NIGHT_END: Final = time(7)
"""A night chart ends at 07:00 local on its day."""
NIGHT_CLOSE: Final = time(6)
"""A night chart is written and shown only before 06:00 local on its day, so its last hour (to
07:00) is still ahead."""
NIGHT_MIN_INCHES: Final = 1.0
"""The district's 50% value of the new snow over the chart must reach this."""
NIGHT_MAX_AGE: Final = timedelta(minutes=150)
"""``generated_at - night_at`` at most this: the oldest NBM cycle a pass may chart from."""
NIGHT_MAX_BARS: Final = 13
"""The most hours a night chart holds (18:00 to 07:00)."""
NIGHT_MAX_LEAST: Final = 99.9
NIGHT_MAX_HIGH: Final = 99.0
NIGHT_TENTHS_BELOW: Final = 2.0
"""A range whose high end is under this is given in tenths; otherwise in whole inches."""
NIGHT_SPANS: Final = (3, 4)
"""The heaviest span is this many hours long."""


def night_day(moment: datetime, zone: str) -> date:
    """The school day whose night chart a moment belongs to: the local date of the moment plus
    17 hours (wall-clock hours, as aware arithmetic in one zone adds them)."""
    return (moment.astimezone(ZoneInfo(zone)) + NIGHT_AHEAD).date()


def night_close(day: date, zone: str) -> datetime:
    """When the night chart for ``day`` closes: 06:00 local on the day, in UTC."""
    return datetime.combine(day, NIGHT_CLOSE, tzinfo=ZoneInfo(zone)).astimezone(UTC)


def night_open(moment: datetime, zone: str) -> bool:
    """Whether a moment is inside its night day's chart window: from 07:00 local on D-1 (true
    by construction of :func:`night_day`) to before :func:`night_close`."""
    return moment < night_close(night_day(moment, zone), zone)


def night_window(moment: datetime, zone: str) -> tuple[datetime, datetime]:
    """The chart's Start and End for a pass at ``moment``, in UTC: Start is the first whole hour
    after the moment, never before 18:00 local on the evening before; End is 07:00 local on the
    night day."""
    day = night_day(moment, zone)
    local = ZoneInfo(zone)
    after = moment.astimezone(UTC).replace(minute=0, second=0, microsecond=0) + _HOUR
    evening = datetime.combine(day - timedelta(days=1), NIGHT_FROM, tzinfo=local).astimezone(UTC)
    end = datetime.combine(day, NIGHT_END, tzinfo=local).astimezone(UTC)
    return max(after, evening), end


def night_hours(moment: datetime, zone: str) -> int:
    """The chart's hours (its bars after the empty first instant) for a pass at ``moment``."""
    start, end = night_window(moment, zone)
    return max(0, round((end - start) / _HOUR))


def _night_fail(check: str) -> None:
    raise ValueError(f"night: {check}")


class NightSnow(CompactModel):
    """New snow (not depth) in NOAA's National Blend of Models (NBM), deterministic 1-hour
    snowfall, at the district's deciding schools: an hour at a time from Start (the first whole
    hour after ``generated_at``, never before 18:00 local the evening before) to End (07:00
    local on the day), from the one cycle the file's ``night_at`` names (docs/predict.md, "The
    night chart"). Every number is a sum of the cycle's own 1-hour amounts.

    ``least[i]``: at every deciding school, at least this much new snow falls from Start to the
    end of hour i (Start + i + 1 hours), in tenths rounded down. ``low`` and ``high``: every
    deciding school's total from Start to End lies between them (tenths when ``high`` is under
    2, else whole inches). ``heavy``: the heaviest span, from Start + first to Start + last
    hours (3 or 4 hours), where every deciding school's heaviest 3 hours fall."""

    least: Annotated[
        tuple[Inches, ...],
        Field(
            min_length=1,
            max_length=NIGHT_MAX_BARS,
            description=(
                "One value an hour from Start: the least new snow at any deciding school from "
                "Start to that hour's end, in tenths rounded down."
            ),
        ),
    ]
    low: Inches
    high: Inches
    heavy: (
        Annotated[
            tuple[Annotated[int, Field(ge=0, le=NIGHT_MAX_BARS)], ...],
            Field(min_length=2, max_length=2),
        ]
        | None
    ) = Field(
        default=None,
        description="The heaviest span's first and last hour from Start: 3 or 4 hours apart.",
    )

    @model_validator(mode="after")
    def _check(self) -> Self:
        check_night_fields(self)
        return self


def check_night_fields(night: NightSnow) -> None:
    """The checks of a night on its own (``least_bound``, ``least_falls``, ``range``,
    ``heavy``), each a ``ValueError("night: <check>")``."""
    least = night.least
    if not least or any(not 0 <= value <= NIGHT_MAX_LEAST for value in least):
        _night_fail("least_bound")
    if any(later < earlier for earlier, later in pairwise(least)):
        _night_fail("least_falls")
    low, high = night.low, night.high
    if not low <= least[-1] <= high <= NIGHT_MAX_HIGH or high < NIGHT_MIN_INCHES:
        _night_fail("range")
    if high >= NIGHT_TENTHS_BELOW and (low != int(low) or high != int(high)):
        _night_fail("range")
    heavy = night.heavy
    if heavy is not None:
        if len(heavy) != 2:  # noqa: PLR2004 - its first and last hour
            _night_fail("heavy")
        first, last = heavy
        if not 0 <= first < last <= len(least) or last - first not in NIGHT_SPANS:
            _night_fail("heavy")


def check_night(night: NightSnow, day: date, zone: str, generated: datetime) -> None:
    """The checks of a night against its day, its district's zone and its file's time
    (``window``, ``bars``), after :func:`check_night_fields`; each a
    ``ValueError("night: <check>")``."""
    check_night_fields(night)
    if not night_open(generated, zone) or night_day(generated, zone) != day:
        _night_fail("window")
    if len(night.least) != night_hours(generated, zone):
        _night_fail("bars")


def check_night_at(night_at: datetime | None, generated: datetime, nights: int) -> None:
    """The file's ``night_at`` against its nights (``night_at_pair``) and its time
    (``night_at_age``), each a ``ValueError("night: <check>")``."""
    if (night_at is None) != (nights == 0):
        _night_fail("night_at_pair")
    if night_at is not None and not timedelta(0) <= generated - night_at <= NIGHT_MAX_AGE:
        _night_fail("night_at_age")


# The base: where the chance starts for this district, before any reason.


class AlertBase(CompactModel):
    """The district's own record: it closed or went remote on about ``points`` in 100 of its
    recorded days with ``alert`` (the days the archive read, never every alert issued)."""

    kind: Literal["alert"]
    points: Percent
    alert: AlertKind
    borrowed: bool = Field(
        default=False,
        description=(
            "The day's own weather has too few recorded days: the chance is counted over "
            "the recorded days with alert instead, and the sentence says so."
        ),
    )
    live: bool = Field(
        default=False,
        description=(
            "The days counted are days the live pipeline read (complete daily reads), not the "
            "recorded archive days; the sentence says so."
        ),
    )


class DayAfterBase(CompactModel):
    """The district's own record: after a recorded snow day, it stayed closed or went remote
    the next day on about ``points`` in 100 of those recorded days."""

    kind: Literal["day_after"]
    points: Percent
    live: bool = Field(
        default=False,
        description=(
            "The days counted are days the live pipeline read (complete daily reads), not the "
            "recorded archive days; the sentence says so."
        ),
    )


class SimilarDaysBase(CompactModel):
    """The district's own record: it closed or went remote on about ``points`` in 100 of its
    recorded days like this one (same weather class), named by ``weather`` when the class
    has an alert of its own ("recorded winter advisory days")."""

    kind: Literal["similar_days"]
    points: Percent
    weather: CountedWeather | None = Field(
        default=None,
        description=(
            "The weather of the days counted, when they are days with an alert of a class "
            "that has no one alert kind; null for days with no winter alert."
        ),
    )
    borrowed: bool = Field(
        default=False,
        description=(
            "The day follows a snow day and too few such days are recorded: the chance is "
            "counted over the recorded days like this that did not follow a recorded snow day."
        ),
    )
    live: bool = Field(
        default=False,
        description=(
            "The days counted are days the live pipeline read (complete daily reads), not the "
            "recorded archive days; the sentence says so."
        ),
    )


class PooledBase(CompactModel):
    """For a district with too short a history of its own: the districts around it.

    The districts of ``scope`` (``nearby``: within the neighbor distance; the
    district's county, state or weather region; or ``nation``: the districts of every
    state, named when no smaller place's record is true of the chance) closed or went
    remote on about ``points`` in 100 of their recorded district-days like this one, or
    with ``alert`` when one is given, or of ``weather`` when that is given. The pipeline
    names a scope only when the share the website says for ``points`` is true of that
    scope's recorded days.

    ``of`` says whose days are counted: ``districts``, or ``private_schools`` (a private
    school's chance is counted over private schools' recorded days only: "Private schools
    near St. Ann closed ...").
    """

    kind: Literal["pooled"]
    scope: Literal["nearby", "county", "state", "region", "nation"]
    points: Percent
    alert: AlertKind | None = None
    weather: CountedWeather | None = Field(
        default=None,
        description=(
            "With no alert: the weather of the days counted, when they are days with an alert "
            "of a class that has no one alert kind; null for days with no winter alert."
        ),
    )
    of: Literal["districts", "private_schools"] = Field(
        default="districts",
        description="Whose recorded days are counted: districts', or private schools' only.",
    )
    borrowed: bool = Field(
        default=False,
        description=(
            "The day's own weather (or the day after a snow day) has too few recorded "
            "days: the chance is counted over the recorded days with alert, or, with no "
            "alert, the days like this that did not follow a recorded snow day; the sentence "
            "says so."
        ),
    )
    live: bool = Field(
        default=False,
        description=(
            "The days counted are days the live pipeline read (complete daily reads), not the "
            "recorded archive days; the sentence says so."
        ),
    )
    thin: bool = Field(
        default=False,
        description=(
            "The base names the nation because the district's region holds too few recorded "
            "days of this weather: few local records. The chance is still the nation's record "
            "and the sentence is true of it. Only with scope nation and never with live."
        ),
    )

    @model_validator(mode="after")
    def _check_thin(self) -> Self:
        if self.thin and (self.scope != "nation" or self.live):
            raise ValueError("a thin base names the nation's recorded days")
        return self

    @model_validator(mode="after")
    def _one_name(self) -> Self:
        if self.alert is not None and self.weather is not None:
            raise ValueError("a pooled base names its days by alert or by weather, not both")
        return self


type RecordState = Literal["MO"]
"""A state whose own school records count the day after a winter closing (its open days
too): Missouri's (``config/predict.yaml`` ``model.day_after``). Another state's district takes
Missouri's record of the day after only as far as ``model.day_after_lent`` lends it
(``borrowed``)."""


type AlertRecordState = Literal["MO", "IL", "ND", "OH", "RI", "SC"]
"""A state whose districts start an alert day from its own school records: Missouri's
(``config/predict.yaml`` ``model.alert_levels``), or one whose own level is switched on
(``own_part.state_level``, off as committed). Another state's level is its share leaned toward the
storm class's level where its records hold few storms, so its ``points`` are no count of its days:
words that say "about N in 100" are Missouri's alone."""


type RecordWeather = Literal["advisory", "cold"]
"""The weathers a state's record names its alert days by (``config/predict.yaml``
``model.alert_levels``): advisory and cold days mix alert codes."""


class StateRecordBase(CompactModel):
    """A day whose chance starts from ``state``'s own school records, where districts stayed
    closed or went remote on about ``points`` in 100 of the days it counts. With no alert and no
    weather: a district's day right after a day it had no school under a winter alert, with no
    alert class of its own (``model.day_after``), ``borrowed`` when the district is in another
    state, which has no such record of its own. With one: a day of that alert class
    (``model.alert_levels``), ``after`` when the district had no school the school day before;
    with ``floor`` too, an ice storm or blizzard warning day whose chance is the record's
    advisory days', which it starts no lower than (the class order). With ``floor`` of
    ``day_after``: a day of that alert class right after a day the district had no school under
    a winter alert, whose chance is the record of the day after (``borrowed`` as that record
    is), which it starts no lower than (the lead's ruling of Dec 19, 2026).
    A kind of its own, so a reader that does not know it shows no words for it rather than a
    pooled or class base's; one that knows only the day after shows none for an alert day, one
    that knows no ``borrowed`` record shows none for a borrowed one, and one that knows no
    ``day_after`` floor shows none for such a day."""

    kind: Literal["state_record"]
    points: Percent
    state: AlertRecordState = Field(
        description=(
            "The state whose own school records the days are (MO: Missouri's). Another state than"
            " Missouri names its own alert days only, never the day after or a floor from it."
        )
    )
    alert: AlertKind | None = Field(
        default=None,
        description=(
            "The alert of the days counted, for a class of one alert kind; with a floor, the alert"
            " of the day itself, whose day starts no lower than the days counted."
        ),
    )
    weather: CountedWeather | None = Field(
        default=None,
        description=(
            "The weather of the days counted, for a class whose alerts mix codes: advisory, cold;"
            " with the day_after floor, the weather of the day itself (lake_snow and tropical"
            " too), whose day starts no lower than the days counted. In another state than"
            " Missouri lake_snow too, its storm warning days being counted as one."
        ),
    )
    after: bool = Field(
        default=False,
        description=(
            "The days counted are alert days right after a day the district had no school."
        ),
    )
    floor: Literal["advisory", "day_after"] | None = Field(
        default=None,
        description=(
            "advisory: the days counted are winter advisory days, which this day's ice storm or"
            " blizzard warning starts no lower than. day_after: the days counted are days right"
            " after a day with no school under a winter alert, with no alert class of their own,"
            " which this alert day, right after such a day, starts no lower than."
        ),
    )
    borrowed: bool = Field(
        default=False,
        description=(
            "The district is in another state, with no record of the day after a winter"
            " closing of its own: the days counted are the named state's (MO: Missouri's)."
        ),
    )

    @model_validator(mode="after")
    def _one_day(self) -> "StateRecordBase":
        named = self.alert is not None or self.weather is not None
        if self.alert is not None and self.weather is not None:
            raise ValueError("a state record names its days by alert or by weather, not both")
        if self.state != "MO" and (not named or self.floor == "day_after" or self.borrowed):
            raise ValueError("only Missouri's records count the day after a closing")
        if self.after and not named:
            raise ValueError("only an alert day of a state record is after a closing")
        if self.borrowed and named and self.floor != "day_after":
            raise ValueError("only a state's record of the day after is lent to another state")
        if self.floor == "advisory" and self.alert not in _FLOOR_ALERTS:
            raise ValueError("only an ice storm or blizzard warning day takes the advisory floor")
        if self.floor == "day_after" and (
            not named
            or self.after
            or (self.alert is not None and self.alert not in _WARNING_ALERTS)
        ):
            raise ValueError("only an alert class day after a winter closing takes its floor")
        own = _RECORD_WEATHERS if self.state == "MO" else _RECORD_WEATHERS | {"lake_snow"}
        if self.floor != "day_after" and self.weather not in (None, *own):
            raise ValueError("a state record's own alert days are advisory or cold days")
        return self


_WARNING_ALERTS: Final = frozenset(
    {"winter_storm_warning", "ice_storm_warning", "blizzard_warning"}
)
"""The alerts of the warning class (``live_score.classes``)."""
_WARNING_WEATHERS: Final = frozenset({"lake_snow", "tropical"})
"""The weathers of the warning class with no one alert kind."""
_FLOOR_ALERTS: Final = frozenset({"ice_storm_warning", "blizzard_warning"})
"""The alerts a state record's advisory floor serves (:class:`StateRecordBase` ``floor``)."""
_RECORD_WEATHERS: Final = frozenset({"advisory", "cold"})
"""The weathers a state record's own alert days are named by (:data:`RecordWeather`); the day
after's floor names the day's own weather, any of :data:`CountedWeather`."""


type DaysOffStorm = Literal[
    "advisory", "winter_storm_warning", "ice_storm_warning", "blizzard_warning"
]
"""What was out over the days off (:class:`DaysOffBase` ``storm``): the strongest winter class of
the days, a winter advisory or one of the storm warnings."""


class DaysOffBase(CompactModel):
    """A district's first school day after days off that a winter storm was out over, with no
    alert class of its own, whose chance starts from ``state``'s own school records: districts
    stayed closed or went remote on about ``points`` in 100 of such days
    (``config/predict.yaml`` ``model.days_off``, off until its switch is on). ``storm`` names what
    was out over the days off, never an alert of the day itself: the day has none.
    A kind of its own, so a reader that does not know it shows the chance with no words for
    it."""

    kind: Literal["days_off"]
    points: Percent
    state: RecordState = Field(
        description="The state whose own school records the days are (MO: Missouri's)."
    )
    storm: DaysOffStorm = Field(
        description=(
            "The strongest winter alert out over the days off just before the day: an advisory,"
            " or a winter storm, ice storm or blizzard warning."
        )
    )


class AfterHighBase(CompactModel):
    """A district's day right after a day it had no school under a winter alert, whose chance
    follows that day's forecast high (``config/predict.yaml`` ``model.day_after_high``): about
    ``points`` in 100, less the warmer the day gets. ``high`` is the high the chance was worked
    out from; with none, it was not read, and the words say so rather than that it is warm or
    cold. ``lower``: the district is in a state whose days start lower than the one the rule was
    counted in. With ``alert`` or ``weather``: a day of that alert class right after such a day,
    which starts no lower than this chance.
    A kind of its own, so a reader that does not know it shows the chance with no words for
    it."""

    kind: Literal["after_high"]
    points: Percent
    high: int | None = Field(
        default=None,
        ge=-70,
        le=135,
        description=(
            "The day's forecast high the chance follows (whole degrees F, National Weather"
            " Service); absent where it was not read."
        ),
    )
    lower: bool = Field(
        default=False,
        description=(
            "The district's state starts lower than the state records the rule was counted from."
        ),
    )
    alert: AlertKind | None = Field(
        default=None,
        description="The alert of the day itself, whose day starts no lower than this chance.",
    )
    weather: CountedWeather | None = Field(
        default=None,
        description="The same, for a class whose alerts mix codes or have no published kind.",
    )

    @model_validator(mode="after")
    def _one_name(self) -> Self:
        if self.alert is not None and self.weather is not None:
            raise ValueError("a day after a closing names its alert or its weather, not both")
        if self.alert is not None and self.alert not in _WARNING_ALERTS:
            raise ValueError("only an alert class day after a winter closing takes its floor")
        if self.high is None and (self.alert is not None or self.weather is not None):
            raise ValueError("a high not read raises no alert day")
        return self


class ColdStartBase(CompactModel):
    """An extreme cold warning day (``config/predict.yaml`` ``cold_start``; docs/predict.md, "Where
    an extreme cold warning day starts"): its chance is about ``points`` in 100, and ``rests``
    names what stands behind it. Named by the day's own ``alert`` or ``weather``: ``cold``, or the
    stronger alert that is out for the day beside the cold warning, whose own chance is lower.
    A kind of its own, so a reader that does not know it shows the chance with no words for
    it."""

    kind: Literal["cold_start"]
    points: Percent
    rests: Literal["three_states", "between", "often", "own", "winter"] = Field(
        description=(
            "What the start rests on. three_states: the place gets few such days, and the start is"
            " what schools in Illinois, Ohio and Missouri did on theirs. between: it gets more, and"
            " nobody has counted how often schools close there on such days. often: it gets many,"
            " and the start is what schools in North Dakota did. own: the district is in North"
            " Dakota, and the start is its own state's. winter: the state's start was set by hand"
            " after this winter's own days."
        )
    )
    run: Annotated[int, Field(ge=1, le=9)] | None = Field(
        default=None,
        description=(
            "The extreme cold warning days in a row just before this one on which the district is"
            " known to have had school (9: 9 or more), which lower the start. Absent: a first such"
            " day, or it is not known. Never with after."
        ),
    )
    after: bool = Field(
        default=False,
        description="The district had no school on the school day before, which raises the start.",
    )
    felt: Literal["part", "none", "unread"] | None = Field(
        default=None,
        description=(
            "Why the start does not count in full: the morning's forecast is not cold enough for"
            " all of it (part) or for any of it (none), or no forecast of the morning was read"
            " (unread). Absent: it counts in full."
        ),
    )
    alert: AlertKind | None = None
    weather: CountedWeather | None = None

    @model_validator(mode="after")
    def _one_name(self) -> Self:
        if (self.alert is None) == (self.weather is None):
            raise ValueError("a cold start names its day by alert or by weather, one of them")
        if self.weather == "advisory":
            raise ValueError("an advisory is never the stronger alert beside a cold warning")
        if self.after and self.run is not None:
            raise ValueError("the day after a day with no school is not one of a run with school")
        return self


class ColdMorningBase(CompactModel):
    """A day whose morning is forecast to feel very cold, with no extreme cold warning out
    (``config/predict.yaml`` ``cold_morning``; docs/predict.md, "A very cold morning with no
    warning"): its chance is about ``points`` in 100, from how rare such cold is there. With a
    snow alert out for the day too, whose own chance is lower, it is named by the day's own
    ``alert`` or ``weather``. A kind of its own, so a reader that does not know it shows the
    chance with no words for it."""

    kind: Literal["cold_morning"]
    points: Percent
    feels: Annotated[int, Field(ge=-99, le=20)] | None = Field(
        default=None,
        description=(
            "How cold the morning is forecast to feel at 7 AM (whole degrees F; -99: that or"
            " colder). Absent: left out for room (private schools)."
        ),
    )
    often: Annotated[int, Field(ge=0, le=99)] | None = Field(
        default=None,
        description=(
            "On how many school mornings a winter it is forecast to feel that cold there or"
            " colder; 0: under half a morning. Absent: not counted at that feel, or left out for"
            " room."
        ),
    )
    own: bool = Field(
        default=False, description="The number is the state's own, from its schools' records."
    )
    out: Literal["new", "advisory", "over"] | None = Field(
        default=None,
        description=(
            "A cold weather advisory for the day. advisory: it is out. new: it is out, and it came"
            " out since the chance of previous. over: it was out, is over, and still counts."
            " Absent: none is out, or the day has an alert or a weather."
        ),
    )
    open: Annotated[int, Field(ge=1, le=7)] | None = Field(
        default=None,
        description=(
            "How many days before this one school was last held on a morning about as cold or"
            " colder, by the district's own list. Absent: no such morning just before, or it is"
            " not known, or the day has an alert or a weather."
        ),
    )
    without: Percent | None = Field(
        default=None,
        description=(
            "What the day's chance would be without the cold, which is what phones go by while no"
            " cold weather advisory is out. Absent with an advisory out, and where it is 1% on a"
            " day with no alert or weather."
        ),
    )
    alert: AlertKind | None = None
    weather: CountedWeather | None = None

    @model_validator(mode="after")
    def _one_name(self) -> Self:
        if self.alert is not None and self.weather is not None:
            raise ValueError("a cold morning names its day's alert or its weather, not both")
        if self.weather == "cold":
            raise ValueError("a cold warning day is not a cold morning with no warning")
        named = self.alert is not None or self.weather is not None
        if named and (self.out is not None or self.open is not None or self.own):
            raise ValueError("a cold morning named by its snow alert says nothing else of its own")
        if self.without is not None and self.out in {"new", "advisory"}:
            raise ValueError("with an advisory out the day goes by its own chance")
        if self.without is not None and self.without > self.points:
            raise ValueError("a cold morning never lowers a chance")
        return self


class ClassBase(CompactModel):
    """A storm-class day (advisory-sane L3): districts like this one close or go remote on
    about ``points`` in 100 of the class's days, our level for the class (from priors corrected
    for how the archive's storm-day lists were picked, updated by the days we read live), with
    the district's standing: how often it gets the class's alerts against most districts.

    Never a share of recorded days: the sentence says what districts like it do, not what a
    record holds. Named by the day's own ``alert`` where the class is one alert kind, else by
    its ``weather``."""

    kind: Literal["class"]
    points: Percent
    alert: AlertKind | None = None
    weather: CountedWeather | None = Field(
        default=None,
        description="With no alert: the weather of the day, for a class with no one alert kind.",
    )
    standing: Literal["usual", "more", "fewer"] = Field(
        default="usual",
        description=(
            "How often the district gets this class's alerts against most districts: more "
            "(so each one closes it less often), fewer (more often), or about as often (usual); "
            "always usual for a private school or a district whose own history is not known."
        ),
    )
    of: Literal["districts", "private_schools"] = Field(
        default="districts", description="Whose chance: a district's, or a private school's."
    )
    usual: Percent | None = Field(
        default=None,
        description=(
            "With a standing of more or fewer: the class's level for a usual district, in "
            "points, under (more) or over (fewer) points; the sentence says the standing only "
            "where the two read as different shares."
        ),
    )
    tropical: bool = Field(
        default=False,
        description=(
            "On a warning-class day (winter storm, ice storm, blizzard, lake effect snow, "
            "hurricane or tropical storm warning): the district (a private school: its county) "
            "had a hurricane or tropical storm warning day in the winters its standing counts, "
            "so its warnings are named storm warnings; absent or false: winter storm warnings."
        ),
    )

    @model_validator(mode="after")
    def _one_name(self) -> Self:
        if (self.alert is None) == (self.weather is None):
            raise ValueError("a class base names its day by alert or by weather, one of them")
        if self.tropical and not (
            self.alert in _WARNING_ALERTS or self.weather in _WARNING_WEATHERS
        ):
            raise ValueError("only a warning-class day says whether its warnings are tropical")
        if self.of == "private_schools" and self.standing != "usual":
            raise ValueError("a private school's class base has no standing")
        if (self.standing == "usual") != (self.usual is None):
            raise ValueError("a class base gives the usual level with a standing, and only then")
        if self.usual is not None and (
            (self.standing == "more" and not self.points < self.usual)
            or (self.standing == "fewer" and not self.points > self.usual)
        ):
            raise ValueError("a standing is said only on its side of the usual level")
        return self


type Base = Annotated[
    AlertBase
    | DayAfterBase
    | SimilarDaysBase
    | PooledBase
    | ClassBase
    | ColdStartBase
    | ColdMorningBase
    | StateRecordBase
    | DaysOffBase
    | AfterHighBase,
    Field(discriminator="kind", description="Where the chance starts, before any reason."),
]


# The reasons: each a kind with its numbers, and the whole points it adds or takes away.


class SnowTotalReason(CompactModel):
    """How much snow is coming: ``low`` to ``high`` inches, overnight or not, weighed against
    the recorded days of ``against``; or, with no ``low`` and ``high``, only that it is more or
    less snow than those days have."""

    kind: Literal["snow_total"]
    points: Points
    low: Inches | None = Field(
        default=None,
        description=(
            "The least snow the line states; null (with high) where a deciding school's "
            "forecast leaves the range the line could state, so it states no amount."
        ),
    )
    high: Inches | None = Field(
        default=None, description="The most snow the line states; null with low."
    )
    overnight: bool
    against: Literal["storms", "advisory", "here", "none"] = Field(
        default="storms",
        description=(
            "What the forecast's snow is weighed against: the recorded winter storm and "
            "blizzard warning days (storms) or winter advisory days (advisory), or the snow "
            "usual on the district's own days of the alert's class (here: the forecast at "
            "which its chance is the class's level, from the 9 PM forecasts of those days); "
            "none: the deciding schools' snow lies on both sides of the usual snow, so the "
            "line states the range alone, with no comparison."
        ),
    )
    at: UtcInstant | None = Field(
        default=None,
        description=(
            "When the weather service issued the forecast the amount is from; the amount is "
            "the snow it has from then to the end of its window (18:00 UTC on the day)."
        ),
    )

    @model_validator(mode="after")
    def _check(self) -> Self:
        if (self.low is None) != (self.high is None):
            raise ValueError("snow_total states a low with no high, or a high with no low")
        if self.low is not None and self.high is not None and self.low > self.high:
            raise ValueError("snow_total low is above its high")
        if self.low is None and self.overnight:
            raise ValueError("snow_total says overnight of no amount")
        if self.against == "none" and self.low is None:
            raise ValueError("snow_total with no comparison states its range")
        return self


class RecordReason(CompactModel):
    """The district's own record in storms like this one (the file's ``record``)."""

    kind: Literal["record"]
    points: Points


class NeighborsReason(CompactModel):
    """Districts next door (the entry's ``neighbors``) that already posted ``status``.

    A closing or a remote day next door only ever adds points.
    """

    kind: Literal["neighbors"]
    points: Points
    districts: Annotated[tuple[DistrictIndex, ...], Field(min_length=1, max_length=MAX_NEIGHBORS)]
    status: Status

    @model_validator(mode="after")
    def _check(self) -> Self:
        if self.status in (Status.CLOSED, Status.REMOTE) and self.points < 0:
            raise ValueError("neighbors closed or remote add points; they never take any away")
        return self


def _adds(reason: str, points: int) -> None:
    if points < 0:
        raise ValueError(f"{reason} adds points; it never takes any away")


def _takes_away(reason: str, points: int) -> None:
    if points > 0:
        raise ValueError(f"{reason} takes points away; it never adds any")


class TimingReason(CompactModel):
    """When the heaviest snow falls, against when the buses run."""

    kind: Literal["timing"]
    points: Points
    start: UtcInstant
    end: UtcInstant

    @model_validator(mode="after")
    def _check(self) -> Self:
        if self.end <= self.start:
            raise ValueError("timing ends before it starts")
        return self


class SnowHoursReason(CompactModel):
    """When snow falls, against when the buses run, where that is not the heaviest snow: the
    period of the forecast's snow that moves the chance the way its timing does (the forecast
    adjustment's timing line where the heaviest snow by the hour falls on the other side)."""

    kind: Literal["snow_hours"]
    points: Points
    start: UtcInstant
    end: UtcInstant

    @model_validator(mode="after")
    def _check(self) -> Self:
        if self.end <= self.start:
            raise ValueError("snow_hours ends before it starts")
        return self


class WindChillReason(CompactModel):
    """The wind makes it feel like ``feels_like`` at the bus stop: it only adds points."""

    kind: Literal["wind_chill"]
    points: Points
    feels_like: Fahrenheit | None = Field(
        default=None,
        description=(
            "How cold it feels; null where the deciding schools' forecasts do not all read "
            "it, so the line states no temperature."
        ),
    )
    at: UtcInstant | None = Field(
        default=None, description="When the weather service issued the forecast it is from."
    )

    @model_validator(mode="after")
    def _check(self) -> Self:
        _adds("wind_chill", self.points)
        return self


class ColdReason(CompactModel):
    """It feels like ``feels_like`` at the bus stop that morning: it only adds points."""

    kind: Literal["cold"]
    points: Points
    feels_like: Fahrenheit

    @model_validator(mode="after")
    def _check(self) -> Self:
        _adds("cold", self.points)
        return self


class SnowStopsReason(CompactModel):
    """The snow stops (or stopped) at ``at``: before the buses, it only takes points away."""

    kind: Literal["snow_stops"]
    points: Points
    at: UtcInstant


class SunReason(CompactModel):
    """Sun the afternoon before helps melt the ice: it only takes points away."""

    kind: Literal["sun"]
    points: Points

    @model_validator(mode="after")
    def _check(self) -> Self:
        _takes_away("sun", self.points)
        return self


class IcyRoadsReason(CompactModel):
    """Side streets stay icy after ``inches`` of snow: it only adds points."""

    kind: Literal["icy_roads"]
    points: Points
    inches: Inches

    @model_validator(mode="after")
    def _check(self) -> Self:
        _adds("icy_roads", self.points)
        return self


class IceReason(CompactModel):
    """Freezing rain leaves ``inches`` of ice on the roads: it only adds points."""

    kind: Literal["ice"]
    points: Points
    inches: Inches | None = Field(
        default=None,
        description=(
            "The ice in tenths of an inch, rounded down; null where the deciding schools' "
            "forecasts do not all read it, so the line states no amount."
        ),
    )
    at: UtcInstant | None = Field(
        default=None, description="When the weather service issued the forecast it is from."
    )

    @model_validator(mode="after")
    def _check(self) -> Self:
        _adds("ice", self.points)
        return self


class SaidOpenReason(CompactModel):
    """The district (every one of its eligible schools, as a statement it posted for all of
    them reaches) or the private school said school is on for the day: it takes the chance
    down to the floor, so it only takes points away."""

    kind: Literal["said_open"]
    points: Points

    @model_validator(mode="after")
    def _check(self) -> Self:
        _takes_away("said_open", self.points)
        return self


type StateCode = Annotated[
    str,
    Field(pattern=r"^[A-Z]{2}$", description="A state's two capitals, as its postal code."),
]

TRIAL_KIND: Final = "trial"


class TrialReason(CompactModel):
    """The trial's step (stage 2, docs/predict.md "The trial on the passes"): served only when
    its live record switched it on and every check on the pass held. Always the last line, on
    a district's storm-class day: ``points`` is C less the chance without it (A), in whole
    percent, so the steps still add up to the chance shown. ``state`` is the district's state
    (from its LEAID) and ``days`` the state's alert days this winter the trial's fit counted.
    ``delay_before``: A's chance of a delay where the trial held it under 1 - C (the two never
    add past 1), so A can be read back from the file alone."""

    kind: Literal["trial"]
    points: Points
    state: StateCode
    days: Annotated[int, Field(ge=0, le=366)]
    delay_before: Probability | None = None


OUTLOOK_SNOW: Final = 0
OUTLOOK_ICE: Final = 1
OUTLOOK_FEELS: Final = 2
OUTLOOK_HEADS_UPS: Final = 6
"""Heads-up indexes 0 (none) to 5 (spec-f s. 2); ``like`` names 6 for "any"."""
OUTLOOK_BUCKETS: Final = 14
OUTLOOK_CLASSES: Final = 8
"""The weather classes ``to`` names, by value: none, advisory, tropical, cold, lake_snow,
snow_warning, ice, blizzard (``snowlight.predict.situations.WeatherClass``)."""


def _hundredths(value: float) -> bool:
    return round(value, 2) == value


class OutlookReason(CompactModel):
    """The night-before outlook (S7-F, spec-f s. 8): before 5 AM on the day, with no warning
    issued yet, how the cases like this one ended. The share of cases like this whose 5 AM
    record was each class, at the district's place, weighs the district's own chance under
    each class; ``points`` is that chance's whole percent less the base's.

    ``now``: the class issued and the heads-up at the file's time, as ``c0 * 6 + heads-up``
    (``c0`` 0 none or 1 advisory; heads-up 0 none, 1 winter storm watch, 2 extreme cold watch,
    3 cold weather advisory, 4 hurricane watch, 5 tropical storm watch). ``f``: the forecast
    the case was counted under, as ``[kind, low, high]`` (kind 0 snow in whole inches, 1 ice
    in hundredths of an inch, 2 how cold it feels at 7 AM in whole degrees F; low and high are
    the district's schools' least and most, rounded outward, so the range is true of every
    school); absent when the forecast is quiet (fewer than half the schools forecast 0.5
    inches of snow or more, fewer than half 0.01 inches of ice or more, and fewer than half a
    feel of 10 F or colder). ``like``: the cases counted, ``[low bucket, high bucket, heads-up]``
    (buckets 0 quiet, 1-5 snow 0.5-2, 2-4, 4-6, 6-9, 9+ inches, 6-8 ice 0.01-0.10, 0.10-0.25,
    0.25+ inches, 9-12 feels 10 to 0, 0 to -10, -10 to -20, -20 F or colder, 13 unknown;
    heads-up 6 for any). ``to``: the class whose cases moved the chance most the way it moved.
    ``share``: the share of the cases counted at ``scope`` (0 the district's state, 1 its
    region, 2 the nation) whose 5 AM record was ``to``, true of their raw count: 100 only when
    every one of them was, 99 when nearly all but not all were, 1 when some but nearly none
    were (the website says the ends as "every", "almost every" and "almost no")."""

    kind: Literal["outlook"]
    points: Points
    now: Annotated[int, Field(ge=0, lt=2 * OUTLOOK_HEADS_UPS)]
    f: (
        tuple[
            Annotated[int, Field(ge=OUTLOOK_SNOW, le=OUTLOOK_FEELS, title="kind")],
            Annotated[float, Field(ge=-80.0, le=130.0, title="low")],
            Annotated[float, Field(ge=-80.0, le=130.0, title="high")],
        ]
        | None
    ) = None
    like: tuple[
        Annotated[int, Field(ge=0, lt=OUTLOOK_BUCKETS, title="low_bucket")],
        Annotated[int, Field(ge=0, lt=OUTLOOK_BUCKETS, title="high_bucket")],
        Annotated[int, Field(ge=0, le=OUTLOOK_HEADS_UPS, title="heads_up")],
    ]
    to: Annotated[int, Field(ge=0, lt=OUTLOOK_CLASSES)]
    share: Annotated[int, Field(ge=1, le=100)]
    scope: Annotated[int, Field(ge=0, le=2)]

    @model_validator(mode="after")
    def _check(self) -> Self:
        if self.like[0] > self.like[1]:
            raise ValueError("outlook like: its low bucket is above its high one")
        if self.to == self.now // OUTLOOK_HEADS_UPS:
            raise ValueError("outlook to: the class issued now moves nothing")
        if self.f is not None:
            kind, low, high = self.f
            if low > high:
                raise ValueError("outlook f: its low is above its high")
            whole = kind != OUTLOOK_ICE
            if whole and (low != int(low) or high != int(high)):
                raise ValueError("outlook f: snow and feels are whole numbers")
            if not whole and not (_hundredths(low) and _hundredths(high)):
                raise ValueError("outlook f: ice is in hundredths of an inch")
            if kind != OUTLOOK_FEELS and (low < 0 or high > 120):  # noqa: PLR2004
                raise ValueError("outlook f: an amount is 0 to 120 inches")
        return self


type ReasonPoints = Annotated[
    OutlookReason
    | SnowTotalReason
    | RecordReason
    | NeighborsReason
    | TimingReason
    | SnowHoursReason
    | WindChillReason
    | ColdReason
    | SnowStopsReason
    | SunReason
    | IcyRoadsReason
    | IceReason
    | SaidOpenReason
    | TrialReason,
    Field(discriminator="kind", description="One reason, of a kind, and the points it adds."),
]


def _ice_hundredths(value: float) -> float:
    if not _hundredths(value):
        raise ValueError(f"ice is given in hundredths of an inch, not {value!r}")
    return value


type IceHundredths = Annotated[
    float,
    Field(ge=0.0, le=9.99, description="Inches of ice, in hundredths (0.25, not 0.253)."),
    AfterValidator(_ice_hundredths),
]

type ForecastLeftOut = Annotated[
    int,
    Field(
        ge=0,
        le=9,
        description=(
            "Why the forecast is not in a storm-class day's chance: 0 not read yet (older files "
            "only: until the change of Dec 21, 2026 such a day waited for its 9 PM snapshot), "
            "1 every chance left it out to fit the file, 2 no forecast came in, 3 not for every "
            "deciding school, 4 the district's days would come to more than 6 closings a "
            "winter, 5 the nation's would break a plausibility clause, 6 the bus hour timing "
            "served (the lines say the rest), 7 the adjustment is off, 8 no past 9 PM "
            "forecasts, 9 no usual snow balances its days."
        ),
    ),
]


class PlausibilityClause(StrEnum):
    """A plausibility clause (G6): the national advisory mean and its 99th percentile, the
    advisory and warning mean, and the most of any district."""

    ADVISORY_MEAN = "advisory_mean"
    ADVISORY_P99 = "advisory_p99"
    ADVISORY_WARNING_MEAN = "advisory_warning_mean"
    DISTRICT_MAX = "district_max"


type HeldBy = Literal["low", "high", "cap", "floor"]
"""What held a read storm-class day's forecast terms: the class's lower bound (low), the bend
over its upper bound (high), the class order's cap under the same forecast's warning day (cap),
or the snow alone's floor (floor)."""


type LateAlert = Annotated[
    Literal[
        "winter_storm_warning",
        "ice_storm_warning",
        "blizzard_warning",
        "advisory",
        "cold",
        "lake_snow",
    ],
    Field(
        description=(
            "A winter alert, as a base names its class: by its kind, or, for a class whose "
            "alerts have no one kind, by its weather (advisory, cold, lake_snow)."
        ),
    ),
]


class AlertFrom(CompactModel):
    """The winter alert that starts on the day too late to count for its chance: which one, and
    when it starts (or started). An alert counts for a day only when it starts before 9:00 that
    morning, on the school's own clock."""

    alert: LateAlert
    at: UtcInstant = Field(
        description="When it starts: on the day, at 9:00 or later, in the unit's time zone."
    )


type WatchKind = Annotated[
    Literal["winter_storm_watch", "extreme_cold_watch"],
    Field(
        description=(
            "A watch: the weather service says a winter storm, or very dangerous cold, may come."
        ),
    ),
]


class DayWatch(CompactModel):
    """The watch out for a day with no alert class: which one, and when it starts, as its newest
    message says (a watch under way gives the time of its last update). It overlaps the day's own
    hours, 6 PM the evening before to 9:00 that morning, on the school's own clock."""

    alert: WatchKind
    at: UtcInstant = Field(
        description="When it starts: before 9:00 on the day, in the unit's time zone."
    )


class Why(CompactModel):
    """How the chance adds up: the base, then each reason's points, biggest first.

    On an advisory or warning class day of a district (WHY-TRANSPARENT), what the forecast
    step read: ``fc`` where the forecast is not in the chance, else (read) ``snow``, with
    ``feels``, ``ice`` and ``held`` where they apply."""

    base: Base
    reasons: Annotated[tuple[ReasonPoints, ...], Field(max_length=8)] = ()
    fc: ForecastLeftOut | None = None
    snow: Inches | None = Field(
        default=None,
        description=(
            "Read: the snow from 9 PM the evening before to the window's end at half the "
            "deciding schools, floored to tenths."
        ),
    )
    feels: Annotated[int, Field(ge=-99, le=15)] | None = Field(
        default=None,
        description=(
            "Read, where the cold counts: how cold half the deciding schools feel at 7 AM, "
            "raised to whole degrees F, -99 for -99 or colder. The cold counts on the feel "
            "rounded to whole degrees below 15 F, so a read up to 14.5 F counts and reads 15."
        ),
    )
    ice: IceHundredths | None = Field(
        default=None,
        description="Read, where ice counts: the ice at half the deciding schools, floored.",
    )
    held: HeldBy | None = None
    alert_out: bool = Field(
        default=False,
        description=(
            "A district's or private school's day with no alert class while a winter alert is "
            "out for it now (sent and not over, covering half a district's schools as a class "
            "does, or the school itself): the alert ends before the day's hours or starts after "
            "them, so it does not count, but the day is never said to have no winter alert out. "
            "Only with a base that names no alert or weather."
        ),
    )
    alert_over: bool = Field(
        default=False,
        description=(
            "A district's or private school's day whose alert class comes only from alerts that "
            "are over: worked out again from the alerts still in the feed and not ended (one sent "
            "and not begun counts as out), the day's class is lower. The chance still counts the "
            "alert; the words say it was out and is over. A weaker alert may still be out. Only "
            "with a base that names an alert or weather, never with alert_out."
        ),
    )
    alert_from: AlertFrom | None = Field(
        default=None,
        description=(
            "On a day with alert_out, where the alert out starts on this very day too late to "
            "count for it: the strongest class that reaches half a district's schools (or the "
            "private school itself), and its earliest start that does. Absent where no alert "
            "starts late on the day, where its start is not known, or where the file has no room "
            "for it. It moves no chance. Always with alert_out, so never with alert_over."
        ),
    )
    watch: DayWatch | None = Field(
        default=None,
        description=(
            "On a school day with no alert class, a winter storm watch or an extreme cold watch "
            "that is out now for the day's own hours, for at least half a district's schools (or "
            "for the private school itself): the storm watch before the cold one, and its earliest "
            "start that reaches them. Absent where none is, where the district or private school "
            "said that school is on, or where the file has no room for it. "
            "It moves no chance. Only with a base that names no alert or weather, so never with "
            "alert_over."
        ),
    )

    @model_validator(mode="after")
    def _check(self) -> Self:
        kinds = [reason.kind for reason in self.reasons]
        if len(set(kinds)) != len(kinds):
            raise ValueError("why: each kind of reason comes once")
        if any(reason.points == 0 for reason in self.reasons):
            raise ValueError("why: a reason adds or takes away at least one point")
        read = (self.snow, self.feels, self.ice, self.held)
        if (self.fc is not None or any(v is not None for v in read)) and (
            not isinstance(self.base, ClassBase) or self.base.of == "private_schools"
        ):
            raise ValueError("why: only a district's storm-class day says what its forecast read")
        if self.fc is not None and any(v is not None for v in read):
            raise ValueError("why: a forecast left out reads nothing")
        classed = (
            isinstance(self.base, ClassBase)
            or getattr(self.base, "alert", None) is not None
            or getattr(self.base, "weather", None) is not None
        )
        if self.alert_out and classed:
            raise ValueError("why: only a day with no alert class has an alert out")
        if self.watch is not None and classed:
            raise ValueError("why: only a day with no alert class names a watch")
        if self.alert_over and (
            getattr(self.base, "alert", None) is None
            and getattr(self.base, "weather", None) is None
        ):
            raise ValueError("why: only a day whose base names its alert has an alert over")
        if self.alert_from is not None and not self.alert_out:
            raise ValueError("why: an alert that starts too late for the day is out: alert_out")
        if self.snow is None and any(v is not None for v in read):
            raise ValueError("why: a forecast read says its snow")
        lines = [reason for reason in self.reasons if reason.kind != TRIAL_KIND]
        if self.fc is not None and self.fc != 6 and lines:  # noqa: PLR2004
            # The trial's step is not the forecast step: it can move a day whose forecast step
            # has no read (fc 2, or fc 0 in an older file), so it never counts here.
            raise ValueError("why: a forecast left out moves nothing")
        self._check_trial()
        return self

    def _check_trial(self) -> None:
        kinds = [reason.kind for reason in self.reasons]
        if TRIAL_KIND not in kinds:
            return
        if kinds[-1] != TRIAL_KIND:
            raise ValueError("why: the trial's step is the last line")
        # A storm class's day, or one of a state's own record of a class's days (it names the
        # alert or the weather; the record's day after a closing names neither). So does an alert
        # day that starts no lower than its forecast high gives the day after a closing.
        recorded = isinstance(self.base, StateRecordBase | AfterHighBase) and (
            self.base.alert is not None or self.base.weather is not None
        )
        cold = isinstance(self.base, ColdStartBase)
        if not (recorded or cold) and (
            not isinstance(self.base, ClassBase) or self.base.of != "districts"
        ):
            raise ValueError("why: the trial's step is only on a district's storm-class day")
        if {"said_open", "outlook"} & set(kinds):
            raise ValueError("why: no trial step on a day said open or an outlook's")

    def total(self) -> int:
        """The base plus every reason's points."""
        return self.base.points + sum(reason.points for reason in self.reasons)


class PastDay(CompactModel):
    """One day in the district's record: its snow and what the district did."""

    day: LocalDate
    inches: Inches | None = None
    status: Status | None = Field(
        default=None, description="What the district did; null when it opened."
    )


class PastRecord(CompactModel):
    """The district's own record in days like this one, oldest first.

    ``proves`` names the line it sits under: ``base`` (the base chance) or a reason's
    kind. ``inches`` is the least snow of a storm counted as similar, or null when the
    days are not storms (the days after one, say).
    """

    proves: Literal["base", "snow_total", "record"]
    inches: Inches | None = None
    days: Annotated[tuple[PastDay, ...], Field(min_length=1, max_length=MAX_RECORD_DAYS)]

    @model_validator(mode="after")
    def _check(self) -> Self:
        for earlier, later in pairwise(self.days):
            if later.day <= earlier.day:
                raise ValueError("record days must be sorted and unique")
        if self.proves != "base":
            if self.inches is None:
                raise ValueError(f"a record under {self.proves} needs its inches")
            for past in self.days:
                if past.inches is None or past.inches < self.inches:
                    raise ValueError(f"record {past.day}: less snow than {self.inches} inches")
        return self


class SnowStarted(CompactModel):
    """Snow started falling at ``at``."""

    kind: Literal["snow_started"]
    at: UtcInstant


class SnowStopped(CompactModel):
    """Snow stopped at ``at``, ``inches`` in all."""

    kind: Literal["snow_stopped"]
    at: UtcInstant
    inches: Inches


type WeatherEvent = Annotated[
    SnowStarted | SnowStopped,
    Field(discriminator="kind", description="Weather that already happened, with its time."),
]


class Forecast(CompactModel):
    """A school day's chance of no school or a delay, with the weather forecast, if any."""

    state: Literal["forecast"]
    p_no_school: ChanceOfNoSchool
    p_delay: Probability
    reasons: Annotated[
        tuple[Reason, ...],
        Field(
            min_length=0,
            description=(
                "The forecast weather, most important first; empty when none is forecast. "
                "Always written, even empty (no default): the web reader before the compact "
                "file refuses a whole file whose forecast has no reasons list."
            ),
        ),
    ]
    previous: PreviousChance | None = None
    announces_at: UtcInstant | None = Field(
        default=None,
        description=(
            "When the district usually posts its decision for this day: that day or the "
            "evening before, in the district's time zone, and before buses_at."
        ),
    )
    buses_at: UtcInstant | None = Field(
        default=None,
        description=(
            "When the district's first buses usually run that day: on the day, in the "
            "district's time zone."
        ),
    )
    hours: Hours | None = None
    night: NightSnow | None = Field(
        default=None,
        description=(
            "The night chart: new snow hour by hour to 07:00 local on the day, in NOAA's "
            "blend model (NBM), from the cycle the file's night_at names. Only on a "
            "district's day, at most one day a district."
        ),
    )
    feels_7am: Fahrenheit | None = Field(
        default=None,
        description=(
            "How cold the National Weather Service's forecast says it feels at 7 AM that day, on "
            "the district's own clock. Only on a district's day that a school of it is closed on, "
            "and only where every school that decides for the district reads within 3 degrees of "
            "it. It moves no chance and no reason."
        ),
    )
    why: Why = Field(description="How the chance adds up: always given with a forecast.")
    record: PastRecord | None = None
    events: Annotated[tuple[WeatherEvent, ...], Field(max_length=4)] = ()

    @model_validator(mode="after")
    def _check(self) -> Self:
        if round(self.p_no_school + self.p_delay, 2) > 1:
            raise ValueError("p_no_school and p_delay exclude each other; their sum is over 1")
        if len(set(self.reasons)) != len(self.reasons):
            raise ValueError("reasons must not repeat")
        if (
            self.announces_at is not None
            and self.buses_at is not None
            and self.announces_at >= self.buses_at
        ):
            raise ValueError("the district announces before its buses run")
        self._check_hourly()
        self._check_why()
        for earlier, later in pairwise(self.events):
            if later.at < earlier.at:
                raise ValueError("events must be in time order")
        return self

    def _check_hourly(self) -> None:
        hours = self.hours
        if hours is None:
            return
        if self.buses_at is None:
            raise ValueError("an hourly series runs to the buses, so it needs buses_at")
        bus_hour = self.buses_at.replace(minute=0, second=0)
        if hours.hour(len(hours.values) - 1) != bus_hour:
            raise ValueError("an hourly series ends at the bus hour")

    def _check_why(self) -> None:
        why = self.why
        percent = round(self.p_no_school * _WHOLE)
        if why.total() != percent:
            raise ValueError(f"why adds up to {why.total()}, not the chance of {percent}")
        kinds = {"base"} | {reason.kind for reason in why.reasons}
        if self.record is not None and self.record.proves not in kinds:
            raise ValueError(f"the record proves {self.record.proves}, which is not in why")
        if self.previous is not None and "said_open" in kinds:
            raise ValueError("a day said open shows no previous chance: its why shows the fall")
        counts_record = any(reason.kind == "record" for reason in why.reasons)
        if counts_record and (self.record is None or self.record.proves != "record"):
            raise ValueError("a record reason needs the record it counts")
        reasons = why.reasons
        trial = next((r for r in reasons if isinstance(r, TrialReason)), None)
        if (
            trial is not None
            and trial.delay_before is not None
            and (
                trial.delay_before <= self.p_delay or self.p_delay != round(1 - self.p_no_school, 2)
            )
        ):
            raise ValueError("delay_before is A's delay where the trial held it under 1 - C")
        stops = next((r for r in reasons if isinstance(r, SnowStopsReason)), None)
        if stops is not None and self.buses_at is not None and stops.at < self.buses_at:
            _takes_away("snow_stops before the buses", stops.points)
        timing = next((r for r in reasons if isinstance(r, TimingReason)), None)
        hours = self.hours
        if timing is not None and hours is not None and hours.heavy is not None:
            span = (hours.hour(hours.heavy.first - 1), hours.hour(hours.heavy.last))
            if (timing.start, timing.end) != span:
                raise ValueError("timing and the chart's heavy hours disagree")


def trial_line(item: Forecast) -> TrialReason | None:
    """A day's trial step (stage 2), or ``None``: always, before a switch."""
    return next((r for r in item.why.reasons if isinstance(r, TrialReason)), None)


def without_trial(item: Forecast) -> Forecast:
    """The day as the chance without the trial (A): its chance less the trial step's points
    (both whole percent, so exact), its late start ``delay_before`` where the trial held it, and
    its lines but the trial's; everything else as it is. The day itself where it has no trial
    step, so before a switch every reader of A reads the file as it was (docs/predict.md, "The
    trial on the passes": A's chain stays A's)."""
    line = trial_line(item)
    if line is None:
        return item
    reasons = tuple(r for r in item.why.reasons if not isinstance(r, TrialReason))
    shown = round(item.p_no_school * _WHOLE)
    why = item.why.model_copy(update={"reasons": reasons})
    return item.model_copy(
        update={
            "p_no_school": (shown - line.points) / _WHOLE,
            "p_delay": item.p_delay if line.delay_before is None else line.delay_before,
            "why": why,
        }
    )


class NoThreat(CompactModel):
    """A day that is not a school day: a weekend, Thanksgiving Thursday and Friday, or 24
    December to 1 January."""

    state: Literal["no_threat"]


type DayForecast = Annotated[
    Forecast | NoThreat,
    Field(discriminator="state", description="One district's outlook for one day."),
]


def _neighbors_next_door(where: str, neighbors: tuple[int, ...], day: "Forecast") -> None:
    for reason in day.why.reasons:
        if isinstance(reason, NeighborsReason) and not set(reason.districts) <= set(neighbors):
            raise ValueError(f"{where}: a neighbors reason names a district that is not next door")


class DistrictForecast(CompactModel):
    """One district's outlook for each day in the file's days."""

    district: DistrictIndex
    time_zone: TimeZoneName
    neighbors: Annotated[
        tuple[DistrictIndex, ...],
        Field(
            max_length=MAX_NEIGHBORS,
            description=(
                "The districts next door, nearest first: every other district with a school "
                "within 10 miles of one of this district's schools."
            ),
        ),
    ] = ()
    days: tuple[DayForecast, ...]

    @model_validator(mode="after")
    def _check(self) -> Self:
        if len(set(self.neighbors)) != len(self.neighbors):
            raise ValueError("neighbors must not repeat")
        if self.district in self.neighbors:
            raise ValueError("a district is not its own neighbor")
        for day in self.days:
            if isinstance(day, Forecast):
                _neighbors_next_door("district", self.neighbors, day)
        return self


type OutlookIndex = Annotated[
    int,
    Field(
        ge=0,
        lt=MAX_OUTLOOKS,
        description="A day's outlook, as its position in the file's outlooks.",
    ),
]


type ZoneIndex = Annotated[
    int,
    Field(ge=0, lt=MAX_ZONES, description="A time zone, as its position in the file's zones."),
]


class SchoolForecast(CompactModel):
    """One private school's outlook for each day in the file's days (contract C3): a school
    with no district gets its own chance, counted over private schools.

    Its ``days`` name each day's outlook by its position in the file's ``outlooks``, and its
    ``zone`` its time zone by its position in the file's ``zones``: many private schools share
    the same outlook and the same zone, so the file holds each once.
    """

    school: SchoolIndex
    zone: ZoneIndex
    neighbors: Annotated[
        tuple[DistrictIndex, ...],
        Field(
            max_length=MAX_SCHOOL_NEIGHBORS,
            description=(
                "The districts next door, nearest first: districts with a school within 10 "
                "miles of this school."
            ),
        ),
    ] = ()
    days: tuple[OutlookIndex, ...]

    @model_validator(mode="after")
    def _check(self) -> Self:
        if len(set(self.neighbors)) != len(self.neighbors):
            raise ValueError("neighbors must not repeat")
        return self


class PredictionsFile(CompactModel):
    """predictions/latest.json: per district, and per private school, the chance of no school
    or a delay, by day."""

    _whole: ClassVar[bool] = True
    # A part (PredictionsPart) keeps the whole file's zones and night_at, whether or not one of
    # its own entries uses them.

    schema_version: SchemaVersion
    generated_at: UtcInstant
    directory: DirectoryStamp
    days: Annotated[
        tuple[LocalDate, ...],
        Field(
            min_length=1,
            max_length=MAX_DAYS,
            description="The local days forecast, consecutive, today first.",
        ),
    ]
    districts: tuple[DistrictForecast, ...]
    schools: Annotated[
        tuple[SchoolForecast, ...],
        Field(description="The private schools (no district), sorted by school, each once."),
    ] = ()
    outlooks: Annotated[
        tuple[DayForecast, ...],
        Field(
            max_length=MAX_OUTLOOKS,
            description=("Each distinct outlook the schools' days name, once; every one is named."),
        ),
    ] = ()
    zones: Annotated[
        tuple[TimeZoneName, ...],
        Field(
            max_length=MAX_ZONES,
            description="Each distinct time zone the schools name, once; every one is named.",
        ),
    ] = ()
    forecast_at: UtcInstant | None = Field(
        default=None,
        description=(
            "When the weather service issued the forecast the outlook reasons read (S7-F); "
            "given with any outlook reason, and before generated_at."
        ),
    )
    night_at: UtcInstant | None = Field(
        default=None,
        description=(
            "The NBM cycle (its hour) every night chart of the file is from; given with any "
            "night, and at most 150 minutes before generated_at."
        ),
    )
    standing: Annotated[str, Field(pattern=r"^[0-9a-f]{12}$")] | None = Field(
        default=None,
        description=(
            "The stamp of the standing file (predictions/standing/<stamp>.json) whose numbers "
            "the storm-class days' steps are made of; absent: none, so no panel shows them."
        ),
    )
    habits: Annotated[str, Field(pattern=r"^[0-9a-f]{12}$")] | None = Field(
        default=None,
        description=(
            "The stamp of the habit files (predictions/habits/<k>.json, k from 0 to 126): how "
            "easily each district closes beside the districts around it; absent: there are none, "
            "so no page asks for one."
        ),
    )
    forecast_check: Annotated[
        tuple[PlausibilityClause, ...],
        Field(max_length=4, description="With fc 5: the plausibility clauses the forecast broke."),
    ] = ()

    @model_validator(mode="after")
    def _check(self) -> Self:
        for earlier, later in pairwise(self.days):
            if later - earlier != timedelta(days=1):
                raise ValueError("days must be consecutive")
        if self.forecast_at is not None and self.forecast_at > self.generated_at:
            raise ValueError("forecast_at: the forecast is issued before the file")
        if self.forecast_at is None and any(
            isinstance(reason, OutlookReason)
            for entry in self.districts
            for day in entry.days
            if isinstance(day, Forecast)
            for reason in day.why.reasons
        ):
            raise ValueError("an outlook reason needs the file's forecast_at")
        previous = -1
        for position, entry in enumerate(self.districts):
            where = f"districts[{position}]"
            if entry.district <= previous:
                raise ValueError(f"{where}: districts must be sorted and unique")
            previous = entry.district
            if entry.district >= self.directory.districts:
                raise ValueError(f"{where}: district {entry.district} is not in the directory")
            self._check_entry(where, entry.neighbors, entry.time_zone, entry.days)
        self._check_schools()
        self._check_nights()
        if any(isinstance(day, Forecast) and day.feels_7am is not None for day in self.outlooks):
            raise ValueError("feels_7am is only on a district's day")
        return self

    def _check_nights(self) -> None:
        """The file-level night checks (``outlook``, ``one_day``, ``night_at_pair``,
        ``night_at_age``), and each night against its day and zone (:func:`check_night`)."""
        if any(isinstance(day, Forecast) and day.night is not None for day in self.outlooks):
            _night_fail("outlook")
        count = 0
        for entry in self.districts:
            nights = [
                (day, forecast.night)
                for day, forecast in zip(self.days, entry.days, strict=True)
                if isinstance(forecast, Forecast) and forecast.night is not None
            ]
            if len(nights) > 1:
                _night_fail("one_day")
            for day, night in nights:
                check_night(night, day, entry.time_zone, self.generated_at)
            count += len(nights)
        if self._whole or count:
            check_night_at(self.night_at, self.generated_at, count)

    def _check_schools(self) -> None:
        if len(set(self.outlooks)) != len(self.outlooks):
            raise ValueError("outlooks must not repeat")
        if len(set(self.zones)) != len(self.zones):
            raise ValueError("zones must not repeat")
        named: set[int] = set()
        zones: set[int] = set()
        previous = -1
        for position, entry in enumerate(self.schools):
            where = f"schools[{position}]"
            if entry.school <= previous:
                raise ValueError(f"{where}: schools must be sorted and unique")
            previous = entry.school
            if entry.school >= self.directory.schools:
                raise ValueError(f"{where}: school {entry.school} is not in the directory")
            if any(index >= len(self.outlooks) for index in entry.days):
                raise ValueError(f"{where}: a day names an outlook the file does not hold")
            if entry.zone >= len(self.zones):
                raise ValueError(f"{where}: its zone is not one the file holds")
            named.update(entry.days)
            zones.add(entry.zone)
            days = tuple(self.outlooks[index] for index in entry.days)
            self._check_entry(where, entry.neighbors, self.zones[entry.zone], days)
        if len(named) != len(self.outlooks):
            raise ValueError("every outlook is named by a school's day")
        if self._whole and len(zones) != len(self.zones):
            raise ValueError("every zone is named by a school")

    def _check_entry(
        self,
        where: str,
        neighbors: tuple[int, ...],
        time_zone: str,
        days: tuple["Forecast | NoThreat", ...],
    ) -> None:
        if any(neighbor >= self.directory.districts for neighbor in neighbors):
            raise ValueError(f"{where}: a neighbor is not in the directory")
        if len(days) != len(self.days):
            raise ValueError(f"{where}: {len(days)} entries for {len(self.days)} days")
        zone = ZoneInfo(time_zone)
        for day, forecast in zip(self.days, days, strict=True):
            if isinstance(forecast, Forecast):
                _neighbors_next_door(f"{where} {day}", neighbors, forecast)
                self._check_times(f"{where} {day}", day, forecast)
                self._check_local_times(f"{where} {day}", day, forecast, zone)

    def outlook_of(self, entry: SchoolForecast) -> tuple["Forecast | NoThreat", ...]:
        """A school's outlook for each day of the file."""
        return tuple(self.outlooks[index] for index in entry.days)

    def zone_of(self, entry: SchoolForecast) -> str:
        """A school's time zone."""
        return self.zones[entry.zone]

    @staticmethod
    def _check_local_times(where: str, day: date, forecast: Forecast, zone: ZoneInfo) -> None:
        """The buses run on the day forecast; the district announces that day or the day before; an
        alert that starts too late for the day starts on it, once the hours that count are over; a
        watch out for the day starts before they are."""
        if forecast.buses_at is not None and forecast.buses_at.astimezone(zone).date() != day:
            raise ValueError(f"{where}: the buses run on another day than the day forecast")
        if forecast.announces_at is not None:
            local = forecast.announces_at.astimezone(zone).date()
            if local not in (day, day - timedelta(days=1)):
                raise ValueError(f"{where}: the district announces on another day")
        late = forecast.why.alert_from
        if late is not None:
            starts = late.at.astimezone(zone)
            if starts.date() != day:
                raise ValueError(f"{where}: its late alert starts on another day")
            if starts.time() < ALERT_COUNTS_UNTIL:
                raise ValueError(f"{where}: an alert that starts by then counts for the day")
        watch = forecast.why.watch
        if watch is not None and watch.at >= datetime.combine(day, ALERT_COUNTS_UNTIL, zone):
            raise ValueError(f"{where}: its watch starts once the day's hours are over")

    def _check_times(self, where: str, day: date, forecast: Forecast) -> None:
        if forecast.previous is not None and forecast.previous.at >= self.generated_at:
            raise ValueError(f"{where}: the previous run is not before this one")
        for event in forecast.events:
            if event.at > self.generated_at:
                raise ValueError(f"{where}: an event after generated_at has not happened")
        for past in forecast.record.days if forecast.record else ():
            if past.day >= day:
                raise ValueError(f"{where}: a record day is not before the day forecast")


class PredictionsPart(PredictionsFile):
    """predictions/parts/<k>.json: predictions/latest.json's own fields, with only the districts
    and private schools whose ids belong to part k (:mod:`snowlight.predict.parts`), and the
    outlooks those schools name.

    It is not in :data:`snowlight.schemas.registry.PUBLISHED_FILES`: like the stamp beside the
    file, only the live host holds it, never the site's own data folder."""

    _whole: ClassVar[bool] = False

    part: Annotated[int, Field(ge=0, lt=PARTS, description="Which part this is.")]
    parts: Annotated[Literal[127], BeforeValidator(exact_int), EXACT_INT]
    school_rows: Annotated[
        tuple[Annotated[int, Field(ge=0)], ...],
        Field(description="Each school's position in the whole file's schools, in order."),
    ]

    @model_validator(mode="after")
    def _check_rows(self) -> Self:
        if len(self.school_rows) != len(self.schools):
            raise ValueError("school_rows names one row for each school")
        if any(later <= earlier for earlier, later in pairwise(self.school_rows)):
            raise ValueError("school_rows must be sorted and unique")
        return self


def without_alert_over(made: PredictionsFile) -> PredictionsFile:
    """The file with no day said to have its alert over (``why.alert_over``), and nothing else
    moved (:func:`_without`). The file itself where no day says it."""
    return _without(made, lambda why: why.alert_over, {"alert_over": False})


def without_alert_from(made: PredictionsFile) -> PredictionsFile:
    """The file with no day naming an alert that starts too late for it (``why.alert_from``), and
    nothing else moved (:func:`_without`). The file itself where no day names one."""
    return _without(made, lambda why: why.alert_from is not None, {"alert_from": None})


def without_feels(made: PredictionsFile) -> PredictionsFile:
    """The file with no day saying how cold it feels at 7 AM (``feels_7am``), and nothing else
    moved. The file itself where no day says it."""

    def says(day: Forecast | NoThreat) -> bool:
        return isinstance(day, Forecast) and day.feels_7am is not None

    if not any(says(day) for entry in made.districts for day in entry.days):
        return made
    districts = tuple(
        entry.model_copy(
            update={
                "days": tuple(
                    day.model_copy(update={"feels_7am": None}) if says(day) else day
                    for day in entry.days
                )
            }
        )
        if any(says(day) for day in entry.days)
        else entry
        for entry in made.districts
    )
    return made.model_copy(update={"districts": districts})


def without_watch(made: PredictionsFile) -> PredictionsFile:
    """The file with no day naming a watch (``why.watch``), and nothing else moved
    (:func:`_without`). The file itself where no day names one."""
    return _without(made, lambda why: why.watch is not None, {"watch": None})


def _without(
    made: PredictionsFile, has: Callable[[Why], bool], none: Mapping[str, Literal[False] | None]
) -> PredictionsFile:
    """The file with ``none`` in every day's why that ``has`` the part it takes out: every other
    field as it is, the private schools' shared outlooks named once each, in the order the schools
    first name them, as a file made without that part has them. The file itself where no day has
    it."""

    def bare(day: Forecast | NoThreat) -> Forecast | NoThreat:
        if not isinstance(day, Forecast) or not has(day.why):
            return day
        return day.model_copy(update={"why": day.why.model_copy(update=none)})

    def says(day: Forecast | NoThreat) -> bool:
        return isinstance(day, Forecast) and has(day.why)

    if not any(says(day) for entry in made.districts for day in entry.days) and not any(
        says(day) for day in made.outlooks
    ):
        return made
    districts = tuple(
        entry.model_copy(update={"days": tuple(bare(day) for day in entry.days)})
        if any(says(day) for day in entry.days)
        else entry
        for entry in made.districts
    )
    table: dict[Forecast | NoThreat, int] = {}
    schools = tuple(
        entry.model_copy(
            update={
                "days": tuple(
                    table.setdefault(bare(made.outlooks[index]), len(table)) for index in entry.days
                )
            }
        )
        for entry in made.schools
    )
    return made.model_copy(
        update={"districts": districts, "schools": schools, "outlooks": tuple(table)}
    )

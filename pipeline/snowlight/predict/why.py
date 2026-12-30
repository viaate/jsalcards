"""How a chance adds up, piece 1: the base alone, exact by construction (spec c.2).

``why = {base, reasons: []}`` with ``base.points = round(100 * p_no_school)``, so the base
is the whole chance shown. The base names where the rate comes from:

* the district's own record: ``alert`` with the class's alert kind where the class is
  one VTEC code (``snow_warning`` counts winter storm warnings, ``blizzard`` and ``ice``
  their warnings); ``similar_days`` for the classes that mix codes or have no published
  kind (``none``, ``advisory`` with its freezing rain and lake effect advisories, ``cold``
  with the wind chill warnings before 2024, ``lake_snow``, ``tropical``), each but ``none``
  naming its weather (``advisory``: "recorded winter advisory days") where that is true of
  the days it counts: they are all the place's days of that weather (no day-after days of
  it there), or the sentence says which they are; else "days like this" (:func:`base_for`);
  ``day_after`` for the day after a closing;
* the districts around it: ``pooled`` with the level named (up to the whole nation) and
  the same alert kind or weather (or neither, for ``none`` and the days after a snow day).

The situation is the one whose rates were published: a situation the nation has too few
labeled days of takes its fallback's rates (:mod:`snowlight.predict.pool`). Its base is
``borrowed``: the sentence says which recorded days the chance is counted over (the
fallback's alert, or the days like this that did not follow a recorded snow day: the day
before is not labeled a closing, which is all the labels say of it), so it is true of
the rate shown and never passes off another weather's days as the day's own.

Every share a base says is true of the recorded days of the place it names: the chain names
a place only when it is (:func:`snowlight.predict.share.says_true`).

The record (own base only) is the district's last labeled days in the same situation
before the day forecast, oldest first, under the base. The forecast's top-level reasons
name the weather of the class: snow, lake snow, blizzard and advisory a winter storm, ice
ice, cold extreme cold, tropical a hurricane, none nothing.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Final, Literal, cast

from snowlight.predict.artifact import RecordDay
from snowlight.predict.cold_morning import Morning
from snowlight.predict.cold_start import ColdDay
from snowlight.predict.exposure import CLASS_OF_WEATHER
from snowlight.predict.pool import SCOPES, Scope
from snowlight.predict.situations import HeadsUp, Situation, WeatherClass
from snowlight.schemas.predictions import (
    MAX_RECORD_DAYS,
    AfterHighBase,
    AlertBase,
    AlertKind,
    AlertRecordState,
    Base,
    ClassBase,
    ColdMorningBase,
    ColdStartBase,
    CountedWeather,
    DayAfterBase,
    DaysOffBase,
    DaysOffStorm,
    LateAlert,
    PastDay,
    PastRecord,
    PooledBase,
    RecordState,
    RecordWeather,
    SaidOpenReason,
    SimilarDaysBase,
    StateRecordBase,
    WatchKind,
    Why,
)
from snowlight.schemas.vocab import Reason, Status

ALERT_KIND: Final[dict[WeatherClass, AlertKind]] = {
    WeatherClass.SNOW_WARNING: "winter_storm_warning",
    WeatherClass.BLIZZARD: "blizzard_warning",
    WeatherClass.ICE: "ice_storm_warning",
}
"""The alert a class's base is counted over, for the classes of one VTEC code. ``advisory``
(winter weather, freezing rain and lake effect snow advisories) and ``cold`` (extreme cold and,
before 2024, wind chill warnings) mix codes, and ``lake_snow`` and ``tropical`` have no
published alert kind: their bases name the weather instead (:data:`WEATHER_NAME`)."""

WEATHER_NAME: Final[dict[WeatherClass, CountedWeather]] = {
    WeatherClass.ADVISORY: "advisory",
    WeatherClass.COLD: "cold",
    WeatherClass.LAKE_SNOW: "lake_snow",
    WeatherClass.TROPICAL: "tropical",
}
"""The weather a base counted over days of a class with an alert but no one alert kind names
("recorded winter advisory days"), where that is true of the days it counts (:func:`base_for`):
else, and for ``none`` (no winter alert), it says "days like this"."""

LATE_ALERT: Final[dict[WeatherClass, LateAlert]] = {
    WeatherClass.ADVISORY: "advisory",
    WeatherClass.COLD: "cold",
    WeatherClass.LAKE_SNOW: "lake_snow",
    WeatherClass.SNOW_WARNING: "winter_storm_warning",
    WeatherClass.ICE: "ice_storm_warning",
    WeatherClass.BLIZZARD: "blizzard_warning",
}
"""How ``why.alert_from`` names an alert that starts too late for a day: as a base names its class
(:data:`ALERT_KIND`, else :data:`WEATHER_NAME`). A tropical alert is not a winter one."""

WATCH_NAME: Final[dict[HeadsUp, WatchKind]] = {
    HeadsUp.WINTER_STORM_WATCH: "winter_storm_watch",
    HeadsUp.EXTREME_COLD_WATCH: "extreme_cold_watch",
}
"""How ``why.watch`` names a watch, strongest first (:class:`~snowlight.predict.situations.HeadsUp`
ranks them). A cold weather advisory is no watch, and a hurricane or tropical storm watch is not a
winter one."""

DAYS_OFF_STORM: Final[dict[WeatherClass, DaysOffStorm]] = {
    WeatherClass.ADVISORY: "advisory",
    WeatherClass.SNOW_WARNING: "winter_storm_warning",
    WeatherClass.ICE: "ice_storm_warning",
    WeatherClass.BLIZZARD: "blizzard_warning",
}
"""How a days off base names the strongest winter class of the days off (``storm``). After a cold or
lake effect snow warning, or a tropical one, the record counts nothing: no base."""

RECORD_WEATHERS: Final[frozenset[str]] = frozenset({"advisory", "cold"})
"""The weathers a state's record names its alert days by (:data:`WEATHER_NAME`'s of the classes
``model.alert_levels`` may serve that mix codes); another state's own level is lake effect snow
warning days' too (:mod:`snowlight.predict.state_levels`)."""
FLOOR_ALERTS: Final[frozenset[str]] = frozenset({"ice_storm_warning", "blizzard_warning"})
"""The alerts whose days start no lower than a state record's advisory days (the class order
inside the state: :data:`snowlight.predict.serve.FLOORED_RECORD`)."""

REASONS: Final[dict[WeatherClass, tuple[Reason, ...]]] = {
    WeatherClass.NONE: (),
    WeatherClass.ADVISORY: (Reason.WINTER_STORM,),
    WeatherClass.TROPICAL: (Reason.HURRICANE,),
    WeatherClass.COLD: (Reason.EXTREME_COLD,),
    WeatherClass.LAKE_SNOW: (Reason.WINTER_STORM,),
    WeatherClass.SNOW_WARNING: (Reason.WINTER_STORM,),
    WeatherClass.ICE: (Reason.ICE,),
    WeatherClass.BLIZZARD: (Reason.WINTER_STORM,),
}
"""The forecast weather each class names, most important first."""

STATUS_OF: Final[dict[str, Status | None]] = {
    "closed": Status.CLOSED,
    "remote": Status.REMOTE,
    "delayed": Status.DELAYED,
    "open": None,
}

_WHOLE: Final = 100

type Of = Literal["districts", "private_schools"]
type Standing = Literal["usual", "more", "fewer"]
"""Whose recorded days a pooled base counts (contract C3)."""


def percent(p_no_school: float) -> int:
    """The chance in whole percent."""
    return round(p_no_school * _WHOLE)


def sayable(day: Situation, counted: Situation) -> bool:
    """Whether a base counted over ``counted`` days can say so truly on a ``day`` day: the
    same situation, a fallback with an alert to name, or the same weather without the day
    after a snow day (said as "days like this that did not follow a recorded snow day")."""
    if counted == day:
        return True
    if counted.after:
        return False
    if counted.weather in ALERT_KIND:
        return True
    return counted.weather == day.weather and day.after


def base_for(  # noqa: PLR0913 - the counted days, the chance, where it comes from
    situation: Situation,
    p_no_school: float,
    own: bool,
    scope: Scope,
    day: Situation | None = None,
    *,
    live: bool = False,
    of: Of = "districts",
    whole: bool = False,
    thin: bool = False,
    after: RecordState | None = None,
    alert_record: tuple[AlertRecordState, bool] | None = None,
    record_floor: bool = False,
    lent: bool = False,
    after_floor: bool = False,
) -> Base:
    """The base of a forecast whose whole chance is ``p_no_school``, counted over
    ``situation`` days, on a day of situation ``day`` (default the same).

    ``after``: the chance is this state's own record of the day after a winter closing
    (``model.day_after``): a base of its own kind that names the state's days like this;
    ``lent`` too where the district is in another state, which has no such record of its own
    (the base says ``borrowed``). With ``after_floor``: the day has an alert class of its own,
    right after a winter closing, and starts no lower than that record (the lead's ruling of
    Dec 19, 2026): the base names the day's alert (or the weather of a class that mixes codes)
    and says the days counted are the record's (``floor`` ``day_after``).
    ``alert_record``: the chance starts from this state's own record of the day's alert class
    (``model.alert_levels``), its later days where the flag is set: the same kind, naming the
    alert (or the weather of a class that mixes codes) and whether the days are later days.
    ``record_floor``: with ``alert_record``, the chance is the record's advisory days', which an
    ice storm or blizzard warning day starts no lower than: the base names the day's alert and
    says the days counted are advisory days (``floor``).

    ``live``: the counted days are days the live pipeline read, not the archive's recorded
    days (the situation is re-anchored on them, :mod:`snowlight.predict.learn`). ``of``: a
    pooled base counts districts' days, or private schools' only. ``whole``: the counted
    days are all the place's days of their weather (of the same source, recorded or read
    live), as no other situation of that weather has any there
    (:func:`snowlight.predict.serve.whole_weather`).

    The base names the weather of the days it counts ("recorded winter advisory days") only
    where that is true of them: never over the days after a snow day (a different, smaller
    set: they stay "days like this"), and over the other days of the weather only when they
    are all its days (``whole``) or the sentence says which they are (``borrowed``: "...
    that did not follow a recorded snow day"). Else it says "days like this", which is true
    of every count.

    ``thin``: the base names the nation because the region holds too few labeled days of the
    situation (spec addendum 2026-10-24 e, E3b).

    Raises:
        ValueError: ``scope`` is not a pooled scope, the counted days cannot be said truly on
            that day (:func:`sayable`), or ``thin`` is given for a base that does not name
            the nation from the archive's days.
    """
    points = percent(p_no_school)
    asked = situation if day is None else day
    if not sayable(asked, situation):
        raise ValueError(f"a {asked.key} day cannot be counted over {situation.key} days")
    borrowed = asked != situation
    alert = ALERT_KIND.get(situation.weather)
    named = alert is None and not situation.after and (borrowed or whole)
    weather = WEATHER_NAME.get(situation.weather) if named else None
    if thin and (own or scope != "nation" or live):
        raise ValueError("only a base that names the nation from recorded days is thin")
    if (lent or after_floor) and after is None:
        raise ValueError(
            "only a state's record of the day after is lent to another state or an alert day's"
            " floor"
        )
    if after is not None:
        # The day after's own base counts its own situation; as an alert day's floor, the day's.
        if (
            own
            or scope != "state"
            or live
            or of != "districts"
            or (not after_floor and (not situation.after or borrowed))
        ):
            raise ValueError("only a state's own record of the day after is an after base")
        return (
            _after_floor_base(asked, points, after, lent=lent)
            if after_floor
            else StateRecordBase(kind="state_record", points=points, state=after, borrowed=lent)
        )
    if alert_record is not None:
        if own or scope != "state" or live or of != "districts":
            raise ValueError("only a state's own record of an alert class is an alert record base")
        return _record_base(asked, points, alert_record, floor=record_floor)
    if not own:
        if scope not in SCOPES:
            raise ValueError(f"not a pooled scope: {scope!r}")
        return PooledBase(
            kind="pooled",
            scope=scope,
            points=points,
            alert=alert,
            weather=weather,
            borrowed=borrowed,
            live=live,
            of=of,
            thin=thin,
        )
    if situation.after:
        return DayAfterBase(kind="day_after", points=points, live=live)
    if alert is not None:
        return AlertBase(kind="alert", points=points, alert=alert, borrowed=borrowed, live=live)
    return SimilarDaysBase(
        kind="similar_days", points=points, weather=weather, borrowed=borrowed, live=live
    )


def class_base(  # noqa: PLR0913 - the day, its chance and what its sentence says
    day: Situation,
    p_no_school: float,
    standing: Standing,
    of: Of = "districts",
    usual: float | None = None,
    *,
    tropical: bool = False,
) -> ClassBase:
    """The base of a storm-class day (:mod:`snowlight.predict.anchor`): the class's level for
    districts like this one, named by the day's own alert (or weather), with the district's
    standing (a private school's is always ``usual``) and, with one, the class's ``usual``
    level it is said against (a standing on the wrong side of it, or with none, is not said).
    ``tropical``: the unit's exposure holds a tropical storm or hurricane warning day; said on
    a warning-class day only (``ClassBase.tropical``), so its sentence names storm warnings,
    never winter storm warnings alone, and never a tropical storm where it has had none.

    Raises:
        ValueError: the day's weather is not a storm class.
    """
    alert = ALERT_KIND.get(day.weather)
    weather = None if alert is not None else WEATHER_NAME.get(day.weather)
    if alert is None and weather is None:
        raise ValueError(f"a {day.key} day has no storm class")
    points = percent(p_no_school)
    level = percent(usual) if usual is not None else None
    said = (
        standing
        if of == "districts"
        and level is not None
        and ((standing == "more" and points < level) or (standing == "fewer" and points > level))
        else "usual"
    )
    return ClassBase(
        kind="class",
        points=points,
        alert=alert,
        weather=weather,
        standing=said,
        of=of,
        usual=level if said != "usual" else None,
        tropical=tropical and CLASS_OF_WEATHER.get(int(day.weather)) == "warning",
    )


type ColdWords = Literal["all", "feels", "none"]
"""What a very cold morning's base says of the morning: how cold it feels and how often it gets
that cold there, only the first, or neither (the private schools' shared table, where the full
words overflow it)."""

MAX_RUN: Final = 9
"""The most cold days in a row a cold start's base says (``ColdStartBase.run``)."""


def cold_start_base(day: Situation, p_no_school: float, cold: ColdDay) -> ColdStartBase:
    """The base of an extreme cold warning day (:mod:`snowlight.predict.cold_start`), named by the
    day's own alert or weather: ``cold``, or the stronger alert's that is out beside it."""
    alert = ALERT_KIND.get(day.weather)
    return ColdStartBase(
        kind="cold_start",
        points=percent(p_no_school),
        rests=cold.rests,
        run=min(cold.went, MAX_RUN) if cold.went else None,
        after=cold.closed,
        felt=cold.felt,
        alert=alert,
        weather=None if alert is not None else WEATHER_NAME.get(day.weather),
    )


@dataclass(frozen=True, slots=True)
class ColdMorningSaid:
    """A very cold morning with no warning as its base says it (:func:`cold_morning_base`)."""

    morning: Morning
    without: int | None = None
    """What the day would have read without it, where no advisory is out (whole percent)."""
    words: ColdWords = "all"
    new: bool = False
    """The advisory came out after the chance the day shows as its last."""


def cold_morning_base(day: Situation, p_no_school: float, said: ColdMorningSaid) -> ColdMorningBase:
    """The base of a very cold morning with no cold warning out (:mod:`snowlight.predict.
    cold_morning`), named by the snow alert that is out for the day where one is: that day says
    nothing of its advisory, of whose number it is or of the mornings before, for room."""
    one = said.morning
    alert = ALERT_KIND.get(day.weather)
    named = day.weather is not WeatherClass.NONE
    return ColdMorningBase(
        kind="cold_morning",
        points=percent(p_no_school),
        feels=None if said.words == "none" else max(one.feels, -99),
        often=None if said.words != "all" or one.often is None else min(one.often, 99),
        own=one.own and not named,
        out=None if named else "new" if said.new else one.out,
        open=None if named else one.back,
        without=said.without,
        alert=alert,
        weather=WEATHER_NAME.get(day.weather) if named and alert is None else None,
    )


def _record_base(
    asked: Situation, points: int, alert_record: tuple[AlertRecordState, bool], *, floor: bool
) -> StateRecordBase:
    """A state record's alert day (:func:`base_for` ``alert_record``): it names the alert, or
    the weather of a class that mixes codes; with ``floor``, an ice storm or blizzard warning
    day at the record's advisory days' chance."""
    record_alert = ALERT_KIND.get(asked.weather)
    record_weather = WEATHER_NAME.get(asked.weather) if record_alert is None else None
    state, later = alert_record
    # A state's own level is one for every storm warning, a lake effect snow warning's too.
    named = RECORD_WEATHERS if state == "MO" else RECORD_WEATHERS | {"lake_snow"}
    if record_alert is None and record_weather not in named:
        raise ValueError("only a state's own record of an alert class is an alert record base")
    if floor:
        if record_alert not in FLOOR_ALERTS:
            raise ValueError("only an ice storm or blizzard warning day takes the advisory floor")
        return StateRecordBase(
            kind="state_record",
            points=points,
            state=state,
            alert=record_alert,
            after=later,
            floor="advisory",
        )
    return StateRecordBase(
        kind="state_record",
        points=points,
        state=state,
        alert=record_alert,
        weather=cast("RecordWeather | None", record_weather),
        after=later,
    )


def _after_floor_base(
    asked: Situation, points: int, state: RecordState, *, lent: bool
) -> StateRecordBase:
    """An alert class day right after a winter closing at the state's record of the day after,
    which it starts no lower than (:func:`base_for` ``after_floor``): it names the day's alert,
    or the weather of a class that mixes codes, as the class's own base would."""
    alert = ALERT_KIND.get(asked.weather)
    weather = WEATHER_NAME.get(asked.weather) if alert is None else None
    if alert is None and weather is None:
        raise ValueError("only an alert class day takes the day after's floor")
    return StateRecordBase(
        kind="state_record",
        points=points,
        state=state,
        alert=alert,
        weather=weather,
        floor="day_after",
        borrowed=lent,
    )


def days_off_base(
    day: Situation, p_no_school: float, state: RecordState, storm: DaysOffStorm
) -> DaysOffBase:
    """The base of a first school day after days off that a winter storm was out over
    (``model.days_off``): ``state``'s own record of such days, and what was out over them. A kind
    of its own: the day has no alert to name, and follows no closing.

    Raises:
        ValueError: ``day`` has an alert class of its own, or follows a closing.
    """
    if day.weather is not WeatherClass.NONE or day.after:
        raise ValueError("only a day with no alert, after no closing, takes a days off base")
    return DaysOffBase(kind="days_off", points=percent(p_no_school), state=state, storm=storm)


def after_high_base(
    day: Situation, p_no_school: float, high: int | None, *, lower: bool
) -> AfterHighBase:
    """The base of a day right after a winter closing whose chance follows its forecast ``high``
    (``model.day_after_high``; ``None``: not read), ``lower`` where the district's state starts
    lower than the record's. A day with an alert class starts no lower than it: the base names the
    day's alert, or the weather of a class that mixes codes, as the class's own base would."""
    return AfterHighBase(
        kind="after_high",
        points=percent(p_no_school),
        high=high,
        lower=lower,
        alert=ALERT_KIND.get(day.weather),
        weather=WEATHER_NAME.get(day.weather),
    )


def why_for(  # noqa: PLR0913 - as base_for
    situation: Situation,
    p_no_school: float,
    own: bool,
    scope: Scope,
    day: Situation | None = None,
    *,
    live: bool = False,
    of: Of = "districts",
    said_open: float | None = None,
    whole: bool = False,
    thin: bool = False,
    classed: Standing | None = None,
    usual: float | None = None,
    tropical: bool = False,
    after: RecordState | None = None,
    alert_record: tuple[AlertRecordState, bool] | None = None,
    record_floor: bool = False,
    lent: bool = False,
    after_floor: bool = False,
    days_off: tuple[RecordState, DaysOffStorm] | None = None,
    by_high: tuple[int | None, bool] | None = None,
    cold: ColdDay | None = None,
    morning: ColdMorningSaid | None = None,
) -> Why:
    """The base alone: it adds up to the chance exactly. With ``said_open`` (the chance the
    unit's word that school is on leaves, the floor), a ``said_open`` line takes the rest of
    the base away, so the base and the line add up to that chance exactly (no line when the
    base is already there). ``classed``: the day is served from its storm class's level
    (:func:`class_base`, with this standing, said against the class's ``usual`` level), never
    from recorded days. ``after``: the state's own record of the day after (``lent`` to a
    district of another state; ``after_floor``: as an alert class day's floor right after a
    winter closing), ``alert_record`` of the day's alert class, ``record_floor`` of its advisory
    days as an ice storm or blizzard warning day's floor (:func:`base_for`), ``days_off`` of the
    first school day after days off, and what was out over them (:func:`days_off_base`),
    ``by_high`` the forecast high a day right after a winter closing follows and whether its
    state starts lower (:func:`after_high_base`), ``cold`` where an extreme cold warning day starts
    (:func:`cold_start_base`), ``morning`` a very cold one with no warning
    (:func:`cold_morning_base`)."""
    base: Base = (
        class_base(
            situation if day is None else day, p_no_school, classed, of, usual, tropical=tropical
        )
        if classed is not None
        else cold_start_base(situation if day is None else day, p_no_school, cold)
        if cold is not None
        else cold_morning_base(situation if day is None else day, p_no_school, morning)
        if morning is not None
        else days_off_base(situation if day is None else day, p_no_school, *days_off)
        if days_off is not None
        else after_high_base(
            situation if day is None else day, p_no_school, by_high[0], lower=by_high[1]
        )
        if by_high is not None
        else base_for(
            situation,
            p_no_school,
            own,
            scope,
            day,
            live=live,
            of=of,
            whole=whole,
            thin=thin,
            after=after,
            alert_record=alert_record,
            record_floor=record_floor,
            lent=lent,
            after_floor=after_floor,
        )
    )
    if said_open is None:
        return Why(base=base)
    taken = percent(said_open) - base.points
    if taken > 0:
        raise ValueError("a word that school is on never raises the chance")
    return Why(
        base=base, reasons=(SaidOpenReason(kind="said_open", points=taken),) if taken else ()
    )


def record_for(days: Sequence[RecordDay], before: date) -> PastRecord | None:
    """The district's record under its own base: its last labeled days before ``before``,
    oldest first (at most :data:`MAX_RECORD_DAYS`), or ``None`` without one."""
    earlier = sorted((item for item in days if item.day < before), key=lambda item: item.day)
    kept = earlier[-MAX_RECORD_DAYS:]
    if not kept:
        return None
    return PastRecord(
        proves="base",
        inches=None,
        days=tuple(PastDay(day=item.day, inches=None, status=STATUS_OF[item.did]) for item in kept),
    )


def reasons_for(weather: WeatherClass) -> tuple[Reason, ...]:
    """The forecast weather of a class."""
    return REASONS[weather]

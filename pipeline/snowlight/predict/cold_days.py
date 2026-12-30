"""What a pass and the learn step know of extreme cold warning days (docs/predict.md, "Where an
extreme cold warning day starts"): what came before each (:func:`before`), how cold its morning is
forecast to feel (:func:`feels`) and which other alerts are out beside it (:func:`beside`). What
the days that passed say of the starts is :mod:`snowlight.predict.cold_notes`.

**A run of cold days** lowers a start only where the site has its usual proof that school was held
on the days before: the district is not among the day's closings, and either half its schools were
shown with a delay, or a list that carries it was read whole that morning and shows at most a tenth
of its schools with any word (the boards' rule for an open district, :mod:`snowlight.competitor.
truth`). Which districts a list was read whole for is worked out by the learn step from the live
record (:func:`read_days`, the rule of :mod:`snowlight.predict.morning_reads`) and kept in the
passes' private state; a day it does not know proves nothing. Nothing proves it of a private
school, so none has a run."""

from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from typing import TYPE_CHECKING, Final

import numpy as np

from snowlight.predict import live_read
from snowlight.predict.alerts_live import UgcIndex
from snowlight.predict.calendar import is_school_day, likely_break
from snowlight.predict.cold_start import Before, ColdBefore
from snowlight.predict.config import LabelSettings, PredictConfig
from snowlight.predict.day_status import last_statuses
from snowlight.predict.live_labels import Directory, LiveSource, Morning, whole_reads
from snowlight.predict.morning_reads import carried_from, carriers_of
from snowlight.predict.serve import (
    AlertsOver,
    RunningOut,
    ServeModel,
    alerts_over,
    unit_classes,
)
from snowlight.predict.situations import WeatherClass, Window
from snowlight.schemas.vocab import Status

if TYPE_CHECKING:
    import numpy.typing as npt

    from snowlight.predict.alerts_live import LiveEvent
    from snowlight.predict.forecast_values import Forecasts
    from snowlight.schemas.live import DayTimeline

type Cell = tuple[int, int]
"""A unit and a day, both by their place in the pass's own order."""
type ClassesOn = Callable[[date], Sequence[WeatherClass | None]]
type ClosedOn = Callable[[date], AbstractSet[int] | None]
type HeldOn = Callable[[date, Collection[int]], AbstractSet[int]]

COLD: Final = int(WeatherClass.COLD)

# --- what came before a cold day ------------------------------------------------------------------


def before(  # noqa: PLR0913 - the cells, the days and what is known of the days before
    cells: Iterable[Cell],
    days: Sequence[date],
    *,
    classes_on: ClassesOn,
    closed_on: ClosedOn,
    held_on: HeldOn,
    gap: int,
) -> dict[Cell, Before]:
    """What came before each cold warning day of ``cells``. The days before are looked at one
    school day at a time, back to ``gap`` calendar days before the last cold one: a cold day with
    school held counts one, a cold day nobody knows of counts none, a closing ends the run.

    A true first day has no cold day in the ``gap`` days before it and no closing on the last
    school day of them (a snow day earlier in the week, with school since, leaves it one). One of
    those days whose own class is not known leaves the day no true first one: it teaches nothing,
    and no chance changes for it."""
    found: dict[Cell, Before] = {}
    by_day: dict[int, list[int]] = {}
    for index, d in cells:
        by_day.setdefault(d, []).append(index)
    for d, indexes in sorted(by_day.items()):
        day = days[d]
        last = dict.fromkeys(indexes, day)  # the first day of each one's run so far
        went = dict.fromkeys(indexes, 0)
        first = dict.fromkeys(indexes, True)
        newest = True  # no school day looked at yet
        at = day - timedelta(days=1)
        while True:
            last = {i: when for i, when in last.items() if (when - at).days <= gap}
            near = (day - at).days <= gap
            if not last and not near:
                break
            if is_school_day(at):
                classes = classes_on(at)
                closed = closed_on(at) or frozenset()
                for i in indexes if near else ():
                    if classes[i] in {None, WeatherClass.COLD} or (newest and i in closed):
                        first[i] = False
                last = {i: when for i, when in last.items() if i not in closed}
                cold = [i for i in last if classes[i] is WeatherClass.COLD]
                proved = held_on(at, cold) if cold else frozenset()
                for i in cold:
                    last[i] = at
                    went[i] += i in proved
                newest = False
            at -= timedelta(days=1)
        for i in indexes:
            if went[i] or not first[i]:
                found[i, d] = Before(went=went[i], first=first[i])
    return found


def school_held(  # noqa: PLR0913, PLR0917 - the day, its timeline, the districts and the rule
    day: date,
    timeline: "DayTimeline | None",
    model: ServeModel,
    wanted: Collection[int],
    read: Collection[int],
    settings: LabelSettings,
) -> frozenset[int]:
    """The districts of ``wanted``, none of them closed that day, that are known to have had
    school on ``day`` (the module's rule): ``read`` are the ones a list that carries them was read
    whole for that morning, and ``timeline`` the day's (``None``: nobody showed any word)."""
    if likely_break(day):
        return frozenset()
    shown: dict[int, Status | None] = {}
    if timeline is not None:
        if timeline.directory != model.directory.stamp or (
            timeline.content_sha256 is not None
            and model.directory.content_sha256 is not None
            and timeline.content_sha256 != model.directory.content_sha256
        ):
            return frozenset()
        for school, at in last_statuses(timeline, settings):
            status = None if at is None else timeline.statuses[at]
            shown[school] = None if status is None else Status(status)
    found: set[int] = set()
    for index in wanted:
        schools = model.eligible[index].tolist()
        words = [shown[s] for s in schools if s in shown]
        delayed = sum(word is Status.DELAYED for word in words)
        said = sum(word is not None for word in words)
        if schools and (
            delayed >= settings.delayed_share * len(schools)
            or (
                index in read
                and None not in words
                and said <= settings.open_max_share * len(schools)
            )
        ):
            found.add(index)
    return frozenset(found)


# --- the districts read whole, kept by the learn step ---------------------------------------------

KEPT_DAYS: Final = 14
"""How many days back the districts read whole are kept: longer than any run of cold school days
since the winter of 2008."""


def _hex(indexes: Collection[int], size: int) -> str:
    bits = np.zeros(size, dtype=np.bool_)
    bits[list(indexes)] = True
    return np.packbits(bits).tobytes().hex()


def read_on(kept: Mapping[str, object], day: date, content: str, size: int) -> frozenset[int]:
    """The deployed districts a list was read whole for on ``day``, by index, as the private state
    holds them; none for a day it lacks, of another directory, or that does not read."""
    entry = kept.get(day.isoformat())
    if not isinstance(entry, Mapping) or entry.get("content") != content:
        return frozenset()
    try:
        bits = np.unpackbits(np.frombuffer(bytes.fromhex(str(entry.get("read"))), dtype=np.uint8))
    except ValueError:
        return frozenset()
    return frozenset(np.flatnonzero(bits[:size]).tolist())


def read_days(  # noqa: PLR0913 - what was kept, the source, the districts and when
    kept: Mapping[str, object],
    source: LiveSource,
    directory: Directory,
    config: PredictConfig,
    now: datetime,
    *,
    classes_on: ClassesOn,
    carried: Mapping[str, object],
    also: Collection[date] = (),
) -> dict[str, object]:
    """``kept`` with the last :data:`KEPT_DAYS` days: each school day on which some district had a
    cold warning's class, or a very cold morning without one (``also``:
    :func:`snowlight.predict.cold_spell.cold_days_in`), with the districts a list that carries
    them was read whole for that morning (:func:`~snowlight.predict.live_labels.whole_reads`). A
    day that is over is worked out once, today's again each time. A day whose record cannot be
    read is left as it was."""
    today = now.astimezone(UTC).date()
    first = today - timedelta(days=KEPT_DAYS)
    found = {k: v for k, v in kept.items() if first.isoformat() <= k <= today.isoformat()}
    carriers = carried_from(carried)
    position = {leaid: k for k, leaid in enumerate(directory.districts)}
    past: Mapping[str, Collection[str]] | None = None
    for n in range(KEPT_DAYS + 1):
        day = first + timedelta(days=n)
        before_now = found.get(day.isoformat())
        if isinstance(before_now, Mapping) and before_now.get("final") is True:
            continue
        if not is_school_day(day):
            continue
        if day not in also and WeatherClass.COLD not in classes_on(day):
            continue
        morning = source.morning(day)
        if not isinstance(morning, Morning):
            continue
        if past is None:
            past = live_read.load_audiences()
        season = live_read.load_audience_season()
        current = past if season is not None and live_read.audiences_current(season, day) else {}
        whole = whole_reads(
            morning,
            carriers_of(morning, current, carriers),
            directory=directory,
            settings=config.labels,
        )
        found[day.isoformat()] = {
            "content": directory.content,
            "read": _hex([position[x] for x in whole if x in position], len(directory.districts)),
            "final": day < today,
        }
    return dict(sorted(found.items()))


# --- how cold the morning is forecast to feel -----------------------------------------------------


@dataclass(frozen=True, slots=True)
class Feels:
    """The feel at 7 AM each cold warning day was last forecast with."""

    districts: dict[Cell, int]
    schools: dict[Cell, int]
    kept: dict[str, object]
    """The same for the private state (:func:`feels`): a pass whose read fails keeps the last."""


def feels(  # noqa: PLR0913, PLR0917 - the model, its cold days, the forecast and what was kept
    model: ServeModel,
    cells: Iterable[Cell],
    school_cells: Iterable[Cell],
    days: Sequence[date],
    forecasts: "Forecasts",
    kept: Mapping[str, object],
    content: str,
) -> Feels:
    """The feel of each cold day's morning: this pass's forecast, else the last one read for the
    same day. A private school takes the nearest district's that has one (its own forecast is not
    read)."""

    def last(name: str) -> dict[tuple[int, str], int]:
        table = kept.get(name) if kept.get("content") == content else None
        found: dict[tuple[int, str], int] = {}
        for day, by_unit in table.items() if isinstance(table, Mapping) else ():
            for unit, value in by_unit.items() if isinstance(by_unit, Mapping) else ():
                if isinstance(value, int) and str(unit).isdigit():
                    found[int(unit), str(day)] = value
        return found

    def of(index: int, d: int) -> int | None:
        read = forecasts.get(days[d], index)
        return None if read is None else read.feels

    def take(
        wanted: Iterable[Cell], name: str, look: Callable[[int, int], int | None]
    ) -> tuple[dict[Cell, int], dict[str, dict[str, int]]]:
        before_now = last(name)
        found: dict[Cell, int] = {}
        out: dict[str, dict[str, int]] = {}
        for unit, d in sorted(wanted):
            day = days[d].isoformat()
            value = look(unit, d)
            value = before_now.get((unit, day)) if value is None else value
            if value is not None:
                found[unit, d] = value
                out.setdefault(day, {})[str(unit)] = value
        return found, out

    def near(unit: int, d: int) -> int | None:
        around = model.private.neighbors[unit] if model.private is not None else ()
        return next((value for k in around if (value := of(k, d)) is not None), None)

    districts, kept_districts = take(cells, "districts", of)
    schools, kept_schools = take(school_cells, "schools", near)
    if not districts and not schools:
        return Feels({}, {}, {})
    return Feels(
        districts,
        schools,
        {"content": content, "districts": kept_districts, "schools": kept_schools},
    )


# --- the alerts beside a cold warning -------------------------------------------------------------


def beside(  # noqa: PLR0913, PLR0917 - as unit_classes, and the classes it gave
    model: ServeModel,
    events: Sequence["LiveEvent"],
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    classes: "npt.NDArray[np.int64]",
    private_classes: "npt.NDArray[np.int64] | None",
    heights: "npt.NDArray[np.float64] | None" = None,
    margin: float = 0.0,
    ending: RunningOut = (),
) -> ColdBefore:
    """The days a cold warning is out for beside a stronger alert (``beside``), and those a winter
    advisory is out for beside a cold warning (``advisories``), each by the rule that gives a day
    its class, over the alerts of that kind alone; and those of them that are over."""

    def reach(kind: Collection["LiveEvent"]) -> set[str]:
        return {code for item in kind for code in item.ugcs}

    cold = [e for e in events if e.event.weather is WeatherClass.COLD]
    advisory = [e for e in events if e.event.weather is WeatherClass.ADVISORY]
    stronger = [e for e in events if e not in cold and e not in advisory]
    reached = reach(cold)
    found = ColdBefore()
    none = np.zeros((0, len(days)), dtype=np.int64)
    private = none if private_classes is None else private_classes

    def both(kind: Sequence["LiveEvent"], weather: WeatherClass, *, on_cold: bool) -> None:
        nonlocal found
        mine, own = unit_classes(model, kind, ugcs, days, now, window, share, heights, margin)
        over: AlertsOver = alerts_over(
            model, kind, ugcs, days, now, window, share, mine, own, heights, margin, ending
        )

        def cells(
            left: "npt.NDArray[np.int64]", served: "npt.NDArray[np.int64]"
        ) -> frozenset[Cell]:
            if not left.size or left.shape != served.shape:
                return frozenset()
            there = served == COLD if on_cold else (served != COLD) & (served != 0)
            hit = np.argwhere((left == int(weather)) & there)
            return frozenset((unit, d) for unit, d in hit.tolist())

        districts, schools = cells(mine, classes), cells(own, private)
        found = replace(
            found,
            other_over=found.other_over | (over.districts & districts),
            schools_other_over=found.schools_other_over | (over.schools & schools),
        )
        found = (
            replace(found, advisories=districts, schools_advisories=schools)
            if on_cold
            else replace(found, beside=districts, schools_beside=schools)
        )

    if reached & reach(stronger):
        both(cold, WeatherClass.COLD, on_cold=False)
    if reached & reach(advisory):
        both(advisory, WeatherClass.ADVISORY, on_cold=True)
    return found

"""The outlook on the serving loop (S7-F, spec-f s. 7 and 10; piece F3): the switch, the
private record a pass takes, and the forecast a pass reads.

``PREDICT_OUTLOOK`` (spec-f D7): ``off`` (the default) leaves the pass exactly as S7-L's,
byte for byte, and keeps no outlook state; ``shadow`` publishes exactly as off and, after the
pass is done, takes the outlook's record (:mod:`snowlight.predict.outlook_record`) in its
private state, with the outlook's chance as ``on`` would show it; ``on`` publishes the outlook
(v3 rates and ``T``). Nothing the shadow step does can change or darken the pass: it runs
after the file is published and any error it meets is only warned.
"""

import math
import time
from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Final

import httpx
import numpy as np
import numpy.typing as npt

from snowlight.predict import forecast_history, forecast_live, ndfd, trial_guard
from snowlight.predict.alerts_live import ProductLog, UgcIndex
from snowlight.predict.calendar import is_school_day
from snowlight.predict.forecast_values import DistrictForecast, Forecasts
from snowlight.predict.opens import SaidOpen
from snowlight.predict.outlook import UNKNOWN, OutlookMode
from snowlight.predict.outlook_record import (
    NOT_TAKEN8,
    NOT_TAKEN16,
    Record,
    due_chance,
    due_morning,
    due_samples,
    pack,
    sample_moment,
    zone_members,
)
from snowlight.predict.outlook_serve import (
    Chances,
    OutlookServe,
    district_states,
)
from snowlight.predict.serve import FLOOR, ServeModel
from snowlight.predict.situations import Window, morning_record
from snowlight.schemas.predictions import Forecast, PredictionsFile, without_trial

type ReadForecast = Callable[
    [ServeModel, tuple[date, ...], datetime, Callable[[date, str], datetime] | None,
     Callable[[date, str], datetime] | None, Collection[str] | None],
    Forecasts,
]  # fmt: skip
"""Reads the forecast for the days at a pass: ``(model, days, now, moment, since, zones)``, the
newest run counting at ``moment(day, zone)`` (``None``: at ``now``), its snow and ice counted
from ``since(day, zone)`` (``None``: from that same moment, as the history counts a sample), for
``zones`` (``None``: all)."""

STALE_IDENTITY: Final = "identity"
STALE_DARK: Final = "dark"

READ_SECONDS: Final = 90.0
"""The most a pass's outlook spends on forecast reads (:class:`Budget`). The shadow step runs
after the file is published, but the loop's next pass waits for it: an AWS feed that is slow or
down must not hold back a pass that carries a new warning. A healthy pass reads a new run's
values in a few seconds; one that runs out of time reads the rest as not read (the identity
when on, a skipped sample in the record: never imputed)."""
_READ_S: Final = 10.0
_CONNECT_S: Final = 5.0
READ_TIMEOUT: Final = httpx.Timeout(_READ_S, connect=_CONNECT_S)
"""Each forecast request's limit for the outlook (the history's reader allows 30 seconds)."""
READ_ATTEMPTS: Final = 2
"""Tries per forecast request for the outlook (the history's reader tries 6 times)."""
ADJUST_SECONDS: Final = 60.0
"""The most a pass's forecast adjustment (advisory-sane L5) spends on forecast reads
(:func:`settled_reader`). Its reads are each zone's run at the class snapshot, about 5 a night
(one per zone, fewer where zones share a run), and all day before a day's snapshot the newest
run (one for every zone). The weather service issues about two runs an hour, so most half-hour
passes read one new run: on the real feed 6 to 10 seconds a pass, listings included (Dec 20 and
21, 2026). The file holds two days, but only the later one still reads new runs: the earlier one's
snapshots have all passed by the time the later one joins the file.
Each run's values are kept in the process's memory until the day they were read for has passed
or no later read can use them (:func:`prune_reads`), so later passes of the same process read
nothing new; the cache is per process, and the predict job restarts every 320 minutes
(``snowlight predict run --until +320m``), so each restart's first pass reads every zone's run
again: 29 to 31 s by day and 45 s at worst, late in the evening, with today's snapshot runs and
tomorrow's newest (8 runs).
Zones are read largest first (by deciding districts), so a pass whose time runs out leaves the
fewest districts unread. A run read that fails part-way is never kept (T-R3-B1): its zones are
unread that pass, which serves the lines the last file had (or the class levels) and warns, and
the next pass reads the run again; so a feed that stalls never holds the chances back behind the
alerts."""
RUNS_KEPT: Final = timedelta(hours=4)
"""How old a run's values the outlook's reader keeps between passes: no run older than 3 hours
counts at a sample hour, and a sample is taken within 15 minutes after its hour."""


@dataclass(slots=True)
class Budget:
    """A pass's time for the outlook's reads (its forecast and, when its product log must be
    rebuilt, the NWS alert history): :meth:`start` once per pass where the outlook's work
    begins, :meth:`check` before every forecast request (the reader's ``before``) and
    :meth:`left` before every history page."""

    seconds: float = READ_SECONDS
    clock: Callable[[], float] = time.monotonic
    until: float = math.inf

    def start(self) -> None:
        """Start the pass's time."""
        self.until = self.clock() + self.seconds

    def left(self) -> bool:
        """Whether the pass's time is not up yet (the product log's history read asks it
        before every page)."""
        return self.clock() < self.until

    def remaining(self) -> float:
        """The seconds left of the pass's time (the fetcher's ``left``: an answer under way
        stops once it is up)."""
        return self.until - self.clock()

    def timeout(self) -> httpx.Timeout:
        """One request's limits where it starts: :data:`READ_TIMEOUT`, cut to the time left."""
        left = max(self.remaining(), 0.1)
        return httpx.Timeout(min(_READ_S, left), connect=min(_CONNECT_S, left))

    def check(self) -> None:
        """Raises:
        ndfd.NdfdError: the pass's time for forecast reads is up.
        """
        if self.clock() >= self.until:
            raise ndfd.NdfdError(f"the pass's {self.seconds:.0f} s of forecast reads are up")


def prune_runs(
    cache: dict[tuple[datetime, date], forecast_history.RunValues], now: datetime
) -> None:
    """Drop the runs no read at ``now`` or after can count (:data:`RUNS_KEPT`), so the reader's
    cache holds a few hours of runs over a 320-minute loop, never every run it read."""
    oldest = now - RUNS_KEPT
    for key in [key for key in cache if key[0] < oldest]:
        del cache[key]


def prune_days(
    cache: dict[tuple[datetime, date], forecast_history.RunValues], now: datetime
) -> None:
    """Drop the runs read for a school day that has passed everywhere (before the UTC day
    before ``now``'s): the forecast adjustment reads each day at its fixed class snapshot, so a
    run's values for a day serve every pass until that day is over (S-R2-2), never re-read
    each morning pass after :data:`RUNS_KEPT`."""
    gone = now.astimezone(UTC).date() - timedelta(days=1)
    for key in [key for key in cache if key[1] < gone]:
        del cache[key]


SNAPSHOT_EARLIEST: Final = timedelta(hours=1)
"""The earliest class snapshot of a school day ``D`` the deployed zones have, as UTC hours on
``D``: 9 PM the evening before in UTC-4 (Eastern daylight time) is 01:00 UTC, and every zone
west of it comes later (:func:`prune_reads`)."""


def prune_reads(
    cache: dict[tuple[datetime, date], forecast_history.RunValues], now: datetime
) -> None:
    """Drop the runs no read at ``now`` or after can use: those of a day that has passed
    (:func:`prune_days`), and before a day's snapshots those no longer the newest at ``now``
    (older than :data:`RUNS_KEPT`) that are too old to count at any zone's class snapshot of the
    day (:data:`SNAPSHOT_EARLIEST` less :data:`snowlight.predict.ndfd.MAX_AGE`). The cache only
    saves reads: a run dropped and then wanted is read again."""
    prune_days(cache, now)
    oldest = now - RUNS_KEPT
    for key in [key for key in cache if key[0] < oldest]:
        run_time, day = key
        earliest = datetime.combine(day, datetime.min.time(), UTC) + SNAPSHOT_EARLIEST
        if run_time < earliest - ndfd.MAX_AGE:
            del cache[key]


def forecast_reader(
    fetcher: forecast_history.Fetcher,
    share: float,
    prune: Callable[
        [dict[tuple[datetime, date], forecast_history.RunValues], datetime], None
    ] = prune_runs,
) -> ReadForecast:
    """Reads the NDFD runs for the outlook: the newest run at a moment, each run's values once
    (kept between passes while a read can still use them, ``prune``: :func:`prune_runs` by
    default, :func:`prune_days` for the adjustment's fixed snapshots), and the day listings once
    per pass (a day that did not list is not asked again that pass)."""
    cache: dict[tuple[datetime, date], forecast_history.RunValues] = {}
    built: dict[object, tuple[forecast_history.Schools, dict[str, int]]] = {}
    listed: dict[datetime, forecast_history.Listings] = {}

    def read(  # noqa: PLR0913, PLR0917 - the days, the moments and the zones
        model: ServeModel,
        days: tuple[date, ...],
        now: datetime,
        moment: Callable[[date, str], datetime] | None,
        since: Callable[[date, str], datetime] | None,
        zones: Collection[str] | None,
    ) -> Forecasts:
        stamp = model.directory.stamp
        if stamp not in built:
            built.clear()
            cache.clear()
            schools = forecast_history.deciding_schools(model.directory, model.artifact)
            index = {leaid: i for i, leaid in enumerate(model.directory.district_ids)}
            built[stamp] = (schools, index)
        schools, index = built[stamp]
        if now not in listed:
            listed.clear()
            listed[now] = forecast_history.Listings(fetcher.get, again=False)
            prune(cache, now)
        listings = listed[now]

        def runs_for(day: date) -> list[ndfd.Run] | None:
            around = listings.around(day)
            if around.error is not None:
                return None
            return list(ndfd.assemble_runs(around.listed).runs)

        reader = forecast_live.run_reader(schools, fetcher.opener(), cache)
        return forecast_live.forecasts(
            schools,
            index,
            days,
            now,
            runs_for,
            reader,
            share,
            moment=moment if moment is not None else (lambda _day, _zone: now),
            since=since,
            zones=zones,
        )

    return read


def settled_reader(
    read: ReadForecast, budget: Budget
) -> Callable[[ServeModel, tuple[date, ...], datetime], Forecasts]:
    """The forecast adjustment's reader (advisory-sane L5) over the outlook's bounded reader
    (:func:`forecast_reader`: short request limits, few tries, each run's values kept while a
    read can use them, the day listings once per pass): ``budget`` starts at each pass (its
    ``check`` is the fetcher's ``before``), and every school day of the pass is read in every
    zone, from the first pass whose file holds it (midnight Los Angeles time at the start of the
    day before: :func:`snowlight.predict.calendar.forecast_days`; no other hour starts it): at
    the pass before the zone's class snapshot (the newest run with a code for each district) and
    at the snapshot from then on (9 PM the evening before on the school's clock:
    :func:`snowlight.predict.forecast_live.snapshot_at`). Every read counts the snow and ice from
    that snapshot (:func:`snowlight.predict.forecast_live.counted_from`), as the 9 PM one does.
    So a day's chance, with an alert or without one, follows each new run until 9 PM, is the same
    at every pass that reads the same run, and then holds the snapshot's (a later run would leave
    out the snow already on the ground). A day off is not read: it has no chance."""

    def adjust_read(model: ServeModel, days: tuple[date, ...], now: datetime) -> Forecasts:
        budget.start()
        zones = sorted(set(model.time_zone))
        by_day: dict[date, Mapping[int, DistrictForecast]] = {}
        problems: list[str] = []
        unread: dict[date, Mapping[str, str]] = {}

        def moment(day: date, zone: str) -> datetime:
            return forecast_live.snapshot_at(day, zone, now)

        for day in days:
            if not is_school_day(day):
                continue
            reading = [zone for zone in zones if forecast_live.readable(day, moment(day, zone))]
            if not reading:
                continue
            found = read(model, (day,), now, moment, forecast_live.counted_from, reading)
            by_day.update(found.by_day)
            problems.extend(found.problems)
            unread.update(found.unread)
        return Forecasts(by_day, tuple(problems), unread)

    return adjust_read


def outlook_mode_of(value: str | None) -> OutlookMode:
    """``PREDICT_OUTLOOK``: off when unset or empty.

    Raises:
        ValueError: not off, shadow or on.
    """
    text = (value or "").strip().lower() or OutlookMode.OFF.value
    try:
        return OutlookMode(text)
    except ValueError as error:
        raise ValueError(f"PREDICT_OUTLOOK must be off, shadow or on, not {value!r}") from error


@dataclass(slots=True)
class Taken:
    """What one pass took into the record (for its line)."""

    samples: int = 0
    skipped: int = 0
    chances: int = 0
    mornings: int = 0
    notes: list[str] = field(default_factory=list)

    def line(self) -> str | None:
        """The pass's line, or ``None`` when it took nothing."""
        if not (self.samples or self.skipped or self.chances or self.mornings):
            return None
        parts = [f"{self.samples} sample zones"]
        if self.skipped:
            parts.append(f"{self.skipped} skipped")
        if self.chances:
            parts.append(f"{self.chances} 8 PM chance zones")
        if self.mornings:
            parts.append(f"{self.mornings} 5 AM record zones")
        return "outlook record: " + ", ".join(parts)


def percent_values(p: npt.NDArray[np.float64]) -> npt.NDArray[np.int64]:
    """Chances as whole percent (:data:`NOT_TAKEN8` where there is none)."""
    found = np.full(p.shape, NOT_TAKEN8, dtype=np.int64)
    known = np.isfinite(p)
    found[known] = np.round(p[known] * 100).astype(np.int64)
    return found


def published_percent(
    made: PredictionsFile,
    districts: int,
    d: int,
    trial_a: Mapping[tuple[int, date], Forecast] | None = None,
) -> npt.NDArray[np.int64]:
    """The published chance of each district on day ``d`` of a file, in whole percent: A's,
    through the trial's step (T-N7: the outlook record measures A's chain), from the pass's own
    A day where it has it (``trial_a``, stage 3); a day whose A cannot be read records no chance
    (never C's)."""
    found = np.full(districts, NOT_TAKEN8, dtype=np.int64)
    day = made.days[d]
    for entry in made.districts:
        item = entry.days[d]
        if isinstance(item, Forecast) and entry.district < districts:
            kept = None if trial_a is None else trial_a.get((entry.district, day))
            a = trial_guard.a_day("the outlook's published chance", item, without_trial, kept)
            if a is not None:
                found[entry.district] = round(a.p_no_school * 100)
    return found


def as_shown(
    p: npt.NDArray[np.float64], said: SaidOpen, days: Sequence[date]
) -> npt.NDArray[np.float64]:
    """Chances (districts, days) as a district's page shows them: the floor where it said
    school is on that day (:func:`~snowlight.predict.serve.forecast_file` does the same), so
    the record holds what ``on`` would show, never a chance a district's own word overrode."""
    found = np.array(p, dtype=np.float64, copy=True)
    for d, day in enumerate(days):
        rows = [i for i in said.districts.get(day, frozenset()) if 0 <= i < found.shape[0]]
        if rows:
            found[rows, d] = np.where(np.isfinite(found[rows, d]), FLOOR, found[rows, d])
    return found


def as_shown_percent(
    percent: npt.NDArray[np.int64], said: SaidOpen, days: Sequence[date]
) -> npt.NDArray[np.int64]:
    """Whole-percent chances as shown (:func:`as_shown`); 255 (no school day) stays."""
    found = np.array(percent, dtype=np.int64, copy=True)
    floor = round(FLOOR * 100)
    for d, day in enumerate(days):
        rows = [i for i in said.districts.get(day, frozenset()) if 0 <= i < found.shape[0]]
        if rows:
            found[rows, d] = np.where(found[rows, d] == NOT_TAKEN8, NOT_TAKEN8, floor)
    return found


def take_record(  # noqa: PLR0913 - the record, the model, the alerts and the moment
    record: Record,
    *,
    serve: OutlookServe,
    log: ProductLog,
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    read: ReadForecast,
    published: Callable[[int], npt.NDArray[np.int64]] | None,
    chances: Chances | None,
) -> Taken:
    """Take into ``record`` every part due at ``now`` (see
    :mod:`snowlight.predict.outlook_record`): samples as of their hour (whole zones, as the
    history counts them), the 20:00 chances (``published(d)``: the file's percent on day ``d``;
    ``chances``: the outlook's), and the 05:00 record."""
    model = serve.rates
    members = zone_members(model.time_zone)
    taken = Taken()
    for d, day in enumerate(days):
        if not is_school_day(day):
            continue
        due: dict[int, list[str]] = {}
        for zone in members:
            k = due_samples(day, zone, now)
            if k is not None and zone not in record.sample(day, k).taken:
                due.setdefault(k, []).append(zone)
        for k, zones in sorted(due.items()):
            _take_sample(record, serve, log, ugcs, day, k, zones, window, share, read, now, taken)
        if published is not None and chances is not None:
            v2, outlook = record.chance(day)
            for zone, rows in members.items():
                if due_chance(day, zone, now) and zone not in v2.taken:
                    v2.put(zone, rows, published(d)[rows], now)
                    outlook.put(zone, rows, percent_values(chances.p[rows, d]), now)
                    taken.chances += 1
        for zone, rows in members.items():
            if due_morning(day, zone, now) and zone not in record.morning(day).taken:
                at = morning_record(day, zone).astimezone(UTC)
                c0, _heads = district_states(
                    model, log.events_at(at), ugcs, [day], at, window, share
                )
                record.morning(day).put(zone, rows, c0[rows, 0], now)
                taken.mornings += 1
    return taken


def _take_sample(  # noqa: PLR0913, PLR0917 - one sample hour of some zones
    record: Record,
    serve: OutlookServe,
    log: ProductLog,
    ugcs: UgcIndex,
    day: date,
    k: int,
    zones: list[str],
    window: Window,
    share: float,
    read: ReadForecast,
    now: datetime,
    taken: Taken,
) -> None:
    model = serve.rates
    members = zone_members(model.time_zone)
    forecasts = read(
        model,
        (day,),
        now,
        lambda night, zone: sample_moment(night, zone, k),
        None,
        frozenset(zones),
    )
    failed = forecasts.unread.get(day, {})
    by_moment: dict[datetime, list[str]] = {}
    for zone in zones:
        if failed.get(zone) == "error":
            taken.skipped += 1
            continue
        by_moment.setdefault(sample_moment(day, zone, k), []).append(zone)
    for at, group in sorted(by_moment.items()):
        c0, heads = district_states(model, log.events_at(at), ugcs, [day], at, window, share)
        for zone in group:
            rows = members[zone]
            codes = np.full(len(rows), NOT_TAKEN16, dtype=np.int64)
            run: datetime | None = None
            for j, i in enumerate(rows):
                given = forecasts.get(day, i)
                bucket = UNKNOWN if given is None else int(given.code)
                if given is not None and given.run_time is not None:
                    run = given.run_time if run is None else max(run, given.run_time)
                codes[j] = pack(int(c0[i, 0]), int(heads[i, 0]), bucket)
            record.sample(day, k).put(zone, rows, codes, now, run)
            taken.samples += 1


def stale_line(chances: Chances) -> str | None:
    """The pass's line on rows the outlook gave the identity, or ``None``."""
    parts = []
    if chances.stale:
        parts.append(f"{chances.stale:,} with no forecast run under 3 hours old (stale)")
    if chances.unknown:
        parts.append(f"{chances.unknown:,} with an unknown forecast")
    if chances.unsaid:
        parts.append(f"{chances.unsaid:,} whose forecast range does not read")
    if chances.no_rate:
        parts.append(f"{chances.no_rate:,} whose class has no rate")
    if chances.fell_back:
        parts.append(f"{chances.fell_back:,} whose outlook weighs a class with no rate")
    if not parts:
        return None
    return "outlook: issued-alerts-only chance (identity) for " + "; ".join(parts)


def finite_share(values: npt.NDArray[np.float64]) -> float:
    """The share of finite values (for reports)."""
    return float(np.isfinite(values).mean()) if values.size else math.nan

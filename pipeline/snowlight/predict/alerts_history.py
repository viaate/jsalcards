"""The weather class of every school and district on past school days (spec b, history path).

Source: the IEM VTEC season files the weights build caches
(``.cache/weights/mesonet.agron.iastate.edu/watchwarn-csv``, one per school year,
:mod:`snowlight.weights.archive`): one row per event and zone. Each row becomes an
:class:`~snowlight.predict.situations.Event`:

* ``issued``: ``utc_prodissue``, when the product that put the zone in the event was
  issued. A row issued after a day's snapshot (21:00 local on D-1) does not count
  for D: no later product leaks into the past.
* the span: from ``utc_issue`` to the end as it was known at the moment asked about
  (:meth:`HistoryRow.known_end`). While the first product's end (``utc_init_expire``) stands,
  that is the end: an alert made longer later does not leak. Once it has passed, the end is the
  final ``utc_expire``: an alert is made longer before its end comes, so one still out past its
  first end had been made longer by then. The files do not say when, nor the ends between the
  first and the last. A snapshot needs neither: an alert in effect after 18:00 on D-1 was made
  longer before it got there, and that is all the class of D asks. One made longer and called
  off or upgraded by the snapshot was out no more, and adds no day. (Before Dec 30, 2026 the
  first end stood for ever, and the days added counted as days with no alert.)
  A row cancelled or upgraded early (its final ``utc_expire`` before its first end) ends
  there for a snapshot made after it.
  Tropical warnings run "until further notice" (no end), ended by the product that
  ended them (:func:`snowlight.weights.archive.close_open_tropical`'s rule for a row
  no product ended).

Each zone row reaches the schools in the polygon of the zone version it was issued
for, school year by school year, as the weights build places them
(:func:`snowlight.weights.schoolzones.place_by_year`): the zones as they stood when
the product was issued. Only the codes of
:data:`~snowlight.predict.situations.CLASS_BY_CODE` are read; zone rows only (the only
county rows in the files are flash flood warnings, which no class reads).

The wind record (SCHOOLS-WIND W1) reads the wind files' zone rows the same way, placed and timed
as a class row is, and makes no class of them (:func:`school_day_winds`).
"""

import csv
import io
from collections import defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from typing import Final
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.predict.calendar import is_school_day
from snowlight.predict.situations import (
    CLASS_BY_CODE,
    WITHDRAWING,
    Event,
    WeatherClass,
    Window,
    counts,
    in_effect,
    issued_counts,
    school_class,
)
from snowlight.weather.hazards import CONUS_STATES

ENDED: Final = frozenset({"CAN", "EXP", "UPG"})
"""Final VTEC actions that ended a row explicitly."""
TROPICAL: Final = frozenset({"HU.W", "TR.W", "HU.A", "TR.A"})
"""Codes issued until further notice: tropical warnings, and (heads-ups, S7-F) watches."""
_ONE_DAY: Final = timedelta(days=1)


class HistoryError(ValueError):
    """A season file cannot be read."""


@dataclass(frozen=True, slots=True)
class HistoryRow:
    """One zone row of a class-making code, as a training event."""

    season: int
    event_key: str
    ugc: str
    area_km2: float | None
    code: str
    issued: datetime
    start: datetime
    end: datetime | None
    final_end: datetime
    """IEM's final ``utc_expire``: when the row really ended."""
    status: str = ""
    """The row's final VTEC action (``CAN``, ``UPG``, ``EXP``, ...)."""

    @property
    def withdrawn_at(self) -> datetime | None:
        """When a ``CAN`` or ``UPG`` product took the row back (rule D2): its final
        ``utc_expire``; ``None`` for a row that ran out or still stands."""
        return self.final_end if self.status in WITHDRAWING else None

    def event_issued(self, as_of: datetime) -> Event:
        """The event at ``as_of`` under rule D2 (spec-f s. 3): a withdrawn row keeps the end it
        had (:meth:`known_end`) and stops counting from its withdrawal; any other row ends early
        once its ending product was out, as :meth:`event` has it."""
        withdrawn = self.withdrawn_at
        if withdrawn is None:
            return self.event(as_of)
        return Event(self.code, self.issued, self.start, self.known_end(as_of), withdrawn)

    def counting(
        self, day: date, zone: str, window: Window
    ) -> tuple[datetime, datetime | None] | None:
        """The moments ``[from, until)`` at which the row counts for ``day`` under rule D2
        (:func:`~snowlight.predict.situations.issued_counts` of :meth:`event_issued`), ``until``
        ``None`` for ever; ``None`` when it never counts. One interval per day, so a sweep
        gives every sample hour of a night at once. A day only the longer end of a row made
        longer reaches counts from its first end on (:meth:`known_end`)."""
        since = self.issued
        open_span = Event(self.code, self.issued, self.start, self.end)
        if not issued_counts(open_span, day, zone, window, self.issued):
            if self.end is None or self.final_end <= self.end:
                return None
            open_span = Event(self.code, self.issued, self.start, self.final_end)
            if not issued_counts(open_span, day, zone, window, self.issued):
                return None
            since = max(self.issued, self.end)
        withdrawn = self.withdrawn_at
        if withdrawn is not None:
            return (since, withdrawn) if withdrawn > since else None
        if self.end is not None and self.final_end >= self.end:
            return since, None
        cut = Event(self.code, self.issued, self.start, self.final_end)
        if issued_counts(cut, day, zone, window, max(self.issued, self.final_end)):
            return self.issued, None
        return (self.issued, self.final_end) if self.final_end > self.issued else None

    def known_end(self, as_of: datetime) -> datetime | None:
        """The end the row had at ``as_of``, an early end aside: its first product's while that
        stands, its final one once the first has passed (the module docstring says why). A row
        made longer and taken back by then is out no more, so it has its first end alone."""
        withdrawn = self.withdrawn_at
        if self.end is None or as_of < self.end or (withdrawn is not None and withdrawn <= as_of):
            return self.end
        return self.final_end

    def event(self, as_of: datetime) -> Event:
        """The event as it was known at ``as_of``: made longer only once its first end had
        passed, ended early only once the ending product was out."""
        end = self.known_end(as_of)
        if self.final_end <= as_of and (end is None or self.final_end < end):
            end = self.final_end
        return Event(self.code, self.issued, self.start, end)


def _utc(text: str, compact: bool = False) -> datetime:
    form = "%Y%m%d%H%M" if compact else "%Y-%m-%d %H:%M"
    return datetime.strptime(text, form).replace(tzinfo=UTC)


def read_season(
    text: str, season: int, codes: Collection[str] = CLASS_BY_CODE.keys()
) -> list[HistoryRow]:
    """The zone rows of ``codes`` (the class-making codes by default; S7-F reads the heads-up
    files with :data:`~snowlight.predict.situations.HEADS_UP_BY_CODE`) of one season file
    (see the module docstring), each with its final status.

    Raises:
        HistoryError: a needed column is missing or a value is malformed.
    """
    reader = csv.DictReader(io.StringIO(text))
    needed = (
        "wfo", "phenomena", "significance", "eventid", "vtec_year", "status", "gtype", "ugc",
        "utc_issue", "utc_expire", "utc_prodissue", "utc_init_expire", "area2d",
    )  # fmt: skip
    missing = [name for name in needed if name not in (reader.fieldnames or ())]
    if missing:
        raise HistoryError(f"season {season}: missing columns {missing}")
    rows: list[tuple[HistoryRow, str]] = []
    tropical_ends: dict[str, datetime] = {}
    try:
        for record in reader:
            code = f"{record['phenomena']}.{record['significance']}"
            ugc = record["ugc"]
            if code not in codes or record["gtype"] != "C" or len(ugc) != 6:  # noqa: PLR2004
                continue
            if ugc[2] != "Z" or ugc[:2] not in CONUS_STATES:
                continue
            key = f"{record['wfo']}.{code}.{int(record['eventid']):04d}.{record['vtec_year']}"
            final_end = _utc(record["utc_expire"])
            area = record["area2d"]
            row = HistoryRow(
                season=season,
                event_key=key,
                ugc=ugc,
                area_km2=float(area) if area else None,
                code=code,
                issued=_utc(record["utc_prodissue"]),
                start=_utc(record["utc_issue"]),
                end=None if code in TROPICAL else _utc(record["utc_init_expire"], compact=True),
                final_end=final_end,
                status=record["status"],
            )
            if code in TROPICAL and record["status"] in ENDED:
                known = tropical_ends.get(key)
                tropical_ends[key] = final_end if known is None else max(known, final_end)
            rows.append((row, record["status"]))
    except (KeyError, ValueError) as error:
        raise HistoryError(f"season {season}: {error}") from error
    return [_close_tropical(item, tropical_ends) for item in rows]


def _close_tropical(item: tuple[HistoryRow, str], ends: Mapping[str, datetime]) -> HistoryRow:
    """A tropical row no product ended ends when its event's last explicitly ended row did."""
    row, status = item
    if row.code not in TROPICAL or status in ENDED:
        return row
    last = ends.get(row.event_key)
    if last is None or last >= row.final_end:
        return row
    return HistoryRow(
        row.season, row.event_key, row.ugc, row.area_km2, row.code, row.issued, row.start,
        row.end, last, row.status,
    )  # fmt: skip


def with_first_ends(rows: Iterable[HistoryRow]) -> list[HistoryRow]:
    """``rows`` with no alert made longer, as this reader had them before Dec 30, 2026. For the
    signed state test alone, whose rows were registered on that reading (docs/predict.md, "No
    alert, right after a storm: the test on other states' files")."""
    return [
        row if row.end is None else replace(row, final_end=min(row.final_end, row.end))
        for row in rows
    ]


def no_school_day(day: date) -> bool:
    """A day that is no school day (a weekend, a holiday, the summer)."""
    return not is_school_day(day)


def days_touched(
    row: HistoryRow, zone: str, days: Callable[[date], bool] = is_school_day
) -> list[date]:
    """The school days ``row`` can count for in ``zone`` (a superset: :func:`school_class`
    decides); with ``days`` another kind of day (:func:`no_school_day`)."""
    tz = ZoneInfo(zone)
    last_moment = row.final_end if row.end is None else max(row.end, row.final_end)
    end_local = last_moment.astimezone(tz)
    day = row.start.astimezone(tz).date()
    found: list[date] = []
    while day <= end_local.date() + _ONE_DAY:
        if days(day):
            found.append(day)
        day += _ONE_DAY
    return found


def row_classes(
    row: HistoryRow, zone: str, window: Window, days: Callable[[date], bool] = is_school_day
) -> list[tuple[date, WeatherClass]]:
    """The days ``row`` counts for in ``zone`` at each day's snapshot, with its class."""
    found: list[tuple[date, WeatherClass]] = []
    for day in days_touched(row, zone, days):
        as_of = window.snapshot(day, zone)
        weather = school_class([row.event(as_of)], day, zone, window, as_of)
        if weather is not WeatherClass.NONE:
            found.append((day, weather))
    return found


def row_left_days(row: HistoryRow, zone: str, window: Window) -> list[date]:
    """The school days a winter alert ``row`` would have counted for in ``zone`` by its first
    product, and no longer did at the day's snapshot: called off, upgraded or ended early by
    then. Such a day's class says nothing of the alert. A day only a later, longer end reached is
    not one of them. Tropical warnings are left out: their first product gives no end."""
    if row.code in TROPICAL:
        return []
    first = Event(row.code, row.issued, row.start, row.end)
    found: list[date] = []
    for day in days_touched(row, zone):
        as_of = window.snapshot(day, zone)
        if counts(first, day, zone, window, as_of) and not counts(
            row.event(as_of), day, zone, window, as_of
        ):
            found.append(day)
    return found


@dataclass(slots=True)
class Reach:
    """Which schools each zone version reaches, season by season."""

    members: Mapping[str, npt.NDArray[np.int64]]
    """Polygon key to the directory indexes of the schools inside it."""
    extra: Mapping[tuple[str, int], npt.NDArray[np.int64]]
    """(polygon key, season) to further directory indexes it reaches that season."""
    key_of: Mapping[tuple[str, float], str]
    """(UGC, area2d) to the version's polygon key."""
    unresolved: int = 0
    """Rows whose version has no polygon (left out and counted)."""

    def schools(self, row: HistoryRow) -> npt.NDArray[np.int64] | None:
        """The directory indexes ``row`` reaches, or ``None`` when its version is unknown."""
        if row.area_km2 is None:
            return None
        key = self.key_of.get((row.ugc, row.area_km2))
        if key is None:
            return None
        inside = self.members.get(key)
        more = self.extra.get((key, row.season))
        parts = [part for part in (inside, more) if part is not None and part.size]
        if not parts:
            return np.zeros(0, dtype=np.int64)
        return np.unique(np.concatenate(parts))


@dataclass(slots=True)
class HistoryClasses:
    """Per school and day, the strongest class at the snapshot (only days above ``none``)."""

    frame: pl.DataFrame
    """Columns ``school`` (directory index), ``day``, ``weather`` (class value)."""
    rows: int
    rows_unresolved: int
    by_code: dict[str, int] = field(default_factory=dict)


def school_day_classes(
    rows: Iterable[HistoryRow],
    reach: Reach,
    zone_of_school: Sequence[str | None],
    window: Window,
    days: Callable[[date], bool] = is_school_day,
) -> HistoryClasses:
    """Every (school, day) whose class is above ``none``, at the day's snapshot.

    ``zone_of_school`` gives each directory index its IANA zone (``None``: left out); ``days``
    the days asked for (:func:`days_touched`).
    """
    zones = np.array([zone or "" for zone in zone_of_school], dtype=object)
    schools_out: list[npt.NDArray[np.int64]] = []
    days_out: list[npt.NDArray[np.int32]] = []
    class_out: list[npt.NDArray[np.int8]] = []
    counted = 0
    unresolved = 0
    by_code: dict[str, int] = defaultdict(int)
    epoch = date(1970, 1, 1)
    for row in rows:
        counted += 1
        reached = reach.schools(row)
        if reached is None:
            unresolved += 1
            continue
        if not reached.size:
            continue
        by_code[row.code] += 1
        row_zones = zones[reached]
        for zone in sorted(set(row_zones.tolist()) - {""}):
            group = reached[row_zones == zone]
            for day, weather in row_classes(row, zone, window, days):
                schools_out.append(group)
                days_out.append(np.full(group.size, (day - epoch).days, dtype=np.int32))
                class_out.append(np.full(group.size, int(weather), dtype=np.int8))
    if schools_out:
        frame = (
            pl.DataFrame(
                {
                    "school": np.concatenate(schools_out),
                    "day": np.concatenate(days_out),
                    "weather": np.concatenate(class_out),
                }
            )
            .group_by("school", "day")
            .agg(pl.col("weather").max())
            .with_columns(pl.col("day").cast(pl.Date))
            .sort("school", "day")
        )
    else:
        frame = pl.DataFrame(schema={"school": pl.Int64, "day": pl.Date, "weather": pl.Int8})
    return HistoryClasses(frame, counted, unresolved, dict(sorted(by_code.items())))


def school_left_days(
    rows: Iterable[HistoryRow],
    reach: Reach,
    zone_of_school: Sequence[str | None],
    window: Window,
) -> pl.DataFrame:
    """Every (school, day) a winter alert left before the day's snapshot (:func:`row_left_days`),
    whatever else was out: ``school`` (directory index) and ``day``, each pair once."""
    zones = np.array([zone or "" for zone in zone_of_school], dtype=object)
    found: set[tuple[int, date]] = set()
    for row in rows:
        reached = reach.schools(row)
        if reached is None or not reached.size:
            continue
        row_zones = zones[reached]
        for zone in sorted(set(row_zones.tolist()) - {""}):
            group = reached[row_zones == zone].tolist()
            found.update((s, day) for day in row_left_days(row, zone, window) for s in group)
    return pl.DataFrame(sorted(found), schema={"school": pl.Int64, "day": pl.Date}, orient="row")


WIND_FLAGS: Final = {"HW.W": "hw", "WI.Y": "wi"}
"""The wind codes the wind record flags per school (SCHOOLS-WIND W1); an Extreme Wind Warning
has no zone rows (it is issued by county) and flags nothing."""


def row_wind_days(row: HistoryRow, zone: str, window: Window) -> list[date]:
    """The school days a wind ``row`` is in effect for in ``zone`` at each day's snapshot: the
    class rule's issue time, span and window (:func:`row_classes`), with no class."""
    found: list[date] = []
    for day in days_touched(row, zone):
        as_of = window.snapshot(day, zone)
        if in_effect(row.event(as_of), day, zone, window, as_of):
            found.append(day)
    return found


@dataclass(slots=True)
class HistoryWinds:
    """Per school and day, the wind codes in effect at the snapshot (SCHOOLS-WIND W1), and
    what could not be placed: a school-day missing from ``frame`` had no wind row *placed*."""

    frame: pl.DataFrame
    """Columns ``school`` (directory index), ``day``, ``hw`` and ``wi`` (booleans)."""
    rows: int
    rows_unresolved: int
    """Wind rows whose zone version has no outline (they reach no school; counted here)."""
    by_code: dict[str, int] = field(default_factory=dict)
    """Wind rows that reached a school, by code."""
    unresolved_by_ugc: dict[str, int] = field(default_factory=dict)
    """The unresolved rows by UGC, so a reader can hold the days they span as unknown."""
    schools_without_zone: int = 0
    """Distinct schools a wind row reached that have no time zone in the class placement (no
    snapshot, so no day is placed for them; counted, not silently dropped)."""


def school_day_winds(
    rows: Iterable[HistoryRow],
    reach: Reach,
    zone_of_school: Sequence[str | None],
    window: Window,
) -> HistoryWinds:
    """Every (school, day) a High Wind Warning or a Wind Advisory is in effect for, at the
    day's snapshot, as :func:`school_day_classes` places and times a class row.

    The frame's columns: ``school``, ``day``, ``hw`` and ``wi`` (booleans). ``by_code``
    counts the rows that reached a school; the rows with no outline and the reached schools
    with no time zone are counted too (:class:`HistoryWinds`).
    """
    zones = np.array([zone or "" for zone in zone_of_school], dtype=object)
    schools_out: list[npt.NDArray[np.int64]] = []
    days_out: list[npt.NDArray[np.int32]] = []
    hw_out: list[npt.NDArray[np.bool_]] = []
    counted = 0
    unresolved = 0
    by_code: dict[str, int] = defaultdict(int)
    unresolved_by_ugc: dict[str, int] = defaultdict(int)
    without_zone: set[int] = set()
    epoch = date(1970, 1, 1)
    for row in rows:
        counted += 1
        flag = WIND_FLAGS.get(row.code)
        if flag is None:
            continue
        reached = reach.schools(row)
        if reached is None:
            unresolved += 1
            unresolved_by_ugc[row.ugc] += 1
            continue
        if not reached.size:
            continue
        by_code[row.code] += 1
        row_zones = zones[reached]
        without_zone.update(reached[row_zones == ""].tolist())
        for zone in sorted(set(row_zones.tolist()) - {""}):
            group = reached[row_zones == zone]
            for day in row_wind_days(row, zone, window):
                schools_out.append(group)
                days_out.append(np.full(group.size, (day - epoch).days, dtype=np.int32))
                hw_out.append(np.full(group.size, flag == "hw", dtype=np.bool_))
    if schools_out:
        hw = np.concatenate(hw_out)
        frame = (
            pl.DataFrame(
                {
                    "school": np.concatenate(schools_out),
                    "day": np.concatenate(days_out),
                    "hw": hw,
                    "wi": ~hw,
                }
            )
            .group_by("school", "day")
            .agg(pl.col("hw").any(), pl.col("wi").any())
            .with_columns(pl.col("day").cast(pl.Date))
            .sort("school", "day")
        )
    else:
        frame = pl.DataFrame(
            schema={"school": pl.Int64, "day": pl.Date, "hw": pl.Boolean, "wi": pl.Boolean}
        )
    return HistoryWinds(
        frame,
        counted,
        unresolved,
        dict(sorted(by_code.items())),
        dict(sorted(unresolved_by_ugc.items())),
        len(without_zone),
    )


def district_day_classes(
    school_classes: pl.DataFrame,
    district_of_school: pl.DataFrame,
    share: float,
) -> pl.DataFrame:
    """Each (district, day)'s class by the covered-share rule, for days above ``none``.

    ``district_of_school`` has ``school`` (directory index) and ``district`` (LEAID) for
    every eligible school; ``school_classes`` is :attr:`HistoryClasses.frame`.
    """
    totals = district_of_school.group_by("district").agg(pl.len().alias("eligible"))
    joined = school_classes.join(district_of_school, on="school", how="inner")
    if joined.is_empty():
        return pl.DataFrame(schema={"district": pl.String, "day": pl.Date, "weather": pl.Int8})
    per = joined.group_by("district", "day", "weather").agg(pl.len().alias("n"))
    found: list[pl.DataFrame] = []
    for weather in sorted(WeatherClass, reverse=True):
        if weather is WeatherClass.NONE:
            break
        at_least = (
            per.filter(pl.col("weather") >= int(weather))
            .group_by("district", "day")
            .agg(pl.col("n").sum())
            .join(totals, on="district")
            .filter(pl.col("n") >= share * pl.col("eligible"))
            .select("district", "day", pl.lit(int(weather), dtype=pl.Int8).alias("weather"))
        )
        found.append(at_least)
    return (
        pl.concat(found)
        .group_by("district", "day")
        .agg(pl.col("weather").max())
        .sort("district", "day")
    )

"""Storm days: the school days NWS winter warnings covered each station's counties.

The archive planner picks the captures of a closings page most likely to hold a
list: those made on, or on the evening before, a school day on which winter
weather warnings covered the station's market. Page size alone is a poor guide
(a page grows with advertising and markup as well as with closings), and a
station whose list file never changes size would otherwise be sampled at random.

The storm days come from the same official record and the same counting as the
closure weights (:mod:`snowlight.weights`): the NWS watches, warnings and
advisories archived by the Iowa Environmental Mesonet, one file per school year,
placed in counties through the NWS zone-county correlation, a day counting for a
county under the 6 AM rule (:mod:`snowlight.weights.count`). Only the winter and
cold codes count here (Winter Storm, Blizzard, Ice Storm and Lake Effect Snow
Warnings, the Winter Weather Advisory, Extreme Cold and Wind Chill Warnings), each
day at the largest weight among the codes that covered it
(:mod:`snowlight.weights.codes`). Flood and tropical codes are left out: a
closings page on a hurricane day is worth reading, but those days are rare in the
markets whose lists are missing, and the planner wants snow days.

A station's score for a day is the mean, over the counties in its county list, of
that day's weight (0 where no winter code covered the county), so 1.0 means a
Winter Storm Warning or stronger over the whole market. A capture is about the
school day of its UTC time plus :data:`DAY_SHIFT` (8 hours): a capture from
about 4 PM local time on is about the next morning, when closings for it are
posted; one made in the morning is about that day.

The wind plan (SCHOOLS-WIND W1b, data only) asks for other mornings: a station's school days
on which half or more of its counties were under a High Wind Warning with no class code, then
those under wind and a class code, each with up to two calm days of the same station, school
year and part of year. It counts each county's codes by the weather class's own training
snapshot and window (:func:`county_codes`), and asks for the capture in the labels' read
window nearest 07:30 (:func:`wind_order`). Its pages enter the labels as every archive run's
do; nothing here counts wind in any class or chance.
"""

from collections import defaultdict
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from enum import StrEnum
from pathlib import Path
from typing import TYPE_CHECKING, Final
from zoneinfo import ZoneInfo

from snowlight.predict.alerts_history import HistoryRow, row_wind_days
from snowlight.predict.calendar import is_school_day, likely_break, season_of
from snowlight.predict.situations import CLASS_BY_CODE, Window
from snowlight.sources.nws.http import HttpCache
from snowlight.sources.nws.http import make_client as make_reference_client
from snowlight.sources.stations.registry import Registry
from snowlight.weights.build import count_weather
from snowlight.weights.cache import WeightsCache
from snowlight.weights.codes import BY_CODE
from snowlight.weights.count import Tally

if TYPE_CHECKING:  # archive imports this module
    from snowlight.sources.stations.archive import Capture

STORM_GROUPS = frozenset({"winter", "cold"})
"""The closure-code groups (see :mod:`snowlight.weights.codes`) that make a storm day."""
DAY_SHIFT = timedelta(hours=8)
"""Added to a capture's UTC time to get the school day its list is about."""


def county_days(tally: Tally) -> dict[str, dict[date, float]]:
    """Return each county's storm days and each day's weight, from a weights tally."""
    found: dict[str, dict[date, float]] = defaultdict(dict)
    for fips, years in tally.counties.items():
        for counts in years.values():
            for code, days in counts.by_code.items():
                closure = BY_CODE.get(code)
                if closure is None or closure.group not in STORM_GROUPS:
                    continue
                for day in days:
                    found[fips][day] = max(found[fips].get(day, 0.0), closure.weight)
    return dict(found)


def load_county_days(cache: HttpCache | None = None) -> dict[str, dict[date, float]]:
    """Count the storm days from the weights build's cached school-year files.

    The files are the weights build's (``pipeline/.cache/weights/``); any that is
    missing is downloaded through the same cache, with its provenance sidecar.
    """
    if cache is None:
        with HttpCache(make_reference_client()) as http:
            return county_days(count_weather(WeightsCache(http)).tally)
    return county_days(count_weather(WeightsCache(cache)).tally)


@dataclass(frozen=True, slots=True)
class StormDays:
    """Each station's storm days: school day to the market's mean warning weight."""

    by_station: Mapping[str, Mapping[date, float]]

    @classmethod
    def build(cls, registry: Registry, counties: Mapping[str, Mapping[date, float]]) -> "StormDays":
        """Score every station with a county list against ``counties``' storm days."""
        by_station: dict[str, dict[date, float]] = {}
        for station in registry.stations.values():
            if station.counties is None:
                continue
            fips = station.counties.fips
            totals: dict[date, float] = defaultdict(float)
            for code in fips:
                for day, weight in counties.get(code, {}).items():
                    totals[day] += weight
            by_station[station.id] = {day: total / len(fips) for day, total in totals.items()}
        return cls(by_station)

    def score(self, station_id: str, moment: datetime) -> float:
        """Return the storm score of the school day a capture made at ``moment`` is about."""
        return self.by_station.get(station_id, {}).get(school_day(moment), 0.0)

    def days(self, station_id: str) -> Iterable[tuple[date, float]]:
        """Return the station's storm days, strongest first."""
        found = self.by_station.get(station_id, {})
        return sorted(found.items(), key=lambda item: (-item[1], item[0]))


def school_day(moment: datetime) -> date:
    """Return the school day a capture made at ``moment`` (UTC) is about."""
    return (moment + DAY_SHIFT).date()


@dataclass(frozen=True, slots=True)
class WarningDay:
    """The strongest NWS code that covered one of a station's counties on a school day."""

    day: date
    weight: float
    """The code's closure weight (:mod:`snowlight.weights.codes`): 1.0 a Winter Storm,
    Blizzard, Ice Storm, Lake Effect Snow or Hurricane Warning, 0.5 an Extreme Cold, Wind
    Chill or Tropical Storm Warning, 0.25 a Winter Weather Advisory."""
    county: str
    """The county (FIPS) it covered: the first, in FIPS order, at that weight."""


def warning_days(
    registry: Registry, counties: Mapping[str, Mapping[date, float]]
) -> dict[str, dict[date, WarningDay]]:
    """Each station's warning days: for every school day, its strongest county's code.

    Unlike :class:`StormDays` (a market's mean, which ranks captures), this is the
    largest weight among the station's own counties, the question being whether the
    weather a notice may have answered covered any of a district's schools that day.
    ``counties`` is a county's days and weights, as :func:`county_days` (or the gate's
    per-group merge) gives them.
    """
    found: dict[str, dict[date, WarningDay]] = {}
    for station in registry.stations.values():
        if station.counties is None:
            continue
        days: dict[date, WarningDay] = {}
        for code in sorted(station.counties.fips):
            for day, weight in counties.get(code, {}).items():
                held = days.get(day)
                if held is None or weight > held.weight:
                    days[day] = WarningDay(day, weight, code)
        if days:
            found[station.id] = days
    return found


# --- the wind-first archive requests (SCHOOLS-WIND W1b; data only) ------------------------------

HIGH_WIND: Final = "HW.W"
"""The High Wind Warning: a station-day's counties half or more under it with no class code is
a wind day."""
WIND_CODES: Final = frozenset({HIGH_WIND, "WI.Y"})
"""The wind codes a calm day has in none of its counties: the High Wind Warning and the Wind
Advisory. A day under the Wind Advisory alone is never asked."""
CLASS_CODES: Final = frozenset(CLASS_BY_CODE)
"""The codes that make a weather class (:data:`snowlight.predict.situations.CLASS_BY_CODE`)."""
HALF: Final = 0.5
"""A share of a station's counties: half or more makes a wind day, under half a calm one."""
READ_FROM: Final = time(6, 30)
READ_UNTIL: Final = time(9, 30)
"""The labels' read window, ``[06:30, 09:30)`` local on the school day (``config/predict.yaml``
``labels.read_from`` and ``read_until``)."""
READ_TARGET: Final = time(7, 30)
"""Of a station-day's captures in the read window, the one nearest this local time is asked."""
CALM_PICKS: Final = 2
"""Calm days picked for each wind day."""
READ_STATES: Final = frozenset({"populated", "empty"})
"""An archive read in one of these states is a read of the station-day (labels read both)."""


class DayGroup(StrEnum):
    """What a station-day's counties had at the training snapshot (:func:`day_group`)."""

    HW_ALONE = "hw_alone"
    """Half or more of the counties under a High Wind Warning with no class code."""
    WIND_CLASS = "wind_class"
    """Half or more under a wind code, and half or more under a class code."""
    CALM = "calm"
    """No wind code in any county, and a class code in under half of them."""
    CLEAR = "clear"
    """Some wind code, under half under wind and under half under a class code."""
    OTHER = "other"
    """A class code in half or more, the wind under half."""


def day_group(codes: Sequence[Collection[str]]) -> DayGroup:
    """The group of a station-day from each county's codes (one entry per county)."""
    if not codes:
        raise ValueError("a station-day needs at least one county")
    count = len(codes)
    alone = sum(1 for found in codes if HIGH_WIND in found and not CLASS_CODES & set(found))
    wind = sum(1 for found in codes if WIND_CODES & set(found))
    classed = sum(1 for found in codes if CLASS_CODES & set(found))
    if alone / count >= HALF:
        return DayGroup.HW_ALONE
    if wind / count >= HALF and classed / count >= HALF:
        return DayGroup.WIND_CLASS
    if wind == 0 and classed / count < HALF:
        return DayGroup.CALM
    if wind / count < HALF and classed / count < HALF:
        return DayGroup.CLEAR
    return DayGroup.OTHER


def part_of_year(day: date) -> str:
    """``fall`` (August to November), ``winter`` (December to February) or ``spring`` (March to
    July): calm days match a wind day within one school year and part of year."""
    if day.month in (8, 9, 10, 11):
        return "fall"
    if day.month in (12, 1, 2):
        return "winter"
    return "spring"


def county_codes(
    rows: Iterable[HistoryRow],
    counties_of: Callable[[HistoryRow], Iterable[str]],
    zone_of_county: Mapping[str, str],
    window: Window,
) -> dict[tuple[str, date], frozenset[str]]:
    """Each (county, school day)'s codes in effect at the class's own training snapshot.

    A row counts for a day as a class row does, without the class check
    (:func:`snowlight.predict.alerts_history.row_wind_days`): issued by 21:00 local on D-1, its
    first span as known then overlapping ``[18:00 D-1, 09:00 D)`` local, in the county's first
    time zone. ``counties_of`` places a zone row in counties (the NWS zone-county correlation
    in effect on the product's UTC date); a county with no time zone is left out.
    """
    found: dict[tuple[str, date], set[str]] = defaultdict(set)
    for row in rows:
        days_by_zone: dict[str, list[date]] = {}
        for fips in counties_of(row):
            zone = zone_of_county.get(fips)
            if zone is None:
                continue
            if zone not in days_by_zone:
                days_by_zone[zone] = row_wind_days(row, zone, window)
            for day in days_by_zone[zone]:
                found[(fips, day)].add(row.code)
    return {key: frozenset(codes) for key, codes in found.items()}


def station_zone(fips: Sequence[str], zone_of_county: Mapping[str, str]) -> str | None:
    """A station's time zone: that of the first county in its list that has one."""
    for code in fips:
        zone = zone_of_county.get(code)
        if zone is not None:
            return zone
    return None


def station_captures(
    registry: Registry, captures: Iterable["Capture"]
) -> dict[str, list["Capture"]]:
    """The status-200 captures whose URL is exactly one of a station's ``archive_urls``, by
    station, each once, in (timestamp, URL) order."""
    by_url: dict[str, list[str]] = defaultdict(list)
    for station in registry.stations.values():
        for url in station.archive_urls:
            if station.id not in by_url[str(url)]:
                by_url[str(url)].append(station.id)
    found: dict[str, dict[tuple[str, str], Capture]] = defaultdict(dict)
    for capture in captures:
        if capture.status != "200":
            continue
        for station_id in by_url.get(capture.original, ()):
            found[station_id].setdefault((capture.timestamp, capture.original), capture)
    return {
        station_id: [held[key] for key in sorted(held)]
        for station_id, held in sorted(found.items())
    }


def morning_captures(
    captures: Mapping[str, Iterable["Capture"]],
    zone_of_station: Mapping[str, str],
    wanted: Callable[[date], bool],
) -> dict[tuple[str, date], "Capture"]:
    """Each station-day's capture in the labels' read window, ``[06:30, 09:30)`` local on D,
    nearest 07:30 (ties to the earlier capture), for the days ``wanted`` keeps."""
    found: dict[tuple[str, date], tuple[timedelta, str, str, Capture]] = {}
    for station_id, held in captures.items():
        zone = zone_of_station.get(station_id)
        if zone is None:
            continue
        tz = ZoneInfo(zone)
        for capture in held:
            local = capture.when.astimezone(tz)
            if not READ_FROM <= local.time() < READ_UNTIL:
                continue
            day = local.date()
            if not wanted(day):
                continue
            target = datetime.combine(day, READ_TARGET, tzinfo=tz)
            key = (abs(local - target), capture.timestamp, capture.original, capture)
            held_key = found.get((station_id, day))
            if held_key is None or key[:3] < held_key[:3]:
                found[(station_id, day)] = key
    return {station_day: item[3] for station_day, item in sorted(found.items())}


def label_window_reads(
    reads: Iterable[tuple[str, datetime, str]], zone_of_station: Mapping[str, str]
) -> frozenset[tuple[str, date]]:
    """The station-days already read in the labels' window: a populated or empty archive read
    (source, fetched at, state) fetched in ``[06:30, 09:30)`` local on the day."""
    found: set[tuple[str, date]] = set()
    for station_id, fetched_at, state in reads:
        zone = zone_of_station.get(station_id)
        if zone is None or state not in READ_STATES:
            continue
        local = fetched_at.astimezone(ZoneInfo(zone))
        if READ_FROM <= local.time() < READ_UNTIL:
            found.add((station_id, local.date()))
    return frozenset(found)


def plan_day(
    first_season: int, last_season: int, excluded: tuple[date, date]
) -> Callable[[date], bool]:
    """The days the wind plan looks at: school days of the labels' seasons, not a likely break
    and not in the pandemic window ``[excluded)`` (``config/predict.yaml`` labels block)."""

    def wanted(day: date) -> bool:
        return (
            first_season <= season_of(day) <= last_season
            and is_school_day(day)
            and not likely_break(day)
            and not excluded[0] <= day < excluded[1]
        )

    return wanted


@dataclass(frozen=True, slots=True)
class WindAsk:
    """One snapshot the wind plan asks for."""

    station: str
    day: date
    capture: "Capture"
    why: str

    def request(self) -> dict[str, str]:
        """The ``snapshots`` entry of ``config/archive-requests.json``."""
        return {
            "timestamp": self.capture.timestamp,
            "url": self.capture.original,
            "station": self.station,
            "why": self.why,
        }


@dataclass(frozen=True, slots=True)
class WindDays:
    """The station-days of the wind plan: each morning's group, the wind days and the calm
    days."""

    groups: Mapping[tuple[str, date], DayGroup]
    already_read: frozenset[tuple[str, date]]

    @property
    def hw_alone(self) -> list[tuple[str, date]]:
        """The HW-alone wind days, by (station, date)."""
        return sorted(key for key, group in self.groups.items() if group is DayGroup.HW_ALONE)

    @property
    def wind_class(self) -> list[tuple[str, date]]:
        """The wind-with-class days, by (station, date)."""
        return sorted(key for key, group in self.groups.items() if group is DayGroup.WIND_CLASS)

    def calm_of(self, station: str, day: date) -> list[date]:
        """Up to :data:`CALM_PICKS` calm days of ``station`` in ``day``'s school year and part
        of year, nearest first, a tie to the earlier date. A calm day already read stays a
        pick (it is not asked again)."""
        pool = [
            other
            for (held, other), group in self.groups.items()
            if held == station
            and group is DayGroup.CALM
            and season_of(other) == season_of(day)
            and part_of_year(other) == part_of_year(day)
        ]
        return sorted(pool, key=lambda other: (abs((other - day).days), other))[:CALM_PICKS]


def wind_days(
    mornings: Collection[tuple[str, date]],
    fips_of: Mapping[str, Sequence[str]],
    codes: Mapping[tuple[str, date], Collection[str]],
    already_read: Collection[tuple[str, date]],
) -> WindDays:
    """Group each station-day that has a morning capture by its counties' codes
    (:func:`day_group`); ``already_read`` holds the station-days read in the labels' window."""
    groups = {
        (station, day): day_group([codes.get((fips, day), ()) for fips in fips_of[station]])
        for station, day in sorted(mornings)
        if fips_of.get(station)
    }
    return WindDays(groups, frozenset(already_read))


def wind_order(days: WindDays, mornings: Mapping[tuple[str, date], "Capture"]) -> list[WindAsk]:
    """The wind plan's asks, in the request order: the HW-alone wind days by (station, date),
    then the wind-with-class days the same way. A wind day's own ask (when it is not already
    read) is followed at once by its calm picks not asked yet; an already-read wind day gives
    only its calm picks, in its place. No station-day is asked twice, and none already read in
    the labels' window."""
    asks: list[WindAsk] = []
    seen: set[tuple[str, date]] = set()
    for station, day in days.hw_alone + days.wind_class:
        picks = [((station, day), f"wind day {day.isoformat()}")]
        picks += [
            ((station, other), f"calm match for {day.isoformat()}")
            for other in days.calm_of(station, day)
        ]
        for key, why in picks:
            if key in seen or key in days.already_read:
                continue
            seen.add(key)
            asks.append(WindAsk(key[0], key[1], mornings[key], why))
    return asks


def kept_requests(
    existing: Sequence[Mapping[str, object]], asks: Sequence[WindAsk]
) -> list[Mapping[str, object]]:
    """The snapshots already in the requests file that are not one of ``asks`` (by timestamp
    and URL), in their order: they follow the wind plan's asks."""
    asked = {(ask.capture.timestamp, ask.capture.original) for ask in asks}
    return [item for item in existing if (item.get("timestamp"), item.get("url")) not in asked]


def reask_requests(
    wanted: Sequence[Mapping[str, object]], waiting: Iterable[tuple[str, str]]
) -> list[Mapping[str, object]]:
    """Of the wind plan's snapshots (its asks, then ``kept``, in order), those that no run has
    made yet: ``waiting`` is :func:`snowlight.sources.stations.archive.unattempted_requests`
    (timestamp, URL). A waiting request that is not one of ``wanted`` is left out."""
    left = set(waiting)
    found: list[Mapping[str, object]] = []
    seen: set[tuple[object, object]] = set()
    for item in wanted:
        key = (item.get("timestamp"), item.get("url"))
        if key in left and key not in seen:
            seen.add(key)
            found.append(item)
    return found


def load_county_codes(  # noqa: PLR0913, PLR0917  # pragma: no cover - the cached IEM files
    seasons: Sequence[int],
    wanted: Collection[str],
    window: Window,
    http: HttpCache,
    weights_root: Path,
    wind_root: Path,
) -> tuple[dict[tuple[str, date], frozenset[str]], dict[str, str]]:
    """The codes of :func:`county_codes` for the ``wanted`` counties over ``seasons``, from the
    weights build's class files and ``predict labels``' wind files (each fetched into its cache
    when missing or provisional), and each county's first time zone."""
    from snowlight.predict.alerts_history import read_season  # noqa: PLC0415
    from snowlight.predict.inputs import WIND_CODES as WIND_FILE_CODES  # noqa: PLC0415
    from snowlight.predict.inputs import load_wind  # noqa: PLC0415
    from snowlight.weights import archive as weights_archive  # noqa: PLC0415
    from snowlight.weights import zones  # noqa: PLC0415

    cache = WeightsCache(http, root=weights_root, siblings=())
    counties = zones.load_counties(cache)
    catalog = zones.ZoneCountyCatalog(zones.load_releases(cache), counties.state_fips)
    zone_of_county = {
        fips: county.time_zones[0]
        for fips, county in counties.counties.items()
        if county.time_zones
    }
    keep = frozenset(wanted)

    def counties_of(row: HistoryRow) -> frozenset[str]:
        return catalog.counties(row.ugc, row.issued.date()) & keep

    rows: list[HistoryRow] = []
    for season in seasons:
        path = weights_archive.load_year(cache, season).file.path
        rows += read_season(path.read_text(encoding="utf-8"), season)
        wind = load_wind(season, http, wind_root).path
        rows += read_season(wind.read_text(encoding="utf-8"), season, codes=WIND_FILE_CODES)
    return county_codes(rows, counties_of, zone_of_county, window), zone_of_county

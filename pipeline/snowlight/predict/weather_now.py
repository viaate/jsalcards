"""The weather beside the school: the temperature outside now, where snow is falling, and the
temperature at 7 AM (docs/live.md, "The weather files"), for the iPhone app.

Two files, the same for every phone (:mod:`snowlight.schemas.weather`):

* ``weather/now.json``: NOAA's 15 minute temperature map (RTMA rapid update, the public bucket
  ``noaa-rtma-pds``) at each school's own grid square. A school's snow bit is set only where the
  radar (MRMS precipitation flag, ``noaa-mrms-pds``) shows snow at the school, one of the
  nearest weather stations reports snow falling, and the map is cold enough there for snow. A bit
  not set never means that no snow falls.
* ``weather/bus-hour.json``: the National Weather Service's hourly forecast temperature at 7 AM
  on the school's own clock, for the days a chance is given for; read at most once an hour.

The reads run in a process of their own beside the forecast pass (:func:`main`), which ends by its
own time limit whatever a host does, so they take nothing from the pass: no wait, no memory, no
share of its interpreter, no crash. The pass's side (:class:`WeatherReads`) starts it, and takes
what is ready when its own file goes up; what is late, broken or odd is left out, and the file
already up stands until it is too old. No method of it raises.
"""

import base64
import csv
import io
import json
import math
import os
import re
import resource
import shutil
import signal
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import zlib
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Final, Literal
from urllib.parse import quote

import numpy as np
import numpy.typing as npt
import yaml  # type: ignore[import-untyped, unused-ignore]
from pydantic import BaseModel, ConfigDict, Field

from snowlight import __version__
from snowlight.output import write_bytes_atomic
from snowlight.predict import nbm, ndfd
from snowlight.predict.ndfd import Element, Floats
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.weather import (
    MAX_BUS_DAYS,
    TEMP_NONE,
    TEMP_OFFSET,
    BusHour,
    BusHourDay,
    WeatherNow,
)

type Bools = npt.NDArray[np.bool_]
type Bytes = npt.NDArray[np.uint8]

CONFIG_PATH: Final = Path(__file__).resolve().parents[2] / "config" / "weather-now.yaml"
NOW: Final = "now.json"
BUS: Final = "bus-hour.json"
SHADOW_ROOT: Final = "v1-shadow"
JOB: Final = "job.json"
PLACES: Final = "places.npz"
NOTE: Final = "note.json"
SAID: Final = "said.txt"
MOST_FILE_BYTES: Final = 1_000_000
"""A weather file is about 180 KB (now) or 320 KB (two bus hours)."""
REST: Final = timedelta(minutes=59)
"""How long the files rest after a commit with them in it was refused."""
BUS_EVERY: Final = timedelta(minutes=59)
"""Bus hours go up at most once an hour (a minute less, so a pass on the hour's grid that starts a
second early does not wait for the next)."""
USER_AGENT: Final = f"snowlight-predict/{__version__} (+https://snowlightmap.com)"

RTMA_ROOT: Final = "https://noaa-rtma-pds.s3.amazonaws.com"
MRMS_ROOT: Final = "https://noaa-mrms-pds.s3.amazonaws.com"
REPORTS_URL: Final = "https://aviationweather.gov/data/cache/metars.cache.csv.gz"
QUARTER: Final = timedelta(minutes=15)
PACKING_SECONDS: Final = 1.0
"""The reads end this long before the time limit, so what came in time is still made a file (a
silent radar costs the snow, never the temperature)."""
FIRST_POSTED: Final = timedelta(minutes=10)
"""No map was up sooner after its time: on Dec 25, 2026 the 96 maps took 11 to 23 minutes, 16 at
the middle one."""
MOST_MESSAGE_BYTES: Final = 16_000_000
MOST_UNPACKED: Final = 32_000_000
LOWEST_F: Final = -80
HIGHEST_F: Final = 135
"""The coldest and hottest of the 48 states' records, with room: past them a value is odd."""
ENOUGH: Final = 0.99
"""A map must give this share of the schools a temperature."""
RADAR_ENOUGH: Final = 0.5
"""The radar must see this share of the schools."""
CHECK_REPORTS: Final = 200
"""The map is held to the stations only with this many to hold it to."""
CHECK_WITHIN: Final = timedelta(minutes=30)
AHEAD: Final = timedelta(minutes=10)
"""A report's time may be this far ahead of the clock."""


class WeatherError(ValueError):
    """A file is missing, late, broken or odd: it is left out."""


type Switch = Literal["off", "shadow", "on"]
"""One file's switch: ``shadow`` puts it up under ``v1-shadow/``, where no app reads it; ``on``
beside the pass's own file."""


class Settings(BaseModel):
    """``config/weather-now.yaml``."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    now: Switch
    bus_hour: Switch
    read_seconds: float = Field(gt=0, le=30)
    temp_max_age_minutes: int = Field(gt=0, le=90)
    radar_max_age_minutes: int = Field(gt=0, le=30)
    report_max_age_minutes: int = Field(gt=0, le=120)
    nearest: int = Field(ge=1, le=10)
    miles: float = Field(gt=0, le=50)
    snow_max_degrees: int = Field(ge=32, le=45)
    map_off_degrees: float = Field(gt=0)


def load_settings(path: Path = CONFIG_PATH) -> Settings:
    """The settings.

    Raises:
        OSError, ValueError, yaml.YAMLError: the file does not read.
    """
    return Settings.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


# --- packing ------------------------------------------------------------------------------------


def packed_temps(degrees: Floats) -> Bytes:
    """One byte a school: whole degrees Fahrenheit + 100, 255 where there is none or it is odd."""
    known = np.isfinite(degrees) & (degrees >= LOWEST_F) & (degrees <= HIGHEST_F)
    whole = np.rint(np.where(known, degrees, 0.0)).astype(np.int64) + TEMP_OFFSET
    return np.where(known, whole, TEMP_NONE).astype(np.uint8)


def packed_bits(flags: Bools) -> bytes:
    """One bit a school, lowest bit first."""
    return np.packbits(flags, bitorder="little").tobytes()


def _text(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


# --- the temperature map ------------------------------------------------------------------------

MAP_GRID: Final[Mapping[str, float]] = {
    **nbm.GRID_KEYS,
    "latitudeOfFirstGridPointInDegrees": 19.228976,
    "longitudeOfFirstGridPointInDegrees": 233.723448,
    "scanningMode": 64,
}
"""The map's grid is the national blend's; its first point is the same one written with more
digits (4 metres apart), and every row runs west to east."""
MAP_LINE: Final = "TMP:2 m above ground:anl:"
_TOLERANCE: Final = 1e-6


def map_times(now: datetime, max_age: timedelta) -> list[datetime]:
    """The quarter hours whose map may be up and is not too old, newest first."""
    first = now - FIRST_POSTED
    at = first.replace(minute=first.minute - first.minute % 15, second=0, microsecond=0)
    found = []
    while now - at <= max_age:
        found.append(at)
        at -= QUARTER
    return found


def map_url(at: datetime) -> str:
    """Where the map of a quarter hour is."""
    return f"{RTMA_ROOT}/rtma2p5_ru.{at:%Y%m%d}/rtma2p5_ru.t{at:%H%M}z.2dvaranl_ndfd.grb2"


def pick(idx: bytes, line: str = MAP_LINE) -> tuple[int, int]:
    """The offset and length of the temperature message a map's ``.idx`` lists.

    Raises:
        WeatherError: it lists none, more than one, or no end of it.
    """
    rows = [row.split(":", 3) for row in idx.decode("ascii", errors="replace").splitlines() if row]
    hits = [k for k, row in enumerate(rows) if row[-1] == line]
    if len(hits) != 1 or hits[0] + 1 >= len(rows):
        raise WeatherError(f"the map's list has {len(hits)} temperature lines with an end")
    try:
        offset, end = int(rows[hits[0]][1]), int(rows[hits[0] + 1][1])
    except (IndexError, ValueError) as error:
        raise WeatherError("the map's list does not read") from error
    if not 0 < end - offset <= MOST_MESSAGE_BYTES:
        raise WeatherError(f"a temperature message of {end - offset} bytes")
    return offset, end - offset


def _checked(codes: Any, handle: Any, grid: Mapping[str, float], parameter: Sequence[int]) -> None:
    get = codes.codes_get
    for key, wanted in grid.items():
        found = float(get(handle, key))
        if abs(found - wanted) > _TOLERANCE * max(1.0, abs(wanted)):
            raise WeatherError(f"{key} is {found}, not {wanted}")
    names = ("discipline", "parameterCategory", "parameterNumber")
    said = [int(get(handle, name)) for name in names]
    if said != list(parameter):
        raise WeatherError(f"parameter {said}, not {list(parameter)}")


def _message(raw: bytes) -> tuple[Any, Any]:
    if raw[:4] != b"GRIB" or raw[-4:] != b"7777":
        raise WeatherError("not one whole GRIB message")
    codes = ndfd._eccodes()
    return codes, codes.codes_new_from_message(raw)


def _valid(codes: Any, handle: Any) -> datetime:
    get = codes.codes_get
    return ndfd._stamp_time(get(handle, "validityDate"), get(handle, "validityTime"))


def decode_map(raw: bytes, at: datetime) -> Floats:
    """The map in degrees Fahrenheit, rows south to north, every row west to east.

    Raises:
        WeatherError: another grid, value, height or time than asked.
    """
    codes, handle = _message(raw)
    try:
        _checked(codes, handle, MAP_GRID, (0, 0, 0))
        kinds = ("typeOfFirstFixedSurface", "level", "productDefinitionTemplateNumber")
        if [codes.codes_get(handle, key, ktype=int) for key in kinds] != [103, 2, 0]:
            raise WeatherError("not the temperature 2 metres above the ground")
        if _valid(codes, handle) != at:
            raise WeatherError(f"a map of {_valid(codes, handle)}, not {at}")
        values = np.array(codes.codes_get_values(handle), dtype=np.float64)
        values[values == float(codes.codes_get(handle, "missingValue"))] = np.nan
    finally:
        codes.codes_release(handle)
    return ndfd.fahrenheit(values.reshape(nbm.NY, nbm.NX))


# --- the radar ----------------------------------------------------------------------------------

RADAR_GRID: Final[Mapping[str, float]] = {
    "gridDefinitionTemplateNumber": 0,
    "Ni": 7000,
    "Nj": 3500,
    "latitudeOfFirstGridPointInDegrees": 54.995,
    "longitudeOfFirstGridPointInDegrees": 230.005,
    "iDirectionIncrementInDegrees": 0.01,
    "jDirectionIncrementInDegrees": 0.01,
    "scanningMode": 0,
}
RADAR_PARAMETER: Final = (209, 6, 0)
"""MRMS's own table: the surface precipitation type (``PrecipFlag``)."""
RADAR_SNOW: Final = 3
RADAR_PREFIX: Final = "CONUS/PrecipFlag_00.00"
_RADAR_KEY: Final = re.compile(
    r"<Key>(CONUS/PrecipFlag_00\.00/\d{8}/MRMS_PrecipFlag_00\.00_(\d{8}-\d{6})\.grib2\.gz)</Key>"
)


def radar_listings(now: datetime, max_age: timedelta) -> list[str]:
    """The listings that hold every picture not too old (two around midnight UTC)."""
    since = now - max_age
    urls = []
    for day in sorted({since.date(), now.date()}):
        prefix = f"{RADAR_PREFIX}/{day:%Y%m%d}/"
        url = f"{MRMS_ROOT}/?list-type=2&prefix={quote(prefix, safe='')}"
        if day == since.date():
            after = f"{prefix}MRMS_PrecipFlag_00.00_{since:%Y%m%d-%H%M%S}"
            url += f"&start-after={quote(after, safe='')}"
        urls.append(url)
    return urls


def newest_radar(pages: Sequence[bytes], now: datetime, max_age: timedelta) -> tuple[datetime, str]:
    """The newest picture's time and address.

    Raises:
        WeatherError: none is new enough.
    """
    found = [
        (datetime.strptime(stamp, "%Y%m%d-%H%M%S").replace(tzinfo=UTC), key)
        for page in pages
        for key, stamp in _RADAR_KEY.findall(page.decode("utf-8", errors="replace"))
    ]
    fresh = [item for item in found if now - max_age <= item[0] <= now + AHEAD]
    if not fresh:
        raise WeatherError("no radar picture is new enough")
    at, key = max(fresh)
    return at, f"{MRMS_ROOT}/{key}"


def unpacked(data: bytes, most: int = MOST_UNPACKED) -> bytes:
    """A gzip file's bytes, never more than ``most``.

    Raises:
        WeatherError: it is cut short, broken or too long.
    """
    reader = zlib.decompressobj(wbits=31)
    try:
        found = reader.decompress(data, most)
    except zlib.error as error:
        raise WeatherError("a gzip file does not read") from error
    if not reader.eof:
        raise WeatherError("a gzip file is cut short or too long")
    return found


def radar_values(raw: bytes, at: datetime, lat: Floats, lon: Floats) -> npt.NDArray[np.int64]:
    """The radar's precipitation type at each point (3 is snow, below 0 is not seen).

    Raises:
        WeatherError: another grid, value or time than asked.
    """
    codes, handle = _message(raw)
    try:
        _checked(codes, handle, RADAR_GRID, RADAR_PARAMETER)
        if _valid(codes, handle) != at.replace(second=0):
            raise WeatherError(f"a radar picture of {_valid(codes, handle)}, not {at}")
        values = codes.codes_get_values(handle)
    finally:
        codes.codes_release(handle)
    rows, columns = int(RADAR_GRID["Nj"]), int(RADAR_GRID["Ni"])
    north = RADAR_GRID["latitudeOfFirstGridPointInDegrees"]
    west = RADAR_GRID["longitudeOfFirstGridPointInDegrees"]
    row = np.rint((north - lat) * 100).astype(np.int64)
    column = np.rint((np.mod(lon, 360.0) - west) * 100).astype(np.int64)
    inside = (row >= 0) & (row < rows) & (column >= 0) & (column < columns)
    at_points = values[np.where(inside, row * columns + column, 0)]
    return np.where(inside, np.rint(at_points), -3).astype(np.int64)


# --- the stations -------------------------------------------------------------------------------

EARTH_MILES: Final = 3958.7613
_SNOW: Final = re.compile(r"(?:\+|-)?(?:SH|TS)?(?:SN|SG)(?:[A-Z]{2})*")
"""A weather group whose first kind is falling snow (``SN``, or ``SG``, snow grains), light or
heavy, in showers or with thunder, with or without another kind after it. Not snow in the wind
(``BLSN``, ``DRSN``), near the airport only (``VCSH``), over (``RESN``), or behind rain or ice
(``RASN``)."""
_WET: Final = re.compile(r"(?:\+|-)?(?:SH|TS|FZ)?(?:DZ|RA|PL|UP)(?:[A-Z]{2})*")
"""A weather group whose first kind is falling rain, drizzle or ice, or not known (``UP``)."""


def reports_snow(groups: str) -> bool:
    """Whether a report's weather groups say that snow is falling at the station, with no rain or
    ice named before it (the feed gives ``-RASN`` as ``-RA -SN``, in the report's own order)."""
    for group in groups.split():
        if _SNOW.fullmatch(group):
            return True
        if _WET.fullmatch(group):
            return False
    return False


@dataclass(frozen=True, slots=True)
class Reports:
    """The newest report of each weather station."""

    lat: Floats
    lon: Floats
    at: npt.NDArray[np.float64]
    """Seconds since 1970."""
    degrees: Floats
    """Fahrenheit, NaN where not said."""
    snow: Bools


def read_reports(data: bytes, now: datetime, max_age: timedelta) -> Reports:
    """The stations' newest reports that are not too old.

    Raises:
        WeatherError: the file does not read, or none is new enough.
    """
    rows = csv.reader(io.StringIO(data.decode("utf-8", errors="replace")))
    names = ("station_id", "observation_time", "latitude", "longitude", "temp_c", "wx_string")
    where: list[int] = []
    newest: dict[str, tuple[float, float, float, float, bool]] = {}
    for row in rows:
        if not where:
            if all(name in row for name in names):
                where = [row.index(name) for name in names]
            continue
        if len(row) <= max(where):
            continue
        name, when, lat, lon, celsius, groups = (row[k] for k in where)
        try:
            at = datetime.fromisoformat(when)
            place = float(lat), float(lon)
            degrees = float(celsius) * 1.8 + 32.0 if celsius else math.nan
        except ValueError:
            continue
        if at.tzinfo is None or not -AHEAD <= now - at <= max_age:
            continue
        if not (abs(place[0]) <= 90 and abs(place[1]) <= 180):  # noqa: PLR2004 - degrees
            continue
        seconds = at.timestamp()
        if name not in newest or newest[name][0] < seconds:
            newest[name] = (seconds, *place, degrees, reports_snow(groups))
    if not newest:
        raise WeatherError("no station's report is new enough")
    at_, lat_, lon_, degrees_, snow_ = zip(*newest.values(), strict=True)
    return Reports(
        np.array(lat_), np.array(lon_), np.array(at_), np.array(degrees_), np.array(snow_)
    )


def _points(lat: Floats, lon: Floats) -> Floats:
    phi, lam = np.radians(lat), np.radians(lon)
    return np.column_stack((np.cos(phi) * np.cos(lam), np.cos(phi) * np.sin(lam), np.sin(phi)))


def snow_near(lat: Floats, lon: Floats, reports: Reports, nearest: int, miles: float) -> Bools:
    """Whether one of each point's ``nearest`` stations, at most ``miles`` away, reports snow."""
    from scipy.spatial import cKDTree  # type: ignore[import-untyped]  # noqa: PLC0415

    if not len(lat) or not reports.snow.any():
        return np.zeros(len(lat), dtype=np.bool_)
    tree = cKDTree(_points(reports.lat, reports.lon))
    chord = 2.0 * math.sin(miles / EARTH_MILES / 2.0)
    far, which = tree.query(_points(lat, lon), k=list(range(1, nearest + 1)))
    said = np.append(reports.snow, False)[np.minimum(which, len(reports.snow))]
    found: Bools = (said & (far <= chord)).any(axis=1)
    return found


def map_off(degrees: Floats, at: datetime, reports: Reports) -> float | None:
    """How far the map is off the stations at the middle one (degrees), or None with too few
    stations to say."""
    where = nbm.cells(reports.lat, reports.lon)
    close = np.abs(reports.at - at.timestamp()) <= CHECK_WITHIN.total_seconds()
    off = np.abs(ndfd.sample(degrees, where) - reports.degrees)[close]
    off = off[np.isfinite(off)]
    return float(np.median(off)) if len(off) >= CHECK_REPORTS else None


# --- the bus hour -------------------------------------------------------------------------------


def newest_forecast(listed: Sequence[ndfd.Listed], now: datetime) -> ndfd.Listed:
    """The newest temperature forecast that is up.

    Raises:
        WeatherError: none is new enough.
    """
    fresh = [
        item
        for item in listed
        if item.element is Element.TEMP
        and now - ndfd.MAX_AGE <= item.stamp <= now
        and (item.last_modified is None or item.last_modified <= now)
    ]
    if not fresh:
        raise WeatherError("no hourly forecast is new enough")
    return max(fresh, key=lambda item: item.stamp)


def bus_times(days: Sequence[date], zones: Sequence[str], now: datetime) -> dict[date, Any]:
    """For each day, 7 AM on each zone's clock where it is still to come (UTC, by zone)."""
    found = {}
    for day in days:
        times = {zone: ndfd.bus_time(day, zone) for zone in zones}
        ahead = {zone: at for zone, at in times.items() if at > now}
        if ahead:
            found[day] = ahead
    return found


def one_read_a_head(read: ndfd.Ranged) -> ndfd.Ranged:
    """``read``, asked once for each message's head. :func:`ndfd.walk` asks for a head's bytes at
    the frame before the message, then again at the message, 40 bytes on; this reads twice as many
    the first time and answers the second from them, so a walk of 40 heads makes 40 requests."""
    at, held = 0, b""

    def once(offset: int, size: int) -> bytes:
        nonlocal at, held
        if size != ndfd.HEAD_BYTES:
            return read(offset, size)
        if not at <= offset <= offset + size <= at + len(held):
            at, held = offset, read(offset, 2 * size)
        return held[offset - at : offset - at + size]

    return once


def bus_temps(
    read: ndfd.Ranged,
    wanted: Mapping[date, Mapping[str, datetime]],
    places: "Places",
    check: Callable[[], None],
) -> dict[date, Floats]:
    """Each day's forecast temperature at 7 AM at each school (Fahrenheit; NaN where 7 AM is
    past, the forecast has no such hour, or the school's clock is not known). A day no school has
    one for is left out.

    Raises:
        ndfd.NdfdError: the file does not read.
    """
    hours = {at for times in wanted.values() for at in times.values()}
    where = ndfd.cells(places.lat, places.lon)
    found = {day: np.full(len(places.lat), np.nan) for day in wanted}
    for head in ndfd.walk(read, stop=lambda head: head.end >= max(hours)):
        check()
        if head.parameter != Element.TEMP.parameter or head.end not in hours:
            continue
        grid = ndfd.decode(ndfd.message(read, head), head)
        degrees = ndfd.fahrenheit(ndfd.sample(grid.values, where))
        for day, times in wanted.items():
            for zone, at in times.items():
                if at == head.end:
                    mine = places.zone == places.zones.index(zone)
                    found[day][mine] = degrees[mine]
    return {day: values for day, values in found.items() if np.isfinite(values).any()}


# --- the process beside the pass ----------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Places:
    """The schools, in the directory's order: where each is, and its clock."""

    lat: Floats
    lon: Floats
    zone: npt.NDArray[np.int64]
    """Each school's place in ``zones``; -1: not known."""
    zones: tuple[str, ...]

    @classmethod
    def of(cls, lat: Floats, lon: Floats, zone: Sequence[str | None]) -> "Places":
        """The places, from each school's zone by name."""
        zones = tuple(sorted({name for name in zone if name is not None}))
        number = {name: k for k, name in enumerate(zones)}
        which = np.array([-1 if name is None else number[name] for name in zone], dtype=np.int64)
        return cls(lat, lon, which, zones)

    def save(self, path: Path) -> None:
        """Keep them for the process that reads the weather."""
        names = np.array(self.zones, dtype=np.str_)
        with path.open("wb") as file:
            np.savez(file, lat=self.lat, lon=self.lon, zone=self.zone, zones=names)

    @classmethod
    def load(cls, path: Path) -> "Places":
        """What :meth:`save` kept."""
        with np.load(path, allow_pickle=False) as held:
            zones = tuple(str(name) for name in held["zones"])
            return cls(held["lat"], held["lon"], held["zone"], zones)


class Job(BaseModel):
    """What one pass asks of the process."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    settings: Settings
    directory: DirectoryStamp
    now: datetime
    days: tuple[date, ...]
    """The days a chance is given for, when the bus hours are on and due; else none."""
    until: float
    """When it must all be over (``time.monotonic``, which every process shares)."""


@dataclass(slots=True)
class Reading:
    """One pass's reads, on the process's own threads."""

    job: Job
    places: Places
    http: nbm.NbmHttp
    out: Path
    said: dict[str, str] = field(default_factory=dict)
    """What each part came to, for the pass's log."""

    def run(self) -> None:
        """Read the files asked for side by side; each is written once it is whole."""
        parts = []
        if self.job.settings.now != "off":
            parts.append(threading.Thread(target=self._part, args=("now", self.now), daemon=True))
        if self.job.days:
            parts.append(threading.Thread(target=self._part, args=("bus", self.bus), daemon=True))
        self._join(parts, self.job.until)

    def _join(self, parts: Sequence[threading.Thread], until: float) -> None:
        for part in parts:
            part.start()
        for part in parts:
            part.join(max(0.0, until - time.monotonic()))

    def _part(self, name: str, read: Callable[[], str]) -> None:
        try:
            self.said[name] = read()
        except Exception as error:  # this part alone is left out
            self.said[name] = f"left out ({type(error).__name__}: {str(error)[:200]})"

    def now(self) -> str:
        """Make ``now.json``."""
        held: dict[str, Any] = {}

        def keep(name: str, read: Callable[[], Any]) -> Callable[[], str]:
            def part() -> str:
                held[name] = read()
                return "read"

            return part

        self._join(
            [
                threading.Thread(target=self._part, args=(name, keep(name, read)), daemon=True)
                for name, read in (
                    ("map", self.read_map),
                    ("radar", self.read_radar),
                    ("reports", self.read_reports),
                )
            ],
            self.job.until - PACKING_SECONDS,
        )
        if "map" not in held:
            raise WeatherError("no temperature map")
        at, degrees = held["map"]
        settings, reports = self.job.settings, held.get("reports")
        off = None if reports is None else map_off(degrees, at, reports)
        if off is not None and off > settings.map_off_degrees:
            raise WeatherError(f"the map is {off:.1f} degrees off the stations")
        temps = packed_temps(ndfd.sample(degrees, nbm.cells(self.places.lat, self.places.lon)))
        given = int((temps != TEMP_NONE).sum())
        if given < ENOUGH * len(temps):
            raise WeatherError(f"the map gives {given} of {len(temps)} schools a temperature")
        snow_at: datetime | None = None
        snow = np.zeros(0, dtype=np.bool_)
        if reports is not None and "radar" in held:
            snow_at, seen = held["radar"]
            cold = temps <= settings.snow_max_degrees + TEMP_OFFSET
            snow = (seen == RADAR_SNOW) & cold
            some = np.flatnonzero(snow)
            snow[some] = snow_near(
                self.places.lat[some],
                self.places.lon[some],
                reports,
                settings.nearest,
                settings.miles,
            )
        document = WeatherNow(
            schema_version=1,
            generated_at=self.job.now.replace(microsecond=0),
            directory=self.job.directory,
            at=at,
            temp=_text(temps.tobytes()),
            snow_at=snow_at,
            snow=_text(packed_bits(snow)),
        )
        write_bytes_atomic(self.out / NOW, document.to_json_bytes())
        middle = "not checked" if off is None else f"{off:.1f} off the stations"
        seen_said = "snow not read" if snow_at is None else f"snow at {int(snow.sum())} schools"
        return f"{given} temperatures of {at:%H:%MZ} ({middle}), {seen_said}"

    def read_map(self) -> tuple[datetime, Floats]:
        """The newest temperature map and its time."""
        for at in map_times(
            self.job.now, timedelta(minutes=self.job.settings.temp_max_age_minutes)
        ):
            url = map_url(at)
            try:
                offset, size = pick(self.http.get(f"{url}.idx"))
                raw = self.http.ranged(url)(offset, size)
            except ndfd.NotFoundError:
                continue  # not up yet: the one before it
            self.http.budget.check()
            return at, decode_map(raw, at)
        raise WeatherError("no temperature map is new enough")

    def read_radar(self) -> tuple[datetime, npt.NDArray[np.int64]]:
        """The newest radar picture's time, and its precipitation type at each school."""
        max_age = timedelta(minutes=self.job.settings.radar_max_age_minutes)
        pages = [self.http.get(url) for url in radar_listings(self.job.now, max_age)]
        at, url = newest_radar(pages, self.job.now, max_age)
        raw = unpacked(self.http.get(url))
        self.http.budget.check()
        found = radar_values(raw, at, self.places.lat, self.places.lon)
        sees = float((found >= 0).mean())
        if sees < RADAR_ENOUGH:
            raise WeatherError(f"the radar sees {sees:.0%} of the schools")
        return at, found

    def read_reports(self) -> Reports:
        """The stations' newest reports."""
        max_age = timedelta(minutes=self.job.settings.report_max_age_minutes)
        return read_reports(unpacked(self.http.get(REPORTS_URL)), self.job.now, max_age)

    def bus(self) -> str:
        """Make ``bus-hour.json``."""
        now = self.job.now
        wanted = bus_times(self.job.days, self.places.zones, now)
        if not wanted:
            return "every 7 AM is past"
        listed: list[ndfd.Listed] = []
        for day in sorted({(now - ndfd.MAX_AGE).date(), now.date()}):
            page = self.http.get(ndfd.aws_listing_url(Element.TEMP, day))
            listed += ndfd.parse_aws_listing(page)[0]
        forecast = newest_forecast(listed, now)
        found = bus_temps(
            one_read_a_head(self.http.ranged(forecast.url)),
            wanted,
            self.places,
            self.http.budget.check,
        )
        if not found:
            raise WeatherError("the forecast has no 7 AM for any school")
        temps = {day: packed_temps(values) for day, values in found.items()}
        document = BusHour(
            schema_version=1,
            generated_at=now.replace(microsecond=0),
            directory=self.job.directory,
            run_at=forecast.stamp,
            days=tuple(
                BusHourDay(day=day, temp=_text(temps[day].tobytes())) for day in sorted(temps)
            ),
        )
        write_bytes_atomic(self.out / BUS, document.to_json_bytes())
        counts = ", ".join(f"{int((temps[d] != TEMP_NONE).sum())} on {d}" for d in sorted(temps))
        return f"7 AM of the {forecast.stamp:%H:%MZ} forecast: {counts}"


def _verify() -> ssl.SSLContext | bool:  # pragma: no cover - the machine's certificates
    bundle = os.environ.get("SSL_CERT_FILE")
    return ssl.create_default_context(cafile=bundle) if bundle else True


def _most_memory() -> int | None:
    """The most memory this process held, in MB (``ru_maxrss`` would say the pass's, which a
    process started from it takes over)."""
    try:
        found = re.search(r"VmHWM:\s+(\d+) kB", Path("/proc/self/status").read_text())
    except OSError:  # pragma: no cover - not Linux
        return None
    return None if found is None else int(found[1]) // 1024


def read(folder: Path, places: Path, client: Any = None) -> None:
    """Do the job in ``folder``: write the files that are ready there, and a note of what each
    came to, the seconds of work and the most memory."""
    job = Job.model_validate_json((folder / JOB).read_bytes())
    budget = nbm.Budget(
        seconds=job.settings.read_seconds - PACKING_SECONDS, until=job.until - PACKING_SECONDS
    )
    made = client or nbm.bounded_client(
        budget,
        headers={"User-Agent": USER_AGENT},
        verify=_verify(),
        proxy=nbm.env_proxy(RTMA_ROOT),
    )
    reading = Reading(job, Places.load(places), nbm.NbmHttp(made, budget), folder)
    reading.run()
    used = resource.getrusage(resource.RUSAGE_SELF)
    note = {
        "said": dict(reading.said),
        "seconds": round(job.settings.read_seconds - (job.until - time.monotonic()), 1),
        "cpu": round(used.ru_utime + used.ru_stime, 1),
        "mb": _most_memory(),
    }
    write_bytes_atomic(folder / NOTE, json.dumps(note).encode())


COMMAND: Final = (
    sys.executable,
    "-c",
    "import os, sys; os.nice(10); "  # before the imports: the pass's own work goes first
    "from snowlight.predict.weather_now import main; main(sys.argv[1:])",
)


def main(argv: Sequence[str]) -> int:
    """The process (:data:`COMMAND` with FOLDER and PLACES). It ends by its time whatever happens:
    the alarm's own action, a second after every read must be over, is to end it, also inside a
    decoder."""
    folder, places = Path(argv[0]), Path(argv[1])
    until = json.loads((folder / JOB).read_bytes())["until"]
    signal.signal(signal.SIGALRM, signal.SIG_DFL)
    signal.setitimer(signal.ITIMER_REAL, max(0.1, until - time.monotonic() + 1.0))
    read(folder, places)
    sys.stdout.flush()
    os._exit(0)  # a read still waiting on a host holds nothing back


# --- the pass's side ----------------------------------------------------------------------------

_KEPT_NAMES: Final = re.compile(
    r"PATH|HOME|TMPDIR|LANG|LC_\w+|TZ|LD_LIBRARY_PATH|PYTHON\w*|VIRTUAL_ENV|SSL_CERT_\w+"
    r"|(?:https?|all|no)_proxy",
    re.IGNORECASE,
)


def plain_environment(env: Mapping[str, str]) -> dict[str, str]:
    """The environment without the run's secrets: only what Python and a proxy need."""
    return {name: value for name, value in env.items() if _KEPT_NAMES.fullmatch(name)}


Say = Callable[[str], None]


class WeatherReads:
    """The pass's side: start the process, take what is ready, never wait, never raise."""

    def __init__(
        self,
        settings: Settings,
        say: Say,
        warn: Say,
        command: Sequence[str] = COMMAND,
    ) -> None:
        self.settings = settings
        self._say = say
        self._warn = warn
        self._command = tuple(command)
        self._home: Path | None = None
        self._places: tuple[str, Path] | None = None
        self._process: subprocess.Popen[bytes] | None = None
        self._folder: Path | None = None
        self._passes = 0
        self._bus_sent: datetime | None = None
        self._refused: datetime | None = None

    def start(
        self,
        content: str,
        places: Callable[[], Places],
        directory: DirectoryStamp,
        days: Sequence[date],
        now: datetime,
    ) -> None:
        """Start this pass's reads. ``places`` is asked once per directory (``content``);
        ``days`` are the days a chance is given for."""
        try:
            self._stop()
            if self._refused is not None and now - self._refused < REST:
                return
            self._start(content, places, directory, days, now)
        except Exception as error:  # the weather only: never the pass
            self._warn(f"predict: weather: not started ({type(error).__name__})")

    def _start(
        self,
        content: str,
        places: Callable[[], Places],
        directory: DirectoryStamp,
        days: Sequence[date],
        now: datetime,
    ) -> None:
        due = self.settings.bus_hour != "off" and (
            self._bus_sent is None or now - self._bus_sent >= BUS_EVERY
        )
        if self.settings.now == "off" and not (due and days):
            return
        if self._home is None:
            self._home = Path(tempfile.mkdtemp(prefix="snowlight-weather-"))
        if self._places is None or self._places[0] != content:
            path = self._home / PLACES
            places().save(path)
            self._places = (content, path)
        self._passes += 1
        folder = self._home / f"pass-{self._passes}"
        folder.mkdir()
        self._folder = folder
        job = Job(
            settings=self.settings,
            directory=directory,
            now=now,
            days=tuple(days)[:MAX_BUS_DAYS] if due else (),
            until=time.monotonic() + self.settings.read_seconds,
        )
        (folder / JOB).write_text(job.model_dump_json(), encoding="utf-8")
        with (folder / SAID).open("wb") as said:
            self._process = subprocess.Popen(  # noqa: S603 - this module itself
                [*self._command, str(folder), str(self._places[1])],
                stdin=subprocess.DEVNULL,
                stdout=said,
                stderr=said,
                env=plain_environment(os.environ),
            )

    def ready(self, key: str, directory: DirectoryStamp) -> dict[str, bytes]:
        """The files that are ready, by where they go beside the pass's file ``key``."""
        found: dict[str, bytes] = {}
        try:
            folder = self._folder
            if folder is None:
                return {}
            for name, model, switch in (
                (NOW, WeatherNow, self.settings.now),
                (BUS, BusHour, self.settings.bus_hour),
            ):
                body = self._file(folder / name, model, directory) if switch != "off" else None
                if body is not None:
                    root = SHADOW_ROOT if switch == "shadow" else key.split("/", 1)[0]
                    found[f"{root}/weather/{name}"] = body
            self._say(f"predict: weather: {self._note(folder)}")
            self._stop()
        except Exception as error:  # as above
            self._warn(f"predict: weather: left out ({type(error).__name__})")
            return {}
        return found

    def _file(
        self, path: Path, model: type[WeatherNow] | type[BusHour], directory: DirectoryStamp
    ) -> bytes | None:
        """One ready file's bytes, read again as strictly as the app does."""
        if not path.exists():
            return None
        try:
            if path.stat().st_size > MOST_FILE_BYTES:
                raise WeatherError("too long")
            body = path.read_bytes()
            if model.model_validate_json(body).directory != directory:
                raise WeatherError("made for another directory")
        except Exception as error:  # this file only
            self._warn(f"predict: weather: {path.name} left out ({type(error).__name__})")
            return None
        return body

    def _note(self, folder: Path) -> str:
        path = folder / NOTE
        if path.exists():
            note = json.loads(path.read_bytes())
            said = "; ".join(f"{name}: {text}" for name, text in sorted(note["said"].items()))
            return f"{said} ({note['seconds']} s, {note['cpu']} s of work, {note['mb']} MB)"
        last = (folder / SAID).read_text(encoding="utf-8", errors="replace").strip()[-200:]
        return f"not over in time {last}".strip()

    def sent(self, files: Mapping[str, bytes], now: datetime, *, taken: bool) -> None:
        """After an upload: when the bus hours last went up. Files the host did not take
        (``taken``) rest for a while: were it they that made the commit too large, each pass would
        go up without its parts."""
        if files and not taken:
            self._refused = now
            self._warn("predict: weather: not taken by the host, left out for an hour")
        elif any(key.endswith(f"/weather/{BUS}") for key in files):
            self._bus_sent = now

    def _stop(self) -> None:
        """End the last process, and forget its files."""
        if self._process is not None:
            if self._process.poll() is None:
                self._process.kill()
            self._process.wait(timeout=1.0)
            self._process = None
        if self._folder is not None:
            shutil.rmtree(self._folder, ignore_errors=True)
            self._folder = None

    def close(self) -> None:
        """End the process and remove every file of it."""
        try:
            self._stop()
        except Exception as error:  # as above
            self._warn(f"predict: weather: not closed ({type(error).__name__})")
        if self._home is not None:
            shutil.rmtree(self._home, ignore_errors=True)
            self._home = self._places = None


def make(say: Say, warn: Say, path: Path = CONFIG_PATH) -> WeatherReads | None:
    """The run's weather reads; ``None`` with both switches off, or a config that does not read (one
    warning)."""
    try:
        settings = load_settings(path)
    except Exception as error:  # never the run
        warn(f"predict: weather: off ({path.name}: {type(error).__name__})")
        return None
    if settings.now == settings.bus_hour == "off":
        return None
    return WeatherReads(settings, say, warn)

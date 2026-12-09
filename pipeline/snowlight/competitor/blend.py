"""The window's hourly forecast at every ZIP code, from NOAA's National Blend of Models.

The blend's CONUS core files on AWS (``noaa-nbm-grib2-pds``: public, no key, no cost) hold,
for every hourly cycle and every hour from f001 to f036, the fields the mapping needs
(:data:`FIELDS`): the 1-hour chance of precipitation (0.01 in or more), the chance that the
precipitation is snow, freezing rain or sleet, the 1-hour snow and ice amounts, the 1-hour
precipitation (the ice amount's stand-in in older cycles that carry no 1-hour ice) and the
temperature. Each is read by range: one ``.idx`` and one message (0.5 to 2 MB) per field and
hour, at every point at once, so 33,000 ZIP codes cost what one does.

**Which cycle.** A forecast issued at ``at`` reads the newest cycle at least
:data:`POSTED_AFTER` old (the blend posts a cycle over about 1.5 hours) for every hour after
that cycle, and the hours of the window before it from the cycles 12 and 24 hours older, as a
grid the Weather Service shows keeps the hours already gone from its earlier forecasts.
"""

import math
from collections.abc import Callable, Iterable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from enum import StrEnum
from typing import Any, Final
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt

from snowlight.competitor import mapping
from snowlight.predict import nbm, ndfd

type Floats = npt.NDArray[np.float64]

BUCKET: Final = nbm.BUCKET_ROOT
POSTED_AFTER: Final = timedelta(hours=2)
CYCLE_STEP: Final = timedelta(hours=12)
HOUR: Final = timedelta(hours=1)
LAST_HOUR: Final = nbm.LAST_HOUR
BUS_HOUR: Final = time(7, 0)
INCHES_PER_METRE: Final = ndfd.INCHES_PER_METRE
INCHES_PER_MM: Final = 1 / 25.4


class Field(StrEnum):
    """The blend fields the mapping reads."""

    POP = "pop"
    SNOW_TYPE = "snow_type"
    FREEZING_TYPE = "freezing_type"
    SLEET_TYPE = "sleet_type"
    SNOW = "snow"
    ICE = "ice"
    PRECIP = "precip"
    TEMP = "temp"


FIELDS: Final[tuple[Field, ...]] = tuple(Field)
HOURLY_FIELDS: Final[tuple[Field, ...]] = tuple(f for f in Field if f is not Field.TEMP)


def idx_line(field: Field, hour: int) -> str:
    """The ``.idx`` text of ``field`` at forecast hour ``hour``, after the reference time (a
    line may carry more after it, as ``:prob fcst 255/255`` in newer cycles)."""
    span = f"{hour - 1}-{hour} hour acc fcst:"
    lines = {
        Field.POP: f"APCP:surface:{span}prob >0.254",
        Field.SNOW_TYPE: f"PTYPE:surface:{hour} hour fcst:prob >=5 <7",
        Field.FREEZING_TYPE: f"PTYPE:surface:{hour} hour fcst:prob >=3 <4",
        Field.SLEET_TYPE: f"PTYPE:surface:{hour} hour fcst:prob >=8 <9",
        Field.SNOW: f"ASNOW:surface:{span}",
        Field.ICE: f"FICEAC:surface:{span}",
        Field.PRECIP: f"APCP:surface:{span}",
        Field.TEMP: f"TMP:2 m above ground:{hour} hour fcst:",
    }
    return lines[field]


_PREFIXED: Final = frozenset({Field.POP, Field.SNOW_TYPE, Field.FREEZING_TYPE, Field.SLEET_TYPE})
"""The probability lines, which newer cycles end with a ``:prob fcst ...`` part."""


class BlendError(ValueError):
    """A blend file or message that does not read as this module needs."""


class MissingFileError(BlendError):
    """A cycle's file the bucket does not hold (the archive misses a few early cycles)."""


def locate(
    idx: bytes, field: Field, hour: int, size: int | None = None
) -> tuple[int, int | None] | None:
    """The offset and length of ``field``'s message at ``hour`` in an ``.idx``, or ``None``
    when the file holds none (an older cycle without 1-hour ice). The last message's length is
    ``None`` unless the file's ``size`` is given: it runs to the file's end.

    Raises:
        BlendError: more than one line matches, or an offset does not read.
    """
    want = idx_line(field, hour)
    rows = [line.split(":", 3) for line in idx.decode("ascii", errors="replace").splitlines()]
    rows = [row for row in rows if len(row) == 4]  # noqa: PLR2004 - number, offset, date, text
    hits: list[int] = []
    for k, row in enumerate(rows):
        text = row[3]
        if text == want or (field in _PREFIXED and text.startswith(want + ":prob fcst")):
            hits.append(k)
    if not hits:
        return None
    if len(hits) > 1:
        raise BlendError(f"f{hour:03d}.idx holds {len(hits)} lines of {want!r}")
    k = hits[0]
    try:
        offset = int(rows[k][1])
        end = int(rows[k + 1][1]) if k + 1 < len(rows) else size
    except ValueError as error:
        raise BlendError(f"f{hour:03d}.idx: an offset does not read") from error
    if end is None:
        return offset, None
    if end <= offset:
        raise BlendError(f"f{hour:03d}.idx: the message has no length")
    return offset, end - offset


def _eccodes() -> Any:  # eccodes ships no types
    import eccodes  # type: ignore[import-untyped]  # noqa: PLC0415

    return eccodes


def decode(raw: bytes) -> Floats:
    """A message's grid in its own units, rows south to north and every row west to east, NaN
    where missing.

    Raises:
        BlendError: it is not one GRIB message on the blend's CONUS grid.
    """
    if raw[:4] != b"GRIB" or raw[-4:] != b"7777":
        raise BlendError("the range read is not one GRIB message")
    codes = _eccodes()
    handle = codes.codes_new_from_message(raw)
    try:
        for key, wanted in nbm.GRID_KEYS.items():
            found = float(codes.codes_get(handle, key))
            if abs(found - float(wanted)) > 1e-6 * max(1.0, abs(wanted)):
                raise BlendError(f"{key} is {found}, not {wanted}")
        values = np.array(codes.codes_get_values(handle), dtype=np.float64)
        values[values == float(codes.codes_get(handle, "missingValue"))] = np.nan
    finally:
        codes.codes_release(handle)
    if values.shape[0] != nbm.NX * nbm.NY:
        raise BlendError(f"{values.shape[0]} values, not {nbm.NX * nbm.NY}")
    grid = values.reshape(nbm.NY, nbm.NX)
    grid[1::2] = grid[1::2, ::-1].copy()
    return grid


def sample(grid: Floats, where: ndfd.Cells) -> Floats:
    """The grid's value at each cell (NaN off the grid or where missing)."""
    return np.asarray(np.where(where.inside, grid[where.row, where.col], np.nan))


def in_units(field: Field, values: Floats) -> Floats:
    """A field's values as the mapping reads them: percent, inches, degrees F. The blend states
    snow in metres, and ice and precipitation in kg per square metre (millimetres of water)."""
    if field is Field.SNOW:
        return np.asarray(values * INCHES_PER_METRE)
    if field in {Field.ICE, Field.PRECIP}:
        return np.asarray(values * INCHES_PER_MM)
    if field is Field.TEMP:
        return np.asarray((values - 273.15) * 9 / 5 + 32)
    return values


def core_url(cycle: datetime) -> Callable[[int], str]:
    """The URL of the cycle's CONUS core file for a forecast hour."""

    def url(hour: int) -> str:
        return f"{BUCKET}/{nbm.core_key(cycle, hour)}"

    return url


# --- which cycle and hours --------------------------------------------------------------------


def floor_hour(moment: datetime) -> datetime:
    """``moment`` down to its whole UTC hour."""
    at = moment.astimezone(UTC)
    return at.replace(minute=0, second=0, microsecond=0)


def window_valid(day: date, zone: str) -> list[datetime]:
    """The 24 valid times (UTC) of a school day's window in ``zone``: each window hour's end,
    1 PM the day before to noon on the day (a 1-hour amount is valid at its hour's end)."""
    midnight = datetime.combine(day, time(0), tzinfo=ZoneInfo(zone))
    return [
        (midnight + timedelta(hours=h + 1)).astimezone(UTC)
        for h in range(mapping.FIRST_HOUR, mapping.FIRST_HOUR + mapping.WINDOW_HOURS)
    ]


def bus_valid(day: date, zone: str) -> datetime:
    """7 AM on the school day in ``zone``, in UTC."""
    return datetime.combine(day, BUS_HOUR, tzinfo=ZoneInfo(zone)).astimezone(UTC)


@dataclass(frozen=True, slots=True)
class Plan:
    """Which cycle and forecast hour gives each valid time of an issue."""

    issued: datetime
    newest: datetime
    hours: Mapping[datetime, tuple[datetime, int]]
    """Each valid time (UTC) to its (cycle, forecast hour)."""

    def reads(self) -> dict[datetime, list[int]]:
        """The forecast hours to read from each cycle."""
        found: dict[datetime, list[int]] = {}
        for cycle, hour in self.hours.values():
            found.setdefault(cycle, []).append(hour)
        return {cycle: sorted(set(hours)) for cycle, hours in sorted(found.items())}


def plan(issued: datetime, valid: Iterable[datetime], newest: datetime | None = None) -> Plan:
    """The cycle and hour for each valid time of a forecast issued at ``issued``: the newest
    cycle (at least :data:`POSTED_AFTER` before, unless ``newest`` names one) for every time
    after it, and for each earlier time the newest cycle 12, 24, ... hours older that holds it
    at f001 or later.

    Raises:
        BlendError: a time is past the newest cycle's last hour.
    """
    top = floor_hour(issued - POSTED_AFTER) if newest is None else floor_hour(newest)
    hours: dict[datetime, tuple[datetime, int]] = {}
    for when in sorted(set(valid)):
        cycle = top
        while when <= cycle:
            cycle -= CYCLE_STEP
        hour = round((when - cycle) / HOUR)
        if hour > LAST_HOUR:
            raise BlendError(f"{when.isoformat()} is past f{LAST_HOUR:03d} of {cycle.isoformat()}")
        hours[when] = (cycle, hour)
    return Plan(issued=issued, newest=top, hours=hours)


# --- reading ----------------------------------------------------------------------------------


type Get = Callable[[str], bytes]
"""A whole-file GET (an ``.idx``)."""
type GetRange = Callable[[str, int, int | None], bytes]
"""A range GET: the URL, the offset and the length (``None``: to the file's end)."""


@dataclass(slots=True)
class Reader:
    """Reads fields at a set of points, one ``.idx`` per (cycle, hour) and one range per field.

    ``get`` and ``get_range`` fetch (the caller's client); ``workers`` reads run at once."""

    get: Get
    get_range: GetRange
    where: ndfd.Cells
    workers: int = 8
    requests: int = 0
    bytes_read: int = 0

    def hour(
        self, cycle: datetime, hour: int, fields: Sequence[Field]
    ) -> dict[Field, Floats | None]:
        """Each field's values at the points (the mapping's units), ``None`` for a field the
        cycle does not carry."""
        url = core_url(cycle)(hour)
        idx = self.get(url + ".idx")
        self.requests += 1
        found: dict[Field, Floats | None] = {}
        for field in fields:
            if field is Field.PRECIP and found.get(Field.ICE) is not None:
                continue  # the precipitation only stands in for a missing 1-hour ice
            spot = locate(idx, field, hour)
            if spot is None:
                found[field] = None
                continue
            raw = self.get_range(url, spot[0], spot[1])
            self.requests += 1
            self.bytes_read += len(raw)
            found[field] = in_units(field, sample(decode(raw), self.where))
        return found

    def read(
        self, wanted: Mapping[tuple[datetime, int], Sequence[Field]]
    ) -> dict[tuple[datetime, int], dict[Field, Floats | None]]:
        """Every (cycle, hour)'s fields, read ``workers`` at a time."""
        keys = sorted(wanted)
        with ThreadPoolExecutor(max_workers=self.workers) as pool:
            results = pool.map(lambda key: self.hour(key[0], key[1], wanted[key]), keys)
            return dict(zip(keys, results, strict=True))


# --- the window -------------------------------------------------------------------------------


def frozen_share(
    snow_type: Floats | None, freezing_type: Floats | None, sleet_type: Floats | None
) -> Floats | None:
    """The chance the precipitation is frozen or freezing (0 to 100), or ``None`` unread."""
    parts = [part for part in (snow_type, freezing_type, sleet_type) if part is not None]
    if not parts:
        return None
    return np.asarray(np.clip(np.sum(np.nan_to_num(np.stack(parts)), axis=0), 0.0, 100.0))


def ice_of(values: Mapping[Field, Floats | None]) -> Floats | None:
    """The hour's ice: the 1-hour ice where the cycle carries it, else the hour's
    precipitation times the chance it is freezing rain."""
    ice = values.get(Field.ICE)
    if ice is not None:
        return ice
    precip = values.get(Field.PRECIP)
    freezing = values.get(Field.FREEZING_TYPE)
    if precip is None or freezing is None:
        return None
    return np.asarray(precip * np.nan_to_num(freezing) / 100.0)


def needs(
    plan_of: Plan, bus: Iterable[datetime], fields: Sequence[Field] = FIELDS
) -> dict[tuple[datetime, int], list[Field]]:
    """The fields to read at each (cycle, hour): the hourly ones of ``fields`` at every valid
    time, and the temperature at each 7 AM (from the newest cycle that holds it) where ``fields``
    holds it."""
    hourly = [f for f in fields if f is not Field.TEMP]
    wanted: dict[tuple[datetime, int], list[Field]] = {}
    for cycle_hour in plan_of.hours.values():
        wanted.setdefault(cycle_hour, []).extend(hourly)
    for when in bus if Field.TEMP in fields else ():
        cycle_hour = plan_of.hours[when]
        wanted.setdefault(cycle_hour, []).append(Field.TEMP)
    # In FIELDS order, so the 1-hour ice is read before the precipitation that stands in for it.
    return {key: [f for f in FIELDS if f in set(value)] for key, value in wanted.items()}


def hourly_of(  # noqa: PLR0913, PLR0917 - the plan, the reads and each point's window
    plan_of: Plan,
    read: Mapping[tuple[datetime, int], Mapping[Field, Floats | None]],
    valid: npt.NDArray[np.int64],
    bus: npt.NDArray[np.int64],
    times: Sequence[datetime],
    points: int,
) -> mapping.Hourly:
    """Each point's window, hour by hour, from the reads. ``times`` lists every valid time read
    and ``valid[p, k]`` is the index in it of point ``p``'s window hour ``k``; ``bus[p]`` the
    index of its 7 AM."""
    width = len(times)
    by_field = {
        name: np.full((points, width), np.nan) for name in ("pop", "frozen", "snow", "ice", "temp")
    }
    for j, when in enumerate(times):
        values = read[plan_of.hours[when]]
        columns = {
            "pop": values.get(Field.POP),
            "frozen": frozen_share(
                values.get(Field.SNOW_TYPE),
                values.get(Field.FREEZING_TYPE),
                values.get(Field.SLEET_TYPE),
            ),
            "snow": values.get(Field.SNOW),
            "ice": ice_of(values),
            "temp": values.get(Field.TEMP),
        }
        for name, column in columns.items():
            if column is not None:
                by_field[name][:, j] = column
    rows = np.arange(points)[:, None]
    return mapping.Hourly(
        pop=by_field["pop"][rows, valid],
        frozen=by_field["frozen"][rows, valid],
        snow=by_field["snow"][rows, valid],
        ice=by_field["ice"][rows, valid],
        temp7=by_field["temp"][np.arange(points), bus],
    )


@dataclass(frozen=True, slots=True)
class Window:
    """The valid times one school day's issue reads, and each point's place in them."""

    times: tuple[datetime, ...]
    valid: npt.NDArray[np.int64]
    bus: npt.NDArray[np.int64]


def window_of(day: date, zones: Sequence[str]) -> Window:
    """The valid times of ``day``'s window over every point's zone (``zones[p]``)."""
    distinct = sorted(set(zones))
    per_zone = {zone: window_valid(day, zone) for zone in distinct}
    bus_of = {zone: bus_valid(day, zone) for zone in distinct}
    times = sorted({t for found in per_zone.values() for t in found} | set(bus_of.values()))
    index = {t: k for k, t in enumerate(times)}
    zone_rows = {zone: [index[t] for t in per_zone[zone]] for zone in distinct}
    valid = np.array([zone_rows[zone] for zone in zones], dtype=np.int64).reshape(len(zones), -1)
    bus = np.array([index[bus_of[zone]] for zone in zones], dtype=np.int64)
    return Window(times=tuple(times), valid=valid, bus=bus)


def forecast(  # noqa: PLR0913 - the reader, the window, the moment, the cycle and the fields
    reader: Reader,
    day: date,
    zones: Sequence[str],
    issued: datetime,
    newest: datetime | None = None,
    *,
    fields: Sequence[Field] = FIELDS,
) -> tuple[mapping.Hourly, Plan]:
    """The window's hourly forecast at every point for ``day`` as issued at ``issued`` (only
    ``fields`` read: a field left out is NaN)."""
    window = window_of(day, zones)
    plan_of = plan(issued, window.times, newest)
    bus_times = sorted({window.times[k] for k in set(window.bus.tolist())})
    read = reader.read(needs(plan_of, bus_times, fields))
    return hourly_of(plan_of, read, window.valid, window.bus, window.times, len(zones)), plan_of


FALLBACK_CYCLES: Final = 3
"""How many hourly cycles older a forecast steps back when a file of its newest is missing."""


def forecast_or_older(  # noqa: PLR0913 - as forecast
    reader: Reader,
    day: date,
    zones: Sequence[str],
    issued: datetime,
    newest: datetime | None = None,
    *,
    fields: Sequence[Field] = FIELDS,
) -> tuple[mapping.Hourly, Plan]:
    """:func:`forecast` from ``newest`` (by default the newest cycle at least
    :data:`POSTED_AFTER` before ``issued``), stepping back an hour at a time (at most
    :data:`FALLBACK_CYCLES` times) while a file it needs is missing.

    Raises:
        MissingFileError: every cycle tried misses a file.
    """
    top = floor_hour(issued - POSTED_AFTER) if newest is None else floor_hour(newest)
    for step in range(FALLBACK_CYCLES + 1):
        try:
            return forecast(reader, day, zones, issued, top - step * HOUR, fields=fields)
        except MissingFileError:
            if step == FALLBACK_CYCLES:
                raise
    raise AssertionError("unreachable")  # pragma: no cover


def megabytes(count: int) -> float:
    """``count`` bytes in MB, one decimal."""
    return math.floor(count / 1e5) / 10

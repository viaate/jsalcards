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
from collections.abc import Callable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime

import numpy as np
import numpy.typing as npt

from snowlight.competitor import mapping
from snowlight.predict import ndfd
from snowlight.predict.blendwin import (
    BUCKET,
    BUS_HOUR,
    CYCLE_STEP,
    FALLBACK_CYCLES,
    FIELDS,
    HOUR,
    HOURLY_FIELDS,
    INCHES_PER_METRE,
    INCHES_PER_MM,
    LAST_HOUR,
    POSTED_AFTER,
    BlendError,
    Field,
    MissingFileError,
    Plan,
    Window,
    bus_valid,
    core_url,
    decode,
    floor_hour,
    frozen_share,
    hourly_of,
    ice_of,
    idx_line,
    in_units,
    locate,
    needs,
    plan,
    sample,
    window_of,
    window_valid,
)

__all__ = [
    "BUCKET",
    "BUS_HOUR",
    "CYCLE_STEP",
    "FALLBACK_CYCLES",
    "FIELDS",
    "HOUR",
    "HOURLY_FIELDS",
    "INCHES_PER_METRE",
    "INCHES_PER_MM",
    "LAST_HOUR",
    "POSTED_AFTER",
    "BlendError",
    "Field",
    "Get",
    "GetRange",
    "MissingFileError",
    "Plan",
    "Reader",
    "Window",
    "bus_valid",
    "core_url",
    "decode",
    "floor_hour",
    "forecast",
    "forecast_or_older",
    "frozen_share",
    "hourly_of",
    "ice_of",
    "idx_line",
    "in_units",
    "locate",
    "megabytes",
    "needs",
    "plan",
    "sample",
    "window_of",
    "window_valid",
]

type Floats = npt.NDArray[np.float64]

# The pure parts (which cycle and hour, the ``.idx`` lookup, the decode, the window) live in
# snowlight.predict.blendwin (stage 2: the predict pass reads the same lines without importing
# this package); this module keeps the pairs' own 8-field read.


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

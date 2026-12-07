"""Synthetic GRIB2 messages on the blend's CONUS grid for the competitor's tests (made with
eccodes; every value is made up, nothing is read from NOAA)."""

from collections.abc import Mapping
from datetime import datetime, timedelta
from typing import Any, Final

import eccodes  # type: ignore[import-untyped]
import numpy as np
import numpy.typing as npt

from snowlight.predict import nbm, ndfd

GRID: Final[Mapping[str, Any]] = {
    "shapeOfTheEarth": 1,
    "scaleFactorOfRadiusOfSphericalEarth": 0,
    "scaledValueOfRadiusOfSphericalEarth": 6371200,
    "Nx": nbm.NX,
    "Ny": nbm.NY,
    "latitudeOfFirstGridPointInDegrees": nbm.LA1_DEG,
    "longitudeOfFirstGridPointInDegrees": nbm.LO1_DEG,
    "LaDInDegrees": ndfd.LATIN_DEG,
    "LoVInDegrees": ndfd.LOV_DEG,
    "Latin1InDegrees": ndfd.LATIN_DEG,
    "Latin2InDegrees": ndfd.LATIN_DEG,
    "DxInMetres": ndfd.DX_M,
    "DyInMetres": ndfd.DX_M,
    "scanningMode": ndfd.SCANNING_MODE,
}


def message(
    cycle: datetime,
    hour: int,
    values: npt.NDArray[np.float64] | float,
    grid: Mapping[str, Any] | None = None,
) -> bytes:
    """One message valid at ``cycle`` + ``hour``: ``values`` in true order (rows south to north,
    west to east; flipped here into the file's order) or one constant."""
    keys = {**GRID, **(grid or {})}
    count = int(keys["Nx"]) * int(keys["Ny"])
    if isinstance(values, float):
        data = np.full(count, values)
    else:
        found = np.array(values, dtype=np.float64).reshape(nbm.NY, nbm.NX)
        found[1::2] = found[1::2, ::-1].copy()
        data = found.reshape(-1)
    handle = eccodes.codes_grib_new_from_samples("GRIB2")
    try:
        eccodes.codes_set(handle, "gridDefinitionTemplateNumber", 30)
        for key, value in keys.items():
            eccodes.codes_set(handle, key, value)
        eccodes.codes_set(handle, "dataDate", int(cycle.strftime("%Y%m%d")))
        eccodes.codes_set(handle, "dataTime", int(cycle.strftime("%H%M")))
        eccodes.codes_set(handle, "indicatorOfUnitOfTimeRange", 1)
        eccodes.codes_set(handle, "forecastTime", hour)
        eccodes.codes_set(handle, "packingType", "grid_simple")
        eccodes.codes_set(handle, "bitsPerValue", 24)
        eccodes.codes_set_values(handle, data)
        return bytes(eccodes.codes_get_message(handle))
    finally:
        eccodes.codes_release(handle)


HOUR: Final = timedelta(hours=1)

"""The ZIP codes, and which ZIP code each school of the site's directory is in (moved here from
``snowlight.competitor.places`` in stage 2, so the predict pass's C read places its schools by the
same lines as the competitor job; that module imports every name back, and a test pins each).

**The ZIP codes** are the Census Bureau's ZIP Code Tabulation Areas: the 2024 Gazetteer's
internal point of each of the 33,791 (``pipeline/data/competitor/zcta.csv.gz``: the code, its
latitude and longitude; public domain, free).

**A school's ZIP code** is the ZCTA whose internal point is nearest it (great-circle), so the
ZIP codes split the map as the cells around their points do: near a border a school can land in
the ZIP code next door, whose forecast is all but the same. Each ZIP code takes the time zone
and state of the school nearest its point.
"""

import csv
import gzip
import io
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

import numpy as np
import numpy.typing as npt
from scipy.spatial import cKDTree  # type: ignore[import-untyped]

from snowlight.directory.points import NO_DISTRICT, Points
from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

PIPELINE_ROOT: Final = Path(__file__).resolve().parents[2]
ZCTA_PATH: Final = PIPELINE_ROOT / "data" / "competitor" / "zcta.csv.gz"


@dataclass(frozen=True, slots=True)
class Zctas:
    """ZIP code points: the five-digit codes and their latitude and longitude."""

    codes: tuple[str, ...]
    lat: Floats
    lon: Floats

    def __len__(self) -> int:
        return len(self.codes)


def read_zctas(data: bytes) -> Zctas:
    """The ZIP code points of a ``zcta.csv.gz`` file's bytes.

    Raises:
        ValueError: a row does not read.
    """
    text = gzip.decompress(data).decode("utf-8")
    codes: list[str] = []
    lat: list[float] = []
    lon: list[float] = []
    for row in csv.DictReader(io.StringIO(text)):
        code = row["zcta"]
        if len(code) != 5 or not code.isdigit():  # noqa: PLR2004 - five digits
            raise ValueError(f"not a ZIP code: {code!r}")
        codes.append(code)
        lat.append(float(row["lat"]))
        lon.append(float(row["lon"]))
    return Zctas(tuple(codes), np.array(lat), np.array(lon))


def load_zctas(path: Path = ZCTA_PATH) -> Zctas:
    """The committed ZIP code points."""
    return read_zctas(path.read_bytes())


def _unit(lat: Floats, lon: Floats) -> Floats:
    phi = np.radians(np.asarray(lat, dtype=np.float64))
    lam = np.radians(np.asarray(lon, dtype=np.float64))
    return np.column_stack([np.cos(phi) * np.cos(lam), np.cos(phi) * np.sin(lam), np.sin(phi)])


def nearest(from_lat: Floats, from_lon: Floats, to_lat: Floats, to_lon: Floats) -> Ints:
    """For each ``from`` point, the index of the nearest ``to`` point (great-circle)."""
    if len(to_lat) == 0:
        raise ValueError("no points to be nearest to")
    tree = cKDTree(_unit(to_lat, to_lon))
    _distance, index = tree.query(_unit(from_lat, from_lon))
    return np.asarray(index, dtype=np.int64)


@dataclass(frozen=True, slots=True)
class ZipPlaces:
    """Each ZIP code's time zone, state and region, and each school's ZIP code."""

    zone: tuple[str, ...]
    state: tuple[str | None, ...]
    region: tuple[str | None, ...]
    school_zip: Ints


@dataclass(frozen=True, slots=True)
class SchoolArrays:
    """A directory's schools as arrays: their points, district index (-1 for none) and kind."""

    lat: Floats
    lon: Floats
    district: Ints
    kind: npt.NDArray[np.uint8]


def school_arrays(points: Points) -> SchoolArrays:
    """The schools of a decoded ``points.bin`` as arrays (degrees; a school with no district
    is -1)."""
    district = points.district.astype(np.int64)
    district[points.district == NO_DISTRICT] = -1
    return SchoolArrays(
        lat=points.lat_e6.astype(np.float64) / 1e6,
        lon=points.lon_e6.astype(np.float64) / 1e6,
        district=district,
        kind=points.kind,
    )


def state_of_district(district_ids: Sequence[str], k: int) -> str | None:
    """A district's state, from its LEAID (``None`` for no district, ``k`` -1)."""
    return STATE_BY_FIPS.get(district_ids[k][:2]) if k >= 0 else None


def zip_places(  # noqa: PLR0913, PLR0917 - the ZIP codes and the schools' arrays
    zctas: Zctas,
    lat: Floats,
    lon: Floats,
    district: Ints,
    district_ids: Sequence[str],
    school_zone: Sequence[str | None],
) -> ZipPlaces:
    """Each school's ZIP code, and each ZIP code's zone from the school nearest its point
    (among the schools with a known zone), and its state and region from the nearest school
    with a district (a district's LEAID names its state)."""
    school_zip = nearest(lat, lon, zctas.lat, zctas.lon)
    zoned = np.array([zone is not None for zone in school_zone])
    if not zoned.any():
        raise ValueError("no school has a time zone")
    keep = np.flatnonzero(zoned)
    near = keep[nearest(zctas.lat, zctas.lon, lat[keep], lon[keep])]
    zones = tuple(str(school_zone[int(i)]) for i in near)
    public = np.flatnonzero(district >= 0)
    if len(public):
        stated = public[nearest(zctas.lat, zctas.lon, lat[public], lon[public])]
        states = tuple(state_of_district(district_ids, int(district[int(i)])) for i in stated)
    else:
        states = (None,) * len(zctas)
    regions = tuple(None if state is None else REGION_OF.get(state) for state in states)
    return ZipPlaces(zone=zones, state=states, region=regions, school_zip=school_zip)

"""The ZIP codes, and which ZIP code each school of the site's directory is in.

**The ZIP codes** are the Census Bureau's ZIP Code Tabulation Areas: the 2024 Gazetteer's
internal point of each of the 33,791 (``pipeline/data/competitor/zcta.csv.gz``: the code, its
latitude and longitude; public domain, free). Our competitor's calculator is asked for a ZIP
code, so its value at a ZIP code is the formula at that point.

**A school's ZIP code** is the ZCTA whose internal point is nearest it (great-circle), so the
ZIP codes split the map as the cells around their points do: near a border a school can land in
the ZIP code next door, whose forecast is all but the same. Each ZIP code takes the time zone
and state of the school nearest its point.
"""

import csv
import gzip
import io
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

import numpy as np
import numpy.typing as npt
from scipy.spatial import cKDTree  # type: ignore[import-untyped]

from snowlight.directory.points import NO_DISTRICT, Points, decode
from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS
from snowlight.schemas.directory import SchoolDirectoryMeta

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

PIPELINE_ROOT: Final = Path(__file__).resolve().parents[2]
ZCTA_PATH: Final = PIPELINE_ROOT / "data" / "competitor" / "zcta.csv.gz"

PRIVATE_FLAG: Final = 0x01
CHARTER_FLAG: Final = 0x02
VIRTUAL_FLAG: Final = 0x04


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
class Directory:
    """The site's school directory, as the comparison needs it."""

    school_ids: tuple[str, ...]
    district_ids: tuple[str, ...]
    lat: Floats
    lon: Floats
    district: Ints
    """Each school's district index, -1 for none."""
    kind: npt.NDArray[np.uint8]
    generated_on: str
    content_sha256: str | None = None
    """The edition's content digest (two contents can share one stamp), when it is known."""

    def __len__(self) -> int:
        return len(self.school_ids)

    def stamp(self) -> dict[str, Any]:
        """The directory's stamp as a file carries it (with the content digest when known)."""
        found: dict[str, Any] = {
            "districts": len(self.district_ids),
            "generated_on": self.generated_on,
            "schools": len(self),
        }
        if self.content_sha256 is not None:
            found["content_sha256"] = self.content_sha256
        return found

    def edition_of(self, stamp: Mapping[str, Any] | None, content_sha256: str | None = None) -> str:
        """Why a file stamped ``stamp`` (and ``content_sha256``) is not of this directory's
        edition, or ``""`` when it is: its school and district indexes point into this
        directory only when its date and counts are this directory's, and its content digest
        too where both are known. A file of another edition is never read by index."""
        if not isinstance(stamp, Mapping):
            return "no directory stamp"
        found = (
            str(stamp.get("generated_on")),
            stamp.get("schools"),
            stamp.get("districts"),
        )
        mine = (self.generated_on, len(self), len(self.district_ids))
        if found != mine:
            return f"directory {found[0]} ({found[1]} schools, {found[2]} districts), not {mine[0]}"
        digest = content_sha256 if content_sha256 is not None else stamp.get("content_sha256")
        if digest is not None and self.content_sha256 is not None and digest != self.content_sha256:
            return f"directory {mine[0]} of other content"
        return ""

    @property
    def private(self) -> npt.NDArray[np.bool_]:
        """The private schools."""
        return np.asarray((self.kind & PRIVATE_FLAG) != 0)

    @property
    def eligible(self) -> npt.NDArray[np.bool_]:
        """The schools whose status labels a district: public, with a district, not a charter
        and not wholly virtual (the labels' rule)."""
        flags = PRIVATE_FLAG | CHARTER_FLAG | VIRTUAL_FLAG
        return np.asarray(((self.kind & flags) == 0) & (self.district >= 0))


def directory_of(meta: SchoolDirectoryMeta, points: Points) -> Directory:
    """The directory of a decoded ``meta.json`` and ``points.bin``.

    Raises:
        ValueError: the two do not agree.
    """
    if len(points) != len(meta.ids) or points.district_count != len(meta.districts.ids):
        raise ValueError("points.bin and meta.json count other schools or districts")
    district = points.district.astype(np.int64)
    district[points.district == NO_DISTRICT] = -1
    return Directory(
        school_ids=tuple(meta.ids),
        district_ids=tuple(meta.districts.ids),
        lat=points.lat_e6.astype(np.float64) / 1e6,
        lon=points.lon_e6.astype(np.float64) / 1e6,
        district=district,
        kind=points.kind,
        generated_on=meta.generated_on.isoformat(),
    )


def read_directory(meta: bytes, points: bytes) -> Directory:
    """The directory of a ``meta.json`` and ``points.bin`` pair's bytes.

    Raises:
        ValueError: they do not read or do not agree.
    """
    return directory_of(SchoolDirectoryMeta.model_validate_json(meta), decode(points))


def state_of_school(directory: Directory, i: int) -> str | None:
    """A school's state, from its district's LEAID; ``None`` for a school with no district (a
    private school's id names no state) or outside the contiguous 48 and DC."""
    k = int(directory.district[i])
    return STATE_BY_FIPS.get(directory.district_ids[k][:2]) if k >= 0 else None


@dataclass(frozen=True, slots=True)
class ZipPlaces:
    """Each ZIP code's time zone, state and region, and each school's ZIP code."""

    zone: tuple[str, ...]
    state: tuple[str | None, ...]
    region: tuple[str | None, ...]
    school_zip: Ints


def zip_places(zctas: Zctas, directory: Directory, school_zone: Sequence[str | None]) -> ZipPlaces:
    """Each school's ZIP code, and each ZIP code's zone from the school nearest its point
    (among the schools with a known zone), and its state and region from the nearest school
    with a district (a district's LEAID names its state)."""
    school_zip = nearest(directory.lat, directory.lon, zctas.lat, zctas.lon)
    zoned = np.array([zone is not None for zone in school_zone])
    if not zoned.any():
        raise ValueError("no school has a time zone")
    keep = np.flatnonzero(zoned)
    near = keep[nearest(zctas.lat, zctas.lon, directory.lat[keep], directory.lon[keep])]
    zones = tuple(str(school_zone[int(i)]) for i in near)
    public = np.flatnonzero(directory.district >= 0)
    if len(public):
        stated = public[nearest(zctas.lat, zctas.lon, directory.lat[public], directory.lon[public])]
        states = tuple(state_of_school(directory, int(i)) for i in stated)
    else:
        states = (None,) * len(zctas)
    regions = tuple(None if state is None else REGION_OF.get(state) for state in states)
    return ZipPlaces(zone=zones, state=states, region=regions, school_zip=school_zip)

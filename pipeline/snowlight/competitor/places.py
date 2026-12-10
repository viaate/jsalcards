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

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

import numpy as np
import numpy.typing as npt

from snowlight.directory.points import Points, decode
from snowlight.predict import zips
from snowlight.predict.zips import (
    PIPELINE_ROOT,
    ZCTA_PATH,
    Zctas,
    ZipPlaces,
    load_zctas,
    nearest,
    read_zctas,
)
from snowlight.schemas.directory import SchoolDirectoryMeta

__all__ = [
    "CHARTER_FLAG",
    "PIPELINE_ROOT",
    "PRIVATE_FLAG",
    "VIRTUAL_FLAG",
    "ZCTA_PATH",
    "Directory",
    "Zctas",
    "ZipPlaces",
    "directory_of",
    "load_zctas",
    "nearest",
    "read_directory",
    "read_zctas",
    "state_of_school",
    "zip_places",
]

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

# The ZIP code points and the nearest-point placing live in snowlight.predict.zips (stage 2: the
# predict pass places its schools by the same lines without importing this package).

PRIVATE_FLAG: Final = 0x01
CHARTER_FLAG: Final = 0x02
VIRTUAL_FLAG: Final = 0x04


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
    arrays = zips.school_arrays(points)
    return Directory(
        school_ids=tuple(meta.ids),
        district_ids=tuple(meta.districts.ids),
        lat=arrays.lat,
        lon=arrays.lon,
        district=arrays.district,
        kind=arrays.kind,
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
    return zips.state_of_district(directory.district_ids, int(directory.district[i]))


def zip_places(zctas: Zctas, directory: Directory, school_zone: Sequence[str | None]) -> ZipPlaces:
    """Each school's ZIP code, and each ZIP code's zone and state
    (:func:`snowlight.predict.zips.zip_places` on the directory's arrays)."""
    return zips.zip_places(
        zctas, directory.lat, directory.lon, directory.district, directory.district_ids, school_zone
    )

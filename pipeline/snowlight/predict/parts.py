"""``predictions/latest.json`` cut into :data:`PARTS` small files, for a phone that opens one
school (``predictions/parts/<k>.json``, ``k`` from 0 to 126).

The whole file is hundreds of kilobytes even packed; a part is a few. A part holds the file's
own top-level fields as they are, and of its lists only the districts and private schools that
belong to it (:func:`part_of_district`, :func:`part_of_school`: a unit's own id alone names its
part, so a page finds it without reading the file). The private schools' ``outlooks`` are only
the ones the part's schools name, numbered again; ``zones`` is the file's whole list. Three
fields more say which part it is (``part``, ``parts``) and where its schools sit in the whole
file's ``schools`` (``school_rows``). :class:`~snowlight.schemas.predictions.PredictionsPart` is
the shape.

The parts go up in the commit of the file they are cut from (:func:`~snowlight.predict.publish.
upload`), all of them every time, so none is ever of another file. Where they cannot be cut,
or the host does not take them, each is :data:`GONE` and the page reads the whole file.
"""

import json
import re
from collections.abc import Mapping, Sequence
from typing import Any, Final

from snowlight.output import dumps_json
from snowlight.schemas.predictions import PARTS

NAMES: Final = tuple(f"parts/{k}.json" for k in range(PARTS))
"""Each part's file beside the whole one, part ``k`` at ``k``."""
GONE: Final = b'{"schema_version":1,"gone":true}'
"""A part that is not there: the page refuses it and reads the whole file."""

_DISTRICT: Final = re.compile(r"[0-9]{7}")
_PRIVATE: Final = re.compile(r"[0-9A-Z]{8}")
_OWN: Final = ("districts", "schools", "outlooks")
"""The fields a part holds only its own share of; every other field is the file's."""


class PartsError(ValueError):
    """The file cannot be cut into parts."""


def part_of_district(leaid: str) -> int:
    """The part a public district is in: its seven-digit id, as a number, by :data:`PARTS`.

    Raises:
        PartsError: not a district's id.
    """
    if not _DISTRICT.fullmatch(leaid):
        raise PartsError("not a district id")
    return int(leaid) % PARTS


def part_of_school(ppin: str) -> int:
    """The part a private school is in: its eight-character id, read in base 36, by
    :data:`PARTS`.

    Raises:
        PartsError: not a private school's id.
    """
    if not _PRIVATE.fullmatch(ppin):
        raise PartsError("not a private school id")
    return int(ppin, 36) % PARTS


def _id_at(ids: Sequence[str] | None, position: int) -> str:
    if ids is None or not 0 <= position < len(ids):
        raise PartsError("an entry with no known id")
    return ids[position]


def cut(
    data: bytes, district_ids: Sequence[str], school_ids: Sequence[str] | None
) -> dict[str, bytes]:
    """Every part of the file ``data``, by its name (:data:`NAMES`), made from the very bytes that
    go up; the ids are the deployed directory's, in its own order.

    Raises:
        ValueError: the bytes are not a predictions file's, or an entry's id is not known.
    """
    whole = json.loads(data)
    if not isinstance(whole, dict) or not isinstance(whole.get("districts"), list):
        raise PartsError("not a predictions file")
    shared = {name: value for name, value in whole.items() if name not in _OWN}
    districts: list[list[Any]] = [[] for _ in range(PARTS)]
    for entry in whole["districts"]:
        districts[part_of_district(_id_at(district_ids, entry["district"]))].append(entry)
    schools: list[list[Any]] = [[] for _ in range(PARTS)]
    rows: list[list[int]] = [[] for _ in range(PARTS)]
    numbers: list[dict[int, int]] = [{} for _ in range(PARTS)]
    for row, entry in enumerate(whole.get("schools", ())):
        k = part_of_school(_id_at(school_ids, entry["school"]))
        number = numbers[k]
        days = [number.setdefault(index, len(number)) for index in entry["days"]]
        schools[k].append({**entry, "days": days})
        rows[k].append(row)
    found: dict[str, bytes] = {}
    for k in range(PARTS):
        body = {
            **shared,
            "districts": districts[k],
            "part": k,
            "parts": PARTS,
            "school_rows": rows[k],
        }
        # The whole file leaves an empty list out, and so does each of its parts.
        if schools[k]:
            body["schools"] = schools[k]
            body["outlooks"] = [whole["outlooks"][index] for index in numbers[k]]
        found[NAMES[k]] = dumps_json(body)
    return found


def gone(parts: Mapping[str, bytes]) -> dict[str, bytes]:
    """Each file of ``parts`` as one that is not there (:data:`GONE`)."""
    return dict.fromkeys(parts, GONE)

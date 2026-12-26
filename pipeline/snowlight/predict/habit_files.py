"""The habit files (``predictions/habits/<k>.json``, docs/predict.md, "How easily a school
closes"): the 127 files a page reads one of, and their stamp.

**The rows come ready made** with each district's own history (:mod:`snowlight.predict.own_part`):
the tier and the counts it rests on stand in the pinned file's last columns, worked out with the
number the chance reads, before the winter. Nothing is counted, fitted or remembered in a pass, so
a tier changes only with a new edition of that file. A district of the file that the deployed
directory does not have is left out; a district the file says nothing of has no row, and the page
then says nothing.

**The stamp** is the first 12 hex digits of SHA-256 over every row and the rule's version
(:data:`RULE_VERSION`), so the same words are never put up twice.
"""

import hashlib
import json
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final

from snowlight.predict import own_part
from snowlight.predict.config import OwnPartSettings
from snowlight.predict.parts import part_of_district
from snowlight.schemas.habits import DistrictHabit, HabitFile
from snowlight.schemas.predictions import PARTS

NAMES: Final = tuple(f"habits/{k}.json" for k in range(PARTS))
"""Each file's name beside the predictions file, part ``k`` at ``k``."""
RULE_VERSION: Final = 2
"""The version of the rule the tiers are by (docs/predict.md): 2 since Dec 26, 2026, when they
took the number the chance reads and had to be borne out by the counts their sentence shows."""


@dataclass(frozen=True, slots=True)
class Habits:
    """The files of one stamp."""

    stamp: str
    files: Mapping[str, bytes]
    """Each of :data:`NAMES`, the empty ones too."""
    rows: int
    """The districts they speak of."""


def files(rows: Iterable[DistrictHabit], made_on: date) -> Habits:
    """The files of the rows.

    Raises:
        ValidationError: a row that can't be true (:class:`~snowlight.schemas.habits.HabitFile`).
    """
    found = sorted(rows)
    text = json.dumps({"rule": RULE_VERSION, "rows": found}, separators=(",", ":"))
    stamp = hashlib.sha256(text.encode()).hexdigest()[:12]
    parts: list[list[DistrictHabit]] = [[] for _ in range(PARTS)]
    for row in found:
        parts[part_of_district(row[0])].append(row)
    made = {
        name: HabitFile(
            schema_version=1,
            part=k,
            parts=PARTS,
            stamp=stamp,
            rule=RULE_VERSION,
            made_on=made_on,
            districts=tuple(parts[k]),
            schools=(),
        ).to_json_bytes()
        for k, name in enumerate(NAMES)
    }
    return Habits(stamp, made, len(found))


def build(
    settings: OwnPartSettings, deployed: Sequence[str], made_on: date, root: Path
) -> Habits | None:
    """The files of the deployed districts, by the pinned file in ``root``; ``None`` where none is
    pinned or it says nothing of any of them.

    Raises:
        OSError: the file is not there or does not read.
        OwnPartError: it is not one that may be used.
        ValidationError: a row that can't be true.
    """
    if settings.sha256 is None:
        return None
    path = own_part.path_of(settings.edition, root)
    known = own_part.read(path.read_bytes(), settings.sha256).by_leaid()
    rows = [row.habit for leaid in deployed if (row := known.get(leaid)) and row.habit is not None]
    return files(rows, made_on) if rows else None


def stamp_on(read: Callable[[str], bytes | None]) -> str | None:
    """The stamp of the files the host holds, by the first of them (``read`` takes one of
    :data:`NAMES`); ``None``: it is not there, or not one of ours."""
    data = read(NAMES[0])
    if data is None:
        return None
    try:
        return HabitFile.model_validate_json(data).stamp
    except ValueError:
        return None

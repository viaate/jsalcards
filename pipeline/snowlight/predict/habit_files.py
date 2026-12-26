"""The habit files (``predictions/habits/<k>.json``, docs/predict.md, "How easily a school
closes"): where a state's days come from, the 127 files a page reads one of, their stamp, and
what the page last said, so a tier moves one step at a time.

**The days come through one function** (:func:`label_rows`), a state at a time. A state whose
days are not at hand gives none, and its districts then have no row: nothing is said, never a
guess.

* **Missouri**: the committed day file (what each district did) with the class history (which days
  had an alert), which is never committed: ``predict state-history --state MO --out
  out/internal/predict/habits/mo`` builds it from public files. It is used only where the two
  together give the committed complete record, count for count.

**The stamp** is the first 12 hex digits of SHA-256 over every row and the rule's version
(:data:`~snowlight.predict.habit_tiers.RULE_VERSION`), so the same words are never put up twice.
"""

import hashlib
import json
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final

import numpy as np

from snowlight.directory.points import Points
from snowlight.predict import habit_own
from snowlight.predict.habit_tiers import (
    RULE_VERSION,
    LabelRow,
    Place,
    Said,
    Tag,
    compare,
    settle,
    tags,
)
from snowlight.predict.parts import part_of_district, part_of_school
from snowlight.schemas.habits import HabitFile
from snowlight.schemas.predictions import PARTS

NAMES: Final = tuple(f"habits/{k}.json" for k in range(PARTS))
"""Each file's name beside the predictions file, part ``k`` at ``k``."""
HISTORY: Final = ("weather.parquet", "weather-charter.parquet")
_PRIVATE_FLAG: Final = 0x01
_CHARTER_FLAG: Final = 0x02


class HabitError(ValueError):
    """A state's days that are at hand but not usable."""


@dataclass(frozen=True, slots=True)
class Habits:
    """The files of one stamp."""

    stamp: str
    files: Mapping[str, bytes]
    """Each of :data:`NAMES`, the empty ones too."""
    said: Said
    """What they say, by id: the tier and the storms it rests on."""

    def as_json(self) -> dict[str, object]:
        """For the pass's private state (:func:`said_by`)."""
        return {
            "rule": RULE_VERSION,
            "stamp": self.stamp,
            "tiers": {unit: list(pair) for unit, pair in self.said.items()},
        }


# --- the days ---------------------------------------------------------------------------------


def missouri(folder: Path) -> list[LabelRow]:
    """Missouri's days (see the module); none without its class history in ``folder``.

    Raises:
        HabitError: the history and the committed days do not give the committed record.
        StateRecordError: a committed file is missing or off its pin.
    """
    import polars as pl  # noqa: PLC0415

    from snowlight.predict import habit_record, open_days, state_records  # noqa: PLC0415

    if not all((folder / name).is_file() for name in HISTORY):
        return []
    state = state_records.load().states["mo"]
    rule, pin = state.open_days, state.full_record
    if rule is None or pin is None:
        raise HabitError("no open-day rule or no complete record")
    known = habit_record.read_record_file(state_records.read_derived(state, pin.name))
    area = {row.leaid: row.area for row in known}
    ids = set(state.ids.values())
    classes = [
        row
        for name in HISTORY
        for row in pl.read_parquet(folder / name).select("district", "day", "weather").iter_rows()
        if row[0] in ids
    ]
    days = open_days.read_days(state_records.read_derived(state, state.derived[0].name))
    group = {leaid: code[:3] for code, leaid in state.ids.items()}
    kept = open_days.alert_days(days, classes, (group, area), rule).kept
    if habit_record.full_rows(kept, area, {row.leaid: row.winters for row in known}) != known:
        raise HabitError("the class history does not give the committed record")
    return [LabelRow(day.leaid, day.day, day.kind, day.outcome) for day in kept]


SOURCES: Final[Mapping[str, Callable[[Path], Sequence[LabelRow]]]] = {"mo": missouri}
"""Each state the files may speak of, by its postal code, and where its days come from."""


def label_rows(state: str, root: Path) -> Sequence[LabelRow]:
    """A state's days, one row a district and day with an alert: the one way in. ``root`` holds a
    private folder per state, for what may not be committed."""
    return SOURCES[state](root / state)


# --- where the units are ----------------------------------------------------------------------


def places(
    district_ids: Sequence[str],
    school_ids: Sequence[str] | None,
    points: Points,
    private_state: Mapping[str, str | None],
) -> dict[str, Place]:
    """Where each district is (the middle of its schools; a charter when every one is a charter
    school) and each private school whose id is known, from the deployed directory in its own
    order. ``private_state``: a private school's state by its id."""
    lon = points.lon_e6.astype(np.float64) / 1e6
    lat = points.lat_e6.astype(np.float64) / 1e6
    district = points.district.astype(np.int64)
    kind = points.kind.astype(np.int64)
    size = len(district_ids)
    inside = district < size
    at = district[inside]
    count = np.bincount(at, minlength=size)
    charters = np.bincount(at, (kind[inside] & _CHARTER_FLAG) > 0, size)
    east, north = np.bincount(at, lon[inside], size), np.bincount(at, lat[inside], size)
    found = {
        leaid: Place(
            float(east[i] / count[i]), float(north[i] / count[i]), bool(charters[i] == count[i])
        )
        for i, leaid in enumerate(district_ids)
        if count[i]
    }
    if school_ids is not None:
        for i in np.flatnonzero(kind & _PRIVATE_FLAG).tolist():
            ppin = school_ids[i]
            found[ppin] = Place(
                float(lon[i]), float(lat[i]), private=True, state=private_state.get(ppin)
            )
    return found


# --- the files --------------------------------------------------------------------------------


type _Row = tuple[str, int, int, int, int, int, int, int, int]


def _row(tag: Tag) -> _Row:
    return (
        tag.unit,
        tag.tier,
        tag.days,
        tag.none,
        tag.home,
        tag.near,
        tag.storms,
        tag.winters,
        int(tag.charter),
    )


def files(found: Sequence[Tag], before: Said, made_on: date) -> Habits:
    """The files of the tags found, each tier settled against what the page last said
    (:func:`~snowlight.predict.habit_tiers.settle`)."""
    said = sorted((settle(tag, before) for tag in found if tag.tier), key=lambda tag: tag.unit)
    rows = [_row(tag) for tag in said]
    text = json.dumps({"rule": RULE_VERSION, "rows": rows}, separators=(",", ":"))
    stamp = hashlib.sha256(text.encode()).hexdigest()[:12]
    districts: list[list[_Row]] = [[] for _ in range(PARTS)]
    schools: list[list[_Row]] = [[] for _ in range(PARTS)]
    for tag, row in zip(said, rows, strict=True):
        if tag.private:
            schools[part_of_school(tag.unit)].append(row)
        else:
            districts[part_of_district(tag.unit)].append(row)
    made = {
        name: HabitFile(
            schema_version=1,
            part=k,
            parts=PARTS,
            stamp=stamp,
            rule=RULE_VERSION,
            made_on=made_on,
            districts=tuple(districts[k]),
            schools=tuple(schools[k]),
        ).to_json_bytes()
        for k, name in enumerate(NAMES)
    }
    return Habits(stamp, made, {tag.unit: (tag.tier, tag.storms) for tag in said})


def state_tags(state: str, root: Path, where: Mapping[str, Place]) -> list[Tag]:
    """Every tag of a state: the one place that says where a state's rows come from. Here they are
    counted from its days; a file of rows counted before comes in here instead, with the counts
    and the ``strict`` flag of each as its own tag (none that ``habit_tiers.sealed`` refuses)."""
    days = compare(label_rows(state, root), where)
    return tags(days, habit_own.OWN_PART(days, state)) if days.unit.size else []


def build(
    root: Path,
    where: Mapping[str, Place],
    before: Callable[[], Said],
    made_on: date,
    warn: Callable[[str], None],
) -> Habits | None:
    """Every state's files, or ``None`` where no state's days are at hand. A state whose days do
    not read is warned of and has no row; the others keep theirs. ``before`` is asked only once
    there is something to say; ``where`` is :func:`places`."""
    found: list[Tag] = []
    for state in SOURCES:
        try:
            found += state_tags(state, root, where)
        except (ValueError, OSError) as error:  # StateRecordError and HabitError are ValueErrors
            warn(f"{state}: no days ({error})")
    if not any(tag.tier for tag in found):
        return None
    return files(found, before(), made_on)


# --- what the page last said -------------------------------------------------------------------


def said_by(state: Mapping[str, object]) -> Said | None:
    """What :meth:`Habits.as_json` kept: ``None`` where nothing is kept (the files on the host
    say it then, :func:`said_on`), empty where another version of the rule said it."""
    kept = state.get("tiers")
    if not isinstance(kept, dict):
        return None
    if state.get("rule") != RULE_VERSION:
        return {}
    return {
        str(unit): (int(pair[0]), int(pair[1]))
        for unit, pair in kept.items()
        if isinstance(pair, list) and len(pair) == 2  # noqa: PLR2004 - a pair
    }


def _read(read: Callable[[str], bytes | None], name: str) -> HabitFile | None:
    """One of the files the host holds; ``None``: not there, or not one of ours."""
    data = read(name)
    if data is None:
        return None
    try:
        return HabitFile.model_validate_json(data)
    except ValueError:
        return None


def said_on(read: Callable[[str], bytes | None]) -> Said:
    """What the files on the host say (``read`` takes one of :data:`NAMES`), for a pass that lost
    its state: nothing where one is not there or does not read, or where another version of the
    rule made it."""
    found: dict[str, tuple[int, int]] = {}
    for name in NAMES:
        file = _read(read, name)
        if file is None or file.rule != RULE_VERSION:
            return {}
        for row in (*file.districts, *file.schools):
            found[row[0]] = (row[1], row[6])
    return found


def stamp_on(read: Callable[[str], bytes | None]) -> str | None:
    """The stamp of the files the host holds, by the first of them (``None``: :func:`_read`)."""
    file = _read(read, NAMES[0])
    return None if file is None else file.stamp

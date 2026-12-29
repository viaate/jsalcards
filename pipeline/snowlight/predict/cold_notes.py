"""What the extreme cold warning days that passed say of where such days start
(:mod:`snowlight.predict.cold_start`; docs/predict.md, "Where an extreme cold warning day starts").

``predict read-labels`` keeps, beside each labeled day's rows, what each cold warning day was served
with (:func:`write_notes`, from the frozen record); the anchor reads the live rows with those notes
(:func:`with_notes`), so only true first days that felt cold enough teach the line; and ``predict
learn`` prints the stop rule's counts by state (:func:`stop_lines`)."""

import json
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING, Final

from snowlight.output import write_bytes_atomic
from snowlight.predict.cold_start import ColdNote, Line, logit, sigmoid_of
from snowlight.predict.geography import state_of_leaid

if TYPE_CHECKING:
    from snowlight.predict.anchor import LiveRow

NOTES: Final = "cold"
"""The folder of the outcome-blind record (``reads/``) that holds, by day, what each cold warning
day was served with. Private: it names districts."""


def note_path(folder: Path, day: date) -> Path:
    """A day's file."""
    return folder / NOTES / f"{day.isoformat()}.json"


def write_notes(folder: Path, day: date, notes: Mapping[str, ColdNote]) -> None:
    """Write a day's (LEAID to its note)."""
    body = {
        "schema_version": 1,
        "day": day.isoformat(),
        "rows": {
            leaid: [int(note.first), note.feels, note.start, note.said]
            for leaid, note in sorted(notes.items())
        },
    }
    path = note_path(folder, day)
    path.parent.mkdir(parents=True, exist_ok=True)
    write_bytes_atomic(path, json.dumps(body, separators=(",", ":")).encode())


def notes_of(folder: Path, day: date) -> dict[str, ColdNote]:
    """A day's, none where it holds no file or one that does not read (its days teach nothing)."""
    try:
        body = json.loads(note_path(folder, day).read_text(encoding="utf-8"))
        return {
            str(leaid): ColdNote(
                first=first == 1,
                feels=None if felt is None else int(felt),
                start=None if start is None else float(start),
                said=None if said is None else float(said),
            )
            for leaid, (first, felt, start, said) in body["rows"].items()
        }
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return {}


def with_notes(rows: Sequence["LiveRow"], folder: Path) -> tuple["LiveRow", ...]:
    """The live rows, each cold warning day's with its note (:func:`notes_of`). A row the record
    says came right after a day with no school is no first day, whatever its note says."""
    by_day: dict[date, dict[str, ColdNote]] = {}
    found: list[LiveRow] = []
    for row in rows:
        if row.weather.removesuffix("_after") != "cold":
            found.append(row)
            continue
        if row.day not in by_day:
            by_day[row.day] = notes_of(folder, row.day)
        note = by_day[row.day].get(row.district)
        if note is not None and row.weather.endswith("_after"):
            note = replace(note, first=False)
        found.append(row if note is None else replace(row, cold=note))
    return tuple(found)


@dataclass(slots=True)
class _Told:
    """One state's known district-days on true first days."""

    days: int = 0
    closed: int = 0
    high: list[tuple[float, bool]] = field(default_factory=list)
    """The days said at ``said_high`` or more: each one's start, and whether it closed."""
    low: list[tuple[float, bool]] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class StopLine:
    """What the learn step prints of one state."""

    text: str
    met: bool
    """The stop rule is met: the line is said loudly."""


def stop_lines(rows: Iterable["LiveRow"], line: Line) -> tuple[StopLine, ...]:
    """The stop rule of ``cold_start.stop``, by state: the known district-days on true first days
    and the share of them without school, and, where the rule is met, the number to set by hand:
    the middle, on the log-odds, of the start those days had and what was seen. Days said low only
    for how their mornings felt may meet the rule at a start that is high enough: the line says so
    and names no number."""
    rule = line.settings.stop
    told: dict[str, _Told] = {}
    for row in rows:
        note, state = row.cold, state_of_leaid(row.district)
        if note is None or not note.first or state is None:
            continue
        if not rule.first_day <= row.day <= rule.last_day or note.said is None:
            continue
        mine = told.setdefault(state, _Told())
        closed = row.label == "no_school"
        mine.days += 1
        mine.closed += closed
        start = note.start if note.start is not None else note.said
        if note.said >= rule.said_high:
            mine.high.append((start, closed))
        elif note.said <= rule.said_low:
            mine.low.append((start, closed))
    return tuple(_stop_line(state, found, line) for state, found in sorted(told.items()))


def _stop_line(state: str, told: _Told, line: Line) -> StopLine:
    rule = line.settings.stop

    def seen(days: Sequence[tuple[float, bool]]) -> float:
        return sum(closed for _start, closed in days) / len(days)

    text = (
        f"cold start: {state}: {told.days} known district-days on first cold days, "
        f"{told.closed / told.days:.0%} with no school"
    )
    for name, days in (
        (f"{rule.said_high:.0%} or more", told.high),
        (f"{rule.said_low:.0%} or less", told.low),
    ):
        if days:
            text += f"; said {name}: {len(days)}, {seen(days):.0%} with no school"
    wrong = (
        told.high
        if told.high and seen(told.high) < rule.seen_low
        else told.low
        if told.low and seen(told.low) > rule.seen_high
        else None
    )
    if told.days < rule.days or wrong is None:
        return StopLine(text, met=False)
    if line.keeps_record(state.lower()):
        return StopLine(f"{text}; its own record serves it: nothing is set by hand", met=False)
    start = sum(value for value, _closed in wrong) / len(wrong)
    edge = 0.5 / len(wrong)
    was = min(max(seen(wrong), edge), 1 - edge)
    if wrong is told.low and was <= start:
        return StopLine(
            f"{text}. THE STOP RULE IS MET, but not by where they start ({start:.0%}): the "
            "mornings were too warm for the start to count, or no forecast of them was read. No "
            "number set by hand mends that",
            met=True,
        )
    number = sigmoid_of((logit(start) + logit(was)) / 2)
    return StopLine(
        f"{text}. THE STOP RULE IS MET: set cold_start.by_hand {{{state.lower()}: {number:.2f}}} "
        f"in config/predict.yaml today (we started them at {start:.0%})",
        met=True,
    )

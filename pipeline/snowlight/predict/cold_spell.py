"""What a pass knows of the very cold mornings of its days (docs/predict.md, "A very cold morning
with no warning"): where each district stands (:func:`places_of`), how cold each morning was last
forecast to feel (:class:`Felt`), and from both, with the days before, each morning's chance
(:func:`mornings`), by the rule of :mod:`snowlight.predict.cold_morning`.

**The feels are kept.** A day's morning is gone from the forecast once it is over, and nothing else
keeps how cold it felt where no warning was out. So every pass keeps the last feel of each of its
days, for every district, in the private state (``cold_mornings``), for 14 days.

**A spell** is walked back one school day at a time, up to ``cold_start.run_gap`` calendar days
before its earliest cold morning so far, as a run of warning days is
(:func:`snowlight.predict.cold_days.before`). A morning is cold where it felt 5 F or colder or had
a cold warning. A closing ends the spell. A cold morning counts as held by the district's own list
(:func:`~snowlight.predict.cold_days.school_held`), or, where that says nothing, by its neighbors':
enough districts within 50 miles that were in such cold that morning are known, closed or held, and
enough of those held. A morning nobody knows of lowers nothing."""

import base64
import zlib
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import TYPE_CHECKING, Final

import numpy as np
import numpy.typing as npt
from scipy.spatial import cKDTree  # type: ignore[import-untyped]

from snowlight.predict.calendar import is_school_day
from snowlight.predict.cold_advisories import AdvisoryOut
from snowlight.predict.cold_morning import Line, Morning, Mornings, after_these, rare_starts
from snowlight.predict.cold_places import ColdPlaces, counts_at
from snowlight.predict.cold_start import FIRST
from snowlight.predict.geography import EARTH_MILES, state_of_leaid
from snowlight.predict.serve import (
    CHARTER,
    PRIVATE,
    SITUATION_POSITION,
    VIRTUAL,
    ServeModel,
)
from snowlight.predict.situations import Situation, WeatherClass

if TYPE_CHECKING:
    from snowlight.predict.forecast_values import Forecasts

type Floats = npt.NDArray[np.float64]
type Feels = npt.NDArray[np.int8]
type Cell = tuple[int, int]
"""A unit and a day, both by their place in the pass's own order."""

KEPT_DAYS: Final = 14
"""How many days of feels are kept, and how far back a spell is walked."""
UNREAD: Final = -128
MILD: Final = 127
"""A morning too warm for the rule, as it is kept: only that it was read."""


# --- where each district stands -------------------------------------------------------------------


@dataclass(frozen=True, slots=True, eq=False)
class Places:
    """Each deployed district's part of the rule, in the directory's order."""

    counts: Floats
    rare: Floats
    states: tuple[str | None, ...]
    """In lower case."""
    at: Floats
    """Its middle on the unit sphere (``nan``: no school has a place)."""


def places_of(line: Line, model: ServeModel, known: ColdPlaces) -> Places:
    """The places of the deployed districts, each at the middle of the schools that decide it."""
    points = model.directory.points
    lat, lon = points.lat_e6 * 1e-6, points.lon_e6 * 1e-6
    ids = model.directory.district_ids
    middle = np.full((len(ids), 2), np.nan)
    regular = np.zeros(len(ids), dtype=np.bool_)
    open_flags = (points.kind & (PRIVATE | CHARTER | VIRTUAL)) == 0
    for i, schools in enumerate(model.eligible):
        if schools.size:
            middle[i] = lat[schools].mean(), lon[schools].mean()
            regular[i] = bool(open_flags[schools].any())
    states = [state_of_leaid(leaid) for leaid in ids]
    a, o = np.radians(middle[:, 0]), np.radians(middle[:, 1])
    return Places(
        counts_at(known, ids, middle[:, 0], middle[:, 1]),
        rare_starts(line, ids, states, middle[:, 0], middle[:, 1], regular),
        tuple(None if state is None else state.lower() for state in states),
        np.stack([np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)], axis=1),
    )


# --- the feels ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True, eq=False)
class Felt:
    """How cold each district's morning was last forecast to feel, by day."""

    content: str
    """The directory the districts are of."""
    size: int
    days: Mapping[date, Feels] = field(default_factory=dict)
    file: datetime | None = None
    """When the last file on the host was made, if with the rule on."""

    @classmethod
    def from_json(cls, kept: Mapping[str, object], content: str, size: int) -> "Felt":
        """What the private state kept; nothing of another directory, and no day that does not
        read."""
        table = kept.get("days")
        if kept.get("content") != content or not isinstance(table, Mapping):
            return cls(content, size)
        found: dict[date, Feels] = {}
        for text, value in table.items():
            try:
                raw = zlib.decompress(base64.b64decode(str(value), validate=True))
                feels = np.frombuffer(raw, dtype=np.int8)
                if feels.size == size:
                    found[date.fromisoformat(str(text))] = feels
            except (ValueError, zlib.error):
                continue
        try:
            made = datetime.fromisoformat(str(kept.get("file")))
        except ValueError:
            made = None
        return cls(content, size, found, made)

    def as_json(self) -> dict[str, object]:
        """The same for the private state."""
        return {
            "content": self.content,
            "days": {
                day.isoformat(): base64.b64encode(zlib.compress(feels.tobytes(), 9)).decode()
                for day, feels in sorted(self.days.items())
            },
            **({} if self.file is None else {"file": self.file.isoformat()}),
        }

    def taking(self, forecasts: "Forecasts", days: Sequence[date], line: Line) -> "Felt":
        """With this pass's forecast of ``days``: a district it does not read keeps the last feel
        read for the same day, and the days before the last :data:`KEPT_DAYS` go."""
        first = min(days) - timedelta(days=KEPT_DAYS)
        found = {day: feels for day, feels in self.days.items() if day >= first}
        for day in days:
            if not is_school_day(day):
                continue
            now = found[day].copy() if day in found else np.full(self.size, UNREAD, dtype=np.int8)
            for i, read in forecasts.by_day.get(day, {}).items():
                if read.feels is not None and 0 <= i < self.size:
                    now[i] = max(read.feels, UNREAD + 1) if line.cold(read.feels) else MILD
            found[day] = now
        return Felt(self.content, self.size, found, self.file)

    def on(self, day: date) -> Feels:
        """Every district's feel that day (:data:`UNREAD` where none was read)."""
        found = self.days.get(day)
        return np.full(self.size, UNREAD, dtype=np.int8) if found is None else found

    def cold(self, day: date, line: Line) -> npt.NDArray[np.bool_]:
        """The districts whose morning felt cold enough for the rule."""
        feels = self.on(day)
        return np.asarray((feels != UNREAD) & (feels <= line.settings.feels_none), dtype=np.bool_)


def cold_days_in(kept: Mapping[str, object], content: str, size: int, line: Line) -> set[date]:
    """The days the private state keeps on which some district's morning was that cold: those
    whose lists the learn step reads (:func:`snowlight.predict.cold_days.read_days`)."""
    felt = Felt.from_json(kept, content, size)
    return {day for day in felt.days if felt.cold(day, line).any()}


# --- each morning's chance ------------------------------------------------------------------------


def warned_start(model: ServeModel, index: int, feels: int | None) -> float:
    """What a first extreme cold warning day would read at a district on a morning that feels like
    ``feels``, before its floor and ceiling: by the line, its state's own record, or its class."""
    day = None if model.cold is None else model.cold.day(index, FIRST, feels)
    if day is not None:
        return day.level
    kept = model.alert_record.get(index, {}).get((int(WeatherClass.COLD), False))
    if kept is not None:
        return kept.p
    situation = Situation.of(WeatherClass.COLD, after=False)
    return float(model.p[index, SITUATION_POSITION[situation.key]])


@dataclass(frozen=True, slots=True)
class DaysBefore:
    """What the walk back asks of a day: its classes, who was closed (``None``: nobody was, or it
    is not known), and who of these the lists show with school."""

    classes_on: Callable[[date], Sequence[WeatherClass | None]]
    closed_on: Callable[[date], AbstractSet[int] | None]
    held_on: Callable[[date, Collection[int]], AbstractSet[int]]


@dataclass(slots=True)
class _Spell:
    """One district's spell before a day, as far as it is walked."""

    first: date
    """Its earliest cold morning so far."""
    starts: list[float] = field(default_factory=list)
    """Where each morning with school held started."""
    how: str | None = None
    own: tuple[date, int] | None = None
    """The last one its own list shows with school, and how cold that felt."""


def _near(
    places: Places,
    line: Line,
    asked: Sequence[int],
    held: Collection[int],
    closed: Collection[int],
) -> set[int]:
    """The districts of ``asked`` that count as held by their neighbors': of the districts known
    that morning, ``held`` or ``closed``, enough are within reach and enough of them held."""
    known = np.array([*held, *closed], dtype=np.int64)
    was = np.array([True] * len(held) + [False] * len(closed), dtype=np.bool_)
    there = np.isfinite(places.at[known]).all(axis=1) if known.size else np.zeros(0, dtype=np.bool_)
    known, was = known[there], was[there]
    here = [i for i in asked if bool(np.isfinite(places.at[i]).all())]
    if known.size < line.settings.near_districts or not here:
        return set()
    reach = 2.0 * np.sin(line.settings.near_miles / EARTH_MILES / 2.0)
    around = cKDTree(places.at[known]).query_ball_point(places.at[here], reach)
    return {
        i
        for i, near in zip(here, around, strict=True)
        if len(near) >= line.settings.near_districts
        and int(was[near].sum()) >= line.settings.near_share * len(near)
    }


def _spells(  # noqa: PLR0913, PLR0917 - the rule, the model, the feels and the days before
    line: Line,
    model: ServeModel,
    places: Places,
    felt: Felt,
    before: DaysBefore,
    day: date,
    asked: Iterable[int],
    known: dict[date, tuple[AbstractSet[int], AbstractSet[int]]],
) -> dict[int, _Spell]:
    """The spell of cold mornings before ``day`` of each district ``asked``. ``known`` keeps each
    day's cold districts with school held and closed, so two days of a pass ask once."""
    found = {i: _Spell(day) for i in asked}
    open_ = dict(found)
    at = day - timedelta(days=1)
    while open_ and (day - at).days <= KEPT_DAYS:
        open_ = {i: one for i, one in open_.items() if (one.first - at).days <= line.run_gap}
        if open_ and is_school_day(at):
            classes = before.classes_on(at)
            feels = felt.on(at)
            cold = felt.cold(at, line)
            warned = np.array([weather is WeatherClass.COLD for weather in classes])
            in_cold = np.flatnonzero(cold | warned)
            closed = before.closed_on(at) or frozenset()
            open_ = {i: one for i, one in open_.items() if i not in closed}
            asked_now = [i for i in open_ if cold[i] or warned[i]]
            if asked_now and at not in known:
                left = [i for i in in_cold.tolist() if i not in closed]
                known[at] = before.held_on(at, left), closed & set(in_cold.tolist())
            if asked_now:
                held, shut = known[at]
                near = _near(places, line, [i for i in asked_now if i not in held], held, shut)
                for i in asked_now:
                    one = open_[i]
                    one.first = at
                    if i not in held and i not in near:
                        continue
                    feel = None if feels[i] == UNREAD or not cold[i] else int(feels[i])
                    start = _first(line, model, places, i, feel, warned=bool(warned[i]))
                    if start is None:
                        continue
                    one.starts.append(start)
                    one.how = one.how or ("list" if i in held else "near")
                    if i in held and one.own is None and feel is not None:
                        one.own = at, feel
        at -= timedelta(days=1)
    return found


def _first(  # noqa: PLR0913 - the rule, the model, the district and its morning
    line: Line, model: ServeModel, places: Places, i: int, feels: int | None, *, warned: bool
) -> float | None:
    """Where a morning starts with nothing before it: a warning day at its own start, any other at
    the rule's, never over it."""
    most = warned_start(model, i, feels)
    if warned:
        return most
    counts = places.counts[i]
    if feels is None or not np.isfinite(counts).all():
        return None
    return min(line.start(feels, counts.tolist(), float(places.rare[i])), most)


def mornings(  # noqa: PLR0913 - the rule, the model, the days and what is known of each
    line: Line,
    model: ServeModel,
    places: Places,
    felt: Felt,
    days: Sequence[date],
    *,
    classes: "npt.NDArray[np.int64]",
    advisories: Mapping[Cell, AdvisoryOut],
    before: DaysBefore,
    floor: float,
) -> tuple[dict[Cell, Morning], dict[Cell, Morning]]:
    """Every morning of ``days`` that felt cold enough for the rule, by district and by private
    school: a school takes the nearest public district's with a feel, but for the word that school
    was open, which is said of the district alone. A cold warning day (``warned``) is here for the
    record only: its own rule serves it."""
    found: dict[Cell, Morning] = {}
    schools: dict[Cell, Morning] = {}
    known: dict[date, tuple[AbstractSet[int], AbstractSet[int]]] = {}
    settings = line.settings
    for d, day in enumerate(days):
        if not is_school_day(day):
            continue
        asked = np.flatnonzero(felt.cold(day, line) & np.isfinite(places.counts).all(axis=1))
        if not asked.size:
            continue
        feels = felt.on(day)
        spells = _spells(line, model, places, felt, before, day, asked.tolist(), known)
        for i in asked.tolist():
            feel, spell, out = int(feels[i]), spells[i], advisories.get((i, d))
            counts, state = places.counts[i].tolist(), places.states[i]
            first = _first(line, model, places, i, feel, warned=False)
            if first is None:
                continue
            start = after_these(first, spell.starts, line.lean, floor)
            back = None
            if spell.own is not None and spell.own[1] <= feel + settings.alike:
                back = (day - spell.own[0]).days
            found[i, d] = Morning(
                p=line.served(start, advisory=out is not None, state=state),
                start=start,
                feels=feel,
                n=line.mornings(feel, counts),
                often=line.often(feel, counts),
                own=state in settings.states,
                out=None if out is None else "over" if out.over else "advisory",
                seen=None if out is None else out.seen,
                back=back if back is not None and back <= line.run_gap else None,
                earlier=len(spell.starts),
                how=spell.how,  # type: ignore[arg-type]
                warned=int(classes[i, d]) == int(WeatherClass.COLD),
            )
        if model.private is not None:
            for u, around in enumerate(model.private.neighbors):
                near = next((k for k in around if feels[k] != UNREAD), None)
                mine = None if near is None else found.get((near, d))
                if mine is not None:
                    schools[u, d] = mine.of_a_school()
    return found, schools


def pass_mornings(
    found: tuple[Mapping[Cell, Morning], Mapping[Cell, Morning]],
    model: ServeModel,
    last: Felt,
    days: Sequence[date],
    made: datetime | None,
) -> Mornings:
    """The mornings as the pass gives them to its file, with the days whose feel the last file's
    pass had already (``last``: what the state kept before this pass, ``made``: when the last file
    was made): any other day that moves onto this start or off it moved for a switch, a new version
    or a first read, not for its weather."""
    if made is None or last.file != made:
        return Mornings(*found)
    read = [last.on(day) != UNREAD for day in days]
    private = () if model.private is None else model.private.neighbors
    return Mornings(
        *found,
        steady=frozenset((i, d) for d, on in enumerate(read) for i in np.flatnonzero(on).tolist()),
        steady_schools=frozenset(
            (u, d)
            for d, on in enumerate(read)
            for u, around in enumerate(private)
            if any(on[k] for k in around)
        ),
    )

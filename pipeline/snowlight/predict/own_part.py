"""Each district's own history in its chance of no school (docs/predict.md, "Each district's own
history"; ``own_part:`` in config/predict.yaml).

Some districts have no school more often than the districts around them on the very same mornings,
and some less often. From the states' own school records one number is worked out for each district
(``theta``, log odds: over 0, more often), outside this repository, with how sure it is and how
many storms it rests on. This module turns that number into a small move of the chance on snow and
ice alert days:

* :func:`load` reads the pinned file (``data/records/own/own-ed<n>.csv.gz``). It never raises: a
  file that is missing, cut off, not the pinned bytes, or that names a district of a state whose
  records are never read gives **no part at all** and one loud line, and the pass serves today's
  chances.
* :func:`held` holds the number to what the record can bear (the bounds grow with the storms),
  and lowers a district only where its own file shows a closing.
* :func:`moved` adds it to a chance: ``logit(q1) = logit(q0) + kappa x strength x t + a``, with
  ``a`` one number a state and level, worked out **after** the strengths, so the state's average
  stays where it was. ``a`` never turns a district against its own number: where it would, the
  chance stays. A district without a part keeps its chance to the bit.

Nothing here knows a date, a name or an outcome, and nothing here is fitted: the slopes and bounds
were chosen on Missouri and older Ohio winters and then held for the proof (the docs give it).
"""

import csv
import hashlib
import io
import math
import re
import zlib
from collections.abc import Callable, Iterable, Mapping, Sequence
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, replace
from itertools import pairwise
from pathlib import Path
from typing import Final, Literal

import numpy as np
import numpy.typing as npt

from snowlight.predict.config import OWN_REFUSED, PIPELINE_ROOT, OwnPartSettings
from snowlight.predict.geography import state_of_leaid
from snowlight.schemas.habits import DistrictHabit

type Floats = npt.NDArray[np.float64]
type Bools = npt.NDArray[np.bool_]
type Ints = npt.NDArray[np.int64]
type Kind = Literal["advisory", "warning"]
"""The kind of day a level is for: an advisory, or one of the snow and ice warnings."""

FOLDER: Final = PIPELINE_ROOT / "data" / "records" / "own"
COLUMNS: Final = (
    *("leaid", "state", "m", "v", "n_s", "line", "flags", "tier"),
    *("days", "none", "home", "near", "storms", "winters", "all"),
)
"""The file's header line, exactly."""
SEALED: Final = frozenset({"54", "35"})
"""The first two digits of the ids that may never be in the file (:data:`~snowlight.predict.
config.OWN_REFUSED`): one such row and nothing of the file is used."""
MAX_BYTES: Final = 4_000_000
"""The most the file may unpack to (it is about 90 KB)."""
GUARD: Final = 1
FILED: Final = 2
CHARTER: Final = 4
_ALL_FLAGS: Final = GUARD | FILED | CHARTER

KAPPA: Final[Mapping[Kind, float]] = {"advisory": 0.30, "warning": 0.15}
"""The log odds a chance moves for one unit of ``theta``. An area's storms spread the closed share
by 2 to 4 log odds, so over all the storms that could come a unit of a habit moves the average
chance by about a quarter of itself."""
UP: Final = 2.0
DOWN: Final = 1.0
DOWN_GROWTH: Final = 1.5
GROWTH: Final = 4.0
"""``theta`` counts up to ``UP n/(n+4)`` and down to ``-min(1.5 n/(n+4), DOWN)`` with ``n`` storms
on record: a short record moves a chance little."""
CHARTER_SHARE: Final = 0.5
"""A charter district takes half: its record was never part of the proof."""
LEVEL_OFF: Final[Mapping[str, float]] = {"il": 0.60, "nd": 0.33}
"""What a state's advisory strengths are multiplied by while its own level is not switched on: its
districts close far less often than the class level says, and a move worked out at a level that is
too high is too large in points (``own (1 - own) / served (1 - served)``)."""

_STEPS: Final = 60
_ROUNDS: Final = 40
_HALVINGS: Final = 12
_NUMBER: Final = re.compile(r"-?\d{1,2}\.\d{2}")
_COUNT: Final = re.compile(r"\d{1,4}")
_LEAID: Final = re.compile(r"\d{7}")
_STATE: Final = re.compile(r"[a-z]{2}")
_MOST: Final = 4.0
_LINE_MOST: Final = 0.5
_TIERS: Final = 5
STRICT: Final = frozenset({1, 2})
"""The tiers that say a district holds out. Like a lowering they need the filing guard: a district
that forgets to file its closings looks strict too. A charter district is never one of them."""

OFF: Final = "OWN PART OFF"
"""How the log line begins of a pass that should have served the part and did not."""


class OwnPartError(ValueError):
    """The file is not one that may be used."""


# --- the file ---------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class OwnRow:
    """One district's line of the file."""

    leaid: str
    state: str
    mean: float
    variance: float
    storms: int
    """The storms ``mean`` rests on."""
    line: float
    """Where ``mean`` starts before a storm is looked at: districts built up more densely than
    their neighbors have no school a little less often. 0 for a charter."""
    guard: bool
    """The filing guard holds: the record reads like one that names every day without school."""
    filed: bool
    """It filed a day without school for the weather at least once."""
    charter: bool
    habit: DistrictHabit | None
    """Its line of the "how easily" files (:mod:`snowlight.predict.habit_files`), ready made;
    ``None``: nothing is said of it."""


@dataclass(frozen=True, slots=True)
class OwnFile:
    """The file as read, its bytes the pinned ones."""

    rows: tuple[OwnRow, ...]
    sha256: str

    def by_leaid(self) -> dict[str, OwnRow]:
        """Each district's line."""
        return {row.leaid: row for row in self.rows}


def path_of(edition: int, root: Path = FOLDER) -> Path:
    """Where an edition of the file is."""
    return root / f"own-ed{edition}.csv.gz"


def _number(text: str) -> float:
    if _NUMBER.fullmatch(text) is None:
        raise OwnPartError(f"{text!r} is not a number of two decimals")
    return float(text)


def _count(text: str) -> int:
    if _COUNT.fullmatch(text) is None:
        raise OwnPartError(f"{text!r} is not a count")
    return int(text)


def _row(cells: Sequence[str]) -> OwnRow:
    """One line, every value in the range the form allows."""
    if len(cells) != len(COLUMNS):
        raise OwnPartError(f"a line of {len(cells)} values")
    leaid, state = cells[0], cells[1]
    if _LEAID.fullmatch(leaid) is None or _STATE.fullmatch(state) is None:
        raise OwnPartError("a line without a district id and a state")
    if leaid[:2] in SEALED or state in OWN_REFUSED:
        raise OwnPartError("a district of a state whose records are never read")
    named = state_of_leaid(leaid)
    if named is not None and named.lower() != state:
        raise OwnPartError(f"a district of {named} under {state}")
    mean, variance, line = _number(cells[2]), _number(cells[3]), _number(cells[5])
    storms, flags, tier = _count(cells[4]), _count(cells[6]), _count(cells[7])
    if not (abs(mean) <= _MOST and 0 < variance <= _MOST and abs(line) <= _LINE_MOST):
        raise OwnPartError("a number out of its range")
    if storms < 1 or flags > _ALL_FLAGS or tier > _TIERS:
        raise OwnPartError("a count out of its range")
    guard, filed, charter = bool(flags & GUARD), bool(flags & FILED), bool(flags & CHARTER)
    if guard and not filed:
        raise OwnPartError("a filing guard without a closing on file")
    habit: DistrictHabit | None = None
    if tier:
        days, none, home, near, seen, winters, whole = (_count(cell) for cell in cells[8:])
        if whole > 1 or bool(whole) != charter:
            raise OwnPartError("a charter mark that is not its flag")
        if tier in STRICT and (charter or not guard):
            raise OwnPartError("said to hold out: a charter, or without the filing guard")
        habit = (leaid, tier, days, none, home, near, seen, winters, whole)
    elif any(cells[8:]):
        raise OwnPartError("counts of a district of which nothing is said")
    return OwnRow(leaid, state, mean, variance, storms, line, guard, filed, charter, habit)


def unpacked(data: bytes) -> bytes:
    """The bytes of a gzip file, whole, up to :data:`MAX_BYTES`.

    Raises:
        OwnPartError: not gzip, cut off, more after its end, or too large.
    """
    reader = zlib.decompressobj(wbits=31)
    try:
        found = reader.decompress(data, MAX_BYTES + 1)
    except zlib.error as error:
        raise OwnPartError(f"it does not unpack ({error})") from error
    if len(found) > MAX_BYTES:
        raise OwnPartError("it unpacks to more than it may")
    if not reader.eof:
        raise OwnPartError("it is cut off")
    if reader.unused_data:
        raise OwnPartError("something follows its end")
    return found


def pinned(data: bytes, sha256: str) -> str:
    """The text of bytes that must be the pinned ones.

    Raises:
        OwnPartError: other bytes, or not UTF-8.
    """
    found = hashlib.sha256(data).hexdigest()
    if found != sha256:
        raise OwnPartError(f"its SHA-256 is {found[:12]}, not the pinned {sha256[:12]}")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as error:
        raise OwnPartError("it is not UTF-8") from error


def read(data: bytes, sha256: str) -> OwnFile:
    """The file from its gzip bytes.

    Raises:
        OwnPartError: it is not the pinned file, or a line is not what the form says. One bad line
            and nothing of it is used.
    """
    text = pinned(unpacked(data), sha256)
    lines = list(csv.reader(io.StringIO(text, newline=""), strict=True))
    if not lines or tuple(lines[0]) != COLUMNS:
        raise OwnPartError("its header is another one")
    rows = tuple(_row(cells) for cells in lines[1:])
    if not rows:
        raise OwnPartError("it holds no district")
    if any(b.leaid <= a.leaid for a, b in pairwise(rows)):
        raise OwnPartError("its lines are not sorted by district, each once")
    return OwnFile(rows, sha256)


def load(
    settings: OwnPartSettings, warn: Callable[[str], None], root: Path = FOLDER
) -> OwnFile | None:
    """The pinned file, or ``None`` with one loud line: the pass then serves the chances without
    it. It never raises. Where no file is pinned it says nothing and gives ``None``."""
    if settings.sha256 is None:
        return None
    path = path_of(settings.edition, root)
    try:
        return read(path.read_bytes(), settings.sha256)
    except (OSError, ValueError, csv.Error) as error:
        said = type(error).__name__ if isinstance(error, OSError) else str(error)
        warn(f"{OFF}: {path.name} can't be used ({said}); every chance is served without it")
        return None


# --- one district's number ----------------------------------------------------------------------


def held_all(  # noqa: PLR0913 - what the districts' records say, each by name
    mean: Floats, line: Floats, storms: Floats, *, guard: Bools, filed: Bools, charter: Bools
) -> Floats:
    """The part that counts of each district (``t``); NaN: it has none and keeps its chance.

    Up to the bound. Down to the bound where the filing guard holds; without the guard, only as
    far as districts built up like it (``line``), and a charter not at all; without one closing of
    its own on file, never."""
    share = storms / (storms + GROWTH)
    low, high = -np.minimum(DOWN_GROWTH * share, DOWN), UP * share
    down = np.maximum(mean, np.where(guard, low, np.maximum(np.minimum(line, 0.0), low)))
    down = np.where(filed & (guard | ~charter), down, np.nan)
    return np.where(storms <= 0, np.nan, np.where(mean >= 0, np.minimum(mean, high), down))


def held(  # noqa: PLR0913 - as held_all
    mean: float, line: float, storms: float, *, guard: bool, filed: bool, charter: bool = False
) -> float | None:
    """:func:`held_all` of one district; ``None``: no part."""
    found = float(
        held_all(
            np.array([mean]), np.array([line]), np.array([float(storms)]),
            guard=np.array([guard]), filed=np.array([filed]), charter=np.array([charter]),
        )[0]
    )  # fmt: skip
    return found if math.isfinite(found) else None


@dataclass(frozen=True, slots=True)
class Parts:
    """Every deployed district's part, by directory position."""

    t: Floats
    """:func:`held`; NaN where the district has no part."""
    state: tuple[str, ...]
    """Its state's postal code in small letters; empty where it has none."""
    charter: Bools
    falls: Bools
    """It may be lowered at all: a closing of its own on file, and for a charter the guard."""
    lean: Ints
    """The side its own past days put it on: 1 (no school more often than its neighbors), -1
    (less often) or 0. It is the sign of ``t``, and where ``t`` is held at 0 that of the number
    before it was held. Its chance never moves the other way."""

    @property
    def known(self) -> int:
        """The districts with a part."""
        return int(np.isfinite(self.t).sum())

    def only(self, indexes: Iterable[int]) -> "Parts":
        """The parts of these districts alone."""
        t = np.full(self.t.shape, np.nan)
        kept = sorted(indexes)
        t[kept] = self.t[kept]
        return replace(self, t=t)


def lean_of(t: float, mean: float) -> int:
    """``Parts.lean`` of a district whose number is ``mean`` and is held at ``t``."""
    side = t if t != 0 else mean
    return (side > 0) - (side < 0)


@dataclass(frozen=True, slots=True)
class Standing:
    """What is known of one district today: its line of the file, with this winter's finished
    storms added (:mod:`snowlight.predict.own_winter`)."""

    state: str
    mean: float
    variance: float
    line: float
    storms: int
    guard: bool
    filed: bool
    charter: bool
    step: float | None = None
    """Where ``t`` is held for today, on its way to what the storms of this winter say: it moves
    at most half a unit a night. ``None``: nothing of this winter is in, :func:`held` alone."""

    @property
    def t(self) -> float | None:
        """:func:`held` of these numbers."""
        return held(
            self.mean, self.line, self.storms,
            guard=self.guard, filed=self.filed, charter=self.charter,
        )  # fmt: skip


def standings(file: OwnFile) -> dict[str, Standing]:
    """The file's districts as they stand with nothing of this winter added."""
    return {
        row.leaid: Standing(
            state=row.state,
            mean=row.mean,
            variance=row.variance,
            line=row.line,
            storms=row.storms,
            guard=row.guard,
            filed=row.filed,
            charter=row.charter,
        )
        for row in file.rows
    }


def parts_of(
    deployed: Sequence[str],
    known: Mapping[str, Standing],
    excluded: AbstractSet[str] = frozenset(),
) -> Parts:
    """The parts of the deployed districts. A district of ``known`` that is not among them (merged
    since, or renamed) has no part and gives none to another; one of ``excluded`` (the units that
    are no ordinary district, ``each_school.own_excluded``) has none either."""
    size = len(deployed)
    t = np.full(size, np.nan)
    charter, falls = np.zeros(size, dtype=np.bool_), np.zeros(size, dtype=np.bool_)
    lean = np.zeros(size, dtype=np.int64)
    state = [""] * size
    for index, leaid in enumerate(deployed):
        mine = known.get(leaid)
        if mine is None or leaid in excluded or leaid[:2] in SEALED or mine.state in OWN_REFUSED:
            continue
        found = mine.t if mine.step is None else mine.step
        if found is None:
            continue
        t[index], state[index], charter[index] = found, mine.state, mine.charter
        falls[index] = mine.filed and (mine.guard or not mine.charter)
        lean[index] = lean_of(found, mine.mean)
    return Parts(t, tuple(state), charter, falls, lean)


# --- its strength -------------------------------------------------------------------------------


def strengths(
    settings: OwnPartSettings, state: str, kind: Kind, *, own_level: bool = False
) -> tuple[float, float]:
    """How much of a raise and of a lowering is served in ``state`` on such a day, 0 to 1.
    ``own_level``: the day starts from the state's own level
    (:mod:`snowlight.predict.state_levels`), so :data:`LEVEL_OFF` does not count for it."""
    off = 1.0 if own_level else LEVEL_OFF.get(state, 1.0)
    up, down = settings.up.of(state) * off, settings.down.of(state) * off
    if kind == "warning":
        most = settings.warnings.of(state)
        up, down = min(most, up), min(most, down)
    return settings.serve * up, settings.serve * down


def pushes(
    parts: Parts, settings: OwnPartSettings, kinds: Sequence[Kind], own_level: Bools | None = None
) -> Floats:
    """(districts, levels): ``kappa x strength x t``, before the balance; 0 with no part.
    ``own_level`` (districts, levels): where the level is the state's own (``None``: nowhere)."""
    found = np.zeros((len(parts.state), len(kinds)))
    t = np.nan_to_num(parts.t)
    share = np.where(parts.charter, CHARTER_SHARE, 1.0)
    names = np.array(parts.state)
    for state in sorted(set(parts.state) - {""}):
        mine = names == state
        for column, kind in enumerate(kinds):
            of_state = np.zeros(len(mine), np.bool_) if own_level is None else own_level[:, column]
            for own in (False, True):
                up, down = strengths(settings, state, kind, own_level=own)
                pushed = KAPPA[kind] * np.where(t > 0, up, down) * t * share
                here = mine & (of_state == own)
                found[here, column] = pushed[here]
    return found


# --- the balance --------------------------------------------------------------------------------


def _sigmoid(x: Floats) -> Floats:
    return np.asarray(1.0 / (1.0 + np.exp(-x)), dtype=np.float64)


def _logit(p: Floats) -> Floats:
    return np.asarray(np.log(p / (1.0 - p)), dtype=np.float64)


def _net(push: Floats, a: float, lean: Ints) -> Floats:
    """``push + a``, but never against ``lean``: where the balance would turn a district to the
    other side of its own number, and where it has no side, the move is nothing."""
    whole = push + a
    return np.where(
        lean > 0, np.maximum(whole, 0.0), np.where(lean < 0, np.minimum(whole, 0.0), 0.0)
    )


def balance(level: Floats, push: Floats, share: Floats, lean: Ints) -> float:
    """The one number ``a`` that keeps the mean of ``sigmoid(logit(level) + share x net)``, with
    ``net`` as :func:`_net`, at the mean of ``level``; 0 for no district.

    A bisection: the mean only rises with ``a``. It is at or under the aim where no raise is left,
    and at or over it where no lowering is, so the number lies between the two."""
    if not level.size:
        return 0.0
    odds, aim = _logit(level), float(level.mean())
    low, high = -max(float(push.max()), 0.0), max(-float(push.min()), 0.0)
    for _ in range(_STEPS):
        middle = (low + high) / 2
        if float(_sigmoid(odds + share * _net(push, middle, lean)).mean()) < aim:
            low = middle
        else:
            high = middle
    return (low + high) / 2


@dataclass(frozen=True, slots=True)
class Limit:
    """What a move may not break, by the chances as served."""

    over: Callable[[Floats], Bools]
    """Per district, whether these chances (districts by levels) are too high for it: more days
    without school a winter than is plausible, or an advisory day over its own warning day.
    Never true at the chances without the part."""
    published: Callable[[Floats], Floats]
    """The chances as they are published: whole points between the floor and the ceiling."""


@dataclass(frozen=True, slots=True)
class Moved:
    """The chances with the part in them."""

    p: Floats
    """(districts, levels), NaN where a district has no such level, unrounded. A district that is
    not moved keeps its chance to the bit."""
    touched: Bools
    """(districts, levels): where the part is in."""
    shift: Mapping[str, tuple[float, ...]]
    """Per state, ``a`` of each level (for the log)."""
    held: int
    """The districts whose move was cut short by the limit."""


def _solve(
    level: Floats, push: Floats, share: Floats, group: npt.NDArray[np.str_], parts: Parts
) -> tuple[Floats, dict[str, tuple[float, ...]]]:
    """Every district's move (log odds) with the balance in it, and the balance of each state."""
    move = np.zeros_like(push)
    lean, regular = parts.lean, ~parts.charter
    found: dict[str, tuple[float, ...]] = {}
    for state in np.unique(group[group != ""]).tolist():
        mine = group == state
        numbers: list[float] = []
        for column in range(level.shape[1]):
            here = mine & np.isfinite(level[:, column])
            count = here & regular
            a = balance(level[count, column], push[count, column], share[count], lean[count])
            numbers.append(a)
            move[here, column] = share[here] * _net(push[here, column], a, lean[here])
        found[state] = tuple(numbers)
    return move, found


def moved(  # noqa: PLR0913 - the levels, the parts and what they may do
    level: Floats,
    parts: Parts,
    settings: OwnPartSettings,
    kinds: Sequence[Kind],
    limit: Limit | None = None,
    *,
    own_level: Bools | None = None,
) -> Moved:
    """``level`` (districts by levels: the chances without the part, NaN where a district has no
    such level) with each district's part in it. ``own_level``: as :func:`pushes`.

    The balance is worked out per state and level over its regular districts with a part, once the
    strengths are in: a charter takes the number and does not set it. It never turns a district
    against its own number (:func:`_net`). Two rules come after it and are then worked into it, so
    the average still holds: a district that may not be lowered and would be has no part; and a
    move the ``limit`` refuses is cut short, at worst to nothing."""
    push = pushes(parts, settings, kinds, own_level)
    # A district with no part takes no balance either: its chance is what it was.
    group = np.where(np.isfinite(parts.t), np.array(parts.state, dtype=np.str_), "")
    # A state none of whose strengths is on has no part at all: not even a balance.
    for state in np.unique(group[group != ""]).tolist():
        if not any(any(strengths(settings, state, kind)) for kind in kinds):
            group[group == state] = ""
    share = np.ones(len(group))
    cut = np.zeros(len(group), dtype=np.bool_)

    def solved() -> tuple[Floats, dict[str, tuple[float, ...]]]:
        """The moves, once no district is lowered that may not be."""
        while True:
            move, numbers = _solve(level, push, share, group, parts)
            falling = (group != "") & ~parts.falls & (np.nan_to_num(move) < 0).any(axis=1)
            if not falling.any():
                return move, numbers
            group[falling] = ""

    move, numbers = solved()
    odds = _logit(np.where(np.isfinite(level), level, 0.5))

    def at(moves: Floats) -> Floats:
        return np.where(np.isfinite(level), _sigmoid(odds + moves), np.nan)

    if limit is not None:
        for turn in range(_ROUNDS):
            over = limit.over(limit.published(at(move)))
            if not over.any():
                break
            cut |= over
            # Every move that is refused is cut to the most that fits (a bisection); what still
            # does not fit after half the turns, as the balance moves under it, is nothing.
            whole = share.copy()
            low, high = np.zeros(len(share)), np.where(over & (turn < _ROUNDS // 2), whole, 0.0)
            unit = move / np.where(whole > 0, whole, 1.0)[:, None]
            for _ in range(_HALVINGS):
                middle = (low + high) / 2
                bad = limit.over(limit.published(at(unit * middle[:, None])))
                low, high = np.where(bad, low, middle), np.where(bad, middle, high)
            share = np.where(over, low, share)
            move, numbers = solved()
        else:
            raise OwnPartError("a district's move could not be held to its limit")
    touched = (group != "")[:, None] & np.isfinite(level) & (move != 0)
    return Moved(np.where(touched, at(move), level), touched, numbers, int(cut.sum()))


def describe(moves: Moved, before: Floats, after: Floats, parts: Parts) -> str:
    """One log line of a pass: how many districts a part moves, and by how much at the most, in
    points of the chances as published."""
    change = np.round((after - before) * 100)
    change = np.where(np.isfinite(change), change, 0)
    count = int((change != 0).any(axis=1).sum())
    up, down = (float(change.max()), float(change.min())) if change.size else (0.0, 0.0)
    states = " ".join(
        f"{state} {'/'.join(f'{value:+.2f}' for value in numbers)}"
        for state, numbers in moves.shift.items()
    )
    return (
        f"own part: {parts.known:,} districts have one, {count:,} move ({up:+.0f} to {down:+.0f} "
        f"points), {moves.held:,} held short of a limit; balance {states or 'none'}"
    )

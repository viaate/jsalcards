"""This winter's finished storms in each district's own part (docs/predict.md, "Each district's
own history"; :mod:`snowlight.predict.own_part`).

The file of the states' records ends with last winter. From Jan 4, 2027 the days this pipeline
read itself are added to it, one storm at a time, with the same likelihood the file was made with:

    P(no school | the neighbors) = sigmoid(1.8 ln((k + .5) / (n - k + .5)) + theta + u)

``k`` of ``n`` ordinary districts nearby had no school on the same morning under the same kind of
alert, and ``u`` is one draw per district and storm, so the days of one storm are one look at a
habit. The start is the file's own number and sureness, or for a district no record names, a
normal curve of spread 1 around where districts built up like it start.

**Only proven days count.** They are the labels of ``predictions/learn.json``
(:class:`~snowlight.predict.learn.LearnStore`): no school is half of a district's schools or more,
and open is a district whose list was read that morning and named almost none of them. Everything
else is unknown and left out, never open. A list of closings alone never proves an open day, so a
morning counts only where the district or one of its known neighbors was proven open.

**A storm counts once it is over**: a school day without a snow or ice alert has passed there.
Until then the day after's own level already counts what day one did. And a part moves at most
:data:`NIGHT` a night. Both are worked out again from the labels each time, day by day in order, so
nothing is kept between runs and a label that is taken back is gone from the next one on.
"""

from collections.abc import Mapping, Sequence
from collections.abc import Set as AbstractSet
from dataclasses import dataclass
from datetime import date
from typing import Final

import numpy as np
import numpy.typing as npt
from scipy.sparse import csr_matrix  # type: ignore[import-untyped]
from scipy.spatial import cKDTree  # type: ignore[import-untyped]

from snowlight.directory.points import Points
from snowlight.predict.artifact import SITUATION_KEYS
from snowlight.predict.calendar import school_days, season_of
from snowlight.predict.config import OWN_REFUSED
from snowlight.predict.geography import _chord, _unit_vectors, state_of_leaid
from snowlight.predict.learn import NO_SCHOOL_DIDS, LearnStore
from snowlight.predict.own_part import SEALED, Standing, held_all
from snowlight.predict.situations import Situation, WeatherClass

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]
type Bools = npt.NDArray[np.bool_]

SINCE: Final = date(2027, 1, 4)
"""The first morning that counts: from here on it is known which districts' lists were read whole
(:data:`snowlight.predict.morning_reads.FIRST_DAY`; a test holds the two equal)."""
MILES: Final = (25.0, 35.0, 50.0)
ENOUGH_AROUND: Final = 8
"""The fewest ordinary districts within a radius for it to be the district's."""
ENOUGH_KNOWN: Final = 5
"""The fewest of them with a known morning of the same kind."""
LEAST_SHARE: Final = 0.10
"""A morning without a snow or ice alert counts where at least this share of them (and one) had
no school: a day nobody closed says nothing."""
PULL: Final = 1.8
"""How strongly a district follows the ones around it."""
LINE: Final = -0.35
LINE_MOST: Final = 0.5
"""Where a district starts: ``LINE`` times how much more built up it is than its neighbors (the
log of the schools within :data:`TOWN` miles), held to ``LINE_MOST``."""
TOWN: Final = 10.0
NIGHT: Final = 0.5
"""The most a part moves a night: about 3 points of a 25% chance."""
GRID: Final = np.linspace(-4.0, 4.0, 161)
_NODES, _RAW_WEIGHTS = np.polynomial.hermite_e.hermegauss(7)
_WEIGHTS: Final = _RAW_WEIGHTS / _RAW_WEIGHTS.sum()
SPLIT: Final = (0.2, 0.8)
MOST_CLOSED: Final = 0.9
ODD_AROUND: Final = 8
ODD_DAYS: Final = 2
ODD_MOST: Final = 0.1
FEWER: Final = -1.0
"""The filing guard's two looks at the mornings: open on ``ODD_DAYS`` or more (and over
``ODD_MOST``) of those when ``MOST_CLOSED`` of ``ODD_AROUND`` or more neighbors had none reads as
holes in a record, and only a district with at least one day fewer than its neighbors on the
``SPLIT`` mornings is one that holds."""
CALM, ADVISORY, WARNING = 0, 1, 2
_WARNINGS: Final = frozenset(
    {WeatherClass.SNOW_WARNING, WeatherClass.ICE, WeatherClass.BLIZZARD, WeatherClass.LAKE_SNOW}
)
_CHARTER_KIND: Final = 0x02
_CHUNK: Final = 2048


def _kind(key: str) -> int:
    weather = Situation.from_key(key).weather
    if weather is WeatherClass.ADVISORY:
        return ADVISORY
    return WARNING if weather in _WARNINGS else CALM


KIND_OF: Final[Mapping[str, int]] = {key: _kind(key) for key in SITUATION_KEYS}
"""The kind of a labeled morning by its situation: an advisory, a snow or ice warning, or neither
(a cold or tropical alert is neither)."""


@dataclass(frozen=True, slots=True)
class Around:
    """The deployed districts and the ordinary ones around each."""

    near: csr_matrix
    """(districts, districts): 1 where the column is an ordinary district in the row's radius."""
    line: Floats
    charter: Bools
    counts: Bools
    """The districts that may have a part: not in a state whose records are never read, and none
    of the excluded units."""


def around(ids: Sequence[str], points: Points, excluded: AbstractSet[str]) -> Around:
    """Each deployed district's neighbors and where its part starts, from the directory alone."""
    size = len(ids)
    lon, lat = points.lon_e6.astype(np.float64) / 1e6, points.lat_e6.astype(np.float64) / 1e6
    district = points.district.astype(np.int64)
    inside = district < size
    at = district[inside]
    total = np.bincount(at, minlength=size)
    some = np.maximum(total, 1)
    middle = _unit_vectors(
        np.bincount(at, lon[inside], size) / some, np.bincount(at, lat[inside], size) / some
    )
    chartered = np.bincount(at, (points.kind[inside] & _CHARTER_KIND) > 0, size)
    charter = (total > 0) & (chartered == total)
    counts = np.array(
        [
            leaid[:2] not in SEALED
            and leaid not in excluded
            and (state_of_leaid(leaid) or "").lower() not in OWN_REFUSED
            for leaid in ids
        ],
        dtype=np.bool_,
    ) & (total > 0)
    towns = cKDTree(_unit_vectors(lon, lat)).query_ball_point(
        middle, _chord(TOWN), return_length=True
    )
    built = np.log(np.asarray(towns, dtype=np.float64) + 1.0)
    regular = np.flatnonzero(counts & ~charter)
    rows: list[Ints] = []
    columns: list[Ints] = []
    left = np.flatnonzero(counts)
    tree = cKDTree(middle[regular]) if regular.size else None
    for miles in MILES:
        if tree is None or not left.size:
            break
        found = tree.query_ball_point(middle[left], _chord(miles))
        others = [regular[np.asarray(near, dtype=np.int64)] for near in found]
        others = [near[near != mine] for near, mine in zip(others, left.tolist(), strict=True)]
        enough = np.array([len(near) >= ENOUGH_AROUND for near in others]) | (miles == MILES[-1])
        for mine, near, take in zip(left.tolist(), others, enough.tolist(), strict=True):
            if take and near.size:
                rows.append(np.full(near.size, mine, dtype=np.int64))
                columns.append(near)
        left = left[~enough]
    row = np.concatenate(rows) if rows else np.zeros(0, dtype=np.int64)
    column = np.concatenate(columns) if columns else np.zeros(0, dtype=np.int64)
    near = csr_matrix((np.ones(row.size), (row, column)), shape=(size, size))
    held_by = np.asarray(near.sum(axis=1)).ravel()
    mean = np.asarray(near @ built).ravel() / np.maximum(held_by, 1.0)
    line = np.where(charter | (held_by < 1), 0.0, LINE * (built - mean))
    return Around(near, np.clip(line, -LINE_MOST, LINE_MOST), charter, counts)


@dataclass(frozen=True, slots=True)
class _Mornings:
    """The mornings that count, one value each, and the labeled days in order."""

    unit: Ints
    night: Ints
    """The labeled day's place in ``order``."""
    kind: Ints
    none: Bools
    k: Floats
    n: Floats
    order: Ints
    """Each labeled day's place among the winter's school days."""
    calm: Bools
    """(labeled days, districts): no snow or ice alert there that day, by its own label, or where
    its morning is not known, by most of its known neighbors'."""


def _mornings(store: LearnStore, ids: Sequence[str], where: Around, today: date) -> _Mornings:
    """This winter's mornings from :data:`SINCE` on, each with its neighbors' count."""
    position = {leaid: i for i, leaid in enumerate(ids) if where.counts[i]}
    table = np.array([position.get(leaid, -1) for leaid in store.districts], dtype=np.int64)
    season = season_of(today)
    days = [
        item for item in store.days if SINCE <= item.day < today and season_of(item.day) == season
    ]
    size = len(ids)
    calendar = {
        day: at for at, day in enumerate(school_days(days[0].day, days[-1].day) if days else ())
    }
    days = [item for item in days if item.day in calendar]
    calm = np.zeros((len(days), size), dtype=np.bool_)
    parts: list[tuple[Ints, ...]] = []
    counted: list[tuple[Floats, Floats]] = []
    for night, item in enumerate(days):
        kind = np.full(size, -1, dtype=np.int64)
        none = np.zeros(size, dtype=np.bool_)
        for key, by_did in item.labels.items():
            for did, positions in by_did.items():
                units = table[np.asarray(positions, dtype=np.int64)]
                units = units[units >= 0]
                kind[units] = KIND_OF[key]
                none[units] = did in NO_SCHOOL_DIDS
        known = np.asarray(where.near @ (kind >= 0).astype(np.float64)).ravel()
        quiet = np.asarray(where.near @ (kind == CALM).astype(np.float64)).ravel()
        calm[night] = np.where(kind >= 0, kind == CALM, quiet > known / 2)
        for which in (CALM, ADVISORY, WARNING):
            same = kind == which
            if not same.any():
                continue
            n = np.asarray(where.near @ same.astype(np.float64)).ravel()
            k = np.asarray(where.near @ (same & none).astype(np.float64)).ravel()
            keep = same & (n >= ENOUGH_KNOWN) & (~none | (k < n))
            if which == CALM:
                keep &= k >= np.maximum(1.0, LEAST_SHARE * n)
            units = np.flatnonzero(keep)
            parts.append(
                (
                    units,
                    np.full(units.size, night, dtype=np.int64),
                    np.full(units.size, which, dtype=np.int64),
                    none[units].astype(np.int64),
                )
            )
            counted.append((k[units], n[units]))
    order = np.array([calendar[item.day] for item in days], dtype=np.int64)
    if not parts:
        nothing = np.zeros(0, dtype=np.int64)
        empty = np.zeros(0)
        return _Mornings(
            nothing, nothing, nothing, nothing.astype(np.bool_), empty, empty, order, calm
        )
    unit, night_of, kinds, closed = (np.concatenate([p[j] for p in parts]) for j in range(4))
    return _Mornings(
        unit, night_of, kinds, closed.astype(np.bool_),
        np.concatenate([c[0] for c in counted]), np.concatenate([c[1] for c in counted]),
        order, calm,
    )  # fmt: skip


def _storm(running: Floats) -> Floats:
    """The log likelihood of each district's running storm, its own draw summed out."""
    most = running.max(axis=2, keepdims=True)
    return np.asarray(np.log(np.exp(running - most) @ _WEIGHTS) + most[:, :, 0], dtype=np.float64)


def _means(prior: Floats, likely: Floats) -> Floats:
    curve = prior + likely
    curve = np.exp(curve - curve.max(axis=1, keepdims=True))
    return np.asarray(curve @ GRID / curve.sum(axis=1), dtype=np.float64)


@dataclass(slots=True)
class _Tally:
    """What the filing guard counts over mornings, one row a district."""

    seen: Floats
    filed: Floats
    odd: Floats
    most: Floats
    split: Floats

    @classmethod
    def empty(cls, size: int) -> "_Tally":
        return cls(*(np.zeros(size) for _ in range(5)))

    def add(self, units: Ints, none: Bools, k: Floats, n: Floats) -> None:
        """More mornings, each district at most once."""
        share = k / n
        high = (share >= MOST_CLOSED) & (n >= ODD_AROUND)
        between = (share >= SPLIT[0]) & (share <= SPLIT[1])
        self.seen[units] += 1
        self.filed[units] += none
        self.most[units] += high
        self.odd[units] += high & ~none
        self.split[units] += np.where(between, none - share, 0.0)

    def move(self, units: Ints, into: "_Tally") -> None:
        """Give these districts' counts to ``into`` and start them again."""
        for mine, theirs in (
            (self.seen, into.seen), (self.filed, into.filed), (self.odd, into.odd),
            (self.most, into.most), (self.split, into.split),
        ):  # fmt: skip
            theirs[units] += mine[units]
            mine[units] = 0.0


@dataclass(frozen=True, slots=True)
class Winter:
    """What this winter's mornings add."""

    known: Mapping[str, Standing]
    """Every district with a part to work out: the file's, moved on by this winter's finished
    storms, and those only this winter speaks of."""
    days: int
    """The labeled school days looked at."""
    storms: int
    """The finished storms counted, over all districts."""
    districts: int
    """The districts with at least one."""
    new: int
    """... of them, those the file does not name."""
    gone: int
    """The file's districts that are not in today's directory."""

    def line(self) -> str:
        """One log line."""
        return (
            f"own part, this winter: {self.days} labeled school days since {SINCE:%b} "
            f"{SINCE.day}, {self.storms:,} finished storms in {self.districts:,} districts, "
            f"{self.new:,} of them without a record; {self.gone:,} of the file are not in the "
            "directory"
        )


def of_winter(  # noqa: PLR0913, PLR0917 - the record, the labels, the directory and the day
    known: Mapping[str, Standing],
    store: LearnStore | None,
    ids: Sequence[str],
    points: Points,
    excluded: AbstractSet[str],
    today: date,
) -> Winter:
    """The file's districts (``known``) with this winter's finished storms added, from the labels
    of the live days before ``today`` (``None``: there are none)."""
    gone = len(set(known) - set(ids))
    if store is None or not any(SINCE <= item.day < today for item in store.days):
        return Winter(known, 0, 0, 0, 0, gone)
    where = around(ids, points, excluded)
    mornings = _mornings(store, ids, where, today)
    touched = np.unique(mornings.unit)
    found = dict(known)
    storms = districts = new = 0
    for first in range(0, touched.size, _CHUNK):
        units = touched[first : first + _CHUNK]
        for leaid, standing, count in _replay(known, ids, where, mornings, units):
            new += leaid not in known
            found[leaid] = standing
            storms += count
            districts += 1
    return Winter(found, len(mornings.order), storms, districts, new, gone)


def _replay(  # noqa: PLR0915 - one pass over the nights, in order
    known: Mapping[str, Standing],
    ids: Sequence[str],
    where: Around,
    mornings: _Mornings,
    units: Ints,
) -> list[tuple[str, Standing, int]]:
    """The districts of ``units`` night by night: each one's storms, what the finished ones say,
    and its part on its way there."""
    size = units.size
    names = [ids[i] for i in units.tolist()]
    given = [known.get(name) for name in names]
    mean = np.array(
        [where.line[i] if g is None else g.mean for g, i in zip(given, units, strict=True)]
    )
    spread = np.array([1.0 if g is None else g.variance for g in given])
    line = np.array(
        [where.line[i] if g is None else g.line for g, i in zip(given, units, strict=True)]
    )
    file_storms = np.array([0.0 if g is None else float(g.storms) for g in given])
    file_guard = np.array([g is not None and g.guard for g in given], dtype=np.bool_)
    file_filed = np.array([g is not None and g.filed for g in given], dtype=np.bool_)
    fresh = np.array([g is None for g in given], dtype=np.bool_)
    charter = np.array(
        [where.charter[i] if g is None else g.charter for g, i in zip(given, units, strict=True)],
        dtype=np.bool_,
    )
    prior = -((GRID[None, :] - mean[:, None]) ** 2) / 2 / spread[:, None]
    done, running = np.zeros((size, GRID.size)), np.zeros((size, GRID.size, _NODES.size))
    count_done = np.zeros(size)
    tally_done, tally = _Tally.empty(size), _Tally.empty(size)
    last = np.full(size, -9, dtype=np.int64)
    over = np.zeros(size, dtype=np.bool_)
    step = np.nan_to_num(np.array([(g.t if g is not None else None) or 0.0 for g in given]))
    target = np.array([np.nan if g is None or g.t is None else g.t for g in given])
    now_mean, storms = mean.copy(), np.zeros(size)
    guard, filed = file_guard.copy(), file_filed.copy()
    local = np.full(len(ids), -1, dtype=np.int64)
    local[units] = np.arange(size)
    mine = local[mornings.unit] >= 0
    unit, night_of = local[mornings.unit[mine]], mornings.night[mine]
    kind, none = mornings.kind[mine], mornings.none[mine]
    k, n = mornings.k[mine], mornings.n[mine]
    for night, at in enumerate(mornings.order.tolist()):
        here = np.flatnonzero(night_of == night)
        who = unit[here]
        # A morning after a school day that does not count begins another storm.
        fresh_storm = who[(last[who] >= 0) & (at - last[who] > 1)]
        if fresh_storm.size:
            done[fresh_storm] += _storm(running[fresh_storm])
            running[fresh_storm] = 0.0
            count_done[fresh_storm] += 1
            tally.move(fresh_storm, tally_done)
        changed = np.zeros(size, dtype=np.bool_)
        changed[who] = True
        if here.size:
            tilt = PULL * np.log((k[here] + 0.5) / (n[here] - k[here] + 0.5))
            sign = np.where(none[here], 1.0, -1.0)
            odds = tilt[:, None, None] + GRID[None, :, None] + _NODES[None, None, :]
            running[who] -= np.logaddexp(0.0, -sign[:, None, None] * odds)
            tally.add(who, none[here], k[here], n[here])
            last[who] = at
            over[who] = kind[here] == CALM
        quiet = mornings.calm[night, units] & (last >= 0) & (last < at) & ~over
        over |= quiet
        changed |= quiet
        now = np.flatnonzero(changed)
        if now.size:
            ended = over[now]
            likely = done[now] + np.where(ended[:, None], _storm(running[now]), 0.0)
            storms[now] = count_done[now] + ended
            now_mean[now] = _means(prior[now], likely)
            closed = tally_done.filed[now] + ended * tally.filed[now] > 0
            odd = tally_done.odd[now] + ended * tally.odd[now]
            most = tally_done.most[now] + ended * tally.most[now]
            split = tally_done.split[now] + ended * tally.split[now]
            whole = ~((odd >= ODD_DAYS) & (odd > ODD_MOST * most))
            filed[now] = file_filed[now] | closed
            guard[now] = np.where(
                fresh[now], closed & whole & (split <= FEWER), file_guard[now] & whole
            )
            target[now] = held_all(
                np.where(storms[now] > 0, now_mean[now], mean[now]), line[now],
                file_storms[now] + storms[now],
                guard=guard[now], filed=filed[now], charter=charter[now],
            )  # fmt: skip
        step = np.clip(np.nan_to_num(target), step - NIGHT, step + NIGHT)
    found: list[tuple[str, Standing, int]] = []
    for j in np.flatnonzero(storms > 0).tolist():
        mine_now = given[j]
        state = mine_now.state if mine_now is not None else (state_of_leaid(names[j]) or "").lower()
        if not state:
            continue
        nothing = not np.isfinite(target[j]) and step[j] == 0
        found.append(
            (
                names[j],
                Standing(
                    state=state,
                    mean=float(now_mean[j]),
                    variance=float(spread[j]),
                    line=float(line[j]),
                    storms=int(file_storms[j] + storms[j]),
                    guard=bool(guard[j]),
                    filed=bool(filed[j]),
                    charter=bool(charter[j]),
                    step=None if nothing else float(step[j]),
                ),
                int(storms[j]),
            )
        )
    return found

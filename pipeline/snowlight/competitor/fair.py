"""The fair board: A, B and C on districts chosen before the day, beside the present boards
(docs/competitor.md, "The fair board").

The present boards take a closing or a delay whenever a list shows one, but an open day only of a
district the map has shown on two or more days (:func:`truth.carried`). So their days are chosen
by how they ended: nearly every closing is in and nearly every quiet day is out, and a side gains
by saying higher chances. This board chooses the districts first and reads what they did after.

**The choice** (:data:`CHOICES`, ``fair``). A district is in on a day, at both issues, when one of
these was already true before the day: a station's list carried it in past seasons
(``audiences.json.gz``, built before the winter), or the map showed one of its eligible schools on
a finished day before it in the same school year, as far back as the live host still lists its days
(the newest 30 with a status, about six weeks); and when a list that carries it was read that day.
From :data:`~snowlight.predict.morning_reads.FIRST_DAY` on, that is the list of districts read
whole that morning (:mod:`snowlight.predict.morning_reads`), for both parts; a day whose list never
came has no district. Before it, only the lists known to have gone unread are out
(:data:`UNREAD_LISTS`), with the districts only they carried. Nothing shown on the day itself or
later brings a district in, and the same test holds for a closing, a delay and an open day alike.

**What it did** is the boards' own truth (:func:`truth.outcomes`) with two differences: every
district may read as open, not only a carried one, and one reads as open only when at most a tenth
of its schools showed any status **at any time** that day, so a district whose lines went dark is
unknown (or closed, where the truth keeps the last status), never open. An unknown one is no row,
so the rows left out are counted and shown (``left_out``).

**Two more choices** are scored beside it as a check, and the present board's own on the same kind
of rows: ``lists`` (the past lists alone), ``every`` (every district, a quiet one read as open) and
``board`` (every closing and delay, and the open days of carried districts).

**Two sets of rows**, one row a district and issue, weighted by its eligible schools: ``trial``
(the districts a C file holds: A, B and C on the same rows) and ``winter`` (every district with
winter weather either side could see, a winter alert on our side or snow or ice in the forecast at
one of its ZIP codes, whatever it did: A and B). B is the school-weighted mean over the district's
ZIP codes.

The scoreboard's ``fair`` key holds the scores and, under ``days``, each finished day's sums by
region, from which every number is made: no district, school or ZIP code. **A day's sums stay as
they were once it is scored in full** (:func:`merged`): the host lets go of its days one by one, so
a later run would know less of what was shown before a day, and in the end nothing of the day.

**The second key** (:func:`fair_key`, Dec 23, 2026). The trial's switch reads this board: a switch
from A to C is carried out only while its rows since A last changed show C better too, and C goes
back to A when they show it worse (docs/competitor.md, "The fair key"). It can only hold a switch
back or undo one.
"""

import functools
import json
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Final

import numpy as np
import numpy.typing as npt

from snowlight.competitor import formula, score, trial_score, truth
from snowlight.competitor.pairs import PairFile
from snowlight.competitor.places import Directory, ZipPlaces
from snowlight.competitor.trial_issue import CFile
from snowlight.competitor.truth import Outcome
from snowlight.predict import live_read, morning_reads, trial
from snowlight.predict.config import PredictConfig
from snowlight.predict.geography import REGION_OF, state_of_leaid
from snowlight.schemas.live import DayTimeline

type Floats = npt.NDArray[np.float64]
type Mask = npt.NDArray[np.bool_]
type Ints = npt.NDArray[np.int64]
type Day = dict[str, Any]
"""One finished day's sums (:func:`day_of`)."""

RULE: Final = 1
"""The choice's number: sums made by another are never read."""
READING: Final = 3
"""How the day timelines are read (:func:`truth.told`, :data:`UNREAD_LISTS`): raised when either
changes, so every day the host still lists is scored again and the older ones stay. 3: a district
with a school whose status was taken back is never open."""
CHOICES: Final = ("fair", "lists", "every", "board")
SETS: Final[Mapping[str, tuple[str, ...]]] = {"trial": ("A", "B", "C"), "winter": ("A", "B")}
"""Each set of rows and the models scored on it."""
UNREAD_LISTS: Final[tuple[tuple[str, date, date], ...]] = (
    ("tegna-", date(2026, 12, 17), date(2026, 12, 22)),
)
"""Lists known to have gone unread (the start of their ids, the first day and the last), typed by
hand for the days before :data:`~snowlight.predict.morning_reads.FIRST_DAY`: a district no other
past list carries is out on those days, shown before or not, as its quiet day says nothing. From
that day on the list of districts read says it, and nothing is added here."""
A_CHANGED: Final = date(2026, 12, 22)
"""When the chance the site shows on an alert day last changed its starting levels
(docs/predict.md, "The levels of Dec 22"): days before it score an A no longer shown. The
districts' own history changes it again where it is served (:func:`a_changed`)."""
MIN_STORMS: Final = 8
"""No side is named better before this many storms with :data:`CLOSING_STORM` closed
district-days, the count the trial's rule asks."""
CLOSING_STORM: Final = 3
LEVEL: Final = 0.9
REPS: Final = 2000
SEED: Final = 20261223
CALLS: Final = (0.25, 0.5)
COUNTS: Final = ("rows", "schools", "closed_schools", "days", "closed_days", "delayed")
"""A region's counts, first in its row: rows, their schools, the schools that closed, the
district-days (a district once a day), those that closed, and the rows that were delayed."""
SUMS: Final = ("brier", "log", "chance", "right25", "made25", "right50", "made50")
"""Then, for each model of the set, its sums: the squared error, the log loss and the chance (each
times the schools), and the rows called at 25% and at 50% (those that closed, and all)."""
LEFT_OUT: Final = ("dark", "part")
"""The fair choice's rows with an unknown outcome: a status was shown and taken down in the day,
or one was shown for only some of the schools."""
KEY_STORMS: Final = 5
"""The fair key's storms with :data:`CLOSING_STORM` closed district-days (:func:`fair_key`)."""
KEY_LAST: Final = 6
"""The newest closing storms whose Brier scores send C back to A (:func:`fair_key`)."""


@dataclass(frozen=True, slots=True)
class Districts:
    """The directory's districts as the choice needs them, by index."""

    weight: Floats
    """Eligible schools."""
    region: npt.NDArray[np.str_]
    """The climate region, empty outside the contiguous states."""
    schools: list[npt.NDArray[np.int64]]
    at: Mapping[str, int]


def districts_of(directory: Directory) -> Districts:
    """The districts of ``directory``."""
    schools = truth.district_schools(directory)
    states = [state_of_leaid(leaid) for leaid in directory.district_ids]
    return Districts(
        weight=np.array([len(s) for s in schools], dtype=np.float64),
        region=np.array([REGION_OF.get(s, "") if s else "" for s in states], dtype=np.str_),
        schools=schools,
        at={leaid: k for k, leaid in enumerate(directory.district_ids)},
    )


# --- the choice ----------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Lists:
    """The past seasons' lists: each one's districts, and the school year they were built for."""

    audiences: Mapping[str, frozenset[str]]
    season: int

    @classmethod
    def load(cls, path: Path = live_read.AUDIENCES_PATH) -> "Lists":
        """The committed file.

        Raises:
            ValueError: it is absent or does not read.
        """
        season = live_read.load_audience_season(path)
        if season is None:
            raise ValueError(f"{path.name}: absent")
        return cls(live_read.load_audiences(path), season)

    def carry(self, day: date, at: Mapping[str, int]) -> Mask:
        """The districts a past list carries, but those only lists unread on ``day`` do."""
        return self._on(at, lambda name: not _unread(name, day))

    def silent(self, day: date, at: Mapping[str, int]) -> Mask:
        """The districts only lists unread on ``day`` carry: not in the fair choice that day."""
        return self._on(at, lambda name: _unread(name, day)) & ~self.carry(day, at)

    def _on(self, at: Mapping[str, int], wanted: Callable[[str], bool]) -> Mask:
        found = np.zeros(len(at), dtype=bool)
        for name, leaids in self.audiences.items():
            if wanted(name):
                found[[at[leaid] for leaid in leaids if leaid in at]] = True
        return found


def _unread(name: str, day: date) -> bool:
    return day < morning_reads.FIRST_DAY and any(
        name.startswith(p) and a <= day <= b for p, a, b in UNREAD_LISTS
    )


def shown_before(lit_days: Mapping[date, set[int]], day: date, districts: int) -> Mask:
    """The districts the map showed on a finished day before ``day``, in its school year
    (``lit_days``: the finished days' districts, :func:`truth.districts_shown`)."""
    found = np.zeros(districts, dtype=bool)
    season = live_read.season_of(day)
    for earlier, lit in lit_days.items():
        if season <= earlier < day:
            found[list(lit)] = True
    return found


def ever_shown(timeline: DayTimeline | None, directory: Directory) -> Floats:
    """How many of each district's eligible schools showed a status at any time of the day."""
    count = len(directory.district_ids)
    if timeline is None:
        return np.zeros(count)
    schools = np.array(timeline.schools(), dtype=np.int64)
    schools = schools[schools < len(directory)]
    schools = schools[directory.eligible[schools]]
    return np.bincount(directory.district[schools], minlength=count).astype(np.float64)


@dataclass(frozen=True, slots=True)
class Chosen:
    """One day's districts: which each choice takes, and what each did."""

    take: Mapping[str, Mask]
    """Per choice, the districts in it with a known outcome."""
    closed: Mask
    delayed: Mask
    left_out: Mapping[str, Mask]
    """The districts the fair choice picks whose outcome is unknown, by why (:data:`LEFT_OUT`)."""


def choose(  # noqa: PLR0913, PLR0917 - the day, what the map showed and what was known before it
    day: date,
    told: truth.Told,
    ever: Floats,
    places: Districts,
    past: Mask,
    earlier: Mask,
    carried: Mapping[int, date],
    read: frozenset[int] | None = None,
) -> Chosen:
    """Every choice of ``day`` (``past``: :meth:`Lists.carry`; ``earlier``:
    :func:`shown_before`; ``carried``: the boards' audience, :func:`truth.carried`; ``read``: the
    districts read whole that morning, ``None`` on a day before those are known)."""
    count = len(places.weight)
    shown, back = told.shown, told.taken_back
    anyone = dict.fromkeys(range(count), day)
    did = truth.outcomes(shown, places.schools, day, anyone)
    closed, delayed, quiet = (np.zeros(count, dtype=bool) for _ in range(3))
    for k, outcome in did.items():
        closed[k] = outcome is Outcome.NO_SCHOOL
        delayed[k] = outcome is Outcome.DELAYED
        quiet[k] = outcome is Outcome.OPEN
    on_board = np.zeros(count, dtype=bool)
    on_board[[k for k, first in carried.items() if first <= day]] = True
    taken = np.array([not back.isdisjoint(s.tolist()) for s in places.schools], dtype=bool)
    dark = (ever > truth.OPEN_MAX_SHARE * places.weight) | taken
    was_read = np.full(count, read is None, dtype=bool)
    was_read[[k for k in read or () if k < count]] = True
    known = closed | delayed | (quiet & ~dark)
    picked = (past | earlier) & was_read
    return Chosen(
        take={
            "fair": known & picked,
            "lists": known & past & was_read,
            "every": known,
            "board": closed | delayed | (quiet & on_board & was_read & ~taken),
        },
        closed=closed,
        delayed=delayed,
        left_out={
            "dark": picked & quiet & dark,
            "part": picked & ~closed & ~delayed & ~quiet,
        },
    )


@dataclass(frozen=True, slots=True)
class Choices:
    """What says which districts each choice takes on a day, and what they did: the run's inputs,
    as the boards have them (:func:`days_from`)."""

    timelines: Mapping[date, DayTimeline]
    told_by_day: Mapping[date, truth.Told]
    carried: Mapping[int, date]
    final: frozenset[date]
    directory: Directory
    lists: Lists
    read_by_day: Mapping[date, frozenset[int] | None]
    places: Districts
    lit: Mapping[date, set[int]]
    """The districts shown on each finished day (:func:`truth.districts_shown`)."""

    @classmethod
    def of(  # noqa: PLR0913, PLR0917 - the run's inputs, as the boards have them
        cls,
        timelines: Mapping[date, DayTimeline],
        told_by_day: Mapping[date, truth.Told],
        carried: Mapping[int, date],
        final: frozenset[date],
        directory: Directory,
        lists: Lists,
        read_by_day: Mapping[date, frozenset[int] | None] | None,
    ) -> "Choices":
        """The choices of a run on these inputs."""
        lit = {day: truth.districts_shown(t.shown, directory) for day, t in told_by_day.items()}
        places = districts_of(directory)
        return cls(
            timelines, told_by_day, carried, final, directory, lists, read_by_day or {}, places, lit
        )

    def takes(self, day: date) -> bool:
        """Whether ``day`` is one to choose for: finished, one the truth scores, and in the school
        year the past lists were built for."""
        return (
            day in self.final
            and truth.scored(day)
            and live_read.season_of(day).year == self.lists.season
        )

    def on(self, day: date) -> tuple[Chosen, bool | None]:
        """``day``'s districts by every choice, and whether the list of districts read that morning
        was there (``None``: a day before it)."""
        places, lists = self.places, self.lists
        asked = day >= morning_reads.FIRST_DAY
        read = self.read_by_day.get(day) if asked else None
        earlier = shown_before(self.lit, day, len(places.weight))
        chosen = choose(
            day,
            self.told_by_day.get(day, truth.Told()),
            ever_shown(self.timelines.get(day), self.directory),
            places,
            lists.carry(day, places.at),
            earlier & ~lists.silent(day, places.at),
            self.carried,
            (read or frozenset()) if asked else None,
        )
        return chosen, read is not None if asked else None


# --- one day's sums ------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Chances:
    """One issue's chances by district (NaN: none)."""

    a: Floats
    b: Floats
    c: Floats
    alert: Mask
    wintry: Mask
    """Snow or ice in the forecast at one of the district's ZIP codes."""


def chances_of(
    pair: PairFile, c_file: CFile | None, directory: Directory, zips: ZipPlaces, places: Districts
) -> Chances:
    """A, B and C of one issue at every district (C by its LEAID, so a C file of an earlier
    edition reads too)."""
    count = len(places.weight)
    a, c = np.full(count, np.nan), np.full(count, np.nan)
    alert = np.zeros(count, dtype=bool)
    a[list(pair.ours.p)] = list(pair.ours.p.values())
    alert[[k for k, on in pair.ours.alert.items() if on]] = True
    eligible = np.flatnonzero(directory.eligible)
    district, zip_of = directory.district[eligible], zips.school_zip[eligible]
    theirs = formula.chance(pair.theirs.value)[zip_of]
    on_grid = ~np.isnan(pair.theirs.value[zip_of])
    schools = np.bincount(district[on_grid], minlength=count)
    total = np.bincount(district[on_grid], theirs[on_grid], count)
    b = np.where(schools > 0, total / np.maximum(schools, 1), np.nan)
    snow = pair.theirs.wintry
    wintry = (
        np.zeros(count, dtype=bool)
        if snow is None
        else np.bincount(district, snow[zip_of].astype(np.float64), count) > 0
    )
    for row in () if c_file is None else c_file.rows:
        k = places.at.get(row.leaid)
        if k is not None:
            c[k] = row.c / 100
    return Chances(a, b, c, alert, wintry)


def _number(value: float) -> float | int:
    """A sum as stored: to 4 places, an integer where it is one."""
    found = round(float(value), 4)
    return int(found) if found.is_integer() else found


def sums_of(p: Floats, y: Floats, w: Floats) -> list[float]:
    """One model's :data:`SUMS` on rows."""
    q = np.clip(p, score.EPS, 1 - score.EPS)
    found = [
        float(np.sum(w * (p - y) ** 2)),
        float(-np.sum(w * (y * np.log(q) + (1 - y) * np.log(1 - q)))),
        float(np.sum(w * p)),
    ]
    for threshold in CALLS:
        called = p >= threshold - trial_score.TOL
        found += [float(np.sum(called * y)), float(np.sum(called))]
    return found


def order_of(p: Floats, y: Floats) -> float:
    """Over every closed row paired with every row not closed: how many times the closed one had
    the higher chance, a tie counting half."""
    up, down = np.sort(p[y > 0.5]), np.sort(p[y <= 0.5])  # noqa: PLR2004 - a 0/1 label
    under = np.searchsorted(down, up, side="left")
    over = np.searchsorted(down, up, side="right")
    return float(np.sum(under + over) / 2)


def day_of(
    day: date,
    chosen: Chosen,
    issues: Sequence[Chances],
    places: Districts,
    *,
    listed: bool | None = None,
) -> Day:
    """A finished day's sums over its issues: per set and choice, each region's :data:`COUNTS`
    and each model's :data:`SUMS`; the pairs within an issue and each model's right ones
    (``order``); the rows the fair choice leaves out as unknown (``left_out``, :data:`LEFT_OUT`);
    the regions with a winter alert on our side (``alert``), which make the storms; and whether
    the list of districts read that morning was there (``listed``; ``None``: a day before it)."""
    rows: dict[str, dict[str, dict[str, list[float | int]]]] = {}
    order: dict[str, dict[str, list[float | int]]] = {}
    left_out: dict[str, list[int]] = {}
    known = (places.weight > 0) & (places.region != "")

    def able(name: str, found: Chances) -> Mask:  # a row of the set, whatever the choice
        kept = found.alert | found.wintry if name == "winter" else ~np.isnan(found.c)
        return np.asarray(known & kept & ~np.isnan(found.a) & ~np.isnan(found.b))

    alert: set[str] = set()
    for found in issues:
        alert |= set(places.region[found.alert & known & ~np.isnan(found.a)].tolist())
    for name, models in SETS.items():
        left = [
            sum(int(np.sum(chosen.left_out[w] & able(name, f))) for f in issues) for w in LEFT_OUT
        ]
        if any(left):
            left_out[name] = left
        for choice in CHOICES:
            regions: dict[str, Floats] = {}
            pairs = np.zeros(1 + len(models))
            seen: dict[str, set[int]] = {}
            for found in issues:
                take = np.flatnonzero(chosen.take[choice] & able(name, found))
                if not take.size:
                    continue
                y, w = chosen.closed[take].astype(np.float64), places.weight[take]
                ps = [{"A": found.a, "B": found.b, "C": found.c}[m][take] for m in models]
                closed = float(np.sum(y))
                pairs += [closed * (len(y) - closed), *(order_of(p, y) for p in ps)]
                for region in np.unique(places.region[take]).tolist():
                    at = places.region[take] == region
                    seen.setdefault(region, set()).update(take[at].tolist())
                    counts = [
                        float(np.sum(at)),
                        float(np.sum(w[at])),
                        float(np.sum(w[at] * y[at])),
                        0.0,
                        0.0,
                        float(np.sum(chosen.delayed[take[at]])),
                    ]
                    sums = [s for p in ps for s in sums_of(p[at], y[at], w[at])]
                    regions[region] = regions.get(region, 0.0) + np.array(counts + sums)
            for region, ks in seen.items():
                regions[region][3] = len(ks)
                regions[region][4] = int(np.sum(chosen.closed[list(ks)]))
            if regions:
                rows.setdefault(name, {})[choice] = {
                    r: [_number(v) for v in values] for r, values in sorted(regions.items())
                }
                order.setdefault(name, {})[choice] = [_number(v) for v in pairs]
    return {
        "day": day.isoformat(),
        "reading": READING,
        "issues": len(issues),
        "c_issues": sum(1 for found in issues if not np.all(np.isnan(found.c))),
        "alert": sorted(alert),
        "listed": listed,
        "rows": rows,
        "order": order,
        "left_out": left_out,
    }


def days_from(  # noqa: PLR0913, PLR0917 - the run's inputs, as the boards have them
    pairs: Sequence[PairFile],
    timelines: Mapping[date, DayTimeline],
    told_by_day: Mapping[date, truth.Told],
    carried: Mapping[int, date],
    final: frozenset[date],
    directory: Directory,
    zips: ZipPlaces,
    c_files: Mapping[tuple[date, str], CFile],
    lists: Lists,
    read_by_day: Mapping[date, frozenset[int] | None] | None = None,
) -> dict[date, Day]:
    """Every finished day (``final``: only those the host still tells of) the truth scores with a
    pair of the directory in use, in the school year the past lists were built for: a later build
    has seen this winter's lists, so a day of an earlier year is never chosen by it.
    ``carried``: the boards' audience (:func:`snowlight.competitor.cli.audience_of`), for their own
    choice.
    ``read_by_day``: from :data:`~snowlight.predict.morning_reads.FIRST_DAY` on, each day's
    districts read whole that morning (``None`` or absent: the list never came)."""
    choices = Choices.of(timelines, told_by_day, carried, final, directory, lists, read_by_day)
    by_day: dict[date, list[PairFile]] = {}
    for pair in pairs:
        if choices.takes(pair.day) and not directory.edition_of(pair.directory):
            by_day.setdefault(pair.day, []).append(pair)
    found: dict[date, Day] = {}
    for day, issues in sorted(by_day.items()):
        chosen, listed = choices.on(day)
        chances = [
            chances_of(p, c_files.get((day, p.issue.value)), directory, zips, choices.places)
            for p in sorted(issues, key=lambda p: p.issue.value)
        ]
        found[day] = day_of(day, chosen, chances, choices.places, listed=listed)
    return found


# --- the scores ----------------------------------------------------------------------------------


def storms_of(days: Iterable[Mapping[str, Any]]) -> dict[tuple[str, str], str]:
    """Each region and day with an alert to its storm, ``region:first-day``: days at most one
    calendar day apart are one storm."""
    by_region: dict[str, list[str]] = {}
    for item in sorted(days, key=lambda d: str(d["day"])):
        for region in item["alert"]:
            by_region.setdefault(region, []).append(item["day"])
    found: dict[tuple[str, str], str] = {}
    for region, dates in by_region.items():
        first = last = dates[0]
        for day in dates:
            if date.fromisoformat(day) - date.fromisoformat(last) > timedelta(days=1):
                first = day
            found[(region, day)] = f"{region}:{first}"
            last = day
    return found


def _r(value: float) -> float:
    return round(float(value), 5)


def by_storm(
    days: Iterable[Mapping[str, Any]], name: str, choice: str, storms: Mapping[tuple[str, str], str]
) -> dict[str, Floats]:
    """One set's sums by one choice over ``days``, by storm (a region's day with no alert, only
    snow or ice in the forecast, is a storm of its own)."""
    found: dict[str, Floats] = {}
    for item in days:
        for region, values in (item["rows"].get(name, {}).get(choice) or {}).items():
            storm = storms.get((region, item["day"]), f"{region}:{item['day']}:forecast")
            found[storm] = found.get(storm, 0.0) + np.array(values, dtype=np.float64)
    return found


def scores(
    days: Sequence[Mapping[str, Any]], name: str, choice: str, storms: Mapping[tuple[str, str], str]
) -> dict[str, Any]:
    """One set's scores by one choice over ``days``: the counts, each model's, and the gap in
    Brier score between each two with its 90% range over whole storms (:func:`by_storm`)."""
    models = SETS[name]
    clusters = by_storm(days, name, choice, storms)
    order = np.zeros(1 + len(models))
    n_days = 0
    for item in days:
        if item["rows"].get(name, {}).get(choice):
            n_days += 1
            order += np.array(item["order"][name][choice], dtype=np.float64)
    if not clusters:
        return {"rows": 0}
    table = np.array([clusters[s] for s in sorted(clusters)])
    total = dict(zip(COUNTS, table.sum(axis=0), strict=False))
    schools = total["schools"]
    closed_in = table[:, COUNTS.index("closed_days")]
    closing = int(np.sum(closed_in >= CLOSING_STORM))
    sides: dict[str, dict[str, Any]] = {}
    errors: dict[str, Floats] = {}
    for at, model in enumerate(models):
        part = table[:, len(COUNTS) + at * len(SUMS) :][:, : len(SUMS)]
        errors[model] = part[:, 0]
        mine = dict(zip(SUMS, part.sum(axis=0), strict=True))
        sides[model] = {
            "brier": _r(mine["brier"] / schools),
            "log_loss": _r(mine["log"] / schools),
            "mean": _r(mine["chance"] / schools),
            "order": None if order[0] <= 0 else _r(order[1 + at] / order[0]),
            **{k: int(mine[k]) for k in SUMS[3:]},
        }
    return {
        **{k: int(total[k]) for k in COUNTS},
        "closed_share": _r(total["closed_schools"] / schools),
        "scored_days": n_days,
        "storms": len(clusters),
        "closed_storms": int(np.sum(closed_in > 0)),
        "closing_storms": closing,
        "models": sides,
        "gaps": [
            gap(one, other, errors, table[:, COUNTS.index("schools")], closing)
            for one, other in (("A", "B"), ("A", "C"), ("B", "C"))
            if other in models
        ],
    }


def gap(
    one: str, other: str, errors: Mapping[str, Floats], schools: Floats, closing: int
) -> dict[str, Any]:
    """``one``'s Brier score less ``other``'s (above 0: ``other`` is better), its range over
    resampled storms, and the side it names better: none while the range holds 0 or fewer than
    :data:`MIN_STORMS` storms closed :data:`CLOSING_STORM` district-days."""
    diff = errors[one] - errors[other]
    value = float(np.sum(diff) / np.sum(schools))
    n = len(diff)
    found: dict[str, Any] = {"of": one, "less": other, "brier": _r(value), "range": None}
    ahead = None
    if n > 1:
        picks = np.random.default_rng(SEED).integers(0, n, size=(REPS, n))
        drawn = np.sum(diff[picks], axis=1) / np.sum(schools[picks], axis=1)
        tail = 100 * (1 - LEVEL) / 2
        low, high = (_r(v) for v in np.percentile(drawn, [tail, 100 - tail]))
        found["range"] = [low, high]
        if closing >= MIN_STORMS and (low > 0 or high < 0):
            ahead = other if low > 0 else one
    found["ahead"] = ahead
    return found


@functools.cache
def a_changed() -> date:
    """The last day before the A shown today: :data:`A_CHANGED`, or the later day the config gives
    for the districts' own history (``own_part.a_changed``; docs/predict.md, "Each district's own
    history"). It counts wherever it is set, with that history served or not: taken back, A
    changed once more, and the days that had it are not today's A's."""
    own = PredictConfig.load().own_part
    return max(A_CHANGED, own.a_changed) if own.a_changed else A_CHANGED


def since_change(days: Iterable[Day]) -> list[Day]:
    """The days that score the A shown today: those after :func:`a_changed`."""
    return [d for d in days if d["day"] > a_changed().isoformat()]


def fair_key(days: Iterable[Day], through: date) -> dict[str, Any]:
    """What this board says of the trial's switch (docs/competitor.md, "The fair key"), on its
    ``trial`` rows by the ``fair`` choice, of the days since A last changed, up to ``through`` and
    of that day's winter (the rule's own days). ``agrees``: they rest on :data:`KEY_STORMS` storms
    or more with :data:`CLOSING_STORM` closed district-days, and the low end of the 90% range over
    storms of A's Brier less C's is above 0. ``behind``: over the newest :data:`KEY_LAST` of those
    storms, C's Brier is above A's. With too few rows for either it is false."""
    winter = trial.winter_of(through)
    mine = [
        d
        for d in since_change(days)
        if (day := date.fromisoformat(d["day"])) <= through and trial.winter_of(day) == winter
    ]
    storms = storms_of(mine)
    scored = scores(mine, "trial", "fair", storms)
    gain = next((g for g in scored.get("gaps", ()) if (g["of"], g["less"]) == ("A", "C")), None)
    low = None if gain is None or gain["range"] is None else gain["range"][0]
    closing = {
        storm: values
        for storm, values in by_storm(mine, "trial", "fair", storms).items()
        if values[COUNTS.index("closed_days")] >= CLOSING_STORM
    }
    last = sorted(closing, key=lambda s: (s.split(":")[1], s.split(":")[0]))[-KEY_LAST:]
    total = np.sum([closing[s] for s in last], axis=0) if last else None
    a, c = (
        None
        if total is None
        else _r(total[len(COUNTS) + at * len(SUMS)] / total[COUNTS.index("schools")])
        for at in (0, SETS["trial"].index("C"))
    )
    return {
        "storms": len(closing),
        "need_storms": KEY_STORMS,
        "gain": None if gain is None else gain["brier"],
        "low": low,
        "agrees": len(closing) >= KEY_STORMS and low is not None and low > 0,
        "last": {"storms": len(last), "A": a, "C": c},
        "behind": a is not None and c is not None and c > a,
    }


def knows_more(before: Day, item: Day) -> bool | None:
    """Whether ``item``, a day's new sums, takes the place of those held, ``before`` (the three
    cases of :func:`merged`); ``None`` where it scores fewer issues, so it changes nothing."""
    more = [item[k] - before[k] for k in ("issues", "c_issues")]
    if min(more) < 0:
        return None
    came = bool(item["listed"]) and before.get("listed") is False
    return max(more) > 0 or item["reading"] != before["reading"] or came


def merged(held: Mapping[date, Day], new: Mapping[date, Day]) -> list[Day]:
    """The days, oldest first. One held stays as it is, as each run knows less than the one before
    of what was shown before that day, but for three cases: the day scores more issues now, or more
    with C, and no fewer of either; it was held by another reading of the timelines
    (:data:`READING`) and scores no fewer; or the list of districts read that morning, which had
    not come (``listed``), has. The present boards' own choice (``board``) is taken from
    the new scoring whenever that scores no fewer, as those boards go on counting a district shown
    for the second time later. A day the truth no longer scores is dropped."""
    found = dict(held)
    for day, item in new.items():
        before = held.get(day)
        if before is None:
            found[day] = item
        elif (again := knows_more(before, item)) is not None:
            found[day] = item if again else _with_board(before, item)
    return [found[day] for day in sorted(found) if truth.scored(day)]


def _with_board(before: Day, item: Day) -> Day:
    """``before`` with the present boards' choice as ``item`` has it."""
    found = dict(before)
    for part in ("rows", "order"):
        found[part] = {
            name: choices
            for name in SETS
            if (
                choices := {c: v for c, v in before[part].get(name, {}).items() if c != "board"}
                | {c: v for c, v in item[part].get(name, {}).items() if c == "board"}
            )
        }
    return found


def board(days: Sequence[Day]) -> dict[str, Any]:
    """The scoreboard's ``fair`` key: each set's scores by each choice, the same by the fair one
    on the days since A last changed, and the days' sums."""
    storms = storms_of(days)
    changed = since_change(days)
    return {
        "rule": RULE,
        "since": days[0]["day"] if days else None,
        "through": days[-1]["day"] if days else None,
        "a_changed": a_changed().isoformat(),
        "min_storms": MIN_STORMS,
        "closing_storm": CLOSING_STORM,
        "sets": {
            name: {choice: scores(days, name, choice, storms) for choice in CHOICES}
            for name in SETS
        },
        "since_change": {name: scores(changed, name, "fair", storms) for name in SETS},
        "left_out": {
            name: {
                why: sum(d["left_out"].get(name, [0] * len(LEFT_OUT))[at] for d in days)
                for at, why in enumerate(LEFT_OUT)
            }
            for name in SETS
        },
        "days": list(days),
    }


def held_days(scoreboard: bytes | None) -> dict[date, Day]:
    """The days' sums the published scoreboard holds: none when there is none, it is from before
    this board, or its sums are of another rule.

    Raises:
        ValueError: its ``fair`` key does not read.
    """
    if scoreboard is None:
        return {}
    try:
        body = json.loads(scoreboard)
        fair = body.get("fair")
        if fair is None or fair["rule"] != RULE:
            return {}
        found: dict[date, Day] = {}
        for item in fair["days"]:
            for name, choices in item["rows"].items():
                width = len(COUNTS) + len(SETS[name]) * len(SUMS)
                for choice, regions in choices.items():
                    if len(item["order"][name][choice]) != 1 + len(SETS[name]):
                        raise ValueError("a day's order is of another width")
                    if any(len(values) != width for values in regions.values()):
                        raise ValueError("a region's sums are of another width")
            if any(len(item["left_out"][name]) != len(LEFT_OUT) for name in item["left_out"]):
                raise ValueError("a day's left-out rows are of another width")
            _ = (*(int(item[k]) for k in ("reading", "issues", "c_issues")), list(item["alert"]))
            found[date.fromisoformat(item["day"])] = item
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise ValueError(f"the fair board's days do not read ({error!r})") from error
    return found


def summary_line(found: Mapping[str, Any]) -> str:
    """One line of the run's log: the fair choice's scores where C has one."""
    scored = found["sets"]["trial"]["fair"]
    if not scored["rows"]:
        return "no rows with a trial chance"
    sides = ", ".join(f"{m} {s['brier']:.3f}" for m, s in scored["models"].items())
    return (
        f"{scored['rows']} rows, {scored['closing_storms']} storms with "
        f"{CLOSING_STORM} or more closed district-days: Brier {sides}"
    )

"""How early (live): how far ahead of a closing each chance rose, A beside B and C, with the open
days beside them (docs/competitor.md, "How early (live)").

``competitor score`` writes ``v1/competitor/leadtime.json`` on the live host, beside the
leaderboard and in the same commit. Its rows are the leaderboard's own on the live board, one per
district and finished live school day (a district-day): each labeled district with a known outcome
by the board's truth (:mod:`truth`), closed (no school) or open (open or delayed), whatever issue
it was scored at. For each one, each chance as it stood at fixed times before 7 AM on the
district's own clock (:data:`LEADS`), and, for a closing, the hours ahead at which each first
stood at 10%, 25% and 50% within the 31 hours before 7 AM (:data:`WINDOW`).

* **A** (the chance without the test step, as every board reads it: :func:`served.ours_on`) as
  every pass published it: the live host's own commit history of ``predictions/latest.json``,
  which keeps every version since Oct 20, 2026. At a moment, A is the version at or before it
  (:class:`Passes`); a version that does not hold the day (the file takes on a day at midnight
  Los Angeles time the day before), shows no forecast for the district there, or is of another
  directory edition than the rows gives A no number then.
* **B** (the competitor's formula) and **C** (the trial) are made twice a school day, at the
  evening issue (03:00 UTC) and the morning issue (11:00 UTC) of the day (:mod:`pairs`,
  :mod:`trial_issue`): at a moment each is its value at the newest of the day's two issues at or
  before it, and has no number before the evening issue or where that issue's file is missing or
  does not hold the district. B per district is the school-weighted mean over its ZIP codes, as
  the board's district-day unit has it; C is the C file's own.

For each day it keeps sufficient statistics only, like the leaderboard: per lead and comparison
(:data:`COMPARISONS`: each model in it holding a number on the row) each model's histogram of
closed and open district-days in tenths of a percent (:class:`leaderboard.Rows`), and per
comparison (each model with a number at some moment of the window) each model's first-reach
times among the closings in tenths of an hour ahead, with those that never reached each
threshold. The file holds aggregates only: no district, school or ZIP code. Each day carries a
digest of what it was counted from (its edition, its districts' outcomes, the B and C issues it
had and :data:`METHOD`): a day is counted again only when that changes (a later day widened the
audience, a C file came), as reading every version again on every run would cost minutes. Days
never counted go first, newest first, then days to count again, newest first, at most
:data:`MAX_DAYS` a run of which at most :data:`MAX_RECOUNTS` counted again, read within
:data:`BUDGET`; the rest wait for the next run. Each day reads the versions of its window
(:func:`window_of`: the 31 hours before the earliest 7 AM of :data:`ZONES` to the latest). Days
are appended and never pruned, but for a held day the truth does not score (a planned break day,
:func:`truth.scored`), which is dropped; a held file that does not read is never written over. The
file also keeps how many runs in a row had days to count and counted none (``stalled_runs``), so
the job can say so plainly once it is :data:`STALLED` or more.
"""

import hashlib
import json
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Final, Protocol
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.competitor import leaderboard, pairs, score, served, truth
from snowlight.competitor.pairs import Issue
from snowlight.competitor.trial_board import BoardIssue, same_edition
from snowlight.competitor.trial_issue import CFile, zulu
from snowlight.directory.zones import ZONE_OVERRIDES
from snowlight.weather.timezones import IANA_ZONES

type Floats = npt.NDArray[np.float64]
type Entry = dict[str, Any]
"""One day as the file holds it."""

KEY: Final = pairs.LEADTIME_KEY
SCHEMA_VERSION: Final = 1
METHOD: Final = 1
"""How a day is counted: a new method counts every day again (it is in every day's digest)."""
SCALE: Final = leaderboard.SCALE
SEVEN: Final = time(7, 0)
"""The hour every lead counts back from, on the district's own clock."""
LEADS: Final = (31, 24, 15, 10, 1)
"""Hours before 7 AM: midnight the day before, 7 AM the day before, 4 PM, 9 PM and 6 AM."""
WINDOW: Final = timedelta(hours=LEADS[0])
"""How far back a first reach is looked for: from midnight the day before."""
THRESHOLDS: Final = (10, 25, 50)
"""The first-reach thresholds, in percent."""
TENTH_OF_HOUR: Final = 360
"""A first reach's hours ahead are kept in tenths of an hour (seconds per tenth), rounded down."""
MODELS: Final = ("A", "B", "C")
COMPARISONS: Final[Mapping[str, tuple[str, ...]]] = {
    "a": ("A",),
    "ab": ("A", "B"),
    "ac": ("A", "C"),
    "abc": ("A", "B", "C"),
}
TOL: Final = 1e-9
MAX_DAYS: Final = 4
"""The most days counted in one run."""
MAX_RECOUNTS: Final = 2
"""The most of a run's days that are counted again (their digest changed): a day never counted
comes first, so a new day never waits behind the board's truth changing older ones."""
BUDGET: Final = timedelta(minutes=4)
"""How long a run reads versions: a day whose versions are not all read by then waits."""
STALLED: Final = 3
"""Runs in a row with days to count and none counted, from which the job warns."""
ISSUES: Final = (Issue.EVENING, Issue.MORNING)
ZONES: Final = tuple(sorted({*IANA_ZONES.values(), *(z for o in ZONE_OVERRIDES for z in o.zones)}))
"""Every time zone a district can have: the directory's (the NWS codes' zones,
``weather.timezones.IANA_ZONES``, and the places that keep another time,
``directory.zones.ZONE_OVERRIDES``). A day's window holds every row's 31 hours in each of them; a
district our file gives any other zone is left out, as one it gives none."""


class LeadTimeError(ValueError):
    """A lead-time file that does not read."""


class Passes(Protocol):
    """Our published file as every pass left it (the live host's commits of it)."""

    def commits(self, since: datetime, until: datetime) -> Sequence[tuple[datetime, str]]:
        """Every version committed after ``since`` and at or before ``until``, with the newest
        at or before ``since`` first (when there is one), oldest first, as ``(moment, id)``."""
        ...

    def read(self, version: str) -> bytes:
        """One version's body."""
        ...


# --- the rows ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Day:
    """One finished live school day's district-days: each labeled district with a known outcome
    (its index in ``edition``), 1 closed or 0 open (open or delayed), and B and C at each issue
    (NaN where the issue's file is missing or does not hold the district)."""

    day: date
    edition: Mapping[str, Any]
    district: npt.NDArray[np.int64]
    y: Floats
    b: Mapping[Issue, Floats]
    c: Mapping[Issue, Floats]

    def digest(self) -> str:
        """What the day is counted from: a day is counted again only when this changes."""
        body = {
            "method": METHOD,
            "edition": dict(self.edition),
            "rows": [[int(k), int(v)] for k, v in zip(self.district, self.y, strict=True)],
            "b": sorted(i.value for i, v in self.b.items() if bool(np.isfinite(v).any())),
            "c": sorted(i.value for i, v in self.c.items() if bool(np.isfinite(v).any())),
        }
        text = json.dumps(body, separators=(",", ":"), sort_keys=True, default=str)
        return hashlib.sha256(text.encode()).hexdigest()


def _edition_of(found: Sequence[BoardIssue]) -> Mapping[str, Any]:
    """The edition a day is counted in: its morning issue's, else its evening's."""
    by_issue = {bi.issue: bi for bi in found}
    return (by_issue.get(Issue.MORNING.value) or by_issue[Issue.EVENING.value]).directory


def days_from(issues: Sequence[BoardIssue], files: Mapping[tuple[date, str], CFile]) -> list[Day]:
    """Each finished day's district-days from the board's issues (each in its own edition: a day
    is counted in its morning issue's, and an issue of another edition that day is left out), B
    from the board's rows and C from the issue's C file where it is of the day's edition."""
    by_day: dict[date, list[BoardIssue]] = {}
    for bi in issues:
        by_day.setdefault(bi.day, []).append(bi)
    found: list[Day] = []
    for day in sorted(by_day):
        edition = _edition_of(by_day[day])
        parts = [
            bi.rows
            for bi in by_day[day]
            if same_edition(bi.directory, edition) and not bi.rows.is_empty()
        ]
        if not parts:
            continue
        rows = score.district_frame(pl.concat(parts, how="diagonal_relaxed"))
        outcome = rows.group_by("district").agg(pl.col("y").max()).sort("district")
        district = outcome["district"].to_numpy().astype(np.int64)
        at = {int(k): i for i, k in enumerate(district.tolist())}
        b: dict[Issue, Floats] = {}
        c: dict[Issue, Floats] = {}
        for issue in ISSUES:
            values = np.full(len(district), np.nan)
            part = rows.filter(pl.col("issue") == issue.value)
            for k, p in zip(part["district"].to_list(), part["theirs"].to_list(), strict=True):
                values[at[int(k)]] = float(p)
            b[issue] = values
            chances = np.full(len(district), np.nan)
            cf = files.get((day, issue.value))
            if cf is not None and same_edition(cf.directory, edition):
                for r in cf.rows:
                    if r.k in at:
                        chances[at[r.k]] = r.c / 100
            c[issue] = chances
        found.append(
            Day(
                day=day,
                edition=dict(edition),
                district=district,
                y=outcome["y"].to_numpy().astype(np.float64),
                b=b,
                c=c,
            )
        )
    return found


# --- each row's chances at each moment -----------------------------------------------------------


def seven_of(day: date, zone: str | None) -> float:
    """7 AM on ``day`` in ``zone``, in seconds since the epoch (NaN: no zone, or one unknown)."""
    if not zone:
        return float("nan")
    try:
        where = ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError):
        return float("nan")
    return datetime.combine(day, SEVEN, tzinfo=where).timestamp()


def at_moments(times: Floats, values: Floats, moments: Floats) -> Floats:
    """Each row's value at its moment: the newest version at or before it (NaN before the first,
    and where that version has no number). ``values`` is versions by rows."""
    found = np.full(len(moments), np.nan)
    if not len(times):
        return found
    where = np.searchsorted(times, np.nan_to_num(moments, nan=-np.inf), side="right") - 1
    ok = (where >= 0) & np.isfinite(moments)
    rows = np.arange(len(moments))
    found[ok] = values[where[ok], rows[ok]]
    return found


def _span(times: Floats, starts: Floats, ends: Floats) -> npt.NDArray[np.bool_]:
    """Versions by rows: whether each version stood during the row's window (the one at or
    before its start, and every later one up to its end)."""
    first = np.searchsorted(times, np.nan_to_num(starts, nan=np.inf), side="right") - 1
    last = np.searchsorted(times, np.nan_to_num(ends, nan=-np.inf), side="right") - 1
    j = np.arange(len(times))[:, None]
    return np.asarray((j >= np.maximum(first, 0)[None, :]) & (j <= last[None, :]))


def held(times: Floats, values: Floats, starts: Floats, ends: Floats) -> npt.NDArray[np.bool_]:
    """Whether each row had a number at some moment of its window."""
    if not len(times):
        return np.zeros(len(starts), dtype=np.bool_)
    return np.asarray((_span(times, starts, ends) & np.isfinite(values)).any(axis=0))


def first_reach(
    times: Floats, values: Floats, starts: Floats, ends: Floats, threshold: float
) -> Floats:
    """Each row's seconds ahead of its end at which the value first stood at ``threshold`` or
    more within its window (from the version standing at its start), NaN where it never did."""
    found = np.full(len(starts), np.nan)
    if not len(times):
        return found
    hit = _span(times, starts, ends) & (np.nan_to_num(values, nan=-1.0) >= threshold - TOL)
    reached = hit.any(axis=0)
    first = np.argmax(hit, axis=0)
    when = np.maximum(times[first], starts)
    found[reached] = (ends - when)[reached]
    return found


@dataclass(frozen=True, slots=True)
class Model:
    """One model's versions for a day's rows: their moments and values (versions by rows)."""

    times: Floats
    values: Floats


def issue_model(found: Day, models: Mapping[Issue, Floats]) -> Model:
    """B or C: the day's two issues at their moments (a missing one has no number)."""
    times = np.array([pairs.issued_at(found.day, i).timestamp() for i in ISSUES])
    nothing = np.full(len(found.district), np.nan)
    return Model(times, np.vstack([models.get(i, nothing) for i in ISSUES]))


# --- one day's counts ----------------------------------------------------------------------------


def _tenths(seconds: Floats) -> npt.NDArray[np.int64]:
    return np.floor(np.asarray(seconds) / TENTH_OF_HOUR + 1e-9).astype(np.int64)


def _sparse(values: npt.NDArray[np.int64]) -> list[list[int]]:
    """``[value, count]`` for each value present, in order."""
    if not values.size:
        return []
    found, counts = np.unique(values, return_counts=True)
    return [[int(v), int(n)] for v, n in zip(found.tolist(), counts.tolist(), strict=True)]


def entry_of(found: Day, a: Model, sevens: Floats) -> Entry:
    """One day's counts: ``a``, A's versions for its rows, and ``sevens``, each row's 7 AM
    (rows with no 7 AM, a district whose zone no version named, are left out)."""
    keep = np.isfinite(sevens)
    models = {
        m: Model(v.times, v.values[:, keep])
        for m, v in (
            ("A", a),
            ("B", issue_model(found, found.b)),
            ("C", issue_model(found, found.c)),
        )
    }
    y = found.y[keep]
    ends = sevens[keep]
    starts = ends - WINDOW.total_seconds()
    leads: dict[str, dict[str, leaderboard.Block]] = {}
    for lead in LEADS:
        moments = ends - lead * 3600.0
        values = {m: at_moments(v.times, v.values, moments) for m, v in models.items()}
        blocks: dict[str, leaderboard.Block] = {}
        for name, names in COMPARISONS.items():
            rows = np.logical_and.reduce([np.isfinite(values[m]) for m in names])
            if rows.any():
                chances = {m: values[m][rows] for m in names}
                blocks[name] = leaderboard.Rows(chances, y[rows], np.ones(int(rows.sum()))).block()
        if blocks:
            leads[str(lead)] = blocks
    closed = y > 0.5  # noqa: PLR2004 - a 0/1 label
    history = {
        m: held(v.times, v.values[:, closed], starts[closed], ends[closed])
        for m, v in models.items()
    }
    reach = {
        m: {
            t: first_reach(v.times, v.values[:, closed], starts[closed], ends[closed], t / 100)
            for t in THRESHOLDS
        }
        for m, v in models.items()
    }
    first: dict[str, Any] = {}
    for name, names in COMPARISONS.items():
        rows = np.logical_and.reduce([history[m] for m in names])
        if not rows.any():
            continue
        first[name] = {
            "rows": int(rows.sum()),
            "models": {
                m: {
                    str(t): {
                        "ahead": _sparse(_tenths(reach[m][t][rows & np.isfinite(reach[m][t])])),
                        "never": int(np.sum(rows & ~np.isfinite(reach[m][t]))),
                    }
                    for t in THRESHOLDS
                }
                for m in names
            },
        }
    return {
        "day": found.day.isoformat(),
        "rows_sha256": found.digest(),
        "closed": int(np.sum(closed)),
        "open": int(np.sum(~closed)),
        "no_zone": int(np.sum(~keep)),
        "leads": leads,
        "first": first,
    }


# --- reading the versions ------------------------------------------------------------------------


def window_of(day: date) -> tuple[datetime, datetime]:
    """The versions a day reads: from :data:`WINDOW` before the earliest 7 AM of :data:`ZONES` on
    ``day`` (the as-of version there first) to the latest, so every row's window in any of them
    (from :data:`WINDOW` before its 7 AM to its 7 AM) is inside it."""
    sevens = [datetime.combine(day, SEVEN, tzinfo=ZoneInfo(zone)).astimezone(UTC) for zone in ZONES]
    return min(sevens) - WINDOW, max(sevens)


@dataclass(slots=True)
class _Reading:
    """One day's versions as they are read: A for its rows at each, and its districts' zones."""

    found: Day
    at: dict[int, int]
    times: list[float] = field(default_factory=list)
    values: list[Floats] = field(default_factory=list)
    zones: dict[int, str] = field(default_factory=dict)

    def take(self, moment: datetime, body: Mapping[str, Any] | None) -> None:
        """One version: A for each row where it holds the day for the row's district, of the
        rows' edition; no number elsewhere."""
        row = np.full(len(self.found.district), np.nan)
        if body is not None and same_edition(body.get("directory") or {}, self.found.edition):
            try:
                ours = served.ours_on(body, self.found.day)
            except served.ServedError:
                ours = None
            if ours is not None:
                for k, p in ours.p.items():
                    i = self.at.get(k)
                    if i is not None:
                        row[i] = p
                for item in body.get("districts", ()):
                    zone = item.get("time_zone")
                    k = int(item.get("district", -1))
                    if zone and k in self.at:
                        self.zones[k] = str(zone)
        self.times.append(moment.timestamp())
        self.values.append(row)

    def entry(self) -> Entry:
        """The day's counts, from the versions read (a district of a zone outside :data:`ZONES`,
        whose window the day's need not hold, is left out as one with no zone)."""
        zones = [self.zones.get(int(k)) for k in self.found.district]
        sevens = np.array([seven_of(self.found.day, z if z in ZONES else None) for z in zones])
        n = len(self.found.district)
        values = np.vstack(self.values) if self.values else np.empty((0, n))
        return entry_of(self.found, Model(np.array(self.times), values), sevens)


def _groups(work: Sequence[Day]) -> list[list[Day]]:
    """``work``'s days in groups whose windows overlap (each version read once for all of a
    group), the groups in the order of ``work``: the group of its first day first."""
    found: list[list[Day]] = []
    ends: list[datetime] = []
    for d in sorted(work, key=lambda d: d.day):
        start, end = window_of(d.day)
        if found and start < ends[-1]:
            found[-1].append(d)
            ends[-1] = max(ends[-1], end)
        else:
            found.append([d])
            ends.append(end)
    rank = {d.day: i for i, d in enumerate(work)}
    return sorted(found, key=lambda group: min(rank[d.day] for d in group))


def counted(
    passes: Passes,
    work: Sequence[Day],
    clock: Callable[[], datetime],
    say: Callable[[str], None],
    budget: timedelta = BUDGET,
) -> dict[date, Entry]:
    """Each day of ``work`` counted from every version of its window. Days whose windows overlap
    are read together, oldest version first, each version read once for every day whose window
    holds it; the groups go in the order of ``work`` (its first day's first). A day whose versions
    are not all read within ``budget``, or before a listing or a read failed (the network, a
    refusal), waits for the next run: reading stops there, and the days read before are kept. A
    version that comes back but does not read gives no number."""
    if not work:
        return {}
    began = clock()
    found: dict[date, Entry] = {}
    for group in _groups(work):
        if not _count_group(passes, group, began, clock, say, budget, found):
            break
    return found


def _count_group(  # noqa: PLR0913, PLR0917 - the versions, the days, the clock and the budget
    passes: Passes,
    group: Sequence[Day],
    began: datetime,
    clock: Callable[[], datetime],
    say: Callable[[str], None],
    budget: timedelta,
    found: dict[date, Entry],
) -> bool:
    """One group's days into ``found``; whether the run reads on (no budget ran out, no listing or
    read failed)."""
    windows = {d.day: window_of(d.day) for d in group}
    since = min(w[0] for w in windows.values())
    until = max(w[1] for w in windows.values())
    try:
        listed = sorted(passes.commits(since, until))
    except Exception as error:  # the days read so far are kept
        span = f"{zulu(since)} to {zulu(until)}"
        say(f"how early: the versions from {span} were not listed ({error!r})")
        return False
    # The listing holds every version up to here: a day whose window ends later waits.
    through = min(until, began)
    readings = {
        d.day: _Reading(d, {int(k): i for i, k in enumerate(d.district.tolist())}) for d in group
    }
    asof = {
        day: max((i for i, v in enumerate(listed) if v[0] <= w[0]), default=None)
        for day, w in windows.items()
    }
    for i, (moment, version) in enumerate(listed):
        due = [
            day
            for day, (start, end) in windows.items()
            if day not in found and (start < moment <= end or asof[day] == i)
        ]
        if due:
            if clock() - began > budget:
                say(f"how early: the budget of {budget.total_seconds():.0f} s ran out")
                return False
            try:
                data = passes.read(version)
            except Exception as error:  # the days read so far are kept
                say(f"how early: the version of {zulu(moment)} was not read ({error!r})")
                return False
            try:
                body: Mapping[str, Any] | None = served.parse(data)
            except served.UnreadableError as error:
                say(f"how early: the version of {zulu(moment)} does not read ({error})")
                body = None
            for day in due:
                readings[day].take(moment, body)
        later = listed[i + 1][0] if i + 1 < len(listed) else None
        for day, (_, end) in windows.items():
            if day not in found and (end <= through if later is None else later > end):
                found[day] = readings[day].entry()
    return True


# --- the file ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Held:
    """What a held file holds: its days, when a day was last counted into it (``None``: no file)
    and how many runs in a row before had days to count and counted none."""

    days: dict[date, Entry]
    updated_at: str | None
    stalled_runs: int


def held_of(data: bytes | None) -> Held:
    """What a held file holds (nothing when there is no file).

    Raises:
        LeadTimeError: it does not read (it is then never written over).
    """
    if data is None:
        return Held({}, None, 0)
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise LeadTimeError("the lead-time file does not read: not an object of this schema")
        if body.get("scale") != SCALE or tuple(body.get("leads", ())) != LEADS:
            raise LeadTimeError("the lead-time file is of other bins or leads")
        stalled = body.get("stalled_runs", 0)
        if not isinstance(stalled, int) or isinstance(stalled, bool) or stalled < 0:
            raise LeadTimeError("the lead-time file's stalled runs do not read")
        found: dict[date, Entry] = {}
        for item in body["days"]:
            day = date.fromisoformat(item["day"])
            if not isinstance(item["rows_sha256"], str) or not isinstance(item["leads"], dict):
                raise LeadTimeError(f"the lead-time file's day {day} does not read")
            found[day] = dict(item)
        updated = body.get("updated_at")
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, LeadTimeError):
            raise
        raise LeadTimeError(f"the lead-time file does not read: {type(error).__name__}") from error
    return Held(found, updated if isinstance(updated, str) else None, stalled)


def days_of(data: bytes | None) -> dict[date, Entry]:
    """The days a held file holds (none when there is no file).

    Raises:
        LeadTimeError: it does not read (it is then never written over).
    """
    return held_of(data).days


def body_of(days: Mapping[date, Entry], updated: datetime | str, stalled_runs: int = 0) -> bytes:
    """``v1/competitor/leadtime.json``: the days, oldest first; ``updated``, when a day was last
    counted into it; and ``stalled_runs``, the runs in a row that had days to count and counted
    none."""
    body = {
        "schema_version": SCHEMA_VERSION,
        "updated_at": updated if isinstance(updated, str) else zulu(updated),
        "stalled_runs": stalled_runs,
        "scale": SCALE,
        "leads": list(LEADS),
        "thresholds": list(THRESHOLDS),
        "tenth_of_hour": TENTH_OF_HOUR,
        "comparisons": {name: list(models) for name, models in COMPARISONS.items()},
        "days": [days[day] for day in sorted(days)],
    }
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def waiting(held_days: Mapping[date, Entry], days: Iterable[Day]) -> tuple[list[Day], list[Day]]:
    """The days to count: those never counted and those whose digest changed, each newest first."""
    new: list[Day] = []
    again: list[Day] = []
    for d in days:
        if d.day not in held_days:
            new.append(d)
        elif held_days[d.day].get("rows_sha256") != d.digest():
            again.append(d)
    return sorted(new, key=lambda d: d.day, reverse=True), sorted(
        again, key=lambda d: d.day, reverse=True
    )


def to_count(
    held_days: Mapping[date, Entry],
    days: Iterable[Day],
    max_days: int = MAX_DAYS,
    max_recounts: int = MAX_RECOUNTS,
) -> list[Day]:
    """This run's days, most wanted first: those never counted, newest first, then those whose
    digest changed, newest first, at most ``max_days`` in all and ``max_recounts`` of them."""
    new, again = waiting(held_days, days)
    picked = new[:max_days]
    return picked + again[: min(max_recounts, max_days - len(picked))]


def update(  # noqa: PLR0913 - the held file, the days, the versions, the clock and the limits
    held_file: bytes | None,
    days: Sequence[Day],
    passes: Passes,
    now: datetime,
    *,
    clock: Callable[[], datetime],
    say: Callable[[str], None],
    max_days: int = MAX_DAYS,
    max_recounts: int = MAX_RECOUNTS,
    budget: timedelta = BUDGET,
) -> bytes | None:
    """The file to write, or ``None`` when there was nothing to count and nothing to change. A run
    that had days to count and counted none writes the held days again with one more stalled run
    (and the time a day was last counted kept); a run that counted a day sets it back to none, and
    so does a run with nothing left to count (the days that waited left the board, or read as they
    were counted again): the runs before it are no longer in a row. A day the truth does not score
    (a planned break day, :func:`truth.scored`) is neither counted nor held: a held one is dropped,
    and a run that only drops days keeps the time.

    Raises:
        LeadTimeError: the held file does not read (it is never written over).
    """
    held = held_of(held_file)
    kept = {day: entry for day, entry in held.days.items() if truth.scored(day)}
    if len(kept) < len(held.days):
        say(f"how early: {len(held.days) - len(kept)} held days dropped: planned break days")
    days = [d for d in days if truth.scored(d.day)]
    new, again = waiting(kept, days)
    if not new and not again:
        if held_file is None:
            return body_of(kept, now)
        if len(kept) == len(held.days) and not held.stalled_runs:
            return None
        if held.stalled_runs:
            say(f"how early: no day waits: the {held.stalled_runs} runs that counted none are over")
        return body_of(kept, held.updated_at or now)
    work = to_count(kept, days, max_days, max_recounts)
    say(
        f"how early: waiting, {len(new)} never counted and {len(again)} to count again; this run "
        f"counts {len(work)} ({', '.join(d.day.isoformat() for d in work)})"
    )
    found = counted(passes, work, clock, say, budget)
    if not found:
        runs = held.stalled_runs + 1
        say(f"how early: no day counted this run ({runs} in a row)")
        return body_of(kept, held.updated_at or now, runs)
    return body_of({**kept, **found}, now)


# --- the measures (the page's, held to these by the golden fixture) ------------------------------


def median_of(counts: Floats) -> float | None:
    """The median of a histogram's values (each index counted ``counts`` times; the mean of the
    two middle ones), or ``None`` when it counts nothing."""
    n = round(float(np.sum(counts)))
    if n == 0:
        return None
    upto = np.cumsum(counts)
    low = int(np.searchsorted(upto, (n - 1) // 2 + 1 - 0.5))
    high = int(np.searchsorted(upto, n // 2 + 1 - 0.5))
    return (low + high) / 2


def lead_measures(found: leaderboard.Totals) -> dict[str, Any]:
    """One model's measures at one lead: the closings and open days counted, the closings'
    median chance, the shares of each at or above each threshold, and the Brier score."""
    closed, opened = float(np.sum(found.closed)), float(np.sum(found.open))
    grid = leaderboard.GRID
    middle = median_of(found.closed)
    return {
        "closed": round(closed),
        "open": round(opened),
        "median": None if middle is None else middle / SCALE,
        "closed_at": {
            str(t): None if closed == 0 else float(np.sum(found.closed[t * 10 :]) / closed)
            for t in THRESHOLDS
        },
        "open_at": {
            str(t): None if opened == 0 else float(np.sum(found.open[t * 10 :]) / opened)
            for t in THRESHOLDS
        },
        "brier": None
        if closed + opened == 0
        else float(
            np.sum(found.closed * (grid - 1) ** 2 + found.open * grid**2) / (closed + opened)
        ),
    }


REACH_BINS: Final = int(WINDOW.total_seconds()) // TENTH_OF_HOUR + 1


def summary(days: Mapping[date, Entry], comparison: str) -> dict[str, Any]:
    """What the page shows of one comparison over ``days``: per lead each model's measures, its
    rows and the days they come from; per model and threshold the closings' median hours ahead
    at the first reach and how many never reached it."""
    names = COMPARISONS[comparison]
    leads: dict[str, Any] = {}
    for lead in LEADS:
        sums = {m: leaderboard.Totals.empty() for m in names}
        rows, used = 0, []
        for day in sorted(days):
            block = days[day]["leads"].get(str(lead), {}).get(comparison)
            if block is None:
                continue
            rows += int(block["rows"])
            used.append(day.isoformat())
            for m in names:
                sums[m].add(leaderboard.Totals.of_hist(block["models"][m]))
        leads[str(lead)] = {
            "rows": rows,
            "days": len(used),
            "from": used[0] if used else None,
            "to": used[-1] if used else None,
            "models": {m: lead_measures(sums[m]) for m in names},
        }
    ahead = {m: {t: np.zeros(REACH_BINS) for t in THRESHOLDS} for m in names}
    never = {m: dict.fromkeys(THRESHOLDS, 0) for m in names}
    rows, used = 0, []
    for day in sorted(days):
        block = days[day]["first"].get(comparison)
        if block is None:
            continue
        rows += int(block["rows"])
        used.append(day.isoformat())
        for m in names:
            for t in THRESHOLDS:
                held_t = block["models"][m][str(t)]
                for at, n in held_t["ahead"]:
                    ahead[m][t][int(at)] += n
                never[m][t] += int(held_t["never"])
    first = {
        "rows": rows,
        "days": len(used),
        "from": used[0] if used else None,
        "to": used[-1] if used else None,
        "models": {
            m: {
                str(t): {
                    "reached": int(np.sum(ahead[m][t])),
                    "median_hours": None
                    if (middle := median_of(ahead[m][t])) is None
                    else middle / 10,
                    "never": never[m][t],
                }
                for t in THRESHOLDS
            }
            for m in names
        },
    }
    return {"comparison": comparison, "leads": leads, "first": first}

"""No alert, right after a storm: Missouri's four numbers, and the one test of them on other
states' files (docs/predict.md, "No alert, right after a storm: the test on other states' files").

``snowlight predict state-test-levels --weather FILE`` counts the four numbers from Missouri's
committed school record and its rebuilt alert history (``predict state-history``). With ``--out`` it
writes them, with the test's limits, into the frozen rule file (:data:`RULE_PATH`); with ``--check``
it fails when the frozen file says something else.

``snowlight predict state-test --state WV --days FILE --weather FILE [--state NM ...]`` scores them
once. It reads the frozen file, whose SHA-256 is :data:`RULE_SHA256`, and refuses any other. It
refuses a state the rule names, a file it has scored before, a state that was in a score, a day too
early and a day too late. It writes the receipt (:data:`RECEIPTS`, outside the repository) before it
says a result, so there is no result without one.

The same run then asks the rule by the forecast high of the same rows, two questions added below the
registered ones before any file came (:mod:`snowlight.predict.state_test_high`). They need each
state's ``--highs``, read beforehand by ``predict state-highs``, or ``--without-highs``. They change
no registered row, number or answer.

**A row** is one district on one regular school day with no alert class (:func:`rows_of`), and is in
one question at most (:data:`QUESTIONS`):

* ``next_day`` and ``after_off``: the district had no school on the regular school day before
  (:func:`snowlight.predict.day_after.closed_day`) under a winter alert class, the day before
  or with a weekend or a day off between;
* ``off_advisory`` and ``off_warning``: it had school then, or it is not known, and the days off
  between had an alert, by the strongest class among them.

Nothing here is read by a pass, and no chance moves. It prints counts by state, question and
school year only, never a district or a date.
"""

import argparse
import gzip
import hashlib
import json
import random
import sys
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, ValidationError

from snowlight.output import JSONValue, dumps_json
from snowlight.predict import day_after, state_history
from snowlight.predict.calendar import season_label, season_of
from snowlight.predict.config import PIPELINE_ROOT
from snowlight.predict.day_after import NO_SCHOOL_CALLS, OUT_OF_SEASON, WINTER, Pair
from snowlight.predict.situations import WeatherClass

type Question = Literal["next_day", "after_off", "off_advisory", "off_warning"]
type Verdict = Literal["yes", "no", "not judged", "not set", "judged before"]

QUESTIONS: Final[tuple[Question, ...]] = ("next_day", "after_off", "off_advisory", "off_warning")
RULE_PATH: Final = PIPELINE_ROOT / "data" / "predict" / "state-test.json"
RULE_SHA256: Final = "9c45120981cc0f50830b9b86616f615ae6aedbc3b026605312a36d0d85016c40"
"""The frozen rule file's digest. It never changes once the numbers are in it."""
RECEIPTS: Final = Path.home() / ".snowlight" / "state-test"
"""Where a score leaves its receipt: outside the repository, and never cleaned."""
OFF_WARNING: Final = frozenset(
    {int(WeatherClass.SNOW_WARNING), int(WeatherClass.ICE), int(WeatherClass.BLIZZARD)}
)
CALLS: Final = frozenset("CHSMPNU")
"""The calls a day file may hold (Missouri's record's)."""
MISSOURI: Final = "MO"
_ONE_DAY: Final = timedelta(days=1)


class StateTestError(ValueError):
    """The test may not run, or a file is not what it must be. Its words never say an outcome."""


# --- the frozen rule ------------------------------------------------------------------------------


class _Frozen(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Count(_Frozen):
    """District-days, and how many of them closed."""

    closed: int
    days: int


class Level(_Frozen):
    """One of Missouri's four numbers."""

    closed: int
    days: int
    dates: int
    percent: int
    """The share as the page says a chance: whole percent."""
    is_set: bool
    """Whether the question may be asked: the floors, and better than 1% held out."""
    brier_floor: float
    brier_held_out: float
    log_floor: float
    log_held_out: float
    without_largest_date: Count
    """To be read only."""


class Limits(_Frozen):
    """The test's limits, as the docs' rule has them."""

    first_season: int
    last_season: int
    not_from: date
    not_until: date
    """The pandemic months, both days included."""
    never: tuple[str, ...]
    both: tuple[str, ...]
    one_alone_from: date
    last_day: date
    base_percent: int
    floor_days: int
    floor_dates: int
    most_points_over: int
    draws: int
    range_rank: int
    """The range runs from this lowest draw to this highest one."""
    seed: str


class Rule(_Frozen):
    """The frozen file."""

    docs: str
    limits: Limits
    levels: dict[Question, Level]
    missouri_files: dict[str, str]
    """The files the numbers were counted from, by SHA-256."""


LIMITS: Final = Limits(
    first_season=2015,
    last_season=2025,
    not_from=date(2020, 3, 1),
    not_until=date(2021, 5, 31),
    never=("IL", "KY", "MO", "ND", "NY", "OH", "RI"),
    both=("NM", "WV"),
    one_alone_from=date(2027, 1, 26),
    last_day=date(2027, 3, 31),
    base_percent=1,
    floor_days=100,
    floor_dates=5,
    most_points_over=10,
    draws=2000,
    range_rank=100,
    seed="snowlight state-test 1",
)
"""What ``state-test-levels --out`` writes. A score reads the frozen file, never these."""
DOCS: Final = 'docs/predict.md, "No alert, right after a storm: the test on other states\' files"'


def read_rule(path: Path, sha256: str) -> Rule:
    """The frozen rule file.

    Raises:
        StateTestError: it is missing, its bytes are not the pinned ones, or it does not read.
    """
    try:
        data = path.read_bytes()
    except OSError as error:
        raise StateTestError(f"the rule file does not read: {type(error).__name__}") from error
    if hashlib.sha256(data).hexdigest() != sha256:
        raise StateTestError("the rule file was changed after it was frozen, so nothing is scored")
    try:
        return Rule.model_validate_json(data)
    except ValidationError as error:
        raise StateTestError("the rule file does not read") from error


# --- the files ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class History:
    """One state's alert history: the class of each (LEAID, day) above none, school day or day off,
    and the school days an alert left before the 9 PM snapshot."""

    classes: Mapping[tuple[str, date], int]
    left: frozenset[tuple[str, date]]


@dataclass(frozen=True, slots=True)
class StateFiles:
    """One state's two files, read and checked, with the SHA-256 of each."""

    state: str
    calls: Mapping[str, Mapping[date, str]]
    history: History
    sha256: Mapping[str, str]


def read_days(path: Path, state: str) -> tuple[dict[str, dict[date, str]], str]:
    """A state's day file (``leaid,date,call,scope,weather``, gzipped or not): its calls by LEAID
    and day, and the SHA-256 of its text.

    Raises:
        StateTestError: a line is malformed, is another state's, or names a day twice.
    """
    try:
        data = path.read_bytes()
        data = gzip.decompress(data) if path.suffix == ".gz" else data
        lines = data.decode("utf-8").splitlines()
    except (OSError, EOFError, UnicodeDecodeError) as error:
        raise StateTestError(f"{state}: the day file does not read: {type(error).__name__}") from (
            error
        )
    if not lines or lines[0] != "leaid,date,call,scope,weather":
        raise StateTestError(f"{state}: the day file's first line is not Missouri's columns")
    fips = state_history.fips_of(state)
    calls: dict[str, dict[date, str]] = defaultdict(dict)
    for number, line in enumerate(lines[1:], start=2):
        where = f"{state}: line {number} of the day file"
        cells = line.split(",")
        if len(cells) != 5:  # noqa: PLR2004 - the five columns
            raise StateTestError(f"{where} has not five cells")
        leaid, text, call = cells[:3]
        if len(leaid) != 7 or not leaid.isdigit() or not leaid.startswith(fips):  # noqa: PLR2004
            raise StateTestError(f"{where} names no district of the state")
        try:
            day = date.fromisoformat(text)
        except ValueError as error:
            raise StateTestError(f"{where} has no date") from error
        if call not in CALLS:
            raise StateTestError(f"{where} has a call Missouri's record does not know")
        if day in calls[leaid]:
            raise StateTestError(f"{where} names a district's day a second time")
        calls[leaid][day] = call
    return dict(calls), hashlib.sha256(data).hexdigest()


def read_history(weather: Path, state: str) -> tuple[History, dict[str, str]]:
    """A state's alert history as ``predict state-history`` left it: ``weather`` is its
    ``weather.parquet``, and the days off, the days an alert left and the counts lie beside it.

    Raises:
        StateTestError: a file is missing, is another state's, or is not the one that was written.
    """
    import polars as pl  # noqa: PLC0415

    folder = weather.parent
    try:
        kept = json.loads((folder / state_history.COUNTS).read_text(encoding="utf-8"))
        if weather.name != state_history.DISTRICTS or kept["state"] != state:
            raise StateTestError(f"{state}: the alert history is not this state's weather.parquet")
        if kept.get(state_history.FIRST_ENDS, True) is not True:
            raise StateTestError(
                f"{state}: the test was signed on alerts read with their first end alone; make the"
                " alert history again with --first-ends"
            )
        names = (state_history.DISTRICTS, state_history.OFF, state_history.LEFT)
        sha256 = {n: hashlib.sha256((folder / n).read_bytes()).hexdigest() for n in names}
        if any(kept["sha256"].get(name) != digest for name, digest in sha256.items()):
            raise StateTestError(f"{state}: a file of the alert history was changed since")
        classes: dict[tuple[str, date], int] = {}
        for name in names[:2]:
            frame = pl.read_parquet(folder / name).select("district", "day", "weather")
            classes.update({(leaid, day): int(klass) for leaid, day, klass in frame.iter_rows()})
        left = pl.read_parquet(folder / names[2]).select("district", "day").iter_rows()
        return History(classes, frozenset((leaid, day) for leaid, day in left)), sha256
    except (OSError, KeyError, json.JSONDecodeError, pl.exceptions.PolarsError) as error:
        raise StateTestError(
            f"{state}: the alert history does not read: {type(error).__name__}"
        ) from error


def read_state(state: str, days: Path, weather: Path) -> StateFiles:
    """One state's files, checked against each other.

    Raises:
        StateTestError: either does not read, or most districts of one are not in the other.
    """
    calls, digest = read_days(days, state)
    history, sha256 = read_history(weather, state)
    known = {leaid for leaid, _ in history.classes}
    if 2 * sum(leaid in known for leaid in calls) < len(calls) or not calls:
        raise StateTestError(f"{state}: most districts of the day file are not in the history")
    return StateFiles(state, calls, history, {"days": digest, **sha256})


# --- the rows -------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Row:
    """One district on one regular school day with no alert class, right after a storm."""

    question: Question
    leaid: str
    before: date
    """The regular school day before."""
    day: date
    closed: bool


@dataclass(frozen=True, slots=True)
class Rows:
    """A state's rows, and how many more there would be but for each reason."""

    rows: tuple[Row, ...]
    alert_left: int
    """Days whose own alert was called off, upgraded or ended early before the snapshot."""
    silent_year: int
    """Days of a school year the file has no other row of the district in."""


def _question(
    leaid: str, before: date, day: date, days: Mapping[date, str], history: History
) -> Question | None:
    """The question the district's ``day`` belongs to, the school day before it being ``before``
    (nothing of ``day`` itself is read)."""
    between = [before + _ONE_DAY * n for n in range(1, (day - before).days)]
    if days.get(before) in NO_SCHOOL_CALLS:
        if history.classes.get((leaid, before), 0) not in WINTER:
            return None
        return "after_off" if between else "next_day"
    if any(days.get(off) in NO_SCHOOL_CALLS for off in between):
        return None
    strongest = max((history.classes.get((leaid, off), 0) for off in between), default=0)
    if strongest == int(WeatherClass.ADVISORY):
        return "off_advisory"
    return "off_warning" if strongest in OFF_WARNING else None


def rows_of(
    calls: Mapping[str, Mapping[date, str]],
    history: History,
    seasons: Iterable[int],
    limits: Limits,
) -> Rows:
    """The rows of ``calls`` in the school years ``seasons`` (docs/predict.md, "The rows"), in
    LEAID and day order."""
    years = frozenset(seasons)
    # Only a day with an alert class can make one of the next days a row.
    candidates = {
        (leaid, day_after.next_school_day(day))
        for (leaid, day), klass in history.classes.items()
        if klass in WINTER and leaid in calls
    }
    found: list[Row] = []
    alert_left = silent_year = 0
    for leaid, day in sorted(candidates):
        if season_of(day) not in years or day.month in OUT_OF_SEASON:
            continue
        if limits.not_from <= day <= limits.not_until:
            continue
        before = day_after.closed_day(day)
        if before is None or history.classes.get((leaid, day), 0) != 0:
            continue
        days = calls[leaid]
        question = _question(leaid, before, day, days, history)
        if question is None:
            continue
        if (leaid, day) in history.left:
            alert_left += 1
            continue
        if not any(other != day and season_of(other) == season_of(day) for other in days):
            silent_year += 1
            continue
        found.append(Row(question, leaid, before, day, days.get(day) in NO_SCHOOL_CALLS))
    return Rows(tuple(found), alert_left, silent_year)


def of_question(rows: Iterable[Row], question: Question) -> list[Row]:
    """The rows of one question."""
    return [row for row in rows if row.question == question]


# --- Missouri's numbers ---------------------------------------------------------------------------


def level_of(rows: Sequence[Row], limits: Limits) -> tuple[Level, day_after.Check]:
    """One of Missouri's numbers with its held-out check (:func:`day_after.check`).

    Raises:
        ValueError: no rows, or rows of one school year alone.
    """
    checked = day_after.check([Pair(r.leaid, r.before, r.day, 0, r.closed) for r in rows])
    dates = Counter(row.day for row in rows)
    largest = max(dates, key=lambda day: (dates[day], day))
    rest = [row.closed for row in rows if row.day != largest]
    enough = len(rows) >= limits.floor_days and len(dates) >= limits.floor_dates
    level = Level(
        closed=checked.closed,
        days=checked.days,
        dates=len(dates),
        percent=round(100 * checked.level),
        is_set=enough and checked.better,
        brier_floor=round(checked.brier_floor, 4),
        brier_held_out=round(checked.brier_learned, 4),
        log_floor=round(checked.log_floor, 4),
        log_held_out=round(checked.log_learned, 4),
        without_largest_date=Count(closed=sum(rest), days=len(rest)),
    )
    return level, checked


# --- the score ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Tally:
    """One state's rows of one question: each date's district-days and closings."""

    dates: tuple[tuple[int, int], ...]

    @property
    def days(self) -> int:
        """Its district-days."""
        return sum(days for days, _ in self.dates)

    @property
    def closed(self) -> int:
        """Those that closed."""
        return sum(closed for _, closed in self.dates)


def tally(rows: Iterable[Row]) -> Tally:
    """The rows by date, in date order."""
    dates: dict[date, list[int]] = defaultdict(lambda: [0, 0])
    for row in rows:
        dates[row.day][0] += 1
        dates[row.day][1] += row.closed
    return Tally(tuple((dates[day][0], dates[day][1]) for day in sorted(dates)))


def change(days: int, closed: int, percent: int, base: int) -> float:
    """The mean Brier score of saying ``percent`` less that of saying ``base``, over ``days``
    district-days of which ``closed`` closed: below 0 is better."""
    said, other = percent / 100, base / 100
    return (said**2 - other**2) - 2 * (said - other) * closed / days


def drawn_range(
    tallies: Mapping[str, Tally], question: Question, percent: int, limits: Limits
) -> tuple[float, float]:
    """The 90% range of the change, each state with the same weight: whole dates are drawn, each
    state's apart, as many as it has."""
    draws = [0.0] * limits.draws
    for state, found in tallies.items():
        rng = random.Random(f"{limits.seed}|{state}|{question}")  # noqa: S311 - a seeded draw
        many = len(found.dates)
        for n in range(limits.draws):
            days = closed = 0
            for _ in range(many):
                date_days, date_closed = found.dates[int(rng.random() * many)]
                days += date_days
                closed += date_closed
            draws[n] += change(days, closed, percent, limits.base_percent) / len(tallies)
    draws.sort()
    return draws[limits.range_rank - 1], draws[-limits.range_rank]


@dataclass(frozen=True, slots=True)
class Judged:
    """One question's answer."""

    question: Question
    verdict: Verdict
    percent: int
    tallies: Mapping[str, Tally]
    weighed: tuple[str, ...] = ()
    """The states with rows enough."""
    changes: Mapping[str, float] | None = None
    """Each state's own change (those with any row)."""
    mean: float | None = None
    low: float | None = None
    high: float | None = None
    share: float | None = None
    failed: tuple[str, ...] = ()
    """The limits it missed."""


def judge(question: Question, level: Level, tallies: Mapping[str, Tally], limits: Limits) -> Judged:
    """Whether Missouri's number for ``question`` passes on ``tallies`` (docs/predict.md, "When a
    question passes"). With too few rows nothing is worked out."""
    if not level.is_set:
        return Judged(question, "not set", level.percent, tallies)
    enough = {
        state: found
        for state, found in sorted(tallies.items())
        if found.days >= limits.floor_days and len(found.dates) >= limits.floor_dates
    }
    if not enough:
        return Judged(question, "not judged", level.percent, tallies)
    percent, base = level.percent, limits.base_percent
    changes = {
        state: change(found.days, found.closed, percent, base)
        for state, found in sorted(tallies.items())
        if found.days
    }
    mean = sum(changes[state] for state in enough) / len(enough)
    share = sum(found.closed / found.days for found in enough.values()) / len(enough)
    low, high = drawn_range(enough, question, percent, limits)
    failed: list[str] = []
    if high >= 0:
        failed.append("the 90% range is not wholly below 0")
    failed += [f"{state} alone is above 0" for state, own in changes.items() if own > 0]
    if percent - 100 * share > limits.most_points_over:
        failed.append(f"more than {limits.most_points_over} points over the share that closed")
    return Judged(
        question,
        "no" if failed else "yes",
        percent,
        tallies,
        tuple(enough),
        changes,
        mean,
        low,
        high,
        share,
        tuple(failed),
    )


# --- the receipts ---------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Before:
    """What earlier scores left: the day files read, the states scored and the questions judged."""

    files: frozenset[str] = frozenset()
    states: frozenset[str] = frozenset()
    questions: frozenset[str] = frozenset()
    """The registered questions' names, and the added ones'."""


def read_receipts(folder: Path) -> Before:
    """Every receipt in ``folder``.

    Raises:
        StateTestError: one does not read, so it is not known what was scored.
    """
    files: set[str] = set()
    states: set[str] = set()
    questions: set[str] = set()
    for path in sorted(folder.glob("*.json")):
        try:
            kept = json.loads(path.read_text(encoding="utf-8"))
            asked = kept["questions"] | kept.get("after_high", {"questions": {}})["questions"]
            verdicts = {name: one["verdict"] for name, one in asked.items()}
            files |= {one["sha256"]["days"] for one in kept["states"].values()}
            named = set(kept["states"])
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            raise StateTestError(f"the receipt {path.name} does not read") from error
        judged = {name for name, verdict in verdicts.items() if verdict in ("yes", "no")}
        questions |= judged
        states |= named if judged else set()
    return Before(frozenset(files), frozenset(states), frozenset(questions))


def may_run(
    states: Sequence[str], today: date, rule: Rule, before: Before, *, more: bool = False
) -> None:
    """Refuse a run the rule does not allow, before any day file is opened. ``more``: a question
    added below the registered ones is still to be judged, and this run asks it.

    Raises:
        StateTestError: with the reason.
    """
    limits = rule.limits
    asked = [name for name, level in rule.levels.items() if level.is_set]
    if not more and all(name in before.questions for name in asked):
        raise StateTestError("every question was judged before, and none is asked twice")
    for state in states:
        if state in limits.never:
            raise StateTestError(f"{state}: its file was read before the rule, so it cannot test")
        if state in before.states:
            raise StateTestError(f"{state} was scored before, and no state is scored twice")
    if len(set(states)) != len(states):
        raise StateTestError("a state is named twice")
    if today > limits.last_day:
        raise StateTestError(f"the test closed on {limits.last_day:%b} {limits.last_day.day}")
    if today < limits.one_alone_from and not set(limits.both) <= set(states):
        alone = f"{limits.one_alone_from:%b} {limits.one_alone_from.day}"
        raise StateTestError(f"before {alone} it needs both {' and '.join(limits.both)}")


def receipt(
    found: Mapping[str, tuple[StateFiles, Rows]], judged: Sequence[Judged], made_at: datetime
) -> dict[str, JSONValue]:
    """What a score leaves behind. A question with too few rows keeps none of its closings."""

    def number(value: float | None) -> JSONValue:
        return None if value is None else round(value, 6)

    questions: dict[str, JSONValue] = {}
    for one in judged:
        answered = one.verdict in ("yes", "no")
        states: dict[str, JSONValue] = {}
        for state, rows in one.tallies.items():
            kept: dict[str, JSONValue] = {"days": rows.days, "dates": len(rows.dates)}
            if answered:
                kept |= {"closed": rows.closed, "change": number((one.changes or {}).get(state))}
            states[state] = kept
        questions[one.question] = {
            "verdict": one.verdict,
            "percent": one.percent,
            "weighed": list(one.weighed),
            "change": number(one.mean),
            "low": number(one.low),
            "high": number(one.high),
            "share": number(one.share),
            "failed": list(one.failed),
            "states": states,
        }
    return {
        "made_at": made_at.isoformat(timespec="seconds"),
        "rule_sha256": RULE_SHA256,
        "code_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "states": {
            state: {
                "sha256": dict(files.sha256),
                "alert_left": rows.alert_left,
                "silent_year": rows.silent_year,
            }
            for state, (files, rows) in found.items()
        },
        "questions": questions,
    }


def score(
    files: Sequence[StateFiles], rule: Rule, before: Before
) -> tuple[dict[str, tuple[StateFiles, Rows]], list[Judged]]:
    """Every question of ``rule`` on ``files``, those judged before left out.

    Raises:
        StateTestError: a day file was scored before.
    """
    limits = rule.limits
    for one in files:
        if one.sha256["days"] in before.files:
            raise StateTestError(f"{one.state}: this day file was scored before")
    seasons = range(limits.first_season, limits.last_season + 1)
    found = {
        one.state: (one, rows_of(one.calls, one.history, seasons, limits))
        for one in sorted(files, key=lambda one: one.state)
    }
    judged: list[Judged] = []
    for question in QUESTIONS:
        level = rule.levels[question]
        if question in before.questions:
            judged.append(Judged(question, "judged before", level.percent, {}))
            continue
        tallies = {
            state: tally(of_question(rows.rows, question)) for state, (_, rows) in found.items()
        }
        judged.append(judge(question, level, tallies, limits))
    return found, judged


# --- the words ------------------------------------------------------------------------------------


def _years(rows: Sequence[Row], closings: bool) -> str:
    seasons: dict[int, list[bool]] = defaultdict(list)
    for row in rows:
        seasons[season_of(row.day)].append(row.closed)
    return ", ".join(
        f"{season_label(season)} "
        + (f"{sum(found)} of {len(found)}" if closings else f"{len(found)}")
        for season, found in sorted(seasons.items())
    )


def score_lines(
    found: Mapping[str, tuple[StateFiles, Rows]], judged: Sequence[Judged], limits: Limits
) -> list[str]:
    """What a score prints: counts by state, question and school year, then each answer."""
    said: list[str] = []
    for state, (_, rows) in found.items():
        said.append(
            f"predict state-test: {state}: {rows.alert_left} days left out whose own alert was"
            f" called off by 9 PM, {rows.silent_year} of a school year the file is silent on"
        )
    for one in judged:
        answered = one.verdict in ("yes", "no")
        for state, own in one.tallies.items():
            rows_here = of_question(found[state][1].rows, one.question)
            counts = f"{own.days} district-days on {len(own.dates)} dates"
            if answered:
                counts += f", {own.closed} closed"
            years = f" ({_years(rows_here, answered)})" if rows_here else ""
            said.append(f"  {one.question}, {state}: {counts}{years}")
    for one in judged:
        line = f"predict state-test: {one.question}: {one.verdict.upper()}: {one.percent}%"
        if one.mean is not None and one.low is not None and one.high is not None:
            line += (
                f" against {limits.base_percent}%, on {' and '.join(one.weighed)}:"
                f" change {one.mean:+.4f} (90% range {one.low:+.4f} to {one.high:+.4f});"
                f" {100 * (one.share or 0):.1f}% closed"
            )
        said.append(line + (f"; missed: {'; '.join(one.failed)}" if one.failed else ""))
    return said


def level_lines(rows: Rows, levels: Mapping[Question, tuple[Level, day_after.Check]]) -> list[str]:
    """What the count of Missouri's numbers prints."""
    said = [
        f"predict state-test-levels: {MISSOURI}: {len(rows.rows)} rows; {rows.alert_left} days left"
        f" out whose own alert was called off by 9 PM, {rows.silent_year} of a school year the"
        " file is silent on"
    ]
    for question, (level, checked) in levels.items():
        rest = level.without_largest_date
        said.append(
            f"  {question}: {level.closed} of {level.days} on {level.dates} dates,"
            f" {100 * checked.level:.1f}%, said as {level.percent}%;"
            f" {'set' if level.is_set else 'NOT SET'}; held out Brier {level.brier_floor:.4f} /"
            f" {level.brier_held_out:.4f}, log loss {level.log_floor:.4f} /"
            f" {level.log_held_out:.4f}; without the largest date {rest.closed} of {rest.days}"
        )
        for fold in checked.folds:
            said.append(
                f"    {season_label(fold.season)}: {fold.closed} of {fold.days}, learned"
                f" {fold.learned:.4f}; Brier {fold.brier_floor:.4f} / {fold.brier_learned:.4f};"
                f" log loss {fold.log_floor:.4f} / {fold.log_learned:.4f}"
            )
    return said


# --- the commands ---------------------------------------------------------------------------------


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict state-test-levels`` and ``predict state-test``."""
    levels = actions.add_parser(
        "state-test-levels", help="Missouri's four numbers for a day right after a storm"
    )
    levels.add_argument(
        "--weather", type=Path, required=True, help="Missouri's weather.parquet (state-history)"
    )
    levels.add_argument("--out", type=Path, default=None, help="write the rule file here")
    levels.add_argument("--check", action="store_true", help="fail when the frozen file differs")
    levels.set_defaults(handler=run_levels)
    test = actions.add_parser(
        "state-test", help="score Missouri's numbers once on other states' files"
    )
    for name, text in (
        ("--state", "its postal code, as WV; once a state, with its two files"),
        ("--days", "its day file (leaid,date,call,scope,weather)"),
        ("--weather", "its weather.parquet (state-history)"),
    ):
        test.add_argument(name, action="append", required=True, help=text)
    highs = test.add_mutually_exclusive_group()
    highs.add_argument(
        "--highs",
        action="append",
        default=[],
        type=Path,
        help="its highs.parquet (state-highs), once a state, for the rule by the forecast high",
    )
    highs.add_argument(
        "--without-highs",
        action="store_true",
        help="the forecast archive could not be read: that rule is not judged, now or later, on"
        " these states",
    )
    test.set_defaults(handler=run_test)


def missouri(weather: Path) -> tuple[Rule, list[str]]:
    """Missouri's numbers with the test's limits, and what the count prints.

    Raises:
        StateTestError: the alert history is not Missouri's or does not read.
        ValueError: the record holds too little for a number.
        snowlight.predict.state_records.StateRecordError: the committed record does not read.
    """
    from snowlight.predict import state_records  # noqa: PLC0415

    record = state_records.load().states[MISSOURI.lower()]
    if record.open_days is None:
        raise ValueError("mo: no open-day rule")
    derived = record.derived[0].name
    data = state_records.read_derived(record, derived)
    history, sha256 = read_history(weather, MISSOURI)
    seasons = [int(label[:4]) for label in record.open_days.complete_years]
    rows = rows_of(day_after.read_calls(data), history, seasons, LIMITS)
    levels = {name: level_of(of_question(rows.rows, name), LIMITS) for name in QUESTIONS}
    rule = Rule(
        docs=DOCS,
        limits=LIMITS,
        levels={name: level for name, (level, _) in levels.items()},
        missouri_files={derived: hashlib.sha256(data).hexdigest(), **sha256},
    )
    return rule, level_lines(rows, levels)


def rule_bytes(rule: Rule) -> bytes:
    """The rule file's bytes."""
    return (json.dumps(rule.model_dump(mode="json"), indent=2) + "\n").encode()


def run_levels(args: argparse.Namespace) -> int:
    """Run ``predict state-test-levels``."""
    from snowlight.predict.state_records import StateRecordError  # noqa: PLC0415

    try:
        rule, said = missouri(args.weather)
        frozen = read_rule(RULE_PATH, RULE_SHA256) if args.check else None
    except (ValueError, KeyError, StateRecordError) as error:
        sys.stderr.write(f"predict state-test-levels: {type(error).__name__}: {error}\n")
        return 1
    sys.stdout.write("\n".join(said) + "\n")
    if args.out is not None:
        args.out.write_bytes(rule_bytes(rule))
    if frozen is not None and frozen != rule:
        sys.stderr.write("predict state-test-levels: the frozen rule file differs from the count\n")
        return 1
    return 0


def clock() -> datetime:
    """The time now."""
    return datetime.now(UTC)


def run_test(args: argparse.Namespace) -> int:
    """Run ``predict state-test``: nothing is said of a result before its receipt is written."""
    from snowlight.predict import state_test_high as by_high  # noqa: PLC0415 - it reads this module

    states = [str(state).upper() for state in args.state]
    now = clock()
    try:
        if not len(states) == len(args.days) == len(args.weather):
            raise StateTestError("each --state needs its own --days and --weather")
        rule = read_rule(RULE_PATH, RULE_SHA256)
        high_rule = by_high.read_rule(by_high.RULE_PATH, by_high.RULE_SHA256)
        before = read_receipts(RECEIPTS)
        high_open = not before.questions.issuperset(by_high.QUESTIONS)
        if high_open and not args.without_highs and len(args.highs) != len(states):
            raise StateTestError(
                "each --state needs its own --highs (predict state-highs), or --without-highs once"
                " for all when the forecast archive could not be read"
            )
        may_run(states, now.date(), rule, before, more=high_open and not args.without_highs)
        files = [
            read_state(state, Path(days), Path(weather))
            for state, days, weather in zip(states, args.days, args.weather, strict=True)
        ]
        highs = {
            state: by_high.read_highs(path, state)
            for state, path in zip(states, args.highs, strict=False)
        }
        found, judged = score(files, rule, before)
        added = by_high.score(found, judged, highs or None, high_rule, before)
        RECEIPTS.mkdir(parents=True, exist_ok=True)
        path = RECEIPTS / f"{'-'.join(found)}-{now:%Y%m%dT%H%M%SZ}.json"
        with path.open("xb") as out:
            kept = receipt(found, judged, now) | {"after_high": by_high.receipt(added)}
            out.write(dumps_json(kept))
    except (StateTestError, state_history.StateHistoryError, OSError) as error:
        sys.stderr.write(f"predict state-test: nothing was scored: {error}\n")
        return 1
    said = score_lines(found, judged, rule.limits)
    said += by_high.score_lines(added, high_rule.limits)
    said.append(f"predict state-test: the receipt is {path}; write the result into {DOCS}")
    sys.stdout.write("\n".join(said) + "\n")
    return 0

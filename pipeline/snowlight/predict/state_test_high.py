"""The rule by the forecast high, asked of West Virginia's and New Mexico's files in the same score
as Missouri's four numbers (docs/predict.md, "No alert, right after a storm: the test on other
states' files", "Added Dec 25, 2026: the rule by the forecast high is asked too").

``snowlight predict state-test`` (:mod:`snowlight.predict.after_storm`) asks its four registered
questions, and then this module asks two more of the rows it already has. The registered rule, its
numbers, its frozen file and its answers are read here and never changed.

**The rows** are those of ``next_day`` and ``after_off`` together: a school day with no alert right
after a no-school day under a winter alert, the days ``model.day_after_high`` serves
(:mod:`snowlight.predict.after_high`). Each needs its district's forecast high as the grid of 9 PM
the evening before said it, fetched by ``predict state-highs``
(:mod:`snowlight.predict.state_highs`) before any closing is read. A row with no high is left out
and counted, never guessed.

**The questions** (:data:`QUESTIONS`): ``high_full``, the rule at the level of Missouri's record,
and ``high_lower``, at the level of every other state, each against 1%. What is said on each row is
a whole percent from the frozen file's own table (:data:`RULE_PATH`, whose SHA-256 is
:data:`RULE_SHA256`), so a later change to ``config/predict.yaml`` does not change what is asked.

**What stays hidden.** The registered rule shows none of the closings of a question it did not
judge. The two questions here hold the rows of both registered ones, so where either was not judged
only the answer and the names of the limits missed are said and kept.

Nothing here is read by a pass, and no chance moves.
"""

import hashlib
import json
import random
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Final, Literal

from pydantic import BaseModel, ConfigDict, ValidationError, model_validator

from snowlight.output import JSONValue
from snowlight.predict import after_storm
from snowlight.predict.after_storm import Row, Rows, StateFiles, StateTestError, Verdict
from snowlight.predict.calendar import season_label, season_of
from snowlight.predict.config import PIPELINE_ROOT

type HighQuestion = Literal["high_full", "high_lower"]

QUESTIONS: Final[tuple[HighQuestion, ...]] = ("high_full", "high_lower")
RULE_PATH: Final = PIPELINE_ROOT / "data" / "predict" / "state-test-high.json"
RULE_SHA256: Final = "beb3326d571a1f671f929e57bb2bf25386009606e56adb95c2fce348f827f54e"
"""The frozen file's digest. It never changes: it was written before any outcome came."""
HIGHS: Final = "highs.parquet"
COUNTS: Final = "highs.json"
"""What ``predict state-highs`` leaves: ``district``, ``day``, ``high`` (whole degrees F, or none)
and ``why`` there is none; and beside it the counts and the SHA-256 of the first."""


# --- the frozen file ------------------------------------------------------------------------------


class _Frozen(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Constants(_Frozen):
    """The rule's constants, as ``model.day_after_high`` had them when it was asked."""

    warm: int
    cold: int
    at_warm: float
    cooling: float
    lower: float


class Reading(_Frozen):
    """How a district's high is read (:mod:`snowlight.predict.forecast_high`)."""

    element: str
    heading: str
    evening_hour: int
    """The hour, on the district's clock the evening before, the file must count at."""
    counts_after_minutes: int
    counts_for_hours: int
    files_tried: int
    school_share: float
    """The high is the one at least this share of the deciding schools reach or are colder than."""


class Limits(_Frozen):
    """The added questions' limits. The school years and months are the registered rule's."""

    base_percent: int
    floor_days: int
    floor_dates: int
    most_points_over: int
    draws: int
    range_rank: int
    seed: str


class HighRule(_Frozen):
    """The frozen file."""

    docs: str
    registered_sha256: str
    """The registered rule file these questions were added to."""
    rows_of: tuple[after_storm.Question, ...]
    """The registered questions whose rows are asked of again."""
    constants: Constants
    percent: dict[HighQuestion, dict[int, int]]
    """What is said, in whole percent, at each whole degree from ``cold`` to ``warm``."""
    reading: Reading
    limits: Limits

    @model_validator(mode="after")
    def _check(self) -> "HighRule":
        degrees = list(range(self.constants.cold, self.constants.warm + 1))
        if tuple(self.percent) != QUESTIONS or any(
            list(table) != degrees for table in self.percent.values()
        ):
            raise ValueError("the table is not one of whole degrees for each question")
        return self

    def said(self, question: HighQuestion, high: int) -> int:
        """What the rule says on a day with this forecast high, in whole percent."""
        return self.percent[question][min(max(high, self.constants.cold), self.constants.warm)]


def rule_bytes(rule: HighRule) -> bytes:
    """The frozen file's bytes."""
    return (json.dumps(rule.model_dump(mode="json"), indent=2) + "\n").encode()


def read_rule(path: Path, sha256: str) -> HighRule:
    """The frozen file of the added questions.

    Raises:
        StateTestError: it is missing, its bytes are not the pinned ones, or it does not read.
    """
    try:
        data = path.read_bytes()
    except OSError as error:
        raise StateTestError(
            f"the rule file of the forecast high does not read: {type(error).__name__}"
        ) from error
    if hashlib.sha256(data).hexdigest() != sha256:
        raise StateTestError(
            "the rule file of the forecast high was changed after it was frozen, so nothing is"
            " scored"
        )
    try:
        return HighRule.model_validate_json(data)
    except ValidationError as error:
        raise StateTestError("the rule file of the forecast high does not read") from error


# --- the highs ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class StateHighs:
    """One state's highs: ``None`` where the grid gave none."""

    state: str
    by_day: Mapping[tuple[str, date], int | None]
    history: Mapping[str, str]
    """The SHA-256 of the alert history's files whose days were asked."""
    sha256: str


def read_highs(path: Path, state: str) -> StateHighs:
    """A state's highs as ``predict state-highs`` left them (``path``: its ``highs.parquet``).

    Raises:
        StateTestError: a file is missing, is another state's or another rule's, or is not the one
            that was written.
    """
    import polars as pl  # noqa: PLC0415

    try:
        kept = json.loads(path.with_name(COUNTS).read_text(encoding="utf-8"))
        if path.name != HIGHS or kept["state"] != state:
            raise StateTestError(f"{state}: the highs are not this state's {HIGHS}")
        if kept["rule_sha256"] != RULE_SHA256:
            raise StateTestError(f"{state}: the highs were read for another rule file")
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if kept["sha256"] != digest:
            raise StateTestError(f"{state}: the file of highs was changed since")
        frame = pl.read_parquet(path).select("district", "day", "high")
        by_day = {(leaid, day): high for leaid, day, high in frame.iter_rows()}
        return StateHighs(state, by_day, dict(kept["history"]), digest)
    except (OSError, KeyError, TypeError, ValueError, pl.exceptions.PolarsError) as error:
        if isinstance(error, StateTestError):
            raise
        raise StateTestError(f"{state}: the highs do not read: {type(error).__name__}") from error


# --- the score ------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class OneDate:
    """One date's district-days, summed."""

    days: int
    closed: int
    said: int
    """The percents said."""
    change: int
    """Each day's Brier score less that of the base, in ten-thousandths, so nothing is rounded."""


@dataclass(frozen=True, slots=True)
class HighTally:
    """One state's rows of one question by date, in date order."""

    dates: tuple[OneDate, ...] = ()

    @property
    def days(self) -> int:
        """Its district-days."""
        return sum(one.days for one in self.dates)

    @property
    def closed(self) -> int:
        """Those that closed."""
        return sum(one.closed for one in self.dates)

    @property
    def said(self) -> float:
        """The percent said, on average."""
        return sum(one.said for one in self.dates) / self.days

    @property
    def change(self) -> float:
        """The mean change in Brier score: below 0 is better than the base."""
        return sum(one.change for one in self.dates) / self.days / 10_000


def tally(rows: Iterable[tuple[Row, int]], base: int) -> HighTally:
    """The rows by date, each with the percent said on it."""
    dates: dict[date, list[int]] = defaultdict(lambda: [0, 0, 0, 0])
    for row, percent in rows:
        came = 100 * row.closed
        one = dates[row.day]
        one[0] += 1
        one[1] += row.closed
        one[2] += percent
        one[3] += (percent - came) ** 2 - (base - came) ** 2
    return HighTally(tuple(OneDate(*dates[day]) for day in sorted(dates)))


def drawn_range(
    tallies: Mapping[str, HighTally], question: HighQuestion, limits: Limits
) -> tuple[float, float]:
    """The 90% range of the change, drawn as the registered questions' is: whole dates, each
    state's apart, each state with the same weight."""
    draws = [0.0] * limits.draws
    for state, found in tallies.items():
        rng = random.Random(f"{limits.seed}|{state}|{question}")  # noqa: S311 - a seeded draw
        many = len(found.dates)
        for n in range(limits.draws):
            days = change = 0
            for _ in range(many):
                one = found.dates[int(rng.random() * many)]
                days += one.days
                change += one.change
            draws[n] += change / days / 10_000 / len(tallies)
    draws.sort()
    return draws[limits.range_rank - 1], draws[-limits.range_rank]


@dataclass(frozen=True, slots=True)
class HighJudged:
    """One added question's answer."""

    question: HighQuestion
    verdict: Verdict
    tallies: Mapping[str, HighTally] = field(default_factory=dict)
    weighed: tuple[str, ...] = ()
    """The states with rows enough."""
    mean: float | None = None
    low: float | None = None
    high: float | None = None
    said: float | None = None
    """The percent said on average, each state with the same weight."""
    share: float | None = None
    failed: tuple[str, ...] = ()
    """The limits it missed."""


def judge(question: HighQuestion, tallies: Mapping[str, HighTally], limits: Limits) -> HighJudged:
    """Whether the rule passes at this level: the registered limits, on a percent that differs from
    row to row. With too few rows nothing is worked out."""
    enough = {
        state: found
        for state, found in sorted(tallies.items())
        if found.days >= limits.floor_days and len(found.dates) >= limits.floor_dates
    }
    if not enough:
        return HighJudged(question, "not judged", tallies)
    mean = sum(found.change for found in enough.values()) / len(enough)
    said = sum(found.said for found in enough.values()) / len(enough)
    share = sum(found.closed / found.days for found in enough.values()) / len(enough)
    low, high = drawn_range(enough, question, limits)
    failed: list[str] = []
    if high >= 0:
        failed.append("the 90% range is not wholly below 0")
    failed += [
        f"{state} alone is above 0"
        for state, found in sorted(tallies.items())
        if found.days and found.change > 0
    ]
    if said - 100 * share > limits.most_points_over:
        failed.append(f"more than {limits.most_points_over} points over the share that closed")
    return HighJudged(
        question,
        "no" if failed else "yes",
        tallies,
        tuple(enough),
        mean,
        low,
        high,
        said,
        share,
        tuple(failed),
    )


@dataclass(frozen=True, slots=True)
class HighScore:
    """The added questions' answers, and what they were worked out from."""

    judged: tuple[HighJudged, ...]
    highs: Mapping[str, StateHighs] | None
    """``None``: scored without them (``--without-highs``), or asked before."""
    no_high: Mapping[str, Mapping[int, int]] = field(default_factory=dict)
    """The rows left out for having no high, by state and school year."""
    hidden: tuple[str, ...] = ()
    """The registered questions not judged in this score, whose closings the numbers here would
    tell."""


def score(
    found: Mapping[str, tuple[StateFiles, Rows]],
    registered: Sequence[after_storm.Judged],
    highs: Mapping[str, StateHighs] | None,
    rule: HighRule,
    before: after_storm.Before,
) -> HighScore:
    """The added questions on the registered ones' rows, once those are ``registered``.

    Raises:
        StateTestError: a state's highs were asked for other days than its rows.
    """
    open_ = [question for question in QUESTIONS if question not in before.questions]
    if highs is None or not open_:
        verdict: Verdict = "not judged" if open_ else "judged before"
        return HighScore(tuple(HighJudged(question, verdict) for question in QUESTIONS), None)
    with_high: dict[str, list[tuple[Row, int]]] = {}
    no_high: dict[str, Counter[int]] = {}
    for state, (files, rows) in found.items():
        mine = highs[state]
        if any(files.sha256.get(name) != digest for name, digest in mine.history.items()):
            raise StateTestError(f"{state}: the highs were read for another alert history")
        with_high[state], no_high[state] = [], Counter()
        for row in rows.rows:
            if row.question not in rule.rows_of:
                continue
            if (row.leaid, row.day) not in mine.by_day:
                raise StateTestError(f"{state}: the highs were not asked for every day scored")
            high = mine.by_day[row.leaid, row.day]
            if high is None:
                no_high[state][season_of(row.day)] += 1
            else:
                with_high[state].append((row, high))
    judged = tuple(
        judge(
            question,
            {
                state: tally(
                    ((row, rule.said(question, high)) for row, high in rows),
                    rule.limits.base_percent,
                )
                for state, rows in with_high.items()
            },
            rule.limits,
        )
        for question in QUESTIONS
    )
    answered = {one.question for one in registered if one.verdict in ("yes", "no")}
    hidden = tuple(name for name in rule.rows_of if name not in answered)
    return HighScore(judged, highs, no_high, hidden)


# --- the receipt and the words --------------------------------------------------------------------


def receipt(found: HighScore) -> dict[str, JSONValue]:
    """The added questions' part of the score's receipt."""

    def number(value: float | None) -> JSONValue:
        return None if value is None else round(value, 6)

    questions: dict[str, JSONValue] = {}
    for one in found.judged:
        shown = one.verdict in ("yes", "no") and not found.hidden
        states: dict[str, JSONValue] = {}
        for state, rows in one.tallies.items():
            kept: dict[str, JSONValue] = {"days": rows.days, "dates": len(rows.dates)}
            if shown and rows.days:
                kept |= {
                    "closed": rows.closed,
                    "said": number(rows.said),
                    "change": number(rows.change),
                }
            states[state] = kept
        numbers: dict[str, JSONValue] = {
            "change": number(one.mean),
            "low": number(one.low),
            "high": number(one.high),
            "said": number(one.said),
            "share": number(one.share),
        }
        questions[one.question] = {
            "verdict": one.verdict,
            "weighed": list(one.weighed),
            "failed": list(one.failed),
            "states": states,
            **(numbers if shown else {}),
        }
    return {
        "rule_sha256": RULE_SHA256,
        "code_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "highs": None
        if found.highs is None
        else {
            state: {
                "sha256": one.sha256,
                "no_high": {
                    season_label(season): count
                    for season, count in sorted(found.no_high.get(state, {}).items())
                },
            }
            for state, one in found.highs.items()
        },
        "hidden": list(found.hidden),
        "questions": questions,
    }


def answer(found: HighScore) -> str:
    """What the two answers allow, as the docs' rule has it. If both pass, the full one counts."""
    by_name = {one.question: one for one in found.judged}
    full, lower = by_name["high_full"], by_name["high_lower"]
    if full.verdict == "judged before":
        return "the rule by the high was judged before, and is not asked again"
    if full.verdict == "not judged":
        return "the rule by the high was not judged, so what is served stays"
    if full.verdict == "yes":
        return (
            f"{' and '.join(full.weighed)} take the level of Missouri's record; the level of"
            " the other states needs a new ruling"
        )
    if lower.verdict == "yes":
        return "the lower level stays in every state that has it"
    return "neither level is better than 1%: 1% may be served there only by a new ruling"


def score_lines(found: HighScore, limits: Limits) -> list[str]:
    """What the score prints of the added questions: counts by state and school year only."""
    if found.highs is None:
        return [f"predict state-test: {answer(found)}"]
    said: list[str] = []
    for state, missing in found.no_high.items():
        years = ", ".join(f"{season_label(y)} {n}" for y, n in sorted(missing.items()))
        said.append(
            f"predict state-test: {state}: {sum(missing.values())} rows left out of the questions"
            f" by the forecast high, with no high read" + (f" ({years})" if years else "")
        )
    for one in found.judged:
        for state, own in one.tallies.items():
            counts = f"{own.days} district-days on {len(own.dates)} dates"
            if one.verdict in ("yes", "no") and not found.hidden and own.days:
                counts += f", {own.closed} closed, {own.said:.1f}% said on average"
            said.append(f"  {one.question}, {state}: {counts}")
    for one in found.judged:
        line = f"predict state-test: {one.question}: {one.verdict.upper()}"
        if one.mean is not None and not found.hidden:
            line += (
                f": {one.said:.1f}% on average against {limits.base_percent}%, on"
                f" {' and '.join(one.weighed)}: change {one.mean:+.4f} (90% range {one.low:+.4f}"
                f" to {one.high:+.4f}); {100 * (one.share or 0):.1f}% closed"
            )
        said.append(line + (f"; missed: {'; '.join(one.failed)}" if one.failed else ""))
    if found.hidden and any(one.verdict in ("yes", "no") for one in found.judged):
        said.append(
            "predict state-test: the numbers behind these two are not shown or kept:"
            f" {' and '.join(found.hidden)} not judged, and they would tell how many closed there"
        )
    said.append(f"predict state-test: {answer(found)}")
    return said

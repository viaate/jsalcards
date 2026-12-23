"""The trial's part of ``competitor score``: A, B and C on the finished live rows, the in-season
fits, the switch rule and the scoreboard's ``trial`` key (docs/competitor.md, "C, the trial").

Every run: the C index, the fits and the switch state are read through the publisher; every C file
the index lists up to yesterday is read; each active district-issue gets its outcome by the
board's own truth rule (a C file of the directory edition in use from the day's timeline, one of an
earlier edition, or of a day the live host has let go of, from the board's kept rows of its
edition, matched by index only where the editions are the same); then the rule is evaluated through
the checked-through day, one fit is appended per new labeled day, the fair board is asked for its
key (:func:`snowlight.competitor.fair.fair_key`), the switch state moves at most once, and the
scoreboard gets its ``trial`` key. Any failure here is logged and leaves the board as it would be
without it.
"""

import json
import sys
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final

import numpy as np
import polars as pl

from snowlight.competitor import fair, pairs, trial_issue, trial_score, trial_switch, truth
from snowlight.competitor.pairs import Issue
from snowlight.competitor.places import Directory
from snowlight.competitor.trial_issue import CFile, Index
from snowlight.competitor.trial_score import Row
from snowlight.predict import trial
from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS

PARITY_KEEP: Final = 20
"""The newest parity verdicts the scoreboard and switch.json keep."""
FAULTS_SHOWN: Final = 5

type CFiles = Mapping[tuple[date, str], CFile]
type FairDays = Callable[[CFiles], Sequence[fair.Day]]
"""The fair board's days with this run's C files (:mod:`fair`); it may raise."""


def _out(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


@dataclass(frozen=True, slots=True)
class Item:
    """A scored row with the inputs its in-season fit reads."""

    row: Row
    snow: float
    ice: float
    warning: float
    morning: float | None
    """The phase C was made with (the C file's: the paired file's own, not the issue's), or
    ``None`` where C was A (a file made before the evening phase): such a row enters no fit."""
    a_read: float
    """The A that C read (the C file's ``a_read``): what the fit reads, never the row's ``a``."""


@dataclass(frozen=True, slots=True)
class Kept:
    """An earlier edition's kept issue: its stamp and each district's outcome (1 no school, 0
    open or delayed)."""

    directory: Mapping[str, Any]
    y: Mapping[int, int]


@dataclass(frozen=True, slots=True)
class BoardIssue:
    """One issue's board rows (winter weather only) and the edition their indexes are of."""

    day: date
    issue: str
    directory: Mapping[str, Any]
    rows: pl.DataFrame


@dataclass(slots=True)
class Result:
    """What the trial part writes and says, and the rows it scored (for the leaderboard)."""

    files: dict[str, bytes] = field(default_factory=dict)
    key: dict[str, Any] = field(default_factory=dict)
    action: str = "none"
    rows: list[Row] = field(default_factory=list)
    """Every active district-issue with a known outcome of a weekday final for the rule (each
    issue's C file made or skipped, the day over): one still open, or given up, is left out."""
    c_files: dict[tuple[date, str], CFile] = field(default_factory=dict)
    """Every C file read this run of a weekday final for the rule, by issue."""


def same_edition(one: Mapping[str, Any], other: Mapping[str, Any]) -> bool:
    """Whether two stamps are of one directory edition (their indexes point alike)."""
    keys = ("generated_on", "schools", "districts")
    if any(one.get(k) != other.get(k) for k in keys):
        return False
    a, b = one.get("content_sha256"), other.get("content_sha256")
    return a is None or b is None or a == b


def statuses(
    start: datetime,
    today: date,
    index: Index,
    unread: set[tuple[date, str]],
    final: frozenset[date],
) -> tuple[dict[date, str], list[date]]:
    """Each weekday's status for the rule (``final``, ``open`` or ``unread``) and the unknown
    weekdays (an issue with no C file: skipped or not made), from ``start`` to ``today``."""
    status: dict[date, str] = {}
    unknown: list[date] = []
    made = set(index.made)
    have = index.have()
    for day, issue in trial_issue.issues_from(start, today - timedelta(days=1)):
        key = (day.isoformat(), issue.value)
        found = status.get(day, trial_switch.FINAL)
        if (day, issue.value) in unread:
            found = trial_switch.UNREAD
        elif found != trial_switch.UNREAD and (key not in have or day not in final):
            found = trial_switch.OPEN
        status[day] = found
        if key not in made and (not unknown or unknown[-1] != day):
            unknown.append(day)
    return status, unknown


def items_of(
    files: Sequence[CFile],
    outcome: Callable[[CFile], Mapping[int, int]],
) -> list[Item]:
    """Every C file's active rows with their outcomes (``None`` where unknown), each with the
    inputs its C was made with."""
    found: list[Item] = []
    for cf in files:
        ys = outcome(cf)
        morning = None if cf.morning is None else float(cf.morning)
        for r in cf.rows:
            if r.state not in REGION_OF:
                continue
            row = Row(
                leaid=r.leaid,
                state=r.state,
                region=REGION_OF[r.state],
                day=cf.day,
                issue=cf.issue.value,
                w=float(r.weight),
                y=ys.get(r.k),
                a=r.a / 100,
                c=r.c / 100,
            )
            found.append(
                Item(row, r.snow / 100, r.ice / 1000, float(r.warning), morning, r.a_read / 100)
            )
    return found


def state_days(items: Sequence[Item]) -> dict[str, int]:
    """Each state's distinct finished days with a labeled active row the fit counts (stage 2:
    the trial step's ``days``, so the panel says how many of this winter's alert days the
    state's key learned from)."""
    found: dict[str, set[date]] = {}
    for it in items:
        found.setdefault(it.row.state, set()).add(it.row.day)
    return {state: len(days) for state, days in sorted(found.items())}


def state_neff(items: Sequence[Item]) -> dict[str, float]:
    """Each state's effective count of the labeled district-days the fit counts (stage 3, Kish):
    ``(sum w)^2 / sum w^2``, ``w`` each district-day's fit weight (half its schools at each of its
    issues, :func:`snowlight.predict.trial.optimum`), to 3 decimals. Three days of one large
    district count about 3, however many schools it has; 20 small districts on one day count
    about 20 (docs/predict.md, "Where C serves")."""
    weights: dict[str, dict[tuple[str, date], float]] = {}
    for it in items:
        days = weights.setdefault(it.row.state, {})
        key = (it.row.leaid, it.row.day)
        days[key] = days.get(key, 0.0) + it.row.w / 2.0
    found: dict[str, float] = {}
    for state, days in sorted(weights.items()):
        w = np.array(list(days.values()), dtype=np.float64)
        squares = float(np.sum(w**2))
        if squares > 0:
            found[state] = round(float(np.sum(w)) ** 2 / squares, 3)
    return found


def fits_to_add(  # noqa: PLR0913, PLR0917 - the model, the rows, the evaluation, the fits and the clock
    setup: trial_issue.Setup,
    items: Sequence[Item],
    evaluation: trial_switch.Evaluation,
    fits: Sequence[trial.Fit],
    start: datetime,
    now: datetime,
) -> list[trial.Fit]:
    """One in-season fit per new labeled day through the checked-through day, in day order, all
    made at this run's ``now`` (never backdated: L-N4), on the rows where C was made (each with
    the phase it was made with). A broken fit is logged and not added."""
    ct = evaluation.through
    if evaluation.hold or ct is None:
        return []
    winter = trial.winter_of(ct)
    mine = [f for f in fits if f.model == setup.model_id and f.winter == winter]
    done = max((f.through for f in mine), default=start.date() - timedelta(days=1))
    labeled = [
        it
        for it in items
        if it.row.y is not None
        and it.morning is not None
        and it.row.day not in evaluation.gave_up
        and trial.winter_of(it.row.day) == winter
    ]
    new_days = sorted({it.row.day for it in labeled if done < it.row.day <= ct})
    added: list[trial.Fit] = []
    for day in new_days:
        part = [it for it in labeled if it.row.day <= day]
        rows = trial.Rows(
            key=tuple(trial.key_of(it.row.state, it.row.day) for it in part),
            a=np.array([it.a_read for it in part]),  # the A that C reads, never A as published
            snow=np.array([it.snow for it in part]),
            ice=np.array([it.ice for it in part]),
            warning=np.array([it.warning for it in part]),
            morning=np.array([float(it.morning or 0.0) for it in part]),
            y=np.array([float(it.row.y or 0) for it in part]),
            w=np.array([it.row.w for it in part]),
        )
        try:
            fit = trial.refit(
                setup.model,
                rows,
                through=day,
                made_at=now,
                model_id=setup.model_id,
                bound=setup.settings.model.refit_key_bound,
                days=len({it.row.day for it in part}),
                state_days=state_days(part),
                state_neff=state_neff(part),
            )
        except trial.TrialError as error:
            _out(f"competitor: trial: no fit through {day}: {error}; the last good fit stays")
            continue
        added.append(fit)
    return added


def board_rows(
    issues: Sequence[BoardIssue],
    files: Mapping[tuple[date, str], CFile],
    directory: Directory,
    storm_dates: set[tuple[str, date]],
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """The board's own rows on storm dates with a C file of their edition: A, B, C (the C file's
    chance on its active districts, A elsewhere), y and the weight."""
    cols: list[list[float]] = [[], [], [], [], []]
    for bi in issues:
        cf = files.get((bi.day, bi.issue))
        if cf is None or not same_edition(cf.directory, bi.directory):
            continue
        by_k = {r.k: r for r in cf.rows}
        current = not directory.edition_of(bi.directory)
        for k, ours, theirs, y, w in bi.rows.select(
            "district", "ours", "theirs", "y", "weight"
        ).iter_rows():
            found = by_k.get(int(k))
            if found is not None:
                state: str | None = found.state
            elif current and 0 <= int(k) < len(directory.district_ids):
                state = STATE_BY_FIPS.get(directory.district_ids[int(k)][:2])
            else:
                continue
            region = None if state is None else REGION_OF.get(state)
            if region is None or (region, bi.day) not in storm_dates:
                continue
            for col, v in zip(
                cols, (ours, theirs, ours if found is None else found.c / 100, y, w), strict=True
            ):
                col.append(float(v))
    a, b, c, y, w = (np.array(col, dtype=np.float64) for col in cols)
    return a, b, c, y, w


def parity_verdicts(files: Sequence[CFile]) -> list[dict[str, Any]]:
    """Each C file's parity verdict (its ``pass`` block, stage 2), newest first: the day, the
    issue, the verdict and how many faults. The predict pass's gate reads these from
    switch.json (DECISIONS2 1)."""
    found: list[dict[str, Any]] = []
    for cf in sorted(files, key=lambda f: (f.day, f.issue is Issue.MORNING), reverse=True):
        if cf.passed is None:
            continue
        found.append(
            {
                "day": cf.day.isoformat(),
                "issue": cf.issue.value,
                "verdict": str(cf.passed.get("verdict")),
                "faults": len(cf.passed.get("faults") or ()),
            }
        )
    return found[:PARITY_KEEP]


def parity_board(files: Sequence[CFile]) -> dict[str, Any]:
    """The scoreboard's ``parity``: the newest verdicts, their counts by class and cause, and
    the newest faults with their rows (k, a, c, c_job)."""
    newest = [
        cf
        for cf in sorted(files, key=lambda f: (f.day, f.issue is Issue.MORNING), reverse=True)
        if cf.passed is not None
    ][:PARITY_KEEP]
    counts = Counter(str((cf.passed or {}).get("verdict")) for cf in newest)
    causes = Counter(
        str((cf.passed or {}).get("cause"))
        for cf in newest
        if (cf.passed or {}).get("cause") is not None
    )
    faults = [
        {
            "day": cf.day.isoformat(),
            "issue": cf.issue.value,
            "rows": list((cf.passed or {}).get("faults") or ())[: trial_issue.FAULT_ROWS],
        }
        for cf in newest
        if (cf.passed or {}).get("verdict") == "fault"
    ][:FAULTS_SHOWN]
    return {
        "verdicts": parity_verdicts(newest),
        "counts": dict(sorted(counts.items())),
        "causes": dict(sorted(causes.items())),
        "faults": faults,
    }


def serving_of(files: Sequence[CFile]) -> tuple[str, str | None]:
    """What the newest issue's paired file served, by its pass record, and why (``A`` with no
    record: nothing served C)."""
    for cf in sorted(files, key=lambda f: (f.day, f.issue is Issue.MORNING), reverse=True):
        passed = cf.passed
        if passed is None or passed.get("served") is None:
            continue
        return str(passed["served"]), passed.get("why") or None
    return "A", None


def where_of(files: Sequence[CFile], fits: Sequence[trial.Fit] = ()) -> dict[str, Any] | None:
    """Where the newest issue's pass would serve C, or serves it (stage 3, display only; the
    scoreboard's ``where``, apart from the evaluation's ``hold``): the newest C file whose pass
    block carries the held set (schema 2): its day, issue, what was served, the rows kept at A
    (``at_a``), and each state's active rows, rows at A, rows at A inside a
    state that serves, the pass's verdict, and the fit's alert days, effective count and key
    there (the C file's own fit, ``None`` where it is the base or not in ``fits``). ``None``
    before stage 3's first record."""
    for cf in sorted(files, key=lambda f: (f.day, f.issue is Issue.MORNING), reverse=True):
        passed = cf.passed
        if passed is None or not isinstance(passed.get("states"), dict):
            continue
        sha = None if cf.fit is None else cf.fit.get("sha256")
        fit = next((f for f in fits if f.sha256 == sha), None)
        winter = trial.winter_of(cf.day)
        states: dict[str, Any] = {}
        for state, entry in dict(passed["states"]).items():
            if not isinstance(entry, list) or len(entry) != 4:  # noqa: PLR2004 - the block's
                continue
            states[state] = {
                "active": entry[0],
                "at_a": entry[1],
                "inside": entry[2],
                "why": entry[3],
                "days": None if fit is None else fit.state_days.get(state, 0),
                "neff": None if fit is None else fit.state_neff.get(state),
                "key": None if fit is None else fit.keys.get(f"{state}|{winter}"),
            }
        return {
            "day": cf.day.isoformat(),
            "issue": cf.issue.value,
            "served": passed.get("served"),
            "at_a": passed.get("held"),
            "rows": passed.get("rows"),
            "states": states,
        }
    return None


def serving_states(where: Mapping[str, Any] | None) -> list[str]:
    """The states the newest held set serves C in (``serves``)."""
    if where is None:
        return []
    return sorted(
        state
        for state, entry in dict(where.get("states") or {}).items()
        if isinstance(entry, Mapping) and entry.get("why") == "serves"
    )


def served_share(rows: Sequence[Row], states: Sequence[str]) -> dict[str, Any]:
    """The rule's 8 measures of A and C on the scored rows of ``states`` (where the newest held
    set would serve), and their share of the rows and of the schools (display only: the rule is
    earned on the whole country's rows, DECISIONS3)."""
    scored = [r for r in rows if r.y is not None]
    mine = [r for r in scored if r.state in set(states)]
    total_w = sum(r.w for r in scored)
    found: dict[str, Any] = {
        "states": list(states),
        "rows": len(mine),
        "row_share": None if not scored else round(len(mine) / len(scored), 4),
        "school_share": None if total_w <= 0 else round(sum(r.w for r in mine) / total_w, 4),
    }
    if not mine:
        return found
    y = np.array([float(r.y or 0) for r in mine])
    w = np.array([r.w for r in mine])
    a = np.array([r.a for r in mine])
    c = np.array([r.c for r in mine])
    measures = {
        "A": trial_score.measures(a, y, w, a, of_a=True),
        "C": trial_score.measures(c, y, w, a, of_a=False),
    }
    found["measures"] = {
        side: {name: None if v is None else round(float(v), 6) for name, v in values.items()}
        for side, values in measures.items()
    }
    return found


def made_under_c(
    files: Sequence[CFile], history: Sequence[Mapping[str, Any]]
) -> frozenset[tuple[date, str]]:
    """The issues whose paired file was made while the switch state said C (its history at the
    file's ``generated_at``, :func:`trial_issue.switched_at`): their rows score what the file
    showed. A file whose time does not read counts as made under A."""
    found: set[tuple[date, str]] = set()
    for cf in files:
        try:
            made = datetime.fromisoformat(cf.predictions_at).astimezone(UTC)
        except ValueError:
            continue
        if trial_issue.switched_at(history, made, cf.day):
            found.add((cf.day, cf.issue.value))
    return frozenset(found)


def moved_last6(
    rows: Sequence[Row],
    last6: Sequence[str],
    unknown: Sequence[date],
    under_c: frozenset[tuple[date, str]] = frozenset(),
) -> dict[str, Any]:
    """The scored rows of the newest 6 closing region storms (the revert's window), split by what
    their file was made under (display only). ``under_a``: files made while the switch said A,
    scored on C the job computes, which no one saw; ``differ`` counts the rows where that C is not
    A (``c != a``). ``under_c``: files made while it said C (``under_c``, :func:`made_under_c`),
    scored on what each file showed; ``moved`` counts the rows whose published chance carried
    the step (``c != a``: a held or unstepped row showed A). Each with its storms."""
    ids = trial_score.storm_ids(rows, unknown)
    window = set(last6)
    inside = [r for r in rows if r.y is not None and ids.get((r.region, r.day)) in window]

    def part(of: Sequence[Row], name: str) -> dict[str, int]:
        off = [r for r in of if r.c != r.a]
        return {
            "rows": len(of),
            name: len(off),
            "storms": len({ids[(r.region, r.day)] for r in off}),
        }

    return {
        "rows": len(inside),
        "under_a": part([r for r in inside if (r.day, r.issue) not in under_c], "differ"),
        "under_c": part([r for r in inside if (r.day, r.issue) in under_c], "moved"),
    }


def _since(state: trial_switch.State, start: datetime) -> str:
    moved = [h for h in state.history if h.get("action") in {"switch", "revert"}]
    if moved:
        return str(moved[-1]["at"])
    fresh = [h for h in state.history if "served A" in str(h.get("action", ""))]
    return str(fresh[-1]["at"]) if fresh else trial_issue.zulu(start)


def fair_key_of(
    fair_days: FairDays | None, c_files: CFiles, through: date | None
) -> dict[str, Any] | None:
    """What the fair board says of the switch, on its days through the checked-through one
    (:func:`fair.fair_key`): ``None``, which never agrees, when no day is checked yet, when there is
    no fair board or when it could not be scored (logged)."""
    if fair_days is None or through is None:
        return None
    try:
        return fair.fair_key(fair_days(c_files), through)
    except Exception as error:  # it then holds a switch back, and nothing else
        _out(f"::warning::competitor: trial: the fair board did not score ({error!r})")
        return None


HELD_BACK: Final = "the rule is met, the fair board does not agree yet"
NOT_NOW: Final = "the rule was met and is not now, and the fair board had not agreed"


def held_line(key: Mapping[str, Any] | None, *, met: bool) -> str:
    """The run's line while a switch is held back: what the fair board has and what it needs
    (``met``: the rule holds in full at this evaluation)."""
    if not met:
        return f"{NOT_NOW}; nothing switches"
    if key is None:
        return f"{HELD_BACK} (it could not be scored this run); nothing switches"
    low = "none yet" if key["low"] is None else f"{key['low']:+.5f}"
    return (
        f"{HELD_BACK} ({key['storms']} of {key['need_storms']} closing storms; the low end of A's "
        f"Brier less C's {low}, above 0 needed); nothing switches"
    )


def _say_switch(
    state: trial_switch.State,
    action: str,
    evaluation: trial_switch.Evaluation,
    key: Mapping[str, Any] | None,
) -> None:
    """The run's lines on the switch: a warning when it moved, and why it does not while one is
    held back."""
    if action in {"switch", "revert"}:
        _out(
            f"::warning::competitor: trial: {action} through {evaluation.through}: "
            f"switch.json now says {state.served}; the predict pass serves C only while every "
            "check on it holds"
        )
    if action == "dropped":
        _out(
            f"::warning::competitor: trial: the switch held back is off for this winter through "
            f"{evaluation.through}: C fell behind A on the rule's own rows first"
        )
    if state.held_back is not None and evaluation.found is not None:
        _out(f"competitor: trial: {held_line(key, met=evaluation.found['ok'] is True)}")


def score_trial(  # noqa: PLR0913, PLR0915, PLR0917 - the run's every input, in one place
    store: trial_issue.Store,
    directory: Directory,
    final: frozenset[date],
    outcome: Callable[[CFile], Mapping[int, int]],
    issues: Sequence[BoardIssue],
    now: datetime,
    settings: trial.Settings | None = None,
    *,
    fair_days: FairDays | None = None,
) -> Result:
    """The trial's files to write and the scoreboard's ``trial`` key (see the module;
    ``settings``: the committed ones by default; ``fair_days``: the fair board this run, without
    which nothing switches to C)."""
    found = Result()
    try:
        settings = trial.load_settings() if settings is None else settings
        model = trial.load_model(settings.model.sha256)
    except (trial.TrialError, OSError) as error:
        _out(f"competitor: trial: not scored ({error})")
        found.key = {"error": str(error)}
        return found
    rule, start = settings.rule, settings.rule.start
    rule_sha, model_id = trial.rule_sha256(settings), trial.model_sha256(settings)
    try:
        index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
        fits_held = store.read(trial_issue.FITS_KEY)
        fits = trial_issue.fits_of(fits_held)
    except trial_issue.TrialFileError as error:
        _out(f"competitor: trial: not scored ({error}); nothing written")
        found.key = {"error": str(error)}
        return found
    held_switch = store.read(trial_issue.SWITCH_KEY)
    try:
        state: trial_switch.State | None = trial_switch.state_of(held_switch, rule_sha, model_id)
    except trial_switch.SwitchError as error:
        _out(f"competitor: trial: {error}; it is left as it is and no decision is made")
        state = None
    yesterday = now.date() - timedelta(days=1)
    every, unread_all = trial_issue.read_c_files(store, index, now.date())
    # The rule reads through yesterday; the parity monitor also reads today's issues.
    files = [cf for cf in every if cf.day <= yesterday]
    unread = {key for key in unread_all if key[0] <= yesterday}
    by_issue = {(cf.day, cf.issue.value): cf for cf in files}
    items = items_of(files, outcome)
    status, unknown = statuses(start, now.date(), index, unread, final)
    evaluation = trial_switch.evaluate(
        [it.row for it in items], status, unknown, start.date(), now, rule
    )
    # The leaderboard's A and C and all three: a weekday only once it is final for the rule, so
    # one still open waits, and one given up (it was open until then) never enters at all.
    settled = {day for day, s in status.items() if s == trial_switch.FINAL}
    found.rows = [it.row for it in items if it.row.y is not None and it.row.day in settled]
    found.c_files = {key: cf for key, cf in by_issue.items() if cf.day in settled}
    setup = trial_issue.Setup(model, settings, model_id, tuple(fits))
    added = fits_to_add(setup, items, evaluation, fits, start, now)
    if added:
        entries = trial_issue.fit_entries(fits_held) + [f.entry() for f in added]
        found.files[trial_issue.FITS_KEY] = trial_issue.fits_bytes(entries)
        _out(f"competitor: trial: {len(added)} in-season fit(s) through {added[-1].through}")
    fair_key = fair_key_of(fair_days, found.c_files, evaluation.through)
    if state is not None:
        new, found.action = trial_switch.advance(
            state, evaluation, rule, rule_sha, model_id, now, fair_key
        )
        new = replace(new, parity=tuple(parity_verdicts(every)) or new.parity)
        data = new.to_bytes()
        if data != held_switch:
            found.files[trial_issue.SWITCH_KEY] = data
        state = new
        _say_switch(state, found.action, evaluation, fair_key)
    key: dict[str, Any] = {
        "start": trial_issue.zulu(start),
        "rule_sha256": rule_sha,
        "model_sha256": model_id,
        "kill_switch": settings.serve,
        "checked_through": None if evaluation.through is None else evaluation.through.isoformat(),
        "hold": "a C file did not read this run" if evaluation.hold else None,
        "gave_up": sorted(d.isoformat() for d in evaluation.gave_up),
        "c_files": len(files),
        "fits": len(fits) + len(added),
        "fit_through": None
        if not fits and not added
        else max(f.through for f in [*fits, *added]).isoformat(),
    }
    if evaluation.through is not None:
        key["fair_key"] = fair_key  # null: the fair board could not be scored this run
    if evaluation.found is not None:
        key.update(trial_score.board_key(evaluation.found, rule))
        ct = evaluation.through
        assert ct is not None  # noqa: S101 - a result is through a day
        here = [
            it.row
            for it in items
            if it.row.day <= ct and trial.winter_of(it.row.day) == trial.winter_of(ct)
        ]
        dates = set(trial_score.storm_ids(here, unknown))
        a, b, c, y, w = board_rows(
            [i for i in issues if i.day <= ct and pairs.issued_at(i.day, Issue(i.issue)) >= start],
            by_issue,
            directory,
            dates,
        )
        key["board"] = trial_score.board_block(a, b, c, y, w)
    serving, why = serving_of(every)
    key["parity"] = parity_board(every)
    # Stage 3 (display only): where the newest pass would serve C, the rule's measures on those
    # states' rows, and the revert window's rows, split by what each file was made under: C the
    # job computes before a switch (where it differs from A), what the file showed after one
    # (where the published chance carried the step).
    where = where_of(every, [*fits, *added])
    if where is not None:
        key["where"] = where
        key["served_share"] = served_share(found.rows, serving_states(where))
    if evaluation.found is not None and "last6" in evaluation.found:
        key["moved_last6"] = moved_last6(
            [it.row for it in items],
            list(evaluation.found["last6"]),
            unknown,
            made_under_c(files, () if state is None else state.history),
        )
    if state is not None:
        key.update(
            served=state.served,
            since=_since(state, start),
            pending=None if state.pending is None else state.pending.isoformat(),
            reverted=state.reverted,
            held_back=None if state.held_back is None else state.held_back.isoformat(),
            history=[dict(h) for h in state.history],
            serving=serving,
            serving_why=why,
            note=f"switch.json says C; the newest issue served A ({why or 'no record'})"
            if state.served == "C" and serving != "C"
            else None,
        )
    else:
        key["switch_error"] = "switch.json does not read: left as it is"
    found.key = json.loads(json.dumps(key, default=str))
    return found


def kept_by_issue(held: Mapping[str, bytes | None]) -> dict[tuple[date, str], Kept]:
    """Each kept issue's stamp and its districts' outcomes, from the month files as held; none
    for an issue on a day the truth does not score (a planned break day, :func:`truth.scored`)."""
    found: dict[tuple[date, str], Kept] = {}
    columns = pairs.KEPT_COLUMNS
    at_k, at_y = columns.index("district"), columns.index("y")
    for data in held.values():
        if data is None:
            continue
        try:
            kept = pairs.kept_from(data)
        except pairs.PairError:
            continue
        for k in kept:
            if not truth.scored(k.day):
                continue
            ys = {int(row[at_k]): int(float(row[at_y]) > 0.5) for row in k.rows}  # noqa: PLR2004
            found[(k.day, k.issue)] = Kept(directory=k.directory, y=ys)
    return found

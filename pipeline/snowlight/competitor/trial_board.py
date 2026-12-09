"""The trial's part of ``competitor score``: A, B and C on the finished live rows, the in-season
fits, the switch rule and the scoreboard's ``trial`` key (docs/competitor.md, "C, the trial").

Every run: the C index, the fits and the switch state are read through the publisher; every C file
the index lists up to yesterday is read; each active district-issue gets its outcome by the
board's own truth rule (a C file of the directory edition in use from the day's timeline, one of an
earlier edition from the board's kept rows of that edition, matched by index only where the
editions are the same); then the rule is evaluated through the checked-through day, one fit is
appended per new labeled day, the switch state moves at most once, and the scoreboard gets its
``trial`` key. Any failure here is logged and leaves the board as it would be without it.
"""

import json
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Final

import numpy as np
import polars as pl

from snowlight.competitor import pairs, trial_issue, trial_score, trial_switch
from snowlight.competitor.pairs import Issue
from snowlight.competitor.places import Directory
from snowlight.competitor.trial_issue import CFile, Index
from snowlight.competitor.trial_score import Row
from snowlight.predict import trial
from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS

STAGE_NOTE: Final = "the rule is met; C is not served until the pass path ships"
"""Stage 1: whatever switch.json says, the public chance is A (DECISIONS, two stages)."""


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
            found.append(Item(row, r.snow / 100, r.ice / 1000, float(r.warning), morning))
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
            a=np.array([it.row.a for it in part]),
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


def _since(state: trial_switch.State, start: datetime) -> str:
    moved = [h for h in state.history if h.get("action") in {"switch", "revert"}]
    if moved:
        return str(moved[-1]["at"])
    fresh = [h for h in state.history if "served A" in str(h.get("action", ""))]
    return str(fresh[-1]["at"]) if fresh else trial_issue.zulu(start)


def score_trial(  # noqa: PLR0913, PLR0915, PLR0917 - the run's every input, in one place
    store: trial_issue.Store,
    directory: Directory,
    final: frozenset[date],
    outcome: Callable[[CFile], Mapping[int, int]],
    issues: Sequence[BoardIssue],
    now: datetime,
    settings: trial.Settings | None = None,
) -> Result:
    """The trial's files to write and the scoreboard's ``trial`` key (see the module;
    ``settings``: the committed ones by default)."""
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
    files, unread = trial_issue.read_c_files(store, index, now.date() - timedelta(days=1))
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
    if state is not None:
        new, found.action = trial_switch.advance(state, evaluation, rule, rule_sha, model_id, now)
        data = new.to_bytes()
        if data != held_switch:
            found.files[trial_issue.SWITCH_KEY] = data
        state = new
    if found.action in {"switch", "revert"} and state is not None:
        _out(
            f"::warning::competitor: trial: {found.action} through {evaluation.through}: "
            f"switch.json now says {state.served}; nothing serves C until the pass path ships"
        )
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
    if state is not None:
        key.update(
            served=state.served,
            since=_since(state, start),
            pending=None if state.pending is None else state.pending.isoformat(),
            reverted=state.reverted,
            history=[dict(h) for h in state.history],
            serving="A",
            note=STAGE_NOTE if state.served == "C" else None,
        )
    else:
        key["switch_error"] = "switch.json does not read: left as it is"
    found.key = json.loads(json.dumps(key, default=str))
    return found


def kept_by_issue(held: Mapping[str, bytes | None]) -> dict[tuple[date, str], Kept]:
    """Each kept issue's stamp and its districts' outcomes, from the month files as held."""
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
            ys = {int(row[at_k]): int(float(row[at_y]) > 0.5) for row in k.rows}  # noqa: PLR2004
            found[(k.day, k.issue)] = Kept(directory=k.directory, y=ys)
    return found

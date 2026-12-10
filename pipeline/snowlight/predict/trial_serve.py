"""C on the predict pass (stage 2, docs/predict.md "The trial on the passes"): which day, whether
C is served or only recorded (the dry run), the plan the file is made with, C's plausibility,
the size projection, the beside record, and the guard every main-thread step runs under.

**One computation for the dry run and for serving.** The plan (:class:`Plan`) holds what C needs
for the one school day whose C phase is open (``D*``): the fit the job would use for the file
(:func:`snowlight.predict.trial.fit_for` with the file's own ``generated_at``), the phase, and
each district's snow, ice and state from this pass's read of the blend. The file is made as A,
then C is computed for every active district of ``D*`` in one vector call
(:func:`snowlight.predict.trial.c_whole`, the job's own call), so the pass and the job agree to
the bit (T-N1). Dry, C is only noted; served, a district whose C is not A gets the trial's step.

**Serving A is the default, and any doubt serves A** (:meth:`TrialRun.plan`, DESIGN2 3.1): C is
served only when the trial loaded, the kill switch is ``auto`` (at the run's start and at the
branch head this pass), publishing is on, no trial step failed this run, this pass's
``switch.json`` says C for this rule, model and winter (a held copy only ever gives A), it is
checked through a recent school day, the parity gate holds, an in-season fit with its
``state_days`` is in this pass's ``fits.json``, C is plausible for that fit, the blend read is
of this pass's directory and was ready (or a held read of ``D*`` at most ``hold_cycles`` hours
older is), and the C file fits the budget at A's own first step.

**Nothing here can darken a pass** (S3): every step runs under :meth:`TrialRun.guarded`, which
on any exception latches the trial off for the run, says the step and the exception's type once,
and returns the no-trial value, so A is published and frozen as if there were no trial.
"""

import json
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Final, Protocol

import numpy as np
import numpy.typing as npt

from snowlight.predict import blendwin, trial
from snowlight.predict.calendar import is_school_day
from snowlight.predict.trial_read import BlendRead, Files, PassDirectory
from snowlight.schemas.predictions import Forecast, PredictionsFile, TrialReason

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

RECORD_NAME: Final = "trial-pass.json"
RECORD_SCHEMA: Final = 1
RECORD_COLUMNS: Final = ("k", "a", "c", "snow", "ice")
"""A record row: the district's index in the file's directory edition, A and C in whole percent,
the snow in hundredths of an inch and the ice in thousandths (the C files' own rounding)."""
EVENING: Final = time(3, 0)
MORNING: Final = time(11, 0)
CLASSES: Final = ("advisory", "warning", "cold")
WARNING_CLASS: Final = 1


def _say(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


def _warn(text: str) -> None:
    sys.stderr.write(f"::warning::{text}\n")
    sys.stderr.flush()


# --- which day, which issue -----------------------------------------------------------------------


def open_day(days: Sequence[date], made: datetime, lead: timedelta) -> tuple[date, int] | None:
    """``D*`` and its phase: the newest school day of the pass's days whose C phase is open
    (:func:`snowlight.predict.trial.phase` with the file's own time), one day a pass."""
    for day in sorted(days, reverse=True):
        if not is_school_day(day):
            continue
        morning = trial.phase(made, day, lead)
        if morning is not None:
            return day, morning
    return None


def issue_of(made: datetime, lead: timedelta) -> tuple[date, str] | None:
    """The issue a file made at ``made`` can be paired with: ``made`` in ``[03:00 - lead,
    03:00]`` (the evening issue) or ``[11:00 - lead, 11:00]`` UTC (the morning issue) of its
    own UTC day, else ``None`` (no beside record: the pairs job cannot pair the file)."""
    at = made.astimezone(UTC)
    for at_time, name in ((EVENING, "evening"), (MORNING, "morning")):
        moment = datetime.combine(at.date(), at_time, tzinfo=UTC)
        if moment - lead <= at <= moment:
            return at.date(), name
    return None


def school_days_between(start: date, end: date) -> int:
    """School days strictly after ``start`` and strictly before ``end``."""
    count, day = 0, start + timedelta(days=1)
    while day < end:
        count += is_school_day(day)
        day += timedelta(days=1)
    return count


def last_school_days(day: date, count: int) -> date:
    """The oldest of the ``count`` newest school days at or before ``day``."""
    found, at = 0, day
    while True:
        if is_school_day(at):
            found += 1
            if found >= count:
                return at
        at -= timedelta(days=1)


def parity_gate(
    parity: Sequence[Mapping[str, Any]], day: date, serving: trial.ServingSettings
) -> str | None:
    """Why the parity gate is shut, or ``None`` (DECISIONS2 1): the compared verdicts of the
    newest ``parity_window`` compared issues within the last ``parity_days`` school days of
    ``day`` number at least ``parity_min`` with at most ``parity_faults`` faults."""
    since = last_school_days(day, serving.parity_days)
    compared = sorted(
        (
            entry
            for entry in parity
            if entry.get("verdict") in {"compared", "fault"}
            and since <= date.fromisoformat(str(entry.get("day"))) <= day
        ),
        key=lambda entry: (str(entry.get("day")), str(entry.get("issue")) == "morning"),
        reverse=True,
    )[: serving.parity_window]
    faults = sum(1 for entry in compared if entry.get("verdict") == "fault")
    if faults > serving.parity_faults:
        newest = next(entry for entry in compared if entry.get("verdict") == "fault")
        return (
            f"parity: {faults} fault{'s' * (faults != 1)} in the newest {len(compared)} "
            f"issues ({newest.get('day')} {newest.get('issue')})"
        )
    if len(compared) < serving.parity_min:
        return f"parity: only {len(compared)} compared issues"
    return None


# --- the plan -----------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Plan:
    """C on one pass (:class:`snowlight.predict.serve.TrialPlan`): the day, the phase, the fit,
    each district's snow, ice and state, and whether C is served (else why A is)."""

    day: date
    morning: int
    served: bool
    why: str
    """Why A is served ("" when C is)."""
    model: trial.Model
    model_id: str
    beta: Floats
    keys: Mapping[str, float]
    winter: str
    fit: trial.Fit | None
    floor: float
    ceiling: float
    read: BlendRead
    states: tuple[str | None, ...]
    failed: Callable[[Exception], None] = field(default=lambda _error: None, compare=False)
    """Called when the dry computation inside the file's making raised (the run's latch)."""

    @property
    def regime(self) -> str:
        """What a previous chance is never made across: the fit and the phase."""
        return f"{'base' if self.fit is None else self.fit.sha256}/{self.morning}"

    def ok(self, index: int) -> bool:
        """A state with a climate region, snow on the grid and an eligible school (as the
        job's ``c_file`` keeps)."""
        return (
            0 <= index < len(self.states)
            and self.states[index] is not None
            and bool(np.isfinite(self.read.snow_d[index]))
            and int(self.read.schools_d[index]) > 0
        )

    def active(self, item: Forecast) -> float | None:
        """The day's warning input where C applies (:func:`trial.active_of`), else ``None``."""
        base = item.why.base
        weather = getattr(base, "weather", None)
        alert = getattr(base, "alert", None)
        return trial.active_of(
            item.state,
            base.kind,
            getattr(base, "of", None),
            None if weather is None else str(weather),
            None if alert is None else str(alert),
            [str(reason.kind) for reason in item.why.reasons],
        )

    def chances(self, index: Ints, a: Ints, warning: Floats) -> Ints:
        """C in whole percent for every given district (one vector call, the job's)."""
        rows = np.asarray(index, dtype=np.int64)
        keys = np.array(
            [self.keys.get(f"{self.states[k]}|{self.winter}", 0.0) for k in rows.tolist()],
            dtype=np.float64,
        )
        return trial.c_whole(
            self.model,
            np.asarray(a, dtype=np.int64) / 100,
            self.read.snow_d[rows],
            self.read.ice_d[rows],
            np.asarray(warning, dtype=np.float64),
            np.full(len(rows), float(self.morning)),
            keys,
            self.beta,
            self.floor,
            self.ceiling,
        )

    def line(self, index: int, points: int, delay_before: float | None) -> TrialReason:
        """The district's trial step."""
        state = self.states[index] or ""
        days = 0 if self.fit is None else int(self.fit.state_days.get(state, 0))
        return TrialReason(
            kind="trial", points=points, state=state, days=days, delay_before=delay_before
        )

    def dry(self, why: str) -> "Plan":
        """The same plan, not served (``why``)."""
        return replace(self, served=False, why=why)


def plan_of(  # noqa: PLR0913, PLR0917 - the day, the model, the fits, the read and the decision
    day: date,
    morning: int,
    setup: "Setup",
    fits: Sequence[trial.Fit],
    made: datetime,
    read: BlendRead,
    directory: PassDirectory,
    served: bool,
    why: str,
) -> Plan:
    """The plan for ``day``: the fit the job would use for a file made at ``made`` (the base
    where none is), each district's state from its LEAID."""
    settings = setup.settings.model
    winter = trial.winter_of(day)
    fit = trial.fit_for(
        fits, made, timedelta(minutes=settings.fit_commit_minutes), winter, setup.model_id
    )
    return Plan(
        day=day,
        morning=morning,
        served=served,
        why=why,
        model=setup.model,
        model_id=setup.model_id,
        beta=setup.model.beta if fit is None else np.array(fit.beta, dtype=np.float64),
        keys={} if fit is None else dict(fit.keys),
        winter=winter,
        fit=fit,
        floor=settings.floor,
        ceiling=settings.ceiling,
        read=read,
        states=tuple(trial.state_of(leaid) for leaid in directory.district_ids),
    )


# --- plausibility (DECISIONS 11, DESIGN2 3.5) ---------------------------------------------------


class AdjustCheckLike(Protocol):
    """What the serving model's own check (:class:`snowlight.predict.serve.AdjustCheck`) keeps."""

    @property
    def mean(self) -> Floats | None: ...

    @property
    def level(self) -> Floats | None: ...

    @property
    def days(self) -> Floats | None: ...


def plausible(
    plan: Plan,
    check: AdjustCheckLike | None,
    judge: Callable[[Floats, Floats, Floats], Sequence[str]],
) -> str | None:
    """Why C fails the national plausibility clauses for its fit, or ``None``: each district's
    C at each class's adjusted mean (A's level where not adjusted), snow and ice at the model's
    centring, the warning flag on the warning class only, the two phases' mean morning, the
    state's key and the fit's globals; A where C does not apply. ``judge(c_means, a_means,
    days)`` is the serving model's own clauses (``serve._adjust_check``): a clause fails only
    where C breaks it and comes to more than A's means do (the centred approximation of C's
    winter mean, DECISIONS2 8)."""
    if check is None or check.mean is None or check.level is None or check.days is None:
        return "C's plausibility cannot be judged (no adjusted means)"
    a_mean = np.where(np.isfinite(check.mean), check.mean, np.nan_to_num(check.level))
    rows = [k for k in range(min(len(plan.states), a_mean.shape[0])) if plan.ok(k)]
    c_mean = a_mean.copy()
    if rows:
        snow = float(np.expm1(plan.model.m_s))
        ice = float(np.expm1(plan.model.m_i) / 10)
        index = np.array(rows, dtype=np.int64)
        keys = np.array(
            [plan.keys.get(f"{plan.states[k]}|{plan.winter}", 0.0) for k in rows], dtype=np.float64
        )
        for j in range(min(len(CLASSES), a_mean.shape[1])):
            a = np.clip(a_mean[index, j], 0.0, 1.0)
            c_mean[index, j] = trial.chance(
                plan.model,
                a,
                np.full(len(rows), snow),
                np.full(len(rows), ice),
                np.full(len(rows), 1.0 if j == WARNING_CLASS else 0.0),
                np.full(len(rows), 0.5),
                keys,
                plan.beta,
            )
    failing = judge(c_mean, a_mean, check.days)
    if failing:
        return f"C fails plausibility ({', '.join(failing)})"
    return None


# --- the run --------------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Setup:
    """What the trial loaded at the run's start."""

    settings: trial.Settings
    model: trial.Model
    model_id: str
    rule_sha: str


class Reader(Protocol):
    """The pass's trial reads (:class:`snowlight.predict.trial_read.TrialRead`; the storm drill
    scripts its own)."""

    def running(self) -> bool: ...

    def start(
        self, directory: PassDirectory | None, day: date | None, top: datetime | None, now: datetime
    ) -> bool: ...

    def left(self) -> float: ...

    def collect_files(self, timeout: float) -> Files | str: ...

    def collect_blend(self, timeout: float) -> BlendRead | str: ...

    def held_read(self, day: date, content: str, top: datetime) -> BlendRead | None: ...


@dataclass(slots=True)
class Pending:
    """This pass's started read."""

    day: date
    morning: int
    top: datetime
    directory: PassDirectory
    t0: float


@dataclass(slots=True)
class TrialRun:
    """The trial for one ``predict run``: what loaded, the reader, the held copies, the latch
    and the last file's regime. ``None`` on the pass: no trial code runs at all."""

    setup: Setup | None
    loaded: str
    """Why the trial did not load ("" when it did)."""
    reader: Reader | None
    clock: Callable[[], float]
    latched: str | None = None
    held_switch: trial.SwitchState | None = None
    held_fits: tuple[trial.Fit, ...] | None = None
    last: Any = None
    """The last file's regime (:class:`snowlight.predict.serve.TrialLast`) this process made."""
    pending: Pending | None = None
    health: dict[str, Any] = field(default_factory=dict)
    said: set[str] = field(default_factory=set)
    plausibility: dict[tuple[str, str, int], str | None] = field(default_factory=dict)
    sizes: tuple[int, int] | None = None
    """The raw and gzip size of the last file this process published."""
    dry_built: set[tuple[date, int]] = field(default_factory=set)
    """The (day, phase) a dry build has run for (once a phase a day)."""
    directory: PassDirectory | None = None
    """The directory handed to the worker, kept per content (rebuilt when it changes)."""

    def guarded[T](self, step: str, call: Callable[[], T], fallback: T) -> T:
        """``call()``, or on any exception ``fallback``: the trial latched off for the run, the
        step and the exception's type said once (S3). Nothing in the trial reaches A."""
        try:
            return call()
        except Exception as error:  # the trial never touches A
            self.fault(f"{step}: {type(error).__name__}")
            return fallback

    def fault(self, said: str) -> None:
        """A trial step failed (``said``: the step and the exception's type), or one of A's own
        readers of the trial's step fell back (:mod:`snowlight.predict.trial_guard`): the trial
        latched off for the run, said once."""
        if self.latched is None:
            self.latched = said
        if said not in self.said:
            self.said.add(said)
            _warn(f"predict: trial: {said}; A serves, the trial is off for the run")

    def close(self) -> None:
        """Stop the reader's worker without waiting (every read ends by its deadline), at the
        end of the run. Never raises."""
        close = getattr(self.reader, "close", None)
        if close is None:
            return
        try:
            close()
        except Exception as error:  # the run is over: one warning
            _warn(f"predict: trial: the reader's close: {type(error).__name__}")

    def t0(self) -> float | None:
        """When this pass's reads started (monotonic), or ``None``."""
        return None if self.pending is None else self.pending.t0

    @property
    def serving(self) -> trial.ServingSettings | None:
        return None if self.setup is None else self.setup.settings.serving

    # --- the start (after the directory, S1) ------------------------------------------------

    def start(
        self,
        directory: PassDirectory | None,
        days: Sequence[date],
        now: datetime,
        alerts: int,
    ) -> None:
        """Start this pass's reads (T0): the files always while the trial is loaded and on (or
        the dry run is), the blend window when a C phase is open and the feed holds a winter
        alert."""
        self.pending = None
        setup, reader = self.setup, self.reader
        if setup is None or reader is None:
            return
        serving = setup.settings.serving
        if not serving.dry_run and setup.settings.serve != "auto":
            return
        made = now.astimezone(UTC).replace(microsecond=0)
        found = open_day(days, made, timedelta(minutes=setup.settings.model.lead_minutes))
        wanted = found is not None and alerts > 0 and directory is not None
        top = blendwin.floor_hour(made - blendwin.POSTED_AFTER)
        if not reader.start(
            directory if wanted else None,
            found[0] if wanted and found is not None else None,
            top if wanted else None,
            made,
        ):
            self.health = {"at": made.isoformat(), "why": "the last trial read is still running"}
            return
        if wanted and found is not None and directory is not None:
            self.pending = Pending(found[0], found[1], top, directory, self.clock())

    # --- the plan (S2: waits only when the held copy says C) ---------------------------------

    def _could_serve(  # noqa: PLR0911 - each condition its own reason
        self, switch: trial.SwitchState | None, day: date
    ) -> str | None:
        """Why ``switch`` (this pass's or the held copy) does not let C serve on ``day``
        (conditions 6 to 8), or ``None``."""
        setup = self.setup
        if setup is None:
            return "the trial did not load"
        if switch is None:
            return "switch.json none"
        if switch.served != "C":
            return "switch.json says A"
        if switch.rule not in {trial.TRIAL_RULE_SHA256} or switch.rule != setup.rule_sha:
            return "switch.json of another rule"
        if switch.model != setup.model_id:
            return "switch.json of another model"
        if switch.winter != trial.winter_of(day):
            return "switch.json of another winter"
        if switch.through is None:
            return "switch.json checked through no day"
        gap = school_days_between(switch.through, day)
        if gap > setup.settings.serving.stale_days:
            return (
                f"checked through {switch.through.isoformat()}, over "
                f"{setup.settings.serving.stale_days} school days"
            )
        return parity_gate(switch.parity, day, setup.settings.serving)

    def _fit_says(
        self, fits: Sequence[trial.Fit] | None, made: datetime, day: date
    ) -> tuple[trial.Fit | None, str | None]:
        setup = self.setup
        if setup is None:
            return None, "the trial did not load"
        if fits is None:
            return None, "fits.json unreadable"
        fit = trial.fit_for(
            fits,
            made,
            timedelta(minutes=setup.settings.model.fit_commit_minutes),
            trial.winter_of(day),
            setup.model_id,
        )
        if fit is None:
            return None, "no in-season fit"
        if not fit.state_days:
            return fit, "the fit has no state days"
        return fit, None

    def plan(  # noqa: PLR0912, PLR0915 - each serving condition in order, each its own return
        self,
        model: Any,
        now: datetime,
        publishing: bool,
        judge: Callable[[Floats, Floats, Floats], Sequence[str]],
    ) -> Plan | None:
        """This pass's plan: served when every condition holds, else dry (when the dry run is
        on) with the first reason that failed, else ``None``. ``model`` is the serving model
        (its plausibility arrays); ``judge`` its clauses."""
        setup, reader, pending = self.setup, self.reader, self.pending
        made = now.astimezone(UTC).replace(microsecond=0)
        if setup is None or reader is None or pending is None:
            return None
        serving = setup.settings.serving
        day = pending.day
        first = self._first_reason(publishing)
        held = self.held_switch
        fits_ok = self._fit_says(self.held_fits, made, day)[1] is None
        wait = first is None and self._could_serve(held, day) is None and fits_ok
        files = reader.collect_files(reader.left() if wait else 0.0)
        fresh: Files | None = files if isinstance(files, Files) else None
        if fresh is not None:
            if fresh.switch_fresh:
                self.held_switch = fresh.switch
            if fresh.fits_fresh and fresh.fits is not None:
                self.held_fits = fresh.fits
        says_c = (
            fresh is not None
            and fresh.switch_fresh
            and fresh.kill != "off"  # the kill switch at the branch head: no blend wait either
            and self._could_serve(fresh.switch, day) is None
        )
        waited = max(reader.left(), 0.0) if wait and says_c else 0.0
        blend = reader.collect_blend(waited)
        read: BlendRead | None = blend if isinstance(blend, BlendRead) else None
        blend_why = "" if read is not None else blend if isinstance(blend, str) else ""
        if read is None:
            read = reader.held_read(day, pending.directory.content, pending.top)
        if read is not None and read.content != pending.directory.content:
            read = None
            blend_why = "the directory changed since the read"
        fits_now = fresh.fits if fresh is not None and fresh.fits_fresh else self.held_fits
        why = first
        if why is None and fresh is not None and fresh.kill == "off":
            why = "kill switch off"
        if why is None:
            if fresh is None:
                why = f"switch.json unreadable ({files})"
            elif not fresh.switch_fresh:
                why = f"switch.json unreadable ({fresh.switch_why})"
            else:
                why = self._could_serve(fresh.switch, day)
        fit = None
        if why is None:
            if fresh is None or not fresh.fits_fresh:
                why = "fits.json unreadable"
            else:
                fit, why = self._fit_says(fresh.fits, made, day)
        if why is None and read is None:
            why = (
                (
                    f"the blend read was not ready in {waited:.0f} s"
                    if waited > 0
                    else "the blend read was not ready (the pass did not wait for it)"
                )
                if blend_why == "not ready"
                else f"no blend ({blend_why})"
            )
        if read is None:
            self._note(made, day, pending, None, why or "", fit)
            return None
        if why is not None and not serving.dry_run:
            self._note(made, day, pending, read, why, fit)
            return None
        built = plan_of(
            day,
            pending.morning,
            setup,
            (fresh.fits or ()) if why is None and fresh is not None else (fits_now or ()),
            made,
            read,
            pending.directory,
            served=why is None,
            why=why or "",
        )
        built = replace(built, failed=self.latch)
        if built.served:
            failed = self._plausible(built, model, judge)
            if failed is not None and not serving.dry_run:
                self._note(made, day, pending, read, failed, fit)
                return None
            if failed is not None:
                built = built.dry(failed)
        self._note(made, day, pending, read, built.why, built.fit)
        return built

    def latch(self, error: Exception, step: str = "the dry C") -> None:
        """Latch the trial off for the run after ``step`` raised (said once)."""
        self.guarded(step, lambda: _raise(error), None)

    def _first_reason(self, publishing: bool) -> str | None:
        """Conditions 1 to 4: loaded, the run's kill switch, publishing, the latch."""
        if self.setup is None:
            return f"the trial did not load ({self.loaded})"
        if self.setup.settings.serve != "auto":
            return "kill switch off"
        if not publishing:
            return "publishing is not on"
        if self.latched is not None:
            return "a trial step failed this run"
        return None

    def _plausible(
        self, plan: Plan, model: Any, judge: Callable[[Floats, Floats, Floats], Sequence[str]]
    ) -> str | None:
        check = getattr(model, "adjust_check", None)
        key = (plan.regime, plan.read.content, id(check))
        if key not in self.plausibility:
            self.plausibility[key] = plausible(plan, check, judge)
        return self.plausibility[key]

    def _note(  # noqa: PLR0913, PLR0917 - what the pass's health says of the trial
        self,
        made: datetime,
        day: date,
        pending: Pending,
        read: BlendRead | None,
        why: str,
        fit: trial.Fit | None,
    ) -> None:
        self.health = {
            "at": made.isoformat(),
            "day": day.isoformat(),
            "morning": pending.morning,
            "served": "C" if not why else "A",
            "why": why,
            "fit": None if fit is None else fit.sha256[:12],
            "cycle": None if read is None else read.cycle.isoformat(),
            "stepped": None if read is None else read.stepped,
            "ready_s": None if read is None else round(read.ended - pending.t0, 1),
        }

    # --- the projection and the record ------------------------------------------------------

    def projected(self, cells: int, budget_raw: int, budget_gzip: int) -> str | None:
        """Why the C file would be over the size budget, before it is built, or ``None``: the
        last file's sizes plus the bytes each served cell adds must leave the margins."""
        serving = self.serving
        if serving is None or self.sizes is None:
            return None
        raw, packed = self.sizes
        if raw + serving.row_bytes * cells > budget_raw - serving.trial_margin_raw:
            return "the C file is over the size budget (projected)"
        if packed + serving.row_gzip_bytes * cells > budget_gzip - serving.trial_margin_gzip:
            return "the C file is over the size budget (projected, gzip)"
        return None

    def record(
        self,
        made: PredictionsFile,
        plan: Plan,
        out: Sequence[tuple[int, int, int]],
        content: str,
    ) -> bytes | None:
        """The beside record (``predictions/trial-pass.json``) for a file the pairs job can
        pair (:func:`issue_of`) whose ``D*`` is the issue's own day (T-N3), else ``None``: what
        the pass computed for each active district (k, a, c, snow, ice) and why it served what
        it did, so the job can recompute C from the record's own inputs (T-B1)."""
        setup = self.setup
        if setup is None:
            return None
        issue = issue_of(made.generated_at, timedelta(minutes=setup.settings.model.lead_minutes))
        if issue is None or issue[0] != plan.day:
            return None
        rows = [
            [
                int(k),
                int(a),
                int(c),
                round(float(plan.read.snow_d[k]) * 100),
                round(float(plan.read.ice_d[k]) * 1000),
            ]
            for k, a, c in sorted(out)
        ]
        body = {
            "schema_version": RECORD_SCHEMA,
            "generated_at": _zulu(made.generated_at),
            "day": plan.day.isoformat(),
            "issue": issue[1],
            "morning": plan.morning,
            "served": "C" if plan.served else "A",
            "why": plan.why,
            "model": plan.model_id,
            "fit": None
            if plan.fit is None
            else {
                "through": plan.fit.through.isoformat(),
                "made_at": _zulu(plan.fit.made_at),
                "sha256": plan.fit.sha256,
            },
            "cycle": _zulu(plan.read.cycle),
            "stepped": plan.read.stepped,
            "read": {"ready": True, "ms": plan.read.ms, "bytes": plan.read.bytes},
            "directory": {**made.directory.model_dump(mode="json"), "content": content},
            "columns": list(RECORD_COLUMNS),
            "districts": rows,
        }
        return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()

    def line(self, plan: Plan | None, out: Sequence[tuple[int, int, int]], built_s: float) -> str:
        """The pass's one trial line."""
        health = self.health
        if plan is None:
            return f"predict: trial: no C this pass ({health.get('why') or 'no open phase'})"
        moved = sum(1 for _k, a, c in out if a != c)
        fit = "base" if plan.fit is None else f"{plan.fit.through} ({plan.fit.sha256[:12]})"
        state = "C served" if plan.served else f"would serve A ({plan.why})"
        if plan.served:
            state = f"served C on {moved:,}"
        return (
            f"predict: trial ({'served' if plan.served else 'dry'}): {plan.day} "
            f"{'morning' if plan.morning else 'evening'}: C on {len(out):,} active districts, "
            f"{moved:,} {'moved' if plan.served else 'would move'}; fit {fit}, cycle "
            f"{plan.read.cycle:%Y-%m-%dT%HZ} (stepped {plan.read.stepped}), read "
            f"{plan.read.ms / 1000:.1f} s, ready at +{health.get('ready_s')} s, built at "
            f"+{built_s:.1f} s; {state}"
        )


def _raise(error: Exception) -> None:
    raise error


def _zulu(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def record_key(key: str) -> str:
    """The beside record's key: next to the published file."""
    return key.rsplit("/", 1)[0] + "/" + RECORD_NAME if "/" in key else RECORD_NAME


def load(
    reader: Callable[[trial.Settings, str, str], Reader | None],
    clock: Callable[[], float],
) -> TrialRun:
    """The run's trial: the settings and the pinned model, read once at the start (two local
    reads); a failure turns the trial off for the run with one warning."""
    try:
        settings = trial.load_settings()
        model = trial.load_model(settings.model.sha256)
        setup = Setup(settings, model, trial.model_sha256(settings), trial.rule_sha256(settings))
    except Exception as error:  # the trial never touches the run
        why = f"{type(error).__name__}: {str(error)[:120]}"
        _warn(f"predict: trial: did not load ({why}): A serves, no dry run")
        return TrialRun(setup=None, loaded=why, reader=None, clock=clock)
    try:
        found = reader(settings, setup.rule_sha, setup.model_id)
    except Exception as error:  # the trial never touches the run
        why = f"the reader: {type(error).__name__}"
        _warn(f"predict: trial: did not load ({why}): A serves, no dry run")
        return TrialRun(setup=None, loaded=why, reader=None, clock=clock)
    return TrialRun(setup=setup, loaded="", reader=found, clock=clock)


@dataclass(slots=True)
class ScriptedRead:
    """A trial reader with no network (the storm drill's, and the tests'): ``files`` gives this
    pass's files, ``blend`` the window read for (directory, day, top cycle). Every collect is
    noted with the timeout it was given, so a test can see the pass never waits while the copy
    it holds says A (S2). ``clock``, where given, stamps when each read was collected (the run's
    own clock, so its "ready at" line reads from the pass's start)."""

    files: Callable[[], Files | str]
    blend: Callable[[PassDirectory, date, datetime], BlendRead | str]
    asked: list[tuple[str, float]] = field(default_factory=list)
    hold: float = 15.0
    started: tuple[PassDirectory | None, date | None, datetime | None] | None = None
    clock: Callable[[], float] | None = None

    def running(self) -> bool:
        return False

    def start(
        self, directory: PassDirectory | None, day: date | None, top: datetime | None, now: datetime
    ) -> bool:
        del now
        self.started = (directory, day, top)
        return True

    def left(self) -> float:
        return self.hold

    def collect_files(self, timeout: float) -> Files | str:
        self.asked.append(("files", timeout))
        return self.files()

    def collect_blend(self, timeout: float) -> BlendRead | str:
        self.asked.append(("blend", timeout))
        started = self.started
        if started is None or started[0] is None or started[1] is None or started[2] is None:
            return "no blend read was started"
        found = self.blend(started[0], started[1], started[2])
        if self.clock is None or isinstance(found, str):
            return found
        return replace(found, ended=self.clock())

    def held_read(self, day: date, content: str, top: datetime) -> BlendRead | None:
        del day, content, top
        return None


def files_of(
    switch: trial.SwitchState | None, fits: Sequence[trial.Fit], *, kill: str | None = None
) -> Files:
    """This pass's files as a scripted reader gives them (answered this pass)."""
    return Files(
        switch=switch,
        switch_fresh=True,
        switch_why="" if switch is not None else "none",
        switch_at=0.0,
        fits=tuple(fits),
        fits_fresh=True,
        fits_why="",
        fits_at=0.0,
        kill=kill,
        ended=0.0,
    )


def read_of(  # noqa: PLR0913, PLR0917 - the day, the cycle, the directory and its values
    day: date,
    top: datetime,
    directory: PassDirectory,
    snow_z: Floats,
    ice_z: Floats,
    t_z: Floats,
    school_zip: Ints,
    *,
    stepped: int = 0,
) -> BlendRead:
    """A window read from values at points (``school_zip``: each school's point), each
    district's amounts by :func:`snowlight.predict.trial.amounts`, as the reader makes them."""
    snow_d, ice_d, schools_d = trial.amounts(
        range(len(directory.district_ids)),
        directory.district,
        directory.eligible,
        np.asarray(school_zip, dtype=np.int64),
        np.isfinite(np.asarray(t_z, dtype=np.float64)),
        np.asarray(snow_z, dtype=np.float64),
        np.asarray(ice_z, dtype=np.float64),
    )
    return BlendRead(
        day=day,
        top=top,
        cycle=top - timedelta(hours=stepped),
        stepped=stepped,
        content=directory.content,
        snow_d=snow_d,
        ice_d=ice_d,
        schools_d=schools_d,
        ms=0,
        bytes=0,
        ended=0.0,
    )

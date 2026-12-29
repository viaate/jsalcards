"""C on the predict pass (stage 2, docs/predict.md "The trial on the passes"): which day, whether
C is served or only recorded (the dry run), the plan the file is made with, where C serves (the
held set, stage 3), the size projection, the beside record, and the guard every main-thread step
runs under.

**One computation for the dry run and for serving.** The plan (:class:`Plan`) holds what C needs
for the one school day whose C phase is open (``D*``): the fit the job would use for the file
(:func:`snowlight.predict.trial.fit_for` with the file's own ``generated_at``), the phase, and
each district's snow, ice and state from this pass's read of the blend. The file is made as A,
then C is computed for every active district of ``D*`` in one vector call
(:func:`snowlight.predict.trial.c_whole`, the job's own call), so the pass and the job agree to
the bit (T-N1). Dry, C is only noted; served, a district whose C is not A gets the trial's step.

**The A that C reads** (docs/predict.md, "The A that C reads"): C was fitted on A at the class
levels before Dec 22, 2026, so it still reads that A
(:class:`snowlight.predict.serve.TrialReads`, made beside the file by its own steps), never the
published one; it is compared with, and where it serves takes the place of, A as published. The
beside record carries it (``reads``) for every file the pairs job may pair, a plan or none, so
the job reads the same A, and the private state keeps what a failed forecast read needs of it
(:func:`kept_state`). Where it cannot be made there is no C, and the trial is off for the run.

**Serving A is the default, and any doubt serves A** (:meth:`TrialRun.plan`, DESIGN2 3.1): C is
served only when the trial loaded, the kill switch is ``auto`` (at the run's start and at the
branch head this pass), publishing is on, no trial step failed this run, this pass's
``switch.json`` says C for this rule, model and winter (a held copy only ever gives A), it is
checked through a recent school day, the parity gate holds, an in-season fit with its
``state_days`` is in this pass's ``fits.json``, the blend read is of this pass's directory and
was ready (or a held read of ``D*`` at most ``hold_cycles`` hours older is), the serving model is
of that directory, the held set leaves some district serving, and the C file fits the budget at
A's own first step.

**Where C serves** (stage 3, :func:`held_of`, DECISIONS3): even then, only in a state with the
evidence (``min_state_days`` alert days and an effective count of ``min_state_neff`` labeled
district-days in the fit), a key no higher than ``max_state_key``, and C passing the serving
model's own clauses on that state's own districts; inside such a state, never in a district of
unknown exposure or one C would take over ``district_max``; and only while the mix actually
served passes the national clauses. Every other district is held: it carries no trial step, and
its day is A's to the byte. C is still computed and recorded for every active district.

**Nothing here can darken a pass** (S3): every step runs under :meth:`TrialRun.guarded`, which
on any exception latches the trial off for the run, says the step and the exception's type once,
and returns the no-trial value, so A is published and frozen as if there were no trial.
"""

import json
import math
import sys
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Final, Protocol

import numpy as np
import numpy.typing as npt

from snowlight.predict import blendwin, trial
from snowlight.predict.anchor import implied_summary
from snowlight.predict.calendar import is_school_day
from snowlight.predict.reasons import Moved
from snowlight.predict.serve import Kept, TrialReads
from snowlight.predict.trial_read import BlendRead, Files, PassDirectory
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.predictions import (
    Forecast,
    PredictionsFile,
    SnowTotalReason,
    TrialReason,
)

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]

RECORD_NAME: Final = "trial-pass.json"
RECORD_SCHEMA: Final = 3
"""2 (stage 3): the record also carries the gate's settings, the held rows and each state's
verdict. 3 (Dec 22, 2026): and ``reads``, the A that C reads for every active district of its
day (``a`` stays A as published); a file the pass made no C of its own for carries the reads
alone (``read.ready`` false). The job reads 1, 2 and 3."""
RECORD_COLUMNS: Final = ("k", "a", "c", "snow", "ice")
"""A record row: the district's index in the file's directory edition, A and C in whole percent,
the snow in hundredths of an inch and the ice in thousandths (the C files' own rounding)."""
EVENING: Final = time(3, 0)
MORNING: Final = time(11, 0)
CLASSES: Final = ("advisory", "warning", "cold")
WARNING_CLASS: Final = 1
SERVES: Final = "serves"
"""A state's verdict where C serves there (else the verdict says why the state is held)."""
STATE_CLAUSES: Final = ("advisory_mean", "advisory_p99", "advisory_warning_mean")
"""The clauses a state is judged on (``district_max`` is held per district, never a state's)."""
NOT_JUDGED: Final = "C's plausibility cannot be judged (no adjusted means)"
A_FAILS: Final = "A's own plausibility check fails: C is not judged"
A_NOT_ADJUSTED: Final = "A does not serve its adjusted means this pass: C is not judged"
OTHER_DIRECTORY: Final = "the serving model is of another directory content"
OTHER_ARRAYS: Final = "the serving model's arrays are not of this directory"
NO_FIT: Final = "no in-season fit"
HELD_FAILED: Final = "the held set failed"
NOT_JUDGED_HERE: Final = "not judged this pass: every district kept at A"
"""A record's state verdict where the plan has no held set (it failed, or another directory)."""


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


def reads_day(made: datetime, days: Sequence[date], lead: timedelta) -> date | None:
    """The school day whose issue the pairs job may pair a file made at ``made`` with while
    C's phase is open (:func:`snowlight.predict.trial.phase`): ``made``'s own UTC day, from
    ``lead`` before its evening issue to its morning issue. A pass that found nothing newer leaves
    that file up, so the job may pair it well after it was made (its own phase holds)."""
    at = made.astimezone(UTC)
    start, end = (datetime.combine(at.date(), moment, tzinfo=UTC) for moment in (EVENING, MORNING))
    if at.date() in days and is_school_day(at.date()) and start - lead <= at <= end:
        return at.date()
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


def active_input(item: Forecast) -> float | None:
    """A file's day's warning input where C applies (:func:`trial.active_of`), else ``None``."""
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
    held: frozenset[int] | None = None
    """Stage 3: the districts that can take C but are held at A (:func:`held_of`); ``None``
    (every plan before its held set is computed, or where it failed) holds every district."""
    verdicts: Mapping[str, str] = field(default_factory=dict)
    """Each state with a district that can take C: :data:`SERVES`, or why it is held."""
    inside: frozenset[int] = frozenset()
    """The held districts of a state that serves (over ``district_max``, or exposure unknown)."""
    least: tuple[int, float, float] | None = None
    """The gate's settings the held set was computed with: ``min_state_days``,
    ``min_state_neff`` and ``max_state_key`` (``None``: no held set)."""

    @property
    def regime(self) -> str:
        """What a previous chance is never made across: the fit and the phase."""
        return f"{'base' if self.fit is None else self.fit.sha256}/{self.morning}"

    def held_at(self, index: int) -> bool:
        """Whether the district is held at A (stage 3): every district while no held set is
        known (any doubt means A)."""
        return True if self.held is None else index in self.held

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
        """The day's warning input where C applies (:func:`active_input`), else ``None``."""
        return active_input(item)

    def chances(self, index: Ints, a: Ints, warning: Floats) -> Ints:
        """C in whole percent for every given district (one vector call, the job's), from ``a``,
        the A it reads."""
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


# --- where C serves (stage 3, docs/predict.md "Where C serves") ---------------------------------


class AdjustCheckLike(Protocol):
    """What the serving model's own check (:class:`snowlight.predict.serve.AdjustCheck`) keeps."""

    @property
    def failing(self) -> tuple[str, ...]: ...

    @property
    def mean(self) -> Floats | None: ...

    @property
    def level(self) -> Floats | None: ...

    @property
    def days(self) -> Floats | None: ...


@dataclass(frozen=True, slots=True)
class Bars:
    """The plausibility clauses' bars (the serving anchor's ``plausibility``)."""

    advisory_mean: float
    advisory_p99: float
    advisory_warning_mean: float
    district_max: float

    def of(self, clause: str) -> float:
        """One clause's bar."""
        return {
            "advisory_mean": self.advisory_mean,
            "advisory_p99": self.advisory_p99,
            "advisory_warning_mean": self.advisory_warning_mean,
            "district_max": self.district_max,
        }[clause]


@dataclass(frozen=True, slots=True)
class Judge:
    """The serving model's own plausibility clauses as C is judged on them (cli:
    ``serve._adjust_check`` on its anchor, unchanged): ``failing(c_means, a_means, days)``
    gives the clauses that fail over the districts whose days are known, each only where C
    breaks its bar and comes to more than A's means do. ``adjusting``: A serves the adjusted
    means this pass (the forecast adjustment on, the reasons' terms off), the means C is
    judged against."""

    failing: Callable[[Floats, Floats, Floats], Sequence[str]]
    bars: Bars | None
    adjusting: bool


@dataclass(frozen=True, slots=True)
class Held:
    """The held set of one (fit, model, directory, check): the districts that can take C but
    are held at A, and each state's verdict."""

    districts: frozenset[int]
    """Every district that can take C and is held at A (every reason)."""
    states: Mapping[str, str]
    """Each state with a district that can take C: :data:`SERVES`, or why it is held."""
    why: str | None
    """Why no district serves (``None``: some district does)."""
    backstop: tuple[str, ...] = ()
    """The national clauses failing on the served mix (empty: it passes)."""
    inside: frozenset[int] = frozenset()
    """The held districts of a state that serves (over ``district_max``, or exposure unknown)."""


def alert_day(item: Forecast) -> bool:
    """Whether a file's day counts an alert class (:func:`trial.alert_base`): a storm class's
    level, or a state's own record of the class's days in its place."""
    base = item.why.base
    return trial.alert_base(base.kind, getattr(base, "weather", None), getattr(base, "alert", None))


def candidates(plan: Plan) -> list[int]:
    """The districts that can take C: a state with a climate region from the LEAID and an
    eligible school (the grid coverage aside, so the held set reads none of the pass's
    snow values)."""
    schools = plan.read.schools_d
    return [
        k
        for k, state in enumerate(plan.states)
        if state is not None and k < len(schools) and int(schools[k]) > 0
    ]


def _everything(plan: Plan, rows: Sequence[int], why: str) -> Held:
    states = sorted({str(plan.states[k]) for k in rows})
    return Held(frozenset(rows), dict.fromkeys(states, why), why)


def _c_means(plan: Plan, a_mean: Floats, rows: Sequence[int]) -> Floats:
    """C's class means per district (the centred approximation of C's winter mean, DECISIONS2
    8): each class's adjusted mean of the A that C reads, snow and ice at the model's centring,
    the warning flag on the warning class only, the two phases' mean morning, the state's key
    and the fit's globals; A where C does not apply."""
    c_mean = a_mean.copy()
    if not rows:
        return c_mean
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
    return c_mean


def _evidence(fit: trial.Fit, state: str, serving: trial.ServingSettings) -> str | None:
    """Why a state's fit is not evidence enough (``None``: it is live, DECISIONS3 3)."""
    days = int(fit.state_days.get(state, 0))
    if days < serving.min_state_days:
        return f"{days} alert day{'s' * (days != 1)} of {serving.min_state_days}"
    neff = fit.state_neff.get(state)
    if neff is None:
        return "no effective count in the fit"
    if not neff >= serving.min_state_neff:
        least = serving.min_state_neff
        return f"an effective count of {_under(neff, least)} of {least:g}"
    return None


def _under(value: float, bar: float) -> str:
    """A value under its ``bar`` to a tenth, rounded down where rounding would read as the bar
    (19.97 of 20 says 19.9, never 20.0)."""
    said = f"{value:.1f}"
    return f"{math.floor(value * 10) / 10:.1f}" if float(said) >= bar else said


def _over(value: float, bound: float) -> str:
    """A key over its ``bound`` to a hundredth, signed, rounded up where rounding would read as
    the bound or under it (+1.0001 over +1.0 says +1.01, never +1.00)."""
    said = f"{value:+.2f}"
    return f"{math.ceil(value * 100) / 100:+.2f}" if float(said) <= bound else said


def _clauses_why(  # noqa: PLR0913, PLR0917 - the clauses, the means, the days and the bars
    failing: Sequence[str],
    c: Floats,
    a: Floats,
    known: Floats,
    mask: npt.NDArray[np.bool_],
    bars: Bars,
) -> str:
    said_c = implied_summary(c, known, mask)
    said_a = implied_summary(a, known, mask)
    return ", ".join(
        f"{clause} {said_c.get(clause, 0.0):.2f} > {bars.of(clause):g} and > A "
        f"{said_a.get(clause, 0.0):.2f}"
        for clause in failing
    )


def _whole(check: AdjustCheckLike | None) -> bool:
    """Whether a check holds the means C can be judged with."""
    return (
        check is not None
        and check.mean is not None
        and check.level is not None
        and check.days is not None
    )


def _means_of(check: AdjustCheckLike) -> Floats:
    """A check's adjusted class means, its class level where a district has none."""
    mean, level = np.asarray(check.mean), np.asarray(check.level)
    return np.where(np.isfinite(mean), mean, np.nan_to_num(level))


def held_of(  # noqa: PLR0911, PLR0912, PLR0913, PLR0915 - each step of the order, in order
    plan: Plan,
    check: AdjustCheckLike | None,
    judge: Judge,
    serving: trial.ServingSettings,
    districts: int,
    *,
    read: AdjustCheckLike | None = None,
) -> Held:
    """Where C serves (DECISIONS3, in this order; each step only adds to the held set, and
    any doubt holds everything):

    1. the arrays are of the model's directory (``districts`` long), else everything is held;
    2. A's own check passes and A serves the means it judged, else C is not judged;
    3. the evidence: a state is live only with ``min_state_days`` alert days and an effective
       count of ``min_state_neff`` labeled district-days in the fit (none in a fit without);
    4. the key bound: a live state whose key is above ``max_state_key`` is held whole;
    5. a district of a live state whose exposure is unknown is held;
    6. each live state is judged on its own C: the three clauses on C over its districts that
       can take C (known days), before any district hold; a state that fails is held whole;
    7. ``district_max`` per district inside a state that passes (as A's own cap);
    8. the national backstop: the clauses on the mix actually served; a failure holds all.

    ``check`` is A's as published, which C is judged against and which serves elsewhere;
    ``read`` that of the A that C reads (:attr:`snowlight.predict.serve.ServeModel.
    earlier_model`'s), which C's own means are made from (``None``: the same A).
    """
    rows = candidates(plan)
    read = check if read is None else read
    if check is None or read is None or not (_whole(check) and _whole(read)) or judge.bars is None:
        return _everything(plan, rows, NOT_JUDGED)
    days = np.asarray(check.days, dtype=np.float64)
    if not (
        len(plan.states) == districts == days.shape[0] == len(plan.read.schools_d)
        and all(
            found is not None and found.shape == days.shape
            for found in (check.mean, check.level, read.mean, read.level)
        )
    ):
        return _everything(plan, rows, OTHER_ARRAYS)
    if check.failing or read.failing:
        return _everything(plan, rows, A_FAILS)
    if not judge.adjusting:
        return _everything(plan, rows, A_NOT_ADJUSTED)
    fit = plan.fit
    if fit is None:
        return _everything(plan, rows, NO_FIT)
    bars = judge.bars
    a_mean = _means_of(check)
    known = np.isfinite(days).all(axis=1)
    by_state: dict[str, list[int]] = {}
    for k in rows:
        by_state.setdefault(str(plan.states[k]), []).append(k)
    verdicts: dict[str, str] = {}
    unproven: set[str] = set()
    live: dict[str, list[int]] = {}
    for state, ks in sorted(by_state.items()):
        why = _evidence(fit, state, serving)
        if why is not None:
            unproven.add(state)
        key = float(plan.keys.get(f"{state}|{plan.winter}", 0.0))
        if why is None and not key <= serving.max_state_key:  # a key that is not a number too
            why = f"key {_over(key, serving.max_state_key)} over {serving.max_state_key:+.1f}"
        mine = [k for k in ks if known[k]]
        if why is None and not mine:
            why = "no district with known exposure"
        if why is not None:
            verdicts[state] = why
            continue
        live[state] = mine
    # Each live state on its own C, before any district hold (DECISIONS3 6).
    c_mean = _c_means(plan, _means_of(read), [k for ks in live.values() for k in ks])
    level = np.nan_to_num(a_mean)
    known_days = np.nan_to_num(days)
    served: list[int] = []
    inside: set[int] = set()
    for state, mine in sorted(live.items()):
        only = np.zeros(len(plan.states), dtype=np.bool_)
        only[mine] = True
        days_s = np.where(only[:, None], days, np.nan)
        failing = [c for c in judge.failing(c_mean, a_mean, days_s) if c in STATE_CLAUSES]
        if failing:
            verdicts[state] = _clauses_why(failing, c_mean, level, known_days, only, bars)
            continue
        # district_max per district inside a state that passes (DECISIONS3 7).
        index = np.array(mine, dtype=np.int64)
        most_c = (c_mean[index] * known_days[index]).sum(axis=1)
        most_a = (level[index] * known_days[index]).sum(axis=1)
        over = (most_c > bars.district_max + 1e-9) & (most_c > most_a + 1e-9)
        left = [k for k, o in zip(mine, over.tolist(), strict=True) if not o]
        if not left:
            verdicts[state] = f"every district over {bars.district_max:g} days off a winter"
            continue
        verdicts[state] = SERVES
        served.extend(left)
        inside.update(set(by_state[state]) - set(left))
    if not served:
        return Held(frozenset(rows), verdicts, _none_serve(verdicts, unproven, serving))
    # The national backstop on the mix actually served (DECISIONS3 8).
    mix = a_mean.copy()
    index = np.array(served, dtype=np.int64)
    mix[index] = c_mean[index]
    backstop = tuple(judge.failing(mix, a_mean, days))
    if backstop:
        why = (
            f"C fails plausibility on the states that would serve, together ({', '.join(backstop)})"
        )
        states = {s: (why if v == SERVES else v) for s, v in verdicts.items()}
        return Held(frozenset(rows), states, why, backstop)
    return Held(frozenset(rows) - frozenset(served), verdicts, None, (), frozenset(inside))


def _none_serve(
    verdicts: Mapping[str, str], unproven: set[str], serving: trial.ServingSettings
) -> str:
    """Why no district serves, the first reason in order: no state with the evidence, or every
    state with it held (each named)."""
    live = {s: v for s, v in verdicts.items() if s not in unproven}
    if not live:
        return (
            f"no state has {serving.min_state_days} alert days and an effective count of "
            f"{serving.min_state_neff:g} this winter"
        )
    named = "; ".join(f"{s}: {v}" for s, v in sorted(live.items())[:6])
    more = f"; and {len(live) - 6} more" if len(live) > 6 else ""  # noqa: PLR2004
    return f"no state with the evidence passes ({named}{more})"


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
    held_set: tuple[tuple[object, ...], AdjustCheckLike, AdjustCheckLike | None, Held] | None = None
    """The last held set (stage 3): its key (the fit, the model, the serving model's directory
    content, the gate's settings, the bars and whether A adjusts), the checks it was judged on
    (A's as published, and that of the A that C reads; held by reference: a hit needs the same
    objects, so a freed check's reused id is never a hit) and the set."""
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

    def plan(  # noqa: PLR0912, PLR0915 - each serving condition in order
        self,
        model: Any,
        now: datetime,
        publishing: bool,
        judge: Judge,
        content: str,
    ) -> Plan | None:
        """This pass's plan: served when every condition holds, else dry (when the dry run is
        on) with the first reason that failed, else ``None``. ``model`` is the serving model
        (its plausibility arrays and its directory, whose content key is ``content``); ``judge``
        its clauses. Every plan, served or dry, carries its held set (:func:`held_of`), so the
        record and the dry log show where C would serve; a served plan with no district left
        to serve is dry with why. A plan whose read is of another directory than the serving
        model's carries no held set (every district held)."""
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
        if pending.directory.content != content:
            built = built.dry(OTHER_DIRECTORY) if built.served else built
        else:
            count = len(getattr(getattr(model, "directory", None), "district_ids", ()))
            found = self.guarded(
                "the held set", lambda: self._held(built, model, judge, count, content), None
            )
            if found is None:
                built = built.dry(HELD_FAILED) if built.served else built
            else:
                built = replace(
                    built,
                    held=found.districts,
                    verdicts=dict(found.states),
                    inside=found.inside,
                    least=(serving.min_state_days, serving.min_state_neff, serving.max_state_key),
                )
                if built.served and found.why is not None:
                    built = built.dry(found.why)
        if not built.served and not serving.dry_run:
            self._note(made, day, pending, read, built.why, fit)
            return None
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

    def _held(self, plan: Plan, model: Any, judge: Judge, count: int, content: str) -> Held:
        """The plan's held set, computed once per (fit, model, the serving model's directory
        content, the gate's settings, the bars, A adjusting, the check object): the morning
        phase and the pass's snow values are not in it (:func:`held_of` reads neither)."""
        check = getattr(model, "adjust_check", None)
        # What C reads: the levels before Dec 22, else the served ones without the districts' own
        # parts (own_part), as the pass reads A for it.
        earlier = getattr(model, "earlier_model", None) or getattr(model, "plain", None)
        read = None if earlier is None else earlier.adjust_check
        setup, serving = self.setup, self.serving
        if setup is None or serving is None:
            raise RuntimeError("the trial did not load")
        key: tuple[object, ...] = (
            "base" if plan.fit is None else plan.fit.sha256,
            setup.model_id,
            content,
            count,
            serving.min_state_days,
            serving.min_state_neff,
            serving.max_state_key,
            judge.bars,
            judge.adjusting,
        )
        found = self.held_set
        if found is not None and found[0] == key and found[1] is check and found[2] is read:
            return found[3]
        if earlier is not None and read is None:  # C's own means cannot be made
            held = _everything(plan, candidates(plan), NOT_JUDGED)
        else:
            held = held_of(plan, check, judge, serving, count, read=read)
        if check is not None:
            self.held_set = (key, check, read, held)
        return held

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
        plan: Plan | None,
        out: Sequence[tuple[int, int, int]],
        content: str,
        reads: Mapping[tuple[int, date], int],
    ) -> bytes | None:
        """The beside record for the file: :meth:`_full` where it holds C, else the A that C
        reads alone (``read.ready`` false), for a file the job may pair (:func:`reads_day`) with
        an active district that day: it then makes C itself, on that A; else ``None``.
        ``reads``: the A that C reads, by district and day."""
        full = None if plan is None else self._full(made, plan, out, content, reads)
        setup = self.setup
        if full is not None or setup is None:
            return full
        lead = timedelta(minutes=setup.settings.model.lead_minutes)
        day = reads_day(made.generated_at, made.days, lead)
        rows = [] if day is None else _reads_of(made, day, reads)
        if day is None or not rows:
            return None
        body = {
            "schema_version": RECORD_SCHEMA,
            "generated_at": _zulu(made.generated_at),
            "day": day.isoformat(),
            "morning": trial.phase(made.generated_at, day, lead),
            "why": str(self.health.get("why") or "") if plan is None else "not at an issue",
            "model": setup.model_id,
            "read": {"ready": False},
            "directory": {**made.directory.model_dump(mode="json"), "content": content},
            "reads": rows,
        }
        return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()

    def _full(
        self,
        made: PredictionsFile,
        plan: Plan,
        out: Sequence[tuple[int, int, int]],
        content: str,
        reads: Mapping[tuple[int, date], int],
    ) -> bytes | None:
        """The beside record (``predictions/trial-pass.json``) for a file the pairs job can
        pair (:func:`issue_of`) whose ``D*`` is the issue's own day (T-N3), else ``None``: what
        the pass computed for each active district (k, a, c, snow, ice) and why it served what
        it did, so the job can recompute C from the record's own inputs (T-B1). Schema 2 (stage
        3) adds the held set: the gate's settings (``least``), the rows held at A (``held``:
        every row where the plan has none), those held inside a state that serves (``inside``)
        and each state's verdict (``states``, the record's states only). Schema 3 adds
        ``reads``: the A that C read, for every active district of the day (a row's ``a`` is A
        as published)."""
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
        ks = [row[0] for row in rows]
        least = plan.least
        serving = setup.settings.serving
        if least is None:  # no held set (it failed, or another directory): every row is held
            least = (serving.min_state_days, serving.min_state_neff, serving.max_state_key)
        states = sorted({str(plan.states[k]) for k in ks if plan.states[k] is not None})
        # No held set (it failed, or another directory): no state judged, every row held. Else
        # a state with no verdict is one none of whose active districts can take C.
        verdicts = {} if plan.held is None else plan.verdicts
        unjudged = NOT_JUDGED_HERE if plan.held is None else "no district that can take C"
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
            "least": {"days": least[0], "neff": least[1], "key": least[2]},
            "held": held_rows(plan, ks),
            "inside": sorted(k for k in ks if k in plan.inside),
            "states": {s: verdicts.get(s, unjudged) for s in states},
            "reads": _reads_of(made, plan.day, reads),
        }
        return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()

    def line(self, plan: Plan | None, out: Sequence[tuple[int, int, int]], built_s: float) -> str:
        """The pass's one trial line: how many active districts C was computed for, how many it
        moves (or would move, dry) where C serves, how many the held set keeps at A, and each
        state's verdict (at most 6 named)."""
        health = self.health
        if plan is None:
            return f"predict: trial: no C this pass ({health.get('why') or 'no open phase'})"
        moved = sum(1 for k, a, c in out if a != c and not plan.held_at(k))
        held = sum(1 for k, _a, _c in out if plan.held_at(k))
        fit = "base" if plan.fit is None else f"{plan.fit.through} ({plan.fit.sha256[:12]})"
        state = f"served C on {moved:,}" if plan.served else f"would serve A ({plan.why})"
        return (
            f"predict: trial ({'served' if plan.served else 'dry'}): {plan.day} "
            f"{'morning' if plan.morning else 'evening'}: C on {len(out):,} active districts, "
            f"{moved:,} {'moved' if plan.served else 'would move'}, {held:,} held at A "
            f"({_states_said(plan, out)}); fit {fit}, cycle "
            f"{plan.read.cycle:%Y-%m-%dT%HZ} (stepped {plan.read.stepped}), read "
            f"{plan.read.ms / 1000:.1f} s, ready at +{health.get('ready_s')} s, built at "
            f"+{built_s:.1f} s; {state}"
        )

    def counted(self, plan: Plan | None, out: Sequence[tuple[int, int, int]]) -> None:
        """The pass health's held rows and served states, once the file's active districts are
        known (stage 3)."""
        if plan is None or not self.health:
            return
        self.health["held"] = sum(1 for k, _a, _c in out if plan.held_at(k))
        self.health["states"] = sorted(s for s, v in plan.verdicts.items() if v == SERVES)


def _reads_of(
    made: PredictionsFile, day: date, reads: Mapping[tuple[int, date], int]
) -> list[list[int]]:
    """The record's ``reads``: ``[k, a]`` for every district of the file C applies to on
    ``day`` (the job's own predicate, :func:`trial.active_of`), ``a`` the A it reads."""
    d = made.days.index(day)
    found = []
    for entry in made.districts:
        item = entry.days[d]
        if isinstance(item, Forecast) and active_input(item) is not None:
            found.append([int(entry.district), int(reads[(entry.district, day)])])
    return sorted(found)


def kept_state(reads: TrialReads | None, stamp: DirectoryStamp) -> dict[str, object]:
    """What the private state keeps of the A that C reads (``State.trial_reads``): the days its
    forecast moved, each district's chance under the class level it moved from (points, alert,
    weather), of the directory ``stamp``; empty where none was made."""
    if reads is None:
        return {}
    days: dict[str, dict[tuple[int, str | None, str | None], list[list[int]]]] = {}
    for (k, day), (named, moved_by, _read) in sorted(reads.moved.items()):
        cells = days.setdefault(day.isoformat(), {}).setdefault(named, [])
        cells.append([k, round(moved_by.p_no_school * 100)])
    return {
        "directory": stamp.model_dump(mode="json"),
        "days": {
            day: [[*named, cells] for named, cells in by_level.items()]
            for day, by_level in days.items()
        },
    }


def kept_reads(state: Mapping[str, object], stamp: DirectoryStamp) -> Kept | None:
    """:func:`kept_state` read back, as :attr:`TrialReads.kept` takes it: none of another
    directory's, ``None`` where nothing was kept.

    Raises:
        KeyError, TypeError, ValueError: it does not read (the pass then has none).
    """
    if not state:
        return None
    if state["directory"] != stamp.model_dump(mode="json"):
        return {}
    found: Kept = {}
    days = state["days"]
    if not isinstance(days, dict):
        raise TypeError("the kept days are not a mapping")
    for text, by_level in days.items():
        day = date.fromisoformat(text)
        for points, alert, weather, cells in by_level:
            for k, percent in cells:
                # One step that states nothing, so the day's steps add up as a file's must: only
                # its chance is ever read.
                step = SnowTotalReason(
                    kind="snow_total", points=int(percent) - int(points), overnight=False
                )
                moved_by = Moved(p_no_school=percent / 100, p_delay=0.0, reasons=(step,))
                found[(int(k), day)] = ((int(points), alert, weather), moved_by, None)
    return found


def held_rows(plan: Plan, ks: Sequence[int]) -> list[int]:
    """The record's rows held at A (every row where the plan has no held set)."""
    return sorted(k for k in ks if plan.held_at(k))


def _states_said(plan: Plan, out: Sequence[tuple[int, int, int]]) -> str:
    """Each state with an active district's verdict, serving states first, then by active
    districts; at most 6 named."""
    active: dict[str, int] = {}
    for k, _a, _c in out:
        state = plan.states[k] if 0 <= k < len(plan.states) else None
        if state is not None:
            active[state] = active.get(state, 0) + 1
    if plan.held is None:
        return "no held set: every district held"
    named = sorted(
        (s for s in active if s in plan.verdicts),
        key=lambda s: (plan.verdicts[s] != SERVES, -active[s], s),
    )
    if not named:
        return "no state with an active district can take C"
    serves = "serves" if plan.served else "would serve"
    said = [
        f"{s} {serves if plan.verdicts[s] == SERVES else 'held: ' + plan.verdicts[s]}"
        for s in named[:6]
    ]
    more = f", and {len(named) - 6} more" if len(named) > 6 else ""  # noqa: PLR2004
    return "; ".join(said) + more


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

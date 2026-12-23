"""The switch from A to C and back, and its state file ``v1/competitor/trial/switch.json``
(docs/competitor.md, "The switch").

Evaluated in ``competitor score`` once per new checked-through day, a pure function of the rows,
the rule and the last state (rule2's ``run_once``, DECISIONS 8 and the addenda):

* **Checked through** (L-B5, Addendum 1.5): the newest weekday D from ``trial.start`` such that
  every weekday up to D is final (its timeline final and each issue's C file made and read, or
  skipped) or given up (still not final 72 hours after it ended: it then has no scored rows, its
  active rows still give storm dates, Addendum 2.3). A weekday not yet final holds the evaluation
  there; a C file the index lists that did not read this run, on a weekday before the first one
  still open, means no decision this run (Addendum 2.4, as the reference rule2.py reads it: an
  unread file past the first open weekday is past the checked-through day, so it changes no row
  of the decision, and the run still decides through that day).
* **A to C** when the full rule holds at two evaluations, the second with a closing region storm
  whose first date is after the first's checked-through day; a failing evaluation between them
  clears the first (Addendum 1.2). No switch after a revert this winter (DECISIONS 8).
* **C to A** when C's Brier is above A's over the newest 6 closing region storms (either side of
  the switch).
* **The fair key** (Dec 23, 2026: :func:`snowlight.competitor.fair.fair_key`), outside the locked
  rule and its hash, which can only hold a switch back or undo one: C is served only where the
  locked rule alone would serve it. The rule is evaluated as before, both looks. The switch it then
  decides is carried out only at an evaluation where the fair board agrees and the rule still holds
  in full; until then the decision stands (``held_back``), and the locked revert ends it for the
  winter, as it would have ended C. C also goes back to A when the fair board shows it behind. A
  fair board that is missing, does not read or has too few storms does not agree, and never sends C
  back.
* A changed rule (its sha256) or a changed model starts a fresh state, served A, the history kept;
  so does a new winter (from July 1).

The predict pass reads this file every pass (stage 2) and serves C only where it says C and
every other check on the pass holds: the parity verdicts it carries (``parity``, written by the
job, never part of the rule), the kill switch, the fit, plausibility and the size budget
(docs/predict.md, "The trial on the passes"). A copy the pass holds from an earlier pass only ever
gives A. The owner's kill switch (``trial.serve: off``) is outside every hash and wins within one
pass.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Final

from snowlight.competitor import trial_score
from snowlight.competitor.trial_score import Row
from snowlight.predict import trial

SCHEMA_VERSION: Final = 1
DAY_END_UTC: Final = time(10, 0)
"""A school day is over everywhere at midnight in Hawaii: 10:00 UTC the next day."""
FINAL: Final = "final"
OPEN: Final = "open"
UNREAD: Final = "unread"


SwitchError = trial.SwitchError
State = trial.SwitchState
"""The switch state as ``switch.json`` holds it (:class:`snowlight.predict.trial.SwitchState`,
which the predict pass reads too)."""
state_of = trial.switch_of


def _z(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def day_over(day: date) -> datetime:
    """When a school day is over everywhere."""
    return datetime.combine(day + timedelta(days=1), DAY_END_UTC, tzinfo=UTC)


def through(
    status: Mapping[date, str], start: date, run_at: datetime, giveup_hours: int
) -> tuple[date | None, set[date], bool]:
    """(checked-through day, the weekdays given up, whether this run holds: a listed C file of a
    weekday before the first one still open did not read). ``status``: each weekday's ``final``,
    ``open`` or ``unread``; a weekday it does not name is open."""
    day, last = start, None
    gave: set[date] = set()
    while day < run_at.date():
        if day.isoweekday() <= 5:  # noqa: PLR2004 - Monday to Friday
            found = status.get(day, OPEN)
            if found == UNREAD:
                return last, gave, True
            if found == OPEN:
                if run_at >= day_over(day) + timedelta(hours=giveup_hours):
                    gave.add(day)
                    last = day
                else:
                    return last, gave, False
            else:
                last = day
        day += timedelta(days=1)
    return last, gave, False


@dataclass(frozen=True, slots=True)
class Evaluation:
    """One run's look at the rows: through when, what was given up, and the rule's result."""

    through: date | None
    gave_up: frozenset[date]
    hold: bool
    found: Mapping[str, Any] | None
    """:func:`trial_score.judge`'s result on the rows through ``through`` (``None``: none)."""


def evaluate(  # noqa: PLR0913, PLR0917 - the rows, the days, the rule and the clock
    rows: Sequence[Row],
    status: Mapping[date, str],
    unknown: Sequence[date],
    start: date,
    run_at: datetime,
    rule: trial.Rule,
) -> Evaluation:
    """The rule on every row of the checked-through day's winter up to that day: storm dates
    from every active row (a given-up weekday's too), scores from the labeled rows of days not
    given up."""
    ct, gave, hold = through(status, start, run_at, rule.giveup_hours)
    if hold or ct is None:
        return Evaluation(ct, frozenset(gave), hold, None)
    winter = trial.winter_of(ct)
    here = [r for r in rows if r.day <= ct and trial.winter_of(r.day) == winter]
    scored = [r for r in here if r.day not in gave and r.y is not None]
    found = trial_score.judge(here, scored, rule, unknown)
    return Evaluation(ct, frozenset(gave), hold, found)


def _numbers(found: Mapping[str, Any], rule: trial.Rule) -> dict[str, Any]:
    keep = trial_score.board_key(found, rule)
    return {k: keep[k] for k in ("measures", "gain", "missouri", "last6") if k in keep} | {
        "closing_storms": len(found["closing"]),
        "closed_district_days": found["cdd"],
    }


def _looks(state: State, ct: date, found: Mapping[str, Any]) -> tuple[date | None, bool]:
    """The locked rule's two looks at the evaluation through ``ct``: the first one that stands
    after it (``None``: none), and whether the rule decides to switch. A decision held back stands,
    and is asked only whether the rule still holds."""
    if state.held_back is not None:
        return state.pending, bool(found["ok"])
    if not found["ok"]:
        return None, False
    if state.pending is None:
        return ct, False
    return state.pending, any(first > state.pending for first in found["closing_firsts"])


def _move(
    state: State,
    ct: date,
    found: Mapping[str, Any],
    rule: trial.Rule,
    fair_key: Mapping[str, Any] | None,
) -> tuple[State, str]:
    """What the state serves and waits for after the evaluation through ``ct``, and what happened
    (:func:`advance`'s words, or ``none``)."""
    serves = state.served == "C"
    behind = found["revert"] or (serves and fair_key is not None and fair_key["behind"] is True)
    if behind and (serves or state.held_back is not None):
        new = replace(state, served="A", reverted=True, pending=None, held_back=None)
        return new, "revert" if serves else "dropped"
    if serves or (state.reverted and not rule.reswitch_after_revert):
        return replace(state, pending=None), "none"
    pending, decides = _looks(state, ct, found)
    if not decides:
        first = pending is not None and state.pending is None
        return replace(state, pending=pending), "pending" if first else "none"
    if fair_key is not None and fair_key["agrees"] is True:
        return replace(state, served="C", pending=None, held_back=None), "switch"
    return replace(state, held_back=state.held_back or ct), "held"


def advance(  # noqa: PLR0913, PLR0917 - the state, the evaluation, the pins, the clock, the key
    state: State,
    evaluation: Evaluation,
    rule: trial.Rule,
    rule_sha: str,
    model_id: str,
    run_at: datetime,
    fair_key: Mapping[str, Any] | None,
) -> tuple[State, str]:
    """The next state and what happened: ``switch``, ``revert``, ``pending``, ``held`` (the rule
    decided a switch and the fair key holds it back), ``dropped`` (a switch held back that the
    locked revert ended), ``fresh`` (a new rule, model or winter) or ``none``. ``fair_key``: what
    the fair board says of the rows through the same day
    (:func:`snowlight.competitor.fair.fair_key`; ``None``: it could not be scored)."""
    action = "none"
    if state.rule != rule_sha or state.model != model_id:
        why = "rule changed" if state.rule != rule_sha else "model changed"
        state = State(
            rule=rule_sha,
            model=model_id,
            history=(*state.history, {"at": _z(run_at), "action": f"{why}: served A"}),
        )
        action = "fresh"
    ct, found = evaluation.through, evaluation.found
    if evaluation.hold or ct is None or found is None:
        return state, action
    winter = trial.winter_of(ct)
    if state.winter is not None and state.winter != winter:
        state = State(
            rule=rule_sha,
            model=model_id,
            history=(*state.history, {"at": _z(run_at), "action": "new winter: served A"}),
        )
        action = "fresh"
    if state.through is not None and ct <= state.through:
        return state, action
    new, moved = _move(state, ct, found, rule, fair_key)
    action = action if moved == "none" else moved
    if moved in {"switch", "revert", "dropped"}:
        entry = {
            "at": _z(run_at),
            "through": ct.isoformat(),
            "action": moved,
            "numbers": _numbers(found, rule),
            "fair": None if fair_key is None else dict(fair_key),
        }
        new = replace(new, history=(*new.history, entry))
    return replace(new, winter=winter, through=ct), action

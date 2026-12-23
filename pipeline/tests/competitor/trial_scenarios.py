"""Made-up rows and the daily run schedule for the switch rule's scenarios: a port of the second
stage-1 review's generator and harness (DECISIONS Addendum 2.1: its rule2.py with scenarios2.py is
the rule's reference). Every value is made up; nothing is a real district or outcome."""

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

import numpy as np

from snowlight.competitor import trial_score, trial_switch
from snowlight.predict import trial

START = date(2026, 12, 14)  # a Monday
REGION = {"MO": "MW", "KS": "MW", "IA": "MW", "RI": "NE", "MA": "NE", "NY": "NE", "TX": "S"}
REGION |= {"KY": "S", "CO": "W"}
PAIRS = {"NE": ("RI", "MA"), "S": ("TX", "KY"), "MW": ("MO", "KS"), "W": ("CO",)}
RULE_SHA = "rule"
MODEL = "model"
AGREES = {
    "storms": 5, "need_storms": 5, "gain": 0.02, "low": 0.01, "agrees": True,
    "last": {"storms": 5, "A": 0.2, "C": 0.18}, "behind": False,
}  # fmt: skip
"""What the fair board says when it is no bar (:func:`fair.fair_key`): the locked rule's own
scenarios run with it, so they test that rule alone."""
type KeyAt = Callable[[date], Mapping[str, Any] | None]


@dataclass(frozen=True, slots=True)
class Raw:
    """A scenario row: the review's own fields (its index and edition stamp too)."""

    leaid: str
    k: int
    stamp: str
    state: str
    day: date
    issue: str
    w: float
    y: int | None
    a: float
    c: float

    def row(self) -> trial_score.Row:
        return trial_score.Row(
            self.leaid, self.state, REGION[self.state], self.day, self.issue, self.w, self.y,
            self.a, self.c,
        )  # fmt: skip


def wd(week: int, dow: int) -> date:
    return START + timedelta(days=7 * week + dow)


def _sig(x: float) -> float:
    return float(1.0 / (1.0 + np.exp(-x)))


def storm(  # noqa: PLR0913, PLR0917 - the generator's own knobs
    states: Sequence[str],
    dates: Sequence[date],
    nd: int,
    q: float = 0.8,
    seed: int = 0,
    cap_a: float | None = None,
    cap_c: float | None = None,
    same: bool = False,
    unknown: bool = False,
    stamp: str = "E1",
    kbase: int = 0,
    level: float | None = None,
    overcall: bool = True,
) -> list[Raw]:
    """``nd`` districts per state on every date and both issues; one true chance per
    district-day, the outcome drawn from it; A overconfident and noisy, C moved a share ``q`` of
    the way to the true logit; chances in whole percent within 1% to 99%. One extra district
    per state is an A overcall (true 0.6, open, A at 99%)."""
    rng = np.random.default_rng(seed)
    out: list[Raw] = []
    for si, st in enumerate(states):
        for j in range(nd + (1 if overcall else 0)):
            leaid = f"{st}{j:04d}"
            w = float(rng.integers(1, 6))
            for d in dates:
                if j == nd:
                    t, y = 0.6, 0
                    la0 = float(np.log(0.99 / 0.01)) + 0.2
                else:
                    t = (
                        level
                        if level is not None
                        else float(np.clip(rng.beta(0.6, 0.6), 0.02, 0.98))
                    )
                    y = int(rng.random() < t)
                    la0 = 1.4 * float(np.log(t / (1 - t))) + float(rng.normal(0, 0.9))
                lt = float(np.log(t / (1 - t)))
                for issue in ("E", "M"):
                    la = la0 + float(rng.normal(0, 0.15)) - (0.1 if issue == "E" else 0.0)
                    lc = la + q * (lt - la)
                    a = min(0.99, max(0.01, round(_sig(la), 2)))
                    c = min(0.99, max(0.01, round(_sig(lc), 2)))
                    if cap_a is not None:
                        a = min(a, cap_a)
                    if same:
                        c = a
                    if cap_c is not None:
                        c = min(c, cap_c)
                    yy = None if unknown else y
                    out.append(Raw(leaid, kbase + 1000 * si + j, stamp, st, d, issue, w, yy, a, c))
    return out


def season(
    n: int = 10, nd: int = 22, q: float = 0.8, seed: int = 1, mo_at: Iterable[int] = (1, 6),
    **kw: Any,
) -> tuple[list[Raw], list[date]]:  # fmt: skip
    """``n`` two-day storms, one a week, Mon-Tue in even weeks and Wed-Thu in odd ones; the
    Midwest at ``mo_at``, else the Northeast and the South in turn."""
    rows: list[Raw] = []
    firsts: list[date] = []
    mo = set(mo_at)
    for i in range(n):
        dow = 0 if i % 2 == 0 else 2
        dates = [wd(i, dow), wd(i, dow + 1)]
        reg = "MW" if i in mo else ("NE" if i % 2 == 0 else "S")
        rows += storm(PAIRS[reg], dates, nd, q=q, seed=seed * 100 + i, **kw)
        firsts.append(dates[0])
    return rows, firsts


type Run = tuple[datetime, dict[date, str]]


def schedule(
    end: date,
    start: date = START,
    final_at: Mapping[date, date] | None = None,
    never: Iterable[date] = (),
    unread: Mapping[date, set[date]] | None = None,
) -> list[Run]:
    """One competitor-score run a day at 13:00 UTC from ``start`` + 1 to ``end``: a weekday is
    final from the next day's run unless ``final_at`` says later; ``never`` days are never
    final; ``unread`` maps a run's date to the weekdays whose C file did not read in it."""
    final_at = final_at or {}
    unread = unread or {}
    nope = set(never)
    runs: list[Run] = []
    day = start + timedelta(days=1)
    while day <= end:
        status: dict[date, str] = {}
        d = start
        while d < day:
            if d.weekday() < 5:
                if d in nope:
                    status[d] = "open"
                elif day >= final_at.get(d, d + timedelta(days=1)):
                    status[d] = "final"
                else:
                    status[d] = "open"
                if d in unread.get(day, set()):
                    status[d] = "unread"
            d += timedelta(days=1)
        runs.append((datetime.combine(day, time(13), tzinfo=UTC), status))
        day += timedelta(days=1)
    return runs


def rule(**changed: Any) -> trial.Rule:
    return trial.load_settings().rule.model_copy(update=changed)


@dataclass(frozen=True, slots=True)
class Logged:
    run: str
    through: str
    action: str
    ok: bool
    conds: Mapping[str, bool]
    closing: int
    cdd: int
    mo: int
    gave_up: list[str]
    verdicts: Mapping[str, str] | None


def run(  # noqa: PLR0913, PLR0917 - its inputs, as given
    raws: Sequence[Raw],
    runs: Sequence[Run],
    start: date = START,
    the_rule: trial.Rule | None = None,
    state: trial_switch.State | None = None,
    sha: str = RULE_SHA,
    fair_at: KeyAt = lambda _through: AGREES,
) -> tuple[trial_switch.State, list[Logged]]:
    """Every run's evaluation and step, logged when the state moved to a new day (``fair_at``:
    what the fair board says through a day)."""
    used = the_rule or rule()
    rows = [r.row() for r in raws]
    state = state or trial_switch.State(rule=sha, model=MODEL)
    log: list[Logged] = []
    for at, status in runs:
        ev = trial_switch.evaluate(rows, status, (), start, at, used)
        before = state
        key = None if ev.through is None else fair_at(ev.through)
        state, act = trial_switch.advance(state, ev, used, sha, MODEL, at, key)
        if ev.found is None or ev.through is None:
            continue
        moved = (
            before.through is None
            or before.rule != sha
            or ev.through > before.through
            or (before.winter is not None and before.winter != trial.winter_of(ev.through))
        )
        if moved:
            f = ev.found
            log.append(
                Logged(
                    run=at.date().isoformat(),
                    through=ev.through.isoformat(),
                    action="none" if act == "fresh" else act,
                    ok=bool(f["ok"]),
                    conds=dict(f["conds"]),
                    closing=len(f["closing"]),
                    cdd=int(f["cdd"]),
                    mo=len(f["mo_closing"]),
                    gave_up=sorted(x.isoformat() for x in ev.gave_up),
                    verdicts=f.get("verdicts"),
                )
            )
    return state, log


def acts(log: Sequence[Logged]) -> list[tuple[str, str]]:
    return [(e.through, e.action) for e in log if e.action != "none"]


def kinds(log: Sequence[Logged]) -> list[str]:
    return [a for _, a in acts(log)]


def judged(raws: Sequence[Raw], the_rule: trial.Rule | None = None) -> dict[str, Any]:
    rows = [r.row() for r in raws]
    return trial_score.judge(rows, [r for r in rows if r.y is not None], the_rule or rule())


def with_c(raws: Sequence[Raw], pick: Any, c: float) -> list[Raw]:
    return [replace(x, c=c) if pick(x) else x for x in raws]

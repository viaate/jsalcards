"""A and C on the same finished live rows, by region storm (docs/competitor.md, "C, the trial").

**The rows** (DECISIONS 1): every active district-issue of a C file from ``trial.start`` on whose
district has a known outcome by the board's own truth rule: ``y`` 1 for no school, 0 for open or
delayed, weighted by the district's eligible schools (school-days). A is the C file's ``a``, C its
``c``. District identity is the LEAID and its state the LEAID's (Addendum 1.6, L-B4): closed
district-days count unique (LEAID, day).

**Storms** (DECISIONS 5): the storm dates of a region are the days a C file holds an active
district of a state in it (at either issue, with or without a known outcome: Addendum 1.4; a
given-up weekday's rows too: Addendum 2.3). Dates at most one calendar day apart are one region
storm, ``region:first-date``; a weekday with no C file at an issue (skipped or missing) is
unknown, not calm (L-B5), so a storm bridges it; a weekend still splits. A **closing** storm has
at least ``closing_storm_min`` closed district-days; a **Missouri closing storm** at least
``mo_storm_min`` closed Missouri district-days (Addendum 1.3).

**The 8 measures** (school-day rows, each for A and C): AUC, Brier, ECE (the calibration module's
bins: 5% steps, finer from 90%), precision at 50%, false alarms at A's recall (C's open-school
weight at the highest threshold reaching A's recall at 50%, against A's false alarms at 50%:
Addendum 2.2), precision at 90% and at 99% (a chance within 1e-9 under a threshold counts on it),
and log loss (chances held to 1% to 99%). "Beats" is strict (DECISIONS 7). A measure undefined for
both is neutral; for C alone it blocks (DECISIONS 6); for A alone C passes only at the owner's
ship bar (precision at 50% 0.90, at 90% 0.96, at 99% 0.98; false alarms with A's recall 0 are
neutral: Addendum 1.1).

The reference implementation of the rule is ``review/la2/rule2.py`` with its scenarios
(Addendum 2.1); the tests port those scenarios.
"""

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Final

import numpy as np
import numpy.typing as npt

from snowlight.competitor import calibration, score
from snowlight.predict import trial
from snowlight.predict.geography import REGION_OF

type Floats = npt.NDArray[np.float64]

TOL: Final = 1e-9
"""A chance this close under a threshold counts on it."""
RECALL_TOL: Final = 1e-12
LOWER_IS_BETTER: Final = frozenset({"brier", "ece", "log_loss", "fa_at_a_recall"})
DIGITS: Final = 6
MISSOURI: Final = "MO"


@dataclass(frozen=True, slots=True)
class Row:
    """One active district-issue with a C value: the LEAID, its state and that state's climate
    region (:data:`REGION_OF`), the day and issue, the eligible schools, the outcome (``None``:
    unknown) and A and C."""

    leaid: str
    state: str
    region: str
    day: date
    issue: str
    w: float
    y: int | None
    a: float
    c: float


def region_of(state: str) -> str:
    """A state's climate region (NOAA's nine)."""
    return REGION_OF[state]


# --- measures -----------------------------------------------------------------------------------


def _prec(p: Floats, y: Floats, w: Floats, threshold: float) -> float | None:
    calls = p >= threshold - TOL
    made = float(np.sum(w[calls]))
    return None if made <= 0 else float(np.sum(w[calls] * y[calls]) / made)


def _fa_at(p: Floats, y: Floats, w: Floats, recall: float) -> float:
    """The open-school weight at the highest threshold whose recall reaches ``recall``."""
    pos = y > 0.5  # noqa: PLR2004 - a 0/1 label
    wp = float(np.sum(w[pos]))
    order = np.argsort(p, kind="stable")
    ps = p[order]
    hit = np.concatenate([[0.0], np.cumsum((w * pos)[order])])
    allw = np.concatenate([[0.0], np.cumsum(w[order])])
    for t in np.unique(p)[::-1].tolist():
        first = int(np.searchsorted(ps, t - TOL, side="left"))
        caught = hit[-1] - hit[first]
        if caught / wp >= recall - RECALL_TOL:
            return float((allw[-1] - allw[first]) - caught)
    return float(np.sum(w[~pos]))  # pragma: no cover - the lowest threshold reaches any recall


def measures(p: Floats, y: Floats, w: Floats, a: Floats, *, of_a: bool) -> dict[str, float | None]:
    """The 8 measures of chances ``p`` on rows (``a``: A's chances, for A's recall at 50%;
    ``of_a``: ``p`` is A, whose false alarms are its own at 50%)."""
    found: dict[str, float | None] = {
        "auc": score.auc(p, y, w),
        "brier": score.brier(p, y, w),
        "ece": calibration.ece_mce(calibration.bins(calibration.bin_of(p), p, y, w))[0],
        "prec50": _prec(p, y, w, 0.5),
        "prec90": _prec(p, y, w, 0.9),
        "prec99": _prec(p, y, w, 0.99),
        "log_loss": score.log_loss(p, y, w),
    }
    pos = y > 0.5  # noqa: PLR2004 - a 0/1 label
    wp = float(np.sum(w[pos]))
    a_calls = a >= 0.5 - TOL
    recall = None if wp <= 0 else float(np.sum(w[a_calls & pos]) / wp)
    if recall is None or recall <= 0:
        found["fa_at_a_recall"] = None  # Addendum 1.1: A's recall 0 is neutral
    elif of_a:
        found["fa_at_a_recall"] = float(np.sum(w[a_calls & ~pos]))  # Addendum 2.2
    else:
        found["fa_at_a_recall"] = _fa_at(p, y, w, recall)
    return {name: found[name] for name in trial.MEASURES}


def calls(p: Floats, w: Floats) -> dict[str, float]:
    """The weight of the calls at 50%, 90% and 99%, beside the precisions."""
    return {f"calls{t}": float(np.sum(w[p >= t / 100 - TOL])) for t in (50, 90, 99)}


def verdict(name: str, of_a: float | None, of_c: float | None, rule: trial.Rule) -> str:
    """``pass``, ``block`` or ``neutral`` (DECISIONS 6 and 7, Addendum 1.1)."""
    if of_a is None and of_c is None:
        return "neutral"
    if of_c is None:
        return "block"
    if of_a is None:
        ship = rule.ship
        bar = {"prec50": ship.prec50, "prec90": ship.prec90, "prec99": ship.prec99}.get(name)
        if bar is None:
            return "neutral"
        return "pass" if of_c >= bar else "block"
    better = of_c < of_a if name in LOWER_IS_BETTER else of_c > of_a
    return "pass" if better else "block"


def cluster_range(  # noqa: PLR0913, PLR0917 - its inputs, as given
    cluster: Sequence[str], w: Floats, a: Floats, c: Floats, y: Floats, boot: trial.Bootstrap
) -> list[float] | None:
    """The ``boot.level`` range of ``Brier(A) - Brier(C)`` over ``boot.reps`` resamples of whole
    clusters (``score.margin_interval``'s form, with its cluster key and level generalised),
    ``None`` with fewer than two clusters."""
    ids = sorted(set(cluster))
    if len(ids) < 2:  # noqa: PLR2004 - a range needs two clusters
        return None
    where = {name: i for i, name in enumerate(ids)}
    ix = np.array([where[name] for name in cluster], dtype=np.int64)
    n = len(ids)
    sa = np.bincount(ix, w * (a - y) ** 2, n)
    sc = np.bincount(ix, w * (c - y) ** 2, n)
    sw = np.bincount(ix, w, n)
    draws = np.random.default_rng(boot.seed).integers(0, n, size=(boot.reps, n))
    counts = np.zeros((boot.reps, n))
    np.add.at(counts, (np.repeat(np.arange(boot.reps), n), draws.ravel()), 1.0)
    total = counts @ sw
    gain = (counts @ sa - counts @ sc) / np.where(total > 0, total, 1.0)
    tail = 100 * (1 - boot.level) / 2
    low, high = np.percentile(gain, [tail, 100 - tail])
    return [float(low), float(high)]


# --- storms -------------------------------------------------------------------------------------


def storm_ids(rows: Iterable[Row], unknown: Iterable[date] = ()) -> dict[tuple[str, date], str]:
    """Each (region, storm date) to its region storm, ``region:first-date``: dates at most one
    calendar day apart are one storm, and an unknown weekday between two dates bridges them."""
    gaps = set(unknown)
    by_region: dict[str, set[date]] = {}
    for row in rows:
        by_region.setdefault(row.region, set()).add(row.day)
    found: dict[tuple[str, date], str] = {}
    for region, dates in sorted(by_region.items()):
        prev: date | None = None
        first: date | None = None
        for day in sorted(dates):
            between = (
                (prev + timedelta(days=k) for k in range(1, (day - prev).days)) if prev else ()
            )
            if prev is None or not all(d in gaps for d in between):
                first = day
            assert first is not None  # noqa: S101 - set on the first date
            found[(region, day)] = f"{region}:{first.isoformat()}"
            prev = day
    return found


def _first(storm: str) -> date:
    return date.fromisoformat(storm.rsplit(":", 1)[1])


def _brier_on(mask: npt.NDArray[np.bool_], w: Floats, p: Floats, y: Floats) -> float | None:
    if not np.any(mask):
        return None
    return float(np.sum(w[mask] * (p[mask] - y[mask]) ** 2) / np.sum(w[mask]))


def judge(
    dates_rows: Sequence[Row],
    score_rows: Sequence[Row],
    rule: trial.Rule,
    unknown: Iterable[date] = (),
) -> dict[str, Any]:
    """The rule on the rows through the checked-through day: the counts, the 8 measures and
    their verdicts, both resamples, Missouri, the last region storms and whether it holds or
    reverts (rule2.judge, with unknown weekdays bridging storms)."""
    sid = storm_ids(dates_rows, unknown)
    closed: dict[str, set[tuple[str, date, str]]] = {}
    for r in score_rows:
        if r.y == 1:
            closed.setdefault(sid[(r.region, r.day)], set()).add((r.leaid, r.day, r.state))
    closing = sorted(
        (
            s
            for s, x in closed.items()
            if len({(lea, d) for lea, d, _ in x}) >= rule.closing_storm_min
        ),
        key=lambda s: (_first(s), s.rsplit(":", 1)[0]),
    )
    mo_closing = [
        s
        for s in closing
        if len({(lea, d) for lea, d, st in closed[s] if st == MISSOURI}) >= rule.mo_storm_min
    ]
    cdd = {(lea, d) for x in closed.values() for lea, d, _ in x}
    mo_cdd = {(lea, d) for x in closed.values() for lea, d, st in x if st == MISSOURI}
    found: dict[str, Any] = {
        "closing": closing,
        "closing_firsts": [_first(s) for s in closing],
        "mo_closing": mo_closing,
        "cdd": len(cdd),
        "mo_cdd": len(mo_cdd),
        "storms": sorted(set(sid.values()), key=lambda s: (_first(s), s)),
        "rows": len(score_rows),
    }
    if not score_rows:
        found.update(ok=False, revert=False, conds={})
        return found
    y = np.array([r.y for r in score_rows], dtype=np.float64)
    w = np.array([r.w for r in score_rows], dtype=np.float64)
    a = np.array([r.a for r in score_rows], dtype=np.float64)
    c = np.array([r.c for r in score_rows], dtype=np.float64)
    of_a, of_c = measures(a, y, w, a, of_a=True), measures(c, y, w, a, of_a=False)
    verdicts = {m: verdict(m, of_a[m], of_c[m], rule) for m in trial.MEASURES}
    storm_of = [sid[(r.region, r.day)] for r in score_rows]
    by_storm = cluster_range(storm_of, w, a, c, y, rule.bootstrap)
    by_day = cluster_range([r.day.isoformat() for r in score_rows], w, a, c, y, rule.bootstrap)
    mo = np.array([r.state == MISSOURI for r in score_rows])
    mo_b = (_brier_on(mo, w, a, y), _brier_on(mo, w, c, y))
    last = closing[-rule.revert_storms :]
    in_last = np.array([s in set(last) for s in storm_of])
    l6 = (_brier_on(in_last, w, a, y), _brier_on(in_last, w, c, y))
    conds = {
        "counts": len(closing) >= rule.min_closing_storms
        and len(cdd) >= rule.min_closed_district_days
        and len(mo_closing) >= rule.min_mo_closing_storms,
        "measures": "block" not in verdicts.values(),
        "boot_storm": by_storm is not None and by_storm[0] > 0,
        "boot_day": by_day is not None and by_day[0] > 0,
        "missouri": mo_b[0] is not None
        and mo_b[1] is not None
        and mo_b[1] <= mo_b[0] + rule.mo_brier_slack,
        "last6": l6[0] is not None and l6[1] is not None and l6[1] <= l6[0],
    }
    found.update(
        A=of_a,
        C=of_c,
        calls={"A": calls(a, w), "C": calls(c, w)},
        verdicts=verdicts,
        gain=score.brier(a, y, w) - score.brier(c, y, w),
        boot_storm=by_storm,
        boot_day=by_day,
        mo_brier=mo_b,
        mo_rows=int(np.sum(mo)),
        last6=last,
        last6_brier=l6,
        conds=conds,
        ok=all(conds.values()),
        revert=l6[0] is not None and l6[1] is not None and l6[1] > l6[0],
        weight=float(np.sum(w)),
    )
    return found


def _r(value: float | None) -> float | None:
    return None if value is None or not math.isfinite(value) else round(value, DIGITS)


def _side(found: Mapping[str, Any], name: str) -> dict[str, Any]:
    side = {m: _r(found[name][m]) for m in trial.MEASURES}
    return {**side, **{k: round(v, 1) for k, v in found["calls"][name].items()}}


def rule_lines(found: Mapping[str, Any], rule: trial.Rule) -> list[dict[str, Any]]:
    """The rule's checklist: each condition, met or not, its value and its need."""
    conds = found.get("conds", {})
    beat = sum(v == "pass" for v in found.get("verdicts", {}).values())
    blocked = sorted(k for k, v in found.get("verdicts", {}).items() if v == "block")
    return [
        {
            "name": "closing_storms",
            "met": len(found["closing"]) >= rule.min_closing_storms,
            "value": len(found["closing"]),
            "need": rule.min_closing_storms,
        },
        {
            "name": "closed_district_days",
            "met": found["cdd"] >= rule.min_closed_district_days,
            "value": found["cdd"],
            "need": rule.min_closed_district_days,
        },
        {
            "name": "mo_closing_storms",
            "met": len(found["mo_closing"]) >= rule.min_mo_closing_storms,
            "value": len(found["mo_closing"]),
            "need": rule.min_mo_closing_storms,
        },
        {
            "name": "measures",
            "met": bool(conds.get("measures", False)),
            "value": {"beats": beat, "blocks": blocked},
            "need": "C beats A on all 8 (a measure neither has is neutral)",
        },
        {
            "name": "gain_storms",
            "met": bool(conds.get("boot_storm", False)),
            "value": None if found.get("boot_storm") is None else _r(found["boot_storm"][0]),
            "need": "the low end of the 90% range over region storms above 0",
        },
        {
            "name": "gain_days",
            "met": bool(conds.get("boot_day", False)),
            "value": None if found.get("boot_day") is None else _r(found["boot_day"][0]),
            "need": "the low end of the 90% range over days above 0",
        },
        {
            "name": "missouri",
            "met": bool(conds.get("missouri", False)),
            "value": [_r(v) for v in found.get("mo_brier", (None, None))],
            "need": "C's Brier no worse than A's on Missouri rows",
        },
        {
            "name": "last6",
            "met": bool(conds.get("last6", False)),
            "value": [_r(v) for v in found.get("last6_brier", (None, None))],
            "need": f"C's Brier no worse than A's, newest {rule.revert_storms} closing storms",
        },
    ]


def board_key(found: Mapping[str, Any], rule: trial.Rule) -> dict[str, Any]:
    """The scoreboard's numbers of one evaluation (aggregates only)."""
    out: dict[str, Any] = {
        "rows": found["rows"],
        "closed_district_days": found["cdd"],
        "storms": len(found["storms"]),
        "closing_storms": list(found["closing"]),
        "mo_closing_storms": list(found["mo_closing"]),
        "rule": rule_lines(found, rule),
    }
    if "A" not in found:
        return out
    out.update(
        schools=round(found["weight"], 1),
        measures={"A": _side(found, "A"), "C": _side(found, "C")},
        verdicts=dict(found["verdicts"]),
        gain={
            "value": _r(found["gain"]),
            "storms90": None
            if found["boot_storm"] is None
            else [_r(v) for v in found["boot_storm"]],
            "days90": None if found["boot_day"] is None else [_r(v) for v in found["boot_day"]],
            "reps": rule.bootstrap.reps,
        },
        missouri={
            "rows": found["mo_rows"],
            "closed_district_days": found["mo_cdd"],
            "closing_storms": len(found["mo_closing"]),
            "A": _r(found["mo_brier"][0]),
            "C": _r(found["mo_brier"][1]),
        },
        last6={
            "storms": list(found["last6"]),
            "A": _r(found["last6_brier"][0]),
            "C": _r(found["last6_brier"][1]),
        },
    )
    return out


def board_block(a: Floats, b: Floats, c: Floats, y: Floats, w: Floats) -> dict[str, Any]:
    """A, B and C on the board's own rows (DECISIONS 1: B is compared in its own block)."""
    if not len(y) or float(np.sum(w)) <= 0:
        return {"rows": 0}
    sides = {}
    for name, p in (("A", a), ("B", b), ("C", c)):
        found = measures(p, y, w, a, of_a=name == "A")
        sides[name] = {
            **{m: _r(v) for m, v in found.items()},
            **{k: round(v, 1) for k, v in calls(p, w).items()},
        }
    return {"rows": len(y), "schools": round(float(np.sum(w)), 1), **sides}

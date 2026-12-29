"""Whether the higher alert-day levels of Dec 22, 2026 stay: the weekly check of their registered
rule (docs/predict.md, "The levels of Dec 22": "Going back" and "Going back: how it is counted").

Each C file says two chances for every district under an alert: ``a``, as published, and
``a_read``, the same chance at the levels before Dec 22. From Jan 4, 2027 on, outside Missouri, both
are scored on the same rows, one row a district and issue, each of weight 1. Rows of cold warning
days are left out of the check of the Dec 22 levels: where such a day starts is a rule of its own
(docs/predict.md, "Where an extreme cold warning day starts"), and no level of Dec 22 moved it. A
row of a file made before the rows said their class is read as before. The rows are chosen in two
ways:

* ``fair``, districts chosen before the day (:mod:`snowlight.competitor.fair`): it decides
  (:data:`DECIDES`), by the lead's ruling of Dec 25, 2026, before any day counted here;
* ``board``, the rows of the trial with an outcome by the live boards' own truth, the choice of the
  day the rule was written: beside it, with a verdict of its own that decides nothing. It takes in
  nearly every closing and few open days, so it favours any higher chance and leans toward ``stay``.

**The verdict** of each choice, on its own rows. ``wait`` until there are :data:`NEED` storms,
closings and open district-days. Then ``back`` when the 90% range by storm of the change in Brier
score lies wholly above 0, or when fewer than :data:`SAID_SHARE` of :data:`SAID_MIN` or more rows
said at 50% closed; else ``stay``. The rule's third reason, the plausibility check on a live build,
is in the predict run's log and not here: every line says a person must look there. The first line
also says the other choice's verdict (:func:`beside`), and where the two differ a run warns of it in
a line of its own (:func:`parted`).

**Once a week.** The block (the scoreboard's ``levels`` key) is worked out once for each whole week,
through a Sunday, and then stays as it is until the next; it ends at the 30th date with a closing or
on Apr 1, 2027 (:func:`last_day`). A choice short of a floor says counts alone. The block keeps the
fair choice's sums by day and region (``days``: no district, school or ZIP code), as the host lets
go of its days one by one; the board's rows are read again each week, from the kept rows.

It only says. No chance, no switch and no other key of the scoreboard reads it, and any failure
leaves the key as it was held (:func:`snowlight.competitor.cli.levels_key`).
"""

from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import date, timedelta
from typing import Any, Final, Literal

import numpy as np
import numpy.typing as npt

from snowlight.competitor import fair, trial_score, truth
from snowlight.competitor.trial_issue import CFile, CRow
from snowlight.competitor.trial_score import MISSOURI, Row
from snowlight.predict.geography import REGION_OF

type Floats = npt.NDArray[np.float64]
type CFiles = Mapping[tuple[date, str], CFile]
type Day = dict[str, Any]
"""One day's sums by one choice (:func:`day_of`)."""
type Choice = Literal["board", "fair"]
type Verdict = Literal["wait", "stay", "back"]

RULE: Final = 1
"""The sums' and the block's number: a block made by another is never read."""
FIRST: Final = date(2027, 1, 4)
"""The first school day counted."""
FIRST_WEEK_ENDS: Final = date(2027, 1, 8)
"""The same is said without the days through this one, as some districts may still be on break."""
LAST: Final = date(2027, 4, 1)
"""The last day counted, or before it..."""
LAST_DATES: Final = 30
"""...the date that is this many with a closing."""
DECIDES: Final[Choice] = "fair"
"""The rows the verdict is read on: the lead's ruling of Dec 25, 2026, before any day counted here
(docs/predict.md, "Going back: how it is counted", under its point 7). It is not changed once a day
is counted."""
NEED: Final[Mapping[str, int]] = {"storms": 3, "closed_days": 30, "open_days": 100}
"""The floors: storms with a scored row, and district-days closed and open."""
SAID: Final = 0.5
SAID_MIN: Final = 20
SAID_SHARE: Final = 0.7
CLASSES: Final = ("advisory", "warning", "cold")
SUMS: Final = (
    "rows", "closed", "schools", "now", "before", "error_now", "error_before",
    "schools_error_now", "schools_error_before", "said50", "said50_closed",
)  # fmt: skip
"""A region's sums for one class: its rows, those that closed and their schools; the two chances;
their squared errors, each row counting one and each counting its schools; and the rows said at 50%
or more now, all and those that closed."""
DAYS: Final = "days"
"""A region's district-days and those that closed, a district once a day."""


# --- one day's sums -------------------------------------------------------------------------------


def class_of(row: CRow) -> str:
    """A row's class: the one the C file says, else (a file made before it said one) ``warning`` by
    its flag (lake effect snow too), ``advisory`` where the chance now is over the one before, else
    ``cold``, whose level did not move."""
    if row.klass:
        return row.klass
    if row.warning:
        return "warning"
    return "advisory" if row.a > row.a_read else "cold"


def has_both(cf: CFile) -> bool:
    """Whether a C file says both chances. One made before Dec 22, 2026 does not, nor one of a file
    made before the evening phase, whose ``a_read`` is A as published."""
    return cf.has_reads and cf.morning is not None


def _number(value: float) -> float | int:
    found = round(float(value), 4)
    return int(found) if found.is_integer() else found


def day_of(
    day: date,
    files: Sequence[CFile],
    outcome: Callable[[CFile, CRow], int | None],
    *,
    listed: bool | None = None,
) -> Day | None:
    """The sums of ``day``'s issues outside Missouri, by region and class, with the regions that
    held a row, scored or not (``alert``, which make the storms) and the issues left out for want
    of one of the two chances. ``outcome``: 1 closed, 0 open or delayed, ``None`` unknown (no row).
    ``listed``: :meth:`fair.Choices.on`'s. ``None`` where no C file holds a district."""
    alert: set[str] = set()
    cells: dict[str, dict[str, Floats]] = {}
    seen: dict[str, dict[str, bool]] = {}
    holding = [
        cf for cf in files if any(r.state in REGION_OF and r.state != MISSOURI for r in cf.rows)
    ]
    for cf in filter(has_both, holding):
        for row in cf.rows:
            region = REGION_OF.get(row.state)
            if region is None or row.state == MISSOURI or row.klass == "cold":
                continue
            alert.add(region)
            y = outcome(cf, row)
            if y is None:
                continue
            now, before, w = row.a / 100, row.a_read / 100, float(row.weight)
            errors = (now - y) ** 2, (before - y) ** 2
            said = float(now >= SAID - trial_score.TOL)
            sums = (1.0, y, w, now, before, *errors, *(w * e for e in errors), said, said * y)
            by_class = cells.setdefault(region, {})
            by_class[class_of(row)] = by_class.get(class_of(row), 0.0) + np.array(sums)
            districts = seen.setdefault(region, {})
            districts[row.leaid] = districts.get(row.leaid, False) or y == 1
    if not holding:
        return None
    return {
        "day": day.isoformat(),
        "reading": fair.READING,
        "issues": len(files),
        "c_issues": len(files),
        "listed": listed,
        "left_out": sum(not has_both(cf) for cf in holding),
        "alert": sorted(alert),
        "rows": {
            region: {
                DAYS: [len(seen[region]), sum(seen[region].values())],
                **{c: [_number(v) for v in values] for c, values in sorted(by_class.items())},
            }
            for region, by_class in sorted(cells.items())
        },
    }


def _by_day(c_files: CFiles, through: date) -> dict[date, list[CFile]]:
    """The C files of the school days counted, through ``through``."""
    found: dict[date, list[CFile]] = {}
    for (day, _issue), cf in sorted(c_files.items()):
        if FIRST <= day <= through and truth.scored(day):
            found.setdefault(day, []).append(cf)
    return found


def board_days(c_files: CFiles, rows: Iterable[Row], through: date) -> list[Day]:
    """Every day's sums by the live boards' truth (``rows``: the trial's scored rows,
    :attr:`snowlight.competitor.trial_board.Result.rows`)."""
    did = {(r.day, r.issue, r.leaid): r.y for r in rows}

    def outcome(cf: CFile, row: CRow) -> int | None:
        return did.get((cf.day, cf.issue.value, row.leaid))

    days = (day_of(day, files, outcome) for day, files in _by_day(c_files, through).items())
    return [day for day in days if day is not None]


def fair_days(c_files: CFiles, choices: fair.Choices, through: date) -> dict[date, Day]:
    """Every day's sums by the fair choice, of the days the host still tells of."""
    found: dict[date, Day] = {}
    for day, files in _by_day(c_files, through).items():
        if not choices.takes(day):
            continue
        chosen, listed = choices.on(day)
        of = {
            leaid: int(chosen.closed[k])
            for leaid, k in choices.places.at.items()
            if chosen.take["fair"][k]
        }
        sums = day_of(day, files, _by_leaid(of), listed=listed)
        if sums is not None:
            found[day] = sums
    return found


def _by_leaid(did: Mapping[str, int]) -> Callable[[CFile, CRow], int | None]:
    return lambda _cf, row: did.get(row.leaid)


def merged(held: Mapping[date, Day], new: Mapping[date, Day]) -> list[Day]:
    """The fair choice's days, oldest first. One held stays, as a later run knows less of what was
    shown before it, but where the new sums know more (:func:`fair.knows_more`)."""
    found = dict(held)
    for day, item in new.items():
        if day not in held or fair.knows_more(held[day], item):
            found[day] = item
    return [found[day] for day in sorted(found)]


# --- the scores -----------------------------------------------------------------------------------


def _r(value: float) -> float:
    return round(float(value), 5)


def _parts(region: Mapping[str, Sequence[float]], klass: str | None) -> list[Floats]:
    return [
        np.array(region[c], dtype=np.float64) for c in CLASSES if c in region and klass in (None, c)
    ]


def _by_storm(
    days: Iterable[Day], storms: Mapping[tuple[str, str], str], klass: str | None = None
) -> dict[str, Floats]:
    """The sums (of one class) by storm, those with a scored row alone."""
    found: dict[str, Floats] = {}
    for item in days:
        for region, values in item["rows"].items():
            for part in _parts(values, klass):
                storm = storms[(region, item["day"])]
                found[storm] = found.get(storm, 0.0) + part
    return found


def _change(table: Floats, now: str, before: str, per: str) -> dict[str, Any]:
    """Both Brier scores, now's less before's (above 0: the levels made it worse) and its 90%
    range over whole storms (``None`` for one storm: :func:`fair.gap`)."""
    column = {name: table[:, at] for at, name in enumerate(SUMS)}
    total = float(np.sum(column[per]))
    gap = fair.gap("now", "before", {"now": column[now], "before": column[before]}, column[per], 0)
    return {
        "now": _r(np.sum(column[now]) / total),
        "before": _r(np.sum(column[before]) / total),
        "change": gap["brier"],
        "range": gap["range"],
    }


def scores(
    days: Sequence[Day], storms: Mapping[tuple[str, str], str], *, counts_only: bool = False
) -> dict[str, Any]:
    """One choice's counts over ``days``, what each floor still needs (``missing``), and, with
    every floor reached and not ``counts_only``, the measures."""
    clusters = _by_storm(days, storms)
    table = np.array([clusters[s] for s in sorted(clusters)]).reshape(len(clusters), len(SUMS))
    total = dict(zip(SUMS, table.sum(axis=0).tolist(), strict=True))
    district_days = np.zeros(2, dtype=np.int64)
    closing_dates = 0
    for item in days:
        that_day = np.zeros(2, dtype=np.int64)
        for values in item["rows"].values():
            that_day += np.array(values[DAYS], dtype=np.int64)
        district_days += that_day
        closing_dates += int(that_day[1] > 0)
    in_days, closed_days = district_days.tolist()
    found: dict[str, Any] = {
        "dates": sum(1 for item in days if item["rows"]),
        "rows": int(total["rows"]),
        "storms": len(clusters),
        "closing_storms": int(np.sum(table[:, SUMS.index("closed")] > 0)),
        "closed_days": closed_days,
        "open_days": in_days - closed_days,
        "closing_dates": closing_dates,
        "said50": int(total["said50"]),
        "left_out": sum(item["left_out"] for item in days),
    }
    found["missing"] = {k: need - found[k] for k, need in NEED.items() if found[k] < need}
    if counts_only or found["missing"]:
        return found
    return found | {
        "closed_share": _r(total["closed"] / total["rows"]),
        "mean": {side: _r(total[side] / total["rows"]) for side in ("now", "before")},
        "brier": _change(table, "error_now", "error_before", "rows"),
        "by_schools": _change(table, "schools_error_now", "schools_error_before", "schools"),
        "said50_closed": int(total["said50_closed"]),
    }


def classes(
    days: Sequence[Day], storms: Mapping[tuple[str, str], str], *, counts_only: bool
) -> dict[str, Any]:
    """Each class's rows and storms and, unless ``counts_only``, its share closed and its mean
    chance now and before."""
    found: dict[str, Any] = {}
    for klass in CLASSES:
        clusters = _by_storm(days, storms, klass)
        total = dict(zip(SUMS, sum(clusters.values(), np.zeros(len(SUMS))).tolist(), strict=True))
        found[klass] = {"rows": int(total["rows"]), "storms": len(clusters)}
        if clusters and not counts_only:
            found[klass] |= {
                "closed_share": _r(total["closed"] / total["rows"]),
                "now": _r(total["now"] / total["rows"]),
                "before": _r(total["before"] / total["rows"]),
            }
    return found


def verdict(found: Mapping[str, Any]) -> tuple[Verdict, list[str]]:
    """The rule on one choice's :func:`scores`: ``wait``, ``stay`` or ``back``, and what sends the
    levels back (``brier``: the change's range is wholly above 0; ``said50``: too few of the rows
    said at 50% closed)."""
    if found["missing"]:
        return "wait", []
    why = []
    low = found["brier"]["range"]
    if low is not None and low[0] > 0:
        why.append("brier")
    said, closed = found["said50"], found["said50_closed"]
    if said >= SAID_MIN and closed / said < SAID_SHARE:
        why.append("said50")
    return ("back" if why else "stay"), why


# --- the block ------------------------------------------------------------------------------------


def week_end(checked: date | None, today: date) -> date | None:
    """The newest Sunday before ``today`` whose weekdays are all over for the trial's rule
    (``checked``: its checked-through day); ``None`` before the end of the first week counted."""
    if checked is None:
        return None
    sunday = today - timedelta(days=today.isoweekday())
    while sunday - timedelta(days=2) > checked:
        sunday -= timedelta(days=7)
    return sunday if sunday > FIRST else None


def last_day(days: Iterable[Day], through: date) -> date | None:
    """The day the check ends on, once it is within ``through``: the :data:`LAST_DATES`-th date
    with a closing on the rows that decide, or :data:`LAST`."""
    closing = [
        date.fromisoformat(item["day"])
        for item in days
        if any(values[DAYS][1] for values in item["rows"].values())
    ]
    if len(closing) >= LAST_DATES:
        return min(sorted(closing)[LAST_DATES - 1], LAST)
    return LAST if through >= LAST else None


def other_than(decides: Choice) -> Choice:
    """The choice of rows that decides nothing."""
    return "board" if decides == "fair" else "fair"


def stands(held: Mapping[str, Any] | None, through: date, decides: Choice = DECIDES) -> bool:
    """Whether the block held is this week's already, or the last one."""
    return (
        held is not None
        and held["rule"] == RULE
        and held["decides"] == decides
        and (held["final"] is True or date.fromisoformat(held["through"]) >= through)
    )


def held_days(held: Mapping[str, Any] | None) -> dict[date, Day]:
    """The fair choice's days a held block keeps.

    Raises:
        ValueError: they do not read.
    """
    if held is None or held.get("rule") != RULE:
        return {}
    try:
        found = {date.fromisoformat(item["day"]): dict(item) for item in held["days"]}
        for item in found.values():
            _ = (*(int(item[k]) for k in ("reading", "issues", "c_issues", "left_out")),)
            _ = (item["listed"], list(item["alert"]))
            for values in item["rows"].values():
                widths = {c: len(v) for c, v in values.items()}
                if widths.pop(DAYS) != len(("all", "closed")) or any(
                    c not in CLASSES or n != len(SUMS) for c, n in widths.items()
                ):
                    raise ValueError("a region's sums are of another width")
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise ValueError(f"the levels' days do not read ({error!r})") from error
    return found


def block(
    by: Mapping[Choice, Sequence[Day]], through: date, decides: Choice = DECIDES
) -> dict[str, Any]:
    """The scoreboard's ``levels`` key from each choice's days, through a Sunday: the verdict of the
    rows that decide, and beside it the other choice's (``beside``), each by its own floors."""
    end = last_day(by[decides], through)
    last = through if end is None else end
    days = {name: [d for d in some if d["day"] <= last.isoformat()] for name, some in by.items()}
    # One set of storms for both choices: the days the same C files held a district on.
    both = [*days["board"], *days["fair"]]
    alert: dict[str, set[str]] = {}
    for item in both:
        alert.setdefault(item["day"], set()).update(item["alert"])
    storms = fair.storms_of([{"day": day, "alert": sorted(rs)} for day, rs in alert.items()])
    found: dict[str, dict[str, Any]] = {name: scores(d, storms) for name, d in days.items()}
    said, why = verdict(found[decides])
    other = other_than(decides)
    also, reasons = verdict(found[other])
    late = {
        name: [d for d in some if d["day"] > FIRST_WEEK_ENDS.isoformat()]
        for name, some in days.items()
    }
    return {
        "rule": RULE,
        "from": FIRST.isoformat(),
        "through": last.isoformat(),
        "final": end is not None,
        "decides": decides,
        "verdict": said,
        "why": why,
        "beside": {"rows": other, "verdict": also, "why": reasons},
        "need": dict(NEED),
        **found,
        "after_first_week": {
            name: scores(some, storms, counts_only=bool(found[name]["missing"]))
            for name, some in late.items()
        },
        "classes": classes(days["fair"], storms, counts_only=bool(found["fair"]["missing"])),
        "days": days["fair"],
    }


def made(  # noqa: PLR0913, PLR0917 - the block held, the trial's rows, the choice and the week
    held: Mapping[str, Any] | None,
    c_files: CFiles,
    rows: Iterable[Row],
    choices: fair.Choices,
    through: date,
    decides: Choice = DECIDES,
) -> dict[str, Any]:
    """The block of the week that ended on ``through``, with the days ``held`` keeps."""
    return block(
        {
            "board": board_days(c_files, rows, through),
            "fair": merged(held_days(held), fair_days(c_files, choices, through)),
        },
        through,
        decides,
    )


# --- the run's lines ------------------------------------------------------------------------------

LOOK: Final = (
    "look in the predict run's log too: a plausibility line there that says FAILS sends them back"
)
NAMES: Final[Mapping[str, str]] = {"board": "the boards' rows", "fair": "the fair choice"}


def _percent(share: float) -> str:
    return f"{100 * share:.0f}%"


def _counts(found: Mapping[str, Any]) -> str:
    return (
        f"{found['storms']} storms ({NEED['storms']} needed), {found['closed_days']} closings "
        f"({NEED['closed_days']} needed), {found['open_days']} open district-days "
        f"({NEED['open_days']} needed)"
    )


def _measures(found: Mapping[str, Any]) -> str:
    if "brier" not in found:
        return _counts(found)
    brier = found["brier"]
    low, high = brier["range"] or (float("nan"), float("nan"))
    return (
        f"Brier {brier['now']:.4f} now, {brier['before']:.4f} before, a change of "
        f"{brier['change']:+.4f} (90% by storm {low:+.4f} to {high:+.4f}); "
        f"{found['said50_closed']} of {found['said50']} said at 50% or more closed; "
        f"{found['rows']} rows, {found['storms']} storms, {found['closed_days']} closed and "
        f"{found['open_days']} open district-days"
    )


def beside(found: Mapping[str, Any]) -> tuple[Choice, Verdict, list[str]]:
    """The choice of rows that decides nothing, and what the rule says on it by its own floors."""
    other = found["beside"]
    return other["rows"], other["verdict"], list(other["why"])


def warns(found: Mapping[str, Any]) -> bool:
    """Whether a run says the first line as a warning: the rule sends the levels back."""
    return bool(found["verdict"] == "back")


REASONS: Final[Mapping[str, str]] = {
    "brier": "the change in Brier score is wholly above 0",
    "said50": f"fewer than {_percent(SAID_SHARE)} of those said at 50% or more closed",
}
"""What sends the levels back, in words."""


def _why(reasons: Iterable[str]) -> str:
    return " and ".join(REASONS[name] for name in reasons)


ANSWERS: Final[Mapping[Verdict, str]] = {"wait": "WAIT", "stay": "STAY", "back": "GO BACK"}


def _answer(said: Verdict, reasons: Sequence[str]) -> str:
    return f"{ANSWERS[said]} ({_why(reasons)})" if reasons else ANSWERS[said]


def _beside(found: Mapping[str, Any]) -> str:
    """The other rows' answer, right after the verdict and its weeks."""
    name, said, reasons = beside(found)
    if said == found["verdict"]:
        return f", and by {NAMES[name]} too"
    return f", but by {NAMES[name]} {_answer(said, reasons)}, which decides nothing"


def _then(found: Mapping[str, Any]) -> str:
    """What follows from the verdict of the rows that decide."""
    if found["verdict"] == "back":
        return "the levels go back"
    if found["verdict"] == "stay" or found["final"]:
        return "the levels stay"
    return "nothing is decided yet"


def parted(found: Mapping[str, Any]) -> str | None:
    """The line a run warns with where the two choices of districts give another verdict, ``wait``
    among them; ``None`` where they give the same."""
    name, said, reasons = beside(found)
    if said == found["verdict"]:
        return None
    return (
        f"the two choices of districts differ: {NAMES[found['decides']]} "
        f"{_answer(found['verdict'], found['why'])}, {NAMES[name]} {_answer(said, reasons)}. "
        f"The first one decides: {_then(found)}"
    )


def first_line(found: Mapping[str, Any]) -> str:
    """The one line that says whether the levels of Dec 22 stay, and what the rows that do not
    decide say."""
    decided = found[found["decides"]]
    of = f"{'the last time, ' if found['final'] else ''}through {found['through']}"
    if found["verdict"] == "wait":
        return f"WAIT ({of}){_beside(found)}: {_counts(decided)}; {_then(found)}; {LOOK}"
    if found["verdict"] == "stay":
        return f"STAY ({of}){_beside(found)}: {_measures(decided)}; {LOOK}"
    return (
        f"GO BACK ({of}){_beside(found)}: {_why(found['why'])}. {_measures(decided)}. The three "
        f'edits: docs/predict.md, "Going back: how to read it and what to do"'
    )


def more_lines(found: Mapping[str, Any]) -> list[str]:
    """What stands beside the verdict and decides nothing."""
    other, also, _ = beside(found)
    late = found["after_first_week"]
    said = []
    for name in CLASSES:
        of = found["classes"][name]
        text = f"{name} {of['rows']} rows, {of['storms']} storms"
        if "now" in of:
            text += (
                f", {_percent(of['closed_share'])} closed, said {_percent(of['now'])} now and "
                f"{_percent(of['before'])} before"
            )
        said.append(text)
    lines = [
        f"beside it, {NAMES[other]}, {ANSWERS[also]}: {_measures(found[other])}",
        f"beside it, without {found['from']} to {FIRST_WEEK_ENDS}: "
        + "; ".join(f"{NAMES[name]}: {_measures(late[name])}" for name in ("fair", "board")),
        f"beside it, by class on {NAMES['fair']}: {'; '.join(said)}",
    ]
    if left := found[found["decides"]]["left_out"]:
        lines.append(f"{left} issues left out: their C files do not say both chances")
    return lines

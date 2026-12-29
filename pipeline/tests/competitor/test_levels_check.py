"""The weekly check of the levels of Dec 22, 2026 (docs/predict.md, "Going back: how it is
counted"), on made-up C files and outcomes: no real district, school, chance or day."""

import json
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Final

import numpy as np
import pytest

from competitor import test_places_truth as fixtures
from competitor.test_live_truth import LEAIDS, A, B, NoVersions, over, read_on, showing
from competitor.test_pass import _world, _zips
from snowlight.competitor import (
    cli,
    fair,
    leadtime,
    levels_check,
    pairs,
    trial_board,
    trial_issue,
    truth,
)
from snowlight.competitor.pairs import Issue
from snowlight.competitor.trial_issue import CFile, CRow
from snowlight.competitor.trial_score import Row
from snowlight.live.publishers import DirPublisher
from snowlight.predict import anchor
from snowlight.predict.config import PredictConfig
from snowlight.predict.geography import REGION_OF
from snowlight.schemas.vocab import Status

MON: Final = date(2027, 1, 4)
SUNDAY: Final = date(2027, 1, 10)
FAR: Final = date(2027, 3, 28)  # a Sunday before the check's last day
SHUT = [(300, Status.CLOSED)]
type Files = dict[tuple[date, str], CFile]


@dataclass(frozen=True)
class Said:
    """One made-up district on a day, at both issues: what it did (``None``: unknown) and its
    chance now and before, in whole percent."""

    leaid: str
    state: str
    day: date
    y: int | None
    now: int = 45
    before: int = 20
    warning: int = 0
    schools: int = 1
    klass: str = ""


def file_of(day: date, issue: Issue, rows: Iterable[CRow], morning: int | None = 1) -> CFile:
    moment = pairs.issued_at(day, issue)
    return CFile(
        day=day,
        issue=issue,
        issued_at=moment,
        predictions_at=trial_issue.zulu(moment - timedelta(minutes=23)),
        cycle=moment - timedelta(hours=3),
        pair_cycle=moment - timedelta(hours=2),
        directory=fixtures._directory().stamp(),
        model="m",
        morning=morning,
        fit=None,
        served="A",
        rows=tuple(rows),
    )


def files_of(said: Iterable[Said]) -> tuple[Files, list[Row]]:
    """Both issues' C files of these districts, and the trial's rows with an outcome."""
    by_day: dict[date, list[Said]] = {}
    for one in said:
        by_day.setdefault(one.day, []).append(one)
    files: Files = {}
    rows: list[Row] = []
    for day, ones in by_day.items():
        for issue in Issue:
            made = [
                CRow(
                    k,
                    s.leaid,
                    s.state,
                    s.schools,
                    a=s.now,
                    c=50,
                    c_job=50,
                    snow=300,
                    ice=0,
                    warning=s.warning,
                    a_read=s.before,
                    klass=s.klass,
                )
                for k, s in enumerate(ones)
            ]
            files[(day, issue.value)] = file_of(day, issue, made)
            rows += [
                Row(
                    s.leaid, s.state, REGION_OF[s.state], day, issue.value, float(s.schools), s.y,
                    s.now / 100, 0.5,
                )
                for s in ones
                if s.y is not None
            ]  # fmt: skip
    return files, rows


def storm(state: str, day: date, closed: int, opened: int, **chance: Any) -> list[Said]:
    """A day's districts of one state: the first ``closed`` closed, the rest open."""
    return [
        Said(f"{state}{k:05d}", state, day, int(k < closed), **chance)
        for k in range(closed + opened)
    ]


def block(
    said: Iterable[Said], through: date = FAR, decides: levels_check.Choice = levels_check.DECIDES
) -> dict[str, Any]:
    """The block with these districts chosen both ways."""
    said = list(said)
    return two(said, said, through, decides)


def two(
    fair_rows: Iterable[Said],
    board_rows: Iterable[Said],
    through: date = FAR,
    decides: levels_check.Choice = levels_check.DECIDES,
) -> dict[str, Any]:
    """The block with these districts by the fair choice and those by the boards' own."""
    by: dict[levels_check.Choice, list[levels_check.Day]] = {
        "board": levels_check.board_days(*files_of(board_rows), through),
        "fair": levels_check.board_days(*files_of(fair_rows), through),
    }
    return levels_check.block(by, through, decides)


JAN_12: Final = date(2027, 1, 12)
JAN_14: Final = date(2027, 1, 14)
STATES: Final = (("NY", JAN_12), ("MN", JAN_12), ("NY", JAN_14))


def season(closed: Sequence[int] = (10, 10, 10), opened: Sequence[int] = (34, 33, 33), **chance: int) -> list[Said]:  # fmt: skip # noqa: E501
    """Three storms that reach each floor exactly: 30 closed and 100 open district-days."""
    return [
        s
        for (state, day), c, o in zip(STATES, closed, opened, strict=True)
        for s in storm(state, day, c, o, **chance)
    ]


def good() -> list[Said]:
    """:func:`season` at chances the change made better: the levels stay."""
    return [replace(s, now=60 if s.y else 12, before=30 if s.y else 10) for s in season()]


def short() -> list[Said]:
    """:func:`season` one closing short of its floor: the check waits."""
    return season(closed=(10, 10, 9))


def measured(found: Mapping[str, Any]) -> bool:
    """Whether anything but a count is said, the kept sums aside."""
    text = json.dumps({k: v for k, v in found.items() if k != "days"})
    return any(name in text for name in ('"brier"', "closed_share", '"mean"', "said50_closed"))


# --- the verdict ----------------------------------------------------------------------------------


def test_nothing_is_decided_or_scored_below_each_floor_in_turn() -> None:
    whole = block(season())
    assert whole["board"]["missing"] == {}
    assert whole["verdict"] != "wait"
    assert measured(whole)
    storms_of_two = [
        replace(s, leaid=f"9{s.leaid}", day=JAN_12) if s.day == JAN_14 else s for s in season()
    ]
    for said, missing in (
        (storms_of_two, {"storms": 1}),
        (season(closed=(10, 10, 9)), {"closed_days": 1}),
        (season(opened=(34, 33, 32)), {"open_days": 1}),
    ):
        found = block(said)
        assert found["board"]["missing"] == missing
        assert found["fair"]["missing"] == missing
        assert (found["verdict"], found["why"]) == ("wait", [])
        assert not measured(found)
        line = levels_check.first_line(found)
        assert line.startswith("WAIT (through 2027-03-28), and by the boards' rows too: ")
        assert "nothing is decided yet" in line
        assert "Brier" not in " ".join([line, *levels_check.more_lines(found)])


def test_the_levels_go_back_when_the_change_in_brier_is_wholly_above_0() -> None:
    # 45% where 20% was said and 23% closed: worse in every storm, and nobody was told 50%.
    found = block(season(now=45, before=20))
    assert found["board"]["said50"] == 0
    assert found["board"]["brier"]["range"][0] > 0
    assert (found["verdict"], found["why"]) == ("back", ["brier"])
    line = levels_check.first_line(found)
    said = "GO BACK (through 2027-03-28), and by the boards' rows too: the change in Brier score is"
    assert line.startswith(said)
    assert levels_check.warns(found)
    assert 'docs/predict.md, "Going back: how to read it and what to do"' in line
    # Worse in two storms and far better in the third: the range holds 0, and they stay.
    mixed = [
        *storm("NY", JAN_12, 1, 34),
        *storm("MN", JAN_12, 1, 33),
        *storm("NY", JAN_14, 28, 33, now=49, before=1),
    ]
    found = block(mixed)
    low, high = found["board"]["brier"]["range"]
    assert low < 0 < high
    assert found["verdict"] == "stay"


def test_the_levels_go_back_when_too_few_of_those_said_at_50_closed() -> None:
    # The Brier score is better by far; what was said at 50% or more is counted by issue.
    def said(right: int, wrong: int) -> list[Said]:
        quiet = season(now=10, before=11)
        shut = [s for s in quiet if s.y == 1]
        others = [s for s in quiet if s.y == 0]
        for k in range(right):
            shut[k] = replace(shut[k], now=50, before=10)
        for k in range(wrong):
            others[k] = replace(others[k], now=50, before=49)
        return [*shut, *others]

    found = block(said(6, 4))  # 12 of 20
    assert (found["board"]["said50"], found["board"]["said50_closed"]) == (20, 12)
    assert found["board"]["brier"]["change"] < 0
    assert (found["verdict"], found["why"]) == ("back", ["said50"])
    assert "fewer than 70% of those said at 50% or more closed" in levels_check.first_line(found)
    # 14 of 20 is 70%, not fewer; and 18 said are too few to count, whatever they did.
    assert block(said(7, 3))["verdict"] == "stay"
    few = block(said(1, 8))
    assert (few["board"]["said50"], few["board"]["said50_closed"]) == (18, 2)
    assert few["verdict"] == "stay"


def test_the_levels_stay_when_they_score_better() -> None:
    found = block(good())
    assert found["board"]["brier"]["range"][1] < 0
    assert (found["verdict"], found["why"]) == ("stay", [])
    line = levels_check.first_line(found)
    assert line.startswith("STAY (through 2027-03-28), and by the boards' rows too: Brier ")
    assert not levels_check.warns(found)
    assert "60 of 60 said at 50% or more closed" in line
    # The rule's third reason is in another log: the line says so.
    assert "a plausibility line there that says FAILS sends them back" in line


def test_the_fair_choice_decides_by_its_own_floors() -> None:
    # The lead's ruling of Dec 25, 2026 (docs/predict.md, under "Going back: how it is counted").
    assert levels_check.DECIDES == "fair"
    # The boards' rows are past every floor and the fair ones a closing short: nothing is decided,
    # and what the boards' rows say stands beside it with its scores.
    found = two(short(), good())
    assert (found["decides"], found["verdict"], found["why"]) == ("fair", "wait", [])
    assert found["fair"]["missing"] == {"closed_days": 1}
    assert found["beside"] == {"rows": "board", "verdict": "stay", "why": []}
    assert "brier" in found["board"]
    assert "brier" not in found["fair"]
    # Each choice's part without the first week, and the fair choice's by class, wait with it.
    assert "brier" in found["after_first_week"]["board"]
    assert "brier" not in found["after_first_week"]["fair"]
    assert not any("now" in of for of in found["classes"].values())
    # The other way round the fair rows decide, and the boards' say counts alone.
    found = two(good(), short())
    assert found["verdict"] == "stay"
    assert found["beside"] == {"rows": "board", "verdict": "wait", "why": []}
    assert "brier" not in found["board"]
    assert "brier" not in found["after_first_week"]["board"]
    assert "now" in found["classes"]["advisory"]
    # The last day is the 30th date with a closing on the fair rows, whatever the others hold.
    dates = [d for d in (MON + timedelta(days=k) for k in range(80)) if truth.scored(d)][:31]
    every = [s for d in dates for s in storm("NY", d, 1, 4)]
    fewer = [s for s in every if s.day != dates[2]]
    assert two(every, fewer)["through"] == dates[29].isoformat()
    assert two(fewer, every)["through"] == dates[30].isoformat()


WAYS: Final = {
    "wait": (short, "WAIT"),
    "stay": (good, "STAY"),
    "back": (season, "GO BACK (the change in Brier score is wholly above 0)"),
}
"""Rows for each verdict, and how the lines name it."""


@pytest.mark.parametrize("beside", WAYS)
@pytest.mark.parametrize("decides", WAYS)
def test_the_run_warns_wherever_the_two_choices_differ(decides: str, beside: str) -> None:
    (ours, name), (theirs, other) = WAYS[decides], WAYS[beside]
    found = two(ours(), theirs())
    assert found["verdict"] == decides
    assert levels_check.beside(found) == ("board", beside, ["brier"] if beside == "back" else [])
    line, parted = levels_check.first_line(found), levels_check.parted(found)
    # The first line is a warning for the fair choice's verdict to go back and for nothing else.
    assert levels_check.warns(found) == (decides == "back")
    start = f"{name.partition(' (')[0]} (through 2027-03-28)"
    also = f"beside it, the boards' rows, {other.partition(' (')[0]}: "
    assert levels_check.more_lines(found)[0].startswith(also)
    if decides == beside:
        assert line.startswith(f"{start}, and by the boards' rows too: ")
        assert parted is None
        return
    assert line.startswith(f"{start}, but by the boards' rows {other}, which decides nothing: ")
    then = {
        "wait": "nothing is decided yet",
        "stay": "the levels stay",
        "back": "the levels go back",
    }
    assert parted == (
        f"the two choices of districts differ: the fair choice {name}, the boards' rows {other}. "
        f"The first one decides: {then[decides]}"
    )


def test_the_boards_rows_can_stay_where_the_fair_ones_go_back() -> None:
    # Why the fair choice decides: the boards' rows hold nearly every closing and few open days.
    # The same 48 closings beside 104 open districts, and beside 576 by the fair choice.
    def rows(opened: int) -> list[Said]:
        days = [("NY", JAN_12), ("MN", JAN_12), ("NY", JAN_14), ("MN", JAN_14)]
        return [s for at, on in days for s in storm(at, on, 12, opened, now=25, before=10)]

    found = two(rows(144), rows(26))
    assert (found["verdict"], found["why"]) == ("back", ["brier"])
    assert levels_check.beside(found) == ("board", "stay", [])


def test_the_line_to_go_back_leads_to_the_levels_it_puts_back() -> None:
    found = block(season())
    named = levels_check.first_line(found).split('docs/predict.md, "')[1].rstrip('"')
    docs = Path(__file__).resolve().parents[3] / "docs" / "predict.md"
    said = " ".join(docs.read_text(encoding="utf-8").split())
    assert said.count(f"**{named} (") == 1
    steps = said.split(f"**{named} (")[1]
    before: Any = PredictConfig.load().live_score["earlier_levels"]
    for klass in ("advisory", "warning"):
        level = before[klass]
        values = f"target: {level['target']:.2f}, alpha_mean: {level['alpha_mean']}, "
        assert f"`{klass}: {{{values}alpha_sd: {level['alpha_sd']:.2f}}}`" in steps


# --- the rows -------------------------------------------------------------------------------------


def test_missouri_and_the_days_before_jan_4_are_left_out() -> None:
    # Kentucky and Missouri share a region: Missouri's Wednesday would make one storm of two.
    base = [*season(), *storm("KY", JAN_12, 2, 3), *storm("KY", JAN_14, 2, 3)]
    want = block(base)
    wednesday = date(2027, 1, 13)
    more = [
        *base,
        *storm("MO", JAN_12, 9, 0, now=99, before=1),
        *storm("MO", wednesday, 9, 0, now=99, before=1),
        *storm("NY", date(2026, 12, 17), 30, 100, now=99, before=1),
        *storm("NY", date(2026, 12, 23), 30, 100, now=99, before=1),
        *storm("NY", date(2027, 1, 1), 30, 100, now=99, before=1),
        *storm("NY", FAR + timedelta(days=1), 30, 100, now=99, before=1),  # past the week
    ]
    assert block(more) == want
    assert want["board"]["storms"] == 5
    assert want["from"] == "2027-01-04"


def test_a_c_file_without_both_chances_is_left_out_on_both_sides() -> None:
    base = season()
    want = block(base)
    day = date(2027, 1, 20)
    files, rows = files_of([*base, *storm("NY", day, 30, 0, now=1, before=99)])
    # One stored as every C file was before Dec 22, and one of a file made before the evening phase.
    body = json.loads(trial_issue.to_bytes(files[(day, "evening")]))
    body["columns"] = body["columns"][:-2]
    body["districts"] = [row[:-2] for row in body["districts"]]
    old = trial_issue.from_bytes(json.dumps(body).encode())
    assert not old.has_reads
    assert [r.a_read for r in old.rows] == [r.a for r in old.rows]
    files[(day, "evening")] = old
    files[(day, "morning")] = replace(files[(day, "morning")], morning=None)
    days = levels_check.board_days(files, rows, FAR)
    found = levels_check.block({"board": days, "fair": days}, FAR)
    assert found["board"]["left_out"] == 2
    assert found["board"] | {"left_out": 0} == want["board"]
    assert levels_check.more_lines(found)[-1].startswith("2 issues left out")
    # A stored file of today's says both.
    again = trial_issue.from_bytes(trial_issue.to_bytes(files_of(base)[0][(JAN_12, "morning")]))
    assert levels_check.has_both(again)


def test_the_rows_of_cold_warning_days_are_left_out_where_the_file_says_so() -> None:
    warm = [
        *storm("NY", JAN_12, 5, 5, now=57, before=45, warning=1),
        *storm("MN", JAN_12, 1, 9, now=25, before=10),
    ]
    cold = storm("IL", JAN_12, 24, 0, now=80, before=10)
    # Made before the rows said their class: a chance over the one before reads as an advisory's.
    assert block([*warm, *cold])["classes"]["advisory"]["rows"] == 2 * (10 + 24)
    said = [
        *(replace(s, klass="warning" if s.warning else "advisory") for s in warm),
        *(replace(s, klass="cold") for s in cold),
    ]
    assert block(said) == block(warm)
    assert block(said)["classes"]["cold"]["rows"] == 0
    # The class the file says is the row's, whatever its chances.
    same = [replace(s, klass="advisory", now=10, before=10) for s in warm[10:]]
    assert {k: v["rows"] for k, v in block(same)["classes"].items()} == {
        "advisory": 2 * 10,
        "cold": 0,
        "warning": 0,
    }


def test_a_day_s_class_is_read_from_the_c_file() -> None:
    said = [
        *storm("NY", JAN_12, 5, 5, now=57, before=45, warning=1),
        *storm("MN", JAN_12, 1, 9, now=25, before=10),
        *storm("WI", JAN_12, 0, 4, now=10, before=10),
        *storm("KY", JAN_12, 24, 0, now=25, before=10),
        *storm("KY", JAN_14, 0, 82, now=25, before=10),
    ]
    found = block(said)["classes"]
    assert found == {
        "advisory": {"rows": 232, "storms": 3, "closed_share": 0.21552, "now": 0.25, "before": 0.1},
        "warning": {"rows": 20, "storms": 1, "closed_share": 0.5, "now": 0.57, "before": 0.45},
        "cold": {"rows": 8, "storms": 1, "closed_share": 0.0, "now": 0.1, "before": 0.1},
    }
    line = levels_check.more_lines(block(said))[2]
    assert "warning 20 rows, 1 storms, 50% closed, said 57% now and 45% before" in line


def test_one_storm_gives_no_range(monkeypatch: pytest.MonkeyPatch) -> None:
    said = storm("NY", JAN_12, 30, 100)
    assert "brier" not in block(said)["board"]
    monkeypatch.setattr(levels_check, "NEED", {**levels_check.NEED, "storms": 1})
    found = block(said)
    assert found["board"]["brier"]["change"] > 0
    assert found["board"]["brier"]["range"] is None
    assert found["verdict"] == "stay"  # nothing says how sure that change is


def test_the_measures_are_those_of_the_rows_one_by_one() -> None:
    rng = np.random.default_rng(20270104)
    states = ("NY", "MA", "MN", "WI", "KY", "OH", "CO")
    days = [date(2027, 1, 5), date(2027, 1, 6), date(2027, 1, 8), date(2027, 1, 11), JAN_14]
    said = [
        Said(
            f"{state}{k:05d}", state, day,
            None if (draw := rng.random()) < 0.1 else int(draw < 0.45),
            int(rng.integers(1, 100)), int(rng.integers(1, 100)), int(rng.random() < 0.4),
            int(rng.integers(1, 9)),
        )
        for state in states
        for day in days
        if rng.random() < 0.7
        for k in range(12)
    ]  # fmt: skip
    found = block(said)["board"]
    known = [s for s in said if s.y is not None]
    y = np.array([s.y for s in known], dtype=np.float64)
    now, before = (np.array([getattr(s, n) for s in known]) / 100 for n in ("now", "before"))
    w = np.array([s.schools for s in known], dtype=np.float64)
    assert found["rows"] == 2 * len(known)  # both issues
    assert (found["closed_days"], found["open_days"]) == (int(y.sum()), int((1 - y).sum()))
    assert found["dates"] == len({s.day for s in known})
    assert found["closing_dates"] == len({s.day for s in known if s.y})
    assert found["said50"] == 2 * int(np.sum(now >= 0.5))
    assert found["said50_closed"] == 2 * int(np.sum((now >= 0.5) * y))
    for name, weight in (("brier", np.ones(len(known))), ("by_schools", w)):
        for side, p in (("now", now), ("before", before)):
            brier = float(np.average((p - y) ** 2, weights=weight))
            assert found[name][side] == pytest.approx(brier, abs=1e-5)
        change = found[name]["now"] - found[name]["before"]
        assert found[name]["change"] == pytest.approx(change, abs=2e-5)
        low, high = found[name]["range"]
        assert low < found[name]["change"] < high
    # A storm is a region's days at most one apart: Jan 5 and 6 are one, Jan 8 and 11 are two.
    held = {(REGION_OF[s.state], s.day) for s in said}
    scored = {(REGION_OF[s.state], s.day) for s in known}
    firsts = {(r, d) for r, d in held if (r, d - timedelta(days=1)) not in held}
    assert found["storms"] == len(
        {(r, d if (r, d) in firsts else d - timedelta(days=1)) for r, d in scored}
    )
    # Read only: the same without the first week.
    late = [s for s in said if s.day > date(2027, 1, 8)]
    assert block(said)["after_first_week"]["board"]["rows"] == block(late)["board"]["rows"]


def test_a_fair_day_held_gives_way_only_to_sums_that_know_more() -> None:
    held = {"day": JAN_12.isoformat(), "issues": 2, "c_issues": 2, "listed": False}
    held |= {"reading": fair.READING, "mark": "held"}
    new = held | {"mark": "new"}
    for change, want in (
        ({}, "held"),  # a later run knows no more, and less of what was shown before the day
        ({"issues": 1, "c_issues": 1, "listed": True}, "held"),
        ({"listed": True}, "new"),  # the list of districts read that morning came
        ({"reading": fair.READING + 1}, "new"),
    ):
        found = levels_check.merged({JAN_12: held}, {JAN_12: new | change, MON: new})
        assert [day["mark"] for day in found] == ["new", want]
    one = held | {"issues": 1, "c_issues": 1}
    assert levels_check.merged({JAN_12: one}, {JAN_12: new}) == [new]


# --- when -----------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("checked", "today", "want"),
    [
        (None, date(2027, 1, 11), None),
        (date(2027, 1, 8), SUNDAY, None),  # the week is not over yet
        (date(2027, 1, 8), date(2027, 1, 11), SUNDAY),
        (date(2027, 1, 7), date(2027, 1, 11), None),  # Friday still waits
        (date(2027, 1, 14), date(2027, 1, 15), SUNDAY),
        (date(2027, 1, 14), date(2027, 1, 18), SUNDAY),
        (date(2027, 1, 15), date(2027, 1, 18), date(2027, 1, 17)),
        (date(2026, 12, 23), date(2026, 12, 28), None),
    ],
)
def test_a_week_counts_when_all_its_school_days_are_over(
    checked: date | None, today: date, want: date | None
) -> None:
    assert levels_check.week_end(checked, today) == want


def test_the_check_ends_on_its_30th_date_with_a_closing_or_on_apr_1() -> None:
    weekdays = [MON + timedelta(days=d) for d in range(90) if (MON + timedelta(days=d)).weekday() < 5]  # fmt: skip # noqa: E501
    open_day = weekdays[3]
    scored = [d for d in weekdays if truth.scored(d)][:33]
    said = [s for d in scored for s in storm("NY", d, int(d != open_day), 4, now=60, before=20)]
    found = block(said)
    assert (found["final"], found["through"]) == (True, scored[30].isoformat())
    assert found["board"]["closing_dates"] == 30
    assert found["board"]["dates"] == 31  # nothing after it is counted
    assert max(d["day"] for d in found["days"]) == found["through"]
    # On Apr 1, whatever was counted; a floor still short then leaves the levels where they are.
    after = date(2027, 4, 4)
    found = block([*storm("NY", JAN_12, 1, 1), *storm("NY", date(2027, 4, 2), 1, 1)], after)
    assert (found["final"], found["through"], found["verdict"]) == (True, "2027-04-01", "wait")
    assert found["board"]["dates"] == 1
    assert "WAIT (the last time, through 2027-04-01)" in levels_check.first_line(found)
    assert "the levels stay" in levels_check.first_line(found)
    # And then it stands for good.
    assert levels_check.stands(found, date(2027, 6, 6))
    other: levels_check.Choice = "fair" if levels_check.DECIDES == "board" else "board"
    assert not levels_check.stands(found, after, other)
    assert not levels_check.stands(found | {"rule": 0}, after)


# --- in the score run -----------------------------------------------------------------------------

WEEK: Final = [MON + timedelta(days=d) for d in range(5)]
LISTS = fair.Lists({"gray-made": frozenset({LEAIDS[A]})}, 2026)


def shown(days: Mapping[date, Sequence[int]]) -> dict[date, Any]:
    """Each day's timeline: these districts' schools closed."""
    schools = {A: (4, 5), B: (0, 1, 2)}
    return {day: showing(day, {s: SHUT for k in ks for s in schools[k]}) for day, ks in days.items()}  # fmt: skip # noqa: E501


def on_host(store: DirPublisher, days: Sequence[date], alert: Sequence[date]) -> None:
    """Both issues' C files of every day, listed in the trial's index: districts A and B on the
    days of ``alert`` and none on the others."""
    index = trial_issue.index_of(store.read(trial_issue.INDEX_KEY))
    made: dict[str, bytes] = {}
    for day in days:
        for issue in Issue:
            rows = [
                CRow(k, LEAIDS[k], state, w, now, 50, 50, 300, 0, 0, before)
                for k, state, w, now, before in ((A, "MN", 2, 60, 30), (B, "NY", 3, 25, 10))
                if day in alert
            ]
            key = trial_issue.key_of(day, issue)
            made[key] = trial_issue.to_bytes(file_of(day, issue, rows))
            index.made[(day.isoformat(), issue.value)] = {
                "day": day.isoformat(),
                "issue": issue.value,
                "key": key,
                "districts": len(rows),
            }
    now = datetime(2027, 1, 11, 12, tzinfo=UTC)
    store.write({**made, trial_issue.INDEX_KEY: index.to_bytes(now)})


def score(
    store: DirPublisher, days: cli.LiveDays, alert: Sequence[date], now: str
) -> tuple[cli.Scored, dict[str, Any]]:
    """One score run at ``now``, written to ``store``, and its scoreboard as published."""
    world = _world(fixtures._predictions())
    zips = _zips(world)
    base = [cli.pair_for(world, zips, date(2026, 12, 8), issue) for issue in Issue]
    found = [replace(p, day=d, issued_at=pairs.issued_at(d, p.issue)) for d in alert for p in base]
    at = datetime.fromisoformat(now)
    held = {m: store.read(pairs.kept_key(m)) for m in cli.kept_months(cli.LAUNCH, at.date())}
    done = cli.score_days(
        store,
        found,
        cli.with_kept(days, held, world.directory),
        world.directory,
        zips,
        world.zctas,
        held,
        None,
        NoVersions(),
        at,
    )
    store.write(done.files)
    return done, json.loads(store.read(pairs.SCOREBOARD_KEY) or b"{}")


@pytest.fixture
def served(monkeypatch: pytest.MonkeyPatch) -> None:
    """The levels of Dec 22 served, whatever the committed config serves, and the made-up lists."""
    monkeypatch.setattr(anchor, "earlier_priors", lambda _config: {})
    monkeypatch.setattr(fair.Lists, "load", lambda: LISTS)
    monkeypatch.setattr(cli.levels_scored, "__defaults__", (lambda: LISTS,))
    monkeypatch.setattr(cli.levels_key, "__defaults__", (lambda: LISTS,))


JANUARY: Final = {
    MON: [A, B],
    WEEK[1]: [A, B],
    WEEK[2]: [],
    WEEK[3]: [B],
    WEEK[4]: [A],
}
"""Who closed on each day of the first week. A is on a past list; B is not, so the fair choice
takes it from the day after its first closing."""


def january(
    now: str,
    closed: Mapping[date, Sequence[int]] = JANUARY,
    listed: Iterable[date] | None = None,
) -> cli.LiveDays:
    reads = read_on(*((day, LEAIDS) for day in closed))
    timelines = shown(closed)
    listed = [d for d, ks in closed.items() if ks] if listed is None else listed
    return over({d: t for d, t in timelines.items() if closed[d]}, reads, now, listed)


ON_JAN_9: Final = "2027-01-09T12:41:00Z"
ON_JAN_11: Final = "2027-01-11T12:41:00Z"


@pytest.mark.usefixtures("served")
def test_the_run_says_it_from_jan_11_and_changes_no_other_key(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store = DirPublisher(tmp_path / "with")
    on_host(store, WEEK, WEEK)
    _, board = score(store, january(ON_JAN_9), WEEK, ON_JAN_9)
    assert "levels" not in board  # the week is not over: nothing is said of it
    assert "competitor: levels: no week checked yet; the first" in capsys.readouterr().out
    done, board = score(store, january(ON_JAN_11), WEEK, ON_JAN_11)
    found = board["levels"]
    assert (found["through"], found["verdict"], found["final"]) == ("2027-01-10", "wait", False)
    # A closed on three days and was open on two, B the same; every day at both issues.
    counts = {k: found["board"][k] for k in ("rows", "closed_days", "open_days", "storms")}
    assert counts == {"rows": 20, "closed_days": 6, "open_days": 4, "storms": 2}
    assert found["board"]["said50"] == 10
    # The fair choice takes B from Tuesday on: it was on no list, and the map had not shown it.
    counts = {k: found["fair"][k] for k in ("rows", "closed_days", "open_days")}
    assert counts == {"rows": 18, "closed_days": 5, "open_days": 4}
    assert [d["day"] for d in found["days"]] == [d.isoformat() for d in WEEK]
    # No district, school or ZIP code, and no score while a floor is short.
    text = json.dumps(found)
    assert not any(name in text for name in (*LEAIDS, "10001", "55401", "leaid", '"MN"'))
    assert not measured(found)
    out = capsys.readouterr().out
    assert (
        "competitor: levels: WAIT (through 2027-01-10), and by the boards' rows too: 2 storms (3 "
        "needed), 5 closings (30 needed), 4 open district-days (100 needed); nothing is decided "
        "yet; look in the predict run's log too"
    ) in out
    assert "::warning::competitor: levels" not in out
    # Every other key is byte for byte what it is without this one.
    other = DirPublisher(tmp_path / "without")
    on_host(other, WEEK, WEEK)
    monkeypatch.setattr(cli, "levels_key", lambda *_given: None)
    score(other, january(ON_JAN_9), WEEK, ON_JAN_9)
    plain, _ = score(other, january(ON_JAN_11), WEEK, ON_JAN_11)

    def keys(scored: cli.Scored) -> dict[str, bytes]:
        body = json.loads(scored.scoreboard)
        return {k: json.dumps(v, sort_keys=True).encode() for k, v in body.items()}

    assert keys(done).keys() - keys(plain).keys() == {"levels"}
    assert {k: v for k, v in keys(done).items() if k != "levels"} == keys(plain)
    others = {k: v for k, v in done.files.items() if k != pairs.SCOREBOARD_KEY}
    assert set(others) == set(plain.files) - {pairs.SCOREBOARD_KEY}
    assert all(plain.files[k] == v for k, v in others.items() if k != leadtime.KEY)


@pytest.mark.usefixtures("served")
def test_the_answer_moves_once_a_week_and_keeps_the_days_the_host_lets_go_of(
    tmp_path: Path,
) -> None:
    store = DirPublisher(tmp_path)
    on_host(store, WEEK, WEEK)
    _, first = score(store, january(ON_JAN_11), WEEK, ON_JAN_11)
    # On Wednesday B's closing on Monday is gone from the host: the week's answer stands.
    wednesday = "2027-01-13T12:41:00Z"
    later = {**JANUARY, MON: [A]}
    done, board = score(store, january(wednesday, later), WEEK, wednesday)
    assert board["levels"] == first["levels"]
    assert done.board["trial"]["closed_district_days"] == 5
    # The next week is scored with the first one's days, whatever the host still tells of them.
    second = [MON + timedelta(days=d) for d in range(7, 12)]
    on_host(store, second, [second[0]])
    closed = {**JANUARY, **{d: [] for d in second}, second[0]: [A, B]}
    on = "2027-01-18T12:41:00Z"
    days = january(on, closed, listed=[second[0]])
    assert set(WEEK) <= days.gone
    _, board = score(store, days, [*WEEK, second[0]], on)
    found = board["levels"]
    assert found["through"] == "2027-01-17"
    assert found["days"][:5] == first["levels"]["days"]
    assert found["days"][5]["day"] == "2027-01-11"
    # The boards' rows are read again, so B's Monday is gone from them; the fair days are kept.
    assert found["board"]["rows"] == first["levels"]["board"]["rows"] - 2 + 4
    assert found["fair"]["rows"] == first["levels"]["fair"]["rows"] + 2  # B: shown on no day listed
    # The same days read back from the published key.
    assert list(levels_check.held_days(found)) == [*WEEK, second[0]]
    with pytest.raises(ValueError, match="do not read"):
        levels_check.held_days({**found, "days": [{"day": "2027-01-11"}]})
    assert levels_check.held_days({**found, "rule": 0}) == {}


@pytest.mark.usefixtures("served")
def test_a_failure_leaves_the_scoreboard_as_it_was(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    store = DirPublisher(tmp_path)
    on_host(store, WEEK, WEEK)
    _, first = score(store, january(ON_JAN_11), WEEK, ON_JAN_11)
    published = store.read(pairs.SCOREBOARD_KEY)
    capsys.readouterr()

    def broken(*_given: object, **_named: object) -> Any:
        raise RuntimeError("made up")

    # The next week's run: the check breaks, and the rest of the board does not.
    second = [MON + timedelta(days=d) for d in range(7, 12)]
    both = {**JANUARY, **{d: [] for d in second}}
    on_host(store, second, [])
    on = "2027-01-18T12:41:00Z"
    with monkeypatch.context() as patch:
        patch.setattr(levels_check, "made", broken)
        done, board = score(store, january(on, both), WEEK, on)
    assert "::warning::competitor: levels: not scored, left as they were held" in (
        capsys.readouterr().out
    )
    assert board["levels"] == first["levels"]
    assert done.board["trial"]["checked_through"] == "2027-01-15"
    assert {k: v for k, v in board.items() if k not in {"trial", "generated_at", "levels"}} == {
        k: v for k, v in first.items() if k not in {"trial", "generated_at", "levels"}
    }
    # A held key that does not read is left as it is; with none held there is still none.
    world, trialed = _world(fixtures._predictions()), trial_board.Result()
    trialed.key = {"checked_through": "2027-01-15"}
    at = datetime.fromisoformat(on)
    for held, want in ((b'{"levels": {"rule": 1}}', {"rule": 1}), (b"{", None), (None, None)):
        with monkeypatch.context() as patch:
            patch.setattr(levels_check, "made", broken)
            assert cli.levels_key(held, january(on), world.directory, trialed, at) == want
    # A run whose trial part did not read, or that holds, says so and scores nothing.
    for key in ({"error": "x"}, {"hold": "a C file did not read this run"}):
        trialed.key = {**key, "checked_through": "2027-01-15"}
        capsys.readouterr()
        again = cli.levels_key(published, january(on), world.directory, trialed, at)
        assert again == first["levels"]
        out = capsys.readouterr().out
        assert "not scored this run (the trial's part did not read)" in out
        assert "competitor: levels: WAIT (through 2027-01-10)" in out  # what was last known


@pytest.mark.usefixtures("served")
def test_a_verdict_to_go_back_is_a_warning_and_ends_with_the_levels(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    found = block(season(), SUNDAY + timedelta(days=7))
    assert found["verdict"] == "back"
    held = json.dumps({"levels": found}).encode()
    world, trialed = _world(fixtures._predictions()), trial_board.Result()
    trialed.key = {"checked_through": "2027-01-15"}
    at = datetime(2027, 1, 18, 12, tzinfo=UTC)
    on = trial_issue.zulu(at)
    assert cli.levels_key(held, january(on), world.directory, trialed, at) == found
    out = capsys.readouterr().out
    assert "::warning::competitor: levels: GO BACK (through 2027-01-17), and by the boards'" in out
    assert out.count("::warning::") == 1
    # Where the boards' rows say to go back and the fair ones do not, that alone is the warning.
    parted = two(good(), season(), SUNDAY + timedelta(days=7))
    other = json.dumps({"levels": parted}).encode()
    assert cli.levels_key(other, january(on), world.directory, trialed, at) == parted
    out = capsys.readouterr().out
    assert (
        "\ncompetitor: levels: STAY (through 2027-01-17), but by the boards' rows GO" in f"\n{out}"
    )
    assert "::warning::competitor: levels: the two choices of districts differ: the fair" in out
    assert out.count("::warning::") == 1
    # Once one model serves everything again, what was last said stands and nothing is scored.
    trialed.key = {"checked_through": "2027-01-22"}
    monkeypatch.setattr(anchor, "earlier_priors", lambda _config: None)
    later = at + timedelta(days=7)
    assert cli.levels_key(held, january(on), world.directory, trialed, later) == found
    assert "the levels before Dec 22 are served again; no longer checked" in capsys.readouterr().out

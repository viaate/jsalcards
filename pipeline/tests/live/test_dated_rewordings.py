"""A row put up again in new words that state their date: "Closed 1/13", then "Closed 1/18".

A listing that comes back in new words may be new words or the old posting put up again, and
nothing tells which, so after a quiet spell it is held (``REWORDED``, or ``INTERVAL_TOO_LONG``
when its words could be read at both times). A date in the words is the same day whichever
posting it is, so such a row lights that day; a weekday alone stays held. When it was posted
stays unknown, so a word another source posted since still darkens it. Every name and status
is SYNTHETIC."""

from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from live.lists import ALDER, Lists, Where, both
from live.world import row, station
from snowlight.live.ledger import Outcome, Start
from snowlight.live.resolve import Derived
from snowlight.live.weekdays import slashed

IL = Where("IL", "17", "17031", "America/Chicago")
ALERTS = "flashalert-synthetic"
WEDNESDAY = date(2027, 1, 13)
STEP = timedelta(hours=3)


def _clock(moment: datetime) -> str:
    return f"{moment:%Y-%m-%d %H:%M}"


def _put_up_again(folder: Path, first: str, again: str, back: str, storm: date) -> Lists:
    """``first`` stands on the list from the evening before ``storm`` to 7 p.m. that day, the
    list is empty until ``back``, and then the same listing is there again as ``again``."""
    lists = Lists(folder, IL)
    eve = datetime.combine(storm, datetime.min.time()) - timedelta(hours=6)
    lists.warm(_clock(eve - timedelta(minutes=30)), {})
    moment, returns = eve, datetime.fromisoformat(back)
    while moment < eve + timedelta(hours=25):
        lists.tv(_clock(moment), alder=first)
        moment += STEP
    while moment < returns - timedelta(minutes=30):
        lists.tv(_clock(moment))
        moment += STEP
    lists.tv(_clock(returns - timedelta(minutes=30)))
    lists.tv(back, alder=again)
    return lists


def _derived(lists: Lists) -> Derived:
    """What the row now on the list gives."""
    (found,) = [
        result.derived
        for resolved in lists.world.resolve()
        for result in resolved.rows
        if result.present
    ]
    return found


# --- a date in the words is the same day whichever posting it is ------------------------------

STORM = date(2026, 12, 23)
MONDAY = date(2027, 1, 4)


@pytest.mark.parametrize("back", ["2027-01-03 18:00", "2027-01-04 05:00"])
@pytest.mark.parametrize(
    ("first", "again"),
    [
        ("Closed 12/23", "Closed 1/4"),
        ("Closed 12/23/26", "Closed 1/4/27"),
        ("Closed 12-23-26", "Closed 1-4-27"),
        ("Closed Wednesday, Dec. 23", "Closed Monday, Jan. 4"),
        ("Closed Wednesday", "Closed Mon. 1/4 due to snow"),
        ("Closed Monday", "Closed 1/4/27"),
        ("Closed", "Closed January 4"),
    ],
)
def test_a_row_put_up_again_after_the_winter_break_lights_the_date_it_states(
    tmp_path: Path, first: str, again: str, back: str
) -> None:
    lists = _put_up_again(tmp_path, first, again, back, STORM)
    assert lists.lit(back) == both(ALDER, MONDAY, "CLOSED")
    derived = _derived(lists)
    assert (derived.dated_by, derived.announced_at) == ("date", None)


@pytest.mark.parametrize("gap", [1, 2, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16])
def test_a_dated_row_lights_its_day_however_long_the_list_was_quiet(
    tmp_path: Path, gap: int
) -> None:
    day = WEDNESDAY + timedelta(days=gap)
    back = f"{day} 05:00"
    for first, again in (
        ("Closed 1/13", f"Closed {day.month}/{day.day}"),
        ("Closed 1/13/27", f"Closed {day.month}/{day.day}/27"),
        ("2 Hour Delay 1/13", f"2 Hour Delay {day.month}/{day.day}"),
    ):
        lists = _put_up_again(tmp_path, first, again, back, WEDNESDAY)
        status = "DELAYED" if "Delay" in first else "CLOSED"
        assert lists.lit(back) == both(ALDER, day, status), again


@pytest.mark.parametrize("gap", [2, 5, 6, 7, 8, 9, 12, 13])
def test_a_weekday_alone_still_dates_no_row_put_up_again(tmp_path: Path, gap: int) -> None:
    day = WEDNESDAY + timedelta(days=gap)
    back = f"{day} 05:00"
    first = "Closed Wed" if day.weekday() == WEDNESDAY.weekday() else "Closed Wednesday"
    lists = _put_up_again(tmp_path, first, f"Closed {day:%A}", back, WEDNESDAY)
    assert lists.lit(back) == {}
    assert _derived(lists).dated_by == ""


@pytest.mark.parametrize(
    "again",
    [
        "Closed Monday",
        "Closed today",
        "Closed today, 1/4/27",
        "Closed tomorrow, 1/4/27",
        "Closed until 1/5/27",
        "Closed until 1-5-27",
        "Closed through 1/4/27",
        "Closed 1/4/27, reopening 1/5/27",
        "Closed Monday 1/4 and Tuesday",
        "Closed 1/4/26",
        "Closed 12/23/26",
        "Closed 1/4/27. Updated 12/23/26",
        "Closed 1/4/27 (5d)",
        "Closed 1-4",
    ],
)
def test_words_that_do_not_state_the_date_of_each_day_they_claim_stay_held(
    tmp_path: Path, again: str
) -> None:
    lists = _put_up_again(tmp_path, "Closed", again, "2027-01-03 18:00", STORM)
    assert lists.lit("2027-01-03 18:05") == {}
    assert lists.lit("2027-01-04 05:00") == {}
    assert _derived(lists).withheld is not None


# --- its posting time stays unknown -----------------------------------------------------------


@pytest.mark.parametrize("said_at", ["2027-01-03 15:30", "2027-01-03 18:30"])
@pytest.mark.parametrize(
    ("others", "stands"),
    [
        ("Closed Monday", True),
        ("Open Monday", False),
        ("Closing for Monday canceled", False),
        ("2 Hour Delay", False),
    ],
)
def test_another_sources_word_against_it_darkens_it_whichever_came_first(
    tmp_path: Path, others: str, said_at: str, *, stands: bool
) -> None:
    lists = _put_up_again(tmp_path, "Closed 12/23", "Closed 1/4", "2027-01-03 18:00", STORM)
    world = lists.world
    world.stations[ALERTS] = station(ALERTS, states=("IL",))
    said = datetime.fromisoformat(said_at)
    for hours in (72, 48, 24, 1):
        before = IL.at(_clock(said - timedelta(hours=hours)))
        world.read(before, [], source=ALERTS, outcome=Outcome.EMPTY)
    assert lists.lit("2027-01-03 18:05") == both(ALDER, MONDAY, "CLOSED")
    for read_at in sorted({said_at, "2027-01-03 18:30"}):  # (still there, so its source is held)
        lists.good[ALERTS] = IL.at(read_at)
        world.read(lists.good[ALERTS], [row("SYNTHETIC Alder Schools", others)], source=ALERTS)
    shown = both(ALDER, MONDAY, "CLOSED") if stands else {}
    assert lists.lit("2027-01-03 18:35") == shown


def test_it_stays_lit_on_later_reads_and_under_a_later_version(tmp_path: Path) -> None:
    lists = _put_up_again(tmp_path, "Closed 12/23", "Closed 1/4", "2027-01-03 18:00", STORM)
    lists.tv("2027-01-03 21:00", alder="Closed 1/4")
    assert lists.lit("2027-01-03 21:00") == both(ALDER, MONDAY, "CLOSED")
    lists.world.version = "another-version"
    lists.tv("2027-01-04 05:00", alder="Closed 1/4")
    assert lists.lit("2027-01-04 05:00") == both(ALDER, MONDAY, "CLOSED")
    # Changed once more, to words with no date: the last word stands, and it cannot be dated.
    lists.tv("2027-01-04 05:30", alder="Closed for the holiday")
    assert lists.lit("2027-01-04 05:30") == {}


def test_a_dated_rewording_is_counted_by_why_it_was_held(tmp_path: Path) -> None:
    for back, again, why in (
        ("2027-01-15 05:00", "Closed 1/15", "interval_too_long"),
        ("2027-01-21 05:00", "Closed 1/21", "reworded"),
    ):
        lists = _put_up_again(tmp_path, "Closed 1/13", again, back, WEDNESDAY)
        (resolved,) = lists.world.resolve()
        assert resolved.counts["date_dated"] == 1
        assert resolved.counts[f"self_dated:{why}"] == 1
        assert "self_dated:unknown_start" not in resolved.counts
        (found,) = [result.row for result in resolved.rows if result.present]
        assert (found.start is Start.REWORDED) == (why == "reworded")


def test_a_row_whose_age_was_never_kept_stays_held(tmp_path: Path) -> None:
    lists = _put_up_again(tmp_path, "Closed 12/23", "Closed 1/4", "2027-01-03 18:00", STORM)
    lists.world.ledger._db.execute("UPDATE rows SET earliest = NULL")
    lists.world.version = "another-version"
    assert lists.lit("2027-01-03 18:05") == {}


@pytest.mark.parametrize(
    ("text", "written"),
    [
        ("Closed 1-4-27", "Closed 1/4/27"),
        ("Closed 01-04-2027.", "Closed 01/04/2027."),
        ("Closed Mon 1-4-27, 1-5-27", "Closed Mon 1/4/27, 1/5/27"),
        ("Closed 1-4", "Closed 1-4"),
        ("Closed 2027-01-04", "Closed 2027-01-04"),
        ("Closed 1-4-27-5", "Closed 1-4-27-5"),
        ("Closed 9-12-15", "Closed 9-12-15"),
        ("Call 555-1-4-27", "Call 555-1-4-27"),
    ],
)
def test_only_a_whole_date_with_hyphens_is_written_with_slashes(text: str, written: str) -> None:
    assert slashed(text) == written

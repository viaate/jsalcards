"""A storm after a quiet spell: districts that also closed before it light again, once the list
shows one it never had; a list of known listings alone may be an old copy and stays held.
Every name and status is SYNTHETIC."""

import sqlite3
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from live.onelist import CLOCK, SOURCE, OneList, closed, local
from live.test_ingest import A, _ingest, _published, _world
from live.world import ALPHA_SCHOOL, at, row
from snowlight.live.ingest import SourceRead
from snowlight.live.ledger import SCHEMA_VERSION, Ledger, Outcome, SeenRow, Start
from snowlight.live.publish import Exit

STORM = closed("D0", "D1", "D2", "D3")
BACK = "2027-01-06 05:00"  # a Wednesday
WEDNESDAY, MONDAY, TUESDAY = date(2027, 1, 6), date(2027, 1, 4), date(2027, 1, 5)
MINUTES = timedelta(minutes=5)


def _clock(moment: datetime) -> str:
    return f"{moment:{CLOCK}}"


def _from_before(path: Path) -> None:
    """Leave a ledger file as code from before the spell's columns wrote it."""
    with closing(sqlite3.connect(path)) as db, db:
        for column in ("quiet_since", "woke_from", "shown"):
            db.execute(f"ALTER TABLE sources DROP COLUMN {column}")


def _each(
    *names: str, day: date = MONDAY, kind: str = "closed"
) -> dict[str, list[tuple[date, str]]]:
    """What :meth:`OneList.shown` gives when each of ``names`` lights ``day`` alone."""
    return {name: [(day, kind)] for name in names}


def _after(gap: timedelta, back: str = BACK, *, ledger: Ledger | None = None) -> OneList:
    """The first storm on the list for a day, the list cleared ``gap`` before ``back``, and
    empty at every read since, the last one 5 minutes before ``back``."""
    one = OneList(ledger)
    cleared = datetime.fromisoformat(back) - gap
    one.empties(_clock(cleared - timedelta(days=4)), _clock(cleared - timedelta(hours=25)))
    one.stands(_clock(cleared - timedelta(hours=24)), _clock(cleared - timedelta(hours=1)), STORM)
    one.read(_clock(cleared), {})  # half its rows gone at once: not taken until read twice
    last = datetime.fromisoformat(back) - timedelta(minutes=5)
    one.empties(_clock(cleared + timedelta(minutes=5)), _clock(last))
    return one


# --- by how long the list was quiet ------------------------------------------------------------

NIGHT, SHORT = timedelta(hours=10), timedelta(hours=36, minutes=5)
LONG = (timedelta(hours=36, minutes=10), timedelta(days=3), timedelta(days=13))
"""The list is confirmed empty 5 minutes after it is cleared and last read so 5 minutes before
it is back, so 36 hours and 10 minutes away is a quiet spell of 36 hours."""


@pytest.mark.parametrize("gap", [NIGHT, SHORT, *LONG])
def test_known_districts_alone_stay_held_within_14_days(gap: timedelta) -> None:
    one = _after(gap)
    one.read(BACK, closed("D0", "D1"))
    assert one.lit() == set()
    one.read("2027-01-06 05:05", closed("D0", "D1"))
    one.read("2027-01-06 07:00", closed("D0", "D1", "D2"))
    assert one.lit() == set()
    assert (one.entry("D0").start, one.entry("D0").lo) == (Start.COLD, None)


@pytest.mark.parametrize("gap", [NIGHT, SHORT])
def test_a_new_district_dates_no_other_within_36_hours(gap: timedelta) -> None:
    one = _after(gap)
    one.read(BACK, closed("D0", "D1", "N0"))
    assert one.lit() == {"N0"}


@pytest.mark.parametrize("gap", LONG)
def test_a_new_district_after_36_quiet_hours_dates_those_back_with_it(gap: timedelta) -> None:
    one = _after(gap)
    one.read(BACK, closed("D0", "D1", "N0"))
    assert one.shown() == _each("D0", "D1", "N0", day=WEDNESDAY)
    entry = one.entry("D0")
    assert (entry.lo, entry.hi) == (local("2027-01-06 04:55"), local(BACK))
    assert (entry.start, entry.pred) == (Start.WARM, None)


def test_after_15_days_the_ledger_knows_no_district_and_dates_them_all() -> None:
    for rows in (closed("D0", "D1"), closed("D0", "D1", "N0")):
        one = _after(timedelta(days=15))
        one.read(BACK, rows)
        assert one.lit() == set(rows)


# --- the rows held before the new one ----------------------------------------------------------


def test_a_new_district_dates_the_rows_held_earlier_that_morning() -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    one.read("2027-01-04 04:35", closed("D0"))
    one.read("2027-01-04 04:40", closed("D0", "D1"))
    assert one.lit() == set()
    one.read("2027-01-04 04:45", closed("D0", "D1", "D2", "N0"))
    assert one.shown() == _each("D0", "D1", "D2", "N0")
    woke = local("2027-01-04 04:30")  # the last empty read
    held = [(one.entry(name).lo, one.entry(name).hi) for name in ("D0", "D1")]
    assert held == [(woke, local("2027-01-04 04:35")), (woke, local("2027-01-04 04:40"))]
    assert one.entry("D2").lo == local("2027-01-04 04:40")
    one.read("2027-01-04 04:50", closed("D0", "D1", "D2", "D3", "N0"))  # and those after it
    assert one.lit() == {"D0", "D1", "D2", "D3", "N0"}


def test_a_row_held_that_morning_is_dated_only_while_it_stands() -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    one.read("2027-01-04 04:35", closed("D0", "D1"))
    one.read("2027-01-04 05:00", closed("D1", "N0"))
    assert one.lit() == {"D1", "N0"}
    assert one.entry("D0").lo is None


@pytest.mark.parametrize(
    ("comes", "dated"), [("2027-01-04 10:25", True), ("2027-01-04 10:35", False)]
)
def test_a_new_district_dates_rows_held_for_6_hours_and_no_longer(comes: str, dated: bool) -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    one.stands("2027-01-04 04:35", "2027-01-04 10:20", closed("D0", "D1"))
    one.read(comes, closed("D0", "D1", "N0"))
    assert one.lit() == ({"D0", "D1", "N0"} if dated else {"N0"})


def test_a_list_empty_for_a_moment_that_morning_still_dates_its_rows() -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    one.read("2027-01-04 04:35", closed("D0"))
    one.read("2027-01-04 04:40", {})
    one.read("2027-01-04 04:45", {})
    one.read("2027-01-04 04:50", closed("D0", "N0"))
    assert one.lit() == {"D0", "N0"}
    assert one.entry("D0").lo == local("2027-01-04 04:30")


@pytest.mark.parametrize(
    ("before", "after", "kind"),
    [
        ("Closed Tuesday", "Closed Monday", "closed"),
        ("Closed Tuesday", "Closed", "closed"),
        ("Closed", "Closed Monday", "closed"),
        ("Closed 12/22", "Closed 1/4", "closed"),
        ("2 Hour Delay", "Closed", "closed"),
        ("Closed", "2 Hour Delay", "delayed"),
    ],
)
def test_a_district_back_in_other_words_is_dated_with_the_new_one(
    before: str, after: str, kind: str
) -> None:
    for first in (closed("D0", text=after), closed("D0", "N0", text=after)):
        one = OneList()
        one.empties("2026-12-18 06:00", "2026-12-21 12:00")
        one.stands("2026-12-21 18:00", "2026-12-22 18:00", closed("D0", "D1", text=before))
        one.read("2026-12-22 19:00", {})
        one.empties("2026-12-22 19:05", "2027-01-04 04:30")
        one.read("2027-01-04 04:35", first)
        one.shown()  # the pass settles how the row that changed its words is dated
        one.read("2027-01-04 04:40", closed("D0", "N0", text=after))
        assert one.shown() == _each("D0", "N0", kind=kind)


def test_a_listing_with_two_older_wordings_is_dated_with_the_new_one() -> None:
    """Two rows of one listing gone together leave it with no predecessor, undated by itself."""
    for others, lit in (((), set()), (("N0",), {"D0", "N0"})):
        one = OneList()
        one.empties("2026-12-18 06:00", "2026-12-21 12:00")
        for when in ("2026-12-21 18:00", "2026-12-22 18:00"):
            both = [row("SYNTHETIC D0", text) for text in ("Closed", "2 Hour Delay")]
            one.world.read(local(when), both)
        one.empties("2026-12-22 19:00", "2027-01-04 04:30")
        one.read("2027-01-04 04:35", closed("D0", *others, text="Closed Monday"))
        assert one.lit() == lit


# --- an old list put back ----------------------------------------------------------------------


def test_the_whole_old_list_with_a_new_row_on_it_is_not_dated_as_new() -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    one.read("2027-01-04 04:35", {**STORM, **closed("N0")})
    assert one.lit() == {"N0"}
    one.read("2027-01-04 05:00", {**STORM, **closed("N0", "N1", "N2", "N3", "N4")})
    assert one.lit() == {"N0", "N1", "N2", "N3", "N4"}  # and later rows free none of it


def test_the_whole_old_list_back_alone_is_not_dated_by_a_new_row_after_it() -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    one.read("2027-01-04 04:35", STORM)
    one.read("2027-01-04 05:00", {**STORM, **closed("N0")})
    assert one.lit() == {"N0"}


def test_the_whole_old_list_among_as_many_new_rows_is_a_new_storm() -> None:
    one = _after(timedelta(days=13), "2027-01-04 04:35")
    rows = {**STORM, **closed("N0", "N1", "N2", "N3")}
    one.read("2027-01-04 04:35", rows)
    assert one.lit() == set(rows)


@pytest.mark.parametrize("back", [closed("D4"), closed("D4", text="2 Hour Delay"), {}])
def test_a_storm_over_more_than_the_last_few_rows_is_new(back: dict[str, str]) -> None:
    """The list went down row by row to three; they are back with another district it had, or
    alone but one of them in new words."""
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 12:00", {**STORM, **closed("D4")})
    one.stands("2026-12-22 15:00", "2026-12-22 18:00", closed("D0", "D1", "D2"))
    one.empties("2026-12-22 19:00", "2027-01-04 04:30")
    rows = {**closed("D0", "D1", "D2", "N0"), **(back or {"D2": "2 Hour Delay"})}
    one.read("2027-01-04 04:35", rows)
    assert one.lit() == set(rows)


def test_a_list_of_two_back_with_a_new_row_is_a_new_storm() -> None:
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 18:00", closed("D0", "D1"))
    one.empties("2026-12-22 19:00", "2027-01-04 04:30")
    one.read("2027-01-04 04:35", closed("D0", "D1", "N0"))
    assert one.lit() == {"D0", "D1", "N0"}


def test_a_listing_the_ledger_had_and_let_go_is_not_new() -> None:
    """The list moved on from D0 to N0 before the break: N0 back is no sign of a new storm."""
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-20 12:00")
    one.stands("2026-12-20 18:00", "2026-12-21 06:00", closed("N0"))
    one.read("2026-12-21 12:00", closed("D0", "D1"))
    one.stands("2026-12-21 18:00", "2026-12-22 18:00", closed("D0", "D1"))
    one.empties("2026-12-22 19:00", "2027-01-04 04:30")
    assert one.entry("N0").gone
    one.read("2027-01-04 04:35", closed("D0", "N0"))
    assert "D0" not in one.lit()


def test_half_a_list_moved_to_another_section_that_morning_shows_no_new_listing() -> None:
    """A row in another section is another listing, and half the list moves at once (churn)."""
    one = OneList()
    names = [f"D{number}" for number in range(8)]
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 18:00", closed(*names))
    one.empties("2026-12-22 19:00", "2027-01-04 04:30")
    one.read("2027-01-04 04:35", closed(*names[:6]))
    rows = [row(f"SYNTHETIC {name}") for name in names[:3]]
    rows += [row(f"SYNTHETIC {name}", section="Schools") for name in names[3:6]]
    one.world.read(local("2027-01-04 04:40"), rows)
    assert one.lit() == set()
    one.world.read(local("2027-01-04 04:45"), [*rows, row("SYNTHETIC N0")])
    # The moved rows keep their words, so each is the row it was under the old heading.
    assert one.lit() == {*names[:6], "N0"}


def _listed(*names: str, text: str = "Closed", section: str | None = None) -> list[SeenRow]:
    return [row(f"SYNTHETIC {name}", text, section=section) for name in names]


def test_a_known_row_under_another_heading_is_no_new_listing() -> None:
    """Known listings alone may be an old copy, and two of them moved are still known ones."""
    one = _december(back="2027-01-04 04:35")
    one.read("2027-01-04 04:35", closed(*TWELVE[:6]))
    moved = [*_listed(*TWELVE[:4]), *_listed(*TWELVE[4:6], section="Schools")]
    for when in ("2027-01-04 04:40", "2027-01-04 04:45"):
        one.world.read(local(when), moved)
        assert one.lit() == set()
    one.world.read(local("2027-01-04 04:50"), [*moved, *_listed("N0")])
    assert one.lit() == {*TWELVE[:6], "N0"}


@pytest.mark.parametrize(
    "trial",
    [
        _listed("N0", text="Closed (TEST)"),
        _listed("N0", section="Testing"),
        _listed("Test School"),
    ],
)
def test_a_station_trying_its_list_out_is_no_storm(trial: list[SeenRow]) -> None:
    for known in (TWELVE[:2], TWELVE):  # the second is the whole old list put back
        one = _december()
        one.read(EARLY, closed(*known))
        one.world.read(local("2027-01-04 05:05"), [*_listed(*known), *trial])
        assert one.lit() == set()
    one = _december()  # the test stands on the old list from its first read on
    one.world.read(local(EARLY), [*_listed(*TWELVE), *trial])
    one.world.read(local("2027-01-04 05:05"), [*_listed(*TWELVE, "N1"), *trial])
    assert one.lit() == {"N1"}


@pytest.mark.parametrize("change", [{"section": "Schools"}, {"text": "Closed due to snow"}])
@pytest.mark.parametrize(
    ("back", "live", "lit"),
    [
        ("2027-01-04 04:35", "2027-01-04 05:30", {"D0": [MONDAY], "D1": [MONDAY], "N0": [MONDAY]}),
        # In a list since 11 AM it is for Monday; what goes up at 4:50 PM is for Tuesday.
        ("2027-01-04 11:00", "2027-01-04 16:50", {"D1": [MONDAY], "N0": [TUESDAY]}),
    ],
)
def test_a_held_row_that_changes_as_the_storm_shows_is_no_newer_than_it_was(
    change: dict[str, str], back: str, live: str, lit: dict[str, list[date]]
) -> None:
    one = _december(back=back)
    one.read(back, closed("D0", "D1"))
    one.stands(back[:-2] + "45", _clock(datetime.fromisoformat(live) - MINUTES), closed("D0", "D1"))
    assert one.lit() == set()
    one.world.read(local(live), [*_listed("D0", **change), *_listed("D1", "N0")])
    days = {name: [day for day, _ in claims] for name, claims in one.shown().items() if claims}
    assert days == lit


def test_names_never_seen_after_a_cut_list_stay_held_when_a_new_one_joins_them() -> None:
    """Nine known rows, then one of them, then that one with three other names (churn): the
    three may be an old copy's rows under new names, so the next new district dates none."""
    one = _december()
    one.read(EARLY, closed(*TWELVE[:9]))
    assert one.read("2027-01-04 05:05", closed("D0")) is Outcome.PARTIAL
    assert one.read("2027-01-04 05:10", closed("D0", "N1", "N2", "N3")) is Outcome.OK
    assert (one.lit(), one.entry("N1").start) == (set(), Start.CHURN)
    one.read("2027-01-04 05:15", closed("D0", "N1", "N2", "N3", "N4"))
    assert one.lit() == {"D0", "N4"}


TWELVE = tuple(f"D{number}" for number in range(12))
EARLY = "2027-01-04 05:00"


def _december(
    *, text: str = "Closed", left: int = 12, back: str = EARLY, cleared: str = "2026-12-22 19:00"
) -> OneList:
    """Twelve districts on the list for two days, ``left`` of them for its last day and a half,
    and an empty list from ``cleared`` until 5 minutes before ``back``."""
    one = OneList()
    gone = datetime.fromisoformat(cleared)
    one.empties(_clock(gone - timedelta(days=6)), _clock(gone - timedelta(days=3, hours=13)))
    whole, rest = closed(*TWELVE, text=text), closed(*TWELVE[:left], text=text)
    fewer = gone - timedelta(hours=36)
    one.stands(_clock(gone - timedelta(days=3, hours=12)), _clock(fewer), whole)
    one.read(_clock(fewer + timedelta(minutes=5)), rest)
    one.stands(_clock(fewer + timedelta(minutes=10)), _clock(gone - timedelta(hours=1)), rest)
    one.read(cleared, {})
    last = datetime.fromisoformat(back) - timedelta(minutes=5)
    one.empties(_clock(gone + timedelta(minutes=5)), _clock(last))
    return one


@pytest.mark.parametrize("text", ["Closed", "Closed Tuesday", "2 Hour Delay"])
@pytest.mark.parametrize("back", [EARLY, "2027-01-03 19:00"])
@pytest.mark.parametrize(("known", "new"), [(12, 1), (11, 1), (11, 2), (10, 1), (10, 2)])
def test_nearly_the_old_list_with_a_few_new_rows_is_not_dated_as_new(
    text: str, back: str, known: int, new: int
) -> None:
    one = _december(text=text, back=back)
    rows = closed(*TWELVE[:known], *(f"N{number}" for number in range(new)), text=text)
    one.read(back, rows)
    assert not one.lit() & set(TWELVE)
    one.read(_clock(datetime.fromisoformat(back) + timedelta(hours=2)), {**rows, "N9": text})
    assert not one.lit() & set(TWELVE)


@pytest.mark.parametrize("known", [10, 11])
def test_nearly_the_old_list_back_alone_is_not_dated_by_a_new_row_after_it(known: int) -> None:
    one = _december()
    one.read(EARLY, closed(*TWELVE[:known]))
    assert one.lit() == set()
    one.read("2027-01-04 07:00", closed(*TWELVE[:known], "N0"))
    assert one.lit() == {"N0"}


@pytest.mark.parametrize("known", [10, 12])
@pytest.mark.parametrize("left", [4, 6, 9])
def test_a_copy_from_before_the_list_went_down_is_not_dated_as_new(left: int, known: int) -> None:
    one = _december(left=left)
    one.read(EARLY, closed(*TWELVE[:known], "N0"))
    assert one.lit() == {"N0"}


@pytest.mark.parametrize(
    "rows",
    [
        closed(*TWELVE[:9], "N0"),  # three of twelve are missing
        closed(*TWELVE[:4], "N0"),
        closed(*TWELVE[:11], "N0", "N1", "N2"),  # and here a quarter as many are new
        {**closed(*TWELVE[:9], "N0"), **closed("D9", "D10", "D11", text="2 Hour Delay")},
        closed(*TWELVE, "N0", text="Closed Monday"),
    ],
)
def test_a_storm_unlike_the_old_list_is_new(rows: dict[str, str]) -> None:
    one = _december()
    one.read(EARLY, rows)
    assert one.lit() == set(rows)


def test_a_storm_that_fills_the_list_read_by_read_is_new_however_like_the_old_one() -> None:
    one = _december()
    one.read(EARLY, closed(*TWELVE[:3]))
    one.read("2027-01-04 05:05", closed(*TWELVE[:10]))
    assert one.lit() == set()
    one.read("2027-01-04 05:10", closed(*TWELVE, "N0"))
    assert one.lit() == {*TWELVE, "N0"}


SIX = tuple(f"D{number}" for number in range(6))


def _six(rows: dict[str, str] | None = None) -> OneList:
    """``rows`` (six districts closed) on the list on Dec 21 and 22, and none until January 4."""
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 18:00", rows or closed(*SIX))
    one.empties("2026-12-22 19:00", "2027-01-04 04:55")
    return one


@pytest.mark.parametrize(
    "first",
    [
        [closed("D0")],
        [closed("D0", "D1", "D2")],
        [closed("D0"), closed(*SIX)],
        [closed("D0", "D1"), closed("D2", "D3", "D4", "D5")],  # each read another part of it
        [closed("D0"), {}, {}],
    ],
)
def test_an_old_list_whose_page_was_cut_at_first_is_not_dated_as_new(
    first: list[dict[str, str]],
) -> None:
    one = _six()
    moment = datetime.fromisoformat(EARLY)
    for rows in [*first, closed(*SIX, "N0"), closed(*SIX, "N0", "N1")]:
        one.read(_clock(moment), rows)
        assert not one.lit() & set(SIX)
        moment += timedelta(minutes=20)
    assert one.lit() == {"N0", "N1"}


@pytest.mark.parametrize(("size", "first"), [(3, 1), (4, 1), (4, 2), (5, 2)])
def test_a_short_old_list_whose_page_was_cut_at_first_is_not_dated_as_new(
    size: int, first: int
) -> None:
    one = _six(closed(*SIX[:size]))
    one.read(EARLY, closed(*SIX[:first]))
    one.read("2027-01-04 05:20", closed(*SIX[:size], "N0"))
    assert one.lit() == {"N0"}
    one.read("2027-01-04 05:40", closed(*SIX[:size], "N0", "N1"))
    assert one.lit() == {"N0", "N1"}


@pytest.mark.parametrize(
    ("reads", "new"),
    [
        ([SIX[:4], SIX], ("N0",)),  # two more, not most of the list
        ([SIX[:1], SIX[:3], SIX[:5], SIX], ("N0",)),
        ([SIX[:1], SIX[:5]], ("N0",)),  # one of the six stays open
        ([SIX[:1], (*SIX, "D6")], ("N0",)),  # and here another had closed before
        ([SIX[:1]], tuple(f"N{number}" for number in range(6))),  # as many new as old
    ],
)
def test_a_storm_over_the_old_lists_districts_that_grows_is_new(
    reads: list[tuple[str, ...]], new: tuple[str, ...]
) -> None:
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-20 12:00")
    one.stands("2026-12-20 18:00", "2026-12-21 06:00", closed("D6"))
    one.read("2026-12-21 07:00", closed(*SIX, "D6"))
    one.stands("2026-12-21 12:00", "2026-12-22 18:00", closed(*SIX))
    one.empties("2026-12-22 19:00", "2027-01-04 04:55")
    moment = datetime.fromisoformat(EARLY)
    for names in reads:
        one.read(_clock(moment), closed(*names))
        assert one.lit() == set()
        moment += timedelta(minutes=20)
    whole = {*SIX, *new} if len(new) > 1 else {*reads[-1], *new}
    one.read(_clock(moment), closed(*sorted(whole)))
    assert one.lit() == whole


OLD_DAY = "Closed 12/23"


@pytest.mark.parametrize(
    "words", [OLD_DAY, "Closed 12-23-26", "2 Hour Delay Dec. 16", "Closed Wednesday, Dec 23"]
)
@pytest.mark.parametrize("comes", ["with them", "with the new one", "at once"])
def test_a_row_that_names_a_day_long_over_says_the_rows_beside_it_are_old(
    words: str, comes: str
) -> None:
    one = _six({**closed(*SIX), "D6": words, "D7": words})
    part, old = closed("D0", "D1"), {"D6": words}
    if comes != "at once":
        one.read(EARLY, {**part, **old} if comes == "with them" else part)
        assert one.lit() == set()
    one.read("2027-01-04 05:20", {**part, **old, **closed("N0")})
    assert one.lit() == {"N0"}
    one.read("2027-01-04 05:40", {**part, **old, **closed("N0", "N1")})
    assert one.lit() == {"N0", "N1"}


@pytest.mark.parametrize(
    "words",
    [
        "Closed 1/4",
        "Closed Monday, Jan. 4",
        "2 Hour Delay 1-4-27",
        "Closed 12/23 and 1/4",
        "2 1/2 Hour Delay",  # a half, not January 2
        "Early dismissal, 1/2 day",
        "Closed 1/3",  # the day before may be a list's own slip
        "Closed until 1/6",
    ],
)
def test_words_of_a_day_near_the_read_or_of_none_say_nothing_of_an_old_list(words: str) -> None:
    one = _six()
    one.read(EARLY, {**closed("D0", "D1"), "D2": words})
    one.read("2027-01-04 05:20", {**closed("D0", "D1", "N0"), "D2": words})
    assert one.lit() >= {"D0", "D1", "N0"}


def test_a_storm_held_for_an_old_list_lights_the_districts_that_join_it() -> None:
    """The price: eleven of the twelve closed again at one read, and only one new with them."""
    one = _december()
    one.read(EARLY, closed(*TWELVE[:11], "N0"))
    one.read("2027-01-04 05:05", closed(*TWELVE, "N0", "N1"))
    assert one.lit() == {"D11", "N0", "N1"}


def test_the_rows_of_a_storm_are_forgotten_together() -> None:
    """Six of the twelve went a day and a half before the list was cleared. Thirteen days after,
    the ledger still knows them, so a copy of the twelve holds no listing never seen; after
    fourteen it knows none of the storm."""
    one = _december(left=6, back="2027-01-04 17:00")
    assert len(one.ledger.rows(SOURCE)) == 12
    one.read("2027-01-04 17:00", closed(*TWELVE))
    assert one.lit() == set()
    one = _december(left=6, back="2027-01-05 20:00")
    assert one.ledger.rows(SOURCE) == []


@pytest.mark.parametrize("days", [13, 15, 17, 60])
@pytest.mark.parametrize("text", ["Closed", "Closed Wednesday", "2 Hour Delay", "Closed Today"])
def test_the_old_list_put_back_row_for_row_is_held_at_any_age(days: int, text: str) -> None:
    one = OneList()
    cleared = datetime.fromisoformat(BACK) - timedelta(days=days)
    old = closed("D0", "D1", "D2", text=text)
    one.empties(_clock(cleared - timedelta(days=4)), _clock(cleared - timedelta(hours=25)))
    one.stands(_clock(cleared - timedelta(hours=24)), _clock(cleared - timedelta(hours=1)), old)
    one.empties(_clock(cleared), "2027-01-06 04:55")
    one.read(BACK, old)
    assert one.lit() == set()
    one.read("2027-01-06 05:05", {**old, **closed("N0")})
    assert one.lit() == {"N0"}
    one.stands("2027-01-06 11:00", "2027-01-08 05:00", old)
    assert one.lit() == set()


def test_the_old_list_put_back_keeps_the_earliest_its_rows_were_seen() -> None:
    """N0 stood at the list's new address for nobody knows how long: that says nothing of when
    the rows beside it went up."""
    one, rows = OneList(address="old"), closed("D0", "D1", "D2")
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 12:00", rows)
    one.address = "new"
    one.read("2026-12-22 13:00", {**rows, **closed("N0")})
    one.stands("2026-12-22 14:00", "2026-12-22 18:00", rows)
    assert one.entry("N0").earliest is None
    before = one.entry("D0").earliest
    assert before == local("2026-12-21 12:00")
    one.empties("2026-12-22 19:00", "2027-01-04 04:30")
    one.read("2027-01-04 04:35", rows)
    assert one.lit() == set()
    assert one.entry("D0").earliest == before


@pytest.mark.parametrize(
    "rows",
    [
        closed("D0", "D1", "D2"),
        {**STORM, **closed("N0")},
        {**STORM, **closed("D0", text="2 Hour Delay")},
    ],
)
def test_any_other_list_after_15_days_is_a_new_storm(rows: dict[str, str]) -> None:
    one = _after(timedelta(days=15))
    one.read(BACK, rows)
    assert one.lit() == set(rows)


def test_a_smaller_list_since_does_not_make_the_old_one_new() -> None:
    """A church's row between the storm and its old copy: the last list of 3 rows is still it."""
    one = _after(timedelta(days=5), "2026-12-27 05:00")
    one.stands("2026-12-27 05:00", "2026-12-27 12:00", closed("N11"))
    one.empties("2026-12-27 13:00", "2027-01-06 04:55")
    one.read(BACK, STORM)
    assert one.lit() == set()


# --- what a quiet spell is ---------------------------------------------------------------------


def test_a_read_that_failed_neither_ends_nor_is_a_quiet_spell() -> None:
    for outcome in (Outcome.ERROR, Outcome.BLOCKED, Outcome.LATE, Outcome.DEFERRED):
        one = _after(timedelta(days=3), "2027-01-06 05:00")
        one.read("2027-01-06 05:10", {}, outcome=outcome)
        one.read("2027-01-06 05:15", closed("D0", "N0"))
        assert one.lit() == {"D0", "N0"}, outcome
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 18:00", STORM)
    one.read("2026-12-22 19:00", {})
    one.read("2026-12-22 19:05", {})
    one.read("2026-12-23 12:00", {})
    one.read("2026-12-24 05:00", {})  # 34 hours after the first empty read, then none
    one.read("2026-12-24 07:10", {}, outcome=Outcome.ERROR)
    one.read("2026-12-24 07:20", closed("D0", "N0"))
    assert one.lit() == {"N0"}


def test_a_spell_starts_again_after_36_hours_with_no_good_read() -> None:
    """The list may have shown anything while nobody read it."""
    one = _after(timedelta(days=5), "2026-12-29 05:00")
    one.read("2026-12-30 18:00", {})  # 37 hours after the read before it
    one.read("2026-12-31 05:00", closed("D0", "N0"))
    assert one.lit() == {"N0"}
    one = _after(timedelta(days=5), "2026-12-29 05:00")
    one.empties("2026-12-30 18:00", "2027-01-04 04:30")
    one.read("2027-01-04 04:35", closed("D0", "N0"))
    assert one.lit() == {"D0", "N0"}


@pytest.mark.parametrize("last", [True, False])
def test_an_empty_read_judged_from_old_rows_is_no_quiet_spell(last: bool) -> None:
    """The page still shows them: one new row on it, and all of them read as current again."""
    one = OneList()
    one.empties("2026-12-18 06:00", "2026-12-21 12:00")
    one.stands("2026-12-21 18:00", "2026-12-22 18:00", STORM)
    one.empties("2026-12-22 19:00", "2027-01-03 12:00", stale=last)
    one.empties("2027-01-03 18:00", "2027-01-04 04:30", stale=not last)
    one.read("2027-01-04 04:35", closed("D0", "D1", "N0"))
    assert one.lit() == {"N0"}


def test_a_pass_tells_the_ledger_which_empty_reads_are_old(tmp_path: Path) -> None:
    now = at("2026-11-20 11:05")
    for stale in (False, True):
        world = _world()
        folder = tmp_path / str(stale)
        ingest = _ingest(world, folder)
        found = row(ALPHA_SCHOOL, "Closed due to snow")
        reads = [(74, Outcome.EMPTY, ()), (72, Outcome.OK, (found,))]
        reads += [(hours, Outcome.EMPTY, ()) for hours in (50, 49, 40, 30, 20, 10, 1)]
        for hours, outcome, rows in reads:
            when = now - timedelta(hours=hours)
            old = stale and outcome is Outcome.EMPTY
            ingest.run_pass([SourceRead(A, outcome, when, rows, stale=old)], when)
        new = row("SYNTHETIC Never Seen", "Closed due to snow")
        report = ingest.run_pass([SourceRead(A, Outcome.OK, now, (found, new))], now)
        assert report.exit is Exit.OK
        assert _published(folder) == (set() if stale else {(0, "CLOSED")})


# --- the stored state --------------------------------------------------------------------------


def test_a_quiet_spell_and_the_rows_after_it_carry_over_a_reload(tmp_path: Path) -> None:
    path = tmp_path / "ledger.sqlite"
    one = _after(timedelta(days=13), "2027-01-04 04:35", ledger=Ledger(path))
    for when, rows in (
        ("2027-01-04 04:35", closed("D0")),
        ("2027-01-04 04:40", closed("D0", "D1")),
        ("2027-01-04 04:45", closed("D0", "D1", "N0")),
    ):
        one.lit()
        one.ledger.close()  # a hand-over to the next run
        one = OneList(Ledger(path))
        one.read(when, rows)
    assert one.lit() == {"D0", "D1", "N0"}


def test_a_ledger_from_before_the_spell_columns_counts_from_its_first_empty_read(
    tmp_path: Path,
) -> None:
    for landed, lit in (("2026-12-30 12:00", {"D0", "N0"}), ("2027-01-03 12:00", {"N0"})):
        path = tmp_path / f"{landed[:10]}.sqlite"
        one = _after(timedelta(days=5), "2026-12-27 12:00", ledger=Ledger(path))
        one.empties("2026-12-27 12:00", landed)
        one.ledger.close()
        _from_before(path)
        one = OneList(Ledger(path))  # the new code's first run
        after = _clock(datetime.fromisoformat(landed) + timedelta(minutes=5))
        one.empties(after, "2027-01-04 04:30")
        one.read("2027-01-04 04:35", closed("D0", "N0"))
        assert one.lit() == lit, landed
        one.ledger.close()
        with closing(sqlite3.connect(path)) as db:
            assert db.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION


@pytest.mark.parametrize(
    ("landed", "lit"), [("2026-12-30 12:00", False), ("2027-01-05 12:00", True)]
)
def test_a_ledger_from_before_the_columns_knows_the_last_list_it_still_holds(
    tmp_path: Path, landed: str, lit: bool
) -> None:
    """The storm's list was cleared on Dec 21 at 5 AM: the ledger holds it for 14 days."""
    path = tmp_path / "ledger.sqlite"
    one = _after(timedelta(days=5), "2026-12-26 05:00", ledger=Ledger(path))
    one.empties("2026-12-26 05:00", landed)
    one.ledger.close()
    _from_before(path)
    one = OneList(Ledger(path))
    after = _clock(datetime.fromisoformat(landed) + timedelta(minutes=5))
    one.empties(after, "2027-01-07 04:55")
    one.ledger.close()  # a hand-over to the next run
    one = OneList(Ledger(path))
    one.read("2027-01-07 05:00", STORM)
    assert one.lit() == (set(STORM) if lit else set())


@pytest.mark.parametrize(
    ("until", "lit"), [("2027-01-03 18:00", {"N0"}), ("2027-01-01 18:00", {"D0", "N0"})]
)
def test_rows_seen_by_code_that_kept_no_spell_void_it(
    tmp_path: Path, until: str, lit: set[str]
) -> None:
    """The code from before is run again for a while, and the list has rows meanwhile."""
    path = tmp_path / "ledger.sqlite"
    one = _after(timedelta(days=3), "2026-12-26 12:00", ledger=Ledger(path))
    one.ledger.close()
    with closing(sqlite3.connect(path)) as db:
        kept = db.execute("SELECT quiet_since, woke_from FROM sources").fetchone()
    assert kept[0] is not None
    one = OneList(Ledger(path))
    one.stands("2026-12-29 18:00", until, closed("D0", "D1"))
    one.ledger.close()
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("UPDATE sources SET quiet_since = ?, woke_from = ?", kept)  # as it left them
    one = OneList(Ledger(path))
    cleared = datetime.fromisoformat(until) + timedelta(hours=1)
    one.empties(_clock(cleared), "2027-01-04 04:30")
    one.read("2027-01-04 04:35", closed("D0", "N0"))
    assert one.lit() == lit

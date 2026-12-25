"""The last word of a listing stays its last word when the listing leaves the list, and a
reworded listing that still says what it said keeps its days (:mod:`snowlight.live.resolve`,
"Successors"): through the real status reader, the ledger, the resolver and the merge. Every
school, station and status here is SYNTHETIC: one school in the Eastern zone, its line on a
list of 12 others, from Monday, Dec 14 to Wednesday, Dec 16, 2026."""

import random
import sqlite3
from collections.abc import Callable, Mapping, Sequence
from contextlib import closing
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from live.test_publish import Host, equal
from live.world import EASTERN, NEW_YORK, World, lit, row, station
from snowlight.live.history import ChangeLog, Shown, school_past, timeline
from snowlight.live.ledger import FLAP, Ledger, Outcome, SeenRow, Start
from snowlight.live.publish import CLOSINGS, Exit, LivePublisher
from snowlight.live.resolve import CachedReader, DayClaim, Derived, Resolved, RowResult, f5_reader
from snowlight.live.season import edition_ids, final_statuses
from snowlight.output import JSONValue
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import ClosingsFile
from snowlight.schemas.vocab import Reason, Status

F5 = CachedReader(f5_reader())
NAME = "SYNTHETIC Eastern School"
SCHOOL = 10
"""The school's index in the SYNTHETIC directory."""
MAIN, OTHER = "gray-synthetic", "tegna-synthetic"
MON, TUE, WED = date(2026, 12, 14), date(2026, 12, 15), date(2026, 12, 16)
THU, MON2 = date(2026, 12, 17), date(2026, 12, 21)
FILLER = [row(f"SYNTHETIC Other {number}", "Closed Friday") for number in range(12)]


def t(day: date, clock: str) -> datetime:
    """A UTC instant from a day and a clock time in the Eastern zone."""
    hour, minute = (int(part) for part in clock.split(":"))
    local = datetime(day.year, day.month, day.day, hour, minute, tzinfo=ZoneInfo(NEW_YORK))
    return local.astimezone(UTC)


def mine(text: str | SeenRow) -> SeenRow:
    return row(NAME, text) if isinstance(text, str) else text


@dataclass
class Lists:
    """Two stations' lists read into one ledger; each was read on the school days before."""

    world: World = field(default_factory=lambda: World(reader=F5))
    start: datetime = field(default_factory=lambda: t(MON, "12:00"))
    now: datetime = field(init=False)
    lines: dict[str, list[SeenRow]] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.world.stations[OTHER] = station(OTHER)
        for source in (MAIN, OTHER):
            self.lines[source] = list(FILLER)
            for when in (*(t(date(2026, 12, day), "12:00") for day in (10, 11)), self.start):
                self.world.read(when, FILLER, source=source)
        self.now = self.start

    def _read(self, when: datetime, source: str) -> Outcome:
        rows = self.lines[source]
        self.now = when
        found = self.world.read(
            when, rows, source=source, outcome=Outcome.OK if rows else Outcome.EMPTY
        )
        self.world.resolve()
        return found

    def say(
        self,
        when: datetime,
        *texts: str | SeenRow,
        source: str = MAIN,
        before: datetime | None = None,
        seen: datetime | None = None,
    ) -> None:
        """The school's lines on a list from ``when`` on (none: its line is gone). The list was
        last read at ``before`` (5 minutes earlier when not given) and is next read at ``seen``
        (at once when not given): every read between them failed."""
        before = before or when - timedelta(minutes=5)
        if before > self.now:
            self._read(before, source)
        self.lines[source] = [*map(mine, texts), *FILLER]
        assert self._read(seen or when, source) is Outcome.OK

    def empty(self, when: datetime, *, minutes: int = 30, source: str = MAIN) -> None:
        """The list is empty from ``when`` on: the first read is not believed, the next is."""
        self.lines[source] = []
        assert self._read(when, source) is Outcome.PARTIAL
        assert self._read(when + timedelta(minutes=minutes), source) is Outcome.EMPTY

    def shown(self, when: datetime | None = None) -> dict[date, str]:
        """The school's statuses at ``when`` (a minute after the last read), by day."""
        merged = self.world.publish(when or self.now + timedelta(minutes=1))
        return {
            date.fromisoformat(day): status
            for (school, day), status in lit(merged).items()
            if school == SCHOOL
        }

    def rest_of(self, day: date) -> set[str | None]:
        """Every answer for ``day`` from the last read to a minute before its midnight."""
        moments = [self.now + timedelta(minutes=1)]
        while moments[-1] < t(day, "23:29"):
            moments.append(moments[-1] + timedelta(minutes=30))
        return {self.shown(moment).get(day) for moment in [*moments, t(day, "23:59")]}

    def results(self, source: str = MAIN) -> list[RowResult]:
        """The rows of the school's own listing, oldest first."""
        resolver = self.world.resolver()
        found = resolver.resolve(self.world.stations[source], self.world.last[source])
        return own_rows(self.world, found)


def own_rows(world: World, resolved: Resolved) -> list[RowResult]:
    ident = world.ledger.ident(resolved.source_id, mine("Closed"))
    return [result for result in resolved.rows if result.row.ident == ident]


# --- a changed status whose line or list goes ------------------------------------------------


@pytest.mark.parametrize("minutes", [5, 30])
@pytest.mark.parametrize("gone", ["list", "line"])
@pytest.mark.parametrize(
    ("first", "then", "status"),
    [
        ("2 Hour Delay", "Closed", "CLOSED"),
        ("2 Hour Delay", "Remote Learning", "REMOTE"),
        ("2 Hour Delay Tuesday", "Closed Tuesday", "CLOSED"),
        ("Remote Learning", "Closed", "CLOSED"),
        ("2 Hour Delay", "3 Hour Delay", "DELAYED"),
        ("Closed", "2 Hour Delay", "DELAYED"),
    ],
)
def test_a_changed_status_stays_through_its_day_when_its_line_or_list_goes(
    first: str, then: str, status: str, gone: str, minutes: int
) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), first)
    lists.say(t(TUE, "8:00"), then)
    assert lists.shown() == {TUE: status}
    if gone == "list":
        lists.empty(t(TUE, "9:55"), minutes=minutes)
    else:
        lists.say(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {status}
    assert lists.shown(t(WED, "0:01")) == {}


def test_a_longer_delay_keeps_its_own_length_when_the_list_empties() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), "2 Hour Delay")
    lists.say(t(TUE, "7:00"), "3 Hour Delay")
    lists.empty(t(TUE, "9:55"))
    (closing,) = lists.world.publish(lists.now).closings
    assert (closing.status, closing.shift_minutes) == (Status.DELAYED, 180)


def test_a_closing_taken_back_to_a_delay_stays_a_delay_when_the_list_empties() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), "2 Hour Delay")
    lists.say(t(TUE, "8:00"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(TUE, "8:30"), "2 Hour Delay")
    before = lists.shown()
    assert before.get(TUE) != "CLOSED"
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {"DELAYED"}


@pytest.mark.parametrize("last", ["See website", "Open", "Closing canceled", "Closed Wednesday"])
def test_a_closing_whose_last_words_say_otherwise_never_comes_back(last: str) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(TUE, "8:00"), last)
    assert TUE not in lists.shown()
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


def test_two_lines_of_one_name_last_seen_together_are_both_kept() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), "Closed Tuesday", "2 Hour Delay Wednesday")
    lists.empty(t(TUE, "9:55"))
    assert [result.superseded for result in lists.results()] == [False, False]
    assert lists.shown(t(TUE, "20:00")) == {TUE: "CLOSED"}  # Wednesday's went before its day


# --- a status after words of the same line that gave none ------------------------------------

DETAIL = "2 Hour Delay, No AM Preschool"


@pytest.mark.parametrize("gone", [None, "list", "line"])
@pytest.mark.parametrize(
    ("first", "then", "status"),
    [
        (DETAIL, "Closed", "CLOSED"),
        (DETAIL, "Closed due to snow", "CLOSED"),
        (DETAIL, "Closed Tuesday", "CLOSED"),
        (DETAIL, "Remote Learning", "REMOTE"),
        (DETAIL, "2 Hour Delay", "DELAYED"),
        ("2 Hour Delay, No Breakfast", "Closed", "CLOSED"),
        ("On Time", "Closed", "CLOSED"),
        ("Open", "2 Hour Delay", "DELAYED"),
        ("Closing canceled", "2 Hour Delay", "DELAYED"),
    ],
)
def test_a_status_is_not_held_up_by_the_words_it_replaced_on_its_own_line(
    first: str, then: str, status: str, gone: str | None
) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:10"), first)
    assert lists.shown() == {}
    lists.say(t(TUE, "6:20"), then)
    assert lists.shown() == {TUE: status}
    if gone == "list":
        lists.empty(t(TUE, "9:55"))
    elif gone == "line":
        lists.say(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {status}


def test_a_closing_for_the_next_day_is_not_held_up_by_the_days_own_words() -> None:
    lists = Lists(start=t(MON, "4:00"))
    lists.say(t(MON, "5:30"), DETAIL)
    lists.say(t(MON, "20:00"), "Closed Tuesday")
    assert lists.shown() == {TUE: "CLOSED"}
    assert lists.rest_of(TUE) == {"CLOSED"}


def test_a_status_with_two_wordings_of_its_line_before_it_lights() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:10"), "2 Hour Delay")
    lists.say(t(TUE, "6:00"), "2 hour delay changed to closed")
    lists.say(t(TUE, "6:20"), "Closed")
    assert lists.rest_of(TUE) == {"CLOSED"}


def test_a_second_list_that_says_closed_too_does_not_darken_the_school() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:10"), DETAIL)
    lists.say(t(TUE, "6:05"), "Closed", source=OTHER)
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(TUE, "6:20"), "Closed")
    assert lists.rest_of(TUE) == {"CLOSED"}


@pytest.mark.parametrize("says", ["Open", DETAIL])
@pytest.mark.parametrize("clock", ["5:10", "5:40"])
def test_another_lists_words_still_hold_up_a_status_that_may_be_older(
    says: str, clock: str
) -> None:
    # the new words may re-render the old ones, so what another list said since stands
    lists = Lists()
    lists.say(t(TUE, "5:10"), DETAIL)
    lists.say(t(TUE, clock), says, source=OTHER)
    lists.say(t(TUE, "6:20"), "Closed")
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize("last", ["Closing canceled", "Open", DETAIL])
def test_words_that_take_a_status_back_still_darken_it(last: str) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:10"), "On Time")
    lists.say(t(TUE, "5:40"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(TUE, "6:20"), last)
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize("between", ["Open", "On Time", "Closing canceled", DETAIL])
@pytest.mark.parametrize(
    ("first", "then", "back"),
    [
        ((TUE, "5:10"), (TUE, "5:40"), (TUE, "6:10")),  # soon
        ((TUE, "5:10"), (TUE, "5:40"), (TUE, "9:15")),  # after 3 hours: a new appearance
    ],
)
def test_an_old_copy_of_a_closing_does_not_light_over_the_words_after_it(
    between: str, first: tuple[date, str], then: tuple[date, str], back: tuple[date, str]
) -> None:
    # the page may be an old copy, from before the words that took the closing back
    lists = Lists()
    lists.say(t(*first), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(*then), between)
    assert lists.shown() == {}
    lists.say(t(*back), "Closed")
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize("between", ["Open", "On Time"])
def test_an_old_copy_from_the_day_before_does_not_light_over_an_open(between: str) -> None:
    lists = Lists(start=t(MON, "4:00"))
    lists.say(t(MON, "5:10"), "Closed")
    lists.say(t(MON, "18:00"), between)
    lists.say(t(TUE, "5:30"), "Closed")
    assert lists.rest_of(TUE) == {None}


def _hand_over(lists: Lists, path: Path, *, again: bool) -> None:
    """Every row of the ledger as code from before the column ``back_from`` leaves it: in a file
    without the column or, after a second hand-over (``again``), in one that has it, where that
    code writes its rows without naming it."""
    lists.world.ledger.close()
    with closing(sqlite3.connect(path)) as db, db:
        if again:
            db.execute("CREATE TEMP TABLE old AS SELECT * FROM rows")
            db.execute("ALTER TABLE old DROP COLUMN back_from")
            db.execute("DELETE FROM rows")
            db.execute(
                "INSERT INTO rows (key, source_id, hi, lo, start, row_stamp, last_seen,"
                " absent_since, gone, ident, pred, lapsed, earliest) SELECT * FROM old"
            )
        else:
            db.execute("ALTER TABLE rows DROP COLUMN back_from")
    lists.world.ledger = Ledger(path)


@pytest.mark.parametrize("again", [False, True])
@pytest.mark.parametrize(
    ("first", "between", "back"),
    [((MON, "5:10"), (MON, "18:00"), (TUE, "5:30")), ((TUE, "5:10"), (TUE, "5:40"), (TUE, "9:15"))],
)
def test_an_old_copy_read_by_code_from_before_does_not_light_after_the_hand_over(
    first: tuple[date, str],
    between: tuple[date, str],
    back: tuple[date, str],
    again: bool,
    tmp_path: Path,
) -> None:
    # whether its words were on the list before is not known: that code did not say
    path = tmp_path / "ledger.sqlite"
    lists = Lists(world=World(reader=F5, ledger=Ledger(path)), start=t(MON, "4:00"))
    lists.say(t(*first), "Closed")
    lists.say(t(*between), "Open")
    lists.say(t(*back), "Closed")
    _hand_over(lists, path, again=again)
    lists._read(lists.now + timedelta(minutes=5), MAIN)
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize(("gone", "status"), [("16:00", "CLOSED"), ("20:00", None)])
def test_words_last_on_the_list_a_day_and_a_half_ago_are_no_old_copy(
    gone: str, status: str | None
) -> None:
    lists = Lists(start=t(MON, "4:00"))
    lists.say(t(MON, "5:10"), "Closed")
    lists.say(t(MON, gone))
    lists._read(t(TUE, "12:00"), MAIN)
    lists.say(t(WED, "5:10"), "On Time")
    lists.say(t(WED, "6:20"), "Closed")
    assert lists.rest_of(WED) == {status}


# --- posted the day before, reworded on the day ----------------------------------------------

type Say = tuple[date, str, str]


@pytest.mark.parametrize("gone", ["list", "line"])
@pytest.mark.parametrize(
    ("said", "status"),
    [
        ([(MON, "19:00", "Closed tomorrow"), (TUE, "0:10", "Closed today")], "CLOSED"),
        ([(MON, "15:00", "Closed Tuesday"), (TUE, "8:50", "Closed")], "CLOSED"),
        ([(MON, "19:00", "2 Hour Delay tomorrow"), (TUE, "0:10", "2 Hour Delay today")], "DELAYED"),
        (
            [
                (MON, "19:00", "Closed tomorrow"),
                (TUE, "0:10", "Closed today"),
                (TUE, "5:00", "Closed"),
                (TUE, "7:00", "Closed due to snow"),
            ],
            "CLOSED",
        ),
    ],
)
def test_a_status_posted_the_day_before_and_reworded_on_the_day_stays_lit(
    said: Sequence[Say], status: str, gone: str
) -> None:
    lists = Lists()
    for day, clock, text in said:
        lists.say(t(day, clock), text)
        assert lists.shown() == {TUE: status}, text
    assert lists.results()[-1].row.start is Start.REWORDED
    assert lists.results()[-1].derived.claims == ()  # the new words light nothing themselves
    if gone == "list":
        lists.empty(t(TUE, "9:55"))
    else:
        lists.say(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {status}


@pytest.mark.parametrize("back", ["Closing canceled", "Open"])
def test_a_reworded_closing_taken_back_goes_dark_and_stays_dark(back: str) -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed tomorrow")
    lists.say(t(TUE, "0:10"), "Closed today")
    assert lists.shown(t(TUE, "7:50")) == {TUE: "CLOSED"}
    lists.say(t(TUE, "8:00"), back)
    assert lists.shown() == {}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize(
    ("first", "then"),
    [
        ("Closed Tuesday", "Closed tomorrow"),  # moved to Wednesday
        ("2 Hour Delay Tuesday", "3 Hour Delay today"),  # another length: never two hours
        ("2 Hour Delay Tuesday", "Closed tomorrow"),
        ("Closed Tuesday", "May be closed today"),
        ("Closed Tuesday", "High school closed today"),
    ],
)
def test_reworded_words_that_say_something_else_never_keep_the_old_day(
    first: str, then: str
) -> None:
    lists = Lists()
    lists.say(t(MON, "15:00"), first)
    assert TUE in lists.shown()
    lists.say(t(TUE, "6:00"), then)
    assert TUE not in lists.shown()
    (kept, *_) = lists.results()
    assert kept.superseded
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


def test_an_old_row_keeps_only_the_days_the_new_words_repeat() -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed Tuesday and Wednesday")
    assert lists.shown() == {TUE: "CLOSED"}  # Wednesday is outside the day window until later
    lists.say(t(TUE, "0:10"), "Closed today")
    lists.empty(t(TUE, "9:55"))
    assert lists.shown(t(TUE, "20:00")) == {TUE: "CLOSED"}
    assert lists.shown(t(WED, "8:00")) == {}


@pytest.mark.parametrize("opened", [(MON, "21:00"), (TUE, "7:00")])
def test_another_stations_later_open_still_darkens_a_reworded_closing(
    opened: tuple[date, str],
) -> None:
    # the old row keeps its own posting time, so words posted after it win, whether they came
    # before the rewording or after it
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed tomorrow")
    if opened[0] == MON:
        lists.say(t(*opened), "Open Tuesday", source=OTHER)
        assert lists.shown() == {}
    lists.say(t(TUE, "0:10"), "Closed today")
    if opened[0] == TUE:
        assert lists.shown(t(TUE, "6:50")) == {TUE: "CLOSED"}
        lists.say(t(*opened), "Open Tuesday", source=OTHER)
    assert lists.shown() == {}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


# --- new words first read some time after they were put up -------------------------------------

type Moment = tuple[date, str]


@pytest.mark.parametrize(
    ("first", "then", "before", "put", "seen"),
    [
        # narrowed to Monday two minutes before midnight, read at an ordinary next read
        (
            (MON, "9:00", "Closed Monday and Tuesday"),
            "Closed today",
            (MON, "23:55"),
            (MON, "23:58"),
            (TUE, "0:25"),
        ),
        # narrowed while the reads failed all night
        (
            (MON, "9:00", "Closed Monday and Tuesday"),
            "Closed today",
            (MON, "18:30"),
            (MON, "18:31"),
            (TUE, "5:00"),
        ),
        (
            (MON, "9:00", "2 Hour Delay Monday and Tuesday"),
            "2 Hour Delay today",
            (MON, "18:30"),
            (MON, "18:31"),
            (TUE, "5:00"),
        ),
        # "Closed" put up on Monday morning is Monday's
        (
            (MON, "8:00", "Closed Monday and Tuesday"),
            "Closed",
            (MON, "9:00"),
            (MON, "9:01"),
            (TUE, "5:00"),
        ),
        # at 1 PM it may be either day's
        (
            (MON, "9:00", "Closed Monday and Tuesday"),
            "Closed",
            (MON, "12:30"),
            (MON, "13:00"),
            (MON, "15:30"),
        ),
        # the last read is from the day before the one the words were put up on
        (
            (MON, "15:00", "Closed Tuesday and Wednesday"),
            "Closed today",
            (MON, "23:00"),
            (TUE, "18:31"),
            (WED, "5:00"),
        ),
        (
            (TUE, "5:00", "Closed Tuesday and Wednesday"),
            "Closed today",
            (TUE, "18:30"),
            (TUE, "18:31"),
            (WED, "5:00"),
        ),
        # moved to another day, not narrowed: to Monday in its morning, to Tuesday on Monday night
        (
            (MON, "10:00", "Closed tomorrow"),
            "Closed today",
            (MON, "11:25"),
            (MON, "11:30"),
            (TUE, "5:00"),
        ),
        (
            (MON, "15:00", "Closed Wednesday"),
            "Closed tomorrow",
            (MON, "19:55"),
            (MON, "20:00"),
            (TUE, "5:00"),
        ),
    ],
)
@pytest.mark.parametrize("emptied", [False, True])
def test_new_words_that_may_have_dropped_the_day_before_we_read_them_never_keep_it(  # noqa: PLR0913 - one row of the table
    first: Say, then: str, before: Moment, put: Moment, seen: Moment, *, emptied: bool
) -> None:
    lists = Lists(start=t(MON, "4:00"))
    lists.say(t(first[0], first[1]), first[2])
    lists.say(t(*put), then, before=t(*before), seen=t(*seen))
    assert lists.results()[-1].derived.repeats == ()
    if emptied:
        lists.empty(lists.now + timedelta(minutes=30))
    assert lists.shown() == {}
    for day in (TUE, WED):
        assert lists.rest_of(day) == {None}


@pytest.mark.parametrize(
    ("first", "then"),
    [
        ("Closed tomorrow", "Closed today"),
        ("Closed Tuesday", "Closed today"),
        ("Closed Tuesday", "Closed"),
        ("2 Hour Delay tomorrow", "2 Hour Delay today"),
    ],
)
@pytest.mark.parametrize(
    ("before", "put", "seen"),
    [
        ((MON, "23:55"), (MON, "23:58"), (TUE, "0:25")),
        ((MON, "23:55"), (TUE, "0:10"), (TUE, "0:25")),
        ((MON, "18:30"), (TUE, "0:10"), (TUE, "5:00")),  # the reads failed all night
    ],
)
def test_words_changed_around_midnight_keep_the_new_day(
    first: str, then: str, before: Moment, put: Moment, seen: Moment
) -> None:
    lists = Lists()
    lists.say(t(MON, "17:00"), first)
    was = lists.shown()
    assert set(was) == {TUE}
    lists.say(t(*put), then, before=t(*before), seen=t(*seen))
    assert lists.shown() == was
    assert lists.rest_of(TUE) == {was[TUE]}


def test_words_that_dropped_one_old_day_at_midnight_repeat_the_other_only() -> None:
    # put up before midnight they are Monday's and Wednesday's, after it Tuesday's and Wednesday's
    for put, days in ((t(MON, "23:58"), {WED}), (t(TUE, "0:10"), {WED}), (t(TUE, "6:00"), None)):
        lists = Lists()
        lists.say(t(MON, "17:00"), "Closed Tuesday and Wednesday")
        before = None if days is None else t(MON, "23:55")
        seen = None if days is None else t(TUE, "0:25")
        lists.say(put, "Closed today and Wednesday", before=before, seen=seen)
        repeated = {claim.day for claim in lists.results()[-1].derived.repeats}
        assert repeated == (days or {TUE, WED})
        assert (TUE in lists.shown()) is (days is None)


def test_words_unread_for_longer_than_a_row_may_be_dated_over_repeat_nothing() -> None:
    lists = Lists()
    lists.say(t(MON, "15:00"), "Closed Wednesday")
    lists.say(t(WED, "4:00"), "Closed on Wednesday", before=t(MON, "15:30"), seen=t(WED, "5:00"))
    assert lists.shown() == {}


# --- new words after a quiet spell -------------------------------------------------------------


def _next_storm(first: str, gone: datetime, then: str, back: datetime) -> Lists:
    """The school's line says ``first`` on Monday evening, leaves the list at ``gone`` and is
    back at ``back`` saying ``then``; the list is read every 3 hours between and shows
    nothing new."""
    lists = Lists()
    lists.say(t(MON, "18:40"), first)
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(gone)
    while lists.now < back - timedelta(hours=3):
        lists._read(lists.now + timedelta(hours=3), MAIN)
    lists.say(back, then)
    return lists


@pytest.mark.parametrize(
    ("first", "then"),
    [
        ("Closed Tuesday", "Closed Monday"),
        ("Closed Tuesday", "Closed Monday due to snow"),
        ("Closed Tuesday, December 15", "Closed Monday, December 21"),
        ("Closed Tuesday", "Closed 12/21"),
        ("Closed", "Closed Monday"),
    ],
)
def test_new_words_after_a_quiet_spell_of_days_are_dated_as_any_new_line(
    first: str, then: str
) -> None:
    # the last read before them did not hold the line, and it had not for five days: they are
    # no rewording of last week's closing, though nothing else came up on the list since
    lists = _next_storm(first, t(TUE, "16:00"), then, t(date(2026, 12, 20), "18:40"))
    assert lists.shown() == {MON2: "CLOSED"}
    assert lists.results()[-1].row.start is Start.WARM
    assert lists.rest_of(MON2) == {"CLOSED"}


@pytest.mark.parametrize("back", [(TUE, "23:00"), (WED, "7:00"), (WED, "18:00"), (THU, "3:30")])
def test_new_words_back_within_a_day_and_a_half_may_still_be_the_old_ones(
    back: tuple[date, str],
) -> None:
    # a list restored after a glitch, reworded: the old line, not a new one
    lists = _next_storm("Closed", t(TUE, "16:00"), "Closed due to snow", t(*back))
    assert lists.shown() == {}
    assert lists.results()[-1].row.start is Start.REWORDED


@pytest.mark.parametrize(
    ("first", "then"),
    [
        ("Closed Tuesday", "Closed Tuesday"),
        ("Closed", "Closed"),
        ("Closed", "Closed due to snow"),
        ("Closed Tuesday", "Closed tomorrow"),
        ("Closed Tuesday", "Closed"),
    ],
)
def test_the_same_words_or_words_that_name_no_day_stay_dark_after_a_quiet_spell(
    first: str, then: str
) -> None:
    # the old line may be back after a fault of days, and then they are for no day to come
    lists = _next_storm(first, t(TUE, "16:00"), then, t(MON2, "18:40"))
    assert lists.shown() == {}


def test_new_words_after_a_quiet_spell_and_a_gap_in_the_reads_stay_dark() -> None:
    # nobody read the list for two days: the words may be of any time since
    lists = Lists()
    lists.say(t(MON, "18:40"), "Closed Tuesday")
    lists.say(t(TUE, "16:00"))
    lists._read(t(THU, "16:00"), MAIN)
    sunday = date(2026, 12, 20)
    lists.say(t(sunday, "18:40"), "Closed", before=t(THU, "16:05"))
    assert lists.shown() == {}


# --- a storm of several days on one line ------------------------------------------------------

FRI = date(2026, 12, 18)


def _reads(lists: Lists, until: datetime) -> None:
    """The main list as it is, read every half hour up to ``until``."""
    while lists.now + timedelta(minutes=35) <= until:
        lists._read(lists.now + timedelta(minutes=30), MAIN)


@pytest.mark.parametrize("cleared", [False, True])
@pytest.mark.parametrize(
    "words",
    [
        ("Closed Tuesday", "Closed Wednesday", "Closed Thursday", "Closed Friday"),
        ("Closed 12/15", "Closed 12/16", "Closed 12/17", "Closed 12/18"),
        (
            "Closed Tuesday, December 15",
            "Closed Wednesday, December 16",
            "Closed Thursday, December 17",
            "Closed Friday, December 18",
        ),
        ("2 Hour Delay Tuesday", "Closed Wednesday", "Closed Thursday", "2 Hour Delay Friday"),
    ],
)
def test_a_line_changed_to_the_next_day_each_evening_lights_every_day(
    words: Sequence[str], cleared: bool
) -> None:
    # each evening's words name a later day than any before them: they are new, however long the
    # line has been up, whether it stays on the list or goes at noon with nothing new since
    lists = Lists()
    for eve, day, text in zip((MON, TUE, WED, THU), (TUE, WED, THU, FRI), words, strict=True):
        _reads(lists, t(eve, "18:00"))
        lists.say(t(eve, "18:00"), text)
        status = "DELAYED" if "Delay" in text else "CLOSED"
        assert lists.shown() == {day: status}, text
        _reads(lists, t(day, "7:00"))
        assert lists.shown() == {day: status}, text
        if cleared:
            lists.say(t(day, "12:00"))
            assert lists.shown() == {day: status}, text


@pytest.mark.parametrize(
    ("other", "shown"), [("Open Wednesday", {}), ("Closed Wednesday", {WED: "CLOSED"})]
)
def test_a_line_that_was_away_is_no_newer_than_what_was_said_meanwhile(
    other: str, shown: Mapping[date, str]
) -> None:
    # the list was read without the line from noon to 6:00 PM, which may have been a fault, so
    # an "open" another station posted at 3:00 PM may be the later word
    lists = Lists()
    lists.say(t(MON, "18:00"), "Closed Tuesday")
    _reads(lists, t(TUE, "12:00"))
    lists.say(t(TUE, "12:00"))
    lists.say(t(TUE, "15:00"), other, source=OTHER)
    _reads(lists, t(TUE, "18:00"))
    lists.say(t(TUE, "18:00"), "Closed Wednesday")
    assert lists.shown() == shown


def test_a_closing_of_the_second_day_stays_lit_when_its_line_is_reworded() -> None:
    # 37 hours after the listing first said Tuesday, but 13 after it first said Wednesday
    lists = Lists()
    lists.say(t(MON, "18:00"), "Closed Tuesday")
    _reads(lists, t(TUE, "18:00"))
    lists.say(t(TUE, "18:00"), "Closed Wednesday")
    _reads(lists, t(WED, "7:05"))
    lists.say(t(WED, "7:05"), "Closed Wednesday due to snow")
    assert lists.shown() == {WED: "CLOSED"}


@pytest.mark.parametrize(
    ("clock", "shown"),
    [("16:00", {WED: "CLOSED"}), ("19:00", {})],
)
def test_words_for_a_new_day_win_over_older_words_only(
    clock: str, shown: Mapping[date, str]
) -> None:
    # another station's "open" for Wednesday: posted before the line was changed to Wednesday,
    # or after it
    lists = Lists()
    lists.say(t(MON, "18:00"), "Closed Tuesday")
    if clock == "16:00":
        lists.say(t(TUE, clock), "Open Wednesday", source=OTHER)
    _reads(lists, t(TUE, "18:00"))
    lists.say(t(TUE, "18:00"), "Closed Wednesday")
    if clock == "19:00":
        lists.say(t(TUE, clock), "Open Wednesday", source=OTHER)
    assert lists.shown() == shown


@pytest.mark.parametrize(
    ("first", "then"),
    [
        ("Closed Wednesday", "Closed Wednesday due to snow"),  # the same day
        ("Closed Tuesday and Wednesday", "Closed Wednesday"),  # a day it said before
        ("Closed until further notice", "Closed Wednesday"),  # it said Wednesday too
    ],
)
def test_words_for_a_day_the_line_said_before_are_no_newer_than_it(first: str, then: str) -> None:
    # they may only re-render the old posting, so an "open" posted since then still darkens them
    lists = Lists()
    lists.say(t(MON, "18:00"), first)
    lists.say(t(TUE, "0:30"), "Open Wednesday", source=OTHER)
    _reads(lists, t(TUE, "5:00"))
    lists.say(t(TUE, "5:00"), then)
    assert WED not in lists.shown()


@pytest.mark.parametrize(("other", "status"), [("Open Thursday", None), (None, "CLOSED")])
def test_a_line_back_after_an_old_copy_is_no_newer_than_what_was_said_meanwhile(
    other: str | None, status: str | None
) -> None:
    # an old copy of the page brings Wednesday's line back for some hours of the night, and then
    # Thursday's is back: it was up before the other station's "open"
    lists = Lists()
    lists.say(t(TUE, "18:00"), "Closed Wednesday")
    lists.say(t(WED, "12:30"))
    lists.say(t(WED, "20:00"), "Closed Thursday")
    lists.say(t(WED, "21:00"), "Closed Wednesday")
    if other is not None:
        lists.say(t(WED, "23:20"), other, source=OTHER)
    lists.say(t(THU, "3:30"), "Closed Thursday")
    assert lists.rest_of(THU) == {status}


@pytest.mark.parametrize(
    "said",
    [
        [(MON, "17:00", "Closed Tuesday"), (MON, "21:00", "2 Hour Delay Tuesday")],
        [
            (MON, "5:00", "Closed Monday"),  # the storm's second day
            (MON, "17:00", "Closed Tuesday"),
            (MON, "21:00", "2 Hour Delay Tuesday"),
        ],
        [(MON, "17:00", "2 Hour Delay Tuesday"), (MON, "21:00", "3 Hour Delay Tuesday")],
    ],
)
def test_an_old_copy_does_not_take_back_another_status_of_the_day_it_names(
    said: Sequence[Say],
) -> None:
    lists = Lists(start=t(MON, "4:00"))
    for day, clock, text in said:
        lists.say(t(day, clock), text)
    assert set(lists.shown()) == {TUE}
    lists.say(t(TUE, "5:30"), said[-2][2])
    assert lists.rest_of(TUE) == {None}
    # only that day: the storm's next days are words the line never had
    lists.say(t(TUE, "18:00"), "Closed Wednesday")
    assert lists.shown() == {WED: "CLOSED"}
    lists.say(t(WED, "18:00"), "Closed Thursday")
    assert lists.shown() == {THU: "CLOSED"}


@pytest.mark.parametrize(
    "text",
    [
        "Closed Tuesday due to snow",  # the same day in other words
        "Closed Tuesday and Wednesday",
        "Closed tomorrow",  # Tuesday, if it was written on Monday
    ],
)
def test_words_that_may_be_as_old_as_an_old_copy_s_light_nothing(text: str) -> None:
    lists = Lists(start=t(MON, "4:00"))
    lists.say(t(MON, "17:00"), "Closed Tuesday")
    lists.say(t(MON, "21:00"), "2 Hour Delay Tuesday")
    lists.say(t(TUE, "5:30"), "Closed Tuesday")
    lists.say(t(TUE, "9:00"), text)
    assert lists.shown() == {}


@pytest.mark.parametrize(
    ("said", "day", "status"),
    [
        # words that name no day are each morning's own
        (
            [(TUE, "5:30", "Closed"), (TUE, "21:00", "2 Hour Delay"), (WED, "5:30", "Closed")],
            WED,
            "CLOSED",
        ),
        (
            [(MON, "5:30", "2 Hour Delay"), (TUE, "5:30", "Closed"), (WED, "5:30", "2 Hour Delay")],
            WED,
            "DELAYED",
        ),
        # every wording closes the day they share, whatever else they say
        (
            [
                (MON, "17:00", "Closed Tuesday"),
                (MON, "20:00", "Closed Tuesday and Wednesday"),
                (TUE, "5:30", "Closed Tuesday"),
            ],
            TUE,
            "CLOSED",
        ),
        (
            [
                (MON, "17:00", "Closed Tuesday"),
                (MON, "20:00", "Closed until further notice"),
                (TUE, "5:30", "Closed Tuesday"),
            ],
            TUE,
            "CLOSED",
        ),
        # words the line never had are no old copy
        (
            [(MON, "17:00", "2 Hour Delay Tuesday"), (TUE, "5:30", "Closed Tuesday")],
            TUE,
            "CLOSED",
        ),
    ],
)
def test_words_back_on_the_line_light_when_nothing_of_their_day_was_taken_back(
    said: Sequence[Say], day: date, status: str
) -> None:
    lists = Lists(start=t(MON, "4:00"))
    for when, clock, text in said:
        lists.say(t(when, clock), text)
    assert lists.rest_of(day) == {status}


# --- what a kept closing shows, and how it is counted ------------------------------------------


@pytest.mark.parametrize(
    ("first", "then", "reason"),
    [
        ("Closed tomorrow; staff report", "Closed today; Staff do not report", None),
        ("Closed tomorrow; staff report", "Closed today", None),
        ("Closed tomorrow due to snow", "Closed today due to power outage", None),
        ("Closed tomorrow due to snow", "Closed today", None),
        ("Closed tomorrow due to snow", "Closed today due to snow", Reason.WINTER_STORM),
    ],
)
def test_a_kept_closing_shows_no_detail_or_reason_the_new_words_do_not_give(
    first: str, then: str, reason: Reason | None
) -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), first)
    (before,) = lists.world.publish(t(MON, "19:01")).closings
    assert before.details or before.reason is Reason.WINTER_STORM
    lists.say(t(TUE, "0:10"), then)
    for emptied in (False, True):
        if emptied:
            lists.empty(t(TUE, "9:55"))
        (closing,) = lists.world.publish(lists.now + timedelta(minutes=1)).closings
        assert (closing.day, closing.status) == (TUE, Status.CLOSED)
        assert (closing.details, closing.reason) == ((), reason)


def test_a_closing_still_listed_in_new_words_is_not_counted_as_vanished() -> None:
    lists = Lists()
    lists.say(t(MON, "23:40"), "Closed tomorrow")
    lists.say(t(TUE, "0:10"), "Closed today")
    merged = lists.world.publish(lists.now)
    (held,) = merged.held_vanishes  # a release of the emergency stop still takes it as gone
    assert (held.school, held.day, held.reworded) == (SCHOOL, TUE, True)
    assert (merged.counts["held_reworded"], merged.counts["held_vanishes"]) == (1, 0)
    assert merged.fast_vanishes == ()  # reworded after half an hour, and still there
    lists.empty(t(TUE, "9:55"))
    merged = lists.world.publish(lists.now)
    (held,) = merged.held_vanishes
    assert (held.gone_at, held.reworded) == (lists.now, False)
    assert (merged.counts["held_reworded"], merged.counts["held_vanishes"]) == (0, 1)
    assert merged.fast_vanishes == ()  # listed for ten hours


@pytest.mark.parametrize("stopped", [False, True])
def test_a_release_of_the_stop_does_not_light_a_kept_closing_again(
    tmp_path: Path, *, stopped: bool
) -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed tomorrow")
    lists.say(t(TUE, "0:10"), "Closed today")
    host = Host(tmp_path / "host")
    publisher = LivePublisher(
        host=host,
        directory=lists.world.dir,
        state_dir=tmp_path / "state",
        internal_dir=tmp_path / "internal",
    )
    if stopped:
        publisher.memory.redacted = frozenset({(EASTERN, TUE.isoformat())})
    now = lists.now + timedelta(minutes=1)
    report = publisher.publish(
        lists.world.publish(now), now=now, healthy_share=1.0, edition=equal(now)
    )
    assert report.exit is Exit.OK
    published = ClosingsFile.from_json_bytes(host.file(CLOSINGS)).closings()
    assert [closing.status for closing in published] == ([] if stopped else [Status.CLOSED])


# --- words that state when they were posted ---------------------------------------------------


@pytest.mark.parametrize(
    ("then", "keeps"),
    [
        ("Closed today", True),
        ("Closed today \u00b7 2h", True),  # posted at 2 or 3 AM: that day
        ("Closed today. Posted Tuesday 5:00 AM", True),
        (row(NAME, "Closed today", row_date="12/15/2026"), True),
        # posted on Monday, whose "today" is Monday, or on a day they do not say
        ("Closed today \u00b7 1d", False),
        ("Closed today \u00b7 9h", False),
        ("Closed today \u00b7 6h", False),  # an hour's rounding from Monday
        ("Closed today. Posted a few hours ago", False),
        ("Closed today \u00b7 a few hours ago", False),  # an age we cannot read
        ("Closed today. Posted Monday 7:00 PM", False),
        ("Closed today. Posted 12/14", False),
        ("Closed today. Updated 9:00 PM", False),
        (row(NAME, "Closed today", row_date="12/14/2026"), False),
        (row(NAME, "Closed today", row_date="SYNTHETIC"), False),
        (replace(row(NAME, "Closed today"), page_date="12/07/2026"), False),
    ],
)
def test_words_that_say_they_are_older_than_the_day_repeat_nothing(
    then: str | SeenRow, keeps: bool
) -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed tomorrow")
    lists.say(t(TUE, "6:00"), then)
    assert lists.shown() == ({TUE: "CLOSED"} if keeps else {})
    assert bool(lists.results()[-1].derived.repeats) is keeps
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == ({"CLOSED"} if keeps else {None})


def test_words_stamped_that_day_must_say_the_same_all_that_day() -> None:
    # "Closed" at 8 PM is Tuesday's; posted at noon, as its age allows, it may be Monday's
    for then, keeps in (("Closed", True), ("Closed \u00b7 8h", False), ("Closed. 12/14", False)):
        lists = Lists()
        lists.say(t(MON, "15:00"), "Closed Tuesday")
        lists.say(t(MON, "20:00"), then)
        assert bool(lists.results()[-1].derived.repeats) is keeps, then


# --- the stored form, a hand-over, a new day --------------------------------------------------


def test_the_days_of_a_possible_old_copy_are_kept_as_codes_and_read_back() -> None:
    claim = DayClaim(TUE, "closed", None, None, None, False)
    derived = Derived(withheld=None, taken_back=(claim,))
    stored = derived.to_json()
    assert stored["taken_back"] == [["2026-12-15", "closed", None, None, None, False]]
    assert Derived.from_json(stored) == derived
    assert "taken_back" not in Derived(withheld=None).to_json()
    with pytest.raises(ValueError, match="only codes"):
        Derived(withheld=None, taken_back=(replace(claim, kind="SYNTHETIC words"),)).to_json()


def test_repeats_are_kept_as_codes_and_a_row_stored_without_them_reads() -> None:
    claim = DayClaim(TUE, "delayed", "Winter storm", 120, None, False)
    derived = Derived(withheld=None, repeats=(claim,))
    stored = derived.to_json()
    assert stored["repeats"] == [["2026-12-15", "delayed", "Winter storm", 120, None, False]]
    assert Derived.from_json(stored) == derived
    plain = Derived(withheld=None).to_json()
    assert "repeats" not in plain
    assert Derived.from_json(plain).repeats == ()
    with pytest.raises(ValueError, match="only codes"):
        Derived(withheld=None, repeats=(replace(claim, kind="SYNTHETIC words"),)).to_json()
    with pytest.raises(ValueError, match="only codes"):
        Derived.from_json(
            {**plain, "repeats": [["2026-12-15", "closed", "SYNTHETIC words", None, None, False]]}
        )


@pytest.mark.parametrize("emptied", [False, True])
def test_a_carried_source_gives_what_the_run_before_it_gave(emptied: bool) -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed tomorrow")
    lists.say(t(TUE, "0:10"), "Closed today")
    if emptied:
        lists.empty(t(TUE, "9:55"))
    before = lists.results()
    assert [bool(result.derived.repeats) for result in before] == [False, True]
    world = lists.world
    carried = own_rows(world, world.resolver().resolve(world.stations[MAIN], (), carried=True))
    assert [(r.row.key, r.derived, r.present, r.superseded) for r in carried] == [
        (r.row.key, r.derived, r.present, r.superseded) for r in before
    ]
    assert [(r.superseded, bool(r.derived.claims)) for r in carried] == [
        (False, True),
        (False, False),
    ]


def test_a_new_version_only_darkens_a_reworded_closing() -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed tomorrow")
    lists.say(t(TUE, "0:10"), "Closed today")
    assert lists.shown() == {TUE: "CLOSED"}
    lists.world.version = "synthetic-next"
    assert lists.shown() == {}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


def test_the_rows_of_the_day_before_leave_todays_line_alone() -> None:
    lists = Lists()
    lists.say(t(MON, "15:05"), "2 Hour Delay today")
    lists.say(t(MON, "15:30"), "Closed today")
    lists.empty(t(MON, "16:00"))
    lists.say(t(TUE, "5:30"), "2 Hour Delay")
    assert lists.shown() == {TUE: "DELAYED"}
    *old, today = lists.results()
    assert not today.superseded
    assert all(result.superseded for result in old)
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {"DELAYED"}


# --- no closing the last words do not say -----------------------------------------------------

WORDS = (
    "Closed",
    "Closed today",
    "Closed tomorrow",
    "Closed Tuesday",
    "Closed Wednesday",
    "Closed Tuesday and Wednesday",
    "Closed Monday and Tuesday",
    "Closed due to snow",
    "2 Hour Delay",
    "3 Hour Delay today",
    "2 Hour Delay tomorrow",
    "Remote Learning Tuesday",
    "Open",
    "Open Tuesday",
    "Closing canceled",
    "See website",
)
GAP_WORDS = (
    "Closed",
    "Closed today",
    "Closed today",
    "Closed tomorrow",
    "Closed Tuesday",
    "Closed Wednesday",
    "Closed Monday and Tuesday",
    "Closed Tuesday and Wednesday",
)
"""Words that name one closing in many ways: a day is dropped or moved often."""


def _says(text: str, first: datetime) -> set[tuple[date, str, int | None]]:
    """What a line's words say when read at ``first``, by the real reader alone."""
    parsed = F5(text, posted_at=first, tz=NEW_YORK)
    if parsed.says_open or parsed.confidence < 0.8:
        return set()
    names = {"closed": "CLOSED", "delayed": "DELAYED", "remote": "REMOTE"}
    return {
        (day, names[item.kind], item.delay_minutes)
        for item in parsed.schedule
        if item.kind in names
        for day in item.dates
    }


def _play(seed: int, *, gaps: bool) -> tuple[int, int]:
    """One run of random words and list changes: the passes checked and how many were lit.
    Whatever is lit, the last words the list held for the school say it, read when they were
    put up (words back within :data:`FLAP`, or later that day after a spell of empty reads,
    keep their first sighting: the ledger's rule). With ``gaps`` the reads fail for a while
    before and after the words change, so they are first read minutes or hours after that."""
    pick = random.Random(seed)  # noqa: S311 - a seeded test, no secret
    now = t(MON, "5:00" if gaps else "14:00")
    lists = Lists(start=now - timedelta(hours=1))
    first: dict[str, list[tuple[datetime, datetime]]] = {}  # when put up, when first read
    left: dict[str, datetime] = {}
    last = ""
    listed = False
    checked = lit_times = 0
    steps: list[str] = []
    while now < t(WED, "12:00"):
        now += timedelta(minutes=pick.choice((10, 30, 60, 150, 400)))
        act = pick.choice(("word", "word", "word", "line", "list", "version", "stay"))
        put = now
        if act == "word":
            text = pick.choice(GAP_WORDS if gaps else WORDS)
            before = now - timedelta(minutes=5)
            if gaps:
                before = now - timedelta(minutes=pick.choice((1, 9, 9, 200, 600)))
                now += timedelta(minutes=pick.choice((2, 25, 25, 180, 420, 660)))
                if _is_over(text, put, now) and listed and not _covers(last, first[last], put):
                    text = last  # nobody moves a closing to a school day that is over
            if text != last or not listed:
                if listed:
                    left[last] = now
                if text not in left:
                    first[text] = [(put, now)]
                elif now - left[text] >= FLAP:
                    today = t(now.astimezone(ZoneInfo(NEW_YORK)).date(), "0:00")
                    first[text] = [(put, now), *(at for at in first[text] if at[1] >= today)]
            lists.say(put, text, before=before, seen=now)
            last, listed = text, True
        elif act == "line":
            lists.say(now)
        elif act == "list" and lists.lines[MAIN]:
            lists.empty(now, minutes=5)
            now += timedelta(minutes=5)
        elif act == "version" and pick.random() < 0.3:
            lists.world.version = f"synthetic-{len(steps)}"
        if act in {"line", "list"} and listed:
            left[last], listed = now, False
        steps.append(
            " ".join(
                (*(f"{at.astimezone(ZoneInfo(NEW_YORK)):%a %H:%M}" for at in (put, now)), act, last)
            )
        )
        shown = {
            (closing.day, closing.status.name, closing.shift_minutes)
            for closing in lists.world.publish(now + timedelta(minutes=1)).closings
            if closing.school == SCHOOL
        }
        said = {claim for moment, _ in first.get(last, ()) for claim in _says(last, moment)}
        assert shown <= said, (seed, steps, shown, said)
        checked += 1
        lit_times += bool(shown)
    return checked, lit_times


def _is_over(text: str, put: datetime, seen: datetime) -> bool:
    """Whether words put up in the evening and first read on a later day name that evening's
    own day only ("Closed today" at 8 PM)."""
    local = put.astimezone(ZoneInfo(NEW_YORK))
    days = {day for day, _, _ in _says(text, put)}
    return (
        days == {local.date()}
        and local.hour >= 15
        and seen.astimezone(ZoneInfo(NEW_YORK)).date() > local.date()
    )


def _covers(text: str, put: Sequence[tuple[datetime, datetime]], moment: datetime) -> bool:
    """Whether the words before also gave ``moment``'s day (so the new ones narrow them)."""
    today = moment.astimezone(ZoneInfo(NEW_YORK)).date()
    return any(day == today for at, _ in put for day, _, _ in _says(text, at))


@pytest.mark.parametrize("gaps", [False, True])
@pytest.mark.parametrize("block", range(4))
def test_no_status_is_lit_that_the_last_words_of_its_listing_do_not_say(
    block: int, *, gaps: bool
) -> None:
    total = [_play(seed, gaps=gaps) for seed in range(block * 25, block * 25 + 25)]
    assert sum(lit_times for _, lit_times in total) > 25  # the runs do light the map


# --- the season counts ------------------------------------------------------------------------


def _final(
    lists: Lists, root: Path, play: Sequence[tuple[datetime, Callable[[], None]]]
) -> Mapping[str, Status]:
    """Play a day into a change log pass by pass, and read the day's final statuses."""
    log = ChangeLog(root)
    ids = {school.index: nces_id for nces_id, school in lists.world.dir.schools.items()}
    todo = list(play)
    now = t(TUE, "5:00")
    while now < t(WED, "1:00"):
        while todo and todo[0][0] <= now:
            todo.pop(0)[1]()
        merged = lists.world.publish(max(now, lists.now) + timedelta(minutes=1))
        shown: dict[tuple[str, date], tuple[Shown, Mapping[str, JSONValue]]] = {
            (ids[closing.school], closing.day): (Shown.of(closing), {})
            for closing in merged.closings
        }
        log.commit(log.diff(now, shown, past=school_past(lists.world.dir, now)))
        now += timedelta(minutes=30)
    made = timeline(
        TUE,
        log.changes(TUE),
        directory=lists.world.dir,
        stamp=DirectoryStamp(generated_on=date(2026, 10, 14), schools=11, districts=6),
        generated_at=t(WED, "12:00"),
        final=True,
    )
    assert made is not None
    return final_statuses(made, edition_ids(lists.world.dir))


def test_a_changed_closing_whose_line_goes_counts_once_as_closed(tmp_path: Path) -> None:
    lists = Lists()
    counted = _final(
        lists,
        tmp_path,
        [
            (t(TUE, "5:30"), lambda: lists.say(t(TUE, "5:30"), "2 Hour Delay")),
            (t(TUE, "8:00"), lambda: lists.say(t(TUE, "8:00"), "Closed")),
            (t(TUE, "11:00"), lambda: lists.say(t(TUE, "10:55"))),
        ],
    )
    assert counted == {EASTERN: Status.CLOSED}

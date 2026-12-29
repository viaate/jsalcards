"""The last word of a listing stays its last word when the listing leaves the list, and a
reworded listing that still says what it said keeps its days (:mod:`snowlight.live.resolve`,
"Successors"): through the real status reader, the ledger, the resolver and the merge. Every
school, station and status here is SYNTHETIC: one school in the Eastern zone, its line on a
list of 12 others, from Monday, Dec 14 to Wednesday, Dec 16, 2026."""

import random
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from live.test_publish import Host, equal
from live.world import EASTERN, NEW_YORK, World, lit, row, station
from snowlight.live.history import ChangeLog, Shown, school_past, timeline
from snowlight.live.ledger import FLAP, Outcome, SeenRow, Start
from snowlight.live.merge import merge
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


# --- a list's own older word beside its newer one ----------------------------------------------


@pytest.mark.parametrize("said", [(MON, "19:00"), (TUE, "5:00")])
@pytest.mark.parametrize(
    "first", ["On Time", "Open", "Normal Schedule", "Open Tuesday", "Closing canceled"]
)
@pytest.mark.parametrize(
    ("then", "status"),
    [
        ("Closed", "CLOSED"),
        ("Closed Tuesday", "CLOSED"),
        ("Closed 12/15", "CLOSED"),
        ("2 Hour Delay", "DELAYED"),
        ("Remote Learning", "REMOTE"),
    ],
)
def test_a_line_that_said_open_lights_when_it_says_closed(
    first: str, then: str, status: str, said: tuple[date, str]
) -> None:
    lists = Lists()
    lists.say(t(*said), first)
    assert lists.shown() == {}
    lists.say(t(TUE, "5:30"), then)
    assert lists.shown() == {TUE: status}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {status}


def test_each_new_word_of_a_line_that_said_open_lights() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "On Time")
    lists.say(t(TUE, "5:30"), "2 Hour Delay")
    assert lists.shown() == {TUE: "DELAYED"}
    lists.say(t(TUE, "6:30"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}


def test_a_line_that_said_open_and_left_the_list_lights_when_it_is_back_as_closed() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "Open")
    lists.say(t(TUE, "5:20"))
    lists.say(t(TUE, "5:30"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}


def test_a_date_put_up_long_after_the_line_said_open_lights() -> None:
    # over 36 hours on, the date in the words dates the line; the list was still seen to change
    lists = Lists(start=t(date(2026, 12, 13), "12:00"))
    lists.say(t(date(2026, 12, 13), "13:00"), "Open 12/15")
    lists.lines[OTHER] = list(FILLER)
    for day, clock in ((MON, "12:00"), (TUE, "1:00")):
        lists.say(t(day, clock), "Open 12/15")
    lists.say(t(TUE, "5:30"), "Closed 12/15")
    assert lists.results()[-1].derived.dated_by == "date"
    assert lists.shown() == {TUE: "CLOSED"}


@pytest.mark.parametrize("back", ["Open", "On Time", "Closing canceled"])
def test_a_closing_taken_back_after_the_line_said_open_goes_dark_and_stays_dark(back: str) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "Open")
    lists.say(t(TUE, "5:30"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(TUE, "6:00"), back)
    assert lists.shown() == {}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize("back", ["Open", "Closing canceled"])
def test_an_old_copy_of_a_closing_taken_back_stays_dark(back: str) -> None:
    # back within FLAP a line keeps its first sighting, which is before the word that took it back
    lists = Lists()
    lists.say(t(TUE, "5:00"), "Closed")
    lists.say(t(TUE, "6:00"), back)
    lists.say(t(TUE, "8:50"), "Closed")
    assert lists.shown() == {}
    lists.say(t(TUE, "8:55"), back)
    assert lists.shown() == {}
    lists.say(t(TUE, "9:00"), "Closed")
    assert lists.shown() == {}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize("then", ["Closed", "2 Hour Delay"])
@pytest.mark.parametrize("word", ["Open", "On Time", "Closing canceled"])
def test_an_old_copy_of_a_closing_stays_dark_when_the_line_said_open_before_and_after(
    word: str, then: str
) -> None:
    # both rows are back within FLAP and keep their first sightings, the closing's the later one
    lists = Lists()
    lists.say(t(TUE, "5:00"), word)
    lists.say(t(TUE, "5:30"), then)
    assert TUE in lists.shown()
    lists.say(t(TUE, "6:00"), word)
    assert lists.shown() == {}
    lists.say(t(TUE, "8:50"), then)
    assert lists.shown() == {}
    lists.empty(t(TUE, "9:55"))
    assert lists.rest_of(TUE) == {None}


@pytest.mark.parametrize("between", ["2 Hour Delay", "Open", "Closing canceled"])
def test_a_closing_put_up_again_hours_later_is_a_new_one_whatever_the_line_said(
    between: str,
) -> None:
    # absent for FLAP while the list was live, it is a new appearance to the ledger (T1f)
    lists = Lists()
    lists.say(t(MON, "19:00"), "Closed")
    lists.say(t(MON, "21:00"), between)
    lists.say(t(TUE, "5:30"), "Closed")
    assert lists.shown() == {TUE: "CLOSED"}


@pytest.mark.parametrize(
    ("first", "then", "shown"),
    [("5:00", "4:30", {}), ("5:00", "5:00", {TUE: "CLOSED"}), (None, "4:30", {})],
)
def test_words_stamped_before_the_older_word_of_their_line_do_not_replace_it(
    first: str | None, then: str, shown: dict[date, str]
) -> None:
    # the stamp says the closing was put up before the "Open": an old copy never read before
    lists = Lists()
    stamp = None if first is None else t(TUE, first)
    lists.say(t(TUE, "5:10"), row(NAME, "Open", row_stamp=stamp))
    lists.say(t(TUE, "5:30"), row(NAME, "Closed", row_stamp=t(TUE, then)))
    assert lists.shown() == shown


@pytest.mark.parametrize("then", ["Closed 12/15", "Closed Tuesday"])
@pytest.mark.parametrize("days", [2, 3, 5])
def test_a_stamp_too_old_to_date_the_words_still_says_they_are_the_older_ones(
    then: str, days: int
) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:10"), row(NAME, "Open", row_stamp=t(TUE, "5:05")))
    old = t(TUE - timedelta(days=days), "16:00")
    lists.say(t(TUE, "5:30"), row(NAME, then, row_stamp=old))
    assert lists.shown() == {}


def test_words_put_up_at_an_unknown_time_do_not_replace_the_older_word_of_their_line() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "Open Tuesday")
    lists.say(t(TUE, "5:30"), "Closed Tuesday")
    lit_row = lists.results()[-1]
    assert lists.shown() == {TUE: "CLOSED"}
    # the same rows, the closing dated by its own words after a gap in the reads
    unknown = replace(
        lit_row,
        row=lit_row.row._replace(lo=None, start=Start.COLD),
        derived=replace(lit_row.derived, announced_at=None, dated_by="weekday"),
    )
    resolved = [
        replace(source, rows=tuple(unknown if one == lit_row else one for one in source.rows))
        for source in lists.world.resolve()
    ]
    merged = merge(
        resolved,
        held={source.source_id: True for source in resolved},
        directory=lists.world.dir,
        generated_at=t(TUE, "5:31"),
    )
    assert lit(merged) == {}
    assert merged.withheld["conflict"] == 1


def test_a_line_read_as_open_and_closed_at_once_stays_dark_when_the_open_goes() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), "Open", "Closed")
    assert lists.shown() == {}
    lists.say(t(TUE, "6:00"), "Closed")
    assert lists.shown() == {}


def test_another_line_of_the_list_about_the_school_still_darkens_it() -> None:
    lists = Lists()
    name = "SYNTHETIC Eastern Upper School"
    lists.world.matcher.table[name] = lists.world.matcher.table[NAME]
    lists.say(t(TUE, "5:00"), "Open", row(name, "Open"))
    lists.say(t(TUE, "5:30"), "Closed", row(name, "Open"))
    assert lists.shown() == {}
    # its words are gone, but no newer status of that line replaced them
    lists.say(t(TUE, "5:35"), "Closed", row(name, "See website"))
    assert lists.shown() == {}
    lists.say(t(TUE, "5:40"), "Closed", row(name, "Closed"))
    assert lists.shown() == {TUE: "CLOSED"}


@pytest.mark.parametrize("said", ["5:10", "5:29", "5:40"])
def test_a_line_that_says_closed_after_open_stays_dark_while_another_list_says_open(
    said: str,
) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "Open")
    if said < "5:30":
        lists.say(t(TUE, said), "On Time", source=OTHER)
    lists.say(t(TUE, "5:30"), "Closed")
    if said > "5:30":
        assert lists.shown() == {TUE: "CLOSED"}
        lists.say(t(TUE, said), "On Time", source=OTHER)
    assert lists.shown() == {}


def test_an_older_open_of_another_list_stands_until_that_list_says_closed_too() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "On Time")
    lists.say(t(TUE, "5:00"), "On Time", source=OTHER)
    lists.say(t(TUE, "5:30"), "Closed")
    assert lists.shown() == {}  # dated from its first posting, so the two may be of one time
    lists.say(t(TUE, "5:45"), "Closed", source=OTHER)
    assert lists.shown() == {TUE: "CLOSED"}
    lists.say(t(TUE, "6:00"), "Open", source=OTHER)
    assert lists.shown() == {}


def test_a_replaced_open_still_darkens_when_its_line_says_nothing_of_the_day_now() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:30"), "Open", before=t(TUE, "5:00"))
    lists.say(t(TUE, "5:35"), "Closed", source=OTHER, before=t(TUE, "5:10"))
    assert lists.shown() == {}
    lists.say(t(TUE, "5:40"), "Closed Wednesday")
    assert TUE not in lists.shown()


def test_words_for_two_days_replace_the_older_word_for_the_days_they_name_only() -> None:
    lists = Lists()
    lists.say(t(MON, "19:00"), "Open Tuesday and Wednesday")
    lists.say(t(TUE, "5:30"), "Closed Tuesday")
    assert lists.shown() == {TUE: "CLOSED"}
    assert lists.shown(t(TUE, "20:00")) == {TUE: "CLOSED"}  # nothing of Wednesday
    both = Lists()
    both.say(t(MON, "19:00"), "Closing canceled")
    both.say(t(TUE, "5:30"), "Closed Tuesday and Wednesday")
    assert both.shown(t(TUE, "20:00")) == {TUE: "CLOSED", WED: "CLOSED"}
    both.say(t(TUE, "20:10"), "Open Wednesday")
    assert both.shown() == {}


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


def test_a_closing_stamped_before_the_read_that_first_showed_the_open_does_not_replace_it() -> None:
    lists = Lists()
    lists.say(t(TUE, "4:30"), "Open", before=t(TUE, "4:00"))
    lists.say(t(TUE, "4:35"), row(NAME, "Closed", row_stamp=t(TUE, "4:10")))
    assert lists.shown() == {}


@pytest.mark.parametrize("copy", ["Closed due to snow", "Closed today"])
def test_a_closing_taken_back_stays_dark_when_it_comes_back_soon_in_other_words(copy: str) -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "Closed")
    lists.say(t(TUE, "5:20"), "Open")
    lists.say(t(TUE, "5:25"), copy)
    assert lists.shown() == {}


def test_an_old_copy_stays_dark_after_a_line_that_once_had_two_rows() -> None:
    lists = Lists()
    lists.say(t(TUE, "5:00"), "On Time")
    lists.say(t(TUE, "5:05"), "On Time", "2 Hour Delay")
    lists.say(t(TUE, "5:20"), "Closing canceled")
    lists.say(t(TUE, "5:30"), "Closed")
    lists.say(t(TUE, "5:40"), "On Time")
    lists.say(t(TUE, "5:45"), "Closed")
    assert lists.shown() == {}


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

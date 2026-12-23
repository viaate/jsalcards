"""Lists whose rows say the day they are for, from a body's bytes to the map.

Each list is read whole (:mod:`live.lists`): its own registry entry, address, adapter and
rules, with SYNTHETIC districts in the shape its rows have. What must hold for every one of
them (:data:`SHAPES`) comes first: a row lights its own day alone, whenever it went up and
however long it stays up. What is one list's own follows.
"""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from live.lists import (
    ALDER,
    BIRCH,
    MONDAY,
    TUESDAY,
    WEDNESDAY,
    Lists,
    Where,
    both,
)
from snowlight.live.guards import Withheld
from snowlight.live.ledger import Outcome
from snowlight.live.provenance import BOARD_ROW_DATES
from snowlight.sources.stations.registry import load_registry

SUNDAY = MONDAY - timedelta(days=1)


@dataclass(frozen=True, slots=True)
class Said:
    """One closing on a list: a SYNTHETIC district, what it does on which day, and when that
    was put up (local time)."""

    day: date = TUESDAY
    status: str = "CLOSED"
    district: str = "Alder"
    posted: str = "2027-01-11 18:02"


@dataclass(frozen=True, slots=True)
class Shape:
    """One list: how it writes what its districts do."""

    source: str
    where: Where
    body: Callable[[datetime, Sequence[Said]], bytes]
    """The list as it stands at a local time, holding these."""
    name: str
    """How the list names a district (``{}``: the SYNTHETIC name)."""

    def lists(self, folder: Path) -> Lists:
        found = Lists(folder, self.where, self.source)
        for district, first in (("Alder", ALDER), ("Birch", BIRCH)):
            found.district(self.name.format(f"SYNTHETIC {district}"), first)
        return found


def local(text: str) -> datetime:
    return datetime.fromisoformat(text)


# --- WDEL's widget: each closing filed under its day ----------------------------------------------

DELAWARE = Where("DE", "10", "10003", "America/New_York")
WDEL_WORDS = {
    "CLOSED": "Closed",
    "REMOTE": "Asynchronous learning",
    "DELAYED": "2 hr Delay",
    "EARLY_DISMISSAL": "Early Dismissal",
}


def ordinal(number: int) -> str:
    teen = 10 <= number % 100 <= 20
    return f"{number}{'th' if teen else {1: 'st', 2: 'nd', 3: 'rd'}.get(number % 10, 'th')}"


def filed(said: Said, dates: str | None = None, words: str | None = None) -> str:
    """One closing as the widget writes it."""
    posted = local(said.posted)
    if dates is None:
        dates = (
            f'<p class="status"><strong>{said.day:%m-%d-%Y}</strong> through '
            f"<strong>{said.day:%m-%d-%Y}</strong></p>"
        )
    return (
        f'<dd class="closing"><h3>SYNTHETIC {said.district} School District</h3>'
        f'<p class="status"><label>Status: </label><strong>{words or WDEL_WORDS[said.status]}'
        f'</strong></p>{dates}<p class="details"></p><p class="last_updated"><label>Posted </label>'
        f"{posted:%a, %m-%d-%y}, {posted.hour % 12 or 12}:{posted:%M%p}</p></dd>"
    )


def widget(today: date, under: dict[date, str]) -> bytes:
    """The widget on ``today``: the coming five days, each with the closings filed under it."""
    parts = []
    for number in range(5):
        day = today + timedelta(days=number)
        parts.append(f'<h3 class="date-label">{day:%A, %B} {ordinal(day.day)}</h3>')
        parts.append(
            f'<dl class="closing_list"><dt class="org_type">Schools</dt>{under[day]}</dl>'
            if day in under
            else '<p class="notice">There are no closings to display at this time.</p>'
        )
    return (
        '<html><body class="widget widget-channel mode-list"><div id="body">'
        f"{''.join(parts)}</div></body></html>"
    ).encode()


def wdel_body(now: datetime, saids: Sequence[Said]) -> bytes:
    under: dict[date, str] = {}
    for said in saids:
        under[said.day] = under.get(said.day, "") + filed(said)
    first = min([now.date(), *under])  # a test may leave a day that is over on it
    return widget(first, under)


WDEL = Shape("eventdelay-wdel", DELAWARE, wdel_body, "{} School District")

SHAPES = [WDEL]
every_list = pytest.mark.parametrize("shape", SHAPES, ids=lambda shape: shape.source)


# --- what holds for every such list ---------------------------------------------------------------


@every_list
def test_the_list_is_one_whose_rows_say_their_day(shape: Shape) -> None:
    assert load_registry().stations[shape.source].platform in BOARD_ROW_DATES


@every_list
@pytest.mark.parametrize(
    "posted",
    [
        "2027-01-08 15:02",  # the Friday before
        "2027-01-10 18:02",  # Sunday evening: a bare "Closed" put up then is read as Monday's
        "2027-01-11 05:40",  # Monday morning: as that day's
        "2027-01-11 12:30",  # midday: as no day's
        "2027-01-11 18:02",
        "2027-01-12 05:12",
    ],
)
def test_a_closing_lights_its_own_day_alone_whenever_it_went_up(
    tmp_path: Path, shape: Shape, posted: str
) -> None:
    lists = shape.lists(tmp_path)
    lists.warm(posted, {shape.source: shape.body(local(posted), ())})
    said = Said(posted=posted)
    now = local(posted) + timedelta(minutes=10)
    seen_on = set()
    while now <= datetime(2027, 1, 13, 8):
        when = f"{now:%Y-%m-%d %H:%M}"
        lists.read(shape.source, when, shape.body(now, [said]))  # left up on Wednesday too
        shown = lists.lit(when)
        if shown:
            assert shown == both(ALDER, TUESDAY, "CLOSED")
            seen_on.add(now.date())
        elif now.date() in {MONDAY, TUESDAY}:
            pytest.fail(f"dark at {when}: {lists.held_back(shape.source)}")
        now += timedelta(hours=1, minutes=15)
    # From the day before on (the map's two days turn at midnight UTC, so from Sunday evening
    # here), all of its day, and nothing once the day is over.
    assert seen_on - {SUNDAY} == ({MONDAY, TUESDAY} if posted < "2027-01-12" else {TUESDAY})
    assert lists.shows("2027-01-13 08:00").opens == ()


@every_list
@pytest.mark.parametrize("status", ["CLOSED", "REMOTE", "DELAYED", "EARLY_DISMISSAL"])
def test_each_status_is_shown_as_what_it_is(tmp_path: Path, shape: Shape, status: str) -> None:
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-11 18:00", {shape.source: shape.body(local("2027-01-11 18:00"), ())})
    said = [Said(status=status), Said(district="Birch", day=WEDNESDAY, status="CLOSED")]
    lists.read(shape.source, "2027-01-11 18:10", shape.body(local("2027-01-11 18:10"), said[:1]))
    assert lists.lit("2027-01-11 18:11") == both(ALDER, TUESDAY, status)


@every_list
def test_a_list_left_over_from_yesterday_lights_nothing(tmp_path: Path, shape: Shape) -> None:
    # First read on Wednesday morning (a new ledger: nothing is known of when its rows went up),
    # still holding Tuesday's closing.
    lists = shape.lists(tmp_path)
    old = shape.body(local("2027-01-12 23:00"), [Said()])
    assert lists.read(shape.source, "2027-01-13 05:30", old) is Outcome.EMPTY
    merged = lists.shows("2027-01-13 05:31")
    assert (merged.closings, merged.opens) == ((), ())
    # Beside Wednesday's own, only that one lights.
    both_days = [Said(), Said(day=WEDNESDAY, district="Birch", posted="2027-01-13 05:40")]
    lists.read(shape.source, "2027-01-13 05:45", shape.body(local("2027-01-13 05:45"), both_days))
    assert lists.lit("2027-01-13 05:46") == both(BIRCH, WEDNESDAY, "CLOSED")


@every_list
def test_a_first_read_lights_what_is_for_today_or_tomorrow(tmp_path: Path, shape: Shape) -> None:
    # A new ledger, or a list back after days without a read: its rows went up at a time that is
    # not known, but each says its day.
    lists = shape.lists(tmp_path)
    saids = [Said(posted="2027-01-09 09:00"), Said(day=MONDAY, district="Birch")]
    lists.read(shape.source, "2027-01-11 19:00", shape.body(local("2027-01-11 19:00"), saids))
    expected = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, MONDAY, "CLOSED")
    assert lists.lit("2027-01-11 19:01") == expected


@every_list
@pytest.mark.parametrize("failure", [503, 403, b"<html><body>Down for maintenance</body></html>"])
def test_a_failed_read_changes_nothing_until_the_hold_ends_and_opens_no_one(
    tmp_path: Path, shape: Shape, failure: bytes | int
) -> None:
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-11 18:00", {shape.source: shape.body(local("2027-01-11 18:00"), ())})
    lists.read(shape.source, "2027-01-11 18:10", shape.body(local("2027-01-11 18:10"), [Said()]))
    outcome = lists.read(shape.source, "2027-01-11 18:40", failure)
    assert outcome in {Outcome.ERROR, Outcome.BLOCKED}
    assert lists.lit("2027-01-11 18:41") == both(ALDER, TUESDAY, "CLOSED")
    lists.read(shape.source, "2027-01-11 20:10", failure)
    merged = lists.shows("2027-01-11 20:11")
    assert (merged.closings, merged.opens) == ((), ())


@every_list
def test_a_page_of_the_wrong_day_lights_nothing(tmp_path: Path, shape: Shape) -> None:
    # On Tuesday morning the address serves Monday's list again, twice.
    lists = shape.lists(tmp_path)
    monday = shape.body(local("2027-01-11 06:00"), [Said(day=MONDAY, posted="2027-01-11 05:00")])
    lists.warm("2027-01-11 04:50", {shape.source: shape.body(local("2027-01-11 04:50"), ())})
    lists.read(shape.source, "2027-01-11 05:10", monday)
    assert lists.lit("2027-01-11 05:11") == both(ALDER, MONDAY, "CLOSED")
    for when in ("2027-01-12 05:10", "2027-01-12 05:40"):
        lists.read(shape.source, when, monday)
        merged = lists.shows(when)
        assert (merged.closings, merged.opens) == ((), ())


@every_list
def test_a_delay_raised_to_a_closing_is_new_words(tmp_path: Path, shape: Shape) -> None:
    # Both name Tuesday, so nothing but the status tells the two apart, and two days lie between
    # them: the closing stands, also against a TV list that still has the delay.
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-10 15:00", {shape.source: shape.body(local("2027-01-10 15:00"), ())})
    delay = Said(status="DELAYED", posted="2027-01-10 15:05")
    lists.read(shape.source, "2027-01-10 15:30", shape.body(local("2027-01-10 15:30"), [delay]))
    for hours in range(0, 38, 2):
        now = local("2027-01-10 16:00") + timedelta(hours=hours)
        when = f"{now:%Y-%m-%d %H:%M}"
        lists.read(shape.source, when, shape.body(now, [delay]))
        if now >= local("2027-01-11 18:00"):
            lists.tv(when, alder="2 Hour Delay Tuesday")
        else:
            lists.tv(when)
        lists.shows(when)
    assert lists.lit("2027-01-12 04:01") == both(ALDER, TUESDAY, "DELAYED")
    closed = Said(posted="2027-01-12 05:32")
    lists.read(shape.source, "2027-01-12 05:40", shape.body(local("2027-01-12 05:40"), [closed]))
    lists.tv("2027-01-12 05:40", alder="2 Hour Delay Tuesday")
    assert lists.lit("2027-01-12 05:41") == both(ALDER, TUESDAY, "CLOSED")


@every_list
def test_beside_a_tv_list_the_same_word_stands_and_the_later_one_wins(
    tmp_path: Path, shape: Shape
) -> None:
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-12 05:00", {shape.source: shape.body(local("2027-01-12 05:00"), ())})
    lists.tv("2027-01-12 05:10", birch="Closed today")
    saids = [Said(posted="2027-01-12 05:32"), Said(posted="2027-01-12 05:33", district="Birch")]
    lists.read(shape.source, "2027-01-12 05:40", shape.body(local("2027-01-12 05:40"), saids))
    merged = lists.shows("2027-01-12 05:41")
    assert {line["school"]: line["sources"] for line in merged.provenance} == {
        ALDER: 1,
        ALDER + 1: 1,
        BIRCH: 2,
        BIRCH + 1: 2,
    }
    # The TV list then says a delay for the district it had not named: the later word.
    lists.tv("2027-01-12 06:10", birch="Closed today")
    lists.tv("2027-01-12 06:20", alder="2 Hour Delay today", birch="Closed today")
    shown = both(ALDER, TUESDAY, "DELAYED") | both(BIRCH, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-12 06:21") == shown


@every_list
def test_two_words_that_may_have_been_posted_together_light_neither(
    tmp_path: Path, shape: Shape
) -> None:
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-12 05:00", {shape.source: shape.body(local("2027-01-12 05:00"), ())})
    lists.tv("2027-01-12 05:30", alder="2 Hour Delay today")
    closed = Said(posted="2027-01-12 05:20")
    lists.read(shape.source, "2027-01-12 05:35", shape.body(local("2027-01-12 05:35"), [closed]))
    merged = lists.shows("2027-01-12 05:36")
    assert merged.closings == ()
    assert merged.withheld["conflict"] == 2


# --- WDEL's own -----------------------------------------------------------------------------------


def wdel_warm(folder: Path) -> Lists:
    lists = WDEL.lists(folder)
    lists.warm("2027-01-10 17:50", {WDEL.source: widget(SUNDAY, {})})
    return lists


RANGE = '<p class="status"><strong>{}</strong> through <strong>{}</strong></p>'


@pytest.mark.parametrize(
    ("dates", "under"),
    [
        (RANGE.format("01-12-2027", "01-13-2027"), TUESDAY),  # two days: a storm or a break
        (RANGE.format("01-12-2027", "01-12-2027"), MONDAY),  # filed under another day
        (RANGE.format("01-12-2026", "01-12-2026"), TUESDAY),  # another year's
        (RANGE.format("13-12-2027", "13-12-2027"), TUESDAY),
        ('<p class="status">all day</p>', TUESDAY),
        ("", TUESDAY),
    ],
    ids=["two-days", "another-day", "another-year", "no-such-day", "words", "none"],
)
def test_wdels_closing_that_names_no_one_day_lights_nothing(
    tmp_path: Path, dates: str, under: date
) -> None:
    lists = wdel_warm(tmp_path)
    body = widget(SUNDAY, {under: filed(Said(), dates=dates)})
    for when in ("2027-01-10 18:10", "2027-01-11 05:40", "2027-01-11 18:10", "2027-01-12 05:40"):
        lists.read(WDEL.source, when, body)
        assert lists.lit(when) == {}
    assert lists.held_back(WDEL.source) == [Withheld.BOARD_DATE.value]


def test_wdels_words_of_another_day_light_neither_day(tmp_path: Path) -> None:
    lists = wdel_warm(tmp_path)
    body = widget(SUNDAY, {TUESDAY: filed(Said(), words="Closed Monday")})
    for when in ("2027-01-10 18:10", "2027-01-11 05:40", "2027-01-11 18:10"):
        lists.read(WDEL.source, when, body)
        assert lists.lit(when) == {}


def test_wdels_two_days_light_each_its_own(tmp_path: Path) -> None:
    lists = wdel_warm(tmp_path)
    under = {MONDAY: filed(Said(day=MONDAY, status="DELAYED")), TUESDAY: filed(Said())}
    lists.read(WDEL.source, "2027-01-10 18:10", widget(SUNDAY, under))
    assert lists.lit("2027-01-10 18:11") == both(ALDER, MONDAY, "DELAYED")
    lists.read(WDEL.source, "2027-01-11 05:10", widget(MONDAY, under))
    shown = both(ALDER, MONDAY, "DELAYED") | both(ALDER, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-11 05:11") == shown

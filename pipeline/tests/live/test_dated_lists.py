"""Lists whose rows say the day they are for, from a body's bytes to the map.

Each list is read whole (:mod:`live.lists`): its own registry entry, address, adapter and
rules, with SYNTHETIC districts in the shape its rows have. What must hold for every one of
them (:data:`SHAPES`) comes first: a row lights its own day alone, whenever it went up and
however long it stays up. What is one list's own follows.
"""

import json
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from live.lists import (
    ALDER,
    BIRCH,
    MONDAY,
    TUESDAY,
    TV,
    WEDNESDAY,
    Lists,
    Where,
    both,
)
from snowlight.live import resolve
from snowlight.live.guards import Withheld
from snowlight.live.ledger import Outcome
from snowlight.live.morning import named_of
from snowlight.live.provenance import (
    BOARD_ROW_DATES,
    NOT_YET_LIT,
    NOT_YET_LIT_SOURCES,
    PLATFORM_TYPES,
    SourceType,
)
from snowlight.predict.labels import SILENT_LISTS, audiences
from snowlight.sources.stations import alsde, gohsep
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
    statuses: tuple[str, ...] = ("CLOSED", "REMOTE", "DELAYED", "EARLY_DISMISSAL")
    """The statuses it can say."""
    one_day: bool = False
    """Whether it shows the rows of one day alone: the last one said."""

    def held(self, saids: Sequence[Said]) -> list[Said]:
        """Those of ``saids`` the list can hold at once."""
        last = max((said.day for said in saids), default=None)
        return [said for said in saids if not self.one_day or said.day == last]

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

# --- West Virginia's feed and its page of private schools -----------------------------------------

WEST_VIRGINIA = Where("WV", "54", "54039", "America/New_York")
WV_WORDS = {
    "CLOSED": "closed",
    "REMOTE": "non-traditional learning",
    "DELAYED": "on a 2-hour delay",
    "EARLY_DISMISSAL": "dismissing 2 hours early",
}


def clock(moment: datetime) -> str:
    """``Jan 11, 6:02pm``, as the state writes a time."""
    half = f"{moment:%p}".lower()
    return f"{moment:%b} {moment.day}, {moment.hour % 12 or 12}:{moment:%M}{half}"


def posting(said: Said, sentence: str | None = None, name: str | None = None) -> str:
    """One item of the feed: its sentence names the day, its ``pubDate`` when it was put up."""
    posted = local(said.posted)
    name = name or f"All schools in SYNTHETIC {said.district} County"
    if sentence is None:
        sentence = (
            f"{name} will be {WV_WORDS[said.status]} on "
            f"{said.day:%a}. {said.day:%b}. {said.day.day}, {said.day.year} due to snow."
        )
    return (
        f"<item><title>{name}</title><link>https://example.invalid/county.php</link>"
        f"<description><![CDATA[As of {clock(posted)}: {sentence}]]></description>"
        f"<pubDate>{posted:%a, %d %b %Y %H:%M:%S} -0500</pubDate></item>"
    )


NOTHING_POSTED = (
    "<item><title>No closings to report</title><description>Nothing to report</description></item>"
)


def feed(*items: str) -> bytes:
    held = "".join(items) or NOTHING_POSTED
    return f'<?xml version="1.0"?><rss version="2.0"><channel>{held}</channel></rss>'.encode()


def feed_body(_now: datetime, saids: Sequence[Said]) -> bytes:
    return feed(*(posting(said) for said in saids))


def page(day: date, now: datetime, *rows: str) -> bytes:
    """The private schools' page for one day: ``rows`` hold its table's cells."""
    word = "today" if day <= now.date() else "tomorrow"
    line = f"For {word}, {day:%A %B} {day.day}, {day.year} - as of {clock(now)}"
    if not rows:
        return (
            f'<div id="page-content"><p>{line}</p><p>No announcements to report</p></div>'
        ).encode()
    heads = "".join(
        f"<th>{head}</th>" for head in ("School", "Closed", "Delayed", "Early out", "Last update")
    )
    table = "".join(f"<tr>{row}</tr>" for row in rows)
    return (
        f'<div id="page-content"><table class="closings-table"><caption>{line}</caption>'
        f"<tr>{heads}</tr>{table}</table></div>"
    ).encode()


def cells(said: Said, shown: str | None = None) -> str:
    """One row of that page; ``shown``: its three status cells."""
    yes = {"CLOSED": 0, "DELAYED": 1, "EARLY_DISMISSAL": 2}[said.status]
    marks = shown.split("|") if shown else ["Yes" if n == yes else "No" for n in range(3)]
    name = f"SYNTHETIC {said.district}: Academy"
    return "".join(f"<td>{cell}</td>" for cell in (name, *marks, clock(local(said.posted))))


def page_body(now: datetime, saids: Sequence[Said]) -> bytes:
    day = max((said.day for said in saids), default=now.date())
    return page(day, now, *(cells(said) for said in saids if said.day == day))


FEED = Shape("wveis-statewide", WEST_VIRGINIA, feed_body, "All schools in {} County")
PRIVATE = Shape(
    "wveis-private",
    WEST_VIRGINIA,
    page_body,
    "{}: Academy",
    statuses=("CLOSED", "DELAYED", "EARLY_DISMISSAL"),
    one_day=True,
)
CHARTER = replace(PRIVATE, source="wveis-charter")

# --- Alabama's list: every report of the school year, each for a system or for some schools ------

ALABAMA = Where("AL", "01", "01089", "America/Chicago")
AL_WORDS = {"CLOSED": "Closed", "DELAYED": "Delayed", "EARLY_DISMISSAL": "Early Dismissal"}
AL_TIMES = {"DELAYED": "9:30 AM", "EARLY_DISMISSAL": "12:15 PM"}
AL_CAPTIONS = (
    alsde.DATE,
    alsde.SYSTEM,
    alsde.SCHOOLS,
    alsde.TYPE,
    alsde.TIME,
    alsde.REASON,
    alsde.COMMENTS,
    alsde.MODIFIED,
)


def report(
    said: Said, *, schools: str = "All Schools", reason: str = "Snow/Ice", comment: str = ""
) -> str:
    """One report of the grid."""
    made = local(said.posted)
    shown = (
        f"{said.day.month}/{said.day.day}/{said.day.year}",
        f"SYNTHETIC {said.district} County",
        schools,
        AL_WORDS[said.status],
        AL_TIMES.get(said.status, "&nbsp;"),
        reason,
        comment or "&nbsp;",
        f"{made.month}/{made.day}/{made.year} {made.hour % 12 or 12}:{made:%M:%S %p}",
    )
    return "".join(f'<td class="dxgv">{cell}</td>' for cell in shown)


def grid(*reports: str) -> bytes:
    captions = "".join(
        f'<td id="ClosuresGrid_col{number}">{caption}</td>'
        for number, caption in enumerate(AL_CAPTIONS)
    )
    rows = "".join(f'<tr class="dxgvDataRow">{one}</tr>' for one in reports)
    return (
        f"<html><body><table><tr>{captions}</tr></table>"
        f'<table id="ClosuresGrid_DXMainTable">{rows}</table></body></html>'
    ).encode()


OCTOBER = Said(day=date(2026, 10, 8), posted="2026-10-08 05:10")


def grid_body(_now: datetime, saids: Sequence[Said]) -> bytes:
    # The year's older reports stay on it: a storm's, and one that was not for weather.
    old = (report(OCTOBER), report(replace(OCTOBER, district="Birch"), reason="Other"))
    return grid(*(report(said) for said in saids), *old)


GRID = Shape(
    "alsde-statewide",
    ALABAMA,
    grid_body,
    "{} County",
    statuses=("CLOSED", "DELAYED", "EARLY_DISMISSAL"),
)

# --- Louisiana's table: every parish on each of ten days, "Open" unless it was set otherwise -----

LOUISIANA = Where("LA", "22", "22017", "America/Chicago")
LA_WORDS = {
    "CLOSED": "Closed",
    "REMOTE": "Virtual Classes",
    "DELAYED": "Delayed Start",
    "EARLY_DISMISSAL": "Early Dismissal",
}
PARISH = {"Alder": "22991", "Birch": "22993"}


def table(first: date, said: dict[tuple[str, date], str]) -> bytes:
    """The layer's ten days from ``first``: ``said`` by parish and day, "Open" elsewhere."""
    features: list[dict[str, dict[str, str | int]]] = []
    for district, code in PARISH.items():
        for group in range(10):
            day = first + timedelta(days=group)
            midnight = datetime(day.year, day.month, day.day, tzinfo=ZoneInfo(LOUISIANA.zone))
            features.append(
                {
                    "attributes": {
                        "OBJECTID": len(features) + 1,
                        "GEOID": code,
                        "NAME": f"SYNTHETIC {district}",
                        "DATE_GROUP": group + 1,
                        "CLOSURE_DATE": int(midnight.timestamp() * 1000),
                        "STATUS": said.get((district, day), "Open"),
                    }
                }
            )
    names = ("OBJECTID", "GEOID", "NAME", "DATE_GROUP", "CLOSURE_DATE", "STATUS")
    return json.dumps({"fields": [{"name": one} for one in names], "features": features}).encode()


def table_body(_now: datetime, saids: Sequence[Said]) -> bytes:
    said = {(one.district, one.day): LA_WORDS[one.status] for one in saids}
    return table(date(2027, 1, 7), said)


TABLE = Shape("gohsep-parish-schools", LOUISIANA, table_body, "{} Parish")

# --- WIBX's sheet (Utica, New York): typed by hand, one day at its top, a row for each district ---

UTICA = Where("NY", "36", "36065", "America/New_York")
UTICA_WORDS = {
    "CLOSED": "Closed",
    "REMOTE": "Remote Learning",
    "DELAYED": "2 Hour Delay, No AM BOCES",
    "EARLY_DISMISSAL": "Early Dismissal",
}


def sheet(day: str, *rows: str, blank: int = 4) -> bytes:
    """The sheet as Google writes its CSV: the day, the header, the rows, and blank rows."""
    return "\r\n".join((f"{day},,", "SCHOOL,STATUS,Notes", *rows, *[",,"] * blank)).encode()


def slashed(day: date, year: str = "%y") -> str:
    """A day as the sheet writes it: "1/12/27"."""
    return f"{day.month}/{day.day}/{day:{year}}"


def typed(said: Said, words: str | None = None, note: str = "") -> str:
    return f'SYNTHETIC {said.district},"{words or UTICA_WORDS[said.status]}",{note}'


def sheet_body(now: datetime, saids: Sequence[Said]) -> bytes:
    day = max((said.day for said in saids), default=now.date())
    return sheet(slashed(day), *(typed(said) for said in saids if said.day == day))


SHEET = Shape("wibx-utica", UTICA, sheet_body, "{}", one_day=True)

# --- KRGV's closings article (Rio Grande Valley): prose, each sentence naming its day -----------

VALLEY = Where("TX", "48", "48215", "America/Chicago")
VALLEY_WORDS = {"CLOSED": "will be closed", "DELAYED": "will have a two-hour delay"}
ARTICLE_PATH = "/news/list-synthetic-schools-closed-due-to-cold-weather"


def news_page(*titles: str) -> bytes:
    """The station's page of new articles; each is at the made-up article's address."""
    items = "".join(
        f'<article class=" image-grid-item"><a title="{title}" href="{ARTICLE_PATH}"></a></article>'
        for title in (*titles, "SYNTHETIC forecast: windy and cooler")
    )
    return f"<html><head><title>News</title></head><body>{items}</body></html>".encode()


def article_body(now: datetime, saids: Sequence[Said]) -> bytes:
    """The article itself (its own address), or the page without one when nothing is said."""
    if not saids:
        return news_page()
    first = min([now, *(local(said.posted) for said in saids)])
    text = "".join(
        f"<p><strong>SYNTHETIC {said.district} ISD</strong></p><p>SYNTHETIC {said.district} ISD "
        f"{VALLEY_WORDS[said.status]} on {said.day:%A, %b}. {said.day.day}, {said.day.year}.</p>"
        for said in saids
    )
    return (
        "<html><head><title>LIST: SYNTHETIC school closures due to cold weather</title>"
        f'<link rel="canonical" href="https://www.krgv.com{ARTICLE_PATH}/"></head><body><article>'
        '<div class="meta-info-container"><span class="timestamp" '
        f"data-datetime=\"{{ts '{first:%Y-%m-%d %H:%M:%S}'}}\"></span></div>"
        f'<div class="article-content"><h2>HIDALGO COUNTY</h2>{text}</div></article></body></html>'
    ).encode()


ARTICLE = Shape(
    "station-articles-krgv", VALLEY, article_body, "{} ISD", statuses=("CLOSED", "DELAYED")
)

SHAPES = [WDEL, FEED, PRIVATE, CHARTER, GRID, TABLE, SHEET, ARTICLE]


@pytest.fixture(autouse=True)
def _made_up_districts(monkeypatch: pytest.MonkeyPatch) -> None:
    """The SYNTHETIC districts by the codes and names the two states know them by."""
    systems = {
        "SYNTHETIC Alder County": ALABAMA.alder,
        "SYNTHETIC Birch County": ALABAMA.birch,
    }
    parishes = {
        PARISH["Alder"]: (LOUISIANA.alder, "SYNTHETIC Alder Parish"),
        PARISH["Birch"]: (LOUISIANA.birch, "SYNTHETIC Birch Parish"),
    }
    monkeypatch.setattr(alsde, "SYSTEMS", systems)
    monkeypatch.setattr(gohsep, "PARISHES", parishes)
    # WIBX's sheet lights nothing yet: what its rows would light is held here for when it may.
    monkeypatch.setattr(resolve, "NOT_YET_LIT", frozenset())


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
    if status not in shape.statuses:
        return
    lists = shape.lists(tmp_path)
    now = "2027-01-11 18:00"
    lists.warm(now, {shape.source: shape.body(local(now), ())})
    lists.read(shape.source, "2027-01-11 18:10", shape.body(local(now), [Said(status=status)]))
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
    expected: dict[tuple[int, date], str] = {}
    for said in shape.held(saids):
        first = {"Alder": ALDER, "Birch": BIRCH}[said.district]
        expected |= both(first, said.day, "CLOSED")
    assert expected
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
    shown = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-12 05:41") == shown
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


# --- a day's rows gone from a list that still shows them that morning -----------------------------

SAME_DAY = pytest.mark.parametrize(
    "shape", [WDEL, FEED, PRIVATE, SHEET], ids=lambda one: one.source
)


def closed_since(folder: Path, shape: Shape, reads: Sequence[str]) -> Lists:
    """The list with one closing for Tuesday, put up on Monday evening and read at ``reads``."""
    lists = shape.lists(folder)
    lists.warm("2027-01-11 18:00", {shape.source: shape.body(local("2027-01-11 18:00"), ())})
    for when in ("2027-01-11 18:10", *reads):
        lists.read(shape.source, when, shape.body(local(when), [Said()]))
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")
    return lists


@SAME_DAY
def test_a_closing_moved_to_the_next_day_early_that_morning_leaves_its_day(
    tmp_path: Path, shape: Shape
) -> None:
    # The only closing on the list for Tuesday is corrected at 5:30 that morning to Wednesday.
    lists = closed_since(tmp_path, shape, ["2027-01-12 05:10"])
    moved = Said(day=WEDNESDAY, posted="2027-01-12 05:30")
    for when in ("2027-01-12 05:40", "2027-01-12 07:30", "2027-01-12 12:00", "2027-01-12 21:00"):
        lists.read(shape.source, when, shape.body(local(when), [moved]))
        assert lists.lit(when) == both(ALDER, WEDNESDAY, "CLOSED")
        assert lists.shows(when).opens == ()


@SAME_DAY
def test_a_list_cleared_early_that_morning_leaves_its_day_dark_and_not_open(
    tmp_path: Path, shape: Shape
) -> None:
    lists = closed_since(tmp_path, shape, ["2027-01-12 05:10"])
    lists.read(shape.source, "2027-01-12 05:40", shape.body(local("2027-01-12 05:40"), ()))
    assert lists.lit("2027-01-12 05:41") == both(ALDER, TUESDAY, "CLOSED")  # it is asked again
    for when in ("2027-01-12 05:50", "2027-01-12 09:30", "2027-01-12 15:00"):
        lists.read(shape.source, when, shape.body(local(when), ()))
        merged = lists.shows(when)
        assert (merged.closings, merged.opens) == ((), ())


@SAME_DAY
@pytest.mark.parametrize(
    ("last", "stays"),
    [("08:50", False), ("08:59", False), ("09:00", True), ("12:30", True)],
)
def test_the_morning_ends_at_nine_by_the_last_read_that_had_the_row(
    tmp_path: Path, shape: Shape, last: str, stays: bool
) -> None:
    # The list is found empty at half past two. Whether it dropped the row that morning or
    # moved on since is told by when the row was last there, not by when it was found gone.
    lists = closed_since(tmp_path, shape, ["2027-01-12 05:10", f"2027-01-12 {last}"])
    for when in ("2027-01-12 14:30", "2027-01-12 14:40", "2027-01-12 21:00"):
        lists.read(shape.source, when, shape.body(local(when), ()))
    assert lists.lit("2027-01-12 21:01") == (both(ALDER, TUESDAY, "CLOSED") if stays else {})
    assert lists.shows("2027-01-12 21:01").opens == ()


@SAME_DAY
def test_reads_that_fail_through_the_morning_never_bring_a_closing_back(
    tmp_path: Path, shape: Shape
) -> None:
    lists = closed_since(tmp_path, shape, ["2027-01-12 05:10"])
    for when in ("2027-01-12 05:40", "2027-01-12 07:00", "2027-01-12 08:30"):
        lists.read(shape.source, when, 503)
    assert lists.lit("2027-01-12 08:31") == {}  # the hold has ended
    for when in ("2027-01-12 10:00", "2027-01-12 10:10"):
        lists.read(shape.source, when, shape.body(local(when), ()))
        assert lists.lit(when) == {}


def unending(shape: Shape, today: date, said: Said) -> bytes:
    """The list with one closing "until further notice", still on it on ``today``."""
    if shape is WDEL:
        return widget(today, {said.day: filed(said, words="Closed Until Further Notice")})
    sentence = (
        "All schools in SYNTHETIC Alder County will be closed on Tue. Jan. 12, 2027 "
        "until further notice due to snow."
    )
    return feed(posting(said, sentence))


@pytest.mark.parametrize("shape", [WDEL, FEED], ids=lambda one: one.source)
@pytest.mark.parametrize("posted", ["2027-01-11 18:02", "2027-01-12 05:12"])
def test_until_further_notice_lights_no_day_after_its_own(
    tmp_path: Path, shape: Shape, posted: str
) -> None:
    body = unending(shape, TUESDAY, Said(posted=posted))
    lists = shape.lists(tmp_path)
    lists.warm(posted, {shape.source: shape.body(local(posted), ())})
    for when in ("2027-01-12 05:20", "2027-01-12 23:50"):
        lists.read(shape.source, when, body)
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")
    # Just after midnight, before a read of the new day, and after reads that still have it.
    assert lists.lit("2027-01-13 00:01") == {}
    for when in ("2027-01-13 00:20", "2027-01-13 05:10"):
        lists.read(shape.source, when, body)
        assert lists.lit(when) == {}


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


# --- WDEL's and Utica's: words of their own beside the status -------------------------------------


def beside(shape: Shape, words: str, note: str) -> bytes:
    """The list with one closing for Tuesday, in ``words``, and ``note`` beside it."""
    if shape is SHEET:
        return sheet(slashed(TUESDAY), typed(Said(), words, note))
    empty = '<p class="details"></p>'
    closing = filed(Said(), words=words)
    assert empty in closing
    return widget(MONDAY, {TUESDAY: closing.replace(empty, f'<p class="details">{note}</p>')})


TYPED = pytest.mark.parametrize("shape", [WDEL, SHEET], ids=lambda one: one.source)


@TYPED
@pytest.mark.parametrize("words", ["Closed", "2 Hour Delay"])
@pytest.mark.parametrize(
    "note",
    [
        "elementary only",
        "High School only",
        "Grades 9-12 only",
        "Pre-K only",
        "seniors only",
        "BOCES only",
        "Staff only",
        "after school activities only",
    ],
)
def test_a_note_that_keeps_a_status_to_a_part_is_read_with_it(
    tmp_path: Path, shape: Shape, words: str, note: str
) -> None:
    # As on a TV list: the row is no status of the district, for any reader of it. (The map
    # refuses a row with "only" in it too, whatever the status reader makes of the two.)
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-11 18:00", {shape.source: shape.body(local("2027-01-11 18:00"), ())})
    body = beside(shape, words, note)
    for when in ("2027-01-11 18:10", "2027-01-12 05:40"):
        lists.read(shape.source, when, body)
        lists.tv(when, alder=f"{words}. {note}")
        assert lists.lit(when) == {}
        assert lists.held_back(shape.source) == lists.held_back(TV)
        assert lists.held_back(TV) in ([Withheld.NOTE.value], [Withheld.NOT_STATUS.value])


@TYPED
@pytest.mark.parametrize(
    ("words", "note", "status"),
    [
        ("Closed", "", "CLOSED"),
        ("Closed.", "staff report", "CLOSED"),
        ("Closed", "Offices open", "CLOSED"),
        ("Closed", "Remote", "REMOTE"),
        ("2 Hour Delay", "Buses at 10", "DELAYED"),
        ("2 Hour Delay", "Remote", "REMOTE"),
    ],
)
def test_a_note_that_goes_with_the_whole_district_leaves_its_status(
    tmp_path: Path, shape: Shape, words: str, note: str, status: str
) -> None:
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-11 18:00", {shape.source: shape.body(local("2027-01-11 18:00"), ())})
    for when in ("2027-01-11 18:10", "2027-01-12 05:40"):
        lists.read(shape.source, when, beside(shape, words, note))
        assert lists.lit(when) == both(ALDER, TUESDAY, status)


# --- West Virginia's own --------------------------------------------------------------------------


def wv(folder: Path, when: str = "2027-01-11 18:00") -> Lists:
    """The feed and the private page, both with nothing posted until ``when``."""
    lists = Lists(folder, WEST_VIRGINIA, FEED.source, PRIVATE.source)
    for shape in (FEED, PRIVATE):
        lists.district(shape.name.format("SYNTHETIC Alder"))
        lists.district(shape.name.format("SYNTHETIC Birch"), BIRCH)
    today = local(when).date()
    lists.warm(when, {FEED.source: feed(), PRIVATE.source: page(today, local(when))})
    return lists


NOT_FOR_WEATHER = (
    "All schools in SYNTHETIC Alder County will be closed on Tue. Jan. 12, 2027 due to Water break."
)


@pytest.mark.parametrize(
    "sentence",
    [
        NOT_FOR_WEATHER,
        "All schools in SYNTHETIC Alder County will be closed.",
        "All schools in SYNTHETIC Alder County will be closed on Tue. Jan. 12, 2027 and Wed. "
        "Jan. 13, 2027 due to snow.",
        "All schools in SYNTHETIC Alder County will be closed on Tue. Jan. 12, 2027 and on Wed. "
        "Jan. 13, 2027 due to snow.",
        "All schools in SYNTHETIC Alder County will be closed on Wed. Jan. 12, 2027 due to snow.",
    ],
    ids=["water", "no-day", "two-days", "two-days-on", "not-that-weekday"],
)
def test_a_west_virginia_sentence_not_for_weather_or_not_for_one_day_lights_nothing(
    tmp_path: Path, sentence: str
) -> None:
    lists = wv(tmp_path)
    for when in ("2027-01-11 18:10", "2027-01-12 05:40"):
        lists.read(FEED.source, when, feed(posting(Said(), sentence)))
        assert lists.lit(when) == {}


def test_a_west_virginia_schools_line_lights_that_school_alone(tmp_path: Path) -> None:
    lists = wv(tmp_path)
    name = "SYNTHETIC Alder High School in SYNTHETIC Alder County"
    lists.school(name, ALDER + 1)
    lists.read(FEED.source, "2027-01-11 18:10", feed(posting(Said(), name=name)))
    assert lists.lit("2027-01-11 18:11") == {(ALDER + 1, TUESDAY): "CLOSED"}


def test_a_west_virginia_closing_taken_off_the_feed_in_its_day_goes_dark(tmp_path: Path) -> None:
    # Five counties are listed for the day; one is taken off while the others stay.
    lists = wv(tmp_path)
    others = [posting(Said(district=f"Other {number}")) for number in range(4)]
    lists.district("All schools in SYNTHETIC Other 1 County", BIRCH)
    lists.read(FEED.source, "2027-01-11 18:10", feed(posting(Said()), *others))
    stays = both(BIRCH, TUESDAY, "CLOSED")
    lists.read(FEED.source, "2027-01-12 05:10", feed(posting(Said()), *others))
    assert lists.lit("2027-01-12 05:11") == both(ALDER, TUESDAY, "CLOSED") | stays
    lists.read(FEED.source, "2027-01-12 05:40", feed(*others))
    merged = lists.shows("2027-01-12 05:41")
    assert lists.lit("2027-01-12 05:41") == stays
    assert merged.opens == ()  # taken back is not open


@pytest.mark.parametrize("again", [True, False], ids=["closed-again", "open-again"])
def test_west_virginias_feed_moving_to_the_next_day_keeps_this_days_closings(
    tmp_path: Path, again: bool
) -> None:
    # On Tuesday afternoon the feed holds Wednesday's announcements alone. Tuesday's closings are
    # as true as they were, also for a county that is listed again.
    lists = wv(tmp_path)
    lists.read(FEED.source, "2027-01-11 18:10", feed(posting(Said())))
    lists.read(FEED.source, "2027-01-12 13:30", feed(posting(Said())))
    then = Said(day=WEDNESDAY, posted="2027-01-12 14:00", district="Alder" if again else "Birch")
    for when in ("2027-01-12 14:10", "2027-01-12 14:40", "2027-01-12 21:00"):
        lists.read(FEED.source, when, feed(posting(then)))
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED") | both(
            ALDER if again else BIRCH, WEDNESDAY, "CLOSED"
        )
    lists.read(FEED.source, "2027-01-13 05:10", feed(posting(then)))
    assert set(lists.lit("2027-01-13 05:11").values()) == {"CLOSED"}
    assert {day for _school, day in lists.lit("2027-01-13 05:11")} == {WEDNESDAY}


def test_west_virginias_feed_cleared_in_the_afternoon_keeps_the_day_and_opens_no_one(
    tmp_path: Path,
) -> None:
    # In the morning it was taken back (above). After it the day's closings are over or the feed
    # has moved on: they are as true as they were.
    lists = wv(tmp_path)
    for when in ("2027-01-12 05:10", "2027-01-12 09:10", "2027-01-12 13:10"):
        lists.read(FEED.source, when, feed(posting(Said())))
    for when in ("2027-01-12 13:40", "2027-01-12 14:10"):
        lists.read(FEED.source, when, feed())
    merged = lists.shows("2027-01-12 14:11")
    assert merged.opens == ()
    assert lists.lit("2027-01-12 14:11") == both(ALDER, TUESDAY, "CLOSED")


def test_west_virginias_page_never_takes_a_tv_lists_closing_away(tmp_path: Path) -> None:
    # The page says "Closed: Yes; Delayed: No; Early out: No" of the school a TV list has closed:
    # read as words, that "No" is a denial of any closing, on every day.
    lists = wv(tmp_path, "2027-01-11 18:20")
    lists.tv("2027-01-11 18:35", alder="Closed Tuesday")
    assert lists.lit("2027-01-11 18:36") == both(ALDER, TUESDAY, "CLOSED")
    body = page(TUESDAY, local("2027-01-11 18:50"), cells(Said(posted="2027-01-11 18:41")))
    lists.read(PRIVATE.source, "2027-01-11 18:50", body)
    lists.tv("2027-01-11 18:50", alder="Closed Tuesday")
    assert lists.held_back(PRIVATE.source) == [None]
    assert lists.lit("2027-01-11 18:51") == both(ALDER, TUESDAY, "CLOSED")


@pytest.mark.parametrize("shown", ["Yes|Yes|No", "Some|No|No", "No|No|No", "No|2 hours|No"])
def test_a_west_virginia_page_row_with_no_plain_status_says_nothing(
    tmp_path: Path, shown: str
) -> None:
    lists = wv(tmp_path, "2027-01-11 18:20")
    lists.tv("2027-01-11 18:35", alder="Closed Tuesday")
    rows = [cells(Said(), shown), cells(Said(district="Birch"), shown)]
    for when in ("2027-01-11 18:50", "2027-01-12 05:10"):
        lists.read(PRIVATE.source, when, page(TUESDAY, local(when), *rows))
        lists.tv(when, alder="Closed Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")
    assert lists.held_back(PRIVATE.source) == [Withheld.NOT_STATUS.value] * 2


def test_the_state_lists_silence_never_carries_a_district() -> None:
    days = [MONDAY, TUESDAY, WEDNESDAY]
    listings = [(source, "5499991", day) for source in sorted(SILENT_LISTS) for day in days]
    assert audiences(listings, 3) == {}
    stations = load_registry().stations
    state_lists = {
        station.id
        for station in stations.values()
        if PLATFORM_TYPES[station.platform] is SourceType.STATE_BOARD
    }
    # Five are stations' own: no filled document of KVRR's has been read yet, WIBX's sheet is
    # typed by hand and stays at its last day, and three write an article or none.
    assert SILENT_LISTS - state_lists == {
        "kvrr-fargo",
        "station-articles-kmvt",
        "station-articles-kris",
        "station-articles-krgv",
        "wibx-utica",
    }
    assert set(stations) >= SILENT_LISTS


# --- the closings articles' own -------------------------------------------------------------------


def test_the_news_page_leads_to_the_article_and_a_district_taken_out_goes_dark(
    tmp_path: Path,
) -> None:
    lists = ARTICLE.lists(tmp_path)
    source = ARTICLE.source
    lists.warm("2027-01-11 17:00", {source: news_page()})
    alder = Said(posted="2027-01-11 17:30")
    birch = replace(alder, district="Birch")
    page = news_page("LIST: SYNTHETIC school closures due to cold weather")
    others = [replace(birch, district=f"Other {number}") for number in range(3)]

    def read(when: str, *saids: Said) -> None:
        article = article_body(local(when), [*saids, *others])
        lists.read(source, when, {"/news/": page, ARTICLE_PATH: article})

    read("2027-01-11 18:00", alder, birch)
    tuesday = both(ALDER, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-11 18:01") == tuesday | both(BIRCH, TUESDAY, "CLOSED")
    read("2027-01-11 18:20", alder)  # the newsroom takes one back
    assert lists.lit("2027-01-11 18:21") == tuesday
    # The article leaves the page while its day goes on: that is no word, and opens no one.
    lists.read(source, "2027-01-12 09:30", news_page())
    assert lists.shows("2027-01-12 09:31").opens == ()


def test_an_article_edited_in_words_not_known_takes_its_closing_down_at_once(
    tmp_path: Path,
) -> None:
    """The only district of the article is closed, then "back on": no other row tells of it."""
    lists = ARTICLE.lists(tmp_path)
    source = ARTICLE.source
    lists.warm("2027-01-11 17:00", {source: news_page()})
    page = news_page("LIST: SYNTHETIC school closures due to cold weather")
    closed = article_body(local("2027-01-11 17:30"), [Said(posted="2027-01-11 17:30")])
    words = b"will be closed on Tuesday, Jan. 12, 2027."
    assert words in closed

    def read(when: str, article: bytes) -> None:
        lists.read(source, when, {"/news/": page, ARTICLE_PATH: article})

    read("2027-01-11 18:00", closed)
    assert lists.lit("2027-01-11 18:01") == both(ALDER, TUESDAY, "CLOSED")
    read("2027-01-11 18:05", closed.replace(words, b"has changed its mind about Tuesday."))
    merged = lists.shows("2027-01-11 18:06")
    assert (merged.closings, merged.opens) == ((), ())
    # Named and unread, the district stands against no other list that knows more.
    lists.tv("2027-01-11 18:10", alder="Closed Tuesday")
    assert lists.lit("2027-01-11 18:11") == both(ALDER, TUESDAY, "CLOSED")


def test_the_article_not_readable_holds_its_rows_and_then_drops_them(tmp_path: Path) -> None:
    """The page of news answers, and the article it leads to is an error page."""
    down = b"<html><body>Down for maintenance</body></html>"
    lists = ARTICLE.lists(tmp_path)
    source = ARTICLE.source
    lists.warm("2027-01-11 17:00", {source: news_page()})
    page = news_page("LIST: SYNTHETIC school closures due to cold weather")
    article = article_body(local("2027-01-11 17:30"), [Said(posted="2027-01-11 17:30")])
    lists.read(source, "2027-01-11 18:00", {"/news/": page, ARTICLE_PATH: article})
    lists.read(source, "2027-01-11 18:30", {"/news/": page, ARTICLE_PATH: down})
    assert lists.lit("2027-01-11 18:31") == both(ALDER, TUESDAY, "CLOSED")
    lists.read(source, "2027-01-11 20:10", {"/news/": page, ARTICLE_PATH: down})
    merged = lists.shows("2027-01-11 20:11")
    assert (merged.closings, merged.opens) == ((), ())


def test_a_source_that_may_not_light_yet_shows_nothing_and_takes_nothing_away(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Twin Falls' stories stand so (KMVT): one of its own was read, and three are asked for."""
    assert frozenset({"station-articles-kmvt"}) == NOT_YET_LIT_SOURCES
    monkeypatch.setattr(resolve, "NOT_YET_LIT_SOURCES", frozenset({ARTICLE.source}))
    lists = ARTICLE.lists(tmp_path)
    lists.warm("2027-01-11 17:00", {ARTICLE.source: news_page()})
    body = article_body(local("2027-01-11 17:30"), [Said(posted="2027-01-11 17:30")])
    lists.read(ARTICLE.source, "2027-01-11 18:00", body)
    merged = lists.shows("2027-01-11 18:01")
    assert (merged.closings, merged.opens) == ((), ())
    assert set(lists.held_back(ARTICLE.source)) == {Withheld.EXCLUDED_PLATFORM.value}
    lists.tv("2027-01-11 18:10", alder="2 Hour Delay Tuesday")
    assert lists.lit("2027-01-11 18:11") == both(ALDER, TUESDAY, "DELAYED")


# --- Utica's own ----------------------------------------------------------------------------------


def utica(folder: Path, when: str = "2027-01-11 18:00") -> Lists:
    """WIBX's sheet, standing at the day of its last storm until ``when``."""
    lists = SHEET.lists(folder)
    lists.warm(when, {SHEET.source: LAST_STORM})
    return lists


LAST_STORM = sheet("12/21/26", typed(Said(status="DELAYED")), typed(Said(district="Birch")))


def test_uticas_sheet_left_standing_over_the_break_lights_nothing_on_the_first_school_day(
    tmp_path: Path,
) -> None:
    # Up since Dec 21, first read by a new ledger after the break, on Sunday evening and all of
    # Monday, Jan 4: every row says a bare "Closed" or a delay, none of it is for this day.
    lists = SHEET.lists(tmp_path)
    for when in (
        "2027-01-03 18:00",
        "2027-01-03 21:00",
        "2027-01-04 05:10",
        "2027-01-04 06:40",
        "2027-01-04 09:30",
        "2027-01-04 21:00",
    ):
        assert lists.read(SHEET.source, when, LAST_STORM) is Outcome.EMPTY
        merged = lists.shows(when)
        assert (merged.closings, merged.opens) == ((), ())


@pytest.mark.parametrize("year", ["%y", "%Y"])
@pytest.mark.parametrize(
    ("days", "lights"), [(-3, False), (-1, False), (0, True), (1, True), (365, False)]
)
def test_uticas_rows_light_the_day_at_the_top_and_no_other(
    tmp_path: Path, days: int, lights: bool, year: str
) -> None:
    lists = utica(tmp_path, "2027-01-12 05:00")
    day = TUESDAY + timedelta(days=days)
    body = sheet(slashed(day, year), typed(Said()), typed(Said(district="Birch", status="DELAYED")))
    lists.read(SHEET.source, "2027-01-12 05:10", body)
    shown = both(ALDER, day, "CLOSED") | both(BIRCH, day, "DELAYED")
    assert lists.lit("2027-01-12 05:11") == (shown if lights else {})
    assert lists.shows("2027-01-12 05:11").opens == ()


@pytest.mark.parametrize("day", ["", "Tuesday", "1/12", "1/12/27 - 1/13/27", "13/12/27"])
def test_uticas_sheet_with_no_one_day_at_its_top_lights_nothing(tmp_path: Path, day: str) -> None:
    lists = utica(tmp_path)
    for when in ("2027-01-11 18:10", "2027-01-12 05:10"):
        assert lists.read(SHEET.source, when, sheet(day, typed(Said()))) is Outcome.ERROR
        assert lists.lit(when) == {}


def test_uticas_sheet_whose_day_changes_while_its_rows_stay_lights_the_new_day_alone(
    tmp_path: Path,
) -> None:
    lists = utica(tmp_path)
    rows = typed(Said()), typed(Said(district="Birch"))
    # Typed for Monday by mistake on Monday evening, corrected to Tuesday ten minutes later.
    lists.read(SHEET.source, "2027-01-11 18:10", sheet("1/11/27", *rows))
    lists.read(SHEET.source, "2027-01-11 18:20", sheet("1/12/27", *rows))
    tuesday = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, TUESDAY, "CLOSED")
    shown = lists.lit("2027-01-11 18:21")
    assert {place: said for place, said in shown.items() if place[1] == TUESDAY} == tuesday
    # Early on Tuesday it is moved on to Wednesday: Tuesday goes dark, and is not open.
    lists.read(SHEET.source, "2027-01-12 05:10", sheet("1/12/27", *rows))
    assert lists.lit("2027-01-12 05:11") == tuesday
    wednesday = both(ALDER, WEDNESDAY, "CLOSED") | both(BIRCH, WEDNESDAY, "CLOSED")
    for when in ("2027-01-12 05:40", "2027-01-12 07:30"):
        lists.read(SHEET.source, when, sheet("1/13/27", *rows))
        assert lists.lit(when) == wednesday
        assert lists.shows(when).opens == ()


def test_uticas_sheet_lights_nothing_and_takes_nothing_away_until_it_may(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The day is typed anew above the last storm's rows, which are typed over one by one: no
    old row may show its district closed on the new day."""
    monkeypatch.setattr(resolve, "NOT_YET_LIT", NOT_YET_LIT)
    lists = utica(tmp_path)
    old = [typed(Said(status="DELAYED")), typed(Said(district="Birch"))]
    evening = {
        "2027-01-11 18:10": sheet("1/12/27", *old),
        "2027-01-11 18:20": sheet("1/12/27", typed(Said()), old[1]),
        "2027-01-11 18:30": sheet("1/12/27", typed(Said())),
        "2027-01-11 18:40": sheet("1/12/27", typed(Said())),
    }
    for when, body in evening.items():
        lists.read(SHEET.source, when, body)
        assert lists.lit(when) == {}
        assert lists.shows(when).opens == ()
        assert set(lists.held_back(SHEET.source)) == {Withheld.EXCLUDED_PLATFORM.value}
    # Another list's delay stands beside the sheet's "Closed" for the same district and day.
    lists.tv("2027-01-11 18:50", alder="2 Hour Delay Tuesday")
    lists.read(SHEET.source, "2027-01-11 18:50", evening["2027-01-11 18:40"])
    assert lists.lit("2027-01-11 18:50") == both(ALDER, TUESDAY, "DELAYED")


def test_uticas_sheet_moved_on_that_evening_keeps_the_day_that_was_closed(tmp_path: Path) -> None:
    lists = utica(tmp_path)
    for when in ("2027-01-11 18:10", "2027-01-12 05:10", "2027-01-12 12:10"):
        lists.read(SHEET.source, when, sheet("1/12/27", typed(Said())))
    lists.read(SHEET.source, "2027-01-12 18:10", sheet("1/13/27", typed(Said(district="Birch"))))
    shown = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, WEDNESDAY, "CLOSED")
    assert lists.lit("2027-01-12 18:11") == shown


def test_a_district_taken_off_uticas_sheet_goes_dark_and_the_others_stay(tmp_path: Path) -> None:
    lists = utica(tmp_path)
    alder, birch = typed(Said()), typed(Said(district="Birch"))
    others = [typed(Said(district=f"Other {number}")) for number in range(3)]
    lists.read(SHEET.source, "2027-01-12 05:10", sheet("1/12/27", alder, birch, *others))
    shown = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-12 05:11") == shown
    lists.read(SHEET.source, "2027-01-12 05:40", sheet("1/12/27", birch, *others))
    assert lists.lit("2027-01-12 05:41") == both(BIRCH, TUESDAY, "CLOSED")
    assert lists.shows("2027-01-12 05:41").opens == ()


@pytest.mark.parametrize(
    ("words", "note", "status"),
    [
        ("2 Hour Delay, No AM BOCES", "", "DELAYED"),
        ("2 Hour Delay", "No AM BOCES", "DELAYED"),
        ("2 Hour Delay", "", "DELAYED"),
        ("Closed", "No BOCES", "CLOSED"),
        ("CLOSED", "", "CLOSED"),
        ("Closed Tuesday", "", "CLOSED"),
        ("Closed until further notice", "", "CLOSED"),
        ("Remote Learning", "", "REMOTE"),
        ("Early Dismissal, No PM BOCES", "", "EARLY_DISMISSAL"),
        # Words of another day, in either cell, stand against the day at the top: neither lights.
        ("Closed Wednesday", "", None),
        ("Closed", "Closed Wednesday", None),
        ("", "", None),
        ("No AM BOCES", "", None),
        # Part of a program is read as on every list: it says too little of the district.
        ("2 Hour Delay, No AM Pre-K", "", None),
        ("Closed", "Grades 9-12", None),
    ],
)
def test_uticas_status_is_read_as_it_is_written_and_its_note_beside_it(
    tmp_path: Path, words: str, note: str, status: str | None
) -> None:
    lists = utica(tmp_path)
    row = f'SYNTHETIC Alder,"{words}","{note}"'
    lists.read(SHEET.source, "2027-01-11 18:10", sheet("1/12/27", row))
    shown = {} if status is None else both(ALDER, TUESDAY, status)
    assert lists.lit("2027-01-11 18:11") == shown
    assert lists.shows("2027-01-11 18:11").opens == ()


@pytest.mark.parametrize("words", ["2 Hour Delay, No AM BOCES", "No AM BOCES"])
def test_uticas_words_about_boces_take_no_other_lists_word_away(tmp_path: Path, words: str) -> None:
    lists = utica(tmp_path)
    for when in ("2027-01-11 18:10", "2027-01-11 18:40"):
        lists.read(SHEET.source, when, sheet("1/12/27", typed(Said(), words)))
        lists.tv(when, alder="2 Hour Delay Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "DELAYED")


# --- Alabama's own --------------------------------------------------------------------------------


def alabama(folder: Path, when: str = "2027-01-11 18:00") -> Lists:
    lists = GRID.lists(folder)
    lists.warm(when, {GRID.source: grid_body(local(when), ())})
    return lists


def others(posted: str = "2027-01-11 17:30") -> list[str]:
    """Four other systems' closings (none of them in the directory)."""
    return [report(Said(district=f"Other {number}", posted=posted)) for number in range(4)]


@every_list
def test_a_state_boards_district_ids_do_not_hold_it_back(shape: Shape) -> None:
    station = load_registry().stations[shape.source]
    assert bool(station.leaids) is (shape in (GRID, TABLE))
    # District ids still hold back a county office's list and every district's own page.
    kept = {PLATFORM_TYPES[one.platform] for one in load_registry().stations.values() if one.leaids}
    assert kept == {SourceType.STATE_BOARD, SourceType.COUNTY_OFFICE, SourceType.DISTRICT_SITE}


def test_alabamas_old_reports_are_not_on_the_list_the_map_reads(tmp_path: Path) -> None:
    # Reports of October stay on the list all year. One for "Other" read as no status names its
    # system for no day of its own, so the learning would take that system as never shown open.
    lists = alabama(tmp_path)
    assert lists.read(GRID.source, "2027-01-11 18:10", grid_body(local("2027-01-11 18:10"), ()))
    assert lists.world.last[GRID.source] == []
    today = report(Said(day=MONDAY, posted="2027-01-11 05:10"), reason="Other")
    lists.read(GRID.source, "2027-01-11 18:20", grid(today, report(OCTOBER)))
    assert len(lists.world.last[GRID.source]) == 1
    assert named_of(lists.world.resolve()) == {ALABAMA.alder: {"*": {"?"}}}


@pytest.mark.parametrize("reason", ["Other", "Schools closed for snow", ""])
def test_alabamas_report_not_for_weather_lights_nothing_and_darkens_nothing(
    tmp_path: Path, reason: str
) -> None:
    lists = alabama(tmp_path)
    lists.tv("2027-01-11 18:05", alder="Closed Tuesday")
    for when in ("2027-01-11 18:30", "2027-01-12 05:40"):
        rows = [report(Said(), reason=reason), report(Said(district="Birch"), reason=reason)]
        lists.read(GRID.source, when, grid(*rows))
        lists.tv(when, alder="Closed Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")
    assert lists.held_back(GRID.source) == [Withheld.NOT_STATUS.value] * 2


def test_alabamas_report_for_some_schools_lights_those_of_its_system_alone(tmp_path: Path) -> None:
    lists = alabama(tmp_path)
    lists.school("SYNTHETIC Alder High (SYNTHETIC Alder County)", ALDER + 1)
    lists.school("SYNTHETIC Namesake (SYNTHETIC Alder County)", BIRCH)  # another system's school
    lists.district("SYNTHETIC Town (SYNTHETIC Alder County)")  # the system itself, by its likeness
    named = "SYNTHETIC Alder High<br>SYNTHETIC Namesake<br/>SYNTHETIC Town"
    for when in ("2027-01-11 18:10", "2027-01-12 05:40"):
        lists.read(GRID.source, when, grid(report(Said(), schools=named)))
        assert lists.lit(when) == {(ALDER + 1, TUESDAY): "CLOSED"}
    rejected = Withheld.REJECTED_MATCH.value
    assert Counter(lists.held_back(GRID.source)) == {None: 1, rejected: 2}


def test_alabamas_report_that_names_no_school_lights_nothing(tmp_path: Path) -> None:
    lists = alabama(tmp_path)
    lists.read(GRID.source, "2027-01-11 18:10", grid(report(Said(), schools="")))
    assert lists.lit("2027-01-11 18:11") == {}
    assert lists.held_back(GRID.source) == [Withheld.REJECTED_MATCH.value]


def test_alabamas_report_cut_to_an_empty_cell_goes_dark_and_one_filled_in_lights(
    tmp_path: Path,
) -> None:
    # "All Schools" and an empty cell are two reports, though the rest of the two is the same.
    lists = alabama(tmp_path)
    for when in ("2027-01-11 18:10", "2027-01-12 05:10"):
        rows = [report(Said()), report(Said(district="Birch"), schools="")]
        lists.read(GRID.source, when, grid(*rows, *others()))
        assert lists.lit(when) == both(ALDER, TUESDAY, "CLOSED")
    rows = [report(Said(), schools=""), report(Said(district="Birch"))]
    lists.read(GRID.source, "2027-01-12 05:40", grid(*rows, *others()))
    assert lists.lit("2027-01-12 05:41") == both(BIRCH, TUESDAY, "CLOSED")


@pytest.mark.parametrize("schools", ["All Schools", "SYNTHETIC Alder High"])
def test_a_report_of_a_system_the_table_does_not_know_lights_nothing(
    tmp_path: Path, schools: str
) -> None:
    # Its name matches a district (or a school of it), but no code holds the row to that one.
    lists = alabama(tmp_path)
    lists.district("SYNTHETIC Alder")
    lists.school("SYNTHETIC Alder High (SYNTHETIC Alder)", ALDER + 1)
    unknown = report(Said(), schools=schools).replace("SYNTHETIC Alder County", "SYNTHETIC Alder")
    for when in ("2027-01-11 18:10", "2027-01-12 05:40"):
        lists.read(GRID.source, when, grid(unknown))
        assert lists.lit(when) == {}
    assert lists.held_back(GRID.source) == [Withheld.REJECTED_MATCH.value]
    (state,) = [one for one in lists.world.resolve() if one.source_id == GRID.source]
    assert len(state.unmatched) == 1  # it waits in the private queue


# Alabama has no type for a day of learning at home: a system reports one as "Closed".

TV_REMOTE = "Closed Tuesday - eLearning day"


@pytest.mark.parametrize(
    ("tv_at", "state_at"),
    [
        ("2027-01-11 18:20", "2027-01-11 18:20"),
        ("2027-01-11 18:20", "2027-01-11 20:10"),  # the state's word is the later one
        ("2027-01-11 20:10", "2027-01-11 18:20"),
    ],
)
@pytest.mark.parametrize("comment", ["eLearning day", ""])
def test_alabamas_closed_never_takes_a_tv_lists_elearning_day_away(
    tmp_path: Path, tv_at: str, state_at: str, comment: str
) -> None:
    lists = alabama(tmp_path)
    said = Said(posted=f"{state_at[:-1]}1")
    for number in range(8):
        when = f"{local('2027-01-11 18:20') + timedelta(minutes=30 * number):%Y-%m-%d %H:%M}"
        minutes = local(when)
        lists.tv(when, **({"alder": TV_REMOTE} if minutes >= local(tv_at) else {}))
        rows = [report(said, comment=comment)] if minutes >= local(state_at) else []
        lists.read(GRID.source, when, grid(*rows, *others()))
    merged = lists.shows("2027-01-11 21:51")
    assert lists.lit("2027-01-11 21:51") == both(ALDER, TUESDAY, "REMOTE")
    assert merged.withheld.get("conflict", 0) == 0


def test_alabamas_closed_stands_alone_and_beside_a_tv_lists_closed(tmp_path: Path) -> None:
    lists = alabama(tmp_path)
    rows = [
        report(Said(), comment="eLearning day"),
        report(Said(district="Birch"), comment="eLearning day"),
    ]
    for when in ("2027-01-11 18:20", "2027-01-12 05:40"):
        lists.tv(when, alder="Closed Tuesday")
        lists.read(GRID.source, when, grid(*rows, *others()))
        shown = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, TUESDAY, "CLOSED")
        assert lists.lit(when) == shown


def test_alabamas_closed_after_a_tv_lists_newer_word_stands_as_before(tmp_path: Path) -> None:
    # The TV list changed its own eLearning day to a delay before the state said "Closed": the
    # state's word is the last one. And one gone from the TV list no longer speaks for it.
    lists = alabama(tmp_path)
    lists.tv("2027-01-11 18:20", alder=TV_REMOTE, birch=TV_REMOTE)
    lists.tv("2027-01-11 18:50", alder="2 Hour Delay Tuesday", birch=TV_REMOTE)
    lists.tv("2027-01-12 05:10", alder="2 Hour Delay Tuesday")
    rows = [report(Said(posted="2027-01-12 05:20")), report(Said(district="Birch"))]
    lists.read(GRID.source, "2027-01-12 05:10", grid(*others()))
    lists.read(GRID.source, "2027-01-12 05:40", grid(*rows, *others()))
    shown = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-12 05:41") == shown


@pytest.mark.parametrize("shape", [WDEL, FEED, TABLE], ids=lambda one: one.source)
def test_a_closed_of_a_list_with_a_word_for_elearning_is_still_another_word(
    tmp_path: Path, shape: Shape
) -> None:
    lists = shape.lists(tmp_path)
    lists.warm("2027-01-11 18:00", {shape.source: shape.body(local("2027-01-11 18:00"), ())})
    lists.tv("2027-01-11 18:30", alder=TV_REMOTE)
    said = Said(posted="2027-01-11 18:20")
    lists.read(shape.source, "2027-01-11 18:30", shape.body(local("2027-01-11 18:30"), [said]))
    merged = lists.shows("2027-01-11 18:31")
    assert merged.closings == ()
    assert merged.withheld["conflict"] == 2


def test_alabamas_report_gone_or_cut_to_some_schools_was_taken_back(tmp_path: Path) -> None:
    lists = alabama(tmp_path)
    lists.school("SYNTHETIC Alder High (SYNTHETIC Alder County)", ALDER + 1)
    lists.read(GRID.source, "2027-01-11 18:10", grid(report(Said()), *others()))
    lists.read(GRID.source, "2027-01-12 05:10", grid(report(Said()), *others()))
    assert lists.lit("2027-01-12 05:11") == both(ALDER, TUESDAY, "CLOSED")
    cut = report(Said(posted="2027-01-12 05:30"), schools="SYNTHETIC Alder High")
    lists.read(GRID.source, "2027-01-12 05:40", grid(cut, *others()))
    assert lists.lit("2027-01-12 05:41") == {(ALDER + 1, TUESDAY): "CLOSED"}
    lists.read(GRID.source, "2027-01-12 06:10", grid(*others()))
    merged = lists.shows("2027-01-12 06:11")
    assert (merged.closings, merged.opens) == ((), ())


def test_alabamas_time_is_shown_and_never_disputes_a_tv_lists_hour(tmp_path: Path) -> None:
    lists = alabama(tmp_path, "2027-01-12 04:50")
    lists.tv("2027-01-12 05:00", alder="2 Hour Delay today")
    saids = [
        Said(status="DELAYED", posted="2027-01-12 05:05"),
        Said(status="DELAYED", district="Birch", posted="2027-01-12 05:05"),
    ]
    for when in ("2027-01-12 05:10", "2027-01-12 05:40"):
        lists.read(GRID.source, when, grid(*(report(said) for said in saids)))
        lists.tv(when, alder="2 Hour Delay today")
        merged = lists.shows(when)
        assert merged.withheld.get("conflict", 0) == 0
        shown = {one.school: (one.shift_minutes, one.clock_minute) for one in merged.closings}
        tv, state = (120, None), (None, 9 * 60 + 30)
        assert shown == {ALDER: tv, ALDER + 1: tv, BIRCH: state, BIRCH + 1: state}


# --- Louisiana's own ------------------------------------------------------------------------------


def louisiana(folder: Path, when: str = "2027-01-11 18:00") -> Lists:
    lists = TABLE.lists(folder)
    lists.warm(when, {TABLE.source: table(date(2026, 10, 7), {})})  # the last event's table
    return lists


def test_louisianas_new_table_never_takes_a_tv_lists_closing_away(tmp_path: Path) -> None:
    # The state opens the next event's table: "Open" for every parish on each of ten days, before
    # any parish has said a word.
    lists = louisiana(tmp_path)
    lists.tv("2027-01-11 18:20", alder="Closed Tuesday", birch="Closed Tuesday")
    shown = both(ALDER, TUESDAY, "CLOSED") | both(BIRCH, TUESDAY, "CLOSED")
    assert lists.lit("2027-01-11 18:21") == shown
    for when in ("2027-01-11 18:40", "2027-01-12 05:10"):
        assert lists.read(TABLE.source, when, table(MONDAY, {})) is Outcome.EMPTY
        lists.tv(when, alder="Closed Tuesday", birch="Closed Tuesday")
        merged = lists.shows(when)
        assert lists.lit(when) == shown
        assert merged.opens == ()


def test_louisianas_planned_closure_says_nothing(tmp_path: Path) -> None:
    lists = louisiana(tmp_path)
    lists.tv("2027-01-11 18:20", alder="2 Hour Delay Tuesday")
    said = {("Alder", TUESDAY): "Planned Closure", ("Birch", TUESDAY): "Planned Closure"}
    for when in ("2027-01-11 18:40", "2027-01-12 05:10"):
        lists.read(TABLE.source, when, table(MONDAY, said))
        lists.tv(when, alder="2 Hour Delay Tuesday")
        assert lists.lit(when) == both(ALDER, TUESDAY, "DELAYED")
    assert lists.held_back(TABLE.source) == [Withheld.NOT_STATUS.value] * 2


def test_louisianas_parish_set_back_to_open_goes_dark(tmp_path: Path) -> None:
    lists = louisiana(tmp_path)
    closed = {(name, day): "Closed" for name in PARISH for day in (TUESDAY, WEDNESDAY)}
    lists.read(TABLE.source, "2027-01-11 18:10", table(MONDAY, closed))
    lists.read(TABLE.source, "2027-01-12 05:10", table(MONDAY, closed))
    every_day = [
        both(first, day, "CLOSED") for first in (ALDER, BIRCH) for day in (TUESDAY, WEDNESDAY)
    ]
    assert lists.lit("2027-01-12 05:11") == {
        key: one for part in every_day for key, one in part.items()
    }
    closed.pop(("Alder", TUESDAY))
    lists.read(TABLE.source, "2027-01-12 05:40", table(MONDAY, closed))
    assert (ALDER, TUESDAY) not in lists.lit("2027-01-12 05:41")
    assert (ALDER, WEDNESDAY) in lists.lit("2027-01-12 05:41")
    assert (BIRCH, TUESDAY) in lists.lit("2027-01-12 05:41")
    assert lists.shows("2027-01-12 05:41").opens == ()

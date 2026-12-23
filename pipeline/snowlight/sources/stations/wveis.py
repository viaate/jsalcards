"""West Virginia's statewide school closings (WVEIS, West Virginia Department of Education).

County board offices post their announcements to
``https://wveis.k12.wv.us/closings/``, whose page says "Running an automated news
service? Use the RSS feed." and links ``/closings/rss.php``. Variant this adapter
reads:

``wveis-rss``
    The RSS feed. The feed's own comment says it carries public schools only,
    "announcements affecting entire counties at once or individual schools in
    counties". Each ``<item>`` is one posting, as the storm-day capture of
    2026-01-29 17:45 UTC shows (55 of them, one per county)::

        <item><title>All schools in Marion County</title>
          <link>https://wveis.k12.wv.us/closings/county.php?id=47</link>
          <description><![CDATA[As of Jan 28, 11:08am: All schools in Marion County will be
            non-traditional learning on Thu. Jan. 29, 2026 due to Weather.]]></description>
          <pubDate>Wed, 28 Jan 2026 11:08:31 -0500</pubDate>
          <guid isPermaLink="false">11677-1769616511</guid></item>

    The title is the name (it says whom the posting is for: a whole county's
    schools, or a school), the description the status (the posting's own sentence,
    kept whole), and the item's ``pubDate`` its own time (``updated_scope`` ``row``; written
    in ISO form, as fed in ``pub_date``); the ``link`` (the county's page) and ``guid`` go in
    ``raw_extra``, as does any other child element by its tag. The day the posting is for is
    the one date its sentence names ("on Thu. Jan. 29, 2026"), in ``closure_date``: a
    sentence that names none, two, or a date of another weekday has no ``closure_date`` and
    lights nothing (:data:`snowlight.live.provenance.BOARD_ROW_DATES`). The feed's own time
    is that of its last change, not of the read (the capture above was fed 17 hours before),
    so it says nothing of whether the copy is current. With nothing posted the feed holds one
    item, "No closings to
    report" / "Nothing to report" (live on 2026-09-27, archived 2024-11-21): the
    empty state. An item without a title or description raises
    :class:`~snowlight.sources.stations.model.ShapeError`, as does a feed that
    mixes the no-closings item with postings.

``wveis-page``
    The closings pages themselves, which the server writes: the public schools' list
    (``/closings/``, also ``?text=1``), and the private and public charter schools'
    lists the feed leaves out (``private.php``, ``charter.php``). Each says which day
    it is about ("For today, Monday February 23, 2026 - as of Feb 23, 8:56am") and
    lists its postings in one ``table.closings-table``, one row per county (or per
    school, on the private and charter lists), as the storm-day captures of
    2025-01-05 and 2026-02-23 show::

        <tr><th>County</th><th>Closings</th><th>Delays</th><th>Dismissals</th>
            <th>Non-traditional</th><th>Bus info</th><th>Last update</th></tr>
        <tr><td><a href="county.php?id=4">Berkeley</a></td><td><span class="red">All</span></td>
            <td>None</td><td>None</td><td>None</td><td>None</td><td>Jan 5, 2:23pm</td></tr>

    (private.php's columns: School, Closed, Delayed, Early out, Last update.) The
    first cell is the name. The status is made of the one column that says "All" or
    "Yes", in the words the status reader knows (:data:`COLUMNS`), and the day line's date
    ("Closed on Monday, January 6, 2025"): the reader takes the page's own "Delays: None"
    beside it for a denial, which stands against every other list's closing. A row of which
    two columns say so, or one says "Some", or a cell or column this file does not know,
    gives no plain status (:data:`NO_PLAIN_STATUS`) and says nothing. The "Bus info" column is
    no status. The cells as shown go in ``raw_extra["columns"]`` ("Closings: All; Delays:
    None; ..."), the day line in ``day``, its date in ``closure_date``, and the first cell's
    link in ``link``. The last cell ("Last update") is the row's own time (``updated_scope``
    ``row``), with the year of the day line: "Just now" and the like give none (as shown in
    ``last_update``). With nothing posted the page says "No announcements to
    report" under its day line and holds no table (live on 2026-09-27, in the page
    template of that date; the storm-day captures use an older template, with the
    list in ``div#wvde-content``): the empty state.

Anything else raises :class:`~snowlight.sources.stations.model.ShapeError`.

Every listing seen filled (three pages, two feeds and a private page, January 2025 to February
2026) holds the postings of one day, that day or the next, and none of a day that was over. A
posting gone while others of its day are still listed was taken back
(:data:`snowlight.live.provenance.DAY_LISTS`). Whether every county posts is not known, so the
lists' silence is not read as open (:data:`snowlight.predict.labels.SILENT_LISTS`).
"""

import re
from collections.abc import Mapping, Sequence
from datetime import date, datetime
from email.utils import parsedate_to_datetime
from typing import Final
from xml.etree import ElementTree

from selectolax.parser import HTMLParser, Node

from snowlight.sources.stations.body import decode
from snowlight.sources.stations.model import JsonScalar, Listing, ParsedRow, ShapeError
from snowlight.sources.stations.regional import (
    collapse,
    document,
    html_text,
    listing,
    node_text,
    on_day,
    row,
)

VARIANT = "wveis-rss"
PAGE = "wveis-page"
PAGE_EMPTY = "No announcements to report"
_CONTENT = ("div#page-content", "div#wvde-content")
_FIRST = frozenset({"County", "School"})
_LAST = "Last update"
_DAY = "For "
EMPTY_TITLE = "No closings to report"
EMPTY_DESCRIPTION = "Nothing to report"
_ROW_TAGS = frozenset({"title", "description", "pubDate"})
_MIN_COLUMNS = 3
COLUMNS: Final[Mapping[str, str]] = {
    "Closings": "Closed",
    "Closed": "Closed",
    "Delays": "Delayed",
    "Delayed": "Delayed",
    "Dismissals": "Early dismissal",
    "Early out": "Early dismissal",
    "Non-traditional": "Remote learning",
}
"""A page's status columns, in the words the status reader knows."""
NOT_STATUS: Final = frozenset({"Bus info"})
NOBODY: Final = frozenset({"", "None", "No"})
EVERYBODY: Final = frozenset({"All", "Yes"})
NO_PLAIN_STATUS: Final = "No one plain word for all"
"""The words of a page's row that gives no one status for the whole of its name: they say none."""
_ON: Final = re.compile(
    r"\bon (Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\.? ([A-Z][a-z]{2})[a-z]*\.? "
    r"(\d{1,2}), (\d{4})\b"
)
_FOR: Final = re.compile(
    r"For \w+ ?, (Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? ([A-Z][a-z]{2})[a-z]* "
    r"(\d{1,2}), (\d{4})\b"
)


def _date(parts: Sequence[str]) -> date | None:
    """The date of a weekday, month, day and year, when there is one and the weekday is its own."""
    weekday, month, number, year = parts
    try:
        found = datetime.strptime(f"{month} {number} {year}", "%b %d %Y").date()
    except ValueError:
        return None
    return found if f"{found:%a}" == weekday else None


def _posting_day(sentence: str) -> date | None:
    """The one day a posting's sentence names."""
    days = {_date(parts) for parts in _ON.findall(sentence)}
    return days.pop() if len(days) == 1 else None


def _text(item: ElementTree.Element, tag: str) -> str | None:
    found = item.find(tag)
    return None if found is None else collapse("".join(found.itertext()))


def _posting(item: ElementTree.Element) -> ParsedRow | None:
    title, description = _text(item, "title"), _text(item, "description")
    if title is None or description is None:
        raise ShapeError("a WVEIS feed item without a title or description")
    extra: dict[str, JsonScalar] = {}
    for child in item:
        if child.tag in _ROW_TAGS:
            continue
        if len(child):
            raise ShapeError(f"a WVEIS feed item's {child.tag!r} is not plain text")
        extra[child.tag] = collapse(child.text or "")
    day = _posting_day(description)
    if day is not None:
        extra["closure_date"] = day.isoformat()
    updated = _text(item, "pubDate") or None
    try:
        moment = None if updated is None else parsedate_to_datetime(updated)
    except ValueError:
        moment = None
    if moment is not None and moment.tzinfo is not None:
        extra["pub_date"] = updated
        extra["updated_scope"] = "row"
        updated = moment.isoformat()
    return row(title, description, updated, extra)


def _status(cells: Mapping[str, str], day: date | None) -> str:
    """A page's row in the status reader's words: the one thing it says of all of its name."""
    said = {
        heading: cell
        for heading, cell in cells.items()
        if heading not in NOT_STATUS and cell not in NOBODY
    }
    if len(said) != 1:
        return NO_PLAIN_STATUS
    ((heading, cell),) = said.items()
    if heading not in COLUMNS or cell not in EVERYBODY:
        return NO_PLAIN_STATUS
    return COLUMNS[heading] if day is None else f"{COLUMNS[heading]} {on_day(day)}"


def _last_update(text: str, day: date | None) -> str | None:
    """A row's "Jan 5, 2:23pm" with its year: the last such day not after the one it is for."""
    for year in () if day is None else (day.year, day.year - 1):
        try:
            found = datetime.strptime(f"{year} {text}", "%Y %b %d, %I:%M%p")
        except ValueError:
            continue
        if day is not None and found.date() <= day:
            return f"{found:%Y-%m-%d %H:%M}"
    return None


def _page_rows(table: Node, day: str | None) -> list[ParsedRow | None]:
    headers = [node_text(th) for th in table.css("th")]
    if len(headers) < _MIN_COLUMNS or headers[0] not in _FIRST or headers[-1] != _LAST:
        raise ShapeError(f"a WVEIS closings table with the columns {headers}")
    line = None if day is None else _FOR.match(day)
    own = None if line is None else _date(line.groups())
    found: list[ParsedRow | None] = []
    for tr in table.css("tr"):
        cells = tr.css("td")
        if not cells:
            continue
        if len(cells) != len(headers):
            raise ShapeError(f"a WVEIS closings row has {len(cells)} cells, not {len(headers)}")
        texts = [node_text(td) for td in cells]
        shown = dict(zip(headers[1:-1], texts[1:-1], strict=True))
        extra: dict[str, JsonScalar] = {"columns": "; ".join(f"{h}: {c}" for h, c in shown.items())}
        if day:
            extra["day"] = day
        if own is not None:
            extra["closure_date"] = own.isoformat()
        link = cells[0].css_first("a")
        if link is not None and link.attributes.get("href"):
            extra["link"] = link.attributes.get("href")
        updated = _last_update(texts[-1], own)
        if updated is not None:
            extra["last_update"] = texts[-1]
            extra["updated_scope"] = "row"
        found.append(row(texts[0], _status(shown, own), updated or texts[-1] or None, extra))
    return found


def _page(content: Node) -> Listing:
    tables = content.css("table.closings-table")
    caption = content.css_first("table.closings-table caption")
    lines = [node_text(p) for p in content.css("p")]
    day = (
        node_text(caption)
        if caption is not None
        else next((line for line in lines if line.startswith(_DAY)), None)
    )
    empty = PAGE_EMPTY in lines
    if len(tables) > 1:
        raise ShapeError("a WVEIS closings page with more than one table")
    found = _page_rows(tables[0], day) if tables else []
    rows = [item for item in found if item is not None]
    if rows and empty:
        raise ShapeError("a WVEIS closings page lists postings and says there are none")
    if not found and not empty:
        raise ShapeError("a WVEIS closings page with no postings and no no-announcements line")
    return listing(PAGE, rows, skipped=len(found) - len(rows))


def parse(body: bytes) -> Listing:
    """Read the WVEIS closings RSS feed or one of the closings pages."""
    text = html_text(body)
    if "<rss" not in text[:1000]:
        tree = HTMLParser(text)
        content = next((node for sel in _CONTENT if (node := tree.css_first(sel))), None)
        if content is None:
            raise ShapeError("not the WVEIS closings feed or page")
        return _page(content)
    try:
        root = ElementTree.fromstring(decode(body))  # noqa: S314 - a small state feed
    except ElementTree.ParseError as error:
        raise ShapeError(f"the RSS feed does not parse: {error}") from error
    channel = root.find("channel")
    if root.tag != "rss" or channel is None:
        raise ShapeError("not an RSS feed")
    items = channel.findall("item")
    if not items:
        raise ShapeError("the WVEIS feed holds no item, not even its no-closings item")
    empty = [
        item
        for item in items
        if (_text(item, "title"), _text(item, "description")) == (EMPTY_TITLE, EMPTY_DESCRIPTION)
    ]
    if empty:
        if len(items) != 1:
            raise ShapeError("the WVEIS feed says nothing is posted and also posts items")
        return listing(VARIANT, [])
    rows: list[ParsedRow] = []
    skipped = 0
    for item in items:
        found = _posting(item)
        if found is None:
            skipped += 1
        else:
            rows.append(found)
    return listing(VARIANT, rows, skipped=skipped)


def slice_body(body: bytes) -> bytes:
    """The feed is kept whole (decoded); a page is cut to its content block."""
    found = parse(body)
    if found.variant != PAGE:
        return decode(body)
    tree = HTMLParser(html_text(body))
    content = next((node for sel in _CONTENT if (node := tree.css_first(sel))), None)
    return document((content.html or "") if content is not None else "")

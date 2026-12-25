"""A station's closings articles: the closings a newsroom posts as dated articles.

KIFI Local News 8 (Idaho Falls; News-Press & Gazette) keeps no closings page
(``/weather/closings/`` answers 404). On a morning schools close for weather, its newsroom
posts an article titled for the day and types the list into it, updating it as districts
call: "School closures and delays for Wednesday, March 6" (2024-03-06, 19 entries from
Bonneville School District 93 to "Teton County School District 1 - 2 hour late start"),
"UPDATE: School Closures and Delays for Tuesday, Jan 16th" (2024), "School closures for
Feb. 28, 2023", "School Closures - Tuesday February 25, 2025". A single school's or
district's closing gets a story of its own: "Taylorview Middle School closed Thursday due to
down heat pumps" (2025-12-18), "Classes Canceled: Rising illnesses and absences force
multi-day closure for Ririe School District" (2026-01-28), "Teton County Schools Closed
Tomorrow due to Jackson Boil Order" (2026-09-25), "School canceled for Chief Tahgee
Elementary Academy" (2026-10-07). The site is WordPress; its REST list of posts
(``/wp-json/wp/v2/posts``, robots.txt: no rule matches) answers a search for the word
"school", the wire's and the networks' categories left out and the newest first, with
each post's title, text and the times WordPress stamped it with (``date_gmt``,
``modified_gmt``). The live poller reads that answer.

Variant this adapter reads:

``wp-closings-articles``
    A JSON array of WordPress REST posts. A post is a closings article when it is the
    station's own (:func:`own_article`: its link is not a wire or network story's path, and
    its dateline credits no other outlet: "LONDON (AP) -" and "(CNN) -" are the wire's,
    "BOISE, Idaho (KIVI) -" another station's, "IDAHO FALLS, Idaho (KIFI) -" or no credit
    at all the station's own) and its title says it announces closings
    (:func:`closings_article`). A *list article* (a title such as "School closures ...",
    "School Closures and Delays for ...", "Schools announcing closures ...", "Updated list
    of Monday school cancelations") is read as a typed list
    (:func:`snowlight.sources.stations.typed.read_typed`: list items, or lines and entries
    of paragraphs); a *story* of one closing ("... Middle School closed Thursday ...",
    "Classes Canceled: ...", "... cancels school ...") is one row, its title, with its text
    as the status (and so is a list article in which the typed reader finds no entry).
    Since December 2026 the newsroom also names schools with no status beside them, under a
    sentence that says it for all of them ("The following schools have announced closures
    Wednesday:"): see "Names under a sentence" below.
    Titles about closings that are not one ("School board votes to close Washington
    Elementary", "... rally ahead of possible school closure", "School bus delays expected
    as ... intersection closes") are not closings articles. Every row carries the
    article's ``post_id``, ``link`` and ``title`` and is stamped with the time the article
    last changed (``modified_gmt``), or, for an article changed more than
    :data:`EDIT_LAG` after it was published, with its publication: a later edit of an old
    article is not that day's news. An answer with no closings article is an empty list;
    ``[]`` too.

**Names under a sentence.** A name typed with no status says nothing by itself, so it is
closed only by the sentence that leads straight into its list, and only when that sentence is
one of the known few (:data:`_LEAD`, held to it word for word): it announces closures, nothing
else beside them (a delay, a late start, a day at home, "or delayed", "some schools"), and one
day. The row then says "Closed" and carries that day in full (``day_label``, "Tuesday, December
15, 2026"), which the status reader reads with it, so it speaks for that date whenever it is
read. The date is the one the article names, never the one it was posted on: the weekday (and
the month and day, when given) must be that of the day the article was published or last
changed, or of the next school day, and every day the title names, and every full date the text
gives that weekday, must be the same. A day named only as the time of writing counts when it is
that day's morning ("As of Tuesday morning") and the title names the day too.

In the list, only an item that is a bare name is a row: not one with a link, a line break or a
list in it, with a word of another status, an hour, a day or a part of a school, nor a name
another paragraph or list of the article puts beside such a word (a district moved to a late
start below the list). An article titled in this form ("Multiple Schools Close Tuesday Due to
Icy Roads", "More school closures announced across Eastern Idaho": :data:`_ANNOUNCED_TITLE`)
gives these rows or none; under one of the older titles they stand in for what was typed on
the same lines, and every other row stays as it was typed. The prose around the list is never
read.

One more title, "Emergency school closures at District <number>", opens with one sentence that
says it all ("all <district> schools will be closed tomorrow, Thursday Jan. 7."): held to that
sentence (:data:`_WHOLE_DISTRICT`), it is one row, the district's, for the date it gives.

The rows are dated (``Listing.dated_rows``): the live reader keeps an article's rows only
while it was stamped within ``fetch.TYPED_CURRENT`` of the read. The newest closings
article's publication is the list's own time (``list_updated_at``), judged by the
closure-season rule like any list's (``fetch``, step 4): a newsroom whose newest closings
article predates the last winter, when weather that closes schools came to its market
since, reads ``stale``. KIFI wrote list articles for the storms of each winter from
2022-23 to 2024-25 (the last on 2025-02-25); in 2025-26 it wrote stories of single
closings (December 2025 to October 2026) but no weather list: the market's one closure
event of that winter, 2025-12-05, was a Winter Storm Warning for the mountain zones
(KIFI's forecast that day: "mountain winter storm warnings posted"), and no district's
page on record closed for it; North Gem School District 149 (Caribou County) closed for
weather on 2026-02-18 under a warning for its own zone, and KIFI wrote nothing of it
(its stories that week: highway closures and snowdrifts in Rexburg). A TV station's list:
any row of a closings article is a closing. Older articles are the list's dated history
(:mod:`snowlight.sources.stations.history`). Anything else raises
:class:`~snowlight.sources.stations.model.ShapeError`.
"""

import html
import json
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from selectolax.parser import HTMLParser, Node

from snowlight.sources.stations.gap_markup import clip, collapse, html_text, make_row, node_text
from snowlight.sources.stations.model import (
    JsonScalar,
    Listing,
    ListingState,
    ParsedRow,
    ShapeError,
)
from snowlight.sources.stations.typed import parse_time, read_typed, rest_modified, rest_title

VARIANT = "wp-closings-articles"
EDIT_LAG = timedelta(hours=36)
"""An article changed later than this after it was published is stamped with its publication."""
_LIST_TITLE = re.compile(
    r"^\W*(?:updated?\s*:\s*)?school\s+(?:closures?|closings?|delays?|cancell?ations?)\b"
    r"|\bcauses?\s+school\s+(?:closures?|closings?|delays?)\b"
    r"|^\W*schools?\s+closed\b"
    r"|\bschools?\b(?:\W+[\w'-]+){0,4}?\W+announc\w*\W+closures?\b"
    r"|\blist\s+of\b.{0,40}\bschool\s+(?:closures?|closings?|cancell?ations?)\b",
    re.IGNORECASE,
)
"""Titles of a storm day's list article."""
_ANNOUNCED_TITLE = re.compile(
    r"^\W*(?:updated?\s*:\s*)?(?:multiple|several|many|more)\s+(?:(?:area|local)\s+)?"
    r"(?:schools|(?:school\s+)?districts)\s+(?:are\s+)?(?:close|closed|closing)\b"
    r"|\bschool\s+clos(?:ures?|ings?)\s+announced\b",
    re.IGNORECASE,
)
"""Titles of an article that names the closed schools with no status beside them, as KIFI has
written since December 2026: it is read by the sentence over its list or not at all."""
_DISTRICT_TITLE = re.compile(
    r"\bschool\s+clos(?:ures?|ings?)\s+at\s+(?:[\w'.-]+\s+){0,4}?district\b", re.IGNORECASE
)
"""Titles of a story of one whole district's closing ("... closures at District <number>")."""
_STORY_TITLE = re.compile(
    r"\b(?:schools?|classes|class)\b(?:\W+[\w'-]+){0,5}?\W+(?:closed|cancell?ed)\b"
    r"|\b(?:cancell?ed|cancels|cancel|cancell?ing|closes)\W+(?:[\w'-]+\W+){0,2}?"
    r"(?:schools?|classes|class)\b"
    r"|\bschools?\b(?:\W+[\w'-]+){0,4}?\W+closures?\b",
    re.IGNORECASE,
)
"""Titles of a story of one school's or district's closing."""
_NOT_A_CLOSING = re.compile(
    r"\b(?:possible|votes?|rally|bus|events?|homecoming|is\s+not|isn't|how|why|what|when"
    r"|consider(?:s|ing)?|weigh(?:s|ing)?|plans?|budget|permanent(?:ly)?|for\s+good)\b",
    re.IGNORECASE,
)
"""Words of a title about closings that does not announce one (a vote, a plan, a feature, a
school closed for good)."""
_SYNDICATED = re.compile(r"/(?:cnn[-/]|[a-z-]*cnn-|ap-|stacker-|national-world/)", re.IGNORECASE)
"""Paths of the wire and network stories a station's site carries (CNN's, the AP's,
Stacker's), whose titles can name school closings elsewhere."""
_CREDIT = re.compile(r"^\W*(?:[A-Z][^()\n]{0,80}?)?\(([^()\n]{2,30})\)\s*[-\u2014\u2013]")
"""A story's dateline credit: "LONDON (AP) -", "IDAHO FALLS, Idaho (KIFI) -", "(CNN) -"."""
OWN_CREDITS: dict[str, frozenset[str]] = {"localnews8.com": frozenset({"KIFI", "LOCAL NEWS 8"})}
"""The credits a station's own stories carry, by its site's host."""
ZONES: dict[str, ZoneInfo] = {"localnews8.com": ZoneInfo("America/Boise")}
"""The clock a station's articles name days by, by its site's host."""
_MONTHS = (
    "january", "february", "march", "april", "may", "june", "july", "august", "september",
    "october", "november", "december",
)  # fmt: skip
_WEEKDAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
_WEEKDAY = "|".join(_WEEKDAYS)
_MONTH_DAY = (
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?"
    r"|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+[0-9]{1,2}(?:st|nd|rd|th)?"
    r"(?:,?\s+[0-9]{4})?"
)
_NAMED = re.compile(
    rf"\b(?:(?P<weekday>{_WEEKDAY})(?:,?\s+(?P<date>{_MONTH_DAY}))?|(?P<alone>{_MONTH_DAY}))\b",
    re.IGNORECASE,
)
"""A day as an article names it: "Tuesday", "Tuesday, December 15", "Wednesday Dec. 16"."""
_PLACE = (
    r"(?:the )?(?:(?:eastern|southeast(?:ern)?|southern|northern|western|central|upper|idaho"
    r"|wyoming|snake|river|valley|region|area|state|falls|pocatello)\s?)+"
)
_CAUSE = (
    r"(?:(?:the|icy|snowy|slick|hazardous|dangerous|poor|bad|winter|wintry|heavy|extreme|severe"
    r"|roads?|travel|driving|weather|snow|ice|winds?|cold|temperatures|conditions?|storm|and)\s?)+"
)
_LEAD = re.compile(
    r"(?:as of (?:early |late )?@(?: morning| afternoon| evening| night)?,? )?"
    r"(?:the following|these|several|multiple|many|more|other|additional)"
    r"(?: (?:other|more|additional|area|local|public|private|charter))*"
    r" (?:schools?(?: districts?)?|districts?)(?: and (?:schools?(?: districts?)?|districts?))?"
    rf"(?: (?:in|across|around|throughout) {_PLACE}\b)?"
    r"(?: (?:has|have|is|are|will be|also|now))+"
    r" (?:announced (?:school )?clos(?:ures?|ings?)|closed|closing(?: all schools)?)"
    r"(?: (?:for |on )?@)?"
    rf"(?:,? (?:due to|because of) {_CAUSE}\b)?"
    r"(?: (?:for |on )?@)?"
    r"(?:,? including)?:"
)
"""The sentence over a list that says every name in it is closed, each day in it written "@".
Held whole: a word it does not know, whatever it means, and the list says nothing."""
_THIS_MORNING = re.compile(r"as of (?:early )?@ morning\b")
"""The day a sentence was written on, before that day's schools open."""
_OTHER_STATUS = re.compile(
    r"\b(?:delay\w*|late|later|start\w*|early|releas\w*|dismiss\w*|remote\w*|virtual\w*|online"
    r"|e-?learning|distance|open\w*|reopen\w*|resum\w*|normal|lift\w*|not|no\s+longer|hours?"
    r"|minutes?)\b",
    re.IGNORECASE,
)
"""Words that say something else of a school than that it is closed."""
_NOT_A_NAME = re.compile(
    rf"\b(?:{_WEEKDAY}|today|tonight|tomorrow|clos\w*|cancel\w*|only|except\w*|until|through"
    r"|some|most|half|partial\w*|a\.?m|p\.?m|grades?|kindergarten|pre-?k|preschool|bus|buses"
    r"|activit\w*|practices?|games?|sports?|athletic\w*|programs?|events?|campus(?:es)?"
    r"|buildings?|offices?)\b|[0-9]:[0-9]{2}|[0-9]/[0-9]",
    re.IGNORECASE,
)
"""Beside :data:`_OTHER_STATUS`, what a bare name of a school or district does not hold."""
_CLOSED_AFTER = re.compile(" ?(?:[-\u2013\u2014:,] ?)?\\(?closed\\)?$", re.IGNORECASE)
"""The word typed after a name that says no more than the sentence over the list."""
_LONGEST_NAME = 120
_LISTS = frozenset({"ul", "ol"})
_WHOLE_DISTRICT = re.compile(
    r"(?:(?:Following|After|Due to|Because of) [^,.;:]{1,80}, )?"
    r"[Aa]ll (?P<name>(?:[A-Z][\w'-]* ){1,4}School District(?: (?:No\. ?)?#?[0-9]{1,3})?) schools"
    r" (?:will be|are) closed(?: today| tomorrow)?,? @\."
)
"""An opening sentence that closes every school of one named district on the date it gives."""


@dataclass(frozen=True, slots=True)
class _Named:
    """One day an article names: a weekday, a month and day (with its year or not), or both."""

    weekday: int | None
    month: int | None = None
    day: int | None = None
    year: int | None = None

    def fits(self, when: date) -> bool:
        return (
            self.weekday in {None, when.weekday()}
            and self.month in {None, when.month}
            and self.day in {None, when.day}
            and self.year in {None, when.year}
        )


def _named(text: str) -> list[_Named]:
    """Every day ``text`` names."""
    found: list[_Named] = []
    for match in _NAMED.finditer(text):
        weekday = match["weekday"]
        number = None if weekday is None else _WEEKDAYS.index(weekday.lower())
        written = match["date"] or match["alone"]
        if written is None:
            found.append(_Named(number))
            continue
        month = next(n for n, name in enumerate(_MONTHS, 1) if name[:3] == written[:3].lower())
        day, *year = (int(part) for part in re.findall(r"[0-9]+", written))
        found.append(_Named(number, month, day, year[0] if year else None))
    return found


def _near(post: dict[str, Any]) -> frozenset[date]:
    """The days a post's closings can be for: the local day it was published or last changed
    on, and the next school day after each. None when its site's clock is not known."""
    link = post.get("link")
    host = (urlsplit(link).hostname or "") if isinstance(link, str) else ""
    zone = ZONES.get(host.lower().removeprefix("www."))
    if zone is None:
        return frozenset()
    days: set[date] = set()
    for moment in (published(post), _stamp(post)):
        if moment is not None:
            day = moment.astimezone(zone).date()
            after = day + timedelta(days=1)
            while after.weekday() >= _WEEKDAYS.index("saturday"):
                after += timedelta(days=1)
            days |= {day, after}
    return frozenset(days)


def _the_day(post: dict[str, Any], names: Sequence[_Named], text: str) -> date | None:
    """The one near day that every name in ``names`` and in the title fits, and every full date
    ``text`` gives its weekday; None when there is not exactly one."""
    wanted = [*names, *_named(html.unescape(rest_title(post)))]
    days = [day for day in _near(post) if wanted and all(name.fits(day) for name in wanted)]
    if len(days) != 1:
        return None
    (day,) = days
    said = [name for name in _named(text) if name.day is not None and name.weekday is not None]
    return day if all(name.fits(day) for name in said if name.weekday == day.weekday()) else None


def _closed_row(name: str, day: date, stamp: str, extra: dict[str, JsonScalar]) -> ParsedRow:
    """A row the article's own sentence closes for ``day``."""
    label = f"{_WEEKDAYS[day.weekday()]}, {_MONTHS[day.month - 1]}".title()
    kept = {key: clip(value) if isinstance(value, str) else value for key, value in extra.items()}
    kept |= {"day_label": f"{label} {day.day}, {day.year}", "updated_scope": "page"}
    return ParsedRow(name=name, status="Closed", updated_text=stamp, extra=kept)


def _without_credit(text: str) -> str:
    credit = _CREDIT.match(text)
    return text if credit is None else text[credit.end() :].strip()


def _parts(block: Node) -> list[Node]:
    """What an article's text is made of, in order: its elements and loose text, none empty."""
    return [part for part in block.iter(include_text=True) if collapse(part.text(deep=True))]


def _elsewhere(name: str, others: Iterable[str]) -> bool:
    """Whether another part of the article says something else beside ``name``."""
    held = name.casefold()
    return any(held in other.casefold() and _OTHER_STATUS.search(other) for other in others)


def _bare_name(item: Node) -> str | None:
    """A list item's text when it is a school's or district's name and no more."""
    if item.tag != "li" or item.css_first("a, br, ul, ol, table, blockquote") is not None:
        return None
    name = _CLOSED_AFTER.sub("", node_text(item)).strip()
    if not name or len(name) > _LONGEST_NAME:
        return None
    return None if _OTHER_STATUS.search(name) or _NOT_A_NAME.search(name) else name


def _announced_day(post: dict[str, Any], lead: Node, text: str) -> date | None:
    """The day the sentence ``lead`` says every name in the list after it is closed."""
    if lead.tag != "p":
        return None
    said = _without_credit(node_text(lead))
    form = _NAMED.sub("@", said).casefold()
    names = _named(said)
    if not names or _LEAD.fullmatch(form) is None:
        return None
    if form.startswith("as of ") and form.count("@") == 1:
        titled = _named(html.unescape(rest_title(post)))
        if not titled or _THIS_MORNING.match(form) is None:
            return None  # only the day it was written, which nothing says it is for
    return _the_day(post, names, text)


def _announced(
    block: Node, post: dict[str, Any], stamp: str, extra: dict[str, JsonScalar]
) -> list[ParsedRow]:
    """The names in lists a sentence closes (see the module docstring), each once."""
    parts = _parts(block)
    texts = [node_text(part) if part.tag != "-text" else collapse(part.text()) for part in parts]
    # A list says of its names what stands over it says.
    said = [
        f"{texts[number - 1]} {text}" if number and parts[number].tag in _LISTS else text
        for number, text in enumerate(texts)
    ]
    rows: dict[tuple[str, date], ParsedRow] = {}
    for number, part in enumerate(parts):
        if part.tag not in _LISTS or number == 0:
            continue
        day = _announced_day(post, parts[number - 1], " | ".join(texts))
        if day is None:
            continue
        others = [text for place, text in enumerate(said) if place != number]
        for item in part.iter():
            name = _bare_name(item)
            if name is None or _elsewhere(name, others):
                continue
            line: dict[str, JsonScalar] = {"line": node_text(item), "lead": texts[number - 1]}
            row = _closed_row(name, day, stamp, {**line, **extra})
            rows.setdefault((name.casefold(), day), row)
    return list(rows.values())


def _whole_district(
    block: Node, post: dict[str, Any], stamp: str, extra: dict[str, JsonScalar]
) -> ParsedRow | None:
    """The one district a story's opening sentence closes, when it is :data:`_WHOLE_DISTRICT`."""
    parts = _parts(block)
    if not parts or parts[0].tag != "p":
        return None
    opening, *others = (node_text(part) for part in parts)
    said = _without_credit(opening)
    found = _WHOLE_DISTRICT.fullmatch(_NAMED.sub("@", said))
    names = _named(said)
    if found is None or any(name.weekday is None or name.day is None for name in names):
        return None
    day = _the_day(post, names, " | ".join([opening, *others]))
    if day is None or _elsewhere(found["name"], others):
        return None
    return _closed_row(found["name"], day, stamp, {"line": opening, **extra})


def own_article(post: dict[str, Any]) -> bool:
    """Whether a REST post is the station's own story: not a wire or network one.

    Its link must not be a syndicated story's path, and its dateline must credit no
    outlet but the station (a story without a credit is the station's own).
    """
    link = post.get("link")
    if not isinstance(link, str) or _SYNDICATED.search(link):
        return False
    content = post.get("content")
    rendered = content.get("rendered") if isinstance(content, dict) else None
    if not isinstance(rendered, str):
        return False
    opening = collapse(html.unescape(re.sub(r"<[^>]+>", " ", rendered[:2000])))
    credit = _CREDIT.match(opening)
    if credit is None:
        return True
    host = (urlsplit(link).hostname or "").lower().removeprefix("www.")
    return collapse(credit.group(1)).upper() in OWN_CREDITS.get(host, frozenset())


def list_article(post: dict[str, Any]) -> bool:
    """Whether a REST post's title is a storm day's list article's."""
    title = html.unescape(rest_title(post))
    if _NOT_A_CLOSING.search(title) is not None:
        return False
    return _LIST_TITLE.search(title) is not None or _ANNOUNCED_TITLE.search(title) is not None


def closings_article(post: dict[str, Any]) -> bool:
    """Whether a REST post is one of the station's own closings articles (list or story)."""
    if not own_article(post):
        return False
    title = html.unescape(rest_title(post))
    if _NOT_A_CLOSING.search(title) is not None:
        return False
    return list_article(post) or _STORY_TITLE.search(title) is not None


def published(post: dict[str, Any]) -> datetime | None:
    """A REST post's ``date_gmt`` (UTC), when it has one."""
    value = post.get("date_gmt")
    return parse_time(value) if isinstance(value, str) else None


def _stamp(post: dict[str, Any]) -> datetime:
    modified = rest_modified(post)
    if modified is None:
        raise ShapeError("a closings article without its modified_gmt time")
    first = published(post)
    if first is not None and modified - first > EDIT_LAG:
        return first
    return modified


def _rows(post: dict[str, Any]) -> list[ParsedRow]:
    moment = _stamp(post)
    stamp = moment.strftime("%Y-%m-%dT%H:%M:%SZ")
    content = post.get("content")
    rendered = content.get("rendered") if isinstance(content, dict) else None
    if not isinstance(rendered, str):
        raise ShapeError("a closings article without its rendered text")
    title = html.unescape(rest_title(post))
    extra: dict[str, JsonScalar] = {
        "post_id": post.get("id") if isinstance(post.get("id"), int) else None,
        "link": post["link"] if isinstance(post.get("link"), str) else None,
        "title": title,
    }
    block = HTMLParser(f"<div>{rendered}</div>").css_first("div")
    if block is None:
        raise ShapeError("a closings article whose text is not HTML")
    text = collapse(block.text(deep=True, separator=" "))
    if not list_article(post):
        told = _whole_district(block, post, stamp, extra) if _DISTRICT_TITLE.search(title) else None
        found = told if told is not None else make_row(title, text, stamp, extra)
        return [found] if found is not None else []
    closed = _announced(block, post, stamp, extra)
    if _LIST_TITLE.search(title) is None:
        return closed
    try:
        listing = read_typed(block, VARIANT, moment)
    except ShapeError:
        found = make_row(title, text, stamp, extra)
        return [found] if found is not None else []
    told_by_line = {row.extra["line"]: row for row in closed}
    return [
        told_by_line.get(row.extra["line"])
        or row.model_copy(update={"updated_text": stamp, "extra": {**row.extra, **extra}})
        for row in listing.rows
    ]


def parse(body: bytes) -> Listing:
    """Read a station's REST answer of closings articles (see the module docstring)."""
    try:
        data = json.loads(html_text(body))
    except ValueError as error:
        raise ShapeError(f"a REST answer that is not JSON: {error}") from error
    if not isinstance(data, list) or not all(isinstance(post, dict) for post in data):
        raise ShapeError("not a WordPress REST list of posts")
    if any("title" not in post or "link" not in post for post in data):
        raise ShapeError("a WordPress REST post without its title or link")
    rows: list[ParsedRow] = []
    times: list[datetime] = []
    for post in data:
        if closings_article(post):
            rows.extend(_rows(post))
            first = published(post)
            if first is not None:
                times.append(first)
    return Listing(
        variant=VARIANT,
        state=ListingState.POPULATED if rows else ListingState.EMPTY,
        rows=tuple(rows),
        dated_rows=True,
        list_updated_at=max(times) if times else None,
    )


def slice_body(body: bytes) -> bytes:
    """Keep only the station's closings articles, and only the fields the adapter reads
    (the ``wp-closings-articles-v2`` slice of :mod:`snowlight.sources.stations.history`)."""
    data = json.loads(html_text(body))
    kept = [
        {key: post[key] for key in ("id", "date_gmt", "modified_gmt", "link", "title", "content")}
        for post in data
        if isinstance(post, dict) and closings_article(post)
    ]
    return json.dumps(kept, ensure_ascii=False, separators=(",", ":")).encode()

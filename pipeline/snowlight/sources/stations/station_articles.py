"""Stations that type a storm's school closings into a news article: KRGV, KRIS and KMVT.

KRGV (Rio Grande Valley), KRIS (Corpus Christi) and KMVT (Twin Falls) keep no closings page. On
the days schools change their hours the newsroom writes one article, changes it in place as
districts call, and writes a new one, at a new address, for the next storm. So the poller reads
the station's own index of its newest articles and, only when one of them is titled as a
closings article, that article.

**The index** is KRGV's news page (``article.image-grid-item``, about three days of articles) or
the news sitemap of KRIS and KMVT (XML, about two days). With no closings article in it the list
is empty: the station says nothing, never that a school is open. With one, the newest is followed
(a deferred listing). An index in any other form, or with no article at all, is an error.

**A closings article** has a title as :func:`closings_title` knows it: "LIST: ..." of schools with
closures, delays, cancellations or changes; "School districts announce delays ..."; "Latest
cancellations and closures"; "... snowstorm prompts Friday school closures". A list is taken before
a story, and the newest of each first. A vote, a plan, a budget, one district's own news or a
school closed for good is none.

**Its text** is prose. A district's name stands alone as a heading, or before a dash or a colon,
and sentences under it say what it does (names and days here are made up)::

    SYNTHETIC Alder ISD
    SYNTHETIC Alder ISD announced classes for Tuesday, Jan. 12, 2027 are canceled.
    A two-hour delay will be in effect on Wednesday, Jan. 13.
    Buses will run two hours late.

    SYNTHETIC BIRCH ISD - SUNDAY 2 PM UPDATE - All campuses will be closed on Monday, January 11.

or, in a story, one sentence names the schools: "So far, SYNTHETIC Cedar School District and the
SYNTHETIC Dogwood Charter School are closed on Friday."

A sentence gives a row only when **every word of it is known** (:data:`_WORDS`, after the
district's own name, the days and the hours are taken out), when it is about classes, schools,
campuses or the district, when it says closed or delayed and not both, and when it names its day.
So a sentence about buses, staff, a game, one campus, an "if" or a "may", remote lessons or a word
nobody foresaw says nothing. A district that other words put on the same day (open, as normal,
remote, no longer) gets no row for that day, nor one that is both closed and delayed on it. This
loses some closings, and is meant to: a newsroom's prose is only believed where it is plain.

**The day** is a date in the sentence, whose weekday, if given, must be right, within
:data:`_BEFORE` and :data:`_AFTER` days of the article's publication. A weekday alone counts under
a heading that is that weekday's date, or in an article published that day or the day before and
last changed the same day. "Tomorrow" alone never counts. Every row says its day
(``closure_date``) and lights that one alone (:data:`snowlight.live.provenance.BOARD_ROW_DATES`),
so an article left up for a week closes nothing it does not name.

A closings article from which nothing can be read raises
:class:`~snowlight.sources.stations.model.ShapeError` (it names none of its words), except one
about summer school or from a wire service, which is empty: no school day here is lost.
"""

import html
import json
import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Final
from urllib.parse import urlsplit
from xml.etree import ElementTree
from zoneinfo import ZoneInfo

from selectolax.parser import HTMLParser, Node

from snowlight.sources.stations.gap_markup import clip, collapse, deferred, html_text, node_text
from snowlight.sources.stations.model import JsonScalar, Listing, ParsedRow, ShapeError
from snowlight.sources.stations.regional import for_day, listing, row

VARIANT: Final = "station-articles"
_KRGV_CLOCK: Final = ZoneInfo("America/Chicago")
_BEFORE, _AFTER = 3, 14
_LONGEST_RANGE: Final = 7
_LONGEST_NAME: Final = 90

# --- titles ---------------------------------------------------------------------------------------

_CHANGE: Final = (
    r"(?:clos(?:ed|es?|ing|ings|ures?)|delay(?:s|ed|ing)?|cancell?(?:s|ed|ing|ations?)?)"
)
_WEATHER: Final = (
    r"(?:weather|snow\w*|ice|icy|cold|storms?|freez\w*|winter|wind\w*|flood\w*|hurricane)"
)
_LISTS: Final = re.compile(
    rf"^list\s*:(?=.*\bschools?\b).*\b(?:{_CHANGE}|changes?)\b"
    rf"|\bschools? districts\b.*\b{_CHANGE}\b"
    r"|\b(?:latest|list|full list)\b.*\b(?:cancellations|closures|closings|delays)"
    r"(?:,| and| &)+ (?:cancellations|closures|closings|delays|delayed openings)\b"
    rf"|^school {_CHANGE}\s*:"
    r"|^(?:monday|tuesday|wednesday|thursday|friday) school updates\b",
    re.IGNORECASE,
)
"""Titles of an article that lists several districts."""
_STORIES: Final = re.compile(
    rf"\bschools? (?:are )?{_CHANGE}\b.*\b{_WEATHER}\b|\b{_WEATHER}\b.*\bschool {_CHANGE}\b",
    re.IGNORECASE,
)
"""Titles of a story of schools closed for weather, read when no list is there."""
_NOT_A_LIST: Final = re.compile(
    r"\b(?:C?ISD|possible|potential|votes?|voted|board|budget|proposed|plans?|permanent(?:ly)?|consider\w*"
    r"|parents?|protest\w*|how|why|what|when|bus|buses|roads?|highways?|flights?|airports?|enrollment"
    r"|decid\w*|decisions?|consolidat\w*|no school closures?|summer|spring break|holidays?)\b",
    re.IGNORECASE,
)


def closings_title(title: str) -> int:
    """How surely an article of this title says which schools are closed or delayed for a day:
    2 for a list of districts, 1 for a story of closings, 0 for anything else."""
    said = collapse(html.unescape(title))
    if _NOT_A_LIST.search(said) is not None:
        return 0
    return 2 if _LISTS.search(said) else 1 if _STORIES.search(said) else 0


# --- the index ------------------------------------------------------------------------------------

_SITEMAP: Final = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
_NEWS: Final = "{http://www.google.com/schemas/sitemap-news/0.9}"


def _sitemap(text: str) -> Listing:
    """A news sitemap: empty, or deferred to its newest closings article."""
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        raise ShapeError("a news sitemap with a document type of its own")
    try:
        root = ElementTree.fromstring(text.strip())  # noqa: S314 - no entity can be declared
    except ElementTree.ParseError as error:
        raise ShapeError("a news sitemap that is not XML") from error
    if root.tag != f"{_SITEMAP}urlset":
        raise ShapeError("not a news sitemap")
    found: list[tuple[int, datetime, str]] = []
    articles = 0
    for entry in root.iter(f"{_SITEMAP}url"):
        address = collapse(entry.findtext(f"{_SITEMAP}loc") or "")
        news = entry.find(f"{_NEWS}news")
        if news is None:
            continue
        title = news.findtext(f"{_NEWS}title")
        stamp = _instant(collapse(news.findtext(f"{_NEWS}publication_date") or ""))
        if not address or title is None or stamp is None:
            raise ShapeError("a news sitemap's article without its address, title or time")
        articles += 1
        if sure := closings_title(title):
            found.append((sure, stamp, address))
    if not articles:
        raise ShapeError("a news sitemap with no article in it")
    return deferred(VARIANT, (max(found)[2],)) if found else listing(VARIANT, [])


def _news_page(items: list[Node]) -> Listing:
    """KRGV's news page, newest first: empty, or deferred to its newest closings article."""
    titled = 0
    found: dict[int, str] = {}
    for item in items:
        link = item.css_first("a[title][href]")
        title, address = (
            ("", "")
            if link is None
            else (link.attributes.get("title"), link.attributes.get("href"))
        )
        if not title or not address:
            continue
        titled += 1
        found.setdefault(closings_title(title), address)
    if not titled:
        raise ShapeError("a news page whose articles have no titles")
    best = found.get(2) or found.get(1)
    return deferred(VARIANT, (best,)) if best else listing(VARIANT, [])


# --- days -----------------------------------------------------------------------------------------

_WEEKDAYS: Final = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
_MONTHS: Final = (
    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
)  # fmt: skip
_WEEKDAY: Final = (
    r"(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday"
    r"|(?:mon|tues?|wed|thurs?|fri|sat|sun)\b\.?)"
)
_MONTH: Final = (
    r"(?:january|february|march|april|may|june|july|august|september|october|november|december"
    r"|(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b\.?)"
)
_DATE: Final = re.compile(
    rf"(?:\b(?:tomorrow|today),? )?(?:\b(?P<weekday>{_WEEKDAY})[,.]? )?\b(?P<month>{_MONTH}) "
    r"(?P<day>\d{1,2})(?:st|nd|rd|th)?\b(?:,? (?P<year>20\d{2})\b)?",
    re.IGNORECASE,
)
_ALONE: Final = re.compile(rf"\b{_WEEKDAY}(?![\w-])", re.IGNORECASE)
_HOUR: Final = re.compile(r"\b\d{1,2}(?::\d{2})? ?(?:a\.? ?m\b\.?|p\.? ?m\b\.?)", re.IGNORECASE)


@dataclass(frozen=True, slots=True)
class _Clock:
    """When an article was published and last changed, by the station's clock."""

    published: datetime
    changed: datetime | None

    def fits(self, day: date) -> bool:
        away = (day - self.published.date()).days
        return -_BEFORE <= away <= _AFTER

    def dated(self, said: re.Match[str]) -> date | None:
        """The one date a sentence's words name, or None when they name none that fits."""
        month = _MONTHS.index(said["month"][:3].lower()) + 1
        first = self.published.year
        years = [int(said["year"])] if said["year"] else [first - 1, first, first + 1]
        found: list[date] = []
        for year in years:
            try:
                day = date(year, month, int(said["day"]))
            except ValueError:
                continue
            if self.fits(day):
                found.append(day)
        if len(found) != 1:
            return None
        weekday = said["weekday"]
        if weekday and _WEEKDAYS.index(weekday[:3].lower()) != found[0].weekday():
            return None
        return found[0]

    def alone(self, weekday: str, section: date | None) -> date | None:
        """The date a weekday named alone stands for, when that is certain."""
        number = _WEEKDAYS.index(weekday[:3].lower())
        if section is not None:
            return section if section.weekday() == number else None
        first = self.published.date()
        if self.changed is None or self.changed.date() != first:
            return None
        return next(
            (day for day in (first, first + timedelta(days=1)) if day.weekday() == number), None
        )


# --- sentences ------------------------------------------------------------------------------------

_CAUSE: Final = (
    "weather inclement winter wintry severe hazardous dangerous potentially potential road roads"
    " conditions condition cold extreme freezing temperatures temperature arctic blast front snow"
    " snowy ice icy sleet storm wind winds forecast forecasted expected predicted predictions"
    " current based due because caution abundance out anticipation concerns safety safe ensure"
    " keep power outages outage continuous continued flooding flood rain heavy tonight overnight"
    " area region valley district community travel driving impact impacts"
)
_CLOSED_WORDS: Final = (
    "close closed closing closes closure closures cancel cancels canceled cancelled canceling"
    " cancelling cancellation suspend suspended suspending suspends"
)
_DELAY_WORDS: Final = "delay delays delayed delaying late later"
_TAUGHT: Final = frozenset(
    ["class", "classes", "school", "schools", "campus", "campuses", "students"]
)
_ABOUT: Final = (_TAUGHT | {"district", "operations", "#"}) - {"students"}
_LATER_WORDS: Final = (
    "resume resumes resuming reopen reopens return returns start starts starting begin begins"
    " beginning until open opens opening arrive arrival usual normal regular than"
)
_LATER_ONLY: Final = frozenset(_LATER_WORDS.split())
"""Words a sentence that closes may not hold: what they say of the day is not a closing."""
_NOT_CLOSED: Final = _LATER_ONLY | {"run", "runs", "operate", "operates", "operating", "half"}
_WORDS: Final = frozenset(
    f"{_CAUSE} {_CLOSED_WORDS} {_DELAY_WORDS} the a an all any of for on and or in at to from"
    " with by its their our this that it they we there will be been being is are was were has have"
    " had announced announce announces announcing says said say decided decision made make report"
    " reports reported according officials official superintendent administration administrative"
    " class classes school schools campus campuses district districts districtwide operation"
    " operations facility facilities office offices building buildings student students staff"
    " faculty teachers employees independent consolidated public charter time times day days week"
    " schedule schedules scheduled effect implement implemented implementing remain remains"
    " remaining hour hours one two three four five half both also as run runs operate operates"
    " operating entire so far following".split()
) | frozenset(_LATER_ONLY)
_PEOPLE: Final = frozenset(["staff", "faculty", "teachers", "employees"])
_OTHERWISE: Final = re.compile(
    r"\b(?:no longer|not|normal\w*|as usual|open|opens|reopen\w*|resum\w*|remote\w*|virtual\w*"
    r"|online|asynchronous|regular (?:schedule|hours|operations|time|times)|(?:as|on) schedule[d]?"
    r"|rescind\w*|revers\w*)\b"
)
_CANCELS: Final = r"(?:clos|cancel|suspen|delay|be |have )"
_UNSURE: Final = re.compile(
    # A word still to come, or no more than likely.
    r"\bwill (?:announce|report|make|say)\b"
    r"|(?<!made the )(?<!made a )\bdecision\b|\bdecision (?!to\b)"
    rf"|\b(?:expected|predicted|forecasted) to {_CANCELS}|\bpotential(?:ly)? {_CANCELS}"
    # Some of a district's schools.
    r"|\b(?:one|two|three|four|five|\d+|following) (?:public |charter )?"
    r"(?:campus(?:es)?|schools?|class(?:es)?)\b"
)
"""Words that are each known, and together say of a district no closing that is sure or whole."""
_NOT_CLASSES: Final = re.compile(
    r"(?:\b(?:schools?|campus|district)|#)(?: ?'s)?(?: district)?"
    r" (?:offices?|facilit\w+|buildings?|administration|staff|faculty|employees)\b"
)
_NO_CLASSES: Final = re.compile(
    r"\b(?:will not (?:have|hold|be having|be holding)|(?:there )?(?:will be|are|is) no"
    r"|(?:will )?have no) (?:any )?(?=(?:classes|school)\b)"
)
_AMOUNT: Final = re.compile(
    r"\b(\d(?:\.5)?|one|two|three|four)(?:-| )?(?:and a half )?(?:-| )?hours?\b"
)
_NUMBERS: Final = {"one": "1", "two": "2", "three": "3", "four": "4"}
_DISTRICT: Final = re.compile(
    r"(?:\b[A-Z][\w'&.-]* ){1,5}"
    r"(?:C?ISD|(?:Consolidated |Independent |Joint |County )*School District)\b"
    r"|\b[A-Z]{1,6}-?C?ISD\b"
)
_CLAUSE: Final = re.compile(r",? (?:and|with) (?=[a-z#])|; ")
_SENTENCE: Final = re.compile(r"(?<=[.!?])\s+(?=[A-Z@%#\"'\u201c])|(?<=[a-z\d][.!?])(?=[A-Z])")


def _amount(said: str) -> str:
    """The delay's own status words: "2 Hour Delay" when one number of hours is given."""
    hours = {_NUMBERS.get(number, number) for number in _AMOUNT.findall(said)}
    if len(hours) != 1 or re.search(r"\bhalf\b", said) or " or " in said:
        return "Delayed"
    return f"{hours.pop()} Hour Delay"


@dataclass(slots=True)
class _Block:
    """What an article says of one school or district."""

    name: str
    days: dict[date, set[str]] = field(default_factory=dict)
    otherwise: set[date] = field(default_factory=set)
    lines: dict[date, str] = field(default_factory=dict)

    def own(self, words: str) -> bool:
        """Whether a district named in a sentence under this heading is this one."""
        mine = self.name.casefold()
        said = words.casefold()
        first, *others = said.split()
        if not others:  # initials
            return first[0] == mine[0]
        return all(word in mine for word in re.findall(r"[\w'-]+", said) if word not in _NAMES)


_NAMES: Final = frozenset(["isd", "cisd", "school", "district", "independent", "consolidated"])


def _replace_name(text: str, block: _Block) -> str | None:
    """``text`` with the block's own name written "#", or None when it names another district."""
    said = re.sub(rf"\b{re.escape(block.name)}(?!\w)", "#", text, flags=re.IGNORECASE)
    for other in _DISTRICT.findall(said):
        # The words before a name can be a sentence's first ("All SYNTHETIC Alder ISD").
        words = other.split()
        own = next((n for n in range(len(words)) if block.own(" ".join(words[n:]))), None)
        if own is None or len(words) - own < min(2, len(words)):
            return None
        said = said.replace(" ".join(words[own:]), "#", 1)
    return said


def _status(said: str, days: int) -> str | None:
    """What a sentence of known words says of its days, or None. ``said`` is in lower case, its
    days written "@" and its hours "~"."""
    plain = _NO_CLASSES.sub("canceled ", said)
    words = re.findall(r"[a-z']+(?:-[a-z']+)*|\d+(?:\.\d+)?(?:-hours?)?|[@~%#]|[^\s\w]", plain)
    kept: set[str] = set()
    for word in words:
        if re.fullmatch(r"[,.:\"()\u2013\u2014!/-]|\d+(?:\.5)?-hours?|\d(?:\.5)?|[@~%]", word):
            continue
        kept |= set(word.split("-"))
    if "hour" in kept or "hours" in kept or re.search(r"\d", plain):
        kept -= {"1.5"}
    if not days or not kept <= _WORDS | {"#", "'s"} or _UNSURE.search(plain):
        return None
    about = set(re.findall(r"[a-z]+|#", _NOT_CLASSES.sub("", plain)))
    if not about & _ABOUT or (about & _PEOPLE and not about & _TAUGHT):
        return None
    closed = kept & frozenset(_CLOSED_WORDS.split())
    delayed = kept & frozenset(_DELAY_WORDS.split())
    if closed and not delayed and not kept & _NOT_CLOSED and "~" not in plain:
        return "Closed"
    if delayed and not closed:
        return _amount(plain)
    return None


def _read_sentence(sentence: str, block: _Block, clock: _Clock, section: date | None) -> None:
    """Add what one sentence says of the block's district, if it is plain."""
    named = _replace_name(sentence, block)
    if named is None:
        return
    days: list[date | None] = []

    def full(said: re.Match[str]) -> str:
        days.append(clock.dated(said))
        return f"@{len(days) - 1} "

    def alone(said: re.Match[str]) -> str:
        days.append(clock.alone(said[0], section))
        return f"@{len(days) - 1} "

    marked = _ALONE.sub(alone, _DATE.sub(full, _HOUR.sub(" ~ ", named)))
    marked = collapse(marked).lower()
    if None not in days and _whole(marked, days, block, sentence):
        return
    clauses = _CLAUSE.split(marked)
    if len(clauses) > 1 and all("@" in clause for clause in clauses):
        for clause in clauses:
            _whole(clause, days, block, sentence)
        return
    if _OTHERWISE.search(marked):
        block.otherwise |= {day for day in days if day is not None}


def _whole(marked: str, days: list[date | None], block: _Block, sentence: str) -> bool:
    """Read one clause whole; whether it says something of its days."""
    numbers = [int(number) for number in re.findall(r"@(\d+)", marked)]
    named = [days[number] for number in numbers]
    said = [day for day in named if day is not None]
    if not said or len(said) != len(named):
        return False
    status = _status(_between(re.sub(r"@\d+", "@", marked)), len(said))
    if status is None:
        if _OTHERWISE.search(marked):
            block.otherwise |= set(said)
        return False
    if re.search(r"@\d+ (?:through|thru|to|until|-|\u2013) @\d+", marked):
        first, *rest = said
        last = rest[0] if len(rest) == 1 else first
        if not 0 < (last - first).days <= _LONGEST_RANGE:
            return False
        said = [first + timedelta(days=n) for n in range((last - first).days + 1)]
    for day in said:
        block.days.setdefault(day, set()).add(status)
        block.lines.setdefault(day, sentence)
    return True


def _between(marked: str) -> str:
    """A range's or a list's joining word, which is no word of the sentence, taken out."""
    return re.sub(r"@ (?:through|thru|to|until|-|\u2013) @", "@ @", marked)


# --- the article ----------------------------------------------------------------------------------

_SCHOOL_WORD: Final = (
    r"(?:C?ISD|Schools?|Districts?|Academy|Academies|Montessori|Charter|Catholic|Christian"
    r"|SCHOOLS?|DISTRICTS?|ACADEMY|CHARTER)"
)
_NAME: Final = re.compile(
    rf"(?=.*\b{_SCHOOL_WORD}\b)"
    r"[A-Z][\w.'&/-]*(?: (?:[A-Z(#][\w.'&/-]*\)?|\d{1,3}|of|and|the|at|for|&|-))*"
)
_BEFORE_DASH: Final = re.compile(
    r"(?P<name>[A-Z][^:\u2013\u2014]{2,70}?) ?(?:: | ?[\u2013\u2014-] )"
    r"(?:[A-Z\d: ,.]*\bUPDATE\b[A-Z\d: ,.]*[:\u2013\u2014-] ?)?(?P<said>.+)"
)
_STORY: Final = re.compile(
    rf"(?:So far, )?(?P<names>.+?) (?:(?:is|are|will be) closed|(?:has|have) canceled classes)"
    rf"(?: today,?| tomorrow,?)?(?: (?:on|for))? (?P<day>(?i:(?:{_WEEKDAY}(?:, )?)?"
    rf"(?:{_MONTH} \d{{1,2}}(?:st|nd|rd|th)?(?:, 20\d{{2}})?)?))\."
)
_TAGS: Final = frozenset(["h1", "h2", "h3", "h4", "h5", "h6", "p", "li"])


def _school_name(text: str) -> str | None:
    name = text.rstrip(" :")
    if len(name) > _LONGEST_NAME or _NAME.fullmatch(name) is None or _DATE.search(name):
        return None
    if re.search(r"\b(?:SCHOOL )?(?:CANCEL|CLOS|DELAY|LIST|UPDATE|STORY|COUNTY\b$)", name.upper()):
        return None
    if re.search(r"\b(?:COLLEGES?|UNIVERSIT\w+|SCHOOLS)$", name.upper()) and "/" in name:
        return None
    return name


def _heads(node: Node, text: str) -> bool:
    """Whether an element is a heading, or a line that ends what stood above it."""
    if node.tag.startswith("h"):
        return True
    bold = collapse(" ".join(node_text(part) for part in node.css("strong, b")))
    return bold == text or (
        node.tag == "p" and len(text) <= _LONGEST_NAME and text[-1] not in ".!?\"'\u201d)"
        and "@" not in _ALONE.sub("@", _DATE.sub("@", text))
    )  # fmt: skip


def _elements(content: Node) -> Iterator[tuple[Node, str]]:
    for node in content.traverse():
        if node.tag not in _TAGS:
            continue
        if node.tag == "li" and node.css_first("p, li li, ul, ol") is not None:
            continue
        text = node_text(node)
        if text:
            yield node, text


def _story_names(said: str) -> list[str] | None:
    """The schools a story's sentence names, or None when one of them is not a school's name."""
    names = [
        re.sub(r"^the ", "", part.strip()) for part in re.split(r", and |, | and ", said) if part
    ]
    return names if all(_school_name(name) for name in names) else None


def _sentences(text: str) -> list[str]:
    # A dot inside "a.m." or "Jan." ends no sentence.
    held = _HOUR.sub(lambda said: said[0].replace(".", "\x00"), text)
    held = re.sub(rf"\b(?:{_MONTH}|{_WEEKDAY})\s", lambda said: said[0].replace(".", "\x00"), held,
                  flags=re.IGNORECASE)  # fmt: skip
    return [part.replace("\x00", ".") for part in _SENTENCE.split(held)]


def _blocks(content: Node, clock: _Clock) -> Iterable[_Block]:
    """Every school or district the article says something of, once each."""
    found: dict[str, _Block] = {}
    block: _Block | None = None
    section: date | None = None

    def of(name: str) -> _Block:
        return found.setdefault(name.casefold(), _Block(name))

    for node, text in _elements(content):
        dated = _DATE.fullmatch(text.rstrip(" :"))
        if dated is not None:
            section, block = clock.dated(dated), None
            continue
        name = _school_name(text)
        if name is not None:
            block = of(name)
            continue
        inline = _BEFORE_DASH.fullmatch(text)
        inline_name = _school_name(inline["name"]) if inline is not None else None
        if inline is not None and inline_name is not None:
            own = of(inline_name)
            for sentence in _sentences(inline["said"]):
                _read_sentence(sentence, own, clock, section)
            block = None
            continue
        if _heads(node, text):
            block = None
            continue
        for sentence in _sentences(text):
            if block is not None:
                _read_sentence(sentence, block, clock, section)
                continue
            story = _STORY.fullmatch(sentence)
            names = _story_names(story["names"]) if story is not None else None
            if story is None or names is None:
                continue
            for one in names:
                _read_sentence(f"{one} is closed on {story['day']}.", of(one), clock, section)
    return found.values()


def _instant(text: str) -> datetime | None:
    """An ISO 8601 time that names its zone, or None."""
    try:
        moment = datetime.fromisoformat(text)
    except ValueError:
        return None
    return moment if moment.tzinfo is not None else None


def _brightspot_clock(tree: HTMLParser) -> _Clock:
    """KRIS's and KMVT's: the article's own structured data."""
    for script in tree.css('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.text())
        except ValueError:
            continue
        if not isinstance(data, dict) or data.get("@type") != "NewsArticle":
            continue
        published = _instant(str(data.get("datePublished")))
        changed = _instant(str(data.get("dateModified")))
        if published is None:
            break
        if changed is not None:
            changed = changed.astimezone(published.tzinfo)
        return _Clock(published, changed)
    raise ShapeError("a station's article that does not say when it was published")


def _krgv_clock(tree: HTMLParser) -> _Clock:
    """KRGV's: the time over its text, in the station's own time."""
    stamp = tree.css_first("div.meta-info-container span.timestamp[data-datetime]")
    said = "" if stamp is None else stamp.attributes.get("data-datetime") or ""
    match = re.fullmatch(r"\{ts '(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})'\}", said)
    if match is None:
        raise ShapeError("a station's article that does not say when it was published")
    return _Clock(datetime.fromisoformat(match[1]).replace(tzinfo=_KRGV_CLOCK), None)


def _article(tree: HTMLParser, content: Node, clock: _Clock) -> Listing:
    heading = tree.css_first("title")
    link = tree.css_first('link[rel="canonical"]')
    address = None if link is None else link.attributes.get("href")
    if not address or not urlsplit(address).scheme:
        raise ShapeError("a station's article without its own address")
    rows: list[ParsedRow] = []
    for block in _blocks(content, clock):
        for day, said in sorted(block.days.items()):
            if len(said) != 1 or day in block.otherwise:
                continue
            (status,) = said
            extra: dict[str, JsonScalar] = {
                "closure_date": day.isoformat(),
                "line": clip(block.lines[day]),
                "link": clip(address),
            }
            made = row(block.name, for_day(day, status), None, extra)
            if made is not None:
                rows.append(made)
    if not rows:
        whole = node_text(content)
        text = f"{node_text(heading)} {whole}"
        wire = re.match(r"[^()]{0,60}\((?:AP|CNN|Reuters)\)", whole) is not None
        if not wire and re.search(r"\bsummer\b", text, re.IGNORECASE) is None:
            raise ShapeError("a closings article in which no closing or delay could be read")
    changed = clock.changed or clock.published
    return listing(VARIANT, rows).model_copy(update={"list_updated_at": changed})


def parse(body: bytes) -> Listing:
    """Read a station's index of new articles, or its closings article (see the module).

    Raises:
        ShapeError: it is neither, or an article that says nothing this code can read.
    """
    text = html_text(body)
    if text.lstrip()[:5] == "<?xml" or "<urlset" in text[:500]:
        return _sitemap(text)
    tree = HTMLParser(text)
    brightspot = tree.css("div.RichTextArticleBody-body")
    if len(brightspot) == 1:
        return _article(tree, brightspot[0], _brightspot_clock(tree))
    krgv = tree.css("article div.article-content")
    if len(krgv) == 1:
        return _article(tree, krgv[0], _krgv_clock(tree))
    items = tree.css("article.image-grid-item")
    if items and not brightspot and not krgv:
        return _news_page(items)
    raise ShapeError("neither a station's index of articles nor one article")


# --- a past article as proof ----------------------------------------------------------------------

_MASKED: Final = """<!DOCTYPE html><html><head><title>SYNTHETIC names: the article is masked</title>
<link rel="canonical" href="{address}">{data}</head><body><article>{over}
<div class="{content}">
{text}
</div></article></body></html>
"""


def mask_body(body: bytes) -> bytes:
    """A real article written again with no district's name and none of its words (the
    ``station-articles-masked-v1`` slice of :mod:`snowlight.sources.stations.history`).

    Kept are its address, its times, and for each row read from it its day and whether it closes or
    delays, under a numbered SYNTHETIC name. So the fixture shows that the list was filled, when,
    and by how many rows, and nothing of who was closed.
    """
    tree = HTMLParser(html_text(body))
    found = parse(body)
    link = tree.css_first('link[rel="canonical"]')
    address = "" if link is None else link.attributes.get("href") or ""
    if not found.rows or not address:
        raise ShapeError("not a closings article with a row in it")
    numbers: dict[str, int] = {}
    text: list[str] = []
    for one in found.rows:
        name = f"SYNTHETIC {numbers.setdefault(one.name, len(numbers) + 1)} School District"
        day, _, status = one.status.partition(": ")
        said = "will be closed" if status == "Closed" else "will have a delayed start"
        text += [f"<p><strong>{name}</strong></p>", f"<p>{name} {said} on {day}.</p>"]
    data = over = ""
    if tree.css_first("div.RichTextArticleBody-body") is not None:
        clock = _brightspot_clock(tree)
        times = {
            "@type": "NewsArticle",
            "datePublished": clock.published.isoformat(),
            "dateModified": (clock.changed or clock.published).isoformat(),
        }
        data = f'<script type="application/ld+json">{json.dumps(times)}</script>'
        content = "RichTextArticleBody-body"
    else:
        clock = _krgv_clock(tree)
        over = (
            '<div class="meta-info-container"><span class="timestamp" data-datetime="{ts '
            f"'{clock.published:%Y-%m-%d %H:%M:%S}'}}\"></span></div>"
        )
        content = "article-content"
    masked = _MASKED.format(
        address=html.escape(address), data=data, over=over, content=content, text="\n".join(text)
    )
    return masked.encode()

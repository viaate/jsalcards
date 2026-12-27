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

A sentence gives a row only when it is, **from its first word to its last, one of the forms written
here** (:data:`_CLOSED`, :data:`_DELAYED`), with the district's own name, the days and the hours
put aside. Known words are not enough: "There are no school closures on Tuesday" and "One of our
campuses will be closed on Tuesday" have only known ones. So a sentence about buses, staff, a game,
one campus, an office, a road, an "if" or a "may", remote lessons or a thing nobody foresaw is no
closing. This loses some, and is meant to: prose is only believed where it is plain.

What the forms do not read may still **stand against** a row (:class:`_Doubt`): a sentence under
the same name saying "no longer", "after all", "open", "remote", an hour classes begin, or anything
else that is no closing once more leaves the district without a row for the day, unless it is of
another day, of buses, staff or games, or a promise of more news. So does a day both closed and
late. A sentence naming another district, a college, a city or one school ends what is
believed under a name, since what follows may be theirs.

A district the article names without a plain word gets a row of its own that says so
(:data:`UNREAD`), has no day and lights nothing. It is there for the article changed while it is
up: a closing taken back, in whatever words, is then the same district in new words, and goes dark
at that very read.

**The day** is a date in the sentence with its weekday, which must be right, or its year, within
:data:`_BEFORE` and :data:`_AFTER` days of the article's publication. A weekday alone counts under
a heading that is that weekday's date, or in an article published that day or the day before and
last changed the same day. "Tomorrow" alone never counts. Every row says its day
(``closure_date``) and lights that one alone (:data:`snowlight.live.provenance.BOARD_ROW_DATES`),
so an article left up for a week closes nothing it does not name.

A closings article in which no district is named raises
:class:`~snowlight.sources.stations.model.ShapeError` (it names none of its words). One about summer
school or from a wire service is empty: no school day here is lost.

KMVT's stories light nothing yet (:data:`snowlight.live.provenance.NOT_YET_LIT_SOURCES`).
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
    if "?" in said or _NOT_A_LIST.search(said) is not None:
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
        """The one date a sentence's words name, or None when they name none that fits. A date
        with neither its weekday nor its year may be of an old text, and is none."""
        if not said["weekday"] and not said["year"]:
            return None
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

    def soon(self, said: str) -> frozenset[date]:
        """The days "today" and "tomorrow" may stand for: such a word may have been written on any
        day from the first to the last change, and up to three days on when no change is told."""
        first = self.published.date()
        last = self.changed.date() if self.changed is not None else first + timedelta(days=3)
        span = min(max((last - first).days, 0), _AFTER)
        written = {first + timedelta(days=n) for n in range(span + 1)}
        found: set[date] = set()
        if re.search(r"\b(?:today|tonight|this morning)\b", said):
            found |= written
        if re.search(r"\btomorrow\b", said):
            found |= {day + timedelta(days=1) for day in written}
        return frozenset(found)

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
#
# What closes a school is a whole sentence of a form written here, never a sentence made of known
# words: "There are no school closures on Tuesday" has only known words too. In a sentence to
# match, the district's own name is "#", each day "@", each hour "~", all else is in lower case.


def _any(words: str) -> str:
    return "(?:" + "|".join(words.split()) + ")"


_CAUSE_WORD: Final = _any(
    "weather inclement winter wintry severe extreme cold colder low freezing temperatures?"
    " hazardous dangerous icy ice snow snowy sleet arctic blast front freeze storms? tropical"
    " hurricane winds? heavy rain floods? flooding roads? conditions? travel driving power water"
    " electricity outages? continued continuing continuous ongoing widespread upcoming current"
    " potential potentially possible expected anticipated projected predicted forecast forecasted"
    " forecasts impacts? overnight tonight early morning a an the and or of for in to"
    " area region valley district community"
)
_WHY: Final = (
    r"(?:(?:due to|because of|as a result of|in anticipation of|based on)"
    rf"(?: {_CAUSE_WORD}){{1,14}}"
    r"|out of an abundance of caution(?: and)?|as a precaution"
    r"|for the safety of (?:our |its |their |all )?(?:students(?: and staff)?|staff and students))"
)
_BEFORE_IT: Final = rf"(?:(?:{_WHY},? ){{1,2}})?"
_AFTER_IT: Final = rf"(?:,? {_WHY}){{0,2}}"
_ON: Final = r"(?:(?:,|on|for|from|this|both|all day(?: on)?) ?)*"
_DAYS: Final = rf"{_ON}@(?:(?:,? ?(?:and|or|&|through|thru|to|-|\u2013)|,) ?{_ON}@){{0,6}}"
_US: Final = r"(?:(?:the )?#|the (?:school )?district)"
_OWN: Final = r"(?:(?:the |our |their |its )?(?:#(?:'s|')?|(?:school )?district)(?: school)? )?"
_WHERE: Final = (
    r"(?: (?:at|in|for|across|within|throughout) (?:all )?(?:the )?(?:#|district|entire district)"
    r"(?: (?:students|students and staff|staff and students))?"
    r"| for (?:all )?(?:students|students and staff|staff and students|students, staff,? and"
    r" teachers))?"
)
_OTHER_PARTS: Final = (
    r"(?:(?:all |the |its |their |other |any |district |school |#(?:'s)? |administrative "
    r"|central )*"
    r"(?:offices?|facilities|operations|administration|buildings|activities|events"
    r"|(?:after-?school |extracurricular |extra-curricular |athletics? )"
    r"(?:activities|events|programs)))"
)
_AND_PARTS: Final = rf"(?:(?:,|,? and| &) {_OTHER_PARTS}){{0,3}}"
_TAUGHT: Final = (
    rf"(?:{_OTHER_PARTS} and )?(?:all )?(?:of )?(?:{_OWN}|(?:our|their|its) )"
    r"(?:all )?(?:district )?"
    rf"(?:classes|schools|campuses)(?: and (?:all )?(?:district )?(?:classes|schools|campuses))?"
    rf"{_AND_PARTS}{_WHERE}"
)
"""All of a district's classes, schools or campuses, its offices and events beside them or not."""
_OPERATIONS: Final = (
    rf"(?:(?:all |the )*(?:school and district|district and school|classes and district|district"
    rf"|school|#) operations{_WHERE})"
)
_SCHOOL: Final = rf"school{_WHERE}"
_WHOLE_OF_IT: Final = rf"(?:{_TAUGHT}|{_OPERATIONS})"
_SAYS: Final = (
    rf"(?:(?:{_US}|(?:# |district |school )?officials) (?:has |have |also )?"
    r"(?:announced?|announces|says?|said|reports?|reported|confirmed)(?: that)?,? )?"
)
_IS: Final = (
    r"(?:will(?: all)?(?: also)?(?: be| remain| be remain)|(?:has|have)(?: all)? been|is|are)"
)
_SHUT: Final = r"(?:closed|cancell?ed|suspended)"
_DOES: Final = (
    r"(?:(?:will|has|have|is|are|has also|will also|will be|has decided to|have decided to"
    r"|(?:has |have )?made the decision to|decided to) )?"
)
_CANCEL: Final = r"(?:cancel(?:s|l?ed|l?ing)?|suspend(?:s|ed|ing)?)"
_CLOSE: Final = r"clos(?:e|es|ed|ing)"
_AND_CLOSED: Final = (
    rf"(?:,? and (?:{_CLOSE} |{_CANCEL} )?(?:{_OTHER_PARTS}(?: and campuses)?|district campuses)"
    rf"(?: (?:will be |are )?(?:also )?{_SHUT})?)?"
)
_CLOSED: Final = tuple(
    re.compile(rf"{_BEFORE_IT}{_SAYS}{form}{_AFTER_IT} ?[.!]?")
    for form in (
        # All campuses will be closed on @. Classes for @ and @ have been canceled at #.
        rf"(?:{_WHOLE_OF_IT}|{_SCHOOL}) {_IS} {_SHUT}{_WHERE}{_AND_CLOSED}"
        rf" {_DAYS}{_WHERE}{_AND_CLOSED}",
        rf"(?:{_WHOLE_OF_IT}|{_SCHOOL}) (?:scheduled )?{_DAYS},? {_IS} {_SHUT}{_WHERE}",
        rf"{_DAYS},? (?:{_WHOLE_OF_IT}|{_SCHOOL}|{_US}) {_IS} {_SHUT}{_WHERE}",
        # # will be closed on @.
        rf"{_US} (?:will be|will remain|is|remains) closed{_WHERE} {_DAYS}{_WHERE}",
        rf"{_US} {_DOES}{_CLOSE} (?:{_TAUGHT} )?{_DAYS}",
        rf"closed {_DAYS}",
        # # is cancelling all classes for @.
        rf"(?:{_US}|we) {_DOES}{_CANCEL} (?:{_WHOLE_OF_IT}|school)"
        rf"(?: (?:that were )?scheduled)?{_AND_CLOSED} {_DAYS}",
        rf"{_US} (?:announced|announces) (?:the )?cancellation of (?:{_TAUGHT}|school) {_DAYS}",
        # There will be no school for # on @. # will not have classes on @.
        rf"there (?:will be|are|is) no (?:classes|school){_WHERE} {_DAYS}",
        rf"no (?:classes|school){_WHERE} {_DAYS}",
        rf"{_US} will (?:not (?:have|hold|be having|be holding)(?: any)?|have no)"
        rf" (?:classes|school){_WHERE} {_DAYS}",
    )
)
"""The sentences that close a whole district or school for the days they name."""

_LENGTH: Final = (
    r"(?:(?:a |an |the )?(?:(?:\d|one|two|three|four)(?: |-)hour or )?"
    r"(?:\d(?:\.5)?|one|two|three|four)(?: |-)?hours?(?: |-)?)"
)
_LATE: Final = (
    rf"(?:(?:a |an |the )?(?:{_LENGTH})?(?:weather )?(?:delay(?:ed)?|late)"
    r"(?: (?:start|opening|schedule))?(?: times?)?(?: of (?:one|two|three|four|\d) hours)?)"
)
_START: Final = (
    r"(?:(?:the )?start (?:times? )?(?:of|to|for) (?:the )?(?:school|classes|school day|day)"
    r"(?: times)?|(?:the |their |its |all |of )*(?:school )?(?:start times?|school times?|classes"
    r"|class|school|schools|school day|day|district schedules(?: in effect)?"
    r"|start times of all campuses"
    r"|start of (?:the |their )?(?:school|classes|school day|school times)))"
)
_TO_START: Final = rf"(?: (?:to|for|on|in|across) {_START})?"
_ALL_OF: Final = rf"(?:{_TAUGHT}|{_SCHOOL}|school day|{_US}|they|the school|class|students at #)"
_TILL: Final = r"(?:,? (?:until|to|at|beginning at|starting at|with classes beginning at) ~)?"
_BY: Final = rf"(?:,? by {_LENGTH})?"
_PLACE: Final = (
    r"(?: (?:for|to) (?:all )?(?:their |its )?"
    r"(?:campuses|schools|students(?:, staff,? and teachers)?))?"
)
_REST: Final = rf"{_PLACE}{_WHERE}{_TILL}"
_DELAYED: Final = tuple(
    re.compile(rf"{_BEFORE_IT}{_SAYS}{form}{_REST}{_AFTER_IT} ?[.!]?")
    for form in (
        # # will have a two-hour delay to the start of school on @.
        rf"{_ALL_OF} (?:will|is|are|has|have|announced?|announces|also| )*"
        rf"(?:have|be on|be operating on|operate on|on|observe|implement|announced?|announces)"
        rf" {_LATE}{_TO_START}{_PLACE}{_WHERE}(?: {_WHY})? {_DAYS}",
        # # will delay the start of classes until ~ on @.
        rf"{_ALL_OF} (?:will |is |are |will be )?(?:delay|delays|delaying) {_START}{_PLACE}{_WHERE}"
        rf"{_BY}{_TILL} {_DAYS}{_BY}",
        rf"{_US} (?:announced|announces) (?:a|the) delay (?:of|to|in) {_START} {_DAYS}",
        # Classes will be delayed until ~ on @.
        rf"(?:{_START}|{_ALL_OF}) (?:will be|has been|have been|is|are) delayed{_BY}{_TILL} {_DAYS}"
        rf"{_BY}",
        # A delayed start is scheduled for @. A two-hour delay will be in effect on @.
        rf"(?:there will be )?{_LATE}{_TO_START}{_PLACE}"
        rf"(?: (?:is scheduled|will be in effect|will be implemented|(?:have|has) been announced))?"
        rf"{_TO_START}{_WHERE} {_DAYS}",
        # Classes will resume on @ with a delayed start.
        rf"(?:{_ALL_OF} (?:will )?(?:resume|reopen|return)|reopens) {_DAYS},? (?:with|on) {_LATE}",
        # Schools will start two hours late on @.
        rf"(?:{_ALL_OF}|students) (?:will )?(?:start|begin)(?: classes)?"
        rf" (?:{_LENGTH})?(?:late|later)(?: than usual)?{_TILL} {_DAYS}",
    )
)
"""The sentences that start a whole district's or school's day late."""
_AMOUNT: Final = re.compile(
    r"\b(\d(?:\.5)?|one|two|three|four)(?:-| )?(?:and a half )?(?:-| )?hours?\b"
)
_NUMBERS: Final = {"one": "1", "two": "2", "three": "3", "four": "4"}

# --- what stands against it -----------------------------------------------------------------------

_ASIDE: Final = re.compile(
    r"^(?:- ?)?(?:(?:on )?@,? )?(?:(?:all|any|the|its|their|our|no|other|morning|afternoon|both"
    r"|outdoor|indoor|student|campus|district|school|central|high|middle|elementary|varsity|and"
    r"|custodial|#(?:'s)?) )*"
    r"(?:bus(?:es)?|transportation|routes?|pick-?ups?|drop-?offs?|staff|employees|teachers"
    r"|administrators?|offices?|facilities|extra-?curriculars?|athletics?|after[- ]?school|before-?"
    r"|activities|events|games|practices|coaches|programs?|meals?|breakfast|lunch|cafeterias?"
    r"|dismissal|uniforms?|parents|families|make-?up|testing|meetings?|ace|child)\b"
)
"""A sentence about something beside the classes: it takes no closing back."""
_THE_CLASSES: Final = re.compile(
    r"\b(?:students|class(?:es)?|instruction|lessons|schools|campuses|doors)\b"
)
"""What makes a sentence that begins with something else ("Staff and students return on @")
one about the classes after all."""
_LATER_WORD: Final = re.compile(
    r"\bwill (?:be made|continue to|monitor|provide|send|share|notify|evaluate|make (?:any|a)|give"
    r"|keep|communicate|determine)\b|\bmonitor\w*\b"
)
"""A sentence that promises more news."""
_AGAINST_SHUT: Final = re.compile(
    r"\b(?:no longer|instead|after all|against|rescind\w*|revers\w*|lifted|correct\w*|updates?:"
    r"|now|back to normal|error|mistake\w*|wrong|false|untrue|earlier version|last year"
    r"|not (?:be |been |going to )?(?:clos\w+|cancell?\w*)|half|partial\w*)\b"
)
"""Words that take a closing back whatever day they name, or none."""
_IN_CLASS: Final = re.compile(
    r"\b(?:open(?!ed\b)\w*|reopen\w*|session|remote\w*|virtual\w*|online|asynchronous\w*|from home"
    r"|e-?learning)\b"
)
_AGAINST_DAY: Final = re.compile(
    r"\b(?:normal\w*|usual\w*|regular\w*|scheduled?|planned|resum\w+|return\w*|delay\w*|late|later"
    r"|start\w*|begin\w*|held|hold|attend\w*|operat\w*|not|no|changed|however|but|some|only|except"
    r"|certain|most|elementary|middle|high|secondary|one|two|may|might|could|if|possibl[ey]"
    r"|tentative\w*|consider\w*|if)\b"
)
_SHUT_AGAIN: Final = re.compile(
    r"\b(?:clos\w+|cancell?\w*|suspend\w*|postpone\w*|make up|made up)\b"
)
_AGAINST_LATE: Final = re.compile(
    r"\b(?:no longer|instead|after all|rescind\w*|revers\w*|lifted|correct\w*|on time|remote\w*"
    r"|virtual\w*|online|asynchronous\w*|from home|not (?:be |been )?delay\w*|no delay\w*)\b"
    r"|\b(?:classes|schools?|campuses|district|#)\b[^,;]{0,40}\b(?:clos\w+|cancell?\w*)\b"
    r"|\b(?:clos\w+|cancell?\w*)\b[^,;]{0,25}\b(?:classes|schools?|campuses)\b"
)
_AS_USUAL: Final = re.compile(
    r"\b(?:classes|schools?|campuses|district|#)\b[^,;]{0,40}\b(?:normal\w*|usual|regular)\b"
)
_LATE_WORD: Final = re.compile(r"\b(?:late|later|delay\w*)\b")
_CLOCKED: Final = re.compile(
    r"\b(?:class(?:es)?|schools?|students|instruction|campus(?:es)?|start times?|doors)\b.*~"
)


@dataclass(frozen=True, slots=True)
class _Doubt:
    """A sentence under a district's name that no form reads: what it may take back."""

    text: str
    days: frozenset[date]
    weekdays: frozenset[int]
    """Weekdays it names in a way that gives no sure date."""
    under: date | None = None
    """The day of the heading it stands under, which a sentence naming no day is about."""

    def against(self, day: date, status: str, *, another_day: bool) -> bool:
        """Whether this may say that ``status`` is not so on ``day``."""
        named = bool(self.days or self.weekdays)
        if named and day not in self.days and day.weekday() not in self.weekdays:
            return False
        aside = _ASIDE.match(self.text) is not None
        if status != "Closed":
            return not aside and self._against_late(day, named=named)
        if aside and _THE_CLASSES.search(self.text) is None:
            return False
        return self._against_closed(named=named, another_day=another_day)

    def _against_late(self, day: date, *, named: bool) -> bool:
        return _AGAINST_LATE.search(self.text) is not None or (
            _AS_USUAL.search(self.text) is not None
            and _LATE_WORD.search(self.text) is None
            and (named or self.under in {None, day})
        )

    def _against_closed(self, *, named: bool, another_day: bool) -> bool:
        if _AGAINST_SHUT.search(self.text) is not None:
            return True
        # With no day named, words of classes held are of the closed day only when the article
        # tells of no other day of this district.
        if not named and another_day:
            return False
        if _IN_CLASS.search(self.text) is not None:
            return True
        if _LATER_WORD.search(self.text) is not None:
            return False
        if (_AGAINST_DAY if named else _CLOCKED).search(self.text) is not None:
            return True
        # Whatever else it says, in words nobody foresaw, if it is not once more a closing.
        return _SHUT_AGAIN.search(self.text) is None


@dataclass(slots=True)
class _Block:
    """What an article says of one school or district."""

    name: str
    days: dict[date, set[str]] = field(default_factory=dict)
    lines: dict[date, str] = field(default_factory=dict)
    doubts: list[_Doubt] = field(default_factory=list)

    def sure(self) -> dict[date, str]:
        """The status of each day the article is plain about, by day."""
        found: dict[date, str] = {}
        for day, said in sorted(self.days.items()):
            if len(said) != 1:
                continue
            (status,) = said
            others = (set(self.days) | {d for doubt in self.doubts for d in doubt.days}) - {day}
            others |= {day for doubt in self.doubts if doubt.weekdays - {day.weekday()}}
            if not any(one.against(day, status, another_day=bool(others)) for one in self.doubts):
                found[day] = status
        return found

    def own(self, words: str) -> bool:
        """Whether a district named in a sentence under this heading is this one."""
        mine = _name_words(self.name)
        said = _name_words(words)
        if said and set(said) <= set(mine):
            return True
        # Initials: "SAISD" or "SA ISD" for SYNTHETIC Alder ISD.
        letters = re.sub(r"[\s-]?ISD$", "", words, flags=re.IGNORECASE).casefold()
        first = "".join(word[0] for word in mine)
        return bool(first) and letters in {first, f"{first}c"}


_NAMES: Final = frozenset(
    ["isd", "cisd", "school", "schools", "district", "independent", "consolidated", "the"]
)
_LEADS: Final = frozenset(["all", "the", "at", "for", "and", "on", "of", "in"])


def _name_words(name: str) -> list[str]:
    return [word for word in re.findall(r"[a-z']+", name.casefold()) if word not in _NAMES]


_DISTRICT: Final = re.compile(
    r"(?:\b[A-Z][\w'&.-]* ){1,6}"
    r"(?:C?ISD|(?:Consolidated |Independent |Joint |County )*School District)\b"
    r"|\b[A-Z]{1,7}-?C?ISD\b"
)
_INSTITUTION: Final = re.compile(
    r"\b(?:[A-Z][\w'&.-]+ )+(?:College|University|Academy|Academies|Museum|Library|Church|Hospital"
    r"|Center|Centre|Gym|Gymnasium|Stadium|Courthouse|Diocese|Montessori)\b"
    r"|\b(?!(?:All|The|Our|Both|Elementary|Middle|High|Junior|Jr\.|Early|Secondary|Primary)\b)"
    r"[A-Z][\w'.-]+ (?:(?:Early|College|Junior|Jr\.|Middle|High|Elementary|Primary) )*"
    r"(?:Elementary|Primary|Middle|High|H\.S\.|J\.?H\.?|Junior High|School)(?![\w'])"
    r"|\b(?:City|County|Town|Village|University|Diocese|Port) of\b|\b[A-Z][\w'-]+ County\b"
    r"|\b(?:UTRGV|TSTC|STC|TSC|TAMU\w*|JJAEP|college|colleges|university|church|museum|base)\b"
)
"""Someone else, named in a sentence: what follows it may be about them."""
_CLAUSE: Final = re.compile(r",? (?:and|with) (?=[a-z#])|; ")
_SENTENCE: Final = re.compile(r"(?<=[.!?])\s+(?=[A-Z@%#\"'\u201c])|(?<=[a-z\d][.!?])(?=[A-Z])")


def _amount(said: str) -> str:
    """The delay's own status words: "2 Hour Delay" when one number of hours is given."""
    hours = {_NUMBERS.get(number, number) for number in _AMOUNT.findall(said)}
    if len(hours) != 1 or re.search(r"\bhalf\b", said) or " or " in said:
        return "Delayed"
    return f"{hours.pop()} Hour Delay"


def _replace_name(text: str, block: _Block) -> str | None:
    """``text`` with the block's own name written "#", or None when it names another district."""
    said = re.sub(rf"(?<![\w-]){re.escape(block.name)}(?![\w-])", "#", text, flags=re.IGNORECASE)
    for other in _DISTRICT.findall(said):
        # The words before a name can be a sentence's first ("All SYNTHETIC Alder ISD").
        words = other.split()
        while len(words) > 1 and words[0].casefold() in _LEADS:
            words = words[1:]
        name = " ".join(words)
        if not block.own(name):
            return None
        said = said.replace(name, "#", 1)
    return None if _INSTITUTION.search(said) is not None else said


def _status(said: str) -> str | None:
    """What a sentence, its days "@" and its hours "~", says of its days, or None."""
    plain = said.strip(" \"'\u201c\u201d").replace("\u2019", "'")
    if any(form.fullmatch(plain) for form in _CLOSED):
        return "Closed"
    if any(form.fullmatch(plain) for form in _DELAYED):
        return _amount(plain)
    return None


def _read_sentence(sentence: str, block: _Block, clock: _Clock, section: date | None) -> bool:
    """Add what one sentence says of the block's district, if it is plain. False when it names
    someone else, so that what comes after it may not be about the district."""
    named = _replace_name(sentence, block)
    days: list[date | None] = []
    loose: set[int] = set()

    def full(said: re.Match[str]) -> str:
        day = clock.dated(said)
        days.append(day)
        if day is None and said["weekday"]:
            loose.add(_WEEKDAYS.index(said["weekday"][:3].lower()))
        return f"@{len(days) - 1} "

    def alone(said: re.Match[str]) -> str:
        day = clock.alone(said[0], section)
        days.append(day)
        if day is None:
            loose.add(_WEEKDAYS.index(said[0][:3].lower()))
        return f"@{len(days) - 1} "

    marked = _ALONE.sub(alone, _DATE.sub(full, _HOUR.sub(" ~ ", named or sentence)))
    marked = re.sub(r" (?=[,.;:])", "", collapse(marked)).lower()
    if named is not None:
        clauses = _CLAUSE.split(marked)
        whole = _whole(marked, days, block, sentence)
        if not whole and len(clauses) > 1 and all("@" in clause for clause in clauses):
            read = [_whole(clause, days, block, sentence) for clause in clauses]
            unread = [clause for clause, known in zip(clauses, read, strict=True) if not known]
        else:
            unread = [] if whole else [marked]
    else:
        unread = [marked]
    for clause in unread:
        numbers = [int(number) for number in re.findall(r"@(\d+)", clause)]
        of = frozenset(day for number in numbers if (day := days[number]) is not None)
        soon = clock.soon(clause)
        block.doubts.append(
            _Doubt(
                re.sub(r"@\d+", "@", clause),
                of | soon,
                frozenset(loose if numbers else ()),
                section,
            )
        )
    return named is not None


def _whole(marked: str, days: list[date | None], block: _Block, sentence: str) -> bool:
    """Read one clause whole; whether it says something of its days."""
    named = [days[int(number)] for number in re.findall(r"@(\d+)", marked)]
    said = [day for day in named if day is not None]
    if not said or len(said) != len(named):
        return False
    status = _status(re.sub(r"@\d+", "@", marked))
    if status is None:
        return False
    if re.search(r"@\d+,? (?:through|thru|to|-|\u2013) (?:on )?@\d+", marked):
        first, *rest = said
        last = rest[0] if len(rest) == 1 else first
        if not 0 < (last - first).days <= _LONGEST_RANGE:
            return False
        said = [first + timedelta(days=n) for n in range((last - first).days + 1)]
    for day in said:
        block.days.setdefault(day, set()).add(status)
        block.lines.setdefault(day, sentence)
    return True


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


_LEADING: Final = re.compile(
    r"(?:If|Only|Unlike|Like|When|While|Not|No|Neither|Although|Since|Before|After|Once|Nearby|All"
    r"|Both|Some|Every|Even|Because|With|But|Meanwhile|Officials|Other|Most|Many|Several|Whether"
    r"|Until|Unless|Also|And|Or|As|At|In|On|For|From|Last|This|Next)\b"
)
"""How no school's name begins: the first word of a sentence about one."""
_BUILDING: Final = re.compile(
    r"\b(?:GYM|GYMNASIUM|STADIUM|FIELD|CENTER|LIBRARY|OFFICES?|BOARD|ADMINISTRATION|FOUNDATION"
    r"|POLICE|ATHLETICS|BUS(?:ES)?|TRANSPORTATION|THEATER|AUDITORIUM|SUMMER|EVENTS?)\b"
)


def _school_name(text: str) -> str | None:
    name = text.rstrip(" :")
    if _LEADING.match(name) or _BUILDING.search(name.upper()):
        return None
    if len(re.findall(r"\bC?ISD\b|\bSchool District\b", name, re.IGNORECASE)) > 1:
        return None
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
        node.tag == "p" and len(text) <= _LONGEST_NAME
        and text.rstrip(" \"'\u201c\u201d)")[-1:] not in {".", "!", "?"}
        and "@" not in _ALONE.sub("@", _DATE.sub("@", text))
    )  # fmt: skip


def _stray(node: Node) -> str:
    """Words that stand in no paragraph, line or heading (a table's, a box's), else nothing."""
    above = node.parent
    while above is not None:
        if above.tag in _TAGS or above.tag in {"script", "style"}:
            return ""
        above = above.parent
    return collapse(node.text() or "")


def _elements(content: Node) -> Iterator[tuple[Node, str]]:
    for node in content.traverse(include_text=True):
        if node.tag == "-text" and (words := _stray(node)):
            yield node, words
            continue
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


def _read_about(
    sentences: Iterable[str], block: _Block, clock: _Clock, section: date | None
) -> bool:
    """Read what stands under a district's name, up to a sentence that names someone else.
    Those after it close nothing, but may still take a closing back. Whether none was named."""
    ours = True
    for sentence in sentences:
        heard = block if ours else _Block(block.name)
        ours = _read_sentence(sentence, heard, clock, section) and ours
        if heard is not block:
            block.doubts += heard.doubts
    return ours


def _blocks(content: Node, clock: _Clock) -> Iterable[_Block]:
    """Every school or district the article says something of, once each."""
    found: dict[str, _Block] = {}
    block: _Block | None = None
    section: date | None = None

    def of(name: str) -> _Block:
        return found.setdefault(name.casefold(), _Block(name))

    for node, text in _elements(content):
        if node.tag == "-text":  # of no form known here: what comes after it may be another's
            block = None
            continue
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
            _read_about(_sentences(inline["said"]), of(inline_name), clock, section)
            block = None
            continue
        if _heads(node, text):
            block = None
            continue
        if block is not None:
            if not _read_about(_sentences(text), block, clock, section):
                block = None
            continue
        for sentence in _sentences(text):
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


UNREAD: Final = "See the story"
"""The status of a district an article names and says nothing plain of. It lights nothing and
stands against no other list; it is there so that a closing the article no longer says, or takes
back in words not known here, is a row in new words and goes dark at once."""
_SUMMER: Final = re.compile(
    r"\bsummer (?:school|class|program|camp|enrichment|meal|break|activit)", re.IGNORECASE
)
"""An article about summer school: the days it names are no school days."""


def _article(tree: HTMLParser, content: Node, clock: _Clock) -> Listing:
    heading = tree.css_first("title")
    link = tree.css_first('link[rel="canonical"]')
    address = None if link is None else link.attributes.get("href")
    if not address or not urlsplit(address).scheme:
        raise ShapeError("a station's article without its own address")
    whole = node_text(content)
    title = node_text(heading)
    if _SUMMER.search(f"{title} {whole}") is not None:
        return listing(VARIANT, [])  # no school day here is lost
    rows: list[ParsedRow] = []
    others: list[ParsedRow] = []
    for block in _blocks(content, clock):
        sure = block.sure()
        if not sure and (plain := row(block.name, UNREAD, None, {"closure_date": ""})) is not None:
            others.append(plain)
        for day, status in sure.items():
            extra: dict[str, JsonScalar] = {
                "closure_date": day.isoformat(),
                "line": clip(block.lines[day]),
                "link": clip(address),
            }
            made = row(block.name, for_day(day, status), None, extra)
            if made is not None:
                rows.append(made)
    if not rows and not others:
        if re.match(r"[^()]{0,60}\((?:AP|CNN|Reuters)\)", whole) is None:
            raise ShapeError("a closings article in which no closing or delay could be read")
        return listing(VARIANT, [])
    changed = clock.changed or clock.published
    return listing(VARIANT, [*rows, *others]).model_copy(update={"list_updated_at": changed})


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
    for one in (each for each in found.rows if each.status != UNREAD):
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

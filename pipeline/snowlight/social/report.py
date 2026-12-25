"""The words of a storm report (docs/social.md, "Storm reports (after the unlock)"): one fixed
layout filled by code from a :class:`snowlight.social.storm.Story`, never by a model
(LR-SR5), and the check that rebuilds the report from its story and reads every word before
it is sent.

Every report has the same shape, so a reader knows it at a glance::

    Fort Wayne area, Indiana: school closings today

    • 127 schools closed (62% of area schools)
    • 31 delayed
    • Closed include Fort Wayne and East Allen County

    Updated 6:40 AM ET, Wed, Dec 23
    Map: snowlightmap.com
    #INwx #FortWayne #SchoolClosings #SnowDay

The place first, then the number, one fact a line. A district's report leads with the city
near it; an evening's says "tomorrow" and the school day's date in its first line; a morning
report of the place our report named the evening before, with the same lead status, says the
evening's count (it posts only when the count grew: :mod:`snowlight.social.post`). There is
one wording a story, on purpose; the date and the time make each text its own.

No emoji, no exclamation mark, no all-caps word, no @, no cause but the ``#SnowDay`` tag, no
forecast word and nothing that reads as the weather service (LR-SR15). At most :data:`HARD`
characters as X counts them, and :data:`AIM` while a district's name can go.
"""

import re
from collections.abc import Sequence
from datetime import date, datetime
from typing import Final, Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field

from snowlight.social.rules import (
    ALERT_NAMES,
    BRANDS,
    LINK_WEIGHT,
    MENTION,
    OTHERS,
    SITE_DOMAIN,
    SPOKEN_DOMAIN,
    URL,
    emoji_count,
    weight,
)
from snowlight.social.storm import (
    ACRONYMS,
    DC,
    KEPT_RUN,
    ONE_SCHOOL,
    STATUS_WORDS,
    Named,
    Story,
    clear_name,
    zone_short,
)

HARD: Final = 280
"""A report's most characters as X counts them, the domain as a link: X's own limit."""
AIM: Final = 260
"""Over this many, district names go, down to one."""
NAMES_MAX: Final = 4
"""The most districts a report names."""
PLUG: Final = "Map: snowlightmap.com"
"""Every report's line before its tags."""
BULLET: Final = "• "
HEADS: Final = ("school closings", "school delays", "remote learning")
"""What the first line says after the place, by the lead status."""
STATUS_TAGS: Final = ("#SchoolClosings", "#SchoolDelays", "#RemoteLearning")
SNOW_TAG: Final = "#SnowDay"
LEADS: Final = ("closed", "delayed", "on remote learning")
"""The lead status after its count ("30 schools on remote learning")."""
TAGS: Final = (3, 5)
"""The fewest and the most hashtags."""


class Prev(BaseModel):
    """Our newest report of the same place the evening before (the same story day), as the
    store keeps it: its lead status, that status's count, the area's schools and its closings'
    time."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    lead: Literal[0, 1, 2]
    count: int = Field(ge=1)
    total: int = Field(ge=1)
    at: datetime


STATUS_WORD: Final = re.compile(
    r"\b(?P<closed>closed|closing|closings|closes|close)\b|\b(?P<delayed>delayed|delays?|late)\b"
    r"|\b(?P<remote>remote|online|home)\b",
    re.IGNORECASE,
)
DAY_WORD: Final = re.compile(
    r"\b(today|tomorrow|tonight|yesterday|this\s+morning|last\s+night|this\s+evening"
    r"|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?"
    r"|sun(?:day)?)\b",
    re.IGNORECASE,
)
MONTH_WORD: Final = re.compile(
    r"\b(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b|\b(?:january|february|april|june|july"
    r"|august|september|october|november|december)\b",
    re.IGNORECASE,
)
CAUSE_WORD: Final = re.compile(
    r"\b(snow\w*|cold|ice|icy|winter|storms?|freezing|blizzards?|weather|flood\w*|fog)\b",
    re.IGNORECASE,
)
"""No report's own words say a cause (LR-SR15); only its ``#SnowDay`` tag does."""
OFFICE_IDS: Final = ("APX", "GRR", "DTX", "MQT", "BUF", "MPX", "BOU", "BOX")
BANNED: Final = re.compile(
    r"weather\s+service|\bNWS\b|\bNOAA\b|national\s+weather|weather\.gov|\bwarnings?\b"
    r"|\bwatch(?:es)?\b|\badvisor(?:y|ies)\b|\bofficial(?:ly)?\b|\bforecast\s+desk\b"
    r"|\bour\s+office\b|\bthe\s+office\b|key\s+messages|weather[\s-]*ready|shelter\s+in\s+place"
    r"|not\s+advised|impact[\s-]+based|\bbreaking\b|\burgent\b|\balerts?\b"
    r"|\b(?:" + "|".join(OFFICE_IDS) + r")\b",
    re.IGNORECASE,
)
"""The weather service's own words, its office ids and alarm words (the guide's section 2)."""
FORECAST: Final = re.compile(
    r"\b(likely|unlikely|forecast\w*|expect\w*|possibl[ey]|probabl[ey]|chances?|predict\w*"
    r"|inch(?:es)?|snowfall|accumulat\w*|roads?|travel\w*|could|may|might|will|should"
    r"|more\s+closings|more\s+delays|coming\s+up|on\s+the\s+way|odds)\b",
    re.IGNORECASE,
)
"""Forecast words (the guide's section 2: a report says what is announced, never what may
come: no amounts, no roads, no "more closings likely")."""
CAPS: Final = re.compile(r"\b[A-Z]{2,}\b")
ZONE_SHORT: Final = frozenset({"ET", "CT", "MT", "PT", "AKT", "HT"})
"""The zone marks a time carries."""
CAPS_OK: Final = frozenset({"AM", "PM"}) | ZONE_SHORT | ACRONYMS
"""The capital words a report may hold, names included (LR-SR16 F3); its tags are held to the
story's own apart."""
NUMBER: Final = re.compile(r"(?<![\w])\d+(?:,\d{3})*(?:\.\d+)?%?")
HASHTAG: Final = re.compile("[#\uff03]\\w+")
DASHES: Final = re.compile("[\u2012-\u2015!\uff01]")
EVENING_FROM: Final = 17
"""A report of the evening before was "last night" from 5 PM on its own clock (and until 5 AM)."""
MORNING_FROM: Final = 5


class NoFitError(ValueError):
    """The report does not fit in :data:`HARD` (never reached on the real places: a test)."""


def _n(value: int) -> str:
    return f"{value:,}"


def clock(moment: datetime, zone: str) -> str:
    """``moment`` on ``zone``'s clock with the zone's mark ("6:40 AM ET")."""
    local = moment.astimezone(ZoneInfo(zone))
    noon = 12
    text = f"{local.hour % noon or noon}:{local.minute:02d} {'AM' if local.hour < noon else 'PM'}"
    mark = zone_short(moment, zone)
    return f"{text} {mark}" if mark else text


def day_words(day: date) -> str:
    """A day as a report writes it: "Wed, Dec 23"."""
    return f"{day:%a}, {day:%b} {day.day}"


def updated(story: Story) -> str:
    """When the closings the story counts were read: "6:40 AM ET, Wed, Dec 23"."""
    local = story.closings_at.astimezone(ZoneInfo(story.zone)).date()
    return f"{clock(story.closings_at, story.zone)}, {day_words(local)}"


def last_night(story: Story, prev: Prev) -> bool:
    """Whether ``prev`` was the night before the story's day (else it is no follow-up)."""
    local = prev.at.astimezone(ZoneInfo(story.zone))
    before = story.day.toordinal() - local.date().toordinal()
    return (before == 1 and local.hour >= EVENING_FROM) or (
        before == 0 and local.hour < MORNING_FROM
    )


def _and(items: Sequence[str]) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"


def counted(count: int, one: str, many: str) -> str:
    """ "1 school", "28 schools": the noun agrees with every count."""
    return f"{_n(count)} {one if count == 1 else many}"


def follow_up(story: Story, prev: Prev | None) -> bool:
    """Whether ``prev`` makes the story a follow-up: a morning metro or state story whose
    lead status is the evening report's, with more schools (a district's count never grows),
    and the evening report was the night before the story's day."""
    return (
        prev is not None
        and last_night(story, prev)
        and story.part == "m"
        and story.kind != "d"
        and prev.lead == story.lead
        and story.lead_count > prev.count
    )


def headline(story: Story) -> str:
    """The first line: the place, what happened and the day, an evening's with its date
    ("Fort Wayne area, Indiana: school closings tomorrow (Thu, Dec 24)"), so a reader who
    sees it the next morning knows which day it means."""
    day = story.day_word if story.part == "m" else f"{story.day_word} ({day_words(story.day)})"
    return f"{story.place}: {HEADS[story.lead]} {day}"


def area_words(story: Story) -> str:
    """What the share is of: "of area schools" (private ones too), or a state's public
    schools."""
    if story.kind == "m":
        return "of area schools"
    return "of the city's" if story.state == DC else "of the state's"


def number_lines(story: Story, prev: Prev | None = None) -> list[str]:
    """The lead status's count and its share, the first fact of every report."""
    count, lead = story.lead_count, LEADS[story.lead]
    if story.kind == "d":
        schools = counted(count, "school", "schools")
        if story.city is None:
            return [f"All {schools} in the district {lead}"]
        name = story.named[0].label
        if name.lower().endswith(" schools"):  # "Kern High schools: all 25 closed"
            schools = _n(count)
        return [f"{name}: all {schools} {lead}"]
    public = "" if story.kind == "m" else "public "
    schools = counted(count, f"{public}school", f"{public}schools")
    if prev is not None and follow_up(story, prev):
        of = area_words(story) + ("" if story.kind == "m" else " public schools")
        return [
            f"{schools} {lead}, up from {_n(prev.count)} last night",
            f"{story.share}% {of} are {lead}",
        ]
    return [f"{schools} {lead} ({story.share}% {area_words(story)})"]


def other_lines(story: Story) -> list[str]:
    """The other statuses with a count ("31 delayed", "9 remote"), one a line."""
    return [
        f"{_n(count)} {STATUS_WORDS[status]}"
        for status, count in enumerate(story.counts)
        if count and status != story.lead
    ]


def names_of(story: Story) -> list[Named]:
    """The districts a report names: only those whose every school has the lead status, the
    biggest first, at most :data:`NAMES_MAX`; none in a district's own report."""
    if story.kind == "d":
        return []
    return [district for district in story.named if district.status == story.lead][:NAMES_MAX]


def one_school(names: Sequence[str]) -> list[str]:
    """What is wrong with the ``names`` of a story's districts: the ones a reader takes for one
    school's (:func:`~.storm.clear_name` writes them another way, or :data:`~.storm.ONE_SCHOOL`)."""
    return [
        f'"{name}" reads as one school'
        for name in names
        if clear_name(name) != name or ONE_SCHOOL.search(name)
    ]


def names_line(named: Sequence[Named], story: Story, *, others: bool) -> str:
    """ "Includes Fort Wayne and East Allen County"; under the ``others``' counts it says whose they
    are: "Closed include Fort Wayne and East Allen County"."""
    says = f"{STATUS_WORDS[story.lead].capitalize()} include" if others else "Includes"
    return f"{says} {_and([district.label for district in named])}"


def snow(story: Story) -> bool:
    """Whether the report may say :data:`SNOW_TAG`: closings the story's own data puts on
    snow (:func:`snowlight.social.storm.cause_of`)."""
    return story.lead == 0 and story.cause == "snow"


def own_tag(story: Story) -> tuple[str, ...]:
    """The tag of the district a district's report is about, when it has one that says more
    than the place's."""
    tag = story.named[0].tag if story.kind == "d" and story.named else ""
    return (tag,) if tag and tag.lower() != story.place_tag.lower() else ()


def hashtags(story: Story) -> tuple[str, ...]:
    """The story's tags, in order: its state's weather tag (two when it spans two states), its
    city's (or a state's name), its one district's own (:attr:`Named.tag`), its lead status's,
    and :data:`SNOW_TAG` for snow."""
    tags = [*story.tags, story.place_tag, *own_tag(story), STATUS_TAGS[story.lead]]
    return tuple([*tags, SNOW_TAG] if snow(story) else tags)


def x_weight(text: str) -> int:
    """The post's length as X counts it, the domain as a link."""
    return weight(SITE_DOMAIN.sub("x" * LINK_WEIGHT, text))


def _text(
    story: Story, facts: Sequence[str], others: Sequence[str], names: Sequence[Named], tags: str
) -> str:
    lines = [*facts, *others, *([names_line(names, story, others=bool(others))] if names else [])]
    body = "\n".join(BULLET + line for line in lines)
    return f"{headline(story)}\n\n{body}\n\nUpdated {updated(story)}\n{PLUG}\n{tags}"


def write(story: Story, prev: Prev | None = None) -> str:
    """The story's report, with everything it can carry. Over :data:`AIM`, districts go, down
    to one; over :data:`HARD`, then the snow tag, a district's own tag, the other statuses, the
    last district and the second state's tag. The place, the number, the date and time and the
    map line never go.

    Raises:
        NoFitError: it does not fit.
    """
    facts, others, names = number_lines(story, prev), other_lines(story), names_of(story)
    tags = list(hashtags(story))
    while True:
        text = _text(story, facts, others, names, " ".join(tags))
        long = x_weight(text)
        if long > AIM and len(names) > 1:
            names.pop()
        elif long <= HARD:
            return text
        elif tags[-1] == SNOW_TAG:
            tags.pop()
        elif own_tag(story) and own_tag(story)[0] in tags:
            tags.remove(own_tag(story)[0])
        elif others:
            others = []
        elif names:
            names.pop()
        elif len(story.tags) > 1 and story.tags[1] in tags:
            tags.remove(story.tags[1])
        else:
            raise NoFitError(f"the report does not fit in {HARD}")


def _strip(text: str, story: Story) -> str:
    """The text with the story's names, place words, tags, dates, times and the plug taken
    out (case aside), longest first, so a word check never reads a name ("Storm Lake ...") or
    a date as the report's own words."""
    taken = {
        *(word for district in story.named for word in (district.name, district.label)),
        story.where,
        story.place,
        f"Updated {updated(story)}",
        updated(story),
        f"({day_words(story.day)})",
        day_words(story.day),
        PLUG,
        *hashtags(story),
    }
    for piece in sorted(taken, key=len, reverse=True):
        edge = r"(?!\w)" if piece.startswith("#") else ""
        text = re.sub(re.escape(piece) + edge, " ", text, flags=re.IGNORECASE)
    return text


def _tags_ok(found: Sequence[str], story: Story) -> bool:
    """Whether the tags are the story's, in their order, 3 to 5, with nothing missing but the
    snow tag, a district's own and a second state's."""
    may_go = {SNOW_TAG, *own_tag(story), *story.tags[1:]}
    mine = hashtags(story)
    return (
        TAGS[0] <= len(found) <= TAGS[1]
        and list(found) == [tag for tag in mine if tag in found]
        and all(tag in found or tag in may_go for tag in mine)
    )


def check(text: str, story: Story, prev: Prev | None = None) -> list[str]:
    """Why ``text`` may not go out as the report of ``story``; empty when it may. It must be
    the report the story gives (:func:`write`), and on its own: the first line (the place,
    the lead status and the day), then only bullets, then when it was updated, :data:`PLUG`
    and the story's tags; X's count, no emoji, no @, no exclamation mark or long dash, no link
    but the site's, no district whose name reads as one school's. Then, with its names, place
    words, tags and dates taken out: every number the story's and every % its share, status and
    day words only where the story has them, no all-caps word, no cause word, no forecast word
    and none of the weather service's or an outlet's words (LR-SR2, LR-SR15)."""
    problems: list[str] = []
    try:
        mine: str | None = write(story, prev)
    except NoFitError:
        mine = None
    if text != mine:
        problems.append("it is not the report the story gives")
    parts = text.split("\n\n")
    if len(parts) != 3:  # noqa: PLR2004 - the first line, the facts, the end
        problems.append("it is not a first line, the facts and the end")
    if parts[0] != headline(story):
        problems.append("its first line is not the place, what happened and the day")
    if len(parts) > 1 and any(not line.startswith(BULLET) for line in parts[1].split("\n")):
        problems.append("a fact is not a line of its own")
    end = parts[-1].split("\n")
    if len(end) != 3 or end[0] != f"Updated {updated(story)}":  # noqa: PLR2004
        problems.append("it does not say when it was updated")
    if PLUG not in end:
        problems.append(f'it has no line "{PLUG}"')
    found = HASHTAG.findall(text)
    if not _tags_ok(found, story) or end[-1] != " ".join(found):
        problems.append("its last line is not the story's tags")
    if x_weight(text) > HARD:
        problems.append(f"it is over {HARD} characters as X counts them")
    if emoji_count(text):
        problems.append("it has an emoji")
    if "@" in text or "\uff20" in text or MENTION.search(text):
        problems.append("it holds an @")
    if DASHES.search(text):
        problems.append("it holds a long dash or an exclamation mark")
    problems.extend(one_school([district.label for district in story.named]))
    problems.extend(_caps(text, story))
    problems.extend(_words(_strip(text, story), story, prev))
    return problems


def _caps(text: str, story: Story) -> list[str]:
    """The all-caps words that are none of the story's own names' short ones, a zone's mark,
    AM or PM."""
    own = {
        word
        for name in [district.name for district in story.named]
        for word in CAPS.findall(name)
        if len(word) <= KEPT_RUN
    }
    for tag in hashtags(story):
        text = re.sub(re.escape(tag) + r"(?!\w)", " ", text)
    return [
        f'"{found.group()}" is an all-caps word'
        for found in CAPS.finditer(text)
        if found.group() not in CAPS_OK | own
    ]


def _statuses(rest: str, story: Story) -> list[str]:
    problems: list[str] = []
    for found in STATUS_WORD.finditer(rest):
        status = next(name for name in STATUS_WORDS if found.group(name))
        if not story.counts[STATUS_WORDS.index(status)]:
            problems.append(f'"{found.group()}" says a status no school of the story has')
    return problems


def _numbers(rest: str, story: Story, prev: Prev | None) -> list[str]:
    problems: list[str] = []
    allowed = {str(n) for n in story.numbers()}
    if prev is not None and follow_up(story, prev):
        allowed.add(str(prev.count))
    for found in NUMBER.finditer(rest):
        number = found.group().replace(",", "")
        if number.endswith("%"):
            if number[:-1] != str(story.share):
                problems.append(f"{found.group()} is not a share of the story")
        elif number not in allowed:
            problems.append(f"{found.group()} is not a number of the story")
    return problems


def _words(rest: str, story: Story, prev: Prev | None) -> list[str]:
    problems: list[str] = []
    if "#" in rest or "\uff03" in rest:
        problems.append("it holds a hashtag the story does not give")
    if URL.search(SITE_DOMAIN.sub(" ", rest)) or SPOKEN_DOMAIN.search(rest):
        problems.append("it holds a link or a domain other than snowlightmap.com")
    rest = SITE_DOMAIN.sub(" ", rest)
    problems.extend(_numbers(rest, story, prev))
    problems.extend(_statuses(rest, story))
    if re.search(r"\b(most|mostly|half|statewide|every)\b", rest, re.IGNORECASE):
        problems.append('it says "most", "half", "statewide" or "every" of a share')
    if re.search(r"\ball\b", rest, re.IGNORECASE) and story.lead_count != story.total:
        problems.append('"all" where it is not true')
    days = {story.day_word} | ({"last night"} if follow_up(story, prev) else set())
    for found in DAY_WORD.finditer(rest):
        if " ".join(found.group().lower().split()) not in days:
            problems.append(f'"{found.group()}" is not the story\'s day')
    if MONTH_WORD.search(rest):
        problems.append("it holds a date the story does not give")
    problems.extend(f'"{found.group()}" names a cause' for found in CAUSE_WORD.finditer(rest))
    if BANNED.search(rest) or ALERT_NAMES.search(rest):
        problems.append("it reads like the weather service or an alert")
    problems.extend(f'"{found.group()}" is a forecast word' for found in FORECAST.finditer(rest))
    if BRANDS.search(rest) or OTHERS.search(rest):
        problems.append("it names another company or product")
    return problems


def check_alt(alt: str, story: Story) -> list[str]:
    """Why a storm card's alt text may not go out with ``story``: it does not name the place
    or say the lead status's count and the story's day, or it says a number, a day or a
    status the story does not have."""
    problems = [
        f"the alt text does not say {what}"
        for what, words in (
            ("the place", story.place),
            ("the report's number", f"{_n(story.lead_count)} "),
            ("the story's day", f"{story.day_word}, {day_words(story.day)}"),
        )
        if words not in alt
    ]
    rest = _strip(alt, story)
    problems += [f"the alt text: {why}" for why in _numbers(rest, story, None)]
    problems += [f"the alt text: {why}" for why in _statuses(rest, story)]
    problems += [
        f'the alt text says "{found.group()}", not the story\'s day'
        for found in DAY_WORD.finditer(rest)
        if found.group().lower() != story.day_word
    ]
    return problems

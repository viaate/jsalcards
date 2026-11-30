"""The words of a storm report (docs/social.md, "Storm reports (after the unlock)"): fixed
templates filled by code from a :class:`snowlight.social.storm.Story`, never by a model
(LR-SR5), in the plain voice of a weather office account (LR-SR15: the T1-T15 templates of
the storm-report voice guide), and the check that rebuilds the report from its story and
reads every word before it is sent.

A report is three lines: a plain headline of at most :data:`snowlight.social.storm.HOOK_WORDS`
words (the place and what happened, or ``[6:40 AM Update]`` and the place); the counts with
the real share "of the area's schools", the named public school districts, one plain action
and the state tag (``#INwx``; two when the story spans two states); and :data:`PLUG`. No
emoji, no exclamation mark, no all-caps word, no @, no cause, no forecast word and nothing
that reads as the weather service (LR-SR15). At most :data:`HARD` characters as X counts them
(LR-SR12). A morning report of the place our report named the evening before, with the same
lead status, is a follow-up (T13-T15) that says the evening's count; it posts only when the
count grew (:mod:`snowlight.social.post`).
"""

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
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
    HOOK_WORDS,
    KEPT_RUN,
    STATUS_WORDS,
    Named,
    Story,
    words,
    zone_short,
)

HARD: Final = 230
"""A report's most characters as X counts them, the domain as a link (LR-SR12)."""
SITE: Final = "snowlightmap.com"
PLUG: Final = "Map: snowlightmap.com"
"""Every report's last line (LR-SR15)."""
KEPT_NAMES: Final = 1
"""The names a report keeps before it drops its action to fit (LR-SR16 S-f: the plain
action stays while a name can go)."""


class Prev(BaseModel):
    """Our report of the same place the evening before (the same story day), as the store
    keeps it: its lead status, that status's count, the area's schools and its closings'
    time."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    lead: Literal[0, 1, 2]
    count: int = Field(ge=1)
    total: int = Field(ge=1)
    at: datetime


@dataclass(frozen=True, slots=True)
class Template:
    """One report shape: its headline, its numbers sentence, its plain action (or none) and
    whether it may carry the other statuses' counts ("Also 31 delayed.")."""

    head: str
    numbers: str
    action: str | None
    breakdown: bool = True
    short: str | None = None
    """A shorter twin of the headline, taken when ``head`` runs over
    :data:`snowlight.social.storm.HOOK_WORDS` words for the place (LR-SR16 round 3 SF-4)."""


CHECK: Final = "Check your district before heading out."
BUS: Final = "Check start times before the bus comes."
AGAIN: Final = "Check your district again before leaving."
HOURS: Final = "Check your district for start times."
MORNING_AFTER: Final = "Check again in the morning."

MORNING: Final[Mapping[int, tuple[Template, ...]]] = {
    0: (
        Template("{Area}: {n} {schools} closed", "That is {share}% {of}.", CHECK),
        Template(
            "[{time} Update] {Area} closings", "{n} {schools} closed so far, {share}% {of}.", CHECK
        ),
        Template("{Area}: {share}% closed", "{n} {schools} closed today.", CHECK),
    ),
    1: (
        Template("{Area}: {n} {schools} delayed", "That is {share}% {of}.", BUS),
        Template(
            "[{time} Update] Delays across {area}",
            "{tally_at}",
            AGAIN,
            breakdown=False,
            short="[{time}] {Area} delays",
        ),
        Template("{Area}: {share}% delayed", "{n} {schools} delayed today.", BUS),
    ),
    2: (
        Template(
            "Remote learning in {area} today",
            "{n} {schools} moved classes online, {share}% {of}.",
            HOURS,
        ),
        Template(
            "Class from home in {area}",
            "{n} {schools} are learning from home today, {share}% {of}.",
            HOURS,
        ),
        Template("{Area}: {n} {schools} remote", "That is {share}% {of}.", HOURS),
        Template("{Area}: {share}% remote", "{n} {schools} remote today.", HOURS),
    ),
}
"""T1, T2, T8-T10: a metro or state story of the morning, by its lead status."""
MOSTLY: Final = Template(
    "Mostly delays in {area} today", "{n} {schools} on a delayed start, {share}% {of}.", BUS
)
"""T7, only when the delays are more than half of the area's schools (so it reads true
whether "mostly" is read of the area's schools or of its closings and delays)."""
STATEWIDE: Final = Template(
    "School closings across {area} today", "{n} {schools} closed {wide}, {share}% {of}.", None
)
"""T3, a state story's closings ("statewide" only at the statewide share, LR-SR16 S-b;
"across <State>" at 8%)."""
EVENING: Final[Mapping[int, tuple[Template, ...]]] = {
    0: (
        Template(
            "{Area}: closings set for tomorrow",
            "{n} {schools} have announced they are closed tomorrow, {share}% {of}.",
            MORNING_AFTER,
        ),
        Template(
            "[{time}] {Area} closings for tomorrow",
            "{n} {schools} in {area} are closed tomorrow. That is {share}% {of}.",
            MORNING_AFTER,
        ),
        Template("{Area}: {n} {schools} closed tomorrow", "That is {share}% {of}.", MORNING_AFTER),
    ),
    1: (
        Template(
            "{Area}: delays set for tomorrow",
            "{n} {schools} have announced a delayed start tomorrow, {share}% {of}.",
            MORNING_AFTER,
        ),
        Template(
            "[{time}] {Area} delays for tomorrow",
            "{n} {schools} in {area} start late tomorrow. That is {share}% {of}.",
            MORNING_AFTER,
        ),
        Template("{Area}: {n} {schools} delayed tomorrow", "That is {share}% {of}.", MORNING_AFTER),
    ),
    2: (
        Template(
            "{Area}: remote learning tomorrow",
            "{n} {schools} have announced remote learning tomorrow, {share}% {of}.",
            MORNING_AFTER,
        ),
        Template(
            "[{time}] {Area}: remote tomorrow",
            "{n} {schools} in {area} learn from home tomorrow. That is {share}% {of}.",
            MORNING_AFTER,
        ),
        Template("{Area}: {n} {schools} remote tomorrow", "That is {share}% {of}.", MORNING_AFTER),
    ),
}
"""T11, T12: the closings already in for tomorrow (LR-SR10), by the lead status."""
DISTRICT: Final[Mapping[int, tuple[Template, ...]]] = {
    0: (
        Template("{Area} {is} closed {day}", "All {n} of {its} schools are closed.", None),
        Template("{Area} {closes} {day}", "Every one of {its} {n} schools is closed {day}.", None),
    ),
    1: (
        Template(
            "{Area} {is} delayed {day}", "All {n} of {its} schools are on a delayed start.", None
        ),
        Template(
            "Delayed start for {Area} {day}", "All {n} of {its} schools start late {day}.", None
        ),
        Template("{Area} delayed {day}", "All {n} of {its} schools start late.", None),
    ),
    2: (
        Template(
            "{Area} {goes} remote {day}", "All {n} of {its} schools move classes online.", None
        ),
        Template(
            "Remote learning for {Area} {day}",
            "All {n} of {its} schools learn from home {day}.",
            None,
        ),
        Template("{Area}: remote {day}", "All {n} of {its} schools learn from home.", None),
    ),
}
"""T5, T6 (without the area's others): a district whose every school has one status; a
district written "<Name> schools" (:func:`snowlight.social.storm.school_worded`) takes the
plural ("Boston schools are closed today. All 108 of their schools are closed.")."""
NOUN: Final[Mapping[int, str]] = {0: "Closings", 1: "Delays", 2: "Remote days"}
FOLLOW: Final = (
    Template(
        "{Noun} keep coming in {area}",
        "Now {n} {schools} {lead}, up from {prev} at {prev_time}. That is {share}% {of}.",
        None,
    ),
    Template(
        "[{time} Update] {Area}: {share}% {lead}",
        "{n} {schools} {lead}, {new} more since {prev_time}.",
        None,
    ),
    Template(
        "{Area}: {n} {schools} {lead}",
        "That is {share}% {of}, up from {prev} at {prev_time}.",
        None,
    ),
    Template(
        "{Area}: {share}% {lead}", "{n} {schools} {lead}, up from {prev} at {prev_time}.", None
    ),
)
"""T13, T14 (and T1's shape for the longest places): a follow-up of our report of the
evening before, when its count grew."""
HALF: Final = Template(
    "Over half of {area_schools} closed",
    "{n} {schools} closed, {share}% {of}.",
    None,
    short="Over half of {bare_schools} closed",
)
"""T15: a follow-up whose closings went from half or less to over half."""
NAMES: Final[Mapping[int, str]] = {
    0: "Closed include {names}.",
    1: "Delays include {names}.",
    2: "Remote learning includes {names}.",
}
TALLY: Final[Mapping[int, tuple[str, str]]] = {
    0: ("closing", "closings"),
    1: ("delay", "delays"),
    2: ("remote day", "remote days"),
}
"""Each status's noun, one and more (LR-SR16 S-c: "1 closing", never "1 closings")."""
BREAKDOWN: Final = "Also {rest}."

STATUS_WORD: Final = re.compile(
    r"\b(?P<closed>closed|closing|closings|closes|close)\b|\b(?P<delayed>delayed|delays|late)\b"
    r"|\b(?P<remote>remote|online|home)\b",
    re.IGNORECASE,
)
DAY_WORD: Final = re.compile(
    r"\b(today|tomorrow|tonight|this\s+morning|monday|tuesday|wednesday|thursday|friday"
    r"|saturday|sunday)\b",
    re.IGNORECASE,
)
CAUSE_WORD: Final = re.compile(
    r"\b(snow\w*|cold|ice|icy|winter|storms?|freezing|blizzards?|weather|flood\w*|fog)\b",
    re.IGNORECASE,
)
"""No report says a cause (the voice guide's templates say none: LR-SR15)."""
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
"""The zone marks a time carries when the story's schools span two zones (LR-SR16 S-d)."""
CAPS_OK: Final = frozenset({"AM", "PM"}) | ZONE_SHORT | ACRONYMS
"""The capital words a report may hold, names included (LR-SR16 F3)."""
STATEWIDE_WORD: Final = re.compile(r"\bstatewide\b", re.IGNORECASE)
NUMBER: Final = re.compile(r"(?<![\w])\d+(?:,\d{3})*(?:\.\d+)?%?")
DASHES: Final = re.compile("[\u2012-\u2015!\uff01]")


class NoFitError(ValueError):
    """The report does not fit in :data:`HARD` (never reached on the real areas: a test)."""


def _n(value: int) -> str:
    return f"{value:,}"


def clock(moment: datetime, zone: str, *, marked: bool = False) -> str:
    """``moment`` on ``zone``'s clock, as the guide writes a time ("6:40 AM"), with the
    zone's mark when ``marked`` ("6:40 AM ET": the story's schools keep two clocks)."""
    local = moment.astimezone(ZoneInfo(zone))
    noon = 12
    text = f"{local.hour % noon or noon}:{local.minute:02d} {'AM' if local.hour < noon else 'PM'}"
    mark = zone_short(moment, zone) if marked else ""
    return f"{text} {mark}" if mark else text


def prev_clock(story: Story, prev: Prev) -> str | None:
    """When the evening report was, as a morning report says it: "7:55 PM yesterday" (or
    "12:10 AM today" past midnight), never a bare time; ``None`` when the evening report is
    not of the night before the story's day (no follow-up then)."""
    local = prev.at.astimezone(ZoneInfo(story.zone)).date()
    when = clock(prev.at, story.zone, marked=story.zones > 1)
    if local == story.day:
        return f"{when} today"
    if local.toordinal() == story.day.toordinal() - 1:
        return f"{when} yesterday"
    return None


def _and(items: Sequence[str]) -> str:
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}"


def _place(story: Story) -> str:
    bare = story.where.removeprefix("the ")
    return bare[:1].upper() + bare[1:]


def counted(count: int, one: str, many: str) -> str:
    """ "1 school", "28 schools": the noun agrees with every count."""
    return f"{_n(count)} {one if count == 1 else many}"


def _tally(story: Story) -> str:
    order = [story.lead, *(status for status in range(3) if status != story.lead)]
    return _and([counted(story.counts[s], *TALLY[s]) for s in order if story.counts[s]])


def _fill(story: Story, prev: Prev | None) -> dict[str, str]:
    state = story.kind in {"s", "w"}
    plural = story.kind == "d" and story.where.endswith(" schools")
    fill = {
        "Area": _place(story),
        "area": story.where,
        "area_schools": f"{story.where} public schools" if state else f"{story.where}'s schools",
        "bare_schools": f"{story.where} public schools"
        if state
        else f"{story.where.removeprefix('the ')} schools",
        "is": "are" if plural else "is",
        "its": "their" if plural else "its",
        "closes": "close" if plural else "closes",
        "goes": "go" if plural else "goes",
        "schools": ("public school" if state else "school")
        + ("" if story.lead_count == 1 else "s"),
        "of": f"of all public schools in {story.where}" if state else "of the area's schools",
        "wide": "statewide" if story.kind == "w" else f"across {story.where}",
        "n": _n(story.lead_count),
        "share": str(story.share),
        "lead": story.lead_word,
        "Noun": NOUN[story.lead],
        "day": story.day_word,
        "time": clock(story.closings_at, story.zone, marked=story.zones > 1),
        "tally": _tally(story),
    }
    fill["tally_at"] = (
        f"{fill['tally']}, delays at {fill['share']}% {fill['of']}."
        if sum(1 for count in story.counts if count) > 1
        else f"{fill['n']} {fill['schools']} delayed so far, {fill['share']}% {fill['of']}."
    )  # "28 schools delayed so far", never "28 delays, delays at" (one status alone)
    when = prev_clock(story, prev) if prev is not None else None
    if prev is not None and when is not None:
        fill |= {
            "prev": _n(prev.count),
            "prev_time": when,
            "new": _n(story.lead_count - prev.count),
        }
    return fill


def follow_up(story: Story, prev: Prev | None) -> bool:
    """Whether ``prev`` makes the story a follow-up: a morning metro or state story whose
    lead status is the evening report's, with more schools (a district's count never grows),
    and the evening report was the night before the story's day."""
    return (
        prev is not None
        and prev_clock(story, prev) is not None
        and story.part == "m"
        and story.kind != "d"
        and prev.lead == story.lead
        and story.lead_count > prev.count
    )


def templates_of(story: Story, prev: Prev | None = None) -> tuple[Template, ...]:
    """The story's report shapes whose headline fits in
    :data:`snowlight.social.storm.HOOK_WORDS` words, in turn order."""
    lead = story.lead
    if follow_up(story, prev):
        assert prev is not None  # noqa: S101 - follow_up said so
        crossed = lead == 0 and story.most and 2 * prev.count <= prev.total
        shapes: tuple[Template, ...] = ((HALF,) if crossed else ()) + FOLLOW
    elif story.kind == "d":
        shapes = DISTRICT[lead]
    elif story.part == "e":
        shapes = EVENING[lead]
    else:
        shapes = MORNING[lead]
        if lead == 1 and story.most:
            shapes = (MOSTLY, *shapes)
        if lead == 0 and story.kind in {"s", "w"}:
            shapes = (*shapes, STATEWIDE)
    fill = _fill(story, prev)
    fitting: list[Template] = []
    for shape in shapes:
        if words(shape.head.format(**fill)) <= HOOK_WORDS:
            fitting.append(shape)
        elif shape.short is not None and words(shape.short.format(**fill)) <= HOOK_WORDS:
            fitting.append(replace(shape, head=shape.short, short=None))
    return tuple(fitting)


def turns(story: Story, prev: Prev | None = None) -> int:
    """How many wordings the story has (one a shape)."""
    return max(1, len(templates_of(story, prev)))


def names_of(story: Story) -> list[Named]:
    """The districts a report names, in order: the lead status's first, then the story's
    order (status, then most schools, then index); none in a district story (its name is
    the headline's)."""
    if story.kind == "d":
        return []
    return sorted(story.named, key=lambda district: district.status != story.lead)


def names_line(named: Sequence[Named]) -> str:
    """ "Closed include A and B. Delays include C.", each status where its first name is."""
    by: dict[int, list[str]] = {}
    for district in named:
        by.setdefault(district.status, []).append(district.name)
    return " ".join(NAMES[status].format(names=_and(names)) for status, names in by.items())


def breakdown_of(story: Story) -> str | None:
    """The other statuses with a count ("Also 31 delayed and 9 remote."), or ``None``."""
    rest = [
        f"{_n(count)} {STATUS_WORDS[status]}"
        for status, count in enumerate(story.counts)
        if count and status != story.lead
    ]
    return BREAKDOWN.format(rest=_and(rest)) if rest and story.kind != "d" else None


def x_weight(text: str) -> int:
    """The post's length as X counts it, the domain as a link."""
    return weight(SITE_DOMAIN.sub("x" * LINK_WEIGHT, text))


def _text(  # noqa: PLR0913, PLR0917 - one report's parts
    head: str,
    numbers: str,
    rest: str | None,
    names: Sequence[Named],
    action: str | None,
    tags: Sequence[str],
) -> str:
    body = [numbers, rest, names_line(names) if names else None, action, " ".join(tags)]
    return "\n".join([head, " ".join(part for part in body if part), PLUG])


def write(story: Story, turn: int, prev: Prev | None = None) -> str:
    """The report for ``turn`` (:func:`snowlight.social.store.Store.storm_turn`): shape
    ``turn mod S``, filled, with everything it can carry; over :data:`HARD`, it drops (in
    this order) the other statuses' counts, the names down to :data:`KEPT_NAMES`, the
    action, the last name, then the second tag (LR-SR16 S-f).

    Raises:
        NoFitError: it does not fit (or the story has no headline that fits its words).
    """
    shapes = templates_of(story, prev)
    if not shapes:
        raise NoFitError("no headline of the story's group is short enough")
    shape = shapes[turn % len(shapes)]
    fill = _fill(story, prev)
    head, numbers = shape.head.format(**fill), shape.numbers.format(**fill)
    rest = breakdown_of(story) if shape.breakdown else None
    names = names_of(story)
    action, tags = shape.action, list(story.tags)
    restored = False
    while True:
        text = _text(head, numbers, rest, names, action, tags)
        if x_weight(text) <= HARD:
            return text
        if rest is not None:
            rest = None
        elif len(names) > KEPT_NAMES:
            names.pop()
        elif action is not None:
            action = None
        elif names:
            names.pop()
            if not names and not restored:
                action, restored = shape.action, True  # the action alone may fit (SF-2)
        elif len(tags) > 1:
            tags.pop()
        else:
            raise NoFitError(f"the report does not fit in {HARD}")


def reports_of(story: Story, prev: Prev | None = None) -> tuple[str, ...]:
    """Every report the story gives, one a turn whose report fits."""
    out: list[str] = []
    for turn in range(turns(story, prev)):
        try:
            out.append(write(story, turn, prev))
        except NoFitError:
            continue
    return tuple(out)


def _strip(text: str, story: Story, prev: Prev | None) -> str:
    """The text with the story's district names, its place words, its tags, its clock times
    and the plug taken out (case aside), longest first, so a word check never reads a name
    ("Storm Lake ...") or a time as the report's own words."""
    fill = _fill(story, prev)
    times = {fill["time"], fill.get("prev_time", fill["time"])}
    taken = sorted(
        {district.name for district in story.named}
        | {story.where, fill["Area"], fill["area_schools"], *story.tags, *times, PLUG},
        key=len,
        reverse=True,
    )
    for piece in taken:
        text = re.sub(re.escape(piece), " ", text, flags=re.IGNORECASE)
    return text


def check(text: str, story: Story, prev: Prev | None = None) -> list[str]:
    """Why ``text`` may not go out as the report of ``story``; empty when it may. It must be
    one of the reports the story gives (:func:`reports_of`), and on its own: three lines, a
    headline of :data:`snowlight.social.storm.HOOK_WORDS` words or fewer, the story's tags
    (both, or the first) and no other hashtag, :data:`PLUG` last, X's count, no emoji, no @,
    no exclamation mark or long dash, no link but the site's. Then, with its names, place
    words, tags and times taken out: every number the story's and every % one of its shares,
    status and day words only where the story has them, "mostly" and "half" only where they
    are true, no all-caps word, no cause word, no forecast word and none of the weather
    service's or an outlet's words (LR-SR2, LR-SR15)."""
    problems: list[str] = []
    if text not in reports_of(story, prev):
        problems.append("it is not a report the story gives")
    lines = text.split("\n")
    if len(lines) != 3:  # noqa: PLR2004 - the headline, the body, the plug
        problems.append("it is not three lines")
    if words(lines[0]) > HOOK_WORDS:
        problems.append(f"its headline is over {HOOK_WORDS} words")
    if lines[-1] != PLUG:
        problems.append(f'its last line is not "{PLUG}"')
    hashtags = re.findall(r"[#\uff03]\w+", text)
    if hashtags not in (list(story.tags), list(story.tags[:1])):
        problems.append("its hashtags are not the story's state tags")
    if x_weight(text) > HARD:
        problems.append(f"it is over {HARD} characters as X counts them")
    if emoji_count(text):
        problems.append("it has an emoji")
    if "@" in text or "\uff20" in text or MENTION.search(text):
        problems.append("it holds an @")
    if DASHES.search(text):
        problems.append("it holds a long dash or an exclamation mark")
    own = {
        word
        for name in [district.name for district in story.named]
        + ([story.where] if story.kind == "d" else [])
        for word in CAPS.findall(name)
        if len(word) <= KEPT_RUN
    }
    problems.extend(
        f'"{found.group()}" is an all-caps word'
        for found in CAPS.finditer(text)
        if found.group() not in CAPS_OK | own
    )
    if not _names_place(lines[0], story):
        problems.append("its headline does not name the place")
    problems.extend(_words(_strip(text, story, prev), story, prev))
    return problems


def _names_place(head: str, story: Story) -> bool:
    """Whether the headline names the story's place (LR-SR16 S-e)."""
    return story.where.removeprefix("the ").lower() in head.lower()


def _words(rest: str, story: Story, prev: Prev | None) -> list[str]:  # noqa: PLR0912 - one rule a branch
    problems: list[str] = []
    if "#" in rest or "\uff03" in rest:
        problems.append("it holds a hashtag the story does not give")
    if URL.search(SITE_DOMAIN.sub(" ", rest)) or SPOKEN_DOMAIN.search(rest):
        problems.append("it holds a link or a domain other than snowlightmap.com")
    rest = SITE_DOMAIN.sub(" ", rest)
    allowed = {str(n) for n in story.numbers()}
    if prev is not None and follow_up(story, prev):
        allowed |= {str(prev.count), str(story.lead_count - prev.count)}
    for found in NUMBER.finditer(rest):
        number = found.group().replace(",", "")
        if number.endswith("%"):
            if number[:-1] != str(story.share):
                problems.append(f"{found.group()} is not a share of the story")
        elif number not in allowed:
            problems.append(f"{found.group()} is not a number of the story")
    for found in STATUS_WORD.finditer(rest):
        status = next(name for name in STATUS_WORDS if found.group(name))
        if not story.counts[STATUS_WORDS.index(status)]:
            problems.append(f'"{found.group()}" says a status no school of the story has')
    if re.search(r"\b(most|mostly|half)\b", rest, re.IGNORECASE) and not _over_half(story, rest):
        problems.append('"mostly" or "half" where it is not true')
    for found in DAY_WORD.finditer(rest):
        if found.group().lower() != story.day_word:
            problems.append(f'"{found.group()}" is not the story\'s day')
    if STATEWIDE_WORD.search(rest) and story.kind != "w":
        problems.append('"statewide" where the story is not of 20% of a state')
    problems.extend(f'"{found.group()}" names a cause' for found in CAUSE_WORD.finditer(rest))
    if BANNED.search(rest) or ALERT_NAMES.search(rest):
        problems.append("it reads like the weather service or an alert")
    problems.extend(f'"{found.group()}" is a forecast word' for found in FORECAST.finditer(rest))
    if BRANDS.search(rest) or OTHERS.search(rest):
        problems.append("it names another company or product")
    return problems


def _over_half(story: Story, rest: str) -> bool:
    """ "Mostly delays": the delays are over half the area's schools; "over half": the
    closings are."""
    if re.search(r"\bmostly\s+delays\b", rest, re.IGNORECASE):
        return story.lead == 1 and story.most
    return story.lead == 0 and story.most and re.search(r"\bmost\b", rest, re.I) is None


def check_alt(alt: str, story: Story) -> list[str]:
    """Why a storm card's alt text may not go out with ``story``: a day word not the story's,
    or a status word whose status has no count (its place and names taken out first)."""
    rest = _strip(alt, story, None)
    problems = [
        f'the alt text says "{found.group()}", not the story\'s day'
        for found in DAY_WORD.finditer(rest)
        if found.group().lower() != story.day_word
    ]
    for found in STATUS_WORD.finditer(rest):
        status = next(name for name in STATUS_WORDS if found.group(name))
        if not story.counts[STATUS_WORDS.index(status)]:
            problems.append(f'the alt text says "{found.group()}", a status the story lacks')
    if story.day_word not in rest.lower():
        problems.append("the alt text does not say the story's day")
    return problems

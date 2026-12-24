"""The words of a chance post (docs/social.md, "Chance posts"): one fixed layout filled by code
from a :class:`snowlight.social.chance.ChanceStory`, never by a model, the check that builds the
post again from its story and reads every word before it is sent, and the card's alt text.

Every post has the same shape as a closings post, with its own words::

    Fort Wayne area, Indiana: 64% chance of a snow day tomorrow

    • Most schools: 55% to 72%
    • Fort Wayne 61%, East Allen County 70%, Northwest Allen County 68%

    For Thu, Jan 7. Each district decides.
    Our estimate at 5:10 PM ET
    Map: snowlightmap.com
    #INwx #FortWayne #SnowDay

The number is the area's lower middle value, the range holds at least 80% of its schools, and
each district named stands with its own chance, whatever it is. It says whose number it is ("Our
estimate"), so nobody takes it for the district's or the weather service's. It never says a
school will close: no "will", "likely", "closed" or "up to", no amount, road or cause. No emoji,
no exclamation mark, no @. At most :data:`snowlight.social.report.HARD` characters as X counts
them.
"""

import re
from collections.abc import Sequence
from typing import Final

from snowlight.social.chance import ChanceStory, District
from snowlight.social.report import (
    BANNED,
    BULLET,
    CAUSE_WORD,
    DASHES,
    DAY_WORD,
    FORECAST,
    HARD,
    HASHTAG,
    MONTH_WORD,
    NUMBER,
    PLUG,
    SNOW_TAG,
    STATUS_WORD,
    NoFitError,
    clock,
    counted,
    day_words,
    one_school,
    x_weight,
)
from snowlight.social.rules import (
    ALERT_NAMES,
    BRANDS,
    MENTION,
    OTHERS,
    SITE_DOMAIN,
    SPOKEN_DOMAIN,
    URL,
    emoji_count,
)
from snowlight.social.storm import DC, place_words

__all__ = [
    "HARD",
    "alt_text",
    "check",
    "check_alt",
    "estimate",
    "hashtags",
    "headline",
    "tomorrow",
    "write",
    "x_weight",
]

NO_SCHOOL_TAG: Final = "#NoSchool"
TAGS: Final = (3, 5)
"""The fewest and the most hashtags."""
NOT_OURS: Final = re.compile(
    r"\b(up\s+to|at\s+least|about|around|nearly|almost|over|under|cancel\w*|call(?:s|ed)?\s+off"
    r"|sure|certain(?:ly)?|guarantee\w*|definitely|average|\d{5})\b",
    re.IGNORECASE,
)
"""Words that would bend the number or make a promise of it, and a ZIP code's five digits."""


def headline(story: ChanceStory) -> str:
    """The first line: the place, the number and what it is the chance of."""
    return f"{story.place}: {story.chance}% chance of {story.outcome} tomorrow"


def tomorrow(story: ChanceStory) -> str:
    """The day as the card writes it: "Tomorrow (Thu, Jan 7)"."""
    return f"Tomorrow ({day_words(story.day)})"


def estimate(story: ChanceStory) -> str:
    """Whose number it is and when it was worked out: "Our estimate at 5:10 PM ET"."""
    return f"Our estimate at {clock(story.predictions_at, story.zone)}"


def spread_line(story: ChanceStory) -> str:
    """How the schools stand around the number: the range at least 80% of them are in, or one
    chance for most of them; a district's schools all share its own."""
    if story.kind == "d":
        return f"Same chance for all {counted(story.schools, 'school', 'schools')}"
    schools = "schools" if story.kind == "m" else "public schools"
    if story.low == story.high:
        return f"Same chance for most {schools}"
    return f"Most {schools}: {story.low}% to {story.high}%"


def names_line(named: Sequence[District]) -> str:
    """The districts named, each with its own chance: "Fort Wayne 61%, East Allen County 70%"."""
    return ", ".join(f"{district.name} {district.chance}%" for district in named)


def near_line(story: ChanceStory) -> str:
    """Where one district is, "In the Des Moines area", or "" when its own name says it."""
    if story.kind != "d" or story.city is None:
        return ""
    if story.named[0].name.lower() == story.city.lower():
        return ""
    return f"In the {place_words(story.city, story.state).removesuffix(f', {story.state}')}"


def decides(story: ChanceStory) -> str:
    """The day, and who decides: "For Thu, Jan 7. Each district decides."."""
    who = "The" if story.kind == "d" else "Each"
    return f"For {day_words(story.day)}. {who} district decides."


def hashtags(story: ChanceStory) -> tuple[str, ...]:
    """The story's tags, in order: its state's weather tag (two when it spans two states), its
    one district's own, its city's (or a state's name), and what the chance is of."""
    own = story.named[0].tag if story.kind == "d" else ""
    last = SNOW_TAG if story.weather == "snow" else NO_SCHOOL_TAG
    place = "" if own.lower() == story.place_tag.lower() else own
    return tuple(tag for tag in (*story.tags, place, story.place_tag, last) if tag)


def _text(story: ChanceStory, names: Sequence[District], near: str, tags: Sequence[str]) -> str:
    facts = [spread_line(story), *([names_line(names)] if names else []), *([near] if near else [])]
    body = "\n".join(BULLET + fact for fact in facts)
    end = "\n".join((decides(story), estimate(story), PLUG, " ".join(tags)))
    return f"{headline(story)}\n\n{body}\n\n{end}"


def write(story: ChanceStory) -> str:
    """The story's post. Over :data:`HARD` characters, names go one by one, then a second
    state's tag, or the "In the Des Moines area" of one district and then its own tag. The place,
    the number, the range, the day, who decides, the time and the map line never go.

    Raises:
        NoFitError: it does not fit.
    """
    names = [] if story.kind == "d" else list(story.named)
    near, tags = near_line(story), list(hashtags(story))
    while True:
        text = _text(story, names, near, tags)
        if x_weight(text) <= HARD:
            return text
        if names:
            names.pop()
        elif len(story.tags) > 1 and story.tags[1] in tags:
            tags.remove(story.tags[1])
        elif near:
            near = ""
        elif story.kind == "d" and story.named[0].tag in tags and len(tags) > TAGS[0]:
            tags.remove(story.named[0].tag)
        else:
            raise NoFitError(f"the post does not fit in {HARD}")


def _strip(text: str, story: ChanceStory) -> str:
    """The text with the story's own names, place, tags, day, time and the layout's fixed words
    taken out, longest first, so a word check never reads a name ("Storm Lake") as the post's
    own word."""
    taken = {
        headline(story).removeprefix(f"{story.place}: ").removeprefix(f"{story.chance}% "),
        *(district.name for district in story.named),
        story.place,
        near_line(story),
        decides(story),
        estimate(story),
        tomorrow(story),
        f"tomorrow, {day_words(story.day)}",
        PLUG,
        "Same chance for",
        *hashtags(story),
    }
    for piece in sorted(taken - {""}, key=len, reverse=True):
        edge = r"(?!\w)" if piece.startswith("#") else ""
        text = re.sub(re.escape(piece) + edge, " ", text)
    return text


def _shape(text: str, story: ChanceStory) -> list[str]:
    """What is wrong with the post's lines: the first line, the facts, the four last lines."""
    problems: list[str] = []
    parts = text.split("\n\n")
    if len(parts) != 3:  # noqa: PLR2004 - the first line, the facts, the end
        problems.append("it is not a first line, the facts and the end")
    if parts[0] != headline(story):
        problems.append("its first line is not the place, the number and the day")
    facts = parts[1].split("\n") if len(parts) > 1 else []
    if any(not line.startswith(BULLET) for line in facts):
        problems.append("a fact is not a line of its own")
    if BULLET + spread_line(story) not in facts:
        problems.append("it does not say how the schools stand around the number")
    end = parts[-1].split("\n")
    if end[:3] != [decides(story), estimate(story), PLUG]:
        problems.append("it does not say the day, who decides, whose number it is and the map")
    found = HASHTAG.findall(text)
    mine = hashtags(story)
    may_go = {*story.tags[1:], *([story.named[0].tag] if story.kind == "d" else [])}
    if (
        end[-1] != " ".join(found)
        or not TAGS[0] <= len(found) <= TAGS[1]
        or found != [tag for tag in mine if tag in found]
        or any(tag not in found and tag not in may_go for tag in mine)
    ):
        problems.append("its last line is not the story's tags")
    return problems


def _numbers(rest: str, story: ChanceStory) -> list[str]:
    """The numbers that are none of the story's: a percent is its number, an end of its range or
    a named district's; the one other number is a district's count of schools."""
    chances = {story.chance, story.low, story.high, *(district.chance for district in story.named)}
    allowed = {f"{chance}%" for chance in chances}
    if story.kind == "d":
        allowed.add(f"{story.schools:,}")
    return [
        f"{found.group()} is not a number of the story"
        for found in NUMBER.finditer(rest)
        if found.group() not in allowed
    ]


def _words(rest: str) -> list[str]:
    """The words no post may hold, read apart from the layout's own."""
    problems: list[str] = []
    if "#" in rest or "\uff03" in rest:
        problems.append("it holds a hashtag the story does not give")
    if URL.search(SITE_DOMAIN.sub(" ", rest)) or SPOKEN_DOMAIN.search(rest):
        problems.append("it holds a link or a domain other than snowlightmap.com")
    rest = SITE_DOMAIN.sub(" ", rest)
    if BANNED.search(rest) or ALERT_NAMES.search(rest):
        problems.append("it reads like the weather service or an alert")
    for pattern, what in (
        (FORECAST, "is a forecast word"),
        (CAUSE_WORD, "names a cause"),
        (STATUS_WORD, "says what a school did"),
        (NOT_OURS, "bends the number, or promises"),
        (DAY_WORD, "is not the story's day"),
        (MONTH_WORD, "is not the story's day"),
    ):
        problems.extend(f'"{found.group()}" {what}' for found in pattern.finditer(rest))
    if BRANDS.search(rest) or OTHERS.search(rest):
        problems.append("it names another company or product")
    return problems


def _marks(text: str) -> list[str]:
    problems: list[str] = []
    if emoji_count(text):
        problems.append("it has an emoji")
    if "@" in text or "\uff20" in text or MENTION.search(text):
        problems.append("it holds an @")
    if DASHES.search(text):
        problems.append("it holds a long dash or an exclamation mark")
    return problems


def check(text: str, story: ChanceStory) -> list[str]:
    """Why ``text`` may not go out as the post of ``story``; empty when it may. It must be the
    post the story gives (:func:`write`), and on its own: its lines in their places, X's count,
    no emoji, no @, no long dash or exclamation mark, no link but the site's, no district whose
    name reads as one school's. Then, with its names, place, tags and day taken out: every percent
    the story's, no other number but a district's count of schools, no word of the weather
    service, no amount, road or cause, no "will", "likely", "closed" or "up to", and no ZIP code."""
    problems: list[str] = []
    try:
        mine: str | None = write(story)
    except NoFitError:
        mine = None
    if text != mine:
        problems.append("it is not the post the story gives")
    problems.extend(_shape(text, story))
    if x_weight(text) > HARD:
        problems.append(f"it is over {HARD} characters as X counts them")
    problems.extend(_marks(text))
    problems.extend(one_school([district.name for district in story.named]))
    rest = _strip(text, story)
    problems.extend(_numbers(rest, story))
    problems.extend(_words(rest))
    return problems


def alt_text(story: ChanceStory, *, announced: bool | None = None) -> str:
    """A chance card's alt text: the place, the number, the day, whose number it is, and what the
    lights are: brighter ones only where the post gives a range. ``announced``: whether the
    picture shows a school that already announced (the story's own ones when not given)."""
    whose = {
        "d": "district's schools",
        "m": "area's public schools",
        "s": "city's public schools" if story.state == DC else "state's public schools",
    }[story.kind]
    brighter = "" if story.low == story.high else ", brighter where the chance is higher"
    lights = f"The {whose} glow{brighter}."
    shown = story.announced > 0 if announced is None else announced
    white = " Schools that already announced have a white center." if shown else ""
    return (
        f"Snowlight map of {story.place}: {story.chance}% chance of {story.outcome} tomorrow, "
        f"{day_words(story.day)}. {estimate(story)}. {lights}{white}"
    )


def check_alt(alt: str, story: ChanceStory) -> list[str]:
    """Why a chance card's alt text may not go out with ``story``: it is not the one the story
    gives, with or without the line on schools that already announced."""
    if alt in {alt_text(story, announced=True), alt_text(story, announced=False)}:
        return []
    return ["the alt text is not the story's"]

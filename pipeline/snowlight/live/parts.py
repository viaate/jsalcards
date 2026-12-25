"""The part of a district a row's NAME says beside the district's name.

A list may give one part of a district its own row: ``"Foxmere School District 4K"``,
``"Foxmere Schools (High School)"``, ``"Foxmere SD - Early Learning"``, ``"K-5 Foxmere"``. The
matcher reads each as the district, so the resolver asks here (:func:`name_part`) before such
a row lights the district's schools.

Only words said apart from the district's name count: a bracket, a part of the name between
dashes or commas, or a pre-K program or a grade band at either end of one. Real districts are
named Elementary, High, Academy and Center, so those words count in no other place, and none
count that the matched record's own name holds. Grades that take in every school of the
district name all of it: ``"(K-12)"``, or ``"(K-8)"`` for an elementary district.
"""

import re
from collections.abc import Iterable, Iterator
from enum import StrEnum
from typing import Final, NamedTuple

from snowlight.replays.build import DASHES

type Span = tuple[int, int]
"""A lowest and a highest grade: 0 is kindergarten and anything before it."""


class NamePart(StrEnum):
    """What part of a district a row's name says it is about."""

    PROGRAM = "program"
    """The pre-K program, which keeps its own hours: such a row says nothing of the schools."""
    GRADES = "grades"
    """Some of the district's grades: such a row stands against the district's own."""


TOP_GRADE: Final = 12
_PRE_K: Final = (
    r"pre[\s-]?k(?:indergarten)?|pre[\s-]?schools?|early[\s-]childhood|early[\s-]learning|"
    r"[345]-?k|k[345]"
)
_BAND: Final = (
    r"(?:pre-?k|pk|[34]k|tk|k)\s?-\s?(?:k|\d{1,2})|"
    r"(?:[5-9]|10)(?:th)?\s?-\s?(?:8|9|12)(?:th)?"
)
"""Grades in digits alone count from 5 up to 8, 9 or 12: ``"02-3"`` ends a South Dakota
district's name, and ``"1-5"`` may be a date."""
_LEVELS: Final[tuple[tuple[str, Span], ...]] = (
    (r"kindergarten", (0, 0)),
    (r"elementary|elem|primary|grade\s+school", (0, 8)),
    (r"(?:junior|jr)\.?\s+high|middle|intermediate|junior|jr|ms", (3, 9)),
    (r"(?:(?:senior|sr)\.?\s+)?high|senior|sr|hs", (7, TOP_GRADE)),
    (r"secondary", (5, TOP_GRADE)),
)
"""Level words, and the grades a district may run and still be all of that level."""
_WORD: Final = re.compile(
    r"[\s/&,.+-]*(?:"
    rf"(?P<band>{_BAND})|(?P<program>{_PRE_K}|[345]\s?k|pk)|"
    + "|".join(rf"(?P<level{i}>{words})" for i, (words, _) in enumerate(_LEVELS))
    + r"|(?P<filler>and|only|programs?|classes|students|centers?|schools?|grades?|gr|am|pm)"
    r")(?![^\W_])\.?"
)
_FILLERS: Final = r"(?:\s+(?:only|programs?|classes|students|centers?|schools?))*"
_RUN: Final = rf"(?:{_BAND}|{_PRE_K})(?:\s?[-/&]\s?(?:{_BAND}|{_PRE_K}))*"
_AT_THE_END: Final = re.compile(rf"\s(?P<part>{_RUN}{_FILLERS})$")
_AT_THE_START: Final = re.compile(rf"^(?P<part>{_RUN}|[345]\sk)\s")
_BRACKET: Final = re.compile(r"\(([^()]*)\)")
_BETWEEN: Final = re.compile(r"\s+[-|/]+\s+|\s*[:;,|]\s*")
_TOKEN: Final = re.compile(r"[a-z]+|\d+")
_MISSISSIPPI: Final = "ms"


class _Said(NamedTuple):
    """The grades some words name; ``None`` when they name the pre-K program alone."""

    span: Span | None


def grades_of(low: str | None, high: str | None) -> Span | None:
    """The grades a school runs, from the directory's codes; ``None`` when it gives none."""
    known = [_grade(code) for code in (low, high) if code is not None]
    grades = [grade for grade in known if grade is not None]
    return (min(grades), max(grades)) if grades else None


def _grade(code: str) -> int | None:
    folded = code.casefold()
    if folded.isdigit():
        return min(int(folded), TOP_GRADE)
    return 0 if folded in {"pk", "kg", "tk", "t1", "k"} else None


def name_part(name: str, record: str | None, schools: Iterable[Span | None]) -> NamePart | None:
    """The part of its district a row's ``name`` says, or ``None`` when it names all of it.

    ``record`` is the name of the record the match chose and ``schools`` the grades of the
    schools the row would light.
    """
    text = " ".join(name.translate(DASHES).casefold().split())
    own = _tokens(record or "")
    spans = [span for span in schools if span is not None]
    for part in _apart(text):
        said = _read(part)
        if said is None or _tokens(part) in own:
            continue
        if said.span is None:
            return NamePart.PROGRAM
        low, high = said.span
        whole = (low, high) == (0, TOP_GRADE)
        if not whole and not (
            spans and all(low <= first and last <= high for first, last in spans)
        ):
            return NamePart.GRADES
    return None


def _tokens(text: str) -> str:
    """The words and numbers of ``text``, spaced, a number without its leading zeros."""
    found = _TOKEN.findall(text.translate(DASHES).casefold())
    return f" {' '.join(token.lstrip('0') or token for token in found)} "


def _apart(text: str) -> Iterator[str]:
    """The words of a folded name that stand apart from a district's name in it."""
    yield from _BRACKET.findall(text)
    for piece in _BETWEEN.split(_BRACKET.sub(" ", text)):
        words = piece.strip(" .-")
        yield words
        for found in (_AT_THE_END.search(words), _AT_THE_START.search(words)):
            if found is not None:
                yield found["part"]


def _read(part: str) -> _Said | None:
    """The grades ``part`` names, or ``None`` when it says anything but grades or a program."""
    words = part.strip()
    at = 0
    program = after_program = False
    spans: list[Span] = []
    said: list[str] = []
    while at < len(words):
        found = _WORD.match(words, at)
        if found is None:
            return None
        at = found.end()
        kind = found.lastgroup or ""
        if kind == "band":
            spans.append(_band(found["band"]))
        elif kind == "program":
            program = True
        elif kind != "filler":
            low, high = _LEVELS[int(kind.removeprefix("level"))][1]
            # "PreK-High School" runs from the program up to the level; "PreK & High School" not
            runs_up = after_program and "-" in found[0][: found.start(kind) - found.start()]
            spans.append((0 if runs_up else low, high))
        after_program = kind == "program"
        if kind != "filler":
            said.append(found[kind])
    if said == [_MISSISSIPPI] or not said:  # "(MS)" is a state as much as middle schools
        return None
    if not spans:
        return _Said(None) if program else None
    return _Said((min(low for low, _ in spans), max(high for _, high in spans)))


def _band(text: str) -> Span:
    low, high = (end.strip().removesuffix("th") for end in text.rsplit("-", 1))
    return (int(low) if low.isdigit() else 0, int(high) if high.isdigit() else 0)

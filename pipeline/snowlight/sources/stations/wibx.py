"""WIBX 950 (Utica, New York): its closings sheet, a Google Sheet the station types by hand.

The station's page (``https://wibx950.com/school-closings/``, a Townsquare Media radio
station's) frames a Google Sheet that is published to the web. The live poller reads the same
sheet's CSV output (``/pub?gid=0&single=true&output=csv``). Its form, read 2026-12-25 with four
districts on it (the day and the name here are made up)::

    1/12/27,,
    SCHOOL,STATUS,Notes
    SYNTHETIC Alder,"2 Hour Delay, No AM BOCES",
    ,,

The first cell is the day the sheet is for, the second line its header, and each line after it
one district, down to a hundred blank ones.

**The sheet stays up.** The one read, for December 21, still stood on December 24 and 25.
A bare "Closed" on it says nothing of the day it is read on, so every row is a row of the day at
the top and of no other: ``raw_extra["closure_date"]`` holds it, the live reader lights that day
alone (:data:`snowlight.live.provenance.BOARD_ROW_DATES`), and the day is written before the
status ("Tuesday, January 12, 2027: Closed"), as the status reader would else take a bare
"Closed" typed in the evening for the next day's.

Each row keeps the status as it is typed (``status``) and its Notes (``note``, when there are
any), which the reader is given right after it, as on every list: "Closed" with "elementary
only" beside it is no closing of the district.

**"No AM BOCES".** BOCES is the region's vocational center, a school of its own that several
districts send students to. That it has no session says nothing of the district's own day, which
is delayed or closed as the rest of the cell says. The status reader holds a row with such words
as one about part of a program, and lets it stand against every other list's word for the
district. So those words, and no others, are taken out of what it reads, from either cell, and
are kept (``boces``). A pre-K or a breakfast that is not held is read here as on every list.

Anything else raises :class:`~snowlight.sources.stations.model.ShapeError`, which names none of
the sheet's words:

* no day at the top, two, one that is not written ``1/12/27`` or ``1/12/2027``, one that is not
  in the calendar, or anything beside it in its line;
* a second line that is not exactly the header;
* a line further down that is a day or a header again: which rows are whose is then not said.

The day and the header with no district under them are the empty state. A sheet in the middle of
being typed may hold a new day above the old rows; nothing on it says so, and for that its rows
light nothing yet (:data:`snowlight.live.provenance.NOT_YET_LIT`).
"""

import re
from datetime import date
from typing import Final

from snowlight.sources.stations.gap_markup import clip, csv_rows, html_text
from snowlight.sources.stations.model import JsonScalar, Listing, ParsedRow, ShapeError
from snowlight.sources.stations.regional import for_day, listing, row

VARIANT: Final = "wibx-sheet"
HEADER: Final = ["SCHOOL", "STATUS", "Notes"]
_DAY: Final = re.compile(r"(\d{1,2})/(\d{1,2})/(?:20)?(\d{2})")
_DAY_WORD: Final = re.compile(
    r"(?:today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b.*", re.IGNORECASE
)
_NO_BOCES: Final = re.compile(
    r"(?:^|[\s,;./(&-]+)(?:(?:and|with) )?"
    r"(no (?:(?:am|pm|a\.m\.|p\.m\.|morning|afternoon) )?boces)"
    r"(?:\s*$|\s*[,;./)-]+\s*)",
    re.IGNORECASE,
)
"""A whole clause that says BOCES has no session, with the marks around it."""


def _day(rows: list[list[str]]) -> date:
    """The one day the sheet is for, from its first line."""
    first, *beside = rows[0]
    said = _DAY.fullmatch(first)
    if said is None or any(beside):
        raise ShapeError("the sheet names no one day at its top")
    month, day, year = (int(number) for number in said.groups())
    try:
        return date(2000 + year, month, day)
    except ValueError as error:
        raise ShapeError("the sheet's day is no day of the calendar") from error


def _names_a_day(cells: list[str]) -> bool:
    """Whether a line further down begins another day's rows: a date, a day's name alone in its
    line, or the header again."""
    name, *beside = cells
    return (
        cells == HEADER
        or _DAY.fullmatch(name) is not None
        or (not any(beside) and _DAY_WORD.fullmatch(name) is not None)
    )


def _without_boces(text: str) -> tuple[str, str]:
    """A cell without its words that BOCES has no session, and those words."""
    found = _NO_BOCES.search(text)
    if found is None:
        return text, ""
    return f"{text[: found.start()]}, {text[found.end() :]}".strip(" ,"), found[1]


def _district(cells: list[str], day: date) -> ParsedRow | None:
    name, typed, note = (clip(cell) for cell in cells)
    status, beside = _without_boces(typed)
    note, noted = _without_boces(note)
    extra: dict[str, JsonScalar] = {
        "closure_date": day.isoformat(),
        **{key: text for key, text in (("status", typed), ("note", note)) if text},
    }
    if beside or noted:
        extra["boces"] = beside or noted
    if status:
        status = for_day(day, status)
    return row(name, status, None, extra)


def parse(body: bytes) -> Listing:
    """Read WIBX's sheet: its rows, each for the day at the top.

    Raises:
        ShapeError: the sheet is in any other form (see the module).
    """
    rows = csv_rows(html_text(body))
    day = _day(rows)
    if rows[1:2] != [HEADER]:
        raise ShapeError("the sheet's second line is not the header this code knows")
    typed = [cells for cells in rows[2:] if any(cells)]
    if any(_names_a_day(cells) for cells in typed):
        raise ShapeError("the sheet names another day further down")
    found = [_district(cells, day) for cells in typed]
    kept = [one for one in found if one is not None]
    return listing(VARIANT, kept, skipped=len(found) - len(kept))

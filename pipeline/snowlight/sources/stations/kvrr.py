"""KVRR (Fargo and Grand Forks): its report of school closings, a published Google document.

The station's page (``https://www.kvrr.com/weather/school-closings/``) frames a Google
document that a program of the station's writes again through the day. Its whole text, both
times it was read (2026-12-24, in the morning and at 5:39 PM in Fargo), after a picture::

    Report of School Standings Generated on
    Thursday December 24 2026 17:38:06
    Standings for the day will be removed after 4:00 p.m.
    New standings for tomorrow will start to be posted today after 5:00 p.m.
    Tomorrow's School Closings or Delays:
    No announcements at this time.

**No document with a closing in it has been seen**, so how one writes a school is not known
and is not guessed. Until a first one was read by a person and its row form is added here, this
adapter gives no rows at all:

* the text above, whole, with nothing before, between or after it, is an empty list;
* anything else under the heading (another sentence, a row, a table, a picture, a second
  heading) raises :class:`~snowlight.sources.stations.model.ShapeError` that starts with
  :data:`~snowlight.sources.stations.model.FIRST_FILLED`, which opens an alert of its own
  (:mod:`snowlight.live.health`). It names the day the list is for, and none of its words;
* so does, without that word, a document with no such title, time or heading, with other
  text above the heading, or with nothing under it.

**When it was made** is in the station's own time (:data:`FARGO`), and is the listing's
``list_updated_at``. An adapter is not given the time of the read, so the day the document must
be of, the day it is read, is held in :mod:`snowlight.sources.stations.fetch`
(:data:`~snowlight.sources.stations.fetch.DAY_PLATFORMS`).

**The day it is for** is its heading's: today's is the day it was made, tomorrow's the day
after (:func:`standings`). A heading that names a weekday, or no day, is not known.
"""

import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Final
from zoneinfo import ZoneInfo

from selectolax.parser import HTMLParser, Node

from snowlight.sources.stations.model import FIRST_FILLED, Listing, ShapeError
from snowlight.sources.stations.regional import html_text, listing, node_text

VARIANT: Final = "kvrr-standings"
FARGO: Final = ZoneInfo("America/Chicago")
TITLE: Final = "Report of School Standings Generated on"
NOTES: Final = (
    "Standings for the day will be removed after 4:00 p.m."
    " New standings for tomorrow will start to be posted today after 5:00 p.m."
)
"""The two sentences between the document's time and its heading."""
HEADINGS: Final = {
    "Today's School Closings or Delays:": 0,
    "Tomorrow's School Closings or Delays:": 1,
}
"""Each heading, and how many days after the document was made its list is for."""
NOTHING: Final = "No announcements at this time."
_MADE: Final = re.compile(r"[A-Z][a-z]+ [A-Z][a-z]+ \d{1,2} \d{4} \d{2}:\d{2}:\d{2}(?= )")
_PICTURES: Final = frozenset({"canvas", "embed", "iframe", "img", "object", "svg", "video"})


@dataclass(frozen=True, slots=True)
class Standings:
    """One document: when it was made, in Fargo's time, and the day its list is for."""

    made: datetime
    day: date


def _made(words: str) -> datetime:
    """The time the document gives itself: "Thursday December 24 2026 17:38:06".

    Raises:
        ShapeError: it is no time, or its weekday is not its date's.
    """
    try:
        made = datetime.strptime(words, "%A %B %d %Y %H:%M:%S").replace(tzinfo=FARGO)
    except ValueError as error:
        raise ShapeError("the document does not say when it was made") from error
    weekday = words.partition(" ")[0]
    if f"{made:%A}" != weekday:
        raise ShapeError(f"the document was made on {made.date()}, which is no {weekday}")
    return made


def _draws(content: Node) -> bool:
    """Whether a picture stands below the document's first words (the logo is above them)."""
    begun = False
    for node in content.traverse(include_text=True):
        if node.tag == "-text":
            begun = begun or bool(node_text(node))
        elif begun and node.tag in _PICTURES:
            return True
    return False


def standings(body: bytes) -> Standings:
    """Read the empty document: its time and the day it is for.

    Raises:
        ShapeError: it is in any other form, a filled one among them (see the module).
    """
    contents = HTMLParser(html_text(body)).css("div.doc-content")
    if len(contents) != 1:
        raise ShapeError("the body holds no document, or more than one")
    text = node_text(contents[0])
    if not text.startswith(TITLE):
        raise ShapeError("the document does not begin with its title")
    rest = text.removeprefix(TITLE).lstrip()
    said = _MADE.match(rest)
    if said is None:
        raise ShapeError("the document does not say when it was made")
    made = _made(said.group())
    rest = rest[said.end() :].lstrip()
    found = [(rest.find(heading), heading) for heading in HEADINGS if heading in rest]
    if not found:
        raise ShapeError("the document has no heading this code knows")
    at, heading = min(found)
    if rest[:at].rstrip() != NOTES:
        raise ShapeError("the document has text above its heading that this code does not know")
    day = made.date() + timedelta(days=HEADINGS[heading])
    under = rest[at + len(heading) :].lstrip()
    if under == NOTHING and not _draws(contents[0]):
        return Standings(made, day)
    if not under and not _draws(contents[0]):
        raise ShapeError("nothing stands under its heading, not even that there is nothing")
    raise ShapeError(
        f"{FIRST_FILLED}, for {day}: a person reads it, and the form of its rows is added"
    )


def parse(body: bytes) -> Listing:
    """Read KVRR's document: an empty list, or nothing that is known (see the module).

    Raises:
        ShapeError: the document says anything but that there is nothing.
    """
    made = standings(body).made.astimezone(UTC)
    return listing(VARIANT, []).model_copy(update={"list_updated_at": made})

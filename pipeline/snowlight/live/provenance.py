"""Where a published status came from: its source type, and one private line per status.

Every registry platform has a :class:`SourceType` (:data:`PLATFORM_TYPES`); a
platform without one fails the tests, so a new platform is classified before its
rows can light anything. The type is kept per status in the private provenance
lines and never published (spec D11).

A board platform (a state or county status board) can keep a stale layer up for
days, so a board row lights a day only when its own date field says that day
(:data:`BOARD_ROW_DATES`), or, on a board with no row date, when it carries a row
stamp from the last 18 hours (:mod:`snowlight.live.resolve`, guard G5). A list of
another type that files each row under a day is held to that day in the same way.
"""

from collections.abc import Mapping
from datetime import time
from enum import StrEnum
from typing import Final

from snowlight.output import JSONValue


class SourceType(StrEnum):
    """What kind of list a source is."""

    BROADCASTER_LIST = "broadcaster_list"
    AGGREGATOR_LIST = "aggregator_list"
    STATE_BOARD = "state_board"
    COUNTY_OFFICE = "county_office"
    DISTRICT_SITE = "district_site"
    """Reserved: a district's own site or banner; its rows are not read in S8."""
    ADMIN = "admin"
    """The site's admin, by hand (accounts spec C): no registry platform has it."""


_BROADCASTERS: Final = (
    "abc-owned",
    "allen",
    "blox",
    "cbs-owned",
    "cowles",
    "cox",
    "fox-owned",
    "graham",
    "gray",
    "hearst",
    "heritage",
    "hubbard",
    "kvrr",
    "lockwood",
    "nbc-owned",
    "ncpr",
    "news12",
    "nexstar",
    "nexstar-typed",
    "npg",
    "npg-articles",
    "radio",
    "scripps",
    "scripps-typed",
    "sinclair",
    "spectrum",
    "station-articles",
    "tegna",
    "townsquare",
    "whdh",
    "wibx",
    "wral",
    "wtop",
)
_AGGREGATORS: Final = ("ecc", "eventdelay", "flashalert", "riba", "weatherthreat")
_STATE_BOARDS: Final = ("alsde", "delaware", "gohsep", "scdoe", "wveis")
_COUNTY_OFFICES: Final = ("coesheet", "flathead", "hcoe", "santacruzcoe")
_DISTRICT_SITES: Final = (
    "apptegy",
    "apptegy-feed",
    "dadeschools",
    "district-homepage",
    "district-pages",
    "edlio",
    "finalsite",
    "nisd",
    "pasco",
    "schoolblocks",
    "sharpschool",
    "smartsites",
)

PLATFORM_TYPES: Final[Mapping[str, SourceType]] = {
    **dict.fromkeys(_BROADCASTERS, SourceType.BROADCASTER_LIST),
    **dict.fromkeys(_AGGREGATORS, SourceType.AGGREGATOR_LIST),
    **dict.fromkeys(_STATE_BOARDS, SourceType.STATE_BOARD),
    **dict.fromkeys(_COUNTY_OFFICES, SourceType.COUNTY_OFFICE),
    **dict.fromkeys(_DISTRICT_SITES, SourceType.DISTRICT_SITE),
}
"""Each registry platform's source type."""

BOARD_TYPES: Final = frozenset({SourceType.STATE_BOARD, SourceType.COUNTY_OFFICE})
"""The source types held to the board-date rule (G5)."""

BOARD_ROW_DATES: Final[Mapping[str, str]] = {
    "alsde": "closure_date",
    "eventdelay": "closure_date",
    "gohsep": "closure_date",
    "scdoe": "closure_date",
    "station-articles": "closure_date",
    "wibx": "closure_date",
    "wveis": "closure_date",
}
"""For each platform whose rows say which day they are for, the row field that holds it: a row
lights that day alone, and nothing when the field is empty or its words say another day. It is the
row's date also where the row carries a stamp of its own (South Carolina's reports say both the
day they are for and when they were made): the stamp then only says when it was posted. Most are
boards; WDEL's widget is a TV and radio market's list that files each closing under its day,
WIBX's sheet a radio station's with one day at its top, and a closings article names the day in the
sentence that closes the school."""

BOARD_ROW_DISTRICTS: Final[Mapping[str, str]] = {
    "alsde": "leaid",
    "gohsep": "leaid",
    "scdoe": "leaid",
}
"""For each board platform whose rows say which district they are about, the row field that
holds its NCES id. No school outside that district lights by the row, a row for one of the
district's schools (its ``all_schools`` is false) never lights the district, and a row whose
district the adapter does not know lights nothing."""

NO_REMOTE_WORD: Final = frozenset({"alsde"})
"""State boards whose list has no type for a day of learning at home: a system that has one
reports it as "Closed" and may say so in a comment. Its "Closed" says nothing against another
list's word that the school learns from home (:mod:`snowlight.live.merge`)."""

WHOLE_LISTS: Final = frozenset({"alsde", "gohsep", "scdoe"})
"""Platforms whose every good read is the whole record of the days it covers, today among them:
nothing ages off such a list during its day, as rows do off a TV list, so a row gone from it was
taken back or changed, and lights nothing from then on (:mod:`snowlight.live.merge`)."""

DAY_LISTS: Final = frozenset({"station-articles", "wibx", "wveis"})
"""Platforms whose list holds the announcements of one day at a time, all of them until it moves
to the next: a row gone from it while others of its day are still there was taken back, and
lights nothing from then on. Where its whole day is gone, :data:`MORNING_LISTS` asks when. A
closings article can hold two or three days, each whole, and is read the same way: a district no
longer closed in it while others still are was taken back."""

MORNING_LISTS: Final = frozenset({"eventdelay", "wibx", "wveis"})
"""Platforms whose list still shows a day's rows that morning, so one not seen there at
:data:`MORNING_KEPT` or later of its own day, and gone, was taken back, its whole day with it or
not. Gone later, the list may have moved on to the next day or been cleared, which says nothing
of the row, and it stays through its day as a TV list's row does. West Virginia's lists held
their own day at 8:56 AM (Feb 23, 2026) and 12:45 PM (Jan 29, 2026), and the earliest posting
seen for a next day is of 11:08 AM; WDEL's widget held its own at 12:46 PM (Jan 8, 2025), and
WIBX's sheet still held that of Dec 21, 2026 on Dec 24."""

NOT_YET_LIT: Final = frozenset({"wibx"})
"""Platforms that are read as any list while their rows light nothing and stand against nothing
(``excluded_platform``, :mod:`snowlight.live.resolve`), because how the list goes from one storm
to the next has not been seen and could show open schools as closed.

WIBX's sheet has its day in one cell, typed by hand. When the station types the new day before
it takes the last storm's rows away, every old row reads as one for the new day, and nothing on
the sheet tells that moment from a finished one. The sheet held rows of Dec 21, 2026 over the
winter break, and none has been read on its own day. Take it out of here once a day's change has
been seen from start to end and the reader waits out such a moment."""

NOT_YET_LIT_SOURCES: Final = frozenset({"station-articles-kmvt"})
"""Sources of a lit platform that are read and light nothing all the same, as the platforms of
:data:`NOT_YET_LIT` do, until enough of their own lists have been read right.

KMVT's closings stories (Twin Falls, Idaho): one of its own could be read, of Dec 4, 2026. A list is
lit when it was read right on three different days at least (KRGV's and KRIS's were)."""


def lights(source_id: str, platform: str) -> bool:
    """Whether a source's rows may light a school, once they are matched and believed."""
    return platform not in NOT_YET_LIT and source_id not in NOT_YET_LIT_SOURCES


MORNING_KEPT: Final = time(9)
"""The local time of its own day from which a row of :data:`MORNING_LISTS` is kept once seen."""


def source_type(platform: str) -> SourceType:
    """The source type of a registry platform.

    Raises:
        KeyError: the platform has not been classified.
    """
    return PLATFORM_TYPES[platform]


PROVENANCE_KEYS: Final = (
    "nces_id",
    "school",
    "day",
    "status",
    "reason",
    "source_type",
    "source_id",
    "row_key",
    "lo",
    "hi",
    "row_stamp",
    "f5_confidence",
    "f5_notes",
    "match_reason",
    "match_level",
    "target_level",
    "match_confidence",
    "derived_version",
    "generated_at",
    "present",
    "contributing",
    "announced_by",
)
"""The fields of one provenance line (spec 6.1): codes, ids and times, never raw text.

``match_level`` is the matcher's level for the row and ``target_level`` whether the
school is reached as itself (``school``) or through its district (``district``).
``derived_version`` is the version the winning row was derived under; ``present``
whether that row was still on its source's list; ``contributing`` every row that
said the same at the latest time, as ``[source_id, source_type, row_key]``; and
``announced_by`` the key of the row whose time shows as "Posted", if any."""


def provenance_line(fields: Mapping[str, JSONValue]) -> dict[str, JSONValue]:
    """One provenance line, with exactly :data:`PROVENANCE_KEYS` (plus ``sources``).

    Raises:
        ValueError: a field is missing or not one of the keys.
    """
    allowed = {*PROVENANCE_KEYS, "sources"}
    missing = [key for key in PROVENANCE_KEYS if key not in fields]
    extra = sorted(set(fields) - allowed)
    if missing or extra:
        raise ValueError(f"provenance fields: missing {missing}, unknown {extra}")
    return dict(fields)

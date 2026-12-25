"""Storm reports: the day's biggest closings story on the live map, found from the bytes the
page read (docs/social.md, "Storm reports (after the unlock)").

A dispatched social-post run with ``kind=storm`` renders with ``--storm``: :func:`framed` reads
the closings file the page read (fresh by the page's own rule, :data:`picture.FRESH`), the
directory the page read and the predictions file the page was served (each school's clock,
and the cause), and gives up to :data:`STORIES` stories (:class:`Story`) of different states,
the best first: a whole state, a metro area (every school within 25 miles of a city point), or
one public school district whose every school has one status. Each is the place that tells the
most families something true (:func:`_ranked`): a state before one of its small metros, a big
city before its whole state, a district that is nearly all of an area's closings before that
area. The post job takes the first one nothing holds back. Every count is of schools the
map lights on the day the post names (statuses closed, delayed and remote; early dismissals are
not counted), on each school's own clock: "today" between 05:30 and 09:30 on the area's
clock, "tomorrow" (the closings already in) between 19:00 and 21:30. Private schools count in
a metro and are never named; the only names are public school districts', short as
people say them (:func:`short_names`, :data:`KNOWN_AS`), New York City's numbered ones as one (no
school of any kind is named).

The post job rebuilds and checks every line from the story (:mod:`snowlight.social.report`)
and keeps the part rules, the caps and the duplicate guard (:mod:`snowlight.social.post`).
"""

import json
import math
import re
import unicodedata
from collections import Counter
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from fractions import Fraction
from pathlib import Path
from typing import Final, Literal
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt
from pydantic import BaseModel, ConfigDict, Field
from shapely.geometry import Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from snowlight.directory.points import NO_DISTRICT
from snowlight.social.picture import (
    FRESH,
    LEAD,
    STATES,
    Directory,
    PictureError,
    Zones,
    _rows,
    closings_read,
    map_day,
    predictions_fresh,
    school_zones,
)
from snowlight.social.rules import URL

RADIUS_MILES: Final = 25.0
EARTH_MILES: Final = 3958.8
"""The great-circle (haversine) radius a metro's schools lie within, and the Earth's."""
METRO_MIN_SCHOOLS: Final = 100
METRO_MIN_LIT: Final = 25
METRO_MIN_SHARE: Final = 10
"""A metro story: its lead status alone at 25 schools or more and 10% of the area's schools or
more (LR-SR16 S-a: the count and share a report prints are the ones that met the floor)."""
STATE_MIN_LIT: Final = 150
STATE_MIN_SHARE: Final = 5
SMALL_STATE_MIN_LIT: Final = 50
SMALL_STATE_MIN_SHARE: Final = 15
STATE_WIDE_SHARE: Final = 20
"""A state story: its lead status alone at 150 public schools or more and 5% of them or more, or,
for a state of few schools (Vermont has 303), at 50 or more and 15%; statewide (kind ``w``) at
20%."""
DISTRICT_MIN_SCHOOLS: Final = 10
DISTRICT_MIN_UNCLOSED: Final = 25
"""A district story: at least 10 schools all closed, or at least 25 all delayed or all remote
(a small district's late start alone is no storm)."""
CITY_SHARE: Final = 75
"""A state gives way to a metro of its own that holds at least this share of its lead count: all of
New York City closed is no "New York State". Not one that holds at least this share of the
state's schools too, as Providence's area does of Rhode Island's: it would hold as much of any
storm there, so the state is told."""
DISTRICT_SHARE: Final = 90
"""An area gives way to one district, every school of it in the area's lead status, that holds at
least this share of its lead count."""
STORIES: Final = 3
"""The most stories a run hands over, each of other states (:func:`framed`): the best one may be
told already, or its picture may fail."""
NAME_MIN_SCHOOLS: Final = 3
NAME_CUT: Final = 58
"""A directory name this long or longer may be cut short (the directory keeps 60 characters): it
is never named, unless only its legal tail is cut (:data:`LEGAL_TAIL`)."""
NAMED_MAX: Final = 6
NAMED_SHARE: Final = 90
"""An area's post may name a district when at least this share of its schools is inside the area
(:func:`mostly_inside`). Every school of it, inside or not, must have the one status."""
DISTRICT_NAME_WORDS: Final = 5
"""A district story is told only of a name of this many words or fewer."""
NEAR_MILES: Final = 40.0
"""A story about one district says it is in the area of the nearest city of its own state, within
this many miles of the middle of its schools and, but for a district with a namesake, with no
bigger city of another state nearer (:func:`near_city`); with none, its own name and state are its
place."""
MORNING: Final = (time(5, 30), time(9, 30))
EVENING: Final = (time(19, 0), time(21, 30))
"""The windows on the area's clock, half-open: a "today" story from 05:30 up to 09:30, a
"tomorrow" story from 19:00 up to 21:30."""
EVENING_CLOSINGS: Final = True
"""Whether the evening gives "tomorrow" stories of the closings already in (LR-SR10)."""
WATCH_ZONES: Final = (
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Phoenix",
    "America/Los_Angeles",
    "America/Anchorage",
    "Pacific/Honolulu",
)
"""The clocks the storm watch (.github/scripts/storm-start.sh) reads its windows on."""
KIND_RANK: Final[Mapping[str, int]] = {"d": 1, "m": 2, "s": 3, "w": 4}
"""A second post in a part that shares a state with an earlier one must outrank it and give at
least twice its count, or say that the same place's or the same city's status got worse
(:func:`post.part_rule`)."""
SNOW_ALERTS: Final = frozenset({"winter_storm_warning", "blizzard_warning"})
SNOW_WEATHER: Final = frozenset({"lake_snow"})
"""Only sources that say snow: an ice storm warning, a winter weather advisory and the
"advisory" weather (which also covers freezing rain) say no cause (no report says a cause in
words: LR-SR15; the story keeps it as data)."""
COLD_ALERTS: Final = frozenset({"extreme_cold_warning"})
COLD_WEATHER: Final = frozenset({"cold"})
SNOW_REASONS: Final = frozenset({0})
"""A row's reason codes that are snow (0 winter storm) and cold (2 extreme cold); 1 (ice)
is neither."""
COLD_REASONS: Final = frozenset({2})
BAD_NAME: Final = re.compile("[@#|+\uff20\uff03]")
STATUS_WORDS: Final = ("closed", "delayed", "remote")
"""The one status order everywhere: closed, delayed, remote."""
MILDEST_FIRST: Final = (1, 2, 0)
"""The statuses by how much of the school day they take: delayed, remote, closed."""
SLOT: Final = re.compile(
    r"^storm-(\d{4}-\d{2}-\d{2})-([em])-([dmsw])(\d+)(?:\.(\d+))?-(\d{2}(?:\.\d{2})*)"
    r"(?:-(?:remote|closed))?$"
)
"""A report's slot: its day, part, kind, code and states. A metro's code is its city's rank, and a
district's is its index with, after a dot, the rank of the city it is near (:func:`near_city`), so
the two can be told to be about one city (:func:`city_of`). The slot that says a told place's
status got worse ends in the new status (:func:`worse_slot`)."""

type Kind = Literal["d", "m", "s", "w"]
type Part = Literal["e", "m"]
type Cause = Literal["snow", "cold"]
type Window = Literal["morning", "evening"]


def words(text: str) -> int:
    """How many words a line holds: its spaced tokens with a letter or digit (an emoji is no
    word)."""
    return sum(1 for token in text.split() if re.search(r"[A-Za-z0-9]", token))


POSTAL: Final[Mapping[str, str]] = {
    "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT",
    "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL",
    "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD",
    "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE",
    "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND",
    "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD",
    "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV",
    "55": "WI", "56": "WY",
}  # fmt: skip
"""Each state's postal code by FIPS code (:data:`picture.STATES`' states)."""
FIPS_OF: Final[Mapping[str, str]] = {name: code for code, name in STATES.items()}
MAX_TAGS: Final = 2


def tag(fips: str) -> str:
    """A state's weather tag, as weather accounts write it (``#MIwx``, ``#DCwx``)."""
    return f"#{POSTAL[fips]}wx"


def tags_of(fips: Sequence[str], first: str | None = None) -> tuple[str, ...]:
    """The story's tags: one state tag, two when it spans two states (``first`` first, then
    the order given), never more than :data:`MAX_TAGS`."""
    ordered = [first] if first is not None and first in fips else []
    ordered += [code for code in fips if code != first]
    return tuple(tag(code) for code in ordered[:MAX_TAGS])


DC: Final = "the District of Columbia"
DC_SHOWN: Final = "Washington, D.C."
STATES_SHOWN: Final[Mapping[str, str]] = {
    DC: DC_SHOWN,
    "New York": "New York State",
    "Washington": "Washington State",
}
"""The states whose bare name reads as the city, as a first line and a card write them."""
PLACE_TAGS: Final[Mapping[str, str]] = {
    "New York": "#NYC",
    "Washington": "#WashingtonDC",
}
"""The two cities a tag never spells as the names file does (New York is also a state, and
Washington too)."""
STATE_TAGS: Final[Mapping[str, str]] = {
    DC: "#WashingtonDC",
    "Georgia": "#GeorgiaUSA",
    "New York": "#NewYorkState",
    "Washington": "#WashingtonState",
}
"""The states whose bare name reads as a city or a country; every other state's tag is its name."""
TWIN_CITIES: Final = frozenset(
    {
        "Abilene", "Albany", "Athens", "Auburn", "Augusta", "Aurora", "Beaumont", "Bend",
        "Billings", "Birmingham", "Bismarck", "Bloomington", "Bridgeport", "Buffalo", "Casper",
        "Charleston", "Chico", "Clarksville", "Columbia", "Columbus", "Davenport", "Duluth",
        "Eugene", "Fayetteville", "Flint", "Frederick", "Gainesville", "Garden City",
        "Greenville", "Indio", "Jackson", "Johnson City", "Jonesboro", "Lafayette", "Lancaster",
        "Lexington", "Lincoln", "Logan", "Longview", "Lowell", "Macon", "Madison", "Mansfield",
        "Medford", "Midland", "Mobile", "Montgomery", "Newark", "O'Fallon", "Oceanside", "Peoria",
        "Portland", "Providence", "Reading", "Richmond", "Rochester", "Salem", "Santa Maria",
        "Santa Rosa", "Springfield", "St. Cloud", "St. George", "Toledo", "Tyler", "Waterloo",
        "Williston", "Wilmington", "Worcester",
    }
)  # fmt: skip
"""The names file's cities whose bare name is also a word, a person's name or a better known
place elsewhere: their tag ends in the state's letters ("#MobileAL", "#ColumbusGA")."""


def city_tag(city: str, state: str) -> str:
    """A city's tag, letters and digits only ("#FortWayne", "#StLouis", "#PortlandME")."""
    if city in PLACE_TAGS and (city != "Washington" or state == DC):
        return PLACE_TAGS[city]
    plain = re.sub(r"[^A-Za-z0-9]", "", city)
    return f"#{plain}{POSTAL[FIPS_OF[state]] if city in TWIN_CITIES else ''}"


def state_name_tag(state: str) -> str:
    """A state's name as a tag ("#Missouri", "#NorthCarolina")."""
    return STATE_TAGS.get(state) or "#" + state.replace(" ", "")


def place_words(city: str | None, state: str) -> str:
    """A place as a report's first line and its card say it: "Fort Wayne area, Indiana", a
    state alone "Indiana" ("New York State": :data:`STATES_SHOWN`); the cities are "New York City
    area" and "Washington, D.C. area"."""
    if city is None:
        return STATES_SHOWN.get(state, state)
    if state == DC:
        return f"{DC_SHOWN} area"
    return "New York City area" if city == state else f"{city} area, {state}"


ID_TAIL: Final = re.compile(r"\s*\(\s*\d+\s*\)\s*$")
NUMBER_TAIL: Final = re.compile(r"^(?P<place>[A-Za-z][A-Za-z .'-]*?) 0(?P<n>[1-9])$")
ZERO_TAIL: Final = re.compile(r"(?<= )0(?P<n>[1-9])$")
BARE_NUMBER: Final = re.compile(r"^(?P<place>.*[A-Za-z]) (?P<n>\d+[A-Za-z]?)$")
"""A name that ends in its district's number and never says what it is ("Independence 30")."""
LEGAL_TAIL: Final = re.compile(
    r"(?<=[\w.])(?: of the city of| +(?:in|of) +the +(?:city and )?count(?:y|ies) of\b.*"
    r"| +(?:in|of) +the +(?:co|coun?|count(?:y|ie?|ies)?))$",
    re.IGNORECASE,
)
"""The end of a legal name that the directory cut or that only repeats the place ("Flint School
District of the City of", "Littleton School District No. 6 in the county of Arapahoe", "Aurora
Joint District No. 28 of the counties of Adams and A", "... in the co")."""
DC_SCHOOLS: Final = "1100030"
"""The directory's id of the District of Columbia's own school district."""
KNOWN_AS: Final[Mapping[str, str]] = {
    "0803360": "Denver",
    "0806480": "Widefield",
    "1100030": "D.C. Public Schools",
    "1602100": "West Ada",
    "5000395": "Essex Westford",
}
"""The districts whose name in the directory holds no place at all ("School District No. 1 in the
county of Denver and State of C", "JOINT SCHOOL DISTRICT NO. 2"), buries it in legal words
("Essex Westford Educational Community Unified Union SD #51") or, its schools' word cut, reads as
the whole place ("District of Columbia Public Schools", one of the city's many), by the directory's
district id, and the name everybody there calls them."""
NUMBER_SIGN: Final = re.compile(r"\s*#\s*(?=\d)")
"""The "#" of a district's number: a post would make a hashtag of it."""
SC_FIPS: Final = "45"
MI_FIPS: Final = "26"
SD_FIPS: Final = "46"
COUNTY_NUMBER: Final = re.compile(r" \d{1,2}-\d$")
"""South Dakota's legal number at the end of every district's name, its county's and its own
("Sioux Falls School District 49-5"): nobody says it."""
NUMBERED: Final = re.compile(r"\b(District|Unit|RSU|SAU|MSAD|ESU|Region)\b", re.IGNORECASE)
"""The words that already say a number is a district's ("RSU 05", "Educational Service
Unit 07"): a name holding one keeps its number as the directory writes it."""
ROMAN: Final = frozenset({"II", "III", "IV", "VI", "VII", "VIII", "IX", "XI", "XII"})
KEPT_POSTAL: Final = frozenset(
    {
        "AK", "AZ", "AR", "CA", "CT", "FL", "IA", "IL", "KS", "KY", "MD", "MI", "MN", "MS",
        "MT", "NC", "ND", "NE", "NH", "NJ", "NM", "NV", "NY", "RI", "SC", "TN", "TX", "UT",
        "VA", "VT", "WA", "WI", "WV", "WY", "NYC",
    }
)  # fmt: skip
"""The places' own letters that stay capitals: the states' and New York City's."""
ACRONYMS: Final = frozenset(
    {
        "ISD", "CISD", "SD", "USD", "CUSD", "CCSD", "UFSD", "CSD", "RSU", "MSAD", "SAU",
        "SAD", "BOCES", "ROE", "ESU", "HSD", "ESD", "CHSD", "MSD", "CUD", "UHSD", "UD", "PSD",
        "GSD", "JVSD", "RE", "RESA", "JTED", "ESC", "JVS",
    }
) | ROMAN | KEPT_POSTAL  # fmt: skip
"""The capital words a district's name keeps upper: the district kinds' letters, the roman
numerals II-XII (so "Adrian R-III" stays) and the state postal codes that are no English
word or short form the name spells out (never IN, OR, ME, OK, HI, DE, LA, MA, PA, OH, ID,
AL, GA, MO or CO, the short form of County); every other word of an all-caps name is
recased (LR-SR16 F3). In a name that is not all caps, a capital run of up to
:data:`KEPT_RUN` letters is the directory's own acronym and stays as written ("MFL MarMac",
"AHSTW")."""
KEPT_RUN: Final = 5
MINOR: Final = frozenset({"of", "the", "and", "in", "at", "for", "on"})
UPPER_RUN: Final = re.compile(r"[A-Z]{2,}")
LETTER_RUN: Final = re.compile(r"[A-Za-z]+")
SPELLED: Final[tuple[tuple[re.Pattern[str], str], ...]] = (
    (re.compile(r"^Il(?= )", re.IGNORECASE), "Illinois"),
    (re.compile(r"^Mo(?= )", re.IGNORECASE), "Missouri"),
    (re.compile(r"(?<=[a-z])(?=School District\b)"), " "),
    (re.compile(r"\bComm?\b(?= Sch\b| School\b)", re.IGNORECASE), "Community"),
    (re.compile(r"\bComm Cons\b(?= SD\b)", re.IGNORECASE), "Community Consolidated"),
    (re.compile(r"\bSch\b\.?", re.IGNORECASE), "School"),
    (re.compile(r"\bCorp\b", re.IGNORECASE), "Corporation"),
    (re.compile(r"\bDist\b", re.IGNORECASE), "District"),
    (re.compile(r"\bCo\b(?= )"), "County"),
    (re.compile(r"\bCo\.(?= |$)", re.IGNORECASE), "County"),
    (re.compile(r"\b(?:Ctl|Cnt)\b", re.IGNORECASE), "Central"),
    (re.compile(r"\bSch(?:l?s|ls)\b", re.IGNORECASE), "Schools"),
    (re.compile(r"\bPub\b", re.IGNORECASE), "Public"),
    (re.compile(r"\bReg\b", re.IGNORECASE), "Regional"),
    (re.compile(r"\bBoro\b", re.IGNORECASE), "Borough"),
    (re.compile(r" The(?= School District$)"), ""),
    (re.compile(r"(?<= District)\.$"), ""),
)
"""The directory's short forms a reader would not type, spelled out (whole words only, in
any case: a name that is not all caps keeps its short capital runs, so "DIST" is spelled
out too; a bare "CO" may be Colorado's code and stays), and the space one name lost
("GreeleySchool District")."""


def _recased_run(run: str, *, alone: bool, first: bool, after: str, kept: bool = False) -> str:
    """One run of letters: an all-caps run of two or more in title case ("MCALLEN" is
    "McAllen"), a minor word ``alone`` in its word lower but first, the "S" of an all-caps
    "MARY'S" lower; a run :data:`ACRONYMS` holds, a ``kept`` one (a short capital run of a
    name that is not all caps), or any other, as it is."""
    if len(run) == 1:
        shouted_s = run == "S" and after in {"'", "\u2019"} and alone is False
        return run.lower() if shouted_s else run
    if run in ACRONYMS or not run.isupper() or (kept and len(run) <= KEPT_RUN):
        return run
    lower = run.lower()
    if alone and lower in MINOR and not first:
        return lower
    if lower.startswith("mc") and len(run) > 2:  # noqa: PLR2004 - "Mc" and a letter
        return "Mc" + run[2].upper() + lower[3:]
    return lower[:1].upper() + lower[1:]


def recased(name: str) -> str:
    """``name`` with every all-caps run of letters in title case, word by word, but
    :data:`ACRONYMS` ("MCALLEN ISD" is "McAllen ISD", "SCHOOL DISTRICT OF THE CHATHAMS" is
    "School District of the Chathams", "ACE-Charter" is "Ace-Charter"); only letter case
    changes."""
    out: list[str] = []
    mixed = not "".join(LETTER_RUN.findall(name)).isupper()
    for index, word in enumerate(name.split(" ")):
        runs = list(LETTER_RUN.finditer(word))
        shouted = "".join(found.group() for found in runs).isupper()
        pieces: list[str] = []
        last = 0
        for found in runs:
            before = word[last : found.start()]
            pieces.append(before)
            run = found.group()
            if len(run) == 1 and not shouted:
                pieces.append(run)
            else:
                alone = len(runs) == 1
                pieces.append(
                    _recased_run(run, alone=alone, first=index == 0, after=before[-1:], kept=mixed)
                )
            last = found.end()
        pieces.append(word[last:])
        out.append("".join(pieces))
    return " ".join(out)


def district_name(raw: str, fips: str = "") -> str:
    """A district's name as a report writes it, from the directory's own words (:func:`raw_name`):
    a legal tail dropped (:data:`LEGAL_TAIL`), a trailing state id dropped ("Cave Creek Unified
    District (4244)" is "Cave Creek Unified District"), a number's "#" dropped ("Laramie County
    School District #1" is "Laramie County School District 1"), in South Dakota (``fips`` 46) the
    whole legal number (:data:`COUNTY_NUMBER`), every all-caps word recased (:func:`recased`), the
    short forms of :data:`SPELLED` spelled out ("Garrett-Keyser-Butler Com Sch Corp" is
    "Garrett-Keyser-Butler Community School Corporation"), a trailing number with no word that says
    what it is read as the district's ("Independence 30" is "Independence District 30", never
    "Independence 30 schools"), and a zero-padded one only in South Carolina (``fips`` 45) when no
    word of :data:`NUMBERED` and no capital acronym says what it is ("Spartanburg 02" is
    "Spartanburg District 2"); anywhere else the number stays, its leading zero dropped ("RSU 05"
    is "RSU 5")."""
    plain = " ".join(NUMBER_SIGN.sub(" ", ID_TAIL.sub("", raw)).split())
    plain = LEGAL_TAIL.sub("", plain)
    if fips == SD_FIPS:
        plain = COUNTY_NUMBER.sub("", plain)
    runs = LETTER_RUN.findall(plain)
    shouted = "".join(runs).isupper()
    acronym = any(
        run in ACRONYMS if shouted else UPPER_RUN.fullmatch(run) is not None for run in runs
    )
    name = recased(plain)
    for short, spelled in SPELLED:
        name = short.sub(spelled, name)
    found = NUMBER_TAIL.match(name)
    said = NUMBERED.search(plain) or NUMBERED.search(name)
    if found is not None and fips == SC_FIPS and not acronym and not said:
        name = f"{found.group('place')} District {found.group('n')}"
    name = ZERO_TAIL.sub(lambda tail: tail.group("n"), name)
    if school_worded(name):
        return name
    bare = BARE_NUMBER.match(name)
    return f"{bare['place']} District {bare['n']}" if bare is not None else f"{name} schools"


SCHOOL_WORDS: Final = frozenset(
    {
        "school", "schools", "district", "districts", "corporation", "academy", "academies",
        "charter", "unified", "boces", "unit", "region", "education", "educational",
        "learning", "prep", "preparatory", "institute", "elementary", "high", "middle",
        "collegiate", "college", "consolidated", "parish", "cs", "pcs", "hs", "uhs", "rop",
        "elem", "montessori", "kipp", "basis", "stem", "steam",
    }
) | {word.lower() for word in ACRONYMS - ROMAN - KEPT_POSTAL} | {"sd"}  # fmt: skip
"""The words that say a name is a school system's ("Boston" alone reads as the city)."""
HS: Final = re.compile(r"\bH\.? ?S\.?(?= |$)")
"""A high school's short form ("Valier H S")."""
DESIGNATION: Final = re.compile(r"^[A-Za-z]{1,2}-?\d+[A-Za-z]?$|^[A-Za-z]{1,2}-[IVX]+$")
"""A district's designation ("R-III", "RE-6J", "C-4", "Re1J"): the name is a district's."""


def school_worded(name: str) -> bool:
    """Whether ``name`` says it is a school system's (:data:`SCHOOL_WORDS`, or a district
    designation such as "R-III"); one that does not is written "<Name> schools" (LR-SR16
    round 3 SF-1: "Boston schools are closed today", never "Boston is closed today")."""
    words_of = name.replace(",", " ").split()
    if HS.search(name):
        return True
    return any(
        word.lower().strip(".'") in SCHOOL_WORDS or DESIGNATION.fullmatch(word) for word in words_of
    )


GENERIC: Final = frozenset(
    {
        "school", "schools", "district", "districts", "corporation", "system", "community",
        "public", "unified", "independent", "consolidated", "reorganized", "municipal",
        "separate", "local", "joint", "unit", "isd", "cisd", "sd", "usd", "cusd", "ccsd", "ufsd",
        "csd", "msd", "psd", "gsd", "cud", "ud", "sud", "com", "comm", "con", "cons", "schl",
        "schls", "no", "no.",
    }
)  # fmt: skip
"""The words a district's short name drops from its end: they say only that it is one."""
KEEPS_WHOLE: Final = re.compile(
    r"\b(elementary|high|middle|primary|secondary|intermediate|vocational|technical|tech|career|special|"
    r"juvenile|virtual|online|services?|cooperative|agency|education|educational|charter|academy|"
    r"boces|region|department|state|h ?s|hsd|uhsd|chsd|jvsd?|esd|rsu|sau|msad|sad)\b|,",
    re.IGNORECASE,
)
"""A name with one of these keeps every word: its short one could be another district's
("Phoenix Union High School District" is not "Phoenix")."""
DISTRICT_OF: Final = re.compile(
    r"^(?:the )?(?:[a-z]+ )?(?:school (?:district|city|town)|(?:public|community) schools)"
    r" of (?!the )(?P<place>.+)$",
    re.IGNORECASE,
)
NUMBER_WORD: Final = re.compile(r"^#?\d+(?:-\d+)?[a-z]?$")
DESIGNATION_TAIL: Final = re.compile(r"^[a-z]{1,2}-?\d+[a-z]?$|^[a-z]{1,2}-[ivx]+$")
SPACED_TAIL: Final = re.compile(r" (?:re|o r) \d+[a-z]?$", re.IGNORECASE)
"""A designation written with spaces ("No. Re 1" in Colorado, "O R 1" in Nebraska): it goes
whole, never its number alone."""
VAGUE: Final = frozenset(
    {
        "north", "south", "east", "west", "northeast", "northwest", "southeast", "southwest",
        "northern", "southern", "eastern", "western", "northeastern", "northwestern",
        "southeastern", "southwestern", "central", "north-central", "mid", "middle", "upper",
        "lower", "greater", "inter-lakes", "area", "city", "county", "town", "township", "parish",
        "village", "borough", "regional", "union", "united", "community", "consolidated",
        "valley", "lake", "lakes", "river", "hills", "prairie", "mountain", "coast", "island",
        "of", "the", "and",
    }
)  # fmt: skip
"""Words that name no place, however many (directions and kinds of land): a short name made
only of these is not used."""
MISREAD: Final = frozenset(
    {
        "alliance", "alpine", "alto", "amity", "atlantic", "aztec", "bath", "bay", "beach",
        "beaver", "belfry", "bells", "bishop", "bland", "bow", "bright", "brown", "capital",
        "carbon", "cardinal", "cascade", "cavalier", "center", "champion", "circle", "citrus",
        "clay", "college", "colon", "colonial", "comfort", "commerce", "concrete", "covert",
        "crane", "crescent", "diamond", "early", "eden", "egyptian", "empire", "evergreen",
        "field", "fife", "forest", "fox", "freedom", "frontier", "gateway", "geyser", "glades",
        "glide", "globe", "grand", "granite", "grant", "grants", "gulf", "halifax", "hamburg",
        "harmony", "haven", "mars", "moon",
        "hazard", "hemlock", "heritage", "highland", "highlands", "hominy", "hooks", "hope",
        "house", "humble", "imperial", "independence", "industrial", "institutional", "iron",
        "isle", "jay", "junction", "keystone", "kindred", "kings", "learn", "liberal", "liberty",
        "loving", "loyal", "luck", "magnolia", "mammoth", "manor", "maple", "mentor", "mineral",
        "mission", "mobile", "moody", "mustang", "needles", "noble", "normal", "northgate",
        "northland", "northview", "orange", "pacific", "pacifica", "palisades", "panhandle",
        "panorama", "paradise", "paramount", "parkway", "pearl", "peninsula", "petal", "pillager",
        "pioneer", "plain", "plains", "pleasant", "ponder", "post", "prosper", "ranger",
        "reading", "republic", "rich", "royal", "salmon", "seaman", "serena", "sierra", "silo",
        "sisters", "snowflake", "snowline", "spring", "sterling", "sulphur", "summit", "sunburst",
        "sundown", "superior", "taylor", "tomahawk", "tombstone", "triad", "trinity", "triton",
        "unity", "university", "vale", "valentine", "van", "venus", "victor", "vista", "wall",
        "warden", "ware",
        "westside", "winter", "winters", "worth", "yukon", "athens", "berlin", "china", "cuba",
        "denmark", "dublin", "geneva", "gibraltar", "havana", "jericho", "jersey", "jordan",
        "lebanon", "london", "madrid", "mexico", "milan", "moscow", "norway", "ontario",
        "palestine", "panama", "paris", "peru", "poland", "prague", "rome", "stuttgart",
        "vancouver",
    }
)  # fmt: skip
"""Words that alone read as a plain word or as a place far away: a district of one of these
names keeps its whole name ("Reading School District")."""


def _clear(short: str) -> bool:
    """Whether a short name says which place it is: not empty, a number, letters alone, a
    direction, a plain word or a state's name."""
    words_left = short.lower().split()
    return not (
        len(re.sub(r"[^A-Za-z]", "", short)) < 3  # noqa: PLR2004 - letters alone name nothing
        or short.isupper()
        or all(word in VAGUE for word in words_left)
        or short.lower() in MISREAD
        or words_left[0] in {"of", "the", "and"}
        or words_left[-1] in {"of", "the", "and"}
        or short in FIPS_OF
    )


def short_name(name: str, fips: str = "") -> str:
    """A district's name without the words that only say it is one ("Southeast Polk Community
    School District" is "Southeast Polk", "East Allen County Schools" is "East Allen County"),
    or ``name`` itself when what is left would not be clear (:func:`_clear`) or could be
    another district's (:data:`KEEPS_WHOLE`; in Michigan, ``fips`` 26, an "ISD" is an
    intermediate district, not the city's own)."""
    if KEEPS_WHOLE.search(name) or (fips == MI_FIPS and name.endswith(" ISD")):
        return name
    found = DISTRICT_OF.match(name)
    place = re.sub(r" ?- ", "-", found.group("place") if found is not None else name)
    left = SPACED_TAIL.sub("", place).split()
    if left[0].upper() == "MSD":  # "MSD Lawrence Township": Indiana's metropolitan districts
        del left[0]
    if [word.lower() for word in left[-3:]] == ["c", "s", "c"]:
        del left[-3:]
    while left:
        last = left[-1].lower()
        before = left[-2].lower() if len(left) > 1 else ""
        if (last, before) in {("free", "union"), ("village", "exempted")}:
            del left[-2:]
        elif last in GENERIC or NUMBER_WORD.match(last) or DESIGNATION_TAIL.match(last):
            left.pop()
        else:
            break
    short = " ".join(left)
    return short if short and _clear(short) else name


ONE_SCHOOL: Final = re.compile(
    r"(?<!public )(?<!community )\bschool\.?$|\b(?:school|institute|inst) (?:for|of)\b"
    r"|\b(?:learning|education) center$|(?<!schools of )\btechnology$|\b(?:lab|spec\.)$"
    r"|(?<!schools for the )\bdeaf (?:and|&)",
    re.IGNORECASE,
)
"""A short name that says one school or one institute and that no plural makes clear ("School of
the Osage", "Delaware County Technical High School"): such a district is never named."""
ONE_SCHOOL_TAIL: Final = re.compile(
    r"\b(?:(?P<elementary>elem(?:entary)?)|(?P<high>high|h\.? ?s)|middle|junior|jr|primary"
    r"|intermediate|secondary|k-?(?:8|12)|central|regional|memorial|collegiate|academy|charter"
    r"|prep(?:aratory)?|magnet)\.?$",
    re.IGNORECASE,
)
"""The last words of a district's short name that alone read as one school's ("Billings Elem",
"Kern High", "Greece Central")."""


def clear_name(short: str) -> str:
    """A district's short name (:func:`short_names`) as a post writes it, so nobody takes the
    district for one school: a name that ends as one school's does (:data:`ONE_SCHOOL_TAIL`) takes
    "schools", its level spelled out ("Billings Elementary schools", "Kern High schools", "Greece
    Central schools"), and "Public School" is "Public Schools". Any other name stays."""
    if short.lower().endswith(" school"):
        return f"{short}s"
    tail = ONE_SCHOOL_TAIL.search(short)
    if tail is None:
        return short
    level = "Elementary" if tail["elementary"] else "High" if tail["high"] else tail.group()
    return f"{short[: tail.start()]}{level} schools"


def _less_area(short: str) -> str | None:
    """A short name without its last word "Area" ("Appleton Area" is "Appleton"), or ``None``
    when it has none or what is left is not clear ("Moon Area")."""
    rest = short.removesuffix(" Area")
    return rest if rest != short and _clear(rest) else None


def _homes(cities: Sequence["Anchor"]) -> dict[str, set[str]]:
    """Each city's name (lower case) and the states that hold one of it."""
    known: dict[str, set[str]] = {}
    for anchor in cities:
        known.setdefault(anchor.city.name.lower(), set()).add(anchor.state)
    return known


def short_names(
    directory: "Directory",
    indexes: Sequence[int],
    cities: Sequence["Anchor"] = (),
    home: tuple[str | None, str] = (None, ""),
) -> dict[int, str]:
    """The short names (:func:`short_name`, without "Area" where that stays clear) of the
    districts at ``indexes``; one that another district of its state would share, or two of
    ``indexes`` would, or that is a city of ``cities`` in another state only (Iowa's "Denver"),
    stays whole. One of :data:`KNOWN_AS` is that name, whatever else has it. One with the name of
    the story's own city (``home``: the city, its state) in another state says which it is:
    "Kansas City (Kansas)" under Kansas City, Missouri."""
    known = _homes(cities)
    states = {index: district_state(directory, index) for index in indexes}
    used: dict[str, Counter[str]] = {code: Counter() for code in states.values()}
    less: dict[str, Counter[str]] = {code: Counter() for code in states.values()}
    for index in range(len(directory.district_names)):
        code = district_state(directory, index)
        if code in used:
            short = short_name(district_name(raw_name(directory, index), code), code)
            used[code][short.lower()] += 1
            if (rest := _less_area(short)) is not None:
                less[code][rest.lower()] += 1

    def away(short: str, code: str) -> bool:
        homes = known.get(short.lower())
        return homes is not None and STATES.get(code) not in homes

    out: dict[int, str] = {}
    for index, code in states.items():
        if (known_as := _known_as(directory, index)) is not None:
            out[index] = known_as
            continue
        name = district_name(raw_name(directory, index), code)
        short = short_name(name, code)
        rest = _less_area(short)
        if rest is not None and not used[code][rest.lower()] and less[code][rest.lower()] == 1:
            short = short if away(rest, code) else rest
        if home[0] is not None and short.lower() == home[0].lower() and STATES[code] != home[1]:
            out[index] = f"{short} ({STATES[code]})"
        else:
            alone = used[code][short.lower()] + (short == rest) == 1
            out[index] = short if alone and not away(short, code) else name
    shown = Counter(short.lower() for short in out.values())
    return {
        index: short
        if shown[short.lower()] == 1
        else district_name(raw_name(directory, index), states[index])
        for index, short in out.items()
    }


DISTRICT_TAG_MAX: Final = 30
"""The longest tag a district gets, "#" included."""


def district_tag(
    directory: "Directory",
    index: int,
    label: str,
    city: str | None,
    cities: Sequence["Anchor"] = (),
) -> str:
    """The tag of the one district a report is about, from the name the report writes (``label``):
    "#SoutheastPolk", "#FoxC6". It ends in the state's letters when the bare name is one word
    ("#MinotND": many are also a word or a person's name), a district's of another state, a city's
    elsewhere, or one of :data:`TWIN_CITIES` ("#PerryCountyKY"); "" when it would say no more than
    the ``city``'s tag, or be too long."""
    code = district_state(directory, index)
    short = short_name(label, code)
    if code == "" or (city is not None and short.lower() == city.lower()):
        return ""
    homes = _homes(cities).get(short.lower(), set())
    elsewhere = bool(homes - {STATES[code]})
    for at in range(len(directory.district_names)):
        state = district_state(directory, at)
        if state not in {"", code}:
            other = short_name(district_name(raw_name(directory, at), state), state)
            elsewhere |= short.lower() in {other.lower(), (_less_area(other) or "").lower()}
    twins = {twin.lower() for twin in TWIN_CITIES}
    placed = (
        elsewhere
        or len(re.split(r"[ -]", short)) == 1
        or short.lower().removesuffix(" city") in twins
        or short.lower() in twins
    )
    # With its state's letters the bare name says more than "schools" after it.
    base = re.sub(r"['\u2019]s\b", "s", short if placed else label)
    letters = unicodedata.normalize("NFKD", base).encode("ascii", "ignore").decode()
    plain = "".join(word[:1].upper() + word[1:] for word in re.findall(r"[A-Za-z0-9]+", letters))
    made = f"#{plain}{POSTAL[code] if placed else ''}"
    return made if len(made) <= DISTRICT_TAG_MAX and plain[:1].isalpha() else ""


VOWELLESS: Final = re.compile(r"\b[B-DF-HJ-NP-TV-Zb-df-hj-np-tv-z]{2,}\b")
"""A word of two or more letters and no vowel ("Ctl", "Sch", "CCSD"): an abbreviation."""
UNNAMEABLE_ABBREVIATIONS: Final = 3


def _whole(raw: str, name: str) -> bool:
    """Whether the directory holds all of a district's own words, which it writes as ``name``
    (:func:`district_name`): a name shorter than :data:`NAME_CUT`, or one of any length that ends
    in a legal tail (:data:`LEGAL_TAIL`) and says a place before it ("School District No. 3 in the
    county of El Paso and State of" says none)."""
    if LEGAL_TAIL.search(raw) is None:
        return len(raw) < NAME_CUT
    return any(
        len(word) > 2 and word.isalpha() and word.lower() not in GENERIC  # noqa: PLR2004 - "No."
        for word in re.split(r"[ .-]", name)
    )


def name_ok(raw: str) -> bool:
    """Whether a directory name may be named at all: with all its own words (:func:`_whole`), none
    of ``@ # | + /`` but the "#" of a number (a "/" joins an agency's list of places: the Illinois
    ROE entries) and fewer than :data:`UNNAMEABLE_ABBREVIATIONS` abbreviations without a vowel,
    nothing X would take for a link, and no short name of one school (:data:`ONE_SCHOOL`)."""
    name = district_name(raw)
    return (
        bool(name)
        and not ONE_SCHOOL.search(short_name(name))
        and _whole(raw, name)
        and not BAD_NAME.search(name)
        and "/" not in raw
        and len(VOWELLESS.findall(raw)) < UNNAMEABLE_ABBREVIATIONS
        and not URL.search(raw)
    )


def district_state(directory: "Directory", index: int) -> str:
    """A district's state FIPS code, from its directory id ("" when it names none)."""
    ids = directory.district_ids
    code = ids[index][:2] if index < len(ids) else ""
    return code if code in STATES else ""


def _known_as(directory: "Directory", index: int) -> str | None:
    """A district's name of :data:`KNOWN_AS`, or ``None``."""
    ids = directory.district_ids
    return KNOWN_AS.get(ids[index]) if index < len(ids) else None


def raw_name(directory: "Directory", index: int) -> str:
    """A district's name as the directory writes it, or, for the few no reader would know by it,
    the one everybody calls it (:data:`KNOWN_AS`)."""
    return _known_as(directory, index) or directory.district_names[index]


NO_TOWN: Final = re.compile(
    r"\b(corrections?|juvenile|judicial|youth|intermediate|special (?:schools|education|services)"
    r"|spec ed|virtual|online|career|technology|technical|vocational|tech system|[jc]ted|resa"
    r"|education center|(?<!union )education district|jointure commission|institutional schools"
    r"|department|dept|boces|roe|service unit|office of education|superintendent of schools"
    r"|educational services?|education(?:al)? (?:consortium|co-?op\w*|council|services?)"
    r"|human services|mental health|state (?:schools|academies)|disabled|deaf|for the blind)\b"
    r"|^special school district$",
    re.IGNORECASE,
)
"""A district that is no town's (a state's prisons or its schools for the deaf, an agency of many
districts, a career center): never named."""
SERVICE_STATES: Final = frozenset({MI_FIPS, "41", "53"})
SERVICE_END: Final = re.compile(r" (?:ISD|ESD)$")
"""In Michigan, Oregon and Washington a name with these letters at its end is an agency's of many
districts ("Kent ISD", "Multnomah ESD"). In Texas an "ISD" and in Illinois an "ESD" is a town's."""


def of_a_town(raw: str, fips: str) -> bool:
    """Whether a district of the state ``fips`` is a town's or a county's own, by its directory
    name: a parent there knows it (:data:`NO_TOWN`, :data:`SERVICE_END`)."""
    agency = fips in SERVICE_STATES and SERVICE_END.search(raw) is not None
    return bool(fips) and not agency and NO_TOWN.search(raw) is None


def zone_short(moment: datetime, zone: str) -> str:
    """``zone``'s mark at ``moment`` as a reader writes it, daylight or not ("ET", "CT",
    "MT", "PT", "AKT", "HT"), or "" for a zone outside the US clocks."""
    name = moment.astimezone(ZoneInfo(zone)).tzname() or ""
    if name in {"EST", "EDT", "CST", "CDT", "MST", "MDT", "PST", "PDT"}:
        return name[0] + "T"
    if name in {"AKST", "AKDT"}:
        return "AKT"
    if name in {"HST", "HDT"}:
        return "HT"
    return ""


@dataclass(frozen=True, slots=True)
class City:
    """A city point of the map's names file (``web/public/geo/us-names.*.json``)."""

    rank: int
    name: str
    lat: float
    lon: float


def _one(root: Path, pattern: str) -> Path | None:
    found = sorted((root / "web" / "public" / "geo").glob(pattern))
    return found[0] if len(found) == 1 else None


def cities_of(root: Path) -> tuple[City, ...]:
    """The map's city points, from the one ``us-names.*.json`` (none, two or a malformed one:
    none, so there are no metro stories)."""
    path = _one(root, "us-names.*.json")
    if path is None:
        return ()
    try:
        features = json.loads(path.read_text(encoding="utf-8"))["features"]
        return tuple(
            City(
                int(feature["properties"]["rank"]),
                str(feature["properties"]["name"]),
                float(feature["geometry"]["coordinates"][1]),
                float(feature["geometry"]["coordinates"][0]),
            )
            for feature in features
            if feature["properties"].get("kind") == "city"
        )
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        return ()


def state_shapes(root: Path) -> tuple[tuple[str, BaseGeometry], ...]:
    """The state outlines (name, shape) of the one ``us-states.*.json`` (none, two or a
    malformed one: none)."""
    path = _one(root, "us-states.*.json")
    if path is None:
        return ()
    try:
        states = json.loads(path.read_text(encoding="utf-8"))["states"]
        shapes: list[tuple[str, BaseGeometry]] = []
        for state in states:
            rings = [ring for ring in state["rings"] if len(ring) >= 6]  # noqa: PLR2004 - 3 points
            polygons = [
                Polygon(list(zip(ring[0::2], ring[1::2], strict=True))).buffer(0) for ring in rings
            ]
            shapes.append((str(state["name"]), unary_union(polygons)))
        return tuple(shapes)
    except (OSError, ValueError, KeyError, TypeError):
        return ()


def miles(
    lat: npt.NDArray[np.float64], lon: npt.NDArray[np.float64], lat0: float, lon0: float
) -> npt.NDArray[np.float64]:
    """Great-circle miles (haversine, :data:`EARTH_MILES`) from one point to many."""
    p1, p2 = np.radians(lat), math.radians(lat0)
    a = (
        np.sin((p2 - p1) / 2) ** 2
        + np.cos(p1) * math.cos(p2) * np.sin(np.radians(lon0 - lon) / 2) ** 2
    )
    out: npt.NDArray[np.float64] = 2 * EARTH_MILES * np.arcsin(np.sqrt(a))
    return out


@dataclass(frozen=True, slots=True)
class Area:
    """A place a story can be about: a metro (``m``) or a state (``s``)."""

    kind: Literal["m", "s"]
    code: str
    """The city's rank or the state's FIPS code."""
    rank: int
    where: str
    tags: tuple[str, ...]
    fips: tuple[str, ...]
    members: npt.NDArray[np.int64]
    """The directory's schools it holds (its denominator)."""
    city: str | None = None
    """A metro's city, as the names file writes it."""
    state: str = ""
    """The state it is in (a metro's: its city point's)."""


@dataclass(frozen=True, slots=True)
class Anchor:
    """A city with no bigger one within :data:`RADIUS_MILES`, and the state it is in."""

    city: City
    state: str


def anchors(
    cities: Sequence[City], shapes: Sequence[tuple[str, BaseGeometry]]
) -> tuple[Anchor, ...]:
    """The cities a story can lead with: each with no bigger city (a lower rank) within
    :data:`RADIUS_MILES`, in the state whose outline holds its point (Washington in the
    District of Columbia); biggest first."""
    ordered = sorted(cities, key=lambda city: (city.rank, city.name, city.lat, city.lon))
    out: list[Anchor] = []
    for i, city in enumerate(ordered):
        if any(
            float(miles(np.array([other.lat]), np.array([other.lon]), city.lat, city.lon)[0])
            <= RADIUS_MILES
            for other in ordered[:i]
        ):
            continue
        here = Point(city.lon, city.lat)
        home = next((name for name, shape in shapes if shape.contains(here)), None)
        if city.name == "Washington" and _in_dc(city):
            home = DC
        if home is not None:
            out.append(Anchor(city, home))
    return tuple(out)


def _has_namesake(directory: Directory, index: int) -> bool:
    """Whether another district of its state has the very same whole name: New Jersey has three
    called "Washington Township School District"."""
    code = district_state(directory, index)
    name = district_name(raw_name(directory, index), code).lower()
    return any(
        at != index
        and district_state(directory, at) == code
        and district_name(raw_name(directory, at), code).lower() == name
        for at in range(len(directory.district_names))
    )


def near_city(
    directory: Directory,
    schools: npt.NDArray[np.int64],
    state: str,
    found: Sequence[Anchor],
) -> str | None:
    """The city whose area the district of ``schools`` is in, as a closings report and a chance
    post both say it: the city of ``state`` nearest the middle of its schools, within
    :data:`NEAR_MILES`, unless a bigger city of another state is nearer still (a county beside
    Washington, D.C. is not in the Baltimore area). A district with a namesake in its state
    (:func:`_has_namesake`) keeps its city even then: its name and state alone would tell the
    other one's families that their schools are closed. A city across a state line is never taken:
    "Portland area, Oregon" would be false of a district in Washington."""
    points = directory.points
    lat = float(np.median(points.lat_e6[schools])) / 1e6
    lon = float(np.median(points.lon_e6[schools])) / 1e6
    if not found:
        return None
    away = miles(
        np.array([anchor.city.lat for anchor in found]),
        np.array([anchor.city.lon for anchor in found]),
        lat,
        lon,
    )
    near = sorted(zip(away.tolist(), found, strict=True), key=lambda each: each[0])
    mine = next((each for each in near if each[1].state == state), None)
    if mine is None or mine[0] > NEAR_MILES:
        return None
    city = mine[1].city
    over_the_line = any(
        off < mine[0] and anchor.state != state and anchor.city.rank < city.rank
        for off, anchor in near
    )
    if over_the_line and not _has_namesake(directory, int(points.district[schools[0]])):
        return None
    return city.name


def state_codes(directory: Directory) -> npt.NDArray[np.str_]:
    """Each school's state FIPS code, or "" (a private school's id names no state)."""
    return np.array(
        [
            school[:2] if len(school) == 12 and school[:2] in STATES else ""  # noqa: PLR2004
            for school in directory.school_ids
        ]
    )


def areas(
    directory: Directory,
    cities: Sequence[City],
    shapes: Sequence[tuple[str, BaseGeometry]],
) -> tuple[Area, ...]:
    """Every metro and state a story can be about. A metro is a city with no bigger city (a
    lower rank) within :data:`RADIUS_MILES` and at least :data:`METRO_MIN_SCHOOLS` schools in
    that circle; its state is the outline holding its point; a city name the file repeats
    adds that state ("the Wilmington, Delaware area"); Washington is "the D.C. area". Its tags
    are its states' (:func:`tags_of`, its own state first). A state holds its public
    schools."""
    points = directory.points
    lat = points.lat_e6.astype(np.float64) / 1e6
    lon = points.lon_e6.astype(np.float64) / 1e6
    codes = state_codes(directory)
    names = Counter(city.name for city in cities)
    out: list[Area] = []
    for anchor in anchors(cities, shapes):
        city, home = anchor.city, anchor.state
        members = np.flatnonzero(miles(lat, lon, city.lat, city.lon) <= RADIUS_MILES).astype(
            np.int64
        )
        if len(members) < METRO_MIN_SCHOOLS:
            continue
        if home == DC:
            where = "the D.C. area"
        else:
            where = (
                f"the {city.name} area"
                if names[city.name] == 1
                else f"the {city.name}, {home} area"
            )
        public = Counter(str(code) for code in codes[members] if code)
        held = sum(public.values())
        fips = tuple(sorted(code for code, n in public.items() if 10 * n >= held))
        if not fips:
            continue
        by_size = sorted(fips, key=lambda code: (-public[code], code))
        tags = tags_of(by_size, FIPS_OF.get(home))
        out.append(
            Area(
                "m",
                str(city.rank),
                city.rank,
                where,
                tags,
                fips,
                members,
                city=city.name,
                state=home,
            )
        )
    for code, state in STATES.items():
        members = np.flatnonzero(codes == code).astype(np.int64)
        if len(members):
            out.append(Area("s", code, 0, state, (tag(code),), (code,), members, state=state))
    return tuple(out)


DC_BOX: Final = (38.79, 39.0, -77.12, -76.9)
"""The District of Columbia's bounds (south, north, west, east): only the Washington point
inside them is "the D.C. area"; a Washington anywhere else is a city like any other."""


def _in_dc(city: City) -> bool:
    south, north, west, east = DC_BOX
    return south <= city.lat <= north and west <= city.lon <= east


def nameable(directory: Directory) -> frozenset[int]:
    """The districts a report may name: at least :data:`NAME_MIN_SCHOOLS` schools, not all
    charter and not all virtual, a town's or a county's own (:func:`of_a_town`: no agency, no
    prison system, none of the Bureau of Indian Education's, which are of no state), and a name
    that may be said (:func:`name_ok`: never one the directory may have cut, or one school's). New
    York City's numbered districts are none: a post says the city (:func:`new_york_city`)."""
    points = directory.points
    district = points.district.astype(np.int64)
    public = district != NO_DISTRICT
    size = np.bincount(district[public], minlength=points.district_count)
    charter = np.bincount(
        district[public & ((points.kind & 2) != 0)], minlength=points.district_count
    )
    virtual = np.bincount(
        district[public & ((points.kind & 4) != 0)], minlength=points.district_count
    )
    return frozenset(
        index
        for index in range(min(points.district_count, len(directory.district_names)))
        if size[index] >= NAME_MIN_SCHOOLS
        and charter[index] < size[index]
        and virtual[index] < size[index]
        and of_a_town(raw := raw_name(directory, index), district_state(directory, index))
        and not NYC_PART.search(raw)
        and name_ok(raw)
    )


NYC_FIPS: Final = "36"
NYC: Final = "New York City"
NYC_PART: Final = re.compile(r"^new york city geographic district #", re.IGNORECASE)
"""New York City's 32 numbered districts: a reader knows them as one city."""


def new_york_city(
    directory: Directory, schools_of: Mapping[int, npt.NDArray[np.int64]]
) -> npt.NDArray[np.int64] | None:
    """The public schools of New York City's numbered districts together (``schools_of`` holds each
    district's), or ``None`` when the directory has none: a post names the one city
    (:data:`NYC`)."""
    parts = [
        schools_of[index]
        for index, raw in enumerate(directory.district_names)
        if NYC_PART.search(raw)
        and district_state(directory, index) == NYC_FIPS
        and index in schools_of
    ]
    return np.concatenate(parts) if parts else None


def mostly_inside(schools: npt.NDArray[np.int64], inside: npt.NDArray[np.bool_]) -> bool:
    """Whether an area's post may name the district of ``schools``: :data:`NAMED_SHARE` of them or
    more are ``inside`` it. One school past a metro's circle hides no big district."""
    return 100 * int(inside[schools].sum()) >= NAMED_SHARE * len(schools)


@dataclass(frozen=True, slots=True)
class Counted:
    """The rows the page lights at ``now`` with status closed, delayed or remote, each on its
    school's own map day (by the zones of the predictions file it was served), and each row's
    reason code (-1 for none)."""

    schools: npt.NDArray[np.int64]
    statuses: npt.NDArray[np.int64]
    days: tuple[date, ...]
    zones: tuple[str, ...]
    reasons: npt.NDArray[np.int64]
    generated_at: datetime
    """``zones`` holds ``""`` for a school with no zone (counted as the page lights it)."""


def _generated(closings: Mapping[str, object]) -> datetime:
    value = closings.get("generated_at")
    if not isinstance(value, str):
        raise PictureError("closings.json: generated_at is missing")
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise PictureError("closings.json: generated_at does not parse") from None
    if moment.tzinfo is None:
        raise PictureError("closings.json: generated_at has no zone")
    return moment.astimezone(UTC)


def counted(
    closings: Mapping[str, object] | None,
    directory: Directory,
    now: datetime,
    zones: Zones | None,
) -> Counted | None:
    """The counted rows (:class:`Counted`), or ``None``: no file, a file of another
    directory, one the page would not call current (older than :data:`picture.FRESH` or more
    than :data:`picture.LEAD` ahead), no zones (no story is told on a clock the page does not
    know), or no counted row. A school the zones leave out is counted on the day the page
    lights it (:func:`picture.map_day` with no zone: the day that is today everywhere), its
    zone ``""`` (no clock: a story's clock is the zone most of its schools keep).

    Raises:
        PictureError: the file is malformed.
    """
    if closings is None or zones is None or not closings_read(closings, directory):
        return None
    generated_at = _generated(closings)
    if not -LEAD <= now - generated_at <= FRESH:
        return None
    days = closings.get("days")
    if not isinstance(days, list):
        raise PictureError("closings.json: days is missing")
    points = directory.points
    shown: dict[str, date | None] = {}
    rows: list[tuple[int, int, date, str, int]] = []
    for group in days:
        if not isinstance(group, dict):
            raise PictureError("closings.json: a day is malformed")
        schools, statuses = _rows(group, len(directory.school_ids))
        reasons = group.get("reasons")
        if reasons is None:
            reasons = [None] * len(statuses)
        if not isinstance(reasons, list) or len(reasons) != len(statuses):
            raise PictureError("closings.json: a day's reasons differ from its rows")
        for school, status, reason in zip(schools, statuses, reasons, strict=True):
            if status > 2:  # noqa: PLR2004 - an early dismissal is not counted
                continue
            owner = int(points.district[school])
            known = zones.of(school, -1 if owner == NO_DISTRICT else owner)
            zone = known or ""
            if zone not in shown:
                shown[zone] = map_day(now, known)  # no zone: today everywhere, as the page
            day = shown[zone]
            if day is None or group.get("day") != day.isoformat():
                continue
            code = reason if isinstance(reason, int) and not isinstance(reason, bool) else -1
            rows.append((school, status, day, zone, code))
    if not rows:
        return None
    rows.sort(key=lambda row: row[0])
    return Counted(
        schools=np.asarray([row[0] for row in rows], dtype=np.int64),
        statuses=np.asarray([row[1] for row in rows], dtype=np.int64),
        days=tuple(row[2] for row in rows),
        zones=tuple(row[3] for row in rows),
        reasons=np.asarray([row[4] for row in rows], dtype=np.int64),
        generated_at=generated_at,
    )


def window_at(now: datetime, zone: str) -> tuple[Part, date] | None:
    """The part and story day on ``zone``'s clock at ``now``: ``("m", today)`` in
    :data:`MORNING`, ``("e", tomorrow)`` in :data:`EVENING` (while :data:`EVENING_CLOSINGS`),
    else ``None``."""
    try:
        local = now.astimezone(ZoneInfo(zone))
    except (ValueError, KeyError):
        return None
    clock = local.time().replace(tzinfo=None)
    if MORNING[0] <= clock < MORNING[1]:
        return "m", local.date()
    if EVENING_CLOSINGS and EVENING[0] <= clock < EVENING[1]:
        return "e", local.date() + timedelta(days=1)
    return None


def watch_window(now: datetime) -> Window | None:
    """The storm watch's window at ``now`` (the Python twin of storm-start.sh ``window``):
    morning while any of :data:`WATCH_ZONES` is in [05:30, 09:30), evening while any is in
    [19:00, 21:30), else ``None``."""
    clocks = [now.astimezone(ZoneInfo(zone)).time().replace(tzinfo=None) for zone in WATCH_ZONES]
    if any(MORNING[0] <= clock < MORNING[1] for clock in clocks):
        return "morning"
    if any(EVENING[0] <= clock < EVENING[1] for clock in clocks):
        return "evening"
    return None


class Named(BaseModel):
    """A public school district a report names (New York City's numbered ones are one:
    :data:`NYC`): nearly every school of it inside the area (:func:`mostly_inside`), and every one,
    inside or not, counted with the one status."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    index: int = Field(ge=0)
    name: str = Field(min_length=1, max_length=120)
    status: Literal[0, 1, 2]
    schools: int = Field(ge=1)
    short: str = Field(default="", max_length=120)
    """The name a report writes (:func:`short_names`, :func:`clear_name`)."""
    tag: str = Field(default="", pattern=r"^(#[A-Za-z][A-Za-z0-9]{2,})?$", max_length=40)
    """Its own tag (:func:`district_tag`), in a report about it alone."""

    @property
    def label(self) -> str:
        return self.short or self.name


class Story(BaseModel):
    """A story a storm run may tell, every number from the bytes the page read (the render job
    writes it in its ``story-<n>.json``, :class:`snowlight.social.cards.StormNote`)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: Kind
    slot: str = Field(pattern=SLOT.pattern)
    part: Part
    day: date
    day_word: Literal["today", "tomorrow"]
    zone: str = Field(min_length=1, max_length=64)
    where: str = Field(min_length=1, max_length=120)
    city: str | None = Field(default=None, min_length=1, max_length=60)
    """A metro's city, or the one a district is in or near (:func:`near_city`)."""
    state: str = Field(min_length=1, max_length=40)
    """The state the story's first line names (a name of :data:`picture.STATES`)."""
    tags: tuple[str, ...] = Field(min_length=1, max_length=2)
    fips: tuple[str, ...] = Field(min_length=1, max_length=8)
    closed: int = Field(ge=0)
    delayed: int = Field(ge=0)
    remote: int = Field(ge=0)
    total: int = Field(ge=1)
    named: tuple[Named, ...] = Field(default=(), max_length=NAMED_MAX)
    cause: Cause | None = None
    closings_at: datetime
    predictions_at: datetime | None = None

    @property
    def counts(self) -> tuple[int, int, int]:
        return (self.closed, self.delayed, self.remote)

    @property
    def place(self) -> str:
        """The place its first line and its card lead with (:func:`place_words`); a district
        with no city near leads with its own name (:attr:`Named.label`)."""
        if self.kind == "d" and self.city is None:
            name = self.named[0].label if self.named else self.where
            return f"{name}, {DC_SHOWN if self.state == DC else self.state}"
        return place_words(self.city, self.state)

    @property
    def place_tag(self) -> str:
        """The place's own tag: the city's, or the state's name."""
        if self.city is None:
            return state_name_tag(self.state)
        return city_tag(self.city, self.state)

    @property
    def lit(self) -> int:
        """Every counted school."""
        return sum(self.counts)

    @property
    def lead(self) -> int:
        """The status with the most counted schools (ties: closed, delayed, remote)."""
        counts = self.counts
        return max(range(3), key=lambda status: (counts[status], -status))

    @property
    def lead_word(self) -> str:
        return STATUS_WORDS[self.lead]

    @property
    def lead_count(self) -> int:
        return self.counts[self.lead]

    @property
    def share(self) -> int:
        """The lead status's share of the area's schools, a floor (never more than the count
        gives)."""
        return 100 * self.lead_count // self.total

    @property
    def lit_share(self) -> int:
        """Every counted school's share of the area's schools, a floor."""
        return 100 * self.lit // self.total

    @property
    def most(self) -> bool:
        """Whether the lead status alone holds more than half the area's schools."""
        return 2 * self.lead_count > self.total

    def numbers(self) -> frozenset[int]:
        """Every count a report may say (its one share is :attr:`share`)."""
        return frozenset(n for n in self.counts if n)


def slot_of(  # noqa: PLR0913, PLR0917 - a slot's parts
    kind: Kind, code: str, day: date, part: Part, fips: Sequence[str], near: int | None = None
) -> str:
    """A report's slot (:data:`SLOT`); ``near`` is the rank of the city a district is near."""
    place = code if near is None else f"{code}.{near}"
    return f"storm-{day.isoformat()}-{part}-{kind}{place}-{'.'.join(fips)}"


def parse_slot(slot: str) -> tuple[str, Part, Kind, tuple[str, ...]] | None:
    """A storm slot's day, part, kind and states, or ``None``."""
    found = SLOT.match(slot)
    if found is None:
        return None
    part: Part = "e" if found.group(2) == "e" else "m"
    kind: Kind = found.group(3)  # type: ignore[assignment]
    return found.group(1), part, kind, tuple(found.group(6).split("."))


def worse_slot(slot: str, lead: int) -> str:
    """The slot of the one report that says the status of ``slot``'s place got worse: its own,
    with the new ``lead`` status at the end ("storm-2027-01-07-m-m51-18.21-closed")."""
    return f"{slot}-{STATUS_WORDS[lead]}"


def place_of(slot: str) -> tuple[str, ...] | None:
    """The day, the part and the place a storm slot is about, whatever its status, or ``None``: a
    state is the same place whether its slot said statewide or not."""
    found = SLOT.match(slot)
    if found is None:
        return None
    day, part, kind, code, _, fips = found.groups()
    return day, part, "s" if kind == "w" else kind, code, fips


def in_washington(slot: str) -> bool:
    """Whether a storm slot is of Washington, D.C. or around it: the city's own district, its metro
    or the city told as a state is; no other place has the District of Columbia among its states."""
    found = parse_slot(slot)
    return found is not None and FIPS_OF[DC] in found[3]


def city_of(slot: str) -> tuple[str, str, str] | None:
    """The day, the part and the city (its rank) a storm slot is about: a metro's own, or the one a
    district is near; ``None`` for a state, a district near none and any other slot."""
    found = SLOT.match(slot)
    if found is None:
        return None
    day, part, kind, code, near, _ = found.groups()
    city = code if kind == "m" else near
    return None if city is None else (day, part, city)


@dataclass(slots=True)
class _Lit:
    """The counted rows laid over the whole directory."""

    status: npt.NDArray[np.int64]
    day: npt.NDArray[np.int64]
    zone: list[str | None]
    reason: npt.NDArray[np.int64]


def _spread(rows: Counted, size: int) -> _Lit:
    status = np.full(size, -1, dtype=np.int64)
    day = np.full(size, -1, dtype=np.int64)
    reason = np.full(size, -1, dtype=np.int64)
    zone: list[str | None] = [None] * size
    status[rows.schools] = rows.statuses
    day[rows.schools] = [moment.toordinal() for moment in rows.days]
    reason[rows.schools] = rows.reasons
    for school, name in zip(rows.schools.tolist(), rows.zones, strict=True):
        zone[school] = name
    return _Lit(status, day, zone, reason)


def _clock_of(schools: npt.NDArray[np.int64], lit: _Lit) -> str | None:
    """The zone most of the counted ``schools`` keep (ties: the name that sorts first)."""
    counts = Counter(lit.zone[school] for school in schools.tolist() if lit.zone[school])
    if not counts:
        return None
    most = max(counts.values())
    return min(str(name) for name, n in counts.items() if n == most)


def _entry_cause(entry: object) -> Cause | None:
    if not isinstance(entry, dict) or entry.get("state") != "forecast":
        return None
    why = entry.get("why")
    base = why.get("base") if isinstance(why, dict) else None
    if not isinstance(base, dict):
        return None
    alert, weather = base.get("alert"), base.get("weather")
    if alert in SNOW_ALERTS or weather in SNOW_WEATHER:
        return "snow"
    if alert in COLD_ALERTS or weather in COLD_WEATHER:
        return "cold"
    return None


def cause_of(  # noqa: PLR0913, PLR0917 - the files, the day, the rows and the time
    predictions: Mapping[str, object] | None,
    day: date,
    schools: npt.NDArray[np.int64],
    reasons: npt.NDArray[np.int64],
    directory: Directory,
    now: datetime,
) -> Cause | None:
    """The story's cause, or ``None`` (the normal case). Each counted school's cause is its
    row's reason code when it has one (0 winter storm is snow, 2 extreme cold is cold, any
    other, 1 ice among them, is neither), else, for a public school, its district's entry
    for ``day`` in the predictions file the page read, fresh
    (:func:`picture.predictions_fresh`): snow from a snow alert or snow weather, cold from the
    cold ones; a private school without a
    reason has none. The story's cause is snow when at least one counted public school has
    one and at least half of all its counted schools are snow; else cold the same way; else
    none. No file, a stale or malformed one, gives no cause and never raises."""
    entries: dict[int, object] = {}
    try:
        if predictions is not None and predictions_fresh(predictions, now):
            days = predictions.get("days")
            column = days.index(day.isoformat()) if isinstance(days, list) else -1
            for row in predictions.get("districts") or []:  # type: ignore[attr-defined]
                if isinstance(row, dict) and isinstance(row.get("district"), int):
                    forecasts = row.get("days")
                    if isinstance(forecasts, list) and 0 <= column < len(forecasts):
                        entries[int(row["district"])] = forecasts[column]
    except (PictureError, ValueError, TypeError, AttributeError):
        entries = {}
    district = directory.points.district
    snow = cold = sourced = 0
    for school, code in zip(schools.tolist(), reasons.tolist(), strict=True):
        owner = int(district[school])
        public = owner != NO_DISTRICT
        cause: Cause | None
        if code >= 0:
            cause = "snow" if code in SNOW_REASONS else "cold" if code in COLD_REASONS else None
        elif public:
            cause = _entry_cause(entries.get(owner))
        else:
            cause = None
        snow += cause == "snow"
        cold += cause == "cold"
        sourced += public and cause is not None
    total = len(schools)
    if not sourced or not total:
        return None
    if 2 * snow >= total:
        return "snow"
    if 2 * cold >= total:
        return "cold"
    return None


@dataclass(frozen=True, slots=True)
class _Found:
    kind: Kind
    code: str
    rank: int
    where: str
    tags: tuple[str, ...]
    fips: tuple[str, ...]
    counted: npt.NDArray[np.int64]
    statuses: npt.NDArray[np.int64]
    total: int
    zone: str
    part: Part
    day: date
    city: str | None = None
    state: str = ""
    near: int | None = None
    """The rank of the city a district is near (:func:`near_city`)."""

    @property
    def lit(self) -> int:
        return len(self.counted)

    @property
    def lead(self) -> int:
        counts = [int((self.statuses == status).sum()) for status in range(3)]
        return max(range(3), key=lambda status: (counts[status], -status))

    @property
    def leading(self) -> npt.NDArray[np.int64]:
        """The counted schools in the lead status."""
        schools: npt.NDArray[np.int64] = self.counted[self.statuses == self.lead]
        return schools

    def key(self) -> tuple[Fraction, Fraction, int, int, int]:
        """The order of the areas (:func:`_ranked`): the most schools in the lead status, a delayed
        or remote one counted as half; then its higher exact share, closed before delayed before
        remote, the lower city rank and the lower code."""
        lead, n = self.lead, len(self.leading)
        told = Fraction(n, 1 if lead == 0 else 2)
        return (-told, -Fraction(n, self.total), lead, self.rank, int(self.code))


def _by_district(directory: Directory) -> dict[int, npt.NDArray[np.int64]]:
    district = directory.points.district.astype(np.int64)
    public = np.flatnonzero(district != NO_DISTRICT)
    order = public[np.argsort(district[public], kind="stable")]
    groups = np.split(order, np.flatnonzero(np.diff(district[order])) + 1) if len(order) else []
    return {int(district[group[0]]): group.astype(np.int64) for group in groups if len(group)}


def _named(  # noqa: PLR0913, PLR0917 - the story and the directory's parts
    found: _Found,
    lit: _Lit,
    directory: Directory,
    names_ok: frozenset[int],
    schools_of: Mapping[int, npt.NDArray[np.int64]],
    inside: npt.NDArray[np.bool_],
    cities: Sequence[Anchor],
) -> tuple[Named, ...]:
    """The districts a metro or state story names: nameable, nearly every school of the district
    inside the area (:func:`mostly_inside`) and every one, inside or not, counted on the story day
    with one status; the lead status's first, then by status, most schools and index; at most
    :data:`NAMED_MAX`. New York City is one of them (:func:`new_york_city`)."""
    district = directory.points.district
    owners = {int(district[school]) for school in found.counted.tolist()} & names_ok
    known = {owner: schools_of[owner] for owner in owners if owner in schools_of}
    city = new_york_city(directory, schools_of)
    if city is not None:
        known[-1] = city  # no district's index
    day = found.day.toordinal()
    picked: list[tuple[bool, int, int, int]] = []
    for owner, schools in known.items():
        if not mostly_inside(schools, inside):
            continue
        statuses = lit.status[schools]
        if bool((lit.day[schools] != day).any()) or len(set(statuses.tolist())) != 1:
            continue
        status = int(statuses[0])
        if status < 0:
            continue
        picked.append((status != found.lead, status, -len(schools), owner))
    picked.sort()
    picked = picked[:NAMED_MAX]
    shorts = short_names(
        directory,
        [owner for *_, owner in picked if owner >= 0],
        cities,
        (found.city, found.state),
    )
    return tuple(
        Named(
            index=int(district[known[owner][0]]),
            name=NYC
            if owner < 0
            else district_name(raw_name(directory, owner), district_state(directory, owner)),
            status=status,  # type: ignore[arg-type]
            schools=-size,
            short=NYC if owner < 0 else clear_name(shorts[owner]),
        )
        for _, status, size, owner in picked
    )


def _story(
    found: _Found,
    named: tuple[Named, ...],
    cause: Cause | None,
    closings_at: datetime,
    predictions_at: datetime | None,
) -> Story:
    counts = [int((found.statuses == status).sum()) for status in range(3)]
    return Story(
        kind=found.kind,
        slot=slot_of(found.kind, found.code, found.day, found.part, found.fips, found.near),
        part=found.part,
        day=found.day,
        day_word="today" if found.part == "m" else "tomorrow",
        zone=found.zone,
        where=found.where,
        city=found.city,
        state=found.state,
        tags=found.tags,
        fips=found.fips,
        closed=counts[0],
        delayed=counts[1],
        remote=counts[2],
        total=found.total,
        named=named,
        cause=cause,
        closings_at=closings_at,
        predictions_at=predictions_at,
    )


def _area_found(area: Area, lit: _Lit, now: datetime) -> _Found | None:
    members = area.members
    held = members[lit.status[members] >= 0]
    zone = _clock_of(held, lit)
    window = window_at(now, zone) if zone is not None else None
    if zone is None or window is None:
        return None
    part, day = window
    counted_here = held[lit.day[held] == day.toordinal()]
    counts = [int((lit.status[counted_here] == status).sum()) for status in range(3)]
    n, total = max(counts), len(members)  # the lead status's count (LR-SR16 S-a)
    if area.kind == "m":
        if n < METRO_MIN_LIT or 100 * n < METRO_MIN_SHARE * total:
            return None
        kind: Kind = "m"
    elif (n >= STATE_MIN_LIT and 100 * n >= STATE_MIN_SHARE * total) or (
        n >= SMALL_STATE_MIN_LIT and 100 * n >= SMALL_STATE_MIN_SHARE * total
    ):
        kind = "w" if 100 * n >= STATE_WIDE_SHARE * total else "s"
    else:
        return None
    return _Found(
        kind,
        area.code,
        area.rank,
        area.where,
        area.tags,
        area.fips,
        counted_here,
        lit.status[counted_here],
        total,
        zone,
        part,
        day,
        area.city,
        area.state,
    )


def _district_found(  # noqa: PLR0913, PLR0917, PLR0911 - one reason a return
    owner: int,
    schools: npt.NDArray[np.int64],
    lit: _Lit,
    directory: Directory,
    zones: Zones,
    now: datetime,
    cities: Sequence[Anchor],
) -> _Found | None:
    if len(schools) < DISTRICT_MIN_SCHOOLS:
        return None
    statuses = lit.status[schools]
    if bool((statuses < 0).any()) or len(set(statuses.tolist())) != 1:
        return None
    if int(statuses[0]) != 0 and len(schools) < DISTRICT_MIN_UNCLOSED:
        return None
    name = district_name(raw_name(directory, owner), district_state(directory, owner))
    if words(name) > DISTRICT_NAME_WORDS:
        return None
    code = directory.school_ids[int(schools[0])][:2]
    state = STATES.get(code)
    zone = zones.district.get(owner)
    if state is None or zone is None:
        return None
    window = window_at(now, zone)
    if window is None:
        return None
    part, day = window
    if bool((lit.day[schools] != day.toordinal()).any()):
        return None
    city = near_city(directory, schools, state, cities)
    near = next(
        (each.city.rank for each in cities if (each.city.name, each.state) == (city, state)), None
    )
    return _Found(
        "d", str(owner), 0, name, (tag(code),), (code,), schools, statuses, len(schools),
        zone, part, day, city, state, near,
    )  # fmt: skip


@dataclass(frozen=True, slots=True)
class Told:
    """A story and what its picture is framed on."""

    story: Story
    schools: npt.NDArray[np.int64]
    """The schools the story counts."""


def find(  # noqa: PLR0913 - the live files, the places and the time
    *,
    closings: Mapping[str, object] | None,
    predictions: Mapping[str, object] | None,
    directory: Directory,
    areas: Sequence[Area],
    now: datetime,
    cities: Sequence[Anchor] = (),
) -> Story | None:
    """The best of :func:`framed`'s stories, or ``None`` (a quiet day: nothing posts).

    Raises:
        PictureError: a live file is malformed.
    """
    told = framed(
        closings=closings,
        predictions=predictions,
        directory=directory,
        areas=areas,
        now=now,
        cities=cities,
    )
    return told[0].story if told else None


def framed(  # noqa: PLR0913 - the live files, the places and the time
    *,
    closings: Mapping[str, object] | None,
    predictions: Mapping[str, object] | None,
    directory: Directory,
    areas: Sequence[Area],
    now: datetime,
    cities: Sequence[Anchor] = (),
) -> tuple[Told, ...]:
    """The run's stories, the best first (:func:`_ranked`), none of a state another one holds
    or with half or more of its schools counted by one before it (a district of Indiana in the
    Chicago area), at most :data:`STORIES`, each with its counted schools (the picture frames
    them); empty on a quiet day. ``predictions`` is the file the page was served: each school's
    clock, and the cause; ``cities`` are the ones a district story may lead with
    (:func:`anchors`).

    Raises:
        PictureError: a live file is malformed.
    """
    now = now.astimezone(UTC)
    zones = school_zones(predictions, directory)
    rows = counted(closings, directory, now, zones)
    if rows is None or zones is None:
        return ()
    lit = _spread(rows, len(directory.school_ids))
    names_ok = nameable(directory)
    schools_of = _by_district(directory)
    predictions_at = _predictions_at(predictions)
    owners = {int(directory.points.district[school]) for school in rows.schools.tolist()}
    whole = {
        owner: schools_of[owner]
        for owner in owners - {NO_DISTRICT}
        if owner in names_ok and owner in schools_of
    }
    told: list[Told] = []
    states: set[str] = set()
    for pick, area in _ranked(areas, whole, lit, directory, zones, now, cities):
        if states & set(pick.fips) or any(
            2 * _share_in(pick.counted, one.schools) >= 1 for one in told
        ):
            continue
        named: tuple[Named, ...]
        if area is None:
            named = (_own(pick, directory, cities),)
        else:
            inside = np.zeros(len(directory.school_ids), dtype=np.bool_)
            inside[area.members] = True
            named = _named(pick, lit, directory, names_ok, schools_of, inside, cities)
        cause = _cause(pick, predictions, lit, directory, now)
        story = _story(pick, named, cause, rows.generated_at, predictions_at)
        states |= set(pick.fips)
        told.append(Told(story, pick.counted))
        if len(told) == STORIES:
            break
    return tuple(told)


type _Placed = tuple[_Found, Area | None]
"""A place and its area; a district has none."""


def _ranked(  # noqa: PLR0913, PLR0917 - the places and the live files
    areas: Sequence[Area],
    whole: Mapping[int, npt.NDArray[np.int64]],
    lit: _Lit,
    directory: Directory,
    zones: Zones,
    now: datetime,
    cities: Sequence[Anchor],
) -> Iterator[_Placed]:
    """Every place that makes a story now, the best first. An area that meets its floor gives way
    to the state or the metro that tells its closings better (:func:`_state_or_metro`), to a
    bigger metro beside it (:func:`_apart`) or to the one district nearly all of them are of
    (:func:`_main_district`). What is left stands in the order of :meth:`_Found.key`. After the
    areas come the other districts (of ``whole``, the nameable ones with a counted school:
    :data:`DISTRICT_MIN_SCHOOLS` all closed, or :data:`DISTRICT_MIN_UNCLOSED` all delayed or all
    remote, and a name of :data:`DISTRICT_NAME_WORDS` words or fewer): most schools, then closed
    before delayed before remote, then the lower index. They are looked at only when the areas
    give too few stories."""

    def district(owner: int) -> _Found | None:
        schools = whole.get(owner)
        if schools is None:
            return None
        return _district_found(owner, schools, lit, directory, zones, now, cities)

    found = [(place, area) for area in areas if (place := _area_found(area, lit, now)) is not None]
    placed: dict[tuple[Kind, str], _Placed] = {}
    for place, area in _apart(_state_or_metro(found)):
        one = district(_main_district(place, directory))
        # The city's own district in D.C. may be delayed while the city's other schools are closed.
        alone = one is not None and one.lead == place.lead
        pick: _Placed = (one, None) if one is not None and alone else (place, area)
        placed.setdefault((pick[0].kind, pick[0].code), pick)
    yield from sorted(placed.values(), key=lambda pair: pair[0].key())
    others = [
        one
        for owner in whole
        if ("d", str(owner)) not in placed and (one := district(owner)) is not None
    ]
    for one in sorted(others, key=lambda one: (-one.lit, one.lead, int(one.code))):
        yield one, None


def _share_in(schools: npt.NDArray[np.int64], others: npt.NDArray[np.int64]) -> Fraction:
    """How much of ``schools`` is in ``others`` too."""
    return Fraction(int(np.isin(schools, others).sum()), len(schools))


def _state_or_metro(found: Sequence[_Placed]) -> list[_Placed]:
    """The areas without the states and metros whose closings the other tells better (only places
    of the same lead status are weighed). A state gives way to a metro of a city of its own that
    holds :data:`CITY_SHARE` of its lead count, unless that metro is nearly the whole state
    (:func:`_covers`); the District of Columbia, a city, always does. Any other state's metros give
    way to it: those of its own cities, and one across the line when half or more of the metro's
    schools in the lead status are the state's (New Jersey's closings are no "New York City area"
    report)."""
    states = [place for place, _ in found if place.kind != "m"]
    in_a_city = {
        state.state
        for state, whole in found
        if state.kind != "m"
        for metro, circle in found
        if metro.kind == "m"
        and (metro.state, metro.lead) == (state.state, state.lead)
        and 100 * _share_in(state.leading, metro.leading) >= CITY_SHARE
        and (state.state == DC or not _covers(circle, whole))
    }

    def stays(place: _Found) -> bool:
        if place.kind != "m":
            return place.state not in in_a_city
        return place.state in in_a_city or not any(
            state.lead == place.lead
            and state.state not in in_a_city
            and (state.state == place.state or 2 * _share_in(place.leading, state.leading) >= 1)
            for state in states
        )

    return [pair for pair in found if stays(pair[0])]


def _covers(circle: Area | None, state: Area | None) -> bool:
    """Whether a metro holds :data:`CITY_SHARE` of a state's schools or more."""
    if circle is None or state is None:
        return False
    return 100 * _share_in(state.members, circle.members) >= CITY_SHARE


def _apart(found: Sequence[_Placed]) -> list[_Placed]:
    """The areas without a metro that shares half or more of its counted schools with one that
    comes before it (Aurora with Chicago, Lowell with Boston)."""
    kept: list[_Placed] = []
    for place, area in sorted(found, key=lambda pair: pair[0].key()):
        if place.kind == "m" and any(
            other.kind == "m" and 2 * _share_in(place.counted, other.counted) >= 1
            for other, _ in kept
        ):
            continue
        kept.append((place, area))
    return kept


def _main_district(place: _Found, directory: Directory) -> int:
    """The public district that holds :data:`DISTRICT_SHARE` of an area's lead count or more, or
    :data:`NO_DISTRICT`. When as much of the area's public ones is the District of Columbia's, it
    is that city's own district, which has only about half of its public schools
    (:data:`DC_SCHOOLS`)."""
    owners = Counter(directory.points.district[place.leading].tolist())
    public = [owner for owner in owners.elements() if owner != NO_DISTRICT]
    in_dc = sum(district_state(directory, owner) == FIPS_OF[DC] for owner in public)
    if public and 100 * in_dc >= DISTRICT_SHARE * len(public):
        return next(
            (at for at, id_ in enumerate(directory.district_ids) if id_ == DC_SCHOOLS), NO_DISTRICT
        )
    owner, n = owners.most_common(1)[0]
    return int(owner) if 100 * n >= DISTRICT_SHARE * owners.total() else NO_DISTRICT


def _own(found: _Found, directory: Directory, cities: Sequence[Anchor]) -> Named:
    """The district a story is about, with its own tag."""
    owner = int(found.code)
    short = short_names(directory, [owner], cities)[owner]
    return Named(
        index=owner,
        name=found.where,
        status=found.lead,  # type: ignore[arg-type]
        schools=found.lit,
        short=clear_name(short),
        tag=district_tag(directory, owner, short, found.city, cities),
    )


def _cause(
    found: _Found,
    predictions: Mapping[str, object] | None,
    lit: _Lit,
    directory: Directory,
    now: datetime,
) -> Cause | None:
    """The cause, for a story whose lead status is closed only."""
    if found.lead != 0:
        return None
    return cause_of(
        predictions, found.day, found.counted, lit.reason[found.counted], directory, now
    )


def _predictions_at(predictions: Mapping[str, object] | None) -> datetime | None:
    value = predictions.get("generated_at") if predictions is not None else None
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)
    except ValueError:
        return None

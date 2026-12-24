"""What a post's fresh picture shows, worked out from the live files the deployed map reads.

The picture is taken in the social-post workflow from the real site (:mod:`snowlight.social.
render`): the map alone, every piece of the site's interface hidden, then laid into a branded
card (:mod:`snowlight.social.cards`). Before the browser opens, :func:`choose` reads the same
files the page reads and picks the view:

* **Closings on the map** (only while the facts file marks closings LIVE: while they are not,
  the file is not read at all and nothing is said about closings): when
  ``live/closings.json`` holds schools for the day the map shows each of them (its MAP DAY,
  :func:`map_day`, as ``web/src/data/map-day.ts`` and ``closings.ts`` have it: its own today
  on its district's clock until 3:30 PM there, its tomorrow from then; the clock is its
  district's time zone, or a private school's own, from ``predictions/latest.json``, which
  the render reads for the zones alone, never for a chance while chances are TESTING:
  :func:`school_zones`) under the deployed directory's stamp, the map is
  zoomed (``?at=lat,lon,zoom``) to the window of the picture's size holding the most of them
  at :data:`ZOOM`, then closer (up to :data:`MAX_ZOOM`) while every lit school of the window
  still fits :data:`FIT_BOX` in the middle of the picture, so a few lit schools fill the
  card with their glow and the specks around them instead of a dot in a dark country.
* **Else a high chance** (only while the facts file marks chances LIVE: while they are
  TESTING the site is locked, and no picture gives a chance): when a district's chance of
  no school today is at least :data:`PANEL_MIN_CHANCE`, the district with the highest one,
  framed by its schools on the left of the picture (:data:`DISTRICT_X`), the right side left
  free for the card's number.
  The map draws no chance, so the chance is a number on the card, never on the map.
* **Else a region's city lights** (:func:`calm_regions`, taken by
  :mod:`snowlight.social.render`): one of :data:`REGIONS`, populous windows at a zoom where the
  site draws every school as a faint speck (zoom 5 to 10), rotated by the run's slot of the
  day (:func:`slot_of`) so each of a day's posts opens on a different place.
  The render checks the page drew specks in view and tries the next region when it did not.
* **Else the national map** (only when every region tried failed): the site's dark map,
  near-black land, state lines and city names (dark at any hour: the words never say
  "night"). The site draws no school specks at this zoom (it draws them only between zoom 5
  and 10), so alone it reads as an empty black map.

It also writes :attr:`Picture.shows`, the plain facts about the picture (the time, the place
by state, the counts and the chance), the only things a post may say about it, and the same
facts as fields (:class:`Seen`) for the card. No school, district or person is named. When
``closings.json`` was not read (a 404 while closings are not LIVE, or another directory's
file) nothing is said about closings at all, and neither when the file is older than
:data:`FRESH` (a stopped reader's empty file is no sign that nothing is closed): the picture
is then not current, so the post may not call it so. A chance is shown only from a
predictions file no older than :data:`PREDICTIONS_FRESH`, for the next school day not yet
under way anywhere: the first of the file's own days not under way in any of its districts,
each on its own clock, from :data:`SCHOOL_STARTS` local time (07:30) or from its buses where
they run before that (:func:`chance_day`). So no district is left out of that day by its clock
(at 7:07 AM Central, past 07:30 in the east, the day named is tomorrow, as on every Eastern
panel; at 11:27 AM Central on a Monday it is Tuesday). Then the page's own rule decides,
district by district (:func:`highest_chance`): a district counts for that day only where its
day is not under way and some school of it holds no decision for it in the closings file read,
so a chance already spent is never named as current. A district left out (every school of it
decided the day, or it has no clock the page knows) is never compared over: while one holding
a forecast for the day is left out, the words give the chance as the highest of the districts
that still give one, by count, never of "any" or "every" district (:attr:`Chance.left_out`).
A district is pictured only beside the day its own panel headlines. The
browser is then served exactly the files described, and the render checks the page lit as
many schools as the description counts.
"""

import math
import re
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Final, Literal
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt
from pydantic import BaseModel, ConfigDict, Field

from snowlight.directory.points import NO_DISTRICT, Points

ZOOM: Final = 6.5
"""The widest zoom of a closings view: a few states across on a 1600 x 900 picture."""
MAX_ZOOM: Final = 9.5
"""The closest a closings view zooms in on a few lit schools: a metro area across, where the
site still draws every school around them as a speck."""
FIT_BOX: Final = (800.0, 400.0)
"""The box in the middle of the picture (width, height in pixels) a closings view zoomed past
:data:`ZOOM` keeps every lit school of its window in, clear of the card's corners."""
MIN_SPECKS: Final = 400
"""The schools a closings view zoomed past :data:`ZOOM` holds at least (when a closer view
holds fewer, it steps back by :data:`ZOOM_STEP`), so a few lit schools in the country sit among
the specks of the towns around them, not alone in the dark."""
ZOOM_STEP: Final = 0.25
STORM_ZOOMS: Final = (5.05, 11.5)
"""The widest and the closest a storm report's picture goes (:func:`story_view`): a whole big
state, still with school specks; and a town with its streets, about 20 miles across."""
STORM_BULK: Final = 0.9
"""The share of a story's schools its picture must hold in :data:`STORM_BOXES`: a few far ones
never shrink the rest."""
STORM_WHOLE: Final = 40
"""A story of fewer schools than this shows every one of them, clear of the card's words: a
reader counts the lights against the number."""
STORM_TRIM: Final = 0.3
"""How many zoom levels leaving the far ones out must gain, or all of them set the zoom."""
STORM_NEAR: Final = 0.15
"""And no more far ones are left out than bring it this near the closest."""
STORM_SPECKS: Final = 25
"""The schools of the directory a storm picture holds at least, so other places give the
story's a scale; it steps back by :data:`ZOOM_STEP`, never past :data:`STORM_STEP_BACK`."""
STORM_STEP_BACK: Final = 9.5
STORM_BOXES: Final[tuple[tuple[float, float, float, float], ...]] = (
    (760.0, 90.0, 1510.0, 640.0),
    (90.0, 90.0, 840.0, 810.0),
)
"""Where a storm picture puts its schools (x0, y0, x1, y1 in pixels): beside the card's stamp,
on its right (the usual one), or on its left when that hides fewer of them; both clear of the
stamp's shade and of the logo's in the bottom right corner."""
STORM_STAMPS: Final[tuple[tuple[float, float, float, float], ...]] = (
    (0.0, 0.0, 750.0, 520.0),
    (850.0, 0.0, 1600.0, 520.0),
)
"""The corner the stamp takes with each of :data:`STORM_BOXES`."""
CHANCE_CLOSE: Final = 9.0
"""From this zoom in the site draws every school as a white mark (web/src/map/basemap/dots.ts),
which would outshine the soft lights of a chance card: there the card draws the schools outside
its story itself, small and gray (:attr:`ChancePicture.others`)."""
MOSTLY: Final = 0.5
"""A description says "mostly" of states only when they hold more than this share."""
SECOND_STATE: Final = 0.15
"""The least share a second state needs to be named beside the first."""
WIDTH: Final = 1600
HEIGHT: Final = 900
TILE: Final = 512
"""MapLibre's tile size in CSS pixels: the world is ``TILE * 2**zoom`` pixels across."""
PANEL_MIN_CHANCE: Final = 0.10
"""The chance of no school that earns a district's view instead of the national map."""
DISTRICT_X: Final = 0.34
"""Where a district's schools are centered across the picture (the card's text goes right)."""
DISTRICT_BOX: Final = (520.0, 560.0)
"""The most a district's schools may span in the picture, in pixels (width, height)."""
DISTRICT_ZOOMS: Final = (7.0, 12.0)
FRESH: Final = timedelta(minutes=20)
"""How old a closings file may be and still be called live (web/src/state/freshness.ts)."""
LEAD: Final = timedelta(minutes=2)
"""How far ahead of the clock a closings file may be stamped and still be live (the same)."""
PREDICTIONS_FRESH: Final = timedelta(minutes=90)
"""How old a predictions file may be and still be shown (web/src/data/school-day.ts)."""
PREDICTIONS_AHEAD: Final = timedelta(minutes=15)
"""How far ahead of the clock a predictions file may be stamped (the same)."""
SCHOOL_STARTS: Final = time(7, 30)
"""From 07:30 on a district's own clock (or from its buses, where they run before that) a
school day is under way there: its chance is spent, and the next one's shows (web/src/app/
chance.ts ``UNDER_WAY_AT`` and ``underWay``, the same rule for the page's panel and area)."""
EAST_OFFSET: Final = timedelta(hours=-4)
WEST_OFFSET: Final = timedelta(hours=-8)
SHOWN_ZONE: Final = ZoneInfo("America/Chicago")
"""The zone the picture's browser, its description and its card tell time in."""
ZONE_SHORT: Final = "CT"
MAX_CANDIDATES: Final = 2000
STATUS_KEYS: Final = ("closed", "delayed", "remote", "early_dismissal")
STATUS_WORDS: Final = ("closed", "delayed", "remote", "dismissing early")
ANNOUNCED: Final = frozenset({0, 1, 2})
"""The statuses a chance card draws as already announced: closed, delayed and remote."""

STATES: Final[Mapping[str, str]] = {
    "01": "Alabama", "02": "Alaska", "04": "Arizona", "05": "Arkansas", "06": "California",
    "08": "Colorado", "09": "Connecticut", "10": "Delaware", "11": "the District of Columbia",
    "12": "Florida", "13": "Georgia", "15": "Hawaii", "16": "Idaho", "17": "Illinois",
    "18": "Indiana", "19": "Iowa", "20": "Kansas", "21": "Kentucky", "22": "Louisiana",
    "23": "Maine", "24": "Maryland", "25": "Massachusetts", "26": "Michigan", "27": "Minnesota",
    "28": "Mississippi", "29": "Missouri", "30": "Montana", "31": "Nebraska", "32": "Nevada",
    "33": "New Hampshire", "34": "New Jersey", "35": "New Mexico", "36": "New York",
    "37": "North Carolina", "38": "North Dakota", "39": "Ohio", "40": "Oklahoma", "41": "Oregon",
    "42": "Pennsylvania", "44": "Rhode Island", "45": "South Carolina", "46": "South Dakota",
    "47": "Tennessee", "48": "Texas", "49": "Utah", "50": "Vermont", "51": "Virginia",
    "53": "Washington", "54": "West Virginia", "55": "Wisconsin", "56": "Wyoming",
}  # fmt: skip
"""State names by the FIPS code a public school's or district's NCES id starts with."""

type Kind = Literal["closings", "district", "national", "region", "chance"]
"""``region`` is a calm view at a chosen place and zoom: a post's view when nothing is lit
(:func:`calm_regions`), or one asked for by hand for the image library."""


@dataclass(frozen=True, slots=True)
class Region:
    """A populous window the map shows as city lights (every school a faint speck)."""

    place: str
    lat: float
    lon: float
    zoom: float

    @property
    def query(self) -> str:
        return f"?at={self.lat:.4f},{self.lon:.4f},{self.zoom:g}"


REGIONS: Final[tuple[Region, ...]] = (
    Region("the Northeast corridor", 40.6000, -74.4000, 6.6),
    Region("the Great Lakes", 42.3000, -85.2000, 6.3),
    Region("the Mid-Atlantic", 38.9000, -77.6000, 7.0),
    Region("the Texas triangle", 30.6000, -96.9000, 6.8),
    Region("the Front Range", 39.7000, -105.0000, 7.4),
    Region("the Pacific Northwest", 46.9000, -122.6000, 7.0),
    Region("Southern California", 33.9000, -117.8000, 7.4),
)
"""The calm views a post may take when nothing is lit, each at a zoom between 5 and 10 (where
the site draws school specks), rotated by the run's slot of the day: morning, noon and evening
(:func:`calm_regions`, :func:`slot_of`)."""
REGION_TRIES: Final = 2
"""How many regions one render attempt tries before it takes the national map."""

FILE: Final = "picture.png"
NOTE: Final = "picture.json"


class PictureError(ValueError):
    """A live file is not what the page reads (the picture would not match its words)."""


@dataclass(frozen=True, slots=True)
class Directory:
    """The deployed directory: ``schools/meta.json`` ids and ``points.bin``."""

    generated_on: str
    school_ids: tuple[str, ...]
    district_ids: tuple[str, ...]
    points: Points
    district_names: tuple[str, ...] = ()
    """``meta.json`` ``districts.names``, as the directory writes them (storm reports name
    public school districts by these)."""

    def stamp(self) -> dict[str, object]:
        return {
            "generated_on": self.generated_on,
            "schools": len(self.school_ids),
            "districts": len(self.district_ids),
        }


class Box(BaseModel):
    """A box in the 1600 x 900 picture, in pixels."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    x0: float
    y0: float
    x1: float
    y1: float


class Counts(BaseModel):
    """Lit schools by status (the four the map draws)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    closed: int = Field(ge=0)
    delayed: int = Field(ge=0)
    remote: int = Field(ge=0)
    early_dismissal: int = Field(ge=0)

    @property
    def total(self) -> int:
        return self.closed + self.delayed + self.remote + self.early_dismissal

    def as_list(self) -> list[int]:
        return [self.closed, self.delayed, self.remote, self.early_dismissal]


class Chance(BaseModel):
    """A chance of no school the card may show as a number (the map draws none)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    text: str = Field(pattern=r"^(<1|>99|[1-9][0-9]?)%$")
    """As the page writes it (:func:`chance_text`)."""
    day: date
    scope: Literal["district", "highest"]
    """``district``: the pictured district's, the highest of the districts counted;
    ``highest``: the highest of the districts counted, not pictured (the national view)."""
    districts: int = Field(ge=1)
    """How many districts still give a chance that day (:attr:`Highest.districts`)."""
    left_out: int = Field(ge=0)
    """How many more districts hold a forecast for that day that the page no longer gives
    (:attr:`Highest.left_out`). While any does, no words call the chance the highest of "any"
    district or say it of "every" district: they say it of the :attr:`districts` districts
    that still give one."""
    at_most: bool
    """Whether the highest chance rounds to 1% or less ("at most 1%" in every district counted)."""


class Seen(BaseModel):
    """The picture's facts as fields: everything a card may print, filled by code."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    in_view: Counts | None = None
    """Closings view: the lit schools inside the picture, by status."""
    states: tuple[str, ...] = Field(default=(), max_length=2)
    """Closings view: the states most of the lit schools in view are in, most first, only as
    :func:`_states` names them by share."""
    states_hold_all: bool = False
    """Closings view: every lit school in view is in :attr:`states` (one lit school, or all in
    one state), so a card says "In Nevada", never "Mostly Nevada"."""
    lit: int = Field(default=0, ge=0)
    """How many schools the map lights across the country."""
    closings_at: datetime | None = None
    """When the closings file was written (closings view)."""
    closings_read: bool = False
    """Whether the page read a closings file of the deployed directory (not a 404)."""
    chance: Chance | None = None
    state: str | None = None
    """District view: the district's state."""
    focus: Box | None = None
    """District view: the box its schools span in the picture."""
    place: str | None = Field(default=None, max_length=60)
    """Region view: the place's plain name. Closings view whose lit schools name no state by
    share: the states most of the view's public schools are in ("New Mexico"), said as the
    view's place ("over New Mexico"), never as where the lit schools are."""
    spots: tuple[tuple[int, int], ...] = ()
    """Closings view: where each lit school in view sits in the picture (x, y pixels), so a
    card's words are measured against every one of them (:func:`snowlight.social.cards.cover`)."""
    marks: tuple[tuple[int, int, int], ...] = ()
    """A storm report's view: where each school the story counts sits in the picture and its
    status (x, y, 0 closed, 1 delayed, 2 remote): the card draws these brighter. A chance
    post's: every school in view that already announced."""


@dataclass(frozen=True, slots=True)
class Picture:
    """The view to take and what it shows."""

    kind: Kind
    query: str
    """The page address's query, from ``?``, or empty for the national map."""
    shows: str
    taken_at: datetime
    current: bool
    """Whether the post may call what it shows current (a closings file older than
    :data:`FRESH` is not)."""
    lit: int
    """How many schools the page lights, across the country (the render checks it)."""
    seen: Seen


def today_everywhere(now: datetime) -> date | None:
    """The day that is today in every contiguous US zone, or ``None`` (04:00-08:00 UTC)."""
    east = (now + EAST_OFFSET).date()
    west = (now + WEST_OFFSET).date()
    return east if east == west else None


MAP_DAY_TURN: Final = time(15, 30)
"""When a school's map day turns to its tomorrow: 3:30 PM on its own clock (web/src/data/
map-day.ts ``MAP_DAY_TURN``, an owner decision of Nov 9, 2026)."""
UNREAD_ZONE: Final = "*"
"""The clock of a school in the contiguous US while the page has no zones for the directory
(map-day.ts ``UNREAD_ZONE``): the day that is today everywhere, only while every contiguous
clock's map day is that day too (about 08:00 to 20:30 UTC), else none."""
UNKNOWN_ZONE: Final = "?"
"""The clock of a school outside the contiguous US while the page has no zones (map-day.ts
``UNKNOWN_ZONE``): no day, so it lights none."""
CONTIGUOUS_ZONES: Final = (
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Phoenix",
    "America/Los_Angeles",
)
"""The five clocks every school in the contiguous US keeps (map-day.ts ``CONTIGUOUS``)."""


def in_contiguous(lon: float, lat: float) -> bool:
    """Whether a place is in the contiguous US, by the site's box (map-day.ts
    ``inContiguous``)."""
    return 24.3 <= lat <= 49.5 and -125.0 <= lon <= -66.8  # noqa: PLR2004


def map_day(now: datetime, zone: str | None) -> date | None:
    """A school's map day at ``now`` (map-day.ts ``mapDay``, the one rule the site's glow
    follows): its today before 3:30 PM on its clock (:data:`MAP_DAY_TURN`), its tomorrow from
    then; with no zone, the day that is today everywhere (:func:`today_everywhere`, none
    overnight); with :data:`UNREAD_ZONE`, the day that is today everywhere only while it is
    every contiguous clock's map day too; none for :data:`UNKNOWN_ZONE` or a zone this machine
    does not know."""
    if zone is None:
        return today_everywhere(now)
    if zone == UNREAD_ZONE:
        today = today_everywhere(now)
        if today is None:
            return None
        return today if all(map_day(now, name) == today for name in CONTIGUOUS_ZONES) else None
    try:
        clock_there = now.astimezone(ZoneInfo(zone))
    except (ValueError, KeyError):  # ZoneInfoNotFoundError is a KeyError
        return None
    day = clock_there.date()
    turned = (clock_there.hour, clock_there.minute) >= (MAP_DAY_TURN.hour, MAP_DAY_TURN.minute)
    return day + timedelta(days=1) if turned else day


@dataclass(frozen=True, slots=True)
class Zones:
    """Each school's time zone, as ``predictions/latest.json`` gives it (map-day.ts
    ``MapZones``): its district's, or a private school's own."""

    district: Mapping[int, str]
    school: Mapping[int, str]

    def of(self, school: int, district: int) -> str | None:
        """A school's zone (map-day.ts ``zoneOf``): its district's (``district`` is -1 for
        none), else its own entry's; ``None`` where the file gives none."""
        return self.district.get(district) if district >= 0 else self.school.get(school)


def _known_zone(name: object) -> bool:
    if not isinstance(name, str) or not name:
        return False
    try:
        ZoneInfo(name)
    except (ValueError, KeyError):  # ZoneInfoNotFoundError is a KeyError
        return False
    return True


def school_zones(predictions: Mapping[str, object] | None, directory: Directory) -> Zones | None:
    """The zones the page lights each school's day by, from the predictions file it is served
    (live.ts ``toldZones``, map-day.ts ``zonesOf``); ``None`` when it has none for the
    directory: no file (a 404), a file the page does not read (``parsePredictions``: not
    schema 1, or a zone it cannot read), or one for another directory. The page then tells a
    school's day by :data:`UNREAD_ZONE` in the contiguous US and :data:`UNKNOWN_ZONE`
    elsewhere. The file's age is no matter: a district's clock does not age."""
    if predictions is None or predictions.get("schema_version") != 1:
        return None
    if _stamp(predictions.get("directory")) != directory.stamp():
        return None
    try:
        return _zones_of(predictions)
    except ValueError:
        return None


def _stamp(value: object) -> dict[str, object] | None:
    """The directory stamp the page reads from a file (map-day.ts ``parseStamp``): its day and
    counts alone, so a key the page does not read never parts the two (``zonesFor`` compares
    only these three); ``None`` for one the page does not read, which it refuses the file for."""
    if not isinstance(value, Mapping):
        return None
    day = value.get("generated_on")
    if not isinstance(day, str) or not _LOCAL_DATE.fullmatch(day):
        return None
    try:
        return {
            "generated_on": day,
            "schools": _index(value.get("schools")),
            "districts": _index(value.get("districts")),
        }
    except ValueError:
        return None


def _index(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= _MAX_INDEX:
        raise ValueError("not an index")
    return value


_INSTANT: Final = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z")
_LOCAL_DATE: Final = re.compile(r"\d{4}-\d{2}-\d{2}")
_MAX_INDEX: Final = 4_294_967_294
_REASONS: Final = 8
_CHANCES: Final = (0.01, 0.99)
"""A chance of no school the page reads: never a certainty (map-day.ts ``isChance``)."""


def _reads_instant(value: object) -> bool:
    """A UTC instant the page reads (instant.ts ``parseInstant``): "2026-11-13T22:30:00Z"."""
    if not isinstance(value, str) or not _INSTANT.fullmatch(value):
        return False
    try:
        datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")
    except ValueError:
        return False
    return True


def _days(value: object) -> list[str]:
    """The file's days, consecutive and today first (map-day.ts ``parsePredictions``).

    Raises:
        ValueError: none, or one the page does not read.
    """
    if not isinstance(value, list) or not value:
        raise ValueError("no days")
    days: list[str] = []
    for day in value:
        if not isinstance(day, str) or not _LOCAL_DATE.fullmatch(day):
            raise ValueError("a day the page does not read")
        try:
            parsed = date.fromisoformat(day)
        except ValueError as error:
            raise ValueError("a day the page does not read") from error
        if days and parsed != date.fromisoformat(days[-1]) + timedelta(days=1):
            raise ValueError("the days are not consecutive")
        days.append(day)
    return days


def _reads_forecast(value: object) -> bool:
    """One day of a district or one outlook as the page reads it (map-day.ts ``parseForecast``)."""
    if not isinstance(value, dict):
        return False
    if value.get("state") == "no_threat":
        return True
    if value.get("state") != "forecast":
        return False
    chance, delay, reasons = value.get("p_no_school"), value.get("p_delay"), value.get("reasons")

    def probability(number: object) -> bool:
        return (
            isinstance(number, int | float)
            and not isinstance(number, bool)
            and math.isfinite(number)
            and 0 <= number <= 1
        )

    return (
        probability(chance)
        and _CHANCES[0] <= float(chance) <= _CHANCES[1]  # type: ignore[arg-type]
        and probability(delay)
        and isinstance(reasons, list)
        and all(
            isinstance(reason, int) and not isinstance(reason, bool) and 0 <= reason < _REASONS
            for reason in reasons
        )
    )


def _zones_of(predictions: Mapping[str, object]) -> Zones:
    """Each district's and private school's zone in a predictions file, read only where the page
    reads the whole file (map-day.ts ``parsePredictions``): its time, its days, every district's
    forecasts and every private school's row and outlooks, so the picture never lights by zones
    a page that refused the file lights without.

    Raises:
        ValueError: the page would not read the file (a row or a zone is malformed).
    """
    if not _reads_instant(predictions.get("generated_at")):
        raise ValueError("no time the page reads")
    count = len(_days(predictions.get("days")))
    districts = predictions.get("districts")
    # A section that is missing or null is empty, as the page's ``?? []`` reads it.
    schools, names, outlooks = (
        [] if predictions.get(name) is None else predictions.get(name)
        for name in ("schools", "zones", "outlooks")
    )
    if not isinstance(districts, list) or not isinstance(schools, list):
        raise ValueError("no districts")
    if not isinstance(names, list) or not all(_known_zone(name) for name in names):
        raise ValueError("a zone the page cannot read")
    if not isinstance(outlooks, list) or not all(_reads_forecast(outlook) for outlook in outlooks):
        raise ValueError("an outlook the page cannot read")
    return Zones(_district_zones(districts, count), _school_zones(schools, names, outlooks, count))


def _district_zones(districts: list[object], count: int) -> dict[int, str]:
    """Each district's zone, where every row and day reads (map-day.ts ``parsePredictions``).

    Raises:
        ValueError: a row the page would not read.
    """
    by_district: dict[int, str] = {}
    for row in districts:
        zone = row.get("time_zone") if isinstance(row, dict) else None
        if not isinstance(row, dict) or not _known_zone(zone):
            raise ValueError("a district is malformed")
        forecasts = row.get("days")
        if not isinstance(forecasts, list) or len(forecasts) != count:
            raise ValueError("a district's days are not the file's")
        if not all(_reads_forecast(forecast) for forecast in forecasts):
            raise ValueError("a district's forecast the page cannot read")
        by_district[_index(row.get("district"))] = str(zone)
    return by_district


def _school_zones(
    schools: list[object], names: list[object], outlooks: list[object], count: int
) -> dict[int, str]:
    """Each private school's zone, where the section reads (map-day.ts ``parseSchools``): each
    school once and sorted, its zone and each day's outlook named within the file's.

    Raises:
        ValueError: a row the page would not read.
    """
    by_school: dict[int, str] = {}
    previous = -1
    for row in schools:
        if not isinstance(row, dict):
            raise ValueError("a private school is malformed")
        school = _index(row.get("school"))
        if school <= previous:
            raise ValueError("the private schools are not sorted")
        previous = school
        place = _index(row.get("zone"))
        if place >= len(names):
            raise ValueError("a private school's zone is past the file's zones")
        named = row.get("days")
        if not isinstance(named, list) or len(named) != count:
            raise ValueError("a private school's days are not the file's")
        if not all(_index(index) < len(outlooks) for index in named):
            raise ValueError("a private school's day is past the file's outlooks")
        by_school[school] = str(names[place])
    return by_school


def clock(moment: datetime) -> str:
    """The time in the shown zone, with the zone: "6:42 AM CT"."""
    local = moment.astimezone(SHOWN_ZONE)
    hour = local.hour % 12 or 12
    return f"{hour}:{local.minute:02d} {'AM' if local.hour < 12 else 'PM'} {ZONE_SHORT}"  # noqa: PLR2004


def _clock(moment: datetime) -> str:
    return clock(moment).removesuffix(ZONE_SHORT) + "Central time"


def _day(moment: datetime) -> str:
    local = moment.astimezone(SHOWN_ZONE)
    return f"{local:%B} {local.day}, {local.year}"


def _instant(value: object, what: str) -> datetime:
    if not isinstance(value, str):
        raise PictureError(f"{what}: generated_at is missing")
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise PictureError(f"{what}: generated_at does not parse") from None
    if moment.tzinfo is None:
        raise PictureError(f"{what}: generated_at has no zone")
    return moment.astimezone(UTC)


def _rows(group: Mapping[str, object], count: int) -> tuple[list[int], list[int]]:
    gaps = group.get("gaps")
    statuses = group.get("statuses")
    if not isinstance(gaps, list) or not isinstance(statuses, list) or len(gaps) != len(statuses):
        raise PictureError("closings.json: a day's columns differ")
    schools: list[int] = []
    previous = -1
    for gap, status in zip(gaps, statuses, strict=True):
        if not isinstance(gap, int) or not isinstance(status, int) or not 0 <= status <= 3:  # noqa: PLR2004
            raise PictureError("closings.json: a row is malformed")
        if gap < 0:  # a school once, in index order (closings.schema.json: gaps are >= 0)
            raise PictureError("closings.json: a row's gap is negative")
        previous += 1 + gap
        if previous >= count:
            raise PictureError("closings.json: a school index is past the directory")
        schools.append(previous)
    return schools, [int(status) for status in statuses]


@dataclass(frozen=True, slots=True)
class Lit:
    """The schools the map lights, and the days their lit rows are for (each school's own map
    day: one day, or two in the hours some clocks are past 3:30 PM and others not)."""

    days: frozenset[date]
    schools: npt.NDArray[np.int64]
    statuses: npt.NDArray[np.int64]
    generated_at: datetime
    each: tuple[date, ...]
    """The day of each school's row, in the order of :attr:`schools`."""


def closings_read(closings: Mapping[str, object] | None, directory: Directory) -> bool:
    """Whether the page reads this closings file at all (one of the deployed directory)."""
    return closings is not None and closings.get("directory") == directory.stamp()


def lit_schools(
    closings: Mapping[str, object] | None,
    directory: Directory,
    now: datetime,
    zones: Zones | None = None,
) -> Lit | None:
    """The schools the page lights at ``now`` (closings.ts ``lightAndSee``): each school with a
    row on its own map day (:func:`map_day`), by its zone in ``zones`` (:func:`school_zones`),
    or without them by :data:`UNREAD_ZONE` in the contiguous US and :data:`UNKNOWN_ZONE`
    elsewhere; at most one row a school, in school order. ``None`` when it lights none (no
    file, a file under another directory, or no row on any school's map day).

    Raises:
        PictureError: the file is malformed.
    """
    if closings is None:
        return None
    generated_at = _instant(closings.get("generated_at"), "closings.json")
    if not closings_read(closings, directory):
        return None
    days = closings.get("days")
    if not isinstance(days, list):
        raise PictureError("closings.json: days is missing")
    points = directory.points
    shown: dict[str | None, date | None] = {}
    picked: list[tuple[int, int, date]] = []
    for group in days:
        if not isinstance(group, dict):
            raise PictureError("closings.json: a day is malformed")
        schools, statuses = _rows(group, len(directory.school_ids))
        for school, status in zip(schools, statuses, strict=True):
            owner = int(points.district[school])
            district = -1 if owner == NO_DISTRICT else owner
            if zones is not None:
                zone = zones.of(school, district)
            elif in_contiguous(points.lon_e6[school] / 1e6, points.lat_e6[school] / 1e6):
                zone = UNREAD_ZONE
            else:
                zone = UNKNOWN_ZONE
            if zone not in shown:
                shown[zone] = map_day(now, zone)
            day = shown[zone]
            if day is not None and group.get("day") == day.isoformat():
                picked.append((school, status, day))
    if not picked:
        return None
    picked.sort(key=lambda row: row[0])
    return Lit(
        days=frozenset(day for _, _, day in picked),
        schools=np.asarray([school for school, _, _ in picked], dtype=np.int64),
        statuses=np.asarray([status for _, status, _ in picked], dtype=np.int64),
        generated_at=generated_at,
        each=tuple(day for _, _, day in picked),
    )


def project(
    lon: npt.NDArray[np.float64], lat: npt.NDArray[np.float64], zoom: float
) -> tuple[npt.NDArray[np.float64], npt.NDArray[np.float64]]:
    """Web Mercator world pixels at ``zoom``, as MapLibre draws them (512-pixel tiles)."""
    world = TILE * 2.0**zoom
    x = (lon + 180.0) / 360.0 * world
    sin = np.sin(np.radians(np.clip(lat, -85.05, 85.05)))
    y = (0.5 - np.log((1 + sin) / (1 - sin)) / (4 * np.pi)) * world
    return x, y


def unproject(x: float, y: float, zoom: float) -> tuple[float, float]:
    """The (lon, lat) of world pixel ``(x, y)`` at ``zoom``."""
    world = TILE * 2.0**zoom
    lon = x / world * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / world))))
    return lon, lat


def _held(points: Points, center: tuple[float, float], zoom: float) -> int:
    """How many of the directory's schools a picture at ``center`` (lon, lat) and ``zoom``
    holds."""
    x, y = project(
        points.lon_e6.astype(np.float64) / 1e6, points.lat_e6.astype(np.float64) / 1e6, zoom
    )
    cx, cy = project(np.array([center[0]]), np.array([center[1]]), zoom)
    return int(((np.abs(x - cx[0]) <= WIDTH / 2) & (np.abs(y - cy[0]) <= HEIGHT / 2)).sum())


def _fit(
    lon: npt.NDArray[np.float64], lat: npt.NDArray[np.float64], points: Points
) -> tuple[tuple[float, float], float] | None:
    """The center (lon, lat) and zoom past :data:`ZOOM` (at most :data:`MAX_ZOOM`, two
    decimals, rounded down) at which every point fits :data:`FIT_BOX` in the middle of the
    picture, stepped back while the picture holds fewer than :data:`MIN_SPECKS` of the
    directory's schools; ``None`` when they span too much to zoom past :data:`ZOOM`."""
    x, y = project(lon, lat, 0.0)
    span_x = max(float(x.max() - x.min()), 1e-12)
    span_y = max(float(y.max() - y.min()), 1e-12)
    fit = math.log2(min(FIT_BOX[0] / span_x, FIT_BOX[1] / span_y))
    # Two decimals, as a link carries a zoom (web/src/state/url.ts), rounded down to fit.
    zoom = math.floor(min(fit, MAX_ZOOM) * 100) / 100
    if zoom <= ZOOM:
        return None
    # The middle of the points, in world pixels at zoom 0 (the same place at every zoom).
    center = unproject(float(x.min() + x.max()) / 2, float(y.min() + y.max()) / 2, 0.0)
    while zoom - ZOOM_STEP > ZOOM and _held(points, center, zoom) < MIN_SPECKS:
        zoom = round(zoom - ZOOM_STEP, 2)
    return center, zoom


def busiest_view(
    lon: npt.NDArray[np.float64], lat: npt.NDArray[np.float64]
) -> tuple[tuple[float, float], npt.NDArray[np.bool_]]:
    """The center (lon, lat) of the picture-sized window at :data:`ZOOM` holding the most
    points, and which points it holds. Candidates are the points themselves (every k-th one
    past :data:`MAX_CANDIDATES`); ties go to the earlier point, so the choice is repeatable."""
    x, y = project(lon, lat, ZOOM)

    def inside(cx: float, cy: float) -> npt.NDArray[np.bool_]:
        held: npt.NDArray[np.bool_] = (np.abs(x - cx) <= WIDTH / 2) & (np.abs(y - cy) <= HEIGHT / 2)
        return held

    step = max(1, len(x) // MAX_CANDIDATES)
    best = -1
    center = (float(x[0]), float(y[0]))
    for index in range(0, len(x), step):
        count = int(inside(float(x[index]), float(y[index])).sum())
        if count > best:
            best, center = count, (float(x[index]), float(y[index]))
    held = inside(*center)
    # Centered on the lit schools it holds, which keeps (nearly) all of them in view.
    moved = (float(x[held].mean()), float(y[held].mean()))
    moved_held = inside(*moved)
    if int(moved_held.sum()) >= int(held.sum()):
        center, held = moved, moved_held
    return unproject(center[0], center[1], ZOOM), held


def _states(ids: Sequence[str]) -> list[str]:
    """The states most of ``ids`` are in, by share of all of them (a private school's id names
    no state, so it counts against every state): the top two when together they hold more
    than :data:`MOSTLY` and the second at least :data:`SECOND_STATE`; else the top one when
    it alone holds more than :data:`MOSTLY`; else none, so "mostly" is never said of a mix."""
    if not ids:
        return []
    counts = Counter(STATES.get(school[:2]) for school in ids if len(school) == 12)  # noqa: PLR2004
    counts.pop(None, None)
    top = [(name, count / len(ids)) for name, count in counts.most_common(2) if name is not None]
    if len(top) == 2 and top[1][1] >= SECOND_STATE and top[0][1] + top[1][1] > MOSTLY:  # noqa: PLR2004
        return [top[0][0], top[1][0]]
    if top and top[0][1] > MOSTLY:
        return [top[0][0]]
    return []


def _and(names: Sequence[str]) -> str:
    return " and ".join(names)


def _counts(statuses: npt.NDArray[np.int64]) -> Counts:
    counts = np.bincount(statuses, minlength=4)
    return Counts(
        closed=int(counts[0]),
        delayed=int(counts[1]),
        remote=int(counts[2]),
        early_dismissal=int(counts[3]),
    )


def _schools(count: int) -> str:
    return f"{count} {'school' if count == 1 else 'schools'}"


def _status_counts(counts: Counts) -> str:
    values = counts.as_list()
    return ", ".join(f"{values[code]} {STATUS_WORDS[code]}" for code in range(4) if values[code])


def _box_zoom(
    x: npt.NDArray[np.float64],
    y: npt.NDArray[np.float64],
    box: tuple[float, float, float, float],
) -> float:
    """The zoom at which the points (world pixels at zoom 0) just fit ``box``."""
    span_x = max(float(x.max() - x.min()), 1e-12)
    span_y = max(float(y.max() - y.min()), 1e-12)
    return math.log2(min((box[2] - box[0]) / span_x, (box[3] - box[1]) / span_y))


def _framed(x: npt.NDArray[np.float64], y: npt.NDArray[np.float64]) -> npt.NDArray[np.bool_]:
    """Which of a story's schools (world pixels at zoom 0) set its picture's zoom: all of
    them, unless they are :data:`STORM_WHOLE` or more and leaving out the farthest from their
    middle, at most a tenth of them (:data:`STORM_BULK`), brings the rest
    :data:`STORM_TRIM` closer; then as few as that takes (:data:`STORM_NEAR`)."""
    mask = np.ones(len(x), dtype=np.bool_)
    if len(x) < STORM_WHOLE:
        return mask
    order = np.argsort(np.hypot(x - np.median(x), y - np.median(y)), kind="stable")
    least = max(1, math.ceil(STORM_BULK * len(x)))
    zooms = {
        held: min(_box_zoom(x[order[:held]], y[order[:held]], STORM_BOXES[0]), STORM_ZOOMS[1])
        for held in range(least, len(x) + 1)
    }
    if zooms[least] - zooms[len(x)] >= STORM_TRIM:
        held = max(held for held, zoom in zooms.items() if zoom >= zooms[least] - STORM_NEAR)
        mask[order[held:]] = False
    return mask


def story_view(
    lon: npt.NDArray[np.float64], lat: npt.NDArray[np.float64], points: Points
) -> tuple[tuple[float, float], float]:
    """The center (lon, lat) and zoom of a storm report's picture: the story's schools fill
    the part of the card its stamp leaves free (:data:`STORM_BOXES`), as close as
    :data:`STORM_ZOOMS` lets them (:func:`_framed`: a few far ones do not count). The first
    box, unless the second's stamp hides fewer of the far ones."""
    x, y = project(lon, lat, 0.0)
    mask = _framed(x, y)
    low, high = STORM_ZOOMS
    mid_x = float(x[mask].min() + x[mask].max()) / 2
    mid_y = float(y[mask].min() + y[mask].max()) / 2
    best: tuple[int, tuple[float, float], float] | None = None
    for box, stamp in zip(STORM_BOXES, STORM_STAMPS, strict=True):
        # Two decimals, as a link carries a zoom, rounded down to fit.
        zoom = math.floor(min(max(_box_zoom(x[mask], y[mask], box), low), high) * 100) / 100
        zoom = max(zoom, low)
        while True:
            scale = 2.0**zoom
            shift_x = (box[0] + box[2]) / 2 - WIDTH / 2
            shift_y = (box[1] + box[3]) / 2 - HEIGHT / 2
            center = unproject(mid_x - shift_x / scale, mid_y - shift_y / scale, 0.0)
            if zoom <= STORM_STEP_BACK or _held(points, center, zoom) >= STORM_SPECKS:
                break
            zoom = round(max(zoom - ZOOM_STEP, STORM_STEP_BACK), 2)
        at_x = (x - mid_x) * scale + (box[0] + box[2]) / 2
        at_y = (y - mid_y) * scale + (box[1] + box[3]) / 2
        hidden = int(
            (
                (at_x >= stamp[0]) & (at_x <= stamp[2]) & (at_y >= stamp[1]) & (at_y <= stamp[3])
            ).sum()
        )
        if best is None or hidden < best[0]:
            best = hidden, center, zoom
    assert best is not None  # noqa: S101 - there are two boxes
    return best[1], best[2]


def story_picture(
    frame: npt.NDArray[np.int64], aim: str, lit: Lit, directory: Directory, now: datetime
) -> Picture:
    """A storm report's picture: a closings view framed on the story's counted schools only
    (``frame``, :func:`story_view`), so a district fills it, a metro fits in it and a state
    story shows the state, or the part of it most of the closings are in. Every lit school
    inside the view is counted and spotted, as in the closings view, and the story's own are
    marked with their status (:attr:`Seen.marks`); ``aim`` says what it is zoomed to ("the
    closed and delayed schools of the Fort Wayne area").

    Raises:
        PictureError: the story has no counted school the map lights.
    """
    if not len(frame) or not np.isin(frame, lit.schools).all():
        raise PictureError("the story's schools are not all lit on the map")
    return _closings_picture(lit, directory, now.astimezone(UTC), frame=frame, aim=aim)


def _closings_picture(
    lit: Lit,
    directory: Directory,
    now: datetime,
    *,
    frame: npt.NDArray[np.int64] | None = None,
    aim: str = "the area with the most schools lit up",
) -> Picture:
    points = directory.points
    lon = points.lon_e6[lit.schools].astype(np.float64) / 1e6
    lat = points.lat_e6[lit.schools].astype(np.float64) / 1e6
    zoom: float = ZOOM
    if frame is None:
        (center_lon, center_lat), held = busiest_view(lon, lat)
        if (closer := _fit(lon[held], lat[held], points)) is not None:
            (center_lon, center_lat), zoom = closer
    else:
        own = np.isin(lit.schools, frame)
        (center_lon, center_lat), zoom = story_view(lon[own], lat[own], points)
        # Every lit school the framed view holds, whether the story counts it or not.
        x_all, y_all = project(lon, lat, zoom)
        cx_all, cy_all = project(np.array([center_lon]), np.array([center_lat]), zoom)
        held = (np.abs(x_all - cx_all[0]) <= WIDTH / 2) & (np.abs(y_all - cy_all[0]) <= HEIGHT / 2)
    in_view = lit.schools[held]
    x, y = project(lon[held], lat[held], zoom)
    cx, cy = project(np.array([center_lon]), np.array([center_lat]), zoom)
    spots = tuple(
        (round(float(px - cx[0] + WIDTH / 2)), round(float(py - cy[0] + HEIGHT / 2)))
        for px, py in zip(x, y, strict=True)
    )
    marks = (
        ()
        if frame is None
        else tuple(
            (px, py, int(status))
            for (px, py), status, mine in zip(
                spots, lit.statuses[held], np.isin(in_view, frame), strict=True
            )
            if mine
        )
    )
    query = f"?at={center_lat:.4f},{center_lon:.4f},{zoom:g}"
    ids = [directory.school_ids[int(index)] for index in in_view]
    states = _states(ids)
    hold_all = bool(states) and all(
        len(school) == 12 and STATES.get(school[:2]) in states  # noqa: PLR2004
        for school in ids
    )
    # No state by share for the lit schools (private ones name none): the view's own place.
    over = None if states else _and(view_states(directory, query)) or None
    counts = _counts(lit.statuses[held])
    total = len(lit.schools)
    current = -LEAD <= now - lit.generated_at <= FRESH
    updated = (
        f"The closings were updated at {_clock(lit.generated_at)}."
        if current
        else f"The closings were last updated at {_clock(lit.generated_at)}, "
        f"{int((now - lit.generated_at).total_seconds() // 60)} minutes before the picture, "
        "so the map does not call them live."
    )
    place = (
        f", {'in' if hold_all else 'mostly in'} {_and(states)}"
        if states
        else f", in a view over {over}"
        if over
        else ""
    )
    shows = (
        f"A picture of the Snowlight map taken at {_clock(now)} on {_day(now)}, zoomed to "
        f"{aim}: {_schools(len(in_view))} "
        f"{'glows' if len(in_view) == 1 else 'glow'} in this view ({_status_counts(counts)})"
        f"{place}. Across the country the map shows {_schools(total)} closed, delayed, remote or"
        f" dismissing early for {_days_of(lit.days)}. {updated}"
    )
    seen = Seen(
        in_view=counts,
        states=tuple(states),
        states_hold_all=hold_all,
        place=over,
        lit=total,
        closings_at=lit.generated_at,
        closings_read=True,
        spots=spots,
        marks=marks,
    )
    return Picture("closings", query, shows, now, current, total, seen)


class NoPictureError(PictureError):
    """A story no picture can tell truly now: a second try would say the same."""


@dataclass(frozen=True, slots=True)
class ChancePicture:
    """A chance card's picture, and what the card draws over it (none of it is in the note)."""

    picture: Picture
    lights: tuple[tuple[int, int, int], ...]
    """The story's schools in view: x, y and the chance in whole percent."""
    others: tuple[tuple[int, int], ...]
    """Close up (:data:`CHANCE_CLOSE`): every school in view that is not in the story and has
    announced nothing."""


def chance_picture(  # noqa: PLR0913 - the story's schools, its words, the live files and the time
    schools: npt.NDArray[np.int64],
    chances: npt.NDArray[np.int64],
    *,
    place: str,
    outcome: str,
    day: date,
    lit: Lit | None,
    closings_at: datetime,
    directory: Directory,
    now: datetime,
) -> ChancePicture:
    """A chance post's picture, framed on the story's schools as a storm report's is
    (:func:`story_view`). The map itself lights only the schools that already announced
    (``lit``); the card draws each of ``schools`` as a light by its chance (``chances``, whole
    percent, in the same order).

    Raises:
        NoPictureError: a school of the story is outside the contiguous US (the site opens no
            such view), or the map still lights a school in view for another day than ``day``:
            today's closings are never shown on tomorrow's card.
    """
    now = now.astimezone(UTC)
    points = directory.points
    lon = points.lon_e6.astype(np.float64) / 1e6
    lat = points.lat_e6.astype(np.float64) / 1e6
    if not all(in_contiguous(float(lon[i]), float(lat[i])) for i in schools):
        raise NoPictureError(f"the map opens no view of {place}")
    (center_lon, center_lat), zoom = story_view(lon[schools], lat[schools], points)
    x, y = project(lon, lat, zoom)
    cx, cy = project(np.array([center_lon]), np.array([center_lat]), zoom)
    x, y = x - cx[0] + WIDTH / 2, y - cy[0] + HEIGHT / 2
    held = (x >= 0) & (x <= WIDTH) & (y >= 0) & (y <= HEIGHT)
    marks: tuple[tuple[int, int, int], ...] = ()
    counts: Counts | None = None
    glows = np.zeros(len(lon), dtype=np.bool_)
    if lit is not None:
        shown = [i for i, school in enumerate(lit.schools) if held[school]]
        if any(lit.each[i] != day for i in shown):
            raise NoPictureError(f"the map of {place} still lights a school for another day")
        glows[lit.schools] = True
        counts = _counts(lit.statuses[shown]) if shown else None
        marks = tuple(
            (round(float(x[lit.schools[i]])), round(float(y[lit.schools[i]])), int(status))
            for i in shown
            if (status := lit.statuses[i]) in ANNOUNCED
        )
    lights = tuple(
        (round(float(x[school])), round(float(y[school])), int(chance))
        for school, chance in zip(schools, chances, strict=True)
        if held[school] and not glows[school]
    )
    apart = held & ~glows
    apart[schools] = False
    others = (
        tuple((round(float(x[i])), round(float(y[i]))) for i in np.flatnonzero(apart))
        if zoom >= CHANCE_CLOSE
        else ()
    )
    total = 0 if lit is None else len(lit.schools)
    announced = f" {_schools(len(marks))} in view already announced." if marks else ""
    shows = (
        f"A picture of the Snowlight map taken at {_clock(now)} on {_day(now)}, zoomed to "
        f"{place}: {_schools(len(lights))} {'glows' if len(lights) == 1 else 'glow'} by the "
        f"chance of {outcome} on {day:%A}, {_day_of(day)}.{announced}"
    )
    seen = Seen(
        in_view=counts,
        lit=total,
        closings_at=closings_at,
        closings_read=True,
        spots=tuple((px, py) for px, py, _ in marks),
        marks=marks,
    )
    query = f"?at={center_lat:.4f},{center_lon:.4f},{zoom:g}"
    current = -LEAD <= now - closings_at <= FRESH
    return ChancePicture(Picture("chance", query, shows, now, current, total, seen), lights, others)


def _day_of(day: date) -> str:
    return f"{day:%B} {day.day}"


def _days_of(days: frozenset[date]) -> str:
    """The days lit rows are for: "November 13", or "November 13 or 14, each school's own day
    on its clock" while some schools' clocks are past 3:30 PM and others not."""
    ordered = sorted(days)
    if len(ordered) == 1:
        return _day_of(ordered[0])
    words = [_day_of(ordered[0])]
    for day in ordered[1:]:
        words.append(str(day.day) if day.month == ordered[0].month else _day_of(day))
    return f"{', '.join(words[:-1])} or {words[-1]}, each school's own day on its clock"


def _chance_day(predictions: Mapping[str, object], today: date) -> int | None:
    days = predictions.get("days")
    if not isinstance(days, list):
        raise PictureError("predictions: days is missing")
    return next((i for i, value in enumerate(days) if value == today.isoformat()), None)


def chance_day(predictions: Mapping[str, object], now: datetime) -> date | None:
    """The day a post's chance is for: the first of the file's days not under way at ``now``
    in any of its districts, each on its own clock (``time_zone``; :func:`_under_way`: from
    :data:`SCHOOL_STARTS` local time, or from its buses where they run before that). So every
    district's panel still gives that day's chance where the file has one, and no district is
    left out of it by its clock: at 7:07 AM Central, with 07:30 past in the east, the day named
    is tomorrow, as on every Eastern panel. A district with no zone this machine knows has no
    clock: the page says no day of it, so it holds no day back (:func:`highest_chance` leaves
    it out and counts it in :attr:`Highest.left_out`). ``None`` when every day the file holds
    is under way somewhere, or no district has a clock.

    Raises:
        PictureError: the file's days, districts or bus times are malformed.
    """
    days = _file_days(predictions)
    districts = predictions.get("districts")
    if not isinstance(districts, list):
        raise PictureError("predictions: districts is missing")
    clocks: list[tuple[ZoneInfo, object]] = []
    for row in districts:
        if not isinstance(row, dict):
            raise PictureError("predictions: a district is malformed")
        zone = _zone_of(row)
        if zone is not None:
            clocks.append((zone, row.get("days")))
    if not clocks:
        return None
    for column in sorted(range(len(days)), key=lambda at: days[at]):
        day = days[column]
        if not any(_under_way(_entry(entries, column), day, zone, now) for zone, entries in clocks):
            return day
    return None


def _entry(entries: object, column: int) -> object:
    """A district's entry for the file's day ``column``; ``None`` where it has none."""
    if isinstance(entries, list) and 0 <= column < len(entries):
        return entries[column]
    return None


def _under_way(entry: object, day: date, zone: ZoneInfo, now: datetime) -> bool:
    """Whether ``day`` is under way at ``now`` on a district's own clock (chance.ts
    ``underWay``, the one rule): from :data:`SCHOOL_STARTS` there (07:30), or from its buses
    (the entry's ``buses_at``) where they run before that.

    Raises:
        PictureError: the entry's bus time is malformed.
    """
    if isinstance(entry, dict):
        buses = entry.get("buses_at")
        if buses is not None and now >= _instant(buses, "predictions: buses_at"):
            return True
    return now >= datetime.combine(day, SCHOOL_STARTS, tzinfo=zone)


def _forecast(entry: object) -> bool:
    """Whether a district's entry for a day is a forecast with a chance (a panel's number)."""
    if not isinstance(entry, dict) or entry.get("state") != "forecast":
        return False
    chance = entry.get("p_no_school")
    return not isinstance(chance, bool) and isinstance(chance, int | float)


def predictions_fresh(predictions: Mapping[str, object], now: datetime) -> bool:
    """Whether the page shows this predictions file's chances at ``now`` (not stale).

    Raises:
        PictureError: its stamp is missing or malformed.
    """
    age = now - _instant(predictions.get("generated_at"), "predictions")
    return -PREDICTIONS_AHEAD <= age <= PREDICTIONS_FRESH


@dataclass(frozen=True, slots=True)
class Highest:
    """The highest chance of no school any district's panel still gives for a day."""

    chance: float
    district: int
    """The district's index, the first of the highest."""
    districts: int
    """How many districts still give a chance for :attr:`day` (:func:`highest_chance`)."""
    left_out: int
    """How many districts hold a forecast for :attr:`day` that the page no longer gives: every
    school of it decided the day, or it has no clock the page knows. While any does, the chance
    is the highest of :attr:`districts` districts, not of "any" district."""
    day: date
    headlined: bool
    """Whether :attr:`day` is the day every one of the district's panels headlines (no school
    of it decided the day, and no earlier day of the file still gives it a chance), so a
    picture may frame it beside that day's chance."""


def _zone_of(row: Mapping[str, object]) -> ZoneInfo | None:
    """A district's own time zone; ``None`` when the file gives none this machine knows (the
    page then says no day of it, chance.ts ``underWay``)."""
    name = row.get("time_zone")
    if not isinstance(name, str) or not name:
        return None
    try:
        return ZoneInfo(name)
    except (ValueError, KeyError):  # ZoneInfoNotFoundError is a KeyError
        return None


def _live_chance(
    entry: object, day: date, zone: ZoneInfo, now: datetime, decided: bool
) -> float | None:
    """A district's chance of no school on ``day`` where its panel still gives one at
    ``now`` (chance.ts ``headlineDay`` and ``underWay``): a forecast with a number, the day
    not ``decided`` by every one of its schools, and not under way on its own clock, from
    :data:`SCHOOL_STARTS` or from its buses where they run before that; else ``None``.

    Raises:
        PictureError: the entry's bus time is malformed.
    """
    if decided or not _forecast(entry) or _under_way(entry, day, zone, now):
        return None
    chance = entry.get("p_no_school") if isinstance(entry, dict) else None
    return float(chance) if isinstance(chance, int | float) else None


def decided_days(
    closings: Mapping[str, object] | None, directory: Directory
) -> dict[date, Counter[int]]:
    """How many schools of each district hold a decision (closed, delayed, remote, early
    dismissal) on each day of the closings file the page reads: a decided day's chance is
    spent at once on that school's panel (the fact beats the forecast). Empty without a file
    the page reads.

    Raises:
        PictureError: the file is malformed.
    """
    if closings is None or not closings_read(closings, directory):
        return {}
    days = closings.get("days")
    if not isinstance(days, list):
        raise PictureError("closings.json: days is missing")
    owners = directory.points.district
    known = len(directory.district_ids)
    decided: dict[date, Counter[int]] = {}
    for group in days:
        if not isinstance(group, dict) or not isinstance(group.get("day"), str):
            raise PictureError("closings.json: a day is malformed")
        try:
            day = date.fromisoformat(str(group["day"]))
        except ValueError:
            raise PictureError("closings.json: a day is malformed") from None
        schools, _ = _rows(group, len(directory.school_ids))
        held = decided.setdefault(day, Counter())
        held.update(int(owners[school]) for school in schools if int(owners[school]) < known)
    return decided


def _file_days(predictions: Mapping[str, object]) -> list[date]:
    """The file's days, in its order.

    Raises:
        PictureError: one is missing or malformed.
    """
    days = predictions.get("days")
    if not isinstance(days, list) or not all(isinstance(text, str) for text in days):
        raise PictureError("predictions: days is missing")
    try:
        return [date.fromisoformat(str(text)) for text in days]
    except ValueError:
        raise PictureError("predictions: a day is malformed") from None


def highest_chance(
    predictions: Mapping[str, object] | None,
    directory: Directory,
    now: datetime,
    closings: Mapping[str, object] | None = None,
) -> Highest | None:
    """The highest chance of no school any district's panel still gives on the next school
    day not yet under way anywhere (:func:`chance_day`), by the page's rule for each district
    on its own: a district counts only where that day is not under way on its own clock
    (:data:`SCHOOL_STARTS`, or its buses where they run before that) and some school of it
    holds no decision for it in ``closings`` (:func:`decided_days`); a day under way or decided
    there is spent, so its chance is never named as current. A district holding a forecast for
    the day that does not count (decided, or with no clock the page knows) is counted in
    :attr:`Highest.left_out`, so no words compare the chance over it. It is
    :attr:`Highest.headlined` only where no school of it holds a decision for the day and no
    earlier day still gives it a chance: then every one of its schools' panels headlines it.
    ``None`` without one, when every day of the file is under way, or when the file is stale
    (:data:`PREDICTIONS_FRESH`).

    Raises:
        PictureError: a file is malformed.
    """
    if predictions is None or predictions.get("directory") != directory.stamp():
        return None
    if not predictions_fresh(predictions, now):
        return None
    today = chance_day(predictions, now)
    if today is None:
        return None
    column = _chance_day(predictions, today)
    districts = predictions.get("districts")
    if column is None:
        return None
    if not isinstance(districts, list):
        raise PictureError("predictions: districts is missing")
    dates = _file_days(predictions)
    decided = decided_days(closings, directory)
    owners = directory.points.district
    known = len(directory.district_ids)
    sizes = np.bincount(owners[owners < known].astype(np.int64), minlength=known)
    best: tuple[float, int, bool] | None = None
    counted = 0
    left_out = 0
    for row in districts:
        if not isinstance(row, dict):
            raise PictureError("predictions: a district is malformed")
        days = row.get("days")
        index = row.get("district")
        if not isinstance(days, list) or not isinstance(index, int) or column >= len(days):
            raise PictureError("predictions: a district is malformed")
        zone = _zone_of(row)
        if zone is None or not 0 <= index < len(directory.district_ids):
            left_out += _forecast(days[column])
            continue
        # Spent where every school of it decided the day; touched where any one did.
        held = [decided.get(day, Counter())[index] for day in dates]
        spent = [count > 0 and count >= int(sizes[index]) for count in held]
        chance = _live_chance(days[column], today, zone, now, spent[column])
        if chance is None:
            left_out += _forecast(days[column])
            continue
        counted += 1
        # Ties go to the lower index, so the choice is repeatable.
        if best is None or chance > best[0]:
            # Its panel headlines the day only where no earlier day still gives it a chance.
            earlier = any(
                _live_chance(days[at], dates[at], zone, now, spent[at]) is not None
                for at in range(min(len(days), len(dates)))
                if dates[at] < today
            )
            best = (chance, index, held[column] == 0 and not earlier)
    if best is None:
        return None
    return Highest(best[0], best[1], counted, left_out, today, best[2])


def _percent(chance: float) -> int:
    """A chance as a whole percent, halves up, as the page's ``Math.round`` has it."""
    return math.floor(chance * 100 + 0.5)


def chance_text(chance: float) -> str:
    """A chance as the page writes it (web/src/copy-format.ts): "34%", "<1%", ">99%"."""
    percent = _percent(chance)
    if percent < 1:
        return "<1%"
    if percent > 99:  # noqa: PLR2004
        return ">99%"
    return f"{percent}%"


def district_frame(directory: Directory, index: int) -> tuple[str, Box] | None:
    """The ``?at=`` query that frames district ``index``'s schools on the left of the
    picture (centered at :data:`DISTRICT_X`, spanning at most :data:`DISTRICT_BOX`), and the
    box they span; ``None`` when the directory places no school in it."""
    points = directory.points
    mine = points.district == index
    if not bool(mine.any()):
        return None
    lon = points.lon_e6[mine].astype(np.float64) / 1e6
    lat = points.lat_e6[mine].astype(np.float64) / 1e6
    x, y = project(lon, lat, 0.0)
    span_x = max(float(x.max() - x.min()), 1e-9)
    span_y = max(float(y.max() - y.min()), 1e-9)
    fit = math.log2(min(DISTRICT_BOX[0] / span_x, DISTRICT_BOX[1] / span_y))
    # Two decimals, as a link carries a zoom (web/src/state/url.ts), rounded down to fit.
    zoom = math.floor(min(max(fit, DISTRICT_ZOOMS[0]), DISTRICT_ZOOMS[1]) * 100) / 100
    scale = 2.0**zoom
    mid_x = float(x.min() + x.max()) / 2 * scale
    mid_y = float(y.min() + y.max()) / 2 * scale
    lon_c, lat_c = unproject(mid_x + (WIDTH / 2 - DISTRICT_X * WIDTH), mid_y, zoom)
    left = DISTRICT_X * WIDTH - mid_x
    top = HEIGHT / 2 - mid_y
    box = Box(
        x0=round(float(x.min()) * scale + left, 1),
        y0=round(float(y.min()) * scale + top, 1),
        x1=round(float(x.max()) * scale + left, 1),
        y1=round(float(y.max()) * scale + top, 1),
    )
    return f"?at={lat_c:.5f},{lon_c:.5f},{zoom:.2f}", box


def _weekday(day: date) -> str:
    return f"{day:%A}"


def still_giving(districts: int, *, gives: str = "give a chance") -> str:
    """The districts a chance is compared over while a district holding a forecast for its day
    was left out (:attr:`Highest.left_out`): by count, the ones that still give one, never
    "any" or "every" district."""
    if districts == 1:
        return f"the only district that still {gives.replace('give', 'gives', 1)}"
    return f"the {districts:,} districts that still {gives}"


def choose(  # noqa: PLR0913 - the live files, the time and the facts file's switches
    *,
    closings: Mapping[str, object] | None,
    predictions: Mapping[str, object] | None,
    directory: Directory,
    now: datetime,
    chances: bool,
    closings_shown: bool,
    zones: Mapping[str, object] | None = None,
) -> Picture:
    """The view to take at ``now`` and its description (see the module's docstring).

    ``zones`` is the predictions file the page is served (or ``None`` for a 404), read for
    each school's time zone alone (:func:`school_zones`), so the schools counted are those the
    page lights, each on its own map day; it gives no chance, whatever the switch.

    ``chances`` is the facts file's switch (:func:`snowlight.social.rules.chances_shown`):
    without it the predictions are never read for a chance (only for ``zones``, above), so the
    picture is never a district's chance and its description and facts hold no chance.
    ``closings_shown``
    (:func:`snowlight.social.rules.closings_shown`) is the closings switch: without it the
    closings file is not read at all, so the picture is never a closings view and its
    description and facts say nothing about closings, and no decision in it spends a chance
    (the page the picture is taken of is served no closings file either).

    Raises:
        PictureError: a live file is malformed (the run then falls back to the library).
    """
    now = now.astimezone(UTC)
    if not closings_shown:
        closings = None
    lit = lit_schools(closings, directory, now, school_zones(zones, directory))
    if lit is not None:
        return _closings_picture(lit, directory, now)
    read = closings_read(closings, directory)
    high = highest_chance(predictions, directory, now, closings) if chances else None
    closings_line, current = calm_closings(closings, read, now)
    # A district is framed only beside the day its own panel headlines.
    if high is not None and high.chance >= PANEL_MIN_CHANCE and high.headlined:
        chance, index, counted, today = high.chance, high.district, high.districts, high.day
        # The highest of any district only where none holding a forecast for the day is left
        # out; else of the districts that still give one, by count.
        highest = (
            "the highest of any district that day"
            if high.left_out == 0
            else f"the highest of {still_giving(counted)} for that day"
            if counted > 1
            else f"and it is {still_giving(1)} for that day"
        )
        frame = district_frame(directory, index)
        if frame is not None:
            query, box = frame
            district = directory.district_ids[index]
            state = STATES.get(district[:2])
            where = f" in {state}" if state else ""
            shows = (
                f"A picture of the Snowlight map taken at {_clock(now)} on {_day(now)}, zoomed "
                f"to the schools of a public school district{where}: its chance of no school on "
                f"{_weekday(today)}, {_day_of(today)} is {chance_text(chance)}, {highest}. "
                f"The map does not draw the chance; the card shows it."
                f"{closings_line}"
            )
            seen = Seen(
                closings_read=read,
                chance=Chance(
                    text=chance_text(chance),
                    day=today,
                    scope="district",
                    districts=counted,
                    left_out=high.left_out,
                    at_most=False,
                ),
                state=state,
                focus=box,
            )
            return Picture("district", query, shows, now, current, 0, seen)
    chance_seen: Chance | None = None
    if high is None:
        chance_line = ""
    elif high.chance == 0 or _percent(high.chance) <= 1:
        on = high.day
        over = (
            f"every one of the {high.districts:,} districts with a chance"
            if high.left_out == 0 and high.districts > 1
            else "the only district with a chance"
            if high.left_out == 0
            else f"every one of the {high.districts:,} districts that still give one"
            if high.districts > 1
            else still_giving(1, gives="give one")
        )
        chance_line = (
            f" Not in the picture: Snowlight's chance of no school on {_weekday(on)}, "
            f"{_day_of(on)} is at most {max(1, _percent(high.chance))}% in {over}."
        )
        chance_seen = Chance(
            text=chance_text(high.chance),
            day=on,
            scope="highest",
            districts=high.districts,
            left_out=high.left_out,
            at_most=True,
        )
    else:
        on = high.day
        among = (
            "in any district"
            if high.left_out == 0
            else f"among {still_giving(high.districts, gives='give one')}"
        )
        chance_line = (
            f" Not in the picture: Snowlight's highest chance of no school on {_weekday(on)},"
            f" {_day_of(on)} {among} is {chance_text(high.chance)}."
        )
        chance_seen = Chance(
            text=chance_text(high.chance),
            day=on,
            scope="highest",
            districts=high.districts,
            left_out=high.left_out,
            at_most=False,
        )
    shows = (
        f"A picture of the dark Snowlight map of the contiguous US taken at {_clock(now)} "
        f"on {_day(now)}: near-black land, gray state lines and city names. At this zoom the "
        f"map draws no school specks.{closings_line}{chance_line}"
    )
    seen = Seen(closings_read=read, chance=chance_seen)
    return Picture("national", "", shows, now, current, 0, seen)


def calm_closings(
    closings: Mapping[str, object] | None, read: bool, now: datetime
) -> tuple[str, bool]:
    """What a picture with no lit school may say about closings, and whether it is current.

    Only a closings file the page reads, written within :data:`FRESH`, says that no school is
    lit up; an older one (a stopped reader) says nothing and the picture is not current, so
    a post never calls a stale calm map current. Without a file (a 404) nothing
    is said about closings at all.
    """
    if not read or closings is None:
        return "", True
    if -LEAD <= now - _instant(closings.get("generated_at"), "closings.json") <= FRESH:
        return " No school is lit up for weather on the map.", True
    return "", False


SLOT_HOURS: Final = (11, 17)
"""The local hours (shown zone) that part a day's three scheduled runs (about 7 to 8 AM, 11:30
AM to 12:30 PM and 6:40 to 7:40 PM Central): a run before the first is the day's first slot."""


def slot_of(moment: datetime) -> int:
    """The run's slot: the shown zone's day times three, plus 0, 1 or 2 for the morning, noon
    and evening runs (:data:`SLOT_HOURS`), so each of a day's posts turns to a new view and
    headline, and the next day carries on."""
    local = moment.astimezone(SHOWN_ZONE)
    part = sum(1 for hour in SLOT_HOURS if local.hour >= hour)
    return local.date().toordinal() * (len(SLOT_HOURS) + 1) + part


def calm_regions(now: datetime) -> tuple[Region, ...]:
    """:data:`REGIONS` in the order a post at ``now`` tries them: rotated by the run's slot
    (:func:`slot_of`), so each of a day's posts opens on a different place."""
    start = slot_of(now) % len(REGIONS)
    return REGIONS[start:] + REGIONS[:start]


def view_states(directory: Directory, query: str) -> list[str]:
    """The states most of the directory's public schools in an ``?at=lat,lon,zoom`` view are
    in, by share (:func:`_states`), most first, at most two (none for a query that is not
    one, or a view whose schools no one or two states hold most of)."""
    parts = query.removeprefix("?at=").split(",")
    if not query.startswith("?at=") or len(parts) != 3:  # noqa: PLR2004
        return []
    try:
        lat, lon, zoom = (float(part) for part in parts)
    except ValueError:
        return []
    points = directory.points
    x, y = project(
        points.lon_e6.astype(np.float64) / 1e6, points.lat_e6.astype(np.float64) / 1e6, zoom
    )
    cx, cy = project(np.array([lon]), np.array([lat]), zoom)
    held = (np.abs(x - cx[0]) <= WIDTH / 2) & (np.abs(y - cy[0]) <= HEIGHT / 2)
    public = [directory.school_ids[int(index)] for index in np.flatnonzero(held)]
    return _states([school for school in public if len(school) == 12])  # noqa: PLR2004


def region(  # noqa: PLR0913 - the view, the live files, the time and the switch
    *,
    query: str,
    place: str,
    closings: Mapping[str, object] | None,
    directory: Directory,
    now: datetime,
    closings_shown: bool,
    zones: Mapping[str, object] | None = None,
) -> Picture:
    """A calm view of ``place`` at a zoom where the map draws every school as a faint speck:
    a post's view when nothing is lit (:func:`calm_regions`), or the image library's. Only
    when the map lights no school (each on its own map day, by ``zones``, the predictions file
    the page is served: :func:`choose`). Without ``closings_shown`` the closings file is not
    read.
    The description names the states most of the view's public schools are in, only by
    share (:func:`_states`): none when no one or two states hold most of them.

    Raises:
        PictureError: the map lights schools now (take :func:`choose`'s view then).
    """
    now = now.astimezone(UTC)
    if not closings_shown:
        closings = None
    if lit_schools(closings, directory, now, school_zones(zones, directory)) is not None:
        raise PictureError("schools are lit: a calm region picture would leave them out")
    read = closings_read(closings, directory)
    closings_line, current = calm_closings(closings, read, now)
    states = view_states(directory, query)
    mostly = f", mostly {_and(states)}" if states else ""
    shows = (
        f"A picture of the dark Snowlight map over {place}{mostly}, taken at {_clock(now)} on "
        f"{_day(now)}: schools drawn as faint white specks, like city lights, with gray "
        f"state lines and city names.{closings_line}"
    )
    seen = Seen(closings_read=read, place=place)
    return Picture("region", query, shows, now, current, 0, seen)


class Taken(BaseModel):
    """``picture.json``: what the fresh picture shows, for the cards and the post step."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: Kind
    query: str = Field(max_length=80)
    shows: str = Field(min_length=20, max_length=800)
    taken_at: datetime
    current: bool
    lit: int = Field(ge=0)
    seen: Seen
    file: str = Field(pattern=r"^picture\.png$")
    slot: str | None = Field(default=None, max_length=120)
    """A storm render's story slot (:class:`snowlight.social.storm.Story`); ``None`` for any
    other picture (and in notes written before storm reports)."""

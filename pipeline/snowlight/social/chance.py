"""Chance posts: the areas whose schools stand at a high chance of a snow day tomorrow, found
from the bytes the page read (docs/social.md, "Chance posts").

A social-post run with ``kind=chance`` renders with ``--chance``: :func:`find_chance` reads the
predictions file the page was served (at most :data:`PREDICTIONS_MAX_AGE` old), the closings
file (fresh by the page's own rule) and the directory, and gives up to :data:`STORIES`
:class:`Told` stories of different states, the best first: whole states, then metro areas (the
areas of the storm reports, :func:`snowlight.social.storm.areas`), and one big public school
district only when no area qualifies. The post job takes the first one nothing holds back.

**The number.** A school's chance is its district's chance of no school tomorrow, as the page
rounds it. An area's is the lower middle value over its public schools (:func:`lower_middle`):
always a number one of its districts shows, never an average and never rounded up. It is told at
:data:`MIN_CHANCE` or more. Private schools are not counted.

**What holds an area back** (:func:`_area_found`): a lot of its schools under :data:`EDGE`
(the edge of the storm), no chance for too many, a chance that only just jumped
(:data:`JUST_CHANGED`), an alert that is already over, no winter weather or cold alone
(:func:`weather_of`), and closings already coming in (:func:`_filling`): the closings post tells
those the same evening.

**The days it never tells** (:func:`school_day`): no district's own calendar is in our files, so
the likely breaks, the days next to them many districts take off, and spring break are left out.

Everything here is worked out in the render job, which holds no secret and cannot see what was
posted. The post job reads the story back (:class:`ChanceStory`, a JSON file), and asks
:func:`held` and :func:`day_rule` again before it claims the slot.
"""

import math
import re
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from itertools import islice
from typing import Final, Literal, Self
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt
from pydantic import BaseModel, ConfigDict, Field, model_validator

from snowlight.directory.points import NO_DISTRICT
from snowlight.predict.calendar import (
    BREAK_UNTIL,
    good_friday,
    is_school_day,
    likely_break,
    school_days,
    thanksgiving,
    third_monday,
)
from snowlight.social.picture import (
    CONTIGUOUS_ZONES,
    FRESH,
    LEAD,
    PREDICTIONS_AHEAD,
    STATES,
    Directory,
    PictureError,
    Zones,
    _instant,
    _percent,
    _rows,
    closings_read,
    school_zones,
)
from snowlight.social.storm import (
    COLD_ALERTS,
    COLD_WEATHER,
    DC,
    DC_SHOWN,
    DISTRICT_NAME_WORDS,
    SNOW_ALERTS,
    SNOW_WEATHER,
    Anchor,
    Area,
    _by_district,
    city_tag,
    district_name,
    district_state,
    district_tag,
    nameable,
    near_city,
    parse_slot,
    place_words,
    school_worded,
    short_names,
    state_name_tag,
    tag,
    words,
)

MIN_CHANCE: Final = 50
"""An area's number, in whole percent, that is told. In a replay of past winters an area told at
50% had no school in 7 to 8 of 10."""
EDGE: Final = 30
EDGE_SHARE: Final = 80
"""At least 80% of an area's schools stand at 30% or more, else it is at the edge of the storm
and its number says little of the rest."""
KNOWN_SHARE: Final = 90
"""At least 90% of an area's schools have a chance."""
MIN_SCHOOLS: Final = 50
"""The fewest public schools an area's number is counted over."""
DISTRICT_MIN: Final = 20
"""The fewest public schools of a district told on its own."""
BEFORE: Final = 40
JUST_CHANGED: Final = timedelta(minutes=90)
"""No blip: a chance that changed in the last hour is not told while the number from before the
change was under 40%. The file keeps what a chance was before its last change, however long ago,
with the time of the last file that said it (``previous.at``). Files come every 30 minutes, so a
change in the last hour has one of at most 90 minutes ago; a chance that has stood since noon has
an older one and is told."""
OVER_SHARE: Final = 25
"""The share of schools with their alert already over that ends an area's story."""
FILLING_SHARE: Final = 10
FILLING: Final = 25
"""At 10% of an area's schools announced (closed, delayed or remote), or 25 of them, the
closings post tells the area in the evening and no chance post does: the floors of a metro's
storm report."""
STORIES: Final = 3
"""The most stories a render makes, each of other states."""
NAMED: Final = 3
"""The most districts a story names."""
SNOW_COUNTS: Final = 1.0
"""The inches of snow in a district's own forecast that make its day a snow day."""
ICE_COUNTS: Final = 0.1
"""The inches of ice that make it ice, or a mix, whatever the snow."""
PREDICTIONS_MAX_AGE: Final = timedelta(minutes=60)
WATCH: Final = (time(16, 0), time(18, 30))
"""When the storm watch starts chance runs, on any lower-48 clock, half-open (the Python twin of
storm-start.sh ``chance_window``: :func:`watch_window`)."""
WINDOW: Final = (time(16, 0), time(19, 0))
"""When a story may be told, on its area's clock, half-open: the closings window opens at 7 PM."""
SPRING_BREAK: Final = ((3, 8), (4, 30))
"""No area is told in these days (month, day), first and last."""
DISTRICT_SPRING: Final = (3, 1)
"""No single district is told from this day to the end of :data:`SPRING_BREAK`: one district's
own week off hides inside no middle value."""
NORTHEAST: Final = frozenset({"09", "23", "25", "33", "34", "36", "44", "50"})
"""New England, New York and New Jersey: many districts take Presidents' week off."""
LATE_WINTER_BREAK: Final = frozenset({"23", "33", "50"})
"""Maine, New Hampshire and Vermont: many take the week after Presidents' week."""
ILLINOIS: Final = "17"
SLOT: Final = re.compile(r"^chance-(\d{4}-\d{2}-\d{2})-([smd])(\d+)-(\d{2}(?:\.\d{2})*)$")
NO_TOWN: Final = re.compile(
    r"\b(corrections?|juvenile|youth|intermediate|special (?:schools|education|services)|spec ed"
    r"|virtual|online|career|technology|technical|vocational|tech system|education center"
    r"|department|dept|boces|roe|service unit|office of education|superintendent of schools"
    r"|educational services?|education(?:al)? (?:consortium|co-?op\w*|council|services?)"
    r"|human services|mental health|state (?:schools|academies)|disabled|deaf|for the blind)\b",
    re.IGNORECASE,
)
"""A district that is no town's (a state's prisons or its schools for the deaf, an agency of many
districts, a career center): never named."""
LEVELS: Final = frozenset({"elem", "elementary", "middle", "high"})
"""The last words of a district's short name that alone read as one school's: "Kern High" is a
district of many, so its story says "Kern High schools"."""
NYC_FIPS: Final = "36"
NYC: Final = "New York City"
NYC_PART: Final = re.compile(r"^new york city geographic district #", re.IGNORECASE)
"""New York City's 32 districts: a reader knows them as one city."""

type Kind = Literal["s", "m", "d"]
type Weather = Literal["snow", "mix"]
type _Ints = npt.NDArray[np.int64]
type _Bools = npt.NDArray[np.bool_]


# -- the days ------------------------------------------------------------------------------


def _month_day(day: date) -> tuple[int, int]:
    return day.month, day.day


def _after_new_year(day: date) -> bool:
    """Whether ``day`` is one of the first two school days after Jan 3, or the third when Jan 4
    is a Wednesday or a Thursday (many districts then start the Monday after)."""
    first = date(day.year, *BREAK_UNTIL) + timedelta(days=1)
    many = 3 if first.weekday() in (2, 3) else 2
    return day in islice(school_days(first, first + timedelta(days=14)), many)


def chance_off(day: date, fips: Collection[str]) -> bool:
    """Whether ``day`` is one that many districts of the states ``fips`` take off next to a
    likely break (:func:`snowlight.predict.calendar.likely_break`): the first two school days
    after Jan 3 (:func:`_after_new_year`), the Monday after Thanksgiving, the Tuesday after MLK
    Day, the Friday before and the Tuesday after Presidents' Day, Easter Monday, Presidents'
    week in the Northeast (:data:`NORTHEAST`; the week after too in :data:`LATE_WINTER_BREAK`)
    and the first Monday in March in Illinois."""
    king, presidents = third_monday(day.year, 1), third_monday(day.year, 2)
    one = timedelta(days=1)
    if _after_new_year(day) or day in (
        thanksgiving(day.year) + 4 * one,
        king + one,
        presidents - 3 * one,
        presidents + one,
        good_friday(day.year) + 3 * one,
    ):
        return True
    week = (day - presidents).days // 7
    states = set(fips)
    if (week == 0 and states & NORTHEAST) or (week == 1 and states & LATE_WINTER_BREAK):
        return True
    first_monday = day.month == 3 and day.weekday() == 0 and day.day <= 7  # noqa: PLR2004
    return first_monday and ILLINOIS in states


def spring_break(day: date, *, district: bool = False) -> bool:
    """Whether ``day`` is in the weeks districts take their spring break in: Mar 8 to Apr 30,
    and from Mar 1 for one ``district`` alone."""
    first, last = SPRING_BREAK
    return (DISTRICT_SPRING if district else first) <= _month_day(day) <= last


def school_day(day: date, fips: Collection[str], *, district: bool = False) -> bool:
    """Whether a chance may be told for ``day`` in the states ``fips``: a school day, no likely
    break, none of the days next to one (:func:`chance_off`) and not in :func:`spring_break`.
    Our files know weekends and national holidays, but no district's own calendar."""
    return (
        is_school_day(day)
        and not likely_break(day)
        and not chance_off(day, fips)
        and not spring_break(day, district=district)
    )


def _between(moment: datetime, zone: str, window: tuple[time, time]) -> bool:
    clock = moment.astimezone(ZoneInfo(zone)).time().replace(tzinfo=None)
    return window[0] <= clock < window[1]


def watch_window(now: datetime) -> bool:
    """Whether the storm watch may start a chance run at ``now``: any of the five lower-48
    clocks reads :data:`WATCH`."""
    return any(_between(now, zone, WATCH) for zone in CONTIGUOUS_ZONES)


# -- the story -----------------------------------------------------------------------------


class District(BaseModel):
    """A public school district a story names, with its own chance (New York City's districts
    are one: :data:`NYC`)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(min_length=1, max_length=120)
    """As a post writes it (:func:`snowlight.social.storm.short_names`)."""
    chance: int = Field(ge=1, le=99)
    schools: int = Field(ge=1)
    """How many public schools it has."""
    tag: str = Field(default="", pattern=r"^(#[A-Za-z][A-Za-z0-9]{2,})?$", max_length=40)
    """Its own tag (:func:`snowlight.social.storm.district_tag`), in a story about it alone."""


class ChanceStory(BaseModel):
    """``chance-<n>.json``: one story a chance run may tell, every number from the bytes the
    page read (the render job writes it beside its picture)."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    kind: Kind
    """``s`` a whole state, ``m`` a metro area, ``d`` one district."""
    slot: str = Field(pattern=SLOT.pattern)
    day: date
    """The school day the chance is for: tomorrow on the area's clock."""
    zone: str = Field(min_length=1, max_length=64)
    """The area's clock: the one most of its schools keep."""
    city: str | None = Field(default=None, min_length=1, max_length=60)
    """A metro's city, or the one a district is in or near."""
    state: str = Field(min_length=1, max_length=40)
    """The state of the first line (a name of :data:`snowlight.social.picture.STATES`)."""
    tags: tuple[str, ...] = Field(min_length=1, max_length=2)
    """Its states' weather tags."""
    fips: tuple[str, ...] = Field(min_length=1, max_length=8)
    chance: int = Field(ge=MIN_CHANCE, le=99)
    """The number: the lower middle value over :attr:`schools`."""
    low: int = Field(ge=1, le=99)
    high: int = Field(ge=1, le=99)
    """The range at least 80% of the schools stand in (:func:`spread`)."""
    schools: int = Field(ge=DISTRICT_MIN)
    """The public schools counted: those with a chance that have announced nothing."""
    announced: int = Field(default=0, ge=0)
    """The area's schools that already announced a closing, a delay or remote learning."""
    weather: Weather
    """``snow``: "a snow day"; ``mix`` (ice, or snow and ice): "no school"."""
    named: tuple[District, ...] = Field(default=(), max_length=NAMED)
    """The districts named, the biggest first; a district's own story holds it alone."""
    predictions_at: datetime
    """When the chances were worked out: the post's "Our estimate at"."""
    closings_at: datetime

    @model_validator(mode="after")
    def _check(self) -> Self:
        if self.slot != slot_of(self.kind, self.code, self.day, self.fips):
            raise ValueError("the slot is not the story's")
        if not self.low <= self.chance <= self.high:
            raise ValueError("the number is outside its own range")
        if self.kind == "d" and (len(self.named) != 1 or self.low != self.high or self.announced):
            raise ValueError("a district's story holds the one district, with one chance")
        if self.state not in STATES.values():
            raise ValueError("no state of that name")
        return self

    @property
    def code(self) -> str:
        """The city's rank, the state's FIPS code or the district's index, from the slot."""
        return self.slot.split("-")[4][1:]

    @property
    def outcome(self) -> str:
        """What the chance is of, as the post, the card and the alt text say it."""
        return "a snow day" if self.weather == "snow" else "no school"

    @property
    def place(self) -> str:
        """The place its first line and its card lead with: "Fort Wayne area, Indiana", "New
        York State", or one district, "Rockford schools, Illinois"."""
        if self.kind != "d":
            return place_words(self.city, self.state)
        name = self.named[0].name
        if not school_worded(name) or name.split()[-1].lower() in LEVELS:
            name = f"{name} schools"
        return f"{name}, {DC_SHOWN if self.state == DC else self.state}"

    @property
    def place_tag(self) -> str:
        """The place's own tag: the city's, or the state's name."""
        if self.city is None:
            return state_name_tag(self.state)
        return city_tag(self.city, self.state)


def slot_of(kind: Kind, code: str, day: date, fips: Sequence[str]) -> str:
    return f"chance-{day.isoformat()}-{kind}{code}-{'.'.join(fips)}"


def parse_chance_slot(slot: str) -> tuple[str, Kind, tuple[str, ...]] | None:
    """A chance slot's school day, kind and states, or ``None``."""
    found = SLOT.match(slot)
    if found is None:
        return None
    kind: Kind = found.group(2)  # type: ignore[assignment]
    return found.group(1), kind, tuple(found.group(4).split("."))


@dataclass(frozen=True, slots=True)
class Told:
    """A story and what its picture draws."""

    story: ChanceStory
    schools: _Ints
    """The public schools counted, each a light by its chance."""
    chances: _Ints
    """Each one's chance, in whole percent, in the order of :attr:`schools`."""
    announced: _Ints
    """The area's schools that already announced: drawn white, counted in no number."""


# -- what holds a story back ---------------------------------------------------------------


def held(story: ChanceStory, now: datetime) -> str | None:
    """Why ``story`` may not be told at ``now``, or ``None``: its area's clock is out of
    :data:`WINDOW` or past the evening before its day, the day is a likely day off, or one of its
    two files is no longer current. The render asks it, and the post job again."""
    local = now.astimezone(ZoneInfo(story.zone))
    if not _between(now, story.zone, WINDOW) or story.day != local.date() + timedelta(days=1):
        return "the area's clock is out of its window"
    if not school_day(story.day, story.fips, district=story.kind == "d"):
        return "many districts may have the day off"
    if not -PREDICTIONS_AHEAD <= now - story.predictions_at <= PREDICTIONS_MAX_AGE:
        return "its chances are no longer current"
    if not -LEAD <= now - story.closings_at <= FRESH:
        return "its closings are no longer current"
    return None


def day_rule(story: ChanceStory, told: Sequence[str], evening: Sequence[str]) -> str | None:
    """Why the posts of the story's school day hold it back, or ``None``: ``told`` are the slots
    of the day's chance posts, ``evening`` those of the evening storm reports for it. No state is
    told twice, and none with a closings report out (the store's cap,
    :data:`snowlight.social.store.MAX_CHANCE_PER_DAY`, holds the count)."""
    mine = set(story.fips)
    chances = [found for slot in told if (found := parse_chance_slot(slot)) is not None]
    if any(day == story.day.isoformat() and mine & set(fips) for day, _, fips in chances):
        return "its state already has a chance post for that day"
    reports = [report for slot in evening if (report := parse_slot(slot)) is not None]
    if any(
        day == story.day.isoformat() and part == "e" and mine & set(fips)
        for day, part, _, fips in reports
    ):
        return "its state already has a closings post for that day"
    return None


# -- the numbers ---------------------------------------------------------------------------


def lower_middle(values: _Ints) -> int:
    """The lower middle value: one of ``values``, never between two of them."""
    return int(np.sort(values)[(len(values) - 1) // 2])


def spread(values: _Ints) -> tuple[int, int]:
    """The range at least 80% of ``values`` stand in: at most a tenth of them is under it, and
    at most a tenth over it, so the middle value is always inside."""
    ordered = np.sort(values)
    cut = len(ordered) // 10
    return int(ordered[cut]), int(ordered[len(ordered) - 1 - cut])


def _number(value: object) -> float | None:
    """The file's number, or ``None`` for anything that is none (a NaN and an infinity too)."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    try:
        number = float(value)
    except OverflowError:
        return None
    return number if math.isfinite(number) else None


def _text(value: object) -> str | None:
    return value if isinstance(value, str) else None


def _dict(value: object) -> Mapping[str, object]:
    return value if isinstance(value, dict) else {}


def weather_of(entry: Mapping[str, object]) -> Weather | Literal["cold"] | None:
    """The winter weather a district's own day in the predictions file names. ``mix``: an ice
    storm warning, :data:`ICE_COUNTS` of ice or more in its forecast, or a winter alert whose
    forecast holds little snow. ``snow``: :data:`SNOW_COUNTS` of snow or more; with no forecast
    read, a snow alert, a snow line that adds to the chance, or an outlook of snow. ``cold``:
    cold alone. ``None``: no winter weather."""
    why = _dict(entry.get("why"))
    base = _dict(why.get("base"))
    alert, counted = _text(base.get("alert")), _text(base.get("weather"))
    given = why.get("reasons")
    lines = {
        line["kind"]: line
        for line in (given if isinstance(given, list) else [])
        if isinstance(line, dict) and isinstance(line.get("kind"), str)
    }
    ice = _number(why.get("ice")) or _number(_dict(lines.get("ice")).get("inches")) or 0.0
    outlook = _dict(lines.get("outlook")).get("f")
    ahead = outlook[0] if isinstance(outlook, list | tuple) and outlook else None
    if alert == "ice_storm_warning" or ice >= ICE_COUNTS or ahead == 1:
        return "mix"
    snow = _number(why.get("snow"))
    if snow is not None and snow >= SNOW_COUNTS:
        return "snow"
    adds = (_number(_dict(lines.get("snow_total")).get("points")) or 0.0) > 0
    if snow is None and (alert in SNOW_ALERTS or counted in SNOW_WEATHER or adds or ahead == 0):
        return "snow"
    if alert in COLD_ALERTS or counted in COLD_WEATHER:
        return "cold"
    codes = entry.get("reasons")
    named = {code for code in codes if isinstance(code, int)} if isinstance(codes, list) else set()
    if named & {0, 1}:
        return "mix"
    return "cold" if 2 in named or ahead == 2 else None  # noqa: PLR2004 - extreme cold


_WEATHERS: Final = ("snow", "mix")


@dataclass(frozen=True, slots=True)
class _Day:
    """One day's numbers: an entry a district (percent, -1 for no chance), and which schools
    already announced."""

    chance: _Ints
    before: _Ints
    """The chance from before a change in the last hour, else :attr:`chance`."""
    over: _Bools
    """Whether the district's alert is already over (``why.alert_over``)."""
    weather: _Ints
    """Its place in :data:`_WEATHERS`, or -1."""
    announced: _Bools


def _day(
    predictions: Mapping[str, object],
    closings: Mapping[str, object],
    directory: Directory,
    day: date,
    now: datetime,
) -> _Day | None:
    """The day's numbers, or ``None`` when the predictions file does not hold it.

    Raises:
        PictureError: a file is malformed.
    """
    days = predictions.get("days")
    if not isinstance(days, list) or day.isoformat() not in days:
        return None
    column = days.index(day.isoformat())
    size = len(directory.district_ids)
    chance, before, weather = (np.full(size, -1, dtype=np.int64) for _ in range(3))
    over = np.zeros(size, dtype=np.bool_)
    rows = predictions.get("districts")
    for row in rows if isinstance(rows, list) else []:
        index, entry = _entry(row, column)
        if index >= size or entry.get("state") != "forecast":
            continue
        now_at = _number(entry.get("p_no_school"))
        if now_at is None:
            raise PictureError("predictions: a chance is malformed")
        chance[index] = before[index] = _percent(now_at)
        previous = entry.get("previous")
        if isinstance(previous, dict):
            was, at = _number(previous.get("p_no_school")), previous.get("at")
            if was is None:
                raise PictureError("predictions: a previous chance is malformed")
            if now - _instant(at, "predictions: previous") <= JUST_CHANGED:
                before[index] = _percent(was)
        over[index] = _dict(entry.get("why")).get("alert_over") is True
        found = weather_of(entry)
        weather[index] = _WEATHERS.index(found) if found in _WEATHERS else -1
    return _Day(chance, before, over, weather, _announced(closings, directory, day))


def _entry(row: object, column: int) -> tuple[int, Mapping[str, object]]:
    """A district's position and its entry for the file's day ``column``.

    Raises:
        PictureError: the row is malformed.
    """
    given = _dict(row)
    index, days = given.get("district"), given.get("days")
    if (
        not isinstance(index, int)
        or index < 0
        or not isinstance(days, list)
        or len(days) <= column
        or not isinstance(days[column], dict)
    ):
        raise PictureError("predictions: a district is malformed")
    return index, days[column]


def _announced(closings: Mapping[str, object], directory: Directory, day: date) -> _Bools:
    """The schools whose closing, delay or remote day ``day`` is in the closings file.

    Raises:
        PictureError: the file is malformed.
    """
    out = np.zeros(len(directory.school_ids), dtype=np.bool_)
    groups = closings.get("days")
    if not isinstance(groups, list):
        raise PictureError("closings.json: days is missing")
    for group in groups:
        if not isinstance(group, dict):
            raise PictureError("closings.json: a day is malformed")
        schools, statuses = _rows(group, len(directory.school_ids))
        if group.get("day") == day.isoformat():
            out[[s for s, status in zip(schools, statuses, strict=True) if status <= 2]] = True  # noqa: PLR2004 - an early dismissal is no word on tomorrow
    return out


def _filling(announced: int, total: int) -> bool:
    """Whether so many of an area's ``total`` schools announced that its closings post tells it."""
    return announced >= FILLING or 100 * announced >= FILLING_SHARE * total


@dataclass(frozen=True, slots=True)
class _Found:
    kind: Kind
    code: str
    fips: tuple[str, ...]
    tags: tuple[str, ...]
    city: str | None
    state: str
    zone: str
    day: date
    schools: _Ints
    chances: _Ints
    announced: _Ints
    weather: Weather
    area: _Ints
    """Every public school of the area, whatever it announced."""

    def key(self) -> tuple[int, int, str]:
        """The best first: the most schools the number says would be off (the number times the
        schools), then the higher number, then the lower code."""
        middle = lower_middle(self.chances)
        return (-middle * len(self.schools), -middle, self.code)


def _numbers_hold(schools: _Ints, total: int, owner: _Ints, day: _Day) -> Weather | None:
    """The weather of a place whose numbers may be told, else ``None``: ``schools`` are its
    public schools with a chance, of ``total`` that announced nothing."""
    owners = owner[schools]
    chances, count = day.chance[owners], len(schools)
    if 100 * count < KNOWN_SHARE * total or 100 * int((chances >= EDGE).sum()) < EDGE_SHARE * total:
        return None
    if lower_middle(chances) < MIN_CHANCE or lower_middle(day.before[owners]) < BEFORE:
        return None
    if 100 * int(day.over[owners].sum()) >= OVER_SHARE * count:
        return None
    weather = day.weather[owners]
    if 2 * int((weather == _WEATHERS.index("snow")).sum()) > count:
        return "snow"
    return "mix" if 2 * int((weather >= 0).sum()) > count else None


class _Files:
    """The live files over the directory, one day's numbers at a time."""

    def __init__(
        self,
        predictions: Mapping[str, object],
        closings: Mapping[str, object],
        directory: Directory,
        zones: Zones,
        now: datetime,
    ) -> None:
        self.predictions, self.closings = predictions, closings
        self.directory, self.now = directory, now
        self.owner: _Ints = np.where(
            directory.points.district == NO_DISTRICT, -1, directory.points.district.astype(np.int64)
        ).astype(np.int64)
        self.clocks = sorted(set(zones.district.values()))
        self.clock_of: _Ints = np.full(len(directory.district_ids), -1, dtype=np.int64)
        for index, zone in zones.district.items():
            if index < len(self.clock_of):
                self.clock_of[index] = self.clocks.index(zone)
        self._days: dict[date, _Day | None] = {}

    def on(self, day: date) -> _Day | None:
        if day not in self._days:
            self._days[day] = _day(self.predictions, self.closings, self.directory, day, self.now)
        return self._days[day]

    def clock(self, public: _Ints) -> str | None:
        """The zone most of the public schools ``public`` keep (ties: the first by name)."""
        at = self.clock_of[self.owner[public]]
        at = at[at >= 0]
        return self.clocks[int(np.argmax(np.bincount(at)))] if len(at) else None

    def tomorrow(self, public: _Ints) -> tuple[str, date, _Day] | None:
        """The clock of a place's schools, its tomorrow and that day's numbers."""
        zone = self.clock(public)
        if zone is None:
            return None
        day = self.now.astimezone(ZoneInfo(zone)).date() + timedelta(days=1)
        numbers = self.on(day)
        return None if numbers is None else (zone, day, numbers)


def _area_found(area: Area, files: _Files, full: _Bools) -> _Found | None:
    """The area's story, or ``None``. Marks its schools in ``full`` when its closings are coming
    in, so no district inside it is told either."""
    public = area.members[files.owner[area.members] >= 0]
    place = files.tomorrow(public) if len(public) else None
    if place is None:
        return None
    zone, day, numbers = place
    announced = area.members[numbers.announced[area.members]]
    if _filling(len(announced), len(area.members)):
        full[area.members] = True
        return None
    if not _between(files.now, zone, WINDOW) or not school_day(day, area.fips):
        return None
    left = public[~numbers.announced[public]]
    schools = left[numbers.chance[files.owner[left]] >= 0]
    if len(schools) < MIN_SCHOOLS:
        return None
    weather = _numbers_hold(schools, len(left), files.owner, numbers)
    if weather is None:
        return None
    chances = numbers.chance[files.owner[schools]]
    return _Found(
        area.kind, area.code, area.fips, area.tags, area.city, area.state, zone, day,
        schools, chances, announced, weather, public,
    )  # fmt: skip


def _district_found(
    owner: int, schools: _Ints, files: _Files, full: _Bools, cities: Sequence[Anchor]
) -> _Found | None:
    """One big district's story, or ``None``: every school of it stands at its one chance."""
    code = district_state(files.directory, owner)
    name = district_name(files.directory.district_names[owner], code)
    if len(schools) < DISTRICT_MIN or words(name) > DISTRICT_NAME_WORDS:
        return None
    place = files.tomorrow(schools)
    if place is None or not code or bool(full[schools].any()):
        return None
    zone, day, numbers = place
    if bool(numbers.announced[schools].any()) or numbers.chance[owner] < 0:
        return None
    if not _between(files.now, zone, WINDOW) or not school_day(day, (code,), district=True):
        return None
    weather = _numbers_hold(schools, len(schools), files.owner, numbers)
    if weather is None:
        return None
    state = STATES[code]
    city = near_city(files.directory, schools, state, cities, alone=True)
    return _Found(
        "d", str(owner), (code,), (tag(code),), city, state, zone, day,
        schools, numbers.chance[files.owner[schools]], schools[:0], weather, schools,
    )  # fmt: skip


def _towns(directory: Directory) -> frozenset[int]:
    """The districts a story may name: a storm report's (:func:`~.storm.nameable`) but the ones
    of no state (the Bureau of Indian Education's) or no town (:data:`NO_TOWN`) and New York
    City's own (named as one)."""
    names = directory.district_names
    return frozenset(
        index
        for index in nameable(directory)
        if district_state(directory, index)
        and not NO_TOWN.search(names[index])
        and not NYC_PART.search(names[index])
    )


def _named(
    found: _Found,
    files: _Files,
    schools_of: Mapping[int, _Ints],
    towns: frozenset[int],
    cities: Sequence[Anchor],
) -> tuple[District, ...]:
    """The biggest districts of an area's story, each with its own chance, whatever it is: every
    school of it inside the area, none announced, at most :data:`NAMED`. New York City's are one,
    by the lower middle value over its schools."""
    numbers = files.on(found.day)
    assert numbers is not None  # noqa: S101 - the story was found in it
    inside = np.zeros(len(files.owner), dtype=np.bool_)
    inside[found.area] = True

    def whole(owner: int) -> bool:
        schools = schools_of[owner]
        return bool(inside[schools].all()) and not bool(numbers.announced[schools].any())

    names = files.directory.district_names
    owners = {int(owner) for owner in set(files.owner[found.schools].tolist())}
    picked = [
        (len(schools_of[owner]), owner, int(numbers.chance[owner]))
        for owner in owners & towns
        if whole(owner)
    ]
    parts = [
        index
        for index, name in enumerate(names)
        if NYC_PART.search(name)
        and district_state(files.directory, index) == NYC_FIPS
        and index in schools_of
    ]
    if parts and set(parts) <= owners and all(whole(part) for part in parts):
        held_here = np.concatenate([schools_of[part] for part in parts])
        middle = lower_middle(numbers.chance[files.owner[held_here]])
        picked.append((len(held_here), -1, middle))
    picked = sorted(picked, key=lambda item: (-item[0], item[1]))[:NAMED]
    shorts = short_names(
        files.directory,
        [owner for _, owner, _ in picked if owner >= 0],
        cities,
        (found.city, found.state),
    )
    return tuple(
        District(name=NYC if owner < 0 else shorts[owner], chance=chance, schools=size)
        for size, owner, chance in picked
    )


def _own(found: _Found, files: _Files, cities: Sequence[Anchor]) -> District:
    """The one district of a district's story, with its own tag."""
    owner = int(found.code)
    name = short_names(files.directory, [owner], cities)[owner]
    return District(
        name=name,
        chance=lower_middle(found.chances),
        schools=len(found.schools),
        tag=district_tag(files.directory, owner, name, found.city, cities),
    )


def find_chance(  # noqa: PLR0913 - the live files, the places and the time
    *,
    predictions: Mapping[str, object] | None,
    closings: Mapping[str, object] | None,
    directory: Directory,
    areas: Sequence[Area],
    now: datetime,
    cities: Sequence[Anchor] = (),
) -> tuple[Told, ...]:
    """The run's stories, the best first, none of a state another one holds, at most
    :data:`STORIES`; empty on a calm day, on a day off, outside the window, and whenever a file
    is missing, another directory's or no longer current. Whole states come first, then metros;
    a district of :data:`DISTRICT_MIN` schools or more only when no area qualifies. In a group,
    the most schools the number says would be off come first (:meth:`_Found.key`).

    Raises:
        PictureError: a live file is malformed.
    """
    now = now.astimezone(UTC)
    zones = school_zones(predictions, directory)
    if predictions is None or closings is None or zones is None:
        return ()
    if not closings_read(closings, directory):
        return ()
    predictions_at = _instant(predictions.get("generated_at"), "predictions")
    closings_at = _instant(closings.get("generated_at"), "closings.json")
    files = _Files(predictions, closings, directory, zones, now)
    full = np.zeros(len(directory.school_ids), dtype=np.bool_)
    found = [place for area in areas if (place := _area_found(area, files, full)) is not None]
    schools_of = _by_district(directory)
    towns = _towns(directory)
    if not found:
        found = [
            place
            for owner in sorted(towns)
            if (place := _district_found(owner, schools_of[owner], files, full, cities)) is not None
        ]
    told: list[Told] = []
    states: set[str] = set()
    for pick in sorted(found, key=lambda item: (item.kind == "m", item.key())):
        if len(told) == STORIES:
            break
        if states & set(pick.fips):
            continue
        low, high = spread(pick.chances)
        story = ChanceStory(
            kind=pick.kind,
            slot=slot_of(pick.kind, pick.code, pick.day, pick.fips),
            day=pick.day,
            zone=pick.zone,
            city=pick.city,
            state=pick.state,
            tags=pick.tags,
            fips=pick.fips,
            chance=lower_middle(pick.chances),
            low=low,
            high=high,
            schools=len(pick.schools),
            announced=len(pick.announced),
            weather=pick.weather,
            named=(_own(pick, files, cities),)
            if pick.kind == "d"
            else _named(pick, files, schools_of, towns, cities),
            predictions_at=predictions_at,
            closings_at=closings_at,
        )
        if held(story, now) is not None:
            continue
        states |= set(pick.fips)
        told.append(Told(story, pick.schools, pick.chances, pick.announced))
    return tuple(told)

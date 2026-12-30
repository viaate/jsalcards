"""The chance posts' rule (snowlight.social.chance) on SYNTHETIC worlds (tests/social/
storm_world.py): made-up schools, districts and chances, none of them a fact about a real place."""

from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import numpy as np
import pytest
from pydantic import ValidationError
from shapely.geometry import box

from snowlight.predict.calendar import is_school_day
from snowlight.social import chance, storm
from snowlight.social.chance import (
    MIN_CHANCE,
    ChanceStory,
    Told,
    day_rule,
    find_chance,
    held,
    lower_middle,
    parse_chance_slot,
    school_day,
    spread,
    watch_window,
    weather_of,
)
from snowlight.social.outlook import check, write
from snowlight.social.picture import FRESH, STATES, PictureError
from snowlight.social.storm import Anchor, Area, City, anchors, areas
from social.storm_world import FAR, STATE, TOWN, Storm, World, closings, ring, storm_world

TODAY = date(2027, 1, 13)
DAY = date(2027, 1, 14)
"""A Thursday, weeks from any break."""
NOW = datetime(2027, 1, 13, 22, 14, tzinfo=UTC)
"""5:14 PM Eastern."""
CALM = {"state": "no_threat"}

type Entry = dict[str, Any]


def stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def entry(  # noqa: PLR0913 - what a day's entry can say
    percent: int,
    *,
    snow: float | None = 6.0,
    ice: float | None = None,
    alert: str | None = "winter_storm_warning",
    weather: str | None = None,
    codes: tuple[int, ...] = (0,),
    lines: tuple[Entry, ...] = (),
    was: int | None = None,
    ago: int = 20,
    over: bool = False,
) -> Entry:
    """A district's day: ``percent`` chance of no school, on snow under a warning unless given;
    ``was`` the chance it had until ``ago`` minutes before :data:`NOW`."""
    base: Entry = {"kind": "class", "points": 10, "alert": alert}
    if weather is not None:
        base["weather"] = weather
    why: Entry = {"base": base, "reasons": list(lines)}
    if snow is not None:
        why["snow"] = snow
    if ice is not None:
        why["ice"] = ice
    if over:
        why["alert_over"] = True
    out: Entry = {
        "state": "forecast",
        "p_no_school": percent / 100,
        "p_delay": 0.05,
        "reasons": list(codes),
        "why": why,
    }
    if was is not None:
        out["previous"] = {"at": stamp(NOW - timedelta(minutes=ago)), "p_no_school": was / 100}
    return out


def cold_morning(
    percent: int, *, snow: float, ice: float | None = None, alert: str | None = None
) -> Entry:
    """A district's day that starts at its very cold morning, with no cold warning out."""
    given = entry(percent, snow=snow, ice=ice, codes=() if alert is None else (0,))
    base = {"kind": "cold_morning", "points": percent, "feels": -14, "often": 1}
    given["why"]["base"] = base if alert is None else base | {"alert": alert}
    return given


def told(  # noqa: PLR0913 - the files, the places and the time of one find
    world: World,
    entries: Mapping[int, Entry | int],
    rows: dict[int, int] | None = None,
    *,
    now: datetime = NOW,
    made: datetime | None = None,
    seen: datetime | None = None,
    days: tuple[date, date] = (TODAY, DAY),
    places: tuple[Area, ...] | None = None,
    cities: tuple[Anchor, ...] = (),
) -> tuple[Told, ...]:
    """The stories of a world where each district of ``entries`` has that chance tomorrow (a
    whole percent, or an :func:`entry`) and every other one no threat."""
    given = {k: [CALM, entry(v) if isinstance(v, int) else v] for k, v in entries.items()}
    at = stamp(made or now - timedelta(minutes=7))
    return find_chance(
        predictions=world.predictions(days, at, given),
        closings=closings(world, {days[1]: rows or {}}, stamp(seen or now - timedelta(minutes=2))),
        directory=world.directory(),
        areas=world.areas() if places is None else places,
        now=now,
        cities=cities,
    )


METRO = range(10)
"""The metro's districts in :func:`storm_world`, 20 public schools each."""
REST = range(10, 20)
"""The state's other districts, 20 each."""


def metro(percents: Mapping[int, int] | None = None, base: int = 60) -> dict[int, Entry | int]:
    """The metro at ``base`` but for ``percents``, the rest of the state at the edge of it."""
    return {**dict.fromkeys(REST, 5), **{n: (percents or {}).get(n, base) for n in METRO}}


def only(found: tuple[Told, ...]) -> ChanceStory:
    assert len(found) == 1
    return found[0].story


# -- the number and who it is of -----------------------------------------------------------


def test_an_area_is_told_by_the_lower_middle_chance_of_its_public_schools() -> None:
    s = storm_world()
    chances = {0: 58, 1: 52, 2: 55, 3: 57, 4: 59, 5: 61, 6: 63, 7: 66, 8: 70, 9: 72}
    [found] = told(s.world, metro(chances))
    story = found.story
    assert (story.kind, story.city, story.state, story.place) == (
        "m",
        "Testville",
        "Indiana",
        "Testville area, Indiana",
    )
    assert story.slot == "chance-2027-01-14-m5-18"
    assert (story.day, story.zone, story.tags, story.fips) == (
        DAY,
        "America/New_York",
        ("#INwx",),
        ("18",),
    )
    # The middle is between 59 and 61: the lower one, a number a district shows.
    assert (story.chance, story.low, story.high) == (59, 55, 70)
    # 200 public schools; the 20 private ones are counted in nothing.
    assert story.schools == 200
    assert sorted(found.schools.tolist()) == sorted(s.metro)
    assert np.bincount(found.chances)[[52, 72]].tolist() == [20, 20]
    assert story.predictions_at == NOW - timedelta(minutes=7)
    assert story.closings_at == NOW - timedelta(minutes=2)
    # Its biggest districts, each with its own chance, whatever it is.
    assert [(one.name, one.chance, one.schools) for one in story.named] == [
        ("<District A>", 58, 20),
        ("<District M0>", 52, 20),
        ("<District M1>", 55, 20),
    ]


@pytest.mark.parametrize(
    ("values", "middle"),
    [([50, 51], 50), ([49, 51], 49), ([10, 60, 70], 60), ([33, 33, 60, 60], 33), ([64], 64)],
)
def test_the_middle_is_a_number_of_the_list_never_between_two(
    values: list[int], middle: int
) -> None:
    assert lower_middle(np.array(values[::-1])) == middle


def test_the_range_holds_at_least_80_percent_and_the_middle() -> None:
    rng = np.random.default_rng(7)
    for size in (1, 2, 9, 10, 11, 50, 333):
        values = rng.integers(1, 100, size)
        low, high = spread(values)
        assert low <= lower_middle(values) <= high
        assert 100 * int(((values >= low) & (values <= high)).sum()) >= 80 * size


def test_an_area_is_told_at_50_percent_and_not_at_49() -> None:
    s = storm_world()
    assert MIN_CHANCE == 50
    assert only(told(s.world, metro(base=50))).chance == 50
    assert told(s.world, metro(base=49)) == ()
    # Half its schools at 49, half at 51: the lower middle value is 49, never rounded up, so
    # only one of its districts is told.
    [found] = told(s.world, metro(dict.fromkeys(range(5), 49), base=51))
    assert (found.story.kind, found.story.chance) == ("d", 51)


def test_an_area_at_the_edge_of_the_storm_is_not_told() -> None:
    s = storm_world()
    assert only(told(s.world, metro({8: 29, 9: 29}, base=70))).chance == 70
    # Three of ten districts under 30%: 70% of its schools, under 80%. No district either.
    assert [t.story.kind for t in told(s.world, metro({7: 29, 8: 29, 9: 29}, base=70))] == ["d"]
    assert only(told(s.world, metro({7: 30, 8: 29, 9: 29}, base=70))).kind == "m"


def test_an_area_needs_a_chance_for_nine_of_ten_schools_and_50_schools() -> None:
    s = storm_world()
    one_out = metro()
    del one_out[9]
    assert only(told(s.world, one_out)).schools == 180
    del one_out[8]
    assert [t.story.kind for t in told(s.world, one_out)] == ["d"]

    small = World()
    index = small.district("<District> Schools")
    small.schools(ring(TOWN.lat, TOWN.lon, 49, 5.0), index)
    assert [t.story.kind for t in told(small, {index: 70})] == ["d"]
    small.schools(ring(TOWN.lat, TOWN.lon, 1, 2.0), index)
    assert only(told(small, {index: 70})).kind == "s"


# -- what holds it back --------------------------------------------------------------------


@pytest.mark.parametrize(
    ("was", "ago", "is_told"),
    [
        (39, 20, False),
        (40, 20, True),
        (39, 90, False),  # the last file that said 39 may be 90 minutes old: files come each 30
        (39, 91, True),  # it has stood for an hour or more
        (5, 300, True),  # since noon
    ],
)
def test_a_chance_that_just_jumped_is_no_story(was: int, ago: int, is_told: bool) -> None:
    s = storm_world()
    entries: dict[int, Entry | int] = {
        **metro(),
        **{n: entry(60, was=was, ago=ago) for n in METRO},
    }
    assert bool(told(s.world, entries)) is is_told


def test_an_area_whose_alert_is_over_for_a_quarter_is_no_story() -> None:
    s = storm_world()

    def world(over: int) -> dict[int, Entry | int]:
        return {**metro(), **{n: entry(60, over=n < over) for n in METRO}}

    assert only(told(s.world, world(2))).kind == "m"
    # Three of ten over: the area goes, and a district that is over is not told either.
    [found] = told(s.world, world(3))
    assert (found.story.kind, found.story.code) == ("d", "3")
    assert told(s.world, world(10)) == ()


@pytest.mark.parametrize(
    ("given", "expected"),
    [
        (entry(60), "snow"),
        (entry(60, snow=1.0, alert=None, codes=()), "snow"),
        (entry(60, snow=0.4), "mix"),  # a winter storm warning with little snow of its own
        (entry(60, snow=None), "snow"),  # no forecast read: the warning says it
        (entry(60, snow=None, alert=None, weather="lake_snow"), "snow"),
        (entry(60, snow=None, alert=None, weather="advisory"), "mix"),
        (
            entry(
                60, snow=None, alert=None, codes=(), lines=({"kind": "snow_total", "points": 9},)
            ),
            "snow",
        ),
        (
            entry(
                60, snow=None, alert=None, codes=(), lines=({"kind": "outlook", "f": [0, 3, 6]},)
            ),
            "snow",
        ),
        (entry(60, snow=8.0, alert="ice_storm_warning", codes=(1,)), "mix"),
        (entry(60, snow=4.0, ice=0.1), "mix"),
        (entry(60, snow=4.0, ice=0.09), "snow"),
        (entry(60, snow=0.0, alert="extreme_cold_warning", codes=(2,)), "cold"),
        (entry(60, snow=0.2, alert=None, weather="cold", codes=(2,)), "cold"),
        # A very cold morning gives the chance, not the inch of snow or the alert beside it.
        (cold_morning(56, snow=1.0), "cold"),
        (cold_morning(56, snow=6.0, alert="winter_storm_warning"), "cold"),
        (cold_morning(56, snow=0.0, ice=0.2), "cold"),
        (entry(60, snow=0.0, alert=None, codes=(3,)), None),  # a flood
        (entry(60, snow=0.0, alert=None, codes=()), None),
        ({"state": "forecast", "p_no_school": 0.6, "why": None}, None),
        # Values that are none of the file's own say nothing, and stop nothing.
        (
            {
                "state": "forecast",
                "p_no_school": 0.6,
                "reasons": [[1], None],
                "why": {
                    "snow": float("nan"),
                    "ice": 10**400,
                    "base": {"alert": ["ice_storm_warning"], "weather": {"a": 1}},
                },
            },
            None,
        ),
    ],
)
def test_the_weather_is_read_from_the_districts_own_data(
    given: Entry, expected: str | None
) -> None:
    assert weather_of(given) == expected


def test_a_snow_day_only_when_most_schools_have_snow_and_cold_alone_is_no_story() -> None:
    s = storm_world()
    ice, cold = (
        entry(60, snow=0.2, ice=0.3, alert="ice_storm_warning", codes=(1,)),
        entry(60, snow=0.0, alert="extreme_cold_warning", codes=(2,)),
    )

    def world(other: Entry, count: int) -> dict[int, Entry | int]:
        return {**metro(), **dict.fromkeys(range(count), other)}

    assert only(told(s.world, world(ice, 4))).outcome == "a snow day"
    assert only(told(s.world, world(ice, 5))).outcome == "no school"
    assert only(told(s.world, world(ice, 10))).outcome == "no school"
    assert only(told(s.world, world(cold, 4))).outcome == "a snow day"
    # A very cold morning with no cold warning out is cold alone too, an inch of snow beside it.
    assert told(s.world, world(cold_morning(60, snow=1.0), 10)) == ()
    # Half of it or more on cold alone: no area, and only a district with snow of its own.
    [found] = told(s.world, world(cold, 5))
    assert (found.story.kind, found.story.code) == ("d", "5")
    assert told(s.world, world(cold, 10)) == ()


def test_schools_that_already_announced_are_left_out_and_not_named() -> None:
    s = storm_world()
    # Nine schools of the biggest district are closed, delayed or remote: under both floors.
    rows = {school: n % 3 for n, school in enumerate(s.metro[:9])}
    [found] = told(s.world, metro({0: 90}), rows)
    assert (found.story.schools, found.story.announced) == (191, 9)
    assert sorted(found.announced.tolist()) == sorted(rows)
    assert not set(found.schools.tolist()) & set(rows)
    assert [one.name for one in found.story.named] == [
        "<District M0>",
        "<District M1>",
        "<District M2>",
    ]
    # An early dismissal is about the day itself.
    [found] = told(s.world, metro(), dict.fromkeys(s.metro[:9], 3))
    assert (found.story.schools, found.story.announced) == (200, 0)


def test_an_area_whose_closings_come_in_is_left_to_the_closings_post() -> None:
    s = storm_world()
    # 220 schools in the area (its private ones too): 21 announced, then 22 (one in ten).
    assert only(told(s.world, metro(), dict.fromkeys(s.metro[:21], 0))).announced == 21
    assert told(s.world, metro(), dict.fromkeys(s.metro[:22], 0)) == ()
    assert told(s.world, metro(), dict.fromkeys(s.private + s.metro[:2], 1)) == ()
    # The whole state's 400: 25 is enough, and no district inside is told either.
    all_of_it = dict.fromkeys((*METRO, *REST), 60)
    assert only(told(s.world, all_of_it, dict.fromkeys(s.rest[:24], 0))).kind == "s"
    # At 25 the state goes; the metro, with none of them, is still told.
    assert only(told(s.world, all_of_it, dict.fromkeys(s.rest[:25], 0))).kind == "m"
    far = {**dict.fromkeys(METRO, 5), **dict.fromkeys(REST, 5), 19: 80}
    assert only(told(s.world, far)).slot == "chance-2027-01-14-d19-18"
    assert told(s.world, far, dict.fromkeys(s.rest[:25], 0)) == ()


# -- which stories, and in what order ------------------------------------------------------


def _country(*sizes: tuple[str, int]) -> tuple[World, tuple[Area, ...], list[int]]:
    """A world of one district a state (FIPS, schools), each in an outline of its own."""
    world, shapes, made = World(), [], []
    for n, (fips, size) in enumerate(sizes):
        index = world.district(f"<District {n}> Schools", state=fips)
        lon = -100.0 + 4 * n
        world.schools(ring(40.0, lon, size, 10.0), index, state=fips)
        shapes.append((STATES[fips], box(lon - 1, 39, lon + 1, 41)))
        made.append(index)
    return world, areas(world.directory(), (), shapes), made


def test_states_come_first_then_metros_and_a_state_is_told_once() -> None:
    s = storm_world()
    # The state qualifies as well as its metro, whose number is higher: the state, once.
    both = {**dict.fromkeys(METRO, 90), **dict.fromkeys(REST, 55)}
    story = only(told(s.world, both))
    assert (story.kind, story.place, story.slot) == ("s", "Indiana", "chance-2027-01-14-s18-18")
    assert (story.chance, story.low, story.high, story.schools) == (55, 55, 90, 400)
    assert len(story.named) == 3


def test_at_most_three_stories_the_most_schools_expected_off_first() -> None:
    world, places, d = _country(("18", 60), ("19", 100), ("29", 60), ("31", 80), ("20", 55))
    chances: dict[int, Entry | int] = {d[0]: 80, d[1]: 50, d[2]: 85, d[3]: 60, d[4]: 90}
    found = told(world, chances, places=places)
    # 60 x 85 = 5,100; 100 x 50 = 5,000; 55 x 90 = 4,950; then 80 x 60 and 60 x 80 (4,800).
    assert [t.story.state for t in found] == ["Missouri", "Iowa", "Kansas"]
    # A tie on the schools goes to the higher number.
    del chances[d[2]], chances[d[1]], chances[d[4]]
    assert [t.story.state for t in told(world, chances, places=places)] == ["Indiana", "Nebraska"]


def test_a_metro_in_two_states_holds_both() -> None:
    world = World()
    here = world.district("<District A> Schools")
    there = world.district("<District B> Schools", state="39")
    world.schools(ring(TOWN.lat, TOWN.lon, 60, 5.0), here)
    world.schools(ring(TOWN.lat, TOWN.lon, 45, 8.0), there, state="39")
    shapes = [(STATES[STATE], box(-88.1, 37.8, -84.8, 41.8))]
    places = areas(world.directory(), (TOWN,), shapes)
    # Neither state is told: one is on the edge, the other has too few schools.
    found = told(world, {here: 60, there: 60}, places=places)
    assert [t.story.kind for t in found] == ["s"]
    metro_only = tuple(area for area in places if area.kind == "m")
    story = only(told(world, {here: 60, there: 60}, places=metro_only))
    assert (story.fips, story.tags) == (("18", "39"), ("#INwx", "#OHwx"))
    assert story.slot == "chance-2027-01-14-m5-18.39"


def test_one_big_district_is_told_only_when_no_area_is() -> None:
    s = storm_world()
    cities = anchors((TOWN,), ((STATES[STATE], box(-88.1, 37.8, -84.8, 41.8)),))
    [found] = told(s.world, metro({**dict.fromkeys(METRO, 5), 0: 61}), cities=cities)
    story = found.story
    assert (story.kind, story.slot) == ("d", "chance-2027-01-14-d0-18")
    assert story.place == "<District A> schools, Indiana"
    assert (story.chance, story.low, story.high, story.schools) == (61, 61, 61, 20)
    assert (story.city, story.announced) == ("Testville", 0)
    assert [(one.name, one.chance, one.schools) for one in story.named] == [
        ("<District A>", 61, 20)
    ]
    assert sorted(found.schools.tolist()) == sorted(s.metro[:20])
    # One of its schools has announced: the district has spoken.
    assert told(s.world, metro({**dict.fromkeys(METRO, 5), 0: 61}), {s.metro[3]: 1}) == ()


def test_a_district_that_reads_as_one_school_is_named_as_many_or_not_at_all() -> None:
    s = storm_world()
    for index, name in enumerate(
        (
            "SCHOOL OF THE <OSAGE>",
            "<Billings> Elem",
            "<Kern> High",
            "<Greece> Central School District",
        )
    ):
        s.world.district_names[index] = name
    # The one name that no plural makes clear is left out: the next biggest is named.
    [found] = told(s.world, metro({1: 58, 2: 61, 3: 62}))
    assert [(one.name, one.chance) for one in found.story.named] == [
        ("<Billings> Elementary schools", 58),
        ("<Kern> High schools", 61),
        ("<Greece> Central schools", 62),
    ]
    assert check(write(found.story), found.story) == []
    # One told on its own: many schools in its first line, its own name in its tag.
    alone = only(told(s.world, metro({**dict.fromkeys(METRO, 5), 1: 61})))
    assert alone.place == "<Billings> Elementary schools, Indiana"
    assert (alone.named[0].name, alone.named[0].tag) == (
        "<Billings> Elementary schools",
        "#BillingsElem",
    )
    assert check(write(alone), alone) == []
    assert told(s.world, metro({**dict.fromkeys(METRO, 5), 0: 61})) == ()


def test_a_small_district_an_agency_or_a_long_name_is_never_told_alone() -> None:
    for name, size, is_told in (
        ("<District> Schools", 20, True),
        ("<District> Schools", 19, False),
        ("<State> Department of Corrections", 25, False),
        ("<County> Career and Technology Center", 25, False),
        ("<One> Two Three Four Five Six Schools", 25, False),
    ):
        world = World()
        index = world.district(name)
        world.schools(ring(FAR[0], FAR[1], size, 5.0), index)
        assert bool(told(world, {index: 70})) is is_told, name
    # A district of no state (the Bureau of Indian Education's have a code of their own).
    world = World()
    index = world.district("<District> Schools", state="59")
    world.schools(ring(FAR[0], FAR[1], 20, 5.0), index, state="59")
    assert told(world, {index: 70}) == ()


def test_new_york_citys_districts_are_named_as_one_city() -> None:
    world = World()
    parts = [
        world.district(f"NEW YORK CITY GEOGRAPHIC DISTRICT #{n:2d}", state="36") for n in (1, 2, 3)
    ]
    other = world.district("MADEUPVILLE CITY SCHOOL DISTRICT", state="36")
    for index, size in (*zip(parts, (10, 25, 20), strict=True), (other, 40)):
        world.schools(ring(40.7, -74.0, size, 5.0, turn=index), index, state="36")
    places = areas(world.directory(), (), ())
    chances: dict[int, Entry | int] = {parts[0]: 40, parts[1]: 70, parts[2]: 50, other: 65}
    story = only(told(world, chances, places=places))
    assert story.place == "New York State"
    # 55 schools: 10 at 40, 20 at 50, 25 at 70, so the lower middle one stands at 50.
    assert [(one.name, one.chance, one.schools) for one in story.named] == [
        ("New York City", 50, 55),
        ("Madeupville City", 65, 40),
    ]
    # One of its schools announced: the city is not named. And no part is told on its own.
    story = only(told(world, chances, {0: 0}, places=places))
    assert [one.name for one in story.named] == ["Madeupville City"]
    assert told(world, {parts[1]: 90}, places=places) == ()


@pytest.mark.parametrize(
    ("name", "left_out"),
    [
        ("<County> BOCES", True),
        ("<State> SCHLS FOR THE SEV DISABLED", True),
        ("<State> Schools for the Deaf and the Blind", True),
        ("<State> Tech System", True),
        ("<Region> Educational Cooperative", True),
        ("<County> Office of Education", True),
        ("<County> ROE", True),
        ("Intermediate School District 999", True),
        ("<Town> Joint School District", False),
        ("<Town> Regional School District", False),
        ("<Town> Cooperative School District", False),
        ("State <Town> Area SD", False),
        ("Blind <Town>-Rye UNION FREE SCHOOL DISTRICT", False),
        ("Madeuproe Community Schools", False),
    ],
)
def test_an_agency_or_a_state_school_is_no_towns_district(name: str, left_out: bool) -> None:
    assert (storm.NO_TOWN.search(name) is not None) is left_out


# -- the clock, the files and the days -----------------------------------------------------


@pytest.mark.parametrize(
    ("hour", "minute", "is_told"),
    [(15, 59, False), (16, 0, True), (18, 59, True), (19, 0, False), (6, 30, False)],
)
def test_a_story_is_told_from_4_to_7_pm_on_the_areas_clock(
    hour: int, minute: int, is_told: bool
) -> None:
    s = storm_world()
    now = datetime(2027, 1, 13, hour, minute, tzinfo=ZoneInfo("America/New_York"))
    assert bool(told(s.world, metro(), now=now)) is is_told


def test_an_area_keeps_the_clock_most_of_its_schools_keep() -> None:
    world = World()
    east = world.district("<District A> Schools", zone="America/New_York")
    west = world.district("<District B> Schools", zone="America/Chicago")
    world.schools(ring(TOWN.lat, TOWN.lon, 40, 5.0), east)
    world.schools(ring(TOWN.lat, TOWN.lon, 70, 8.0), west)
    chances: dict[int, Entry | int] = {east: 60, west: 60}
    evening = NOW + timedelta(hours=2)  # 7:14 PM Eastern, 6:14 PM Central
    story = only(told(world, chances, now=evening))
    assert (story.zone, story.day) == ("America/Chicago", DAY)
    assert told(world, chances, now=NOW - timedelta(minutes=30)) != ()  # 4:44 PM Eastern
    assert told(world, chances, now=NOW - timedelta(minutes=80)) == ()  # 3:54 PM Central


@pytest.mark.parametrize(
    ("made", "seen", "is_told"),
    [
        (60, 2, True),
        (61, 2, False),
        (-15, 2, True),
        (-16, 2, False),
        (7, 20, True),
        (7, 21, False),
        (7, -3, False),
    ],
)
def test_both_files_must_be_current(made: int, seen: int, is_told: bool) -> None:
    assert timedelta(minutes=20) == FRESH
    s = storm_world()
    found = told(
        s.world,
        metro(),
        made=NOW - timedelta(minutes=made),
        seen=NOW - timedelta(minutes=seen),
    )
    assert bool(found) is is_told


def test_no_story_without_both_files_of_this_directory() -> None:
    s = storm_world()
    good: dict[str, Any] = {
        "predictions": s.world.predictions(
            (TODAY, DAY),
            stamp(NOW - timedelta(minutes=7)),
            {k: [CALM, entry(60)] for k in (*METRO, *REST)},
        ),
        "closings": closings(s.world, {}, stamp(NOW)),
        "directory": s.world.directory(),
        "areas": s.world.areas(),
        "now": NOW,
    }
    assert len(find_chance(**good)) == 1
    other = {**s.world.stamp(), "generated_on": "2026-11-28"}
    for change in (
        {"predictions": None},
        {"closings": None},
        {"predictions": {**good["predictions"], "directory": other}},
        {"closings": {**good["closings"], "directory": other}},
        # A file that does not hold the area's tomorrow.
        {"predictions": {**good["predictions"], "days": ["2027-01-12", "2027-01-13"]}},
    ):
        assert find_chance(**{**good, **change}) == ()


def _break(change: Callable[[Entry], object]) -> Entry:
    given = entry(60, was=50)
    change(given)
    return given


@pytest.mark.parametrize(
    "given",
    [
        _break(lambda e: e["previous"].update(at="yesterday")),
        _break(lambda e: e["previous"].pop("p_no_school")),
        _break(lambda e: e.update(previous={"at": stamp(NOW), "p_no_school": "50"})),
        _break(lambda e: e["previous"].update(p_no_school=float("nan"))),
    ],
)
def test_a_malformed_predictions_file_is_refused(given: Entry) -> None:
    s = storm_world()
    with pytest.raises(PictureError):
        told(s.world, {**metro(), 3: given})


def test_a_file_the_page_would_not_read_makes_no_story() -> None:
    s = storm_world()
    for given in (
        _break(lambda e: e.update(p_no_school="60")),
        _break(lambda e: e.pop("p_no_school")),
        _break(lambda e: e.update(p_no_school=float("inf"))),
        {"state": "unknown"},
    ):
        assert told(s.world, {**metro(), 3: given}) == ()


def test_a_day_off_has_no_story() -> None:
    s = storm_world()

    def evening(today: date) -> tuple[Told, ...]:
        return told(
            s.world,
            metro(),
            now=datetime(today.year, today.month, today.day, 22, 14, tzinfo=UTC),
            days=(today, today + timedelta(days=1)),
        )

    for today, is_told in (
        (date(2027, 1, 13), True),
        (date(2027, 1, 15), False),  # for a Saturday
        (date(2027, 1, 17), False),  # for MLK Day
        (date(2027, 1, 18), False),  # the Tuesday after it
        (date(2027, 1, 19), True),
        (date(2027, 1, 4), False),
        (date(2027, 1, 5), True),
        (date(2027, 3, 4), True),
        (date(2027, 3, 8), False),  # spring break
    ):
        assert bool(evening(today)) is is_told, today


def _told_days(first: date, last: date, fips: str, *, district: bool = False) -> set[date]:
    days = (first + timedelta(days=n) for n in range((last - first).days + 1))
    return {day for day in days if school_day(day, [fips], district=district)}


def test_the_first_day_told_after_winter_break() -> None:
    for year, first in (
        (2025, date(2025, 1, 8)),  # Jan 4 is a Saturday: school from Mon, Jan 6
        (2026, date(2026, 1, 7)),
        (2027, date(2027, 1, 6)),
        (2028, date(2028, 1, 6)),  # Jan 4 is a Tuesday
        (2029, date(2029, 1, 9)),  # Jan 4 is a Thursday: many start the Monday after
        (2034, date(2034, 1, 9)),  # Jan 4 is a Wednesday
    ):
        told_days = _told_days(date(year - 1, 12, 18), date(year, 1, 20), "18")
        assert min(told_days) == first, year


def test_the_days_next_to_a_break_are_left_out() -> None:
    winter = _told_days(date(2026, 11, 1), date(2027, 6, 15), "18")
    for day in (
        date(2026, 11, 25),  # the Wednesday before Thanksgiving
        date(2026, 11, 30),  # the Monday after it
        date(2027, 1, 18),
        date(2027, 1, 19),
        date(2027, 2, 12),  # the Friday before Presidents' Day
        date(2027, 2, 15),
        date(2027, 2, 16),
        date(2027, 3, 26),  # Good Friday
        date(2027, 3, 29),  # Easter Monday
    ):
        assert is_school_day(day) or day.weekday() < 5
        assert day not in winter, day
    for day in (
        date(2026, 11, 20),
        date(2026, 12, 1),
        date(2026, 12, 17),
        date(2027, 1, 15),
        date(2027, 1, 20),
        date(2027, 2, 11),
        date(2027, 2, 17),
        date(2027, 3, 5),
    ):
        assert day in winter, day


def test_some_states_have_more_days_off() -> None:
    presidents_week = [date(2027, 2, 17) + timedelta(days=n) for n in range(3)]
    week_after = [date(2027, 2, 22) + timedelta(days=n) for n in range(5)]
    for fips, first, second in (
        ("18", True, True),
        ("25", False, True),
        ("36", False, True),
        ("23", False, False),
        ("33", False, False),
        ("50", False, False),
    ):
        assert all(school_day(day, [fips]) is first for day in presidents_week), fips
        assert all(school_day(day, [fips]) is second for day in week_after), fips
    # A metro of two states keeps the days off of both.
    assert not school_day(presidents_week[0], ["18", "36"])
    pulaski = date(2027, 3, 1)
    assert not school_day(pulaski, ["17"])
    assert school_day(pulaski, ["18"])


def test_nothing_is_told_in_spring_break_and_a_district_even_earlier() -> None:
    areas_told = _told_days(date(2027, 2, 24), date(2027, 5, 5), "18")
    assert max(day for day in areas_told if day.month <= 3) == date(2027, 3, 5)
    assert min(day for day in areas_told if day.month >= 4) == date(2027, 5, 3)
    alone = _told_days(date(2027, 2, 24), date(2027, 5, 5), "18", district=True)
    assert areas_told - alone == {date(2027, 3, n) for n in range(1, 6)}


def test_the_watch_starts_runs_from_4_to_half_past_6_on_any_lower_48_clock() -> None:
    day = datetime(2027, 1, 13, tzinfo=UTC)
    open_at = [m for m in range(1440) if watch_window(day + timedelta(minutes=m))]
    # From 4 PM Eastern (21:00 UTC) to 6:30 PM Pacific (2:30 AM UTC), with no gap.
    assert open_at == [*range(2 * 60 + 30), *range(21 * 60, 1440)]


# -- the story as the post job reads it back -----------------------------------------------


def _story(**change: object) -> dict[str, object]:
    s = storm_world()
    return {**only(told(s.world, metro())).model_dump(mode="json"), **change}


def test_a_story_reads_back_from_its_own_json() -> None:
    s = storm_world()
    story = only(told(s.world, metro()))
    assert ChanceStory.model_validate_json(story.model_dump_json()) == story


@pytest.mark.parametrize(
    "change",
    [
        {"chance": 49, "low": 40},
        {"low": 61},
        {"high": 59},
        {"slot": "chance-2027-01-15-m5-18"},
        {"slot": "storm-2027-01-14-e-m5-18"},
        {"day": "2027-01-15"},
        {"fips": ["39"]},
        {"kind": "s"},
        {"kind": "d", "slot": "chance-2027-01-14-d0-18"},
        {"state": "Nowhere"},
        {"weather": "cold"},
        {"schools": 19},
        {"tags": []},
        {"named": [{"name": "<District>", "chance": 100, "schools": 3}]},
        {"extra": 1},
    ],
)
def test_a_story_that_does_not_hold_together_is_refused(change: dict[str, object]) -> None:
    ChanceStory.model_validate(_story())
    with pytest.raises(ValidationError):
        ChanceStory.model_validate(_story(**change))


def test_the_post_job_asks_again_whether_a_story_may_be_told() -> None:
    s = storm_world()
    story = only(told(s.world, metro()))
    assert held(story, NOW) is None
    assert held(story, NOW + timedelta(minutes=18)) is None
    assert "closings" in (held(story, NOW + timedelta(minutes=19)) or "")
    late = story.model_copy(update={"closings_at": NOW + timedelta(hours=1)})
    assert "chances" in (held(late, NOW + timedelta(minutes=58)) or "")
    for moment in (NOW - timedelta(minutes=75), NOW + timedelta(minutes=106)):
        assert "window" in (held(story, moment) or "")
    assert "window" in (held(story, NOW + timedelta(days=1)) or "")
    off = story.model_copy(update={"day": date(2027, 1, 19)})
    assert "day off" in (held(off, NOW + timedelta(days=5)) or "")


def test_a_state_is_told_once_a_day_and_never_after_a_closings_report() -> None:
    s = storm_world()
    story = only(told(s.world, metro()))
    assert day_rule(story, (), ()) is None
    assert day_rule(story, ("chance-2027-01-14-s39-39",), ("storm-2027-01-14-e-s39-39",)) is None
    assert "chance post" in (day_rule(story, ("chance-2027-01-14-m9-17.18",), ()) or "")
    assert "closings post" in (day_rule(story, (), ("storm-2027-01-14-e-d7-18",)) or "")
    # So does the second report of a place whose delays turned to closings that evening.
    assert "closings post" in (day_rule(story, (), ("storm-2027-01-14-e-d7-18-closed",)) or "")
    # Another school day's, a morning's, and a slot that is neither hold nothing.
    assert day_rule(story, ("chance-2027-01-13-s18-18", "queue-x"), ()) is None
    assert day_rule(story, (), ("storm-2027-01-14-m-s18-18", "storm-2027-01-13-e-s18-18")) is None


def test_a_slot_says_the_day_the_kind_and_the_states() -> None:
    assert parse_chance_slot("chance-2027-01-14-m5-18.39") == ("2027-01-14", "m", ("18", "39"))
    for other in ("storm-2027-01-14-e-m5-18", "chance-2027-01-14-w5-18", "chance-2027-01-14-m5"):
        assert parse_chance_slot(other) is None


def test_the_windows_fit_inside_each_other() -> None:
    assert chance.WATCH[0] == chance.WINDOW[0]
    assert chance.WATCH[1] < chance.WINDOW[1]


def test_a_city_in_the_name_makes_no_second_place() -> None:
    """A city point of another state is never "near" a district (:func:`~.storm.near_city`)."""
    s = storm_world()
    ohio = (Anchor(City(9, "Farville", TOWN.lat, TOWN.lon), "Ohio"),)
    story = only(told(s.world, metro({**dict.fromkeys(METRO, 5), 0: 61}), cities=ohio))
    assert story.city is None
    assert isinstance(s, Storm)
    # A city of its own state is named, but not when a bigger one over the line is nearer still.
    own = Anchor(City(12, "Hometown", TOWN.lat + 0.4, TOWN.lon), STATES[STATE])

    def city(*cities: Anchor) -> str | None:
        given = metro({**dict.fromkeys(METRO, 5), 0: 61})
        return only(told(s.world, given, cities=cities)).city

    assert city(own) == "Hometown"
    assert city(own, *ohio) is None
    small = Anchor(City(90, "Smallville", TOWN.lat, TOWN.lon), "Ohio")
    assert city(own, small) == "Hometown"
    far = Anchor(City(9, "Farville", TOWN.lat - 0.5, TOWN.lon), "Ohio")
    assert city(own, far) == "Hometown"
    # Another district of its state has the very same name: the city says which one it is.
    s.world.district(s.world.district_names[0], state="39")
    assert city(own, *ohio) is None
    s.world.district(s.world.district_names[0])
    assert city(own, *ohio) == "Hometown"

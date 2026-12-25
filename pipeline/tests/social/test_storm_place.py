"""Which places a closings run tells, and in which order (docs/social.md, "What makes a story"), on
SYNTHETIC worlds (tests/social/storm_world.py): a state before its small metros, a big city under
its own name, one big district as itself. No count here is a real day's."""

from datetime import UTC, date, datetime
from typing import Any

import pytest
from shapely.geometry import box

from snowlight.social import storm
from snowlight.social.report import check, write
from snowlight.social.storm import City, Story, framed
from social.storm_world import FAR, OHIO, SHAPES, STATE, TOWN, World, closings, ring

DAY, NEXT = date(2026, 12, 2), date(2026, 12, 3)
type Shapes = tuple[tuple[str, Any], ...]
NOW = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)
"""07:00 Eastern standard time: inside the morning window."""
STAMP = "2026-12-02T11:55:00Z"
OVER = City(6, "Overline", 40.0, -83.0)
"""A city of the next state, far from :data:`TOWN` (made up)."""


def put(  # noqa: PLR0913 - the schools' place, number and owners
    world: World,
    spot: tuple[float, float],
    count: int,
    *,
    state: str = STATE,
    each: int = 5,
    miles: float = 4.0,
    name: str = "<D{}> Schools",
) -> list[int]:
    """``count`` public schools ``miles`` around ``spot``, in districts of ``each``: by default too
    few schools for a report of their own."""
    made: list[int] = []
    for at in range(0, count, each):
        owner = world.district(name.format(len(world.district_ids)), state=state)
        places = ring(*spot, min(each, count - at), miles, turn=at)
        made += world.schools(places, owner, state=state)
    return made


def stories(
    world: World,
    *lit: dict[int, int],
    cities: tuple[City, ...] = (TOWN,),
    shapes: Shapes = SHAPES,
) -> list[Story]:
    """The run's stories, each with a report its own check passes."""
    rows = {school: status for part in lit for school, status in part.items()}
    told = framed(
        closings=closings(world, {DAY: rows}, STAMP),
        predictions=world.predictions((DAY, NEXT), STAMP),
        directory=world.directory(),
        areas=storm.areas(world.directory(), cities, shapes),
        now=NOW,
        cities=storm.anchors(cities, shapes),
    )
    for one in told:
        assert check(write(one.story), one.story) == []
    return [one.story for one in told]


def told(world: World, *lit: dict[int, int], cities: tuple[City, ...] = (TOWN,)) -> list[object]:
    """The run's stories as (kind, place, lead count)."""
    return [(one.kind, one.place, one.lead_count) for one in stories(world, *lit, cities=cities)]


def closed(schools: list[int]) -> dict[int, int]:
    return dict.fromkeys(schools, 0)


def delayed(schools: list[int]) -> dict[int, int]:
    return dict.fromkeys(schools, 1)


def remote(schools: list[int]) -> dict[int, int]:
    return dict.fromkeys(schools, 2)


# -- 1. the state's floor -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("count", "total", "kind"),
    [
        (150, 3000, "s"),  # 5%
        (150, 3001, None),
        (149, 2900, None),
        (600, 3000, "w"),  # 20%
        (599, 3000, "s"),
        (50, 333, "s"),  # a state of few schools: 50 at 15%
        (50, 334, None),
        (49, 240, None),  # 20%, but too few
        (61, 303, "w"),
        (60, 303, "s"),
    ],
)
def test_a_state_needs_150_schools_at_5_percent_or_50_at_15(
    count: int, total: int, kind: str | None
) -> None:
    world = World()
    schools = put(world, FAR, total)
    for status in range(3):
        found = stories(world, dict.fromkeys(schools[:count], status))
        assert [(one.kind, one.lead, one.lead_count) for one in found] == (
            [] if kind is None else [(kind, status, count)]
        )


# -- 2. one whole district ----------------------------------------------------------------


@pytest.mark.parametrize("status", [0, 1, 2])
def test_a_district_that_is_nine_tenths_of_a_metros_closings_is_told_itself(status: int) -> None:
    world = World()
    big = put(world, (TOWN.lat, TOWN.lon), 63, each=63, name="<Big> County Schools")
    rest = put(world, (TOWN.lat, TOWN.lon), 200)
    put(world, FAR, 100)
    lit = dict.fromkeys(big, status)
    [story] = stories(world, lit, dict.fromkeys(rest[:7], status))  # 63 of 70
    assert (story.kind, story.place, story.counts[status], story.total) == (
        "d",
        "Testville area, Indiana",
        63,
        63,
    )
    assert "\u2022 <Big> County: all 63 schools " in write(story)
    [area] = stories(world, lit, dict.fromkeys(rest[:8], status))  # 63 of 71
    assert (area.kind, area.place, area.lead_count, area.total) == (
        "m",
        "Testville area, Indiana",
        71,
        263,
    )


def test_a_big_district_that_is_not_whole_or_cannot_be_named_keeps_its_areas_report() -> None:
    whole = "<Big> County Schools"
    for name, short, kind in (
        (whole, 0, "d"),
        (whole, 1, "m"),  # one of its schools is open
        ("<Big>-<Little>-<Upper>-<Lower>-<Western> Community School Di", 0, "m"),  # cut
        ("<Big> County School District in the county of <Big> and the State", 0, "d"),  # its tail
        ("<Big> <A> <B> <C> County Schools", 0, "m"),  # six words
    ):
        world = World()
        big = put(world, (TOWN.lat, TOWN.lon), 60, each=60, name=name)
        put(world, (TOWN.lat, TOWN.lon), 200)
        put(world, FAR, 100)
        [story] = stories(world, closed(big[short:]))
        assert (story.kind, story.lead_count) == (kind, 60 - short), name


def test_a_district_that_is_a_states_closings_is_told_itself_once_and_in_the_order() -> None:
    """The district's every school counts, those outside the metro's circle too, and its report
    stands among the areas by that count."""
    world = World()
    where = (TOWN.lat, TOWN.lon)
    big = world.district("<Big> County Schools")
    whole = world.schools(ring(*where, 160, 5.0) + ring(*where, 20, 40.0), big)
    put(world, FAR, 620)
    ohio = put(world, (OVER.lat, OVER.lon), 175, state=OHIO)
    more = put(world, (OVER.lat, OVER.lon), 10, state=OHIO)
    put(world, (39.0, -82.0), 100, state=OHIO)
    near = ("d", "Testville area, Indiana", 180)
    over = ("m", "Overline area, Ohio", 175)
    # 180 of the state's 800 public schools: it, its metro and the district all qualify.
    assert told(world, closed(whole), closed(ohio), cities=(TOWN, OVER)) == [near, over]
    assert told(world, closed(whole), closed(ohio + more), cities=(TOWN, OVER)) == [
        ("m", "Overline area, Ohio", 185),
        near,
    ]


def test_two_metros_whose_closings_are_one_districts_tell_it_once() -> None:
    """A county between two cities closes alone: neither city's area is told for it."""
    world = World()
    north = City(8, "Northtown", TOWN.lat + 0.6, TOWN.lon)  # 41 miles
    county = world.district("<Long> County Schools")
    schools = world.schools(
        ring(TOWN.lat, TOWN.lon, 40, 5.0) + ring(north.lat, north.lon, 30, 5.0), county
    )
    for city in (TOWN, north):
        put(world, (city.lat, city.lon), 100)
    found = stories(world, closed(schools), cities=(TOWN, north))
    assert [(one.kind, one.lead_count) for one in found] == [("d", 70)]


# -- 3. the state or its metro ------------------------------------------------------------


def _state(near: int, away: int) -> tuple[World, list[int], list[int]]:
    """A state of 1,000 public schools, 400 of them around its one city."""
    world = World()
    return (
        world,
        put(world, (TOWN.lat, TOWN.lon), 400)[:near],
        put(world, FAR, 600)[:away],
    )


def test_a_state_goes_before_its_metro_unless_three_quarters_of_it_are_there() -> None:
    world, near, away = _state(150, 51)
    assert told(world, closed(near), closed(away)) == [("w", "Indiana", 201)]
    assert told(world, closed(near), closed(away[:50])) == [("m", "Testville area, Indiana", 150)]
    # The same way for delays and for a state that is not statewide.
    assert told(world, delayed(near[:110]), delayed(away)) == [("s", "Indiana", 161)]
    # The state does not qualify: its metro is told as before.
    assert told(world, closed(near[:80]), closed(away[:49])) == [
        ("m", "Testville area, Indiana", 80)
    ]


def test_a_metro_of_another_status_gives_no_way_and_takes_none() -> None:
    world, near, away = _state(100, 199)
    assert told(world, closed(near), delayed(away)) == [("m", "Testville area, Indiana", 100)]
    world, near, away = _state(100, 201)
    assert told(world, closed(near), delayed(away)) == [("w", "Indiana", 201)]


def test_all_of_a_big_city_closed_is_told_as_the_city() -> None:
    """A city of 32 districts, no one of them nearly all of it, closes alone: a third of its
    state's schools, and all of them in the city."""
    world = World()
    city = put(world, (TOWN.lat, TOWN.lon), 480, each=15)
    put(world, (TOWN.lat, TOWN.lon), 200, miles=12.0)
    put(world, FAR, 800)
    assert told(world, closed(city)) == [("m", "Testville area, Indiana", 480)]


def test_a_states_closings_are_never_the_area_of_a_city_across_the_line() -> None:
    """Most of the closings around a city are the next state's, whose own report says so: the
    city's own schools are open."""
    world = World()
    line = City(5, "Linetown", 40.0, -84.7)  # in Ohio, 5 miles from Indiana
    west = (40.0, -84.9)
    near = put(world, west, 300)
    put(world, FAR, 700)
    home = put(world, (line.lat, line.lon), 300, state=OHIO)
    put(world, (OVER.lat, OVER.lon), 700, state=OHIO)
    private = world.schools(ring(*west, 60, 3.0), None)
    lit = closed(near[:160]) | closed(private)
    assert told(world, lit, cities=(line,)) == [("s", "Indiana", 160)]
    # As many of the city's own: the area is the place.
    assert told(world, lit, closed(home[:101]), cities=(line,)) == [
        ("m", "Linetown area, Ohio", 321)
    ]


# -- 4. metros that overlap ---------------------------------------------------------------


def test_a_metro_half_of_whose_schools_a_bigger_one_counts_gives_way() -> None:
    """Two cities 30 miles apart, in two states, with the same private schools between them."""
    world = World()
    small = City(9, "Smallville", TOWN.lat, TOWN.lon + 0.575)
    between = world.schools(ring(TOWN.lat, TOWN.lon + 0.2875, 40, 2.0), None)
    big = put(world, (TOWN.lat, TOWN.lon), 200)
    own = put(world, (small.lat, small.lon + 0.1), 200, state=OHIO)
    put(world, FAR, 200)
    lit = closed(between) | closed(big[:60])
    first = ("m", "Testville area, Indiana", 100)
    assert told(world, lit, closed(own[:40]), cities=(TOWN, small)) == [first]
    assert told(world, lit, closed(own[:41]), cities=(TOWN, small)) == [
        first,
        ("m", "Smallville area, Ohio", 81),
    ]


# -- 5. the order -------------------------------------------------------------------------


def _states(*counts: tuple[str, int, int, int]) -> list[object]:
    """One run over states of so many schools: (state, status, lit, total)."""
    world = World()
    rows: dict[int, int] = {}
    for at, (state, status, lit, total) in enumerate(counts):
        schools = put(world, (36.0 + at, -100.0), total, state=state)
        rows |= dict.fromkeys(schools[:lit], status)
    return [(one.state, one.lead_word) for one in stories(world, rows)]


def test_the_most_schools_come_first_a_delay_or_a_remote_day_counted_as_half() -> None:
    assert _states(("17", 1, 318, 2000), ("26", 0, 160, 2000), ("55", 2, 322, 2000)) == [
        ("Wisconsin", "remote"),
        ("Michigan", "closed"),
        ("Illinois", "delayed"),
    ]
    # The same: the higher share, then closed before delayed before remote, then the lower code.
    assert _states(("17", 0, 160, 2000), ("26", 0, 160, 1999), ("55", 0, 161, 3000)) == [
        ("Wisconsin", "closed"),
        ("Michigan", "closed"),
        ("Illinois", "closed"),
    ]
    assert _states(("17", 2, 320, 2000), ("26", 1, 320, 2000), ("55", 0, 160, 1000)) == [
        ("Wisconsin", "closed"),
        ("Michigan", "delayed"),
        ("Illinois", "remote"),
    ]
    assert _states(("26", 0, 160, 2000), ("17", 0, 160, 2000)) == [
        ("Illinois", "closed"),
        ("Michigan", "closed"),
    ]


def test_only_the_lead_statuss_schools_are_weighed() -> None:
    """A state of 160 closed goes before one of 200 not normal, 150 closed and 50 delayed."""
    world = World()
    one = put(world, (36.0, -100.0), 2000, state="17")
    two = put(world, (37.0, -100.0), 2000, state="26")
    lit = closed(one[:150]) | delayed(one[150:200]) | closed(two[:160])
    assert told(world, lit) == [("s", "Michigan", 160), ("s", "Illinois", 150)]


def test_a_single_district_comes_after_every_area_whatever_its_size() -> None:
    world = World()
    alone = put(world, (36.0, -100.0), 90, state="40", each=90, name="<Alder> Schools")
    put(world, (36.0, -100.0), 2000, state="40")
    metro = put(world, (TOWN.lat, TOWN.lon), 200)
    assert told(world, closed(alone), closed(metro[:30])) == [
        ("m", "Testville area, Indiana", 30),
        ("d", "<Alder>, Oklahoma", 90),
    ]


# -- a state one metro nearly covers, and Washington ------------------------------------------

BAY = City(61, "Bayville", 41.8, -71.4)
"""The one big city of a small state (made up, like its schools)."""
SMALL: Shapes = (("Rhode Island", box(-71.9, 41.1, -71.1, 42.1)),)


@pytest.mark.parametrize(
    ("near", "lit", "place"),
    [
        (276, 300, "Rhode Island"),  # the city's area holds 92% of the state's schools
        (276, 60, "Rhode Island"),
        (225, 60, "Rhode Island"),  # 75%
        (224, 60, "Bayville area, Rhode Island"),  # under it: a storm in the city alone is its own
        (276, 49, None),  # under the state's floor, and under the metro's
    ],
)
def test_a_state_one_metro_nearly_covers_is_told_by_its_own_name(
    near: int, lit: int, place: str | None
) -> None:
    world = World()
    made = put(world, (BAY.lat, BAY.lon), near, state="44")
    made += put(world, (BAY.lat - 0.6, BAY.lon), 300 - near, state="44")
    across = put(world, (BAY.lat, BAY.lon), 224, state="25", miles=20.0)
    found = stories(world, closed(made[:lit]), cities=(BAY,), shapes=SMALL)
    assert [one.place for one in found] == ([] if place is None else [place])
    if place == "Rhode Island":
        assert write(found[0]).startswith("Rhode Island: school closings today\n")
        assert f"{lit} public schools closed ({100 * lit // 300}% of the state's)" in write(
            found[0]
        )
        # Closings over the line change nothing: the state's own post counts the state's own.
        both = stories(world, closed(made[:lit]), closed(across[:20]), cities=(BAY,), shapes=SMALL)
        assert [(one.place, one.lead_count) for one in both] == [("Rhode Island", lit)]


def test_a_state_one_metro_nearly_covers_leaves_its_metro_a_storm_under_the_states_floor() -> None:
    """40 of the state's schools and 40 over the line: neither state has a story, the area has."""
    world = World()
    made = put(world, (BAY.lat, BAY.lon), 300, state="44")
    across = put(world, (BAY.lat, BAY.lon), 224, state="25", miles=20.0)
    [found] = stories(world, closed(made[:40]), closed(across[:40]), cities=(BAY,), shapes=SMALL)
    assert (found.place, found.lead_count) == ("Bayville area, Rhode Island", 80)


CAPITAL = City(1, "Washington", 38.9, -77.02)
AROUND: Shapes = (("Maryland", box(-79.5, 39.0, -75.0, 39.7)),)


def _capital() -> tuple[World, list[int], list[int], list[int]]:
    """The District of Columbia's own district, its other public schools, and schools around."""
    world = World()
    own = world.district("District of Columbia Public Schools", state="11")
    world.district_ids[own] = storm.DC_SCHOOLS
    city = world.schools(ring(CAPITAL.lat, CAPITAL.lon, 115, 3.0), own, state="11")
    others = put(world, (CAPITAL.lat, CAPITAL.lon), 119, state="11", name="<Charter {}> PCS")
    around = put(world, (CAPITAL.lat, CAPITAL.lon), 900, state="24", miles=15.0)
    return world, city, others, around


@pytest.mark.parametrize("status", [0, 1, 2])
@pytest.mark.parametrize(("others", "near"), [(0, 0), (119, 0), (60, 0), (119, 26), (0, 12)])
def test_the_district_of_columbia_alone_is_told_as_its_own_district(
    status: int, others: int, near: int
) -> None:
    world, city, charters, around = _capital()
    private = world.schools(ring(CAPITAL.lat, CAPITAL.lon, 40, 4.0), None)
    lit = [*city, *charters[:others], *around[:near], *private]
    [found] = stories(world, dict.fromkeys(lit, status), cities=(CAPITAL,), shapes=AROUND)
    assert (found.kind, found.place, found.lead_count, found.total) == (
        "d",
        "Washington, D.C. area",
        115,
        115,
    )
    assert "\u2022 D.C. Public Schools: all 115 " in write(found)


@pytest.mark.parametrize("near", [30, 900])
def test_closings_around_washington_are_the_washington_dc_area(near: int) -> None:
    world, city, charters, around = _capital()
    lit = closed([*city, *charters, *around[:near]])
    [found] = stories(world, lit, cities=(CAPITAL,), shapes=AROUND)
    assert (found.kind, found.place, found.lead_count) == (
        "m",
        "Washington, D.C. area",
        234 + near,
    )


def test_washingtons_other_schools_closed_without_its_district_name_the_city() -> None:
    world, city, charters, _ = _capital()
    [found] = stories(world, closed([*city[:60], *charters]), cities=(CAPITAL,), shapes=AROUND)
    assert (found.kind, found.place, found.lead_count) == ("m", "Washington, D.C. area", 179)
    assert "D.C. Public Schools" not in write(found)


def test_washington_is_told_as_the_city_when_the_area_is_under_its_floor() -> None:
    """All but one of the city's own district, and the area too big for that to be a tenth."""
    world, city, _, _ = _capital()
    put(world, (CAPITAL.lat, CAPITAL.lon), 353, state="24", miles=15.0)
    [found] = stories(world, closed(city[:114]), cities=(CAPITAL,), shapes=AROUND)
    assert (found.kind, found.place, found.lead_count) == ("w", "Washington, D.C.", 114)
    assert "114 public schools closed (48% of the city's)" in write(found)


@pytest.mark.parametrize("status", [1, 2])
def test_washingtons_closings_are_told_when_its_own_district_is_only_delayed(status: int) -> None:
    world, city, charters, around = _capital()
    lit = closed([*charters, *around[:9]]) | dict.fromkeys(city, status)
    [found] = stories(world, lit, cities=(CAPITAL,), shapes=AROUND)
    assert (found.kind, found.place, found.lead, found.lead_count) == (
        "m",
        "Washington, D.C. area",
        0,
        128,
    )


def test_a_district_across_the_line_is_no_story_beside_the_metro_that_counts_it() -> None:
    """The metro's own states leave out one with under a tenth of its schools, so only the schools
    themselves say that the metro's report has already told these."""
    world = World()
    near = put(world, (TOWN.lat, TOWN.lon), 200)
    put(world, FAR, 1500)
    across = put(world, (TOWN.lat, TOWN.lon), 12, state="39", each=12, name="<Alder> Schools")
    away = put(world, (39.9, -82.0), 13, state="39", each=13, name="<Birch> Schools")
    assert told(world, closed([*near[:100], *across])) == [("m", "Testville area, Indiana", 112)]
    assert told(world, closed([*near[:100], *across, *away])) == [
        ("m", "Testville area, Indiana", 112),
        ("d", "<Birch>, Ohio", 13),
    ]
    assert told(world, closed(across)) == [("d", "<Alder>, Ohio", 12)]


# -- two mornings of many small closings -----------------------------------------------------


def test_a_morning_of_remote_learning_leads_with_the_state_not_a_small_metros_delays() -> None:
    """A state with an eighth of its schools remote and as many closed or delayed, one metro of it
    with 30 delays, a state of few schools with a sixth of them delayed, and one district of 12
    closed in a third."""
    world = World()
    near = put(world, (TOWN.lat, TOWN.lon), 200)
    away = put(world, FAR, 1300)
    few = put(world, (36.0, -100.0), 600, state="40")
    alone = put(world, (37.5, -97.0), 12, state="20", each=12, name="<Alder> Schools")
    lit = delayed(near[:30]) | remote(away[:185]) | closed(away[185:285]) | delayed(away[285:335])
    assert told(world, lit, delayed(few[:100]), closed(alone)) == [
        ("s", "Indiana", 185),
        ("s", "Oklahoma", 100),
        ("d", "<Alder>, Kansas", 12),
    ]


def test_a_state_with_many_small_districts_closed_goes_before_one_district_of_12() -> None:
    world = World()
    many = put(world, FAR, 2500)
    alone = put(world, (37.5, -97.0), 12, state="20", each=12, name="<Alder> Schools")
    others = put(world, (37.5, -97.0), 1200, state="20")
    assert told(world, closed(many[:170]), closed(alone + others[:15])) == [
        ("s", "Indiana", 170),
        ("d", "<Alder>, Kansas", 12),
    ]

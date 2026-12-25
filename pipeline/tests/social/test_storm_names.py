"""Which districts a closings post and a chance post may name, and how (docs/social.md, "District
names"). The worlds are SYNTHETIC (tests/social/storm_world.py): made-up names and closings. The
tables of real names hold the names alone, as the directory writes them, and no event."""

from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest

from snowlight.social import storm
from snowlight.social.cards import storm_alt
from snowlight.social.chance import ChanceStory, find_chance
from snowlight.social.outlook import check as check_chance
from snowlight.social.outlook import write as write_chance
from snowlight.social.picture import STATES
from snowlight.social.report import check, write
from snowlight.social.storm import (
    KNOWN_AS,
    Anchor,
    City,
    Story,
    find,
    nameable,
    raw_name,
    short_names,
)
from social.storm_world import FAR, STATE_NAME, TOWN, World, closings, ring

DAY = date(2026, 12, 2)
MORNING = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)
"""7:00 AM Eastern."""
CHANCE_DAY = date(2027, 1, 14)
EVENING = datetime(2027, 1, 13, 22, 14, tzinfo=UTC)
"""5:14 PM Eastern, the evening before :data:`CHANCE_DAY`."""
NEAR = (Anchor(TOWN, STATE_NAME),)


def stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def closed(world: World, rows: dict[int, int], cities: tuple[City, ...] = (TOWN,)) -> Story | None:
    """The best closings story of a morning with the statuses ``rows``."""
    at = stamp(MORNING - timedelta(minutes=5))
    return find(
        closings=closings(world, {DAY: rows}, at),
        predictions=world.predictions((DAY, DAY + timedelta(days=1)), at),
        directory=world.directory(),
        areas=world.areas(cities),
        now=MORNING,
        cities=NEAR,
    )


def chance(
    world: World,
    percents: dict[int, int],
    rows: dict[int, int] | None = None,
    cities: tuple[City, ...] = (TOWN,),
) -> ChanceStory | None:
    """The best chance story of an evening where each district has its chance of ``percents``."""
    calm: dict[str, Any] = {"state": "no_threat"}
    base = {"kind": "class", "points": 10, "alert": "winter_storm_warning"}
    entries: dict[int, list[dict[str, Any]]] = {
        index: [
            calm,
            {
                "state": "forecast",
                "p_no_school": percent / 100,
                "p_delay": 0.05,
                "reasons": [0],
                "why": {"base": base, "reasons": [], "snow": 6.0},
            },
        ]
        for index, percent in percents.items()
    }
    at = stamp(EVENING - timedelta(minutes=5))
    told = find_chance(
        predictions=world.predictions((CHANCE_DAY - timedelta(days=1), CHANCE_DAY), at, entries),
        closings=closings(world, {CHANCE_DAY: rows or {}}, at),
        directory=world.directory(),
        areas=world.areas(cities),
        now=EVENING,
        cities=NEAR,
    )
    return told[0].story if told else None


def beside(inside: int, outside: int, name: str = "<Wide> Schools") -> tuple[World, list[int]]:
    """A metro of 120 schools and a district ``name`` (0) with ``inside`` schools in its circle
    and ``outside`` past it; ``<Next>`` (1) has 30 schools, all inside; the rest of the state
    (3) is far from it."""
    world = World()
    index = world.district(name)
    wide = world.schools(ring(TOWN.lat, TOWN.lon, inside, 4.0), index)
    wide += world.schools(ring(TOWN.lat, TOWN.lon, outside, 26.0), index)
    world.schools(ring(TOWN.lat, TOWN.lon, 30, 6.0), world.district("<Next> Schools"))
    world.schools(ring(TOWN.lat, TOWN.lon, 90, 8.0), world.district("<Filler> Schools"))
    world.schools(ring(FAR[0], FAR[1], 400, 15.0), world.district("<Far> Schools"))
    return world, wide


# -- a district partly past the circle -----------------------------------------------------


@pytest.mark.parametrize(
    ("inside", "outside", "named"), [(40, 0, True), (39, 1, True), (36, 4, True), (35, 5, False)]
)
def test_a_district_with_nine_in_ten_of_its_schools_inside_is_named(
    inside: int, outside: int, named: bool
) -> None:
    world, wide = beside(inside, outside)
    rows = dict.fromkeys([*wide, *range(40, 70)], 0)
    story = closed(world, rows)
    assert story is not None
    assert (story.kind, story.lit) == ("m", inside + 30)  # only the schools inside are counted
    assert [one.short for one in story.named] == (["<Wide>", "<Next>"] if named else ["<Next>"])
    assert check(write(story), story) == []
    told = chance(world, {0: 61, 1: 70, 2: 60, 3: 5})
    assert told is not None
    assert told.kind == "m"
    names = [one.name for one in told.named]
    assert names == (["<Filler>", "<Wide>", "<Next>"] if named else ["<Filler>", "<Next>"])
    assert check_chance(write_chance(told), told) == []


def test_a_school_past_the_circle_must_have_the_same_status() -> None:
    """The one school outside is open, or late: the district is not all closed, so it is not
    named, and no report says "all" of it."""
    world, wide = beside(39, 1)
    rest = dict.fromkeys(range(40, 70), 0)
    for other in ({}, {wide[-1]: 1}):
        story = closed(world, dict.fromkeys(wide[:-1], 0) | other | rest)
        assert story is not None
        assert [one.short for one in story.named] == ["<Next>"]
        # The district's closings alone make no report of the district either.
        alone = closed(world, dict.fromkeys(wide[:-1], 0) | other)
        assert alone is not None
        assert (alone.kind, alone.lead_count, alone.named) == ("m", 39, ())
        assert " all " not in write(alone).lower()
    # A school past the circle that has announced: the chance post leaves its district out too.
    told = chance(world, {0: 61, 1: 70, 2: 60, 3: 5}, {wide[-1]: 1})
    assert told is not None
    assert [one.name for one in told.named] == ["<Filler>", "<Next>"]


# -- New York City -------------------------------------------------------------------------


def _new_york() -> tuple[World, list[list[int]]]:
    """32 numbered districts of 4 schools, the city's special schools and a town of 100."""
    world = World()
    parts = [
        world.schools(
            ring(40.7, -74.0, 4, 2.0 + n / 4, turn=n),
            world.district(f"NEW YORK CITY GEOGRAPHIC DISTRICT #{n + 1:2d}", state="36"),
            state="36",
        )
        for n in range(32)
    ]
    special = world.district("NYC SPECIAL SCHOOLS - DISTRICT 75", state="36")
    parts.append(world.schools(ring(40.7, -74.0, 40, 1.0), special, state="36"))
    town = world.district("<TOWN> CITY SCHOOL DISTRICT", state="36")
    parts.append(world.schools(ring(40.7, -74.0, 100, 12.0), town, state="36"))
    return world, parts


def test_new_york_city_is_one_name_when_every_district_of_it_is_closed() -> None:
    world, parts = _new_york()
    every = dict.fromkeys([school for part in parts for school in part], 0)
    story = closed(world, every, ())
    assert story is not None
    assert story.kind == "w"
    assert [(one.name, one.label, one.schools) for one in story.named] == [
        ("New York City", "New York City", 128),
        ("<Town> City School District", "<Town> City", 100),
    ]
    assert "\u2022 Includes New York City and <Town> City\n" in write(story)
    assert check(write(story), story) == []
    # One school of one district is open, or late: the city is not named, nor any part of it.
    for one in ({}, {parts[7][0]: 1}):
        rows = {school: status for school, status in every.items() if school != parts[7][0]} | one
        story = closed(world, rows, ())
        assert story is not None
        assert [named.label for named in story.named] == ["<Town> City"]
    named = {world.district_names[index] for index in nameable(world.directory())}
    assert named == {"<TOWN> CITY SCHOOL DISTRICT"}


# -- agencies, prisons and state schools ---------------------------------------------------


AGENCIES = (
    ("NYC SPECIAL SCHOOLS - DISTRICT 75", "36"),
    ("Kentucky Tech System", "21"),
    ("Pima County JTED (89380)", "04"),
    ("Mountain Institute CTED #2 (90090)", "04"),
    ("MO SCHLS FOR THE SEV DISABLED", "29"),
    ("Wisconsin Department of Corrections", "55"),
    ("Intermediate School District 287", "27"),
    ("Goodhue County Education District", "27"),
    ("Capitol Region Education Council", "09"),
    ("Judicial Centers", "09"),
    ("Institutional Schools", "25"),
    ("Special School District", "22"),
    ("Kent ISD", "26"),
    ("Kalamazoo RESA", "26"),
    ("Multnomah ESD", "41"),
    ("BOCES 5", "56"),
)
TOWNS = (
    ("BROWNSVILLE ISD", "48"),
    ("Oak Park ESD 97", "17"),
    ("PULASKI COUNTY SPECIAL SCHOOL DISTRICT", "05"),
    ("Huntingdon Special School District", "47"),
    ("COLLEGE STATION ISD", "48"),
    ("Derry Cooperative School District", "33"),
    ("GREENE COUNTY TECH SCHOOL DISTRICT", "05"),
    ("LOWVILLE ACADEMY & CENTRAL SCHOOL DISTRICT", "36"),
    ("Center Grove Community School Corp", "18"),
    ("Lake Region Union Elementary Middle School District", "50"),
)


def test_no_agency_prison_system_or_state_school_is_nameable() -> None:
    world = World()
    for name, state in AGENCIES + TOWNS:
        world.schools(ring(FAR[0], FAR[1], 3, 2.0), world.district(name, state=state), state=state)
    # The Bureau of Indian Education's schools are of no state.
    world.schools(ring(FAR[0], FAR[1], 3, 2.0), world.district("<Day> Schools", state="59"))
    named = [world.district_names[index] for index in sorted(nameable(world.directory()))]
    assert named == [name for name, _ in TOWNS]


def test_an_agency_is_in_no_list_and_has_no_report_of_its_own() -> None:
    for name, told in (("<State> Department of Corrections", False), ("<State> Schools", True)):
        world, wide = beside(40, 0, name)
        story = closed(world, dict.fromkeys([*wide, *range(40, 70)], 0))
        assert story is not None
        assert (len(story.named) == 2) is told
        # Closed alone it is all of the area's closings: told as a district's only when it is one.
        story = closed(world, dict.fromkeys(wide, 0))
        assert story is not None
        assert (story.kind == "d") is told, name


# -- the spelling --------------------------------------------------------------------------


REAL = (
    # a legal tail the directory cut: what stands before it
    ("Cherry Creek School District No. 5 in the county of Arapah", "08", "Cherry Creek"),
    ("Colorado Springs School District No. 11 in the county of E", "08", "Colorado Springs"),
    ("Aurora Joint District No. 28 of the counties of Adams and A", "08", "Aurora"),
    ("Lewis-Palmer Consolidated School District No. 38 in the co", "08", "Lewis-Palmer"),
    ("Brandon School District in the Counties of Oakland and Lapee", "26", "Brandon"),
    ("GreeleySchool District No. 6 in the county of Weld and Sta", "08", "Greeley"),
    ("Academy School District No. 20 in the county of El Paso an", "08",
     "Academy School District No. 20"),
    # ... which must be a place
    ("School District No. 1 in the county of Denver and State of C", "08", None),
    ("School District N. 14 in the county of Adams & State of Colo", "08", None),
    ("School District No. R-4 in the county of Kit Carson and Stat", "08", None),
    # cut in its own words
    ("Odebolt Arthur Battle Creek Ida Grove Comm School District", "19", None),
    ("Northern Mountain Valley Unified Union School District #85", "50", None),
    # a number nobody says, or its "#"
    ("Sioux Falls School District 49-5", "46", "Sioux Falls"),
    ("Rapid City Area School District 51-4", "46", "Rapid City Area"),
    ("Wall School District 51-5", "46", "Wall School District"),
    ("Corsica-Stickney 21-3", "46", "Corsica-Stickney"),
    ("Irene - Wakonda School District 13-3", "46", "Irene-Wakonda"),
    ("Chicago Ridge SD 127-5", "17", "Chicago Ridge"),
    ("Chandler Unified District #80 (4242)", "04", "Chandler"),
    ("Natrona County School District #1", "56", "Natrona County"),
    # letters that stay, or are spelled out
    ("Il Valley Central USD 321", "17", "Illinois Valley Central"),
)  # fmt: skip


@pytest.mark.parametrize(("raw", "fips", "short"), REAL)
def test_a_real_name_is_written_as_people_there_say_it(
    raw: str, fips: str, short: str | None
) -> None:
    assert storm.name_ok(raw) is (short is not None)
    if short is not None:
        assert storm.short_name(storm.district_name(raw, fips), fips) == short


def test_the_letters_of_a_place_stay_capitals_or_are_spelled_out() -> None:
    assert storm.district_name("NYC SPECIAL SCHOOLS - DISTRICT 75", "36") == (
        "NYC Special Schools - District 75"
    )
    assert storm.district_name("IL VALLEY CENTRAL USD 321", "17") == (
        "Illinois Valley Central USD 321"
    )
    assert storm.district_name("MO SCHLS FOR THE SEV DISABLED", "29") == (
        "Missouri Schools for the Sev Disabled"
    )
    # Only at the start, and only the whole word.
    assert storm.district_name("MOBERLY", "29") == "Moberly schools"
    assert storm.district_name("ILION CENTRAL SCHOOL DISTRICT", "36") == (
        "Ilion Central School District"
    )


def test_two_districts_of_one_county_keep_their_numbers() -> None:
    world = World()
    names = ("Laramie County School District #1", "Laramie County School District #2",
             "Campbell County School District #1")  # fmt: skip
    index = [world.district(name, state="56") for name in names]
    shown = short_names(world.directory(), index)
    assert [shown[at] for at in index] == [
        "Laramie County School District 1",
        "Laramie County School District 2",
        "Campbell County",
    ]


def test_a_district_no_reader_knows_by_its_legal_name_is_called_what_everybody_calls_it() -> None:
    world = World()
    raw = {
        "0803360": "School District No. 1 in the county of Denver and State of C",
        "0806480": "School District No. 3 in the county of El Paso and State of",
        "1100030": "District of Columbia Public Schools",
        "1602100": "JOINT SCHOOL DISTRICT NO. 2",
        "5000395": "Essex Westford Educational Community Unified Union SD #51",
    }
    assert set(raw) == set(KNOWN_AS)
    for known, name in raw.items():
        index = world.district(name, state=known[:2])
        world.district_ids[index] = known
        world.schools(ring(FAR[0], FAR[1], 12, 3.0), index, state=known[:2])
    # A second entry of the same name (the directory has a "DENVER 1" of one school) and a city
    # of it elsewhere do not change it.
    world.district("DENVER 1", state="08")
    directory = world.directory()
    assert nameable(directory) == {0, 1, 2, 3, 4}
    cities = (Anchor(City(1, "Denver", 39.7, -105.0), "Colorado"),)
    assert short_names(directory, range(5), cities) == {
        0: "Denver",
        1: "Widefield",
        2: "D.C. Public Schools",
        3: "West Ada",
        4: "Essex Westford",
    }
    assert [raw_name(directory, index) for index in (0, 5)] == ["Denver", "DENVER 1"]


# -- the card's alt text -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("name", "start"),
    [
        ("Testville School District 49-5", "Testville area, Indiana: 12 schools"),
        ("West Testville Schools", "West Testville, Testville area, Indiana: 12 schools"),
        ("<Other> Schools", "<Other>, Testville area, Indiana: 12 schools"),
    ],
)
def test_the_alt_text_says_a_place_once(name: str, start: str) -> None:
    world = World()
    schools = world.schools(ring(TOWN.lat, TOWN.lon, 12, 4.0), world.district(name))
    world.schools(ring(FAR[0], FAR[1], 300, 9.0), world.district("<Far> Schools"))
    assert STATE_NAME in STATES.values()
    story = closed(world, dict.fromkeys(schools, 0))
    assert story is not None
    assert (story.kind, story.city) == ("d", "Testville")
    assert storm_alt(story).startswith(f"Snowlight map of {start} closed today, ")

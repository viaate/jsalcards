"""The storm finder (snowlight.social.storm) on a SYNTHETIC storm world (tests/social/
storm_world.py) and, for place words, on the real map files (web/public/geo)."""

from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np
import pytest
from shapely.geometry import box

from snowlight.social import storm
from snowlight.social.picture import PictureError, lit_schools, school_zones
from snowlight.social.report import check, write
from snowlight.social.storm import (
    City,
    Story,
    cities_of,
    find,
    framed,
    state_shapes,
    watch_window,
    window_at,
)
from social.storm_world import (
    FAR,
    STATE,
    TOWN,
    ZONE,
    Storm,
    World,
    closings,
    forecast,
    ring,
    storm_world,
)

ROOT = Path(__file__).resolve().parents[3]
DAY = date(2026, 12, 2)
NEXT = date(2026, 12, 3)
NOW = datetime(2026, 12, 2, 12, 0, tzinfo=UTC)
"""07:00 Eastern standard time: inside the morning window."""
STAMP = "2026-12-02T11:55:00Z"


def told(  # noqa: PLR0913 - the files and the time of one find
    w: Storm | World,
    rows: dict[int, int],
    *,
    now: datetime = NOW,
    day: date = DAY,
    generated_at: str = STAMP,
    entries: dict[int, list[dict[str, object]]] | None = None,
    reasons: dict[int, int] | None = None,
    predictions_at: str | None = None,
) -> Story | None:
    world = w.world if isinstance(w, Storm) else w
    return find(
        closings=closings(world, {day: rows}, generated_at, reasons=reasons),
        predictions=world.predictions(
            (day, day + timedelta(days=1)), predictions_at or generated_at, entries
        ),
        directory=world.directory(),
        areas=world.areas(),
        now=now,
    )


def test_the_world_has_one_metro_and_one_state() -> None:
    s = storm_world()
    found = s.world.areas()
    assert [(a.kind, a.where, a.tags, a.fips, len(a.members)) for a in found] == [
        ("m", "the Testville area", ("#INwx",), ("18",), 220),
        ("s", "Indiana", ("#INwx",), ("18",), 400),
    ]


def test_a_metro_needs_100_schools_and_no_bigger_city_within_25_miles() -> None:
    world = World()
    index = world.district("<District> Schools")
    world.schools(ring(TOWN.lat, TOWN.lon, 99, 5.0), index)
    assert [a.kind for a in world.areas()] == ["s"]
    world.schools(ring(TOWN.lat, TOWN.lon, 1, 2.0), index)
    assert [a.kind for a in world.areas()] == ["m", "s"]
    bigger = storm.City(1, "Bigtown", TOWN.lat + 0.2, TOWN.lon)  # 14 miles north
    found = world.areas((bigger, TOWN))
    assert [(a.kind, a.where) for a in found] == [("m", "the Bigtown area"), ("s", "Indiana")]


def test_real_places_take_the_state_whose_outline_holds_the_city() -> None:
    cities, shapes = cities_of(ROOT), state_shapes(ROOT)
    assert len(cities) > 200
    assert len(shapes) == 48
    for name, state, where, tags in (
        ("Kenosha", "55", "the Kenosha area", ("#WIwx",)),
        ("Wilmington", "10", "the Wilmington, Delaware area", ("#DEwx",)),
        ("Washington", "11", "the D.C. area", ("#DCwx",)),
    ):
        city = next(c for c in cities if c.name == name and (name != "Wilmington" or c.lon > -77))
        world = World()
        index = world.district("<District> Schools", state=state)
        world.schools(ring(city.lat, city.lon, 120, 3.0), index, state=state)
        metro = next(a for a in storm.areas(world.directory(), cities, shapes) if a.kind == "m")
        assert (metro.where, metro.tags) == (where, tags)


def test_only_the_washington_inside_dc_is_the_dc_area() -> None:
    """SF3: a Washington point outside the District of Columbia is a city like any other
    ("the Washington area" in its own state), never "the D.C. area"."""
    cities, shapes = cities_of(ROOT), state_shapes(ROOT)
    pittsburgh = next(c for c in cities if c.name == "Pittsburgh")
    elsewhere = storm.City(1, "Washington", pittsburgh.lat - 0.25, pittsburgh.lon - 0.0)
    world = World()
    index = world.district("<District> Schools", state="42")
    world.schools(ring(elsewhere.lat, elsewhere.lon, 120, 3.0), index, state="42")
    found = storm.areas(world.directory(), (elsewhere,), shapes)
    metro = next(a for a in found if a.kind == "m")
    assert metro.where == "the Washington area"
    assert metro.tags == ("#PAwx",)


def test_a_quiet_day_gives_no_story() -> None:
    s = storm_world()
    assert told(s, {}) is None
    assert told(s, dict.fromkeys(s.metro[1:25], 0)) is None


def test_metro_thresholds_at_and_just_under() -> None:
    s = storm_world()
    # 25 counted and 10% of 220 (22): a metro story; 24 counted: none (not 25).
    story = told(s, dict.fromkeys(s.metro[21:46], 1))
    assert story is not None
    assert (story.kind, story.where, story.lit, story.total) == ("m", "the Testville area", 25, 220)
    assert told(s, dict.fromkeys(s.metro[21:45], 1)) is None


def test_metro_share_floor_counts_private_schools_in_the_denominator() -> None:
    world = World()
    index = world.district("<District> Schools")
    world.schools(ring(TOWN.lat, TOWN.lon, 300, 5.0), index)
    # 29 of 300 is under 10%: none; 30 is 10%: a story.
    assert told(world, dict.fromkeys(range(29), 0)) is None
    story = told(world, dict.fromkeys(range(30), 0))
    assert story is not None
    assert (story.kind, story.share) == ("m", 10)


def test_state_thresholds_and_statewide() -> None:
    world = World()
    for n in range(20):
        index = world.district(f"<District S{n}> Schools")
        world.schools(ring(FAR[0], FAR[1], 100, 2.0 + n, turn=n), index)
    # 2,000 public schools: 149 is under the floor, 150 is 7% (a state story), 400 is 20%.
    assert told(world, dict.fromkeys(range(1, 299, 2), 1)) is None
    state = told(world, dict.fromkeys(range(0, 300, 2), 1))
    assert state is not None
    assert (state.kind, state.where, state.lit, state.total) == ("s", "Indiana", 150, 2000)
    wide = told(world, dict.fromkeys(range(399), 0))
    assert wide is not None
    assert wide.kind == "s"
    wide = told(world, dict.fromkeys(range(400), 0))
    assert wide is not None
    assert (wide.kind, wide.slot) == ("w", "storm-2026-12-02-m-w18-18")


def test_a_metros_closings_a_whole_states_and_one_districts_are_each_told_as_that() -> None:
    s = storm_world()
    metro_and_district = dict.fromkeys(s.metro[:60], 0) | dict.fromkeys(s.rest[:20], 1)
    story = told(s, metro_and_district)
    assert story is not None
    assert story.kind == "m"
    wide = told(s, dict.fromkeys(s.metro[:60], 0) | dict.fromkeys(s.rest[:100], 0))
    assert wide is not None
    assert wide.kind == "w"
    district = told(s, dict.fromkeys(s.rest[:20], 0))
    assert district is not None
    assert (district.kind, district.where, district.lit, district.total) == (
        "d",
        "<District R0> Schools",
        20,
        20,
    )
    assert district.tags == ("#INwx",)
    assert district.slot == f"storm-2026-12-02-m-d10-{STATE}"


def test_a_run_tells_up_to_three_stories_of_different_states_the_best_first() -> None:
    """The areas by their schools in the lead status, a delay counted as half, then districts, as
    for one story; a state another story holds gives none (its metro's districts, its second
    metro), and each story counts its own schools."""
    s = storm_world()
    world = s.world
    rows = dict.fromkeys(s.metro[:60], 0) | dict.fromkeys(
        s.rest[:20], 0
    )  # Indiana: 75% in its metro
    places: dict[str, list[int]] = {}
    for fips, count, spot in (("26", 250, (43.0, -84.5)), ("17", 1000, (40.0, -89.0)),
                              ("39", 20, (40.0, -83.0)), ("55", 12, (44.0, -90.0))):  # fmt: skip
        index = world.district(f"<District {fips}> Schools", state=fips)
        places[fips] = world.schools(ring(*spot, count, 5.0), index, state=fips)

    def stories(*lit: dict[int, int]) -> list[tuple[str, str, int]]:
        shown = {school: status for part in lit for school, status in part.items()}
        told = framed(
            closings=closings(world, {DAY: shown}, STAMP),
            predictions=world.predictions((DAY, NEXT), STAMP),
            directory=world.directory(),
            areas=world.areas(),
            now=NOW,
        )
        for one in told:
            assert len(one.schools) == one.story.lit
            assert set(one.schools.tolist()) <= set(shown)
        best = find(
            closings=closings(world, {DAY: shown}, STAMP),
            predictions=world.predictions((DAY, NEXT), STAMP),
            directory=world.directory(),
            areas=world.areas(),
            now=NOW,
        )
        assert best == (told[0].story if told else None)
        return [(one.story.kind, one.story.state, one.story.lit) for one in told]

    michigan = dict.fromkeys(places["26"][:200], 0)  # 80% of the state: statewide
    illinois = dict.fromkeys(places["17"][:160], 1)  # 16%: a state story
    ohio = dict.fromkeys(places["39"], 0)  # a whole district
    wisconsin = dict.fromkeys(places["55"], 0)  # a smaller one
    assert stories(rows, michigan, illinois, ohio, wisconsin) == [
        ("w", "Michigan", 200),
        ("s", "Illinois", 160),
        ("m", "Indiana", 60),
    ]
    assert stories(rows, ohio, wisconsin) == [
        ("m", "Indiana", 60),
        ("d", "Ohio", 20),
        ("d", "Wisconsin", 12),
    ]
    assert stories(rows, wisconsin) == [("m", "Indiana", 60), ("d", "Wisconsin", 12)]
    assert stories(rows) == [("m", "Indiana", 60)]
    assert stories(wisconsin, ohio) == [("d", "Ohio", 20), ("d", "Wisconsin", 12)]
    assert stories({}) == []


def test_metro_ties_go_to_the_higher_share_then_the_lower_rank() -> None:
    world = World()
    a, b = storm.City(7, "Alphaton", 39.5, -86.0), storm.City(3, "Betaburg", 40.6, -86.9)
    one, two = world.district("<A> Schools"), world.district("<B> Schools")
    first = world.schools(ring(a.lat, a.lon, 200, 5.0), one)
    second = world.schools(ring(b.lat, b.lon, 100, 5.0), two)
    world.schools(ring(FAR[0], FAR[1], 200, 5.0), one)  # the state is no story: 60 of 500
    rows = dict.fromkeys(first[:30], 1) | dict.fromkeys(second[:30], 1)
    story = find(
        closings=closings(world, {DAY: rows}, STAMP),
        predictions=world.predictions((DAY, NEXT), STAMP),
        directory=world.directory(),
        areas=world.areas((a, b)),
        now=NOW,
    )
    assert story is not None
    assert story.where == "the Betaburg area"  # 30 of 100 over 30 of 200
    world2 = World()
    one, two = world2.district("<A> Schools"), world2.district("<B> Schools")
    first = world2.schools(ring(a.lat, a.lon, 100, 5.0), one)
    second = world2.schools(ring(b.lat, b.lon, 100, 5.0), two)
    world2.schools(ring(FAR[0], FAR[1], 300, 5.0), one)
    rows = dict.fromkeys(first[:30], 1) | dict.fromkeys(second[:30], 1)
    story = find(
        closings=closings(world2, {DAY: rows}, STAMP),
        predictions=world2.predictions((DAY, NEXT), STAMP),
        directory=world2.directory(),
        areas=world2.areas((a, b)),
        now=NOW,
    )
    assert story is not None
    assert story.where == "the Betaburg area"  # the same share: rank 3 over rank 7


def test_the_lead_status_ties_go_closed_delayed_remote_and_most_is_over_half() -> None:
    s = storm_world()
    story = told(s, dict.fromkeys(s.metro[:30], 1) | dict.fromkeys(s.metro[30:60], 0))
    assert story is not None
    assert (story.lead_word, story.closed, story.delayed) == ("closed", 30, 30)
    half = told(s, dict.fromkeys(s.metro[:110], 2))
    assert half is not None
    assert (half.lit, half.total, half.most) == (110, 220, False)
    over = told(s, dict.fromkeys(s.metro[:111], 2))
    assert over is not None
    assert over.most


def test_manual_rows_count_and_early_dismissals_do_not() -> None:
    s = storm_world()
    file = closings(s.world, {DAY: dict.fromkeys(s.metro[:25], 0)}, STAMP, manual=set(s.metro[:25]))
    story = find(
        closings=file,
        predictions=s.world.predictions((DAY, NEXT), STAMP),
        directory=s.world.directory(),
        areas=s.world.areas(),
        now=NOW,
    )
    assert story is not None
    assert story.lit == 25
    assert told(s, dict.fromkeys(s.metro[1:25], 0) | {s.metro[30]: 3}) is None


def test_the_closings_file_must_be_current_and_of_the_directory() -> None:
    s = storm_world()
    rows = dict.fromkeys(s.metro[:30], 0)
    assert told(s, rows, now=datetime(2026, 12, 2, 12, 15, tzinfo=UTC)) is not None  # 20 min
    assert told(s, rows, now=datetime(2026, 12, 2, 12, 16, tzinfo=UTC)) is None  # 21 min
    assert told(s, rows, now=datetime(2026, 12, 2, 11, 52, tzinfo=UTC)) is None  # 3 ahead
    other = closings(s.world, {DAY: rows}, STAMP) | {"directory": {"generated_on": "x"}}
    assert (
        find(
            closings=other,
            predictions=s.world.predictions((DAY, NEXT), STAMP),
            directory=s.world.directory(),
            areas=s.world.areas(),
            now=NOW,
        )
        is None
    )


def test_no_zones_no_story() -> None:
    s = storm_world()
    story = find(
        closings=closings(s.world, {DAY: dict.fromkeys(s.metro[:30], 0)}, STAMP),
        predictions=None,
        directory=s.world.directory(),
        areas=s.world.areas(),
        now=NOW,
    )
    assert story is None


@pytest.mark.parametrize(
    ("clock", "part"),
    [
        ("05:29", None),
        ("05:30", "m"),
        ("09:29", "m"),
        ("09:30", None),
        ("18:59", None),
        ("19:00", "e"),
        ("21:29", "e"),
        ("21:30", None),
    ],
)
def test_the_windows_on_the_areas_clock(clock: str, part: str | None) -> None:
    hour, minute = (int(x) for x in clock.split(":"))
    now = datetime(2026, 12, 2, hour, minute, tzinfo=UTC) + timedelta(hours=5)  # Eastern
    window = window_at(now, ZONE)
    assert (window[0] if window else None) == part
    s = storm_world()
    day = DAY if hour < 12 else NEXT
    stamp = (now - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    story = told(s, dict.fromkeys(s.metro[:30], 0), now=now, day=day, generated_at=stamp)
    assert (story.part if story else None) == part
    if story is not None:
        assert story.day == day
        assert story.day_word == ("today" if part == "m" else "tomorrow")


def test_a_two_day_file_counts_only_the_day_the_story_names() -> None:
    s = storm_world()
    file = closings(
        s.world,
        {DAY: dict.fromkeys(s.metro[1:21], 0), NEXT: dict.fromkeys(s.metro[21:61], 0)},
        STAMP,
    )
    story = find(
        closings=file,
        predictions=s.world.predictions((DAY, NEXT), STAMP),
        directory=s.world.directory(),
        areas=s.world.areas(),
        now=NOW,
    )
    assert story is None  # 20 today (under 25): tomorrow's 40 are not today's
    evening = datetime(2026, 12, 3, 0, 30, tzinfo=UTC)  # 19:30 Eastern on Dec 2
    file["generated_at"] = "2026-12-03T00:25:00Z"
    story = find(
        closings=file,
        predictions=s.world.predictions((DAY, NEXT), "2026-12-03T00:25:00Z"),
        directory=s.world.directory(),
        areas=s.world.areas(),
        now=evening,
    )
    assert story is not None
    assert (story.day, story.day_word, story.lit, story.slot[:22]) == (
        NEXT,
        "tomorrow",
        40,
        "storm-2026-12-03-e-m5-",
    )


def test_named_districts_follow_the_name_rules() -> None:
    world = World()
    whole = world.district("<Whole> Schools")
    split = world.district("<Split> Schools")
    small = world.district("<Small> Schools")
    charter = world.district("<Charter> Academies")
    odd = world.district("<Odd> #Schools")
    edge = world.district("<Edge> Schools")
    filler = world.district("<Filler> Schools")
    places = ring(TOWN.lat, TOWN.lon, 200, 5.0)
    a = world.schools(places[:10], whole)
    b = world.schools(places[10:20], split)
    c = world.schools(places[20:22], small)
    d = world.schools(places[22:27], charter, kind=2)
    e = world.schools(places[27:32], odd)
    f = world.schools(places[32:36], edge) + world.schools(ring(FAR[0], FAR[1], 1, 1.0), edge)
    world.schools(places[36:], filler)
    private = world.schools(ring(TOWN.lat, TOWN.lon, 10, 3.0), None)
    rows = (
        dict.fromkeys(a, 0)
        | dict.fromkeys(b[:5], 0)
        | dict.fromkeys(b[5:], 1)
        | dict.fromkeys(c, 0)
        | dict.fromkeys(d, 0)
        | dict.fromkeys(e, 0)
        | dict.fromkeys(f[:4], 0)
        | dict.fromkeys(private, 0)
    )
    story = told(world, rows)
    assert story is not None
    assert story.kind == "m"
    assert [n.name for n in story.named] == ["<Whole> Schools"]
    assert story.lit == len(rows) - 0  # the private schools are counted
    assert all("<" in n.name for n in story.named)


def test_the_cause_comes_from_alerts_weather_and_reason_codes() -> None:
    s = storm_world()
    rows = dict.fromkeys(s.metro[:40], 0)
    snowy = {index: [forecast("winter_storm_warning"), forecast()] for index in range(10)}
    assert (story := told(s, rows, entries=snowy)) is not None
    assert story.cause == "snow"
    lake = {index: [forecast(None, "lake_snow"), forecast()] for index in range(10)}
    assert (story := told(s, rows, entries=lake)) is not None
    assert story.cause == "snow"
    cold = {index: [forecast("extreme_cold_warning"), forecast()] for index in range(10)}
    assert (story := told(s, rows, entries=cold)) is not None
    assert story.cause == "cold"
    both = {index: [forecast("winter_storm_warning", "cold"), forecast()] for index in range(10)}
    assert (story := told(s, rows, entries=both)) is not None
    assert story.cause == "snow"
    assert (story := told(s, rows, reasons=dict.fromkeys(s.metro[:40], 2))) is not None
    assert story.cause == "cold"
    assert (story := told(s, rows, reasons=dict.fromkeys(s.metro[:40], 3))) is not None
    assert story.cause is None
    # A stale predictions file (over 90 minutes) and a malformed entry give none.
    stale = told(s, rows, entries=snowy, predictions_at="2026-12-02T09:00:00Z")
    assert stale is not None
    assert stale.cause is None
    broken = {index: [{"state": "forecast", "why": "x"}, forecast()] for index in range(10)}
    assert (story := told(s, rows, entries=broken)) is None or story.cause is None


def test_no_cause_without_a_public_school_that_has_one() -> None:
    s = storm_world()
    private_rows = dict.fromkeys(s.private, 0) | dict.fromkeys(s.metro[20:30], 0)
    snowy = {index: [forecast("winter_storm_warning"), forecast()] for index in range(1, 10)}
    # 30 counted: 20 private (no reason) and 10 public of district 1 (snow): under half.
    assert (story := told(s, private_rows, entries=snowy)) is not None
    assert (story.lit, story.cause) == (30, None)
    # 25 private with a snow reason and no public school with a source: none.
    world = World()
    index = world.district("<District> Schools")
    world.schools(ring(TOWN.lat, TOWN.lon, 80, 5.0), index)
    private = world.schools(ring(TOWN.lat, TOWN.lon, 40, 3.0), None)
    story = told(world, dict.fromkeys(private[:30], 0), reasons=dict.fromkeys(private[:30], 0))
    assert story is not None
    assert story.cause is None
    # One public school of 30 with a source decides nothing for 29 private rows.
    story = told(
        world,
        dict.fromkeys(private[:29], 0) | {0: 0},
        entries={index: [forecast("winter_storm_warning"), forecast()]},
    )
    assert story is not None
    assert story.cause is None


def test_a_district_story_needs_every_school_one_status_and_a_short_name() -> None:
    world = World()
    index = world.district("<District> Schools")
    schools = world.schools(ring(FAR[0], FAR[1], 12, 3.0), index)
    world.schools(ring(FAR[0], FAR[1], 300, 9.0), world.district("<Other> Schools"))
    assert told(world, dict.fromkeys(schools[:11], 0)) is None
    assert told(world, dict.fromkeys(schools, 0) | {schools[0]: 1}) is None
    story = told(world, dict.fromkeys(schools, 0))
    assert story is not None
    assert (story.kind, story.where, story.most, story.named[0].name) == (
        "d",
        "<District> Schools",
        True,
        "<District> Schools",
    )
    for name, fits in (
        ("<A> <B> <C> <D> Schools", True),
        ("<A> <B> <C> <D> <E> Schools", False),
        ("<A> <B> <C> <D>", True),  # "<A> <B> <C> <D> schools" (SF-1)
        ("<A> <B> <C> <D> <E>", False),
    ):
        wordy = World()
        index = wordy.district(name)
        schools = wordy.schools(ring(FAR[0], FAR[1], 12, 3.0), index)
        wordy.schools(ring(FAR[0], FAR[1], 300, 9.0), wordy.district("<Other> Schools"))
        assert (told(wordy, dict.fromkeys(schools, 0)) is not None) is fits, name


def _districts(*sizes: int, name: str = "<D{}> Schools") -> tuple[World, list[list[int]]]:
    """Districts of ``sizes`` schools far from the metro, and 400 more schools of another."""
    world = World()
    made = [
        world.schools(ring(FAR[0], FAR[1], size, 3.0 + n, turn=n), world.district(name.format(n)))
        for n, size in enumerate(sizes)
    ]
    world.schools(ring(FAR[0], FAR[1], 400, 15.0), world.district("<Other> Schools"))
    return world, made


@pytest.mark.parametrize(
    ("size", "status", "story"),
    [(9, 0, False), (10, 0, True), (24, 1, False), (25, 1, True), (24, 2, False), (25, 2, True)],
)
def test_a_district_story_needs_10_closed_or_25_delayed_or_remote_schools(
    size: int, status: int, story: bool
) -> None:
    assert storm.DISTRICT_MIN_SCHOOLS == 10
    assert storm.DISTRICT_MIN_UNCLOSED == 25
    world, (schools,) = _districts(size)
    found = told(world, dict.fromkeys(schools, status))
    assert (found is not None) is story
    if found is not None:
        assert (found.kind, found.lit, found.lead) == ("d", size, status)


def test_the_district_group_ties_go_to_size_then_closed_then_the_lower_index() -> None:
    world, (a, b) = _districts(25, 25)
    found = told(world, dict.fromkeys(a, 1) | dict.fromkeys(b, 0))
    assert found is not None
    assert found.where == "<D1> Schools"  # the same size: closed before delayed
    world, (a, b) = _districts(12, 12)
    found = told(world, dict.fromkeys(a, 0) | dict.fromkeys(b, 0))
    assert found is not None
    assert found.where == "<D0> Schools"  # the same size and status: the lower index
    world, (a, b) = _districts(25, 26)
    found = told(world, dict.fromkeys(a, 0) | dict.fromkeys(b, 2))
    assert found is not None
    assert found.where == "<D1> Schools"  # most schools first, whatever its status


@pytest.mark.parametrize(("count", "story"), [(149, False), (150, True)])
def test_a_state_story_needs_150_counted(count: int, story: bool) -> None:
    world, _ = _districts(*([100] * 10))  # 1,400 public schools: 150 is 10%
    rows = dict.fromkeys(range(0, 2 * count, 2), 1)
    found = told(world, rows)
    if story:
        assert found is not None
        assert (found.kind, found.lit, found.total, found.share) == ("s", 150, 1400, 10)
    else:
        assert found is None or found.kind == "d"


def _two_states(indiana: int, ohio: int, ohio_total: int, status: int = 0) -> Story | None:
    world = World()
    ins = world.schools(ring(FAR[0], FAR[1], 1000, 6.0), world.district("<IN> Schools"))
    district = world.district("<OH> Schools", state="39")
    ohs = world.schools(ring(FAR[0], FAR[1], ohio_total, 8.0), district, state="39")
    return told(world, dict.fromkeys(ins[:indiana], status) | dict.fromkeys(ohs[:ohio], status))


@pytest.mark.parametrize(
    ("indiana", "ohio", "ohio_total", "where", "kind"),
    [
        (160, 160, 1000, "Indiana", "s"),  # the same count and share: the lower FIPS
        (160, 161, 1000, "Ohio", "s"),  # most counted first
        (160, 160, 900, "Ohio", "s"),  # the same count: the higher exact share
        (250, 250, 1000, "Indiana", "w"),
        (250, 251, 1000, "Ohio", "w"),
        (250, 250, 999, "Ohio", "w"),
    ],
)
def test_the_state_and_statewide_ties(
    indiana: int, ohio: int, ohio_total: int, where: str, kind: str
) -> None:
    found = _two_states(indiana, ohio, ohio_total, status=1)
    assert found is not None
    assert (found.kind, found.where) == (kind, where)


def test_a_district_story_leads_with_the_nearest_city_of_its_own_state() -> None:
    """The city within 40 miles of the middle of the district's schools, never one across a
    state line (its state would be false) nor one a bigger city's circle holds, and none at all
    where a bigger city across the line is nearer still: the chance posts' own rule."""
    shapes = (("Indiana", box(-88.1, 37.8, -84.8, 41.8)), ("Ohio", box(-84.8, 38.4, -80.5, 41.9)))
    at_lat, at_lon = 41.0, -84.9  # by the state line
    over = City(1, "Overline", at_lat, at_lon + 0.2)  # Ohio, 10 miles east, the biggest
    small = City(30, "Overlittle", at_lat, at_lon + 0.2)  # Ohio, 10 miles east, the smallest
    near = City(3, "Nearby", at_lat, at_lon - 0.6)  # Indiana, about 31 miles west
    close = City(9, "Suburb", at_lat, at_lon - 0.5)  # within 25 miles of Nearby, smaller
    far = City(2, "Faraway", at_lat, at_lon - 1.5)
    world = World()
    index = world.district("<District> Schools")
    schools = world.schools(ring(at_lat, at_lon, 12, 3.0), index)
    world.schools(ring(at_lat, at_lon, 90, 9.0), world.district("<Other> Schools"))

    def of(*cities: City) -> tuple[str | None, str, str]:
        found = find(
            closings=closings(world, {DAY: dict.fromkeys(schools, 0)}, STAMP),
            predictions=world.predictions((DAY, NEXT), STAMP),
            directory=world.directory(),
            areas=world.areas(()),
            now=NOW,
            cities=storm.anchors(cities, shapes),
        )
        assert found is not None
        assert (found.kind, found.named[0].short) == ("d", "<District>")
        return found.city, found.state, found.place

    assert of(near, close, far) == ("Nearby", "Indiana", "Nearby area, Indiana")
    assert of(small, near, close, far) == ("Nearby", "Indiana", "Nearby area, Indiana")
    assert of(over, near, close, far) == (None, "Indiana", "<District>, Indiana")
    assert of(over, far) == (None, "Indiana", "<District>, Indiana")
    assert of() == (None, "Indiana", "<District>, Indiana")


def test_a_district_with_a_namesake_in_its_state_says_which_city_it_is_near() -> None:
    """Two of one name in a state: its own name and state would tell the other's families that
    their schools are closed, so it leads with its nearest city whatever is over the line."""
    shapes = (("Indiana", box(-88.1, 37.8, -84.8, 41.8)), ("Ohio", box(-84.8, 38.4, -80.5, 41.9)))
    over = City(1, "Overline", 41.0, -84.7)  # Ohio, 10 miles east, the bigger
    near = City(3, "Nearby", 41.0, -85.5)  # Indiana, about 31 miles west

    def of(other: str, state: str, *cities: City) -> tuple[str, str]:
        world = World()
        made = world.district("<Pike> Township School District")
        schools = world.schools(ring(41.0, -84.9, 12, 3.0), made)
        world.schools(ring(*FAR, 4, 3.0), world.district(other, state=state), state=state)
        world.schools(ring(41.0, -84.9, 90, 9.0), world.district("<Other> Schools"))
        found = find(
            closings=closings(world, {DAY: dict.fromkeys(schools, 0)}, STAMP),
            predictions=world.predictions((DAY, NEXT), STAMP),
            directory=world.directory(),
            areas=world.areas(()),
            now=NOW,
            cities=storm.anchors(cities, shapes),
        )
        assert found is not None
        text = write(found)
        assert check(text, found) == []
        first, _, fact, *_ = text.split("\n")
        return first, fact

    says = ("Nearby area, Indiana: school closings today",
            "\u2022 <Pike> Township School District: all 12 schools closed")  # fmt: skip
    # In capitals in the directory, or not: a reader sees one name.
    assert of("<PIKE> TOWNSHIP SCHOOL DISTRICT", STATE, over, near) == says
    assert of("<Pike> Township School District", STATE, over, near) == says
    # No other of the name in its state, or no city of its state near: its own name and state.
    alone = "\u2022 All 12 schools in the district closed"
    for other, state, cities in (
        ("<Lake> Township School District", STATE, (over, near)),
        ("<Pike> Township School District", "39", (over, near)),
        ("<Pike> Township School District", STATE, (over,)),
    ):
        first, fact = of(other, state, *cities)
        assert first.startswith("<Pike> Township")
        assert first.endswith(", Indiana: school closings today")
        assert fact == alone


def test_a_county_beside_the_capital_is_not_in_baltimore() -> None:
    """The real city points: a district's place by the middle of its schools (made up), in a
    closings report and a chance post alike (both ask :func:`~.storm.near_city`)."""
    cities = storm.anchors(cities_of(ROOT), state_shapes(ROOT))

    def city(lat: float, lon: float, state: str) -> str | None:
        world = World()
        made = world.schools(ring(lat, lon, 12, 2.0), world.district("<District> Schools"))
        return storm.near_city(world.directory(), np.array(made), state, cities)

    for lat, lon, state, shown in (
        (38.92, -76.85, "Maryland", None),  # 8 miles from the capital, 30 from Baltimore
        (39.10, -77.15, "Maryland", None),  # its other side, where Frederick is the state's
        (39.24, -76.80, "Maryland", "Baltimore"),
        (39.50, -77.40, "Maryland", "Frederick"),
        (39.93, -75.10, "New Jersey", None),  # over the river from Philadelphia
        (39.48, -75.02, "New Jersey", "Vineland"),
        (32.47, -85.02, "Alabama", None),  # over the river from Columbus, Georgia
        (39.11, -94.63, "Kansas", None),  # Kansas City's own neighbor of the name
        (39.11, -94.55, "Missouri", "Kansas City"),
        (42.36, -87.85, "Illinois", "Chicago"),  # Kenosha is nearer and smaller
    ):
        assert city(lat, lon, state) == shown, (lat, lon, state)


def test_a_short_name_another_district_of_the_state_or_a_far_city_has_stays_whole() -> None:
    world = World()
    one = world.district("<Pike> Schools")
    world.district("<Pike> Community School Corporation")
    other = world.district("<Pike> Schools", state="39")
    town = world.district("Denver Community Schools")
    lone = world.district("<Lone> School District")
    directory = world.directory()
    cities = (storm.Anchor(City(1, "Denver", 39.7, -105.0), "Colorado"),)
    shown = storm.short_names(directory, [one, town, lone], cities)
    assert shown == {
        one: "<Pike> Schools",
        town: "Denver Community Schools",
        lone: "<Lone>",
    }
    assert storm.short_names(directory, [other], cities) == {other: "<Pike>"}
    assert storm.short_names(directory, [town]) == {town: "Denver"}


def test_area_goes_from_a_short_name_only_where_the_rest_is_clear_and_alone() -> None:
    world = World()
    names = ("Appleton Area School District", "Moon Area School District", "Pike Area Schools",
             "Pike Schools", "Troy Area Schools")  # fmt: skip
    index = [world.district(name) for name in names]
    cities = (storm.Anchor(City(1, "Troy", 42.7, -73.7), "New York"),)
    shown = storm.short_names(world.directory(), index, cities)
    assert [shown[at] for at in index] == [
        "Appleton",
        "Moon Area",
        "Pike Area",
        "Pike",
        "Troy Area",
    ]


def test_a_namesake_of_the_storys_city_across_the_line_says_its_state() -> None:
    """Kansas City's own schools in Kansas, under a first line that says Missouri."""
    world = World()
    kansas = world.district("Kansas City", state="20")
    other = world.district("Olathe", state="20")
    cities = (storm.Anchor(City(1, "Kansas City", 39.1, -94.6), "Missouri"),)
    home = ("Kansas City", "Missouri")
    shown = storm.short_names(world.directory(), [kansas, other], cities, home)
    assert shown == {kansas: "Kansas City (Kansas)", other: "Olathe"}
    assert storm.short_names(world.directory(), [kansas], cities) == {kansas: "Kansas City schools"}


def test_a_districts_own_tag_reads_as_no_other_place() -> None:
    world = World()
    made = {
        name: world.district(name, state=state)
        for name, state in (
            ("Southeast Polk Community School District", "19"), ("FOX C-6", "29"),
            ("Perry County", "21"), ("Perry County 32", "29"), ("Denver Schools", "19"),
            ("Reading School District", "42"), ("Des Moines Schools", "19"),
            ("Boston", "25"), ("Birmingham City", "01"), ("PRINCE GEORGE'S COUNTY", "24"),
            ("<Averyvery> Longlonglong Nameofatown Schools", "19"),
            ("Ca\u00f1on City Schools", "08"),
        )
    }  # fmt: skip
    directory = world.directory()
    cities = (storm.Anchor(City(1, "Denver", 39.7, -105.0), "Colorado"),)

    def of(name: str, city: str | None = None) -> str:
        at = made[name]
        label = storm.short_names(directory, [at], cities)[at]
        return storm.district_tag(directory, at, label, city, cities)

    assert of("Southeast Polk Community School District", "Des Moines") == "#SoutheastPolk"
    assert of("FOX C-6", "St. Louis") == "#FoxC6"
    assert of("Perry County") == "#PerryCountyKY"
    assert of("Perry County 32") == "#PerryCountyMO"
    assert of("Denver Schools") == "#DenverIA"
    assert of("Reading School District") == "#ReadingSchoolDistrict"
    assert of("Des Moines Schools", "Des Moines") == ""
    assert of("Boston") == "#BostonMA"
    assert of("Birmingham City") == "#BirminghamCityAL"
    assert of("PRINCE GEORGE'S COUNTY") == "#PrinceGeorgesCounty"
    assert of("<Averyvery> Longlonglong Nameofatown Schools") == ""
    assert of("Ca\u00f1on City Schools") == "#CanonCity"


def test_a_district_that_reads_as_one_school_is_named_as_many_or_not_at_all() -> None:
    """In a metro's list: the level spelled out and "schools" after it; a name that says one
    school whatever is done to it is left out, and the next biggest is named."""
    world = World()
    names = (
        "SCHOOL OF THE <OSAGE>",
        "<Billings> Elem",
        "<Kern> High",
        "<Greece> Central School District",
        "<Billings> H S",
        "<Toms> River Regional School District",
        "<Alder> Schools",
        "<Birch> Schools",
    )
    rows: dict[int, int] = {}
    for k, name in enumerate(names):
        made = world.schools(ring(TOWN.lat, TOWN.lon, 12 - k, 2.0 + k), world.district(name))
        rows |= dict.fromkeys(made, 0)
    world.schools(ring(TOWN.lat, TOWN.lon, 90, 11.0), world.district("<Filler> Schools"))
    world.schools(ring(*FAR, 90, 11.0), world.district("<Far> Schools"))
    found = told(world, rows)
    assert found is not None
    assert found.kind == "m"
    assert [n.short for n in found.named] == [
        "<Billings> Elementary schools",
        "<Kern> High schools",
        "<Greece> Central schools",
        "<Billings> High schools",
        "<Toms> River Regional schools",
        "<Alder>",
    ]
    assert 0 not in storm.nameable(world.directory())
    assert "\u2022 Includes <Billings> Elementary schools and " in write(found)
    assert check(write(found), found) == []


@pytest.mark.parametrize(
    ("name", "label", "own"),
    [
        ("<Billings> Elem", "<Billings> Elementary schools", "#BillingsElem"),
        ("Kern High", "Kern High schools", "#KernHigh"),
        ("Greece Central School District", "Greece Central schools", "#GreeceCentral"),
        ("Billings H S", "Billings High schools", "#BillingsHS"),
        ("<Town> Schools", "<Town>", "#TownIN"),
    ],
)
def test_a_report_about_a_district_that_reads_as_one_school(
    name: str, label: str, own: str
) -> None:
    """Its first line and its fact say many schools; its tag stays the district's own name."""
    world, (schools,) = _districts(12, name=name)
    found = told(world, dict.fromkeys(schools, 0))
    assert found is not None
    assert (found.kind, found.named[0].short, found.named[0].tag) == ("d", label, own)
    assert write(found).startswith(f"{label}, Indiana: school closings today\n")
    assert write(found).split("\n")[-1] == f"#INwx #Indiana {own} #SchoolClosings"
    assert check(write(found), found) == []


def test_a_district_named_as_one_school_has_no_report() -> None:
    for name, reported in (
        ("<East> Institute of Technology", False),
        ("<Tech> High School", False),
        ("<North> Learning Center", False),
        ("<Town> Public School", True),
        ("<Town> Center Schools", True),
    ):
        world, (schools,) = _districts(12, name=name)
        assert (told(world, dict.fromkeys(schools, 0)) is not None) is reported, name


def test_the_lead_statuses_districts_are_kept_first() -> None:
    """A story of delays keeps its delayed districts even when many small ones are closed."""
    world = World()
    rows: dict[int, int] = {}
    for k in range(8):
        made = world.schools(
            ring(TOWN.lat, TOWN.lon, 3, 2.0 + k), world.district(f"<N{k}> Schools")
        )
        rows |= dict.fromkeys(made, 0)
    for name, size in (("<Late>", 40), ("<Later>", 20)):
        made = world.schools(
            ring(TOWN.lat, TOWN.lon, size, 11.0), world.district(f"{name} Schools")
        )
        rows |= dict.fromkeys(made, 1)
    world.schools(ring(TOWN.lat, TOWN.lon, 60, 13.0), world.district("<F> Schools"))
    world.schools(ring(*FAR, 90, 11.0), world.district("<Far> Schools"))
    found = told(world, rows)
    assert found is not None
    assert (found.kind, found.lead, len(found.named)) == ("m", 1, 6)
    assert [one.name for one in found.named][:2] == ["<Late> Schools", "<Later> Schools"]


def test_named_districts_go_by_status_then_most_schools_then_index() -> None:
    world = World()
    statuses = {0: 1, 1: 0, 2: 0, 3: 0, 4: 2}
    sizes = [3, 10, 8, 10, 10]
    rows: dict[int, int] = {}
    for k, size in enumerate(sizes):
        made = world.schools(
            ring(TOWN.lat, TOWN.lon, size, 2.0 + k), world.district(f"<N{k}> Schools")
        )
        rows |= dict.fromkeys(made, statuses[k])
    world.schools(ring(TOWN.lat, TOWN.lon, 120, 10.0), world.district("<F> Schools"))
    found = told(world, rows)
    assert found is not None
    assert found.kind == "m"
    assert [(n.name, n.status, n.schools) for n in found.named] == [
        ("<N1> Schools", 0, 10),
        ("<N3> Schools", 0, 10),
        ("<N2> Schools", 0, 8),
        ("<N0> Schools", 1, 3),
        ("<N4> Schools", 2, 10),
    ]


@pytest.mark.parametrize(("size", "named"), [(2, False), (3, True)])
def test_a_named_district_needs_3_schools(size: int, named: bool) -> None:
    world = World()
    small = world.schools(ring(TOWN.lat, TOWN.lon, size, 2.0), world.district("<Small> Schools"))
    world.schools(ring(TOWN.lat, TOWN.lon, 120, 10.0), world.district("<F> Schools"))
    found = told(world, dict.fromkeys(small, 0) | dict.fromkeys(range(size, size + 30), 0))
    assert found is not None
    assert found.kind == "m"
    assert ("<Small> Schools" in [n.name for n in found.named]) is named


def test_a_metros_clock_tie_goes_to_the_zone_that_sorts_first() -> None:
    world = World()
    east = world.schools(ring(TOWN.lat, TOWN.lon, 60, 3.0), world.district("<E> Schools"))
    west = world.schools(
        ring(TOWN.lat, TOWN.lon, 60, 6.0), world.district("<W> Schools", zone="America/Chicago")
    )
    found = told(world, dict.fromkeys(east[:20], 0) | dict.fromkeys(west[:20], 0))
    assert found is not None
    assert (found.kind, found.zone) == ("m", "America/Chicago")
    found = told(world, dict.fromkeys(east[:21], 0) | dict.fromkeys(west[:20], 0))
    assert found is not None
    assert found.zone == "America/New_York"


def test_a_school_with_no_zone_is_counted_as_the_page_lights_it() -> None:
    world = World()
    public = world.schools(ring(TOWN.lat, TOWN.lon, 150, 5.0), world.district("<M> Schools"))
    private = world.schools(ring(TOWN.lat, TOWN.lon, 50, 3.0), None)
    predictions = world.predictions((DAY, NEXT), STAMP)
    predictions["schools"] = []  # the private schools have no zone
    rows = dict.fromkeys(public[:10] + private[:30], 0)
    files = closings(world, {DAY: rows}, STAMP)
    directory = world.directory()
    found = find(
        closings=files, predictions=predictions, directory=directory, areas=world.areas(), now=NOW
    )
    lit = lit_schools(files, directory, NOW, school_zones(predictions, directory))
    assert lit is not None
    assert found is not None
    assert (found.lit, found.total, found.zone) == (len(lit.schools), 200, ZONE)


def test_ice_and_freezing_rain_are_no_snow_cause() -> None:
    assert 1 not in storm.SNOW_REASONS
    assert "ice_storm_warning" not in storm.SNOW_ALERTS
    assert "winter_weather_advisory" not in storm.SNOW_ALERTS
    assert "advisory" not in storm.SNOW_WEATHER


def test_watch_window_in_both_seasons() -> None:
    assert watch_window(datetime(2026, 12, 1, 10, 29, tzinfo=UTC)) is None
    assert watch_window(datetime(2026, 12, 1, 10, 30, tzinfo=UTC)) == "morning"
    assert watch_window(datetime(2026, 12, 1, 19, 29, tzinfo=UTC)) == "morning"
    assert watch_window(datetime(2026, 12, 1, 19, 30, tzinfo=UTC)) is None
    assert watch_window(datetime(2026, 12, 2, 0, 0, tzinfo=UTC)) == "evening"
    assert watch_window(datetime(2026, 12, 2, 7, 29, tzinfo=UTC)) == "evening"
    assert watch_window(datetime(2026, 12, 2, 7, 30, tzinfo=UTC)) is None
    assert watch_window(datetime(2027, 3, 15, 9, 30, tzinfo=UTC)) == "morning"
    assert watch_window(datetime(2027, 3, 15, 23, 0, tzinfo=UTC)) == "evening"


def test_slots_parse_and_a_metro_lists_its_states() -> None:
    assert storm.parse_slot("storm-2026-12-02-m-m5-18.26") == ("2026-12-02", "m", "m", ("18", "26"))
    assert storm.parse_slot("storm-2026-12-02-x-m5-18") is None
    # The second report of a place whose status got worse: its slot with the new status.
    worse = storm.worse_slot("storm-2026-12-02-m-m5-18.26", 0)
    assert worse == "storm-2026-12-02-m-m5-18.26-closed"
    assert storm.parse_slot(worse) == ("2026-12-02", "m", "m", ("18", "26"))
    assert storm.worse_slot("storm-2026-12-02-e-s18-18", 2) == "storm-2026-12-02-e-s18-18-remote"
    for other in ("storm-2026-12-02-m-m5-18-delayed", f"{worse}-closed", "storm-2026-12-02-m-m5"):
        assert storm.parse_slot(other) is None
        assert storm.place_of(other) is None
    # One place, whatever its status and whether its state was told statewide or not.
    assert storm.place_of(worse) == storm.place_of("storm-2026-12-02-m-m5-18.26")
    state = storm.place_of("storm-2026-12-02-e-s18-18")
    assert state == storm.place_of("storm-2026-12-02-e-w18-18-closed")
    assert state != storm.place_of("storm-2026-12-02-m-s18-18")
    assert state != storm.place_of("storm-2026-12-02-e-m18-18")
    # A district's slot says the city it is near: a metro's own, or none.
    near = storm.slot_of("d", "7", date(2026, 12, 2), "m", ("18",), 5)
    assert near == "storm-2026-12-02-m-d7.5-18"
    assert storm.parse_slot(near) == ("2026-12-02", "m", "d", ("18",))
    assert storm.place_of(near) == storm.place_of("storm-2026-12-02-m-d7-18-closed")
    assert storm.city_of(near) == storm.city_of(worse) == ("2026-12-02", "m", "5")
    for none in (
        "storm-2026-12-02-m-d5-18",
        "storm-2026-12-02-m-s18-18",
        "chance-2026-12-02-m5-18",
    ):
        assert storm.city_of(none) is None
    world = World()
    one = world.district("<One> Schools")
    two = world.district("<Two> Schools", state="26")
    world.schools(ring(TOWN.lat, TOWN.lon, 90, 4.0), one)
    world.schools(ring(TOWN.lat, TOWN.lon, 10, 5.0), two, state="26")
    world.schools(ring(TOWN.lat, TOWN.lon, 5, 6.0), None)
    metro = next(a for a in world.areas() if a.kind == "m")
    assert metro.fips == ("18", "26")  # 10 of 100 public schools is 10%


def test_the_storm_path_never_reads_the_alerts_file() -> None:
    for name in ("storm.py", "report.py"):
        text = (ROOT / "pipeline" / "snowlight" / "social" / name).read_text(encoding="utf-8")
        assert "alerts.json" not in text
        assert "live/alerts" not in text


def test_story_numbers_and_share_are_floors() -> None:
    s = storm_world()
    story = told(s, dict.fromkeys(s.metro[:29], 0) | dict.fromkeys(s.metro[29:33], 1))
    assert story is not None
    assert (story.lead_count, story.total, story.share) == (29, 220, 13)  # 13.18%
    assert story.numbers() == frozenset({29, 4})
    assert np.all(np.asarray(story.counts) >= 0)


@pytest.mark.parametrize(("length", "nameable"), [(57, True), (58, False)])
def test_a_name_the_directory_may_have_cut_is_never_named(length: int, nameable: bool) -> None:
    world = World()
    name = ("<Long> " + "N" * 80)[:length]
    small = world.schools(ring(TOWN.lat, TOWN.lon, 5, 2.0), world.district(name))
    assert (world.district_names.index(name) in storm.nameable(world.directory())) is nameable
    assert small


def test_a_negative_gap_is_a_malformed_file() -> None:
    world, (schools,) = _districts(12)
    files = closings(world, {DAY: dict.fromkeys(schools, 0)}, STAMP)
    day = files["days"][0]
    day["gaps"][1] = -1
    with pytest.raises(PictureError, match="negative"):
        told_files(world, files)


def told_files(world: World, files: dict[str, object]) -> Story | None:
    return find(
        closings=files,
        predictions=world.predictions((DAY, NEXT), STAMP),
        directory=world.directory(),
        areas=world.areas(),
        now=NOW,
    )


def test_the_lead_status_alone_meets_the_floors() -> None:
    """S-a: a metro of 20 closed and 20 delayed (40 counted) is no metro story: no status
    alone has 25 schools (the one district all closed is told instead); at 25 closed it is,
    and the report's count and share are the closed ones."""
    s = storm_world()
    mixed = told(s, dict.fromkeys(s.metro[:20], 0) | dict.fromkeys(s.metro[20:40], 1))
    assert mixed is not None
    assert mixed.kind == "d"
    story = told(s, dict.fromkeys(s.metro[:25], 0) | dict.fromkeys(s.metro[25:45], 1))
    assert story is not None
    assert (story.kind, story.lead_count, story.share) == ("m", 25, 11)  # 25 of 220
    # 59 closed and 58 delayed of the state's 400 public schools: 29% counted, but no status
    # alone has 15%, so no state story; the metro's 58 delays are the story
    state = told(s, dict.fromkeys(s.rest[:59], 0) | dict.fromkeys(s.metro[:58], 1))
    assert state is not None
    assert (state.kind, state.lead_word, state.lead_count) == ("m", "delayed", 58)
    wide = told(s, dict.fromkeys(s.rest[:60], 0) | dict.fromkeys(s.metro[:58], 1))
    assert wide is not None
    assert (wide.kind, wide.lead_word, wide.lead_count, wide.share) == ("s", "closed", 60, 15)

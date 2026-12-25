"""``why.alert_from`` (docs/predict.md, "An alert that starts too late"): a day whose alert starts
at 9 AM or later on it names that alert and when it starts, and nothing else in the file moves.
SYNTHETIC alerts, districts and schools (:mod:`predict.world`)."""

import json
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Final

import numpy as np
import pytest
import shapely

from predict import world
from predict.test_publish import MemoryHost, make_pass
from snowlight.predict import cli, serve
from snowlight.predict.alerts_live import (
    LiveEvent,
    Memory,
    Start,
    Starts,
    UgcIndex,
    alerts_digest,
    first_starts,
    live_events,
    memory_digest,
    starts_from_json,
    starts_json,
    withdrawn,
)
from snowlight.predict.anchor_labels import serving_anchor
from snowlight.predict.night_serve import NO_NIGHTS
from snowlight.predict.publish import State
from snowlight.predict.reasons import Moved
from snowlight.predict.serve import (
    NO_ALERTS_FROM,
    AlertsFrom,
    AlertsOver,
    ServeModel,
    TableError,
    alerts_from,
    alerts_out,
    build_model,
    forecast_file,
    unit_classes,
)
from snowlight.predict.situations import CLASS_BY_CODE, Situation, WeatherClass, Window
from snowlight.predict.why import ALERT_KIND, LATE_ALERT, WEATHER_NAME
from snowlight.schemas.predictions import (
    ALERT_COUNTS_UNTIL,
    AlertFrom,
    ClassBase,
    Forecast,
    PooledBase,
    PredictionsFile,
    SimilarDaysBase,
    SnowTotalReason,
    StateRecordBase,
    Why,
    without_alert_from,
    without_alert_over,
)
from snowlight.sources.nws.alerts import ActiveFeed, parse_active
from snowlight.sources.nws.elevation import Band, ElevationLimit

WINDOW: Final = Window(time(18), time(9), 21)
SHARE: Final = 0.5
KEY: Final = "v1/predictions/latest.json"
DAYS: Final = (date(2026, 1, 7), date(2026, 1, 8))
MORNING: Final = world.utc("2026-01-07T11:00:00")  # 5 AM Wednesday Jan 7 in Chicago
TEN: Final = world.utc("2026-01-07T16:00:00")  # 10 AM there
AT_TEN: Final = AlertFrom(alert="advisory", at=TEN)
HIT: Final = (1, 2, 3)
"""The districts the Kansas City zone reaches."""


def alert(  # noqa: PLR0913 - one message's code, action, zones and times
    code: str = "WW.Y",
    etn: int = 4,
    ugcs: tuple[str, ...] = ("MOZ028",),
    *,
    action: str = "NEW",
    sent: str = "2026-01-07T09:00",
    onset: str = "2026-01-07T16:00",
    ends: str | None = "2026-01-07T22:00",
) -> dict[str, Any]:
    """One message of the Kansas City office (its times in UTC), by default a new winter advisory
    from 10 AM to 4 PM Wednesday."""
    until = "000000T0000Z" if ends is None else "260107T2200Z"
    return world.feature(
        f"/O.{action}.KEAX.{code}.{etn:04d}.260107T1600Z-{until}/",
        ugcs,
        sent=f"{sent}:00+00:00",
        onset=f"{onset}:00+00:00",
        ends=None if ends is None else f"{ends}:00+00:00",
        message_type="Alert" if action == "NEW" else "Update",
    )


def under_way(sent: str, action: str = "CON", **kwargs: Any) -> dict[str, Any]:
    """An update sent once the alert is on: as the weather service gives it, with its own time as
    the start."""
    return alert(action=action, sent=sent, onset=sent, **kwargs)


def feed_of(features: Sequence[dict[str, Any]], updated: datetime) -> ActiveFeed:
    return parse_active(world.feed_bytes(list(features), updated.isoformat()))


def events_of(*features: dict[str, Any]) -> list[LiveEvent]:
    return live_events(feed_of(features, MORNING))


def index(areas: Mapping[str, shapely.Geometry] | None = None) -> UgcIndex:
    lon, lat = world.lon_lat()
    return UgcIndex.build(lon, lat, dict(areas or world.ugc_areas()))


def by_school() -> UgcIndex:
    """One zone a school: ``MOZ000`` holds the first alone, and so on."""
    lon, lat = world.lon_lat()
    return index(
        {
            f"MOZ{i:03d}": shapely.Point(x, y).buffer(0.001)
            for i, (x, y) in enumerate(zip(lon.tolist(), lat.tolist(), strict=True))
        }
    )


@pytest.fixture(scope="module")
def model() -> ServeModel:
    return build_model(
        world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: "America/Chicago"
    )


@pytest.fixture(scope="module")
def classed(tmp_path_factory: pytest.TempPathFactory) -> ServeModel:
    """The synthetic world served as the live pass serves it: from the storm classes' levels."""
    committed = world.model()
    return build_model(
        world.directory(),
        committed,
        world.CONFIG,
        lambda _lon, _lat: "America/Chicago",
        anchor=serving_anchor(world.CONFIG, committed, folder=tmp_path_factory.mktemp("reads")),
    )


def late_of(  # noqa: PLR0913 - the model, the alerts and what a test may swap
    built: ServeModel,
    events: Sequence[LiveEvent],
    now: datetime = MORNING,
    *,
    ugcs: UgcIndex | None = None,
    starts: Starts | None = None,
    days: Sequence[date] = DAYS,
) -> AlertsFrom:
    return alerts_from(built, events, ugcs or index(), days, now, WINDOW, SHARE, starts=starts)


def file_of(
    built: ServeModel, events: Sequence[LiveEvent], now: datetime = MORNING, **kwargs: Any
) -> PredictionsFile:
    classes, private = unit_classes(built, events, index(), DAYS, now, WINDOW, SHARE)
    return forecast_file(
        built, classes, DAYS, now, closed_on=lambda _d: None, last=None, private_classes=private,
        alert_out=alerts_out(built, events, index(), now, SHARE), **kwargs,
    )  # fmt: skip


# Which alert, and when it starts ---------------------------------------------------------------


def test_an_alert_from_ten_is_named_with_its_start(model: ServeModel) -> None:
    found = late_of(model, events_of(alert()))
    assert found.districts == {(i, 0): AT_TEN for i in HIT}
    assert found.schools == {(0, 0): AT_TEN, (1, 0): AT_TEN}  # schools 7 and 8 sit in the zone
    assert late_of(model, []) == NO_ALERTS_FROM
    # Under way since 10 AM, at noon: still the alert that started then.
    assert late_of(model, events_of(alert()), world.utc("2026-01-07T18:00:00")) == found


@pytest.mark.parametrize("code", sorted(CLASS_BY_CODE))
def test_every_winter_alert_is_named_as_a_base_names_its_class(
    model: ServeModel, code: str
) -> None:
    weather = CLASS_BY_CODE[code]
    found = late_of(model, events_of(alert(code))).districts
    if weather is WeatherClass.TROPICAL:
        assert not found  # not a winter alert (nor is it for why.alert_out)
        return
    name = ALERT_KIND.get(weather) or WEATHER_NAME[weather]
    assert found == {(i, 0): AlertFrom(alert=LATE_ALERT[weather], at=TEN) for i in HIT}
    assert LATE_ALERT[weather] == name


def test_a_watch_names_nothing(model: ServeModel) -> None:
    assert events_of(alert("WS.A"), alert("WC.Y")) == []
    assert late_of(model, events_of(alert("WS.A"))) == NO_ALERTS_FROM


@pytest.mark.parametrize(
    ("onset", "day"),
    [
        ("2026-01-07T00:00", None),  # 6 PM Tuesday: counts for Wednesday
        ("2026-01-07T14:59", None),  # 8:59 AM: counts, by a minute
        ("2026-01-07T15:00", 0),  # 9 AM on the dot does not
        ("2026-01-07T16:30", 0),
        ("2026-01-07T18:00", 0),  # noon
        ("2026-01-08T00:30", 0),  # 6:30 PM: too late for Wednesday, and it counts for Thursday
        ("2026-01-08T05:59", 0),  # 11:59 PM
        ("2026-01-08T06:00", None),  # midnight: Thursday's, and it counts for Thursday
        ("2026-01-08T14:59", None),
        ("2026-01-08T15:00", 1),
        ("2026-01-09T06:00", None),  # Friday: no day of the file
    ],
)
def test_only_an_alert_that_starts_on_the_day_once_its_hours_are_over(
    model: ServeModel, onset: str, day: int | None
) -> None:
    events = events_of(alert(onset=onset, ends="2026-01-10T00:00"))
    at = world.utc(onset)
    expected = {} if day is None else {(i, day): AlertFrom(alert="advisory", at=at) for i in HIT}
    assert late_of(model, events).districts == expected
    # The day it is named for never takes a class from it.
    classes, _private = unit_classes(model, events, index(), DAYS, MORNING, WINDOW, SHARE)
    assert all(classes[i, d] == WeatherClass.NONE for i, d in expected)
    if day is None and at < world.utc("2026-01-09T00:00:00"):
        assert classes[1].any()


def test_the_hours_that_count_are_the_ones_the_file_checks() -> None:
    assert world.CONFIG.weather.window_until == ALERT_COUNTS_UNTIL == WINDOW.window_until


def test_an_alert_that_is_over_or_not_sent_yet_names_nothing(model: ServeModel) -> None:
    ran = events_of(alert())
    end = world.utc("2026-01-07T22:00:00")
    assert late_of(model, ran, end - timedelta(minutes=1)).districts
    assert late_of(model, ran, end) == NO_ALERTS_FROM
    assert late_of(model, ran, world.utc("2026-01-07T08:59:00")) == NO_ALERTS_FROM
    # With no end it goes on ("until further notice").
    assert late_of(model, events_of(alert(ends=None)), end).districts
    # Called off before its start: the memory ends it when a pass last saw it.
    memory = Memory(30)
    memory.update(ran, MORNING)
    counted = memory.update([], MORNING + timedelta(minutes=10))
    assert late_of(model, counted, MORNING + timedelta(minutes=10)) == NO_ALERTS_FROM


@pytest.mark.parametrize(
    ("others", "expected"),
    [
        # The strongest class, whatever starts first.
        ([("BZ.W", "2026-01-07T21:00")], ("blizzard_warning", "2026-01-07T21:00")),
        ([("WC.W", "2026-01-07T21:00")], ("cold", "2026-01-07T21:00")),
        # Of one class, the earliest.
        ([("ZR.Y", "2026-01-07T19:00")], ("advisory", "2026-01-07T16:00")),
        ([("LE.Y", "2026-01-07T15:00")], ("advisory", "2026-01-07T15:00")),
        # A stronger one that starts another day is not this day's.
        ([("WS.W", "2026-01-08T16:00")], ("advisory", "2026-01-07T16:00")),
        (
            [("WS.W", "2026-01-07T20:00"), ("WS.W", "2026-01-07T17:15")],
            ("winter_storm_warning", "2026-01-07T17:15"),
        ),
    ],
)
def test_the_strongest_alert_then_the_earliest(
    model: ServeModel, others: list[tuple[str, str]], expected: tuple[Any, str]
) -> None:
    events = events_of(
        alert(ends=None),
        *(alert(code, 10 + k, onset=at, ends=None) for k, (code, at) in enumerate(others)),
    )
    name, at = expected
    named = AlertFrom(alert=name, at=world.utc(at))
    found = late_of(model, events)
    assert {found.districts[i, 0] for i in HIT} == {named}
    assert {found.schools[i, 0] for i in (0, 1)} == {named}


def test_half_of_a_district_s_schools_as_for_a_class(model: ServeModel) -> None:
    """The two schools of district 1 in zones of their own: an alert over one of them is an alert
    for half, and what the file names is always a time that class starts in the district."""
    zones = by_school()

    def named(*features: dict[str, Any]) -> AlertFrom | None:
        return late_of(model, events_of(*features), ugcs=zones).districts.get((1, 0))

    assert model.eligible[1].tolist() == [0, 1]
    one, two = ("MOZ000",), ("MOZ001",)
    noon = "2026-01-07T18:00"
    assert named(alert(ugcs=one)) == AT_TEN
    assert named(alert(ugcs=one), alert("WW.Y", 5, two, onset=noon)) == AT_TEN
    warning = AlertFrom(alert="winter_storm_warning", at=world.utc("2026-01-07T18:00:00"))
    assert named(alert(ugcs=one), alert("WS.W", 5, two, onset=noon)) == warning

    # Over more than half: neither school alone is enough, and the later start is when they are.
    def most(*features: dict[str, Any]) -> AlertFrom | None:
        events = events_of(*features)
        found = alerts_from(model, events, zones, DAYS, MORNING, WINDOW, 0.6)
        return found.districts.get((1, 0))

    assert most(alert(ugcs=one)) is None
    assert most(alert(ugcs=one), alert("WW.Y", 5, two, onset=noon)) == AlertFrom(
        alert="advisory", at=world.utc("2026-01-07T18:00:00")
    )
    # A warning for one school and an advisory for the other: together they are an advisory's
    # share, and the start is the advisory's own, never the warning's.
    assert most(alert(ugcs=one), alert("WS.W", 5, two, onset=noon)) == AT_TEN


def test_a_private_school_by_its_own_alert(model: ServeModel) -> None:
    zones = by_school()
    found = late_of(model, events_of(alert(ugcs=("MOZ008",))), ugcs=zones)
    assert found.schools == {(1, 0): AT_TEN}
    assert not found.districts


def test_an_alert_for_heights_names_only_the_schools_it_reaches(model: ServeModel) -> None:
    high = replace(events_of(alert())[0], elevation=ElevationLimit((Band(low=5000, high=None),)))
    heights = np.zeros(len(world.SCHOOLS))
    heights[[0, 7]] = 6000.0
    found = alerts_from(model, [high], index(), DAYS, MORNING, WINDOW, SHARE, heights, 300.0)
    assert found.districts == {(1, 0): AT_TEN}
    assert found.schools == {(0, 0): AT_TEN}


# The school's own clock ------------------------------------------------------------------------


def in_zone(built: ServeModel, zone: str) -> ServeModel:
    private = built.private
    assert private is not None
    return replace(
        built,
        time_zone=(zone,) * len(built.time_zone),
        private=replace(private, time_zone=(zone,) * len(private.time_zone)),
    )


@pytest.mark.parametrize(
    ("zone", "onset", "day"),
    [
        # 10 AM in New York is 9 AM in Chicago, 8 AM in Denver and 7 AM in Los Angeles.
        ("America/New_York", "2026-01-07T15:00", 0),
        ("America/Chicago", "2026-01-07T15:00", 0),
        ("America/Denver", "2026-01-07T15:00", None),
        ("America/Los_Angeles", "2026-01-07T15:00", None),
        # Arizona keeps standard time: 9:30 AM there.
        ("America/Phoenix", "2026-01-07T16:30", 0),
        # 11:30 PM Wednesday in Los Angeles is 1:30 AM Thursday in Chicago.
        ("America/Los_Angeles", "2026-01-08T07:30", 0),
        ("America/Chicago", "2026-01-08T07:30", None),
        # 9 AM Thursday in New York, 8 in Chicago.
        ("America/New_York", "2026-01-08T14:00", 1),
        ("America/Chicago", "2026-01-08T14:00", None),
    ],
)
def test_each_school_by_its_own_clock(
    model: ServeModel, zone: str, onset: str, day: int | None
) -> None:
    events = events_of(alert(onset=onset, ends="2026-01-10T00:00"))
    found = late_of(in_zone(model, zone), events)
    named = AlertFrom(alert="advisory", at=world.utc(onset))
    assert found.districts == ({} if day is None else {(i, day): named for i in HIT})
    assert found.schools == ({} if day is None else {(i, day): named for i in (0, 1)})


@pytest.mark.parametrize(
    ("day", "onset", "late"),
    [
        # Clocks go forward on Sunday, March 8, 2026: 9 AM is 15:00 UTC before, 14:00 from then.
        (date(2026, 3, 6), "2026-03-06T14:30", False),
        (date(2026, 3, 9), "2026-03-09T13:59", False),
        (date(2026, 3, 9), "2026-03-09T14:00", True),
        (date(2026, 3, 8), "2026-03-08T14:00", True),
        (date(2026, 3, 8), "2026-03-08T13:59", False),
        # 11:30 PM that Monday, and midnight, an hour sooner in UTC than the week before.
        (date(2026, 3, 9), "2026-03-10T04:30", True),
        (date(2026, 3, 9), "2026-03-10T05:00", False),
        # Back on Sunday, November 1, 2026.
        (date(2026, 11, 2), "2026-11-02T14:30", False),
        (date(2026, 11, 2), "2026-11-02T15:00", True),
        (date(2026, 11, 1), "2026-11-02T05:30", True),
    ],
)
def test_the_weeks_the_clocks_change(model: ServeModel, day: date, onset: str, late: bool) -> None:
    item = replace(
        events_of(alert())[0],
        event=replace(
            events_of(alert())[0].event,
            issued=world.utc(onset) - timedelta(hours=20),
            start=world.utc(onset),
            end=None,
        ),
    )
    found = late_of(model, [item], world.utc(onset) - timedelta(hours=10), days=(day,))
    assert found.districts == (
        {(i, 0): AlertFrom(alert="advisory", at=world.utc(onset)) for i in HIT} if late else {}
    )


# The first known start -------------------------------------------------------------------------


def told(*steps: tuple[str, Sequence[dict[str, Any]]]) -> tuple[Memory, list[LiveEvent], datetime]:
    """The memory after a pass at each time, kept between passes as the state store keeps it, with
    the last pass's events to count and its time."""
    state = State()
    counted: list[LiveEvent] = []
    now = MORNING
    memory = Memory(30)
    for at, features in steps:
        now = world.utc(at)
        memory = Memory.from_json(30, state.memory, state.alert_starts)
        feed = feed_of(features, now)
        counted = memory.update(live_events(feed), now, withdrawn(feed.alerts))
        state.memory, state.alert_starts = memory.as_json(), starts_json(memory.starts)
        state = State.from_json(json.loads(json.dumps(state.as_json())))
    return memory, counted, now


def named_after(
    built: ServeModel, *steps: tuple[str, Sequence[dict[str, Any]]]
) -> dict[tuple[int, int], AlertFrom]:
    memory, counted, now = told(*steps)
    return dict(late_of(built, counted, now, starts=memory.starts).districts)


def ats(starts: Starts) -> dict[str, dict[str, datetime | None]]:
    """When each alert starts, by zone, without when that was told and when it is over."""
    return {key: {ugc: start.at for ugc, start in zones.items()} for key, zones in starts.items()}


def test_an_update_of_an_alert_under_way_keeps_the_start(model: ServeModel) -> None:
    """The advisory starts at 10 AM. At noon an update takes its place, for the same zones, with
    noon as the start (as the weather service writes it): it started at 10 AM."""
    steps = [
        ("2026-01-07T11:00:00", [alert()]),
        ("2026-01-07T18:05:00", [under_way("2026-01-07T18:00")]),
        ("2026-01-07T19:05:00", [under_way("2026-01-07T19:00", "EXT")]),
    ]
    for passes in (2, 3):
        assert named_after(model, *steps[:passes]) == {(i, 0): AT_TEN for i in HIT}
    # The events themselves are as they were: only the words know.
    _memory, counted, now = told(*steps)
    assert [item.event.start for item in counted] == [world.utc("2026-01-07T19:00:00")]
    assert late_of(model, counted, now).districts == {}  # with no start known: nothing


def test_an_alert_on_since_the_night_is_never_said_to_start_late(model: ServeModel) -> None:
    """A warning on since Tuesday evening, updated at 10 AM Wednesday for the same zones: the
    update's own time is no start. (Without the memory's start the page would say that the
    warning started at 10 AM.)"""
    night = alert("WS.W", sent="2026-01-06T20:00", onset="2026-01-07T00:00")
    update = under_way("2026-01-07T16:00", code="WS.W")
    memory, counted, now = told(("2026-01-07T11:00:00", [night]), ("2026-01-07T16:05:00", [update]))
    out = alerts_out(model, counted, index(), now, SHARE)
    classes, _private = unit_classes(model, counted, index(), DAYS, now, WINDOW, SHARE)
    assert out.districts == set(HIT)
    assert not classes[list(HIT), 0].any()  # the case: a day with no class and the alert out
    assert late_of(model, counted, now, starts=memory.starts) == NO_ALERTS_FROM


@pytest.mark.parametrize(
    ("onset", "named"),
    [
        ("2026-01-07T20:00", world.utc("2026-01-07T20:00:00")),  # moved to 2 PM
        ("2026-01-07T15:30", world.utc("2026-01-07T15:30:00")),  # moved up to 9:30 AM
        ("2026-01-07T13:00", None),  # up to 7 AM: it counts now
        ("2026-01-08T16:00", None),  # to the next day: no longer this day's
    ],
)
@pytest.mark.parametrize("ugcs", [("MOZ028",), ("MOZ028", "KSZ104")])
def test_a_start_that_moves_while_still_to_come_is_the_new_one(
    model: ServeModel, onset: str, named: datetime | None, ugcs: tuple[str, ...]
) -> None:
    moved = alert(
        action="CON", ugcs=ugcs, sent="2026-01-07T12:00", onset=onset, ends="2026-01-09T00:00"
    )
    found = named_after(model, ("2026-01-07T11:00:00", [alert()]), ("2026-01-07T12:05:00", [moved]))
    assert {found.get((i, 0)) for i in HIT} == {
        None if named is None else AlertFrom(alert="advisory", at=named)
    }
    if onset.startswith("2026-01-08"):
        assert found[1, 1] == AlertFrom(alert="advisory", at=world.utc(onset))


def test_an_alert_that_starts_sooner_than_said_started_then(model: ServeModel) -> None:
    sooner = under_way("2026-01-07T15:20")
    found = named_after(
        model, ("2026-01-07T11:00:00", [alert()]), ("2026-01-07T15:25:00", [sooner])
    )
    at = world.utc("2026-01-07T15:20:00")
    assert found == {(i, 0): AlertFrom(alert="advisory", at=at) for i in HIT}


def test_each_zone_keeps_its_own_start_when_the_office_regroups_them(model: ServeModel) -> None:
    """An update that splits an alert's zones into two messages, or joins them, is another entry of
    the memory; each zone's start goes with the zone."""
    both = alert(ugcs=("MOZ028", "KSZ104"))
    apart = [
        under_way("2026-01-07T18:00", ugcs=("MOZ028",)),
        under_way("2026-01-07T18:00", ugcs=("KSZ104",)),
    ]
    steps = (("2026-01-07T11:00:00", [both]), ("2026-01-07T18:05:00", apart))
    assert named_after(model, *steps) == {(i, 0): AT_TEN for i in (0, *HIT)}
    joined = ("2026-01-07T19:05:00", [under_way("2026-01-07T19:00", ugcs=("KSZ104", "MOZ028"))])
    assert named_after(model, *steps, joined) == {(i, 0): AT_TEN for i in (0, *HIT)}
    # A zone the alert reaches only from noon on: there it starts at noon.
    more = [
        under_way("2026-01-07T18:00"),
        under_way("2026-01-07T18:00", "EXA", ugcs=("KSZ104",)),
    ]
    noon = AlertFrom(alert="advisory", at=world.utc("2026-01-07T18:00:00"))
    found = named_after(
        model, ("2026-01-07T11:00:00", [alert()]), ("2026-01-07T18:05:00", more), joined
    )
    assert found == {(0, 0): noon} | {(i, 0): AT_TEN for i in HIT}


def test_a_start_nobody_saw_is_not_guessed(model: ServeModel) -> None:
    for action in ("CON", "EXT"):
        only = under_way("2026-01-07T16:00", action)
        assert named_after(model, ("2026-01-07T16:05:00", [only])) == {}
        assert late_of(model, events_of(only), TEN) == NO_ALERTS_FROM
    # A new alert in force at once starts when it is sent; so does one in the zones it newly takes.
    for action in ("NEW", "EXA", "EXB"):
        at_once = under_way("2026-01-07T16:12", action)
        at = world.utc("2026-01-07T16:12:00")
        assert named_after(model, ("2026-01-07T16:15:00", [at_once])) == {
            (i, 0): AlertFrom(alert="advisory", at=at) for i in HIT
        }
    # Known to be on from an update, though not since when: a message that takes in Kansas and
    # lists its zone again is no start there.
    wider = under_way("2026-01-07T17:30", "EXB", ugcs=("MOZ028", "KSZ104"))
    since = AlertFrom(alert="advisory", at=world.utc("2026-01-07T17:30:00"))
    steps = [
        ("2026-01-07T16:05:00", [under_way("2026-01-07T16:00")]),
        ("2026-01-07T17:35:00", [wider]),
    ]
    assert named_after(model, *steps) == {(0, 0): since}


def test_a_zone_called_off_and_named_again_starts_anew(model: ServeModel) -> None:
    cancel = alert(action="CAN", sent="2026-01-07T12:00")
    again = under_way("2026-01-07T19:00", "EXA")
    memory, _counted, _now = told(
        ("2026-01-07T11:00:00", [alert(ugcs=("MOZ028", "KSZ104"))]),
        ("2026-01-07T12:05:00", [cancel, alert(ugcs=("KSZ104",))]),
    )
    assert ats(memory.starts) == {"KEAX.WW.Y.0004": {"KSZ104": TEN}}
    # The feed may hold the message that calls it off, or drop the alert without a word (as where
    # it runs out): either way the one that takes the zone in again gives the start.
    at = world.utc("2026-01-07T19:00:00")
    for gone in ([cancel], []):
        steps = [
            ("2026-01-07T11:00:00", [alert()]),
            ("2026-01-07T12:05:00", gone),
            ("2026-01-07T19:05:00", [*gone, again]),
        ]
        assert named_after(model, *steps) == {
            (i, 0): AlertFrom(alert="advisory", at=at) for i in HIT
        }


@pytest.mark.parametrize("action", ["EXA", "EXB"])
def test_a_zone_listed_again_while_the_alert_is_on_there_keeps_its_start(
    model: ServeModel, action: str
) -> None:
    """The office takes in Kansas at noon with a message that lists Missouri's zone again, where the
    alert is on (as one did on Dec 22, 2026, for all six zones of a warning): it starts at noon in
    Kansas alone, however often the message is read."""
    wider = under_way("2026-01-07T18:00", action, ugcs=("MOZ028", "KSZ104"))
    noon = AlertFrom(alert="advisory", at=world.utc("2026-01-07T18:00:00"))
    steps = [
        ("2026-01-07T11:00:00", [alert()]),
        ("2026-01-07T18:05:00", [wider]),
        ("2026-01-07T18:15:00", [wider]),
        # Gone from one reading of the feed, and back with the same message; then updated.
        ("2026-01-07T18:25:00", []),
        ("2026-01-07T18:35:00", [wider]),
        ("2026-01-07T19:05:00", [under_way("2026-01-07T19:00", ugcs=("MOZ028", "KSZ104"))]),
    ]
    for passes in (2, 3, 5, 6):
        assert named_after(model, *steps[:passes]) == {(0, 0): noon} | {(i, 0): AT_TEN for i in HIT}
    # The history read again tells the same.
    history = feed_of([wider, alert()], world.utc("2026-01-07T18:05:00"))
    memory = Memory(30)
    memory.rebuild(list(history.alerts), world.utc("2026-01-07T18:30:00"))
    assert ats(memory.starts) == {
        "KEAX.WW.Y.0004": {"MOZ028": TEN, "KSZ104": world.utc("2026-01-07T18:00:00")}
    }


def test_a_zone_taken_in_again_once_the_alert_had_ended_there_starts_anew(
    model: ServeModel,
) -> None:
    """The advisory ends at noon, and a pass saw it to the end. At 12:20 PM the office puts it back
    in force: it starts then."""
    first = alert(ends="2026-01-07T18:00")
    again = under_way("2026-01-07T18:20", "EXA")
    at = AlertFrom(alert="advisory", at=world.utc("2026-01-07T18:20:00"))
    steps = [("2026-01-07T17:59:00", [first]), ("2026-01-07T18:25:00", [again])]
    assert named_after(model, *steps) == {(i, 0): at for i in HIT}
    history = feed_of([first, again], world.utc("2026-01-07T18:25:00"))
    memory = Memory(30)
    memory.rebuild(list(history.alerts), world.utc("2026-01-07T18:30:00"))
    assert ats(memory.starts) == {"KEAX.WW.Y.0004": {"MOZ028": at.at}}


@pytest.mark.parametrize("action", ["CAN", "UPG"])
def test_a_message_that_calls_a_zone_off_says_nothing_of_a_later_one(
    model: ServeModel, action: str
) -> None:
    """The feed may hold the message that called the alert off for a day or more (one of Dec 23,
    2026, did), while the office has put it back in force: every pass reads both."""
    off = alert(action=action, sent="2026-01-07T12:00")
    steps = [
        ("2026-01-07T11:00:00", [alert()]),
        ("2026-01-07T12:05:00", [off]),
        ("2026-01-07T17:05:00", [off, under_way("2026-01-07T17:00", "EXA")]),
        ("2026-01-07T18:05:00", [off, under_way("2026-01-07T18:00")]),
        ("2026-01-07T19:05:00", [under_way("2026-01-07T19:00"), off]),
    ]
    assert named_after(model, *steps[:2]) == {}
    at = AlertFrom(alert="advisory", at=world.utc("2026-01-07T17:00:00"))
    for passes in (3, 4, 5):
        assert named_after(model, *steps[:passes]) == {(i, 0): at for i in HIT}
    # One newer than all of them calls it off again.
    last = ("2026-01-07T20:05:00", [alert(action=action, sent="2026-01-07T20:00")])
    assert named_after(model, *steps, last) == {}


@pytest.mark.parametrize("off", ["CAN", "UPG", None])
def test_an_older_message_that_outlives_the_one_that_called_it_off(
    model: ServeModel, off: str | None
) -> None:
    """The feed may go on holding a message from before the alert was called off (as for one Iowa
    zone from Dec 22 to 24, 2026), also where the one that did is not in it (``None``: its type is
    ``Cancel``): it is no sign that the alert was on until the office put it back."""
    old = alert(sent="2026-01-07T03:00")
    kept = [] if off is None else [alert(action=off, sent="2026-01-07T12:00")]
    steps = [
        ("2026-01-07T11:00:00", [old, alert(action="CON", sent="2026-01-07T10:00")]),
        ("2026-01-07T12:05:00", [old, *kept]),
        ("2026-01-07T19:05:00", [old, *kept, under_way("2026-01-07T19:00", "EXA")]),
        ("2026-01-07T20:05:00", [old, *kept, under_way("2026-01-07T20:00")]),
    ]
    again = AlertFrom(alert="advisory", at=world.utc("2026-01-07T19:00:00"))
    for passes in (3, 4):
        assert named_after(model, *steps[:passes]) == {(i, 0): again for i in HIT}
    # Put back with an update that says it goes on (as for another zone there): since when is not
    # known, and it is not the start from before.
    assert named_after(model, *steps[:2], steps[3]) == {}


def test_an_alert_about_to_run_out_is_no_longer_named(model: ServeModel) -> None:
    """In its last half hour the message that says so takes the alert's place: no alert is said to
    be out then (``why.alert_out``), so none is named."""
    ending = alert(action="EXP", sent="2026-01-07T21:40", onset="2026-01-07T21:40")
    steps = [("2026-01-07T21:35:00", [alert()]), ("2026-01-07T21:45:00", [ending])]
    assert set(named_after(model, *steps[:1])) == {(i, 0) for i in HIT}
    _memory, counted, now = told(*steps)
    assert not alerts_out(model, counted, index(), now, SHARE).districts
    assert named_after(model, *steps) == {}


def test_an_older_message_still_in_the_feed_moves_no_start(model: ServeModel) -> None:
    """The office moves the start from 10 AM to 2 PM and the feed goes on holding the message with
    10 AM, also once the alert is on and its newest form gives only its own time."""
    first, moved = alert(), alert(action="CON", sent="2026-01-07T13:00", onset="2026-01-07T20:00")
    on = under_way("2026-01-07T20:12")
    steps = [
        ("2026-01-07T11:00:00", [first]),
        ("2026-01-07T13:05:00", [moved, first]),
        ("2026-01-07T19:05:00", [first, moved]),
        ("2026-01-07T20:15:00", [on, first]),
        ("2026-01-07T21:15:00", [first, on]),
    ]
    two = AlertFrom(alert="advisory", at=world.utc("2026-01-07T20:00:00"))
    for passes in range(2, len(steps) + 1):
        assert named_after(model, *steps[:passes]) == {(i, 0): two for i in HIT}


def test_a_memory_rebuilt_from_the_history_knows_the_starts() -> None:
    history = feed_of(
        [
            under_way("2026-01-07T18:00"),
            alert(),
            alert("WS.W", 9, sent="2026-01-06T20:00", onset="2026-01-07T00:00"),
            under_way("2026-01-07T17:00", code="WS.W", etn=9),
        ],
        TEN,
    )
    memory = Memory(30)
    memory.rebuild(list(history.alerts), world.utc("2026-01-07T18:30:00"))
    assert ats(memory.starts) == {
        "KEAX.WW.Y.0004": {"MOZ028": TEN},
        "KEAX.WS.W.0009": {"MOZ028": world.utc("2026-01-07T00:00:00")},
    }


def test_the_starts_go_when_their_alert_does_and_read_back_as_kept() -> None:
    memory, _counted, _now = told(("2026-01-07T11:00:00", [alert(ugcs=("MOZ028", "KSZ104"))]))
    kept = starts_json(memory.starts)
    at, told_at = "2026-01-07T16:00:00+00:00", "2026-01-07T09:00:00+00:00"
    ends = "2026-01-07T22:00:00+00:00"
    assert kept == {"KEAX.WW.Y.0004": [[at, told_at, ends, ["KSZ104", "MOZ028"]]]}
    assert starts_from_json(kept) == memory.starts
    # One with no end, one whose start nobody saw, and messages of one moment whose ends differ.
    apart = events_of(
        alert(ends=None),
        alert(ugcs=("KSZ104",)),
        alert(ugcs=("UTZ105",), ends="2026-01-07T21:00"),
        under_way("2026-01-07T09:00", ugcs=("UTZ106",)),
    )
    told_apart = json.loads(json.dumps(starts_json(first_starts(apart))))
    assert len(told_apart["KEAX.WW.Y.0004"]) == 4
    assert starts_from_json(told_apart) == first_starts(apart)
    memory.update([], world.utc("2026-01-08T16:59:00"))
    assert memory.starts
    memory.update([], world.utc("2026-01-08T17:01:00"))  # 30 hours after it was last seen
    assert (memory.seen, memory.starts) == ({}, {})
    # What does not read is left out, and fails no pass.
    spoiled = {
        "A": "text",
        "B": [
            ["no time", at, at, ["MOZ028"]],
            [at[:19], at, at, ["MOZ028"]],
            [at, at, at[:19], ["MOZ028"]],
            [at, at, "no time", ["MOZ028"]],
            [at, at, ["MOZ028"]],
            [at, at],
            at,
            None,
            [1, 2, 3, 4],
            [at, at, at, ["MOZ028"], "no time"],
            [at, at, at, ["MOZ028"], told_at[:19]],
            [at, at, at, ["MOZ028"], 5],
        ],
        "C": [[at, at, at, "MOZ028"]],
        "D": {at: ["MOZ028"]},
        "E": [[at, at, None, ["MOZ028"]]],
        "F": [[at, at, at, ["MOZ028"]]],
        "G": [[None, at, at, ["MOZ028"]]],
        "H": [[at, at, None, ["MOZ028"], told_at]],
    }
    assert starts_from_json(spoiled) == {
        "E": {"MOZ028": Start(TEN, TEN, None)},
        "F": {"MOZ028": Start(TEN, TEN, TEN)},
        "G": {"MOZ028": Start(None, TEN, TEN)},
        "H": {"MOZ028": Start(TEN, TEN, None, world.utc("2026-01-07T09:00:00"))},
    }


def test_a_state_from_before_the_starts_were_kept_reads_and_says_what_it_can() -> None:
    memory, _counted, _now = told(("2026-01-07T11:00:00", [alert()]))
    old = State(memory=memory.as_json()).as_json()
    assert "alert_starts" not in old  # and a state with none keeps the form it had
    state = State.from_json(old)
    assert ats(Memory.from_json(30, state.memory, state.alert_starts).starts) == {
        "KEAX.WW.Y.0004": {"MOZ028": TEN}
    }
    late, _counted, _now = told(("2026-01-07T18:05:00", [under_way("2026-01-07T18:00")]))
    assert ats(Memory.from_json(30, late.as_json()).starts) == {"KEAX.WW.Y.0004": {"MOZ028": None}}
    assert State.from_json({"alert_starts": ["not", "a", "table"]}).alert_starts == {}


def test_the_starts_touch_neither_the_events_nor_the_digests() -> None:
    """The memory counts, keeps and digests the same with its starts and without: only
    :attr:`Memory.starts` knows them. (What it counts changes for one thing alone, a start moved
    later before it came: ``test_alert_over.py``.)"""
    steps: list[tuple[str, list[dict[str, Any]]]] = [
        ("2026-01-07T11:00:00", [alert(), alert("WS.W", 9, ("KSZ104",))]),
        ("2026-01-07T18:05:00", [under_way("2026-01-07T18:00"), alert(action="CAN", etn=9)]),
        ("2026-01-07T19:05:00", [under_way("2026-01-07T19:00", ugcs=("MOZ028", "KSZ104"))]),
        ("2026-01-07T21:05:00", []),
    ]
    with_starts, bare = Memory(30), Memory(30)
    for at, features in steps:
        now = world.utc(at)
        feed = feed_of(features, now)
        events, taken = live_events(feed), withdrawn(feed.alerts)
        before = (alerts_digest(events), memory_digest(events, taken))
        bare.starts = {
            "KEAX.WW.Y.0004": {"MOZ028": Start(MORNING, MORNING, MORNING)}
        }  # nonsense, though no later start: it must not matter
        assert with_starts.update(events, now, taken) == bare.update(events, now, taken)
        assert with_starts.as_json() == bare.as_json()
        assert before == (alerts_digest(events), memory_digest(events, taken))
        assert not any("first" in item or "starts" in item for item in with_starts.as_json())
    assert ats(first_starts(events_of(alert()))) == {"KEAX.WW.Y.0004": {"MOZ028": TEN}}


# The file ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("which", ["model", "classed"])
def test_the_file_with_the_field_differs_in_the_field_alone(
    which: str, request: pytest.FixtureRequest
) -> None:
    built: ServeModel = request.getfixturevalue(which)
    # Missouri from 10 AM; Utah in force since the night, so it has a class and no such words.
    events = events_of(
        alert(), alert("WS.W", 9, ("UTZ105",), sent="2026-01-06T20:00", onset="2026-01-07T00:00")
    )
    late = late_of(built, events)
    assert set(late.districts) == {(i, 0) for i in HIT}
    plain, found = file_of(built, events), file_of(built, events, alert_from=late)
    for entry, before in zip(found.districts, plain.districts, strict=True):
        for d, (day, was) in enumerate(zip(entry.days, before.days, strict=True)):
            assert isinstance(day, Forecast)
            assert isinstance(was, Forecast)
            assert day.why.alert_from == late.districts.get((entry.district, d))
            assert day.why.alert_out == was.why.alert_out
            assert day.model_copy(update={"why": was.why}) == was
            assert day.why.model_copy(update={"alert_from": None}) == was.why
    for i, school in enumerate(found.schools):
        for d, day in enumerate(found.outlook_of(school)):
            assert isinstance(day, Forecast)
            assert day.why.alert_from == late.schools.get((i, d))
    # The bytes: the field taken away, by the file's own reader, by the goldens' helper and as
    # text, gives the file made without it.
    data, bare = found.to_json_bytes(), plain.to_json_bytes()
    assert PredictionsFile.from_json_bytes(data) == found
    assert without_alert_from(found).to_json_bytes() == bare
    assert without_alert_from(plain) is plain
    assert without_alert_over(found) is found
    assert (world.says_alert_from(data), world.says_alert_from(bare)) == (True, False)
    assert world.before_alert_out(data) == world.before_alert_out(bare)
    assert [cli.ALERT_FROM.sub(b"", day) for day in days_of(found)] == days_of(plain)
    named = b'"alert_from":{"alert":"advisory","at":"2026-01-07T16:00:00Z"},"alert_out":true,'
    assert data.count(named) == len(HIT) + len({d for d in found.outlooks if named_in(d)})


def named_in(day: object) -> bool:
    return isinstance(day, Forecast) and day.why.alert_from is not None


def days_of(made: PredictionsFile) -> list[bytes]:
    return [
        day.to_json_bytes()
        for entry in (
            *(e.days for e in made.districts),
            *(made.outlook_of(s) for s in made.schools),
        )
        for day in entry
    ]


def test_a_day_off_has_no_words_and_the_day_after_one_keeps_them(model: ServeModel) -> None:
    """An alert from 10 AM on a Saturday: there is no school, so there is nothing to say. The day
    after a closing says it, and its chance is the one it had."""
    saturday = replace(
        events_of(alert())[0],
        event=replace(
            events_of(alert())[0].event,
            issued=world.utc("2026-01-09T12:00:00"),
            start=world.utc("2026-01-10T16:00:00"),
            end=None,
        ),
    )
    now = world.utc("2026-01-09T14:00:00")
    days = (date(2026, 1, 9), date(2026, 1, 10))
    late = late_of(model, [saturday], now, days=days)
    assert {d for _i, d in late.districts} == {1}  # it starts on Saturday
    classes, private = unit_classes(model, [saturday], index(), days, now, WINDOW, SHARE)
    made = forecast_file(
        model, classes, days, now, closed_on=lambda _d: None, last=None, private_classes=private,
        alert_out=alerts_out(model, [saturday], index(), now, SHARE), alert_from=late,
    )  # fmt: skip
    assert {entry.days[1].state for entry in made.districts} == {"no_threat"}
    assert not world.says_alert_from(made.to_json_bytes())

    events = events_of(alert())
    late = late_of(model, events)
    closed = frozenset(HIT)

    def after(**kwargs: Any) -> PredictionsFile:
        classes, private = unit_classes(model, events, index(), DAYS, MORNING, WINDOW, SHARE)
        return forecast_file(
            model, classes, DAYS, MORNING, closed_on=lambda _d: closed, last=None,
            private_classes=private,
            alert_out=alerts_out(model, events, index(), MORNING, SHARE), **kwargs,
        )  # fmt: skip

    said = after(alert_from=late)
    assert world.says_alert_from(said.to_json_bytes())
    assert without_alert_from(said) == after()


def test_every_day_with_no_class_takes_the_words_whatever_its_steps() -> None:
    """The base may be the district's own record, the state's record of the day after a closing or
    one lent by another state; the day may be said open, or raised by the forecast's snow: the
    words are the same, and nothing else is another. (The test version moves only days with a
    class.)"""

    def said(cell: serve._Cell, situation: Situation, **kwargs: Any) -> Forecast:
        def day(late: AlertFrom | None) -> Forecast:
            return serve._forecast(
                cell, situation, DAYS[0], None, MORNING, alert_out=True, alert_from=late, **kwargs
            )

        assert day(AT_TEN).model_copy(update={"why": day(None).why}) == day(None)
        assert day(AT_TEN).why.model_copy(update={"alert_from": None}) == day(None).why
        return day(AT_TEN)

    def cell(**kwargs: Any) -> serve._Cell:
        parts: dict[str, Any] = {
            "p": 0.41, "q": 0.1, "own": False, "scope": "state", "counted": quiet,
            "live": False, "records": {}, "of": "districts",
        }  # fmt: skip
        return serve._Cell(**{**parts, **kwargs})

    quiet, day_after = Situation(WeatherClass.NONE), Situation(WeatherClass.NONE, after=True)
    snow_line = SnowTotalReason(kind="snow_total", points=9, low=2.0, high=4.0, overnight=True,
                                against="none")  # fmt: skip
    raised = Moved(p_no_school=0.5, p_delay=0.1, reasons=(snow_line,))
    for made in (
        said(cell(), quiet),
        said(cell(own=True), quiet),
        said(cell(after="MO", counted=day_after), day_after),
        said(cell(after="MO", counted=day_after, lent=True), day_after),
        said(cell(), quiet, said_open=True),
        said(cell(), quiet, adjusted=raised),
    ):
        assert (made.why.alert_out, made.why.alert_from) == (True, AT_TEN)
    # A day whose class counts, or one no alert is out for, never says it.
    snow = Situation(WeatherClass.SNOW_WARNING)
    counted = serve._forecast(
        cell(counted=snow, classed=True), snow, DAYS[0], None, MORNING, alert_from=AT_TEN
    )
    none = serve._forecast(cell(), quiet, DAYS[0], None, MORNING, alert_from=AT_TEN)
    assert (counted.why.alert_from, none.why.alert_from) == (None, None)


def test_the_schema_refuses_a_late_alert_that_is_not_out() -> None:
    bare: tuple[Any, ...] = (
        PooledBase(kind="pooled", points=1, scope="state"),
        SimilarDaysBase(kind="similar_days", points=1),
        StateRecordBase(kind="state_record", points=32, state="MO"),
    )
    for base in bare:
        assert Why(base=base, alert_out=True, alert_from=AT_TEN).alert_from == AT_TEN
        with pytest.raises(ValueError, match="starts too late"):
            Why(base=base, alert_from=AT_TEN)
    named = ClassBase(kind="class", points=45, alert="winter_storm_warning")
    for over in (False, True):
        with pytest.raises(ValueError, match="starts too late"):
            Why(base=named, alert_from=AT_TEN, alert_over=over)
    with pytest.raises(ValueError, match="alert out"):
        Why(base=named, alert_from=AT_TEN, alert_out=True)
    with pytest.raises(ValueError, match="alert"):
        AlertFrom(alert="tropical", at=TEN)  # type: ignore[arg-type]


def test_the_file_refuses_a_start_on_another_day_or_one_that_counts(model: ServeModel) -> None:
    events = events_of(alert())
    good = file_of(model, events, alert_from=late_of(model, events)).to_json_bytes()
    at = b'"at":"2026-01-07T16:00:00Z"'
    for onset, why in (
        (b'"at":"2026-01-07T14:59:00Z"', "counts for the day"),
        (b'"at":"2026-01-08T06:00:00Z"', "starts on another day"),
        (b'"at":"2026-01-07T05:59:00Z"', "starts on another day"),
    ):
        with pytest.raises(ValueError, match=why):
            PredictionsFile.from_json_bytes(good.replace(at, onset))
    # The private schools' days are held to their own zone the same way.
    document = json.loads(good)
    for entry in document["districts"]:
        for day in entry["days"]:
            day["why"].pop("alert_from", None)
    text = json.dumps(document, sort_keys=True, separators=(",", ":")).encode()
    assert world.says_alert_from(text)
    with pytest.raises(ValueError, match="starts on another day"):
        PredictionsFile.from_json_bytes(text.replace(at, b'"at":"2026-01-08T06:00:00Z"'))
    assert world.says_alert_from(good.replace(at, b'"at":"2026-01-07T15:00:00Z"'))


# The pass ----------------------------------------------------------------------------------------


class Clock:
    """A pass's clock and feed, moved by the test."""

    def __init__(self, features: Sequence[dict[str, Any]], now: datetime) -> None:
        self.features, self.now = features, now

    def feed(self) -> tuple[ActiveFeed, bool]:
        return feed_of(self.features, self.now - timedelta(minutes=2)), True


def running(clock: Clock) -> tuple[cli.Pass, MemoryHost]:
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    run.alerts = clock.feed
    run.now = lambda: clock.now
    return run, host


def words(host: MemoryHost) -> tuple[dict[str, Any], dict[tuple[str, int], Any]]:
    """The published file with the field taken out of every day, and the districts' values of it."""
    found: dict[str, Any] = json.loads(host.files[KEY])
    found.pop("generated_at")
    named = {
        (world.DISTRICTS[entry["district"]], d): said
        for entry in found["districts"]
        for d, day in enumerate(entry["days"])
        if (said := day["why"].pop("alert_from", None)) is not None
    }
    for outlook in found["outlooks"]:
        outlook["why"].pop("alert_from", None)
    return found, named


def test_passes_name_the_alert_from_its_first_message_to_its_end(capsys: Any) -> None:
    """A pass before the start, one after an update at noon that gives noon as the start, and one
    after the end: the same start as long as the alert is out, and not one chance moves."""
    clock = Clock([alert()], world.utc("2026-01-07T11:00:00"))
    run, host = running(clock)
    assert cli.one_pass(run) == 0
    before, named = words(host)
    missouri = ("2900001", "2900002", "2900003")
    ten = {"alert": "advisory", "at": "2026-01-07T16:00:00Z"}
    assert named == {(leaid, 0): ten for leaid in missouri}
    line = "predict: late alert: 3 district-days and 2 private school days name an alert"
    assert line in capsys.readouterr().out
    sent = "2026-01-07T09:00:00+00:00"
    ends = "2026-01-07T22:00:00+00:00"
    kept = {"KEAX.WW.Y.0004": [["2026-01-07T16:00:00+00:00", sent, ends, ["MOZ028"]]]}
    assert run.state.alert_starts == kept
    run.state = State.from_json(json.loads(json.dumps(run.state.as_json())))
    clock.features = [under_way("2026-01-07T18:00")]
    clock.now = world.utc("2026-01-07T18:05:00")
    assert cli.one_pass(run) == 0
    after, still = words(host)
    assert still == named
    chances = [[day.get("p_no_school") for day in entry["days"]] for entry in before["districts"]]
    assert [
        [day.get("p_no_school") for day in entry["days"]] for entry in after["districts"]
    ] == chances
    clock.features, clock.now = [], world.utc("2026-01-07T22:01:00")
    capsys.readouterr()
    assert cli.one_pass(run) == 0
    assert words(host)[1] == {}
    assert "late alert:" not in capsys.readouterr().out


@pytest.mark.parametrize("action", ["EXT", "EXA", "EXB"])
def test_passes_never_say_that_a_warning_on_since_the_night_starts_late(action: str) -> None:
    """A warning from 2 AM to 6 PM, updated at 9:30 AM; at 11:30 AM one message puts it longer, over
    the zone it is on in and one more. Missouri's day says an alert is out and names none."""
    zones = ("MOZ028", "KSZ104")
    night = alert(
        "WS.W", sent="2026-01-06T20:00", onset="2026-01-07T08:00", ends="2026-01-08T00:00"
    )
    update = under_way("2026-01-07T15:30", code="WS.W", ends="2026-01-08T00:00")
    wider = under_way("2026-01-07T17:30", action, code="WS.W", ugcs=zones, ends="2026-01-08T00:00")
    clock = Clock([night], world.utc("2026-01-07T11:00:00"))
    run, host = running(clock)
    assert cli.one_pass(run) == 0
    late = {("2000004", 0): {"alert": "winter_storm_warning", "at": "2026-01-07T17:30:00Z"}}
    for now, feature, named in (
        ("2026-01-07T15:35:00", update, {}),
        ("2026-01-07T17:35:00", wider, {} if action == "EXT" else late),
        ("2026-01-07T19:35:00", wider, {} if action == "EXT" else late),
    ):
        clock.features, clock.now = [feature], world.utc(now)
        assert cli.one_pass(run) == 0
        found, said = words(host)
        assert said == named
        missouri = [e for e in found["districts"] if world.DISTRICTS[e["district"]][:2] == "29"]
        assert missouri
        assert all(entry["days"][0]["why"].get("alert_out") is True for entry in missouri)


def test_the_words_change_neither_the_memory_nor_when_a_pass_runs() -> None:
    clock = Clock([alert()], world.utc("2026-01-07T11:00:00"))
    run, _host = running(clock)
    assert cli.one_pass(run) == 0
    clock.features = [under_way("2026-01-07T18:00")]
    clock.now = world.utc("2026-01-07T18:05:00")
    kept = Memory.from_json(world.CONFIG.weather.memory_hours, run.state.memory)
    feed, _changed = clock.feed()
    kept.update(live_events(feed), clock.now, withdrawn(feed.alerts))
    assert cli.one_pass(run) == 0
    assert run.state.memory == kept.as_json()
    assert run.state.alerts_digest == alerts_digest(live_events(feed))


# The size --------------------------------------------------------------------------------------


def both(classed: ServeModel) -> tuple[list[LiveEvent], AlertsFrom, AlertsOver]:
    """A day in Missouri with a late alert, and one in Kansas whose warning is over."""
    gone = events_of(
        alert("WS.W", 9, ("KSZ104",), sent="2026-01-06T20:00", onset="2026-01-07T00:00",
              ends="2026-01-07T10:00")
    )  # fmt: skip
    events = [*events_of(alert()), *gone]
    classes, private = unit_classes(classed, events, index(), DAYS, MORNING, WINDOW, SHARE)
    over = serve.alerts_over(
        classed, events, index(), DAYS, MORNING, WINDOW, SHARE, classes, private
    )
    assert over.districts == {(0, 0)}
    return events, late_of(classed, events), over


def test_the_words_never_cost_the_file_anything_else(
    classed: ServeModel, capsys: pytest.CaptureFixture[str]
) -> None:
    events, late, over = both(classed)
    plain = file_of(classed, events)
    flagged = file_of(classed, events, alert_over=over)
    found = file_of(classed, events, alert_over=over, alert_from=late)
    bare, some, data = (made.to_json_bytes() for made in (plain, flagged, found))
    assert len(bare) < len(some) < len(data)
    tried: list[serve.Fit] = []

    def make(fit: serve.Fit, _nights: Any) -> PredictionsFile:
        tried.append(fit)
        return found

    def lighter(made: PredictionsFile) -> PredictionsFile | None:
        """As the pass's own (``cli._pass_file``)."""
        thin = without_alert_from(made)
        thin = without_alert_over(made) if thin is made else thin
        return None if thin is made else thin

    def fitted(raw: int, give: Callable[..., PredictionsFile] = make) -> bytes:
        tried.clear()
        limited = world.CONFIG.serve.model_copy(update={"budget_raw_bytes": raw})
        _made, written, _size, _withheld = cli.fitted(give, limited, NO_NIGHTS, lighter=lighter)
        return written

    assert fitted(len(data)) == data
    assert capsys.readouterr().err == ""
    # No room: the same fit with no late alert named, and what is over still said to be.
    for room in (len(data) - 1, len(some)):
        assert fitted(room) == some
        assert tried == [serve.Fit.WHOLE]
        said = capsys.readouterr().err
        assert "with the late alerts named; published it with none named\n" in said
    for room in (len(some) - 1, len(bare)):
        assert fitted(room) == bare
        assert tried == [serve.Fit.WHOLE]
        said = capsys.readouterr().err
        assert "published it with none named and none said to be over\n" in said
    with pytest.raises(Exception, match="size"):
        fitted(len(bare) - 1)
    assert tried == [fit for fit in serve.Fit if fit is not serve.Fit.NO_NIGHTS]


def test_the_pass_s_own_file_gives_up_the_words_first(capsys: pytest.CaptureFixture[str]) -> None:
    """The whole pass with room for one byte less than its file: the same file with no late alert
    named goes up, and the log says why."""

    def published(raw: int | None) -> bytes:
        clock = Clock([alert()], MORNING)
        run, host = running(clock)
        if raw is not None:
            serving = run.config.serve.model_copy(update={"budget_raw_bytes": raw})
            run.config = run.config.model_copy(update={"serve": serving})
        assert cli.one_pass(run) == 0
        return host.files[KEY]

    whole = published(None)
    assert world.says_alert_from(whole)
    capsys.readouterr()
    thin = published(len(whole) - 1)
    assert thin == without_alert_from(PredictionsFile.from_json_bytes(whole)).to_json_bytes()
    said = capsys.readouterr()
    assert "published it with none named" in said.err
    assert "late alert:" not in said.out


def test_the_words_never_overflow_the_private_schools_table(
    classed: ServeModel, monkeypatch: pytest.MonkeyPatch
) -> None:
    events, late, over = both(classed)
    # One school's days alone say each: its outlooks part from its neighbor's.
    one = AlertsFrom(late.districts, {(0, 0): AT_TEN})
    apart = AlertsOver(over.districts, over.schools | {(1, 0)})
    gone = file_of(classed, events, alert_over=over)
    plain = file_of(classed, events)
    assert gone.schools == plain.schools  # no private school's alert is over
    named = file_of(classed, events, alert_over=over, alert_from=one)
    assert len(named.outlooks) == len(plain.outlooks) + 1
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(plain.outlooks))
    held = file_of(classed, events, alert_over=over, alert_from=one)
    assert (held.schools, held.outlooks) == (plain.schools, plain.outlooks)
    assert held.districts == named.districts  # the districts' days still say both
    assert file_of(classed, events, alert_over=apart, alert_from=one).schools == plain.schools
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(plain.outlooks) - 1)
    for kwargs in ({"alert_from": one}, {"alert_over": apart, "alert_from": one}, {}):
        with pytest.raises(TableError):
            file_of(classed, events, **kwargs)


def test_the_projection_of_the_test_version_s_file_leaves_the_words_out(model: ServeModel) -> None:
    events = events_of(alert())
    data = file_of(model, events, alert_from=late_of(model, events)).to_json_bytes()
    gone = sum(map(len, cli.ALERT_FROM.findall(data)))
    days = [day for day in days_of(PredictionsFile.from_json_bytes(data)) if b"alert_from" in day]
    assert gone >= 60 * len(HIT)
    assert all(len(cli.ALERT_FROM.findall(day)) == 1 for day in days)
    assert len(cli.ALERT_FROM.sub(b"", data)) == len(data) - gone
    assert re.search(rb"alert_from", cli.ALERT_FROM.sub(b"", data)) is None
    assert datetime.fromisoformat("2026-01-07T16:00:00Z") == TEN.astimezone(UTC)

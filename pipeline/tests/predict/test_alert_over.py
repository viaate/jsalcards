"""``why.alert_over`` (docs/predict.md, "The alert is over"): a day whose alert class comes only
from alerts that ran out or were called off says so, and nothing else in the file moves.
SYNTHETIC alerts, districts and schools (:mod:`predict.world`)."""

import json
from collections.abc import Callable, Sequence
from dataclasses import replace
from datetime import date, datetime, time, timedelta
from typing import Any, Final

import pytest

from predict import world
from predict.test_publish import MemoryHost, make_pass
from snowlight.predict import cli, serve
from snowlight.predict.alerts_live import (
    LiveEvent,
    Memory,
    UgcIndex,
    live_events,
    memory_digest,
    running_out,
    starts_json,
    withdrawn,
)
from snowlight.predict.anchor_labels import serving_anchor
from snowlight.predict.night_serve import NO_NIGHTS
from snowlight.predict.serve import (
    NO_ALERTS_OVER,
    AlertsOver,
    ServeModel,
    TableError,
    alerts_out,
    alerts_over,
    build_model,
    forecast_file,
    standing_at,
    unit_classes,
)
from snowlight.predict.situations import Situation, WeatherClass, Window
from snowlight.schemas.predictions import (
    AlertBase,
    ClassBase,
    Forecast,
    PooledBase,
    PredictionsFile,
    SimilarDaysBase,
    StateRecordBase,
    TrialReason,
    Why,
    without_alert_over,
    without_trial,
)
from snowlight.sources.nws.alerts import ActiveFeed, parse_active
from snowlight.sources.nws.elevation import Band, ElevationLimit

WINDOW: Final = Window(time(18), time(9), 21)
SHARE: Final = 0.5
KEY: Final = "v1/predictions/latest.json"
FLAG: Final = b'"alert_over":true,'
DAYS: Final = (date(2026, 1, 7), date(2026, 1, 8))
MORNING: Final = world.utc("2026-01-07T11:00:00")  # 5 AM Wednesday Jan 7 in Chicago


def warning(  # noqa: PLR0913 - one alert's code, zones and times
    code: str = "WS.W",
    etn: int = 4,
    ugcs: tuple[str, ...] = ("MOZ028",),
    *,
    sent: str = "2026-01-06T20:00:00+00:00",
    onset: str = "2026-01-07T00:00:00+00:00",
    ends: str = "2026-01-07T18:00:00+00:00",
) -> dict[str, Any]:
    """One alert of the Kansas City office, by default a winter storm warning from 6 PM the
    evening before to noon."""
    return world.feature(
        f"/O.NEW.KEAX.{code}.{etn:04d}.260107T0000Z-260107T1800Z/",
        ugcs,
        sent=sent,
        onset=onset,
        ends=ends,
    )


def expiring(  # noqa: PLR0913 - one message's code, zones and times
    code: str = "WS.W",
    etn: int = 4,
    ugcs: tuple[str, ...] = ("MOZ028",),
    *,
    sent: str = "2026-01-07T10:44:00+00:00",
    ends: str = "2026-01-07T11:00:00+00:00",
    message_type: str = "Update",
) -> dict[str, Any]:
    """The message that an alert is about to run out (``EXP``), as the active feed holds it: its own
    time as the start, the alert's end, and no begin in its VTEC."""
    return world.feature(
        f"/O.EXP.KEAX.{code}.{etn:04d}.000000T0000Z-260107T1100Z/",
        ugcs,
        sent=sent,
        onset=sent,
        ends=ends,
        message_type=message_type,
    )


def feed_of(features: Sequence[dict[str, Any]], updated: datetime) -> ActiveFeed:
    return parse_active(world.feed_bytes(list(features), updated.isoformat()))


def events_of(*features: dict[str, Any]) -> list[LiveEvent]:
    return live_events(feed_of(features, MORNING))


def index() -> UgcIndex:
    lon, lat = world.lon_lat()
    return UgcIndex.build(lon, lat, world.ugc_areas())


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


def over_of(built: ServeModel, events: Sequence[LiveEvent], now: datetime = MORNING) -> AlertsOver:
    classes, private = unit_classes(built, events, index(), DAYS, now, WINDOW, SHARE)
    return alerts_over(built, events, index(), DAYS, now, WINDOW, SHARE, classes, private)


def ended(item: LiveEvent, at: datetime) -> LiveEvent:
    """An alert the memory kept after it left the feed: it ends when it was last seen."""
    return replace(item, event=replace(item.event, end=at))


HIT: Final = frozenset({(1, 0), (2, 0), (3, 0)})
"""The districts the Kansas City zone reaches, on the first day."""


def test_an_alert_in_force_or_to_come_is_not_over(model: ServeModel) -> None:
    assert over_of(model, events_of(warning())) == NO_ALERTS_OVER
    to_come = warning(onset="2026-01-07T13:00:00+00:00", sent="2026-01-07T10:00:00+00:00")
    assert over_of(model, events_of(to_come)) == NO_ALERTS_OVER
    # With no end the alert goes on ("until further notice").
    kept = events_of(warning())[0]
    endless = replace(kept, event=replace(kept.event, end=None))
    assert over_of(model, [endless]) == NO_ALERTS_OVER
    assert over_of(model, []) == NO_ALERTS_OVER


def test_an_alert_that_ran_out_or_was_called_off_is_over(model: ServeModel) -> None:
    ran_out = events_of(warning(ends="2026-01-07T09:00:00+00:00"))
    assert over_of(model, ran_out).districts == HIT
    # Its last minute is still in force; the moment it ends, it is over.
    end = world.utc("2026-01-07T09:00:00")
    assert over_of(model, ran_out, end - timedelta(minutes=1)) == NO_ALERTS_OVER
    assert over_of(model, ran_out, end).districts == HIT
    # Called off: the memory ends it when a pass last saw it, though it was to run to noon.
    memory = Memory(30)
    memory.update(events_of(warning()), world.utc("2026-01-07T08:00:00"))
    counted = memory.update([], world.utc("2026-01-07T08:10:00"))
    assert over_of(model, counted).districts == HIT
    # A memory rebuilt at this very pass ends what the feed no longer holds now, not later.
    rebuilt = Memory(30)
    rebuilt.rebuild(list(feed_of([warning()], MORNING).alerts), MORNING)
    assert over_of(model, rebuilt.update([], MORNING)).districts == HIT


@pytest.mark.parametrize(
    ("also", "over"),
    [
        (("BZ.W", 7), False),  # upgraded: the stronger alert counts, and is in force
        (("WS.W", 8), False),  # a second one of the same class still runs
        (("WW.Y", 9), True),  # a weaker one runs: the class's own alert is over
    ],
)
def test_another_alert_of_the_day(model: ServeModel, also: tuple[str, int], over: bool) -> None:
    gone = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    events = [gone, *events_of(warning(*also))]
    assert over_of(model, events).districts == (HIT if over else frozenset())


def test_a_class_two_zones_give_together_is_over_with_the_half_that_matters(
    model: ServeModel,
) -> None:
    # An alert over one zone and still out in the other: each district by its own schools.
    missouri = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    kansas = events_of(warning(etn=5, ugcs=("KSZ104",)))
    found = over_of(model, [missouri, *kansas]).districts
    standing, _private = unit_classes(model, kansas, index(), DAYS, MORNING, WINDOW, SHARE)
    served, _private = unit_classes(
        model, [missouri, *kansas], index(), DAYS, MORNING, WINDOW, SHARE
    )
    assert found == {(i, 0) for i in range(5) if standing[i, 0] < served[i, 0]}
    assert found


def test_an_alert_still_running_is_not_over_for_the_day_it_began_in(model: ServeModel) -> None:
    """The warning is on from 6 PM Tuesday to 6 PM Wednesday. At 10 AM an update names the Missouri
    zone alone and, as every update of an alert that has begun, gives its own time as the start,
    which is past the morning's hours: Wednesday's class comes from the warning's first form, and
    it is still out there. Where the update dropped the zone, it is over."""
    late: Final = "2026-01-08T00:00:00+00:00"
    memory = Memory(30)
    memory.update(events_of(warning(ugcs=("MOZ028", "KSZ104"), ends=late)), MORNING)
    noon = world.utc("2026-01-07T18:00:00")
    update = warning(sent="2026-01-07T16:00:00+00:00", onset="2026-01-07T16:00:00+00:00", ends=late)
    counted = memory.update(events_of(update), noon)
    assert [item.event.start.hour for item in counted] == [16, 0]
    classes, _private = unit_classes(model, counted, index(), DAYS, noon, WINDOW, SHARE)
    alone, _private = unit_classes(model, counted[:1], index(), DAYS, noon, WINDOW, SHARE)
    assert not alone[:, 0].any()  # the update's own hours miss the morning
    first, _private = unit_classes(
        model, events_of(warning(ends=late)), index(), DAYS, noon, WINDOW, SHARE
    )
    over = over_of(model, counted, noon).districts
    assert over == {(i, 0) for i in range(5) if first[i, 0] < classes[i, 0]}
    assert over
    assert not over & HIT
    # Moved to start later the same day, with other zones, and still to come: a warning is out for
    # the day, though its new hours miss the morning, so its words do not say it is over.
    moved = warning(ugcs=("MOZ028", "UTZ105"), onset="2026-01-07T20:00:00+00:00", ends=late)
    counted = memory.update(events_of(moved), noon)
    alone, _private = unit_classes(model, events_of(moved), index(), DAYS, noon, WINDOW, SHARE)
    assert not alone[[1, 2, 3], 0].any()
    assert not over_of(model, counted, noon).districts & HIT


def message(
    action: str, ugcs: tuple[str, ...], sent: str, onset: str, ends: str = "2026-01-09T00:00"
) -> dict[str, Any]:
    """One message of the warning, its times in UTC; one sent once it is on gives its own time as
    the start."""
    made = warning(
        ugcs=ugcs, sent=f"{sent}:00+00:00", onset=f"{onset}:00+00:00", ends=f"{ends}:00+00:00"
    )
    made["properties"]["messageType"] = "Alert" if action == "NEW" else "Update"
    made["properties"]["parameters"]["VTEC"] = [
        f"/O.{action}.KEAX.WS.W.0004.260107T0000Z-260109T0000Z/"
    ]
    return made


BOTH: Final = ("MOZ028", "KSZ104")
MO: Final = ("MOZ028",)
KS: Final = ("KSZ104",)

FIRST: Final = message("NEW", BOTH, "2026-01-05T20:00", "2026-01-07T09:00")
"""A warning for two zones from 3 AM Wednesday."""


@pytest.mark.parametrize("rebuilt", [False, True])
@pytest.mark.parametrize(
    ("steps", "missouri", "kansas"),
    [
        # Tuesday night the office moves Missouri to 3 PM Wednesday, too late to count for it.
        ([[("EXT", MO, "2026-01-07T02:00", "2026-01-07T21:00"),
           ("CON", KS, "2026-01-07T02:00", "2026-01-07T09:00")]], False, True),
        # Then every later message says it goes on, also once it has begun.
        ([[("EXT", MO, "2026-01-07T02:00", "2026-01-07T21:00"),
           ("CON", KS, "2026-01-07T02:00", "2026-01-07T09:00")],
          [("CON", MO, "2026-01-07T22:00", "2026-01-07T22:00"),
           ("CON", KS, "2026-01-07T22:00", "2026-01-07T22:00")]], False, None),
        # Moved twice, the second time once the first start had passed.
        ([[("EXT", MO, "2026-01-07T02:00", "2026-01-07T21:00")],
          [("EXT", MO, "2026-01-07T10:00", "2026-01-08T21:00"),
           ("CON", KS, "2026-01-07T10:00", "2026-01-07T10:00")]], False, True),
        # Moved to 5 AM: it counts all the same.
        ([[("EXT", MO, "2026-01-07T02:00", "2026-01-07T11:00"),
           ("CON", KS, "2026-01-07T02:00", "2026-01-07T09:00")]], True, True),
        # Already on when the office regroups it: an update's own time moves no start.
        ([[("CON", MO, "2026-01-07T16:00", "2026-01-07T16:00"),
           ("EXT", KS, "2026-01-07T16:00", "2026-01-07T16:00")]], True, True),
        # On since 3 AM, and at 10 AM a message gives Missouri a start still to come (as for an
        # alert that is put back in force for the next night): it was on in the morning.
        ([[("EXB", MO, "2026-01-07T16:00", "2026-01-08T04:00"),
           ("CON", KS, "2026-01-07T16:00", "2026-01-07T16:00")]], True, True),
    ],
)  # fmt: skip
def test_an_alert_moved_before_it_began_leaves_the_day_it_no_longer_covers(
    model: ServeModel,
    steps: list[list[tuple[str, tuple[str, ...], str, str]]],
    missouri: bool,
    kansas: bool | None,
    rebuilt: bool,
) -> None:
    """The office moves a warning's start in some of its zones, so the message with the new start
    has other zones than the one before it, which the memory still holds. (``None``: not this
    test's to say. A form for the same zones took the place of the one that covered the morning.)"""
    made = [[FIRST], *([message(*one) for one in step] for step in steps)]
    memory = Memory(30)
    counted: list[LiveEvent] = []
    now = MORNING
    if rebuilt:
        sent = [one for step in made for one in step]
        now = max(alert.sent for alert in feed_of(sent, MORNING).alerts) + timedelta(minutes=5)
        memory.rebuild(list(feed_of(sent, now).alerts), now)
        counted = memory.update(events_of(*made[-1]), now)
    else:
        for step in made:
            now = max(alert.sent for alert in feed_of(step, MORNING).alerts) + timedelta(minutes=5)
            if step is made[1]:  # the feed held the first message until the second came
                memory.update(events_of(FIRST), now - timedelta(minutes=10))
            counted = memory.update(events_of(*step), now)
            kept = memory.as_json(), starts_json(memory.starts)
            memory = Memory.from_json(30, *json.loads(json.dumps(kept)))
    classes, _private = unit_classes(model, counted, index(), DAYS, now, WINDOW, SHARE)
    assert [bool(classes[i, 0]) for i in (1, 2, 3)] == [missouri] * 3
    assert kansas in {None, bool(classes[0, 0])}


@pytest.mark.parametrize("rebuilt", [False, True])
@pytest.mark.parametrize("off", ["CAN", "UPG"])
@pytest.mark.parametrize("moved", ["2026-01-07T01:00", "2026-01-06T23:00"])  # 7 PM and 5 PM
@pytest.mark.parametrize("counts", [True, False])
def test_an_alert_moved_within_the_night_counts_when_the_other_zones_is_called_off(
    model: ServeModel, counts: bool, moved: str, off: str, rebuilt: bool
) -> None:
    """A warning for two zones from 8 PM Tuesday, and its start moved in Missouri alone: to 3 AM
    Wednesday, where it runs out at 5, or to 3 PM, too late to count. When Kansas's is called off
    at 5:20 AM, what is left of the first message is for the zones of the message that moved the
    start: it never takes that one's place, so the start of 3 AM still counts."""
    to, until = "2026-01-07T09:00", "2026-01-07T11:00"
    if not counts:
        to, until = "2026-01-07T21:00", "2026-01-09T00:00"
    first = message("NEW", BOTH, "2026-01-06T20:00", "2026-01-07T02:00")
    ext = message("EXT", MO, moved, to, until)
    con = message("CON", KS, moved, "2026-01-07T02:00")
    called_off = message(off, KS, "2026-01-07T11:20", "2026-01-07T11:20")
    after = [] if counts else [ext]
    steps = [
        (world.utc(f"{moved}:00") - timedelta(minutes=5), [first]),
        (world.utc(f"{moved}:00") + timedelta(minutes=5), [ext, con]),
        (world.utc("2026-01-07T10:55:00"), [ext, con]),
        (world.utc("2026-01-07T11:25:00"), [*after, called_off]),
        (world.utc("2026-01-07T12:55:00"), [*after, called_off]),
    ]
    memory = Memory(30)
    counted: list[LiveEvent] = []
    if rebuilt:
        steps = steps[3:]
        memory.rebuild(list(feed_of([first, ext, con, called_off], MORNING).alerts), steps[0][0])
    for now, features in steps:
        feed = feed_of(features, now)
        counted = memory.update(live_events(feed), now, withdrawn(feed.alerts))
        kept = memory.as_json(), starts_json(memory.starts)
        memory = Memory.from_json(30, *json.loads(json.dumps(kept)))
    classes, _private = unit_classes(model, counted, index(), DAYS, now, WINDOW, SHARE)
    assert [bool(classes[i, 0]) for i in (1, 2, 3)] == [counts] * 3


def test_an_alert_about_to_run_out_is_in_force_until_its_end(model: ServeModel) -> None:
    """At 4:44 AM Chicago the office says the warning will expire at 5. That message takes the
    warning's place in the feed, and it is no live event, so the memory ends the warning when a pass
    last saw it. For the words it runs until 5; at 5 it is over. The classes, the memory and
    its digest read none of it."""
    end = world.utc("2026-01-07T11:00:00")
    before, after = world.utc("2026-01-07T10:40:00"), world.utc("2026-01-07T10:50:00")

    def flagged(
        now: datetime, *features: dict[str, Any], held: Sequence[dict[str, Any]] = ()
    ) -> frozenset[tuple[int, int]]:
        memory = Memory(30)
        memory.update(events_of(*(held or [warning(ends=end.isoformat())])), before)
        feed = feed_of(features, now)
        assert live_events(feed) == []
        assert memory_digest([], withdrawn(feed.alerts)) == memory_digest([], [])
        counted = memory.update([], now, withdrawn(feed.alerts))
        classes, private = unit_classes(model, counted, index(), DAYS, now, WINDOW, SHARE)
        assert {i for i in range(5) if classes[i, 0]} >= {1, 2, 3}
        assert over_of(model, counted, now).districts >= HIT  # without the message: over
        return alerts_over(
            model, counted, index(), DAYS, now, WINDOW, SHARE, classes, private,
            ending=running_out(feed.alerts),
        ).districts  # fmt: skip

    assert flagged(after, expiring()) == frozenset()
    assert flagged(end - timedelta(minutes=1), expiring()) == frozenset()
    assert flagged(end, expiring()) == HIT
    # Sent once the alert had ended, another event's or another zone's: the warning is over.
    late = expiring(sent="2026-01-07T10:48:00+00:00", ends="2026-01-07T10:45:00+00:00")
    for other in (late, expiring(etn=5), expiring("WW.Y"), expiring(ugcs=("UTZ105",))):
        assert flagged(after, other) == HIT
    # Taken back, not run out.
    cancel = warning()
    cancel["properties"]["parameters"]["VTEC"] = [
        "/O.CAN.KEAX.WS.W.0004.000000T0000Z-260107T1100Z/"
    ]
    assert running_out(feed_of([cancel], after).alerts) == []
    assert running_out(feed_of([expiring(message_type="Cancel")], after).alerts) == []
    # An update after the start gave its own time as the start: still from the first start.
    first = warning(ugcs=("MOZ028", "KSZ104"), ends=end.isoformat())
    update = warning(
        sent="2026-01-07T10:30:00+00:00", onset="2026-01-07T10:30:00+00:00", ends=end.isoformat()
    )
    assert not flagged(after, expiring(), held=[first, update]) & HIT


def test_an_alert_about_to_run_out_keeps_the_heights_it_named() -> None:
    """Its last message names no heights: the alert's newest form in the zones says them, and each
    zone is taken once."""
    old = ended(events_of(warning(ugcs=("MOZ028", "KSZ104")))[0], MORNING)
    new = replace(
        ended(events_of(warning(sent="2026-01-07T02:00:00+00:00"))[0], MORNING),
        elevation=ElevationLimit((Band(low=5000, high=None),)),
    )
    end = MORNING + timedelta(minutes=15)
    said = [("KEAX.WS.W.0004", frozenset({"MOZ028", "KSZ104", "UTZ105"}), end)]
    found = standing_at([old, new], MORNING, said)
    assert [(set(item.ugcs), item.elevation, item.event.end) for item in found] == [
        ({"MOZ028"}, new.elevation, end),
        ({"KSZ104"}, None, end),
    ]
    assert standing_at([old, new], end, said) == []
    assert standing_at([], MORNING, said) == []


def test_a_second_alert_for_the_next_day_keeps_the_days_apart(model: ServeModel) -> None:
    ran_out = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    tomorrow = events_of(
        warning(etn=6, onset="2026-01-08T06:00:00+00:00", ends="2026-01-08T20:00:00+00:00")
    )
    found = over_of(model, [ran_out, *tomorrow])
    assert found.districts == HIT  # Thursday's own warning is still to come: never over


def file_of(
    built: ServeModel, events: Sequence[LiveEvent], now: datetime = MORNING, **kwargs: Any
) -> PredictionsFile:
    classes, private = unit_classes(built, events, index(), DAYS, now, WINDOW, SHARE)
    return forecast_file(
        built, classes, DAYS, now, closed_on=lambda _d: None, last=None, private_classes=private,
        alert_out=alerts_out(built, events, index(), now, SHARE), **kwargs,
    )  # fmt: skip


@pytest.mark.parametrize("which", ["model", "classed"])
def test_the_file_with_the_flag_differs_in_the_flag_alone(
    which: str, request: pytest.FixtureRequest
) -> None:
    built: ServeModel = request.getfixturevalue(which)
    gone = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    events = [gone, *events_of(warning("WW.Y", 9, ("UTZ105",)))]
    over = over_of(built, events)
    assert over.districts == HIT
    assert {i for i, _d in over.schools} == {0, 1}  # schools 7 and 8 sit in the zone
    plain, found = file_of(built, events), file_of(built, events, alert_over=over)
    for entry, before in zip(found.districts, plain.districts, strict=True):
        for d, (day, was) in enumerate(zip(entry.days, before.days, strict=True)):
            assert isinstance(day, Forecast)
            assert isinstance(was, Forecast)
            assert day.why.alert_over == ((entry.district, d) in over.districts)
            assert not (day.why.alert_over and day.why.alert_out)
            assert day.model_copy(update={"why": was.why}) == was
            assert day.why.model_copy(update={"alert_over": False}) == was.why
    for i, school in enumerate(found.schools):
        for d, day in enumerate(found.outlook_of(school)):
            assert isinstance(day, Forecast)
            assert day.why.alert_over == ((i, d) in over.schools)
    # The bytes: the flag taken away, by the file's own reader and by the goldens' helper, gives
    # the file made without it, and the flag is all that was added.
    data, bare = found.to_json_bytes(), plain.to_json_bytes()
    assert PredictionsFile.from_json_bytes(data) == found
    assert without_alert_over(found).to_json_bytes() == bare
    assert without_alert_over(plain) is plain
    assert data != bare
    assert world.says_alert_over(data)
    assert not world.says_alert_over(bare)
    assert world.before_alert_out(data) == world.before_alert_out(bare)
    assert [day.decode().replace(FLAG.decode(), "") for day in days_of(found)] == [
        day.decode() for day in days_of(plain)
    ]


def days_of(made: PredictionsFile) -> list[bytes]:
    return [
        day.to_json_bytes()
        for entry in (
            *(e.days for e in made.districts),
            *(made.outlook_of(s) for s in made.schools),
        )
        for day in entry
    ]


def test_every_base_that_names_the_day_s_alert_takes_the_flag() -> None:
    def said(cell: serve._Cell, situation: Situation) -> Why:
        def day(over: bool) -> Forecast:
            return serve._forecast(
                cell, situation, DAYS[0], None, MORNING, alert_over=over,
                read=serve.Read(snow=3.2) if cell.classed else None,
            )  # fmt: skip

        assert day(True).model_copy(update={"why": day(False).why}) == day(False)
        assert day(True).why.model_copy(update={"alert_over": False}) == day(False).why
        return day(True).why

    def cell(counted: Situation, **kwargs: Any) -> serve._Cell:
        parts: dict[str, Any] = {
            "p": 0.41, "q": 0.1, "own": False, "scope": "state", "counted": counted,
            "live": False, "records": {}, "of": "districts",
        }  # fmt: skip
        return serve._Cell(**{**parts, **kwargs})

    for weather in WeatherClass:
        if weather is WeatherClass.NONE:
            continue
        day = Situation(weather)
        found = said(cell(day, classed=True), day)
        assert (found.base.kind, found.alert_over, found.snow) == ("class", True, 3.2)
    advisory, snow = Situation(WeatherClass.ADVISORY), Situation(WeatherClass.SNOW_WARNING)
    ice = Situation(WeatherClass.ICE)
    records: dict[str, tuple[Situation, dict[str, Any]]] = {
        "first": (advisory, {"alert_record": ("MO", False)}),
        "later": (snow, {"alert_record": ("MO", True)}),
        "advisory floor": (ice, {"alert_record": ("MO", False), "record_floor": True}),
        "day after's floor": (snow, {"after": "MO", "after_floor": True}),
        "... lent": (advisory, {"after": "MO", "after_floor": True, "lent": True}),
    }
    for name, (day, parts) in records.items():
        found = said(cell(day, **parts), day)
        assert (found.base.kind, found.alert_over) == ("state_record", True), name
    # The chain's bases, where a class has no level: by the alert, or by the weather it names.
    assert said(cell(snow), snow).alert_over
    assert said(cell(snow, own=True), snow).alert_over
    assert said(cell(advisory, whole=True), advisory).alert_over
    # A base that names neither has no word to change ("days like this").
    assert not said(cell(advisory), advisory).alert_over


def test_a_day_said_open_and_a_day_the_trial_moved_keep_the_flag() -> None:
    cell = serve._Cell(
        p=0.57, q=0.13, own=False, scope="nation", counted=Situation(WeatherClass.SNOW_WARNING),
        live=False, records={}, of="districts", classed=True,
    )  # fmt: skip
    day = Situation(WeatherClass.SNOW_WARNING)
    opened = serve._forecast(cell, day, DAYS[0], None, MORNING, said_open=True, alert_over=True)
    assert opened.why.alert_over
    assert opened.why.reasons[0].kind == "said_open"

    def step(_index: int, points: int, before: float | None) -> TrialReason:
        return TrialReason(kind="trial", points=points, state="MO", days=3, delay_before=before)

    moved = serve._forecast(cell, day, DAYS[0], None, MORNING, trial=(60, 1, step), alert_over=True)
    assert moved.why.alert_over
    assert moved.why.reasons[-1].kind == "trial"
    bare = without_trial(moved)  # A's own day of a served one says it too
    assert bare.why.alert_over
    assert bare.p_no_school == 0.57


def test_the_schema_refuses_the_flag_where_no_alert_is_named() -> None:
    named: tuple[Any, ...] = (
        ClassBase(kind="class", points=45, alert="winter_storm_warning"),
        ClassBase(kind="class", points=20, weather="advisory"),
        AlertBase(kind="alert", points=45, alert="winter_storm_warning"),
        PooledBase(kind="pooled", points=20, scope="state", weather="cold"),
        SimilarDaysBase(kind="similar_days", points=20, weather="lake_snow"),
        StateRecordBase(kind="state_record", points=39, state="MO", weather="advisory"),
    )
    for base in named:
        assert Why(base=base, alert_over=True).alert_over
        with pytest.raises(ValueError, match="alert out"):
            Why(base=base, alert_over=True, alert_out=True)
    bare: tuple[Any, ...] = (
        PooledBase(kind="pooled", points=1, scope="state"),
        SimilarDaysBase(kind="similar_days", points=1),
        StateRecordBase(kind="state_record", points=32, state="MO"),
    )
    for base in bare:
        for out in (False, True):
            with pytest.raises(ValueError, match="alert over"):
                Why(base=base, alert_over=True, alert_out=out)


# The pass -----------------------------------------------------------------------------------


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


def served(host: MemoryHost) -> dict[str, Any]:
    found: dict[str, Any] = json.loads(host.files[KEY])
    found.pop("generated_at")
    return found


def test_a_pass_after_the_alert_is_called_off_says_so_and_moves_no_chance(capsys: Any) -> None:
    """The warning runs at 4:40 AM Chicago and is gone from the feed at 4:50 (a Cancel message
    is never in the active feed): within ``memory_gap_minutes`` the memory keeps it, as before,
    and the day says it is over. The file goes up (its words changed)."""
    clock = Clock([warning()], world.utc("2026-01-07T10:40:00"))
    run, host = running(clock)
    assert cli.one_pass(run) == 0
    before = served(host)
    assert '"alert_over"' not in host.files[KEY].decode()
    assert "alert over:" not in capsys.readouterr().out
    clock.features, clock.now = [], world.utc("2026-01-07T10:50:00")
    assert cli.one_pass(run) == 0
    assert host.writes == 2
    data = host.files[KEY]
    assert "predict: alert over: 3 district-days and " in capsys.readouterr().out
    after = served(host)

    def flags(document: dict[str, Any], name: str) -> list[list[bool]]:
        return [
            [bool(day["why"].pop(name, False)) for day in entry["days"]]
            for entry in document["districts"]
        ]

    none, first = [False, False], [True, False]
    assert flags(before, "alert_over") == [none] * 5
    assert flags(after, "alert_over") == [none, first, first, first, none]
    # Thursday has no class: at 4:40 the warning was out for it, at 4:50 none is.
    assert flags(before, "alert_out") == [none, [False, True], [False, True], [False, True], none]
    assert flags(after, "alert_out") == [none] * 5
    assert after["districts"] == before["districts"]
    # An upgrade that counts takes over: nothing is over, and the class is the stronger one's.
    clock.features = [warning("BZ.W", 7, sent="2026-01-07T10:55:00+00:00")]
    clock.now = world.utc("2026-01-07T11:00:00")
    assert cli.one_pass(run) == 0
    assert not world.says_alert_over(host.files[KEY])
    assert data != host.files[KEY]


def test_a_pass_in_an_alert_s_last_minutes_does_not_say_it_is_over(capsys: Any) -> None:
    end = "2026-01-07T11:00:00+00:00"
    clock = Clock([warning(ends=end)], world.utc("2026-01-07T10:40:00"))
    run, host = running(clock)
    assert cli.one_pass(run) == 0
    before = served(host)["districts"]
    clock.features, clock.now = [expiring()], world.utc("2026-01-07T10:50:00")
    assert cli.one_pass(run) == 0
    assert not world.says_alert_over(host.files[KEY])
    assert "alert over:" not in capsys.readouterr().out
    clock.now = world.utc("2026-01-07T11:00:00")
    assert cli.one_pass(run) == 0
    assert world.says_alert_over(host.files[KEY])
    assert "alert over: 3 district-days and " in capsys.readouterr().out
    chances = [[day.get("p_no_school") for day in entry["days"]] for entry in before]
    after = served(host)["districts"]
    assert [[day.get("p_no_school") for day in entry["days"]] for entry in after] == chances


def test_the_pass_s_line_counts_the_days_the_file_says(
    classed: ServeModel, capsys: pytest.CaptureFixture[str]
) -> None:
    gone = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    over = over_of(classed, [gone])
    found = file_of(classed, [gone], alert_over=over)
    cli._over_note(found)
    line = f"alert over: {len(over.districts)} district-days and {len(over.schools)} private"
    assert line in capsys.readouterr().out
    # The flag left off to fit: no line.
    cli._over_note(without_alert_over(found))
    assert capsys.readouterr().out == ""


def test_the_flag_changes_neither_the_memory_nor_when_a_pass_runs() -> None:
    """The memory, its digest and what makes a pass run (the feed's digest) are as they were:
    :func:`alerts_over` reads the counted events and writes nothing."""
    clock = Clock([warning()], world.utc("2026-01-07T10:40:00"))
    run, _host = running(clock)
    assert cli.one_pass(run) == 0
    clock.features, clock.now = [], world.utc("2026-01-07T10:50:00")
    kept = Memory.from_json(world.CONFIG.weather.memory_hours, run.state.memory)
    feed, _changed = clock.feed()
    expected = kept.update(live_events(feed), clock.now, withdrawn(feed.alerts))
    assert cli.one_pass(run) == 0
    assert run.state.memory == kept.as_json()
    assert len(expected) == 1
    assert memory_digest([], []) == memory_digest(live_events(feed), withdrawn(feed.alerts))


# The size ------------------------------------------------------------------------------------


def test_the_flag_never_costs_the_file_anything_else(
    classed: ServeModel, capsys: pytest.CaptureFixture[str]
) -> None:
    gone = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    over = over_of(classed, [gone])
    plain, found = file_of(classed, [gone]), file_of(classed, [gone], alert_over=over)
    bare, data = plain.to_json_bytes(), found.to_json_bytes()
    settings = world.CONFIG.serve
    tried: list[serve.Fit] = []

    def make(fit: serve.Fit, _nights: Any) -> PredictionsFile:
        tried.append(fit)
        return found

    def lighter(made: PredictionsFile) -> PredictionsFile | None:
        thin = without_alert_over(made)
        return None if thin is made else thin

    def fitted(raw: int, give: Callable[..., PredictionsFile] = make) -> bytes:
        tried.clear()
        limited = settings.model_copy(update={"budget_raw_bytes": raw})
        _made, packed_data, _size, _withheld = cli.fitted(give, limited, NO_NIGHTS, lighter=lighter)
        return packed_data

    # Room for the flag: it is said, and nothing is.
    assert fitted(len(data)) == data
    assert capsys.readouterr().err == ""
    # No room: the same fit without it, before any other fit, and the pass warns.
    assert fitted(len(data) - 1) == bare
    assert tried == [serve.Fit.WHOLE]
    assert "published it with none said to be over" in capsys.readouterr().err
    assert fitted(len(bare)) == bare
    # Over without it too: the ladder goes on as before the flag.
    with pytest.raises(Exception, match="size"):
        fitted(len(bare) - 1)
    assert tried == [fit for fit in serve.Fit if fit is not serve.Fit.NO_NIGHTS]
    # A file with no such day has nothing to leave out.
    with pytest.raises(Exception, match="size"):
        fitted(len(bare) - 1, lambda _fit, _nights: plain)


def test_the_flag_never_overflows_the_private_schools_table(
    classed: ServeModel, monkeypatch: pytest.MonkeyPatch
) -> None:
    gone = ended(events_of(warning())[0], world.utc("2026-01-07T08:00:00"))
    over = over_of(classed, [gone])
    plain, found = file_of(classed, [gone]), file_of(classed, [gone], alert_over=over)
    # One school's days alone say it: its outlooks part from its neighbor's.
    one = AlertsOver(over.districts, frozenset({(0, 0)}))
    apart = file_of(classed, [gone], alert_over=one)
    assert len(apart.outlooks) == len(plain.outlooks) + 1
    assert len(found.outlooks) == len(plain.outlooks)
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(plain.outlooks))
    held = file_of(classed, [gone], alert_over=one)
    assert (held.schools, held.outlooks) == (plain.schools, plain.outlooks)
    assert held.districts == apart.districts  # the districts' days still say it
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(plain.outlooks) - 1)
    for flags in (one, NO_ALERTS_OVER):
        with pytest.raises(TableError):
            file_of(classed, [gone], alert_over=flags)

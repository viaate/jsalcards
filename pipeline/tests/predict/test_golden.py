"""The contract golden file: ``golden/synthetic_predictions.json``, written by the serving
pass from the SYNTHETIC world and a SYNTHETIC winter storm warning, and read back by
web/src/data/tests/predictions.contract.test.ts with ``parsePredictions`` and
``forecastDetail``.

A second one, ``golden/late_alert_predictions.json``, is a SYNTHETIC morning with alerts that start
too late to count (``why.alert_from``). It is a file of its own because the app's fixtures copy
the first byte for byte (ios/tools/sync-fixtures.mjs).

A third, ``golden/watch_predictions.json``, is a SYNTHETIC morning with a winter storm watch and an
extreme cold watch out (``why.watch``), one of its days beside an alert that starts too late.

Set SNOWLIGHT_WRITE_GOLDEN=1 to write them again after a deliberate change.
"""

import json
import os
from collections.abc import Callable
from datetime import date, time
from pathlib import Path

from predict import world
from snowlight.predict.alerts_live import UgcIndex, heads_ups_out, live_events
from snowlight.predict.opens import SaidOpen
from snowlight.predict.serve import (
    ServeModel,
    TrialPlan,
    alerts_from,
    alerts_out,
    build_model,
    forecast_file,
    pass_days,
    unit_classes,
    watches_on,
)
from snowlight.predict.situations import Window
from snowlight.schemas.predictions import (
    AlertFrom,
    DayWatch,
    Forecast,
    NoThreat,
    PredictionsFile,
)
from snowlight.sources.nws.alerts import parse_active

GOLDEN = Path(__file__).parent / "golden" / "synthetic_predictions.json"
LATE = Path(__file__).parent / "golden" / "late_alert_predictions.json"
WATCHES = Path(__file__).parent / "golden" / "watch_predictions.json"
NOW = world.utc("2026-01-07T02:00:00")  # 8 PM in Chicago on a Tuesday
LATE_NOW = world.utc("2026-01-07T13:00:00")  # 7 AM there on Wednesday


def golden_file(
    trial_for: Callable[[ServeModel, list[date]], TrialPlan] | None = None,
    trial_out: list[tuple[int, int, int]] | None = None,
) -> PredictionsFile:
    """Two passes over a SYNTHETIC storm: the second carries the first as ``previous``; the
    private schools get their own chances, and one SYNTHETIC private school said school is on
    for the second day. ``trial_for`` makes the second pass's trial plan (stage 2: a dry one
    changes no byte), its C cells put in ``trial_out``."""
    model = build_model(world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: None)
    lon, lat = world.lon_lat()
    index = UgcIndex.build(lon, lat, world.ugc_areas())
    window = Window(time(18), time(9), 21)
    days = pass_days(NOW, world.CONFIG)
    calm, calm_private = unit_classes(model, [], index, days, NOW, window, 0.5)
    first = forecast_file(
        model, calm, days, NOW, closed_on=lambda _day: None, last=None, private_classes=calm_private
    )
    feed = parse_active(
        world.feed_bytes(
            [
                world.feature(
                    "/O.NEW.KEAX.WS.W.0004.260107T0600Z-260108T0000Z/",
                    ("MOZ028",),
                    sent="2026-01-07T02:10:00+00:00",
                    onset="2026-01-07T06:00:00+00:00",
                    ends="2026-01-08T00:00:00+00:00",
                )
            ],
            "2026-01-07T02:12:00+00:00",
        )
    )
    later = world.utc("2026-01-07T02:15:00")
    storm, storm_private = unit_classes(model, live_events(feed), index, days, later, window, 0.5)
    return forecast_file(
        model,
        storm,
        days,
        later,
        closed_on=lambda _day: None,
        last=first,
        private_classes=storm_private,
        said=SaidOpen(schools={days[1]: frozenset({8})}),
        trial=None if trial_for is None else trial_for(model, list(days)),
        trial_out=trial_out,
    )


def test_the_golden_file_is_what_the_pass_writes() -> None:
    data = golden_file().to_json_bytes()
    if os.environ.get("SNOWLIGHT_WRITE_GOLDEN") == "1":
        GOLDEN.parent.mkdir(parents=True, exist_ok=True)
        GOLDEN.write_bytes(data)
    assert GOLDEN.read_bytes() == data


def test_the_golden_file_holds_what_the_web_test_reads() -> None:
    found = PredictionsFile.from_json_bytes(GOLDEN.read_bytes())
    assert [day.isoformat() for day in found.days] == ["2026-01-06", "2026-01-07"]
    kinds = {type(day).__name__ for entry in found.districts for day in entry.days}
    assert kinds == {"Forecast"}
    under = found.districts[1].days[1]
    assert isinstance(under, Forecast)
    assert under.previous is not None
    assert under.record is not None
    assert under.p_no_school > 0.3
    clear = found.districts[0].days[1]
    assert isinstance(clear, Forecast)
    assert clear.reasons == ()
    assert clear.p_no_school == 0.01
    assert not any(isinstance(day, NoThreat) for entry in found.districts for day in entry.days)
    # The private schools: Kansas City's two under the warning, Utah's clear; none in Alaska.
    assert [entry.school for entry in found.schools] == [7, 8, 9]
    own = found.outlook_of(found.schools[0])[1]
    assert isinstance(own, Forecast)
    assert own.why.base.kind == "alert"
    assert own.record is not None
    assert own.previous is not None
    said = found.outlook_of(found.schools[1])[1]
    assert isinstance(said, Forecast)
    assert (said.p_no_school, said.p_delay) == (0.01, 0.0)
    assert [reason.kind for reason in said.why.reasons] == ["said_open"]
    assert said.why.base.kind == "pooled"
    assert said.why.base.of == "private_schools"
    utah = found.outlook_of(found.schools[2])[1]
    assert isinstance(utah, Forecast)
    assert utah.p_no_school == 0.01
    assert len(found.outlooks) < 2 * len(found.schools)


def test_a_reader_from_before_the_compact_file_still_takes_it() -> None:
    """The web reader live before this file left its defaults out (web/src/data/school-day.ts
    at ed5d405, parseForecast) refuses the whole file unless every forecast carries its
    ``reasons`` list, even empty, and each district its time zone: a page still on that
    script would hide every chance. The pass keeps both on every day it writes."""
    raw = json.loads(GOLDEN.read_bytes())
    days = [day for entry in raw["districts"] for day in entry["days"]] + raw["outlooks"]
    forecasts = [day for day in days if day["state"] == "forecast"]
    assert forecasts
    assert all(isinstance(day.get("reasons"), list) for day in forecasts)
    assert any(day["reasons"] == [] for day in forecasts)
    assert all(isinstance(entry.get("time_zone"), str) for entry in raw["districts"])


def late_alert_file() -> PredictionsFile:
    """Wednesday morning: a winter advisory for the Kansas City zone from 10 AM to 4 PM Wednesday,
    and a winter storm warning for the Utah zone from noon Thursday on, both too late for the
    day they start on; Kansas has no alert."""
    model = build_model(world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: None)
    lon, lat = world.lon_lat()
    index = UgcIndex.build(lon, lat, world.ugc_areas())
    window = Window(time(18), time(9), 21)
    days = pass_days(LATE_NOW, world.CONFIG)
    sent = "2026-01-06T21:00:00+00:00"
    features = [
        world.feature(
            "/O.NEW.KEAX.WW.Y.0005.260107T1600Z-260107T2200Z/",
            ("MOZ028",),
            sent=sent,
            onset="2026-01-07T16:00:00+00:00",
            ends="2026-01-07T22:00:00+00:00",
        ),
        world.feature(
            "/O.NEW.KSLC.WS.W.0006.260108T1900Z-260109T1200Z/",
            ("UTZ105",),
            sent=sent,
            onset="2026-01-08T19:00:00+00:00",
            ends="2026-01-09T12:00:00+00:00",
        ),
    ]
    events = live_events(parse_active(world.feed_bytes(features, "2026-01-07T12:58:00+00:00")))
    classes, private = unit_classes(model, events, index, days, LATE_NOW, window, 0.5)
    return forecast_file(
        model,
        classes,
        days,
        LATE_NOW,
        closed_on=lambda _day: None,
        last=None,
        private_classes=private,
        alert_out=alerts_out(model, events, index, LATE_NOW, 0.5),
        alert_from=alerts_from(model, events, index, days, LATE_NOW, window, 0.5),
    )


def test_the_late_alerts_golden_file_is_what_the_pass_writes() -> None:
    data = late_alert_file().to_json_bytes()
    if os.environ.get("SNOWLIGHT_WRITE_GOLDEN") == "1":
        LATE.write_bytes(data)
    assert LATE.read_bytes() == data


def test_the_late_alerts_golden_file_names_each_alert_on_the_day_it_starts() -> None:
    found = PredictionsFile.from_json_bytes(LATE.read_bytes())

    def named(days: tuple[Forecast | NoThreat, ...]) -> list[AlertFrom | None]:
        return [day.why.alert_from if isinstance(day, Forecast) else None for day in days]

    advisory = AlertFrom(alert="advisory", at=world.utc("2026-01-07T16:00:00"))
    warning = AlertFrom(alert="winter_storm_warning", at=world.utc("2026-01-08T19:00:00"))
    assert {world.DISTRICTS[entry.district]: named(entry.days) for entry in found.districts} == {
        "2000004": [None, None],
        "2900001": [advisory, None],
        "2900002": [advisory, None],
        "2900003": [advisory, None],
        "4900005": [None, warning],
    }
    assert [named(found.outlook_of(school)) for school in found.schools] == [
        [advisory, None],
        [advisory, None],
        [None, warning],
    ]
    # Each is out for both of its days, though it starts on one: the day it does not start on
    # names nothing.
    assert world.says_alert_out(LATE.read_bytes())


def watch_file() -> PredictionsFile:
    """Wednesday morning: a winter storm watch for the Kansas City and Kansas zones from 6 PM
    Wednesday to 6 PM Thursday, with a winter advisory from 1 PM Thursday in Kansas (too late for
    that day), and an extreme cold watch for the Utah zone from midnight to noon Thursday."""
    model = build_model(world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: None)
    lon, lat = world.lon_lat()
    index = UgcIndex.build(lon, lat, world.ugc_areas())
    window = Window(time(18), time(9), 21)
    days = pass_days(LATE_NOW, world.CONFIG)
    sent = "2026-01-06T21:00:00+00:00"
    features = [
        world.feature(
            "/O.NEW.KEAX.WS.A.0002.260108T0000Z-260109T0000Z/",
            ("MOZ028", "KSZ104"),
            sent=sent,
            onset="2026-01-08T00:00:00+00:00",
            ends="2026-01-09T00:00:00+00:00",
            event="Winter Storm Watch",
        ),
        world.feature(
            "/O.NEW.KEAX.WW.Y.0007.260108T1900Z-260109T0600Z/",
            ("KSZ104",),
            sent=sent,
            onset="2026-01-08T19:00:00+00:00",
            ends="2026-01-09T06:00:00+00:00",
        ),
        world.feature(
            "/O.NEW.KSLC.EC.A.0003.260108T0700Z-260108T1900Z/",
            ("UTZ105",),
            sent=sent,
            onset="2026-01-08T07:00:00+00:00",
            ends="2026-01-08T19:00:00+00:00",
            event="Extreme Cold Watch",
        ),
    ]
    feed = parse_active(world.feed_bytes(features, LATE_NOW.isoformat()))
    events = live_events(feed)
    classes, private = unit_classes(model, events, index, days, LATE_NOW, window, 0.5)
    return forecast_file(
        model,
        classes,
        days,
        LATE_NOW,
        closed_on=lambda _day: None,
        last=None,
        private_classes=private,
        alert_out=alerts_out(model, events, index, LATE_NOW, 0.5),
        alert_from=alerts_from(model, events, index, days, LATE_NOW, window, 0.5),
        watches=watches_on(model, heads_ups_out(feed), index, days, LATE_NOW, window, 0.5),
    )


def test_the_watch_golden_file_is_what_the_pass_writes() -> None:
    data = watch_file().to_json_bytes()
    if os.environ.get("SNOWLIGHT_WRITE_GOLDEN") == "1":
        WATCHES.write_bytes(data)
    assert WATCHES.read_bytes() == data


def test_the_watch_golden_file_names_each_watch_on_the_day_it_is_out_for() -> None:
    found = PredictionsFile.from_json_bytes(WATCHES.read_bytes())
    storm = DayWatch(alert="winter_storm_watch", at=world.utc("2026-01-08T00:00:00"))
    cold = DayWatch(alert="extreme_cold_watch", at=world.utc("2026-01-08T07:00:00"))
    late = AlertFrom(alert="advisory", at=world.utc("2026-01-08T19:00:00"))

    def named(day: Forecast | NoThreat) -> tuple[DayWatch | None, AlertFrom | None]:
        assert isinstance(day, Forecast)
        return day.why.watch, day.why.alert_from

    of = {world.DISTRICTS[entry.district]: entry.days for entry in found.districts}
    assert {named(days[0]) for days in of.values()} == {(None, None)}
    assert {leaid: named(days[1]) for leaid, days in of.items()} == {
        "2000004": (storm, late),
        "2900001": (storm, None),
        "2900002": (storm, None),
        "2900003": (storm, None),
        "4900005": (cold, None),
    }
    assert [named(found.outlook_of(school)[1]) for school in found.schools] == [
        (storm, None),
        (storm, None),
        (cold, None),
    ]

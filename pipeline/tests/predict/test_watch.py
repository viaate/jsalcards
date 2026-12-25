"""``why.watch`` (docs/predict.md, "A watch is out"): a school day with no alert class names the
winter storm watch or extreme cold watch out for its own hours, read from the pass's feed alone, and
nothing else in the file moves. SYNTHETIC watches, districts and schools (:mod:`predict.world`)."""

import json
from collections.abc import Callable, Sequence
from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Any, Final

import numpy as np
import pytest

from predict import world
from predict.test_alert_from import (
    DAYS,
    HIT,
    KEY,
    MORNING,
    SHARE,
    WINDOW,
    Clock,
    alert,
    by_school,
    classed,
    days_of,
    feed_of,
    file_of,
    index,
    late_of,
    model,
    running,
)
from snowlight.predict import cli, serve
from snowlight.predict.alerts_live import (
    LiveEvent,
    Memory,
    UgcIndex,
    alerts_digest,
    heads_ups_out,
    live_events,
    live_heads_ups,
)
from snowlight.predict.night_serve import NO_NIGHTS
from snowlight.predict.opens import SaidOpen
from snowlight.predict.reasons import Moved
from snowlight.predict.serve import (
    NO_WATCHES,
    AlertsFrom,
    AlertsOver,
    ServeModel,
    TableError,
    Watches,
    alerts_out,
    alerts_over,
    forecast_file,
    unit_classes,
    watches_on,
)
from snowlight.predict.situations import (
    HEADS_UP_BY_CODE,
    HeadsUp,
    Situation,
    WeatherClass,
    district_heads_up,
    school_state,
)
from snowlight.predict.why import WATCH_NAME
from snowlight.schemas.predictions import (
    ClassBase,
    DayWatch,
    Forecast,
    PooledBase,
    PredictionsFile,
    SimilarDaysBase,
    SnowTotalReason,
    StateRecordBase,
    Why,
    without_alert_from,
    without_alert_over,
    without_feels,
    without_watch,
)
from snowlight.sources.nws.alerts import ActiveFeed, parse_active
from snowlight.sources.nws.elevation import Band, ElevationLimit

__all__ = ["classed", "model"]  # the fixtures of test_alert_from.py, used here as they are

EVENING: Final = "2026-01-08T00:00"  # 6 PM Wednesday in Chicago: Thursday's hours begin
FROM_EVENING: Final = DayWatch(alert="winter_storm_watch", at=world.utc(EVENING))


def watch(code: str = "WS.A", etn: int = 2, **kwargs: Any) -> dict[str, Any]:
    """One message of the Kansas City office, by default a new winter storm watch from 6 PM
    Wednesday to 6 PM Thursday."""
    return alert(code, etn, **{"onset": EVENING, "ends": "2026-01-09T00:00", **kwargs})


def heads_of(*features: dict[str, Any], now: datetime = MORNING) -> list[LiveEvent]:
    return heads_ups_out(feed_of(features, now))


def watches_of(  # noqa: PLR0913 - the model, the watches and what a test may swap
    built: ServeModel,
    heads: Sequence[LiveEvent],
    now: datetime = MORNING,
    *,
    ugcs: UgcIndex | None = None,
    share: float = SHARE,
    days: Sequence[date] = DAYS,
) -> Watches:
    return watches_on(built, heads, ugcs or index(), days, now, WINDOW, share)


# Which watch, and when it starts ---------------------------------------------------------------


def test_a_watch_is_named_on_the_day_it_is_out_for(model: ServeModel) -> None:
    found = watches_of(model, heads_of(watch()))
    assert found.districts == {(i, 1): FROM_EVENING for i in HIT}
    assert found.schools == {(0, 1): FROM_EVENING, (1, 1): FROM_EVENING}
    assert watches_of(model, []) == NO_WATCHES
    # No class, no alert out and no late alert comes from it.
    events = live_events(feed_of([watch()], MORNING))
    assert events == []


@pytest.mark.parametrize("code", sorted(HEADS_UP_BY_CODE))
def test_only_a_storm_watch_and_a_cold_watch_are_named(model: ServeModel, code: str) -> None:
    """Retired codes with the ones that replaced them; never a cold weather advisory (no watch) or
    a hurricane or tropical storm watch (not a winter one)."""
    given = HEADS_UP_BY_CODE[code]
    found = watches_of(model, heads_of(watch(code))).districts
    if given in {HeadsUp.WINTER_STORM_WATCH, HeadsUp.EXTREME_COLD_WATCH}:
        named = DayWatch(alert=WATCH_NAME[given], at=world.utc(EVENING))
        assert WATCH_NAME[given] == given.label
        assert found == {(i, 1): named for i in HIT}
    else:
        assert found == {}


@pytest.mark.parametrize(
    ("onset", "ends", "on"),
    [
        ("2026-01-07T18:00", "2026-01-07T23:59", ()),  # noon to 5:59 PM Wednesday: no day's hours
        ("2026-01-07T18:00", "2026-01-08T00:00", ()),  # to 6 PM on the dot
        ("2026-01-07T18:00", "2026-01-08T00:01", (1,)),
        ("2026-01-07T14:59", "2026-01-07T20:00", (0,)),  # from 8:59 AM Wednesday
        ("2026-01-07T15:00", "2026-01-07T20:00", ()),  # from 9 AM: too late for the day
        ("2026-01-08T14:59", "2026-01-09T00:00", (1,)),
        ("2026-01-08T15:00", "2026-01-09T00:00", ()),  # and Friday is no day of the file
        ("2026-01-07T06:00", "2026-01-08T12:00", (0, 1)),
        ("2026-01-07T18:00", None, (1,)),  # with no end it goes on
    ],
)
def test_the_hours_are_the_ones_that_count_for_a_day(
    model: ServeModel, onset: str, ends: str | None, on: tuple[int, ...]
) -> None:
    heads = heads_of(watch(onset=onset, ends=ends))
    named = DayWatch(alert="winter_storm_watch", at=world.utc(onset))
    assert watches_of(model, heads).districts == {(i, d): named for i in HIT for d in on}


def test_each_school_by_its_own_clock(model: ServeModel) -> None:
    """From 9:30 AM Thursday in Missouri, which is 8:30 AM in Utah: too late for Missouri's day,
    and out for Utah's district and its private school."""
    assert model.time_zone[4] == "America/Denver"
    assert model.private is not None
    assert model.private.time_zone[2] == "America/Denver"
    heads = heads_of(watch(ugcs=("MOZ028", "UTZ105"), onset="2026-01-08T15:30"))
    named = DayWatch(alert="winter_storm_watch", at=world.utc("2026-01-08T15:30"))
    found = watches_of(model, heads)
    assert found.districts == {(4, 1): named}
    assert found.schools == {(2, 1): named}


def test_a_watch_that_is_over_or_not_sent_yet_names_nothing(model: ServeModel) -> None:
    heads = heads_of(watch(onset="2026-01-07T06:00", ends="2026-01-07T13:00"))
    end = world.utc("2026-01-07T13:00")
    assert watches_of(model, heads, end - timedelta(minutes=1)).districts
    assert watches_of(model, heads, end) == NO_WATCHES
    assert watches_of(model, heads, world.utc("2026-01-07T08:59")) == NO_WATCHES


def test_over_half_of_a_district_s_schools_as_for_a_class(model: ServeModel) -> None:
    """The two schools of district 1 in zones of their own. Of two watches the storm watch is named
    before the cold one, and of one kind the earliest start."""
    zones, one, two = by_school(), ("MOZ000",), ("MOZ001",)
    later = "2026-01-08T06:00"
    cold = DayWatch(alert="extreme_cold_watch", at=world.utc(EVENING))

    def named(*features: dict[str, Any], share: float = SHARE) -> DayWatch | None:
        found = watches_of(model, heads_of(*features), ugcs=zones, share=share)
        return found.districts.get((1, 1))

    assert named(watch(ugcs=one)) == FROM_EVENING
    assert named(watch(ugcs=one), watch(etn=3, ugcs=one, onset=later)) == FROM_EVENING
    assert named(watch("EC.A", ugcs=one), watch(ugcs=two)) == FROM_EVENING
    assert named(watch("EC.A", ugcs=one)) == cold
    # Under the share: one school of two where over half is asked.
    assert named(watch(ugcs=one), share=0.6) is None
    assert named(watch(ugcs=one), watch(etn=3, ugcs=two, onset=later), share=0.6) == DayWatch(
        alert="winter_storm_watch", at=world.utc(later)
    )
    # A storm watch for one and a cold watch for the other: together a cold watch's share.
    assert named(watch(ugcs=one), watch("EC.A", ugcs=two), share=0.6) == cold


def test_the_choice_is_the_heads_ups_own_rule(model: ServeModel) -> None:
    """Every pair of heads-ups over district 1's two schools: the watch named is the one the class's
    rule in the heads-ups' order gives (:func:`district_heads_up`) over the watches alone."""
    zones = by_school()
    codes = (None, *sorted(HEADS_UP_BY_CODE))
    for share in (0.5, 0.6):
        for a in codes:
            for b in codes:
                features = [
                    watch(code, 2 + k, ugcs=(f"MOZ00{k}",))
                    for k, code in enumerate((a, b))
                    if code is not None
                ]
                heads = heads_of(*features)
                own = []
                for k in range(2):
                    mine = [
                        item.event
                        for item in heads
                        if f"MOZ00{k}" in item.ugcs and item.event.heads_up in WATCH_NAME
                    ]
                    _w, given = school_state(mine, DAYS[1], "America/Chicago", WINDOW, MORNING)
                    own.append(given)
                expected = WATCH_NAME.get(district_heads_up(own, share))
                found = watches_of(model, heads, ugcs=zones, share=share).districts.get((1, 1))
                assert (None if found is None else found.alert) == expected, (share, a, b)


def test_a_private_school_by_its_own_watch(model: ServeModel) -> None:
    found = watches_of(model, heads_of(watch(ugcs=("MOZ008",))), ugcs=by_school())
    assert found.schools == {(1, 1): FROM_EVENING}
    assert found.districts == {}


def test_a_watch_for_heights_names_only_the_schools_it_reaches(model: ServeModel) -> None:
    high = replace(heads_of(watch())[0], elevation=ElevationLimit((Band(low=5000, high=None),)))
    heights = np.zeros(len(world.SCHOOLS))
    heights[[0, 7]] = 6000.0
    found = watches_on(model, [high], index(), DAYS, MORNING, WINDOW, SHARE, heights, 300.0)
    assert found.districts == {(1, 1): FROM_EVENING}
    assert found.schools == {(0, 1): FROM_EVENING}


# The feed ----------------------------------------------------------------------------------------


def zones_of(heads: Sequence[LiveEvent]) -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    for item in heads:
        found.setdefault(item.event.start.isoformat()[:16], set()).update(item.ugcs)
    return found


@pytest.mark.parametrize("action", ["UPG", "CAN", "EXP"])
def test_a_message_that_ends_a_watch_ends_it_in_its_zones(action: str) -> None:
    """The feed may hold the watch's older message for a day more."""
    both = ("MOZ028", "KSZ104")
    first = watch(ugcs=both, sent="2026-01-07T04:00")
    ended = watch(action=action, ugcs=("MOZ028",), sent="2026-01-07T10:00")
    assert zones_of(heads_of(first, ended)) == {EVENING: {"KSZ104"}}
    assert zones_of(heads_of(ended, first)) == {EVENING: {"KSZ104"}}
    assert heads_of(ended) == []
    # A message whose type is Cancel, and one sent before the watch came back.
    called_off = {**ended, "properties": {**ended["properties"], "messageType": "Cancel"}}
    assert zones_of(heads_of(first, called_off)) == {EVENING: {"KSZ104"}}
    again = watch(action="EXA", ugcs=("MOZ028",), sent="2026-01-07T10:30")
    assert zones_of(heads_of(first, ended, again)) == {EVENING: {"KSZ104", "MOZ028"}}
    # A test message says nothing.
    test = {**ended, "properties": {**ended["properties"], "status": "Test"}}
    assert zones_of(heads_of(first, test)) == {EVENING: set(both)}


def test_the_newest_message_gives_the_start() -> None:
    """A watch moved from Wednesday evening to noon Thursday: nothing says it is out for Thursday's
    own hours any more."""
    moved = watch(action="CON", onset="2026-01-08T18:00", sent="2026-01-07T10:00")
    assert zones_of(heads_of(watch(), moved)) == {"2026-01-08T18:00": {"MOZ028"}}
    assert len(live_heads_ups(feed_of([watch(), moved], MORNING))) == 2


# The file ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("which", ["model", "classed"])
def test_the_file_with_the_field_differs_in_the_field_alone(
    which: str, request: pytest.FixtureRequest
) -> None:
    """A watch over Missouri and Kansas on both days, and an advisory that counts in Kansas."""
    built: ServeModel = request.getfixturevalue(which)
    features = [
        watch(ugcs=("MOZ028", "KSZ104"), onset="2026-01-07T06:00"),
        alert(ugcs=("KSZ104",), onset="2026-01-07T06:00"),
    ]
    feed = feed_of(features, MORNING)
    events, watches = live_events(feed), watches_of(built, heads_ups_out(feed))
    named = DayWatch(alert="winter_storm_watch", at=world.utc("2026-01-07T06:00"))
    assert watches.districts == {(i, d): named for i in (0, *HIT) for d in (0, 1)}
    plain, found = file_of(built, events), file_of(built, events, watches=watches)
    said: set[tuple[int, int]] = set()
    for entry, before in zip(found.districts, plain.districts, strict=True):
        for d, (day, was) in enumerate(zip(entry.days, before.days, strict=True)):
            assert isinstance(day, Forecast)
            assert isinstance(was, Forecast)
            assert day.model_copy(update={"why": was.why}) == was
            assert day.why.model_copy(update={"watch": None}) == was.why
            if day.why.watch is not None:
                assert day.why.watch == named
                said.add((entry.district, d))
    # Kansas on Wednesday has a class: it says the advisory, and no watch.
    assert said == {(0, 1), *((i, d) for i in HIT for d in (0, 1))}
    # The bytes: the field taken away, by the file's own reader, by the goldens' helper and as
    # text, gives the file made without it.
    data, bare = found.to_json_bytes(), plain.to_json_bytes()
    assert PredictionsFile.from_json_bytes(data) == found
    assert without_watch(found).to_json_bytes() == bare
    assert without_watch(plain) is plain
    assert without_alert_from(found) is found
    assert without_alert_over(found) is found
    assert (world.says_watch(data), world.says_watch(bare)) == (True, False)
    assert world.before_alert_out(data) == world.before_alert_out(bare)
    assert [cli.WATCH.sub(b"", day) for day in days_of(found)] == days_of(plain)
    text = b',"watch":{"alert":"winter_storm_watch","at":"2026-01-07T06:00:00Z"}'
    assert len(text) == 67
    assert data.count(text) == len(said) + sum(
        isinstance(day, Forecast) and day.why.watch is not None for day in found.outlooks
    )


def test_an_older_reader_of_a_newer_file_and_a_newer_reader_of_an_older_one(
    model: ServeModel,
) -> None:
    """A file with no watch is, byte for byte, one from before the field: it reads as a day with
    none. A file with one is that file and the key ``watch`` in its days' why, no more."""
    watches = watches_of(model, heads_of(watch()))
    new, old = (
        json.loads(file_of(model, [], watches=named).to_json_bytes())
        for named in (watches, NO_WATCHES)
    )
    for file in (new, old):
        days = [d for e in file["districts"] for d in e["days"]] + file["outlooks"]
        assert any("watch" in day["why"] for day in days) is (file is new)
        assert {key for day in days for key in day["why"]} <= {"base", "reasons", "watch"}
    for entry in new["districts"]:
        for day in entry["days"]:
            day["why"].pop("watch", None)
    assert new["districts"] == old["districts"]


def test_a_day_off_names_none_and_the_day_after_one_keeps_it(model: ServeModel) -> None:
    now = world.utc("2026-01-09T14:00:00")
    days = (date(2026, 1, 9), date(2026, 1, 10))
    saturday = heads_of(
        watch(sent="2026-01-09T12:00", onset="2026-01-10T06:00", ends="2026-01-11T00:00"), now=now
    )
    watches = watches_of(model, saturday, now, days=days)
    assert {d for _i, d in watches.districts} == {1}
    classes, private = unit_classes(model, [], index(), days, now, WINDOW, SHARE)
    made = forecast_file(
        model, classes, days, now, closed_on=lambda _d: None, last=None, private_classes=private,
        watches=watches,
    )  # fmt: skip
    assert {entry.days[1].state for entry in made.districts} == {"no_threat"}
    assert not world.says_watch(made.to_json_bytes())

    watches, closed = watches_of(model, heads_of(watch())), frozenset(HIT)

    def after(**kwargs: Any) -> PredictionsFile:
        classes, private = unit_classes(model, [], index(), DAYS, MORNING, WINDOW, SHARE)
        return forecast_file(
            model, classes, DAYS, MORNING, closed_on=lambda _d: closed, last=None,
            private_classes=private, **kwargs,
        )  # fmt: skip

    said = after(watches=watches)
    assert world.says_watch(said.to_json_bytes())
    assert without_watch(said) == after()


def test_a_day_its_unit_said_is_on_names_no_watch(model: ServeModel) -> None:
    """The word that school is on holds the day at the floor whatever alert comes. The page says of
    a watch that a warning would raise the chance, so it is given none there: a district and a
    private school, on a plain day (already at the floor, so with no line that says so) and right
    after a closing. A unit that said nothing keeps its watch, and a warning raises it alone."""
    watches = watches_of(model, heads_of(watch()))
    assert {(HIT[0], 1), (HIT[1], 1)} <= set(watches.districts)
    assert {(0, 1), (1, 1)} == set(watches.schools)
    assert model.private is not None
    position = int(model.private.positions[0])
    said = SaidOpen(
        districts={DAYS[1]: frozenset({HIT[0]})}, schools={DAYS[1]: frozenset({position})}
    )
    warned = live_events(feed_of([watch("WS.W")], MORNING))
    for closed in (frozenset[int](), frozenset(HIT)):

        def made(events: Sequence[LiveEvent], closed: frozenset[int] = closed) -> PredictionsFile:
            classes, private = unit_classes(model, events, index(), DAYS, MORNING, WINDOW, SHARE)
            return forecast_file(
                model, classes, DAYS, MORNING, closed_on=lambda _d: closed, last=None,
                private_classes=private, watches=NO_WATCHES if events else watches, said=said,
            )  # fmt: skip

        def district(file: PredictionsFile, i: int) -> Forecast:
            day = file.districts[i].days[1]
            assert isinstance(day, Forecast)
            return day

        def school(file: PredictionsFile, i: int) -> Forecast:
            day = file.outlooks[file.schools[i].days[1]]
            assert isinstance(day, Forecast)
            return day

        file, storm = made([]), made(warned)
        for day, other in (
            (district(file, HIT[0]), district(file, HIT[1])),
            (school(file, 0), school(file, 1)),
        ):
            assert day.why.watch is None
            assert day.p_no_school == serve.FLOOR
            assert other.why.watch == FROM_EVENING
        assert district(storm, HIT[0]).p_no_school == serve.FLOOR
        assert school(storm, 0).p_no_school == serve.FLOOR
        assert district(storm, HIT[1]).p_no_school > district(file, HIT[1]).p_no_school


def test_every_day_with_no_class_takes_it_whatever_its_steps() -> None:
    """As a late alert's words (``test_alert_from.py``): the base and the steps are what they were,
    and a late alert out on the day stays beside it."""
    quiet, day_after = Situation(WeatherClass.NONE), Situation(WeatherClass.NONE, after=True)
    late = {"alert_out": True, "alert_from": {"alert": "advisory", "at": "2026-01-07T16:00:00Z"}}

    def said(cell: serve._Cell, situation: Situation, **kwargs: Any) -> Forecast:
        def day(found: DayWatch | None) -> Forecast:
            return serve._forecast(cell, situation, DAYS[1], None, MORNING, watch=found, **kwargs)

        assert day(FROM_EVENING).model_copy(update={"why": day(None).why}) == day(None)
        assert day(FROM_EVENING).why.model_copy(update={"watch": None}) == day(None).why
        return day(FROM_EVENING)

    def cell(**kwargs: Any) -> serve._Cell:
        parts: dict[str, Any] = {
            "p": 0.41, "q": 0.1, "own": False, "scope": "state", "counted": quiet,
            "live": False, "records": {}, "of": "districts",
        }  # fmt: skip
        return serve._Cell(**{**parts, **kwargs})

    snow_line = SnowTotalReason(kind="snow_total", points=9, low=2.0, high=4.0, overnight=True,
                                against="none")  # fmt: skip
    raised = Moved(p_no_school=0.5, p_delay=0.1, reasons=(snow_line,))
    both = Why.model_validate({"base": {"kind": "similar_days", "points": 1}, **late})
    for made in (
        said(cell(), quiet),
        said(cell(own=True), quiet),
        said(cell(after="MO", counted=day_after), day_after),
        said(cell(after="MO", counted=day_after, lent=True), day_after),
        said(cell(), quiet, adjusted=raised),
        said(cell(), quiet, alert_out=True, alert_from=both.alert_from),
    ):
        assert made.why.watch == FROM_EVENING
    assert made.why.alert_from == both.alert_from
    # A late alert is named only on a day that says an alert is out, a watch beside it or not.
    alone = serve._forecast(
        cell(), quiet, DAYS[1], None, MORNING, watch=FROM_EVENING, alert_from=both.alert_from
    )
    assert (alone.why.alert_out, alone.why.alert_from) == (False, None)
    # A day whose class counts never says it.
    for weather in WeatherClass:
        if weather is not WeatherClass.NONE:
            counted = Situation(weather)
            day = serve._forecast(
                cell(counted=counted), counted, DAYS[1], None, MORNING, watch=FROM_EVENING
            )
            assert day.why.watch is None


def test_the_schema_refuses_a_watch_beside_an_alert_that_counts() -> None:
    for base in (
        PooledBase(kind="pooled", points=1, scope="state"),
        SimilarDaysBase(kind="similar_days", points=1),
        StateRecordBase(kind="state_record", points=32, state="MO"),
    ):
        assert Why(base=base, watch=FROM_EVENING).watch == FROM_EVENING
        assert Why(base=base, watch=FROM_EVENING, alert_out=True).alert_out
    for named in (
        ClassBase(kind="class", points=45, alert="winter_storm_warning"),
        SimilarDaysBase(kind="similar_days", points=5, weather="advisory"),
        StateRecordBase(kind="state_record", points=39, state="MO", weather="cold"),
    ):
        with pytest.raises(ValueError, match="names a watch"):
            Why(base=named, watch=FROM_EVENING)
    with pytest.raises(ValueError, match="alert"):
        DayWatch(alert="hurricane_watch", at=world.utc(EVENING))  # type: ignore[arg-type]


def test_the_file_refuses_a_watch_that_starts_once_the_hours_are_over(model: ServeModel) -> None:
    good = file_of(model, [], watches=watches_of(model, heads_of(watch()))).to_json_bytes()
    at = b'"at":"2026-01-08T00:00:00Z"'
    assert world.says_watch(good.replace(at, b'"at":"2026-01-08T14:59:00Z"'))
    assert world.says_watch(good.replace(at, b'"at":"2026-01-05T00:00:00Z"'))
    with pytest.raises(ValueError, match="once the day's hours are over"):
        PredictionsFile.from_json_bytes(good.replace(at, b'"at":"2026-01-08T15:00:00Z"'))
    # The private schools' days are held to their own zone the same way.
    document = json.loads(good)
    for entry in document["districts"]:
        for day in entry["days"]:
            day["why"].pop("watch", None)
    text = json.dumps(document, sort_keys=True, separators=(",", ":")).encode()
    assert world.says_watch(text)
    with pytest.raises(ValueError, match="once the day's hours are over"):
        PredictionsFile.from_json_bytes(text.replace(at, b'"at":"2026-01-08T15:00:00Z"'))


# The pass ----------------------------------------------------------------------------------------


MISSOURI: Final = ("2900001", "2900002", "2900003")


def named_on(data: bytes) -> dict[tuple[str, int], Any]:
    """The watches the districts' days name in a published file."""
    return {
        (world.DISTRICTS[entry["district"]], d): day["why"]["watch"]
        for entry in json.loads(data)["districts"]
        for d, day in enumerate(entry["days"])
        if "watch" in day["why"]
    }


def test_passes_name_a_watch_until_it_is_upgraded_or_gone(capsys: Any) -> None:
    """A pass with the watch, one after it became a warning that counts (the watch's old message
    still in the feed), and one with nothing in the feed."""
    clock = Clock([watch(ugcs=("MOZ028", "KSZ104"))], MORNING)
    run, host = running(clock)
    assert cli.one_pass(run) == 0
    given = {"alert": "winter_storm_watch", "at": "2026-01-08T00:00:00Z"}
    assert named_on(host.files[KEY]) == {(leaid, 1): given for leaid in ("2000004", *MISSOURI)}
    line = "predict: watch: 4 district-days and 2 private school days name a watch"
    assert line in capsys.readouterr().out
    clock.features = [
        clock.features[0],
        watch(action="UPG", ugcs=("MOZ028",), sent="2026-01-07T17:00"),
        alert("WS.W", 9, sent="2026-01-07T17:00", onset=EVENING, ends="2026-01-09T00:00"),
    ]
    clock.now = world.utc("2026-01-07T17:05:00")
    assert cli.one_pass(run) == 0
    assert named_on(host.files[KEY]) == {("2000004", 1): given}  # Kansas: no warning, still a watch
    found = PredictionsFile.from_json_bytes(host.files[KEY])
    for entry in found.districts[1:4]:
        day = entry.days[1]
        assert isinstance(day, Forecast)
        assert getattr(day.why.base, "alert", None) == "winter_storm_warning"
    # The watch leaves the feed with nothing in its place: no memory keeps it.
    clock.features, clock.now = [], world.utc("2026-01-07T17:25:00")
    capsys.readouterr()
    assert cli.one_pass(run) == 0
    assert named_on(host.files[KEY]) == {}
    assert "predict: watch:" not in capsys.readouterr().out


def test_a_watch_moves_no_chance_no_memory_and_no_pass() -> None:
    """The same passes with the watch in the feed and without: the same file once the field is
    taken out, the same memory and the same digest of what makes a pass run."""
    late = alert(ugcs=("UTZ105",))
    made: list[tuple[bytes, Any, Any, Any]] = []
    for features in ([watch(), late], [late]):
        run, host = running(Clock(features, MORNING))
        assert cli.one_pass(run) == 0
        state = run.state
        made.append((host.files[KEY], state.memory, state.alerts_digest, state.alert_starts))
    assert world.says_watch(made[0][0])
    assert world.says_alert_from(made[0][0])
    without = without_watch(PredictionsFile.from_json_bytes(made[0][0])).to_json_bytes()
    assert (without, *made[0][1:]) == made[1]
    kept = Memory(30)
    assert kept.update(live_events(feed_of([watch()], MORNING)), MORNING) == []
    assert alerts_digest(live_events(feed_of([watch()], MORNING))) == alerts_digest([])


# The size ----------------------------------------------------------------------------------------


def all_words(classed: ServeModel) -> tuple[list[LiveEvent], AlertsFrom, AlertsOver, Watches]:
    """A day in Missouri with a late alert, one in Kansas whose warning is over, and a watch for the
    next day over both."""
    features = [
        alert(),
        alert("WS.W", 9, ("KSZ104",), sent="2026-01-06T20:00", onset="2026-01-07T00:00",
              ends="2026-01-07T10:00"),
        watch(ugcs=("MOZ028", "KSZ104")),
    ]  # fmt: skip
    feed: ActiveFeed = parse_active(world.feed_bytes(features, MORNING.isoformat()))
    events = live_events(feed)
    classes, private = unit_classes(classed, events, index(), DAYS, MORNING, WINDOW, SHARE)
    over = alerts_over(classed, events, index(), DAYS, MORNING, WINDOW, SHARE, classes, private)
    return events, late_of(classed, events), over, watches_of(classed, heads_ups_out(feed))


def test_the_words_never_cost_the_file_anything_else(
    classed: ServeModel, capsys: pytest.CaptureFixture[str]
) -> None:
    """The watch gives way first, then the late alert's name, then the word that one is over."""
    events, late, over, watches = all_words(classed)
    bare = file_of(classed, events).to_json_bytes()
    flagged = file_of(classed, events, alert_over=over).to_json_bytes()
    dated = file_of(classed, events, alert_over=over, alert_from=late).to_json_bytes()
    found = file_of(classed, events, alert_over=over, alert_from=late, watches=watches)
    data = found.to_json_bytes()
    assert len(bare) < len(flagged) < len(dated) < len(data)
    tried: list[serve.Fit] = []

    def make(fit: serve.Fit, _nights: Any) -> PredictionsFile:
        tried.append(fit)
        return found

    def lighter(made: PredictionsFile) -> PredictionsFile | None:
        """As the pass's own (``cli._pass_file``)."""
        for thinner in (without_watch, without_alert_from, without_alert_over):
            if (thin := thinner(made)) is not made:
                return thin
        return None

    def fitted(raw: int, give: Callable[..., PredictionsFile] = make) -> bytes:
        tried.clear()
        limited = world.CONFIG.serve.model_copy(update={"budget_raw_bytes": raw})
        _made, written, _size, _withheld = cli.fitted(give, limited, NO_NIGHTS, lighter=lighter)
        assert tried == [serve.Fit.WHOLE]
        return written

    assert fitted(len(data)) == data
    assert capsys.readouterr().err == ""
    for rooms, expected, words in (
        ((len(data) - 1, len(dated)), dated, "with the watches named; published it with no watch"),
        ((len(dated) - 1, len(flagged)), flagged, "with no watch named and no late alert named\n"),
        ((len(flagged) - 1, len(bare)), bare, "no late alert named and none said to be over\n"),
    ):
        for room in rooms:
            assert fitted(room) == expected
            assert words in capsys.readouterr().err


def test_the_pass_s_own_file_gives_up_the_watch_first(capsys: pytest.CaptureFixture[str]) -> None:
    def published(raw: int | None) -> bytes:
        run, host = running(Clock([alert(), watch()], MORNING))
        if raw is not None:
            serving = run.config.serve.model_copy(update={"budget_raw_bytes": raw})
            run.config = run.config.model_copy(update={"serve": serving})
        assert cli.one_pass(run) == 0
        return host.files[KEY]

    whole = published(None)
    assert world.says_watch(whole)
    assert world.says_alert_from(whole)
    capsys.readouterr()
    thin = published(len(whole) - 1)
    assert thin == without_watch(PredictionsFile.from_json_bytes(whole)).to_json_bytes()
    assert world.says_alert_from(thin)
    said = capsys.readouterr()
    assert "published it with no watch named\n" in said.err
    assert "predict: watch:" not in said.out
    assert "predict: late alert:" in said.out


def test_the_pass_s_own_file_gives_up_the_cold_at_7_am_before_the_watch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The order the docs give, one word at a time: how cold it feels at 7 AM, the watch, then the
    late alert."""
    monkeypatch.setattr(
        cli, "_feels", lambda _run, _model, days, _forecasts: {(0, day): -12 for day in days}
    )

    def published(raw: int | None) -> bytes:
        run, host = running(Clock([alert(), watch()], MORNING))
        if raw is not None:
            serving = run.config.serve.model_copy(update={"budget_raw_bytes": raw})
            run.config = run.config.model_copy(update={"serve": serving})
        assert cli.one_pass(run) == 0
        return host.files[KEY]

    whole = published(None)
    file = without_feels(PredictionsFile.from_json_bytes(whole))
    no_feels = file.to_json_bytes()
    file = without_watch(file)
    no_watch = file.to_json_bytes()
    no_late = without_alert_from(file).to_json_bytes()
    assert len(whole) > len(no_feels) > len(no_watch) > len(no_late)
    assert published(len(whole) - 1) == no_feels
    assert published(len(no_feels)) == no_feels
    assert published(len(no_feels) - 1) == no_watch
    assert published(len(no_watch) - 1) == no_late


def test_the_words_never_overflow_the_private_schools_table(
    classed: ServeModel, monkeypatch: pytest.MonkeyPatch
) -> None:
    events, late, over, watches = all_words(classed)
    # One school's days alone say each: its outlooks part from its neighbor's.
    one = AlertsFrom(late.districts, {(0, 0): late.schools[0, 0]})
    watched = Watches(watches.districts, {(0, 1): FROM_EVENING})
    apart = AlertsOver(over.districts, frozenset({(1, 0)}))
    plain = file_of(classed, events)
    dated = file_of(classed, events, alert_from=one)
    named = file_of(classed, events, alert_from=one, watches=watched)
    assert len(named.outlooks) == len(dated.outlooks) + 1 == len(plain.outlooks) + 2
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(dated.outlooks))
    held = file_of(classed, events, alert_from=one, watches=watched)
    assert (held.schools, held.outlooks) == (dated.schools, dated.outlooks)
    assert held.districts == named.districts  # the districts' days still name the watch
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(plain.outlooks))
    for kwargs in (
        {"watches": watched},
        {"alert_from": one, "watches": watched},
        {"alert_over": apart, "alert_from": one, "watches": watched},
    ):
        assert file_of(classed, events, **kwargs).schools == plain.schools
    monkeypatch.setattr(serve, "MAX_OUTLOOKS", len(plain.outlooks) - 1)
    for kwargs in ({"watches": watched}, {"alert_from": one, "watches": watched}, {}):
        with pytest.raises(TableError):
            file_of(classed, events, **kwargs)


def test_the_projection_of_the_test_version_s_file_leaves_the_words_out(model: ServeModel) -> None:
    feed = feed_of([alert(), watch()], MORNING)
    events = live_events(feed)
    made = file_of(
        model, events, alert_from=late_of(model, events),
        watches=watches_of(model, heads_ups_out(feed)),
    )  # fmt: skip
    data = made.to_json_bytes()
    assert len(cli.WATCH.findall(data)) >= len(HIT)
    thin = cli.ALERT_FROM.sub(b"", cli.WATCH.sub(b"", data))
    assert b'"watch"' not in thin
    assert b'"alert_from"' not in thin
    bare = file_of(model, events)
    assert days_of(bare) == [
        cli.ALERT_FROM.sub(b"", cli.WATCH.sub(b"", day)) for day in days_of(made)
    ]
    assert alerts_out(model, events, index(), MORNING, SHARE).districts == frozenset(HIT)

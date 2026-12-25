"""One serving pass over the synthetic world."""

import itertools
import re
from collections.abc import Callable
from dataclasses import replace
from datetime import date, time
from pathlib import Path

import numpy as np
import numpy.typing as npt
import pytest
from pydantic import ValidationError

from predict import world
from snowlight.predict import frozen, record
from snowlight.predict import serve as serve_module
from snowlight.predict.alerts_live import LiveEvent, UgcIndex, live_events
from snowlight.predict.artifact import SITUATION_KEYS, RecordDay
from snowlight.predict.config import PredictConfig
from snowlight.predict.serve import (
    SITUATION_POSITION,
    DeployedDirectory,
    ServeError,
    ServeModel,
    alerts_out,
    build_model,
    closed_districts,
    district_classes,
    forecast_file,
    morning_minute,
    pass_days,
)
from snowlight.predict.share import says_true as share_says_true
from snowlight.predict.situations import Situation, WeatherClass, Window
from snowlight.predict.why import base_for, record_for, why_for
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.predictions import (
    AlertBase,
    ClassBase,
    DayAfterBase,
    Forecast,
    NoThreat,
    PooledBase,
    PredictionsFile,
    SimilarDaysBase,
    StateRecordBase,
    Why,
)
from snowlight.schemas.vocab import Reason, Status
from snowlight.sources.nws.alerts import parse_active

WINDOW = Window(time(18), time(9), 21)
SHARE = 0.5


LENT = world.day_after_lent(world.CONFIG, "on")
"""The world's config with Missouri's record of the day after lent to every other state."""
FLOOR = world.day_after_lent(world.CONFIG, "alert_days")
"""... lent as the floor under their alert days alone."""
UNLENT = world.day_after_lent(world.CONFIG, "off")
"""... and lent to none."""


def model(config: PredictConfig = world.CONFIG) -> ServeModel:
    return build_model(world.directory(), world.model(), config, lambda _lon, _lat: None)


def index() -> UgcIndex:
    lon, lat = world.lon_lat()
    return UgcIndex.build(lon, lat, world.ugc_areas())


def storm(ugcs: tuple[str, ...] = ("MOZ028",)) -> list[LiveEvent]:
    feed = parse_active(
        world.feed_bytes(
            [
                world.feature(
                    "/O.NEW.KEAX.WS.W.0004.260107T0600Z-260108T0000Z/",
                    ugcs,
                    sent="2026-01-06T20:00:00+00:00",
                    onset="2026-01-07T06:00:00+00:00",
                    ends="2026-01-08T00:00:00+00:00",
                )
            ],
            "2026-01-06T20:05:00+00:00",
        )
    )
    return live_events(feed)


def test_the_model_knows_every_district_and_their_places() -> None:
    built = model()
    assert built.coverage == 1.0
    assert built.time_zone == tuple(world.ZONES[d] for d in world.DISTRICTS)
    # District 2's charter school is not eligible; the private school belongs to none.
    assert built.eligible[2].tolist() == [2]
    assert all(7 not in schools.tolist() for schools in built.eligible)
    assert built.neighbors[1] == (2,)  # district 3 is just over ten miles away
    assert built.neighbors[2] == (1, 3)
    assert 4 not in built.neighbors[1]  # Utah is far away
    assert all(len(near) <= 12 for near in built.neighbors)
    assert (built.p >= 0.01).all()
    assert (built.p <= 0.99).all()


def test_a_district_without_a_time_zone_is_refused() -> None:
    artifact = world.model()
    districts = dict(artifact.districts)
    districts["4900005"] = districts["4900005"].model_copy(update={"time_zone": None})
    bare = artifact.model_copy(update={"districts": districts})
    with pytest.raises(ServeError, match="no time zone"):
        build_model(world.directory(), bare, world.CONFIG, lambda _lon, _lat: None)
    found = build_model(world.directory(), bare, world.CONFIG, lambda _lon, _lat: "America/Denver")
    assert found.time_zone[4] == "America/Denver"


def test_directory_counts_must_agree_with_its_stamp() -> None:
    stamp = DirectoryStamp(generated_on=date(2026, 10, 14), schools=3, districts=5)
    with pytest.raises(ServeError, match="stamp"):
        DeployedDirectory(stamp, world.DISTRICTS, world.points())
    with pytest.raises(ServeError, match="other districts"):
        DeployedDirectory(
            world.STAMP.model_copy(update={"districts": 4}), world.DISTRICTS[:4], world.points()
        )


def test_classes_follow_the_alert_and_the_window() -> None:
    built = model()
    days = [date(2026, 1, 7), date(2026, 1, 8)]
    now = world.utc("2026-01-07T02:00:00")
    classes = district_classes(built, storm(), index(), days, now, WINDOW, SHARE)
    snow = int(WeatherClass.SNOW_WARNING)
    assert classes[:, 0].tolist() == [0, snow, snow, snow, 0]
    assert classes[:, 1].tolist() == [0, 0, 0, 0, 0]  # ends 6 PM on the 7th
    early = world.utc("2026-01-06T19:00:00")  # before it was sent
    assert not district_classes(built, storm(), index(), days, early, WINDOW, SHARE).any()


def test_a_pass_gives_every_school_day_a_chance_and_weekends_none() -> None:
    built = model()
    now = world.utc("2026-01-09T15:00:00")  # a Friday morning in Los Angeles
    days = pass_days(now, world.CONFIG)
    assert days == (date(2026, 1, 9), date(2026, 1, 10))
    classes = district_classes(built, [], index(), days, now, WINDOW, SHARE)
    made = forecast_file(built, classes, days, now, closed_on=lambda _day: None, last=None)
    assert len(made.districts) == len(world.DISTRICTS)
    for entry in made.districts:
        friday, saturday = entry.days
        assert isinstance(friday, Forecast)
        assert isinstance(saturday, NoThreat)
        assert friday.why.total() == round(friday.p_no_school * 100)
        assert friday.reasons == ()
        assert friday.hours is None
        assert friday.buses_at is None
        assert friday.events == ()
    data = made.to_json_bytes()
    assert PredictionsFile.from_json_bytes(data) == made


def test_the_why_names_its_base_and_the_record_comes_before_the_day() -> None:
    built = model()
    now = world.utc("2026-01-07T02:00:00")
    days = (date(2026, 1, 6), date(2026, 1, 7))
    classes = district_classes(built, storm(), index(), days, now, WINDOW, SHARE)
    made = forecast_file(built, classes, days, now, closed_on=lambda _day: None, last=None)
    own = made.districts[1].days[1]
    assert isinstance(own, Forecast)
    assert isinstance(own.why.base, AlertBase)
    assert own.why.base.alert == "winter_storm_warning"
    assert own.why.total() == round(own.p_no_school * 100)
    assert own.p_no_school > 0.3
    assert own.record is not None
    assert own.record.proves == "base"
    assert all(day.day < date(2026, 1, 7) for day in own.record.days)
    pooled = made.districts[3].days[1]
    assert isinstance(pooled, Forecast)
    assert isinstance(pooled.why.base, PooledBase)
    assert pooled.record is None
    assert pooled.why.base.points == round(pooled.p_no_school * 100)


def test_the_day_after_a_closing_and_previous_chances() -> None:
    built = model()
    days = (date(2026, 1, 7), date(2026, 1, 8))
    first_at = world.utc("2026-01-07T02:00:00")
    classes = district_classes(built, storm(), index(), days, first_at, WINDOW, SHARE)
    first = forecast_file(built, classes, days, first_at, closed_on=lambda _day: None, last=None)
    later_at = world.utc("2026-01-07T02:30:00")
    calm = np.zeros_like(classes)
    second = forecast_file(
        built, calm, days, later_at, closed_on=lambda _day: frozenset({1}), last=first
    )
    moved = second.districts[1].days[0]
    assert isinstance(moved, Forecast)
    assert moved.previous is not None
    assert moved.previous.at == first_at
    assert moved.previous.at < second.generated_at
    # The world has no labeled day after a closing: the day after takes the plain day's
    # rates and sentence (its fallback), never an uninformed 1 in 2.
    assert isinstance(moved.why.base, DayAfterBase | PooledBase | SimilarDaysBase)
    assert moved.p_no_school != 0.5
    third = forecast_file(
        built, calm, days, world.utc("2026-01-07T03:00:00"), closed_on=lambda _d: frozenset({1}),
        last=second,
    )  # fmt: skip
    kept = third.districts[1].days[0]
    assert isinstance(kept, Forecast)
    assert kept.previous == moved.previous  # the same percent: the earlier change stands
    other = forecast_file(
        built,
        calm,
        days,
        later_at,
        closed_on=lambda _day: None,
        last=first.model_copy(update={"directory": world.STAMP.model_copy(update={"schools": 9})}),
    )
    assert all(
        isinstance(day, Forecast) and day.previous is None
        for entry in other.districts
        for day in entry.days
    )


@pytest.mark.parametrize("config", [LENT, UNLENT], ids=["lent", "not lent"])
def test_missouri_s_day_after_a_winter_closing_takes_its_record(config: PredictConfig) -> None:
    """SYNTHETIC world: districts 1 to 3 are in Missouri (LEAIDs 29...), district 0 in Kansas.
    A Missouri district closed under a winter alert class the day before, on a day with no
    alert class, publishes Missouri's record (model.day_after), its own; one closed without an
    alert class keeps the chain's day after. A district outside Missouri takes Missouri's record
    as borrowed only while the config lends it
    (test_every_state_s_day_after_a_winter_closing_takes_missouri_s_record and
    test_not_lent_no_other_state_s_day_takes_missouri_s_record)."""
    built = model(config)
    lending = config is LENT
    record = config.model.day_after["mo"]
    assert {i: found.borrowed for i, found in built.after_record.items()} == (
        {0: True, 1: False, 2: False, 3: False, 4: True}
        if lending
        else {1: False, 2: False, 3: False}
    )
    assert built.after_record[3].p == round(record.level, 2)
    days = (date(2026, 1, 7), date(2026, 1, 8))
    at = world.utc("2026-01-07T02:00:00")
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    plain = forecast_file(built, calm, days, at, closed_on=lambda _d: frozenset({0, 3}), last=None)
    made = forecast_file(
        built, calm, days, at, closed_on=lambda _d: frozenset({0, 3}), last=None,
        closed_alerted=lambda _d: frozenset({0, 3}),
    )  # fmt: skip
    after = made.districts[3].days[0]
    assert isinstance(after, Forecast)
    assert after.p_no_school == built.after_record[3].p
    assert after.why.base == StateRecordBase(
        kind="state_record", points=round(record.level * 100), state="MO"
    )
    assert after.why.total() == round(after.p_no_school * 100)
    # Kansas has no record of its own: Missouri's while it is lent, said borrowed, else none.
    kansas = made.districts[0].days[0]
    assert isinstance(kansas, Forecast)
    if lending:
        assert kansas != plain.districts[0].days[0]
        assert kansas.why.base == StateRecordBase(
            kind="state_record", points=round(record.level * 100), state="MO", borrowed=True
        )
    else:
        assert kansas == plain.districts[0].days[0]
    # Closed with no alert class: the chain's day after.
    alone = forecast_file(
        built, calm, days, at, closed_on=lambda _d: frozenset({0, 3}), last=None,
        closed_alerted=lambda _d: frozenset(),
    )  # fmt: skip
    assert alone.districts[3].days[0] == plain.districts[3].days[0]
    # An alert class on the day itself: its class's level, never the record.
    snowy = calm.copy()
    snowy[3, 0] = int(WeatherClass.ADVISORY)
    classed = forecast_file(
        built, snowy, days, at, closed_on=lambda _d: frozenset({3}), last=None,
        closed_alerted=lambda _d: frozenset({3}),
    )  # fmt: skip
    day = classed.districts[3].days[0]
    assert isinstance(day, Forecast)
    assert not isinstance(day.why.base, StateRecordBase)
    # The record coming is not a change in the weather: no "Up from" the chain's 1%.
    later = forecast_file(
        built, calm, days, world.utc("2026-01-07T02:30:00"),
        closed_on=lambda _d: frozenset({0, 3}), last=plain,
        closed_alerted=lambda _d: frozenset({0, 3}),
    )  # fmt: skip
    moved = later.districts[3].days[0]
    assert isinstance(moved, Forecast)
    assert moved.p_no_school == built.after_record[3].p
    assert moved.previous is None
    data = made.to_json_bytes()
    assert PredictionsFile.from_json_bytes(data) == made


def test_every_state_s_day_after_a_winter_closing_takes_missouri_s_record() -> None:
    """SYNTHETIC world: district 0 is in Kansas (LEAID 20...), district 4 in Utah (49...);
    neither state has a record of the day after of its own. While the config lends it
    (``model.day_after_lent`` on, the lead's ruling of Dec 15, 2026), each takes Missouri's on the
    same rule as a Missouri district: closed under a winter alert class the day before, no alert
    class today, Missouri's share (32% from 1,586 of 4,882 in the config) with a base that names
    Missouri's record and says it is borrowed; open the day before, the chain's day after as
    before; an alert class today, its class's chance."""
    built = model(LENT)
    record = LENT.model.day_after["mo"]
    for i in (0, 4):
        lent = built.after_record[i]
        assert (lent.state, lent.borrowed, lent.level) == ("MO", True, record.level)
        assert (lent.closed, lent.days) == (record.closed, record.days)
        assert lent.p == built.after_record[3].p == round(record.level, 2)
    days = (date(2026, 1, 7), date(2026, 1, 8))
    at = world.utc("2026-01-07T02:00:00")
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)

    def tuesday(day: date) -> frozenset[int]:
        """Closed on Tuesday Jan 6 only."""
        return frozenset({0, 4}) if day == date(2026, 1, 6) else frozenset()

    plain = forecast_file(built, calm, days, at, closed_on=tuesday, last=None)
    made = forecast_file(
        built, calm, days, at, closed_on=tuesday, last=None, closed_alerted=tuesday
    )
    points = round(record.level * 100)
    for i in (0, 4):
        day = made.districts[i].days[0]
        assert isinstance(day, Forecast)
        assert day.p_no_school == built.after_record[i].p == 0.32
        assert day.why.base == StateRecordBase(
            kind="state_record", points=points, state="MO", borrowed=True
        )
        assert day.why.total() == round(day.p_no_school * 100)
        before = plain.districts[i].days[0]
        assert isinstance(before, Forecast)
        assert before.p_no_school == 0.01
    # The districts not closed the day before, and Thursday (open Wednesday), are as before.
    for i in (1, 2, 3):
        assert made.districts[i] == plain.districts[i]
    for entry, unmade in zip(made.districts, plain.districts, strict=True):
        assert entry.days[1] == unmade.days[1]
    assert made.schools == plain.schools
    assert made.outlooks == plain.outlooks
    data = made.to_json_bytes()
    assert PredictionsFile.from_json_bytes(data) == made

    # Closed the day before with no alert class, or open while a Missouri district closed
    # under one: as before.
    def on_tuesday(units: frozenset[int]) -> Callable[[date], frozenset[int]]:
        return lambda day: units if day == date(2026, 1, 6) else frozenset()

    for closed, alerted in ((frozenset({0, 4}), frozenset()), (frozenset({3}), frozenset({3}))):
        same = forecast_file(
            built, calm, days, at, closed_on=on_tuesday(closed), last=None,
            closed_alerted=on_tuesday(alerted),
        )  # fmt: skip
        unflagged = forecast_file(built, calm, days, at, closed_on=on_tuesday(closed), last=None)
        for i in (0, 4):
            assert same.districts[i] == unflagged.districts[i]
    # An alert class today: its class's chance, never the record.
    snowy = calm.copy()
    snowy[0, 0] = int(WeatherClass.ADVISORY)
    snowy[4, 0] = int(WeatherClass.SNOW_WARNING)
    classed = forecast_file(
        built, snowy, days, at, closed_on=tuesday, last=None, closed_alerted=tuesday
    )
    unlent = forecast_file(built, snowy, days, at, closed_on=tuesday, last=None)
    for i in (0, 4):
        day = classed.districts[i].days[0]
        assert isinstance(day, Forecast)
        assert not isinstance(day.why.base, StateRecordBase)
        assert day == unlent.districts[i].days[0]
    # The record coming is not a change in the weather: no "Up from" the chain's 1%.
    later = forecast_file(
        built, calm, days, world.utc("2026-01-07T02:30:00"), closed_on=tuesday, last=plain,
        closed_alerted=tuesday,
    )  # fmt: skip
    moved = later.districts[0].days[0]
    assert isinstance(moved, Forecast)
    assert moved.p_no_school == 0.32
    assert moved.previous is None


def test_every_district_takes_a_record_of_the_day_after_by_its_state() -> None:
    """SYNTHETIC LEAIDs: a Missouri district takes Missouri's own record. While it is lent, a
    Kansas, an Ohio and a Bureau of Indian Education district (59..., no state of its own) take
    Missouri's, borrowed, the same counts; each with its own late-start rate. Lent to the alert days
    alone, those three hold the same one marked as a floor only. Not lent, those three have none,
    and Missouri's is the same. With no record configured, none, lent or not."""
    settings = world.model().settings
    record = LENT.model.day_after["mo"]
    deployed = ("2900001", "2000004", "3900007", "5900008")
    q_rate = np.array([0.1, 0.2, 0.3, 0.4])
    found = serve_module.after_records(deployed, q_rate, LENT, settings)
    assert sorted(found) == [0, 1, 2, 3]
    assert [found[i].borrowed for i in range(4)] == [False, True, True, True]
    for i in range(4):
        assert (found[i].state, found[i].level) == ("MO", record.level)
        assert (found[i].closed, found[i].days) == (record.closed, record.days)
        assert found[i].p == 0.32
        assert found[i].q_rate == q_rate[i]
    assert not any(found[i].floor_only for i in range(4))
    assert serve_module.after_records(deployed, q_rate, UNLENT, settings) == {0: found[0]}
    assert serve_module.after_records(deployed, q_rate, FLOOR, settings) == {
        i: replace(found[i], floor_only=i > 0) for i in range(4)
    }
    for config in (LENT, FLOOR, UNLENT):
        bare = config.model_copy(
            update={"model": config.model.model_copy(update={"day_after": {}})}
        )
        assert serve_module.after_records(deployed, q_rate, bare, settings) == {}


def test_another_state_s_borrowed_record_is_served_by_missouri_s_calendar() -> None:
    """SYNTHETIC: district 0 (Kansas) had no school under a winter alert class on Friday Jan 15,
    2027. The weekend has no chance; Monday Jan 18 is Martin Luther King Jr. Day, a day off in
    the record's calendar: never served there, and the Tuesday after reads the Friday's closing,
    as for a Missouri district. A closing on a Friday is read by the Monday after the weekend.
    Not lent, each of these days is the chain's."""
    built = model(LENT)
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    asked: list[date] = []

    def alerted(day: date) -> frozenset[int]:
        asked.append(day)
        return frozenset({0}) if day in (date(2027, 1, 15), date(2027, 1, 22)) else frozenset()

    def closed(day: date) -> frozenset[int]:
        return frozenset({0}) if day in (date(2027, 1, 15), date(2027, 1, 22)) else frozenset()

    holiday = (date(2027, 1, 18), date(2027, 1, 19))
    at = world.utc("2027-01-18T02:00:00")
    made = forecast_file(built, calm, holiday, at, closed_on=closed, last=None,
                         closed_alerted=alerted)  # fmt: skip
    plain = forecast_file(built, calm, holiday, at, closed_on=closed, last=None)
    monday, tuesday = made.districts[0].days
    assert asked == [date(2027, 1, 15)]
    assert monday == plain.districts[0].days[0]
    assert isinstance(tuesday, Forecast)
    assert tuesday.why.base == StateRecordBase(
        kind="state_record", points=32, state="MO", borrowed=True
    )
    # A weekend between: Sunday has none, the Monday after takes the record.
    asked.clear()
    weekend = (date(2027, 1, 24), date(2027, 1, 25))
    later = forecast_file(built, calm, weekend, world.utc("2027-01-24T02:00:00"),
                          closed_on=closed, last=None, closed_alerted=alerted)  # fmt: skip
    sunday, next_monday = later.districts[0].days
    assert isinstance(sunday, NoThreat)
    assert isinstance(next_monday, Forecast)
    assert asked == [date(2027, 1, 22)]
    assert next_monday.why.base == StateRecordBase(
        kind="state_record", points=32, state="MO", borrowed=True
    )
    for config in (FLOOR, UNLENT):
        for days, when in ((holiday, at), (weekend, world.utc("2027-01-24T02:00:00"))):
            alone, calmly = (
                forecast_file(model(config), calm, days, when, closed_on=closed, last=None,
                              closed_alerted=known)
                for known in (alerted, None)
            )  # fmt: skip
            assert alone == calmly


def test_not_lent_no_other_state_s_day_takes_missouri_s_record() -> None:
    """SYNTHETIC world, everybody (Kansas, Missouri, Utah) closed under a winter alert class on
    Tuesday Jan 6. With ``model.day_after_lent`` off, Kansas's and Utah's Wednesday is the chain's
    day after: 1%, never on a state record, in every field as with no closing under an alert told.
    An advisory day keeps its class's chance, with no floor. Missouri's days and every private
    school's are the ones of the lent file, to the field. A day that leaves the record since the
    last file, made while it was lent, makes no "Down from": the rule changed, not the weather."""
    lent, alone = model(LENT), model(UNLENT)
    days = (date(2026, 1, 7), date(2026, 1, 8))
    at = world.utc("2026-01-07T02:00:00")
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    advisory = np.full_like(calm, int(WeatherClass.ADVISORY))

    def tuesday(day: date) -> frozenset[int]:
        return frozenset(range(5)) if day == date(2026, 1, 6) else frozenset()

    for classes in (calm, advisory):
        was, now, untold = (
            forecast_file(built, classes, days, at, closed_on=tuesday, last=None,
                          closed_alerted=told)
            for built, told in ((lent, tuesday), (alone, tuesday), (alone, None))
        )  # fmt: skip
        for i in (0, 4):
            assert now.districts[i] == untold.districts[i]
            assert now.districts[i].days[1] == was.districts[i].days[1]
        for i in (1, 2, 3):
            assert now.districts[i] == was.districts[i]
        assert (now.schools, now.outlooks) == (was.schools, was.outlooks)
        if classes is calm:
            for i in (0, 4):
                before, day = was.districts[i].days[0], now.districts[i].days[0]
                assert isinstance(before, Forecast)
                assert isinstance(day, Forecast)
                assert (before.p_no_school, day.p_no_school) == (0.32, 0.01)
                assert not isinstance(day.why.base, StateRecordBase)
                assert day.why.reasons == ()
            assert isinstance(own := now.districts[1].days[0], Forecast)
            assert own.p_no_school == 0.32
        later = forecast_file(
            alone, classes, days, world.utc("2026-01-07T02:30:00"), closed_on=tuesday,
            last=was, closed_alerted=tuesday,
        )  # fmt: skip
        for i in range(5):
            moved = later.districts[i].days[0]
            assert isinstance(moved, Forecast)
            assert moved.previous is None


def test_the_config_says_whether_missouri_s_record_is_lent(tmp_path: Path) -> None:
    """One line of config/predict.yaml, "off", "alert_days" or "on" in its quotes: a file without
    it, with a bare off or on (YAML's false or true) or with another word is refused, never read as
    one of them."""
    shipped = Path(__file__).parents[2] / "config" / "predict.yaml"
    text = shipped.read_text()
    line = re.compile(r'^  day_after_lent: "(off|alert_days|on)" .*\n', re.MULTILINE)
    assert len(line.findall(text)) == 1
    path = tmp_path / "predict.yaml"

    def with_line(put: str) -> Path:
        path.write_text(line.sub(put, text))
        return path

    for to in ("off", "alert_days", "on"):
        found = PredictConfig.load(with_line(f'  day_after_lent: "{to}"\n'))
        assert found.model.day_after_lent == to
        assert found.model.day_after == PredictConfig.load().model.day_after
    for put in (
        "",
        "  day_after_lent: off\n",
        "  day_after_lent: on\n",
        '  day_after_lent: "mo"\n',
    ):
        with pytest.raises(ValidationError, match="day_after_lent"):
            PredictConfig.load(with_line(put))


def test_the_frozen_record_keeps_the_record_s_unrounded_share() -> None:
    """SYNTHETIC: a day served from Missouri's record, its own or lent, freezes the record's share
    before rounding (``pr``) and its late start, not the chain's 1%."""
    built = model(LENT)
    days = (date(2026, 1, 7), date(2026, 1, 8))
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    made = forecast_file(
        built, calm, days, world.utc("2026-01-07T02:00:00"),
        closed_on=lambda _d: frozenset({3}), last=None, closed_alerted=lambda _d: frozenset({3}),
    )  # fmt: skip
    item = made.districts[3].days[0]
    assert isinstance(item, Forecast)
    record = built.after_record[3]
    k = SITUATION_POSITION["none_after"]
    found = frozen._unrounded(built, 3, k, item, None, set())
    assert found == (record.level, (1.0 - item.p_no_school) * record.q_rate)
    assert round(record.level, 2) == item.p_no_school
    # Kansas's borrowed record freezes the same share, with its own late start.
    lent = forecast_file(
        built, calm, days, world.utc("2026-01-07T02:00:00"),
        closed_on=lambda _d: frozenset({0}), last=None, closed_alerted=lambda _d: frozenset({0}),
    )  # fmt: skip
    kansas = lent.districts[0].days[0]
    assert isinstance(kansas, Forecast)
    borrowed = built.after_record[0]
    found = frozen._unrounded(built, 0, k, kansas, None, set())
    assert found == (record.level, (1.0 - kansas.p_no_school) * borrowed.q_rate)
    # Not lent, Kansas's day is the chain's and freezes the chain's own chance, never the share.
    alone = model(UNLENT)
    own = forecast_file(
        alone, calm, days, world.utc("2026-01-07T02:00:00"),
        closed_on=lambda _d: frozenset({0}), last=None, closed_alerted=lambda _d: frozenset({0}),
    ).districts[0].days[0]  # fmt: skip
    assert isinstance(own, Forecast)
    share, _late = frozen._unrounded(alone, 0, k, own, None, set())
    assert share is not None
    assert round(share, 2) <= own.p_no_school == 0.01


def test_missouri_s_record_is_served_by_its_own_calendar() -> None:
    """SYNTHETIC: district 3 (Missouri) had no school under a winter alert class on Friday Jan
    15, 2027. Monday Jan 18 is Martin Luther King Jr. Day, a school day on the site's calendar
    but a day off in the record's: the record is never served on it, and the Tuesday after reads
    the Friday's closing, as the record's pairs do, though the site's day before is Monday."""
    built = model(FLOOR)
    days = (date(2027, 1, 18), date(2027, 1, 19))
    at = world.utc("2027-01-18T02:00:00")
    calm = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    asked: list[date] = []

    def alerted(day: date) -> frozenset[int]:
        asked.append(day)
        return frozenset({3}) if day == date(2027, 1, 15) else frozenset()

    def closed(day: date) -> frozenset[int]:
        return frozenset({3}) if day == date(2027, 1, 15) else frozenset()

    made = forecast_file(built, calm, days, at, closed_on=closed, last=None, closed_alerted=alerted)
    plain = forecast_file(built, calm, days, at, closed_on=closed, last=None)
    monday, tuesday = made.districts[3].days
    assert asked == [date(2027, 1, 15)]
    assert monday == plain.districts[3].days[0]
    assert isinstance(tuesday, Forecast)
    assert isinstance(tuesday.why.base, StateRecordBase)
    assert tuesday.p_no_school == built.after_record[3].p
    # A closing on the holiday itself is not one the record counts: Tuesday reads Friday only.
    asked.clear()

    def on_the_holiday(day: date) -> frozenset[int]:
        asked.append(day)
        return frozenset({3}) if day == date(2027, 1, 18) else frozenset()

    holiday = forecast_file(
        built, calm, days, at, closed_on=on_the_holiday, last=None, closed_alerted=on_the_holiday
    )
    assert date(2027, 1, 15) in asked
    after_holiday = holiday.districts[3].days[1]
    assert isinstance(after_holiday, Forecast)
    assert not isinstance(after_holiday.why.base, StateRecordBase)


def test_a_closing_under_a_tropical_class_is_not_a_winter_closing() -> None:
    """SYNTHETIC: a closing with no reason named counts as weather on any alert-class day (the
    label rule), but the day after a winter closing reads winter classes only: a hurricane or
    tropical storm warning's class is not one."""
    built = model()
    timeline = world.timeline()
    calm: list[WeatherClass | None] = [WeatherClass.NONE] * 5
    tropical = [*calm[:3], WeatherClass.TROPICAL, calm[4]]
    advisory = [*calm[:3], WeatherClass.ADVISORY, calm[4]]
    assert closed_districts(timeline, built, 0.5, tropical) == frozenset({1, 3})
    assert closed_districts(timeline, built, 0.5, tropical, alerted=True) == frozenset()
    assert closed_districts(timeline, built, 0.5, advisory, alerted=True) == frozenset({3})


def test_each_district_is_counted_by_its_own_class_whatever_the_others_are() -> None:
    """SYNTHETIC: every mix of a calm and an advisory day over the five districts, with some
    schools closed for snow and some with no reason named, gives the districts the rule names one
    at a time: no reason named counts in a district under an alert, and in no other."""
    built = model()
    schools = sorted({s for part in built.eligible for s in part.tolist()})
    snow, bare = set(schools[::3]), set(schools[1::3])
    timeline = world.changes_timeline({
        s: ((300, Status.CLOSED, Reason.WINTER_STORM if s in snow else None),)
        for s in sorted(snow | bare)
    })  # fmt: skip
    for mix in itertools.product((WeatherClass.NONE, WeatherClass.ADVISORY), repeat=5):
        for alerted in (False, True):
            expected = set()
            for index, part in enumerate(built.eligible):
                under = mix[index] is WeatherClass.ADVISORY
                shut = [s in snow or (under and s in bare) for s in part.tolist()]
                if shut and (under or not alerted) and sum(shut) >= 0.5 * len(shut):
                    expected.add(index)
            assert closed_districts(timeline, built, 0.5, mix, alerted=alerted) == expected


def test_an_after_base_counts_a_state_s_record_only() -> None:
    after = Situation(WeatherClass.NONE, after=True)
    base = base_for(after, 0.32, False, "state", after="MO")
    assert base == StateRecordBase(kind="state_record", points=32, state="MO")
    with pytest.raises(ValueError, match="after base"):
        base_for(after, 0.32, False, "region", after="MO")
    with pytest.raises(ValueError, match="after base"):
        base_for(Situation(WeatherClass.NONE), 0.32, False, "state", after="MO")
    with pytest.raises(ValueError, match="after base"):
        base_for(after, 0.32, False, "state", after="MO", of="private_schools")
    # Lent to a district of another state: the same base, said borrowed; only the day after's.
    lent = base_for(after, 0.32, False, "state", after="MO", lent=True)
    assert lent == StateRecordBase(kind="state_record", points=32, state="MO", borrowed=True)
    assert why_for(after, 0.32, False, "state", after="MO", lent=True).base == lent
    with pytest.raises(ValueError, match="lent to another state"):
        base_for(after, 0.32, False, "state", lent=True)
    with pytest.raises(ValueError, match="lent to another state"):
        StateRecordBase(
            kind="state_record", points=39, state="MO", weather="advisory", borrowed=True
        )
    with pytest.raises(ValueError, match="lent to another state"):
        StateRecordBase(
            kind="state_record", points=98, state="MO", alert="winter_storm_warning", borrowed=True
        )
    assert serve_module.record_state("MO") == "MO"
    with pytest.raises(ServeError, match="no day-after record"):
        serve_module.record_state("KS")


def test_a_winter_alert_out_now_is_said_on_a_day_it_does_not_count_for() -> None:
    """SYNTHETIC: the warning (sent 8 PM Jan 6 UTC, midnight to 6 PM Jan 7 Chicago) reaches
    districts 1 to 3. It is out from when it was sent until it ends, its onset still to come
    included; a district it is out for says so on its days with no alert class, never on a day
    it counts for, and a district it is not out for never says so."""
    built = model()
    events = storm()

    def out_at(when: str) -> frozenset[int]:
        return alerts_out(built, events, index(), world.utc(when), SHARE).districts

    assert out_at("2026-01-06T19:00:00") == set()
    assert out_at("2026-01-07T02:00:00") == {1, 2, 3}
    assert out_at("2026-01-07T23:59:00") == {1, 2, 3}
    assert out_at("2026-01-08T00:00:00") == set()
    now = world.utc("2026-01-07T20:00:00")  # 2 PM Jan 7 in Chicago: the warning is out
    days = (date(2026, 1, 7), date(2026, 1, 8))
    classes = district_classes(built, events, index(), days, now, WINDOW, SHARE)
    out = alerts_out(built, events, index(), now, SHARE)
    made = forecast_file(built, classes, days, now, closed_on=lambda _d: None, last=None,
                         alert_out=out)  # fmt: skip
    for entry in made.districts:
        today, tomorrow = entry.days
        assert isinstance(today, Forecast)
        assert isinstance(tomorrow, Forecast)
        # Jan 7 counts the warning where it reaches: a class day, never "out".
        assert not today.why.alert_out
        # Jan 8 has no class: the warning ends 6 PM Jan 7, out now for districts 1 to 3.
        assert tomorrow.why.alert_out == (entry.district in {1, 2, 3})
    plain = forecast_file(built, classes, days, now, closed_on=lambda _d: None, last=None)
    for mine, theirs in zip(made.districts, plain.districts, strict=True):
        for day, before in zip(mine.days, theirs.days, strict=True):
            assert isinstance(day, Forecast)
            assert isinstance(before, Forecast)
            assert day.model_copy(update={"why": before.why}) == before
            assert day.why.base == before.why.base
            assert day.why.reasons == before.why.reasons
    with pytest.raises(ValueError, match="alert out"):
        Why(base=ClassBase(kind="class", points=45, alert="winter_storm_warning"), alert_out=True)
    # A hurricane or tropical storm warning is not a winter alert: never said to be one out.
    tropical = [replace(item, event=replace(item.event, code="HU.W")) for item in events]
    assert all(item.event.weather is WeatherClass.TROPICAL for item in tropical)
    assert alerts_out(built, tropical, index(), now, SHARE) == serve_module.NO_ALERTS_OUT


def test_why_bases_and_records() -> None:
    snow = Situation(WeatherClass.SNOW_WARNING)
    assert isinstance(base_for(snow, 0.42, own=True, scope="county"), AlertBase)
    assert isinstance(base_for(Situation(WeatherClass.NONE), 0.01, True, "region"), SimilarDaysBase)
    assert isinstance(
        base_for(Situation(WeatherClass.LAKE_SNOW), 0.2, True, "region"), SimilarDaysBase
    )
    after = Situation(WeatherClass.NONE, after=True)
    assert isinstance(base_for(after, 0.3, True, "region"), DayAfterBase)
    pooled = base_for(Situation(WeatherClass.TROPICAL), 0.05, False, "state")
    assert isinstance(pooled, PooledBase)
    assert pooled.alert is None
    with pytest.raises(ValueError, match="scope"):
        base_for(snow, 0.1, False, "planet")  # type: ignore[arg-type]
    assert why_for(snow, 0.07, True, "region").total() == 7
    days = tuple(RecordDay(day=date(2024, 1, d), did="closed") for d in range(1, 11))
    found = record_for(days, date(2024, 1, 10))
    assert found is not None
    assert len(found.days) == 8
    assert found.days[-1].day == date(2024, 1, 9)
    assert record_for(days, date(2023, 1, 1)) is None


def test_no_published_chance_is_an_uninformed_prior() -> None:
    built = model()
    artifact = world.model()
    n = np.zeros(len(SITUATION_KEYS))
    for counted in artifact.districts.values():
        if counted.n is not None:
            n += np.array(counted.n)
    for k, key in enumerate(SITUATION_KEYS):
        if n[k] < artifact.settings.nation_min_days:
            # Not modeled: its fallback's rates, which the nation has days of.
            target = built.effective[k]
            assert target != k, key
            assert n[target] >= artifact.settings.nation_min_days
            assert np.array_equal(built.p[:, k], built.p[:, target])
    assert all(n[target] >= artifact.settings.nation_min_days for target in built.effective)
    # Every pooled base names a level true of it: here no place but the nation has 8 days
    # of snow, so a district without its own record names the nation.
    days = (date(2026, 1, 7), date(2026, 1, 8))
    now = world.utc("2026-01-07T02:00:00")
    classes = district_classes(built, storm(), index(), days, now, WINDOW, SHARE)
    made = forecast_file(built, classes, days, now, closed_on=lambda _day: None, last=None)
    for entry in made.districts:
        for outlook in entry.days:
            if isinstance(outlook, Forecast) and isinstance(outlook.why.base, PooledBase):
                assert outlook.why.base.scope in {"nation", "region", "state", "county", "nearby"}
                assert outlook.why.total() == round(outlook.p_no_school * 100)


def test_a_model_with_a_situation_nothing_backs_is_refused() -> None:
    artifact = world.model()
    bare = artifact.model_copy(
        update={"settings": artifact.settings.model_copy(update={"fallback": {}})}
    )
    with pytest.raises(ServeError, match="no labeled days"):
        build_model(world.directory(), bare, world.CONFIG, lambda _lon, _lat: None)


def built_cells() -> int:
    """The served cells of the world model."""
    return int(model().p.size)


def test_a_model_whose_served_sentence_would_be_false_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """build_model checks every served cell's share against the place it names (on the
    served neighbors and the published chance) and refuses to serve a false one."""
    cells = built_cells()
    calls: list[int] = []

    real = share_says_true

    def one_false(
        points: npt.NDArray[np.int64],
        y: npt.NDArray[np.float64],
        n: npt.NDArray[np.float64],
        almost: float,
    ) -> npt.NDArray[np.bool_]:
        true = real(points, y, n, almost)
        calls.append(int(true.sum()))
        true.flat[0] = False
        return true

    monkeypatch.setattr(serve_module, "says_true", one_false)
    with pytest.raises(ServeError, match="1 served base sentences are not true"):
        build_model(world.directory(), world.model(), world.CONFIG, lambda _lon, _lat: None)
    # Every cell was true before the one turned false.
    assert calls == [cells]


def test_a_closing_with_no_reason_counts_on_an_alert_class_day() -> None:
    """SYNTHETIC: school 4 (district 3's only school) closed with no reason named counts as a
    weather closing on a day the district's class is an alert class, as the label rule does,
    and never on a day with no alert or a class not known."""
    built = model()
    timeline = world.timeline()
    calm: list[WeatherClass | None] = [WeatherClass.NONE] * 5
    assert closed_districts(timeline, built, 0.5, calm) == frozenset({1})
    advisory = [*calm[:3], WeatherClass.ADVISORY, calm[4]]
    assert closed_districts(timeline, built, 0.5, advisory) == frozenset({1, 3})
    unknown: list[WeatherClass | None] = [None] * 5
    assert closed_districts(timeline, built, 0.5, unknown) == frozenset({1})
    assert closed_districts(timeline, built, 0.5) == frozenset({1})
    # A reasoned closing counts on any day, as before.
    assert closed_districts(timeline, built, 0.5, [WeatherClass.NONE] * 5) >= frozenset({1})
    with pytest.raises(ValueError, match="each deployed district"):
        closed_districts(timeline, built, 0.5, [WeatherClass.ADVISORY])


MORNING = 9 * 60 + 30  # the morning read's end, 09:30 local


def test_the_morning_minute_is_the_minute_the_record_reads_a_day_off_at() -> None:
    """The pass reads no part of the record, so it takes the morning read's end from the
    labels' settings: the same minute the record's day off is read at."""
    labels = world.CONFIG.labels
    assert morning_minute(labels) == record.morning_end(labels) == MORNING


def test_a_closing_the_morning_saw_counts_though_its_line_went_dark_that_evening() -> None:
    """SYNTHETIC: a source that swaps a day's line for the next day's before midnight takes the
    day's status back (a dark change at 18:00). The district had no school all the same: a
    school counts when it showed closed or remote at the morning read's end or at the day's
    last change, as the record counts a day off. A school taken back before 09:30 did not."""
    built = model()
    closed, remote, dark = Status.CLOSED, Status.REMOTE, None
    snow = Reason.WINTER_STORM
    timeline = world.changes_timeline({
        0: ((-100, remote, snow), (1080, dark, None)),  # district 1: remote, dark at 18:00
        2: ((300, closed, snow), (1080, dark, None)),  # district 2: closed 05:00, dark 18:00
        4: ((300, closed, snow), (480, dark, None)),  # district 3: taken back at 08:00
        6: ((700, closed, snow),),  # district 4: posted after 09:30 and kept
    })  # fmt: skip
    calm: list[WeatherClass | None] = [WeatherClass.NONE] * 5
    assert closed_districts(timeline, built, SHARE, calm, morning=MORNING) == {1, 2, 4}
    # The last change alone (the rule before Dec 15, 2026) misses the two that went dark.
    assert closed_districts(timeline, built, SHARE, calm) == {4}
    # Under a winter class the day after a winter closing reads them too.
    advisory: list[WeatherClass | None] = [WeatherClass.ADVISORY] * 5
    alerted = closed_districts(timeline, built, SHARE, advisory, alerted=True, morning=MORNING)
    assert alerted == {1, 2, 4}
    # A school whose only change is after 09:30 and is a dark one never had a status.
    late = world.changes_timeline({2: ((700, closed, snow), (1080, dark, None))})
    assert closed_districts(late, built, SHARE, calm, morning=MORNING) == frozenset()


def test_a_closing_counts_by_the_reason_of_the_view_that_shows_it() -> None:
    """SYNTHETIC: each view (09:30, the last change) counts with its own reason: a weather
    reason on any day, no reason named only under an alert class, and a stated cause that is
    not the weather never."""
    built = model()
    closed, dark = Status.CLOSED, None
    snow, outage = Reason.WINTER_STORM, Reason.POWER_OUTAGE
    timeline = world.changes_timeline({
        5: ((300, closed, snow), (700, closed, outage)),  # district 0: snow at 09:30
        0: ((300, closed, outage), (700, closed, snow)),  # district 1: snow at the end
        2: ((300, closed, None), (1080, dark, None)),  # district 2: no reason at 09:30
        4: ((300, closed, outage), (1080, dark, None)),  # district 3: an outage at 09:30
    })  # fmt: skip
    calm: list[WeatherClass | None] = [WeatherClass.NONE] * 5
    advisory: list[WeatherClass | None] = [WeatherClass.ADVISORY] * 5
    unknown: list[WeatherClass | None] = [None] * 5
    assert closed_districts(timeline, built, SHARE, calm, morning=MORNING) == {0, 1}
    assert closed_districts(timeline, built, SHARE, unknown, morning=MORNING) == {0, 1}
    assert closed_districts(timeline, built, SHARE, advisory, morning=MORNING) == {0, 1, 2}
    assert closed_districts(timeline, built, SHARE, morning=MORNING) == {0, 1}
    assert closed_districts(timeline, built, SHARE, calm) == {1}


def test_the_day_after_comes_from_the_live_day_timeline() -> None:
    built = model()
    assert closed_districts(world.timeline(), built, 0.5) == frozenset({1})
    other = world.STAMP.model_copy(update={"generated_on": date(2026, 9, 25)})
    # A timeline of another directory that shows a closing cannot be read against this one:
    # the pass goes dark rather than drop the day after.
    with pytest.raises(ServeError, match="another directory"):
        closed_districts(world.timeline(other), built, 0.5)
    quiet = world.timeline(other).model_copy(
        update={"gaps": (), "counts": (), "minutes": (), "statuses": (), "reasons": (),
                "shifts": (), "clocks": ()}
    )  # fmt: skip
    assert closed_districts(quiet, built, 0.5) == frozenset()
    # The same stamp with another content digest is another directory too.
    digested = DeployedDirectory(
        built.directory.stamp, built.directory.district_ids, built.directory.points, "a" * 64
    )
    moved = build_model(digested, world.model(), world.CONFIG, lambda _lon, _lat: None)
    with pytest.raises(ServeError, match="another directory"):
        closed_districts(
            world.timeline().model_copy(update={"content_sha256": "b" * 64}), moved, 0.5
        )
    assert closed_districts(
        world.timeline().model_copy(update={"content_sha256": "a" * 64}), moved, 0.5
    ) == frozenset({1})

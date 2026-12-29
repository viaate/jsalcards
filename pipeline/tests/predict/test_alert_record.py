"""Missouri's alert days from its own record, served (config model.alert_levels): the model's
levels, the days' bases, nothing outside Missouri, previous chances and G6. SYNTHETIC world:
districts 1 to 3 are in Missouri (LEAIDs 29...), district 0 in Kansas, district 4 in Utah."""

from collections.abc import Callable
from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Literal, cast

import numpy as np
import pytest
from pydantic import ValidationError

from predict import world
from predict.test_forecast_adjust import NATION, SETTINGS, forecast, in_the_world
from snowlight.predict import anchor as an
from snowlight.predict import forecast_adjust as fa
from snowlight.predict import frozen, serve
from snowlight.predict.config import PredictConfig
from snowlight.predict.exposure import CLASSES, Exposure
from snowlight.predict.forecast_values import Forecasts, Highs
from snowlight.predict.geography import REGION_OF, state_of_leaid
from snowlight.predict.serve import (
    SITUATION_POSITION,
    ServeModel,
    alert_records,
    build_model,
    forecast_file,
)
from snowlight.predict.situations import SITUATIONS, Situation, WeatherClass
from snowlight.predict.why import base_for
from snowlight.schemas.predictions import (
    ClassBase,
    Forecast,
    PooledBase,
    PredictionsFile,
    StateRecordBase,
)

ON = PredictConfig.load()
LENT = world.day_after_lent(ON, "on")
"""The committed config with Missouri's record of the day after lent to every other state, so its
floor under their alert days too."""
FLOOR = world.day_after_lent(ON, "alert_days")
"""... that floor lent alone."""
UNLENT = world.day_after_lent(ON, "off")
"""... and nothing lent."""
OFF = world.CONFIG
MISSOURI = (1, 2, 3)
ADVISORY = SITUATION_POSITION["advisory"]
AFTER = SITUATION_POSITION["advisory_after"]
WARNING = SITUATION_POSITION["snow_warning"]
COLD = SITUATION_POSITION["cold"]
ICE = SITUATION_POSITION["ice"]
DAYS = (date(2026, 1, 7), date(2026, 1, 8))
AT = world.utc("2026-01-07T02:00:00")


def anchored(config: PredictConfig) -> ServeModel:
    anchor = an.fit(
        an.AnchorSettings.of(config), Exposure((), {}, {}, {}, {}, {}), an.NO_LABELS, {}
    )
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def levels() -> dict[str, tuple[float, float]]:
    found = ON.model.alert_levels["mo"].classes()
    return {name: (c.first.level, c.later.level) for name, c in found.items()}


def test_missouri_districts_take_the_record_s_levels_and_no_one_else_does() -> None:
    on, off = anchored(ON), anchored(OFF)
    assert sorted(on.alert_record) == list(MISSOURI)
    assert not off.alert_record
    shares = levels()
    for i in MISSOURI:
        assert on.p[i, ADVISORY] == round(shares["advisory"][0], 2)
        assert on.p[i, AFTER] == round(shares["advisory"][1], 2)
        assert on.p[i, WARNING] == round(shares["snow_warning"][0], 2)
        assert on.p[i, COLD] == round(shares["cold"][0], 2)
        # Ice storm and blizzard warnings keep the class level, as do the late starts' shares.
        assert on.p[i, ICE] == off.p[i, ICE]
        assert np.array_equal(on.q_rate[i], off.q_rate[i])
        record = on.alert_record[i][(int(WeatherClass.SNOW_WARNING), True)]
        assert record.p == round(shares["snow_warning"][1], 2)
        assert record.q == round((1 - record.p) * record.q_rate, 2)
    for i in (0, 4):
        assert np.array_equal(on.p[i], off.p[i])
        assert np.array_equal(on.q[i], off.q[i])
    assert on.record_check is not None
    assert not on.record_check.failing


def _classes(day0: WeatherClass, day1: WeatherClass) -> np.ndarray:
    found = np.zeros((len(world.DISTRICTS), 2), dtype=np.int64)
    found[:, 0] = int(day0)
    found[:, 1] = int(day1)
    return found


def test_an_alert_day_is_a_later_day_after_a_closing_by_the_record_s_calendar() -> None:
    on = anchored(ON)
    classes = _classes(WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING)
    asked: list[date] = []

    def closed(day: date) -> frozenset[int]:
        asked.append(day)
        # District 1 closed Tuesday, district 2 Wednesday; Kansas both days.
        return {date(2026, 1, 6): frozenset({0, 1}), date(2026, 1, 7): frozenset({0, 2})}.get(
            day, frozenset()
        )

    made = forecast_file(on, classes, DAYS, AT, closed_on=closed, last=None)
    assert {date(2026, 1, 6), date(2026, 1, 7)} <= set(asked)
    shares = levels()
    said = {
        (i, d): item
        for i in MISSOURI
        for d, item in enumerate(made.districts[i].days)
        if isinstance(item, Forecast)
    }
    first = StateRecordBase(
        kind="state_record", points=round(shares["advisory"][0] * 100), state="MO",
        weather="advisory",
    )  # fmt: skip
    later = first.model_copy(update={"points": round(shares["advisory"][1] * 100), "after": True})
    assert said[(1, 0)].why.base == later
    assert said[(2, 0)].why.base == first
    assert said[(3, 0)].why.base == first
    warning = StateRecordBase(
        kind="state_record", points=round(shares["snow_warning"][0] * 100), state="MO",
        alert="winter_storm_warning",
    )  # fmt: skip
    assert said[(3, 1)].why.base == warning
    assert said[(2, 1)].why.base == warning.model_copy(
        update={"points": round(shares["snow_warning"][1] * 100), "after": True}
    )
    for item in said.values():
        assert item.why.total() == round(item.p_no_school * 100)
        assert item.p_no_school + item.p_delay <= 1
    # Kansas keeps its class base on both days.
    assert all(
        isinstance(item, Forecast) and isinstance(item.why.base, ClassBase)
        for item in made.districts[0].days
    )


def test_nothing_outside_missouri_and_no_missouri_day_with_no_alert_moves() -> None:
    on, off = anchored(ON), anchored(OFF)
    for day0, day1 in (
        (WeatherClass.ADVISORY, WeatherClass.NONE),
        (WeatherClass.COLD, WeatherClass.ICE),
        (WeatherClass.SNOW_WARNING, WeatherClass.BLIZZARD),
    ):
        classes = _classes(day0, day1)
        with_record = forecast_file(
            on, classes, DAYS, AT, closed_on=lambda _d: frozenset({1}), last=None
        )
        without = forecast_file(
            off, classes, DAYS, AT, closed_on=lambda _d: frozenset({1}), last=None
        )
        for i in (0, 4):
            assert with_record.districts[i] == without.districts[i]
        for i in MISSOURI:
            mine, theirs = with_record.districts[i].days, without.districts[i].days
            # The no-alert day keeps the class's, and so do the ice storm and blizzard warning
            # days but district 1's, a later day: it starts at the record's advisory later days'
            # (test_an_ice_storm_or_blizzard_day_starts_no_lower_than_the_record_s_advisory_day).
            if i != 1 or day1 is WeatherClass.NONE:
                assert mine[1] == theirs[1]
            else:
                assert isinstance(mine[1], Forecast)
                assert isinstance(mine[1].why.base, StateRecordBase)
                assert mine[1].why.base.floor == "advisory"
            assert isinstance(mine[0], Forecast)
            assert isinstance(mine[0].why.base, StateRecordBase)


def test_a_day_onto_the_record_or_off_it_makes_no_new_previous_chance() -> None:
    on, off = anchored(ON), anchored(OFF)
    classes = _classes(WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING)

    def nobody(_day: date) -> frozenset[int]:
        return frozenset()

    before = forecast_file(off, classes, DAYS, AT, closed_on=nobody, last=None)
    later, latest = world.utc("2026-01-07T02:30:00"), world.utc("2026-01-07T03:00:00")
    after = forecast_file(on, classes, DAYS, later, closed_on=nobody, last=before)
    back = forecast_file(off, classes, DAYS, latest, closed_on=nobody, last=after)
    for i in MISSOURI:
        for made in (after, back):
            for item in made.districts[i].days:
                assert isinstance(item, Forecast)
                assert item.previous is None
    # Outside Missouri the second file reads the first as before.
    still = forecast_file(off, classes, DAYS, later, closed_on=nobody, last=before)
    for i in (0, 4):
        assert after.districts[i] == still.districts[i]


def test_the_frozen_record_keeps_a_later_day_s_unrounded_share() -> None:
    on = anchored(ON)
    classes = _classes(WeatherClass.SNOW_WARNING, WeatherClass.NONE)
    made = forecast_file(on, classes, DAYS, AT, closed_on=lambda _d: frozenset({3}), last=None)
    item = made.districts[3].days[0]
    assert isinstance(item, Forecast)
    record = on.alert_record[3][(int(WeatherClass.SNOW_WARNING), True)]
    found = frozen._unrounded(on, 3, WARNING, item, None, set())
    assert found == (record.level, (1.0 - item.p_no_school) * record.q_rate)


def test_the_frozen_record_keeps_a_floored_day_s_advisory_share_and_own_late_start() -> None:
    on = anchored(ON)
    classes = _classes(WeatherClass.ICE, WeatherClass.NONE)
    made = forecast_file(on, classes, DAYS, AT, closed_on=lambda _d: frozenset({3}), last=None)
    item = made.districts[3].days[0]
    assert isinstance(item, Forecast)
    assert isinstance(item.why.base, StateRecordBase)
    assert item.why.base.floor == "advisory"
    record = on.alert_record[3][(int(WeatherClass.ADVISORY), True)]
    found = frozen._unrounded(on, 3, ICE, item, None, set())
    assert found == (record.level, (1.0 - item.p_no_school) * float(on.q_rate[3, ICE]))


def test_the_record_serves_only_where_g6_holds_with_it() -> None:
    on = anchored(ON)
    anchor = on.anchor
    assert anchor is not None
    deployed = on.directory.district_ids
    # Each district's days a winter (CLASSES order): an advisory, 1.4 warnings, a cold day or so.
    assert CLASSES == ("advisory", "warning", "cold")
    days = np.tile(np.array([1.0, 1.4, 0.3]), (len(deployed), 1))
    class_p = np.full((len(deployed), len(CLASSES)), 0.1)
    found, check = alert_records(
        deployed, on.q_rate, ON, on.artifact.settings, anchor, class_p, days
    )
    assert sorted(found) == list(MISSOURI)
    assert check is not None
    assert not check.failing
    assert "state record plausibility: 3 districts" in check.line()
    tight = replace(
        anchor,
        settings=replace(
            anchor.settings, plausibility=replace(anchor.settings.plausibility, district_max=1.0)
        ),
    )
    found, check = alert_records(
        deployed, on.q_rate, ON, on.artifact.settings, tight, class_p, days
    )
    assert found == {}
    assert check is not None
    assert "district_max" in check.failing
    assert check.line().endswith("the class levels serve, no record")
    # No record configured, or no class anchor: none and no check.
    assert alert_records(deployed, on.q_rate, OFF, on.artifact.settings, anchor, class_p, days) == (
        {},
        None,
    )


def stormy(
    config: PredictConfig, advisory: float, warning: float, days: tuple[float, float, float]
) -> ServeModel:
    """The world at levels a stormy January could teach, every district with these days."""
    anchor = in_the_world(advisory, warning, days)
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def test_a_level_near_a_national_limit_never_drops_a_state_s_record(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The record's shares are higher than the class levels, so the country's closings a winter are
    # over a limit with them at levels that pass alone (2.4 x 32% + 1.4 x 74% = 1.80 of 2). The
    # class levels leave room for them: they are lowered a little and the record serves.
    case = (0.32, 0.74, (2.4, 1.4, 0.25))
    on, off = stormy(ON, *case), stormy(OFF, *case)
    check, adjusted = on.record_check, on.adjust_check
    assert check is not None
    assert adjusted is not None
    assert check.failing == ()
    assert check.summary["advisory_warning_mean"] <= 2.0
    assert sorted(on.alert_record) == list(MISSOURI)
    assert (adjusted.failing, adjusted.held_back) == ((), 0)
    assert float(on.p[1, ADVISORY]) == round(levels()["advisory"][0], 2)
    # What makes the room is every other district's level, by a few points at most.
    for k in (ADVISORY, WARNING):
        assert 0.0 <= float(off.p[0, k] - on.p[0, k]) <= 0.05
    assert float(on.p[0, WARNING]) < float(off.p[0, WARNING])
    # Room for the forecast alone: the record's own check fails and all three districts lose it.
    alone = (an.OnTop(fa.ROUNDED), an.NOTHING)
    monkeypatch.setattr(serve, "_on_top", lambda *_args: alone)
    without = stormy(ON, *case)
    assert without.record_check is not None
    assert without.record_check.failing == ("advisory_warning_mean",)
    assert without.alert_record == {}


def test_the_class_levels_leave_a_record_the_most_its_checks_can_count() -> None:
    # The chances its own check counts (the share of all its days) and the ones the forecast's
    # check does (its first days' as published).
    on = stormy(ON, 0.25, 0.57, (2.4, 1.4, 0.25))
    assert on.anchor is not None
    assert on.adjust_check is not None
    assert on.adjust_check.level is not None
    rows = np.arange(len(world.DISTRICTS)) + 2
    tried = serve._on_top(on.anchor, rows.size + 2, rows, world.DISTRICTS, ON, on.artifact.settings)
    assert [room.forecast for room in tried] == [fa.ROUNDED, fa.ROUNDED, 0.0]
    assert [room.records is None for room in tried] == [False, True, True]
    records = tried[0].records
    assert records is not None
    assert np.isnan(records[[0, 1, 2, 6]]).all()  # two places not deployed, Kansas and Utah
    record = ON.model.alert_levels["mo"].classes()
    for name, k in (("advisory", 0), ("snow_warning", 1), ("cold", 2)):
        first, later = record[name].first, record[name].later
        share = (first.closed + later.closed) / (first.days + later.days)
        for i in MISSOURI:
            assert records[rows[i], k] == max(share, round(first.level, 2))
            assert records[rows[i], k] >= on.adjust_check.level[i, k]
    off = serve._on_top(on.anchor, rows.size, rows - 2, world.DISTRICTS, OFF, on.artifact.settings)
    assert [(room.forecast, room.records) for room in off] == [(fa.ROUNDED, None), (0.0, None)]
    assert serve._on_top(None, 5, rows - 2, world.DISTRICTS, ON, on.artifact.settings) == (
        an.NOTHING,
    )


def test_a_record_no_class_level_can_make_room_for_is_left_out_and_the_rest_stands() -> None:
    # The record alone would bring the country over the limits, even with every other district at
    # its registered start: no district takes it, no level is lowered for it, and the forecast
    # still moves every district.
    case = (0.25, 0.57, (3.0, 1.6, 0.25))
    on, off = stormy(ON, *case), stormy(OFF, *case)
    assert on.record_check is not None
    assert "advisory_warning_mean" in on.record_check.failing
    assert on.alert_record == {}
    assert np.array_equal(on.p, off.p)
    assert np.array_equal(on.usual_snow, off.usual_snow, equal_nan=True)
    assert np.isfinite(on.usual_snow[:, ADVISORY]).all()


def test_a_state_record_names_one_alert_class_and_a_later_day_only_with_one() -> None:
    advisory = Situation(WeatherClass.ADVISORY)
    base = base_for(advisory, 0.39, False, "state", alert_record=("MO", False))
    assert base == StateRecordBase(kind="state_record", points=39, state="MO", weather="advisory")
    warning = Situation(WeatherClass.SNOW_WARNING)
    base = base_for(warning, 0.98, False, "state", alert_record=("MO", True))
    assert base == StateRecordBase(
        kind="state_record", points=98, state="MO", alert="winter_storm_warning", after=True
    )
    with pytest.raises(ValueError, match="alert record base"):
        base_for(Situation(WeatherClass.LAKE_SNOW), 0.5, False, "state", alert_record=("MO", False))
    with pytest.raises(ValueError, match="alert record base"):
        base_for(advisory, 0.39, False, "region", alert_record=("MO", False))
    with pytest.raises(ValidationError, match="by alert or by weather"):
        StateRecordBase(
            kind="state_record", points=39, state="MO", alert="winter_storm_warning",
            weather="advisory",
        )  # fmt: skip
    with pytest.raises(ValidationError, match="only an alert day"):
        StateRecordBase(kind="state_record", points=32, state="MO", after=True)


def adjusting(config: PredictConfig) -> ServeModel:
    """The world's model with the forecast's adjustment on (the national climate of
    test_forecast_adjust), at ``config``."""
    anchor = an.fit(an.AnchorSettings.of(ON), Exposure((), {}, {}, {}, {}, {}), an.NO_LABELS, {})
    anchor = replace(anchor, climate=NATION, adjust=replace(SETTINGS, timing_bus=False))
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


SNOW_DAYS = (date(2026, 1, 14), date(2026, 1, 15))
SNOW_AT = world.utc("2026-01-14T03:00:00")  # 9 PM CST: Missouri's and Kansas's snapshot


def _snowy(model: ServeModel, classes: np.ndarray, forecasts: Forecasts) -> PredictionsFile:
    """The snow days' file: districts 0 to 2 had no school the day before, 0 and 1 under a
    winter alert (0 and 1 follow the day's forecast high, 40 F; 2 takes the chain's day after)."""
    return forecast_file(
        model, classes, SNOW_DAYS, SNOW_AT,
        closed_on=lambda _d: frozenset({0, 1, 2}),
        closed_alerted=lambda _d: frozenset({0, 1}),
        last=None, forecasts=forecasts, adjust=True,
        highs=Highs({day: dict.fromkeys(range(len(world.DISTRICTS)), 40) for day in SNOW_DAYS}),
    )  # fmt: skip


def test_the_record_moves_no_missouri_day_with_no_alert_class_whatever_the_snow() -> None:
    # A no-alert day's raise by the forecast is capped at the district's advisory chance: where
    # the record serves, still the class's (the model before the record), so no Missouri day
    # with no alert class moves, the day after a winter closing by its forecast high and the chain's
    # day after any closing among them. Every cell of every district is the same, byte for byte.
    on, off = adjusting(ON), adjusting(OFF)
    assert on.class_model is not None
    assert on.adjust_check is not None
    assert off.adjust_check is not None
    assert not on.adjust_check.failing
    assert not off.adjust_check.failing
    classes = _classes(WeatherClass.NONE, WeatherClass.NONE)
    kinds: set[str] = set()
    for snow in (0.0, 1.0, 3.0, 6.0, 10.0, 20.0):
        forecasts = Forecasts(
            {day: {i: forecast(snow) for i in range(len(world.DISTRICTS))} for day in SNOW_DAYS}
        )
        made = [_snowy(model, classes, forecasts) for model in (on, off)]
        assert made[0].districts == made[1].districts
        for entry in made[0].districts:
            for item in entry.days:
                if isinstance(item, Forecast):
                    kinds.add(item.why.base.kind)
    # The high's day after (district 1), the chain's (district 2) and a plain day (3).
    assert {"after_high", "similar_days", "pooled"} <= kinds


def test_the_class_model_is_the_model_with_the_record_off() -> None:
    on, off = adjusting(ON), adjusting(OFF)
    at = on.class_model
    assert at is not None
    for name in ("p", "q", "p_rate", "q_rate", "usual_snow", "snow_usual", "usual_cause"):
        assert np.array_equal(getattr(at, name), getattr(off, name), equal_nan=True), name
    assert at.adjust_check == off.adjust_check
    assert not at.alert_record
    # Outside Missouri the record's model solves every usual snow as the class model does.
    for i in (0, 4):
        assert np.array_equal(on.usual_snow[i], off.usual_snow[i], equal_nan=True)
        assert np.array_equal(on.usual_cause[i], off.usual_cause[i])
    assert off.class_model is None


def test_the_adjust_check_leaves_out_a_day_after_only_where_a_record_serves() -> None:
    # G6 on the forecast's adjustment counts each class's days at its highest situation's
    # average; the day after a closing is left out only for the districts whose state's record
    # serves their later days (the record's own check holds those).
    off = adjusting(OFF)
    anchor = off.anchor
    assert anchor is not None
    places = [
        (leaid, None, REGION_OF.get(state_of_leaid(leaid) or "")) for leaid in world.DISTRICTS
    ]
    zones = list(off.time_zone)
    p = np.array(off.p, copy=True)
    p[0, SITUATION_POSITION["advisory_after"]] = 0.9  # Kansas: no record
    grid = an.Grid(0.01, 0.99)
    nobody = np.zeros(len(places), dtype=np.bool_)
    missouri = np.array([i in MISSOURI for i in range(len(places))])
    kansas = np.array([i == 0 for i in range(len(places))])
    _u, _a, plain = serve._usual_snow(anchor, p, places, zones, grid)
    _u, _a, recorded = serve._usual_snow(anchor, p, places, zones, grid, None, missouri)
    _u, _a, none = serve._usual_snow(anchor, p, places, zones, grid, None, nobody)
    _u, _a, left = serve._usual_snow(anchor, p, places, zones, grid, None, kansas)
    assert plain is not None
    assert recorded is not None
    assert none is not None
    assert left is not None
    means = [check.mean for check in (plain, recorded, none, left)]
    assert all(mean is not None for mean in means)
    plain_mean, recorded_mean, none_mean, left_mean = cast("list[np.ndarray]", means)
    assert np.array_equal(plain_mean, recorded_mean, equal_nan=True)
    assert np.array_equal(plain_mean, none_mean, equal_nan=True)
    j = CLASSES.index("advisory")
    assert left_mean[0, j] < plain_mean[0, j]  # Kansas's day after left out only when recorded
    assert np.array_equal(left_mean[1:], plain_mean[1:], equal_nan=True)


MLK = date(2026, 1, 19)
"""Martin Luther King Jr. Day 2026: a school day on the site's calendar, a day off in the
record's (day_after.day_off)."""


def test_the_record_serves_none_of_its_own_days_off() -> None:
    # On MLK Day the record counts no day: a Missouri advisory day then serves its class
    # level, as with the record off. Tuesday is a later day after a closing on the Friday
    # before (the record's school day before it), not after one on MLK Day.
    on, off = anchored(ON), anchored(OFF)
    days = (MLK, MLK + timedelta(days=1))
    classes = _classes(WeatherClass.ADVISORY, WeatherClass.ADVISORY)
    closed = {date(2026, 1, 16): frozenset({1}), MLK: frozenset({2})}

    def closed_on(day: date) -> frozenset[int]:
        return closed.get(day, frozenset())

    at = world.utc("2026-01-19T02:00:00")
    with_record = forecast_file(on, classes, days, at, closed_on=closed_on, last=None)
    without = forecast_file(off, classes, days, at, closed_on=closed_on, last=None)
    shares = levels()
    for i in range(len(world.DISTRICTS)):
        assert with_record.districts[i].days[0] == without.districts[i].days[0]
    tuesday = {i: with_record.districts[i].days[1] for i in MISSOURI}
    for i, item in tuesday.items():
        assert isinstance(item, Forecast)
        assert isinstance(item.why.base, StateRecordBase)
        later = i == 1
        assert item.why.base.after is later
        assert item.why.base.points == round(shares["advisory"][int(later)] * 100)


def test_an_ice_storm_or_blizzard_day_starts_no_lower_than_the_record_s_advisory_day() -> None:
    # The class order inside Missouri (PHYS-R3-S1): an ice storm or blizzard warning day takes
    # the record's advisory level for the same day where it is over the class's, said as such
    # (a state record base naming the alert, its days counted the advisory days').
    on, off = anchored(ON), anchored(OFF)
    shares = levels()
    first, later = (round(v * 100) for v in shares["advisory"])
    classes = _classes(WeatherClass.ICE, WeatherClass.BLIZZARD)
    closed = {date(2026, 1, 6): frozenset({0, 1}), date(2026, 1, 7): frozenset({0, 2})}

    def closed_on(day: date) -> frozenset[int]:
        return closed.get(day, frozenset())

    made = forecast_file(on, classes, DAYS, AT, closed_on=closed_on, last=None)
    plain = forecast_file(off, classes, DAYS, AT, closed_on=closed_on, last=None)
    for i in (0, 4):
        assert made.districts[i] == plain.districts[i]
    floored: tuple[tuple[int, int, Literal["ice_storm_warning", "blizzard_warning"]], ...] = (
        (1, 0, "ice_storm_warning"),
        (2, 1, "blizzard_warning"),
    )
    for i, d, alert in floored:
        item = made.districts[i].days[d]
        assert isinstance(item, Forecast)
        assert item.why.base == StateRecordBase(
            kind="state_record", points=later, state="MO", alert=alert, after=True,
            floor="advisory",
        )  # fmt: skip
        assert item.why.total() == later
        k = SITUATION_POSITION["ice" if d == 0 else "blizzard"]
        assert item.p_delay == round((1 - item.p_no_school) * float(on.q_rate[i, k]), 2)
    # A first day keeps the class level where it is over the record's advisory first days'.
    for i, d in ((2, 0), (3, 0), (3, 1), (1, 1)):
        item, theirs = made.districts[i].days[d], plain.districts[i].days[d]
        assert isinstance(theirs, Forecast)
        assert round(theirs.p_no_school * 100) >= first
        assert item == theirs
    # Every Missouri warning day is at least its advisory day's chance with the same history.
    advisory = forecast_file(
        on, _classes(WeatherClass.ADVISORY, WeatherClass.ADVISORY), DAYS, AT,
        closed_on=closed_on, last=None,
    )  # fmt: skip
    for i in MISSOURI:
        for d in range(2):
            low, high = advisory.districts[i].days[d], made.districts[i].days[d]
            assert isinstance(low, Forecast)
            assert isinstance(high, Forecast)
            assert high.p_no_school >= low.p_no_school
    with pytest.raises(ValidationError, match="advisory floor"):
        StateRecordBase(
            kind="state_record", points=66, state="MO", alert="winter_storm_warning",
            floor="advisory",
        )  # fmt: skip
    with pytest.raises(ValueError, match="advisory floor"):
        base_for(
            Situation(WeatherClass.SNOW_WARNING), 0.66, False, "state",
            alert_record=("MO", True), record_floor=True,
        )  # fmt: skip
    assert SITUATIONS[SITUATION_POSITION["ice"]].weather is WeatherClass.ICE


TUESDAY = date(2026, 1, 6)
"""The school day before ``DAYS[0]``: the closing the day after's record and its floor read."""


def _closed_tuesday(units: frozenset[int]) -> Callable[[date], frozenset[int]]:
    return lambda day: units if day == TUESDAY else frozenset()


@pytest.mark.parametrize("config", [LENT, FLOOR], ids=["lent", "alert days"])
def test_an_alert_day_right_after_a_winter_closing_starts_no_lower_than_the_day_after(
    config: PredictConfig,
) -> None:
    # The lead's ruling of Dec 19, 2026: a school day right after a winter closing (by the
    # record's own calendar, day_after.closed_day) never starts below the district's record of
    # the day after, own or borrowed, whatever alert class it has. Kansas (0) and Utah (4) borrow
    # Missouri's (32%) while it is lent, to every day or to alert days alone; their advisory days
    # start at 25%, their cold days at 10%, their warnings at 57%.
    on = anchored(config)
    record = ON.model.day_after["mo"]
    points = round(record.level * 100)
    assert points == 32
    closed = _closed_tuesday(frozenset({0, 4}))
    days: tuple[tuple[WeatherClass, Literal["advisory", "cold"]], ...] = (
        (WeatherClass.ADVISORY, "advisory"),
        (WeatherClass.COLD, "cold"),
    )
    for weather, named in days:
        classes = _classes(weather, weather)
        made = forecast_file(
            on, classes, DAYS, AT, closed_on=closed, last=None, closed_alerted=closed
        )
        plain = forecast_file(on, classes, DAYS, AT, closed_on=closed, last=None)
        k = SITUATION_POSITION[Situation.of(weather, after=True).key]
        for i in (0, 4):
            item, before = made.districts[i].days[0], plain.districts[i].days[0]
            assert isinstance(item, Forecast)
            assert isinstance(before, Forecast)
            assert round(before.p_no_school * 100) < points  # the class's chance, under it
            assert item.p_no_school == 0.32
            assert item.why.base == StateRecordBase(
                kind="state_record", points=points, state="MO", weather=named,
                floor="day_after", borrowed=True,
            )  # fmt: skip
            assert item.why.total() == points
            assert item.why.reasons == ()
            assert item.p_delay == round((1 - item.p_no_school) * float(on.q_rate[i, k]), 2)
            assert item.reasons == before.reasons  # the day's weather is still named
            # Thursday is not right after a closing: its class's chance, as before.
            assert made.districts[i].days[1] == plain.districts[i].days[1]
            # The frozen record keeps the record's share and the day's own late start.
            found = frozen._unrounded(on, i, k, item, None, set())
            assert found == (record.level, (1.0 - item.p_no_school) * float(on.q_rate[i, k]))
    # A warning's own chance is over the record: kept. So is every chance after a closing with
    # no winter alert class, or after none.
    classes = _classes(WeatherClass.SNOW_WARNING, WeatherClass.ADVISORY)
    plain = forecast_file(on, classes, DAYS, AT, closed_on=closed, last=None)
    for alerted in (closed, _closed_tuesday(frozenset())):
        made = forecast_file(
            on, classes, DAYS, AT, closed_on=closed, last=None, closed_alerted=alerted
        )
        assert made.districts == plain.districts
    advisory = _classes(WeatherClass.ADVISORY, WeatherClass.ADVISORY)
    nobody = _closed_tuesday(frozenset())
    assert forecast_file(
        on, advisory, DAYS, AT, closed_on=nobody, last=None, closed_alerted=nobody
    ) == forecast_file(on, advisory, DAYS, AT, closed_on=nobody, last=None)
    with pytest.raises(ValidationError, match="its floor"):
        StateRecordBase(kind="state_record", points=32, state="MO", floor="day_after")
    with pytest.raises(ValidationError, match="its floor"):
        StateRecordBase(
            kind="state_record", points=32, state="MO", weather="advisory", after=True,
            floor="day_after",
        )  # fmt: skip
    with pytest.raises(ValidationError, match="advisory or cold"):
        StateRecordBase(kind="state_record", points=45, state="MO", weather="lake_snow")
    lake = base_for(
        Situation(WeatherClass.LAKE_SNOW), 0.32, False, "state", after="MO", lent=True,
        after_floor=True,
    )  # fmt: skip
    assert lake == StateRecordBase(
        kind="state_record", points=32, state="MO", weather="lake_snow", floor="day_after",
        borrowed=True,
    )  # fmt: skip
    with pytest.raises(ValueError, match="alert class day"):
        base_for(Situation(WeatherClass.NONE), 0.32, False, "state", after="MO", after_floor=True)


@pytest.mark.parametrize("config", [LENT, FLOOR, UNLENT], ids=["lent", "alert days", "not lent"])
def test_an_alert_day_not_right_after_a_winter_closing_keeps_its_class_chance(
    config: PredictConfig,
) -> None:
    # Open the school day before, or closed with no winter alert class then: an advisory or
    # cold day in a state with no record of its own keeps its class's chance (25% or 10%), never
    # the record; right after a winter closing, the same day starts at the record (32%) while it is
    # lent, and at its class's chance as on any such day where it is not.
    on, lending = anchored(config), config is not UNLENT
    for weather, level in ((WeatherClass.ADVISORY, 0.25), (WeatherClass.COLD, 0.1)):
        classes = _classes(weather, weather)
        for closed, alerted in (
            (frozenset(), frozenset()),
            (frozenset({0, 4}), frozenset()),
            (frozenset({1, 2, 3}), frozenset({1, 2, 3})),
            (frozenset({0, 4}), frozenset({0, 4})),
        ):
            made = forecast_file(
                on, classes, DAYS, AT, closed_on=_closed_tuesday(closed), last=None,
                closed_alerted=_closed_tuesday(alerted),
            )  # fmt: skip
            for i in (0, 4):
                for d, item in enumerate(made.districts[i].days):
                    assert isinstance(item, Forecast)
                    if lending and d == 0 and i in alerted:
                        assert isinstance(item.why.base, StateRecordBase)
                        assert item.p_no_school == 0.32
                    else:
                        assert isinstance(item.why.base, ClassBase)
                        assert item.p_no_school == level


def test_missouri_s_alert_days_after_a_winter_closing_are_unchanged_by_the_day_after_floor() -> (
    None
):
    # Missouri's alert days on its record start at 66% (advisory, the forecast moving it down to
    # about half its odds at most), 98% (snow warning) and 96% (cold) the day after a closing, its
    # ice storm and blizzard warnings no lower than 66% (6 inches take an ice storm warning's class
    # chance over that, so its base is the class's own): all over its record of the day after
    # (32%), so the floor moves no Missouri day, whatever the class and the forecast's snow, while
    # Kansas and Utah, closed the same day, take it on their advisory and cold days where the record
    # is lent, and move on none where it is not.
    def closed(day: date) -> frozenset[int]:
        before = SNOW_DAYS[0] - timedelta(days=1)
        return frozenset({0, *MISSOURI, 4}) if day == before else frozenset()

    for model, lending in (
        (anchored(LENT), True), (adjusting(LENT), True), (adjusting(FLOOR), True),
        (anchored(UNLENT), False), (adjusting(UNLENT), False),
    ):  # fmt: skip
        for weather in (
            WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING, WeatherClass.COLD,
            WeatherClass.ICE, WeatherClass.BLIZZARD,
        ):  # fmt: skip
            classes = _classes(weather, weather)
            for snow in (0.0, 0.5, 6.0):
                forecasts = Forecasts(
                    {
                        day: {i: forecast(snow) for i in range(len(world.DISTRICTS))}
                        for day in SNOW_DAYS
                    }
                )
                made = forecast_file(
                    model, classes, SNOW_DAYS, SNOW_AT, closed_on=closed, last=None,
                    closed_alerted=closed, forecasts=forecasts, adjust=True,
                )  # fmt: skip
                plain = forecast_file(
                    model, classes, SNOW_DAYS, SNOW_AT, closed_on=closed, last=None,
                    forecasts=forecasts, adjust=True,
                )  # fmt: skip
                for i in MISSOURI:
                    assert made.districts[i] == plain.districts[i]
                    item = made.districts[i].days[0]
                    assert isinstance(item, Forecast)
                    if weather is WeatherClass.ICE and snow == 6.0 and model.usual_snow.size:
                        assert isinstance(item.why.base, ClassBase)
                        assert item.p_no_school > 0.66
                    else:
                        assert isinstance(item.why.base, StateRecordBase)
                        assert item.why.base.floor != "day_after"
                        assert item.p_no_school >= 0.32
                if not lending:
                    assert made == plain
                elif snow == 0.0 and weather in (WeatherClass.ADVISORY, WeatherClass.COLD):
                    for i in (0, 4):
                        lent = made.districts[i].days[0]
                        assert isinstance(lent, Forecast)
                        assert lent.p_no_school == 0.32
                        assert lent != plain.districts[i].days[0]


def test_lent_to_the_alert_days_alone_each_day_is_one_setting_s_or_the_other_s() -> None:
    # Everybody closed under a winter alert class the school day before. With the record lent to
    # the alert days alone, a day with an alert class is to the field the day of the lent file,
    # floor and all, and a day with none the day of the file that lends nothing, whatever the
    # forecast's snow: Kansas (0) and Utah (4) say 1% where it brings none. So it is with each
    # district under a class of its own. A day that leaves the record since the last file, made
    # while it was lent, makes no "Down from".
    def closed(day: date) -> frozenset[int]:
        before = SNOW_DAYS[0] - timedelta(days=1)
        return frozenset({0, *MISSOURI, 4}) if day == before else frozenset()

    lent, floor, alone = adjusting(LENT), adjusting(FLOOR), adjusting(UNLENT)
    mixed = _classes(WeatherClass.NONE, WeatherClass.NONE)
    mixed[0, 0], mixed[1, 0] = int(WeatherClass.COLD), int(WeatherClass.ADVISORY)
    for classes in (*(_classes(w, WeatherClass.NONE) for w in WeatherClass), mixed):
        for snow in (0.0, 3.0):
            forecasts = Forecasts(
                {day: {i: forecast(snow) for i in range(len(world.DISTRICTS))} for day in SNOW_DAYS}
            )
            was, now, never = (
                forecast_file(
                    of, classes, SNOW_DAYS, SNOW_AT, closed_on=closed, last=None,
                    closed_alerted=closed, forecasts=forecasts, adjust=True,
                )
                for of in (lent, floor, alone)
            )  # fmt: skip
            for i in range(len(world.DISTRICTS)):
                calm = classes[i, 0] == int(WeatherClass.NONE)
                assert now.districts[i] == (never if calm else was).districts[i]
            assert (now.schools, now.outlooks) == (was.schools, was.outlooks)
            later = forecast_file(
                floor, classes, SNOW_DAYS, SNOW_AT + timedelta(minutes=30), closed_on=closed,
                last=was, closed_alerted=closed, forecasts=forecasts, adjust=True,
            )  # fmt: skip
            for i in range(len(world.DISTRICTS)):
                assert isinstance(moved := later.districts[i].days[0], Forecast)
                assert moved.previous is None
            if classes is mixed and snow == 0.0:
                for i, chance, base in ((0, 0.32, StateRecordBase), (4, 0.01, PooledBase)):
                    assert isinstance(item := now.districts[i].days[0], Forecast)
                    assert item.p_no_school == chance
                    assert isinstance(item.why.base, base)


def test_an_advisory_day_after_a_winter_closing_keeps_a_forecast_over_the_floor() -> None:
    # The floor compares the chance the class and the forecast give the day: a forecast that
    # raises Kansas's advisory day over 32% keeps its lines; one under it starts at the record,
    # its lines gone, as an ice storm day at Missouri's advisory floor. A day onto the floor
    # from its class's level, or off it, makes no new previous chance. Where the record is not lent
    # there is no floor: each file is as with no closing told, and the first one made after a file
    # that held the floor shows the class's chance with no "Down from".
    on, floor, alone = adjusting(LENT), adjusting(FLOOR), adjusting(UNLENT)

    def closed(day: date) -> frozenset[int]:
        return frozenset({0}) if day == SNOW_DAYS[0] - timedelta(days=1) else frozenset()

    classes = _classes(WeatherClass.ADVISORY, WeatherClass.NONE)
    seen: set[bool] = set()
    for snow in (0.0, 1.0, 3.0, 6.0, 10.0, 20.0):
        forecasts = Forecasts(
            {day: {i: forecast(snow) for i in range(len(world.DISTRICTS))} for day in SNOW_DAYS}
        )

        def make(
            alerted: Callable[[date], frozenset[int]] | None,
            last: PredictionsFile | None = None,
            at: datetime = SNOW_AT,
            forecasts: Forecasts = forecasts,
            of: ServeModel = on,
        ) -> PredictionsFile:
            return forecast_file(
                of, classes, SNOW_DAYS, at, closed_on=closed, last=last, closed_alerted=alerted,
                forecasts=forecasts, adjust=True,
            )  # fmt: skip

        made, plain = make(closed), make(None)
        item, before = made.districts[0].days[0], plain.districts[0].days[0]
        assert isinstance(item, Forecast)
        assert isinstance(before, Forecast)
        floored = round(before.p_no_school * 100) < 32
        seen.add(floored)
        if floored:
            assert item.p_no_school == 0.32
            assert isinstance(item.why.base, StateRecordBase)
            assert item.why.base.floor == "day_after"
            assert item.why.reasons == ()
        else:
            assert item == before
        later = make(closed, plain, SNOW_AT + timedelta(minutes=30))
        back = make(None, later, SNOW_AT + timedelta(minutes=60))
        assert make(closed, of=alone) == plain
        assert make(closed, of=floor) == made  # the day after it has no closing before it
        off = make(closed, made, SNOW_AT + timedelta(minutes=30), of=alone)
        for file in (later, back, off):
            moved = file.districts[0].days[0]
            assert isinstance(moved, Forecast)
            assert moved.previous is None
        shown = off.districts[0].days[0]
        assert isinstance(shown, Forecast)
        assert (shown.p_no_school, shown.why) == (before.p_no_school, before.why)
    assert seen == {True, False}

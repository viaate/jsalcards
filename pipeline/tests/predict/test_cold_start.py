"""Where an extreme cold warning day starts (config ``cold_start``): the line and its numbers, the
anchor that serves them, the file, the live labels and the switch. SYNTHETIC world: districts 1 to
3 are in Missouri (LEAIDs 29...), district 0 in Kansas, district 4 in Utah; every number of cold
days a winter here is made up."""

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import replace
from datetime import date, datetime, timedelta
from typing import Any

import numpy as np
import pytest
from pydantic import ValidationError

from predict import world
from predict.test_anchor import lifted
from predict.test_forecast_adjust import NATION, SETTINGS, forecast
from snowlight.predict import anchor as an
from snowlight.predict import trial
from snowlight.predict.anchor_labels import earlier_anchor
from snowlight.predict.cold_start import (
    SPREAD,
    Before,
    ColdBefore,
    ColdNote,
    Line,
    line_of,
    share,
)
from snowlight.predict.config import ColdStartSettings, PredictConfig
from snowlight.predict.exposure import CLASSES, Exposure
from snowlight.predict.exposure import load as load_exposure
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import SITUATION_POSITION, ServeModel, build_model, forecast_file
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.predictions import (
    ClassBase,
    ColdStartBase,
    Forecast,
    PredictionsFile,
    StateRecordBase,
)

ON = PredictConfig.load()


def _committed() -> ColdStartSettings:
    assert ON.cold_start is not None
    return ON.cold_start


FOUND = _committed()
SHUT_OFF = world.cold_start_off(ON)
USUAL_DAYS = 0.3
"""The usual place's cold days a winter, as in the committed exposure file."""
KANSAS, UTAH = 0, 4
COLD, NONE = WeatherClass.COLD, WeatherClass.NONE
ADVISORY, SNOW = WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING
DAYS = (date(2027, 1, 13), date(2027, 1, 14))
AT = world.utc("2027-01-13T02:07:00")
BITTER, MILD = -30, 40


def the_line(config: PredictConfig = ON) -> Line:
    found = line_of(config, USUAL_DAYS)
    assert found is not None
    return found


# --- the numbers ----------------------------------------------------------------------------------


def percents(shares: Iterable[float]) -> list[int]:
    return [round(100 * value) for value in shares]


def test_the_settings_are_the_signed_numbers() -> None:
    line = the_line()
    assert (FOUND.serve, FOUND.rare.first, FOUND.rare.after) == ("on", 0.80, 0.96)
    assert (FOUND.states["nd"].first, FOUND.states["nd"].after) == (0.089, 0.089)
    assert (FOUND.rare_until, FOUND.often_from, FOUND.often) == (0.8, 2.0, "nd")
    assert (FOUND.feels_full, FOUND.feels_none, FOUND.alpha_sd) == (-5, 15, 1.3)
    assert FOUND.by_hand == {}
    # The spread is the anchor's own, so 80% served is 80% read back.
    assert ON.live_score["prior"]["tau"] == SPREAD
    assert line.own == {"mo"}
    assert load_exposure().f_ref["cold"] == USUAL_DAYS


def test_a_first_day_is_80_at_the_rare_end_9_at_the_often_end_and_on_the_line_between() -> None:
    line = the_line()

    def first(days: float, state: str | None = "mn") -> float:
        return share(line.first(days, state))

    assert percents(first(d) for d in (0.0, 0.3, 0.79, 0.8)) == [80] * 4
    assert percents(first(d) for d in (0.9, 1.0, 1.1, 1.3, 1.5, 1.8)) == [72, 64, 56, 40, 27, 14]
    assert percents(first(d) for d in (2.0, 2.01, 5.0)) == [9] * 3
    assert first(0.8) == pytest.approx(0.80, abs=1e-6)
    assert first(2.0) == pytest.approx(0.089, abs=1e-6)
    seen = [first(d / 100) for d in range(400)]
    assert seen == sorted(seen, reverse=True)
    # A state's own number is its districts' as it is, however many cold days they get.
    assert percents(first(d, "nd") for d in (0.0, 1.0, 3.9)) == [9] * 3
    rests = [line.rests(d, "mn") for d in (0.8, 0.81, 1.99, 2.0)]
    assert rests == ["three_states", "between", "between", "often"]
    assert line.rests(0.1, "nd") == "own"


def test_the_day_after_a_day_with_no_school_is_never_under_the_first_day() -> None:
    line = the_line()
    after = [share(line.after(d, "mn")) for d in (0.8, 0.9, 1.0, 1.1, 1.3, 1.5, 1.8, 2.0)]
    assert percents(after) == [96, 92, 87, 79, 59, 39, 17, 9]
    for days in np.linspace(0, 4, 81).tolist():
        assert line.after(days, "mn") >= line.first(days, "mn") - 1e-9
        assert line.after(days, "nd") >= line.first(days, "nd") - 1e-9


def test_a_run_of_cold_days_with_school_held_leaves_less_each_day() -> None:
    line = the_line()

    def run(p: float) -> list[int]:
        return percents(line.in_a_run(p, went) for went in range(5))

    assert run(0.80) == [80, 52, 37, 28, 23]
    assert run(share(line.first(1.1, "mn"))) == [56, 34, 24, 19, 16]
    assert run(0.089) == [9, 6, 5, 4, 4]


def test_the_feel_counts_in_full_at_5_below_and_not_at_all_from_15() -> None:
    line = the_line()
    usual = line.usual(USUAL_DAYS)
    assert round(100 * usual) == 10
    at = [line.felt(0.80, usual, f) for f in (-40, -5, 0, 5, 10, 14, 15, 30, None)]
    assert percents(at) == [80, 80, 62, 41, 22, 12, 10, 10, 10]
    assert at == sorted(at, reverse=True)
    said = [line.said_felt(f) for f in (-5, -4, 14, 15, None)]
    assert said == [None, "part", "part", "none", "unread"]
    # Only a true first day that felt cold enough for all of it teaches the line.
    teaches = [line.teaches(first=f, feels=x) for f, x in ((True, -5), (True, -4), (True, None))]
    assert teaches == [True, False, False]
    assert not line.teaches(first=False, feels=-30)


@pytest.mark.parametrize(
    ("change", "why"),
    [
        ({"rare_until": 2.0}, "rare_until"),
        ({"feels_full": 15}, "feels_full"),
        ({"often": "sd"}, "often"),
        ({"alpha_grid": (1.0, 0.0, 5)}, "alpha_grid"),
        ({"by_hand": {"il": 1.0}}, "by_hand"),
        ({"by_hand": {"IL": 0.5}}, "by_hand"),
        ({"by_hand": {"mo": 0.5}}, "own record"),
        ({"states": {"nd": FOUND.states["nd"], "mo": FOUND.rare}}, "own record"),
    ],
)
def test_settings_that_cannot_be_are_refused(change: dict[str, Any], why: str) -> None:
    with pytest.raises(ValidationError, match=why):
        PredictConfig.model_validate(
            {**ON.model_dump(), "cold_start": {**FOUND.model_dump(), **change}}
        )


# --- the model ------------------------------------------------------------------------------------


def exposure(utah: tuple[float, float, float] | None = None, **cold: float) -> Exposure:
    """The world's districts with these cold days a winter (by position ``d0``...), and two
    advisory days each and three warning days in four winters. ``utah``: that one district's days
    of all three."""
    ids = world.directory().district_ids
    districts = {ids[int(name[1:])]: (2.0, 0.75, days) for name, days in cold.items()}
    if utah is not None:
        districts[ids[UTAH]] = utah
    refs = {"advisory": 2.0, "warning": 0.75, "cold": USUAL_DAYS}
    return Exposure(("2018-19",), districts, {}, refs, {}, {})


ALL = {"d0": 0.3, "d1": 0.3, "d2": 0.3, "d3": 0.3, "d4": 1.1}


def anchored(
    config: PredictConfig = ON,
    labels: an.LiveLabels = an.NO_LABELS,
    *,
    adjust: bool = False,
    utah: tuple[float, float, float] | None = None,
    **cold: float,
) -> ServeModel:
    """The model of the world's districts, each with these cold days a winter (:data:`ALL`)."""
    settings = an.with_cold_start(an.AnchorSettings.of(config), line_of(config, USUAL_DAYS))
    anchor = an.fit(settings, exposure(utah, **(cold or ALL)), labels, {})
    if adjust:
        anchor = replace(anchor, climate=NATION, adjust=SETTINGS)
    return build_model(world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor)


def classes_of(*rows: Mapping[int, WeatherClass] | WeatherClass) -> np.ndarray:
    """Each day's classes: one for every district, or by district."""
    found = np.zeros((len(world.DISTRICTS), len(DAYS)), dtype=np.int64)
    for d, row in enumerate(rows):
        for i in range(len(found)):
            found[i, d] = int(row if isinstance(row, WeatherClass) else row.get(i, NONE))
    return found


def feel(value: int | None, *, days: Sequence[int] = (0, 1)) -> dict[tuple[int, int], int]:
    if value is None:
        return {}
    return {(i, d): value for i in range(len(world.DISTRICTS)) for d in days}


def file(  # noqa: PLR0913 - the model, the day and what the pass read
    model: ServeModel,
    classes: np.ndarray,
    cold: ColdBefore | None = None,
    *,
    closed: Callable[[date], frozenset[int]] = lambda _day: frozenset(),
    last: PredictionsFile | None = None,
    at: datetime = AT,
    **more: Any,
) -> PredictionsFile:
    before = ColdBefore(feels=feel(BITTER)) if cold is None else cold
    return forecast_file(model, classes, DAYS, at, closed_on=closed, last=last, cold=before, **more)


def day(made: PredictionsFile, index: int, d: int = 0) -> Forecast:
    found = made.districts[index].days[d]
    assert isinstance(found, Forecast)
    return found


def chance(made: PredictionsFile, index: int, d: int = 0) -> int:
    return round(100 * day(made, index, d).p_no_school)


def base(made: PredictionsFile, index: int, d: int = 0) -> ColdStartBase:
    found = day(made, index, d).why.base
    assert isinstance(found, ColdStartBase)
    return found


def shut(*units: int, on: date) -> Callable[[date], frozenset[int]]:
    return lambda asked: frozenset(units) if asked == on else frozenset()


def test_each_place_starts_where_its_cold_days_a_winter_put_it() -> None:
    made = file(anchored(), classes_of(COLD, COLD))
    assert chance(made, KANSAS) == 80
    assert chance(made, UTAH) == 56
    told = base(made, KANSAS)
    assert (told.rests, told.weather, told.alert) == ("three_states", "cold", None)
    assert (told.run, told.after, told.felt, told.points) == (None, False, None, 80)
    assert base(made, UTAH).rests == "between"
    # A late start is still about 1 in 9 of the days with school.
    first = day(made, KANSAS)
    assert first.p_delay == pytest.approx((1 - 0.8) * 0.11, abs=0.006)


def test_missouri_does_not_move_on_any_kind_of_cold_day() -> None:
    on, off = anchored(), anchored(SHUT_OFF)
    record = ON.model.alert_levels["mo"].classes()["cold"]
    for went in (0, 1, 3):
        for value in (BITTER, 0, MILD, None):
            before = ColdBefore(
                {(i, 0): Before(went=went, first=False) for i in range(5)}, feel(value)
            )
            for closed in ((), (1, 2, 3)):
                after = shut(*closed, on=date(2027, 1, 12))
                new = file(on, classes_of(COLD, COLD), before, closed=after)
                old = file(off, classes_of(COLD, COLD), before, closed=after)
                for i in (1, 2, 3):
                    assert day(new, i) == day(old, i)
                    assert isinstance(day(new, i).why.base, StateRecordBase)
                    share_now = record.later if closed else record.first
                    assert chance(new, i) == round(100 * share_now.level)


def test_a_place_whose_cold_days_are_not_known_keeps_its_class_level() -> None:
    on = anchored(d1=0.3)
    made = file(on, classes_of(COLD, COLD))
    old = file(anchored(SHUT_OFF, d1=0.3), classes_of(COLD, COLD))
    for i in (KANSAS, UTAH):
        assert day(made, i) == day(old, i)
        assert isinstance(day(made, i).why.base, ClassBase)
        assert chance(made, i) == 10


def test_the_feel_the_run_and_the_day_after_reach_the_file() -> None:
    model = anchored()
    cold = classes_of(COLD, COLD)
    for value, said, felt in ((0, 62, "part"), (15, 10, "none"), (None, 10, "unread")):
        made = file(model, cold, ColdBefore(feels=feel(value)))
        assert (chance(made, KANSAS), base(made, KANSAS).felt) == (said, felt)
        assert base(made, KANSAS).points == said
    ran = {(KANSAS, 0): Before(went=1, first=False), (UTAH, 0): Before(went=2, first=False)}
    made = file(model, cold, ColdBefore(ran, feel(BITTER)))
    assert [chance(made, i) for i in (KANSAS, UTAH)] == [52, 24]
    assert [base(made, i).run for i in (KANSAS, UTAH)] == [1, 2]
    # The next day, with the day between not known, starts as it did.
    assert chance(made, KANSAS, 1) == 80
    # A day right after one with no school: never under the first day's start, and no run.
    made = file(
        model, cold, ColdBefore(ran, feel(BITTER)), closed=shut(KANSAS, on=date(2027, 1, 12))
    )
    assert (chance(made, KANSAS), base(made, KANSAS).after, base(made, KANSAS).run) == (96, True, None)  # fmt: skip # noqa: E501
    assert chance(made, UTAH) == 24


def test_a_run_falls_from_the_line_s_own_number_not_from_its_rounding() -> None:
    # North Dakota's 8.9%, here as the number of a place with many such days, is said as 9%. A run
    # from 9% would read 7% on its second day, one from 8.9% reads 6%, as registered.
    model = anchored(d0=2.5, d4=2.5)
    cold = classes_of(COLD, COLD)
    said = [
        chance(
            file(model, cold, ColdBefore({(UTAH, 0): Before(went=n, first=n == 0)}, feel(BITTER))),
            UTAH,
        )
        for n in range(5)
    ]
    assert said == [9, 6, 5, 4, 4]


def test_a_missing_or_mild_forecast_never_raises_a_day_a_run_has_brought_low() -> None:
    model = anchored(d0=2.5, d4=2.5)
    ran = {(i, 0): Before(went=4, first=False) for i in (KANSAS, UTAH)}
    for value in (BITTER, 5, MILD, None):
        made = file(model, classes_of(COLD, COLD), ColdBefore(ran, feel(value)))
        assert chance(made, KANSAS) <= 5


def test_the_greater_of_two_starts_where_a_second_alert_is_out() -> None:
    model = anchored(d0=0.3, d4=2.5)
    both = frozenset((i, 0) for i in range(5))
    alone = file(model, classes_of(SNOW, NONE))
    snow = {i: chance(alone, i) for i in (KANSAS, UTAH)}
    assert snow[KANSAS] < 80
    assert snow[UTAH] > 9
    made = file(model, classes_of(SNOW, NONE), ColdBefore(feels=feel(BITTER), beside=both))
    # Where cold days are rare the cold is the greater start; the base names the day's own alert.
    assert chance(made, KANSAS) == 80
    assert (base(made, KANSAS).alert, base(made, KANSAS).weather) == ("winter_storm_warning", None)
    # Where they are common the storm warning's is: the day is as it was.
    assert day(made, UTAH) == day(alone, UTAH)
    # Missouri's day keeps its record's storm warning level.
    assert day(made, 1) == day(alone, 1)
    # A cold warning with a winter advisory: the same, and the day is then an advisory day.
    advisory = file(model, classes_of(ADVISORY, NONE))
    assert chance(advisory, UTAH) > 9
    made = file(model, classes_of(COLD, NONE), ColdBefore(feels=feel(BITTER), advisories=both))
    assert chance(made, KANSAS) == 80
    assert base(made, KANSAS).weather == "cold"
    assert day(made, UTAH) == day(advisory, UTAH)
    # A morning that will feel mild: the cold start is its old level, so the advisory is greater.
    made = file(model, classes_of(COLD, NONE), ColdBefore(feels=feel(MILD), advisories=both))
    assert day(made, KANSAS) == day(advisory, KANSAS)
    # An alert upgraded in the morning shows the evening's chance as the one before.
    evening = file(model, classes_of(COLD, NONE))
    morning = file(
        model, classes_of(SNOW, NONE), ColdBefore(feels=feel(BITTER), beside=both),
        last=evening, at=world.utc("2027-01-13T11:37:00"),
    )  # fmt: skip
    assert chance(morning, KANSAS) == 80
    assert day(morning, UTAH).previous is not None
    assert round(100 * day(morning, UTAH).previous.p_no_school) == 9  # type: ignore[union-attr]


def test_the_forecast_s_snow_moves_no_cold_day_and_every_other_day_is_as_it_was() -> None:
    read = Forecasts({d: {i: forecast(8.0) for i in range(5)} for d in DAYS})
    models = [anchored(config, adjust=True) for config in (ON, SHUT_OFF)]
    given: dict[str, Any] = {"forecasts": read, "adjust": True}
    cold = [file(m, classes_of(COLD, NONE), **given) for m in models]
    assert chance(cold[0], KANSAS) == 80
    assert not day(cold[0], KANSAS).why.reasons
    for i in range(5):
        assert day(cold[0], i, 1) == day(cold[1], i, 1)
    for weather in (NONE, ADVISORY, SNOW, WeatherClass.ICE):
        new, old = (file(m, classes_of(weather, weather), **given) for m in models)
        assert new.to_json_bytes() == old.to_json_bytes()


AT_THE_LIMIT = (4.0, 13.0, 0.8)
"""Advisory, warning and cold days a winter that put the Utah district at 6 closings a winter."""


def test_a_cold_start_never_takes_the_forecast_from_a_district_s_snow_days() -> None:
    on, off = (anchored(config, adjust=True, utah=AT_THE_LIMIT) for config in (ON, SHUT_OFF))
    snow, cold = SITUATION_POSITION["snow_warning"], SITUATION_POSITION["cold"]
    # The limit of 6 closings a winter reads the new start: every one of its levels gives a little.
    levels = [percents(m.p[UTAH, [snow, cold]]) for m in (on, off)]
    assert levels == [[35, 79], [36, 8]]
    # With its cold days at their new start, the forecast on top of that is a little over 6 ...
    check = on.adjust_check
    assert check is not None
    assert check.mean is not None
    j = CLASSES.index("cold")
    snow_days = np.delete(check.mean[UTAH] * np.array(AT_THE_LIMIT), j).sum()
    assert snow_days + AT_THE_LIMIT[j] * on.p[UTAH, cold] > 6
    # ... which is no ground to leave the forecast out of its snow days: the count is as it was.
    assert np.isfinite(on.usual_snow[UTAH, snow])
    assert (check.capped, check.held_back) == (0, 0)
    assert np.array_equal(np.isfinite(on.usual_snow), np.isfinite(off.usual_snow))
    read = Forecasts({d: {i: forecast(12.0) for i in range(5)} for d in DAYS})
    made = [file(m, classes_of(SNOW, NONE), forecasts=read, adjust=True) for m in (on, off)]
    assert [chance(m, UTAH) for m in made] == [71, 72]
    # Every other district's levels, and its usual snow, are the same.
    others = [i for i in range(5) if i != UTAH]
    kinds = [k for k in range(on.p.shape[1]) if k != cold]
    assert np.array_equal(on.p[np.ix_(others, kinds)], off.p[np.ix_(others, kinds)])
    assert np.array_equal(on.usual_snow[others], off.usual_snow[others], equal_nan=True)


def test_a_cold_start_moves_no_other_district_s_snow_days_at_a_national_limit() -> None:
    def taught(config: PredictConfig) -> ServeModel:
        """Live storms have taught an advisory day 40%, more than the national limits allow."""
        settings = an.with_cold_start(an.AnchorSettings.of(config), line_of(config, USUAL_DAYS))
        anchor = an.fit(settings, exposure(AT_THE_LIMIT, **ALL), an.NO_LABELS, {})
        anchor = lifted(anchor, advisory=0.40, warning=0.57)
        return build_model(
            world.directory(), world.model(), config, lambda _x, _y: None, anchor=anchor
        )

    on, off = taught(ON), taught(SHUT_OFF)
    kinds = [SITUATION_POSITION[k] for k in ("advisory", "snow_warning")]
    others = [i for i in range(5) if i != UTAH]
    # The level the limit leaves is the one it left before. Settled with the cold starts, the one
    # district held lower would have left room for 37%.
    assert [percents(m.p[KANSAS, kinds]) for m in (on, off)] == [[31, 57]] * 2
    assert np.array_equal(on.p[np.ix_(others, kinds)], off.p[np.ix_(others, kinds)])
    # That district gives a little to its own cold days, as at every level.
    assert [percents(m.p[UTAH, kinds]) for m in (on, off)] == [[25, 33], [27, 36]]


def test_a_day_that_does_not_feel_cold_keeps_the_very_chance_it_had() -> None:
    for utah in (None, AT_THE_LIMIT):
        on, off = (anchored(config, utah=utah) for config in (ON, SHUT_OFF))
        was = file(off, classes_of(COLD, COLD))
        for value in (None, 15, MILD):
            now = file(on, classes_of(COLD, COLD), ColdBefore(feels=feel(value)))
            for i in range(5):
                a, b = day(now, i), day(was, i)
                assert (a.p_no_school, a.p_delay) == (b.p_no_school, b.p_delay)


def test_the_switch_off_is_the_file_as_it_was_byte_for_byte() -> None:
    bare = ON.model_copy(update={"cold_start": None})
    models = [anchored(config, adjust=True) for config in (SHUT_OFF, bare)]
    assert all(m.cold is None for m in models)
    both = frozenset((i, 0) for i in range(5))
    before = ColdBefore(
        {(0, 0): Before(went=2, first=False)}, feel(BITTER), beside=both, advisories=both
    )
    for row in ((COLD, COLD), (SNOW, COLD), (ADVISORY, NONE)):
        off, none = (file(m, classes_of(*row), before) for m in models)
        assert off.to_json_bytes() == none.to_json_bytes()
        assert b"cold_start" not in off.to_json_bytes()


def test_a_change_of_method_shows_no_earlier_chance_and_a_change_of_weather_does() -> None:
    on, off = anchored(), anchored(SHUT_OFF)
    later = world.utc("2027-01-13T05:07:00")
    cold = classes_of(COLD, COLD)
    for before, now in ((off, on), (on, off)):
        made = file(now, cold, last=file(before, cold), at=later)
        assert day(made, KANSAS).previous is None
    # The forecast of the morning arrives, or is lost: the weather did not change.
    unread, read = ColdBefore(), ColdBefore(feels=feel(BITTER))
    for first, second in ((unread, read), (read, unread)):
        made = file(on, cold, second, last=file(on, cold, first), at=later)
        assert day(made, KANSAS).previous is None
    # A warmer forecast, or school held on the day before, is a change of the day itself.
    made = file(on, cold, ColdBefore(feels=feel(0)), last=file(on, cold), at=later)
    was = day(made, KANSAS).previous
    assert was is not None
    assert (round(100 * was.p_no_school), chance(made, KANSAS)) == (80, 62)


# --- the live labels ------------------------------------------------------------------------------


def label(  # noqa: PLR0913 - one row's fields
    k: int, *, closed: bool, first: bool = True, feels: int | None = BITTER, noted: bool = True,
    weather: str = "cold",
) -> an.LiveRow:  # fmt: skip
    note = ColdNote(first=first, feels=feels, start=0.8, said=0.8) if noted else None
    return an.LiveRow(
        day=date(2027, 1, 5 + k % 3),
        district=f"17{k:05d}",
        market=f"60{k % 5}",
        tier="A",
        label="no_school" if closed else "unnamed",
        weather=weather,
        cold=note,
    )


def alpha(rows: list[an.LiveRow]) -> float:
    settings = an.with_cold_start(an.AnchorSettings.of(ON), the_line())
    known = {row.district: (2.0, 0.75, USUAL_DAYS) for row in rows}
    given = replace(exposure(), districts=known)
    found = an.fit(settings, given, an.LiveLabels(rows=tuple(rows)), {})
    return found.fits["cold"].alpha


def test_only_a_true_first_day_that_felt_cold_enough_teaches_the_line() -> None:
    start = alpha([])
    assert start == pytest.approx(the_line().base, abs=1e-6)
    opened = [label(k, closed=False) for k in range(60)]
    assert alpha(opened) < start - 0.1
    for change in ({"first": False}, {"feels": -4}, {"feels": None}, {"noted": False}):
        assert alpha([label(k, closed=False, **change) for k in range(60)]) == start
    assert alpha([label(k, closed=True) for k in range(60)]) > start


def test_the_country_s_start_learns_from_whole_storms_as_the_plan_says() -> None:
    # Storms two weeks apart that close nobody, one in five or nine in ten of 60 districts in 20
    # markets, each a first cold day where such days are rare, from a start of 80%.
    def after(storms: int, closed: int) -> int:
        rows = [
            replace(
                label(k, closed=k < closed),
                day=date(2027, 1, 4) + timedelta(days=14 * storm),
                market=f"{600 + k % 20}",
            )
            for storm in range(storms)
            for k in range(60)
        ]
        trials: dict[an.Tier, an.Trials] = {"A": an.Trials(hits=90, trials=100, dates=10)}
        settings = an.with_cold_start(an.AnchorSettings.of(ON), the_line())
        labels = an.LiveLabels(rows=tuple(rows), trials=trials)
        known = {f"17{k:05d}": (2.0, 0.75, USUAL_DAYS) for k in range(60)}
        found = an.fit(settings, replace(exposure(), districts=known), labels, {}).fits["cold"]
        return round(100 * float(found.level(0.0)))

    assert after(0, 0) == 80
    assert [after(n, 0) for n in (1, 3, 8)] == [77, 41, 1]
    assert [after(n, 12) for n in (1, 3, 8)] == [78, 62, 24]
    assert [after(n, 54) for n in (1, 3, 8)] == [81, 90, 99]


def test_with_the_line_off_every_cold_day_teaches_the_class_as_before() -> None:
    settings = an.AnchorSettings.of(SHUT_OFF)
    assert settings.cold is None
    rows = [label(k, closed=True, noted=False) for k in range(60)]
    found = an.fit(settings, exposure(), an.LiveLabels(rows=tuple(rows)), {})
    assert found.fits["cold"].alpha > settings.priors["cold"].alpha_mean


def test_a_state_set_by_hand_starts_at_its_number_and_no_other_state_moves() -> None:
    by_hand = ON.model_copy(
        update={"cold_start": FOUND.model_copy(update={"by_hand": {"ks": 0.55}})}
    )
    cold = classes_of(COLD, COLD)
    before, after = file(anchored(), cold), file(anchored(by_hand), cold)
    assert chance(after, KANSAS) == 55
    assert base(after, KANSAS).rests == "winter"
    for i in (1, 2, 3, UTAH):
        assert day(after, i) == day(before, i)


def test_no_live_day_or_start_moves_the_trial_or_the_earlier_levels() -> None:
    settings = an.with_cold_start(an.AnchorSettings.of(ON), the_line())
    anchor = an.fit(settings, exposure(None, **ALL), an.NO_LABELS, {})
    earlier = earlier_anchor(ON, world.model(), anchor)
    given = an.fit(an.AnchorSettings.of(ON), exposure(None, **ALL), an.NO_LABELS, {})
    plain = earlier_anchor(ON, world.model(), given)
    assert earlier is not None
    assert plain is not None
    assert earlier.settings.cold is None
    assert earlier.settings.priors["cold"].target == 0.10
    units = [an.Unit(x, None, None) for x in world.directory().district_ids]
    assert np.array_equal(earlier.rates(units).p, plain.rates(units).p)
    # C is asked on the day as before.
    assert trial.alert_base("cold_start", "cold", None)
    assert trial.alert_base("cold_start", None, "winter_storm_warning")

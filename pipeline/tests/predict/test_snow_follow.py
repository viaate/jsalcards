"""The snow-follow switch (docs/predict.md, "Snow follow"): with it on, alert days take one
precipitation measure (offset 1, an inch of ice as 10 of snow, slopes 1.25 and 3.0) and a no-alert
day rises with its 9 PM forecast snow or ice, never over the same district's advisory day with the
same read; with it off, every setting and every file is today's, byte for byte."""

import copy
import math
from dataclasses import replace
from datetime import date, datetime, timedelta

import numpy as np
import pytest

from predict import world
from predict.test_forecast_adjust import DAY, EAST, NATION, RUN, SNAPSHOT, forecast
from snowlight.predict import anchor as an
from snowlight.predict import forecast_adjust as fa
from snowlight.predict.config import PredictConfig
from snowlight.predict.exposure import Exposure
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import (
    SITUATION_POSITION,
    AdjustCheck,
    ServeModel,
    build_model,
    follow_note,
    forecast_file,
)
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.predictions import (
    ClassBase,
    Forecast,
    IceReason,
    PredictionsFile,
    SnowTotalReason,
)

CONFIG = PredictConfig.load()
FOLLOW_KEYS = ("snow_follow", *fa.FOLLOW_KEYS)


def config_with(**changes: object) -> PredictConfig:
    """The committed settings with ``forecast_adjustment`` changed (a key set to ``None`` is
    taken out)."""
    score = copy.deepcopy(CONFIG.live_score)
    block = score["forecast_adjustment"]
    for key, value in changes.items():
        if value is None:
            block.pop(key, None)
        else:
            block[key] = value  # type: ignore[assignment]
    return CONFIG.model_copy(update={"live_score": score})


ON = fa.AdjustSettings.of(CONFIG)
OFF = fa.AdjustSettings.of(config_with(snow_follow=False))
BEFORE = fa.AdjustSettings.of(config_with(**dict.fromkeys(FOLLOW_KEYS)))


def test_the_committed_switch_is_on_and_serves_the_one_measure() -> None:
    block = CONFIG.live_score["forecast_adjustment"]
    assert block["snow_follow"] is True
    assert ON.no_alert_slope == 2.64
    # Alert days: the bench's fix 1 (B-1) at its live picks, everything else as today's.
    assert (ON.snow_offset, ON.ice_snow, ON.timing_max) == (1.0, 10.0, 0.2)
    assert dict(ON.snow_amount_slopes) == {"advisory": 1.25, "warning": 3.0}
    assert ON.ice_snow == fa.NO_ALERT_ICE_SNOW  # one ice weight on every day
    measure = replace(
        OFF,
        snow_offset=1.0,
        ice_snow=10.0,
        timing_max=0.2,
        snow_amount_slopes={"advisory": 1.25, "warning": 3.0},
    )
    assert replace(ON, no_alert_slope=0.0) == measure


def test_the_one_measure_lowers_a_light_alert_day_and_raises_a_heavy_one() -> None:
    """On alert days the chance follows the snow amount both ways: under the usual snow it reads
    lower than the class level, over it higher, and more snow never reads lower."""
    settings = replace(ON, timing_bus=False)
    for klass, p0 in (("advisory", 0.3), ("warning", 0.6)):
        shown = []
        for snow in (0.0, 0.5, 2.0, 4.0, 8.0, 14.0):
            moved = fa.adjusted(
                p0, 0.1, klass, 4.0, forecast(snow), DAY, EAST, settings, 0.01, 0.99
            )
            shown.append(p0 if moved is None else moved.p_no_school)
        assert shown[0] < p0 < shown[-1], (klass, shown)
        assert shown == sorted(shown), (klass, shown)


def test_the_switch_off_is_today_s_settings_exactly() -> None:
    assert OFF == BEFORE
    assert OFF.no_alert_slope == 0.0
    assert (OFF.snow_offset, OFF.ice_snow) == (0.5, 25.0)
    assert dict(OFF.snow_amount_slopes) == {"advisory": 1.65, "warning": 3.0}


def test_a_negative_no_alert_slope_is_refused() -> None:
    with pytest.raises(ValueError, match="only adds"):
        fa.AdjustSettings.of(config_with(snow_follow_no_alert_slope=-1.0))


def test_a_missing_value_is_refused_with_the_switch_on() -> None:
    with pytest.raises(KeyError):
        fa.AdjustSettings.of(config_with(snow_follow_no_alert_slope=None))


# --- no-alert days: the ramp and its cap -------------------------------------------------------


def ramp(code: int | None, scale: float = 1.0, cap: float = 0.99, p0: float = 0.01) -> float | None:
    return fa.no_alert_chance(p0, code, scale, ON, cap=cap, floor=0.01, ceiling=0.99)


def fitted(code: int, scale: float = 1.0, p0: float = 0.01) -> float:
    """score_c's A-F1c: x = ln(1 + (s + 10 i) scale) of the code's middles, rounded, clipped."""
    x = math.log1p((fa.SNOW_CODE[code] + 10 * fa.ICE_CODE[code]) * scale)
    raw = 1 / (1 + math.exp(-(math.log(p0 / (1 - p0)) + 2.64 * x)))
    return min(max(round(raw, 2), 0.01), 0.99)


def test_a_quiet_cold_or_unread_no_alert_day_does_not_move() -> None:
    assert ramp(None) is None
    for code in (0, 9, 10, 11, 12, 13):
        assert ramp(code) is None, code
    assert ramp(3, scale=0.0) is None
    assert fa.no_alert_chance(0.01, 4, 1.0, OFF, cap=0.99, floor=0.01, ceiling=0.99) is None


def test_a_no_alert_day_rises_with_its_code_s_snow_and_ice_by_the_fitted_ramp() -> None:
    for code in range(1, 9):
        for scale in (1.0, 0.6):
            expected = fitted(code, scale)
            assert ramp(code, scale) == (expected if expected > 0.01 else None), (code, scale)
    shown = [ramp(code) or 0.01 for code in range(1, 6)]
    assert shown == sorted(shown)
    assert len(set(shown)) == len(shown)
    # Less of the window still to come (a smaller scale) never reads higher.
    assert (ramp(3, 0.5) or 0.01) <= (ramp(3) or 0.01)
    # Ice: a tenth of ice (code 7, 0.15 in) counts as 1.5 in of snow, with the quiet 0.1 in.
    assert fa.no_alert_measure(7, 1.0) == pytest.approx(math.log1p(0.1 + 1.5))
    assert fa.no_alert_measure(0, 1.0) is None


def test_a_no_alert_day_never_goes_over_its_advisory_day() -> None:
    for code in (1, 3, 5, 8):
        found = ramp(code, cap=0.07)
        assert found is None or found <= 0.07
    assert ramp(5, cap=0.07) == 0.07
    assert ramp(5, cap=0.01) is None
    # Only the advisory day caps it (score_c's C: max(A, min(p1, p_adv))).
    assert ramp(5, cap=0.95, p0=0.5) == 0.95
    assert ramp(5, cap=0.95, p0=0.97) is None


def test_a_no_alert_day_s_line_names_the_snow_or_the_ice() -> None:
    line = fa.no_alert_line(5, forecast(2.4, spread=0.3))
    assert isinstance(line, SnowTotalReason)
    assert (line.points, line.low, line.high, line.against, line.at) == (5, 2.0, 3.0, "none", RUN)
    icy = fa.no_alert_line(3, forecast(0.0, ice=0.1, code=7))
    assert isinstance(icy, IceReason)
    assert icy.points == 3
    # A quiet or cold code takes no ramp, so it has no line, whatever its tenths of snow.
    assert fa.no_alert_line(2, forecast(0.3, code=0)) is None
    assert fa.no_alert_line(2, forecast(0.3, code=10)) is None


# --- serving ------------------------------------------------------------------------------------


def model_with(settings: fa.AdjustSettings) -> ServeModel:
    anchor = an.fit(
        an.AnchorSettings.of(CONFIG), Exposure((), {}, {}, {}, {}, {}), an.NO_LABELS, {}
    )
    anchor = replace(anchor, climate=NATION, adjust=replace(settings, timing_bus=False))
    return build_model(
        world.directory(), world.model(), world.CONFIG, lambda _x, _y: None, anchor=anchor
    )


DAYS = (date(2026, 1, 14), date(2026, 1, 15))
AT = world.utc("2026-01-14T03:00:00")  # 9 PM CST: Missouri's and Kansas's snapshot


def classes_of() -> np.ndarray:
    """District 0 has an advisory; the rest have no winter alert. District 3's read is 0.3 in, a
    quiet code (under half an inch): score_c's C gives it no raise."""
    found = np.full((len(world.DISTRICTS), 2), int(WeatherClass.NONE), dtype=np.int64)
    found[0, :] = int(WeatherClass.ADVISORY)
    return found


FORECASTS = Forecasts(
    {DAYS[0]: {0: forecast(3.0), 1: forecast(3.0, spread=0.4), 2: forecast(0.0), 3: forecast(0.3)}}
)


def made(
    settings: fa.AdjustSettings, at: datetime = AT, forecasts: Forecasts = FORECASTS
) -> PredictionsFile:
    return forecast_file(
        model_with(settings), classes_of(), DAYS, at, closed_on=lambda _d: None, last=None,
        forecasts=forecasts, adjust=True,
    )  # fmt: skip


def test_with_the_switch_off_the_file_is_today_s_byte_for_byte() -> None:
    assert made(OFF).to_json_bytes() == made(BEFORE).to_json_bytes()
    days = {e.district: e.days for e in made(OFF).districts}
    snowy = days[1][0]
    assert isinstance(snowy, Forecast)
    assert snowy.why.reasons == ()


def test_a_snowy_no_alert_morning_reads_higher_and_names_the_snow() -> None:
    model = model_with(ON)
    file = made(ON)
    days = {e.district: e.days for e in file.districts}
    snowy, dry, dusting = days[1][0], days[2][0], days[3][0]
    p0 = float(model.p[1, SITUATION_POSITION["none"]])
    assert isinstance(snowy, Forecast)
    assert snowy.p_no_school > p0
    assert not isinstance(snowy.why.base, ClassBase)
    assert snowy.why.total() == round(snowy.p_no_school * 100)
    (line,) = snowy.why.reasons
    assert isinstance(line, SnowTotalReason)
    assert (line.low, line.high, line.against) == (2.0, 4.0, "none")
    # Never over the same district's chance as an advisory day with the same read.
    advisory = made(ON).districts[0].days[0]
    assert isinstance(advisory, Forecast)
    assert snowy.p_no_school <= advisory.p_no_school
    for quiet in (dry, dusting):
        assert isinstance(quiet, Forecast)
        assert quiet.why.reasons == ()
    # The next day has no read; before the day's first read (4 PM the evening before on the
    # school's clock) nothing moves.
    later = days[1][1]
    assert isinstance(later, Forecast)
    assert later.why.reasons == ()
    early = made(ON, at=fa.first_read(DAYS[0], "America/Chicago") - timedelta(minutes=1))
    assert all(
        isinstance(d, Forecast) and d.why.reasons == ()
        for e in early.districts
        if e.district != 0
        for d in e.days
    )
    # From it on, before the snapshot too, the same read raises the day, but no higher than the
    # district's advisory class level: before 9 PM an advisory day keeps its class level (the
    # lead's rulings of Dec 19 and 20, 2026), so that is the advisory chance with the same read.
    sooner = made(ON, at=AT - timedelta(minutes=61))
    raised = {e.district: e.days for e in sooner.districts}[1][0]
    level = round(float(model.p[1, SITUATION_POSITION["advisory"]]), 2)
    assert isinstance(raised, Forecast)
    assert p0 < raised.p_no_school == min(snowy.p_no_school, level) < snowy.p_no_school
    (early_line,) = raised.why.reasons
    assert isinstance(early_line, SnowTotalReason)
    assert (early_line.low, early_line.high) == (line.low, line.high)
    assert raised.why.total() == round(raised.p_no_school * 100)
    held = sooner.districts[0].days[0]
    assert isinstance(held, Forecast)
    assert (held.p_no_school, held.why.reasons, held.why.fc) == (
        round(float(model.p[0, SITUATION_POSITION["advisory"]]), 2),
        (),
        0,
    )
    assert PredictionsFile.from_json_bytes(file.to_json_bytes()) == file


def test_a_failed_read_keeps_the_last_file_s_raise_from_the_same_snapshot() -> None:
    model = model_with(ON)
    first = forecast_file(
        model, classes_of(), DAYS, AT, closed_on=lambda _d: None, last=None,
        forecasts=FORECASTS, adjust=True,
    )  # fmt: skip
    later = forecast_file(
        model, classes_of(), DAYS, AT + timedelta(minutes=30), closed_on=lambda _d: None,
        last=first, forecasts=Forecasts({}), adjust=True,
    )  # fmt: skip
    before = {e.district: e.days for e in first.districts}[1][0]
    after = {e.district: e.days for e in later.districts}[1][0]
    assert isinstance(before, Forecast)
    assert isinstance(after, Forecast)
    assert (after.p_no_school, after.why.reasons) == (before.p_no_school, before.why.reasons)


def test_a_failing_national_check_leaves_the_forecast_out_of_no_alert_days_too() -> None:
    """A failing national check fills the usual snow with NaN at full shape (serve._usual_snow),
    so ``cli._adjusting`` stays true; the no-alert ramp reads the check itself and serves the
    chain's chance, a raise kept from the last file included (the How page: "we leave the
    forecast out of every day's chance that day")."""
    good = model_with(ON)
    first = forecast_file(
        good, classes_of(), DAYS, AT, closed_on=lambda _d: None, last=None,
        forecasts=FORECASTS, adjust=True,
    )  # fmt: skip
    failed = copy.copy(good)
    failed.adjust_check = AdjustCheck({}, ("advisory_mean",), 0)
    failed.usual_snow = np.full_like(good.usual_snow, np.nan)
    for last, forecasts in ((None, FORECASTS), (first, Forecasts({}))):
        file = forecast_file(
            failed, classes_of(), DAYS, AT + timedelta(minutes=30), closed_on=lambda _d: None,
            last=last, forecasts=forecasts, adjust=True,
        )  # fmt: skip
        snowy = {e.district: e.days for e in file.districts}[1][0]
        assert isinstance(snowy, Forecast)
        assert snowy.p_no_school == float(good.p[1, SITUATION_POSITION["none"]])
        assert snowy.why.reasons == ()


def test_the_alert_day_s_snapshot_rule_holds_for_the_no_alert_ramp() -> None:
    assert fa.snapshot(DAY, EAST) == SNAPSHOT


def test_the_raise_arriving_at_the_first_read_is_not_said_as_up_from() -> None:
    """The file before the day's first read serves the chain's chance; the one at it the raise.
    That is the forecast arriving, not the weather changing, so no "Up from" is said (as on
    alert days)."""
    model = model_with(ON)
    opening = fa.first_read(DAYS[0], "America/Chicago")
    early = forecast_file(
        model, classes_of(), DAYS, opening - timedelta(minutes=1), closed_on=lambda _d: None,
        last=None, forecasts=FORECASTS, adjust=True,
    )  # fmt: skip
    later = forecast_file(
        model, classes_of(), DAYS, opening, closed_on=lambda _d: None, last=early,
        forecasts=FORECASTS, adjust=True,
    )  # fmt: skip
    before = {e.district: e.days for e in early.districts}[1][0]
    after = {e.district: e.days for e in later.districts}[1][0]
    assert isinstance(before, Forecast)
    assert isinstance(after, Forecast)
    assert after.p_no_school > before.p_no_school
    assert after.previous is None


def test_a_missing_read_serves_today_s_chance_and_the_pass_notes_it() -> None:
    model = model_with(ON)
    unread = forecast_file(
        model, classes_of(), DAYS, AT, closed_on=lambda _d: None, last=None,
        forecasts=Forecasts({}), adjust=True,
    )  # fmt: skip
    today = forecast_file(
        model_with(OFF), classes_of(), DAYS, AT, closed_on=lambda _d: None, last=None,
        forecasts=Forecasts({}), adjust=True,
    )  # fmt: skip
    for mine, theirs in zip(unread.districts, today.districts, strict=True):
        if mine.district != 0:
            assert mine.days == theirs.days
    note = follow_note(unread, model, Forecasts({}))
    assert note is not None
    # Districts 1 to 4 are past the first day's first read (4 PM the evening before; Utah's 9 PM
    # is an hour later), 0 has an alert; the second day's first read is 4 PM the next afternoon.
    calm = 4
    assert f"{calm:,} no-alert district-days read, 0 raised" in note
    assert f"{calm:,} with no read (0 kept" in note
    read = follow_note(made(ON), model, FORECASTS)
    assert read is not None
    assert "1 raised by this pass's read" in read
    assert follow_note(made(OFF), model_with(OFF), FORECASTS) is None


def test_the_wider_offset_keeps_the_timing_band_check() -> None:
    """With the one measure's offset 1.0, L5's timing_max 0.4 would let the timing band's lower
    edge fall with more snow at snow_per_log 1.0 ((0.5 + 1.0) 0.4 > 1.0 x 0.5), so the switch
    serves 0.2 and a wider one is refused."""
    with pytest.raises(ValueError, match="too wide"):
        fa.AdjustSettings.of(config_with(snow_follow_timing_max=0.4))

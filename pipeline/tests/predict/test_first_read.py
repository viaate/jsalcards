"""The no-alert read from 4 PM (docs/predict.md, "The no-alert read from 4 PM"; the lead's rulings
of Dec 20, 2026): from 4 PM the evening before on the school's own clock (15 hours before its
7 AM) every pass's newest read moves a no-alert day, never over the district's advisory class
level and never under what it shows with no read (the floor, or a record's start such as the day
after a winter closing); before 4 PM it shows exactly what it showed before this change; an alert
day keeps its class level until the 9 PM snapshot, as before; from the snapshot on, the
snapshot's read holds, as before."""

import copy
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from predict import world
from predict.test_forecast_adjust import forecast
from predict.test_snow_follow import DAYS, ON, classes_of, model_with
from snowlight.predict import calendar, ndfd, serve
from snowlight.predict import forecast_adjust as fa
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import SITUATION_POSITION, AdjustCheck, ServeModel, forecast_file
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.predictions import (
    ClassBase,
    Forecast,
    PredictionsFile,
    SnowTotalReason,
    StateRecordBase,
)

CHICAGO = "America/Chicago"
DENVER = "America/Denver"
US_ZONES = (
    "America/New_York",
    CHICAGO,
    DENVER,
    "America/Phoenix",
    "America/Los_Angeles",
    "America/Anchorage",
    "Pacific/Honolulu",
)
"""Every clock a US school keeps (the deployed districts are in the first five)."""
TEN_AM = world.utc("2026-01-13T16:00:00")  # 10 AM CST the day before DAYS[0]: before 4 PM
FOUR_PM = world.utc("2026-01-13T22:00:00")  # 4 PM CST the evening before DAYS[0]
NINE_PM = world.utc("2026-01-14T03:00:00")  # 9 PM CST: the class snapshot
HEAVY = forecast(8.0)  # 8 inches still to come: a snow code
QUIET = forecast(0.0)  # no snow: a quiet code
NONE_K = SITUATION_POSITION["none"]
ADVISORY_K = SITUATION_POSITION["advisory"]


def file_at(  # noqa: PLR0913 - the model, the moment, the read and the day's inputs
    model: ServeModel,
    at: datetime,
    forecasts: Forecasts,
    classes: np.ndarray | None = None,
    *,
    last: PredictionsFile | None = None,
    closed: frozenset[int] = frozenset(),
) -> PredictionsFile:
    def off(day: date) -> frozenset[int]:
        """Closed under a winter alert class on the school day before DAYS[0] only."""
        return closed if day == DAYS[0] - timedelta(days=1) else frozenset()

    return forecast_file(
        model, classes_of() if classes is None else classes, DAYS, at, closed_on=off,
        last=last, forecasts=forecasts, adjust=True, closed_alerted=off,
    )  # fmt: skip


def day_of(file: PredictionsFile, district: int, d: int = 0) -> Forecast:
    found = {entry.district: entry.days for entry in file.districts}[district][d]
    assert isinstance(found, Forecast)
    return found


@pytest.mark.parametrize("zone", US_ZONES)
def test_the_first_read_is_4_pm_the_evening_before_on_each_zone_s_clock(zone: str) -> None:
    for day in DAYS:
        opening = fa.first_read(day, zone)
        four = datetime.combine(day - timedelta(days=1), time(16), tzinfo=ZoneInfo(zone))
        assert opening == four.astimezone(UTC)
        # 15 hours before 7 AM on a day the clocks do not change, 5 hours before the snapshot.
        assert ndfd.bus_time(day, zone) - opening == timedelta(hours=15)
        assert fa.snapshot(day, zone) - opening == timedelta(hours=5)
        # The file holds the day by then (today and tomorrow in Los Angeles time).
        assert day in calendar.forecast_days(opening, PredictConfig.load().serve.forecast_zone)


@pytest.mark.parametrize(
    ("monday", "zone", "utc"),
    [
        # Spring forward on Sunday Mar 8, 2026: 4 PM Sunday is daylight time, an hour sooner in
        # UTC than a week before; Arizona keeps its clock.
        (date(2026, 3, 9), "America/New_York", "2026-03-08T20:00:00"),
        (date(2026, 3, 2), "America/New_York", "2026-03-01T21:00:00"),
        (date(2026, 3, 9), CHICAGO, "2026-03-08T21:00:00"),
        (date(2026, 3, 9), DENVER, "2026-03-08T22:00:00"),
        (date(2026, 3, 9), "America/Phoenix", "2026-03-08T23:00:00"),
        (date(2026, 3, 9), "America/Los_Angeles", "2026-03-08T23:00:00"),
        # Fall back on Sunday Nov 1, 2026: 4 PM Sunday is standard time, an hour later in UTC.
        (date(2026, 11, 2), "America/New_York", "2026-11-01T21:00:00"),
        (date(2026, 10, 26), "America/New_York", "2026-10-25T20:00:00"),
        (date(2026, 11, 2), CHICAGO, "2026-11-01T22:00:00"),
        (date(2026, 11, 2), DENVER, "2026-11-01T23:00:00"),
        (date(2026, 11, 2), "America/Phoenix", "2026-11-01T23:00:00"),
        (date(2026, 11, 2), "America/Los_Angeles", "2026-11-02T00:00:00"),
    ],
)
def test_on_the_days_the_clocks_change_it_is_still_4_pm_on_the_school_s_clock(
    monday: date, zone: str, utc: str
) -> None:
    assert fa.first_read(monday, zone) == world.utc(utc)
    assert fa.snapshot(monday, zone) - fa.first_read(monday, zone) == timedelta(hours=5)


@pytest.mark.parametrize("district", [1, 4])  # Central time and Mountain time
def test_at_3_59_pm_a_no_alert_day_shows_what_it_showed_before_and_at_4_pm_its_read(
    district: int,
) -> None:
    model = model_with(ON)
    zone = model.time_zone[district]
    assert zone == (CHICAGO if district == 1 else DENVER)
    found = Forecasts({DAYS[0]: {district: HEAVY}})
    opening = fa.first_read(DAYS[0], zone)
    before = day_of(file_at(model, opening - timedelta(minutes=1), found), district)
    unread = day_of(file_at(model, opening - timedelta(minutes=1), Forecasts({})), district)
    assert before == unread
    assert (before.p_no_school, before.why.reasons) == (0.01, ())
    at_four = day_of(file_at(model, opening, found), district)
    assert at_four.p_no_school > 0.01
    (line,) = at_four.why.reasons
    assert isinstance(line, SnowTotalReason)
    assert line.at == HEAVY.run_time
    assert at_four.why.total() == round(at_four.p_no_school * 100)
    # Before 9 PM never over the district's advisory class level (an advisory day keeps it then).
    assert at_four.p_no_school <= round(float(model.p[district, ADVISORY_K]), 2)


def test_on_a_day_the_clocks_change_the_read_starts_at_4_pm_there() -> None:
    model = model_with(ON)
    days = (date(2026, 3, 9), date(2026, 3, 10))  # the Monday after spring forward
    found = Forecasts({days[0]: {1: HEAVY, 4: HEAVY}})

    def made(at: datetime) -> PredictionsFile:
        return forecast_file(
            model, classes_of(), days, at, closed_on=lambda _d: None, last=None,
            forecasts=found, adjust=True,
        )  # fmt: skip

    for district, zone in ((1, CHICAGO), (4, DENVER)):
        opening = fa.first_read(days[0], zone)
        assert opening.astimezone(ZoneInfo(zone)).time() == time(16)
        early = day_of(made(opening - timedelta(minutes=1)), district)
        assert (early.p_no_school, early.why.reasons) == (0.01, ())
        assert day_of(made(opening), district).p_no_school > 0.01


DEPLOYED_ZONES = US_ZONES[:5]
"""Eastern, Central, Mountain, Arizona and Pacific: every clock a deployed district keeps."""
SPRING_MONDAY = date(2026, 3, 9)  # the clocks spring forward on Sunday Mar 8, 2026
FALL_MONDAY = date(2026, 11, 2)  # and fall back on Sunday Nov 1, 2026


@pytest.mark.parametrize(
    ("zone", "monday"),
    [
        *(pytest.param(zone, None, id=f"{zone}-wednesday") for zone in DEPLOYED_ZONES),
        *(
            pytest.param(zone, monday, id=f"{zone}-{name}")
            for monday, name in ((SPRING_MONDAY, "spring-forward"), (FALL_MONDAY, "fall-back"))
            for zone in ("America/New_York", "America/Los_Angeles")
        ),
    ],
)
def test_on_each_deployed_clock_3_59_pm_is_as_with_no_read_and_4_pm_takes_the_read(
    zone: str, monday: date | None
) -> None:
    """The serve-level boundary on each deployed zone's clock (district 1, which has no alert,
    put on ``zone``), on a Wednesday and on the Mondays after the clocks change in Eastern and
    Pacific time: the file made at 3:59 PM the evening before is the file with no read, and the
    one made at 4:00 PM raises the day by its read, never over its advisory class level."""
    model = copy.copy(model_with(ON))
    model.time_zone = tuple(zone if i == 1 else z for i, z in enumerate(model.time_zone))
    days = DAYS if monday is None else (monday, monday + timedelta(days=1))
    found = Forecasts({days[0]: {1: HEAVY}})

    def made(at: datetime, forecasts: Forecasts) -> PredictionsFile:
        return forecast_file(
            model, classes_of(), days, at, closed_on=lambda _d: None, last=None,
            forecasts=forecasts, adjust=True,
        )  # fmt: skip

    opening = fa.first_read(days[0], zone)
    local = opening.astimezone(ZoneInfo(zone))
    assert (local.date(), local.time()) == (days[0] - timedelta(days=1), time(16))
    early = made(opening - timedelta(minutes=1), found)
    assert early == made(opening - timedelta(minutes=1), Forecasts({}))
    assert (day_of(early, 1).p_no_school, day_of(early, 1).why.reasons) == (0.01, ())
    at_four = day_of(made(opening, found), 1)
    assert 0.01 < at_four.p_no_school <= round(float(model.p[1, ADVISORY_K]), 2)
    (line,) = at_four.why.reasons
    assert isinstance(line, SnowTotalReason)
    assert at_four.why.total() == round(at_four.p_no_school * 100)


def test_a_day_with_no_forecast_snow_stays_at_the_floor_after_4_pm() -> None:
    model = model_with(ON)
    for found in (Forecasts({DAYS[0]: {1: QUIET}}), Forecasts({})):
        for at in (FOUR_PM, NINE_PM - timedelta(minutes=1), NINE_PM):
            quiet = day_of(file_at(model, at, found), 1)
            assert (quiet.p_no_school, quiet.why.reasons) == (0.01, ())


def test_an_alert_day_keeps_its_class_level_until_the_9_pm_snapshot() -> None:
    """A1's gates failed for alert rows, so an alert day takes no read before 9 PM: before 4 PM,
    from 4 PM and to a minute before 9 PM, its class level with no line and ``fc`` 0, whatever
    was read, as with no read at all; from 9 PM on the read moves it, as before."""
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {0: HEAVY, 1: HEAVY}})
    level = round(float(model.p[0, ADVISORY_K]), 2)
    for at in (TEN_AM, FOUR_PM - timedelta(minutes=1), FOUR_PM, NINE_PM - timedelta(minutes=1)):
        held = day_of(file_at(model, at, found), 0)
        assert isinstance(held.why.base, ClassBase)
        assert (held.p_no_school, held.why.reasons, held.why.fc) == (level, (), 0)
        assert held == day_of(file_at(model, at, Forecasts({})), 0)
    moved = day_of(file_at(model, NINE_PM, found), 0)
    assert moved.p_no_school > level
    assert moved.why.reasons
    assert moved.why.fc is None


def test_from_the_9_pm_snapshot_the_snapshot_s_read_holds_as_before() -> None:
    """From 9 PM the no-alert day's chance is the 9 PM read's, capped at the advisory chance
    with the same read, at every later pass; a pass whose read fails keeps the last file's raise:
    from 9 PM the 9 PM read's, where a file since 9 PM read the day, and before 9 PM one from a
    file made from 4 PM on. (A failed read at 9 PM with no file since 9 PM that read the day:
    the next test.)"""
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {0: HEAVY, 1: HEAVY}})
    nine = day_of(file_at(model, NINE_PM, found), 1)
    advisory = day_of(file_at(model, NINE_PM, found), 0)
    assert 0.01 < nine.p_no_school <= advisory.p_no_school
    for later in (NINE_PM + timedelta(minutes=20), NINE_PM + timedelta(hours=8)):
        assert day_of(file_at(model, later, found), 1).p_no_school == nine.p_no_school
    # A failed read: the 9:07 PM raise is kept at 9:27 PM, and the 4:47 PM one at 5:07 PM.
    evening = file_at(model, NINE_PM - timedelta(minutes=13), found)
    assert day_of(evening, 1).why.reasons
    snapped = file_at(model, NINE_PM + timedelta(minutes=7), found, last=evening)
    held = day_of(file_at(model, NINE_PM + timedelta(minutes=27), Forecasts({}), last=snapped), 1)
    assert (held.p_no_school, held.why.reasons) == (
        day_of(snapped, 1).p_no_school,
        day_of(snapped, 1).why.reasons,
    )
    afternoon = file_at(model, FOUR_PM + timedelta(minutes=47), found)
    kept = day_of(file_at(model, FOUR_PM + timedelta(minutes=67), Forecasts({}), last=afternoon), 1)
    assert kept.why.reasons
    assert (kept.p_no_school, kept.why.reasons) == (
        day_of(afternoon, 1).p_no_school,
        day_of(afternoon, 1).why.reasons,
    )
    # A file made before 4 PM holds no raise to keep.
    noon = file_at(model, FOUR_PM - timedelta(hours=4), found)
    assert serve._kept(noon, model) == {}


def test_a_failed_read_from_9_pm_keeps_the_last_raise_until_a_9_pm_read_works() -> None:
    """The lead's ruling of Dec 20, 2026 (the review's finding 3), in place of the test that
    asserted the drop: a pass at or after the 9 PM snapshot whose read fails, where no file since
    the snapshot has read the day, keeps the last raise made from 4 PM on, as a failed read
    before 9 PM does, and not the start: never a swing to the start and back (PHYS-S7). The next
    pass whose read works shows the 9 PM read, which then holds, a raise or none."""
    model = model_with(ON)
    evening = file_at(model, NINE_PM - timedelta(minutes=13), Forecasts({DAYS[0]: {1: HEAVY}}))
    raised = day_of(evening, 1)
    assert raised.p_no_school > 0.01
    assert raised.why.reasons
    # The 9:07 PM and 9:37 PM reads fail: the 8:47 PM raise shows at both, with no move said.
    first = file_at(model, NINE_PM + timedelta(minutes=7), Forecasts({}), last=evening)
    second = file_at(model, NINE_PM + timedelta(minutes=37), Forecasts({}), last=first)
    for failed in (first, second):
        kept = day_of(failed, 1)
        assert (kept.p_no_school, kept.why.reasons) == (raised.p_no_school, raised.why.reasons)
        assert kept.previous is None
    # The 10:07 PM read works: the 9 PM run's read (3 inches; from 9 PM capped at the advisory
    # day's chance with the same read, not its class level, so not the 8:47 PM chance) shows as
    # a pass with no last file shows it, and a failed read after it keeps it.
    snap = Forecasts({DAYS[0]: {1: forecast(3.0)}})
    ten = NINE_PM + timedelta(hours=1, minutes=7)
    alone = day_of(file_at(model, ten, snap), 1)
    assert 0.01 < alone.p_no_school != raised.p_no_school
    worked = file_at(model, ten, snap, last=second)
    read = day_of(worked, 1)
    assert (read.p_no_school, read.why.reasons) == (alone.p_no_school, alone.why.reasons)
    held = day_of(file_at(model, ten + timedelta(minutes=30), Forecasts({}), last=worked), 1)
    assert (held.p_no_school, held.why.reasons) == (alone.p_no_school, alone.why.reasons)
    # A 9 PM read that gives no raise holds too: a failed read after it keeps no earlier raise.
    quiet = file_at(
        model, NINE_PM + timedelta(minutes=7), Forecasts({DAYS[0]: {1: QUIET}}), last=evening
    )
    assert (day_of(quiet, 1).p_no_school, day_of(quiet, 1).why.reasons) == (0.01, ())
    after = day_of(file_at(model, NINE_PM + timedelta(minutes=37), Forecasts({}), last=quiet), 1)
    assert (after.p_no_school, after.why.reasons) == (0.01, ())


def test_the_raise_arriving_at_4_pm_is_not_said_as_up_from() -> None:
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {1: HEAVY}})
    early = file_at(model, FOUR_PM - timedelta(minutes=13), found)
    later = file_at(model, FOUR_PM + timedelta(minutes=7), found, last=early)
    assert day_of(later, 1).p_no_school > day_of(early, 1).p_no_school
    assert day_of(later, 1).previous is None


def test_a_record_s_start_holds_and_the_read_only_raises_from_it() -> None:
    """The day after a winter closing starts at its record (own or borrowed, 32% here): before
    4 PM, and from 4 PM with a quiet read or none, exactly that; a snowy read never takes it
    under it, nor over the district's advisory day after a closing where that is higher."""
    model = model_with(ON)
    record = model.after_record[1]
    level = round(float(model.p[1, SITUATION_POSITION["advisory_after"]]), 2)
    quiet, heavy = Forecasts({DAYS[0]: {1: QUIET}}), Forecasts({DAYS[0]: {1: HEAVY}})
    for at in (TEN_AM, FOUR_PM - timedelta(minutes=1), FOUR_PM, NINE_PM - timedelta(minutes=1)):
        for found in (Forecasts({}), quiet, heavy):
            day = day_of(file_at(model, at, found, closed=frozenset({1})), 1)
            assert isinstance(day.why.base, StateRecordBase)
            if found is heavy and at >= FOUR_PM:
                assert record.p <= day.p_no_school <= max(record.p, level)
            else:
                assert (day.p_no_school, day.why.reasons) == (record.p, ())


@pytest.mark.parametrize("snow", [0.0, 0.6, 2.5, 5.0, 8.0, 15.0, 60.0])
def test_a_no_alert_read_never_takes_a_district_under_what_it_shows_with_none(snow: float) -> None:
    """At every pass from 4 PM to 10 PM, with any snow, each district's day shows no less than
    with no read at all, and before its 9 PM its no-alert day no more than its advisory level."""
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {i: forecast(snow) for i in range(len(world.DISTRICTS))}})
    at = FOUR_PM
    while at < NINE_PM + timedelta(hours=1):
        made, bare = file_at(model, at, found), file_at(model, at, Forecasts({}))
        for i in range(len(world.DISTRICTS)):
            assert day_of(made, i).p_no_school >= day_of(bare, i).p_no_school or i == 0
            if i != 0 and at < fa.snapshot(DAYS[0], model.time_zone[i]):
                assert day_of(made, i).p_no_school <= round(float(model.p[i, ADVISORY_K]), 2)
        at += timedelta(minutes=20)


def test_an_earlier_read_passes_no_bound_the_9_pm_read_must_pass() -> None:
    """Every check on the forecast's terms holds the 4 PM no-alert read as it holds the 9 PM one:
    the national check, the advisory cap (before 9 PM the advisory class level, never over the
    9 PM cap) and a district held at its class level for its days a winter (district_max)."""
    good = model_with(ON)
    huge = forecast(60.0)
    found = Forecasts({DAYS[0]: {0: huge, 1: huge}})
    early = day_of(file_at(good, FOUR_PM, found), 1)
    late = day_of(file_at(good, NINE_PM, found), 1)
    assert early.why.reasons
    assert early.p_no_school <= late.p_no_school
    assert early.p_no_school <= round(float(good.p[1, ADVISORY_K]), 2)
    # A failing national check: neither read moves any day.
    failed = copy.copy(good)
    failed.adjust_check = AdjustCheck({}, ("advisory_mean",), 0)
    failed.usual_snow = np.full_like(good.usual_snow, np.nan)
    for at in (FOUR_PM, NINE_PM):
        made = file_at(failed, at, found)
        assert day_of(made, 1).why.reasons == ()
        assert day_of(made, 1).p_no_school == float(good.p[1, NONE_K])
        assert day_of(made, 0).why.reasons == ()
        assert day_of(made, 0).p_no_school == round(float(good.p[0, ADVISORY_K]), 2)
    # A district held at its class level (district_max): its alert day is not moved by either.
    held = copy.copy(good)
    held.usual_snow = good.usual_snow.copy()
    held.usual_snow[0, :] = np.nan
    advisories = np.full((len(world.DISTRICTS), 2), int(WeatherClass.ADVISORY), dtype=np.int64)
    for at in (FOUR_PM, NINE_PM):
        made = file_at(held, at, found, advisories)
        assert day_of(made, 0).why.reasons == ()
        assert day_of(made, 0).p_no_school == round(float(good.p[0, ADVISORY_K]), 2)
    assert day_of(file_at(held, NINE_PM, found, advisories), 1).why.reasons  # its neighbour


def test_before_4_pm_no_read_moves_any_day_and_the_file_is_as_with_no_read() -> None:
    model = model_with(ON)
    found = Forecasts({DAYS[0]: dict.fromkeys(range(len(world.DISTRICTS)), HEAVY)})
    for at in (TEN_AM, FOUR_PM - timedelta(minutes=1)):
        made = file_at(model, at, found)
        assert made == file_at(model, at, Forecasts({}))
        assert all(
            isinstance(d, Forecast) and d.why.reasons == () for e in made.districts for d in e.days
        )
        assert day_of(made, 0).why.fc == 0

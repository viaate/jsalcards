"""Every school day follows the forecast from the first pass whose file holds it (docs/predict.md,
"The forecast from the day's first pass"; the lead's ruling of Dec 21, 2026): midnight Los Angeles
time at the start of the day before, on every clock, with an alert or without one, and no other
hour starts it. Every pass's newest read moves the day, a no-alert day never over the same
district's advisory day with the same read and never under what it shows with no read (the floor,
or a record's start such as the day after a winter closing); each read counts its snow and ice from
the 9 PM snapshot, so only another run moves a day; from the snapshot on, the snapshot's read holds,
as before; and a pass whose read fails keeps the last file's lines."""

import copy
from collections.abc import Callable, Collection
from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from predict import world
from predict.test_forecast_adjust import forecast
from predict.test_snow_follow import DAYS, ON, classes_of, model_with
from snowlight.predict import calendar, forecast_live, ndfd, outlook_live, serve
from snowlight.predict import forecast_adjust as fa
from snowlight.predict import forecast_history as history
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import SITUATION_POSITION, AdjustCheck, ServeModel, forecast_file
from snowlight.predict.situations import SITUATIONS, WeatherClass
from snowlight.schemas.predictions import (
    ClassBase,
    Forecast,
    PredictionsFile,
    SnowTotalReason,
    StateRecordBase,
)

CONFIG = PredictConfig.load()
PACIFIC = ZoneInfo("America/Los_Angeles")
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
FIRST_PASS = world.utc("2026-01-13T08:00:00")  # midnight in Los Angeles, 2 AM CST: DAYS[0] joins
TEN_AM = world.utc("2026-01-13T16:00:00")  # 10 AM CST the day before DAYS[0]
FOUR_PM = world.utc("2026-01-13T22:00:00")  # 4 PM CST the evening before DAYS[0]
NINE_PM = world.utc("2026-01-14T03:00:00")  # 9 PM CST: the class snapshot
ALL_DAY = (
    FIRST_PASS,
    FIRST_PASS + timedelta(minutes=7),
    TEN_AM,
    FOUR_PM - timedelta(minutes=1),
    FOUR_PM,
    NINE_PM - timedelta(minutes=1),
)
"""Passes from the day's first to the last before its snapshot, by the hours that once started
the forecast."""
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


def joins(day: date) -> datetime:
    """When ``day`` joins the predictions file: midnight Los Angeles time the day before."""
    return datetime.combine(day - timedelta(days=1), time(0), tzinfo=PACIFIC).astimezone(UTC)


def test_no_hour_of_the_clock_starts_the_forecast() -> None:
    """The rule has no start hour to move: the day being in the pass's file is all of it."""
    assert not hasattr(fa, "FIRST_READ")
    assert not hasattr(fa, "first_read")


@pytest.mark.parametrize(
    ("zone", "local"),
    list(zip(US_ZONES, (3, 2, 1, 1, 0, 23, 22), strict=True)),
)
def test_a_day_joins_the_file_at_midnight_in_los_angeles_and_can_be_read_then_on_every_clock(
    zone: str, local: int
) -> None:
    for day in DAYS:
        first = joins(day)
        assert day in serve.pass_days(first, CONFIG)
        assert day not in serve.pass_days(first - timedelta(minutes=1), CONFIG)
        assert calendar.forecast_days(first, CONFIG.serve.forecast_zone)[1] == day
        assert first.astimezone(ZoneInfo(zone)).hour == local  # 3 AM Eastern, 2 AM Central
        # A run can count for it then, read at the pass itself: its 9 PM snapshot is hours away.
        assert forecast_live.snapshot_at(day, zone, first) == first
        assert forecast_live.readable(day, first)
        assert fa.snapshot(day, zone) - first >= timedelta(hours=18)


@pytest.mark.parametrize(
    ("monday", "utc"),
    [
        # Spring forward on Sunday Mar 8, 2026 (at 2 AM there, after the day joined): still 08:00
        # UTC, as a week before; a week later midnight is daylight time, an hour sooner in UTC.
        (date(2026, 3, 9), "2026-03-08T08:00:00"),
        (date(2026, 3, 2), "2026-03-01T08:00:00"),
        (date(2026, 3, 16), "2026-03-15T07:00:00"),
        # Fall back on Sunday Nov 1, 2026: midnight there is still daylight time.
        (date(2026, 11, 2), "2026-11-01T07:00:00"),
        (date(2026, 11, 9), "2026-11-08T08:00:00"),
    ],
)
def test_on_the_sundays_the_clocks_change_monday_joins_at_midnight_there_and_is_read(
    monday: date, utc: str
) -> None:
    first = world.utc(utc)
    assert joins(monday) == first
    assert serve.pass_days(first, CONFIG) == (monday - timedelta(days=1), monday)
    assert monday not in serve.pass_days(first - timedelta(minutes=1), CONFIG)
    for zone in US_ZONES:
        assert forecast_live.readable(monday, forecast_live.snapshot_at(monday, zone, first))
        assert first < fa.snapshot(monday, zone)


@pytest.mark.parametrize("district", [1, 4])  # Central time and Mountain time
def test_the_day_s_first_file_takes_its_read_and_no_later_hour_changes_that(district: int) -> None:
    model = model_with(ON)
    assert model.time_zone[district] == (CHICAGO if district == 1 else DENVER)
    found = Forecasts({DAYS[0]: {district: HEAVY}})
    unread = day_of(file_at(model, FIRST_PASS, Forecasts({})), district)
    assert (unread.p_no_school, unread.why.reasons) == (0.01, ())
    first = day_of(file_at(model, FIRST_PASS, found), district)
    assert first.p_no_school > 0.01
    (line,) = first.why.reasons
    assert isinstance(line, SnowTotalReason)
    assert line.at == HEAVY.run_time
    assert first.why.total() == round(first.p_no_school * 100)
    # A day's first file has no last chance to have moved from.
    assert first.previous is None
    # Never over the district's advisory day with the same read, which may be over its level.
    advisories = np.full((len(world.DISTRICTS), 2), int(WeatherClass.ADVISORY), dtype=np.int64)
    advisory = day_of(file_at(model, FIRST_PASS, found, advisories), district)
    assert first.p_no_school <= advisory.p_no_school
    # The same read gives the same day at every pass, the hours that once started it included.
    for at in (*ALL_DAY, NINE_PM, NINE_PM + timedelta(hours=8)):
        assert day_of(file_at(model, at, found), district) == first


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
            for zone in DEPLOYED_ZONES
        ),
    ],
)
def test_on_each_deployed_clock_the_day_s_first_pass_takes_the_read(
    zone: str, monday: date | None
) -> None:
    """The serve-level start on each deployed zone's clock (districts 0, an advisory day, and 1,
    which has no alert, put on ``zone``), on a Wednesday and on the Mondays after the clocks
    change: the first pass's file, on the pass's own days, takes the read on both, and so does
    every later one the same way; the pass a minute before holds no such day."""
    model = copy.copy(model_with(ON))
    model.time_zone = tuple(zone if i in {0, 1} else z for i, z in enumerate(model.time_zone))
    day = DAYS[0] if monday is None else monday
    first = joins(day)
    classes = np.full((len(world.DISTRICTS), 2), int(WeatherClass.NONE), dtype=np.int64)
    classes[0, :] = int(WeatherClass.ADVISORY)
    found = Forecasts({day: {0: HEAVY, 1: HEAVY}})

    def made(at: datetime, forecasts: Forecasts) -> PredictionsFile:
        return forecast_file(
            model, classes, serve.pass_days(at, CONFIG), at, closed_on=lambda _d: None,
            last=None, forecasts=forecasts, adjust=True,
        )  # fmt: skip

    assert day not in made(first - timedelta(minutes=1), found).days
    opening, bare = made(first, found), made(first, Forecasts({}))
    assert opening.days == (day - timedelta(days=1), day)
    level = round(float(model.p[0, ADVISORY_K]), 2)
    assert day_of(bare, 0, 1).p_no_school == level
    assert day_of(opening, 0, 1).p_no_school > level
    assert day_of(bare, 1, 1).p_no_school == 0.01
    assert 0.01 < day_of(opening, 1, 1).p_no_school <= day_of(opening, 0, 1).p_no_school
    for i in (0, 1):
        shown = day_of(opening, i, 1)
        assert shown.why.reasons
        # Read, never left out: 6 says the hours counted too (the fixture's are a January day's,
        # not a Monday's in March or November).
        assert shown.why.fc == (6 if monday is not None and i == 0 else None)
        assert shown.why.total() == round(shown.p_no_school * 100)
        # The last pass before the snapshot, and the pass at it, show the same read's chance.
        nine = fa.snapshot(day, zone)
        for at in (nine - timedelta(minutes=1), nine):
            file = made(at, found)
            assert day_of(file, i, file.days.index(day)) == shown


Storm = tuple[float, float, float]
"""Inches in the window's periods ending 06, 12 and 18 UTC."""
EVENING_STORM: Storm = (6.0, 2.4, 0.6)  # heaviest from midnight UTC on: the evening before


class Issued:
    """The pass's own reader (:func:`outlook_live.settled_reader` over the live path) with SYNTHETIC
    runs, one at :46 of every hour: each holds ``storm_at(its time)`` at every school of districts 0
    and 1, both in ``zone``, the lighter schools with half of it."""

    def __init__(self, zone: str, storm_at: Callable[[datetime], Storm]) -> None:
        self.schools = history.Schools(
            lat=np.array([40.0, 40.1, 40.2, 40.3]),
            lon=np.full(4, -90.0),
            district=np.array([0, 0, 1, 1], dtype=np.int64),
            districts=("d0", "d1"),
            zone_of_district=(zone, zone),
        )
        self.storm_at = storm_at
        self.budget = outlook_live.Budget()
        self.settled = outlook_live.settled_reader(self.read, self.budget)

    def values(self, run: ndfd.Run, day: date) -> history.RunValues:
        found = history.RunValues(run)
        share = np.array([0.5, 1.0, 0.5, 1.0])
        ends = ndfd.window_ends(day)
        storm = self.storm_at(run.time)
        found.snow = {end: inches * share for end, inches in zip(ends, storm, strict=True)}
        found.ice = {end: inches / 500 * share for end, inches in zip(ends, storm, strict=True)}
        found.feels = {ndfd.bus_time(day, self.schools.zone_of_district[0]): np.full(4, 25.0)}
        return found

    def read(
        self,
        _model: ServeModel,
        days: tuple[date, ...],
        now: datetime,
        moment: Callable[[date, str], datetime] | None,
        since: Callable[[date, str], datetime] | None,
        zones: Collection[str] | None,
    ) -> Forecasts:
        first = datetime.combine(days[0] - timedelta(days=2), time(0, 46), tzinfo=UTC)
        times = [first + timedelta(hours=h) for h in range(72)]
        runs = [ndfd.Run(at, {}, at + timedelta(minutes=10)) for at in times]
        return forecast_live.forecasts(
            self.schools, {"d0": 0, "d1": 1}, days, now, lambda _day: runs, self.values, 0.5,
            moment=moment, since=since, zones=zones,
        )  # fmt: skip


@pytest.mark.parametrize("day", [DAYS[0], SPRING_MONDAY, FALL_MONDAY])
@pytest.mark.parametrize("zone", DEPLOYED_ZONES)
def test_one_unchanged_forecast_is_one_chance_from_the_first_file_to_the_morning(
    zone: str, day: date
) -> None:
    """The clock alone never moves a day: hourly runs that all hold the same forecast give the same
    read, the same chance and no "Up from" or "Down from" at every pass, from the day's first file
    through the evening (when the window is under way: from 4 PM in the Pacific zone and 7 PM in the
    Eastern) and past 9 PM to the morning, on an alert day and on a day with no alert. Each read
    counts the snow and ice from the 9 PM snapshot, as the usual snow it is held against does."""
    model = copy.copy(model_with(ON))
    model.time_zone = tuple(zone for _ in model.time_zone)
    classes = np.full((len(world.DISTRICTS), 2), int(WeatherClass.NONE), dtype=np.int64)
    classes[0, :] = int(WeatherClass.ADVISORY)
    feed = Issued(zone, lambda _at: EVENING_STORM)
    tz = ZoneInfo(zone)
    nine = fa.snapshot(day, zone)
    the_day_before = day - timedelta(days=1)
    passes = [joins(day), joins(day) + timedelta(minutes=37)]
    passes += [
        datetime.combine(the_day_before, at, tzinfo=tz).astimezone(UTC)
        for at in (time(10), time(15, 37), time(16, 7), time(17, 37), time(18), time(19, 7))
    ]
    passes += [nine - timedelta(minutes=23), nine, nine + timedelta(minutes=37)]
    passes += [datetime.combine(day, time(6, 7), tzinfo=tz).astimezone(UTC)]
    # What the 9 PM read counts: the first period's part after 9 PM and the other two whole.
    share = ndfd.still_to_come(ndfd.window_ends(day)[0], nine)
    assert 0 < share < 1
    inches = EVENING_STORM[0] * share + EVENING_STORM[1] + EVENING_STORM[2]
    last: PredictionsFile | None = None
    seen = []
    for at in passes:
        days = serve.pass_days(at, CONFIG)
        found = feed.settled(model, days, at)
        assert found.problems == ()
        reads = [found.get(day, i) for i in (0, 1)]
        made = forecast_file(
            model, classes, days, at, closed_on=lambda _d: None, last=last, forecasts=found,
            adjust=True, read_last=frozenset((i, day) for i in (0, 1)) if last else None,
        )  # fmt: skip
        shown = [day_of(made, i, days.index(day)) for i in (0, 1)]
        for read, item in zip(reads, shown, strict=True):
            assert read is not None
            assert read.run_time is not None
            assert at - timedelta(hours=1, minutes=10) <= read.run_time <= at or at > nine
            assert read.snow == pytest.approx(inches)
            assert read.ice == pytest.approx(inches / 500, abs=0.005)
            assert item.previous is None
            assert item.why.reasons
        seen.append(
            [replace(read, run_time=None) for read in reads if read is not None]
            + [(item.p_no_school, item.p_delay) for item in shown]
        )
        last = made
    assert all(row == seen[0] for row in seen)
    # Not so for a read counted from its own pass: the first file's holds the whole evening's snow.
    whole = feed.read(model, (day,), passes[0], lambda _d, _z: passes[0], None, [zone]).get(day, 0)
    assert whole is not None
    assert whole.snow == pytest.approx(sum(EVENING_STORM))


@pytest.mark.parametrize("zone", DEPLOYED_ZONES)
def test_a_new_run_moves_the_day_and_says_so_until_9_pm(zone: str) -> None:
    """What moves a day before 9 PM is a run that holds another forecast, and that is said."""
    day = DAYS[0]
    model = copy.copy(model_with(ON))
    model.time_zone = tuple(zone for _ in model.time_zone)
    classes = np.full((len(world.DISTRICTS), 2), int(WeatherClass.NONE), dtype=np.int64)
    classes[0, :] = int(WeatherClass.ADVISORY)
    nine = fa.snapshot(day, zone)
    changes = nine - timedelta(hours=2)
    feed = Issued(zone, lambda at: (6.0, 1.0, 0.2) if at < changes else (6.0, 3.0, 0.5))
    last: PredictionsFile | None = None
    chances = []
    for at in (changes - timedelta(hours=1), changes + timedelta(hours=1, minutes=37)):
        days = serve.pass_days(at, CONFIG)
        last = forecast_file(
            model, classes, days, at, closed_on=lambda _d: None, last=last, adjust=True,
            forecasts=feed.settled(model, days, at),
            read_last=frozenset((i, day) for i in (0, 1)) if last else None,
        )  # fmt: skip
        chances.append([day_of(last, i, days.index(day)) for i in (0, 1)])
    for before, now in zip(*chances, strict=True):
        assert now.p_no_school > before.p_no_school
        assert now.previous is not None
        assert now.previous.p_no_school == before.p_no_school


def test_a_day_with_no_forecast_snow_stays_at_the_floor_all_day() -> None:
    model = model_with(ON)
    for found in (Forecasts({DAYS[0]: {1: QUIET}}), Forecasts({})):
        for at in (*ALL_DAY, NINE_PM):
            quiet = day_of(file_at(model, at, found), 1)
            assert (quiet.p_no_school, quiet.why.reasons) == (0.01, ())


def test_an_alert_day_follows_each_read_from_its_first_pass() -> None:
    """The lead's ruling of Dec 21, 2026, in place of A1's gates for the start: an alert day takes
    each pass's read from its first file on, more snow than usual raising it and less lowering
    it, exactly as the 9 PM read does. With no read it is its class level, and says so."""
    model = model_with(ON)
    level = round(float(model.p[0, ADVISORY_K]), 2)
    usual = float(model.usual_snow[0, ADVISORY_K])
    assert usual > 0
    for item, side in ((HEAVY, 1), (forecast(usual), 0), (QUIET, -1)):
        found = Forecasts({DAYS[0]: {0: item, 1: item}})
        nine = day_of(file_at(model, NINE_PM, found), 0)
        assert isinstance(nine.why.base, ClassBase)
        assert np.sign(round((nine.p_no_school - level) * 100)) == side
        assert bool(nine.why.reasons) == (side != 0)
        assert (nine.why.fc, nine.why.snow is not None) == (None, True)
        for at in ALL_DAY:
            assert day_of(file_at(model, at, found), 0) == nine
    for at in (*ALL_DAY, NINE_PM):
        bare = day_of(file_at(model, at, Forecasts({})), 0)
        assert (bare.p_no_school, bare.why.reasons, bare.why.fc) == (level, (), 2)


def test_from_the_9_pm_snapshot_the_snapshot_s_read_holds_as_before() -> None:
    """From 9 PM each day's chance is the 9 PM read's, a no-alert day's capped at the advisory
    chance with the same read, at every later pass; a pass whose read fails keeps the last file's
    lines, on an alert day and a no-alert day, before 9 PM and after. (A failed read at 9 PM with
    no file since 9 PM that read the day: the next test.)"""
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {0: HEAVY, 1: HEAVY}})
    nine = file_at(model, NINE_PM, found)
    assert 0.01 < day_of(nine, 1).p_no_school <= day_of(nine, 0).p_no_school
    for later in (NINE_PM + timedelta(minutes=20), NINE_PM + timedelta(hours=8)):
        for i in (0, 1):
            assert day_of(file_at(model, later, found), i) == day_of(nine, i)

    def same(kept: PredictionsFile, file: PredictionsFile) -> None:
        for i in (0, 1):
            mine, theirs = day_of(kept, i), day_of(file, i)
            assert theirs.why.reasons
            assert (mine.p_no_school, mine.p_delay, mine.why) == (
                theirs.p_no_school,
                theirs.p_delay,
                theirs.why,
            )
            assert mine.previous == theirs.previous

    # A failed read: the 9:07 PM lines are kept at 9:27 PM, the 4:47 PM ones at 5:07 PM, and the
    # first pass's (2:07 AM) at the next.
    evening = file_at(model, NINE_PM - timedelta(minutes=13), found)
    snapped = file_at(model, NINE_PM + timedelta(minutes=7), found, last=evening)
    same(file_at(model, NINE_PM + timedelta(minutes=27), Forecasts({}), last=snapped), snapped)
    afternoon = file_at(model, FOUR_PM + timedelta(minutes=47), found)
    same(file_at(model, FOUR_PM + timedelta(minutes=67), Forecasts({}), last=afternoon), afternoon)
    dawn = file_at(model, FIRST_PASS + timedelta(minutes=7), found)
    same(file_at(model, FIRST_PASS + timedelta(minutes=37), Forecasts({}), last=dawn), dawn)
    # A file none of whose reads worked holds no lines to keep.
    noon = file_at(model, FOUR_PM - timedelta(hours=4), Forecasts({}))
    assert serve._kept(noon, model) == {}


@pytest.mark.parametrize("district", [0, 1])  # an advisory day and a day with no alert
def test_a_failed_read_from_9_pm_keeps_the_last_lines_until_a_9_pm_read_works(
    district: int,
) -> None:
    """The lead's rulings of Dec 20 and 21, 2026: a pass at or after the 9 PM snapshot whose read
    fails, where no file since the snapshot has read the day, keeps the last read's lines, as a
    failed read before 9 PM does, and not the start: never a swing to the start and back
    (PHYS-S7). The next pass whose read works shows the 9 PM read, which then holds, moved or
    not."""
    model = model_with(ON)
    start = 0.01 if district else round(float(model.p[0, ADVISORY_K]), 2)
    evening = file_at(
        model, NINE_PM - timedelta(minutes=13), Forecasts({DAYS[0]: {district: HEAVY}})
    )
    raised = day_of(evening, district)
    assert raised.p_no_school > start
    assert raised.why.reasons
    # The 9:07 PM and 9:37 PM reads fail: the 8:47 PM chance shows at both, with no move said.
    first = file_at(model, NINE_PM + timedelta(minutes=7), Forecasts({}), last=evening)
    second = file_at(model, NINE_PM + timedelta(minutes=37), Forecasts({}), last=first)
    for failed in (first, second):
        kept = day_of(failed, district)
        assert (kept.p_no_school, kept.why) == (raised.p_no_school, raised.why)
        assert kept.previous is None
    # The 10:07 PM read works: the 9 PM run's read (3 inches) shows as a pass with no last file
    # shows it, the change from the kept chance is said, and a failed read after it keeps it.
    snap = Forecasts({DAYS[0]: {district: forecast(3.0)}})
    ten = NINE_PM + timedelta(hours=1, minutes=7)
    alone = day_of(file_at(model, ten, snap), district)
    assert start != alone.p_no_school < raised.p_no_school
    worked = file_at(model, ten, snap, last=second)
    read = day_of(worked, district)
    assert (read.p_no_school, read.why) == (alone.p_no_school, alone.why)
    assert read.previous is not None
    assert read.previous.p_no_school == raised.p_no_school
    held = day_of(file_at(model, ten + timedelta(minutes=30), Forecasts({}), last=worked), district)
    assert (held.p_no_school, held.why) == (alone.p_no_school, alone.why)
    # A 9 PM read that does not move the day holds too: a failed read after it keeps no earlier
    # lines.
    calm = QUIET if district else forecast(float(model.usual_snow[0, ADVISORY_K]))
    quiet = file_at(
        model, NINE_PM + timedelta(minutes=7), Forecasts({DAYS[0]: {district: calm}}), last=evening
    )
    assert (day_of(quiet, district).p_no_school, day_of(quiet, district).why.reasons) == (start, ())
    after = file_at(model, NINE_PM + timedelta(minutes=37), Forecasts({}), last=quiet)
    assert (day_of(after, district).p_no_school, day_of(after, district).why.reasons) == (start, ())


def test_a_failed_read_keeps_a_no_alert_raise_only_from_the_same_start() -> None:
    """The last file's raise is kept where the day still starts where that file started it. Where
    the start moved since (the day after a closing starts at its record, 32% here, and any other at
    the floor), a kept raise would be another day's: this pass shows the new start."""
    model = model_with(ON, world.day_after_high(world.CONFIG, "mo", "ky"))
    record = model.after_record[1].p
    snowy, none = Forecasts({DAYS[0]: {1: forecast(15.0)}}), Forecasts({})
    after, plain = frozenset({1}), frozenset[int]()
    later = TEN_AM + timedelta(minutes=30)
    for was, now, start in ((after, plain, 0.01), (plain, after, record)):
        last = file_at(model, TEN_AM, snowy, closed=was)
        raised = day_of(last, 1)
        assert raised.why.reasons
        same = day_of(file_at(model, later, none, last=last, closed=was), 1)
        assert (same.p_no_school, same.why) == (raised.p_no_school, raised.why)
        moved = day_of(file_at(model, later, none, last=last, closed=now), 1)
        assert (moved.p_no_school, moved.why.reasons) == (start, ())


def test_the_forecast_arriving_is_not_said_as_up_from_and_each_later_change_is() -> None:
    """A day's first file says no move. Where the first pass's read failed, the next pass's
    raise is the forecast arriving, not the weather changing. From a pass that read it on, a
    raise that moves is said from the last chance."""
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {0: HEAVY, 1: HEAVY}})
    opening = file_at(model, FIRST_PASS + timedelta(minutes=7), Forecasts({}))
    later = file_at(model, FIRST_PASS + timedelta(minutes=37), found, last=opening)
    for i in (0, 1):
        assert day_of(file_at(model, FIRST_PASS, found), i).previous is None
        assert day_of(later, i).p_no_school > day_of(opening, i).p_no_school
        assert day_of(later, i).previous is None
    less = file_at(model, TEN_AM, Forecasts({DAYS[0]: {0: QUIET, 1: QUIET}}), last=later)
    for i in (0, 1):
        previous = day_of(less, i).previous
        assert previous is not None
        assert (previous.p_no_school, previous.at) == (
            day_of(later, i).p_no_school,
            later.generated_at,
        )


def test_a_record_s_start_holds_and_the_read_only_raises_from_it() -> None:
    """The day after a winter closing starts at its record (own or borrowed, 32% here): with a
    quiet read or none, exactly that, at every pass; a snowy read never takes it under it, nor
    over the district's advisory day after a closing with the same read where that is higher. (A
    start by the day's forecast high: test_after_high.py.)"""
    model = model_with(ON, world.day_after_lent(world.CONFIG, "on"))
    record = model.after_record[1]
    quiet, heavy = Forecasts({DAYS[0]: {1: QUIET}}), Forecasts({DAYS[0]: {1: HEAVY}})
    after = SITUATION_POSITION["advisory_after"]
    advisory, _, _ = serve._adjusted(model, 1, after, DAYS[0], heavy, SITUATIONS[after], {}, None)
    assert advisory is not None
    for at in ALL_DAY:
        for found in (Forecasts({}), quiet, heavy):
            day = day_of(file_at(model, at, found, closed=frozenset({1})), 1)
            assert isinstance(day.why.base, StateRecordBase)
            if found is heavy:
                assert record.p <= day.p_no_school <= max(record.p, advisory.p_no_school)
            else:
                assert (day.p_no_school, day.why.reasons) == (record.p, ())


@pytest.mark.parametrize("snow", [0.0, 0.6, 2.5, 5.0, 8.0, 15.0, 60.0])
def test_a_no_alert_read_never_takes_a_district_under_what_it_shows_with_none(snow: float) -> None:
    """At passes all day from the first to 10 PM, with any snow, each no-alert day shows no less
    than with no read at all, and no more than the same district's advisory day with the same
    read; and an advisory day no more than its snow warning day (the class order)."""
    model = model_with(ON)
    found = Forecasts({DAYS[0]: {i: forecast(snow) for i in range(len(world.DISTRICTS))}})
    shape = (len(world.DISTRICTS), 2)
    advisories = np.full(shape, int(WeatherClass.ADVISORY), dtype=np.int64)
    warnings = np.full(shape, int(WeatherClass.SNOW_WARNING), dtype=np.int64)
    at = FIRST_PASS
    while at < NINE_PM + timedelta(hours=1):
        made, bare = file_at(model, at, found), file_at(model, at, Forecasts({}))
        ordered = file_at(model, at, found, advisories), file_at(model, at, found, warnings)
        for i in range(len(world.DISTRICTS)):
            assert day_of(made, i).p_no_school >= day_of(bare, i).p_no_school or i == 0
            advisory, warning = (day_of(file, i).p_no_school for file in ordered)
            assert day_of(made, i).p_no_school <= advisory <= warning
        at += timedelta(hours=1)


def test_an_earlier_read_passes_no_bound_the_9_pm_read_must_pass() -> None:
    """Every check on the forecast's terms holds an earlier read as it holds the 9 PM one: the
    national check, the advisory cap (the advisory chance with the same read) and a district held
    at its class level for its days a winter (district_max)."""
    good = model_with(ON)
    huge = forecast(60.0)
    found = Forecasts({DAYS[0]: {0: huge, 1: huge}})
    late = file_at(good, NINE_PM, found)
    for at in ALL_DAY:
        early = file_at(good, at, found)
        assert day_of(early, 1).why.reasons
        assert early.districts == late.districts
        assert day_of(early, 1).p_no_school <= day_of(early, 0).p_no_school
    # A failing national check: no read moves any day, at any pass.
    failed = copy.copy(good)
    failed.adjust_check = AdjustCheck({}, ("advisory_mean",), 0)
    failed.usual_snow = np.full_like(good.usual_snow, np.nan)
    for at in (*ALL_DAY, NINE_PM):
        made = file_at(failed, at, found)
        assert day_of(made, 1).why.reasons == ()
        assert day_of(made, 1).p_no_school == float(good.p[1, NONE_K])
        assert day_of(made, 0).why.reasons == ()
        assert day_of(made, 0).p_no_school == round(float(good.p[0, ADVISORY_K]), 2)
    # A district held at its class level (district_max): its alert day is not moved by any.
    held = copy.copy(good)
    held.usual_snow = good.usual_snow.copy()
    held.usual_snow[0, :] = np.nan
    advisories = np.full((len(world.DISTRICTS), 2), int(WeatherClass.ADVISORY), dtype=np.int64)
    for at in (*ALL_DAY, NINE_PM):
        made = file_at(held, at, found, advisories)
        assert day_of(made, 0).why.reasons == ()
        assert day_of(made, 0).p_no_school == round(float(good.p[0, ADVISORY_K]), 2)
        assert day_of(made, 1).why.reasons  # its neighbour


def test_with_no_read_every_day_starts_where_it_did_and_says_the_forecast_did_not_come() -> None:
    model = model_with(ON)
    for at in ALL_DAY:
        made = file_at(model, at, Forecasts({}))
        assert all(
            isinstance(d, Forecast) and d.why.reasons == () for e in made.districts for d in e.days
        )
        assert day_of(made, 0).why.fc == 2
        assert day_of(made, 1).p_no_school == 0.01


def test_a_read_moves_its_own_day_alone() -> None:
    """Today and tomorrow are both in the file: each takes its own read, never the other's."""
    model = model_with(ON)
    both = Forecasts({DAYS[0]: {0: HEAVY, 1: HEAVY}, DAYS[1]: {0: QUIET, 1: forecast(3.0)}})
    at = world.utc("2026-01-14T15:00:00")  # 9 AM CST on DAYS[0]: past its snapshot, not DAYS[1]'s
    made = file_at(model, at, both)
    first = file_at(model, at, Forecasts({DAYS[0]: both.by_day[DAYS[0]]}))
    second = file_at(model, at, Forecasts({DAYS[1]: both.by_day[DAYS[1]]}))
    for i in (0, 1):
        assert day_of(made, i, 0) == day_of(first, i, 0)
        assert day_of(made, i, 1) == day_of(second, i, 1)
        assert day_of(made, i, 0).p_no_school > day_of(made, i, 1).p_no_school
    # A pass whose read failed for tomorrow alone keeps tomorrow's own lines, today's untouched.
    later = file_at(model, at + timedelta(minutes=30), Forecasts({DAYS[0]: both.by_day[DAYS[0]]}),
                    last=made)  # fmt: skip
    for i in (0, 1):
        for d in (0, 1):
            assert day_of(later, i, d).p_no_school == day_of(made, i, d).p_no_school
            assert day_of(later, i, d).why == day_of(made, i, d).why

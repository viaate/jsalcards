"""The why's steps on storm-class days (WHY-TRANSPARENT): the standing file and the forecast
step's fields, checked against the model that serves them. Every number a step states must be
a field, and the steps must add to the chance shown."""

import gzip
import itertools
import math
import random
import re
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, date, datetime, time
from pathlib import Path
from types import SimpleNamespace
from typing import cast
from zoneinfo import ZoneInfo

import numpy as np
import pytest

from predict import world
from predict.test_forecast_adjust import DAY, NATION, SETTINGS, forecast
from snowlight.predict import anchor as an
from snowlight.predict import cli, forecast_live, labels, serve, standing
from snowlight.predict import forecast_adjust as fa
from snowlight.predict.after_high import level
from snowlight.predict.artifact import SITUATION_KEYS
from snowlight.predict.config import PredictConfig
from snowlight.predict.exposure import CLASSES, Exposure, Tally
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import SITUATION_POSITION, ServeModel, build_model, forecast_file
from snowlight.predict.situations import Situation, WeatherClass
from snowlight.schemas.predictions import ClassBase, Forecast, PredictionsFile
from snowlight.schemas.standing import (
    FLAG_BORROWED,
    FLAG_CLAMP,
    FLAG_ONE,
    FLAG_POOL_NONE,
    FLAG_POOL_REGION,
    StandingFile,
)
from snowlight.schemas.vocab import Reason, Status

CONFIG = PredictConfig.load()
WEB = Path(__file__).resolve().parents[3] / "web" / "src"
EXPOSURE = Exposure(
    seasons=("2015-16", "2024-25"),
    districts={
        "2000004": (2.5, 0.2, 0.0),
        "2900001": (4.0, 1.6, 0.5),
        "2900002": (1.0, 0.0, 0.0),
    },
    counties={"29095": (2.5, 0.2, 0.0)},
    f_ref={"advisory": 2.0, "warning": 0.7, "cold": 0.2},
    nation={"advisory": Tally(495, 667, 200, 20), "warning": Tally(1027, 1071, 200, 20)},
    regions={"advisory": {"ohio_valley": Tally(160, 180, 60, 6)}},
)
"""Own days for three districts, a county's middle for the fourth, none for Utah's (few enough
that five districts pass the plausibility check's national means at the class levels); an
advisory region delta for Missouri's districts."""
CLIMATE = replace(NATION, districts={"2900001": {"advisory": (3, 4, 2) + (0,) * 10}}, counties={})
DAYS = (date(2026, 1, 14), date(2026, 1, 15))
AT = world.utc("2026-01-14T03:07:00")
"""After 9 PM on the evening before the first day everywhere: its forecast counts; the
second day's waits for its own snapshot."""


def _model(climate: fa.Climate = CLIMATE, settings: fa.AdjustSettings = SETTINGS) -> ServeModel:
    anchor = an.fit(an.AnchorSettings.of(CONFIG), EXPOSURE, an.NO_LABELS, {})
    anchor = replace(anchor, climate=climate, adjust=settings)
    return build_model(
        world.directory(), world.model(), world.CONFIG, lambda _x, _y: None, anchor=anchor
    )


def _file(model: ServeModel, weather: WeatherClass, forecasts: Forecasts) -> PredictionsFile:
    """Every district and every private school in ``weather`` on both days."""
    classes = np.full((len(world.DISTRICTS), 2), int(weather), dtype=np.int64)
    assert model.private is not None
    private = np.full((len(model.private), 2), int(weather), dtype=np.int64)
    built = model.steps
    assert built is not None
    return forecast_file(
        model, classes, DAYS, AT, closed_on=lambda _d: None, last=None, forecasts=forecasts,
        adjust=True, standing=built.file.stamp, private_classes=private,
    )  # fmt: skip


CLASS_OF = {
    "winter_storm_warning": "warning",
    "winter_weather_advisory": "advisory",
    "ice_storm_warning": "warning",
    "blizzard_warning": "warning",
    "extreme_cold_warning": "cold",
    "advisory": "advisory",
    "cold": "cold",
    "lake_snow": "warning",
    "tropical": "warning",
}
"""A class day's class by its base's alert or weather, as web/src/app/steps.ts reads it."""


def _class_of(base: ClassBase) -> str:
    named = base.alert if base.alert is not None else base.weather
    assert named is not None
    return CLASS_OF[str(named)]


def check_steps(  # noqa: PLR0913, PLR0917 - the two files, the regions and the solve's numbers
    made: PredictionsFile,
    found: StandingFile,
    regions: Sequence[str | None],
    private_regions: Sequence[str | None],
    beta: float,
    offset: float,
    grid: an.Grid,
) -> tuple[int, int]:
    """For every class district-day and private class school-day of ``made``, the steps the
    panel shows from ``found`` add up: the start ``v0`` at the unit's offset from the file's own
    numbers (``levels``, ``nodes``, ``ref``, ``winter``, ``region_delta``) with its holds is the
    published base, so ``now + standing + region + held`` is the base with the standing
    derived on its own (``v0 - now - region``); the base and the lines are the chance shown;
    the region and the standing are each within a point of their exact Shapley parts and
    never on the other side of them by more than half a point. The counts of each checked."""
    assert made.standing == found.stamp
    refs = {k: getattr(found.ref, k) for k in CLASSES}
    deltas = {k: {d.region: d.delta for d in getattr(found.region_delta, k)} for k in CLASSES}
    z, w = an._nodes(found.nodes)

    def level(klass: str, o: float) -> float:
        lv = getattr(found.levels, klass)
        return 100 * float(an.sigmoid(lv.alpha + o + np.sqrt(2.0) * lv.tau * z) @ w)

    def one(  # noqa: PLR0913, PLR0917 - the unit's numbers
        day: Forecast,
        klass: str,
        days: Sequence[float] | None,
        region_name: str | None,
        region: int,
        held: int,
    ) -> None:
        base = day.why.base
        assert isinstance(base, ClassBase)
        j = CLASSES.index(klass)
        now = getattr(found.levels, klass).now
        delta = deltas[klass].get(region_name or "", 0.0)
        moved = (
            0.0 if days is None else beta * -math.log((days[j] + offset) / (refs[klass] + offset))
        )
        v0 = round(100 * float(grid.round(np.array(level(klass, delta + moved) / 100))))
        standing_points = v0 - now - region
        assert now + standing_points + region + held == base.points, (klass, days, region_name)
        assert base.points + sum(r.points for r in day.why.reasons) == round(100 * day.p_no_school)
        exact_region = 0.5 * (
            (level(klass, delta) - level(klass, 0.0))
            + (level(klass, delta + moved) - level(klass, moved))
        )
        exact_standing = 0.5 * (
            (level(klass, moved) - level(klass, 0.0))
            + (level(klass, delta + moved) - level(klass, delta))
        )
        assert abs(region - exact_region) <= 1.0
        assert abs(standing_points - exact_standing) <= 1.0
        for shown, exact in ((region, exact_region), (standing_points, exact_standing)):
            assert not (exact > 0.5 and shown < 0)
            assert not (exact < -0.5 and shown > 0)

    def rows(table: object, klass: str) -> dict[int, tuple[int, ...]]:
        return {row[0]: tuple(row[1:]) for row in getattr(table, klass)}

    districts = schools = 0
    for entry in made.districts:
        i = entry.district
        for day in entry.days:
            if not (isinstance(day, Forecast) and isinstance(day.why.base, ClassBase)):
                continue
            klass = _class_of(day.why.base)
            region = rows(found.region, klass).get(i, (0, 0))[0]
            held = sum(rows(found.held, klass).get(i, (0, 0, 0, 0))[:3])
            one(day, klass, found.winter[i], regions[i], region, held)
            districts += 1
    private = found.private
    for k, school in enumerate(made.schools):
        row = private.of[k]
        days, advisory_region, _bits = private.rows[row]
        for index in school.days:
            day = made.outlooks[index]
            if not (isinstance(day, Forecast) and isinstance(day.why.base, ClassBase)):
                continue
            assert day.why.base.of == "private_schools"
            klass = _class_of(day.why.base)
            region = advisory_region if klass == "advisory" else 0
            held = sum(rows(private.held, klass).get(row, (0, 0, 0, 0))[:3])
            one(day, klass, days, private_regions[k], region, held)
            schools += 1
    return districts, schools


@pytest.fixture(scope="module")
def model() -> ServeModel:
    return _model()


def _guard(built: standing.Built) -> list[str]:
    settings = an.AnchorSettings.of(CONFIG)
    return standing.guard(
        built, settings.beta, settings.offset, an.Grid(0.01, 0.99), 4_000_000, 600_000
    )


def _class_days(made: PredictionsFile) -> list[tuple[int, int, Forecast]]:
    return [
        (entry.district, d, day)
        for entry in made.districts
        for d, day in enumerate(entry.days)
        if isinstance(day, Forecast) and isinstance(day.why.base, ClassBase)
    ]


def test_every_class_day_adds_up_from_the_file_alone(model: ServeModel) -> None:
    """For 100% of the class district-days and private class school-days (:func:`check_steps`),
    and the start at each unit's offset is the anchor's own (the file's level from the model's
    fit)."""
    built = model.steps
    assert built is not None
    assert model.anchor is not None
    assert model.private is not None
    assert _guard(built) == []
    found = built.file
    settings = an.AnchorSettings.of(CONFIG)
    heavy = Forecasts({DAYS[0]: {i: forecast(6.0) for i in range(len(world.DISTRICTS))}})
    for weather in (WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING, WeatherClass.COLD):
        made = _file(model, weather, heavy)
        assert len(_class_days(made)) == 2 * len(world.DISTRICTS)
        assert len(made.schools) == len(model.private) > 0
        counted = check_steps(
            made, found, built.regions, built.private_regions, settings.beta, settings.offset,
            an.Grid(0.01, 0.99),
        )  # fmt: skip
        assert counted == (2 * len(world.DISTRICTS), 2 * len(model.private))
        first = _class_days(made)[0][2].why.base
        assert isinstance(first, ClassBase)
        klass = _class_of(first)
        j = CLASSES.index(klass)
        level = getattr(found.levels, klass)
        fit = model.anchor.fits[klass]
        held = {row[0]: sum(row[1:4]) for row in getattr(found.held, klass)}
        for i, _d, day in _class_days(made):
            artifact = world.model().districts[world.DISTRICTS[i]]
            unit = an.Unit(world.DISTRICTS[i], artifact.county, serve._region(artifact.state))
            offset = model.anchor.offsets(unit)[0][j]
            v0 = round(100 * float(an.Grid(0.01, 0.99).round(fit.level(offset, level.alpha))))
            assert v0 + held.get(i, 0) == day.why.base.points


def test_each_winter_ref_and_record_is_the_model_s(model: ServeModel) -> None:
    """``winter`` is Exposure.of, bit 1 exactly where borrowed, ``ref`` the f_ref, the record
    the committed model's y, yd and n by class (no advisory_after), and the sums its rows'."""
    built = model.steps
    assert built is not None
    found = built.file
    artifact = world.model()
    for i, leaid in enumerate(world.DISTRICTS):
        days, borrowed = EXPOSURE.of(leaid, artifact.districts[leaid].county)
        assert found.winter[i] == (None if days is None else tuple(days))
        assert bool(found.flags[i] & FLAG_BORROWED) == (borrowed and days is not None)
    assert (found.ref.advisory, found.ref.warning, found.ref.cold) == (2.0, 0.7, 0.2)
    assert found.winters == (2015, 2024)
    assert found.climate_winters == (2018, 2025)
    assert found.record_winters == (2023, 2024)
    assert found.climate_window == "whole"
    one = artifact.districts[world.DISTRICTS[1]]
    assert one.y is not None
    assert one.yd is not None
    assert one.n is not None
    k = SITUATION_KEYS.index("snow_warning")
    assert found.record.warning[0][0] == 1
    assert found.record.warning[0][1:] == (one.y[k], one.yd[k], one.n[k])
    for klass in CLASSES:
        rows = getattr(found.record, klass)
        assert tuple(getattr(found.record_sum, klass)) == (
            sum(r[1] for r in rows),
            sum(r[2] for r in rows),
            sum(r[3] for r in rows),
        )
        assert all(r[1] + r[2] <= r[3] for r in rows)


def test_the_region_step_is_said_where_it_moves_a_point(model: ServeModel) -> None:
    """Missouri's advisory days carry the region delta; its points are the Shapley share."""
    built = model.steps
    assert built is not None
    assert model.anchor is not None
    assert model.anchor.deltas["advisory"]
    deltas = built.file.region_delta.advisory
    assert [d.region for d in deltas] == ["ohio_valley"]
    rows = {row[0] for row in built.file.region.advisory}
    assert rows <= {1, 2, 3}


def test_usual_snow_and_its_floor_show_inside_the_exact_ones(model: ServeModel) -> None:
    """Each shown u and b by the one rounding rule: where b shows, both are inside the exact
    range; else the chance at the shown u rounds to the published start. ``own`` is the
    district's own climate days and the pool bits Climate.counts' rule."""
    built = model.steps
    assert built is not None
    assert model.anchor is not None
    found = built.file
    k = SITUATION_POSITION["advisory"]
    for i in range(len(world.DISTRICTS)):
        u = float(model.usual_snow[i, k])
        shown = found.usual.advisory[i]
        if not math.isfinite(u):
            assert shown is None
            continue
        assert shown is not None
        b = found.alone.advisory[i]
        p0 = float(model.p[i, k])
        zone = model.time_zone[i]
        if b is None:
            at_u = standing._chance_at(
                p0, shown / 100, u, float(model.snow_usual[i, k]), "advisory", SETTINGS,
                DAYS[0], zone,
            )  # fmt: skip
            assert round(at_u, 2) == p0
        else:
            assert b < shown <= math.floor(u * 100 + 1e-6)
        assert found.own.advisory[i] == (9 if world.DISTRICTS[i] == "2900001" else 0)
        assert not found.flags[i] & FLAG_POOL_NONE["advisory"]
        assert found.flags[i] & FLAG_POOL_REGION["advisory"]  # no county mix: the region's
        assert not found.flags[i] & FLAG_CLAMP["advisory"]  # snow_amount is off here


def test_a_feel_just_under_the_cold_start_reads_as_its_raised_degree(model: ServeModel) -> None:
    """The cold counts on the feel rounded to whole degrees below chill_from (15 F), and the why
    raises the read to whole degrees: 14.3 F rounds to 14, so the cold counts, and reads 15,
    which the file takes (on Nov 19 a 15 here failed the file and every pass went dark)."""
    noted: dict[tuple[int, date], serve.Noted] = {}
    forecasts = Forecasts({DAYS[0]: {0: replace(forecast(6.27, feels=14), feels_read=14.3)}})
    classes = np.full((len(world.DISTRICTS), 2), int(WeatherClass.ADVISORY), dtype=np.int64)
    made = forecast_file(
        model, classes, DAYS, AT, closed_on=lambda _d: None, last=None, forecasts=forecasts,
        adjust=True, noted=noted,
    )  # fmt: skip
    read = {entry.district: entry.days[0] for entry in made.districts}[0]
    assert isinstance(read, Forecast)
    parts = noted[(0, DAYS[0])].parts
    assert parts is not None
    assert parts.raw[3] > 0
    assert read.why.feels == 15


def test_the_forecast_step_says_what_it_read(model: ServeModel) -> None:
    """Read: ``snow`` floored to tenths of the term's snow, the cold where it counts; the day
    whose snapshot has not come: ``fc`` 0; no forecast read: ``fc`` 2; an unknown code:
    ``fc`` 3; the reasons left out to fit: ``fc`` 1."""
    noted: dict[tuple[int, date], serve.Noted] = {}
    forecasts = Forecasts(
        {
            DAYS[0]: {
                0: replace(forecast(6.27, feels=-3), feels_read=-3.4),
                1: forecast(0.0),
                2: forecast(3.0, code=13),
            }
        }
    )
    classes = np.full((len(world.DISTRICTS), 2), int(WeatherClass.ADVISORY), dtype=np.int64)
    made = forecast_file(
        model, classes, DAYS, AT, closed_on=lambda _d: None, last=None, forecasts=forecasts,
        adjust=True, noted=noted,
    )  # fmt: skip
    first = {entry.district: entry.days[0] for entry in made.districts}
    second = {entry.district: entry.days[1] for entry in made.districts}
    read = first[0]
    assert isinstance(read, Forecast)
    parts = noted[(0, DAYS[0])].parts
    assert parts is not None
    assert read.why.snow == 6.2
    assert read.why.snow <= parts.snow < read.why.snow + 0.1
    assert read.why.feels == -3
    assert read.why.fc is None
    quiet = first[1]
    assert isinstance(quiet, Forecast)
    assert quiet.why.snow == 0.0
    unknown = first[2]
    assert isinstance(unknown, Forecast)
    assert unknown.why.fc == 3
    assert unknown.why.snow is None
    missing = first[3]
    assert isinstance(missing, Forecast)
    assert missing.why.fc == 2
    # A day with no read this pass says none came in (2), whatever the hour: Utah's 9 PM is an
    # hour later, and the second day's a day later. No day waits for one (0) any more.
    for day in (*second.values(), first[4]):
        assert isinstance(day, Forecast)
        assert day.why.fc == 2
    # Before its 9 PM snapshot, from the first pass whose file holds the day on, an alert day says
    # what each pass's read has, as from 9 PM (the lead's ruling of Dec 21, 2026).
    read_now = Forecasts({DAYS[0]: {i: forecast(6.27) for i in range(len(world.DISTRICTS))}})
    for when in ("2026-01-13T08:00:00", "2026-01-13T15:07:00", "2026-01-14T02:59:00"):
        early = world.utc(when)
        assert all(early < fa.snapshot(DAYS[0], zone) for zone in model.time_zone)
        days = serve.pass_days(early, CONFIG)
        assert days[1] == DAYS[0]
        following = forecast_file(
            model, classes, days, early, closed_on=lambda _d: None, last=None,
            forecasts=read_now, adjust=True,
        )  # fmt: skip
        for entry in following.districts:
            day = entry.days[1]
            assert isinstance(day, Forecast)
            assert (day.why.fc, day.why.snow) == (None, 6.2)
            assert day.why.reasons
            assert day.p_no_school > day.why.base.points / 100
    fitted = forecast_file(
        model, classes, DAYS, AT, closed_on=lambda _d: None, last=None, forecasts=forecasts,
        adjust=True, fit=serve.Fit.NO_REASONS,
    )  # fmt: skip
    for entry in fitted.districts:
        first_day, next_day = entry.days
        assert isinstance(first_day, Forecast)
        assert isinstance(next_day, Forecast)
        # Left out of every chance to fit the file (1), read or not, before 9 PM or after.
        assert (first_day.why.fc, next_day.why.fc) == (1, 1)
        assert not first_day.why.reasons
        assert not next_day.why.reasons
    off = forecast_file(
        model, classes, DAYS, AT, closed_on=lambda _d: None, last=None, forecasts=forecasts,
        adjust=False,
    )  # fmt: skip
    assert all(
        isinstance(day, Forecast) and day.why.fc == 7
        for entry in off.districts
        for day in entry.days
    )


def test_the_left_out_order_and_causes(model: ServeModel) -> None:
    """``fc`` by the order 7, 5, 4, 8, 9: each cause the usual snow's solve records."""
    k = SITUATION_POSITION["advisory"]
    situation = Situation.of(WeatherClass.ADVISORY, False)
    for cause in (4, 5, 8, 9):
        usual = model.usual_snow.copy()
        usual[0, k] = math.nan
        causes = model.usual_cause.copy()
        causes[0, k] = cause
        moved = replace(model, usual_snow=usual, usual_cause=causes)
        assert serve.left_out(moved, 0, k, situation, adjust=True) == serve.Read(fc=cause)
        # The cause comes before a read that did not come in, and before one that did.
        for forecasts in (Forecasts({}), Forecasts({DAYS[0]: {0: forecast(6.0)}})):
            found = serve._adjusted(moved, 0, k, DAYS[0], forecasts, situation, {})
            assert found == (None, None, serve.Read(fc=cause))
    assert serve.left_out(model, 0, k, situation, adjust=False) == serve.Read(fc=7)
    # Any other alert day may move, at any hour: no day waits (0) any more, and with no read it
    # says none came in (2).
    assert serve.left_out(model, 0, k, situation, adjust=True) is None
    unread = serve._adjusted(model, 0, k, DAYS[1], Forecasts({}), situation, {})
    assert unread == (None, False, serve.Read(fc=2))
    cold = Situation.of(WeatherClass.COLD, False)
    assert serve.left_out(model, 0, SITUATION_POSITION["cold"], cold, adjust=True) is None
    # No 9 PM forecasts of a class's days anywhere it looks: cause 8.
    empty = replace(NATION, regions={})
    built = _model(empty)
    assert set(built.usual_cause[:, k].tolist()) == {8}
    assert set(built.usual_cause[:, SITUATION_POSITION["cold"]].tolist()) == {-1}


def test_the_guard_refuses_a_file_whose_steps_do_not_add(model: ServeModel) -> None:
    """A wrong winter, alpha, tau, held stage or record sum is refused (no file is written,
    the latest file names no stamp, every panel keeps today's why)."""
    built = model.steps
    assert built is not None
    found = built.file
    winter = list(found.winter)
    winter[0] = (9.9, 9.9, 9.9)
    level = found.levels.advisory
    held = found.held.model_copy(update={"advisory": ((0, 1, 0, 0, 1),)})
    sums = found.record_sum.model_copy(update={"warning": (99, 0, 99)})
    for wrong in (
        found.model_copy(update={"winter": tuple(winter)}),
        found.model_copy(
            update={
                "levels": found.levels.model_copy(
                    update={"advisory": level.model_copy(update={"alpha": level.alpha + 0.5})}
                )
            }
        ),
        found.model_copy(
            update={
                "levels": found.levels.model_copy(
                    update={"advisory": level.model_copy(update={"tau": level.tau * 2})}
                )
            }
        ),
        found.model_copy(update={"held": held}),
        found.model_copy(update={"record_sum": sums}),
    ):
        assert _guard(replace(built, file=wrong)), wrong
    assert _guard(built) == []
    settings = an.AnchorSettings.of(CONFIG)
    assert standing.guard(built, settings.beta, settings.offset, an.Grid(0.01, 0.99), 10, 10)


def test_the_stamp_leaves_out_the_time_and_follows_every_number(model: ServeModel) -> None:
    built = model.steps
    assert built is not None
    found = built.file
    later = found.model_copy(update={"generated_at": datetime(2026, 2, 1, tzinfo=UTC)})
    assert standing.stamp_of(later) == found.stamp
    level = found.levels.warning
    moved = found.model_copy(
        update={
            "levels": found.levels.model_copy(
                update={"warning": level.model_copy(update={"now": level.now + 1})}
            )
        }
    )
    assert standing.stamp_of(moved) != found.stamp
    assert _model().steps is not None
    assert _model().steps.file.stamp == found.stamp  # type: ignore[union-attr]


def test_a_model_with_one_deciding_school_says_so(model: ServeModel) -> None:
    built = model.steps
    assert built is not None
    for i, schools in enumerate(model.eligible):
        assert bool(built.file.flags[i] & FLAG_ONE) == (schools.size == 1)


GROWN = math.ceil(19_139 * 1.05)
"""The deployed districts and 5% more."""


def _widest(random_digits: bool, *, held: bool) -> bytes:
    """The standing file at its widest (every column at its widest, every flag bit, every
    region, the record and private rows at their most), as random digits where asked."""
    rng = random.Random(5)  # noqa: S311 - reproducible widths, not a secret

    def tenths() -> float:
        return round(rng.uniform(100, 999.9), 1) if random_digits else 999.9

    def usual() -> int:
        return rng.randrange(1000, 3000) if random_digits else 3000

    def points() -> int:
        return -rng.randrange(10, 100) if random_digits else -100

    count = GROWN
    winter = tuple((tenths(), tenths(), tenths()) for _ in range(count))
    flags = (4095,) * count
    snow = {
        "advisory": tuple(usual() for _ in range(count)),
        "warning": tuple(usual() for _ in range(count)),
    }
    alone = {
        "advisory": tuple(u - 1 for u in snow["advisory"]),
        "warning": tuple(u - 1 for u in snow["warning"]),
    }
    own = {
        "advisory": tuple(rng.randrange(100, 999) for _ in range(count)),
        "warning": tuple(rng.randrange(100, 999) for _ in range(count)),
    }
    # A region delta enters the advisory class alone (anchor.DELTA_CLASSES).
    region = {"advisory": tuple((i, points(), 1) for i in range(count)), "warning": (), "cold": ()}
    stages = {
        k: tuple((i, points(), points(), points(), 3) for i in range(count)) if held else ()
        for k in CLASSES
    }
    rows = math.ceil(1_400 * 1.05)
    record = {
        k: tuple((i, 333, 333, 999) for i in range(0, count, max(1, count // rows)))
        for k in CLASSES
    }
    private_rows = tuple(((tenths(), tenths(), tenths()), points(), 15) for _ in range(3300))
    level = {"prior": 100, "fit": 100, "now": 100, "storms": 9999, "q": 0.99,
             "shrunk": ("advisory_mean", "advisory_p99", "advisory_warning_mean"),
             "alpha": -2.123456789012345, "tau": 1.512345678901234}  # fmt: skip
    body = {
        "schema_version": 1,
        "generated_at": "2026-11-18T20:07:00Z",
        "directory": {"generated_on": "2026-10-24", "schools": 118211, "districts": count},
        "stamp": "0" * 12,
        "ref": {"advisory": 99.9, "warning": 99.9, "cold": 99.9},
        "nodes": 999,
        "winters": [2015, 2024],
        "climate_winters": [2018, 2025],
        "record_winters": [2015, 2025],
        "climate_window": "still_to_come",
        "levels": dict.fromkeys(CLASSES, level),
        "region_delta": {
            k: [
                {"region": r, "delta": -0.123456789012345, "clipped": True}
                for r in (
                    "northeast",
                    "upper_midwest",
                    "ohio_valley",
                    "southeast",
                    "northern_rockies",
                    "south",
                    "southwest",
                    "northwest",
                    "west",
                )
            ]
            for k in CLASSES
        },
        "winter": winter,
        "flags": flags,
        "usual": snow,
        "alone": alone,
        "own": own,
        "region": region,
        "held": stages,
        "held_clauses": ["advisory_mean", "advisory_p99", "advisory_warning_mean", "district_max"],
        "record": record,
        "record_sum": dict.fromkeys(CLASSES, (9_999_999, 9_999_999, 9_999_999)),
        "private": {
            "rows": private_rows,
            "of": tuple(rng.randrange(3300) for _ in range(math.ceil(22_031 * 1.05))),
            "record": record,
            "record_sum": dict.fromkeys(CLASSES, (9_999_999, 9_999_999, 9_999_999)),
            "held": {
                k: tuple((i, points(), points(), points(), 3) for i in range(3300)) if held else ()
                for k in CLASSES
            },
        },
    }
    return StandingFile.model_validate(body, strict=False).to_json_bytes()


def test_the_standing_file_fits_its_budgets_at_its_widest() -> None:
    """At its widest it is under the raw budget; with random digits and no hold under the
    gzip budget; with every held stage on every unit the gzip budget refuses it (the guard
    then writes no file and every panel keeps today's why)."""
    serve_settings = CONFIG.serve
    widest = _widest(False, held=True)
    assert len(widest) <= serve_settings.standing_budget_raw_bytes
    loose = _widest(True, held=False)
    assert len(loose) <= serve_settings.standing_budget_raw_bytes
    assert (
        len(gzip.compress(loose, compresslevel=9, mtime=0))
        <= serve_settings.standing_budget_gzip_bytes
    )
    worst = _widest(True, held=True)
    assert (
        len(gzip.compress(worst, compresslevel=9, mtime=0))
        > serve_settings.standing_budget_gzip_bytes
    )
    # The quadrature at the configured nodes (999 only widens the number): still over.
    found = StandingFile.model_validate_json(worst).model_copy(
        update={"nodes": an.AnchorSettings.of(CONFIG).nodes}
    )
    schools = len(found.private.of)
    refused = _guard(
        standing.Built(
            file=found,
            served=np.zeros((GROWN, 3), dtype=np.int64),
            private_served=np.zeros((schools, 3), dtype=np.int64),
            regions=(None,) * GROWN,
            private_regions=(None,) * schools,
        )
    )
    assert any(problem.startswith("size ") for problem in refused), refused[:3]


def _rule() -> str:
    """The counting rule as the How Snowlight guesses page says it (web/src/copy-how.ts, the
    section "How we count past days"): the panel itself leaves it there (WHY-PLAIN)."""
    words = (WEB / "copy-how.ts").read_text()
    found = re.search(r"section\('How we count past days', \[\n(.*?)\n    \]\)", words, re.S)
    assert found
    return found[1]


SHARE_WORDS = {0.5: "half", 0.1: "1 in 10"}
"""The label shares in OWN-rule's words."""


def test_own_rule_says_what_the_labels_count() -> None:
    """The counting rule's words (the How page) state ``labels.outcome_of``'s shares and
    ``weather_positive``'s reasons:
    no school at ``no_school_share`` closed or remote (25% closed + 25% remote + 50% late is no
    school), a late start at ``delayed_share`` (a named non-weather late start is left out),
    school only at most ``open_max_share`` lit with anything (an early dismissal included)."""
    settings = CONFIG.labels
    rule = _rule()
    closed, late, open_ = (
        SHARE_WORDS[settings.no_school_share],
        SHARE_WORDS[settings.delayed_share],
        SHARE_WORDS[round(settings.open_max_share, 2)],
    )
    for text in (
        "For no school and late starts, we count only closings for the weather or with no "
        "reason given.",
        f"A day counts as no school when at least {closed} of its main schools were closed or "
        "remote.",
        f"It counts as a late start when at least {late} of them started late.",
        f"It counts as school when at most {open_} of them were closed, remote, late or let out "
        "early. Here any reason counts.",
        "Other days are left out.",
    ):
        assert text in rule, text
    storm = WeatherClass.SNOW_WARNING
    lit = {
        "a": labels.LitStatus(Status.CLOSED, Reason.WINTER_STORM),
        "b": labels.LitStatus(Status.REMOTE, None),
        "c": labels.LitStatus(Status.DELAYED, Reason.WINTER_STORM),
        "d": labels.LitStatus(Status.DELAYED, None),
    }
    mixed = labels.shares(("a", "b", "c", "d"), lit, storm)
    assert labels.outcome_of(mixed, True, settings) is labels.Outcome.NO_SCHOOL
    power = {s: labels.LitStatus(Status.DELAYED, Reason.POWER_OUTAGE) for s in ("a", "b")}
    other = labels.shares(("a", "b"), power, storm)
    assert other.delayed == 0.0
    assert labels.outcome_of(other, True, settings) is labels.Outcome.UNKNOWN  # left out
    schools = tuple(str(n) for n in range(20))
    for out, outcome in ((2, labels.Outcome.OPEN), (3, labels.Outcome.UNKNOWN)):
        early = {
            s: labels.LitStatus(Status.EARLY_DISMISSAL, Reason.WINTER_STORM) for s in schools[:out]
        }
        assert labels.outcome_of(labels.shares(schools, early, storm), True, settings) is outcome
    late_half = {s: labels.LitStatus(Status.DELAYED, None) for s in schools[:10]}
    assert labels.outcome_of(labels.shares(schools, late_half, storm), True, settings) is (
        labels.Outcome.DELAYED
    )
    assert labels.outcome_of(labels.shares(schools, {}, storm), False, settings) is (
        labels.Outcome.UNKNOWN  # no full morning list: left out
    )


def test_the_rule_numbers_the_steps_state_are_the_config_s() -> None:
    """Each fixed number the words state is the setting the model uses. The panel states none
    of them since WHY-PLAIN; the How Snowlight guesses page (web/src/copy-how.ts) states these,
    and no longer states the usual snow's cap, the class plausibility numbers or the region's
    share in numbers (lead ruling on SPEC WHY-PLAIN r2)."""
    words = (WEB / "copy-how.ts").read_text()
    adjust = fa.AdjustSettings.of(CONFIG)
    plausible = an.AnchorSettings.of(CONFIG).plausibility
    zero_at = adjust.chill_from - adjust.chill_max / adjust.chill_per_degree
    for setting, text in (
        (adjust.shrink_days, "We add {} days from its county or part of the country"),
        (CONFIG.serve.elevation_margin_feet, "at schools up to {} feet below"),
        (adjust.chill_from, "Each degree under {} degrees at 7 AM adds a bit"),
        (zero_at, "down to {} degrees."),
        (adjust.ice_snow * 0.1, "Each 0.1 inch of ice counts like {} of snow."),
        (plausible.district_max, "add up to more than about {} days off a winter"),
        (plausible.district_max, "would take a district over {}, it is left out there"),
    ):  # fmt: skip
        shown = f"{round(setting, 6):g}"
        if "{} of snow" in text:
            shown += " inch" if shown == "1" else " inches"
        assert text.format(shown) in words, text.format(shown)
    # The no-alert ramp weighs ice as the alert days' measure does (one sentence for both).
    assert adjust.ice_snow == fa.NO_ALERT_ICE_SNOW
    assert adjust.snow_amount_floor_ratio == 3.0  # "It is never under a third of the usual amount."
    assert "It is never under a third of the usual amount." in words


STARTS_RAISED = (
    "This winter we raised two of the storm starts. The one for a winter advisory day went from 10%"
    " to {advisory:.0f}%. The one for a storm warning day went from 45% to {warning:.0f}%."
)
"""The How page's words on the two starts raised on Dec 22, 2026 (live_score.prior)."""
START_FROM_LISTS = "The start for a cold warning day still comes from them."
"""What the How page said while the closing lists set the cold warning day's start too."""
COLD_STARTS = (
    "Where they are rare, the first day of a cold spell starts at {rare:.0f}%. Rare means up to"
    " {rare_days:.0f} school days in 10 winters. Where they come on {often_from:g} or more school"
    " days a winter, it starts at {often:.0f}%.",
    "If school was off the day before, it starts higher, at up to {rare_after:.0f}%.",
    "At {full:g} degrees below zero or colder, the start counts in full. At {none:g} degrees or"
    " warmer, it does not count.",
    "Every district in North Dakota starts there.",
    "In between, we don\u2019t know yet how often schools close.",
    "Earlier this winter, these days started at about {before:.0f}% in most places.",
)
"""The How page's words on where a cold warning day starts (``cold_start``)."""


def test_the_how_page_says_the_starts_the_config_holds() -> None:
    """The one exception to the page's rule that no number that moves with the data is written on
    it: what the advisory and warning starts were raised from and to this winter. The new ones are
    the config's (``live_score.prior``), so the words never ship without the levels, and a later
    change of either fails here until the page says it. The cold start is the closing lists' own
    (10%, corrected for how they were picked) only while ``cold_start`` is off."""
    words = (WEB / "copy-how.ts").read_text()
    prior = an.AnchorSettings.of(CONFIG).priors
    target = {klass: 100 * prior[klass].target for klass in CLASSES}
    assert STARTS_RAISED.format(**target) in words
    assert CONFIG.cold_start is not None
    assert (START_FROM_LISTS in words) is (CONFIG.cold_start.serve != "on")


def test_the_how_page_and_the_panel_say_where_a_cold_warning_day_starts() -> None:
    """Every number the page and the panel give of an extreme cold warning day is ``cold_start``'s
    own (docs/predict.md, "Where an extreme cold warning day starts"): how often such days come, the
    two starts and the one after a day off, and the two feels at 7 AM. With the switch off neither
    may say them."""
    found = CONFIG.cold_start
    assert found is not None
    how, panel = (WEB / "copy-how.ts").read_text(), (WEB / "copy-chance.ts").read_text()
    often = found.states[found.often]
    numbers = {
        "rare_days": 10 * found.rare_until,
        "often_from": found.often_from,
        "rare": 100 * found.rare.first,
        "rare_after": 100 * found.rare.after,
        "often": 100 * often.first,
        "full": -found.feels_full,
        "none": found.feels_none,
        "before": 100 * an.AnchorSettings.of(CONFIG).priors["cold"].target,
    }
    for sentence in COLD_STARTS:
        said = sentence.format(**numbers)
        assert (said in how) is (found.serve == "on"), said
    assert found.often == "nd"  # the page names North Dakota for it
    assert often.after == often.first  # "a day off alone does not raise the start"
    assert not found.by_hand  # a state set by hand says so itself (`winter`)
    for name, number in (
        ("COLD_FULL", found.feels_full),
        ("COLD_NONE", found.feels_none),
        ("COLD_RARE", 100 * found.rare.first),
        ("COLD_RARE_AFTER", 100 * found.rare.after),
    ):
        assert f"const {name} = {number:g};" in panel, name
    # "about 8 in 10" and "more than 9 in 10" stand beside those two.
    assert "about 8 in 10 days like this." in panel
    assert abs(numbers["rare"] - 80) < 5
    assert "more than 9 in 10 days like this." in panel
    assert numbers["rare_after"] > 90


NEXT_DAY: dict[world.Lent, tuple[str, ...]] = {
    "on": (
        "We use that number in every state.",
        "We use it when school was off under a winter alert.",
        "If the next day has no alert, it starts at that number. If it has an alert, it starts at"
        " least that high.",
    ),
    "alert_days": (
        "We use that number when school was off under a winter alert.",
        "If the next day has an alert, it starts at least that high, in every state.",
        "If it has no alert, it starts at that number only in Missouri.",
    ),
    "off": (
        "We use that number only in Missouri.",
        "We use it when school was off under a winter alert.",
        "If the next day has no alert, it starts at that number. If it has an alert, it starts at"
        " least that high.",
    ),
}
"""The How page's words on where Missouri's number for the day after a winter closing is used, by
``model.day_after_lent``."""
NEXT_DAY_ELSEWHERE = (
    "In other states, the next day with no alert starts low, like other days with no alert."
)
"""... and, where a day with no alert does not take it, on every other state's."""
NEXT_DAY_BY_HIGH = (
    "They stayed closed more often when it stayed cold.",
    "It is highest at {cold} degrees or less, and lowest at {warm} degrees or more.",
    "Kentucky\u2019s own school calendars show much the same on cold days.",
    "So a day like this starts at the same chance there.",
    "We use this when school was off under a winter alert and the next day has none.",
    "If the next day has an alert, it starts at least as high as it would with no alert.",
    "In every state, it also starts at about 1 in 3 or higher.",
    "If we have no forecast high for that day, the chance starts at a set number.",
)
"""What the How page says of that day while it follows its forecast high
(``model.day_after_high.serve``), but for the parts that name other states."""


def test_the_how_page_says_where_missouri_s_next_day_number_is_used() -> None:
    """The page holds the words of each setting and shows the one the config says: a build of the
    site reads the same line (web/tools/day-after-switch.ts, held by web/tests), so turning the
    line leaves neither the page nor the chances behind. Each setting's words are what the model
    does with it: every district takes the number, or only Missouri's, on the next day with no
    alert, as the floor under one with an alert, or on both; and where the first does not take it,
    another state's next day starts where its other days with no alert do."""
    words = (WEB / "copy-how.ts").read_text()
    assert "${NEXT_DAY}" in words
    assert "typeof __DAY_AFTER_LENT__ === 'string' ? __DAY_AFTER_LENT__ : 'off'" in words
    assert "${nextDayCopy[NEXT_DAY_SET]}" in words
    for to, parts in NEXT_DAY.items():
        said = re.search(rf"^  {to}:\s+'(.*)',$", words, re.MULTILINE)
        assert said is not None, to
        elsewhere = () if to == "on" else (NEXT_DAY_ELSEWHERE,)
        assert said[1] == " ".join((*parts, *elsewhere)), to
    built = (WEB.parent / "vite.config.ts").read_text()
    assert "__DAY_AFTER_LENT__: JSON.stringify(dayAfterLent())" in built
    every = list(range(len(world.DISTRICTS)))
    missouri = [i for i in every if world.DISTRICTS[i].startswith("29")]
    takers: dict[world.Lent, tuple[list[int], list[int]]] = {
        "on": (every, every),
        "alert_days": (missouri, every),
        "off": (missouri, missouri),
    }
    for to, (calm_days, alert_days) in takers.items():
        config = world.day_after_lent(CONFIG, to)
        found = build_model(world.directory(), world.model(), config, lambda _x, _y: None)
        assert sorted(found.after_record) == alert_days
        assert [i for i, r in sorted(found.after_record.items()) if not r.floor_only] == calm_days
        calm, after = (SITUATION_POSITION[key] for key in ("none", "none_after"))
        assert np.array_equal(found.p[:, after], found.p[:, calm])
        assert float(found.p[:, after].max()) <= 0.05  # "low" on the panel too (LOW_POINTS)
    assert CONFIG.model.fallback["none_after"] == "none"


def test_the_how_page_says_how_the_next_day_follows_its_forecast_high() -> None:
    """The words shown while the forecast high decides, each held to the committed rule: the two
    highs it stops at, the lower level of the other states, and the floor of a day with an alert.
    Which states the page names follows the config's own lines (``full``, ``lower``, ``mo_ky``):
    web/tools/day-after-switch.ts reads them, and web/src/tests/copy-chance.test.ts holds the whole
    text of each setting."""
    words = (WEB / "copy-how.ts").read_text()
    built = (WEB.parent / "vite.config.ts").read_text()
    assert "__DAY_AFTER_HIGH__: JSON.stringify(dayAfterHigh())" in built
    assert "typeof __DAY_AFTER_HIGH__ === 'object' ? __DAY_AFTER_HIGH__ : RULED" in words
    rule = CONFIG.model.day_after_high
    assert rule is not None
    cold, warm = int(rule.cold), int(rule.warm)
    for sentence in NEXT_DAY_BY_HIGH:
        assert sentence.format(cold=cold, warm=warm) in words, sentence
    full, lower = ([level(rule, high, full=at) for high in range(20, 56)] for at in (True, False))
    for chances in (full, lower):
        assert chances == sorted(chances, reverse=True)
        assert {chances[high - 20] for high in range(20, cold + 1)} == {max(chances)}
        assert {chances[high - 20] for high in range(warm, 56)} == {min(chances)}
    assert all(less < more for less, more in zip(lower, full, strict=True))
    floor = CONFIG.model.day_after["mo"]
    assert abs(floor.closed / floor.days - 1 / 3) < 0.02  # "about 1 in 3"
    # The panel's own two highs: the row says the chance stops there, and the line under the chance
    # says "the colder it stays, the higher the chance" only between them.
    panel = (WEB / "copy-chance.ts").read_text()
    assert f"const FREEZING = {cold};" in panel
    assert f"const THAW = {warm};" in panel
    for chances in (full, lower):
        between = chances[cold - 20 : warm - 20 + 1]
        assert all(less < more for more, less in itertools.pairwise(between))


NEXT_DOOR_OFF = "When districts next door post a closing, that does not change the chance."
"""The How page's words on the districts next door while the reasons' terms are off."""


def test_the_how_page_says_what_a_closing_next_door_does() -> None:
    """While ``serve.reasons`` is off no pass reads the districts next door (cli._pass_file),
    so the How Snowlight guesses page says their closings do not change the chance, and not
    that they can raise it. Turned on, a pass reads them only where the fitted terms hold one
    (``model.terms.fits``, known only at run time), so this fails until the page drops the
    off line; what it says then is the lead's to write. Only the lines on the districts next
    door are held to it: another line may say what else can raise the chance."""
    words = (WEB / "copy-how.ts").read_text()
    off = not CONFIG.serve.reasons
    assert (NEXT_DOOR_OFF in words) is off
    if off:
        next_door = [line for line in words.splitlines() if "next door" in line]
        assert not [line for line in next_door if "can raise the chance" in line]


HAZARDS_OFF = "Alerts for floods, thunderstorms, tornadoes, high wind and fog do not count."
"""The How page's words on the non-winter hazard alerts while no class reads them."""
CALM_NO_FORECAST = "On these days, the snow forecast does not change the chance."
"""The How page's words on a no-alert day while its situations are served from the chain."""
CALM_FOLLOW = (
    "The National Weather Service forecast can raise the chance. It takes half an inch of snow or"
    " more, or any ice. Snow counts in steps that start at half an inch, 2, 4, 6 and 9"
    " inches. Each bigger step raises it more. With a tenth of an inch of ice or more, we count the"
    " ice in place of the snow. More ice raises it more. Before the test step, a forecast raise"
    " never goes above a winter advisory day\u2019s chance with the same forecast."
)
"""The How page's words on a no-alert day with the snow-follow switch on."""
FOLLOW_AMOUNTS = (
    "The chance follows how much snow and ice the forecast has. On alert days, more"
    " raises it and less than usual lowers it."
)
"""The How page's words on the snow-follow switch: every day's chance follows the amounts."""
CALM_LABEL_RULE = (
    "On these days, we count a past closing only when the list says it was for snow, ice or cold."
)
"""The How page's words on the label rule of a no-alert day (labels.weather_positive)."""
SNOW_ICE_COLD = frozenset({Reason.WINTER_STORM, Reason.ICE, Reason.EXTREME_COLD})
"""The reasons the How page's "snow, ice or cold" names."""
DAY_AFTER_CALM = "School was off ${closedWhen(day)}. No winter warning or advisory is out now"
"""The panel's step on the day after a day off (web/src/copy-chance.ts, ``after``)."""
HAZARD_CODES = ("FF.W", "FA.W", "FL.W", "FA.Y", "FL.Y", "SV.W", "TO.W", "HW.W", "WI.Y", "FG.Y")
"""The flood, thunderstorm, tornado, high wind and fog alerts the How page names."""


def test_the_how_page_says_when_the_forecast_is_read() -> None:
    """The How page says the reads as the adjustment takes them: every new run from the day's
    first file on, the last one kept where a read fails (serve._kept), the 9 PM one
    (forecast_adjust.snapshot) kept until the morning, and each read's snow and ice counted from
    that 9 PM (forecast_live.counted_from). No hour starts the forecast, so 9 PM is the only hour
    the page names for it, and no line of the panel promises one."""
    assert not hasattr(fa, "first_read")
    assert not hasattr(fa, "FIRST_READ")
    assert fa.snapshot(DAYS[0], "America/Chicago").astimezone(
        ZoneInfo("America/Chicago")
    ).time() == time(21)
    how = (WEB / "copy-how.ts").read_text()
    said = (
        "The chance follows the National Weather Service forecast as soon as the page shows a day."
        " We use each new forecast when it comes out. If one does not come in, we keep the last"
        " one. An early forecast can change, so the chance can go up and down."
    )
    assert said in how
    assert (
        "At 9 PM the evening before, we keep that forecast until the morning. A later one would"
        " leave out snow that has already fallen."
    ) in how
    for zone in ("America/New_York", "America/Chicago", "America/Los_Angeles"):
        assert forecast_live.counted_from(DAYS[0], zone) == fa.snapshot(DAYS[0], zone)
    assert "We count the snow and ice from 9 PM the evening before until late morning." in how
    snow = how[how.index("section('The snow forecast'") : how.index("section('Keeping days off")]
    calm = how[how.index("section('Days with no storm alert'") : how.index("section('What we do")]
    assert re.findall(r"\d+(?::\d+)? [AP]M", snow) == ["9 PM", "9 PM", "7 AM"]  # the cold's 7 AM
    assert re.findall(r"\d+(?::\d+)? [AP]M", calm) == []
    copy = (WEB / "copy-chance.ts").read_text()
    assert "wait: 'The National Weather Service forecast is not in this chance yet.'," in copy
    for path in ("copy-chance.ts", "app/steps.ts", "app/chance.ts"):
        text = (WEB / path).read_text()
        assert "We add it at" not in text, path
        assert "4 PM" not in text, path


def test_the_how_page_says_by_when_an_alert_has_to_start() -> None:
    """The panel names an alert that starts too late for the day and says the chance leaves it out
    (docs/predict.md, "An alert that starts too late"), so the page it links says the hour: the
    end of the class's window (``weather.window_until``)."""
    until = CONFIG.weather.window_until
    assert (until.minute, until.hour) == (0, 9)
    said = f"An alert has to start before {until.hour} AM on the school day."
    assert said in (WEB / "copy-how.ts").read_text()


def test_the_how_page_says_which_hazard_alerts_do_not_count() -> None:
    """No flood, thunderstorm, tornado, high wind or fog alert makes a class
    (situations.CLASS_BY_CODE), so the How page says they do not count; a class built from one
    fails this until the line goes (what it says then is the lead's to write)."""
    from snowlight.predict.situations import CLASS_BY_CODE  # noqa: PLC0415

    words = (WEB / "copy-how.ts").read_text()
    read = [code for code in HAZARD_CODES if code in CLASS_BY_CODE]
    assert (HAZARDS_OFF in words) is (not read)


def test_the_how_page_says_what_a_no_alert_day_counts() -> None:
    """A no-alert day (``none``, ``none_after``) is served from the chain (live_score.classes),
    which takes no forecast term while the reasons' terms are off (``serve.reasons``: piece 3's
    forecast amounts move the chain's chance), so the How page says the snow forecast does not
    change it, and fails here once either changes (or the snow-follow switch turns on), until the
    words do. The outlook
    (``PREDICT_OUTLOOK`` on, an Actions variable no test reads) would serve a forecast-driven
    chance on these days with no code change, so its turn-on names this line (docs/predict.md,
    "The night-before outlook on the passes")."""
    words = (WEB / "copy-how.ts").read_text()
    classes = CONFIG.live_score["classes"]
    chain = all(classes[key] == "chain" for key in ("none", "none_after"))
    follow = CONFIG.live_score["forecast_adjustment"].get("snow_follow") is True
    assert (CALM_NO_FORECAST in words) is (chain and not CONFIG.serve.reasons and not follow)
    # The snow-follow switch (docs/predict.md, "Snow follow"): the page says the forecast's snow
    # or ice raises the chance, and, before the test step, that a raise never goes past an
    # advisory day's (the cap is A's advisory chance; a switched advisory day can show C below it;
    # a Missouri day after a winter closing starts from its record, which can be above it),
    # exactly while it is on.
    assert (CALM_FOLLOW in words) is follow
    assert (FOLLOW_AMOUNTS in words) is follow
    # The steps it names are the codes the ramp reads: the snow buckets from half an inch and
    # every ice code (any ice, 0.01 in or more), each step raising more than the one below.
    from snowlight.predict import ndfd  # noqa: PLC0415

    assert ndfd.SNOW_FROM == (0.5, 2.0, 4.0, 6.0, 9.0)
    assert ndfd.ICE_FROM[0] == 0.01
    # "With a tenth of an inch of ice or more, we count the ice in place of the snow": the ice
    # codes from 0.10 in (7, 8) rank above every snow code, light ice (6) below them.
    assert ndfd.ICE_FROM[1] == 0.10
    snow_codes = {1, 2, 3, 4, 5}
    assert all(
        ndfd.PRIORITY.index(c) < min(ndfd.PRIORITY.index(s) for s in snow_codes) for c in (7, 8)
    )
    assert ndfd.PRIORITY.index(6) > max(ndfd.PRIORITY.index(s) for s in snow_codes)
    assert tuple(fa.NO_ALERT_CODES) == (1, 2, 3, 4, 5, 6, 7, 8)
    steps = [fa.no_alert_measure(code, 1.0) or 0.0 for code in range(1, 6)]
    ice = [fa.no_alert_measure(code, 1.0) or 0.0 for code in range(6, 9)]
    assert steps == sorted(set(steps))
    assert ice == sorted(set(ice))


def test_the_how_page_says_which_closings_a_no_alert_day_counts() -> None:
    """On a no-alert day the label rule (labels.weather_positive) counts a closing, a remote day
    or a delay only when its list names a winter storm, ice or extreme cold: one that names no
    reason is unknown, one named for flooding, severe storms or a hurricane counts only on a
    tropical day (reason rule 2), and heat and a power outage never count. So the How page says
    "snow, ice or cold", never "the weather" (floods and storms are weather in plain words, and
    Dec 7 was a flood and storm day); this fails once the rule changes, until the words do."""
    words = (WEB / "copy-how.ts").read_text()
    said = CALM_LABEL_RULE in words
    for status in (Status.CLOSED, Status.REMOTE, Status.DELAYED):
        counted = frozenset(
            reason
            for reason in Reason
            if labels.weather_positive(labels.LitStatus(status, reason), WeatherClass.NONE)
        )
        unnamed = labels.weather_positive(labels.LitStatus(status, None), WeatherClass.NONE)
        assert said is (counted == SNOW_ICE_COLD and not unnamed), (status, sorted(counted))
    if said:  # by name: what the words leave out, and what they count
        for reason in (Reason.FLOODING, Reason.SEVERE_STORMS, Reason.HURRICANE):
            lit = labels.LitStatus(Status.CLOSED, reason)
            assert not labels.weather_positive(lit, WeatherClass.NONE), reason
        for reason in SNOW_ICE_COLD:
            lit = labels.LitStatus(Status.CLOSED, reason)
            assert labels.weather_positive(lit, WeatherClass.NONE), reason


def test_the_day_after_step_says_no_winter_alert_while_alert_days_after_are_classed() -> None:
    """The panel's day-after step (a ``day_after`` base, why.base_for: a day after a day off on
    its recorded days) says no winter alert is out. That holds while an alert day after a day
    off is served from its class (``serve.anchor`` on and ``advisory_after`` scored in a class:
    why.why_for's ``classed`` base), so only ``none_after`` takes this base; with either off,
    ``advisory_after`` takes it too, and this fails until the words change."""
    words = (WEB / "copy-chance.ts").read_text()
    classes = CONFIG.live_score["classes"]
    after = [key for key in SITUATION_KEYS if key.endswith("_after") and key != "none_after"]
    assert after
    classed = CONFIG.serve.anchor and all(classes[key] != "chain" for key in after)
    assert (DAY_AFTER_CALM in words) is classed


def test_a_shown_usual_snow_weighs_even_snow_at_one(model: ServeModel) -> None:
    """Wherever a panel shows u, its zone's even factor is 1.0 (the panel has no words for
    another: spec r5 2b); a zone off 1.0 makes the guard refuse the file."""
    built = model.steps
    assert built is not None
    for klass in standing.SNOW_CLASSES:
        for i, shown in enumerate(getattr(built.file.usual, klass)):
            if shown is not None:
                assert fa.even_factor(model.time_zone[i], SETTINGS) == 1.0
    uneven = replace(SETTINGS, timing_bus=True, timing_after_bus=0.5, timing_bus_share_max=0.05)
    assert {fa.even_factor(zone, uneven) for zone in model.time_zone} != {1.0}
    off = _model(settings=uneven).steps
    assert off is not None
    assert any("weighs even snow" in problem for problem in _guard(off))


def test_a_private_region_part_outside_the_advisory_class_is_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The private rows hold the advisory region part alone: a school whose region moves
    another class makes the guard refuse the file."""
    plain = _model()
    assert plain.steps is not None
    assert plain.anchor is not None
    assert _guard(plain.steps) == []
    warning = plain.anchor.fits["warning"]
    real = standing.split

    def split(
        fit: an.ClassFit, alpha: float, delta: float, moved: float, total: int
    ) -> tuple[int, int]:
        if fit.prior == warning.prior and fit.alpha == warning.alpha:
            return 1, total - 1  # a region part in the warning class
        return real(fit, alpha, delta, moved, total)

    monkeypatch.setattr(standing, "split", split)
    moved = _model().steps
    assert moved is not None
    assert any("outside the advisory class" in problem for problem in _guard(moved))


def test_each_held_state_is_what_held_the_total() -> None:
    """``held`` by what held the total, over a grid of classes, usuals, snows alone, snows, ice
    and cold: "floor" exactly where the floor lifted it and no bound held, "low" and "high"
    exactly where the bounded total differs from the raw one, "cap" where the class order's cap
    lowers it; at "low" and "floor" the chance with no ice and no cold is the same (the net
    row's words); a planted day like Creekside's gives "high"."""
    settings = fa.AdjustSettings.of(CONFIG)
    zone = "America/New_York"
    seen: set[str | None] = set()
    grid = itertools.product(
        (("warning", 0.45), ("advisory", 0.10)),
        (0.9, 1.77, 5.09),
        (None, 0.25, 0.8),
        (0.0, 0.3, 1.0, 2.0, 3.9, 6.0, 12.0, 25.0),
        (0.0, 0.1),
        (25, 5, -10),
    )
    for (klass, p0), usual, share, snow, ice, feels in grid:
        alone = None if share is None else usual * share
        day = forecast(snow, ice=ice, feels=feels)
        parts = fa.term_parts(day, usual, klass, DAY, zone, settings, alone)
        if parts is None:
            continue
        seen.add(parts.held)
        total, bounded = sum(parts.raw), sum(parts.bounded)
        assert (parts.held == "low") == (bounded > total + fa.HELD_EPS)
        assert (parts.held == "high") == (bounded < total - fa.HELD_EPS)
        floor = abs(bounded - total) <= fa.HELD_EPS and parts.lift > fa.HELD_EPS
        assert (parts.held == "floor") == floor
        if parts.held in {"low", "floor"}:
            bare = replace(day, ice=0.0, feels=None)
            with_both = fa.raw_chance(p0, klass, usual, day, DAY, zone, settings, alone)
            without = fa.raw_chance(p0, klass, usual, bare, DAY, zone, settings, alone)
            assert round(with_both, 2) == round(without, 2)
        capped = fa.term_parts(day, usual, klass, DAY, zone, settings, alone, most=parts.low)
        assert capped is not None
        if bounded > parts.low + fa.HELD_EPS and parts.held != "low":
            assert capped.held == "cap"
    assert {"low", "high", "floor", None} <= seen
    creekside = fa.term_parts(forecast(3.9, feels=13), 1.7659, "warning", DAY, zone, settings)
    assert creekside is not None
    assert creekside.held == "high"


def test_a_hold_that_moves_the_chance_under_a_point_is_a_row() -> None:
    """A plausibility pull that acts is a held row with its mask, even where it moves the
    chance under a whole point; the file's steps still add up."""
    plaus = an.AnchorSettings.of(CONFIG).plausibility
    tight = replace(an.AnchorSettings.of(CONFIG), plausibility=replace(plaus, district_max=1.0))
    fitted = an.fit(tight, EXPOSURE, an.NO_LABELS, {})
    anchor = replace(fitted, climate=CLIMATE, adjust=SETTINGS)
    built = build_model(
        world.directory(), world.model(), world.CONFIG, lambda _x, _y: None, anchor=anchor
    ).steps
    assert built is not None
    rows = [row for k in CLASSES for row in getattr(built.file.held, k)]
    assert rows
    assert all(row[4] & standing.ACTED_DISTRICT for row in rows if row[1])
    assert all(row[4] or any(row[1:4]) for row in rows)
    assert _guard(built) == []


class _Host:
    def __init__(self, held: dict[str, bytes], *, fails: bool = False) -> None:
        self.held, self.fails, self.reads = held, fails, list[str]()

    def read(self, key: str) -> bytes | None:
        self.reads.append(key)
        if self.fails:
            raise OSError(key)
        return self.held.get(key)


def test_a_stamp_goes_up_once_and_is_sent_only_with_its_file(
    capsys: pytest.CaptureFixture[str],
) -> None:
    """The standing file goes up with the first file that names its stamp, never again once
    the host holds it (a process start uploads nothing again), and where the host cannot be
    read it goes up; the stamp counts as sent only where its file went up with it or before."""
    key = "v1/predictions/latest.json"
    path = "v1/predictions/standing/abcdef012345.json"
    made = SimpleNamespace(standing="abcdef012345")
    checked = {1: ("abcdef012345", b"{}")}
    fresh = SimpleNamespace(standing_sent=None, standing_checked=checked, host=_Host({}))
    run = cast(cli.Pass, fresh)
    assert cli._standing_extra(run, key, cast(PredictionsFile, made)) == {path: b"{}"}
    assert fresh.host.reads == [path]
    held = SimpleNamespace(standing_sent=None, standing_checked=checked, host=_Host({path: b"x"}))
    assert cli._standing_extra(cast(cli.Pass, held), key, cast(PredictionsFile, made)) == {}
    assert held.standing_sent == "abcdef012345"
    assert "already up" in capsys.readouterr().out
    broken = SimpleNamespace(
        standing_sent=None, standing_checked=checked, host=_Host({}, fails=True)
    )
    assert cli._standing_extra(cast(cli.Pass, broken), key, cast(PredictionsFile, made)) == {
        path: b"{}"
    }
    gone = SimpleNamespace(standing_sent=None, standing_checked={2: None}, host=_Host({}))
    assert cli._standing_extra(cast(cli.Pass, gone), key, cast(PredictionsFile, made)) == {}
    cli._sent_standing(cast(cli.Pass, gone), cast(PredictionsFile, made), {})
    assert gone.standing_sent is None
    assert "named but its file is not in hand" in capsys.readouterr().err
    cli._sent_standing(cast(cli.Pass, fresh), cast(PredictionsFile, made), {path: b"{}"})
    assert fresh.standing_sent == "abcdef012345"

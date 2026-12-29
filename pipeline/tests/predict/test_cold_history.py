"""Where an extreme cold warning day starts, beside the states' own levels and each district's own
part (docs/predict.md, "With the states' own records"): neither moves the other.

The parts and the counts here are made up; no real record is in this file."""

import dataclasses
from datetime import UTC, date, datetime
from typing import Any, Final

import numpy as np
import pytest

from predict import test_own_serve as own
from predict.test_state_levels import Switch, at_limit, built
from snowlight.predict import serve
from snowlight.predict.cold_start import ColdBefore
from snowlight.predict.exposure import CLASSES
from snowlight.predict.forecast_values import DistrictForecast, Forecasts
from snowlight.predict.own_part import Parts
from snowlight.predict.serve import SITUATION_POSITION, BareDays, ServeModel, served_from
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.predictions import (
    PredictionsFile,
    StateRecordBase,
)

world = own.world  # the small directory of the part's tests, on the committed settings

DAY: Final = date(2027, 1, 13)
COLD, ADVISORY, SNOW = WeatherClass.COLD, WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING
FIRST: Final = SITUATION_POSITION["advisory"]
COLDS: Final = [SITUATION_POSITION["cold"]]
STORMS: Final = [j for j, klass in enumerate(CLASSES) if klass != "cold"]
LEVELS: Final[Switch] = {
    "oh": {"advisory": ("first",)},
    "nd": {"advisory": ("first",), "warning": ("first",)},
}
BITTER, MILD = -10, 30
"""Mornings on which the cold start counts in full, and not at all."""


@pytest.fixture(scope="module")
def warm(world: own.World) -> own.World:
    """The same world with every cold day at its class level, as before the cold starts."""
    anchor = world.anchor.without_line()
    plain = serve.build_model(
        world.directory, world.committed, own.CONFIG, lambda _x, _y: None, anchor=anchor
    )
    assert plain.cold is None
    return dataclasses.replace(world, anchor=anchor, plain=plain)


@pytest.fixture(scope="module")
def parts(world: own.World) -> Parts:
    return own.parts_for(world)


@pytest.fixture(scope="module")
def model(world: own.World, parts: Parts) -> ServeModel:
    """Both switched on: Ohio's and North Dakota's own levels, and a part for every other one of
    their districts and Missouri's."""
    found = built(world, LEVELS, parts)
    assert (found.level_error, found.part_error) == (None, None)
    assert found.cold is not None
    assert found.level_model is not None
    return found


def file(  # noqa: PLR0913 - what a pass reads
    of: ServeModel,
    weather: WeatherClass,
    *,
    feels: int = BITTER,
    advisory: bool = False,
    beside: bool = False,
    snow: float = 5.0,
    last: PredictionsFile | None = None,
    hour: int = 21,
    bare: BareDays | None = None,
) -> PredictionsFile:
    """A pass's file for one morning with this alert everywhere: a cold warning with a winter
    advisory (``advisory``), or a storm's with a cold warning (``beside``)."""
    size = len(of.directory.district_ids)
    said = DistrictForecast(
        code=round(snow), snow_low=snow, snow_high=snow, ice=0.0, ice_low=0.0, ice_high=0.0,
        feels=feels, snow=snow, snow_commute=snow / 2, snow_bus=snow / 2,
    )  # fmt: skip
    every = frozenset((i, 0) for i in range(size))
    more: dict[str, Any] = {} if bare is None else {"bare": bare}
    return serve.forecast_file(
        of,
        np.full((size, 1), int(weather), dtype=np.int64),
        [DAY],
        datetime(2027, 1, 12, hour, tzinfo=UTC),
        closed_on=lambda _day: frozenset(),
        last=last,
        forecasts=Forecasts({DAY: dict.fromkeys(range(size), said)}),
        adjust=True,
        read_last=frozenset((i, DAY) for i in range(size)),
        standing="a" * 12,
        cold=ColdBefore(
            feels=dict.fromkeys(every, feels),
            advisories=every if advisory else frozenset(),
            beside=every if beside else frozenset(),
        ),
        **more,
    )


def rows(world: own.World, *states: str) -> list[int]:
    return [i for i, state in enumerate(world.state) if state in states]


def test_no_level_of_a_state_and_no_part_moves_a_cold_day(
    world: own.World, parts: Parts, model: ServeModel
) -> None:
    for each in (model, model.level_model, model.plain):
        assert each is not None
        assert own.same(each, world.plain, columns=COLDS)
    for i in rows(world, "oh", "nd", "mo"):
        for after in (False, True):
            assert served_from(model, i, DAY, COLD, after=after) is model
    # The file: with and without both, the same day to the byte.
    for feels in (BITTER, 3, MILD):
        one, two = (own.days_of(file(of, COLD, feels=feels)) for of in (model, world.plain))
        assert one == two
    assert np.isfinite(parts.t).any()


def test_a_state_s_level_and_its_room_are_what_they_are_without_the_cold_starts(
    world: own.World, warm: own.World
) -> None:
    """A state's level leans toward its districts' class levels, and the class levels make room for
    it: both as if no cold day started anywhere else, also right under a national limit."""
    for more in (None, 0.02):
        pair = [each if more is None else at_limit(each, more) for each in (world, warm)]
        now, before = (built(each, LEVELS) for each in pair)
        assert (now.level_error, before.level_error) == (None, None)
        assert now.level_model is not None
        assert before.level_model is not None
        k = [SITUATION_POSITION[key] for key in ("advisory", "snow_warning")]
        of_level = [
            np.array([
                served_from(each, i, DAY, weather, after=False).p[i, k[j]]
                for i in range(len(world.state))
                for j, weather in enumerate((ADVISORY, SNOW))
            ])
            for each in (now, before)
        ]  # fmt: skip
        # But for the districts that the limit of 6 closings a winter holds lower with them.
        moved = of_level[0] != of_level[1]
        assert moved.mean() < 0.02
        assert (of_level[0][moved] <= of_level[1][moved]).all()


@pytest.mark.parametrize("feels", [BITTER, MILD])
def test_with_an_advisory_beside_the_cold_the_state_s_own_level_is_its_start(
    world: own.World, model: ServeModel, feels: int
) -> None:
    """The greater of the two: the cold's, or the advisory's as it is alone, from its state's own
    level and with its district's part and the forecast."""
    mine = rows(world, "oh", "nd")
    alone = own.days_of(file(model, ADVISORY, feels=feels))
    cold = own.days_of(file(model, COLD, feels=feels))
    both = own.days_of(file(model, COLD, advisory=True, feels=feels))
    by_state = [alone[i].p_no_school > cold[i].p_no_school for i in mine]
    for i, advisory in zip(mine, by_state, strict=True):
        assert both[i] == (alone if advisory else cold)[i]
    named = [
        isinstance(both[i].why.base, StateRecordBase)
        for i, advisory in zip(mine, by_state, strict=True)
        if advisory
    ]
    assert np.mean(named) > 0.9  # the others keep the class's level (6 closings a winter)
    assert (0.1 < np.mean(by_state) < 0.9) if feels == BITTER else (np.mean(by_state) > 0.5)


def test_the_day_without_the_part_is_known_beside_the_cold_too(
    world: own.World, model: ServeModel
) -> None:
    """What the frozen record keeps for the fits (``prb``): the chance of such a day without its
    district's own part. Read as the cold day it is filed under, it would be "nothing moved"."""
    said, want = BareDays(), BareDays()
    both = own.days_of(file(model, COLD, advisory=True, feels=MILD, bare=said))
    file(model, ADVISORY, feels=MILD, bare=want)
    cold = own.days_of(file(model, COLD, feels=MILD))
    known = 0
    for i in rows(world, "oh", "nd", "mo"):
        found, alone = said.day(i, DAY), want.day(i, DAY)
        if found is None or alone is None:
            assert found is alone
            continue
        assert found == (alone if alone.p_no_school > cold[i].p_no_school else cold[i])
        known += found.p_no_school != both[i].p_no_school
    assert known > 20


@pytest.mark.parametrize("way", ["to_cold", "from_cold"])
def test_from_a_state_s_own_level_to_a_cold_day_and_back_says_what_the_chance_was(
    world: own.World, model: ServeModel, way: str
) -> None:
    """The alert changed: not the way the day is worked out. As everywhere else."""
    one, two = (ADVISORY, COLD) if way == "to_cold" else (COLD, ADVISORY)
    first = file(model, one)
    second = file(model, two, last=first, hour=22)
    pairs = list(zip(own.days_of(first), own.days_of(second), strict=True))
    told = 0
    for i in rows(world, "oh", "nd"):
        was, now = pairs[i]
        if was.p_no_school == now.p_no_school:
            continue
        assert now.previous is not None, i
        assert now.previous.p_no_school == was.p_no_school
        told += 1
    assert told > 50


def test_a_district_solved_again_counts_its_cold_days_as_before(
    world: own.World, model: ServeModel
) -> None:
    """The forecast's check counts a cold day at its class level (docs/predict.md, "Where cold days
    start stays out of it"), for the districts whose level a state or a part moved too."""
    cold = CLASSES.index("cold")
    base = world.plain.adjust_check
    assert base is not None
    assert base.mean is not None
    for each in (model, model.level_model):
        assert each is not None
        check = each.adjust_check
        assert check is not None
        assert check.mean is not None
        assert np.array_equal(check.mean[:, cold], base.mean[:, cold], equal_nan=True)
        assert not np.array_equal(check.mean[:, STORMS], base.mean[:, STORMS], equal_nan=True)

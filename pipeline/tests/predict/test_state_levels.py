"""A state's own level of its alert days (docs/predict.md, "A state's own level"): the file, the
arithmetic, and what the switch moves. Every count here is made up."""

import ast
import dataclasses
import hashlib
import inspect
import json
import math
from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Final

import numpy as np
import pytest

from predict import test_own_serve as own
from snowlight.predict import (
    artifact,
    cli,
    drill,
    exposure,
    frozen,
    own_part,
    serve,
    state_levels,
)
from snowlight.predict.artifact import SITUATION_KEYS
from snowlight.predict.config import LevelClass, LevelDay, OwnPartSettings, PredictConfig
from snowlight.predict.forecast_values import DistrictForecast, Forecasts
from snowlight.predict.geography import state_of_leaid
from snowlight.predict.own_part import Parts
from snowlight.predict.serve import SITUATION_POSITION, ServeModel
from snowlight.predict.situations import Situation, WeatherClass
from snowlight.predict.state_levels import Counted, StateLevelError, level_of, level_on, read
from snowlight.schemas.predictions import Forecast, PredictionsFile, StateRecordBase

HEADER: Final = "state,class,day,closed,days,storms,missing"
OHIO: Final = (
    "oh,advisory,all,3400,10000,70,0.07",
    "oh,advisory,first,2700,9000,70,0.07",
    "oh,advisory,later,700,1000,30,0.07",
    "oh,warning,all,1200,2000,20,0.07",
    "oh,warning,first,980,1700,20,0.07",
    "oh,warning,later,220,300,4,0.07",
)
NORTH_DAKOTA: Final = (
    "nd,advisory,all,300,6000,100,0.14",
    "nd,advisory,first,250,5800,100,0.14",
    "nd,advisory,later,50,200,20,0.14",
    "nd,warning,all,60,300,4,0.14",
    "nd,warning,first,50,250,4,0.14",
    "nd,warning,later,10,50,2,0.14",
)
world = own.world  # the small directory of the part's tests


def packed(*lines: str, header: str = HEADER) -> tuple[bytes, str]:
    data = ("\n".join((header, *lines)) + "\n").encode()
    return data, hashlib.sha256(data).hexdigest()


type Switch = Mapping[str, Mapping[LevelClass, tuple[LevelDay, ...]]]


def settings(*states: str, sha256: str = "0" * 64) -> OwnPartSettings:
    return switched({state: {"advisory": ("first",)} for state in states}, sha256)


def switched(switch: Switch, sha256: str = "0" * 64) -> OwnPartSettings:
    """The committed settings with these days of these states switched on."""
    return own.CONFIG.own_part.model_copy(
        update={
            "state_level": switch,
            "levels_sha256": sha256,
            "a_changed": date(2027, 1, 20) if switch else None,
        }
    )


def test_the_file_is_read_as_written() -> None:
    data, sha256 = packed(*NORTH_DAKOTA, *OHIO)
    found = read(data, sha256)
    assert sorted(found) == ["nd", "oh"]
    assert found["oh"].missing == 0.07
    assert found["oh"].counts["advisory", "first"] == Counted(2700, 9000, 70)


@pytest.mark.parametrize(
    "bad",
    [
        "wv,advisory,all,1,2,1,0.00",
        "nm,advisory,all,1,2,1,0.00",
        "mo,advisory,all,1,2,1,0.00",
        "oh,cold,all,1,2,1,0.00",
        "oh,advisory,some,1,2,1,0.00",
        "oh,advisory,all,3,2,1,0.00",
        "oh,advisory,all,-1,2,1,0.00",
        "oh,advisory,all,1,2,1,0.9",
        "oh,advisory,all,1,2,1,0.90",
        "oh,advisory,all,1,2,1",
        OHIO[0],
        OHIO[0].replace("0.07", "0.08"),
    ],
)
def test_one_bad_line_and_nothing_of_the_file_is_used(bad: str) -> None:
    with pytest.raises(StateLevelError):
        read(*packed(*OHIO, bad))


def test_a_state_s_days_are_whole_and_the_bytes_are_the_pinned_ones() -> None:
    with pytest.raises(StateLevelError, match="not every kind of day"):
        read(*packed(*OHIO[:-1]))
    with pytest.raises(StateLevelError, match="are not all its days"):
        read(*packed(*OHIO[:-1], "oh,warning,later,219,300,4,0.07"))
    with pytest.raises(StateLevelError, match="header"):
        read(*packed(*OHIO, header=HEADER.replace("missing", "missed")))
    data, sha256 = packed(*OHIO)
    with pytest.raises(StateLevelError, match="not the pinned"):
        read(data + b"\n", sha256)
    broken = data + b"\xff"
    with pytest.raises(StateLevelError, match="does not read"):
        read(broken, hashlib.sha256(broken).hexdigest())
    with pytest.raises(StateLevelError, match="no level is served for 'mo'"):
        state_levels.postal("mo")


def test_a_file_that_can_t_be_used_is_one_loud_line_and_no_state(tmp_path: Path) -> None:
    said: list[str] = []
    data, sha256 = packed(*OHIO)
    assert state_levels.load(settings("oh", sha256=sha256), said.append, tmp_path) == {}
    assert len(said) == 1
    assert said[0].startswith(state_levels.OFF)
    state_levels.path_of(1, tmp_path).write_bytes(data)
    found = state_levels.load(settings("oh", sha256=sha256), said.append, tmp_path)
    assert list(found) == ["oh"]
    assert len(said) == 1
    # Of two states one has no line: neither is served.
    assert state_levels.load(settings("nd", "oh", sha256=sha256), said.append, tmp_path) == {}
    assert "no line for nd" in said[-1]
    # Off, nothing is read and nothing said.
    assert state_levels.load(settings(), said.append, tmp_path / "none") == {}
    assert len(said) == 2


def test_the_level_is_the_share_as_far_as_its_storms_carry_it() -> None:
    def odds(p: float) -> float:
        return math.log(p / (1 - p))

    counted = Counted(2700, 9000, 70)
    share = 0.3 / 0.93
    expected = odds(0.25) + 70 / 74 * (odds(share) - odds(0.25))
    assert odds(level_of(counted, 0.07, 0.25)) == pytest.approx(expected)
    # What the records miss adds a fifth of the share at the most.
    assert level_of(counted, 0.45, 0.25) == level_of(counted, 1 - 1 / 1.2, 0.25)
    assert level_of(counted, 0.0, 0.25) < level_of(counted, 0.07, 0.25)
    # No storm: the class level. Every day closed, or none: still no certainty.
    assert level_of(Counted(40, 100, 0), 0.0, 0.25) == pytest.approx(0.25)
    assert 0.9 < level_of(Counted(300, 300, 500), 0.0, 0.5) < 1
    assert 0 < level_of(Counted(0, 300, 500), 0.0, 0.5) < 0.1


def test_fewer_than_five_storms_say_nothing_and_few_later_days_take_them_all() -> None:
    ohio, dakota = (
        read(*packed(*lines))[state] for state, lines in (("oh", OHIO), ("nd", NORTH_DAKOTA))
    )
    assert level_on(dakota, "warning", "first", 0.5) is None
    assert level_on(dakota, "warning", "later", 0.5) is None
    first = level_on(ohio, "warning", "first", 0.5)
    assert first is not None
    assert first.level == level_of(Counted(980, 1700, 20), 0.07, 0.5)
    # Four storms' later days: the share of all its days, the file's line "all".
    later = level_on(ohio, "warning", "later", 0.5)
    assert later is not None
    assert later.level == level_of(Counted(1200, 2000, 20), 0.07, 0.5)
    assert later.days == 300
    own_later = level_on(ohio, "advisory", "later", 0.25)
    assert own_later is not None
    assert own_later.level == level_of(Counted(700, 1000, 30), 0.07, 0.25)


OHIO_ALL: Final[Switch] = {"oh": {"advisory": ("first", "later"), "warning": ("first", "later")}}
OHIO_FIRST: Final[Switch] = {"oh": {"advisory": ("first",)}}
WARNING_KINDS: Final = (
    WeatherClass.SNOW_WARNING,
    WeatherClass.ICE,
    WeatherClass.BLIZZARD,
    WeatherClass.LAKE_SNOW,
)
WEEKDAY, BREAK_DAY = date(2027, 1, 13), date(2026, 12, 29)


def built(
    world: own.World, switch: Switch, parts: Parts | None = None, lines: Sequence[str] = ()
) -> ServeModel:
    found = read(*packed(*(lines or (*NORTH_DAKOTA, *OHIO))))
    config = own.config_of() if parts is not None else own.CONFIG
    mine = config.own_part.model_copy(
        update={"state_level": switch, "levels_sha256": "0" * 64, "a_changed": date(2027, 1, 20)}
    )
    return serve.build_model(
        world.directory,
        world.committed,
        config.model_copy(update={"own_part": mine}),
        lambda _x, _y: None,
        anchor=world.anchor,
        own=parts,
        levels={state: found[state] for state in switch},
    )


def differs(world: own.World, model: ServeModel, day: date = WEEKDAY) -> set[tuple[str, str, bool]]:
    """The state, weather and kind (later or not) of every day that is served from other numbers
    than the committed model's."""
    found = set()
    for i, state in enumerate(world.state):
        for weather in WeatherClass:
            for after in (False, True):
                if serve.served_from(model, i, day, weather, after=after) is not model:
                    found.add((state, weather.name.lower(), after))
    return found


def test_the_committed_config_names_no_day_but_the_signed_ones() -> None:
    """Off, or the first days that the winters before said are better served so (docs/predict.md,
    "A state's own level"): Ohio's advisory days, and North Dakota's two classes."""
    committed = PredictConfig.load().own_part.state_level
    assert committed in ({}, {**OHIO_FIRST, "nd": {"advisory": ("first",), "warning": ("first",)}})


def test_off_no_level_is_read_and_the_model_is_the_one_without_it(world: own.World) -> None:
    config = PredictConfig.load()
    off = config.model_copy(update={"own_part": OwnPartSettings()})
    assert cli.own_levels(off) == {}
    model = built(world, {})
    assert own.same(model, world.plain)
    assert model.level_model is None
    assert model.level_note is None
    assert model.level_error is None


@pytest.mark.parametrize(
    ("switch", "days"),
    [
        (OHIO_FIRST, {("oh", "advisory", False)}),
        ({"oh": {"advisory": ("later",)}}, {("oh", "advisory", True)}),
        (
            {"oh": {"warning": ("first",)}},
            {("oh", kind.name.lower(), False) for kind in WARNING_KINDS},
        ),
        (
            {"oh": {"warning": ("later",)}, "nd": {"advisory": ("first",)}},
            {("nd", "advisory", False)}
            | {("oh", kind.name.lower(), True) for kind in WARNING_KINDS},
        ),
        # North Dakota's warnings had four storms: too few, so the class level stays.
        ({"nd": {"warning": ("first", "later")}}, set()),
    ],
)
def test_only_the_switched_days_are_served_from_the_state_s_own(
    world: own.World, switch: Switch, days: set[tuple[str, str, bool]]
) -> None:
    model = built(world, switch)
    assert model.level_error is None
    # The model every other day is served from is the one it was, Missouri's record in it.
    assert own.same(model, world.plain)
    assert model.alert_record == world.plain.alert_record
    assert differs(world, model) == days
    # A day in the winter break no record counts: nothing of it, as with Missouri's.
    assert {found for found in differs(world, model, BREAK_DAY) if found[0] != "mo"} == set()


def test_a_first_day_starts_from_the_state_s_share(world: own.World) -> None:
    model = built(world, OHIO_FIRST)
    of_level = model.level_model
    assert of_level is not None
    ohio, k = world.mine("oh"), SITUATION_POSITION["advisory"]
    before = world.plain.p[ohio, k]
    wanted = level_of(Counted(2700, 9000, 70), 0.07, float(before.mean()))
    assert np.unique(of_level.p[ohio, k]).tolist() == [pytest.approx(wanted, abs=0.0101)]
    assert model.level_note is not None
    assert f"oh advisory first days {100 * before.mean():.0f}% to {100 * wanted:.0f}%" in (
        model.level_note
    )
    # Its usual snow is solved again at the new level: the forecast's own check holds.
    assert of_level.adjust_check is not None
    assert not of_level.adjust_check.failing
    assert not np.array_equal(of_level.usual_snow[ohio, k], world.plain.usual_snow[ohio, k])
    # The rest of it is never served, and is the class's.
    others = [n for n in range(len(SITUATION_KEYS)) if n != k]
    assert np.array_equal(of_level.p[:, others], world.plain.p[:, others])
    assert own.same(of_level, world.plain, rows=~ohio)


NEAR_WARNING: Final = [line.replace("2700", "4300").replace("3400", "5000") for line in OHIO]
"""Ohio closing on so many first advisory days that they start near many of its warning days."""


def test_a_level_no_forecast_could_move_goes_back_until_one_can(
    world: own.World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """So near the district's warning day no usual snow fits: it would show the same chance for an
    inch of snow as for a foot. It goes back toward the class level, as little as it takes."""
    asked: list[Any] = []
    fit = serve._fit_levels

    def spied(*args: Any) -> int:
        asked.append(args)
        return fit(*args)

    with monkeypatch.context() as patch:
        patch.setattr(serve, "_fit_levels", spied)
        model = built(world, OHIO_FIRST, lines=NEAR_WARNING)
        patch.setattr(serve, "_fit_levels", lambda *_args: 0)
        whole = built(world, OHIO_FIRST, lines=NEAR_WARNING).level_model
    of_level = model.level_model
    assert of_level is not None
    assert whole is not None
    ohio, k = np.flatnonzero(world.mine("oh")), SITUATION_POSITION["advisory"]
    stuck = np.isnan(whole.usual_snow[ohio, k])
    assert 0 < stuck.sum() < len(ohio)
    assert np.isfinite(world.plain.usual_snow[ohio, k]).all()
    assert np.isfinite(of_level.usual_snow[ohio, k]).all()
    # Every other district keeps the state's level; these are under it and over the class's.
    assert np.array_equal(of_level.p[ohio[~stuck], k], whole.p[ohio[~stuck], k])
    assert (of_level.p[ohio[stuck], k] < whole.p[ohio[stuck], k]).all()
    assert (of_level.p[ohio[stuck], k] > world.plain.p[ohio[stuck], k]).all()
    assert model.level_note is not None
    assert f"; {stuck.sum()} of them start nearer the class level" in model.level_note
    assert model.level_note.endswith("; 0 keep it whatever the forecast")
    # One point more and none fits: no district gives up more of the state's level than it must.
    anchor, plain, _, _, places, zones, grid, recorded = asked[0]
    rows = ohio[stuck]
    more = np.array(plain.p[rows], copy=True)
    more[:, k] = of_level.p[rows, k] + 0.01
    one_more = serve._solve_usual(
        anchor, more, [places[i] for i in rows], [zones[i] for i in rows], grid, None,
        recorded[rows],
    )  # fmt: skip
    assert np.isnan(one_more.usual[:, k]).all()
    # The why names the number that is served.
    for i in rows.tolist():
        cell = of_level.alert_record[i][int(WeatherClass.ADVISORY), False]
        assert cell.p == of_level.p[i, k] == pytest.approx(cell.level)
        assert cell.closed == pytest.approx(cell.level * cell.days)


def test_a_district_s_own_part_never_takes_the_forecast_out_of_its_days(world: own.World) -> None:
    parts = own.parts_for(world)
    model = built(world, OHIO_FIRST, parts, lines=NEAR_WARNING)
    assert model.part_error is None
    of_level = model.level_model
    assert of_level is not None
    assert of_level.plain is not None
    for with_part, without in ((model, model.plain), (of_level, of_level.plain)):
        assert without is not None
        assert not (np.isfinite(without.usual_snow) & np.isnan(with_part.usual_snow)).any()
    # A raise that would do so is none; the same district keeps its raise where it does no harm.
    k = SITUATION_POSITION["advisory"]
    raised = world.mine("oh") & (np.nan_to_num(parts.t) > 0)
    none = raised & (of_level.p[:, k] == of_level.plain.p[:, k])
    kept, none = raised & ~none, none & (np.nan_to_num(parts.t) > 0.5)
    assert none.any()
    assert kept.any()
    assert (of_level.p[kept, k] > of_level.plain.p[kept, k]).all()
    assert model.plain is not None
    assert (model.p[none, k] > model.plain.p[none, k]).any()


@pytest.mark.parametrize("warned", [False, True])
def test_an_advisory_day_stays_under_the_district_s_own_warning_day(
    world: own.World, monkeypatch: pytest.MonkeyPatch, warned: bool
) -> None:
    """By the state's share its first advisory days would start over many of its warning days.
    They stop at those, and then go under them until the forecast can move the day."""
    first, storms = (4400, 700) if warned else (4950, 980)
    lines = [line.replace("2700", str(first)).replace("3400", str(first + 700)) for line in OHIO]
    lines = [
        line.replace("980,", f"{storms},").replace("1200,", f"{storms + 220},") for line in lines
    ]
    switch: Switch = (
        {"oh": {"advisory": ("first",), "warning": ("first",)}} if warned else OHIO_FIRST
    )
    ohio, k = world.mine("oh"), SITUATION_POSITION["advisory"]
    of_level = built(world, switch, lines=lines).level_model
    assert of_level is not None
    warning = of_level.p[ohio, SITUATION_POSITION["ice"]]
    assert (of_level.p[ohio, k] < warning).all()
    assert np.isfinite(of_level.usual_snow[ohio, k]).all()
    monkeypatch.setattr(serve, "_fit_levels", lambda *_args: 0)
    before = built(world, switch, lines=lines).level_model
    assert before is not None
    assert (before.p[ohio, k] <= warning).all()
    assert (before.p[ohio, k] == warning).any()


def test_the_warnings_are_one_class(world: own.World) -> None:
    model = built(world, {"oh": {"warning": ("first",)}})
    assert model.level_model is not None
    ohio = np.flatnonzero(world.mine("oh"))
    chances = {
        round(served_level(model, int(i), weather, after=False), 6)
        for i in ohio
        for weather in WARNING_KINDS
    }
    assert len(chances) == 1


@pytest.mark.parametrize("way", ["on", "off"])
def test_a_level_switched_on_or_off_is_no_change_in_the_weather(world: own.World, way: str) -> None:
    """The first file with a state's own level says of no day that it was another chance before,
    and of no other state that its class level moved: their days still say so on more snow."""
    of_level = built(world, OHIO_FIRST)
    one, two = (world.plain, of_level) if way == "on" else (of_level, world.plain)
    size = len(world.state)
    classes = np.full((size, 1), int(WeatherClass.ADVISORY), dtype=np.int64)

    def made(of: ServeModel, last: PredictionsFile | None, hour: int) -> PredictionsFile:
        return serve.forecast_file(
            of,
            classes,
            [WEEKDAY],
            datetime(2027, 1, 12, hour, tzinfo=UTC),
            closed_on=lambda _day: frozenset(),
            last=last,
            standing=("a" if of is one else "b") * 12,
        )

    first = made(one, None, 21)
    second = made(two, first, 22)
    changed = 0
    for i, (then, now) in enumerate(zip(first.districts, second.districts, strict=True)):
        a, b = then.days[0], now.days[0]
        assert isinstance(a, Forecast)
        assert isinstance(b, Forecast)
        assert (a.p_no_school != b.p_no_school) == (world.state[i] == "oh")
        changed += a.p_no_school != b.p_no_school
        assert b.previous is None
    assert changed == world.mine("oh").sum() > 0
    _, bases = serve._previous(first)
    assert bases
    none = {WEEKDAY: frozenset[int]()}
    assert serve._class_moves(two, classes, [WEEKDAY], none, bases) == {"advisory": False}
    index, day = next(key for key in bases if world.state[key[0]] == "nd")
    other = {**bases, (index, day): ("advisory", bases[index, day][1] + 1)}
    assert serve._class_moves(two, classes, [WEEKDAY], none, other) == {"advisory": True}


@pytest.mark.parametrize("switch", ["on", "off"])
@pytest.mark.parametrize("way", ["up", "down"])
@pytest.mark.parametrize("with_parts", [False, True])
def test_a_new_alert_says_what_the_chance_was_on_a_state_s_own_level_too(
    world: own.World, with_parts: bool, way: str, switch: str
) -> None:
    """Ohio's advisory days start from its own level and its warning days from the class's. When
    the advisory becomes a storm warning (or the other way), the alert is what changed, so the
    day says what its chance was, as it does in every other state; also in the first file after
    the level was switched off."""
    parts = own.parts_for(world) if with_parts else None
    model = built(world, OHIO_FIRST, parts)
    next_ = model if switch == "on" else built(world, {}, parts)
    size = len(world.state)
    one, two = WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING
    if way == "down":
        one, two = two, one
    stamp = "a" * 12 if next_ is model else "b" * 12
    first = own.storm_file(model, [one] * size, 5.0)
    second = own.storm_file(next_, [two] * size, 5.0, first, hour=22, standing=stamp)
    said = 0
    for i, (a, b) in enumerate(zip(own.days_of(first), own.days_of(second), strict=True)):
        if world.state[i] == "oh" and a.p_no_school != b.p_no_school:
            assert b.previous is not None
            assert b.previous.p_no_school == a.p_no_school
            said += 1
    assert said > 50
    # Missouri's record keeps its rule: onto it or off it is another method.
    ice = own.storm_file(next_, [WeatherClass.ICE] * size, 5.0, first, hour=22, standing=stamp)
    plain = own.storm_file(
        world.plain, [WeatherClass.ICE] * size, 5.0,
        own.storm_file(world.plain, [one] * size, 5.0), hour=22,
    )  # fmt: skip
    pairs = zip(own.days_of(ice), own.days_of(plain), strict=True)
    mine = [(a, b) for i, (a, b) in enumerate(pairs) if world.state[i] == "mo"]
    assert [a.previous is None for a, _ in mine] == [b.previous is None for _, b in mine]


@pytest.mark.parametrize(
    ("weather", "named"),
    [
        (WeatherClass.SNOW_WARNING, {"alert": "winter_storm_warning"}),
        (WeatherClass.ICE, {"alert": "ice_storm_warning"}),
        (WeatherClass.BLIZZARD, {"alert": "blizzard_warning"}),
        (WeatherClass.LAKE_SNOW, {"weather": "lake_snow"}),
    ],
)
def test_every_kind_of_warning_day_names_the_state_s_own_records(
    world: own.World, weather: WeatherClass, named: dict[str, str]
) -> None:
    of_level = built(world, {"oh": {"warning": ("first",)}})
    size = len(world.state)
    file = serve.forecast_file(
        of_level,
        np.full((size, 1), int(weather), dtype=np.int64),
        [WEEKDAY],
        datetime(2027, 1, 12, 21, tzinfo=UTC),
        closed_on=lambda _day: frozenset(),
        last=None,
    )
    for i in np.flatnonzero(world.mine("oh")).tolist():
        day = file.districts[i].days[0]
        assert isinstance(day, Forecast)
        points = round(100 * served_level(of_level, i, weather, after=False))
        assert day.why.base == StateRecordBase.model_validate(
            {"kind": "state_record", "points": points, "state": "OH", **named}
        )


def test_the_forecast_moves_a_first_day_and_no_later_one(world: own.World) -> None:
    """A first warning day at the state's level goes with the snow as any warning day does; a
    later one stands at the record's number, as Missouri's."""
    of_level = built(world, {"oh": {"warning": ("first", "later")}})
    size = len(world.state)
    classes = np.full((size, 1), int(WeatherClass.SNOW_WARNING), dtype=np.int64)
    ohio = np.flatnonzero(world.mine("oh")).tolist()
    late = frozenset(ohio[::2])

    def made(of: ServeModel, snow: float, code: int) -> list[float]:
        said = DistrictForecast(
            code=code,
            snow_low=snow,
            snow_high=snow,
            ice=0.0,
            ice_low=0.0,
            ice_high=0.0,
            feels=25,
            snow=snow,
            snow_commute=snow / 2,
            snow_bus=snow / 2,
        )
        file = serve.forecast_file(
            of,
            classes,
            [WEEKDAY],
            datetime(2027, 1, 12, 21, tzinfo=UTC),
            closed_on=lambda _day: late,
            last=None,
            forecasts=Forecasts({WEEKDAY: dict.fromkeys(range(size), said)}),
            adjust=True,
        )
        days = [entry.days[0] for entry in file.districts]
        return [day.p_no_school for day in days if isinstance(day, Forecast)]

    little, much = made(of_level, 0.5, 1), made(of_level, 14.0, 7)
    assert len(little) == len(much) == size
    for i in ohio:
        if i in late:
            stands = served_level(of_level, i, WeatherClass.SNOW_WARNING, after=True)
            assert little[i] == much[i] == round(stands, 2)
        else:
            assert little[i] < much[i]
    # The other states' days are what they are without it, on either forecast.
    plain = made(world.plain, 14.0, 7)
    assert [much[i] for i in range(size) if i not in ohio] == [
        plain[i] for i in range(size) if i not in ohio
    ]


def served_level(model: ServeModel, i: int, weather: WeatherClass, *, after: bool) -> float:
    """The chance a district's day starts from before the forecast, as :func:`serve.day_call`
    looks it up."""
    serving = serve.served_from(model, i, WEEKDAY, weather, after=after)
    cell = serving.alert_record.get(i, {}).get((int(weather), after))
    if cell is not None:
        return cell.p
    return float(serving.p[i, SITUATION_POSITION[Situation.of(weather, after).key]])


def test_a_district_that_would_close_too_often_keeps_the_class_s_level(world: own.World) -> None:
    """Half its advisory days and most of its warning days without school are over 6.0 days a
    winter for a district with many storms. It alone has none of its state's levels: every other
    district of the state keeps them."""
    many = tuple(
        line.replace("2700", "4500").replace("3400", "5200").replace("980,", "1500,")
        .replace("1200,", "1720,")
        for line in OHIO
    )  # fmt: skip
    model = built(world, OHIO_ALL, lines=many)
    assert model.level_error is None
    assert model.level_model is not None
    ohio = set(np.flatnonzero(world.mine("oh")).tolist())
    own_level = {
        i
        for i in ohio
        if serve.served_from(model, i, WEEKDAY, WeatherClass.ADVISORY, after=False) is not model
    }
    kept = ohio - own_level
    assert 0 < len(kept) < len(ohio) / 2
    assert model.level_note is not None
    assert f"{len(own_level)} districts, " in model.level_note
    assert model.level_note.endswith(
        f"; {len(kept)} more keep the class level for the most days a winter"
    )
    check = model.level_model.adjust_check
    assert check is not None
    assert check.level is not None
    assert check.days is not None
    most = world.anchor.settings.plausibility.district_max
    levels = np.nansum(check.level * check.days, axis=1)
    assert (levels[sorted(own_level)] <= most + 1e-9).all()
    # Those that keep the class's have the most days, and every chance of theirs is the committed.
    a_winter = np.nansum(check.days, axis=1)
    assert a_winter[sorted(kept)].mean() > a_winter[sorted(own_level)].mean()
    assert own.same(model.level_model, world.plain, sorted(kept))
    assert own.same(model, world.plain)


def at_limit(world: own.World, more: float) -> own.World:
    """The world with the national limit of advisory and warning closures this much over what
    comes to them with Missouri's record."""
    check, settings = world.plain.record_check, world.anchor.settings
    assert check is not None
    rules = dataclasses.replace(
        settings.plausibility,
        advisory_warning_mean=check.summary["advisory_warning_mean"] + more,
    )
    settings = dataclasses.replace(settings, plausibility=rules)
    return dataclasses.replace(world, anchor=dataclasses.replace(world.anchor, settings=settings))


def test_a_national_limit_never_drops_a_state_s_own_level_or_a_district_s_part(
    world: own.World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The class levels leave room for them under the limit (docs/predict.md, "Room under the
    national limits"); without that room one clause takes every state's own level away."""
    near = at_limit(world, 0.02)
    parts = own.parts_for(world)
    model = built(near, OHIO_FIRST, parts)
    assert (model.level_error, model.part_error) == (None, None)
    assert model.level_model is not None
    assert model.level_model.plain is not None
    assert model.plain is not None
    assert len(model.alert_record) == int(world.mine("mo").sum())
    limit = near.anchor.settings.plausibility.advisory_warning_mean
    for each in (model, model.plain, model.level_model, model.level_model.plain):
        assert each.adjust_check is not None
        assert each.adjust_check.failing == ()
        assert each.adjust_check.held_back == 0
        assert each.adjust_check.summary["advisory_warning_mean"] <= limit
    monkeypatch.setattr(serve, "_levels_at_most", lambda *_args: {})
    without = built(near, OHIO_FIRST, parts)
    assert without.level_error is not None
    assert "advisory_warning_mean" in without.level_error
    assert without.level_model is None


def test_a_state_s_own_level_there_is_no_room_for_never_takes_a_record_s_room(
    world: own.World,
) -> None:
    """Where no class level can make room for both, Missouri's record keeps its own."""
    model = built(at_limit(world, 0.0), OHIO_FIRST)
    assert model.level_error is not None
    assert model.level_model is None
    assert len(model.alert_record) == int(world.mine("mo").sum())
    assert model.adjust_check is not None
    assert (model.adjust_check.failing, model.adjust_check.held_back) == ((), 0)


@pytest.mark.parametrize("name", ["failing_clauses", "_hold_usual", "_own_levels"])
def test_a_level_that_fails_a_check_leaves_every_state_as_it_was(
    world: own.World, monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    real = getattr(serve, name)
    inside: list[bool] = []

    def planted(*args: object, **more: object) -> object:
        if not inside or name == "_own_levels":
            return real(*args, **more) if name != "_own_levels" else 1 / 0
        if name == "failing_clauses":
            return ("advisory_mean",)
        return dataclasses.replace(real(*args, **more), failing=("planted",))

    levels = serve._with_levels

    def with_levels(*args: Any) -> object:
        inside.append(True)
        try:
            return levels(*args)
        finally:
            inside.clear()

    monkeypatch.setattr(serve, name, planted)
    monkeypatch.setattr(serve, "_with_levels", with_levels)
    model = built(world, OHIO_FIRST)
    assert model.level_error is not None
    assert model.level_model is None
    assert own.same(model, world.plain)
    assert model.alert_record == world.plain.alert_record  # Missouri keeps its record


def test_a_district_s_own_part_starts_from_its_state_s_level(world: own.World) -> None:
    parts = own.parts_for(world)
    alone, model = built(world, OHIO_FIRST), built(world, OHIO_FIRST, parts)
    assert model.part_error is None
    assert alone.level_model is not None
    assert model.level_model is not None
    assert model.level_model.plain is not None
    assert own.same(model.level_model.plain, alone.level_model)
    # Every other day has the part it has without the switch.
    without = world.build(parts, own.config_of())
    assert own.same(model, without)
    mine = world.mine("oh") & np.isfinite(parts.t) & ~parts.charter
    k = SITUATION_POSITION["advisory"]
    change = model.level_model.p_rate[mine, k] - alone.level_model.p[mine, k]
    assert abs(float(change.mean())) <= 0.001
    assert float(np.abs(change).max()) > 0.01


def test_the_standing_file_says_the_part_s_points_on_the_state_s_own_level(
    world: own.World,
) -> None:
    parts = own.parts_for(world)
    alone = built(world, OHIO_FIRST)
    assert alone.steps is not None
    assert world.plain.steps is not None  # a level of its own is no district's part
    assert alone.steps.file.to_json_bytes() == world.plain.steps.file.to_json_bytes()
    model = built(world, OHIO_FIRST, parts)
    assert model.steps is not None
    assert model.level_model is not None
    assert model.level_model.plain is not None
    assert own.problems_of(world, model.steps) == []
    history = {row[0]: row for row in model.steps.file.history}
    k = SITUATION_POSITION["advisory"]
    change = np.round(100 * (model.level_model.p - model.level_model.plain.p)).astype(int)[:, k]
    ohio = np.flatnonzero(world.mine("oh")).tolist()
    assert [history.get(i, (i, 0))[1] for i in ohio] == change[ohio].tolist()
    assert change[ohio].any()


def test_a_state_s_smaller_strength_is_for_the_days_whose_level_is_off(world: own.World) -> None:
    """North Dakota's raise is cut to a third while its level is too high: its first advisory days
    start from its own level here and take it whole, its later ones and its warnings do not."""
    parts = own.parts_for(world)
    model = built(world, {"nd": {"advisory": ("first",)}}, parts)
    assert model.level_model is not None
    assert model.level_model.plain is not None
    dakota = world.mine("nd") & np.isfinite(parts.t) & ~parts.charter

    def spread(of: ServeModel, key: str) -> float:
        assert of.plain is not None
        k = SITUATION_POSITION[key]
        after, before = of.p_rate[dakota, k], of.plain.p[dakota, k]
        odds = np.log(after / (1 - after)) - np.log(before / (1 - before))
        return float(odds.max() - odds.min())

    whole, third = spread(model.level_model, "advisory"), spread(model, "advisory")
    assert third == pytest.approx(0.33 * whole, rel=0.1)
    assert spread(model, "advisory_after") == pytest.approx(third, rel=0.1)


def test_parts_that_fail_on_the_state_s_own_levels_are_in_nowhere(
    world: own.World, monkeypatch: pytest.MonkeyPatch
) -> None:
    real, calls = serve._with_parts, []

    def second_fails(*args: Any) -> object:
        calls.append(1)
        if len(calls) == 2:
            raise ValueError("planted")
        return real(*args)

    monkeypatch.setattr(serve, "_with_parts", second_fails)
    parts = own.parts_for(world)
    model = built(world, OHIO_FIRST, parts)
    assert len(calls) == 2
    assert model.part_error == "ValueError: planted"
    assert model.plain is None
    assert own.same(model, world.plain)
    assert model.level_model is not None  # the state's own level is its own switch
    assert model.level_model.plain is None


def test_what_c_reads_has_no_state_s_own_level() -> None:
    """The states' records are an argument of the pass's own build alone, as the part is: the A
    that C reads (:func:`snowlight.predict.serve.with_earlier`) is never given them."""
    given: list[str] = []
    for path in sorted(Path(inspect.getfile(serve)).parent.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and any(k.arg == "levels" for k in node.keywords):
                named = node.func
                name = named.attr if isinstance(named, ast.Attribute) else ""
                given.append(f"{path.name}:{named.id if isinstance(named, ast.Name) else name}")
    models = {"build_model", "serving_model", "with_earlier", "Pass"}
    assert sorted(g for g in given if g.split(":")[1] in models) == [
        "cli.py:Pass",
        "cli.py:serving_model",
        "drill.py:Pass",
        "drill.py:Pass",
        "learn.py:build_model",
    ]


# --- a whole story ----------------------------------------------------------------------------

STORY: Final[Switch] = {
    "oh": {"advisory": ("first",), "warning": ("first",)},
    "nd": {"warning": ("first",)},
}
DAKOTA_WARNINGS: Final = (
    "nd,warning,all,120,300,30,0.14",
    "nd,warning,first,80,250,30,0.14",
    "nd,warning,later,40,50,9,0.14",
)
type Files = list[tuple[dict[str, Any], dict[str, Any]]]


@dataclasses.dataclass(frozen=True)
class Told:
    """The drill's scripted storm with every switch off and with :data:`STORY`."""

    runs: tuple[drill.StoryRun, drill.StoryRun]
    frozen: tuple[Path, Path]

    def files(self) -> Files:
        one, two = (dict(run.host.uploads()) for run in self.runs)
        assert set(one) == set(two)
        return [(json.loads(one[at]), json.loads(two[at])) for at in sorted(one)]


@pytest.fixture(scope="module")
def told(tmp_path_factory: pytest.TempPathFactory) -> Told:
    committed, exposed = artifact.load(), exposure.load()
    data, sha256 = packed(*NORTH_DAKOTA[:3], *DAKOTA_WARNINGS, *OHIO)
    root = tmp_path_factory.mktemp("levels")
    state_levels.path_of(1, root).write_bytes(data)
    runs: list[drill.StoryRun] = []
    kept: list[Path] = []
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(own_part, "FOLDER", root)
        own.both_arms(patch)
        # The story reads no forecast for the switched states' storms: here every arm has a chance.
        patch.setattr(frozen, "_arm_values", lambda *_: [0.5, 0.5])
        for switch in ({}, STORY):
            temp = tmp_path_factory.mktemp("story")
            (temp / "labels").mkdir()
            config = own.CONFIG.model_copy(update={"own_part": switched(switch, sha256)})
            run = drill.story_drill(
                config, committed, exposed, temp / "labels", temp / "frozen", trial_mode="served"
            )
            assert not run.dark
            runs.append(run)
            kept.append(temp / "frozen")
    return Told((runs[0], runs[1]), (kept[0], kept[1]))


def test_only_the_storm_days_of_the_switched_states_change(told: Told) -> None:
    off, on = told.runs
    assert any("state levels: 8 districts" in line for line in on.out)
    assert not any("state levels" in line for line in off.out + off.err)
    states = [str(state_of_leaid(leaid)) for leaid in on.world.leaids]
    changed: set[str] = set()
    same = moved = 0
    for before, after in told.files():
        for key in set(before) - {"districts", "standing", "schools", "generated_at"}:
            assert before[key] == after[key], key
        pairs = zip(states, before["districts"], after["districts"], strict=True)
        for state, one, two in pairs:
            for a, b in zip(one["days"], two["days"], strict=True):
                if json.dumps(a) == json.dumps(b):
                    same += 1
                    continue
                assert state == "ND"  # the story's storm in a switched state: a blizzard
                base = b["why"]["base"]
                changed.add(str(base.get("alert") or base.get("weather")))
                assert base["kind"] == "state_record"
                assert base["state"] == state
                assert not base.get("after")
                assert a["why"]["base"]["kind"] != "state_record"
                moved += a["p_no_school"] != b["p_no_school"]
    assert same > 1000
    assert changed == {"blizzard_warning"}
    assert moved > 0


def test_the_frozen_record_keeps_that_day_s_chance_and_no_shadow_arm(told: Told) -> None:
    """The shadow arms stand on the class's levels, so a day from its state's own has none."""
    off, on = ([row for row in own.rows_of(folder) if "l" in row] for folder in told.frozen)
    assert len(off) == len(on) > 0
    changed = arms = 0
    for before, after in zip(off, on, strict=True):
        if before == after:
            continue
        arms += bool((before.get("v") or {}).get("bt"))
        changed += 1
        assert str(state_of_leaid(after["l"])) == "ND"
        assert before["pr"] != after["pr"]
        assert not (after.get("v") or {}).get("bt")
    assert changed > 0
    assert arms > 0


def test_c_and_every_other_public_file_are_the_same(told: Told) -> None:
    logs = [{(at, key): data for at, key, data in run.host.log} for run in told.runs]
    held = ("latest.json", "/parts/", "/standing/", "trial-pass.json")
    others = [{k: v for k, v in log.items() if not any(n in k[1] for n in held)} for log in logs]
    assert others[0]
    assert others[0] == others[1]
    trials = [
        [json.loads(data) for (_, key), data in sorted(log.items()) if key.endswith(held[3])]
        for log in logs
    ]
    assert len(trials[0]) == len(trials[1]) > 0
    for one, two in zip(*trials, strict=True):
        assert {k: v for k, v in one.items() if k != "districts"} == {
            k: v for k, v in two.items() if k != "districts"
        }
        for a, b in zip(one.get("districts", ()), two.get("districts", ()), strict=True):
            assert [a[0], *a[2:]] == [b[0], *b[2:]]  # [district, A as published, C, ...]


def test_the_day_names_its_state_and_no_other_kind_of_day() -> None:
    day = StateRecordBase(kind="state_record", points=35, state="OH", weather="advisory")
    assert day.state == "OH"
    lake = {"kind": "state_record", "points": 35, "weather": "lake_snow"}
    assert StateRecordBase.model_validate({**lake, "state": "OH"}).weather == "lake_snow"
    with pytest.raises(ValueError, match="advisory or cold days"):
        StateRecordBase.model_validate({**lake, "state": "MO"})
    for wrong in (
        {},
        {"weather": "advisory", "borrowed": True},
        {"alert": "winter_storm_warning", "floor": "day_after"},
    ):
        with pytest.raises(ValueError, match="only Missouri's records"):
            StateRecordBase.model_validate(
                {"kind": "state_record", "points": 35, "state": "OH", **wrong}
            )

"""A state's own level of its alert days (docs/predict.md, "A state's own level"): the file, the
arithmetic, and what the switch moves. Every count here is made up."""

import hashlib
import math
from datetime import date
from pathlib import Path
from typing import Final

import numpy as np
import pytest

from predict import test_own_serve as own
from snowlight.predict import cli, serve, state_levels
from snowlight.predict.anchor import failing as clauses_failing
from snowlight.predict.artifact import SITUATION_KEYS
from snowlight.predict.config import OwnPartSettings, PredictConfig
from snowlight.predict.own_part import Parts
from snowlight.predict.serve import SITUATION_POSITION, ServeModel
from snowlight.predict.situations import WeatherClass
from snowlight.predict.state_levels import Counted, StateLevelError, level_of, levels_of, read
from snowlight.schemas.predictions import StateRecordBase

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


def settings(*states: str, sha256: str = "0" * 64) -> OwnPartSettings:
    return OwnPartSettings(
        state_level=states, levels_sha256=sha256, a_changed=date(2027, 1, 20) if states else None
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
    assert levels_of(dakota, "warning", 0.5) is None
    first, later = levels_of(ohio, "warning", 0.5) or (None, None)
    assert first is not None
    assert later is not None
    assert first.level == level_of(Counted(980, 1700, 20), 0.07, 0.5)
    assert later.level == level_of(Counted(1200, 2000, 20), 0.07, 0.5)
    assert later.days == 300
    own_later = levels_of(ohio, "advisory", 0.25)
    assert own_later is not None
    assert own_later[1].level == level_of(Counted(700, 1000, 30), 0.07, 0.25)


def built(world: own.World, *states: str, parts: Parts | None = None) -> ServeModel:
    found = read(*packed(*NORTH_DAKOTA, *OHIO))
    config = own.config_of() if parts is not None else own.CONFIG
    switched = config.own_part.model_copy(
        update={"state_level": states, "levels_sha256": "0" * 64, "a_changed": date(2027, 1, 20)}
    )
    return serve.build_model(
        world.directory,
        world.committed,
        config.model_copy(update={"own_part": switched}),
        lambda _x, _y: None,
        anchor=world.anchor,
        own=parts,
        levels={state: found[state] for state in states},
    )


def test_off_as_committed() -> None:
    config = PredictConfig.load()
    assert config.own_part.state_level == ()
    assert cli.own_levels(config) == {}


def test_only_the_switched_state_starts_from_its_own_records(world: own.World) -> None:
    model = built(world, "oh")
    assert model.level_error is None
    ohio = world.mine("oh")
    assert own.same(model, world.plain, rows=~ohio)
    for i, mine in world.plain.alert_record.items():
        assert model.alert_record[i] == mine  # Missouri's record, to the bit
    kept = [k for k, key in enumerate(SITUATION_KEYS) if key in {"cold", "none", "ice"}]
    assert own.same(model, world.plain, rows=ohio, columns=kept)
    level = float(world.plain.p[ohio, SITUATION_POSITION["advisory"]].mean())
    wanted = level_of(Counted(2700, 9000, 70), 0.07, level)
    first = model.p[ohio, SITUATION_POSITION["advisory"]]
    assert np.unique(first).tolist() == [pytest.approx(round(wanted, 2), abs=0.0101)]
    assert model.p[ohio, SITUATION_POSITION["advisory_after"]].min() > first.max()
    for i in np.flatnonzero(ohio).tolist():
        level_ = model.alert_record[i][int(WeatherClass.SNOW_WARNING), False]
        assert level_.state == "OH"
        assert not level_.counted
    # With no state in, it is the model it was.
    assert own.same(built(world), world.plain)


def test_a_state_with_too_few_warning_storms_keeps_the_class_level_there(world: own.World) -> None:
    model = built(world, "nd")
    assert model.level_error is None
    dakota = world.mine("nd")
    warning = [SITUATION_POSITION["snow_warning"]]
    assert np.array_equal(model.p[dakota][:, warning], world.plain.p[dakota][:, warning])
    before = world.plain.p[dakota, SITUATION_POSITION["advisory"]]
    assert (model.p[dakota, SITUATION_POSITION["advisory"]] < before - 0.1).all()


def test_a_state_that_would_close_too_often_is_not_served(world: own.World) -> None:
    """Half its advisory days without school is over 6.0 days a winter for a district with many."""
    many = tuple(line.replace("2700", "5000").replace("3400", "5700") for line in OHIO)
    found = read(*packed(*many))
    model = serve.build_model(
        world.directory,
        world.committed,
        own.CONFIG,
        lambda _x, _y: None,
        anchor=world.anchor,
        levels=found,
    )
    assert model.level_error is not None
    assert "district_max" in model.level_error
    assert own.same(model, world.plain)


def test_a_level_that_fails_a_national_check_leaves_every_state_as_it_was(
    world: own.World, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = clauses_failing
    calls: list[int] = []

    def failing(*args: object) -> tuple[str, ...]:
        calls.append(1)
        return ("advisory_mean",) if len(calls) == 1 else real(*args)  # type: ignore[arg-type]

    monkeypatch.setattr(serve, "failing_clauses", failing)
    model = built(world, "oh")
    assert model.level_error is not None
    assert "advisory_mean" in model.level_error
    assert own.same(model, world.plain)
    assert model.alert_record == world.plain.alert_record  # Missouri keeps its record


def test_a_district_s_own_part_starts_from_its_state_s_level(world: own.World) -> None:
    parts = own.parts_for(world)
    alone, model = built(world, "oh"), built(world, "oh", parts=parts)
    assert model.part_error is None
    assert model.plain is not None
    assert own.same(model.plain, alone)
    mine = world.mine("oh") & np.isfinite(parts.t) & ~parts.charter
    for key in ("advisory", "advisory_after", "snow_warning", "ice"):
        k = SITUATION_POSITION[key]
        change = model.p_rate[mine, k] - alone.p[mine, k]
        assert abs(float(change.mean())) <= 0.001
        assert float(np.abs(change).max()) > 0.01


def test_the_strength_of_a_state_counts_whole_only_where_its_level_is_in(
    world: own.World, monkeypatch: pytest.MonkeyPatch
) -> None:
    """North Dakota's raise is cut to a third while its level is too high: also where its level
    was asked for and could not be used."""
    parts = own.parts_for(world)
    dakota = world.mine("nd") & np.isfinite(parts.t)
    k = SITUATION_POSITION["ice"]

    def most(model: ServeModel) -> float:
        assert model.plain is not None
        return float(np.abs(model.p_rate[dakota, k] - model.plain.p[dakota, k]).max())

    whole = most(built(world, "nd", parts=parts))
    monkeypatch.setattr(
        serve,
        "_own_levels",
        lambda *_args: (_ for _ in ()).throw(StateLevelError("planted")),
    )
    without = built(world, "nd", parts=parts)
    assert without.level_error == "planted"
    assert most(without) < whole / 2


def test_the_day_names_its_state_and_no_other_kind_of_day() -> None:
    day = StateRecordBase(kind="state_record", points=35, state="OH", weather="advisory")
    assert day.state == "OH"
    for wrong in (
        {},
        {"weather": "advisory", "borrowed": True},
        {"alert": "winter_storm_warning", "floor": "day_after"},
    ):
        with pytest.raises(ValueError, match="only Missouri's records"):
            StateRecordBase.model_validate(
                {"kind": "state_record", "points": 35, "state": "OH", **wrong}
            )

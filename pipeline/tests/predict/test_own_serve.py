"""Each district's own history in what a pass serves (docs/predict.md, "Each district's own
history"): the levels with the part in them, the day a district had no school, the checks that
take the part out, what stays byte for byte, and what the frozen record keeps for the fits.

The parts here are made up, on the made-up points of the drill or of a small directory; no real
record is in this file."""

import dataclasses
import gzip
import hashlib
import json
import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Final

import numpy as np
import numpy.typing as npt
import pytest

from snowlight.competitor import fair
from snowlight.directory.points import decode, encode
from snowlight.live.publishers import PublishError
from snowlight.predict import (
    anchor_labels,
    artifact,
    cli,
    drill,
    exposure,
    frozen,
    learn,
    live_switch,
    own_part,
    serve,
    standing,
    trial_serve,
)
from snowlight.predict.anchor import Grid
from snowlight.predict.config import OwnPartSettings, OwnStrength, PredictConfig
from snowlight.predict.exposure import CLASSES
from snowlight.predict.forecast_values import DistrictForecast, Forecasts
from snowlight.predict.geography import state_of_leaid
from snowlight.predict.outlook import OutlookMode
from snowlight.predict.publish import Mode, State
from snowlight.predict.serve import (
    OWN_COLUMNS,
    SITUATION_POSITION,
    DeployedDirectory,
    ServeModel,
    served_from,
)
from snowlight.predict.situations import SITUATIONS, Situation, WeatherClass
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.predictions import Forecast, PredictionsFile
from snowlight.schemas.standing import StandingFile

CONFIG: Final = PredictConfig.load()
NO_PART: Final = ("sc", "tx", "ga", "fl", "ca")
"""States of the small world whose districts have no part: with them its average district has
few alert days, as the nation's, so the national checks pass on it."""
STATES: Final = ("mo", "oh", "nd", *NO_PART)
PER_STATE: Final = 70
NO_FILE: Final = "0" * 64
MORNING: Final = date(2027, 1, 13)
ADVISORY, AFTER = SITUATION_POSITION["advisory"], SITUATION_POSITION["advisory_after"]


def config_of(  # noqa: PLR0913 - the block's values
    serve_: float = 1.0,
    up: float = 1.0,
    down: float = 1.0,
    warnings: float = 1.0,
    *,
    sha256: str = NO_FILE,
    up_by: Mapping[str, float] | None = None,
) -> PredictConfig:
    """The committed settings with the part switched on."""
    own = OwnPartSettings(
        serve=serve_,
        up=OwnStrength(default=up, states=dict(up_by or {})),
        down=OwnStrength(default=down),
        warnings=OwnStrength(default=warnings),
        sha256=sha256,
        a_changed=date(2027, 1, 3),
    )
    return CONFIG.model_copy(update={"own_part": own})


# --- the levels -------------------------------------------------------------------------------


@dataclass(frozen=True)
class World:
    """The committed rates over a few hundred districts on made-up points, built once without
    the part."""

    directory: DeployedDirectory
    committed: artifact.ModelArtifact
    anchor: Any
    plain: ServeModel
    state: tuple[str, ...]

    def build(self, parts: own_part.Parts | None, config: PredictConfig) -> ServeModel:
        return serve.build_model(
            self.directory,
            self.committed,
            config,
            lambda _lon, _lat: None,
            anchor=self.anchor,
            own=parts,
        )

    def mine(self, state: str) -> npt.NDArray[np.bool_]:
        return np.array([one == state for one in self.state], dtype=np.bool_)


@pytest.fixture(scope="module")
def world(tmp_path_factory: pytest.TempPathFactory) -> World:
    committed = artifact.load().model_copy(
        update={"private": {}, "private_strengths": {}, "private_labeled_days": 0}
    )
    anchor = anchor_labels.serving_anchor(
        CONFIG, committed, folder=tmp_path_factory.mktemp("labels")
    )
    assert anchor is not None
    by_state: dict[str, list[tuple[float, str]]] = {state: [] for state in STATES}
    for leaid in sorted(committed.districts):
        state = (state_of_leaid(leaid) or "").lower()
        if state in by_state:
            days = anchor.exposure.of(leaid, committed.districts[leaid].county)[0]
            by_state[state].append((-sum(days or (0.0,)), leaid))
    # Each state's districts with the most storm days, and an even pick of the others.
    leaids: list[str] = []
    for found in by_state.values():
        found.sort()
        rest = found[10:]
        leaids += [leaid for _, leaid in found[:10] + rest[:: max(1, len(rest) // PER_STATE)]]
    leaids.sort()
    size = len(leaids)
    rng = np.random.default_rng(7)
    points = decode(
        encode(
            [round(float(x) * 1e6) for x in rng.uniform(-100, -80, size)],
            [round(float(y) * 1e6) for y in rng.uniform(34, 48, size)],
            list(range(size)),
            [0] * size,
            size,
        )
    )
    directory = DeployedDirectory(
        DirectoryStamp(generated_on=date(2026, 10, 14), schools=size, districts=size),
        tuple(leaids),
        points,
        school_ids=tuple(f"{i:012d}" for i in range(size)),
    )
    plain = serve.build_model(directory, committed, CONFIG, lambda _x, _y: None, anchor=anchor)
    assert plain.adjust_check is not None
    assert not plain.adjust_check.failing
    states = tuple((state_of_leaid(leaid) or "").lower() for leaid in leaids)
    return World(directory, committed, anchor, plain, states)


def parts_for(world: World, seed: int = 1, spread: float = 0.9) -> own_part.Parts:
    """Made-up parts for Ohio, North Dakota and Missouri (half of each state's districts have
    none), within the bounds the file's own numbers are held to."""
    rng = np.random.default_rng(seed)
    size = len(world.state)
    t = np.clip(rng.normal(0.0, spread, size), -own_part.DOWN, own_part.UP)
    known = ~np.isin(world.state, NO_PART) & (rng.uniform(size=size) < 0.5)
    falls = rng.uniform(size=size) < 0.9
    t = np.where(falls, t, np.abs(t))
    # The state stands beside a district with no part too: that alone moves nothing.
    charter = rng.uniform(size=size) < 0.05
    return own_part.Parts(
        np.where(known, t, np.nan), world.state, charter, falls, np.sign(t).astype(np.int64)
    )


@pytest.fixture(scope="module")
def moved(world: World) -> tuple[own_part.Parts, ServeModel]:
    parts = parts_for(world)
    return parts, world.build(parts, config_of())


ARRAYS: Final = ("p", "q", "p_rate", "usual_snow", "snow_usual", "usual_cause")


def same(one: ServeModel, two: ServeModel, rows: Any = slice(None), columns: Any = None) -> bool:
    """Whether two models say the same of ``rows``, to the bit."""
    columns = slice(None) if columns is None else columns
    return all(
        np.array_equal(
            getattr(one, name)[rows][:, columns], getattr(two, name)[rows][:, columns], True
        )
        for name in ("p", "q", "p_rate", "usual_snow", "snow_usual")
    ) and np.array_equal(one.usual_cause[rows][:, columns], two.usual_cause[rows][:, columns])


@pytest.mark.parametrize("serve_", [0.0, 1.0])
def test_with_no_strength_the_model_is_the_one_without_the_part(
    world: World, serve_: float
) -> None:
    config = config_of(serve_) if serve_ == 0 else config_of(1.0, 0.0, 0.0, 0.0)
    found = world.build(parts_for(world), config)
    assert same(found, world.plain)
    assert found.plain is None
    assert found.part_error is None
    assert found.alert_record == world.plain.alert_record


def test_only_a_snow_or_ice_alert_s_level_moves_and_only_where_a_part_is_known(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    parts, model = moved
    others = [k for k in range(len(SITUATIONS)) if k not in OWN_COLUMNS]
    assert {SITUATIONS[k].weather for k in OWN_COLUMNS} == {
        WeatherClass.ADVISORY,
        WeatherClass.SNOW_WARNING,
        WeatherClass.ICE,
        WeatherClass.BLIZZARD,
        WeatherClass.LAKE_SNOW,
    }
    assert same(model, world.plain, columns=others)
    assert same(model, world.plain, rows=~np.isfinite(parts.t))
    changed = np.round(100 * (model.p - world.plain.p)[:, list(OWN_COLUMNS)])
    assert (changed != 0).any(axis=1).sum() > 60
    assert changed.max() >= 5
    assert changed.min() <= -4
    # What fits and scores read stands beside it: the model as it is without the part.
    assert model.plain is not None
    assert same(model.plain, world.plain)
    # The record's days off are served from the class's levels: no part is in them.
    assert model.class_model is not None
    assert world.plain.class_model is not None
    assert same(model.class_model, world.plain.class_model)
    # And the late start is a share of the days with school, which stays the class's.
    assert np.array_equal(model.q_rate, world.plain.q_rate, equal_nan=True)


@pytest.mark.parametrize(("up", "down"), [(1.0, 1.0), (1.0, 0.1), (0.1, 1.0)])
def test_every_state_s_average_stays_on_every_kind_of_day(
    world: World, up: float, down: float
) -> None:
    parts = parts_for(world, seed=3)
    model = world.build(parts, config_of(up=up, down=down))
    assert model.part_error is None
    for state in ("mo", "oh", "nd"):
        mine = world.mine(state) & np.isfinite(parts.t) & ~parts.charter
        for k in OWN_COLUMNS:
            if state == "mo" and k == AFTER:
                continue  # its record's own, below
            # From the chances as published, which every day starts from. One the part does not
            # move is what it was, so its own rounding is no change.
            before, after = world.plain.p[mine, k], model.p_rate[mine, k]
            after = np.where(after == world.plain.p_rate[mine, k], before, after)
            assert abs(float((after - before).mean())) <= 0.001, (state, SITUATIONS[k].key)
            assert float(np.abs(after - before).max()) > 0.005
    rows = [i for i in model.alert_record if np.isfinite(parts.t[i]) and not parts.charter[i]]
    assert rows
    for key in ((int(WeatherClass.ADVISORY), True), (int(WeatherClass.SNOW_WARNING), True)):
        change = [
            model.alert_record[i][key].level - world.plain.alert_record[i][key].p for i in rows
        ]
        assert abs(float(np.mean(change))) <= 0.001
        assert max(np.abs(change)) > 0.002  # its later days are near certain already


def test_a_district_s_usual_snow_is_solved_again_at_its_new_level(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    # The forecast then moves the day around the new level: a day with the usual snow says it.
    _, model = moved
    raised = np.flatnonzero(model.p[:, ADVISORY] >= world.plain.p[:, ADVISORY] + 0.04)
    known = [i for i in raised.tolist() if math.isfinite(world.plain.usual_snow[i, ADVISORY])]
    assert known
    assert (model.usual_snow[known, ADVISORY] != world.plain.usual_snow[known, ADVISORY]).any()
    # What one solve of every district gives, to the bit: no district's depends on another's.
    whole = world.build(parts_for(world), config_of())
    assert same(whole, model)


def test_the_order_of_the_classes_and_the_most_days_a_winter_hold(world: World) -> None:
    # Every district of the state that has the most to gain, raised as far as a part may go, but
    # for a few that are lowered so that the balance leaves the raise.
    size = len(world.state)
    mine = world.mine("oh")
    t = np.full(size, np.nan)
    t[mine] = -own_part.DOWN
    order = np.argsort(np.where(mine, -world.plain.p[:, ADVISORY], np.inf))
    t[order[: int(mine.sum()) // 3]] = own_part.UP
    parts = own_part.Parts(
        t,
        world.state,
        np.zeros(size, dtype=np.bool_),
        np.ones(size, dtype=np.bool_),
        np.sign(np.nan_to_num(t)).astype(np.int64),
    )
    model = world.build(parts, config_of())
    assert model.part_error is None
    assert model.part_note is not None
    lowest = model.p[:, [k for k in OWN_COLUMNS if not SITUATIONS[k].after][1:]].min(axis=1)
    before = world.plain.p[:, [k for k in OWN_COLUMNS if not SITUATIONS[k].after][1:]].min(axis=1)
    orderly = world.plain.p[:, ADVISORY] <= before
    assert (model.p[orderly, ADVISORY] <= lowest[orderly] + 1e-9).all()
    most = world.anchor.settings.plausibility.district_max
    assert model.adjust_check is not None
    assert model.adjust_check.summary["district_max"] <= most + 1e-9
    assert float((model.p[mine, ADVISORY] - world.plain.p[mine, ADVISORY]).max()) >= 0.05


def test_a_raise_stops_at_the_most_days_without_school_a_winter(world: World) -> None:
    """The bound itself, on one district close to it: a move over it is refused, one below is
    not, and the levels without the part are never refused."""
    days = np.zeros((2, len(CLASSES)))
    days[:, CLASSES.index("advisory")] = (4.0, 1.0)
    days[:, CLASSES.index("warning")] = (8.0, 1.0)
    p = np.array(world.plain.p[:2], copy=True)
    p[:, ADVISORY] = p[:, AFTER] = 0.25
    for k in OWN_COLUMNS[2:]:
        p[:, k] = 0.55
    bounds = serve._Bounds(world.anchor, p, {}, days)
    most = world.anchor.settings.plausibility.district_max
    assert 4 * 0.25 + 8 * 0.55 < most < 4 * 0.45 + 8 * 0.55
    assert not bounds.over(bounds.level).any()
    raised = bounds.level.copy()
    raised[:, :2] = 0.45
    assert bounds.over(raised).tolist() == [True, False]
    crossed = bounds.level.copy()
    crossed[1, 0] = 0.56  # an advisory day over its own warning day
    assert bounds.over(crossed).tolist() == [False, True]


# --- a check that fails takes the part out, never the pass ------------------------------------


def test_a_state_average_that_moves_takes_every_part_out(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(own_part, "balance", lambda *_args: 0.05)
    found = world.build(parts_for(world), config_of())
    assert found.part_error is not None
    assert "average on" in found.part_error
    assert found.plain is None
    assert same(found, world.plain)


def test_a_national_check_that_fails_with_the_part_takes_it_out(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    hold = serve._check_nation

    def check(anchor: Any, days: Any, before: Any, after: Any) -> None:
        with monkeypatch.context() as patch:
            patch.setattr(serve, "failing_clauses", lambda *_args: ("advisory_mean",))
            hold(anchor, days, before, after + 0.01)

    monkeypatch.setattr(serve, "_check_nation", check)
    found = world.build(parts_for(world), config_of())
    assert found.part_error is not None
    assert "national check" in found.part_error
    assert found.plain is None
    assert same(found, world.plain)


def test_a_clause_the_parts_do_not_make_worse_is_not_theirs(world: World) -> None:
    """A clause that failed already, and that the parts leave or ease, takes no part out."""
    days = np.full((len(world.state), len(CLASSES)), 9.0)
    level = np.full_like(days, 0.4)
    serve._check_nation(world.anchor, days, level, level)
    with pytest.raises(own_part.OwnPartError, match="national check"):
        serve._check_nation(world.anchor, days, level, level + 0.01)


def test_a_forecast_check_that_fails_with_the_part_takes_it_out(
    world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    real, again = serve._hold_usual, serve._solved_again
    after: list[int] = []

    def solved(*args: Any) -> Any:
        after.append(1)
        return again(*args)

    def hold(*args: Any) -> Any:
        check = real(*args)
        return dataclasses.replace(check, failing=("advisory_p99",)) if after else check

    monkeypatch.setattr(serve, "_solved_again", solved)
    monkeypatch.setattr(serve, "_hold_usual", hold)
    found = world.build(parts_for(world), config_of())
    assert after
    assert found.part_error is not None
    assert "advisory_p99" in found.part_error
    assert found.plain is None
    assert same(found, world.plain)


# --- the morning after its own day without school ---------------------------------------------


def test_a_day_with_no_alert_is_held_under_the_levels_without_the_part(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    """A no-alert day's forecast stops at the advisory level: at the one without the part, also in
    a run whose model at the earlier levels could not be made."""
    _, model = moved
    assert model.earlier_model is None
    change = model.p[:, ADVISORY] != world.plain.p[:, ADVISORY]
    for i in np.flatnonzero(change).tolist()[:20]:
        assert serve._calm_model(model, i, MORNING) is model.plain
        assert serve._calm_model(world.plain, i, MORNING) is world.plain


def test_a_district_that_has_just_closed_is_never_lowered_by_other_years(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    parts, model = moved
    down = up = 0
    for i in np.flatnonzero(np.isfinite(parts.t)).tolist():
        for weather in (WeatherClass.ADVISORY, WeatherClass.SNOW_WARNING):
            day = served_from(model, i, MORNING, weather, after=False)
            morning = served_from(model, i, MORNING, weather, after=True)
            assert day is model
            kept = model.alert_record.get(i, {}).get((int(weather), True))
            bare = world.plain.alert_record.get(i, {}).get((int(weather), True))
            k = SITUATION_POSITION[Situation.of(weather, True).key]
            if k not in OWN_COLUMNS:
                continue
            mine = kept.p if kept is not None else float(model.p[i, k])
            without = bare.p if bare is not None else float(world.plain.p[i, k])
            if mine < without:
                assert morning is model.plain
                down += 1
            elif weather is WeatherClass.SNOW_WARNING:
                assert morning is model
                up += mine > without
    assert down > 10
    assert up > 10


def test_the_file_gives_that_morning_the_chance_it_has_without_the_part(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    """The same rule in the file itself: every district under an advisory, half of them right
    after a day without school."""
    parts, model = moved
    size = len(world.state)
    closed = frozenset(range(0, size, 2))
    classes = np.full((size, 1), int(WeatherClass.ADVISORY), dtype=np.int64)
    at = datetime.fromisoformat("2027-01-13T01:00:00+00:00")

    def made(of: ServeModel) -> list[float]:
        file = serve.forecast_file(
            of, classes, [MORNING], at, closed_on=lambda _day: closed, last=None
        )
        days = [entry.days[0] for entry in file.districts]
        return [day.p_no_school for day in days if isinstance(day, Forecast)]

    without, with_it = made(world.plain), made(model)
    assert len(without) == len(with_it) == size
    lowered = [i for i in range(size) if with_it[i] < without[i]]
    raised = [i for i in range(size) if with_it[i] > without[i]]
    assert lowered
    assert not closed & set(lowered)
    assert closed & set(raised)
    assert all(np.isfinite(parts.t[i]) for i in lowered + raised)


# --- what the page can say of it ---------------------------------------------------------------


def problems_of(world: World, built: standing.Built) -> list[str]:
    settings = world.committed.settings
    return standing.guard(
        built,
        world.anchor.settings.beta,
        world.anchor.settings.offset,
        Grid(settings.floor, settings.ceiling),
        CONFIG.serve.standing_budget_raw_bytes,
        CONFIG.serve.standing_budget_gzip_bytes,
    )


def test_the_standing_file_says_each_district_s_own_points(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    parts, model = moved
    assert model.steps is not None
    assert world.plain.steps is not None
    history = {row[0]: row[1:7] for row in model.steps.file.history}
    # ... and where its days from the class levels start without them.
    warning = CLASSES.index("warning")
    for line in model.steps.file.history:
        assert line[7] == model.steps.served[line[0], CLASSES.index("advisory")]
        assert line[8] == model.steps.served[line[0], warning]
        assert line[8] == round(100 * float(world.plain.p[line[0], SITUATION_POSITION["ice"]]))
    change = np.round(100 * (model.p - world.plain.p)).astype(int)
    ice = SITUATION_POSITION["ice"]
    for i in range(len(world.state)):
        row = history.get(i, (0,) * 6)
        assert row[4] == change[i, ice]
        lowered = min(change[i, ADVISORY], change[i, ice], change[i, OWN_COLUMNS[2]]) < 0
        if i not in model.alert_record:
            assert row[0] == change[i, ADVISORY]
            assert row[2] == change[i, OWN_COLUMNS[2]]
            assert row[1] == (0 if lowered else max(0, change[i, AFTER]))
        else:
            level = model.alert_record[i][int(WeatherClass.ADVISORY), False].p
            before = world.plain.alert_record[i][int(WeatherClass.ADVISORY), False].p
            assert row[0] == round(100 * (level - before))
        assert min(row[1::2]) >= 0  # never lowered right after its own day without school
        assert min(points * int(parts.lean[i]) for points in row) >= 0  # as its own number says
        assert not any(row) or math.isfinite(parts.t[i])
    assert len(history) > 60
    assert problems_of(world, model.steps) == []
    # A file whose rows are another district's is not written.
    rows = model.steps.file.history
    wrong = tuple((row[0], row[1] + (1 if row[1] >= 0 else -1), *row[2:]) for row in rows)
    spoiled_ = dataclasses.replace(
        model.steps, file=model.steps.file.model_copy(update={"history": wrong})
    )
    assert any("history" in problem for problem in problems_of(world, spoiled_))
    # Nor one whose rows name another start.
    other = tuple((*row[:8], row[8] + 1) for row in rows)
    spoiled_ = dataclasses.replace(
        model.steps, file=model.steps.file.model_copy(update={"history": other})
    )
    assert any("another start" in problem for problem in problems_of(world, spoiled_))


def test_the_standing_file_without_the_part_is_what_it_was(world: World) -> None:
    assert world.plain.steps is not None
    data = world.plain.steps.file.to_json_bytes()
    assert b"history" not in data
    off = world.build(parts_for(world), config_of(0.0)).steps
    assert off is not None
    assert off.file.to_json_bytes() == data
    count = len(world.state)
    for rows in (
        ((count, 1, 1, 1, 1, 1, 1, 25, 57),),
        ((1, 0, 0, 0, 0, 0, 0, 25, 57),),
        ((1, -1, -1, 0, 0, 0, 0, 25, 57),),
        ((2, 1, 1, 1, 1, 1, 1, 25, 57), (1, 1, 1, 1, 1, 1, 1, 25, 57)),
    ):
        with pytest.raises(ValueError, match=r"history|greater"):
            StandingFile.model_validate({**dict(world.plain.steps.file), "history": rows})


# --- a whole story, with the part and without it ----------------------------------------------


@dataclass(frozen=True)
class Told:
    """The drill's scripted storm twice, the trial serving C where it may: with every strength 0
    and with every strength 1."""

    off: drill.StoryRun
    on: drill.StoryRun
    off_frozen: Path
    on_frozen: Path

    def stories(self) -> list[str]:
        return [story.key for story in self.on.world.stories]

    def files(self) -> list[tuple[dict[str, Any], dict[str, Any]]]:
        """Each upload of the predictions file, without and with."""
        one, two = dict(self.off.host.uploads()), dict(self.on.host.uploads())
        assert set(one) == set(two)
        return [(json.loads(one[at]), json.loads(two[at])) for at in sorted(one)]


def file_for(leaids: Sequence[str], seed: int = 5) -> tuple[bytes, str]:
    """A made-up own file for some districts."""
    rng = np.random.default_rng(seed)
    rows = [",".join(own_part.COLUMNS)]
    for leaid in sorted(leaids):
        state = (state_of_leaid(leaid) or "").lower()
        if state and leaid[:2] not in own_part.SEALED:
            mean = float(np.clip(rng.normal(0.0, 1.2), -2.5, 2.5))
            rows.append(f"{leaid},{state},{mean:.2f},0.30,20,-0.10,3,0,,,,,,,")
    raw = ("\n".join(rows) + "\n").encode()
    return gzip.compress(raw, mtime=0), hashlib.sha256(raw).hexdigest()


def both_arms(patch: pytest.MonkeyPatch) -> None:
    """The live switch as a pass reads it, at its first arm: the morning's frozen rows then hold
    each arm's chance."""
    served = live_switch.served_arms(CONFIG, None, "m" * 64, today=drill.DAY)
    shadows = cli.frozen_shadows
    patch.setattr(cli, "frozen_shadows", lambda config, _switch: shadows(config, served))


@pytest.fixture(scope="module")
def told(tmp_path_factory: pytest.TempPathFactory) -> Told:
    committed, exposed = artifact.load(), exposure.load()
    data, sha256 = file_for(drill.build_world(committed, exposed).leaids)
    root = tmp_path_factory.mktemp("own")
    own_part.path_of(1, root).write_bytes(data)
    found: list[tuple[drill.StoryRun, Path]] = []
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(own_part, "FOLDER", root)
        both_arms(patch)
        for serve_ in (0.0, 1.0):
            temp = tmp_path_factory.mktemp(f"story-{serve_:.0f}")
            (temp / "labels").mkdir()
            run = drill.story_drill(
                config_of(serve_, sha256=sha256),
                committed,
                exposed,
                temp / "labels",
                temp / "frozen",
                trial_mode="served",
            )
            assert not run.dark
            found.append((run, temp / "frozen"))
    (off, off_frozen), (on, on_frozen) = found
    return Told(off, on, off_frozen, on_frozen)


def storm(day: Mapping[str, Any]) -> bool:
    """Whether a day of the file is one with a snow or ice alert."""
    base = day.get("why", {}).get("base", {})
    named = str(base.get("alert") or base.get("weather") or "")
    return named in {
        "advisory",
        "winter_storm_warning",
        "blizzard_warning",
        "ice_storm_warning",
        "lake_snow",
    }


def test_the_story_says_which_part_it_served(told: Told) -> None:
    said = [line for line in told.on.out if "own part" in line]
    assert any("finished storms" in line for line in said)
    assert any("balance" in line and "move" in line for line in said)
    assert not any(own_part.OFF in line for line in told.on.err)
    assert not any("own part" in line for line in told.off.out + told.off.err)


def test_a_day_with_no_snow_or_ice_alert_is_byte_for_byte_the_same(told: Told) -> None:
    quiet = moved_days = 0
    kinds: set[str] = set()
    for off, on in told.files():
        assert off["days"] == on["days"]
        for key in set(off) - {"districts", "standing", "schools", "generated_at"}:
            assert off[key] == on[key], key
        for one, two in zip(off["districts"], on["districts"], strict=True):
            assert {k: v for k, v in one.items() if k != "days"} == {
                k: v for k, v in two.items() if k != "days"
            }
            for before, after in zip(one["days"], two["days"], strict=True):
                if storm(before):
                    moved_days += before["p_no_school"] != after["p_no_school"]
                    continue
                assert json.dumps(before) == json.dumps(after)
                quiet += 1
                kinds.add(str(before.get("why", {}).get("base", {}).get("weather")))
    assert quiet > 1000
    assert moved_days > 100


def test_a_day_s_start_is_the_one_without_the_part_and_its_own_points(told: Told) -> None:
    """The page takes the points of the standing file's ``history`` out of a day's ``base`` and
    has the day as it is without the part: a day from the class levels less the start its row
    names, whether it is one right after a day without school or not."""
    files = {
        key.rsplit("/", 1)[1].removesuffix(".json"): json.loads(data)
        for _, key, data in told.on.host.log
        if "/standing/" in key
    }
    found = 0
    for off, on in told.files():
        rows = {row[0]: row for row in files[on["standing"]].get("history", ())}
        for i, (one, two) in enumerate(zip(off["districts"], on["districts"], strict=True)):
            for before, after in zip(one["days"], two["days"], strict=True):
                if not storm(before):
                    continue
                a, b = before["why"]["base"], after["why"]["base"]
                by_points = b.get("points", 0) - a.get("points", 0)
                row = rows.get(i, (i, 0, 0, 0, 0, 0, 0))
                if after.get("alert_over") or a.get("kind") != "class":
                    continue
                advisory = (b.get("weather") or b.get("alert")) == "advisory"
                own = row[1:3] if advisory else row[3:7]
                assert by_points in own, (i, a, b, row)
                if len(row) > 7:
                    assert by_points == b["points"] - row[7 if advisory else 8], (i, a, b, row)
                found += by_points != 0
    assert found > 50


def test_every_other_public_file_is_the_same(told: Told) -> None:
    def files(run: drill.StoryRun) -> dict[tuple[datetime, str], bytes]:
        return {(at, key): data for at, key, data in run.host.log}

    one, two = files(told.off), files(told.on)
    held = ("latest.json", "/parts/", "/standing/", "trial-pass.json")
    others = {key for key in one if not any(name in key[1] for name in held)}
    assert others == {key for key in two if not any(name in key[1] for name in held)}
    assert others
    assert all(one[key] == two[key] for key in others)


def test_what_c_reads_has_no_part_in_it(told: Told) -> None:
    """C, the trial, starts from the A at the earlier levels: the same with the part and
    without, and so are its steps."""

    def records(run: drill.StoryRun) -> list[Any]:
        name = "trial-pass.json"
        return [json.loads(data) for _, key, data in run.host.log if key.endswith(name)]

    one, two = records(told.off), records(told.on)
    assert len(one) == len(two) > 0
    shown = 0
    for before, after in zip(one, two, strict=True):
        assert set(before) == set(after)
        for key in set(before) - {"districts"}:
            assert before[key] == after[key], key  # "reads" among them: the A that C reads
        for a, b in zip(before.get("districts", ()), after.get("districts", ()), strict=True):
            # [district, A as published, C, snow, ice]: the A shown moves, C does not.
            assert [a[0], *a[2:]] == [b[0], *b[2:]]
            shown += a[1] != b[1]
    assert shown > 0


def rows_of(folder: Path) -> list[dict[str, Any]]:
    found = []
    for path in sorted(folder.glob("*.jsonl")):
        found += [json.loads(line) for line in path.read_bytes().splitlines()]
    return found


def test_a_day_that_serves_c_shows_the_same_chance_with_the_part_and_without(told: Told) -> None:
    """C never has the part: where it serves, the day's start moves and C's own step takes it
    back, so the chance shown is the same one."""

    def step(day: Mapping[str, Any]) -> int | None:
        found = [r["points"] for r in day.get("why", {}).get("reasons", ()) if r["kind"] == "trial"]
        return found[0] if found else None

    served = taken_back = 0
    for without, with_part in told.files():
        for a, b in zip(without["districts"], with_part["districts"], strict=True):
            for one, two in zip(a["days"], b["days"], strict=True):
                if step(one) is None and step(two) is None:
                    continue
                served += 1
                assert one["p_no_school"] == two["p_no_school"]
                # The late start under C is A's, held under 1 - C.
                assert abs(one["p_delay"] - two["p_delay"]) < 0.0101
                moved = two["why"]["base"]["points"] - one["why"]["base"]["points"]
                taken_back += moved != 0
    assert served > 0
    assert taken_back > 0


def test_the_frozen_record_keeps_the_chance_without_the_part_for_every_fit(told: Told) -> None:
    one, two = rows_of(told.off_frozen), rows_of(told.on_frozen)
    assert len(one) == len(two)
    allowed = {"p", "q", "pr", "prb", "qr", "pts", "lv", "t", "rs", "pc", "tr"}
    held = arms = 0
    for before, after in zip(one, two, strict=True):
        assert "prb" not in before
        differs = {k for k in set(before) | set(after) if before.get(k) != after.get(k)}
        assert differs <= allowed, differs
        if "l" not in after:
            assert not differs  # a freeze's own line
            continue
        # What a fit or a score reads is to the bit what it was with no part anywhere.
        assert after.get("prb", after.get("pr")) == before.get("pr"), after["l"]
        assert before.get("v") == after.get("v")  # the live switch's two arms too
        held += "prb" in after
        if "prb" in after:
            assert after["prb"] != after["pr"]
            arms += bool((after.get("v") or {}).get("bt"))
    assert held > 20
    assert arms > 0


def test_the_readers_of_the_frozen_record_take_the_chance_without_the_part(told: Told) -> None:
    parsed = [
        row
        for path in sorted(told.on_frozen.glob("*.jsonl"))
        for row in frozen.parse_day(path.read_bytes()).rows
    ]
    raw = [row for row in rows_of(told.on_frozen) if "l" in row]
    assert [row.p_raw for row in parsed] == [row.get("prb", row.get("pr")) for row in raw]
    assert [row.p_with for row in parsed] == [row.get("pr") for row in raw]
    assert any(row.p_raw != row.p_with for row in parsed)


@pytest.mark.parametrize("way", ["on", "off", "stronger"])
def test_a_new_strength_makes_no_day_say_it_was_another_chance_before(
    world: World, moved: tuple[own_part.Parts, ServeModel], way: str
) -> None:
    """The first file with the part after one without it, the first without it again, and the
    first at another strength: a level that moved is no change in the weather."""
    parts, model = moved
    half = world.build(parts, config_of(serve_=0.4))
    one, two = {"on": (world.plain, model), "off": (model, world.plain), "stronger": (half, model)}[
        way
    ]
    size = len(world.state)
    at = [datetime.fromisoformat(f"2027-01-12T{hour}:00:00+00:00") for hour in ("21", "22", "23")]

    def made(
        of: ServeModel, weather: WeatherClass, last: PredictionsFile | None, when: datetime
    ) -> PredictionsFile:
        classes = np.full((size, 1), int(weather), dtype=np.int64)
        return serve.forecast_file(
            of,
            classes,
            [MORNING],
            when,
            closed_on=lambda _day: frozenset(),
            last=last,
            standing=("a" if of is one else "b") * 12,
        )

    before = made(one, WeatherClass.ADVISORY, None, at[0])
    first = made(two, WeatherClass.ADVISORY, before, at[1])
    changed = 0
    for then, now in zip(before.districts, first.districts, strict=True):
        a, b = then.days[0], now.days[0]
        assert isinstance(a, Forecast)
        assert isinstance(b, Forecast)
        changed += a.p_no_school != b.p_no_school
        assert b.previous is None
    assert changed > 30
    # A new alert on the same levels still says what the chance was.
    warned = made(two, WeatherClass.SNOW_WARNING, first, at[2])
    said = [entry.days[0] for entry in warned.districts]
    assert sum(isinstance(day, Forecast) and day.previous is not None for day in said) > size // 2


def storm_file(  # noqa: PLR0913 - what a pass reads
    of: ServeModel,
    weather: Sequence[WeatherClass],
    snow: float,
    last: PredictionsFile | None = None,
    *,
    hour: int = 21,
    standing: str = "a" * 12,
) -> PredictionsFile:
    """A pass's file for one morning: each district's alert, and one forecast for them all that
    this pass and the last one read."""
    size = len(weather)
    said = DistrictForecast(
        code=round(snow), snow_low=snow, snow_high=snow, ice=0.0, ice_low=0.0, ice_high=0.0,
        feels=25, snow=snow, snow_commute=snow / 2, snow_bus=snow / 2,
    )  # fmt: skip
    return serve.forecast_file(
        of,
        np.array(weather, dtype=np.int64)[:, None],
        [MORNING],
        datetime(2027, 1, 12, hour, tzinfo=UTC),
        closed_on=lambda _day: frozenset(),
        last=last,
        forecasts=Forecasts({MORNING: dict.fromkeys(range(size), said)}),
        adjust=True,
        read_last=frozenset((i, MORNING) for i in range(size)),
        standing=standing,
    )


def days_of(file: PredictionsFile) -> list[Forecast]:
    days = [entry.days[0] for entry in file.districts]
    assert all(isinstance(day, Forecast) for day in days)
    return [day for day in days if isinstance(day, Forecast)]


def test_one_district_s_new_storm_takes_the_last_chance_from_no_other(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    """The night a storm of this winter is added, a few districts start elsewhere and the
    standing file has a new stamp. On more snow every other district still says what its chance
    was, the record's days of Missouri among them; those few say nothing for that one file."""
    parts, model = moved
    known = np.flatnonzero(np.isfinite(parts.t) & ~parts.charter & (parts.t > 0.8))
    few = [int(known[world.mine(state)[known]][0]) for state in ("oh", "mo")]
    t = np.array(parts.t, copy=True)
    t[few] = 0.1
    storm = world.build(dataclasses.replace(parts, t=t), config_of())
    size = len(world.state)
    both = [WeatherClass.SNOW_WARNING if i % 3 == 0 else WeatherClass.ADVISORY for i in range(size)]
    for i in few:
        both[i] = WeatherClass.ADVISORY
    first = storm_file(model, both, 3.0)
    second = storm_file(storm, both, 9.0, first, hour=22, standing="b" * 12)
    kept, silent = {"mo": 0, "oh": 0, "tx": 0}, []
    for i, (a, b) in enumerate(zip(days_of(first), days_of(second), strict=True)):
        if a.why.base.points != b.why.base.points:
            assert b.previous is None
            silent.append(i)
        elif a.p_no_school != b.p_no_school:
            assert b.previous is not None, world.state[i]
            assert b.previous.p_no_school == a.p_no_school
            kept[world.state[i]] = kept.get(world.state[i], 0) + 1
    assert set(few) <= set(silent)
    assert len(silent) < 12  # those the state's average moved a point with them
    assert min(kept.values()) > 20
    # Where no class day shows that both snow classes held, a record's day says nothing yet: how
    # far the forecast moves it may have moved with them.
    alone = [WeatherClass.ADVISORY] * size
    first = storm_file(model, alone, 3.0)
    second = storm_file(storm, alone, 9.0, first, hour=22, standing="b" * 12)
    for i, b in enumerate(days_of(second)):
        assert b.previous is None or world.state[i] != "mo"


def test_a_class_moved_where_a_district_without_a_number_says_so(
    world: World, moved: tuple[own_part.Parts, ServeModel]
) -> None:
    parts, model = moved
    size = len(world.state)
    file = storm_file(model, [WeatherClass.ADVISORY] * size, 3.0)
    classes = np.full((size, 1), int(WeatherClass.ADVISORY), dtype=np.int64)
    _, bases = serve._previous(file)
    none = {MORNING: frozenset[int]()}

    def seen(index: int) -> Mapping[str, bool]:
        klass, points = bases[index, MORNING]
        other = {**bases, (index, MORNING): (klass, points + 1)}
        return serve._class_moves(model, classes, [MORNING], none, other)

    numbered = [i for i, _ in bases if math.isfinite(parts.t[i])]
    others = [i for i, _ in bases if not math.isfinite(parts.t[i])]
    assert seen(numbered[0]) == seen(numbered[-1]) == {"advisory": False}
    assert seen(others[0]) == seen(others[-1]) == {"advisory": True}


# --- the file, the labels and the outlook, from the pass's side -------------------------------


class Shelf:
    """A host that holds one file, or fails to."""

    def __init__(self, held: Mapping[str, bytes], error: bool = False) -> None:
        self.held, self.error = dict(held), error

    def read(self, key: str) -> bytes | None:
        if self.error:
            raise PublishError("no answer")
        return self.held.get(key)


def write_file(root: Path, leaids: Sequence[str]) -> str:
    data, sha256 = file_for(leaids)
    own_part.path_of(1, root).write_bytes(data)
    return sha256


def spoiled(kind: str, data: bytes) -> bytes | None:
    if kind == "missing":
        return None
    if kind == "cut":
        return data[: len(data) // 2]
    if kind == "other":
        return gzip.compress(gzip.decompress(data).replace(b"0.30", b"0.31"), mtime=0)
    return b"not gzip"


@pytest.mark.parametrize("kind", ["missing", "cut", "other", "junk"])
def test_a_file_that_can_t_be_used_is_one_loud_line_and_no_part(
    world: World, tmp_path: Path, kind: str, capsys: pytest.CaptureFixture[str]
) -> None:
    sha256 = write_file(tmp_path, world.directory.district_ids)
    path = own_part.path_of(1, tmp_path)
    data = spoiled(kind, path.read_bytes())
    path.unlink()
    if data is not None:
        path.write_bytes(data)
    assert cli.own_parts(config_of(sha256=sha256), None, Mode.OFF, tmp_path) is None
    said = capsys.readouterr()
    lines = [line for line in (said.out + said.err).splitlines() if own_part.OFF in line]
    assert len(lines) == 1


def test_with_the_switch_off_no_file_is_read(tmp_path: Path) -> None:
    config = config_of(0.0, sha256=NO_FILE)
    assert cli.own_parts(config, None, Mode.OFF, tmp_path) is None
    assert cli.own_parts(CONFIG, None, Mode.OFF, tmp_path) is None


@pytest.mark.parametrize("held", ["none", "broken", "silent"])
def test_labels_that_do_not_read_leave_the_file_alone(
    world: World, tmp_path: Path, held: str, capsys: pytest.CaptureFixture[str]
) -> None:
    sha256 = write_file(tmp_path, world.directory.district_ids)
    shelf = Shelf({"v1/predictions/learn.json": b"{"} if held == "broken" else {}, held == "silent")
    make = cli.own_parts(config_of(sha256=sha256), shelf, Mode.ON, tmp_path)  # type: ignore[arg-type]
    assert make is not None
    parts = make(world.directory, date(2027, 2, 1))
    assert parts is not None
    alone = own_part.standings(own_part.read(own_part.path_of(1, tmp_path).read_bytes(), sha256))
    excluded = frozenset(CONFIG.each_school.own_excluded)
    expected = own_part.parts_of(world.directory.district_ids, alone, excluded)
    assert np.array_equal(parts.t, expected.t, equal_nan=True)
    warned = "none of this winter's" in capsys.readouterr().err
    assert warned is (held != "none")


def serving(world: World, own: Callable[..., Any] | None, mode: OutlookMode) -> cli.Pass:
    return cli.Pass(
        config=config_of(),
        mode=Mode.OFF,
        host=None,
        directory=lambda: world.directory,
        alerts=lambda: (None, False),
        ugcs=lambda _found: None,  # type: ignore[arg-type, return-value]
        zone_fallback=lambda _lon, _lat: None,
        model=lambda: world.committed,
        state=State(),
        anchor=world.anchor,
        own=own,
        now=lambda: datetime.fromisoformat("2027-01-12T12:00:00+00:00"),
        outlook_mode=mode,
    )


def test_the_pass_serves_the_part_only_on_its_own_levels_and_says_so(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    parts = parts_for(world)
    asked: list[date] = []

    def own(_directory: DeployedDirectory, today: date) -> own_part.Parts:
        asked.append(today)
        return parts

    run = serving(world, own, OutlookMode.OFF)
    model = run.serve_model(world.directory)
    assert run.serve_model(world.directory) is model
    assert asked == [date(2027, 1, 12)]
    assert model.plain is not None
    assert "own part:" in capsys.readouterr().out
    # The model at the earlier levels, which the no-alert days and C read, never has it.
    if model.earlier_model is not None:
        assert model.earlier_model.plain is None

    def broken(_directory: DeployedDirectory, _today: date) -> own_part.Parts:
        raise RuntimeError("planted")

    for which, mode in ((broken, OutlookMode.OFF), (own, OutlookMode.ON)):
        found = serving(world, which, mode).serve_model(world.directory)
        assert found.plain is None
        assert same(found, world.plain)
        said = capsys.readouterr().err
        assert said.count(own_part.OFF) == 1


def test_a_part_that_fails_its_check_is_said_loudly_and_the_pass_serves(
    world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(own_part, "balance", lambda *_args: 0.05)
    run = serving(world, lambda *_args: parts_for(world), OutlookMode.OFF)
    found = run.serve_model(world.directory)
    assert same(found, world.plain)
    assert capsys.readouterr().err.count(own_part.OFF) == 1


def test_no_fit_and_no_second_model_is_given_a_part() -> None:
    """The part is an argument of the pass's own build alone: :func:`learn.serving_model` hands it
    to the served model, never to the one at the earlier levels, and no refit asks for it."""
    import ast  # noqa: PLC0415
    import inspect  # noqa: PLC0415

    package = Path(inspect.getfile(serve)).parent
    given: list[str] = []
    for path in sorted(package.rglob("*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and any(k.arg == "own" for k in node.keywords):
                name = node.func.attr if isinstance(node.func, ast.Attribute) else ""
                name = node.func.id if isinstance(node.func, ast.Name) else name
                given.append(f"{path.name}:{name}")
    mine = [g for g in given if g.split(":")[1] in {"build_model", "serving_model", "Pass"}]
    assert sorted(mine) == [
        "cli.py:Pass",
        "cli.py:serving_model",
        "drill.py:Pass",
        "drill.py:Pass",
        "learn.py:build_model",
    ]


# --- the fair board and the trial -------------------------------------------------------------


def test_the_day_a_changed_counts_wherever_it_is_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def asked(config: PredictConfig) -> date:
        fair.a_changed.cache_clear()
        with monkeypatch.context() as patch:
            patch.setattr(PredictConfig, "load", classmethod(lambda _cls: config))
            return fair.a_changed()

    try:
        never = CONFIG.model_copy(update={"own_part": OwnPartSettings()})
        assert asked(never) == fair.A_CHANGED
        assert asked(config_of(1.0)) == date(2027, 1, 3)
        # Taken back, the last day that had it: those days are not the A of today either.
        back = config_of(0.0).own_part.model_copy(update={"a_changed": date(2027, 1, 12)})
        assert asked(CONFIG.model_copy(update={"own_part": back})) == date(2027, 1, 12)
        early = config_of(1.0).own_part.model_copy(update={"a_changed": date(2026, 12, 1)})
        assert asked(CONFIG.model_copy(update={"own_part": early})) == fair.A_CHANGED
        levels = OwnPartSettings(
            state_level={"oh": {"advisory": ("first",)}},
            levels_sha256=NO_FILE,
            a_changed=date(2027, 1, 20),
        )
        assert asked(CONFIG.model_copy(update={"own_part": levels})) == date(2027, 1, 20)
    finally:
        fair.a_changed.cache_clear()


def test_the_trial_s_own_averages_start_from_the_a_it_reads() -> None:
    source = Path(str(trial_serve.__file__)).read_text(encoding="utf-8")
    assert 'getattr(model, "earlier_model", None) or getattr(model, "plain", None)' in source
    assert learn.LEARN_PATH == "predictions/learn.json"

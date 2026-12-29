"""The class levels of Dec 22, 2026 (docs/predict.md, "The levels of Dec 22") and what still reads
the ones before them (``live_score.earlier_levels``): the days with no alert and the A that C, the
trial, reads are, to the byte and the whole percent, what the config before that day made of the
same inputs; an alert day alone starts higher; and the file the levels move on says nothing of the
weather. SYNTHETIC world: districts 1 to 3 are in Missouri, district 0 in Kansas, 4 in Utah."""

import json
from collections.abc import Callable
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from predict import world
from predict.test_anchor import DAY as LABEL_DAY
from predict.test_anchor import record_storm, served
from predict.test_forecast_adjust import NATION, forecast
from predict.test_why_steps import EXPOSURE
from snowlight.predict import anchor as an
from snowlight.predict import forecast_adjust as fa
from snowlight.predict import learn, serve, trial_serve
from snowlight.predict.anchor_labels import earlier_anchor, serving_anchor
from snowlight.predict.artifact import SITUATION_KEYS, Learned, LiveCounts
from snowlight.predict.config import PredictConfig
from snowlight.predict.exposure import CLASSES
from snowlight.predict.forecast_values import NO_FORECASTS, Forecasts
from snowlight.predict.opens import SaidOpen
from snowlight.predict.publish import State
from snowlight.predict.serve import (
    SITUATION_POSITION,
    ServeModel,
    TrialReads,
    build_model,
    forecast_file,
)
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.predictions import Forecast, PredictionsFile, StateRecordBase

ON = PredictConfig.load()
"""The committed config: Missouri's record of its alert days on."""
BEFORE = world.before_dec_22(ON)
DAYS = (date(2026, 1, 14), date(2026, 1, 15))
AT = world.utc("2026-01-14T03:07:00")
SETTINGS = replace(fa.AdjustSettings.of(ON), timing_bus=False)
"""The forecast terms as they serve, with no bus hours (the test world's forecasts have none)."""
KINDS = tuple(w for w in WeatherClass if w is not WeatherClass.NONE)
OLD_STAMP, NEW_STAMP = "0" * 12, "1" * 12


def _anchor(config: PredictConfig, labels: an.LiveLabels = an.NO_LABELS) -> an.Anchor:
    found = an.fit(an.AnchorSettings.of(config), EXPOSURE, labels, {})
    return replace(found, climate=NATION, adjust=SETTINGS)


def _new(config: PredictConfig = ON, learned: Learned | None = None) -> ServeModel:
    """The model a pass serves now: with its model at the earlier levels."""
    anchor = _anchor(config)
    built, why = learn.serving_model(
        world.directory(), world.model(), learned, config, lambda _x, _y: None, anchor=anchor,
        earlier=earlier_anchor(config, world.model(), anchor),
    )  # fmt: skip
    assert why is None
    assert built.earlier_error is None
    assert built.earlier_model is not None
    return built


def _old(config: PredictConfig = BEFORE, learned: Learned | None = None) -> ServeModel:
    """The model the config before Dec 22, 2026 built."""
    built = build_model(
        world.directory(), world.model(), config, lambda _x, _y: None, learned,
        anchor=_anchor(config),
    )  # fmt: skip
    assert built.earlier_model is None
    return built


@pytest.fixture(scope="module")
def new() -> ServeModel:
    return _new()


@pytest.fixture(scope="module")
def old() -> ServeModel:
    return _old()


def _reads(inches: tuple[float, ...] = (6.0, 0.5, 2.4, 12.0, 0.0)) -> Forecasts:
    return Forecasts({day: {i: forecast(s) for i, s in enumerate(inches)} for day in DAYS})


def _file(  # noqa: PLR0913 - one pass's inputs
    model: ServeModel,
    classes: np.ndarray,
    *,
    at: datetime = AT,
    forecasts: Forecasts | None = None,
    last: PredictionsFile | None = None,
    closed: frozenset[int] = frozenset(),
    reads: TrialReads | None = None,
    standing: str | None = None,
    **more: Any,
) -> PredictionsFile:
    def off(day: date) -> frozenset[int]:
        return closed if day == DAYS[0] - timedelta(days=1) else frozenset()

    return forecast_file(
        model, classes, DAYS, at, closed_on=off, last=last, adjust=True, closed_alerted=off,
        forecasts=_reads() if forecasts is None else forecasts, trial_reads=reads,
        standing=standing, **more,
    )  # fmt: skip


def _classes(*rows: WeatherClass) -> np.ndarray:
    """Each district's class on both days."""
    return np.array([[int(w), int(w)] for w in rows], dtype=np.int64)


def _a(found: PredictionsFile) -> dict[tuple[int, date], int]:
    """The file's chances on its storm-class days, in whole percent."""
    return {
        (entry.district, day): round(item.p_no_school * 100)
        for entry in found.districts
        for day, item in zip(found.days, entry.days, strict=True)
        if isinstance(item, Forecast)
        and (
            getattr(item.why.base, "alert", None) is not None
            or getattr(item.why.base, "weather", None) is not None
        )
    }


# --- the second model ---------------------------------------------------------------------------


def test_the_earlier_anchor_is_the_one_before_dec_22_on_the_same_live_labels(
    tmp_path: Path,
) -> None:
    folder = tmp_path / "reads"
    for week in range(3):
        day = LABEL_DAY + timedelta(days=7 * week)
        record_storm(folder, day, "advisory", 3, 60, 30)
        record_storm(folder, day + timedelta(days=1), "warning", 2, 60, 50)
    now = serving_anchor(ON, world.model(), folder=folder)
    then = serving_anchor(BEFORE, world.model(), folder=folder)
    assert now is not None
    assert then is not None
    found = earlier_anchor(ON, world.model(), now)
    assert found is not None
    assert found.labels is now.labels  # one read of the record: the same rows
    assert (found.climate, found.adjust) == (now.climate, now.adjust)
    for key in CLASSES:
        assert served(found.fits[key]) == served(then.fits[key])
        assert found.fits[key].rows == now.fits[key].rows
    assert found.fits["advisory"].rows > 0
    for key in ("advisory", "warning"):  # and the labels moved both, each from its own start
        assert float(found.fits[key].level(0.0)) < float(now.fits[key].level(0.0))
    # A cold day starts at the class level there, which no ruling of Dec 22 moved, and never on
    # the line of its own (docs/predict.md, "Where an extreme cold warning day starts").
    unlined = serving_anchor(world.cold_start_off(ON), world.model(), folder=folder)
    assert unlined is not None
    assert (found.settings.cold, unlined.settings.cold) == (None, None)
    assert now.settings.cold is not None
    assert served(found.fits["cold"]) == served(unlined.fits["cold"])


def test_the_block_is_whole_or_refused_and_the_same_levels_need_no_second_model() -> None:
    anchor = _anchor(ON)
    assert earlier_anchor(ON, world.model(), None) is None  # no class anchor at all
    assert earlier_anchor(BEFORE, world.model(), _anchor(BEFORE)) is None  # no such block

    def changed(**block: Any) -> PredictConfig:
        score = {**ON.live_score, "earlier_levels": {**ON.live_score["earlier_levels"], **block}}
        return ON.model_copy(update={"live_score": score})

    same = changed(**{key: ON.live_score["prior"][key] for key in CLASSES})
    assert earlier_anchor(same, world.model(), anchor) is None  # going back: one model
    for read_by in ([], ["no_alert"], ["trial", "no_alert"], None):
        with pytest.raises(ValueError, match="earlier_levels read_by"):
            earlier_anchor(changed(read_by=read_by), world.model(), anchor)
    with pytest.raises(ValueError, match="earlier_levels cold is not a mapping"):
        earlier_anchor(changed(cold=0.1), world.model(), anchor)


def test_the_earlier_model_is_the_model_before_dec_22(new: ServeModel, old: ServeModel) -> None:
    found = new.earlier_model
    assert found is not None
    pairs = [(found, old), (found.class_model, old.class_model)]
    assert found.class_model is not None  # Missouri's record serves in both
    for one, two in pairs:
        assert one is not None
        assert two is not None
        for name in ("p", "q", "p_rate", "q_rate", "usual_snow", "snow_usual", "usual_cause"):
            assert np.array_equal(getattr(one, name), getattr(two, name), equal_nan=True), name
        assert one.alert_record == two.alert_record
        assert one.after_record == two.after_record
        assert one.adjust_check is not None
        assert two.adjust_check is not None
        assert one.adjust_check.failing == two.adjust_check.failing == ()
    assert found.steps is None  # no why names its levels
    assert new.steps is not None
    # the served model's own levels: higher on advisory and warning days, the same elsewhere
    for key, moved in (("advisory", True), ("ice", True), ("cold", False), ("none", False)):
        k = SITUATION_POSITION[key]
        outside = [0, 4]  # Missouri's advisory and cold days are its record's either way
        assert bool((new.p[outside, k] > old.p[outside, k]).all()) is moved
        assert moved or np.array_equal(new.p[:, k], old.p[:, k])


# --- the days with no alert -----------------------------------------------------------------------


@pytest.mark.parametrize("closed", [frozenset(), frozenset({0, 1})], ids=["quiet", "after"])
def test_no_day_with_no_alert_moves_in_any_field(
    new: ServeModel, old: ServeModel, closed: frozenset[int]
) -> None:
    none = _classes(*[WeatherClass.NONE] * 5)
    capped = 0
    for inches in ((6.0,) * 5, (0.6, 1.2, 3.0, 5.0, 12.0), (0.0, 0.3, 0.0, 0.2, 0.0)):
        for reads in (_reads(inches), NO_FORECASTS):
            now = _file(new, none, forecasts=reads, closed=closed)
            then = _file(old, none, forecasts=reads, closed=closed)
            assert now.to_json_bytes() == then.to_json_bytes()
            # what the cap at the new levels would have let through: some day rises further
            open_cap = _file(replace(new, earlier_model=None), none, forecasts=reads, closed=closed)
            capped += open_cap.to_json_bytes() != then.to_json_bytes()
    assert capped  # so the second model is what holds them


def test_no_day_with_no_alert_moves_under_a_learned_file_either() -> None:
    # A learned file's rates serve in both models: the second one is built from it too, so a
    # no-alert day's rise still starts from the chance the file shows.
    calm = SITUATION_POSITION["none"]

    def only(count: int) -> tuple[int, ...]:
        return tuple(count if k == calm else 0 for k in range(len(SITUATION_KEYS)))

    live = LiveCounts(y=only(20), n=only(200), yd=only(0), nd=only(180))
    days = tuple(date(2025, 12, 31) - timedelta(days=n) for n in range(29, -1, -1))
    learned = Learned(
        schema_version=1,
        archive_sha256="c" * 64,
        through=days[-1],
        labeled_days=len(days) * len(world.DISTRICTS),
        anchored=("none",),
        live=dict.fromkeys(world.DISTRICTS, live),
        records={},
        check={},
        made_at=world.utc("2026-01-06T09:00:00"),
        days=days,
    )
    new, old, none = (
        _new(learned=learned),
        _old(learned=learned),
        _classes(*[WeatherClass.NONE] * 5),
    )
    assert not np.array_equal(new.p[:, calm], _new().p[:, calm])  # the file moved these days
    raised = 0
    for reads in (_reads((6.0,) * 5), _reads((0.6, 1.2, 3.0, 5.0, 12.0)), NO_FORECASTS):
        now, then = _file(new, none, forecasts=reads), _file(old, none, forecasts=reads)
        assert now.to_json_bytes() == then.to_json_bytes()
        raised += now.to_json_bytes() != _file(new, none, forecasts=NO_FORECASTS).to_json_bytes()
    assert raised == 2


def test_an_alert_day_starts_higher_and_in_this_world_no_day_with_no_alert_is_over_it(
    new: ServeModel, old: ServeModel
) -> None:
    # Every district here has a usual snow for its advisory days. Where one has none at the new
    # levels (a few of the nation's), its advisory day stays at its class level and a no-alert day
    # with much snow can be over it: docs/predict.md, "The levels of Dec 22".
    for inches in (0.0, 1.0, 3.0, 8.0):
        reads = _reads((inches,) * 5)
        advisory = _file(new, _classes(*[WeatherClass.ADVISORY] * 5), forecasts=reads)
        before = _file(old, _classes(*[WeatherClass.ADVISORY] * 5), forecasts=reads)
        calm = _file(new, _classes(*[WeatherClass.NONE] * 5), forecasts=reads)
        now, was = _a(advisory), _a(before)
        assert all(now[key] > was[key] for key in now if key[0] in (0, 4))
        for entry in calm.districts:
            item = entry.days[0]
            assert isinstance(item, Forecast)
            assert round(item.p_no_school * 100) <= now[(entry.district, DAYS[0])]


# --- the A that C reads ---------------------------------------------------------------------------


@pytest.mark.parametrize("weather", KINDS, ids=[w.label for w in KINDS])
@pytest.mark.parametrize("closed", [frozenset(), frozenset({0, 1, 4})], ids=["first", "later"])
def test_the_a_that_c_reads_is_a_as_the_config_before_dec_22_makes_it(
    new: ServeModel, old: ServeModel, weather: WeatherClass, closed: frozenset[int]
) -> None:
    # Every storm class, Missouri's record days, their later days and floors, the day after's
    # floor, and a district that said school is on.
    classes = _classes(*[weather] * 5)
    reads = TrialReads()
    said = SaidOpen({DAYS[1]: frozenset({2})})
    now = _file(new, classes, closed=closed, reads=reads, said=said)
    then = _file(old, classes, closed=closed, said=said)
    assert reads.a == _a(then)
    assert len(reads.a) == 10
    assert reads.failed is None
    if weather in (WeatherClass.ADVISORY, WeatherClass.LAKE_SNOW, WeatherClass.ICE):
        assert reads.a != _a(now)  # A as published is another one


def test_a_day_off_missouri_s_record_reads_its_class_level_in_both() -> None:
    new, old = _new(), _old()
    monday = date(2026, 1, 19)  # Martin Luther King Jr. Day: the record counts no such day
    days = (monday, monday + timedelta(days=1))
    classes = _classes(*[WeatherClass.ADVISORY] * 5)
    at = world.utc("2026-01-19T03:07:00")
    reads = TrialReads()
    more: dict[str, Any] = {
        "closed_on": lambda _d: frozenset(), "last": None, "adjust": True,
        "forecasts": Forecasts({day: {i: forecast(6.0) for i in range(5)} for day in days}),
    }  # fmt: skip
    forecast_file(new, classes, days, at, trial_reads=reads, **more)
    then = forecast_file(old, classes, days, at, **more)
    assert reads.a == _a(then)


def _next(
    story: Callable[[int], Forecasts], passes: int, new: ServeModel, old: ServeModel
) -> tuple[list[dict[tuple[int, date], int]], list[dict[tuple[int, date], int]]]:
    """``passes`` passes of the code now (its private state kept as JSON between them, as a run
    and a restart do) and of the config before, each on its own last file: the A that C reads in the
    first, A in the second."""
    classes = _classes(*[WeatherClass.ADVISORY] * 4, WeatherClass.SNOW_WARNING)
    mine: list[dict[tuple[int, date], int]] = []
    theirs: list[dict[tuple[int, date], int]] = []
    last_new: PredictionsFile | None = None
    last_old: PredictionsFile | None = None
    state = State()
    for n in range(passes):
        at = AT + timedelta(minutes=30 * n)
        state = State.from_json(json.loads(json.dumps(state.as_json())))
        kept = trial_serve.kept_reads(state.trial_reads, new.directory.stamp)
        reads = TrialReads(kept=kept)
        last_new = _file(new, classes, at=at, forecasts=story(n), last=last_new, reads=reads,
                         standing=NEW_STAMP)  # fmt: skip
        last_old = _file(old, classes, at=at, forecasts=story(n), last=last_old)
        state.trial_reads = trial_serve.kept_state(reads, last_new.directory)
        mine.append(dict(reads.a))
        theirs.append(_a(last_old))
    return mine, theirs


def test_a_pass_whose_read_fails_keeps_the_a_that_c_reads(new: ServeModel, old: ServeModel) -> None:
    # Read, two failed reads in a row, another forecast, a failed read again.
    story = [_reads(), NO_FORECASTS, NO_FORECASTS, _reads((1.0, 4.0, 0.2, 9.0, 2.0)), NO_FORECASTS]
    mine, theirs = _next(story.__getitem__, len(story), new, old)
    assert mine == theirs
    assert mine[1] == mine[2] == mine[0] != mine[3]
    # The last file alone would not do: it holds A as published.
    alone, _theirs = _next(story.__getitem__, 1, new, old)
    classes = _classes(*[WeatherClass.ADVISORY] * 4, WeatherClass.SNOW_WARNING)
    last = _file(new, classes, reads=TrialReads(), standing=NEW_STAMP)
    lost = TrialReads()  # a state that lost it
    _file(new, classes, at=AT + timedelta(minutes=30), forecasts=NO_FORECASTS, last=last,
          reads=lost, standing=NEW_STAMP)  # fmt: skip
    assert lost.a != alone[0]
    published = _a(last)
    for i in (1, 2, 3):  # the record's own level, never the chance the last file published
        assert lost.a[(i, DAYS[0])] == lost.a[(i, DAYS[1])] == 39
    assert [published[(i, DAYS[0])] != 39 for i in (2, 3)] == [True, True]


def test_the_first_pass_at_the_new_levels_keeps_the_old_file_s_lines_for_c(
    new: ServeModel, old: ServeModel
) -> None:
    classes = _classes(*[WeatherClass.ADVISORY] * 4, WeatherClass.SNOW_WARNING)
    last = _file(old, classes, standing=OLD_STAMP)
    at = AT + timedelta(minutes=30)
    reads = TrialReads()  # nothing kept yet: the state of the code before
    _file(new, classes, at=at, forecasts=NO_FORECASTS, last=last, reads=reads, standing=NEW_STAMP)
    then = _file(old, classes, at=at, forecasts=NO_FORECASTS, last=last, standing=OLD_STAMP)
    assert reads.a == _a(then) == _a(last)


def test_the_kept_state_reads_back_and_another_directory_s_is_none(new: ServeModel) -> None:
    reads = TrialReads()
    made = _file(new, _classes(*[WeatherClass.ADVISORY] * 5), reads=reads)
    state = json.loads(json.dumps(trial_serve.kept_state(reads, made.directory)))
    back = trial_serve.kept_reads(state, made.directory)
    assert back is not None
    assert {k: (named, round(m.p_no_school * 100)) for k, (named, m, _r) in back.items()} == {
        k: (named, round(m.p_no_school * 100)) for k, (named, m, _r) in reads.moved.items()
    }
    assert reads.moved
    other = made.directory.model_copy(update={"schools": 1})
    assert trial_serve.kept_reads(state, other) == {}
    assert trial_serve.kept_reads({}, made.directory) is None
    assert trial_serve.kept_state(None, made.directory) == {}


def test_a_failure_in_the_a_that_c_reads_never_touches_the_file(
    new: ServeModel, monkeypatch: pytest.MonkeyPatch
) -> None:
    classes = _classes(*[WeatherClass.ADVISORY] * 5)
    plain = _file(new, classes)
    real = serve._adjusted

    def broken(model: ServeModel, *args: Any) -> Any:
        if model is new.earlier_model:
            raise ArithmeticError("made up")
        return real(model, *args)

    monkeypatch.setattr(serve, "_adjusted", broken)
    reads = TrialReads()
    assert _file(new, classes, reads=reads).to_json_bytes() == plain.to_json_bytes()
    assert (reads.a, reads.moved, reads.failed) == ({}, {}, "ArithmeticError")


def test_a_second_model_that_does_not_build_leaves_the_pass_served(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real = serve.build_model
    anchor = _anchor(ON)
    earlier = earlier_anchor(ON, world.model(), anchor)

    def broken(*args: Any, **named: Any) -> ServeModel:
        if named["anchor"] is earlier:
            raise MemoryError("made up")
        return real(*args, **named)

    monkeypatch.setattr(serve, "build_model", broken)
    monkeypatch.setattr(learn, "build_model", broken)
    built, _why = learn.serving_model(
        world.directory(), world.model(), None, ON, lambda _x, _y: None, anchor=anchor,
        earlier=earlier,
    )  # fmt: skip
    assert (built.earlier_model, built.earlier_error) == (None, "MemoryError")
    reads = TrialReads()
    made = _file(built, _classes(*[WeatherClass.ADVISORY] * 4, WeatherClass.NONE), reads=reads)
    assert reads.a == {}  # not known: never A as published in its place
    assert len(made.districts) == 5


# --- the file the levels move on ------------------------------------------------------------------


def _previous(found: PredictionsFile) -> dict[tuple[int, date], float | None]:
    return {
        (entry.district, day): None if item.previous is None else item.previous.p_no_school
        for entry in found.districts
        for day, item in zip(found.days, entry.days, strict=True)
        if isinstance(item, Forecast)
    }


def test_the_first_file_at_the_new_levels_says_no_alert_day_moved(
    new: ServeModel, old: ServeModel
) -> None:
    # The same alerts and the same forecast, the last file made at the old levels and read by
    # another process: every alert day's chance moves and none says "Up from".
    for weather in (WeatherClass.ADVISORY, WeatherClass.LAKE_SNOW, WeatherClass.ICE):
        classes = _classes(*[weather] * 5)
        last = _file(old, classes, standing=OLD_STAMP)
        for read_last in (None, frozenset((i, day) for i in range(5) for day in DAYS)):
            first = _file(new, classes, at=AT + timedelta(minutes=30), last=last,
                          standing=NEW_STAMP, read_last=read_last)  # fmt: skip
            assert _a(first) != _a(last)
            assert set(_previous(first).values()) == {None}
            # The next file compares as before: a new forecast is said.
            more = _file(new, classes, at=AT + timedelta(minutes=60), last=first,
                         standing=NEW_STAMP, read_last=frozenset((i, DAYS[0]) for i in range(5)),
                         forecasts=_reads((9.0, 3.0, 5.0, 2.0, 4.0)))  # fmt: skip
            changed = {k for k, p in _a(more).items() if p != _a(first)[k]}
            assert changed
            assert all(_previous(more)[k] == _a(first)[k] / 100 for k in changed)


def test_a_missouri_record_day_the_forecast_begins_to_move_says_nothing(new: ServeModel) -> None:
    # The record's own 39% holds; its forecast step is new (a usual snow found under the higher
    # class order), in a file with the same standing or another, by the same process or another.
    classes = _classes(WeatherClass.NONE, *[WeatherClass.ADVISORY] * 3, WeatherClass.NONE)
    k = SITUATION_POSITION["advisory"]
    bare = replace(new, usual_snow=new.usual_snow.copy())
    bare.usual_snow[1:4, k] = np.nan
    last = _file(bare, classes, standing=OLD_STAMP)
    everything = frozenset((i, day) for i in range(5) for day in DAYS)
    for stamp, read_last in ((NEW_STAMP, None), (NEW_STAMP, everything), (OLD_STAMP, None)):
        first = _file(new, classes, at=AT + timedelta(minutes=30), last=last, standing=stamp,
                      read_last=read_last)  # fmt: skip
        for i in (1, 2, 3):
            now, was = first.districts[i].days[0], last.districts[i].days[0]
            assert isinstance(now, Forecast)
            assert isinstance(was, Forecast)
            assert isinstance(now.why.base, StateRecordBase)
            assert now.why.base == was.why.base
            assert now.p_no_school != was.p_no_school
            assert now.previous is None
    # One that already followed the forecast, on a day its usual snow moved: the same.
    moved = replace(new, usual_snow=new.usual_snow.copy())
    moved.usual_snow[1:4, k] *= 2
    last = _file(moved, classes, standing=OLD_STAMP)
    first = _file(new, classes, at=AT + timedelta(minutes=30), last=last, standing=NEW_STAMP,
                  read_last=everything)  # fmt: skip
    assert _a(first) != _a(last)
    assert set(_previous(first).values()) == {None}
    # ... and with nothing moved but the weather, it is said.
    said = _file(new, classes, at=AT + timedelta(minutes=30), last=_file(new, classes,
                 standing=NEW_STAMP), standing=NEW_STAMP, read_last=everything,
                 forecasts=_reads((1.0, 9.0, 9.0, 3.0, 1.0)))  # fmt: skip
    assert _previous(said)[(1, DAYS[0])] is not None


def test_a_private_school_s_level_is_seen_to_move_in_a_storm_over_missouri_alone(
    new: ServeModel, old: ServeModel
) -> None:
    # No public district's day is served from the class there: the schools' own days say it moved.
    classes = _classes(WeatherClass.NONE, *[WeatherClass.ADVISORY] * 3, WeatherClass.NONE)
    assert new.private is not None
    private = np.full((len(new.private), 2), int(WeatherClass.ADVISORY), dtype=np.int64)

    def schools(found: PredictionsFile) -> list[tuple[float, float | None]]:
        return [
            (item.p_no_school, None if item.previous is None else item.previous.p_no_school)
            for entry in found.schools
            for item in found.outlook_of(entry)
            if isinstance(item, Forecast)
        ]

    last = _file(old, classes, private_classes=private, standing=OLD_STAMP)
    first = _file(new, classes, at=AT + timedelta(minutes=30), last=last, private_classes=private,
                  standing=NEW_STAMP)  # fmt: skip
    was, now = schools(last), schools(first)
    assert len(now) == len(was) > 0
    assert min(p for p, _ in was) == 0.1
    assert min(p for p, _ in now) == 0.25
    assert all(new_p > old_p for (new_p, _), (old_p, _) in zip(now, was, strict=True))
    assert {previous for _, previous in now} == {None}

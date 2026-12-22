"""C on the predict pass (stage 2, docs/predict.md "The trial on the passes"): the plan in the
file's making, the dry run that changes no byte, the served step that adds up, A's chain read
back through the step, the previous chance across regimes, the job's own C on the same values,
the plausibility check, the issue window, the parity gate and the serving conditions. Every
district, value and file here is made up."""

import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from typing import Any, cast

import numpy as np
import pytest

from predict import test_golden, world
from predict.test_forecast_adjust import forecast
from predict.test_why_steps import _model
from snowlight.competitor import mapping, places, trial_issue
from snowlight.competitor.pairs import Issue, PairFile
from snowlight.predict import (
    cli,
    drill,
    forecast_adjust,
    outlook_live,
    serve,
    trial,
    trial_read,
    trial_serve,
)
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import ServeModel, TrialLast, forecast_file
from snowlight.predict.situations import WeatherClass
from snowlight.predict.zips import ZipPlaces, school_arrays
from snowlight.schemas.predictions import (
    Forecast,
    PredictionsFile,
    TrialReason,
    trial_line,
    without_trial,
)

DAYS = (date(2026, 1, 14), date(2026, 1, 15))
EVENING = world.utc("2026-01-14T03:07:00")
"""After 02:30 UTC on Jan 14 (the evening phase) and 9 PM everywhere the evening before."""
MORNING = world.utc("2026-01-14T10:37:00")
TOP = datetime(2026, 1, 14, 1, tzinfo=UTC)
SETTINGS = trial.load_settings()
MODEL = trial.load_model(SETTINGS.model.sha256)
MODEL_ID = trial.model_sha256(SETTINGS)
SETUP = trial_serve.Setup(SETTINGS, MODEL, MODEL_ID, trial.rule_sha256(SETTINGS))
SNOW = np.array([3.0, 3.0, 6.5, 6.5, 1.0, 0.5, 9.0, 0.0, 0.0, 0.0, 0.0])
ICE = np.array([0.0, 0.0, 0.05, 0.05, 0.0, 0.0, 0.2, 0.0, 0.0, 0.0, 0.0])
T7 = np.array([20.0, 20.0, 25.0, 25.0, 30.0, 18.0, 10.0, 20.0, 20.0, 20.0, np.nan])
"""Each made-up school's own window (each school its own point); the Alaska school is off the
grid."""


@pytest.fixture(scope="module")
def model() -> ServeModel:
    return _model()


def fit(**changed: Any) -> trial.Fit:
    """An in-season fit of the 2025-26 winter, made well before the files here."""
    found = trial.Fit(
        through=date(2026, 1, 12),
        made_at=datetime(2026, 1, 13, 12, tzinfo=UTC),
        winter="2025-26",
        model=MODEL_ID,
        beta=tuple(float(v) for v in MODEL.beta),
        keys={"MO|2025-26": 0.8, "KS|2025-26": -0.4},
        rows=40,
        days=3,
        state_days={"MO": 3, "KS": 1},
    )
    return replace(found, **changed).sealed()


def directory(model: ServeModel) -> trial_read.PassDirectory:
    arrays = school_arrays(model.directory.points)
    zone = [model.time_zone[k] if k >= 0 else None for k in arrays.district.tolist()]
    return trial_read.pass_directory(
        "content-1",
        model.directory.district_ids,
        arrays.lat,
        arrays.lon,
        arrays.district,
        arrays.kind,
        zone,
    )


def plan(  # noqa: PLR0913 - what a plan is made of
    model: ServeModel,
    *,
    served: bool,
    fits: tuple[trial.Fit, ...] = (),
    made: datetime = EVENING,
    morning: int = 0,
    snow: np.ndarray = SNOW,
) -> trial_serve.Plan:
    found = directory(model)
    read = trial_serve.read_of(
        DAYS[0], TOP, found, snow, ICE, T7, np.arange(len(snow), dtype=np.int64)
    )
    built = trial_serve.plan_of(
        DAYS[0], morning, SETUP, fits, made, read, found, served, "" if served else "dry"
    )
    # The serving path itself: every district that can take C serves (the held set, which a
    # plan from plan_of holds all of until it is computed, is test_trial_held.py's).
    return replace(built, held=frozenset()) if served else built


def made(  # noqa: PLR0913 - one file's inputs
    model: ServeModel,
    *,
    trial_plan: trial_serve.Plan | None = None,
    at: datetime = EVENING,
    last: PredictionsFile | None = None,
    last_regime: TrialLast | None = None,
    out: list[tuple[int, int, int]] | None = None,
    weather: WeatherClass = WeatherClass.SNOW_WARNING,
) -> PredictionsFile:
    """Every district in ``weather`` on both days, the forecast step read for the first day."""
    classes = np.full((len(world.DISTRICTS), 2), int(weather), dtype=np.int64)
    found = Forecasts({DAYS[0]: {1: forecast(6.0), 2: forecast(0.5)}})
    return forecast_file(
        model,
        classes,
        DAYS,
        at,
        closed_on=lambda _d: None,
        last=last,
        forecasts=found,
        adjust=True,
        trial=trial_plan,
        trial_last=last_regime,
        trial_out=out,
    )


# --- the dry run --------------------------------------------------------------------------


@pytest.mark.parametrize("fits", [(), (fit(),)], ids=["base", "in-season"])
@pytest.mark.parametrize(("at", "morning"), [(EVENING, 0), (MORNING, 1)], ids=["eve", "morn"])
def test_a_dry_plan_changes_no_byte_and_its_c_is_the_job_s_own(
    model: ServeModel, fits: tuple[trial.Fit, ...], at: datetime, morning: int
) -> None:
    out: list[tuple[int, int, int]] = []
    dry = plan(model, served=False, fits=fits, made=at, morning=morning)
    with_plan = made(model, trial_plan=dry, at=at, out=out)
    assert with_plan.to_json_bytes() == made(model, at=at).to_json_bytes()
    assert out, "C was computed for the active districts"
    # The job's own C (trial_issue.c_file) on the file's JSON and the same values at the same
    # points: equal for every active district, to the whole percent (T-N1: tolerance 0).
    job = _job_c(model, with_plan, fits, at)
    assert {k: (a, c) for k, a, c in out} == job


def _job_c(
    model: ServeModel, file: PredictionsFile, fits: tuple[trial.Fit, ...], at: datetime
) -> dict[int, tuple[int, int]]:
    arrays = school_arrays(model.directory.points)
    stamp = file.directory.model_dump(mode="json")
    found_directory = places.Directory(
        school_ids=tuple(f"S{i}" for i in range(len(arrays.lat))),
        district_ids=model.directory.district_ids,
        lat=arrays.lat,
        lon=arrays.lon,
        district=arrays.district,
        kind=arrays.kind,
        generated_on=str(stamp["generated_on"]),
    )
    points = len(SNOW)
    zips = ZipPlaces(
        zone=("America/Chicago",) * points,
        state=(None,) * points,
        region=(None,) * points,
        school_zip=np.arange(points, dtype=np.int64),
    )
    zeros = np.zeros(points)
    inputs = mapping.Inputs(
        s=zeros,
        f=zeros,
        st=zeros,
        c=zeros,
        t=T7,
        storm_hours=np.zeros(points, dtype=np.int64),
        snow=SNOW,
        ice=ICE,
        mixed=np.zeros(points, dtype=np.bool_),
    )
    pair = PairFile(
        day=DAYS[0],
        issue=Issue.EVENING if at < MORNING else Issue.MORNING,
        issued_at=at,
        cycle=TOP,
        predictions_at=file.generated_at.isoformat(),
        directory=stamp,
        zcta_sha256="",
        theirs=cast(Any, None),
        ours=cast(Any, None),
        temp7=T7,
        storm_inputs={},
    )
    setup = trial_issue.Setup(MODEL, SETTINGS, MODEL_ID, fits)
    found = json.loads(file.to_json_bytes())
    cfile = trial_issue.c_file(setup, pair, found, found_directory, zips, inputs, TOP)
    return {row.k: (row.a, row.c_job) for row in cfile.rows}


def test_a_dry_plan_leaves_the_contract_golden_file_byte_for_byte() -> None:
    # The contract golden (tests/predict/golden/synthetic_predictions.json), made again with a
    # dry trial plan on its storm day (switch.json says A): the same bytes. Its world has no class
    # levels, so no day is a storm-class day and C applies to none; the stage-1 golden of the
    # adjusting passes (test_trial_pass.py) and the storm drill are where C is computed.
    def dry(golden: ServeModel, days: list[date]) -> trial_serve.Plan:
        found = directory(golden)
        read = trial_serve.read_of(
            days[0], TOP, found, SNOW, ICE, T7, np.arange(len(SNOW), dtype=np.int64)
        )
        return trial_serve.plan_of(
            days[0], 0, SETUP, (fit(),), EVENING, read, found, False, "switch.json says A"
        )

    out: list[tuple[int, int, int]] = []
    assert test_golden.golden_file(dry, out).to_json_bytes() == test_golden.GOLDEN.read_bytes()
    assert out == []


def test_the_pass_s_predicate_is_the_job_s_on_every_district_day(model: ServeModel) -> None:
    dry = plan(model, served=False)
    for weather in WeatherClass:
        file = made(model, weather=weather)
        found = json.loads(file.to_json_bytes())
        for entry, item in zip(found["districts"], file.districts, strict=True):
            for day_json, day in zip(entry["days"], item.days, strict=True):
                job = trial.active(day_json)
                mine = dry.active(day) if isinstance(day, Forecast) else None
                assert (None if job is None else job.warning) == mine, (weather, day_json)


# --- serving ------------------------------------------------------------------------------


def test_a_served_plan_puts_the_step_last_and_reads_back_to_a(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    out: list[tuple[int, int, int]] = []
    c_file = made(model, trial_plan=served, out=out)
    a_file = made(model)
    again = PredictionsFile.from_json_bytes(c_file.to_json_bytes())
    assert again == c_file
    moved = 0
    for c_entry, a_entry in zip(c_file.districts, a_file.districts, strict=True):
        for c_day, a_day in zip(c_entry.days, a_entry.days, strict=True):
            assert isinstance(c_day, Forecast)
            assert isinstance(a_day, Forecast)
            step = trial_line(c_day)
            if step is None:
                assert c_day == a_day
                continue
            moved += 1
            assert c_day.why.reasons[-1] is step
            assert len(c_day.why.reasons) <= 6
            assert c_day.why.total() == round(c_day.p_no_school * 100)
            assert step.state in {"MO", "KS", "UT"}
            assert step.days == {"MO": 3, "KS": 1}.get(step.state, 0)
            assert c_day.p_delay == min(a_day.p_delay, round(1 - c_day.p_no_school, 2))
            if c_day.p_delay < a_day.p_delay:
                assert step.delay_before == a_day.p_delay
            assert without_trial(c_day) == a_day
    assert moved == sum(1 for _k, a, c in out if a != c)
    assert moved > 0
    # A's kept lines after a C pass are exactly those after an A pass (P-B3).
    assert serve._kept(c_file, model) == serve._kept(a_file, model)
    # Every other reader of A reads the same A through the step: the pass's drift note, the
    # outlook record's published chance (T-N7) and the storm drill's counts of forecast lines.
    assert forecast_adjust.shift_note(c_file) == forecast_adjust.shift_note(a_file)
    districts = 1 + max(entry.district for entry in a_file.districts)
    assert np.array_equal(
        outlook_live.published_percent(c_file, districts, 0),
        outlook_live.published_percent(a_file, districts, 0),
    )
    c_json = json.loads(c_file.to_json_bytes())["districts"]
    a_json = json.loads(a_file.to_json_bytes())["districts"]
    for c_entry, a_entry in zip(c_json, a_json, strict=True):
        for c_day, a_day in zip(c_entry["days"], a_entry["days"], strict=True):
            assert (
                drill._kinds(c_day) & serve.ADJUST_KINDS == drill._kinds(a_day) & serve.ADJUST_KINDS
            )
            assert drill._base(c_day) == drill._base(a_day)


def test_the_job_scores_the_shown_c_and_reads_a_back_from_the_file(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    out: list[tuple[int, int, int]] = []
    c_file = made(model, trial_plan=served, out=out)
    job = _job_c(model, c_file, (fit(),), EVENING)
    assert {k: (a, c) for k, a, c in out} == job


def _previous(file: PredictionsFile) -> dict[int, Any]:
    return {
        entry.district: entry.days[0].previous
        for entry in file.districts
        if isinstance(entry.days[0], Forecast)
    }


def test_no_previous_chance_is_made_across_a_regime_change(model: ServeModel) -> None:
    first = made(model)  # A
    later = EVENING + timedelta(minutes=30)
    switched = plan(model, served=True, fits=(fit(),), made=later)
    on = made(model, trial_plan=switched, at=later, last=first)
    lined = {e.district for e in on.districts if trial_line(cast(Forecast, e.days[0]))}
    assert lined
    # A switch: the chance moved to C, but that is no change in the weather.
    assert all(_previous(on)[k] is None for k in lined)
    regime = TrialLast(on.generated_at, switched.regime)
    # The same regime, a new blend cycle that moves C: a forecast change, so an "Up from".
    later2 = later + timedelta(minutes=30)
    wetter = plan(model, served=True, fits=(fit(),), made=later2, snow=SNOW * 2)
    again = made(model, trial_plan=wetter, at=later2, last=on, last_regime=regime)
    changed = [
        k
        for k in lined
        if round(cast(Forecast, again.districts[k].days[0]).p_no_school * 100)
        != round(cast(Forecast, on.districts[k].days[0]).p_no_school * 100)
    ]
    assert changed
    assert all(_previous(again)[k] is not None for k in changed)
    # After a restart (the last file's regime not known), or another fit, or the morning phase:
    # no new previous chance.
    for regime_now, step in (
        (None, wetter),
        (
            regime,
            plan(
                model,
                served=True,
                fits=(fit(made_at=fit().made_at + timedelta(hours=1)),),
                made=later2,
                snow=SNOW * 2,
            ),
        ),
        (regime, replace(wetter, morning=1)),
    ):
        found = made(model, trial_plan=step, at=later2, last=on, last_regime=regime_now)
        assert all(
            _previous(found)[k] is None
            for k in changed
            if trial_line(cast(Forecast, found.districts[k].days[0]))
        )
    # A revert (or a fall-back pass): A again, and no "Down from" for it.
    back = made(model, at=later2, last=on, last_regime=regime)
    assert all(_previous(back)[k] is None for k in lined)


def test_the_day_before_going_back_to_a_is_a_regime_change(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    on = made(model, trial_plan=served)
    lined = {e.district for e in on.districts if trial_line(cast(Forecast, e.days[0]))}
    later = EVENING + timedelta(days=1)
    # A day later D* is the next day; the day before has no step now.
    moved = serve._trial_lined(on)
    assert {k for k, _d in moved} == lined
    shifted = forecast_file(
        model,
        np.full((len(world.DISTRICTS), 2), int(WeatherClass.SNOW_WARNING), dtype=np.int64),
        DAYS,
        later,
        closed_on=lambda _d: None,
        last=on,
    )
    assert all(_previous(shifted)[k] is None for k in lined)


# --- the latch and the plausibility --------------------------------------------------------


class Broken:
    """A plan whose C raises (a bug): everything else is the plan's."""

    def __init__(self, inner: trial_serve.Plan, failed: list[Exception]) -> None:
        self.inner = inner
        self.failed = failed.append
        self.day, self.served, self.regime = inner.day, inner.served, inner.regime
        self.ok, self.active, self.line = inner.ok, inner.active, inner.line

    def chances(self, *_args: object) -> np.ndarray:
        raise RuntimeError("a trial bug")


def test_a_dry_c_that_raises_changes_nothing_and_a_served_one_raises(model: ServeModel) -> None:
    failed: list[Exception] = []
    dry = Broken(plan(model, served=False), failed)
    out: list[tuple[int, int, int]] = [(9, 9, 9)]
    assert made(model, trial_plan=dry, out=out).to_json_bytes() == made(model).to_json_bytes()  # type: ignore[arg-type]
    assert out == []
    assert len(failed) == 1
    served = Broken(plan(model, served=True, fits=(fit(),)), failed)
    with pytest.raises(RuntimeError, match="a trial bug"):
        made(model, trial_plan=served)  # type: ignore[arg-type]


def test_a_wild_key_fails_plausibility_and_a_low_one_passes(model: ServeModel) -> None:
    # Stage 3: the stage-2 national check became the held set (test_trial_held.py), judged
    # state by state on the serving model's own clauses.
    anchor = model.anchor
    assert anchor is not None
    rules = anchor.settings.plausibility

    def failing(c: np.ndarray, a: np.ndarray, days: np.ndarray) -> tuple[str, ...]:
        assert anchor is not None
        return serve._adjust_check(anchor, c, a, days, 0).failing

    judge = trial_serve.Judge(
        failing=failing,
        bars=trial_serve.Bars(
            rules.advisory_mean, rules.advisory_p99, rules.advisory_warning_mean, rules.district_max
        ),
        adjusting=True,
    )
    count = len(model.directory.district_ids)
    evidence: dict[str, Any] = {
        "state_days": {"MO": 3, "KS": 3},
        "state_neff": {"MO": 25.0, "KS": 25.0},
    }
    # C under A everywhere never fails: a clause fails only where C comes to more than A.
    low = plan(
        model, served=True, fits=(fit(keys={"MO|2025-26": -4.0, "KS|2025-26": -4.0}, **evidence),)
    )
    found = trial_serve.held_of(low, model.adjust_check, judge, SETTINGS.serving, count)
    assert found.why is None
    assert found.states["MO"] == found.states["KS"] == trial_serve.SERVES
    # A key near the bound in a state with many alert days: held by the key bound, and judged
    # on its own clauses past it, held whole by them.
    wild = plan(
        model, served=True, fits=(fit(keys={"MO|2025-26": 4.0, "KS|2025-26": 4.0}, **evidence),)
    )
    found = trial_serve.held_of(wild, model.adjust_check, judge, SETTINGS.serving, count)
    assert found.why is not None
    assert found.states["MO"] == "key +4.00 over +1.0"
    wide = SETTINGS.serving.model_copy(update={"max_state_key": 4.0})
    found = trial_serve.held_of(wild, model.adjust_check, judge, wide, count)
    assert found.why is not None
    assert "advisory_mean" in found.states["MO"]
    assert set(trial_serve.candidates(wild)) <= found.districts
    assert "cannot be judged" in str(trial_serve.held_of(low, None, judge, wide, count).why)


# --- the issue window, the parity gate and the record --------------------------------------


@pytest.mark.parametrize(
    ("at", "issue"),
    [
        ("2026-12-11T02:29:59", None),
        ("2026-12-11T02:30:00", "evening"),
        ("2026-12-11T03:00:00", "evening"),
        ("2026-12-11T03:00:01", None),
        ("2026-12-11T10:37:00", "morning"),
    ],
)
def test_the_beside_record_is_only_for_files_the_pairs_job_can_pair(
    at: str, issue: str | None
) -> None:
    found = trial_serve.issue_of(world.utc(at), timedelta(minutes=30))
    assert (None if found is None else found[1]) == issue


def _verdicts(days: list[str], faults: int = 0) -> list[dict[str, Any]]:
    return [
        {"day": d, "issue": "evening", "verdict": "fault" if i < faults else "compared"}
        for i, d in enumerate(days)
    ]


def test_the_parity_gate_needs_four_recent_compared_issues_and_no_fault() -> None:
    serving = SETTINGS.serving
    day = date(2026, 12, 18)
    recent = ["2026-12-17", "2026-12-16", "2026-12-15", "2026-12-14"]
    assert trial_serve.parity_gate(_verdicts(recent), day, serving) is None
    assert "only 3" in str(trial_serve.parity_gate(_verdicts(recent[:3]), day, serving))
    assert "fault" in str(trial_serve.parity_gate(_verdicts(recent, faults=1), day, serving))
    # Old verdicts (past the last 10 school days) do not count: a gate filled long ago is shut.
    old = ["2026-11-20", "2026-11-19", "2026-11-18", "2026-11-17"]
    assert "only 0" in str(trial_serve.parity_gate(_verdicts(old), day, serving))
    # Explained and none issues are not compared issues.
    none = [{"day": d, "issue": "evening", "verdict": "none"} for d in recent]
    assert "only 0" in str(trial_serve.parity_gate(none, day, serving))


def _reads(file: PredictionsFile) -> dict[tuple[int, date], int]:
    """A made-up A that C reads, 5 points under A as published, on every storm-class day."""
    return {
        (entry.district, day): round(item.p_no_school * 100) - 5
        for entry in file.districts
        for day, item in zip(file.days, entry.days, strict=True)
        if isinstance(item, Forecast)
    }


def test_the_record_is_written_for_the_issue_s_own_day_only(model: ServeModel) -> None:
    run = trial_serve.TrialRun(SETUP, "", None, clock=lambda: 0.0)
    at = world.utc("2026-01-14T02:37:00")
    dry = plan(model, served=False, made=at)
    out: list[tuple[int, int, int]] = []
    file = made(model, trial_plan=dry, at=at, out=out)
    record = run.record(file, dry, out, "content-1", _reads(file))
    assert record is not None
    body = json.loads(record)
    assert (body["day"], body["issue"], body["served"], body["morning"]) == (
        "2026-01-14",
        "evening",
        "A",
        0,
    )
    assert body["columns"] == ["k", "a", "c", "snow", "ice"]
    assert [row[:3] for row in body["districts"]] == [list(x) for x in sorted(out)]
    assert body["generated_at"] == "2026-01-14T02:37:00Z"
    # The A that C reads beside A as published, for every district C applies to.
    assert body["reads"] == [[k, a - 5] for k, a, _c in sorted(out)]


def test_a_file_the_job_may_pair_with_no_c_of_its_own_records_what_c_reads(
    model: ServeModel,
) -> None:
    """The pairs job pairs the newest file at the issue, which may be one the pass made no C
    for: its record holds the A that C reads and nothing else, and the job makes its C on it."""
    run = trial_serve.TrialRun(SETUP, "", None, clock=lambda: 0.0)
    at = world.utc("2026-01-14T02:37:00")
    dry = plan(model, served=False, made=at)
    out: list[tuple[int, int, int]] = []
    file = made(model, trial_plan=dry, at=at, out=out)
    late = made(model, trial_plan=dry, at=EVENING)
    morning = made(model, at=MORNING)
    cases = (
        # On a day before (Dec 24's evening: D* is the day before), out of the window, no plan.
        (file, replace(dry, day=DAYS[1]), "not at an issue", 0),
        (late, dry, "not at an issue", 0),
        (morning, None, "", 1),
    )
    for one, found, why, phase in cases:
        record = run.record(one, found, out, "content-1", _reads(one))
        assert record is not None
        body = json.loads(record)
        assert body == {
            "schema_version": 3,
            "generated_at": trial_issue.zulu(one.generated_at),
            "day": "2026-01-14",
            "morning": phase,
            "why": why,
            "model": MODEL_ID,
            "read": {"ready": False},
            "directory": {**one.directory.model_dump(mode="json"), "content": "content-1"},
            "reads": [[k, a] for (k, day), a in sorted(_reads(one).items()) if day == DAYS[0]],
        }
        # The job's reader of a pass's own C says so; it is no record of one.
        with pytest.raises(trial_issue.TrialFileError, match="made no C of its own"):
            trial_issue.record_of(record)
    # Out of C's phase, on a day no district is active, with no setup: no record at all.
    for moment in ("2026-01-14T01:37:00", "2026-01-14T12:07:00"):
        early = made(model, at=world.utc(moment))
        assert run.record(early, None, out, "content-1", _reads(early)) is None
    calm = made(model, at=at, weather=WeatherClass.NONE)
    assert run.record(calm, None, (), "content-1", _reads(calm)) is None
    unloaded = trial_serve.TrialRun(None, "", None, clock=lambda: 0.0)
    assert unloaded.record(file, dry, out, "content-1", _reads(file)) is None


def test_a_step_is_a_trial_reason_of_the_district_s_state(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    step = served.line(1, 7, None)
    assert step == TrialReason(kind="trial", points=7, state="MO", days=3)


# --- stage 3: the held set in the file's making --------------------------------------------


def _day_json(file: PredictionsFile, k: int) -> list[Any]:
    found: list[Any] = json.loads(file.to_json_bytes())["districts"][k]["days"]
    return found


def test_a_held_district_carries_no_step_and_its_day_is_a_s_byte_for_byte(
    model: ServeModel,
) -> None:
    served = plan(model, served=True, fits=(fit(),))
    out: list[tuple[int, int, int]] = []
    kept: dict[tuple[int, date], Forecast] = {}
    held = replace(served, held=frozenset({1}))
    c_file = forecast_file(
        model,
        np.full((len(world.DISTRICTS), 2), int(WeatherClass.SNOW_WARNING), dtype=np.int64),
        DAYS,
        EVENING,
        closed_on=lambda _d: None,
        last=None,
        forecasts=Forecasts({DAYS[0]: {1: forecast(6.0), 2: forecast(0.5)}}),
        adjust=True,
        trial=held,
        trial_out=out,
        trial_a=kept,
    )
    a_file = made(model)
    moved = {k for k, a, c in out if a != c}
    assert 1 in moved  # C would move it: the hold is what keeps it at A
    assert _day_json(c_file, 1) == _day_json(a_file, 1)
    stepped = {
        e.district for e in c_file.districts if trial_line(cast(Forecast, e.days[0])) is not None
    }
    assert stepped == moved - {1}
    # A's day of every stepped cell is kept as the pass made it, and reads back from the file.
    assert set(kept) == {(k, DAYS[0]) for k in stepped}
    for (k, _day), a_day in kept.items():
        assert a_day == a_file.districts[k].days[0]
        shown = cast(Forecast, c_file.districts[k].days[0])
        assert without_trial(shown).p_no_school == a_day.p_no_school
        assert without_trial(shown).p_delay == a_day.p_delay
        assert without_trial(shown).why == a_day.why


def test_c_is_noted_for_every_active_district_held_or_not(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    every: list[tuple[int, int, int]] = []
    none: list[tuple[int, int, int]] = []
    made(model, trial_plan=served, out=every)
    all_held = replace(served, held=None)
    c_file = made(model, trial_plan=all_held, out=none)
    assert every == none
    assert every
    assert c_file.to_json_bytes() == made(model).to_json_bytes()


def test_a_district_from_held_to_served_makes_no_previous_chance(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    first = made(model, trial_plan=replace(served, held=frozenset({1})))
    regime = TrialLast(first.generated_at, served.regime)
    later = EVENING + timedelta(minutes=30)
    now_served = plan(model, served=True, fits=(fit(),), made=later)
    on = made(model, trial_plan=now_served, at=later, last=first, last_regime=regime)
    day = cast(Forecast, on.districts[1].days[0])
    assert trial_line(day) is not None
    assert round(day.p_no_school * 100) != round(
        cast(Forecast, first.districts[1].days[0]).p_no_school * 100
    )
    assert day.previous is None  # A to C is no change in the weather


def test_a_district_from_served_to_held_makes_no_previous_chance(model: ServeModel) -> None:
    served = plan(model, served=True, fits=(fit(),))
    first = made(model, trial_plan=served)
    assert trial_line(cast(Forecast, first.districts[1].days[0])) is not None
    regime = TrialLast(first.generated_at, served.regime)
    later = EVENING + timedelta(minutes=30)
    held = replace(plan(model, served=True, fits=(fit(),), made=later), held=frozenset({1}))
    back = made(model, trial_plan=held, at=later, last=first, last_regime=regime)
    day = cast(Forecast, back.districts[1].days[0])
    assert trial_line(day) is None
    assert day.previous is None  # C to A is no change in the weather either


def test_the_frozen_header_names_no_trial_when_every_moved_district_is_held(
    model: ServeModel,
) -> None:
    served = plan(model, served=True, fits=(fit(),))
    out: list[tuple[int, int, int]] = []
    made(model, trial_plan=served, out=out)
    moved = frozenset(k for k, a, c in out if a != c)
    assert moved
    lined = SimpleNamespace(trial_plan=served, trial_out=out)
    assert cli._trial_frozen(lined) == f"C {served.regime}"  # type: ignore[arg-type]
    every = SimpleNamespace(trial_plan=replace(served, held=moved), trial_out=out)
    assert cli._trial_frozen(every) is None  # type: ignore[arg-type]
    unknown = SimpleNamespace(trial_plan=replace(served, held=None), trial_out=out)
    assert cli._trial_frozen(unknown) is None  # type: ignore[arg-type]


def _judge(model: ServeModel) -> trial_serve.Judge:
    anchor = model.anchor
    assert anchor is not None
    rules = anchor.settings.plausibility

    def failing(c: np.ndarray, a: np.ndarray, days: np.ndarray) -> tuple[str, ...]:
        assert anchor is not None
        return serve._adjust_check(anchor, c, a, days, 0).failing

    return trial_serve.Judge(
        failing=failing,
        bars=trial_serve.Bars(
            rules.advisory_mean, rules.advisory_p99, rules.advisory_warning_mean, rules.district_max
        ),
        adjusting=True,
    )


def _switch(served: str) -> trial.SwitchState:
    return trial.SwitchState(
        rule=SETUP.rule_sha,
        model=SETUP.model_id,
        winter="2025-26",
        served=served,
        through=date(2026, 1, 13),
        parity=tuple(
            {"day": f"2026-01-{d:02d}", "issue": "evening", "verdict": "compared"}
            for d in (9, 12, 13, 13)
        ),
    )


def _run_plan(
    model: ServeModel, served: str, fits: tuple[trial.Fit, ...], content: str = "content-1"
) -> tuple[trial_serve.TrialRun, trial_serve.Plan | None]:
    found = directory(model)

    def blend(_d: trial_read.PassDirectory, day: date, top: datetime) -> trial_read.BlendRead:
        return trial_serve.read_of(
            day, top, found, SNOW, ICE, T7, np.arange(len(SNOW), dtype=np.int64)
        )

    reader = trial_serve.ScriptedRead(
        files=lambda: trial_serve.files_of(_switch(served), fits), blend=blend
    )
    run = trial_serve.TrialRun(SETUP, "", reader, clock=lambda: 0.0)
    run.start(found, DAYS, EVENING, 1)
    return run, run.plan(model, EVENING, True, _judge(model), content)


EVIDENCE: dict[str, Any] = {"state_days": {"MO": 3, "KS": 3}, "state_neff": {"MO": 25.0, "KS": 2.0}}


def test_a_dry_plan_carries_the_held_set_and_its_line_names_the_states(model: ServeModel) -> None:
    run, found = _run_plan(model, "A", (fit(keys={"MO|2025-26": -2.0}, **EVIDENCE),))
    assert found is not None
    assert not found.served
    assert found.why == "switch.json says A"
    assert found.held is not None
    assert found.verdicts == {
        "MO": trial_serve.SERVES,
        "KS": "an effective count of 2.0 of 20",
        "UT": "0 alert days of 3",
    }
    assert found.least == (3, 20.0, 1.0)
    out: list[tuple[int, int, int]] = []
    made(model, trial_plan=found, out=out)
    run.counted(found, out)
    line = run.line(found, out, 0.0)
    # A dry line says where C would serve, never that it serves (words review).
    assert "held at A (MO would serve; KS held: an effective count of 2.0 of 20" in line
    assert "MO serves" not in line
    assert line.endswith("would serve A (switch.json says A)")
    assert run.health["states"] == ["MO"]
    assert run.health["held"] == sum(1 for k, _a, _c in out if found.held_at(k))


def test_a_served_switch_with_no_live_state_is_dry_with_the_first_reason(
    model: ServeModel,
) -> None:
    quiet = {"state_days": {"MO": 2}, "state_neff": {"MO": 25.0}}
    _run, found = _run_plan(model, "C", (fit(keys={"MO|2025-26": -2.0}, **quiet),))
    assert found is not None
    assert not found.served
    assert found.why == "no state has 3 alert days and an effective count of 20 this winter"
    assert found.held == frozenset(trial_serve.candidates(found))
    _run, ok = _run_plan(model, "C", (fit(keys={"MO|2025-26": -2.0}, **EVIDENCE),))
    assert ok is not None
    assert ok.served
    assert ok.held == frozenset({0, 4})  # KS (its count) and UT (no days)


def test_a_plan_whose_read_is_of_another_directory_than_the_serving_model_s_serves_a(
    model: ServeModel,
) -> None:
    # DECISIONS3 1 (safety B1): the read and the plan's districts index the directory the worker
    # was handed; a serving model of another content would index another edition. Served A,
    # with no held set computed.
    run, found = _run_plan(
        model, "C", (fit(keys={"MO|2025-26": -2.0}, **EVIDENCE),), content="content-2"
    )
    assert found is not None
    assert not found.served
    assert found.why == trial_serve.OTHER_DIRECTORY
    assert found.held is None
    assert run.held_set is None
    assert all(found.held_at(k) for k in range(len(found.states)))


def test_the_record_is_schema_3_with_its_held_rows_least_and_state_verdicts(
    model: ServeModel,
) -> None:
    run, found = _run_plan(model, "C", (fit(keys={"MO|2025-26": -2.0}, **EVIDENCE),))
    assert found is not None
    assert found.served
    at = world.utc("2026-01-14T02:37:00")
    found = replace(found, held=frozenset({0, 4, 2}), inside=frozenset({2}))
    out: list[tuple[int, int, int]] = []
    file = made(model, trial_plan=found, at=at, out=out)
    reads = _reads(file)
    record = run.record(file, found, out, "content-1", reads)
    assert record is not None
    body = json.loads(record)
    assert body["schema_version"] == trial_serve.RECORD_SCHEMA == 3
    assert body["least"] == {"days": 3, "neff": 20.0, "key": 1.0}
    ks = [row[0] for row in body["districts"]]
    assert body["held"] == sorted(k for k in ks if k in {0, 2, 4})
    assert body["inside"] == [2]
    assert body["states"] == {s: found.verdicts[s] for s in {str(found.states[k]) for k in ks}}
    # The job reads it back as it was written.
    read = trial_issue.record_of(record)
    assert (read.schema, read.least, read.held, read.inside) == (
        3,
        (3, 20.0, 1.0),
        frozenset(body["held"]),
        frozenset({2}),
    )
    assert read.reads == {k: reads[(k, DAYS[0])] for k in ks}
    # No held set (it failed, or another directory): every row is held, under the settings.
    none = run.record(
        file, replace(found, held=None, least=None, inside=frozenset()), out, "c", reads
    )
    assert none is not None
    whole = json.loads(none)
    assert whole["held"] == ks
    assert whole["least"] == {"days": 3, "neff": 20.0, "key": 1.0}
    # Words review: the board's Why column says the plan judged no state, not "held".
    assert set(whole["states"].values()) == {trial_serve.NOT_JUDGED_HERE}
    assert "held" not in trial_serve.NOT_JUDGED_HERE
    # A state none of whose active districts can take C has no verdict of its own.
    other = run.record(file, replace(found, verdicts={}), out, "c", reads)
    assert other is not None
    assert set(json.loads(other)["states"].values()) == {"no district that can take C"}

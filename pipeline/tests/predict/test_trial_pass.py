"""C on the real pass (stage 2, docs/predict.md "The trial on the passes"): the dry run publishes
the bytes the pass publishes with no trial at all, every trial step that fails serves A and
still freezes, the pass never waits while the copy it holds says A, the read is of the pass's
own directory, and a served pass publishes C with its step and its beside record. Every alert,
district, value and file here is made up."""

import hashlib
import json
from collections.abc import Callable
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Final

import numpy as np
import pytest

from predict import nine_pm, world
from predict import test_forecast_adjust as fa_test
from predict import test_frozen as fz
from predict.test_publish import MemoryHost
from snowlight.predict import (
    cli,
    forecast_adjust,
    frozen,
    outlook_live,
    outlook_record,
    serve,
    trial,
    trial_guard,
    trial_read,
    trial_serve,
)
from snowlight.predict.config import PredictConfig
from snowlight.predict.forecast_values import NO_FORECASTS, Forecasts
from snowlight.predict.trial_read import BlendRead, Files, PassDirectory
from snowlight.schemas.predictions import (
    Forecast,
    NoThreat,
    PredictionsFile,
    StateRecordBase,
    trial_line,
    without_trial,
)

KEY = "v1/predictions/latest.json"
RECORD = "v1/predictions/trial-pass.json"
TIMES = (
    "2026-01-14T02:10:00",
    "2026-01-14T02:40:00",
    "2026-01-14T03:35:00",
    "2026-01-14T10:40:00",
    "2026-01-14T11:15:00",
    "2026-01-14T13:40:00",
)
"""Before the evening phase, in its issue window, after it, the morning's window and after."""
SETTINGS = trial.load_settings()
MODEL = trial.load_model(SETTINGS.model.sha256)
SETUP = trial_serve.Setup(
    SETTINGS, MODEL, trial.model_sha256(SETTINGS), trial.rule_sha256(SETTINGS)
)
FIT = trial.Fit(
    through=date(2026, 1, 12),
    made_at=datetime(2026, 1, 13, 12, tzinfo=world.utc("2026-01-13T12:00:00").tzinfo),
    winter="2025-26",
    model=SETUP.model_id,
    beta=tuple(float(v) for v in MODEL.beta),
    keys={"MO|2025-26": 0.9},
    rows=40,
    days=3,
    state_days={"MO": 3},
    state_neff={"MO": 25.0},
).sealed()


def switch(served: str = "C", **changed: Any) -> trial.SwitchState:
    """switch.json of the committed rule and model, checked through Jan 13, with four clean
    compared issues in the last school days."""
    parity = tuple(
        {"day": f"2026-01-{d:02d}", "issue": "evening", "verdict": "compared"}
        for d in (9, 12, 13, 13)
    )
    found = trial.SwitchState(
        rule=SETUP.rule_sha,
        model=SETUP.model_id,
        winter="2025-26",
        served=served,
        through=date(2026, 1, 13),
        parity=parity,
    )
    return replace(found, **changed)


def blend(directory: PassDirectory, day: date, top: datetime) -> BlendRead:
    points = len(directory.lat)
    snow = np.linspace(1.0, 9.0, points)
    return trial_serve.read_of(
        day,
        top,
        directory,
        snow,
        np.full(points, 0.02),
        np.full(points, 20.0),
        np.arange(points, dtype=np.int64),
    )


def trial_run(
    files: Callable[[], Files | str],
    read: Callable[[PassDirectory, date, datetime], BlendRead | str] = blend,
) -> trial_serve.TrialRun:
    reader = trial_serve.ScriptedRead(files=files, blend=read)
    return trial_serve.TrialRun(SETUP, "", reader, clock=lambda: 0.0)


KNOWN_DAYS = (1.0, 0.3, 0.1)
"""Each district's alert days a winter by class in the served world (:func:`known_pass`)."""


def known_pass(
    folder: Path | None, clock: fz.Clock, host: MemoryHost, *, unknown: tuple[str, ...] = ()
) -> cli.Pass:
    """The adjusting pass with each district's exposure known (the stage-1 world has none, so
    stage 3 holds every district there: a state with no district of known exposure never
    serves C), but the ``unknown`` LEAIDs'. Missouri then passes its own clauses at the fit's
    key and C serves there."""
    run = fz.adjusting_pass(folder, clock, host)
    anchor = run.anchor
    assert anchor is not None
    known = {leaid: KNOWN_DAYS for leaid in world.DISTRICTS if leaid not in unknown}
    # Each class's reference days are the districts' own, so no exposure offset moves A.
    reference = dict(zip(("advisory", "warning", "cold"), KNOWN_DAYS, strict=True))
    exposure = replace(anchor.exposure, districts=known, f_ref=reference)
    run.anchor = replace(anchor, exposure=exposure)
    return run


def passes(
    folder: Path | None,
    make_trial: Callable[[], trial_serve.TrialRun | None],
    *,
    known: bool = False,
    inches: float | None = None,
) -> tuple[list[bytes], cli.Pass, MemoryHost]:
    """The :data:`TIMES`' passes and what each published; ``inches``: the snow follow on as the
    committed config has it (the world's is off, so no no-alert day rises there), with that much
    snow forecast at every district on every day."""
    clock = fz.Clock(TIMES[0])
    host = MemoryHost()
    run = (known_pass if known else fz.adjusting_pass)(folder, clock, host)
    run.trial = make_trial()
    if inches is not None:
        deep = {i: fa_test.forecast(inches) for i in range(len(world.DISTRICTS))}
        run.forecast = lambda _model, days, _now: Forecasts(dict.fromkeys(days, deep))
        assert run.anchor is not None
        follow = replace(forecast_adjust.AdjustSettings.of(PredictConfig.load()), timing_bus=False)
        run.anchor = replace(run.anchor, adjust=follow)
    published: list[bytes] = []
    for at in TIMES:
        clock.to(at)
        assert cli.one_pass(run, grid=True) == 0
        published.append(host.files[KEY])
    return published, run, host


def _lined(data: bytes) -> bool:
    found = PredictionsFile.from_json_bytes(data)
    return any(
        trial_line(day) is not None
        for entry in found.districts
        for day in entry.days
        if isinstance(day, Forecast)
    )


def _frozen(folder: Path) -> dict[str, bytes]:
    return {str(p.relative_to(folder)): p.read_bytes() for p in folder.rglob("*") if p.is_file()}


def _state(run: cli.Pass) -> dict[str, Any]:
    found = run.state.as_json()
    found.pop("trial_health", None)
    found.pop("trial_reads", None)  # the A that C reads, kept for a failed read: the trial's own
    return found


def test_a_dry_run_publishes_and_freezes_the_bytes_of_a_pass_with_no_trial(
    tmp_path: Path,
) -> None:
    plain, plain_run, plain_host = passes(tmp_path / "plain", lambda: None)
    dry, dry_run, dry_host = passes(
        tmp_path / "dry", lambda: trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    )
    assert dry == plain
    assert _frozen(tmp_path / "dry") == _frozen(tmp_path / "plain")
    assert _state(dry_run) == _state(plain_run)
    assert dry_run.state.trial_health["served"] == "A"
    # The beside record went up with the file made in the evening issue's window, and only then.
    assert RECORD in dry_host.files
    assert RECORD not in plain_host.files
    record = json.loads(dry_host.files[RECORD])
    assert (record["served"], record["why"]) == ("A", "switch.json says A")
    assert {k: v for k, v in plain_host.files.items() if k != RECORD} == {
        k: v for k, v in dry_host.files.items() if k != RECORD
    }


STAGE_ONE = json.loads((Path(__file__).parent / "golden" / "stage1_trial_off.json").read_text())
"""What the stage-1 code (before the trial on the passes) published on these passes and on the
storm drill's story (golden/stage1_trial_off.json, written once with that code). A's files have
since said where a winter alert is out now on a day it does not count for (``why.alert_out``,
Dec 14, 2026): the passes are read with that flag cleared (:func:`stage_one`)."""


def stage_one(published: list[bytes]) -> list[str]:
    """The passes' digests with ``why.alert_out`` cleared (:func:`world.before_alert_out`: the
    only thing they may differ in from the stage-1 bytes). The three morning passes say it: the
    advisory is still out, and their second day (Jan 15) has no class."""
    assert [world.says_alert_out(data) for data in published] == [False] * 3 + [True] * 3
    return [_digest(world.before_alert_out(data)) for data in published]


@pytest.fixture(autouse=True)
def _outside_a_github_job(monkeypatch: pytest.MonkeyPatch) -> None:
    """The golden was written outside a GitHub job, where the frozen header's run id and commit
    (``GITHUB_RUN_ID``, ``GITHUB_SHA``) are unset; every pass here runs the same way, in CI too."""
    monkeypatch.delenv("GITHUB_RUN_ID", raising=False)
    monkeypatch.delenv("GITHUB_SHA", raising=False)


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


@pytest.fixture
def read_at_nine(monkeypatch: pytest.MonkeyPatch) -> None:
    """The passes read each day's forecast from its 9 PM snapshot alone, as the stage-1 code did
    (:mod:`predict.nine_pm`): since Dec 21, 2026 an earlier pass reads it too, on purpose."""
    nine_pm.put_back(monkeypatch)


@pytest.fixture
def before_the_levels(monkeypatch: pytest.MonkeyPatch) -> None:
    """The class levels before Dec 22, 2026, as the stage-1 code served them
    (:func:`world.before_dec_22`): since then an alert day starts higher, on purpose."""
    monkeypatch.setattr(world, "CONFIG", world.before_dec_22(world.CONFIG))
    monkeypatch.setattr(fa_test, "CONFIG", world.before_dec_22(fa_test.CONFIG))


def _c_of_each_pass(
    monkeypatch: pytest.MonkeyPatch, *, unread: frozenset[str]
) -> tuple[list[dict[int, tuple[int, int]]], list[dict[str, Any] | None], cli.Pass]:
    """What each of the :data:`TIMES`' passes made C of: {district: (A as published, C)}, and the
    beside record it wrote; the passes at ``unread`` read no forecast."""
    seen: list[dict[int, tuple[int, int]]] = []
    records: list[dict[str, Any] | None] = []
    real = trial_serve.TrialRun.record

    def kept(run: trial_serve.TrialRun, made: Any, plan: Any, out: Any, *rest: Any) -> Any:
        seen.append({k: (a, c) for k, a, c in out})
        found = real(run, made, plan, out, *rest)
        records.append(None if found is None else json.loads(found))
        return found

    with monkeypatch.context() as patch:
        patch.setattr(trial_serve.TrialRun, "record", kept)
        clock = fz.Clock(TIMES[0])
        run = known_pass(None, clock, MemoryHost())
        read = run.forecast
        assert read is not None

        def sometimes(model: Any, days: Any, now: datetime) -> Any:
            assert read is not None
            return NO_FORECASTS if f"{now:%Y-%m-%dT%H:%M:%S}" in unread else read(model, days, now)

        run.forecast = sometimes
        run.trial = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
        for at in TIMES:
            clock.to(at)
            assert cli.one_pass(run, grid=True) == 0
    return seen, records, run


@pytest.mark.parametrize("unread", [frozenset(), frozenset(TIMES[2:4])], ids=["read", "failed"])
def test_the_levels_of_dec_22_change_no_c_on_any_pass(
    monkeypatch: pytest.MonkeyPatch, unread: frozenset[str]
) -> None:
    # The same passes at the levels before that day and at today's: C on every active district of
    # every pass is the same, two failed forecast reads in a row included, while A as published
    # moved; the record holds the A C read, which is A as published was.
    with monkeypatch.context() as patch:
        patch.setattr(world, "CONFIG", world.before_dec_22(world.CONFIG))
        patch.setattr(fa_test, "CONFIG", world.before_dec_22(fa_test.CONFIG))
        before, old_records, old = _c_of_each_pass(monkeypatch, unread=unread)
    now, records, run = _c_of_each_pass(monkeypatch, unread=unread)
    assert [{k: c for k, (_a, c) in one.items()} for one in now] == [
        {k: c for k, (_a, c) in one.items()} for one in before
    ]
    assert sum(len(one) for one in now) > 0
    moved = [k for a, b in zip(now, before, strict=True) for k in a if a[k][0] != b[k][0]]
    assert moved
    compared = 0
    for one, was in zip(records, old_records, strict=True):
        assert (one is None) == (was is None)
        if one is None or was is None:
            continue
        assert one["reads"] == was["reads"]
        if one["read"]["ready"]:
            assert [row[2:] for row in one["districts"]] == [row[2:] for row in was["districts"]]
            compared += 1
    assert compared > 0
    # The A that C reads is kept in the private state for the next read that fails.
    assert run.state.trial_reads["days"]
    assert run.trial is not None
    assert run.trial.latched is None
    assert old.trial is not None
    assert old.trial.latched is None


def test_a_model_at_the_earlier_levels_that_does_not_build_serves_a_and_latches_the_trial(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    real = serve.build_model

    def broken(*args: Any, **named: Any) -> Any:
        if named.get("steps") is False:
            raise MemoryError("made up")
        return real(*args, **named)

    plain, _plain_run, _host = passes(None, lambda: None, known=True)
    monkeypatch.setattr(serve, "build_model", broken)
    files = trial_serve.files_of(switch("C"), (FIT,))
    served, run, host = passes(None, lambda: trial_run(lambda: files), known=True)
    assert run.trial is not None
    assert run.trial.latched is not None
    assert RECORD not in host.files  # the A that C reads is not known: nothing said of it
    assert not any(_lined(data) for data in served)
    assert len(served) == len(plain) == len(TIMES)
    said = capsys.readouterr().err
    assert "the model at the earlier levels: MemoryError" in said


def _failing_from(monkeypatch: pytest.MonkeyPatch, nth: int) -> None:
    """The model at the earlier levels raises on every no-alert day, from the ``nth`` file made
    on (0: the first): the served model never does."""
    earlier: list[Any] = []
    build, no_alert, file = serve.build_model, serve._no_alert, serve.forecast_file
    made = [0]

    def built(*args: Any, **named: Any) -> Any:
        found = build(*args, **named)
        if named.get("steps") is False:
            earlier.append(found)
        return found

    def raising(model: Any, *args: Any) -> Any:
        of = [m for one in earlier for m in (one, one.class_model)]
        if made[0] > nth and any(model is one for one in of):
            raise ArithmeticError("made up")
        return no_alert(model, *args)

    def counted(*args: Any, **named: Any) -> Any:
        made[0] += 1
        return file(*args, **named)

    monkeypatch.setattr(serve, "build_model", built)
    monkeypatch.setattr(serve, "_no_alert", raising)
    monkeypatch.setattr(cli, "forecast_file", counted)


def _calm(data: bytes) -> dict[tuple[int, date], float]:
    """The file's chances on its days with no alert class."""
    found = PredictionsFile.from_json_bytes(data)
    return {
        (entry.district, day): item.p_no_school
        for entry in found.districts
        for day, item in zip(found.days, entry.days, strict=True)
        if isinstance(item, Forecast)
        and getattr(item.why.base, "alert", None) is None
        and getattr(item.why.base, "weather", None) is None
    }


@pytest.mark.parametrize("nth", [0, 3], ids=["first file", "a later file"])
def test_a_model_at_the_earlier_levels_that_fails_on_a_no_alert_day_never_darkens_a_pass(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], nth: int
) -> None:
    # As where that model does not build: every pass publishes, with every no-alert day of the
    # file on the served model from then on, and the trial is off for the run and says why.
    files = trial_serve.files_of(switch("C"), (FIT,))
    plain, sound, _host = passes(None, lambda: trial_run(lambda: files), known=True, inches=12.0)
    assert sound.trial is not None
    assert sound.trial.latched is None
    assert any(_lined(data) for data in plain)
    real = serve.build_model

    def unbuilt(*args: Any, **named: Any) -> Any:
        if named.get("steps") is False:
            raise MemoryError("made up")
        return real(*args, **named)

    with monkeypatch.context() as patch:
        patch.setattr(serve, "build_model", unbuilt)
        alone, _run, _host = passes(None, lambda: None, known=True, inches=12.0)
    capsys.readouterr()
    _failing_from(monkeypatch, nth)
    made, run, _host = passes(None, lambda: trial_run(lambda: files), known=True, inches=12.0)
    said = capsys.readouterr().err
    assert len(made) == len(TIMES)  # one_pass gave 0 on each: none went dark
    assert "the model at the earlier levels: ArithmeticError" in said
    assert run.trial is not None
    assert run.trial.latched == "the A that C reads: ArithmeticError"
    assert run.state.trial_reads == {}
    assert [data == was for data, was in zip(made[:nth], plain, strict=False)] == [True] * nth
    assert not any(_lined(data) for data in made[nth:])
    told = 0
    for data, was, other in zip(made[nth:], plain[nth:], alone[nth:], strict=True):
        assert _calm(data) == _calm(other)  # one model for the whole file, never some of each
        told += _calm(other) != _calm(was)
    assert told  # and the two models' no-alert days are not the same


@pytest.mark.usefixtures("read_at_nine", "before_the_levels")
def test_a_dry_run_publishes_and_freezes_the_stage_1_bytes(tmp_path: Path) -> None:
    # Byte for byte what the code before stage 2 published and froze on these passes, while the
    # dry run computes C on every one of them in its phases.
    made = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    dry, _run, host = passes(tmp_path, lambda: made)
    assert stage_one(dry) == STAGE_ONE["adjusting_passes"]
    assert {k: _digest(v) for k, v in _frozen(tmp_path).items()} == STAGE_ONE["adjusting_frozen"]
    assert made.health["served"] == "A"
    assert RECORD in host.files


INSIDE: Final = {
    "judge": "the held set",
    "c_means": "the held set",
    "evidence": "the held set",
    "candidates": "the held set",
    "step_read": "the C file",
}
"""The steps inside a guarded step, by the guard that latches on them (safety review)."""
SAID: Final = frozenset({"line_served", "counted_served", "states_said"})
"""A served pass's line and counts (safety review: said once its C file is made)."""


@pytest.mark.parametrize(
    "step",
    [
        "start",
        "plan",
        "record",
        "projected",
        "dry_build",
        "regime",
        "c_file",
        "line",
        "held",
        "held_cell",
        "record_held",
        "counted",
        "judge",
        "c_means",
        "evidence",
        "candidates",
        "step_read",
        "line_served",
        "counted_served",
        "states_said",
    ],
)
def test_every_trial_step_that_fails_serves_a_and_freezes(
    tmp_path: Path, step: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    served = step in {"projected", "c_file", "regime", "held", "held_cell", *INSIDE, *SAID}
    plain, _run, _host = passes(tmp_path / "plain", lambda: None, known=served)

    def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError(f"{step} broke")

    say = "C" if served else "A"
    made = lambda: trial_run(lambda: trial_serve.files_of(switch(say), (FIT,)))  # noqa: E731
    if served:
        # The served path really runs here (stage 3 holds every district of a world with no
        # known exposure): with no fault the same passes serve C on some district.
        control, _run, _host = passes(tmp_path / "control", made, known=True)
        assert any(_lined(found) for found in control)
    where: dict[str, tuple[Any, str]] = {
        "start": (trial_serve.TrialRun, "start"),
        "plan": (trial_serve.TrialRun, "plan"),
        "record": (trial_serve.TrialRun, "record"),
        "projected": (trial_serve.TrialRun, "projected"),
        "dry_build": (cli, "_trial_dry_build"),
        "regime": (cli, "TrialLast"),
        "c_file": (trial_serve.Plan, "chances"),
        "line": (trial_serve.TrialRun, "line"),
        # Stage 3: the held set itself, a district's hold read inside the served build, the
        # record's held rows, and the health's held rows and served states.
        "held": (trial_serve, "held_of"),
        "held_cell": (trial_serve.Plan, "held_at"),
        "record_held": (trial_serve, "held_rows"),
        "counted": (trial_serve.TrialRun, "counted"),
        # The parts inside the held set (the serving model's clauses as the judge calls them,
        # each state's C, its evidence, the districts that can take C) and the step read inside
        # the served build.
        "judge": (cli, "_adjust_check"),
        "c_means": (trial_serve, "_c_means"),
        "evidence": (trial_serve, "_evidence"),
        "candidates": (trial_serve, "candidates"),
        "step_read": (serve, "trial_line"),
        # The line and the health's counts of a served pass: said after that pass's C file.
        "line_served": (trial_serve.TrialRun, "line"),
        "counted_served": (trial_serve.TrialRun, "counted"),
        "states_said": (trial_serve, "_states_said"),
    }
    target, name = where[step]
    monkeypatch.setattr(target, name, boom)
    broken, run, _host = passes(tmp_path / "broken", made, known=served)
    if step in INSIDE:
        assert run.trial is not None
        assert run.trial.latched == f"{INSIDE[step]}: RuntimeError"
    if step == "regime" or step in SAID:
        # The regime is kept after an upload of a C file, and a served pass's line and counts
        # are said about the file it made (as stage 2's line): a failure there leaves that
        # pass's C file and latches the trial, so every later pass serves A, and every freeze
        # is still taken.
        assert any(_lined(found) for found in broken[:1])
        assert not any(_lined(found) for found in broken[1:])
        assert frozen.day_path(tmp_path / "broken", fa_test.DAY.isoformat()).is_file()
    else:
        assert broken == plain
        assert _frozen(tmp_path / "broken") == _frozen(tmp_path / "plain")
    assert run.trial is not None
    assert run.trial.latched is not None


@pytest.mark.usefixtures("read_at_nine", "before_the_levels")
@pytest.mark.parametrize(
    ("module", "name", "where"),
    [
        (serve, "_trial_lined", "the last file's trial steps"),
        (serve, "without_trial", "the kept lines"),
        (frozen, "without_trial", "the frozen row"),
        (frozen, "trial_line", "the frozen row's step"),
        (forecast_adjust, "without_trial", "the adjustment's note"),
        (cli, "_trial_frozen", "the frozen header's trial"),
    ],
)
def test_every_reader_of_a_that_fails_on_the_trial_step_publishes_and_freezes_stage_1(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, module: Any, name: str, where: str
) -> None:
    # A's own readers of the trial's step (the regime, the kept lines, the frozen row and
    # header, the adjustment's note) run on every pass while switch.json says A. A fault in any
    # reads the file as it is: the stage-1 bytes go up, the stage-1 frozen day is written, and
    # the trial latches off for the run, said once.
    def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError(f"{name} broke")

    monkeypatch.setattr(module, name, boom)
    made = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    published, _run, _host = passes(tmp_path, lambda: made)
    assert stage_one(published) == STAGE_ONE["adjusting_passes"]
    assert {k: _digest(v) for k, v in _frozen(tmp_path).items()} == STAGE_ONE["adjusting_frozen"]
    assert frozen.day_path(tmp_path, fa_test.DAY.isoformat()).is_file()
    assert made.latched == f"{where}: RuntimeError"
    assert f"{where}: RuntimeError" in made.said


def test_a_reader_of_a_that_fails_on_a_pass_that_then_raises_still_latches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The kept lines fall back on the trial's step, then something later in the pass raises
    # (the loop marks it dark): the fault is still said once and latches the trial for the run.
    made = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    clock = fz.Clock(TIMES[0])
    run = fz.adjusting_pass(tmp_path, clock, MemoryHost())
    run.trial = made
    assert cli.one_pass(run, grid=True) == 0

    def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("broke")

    monkeypatch.setattr(serve, "without_trial", boom)
    monkeypatch.setattr(cli, "_follow_note", boom)
    for at in TIMES[1:]:
        clock.to(at)
        with pytest.raises(RuntimeError, match="broke"):
            cli.one_pass(run, grid=True)
    assert made.latched == "the kept lines: RuntimeError"
    assert made.said == {"the kept lines: RuntimeError"}


def test_a_reader_of_a_that_fails_on_a_served_pass_serves_a_that_pass(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # switch.json says C and every check holds, but the regime's read of the last file fails:
    # the C file is refused, A's ladder serves that same pass and every later one, and every
    # freeze is taken as with no trial at all.
    plain, _run, _host = passes(tmp_path / "plain", lambda: None, known=True)
    control, _run, _host = passes(
        tmp_path / "control",
        lambda: trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,))),
        known=True,
    )
    assert any(_lined(found) for found in control)  # with no fault, C serves

    def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("the regime's read broke")

    monkeypatch.setattr(serve, "_trial_lined", boom)
    made = trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,)))
    broken, _run, host = passes(tmp_path / "broken", lambda: made, known=True)
    assert broken == plain
    assert not any(_lined(found) for found in broken)
    assert _frozen(tmp_path / "broken") == _frozen(tmp_path / "plain")
    assert made.latched == "the C file: TrialReadError"
    assert "the last file's trial steps: RuntimeError" in made.said
    # The dry run goes on after the latch (its record says A, and why).
    record = json.loads(host.files[RECORD])
    assert (record["served"], record["why"]) == ("A", "a trial step failed this run")


def test_the_outlook_records_a_published_chance_when_its_read_of_a_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The outlook's record reads A's published chance through the trial's step (T-N7); a fault
    # there reads the day as it is, and the pass takes the fault.
    published, _run, _host = passes(tmp_path, lambda: None)
    made = PredictionsFile.from_json_bytes(published[-1])
    count = len(made.districts)
    before = [outlook_live.published_percent(made, count, d) for d in range(len(made.days))]

    def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError("the outlook's read broke")

    monkeypatch.setattr(outlook_live, "without_trial", boom)
    with trial_guard.collecting():
        after = [outlook_live.published_percent(made, count, d) for d in range(len(made.days))]
        taken = trial_guard.taken()
    assert all(np.array_equal(a, b) for a, b in zip(before, after, strict=True))
    assert taken == ("the outlook's published chance: RuntimeError",)


def test_the_pass_never_waits_while_the_copy_it_holds_says_a(tmp_path: Path) -> None:
    made = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    passes(tmp_path, lambda: made)
    reader = made.reader
    assert isinstance(reader, trial_serve.ScriptedRead)
    assert reader.asked
    assert {timeout for _what, timeout in reader.asked} == {0.0}


def test_a_held_c_copy_then_a_fresh_a_waits_only_for_the_files(tmp_path: Path) -> None:
    said = ["C"]
    made = trial_run(lambda: trial_serve.files_of(switch(said[0]), (FIT,)))
    clock = fz.Clock(TIMES[2])
    host = MemoryHost()
    run = fz.adjusting_pass(tmp_path, clock, host)
    run.trial = made
    assert cli.one_pass(run, grid=True) == 0  # held: nothing yet, so no wait; this pass says C
    reader = made.reader
    assert isinstance(reader, trial_serve.ScriptedRead)
    reader.asked.clear()
    said[0] = "A"
    clock.to("2026-01-14T04:05:00")
    assert cli.one_pass(run, grid=True) == 0
    assert reader.asked == [("files", reader.hold), ("blend", 0.0)]
    published = PredictionsFile.from_json_bytes(host.files[KEY])
    assert not any(
        trial_line(day) for e in published.districts for day in e.days if isinstance(day, Forecast)
    )


def test_the_kill_switch_at_the_branch_head_waits_for_no_blend(tmp_path: Path) -> None:
    # A held C copy and a fresh C copy, with serve: off at the branch head: the pass waits for
    # the files (the held copy said C), never for a blend it will not serve.
    kill: list[str | None] = [None]
    made = trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,), kill=kill[0]))
    clock = fz.Clock(TIMES[2])
    host = MemoryHost()
    run = fz.adjusting_pass(tmp_path, clock, host)
    run.trial = made
    assert cli.one_pass(run, grid=True) == 0
    reader = made.reader
    assert isinstance(reader, trial_serve.ScriptedRead)
    reader.asked.clear()
    kill[0] = "off"
    clock.to("2026-01-14T04:05:00")
    assert cli.one_pass(run, grid=True) == 0
    assert reader.asked == [("files", reader.hold), ("blend", 0.0)]
    assert made.health["why"] == "kill switch off"


def test_the_health_says_the_wait_the_blend_was_given(tmp_path: Path) -> None:
    # Nothing held on the first pass, so it does not wait; once a C copy is held it waits the
    # time left, and the health says which.
    made = trial_run(
        lambda: trial_serve.files_of(switch("C"), (FIT,)), lambda _d, _day, _top: "not ready"
    )
    clock = fz.Clock(TIMES[2])
    run = fz.adjusting_pass(tmp_path, clock, MemoryHost())
    run.trial = made
    assert cli.one_pass(run, grid=True) == 0
    assert made.health["why"] == "the blend read was not ready (the pass did not wait for it)"
    clock.to("2026-01-14T04:05:00")
    assert cli.one_pass(run, grid=True) == 0
    assert made.health["why"] == "the blend read was not ready in 15 s"


def test_a_pass_that_did_not_publish_runs_no_dry_build(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The dry build runs after a pass that published (as the frozen record), never before the
    # loop's next attempt at a dark one; it stays due for the next pass that publishes.
    builds: list[int] = []
    monkeypatch.setattr(cli, "_trial_dry_build", lambda *_a, **_k: builds.append(1))
    publish = cli._publish_pass
    monkeypatch.setattr(cli, "_publish_pass", lambda *_a, **_k: cli.EXIT_DARK)
    made = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    clock = fz.Clock(TIMES[1])
    run = fz.adjusting_pass(tmp_path, clock, MemoryHost())
    run.trial = made
    assert cli.one_pass(run, grid=True) == cli.EXIT_DARK
    assert builds == []
    monkeypatch.setattr(cli, "_publish_pass", publish)
    clock.to("2026-01-14T02:55:00")
    assert cli.one_pass(run, grid=True) == 0
    assert builds == [1]


def test_the_run_closes_its_reader_and_a_scripted_one_has_nothing_to_close() -> None:
    closed: list[int] = []

    class Closing(trial_serve.ScriptedRead):
        def close(self) -> None:
            closed.append(1)

    made = trial_serve.TrialRun(
        SETUP, "", Closing(files=lambda: "none", blend=blend), clock=lambda: 0.0
    )
    made.close()
    assert closed == [1]
    trial_run(lambda: "none").close()  # no close: nothing to do, nothing raised


def test_the_live_run_makes_its_reader_from_the_live_host_and_the_code_branch() -> None:
    env = {
        "GITHUB_REF_TYPE": "branch",
        "GITHUB_REF_NAME": "main",
        "GITHUB_REPOSITORY": "owner/code",
        "GITHUB_TOKEN": "code-token",
        "LIVE_HOST_TOKEN": "live-token",
    }
    made = cli.make_trial(env)
    try:
        assert made.loaded == ""
        reader = made.reader
        assert isinstance(reader, trial_read.TrialRead)
        assert reader._live == cli.LIVE_REPOSITORY
        assert reader._live_token == "live-token"  # noqa: S105 - made up
        assert reader._code == ("owner/code", "main", "code-token")
        assert reader.serving.hold_seconds == SETTINGS.serving.hold_seconds
        assert reader.serving.dry_run == SETTINGS.serving.dry_run
    finally:
        made.close()
    # On a tag the code's kill switch is not read (no branch head), the live host still is.
    tagged = cli.make_trial({**env, "GITHUB_REF_TYPE": "tag"})
    try:
        reader = tagged.reader
        assert isinstance(reader, trial_read.TrialRead)
        assert reader._code[:2] == (None, None)
        assert reader._live_token == "live-token"  # noqa: S105 - made up
    finally:
        tagged.close()


def test_a_read_of_another_directory_serves_a(tmp_path: Path) -> None:
    plain, _run, _host = passes(tmp_path / "plain", lambda: None, known=True)
    control, _run, _host = passes(
        tmp_path / "control",
        lambda: trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,))),
        known=True,
    )
    assert any(_lined(found) for found in control)  # of the pass's own directory, C serves

    def other(directory: PassDirectory, day: date, top: datetime) -> BlendRead:
        return replace(blend(directory, day, top), content="another edition")

    found, run, _host = passes(
        tmp_path / "other",
        lambda: trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,)), other),
        known=True,
    )
    assert found == plain
    assert run.trial is not None
    assert "directory changed" in str(run.trial.health.get("why"))


def test_a_served_pass_publishes_c_with_its_step_record_and_frozen_a(tmp_path: Path) -> None:
    clock = fz.Clock("2026-01-14T02:40:00")
    host = MemoryHost()
    run = known_pass(tmp_path, clock, host)
    run.trial = trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,)))
    assert cli.one_pass(run, grid=True) == 0
    published = PredictionsFile.from_json_bytes(host.files[KEY])
    steps = [
        (e.district, day)
        for e in published.districts
        for day in e.days
        if isinstance(day, Forecast) and trial_line(day) is not None
    ]
    assert steps
    record = json.loads(host.files[RECORD])
    assert record["served"] == "C"
    assert record["why"] == ""
    shown = {k: c for k, _a, c, _s, _i in record["districts"]}
    for k, day in steps:
        assert shown[k] == round(day.p_no_school * 100)
    rows = [
        row
        for row in fz.lines(tmp_path, fa_test.DAY)
        if row.get("k") not in {"freeze", "missed"} and row.get("tr") is not None
    ]
    assert rows
    for row in rows:
        assert row["pc"] == row_p(row) + row["tr"]
    heads = [h for h in fz.lines(tmp_path, fa_test.DAY) if h.get("k") == "freeze"]
    assert any(str(h.get("trial", "")).startswith("C ") for h in heads)
    # The kill switch at the branch head serves A from this pass on.
    run.trial.reader = trial_serve.ScriptedRead(
        files=lambda: trial_serve.files_of(switch("C"), (FIT,), kill="off"), blend=blend
    )
    clock.to("2026-01-14T02:55:00")
    assert cli.one_pass(run, grid=True) == 0
    again = PredictionsFile.from_json_bytes(host.files[KEY])
    assert not any(
        trial_line(day) for e in again.districts for day in e.days if isinstance(day, Forecast)
    )
    assert run.trial.health["why"] == "kill switch off"


def test_a_served_pass_steps_missouri_s_alert_days_from_its_own_record(tmp_path: Path) -> None:
    # The committed config: Missouri's advisory days start from its own record (a state record
    # base naming the advisory), and C applies to them as to a class's days, with A the
    # record's chance as served; the trial's record and the frozen rows say the same A.
    clock = fz.Clock("2026-01-14T02:40:00")
    host = MemoryHost()
    run = known_pass(tmp_path, clock, host)
    run.config = PredictConfig.load()
    assert run.config.model.alert_levels
    run.trial = trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,)))
    assert cli.one_pass(run, grid=True) == 0
    published = PredictionsFile.from_json_bytes(host.files[KEY])
    record = json.loads(host.files[RECORD])
    assert record["served"] == "C"
    a_of = {k: a for k, a, _c, _s, _i in record["districts"]}
    shares = run.config.model.alert_levels["mo"].classes()["advisory"]
    stepped = 0
    for leaid in ("2900001", "2900002", "2900003"):
        k = world.DISTRICTS.index(leaid)
        for day in published.districts[k].days:
            if not isinstance(day, Forecast):
                continue
            base = day.why.base
            assert isinstance(base, StateRecordBase)
            assert base.weather == "advisory"
            assert base.points in {round(shares.first.level * 100), round(shares.later.level * 100)}
            step = trial_line(day)
            if step is None:
                continue
            stepped += 1
            a = round(day.p_no_school * 100) - step.points
            assert a == a_of[k]
            assert trial.active(json.loads(day.model_dump_json(by_alias=True))) is not None
    assert stepped > 0


def row_p(row: dict[str, Any]) -> int:
    """A frozen row's A in whole percent."""
    return round(float(row["p"]) * 100)


def test_frozen_rows_of_a_dry_pass_name_no_trial(tmp_path: Path) -> None:
    passes(tmp_path, lambda: trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,))))
    for row in fz.lines(tmp_path, fa_test.DAY):
        assert "pc" not in row
        assert "tr" not in row
        assert "trial" not in row
    assert frozen.day_path(tmp_path, fa_test.DAY.isoformat()).is_file()


def test_a_late_start_is_no_time_for_the_pass(tmp_path: Path) -> None:
    # The scripted reader is ready at once; the pass's trial health says when the read was
    # ready (from T0), and a dry pass is never held for it.
    made = trial_run(lambda: trial_serve.files_of(switch("A"), (FIT,)))
    passes(tmp_path, lambda: made)
    assert made.health["ready_s"] == 0.0
    assert made.health["at"] == "2026-01-14T13:40:00+00:00"
    assert timedelta(0) == timedelta(seconds=0)


def test_a_same_stamp_directory_of_other_content_reads_the_serving_model_s_own(
    tmp_path: Path,
) -> None:
    # DECISIONS3 1 (safety B1): the pass keeps its serving model by the directory's stamp, so a
    # directory republished with the same stamp and other content still makes the file on the
    # model's indexes. The trial's read, C and the held set index that same edition: the worker
    # is handed the model's directory, never the newer one, and the record names it.
    clock = fz.Clock("2026-01-14T02:40:00")
    host = MemoryHost()
    run = known_pass(tmp_path, clock, host)
    made = trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,)))
    run.trial = made
    first = replace(run.directory(), content_sha256="a" * 64)
    run.directory = lambda: first
    assert cli.one_pass(run, grid=True) == 0
    other = replace(first, content_sha256="b" * 64)
    assert other.stamp == first.stamp
    run.directory = lambda: other
    clock.to("2026-01-14T02:55:00")
    assert cli.one_pass(run, grid=True) == 0
    reader = made.reader
    assert isinstance(reader, trial_serve.ScriptedRead)
    assert reader.started is not None
    started = reader.started[0]
    assert started is not None
    assert started.content == "a" * 64
    record = json.loads(host.files[RECORD])
    assert record["directory"]["content"] == "a" * 64
    assert made.latched is None
    assert _lined(host.files[KEY])  # one edition throughout: C still serves


# --- stage 3: the residual (no C in A's fields on a served day) --------------------------------

SERVED_AT = "2026-01-14T02:40:00"
RECORD_FROZEN = frozen.record


def _served_pass(
    folder: Path, monkeypatch: pytest.MonkeyPatch, *, say: str = "C"
) -> tuple[cli.Pass, MemoryHost, list[frozen.PassInputs]]:
    """One pass in the known world at 02:40 (the evening issue's window); the frozen record's
    inputs are kept."""
    taken: list[frozen.PassInputs] = []

    def keep(inputs: frozen.PassInputs, where: Path = frozen.FOLDER) -> list[frozen.Taken]:
        taken.append(inputs)
        return RECORD_FROZEN(inputs, where)

    monkeypatch.setattr(frozen, "record", keep)
    clock = fz.Clock(SERVED_AT)
    host = MemoryHost()
    run = known_pass(folder, clock, host)
    run.trial = trial_run(lambda: trial_serve.files_of(switch(say), (FIT,)))
    assert cli.one_pass(run, grid=True) == 0
    return run, host, taken


def _rows(folder: Path) -> dict[str, dict[str, Any]]:
    return {
        str(row["l"]): row
        for row in fz.lines(folder, fa_test.DAY)
        if row.get("k") not in {"freeze", "missed"} and row.get("freeze") is None
    }


def _stepped(data: bytes) -> dict[int, int]:
    """Each district stepped on the trial's day (the story's day), its chance shown."""
    found = PredictionsFile.from_json_bytes(data)
    d = found.days.index(fa_test.DAY)
    return {
        e.district: round(day.p_no_school * 100)
        for e in found.districts
        if isinstance(day := e.days[d], Forecast) and trial_line(day) is not None
    }


def test_on_a_served_day_the_frozen_rows_are_a_s_own_day_from_the_pass(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _run, plain_host, _taken = _served_pass(tmp_path / "plain", monkeypatch, say="A")
    _run, host, taken = _served_pass(tmp_path / "served", monkeypatch)
    stepped = _stepped(host.files[KEY])
    assert stepped
    assert not _stepped(plain_host.files[KEY])
    assert taken[-1].trial_a  # A's own day of each stepped cell, from the pass
    plain, served = _rows(tmp_path / "plain"), _rows(tmp_path / "served")
    assert set(plain) == set(served)
    for leaid, row in served.items():
        a_row = {k: v for k, v in row.items() if k not in {"pc", "tr"}}
        assert a_row == plain[leaid]  # every A field is A's
        if "pc" in row:
            assert row["pc"] == row_p(row) + row["tr"]
            assert row["pc"] != row_p(row)
    # From memory: the frozen row reads no day for its A, so a reader that fails cannot reach it.
    monkeypatch.setattr(frozen, "without_trial", _boom)
    again = tmp_path / "again"
    RECORD_FROZEN(taken[-1], again)
    assert _rows(again) == served


def _boom(*_args: Any, **_kwargs: Any) -> Any:
    raise RuntimeError("the read broke")


def test_without_trial_equals_the_pass_s_own_a_day_on_every_served_cell(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # What the job takes (a = p - points) is exact: on every served cell the day less its step
    # has A's chance, late start and lines. ``previous`` may differ across a regime flip (C's
    # day is made with trial_moved, A's with the last file's step); no reader of A takes it.
    _run, host, taken = _served_pass(tmp_path, monkeypatch)
    made = PredictionsFile.from_json_bytes(host.files[KEY])
    kept = taken[-1].trial_a
    assert kept
    for (k, day), a_day in kept.items():
        shown = made.districts[k].days[made.days.index(day)]
        assert isinstance(shown, Forecast)
        back = without_trial(shown)
        assert (back.p_no_school, back.p_delay, back.why) == (
            a_day.p_no_school,
            a_day.p_delay,
            a_day.why,
        )


@pytest.mark.parametrize(
    "reader", ["frozen row", "outlook record", "adjustment note", "kept lines", "days with a step"]
)
def test_on_a_served_day_a_failing_reader_never_writes_c_into_a_s_fields(  # noqa: PLR0915
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, reader: str
) -> None:
    # Each reader of A, on a served-C file, with its read of A failing and no A day from the
    # pass to fall back on (the last file's case): A's value, or unknown, never C's.
    run, host, taken = _served_pass(tmp_path / "served", monkeypatch)
    _plain_run, plain_host, _plain = _served_pass(tmp_path / "plain", monkeypatch, say="A")
    made = PredictionsFile.from_json_bytes(host.files[KEY])
    plain = PredictionsFile.from_json_bytes(plain_host.files[KEY])
    stepped = _stepped(host.files[KEY])
    assert stepped
    count = len(made.districts)
    with trial_guard.collecting():
        if reader == "frozen row":
            monkeypatch.setattr(frozen, "without_trial", _boom)
            folder = tmp_path / "unread"
            RECORD_FROZEN(replace(taken[-1], trial_a={}), folder)
            rows, a_rows = _rows(folder), _rows(tmp_path / "plain")
            ids = made.districts
            for k in stepped:
                row = rows[run.directory().district_ids[ids[k].district]]
                assert (row["s"], row["why"]) == (0, "trial_unread")
                assert not {"p", "q", "pr", "qr", "rs", "pc", "tr"} & set(row)
            for leaid, row in rows.items():
                if row.get("why") != "trial_unread":
                    assert row == a_rows[leaid]
        elif reader == "outlook record":
            monkeypatch.setattr(outlook_live, "without_trial", _boom)
            d = made.days.index(fa_test.DAY)
            unknown = outlook_live.published_percent(made, count, d)
            known = outlook_live.published_percent(made, count, d, taken[-1].trial_a)
            a = outlook_live.published_percent(plain, count, d)
            for k in range(count):
                assert unknown[k] == (outlook_record.NOT_TAKEN8 if k in stepped else a[k])
            assert np.array_equal(known, a)
        elif reader == "adjustment note":
            monkeypatch.setattr(forecast_adjust, "without_trial", _boom)
            note = forecast_adjust.shift_note(made, None, taken[-1].trial_a)
            assert note == forecast_adjust.shift_note(plain)
            without = forecast_adjust.shift_note(made)
            left_out = _without_days(plain, stepped)
            assert without == forecast_adjust.shift_note(left_out)
        elif reader == "kept lines":
            model = run.serve_model(run.directory())
            monkeypatch.setattr(serve, "without_trial", _boom)
            found = serve._kept(made, model)
            monkeypatch.undo()
            a_kept = serve._kept(plain, model)
            assert found == {key: v for key, v in a_kept.items() if key[0] not in stepped}
        else:
            # The next pass serves A (switch.json says A again), and the last file's steps do
            # not read: no previous chance is made from the chance C showed ("Down from").
            monkeypatch.setattr(serve, "_trial_lined", _boom)
            assert run.trial is not None
            run.trial.reader = trial_serve.ScriptedRead(
                files=lambda: trial_serve.files_of(switch("A"), (FIT,)), blend=blend
            )
            clock = fz.Clock("2026-01-14T02:55:00")
            run.now = clock
            assert cli.one_pass(run, grid=True) == 0
            after = PredictionsFile.from_json_bytes(host.files[KEY])
            for k in stepped:
                day = after.districts[k].days[after.days.index(fa_test.DAY)]
                assert isinstance(day, Forecast)
                assert trial_line(day) is None
                assert day.previous is None
            assert "the last file's trial steps: RuntimeError" in run.trial.said
            return
        assert trial_guard.taken()  # each fault is kept for the pass


def _without_days(file: PredictionsFile, districts: dict[int, int]) -> PredictionsFile:
    """The file with the trial's day of ``districts`` left out (no chance there)."""
    d = file.days.index(fa_test.DAY)
    entries = tuple(
        e.model_copy(update={"days": (*e.days[:d], NoThreat(state="no_threat"), *e.days[d + 1 :])})
        if e.district in districts
        else e
        for e in file.districts
    )
    return file.model_copy(update={"districts": entries})


def test_a_day_whose_step_cannot_be_read_is_hidden_from_the_frozen_record(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A day that may carry the step and whose A cannot be read writes no A field: s 0 and
    # trial_unread (the live lines skip it). A day with no step reads as it is.
    _run, host, taken = _served_pass(tmp_path / "served", monkeypatch)
    stepped = _stepped(host.files[KEY])
    monkeypatch.setattr(frozen, "without_trial", _boom)
    folder = tmp_path / "unread"
    with trial_guard.collecting():
        RECORD_FROZEN(replace(taken[-1], trial_a={}), folder)
        assert trial_guard.taken() == ("the frozen row: RuntimeError",)
    unread = [row for row in _rows(folder).values() if row.get("why") == "trial_unread"]
    assert len(unread) == len(stepped)
    assert all(row["s"] == 0 and "p" not in row for row in unread)
    assert "trial_unread" in frozen.ROW_KEYS["why"]


def test_a_stepped_scan_that_raises_reads_as_a_step(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _run, host, _taken = _served_pass(tmp_path, monkeypatch)
    made = PredictionsFile.from_json_bytes(host.files[KEY])
    stepped = _stepped(host.files[KEY])
    d = made.days.index(fa_test.DAY)
    first = made.districts[next(iter(stepped))].days[d]
    plain = made.districts[0].days[d]
    assert trial_guard.stepped(first)
    assert not trial_guard.stepped(plain)

    class Unreadable:
        @property
        def why(self) -> Any:
            raise RuntimeError("no why")

    assert trial_guard.stepped(Unreadable())
    assert trial_guard.stepped(SimpleNamespace(why=SimpleNamespace(reasons=None)))
    # The fallback of the last file's steps: the stepped scan, and where it fails too, every
    # district-day (no previous chance at all).
    assert serve._stepped_days(made) == serve._trial_lined(made)
    with trial_guard.collecting():
        monkeypatch.setattr(serve, "_trial_lined", _boom)
        lined = trial_guard.lazily(
            "x", lambda: serve._stepped_days(made), serve.EVERY, serve._trial_lined, made
        )
        assert lined == serve._stepped_days(made)
        monkeypatch.setattr(serve, "_stepped_days", _boom)
        every = trial_guard.lazily(
            "y", lambda: serve._stepped_days(made), serve.EVERY, serve._trial_lined, made
        )
        assert every is serve.EVERY
        assert (12345, date(2030, 1, 1)) in every
        assert trial_guard.taken() == (
            "x: RuntimeError",
            "y: RuntimeError",
            "y (its fallback): RuntimeError",
        )


def test_a_held_set_that_fails_serves_a_and_its_record_holds_every_row(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The held set raising is a fault of the trial (latched for the run): the plan is dry, A is
    # published, and the record says every row is held, so the job's gate legs find no fault.
    monkeypatch.setattr(trial_serve, "held_of", _boom)
    made = trial_run(lambda: trial_serve.files_of(switch("C"), (FIT,)))
    clock = fz.Clock(SERVED_AT)
    host = MemoryHost()
    run = known_pass(tmp_path, clock, host)
    run.trial = made
    assert cli.one_pass(run, grid=True) == 0
    assert not _lined(host.files[KEY])
    assert made.latched == "the held set: RuntimeError"
    record = json.loads(host.files[RECORD])
    assert (record["served"], record["why"]) == ("A", trial_serve.HELD_FAILED)
    assert record["held"] == [row[0] for row in record["districts"]]
    assert record["held"]


@pytest.mark.usefixtures("read_at_nine", "before_the_levels")
def test_a_switch_saying_c_with_no_live_state_publishes_and_freezes_the_stage_1_bytes(
    tmp_path: Path,
) -> None:
    # switch.json says C and every other check holds, but no state has 3 alert days in the fit:
    # the plan is dry, and the stage-1 bytes are published and frozen.
    quiet = replace(FIT, state_days={"MO": 2}).sealed()
    made = trial_run(lambda: trial_serve.files_of(switch("C"), (quiet,)))
    published, _run, host = passes(tmp_path, lambda: made)
    assert stage_one(published) == STAGE_ONE["adjusting_passes"]
    assert {k: _digest(v) for k, v in _frozen(tmp_path).items()} == STAGE_ONE["adjusting_frozen"]
    record = json.loads(host.files[RECORD])
    assert record["served"] == "A"
    assert record["why"] == "no state has 3 alert days and an effective count of 20 this winter"
    assert record["states"] == {"MO": "2 alert days of 3"}
    assert made.latched is None


def test_a_held_district_s_day_on_a_served_pass_is_the_dry_pass_s(tmp_path: Path) -> None:
    # One Missouri district of unknown exposure is held while the others serve: on every pass
    # its days are the dry pass's, byte for byte, in the file and the frozen record.
    def world_with(folder: Path, say: str) -> tuple[list[bytes], MemoryHost]:
        clock = fz.Clock(TIMES[0])
        host = MemoryHost()
        run = known_pass(folder, clock, host, unknown=("2900003",))
        run.trial = trial_run(lambda: trial_serve.files_of(switch(say), (FIT,)))
        found: list[bytes] = []
        for at in TIMES:
            clock.to(at)
            assert cli.one_pass(run, grid=True) == 0
            found.append(host.files[KEY])
        return found, host

    served, served_host = world_with(tmp_path / "served", "C")
    dry, _dry_host = world_with(tmp_path / "dry", "A")
    held = world.DISTRICTS.index("2900003")
    assert any(_lined(data) for data in served)
    assert not any(_lined(data) for data in dry)
    for c_data, a_data in zip(served, dry, strict=True):
        c_days = json.loads(c_data)["districts"][held]["days"]
        a_days = json.loads(a_data)["districts"][held]["days"]
        assert c_days == a_days
    record = json.loads(served_host.files[RECORD])
    assert held in record["held"]
    assert held in record["inside"]
    assert record["states"] == {"MO": trial_serve.SERVES}
    c_rows, a_rows = _rows(tmp_path / "served"), _rows(tmp_path / "dry")
    assert c_rows["2900003"] == a_rows["2900003"]

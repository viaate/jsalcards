"""The trial's dry run costs the pass almost nothing (S-N1): the C of a whole storm night is one
vector call, and the dry build runs after publishing, once a phase a day. Measured on the storm
drill's size night (37% of districts under an alert, 9 passes, twice): the plan's C on 6,676
active districts added at most 1.3 s of CPU to a pass, within the passes' own noise, and every
published byte was the same; the dry build took 22 to 30 s of CPU after publishing, on 3 of the 9
passes (docs/predict.md, "The trial on the passes"). Every value here is made up."""

import time
from dataclasses import replace
from datetime import UTC, date, datetime
from types import SimpleNamespace
from typing import Any

import numpy as np

from snowlight.predict import serve, trial, trial_read, trial_serve
from snowlight.predict.anchor import AnchorSettings
from snowlight.predict.config import CONFIG_PATH, PredictConfig
from snowlight.predict.geography import REGION_OF

DISTRICTS = 13_500
"""Every district in the directory, active at once (more than any storm night has)."""
BOUND_S = 0.5
"""The plan's C for all of them, in CPU seconds: the design's 0.2 s for 5,000, with room for a
busy runner."""
STATES = ("MO", "KS", "OH", "PA", "NY", "MI", "MN", "WI", "IA", "IL")


def _plan() -> trial_serve.Plan:
    settings = trial.load_settings()
    model = trial.load_model(settings.model.sha256)
    rng = np.random.default_rng(5)
    day = date(2027, 1, 12)
    top = datetime(2027, 1, 12, 1, tzinfo=UTC)
    read = trial_read.BlendRead(
        day=day,
        top=top,
        cycle=top,
        stepped=0,
        content="made-up",
        snow_d=rng.gamma(1.5, 2.0, DISTRICTS),
        ice_d=rng.gamma(0.3, 0.05, DISTRICTS),
        schools_d=rng.integers(1, 30, DISTRICTS),
        ms=0,
        bytes=0,
        ended=0.0,
    )
    winter = trial.winter_of(day)
    return trial_serve.Plan(
        day=day,
        morning=0,
        served=False,
        why="switch.json says A",
        model=model,
        model_id=trial.model_sha256(settings),
        beta=np.asarray(model.beta, dtype=np.float64),
        keys={f"{state}|{winter}": -0.5 for state in STATES},
        winter=winter,
        fit=None,
        floor=0.01,
        ceiling=0.99,
        read=read,
        states=tuple(STATES[k % len(STATES)] for k in range(DISTRICTS)),
    )


def test_the_dry_c_of_every_district_at_once_is_one_cheap_vector_call_perf() -> None:
    plan = _plan()
    rng = np.random.default_rng(6)
    index = np.arange(DISTRICTS, dtype=np.int64)
    a = rng.integers(1, 99, DISTRICTS)
    warning = (rng.random(DISTRICTS) < 0.4).astype(np.float64)
    found = plan.chances(index, a, warning)  # warm
    best = float("inf")
    for _ in range(3):
        started = time.process_time()
        again = plan.chances(index, a, warning)
        best = min(best, time.process_time() - started)
        assert np.array_equal(again, found)
    assert found.shape == (DISTRICTS,)
    assert ((found >= 1) & (found <= 99)).all()
    assert best < BOUND_S, f"the dry C of {DISTRICTS:,} districts took {best:.3f} s of CPU"


NATION = 18_227
"""The deployed directory's districts (the real serve model's, Dec 7)."""
HELD_BOUND_S = 1.0
"""The held set's first computation with every state live at once, in CPU seconds (stage 3):
measured 0.15 s on the real serve model's arrays; it runs once per fit, model, directory and
check, and every later pass of them reads it from the cache."""
EVERY_STATE = tuple(sorted(set(REGION_OF)))
"""The 48 contiguous states and DC (every state a district can take C in)."""


def test_the_held_set_of_every_state_live_at_once_is_cheap_and_computed_once_perf() -> None:
    settings = trial.load_settings()
    rules = AnchorSettings.of(PredictConfig.load(CONFIG_PATH)).plausibility
    anchor: Any = SimpleNamespace(settings=SimpleNamespace(plausibility=rules))
    rng = np.random.default_rng(7)
    a = np.clip(np.array([0.086, 0.416, 0.086]) * rng.lognormal(0, 0.4, (NATION, 3)), 0.01, 0.95)
    days = np.array([3.6, 1.6, 0.5]) * rng.lognormal(0, 0.6, (NATION, 3))
    check = SimpleNamespace(failing=(), mean=a, level=a.copy(), days=days)
    judge = trial_serve.Judge(
        failing=lambda c, m, d: serve._adjust_check(anchor, c, m, d, 0).failing,
        bars=trial_serve.Bars(
            rules.advisory_mean, rules.advisory_p99, rules.advisory_warning_mean, rules.district_max
        ),
        adjusting=True,
    )
    base = _plan()
    winter = base.winter
    states = tuple(EVERY_STATE[k % len(EVERY_STATE)] for k in range(NATION))
    fit = trial.Fit(
        through=date(2027, 1, 10),
        made_at=datetime(2027, 1, 11, tzinfo=UTC),
        winter=winter,
        model=base.model_id,
        beta=tuple(float(v) for v in base.beta),
        keys={f"{state}|{winter}": 0.0 for state in EVERY_STATE},
        rows=600,
        days=3,
        state_days=dict.fromkeys(EVERY_STATE, 3),
        state_neff=dict.fromkeys(EVERY_STATE, 25.0),
    ).sealed()
    read = replace(
        base.read,
        snow_d=np.ones(NATION),
        ice_d=np.zeros(NATION),
        schools_d=rng.integers(0, 30, NATION),
    )
    plan = replace(base, fit=fit, keys=dict(fit.keys), read=read, states=states)
    run = trial_serve.TrialRun(
        trial_serve.Setup(settings, base.model, base.model_id, trial.rule_sha256(settings)),
        "",
        None,
        clock=time.monotonic,
    )
    model = SimpleNamespace(adjust_check=check)
    started = time.process_time()
    found = run._held(plan, model, judge, NATION, "content")
    first = time.process_time() - started
    started = time.process_time()
    again = run._held(replace(plan, morning=1), model, judge, NATION, "content")
    cached = time.process_time() - started
    assert again is found
    assert len(found.states) == len(EVERY_STATE)
    assert first < HELD_BOUND_S, f"the held set of {NATION:,} districts took {first:.3f} s of CPU"
    assert cached < first

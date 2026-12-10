"""The trial's dry run costs the pass almost nothing (S-N1): the C of a whole storm night is one
vector call, and the dry build runs after publishing, once a phase a day. Measured on the storm
drill's size night (37% of districts under an alert, 9 passes, twice): the plan's C on 6,676
active districts added at most 1.3 s of CPU to a pass, within the passes' own noise, and every
published byte was the same; the dry build took 22 to 30 s of CPU after publishing, on 3 of the 9
passes (docs/predict.md, "The trial on the passes"). Every value here is made up."""

import time
from datetime import UTC, date, datetime

import numpy as np

from snowlight.predict import trial, trial_read, trial_serve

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

"""The code the competitor job and the predict pass both run (stage 2): moved into
``snowlight.predict`` and imported back under the old names, so the two sides run the same
objects (docs/competitor.md, "The pass's C and the job's").
"""

import numpy as np

from snowlight.competitor import blend, mapping, places, trial_issue, trial_switch
from snowlight.predict import blendwin, trial, zips


def test_the_blend_names_are_the_predict_objects() -> None:
    for name in (
        "Field",
        "FIELDS",
        "HOURLY_FIELDS",
        "POSTED_AFTER",
        "CYCLE_STEP",
        "FALLBACK_CYCLES",
        "BlendError",
        "MissingFileError",
        "Plan",
        "Window",
        "idx_line",
        "locate",
        "decode",
        "sample",
        "in_units",
        "core_url",
        "floor_hour",
        "window_valid",
        "bus_valid",
        "plan",
        "needs",
        "frozen_share",
        "ice_of",
        "window_of",
        "hourly_of",
    ):
        assert getattr(blend, name) is getattr(blendwin, name), name
    assert mapping.Hourly is blendwin.Hourly
    assert mapping.FIRST_HOUR == blendwin.FIRST_HOUR
    assert mapping.WINDOW_HOURS == blendwin.WINDOW_HOURS


def test_the_places_and_trial_names_are_the_predict_objects() -> None:
    for name in ("Zctas", "ZipPlaces", "read_zctas", "load_zctas", "nearest", "ZCTA_PATH"):
        assert getattr(places, name) is getattr(zips, name), name
    assert trial_issue.state_of is trial.state_of
    assert trial_switch.State is trial.SwitchState
    assert trial_switch.state_of is trial.switch_of
    assert trial_switch.SwitchError is trial.SwitchError


def test_window_sums_are_the_formula_inputs_snow_ice_and_temperature() -> None:
    rng = np.random.default_rng(7)
    shape = (5, blendwin.WINDOW_HOURS)
    snow = rng.uniform(0, 1, shape)
    snow[0, 3] = np.nan
    ice = rng.uniform(0, 0.05, shape)
    ice[2, :] = np.nan
    hourly = blendwin.Hourly(
        pop=rng.uniform(0, 100, shape),
        frozen=rng.uniform(0, 100, shape),
        snow=snow,
        ice=ice,
        temp7=np.array([20.0, np.nan, 31.0, 5.0, 40.0]),
    )
    s, i, t = blendwin.window_sums(hourly)
    found = mapping.inputs_of(hourly)
    assert np.array_equal(s, found.snow)
    assert np.array_equal(i, found.ice)
    assert np.array_equal(t, found.t, equal_nan=True)
    assert i[2] == 0.0

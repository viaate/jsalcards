"""The trial's step in a day's why (stage 2, docs/predict.md "The trial on the passes"): always
last, only on a district's storm-class day, adding up with the rest, and never counted as the
forecast step."""

import json
from typing import Any

import pytest
from pydantic import ValidationError

from snowlight.schemas.predictions import Forecast


def _day(reasons: list[dict[str, Any]], **changed: Any) -> dict[str, Any]:
    base = {"kind": "class", "points": 40, "alert": "winter_storm_warning"}
    total = 40 + sum(int(r["points"]) for r in reasons)
    day: dict[str, Any] = {
        "state": "forecast",
        "p_no_school": total / 100,
        "p_delay": 0.1,
        "reasons": [0],
        "why": {"base": base, "reasons": reasons},
    }
    for key, value in changed.items():
        if key in {"fc", "base"}:
            day["why"][key] = value
        else:
            day[key] = value
    return day


TRIAL = {"kind": "trial", "points": 7, "state": "OH", "days": 4}


def _read(day: dict[str, Any]) -> Forecast:
    return Forecast.model_validate_json(json.dumps(day))


def test_a_trial_step_adds_up_last_and_with_fc_0() -> None:
    found = _read(_day([{"kind": "snow_total", "points": 5, "overnight": False}, TRIAL]))
    assert found.why.total() == 52
    # Before 9 PM the forecast step reads nothing (fc 0), and the trial's step can still move it.
    early = _read(_day([TRIAL], fc=0))
    assert early.why.total() == 47


def test_a_trial_step_not_last_or_off_a_district_class_day_is_refused() -> None:
    with pytest.raises(ValidationError, match="last line"):
        _read(_day([TRIAL, {"kind": "snow_total", "points": 5, "overnight": False}]))
    pooled = {
        "kind": "pooled",
        "points": 40,
        "days": 30,
        "closed": 12,
        "scope": "state",
        "weather": "winter_storm",
    }
    with pytest.raises(ValidationError):
        _read(_day([TRIAL], base=pooled))
    private = {"kind": "class", "points": 40, "alert": "winter_storm_warning"}
    private["of"] = "private_schools"
    with pytest.raises(ValidationError, match="district's storm-class day"):
        _read(_day([TRIAL], base=private))
    with pytest.raises(ValidationError, match=r"forecast left out"):
        _read(_day([{"kind": "snow_total", "points": 5, "overnight": False}, TRIAL], fc=0))


def test_delay_before_is_a_s_delay_held_under_1_less_c() -> None:
    held = {**TRIAL, "points": 50, "delay_before": 0.2}
    found = _read(_day([held], p_delay=0.1))
    assert found.p_no_school == 0.9
    with pytest.raises(ValidationError, match="delay_before"):
        _read(_day([{**held, "delay_before": 0.05}], p_delay=0.1))
    with pytest.raises(ValidationError, match="delay_before"):
        _read(_day([{**held, "points": 7}], p_delay=0.1))

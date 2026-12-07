"""The automatic mapping from an hourly window to the formula's inputs (all values made up)."""

import numpy as np
import pytest

from snowlight.competitor import formula, mapping

HOURS = mapping.WINDOW_HOURS


def _window(points: int = 1) -> dict[str, np.ndarray]:
    return {
        "pop": np.zeros((points, HOURS)),
        "frozen": np.zeros((points, HOURS)),
        "snow": np.zeros((points, HOURS)),
        "ice": np.zeros((points, HOURS)),
        "temp7": np.full(points, 25.0),
    }


def _at(hour: int) -> int:
    """The column of window hour ``hour`` (-12 to 11)."""
    return hour - mapping.FIRST_HOUR


def _hourly(found: dict[str, np.ndarray]) -> mapping.Hourly:
    return mapping.Hourly(**found)


def test_a_snow_storm_from_10_pm_to_8_am() -> None:
    w = _window()
    for hour in range(-2, 8):
        w["pop"][0, _at(hour)] = 60 + hour
        w["frozen"][0, _at(hour)] = 100
        w["snow"][0, _at(hour)] = 0.4
    found = mapping.inputs_of(_hourly(w))
    assert (found.s[0], found.f[0], found.c[0]) == (-2.0, 8.0, 67.0)
    assert found.snow[0] == pytest.approx(4.0)
    assert found.st[0] == formula.STORM_TYPES["snow"]
    assert found.storm_hours[0] == 10
    assert not found.mixed[0]


def test_an_hour_needs_a_20_percent_chance_and_wintry_weather() -> None:
    w = _window(3)
    w["pop"][:, _at(0)] = [19.9, 20.0, 90.0]
    w["frozen"][:, _at(0)] = [100.0, 30.0, 29.9]
    found = mapping.inputs_of(_hourly(w))
    assert found.storm_hours.tolist() == [0, 1, 0]
    # The point with no storm hour gets the calm-day inputs.
    assert (found.s[0], found.f[0], found.st[0], found.c[0]) == (0.0, 0.0, 0.0, 0.0)


def test_any_snow_or_ice_in_the_hour_is_wintry_whatever_the_type_chances() -> None:
    w = _window(2)
    w["pop"][:, _at(3)] = 50.0
    w["snow"][0, _at(3)] = 0.1
    w["ice"][1, _at(3)] = 0.01
    found = mapping.inputs_of(_hourly(w))
    assert found.storm_hours.tolist() == [1, 1]


@pytest.mark.parametrize(
    ("snow", "ice", "liquid", "expected"),
    [
        (6.0, 0.0, False, "heavy"),
        (5.99, 0.0, False, "snow"),
        (2.0, 0.0, False, "snow"),
        (0.5, 0.0, False, "showers"),
        (0.49, 0.0, False, "flurries"),
        (0.2, 0.05, False, "freezing_rain"),
        (7.0, 0.3, False, "heavy"),
        (0.2, 0.0, True, "mix"),
        (3.0, 0.0, True, "snow"),
    ],
)
def test_the_storm_type(snow: float, ice: float, liquid: bool, expected: str) -> None:
    w = _window()
    w["pop"][0, _at(1)] = 80.0
    w["frozen"][0, _at(1)] = 60.0 if liquid else 100.0
    w["snow"][0, _at(1)] = snow
    w["ice"][0, _at(1)] = ice
    found = mapping.inputs_of(_hourly(w))
    assert found.st[0] == formula.STORM_TYPES[expected]


def test_hours_not_read_count_as_nothing() -> None:
    w = _window()
    w["pop"][0, :] = np.nan
    w["pop"][0, _at(5)] = 40.0
    w["frozen"][0, _at(5)] = 100.0
    found = mapping.inputs_of(_hourly(w))
    assert (found.s[0], found.f[0], found.storm_hours[0]) == (5.0, 6.0, 1)


def test_values_runs_the_formula_with_the_day_and_school() -> None:
    w = _window()
    found = mapping.inputs_of(_hourly(w))
    monday = mapping.values(found, 1, formula.SCHOOL_TYPES["public"])
    private = mapping.values(found, 3, formula.SCHOOL_TYPES["private"], snow_days=1.0)
    assert monday[0] - private[0] == pytest.approx(1.0 - 2.0 + 5 / 6)


def test_a_stricter_wintry_share_is_a_reading_for_study() -> None:
    w = _window()
    w["pop"][0, _at(0)] = 90.0
    w["frozen"][0, _at(0)] = 40.0
    assert mapping.inputs_of(_hourly(w)).storm_hours[0] == 1
    assert mapping.inputs_of(_hourly(w), 60.0).storm_hours[0] == 0

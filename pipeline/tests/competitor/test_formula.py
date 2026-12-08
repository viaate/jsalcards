"""Our competitor's formula, pinned to values worked out by hand from the written formula.

Each case's value was summed term by term (the storm term, the start and early-start terms, the
ended-before term, the day, snow days, school and temperature terms) and is pinned to 1e-9.
"""

import math

import numpy as np
import pytest

from snowlight.competitor import formula


def _one(  # noqa: PLR0913, PLR0917 - the formula's eight inputs
    s: float, f: float, st: float, c: float, t: float, day: int, snow_days: float, school: float
) -> float:
    found = formula.value(
        np.array([s]),
        np.array([f]),
        np.array([st]),
        np.array([c]),
        np.array([t]),
        np.array([float(day)]),
        np.array([snow_days]),
        np.array([school]),
    )
    return float(found[0])


@pytest.mark.parametrize(
    ("inputs", "expected"),
    [
        # Snow from 10 PM to 8 AM, an 80% chance, 20 F, Monday: storm 2 x (26.6667 + 1.24079)
        # = 55.81491, start -0.00830, early -2.20523 (4.5 h before 2:30 AM), day +1.0, temp
        # +0.015881.
        ((-2, 8, formula.STORM_TYPES["snow"], 80, 20, 1, 0, 0.0), 56.91464014744164),
        # Heavy snow from midnight to 10 AM, certain, 28 F, Wednesday, 2 snow days used, a
        # private school (+2).
        (
            (0, 10, formula.STORM_TYPES["heavy"], 100, 28, 3, 2, formula.SCHOOL_TYPES["private"]),
            108.56985469089793,
        ),
        # Showers over by 8 PM the evening before (f = -4 < -2 adds -4), 32 F, Friday.
        ((-10, -4, formula.STORM_TYPES["showers"], 60, 32, 5, 0, 0.0), -5.322559517247463),
        # Flurries starting at noon: the start term is |0.004318 e^(0.7303 x 12) - 2/215|.
        ((12, 12, formula.STORM_TYPES["flurries"], 30, 25, 2, 0, 0.0), -23.932163228850246),
        # A calm Friday at 45 F: the base, the early term at s = 0, +1.0 and -5.076761.
        ((0, 0, formula.STORM_TYPES["none"], 0, 45, 5, 0, 0.0), -2.4650026424353957),
        # -25 F takes the line between -30 and -20: (2.652654 + 2.268444) / 2.
        ((0, 0, 0.0, 0, -25, 3, 0, 0.0), 4.072307357564605),
    ],
)
def test_the_formula_gives_the_hand_worked_values(
    inputs: tuple[float, float, float, float, float, int, float, float], expected: float
) -> None:
    assert _one(*inputs) == pytest.approx(expected, abs=1e-9)


def test_the_table_is_exact_at_every_whole_degree_it_lists() -> None:
    degrees = np.array(sorted(formula.TEMP_TABLE), dtype=np.float64)
    assert formula.temperature_term(degrees) == pytest.approx(
        [formula.TEMP_TABLE[int(d)] for d in degrees], abs=1e-12
    )


def test_a_temperature_is_rounded_to_a_whole_degree_first() -> None:
    # 28.4 F reads 28 (1.624763), 28.5 reads 29 (2.411593): the table zigzags, so a fraction
    # is never interpolated inside -10 to 45.
    found = formula.temperature_term(np.array([28.4, 28.5, -2.5, -2.4]))
    assert found == pytest.approx([1.624763, 2.411593, 0.918047, 0.856], abs=1e-12)


def test_outside_the_anchors_the_table_holds_its_ends_and_lines_between() -> None:
    found = formula.temperature_term(np.array([-60.0, 47.0, 65.0, 100.0]))
    assert found == pytest.approx(
        [
            3.574787,
            -5.076761 + (-5.493794 + 5.076761) * 2 / 5,
            (-5.979574 - 6.956607) / 2,
            -7.38309,
        ],
        abs=1e-9,
    )


def test_an_unknown_temperature_gives_no_value() -> None:
    assert math.isnan(_one(0, 0, 0.0, 0, math.nan, 3, 0, 0.0))


def test_the_display_the_chance_and_the_bands() -> None:
    assert formula.display(-0.01) == formula.LIMITED
    assert formula.display(0.4) == "0"
    assert formula.display(54.5) == "55"
    assert formula.display(130.0) == "99"
    assert formula.chance(np.array([-3.0, 0.0, 42.0, 99.0, 140.0])) == pytest.approx(
        [0.0, 0.0, 0.42, 0.99, 0.99]
    )
    assert formula.band(54.4) is formula.Band.NONE
    assert formula.band(54.5) is formula.Band.DELAY
    assert formula.band(74.9) is formula.Band.POSSIBLE
    assert formula.band(86.6) is formula.Band.NO_SCHOOL
    assert formula.band(150.0) is formula.Band.NO_SCHOOL


def test_a_storm_ended_at_10_pm_takes_nothing_and_one_ended_at_9_pm_takes_its_hour() -> None:
    # f is the hour after the storm's last, from midnight of the school day: f = -2 is a storm
    # over at 10 PM the evening before, f = -3 one over at 9 PM. With no storm (st 0) f moves
    # only the ended-before term: f < -2 adds f, f = -2 adds 0.
    calm = _one(-10, 0, formula.STORM_TYPES["none"], 0, 30, 3, 0, 0.0)
    assert _one(-10, -2, formula.STORM_TYPES["none"], 0, 30, 3, 0, 0.0) == pytest.approx(
        calm, abs=1e-12
    )
    assert _one(-10, -3, formula.STORM_TYPES["none"], 0, 30, 3, 0, 0.0) == pytest.approx(
        calm - 3.0, abs=1e-12
    )
    # Worked by hand: base 2.297368, start |0.004318 e^(-7.303) - 2/215| = -0.009299, early
    # 0.1089 x 12.5^2 = -17.015625, ended -3, Wednesday 0, 30 F +1.109576.
    assert _one(-10, -3, formula.STORM_TYPES["none"], 0, 30, 3, 0, 0.0) == pytest.approx(
        -16.617980, abs=1e-6
    )

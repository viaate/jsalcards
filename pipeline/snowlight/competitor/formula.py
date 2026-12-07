"""Our competitor's formula, exactly as reconstructed from its manual calculator.

The value is::

    2.297367926091
    + st * ((10/3) * x * (f - s) + (f/6) * ln(1 + c/5) / ln(21))      x = c / 100
    - |0.004317757055 * exp(0.730337772443 * s) - 2/215|
    - 0.1089 * max(0, 2.5 - s)^2
    + (f if f < -2 else 0)
    + 0.5 * |day - 3|
    - (5/6) * snow_days
    - 5 * school
    + TEMP_TABLE[t]

with ``s`` and ``f`` the storm's first hour and the hour after its last, counted from midnight
of the school day (8 PM the evening before is -4), ``st`` the storm type (:data:`STORM_TYPES`),
``c`` the chance of precipitation (0 to 100), ``t`` the 7 AM temperature in degrees F, ``day``
Monday 1 to Friday 5, ``snow_days`` the snow days already used and ``school`` the school type
(:data:`SCHOOL_TYPES`). It has no term for where the school is: the same inputs give the same
value in Dallas and in Montana.

**The temperature table** (:data:`TEMP_TABLE`) is exact at every whole degree from -10 to 45
and at the anchors below -10 and above 45. The calculator takes whole degrees, so a forecast
temperature is first rounded to the nearest whole degree (halves away from zero); a whole
degree between two anchors outside -10 to 45 (-25, 47, 63, ...) takes the straight line
between them; below -40 it is -40's value and above 80 it is 80's. Interpolating a fraction of
a degree inside -10 to 45 would be wrong: the table zigzags with a period of about four degrees.

**What it shows** (:func:`display`): "Limited" under 0, else the value rounded and capped at 99.
For scoring, its chance of no school is ``min(max(v, 0), 99) / 100`` (:func:`chance`), and its
bands (:func:`band`) are 87 and up no school, 75 to 87 possible no school, 55 to 75 a delay
likely, under 55 little or none.
"""

import math
from collections.abc import Mapping
from enum import StrEnum
from typing import Final

import numpy as np
import numpy.typing as npt

type Floats = npt.NDArray[np.float64]

BASE: Final = 2.297367926091
EXP_SCALE: Final = 0.004317757055
EXP_RATE: Final = 0.730337772443
EXP_SHIFT: Final = 2 / 215
EARLY_SQUARE: Final = 0.1089
EARLY_FROM: Final = 2.5
ENDED_BEFORE: Final = -2.0
DAY_WEIGHT: Final = 0.5
SNOW_DAY_WEIGHT: Final = 5 / 6
SCHOOL_WEIGHT: Final = 5.0

STORM_TYPES: Final[Mapping[str, float]] = {
    "none": 0.0,
    "flurries": 0.7,
    "showers": 1.2,
    "mix": 1.5,
    "snow": 2.0,
    "freezing_rain": 2.4,
    "heavy": 3.0,
}
"""The storm type ``st``: the calculator's choices and their weights."""

SCHOOL_TYPES: Final[Mapping[str, float]] = {
    "public": 0.0,
    "urban": 0.4,
    "rural": -0.4,
    "private": -0.4,
    "boarding": 1.0,
}
"""The school type ``school``."""

TEMP_TABLE: Final[Mapping[int, float]] = {
    -40: 3.574787,
    -30: 2.652654,
    -20: 2.268444,
    -15: 1.679041,
    -10: 1.359033,
    -9: 1.562121,
    -8: 1.498709,
    -7: 1.168812,
    -6: 1.105779,
    -5: 1.309627,
    -4: 1.247043,
    -3: 0.918047,
    -2: 0.856,
    -1: 1.060927,
    0: 0.99953,
    1: 0.671842,
    2: 0.611241,
    3: 0.817775,
    4: 0.758166,
    5: 0.432479,
    6: 0.374125,
    7: 0.583195,
    8: 0.526462,
    9: 0.204057,
    10: 0.149468,
    11: 0.362886,
    12: 0.311212,
    13: -0.005262,
    14: -0.052832,
    15: 0.168972,
    16: 0.127433,
    17: -0.17664,
    18: -0.208815,
    19: 0.03242,
    20: 0.015881,
    21: -0.255288,
    22: -0.242983,
    23: 0.060354,
    24: 0.133968,
    25: 0.0,
    26: 0.23292,
    27: 0.910627,
    28: 1.624763,
    29: 2.411593,
    30: 1.109576,
    31: 0.296386,
    32: -1.321019,
    33: -3.022489,
    34: -3.505822,
    35: -3.528944,
    36: -3.743193,
    37: -4.183402,
    38: -4.331626,
    39: -4.19611,
    40: -4.315119,
    41: -4.691823,
    42: -4.795029,
    43: -4.62624,
    44: -4.719881,
    45: -5.076761,
    50: -5.493794,
    60: -5.979574,
    70: -6.956607,
    80: -7.38309,
}
"""The temperature term at whole degrees F, relative to 25 F."""

COLDEST: Final = -40
WARMEST: Final = 80


def _whole_degrees() -> Floats:
    anchors = sorted(TEMP_TABLE)
    degrees = np.arange(COLDEST, WARMEST + 1, dtype=np.float64)
    return np.interp(degrees, np.array(anchors, dtype=np.float64), [TEMP_TABLE[a] for a in anchors])


_BY_DEGREE: Final = _whole_degrees()
"""The table at every whole degree from -40 to 80 (anchors exact, the line between them)."""


def whole_degree(t: Floats) -> npt.NDArray[np.int64]:
    """``t`` rounded to the nearest whole degree, halves away from zero, then held to -40..80
    (a temperature not known reads 25 F here; :func:`temperature_term` makes it NaN)."""
    known = np.nan_to_num(np.asarray(t, dtype=np.float64), nan=25.0)
    rounded = np.sign(known) * np.floor(np.abs(known) + 0.5)
    return np.asarray(np.clip(rounded, COLDEST, WARMEST), dtype=np.int64)


def temperature_term(t: Floats) -> Floats:
    """The table's value for each temperature (degrees F; rounded first, see the module), NaN
    where the temperature is not known."""
    t = np.asarray(t, dtype=np.float64)
    return np.asarray(np.where(np.isnan(t), np.nan, _BY_DEGREE[whole_degree(t) - COLDEST]))


def value(  # noqa: PLR0913, PLR0917 - the formula's eight inputs
    s: Floats,
    f: Floats,
    st: Floats,
    c: Floats,
    t: Floats,
    day: Floats,
    snow_days: Floats,
    school: Floats,
) -> Floats:
    """The formula's raw value for each set of inputs (arrays broadcast together)."""
    s, f, st, c, t, day, snow_days, school = (
        np.asarray(item, dtype=np.float64) for item in (s, f, st, c, t, day, snow_days, school)
    )
    x = c / 100.0
    storm = st * ((10.0 / 3.0) * x * (f - s) + (f / 6.0) * np.log1p(c / 5.0) / math.log(21.0))
    start = np.abs(EXP_SCALE * np.exp(EXP_RATE * s) - EXP_SHIFT)
    early = EARLY_SQUARE * np.maximum(0.0, EARLY_FROM - s) ** 2
    ended = np.where(f < ENDED_BEFORE, f, 0.0)
    return np.asarray(
        BASE
        + storm
        - start
        - early
        + ended
        + DAY_WEIGHT * np.abs(day - 3.0)
        - SNOW_DAY_WEIGHT * snow_days
        - SCHOOL_WEIGHT * school
        + temperature_term(t)
    )


def chance(v: Floats) -> Floats:
    """The value as a chance of no school: ``min(max(v, 0), 99) / 100``."""
    return np.asarray(np.clip(np.asarray(v, dtype=np.float64), 0.0, 99.0) / 100.0)


LIMITED: Final = "Limited"


def display(v: float) -> str:
    """What the calculator shows: "Limited" under 0, else the value rounded (halves up) and
    capped at 99."""
    if v < 0:
        return LIMITED
    return str(min(math.floor(v + 0.5), 99))


class Band(StrEnum):
    """The calculator's words for a value."""

    NONE = "little_or_none"
    DELAY = "delay_likely"
    POSSIBLE = "possible_no_school"
    NO_SCHOOL = "no_school"


BAND_FROM: Final[tuple[tuple[float, Band], ...]] = (
    (87.0, Band.NO_SCHOOL),
    (75.0, Band.POSSIBLE),
    (55.0, Band.DELAY),
)


def band(v: float) -> Band:
    """The band of the number shown (87 and up no school, 75 possible, 55 a delay likely):
    the value is rounded as :func:`display` rounds it before it is placed."""
    shown = min(math.floor(v + 0.5), 99)
    for low, name in BAND_FROM:
        if shown >= low:
            return name
    return Band.NONE

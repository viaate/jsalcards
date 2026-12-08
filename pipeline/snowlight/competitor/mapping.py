"""The automatic mapping from an hourly forecast to the formula's inputs.

Our competitor's automatic calculator reads the Weather Service's grid; how it turns that grid
into the manual calculator's inputs is not published, so this is a guess, written down before
any score and the same at every ZIP code and on every day:

* **The window** is the 24 hours from noon the day before to noon on the school day, local
  time. Hour ``h`` (-12 to 11) is the hour that starts ``h`` hours after midnight of the school
  day, so 8 PM the evening before is -4.
* **A storm hour** has a chance of precipitation of at least 20% (:data:`STORM_POP`) and wintry
  weather: at least 30% of the precipitation forecast frozen or freezing (snow, freezing rain
  or sleet, :data:`WINTRY_SHARE`), or any snow or ice forecast in the hour.
* ``s`` is the first storm hour, ``f`` the last storm hour + 1, ``c`` the highest chance of
  precipitation over the storm hours.
* **The storm type** ``st`` comes from the window's snow and ice: 6 inches or more "heavy" (3),
  2 or more "snow" (2), half an inch or more "showers" (1.2), less "flurries" (0.7); 0.05 inch of
  ice or more makes it at least "freezing rain" (2.4); a storm hour with 30% or more of its
  precipitation liquid makes a lighter storm a "mix" (1.5).
* With no storm hour the storm type is "none" (0), ``c`` is 0 and ``s`` and ``f`` are 0, so the
  value is the formula's calm-day base (its day of the week and temperature terms).
* ``t`` is the forecast temperature at 7 AM on the school day.
* The school type is public (0) everywhere: only public schools are scored (the labels'
  eligible schools: public, in a district, not a charter and not wholly virtual), so each ZIP
  code takes one value, the public one. The snow days used are 0 (the calculator asks its user;
  nothing in the forecast says).
"""

from dataclasses import dataclass
from typing import Final

import numpy as np
import numpy.typing as npt

from snowlight.competitor import formula

type Floats = npt.NDArray[np.float64]

WINDOW_HOURS: Final = 24
FIRST_HOUR: Final = -12
"""The window's hours, -12 (noon the day before) to 11 (11 AM to noon on the day)."""

STORM_POP: Final = 20.0
WINTRY_SHARE: Final = 30.0
MIX_LIQUID_SHARE: Final = 30.0
HEAVY_INCHES: Final = 6.0
SNOW_INCHES: Final = 2.0
SHOWERS_INCHES: Final = 0.5
ICE_INCHES: Final = 0.05


@dataclass(frozen=True, slots=True)
class Hourly:
    """A window's forecast at ``P`` points, hour by hour (``P x 24``, NaN where not read).

    ``pop`` is the chance of precipitation in the hour (0 to 100), ``frozen`` the share of the
    precipitation forecast as snow, freezing rain or sleet (0 to 100), ``snow`` and ``ice`` the
    hour's new snow and ice in inches; ``temp7`` the temperature at 7 AM (degrees F)."""

    pop: Floats
    frozen: Floats
    snow: Floats
    ice: Floats
    temp7: Floats


@dataclass(frozen=True, slots=True)
class Inputs:
    """The formula's forecast inputs at each point, and what they came from."""

    s: Floats
    f: Floats
    st: Floats
    c: Floats
    t: Floats
    storm_hours: npt.NDArray[np.int64]
    snow: Floats
    ice: Floats
    mixed: npt.NDArray[np.bool_]


def storm_type(snow: Floats, ice: Floats, mixed: npt.NDArray[np.bool_]) -> Floats:
    """The storm type of each point with a storm hour (see the module)."""
    types = formula.STORM_TYPES
    st = np.select(
        [snow >= HEAVY_INCHES, snow >= SNOW_INCHES, snow >= SHOWERS_INCHES],
        [types["heavy"], types["snow"], types["showers"]],
        default=types["flurries"],
    )
    st = np.where(ice >= ICE_INCHES, np.maximum(st, types["freezing_rain"]), st)
    return np.asarray(np.where(mixed, np.maximum(st, types["mix"]), st))


def inputs_of(hourly: Hourly, wintry_share: float = WINTRY_SHARE) -> Inputs:
    """The formula's inputs at every point of ``hourly`` (see the module); ``wintry_share``
    other than 30 is a sensitivity reading of the guess, never the published one."""
    pop = np.nan_to_num(hourly.pop, nan=0.0)
    frozen = np.nan_to_num(hourly.frozen, nan=0.0)
    snow = np.nan_to_num(hourly.snow, nan=0.0)
    ice = np.nan_to_num(hourly.ice, nan=0.0)
    wintry = (frozen >= wintry_share) | (snow > 0) | (ice > 0)
    storm = (pop >= STORM_POP) & wintry
    any_storm = storm.any(axis=1)
    hours = np.arange(FIRST_HOUR, FIRST_HOUR + WINDOW_HOURS, dtype=np.float64)
    first = np.where(storm, hours, np.inf).min(axis=1)
    last = np.where(storm, hours, -np.inf).max(axis=1)
    s = np.where(any_storm, first, 0.0)
    f = np.where(any_storm, last + 1.0, 0.0)
    c = np.where(any_storm, np.where(storm, pop, 0.0).max(axis=1), 0.0)
    mixed = (storm & (100.0 - frozen >= MIX_LIQUID_SHARE)).any(axis=1)
    snow_total = snow.sum(axis=1)
    ice_total = ice.sum(axis=1)
    st = np.where(any_storm, storm_type(snow_total, ice_total, mixed), formula.STORM_TYPES["none"])
    return Inputs(
        s=s,
        f=f,
        st=st,
        c=c,
        t=np.asarray(hourly.temp7, dtype=np.float64),
        storm_hours=storm.sum(axis=1).astype(np.int64),
        snow=snow_total,
        ice=ice_total,
        mixed=mixed,
    )


def values(found: Inputs, weekday: int, school: float, snow_days: float = 0.0) -> Floats:
    """The formula's value at every point for a school day (``weekday`` Monday 1 to Friday 5)."""
    return formula.value(
        found.s,
        found.f,
        found.st,
        found.c,
        found.t,
        np.full(found.s.shape, float(weekday)),
        np.full(found.s.shape, snow_days),
        np.full(found.s.shape, school),
    )

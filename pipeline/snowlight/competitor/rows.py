"""One day's scored rows: each labeled district's schools in each ZIP code, both chances beside
the outcome (:mod:`snowlight.competitor.score`).

A row's ``winter`` says the day had winter weather either side could see: a winter alert class
on our side, or snow or ice in the blend's forecast at the ZIP code. The live lists name no
reason for almost every status, so a closing for a flood, a storm or fog reads like a snow day;
the winter-weather board keeps a closing or delay only where ``winter`` holds."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Final

import numpy as np
import numpy.typing as npt

from snowlight.competitor import formula
from snowlight.competitor.places import Directory, Zctas, ZipPlaces
from snowlight.competitor.truth import Outcome

type Floats = npt.NDArray[np.float64]


@dataclass(frozen=True, slots=True)
class Ours:
    """Our chance of no school for each district (index), whether its day had a winter alert at
    the issue, and our chance of a delay."""

    p: Mapping[int, float]
    alert: Mapping[int, bool]
    delay: Mapping[int, float] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Theirs:
    """Our competitor's value at each ZIP code (NaN off its grid), whether the forecast had a
    storm hour there, and whether that storm brought snow or ice (:func:`wintry_of`)."""

    value: Floats
    storm: npt.NDArray[np.bool_]
    wintry: npt.NDArray[np.bool_] | None = None


WINTRY_SNOW: Final = 0.1
WINTRY_ICE: Final = 0.01


def wintry_of(storm: npt.NDArray[np.bool_], snow: Floats, ice: Floats) -> npt.NDArray[np.bool_]:
    """The ZIP codes whose forecast had a storm hour bringing at least a tenth of an inch of
    snow or a hundredth of ice over the window: winter weather either side could see."""
    return np.asarray(storm & ((snow >= WINTRY_SNOW) | (ice >= WINTRY_ICE)))


def rows_of(  # noqa: PLR0913, PLR0917 - the day, the issue, both sides and where the schools are
    day: date,
    issue: str,
    outcomes: Mapping[int, Outcome],
    ours: Ours,
    theirs: Theirs,
    directory: Directory,
    zips: ZipPlaces,
    zctas: Zctas,
) -> list[dict[str, Any]]:
    """Every labeled district's eligible schools, grouped by ZIP code, with both chances."""
    eligible = np.flatnonzero(directory.eligible)
    district = directory.district[eligible]
    zip_index = zips.school_zip[eligible]
    keys, weight = np.unique(np.column_stack([district, zip_index]), axis=0, return_counts=True)
    chance = formula.chance(theirs.value)
    found: list[dict[str, Any]] = []
    for (k, z), w in zip(keys.tolist(), weight.tolist(), strict=True):
        outcome = outcomes.get(k)
        p = ours.p.get(k)
        if outcome is None or outcome is Outcome.UNKNOWN or p is None:
            continue
        value = float(theirs.value[z])
        if np.isnan(value):
            continue
        found.append(
            {
                "day": day,
                "issue": issue,
                "district": k,
                "zip": zctas.codes[z],
                "state": zips.state[z],
                "region": zips.region[z],
                "alert": bool(ours.alert.get(k, False)),
                "storm": bool(theirs.storm[z]),
                "winter": bool(ours.alert.get(k, False))
                or (theirs.wintry is not None and bool(theirs.wintry[z])),
                "y": 1.0 if outcome is Outcome.NO_SCHOOL else 0.0,
                "delayed": 1.0 if outcome is Outcome.DELAYED else 0.0,
                "ours": float(p),
                "ours_any": min(1.0, float(p) + float(ours.delay.get(k, 0.0))),
                "theirs": float(chance[z]),
                "value": value,
                "weight": float(w),
            }
        )
    return found

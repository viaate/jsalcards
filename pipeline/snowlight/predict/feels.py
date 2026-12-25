"""How cold it feels at 7 AM where school is closed (docs/predict.md, "How cold it feels at 7 AM").

The page of a closed school says the weather of its day. This puts one number beside the chance of
a district's day, ``feels_7am``: the pass's own forecast of how cold it feels at 7 AM on that day,
on the district's clock (the number the cold term reads and the frozen record keeps). It is put on
a file already made, so no chance, reason, previous chance or size choice can read it.

* Only on a day that a school of the district is **closed** on, in ``live/closings.json``. A
  district with only delayed, remote or early schools says nothing here. A day is matched by its
  own date: a closing for tomorrow never puts today's number on the file.
* Only where every school that decides for the district was read, each within
  :data:`APART` degrees of the number: it is said to a school, so it must be true of that school.
  (A charter or virtual school decides nothing where there are others, so its point is not read:
  it is told its district's number, as it is told its district's snow.)
* A closings file of another directory edition says nothing: its schools are other schools.
"""

from collections.abc import Collection, Mapping
from datetime import date
from typing import Final

from snowlight.directory.points import NO_DISTRICT, Points
from snowlight.predict.forecast_values import DistrictForecast as Read
from snowlight.predict.forecast_values import Forecasts
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import ClosingsFile
from snowlight.schemas.predictions import DistrictForecast, Forecast, PredictionsFile
from snowlight.schemas.vocab import Status

APART: Final = 3.0
"""The most any deciding school may feel colder or warmer than the number said (degrees F)."""

LOWEST, HIGHEST = -80, 130
"""The contract's own bounds (:data:`snowlight.schemas.predictions.Fahrenheit`)."""


def closed_days(
    closings: ClosingsFile, stamp: DirectoryStamp, points: Points
) -> frozenset[tuple[int, date]]:
    """Each district (by its index) and day that a school of the district is closed on."""
    if closings.directory != stamp:
        return frozenset()
    found: set[tuple[int, date]] = set()
    for group in closings.days:
        for school, status in zip(group.schools(), group.statuses, strict=True):
            if status == Status.CLOSED:
                district = int(points.district[school])
                if district != NO_DISTRICT:
                    found.add((district, group.day))
    return frozenset(found)


def degrees(found: Read | None) -> int | None:
    """The number a district's day may say, or ``None``."""
    if (
        found is None
        or found.feels is None
        or found.feels_low is None
        or found.feels_high is None
        or found.feels - found.feels_low > APART
        or found.feels_high - found.feels > APART
        or not LOWEST <= found.feels <= HIGHEST
    ):
        return None
    return found.feels


def at_seven(
    closed: Collection[tuple[int, date]], forecasts: Forecasts, days: Collection[date]
) -> dict[tuple[int, date], int]:
    """The number of each closed district-day of ``days`` that has one."""
    return {
        (district, day): value
        for district, day in closed
        if day in days and (value := degrees(forecasts.get(day, district))) is not None
    }


def with_feels(made: PredictionsFile, cold: Mapping[tuple[int, date], int]) -> PredictionsFile:
    """``made`` with those numbers on its districts' school days, and nothing else moved: a day
    off has no day to put one on. ``made`` itself where none is put."""
    if not cold:
        return made
    districts: dict[int, DistrictForecast] = {}
    for position, entry in enumerate(made.districts):
        days = tuple(
            item.model_copy(update={"feels_7am": value})
            if isinstance(item, Forecast) and (value := cold.get((entry.district, day))) is not None
            else item
            for day, item in zip(made.days, entry.days, strict=True)
        )
        if any(new is not old for new, old in zip(days, entry.days, strict=True)):
            districts[position] = entry.model_copy(update={"days": days})
    if not districts:
        return made
    rows = tuple(districts.get(k, entry) for k, entry in enumerate(made.districts))
    return made.model_copy(update={"districts": rows})

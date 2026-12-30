"""Our side: the chances a published ``predictions/latest.json`` gave, and its time zones.

The file is read as plain JSON (it is ours and already checked when it was published): each
district's ``p_no_school`` for the day asked, where the day is a school day of the file
(``state: forecast``), and whether that day's base counted an alert class (``why.base.kind`` is
``class``: a winter advisory, warning or cold day as the pass saw the alerts; or
``state_record`` naming an alert or a weather: such a day from a state's own record; or
``cold_start``: an extreme cold warning day where it starts; or ``cold_morning`` naming an alert or
a weather: a snow alert's day where a very cold morning gives the greater chance. A very cold
morning with no such alert out is a day with no alert here, a cold weather advisory out or not).

Ours on every board is A, the chance without the trial (stage 2): a day the pass served C on
carries the trial's step, which :func:`ours_on` takes off, so the pairs, the live board and the
leaderboard's A stay A after a switch (DECISIONS2 3); the published C per district-day is in
the C files (``c`` where a step was shown).
"""

import json
from collections.abc import Mapping, Sequence
from datetime import date
from typing import Any, Final

from snowlight.competitor.places import Directory
from snowlight.competitor.rows import Ours

FORECAST: Final = "forecast"
CLASS_BASE: Final = "class"
COLD_START_BASE: Final = "cold_start"
STATE_RECORD_BASE: Final = "state_record"
AFTER_HIGH_BASE: Final = "after_high"
COLD_MORNING_BASE: Final = "cold_morning"
TRIAL_KIND: Final = "trial"


class ServedError(ValueError):
    """A predictions file that does not hold the day asked, or does not read."""


class UnreadableError(ServedError):
    """A predictions file whose body does not read (it may have come back cut short)."""


def parse(data: bytes) -> dict[str, Any]:
    """A predictions file's JSON.

    Raises:
        UnreadableError: it is not a JSON object with ``days`` and ``districts``.
    """
    try:
        found = json.loads(data)
    except ValueError as error:
        raise UnreadableError(f"the predictions file does not read: {error}") from error
    if not isinstance(found, dict) or "days" not in found or "districts" not in found:
        raise UnreadableError("the predictions file has no days or districts")
    return found


def ours_on(found: Mapping[str, Any], day: date, districts: int | None = None) -> Ours:
    """Each district's chance and alert on ``day`` (``districts``: the directory's district
    count, which every index must be under).

    Raises:
        ServedError: the file does not hold ``day``, or names a district past ``districts``.
    """
    days = [str(item) for item in found["days"]]
    if day.isoformat() not in days:
        raise ServedError(f"the predictions file holds {days}, not {day.isoformat()}")
    at = days.index(day.isoformat())
    p: dict[int, float] = {}
    alert: dict[int, bool] = {}
    delay: dict[int, float] = {}
    for item in found["districts"]:
        entry = item["days"][at]
        if entry.get("state") != FORECAST:
            continue
        k = int(item["district"])
        if districts is not None and not 0 <= k < districts:
            raise ServedError(f"the predictions file names district {k} of {districts}")
        # A on every board (DECISIONS2 3): the chance without the trial's step, whose points
        # are whole percent, and A's own late start where the step held it.
        step = _trial_step(entry)
        if step is None:
            p[k] = float(entry["p_no_school"])
            delay[k] = float(entry.get("p_delay", 0.0))
        else:
            p[k] = (round(float(entry["p_no_school"]) * 100) - int(step.get("points", 0))) / 100
            held = step.get("delay_before")
            delay[k] = float(entry.get("p_delay", 0.0) if held is None else held)
        base = entry.get("why", {}).get("base", {})
        # An alert day from a state's own record, or at the floor its forecast high gives it,
        # names its alert or weather; the day after a closing names neither (that day has no
        # alert class). So does a snow alert's day that starts at its very cold morning.
        alert[k] = base.get("kind") in {CLASS_BASE, COLD_START_BASE} or (
            base.get("kind") in {STATE_RECORD_BASE, AFTER_HIGH_BASE, COLD_MORNING_BASE}
            and (base.get("alert") or base.get("weather")) is not None
        )
    return Ours(p=p, alert=alert, delay=delay)


def _trial_step(entry: Mapping[str, Any]) -> Mapping[str, Any] | None:
    """A day's trial step (stage 2), or ``None``."""
    reasons = entry.get("why", {}).get("reasons", ())
    return next((r for r in reasons if r.get("kind") == TRIAL_KIND), None)


def school_zones(found: Mapping[str, Any], directory: Directory) -> list[str | None]:
    """Each school's time zone: its district's, or (a private school) its own entry's."""
    zones: Sequence[str] = found.get("zones", ())
    by_district = {int(item["district"]): item.get("time_zone") for item in found["districts"]}
    by_school = {
        int(item["school"]): zones[int(item["zone"])]
        for item in found.get("schools", ())
        if 0 <= int(item.get("zone", -1)) < len(zones)
    }
    return [
        by_district.get(k) if k >= 0 else by_school.get(i)
        for i, k in enumerate(directory.district.tolist())
    ]


def generated_at(found: Mapping[str, Any]) -> str:
    """The file's ``generated_at``."""
    return str(found.get("generated_at", ""))

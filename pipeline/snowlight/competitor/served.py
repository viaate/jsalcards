"""Our side: the chances a published ``predictions/latest.json`` gave, and its time zones.

The file is read as plain JSON (it is ours and already checked when it was published): each
district's ``p_no_school`` for the day asked, where the day is a school day of the file
(``state: forecast``), and whether that day's base counted an alert class (``why.base.kind`` is
``class``: a winter advisory, warning or cold day as the pass saw the alerts).
"""

import json
from collections.abc import Mapping, Sequence
from datetime import date
from typing import Any, Final

from snowlight.competitor.places import Directory
from snowlight.competitor.rows import Ours

FORECAST: Final = "forecast"
CLASS_BASE: Final = "class"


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
        p[k] = float(entry["p_no_school"])
        delay[k] = float(entry.get("p_delay", 0.0))
        base = entry.get("why", {}).get("base", {})
        alert[k] = base.get("kind") == CLASS_BASE
    return Ours(p=p, alert=alert, delay=delay)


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

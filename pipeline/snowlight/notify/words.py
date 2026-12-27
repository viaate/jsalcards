"""The words of an iPhone alert, and its whole body as Apple gets it.

The words are the site's, short enough for a Lock Screen: "2-hour delay today. Buses run snow
routes. No breakfast." A status's plain details are the site's own sentences
(``web/src/copy-details.ts``; ``tests/notify/test_words.py`` holds each to it), at most
:data:`DETAILS_MOST` of them. The body is fixed with the app (docs/notify.md, "iPhones").
"""

import json
from collections.abc import Mapping, Sequence
from datetime import date, datetime, time, timedelta
from typing import Final
from zoneinfo import ZoneInfo

from snowlight.notify.rules import Push
from snowlight.schemas.vocab import Detail

DETAILS_MOST: Final = 3
NAME_MOST: Final = 120
LOUD_FROM: Final = time(5)
"""From this school time on, news about today may break through a Focus."""

SAID: Final[Mapping[Detail, str]] = {
    Detail.STUDENTS_AND_STAFF: "For students and staff.",
    Detail.STAFF_REPORT: "Staff go in, students stay home.",
    Detail.STAFF_LATE: "Staff start late too.",
    Detail.BUSES_SNOW_ROUTES: "Buses run snow routes.",
    Detail.BUSES_EMERGENCY_ROUTES: "Buses run emergency routes.",
    Detail.BUSES_PAVED_ROADS: "Buses run on paved roads only.",
    Detail.BUSES_LIMITED: "Buses run limited routes.",
    Detail.NO_BUSES: "No buses.",
    Detail.NO_BREAKFAST: "No breakfast.",
    Detail.NO_LUNCH: "No lunch.",
    Detail.NO_HOT_LUNCH: "No hot lunch.",
    Detail.GRAB_AND_GO: "Grab-and-go meals.",
    Detail.NO_AM_PREK: "No morning pre-K.",
    Detail.NO_PM_PREK: "No afternoon pre-K.",
    Detail.NO_PREK: "No pre-K.",
    Detail.ACTIVITIES_CANCELLED: "Activities cancelled.",
    Detail.AFTER_SCHOOL_CANCELLED: "After-school activities cancelled.",
    Detail.EVENING_CANCELLED: "Evening activities cancelled.",
    Detail.CHILDCARE_CLOSED: "Childcare closed.",
    Detail.CHILDCARE_OPEN: "Childcare open.",
    Detail.OFFICES_CLOSED: "Offices closed.",
    Detail.OFFICES_OPEN: "Offices open.",
}


def packed(value: object) -> bytes:
    """``value`` as the JSON Apple gets. Half of a surrogate pair (no text at all) reads "?"."""
    text = json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    return text.encode("utf-8", "replace")


def clock(minute: int) -> str:
    """Minutes after midnight as "10:00 AM"."""
    return f"{minute // 60 % 12 or 12}:{minute % 60:02} {'AM' if minute < 720 else 'PM'}"  # noqa: PLR2004


def _hours(minutes: int) -> str | None:
    """ "2" or "2½" for whole and, past two, half hours, as the site says them."""
    if minutes >= 60 and minutes % 60 == 0:  # noqa: PLR2004 - minutes in an hour
        return str(minutes // 60)
    if minutes > 120 and minutes % 60 == 30:  # noqa: PLR2004 - two hours, half an hour
        return f"{minutes // 60}½"
    return None


def _delay(minutes: int) -> str:
    hours = _hours(minutes)
    return f"{minutes}-minute delay" if hours is None else f"{hours}-hour delay"


def _early(minutes: int) -> str:
    hours = _hours(minutes)
    if hours is None:
        return f"{minutes} {'minute' if minutes == 1 else 'minutes'} early."
    return f"{hours} {'hour' if hours == '1' else 'hours'} early."


def _when(day: date, today: date) -> str:
    if day == today:
        return "today"
    if day == today + timedelta(days=1):
        return f"tomorrow, {day:%A}"
    return f"{day:%A}"


def _whole(value: object) -> int | None:
    return value if type(value) is int else None


def status_words(
    status: str, when: str, shift: int | None, minute: int | None, details: Sequence[int] = ()
) -> str:
    """A posted status: its day, its times, then at most three plain details."""
    if status == "delayed":
        if shift is not None:
            said = [f"{_delay(shift)} {when}."]
            if minute is not None:
                said.append(f"Starts at {clock(minute)}.")
        elif minute is not None:
            said = [f"Starts at {clock(minute)} {when}."]
        else:
            said = [f"Delayed {when}."]
    elif status == "early_dismissal":
        if minute is not None:
            said = [f"Early dismissal {when} at {clock(minute)}."]
        else:
            said = [f"Early dismissal {when}."]
            if shift is not None:
                said.append(_early(shift))
    else:
        said = [f"{'Remote' if status == 'remote' else 'Closed'} {when}."]
    known = [SAID[Detail(code)] for code in sorted(set(details)) if code in set(Detail)]
    return " ".join([*said, *known[:DETAILS_MOST]])


def body_words(payload: Mapping[str, object], day: date, today: date) -> str:
    """The text of one of the rules' pushes (:class:`~snowlight.notify.rules.Push`)."""
    when = _when(day, today)
    kind = payload.get("kind")
    if kind == "lifted":
        return f"Open {when}."
    if kind == "status":
        details = payload.get("details")
        return status_words(
            str(payload.get("status")),
            when,
            _whole(payload.get("shift")),
            _whole(payload.get("clock")),
            details if isinstance(details, list) else (),
        )
    rose = " It went up." if payload.get("rise") else ""
    return f"{payload.get('percent')}% chance of no school {when}.{rose}"


def alert(push: Push, now: datetime) -> bytes:
    """One of the rules' pushes as the alert the app reads (docs/notify.md, "iPhones")."""
    zone = str(push.payload.get("zone"))
    local = now.astimezone(ZoneInfo(zone))
    kind = str(push.payload.get("kind"))
    name = push.school.name[:NAME_MOST]
    loud = kind in {"status", "lifted"} and push.day == local.date() and local.time() >= LOUD_FROM
    aps = {
        "alert": {"title": name, "body": body_words(push.payload, push.day, local.date())},
        "sound": "default",
        "thread-id": push.school.id,
        "category": "SCHOOL",
        "interruption-level": "time-sensitive" if loud else "active",
        "relevance-score": 1,
        "mutable-content": 1,
    }
    said: dict[str, object] = {
        "aps": aps,
        "v": 1,
        "school": push.school.id,
        "name": name,
        "day": push.day.isoformat(),
        "zone": zone,
        "kind": kind,
    }
    if kind == "status":
        said["status"] = push.payload.get("status")
    return packed(said)

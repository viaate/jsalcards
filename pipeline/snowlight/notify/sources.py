"""The published files as the notification rules read them, by school id.

* :func:`statuses` and :func:`open_days`: the live closings and opens files (what the map
  shows), each row's school index turned into its id through the deployed directory.
* :func:`outlooks`: the predictions file's chance of no school per day for each school,
  from its district's forecast, or its own for a private school (S7-2).

A file is read only when it is the deployed directory's (its stamp) and fresh: a status
older than :data:`FRESH` is never sent as current (the page stops calling the file live
then too). A closings file that is neither says nothing of any school
(:func:`status_days`): that is never read as "no school has a status". Nor is one that was
emptied (:func:`emptied`), which looks like a quiet day's.
"""

import json
from collections.abc import Collection, Mapping, Sequence
from datetime import date, datetime, timedelta
from typing import Final
from zoneinfo import ZoneInfo

from snowlight.notify.rules import Outlook, Shown
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import ClosingsFile, OpensFile
from snowlight.schemas.predictions import Forecast, PredictionsFile

FRESH: Final = timedelta(minutes=20)
"""How old a closings file may be (``LIVE_FRESH_MS`` in the web)."""
AHEAD: Final = timedelta(seconds=60)


def fresh(generated_at: datetime, now: datetime) -> bool:
    """Whether a live file written at ``generated_at`` is current at ``now``."""
    age = now - generated_at
    return -AHEAD <= age <= FRESH


def statuses(
    closings: ClosingsFile, ids: Sequence[str], wanted: Collection[str]
) -> dict[str, dict[date, Shown]]:
    """Each wanted school's status by local day, as the file shows it."""
    found: dict[str, dict[date, Shown]] = {}
    for row in closings.closings():
        if row.school >= len(ids):
            continue
        school = ids[row.school]
        if school not in wanted:
            continue
        found.setdefault(school, {})[row.day] = Shown(
            status=row.status,
            shift=row.shift_minutes,
            clock=row.clock_minute,
            details=tuple(int(detail) for detail in row.details),
        )
    return found


def open_days(
    opens: OpensFile | None, ids: Sequence[str], wanted: Collection[str]
) -> frozenset[tuple[str, date]]:
    """The wanted schools' explicit open statements, as (id, local day)."""
    if opens is None:
        return frozenset()
    return frozenset(
        (ids[item.school], item.day)
        for item in opens.opens
        if item.school < len(ids) and ids[item.school] in wanted
    )


def _percent(day: object) -> int | None:
    if isinstance(day, Forecast):
        return round(day.p_no_school * 100)
    return None


def outlooks(
    file: PredictionsFile,
    ids: Sequence[str],
    district_of: Sequence[int | None],
    wanted: Collection[str],
) -> dict[str, Outlook]:
    """Each wanted school's chance of no school by day: its district's, or for a school with
    no district its own (the file's private schools). A school the file gives no chance
    (its district or itself left out) gets none."""
    index = {school: position for position, school in enumerate(ids)}
    districts = {entry.district: entry for entry in file.districts}
    private = {entry.school: entry for entry in file.schools}
    found: dict[str, Outlook] = {}
    for school in wanted:
        position = index.get(school)
        if position is None or position >= len(district_of):
            continue
        district = district_of[position]
        if district is not None:
            entry = districts.get(district)
            if entry is None:
                continue
            days = {
                day: _percent(forecast) for day, forecast in zip(file.days, entry.days, strict=True)
            }
            found[school] = Outlook(zone=entry.time_zone, percent=days)
            continue
        own = private.get(position)
        if own is None:
            continue
        days = {
            day: _percent(file.outlooks[outlook])
            for day, outlook in zip(file.days, own.days, strict=True)
        }
        found[school] = Outlook(zone=file.zones[own.zone], percent=days)
    return found


def why_not_known(
    closings: ClosingsFile | None, stamp: DirectoryStamp, now: datetime
) -> str | None:
    """Why the closings file cannot say which schools have a status now (``None``: it can)."""
    if closings is None:
        return "is not there"
    if closings.directory != stamp:
        return "is for another directory"
    if not fresh(closings.generated_at, now):
        return f"is not from the last {FRESH // timedelta(minutes=1)} minutes"
    return None


def emptied(season: bytes | None) -> bool:
    """Whether no list is in the live files, by the season file's bytes: they were blanked
    (any blank, docs/live.md) and the reader has not filled them since, or they are from a run
    that reads no list and publishes the admin's statuses alone. Both write a closings file like
    a quiet day's: fresh, this directory's, no closed school of a list in it. Only the files
    beside it tell: both leave the season file's ``content_sha256`` null, which no upload with
    the lists does, and the first one after them writes that file anew (a day later at
    most for a reader that lost its season ledger too: docs/live.md, "The file"). Only that key
    is read, so one this code does not know hides nothing.

    Raises:
        KeyError, TypeError, ValueError: it does not read, so nobody can tell.
    """
    return season is not None and json.loads(season)["content_sha256"] is None


def status_days(
    closings: ClosingsFile | None,
    stamp: DirectoryStamp,
    ids: Sequence[str],
    wanted: Collection[str],
    now: datetime,
) -> frozenset[tuple[str, date]] | None:
    """The wanted school-days the closings file shows a status for, or ``None`` when it cannot
    say (:func:`why_not_known`): any of them may have one then."""
    if closings is None or why_not_known(closings, stamp, now) is not None:
        return None
    return frozenset(
        (school, day) for school, days in statuses(closings, ids, wanted).items() for day in days
    )


def status_facts(
    shown: Mapping[str, Mapping[date, Shown]],
    opens: Collection[tuple[str, date]],
    zones: Mapping[str, str],
    now: datetime,
) -> frozenset[str]:
    """What the status rules read of the files, one text for each school-day ("ID DAY VALUE"):
    the statuses and open statements on each school's local today and tomorrow. A pass whose
    facts were all there at the last one has no new status to send."""
    days: dict[str, tuple[date, date]] = {}
    for zone in set(zones.values()):
        today = now.astimezone(ZoneInfo(zone)).date()
        days[zone] = (today, today + timedelta(days=1))
    said = [
        (school, day, status.value())
        for school, by_day in shown.items()
        for day, status in by_day.items()
    ]
    said += [(school, day, "open") for school, day in opens if day not in shown.get(school, {})]
    return frozenset(
        f"{school} {day:%Y%m%d} {value}"
        for school, day, value in said
        if school in zones and day in days[zones[school]]
    )

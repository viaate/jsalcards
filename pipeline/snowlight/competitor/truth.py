"""What each district did on a live day, from the live host's public day timelines.

The day timeline (``live/days/<day>.json``) holds every school whose status the map showed that
day; a school's last status is what it did. One that went dark before the day ended keeps the
last status it showed if one was showing at 09:30 local, and was taken back otherwise: the labels'
own rule, from the one place both read it (:mod:`snowlight.predict.day_status`; since Dec 22,
2026, before which every school that went dark was left out, so a closed district whose lines all
went read as open where a list carries it). A district's outcome follows the labels' shares
(:mod:`snowlight.predict.labels`), over its eligible schools (public, not a charter, not wholly
virtual):

* **no school** when at least half were shown closed or remote for winter weather (a winter
  storm, ice, extreme cold, or no reason named);
* **delayed** when at least half were shown delayed for it;
* **open** when at most a tenth were shown with any status, some list is known to carry the
  district (below), no school of it had its status taken back that day, and, from
  :data:`~snowlight.predict.morning_reads.FIRST_DAY` on, a list that carries it was read whole
  that morning (:mod:`snowlight.predict.morning_reads`: a quiet list nobody read says nothing);
* **unknown** otherwise (partly shown, taken back, unread, or no list known to carry it).

**Planned break days.** On a :func:`~snowlight.predict.calendar.likely_break` day (Election Day,
Veterans Day, the Monday to Wednesday of Thanksgiving week, 18 December to 3 January and the
other days off it names) every district is unknown, as the labels' own rule has it
(:mod:`snowlight.predict.labels`, ``break``): a closing listed then is mostly a planned day off,
and a quiet list says nothing about the weather (:func:`scored`).

**Which districts a list carries.** The private record of which lists were read each morning
never leaves the live job (only the districts read do), so this uses the archive's audience rule
on the public record: a
district is carried from the first live day the map showed one of its schools, once the map has
shown it on two or more live days (a status taken back does not count as shown; one that went
dark later in the day does). A district never shown is unknown, never open: the
comparison scores only places some list is known to report.
"""

from collections.abc import Collection, Iterable, Mapping
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, field
from datetime import date
from enum import StrEnum
from typing import Final

import numpy as np
import numpy.typing as npt

from snowlight.competitor.places import Directory
from snowlight.predict.calendar import likely_break
from snowlight.predict.config import LabelSettings
from snowlight.predict.day_status import last_statuses
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.vocab import Reason, Status

NO_SCHOOL_SHARE: Final = 0.5
DELAYED_SHARE: Final = 0.5
OPEN_MAX_SHARE: Final = 0.10
AUDIENCE_DAYS: Final = 2

WINTER_REASONS: Final = frozenset({Reason.WINTER_STORM, Reason.ICE, Reason.EXTREME_COLD})


class Outcome(StrEnum):
    """What a district did."""

    NO_SCHOOL = "no_school"
    DELAYED = "delayed"
    OPEN = "open"
    UNKNOWN = "unknown"


@dataclass(frozen=True, slots=True)
class Shown:
    """A school's last status of the day and its reason code (``None``: none named)."""

    status: Status
    reason: int | None

    @property
    def winter(self) -> bool:
        """Whether the status is for winter weather (or names no reason)."""
        return self.reason is None or self.reason in WINTER_REASONS


@dataclass(frozen=True, slots=True)
class Told:
    """What a day's timeline says of its schools: each one's last status, and the schools whose
    status was taken back (:func:`~snowlight.predict.day_status.last_statuses`)."""

    shown: Mapping[int, Shown] = field(default_factory=dict)
    taken_back: frozenset[int] = frozenset()


def told(timeline: DayTimeline, settings: LabelSettings) -> Told:
    """What ``timeline`` says each of its schools did."""
    shown: dict[int, Shown] = {}
    taken_back: set[int] = set()
    for school, at in last_statuses(timeline, settings):
        status = None if at is None else timeline.statuses[at]
        if at is None or status is None:
            taken_back.add(school)
        else:
            shown[school] = Shown(Status(status), timeline.reasons[at])
    return Told(shown, frozenset(taken_back))


def last_shown(timeline: DayTimeline, settings: LabelSettings) -> dict[int, Shown]:
    """Each school's last status on the timeline's day; a school whose status was taken back is
    left out (:func:`told`)."""
    return dict(told(timeline, settings).shown)


def district_schools(directory: Directory) -> list[npt.NDArray[np.int64]]:
    """Each district's eligible school indexes."""
    eligible = np.flatnonzero(directory.eligible)
    order = eligible[np.argsort(directory.district[eligible], kind="stable")]
    bounds = np.searchsorted(directory.district[order], np.arange(len(directory.district_ids) + 1))
    return [order[bounds[k] : bounds[k + 1]] for k in range(len(directory.district_ids))]


def districts_shown(shown: Mapping[int, Shown], directory: Directory) -> set[int]:
    """The districts with an eligible school shown with any status."""
    return {
        int(directory.district[school])
        for school in shown
        if 0 <= school < len(directory) and directory.eligible[school]
    }


def carried(days: Mapping[date, set[int]], minimum: int = AUDIENCE_DAYS) -> dict[int, date]:
    """Each district some list carries, with the first day it was shown: those shown on at
    least ``minimum`` days."""
    seen: dict[int, list[date]] = {}
    for day in sorted(days):
        for district in days[day]:
            seen.setdefault(district, []).append(day)
    return {k: found[0] for k, found in seen.items() if len(found) >= minimum}


def scored(day: date) -> bool:
    """Whether the truth gives any district an outcome on ``day``: not on a planned break day
    (:func:`~snowlight.predict.calendar.likely_break`, the labels' own rule). What holds earlier
    results (the leaderboard's issues, the lead-time file's days) drops one on a day it is not."""
    return not likely_break(day)


def outcomes(  # noqa: PLR0913 - the day, what it showed and what says a quiet district is open
    shown: Mapping[int, Shown],
    schools: Iterable[npt.NDArray[np.int64]],
    day: date,
    audience: Mapping[int, date],
    *,
    taken_back: AbstractSet[int] = frozenset(),
    read: Collection[int] | None = None,
) -> dict[int, Outcome]:
    """Each district's outcome on ``day`` (unknown ones left out; every one on a day the truth
    does not score, :func:`scored`). ``taken_back``: the schools whose status was taken back that
    day, whose districts are never open. ``read``: the districts a list that carries them was
    read whole for that morning, the only ones that can be open (``None``: a day from before
    those are known, :data:`~snowlight.predict.morning_reads.FIRST_DAY`)."""
    found: dict[int, Outcome] = {}
    if not scored(day):
        return found
    for k, members in enumerate(schools):
        total = len(members)
        if not total:
            continue
        closed = delayed = any_status = 0
        for school in members.tolist():
            lit = shown.get(school)
            if lit is None:
                continue
            any_status += 1
            if not lit.winter:
                continue
            if lit.status in (Status.CLOSED, Status.REMOTE):
                closed += 1
            elif lit.status is Status.DELAYED:
                delayed += 1
        if closed / total >= NO_SCHOOL_SHARE:
            found[k] = Outcome.NO_SCHOOL
        elif delayed / total >= DELAYED_SHARE:
            found[k] = Outcome.DELAYED
        elif (
            any_status / total <= OPEN_MAX_SHARE
            and k in audience
            and audience[k] <= day
            and (read is None or k in read)
            and taken_back.isdisjoint(members.tolist())
        ):
            found[k] = Outcome.OPEN
    return found

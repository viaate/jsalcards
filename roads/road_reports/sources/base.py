"""What every source is made of."""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any, ClassVar

from road_reports import scale
from road_reports.net import ChangedError, Web
from road_reports.shapes import Shape

MINUTE = 60
HOUR = 3600
DAY = 24 * HOUR


@dataclass(frozen=True)
class Report:
    """What a source says about one road piece (or station) right now."""

    key: str  # the piece, as the source names it
    kind: int  # scale.REPORT, NONE, UNKNOWN or PLOW
    value: int | None = None  # 0 to 5, or None when the kind has no value
    status: str = ""  # the source's own mark on the report, such as ACTIVE-STALE
    words: str = ""  # the source's own words
    time: int | None = None  # when the source says it was made; None when it does not say


@dataclass(frozen=True)
class Piece:
    """What a road piece is: this rarely changes."""

    key: str
    state: str
    road: str = ""  # "I-35"
    where: str = ""  # "Exit 3 to Exit 9"
    rank: str = ""  # interstate, us, state, street, station, area or other
    shape: Shape = field(default_factory=list)


@dataclass
class Reading:
    reports: list[Report]
    pieces: list[Piece] = field(default_factory=list)  # new ones, or all when shapes were read
    notes: list[str] = field(default_factory=list)  # for the log
    counts: list[tuple[str, str, int]] = field(default_factory=list)  # day, area, number of calls


class Source:
    """One source. A subclass sets the facts below and writes `read`."""

    name: ClassVar[str]
    title: ClassVar[str]
    states: ClassVar[tuple[str, ...]]
    on = True
    why = ""  # why it is switched off, or what to know about it
    every = HOUR  # seconds between two readings
    storm_every: int | None = None  # the same while roads are covered
    credit: ClassVar[str]
    licence: ClassVar[str]
    terms: ClassVar[str]  # where the licence was read
    hosts: ClassVar[tuple[str, ...]]
    own_use = False  # True: for our own tests only, left out of an export, also when switched on
    may_be_empty = False  # True: an empty answer is a normal answer
    lists_all = True  # False: it lists trouble only, so the number of pieces jumps
    counts_time = True  # False: stations. They report every minute, so a newer time alone is no
    # news, and `read` itself drops a station that has been silent for hours
    max_age = scale.MAX_AGE
    dated = False  # True: every report comes with its time, so one without can't be believed
    shapes_every = 7 * DAY

    def age_limit(self, state: str) -> int:  # noqa: ARG002 - some sources differ by state
        return self.max_age

    def is_dated(self, state: str) -> bool:  # noqa: ARG002 - the same
        return self.dated

    def tells_age(self, state: str) -> bool:  # noqa: ARG002 - the same
        """Does the time say when somebody looked at the road?"""
        return self.counts_time

    def pace(self, values: Sequence[int]) -> int:
        """Seconds to the next reading, from the values just read."""
        if self.storm_every and values:
            bad = sum(1 for value in values if value >= scale.PARTLY)
            if bad / len(values) >= 0.05:
                return self.storm_every
        return self.every

    def read(self, web: Web, known: set[str], shapes: bool, now: int) -> Reading:
        """Reads the source once.

        `known`: the pieces we hold. `shapes`: it is time to read all shapes anew. `now`: seconds
        since 1970.
        """
        raise NotImplementedError


def need(row: Any, *names: str) -> None:
    """Stops with a clear message when a field this program needs is missing."""
    if not isinstance(row, dict):
        raise ChangedError("a row is not a set of named fields any more")
    missing = [name for name in names if name not in row]
    if missing:
        raise ChangedError("missing: " + ", ".join(missing))


def epoch(value: object) -> int | None:
    """Milliseconds since 1970, as map servers write times, in seconds."""
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
        return int(value // 1000)
    return None


def iso(text: object) -> int | None:
    """A time such as 2026-12-22T16:52:46-07:00. Without an offset it is no time for us."""
    if not isinstance(text, str):
        return None
    try:
        # Python 3.9 reads a part of a second only when it has 3 or 6 digits. We need none.
        moment = dt.datetime.fromisoformat(re.sub(r"\.\d+", "", text).replace("Z", "+00:00"))
    except ValueError:
        return None
    return int(moment.timestamp()) if moment.tzinfo else None


def words(*parts: object) -> str:
    """The source's words, joined, without repeating one and without line breaks."""
    out: list[str] = []
    for part in parts:
        text = " ".join(str(part).split()) if part is not None else ""
        if text and text.lower() not in (seen.lower() for seen in out):
            out.append(text)
    return " | ".join(out)[:300]

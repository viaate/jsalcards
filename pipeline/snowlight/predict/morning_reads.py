"""Which districts were read each school morning, for the boards' truth (docs/predict.md, "The
districts read each morning"; docs/competitor.md, "Live truth").

A quiet district is open only when somebody looked. Which lists were read is private (the live
job's morning record); which districts were read is not: ``predict learn`` publishes it, one entry
a labeled school day, in ``predictions/morning-reads.json``, and the competitor job reads it from
the public copy before it calls any district open.

**What is in it.** The districts that **had** a whole read, never those that had none: a district
or a day that is missing then reads as not read, so nothing missing can turn into an open day. A
district is in when a list known to carry it was read whole from 06:30 to 09:30 on its own clock
(:func:`snowlight.predict.live_labels.whole_reads`: a label's own window, passes and failed reads,
without the gates that ask how much a list named, as a day must never be picked by that). Known to
carry it: the list held it in past seasons (``audiences.json.gz``) or lit one of its schools on a
live day up to that one. One day is enough here, where a label asks two: the boards ask two days of
their own before they call a district carried, and count it from the first of them, so with two
here every open day between the two would be lost for good.

**What is not.** No list's name, no count of a list, no reason why a district was not read. A
reader sees districts drop out together, and that much of a failed list the ids alone do show.

**From when.** :data:`FIRST_DAY`, in the code and not in the file, so a file that is lost or
starts again can never move the day back and turn the days before it into open ones. An earlier
day keeps the reading it had.

**A file of its own**, never a field of ``learn.json``: a run on an earlier commit refuses a store
with a field it does not know. Such a run writes no entry; the next run on this code fills in every
labeled day still within ``morning_reads_days`` that has none. It is not named ``learn*``: the
hosting steps once planned to keep files of that name off the site, and this one has to be on it.
"""

from collections.abc import Collection, Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Final, Literal

import numpy as np
from pydantic import BaseModel, ConfigDict, Field, model_validator

from snowlight.output import dumps_json
from snowlight.predict import live_read
from snowlight.predict.artifact import LEAID_PATTERN
from snowlight.predict.calendar import is_school_day, likely_break
from snowlight.predict.config import PredictConfig
from snowlight.predict.labels import carries
from snowlight.predict.learn import UNREAD
from snowlight.predict.live_labels import Directory, LiveSource, Morning, whole_reads

READS_PATH: Final = "predictions/morning-reads.json"
FIRST_DAY: Final = date(2027, 1, 4)
"""The first school day the file is kept for: the first after the winter break of 2026, before
which no day since Dec 17 is scored."""
WAIT: Final = timedelta(hours=72)
"""How long after a school day is over everywhere the boards wait for its entry: the trial's own
time to give a day up (``rule.giveup_hours``, a test holds them equal)."""
DAYS_PER_RUN: Final = 5
"""The most days one run works out (each reads the live state's day again); the rest wait."""


def covers(day: date) -> bool:
    """Whether the boards ask who was read on ``day``: a school day they score, from
    :data:`FIRST_DAY` on."""
    return day >= FIRST_DAY and is_school_day(day) and not likely_break(day)


class _Model(BaseModel):
    # A field this code does not know is left alone: a later file still reads here.
    model_config = ConfigDict(frozen=True, extra="ignore", strict=True)


class ReadDay(_Model):
    """One school day: the districts read whole that morning, one bit each in the table's order
    (the first district is the highest bit of the first byte), as hex."""

    day: date
    read: Annotated[str, Field(pattern=r"^([0-9a-f]{2})*$")]


class MorningReads(_Model):
    """``predictions/morning-reads.json``."""

    schema_version: Literal[1]
    districts: tuple[Annotated[str, Field(pattern=LEAID_PATTERN)], ...]
    """The LEAID table the days' bits point into (append-only, so a bit never moves)."""
    days: tuple[ReadDay, ...]

    @model_validator(mode="after")
    def _check(self) -> "MorningReads":
        if len(set(self.districts)) != len(self.districts):
            raise ValueError("the district table repeats a district")
        if [d.day for d in self.days] != sorted({d.day for d in self.days}):
            raise ValueError("days must be sorted and unique")
        for item in self.days:
            if any(at >= len(self.districts) for at in _bits(item.read)):
                raise ValueError(f"{item.day}: a bit is not in the district table")
        return self

    @classmethod
    def empty(cls) -> "MorningReads":
        """No day yet."""
        return cls(schema_version=1, districts=(), days=())

    @classmethod
    def from_bytes(cls, data: bytes | None) -> "MorningReads":
        """Read the file (``None``: there is none yet, which holds no day).

        Raises:
            pydantic.ValidationError: it is not one.
        """
        return cls.empty() if data is None else cls.model_validate_json(data, strict=False)

    def to_bytes(self) -> bytes:
        """Key-sorted JSON."""
        return dumps_json(self.model_dump(mode="json"))

    def held(self) -> frozenset[date]:
        """The days with an entry."""
        return frozenset(item.day for item in self.days)

    def on(self, day: date) -> frozenset[str] | None:
        """The districts read whole on ``day``, or ``None`` when it has no entry."""
        for item in self.days:
            if item.day == day:
                return frozenset(self.districts[at] for at in _bits(item.read))
        return None

    def with_day(self, day: date, leaids: Collection[str]) -> "MorningReads":
        """The file with ``day``'s entry."""
        table = [*self.districts, *sorted(set(leaids) - set(self.districts))]
        flags = np.array([leaid in leaids for leaid in table], dtype=bool)
        entry = ReadDay(day=day, read=np.packbits(flags).tobytes().hex())
        days = sorted([*(d for d in self.days if d.day != day), entry], key=lambda d: d.day)
        return MorningReads(schema_version=1, districts=tuple(table), days=tuple(days))


def _bits(text: str) -> list[int]:
    """The positions ``text``'s set bits name."""
    packed = np.frombuffer(bytes.fromhex(text), dtype=np.uint8)
    return [int(at) for at in np.flatnonzero(np.unpackbits(packed))]


def carriers_of(
    morning: Morning, past: Mapping[str, Collection[str]]
) -> dict[str, tuple[str, ...]]:
    """Each district some list is known to carry on the morning's day, with those lists: in past
    seasons (``past``: each list's districts), or since it lit one of the district's schools on a
    live day up to that one (:attr:`~snowlight.predict.live_labels.Morning.lit`)."""
    found: dict[str, set[str]] = {}
    for source, leaids in past.items():
        for leaid in leaids:
            found.setdefault(leaid, set()).add(source)
    for source in morning.lit:
        for leaid in carries(morning.lit, source, morning.day):
            found.setdefault(leaid, set()).add(source)
    return {leaid: tuple(sorted(sources)) for leaid, sources in found.items()}


@dataclass(slots=True)
class Kept:
    """What a run did to the file."""

    reads: MorningReads
    added: list[date] = field(default_factory=list)
    skipped: dict[str, int] = field(default_factory=dict)
    """Labeled days left without an entry this run, by why (a later run tries them again)."""

    def skip(self, why: str) -> None:
        self.skipped[why] = self.skipped.get(why, 0) + 1


def add_days(  # noqa: PLR0913, PLR0917 - the file, the labeled days, the inputs and when
    reads: MorningReads,
    labeled: Collection[date],
    source: LiveSource,
    directory: Directory,
    config: PredictConfig,
    now: datetime,
) -> Kept:
    """The file with an entry for every ``labeled`` day from :data:`FIRST_DAY` on, within
    ``morning_reads_days``, that has none (oldest first, at most :data:`DAYS_PER_RUN`). A day whose
    record cannot be read gets none: the boards wait for it, then call nothing open that day.

    Raises:
        ValueError: the past seasons' lists do not read, or hold no season.
    """
    done = Kept(reads)
    first = now.astimezone(UTC).date() - timedelta(days=config.learn.morning_reads_days)
    days = [d for d in sorted(labeled) if d >= max(first, FIRST_DAY) and d not in reads.held()]
    if not days:
        return done
    past = live_read.load_audiences()
    season = live_read.load_audience_season()
    if season is None or not past:
        raise ValueError("the past seasons' lists are absent")
    for day in days:
        if len(done.added) >= DAYS_PER_RUN:
            done.skip(f"left for the next run (at most {DAYS_PER_RUN} days a run)")
            continue
        try:
            morning = source.morning(day)
        except UNREAD as error:
            morning = f"its record could not be read ({type(error).__name__})"
        if isinstance(morning, str):
            done.skip(morning)
            continue
        current = past if live_read.audiences_current(season, day) else {}
        found = whole_reads(
            morning,
            carriers_of(morning, current),
            directory=directory,
            settings=config.labels,
        )
        done.reads = done.reads.with_day(day, found)
        done.added.append(day)
    return done

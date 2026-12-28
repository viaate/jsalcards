"""Publish and gate (spec 7.7): one pass's merged statuses become the live files, or nothing.

Each pass, :meth:`LivePublisher.publish` turns the merge's result into
``live/closings.json`` (stamped with the deployed directory's stamp,
:mod:`snowlight.live.edition`) and ``live/opens.json`` (the open statements kept
for the prediction model, owner decision Q8), and runs the publish gate (G12,
:func:`snowlight.live.guards.gate_refusals`):

* **a** the directory handshake passed;
* **b** at least 60% of the sources due read healthy, and at least half the
  previous pass's share;
* **c** ``generated_at`` is newer than the last file published, which is read back
  from the host before every upload and remembered after (spec S5), and is not
  ahead of the clock;
* **d** the file validates and round-trips through its schema, and is at most
  400 KB gzipped;
* **e** the spike hold: a rise of more than 2,000 lit school-days, with fewer than
  half of the newly lit schools under an alert (or more than half of them said by one
  list alone), holds one pass and publishes on
  the next only if nearly all of those rows (:data:`SPIKE_SAME`) are still there,
  each once a read made after the hold began shows it again
  (:meth:`LivePublisher._spike`).

Only when every check passes are the files uploaded: when what they show changed,
or as a heartbeat on every pass that starts at least :data:`HEARTBEAT` less
:data:`PASS_SLACK` after the pass that last uploaded (measured on the passes' starts,
the 5-minute grid, so a pass whose reads end sooner than the last one's still
uploads). A refused pass
uploads nothing, so the file ages and the page says "Updated" after 20 minutes; two
refused passes in a row raise an alert (:attr:`PassReport.alert`). A refusal exits
3, a host or encoding error 1, a publish or a healthy hold 0 (:class:`Exit`). A live host
that refuses for a rate limit refuses the pass (``host``, 3) with the time it may be asked
again (:attr:`PassReport.retry_at`), and leaves everything else as it was
(:meth:`LivePublisher.host_refused`).

When the directory handshake finds the deployed content changed under a stamp a
public file carries, every public file with that stamp is blanked at once
(:meth:`LivePublisher.blank`): an empty closings and opens file, every day timeline
the day index lists emptied, and an empty index, so nothing public indexes into the
old directory under a stamp that now names other content (a settled new deployment
that cannot be read blanks every public file, each under its own stamp). The pass is
refused and the alert raised.

**The hold** (``live/hold.json``, :class:`LiveHold`): ``snowlight live blank``
(:func:`emergency_blank`) sets it first, in a write of its own, in every prefix,
whatever ``LIVE_PUBLISH`` says, then blanks the files; ``snowlight live release``
(:func:`release`) clears it. Each hold is recorded once by a running publisher: the
statuses the change log shows go dark (``"by": "hold"``) when the hold began, or after
the last change logged when a publish raced it, and those school-days are redacted
(:attr:`Memory.redacted`). While it is set every pass is refused (``held``) and a file
that still shows statuses is blanked again. A hold file that does not read counts as
set. Every upload is guarded by the hold (:func:`~snowlight.live.publishers.guarded_write`:
on GitHub it is read in the commit the upload builds on) and the hold is read again
after it, so a pass that ran while ``live blank`` landed never leaves the map lit.
After the release, a redacted school-day lights only while a source still lists the
row that lights it (never by a row merge keeps through its day after it was taken
down), until its day is over; and the day timelines leave out every status the hold
darkened (:func:`~snowlight.live.history.timeline`).

Every publish also adds what it changed on the map to the private change log and
publishes the day timelines (:mod:`snowlight.live.history`): each day in progress
with a status, and each day over once as final under each directory stamp and
content (a day published under another is published again from the change log). The
index lists only days whose file carries the current stamp, and goes up with every
upload. A day the change log has no file for, whose public timeline carries the
current stamp and this directory's content (each day file records it), is first taken
into the log from that file (a successor that lost its state goes on with the day). The
files go up in this order: closings, opens, day timelines, index; a host that writes
them one by one and fails part way reports what it wrote, and the change log keeps what
the map showed. A reader also publishes ``live/season.json`` (:mod:`snowlight.live.season`),
after the day timelines, whenever it changes: each school's closed, delayed, remote and
early-dismissal days this school year, from the final timelines.
The public files hold school indexes, days, codes and times only.

``LIVE_PUBLISH`` (:class:`Mode`): ``on`` writes under ``v1/``, ``shadow`` under
``v1-shadow/``, ``off`` runs the gate and writes nothing.

Logs carry counts, codes and source ids only (never a name or a status's words).
"""

import gzip
import hashlib
import json
import logging
from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from enum import IntEnum, StrEnum
from pathlib import Path
from typing import Final

from pydantic import BaseModel, ConfigDict, ValidationError

from snowlight.live.edition import EditionVerdict
from snowlight.live.guards import GateInput, Refusal, SpikeState, gate_refusals, spike_hold
from snowlight.live.history import (
    BY,
    BY_HOLD,
    INDEX_DAYS,
    Change,
    ChangeLog,
    Event,
    Key,
    Shown,
    content_of,
    day_index,
    is_final,
    school_past,
    seed_changes,
    timeline,
)
from snowlight.live.merge import AdminStatus, Merged, OpenSignal, with_overrides
from snowlight.live.publishers import (
    GuardRefusedError,
    HostRefusal,
    HostRefusedError,
    Publisher,
    PublishError,
    WriteGuard,
    clock_text,
    guarded_write,
)
from snowlight.live.resolve import LiveDirectory
from snowlight.live.season import (
    LEDGER,
    SEASON,
    DayStatuses,
    SeasonLedger,
    edition_ids,
    final_statuses,
    last_final_day,
    school_year,
)
from snowlight.output import JSONValue, dumps_json, write_bytes_atomic, write_json
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import (
    SEASON_STATUSES,
    Closing,
    ClosingsFile,
    DayIndex,
    DayTimeline,
    OpensFile,
    SeasonFile,
    local_days,
)
from snowlight.schemas.scalars import school_year_bounds

LOG: Final = logging.getLogger(__name__)
HEARTBEAT: Final = timedelta(minutes=5)
PASS_SLACK: Final = timedelta(seconds=60)
"""How much sooner than :data:`HEARTBEAT` a pass may start after the last uploading one
and still be the heartbeat (a pass starts a little after its grid mark)."""
CLOSINGS: Final = "live/closings.json"
OPENS: Final = "live/opens.json"
DAYS: Final = "live/days/index.json"
HOLD: Final = "live/hold.json"
PREFIXES: Final = ("v1", "v1-shadow")
"""The prefixes the modes write (``on`` and ``shadow``), and the owner's ``every``."""
REHEARSE: Final = "v1-rehearse"
"""The switch drill's prefix (E8, ``live rehearse``): never a mode's, never read by anything."""
WRITABLE: Final = (*PREFIXES, REHEARSE)
REFUSALS_TO_ALERT: Final = 2
SPIKE_SAME: Final = 0.95
"""The share of a held spike's rows that must still be lit for the next pass to show it: in a
storm of thousands of schools a listing is taken back or reworded between most passes, and one
of them must not hold the rest again. Fewer, and it is another spike, held in its turn."""
CLOCK_SLACK: Final = timedelta(seconds=60)
REDACTED: Final = "redacted"
"""Withheld: a status the hold darkened, lit again after the release only by rows that
are gone (kept through their day): nothing the source says now lights it."""


class Mode(StrEnum):
    """``LIVE_PUBLISH``: where the files go."""

    ON = "on"
    SHADOW = "shadow"
    OFF = "off"

    @property
    def prefix(self) -> str | None:
        return {Mode.ON: "v1", Mode.SHADOW: "v1-shadow", Mode.OFF: None}[self]


class Exit(IntEnum):
    """The ingest's exit codes (spec 7.7)."""

    OK = 0
    """Published, or held healthily (nothing changed, publishing off)."""
    ERROR = 1
    """A host or encoding error: nothing is known to be published."""
    REFUSED = 3
    """The gate refused: nothing was uploaded."""


def memory_name(mode: Mode, *, rehearse: bool = False) -> str:
    """The publisher's memory file of ``mode`` (see :attr:`LivePublisher.memory_path`), or of
    the switch drill's prefix."""
    prefix = REHEARSE if rehearse else mode.prefix or "off"
    return "publish.json" if prefix == "v1" else f"publish.{prefix}.json"


def day_path(day: date) -> str:
    return f"live/days/{day.isoformat()}.json"


class LiveHold(BaseModel):
    """``live/hold.json``: whether ``snowlight live blank`` holds the map dark (the web never
    reads it; it holds a flag and times only)."""

    model_config = ConfigDict(extra="forbid", frozen=True, strict=True)

    schema_version: int
    held: bool
    at: datetime
    """When the hold was last set or cleared."""
    held_at: datetime | None
    """When the last hold began (kept when it is cleared, so a pass that never saw the hold
    still records the statuses going dark then)."""

    def to_json_bytes(self) -> bytes:
        def when(moment: datetime | None) -> str | None:
            return None if moment is None else moment.astimezone(UTC).isoformat()

        return dumps_json(
            {
                "schema_version": self.schema_version,
                "held": self.held,
                "at": when(self.at),
                "held_at": when(self.held_at),
            }
        )

    @classmethod
    def from_bytes(cls, data: bytes) -> "LiveHold":
        """Raises ``ValueError`` (or ``KeyError``/``TypeError``) on another shape."""
        value = json.loads(data)
        if not isinstance(value, dict) or value.get("schema_version") != 1:
            raise ValueError("not a hold file")
        held, began = value["held"], value["held_at"]
        if not isinstance(held, bool):
            raise TypeError("held is true or false")
        return cls(
            schema_version=1,
            held=held,
            at=datetime.fromisoformat(str(value["at"])),
            held_at=None if began is None else datetime.fromisoformat(str(began)),
        )


def read_hold(host: Publisher, prefix: str, now: datetime) -> LiveHold | None:
    """The hold file under ``prefix`` (set or cleared), or ``None`` when there is none. One
    that does not read counts as set (at ``now``).

    Raises:
        PublishError: the host could not be read.
    """
    data = host.read(f"{prefix}/{HOLD}")
    if data is None:
        return None
    try:
        return LiveHold.from_bytes(data)
    except (KeyError, TypeError, ValueError):
        LOG.warning("%s/%s does not read: it counts as a hold", prefix, HOLD)
        moment = _whole(now)
        return LiveHold(schema_version=1, held=True, at=moment, held_at=moment)


def _read_closings(host: Publisher, prefix: str) -> ClosingsFile | None:
    data = host.read(f"{prefix}/{CLOSINGS}")
    if data is None:
        return None
    try:
        return ClosingsFile.from_json_bytes(data)
    except (ValidationError, ValueError):
        LOG.warning("%s/%s does not read; it is replaced", prefix, CLOSINGS)
        return None


def _emptied(host: Publisher, prefix: str) -> bool:
    """Whether the host's season file says the live files hold no list's rows
    (:func:`empty_season`). One that does not read says nothing, so it counts as so."""
    data = host.read(f"{prefix}/{SEASON}")
    if data is None:
        return False
    try:
        return SeasonFile.from_json_bytes(data).content_sha256 is None
    except (ValidationError, ValueError):
        LOG.warning("%s/%s does not read; it is replaced", prefix, SEASON)
        return True


def _after_the_log(public: Sequence[Change], logged: Sequence[Change]) -> list[Change]:
    """The changes of a public timeline later than the log's last minute of that day (the
    timeline keeps whole minutes): what a run whose log this one never got published."""
    newest = max((change.at for change in logged), default=None)
    if newest is None:
        return list(public)
    minute = newest.astimezone(UTC).replace(second=0, microsecond=0)
    return [change for change in public if change.at.astimezone(UTC) > minute]


def _listed_days(host: Publisher, prefix: str) -> set[date]:
    data = host.read(f"{prefix}/{DAYS}")
    if data is None:
        return set()
    try:
        return {entry.day for entry in DayIndex.from_json_bytes(data).days}
    except (ValidationError, ValueError):
        LOG.warning("%s/%s does not read; it is replaced", prefix, DAYS)
        return set()


def blank_files(
    stamp: DirectoryStamp, generated_at: datetime, days: Iterable[date]
) -> dict[str, bytes]:
    """A blank publish under ``stamp``: empty closings and opens, each of ``days`` as an empty
    timeline, an empty day index and an empty season file (unprefixed paths, closings
    first)."""
    files = {
        CLOSINGS: ClosingsFile.encode(
            (), generated_at=generated_at, directory=stamp
        ).to_json_bytes(),
        OPENS: opens_file((), (), generated_at=generated_at, stamp=stamp).to_json_bytes(),
    }
    for day in sorted(days):
        files[day_path(day)] = DayTimeline.model_validate(
            {
                "schema_version": 1,
                "day": day,
                "generated_at": generated_at,
                "directory": stamp,
                "content_sha256": None,
                "final": is_final(day, generated_at),
                "gaps": (),
                "counts": (),
                "minutes": (),
                "statuses": (),
                "reasons": (),
                "shifts": (),
                "clocks": (),
            }
        ).to_json_bytes()
    files[DAYS] = day_index({}, generated_at).to_json_bytes()
    files[SEASON] = empty_season(stamp, last_final_day(generated_at)).to_json_bytes()
    return files


def empty_season(stamp: DirectoryStamp, through: date) -> SeasonFile:
    """The season file of live files that hold no list's rows (a blank, or the admin's statuses
    published alone by a run that reads no list): no school and no content digest, which tells
    such closings from a quiet day's (docs/notify.md)."""
    return SeasonFile.encode(
        {},
        season=school_year(through),
        since=through,
        through=through,
        directory=stamp,
        content_sha256=None,
    )


def season_marks(
    season: SeasonFile, days: Mapping[date, DayStatuses], ids: Mapping[int, str]
) -> SeasonFile:
    """``season`` with the days behind its counts (``marks``), from the ledger days it was
    counted from; ``ids`` gives the NCES id of each index of its directory.

    Where they are not the days counted, for any school, the file is ``season`` as it is, its
    counts true and no days in it, and the log says so: never a guess, and never a pass lost.

    It is here and not in :mod:`snowlight.live.season`, whose every change makes the next run
    refuse its carry (:func:`~snowlight.live.versions.live_version`)."""
    listed = season.schools()
    marks: dict[str, list[int]] = {}
    try:
        for school in listed:
            marks[ids[school]] = []
        for day in sorted(days):
            if season.since <= day <= season.through:
                first = (day - season.since).days * len(SEASON_STATUSES)
                for nces_id, status in days[day].items():
                    if nces_id in marks:
                        marks[nces_id].append(first + SEASON_STATUSES.index(status))
        return SeasonFile.model_validate(
            {
                **dict(season),
                "marks": tuple(mark for school in listed for mark in marks[ids[school]]),
            }
        )
    except (KeyError, ValueError) as error:
        LOG.warning("%s: its days are left out, they do not make its counts: %s", SEASON, error)
        return season


def _blank_time(now: datetime, last: datetime | None) -> datetime:
    """A blank's ``generated_at``: now, or a second after the newest file when that is not
    older (an emergency is never refused for a clash within a second)."""
    moment = _whole(now)
    return moment if last is None or moment > last else last + timedelta(seconds=1)


def _ahead(generated_at: datetime, host: Publisher, now: datetime) -> bool:
    moment = getattr(host, "server_time", None)
    reference = moment if isinstance(moment, datetime) else now
    return generated_at > reference + CLOCK_SLACK


def emergency_blank(
    host: Publisher, now: datetime, prefixes: Sequence[str] = PREFIXES
) -> "PassReport":
    """``snowlight live blank``: set the hold in every prefix (or only ``prefixes``; first,
    in a write of its own, so it stands whatever happens next), then blank every public
    closings file there under its own stamp, with the day timelines its index lists emptied.

    It ignores ``LIVE_PUBLISH`` and touches no private state (a running ingest records
    the statuses going dark when it reads the hold, and blanks a file it finds lit while
    the hold is set). Exit 0 when every prefix is held and every file blanked; 3 when a
    blank would be stamped ahead of the host's clock (the hold is set, and the running
    ingest blanks that file once the clock allows); 1 on a host error.
    """
    stamped = _whole(now)
    holds = {
        f"{prefix}/{HOLD}": LiveHold(
            schema_version=1, held=True, at=stamped, held_at=stamped
        ).to_json_bytes()
        for prefix in prefixes
    }
    names = " ".join(prefixes)
    try:
        _say_commit(host, f"live-blank {names} hold {_stamp_text(stamped)}")
        host.write(holds)
    except PublishError as error:
        LOG.error("hold: %s", error)
        return PassReport(Exit.ERROR, stamped, blank=True, note=f"hold: {error}")
    files: dict[str, bytes] = {}
    blanked: list[str] = []
    ahead: list[str] = []
    try:
        for prefix in prefixes:
            remote = _read_closings(host, prefix)
            if remote is None:
                continue
            generated_at = _blank_time(now, remote.generated_at)
            if _ahead(generated_at, host, now):
                LOG.warning("blank %s refused: it would be ahead of the host's clock", prefix)
                ahead.append(prefix)
                continue
            made = blank_files(remote.directory, generated_at, _listed_days(host, prefix))
            files.update({f"{prefix}/{path}": body for path, body in made.items()})
            blanked.append(prefix)
        if files:
            _say_commit(host, f"live-blank {' '.join(blanked)} blank {_stamp_text(stamped)}")
            host.write(files)
    except PublishError as error:
        LOG.error("blank: %s", error)
        note = f"held in {len(prefixes)} prefixes; the blank failed: {error}"
        return PassReport(Exit.ERROR, stamped, uploaded=tuple(holds), blank=True, note=note)
    done = ", ".join(blanked) or "none (nothing published)"
    note = f"held in {len(prefixes)} prefixes; blanked {done}"
    uploaded = (*holds, *files)
    if ahead:
        note += f"; not blanked (ahead of the host's clock): {', '.join(ahead)}"
        return PassReport(
            Exit.REFUSED,
            stamped,
            uploaded=uploaded,
            refusals=(Refusal.CLOCK_AHEAD.value,),
            blank=True,
            note=note,
        )
    return PassReport(Exit.OK, stamped, uploaded=uploaded, blank=True, note=note)


def _stamp_text(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _say_commit(host: Publisher, text: str) -> None:
    """The next write's commit message, on a host that takes one (the owner's stop says it
    is the owner's: ``live-blank ...``, never a reader pass)."""
    if hasattr(host, "message"):
        host.message = text


def holds(data: bytes | None) -> bool:
    """Whether a hold file's bytes hold the map dark (one that does not read does)."""
    if data is None:
        return False
    try:
        return LiveHold.from_bytes(data).held
    except (KeyError, TypeError, ValueError):
        return True


def release(host: Publisher, now: datetime, prefixes: Sequence[str]) -> "PassReport":
    """``snowlight live release``: clear the hold in ``prefixes`` (the next pass there
    publishes). The caller names them (``--prefix`` is required): a release never clears a
    prefix the caller did not mean."""
    stamped = _whole(now)
    if not prefixes or any(prefix not in WRITABLE for prefix in prefixes):
        return PassReport(Exit.ERROR, stamped, note="release: name the prefixes to release")
    try:
        files = {}
        for prefix in prefixes:
            before = read_hold(host, prefix, now)
            files[f"{prefix}/{HOLD}"] = LiveHold(
                schema_version=1,
                held=False,
                at=stamped,
                held_at=None if before is None else before.held_at,
            ).to_json_bytes()
        _say_commit(host, f"live-blank {' '.join(prefixes)} release {_stamp_text(stamped)}")
        host.write(files)
    except PublishError as error:
        LOG.error("release: %s", error)
        return PassReport(Exit.ERROR, stamped, note=f"release: {error}")
    return PassReport(Exit.OK, stamped, uploaded=tuple(files), note="hold cleared")


@dataclass(frozen=True, slots=True)
class DayRecord:
    """A day timeline published under one prefix: the stamp and content it indexes into, how
    many schools it holds, and whether it was the final one."""

    token: str
    schools: int
    final: bool


@dataclass(slots=True)
class Memory:
    """What the publisher keeps between passes (``publish.json`` in the private state)."""

    last_published: datetime | None = None
    last_stamp: DirectoryStamp | None = None
    last_content: str | None = None
    """The digest of the last upload's content, with its prefix."""
    last_upload: datetime | None = None
    last_upload_pass: datetime | None = None
    """When the pass that last uploaded started (the heartbeat is measured on it)."""
    previous_healthy_share: float | None = None
    spike: frozenset[tuple[int, str]] | None = None
    """The new rows (school, ISO day) the spike hold keeps off the map until a read shows
    them again (:meth:`LivePublisher._spike`)."""
    spike_at: datetime | None = None
    """When the pass that last held them ran: only a sighting after it counts as again."""
    lit: frozenset[tuple[int, str]] = frozenset()
    refused_streak: int = 0
    days: dict[str, DayRecord] = field(default_factory=dict)
    """``<prefix>/<day>``: the day timeline last published there (so a final day is not
    published again, nor its change log read, while the stamp and content stay)."""
    hold_seen: datetime | None = None
    """The start of the last hold this process recorded (each hold is recorded once)."""
    redacted: frozenset[tuple[str, str]] = frozenset()
    """The school-days (NCES id, day) a hold darkened, until their day is over."""
    last_edition_sha: str | None = None
    """The directory content sha256 the last upload was made against (code ahead of the
    deploy is told from a deploy that moved under a public stamp by it)."""
    last_admin: str | None = None
    """The digest of the admin's statuses in the last upload (the G12b/G12e exception)."""
    season: dict[str, str] = field(default_factory=dict)
    """``<prefix>``: the digest of the season file last published there (it goes up again
    only when it changes, after a blank, or when a new process finds another on the host:
    :meth:`LivePublisher._seed`)."""

    def to_json(self) -> dict[str, JSONValue]:
        def when(moment: datetime | None) -> str | None:
            return None if moment is None else moment.astimezone(UTC).isoformat()

        def pairs(rows: frozenset[tuple[int, str]]) -> list[JSONValue]:
            return [[school, day] for school, day in sorted(rows)]

        stamp = self.last_stamp
        return {
            "last_published": when(self.last_published),
            "last_stamp": None if stamp is None else stamp.to_json_value(),
            "last_content": self.last_content,
            "last_upload": when(self.last_upload),
            "last_upload_pass": when(self.last_upload_pass),
            "previous_healthy_share": self.previous_healthy_share,
            "spike": None if self.spike is None else pairs(self.spike),
            "spike_at": when(self.spike_at),
            "lit": pairs(self.lit),
            "refused_streak": self.refused_streak,
            "days": {
                key: [record.token, record.schools, record.final]
                for key, record in sorted(self.days.items())
            },
            "hold_seen": when(self.hold_seen),
            "redacted": [[nces_id, day] for nces_id, day in sorted(self.redacted)],
            "last_edition_sha": self.last_edition_sha,
            "last_admin": self.last_admin,
            "season": dict(sorted(self.season.items())),
        }

    @classmethod
    def load(cls, path: Path) -> "Memory":
        """The memory kept at ``path``; a fresh one when there is none.

        Raises:
            ValueError: the file is not a publisher's memory.
        """
        if not path.is_file():
            return cls()
        try:
            data = json.loads(path.read_text(encoding="utf-8"))

            def when(value: object) -> datetime | None:
                return None if value is None else datetime.fromisoformat(str(value))

            def pairs(value: object) -> frozenset[tuple[int, str]]:
                if not isinstance(value, list):
                    raise TypeError("rows are a list")
                return frozenset((int(school), str(day)) for school, day in value)

            stamp = data["last_stamp"]
            share = data["previous_healthy_share"]
            return cls(
                last_published=when(data["last_published"]),
                last_stamp=None
                if stamp is None
                else DirectoryStamp.from_json_bytes(json.dumps(stamp).encode()),
                last_content=data["last_content"],
                last_upload=when(data["last_upload"]),
                last_upload_pass=when(data.get("last_upload_pass")),
                previous_healthy_share=None if share is None else float(share),
                spike=None if data["spike"] is None else pairs(data["spike"]),
                spike_at=when(data.get("spike_at")),
                lit=pairs(data["lit"]),
                refused_streak=int(data["refused_streak"]),
                days={
                    str(key): DayRecord(str(token), int(schools), final is True)
                    for key, (token, schools, final) in data.get("days", {}).items()
                },
                hold_seen=when(data.get("hold_seen")),
                redacted=frozenset(
                    (str(nces_id), str(day)) for nces_id, day in data.get("redacted", [])
                ),
                last_edition_sha=_text(data.get("last_edition_sha")),
                last_admin=_text(data.get("last_admin")),
                season={
                    str(prefix): str(digest) for prefix, digest in data.get("season", {}).items()
                },
            )
        except (KeyError, TypeError, ValueError) as error:
            raise ValueError(f"{path.name} is not the publisher's memory") from error

    def save(self, path: Path) -> None:
        write_json(path, self.to_json())

    def forget_days(self, prefix: str) -> None:
        """Every day file and the season file under ``prefix`` are to be published again
        (after a blank)."""
        self.days = {
            key: record for key, record in self.days.items() if not key.startswith(f"{prefix}/")
        }
        self.season = {key: digest for key, digest in self.season.items() if key != prefix}

    def doubt_days(self, prefix: str) -> None:
        """What the day files and the season file under ``prefix`` hold now is not known (a
        blank failed, and its answer may be lost: the files may be empty): they are to be
        published again, and a blank asked for again still knows of each day."""
        self.days = {
            key: replace(record, token="") if key.startswith(f"{prefix}/") else record
            for key, record in self.days.items()
        }
        self.season = {key: digest for key, digest in self.season.items() if key != prefix}
        self.last_content = None


@dataclass(frozen=True, slots=True)
class PassReport:
    """What one publish pass did (counts and codes only)."""

    exit: Exit
    generated_at: datetime
    uploaded: tuple[str, ...] = ()
    refusals: tuple[str, ...] = ()
    blank: bool = False
    alert: bool = False
    note: str = ""
    counts: Mapping[str, int] = field(default_factory=dict)
    edition: str = ""
    """The directory handshake's verdict this pass (set by the ingest)."""
    retry_at: datetime | None = None
    """The live host refused for a rate limit: it is asked again at this time (not in
    :meth:`to_json`; the note says it)."""

    def to_json(self) -> dict[str, JSONValue]:
        return {
            "exit": int(self.exit),
            "generated_at": self.generated_at.astimezone(UTC).isoformat(),
            "uploaded": list(self.uploaded),
            "refusals": list(self.refusals),
            "blank": self.blank,
            "alert": self.alert,
            "note": self.note,
            "counts": dict(self.counts),
            "edition": self.edition,
        }


def _never(_school: int) -> bool:
    return False


def rate_limited(error: PublishError) -> HostRefusal | None:
    """The host's refusal when ``error`` is the live host refusing for a rate limit (it
    named a time to ask again), else ``None``: every other error keeps its own rule."""
    if isinstance(error, HostRefusedError) and error.refusal.until is not None:
        return error.refusal
    return None


@dataclass(frozen=True, slots=True)
class _GateMemory:
    """What the gate keeps between passes (the spike hold, the last healthy share and the
    refused streak) as it was before a pass's gate ran: a pass the live host refuses for a
    rate limit puts it back, so that pass leaves the gate as if it never ran (a spike it
    released is still pending, and the streak goes on from where it was)."""

    spike: frozenset[tuple[int, str]] | None
    spike_at: datetime | None
    previous_healthy_share: float | None
    refused_streak: int

    @classmethod
    def of(cls, memory: "Memory") -> "_GateMemory":
        return cls(
            memory.spike, memory.spike_at, memory.previous_healthy_share, memory.refused_streak
        )

    def restore(self, memory: "Memory") -> None:
        memory.spike, memory.spike_at = self.spike, self.spike_at
        memory.previous_healthy_share = self.previous_healthy_share
        memory.refused_streak = self.refused_streak


def _held_spike(
    waiting: frozenset[tuple[int, str]] | None, new_rows: frozenset[tuple[int, str]]
) -> SpikeState | None:
    """The spike a pass before held (``waiting``), as :func:`~snowlight.live.guards.spike_hold`
    compares it with this pass's new rows: less the rows taken back since, while at least
    :data:`SPIKE_SAME` of it is still there. It lives here because a change to ``guards.py``
    makes the next run refuse its carry (``live_version``)."""
    if waiting is None:
        return None
    still = waiting & new_rows
    return SpikeState(still if len(still) >= SPIKE_SAME * len(waiting) else waiting)


def _sighted(
    line: Mapping[str, JSONValue], seen: Callable[[str], datetime | None], since: datetime
) -> bool:
    """Whether a list showed one of the rows behind a status (its provenance) after ``since``."""
    return any((at := seen(str(key))) is not None and at > since for _, _, key in _behind(line))


def _behind(line: Mapping[str, JSONValue]) -> list[list[JSONValue]]:
    """The rows behind a status, as its provenance names them (source, type, key)."""
    rows = line.get("contributing")
    return [row for row in rows if isinstance(row, list)] if isinstance(rows, list) else []


def _text(value: object) -> str | None:
    return None if value is None else str(value)


def _whole(moment: datetime) -> datetime:
    return moment.astimezone(UTC).replace(microsecond=0)


def content_digest(
    stamp: DirectoryStamp, closings: Sequence[Closing], opens: Sequence[object]
) -> str:
    """What a publish shows, apart from its ``generated_at``: two passes with equal digests
    publish the same statuses."""
    rows = sorted(
        (
            closing.day.isoformat(),
            closing.school,
            int(closing.status),
            None if closing.reason is None else int(closing.reason),
            closing.shift_minutes,
            closing.clock_minute,
            None if closing.announced_at is None else closing.announced_at.isoformat(),
        )
        for closing in closings
    )
    body = json.dumps([stamp.to_json_value(), rows, [repr(item) for item in opens]], default=str)
    return hashlib.sha256(body.encode()).hexdigest()


def opens_file(
    opens: Sequence[OpenSignal],
    closings: Sequence[Closing],
    *,
    generated_at: datetime,
    stamp: DirectoryStamp,
) -> OpensFile:
    """live/opens.json: the open statements in force, never on a school-day with a status.

    Raises:
        ValueError: a statement is dated after ``generated_at`` (a clock fault is refused,
            never hidden).
    """
    shown = {(closing.school, closing.day) for closing in closings}
    first, last = local_days(generated_at)
    rows = sorted(
        (signal for signal in opens if (signal.school, signal.day) not in shown),
        key=lambda signal: (signal.day, signal.school),
    )
    if any(_whole(signal.at) > generated_at for signal in rows):
        raise ValueError("an open statement is dated after the file")
    return OpensFile.model_validate(
        {
            "schema_version": 1,
            "generated_at": generated_at,
            "directory": stamp,
            "opens": tuple(
                {
                    "school": signal.school,
                    "day": signal.day,
                    "kind": "open",
                    "at": _whole(signal.at),
                    "confidence": None
                    if signal.confidence is None
                    else round(min(max(signal.confidence, 0.0), 1.0), 2),
                }
                for signal in rows
                if first <= signal.day <= last
            ),
        }
    )


@dataclass(frozen=True, slots=True)
class PassSummary:
    """What a reader upload's commit message says (counts and times only): the public
    record of each pass on the host, which the soak report reads."""

    start: datetime
    run_id: str
    sweep_seconds: float
    due: int
    good: int
    state_bytes: int

    def message(self, prefix: str, lit: int) -> str:
        start = self.start.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        return (
            f"live {prefix} pass {start} run {self.run_id} sweep {round(self.sweep_seconds)}"
            f" due {self.due} good {self.good} lit {lit} state {self.state_bytes}"
        )


@dataclass(frozen=True, slots=True)
class AdminPart:
    """The admin's statuses a pass merged on top of the lists, and their digest (the
    G12b/G12e exception publishes them alone when they changed)."""

    statuses: tuple[AdminStatus, ...]

    @property
    def digest(self) -> str:
        rows = [
            (
                status.school,
                status.day.isoformat(),
                None if status.status is None else int(status.status),
                status.shift_minutes,
                status.clock_minute,
                status.level,
                status.key,
            )
            for status in self.statuses
        ]
        # A district's status and its school's own share a school and day, and an "open" has no
        # code: None sorts before any value, since the two do not compare.
        rows.sort(key=lambda row: [(value is not None, value) for value in row])
        return hashlib.sha256(json.dumps(rows).encode()).hexdigest()


def beside_admin(merged: Merged, statuses: Sequence[AdminStatus]) -> Merged:
    """``merged`` without the list statuses that cannot stand in one file with the admin's:
    those more than a day from a day the admin lit for the same school (the file holds two
    days in a row for a school, :class:`~snowlight.schemas.live.ClosingsFile`). The admin's
    today and tomorrow are its district's, a list's the school's own, so around midnight on
    the edge of a time zone, or on top of rows published before midnight, they can be three
    days. One school's rows would refuse the whole file; the admin outranks the lists. A
    district's status that its school's own takes the place of (:func:`with_overrides`) is not
    in the file, so it counts for nothing here."""
    own = {(status.school, status.day) for status in statuses if status.level == "school"}
    lit: dict[int, set[date]] = {}
    for status in statuses:
        beaten = status.level != "school" and (status.school, status.day) in own
        if status.status is not None and not beaten:
            lit.setdefault(status.school, set()).add(status.day)
    kept = [
        (closing, line)
        for closing, line in zip(merged.closings, merged.provenance, strict=True)
        if all(abs((closing.day - day).days) <= 1 for day in lit.get(closing.school, ()))
    ]
    if len(kept) == len(merged.closings):
        return merged
    return replace(
        merged,
        closings=tuple(closing for closing, _ in kept),
        provenance=tuple(line for _, line in kept),
    )


ADMIN_ONLY: Final = frozenset({Refusal.HEALTH.value, Refusal.SPIKE_HOLD.value})
"""The refusals the admin's statuses do not wait for (go-live item, ops 14)."""


@dataclass(slots=True)
class LivePublisher:
    """Publishes one pass's statuses through the gate (see the module)."""

    host: Publisher
    directory: LiveDirectory
    state_dir: Path
    """The private state folder: ``publish.json`` and ``changes/``."""
    internal_dir: Path
    """The private output folder: ``provenance.jsonl`` (the last publish's)."""
    mode: Mode = Mode.SHADOW
    heartbeat: timedelta = HEARTBEAT
    rehearse: bool = False
    """The switch drill (E8): write :data:`REHEARSE` whatever the mode, which keeps its rules
    (``on``'s, there)."""
    reader: bool = True
    """``False`` for live-ingest's overrides job, which publishes ``v1`` exactly as before the
    reader: :meth:`_seed` takes in only days its change log has no file for (no catch-up of
    a recent day from the public timeline), and a blank keeps the host's default commit
    message."""
    summary: PassSummary | None = None
    """The pass this publish belongs to (its commit message on a host that takes one)."""
    memory: Memory = field(init=False)
    changes: ChangeLog = field(init=False)
    ledger: SeasonLedger = field(init=False)
    """The season ledger (``season.json`` in the state, :mod:`snowlight.live.season`): only a
    reader keeps it and publishes the season file."""
    _days: dict[str, DayRecord] = field(init=False, default_factory=dict)
    _season: tuple[SeasonLedger | None, str | None] | None = field(init=False, default=None)
    """The ledger (``None``: an upload with no list's rows counts nothing) and season file
    digest (``None``: no day the ledger counts is over yet, so no file) an upload commits once
    it is written."""
    _ids: dict[int, str] | None = field(init=False, default=None)
    _seeded: bool = field(init=False, default=False)

    def __post_init__(self) -> None:
        self.memory = Memory.load(self.memory_path)
        self.changes = ChangeLog(self.state_dir / "changes")
        self.ledger = SeasonLedger.load(self.state_dir / LEDGER)

    @property
    def memory_path(self) -> Path:
        """``publish.json`` for ``v1`` (the overrides job's memory, as before), and
        ``publish.<prefix>.json`` for every other mode, so each prefix reads back its own
        memory after a mode change."""
        return self.state_dir / memory_name(self.mode, rehearse=self.rehearse)

    @property
    def prefix(self) -> str | None:
        """Where this publisher writes: the mode's prefix (none while publishing is off), or
        :data:`REHEARSE` in the switch drill."""
        return REHEARSE if self.rehearse else self.mode.prefix

    def key(self, path: str) -> str | None:
        prefix = self.prefix
        return None if prefix is None else f"{prefix}/{path}"

    def read_back(self) -> ClosingsFile | None:
        """The closings file the host holds now under this mode's prefix, or ``None``.

        Raises:
            PublishError: the host could not be read.
        """
        prefix = self.prefix
        return None if prefix is None else _read_closings(self.host, prefix)

    def public_stamps(self) -> tuple[tuple[DirectoryStamp, ...], bool]:
        """The stamps the public closings files carry (read back from the host under every
        prefix) and the one remembered, newest knowledge first, and whether every prefix
        was read back (a host that cannot be read leaves the remembered one)."""
        found: list[DirectoryStamp] = []
        complete = True
        for prefix in PREFIXES:
            try:
                remote = _read_closings(self.host, prefix)
            except PublishError as error:
                # a call not sent while the host refuses was logged once, when it refused
                LOG.log(
                    logging.INFO if rate_limited(error) else logging.WARNING,
                    "read back %s: %s",
                    prefix,
                    error,
                )
                complete = False
                continue
            if remote is not None and remote.directory not in found:
                found.append(remote.directory)
        last = self.memory.last_stamp
        if last is not None and last not in found:
            found.append(last)
        return tuple(found), complete

    def _reference(self, now: datetime) -> datetime:
        """The clock ``generated_at`` is checked against (G12c): the host's own, from the
        ``Date`` of its last answer, when it gave one; else the box's."""
        moment = getattr(self.host, "server_time", None)
        return moment if isinstance(moment, datetime) else now

    def _last_published(self) -> datetime | None:
        remote = self.read_back()
        known = [
            moment
            for moment in (
                self.memory.last_published,
                None if remote is None else remote.generated_at,
            )
            if moment is not None
        ]
        return max(known, default=None)

    def _token(self, stamp: DirectoryStamp) -> str:
        body = json.dumps([stamp.to_json_value(), self.directory.edition], default=str)
        return hashlib.sha256(body.encode()).hexdigest()[:32]

    def publish(  # noqa: PLR0911, PLR0912, PLR0913 - one pass: refusals, holds, skips, uploads
        self,
        merged: Merged,
        *,
        now: datetime,
        healthy_share: float,
        edition: EditionVerdict,
        alerted: Callable[[int], bool] = _never,
        seen: Callable[[str], datetime | None] | None = None,
        started: datetime | None = None,
        always: bool = False,
        admin: AdminPart | None = None,
        lists: bool = True,
    ) -> PassReport:
        """Run the gate on one pass's merge and publish when it passes. ``started`` is when
        the pass began (before its reads; ``now`` when not given): the heartbeat is measured
        on it. ``always``: upload even when nothing changed (a grid pass, ``live once``).
        ``seen``: when a list last showed a row (by its provenance key), for the spike hold's
        second look (:meth:`_spike`).
        ``admin``: the admin's statuses ``merged`` holds; when the gate refuses for health
        (G12b) or the spike hold (G12e) alone and they changed since the last upload, they are
        published on the last published list rows (:meth:`_admin_only`).
        ``lists``: false when no list was read and ``merged`` holds the admin's statuses alone
        (an overrides-only run): the season file goes up empty, as after a blank, until an
        upload with the lists."""
        generated_at = _whole(now)
        if edition.wants_blank:
            return self.edition_blank(edition, now=now)
        try:
            held = self._hold(now)
            last = self._last_published()
            if edition.ok and edition.stamp is not None:
                self._seed(edition.stamp, now)
        except PublishError as error:
            if (refusal := rate_limited(error)) is not None:
                return self.host_refused(refusal, now)
            LOG.error("read back: %s", error)
            return PassReport(Exit.ERROR, generated_at, note=f"read back: {error}")
        if held is not None:
            self._take_hold(held)
        if held is not None and held.held:
            return self._keep_held(now)
        merged, redacted = self._redact(merged, now)
        stamp = edition.stamp if edition.ok else None
        files: dict[str, bytes] = {}
        valid, gzip_bytes, digest = stamp is not None, 0, ""
        memory = self.memory
        before = _GateMemory.of(memory)
        lit_now: frozenset[tuple[int, str]] = frozenset()
        hold, waiting = False, None
        if stamp is not None:
            merged, hold, waiting = self._spike(merged, alerted=alerted, seen=seen)
            try:
                closings = ClosingsFile.encode(
                    merged.closings, generated_at=generated_at, directory=stamp
                )
                opens = opens_file(
                    merged.opens, merged.closings, generated_at=generated_at, stamp=stamp
                )
                files = {CLOSINGS: closings.to_json_bytes(), OPENS: opens.to_json_bytes()}
            except (ValidationError, ValueError) as error:
                LOG.error("the closings file does not validate: %s", type(error).__name__)
                valid, hold, waiting = False, False, None
            else:
                gzip_bytes = len(gzip.compress(files[CLOSINGS], mtime=0))
                digest = f"{self.prefix}:{content_digest(stamp, merged.closings, opens.opens)}"
                lit_now = frozenset(
                    (closing.school, closing.day.isoformat()) for closing in merged.closings
                )
        refusals = gate_refusals(
            GateInput(
                edition_ok=edition.ok,
                healthy_share=healthy_share,
                previous_healthy_share=memory.previous_healthy_share,
                generated_at=generated_at,
                last_published=last,
                now=self._reference(now),
                gzip_bytes=gzip_bytes,
                spike=hold,
                valid=valid or not edition.ok,
            )
        )
        memory.previous_healthy_share = healthy_share
        # A pass refused for another reason published nothing: the held rows still wait.
        if hold or not refusals:
            memory.spike, memory.spike_at = waiting, None if waiting is None else now
        counts = {
            "closings": len(merged.closings),
            "opens": len(merged.opens),
            "gzip": gzip_bytes,
            REDACTED: redacted,
        }
        if refusals or stamp is None:
            codes = tuple(refusal.value for refusal in refusals)
            if (
                admin is not None
                and stamp is not None
                and set(codes) <= ADMIN_ONLY
                and admin.digest != memory.last_admin
                and self.mode is not Mode.OFF
            ):
                return self._admin_only(
                    admin, stamp=stamp, now=now, last=last, codes=codes, before=before
                )
            return self._refuse(codes, generated_at, counts, alert=edition.alert)
        memory.refused_streak = 0
        if self.mode is Mode.OFF:
            memory.save(self.memory_path)
            return PassReport(Exit.OK, generated_at, note="publishing is off", counts=counts)
        began = now if started is None else started
        if (
            not always
            and digest == memory.last_content
            and memory.last_upload_pass is not None
            and timedelta(0) <= began - memory.last_upload_pass < self.heartbeat - PASS_SLACK
        ):
            memory.save(self.memory_path)
            return PassReport(Exit.OK, generated_at, note="unchanged", counts=counts)
        shown = {
            (str(line["nces_id"]), closing.day): (Shown.of(closing), _change_fields(line))
            for closing, line in zip(merged.closings, merged.provenance, strict=True)
        }
        return self._upload(
            files,
            shown,
            began=began,
            generated_at=generated_at,
            stamp=stamp,
            digest=digest,
            lit=lit_now,
            provenance=merged.provenance,
            counts=counts,
            admin=None if admin is None else admin.digest,
            before=before,
            lists=lists,
        )

    def _spike(
        self,
        merged: Merged,
        *,
        alerted: Callable[[int], bool],
        seen: Callable[[str], datetime | None] | None,
    ) -> tuple[Merged, bool, frozenset[tuple[int, str]] | None]:
        """G12e on one merge: what may be shown, whether the whole pass is held, and the rows
        that wait for the next pass.

        A held row shows once a read made after the hold began shows it again (``seen``). Until
        then it alone stays off the map, and the rest is published: the ledger keeps a row
        through a partial read, a failed one, a pass that does not read its list and, once it
        is off the list, its day, and none of these is a second look. New rows beside the
        held ones are a spike of their own when they are one. An alert spares a spike the
        hold only when no single list says more than half of it alone: an alert says that a
        storm is there, not that one list is right. Without ``seen`` (no ledger
        behind the merge) the rows of the next pass are the second look."""
        memory = self.memory
        held, since = memory.spike, memory.spike_at
        listed: dict[tuple[int, str], bool] = {}  # each new row a list lights: seen again?
        only: dict[tuple[int, str], str] = {}  # the list that alone says a row
        for closing, line in zip(merged.closings, merged.provenance, strict=True):
            row = (closing.school, closing.day.isoformat())
            if closing.manual or row in memory.lit:
                continue
            sources = {str(source) for source, _, _ in _behind(line)}
            if len(sources) == 1:
                only[row] = sources.pop()
            listed[row] = (
                held is None
                or row not in held
                or seen is None
                or (since is not None and _sighted(line, seen, since))
            )
        lit_now = {(closing.school, closing.day.isoformat()) for closing in merged.closings}
        unseen = frozenset(row for row, again in listed.items() if not again)
        new_rows = frozenset(lit_now - unseen - memory.lit)

        def judge(
            rows: frozenset[tuple[int, str]], lit_before: int, pending: SpikeState | None
        ) -> bool:
            share = sum(alerted(school) for school, _ in rows) / len(rows) if rows else 1.0
            alone = Counter(source for row in rows if (source := only.get(row)) is not None)
            if alone and max(alone.values()) > len(rows) / 2:
                share = 0.0
            return spike_hold(
                lit_before=lit_before,
                lit_now=len(lit_now - unseen),
                new_rows=rows,
                alert_share=share,
                pending=pending,
            )[0]

        answered = None if held is None else held - unseen or None
        if judge(new_rows, len(memory.lit), _held_spike(answered, new_rows)):
            return merged, True, new_rows | unseen
        if seen is not None and held is not None:
            fresh = frozenset(row for row in listed if row not in held)
            if judge(fresh, len(memory.lit) + len(new_rows - fresh), None):
                unseen |= fresh
        if not unseen:
            return merged, False, None
        LOG.warning("spike hold: %d school-days wait for their list's next read", len(unseen))
        kept = [
            (closing, line)
            for closing, line in zip(merged.closings, merged.provenance, strict=True)
            if closing.manual or (closing.school, closing.day.isoformat()) not in unseen
        ]
        shown = replace(
            merged,
            closings=tuple(closing for closing, _ in kept),
            provenance=tuple(line for _, line in kept),
        )
        return shown, False, unseen

    def _admin_only(  # noqa: PLR0913 - the gate's verdict and its memory before it
        self,
        admin: AdminPart,
        *,
        stamp: DirectoryStamp,
        now: datetime,
        last: datetime | None,
        codes: tuple[str, ...],
        before: _GateMemory,
    ) -> PassReport:
        """The gate refused for health or the spike hold alone, and the admin's statuses
        changed: publish the last published list rows unchanged with the new statuses on
        top, under ``generated_at`` = the last published + 1 s, so the file's age stays the
        list's age (the page says "Updated" as it would). A status set after that moment
        shows no "Posted" time (it cannot be dated after the file), and one for a day that is
        not yet tomorrow anywhere at that moment waits for the gate. Opens from the lists are
        left out (they never light a school). After a blank there are no list rows to keep, so
        the season file a blank left empty stays so. Every other check of the gate still
        runs."""
        # A hold that began on this pass goes on, whatever becomes of this upload.
        before = replace(before, spike=self.memory.spike, spike_at=self.memory.spike_at)
        generated_at = _whole(now) if last is None else last + timedelta(seconds=1)
        try:
            remote = self.read_back()
            lists = not (self.reader and self.prefix and _emptied(self.host, self.prefix))
        except PublishError as error:
            if (refusal := rate_limited(error)) is not None:
                return self.host_refused(refusal, now, before=before)
            LOG.error("read back: %s", error)
            return PassReport(Exit.ERROR, _whole(now), note=f"read back: {error}")
        ids = {school.index: nces_id for nces_id, school in self.directory.schools.items()}
        kept = [
            row
            for row in (
                remote.closings() if remote is not None and remote.directory == stamp else ()
            )
            if not row.manual and row.school in ids
        ]
        base = Merged(
            closings=tuple(kept),
            opens=(),
            provenance=tuple(
                {"school": row.school, "nces_id": ids[row.school], "source_type": "kept"}
                for row in kept
            ),
            withheld={},
            breakers=(),
            fast_vanishes=(),
        )
        late = {
            (status.school, status.day) for status in admin.statuses if status.set_at > generated_at
        }
        last_day = local_days(generated_at)[1]
        statuses = [
            replace(status, set_at=min(status.set_at, generated_at))
            for status in admin.statuses
            if status.day <= last_day
        ]
        merged = with_overrides(beside_admin(base, statuses), statuses, generated_at)
        merged = replace(
            merged,
            closings=tuple(
                replace(closing, announced_at=None)
                if closing.manual and (closing.school, closing.day) in late
                else closing
                for closing in merged.closings
            ),
        )
        try:
            closings = ClosingsFile.encode(
                merged.closings, generated_at=generated_at, directory=stamp
            )
            opens = opens_file(
                merged.opens, merged.closings, generated_at=generated_at, stamp=stamp
            )
        except (ValidationError, ValueError) as error:
            LOG.error("the admin's file does not validate: %s", type(error).__name__)
            return self._refuse((*codes, Refusal.INVALID.value), _whole(now), {})
        files = {CLOSINGS: closings.to_json_bytes(), OPENS: opens.to_json_bytes()}
        gzip_bytes = len(gzip.compress(files[CLOSINGS], mtime=0))
        refusals = gate_refusals(
            GateInput(
                edition_ok=True,
                healthy_share=1.0,
                previous_healthy_share=None,
                generated_at=generated_at,
                last_published=last,
                now=self._reference(now),
                gzip_bytes=gzip_bytes,
                spike=False,
                valid=True,
            )
        )
        if refusals:
            return self._refuse(tuple(refusal.value for refusal in refusals), _whole(now), {})
        LOG.warning("gate refused (%s): publishing the admin's statuses alone", ", ".join(codes))
        counts = {"closings": len(merged.closings), "opens": len(merged.opens), "gzip": gzip_bytes}
        digest = f"{self.prefix}:{content_digest(stamp, merged.closings, opens.opens)}"
        shown = {
            (str(line["nces_id"]), closing.day): (Shown.of(closing), _change_fields(line))
            for closing, line in zip(merged.closings, merged.provenance, strict=True)
        }
        lit = frozenset((closing.school, closing.day.isoformat()) for closing in merged.closings)
        waiting = self.memory.spike
        report = self._upload(
            files,
            shown,
            began=_whole(now),
            generated_at=generated_at,
            stamp=stamp,
            digest=digest,
            lit=lit,
            provenance=merged.provenance,
            counts=counts,
            admin=admin.digest,
            before=before,
            lists=lists,
        )
        if report.retry_at is not None:
            return report  # the host refused: nothing was written (the gate as it was)
        if report.exit is Exit.OK and waiting is not None:
            self.memory.spike = waiting - lit or None  # a held spike still waits for its next pass
        self.memory.refused_streak += 1  # the lists stay refused: the alert still counts
        self.memory.save(self.memory_path)
        return replace(
            report,
            refusals=codes,
            alert=self.memory.refused_streak >= REFUSALS_TO_ALERT,
            note="the admin's statuses on the last list rows",
        )

    def edition_blank(self, edition: EditionVerdict, *, now: datetime) -> PassReport:
        """The blank a handshake verdict names (:attr:`EditionVerdict.wants_blank`),
        published at once: refused (3) with the alert when it is done, an error (1) when the
        host failed; ``blank`` is true only when nothing public is lit under that stamp."""
        report = self.blank(now=now, stamp=None if edition.blank_every else edition.blank)
        done = report.exit is Exit.OK
        return PassReport(
            Exit.ERROR if report.exit is Exit.ERROR else Exit.REFUSED,
            _whole(now),
            uploaded=report.uploaded,
            refusals=(Refusal.EDITION.value, *report.refusals),
            blank=done,
            alert=True,
            note=(
                "a new deployment cannot be read: "
                if edition.blank_every
                else "the deployed directory changed under a public stamp: "
            )
            + (
                ("published blank" if report.uploaded else "the public files were blank")
                if done
                else f"the blank failed ({report.note or 'refused'})"
            ),
            edition=edition.state.value,
            retry_at=report.retry_at,
        )

    def _unknown_hold(self, now: datetime, counts: Mapping[str, int]) -> PassReport:
        """The hold could not be read after an upload: ``live blank`` may have landed
        during it, so this prefix's files are blanked again at once (a plain blank: the hold
        is recorded once it reads), with the alert, and the pass is an error."""
        report = self.blank(now=now, stamp=None)
        note = "the hold could not be read after the upload: " + (
            "published blank" if report.exit is Exit.OK else f"the blank failed ({report.note})"
        )
        return PassReport(
            Exit.ERROR,
            report.generated_at,
            uploaded=report.uploaded,
            refusals=report.refusals,
            blank=report.exit is Exit.OK,
            alert=True,
            note=note,
            counts=counts,
        )

    def _refuse(
        self,
        codes: tuple[str, ...],
        generated_at: datetime,
        counts: Mapping[str, int],
        *,
        alert: bool = False,
    ) -> PassReport:
        memory = self.memory
        memory.refused_streak += 1
        memory.save(self.memory_path)
        LOG.warning("gate refused: %s", ", ".join(codes))
        return PassReport(
            Exit.REFUSED,
            generated_at,
            refusals=codes,
            alert=alert or memory.refused_streak >= REFUSALS_TO_ALERT,
            counts=counts,
        )

    def refuse_pass(self, codes: tuple[str, ...], now: datetime) -> PassReport:
        """Refuse a pass for a reason found before the gate (the admin's statuses could not
        be read): nothing is uploaded, and it counts toward the alert."""
        return self._refuse(codes, _whole(now), {})

    def _hold(self, now: datetime) -> LiveHold | None:
        prefix = self.prefix
        return None if prefix is None else read_hold(self.host, prefix, now)

    def _keep_held(self, now: datetime) -> PassReport:
        """A pass under the hold (the statuses went dark in the change log at the hold's
        time): blank a file that still shows statuses, and refuse."""
        generated_at = _whole(now)
        note = "held by live blank"
        uploaded: tuple[str, ...] = ()
        try:
            remote = self.read_back()
        except PublishError as error:
            remote = None
            note += f"; read back: {error}"
        if remote is not None and remote.days:
            report = self.blank(now=now, stamp=None, by_hold=True)
            uploaded = report.uploaded
            note += (
                "; blanked again"
                if report.exit is Exit.OK
                else f"; the blank failed ({report.note or 'refused'})"
            )
        refused = self._refuse((Refusal.HELD.value,), generated_at, {})
        return replace(refused, uploaded=uploaded, note=note)

    def _take_hold(self, held: LiveHold) -> None:
        """Record a hold once: what the map showed goes dark, by the hold, when it began (or
        after the last change logged, when a publish raced it). A hold already over before
        this process last published or logged a change is not recorded (that process's
        successor, say, after its release)."""
        began, memory = held.held_at, self.memory
        if began is None or began == memory.hold_seen:
            return
        last = self.changes.last_at
        seen = max((m for m in (memory.last_published, last) if m is not None), default=None)
        if held.held or seen is None or began > seen:
            self._darken(began if last is None else max(began, last), by_hold=True)
        memory.hold_seen = began
        memory.save(self.memory_path)

    def _held_late(self, now: datetime, note: str) -> PassReport:
        """The hold was set while this pass ran: record it, blank what is lit, refuse."""
        try:
            held = self._hold(now)
        except PublishError as error:
            LOG.error("read hold: %s", error)
            held = None
        if held is None or not held.held:
            moment = _whole(now)
            held = LiveHold(schema_version=1, held=True, at=moment, held_at=moment)
        self._take_hold(held)
        report = self._keep_held(now)
        return replace(report, note=f"{note}; {report.note}")

    def _redact(self, merged: Merged, now: datetime) -> tuple[Merged, int]:
        """``merged`` without a school-day the hold darkened that only gone rows (kept
        through their day) light: the release brings back only what a source says now.
        Returns it and how many statuses went."""
        memory = self.memory
        kept = frozenset(
            key for key in memory.redacted if not is_final(date.fromisoformat(key[1]), now)
        )
        memory.redacted = kept
        if not kept:
            return merged, 0
        vanished = {(item.school, item.day) for item in merged.held_vanishes}
        pairs = [
            (closing, line)
            for closing, line in zip(merged.closings, merged.provenance, strict=True)
            if (str(line.get("nces_id")), closing.day.isoformat()) not in kept
            or (closing.school, closing.day) not in vanished
        ]
        gone = len(merged.closings) - len(pairs)
        if not gone:
            return merged, 0
        withheld = dict(merged.withheld)
        withheld[REDACTED] = withheld.get(REDACTED, 0) + gone
        found = replace(
            merged,
            closings=tuple(closing for closing, _ in pairs),
            provenance=tuple(line for _, line in pairs),
            withheld=withheld,
        )
        return found, gone

    def _seed(self, stamp: DirectoryStamp, now: datetime) -> None:
        """Once per process: a day the change log has no file for, whose public timeline
        carries ``stamp`` and was built from this directory's content, is taken into the log
        from that file (a successor that lost its state continues the day rather than
        starting it again at its own first publish). A file built from other content under
        the same stamp is skipped, with a logged reason: its indexes name other schools.

        A recent day the log has (from yesterday in the far west on) is caught up the same
        way by a reader (never by the overrides job, :attr:`reader`): the public timeline's
        changes after the log's last minute that day were published by a run whose log this
        one never got (an overrides-only run while the state database was down, which
        pushes nothing, or a run's last minutes before its last push), so they are taken in
        first, and the stretch that run showed (the list rows dark, say) stays in the
        history rather than being written over as if the statuses had been served
        throughout.

        The season file is asked for too, and the one the memory names forgotten when the
        host holds another, so the next upload puts it back: a blank the state does not know
        of (it was saved before, and the next save failed) leaves the file empty, and what
        this process would write can be the very file it remembers.

        Raises:
            PublishError: the host could not be read.
        """
        prefix = self.prefix
        if self._seeded or prefix is None:
            return
        local = set(self.changes.days())
        own = content_of(self.directory)
        oldest = local_days(now)[0] - timedelta(days=INDEX_DAYS)
        recent = local_days(now)[0] - timedelta(days=1)
        seeded: list[Change] = []
        for day in sorted(_listed_days(self.host, prefix)):
            if day < oldest or (day in local and (day < recent or not self.reader)):
                continue
            data = self.host.read(f"{prefix}/{day_path(day)}")
            if data is None:
                continue
            try:
                made = DayTimeline.from_json_bytes(data)
            except (ValidationError, ValueError):
                LOG.warning("%s/%s does not read; it is not continued", prefix, day_path(day))
                continue
            if made.directory != stamp or made.day != day:
                continue
            if made.content_sha256 != own:
                if made.gaps:
                    LOG.warning(
                        "%s/%s was built from other directory content under this stamp; "
                        "it is not continued",
                        prefix,
                        day_path(day),
                    )
                continue
            found = seed_changes(made, self.directory)
            if day in local:
                found = _after_the_log(found, self.changes.changes(day))
            seeded.extend(found)
        if seeded:
            self.changes.commit(seeded)
            LOG.info("change log: %d changes taken from the public day files", len(seeded))
        season = self.memory.season
        if self.reader and prefix in season:
            data = self.host.read(f"{prefix}/{SEASON}")
            if data is None or hashlib.sha256(data).hexdigest() != season[prefix]:
                self.memory.season = {key: kept for key, kept in season.items() if key != prefix}
        self._seeded = True

    def _darken(self, at: datetime, *, by_hold: bool = False) -> int:
        """Log every status the change log shows as going dark at ``at`` (``by_hold``: the
        lines say so, and the school-days are redacted); forget what was lit and which day
        files are published (they are published again on release)."""
        changes = self.changes.diff(at, {}, past=school_past(self.directory, at))
        memory = self.memory
        if by_hold:
            changes = [
                replace(change, fields={BY: BY_HOLD}) if change.event is Event.DARK else change
                for change in changes
            ]
            memory.redacted = memory.redacted | {
                (change.nces_id, change.day.isoformat())
                for change in changes
                if change.event is Event.DARK
            }
        self.changes.commit(changes)
        memory.lit = frozenset()
        memory.spike = None
        memory.last_content = None
        prefix = self.prefix
        if prefix is not None:
            memory.forget_days(prefix)
        memory.save(self.memory_path)
        return len(changes)

    def blank(
        self,
        *,
        now: datetime,
        stamp: DirectoryStamp | None,
        by_hold: bool = False,
        prefixes: Sequence[str] | None = None,
    ) -> PassReport:
        """Blank every public closings file that carries ``stamp`` (``None``: every one, under
        its own stamp), in this mode's own prefix only (or ``prefixes``; none while publishing
        is off): empty closings and opens, the day timelines its index lists or this process
        published emptied, and an empty index. A shadow reader never touches ``v1/``.

        It skips the health check and the spike hold; its ``generated_at`` is newer than the
        file it replaces (a second after it when the clock gives no newer one), and never
        ahead of the host's clock. What this process showed goes dark in the change log. After
        a write that failed, which may have landed with its answer lost, every day file goes up
        again with the next upload (:meth:`Memory.doubt_days`).
        """
        generated_at = _whole(now)
        files: dict[str, bytes] = {}
        mine = self.prefix
        if prefixes is None:
            prefixes = () if mine is None else (mine,)
        try:
            for prefix in prefixes:
                remote = _read_closings(self.host, prefix)
                if remote is None or (stamp is not None and remote.directory != stamp):
                    continue
                days = _listed_days(self.host, prefix) | {
                    date.fromisoformat(key.split("/", 1)[1])
                    for key in self.memory.days
                    if key.startswith(f"{prefix}/")
                }
                if not remote.days and not days:
                    continue  # already blank: nothing public names a school
                last = remote.generated_at
                if prefix == mine and self.memory.last_published is not None:
                    last = max(last, self.memory.last_published)
                when = _blank_time(now, last)
                if _ahead(when, self.host, now):
                    LOG.warning("blank refused: it would be ahead of the host's clock")
                    return PassReport(
                        Exit.REFUSED,
                        generated_at,
                        refusals=(Refusal.CLOCK_AHEAD.value,),
                        blank=True,
                    )
                made = blank_files(remote.directory, when, days)
                files.update({f"{prefix}/{path}": body for path, body in made.items()})
                generated_at = max(generated_at, when)
            if not files:
                return PassReport(
                    Exit.OK, generated_at, blank=True, note="nothing to blank (already blank)"
                )
            if self.reader:
                run = self.summary.run_id if self.summary is not None else "-"
                stamp_text = generated_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
                self._message(f"live {' '.join(prefixes)} blank {stamp_text} run {run}")
            self.host.write(files)
        except PublishError as error:
            if (refusal := rate_limited(error)) is not None:
                LOG.info("blank: %s", error)
                return PassReport(
                    Exit.REFUSED,
                    generated_at,
                    refusals=(Refusal.HOST.value,),
                    blank=True,
                    note=f"blank: {error}",
                    retry_at=refusal.until,
                )
            LOG.error("blank: %s", error)
            if mine is not None and f"{mine}/{CLOSINGS}" in files:
                self.memory.doubt_days(mine)
                self.memory.save(self.memory_path)
            return PassReport(Exit.ERROR, generated_at, blank=True, note=f"blank: {error}")
        if mine is not None and f"{mine}/{CLOSINGS}" in files:
            self._darken(generated_at, by_hold=by_hold)
            self.memory.last_published = generated_at
            self.memory.last_upload = generated_at
            self.memory.last_stamp = ClosingsFile.from_json_bytes(
                files[f"{mine}/{CLOSINGS}"]
            ).directory
            self.memory.save(self.memory_path)
        LOG.info("published blank: %d files", len(files))
        return PassReport(Exit.OK, generated_at, uploaded=tuple(files), blank=True)

    def _upload(  # noqa: PLR0913 - one publish's files and what they show
        self,
        files: dict[str, bytes],
        shown: Mapping[Key, tuple[Shown, Mapping[str, JSONValue]]],
        *,
        began: datetime,
        generated_at: datetime,
        stamp: DirectoryStamp,
        digest: str,
        lit: frozenset[tuple[int, str]],
        provenance: Sequence[Mapping[str, JSONValue]],
        counts: Mapping[str, int],
        admin: str | None = None,
        before: _GateMemory | None = None,
        lists: bool = True,
    ) -> PassReport:
        changes = self.changes.diff(
            generated_at, shown, past=school_past(self.directory, generated_at)
        )
        days = self._timelines(changes, generated_at=generated_at, stamp=stamp, lists=lists)
        ordered = {**files, **{path: days[path] for path in sorted(days) if path != DAYS}}
        if DAYS in days:
            ordered[DAYS] = days[DAYS]
        keyed: dict[str, bytes] = {}
        for path, body in ordered.items():
            key = self.key(path)
            if key is not None:
                keyed[key] = body
        memory = self.memory
        prefix = self.prefix or PREFIXES[0]
        self._message(self.summary.message(prefix, len(lit)) if self.summary else None)
        try:
            guarded_write(self.host, keyed, WriteGuard(f"{prefix}/{HOLD}", holds))
        except GuardRefusedError:
            LOG.warning("upload refused: the hold was set while the pass ran")
            return self._held_late(generated_at, "the hold was set while the pass ran")
        except PublishError as error:
            if (refusal := rate_limited(error)) is not None and not error.written:
                # nothing was written: memory, the change log and the day files stay as they
                # were, so the first upload after the wait carries every change
                report = self.host_refused(refusal, generated_at, before=before)
                return replace(report, counts=counts)
            LOG.error("upload: %s", error)
            if self.key(CLOSINGS) in error.written:
                # The map changed: the change log and the memory keep what it shows. The
                # content is not remembered, so the next pass uploads every file again.
                self.changes.commit(changes)
                memory.last_published = memory.last_upload = generated_at
                memory.last_stamp, memory.lit = stamp, lit
                memory.last_content = None
                memory.save(self.memory_path)
            elif (
                before is not None
            ):  # nothing went up: the rows this pass released still wait to be shown
                memory.spike, memory.spike_at = before.spike, before.spike_at
            return PassReport(Exit.ERROR, generated_at, note=f"upload: {error}", counts=counts)
        self.changes.commit(changes)
        memory.last_published = generated_at
        memory.last_stamp = stamp
        memory.last_content = digest
        memory.last_upload = generated_at
        memory.last_upload_pass = began
        memory.lit = lit
        memory.days = {**memory.days, **self._days}
        memory.last_edition_sha = self.directory.edition
        memory.last_admin = admin
        self._keep_season(prefix)
        memory.save(self.memory_path)
        self.changes.prune(local_days(generated_at)[0])
        write_bytes_atomic(
            self.internal_dir / "provenance.jsonl",
            b"".join(dumps_json(dict(line)) + b"\n" for line in provenance),
        )
        try:
            after = self._hold(generated_at)
        except PublishError as error:
            LOG.error("read hold after the upload: %s; blanking", error)
            return self._unknown_hold(generated_at, counts)
        if after is not None and after.held:
            LOG.warning("the hold was set during the upload: blanking")
            return self._held_late(generated_at, "the hold was set during the upload")
        LOG.info(
            "published %d statuses, %d changes, %d files",
            counts.get("closings", 0),
            len(changes),
            len(keyed),
        )
        return PassReport(
            Exit.OK,
            generated_at,
            uploaded=tuple(keyed),
            counts={**counts, "changes": len(changes)},
        )

    def _keep_season(self, prefix: str) -> None:
        """After an upload: keep the season ledger it was built from, and the digest of the
        season file under ``prefix`` (which the upload carried, or which was already there). A
        ledger with no day over yet is kept too: it holds the day counting began."""
        if self._season is None:
            return
        ledger, digest = self._season
        if ledger is not None:
            self.ledger = ledger
            ledger.save(self.state_dir / LEDGER)
        if digest is not None:
            self.memory.season = {**self.memory.season, prefix: digest}
        self._season = None

    def host_refused(
        self, refusal: HostRefusal, now: datetime, *, before: _GateMemory | None = None
    ) -> PassReport:
        """The live host refused for a rate limit: the pass is refused (``host``, exit 3,
        counting toward the alert) with the time it may be asked again, and nothing else is
        touched (what is lit, the change log, the spike hold and the day files), so the
        first upload after the wait carries every change. A refusal after the gate ran
        (``before``: the gate's memory as the pass found it) puts the gate's memory back
        first, so a spike the pass released is still pending and the refused streak goes on
        from its value before the pass."""
        if before is not None:
            before.restore(self.memory)
        until = refusal.until
        note = (
            f"host refused until {clock_text(until)} ({refusal.reason})"
            if until is not None
            else f"host refused ({refusal.reason})"
        )
        LOG.info("%s", note)
        report = self._refuse((Refusal.HOST.value,), _whole(now), {})
        return replace(report, retry_at=until, note=note)

    def _message(self, text: str | None) -> None:
        """Set the host's commit message for the next write (a host that takes one)."""
        if text is not None and hasattr(self.host, "message"):
            self.host.message = text

    def ahead_of(self, edition: EditionVerdict) -> bool:
        """Whether a ``different`` verdict is this run's code ahead of the deploy: the
        deployed content is the one the last upload was made against, and this build's is
        new (Preview has not deployed it yet). Nothing public then indexes into other
        content, so nothing is blanked; the run waits for the deploy."""
        deployed = edition.deployed_sha
        return (
            deployed is not None
            and deployed == self.memory.last_edition_sha
            and deployed != self.directory.edition
        )

    def _timelines(
        self,
        changes: Sequence[Change],
        *,
        generated_at: datetime,
        stamp: DirectoryStamp,
        lists: bool = True,
    ) -> dict[str, bytes]:
        """The day files to publish with this pass, plus the index: each day in progress
        with a status, and each day over whose final timeline is not yet published under
        this prefix, stamp and content (from the change log, which is keyed by NCES id).
        The index lists only days whose file carries this stamp.

        A reader also builds each final day its season ledger does not hold yet, and adds
        the season file (:mod:`snowlight.live.season`) when it differs from the one last
        published under this prefix; the ledger is kept once the upload is written. An upload
        with no list's rows (``lists`` false) carries an empty one and counts nothing."""
        prefix = self.prefix or ""
        token = self._token(stamp)
        pending: dict[date, list[Change]] = {}
        for change in changes:
            pending.setdefault(change.day, []).append(change)
        files: dict[str, bytes] = {}
        entries: dict[date, tuple[int, bool]] = {}
        finals: dict[date, DayStatuses] = {}
        self._days = {}
        self._season = None
        candidates = sorted({*self.changes.days(), *pending}, reverse=True)[:INDEX_DAYS]
        through = last_final_day(generated_at)
        year_first, _ = school_year_bounds(school_year(through))
        for day in sorted(candidates):
            final = is_final(day, generated_at)
            key = f"{prefix}/{day.isoformat()}"
            done = self.memory.days.get(key)
            published = (
                done
                if final
                and done is not None
                and done.final
                and done.token == token
                and day not in pending
                else None
            )
            counted = not self.reader or day in self.ledger.days or day < year_first
            if published is not None and counted:
                entries[day] = (published.schools, True)  # its log is not read again
                continue
            made = timeline(
                day,
                [*self.changes.changes(day), *pending.get(day, [])],
                directory=self.directory,
                stamp=stamp,
                generated_at=generated_at,
                final=final,
            )
            if made is None:
                continue
            if final and self.reader and day >= year_first:
                # The final timeline this pass holds (published now, or already): the ledger
                # takes the day as it says.
                if self._ids is None:
                    self._ids = edition_ids(self.directory)
                finals[day] = final_statuses(made, self._ids)
            if published is not None:
                # Built for the season ledger alone: the public file already holds it.
                entries[day] = (published.schools, True)
                continue
            entries[day] = (len(made.gaps), final)
            files[day_path(day)] = made.to_json_bytes()
            self._days[key] = DayRecord(token, len(made.gaps), final)
        files[DAYS] = day_index(entries, generated_at).to_json_bytes()
        if self.reader:
            ledger, season = (
                self._counted(finals, through, stamp)
                if lists
                else (None, empty_season(stamp, through))
            )
            digest = None
            if season is not None:
                body = season.to_json_bytes()
                digest = hashlib.sha256(body).hexdigest()
                if self.memory.season.get(prefix) != digest:
                    files[SEASON] = body
            self._season = (ledger, digest)
        return files

    def _counted(
        self, finals: Mapping[date, DayStatuses], through: date, stamp: DirectoryStamp
    ) -> tuple[SeasonLedger, SeasonFile | None]:
        """The ledger with ``finals`` put in, and its season file (``None``: no day it counts
        is over yet)."""
        ledger = self.ledger.with_days(finals, through=through)
        season = ledger.season(through=through, directory=self.directory, stamp=stamp)
        if season is None:
            return ledger, None
        if self._ids is None:
            self._ids = edition_ids(self.directory)
        return ledger, season_marks(season, ledger.days, self._ids)


def _change_fields(line: Mapping[str, JSONValue]) -> dict[str, JSONValue]:
    """The provenance a change line keeps: codes, ids and times (never raw text)."""
    return {
        name: line.get(name)
        for name in ("school", "source_id", "source_type", "row_key", "hi", "derived_version")
    }

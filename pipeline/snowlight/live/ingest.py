"""One live pass, wired: reads into the ledger, every source resolved, merged, gated, published.

:meth:`Ingest.run_pass` takes the reads the fetch layer made this pass
(:class:`SourceRead`: an outcome, a time and the rows, in memory only) and:

1. folds each read into the ledger (:meth:`~snowlight.live.ledger.Ledger.observe`); a
   good read's rows become that source's present rows for this process;
2. resolves **every** source the ledger knows, not only those read this pass, so a
   retraction or an open statement keeps darkening. A source no longer in the
   registry is resolved as a station that is not active: it lights nothing, and what
   its rows last said still darkens (``TERMS``);
3. holds a source's statuses (G13) only while its last good read is recent **and** it
   was read in this process, or the run before held it at its last pass and this process
   has not read it yet (:mod:`snowlight.live.carry`: the rows the ledger holds present
   stand for that read, under the same G13 bound from its own time and never past the end
   of the hold the run before applied, and only the derivations stored under this version
   light; a record not marked final at the run's end, or older than the file the host
   serves, carries nothing). Any other source not yet read since a start has no present
   rows, so it gives only its dissents. Each pass writes the sources it held for the run
   after it (``carry.json``), and a read the ledger could not take drops its source from
   that record at once;
4. withholds every status and open statement in the states of a source whose say is
   unknown this pass (``source_unknown``): one whose read could not be taken in or
   whose resolve failed (its dissents are missing), one whose states the run before
   withheld so at its last pass and this process holds no rows of from its own read yet
   (it resolves a carried source from stored derivations alone, so a step only a read's
   rows reach cannot fail here; never past the end the record gives, the longest G13 bound
   from the last pass whose own resolve failed), or one due for reading holding a row first
   seen in the last 36 hours that was never derived (a pass cut off between reading and
   resolving: it may be a retraction, and it reads only when the source is read again). A
   source not due (no longer listed, not active, or not pollable) is never read again; its
   never-derived rows are left out and expire. Two passes in a row with such a source raise
   the alert;
5. merges, leaves out each status and open statement for a day after its school's own
   tomorrow (:func:`by_tomorrow`: the public file refuses it), checks the directory
   handshake against the stamps the public files carry (read back from the host), and
   publishes through the gate
   (:class:`~snowlight.live.publish.LivePublisher`), with the share of the sources
   due (the cadence's recently due sources, less the standing 401/403 blocks it leaves out
   while blocks are no more than 15% of the polled sources) whose latest read in the last
   15 minutes was healthy (G12b; both windows counted from the passes' starts);
6. queues the listings the matcher did not accept (private) and writes
   ``health.json``: counts, codes and source ids only (a failed write is logged by its
   type and leaves the pass's exit as it was);
7. adds the pass to the morning record (:mod:`snowlight.live.morning`, for the automatic
   learning): whether the map showed it, its whole reads, the states it withheld and the
   districts its rows name. A failed write is logged by its type and changes nothing else.

The pass's time is the caller's clock **after** the reads (and never earlier than any
read's ``fetched_at``): ``generated_at`` is never older than the data it carries, and
a source read this pass is held. An error in one source's resolve is counted and logged
with the source id and the error's type only, and the pass goes on.

The fetch layer (S8-B's pool and cadence) makes the reads; :class:`SourceRead` is the
whole of what it hands over.
"""

import json
import logging
from collections import Counter, deque
from collections.abc import Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Final

from snowlight.listed.matching import Query
from snowlight.live.cadence import Blocks
from snowlight.live.carry import (
    Carried,
    carry_key,
    drop_carry,
    read_record,
    withheld_until,
    write_carry,
)
from snowlight.live.edition import EditionState, EditionVerdict, EditionWatch
from snowlight.live.guards import FUTURE_LEEWAY, Refusal, Rules, Withheld
from snowlight.live.ledger import GOOD, LONGEST, Ledger, SeenRow, SourceState
from snowlight.live.ledger import Outcome as ReadOutcome
from snowlight.live.merge import AdminStatus, Merged, merge, school_today, with_overrides
from snowlight.live.morning import MorningLog, named_by, named_of, old_lists, pass_reads
from snowlight.live.publish import (
    AdminPart,
    Exit,
    LivePublisher,
    PassReport,
    PassSummary,
    beside_admin,
    rate_limited,
)
from snowlight.live.publishers import HostRefusedError
from snowlight.live.resolve import LiveDirectory, Resolved, Resolver
from snowlight.output import JSONValue, write_json
from snowlight.sources.stations.registry import Station, StationStatus

LOG: Final = logging.getLogger(__name__)
HEALTH_WINDOW: Final = timedelta(minutes=15)
"""G12b counts the sources due in the last 15 minutes."""
OWN_READS_MIN: Final = 10
"""A pass that read at least this many sources (standing blocks left out) also counts its own
reads alone in G12b (:meth:`Ingest.gate_share`): an outage that starts at a pass is refused at
that pass, while the window still holds the reads of the passes before it. (Each of the 1261
uploaded passes of Oct 25-29 with 10 reads or more had 84% or more of them good.) A broad
degradation that keeps a pass's own reads under 60% so refuses every pass, not only the
passes whose window holds no good sweep (docs/live.md, Health share)."""
FALLBACK_ZONE: Final = "America/Chicago"
EDITION_EVERY: Final = timedelta(seconds=60)
"""How often the directory handshake runs, between passes and while the reads run."""
UNKNOWN: Final = "source_unknown"
"""Withheld: a source whose say is unknown this pass covers the school's state."""
UNKNOWN_TO_ALERT: Final = 2
"""Passes in a row with a source whose say is unknown before the alert."""


@dataclass(frozen=True, slots=True)
class SourceRead:
    """One read of one source, as the fetch layer hands it over (rows in memory only)."""

    source_id: str
    outcome: ReadOutcome
    fetched_at: datetime
    rows: tuple[SeenRow, ...] = field(default=(), repr=False)
    stale: bool = False
    """An ``empty`` the reader judged from old rows (its health gives a reason: a list typed
    by hand and not changed for 36 hours, old posts, undated page text, a list last written
    before the last winter; or every row says it is for a day that is over), not a page that
    says it holds nothing now. The ledger takes it as any empty; only the morning record keeps
    it apart."""


def orphan_station(source_id: str) -> Station:
    """A source the ledger knows and the registry no longer lists: not active, so it lights
    nothing and keeps only the darkening part of what its rows last said."""
    platform = source_id.rsplit("-", 1)[0] if "-" in source_id else source_id
    body: dict[str, object] = {
        "id": source_id,
        "platform": platform,
        "call_sign": "GONE",
        "name": "removed source",
        "market": "removed",
        "dma": None,
        "states": ["DC"],
        "counties": None,
        "page_url": None,
        "data_url": None,
        "archive_urls": [],
        "poll_minutes": None,
        "status": "no_endpoint",
        "evidence": "removed from the registry",
    }
    return Station.model_validate_json(json.dumps(body))


def list_address(station: Station) -> str | None:
    """Where the reader reads a station's list, for the ledger's digest of it
    (:mod:`snowlight.live.ledger`): its data file with the body it is asked with, else its page
    with the files the page may lead to. It is what the registry says, never the address an
    answer came from (a page may lead to one that changes at every read). ``None`` for a
    station with no address. Never logged: some carry a key."""
    if station.data_url is not None:
        return "\n".join(("data", station.data_url, station.data_post or ""))
    if station.page_url is None:
        return None
    loads = station.page_check.loads if station.page_check is not None else ()
    return "\n".join(("page", station.page_url, station.export_url or "", *sorted(loads)))


def station_zone(station: Station, directory: LiveDirectory) -> str:
    """The zone most of the station's counties' schools are in (for a row stamp with none)."""
    fips = set(station.counties.fips) if station.counties is not None else set()
    found = Counter(
        school.zones[0]
        for school in directory.schools.values()
        if school.zones and school.record.county_fips in fips
    )
    ranked = sorted(found.items(), key=lambda item: (-item[1], item[0]))
    return ranked[0][0] if ranked else FALLBACK_ZONE


def _never(_school: int) -> bool:
    return False


def _boosted(_station: Station, _now: datetime) -> bool:
    return True


def _always(_school: int) -> bool:
    return True


EMPTY_MERGED: Final = Merged(
    closings=(), opens=(), provenance=(), withheld={}, breakers=(), fast_vanishes=()
)
"""No list statuses (an overrides-only pass)."""


def withhold_states(
    merged: Merged, states: Collection[str], directory: LiveDirectory
) -> tuple[Merged, int]:
    """``merged`` without any status or open statement of a school in ``states``; returns it
    and how many statuses went."""
    if not states:
        return merged, 0

    def covered(nces_id: object) -> bool:
        school = directory.schools.get(str(nces_id))
        return school is None or school.record.state in states

    kept = [
        (closing, line)
        for closing, line in zip(merged.closings, merged.provenance, strict=True)
        if not covered(line.get("nces_id"))
    ]
    gone = len(merged.closings) - len(kept)
    withheld = dict(merged.withheld)
    if gone:
        withheld[UNKNOWN] = withheld.get(UNKNOWN, 0) + gone
    return (
        replace(
            merged,
            closings=tuple(closing for closing, _ in kept),
            provenance=tuple(line for _, line in kept),
            opens=tuple(signal for signal in merged.opens if not covered(signal.nces_id)),
            withheld=withheld,
        ),
        gone,
    )


def by_tomorrow(merged: Merged, directory: LiveDirectory, now: datetime) -> Merged:
    """``merged`` without the statuses and open statements for a day after the school's own
    tomorrow, counted as ``out_of_window``.

    The merge keeps every day that is today or tomorrow somewhere in the country. From 04:00
    UTC to midnight at the school that is three days for it ("Closed Tuesday through
    Thursday" on Tuesday evening), and the public file holds two for a school
    (:class:`~snowlight.schemas.live.ClosingsFile`): one such school refused every pass until
    its own midnight. The third day lights at that midnight. A school in two time zones
    counts from the later one, as in the merge."""
    last: dict[tuple[str, ...], date] = {}

    def early(nces_id: object, day: date) -> bool:
        school = directory.schools.get(str(nces_id))
        if school is None or not school.zones:
            return False
        if school.zones not in last:
            last[school.zones] = school_today(school.zones, now) + timedelta(days=1)
        return day > last[school.zones]

    kept = [
        (closing, line)
        for closing, line in zip(merged.closings, merged.provenance, strict=True)
        if not early(line.get("nces_id"), closing.day)
    ]
    opens = tuple(signal for signal in merged.opens if not early(signal.nces_id, signal.day))
    gone = len(merged.closings) - len(kept) + len(merged.opens) - len(opens)
    if not gone:
        return merged
    code = Withheld.OUT_OF_WINDOW.value
    return replace(
        merged,
        closings=tuple(closing for closing, _ in kept),
        provenance=tuple(line for _, line in kept),
        opens=opens,
        withheld={**merged.withheld, code: merged.withheld.get(code, 0) + gone},
    )


def hold_end(
    last_good_at: datetime | None,
    now: datetime,
    *,
    boosted: bool,
    boosted_from: datetime | None,
    rules: Rules,
) -> datetime | None:
    """G13: the end of the hold that stands at ``now``, or ``None`` (FLICKER-23Z).

    Quiet: the last good read's time plus ``hold_quiet``, as :func:`~snowlight.live.guards.held`.
    Boosted: the shorter ``hold_boosted`` counts from ``boosted_from`` when that is later than
    the read (for a read first seen at a pass that judged the source quiet, the start of the
    first pass after it that judged the source boosted), else from the read's own time, as
    ``held``; never past the quiet end. So a window or an alert that opens after a read made
    while quiet does not darken at once what the quiet bound held a pass before. A read more
    than :data:`~snowlight.live.guards.FUTURE_LEEWAY` ahead of ``now`` is not held, as
    ``held``. The end is never earlier than ``held``'s and never later than the quiet end.

    It lives here, in a module :func:`~snowlight.live.versions.live_version` does not digest,
    so the resolver's ``derived_version`` and the carry key stay as they were: the first
    handover after it lands still carries, and no stored derivation goes stale."""
    if last_good_at is None or now - last_good_at < -FUTURE_LEEWAY:
        return None
    end = last_good_at + rules.hold_quiet
    if boosted:
        start = last_good_at if boosted_from is None else max(last_good_at, boosted_from)
        end = min(end, start + rules.hold_boosted)
    return end if now <= end else None


@dataclass(slots=True)
class Ingest:
    """The live pass (see the module). One per process: the ledger and resolver load once."""

    ledger: Ledger
    resolver: Resolver
    stations: Mapping[str, Station]
    publisher: LivePublisher
    watch: EditionWatch
    internal_dir: Path
    rules: Rules = field(default_factory=Rules)
    boosted: Callable[[Station, datetime], bool] = _boosted
    """Whether a station is in a reading window or an alert (S8-B's cadence); the hold is
    then the shorter one. Until the cadence is wired every station counts as boosted."""
    alerted: Callable[[int], bool] = _never
    """Whether a school's county has an active alert (the spike hold, G12e)."""
    queue: Callable[[Sequence[Query], datetime], None] | None = None
    """Keeps the listings the matcher did not accept (the private queue)."""
    due: frozenset[str] | None = None
    """The sources due each pass (G12b counts over them); ``None``: the active stations.
    S8-B's cadence replaces it with its recently due sources less the standing blocks."""
    blocks: Blocks = field(default_factory=Blocks)
    """This pass's blocked sources as the cadence counts them and the standing blocks G12b
    left out of :attr:`due` and of the pass's own reads (counted on the pass's line, in
    ``health.json`` and in the morning record)."""
    present: dict[str, tuple[SeenRow, ...]] = field(default_factory=dict)
    boost_from: dict[str, tuple[datetime, datetime | None]] = field(default_factory=dict)
    """For each source read in this process (:attr:`present`): its last good read's time and
    the start of the first pass that judged it boosted since that read (that read's own time
    when the pass that first saw it was boosted; ``None`` while every pass was quiet). Set
    once a pass (:meth:`note_boost`); G13's shorter bound counts from it (FLICKER-23Z)."""
    recent: deque[tuple[datetime, str, bool]] = field(default_factory=deque)
    failed: set[str] = field(default_factory=set)
    """Sources whose read could not be taken in, or whose resolve failed, this pass."""
    unknown_streak: int = 0
    """Passes in a row with a source whose say was unknown."""
    checked_at: datetime | None = None
    """When the directory handshake last ran."""
    last_verdict: EditionVerdict | None = None
    morning: MorningLog | None = None
    """The morning record (:mod:`snowlight.live.morning`); ``None`` keeps none."""
    taken: set[str] = field(default_factory=set)
    """Sources the ledger took a whole read of this pass (ok, not_modified or empty)."""
    stale: set[str] = field(default_factory=set)
    """Sources of :attr:`taken` read as an empty judged from old rows (:attr:`SourceRead.stale`)."""
    overrides: Callable[[datetime], Sequence[AdminStatus]] | None = None
    """The admin's statuses at a moment (the API read each pass, S8-E; in an outage its last
    answer, ``cli.ReaderOverrides``); an error refuses the pass. ``None``: none are applied
    (tests, ``off``)."""
    run_id: str = "-"
    """This run's id, for the upload's commit message."""
    state_bytes: int = 0
    """The packed state's size at the last push, for the commit message."""
    carried: dict[str, Carried] = field(default_factory=dict)
    """The sources the run before held at its last pass and this process has not read (a
    good read, or a read the ledger could not take, ends it), each with the ``last_good_at``
    it held them under and the end of that hold (:func:`~snowlight.live.carry.read_record`)."""
    inherited: dict[str, datetime] = field(default_factory=dict)
    """The sources whose states the run before withheld for a failing resolve at its last
    pass, each with the end of that (:func:`~snowlight.live.carry.withheld_until`): withheld
    here too until this process holds rows of the source from its own read, or a read of it
    cannot be taken in (:meth:`still_inherited`)."""
    unresolved: set[str] = field(default_factory=set)
    """Sources whose resolve failed this pass (of :attr:`failed`)."""
    carry_path: Path | None = None
    """Where each pass writes the sources it held for the run after it; ``None``: nowhere."""
    carry_key: str = ""
    """The key of the record (:func:`~snowlight.live.carry.carry_key`)."""
    carry_bytes: int = 0
    """The size of the last record written."""
    beat: Callable[[], None] = field(default=lambda: None)
    """Called per read folded into the ledger and per source resolved (the loop's pulse, so
    a pass's resolve shows progress to the watcher; a hang inside one stops it)."""

    def observe(self, reads: Iterable[SourceRead], at: datetime | None = None) -> Counter[str]:
        """Fold reads into the ledger; returns the outcomes as the ledger took them. ``at`` is
        the pass's start: G12b keeps each read under it (else under the read's own time), the
        moment the cadence counts the source due at, so the two windows are one."""
        outcomes: Counter[str] = Counter()
        self.failed = set()
        self.taken = set()
        self.stale = set()
        for read in reads:
            self.beat()
            station = self.stations.get(read.source_id)
            try:
                observed = self.ledger.observe(
                    read.source_id,
                    read.outcome,
                    read.fetched_at,
                    read.rows,
                    address=None if station is None else list_address(station),
                    has_moved=station is not None and bool(station.former_urls),
                    stale=read.stale,
                )
            except Exception as error:
                LOG.error("observe %s: %s", read.source_id, type(error).__name__)
                outcomes["error"] += 1
                self.failed.add(read.source_id)
                self.present.pop(read.source_id, None)
                self.carried.pop(read.source_id, None)
                self.inherited.pop(read.source_id, None)
                if self.carry_path is not None:
                    # held dark from now on, while the ledger still matches the record's entry:
                    # out of the record at once, should this pass never write its own
                    drop_carry(self.carry_path, read.source_id)
                self.recent.append((at or read.fetched_at, read.source_id, False))
                continue
            outcomes[observed.outcome.value] += 1
            if observed.moved:
                LOG.info("ledger: %s first read at its new address", read.source_id)
            if observed.redated:
                LOG.info(
                    "ledger: %s live after a quiet spell, %d held rows dated",
                    read.source_id,
                    len(observed.redated),
                )
            if observed.outcome in GOOD:
                self.taken.add(read.source_id)
                self.carried.pop(read.source_id, None)
                if read.stale and observed.outcome is ReadOutcome.EMPTY:
                    self.stale.add(read.source_id)
            confirmed = read.outcome is ReadOutcome.NOT_MODIFIED and not read.rows
            if observed.outcome in GOOD and not confirmed:
                self.present[read.source_id] = read.rows
                # its own resolve of its own read's rows judges it from now on
                self.inherited.pop(read.source_id, None)
            # A "not modified" with no rows confirms the body this process last read; one
            # this process never read leaves the source unheld (dissents only) until a
            # full read (the fetch layer's first read after a start is a full GET).
            self.recent.append((at or read.fetched_at, read.source_id, observed.outcome in GOOD))
        return outcomes

    def due_sources(self) -> frozenset[str]:
        if self.due is not None:
            return self.due
        return frozenset(
            source_id
            for source_id, station in self.stations.items()
            if station.status is StationStatus.ACTIVE
        )

    def healthy_share(self, now: datetime) -> float:
        """The share of the sources due whose latest read in the last 15 minutes was good (a
        due source not read in that time counts as not healthy).

        ``now`` is the pass's start in the loop: the reads are kept under their pass's start
        (:meth:`observe`) and the cadence counts a source due from the start of the pass that
        picked it, so a source due in the window always has its read of that pass in it. (Its
        read's own time against the clock after the reads, as before S3, dropped the
        half-hour sweep's reads 15 minutes on while their sources still counted due: every
        :10 and :40 pass dipped under 60% and was refused.)"""
        while self.recent and now - self.recent[0][0] > HEALTH_WINDOW:
            self.recent.popleft()
        latest: dict[str, bool] = {}
        for _, source_id, good in self.recent:
            latest[source_id] = good
        due = self.due_sources()
        return sum(latest.get(source_id, False) for source_id in due) / len(due) if due else 0.0

    def gate_share(
        self, reads: Sequence[SourceRead], now: datetime, left_out: Collection[str] = ()
    ) -> float:
        """The share G12b gates on: :meth:`healthy_share` at ``now`` (the pass's start), and
        no more than the share of this pass's own reads that were good when it read at
        least :data:`OWN_READS_MIN` sources. A pass whose every read fails is so refused at
        once, not only once the window holds nothing but failing reads (up to two passes
        later after the half-hourly sweep). The standing blocks the cadence left out
        (``left_out``: :attr:`Blocks.left_out`; a read of one here is a refused re-read) are
        not counted among the own reads."""
        share = self.healthy_share(now)
        own = [read for read in reads if read.source_id not in left_out]
        if len(own) >= OWN_READS_MIN:
            share = min(share, sum(read.outcome in GOOD for read in own) / len(own))
        return share

    def holding(self) -> frozenset[str]:
        """The sources whose last good read held rows: a new run reads them first, so its
        own read soon replaces what it carried (:meth:`held`)."""
        return frozenset(
            state.source_id
            for state in self.ledger.sources()
            if state.rows_last > 0 and state.last_good_at is not None
        )

    def resolve(self, states: Sequence[SourceState] | None = None) -> list[Resolved]:
        """Every source the ledger knows (``states``: the ledger's, as this pass read them),
        resolved against its present rows. A source whose resolve raises is left out and
        named in :attr:`failed` (its id and the error's type are logged, never its message)."""
        states = self.ledger.sources() if states is None else states
        carrying = self.carrying(states)
        resolved = []
        self.unresolved = set()
        for source_id in sorted(state.source_id for state in states):
            self.beat()
            station = self.stations.get(source_id) or orphan_station(source_id)
            try:
                resolved.append(
                    self.resolver.resolve(station, (), carried=True)
                    if source_id in carrying
                    else self.resolver.resolve(station, self.present.get(source_id, ()))
                )
            except Exception as error:
                LOG.error("resolve %s: %s", source_id, type(error).__name__)
                self.failed.add(source_id)
                self.unresolved.add(source_id)
        return resolved

    def undecided(self, now: datetime) -> dict[str, int]:
        """Per source due for reading and not read in this process, its present rows never
        derived and first seen in the last 36 hours: what they say cannot be known until the
        source is read again. A source not due (no longer listed, not active, not pollable)
        is never read again: left out."""
        found: dict[str, int] = {}
        for state in self.ledger.sources():
            station = self.stations.get(state.source_id)
            if (
                state.source_id in self.present
                or station is None
                or station.status is not StationStatus.ACTIVE
                or not self.resolver.pollable.get(station.platform, False)
            ):
                continue
            count = sum(
                1
                for entry in self.ledger.rows(state.source_id, include_gone=False)
                if entry.absent_since is None
                and now - entry.hi <= LONGEST
                and self.ledger.last_derived(entry.key) is None
            )
            if count:
                found[state.source_id] = count
        return found

    def still_inherited(self, now: datetime) -> dict[str, datetime]:
        """The sources of :attr:`inherited` withheld at ``now``: no rows of them read in this
        process yet, and the end the run before gave not passed. (The successor resolves a
        carried source from stored derivations alone, so a failing step only a read's rows
        reach cannot fail here: the run before's failure stands until this process's own
        read, bounded.)"""
        return {
            sid: end
            for sid, end in self.inherited.items()
            if sid not in self.present and now <= end
        }

    def unknown_states(self, now: datetime) -> frozenset[str]:
        """The states of the sources whose say is unknown this pass (failed, undecided, or
        withheld by the run before and not read here yet: :meth:`still_inherited`)."""
        sources = self.failed | set(self.undecided(now)) | set(self.still_inherited(now))
        return frozenset(
            state
            for source_id in sources
            if (station := self.stations.get(source_id)) is not None
            for state in station.states
        )

    def check_edition(self, now: datetime) -> EditionVerdict:
        """The directory handshake against the stamps the public files carry (read back only
        when other content is deployed). Other content deployed that is the content of the
        last upload is this run's code ahead of the deploy: no blank (the run waits for the
        deploy)."""
        verdict = self.watch.check(now, stamps=self.publisher.public_stamps)
        if verdict.state is EditionState.DIFFERENT and self.publisher.ahead_of(verdict):
            verdict = replace(
                verdict,
                blank=None,
                blank_every=False,
                ahead=True,
                alert=False,
                note="this run's directory is ahead of the deploy",
            )
        self.checked_at, self.last_verdict = now, verdict
        return verdict

    def guard(self, now: datetime) -> tuple[EditionVerdict, PassReport | None]:
        """The directory handshake; a verdict that names a blank publishes it at once (its
        report is returned: refused, or an error when the host failed, with the alert)."""
        verdict = self.check_edition(now)
        if not verdict.wants_blank:
            return verdict, None
        report = self.publisher.edition_blank(verdict, now=now)
        LOG.warning(
            "edition %s: blank %s",
            verdict.state.value,
            "published" if report.blank else f"failed (exit {int(report.exit)})",
        )
        return verdict, report

    def record_check(
        self, now: datetime, verdict: EditionVerdict, report: PassReport | None
    ) -> None:
        """Record a handshake made between passes that raised the alert or published a
        blank in ``health.json`` (``check``: its time, verdict, alert and the blank's
        report), keeping the last pass's health beside it. A failed write is logged by its
        type."""
        path = self.internal_dir / "health.json"
        try:
            found = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
        except (OSError, ValueError) as error:
            LOG.warning("health.json: %s", type(error).__name__)
            found = {}
        doc: dict[str, JSONValue] = found if isinstance(found, dict) else {}
        doc["check"] = {
            "at": now.astimezone(UTC).isoformat(),
            "edition": verdict.state.value,
            "alert": verdict.alert or (report is not None and report.alert),
            "note": verdict.note,
            "gate": None if report is None else report.to_json(),
        }
        try:
            write_json(path, doc)
        except OSError as error:
            LOG.error("health.json: %s", type(error).__name__)

    def tick(self, now: datetime) -> None:
        """While the reads run: the handshake once a minute (a deploy is caught mid-pass). An
        error is logged by its type and the reads go on: the pass checks again before it
        publishes."""
        if self.checked_at is None or now - self.checked_at >= EDITION_EVERY:
            try:
                verdict, report = self.guard(now)
                if report is not None or verdict.alert:
                    self.record_check(now, verdict, report)
            except Exception as error:
                LOG.error("edition check failed: %s", type(error).__name__)
                self.checked_at = now

    def carrying(self, states: Iterable[SourceState]) -> frozenset[str]:
        """The sources whose rows stand for the run before's read (:attr:`carried`): not read
        in this process, and the ledger's last good read still the one the run before held
        them under (one taken since, by a run that did not record it, ends the carry)."""
        return frozenset(
            state.source_id
            for state in states
            if state.source_id not in self.present
            and state.last_good_at is not None
            and (carried := self.carried.get(state.source_id)) is not None
            and carried.good == state.last_good_at
        )

    def note_boost(self, now: datetime, began: datetime, states: Sequence[SourceState]) -> None:
        """Once a pass, before :meth:`hold_until`: date the boosted spell each source's last
        good read is held under (:attr:`boost_from`). A read first seen at a boosted pass
        counts from its own time; one first seen at a quiet pass, from the start (``began``)
        of the first boosted pass after it. Kept per read, so a pass judged quiet later in a
        window or an alert moves nothing. A carried source gets none: its bound counts from
        its read's own time, as in the run before."""
        found: dict[str, tuple[datetime, datetime | None]] = {}
        for state in states:
            sid, good = state.source_id, state.last_good_at
            station = self.stations.get(sid)
            if station is None or good is None or sid not in self.present:
                continue
            boosted = self.boosted(station, now)
            known = self.boost_from.get(sid)
            if known is None or known[0] != good:
                known = (good, good if boosted else None)
            elif known[1] is None and boosted:
                known = (good, max(good, began))
            found[sid] = known
        self.boost_from = found

    def hold_until(
        self, now: datetime, states: Sequence[SourceState] | None = None
    ) -> dict[str, datetime | None]:
        """G13 per source, for the sources read in this process and those carried: the end of
        the hold that stands at ``now`` (its last good read's time plus the bound for the
        source now, the boosted one counted from the spell :meth:`note_boost` dated; a read up
        to a minute ahead of ``now`` counts as made now: :func:`hold_end`),
        or ``None``. A carried source is held only while the end the run before
        applied allows too, so its statuses never stand longer than they would have there
        (this process's bound alone could be the longer quiet one: an alert set it has not
        read yet), and never past the end of a withholding inherited for it
        (:attr:`inherited`): its own statuses stay dark once that ends."""
        found: dict[str, datetime | None] = {}
        states = self.ledger.sources() if states is None else states
        carrying = self.carrying(states)
        for state in states:
            sid, good = state.source_id, state.last_good_at
            station = self.stations.get(sid)
            until: datetime | None = None
            if (
                station is not None
                and good is not None
                and (sid in self.present or sid in carrying)
            ):
                known = self.boost_from.get(sid)
                until = hold_end(
                    good,
                    now,
                    boosted=self.boosted(station, now),
                    boosted_from=None if known is None or known[0] != good else known[1],
                    rules=self.rules,
                )
                if until is not None and sid in carrying:
                    until = min(until, self.carried[sid].until)
                    if sid in self.inherited:
                        # never past the withholding the run before listed for its
                        # failing resolve: no resolve confirmed these derivations since
                        until = min(until, self.inherited[sid])
                    until = until if now <= until else None
            found[sid] = until
        return found

    def held(self, now: datetime, states: Sequence[SourceState] | None = None) -> dict[str, bool]:
        """G13 per source (:meth:`hold_until`): whether its statuses stand at ``now``."""
        return {sid: until is not None for sid, until in self.hold_until(now, states).items()}

    def _served_at(self) -> datetime | None:
        """The ``generated_at`` of the closings file the live host serves now (may raise)."""
        remote = self.publisher.read_back()
        return None if remote is None else remote.generated_at

    def start_carry(self, path: Path, now: datetime) -> None:
        """Take over what the run before handed on at its last completed pass (``path``,
        :func:`~snowlight.live.carry.read_record`) and write this run's own record there,
        unmarked, after each pass (:meth:`record_carry`).

        Two things are taken: :attr:`carried`, the sources the run before held, each with the
        good read it held them under and the end of that hold, and :attr:`inherited`, the
        ``unknown`` map, the sources whose states it withheld for a failing resolve, each with
        the end of that (at most 90 minutes, the longest G13 bound, from the last pass that
        failed to resolve it; an end already passed is left out). Only a record marked final by
        the run before's ``live finish --record`` is used. One that is missing, unreadable (an
        ``unknown`` map that is not a map of times, or ends more than 90 minutes after the
        record, included), of another version or key, not final, stamped more than a minute
        ahead of this clock, over 90 minutes old, or older than the file the host serves, and a
        host that cannot be read or holds no file, carries nothing at all; a held source's
        entry that does not hold together (not a pair of times, its read more than a minute
        later than the record, or its end before that read or more than 90 minutes after it)
        is left out alone. One codes-and-counts line (``carry: ...``; ``carry: none (error
        <type>)`` when reading the record raises); never raises."""
        self.carry_key = carry_key(self.resolver.version, self.rules)
        record = read_record(
            path, key=self.carry_key, now=now, rules=self.rules, published=self._served_at
        )
        self.carried, self.inherited = record.sources, record.unknown
        self.carry_path = path

    def record_carry(
        self, now: datetime, until: Mapping[str, datetime | None], states: Sequence[SourceState]
    ) -> None:
        """Write the sources this pass held (``until``: :meth:`hold_until`), each with its
        last good read's time and the end of its hold, and the sources whose states it
        withheld for a failing resolve (``unknown``: its own, ending
        :func:`~snowlight.live.carry.withheld_until` from now, and those it still withholds
        for the run before, with the end that run gave, or that bound from now when that is
        earlier: a clock running behind the run before's), for the run after it
        (:mod:`snowlight.live.carry`). A source listed both ways is held no later than its
        withholding ends. A failed write is logged by its type."""
        if self.carry_path is None:
            return
        held_at = {
            state.source_id: Carried(state.last_good_at, end)
            for state in states
            if (end := until.get(state.source_id)) is not None and state.last_good_at is not None
        }
        # never past the longest bound from this record's own time, nor later than given: a
        # clock behind the run before's (inside FUTURE_LEEWAY) would otherwise relist an end
        # past it, and the run after would refuse the whole record (``unreadable``); so the
        # withholding can end up to that minute sooner, the other sources' statuses in those
        # states then each under its own G13 bound
        bound = withheld_until(now, self.rules)
        unknown = {sid: min(end, bound) for sid, end in self.still_inherited(now).items()}
        for sid in self.unresolved:
            unknown[sid] = bound
        # a withheld source's hold never outlasts its withholding: a last good read up to
        # FUTURE_LEEWAY ahead of this clock (G13 holds it) would otherwise list it held up to
        # that minute past the end listed, and the run after would light its own statuses
        # from derivations no resolve confirmed; so it stays dark then (an end before its
        # read leaves it out)
        for sid, end in unknown.items():
            if (entry := held_at.get(sid)) is not None:
                if end < entry.good:
                    del held_at[sid]
                else:
                    held_at[sid] = Carried(entry.good, min(entry.until, end))
        self.carry_bytes = write_carry(
            self.carry_path, key=self.carry_key, now=now, held=held_at, unknown=unknown
        )

    def record_morning(
        self,
        now: datetime,
        resolved: Sequence[Resolved],
        unknown: Collection[str],
        report: PassReport,
        share: float | None = None,
    ) -> None:
        """Add this pass to the morning record (a failed write is logged by its type), with
        the healthy share its gate read and how many standing blocks it left out."""
        if self.morning is None:
            return
        prefix = self.publisher.prefix
        whole = self.taken - self.failed
        day = now.astimezone(UTC).date()
        try:
            self.morning.record(
                now,
                shown=prefix if prefix is not None and shown(report) else None,
                reads=pass_reads(whole, resolved),
                unknown=unknown,
                named=named_of(resolved),
                health=share,
                by=named_by(whole, resolved, day),
                stale=(self.stale | old_lists(whole, resolved, day)) & whole,
                left_out=len(self.blocks.left_out),
            )
        except (OSError, ValueError) as error:
            LOG.error("morning record: %s", type(error).__name__)

    def _publish(  # noqa: PLR0913 - one pass's parts
        self,
        merged: Merged,
        now: datetime,
        share: float,
        edition: EditionVerdict,
        *,
        started: datetime | None,
        always: bool,
        seen: Callable[[str], datetime | None] | None = None,
    ) -> PassReport:
        """The admin's statuses on top (an error refuses the pass), then the gate."""
        admin = None
        if self.overrides is not None:
            try:
                statuses = self.overrides(now)
                merged = with_overrides(
                    beside_admin(merged, statuses),
                    statuses,
                    now.astimezone(UTC).replace(microsecond=0),
                )
            except HostRefusedError as error:
                return self._overrides_refused(error, now)
            except Exception as error:
                LOG.error("overrides: %s", type(error).__name__)
                return self.publisher.refuse_pass((Refusal.OVERRIDES.value,), now)
            admin = _admin_part(statuses)
        try:
            return self.publisher.publish(
                merged,
                now=now,
                healthy_share=share,
                edition=edition,
                alerted=self.alerted,
                seen=seen,
                started=started,
                always=always,
                admin=admin,
            )
        except OSError as error:
            LOG.error("publish: %s", type(error).__name__)
            return PassReport(Exit.ERROR, now, note=f"publish: {type(error).__name__}")

    def _overrides_refused(self, error: HostRefusedError, now: datetime) -> PassReport:
        """The overrides' read of the public file was refused by the live host: for a rate
        limit the pass is the host's refusal (``host``, with its time), else the overrides'."""
        refusal = rate_limited(error)
        if refusal is not None:
            return self.publisher.host_refused(refusal, now)
        LOG.error("overrides: %s", type(error).__name__)
        return self.publisher.refuse_pass((Refusal.OVERRIDES.value,), now)

    def overrides_pass(self, now: datetime, *, always: bool = False) -> PassReport:
        """A pass of an overrides-only run (the state could not be pulled): no list is read,
        and the admin's statuses are published alone, as a blank skips health and the spike
        hold (the list rows go dark, never wrong), with the empty season file that says no list
        is in them. An API error refuses it."""
        edition = self.check_edition(now)
        statuses: Sequence[AdminStatus] = ()
        if self.overrides is not None:
            try:
                statuses = self.overrides(now)
            except HostRefusedError as error:
                return self._overrides_refused(error, now)
            except Exception as error:
                LOG.error("overrides: %s", type(error).__name__)
                return self.publisher.refuse_pass((Refusal.OVERRIDES.value,), now)
        whole = now.astimezone(UTC).replace(microsecond=0)
        merged = with_overrides(EMPTY_MERGED, statuses, whole)
        self.publisher.summary = PassSummary(
            start=now, run_id=self.run_id, sweep_seconds=0.0, due=0, good=0, state_bytes=0
        )
        try:
            return self.publisher.publish(
                merged,
                now=now,
                healthy_share=1.0,
                edition=edition,
                alerted=_always,
                started=now,
                always=always,
                lists=False,
            )
        except OSError as error:
            LOG.error("publish: %s", type(error).__name__)
            return PassReport(Exit.ERROR, now, note=f"publish: {type(error).__name__}")

    def run_pass(
        self,
        reads: Sequence[SourceRead],
        now: datetime,
        *,
        started: datetime | None = None,
        always: bool = False,
    ) -> PassReport:
        """One pass: observe, resolve, merge, gate, publish, record (see the module). ``now``
        is the clock after the reads; a read stamped later moves it to that read.
        ``started`` is when the pass began, before its reads (the heartbeat's grid);
        ``always``: upload even when nothing changed (a grid pass, ``live once``)."""
        now = max([now, *(read.fetched_at for read in reads)])
        outcomes = self.observe(reads, at=started)
        states = self.ledger.sources()  # once a pass: the reads are in, nothing below moves them
        self.note_boost(now, now if started is None else started, states)
        resolved = self.resolve(states)
        directory = self.resolver.directory
        until = self.hold_until(now, states)
        holds = {sid: end is not None for sid, end in until.items()}
        merged = merge(
            resolved,
            held=holds,
            directory=directory,
            generated_at=now,
            rules=self.rules,
        )
        if merged.breakers:
            LOG.warning("breaker: %s", ",".join(merged.breakers))
        unknown = self.unknown_states(now)
        merged, _ = withhold_states(merged, unknown, directory)
        merged = by_tomorrow(merged, directory, now)
        unmatched = [query for source in resolved for query in source.unmatched]
        if self.queue is not None and unmatched:
            self.queue(unmatched, now)
        share = self.gate_share(
            reads, now if started is None else started, left_out=self.blocks.left_out
        )
        edition = self.check_edition(now)
        began = now if started is None else started
        self.publisher.summary = PassSummary(
            start=began,
            run_id=self.run_id,
            sweep_seconds=max(0.0, (now - began).total_seconds()),
            due=len(reads),
            good=sum(1 for read in reads if read.outcome in GOOD),
            state_bytes=self.state_bytes,
        )
        report = self._publish(
            merged,
            now,
            share,
            edition,
            started=started,
            always=always,
            seen=last_seen(resolved).get,
        )
        self.unknown_streak = self.unknown_streak + 1 if unknown or self.failed else 0
        report = replace(
            report,
            edition=edition.state.value,
            alert=report.alert or self.unknown_streak >= UNKNOWN_TO_ALERT,
            counts={**report.counts, "failed": len(self.failed), "unknown_states": len(unknown)},
        )
        self.record_carry(now, until, states)
        try:
            write_json(
                self.internal_dir / "health.json",
                health(
                    now=now,
                    outcomes=outcomes,
                    share=share,
                    resolved=resolved,
                    merged=merged,
                    report=report,
                    edition=edition.state.value,
                    blocks=self.blocks,
                ),
            )
        except OSError as error:
            LOG.error("health.json: %s", type(error).__name__)
        self.record_morning(now, resolved, unknown, report, share)
        LOG.info(
            "pass: %d reads, healthy share %.2f, %d statuses, exit %d; blocks: %s",
            len(reads),
            share,
            len(merged.closings),
            int(report.exit),
            self.blocks.line(),
        )
        return report


def last_seen(resolved: Sequence[Resolved]) -> dict[str, datetime]:
    """When each row was last on its list in a good read, by its key as provenance writes it
    (a row kept because later rows of its listing repeat it: when they were)."""
    return {
        result.row.key.hex(): (result.last_word or result.row).last_seen
        for source in resolved
        for result in source.rows
    }


def _admin_part(statuses: Sequence[AdminStatus]) -> AdminPart:
    return AdminPart(tuple(statuses))


def shown(report: PassReport) -> bool:
    """Whether the map shows this pass's merge: it uploaded, or found it unchanged inside the
    heartbeat (never a refused, held, blanked or failed pass, nor publishing off)."""
    return (
        report.exit is Exit.OK
        and not report.refusals
        and not report.blank
        and (bool(report.uploaded) or report.note == "unchanged")
    )


def health(  # noqa: PLR0913 - one pass's parts
    *,
    now: datetime,
    outcomes: Mapping[str, int],
    share: float,
    resolved: Sequence[Resolved],
    merged: Merged,
    report: PassReport,
    edition: str,
    blocks: Blocks,
) -> dict[str, JSONValue]:
    """The pass's health (spec 11): counts, codes and source ids only (``blocks``: the
    blocked sources, the standing ones and those G12b left out, and the cap)."""
    resolve_counts: Counter[str] = Counter()
    for source in resolved:
        resolve_counts.update(source.counts)
    by_status: Counter[str] = Counter(
        f"{closing.day.isoformat()}:{closing.status.name.lower()}" for closing in merged.closings
    )
    return {
        "at": now.astimezone(UTC).isoformat(),
        "reads": dict(sorted(outcomes.items())),
        "healthy_share": round(share, 4),
        "blocks": {
            "blocked": len(blocks.blocked),
            "standing": len(blocks.standing),
            "left_out": len(blocks.left_out),
            "cap": blocks.cap,
        },
        "sources": len(resolved),
        "resolve": dict(sorted(resolve_counts.items())),
        "withheld": dict(merged.withheld),
        "merge": dict(merged.counts),
        "published": dict(sorted(by_status.items())),
        "opens": len(merged.opens),
        "breakers": list[JSONValue](merged.breakers),
        "fast_vanishes": len(merged.fast_vanishes),
        "held_vanishes": sum(not vanish.reworded for vanish in merged.held_vanishes),
        "edition": edition,
        "gate": report.to_json(),
    }

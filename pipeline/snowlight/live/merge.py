"""Merge: one status per school and day from every source's rows (pure, spec 7.5).

The input is every resolved row (:class:`~snowlight.live.resolve.Resolved`) and
which sources are held (G13: a source's rows stand only while its last good read
is recent). For each school and local day:

1. **The latest posted row wins**, so a delay upgraded to a closure becomes
   closed. A row wins only when it was surely posted after every row that says
   something else: a row first seen after the newest row's interval began (after
   its ``lo``, or its row stamp) may have been posted after it, so the two are
   read as posted at the same time. Among those, two different statuses are both
   withheld (``CONFLICT``); a school's own status beats its district's only when
   they were first seen at the very same time (a real tie, as when one list holds
   both), never when their intervals merely overlap.
   A row dated by the weekday or date its words name (its posting time unknown) may have been
   posted before every other row: when it is the newest, every row of the school and
   day is read as posted at the same time as it.
   A state board that says a late start or an early dismissal and does not say how long it is
   (South Carolina gives no time, Alabama a time on the clock) says nothing against a list that
   gives a time: the one a present row of a held list states for the same status stands, as
   long as nothing else was said since (:func:`_fuller_word`). "2 Hour Delay" and "Delayed
   opening at 9:30 AM" are one word, not two. In the same way the "Closed" of a board with no
   type for a day of learning at home (Alabama's:
   :attr:`~snowlight.live.resolve.Resolved.no_remote_word`) says nothing against a list that
   says the school learns from home.
   A list that changes its word is dated from its first posting, since new words may only
   re-render the old ones, so a TV list's delay raised to a closing looks as old as the delay.
   A state board's status posted in between does not stand against it when that list was read
   after the board's report was seen, and then still did not say what it says now: the list's
   word is new since (:func:`_new_since`).
   For the same reason a line that said "Open" or "Closing canceled" and then says "Closed" looks
   as old as its first word. That older word does not stand against its own line's newer one
   (:func:`_replaced`), as an older status of the line does not; another line's still does.
   Identical ones merge and keep the earliest trustworthy ``announced_at`` since
   the status last changed. (The spec compares first sightings only; two lists
   read a few minutes apart would then be ordered by when they were read.)
   The reason shown is the one reason the winning rows name, rows that name none
   left out (two different ones: none); when they name none, the one reason the
   rows of the same status since it last changed name (the school's own rows only
   after a real tie). Wherever the winning rows all name one reason, it is that one.
   The details shown (:mod:`snowlight.live.details`) are the ones the winning rows state,
   group by group: the rows that state something of a group must state the same, else the
   group is dropped; a row that states nothing of it is left out. They never come from rows
   of an earlier status, so a status taken back or replaced takes its details with it.
2. **Open and dissent.** When the latest word is an open statement (owner
   decision Q8) or a dissent (a retraction, a denial, a narrowing, a cause that is
   not weather), nothing is published (``RETRACTED``); an open statement is kept as
   an :class:`OpenSignal` for S7, which never lights the map. A row of that latest word
   that is ``CARVE_OUT`` (its own words also say closed, delayed, remote or early
   dismissal, or its open words are about someone else) darkens the same way but never
   writes or sources the open: it is kept from the latest word's other rows, and with none
   no open is kept (``CARVE_OUT``). Beside a status at
   the same time, either is a ``CONFLICT``, whatever the levels: a district's later
   word darkens a school's status it may have been posted after.
   A source that is not held contributes no status (``STALE_SOURCE``), but its
   dissents and open statements still stand against older statuses: they only darken.
   A school's own row that is present in a held source and lights no status of its
   own for the day (withheld, or dated by its posting time to another day) stands
   against its district's status when its words name another kind (``CONFLICT``):
   a school is never shown with its district's status while its own row says
   something else. A board's row, which may be weeks old, stands for its own days alone
   (:attr:`~snowlight.live.resolve.Derived.stand_days`).
3. **A vanished row is kept through its day** while its source is held, unless
   the ``vanish_retracts`` flag is on, it is superseded (another row of its listing is
   present, or was seen later than it: the source no longer says it, so it gives no
   status or open signal, only its dissents, and those not against a newer status of its own
   line), or it vanished before its day began in the school's
   zone (``VANISHED_BEFORE_DAY``: "Closed Thursday" taken down on Wednesday, or
   "Closed" for Tuesday posted Monday at 20:00 and taken down at 21:30;
   ``vanished_before_day`` sets a margin, none by default). So a delay changed to a
   closing stays the closing when the list then drops it, as a plain closing does. A row
   replaced by words that cannot be dated but say the same of a day is kept for that day
   in the same way (:mod:`snowlight.live.resolve`, "The last word"). A row gone from every
   source that carried it within an hour of first sight is logged
   (:attr:`Merged.fast_vanishes`), and so is every status lit only by vanished rows
   (:attr:`Merged.held_vanishes`; one whose listing is still on a list in new words is
   marked :attr:`HeldVanish.reworded` and counted apart), so the soak can count both for the owner's
   ``vanish_retracts`` decision.
   A source whose every good read is its whole list (a state's record,
   :attr:`~snowlight.live.resolve.Resolved.whole`) keeps no vanished row: nothing ages off
   such a list during its day, so a report gone from it was taken back, or cut to some of its
   district's schools, which then have rows of their own. One whose list holds one day's rows
   at a time (West Virginia's, :attr:`~snowlight.live.resolve.Resolved.day_by_day`) keeps none
   for a day it still has other rows of. A list that still shows a day's rows that morning
   (West Virginia's, WDEL's, WIBX's: :attr:`~snowlight.live.resolve.Resolved.holds_mornings`)
   keeps none that it was not seen to have at :data:`~snowlight.live.provenance.MORNING_KEPT` or
   later of its own day, so a closing moved to the next day at 5:30 AM, or a list cleared
   then, leaves the day dark. Once such a list has moved to the next day, its rows for this
   one are kept as a TV list's.
4. **Until further notice** (F14): a status the reader marks open-ended also covers
   the school days after its first, up to the school's local today and three
   school days in all, while its row is present and its source held. Never one of a list whose
   rows say their day (:mod:`snowlight.live.resolve`).
5. **Expiry** (G10): a day before the school's local today in any of its zones is
   dropped (``PAST_DAY``), and so is a day outside ``live.local_days``
   (``OUT_OF_WINDOW``).
6. **Breaker** (G9): a source contributing more statuses than its limit has all of
   them dropped (``BREAKER``), and is named in :attr:`Merged.breakers`.
7. **The admin outranks every list** (accounts spec C, :func:`with_overrides`): a
   status the site's admin set by hand (:class:`AdminStatus`, from
   :mod:`snowlight.live.overrides`) replaces whatever the lists gave that school on that
   day, and an admin "open" takes the lists' status away. It runs after the merge, so
   no list row, open statement or dissent can outvote it.

The output is the published :class:`~snowlight.schemas.live.Closing` rows, the
open signals, one private provenance line per published status and the counts.
Every choice is made in a fixed order (by source id and row key), so the output
does not depend on the order of its input.
"""

from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Final, Literal
from zoneinfo import ZoneInfo

from snowlight.live.details import agreed
from snowlight.live.guards import Rules, Withheld, breaker_limit
from snowlight.live.ledger import FLAP
from snowlight.live.provenance import MORNING_KEPT, SourceType, provenance_line
from snowlight.live.resolve import DayClaim, LiveDirectory, Resolved, RowResult
from snowlight.output import JSONValue
from snowlight.schemas.live import Closing, local_days
from snowlight.schemas.scalars import MAX_MINUTES_AGO, MAX_SHIFT_MINUTES, MINUTES_PER_DAY
from snowlight.schemas.vocab import REASON_BY_LABEL, SHIFTED, STATUS_BY_KIND, Status

UNBOUNDED: Final = datetime.min.replace(tzinfo=UTC)
"""The earliest posting time of a row whose posting time is unknown: before every other."""

type Verdict = Literal["claim", "open", "dissent", "stand"]
type Listings = Mapping[bytes, Sequence[RowResult]]
"""Every row of each listing (a source's name, section and places), by the ledger's ``ident``."""
NAMED: Final = frozenset(STATUS_BY_KIND) | {"open"}
"""The kinds a row's words may name (:attr:`~snowlight.live.resolve.Derived.kinds`) that say
plainly which status they give, or that none is."""
SATURDAY: Final = 5


@dataclass(frozen=True, slots=True)
class Item:
    """What one row says of one school: a status or an open statement for a day, or a dissent."""

    verdict: Verdict
    school: int
    nces_id: str
    day: date | None
    """``None`` only for a dissent that stands against every day."""
    claim: DayClaim | None
    level: str
    source_id: str
    result: RowResult

    @property
    def posted_hi(self) -> datetime:
        return self.result.row.hi

    @property
    def posted_lo(self) -> datetime:
        """The earliest the row can have been posted: its row stamp when that dated it, else
        the read before it that lacked it (its first sighting when neither is known). A row
        dated by the weekday or date its words name
        (:attr:`~snowlight.live.resolve.Derived.dated_by`) can have been posted at any time
        before: :data:`UNBOUNDED`."""
        row = self.result.row
        if self.result.derived.dated_by:
            return UNBOUNDED
        stamp = row.row_stamp
        if stamp is not None and self.result.derived.announced_at == stamp:
            return stamp
        return row.lo or row.hi

    def key(self) -> tuple[object, ...]:
        """What two items must share to say the same thing."""
        if self.claim is None:
            return (self.verdict,)
        return (self.verdict, self.claim.kind, self.claim.shift_minutes, self.claim.clock_minute)


@dataclass(frozen=True, slots=True)
class OpenSignal:
    """A school's explicit word that it runs as normal on a day (owner Q8, for S7).

    It never lights the map.
    """

    school: int
    nces_id: str
    day: date
    at: datetime
    """When the statement was first seen."""
    source_id: str
    source_type: str | None
    confidence: float | None

    def to_public_json(self) -> dict[str, JSONValue]:
        """The shape published for S7: the school, day, time and confidence only.

        Source names and source types are never published (spec D11, section 12).
        """
        return {
            "school": self.school,
            "day": self.day.isoformat(),
            "kind": "open",
            "at": self.at.astimezone(UTC).isoformat(),
            "confidence": self.confidence,
        }

    def to_private_json(self) -> dict[str, JSONValue]:
        """The private provenance shape: the public one plus where it came from."""
        return {
            **self.to_public_json(),
            "nces_id": self.nces_id,
            "source_id": self.source_id,
            "source_type": self.source_type,
        }


@dataclass(frozen=True, slots=True)
class FastVanish:
    """A status every source took down within the fast-vanish time of first showing it."""

    school: int
    day: date
    sources: tuple[str, ...]
    first_seen: datetime
    gone_at: datetime


@dataclass(frozen=True, slots=True)
class HeldVanish:
    """A status lit only by rows their sources took down or reworded (kept through its day)."""

    school: int
    day: date
    sources: tuple[str, ...]
    gone_at: datetime
    """When the last of them vanished (or was reworded)."""
    reworded: bool = False
    """Whether a source still lists it, in new words that repeat it: nothing vanished, so it
    says nothing of ``vanish_retracts``. Only the emergency stop's release takes it as gone."""


@dataclass(frozen=True, slots=True)
class Merged:
    """One merge's result."""

    closings: tuple[Closing, ...]
    opens: tuple[OpenSignal, ...]
    provenance: tuple[dict[str, JSONValue], ...]
    withheld: Mapping[str, int]
    breakers: tuple[str, ...]
    fast_vanishes: tuple[FastVanish, ...]
    held_vanishes: tuple[HeldVanish, ...] = ()
    counts: Mapping[str, int] = field(default_factory=dict)


def school_today(zones: Sequence[str], moment: datetime) -> date:
    """The latest local date of ``moment`` over a school's zones (a day passed anywhere is past)."""
    return max(moment.astimezone(ZoneInfo(zone)).date() for zone in zones)


def _items(result: RowResult) -> list[Item]:
    derived = result.derived
    source = result.row.source_id
    found: list[Item] = []
    for target in derived.targets:
        for claim in derived.claims:
            found.append(
                Item(
                    "claim",
                    target.index,
                    target.nces_id,
                    claim.day,
                    claim,
                    target.level,
                    source,
                    result,
                )
            )
        for day in derived.opens:
            found.append(
                Item("open", target.index, target.nces_id, day, None, target.level, source, result)
            )
    if derived.dissent is not None:
        against: Iterable[date | None] = derived.dissent or (None,)
        for target in derived.voters:
            for when in against:
                found.append(
                    Item(
                        "dissent",
                        target.index,
                        target.nces_id,
                        when,
                        None,
                        target.level,
                        source,
                        result,
                    )
                )
    return found


def _ufn_days(first: date, today: date, most: int) -> list[date]:
    """The school days after ``first`` up to ``today`` that an open-ended status covers."""
    days: list[date] = []
    day = first + timedelta(days=1)
    while day <= today and len(days) < most - 1:
        if day.weekday() < SATURDAY:
            days.append(day)
        day += timedelta(days=1)
    return days


def day_start(day: date, zones: Sequence[str]) -> datetime:
    """When ``day`` begins for a school: its latest local midnight over the school's zones."""
    return max(datetime.combine(day, time(0), ZoneInfo(zone)) for zone in zones).astimezone(UTC)


def merge(  # noqa: PLR0912, PLR0915 - the steps of the module, in order
    resolved: Iterable[Resolved],
    *,
    held: Mapping[str, bool],
    directory: LiveDirectory,
    generated_at: datetime,
    rules: Rules | None = None,
) -> Merged:
    """Merge every source's rows into one status per school and day (see the module)."""
    rules = rules or Rules()
    withheld: Counter[str] = Counter()
    counts: Counter[str] = Counter()
    items: list[Item] = []
    standing: dict[int, list[Item]] = defaultdict(list)
    listings: dict[bytes, list[RowResult]] = defaultdict(list)
    no_remote: set[str] = set()  # the sources whose "Closed" may be a day of learning at home
    for source in resolved:
        listed = _listed_days(source)
        if source.no_remote_word:
            no_remote.add(source.source_id)
        for result in source.rows:
            listings[result.row.ident].append(result)
            if result.present and not result.superseded and held.get(source.source_id, False):
                stand_days: Iterable[date | None] = result.derived.stand_days or (None,)
                for target in result.derived.stands:
                    standing[target.index].extend(
                        Item(
                            "stand",
                            target.index,
                            target.nces_id,
                            when,
                            None,
                            target.level,
                            source.source_id,
                            result,
                        )
                        for when in stand_days
                    )
            for item in _items(result):
                if item.verdict == "dissent":
                    items.append(item)  # a dissent only darkens: it stands, held or not
                elif result.superseded:
                    withheld[Withheld.SUPERSEDED.value] += 1
                    if item.verdict == "open":
                        items.append(replace(item, verdict="dissent"))
                elif not held.get(source.source_id, False):
                    withheld[Withheld.STALE_SOURCE.value] += 1
                    if item.verdict == "open":
                        items.append(replace(item, verdict="dissent"))
                elif not result.present and (
                    rules.vanish_retracts
                    or source.whole
                    or item.day in listed
                    or (source.holds_mornings and _gone_by_morning(item, directory))
                ):
                    withheld["vanished"] += 1
                else:
                    items.append(item)

    # ufn: extend open-ended statuses over the school days since, while present and held
    first_day, last_day = local_days(generated_at)
    extended: list[Item] = []
    for item in items:
        claim = item.claim
        if claim is None or not claim.ufn or not item.result.present or item.day is None:
            continue
        zones = directory.schools[item.nces_id].zones
        today = school_today(zones, generated_at)
        for day in _ufn_days(item.day, today, rules.ufn_school_days):
            extended.append(
                Item(
                    "claim",
                    item.school,
                    item.nces_id,
                    day,
                    claim,
                    item.level,
                    item.source_id,
                    item.result,
                )
            )
    items.extend(extended)
    counts["ufn_days"] = len(extended)

    # drop the days that are past or outside the window (G10)
    kept: list[Item] = []
    for item in items:
        if item.day is None or item.verdict == "dissent":
            kept.append(item)
            continue
        zones = directory.schools[item.nces_id].zones
        absent = item.result.row.absent_since
        if item.day < school_today(zones, generated_at):
            withheld[Withheld.PAST_DAY.value] += 1
        elif not first_day <= item.day <= last_day:
            withheld[Withheld.OUT_OF_WINDOW.value] += 1
        elif (
            not item.result.present
            and absent is not None
            and absent <= day_start(item.day, zones) - rules.vanished_before_day
        ):
            withheld[Withheld.VANISHED_BEFORE_DAY.value] += 1
        else:
            kept.append(item)

    # the breaker (G9)
    per_source = Counter(item.source_id for item in kept if item.verdict == "claim")
    breakers = sorted(
        source for source, number in per_source.items() if number > breaker_limit(source, rules)
    )
    if breakers:
        tripped = set(breakers)
        withheld[Withheld.BREAKER.value] += sum(per_source[source] for source in breakers)
        kept = [item for item in kept if item.source_id not in tripped or item.verdict == "dissent"]

    # group per school and day; a dissent for every day joins each of its school's days
    groups: dict[tuple[int, date], list[Item]] = defaultdict(list)
    every_day: dict[int, list[Item]] = defaultdict(list)
    for item in kept:
        if item.day is None:
            every_day[item.school].append(item)
        else:
            groups[(item.school, item.day)].append(item)
    for (school, _day), group in groups.items():
        group.extend(every_day.get(school, ()))

    closings: list[Closing] = []
    opens: list[OpenSignal] = []
    provenance: list[dict[str, JSONValue]] = []
    vanishes: list[FastVanish] = []
    kept_vanished: list[HeldVanish] = []
    for (school, day), group in sorted(groups.items()):
        claims = [item for item in group if item.verdict == "claim"]
        vanish = _fast_vanish(school, day, claims, rules)
        if vanish is not None:
            vanishes.append(vanish)
        latest = max(item.posted_hi for item in group)
        newest = [item for item in group if item.posted_hi == latest]
        since = min(item.posted_lo for item in newest)
        top = [
            item
            for item in group
            if item.posted_hi == latest
            or (item.posted_hi > since and not _said_before(item, newest, listings))
        ]
        top = [item for item in top if not _replaced(item, top, group, listings)]
        verdicts = {item.verdict for item in top}
        if "claim" in verdicts and len(verdicts) > 1:
            withheld[Withheld.CONFLICT.value] += 1
            continue
        if "dissent" in verdicts:
            if claims:
                withheld[Withheld.RETRACTED.value] += 1
            continue
        if verdicts == {"open"}:
            # a row whose own words also say closed, delayed, remote or early dismissal, or
            # whose open words are about others, darkens as any open does (CARVE_OUT), but
            # never writes or sources the open: only the other rows of the moment can
            clean = [item for item in top if item.result.derived.withheld is not Withheld.CARVE_OUT]
            if not clean:
                withheld[Withheld.CARVE_OUT.value] += 1
                if claims:
                    withheld[Withheld.RETRACTED.value] += 1
                continue
            first = min(clean, key=_order)
            confidences = [c for item in clean if (c := item.result.derived.confidence) is not None]
            opens.append(
                OpenSignal(
                    school=school,
                    nces_id=first.nces_id,
                    day=day,
                    at=max(item.posted_hi for item in clean),
                    source_id=first.source_id,
                    source_type=first.result.derived.source_type,
                    confidence=min(confidences, default=None),
                )
            )
            if claims:
                withheld[Withheld.RETRACTED.value] += 1
            continue
        school_level = [item for item in top if item.level == "school"]
        narrowed = (
            len({item.key() for item in top}) > 1
            and bool(school_level)
            and len({item.posted_hi for item in top}) == 1
        )
        if narrowed:
            top = school_level  # a real tie: one list holds both, and the school's own row wins
        top, said = _fuller_word(top, group, no_remote)
        if len({item.key() for item in top}) > 1:
            withheld[Withheld.CONFLICT.value] += 1
            continue
        stands = [one for one in standing.get(school, ()) if one.day in (None, day)]
        if _school_row_stands(top, said, stands):
            withheld[Withheld.CONFLICT.value] += 1
            counts["school_row_stands"] += 1
            continue
        winner = min(top, key=_order)
        closing, announced_by = _closing(
            school,
            day,
            winner=winner,
            top=top,
            group=said,
            narrowed=narrowed,
            generated_at=generated_at,
        )
        closings.append(closing)
        provenance.append(_provenance(closing, winner, top, announced_by, generated_at))
        if not any(item.result.present for item in top):
            results = [item.result for item in top]
            gone = [at for r in results if (at := r.gone_at or r.row.absent_since) is not None]
            kept_vanished.append(
                HeldVanish(
                    school=school,
                    day=day,
                    sources=tuple(sorted({item.source_id for item in top})),
                    gone_at=max(gone, default=latest),
                    reworded=any(r.last_word is not None and r.gone_at is None for r in results),
                )
            )
    counts["closings"] = len(closings)
    counts["opens"] = len(opens)
    counts["held_reworded"] = sum(vanish.reworded for vanish in kept_vanished)
    counts["held_vanishes"] = len(kept_vanished) - counts["held_reworded"]
    return Merged(
        closings=tuple(closings),
        opens=tuple(opens),
        provenance=tuple(provenance),
        withheld=dict(sorted(withheld.items())),
        breakers=tuple(breakers),
        fast_vanishes=tuple(vanishes),
        held_vanishes=tuple(kept_vanished),
        counts=dict(sorted(counts.items())),
    )


def _listed_days(source: Resolved) -> frozenset[date]:
    """The days a list that holds one day's rows at a time still has rows for."""
    if not source.day_by_day:
        return frozenset()
    return frozenset(
        claim.day for result in source.rows if result.present for claim in result.derived.claims
    )


def _gone_by_morning(item: Item, directory: LiveDirectory) -> bool:
    """Whether a row was not seen on its list at :data:`MORNING_KEPT` or later of the day it is
    for, in its school's zones. It asks when the row was last there and not when it was found
    gone: a list with no read between may have dropped it at any time since."""
    if item.day is None:
        return False
    row = (item.result.last_word or item.result.row).last_seen
    zones = directory.schools[item.nces_id].zones
    return any(row < datetime.combine(item.day, MORNING_KEPT, ZoneInfo(zone)) for zone in zones)


def _said_before(board: Item, newest: Sequence[Item], listings: Listings) -> bool:
    """Whether ``board`` is a state board's status that every one of the ``newest`` rows is a
    later word than, although their dating may reach back before it: each gives another kind of
    status, which its list did not say yet at a read made since the board's row was first seen
    (:func:`_new_since`)."""
    if board.claim is None or not _of_board(board):
        return False
    for item in newest:
        claim = item.claim
        if claim is None or claim.kind == board.claim.kind or _of_board(item):
            return False
        new = _new_since(item.result, claim, listings[item.result.row.ident])
        if new is None or new < board.posted_hi:
            return False
    return True


def _replaced(old: Item, top: Sequence[Item], group: Sequence[Item], listings: Listings) -> bool:
    """Whether ``old`` is an open statement or a dissent its own line has replaced: the list
    says it no more, and one of the ``top`` statuses is a later word of the same line. One first
    seen before the line last said it was open, or at that read, is none (an old copy of the list
    that comes back keeps its first sighting), and nor is one whose posting time is not known, or
    whose own stamp is older than ``old``."""
    if old.verdict != "dissent" or not old.result.superseded:
        return False
    return any(
        item.verdict == "claim"
        and item.result.row.ident == old.result.row.ident
        and all(
            item.posted_hi > said.result.row.last_seen
            for said in group
            if said.verdict in {"open", "dissent"} and said.result.row.ident == old.result.row.ident
        )
        and _put_up_since(item, old)
        and not _said_lately(item, old, listings[item.result.row.ident])
        for item in top
    )


def _said_lately(item: Item, old: Item, listing: Sequence[RowResult]) -> bool:
    """Whether the line gave ``item``'s status in other words before it last said ``old``, less
    than FLAP before ``item``: ``item`` may be an old copy's, as the same words back would be."""
    claim, first = item.claim, item.result.row.hi
    return claim is not None and any(
        other.row.key != item.result.row.key
        and other.row.hi <= old.result.row.last_seen
        and first - other.row.last_seen < FLAP
        and _says(other, claim)
        for other in listing
    )


def _put_up_since(item: Item, old: Item) -> bool:
    """Whether a row first seen after ``old`` of its line may stand for newer words: its stamp,
    if it has one, is not before ``old``'s, and when that did not date it a read before it
    lacked it."""
    row, before = item.result.row, old.result.row
    if row.row_stamp is not None and row.row_stamp < (before.row_stamp or before.hi):
        return False
    return row.lo is not None or (
        row.row_stamp is not None and item.result.derived.announced_at == row.row_stamp
    )


def _of_board(item: Item) -> bool:
    return item.result.derived.source_type == SourceType.STATE_BOARD


def _new_since(result: RowResult, claim: DayClaim, listing: Sequence[RowResult]) -> datetime | None:
    """The last read of a row's list, before the row, at which its listing stood in words of
    another status, so that ``claim`` was put up after it; ``None`` when that is not known.

    ``listing`` holds every row the ledger has of the listing. The words before it are the rows
    last seen last before it. Where they already named the claim's kind for its day (or for a
    day not known), it only re-words them, and the question goes to the words before those.
    Words of which nothing is known (an older version's, or unsure ones) answer nothing.
    """
    first = result.row.hi
    while True:
        before = [other for other in listing if other.row.last_seen < first]
        if not before:
            return None
        seen = max(other.row.last_seen for other in before)
        words = [other for other in before if other.row.last_seen == seen]
        if any(not other.derived.kinds or set(other.derived.kinds) - NAMED for other in words):
            return None
        same = [other for other in words if _says(other, claim)]
        if not same:
            return seen
        first = min(other.row.hi for other in same)


def _says(result: RowResult, claim: DayClaim) -> bool:
    """Whether a row's words may give ``claim``'s kind of status for its day."""
    derived = result.derived
    if claim.kind not in derived.kinds:
        return False
    return not derived.claims or (claim.day, claim.kind) in {
        (said.day, said.kind) for said in derived.claims
    }


def _kind(item: Item) -> str:
    """An item's kind of status, empty for an open statement or a dissent."""
    return "" if item.claim is None else item.claim.kind


def _timed(item: Item) -> bool:
    """Whether an item's status says how much later or earlier, or at what time."""
    claim = item.claim
    return claim is not None and (claim.shift_minutes is not None or claim.clock_minute is not None)


def _loose_board(item: Item) -> bool:
    """Whether an item is a state board's late start or early dismissal that does not say how
    much later or earlier: with no time at all, or only one on the clock."""
    return (
        item.claim is not None
        and STATUS_BY_KIND[item.claim.kind] in SHIFTED
        and item.claim.shift_minutes is None
        and item.result.derived.source_type == SourceType.STATE_BOARD
    )


def _fuller_word(
    top: list[Item], group: list[Item], no_remote: AbstractSet[str]
) -> tuple[list[Item], list[Item]]:
    """``top`` and ``group`` without a state board's word that another list says in full; else
    both as they were (:func:`_without`). Two words of a board leave something out: a late start
    or an early dismissal of no stated length, where another list gives the time of the same
    status, and the "Closed" of a board with no type for a day of learning at home
    (``no_remote``: those sources), where another list says the school learns from home."""
    kinds = {item.claim.kind for item in top if item.claim is not None}
    if len(kinds) == 1:
        top, group = _without(top, group, _loose_board, kinds, _timed)
    return _without(
        top,
        group,
        lambda item: item.source_id in no_remote and _kind(item) == "closed",
        {"remote"},
        lambda item: _kind(item) == "remote",
    )


def _without(
    top: list[Item],
    group: list[Item],
    loose: Callable[[Item], bool],
    kinds: AbstractSet[str],
    full: Callable[[Item], bool],
) -> tuple[list[Item], list[Item]]:
    """``top`` and ``group`` without a board's ``loose`` words, where another list's word of
    one of the ``kinds`` says in ``full`` what they leave out; else both as they were.

    The other list's rows are those at the top beside the board's, or, with the board's alone
    there (it reported later), its latest full rows that are still on it, read as :func:`merge`
    reads any latest word (the rows posted at the same time with them). They must be the last
    word but the board's: a row of another status, an open statement or a dissent that may have
    been posted after them leaves the board's own word.
    """
    if not any(loose(item) for item in top):
        return top, group
    others = [item for item in group if not loose(item)]
    beside = [item for item in top if not loose(item)]
    if beside:
        return (beside, others) if {_kind(item) for item in beside} <= kinds else (top, group)
    listed = [item for item in others if full(item) and item.result.present]
    if not listed:
        return top, group
    latest = max(item.posted_hi for item in listed)
    since = min(item.posted_lo for item in listed if item.posted_hi == latest)
    said = [item for item in others if item.posted_hi == latest or item.posted_hi > since]
    if len({item.key() for item in said}) > 1 or not {_kind(item) for item in said} <= kinds:
        return top, group
    return said, others


def _school_row_stands(top: Sequence[Item], group: Sequence[Item], stands: Sequence[Item]) -> bool:
    """Whether a school's own present row stands against the district status ``top`` holds:
    it gives no status of its own for the day and its words name another kind."""
    if not stands or any(item.level != "district" for item in top):
        return False
    kinds = {item.claim.kind for item in top if item.claim is not None}
    here = {(item.source_id, item.result.row.key) for item in group}
    for stand in stands:
        if (stand.source_id, stand.result.row.key) in here:
            continue  # the row speaks for this day itself
        if set(stand.result.derived.kinds) - {"dissent"} - kinds:
            return True
    return False


def _order(item: Item) -> tuple[str, bytes]:
    """The fixed order every choice among equals follows."""
    return (item.source_id, item.result.row.key)


def _fast_vanish(school: int, day: date, claims: Sequence[Item], rules: Rules) -> FastVanish | None:
    if not claims or any(item.result.present for item in claims):
        return None
    gone = [item.result.gone_at for item in claims]
    if any(at is None for at in gone):
        return None
    first = min(item.posted_hi for item in claims)
    last_gone = max(at for at in gone if at is not None)
    quick = all(
        at is not None and at - item.posted_hi <= rules.fast_vanish
        for item, at in zip(claims, gone, strict=True)
    )
    if not quick:
        return None
    sources = tuple(sorted({item.source_id for item in claims}))
    return FastVanish(school=school, day=day, sources=sources, first_seen=first, gone_at=last_gone)


def _closing(  # noqa: PLR0913 - the school-day, its winners and its group
    school: int,
    day: date,
    *,
    winner: Item,
    top: Sequence[Item],
    group: Sequence[Item],
    narrowed: bool,
    generated_at: datetime,
) -> tuple[Closing, Item | None]:
    """The published status, and the row whose announcement it shows (if any).

    ``narrowed`` says a real tie cut ``top`` to the school's own rows (see :func:`merge`).
    """
    claim = winner.claim
    if claim is None:
        raise ValueError("a published status comes from a claim")
    status = STATUS_BY_KIND[claim.kind]
    shift = (
        claim.shift_minutes
        if claim.shift_minutes and claim.shift_minutes <= MAX_SHIFT_MINUTES
        else None
    )
    clock = (
        claim.clock_minute
        if claim.clock_minute is not None and 0 <= claim.clock_minute < MINUTES_PER_DAY
        else None
    )
    # The earliest trustworthy announcement since the status last changed.
    same = winner.key()
    changed = [item.posted_hi for item in group if item.key() != same]
    since = max(changed, default=None)
    # The reason: the one the winning rows name (rows that name none left out), or with none
    # named there, the one the same-status rows since the change name.
    reasons = {item.claim.reason for item in top if item.claim is not None} - {None}
    if not reasons:
        reasons = {
            item.claim.reason
            for item in group
            if item.claim is not None
            and item.key() == same
            and (since is None or item.posted_hi > since)
            and (not narrowed or item.level == "school")
        } - {None}
    label = reasons.pop() if len(reasons) == 1 else None
    announced = [
        (at, _order(item), item)
        for item in group
        if item.key() == same
        and (since is None or item.posted_hi > since)
        and (at := item.result.derived.announced_at) is not None
        and at <= generated_at
        and generated_at - at <= timedelta(minutes=MAX_MINUTES_AGO)
    ]
    earliest = min(announced, key=lambda found: found[:2]) if announced else None
    # The details: what the winning rows state, group by group, where they agree.
    details = agreed(item.result.derived.details for item in top)
    closing = Closing(
        school=school,
        day=day,
        status=status,
        announced_at=None if earliest is None else earliest[0].astimezone(UTC),
        reason=None if label is None else REASON_BY_LABEL[label],
        shift_minutes=shift,
        clock_minute=clock,
        details=details,
    )
    return closing, None if earliest is None else earliest[2]


def _iso(moment: datetime | None) -> str | None:
    return None if moment is None else moment.astimezone(UTC).isoformat()


def _provenance(
    closing: Closing,
    winner: Item,
    top: Sequence[Item],
    announced_by: Item | None,
    generated_at: datetime,
) -> dict[str, JSONValue]:
    row = winner.result.row
    derived = winner.result.derived
    contributing: list[JSONValue] = [
        [item.source_id, item.result.derived.source_type, item.result.row.key.hex()]
        for item in sorted(top, key=_order)
    ]
    return provenance_line(
        {
            "nces_id": winner.nces_id,
            "school": closing.school,
            "day": closing.day.isoformat(),
            "status": int(closing.status),
            "reason": None if closing.reason is None else int(closing.reason),
            "source_type": derived.source_type,
            "source_id": winner.source_id,
            "row_key": row.key.hex(),
            "lo": _iso(row.lo),
            "hi": _iso(row.hi),
            "row_stamp": _iso(row.row_stamp),
            "f5_confidence": derived.confidence,
            "f5_notes": list(derived.notes),
            "match_reason": derived.match_reason,
            "match_level": derived.match_level,
            "target_level": winner.level,
            "match_confidence": derived.match_confidence,
            "derived_version": winner.result.version,
            "generated_at": _iso(generated_at),
            "present": winner.result.present,
            "contributing": contributing,
            "announced_by": None if announced_by is None else announced_by.result.row.key.hex(),
            "sources": len({item.source_id for item in top}),
        }
    )


ADMIN_SOURCE: Final = "snowlight-admin"
"""The source id of every status the admin set (provenance only; never published)."""
ADMIN_TYPE: Final = SourceType.ADMIN.value
ADMIN_VERSION: Final = "admin-1"


@dataclass(frozen=True, slots=True)
class AdminStatus:
    """A status the site's admin set by hand for one school on one local day.

    ``status`` ``None`` is "open": the school runs as normal that day, whatever a list says.
    """

    school: int
    nces_id: str
    day: date
    status: Status | None
    shift_minutes: int | None
    clock_minute: int | None
    set_at: datetime
    """When the admin set it: the "Posted" time."""
    level: Literal["school", "district"]
    """Whether it was set for the school itself or for its whole district."""
    key: str
    """The override's own id (a digest of its scope, target and time; no words)."""

    def __post_init__(self) -> None:
        if self.status not in SHIFTED and (
            self.shift_minutes is not None or self.clock_minute is not None
        ):
            raise ValueError("only a delay or an early dismissal has times")


def with_overrides(merged: Merged, admin: Sequence[AdminStatus], generated_at: datetime) -> Merged:
    """``merged`` with the admin's statuses on top (rule 7): each replaces the lists'
    status and open statement for its school and day; an admin "open" leaves no status and
    stands as an open statement. Two admin statuses for one school and day: the school's
    own beats its district's, then the later one wins.

    Raises:
        ValueError: an admin status was set after ``generated_at``.
    """
    chosen: dict[tuple[int, date], AdminStatus] = {}
    for status in sorted(
        admin, key=lambda found: (found.level == "school", found.set_at, found.key)
    ):
        if status.set_at > generated_at:
            raise ValueError("an admin status was set after the file's generated_at")
        chosen[(status.school, status.day)] = status
    if not chosen:
        return merged
    kept = [
        (closing, line)
        for closing, line in zip(merged.closings, merged.provenance, strict=True)
        if (closing.school, closing.day) not in chosen
    ]
    replaced = len(merged.closings) - len(kept)
    opens = [signal for signal in merged.opens if (signal.school, signal.day) not in chosen]
    for (school, day), status in sorted(chosen.items()):
        if status.status is None:
            opens.append(
                OpenSignal(
                    school=school,
                    nces_id=status.nces_id,
                    day=day,
                    at=status.set_at,
                    source_id=ADMIN_SOURCE,
                    source_type=ADMIN_TYPE,
                    confidence=1.0,
                )
            )
            continue
        closing = Closing(
            school=school,
            day=day,
            status=status.status,
            announced_at=status.set_at,
            reason=None,
            shift_minutes=status.shift_minutes,
            clock_minute=status.clock_minute,
            manual=True,
        )
        kept.append((closing, _admin_provenance(closing, status, generated_at)))
    kept.sort(key=lambda pair: (pair[0].school, pair[0].day))
    opens.sort(key=lambda signal: (signal.school, signal.day))
    counts = Counter(merged.counts)
    counts["admin"] = sum(1 for status in chosen.values() if status.status is not None)
    counts["admin_open"] = len(chosen) - counts["admin"]
    counts["overridden"] = replaced
    counts["closings"] = len(kept)
    counts["opens"] = len(opens)
    return replace(
        merged,
        closings=tuple(closing for closing, _ in kept),
        opens=tuple(opens),
        provenance=tuple(line for _, line in kept),
        counts=dict(counts),
    )


def _admin_provenance(
    closing: Closing, status: AdminStatus, generated_at: datetime
) -> dict[str, JSONValue]:
    return provenance_line(
        {
            "nces_id": status.nces_id,
            "school": closing.school,
            "day": closing.day.isoformat(),
            "status": int(closing.status),
            "reason": None,
            "source_type": ADMIN_TYPE,
            "source_id": ADMIN_SOURCE,
            "row_key": status.key,
            "lo": None,
            "hi": _iso(status.set_at),
            "row_stamp": None,
            "f5_confidence": None,
            "f5_notes": [],
            "match_reason": ADMIN_TYPE,
            "match_level": status.level,
            "target_level": status.level,
            "match_confidence": 1.0,
            "derived_version": ADMIN_VERSION,
            "generated_at": _iso(generated_at),
            "present": True,
            "contributing": [[ADMIN_SOURCE, ADMIN_TYPE, status.key]],
            "announced_by": status.key,
            "sources": 1,
        }
    )

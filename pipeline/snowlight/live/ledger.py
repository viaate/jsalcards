"""The row ledger: when each row was first seen, and the read before it that lacked it (G1-G3).

A row's posting time is bounded by an interval ``[lo, hi]`` (spec D1): ``hi`` is
the first read that held the row and never moves while the row lives; ``lo`` is
the source's previous good read, which lacked it. The status reader is then run
across the whole interval (:mod:`snowlight.live.resolve`), so a result never
depends on when inside it the row went up. The fetch time is never the posted time.

A row is known by a key: an HMAC-SHA256, under the ledger's own secret, of its
source, its normalized name, section, stated places, status words and row date
(:func:`row_key`).
The secret lives only in the ledger file (the private state store), so a key cannot
be reversed by hashing guessed names and statuses. The row date is a board's row-date
field or, on any other list, the row-scoped stamp's text (``updated_scope == "row"``); a
page-scoped stamp, HTTP Last-Modified and the fetch time are never part of a key or a date
(D2), so a page whose stamp changes on every read keeps its keys. A row's identity
(:func:`row_ident`) is the same without the status words and row date: the listing
the row is about. On a list whose rows say which day they are for
(:data:`~snowlight.live.provenance.BOARD_ROW_DATES`) that day is part of the identity: a
district's row for Wednesday is not its row for Tuesday in new words. Two rows of one read
with the same key are kept once and counted (``duplicate_keys``).

Rules (spec 7.2):

* a good read (``ok``, ``not_modified``, ``empty``) refreshes the rows it holds and
  dates the new ones: ``lo`` is the previous good read when it is at most
  ``longest`` before, else unknown (a cold start, D3);
* a new key whose listing (identity) is already known in the source, under a key
  now absent, is that key's **successor** (the listing's words changed: an upgrade,
  a retraction, or a re-render); it keeps the predecessor's key (``pred``), so the
  resolver can tell a change of meaning from a re-render (and may then leave the
  successor undated, :meth:`Ledger.reword`). When
  two absent keys of the listing tie as the latest, the predecessor is not known and
  the successor's ``lo`` is unknown. A row moved to another heading is a new listing;
  in the same words, less than 3 hours after its old heading held it, it is the
  successor of the row there (known within one process, which has read both);
* a churn read leaves the new keys' ``lo`` unknown. Churn is counted on listings (at
  least half the listings new and at least half the previous listings gone, from at
  least 5: every new key) and on keys (the same shares of keys, F3: every new key
  that is not a successor). A successor in a key-churn read keeps its interval, and
  the resolver leaves it undated unless its words changed what the listing says or
  its reading does not depend on when it was posted (:mod:`snowlight.live.resolve`):
  a storm morning's batch of upgrades lights, a list re-worded overnight does not;
* a key absent for less than 3 hours keeps its first sighting (a flap). Absent for 3
  hours or more, a later sighting is a new appearance (T1f): with the source's last
  read as ``lo`` when a read lacking it showed something new (the list was live
  while the key was away), else with ``lo`` unknown when its first sighting was on
  an earlier local day than its return in any US zone. A key back the same day
  after a spell of empty or old reads keeps its first sighting, so a list restored
  after a glitch is never dated as new (F1);
* a list back after a **quiet spell** (at least ``QUIET``, 36 hours, of good reads that were
  all empty, none judged from old rows still on the page and none more than ``longest`` after
  the one before) is live when it shows a listing the ledger has no key of, gone ones
  included: an old copy holds only listings it had. A row that only moved to another heading
  is no such listing, nor is one that says it is a test (:func:`_tries_out`). Every key such a
  read adds is then dated as new from the last good read, back or in new words, with no
  predecessor, and so is what the list has shown since the spell ended, from the last empty
  read, when the listing comes within ``SAME_STORM`` (6 hours) of that read: a row that gets a
  new key at that very read (new words, another heading) from the last empty read too, and
  the keys a churn read added not at all, since they may be an old copy's under new names.
  While every listing is known the rows stay
  held, as after one quiet night. So they do, for good, when the read that ends the spell is
  an old list put back, with a new row on it or not (:func:`_put_back`): the last list before
  the spell (at least ``OLD_LIST``, 3 keys, all of them and no other known listing) with fewer
  listings never seen than that, or nearly the last list or the fullest of its last days; when a
  later read makes what is back that whole last list, at least half of it at that read, since a
  page cut short showed the rest before (:func:`_back_whole`); and when a
  row says itself that it is old, its words naming a day over for two days or more and none near
  the read (:func:`_says_it_is_old`): the bare rows beside it are of the same list. A
  storm that brings nearly the same list back at one read cannot be told from that and stays
  held too. Failed reads neither count nor end a spell;
* a digest of the last list of at least ``OLD_LIST`` keys before a quiet spell is kept until
  the next one, past the 14 days the keys are: when the read that ends a spell is exactly that
  list, it is an old copy, and the keys the ledger no longer holds have ``lo`` unknown and no
  ``earliest``, as the ones it holds are held;
* every key a read adds keeps ``earliest``, the earliest its words may have been on the
  list: its own first sighting, or for a key back as a new appearance (absent 3 hours or
  more, gone or not) the earliest the ledger saw it before, and for a successor (tied or
  not) the earliest the ledger saw the keys of its listing it replaced, whose words it may
  re-render. On a source with an earlier good read, a key may hold any words the source
  showed before when the ledger cannot link it to what it replaced (no predecessor, not
  seen before: a re-keyed list, a re-served old copy, part of a list moved to another
  section on a warm read without churn, whose ``lo`` is the last read), or when its ``lo``
  is unknown on a cold read (no good read within ``longest``: a new row, a successor or a
  returning key may have gone up at any time in the gap), so it keeps the earliest of that
  read and every sighting the ledger holds of the source. A key dated from the last read
  is not dated by its words, but its successors and its later returns take its
  ``earliest``. ``earliest`` is ``None`` when any sighting it
  takes is of a row written before the column (its words' age is unknown). The resolver
  dates a key by the weekday or date its words name only when that earliest sighting does
  too (:mod:`snowlight.live.resolve`); ``None`` never is;
* a read that lost half its rows or more, or every row, is partial: it refreshes
  and deletes nothing, and does not hold the source, unless the next read holds
  the same rows (the list really shrank or emptied), new ones beside them allowed (it is
  still being added to): every row of the short read before is still there, or its listing
  is in other words, and none of the rows that read dropped is back
  (:meth:`Ledger._still_short`). A page cut at another length each time loses rows of the
  read before or brings dropped ones back, so it stays partial. A new
  row whose listing that short read lacked is new or an old one under a new heading, and
  nothing tells which: where churn leaves its ``lo`` unknown it is kept as a cold start, not
  as churn, so only the weekday or date its words name can date it (from ``earliest``); it is
  kept as churn while rows are held since a quiet spell, so no later row dates it with them;
* a ``not_modified`` read without its rows confirms the last good read: it refreshes
  the rows present and the hold, and changes no presence;
* a list read at **another address** than its last good read was starts anew, whatever the
  old address showed: the new file or page may have held its rows for weeks. On the first good
  read there, every key the old address was not showing at its last read has ``lo`` unknown,
  no predecessor and no ``earliest``, so nothing dates it but its own row stamp or the day its
  list says it is for; the rows both show keep theirs. From the next read on it is dated as
  any list. The ledger keeps a digest of the address under its secret, never the address (some
  carry a key). A source with none kept (a ledger from before the column) is taken as read at
  the address it had, unless the caller says its list has had another (``has_moved``): then its
  last read may have been there, and this one is taken as the first at the new address;
* keys unseen for 14 days are pruned; those last seen within ``LAST_DAYS`` (3 days) before the
  source's last list showed a row go with that list, so that while the ledger knows any of a
  storm's rows, the rest of them are not taken for listings never seen;
* ``good_reads`` keeps the UTC hours each source was read well in for 14 days
  (:meth:`Ledger._note_good`), which is all the resolver asks of it.

The ledger is one SQLite file. It holds keys, times, source ids and derived codes,
never raw text (D10). It is stored to pack small (the packed state has a budget,
:mod:`snowlight.live.state`): no key is written twice (tables ``WITHOUT ROWID``), an hour is
an hour ("2027-01-05T12Z"), and the packed copy leaves out the indexes, which an open makes
again (:func:`slim`). A ledger an older code wrote is rewritten so on open, every row and read
kept, in one transaction (:func:`_rewrite`); that older code reads and writes the new form too.
"""

import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import unicodedata
from collections import Counter
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from enum import StrEnum
from pathlib import Path
from typing import Final, NamedTuple
from zoneinfo import ZoneInfo

from snowlight.listed.evidence import section_of
from snowlight.listed.located import Places, stated_places
from snowlight.live.guards import TEST_ROW, TEST_SECTION
from snowlight.live.provenance import BOARD_ROW_DATES, BOARD_ROW_DISTRICTS
from snowlight.live.weekdays import names_date, slashed
from snowlight.replays.rows import detail_of, posted_stamp, reader_text
from snowlight.sources.stations.model import RawRow

FLAP: Final = timedelta(hours=3)
PRUNE: Final = timedelta(days=14)
LONGEST: Final = timedelta(hours=36)
QUIET: Final = timedelta(hours=36)
"""How long a list must have been read as empty for what comes after to be a new storm's."""
SAME_STORM: Final = timedelta(hours=6)
"""How long after a quiet spell's last empty read a listing never seen still dates its rows."""
OLD_LIST: Final = 3
"""Rows from which a whole list back at once is the old one put back, not chance."""
NEAR_LIST: Final = 5
"""Rows two lists must share for one to be nearly the other (:func:`_nearly`)."""
NEAR_SHARE: Final = 0.8
"""The least share of either list's rows that the two then have in common."""
FEW_NEW: Final = 0.25
"""The listings never seen beside nearly an old list are fewer than this share of its rows."""
OLD_DAYS: Final = range(2, 22)
"""How many days before a read a day named by an old row is, by the date in the East."""
NEAR_DAYS: Final = range(-30, 2)
"""The same for a day that a row put up now may name: from 30 days ahead to the day before."""
LAST_DAYS: Final = timedelta(days=3)
"""How long before a list last showed a row what it held is still that storm's."""
CHURN_SHARE: Final = 0.5
CHURN_MIN_ROWS: Final = 5
PARTIAL_SHARE: Final = 0.5
SCHEMA_VERSION: Final = 4
US_ZONES: Final = (
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Phoenix",
    "America/Los_Angeles",
    "America/Anchorage",
    "Pacific/Honolulu",
)
"""The zones a return is checked in: a first sighting on an earlier date in any of them
is an earlier local day (the ledger does not know a source's schools' zones)."""


class Outcome(StrEnum):
    """How one read of a source went."""

    OK = "ok"
    NOT_MODIFIED = "not_modified"
    EMPTY = "empty"
    ERROR = "error"
    BLOCKED = "blocked"
    DEFERRED = "deferred"
    LATE = "late"
    PARTIAL = "partial"


GOOD: Final = frozenset({Outcome.OK, Outcome.NOT_MODIFIED, Outcome.EMPTY})


class Start(StrEnum):
    """How a key's ``lo`` is known."""

    WARM = "warm"
    """``lo`` is the source's previous good read."""
    COLD = "cold"
    """No previous good read of this address within ``longest``, or a row new since a short
    read (:meth:`Ledger._still_short`): ``lo`` is unknown."""
    CHURN = "churn"
    """The read re-keyed the list: ``lo`` is unknown."""
    REWORDED = "reworded"
    """A successor whose reading depends on whether it was posted at its own first sighting
    or re-renders its predecessor's posting, with nothing to tell which: ``lo`` is unknown."""


DAY_HEADING: Final = re.compile(
    r"\d|\b(?:to-?day|tonight|to-?morrow|yesterday|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|"
    r"sat(?:ur)?|sun)(?:day)?s?)\b",
    re.IGNORECASE,
)
"""A heading that may say which day its rows are for."""
HALF: Final = re.compile(r"(?<![\d/])1/2(?![\d/])")
"""A half ("1 1/2 hour delay", "1/2 day"), which would else read as January 2."""
TEST_NAME: Final = re.compile(r"\b(?:test(?:ing)?|sample|demo)\b", re.IGNORECASE)
"""A listing a station may have made up to try its list out ("Test School")."""


def norm(text: str) -> str:
    """NFKC, casefolded, whitespace collapsed, punctuation stripped at the edges."""
    folded = " ".join(unicodedata.normalize("NFKC", text).casefold().split())
    start, end = 0, len(folded)
    while start < end and _edge(folded[start]):
        start += 1
    while end > start and _edge(folded[end - 1]):
        end -= 1
    return folded[start:end]


def _edge(char: str) -> bool:
    return char == " " or unicodedata.category(char).startswith("P")


def places_text(places: Places) -> str:
    """A row's stated places in one normalized, ordered form (for its key and identity)."""
    found = {
        "|".join(norm(part or "") for part in (place.state, place.city, place.county))
        for place in places
    }
    return "\x1e".join(sorted(found))


def row_key(  # noqa: PLR0913 - the parts of a key
    secret: bytes,
    source_id: str,
    name: str,
    section: str | None,
    text: str,
    *,
    row_date: str,
    places: Places = (),
) -> bytes:
    """The key of a row: its source, name, section, places, status words and row date,
    under ``secret``.

    The status words are the reader's whole text (status and comments): a comment
    that changes changes what the row says, so it is a new row. The stated places are
    part of it: two rows of one name in different places are different rows.
    """
    parts = (
        "row",
        source_id,
        norm(name),
        norm(section or ""),
        places_text(places),
        norm(text),
        norm(row_date),
    )
    return hmac.digest(secret, "\x1f".join(parts).encode("utf-8"), "sha256")


def row_ident(  # noqa: PLR0913 - the parts of an identity
    secret: bytes,
    source_id: str,
    name: str,
    section: str | None,
    places: Places = (),
    *,
    for_day: str = "",
) -> bytes:
    """The identity of a row: its source, name, section and places, and the day it is for when
    its list says one (``for_day``), under ``secret``."""
    parts = ["ident", source_id, norm(name), norm(section or ""), places_text(places)]
    if for_day:
        parts.append(norm(for_day))
    return hmac.digest(secret, "\x1f".join(parts).encode("utf-8"), "sha256")


@dataclass(frozen=True, slots=True)
class SeenRow:
    """One row of a read, as the ledger and the resolver take it (in memory only)."""

    name: str = field(repr=False)
    text: str = field(repr=False)
    """The reader's text: the status, then the row's other status words."""
    section: str | None = field(default=None, repr=False)
    places: Places = field(default=(), repr=False)
    row_stamp: datetime | None = None
    """The row-scoped stamp (``updated_scope == "row"``), parsed; never a page's."""
    row_date: str = field(default="", repr=False)
    """The row's own date text: a board's row-date field, else its row-scoped stamp's text."""
    dated: bool = False
    """Whether :attr:`row_date` is the day the row is for
    (:data:`~snowlight.live.provenance.BOARD_ROW_DATES`), not when it was posted."""
    page_date: str = field(default="", repr=False)
    """A page-scoped or unmarked stamp's text: never a key or a date (D2), only a bound that
    keeps a self-dated row held when the page says it was last changed a week before
    (:mod:`snowlight.live.resolve`)."""
    leaid: str = ""
    """The NCES id of the district a board says the row is about
    (:data:`~snowlight.live.provenance.BOARD_ROW_DISTRICTS`): no school outside it lights."""
    one_school: bool = False
    """Whether that board says the row is for one of the district's schools, never for it all."""


def seen_row(raw: RawRow, *, variant: str, platform: str, zone: str) -> SeenRow:
    """Build a :class:`SeenRow` from an adapter's row.

    ``zone`` is the station's zone, in which a row stamp without its own zone is read.
    A page-scoped or unmarked stamp dates nothing (D2), and nor does a row stamp that
    names a date and no time; the first is kept only as :attr:`SeenRow.page_date`.
    """
    extra = raw.raw_extra
    detail = detail_of(raw.raw_name, raw.raw_status, extra)
    stamp: datetime | None = None
    row_date = ""
    page_date = ""
    if extra.get("updated_scope") != "row" and raw.raw_updated_text:
        page_date = raw.raw_updated_text
    if extra.get("updated_scope") == "row" and raw.raw_updated_text:
        row_date = raw.raw_updated_text
        named = extra.get("updated_zone")
        posted = posted_stamp(
            raw.raw_updated_text, raw.fetched_at, zone, named if isinstance(named, str) else None
        )
        if posted is not None and not posted.date_only:
            stamp = posted.at
    if platform in BOARD_ROW_DATES:  # the day the row is for, whatever stamp it carries
        value = extra.get(BOARD_ROW_DATES[platform])
        row_date = value if isinstance(value, str) else ""
    leaid = extra.get(BOARD_ROW_DISTRICTS.get(platform, ""))
    return SeenRow(
        name=raw.raw_name,
        text=reader_text(raw.raw_status, detail),
        section=section_of(variant, extra),
        places=stated_places(variant, extra),
        row_stamp=stamp,
        row_date=row_date,
        dated=platform in BOARD_ROW_DATES and bool(row_date),
        page_date=page_date,
        leaid=leaid if isinstance(leaid, str) else "",
        one_school=platform in BOARD_ROW_DISTRICTS and extra.get("all_schools") is False,
    )


@dataclass(frozen=True, slots=True)
class Darkens:
    """What a row stands against, in the plain form kept beside its derivation: schools by
    NCES id, and the days (``None``: every day)."""

    schools: tuple[str, ...]
    days: tuple[date, ...] | None


class LedgerRow(NamedTuple):
    """One key's sightings."""

    key: bytes
    source_id: str
    hi: datetime
    """The first sighting; it never moves while the key lives."""
    lo: datetime | None
    """The source's last good read lacking the key; ``None`` when unknown."""
    start: Start
    row_stamp: datetime | None
    last_seen: datetime
    absent_since: datetime | None
    gone: bool
    """Absent for 3 hours or more, with a live read since: a later sighting is a new
    appearance."""
    ident: bytes
    """The listing the row is about (:func:`row_ident`)."""
    pred: bytes | None
    """The key this one replaced in its listing, until the resolver settles how it is dated."""
    lapsed: bool
    """A read lacking the key showed something new (the list was live while it was away)."""
    earliest: datetime | None = None
    """The earliest the key's words may have been on the list: its first sighting ``hi``, or
    earlier for a key back as a new appearance (after 3 hours or more, gone or not) or a
    successor (the earliest the ledger saw it, or the keys of its listing it replaced), and,
    on a source read before, for a key the ledger cannot link to what it replaced (its ``lo``
    known or not: its successors and later returns take this) or one with ``lo`` unknown
    that a cold read added, the earliest of the source's previous good read and every
    sighting the ledger holds of the source. The resolver dates a row by the
    weekday or date its words name only when this dates it to the same day
    (:mod:`snowlight.live.resolve`). ``None`` for a row written by code from before the
    column, or one whose words may repeat such a row's: their age is unknown and it is never
    dated so."""


class SourceState(NamedTuple):
    """What the ledger keeps about one source between passes."""

    source_id: str
    last_good_at: datetime | None
    last_outcome: Outcome
    blocked_until: datetime | None
    next_due: datetime | None
    rows_last: int
    etag: str | None
    last_modified: str | None
    sha256: str | None
    derived_version: str | None


@dataclass(frozen=True, slots=True)
class Observed:
    """What one read changed."""

    outcome: Outcome
    """The read's outcome as the ledger took it (``partial`` when it lost too many rows)."""
    new: tuple[bytes, ...] = ()
    returned: tuple[bytes, ...] = ()
    vanished: tuple[bytes, ...] = ()
    gone: tuple[bytes, ...] = ()
    successors: tuple[bytes, ...] = ()
    churn: bool = False
    """Churn on listings: every new key's ``lo`` is unknown."""
    key_churn: bool = False
    """Churn on keys (F3): every new key that is not a successor has ``lo`` unknown."""
    reappeared: tuple[bytes, ...] = ()
    """Keys back after 3 hours or more that count as new appearances (T1f)."""
    moved: bool = False
    """The first good read at another address: every key it added has no known start."""
    redated: tuple[bytes, ...] = ()
    """Keys held since a quiet spell ended, now dated from its last empty read."""
    counts: Mapping[str, int] = field(default_factory=dict)


_SCHEMA: Final = """
CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS rows (
    key BLOB PRIMARY KEY, source_id TEXT NOT NULL, hi TEXT NOT NULL, lo TEXT,
    start TEXT NOT NULL, row_stamp TEXT, last_seen TEXT NOT NULL, absent_since TEXT,
    gone INTEGER NOT NULL DEFAULT 0, ident BLOB NOT NULL, pred BLOB,
    lapsed INTEGER NOT NULL DEFAULT 0, earliest TEXT
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rows_source ON rows (source_id);
CREATE TABLE IF NOT EXISTS sources (
    source_id TEXT PRIMARY KEY, last_good_at TEXT, last_outcome TEXT NOT NULL,
    blocked_until TEXT, next_due TEXT, rows_last INTEGER NOT NULL DEFAULT 0,
    etag TEXT, last_modified TEXT, sha256 TEXT, derived_version TEXT, pending TEXT,
    address BLOB, quiet_since TEXT, woke_from TEXT, shown BLOB
);
CREATE TABLE IF NOT EXISTS good_reads (
    source_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (source_id, at)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS derived (
    key BLOB PRIMARY KEY, version TEXT NOT NULL, payload TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS darkens (key BLOB NOT NULL, part TEXT NOT NULL, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS darkens_key ON darkens (key);
"""


_SELECT_ROWS: Final = (
    "SELECT key, source_id, hi, lo, start, row_stamp, last_seen, absent_since, gone, ident,"
    " pred, lapsed, earliest FROM rows"
)
_INSERT_ROW: Final = (
    "INSERT OR REPLACE INTO rows (key, source_id, hi, lo, start, row_stamp, last_seen,"
    " absent_since, gone, ident, pred, lapsed, earliest)"
    " VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, 0, ?)"
)
_IN_CHUNK: Final = 500
"""Keys per ``IN (...)`` lookup: under SQLite's bound-parameter limit."""
_ADDED_COLUMNS: Final = (
    ("rows", "earliest", "TEXT"),
    ("sources", "address", "BLOB"),
    ("sources", "quiet_since", "TEXT"),
    ("sources", "woke_from", "TEXT"),
    ("sources", "shown", "BLOB"),
)
"""Columns added after a schema version was in use, each nullable: a ledger written before
gets them on open (its rows read ``None``), and code from before reads a ledger with them
unchanged, so neither needs a new schema version (which starts a new, cold ledger)."""
_DIGEST_BYTES: Final = 16
"""What is kept of a digest per source: enough to tell two apart, half the bytes in the state."""
_REWRITTEN: Final = ("rows", "derived", "good_reads")
"""Tables an older code made with a rowid, so with every key written twice."""
_DROPPED_INDEXES: Final = ("rows_ident", "good_reads_source")
"""Indexes an older code made that no query needs now."""
_INDEXES: Final = ("rows_source", "darkens_key", *_DROPPED_INDEXES)
_HOUR_TEXT: Final = len("2027-01-05T12Z")


def _iso(moment: datetime | None) -> str | None:
    if moment is None:
        return None
    if moment.tzinfo is None:
        raise ValueError("ledger times are timezone-aware")
    return moment.astimezone(UTC).isoformat()


def _when(text: str | None) -> datetime | None:
    return None if text is None else datetime.fromisoformat(text)


class _Short(NamedTuple):
    """A partial read, kept in ``sources.pending`` until the next read."""

    at: datetime
    held: dict[bytes, bytes]
    """Its keys, each with its listing's identity."""

    def text(self) -> str:
        pairs = (f"{key.hex()}:{ident.hex()}" for key, ident in sorted(self.held.items()))
        return " ".join((str(_iso(self.at)), *pairs))


def _pending(text: object) -> _Short | None:
    """:meth:`_Short.text` read back; ``None`` when no partial read is pending, or when code
    from before kept only a digest of its keys (the next short read is then the first)."""
    if not isinstance(text, str) or ":" not in text:
        return None
    moment, *parts = text.split()
    pairs = (part.split(":") for part in parts)
    return _Short(
        datetime.fromisoformat(moment),
        {bytes.fromhex(key): bytes.fromhex(ident) for key, ident in pairs},
    )


def _keys_digest(keys: Iterable[bytes]) -> str:
    digest = hashlib.sha256()
    for key in sorted(keys):
        digest.update(key)
    return digest.hexdigest()


def _churn(before: set[bytes], now: set[bytes]) -> bool:
    """At least half of ``now`` new and at least half of ``before`` gone, from at least 5."""
    return (
        len(before) >= CHURN_MIN_ROWS
        and len(now - before) >= CHURN_SHARE * len(now)
        and len(before - now) >= CHURN_SHARE * len(before)
    )


def _lost_half(previous: SourceState | None, keys: Mapping[bytes, SeenRow]) -> bool:
    """Whether a read holds half the rows of the source's last good read or fewer."""
    return (
        previous is not None
        and previous.rows_last > 0
        and len(keys) <= PARTIAL_SHARE * previous.rows_last
    )


def _earlier_day(first: datetime, now: datetime) -> bool:
    """Whether ``first`` falls on an earlier local date than ``now`` in any US zone."""
    return any(
        first.astimezone(ZoneInfo(zone)).date() < now.astimezone(ZoneInfo(zone)).date()
        for zone in US_ZONES
    )


def _sightings(entries: Iterable[LedgerRow]) -> list[datetime] | None:
    """When the ledger saw ``entries``: their first sightings and the earliest they kept, or
    ``None`` when one was written before the ``earliest`` column (its words' age is unknown,
    and so is that of words that may repeat them)."""
    moments: list[datetime] = []
    for entry in entries:
        if entry.earliest is None:
            return None
        moments.extend((entry.hi, entry.earliest))
    return moments


class _Spell(NamedTuple):
    """A source's quiet spell, as kept between its reads."""

    quiet: datetime | None = None
    """The first of the empty reads since the list last showed a row."""
    woke: datetime | None = None
    """The last empty read of a spell that ended with known listings alone: they are held
    until a listing never seen dates them."""
    shown: bytes | None = None
    """The digest of the last list of at least ``OLD_LIST`` keys before a spell, whenever."""


class _Woken(NamedTuple):
    """What a read says of its source's quiet spell."""

    spell: _Spell
    """The spell to keep."""
    live: datetime | None = None
    """The last empty read before the list showed itself live again: it dates what the list
    has held since."""
    old: bool = False
    """The read is the last list before the spell, key for key: an old copy."""


def _tries_out(row: SeenRow) -> bool:
    """Whether a row says that a station is trying its list out: no sign of a storm."""
    return bool(
        TEST_ROW.search(row.text)
        or TEST_SECTION.fullmatch(row.section or "")
        or TEST_NAME.search(row.name)
    )


def _says_it_is_old(row: SeenRow, now: datetime) -> bool:
    """Whether a row's words name a day that is over ("Closed 12/23" read on January 4) and none
    near ``now``: it was on the list before, and so were the rows it came back with."""
    words = HALF.sub(" ", slashed(row.text))
    if not any(char.isdigit() for char in words):
        return False
    today = now.astimezone(ZoneInfo(US_ZONES[0])).date()

    def named(days: range) -> bool:
        return any(names_date(words, today - timedelta(days=ago), row.name) for ago in days)

    return named(OLD_DAYS) and not named(NEAR_DAYS)


def _last_list(every: Sequence[LedgerRow]) -> set[bytes]:
    """The keys of a source's last read that held any."""
    latest = max((entry.last_seen for entry in every), default=None)
    return {entry.key for entry in every if entry.last_seen == latest}


def _fullest_list(every: Sequence[LedgerRow]) -> set[bytes]:
    """The most keys a source held at once in the ``LAST_DAYS`` before its last row went: a
    list often goes down row by row before it is cleared, and a copy of it may be older."""
    latest = max((entry.last_seen for entry in every), default=None)
    if latest is None:
        return set()
    moments = {entry.hi for entry in every} | {entry.last_seen for entry in every}
    lists = (
        {entry.key for entry in every if entry.hi <= moment <= entry.last_seen}
        for moment in sorted(moments)
        if moment >= latest - LAST_DAYS
    )
    return max(lists, key=len)


def _nearly(rows: set[bytes], old: set[bytes]) -> bool:
    """Whether two lists are one but for a few rows: the same listings in the same words."""
    shared = len(rows & old)
    return shared >= NEAR_LIST and shared >= NEAR_SHARE * max(len(rows), len(old))


def _put_back(every: Sequence[LedgerRow], returning: set[bytes], fresh: int) -> bool:
    """Whether a read is an old list of the source put back, by the keys of the listings it
    had before (``returning``) and how many listings never seen stand beside them (``fresh``).

    It is when that is the last list, key for key (at least ``OLD_LIST``), and the new listings
    are fewer; or nearly the last list or the fullest of its last days (:func:`_nearly`), and
    they are few (``FEW_NEW``). A storm that brings back a part of the list, other known
    listings too, or the same ones in new words, is no such list."""
    last = _last_list(every)
    if returning == last and len(last) >= OLD_LIST and fresh < len(last):
        return True
    if fresh >= FEW_NEW * len(returning):
        return False
    return _nearly(returning, last) or _nearly(returning, _fullest_list(every))


def _back_whole(
    every: Sequence[LedgerRow], returning: set[bytes], fresh: int, woke: datetime
) -> set[bytes] | None:
    """What a list has shown since the spell that ended at ``woke`` when most of it is back at
    this read (``returning``: its keys of listings the list had), for the caller to compare with
    the last list before the spell, or ``None``. A list that fills up a few rows a read is a
    storm's, however like the last one, and so is one with as many listings never seen."""
    before = {entry.key for entry in every if entry.last_seen > woke}
    whole = before | returning
    came = len(whole) - len(before)
    is_whole = len(whole) >= OLD_LIST and came >= len(before)
    return whole if is_whole and fresh < len(whole) else None


def _predecessor(replaced: Sequence[LedgerRow]) -> tuple[bytes | None, bool]:
    """The absent key a successor replaced: the one last seen (then first seen) latest.

    When two or more tie, which one it replaced is not known (the keys' order is the
    ledger secret's), so there is none and the second value is ``True``.
    """
    if not replaced:
        return None, False
    latest = max((entry.last_seen, entry.hi) for entry in replaced)
    tied = [entry for entry in replaced if (entry.last_seen, entry.hi) == latest]
    if len(tied) > 1:
        return None, True
    return tied[0].key, False


def _run_all(db: sqlite3.Connection, script: str) -> None:
    """Run each statement of ``script`` in the transaction open now (``executescript`` would
    commit it first)."""
    for statement in script.split(";"):
        if statement.strip():
            db.execute(statement)


def _rewrite(db: sqlite3.Connection) -> None:
    """Make the tables, and give those an older code wrote the form they have now
    (:data:`_SCHEMA`), every row kept. The caller's transaction holds all of it, so a run cut
    short leaves the file as it was."""
    old: list[tuple[str, str]] = []
    for table in _REWRITTEN:
        made = db.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)
        ).fetchone()
        if made is not None and "WITHOUT ROWID" not in str(made[0]).upper():
            columns = ", ".join(row[1] for row in db.execute(f"PRAGMA table_info({table})"))
            db.execute(f"ALTER TABLE {table} RENAME TO old_{table}")
            old.append((table, columns))
    for index in _INDEXES if old else _DROPPED_INDEXES:
        db.execute(f"DROP INDEX IF EXISTS {index}")
    _run_all(db, _SCHEMA)
    for table, column, kind in _ADDED_COLUMNS:
        have = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
        if column not in have:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {kind}")
    for table, columns in old:
        db.execute(
            f"INSERT OR IGNORE INTO {table} ({columns}) SELECT {columns} FROM old_{table}"  # noqa: S608
        )
        db.execute(f"DROP TABLE old_{table}")
    longer = f"FROM good_reads WHERE length(at) > {_HOUR_TEXT}"
    db.execute(
        "INSERT OR IGNORE INTO good_reads (source_id, at)"
        f" SELECT source_id, substr(at, 1, {_HOUR_TEXT - 1}) || 'Z' {longer}"
    )
    db.execute(f"DELETE {longer}")


def slim(path: Path) -> None:
    """Make a copy of a ledger small: no indexes (the next open makes them again) and no free
    pages. Never the ledger in use.

    Raises:
        sqlite3.Error: the file does not read.
    """
    connection = sqlite3.connect(str(path))
    try:
        with connection:
            for index in _INDEXES:
                connection.execute(f"DROP INDEX IF EXISTS {index}")
        connection.execute("VACUUM")
    finally:
        connection.close()


def empty_ledger(path: Path) -> None:
    """Write a ledger file with the schema only: no ``meta`` row (no secret), no rows, no
    derived payloads (the state export's, :func:`snowlight.live.state.export`)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.unlink(missing_ok=True)
    connection = sqlite3.connect(str(path))
    try:
        with connection:
            connection.executescript(_SCHEMA)
            connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
    finally:
        connection.close()


class Ledger:
    """The row ledger, in one SQLite file (or in memory with ``":memory:"``)."""

    def __init__(self, path: Path | str, *, longest: timedelta = LONGEST) -> None:
        self._db = sqlite3.connect(str(path))
        self._watching: datetime | None = None
        fresh = self._db.execute("SELECT count(*) FROM sqlite_master").fetchone()[0] == 0
        version = self._db.execute("PRAGMA user_version").fetchone()[0]
        if not fresh and version != SCHEMA_VERSION:
            self._db.close()
            raise ValueError(f"ledger schema {version}, expected {SCHEMA_VERSION}: start a new one")
        with self._db:
            self._db.execute("BEGIN IMMEDIATE")
            _rewrite(self._db)
            self._db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
            self._db.execute(
                "INSERT OR IGNORE INTO meta (name, value) VALUES ('secret', ?)",
                (secrets.token_bytes(32),),
            )
        stored = self._db.execute("SELECT value FROM meta WHERE name = 'secret'").fetchone()[0]
        if not isinstance(stored, bytes):
            raise TypeError("the ledger's secret is bytes")
        self._secret = stored
        self.longest = longest
        self._plain: dict[str, dict[bytes, bytes]] = {}

    def key(self, source_id: str, row: SeenRow) -> bytes:
        """A row's key in this ledger."""
        return row_key(
            self._secret,
            source_id,
            row.name,
            row.section,
            row.text,
            row_date=row.row_date,
            places=row.places,
        )

    def ident(self, source_id: str, row: SeenRow) -> bytes:
        """A row's listing identity in this ledger."""
        return row_ident(
            self._secret,
            source_id,
            row.name,
            row.section,
            row.places,
            for_day=row.row_date if row.dated else "",
        )

    def _headless(self, source_id: str, row: SeenRow) -> bytes:
        """A row's key as if its list had no headings: what a row moved to another heading
        in the same words keeps."""
        return self.key(source_id, replace(row, section=None))

    def close(self) -> None:
        self._db.close()

    # --- reads -------------------------------------------------------------------------------

    def source(self, source_id: str) -> SourceState | None:
        """The state kept for a source, or ``None`` before its first read."""
        found = self._db.execute(
            "SELECT source_id, last_good_at, last_outcome, blocked_until, next_due, rows_last,"
            " etag, last_modified, sha256, derived_version FROM sources WHERE source_id = ?",
            (source_id,),
        ).fetchone()
        if found is None:
            return None
        return SourceState(
            source_id=found[0],
            last_good_at=_when(found[1]),
            last_outcome=Outcome(found[2]),
            blocked_until=_when(found[3]),
            next_due=_when(found[4]),
            rows_last=int(found[5]),
            etag=found[6],
            last_modified=found[7],
            sha256=found[8],
            derived_version=found[9],
        )

    def sources(self) -> list[SourceState]:
        """Every source the ledger has seen, by id."""
        ids = [row[0] for row in self._db.execute("SELECT source_id FROM sources ORDER BY 1")]
        return [state for source_id in ids if (state := self.source(source_id)) is not None]

    def rows(self, source_id: str, *, include_gone: bool = True) -> list[LedgerRow]:
        """A source's keys, oldest first."""
        query = _SELECT_ROWS + " WHERE source_id = ?"
        if not include_gone:
            query += " AND gone = 0"
        found = self._db.execute(query + " ORDER BY hi, key", (source_id,)).fetchall()
        return [_ledger_row(row) for row in found]

    def _stored(self, keys: Sequence[bytes]) -> dict[bytes, LedgerRow]:
        """The rows the ledger still holds of ``keys`` (gone ones, for keys new to a read)."""
        found: dict[bytes, LedgerRow] = {}
        for start in range(0, len(keys), _IN_CHUNK):
            chunk = keys[start : start + _IN_CHUNK]
            marks = ", ".join("?" * len(chunk))
            query = f"{_SELECT_ROWS} WHERE key IN ({marks})"
            found.update((row.key, row) for row in map(_ledger_row, self._db.execute(query, chunk)))
        return found

    def _gone_sightings(self, source_id: str) -> list[datetime] | None:
        """When the ledger saw the source's gone keys (:func:`_sightings`): ``None`` when one
        has no ``earliest``."""
        moments: list[datetime] = []
        for texts in self._db.execute(
            "SELECT hi, earliest FROM rows WHERE source_id = ? AND gone = 1", (source_id,)
        ):
            for text in texts:
                moment = _when(None if text is None else str(text))
                if moment is None:
                    return None
                moments.append(moment)
        return moments

    def row(self, key: bytes) -> LedgerRow | None:
        found = self._db.execute(_SELECT_ROWS + " WHERE key = ?", (key,)).fetchone()
        return None if found is None else _ledger_row(found)

    def watching_since(self) -> datetime | None:
        """The hour of the earliest good read of any source the ledger keeps: it has watched
        its sources since then (``None`` before its first good read). A new ledger (a first
        run, a lost file, a new schema version) has watched for no time, so a source it has
        never read may have been read by the ledger it replaced. Kept once found: pruning only
        moves it later, and the ledger did watch since then."""
        if self._watching is None:
            (first,) = self._db.execute("SELECT MIN(at) FROM good_reads").fetchone()
            self._watching = _when(None if first is None else str(first))
        return self._watching

    def good_reads(self, source_id: str) -> list[datetime]:
        """The UTC hours (their starts) a source was read well in, in the last 14 days, oldest
        first."""
        found = self._db.execute(
            "SELECT at FROM good_reads WHERE source_id = ? ORDER BY at", (source_id,)
        )
        return [datetime.fromisoformat(row[0]) for row in found]

    # --- writes ------------------------------------------------------------------------------

    def observe(  # noqa: PLR0913 - what a read is
        self,
        source_id: str,
        outcome: Outcome,
        fetched_at: datetime,
        rows: Sequence[SeenRow] = (),
        *,
        address: str | None = None,
        has_moved: bool = False,
        stale: bool = False,
    ) -> Observed:
        """Fold one read of a source into the ledger (see the module's rules).

        A ``not_modified`` read may come without its rows: it then confirms the last
        good read as it was (see :meth:`_confirm`). Pass the rows when the fetch layer
        has them, so the read is checked like any other. ``address`` is where the list was
        read; ``None`` when the caller does not say (it is then taken as unchanged).
        ``has_moved``: the registry names an earlier address of the list, which decides only
        while the ledger keeps none.
        ``stale`` is an empty read judged from old rows the page still shows: it takes them
        down like any, and is no part of a quiet spell.
        """
        previous = self.source(source_id)
        with self._db:
            if outcome not in GOOD:
                self._set_outcome(source_id, outcome, previous)
                return Observed(outcome=outcome)
            last = previous.last_good_at if previous is not None else None
            if last is not None and fetched_at <= last:
                self._set_outcome(source_id, Outcome.LATE, previous)
                return Observed(outcome=Outcome.LATE)
            digest = None if address is None else self._address(source_id, address)
            moved = last is not None and self._moved(source_id, digest, has_moved=has_moved)
            if outcome is Outcome.NOT_MODIFIED and not rows:
                if moved:  # it confirms a body the ledger never took from this address
                    self._set_outcome(source_id, Outcome.PARTIAL, previous)
                    return Observed(outcome=Outcome.PARTIAL)
                confirmed = self._confirm(source_id, fetched_at, previous)
                self._read_at(source_id, digest)
                return confirmed
            keys = {self.key(source_id, row): row for row in rows}
            duplicates = len(rows) - len(keys)
            before: _Short | None = None
            if _lost_half(previous, keys):
                short = _Short(
                    fetched_at, {key: self.ident(source_id, row) for key, row in keys.items()}
                )
                before = self._still_short(source_id, short)
                if before is None:
                    self._db.execute(
                        "UPDATE sources SET last_outcome = ?, pending = ? WHERE source_id = ?",
                        (Outcome.PARTIAL.value, short.text(), source_id),
                    )
                    return Observed(outcome=Outcome.PARTIAL, counts={"duplicate_keys": duplicates})
            observed = self._good(
                source_id,
                outcome,
                fetched_at,
                keys,
                last,
                short=before,
                moved=moved,
                stale=stale,
            )
            self._read_at(source_id, digest)
            return replace(observed, counts={**observed.counts, "duplicate_keys": duplicates})

    def _address(self, source_id: str, address: str) -> bytes:
        """The digest kept of a source's address: under the ledger's secret, as a key is."""
        parts = ("address", source_id, address)
        digest = hmac.digest(self._secret, "\x1f".join(parts).encode("utf-8"), "sha256")
        return digest[:_DIGEST_BYTES]

    def _moved(self, source_id: str, digest: bytes | None, *, has_moved: bool) -> bool:
        """Whether the source's last good read was at another address. With no digest kept
        (none told, or a ledger from before the column) it may have been when the list
        ``has_moved``, and else is not known to."""
        (kept,) = self._db.execute(
            "SELECT address FROM sources WHERE source_id = ?", (source_id,)
        ).fetchone()
        if digest is None:
            return False
        return has_moved if kept is None else kept != digest

    def _read_at(self, source_id: str, digest: bytes | None) -> None:
        if digest is not None:
            self._db.execute(
                "UPDATE sources SET address = ? WHERE source_id = ?", (digest, source_id)
            )

    def _spell(  # noqa: PLR0913 - what a spell is judged by
        self,
        source_id: str,
        fetched_at: datetime,
        last: datetime | None,
        *,
        keys: Mapping[bytes, SeenRow],
        idents: Mapping[bytes, bytes],
        known: Iterable[LedgerRow],
        broken: bool,
        churned: bool,
        no_sign: Collection[bytes],
    ) -> _Woken:
        """What this read says of the source's quiet spell (the module's rules).

        ``broken``: no spell runs on through this read (a new address, or an empty read judged
        from old rows). ``no_sign``: listings that are no sign of a storm though the ledger may
        have no key of them (a known row under a new heading, a test). A spell is void when a
        row was seen since it began: code from before these columns, run in between, kept
        none."""
        quiet_text, woke_text, shown = self._db.execute(
            "SELECT quiet_since, woke_from, shown FROM sources WHERE source_id = ?", (source_id,)
        ).fetchone() or (None, None, None)
        quiet, woke = _when(quiet_text), _when(woke_text)
        if broken or last is None or fetched_at - last > self.longest:
            quiet = woke = None
        if not idents:
            if broken:
                return _Woken(_Spell(shown=shown))
            if quiet is None or any(entry.last_seen > quiet for entry in known):
                quiet = fetched_at
                before = _last_list(self.rows(source_id))
                shown = self._digest(before) if len(before) >= OLD_LIST else shown
            return _Woken(_Spell(quiet, woke, shown))
        if last is None or (quiet is None and woke is None):
            return _Woken(_Spell(shown=shown))
        every = self.rows(source_id)
        had = {entry.ident for entry in every}
        fresh = set(idents.values()) - had - set(no_sign)
        returning = {key for key, ident in idents.items() if ident in had}
        if (
            quiet is not None
            and last - quiet >= QUIET
            and all(entry.last_seen <= quiet for entry in every)
        ):
            if shown is not None and shown == self._digest(idents):
                return _Woken(_Spell(shown=shown), old=True)
            woke = None if _put_back(every, returning, len(fresh)) else last
        elif woke is not None:
            whole = _back_whole(every, returning, len(fresh), woke)
            old_list = whole is not None and shown == self._digest(whole)
            if fetched_at - woke > SAME_STORM or old_list:
                woke = None
        if woke is not None and any(_says_it_is_old(row, fetched_at) for row in keys.values()):
            woke = None
        if woke is None or not fresh or churned:
            return _Woken(_Spell(woke=woke, shown=shown))
        return _Woken(_Spell(shown=shown), live=woke)

    @staticmethod
    def _digest(keys: Iterable[bytes]) -> bytes:
        """What is kept of a whole list: its keys are made under the ledger's secret."""
        return bytes.fromhex(_keys_digest(keys))[:_DIGEST_BYTES]

    def _redate(self, entries: Iterable[LedgerRow], lo: datetime) -> list[bytes]:
        """Date the rows first seen after ``lo`` and held since as new from ``lo``, and forget
        what the resolver derived of them while they were held."""
        found = [
            entry.key
            for entry in entries
            if entry.hi > lo
            and entry.start is not Start.CHURN
            and (entry.lo is None or entry.lo < lo or entry.pred is not None)
        ]
        for key in found:
            self._db.execute(
                "UPDATE rows SET lo = ?, start = ?, pred = NULL WHERE key = ?",
                (_iso(lo), Start.WARM.value, key),
            )
            self._db.execute("DELETE FROM derived WHERE key = ?", (key,))
            self._db.execute("DELETE FROM darkens WHERE key = ?", (key,))
        return sorted(found)

    def _confirm(
        self, source_id: str, fetched_at: datetime, previous: SourceState | None
    ) -> Observed:
        """A ``not_modified`` read without rows: the body is the last good read's.

        It refreshes the rows present and the source's hold, and changes no presence.
        After a partial read the validators may be the partial body's, so it changes
        nothing then (``partial``). Before any good read it cannot be placed.

        Raises:
            ValueError: the source has no good read for the 304 to confirm.
        """
        if previous is None or previous.last_good_at is None:
            raise ValueError("a not_modified read without rows needs an earlier good read")
        if previous.last_outcome is Outcome.PARTIAL:
            return Observed(outcome=Outcome.PARTIAL)
        now = _iso(fetched_at)
        self._db.execute(
            "UPDATE rows SET last_seen = ? WHERE source_id = ? AND absent_since IS NULL",
            (now, source_id),
        )
        gone = self._age(source_id, fetched_at)
        self._db.execute(
            "UPDATE sources SET last_good_at = ?, last_outcome = ?, pending = NULL"
            " WHERE source_id = ?",
            (now, Outcome.NOT_MODIFIED.value, source_id),
        )
        self._note_good(source_id, now)
        return Observed(
            outcome=Outcome.NOT_MODIFIED,
            gone=tuple(gone),
            counts={"rows": previous.rows_last, "gone": len(gone)},
        )

    def _age(self, source_id: str, fetched_at: datetime) -> list[bytes]:
        """Mark gone every key absent 3 hours or more since a live read lacked it."""
        gone: list[bytes] = []
        for entry in self.rows(source_id, include_gone=False):
            absent = entry.absent_since
            if absent is not None and entry.lapsed and fetched_at - absent >= FLAP:
                gone.append(entry.key)
                self._db.execute("UPDATE rows SET gone = 1 WHERE key = ?", (entry.key,))
        return sorted(gone)

    def _still_short(self, source_id: str, short: _Short) -> _Short | None:
        """The short read before ``short`` when this one is it again with nothing but new
        rows or new words added (the list really shrank), else ``None``."""
        found = self._db.execute(
            "SELECT pending FROM sources WHERE source_id = ?", (source_id,)
        ).fetchone()
        before = _pending(found[0])
        if before is None:
            return None
        listed = set(short.held.values())
        if any(key not in short.held and ident not in listed for key, ident in before.held.items()):
            return None
        present = self._db.execute(
            "SELECT key FROM rows WHERE source_id = ? AND absent_since IS NULL", (source_id,)
        )
        if any(key in short.held and key not in before.held for (key,) in present):
            return None
        return before

    def _good(  # noqa: PLR0912, PLR0913, PLR0915 - the module's rules, in order
        self,
        source_id: str,
        outcome: Outcome,
        fetched_at: datetime,
        keys: Mapping[bytes, SeenRow],
        last: datetime | None,
        *,
        short: _Short | None,
        moved: bool = False,
        stale: bool = False,
    ) -> Observed:
        known = {row.key: row for row in self.rows(source_id, include_gone=False)}
        before = {key for key, row in known.items() if row.absent_since is None}
        idents = {key: self.ident(source_id, row) for key, row in keys.items()}
        listed_before = {known[key].ident for key in before}
        listed_now = set(idents.values())
        churn = _churn(listed_before, listed_now)
        new = [key for key in keys if key not in known]
        gone_before = self._stored(new)
        key_churn = _churn(before, set(keys))
        short_listed = set() if short is None else set(short.held.values())
        absent_by_ident: dict[bytes, list[LedgerRow]] = {}
        for key, entry in known.items():
            if key not in keys:
                absent_by_ident.setdefault(entry.ident, []).append(entry)
        # The rows this process saw leave their heading less than FLAP ago, by what they keep
        # under another one (in memory: a run's first good read of a list fills it again).
        # A heading that names a day says something the words do not: no row moves over it.
        plain = {
            key: self._headless(source_id, row)
            for key, row in keys.items()
            if not DAY_HEADING.search(row.section or "")
        }
        seen_plain = self._plain.get(source_id, {})
        refiled: dict[bytes, list[LedgerRow]] = {}
        for key, entry in known.items():
            if key not in keys and key in seen_plain and fetched_at - entry.last_seen < FLAP:
                refiled.setdefault(seen_plain[key], []).append(entry)
        self._plain[source_id] = {k: v for k, v in seen_plain.items() if k in known} | plain
        spell, live_from, old = self._spell(
            source_id,
            fetched_at,
            last,
            keys=keys,
            idents=idents,
            known=known.values(),
            broken=moved or stale,
            churned=churn or key_churn,
            no_sign={
                idents[key]
                for key, row in keys.items()
                if plain.get(key) in refiled or _tries_out(row)
            },
        )
        undated = moved or old  # nothing tells when what this read adds went up
        warm = last is not None and fetched_at - last <= self.longest and not moved
        live = live_from is not None  # a new storm's list: whatever it adds, it adds now
        now = _iso(fetched_at)
        returned: list[bytes] = []
        reappeared: list[bytes] = []
        for key in keys.keys() & known.keys():
            entry = known[key]
            absent = entry.absent_since
            if absent is not None and moved:
                reappeared.append(key)  # gone from the old address: this one may be older
                continue
            if absent is not None and fetched_at - absent >= FLAP:
                if entry.lapsed:
                    reappeared.append(key)  # T1f: a new appearance, dated as any new key
                    continue
                if _earlier_day(entry.hi, fetched_at):
                    reappeared.append(key)  # back on a later day: when it went up is unknown
                    continue
            if absent is not None:
                returned.append(key)
            self._db.execute(
                "UPDATE rows SET last_seen = ?, absent_since = NULL, lapsed = 0 WHERE key = ?",
                (now, key),
            )
        redated: list[bytes] = []
        if live_from is not None:
            standing = [known[key] for key in keys.keys() & known.keys() - set(reappeared)]
            redated = self._redate(standing, live_from)
        successors: list[bytes] = []
        ambiguous = 0
        oldest: list[datetime] | None = None
        oldest_read = False
        for key in [*new, *reappeared]:
            pred: bytes | None = None
            tied = over = False  # over: linked over a new heading, by its words alone
            since = last
            earlier = known.get(key) or gone_before.get(key)
            seen_before = [] if earlier is None else [earlier]
            if key in new and not undated:
                replaced = absent_by_ident.get(idents[key]) or []
                pred, tied = (None, False) if live else _predecessor(replaced)
                if not replaced and (replaced := refiled.get(plain.get(key, b""), [])) and not live:
                    # all in its own words, so any of them dates it: the one posted first
                    pred, over = min(replaced, key=lambda entry: (entry.hi, entry.key)).key, True
                seen_before.extend(replaced)  # a successor may re-render the listing's words
                if live_from is not None and any(entry.hi > live_from for entry in replaced):
                    since = live_from  # held since the spell ended, now under another key
            ambiguous += tied
            if pred is not None:
                successors.append(key)
            if undated or (key in reappeared and not known[key].lapsed and not live):
                lo = None
            elif warm and not tied and (pred is not None or not (churn or key_churn)):
                lo = since
            else:
                lo = None
            if lo is not None:
                start = Start.WARM
            elif short is not None and idents[key] not in short_listed and spell.woke is None:
                # the short read lacked it: new, or an old row under a new key, so it has no
                # time, but it may be dated by the day its words name. With rows held since a
                # quiet spell it stays churn: the row that dates them must not date it too
                start = Start.COLD
            elif warm and (churn or key_churn) and not tied and key not in reappeared:
                start = Start.CHURN
            else:
                start = Start.COLD
            moments = _sightings(seen_before)
            if moved or (old and earlier is None):
                moments = None  # weeks ago, for all the ledger knows
            unlinked = earlier is None and (pred is None or over) and not tied
            if moments is not None and last is not None and (unlinked or not warm):
                # Unlinked (dated from the last read or not: part of a list moved to another
                # section re-keys without churn), or first seen after a gap: it may re-key,
                # re-word or re-serve any words the source showed before, or have gone up at
                # any time since its last read. A key dated from the last read is not
                # self-dated, but its successors and its later returns take its earliest.
                if not oldest_read:
                    oldest_read = True
                    shown, gone_shown = _sightings(known.values()), self._gone_sightings(source_id)
                    oldest = None if shown is None or gone_shown is None else [*shown, *gone_shown]
                moments = None if oldest is None else [last, *moments, *oldest]
            self._db.execute(
                _INSERT_ROW,
                (
                    key,
                    source_id,
                    now,
                    _iso(lo),
                    start.value,
                    _iso(keys[key].row_stamp),
                    now,
                    idents[key],
                    pred,
                    _iso(None if moments is None else min([fetched_at, *moments])),
                ),
            )
            self._db.execute("DELETE FROM derived WHERE key = ?", (key,))
            self._db.execute("DELETE FROM darkens WHERE key = ?", (key,))
        vanished: list[bytes] = []
        for key in known.keys() - keys.keys():
            if known[key].absent_since is None:
                vanished.append(key)
                self._db.execute("UPDATE rows SET absent_since = ? WHERE key = ?", (now, key))
            if new:
                self._db.execute("UPDATE rows SET lapsed = 1 WHERE key = ?", (key,))
        gone = self._age(source_id, fetched_at)
        pruned = self._outlived(source_id, fetched_at - PRUNE)
        for key in pruned:
            self._db.execute("DELETE FROM rows WHERE key = ?", (key,))
            self._db.execute("DELETE FROM derived WHERE key = ?", (key,))
            self._db.execute("DELETE FROM darkens WHERE key = ?", (key,))
        self._db.execute(
            "INSERT INTO sources (source_id, last_good_at, last_outcome, rows_last, pending)"
            " VALUES (?, ?, ?, ?, NULL) ON CONFLICT (source_id) DO UPDATE SET"
            " last_good_at = excluded.last_good_at, last_outcome = excluded.last_outcome,"
            " rows_last = excluded.rows_last, pending = NULL",
            (source_id, now, outcome.value, len(keys)),
        )
        self._db.execute(
            "UPDATE sources SET quiet_since = ?, woke_from = ?, shown = ? WHERE source_id = ?",
            (_iso(spell.quiet), _iso(spell.woke), spell.shown, source_id),
        )
        self._note_good(source_id, now)
        self._db.execute(
            "DELETE FROM good_reads WHERE source_id = ? AND at < ?",
            (source_id, _iso(fetched_at - PRUNE)),
        )
        return Observed(
            outcome=outcome,
            new=tuple(sorted(new)),
            returned=tuple(sorted(returned)),
            vanished=tuple(sorted(vanished)),
            gone=tuple(gone),
            successors=tuple(sorted(successors)),
            churn=churn,
            key_churn=key_churn,
            reappeared=tuple(sorted(reappeared)),
            moved=moved,
            redated=tuple(redated),
            counts={
                "rows": len(keys),
                "new": len(new),
                "successors": len(successors),
                "ambiguous_successors": ambiguous,
                "returned": len(returned),
                "reappeared": len(reappeared),
                "redated": len(redated),
                "vanished": len(vanished),
                "gone": len(gone),
                "pruned": len(pruned),
            },
        )

    def _outlived(self, source_id: str, cutoff: datetime) -> list[bytes]:
        """The keys last seen before ``cutoff``, but for those of the last list's days while the
        ledger still holds that list: a storm's rows go together."""
        (latest,) = self._db.execute(
            "SELECT MAX(last_seen) FROM rows WHERE source_id = ?", (source_id,)
        ).fetchone()
        last = _when(None if latest is None else str(latest))
        if last is not None and last >= cutoff:
            cutoff = min(cutoff, last - LAST_DAYS)
        found = self._db.execute(
            "SELECT key FROM rows WHERE source_id = ? AND last_seen < ?", (source_id, _iso(cutoff))
        )
        return [row[0] for row in found]

    def _note_good(self, source_id: str, now: str | None) -> None:
        """Keep a good read's UTC hour in ``good_reads``.

        The table answers only "was the source read on local date D in zone Z" (the
        resolver's previous-school-day rule). Every US zone's offset is a whole number of
        hours, so a UTC hour lies inside one local date in each of them, and the hour answers
        that question as every read in it does (the exact newest read stays in
        ``sources.last_good_at``).
        """
        if now is None:
            return
        hour = f"{datetime.fromisoformat(now).astimezone(UTC):%Y-%m-%dT%H}Z"
        self._db.execute(
            "INSERT OR IGNORE INTO good_reads (source_id, at) VALUES (?, ?)", (source_id, hour)
        )

    def _set_outcome(self, source_id: str, outcome: Outcome, previous: SourceState | None) -> None:
        if previous is None:
            self._db.execute(
                "INSERT INTO sources (source_id, last_outcome) VALUES (?, ?)",
                (source_id, outcome.value),
            )
        else:
            self._db.execute(
                "UPDATE sources SET last_outcome = ? WHERE source_id = ?",
                (outcome.value, source_id),
            )

    def set_fetch_state(  # noqa: PLR0913 - the fields the fetch layer keeps
        self,
        source_id: str,
        *,
        blocked_until: datetime | None = None,
        next_due: datetime | None = None,
        etag: str | None = None,
        last_modified: str | None = None,
        sha256: str | None = None,
    ) -> None:
        """Keep a source's fetch state: its block, its next due time and its validators."""
        with self._db:
            if self.source(source_id) is None:
                self._set_outcome(source_id, Outcome.DEFERRED, None)
            self._db.execute(
                "UPDATE sources SET blocked_until = ?, next_due = ?, etag = ?,"
                " last_modified = ?, sha256 = ? WHERE source_id = ?",
                (_iso(blocked_until), _iso(next_due), etag, last_modified, sha256, source_id),
            )

    def reword(self, key: bytes) -> None:
        """Leave a successor undated (:attr:`Start.REWORDED`): whether its words were posted
        at its first sighting or re-render its predecessor's posting cannot be told, and its
        reading depends on which. It then darkens only, under every later version."""
        with self._db:
            self._db.execute(
                "UPDATE rows SET lo = NULL, start = ?, row_stamp = NULL, pred = NULL WHERE key = ?",
                (Start.REWORDED.value, key),
            )

    def widen(self, key: bytes, lo: datetime | None, start: Start) -> None:
        """Date a successor that reads the same at its own interval and its predecessor's
        from the earliest either can have been posted (``lo``; ``None`` when unknown): it
        may re-render the old posting, so merge must not take it for newer words."""
        with self._db:
            self._db.execute(
                "UPDATE rows SET lo = ?, start = ?, pred = NULL WHERE key = ?",
                (_iso(lo), start.value, key),
            )

    def settle(self, key: bytes) -> None:
        """Keep a successor's own dating: it says something its predecessor did not."""
        with self._db:
            self._db.execute("UPDATE rows SET pred = NULL WHERE key = ?", (key,))

    # --- derived results ---------------------------------------------------------------------

    def derived(self, key: bytes, version: str) -> object | None:
        """The derived result stored for a key under ``version``, or ``None``."""
        found = self._db.execute(
            "SELECT version, payload FROM derived WHERE key = ?", (key,)
        ).fetchone()
        if found is None or found[0] != version:
            return None
        return _payload(found[1])

    def last_derived(self, key: bytes) -> tuple[str, object] | None:
        """The derived result last stored for a key, under whatever version, or ``None``."""
        found = self._db.execute(
            "SELECT version, payload FROM derived WHERE key = ?", (key,)
        ).fetchone()
        if found is None:
            return None
        return str(found[0]), _payload(found[1])

    def store_derived(
        self, key: bytes, version: str, payload: object, darkens: Darkens | None = None
    ) -> None:
        """Keep a key's derived result (codes, times and ids only) under ``version``, and
        the part of it that darkens (``darkens``: ``None`` when it darkens nothing) in its
        own plain form, which reads back under any version (:meth:`darkens`)."""
        text = json.dumps(payload, sort_keys=True, separators=(",", ":"), allow_nan=False)
        parts: list[tuple[bytes, str, str]] = []
        if darkens is not None:
            parts += [(key, "school", nces_id) for nces_id in sorted(set(darkens.schools))]
            if darkens.days is None:
                parts.append((key, "every", ""))
            else:
                parts += [(key, "day", day.isoformat()) for day in sorted(set(darkens.days))]
        with self._db:
            self._db.execute(
                "INSERT OR REPLACE INTO derived (key, version, payload) VALUES (?, ?, ?)",
                (key, version, text),
            )
            self._db.execute("DELETE FROM darkens WHERE key = ?", (key,))
            self._db.executemany("INSERT INTO darkens (key, part, value) VALUES (?, ?, ?)", parts)
            self._db.execute(
                "UPDATE sources SET derived_version = ? WHERE source_id ="
                " (SELECT source_id FROM rows WHERE key = ?)",
                (version, key),
            )

    def darkens(self, key: bytes) -> Darkens | None:
        """The darkening part last stored for a key, or ``None`` when it darkens nothing.

        It always reads: a day that is not a date, or a part of another kind, reads as
        every day (the stored form can only darken more, never less).
        """
        schools: list[str] = []
        days: set[date] = set()
        every = False
        for part, value in self._db.execute(
            "SELECT part, value FROM darkens WHERE key = ?", (key,)
        ):
            if part == "school" and isinstance(value, str) and value:
                schools.append(value)
                continue
            if part == "day" and isinstance(value, str):
                try:
                    days.add(date.fromisoformat(value))
                    continue
                except ValueError:
                    pass
            every = True
        if not schools:
            return None
        return Darkens(
            schools=tuple(sorted(set(schools))),
            days=None if every or not days else tuple(sorted(days)),
        )


def _payload(text: object) -> object:
    """A stored payload read back; one that is not JSON text reads as ``None`` (never fatal)."""
    if not isinstance(text, str):
        return None
    try:
        loaded: object = json.loads(text)
    except json.JSONDecodeError:
        return None
    return loaded


def _ledger_row(found: tuple[object, ...]) -> LedgerRow:
    key, source_id, hi, lo, start, stamp, last_seen, absent, gone, ident, pred, lapsed, earliest = (
        found
    )
    if (
        not isinstance(key, bytes)
        or not isinstance(source_id, str)
        or not isinstance(ident, bytes)
        or not (pred is None or isinstance(pred, bytes))
    ):
        raise TypeError("a ledger row has the wrong shape")
    return LedgerRow(
        key=key,
        source_id=source_id,
        hi=datetime.fromisoformat(str(hi)),
        lo=_when(None if lo is None else str(lo)),
        start=Start(str(start)),
        row_stamp=_when(None if stamp is None else str(stamp)),
        last_seen=datetime.fromisoformat(str(last_seen)),
        absent_since=_when(None if absent is None else str(absent)),
        gone=bool(gone),
        ident=ident,
        pred=pred,
        lapsed=bool(lapsed),
        earliest=_when(None if earliest is None else str(earliest)),
    )


# --- read-only counts ---------------------------------------------------------------------------


def _read_only(path: Path) -> sqlite3.Connection:
    """The ledger opened read only (nothing in it can change).

    Raises:
        FileNotFoundError: there is no ledger at ``path``.
        sqlite3.Error: it does not open.
    """
    if not path.is_file():
        raise FileNotFoundError(path.name)
    return sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True)


def last_outcomes(path: Path) -> dict[str, str]:
    """Each source's last read outcome (``sources.last_outcome``), read only.

    Raises:
        FileNotFoundError: there is no ledger at ``path``.
        sqlite3.Error: it does not read.
    """
    db = _read_only(path)
    try:
        return {
            str(source): str(outcome)
            for source, outcome in db.execute("SELECT source_id, last_outcome FROM sources")
        }
    finally:
        db.close()


def _dates_row(source: object, stamp: object, hi: object, window: timedelta) -> bool:
    """Whether a row stamp dates its row as the resolver does: within ``window`` up to the
    first sighting ``hi``, or at any time before it on a board whose rows also say the day they
    are for (a source's id starts with its platform's)."""
    if stamp is None:
        return False
    at, first = datetime.fromisoformat(str(stamp)), datetime.fromisoformat(str(hi))
    board = any(str(source).startswith(f"{platform}-") for platform in BOARD_ROW_DATES)
    return at <= first and (board or first - window <= at)


def cold_census(path: Path, *, stamp_window: timedelta = LONGEST) -> str:
    """One counts-only line (no ids) of the standing rows the resolver withholds as
    ``unknown_start`` when it reaches them: present, ``lo`` unknown from a cold start, and no
    row stamp in the ``stamp_window`` (the resolver's ``Rules.stamp_window``, 36 h) up to their
    first sighting (a row with one is dated by it, never withheld, and so is a row of a board
    that also says the day each row is for by a stamp of any age: :func:`_dates_row`). Of them:
    first seen with no good read of their source in the ``LONGEST`` (36 h) before
    (``good_reads``: a first read or a gap), with one (back after 3 hours on a later day, a tied
    successor, a list first read at another address, or a row new to a list as its clearing was
    taken), or before what ``good_reads`` keeps (its 14 days before the source's last good
    read); the rows by UTC first-seen day; and how many sources hold them. ``good_reads``
    keeps the UTC hours of the good reads only, so a read in the hour of the 36 h edge, or in
    the hour of the row's first sighting, can count on either side of it. It reads
    the ledger read only and never raises."""
    try:
        db = _read_only(path)
    except FileNotFoundError:
        return "ledger cold census: no ledger"
    except Exception as error:  # a counts line never stops the step
        return f"ledger cold census: unreadable ({type(error).__name__})"
    try:
        rows = [
            (source, hi)
            for source, hi, stamp in db.execute(
                "SELECT source_id, hi, row_stamp FROM rows WHERE absent_since IS NULL AND gone = 0"
                " AND lo IS NULL AND start = ?",
                (Start.COLD.value,),
            )
            if not _dates_row(source, stamp, hi, stamp_window)
        ]
        last = {
            str(source): datetime.fromisoformat(str(at))
            for source, at in db.execute(
                "SELECT source_id, last_good_at FROM sources WHERE last_good_at IS NOT NULL"
            )
        }
        kinds: Counter[str] = Counter()
        days: Counter[str] = Counter()
        holding: set[str] = set()
        for source, hi_text in rows:
            hi = datetime.fromisoformat(str(hi_text))
            holding.add(str(source))
            days[hi.astimezone(UTC).date().isoformat()] += 1
            newest = last.get(str(source), hi)
            if hi - LONGEST < newest - PRUNE:
                kinds["past"] += 1
                continue
            found = db.execute(
                "SELECT 1 FROM good_reads WHERE source_id = ? AND at >= ? AND at < ? LIMIT 1",
                (str(source), _iso((hi - LONGEST).astimezone(UTC)), _iso(hi.astimezone(UTC))),
            ).fetchone()
            kinds["warm" if found is not None else "first"] += 1
    except Exception as error:  # a counts line never stops the step
        return f"ledger cold census: unreadable ({type(error).__name__})"
    finally:
        db.close()
    by_day = ", ".join(f"{day} {n}" for day, n in sorted(days.items())) or "none"
    return (
        f"ledger cold census: {len(rows)} rows present with lo unknown from a cold start "
        "and no row stamp dating them (unknown_start) "
        f"({kinds['first']} with no good read of their source in the 36 h before: a first read "
        f"or a gap; {kinds['warm']} with one: back after 3 h on a later day, a tied successor, "
        f"a new address, or new as a cleared list was taken; {kinds['past']} before what "
        f"good_reads keeps) in {len(holding)} sources; by first-seen UTC day: {by_day}"
    )

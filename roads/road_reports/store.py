"""The history: one SQLite file. A report is stored when it changes, and once a day in full.

    piece    what a road piece is, and its line
    said     every different set of words a source used, once
    change   a report that changed: when we read it, when the source says it was made
    whole    once a day per source: what stood there for every piece, packed
    reading  how often the source was asked and what happened, as spans of equal outcomes
    counts   calls per day and area (Kansas City)

What stood there at a past moment is the last `whole` before it plus the changes after it.
A piece without a line in `change` was never seen.
"""

from __future__ import annotations

import json
import sqlite3
import time
import zlib
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from road_reports import scale
from road_reports.shapes import decode, encode
from road_reports.sources.base import DAY, HOUR, Piece, Reading, Report

FILE = "roads.sqlite"
VERSION = 1

TABLES = """
CREATE TABLE IF NOT EXISTS piece (
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, key TEXT NOT NULL, state TEXT NOT NULL,
    road TEXT NOT NULL, place TEXT NOT NULL, rank TEXT NOT NULL, shape TEXT NOT NULL,
    first_read INTEGER NOT NULL, last_change INTEGER, UNIQUE (source, key));
CREATE TABLE IF NOT EXISTS piece_was (
    piece INTEGER NOT NULL, until INTEGER NOT NULL, road TEXT NOT NULL, place TEXT NOT NULL,
    shape TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS said (
    id INTEGER PRIMARY KEY, kind INTEGER NOT NULL, status TEXT NOT NULL, words TEXT NOT NULL,
    UNIQUE (kind, status, words));
CREATE TABLE IF NOT EXISTS change (
    id INTEGER PRIMARY KEY, piece INTEGER NOT NULL, read_at INTEGER NOT NULL, made INTEGER,
    value INTEGER, said INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS whole (
    source TEXT NOT NULL, day TEXT NOT NULL, read_at INTEGER NOT NULL,
    last_change INTEGER NOT NULL, body BLOB NOT NULL, PRIMARY KEY (source, day)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS reading (
    id INTEGER PRIMARY KEY, source TEXT NOT NULL, outcome TEXT NOT NULL, note TEXT NOT NULL,
    first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, times INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS reading_source ON reading (source, id);
CREATE TABLE IF NOT EXISTS shapes_read (source TEXT PRIMARY KEY, read_at INTEGER NOT NULL)
    WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS counts (
    source TEXT NOT NULL, day TEXT NOT NULL, area TEXT NOT NULL, calls INTEGER NOT NULL,
    read_at INTEGER NOT NULL, PRIMARY KEY (source, day, area)) WITHOUT ROWID;
"""

OK = "ok"


@dataclass(frozen=True)
class Stored:
    """The last thing stored for a piece at some moment."""

    piece: int
    kind: int
    value: int | None
    status: str
    words: str
    made: int | None  # the source's own time
    since: int  # when we first read it like this


@dataclass(frozen=True)
class Span:
    """The same outcome, again and again."""

    outcome: str
    note: str
    first_at: int
    last_at: int
    times: int


@dataclass
class Difference:
    changed: int = 0
    gone: int = 0
    new: int = 0
    nameless: int = 0  # reports on a piece the source did not describe; not stored
    whole: bool = False


def day_of(moment: int) -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(moment))


class Store:
    def __init__(self, folder: Path, write: bool = False) -> None:
        self.path = folder / FILE
        if write:
            folder.mkdir(parents=True, exist_ok=True)
            self.db = sqlite3.connect(str(self.path), timeout=30, isolation_level=None)
            self.db.execute("PRAGMA journal_mode=WAL")
            # Every finished reading is on the disk before the next one starts.
            self.db.execute("PRAGMA synchronous=FULL")
            # On a Mac "written" is not yet "on the disk". This asks for the real thing.
            self.db.execute("PRAGMA fullfsync=ON")
            self.db.execute("PRAGMA checkpoint_fullfsync=ON")
            version = self.db.execute("PRAGMA user_version").fetchone()[0]
            if version not in (0, VERSION):
                raise ValueError(f"{self.path} was written by another version ({version})")
            self.db.executescript(TABLES)
            self.db.execute(f"PRAGMA user_version={VERSION}")
        else:
            if not self.path.exists():
                raise FileNotFoundError(f"there is no history in {folder} yet")
            # Not mode=ro: a reader has to be able to take up the journal after a crash.
            self.db = sqlite3.connect(str(self.path), timeout=30, isolation_level=None)
            self.db.execute("PRAGMA query_only=ON")

    def close(self) -> None:
        self.db.close()

    @contextmanager
    def _all_or_nothing(self) -> Iterator[None]:
        self.db.execute("BEGIN IMMEDIATE")
        try:
            yield
        except BaseException:
            self.db.execute("ROLLBACK")
            raise
        self.db.execute("COMMIT")

    # What is known.

    def keys(self, source: str) -> set[str]:
        """The pieces of the source whose facts are known."""
        return {
            key for (key,) in self.db.execute("SELECT key FROM piece WHERE source=?", (source,))
        }

    def shapes_read_at(self, source: str) -> int:
        row = self.db.execute(
            "SELECT read_at FROM shapes_read WHERE source=?", (source,)
        ).fetchone()
        return int(row[0]) if row else 0

    def now(self, source: str) -> dict[int, Stored]:
        """What is stored last for every piece of the source, by the piece's number."""
        rows = self.db.execute(
            "SELECT p.id, s.kind, c.value, s.status, s.words, c.made, c.read_at FROM piece p"
            " JOIN change c ON c.id = p.last_change JOIN said s ON s.id = c.said"
            " WHERE p.source=?",
            (source,),
        )
        return {row[0]: Stored(*row) for row in rows}

    def at(self, source: str, moment: int) -> dict[int, Stored]:
        """What stood there at a past moment, put together from the last full day before it."""
        base = self.db.execute(
            "SELECT read_at, last_change, body FROM whole WHERE source=? AND read_at<=?"
            " ORDER BY read_at DESC LIMIT 1",
            (source, moment),
        ).fetchone()
        out: dict[int, Stored] = {}
        after = 0
        if base:
            after = base[1]
            out = self._unpack(base[2])
        rows = self.db.execute(
            "SELECT c.piece, s.kind, c.value, s.status, s.words, c.made, c.read_at FROM change c"
            " JOIN said s ON s.id = c.said JOIN piece p ON p.id = c.piece"
            " WHERE c.id>? AND c.read_at<=? AND p.source=? ORDER BY c.id",
            (after, moment, source),
        )
        for row in rows:
            out[row[0]] = Stored(*row)
        return out

    def pieces(self, source: str) -> dict[int, Piece]:
        rows = self.db.execute(
            "SELECT id, key, state, road, place, rank, shape FROM piece WHERE source=?", (source,)
        )
        return {
            number: Piece(key, state, road, where, rank, decode(shape))
            for number, key, state, road, where, rank, shape in rows
        }

    def spans(self, source: str) -> list[Span]:
        rows = self.db.execute(
            "SELECT outcome, note, first_at, last_at, times FROM reading"
            " WHERE source=? ORDER BY id",
            (source,),
        )
        return [Span(*row) for row in rows]

    def last_span(self, source: str) -> Span | None:
        row = self.db.execute(
            "SELECT outcome, note, first_at, last_at, times FROM reading WHERE source=?"
            " ORDER BY id DESC LIMIT 1",
            (source,),
        ).fetchone()
        return Span(*row) if row else None

    def last_read(self, source: str, moment: int) -> int | None:
        """The last good reading at or before the moment. In a span no reading is missing, so
        inside one the moment itself stands for it."""
        row = self.db.execute(
            "SELECT first_at, last_at FROM reading WHERE source=? AND outcome=? AND"
            " first_at<=? ORDER BY id DESC LIMIT 1",
            (source, OK, moment),
        ).fetchone()
        return min(int(row[1]), moment) if row else None

    # Writing.

    def _said(self, kind: int, status: str, text: str) -> int:
        self.db.execute(
            "INSERT OR IGNORE INTO said (kind, status, words) VALUES (?,?,?)", (kind, status, text)
        )
        row = self.db.execute(
            "SELECT id FROM said WHERE kind=? AND status=? AND words=?", (kind, status, text)
        ).fetchone()
        return int(row[0])

    def _describe(self, source: str, pieces: list[Piece], moment: int) -> int:
        new = 0
        for piece in pieces:
            shape = encode(piece.shape)
            old = self.db.execute(
                "SELECT id, road, place, rank, shape FROM piece WHERE source=? AND key=?",
                (source, piece.key),
            ).fetchone()
            facts = (piece.road, piece.where, piece.rank, shape)
            if old is None:
                self.db.execute(
                    "INSERT INTO piece (source, key, state, road, place, rank, shape, first_read)"
                    " VALUES (?,?,?,?,?,?,?,?)",
                    (source, piece.key, piece.state, *facts, moment),
                )
                new += 1
            elif tuple(old[1:]) != facts:
                # The road was drawn or named anew. The old line is kept for the time before.
                self.db.execute(
                    "INSERT INTO piece_was VALUES (?,?,?,?,?)",
                    (old[0], moment, old[1], old[2], old[4]),
                )
                self.db.execute(
                    "UPDATE piece SET road=?, place=?, rank=?, shape=? WHERE id=?", (*facts, old[0])
                )
        return new

    @staticmethod
    def _differs(old: Stored | None, report: Report, moment: int, counts_time: bool) -> bool:
        # Read "later" than now: the clock was set back. `at` can't see that one from here, so what
        # stands there now is stored again.
        if old is None or old.since > moment:
            return True
        same = (report.kind, report.value, report.status, report.words)
        if same != (old.kind, old.value, old.status, old.words):
            return True
        if not counts_time or report.time is None or report.time == old.made:
            return False
        # The same said again, later. Some states stamp all their roads anew every few minutes, so
        # that is stored in steps: an hour for a road with something on it, six for a clear one.
        step = 6 * HOUR if report.value in (scale.CLEAR, scale.NO_REPORT) else HOUR
        return old.made is None or abs(report.time - old.made) >= step

    def add(  # noqa: PLR0913 - one reading, with how to take it
        self,
        source: str,
        reading: Reading,
        moment: int,
        *,
        counts_time: bool = True,
        shapes: bool = False,
        gap: int = HOUR,
    ) -> Difference:
        """Stores one good reading: all of it or, if anything goes wrong, nothing."""
        out = Difference()
        with self._all_or_nothing():
            out.new = self._describe(source, reading.pieces, moment)
            if shapes:
                self.db.execute("INSERT OR REPLACE INTO shapes_read VALUES (?,?)", (source, moment))
            numbers = dict(
                self.db.execute("SELECT key, id FROM piece WHERE source=?", (source,)).fetchall()
            )
            before = self.now(source)
            listed = set()
            for report in reading.reports:
                number = numbers.get(report.key)
                if number is None:
                    out.nameless += 1
                    continue
                listed.add(number)
                if self._differs(before.get(number), report, moment, counts_time):
                    said = self._said(report.kind, report.status, report.words)
                    self._change(number, moment, report.time, report.value, said)
                    out.changed += 1
            for number, old in before.items():
                if number not in listed and (old.kind != scale.GONE or old.since > moment):
                    said = self._said(scale.GONE, "", "")
                    self._change(number, moment, None, None, said)
                    out.gone += 1
            if reading.counts:
                self.db.executemany(
                    "INSERT INTO counts VALUES (?,?,?,?,?) ON CONFLICT (source, day, area)"
                    " DO UPDATE SET calls=excluded.calls, read_at=excluded.read_at"
                    " WHERE calls<>excluded.calls",
                    [(source, day, area, calls, moment) for day, area, calls in reading.counts],
                )
            if numbers and not self._has_whole(source, moment):
                self._keep_whole(source, moment)
                out.whole = True
            self._note(source, OK, "", moment, gap)
        return out

    def _change(
        self, piece: int, moment: int, made: int | None, value: int | None, said: int
    ) -> None:
        row = self.db.execute(
            "INSERT INTO change (piece, read_at, made, value, said) VALUES (?,?,?,?,?)",
            (piece, moment, made, value, said),
        )
        self.db.execute("UPDATE piece SET last_change=? WHERE id=?", (row.lastrowid, piece))

    def _has_whole(self, source: str, moment: int) -> bool:
        found = self.db.execute(
            "SELECT 1 FROM whole WHERE source=? AND day=?", (source, day_of(moment))
        )
        return found.fetchone() is not None

    def _keep_whole(self, source: str, moment: int) -> None:
        last = self.db.execute("SELECT coalesce(max(id), 0) FROM change").fetchone()[0]
        rows = self.db.execute(
            "SELECT p.id, c.said, c.value, c.made, c.read_at FROM piece p"
            " JOIN change c ON c.id = p.last_change WHERE p.source=? ORDER BY p.id",
            (source,),
        ).fetchall()
        # Column by column, each number as the step from the one before: that packs small.
        columns: list[list[int | None]] = [[], [], [], [], []]
        for column, values in zip(columns, zip(*rows)):
            before = 0
            for value in values:
                if value is None:
                    column.append(None)
                else:
                    column.append(value - before)
                    before = value
        body = zlib.compress(json.dumps(columns, separators=(",", ":")).encode(), 9)
        self.db.execute(
            "INSERT INTO whole VALUES (?,?,?,?,?)", (source, day_of(moment), moment, last, body)
        )

    def _unpack(self, body: bytes) -> dict[int, Stored]:
        columns = []
        for steps in json.loads(zlib.decompress(body)):
            before = 0
            column: list[int | None] = []
            for step in steps:
                if step is None:
                    column.append(None)
                else:
                    before += step
                    column.append(before)
            columns.append(column)
        said = {
            row[0]: row[1:] for row in self.db.execute("SELECT id, kind, status, words FROM said")
        }
        out = {}
        for piece, words, value, made, since in zip(*columns):
            kind, status, text = said[words]
            out[piece] = Stored(piece, kind, value, status, text, made, since)
        return out

    def note(self, source: str, outcome: str, note: str, moment: int, gap: int) -> Span:
        """Writes down a reading that gave nothing."""
        with self._all_or_nothing():
            self._note(source, outcome, note, moment, gap)
        span = self.last_span(source)
        assert span is not None  # noqa: S101 - it was written just now
        return span

    def _note(self, source: str, outcome: str, note: str, moment: int, gap: int) -> None:
        """A row for each reading would be most of the file. So equal ones in a row are one row,
        as long as no reading is missing between them (`gap` seconds)."""
        row = self.db.execute(
            "SELECT id, outcome, last_at FROM reading WHERE source=? ORDER BY id DESC LIMIT 1",
            (source,),
        ).fetchone()
        if row and row[1] == outcome and 0 <= moment - row[2] <= gap:
            self.db.execute(
                "UPDATE reading SET last_at=?, times=times+1, note=? WHERE id=?",
                (moment, note, row[0]),
            )
        else:
            self.db.execute(
                "INSERT INTO reading (source, outcome, note, first_at, last_at, times)"
                " VALUES (?,?,?,?,?,1)",
                (source, outcome, note, moment, moment),
            )


def days_between(first: int, last: int) -> list[str]:
    return [day_of(moment) for moment in range(first - first % DAY, last + 1, DAY)]

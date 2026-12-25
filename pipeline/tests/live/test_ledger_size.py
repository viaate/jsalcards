"""The ledger's stored form: small enough for the packed state's budget with every list read all
winter and a storm on top, and a file written by the code before opens with every row and read
kept (and that code still reads the new file, after a rollback). SYNTHETIC rows only."""

import hashlib
import json
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from live.world import ALPHA_SCHOOL, at, row
from snowlight.live import ledger as ledger_module
from snowlight.live.ledger import SCHEMA_VERSION, Darkens, Ledger, Outcome
from snowlight.live.state import ALERT_BYTES, pack, unpack

BEFORE = """
CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS rows (
    key BLOB PRIMARY KEY, source_id TEXT NOT NULL, hi TEXT NOT NULL, lo TEXT,
    start TEXT NOT NULL, row_stamp TEXT, last_seen TEXT NOT NULL, absent_since TEXT,
    gone INTEGER NOT NULL DEFAULT 0, ident BLOB NOT NULL, pred BLOB,
    lapsed INTEGER NOT NULL DEFAULT 0, earliest TEXT
);
CREATE INDEX IF NOT EXISTS rows_source ON rows (source_id);
CREATE INDEX IF NOT EXISTS rows_ident ON rows (ident);
CREATE TABLE IF NOT EXISTS sources (
    source_id TEXT PRIMARY KEY, last_good_at TEXT, last_outcome TEXT NOT NULL,
    blocked_until TEXT, next_due TEXT, rows_last INTEGER NOT NULL DEFAULT 0,
    etag TEXT, last_modified TEXT, sha256 TEXT, derived_version TEXT, pending TEXT
);
CREATE TABLE IF NOT EXISTS good_reads (source_id TEXT NOT NULL, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS good_reads_source ON good_reads (source_id, at);
CREATE TABLE IF NOT EXISTS derived (
    key BLOB PRIMARY KEY, version TEXT NOT NULL, payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS darkens (key BLOB NOT NULL, part TEXT NOT NULL, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS darkens_key ON darkens (key);
"""
"""The schema as the code before wrote it, under the same version."""
BEFORE_NOTE = (
    "INSERT INTO good_reads (source_id, at) SELECT ?, ? WHERE NOT EXISTS"
    " (SELECT 1 FROM good_reads WHERE source_id = ? AND at >= ? AND at < ?)"
)
"""How the code before kept a good read: the first of each UTC hour, with its exact time."""
SECRET = b"s" * 32
NOW = datetime(2027, 1, 7, 16, tzinfo=UTC)
LISTS = 854
STORM_LISTS = 245
STORM_ROWS = 34_000


def _digest(*parts: object) -> bytes:
    return hashlib.sha256(repr(parts).encode()).digest()


def _storm(rows: int) -> Iterator[tuple[tuple[object, ...], tuple[bytes, str, str]]]:
    """``rows`` ledger rows of a storm over 2 days, each with a stored derivation."""
    version = "|".join(_digest("version", part).hex()[:22] for part in range(8))
    for number in range(rows):
        key = _digest("key", number)
        source = f"gray-synthetic-{number % STORM_LISTS:03d}"
        hi = NOW - timedelta(days=3) + timedelta(minutes=5 * (number * 7 % 576))
        first = number % 90_000
        payload = {
            "announced_at": None,
            "claims": [["2027-01-06", "closed", None, None, None, False]],
            "confidence": 0.95,
            "kinds": ["closed"],
            "match_level": "district",
            "match_reason": "name",
            "reach": [f"{first:07d}"],
            "source_type": "broadcaster_list",
            "targets": [
                [first + school, f"{first * 131 % 10**7:07d}{school:05d}", "district"]
                for school in range(4)
            ],
            "withheld": None,
        }
        kept = json.dumps(payload, sort_keys=True, separators=(",", ":"))
        yield (
            (
                *(key, source, hi.isoformat(), (hi - timedelta(minutes=5)).isoformat(), "warm"),
                *(None, (hi + timedelta(hours=20)).isoformat()),
                *((hi + timedelta(hours=20, minutes=5)).isoformat(), 1),
                *(_digest("ident", number * 5 // 8), None, 1, hi.isoformat()),
            ),
            (key, version, kept),
        )


def _before(path: Path, *, lists: int, rows: int) -> None:
    """A ledger as the code before wrote it: ``lists`` lists read well in every hour of 14
    days, at seconds of their own, and a storm of ``rows`` rows."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as db, db:
        db.executescript(BEFORE)
        db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        db.execute("INSERT INTO meta VALUES ('secret', ?)", (SECRET,))
        ids = [f"gray-synthetic-{number:03d}" for number in range(lists)]
        db.executemany(
            "INSERT INTO sources (source_id, last_good_at, last_outcome) VALUES (?, ?, 'ok')",
            [(source, NOW.isoformat()) for source in ids],
        )
        db.executemany(
            "INSERT INTO good_reads VALUES (?, ?)",
            (
                (source, f"{hour:%Y-%m-%dT%H}:0{number * 7 % 5}:{number * 37 % 60:02d}+00:00")
                for hour in (NOW - timedelta(hours=back) for back in range(14 * 24, 0, -1))
                for number, source in enumerate(ids)
            ),
        )
        storm = list(_storm(rows))
        db.executemany(
            f"INSERT INTO rows VALUES ({', '.join('?' * 13)})",  # noqa: S608 - marks only
            (entry for entry, _ in storm),
        )
        db.executemany("INSERT INTO derived VALUES (?, ?, ?)", (kept for _, kept in storm))


def _table(path: Path, name: str) -> list[tuple[object, ...]]:
    with closing(sqlite3.connect(path)) as db:
        return sorted(db.execute(f'SELECT * FROM "{name}"').fetchall(), key=repr)  # noqa: S608


def test_a_storm_over_every_list_read_all_winter_packs_under_the_alert(tmp_path: Path) -> None:
    """854 lists read well in every UTC hour of 14 days and one storm: the ledger alone packs
    to under 8 MB, so the 12 MB alert (and the 16 MB budget past it) has room for the storm's
    morning record and change log (about 3 MB) and for more rows."""
    folder = tmp_path / "state"
    _before(folder / "ledger.sqlite", lists=LISTS, rows=STORM_ROWS)
    Ledger(folder / "ledger.sqlite").close()  # the deploy: the new code opens the old file
    size = len(pack(folder))
    assert size < 8 * 1024 * 1024 < ALERT_BYTES
    with closing(sqlite3.connect(folder / "ledger.sqlite")) as db:
        assert db.execute("SELECT count(*) FROM good_reads").fetchone() == (LISTS * 14 * 24,)
        assert db.execute("SELECT count(*) FROM rows").fetchone() == (STORM_ROWS,)


def test_a_ledger_of_the_code_before_opens_with_every_row_and_read(tmp_path: Path) -> None:
    path = tmp_path / "ledger.sqlite"
    _before(path, lists=3, rows=600)
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("INSERT INTO darkens VALUES (?, 'school', '200000100001')", (_digest("key", 1),))
        db.execute("UPDATE sources SET pending = ? WHERE source_id LIKE '%-001'", ("0" * 64,))
    tables = ("meta", "rows", "sources", "derived", "darkens")
    before = {name: _table(path, name) for name in tables}
    # The columns the sources got since are empty in every row of the old file.
    added = [None for table, _, _ in ledger_module._ADDED_COLUMNS if table == "sources"]
    before["sources"] = [(*row, *added) for row in before["sources"]]
    reads = [(source, str(when)[:13]) for source, when in _table(path, "good_reads")]
    for _ in range(2):  # opened again, nothing more changes
        ledger = Ledger(path)
        assert ledger.watching_since() == NOW - timedelta(days=14)
        kept = ledger.good_reads("gray-synthetic-001")
        assert kept == [NOW - timedelta(hours=hour) for hour in range(14 * 24, 0, -1)]
        assert ledger.darkens(_digest("key", 1)) == Darkens(("200000100001",), None)
        assert ledger.last_derived(_digest("key", 599)) is not None
        ledger.close()
        assert {name: _table(path, name) for name in tables} == before
        after = [(source, str(when)[:13]) for source, when in _table(path, "good_reads")]
        assert after == reads


def test_a_failed_conversion_leaves_the_old_ledger_whole(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = tmp_path / "ledger.sqlite"
    _before(path, lists=3, rows=50)
    names = ("rows", "derived", "good_reads", "sources")
    before = {name: _table(path, name) for name in names}
    schema = ledger_module._SCHEMA
    with monkeypatch.context() as patch:
        patch.setattr(ledger_module, "_SCHEMA", schema + "CREATE TABLE broken (;")
        with pytest.raises(sqlite3.Error):
            Ledger(path)
    assert {name: _table(path, name) for name in names} == before
    Ledger(path).close()
    assert _table(path, "rows") == before["rows"]


def test_the_code_before_reads_and_writes_the_new_file_after_a_rollback(tmp_path: Path) -> None:
    folder = tmp_path / "state"
    ledger = Ledger(folder_ledger := _made(folder))
    ledger.observe("s", Outcome.OK, at("2026-11-17 11:20"), [row(ALPHA_SCHOOL)])
    ledger.close()
    pulled = tmp_path / "pulled"
    unpack(pack(folder), pulled)
    path = pulled / "ledger.sqlite"
    assert _table(path, "rows") == _table(folder_ledger, "rows")
    with closing(sqlite3.connect(path)) as db, db:  # the code before opens the pulled state
        assert db.execute("PRAGMA user_version").fetchone() == (SCHEMA_VERSION,)
        db.executescript(BEFORE)
        texts = db.execute("SELECT at FROM good_reads WHERE source_id = 's' ORDER BY at")
        assert [datetime.fromisoformat(text) for (text,) in texts] == [at("2026-11-17 11:00")]
        assert db.execute("SELECT MIN(at) FROM good_reads").fetchone() is not None
        for minute in ("11:45", "12:10", "12:40"):  # 11:45: that hour is kept already
            when = at(f"2026-11-17 {minute}")
            hour = when.replace(minute=0)
            edges = (hour.isoformat(), (hour + timedelta(hours=1)).isoformat())
            db.execute(BEFORE_NOTE, ("s", when.isoformat(), "s", *edges))
        assert db.execute("SELECT count(*) FROM good_reads").fetchone() == (2,)
        db.execute("DELETE FROM good_reads WHERE at < ?", (at("2026-11-10 00:00").isoformat(),))
    again = Ledger(path)  # and the new code after it
    assert again.good_reads("s") == [at("2026-11-17 11:00"), at("2026-11-17 12:00")]
    assert [entry.hi for entry in again.rows("s")] == [at("2026-11-17 11:20")]
    again.close()


def _made(folder: Path) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    return folder / "ledger.sqlite"


def test_the_packed_ledger_leaves_out_the_indexes_an_open_makes_again(tmp_path: Path) -> None:
    folder = tmp_path / "state"
    path = _made(folder)
    _before(path, lists=2, rows=20)
    ledger = Ledger(path)
    made = "SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY 1"
    out = tmp_path / "out"
    unpack(pack(folder), out)
    with closing(sqlite3.connect(out / "ledger.sqlite")) as db:
        assert db.execute(made).fetchall() == []
    Ledger(out / "ledger.sqlite").close()
    with closing(sqlite3.connect(out / "ledger.sqlite")) as db:
        assert db.execute(made).fetchall() == [("darkens_key",), ("rows_source",)]
    with closing(sqlite3.connect(path)) as db:  # the running ledger keeps its own
        assert db.execute(made).fetchall() == [("darkens_key",), ("rows_source",)]
    ledger.close()

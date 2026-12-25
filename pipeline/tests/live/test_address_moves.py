"""A list read at another address starts anew: what the new file or page already held lights
nothing, as nothing tells when it went up. The ledger keeps a digest of the address each list
is read at; one with none kept is taken as unmoved, unless the registry names an earlier
address of it. Every name and status is SYNTHETIC."""

import logging
import sqlite3
from contextlib import closing
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

from live.lists import F5
from live.onelist import CLOCK, SOURCE, OneList, local
from live.test_ingest import A, _ingest, _published, _warm, _world
from live.world import World, at, reasons, row, station
from snowlight.live.ingest import SourceRead, list_address
from snowlight.live.ledger import SCHEMA_VERSION, Ledger, Outcome, SeenRow, Start
from snowlight.live.publish import Exit
from snowlight.sources.stations.registry import Station

OLD, NEW = "https://example.invalid/old.json?key=synthetic", "https://example.invalid/new.json"
MONDAY = date(2027, 1, 4)
LEFT = ("Closed", "Closed Monday", "2 Hour Delay", "Closed Today", "Closed 1/4", "Closed Mon-Tue")
"""Words a list keeps showing after a storm: each read as news on Jan 3 or 4 names Monday."""


def _leftovers() -> dict[str, str]:
    return {f"D{n}": text for n, text in enumerate(LEFT)}


# --- the first read at the new address ---------------------------------------------------------


@pytest.mark.parametrize("moves", ["2026-12-29 12:00", "2027-01-03 18:00", "2027-01-04 05:00"])
def test_what_a_new_address_already_held_lights_nothing(moves: str) -> None:
    lit: dict[str, set[str]] = {}
    for address in (OLD, NEW):
        one = OneList(address=OLD)
        first = datetime.fromisoformat(moves)
        one.empties("2026-12-18 06:00", f"{first - timedelta(hours=1)}")
        one.read(f"{first - timedelta(minutes=30):{CLOCK}}", {})
        one.read(moves, _leftovers(), address=address)
        seen = set(one.lit())
        moment = first
        while moment < datetime(2027, 1, 5, 9):  # and at no read after it
            moment += timedelta(hours=2)
            one.read(f"{moment:{CLOCK}}", _leftovers(), address=address)
            seen |= one.lit()
        lit[address] = seen
        if address == NEW:
            for name, text in _leftovers().items():
                entry = one.entry(name, text)
                assert (entry.hi, entry.lo, entry.start) == (local(moves), None, Start.COLD)
                assert entry.earliest is None  # its words may be weeks old
    assert lit[NEW] == set()
    assert lit[OLD] != set()  # the same rows at the same address are news


def test_a_closing_put_up_at_the_new_address_lights() -> None:
    one = OneList(address=OLD)
    one.empties("2026-12-18 06:00", "2026-12-29 06:00")
    one.stands("2026-12-29 12:00", "2027-01-04 04:00", _leftovers(), address=NEW)
    storm = {"D7": "Closed", "D8": "2 Hour Delay", "D9": "Closed Monday"}
    one.read("2027-01-04 05:00", {**_leftovers(), **storm}, address=NEW)
    assert one.shown() == {
        **{name: [] for name in _leftovers()},
        "D7": [(MONDAY, "closed")],
        "D8": [(MONDAY, "delayed")],
        "D9": [(MONDAY, "closed")],
    }


def test_a_new_address_that_is_empty_at_first_lights_the_storm_after_it() -> None:
    one = OneList(address=OLD)
    one.empties("2026-12-18 06:00", "2026-12-29 06:00")
    one.empties("2026-12-29 12:00", "2027-01-04 04:00", address=NEW)
    one.read("2027-01-04 04:30", {}, address=NEW)
    one.read("2027-01-04 05:00", {"D0": "Closed"}, address=NEW)
    assert one.shown() == {"D0": [(MONDAY, "closed")]}


def test_a_row_the_old_address_was_showing_keeps_its_date_at_the_new_one() -> None:
    one = OneList(address=OLD)
    one.empties("2026-12-18 06:00", "2027-01-04 04:00")
    one.read("2027-01-04 04:30", {})
    one.read("2027-01-04 05:00", {"D0": "Closed", "D1": "Closed"})
    one.read("2027-01-04 05:30", {"D0": "Closed", "D1": "Closed", "D2": "Closed"}, address=NEW)
    assert one.lit() == {"D0", "D1"}  # D2 may have stood there for weeks
    assert one.entry("D0", "Closed").lo == local("2027-01-04 04:30")
    one.read("2027-01-04 06:00", {f"D{n}": "Closed" for n in range(4)}, address=NEW)
    assert one.lit() == {"D0", "D1", "D3"}


def test_a_row_taken_down_at_the_old_address_is_not_back_at_the_new_one() -> None:
    """Gone for under 3 hours it would keep its first sighting on the same list; gone longer,
    with a newer row up since, it would be news. The new address may just never have cleared it."""
    others = {"D5": "Closed", "D6": "Closed", "D7": "Closed"}
    for gone in ("2027-01-04 05:10", "2027-01-04 08:40"):
        for address in (OLD, NEW):
            one = OneList(address=OLD)
            one.empties("2026-12-18 06:00", "2027-01-04 04:00")
            one.read("2027-01-04 04:30", {})
            one.read("2027-01-04 04:35", {"D0": "Closed", **others})
            one.read("2027-01-04 05:05", {**others, "D8": "Closed"})  # D0 is open after all
            one.read(gone, {"D0": "Closed", **others, "D8": "Closed"}, address=address)
            expected = {*others, "D8"} | ({"D0"} if address == OLD else set())
            assert one.lit() == expected, (gone, address)


def test_new_words_at_the_new_address_are_no_later_word_of_the_old_list() -> None:
    one = OneList(address=OLD)
    one.empties("2026-12-18 06:00", "2027-01-04 04:00")
    one.read("2027-01-04 04:30", {})
    one.read("2027-01-04 05:00", {"D0": "2 Hour Delay", "D1": "Closed"})
    assert one.lit() == {"D0", "D1"}
    one.read("2027-01-04 05:30", {"D0": "Closed", "D1": "Closed"}, address=NEW)
    entry = one.entry("D0", "Closed")
    assert (entry.lo, entry.pred, entry.start) == (None, None, Start.COLD)
    assert one.lit() == {"D1"}


def test_a_date_of_its_own_still_dates_a_row_at_the_new_address() -> None:
    """The list says itself when the row was posted, so its first read need not."""
    world = World(reader=F5)
    world.read(at("2027-01-04 09:00"), [], address=OLD)
    name = "SYNTHETIC Alpha Elementary"
    fresh = row(name, "Closed", row_stamp=at("2027-01-04 10:40"), row_date="1/4/2027 4:40 AM")
    world.read(at("2027-01-04 11:00"), [fresh], address=NEW)
    assert reasons(world.resolve()) == [None]


# --- what counts as a move ---------------------------------------------------------------------


def test_a_list_that_did_not_say_its_address_is_not_moved() -> None:
    """Every ledger in use when the digest came in has none: it is written down, not a move."""
    one = OneList()
    one.empties("2026-12-18 06:00", "2027-01-04 04:00")
    one.read("2027-01-04 04:30", {})
    one.read("2027-01-04 05:00", {"D0": "Closed"}, address=NEW)
    assert one.lit() == {"D0"}
    one.read("2027-01-04 05:30", {"D0": "Closed", "D1": "Closed"})
    assert one.lit() == {"D0", "D1"}  # nor does a read that does not say move it back
    one.read("2027-01-04 06:00", {f"D{n}": "Closed" for n in range(3)}, address=OLD)
    assert one.lit() == {"D0", "D1"}


def test_a_list_known_to_have_moved_is_new_until_its_address_is_kept() -> None:
    """Its address changed in the same push as the digest came in: the ledger has a last read,
    and nothing says where."""
    for known in (False, True):
        one = OneList()
        one.empties("2026-12-18 06:00", "2027-01-04 04:00")
        one.read("2027-01-04 05:00", {"D0": "Closed"}, address=NEW, has_moved=known)
        assert one.lit() == (set() if known else {"D0"})
        rows = {"D0": "Closed", "D1": "Closed"}
        one.read("2027-01-04 05:05", rows, address=NEW, has_moved=known)
        assert one.lit() == ({"D1"} if known else set(rows))  # its address is kept since 5:00
    one = OneList()
    one.empties("2026-12-18 06:00", "2027-01-04 04:00")
    one.read("2027-01-04 05:00", {"D0": "Closed"}, has_moved=True)
    assert one.lit() == {"D0"}  # a read that does not say where it was moves nothing


def test_only_a_good_read_takes_the_new_address() -> None:
    ledger = Ledger(":memory:")
    ten = [row(f"SYNTHETIC D{n}") for n in range(10)]
    ledger.observe("s", Outcome.OK, at("2027-01-04 09:00"), ten, address=OLD)
    for outcome in (Outcome.ERROR, Outcome.BLOCKED, Outcome.LATE, Outcome.DEFERRED):
        assert not ledger.observe("s", outcome, at("2027-01-04 09:10"), address=NEW).moved
    few = [row("SYNTHETIC N0"), row("SYNTHETIC N1")]
    first = ledger.observe("s", Outcome.OK, at("2027-01-04 09:20"), few, address=NEW)
    assert (first.outcome, first.moved) == (Outcome.PARTIAL, False)
    second = ledger.observe("s", Outcome.OK, at("2027-01-04 09:25"), few, address=NEW)
    assert (second.outcome, second.moved) == (Outcome.OK, True)
    assert {e.lo for e in ledger.rows("s") if e.hi == at("2027-01-04 09:25")} == {None}
    more = [*few, row("SYNTHETIC N2")]
    third = ledger.observe("s", Outcome.OK, at("2027-01-04 09:30"), more, address=NEW)
    assert not third.moved
    assert ledger.rows("s")[-1].lo == at("2027-01-04 09:25")


def test_a_not_modified_answer_from_another_address_confirms_nothing() -> None:
    ledger = Ledger(":memory:")
    ledger.observe("s", Outcome.OK, at("2027-01-04 09:00"), [row("SYNTHETIC D0")], address=OLD)
    same = ledger.observe("s", Outcome.NOT_MODIFIED, at("2027-01-04 09:05"), address=OLD)
    assert same.outcome is Outcome.NOT_MODIFIED
    other = ledger.observe("s", Outcome.NOT_MODIFIED, at("2027-01-04 09:10"), address=NEW)
    assert other.outcome is Outcome.PARTIAL
    state = ledger.source("s")
    assert state is not None
    assert state.last_good_at == at("2027-01-04 09:05")


# --- the stored state --------------------------------------------------------------------------


@pytest.mark.parametrize("moves", ["2026-12-29 12:00", "2027-01-03 18:00"])
def test_a_ledger_from_before_the_digest_is_not_cold_and_sees_the_next_move(
    tmp_path: Path, moves: str
) -> None:
    path = tmp_path / "ledger.sqlite"
    one = OneList(Ledger(path))
    one.empties("2026-12-18 06:00", "2026-12-28 06:00")
    one.ledger.close()
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("ALTER TABLE sources DROP COLUMN address")  # as written before it
    one = OneList(Ledger(path), address=OLD)
    one.read("2026-12-28 12:00", {"D9": "Closed Tuesday"})  # the first read with the digest
    assert one.lit() == {"D9"}
    one.empties("2026-12-28 18:00", moves)
    one.ledger.close()  # a hand-over to the next run
    one = OneList(Ledger(path), address=OLD)
    after = datetime.fromisoformat(moves) + timedelta(minutes=30)
    one.read(f"{after:{CLOCK}}", _leftovers(), address=NEW)
    assert one.lit() == set()
    one.ledger.close()
    one = OneList(Ledger(path), address=OLD)
    one.stands(f"{after + timedelta(hours=3)}", "2027-01-04 04:30", _leftovers(), address=NEW)
    one.read("2027-01-04 05:00", {**_leftovers(), "D7": "Closed"}, address=NEW)
    assert one.lit() == {"D7"}


def test_code_from_before_the_digest_reads_and_writes_the_ledger(tmp_path: Path) -> None:
    path = tmp_path / "ledger.sqlite"
    ledger = Ledger(path)
    ledger.observe("s", Outcome.OK, at("2027-01-04 09:00"), [row("SYNTHETIC D0")], address=OLD)
    ledger.close()
    body = path.read_bytes()
    assert b"example.invalid" not in body  # the address never: some carry a key
    assert b"key=synthetic" not in body
    with closing(sqlite3.connect(path)) as db, db:  # the statements of the code before it
        assert db.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
        db.execute(
            "INSERT INTO sources (source_id, last_good_at, last_outcome, rows_last, pending)"
            " VALUES ('s', '2027-01-04T09:30:00+00:00', 'ok', 1, NULL) ON CONFLICT (source_id)"
            " DO UPDATE SET last_good_at = excluded.last_good_at,"
            " last_outcome = excluded.last_outcome, rows_last = excluded.rows_last, pending = NULL"
        )
        db.execute("INSERT INTO sources (source_id, last_outcome) VALUES ('t', 'error')")
    ledger = Ledger(path)  # and forward again: the digest is still the one last written
    found = [row("SYNTHETIC D0"), row("SYNTHETIC D1")]
    moved = ledger.observe("s", Outcome.OK, at("2027-01-04 10:00"), found, address=NEW)
    assert moved.moved
    assert not ledger.observe("t", Outcome.OK, at("2027-01-04 10:00"), found, address=NEW).moved


# --- the live pass -----------------------------------------------------------------------------


def _station(**changes: object) -> Station:
    body = station(SOURCE).model_dump(mode="json", exclude_unset=True)
    return Station.model_validate({**body, **changes}, strict=False)


def test_the_address_is_what_the_registry_reads() -> None:
    page = "https://example.invalid/closings"
    first, second = "https://example.invalid/a.json", "https://example.invalid/b.json"
    checked = {"checked_at": "2026-12-20T00:00:00Z", "page": page, "shows": "x", "method": "x"}
    plain = _station()
    moved = [
        plain,
        _station(page_url=first),
        _station(data_url=first),
        _station(data_url=second),
        _station(data_url=first, data_post='{"a":1}'),
        _station(page_check={**checked, "loads": [first]}),
        _station(page_check={**checked, "loads": [second]}),
        _station(export_url=first, archive_urls=[first]),
    ]
    assert len({list_address(entry) for entry in moved}) == len(moved)
    # the page beside a data file, and the order of what a page loads, are not where it is read
    assert list_address(_station(data_url=first, page_url=second)) == list_address(moved[2])
    assert list_address(_station(page_check={**checked, "loads": [second, first]})) == list_address(
        _station(page_check={**checked, "loads": [first, second]})
    )
    assert list_address(plain) == list_address(_station(evidence="SYNTHETIC again"))


def test_a_pass_lights_nothing_a_station_with_a_new_address_already_showed(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    now = at("2026-11-17 11:05")
    closed: tuple[SeenRow, ...] = (row("SYNTHETIC Alpha Elementary", "Closed due to snow"),)
    for data_url in (None, NEW):
        world = _world()
        _warm(world, A, now)
        folder = tmp_path / str(data_url is None)
        ingest = _ingest(world, folder)
        before = now - timedelta(minutes=3)
        assert ingest.run_pass([SourceRead(A, Outcome.EMPTY, before)], before).exit is Exit.OK
        world.stations[A] = _station(data_url=data_url)
        with caplog.at_level(logging.INFO, logger="snowlight.live.ingest"):
            report = ingest.run_pass([SourceRead(A, Outcome.OK, now, closed)], now)
        assert report.exit is Exit.OK
        assert _published(folder) == ({(0, "CLOSED")} if data_url is None else set())
    lines = [text for text in caplog.messages if text.startswith("ledger: ")]
    assert lines == [f"ledger: {A} first read at its new address"]


def test_a_station_moved_in_the_same_push_as_the_digest_lights_nothing_it_already_showed(
    tmp_path: Path,
) -> None:
    """The ledger was written by the code before the digest, at the old address."""
    now = at("2026-11-17 11:05")
    found: tuple[SeenRow, ...] = (row("SYNTHETIC Alpha Elementary", "Closed due to snow"),)
    former = {"former_urls": [{"url": OLD, "evidence": "SYNTHETIC"}], "archive_urls": [NEW, OLD]}
    for formerly in ({}, former):
        world = _world()
        _warm(world, A, now)
        (kept,) = world.ledger._db.execute("SELECT DISTINCT address FROM sources").fetchall()
        assert kept == (None,)
        world.stations[A] = _station(data_url=NEW, **formerly)
        folder = tmp_path / str(len(formerly))
        ingest = _ingest(world, folder)
        report = ingest.run_pass([SourceRead(A, Outcome.OK, now, found)], now)
        assert report.exit is Exit.OK
        assert _published(folder) == (set() if formerly else {(0, "CLOSED")})

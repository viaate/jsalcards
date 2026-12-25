"""The row ledger: keys, first sightings, cold starts, churn, flaps and partial reads (T1)."""

import sqlite3
from collections.abc import Sequence
from contextlib import closing
from datetime import timedelta
from pathlib import Path

import pytest

from live.world import ALPHA_DISTRICT, ALPHA_SCHOOL, World, at, lit, reasons, row
from snowlight.live.ledger import (
    NOT_KNOWN,
    Ledger,
    Outcome,
    SeenRow,
    Start,
    norm,
    row_key,
    seen_row,
)
from snowlight.sources.stations.model import RawRow

SECRET = b"synthetic-secret"


def _rows(count: int, text: str = "Closed") -> list[SeenRow]:
    return [row(f"SYNTHETIC Listing {number}", text) for number in range(count)]


def test_t1a_a_row_between_two_reads_is_dated_and_published() -> None:
    world = World()
    world.read(at("2026-11-16 20:00"), [])
    world.read(at("2026-11-17 11:00"), [])
    world.read(at("2026-11-17 11:05"), [row(ALPHA_SCHOOL)])
    (entry,) = world.ledger.rows("gray-synthetic")
    assert entry.lo == at("2026-11-17 11:00")
    assert entry.hi == at("2026-11-17 11:05")
    assert entry.start is Start.WARM
    merged = world.publish(at("2026-11-17 11:06"))
    assert lit(merged) == {(0, "2026-11-17"): "CLOSED"}
    (closing,) = merged.closings
    assert closing.announced_at == at("2026-11-17 11:05")  # watched within 15 min (owner Q6)


def test_t1b_a_re_read_never_moves_the_first_sighting() -> None:
    world = World()
    world.read(at("2026-11-17 11:00"), [])
    world.read(at("2026-11-17 11:05"), [row(ALPHA_SCHOOL)])
    for later in ("2026-11-17 17:00", "2026-11-18 11:00", "2026-11-20 11:00"):
        world.read(at(later), [row(ALPHA_SCHOOL)])
        (entry,) = world.ledger.rows("gray-synthetic")
        assert entry.hi == at("2026-11-17 11:05")
        assert entry.lo == at("2026-11-17 11:00")
        assert entry.last_seen == at(later)


def test_t1c_cold_start_withholds_undated_rows_and_page_stamps() -> None:
    world = World()
    page = RawRow(
        source_id="gray-synthetic",
        fetched_at=at("2026-11-17 11:05"),
        raw_name="SYNTHETIC Listing page",
        raw_status="Closed",
        raw_updated_text="Updated 11/17/2026 5:00 AM",
        raw_extra={"updated_scope": "page"},
    )
    stamped = RawRow(
        source_id="gray-synthetic",
        fetched_at=at("2026-11-17 11:05"),
        raw_name=ALPHA_DISTRICT,
        raw_status="Closed",
        raw_updated_text="11/17/2026 5:01 AM",
        raw_extra={"updated_scope": "row"},
    )
    stamped_row = seen_row(stamped, variant="synthetic", platform="gray", zone="America/Chicago")
    page_row = seen_row(page, variant="synthetic", platform="gray", zone="America/Chicago")
    assert page_row.row_stamp is None
    assert page_row.row_date == ""
    assert stamped_row.row_stamp == at("2026-11-17 11:01")
    world = World()
    world.matcher.table["SYNTHETIC Listing page"] = world.matcher.table[ALPHA_SCHOOL]
    world.read(
        at("2026-11-17 11:05"),
        [row(ALPHA_SCHOOL), row(ALPHA_SCHOOL, "Closed Monday"), page_row, stamped_row],
    )
    found = sorted(r for r in reasons(world.resolve()) if r is not None)
    assert found == ["unknown_start", "unknown_start", "unknown_start"]
    merged = world.publish(at("2026-11-17 11:06"))
    # The stamped district row lights its schools, except school 0: its own "Closed Monday"
    # (posted Tuesday) names a day the reader cannot place, so it stands against the
    # district's status.
    assert lit(merged) == {(1, "2026-11-17"): "CLOSED"}
    assert merged.counts["school_row_stands"] == 1
    assert {c.announced_at for c in merged.closings} == {at("2026-11-17 11:01")}


def test_t1d_case_and_spacing_changes_keep_keys() -> None:
    rows = _rows(50)
    changed = [
        row(f"  synthetic   LISTING {number} ", " closed. ") if number < 40 else rows[number]
        for number in range(50)
    ]
    ledger = Ledger(":memory:")
    assert [ledger.key("s", r) for r in rows] == [ledger.key("s", r) for r in changed]
    assert norm("  ¡Hello,   World! ") == "hello, world"


def test_t1e_churn_unknown_start_but_growth_is_warm() -> None:
    churn = Ledger(":memory:")
    churn.observe("s", Outcome.OK, at("2026-11-17 11:00"), _rows(10))
    renamed = [row(f"SYNTHETIC Other {number}") for number in range(10)]
    churn.observe("s", Outcome.OK, at("2026-11-17 11:05"), renamed)
    fresh = [r for r in churn.rows("s") if r.hi == at("2026-11-17 11:05")]
    assert len(fresh) == 10
    assert all(r.lo is None and r.start is Start.CHURN for r in fresh)
    growth = Ledger(":memory:")
    growth.observe("s", Outcome.OK, at("2026-11-17 11:00"), _rows(5))
    observed = growth.observe("s", Outcome.OK, at("2026-11-17 11:05"), _rows(300))
    assert not observed.churn
    new = [r for r in growth.rows("s") if r.hi == at("2026-11-17 11:05")]
    assert len(new) == 295
    assert all(r.lo == at("2026-11-17 11:00") for r in new)


def test_t1e_growth_publishes() -> None:
    world = World()
    world.read(at("2026-11-16 20:00"), [])
    world.read(at("2026-11-17 11:00"), _rows(5))
    world.read(at("2026-11-17 11:05"), [*_rows(5), row(ALPHA_SCHOOL)])
    assert lit(world.publish(at("2026-11-17 11:06"))) == {(0, "2026-11-17"): "CLOSED"}


def test_t1f_a_short_flap_keeps_the_first_sighting_a_long_one_does_not() -> None:
    ledger = Ledger(":memory:")
    ledger.observe("s", Outcome.OK, at("2026-11-17 10:00"), [])
    ledger.observe("s", Outcome.OK, at("2026-11-17 10:05"), _rows(1))
    ledger.observe("s", Outcome.OK, at("2026-11-17 10:10"), [])
    ledger.observe("s", Outcome.OK, at("2026-11-17 12:00"), [])
    ledger.observe("s", Outcome.OK, at("2026-11-17 12:30"), _rows(1))
    (entry,) = ledger.rows("s")
    assert entry.hi == at("2026-11-17 10:05")
    assert entry.absent_since is None
    other = row("SYNTHETIC Other listing")
    ledger.observe("s", Outcome.OK, at("2026-11-17 12:35"), [other])  # live: something new
    ledger.observe("s", Outcome.OK, at("2026-11-17 15:40"), [other])
    assert [r.gone for r in ledger.rows("s")] == [True, False]
    ledger.observe("s", Outcome.OK, at("2026-11-17 15:45"), [*_rows(1), other])
    entry = ledger.rows("s")[-1]
    assert entry.hi == at("2026-11-17 15:45")
    assert entry.lo == at("2026-11-17 15:40")
    assert not entry.gone


def test_t1f_a_partial_read_deletes_nothing_until_it_repeats() -> None:
    ledger = Ledger(":memory:")
    ledger.observe("s", Outcome.OK, at("2026-11-17 10:00"), _rows(10))
    observed = ledger.observe("s", Outcome.OK, at("2026-11-17 10:05"), _rows(4))
    assert observed.outcome is Outcome.PARTIAL
    assert all(r.absent_since is None for r in ledger.rows("s"))
    state = ledger.source("s")
    assert state is not None
    assert state.last_good_at == at("2026-11-17 10:00")
    assert state.last_outcome is Outcome.PARTIAL
    again = ledger.observe("s", Outcome.OK, at("2026-11-17 10:10"), _rows(4))
    assert again.outcome is Outcome.OK
    assert len([r for r in ledger.rows("s") if r.absent_since is not None]) == 6


OLD = [row(f"SYNTHETIC Listing {number:02d}", "Closed Monday") for number in range(80)]
"""Yesterday's long list, in the order the station lists it."""


def _new(number: int, words: str = "2 Hour Delay Tuesday") -> SeenRow:
    return row(f"SYNTHETIC Newcomer {number:02d}", words)


def _outcomes(*reads: Sequence[SeenRow]) -> tuple[Ledger, list[str]]:
    """A ledger that held :data:`OLD`, then read ``reads`` five minutes apart, and how each
    went."""
    ledger = Ledger(":memory:")
    ledger.observe("s", Outcome.OK, at("2027-01-12 10:00"), OLD)
    found = []
    for number, rows in enumerate(reads, 1):
        moment = at("2027-01-12 10:00") + timedelta(minutes=5 * number)
        outcome = Outcome.OK if rows else Outcome.EMPTY
        found.append(ledger.observe("s", outcome, moment, rows).outcome.value)
    return ledger, found


def test_a_long_list_replaced_by_a_new_one_that_grows_is_believed_at_its_second_read() -> None:
    ledger, found = _outcomes(
        [_new(0)], [_new(0), _new(1), _new(2)], [_new(number) for number in range(5)]
    )
    assert found == ["partial", "ok", "ok"]
    present = [entry for entry in ledger.rows("s") if entry.absent_since is None]
    assert len(present) == 5
    # dated from the last read that was believed, which did not hold them
    again = row(OLD[0].name, "2 Hour Delay Tuesday")
    ledger, _ = _outcomes([_new(0)], [_new(0), again])
    changed = ledger.row(ledger.key("s", again))
    assert changed is not None
    assert (changed.lo, changed.hi) == (at("2027-01-12 10:00"), at("2027-01-12 10:10"))


@pytest.mark.parametrize(
    "then",
    [
        [*OLD[:12], _new(0), _new(1)],  # a row added
        [*OLD[:12], _new(0, "Closed Tuesday")],  # a row reworded
        [*OLD[:11], row(OLD[11].name, "Closed Tuesday"), _new(0)],  # an old one reworded
        [*OLD[:12], _new(0)],  # as it was
    ],
)
def test_a_list_trimmed_to_a_few_rows_and_changed_at_every_read_is_believed(
    then: list[SeenRow],
) -> None:
    _, found = _outcomes([*OLD[:12], _new(0)], then)
    assert found == ["partial", "ok"]


def _cut(*, first: int, second: int, news: int = 0, added: int = 0) -> list[list[SeenRow]]:
    """The same long list cut short twice, after ``first`` and after ``second`` rows, with
    ``news`` new rows among its first ones and ``added`` more at the second read."""
    fresh = [_new(number) for number in range(news + added)]
    return [[*fresh[:news], *OLD][:first], [*fresh, *OLD][:second]]


@pytest.mark.parametrize("news", [0, 1, 3])
@pytest.mark.parametrize("added", [0, 2])
@pytest.mark.parametrize(("first", "second"), [(20, 38), (38, 20), (20, 25), (25, 20)])
def test_a_list_cut_short_twice_at_two_places_deletes_nothing(
    first: int, second: int, news: int, added: int
) -> None:
    ledger, found = _outcomes(*_cut(first=first, second=second, news=news, added=added))
    assert found == ["partial", "partial"]
    present = {entry.key for entry in ledger.rows("s") if entry.absent_since is None}
    assert present == {ledger.key("s", held) for held in OLD}


def test_an_old_row_that_comes_back_shows_the_first_smaller_read_was_cut_short() -> None:
    first = [_new(0), *OLD[:12]]
    _, found = _outcomes(first, [_new(0), _new(1), *OLD[:13]], [_new(0), _new(1), *OLD])
    assert found == ["partial", "partial", "ok"]


def test_an_empty_list_is_believed_only_when_seen_twice() -> None:
    _, found = _outcomes([], [_new(0)], [], [_new(0)], [_new(0), _new(1)])
    assert found == ["partial", "partial", "partial", "partial", "ok"]
    _, found = _outcomes([], [])
    assert found == ["partial", "empty"]
    _, found = _outcomes([_new(0)], [], [])
    assert found == ["partial", "partial", "empty"]


def test_an_old_copy_with_nothing_new_is_not_believed_for_changing() -> None:
    # rows the ledger knows from before the list it holds are no sign of a new list
    ledger = Ledger(":memory:")
    ledger.observe("s", Outcome.OK, at("2027-01-11 10:00"), [_new(number) for number in range(9)])
    ledger.observe("s", Outcome.OK, at("2027-01-12 10:00"), OLD)
    for minutes, count in ((5, 6), (10, 7), (15, 8)):
        found = ledger.observe(
            "s",
            Outcome.OK,
            at("2027-01-12 10:00") + timedelta(minutes=minutes),
            [_new(number) for number in range(count)],
        )
        assert found.outcome is Outcome.PARTIAL


def test_a_partial_read_kept_by_code_from_before_still_waits_for_the_same_rows() -> None:
    # that code kept a digest of the rows alone
    for then, outcome in (([_new(0)], Outcome.OK), ([_new(0), _new(1)], Outcome.PARTIAL)):
        ledger, _ = _outcomes([_new(0)])
        kept = ledger._db.execute("SELECT pending FROM sources").fetchone()[0]
        ledger._db.execute("UPDATE sources SET pending = ?", (kept.split()[0],))
        ledger._db.commit()
        assert ledger.observe("s", Outcome.OK, at("2027-01-12 10:10"), then).outcome is outcome


LEDGER = Ledger(":memory:")


def test_t1g_a_page_stamp_that_changes_every_read_keeps_keys() -> None:
    keys = set()
    for minute in range(0, 30, 5):
        raw = RawRow(
            source_id="fox-owned-synthetic",
            fetched_at=at(f"2026-11-17 11:{minute:02d}"),
            raw_name=ALPHA_DISTRICT,
            raw_status="Closed",
            raw_updated_text=f"Updated 5:{minute:02d} AM",
            raw_extra={"updated_scope": "page"},
        )
        seen = seen_row(raw, variant="synthetic", platform="fox-owned", zone="America/Chicago")
        assert seen.row_stamp is None
        keys.add(LEDGER.key("fox-owned-synthetic", seen))
    assert len(keys) == 1


def test_bad_reads_change_no_sightings_and_late_reads_are_ignored() -> None:
    ledger = Ledger(":memory:")
    assert ledger.observe("s", Outcome.ERROR, at("2026-11-17 10:00")).outcome is Outcome.ERROR
    ledger.observe("s", Outcome.OK, at("2026-11-17 10:05"), _rows(2))
    assert ledger.observe("s", Outcome.BLOCKED, at("2026-11-17 10:10")).outcome is Outcome.BLOCKED
    late = ledger.observe("s", Outcome.OK, at("2026-11-17 10:00"), _rows(3))
    assert late.outcome is Outcome.LATE
    assert len(ledger.rows("s")) == 2
    state = ledger.source("s")
    assert state is not None
    assert state.last_good_at == at("2026-11-17 10:05")


def test_cold_after_a_long_gap_and_pruning() -> None:
    ledger = Ledger(":memory:")
    ledger.observe("s", Outcome.OK, at("2026-11-10 10:00"), _rows(1))
    ledger.observe("s", Outcome.OK, at("2026-11-12 10:00"), _rows(2))
    second = [r for r in ledger.rows("s") if r.hi == at("2026-11-12 10:00")]
    assert second[0].lo is None
    assert second[0].start is Start.COLD
    ledger.observe("s", Outcome.EMPTY, at("2026-11-27 10:00"), [])  # unconfirmed
    ledger.observe("s", Outcome.EMPTY, at("2026-11-27 10:05"), [])
    assert ledger.rows("s") == []
    assert ledger.good_reads("s") == [at("2026-11-27 10:05")]


def test_fetch_state_and_derived_store() -> None:
    ledger = Ledger(":memory:")
    ledger.set_fetch_state(
        "s", blocked_until=at("2026-11-18 10:00"), etag='"x"', next_due=at("2026-11-17 10:05")
    )
    state = ledger.source("s")
    assert state is not None
    assert state.blocked_until == at("2026-11-18 10:00")
    assert state.etag == '"x"'
    assert state.last_good_at is None
    ledger.observe("s", Outcome.OK, at("2026-11-17 10:00"), _rows(1))
    key = ledger.rows("s")[0].key
    ledger.store_derived(key, "v1", {"a": 1})
    assert ledger.derived(key, "v1") == {"a": 1}
    assert ledger.derived(key, "v2") is None
    assert ledger.row(key) is not None
    assert [s.source_id for s in ledger.sources()] == ["s"]
    ledger.close()


def test_the_key_names_source_name_section_words_and_row_date() -> None:
    base = row_key(SECRET, "s", "SYNTHETIC A", None, "Closed", row_date="")
    assert base == row_key(SECRET, "s", "synthetic a", "", "closed", row_date="")
    assert base != row_key(SECRET, "t", "SYNTHETIC A", None, "Closed", row_date="")
    assert base != row_key(SECRET, "s", "SYNTHETIC A", "Private", "Closed", row_date="")
    assert base != row_key(SECRET, "s", "SYNTHETIC A", None, "Closed Monday", row_date="")
    assert base != row_key(SECRET, "s", "SYNTHETIC A", None, "Closed", row_date="2026-11-17")
    assert base != row_key(b"another-secret", "s", "SYNTHETIC A", None, "Closed", row_date="")


@pytest.mark.parametrize(
    ("back", "known"),
    [
        ("2026-11-17 13:55", False),  # a flap: it was never gone
        ("2026-11-17 14:05", True),
        ("2026-11-19 11:00", True),
    ],
)
def test_a_new_appearance_keeps_when_its_words_were_last_on_the_list(
    back: str, known: bool
) -> None:
    ledger = Ledger(":memory:")
    closed, late = row(ALPHA_SCHOOL, "Closed"), row(ALPHA_SCHOOL, "2 Hour Delay")
    others = _rows(12)
    for clock, line in (("10:00", closed), ("10:55", closed), ("11:00", late)):
        ledger.observe("s", Outcome.OK, at(f"2026-11-17 {clock}"), [line, *others])
    ledger.observe("s", Outcome.OK, at(back) - timedelta(minutes=1), [late, *others])
    ledger.observe("s", Outcome.OK, at(back), [closed, *others])
    entry, replaced = (ledger.row(ledger.key("s", line)) for line in (closed, late))
    assert entry is not None
    assert replaced is not None
    assert entry.back_from == (at("2026-11-17 10:55") if known else None)
    assert replaced.back_from is None


def test_a_ledger_from_before_the_last_time_was_kept_opens_with_its_rows(tmp_path: Path) -> None:
    path = tmp_path / "ledger.sqlite"
    ledger = Ledger(path)
    ledger.observe("s", Outcome.OK, at("2026-11-17 11:00"), [row(ALPHA_SCHOOL)])
    ledger.close()
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("ALTER TABLE rows DROP COLUMN back_from")
    reopened = Ledger(path)
    (entry,) = reopened.rows("s")
    assert (entry.hi, entry.back_from) == (at("2026-11-17 11:00"), NOT_KNOWN)
    reopened.close()

"""A list that clears yesterday's rows while new ones keep arriving is taken on its second
short read; a page cut short at two different lengths still is not. SYNTHETIC rows only."""

from collections.abc import Sequence
from dataclasses import replace
from datetime import timedelta
from pathlib import Path

import pytest

from live.test_ingest import A, B, _ingest, _published, _warm, _world
from live.world import ALPHA_SCHOOL, at, row
from snowlight.live.ingest import SourceRead
from snowlight.live.ledger import Ledger, Outcome, SeenRow
from snowlight.schemas.live import ClosingsFile

START = at("2026-11-17 22:00")
OLD = [row(f"SYNTHETIC Listing {number}", "Closed Tuesday") for number in range(160)]
NEW = [row(f"SYNTHETIC Newcomer {number}", "Closed Wednesday") for number in range(60)]


def _outcomes(*reads: Sequence[SeenRow], ledger: Ledger | None = None) -> list[str]:
    """The outcomes of ``reads``, 5 minutes apart, after a good read of :data:`OLD`."""
    ledger = ledger or Ledger(":memory:")
    ledger.observe("s", Outcome.OK, START, OLD)
    return [
        ledger.observe("s", Outcome.OK, START + timedelta(minutes=5 * step), rows).outcome.value
        for step, rows in enumerate(reads, start=1)
    ]


@pytest.mark.parametrize("kept", [0, 5, 20])
@pytest.mark.parametrize("a_read", [1, 3, 8])
def test_a_list_that_clears_while_rows_arrive_is_taken_on_its_second_short_read(
    kept: int, a_read: int
) -> None:
    ledger = Ledger(":memory:")
    reads = [[*OLD[:kept], *NEW[: a_read * step]] for step in (1, 2, 3)]
    assert _outcomes(*reads, ledger=ledger) == ["partial", "ok", "ok"]
    present = [entry for entry in ledger.rows("s") if entry.absent_since is None]
    assert len(present) == kept + 3 * a_read


def test_the_old_listings_may_come_back_with_new_words() -> None:
    again = [replace(old, text="Closed Wednesday") for old in OLD[20:30]]
    assert _outcomes([*OLD[:20]], [*OLD[:20], *again]) == ["partial", "ok"]
    # and a kept row may change its words between the two reads
    changed = [replace(OLD[0], text="Closed Wednesday"), *OLD[1:20], NEW[0]]
    assert _outcomes(OLD[:20], changed) == ["partial", "ok"]


def test_an_emptied_list_is_taken_with_its_first_new_rows_or_empty_twice() -> None:
    assert _outcomes([], NEW[:2]) == ["partial", "ok"]
    assert _outcomes([], []) == ["partial", "ok"]


@pytest.mark.parametrize(
    "cuts",
    [
        (40, 70),  # a longer cut brings back rows the first one dropped
        (70, 40),
        (70, 68),  # a little shorter: nearly the same rows, still not the same
        (68, 70),
        (0, 40),
        (40, 0),
        (70, 60, 50, 40),
    ],
)
def test_a_page_cut_at_different_lengths_deletes_nothing(cuts: tuple[int, ...]) -> None:
    ledger = Ledger(":memory:")
    assert _outcomes(*(OLD[:cut] for cut in cuts), ledger=ledger) == ["partial"] * len(cuts)
    assert all(entry.absent_since is None for entry in ledger.rows("s"))
    # the same with a new row on top at every read, as on a storm evening
    ledger = Ledger(":memory:")
    reads = [[*NEW[:step], *OLD[:cut]] for step, cut in enumerate(cuts, start=1)]
    assert _outcomes(*reads, ledger=ledger) == ["partial"] * len(cuts)
    assert len(ledger.rows("s")) == len(OLD)


def test_no_row_of_the_read_that_takes_a_short_list_is_dated_from_the_short_read() -> None:
    ledger = Ledger(":memory:")
    assert _outcomes(NEW[:2], NEW[:5], NEW[:6], ledger=ledger) == ["partial", "ok", "ok"]
    second, third = (START + timedelta(minutes=5 * step) for step in (2, 3))
    found = {entry.key: entry for entry in ledger.rows("s")}
    starts = [found[ledger.key("s", new)] for new in NEW[:6]]
    # up when the list cleared, or added since: old rows under new keys look the same, so none
    # has a time; the resolver may date the added ones by the day their words name
    assert [(entry.lo, entry.start.value) for entry in starts[:2]] == [(None, "churn")] * 2
    assert [(entry.lo, entry.start.value) for entry in starts[2:5]] == [(None, "cold")] * 3
    assert (starts[5].lo, starts[5].hi) == (second, third)
    # a listing the first short read held in other words is not new to it
    ledger = Ledger(":memory:")
    reworded = [replace(NEW[0], text="Closed Wednesday, snow"), NEW[1]]
    assert _outcomes(NEW[:2], reworded, ledger=ledger) == ["partial", "ok"]
    entry = ledger.row(ledger.key("s", reworded[0]))
    assert entry is not None
    assert (entry.lo, entry.start.value) == (None, "churn")


@pytest.mark.parametrize(
    ("words", "posted"),
    [
        ("Closed", "2026-11-17 11:00"),
        ("Closed Today", "2026-11-17 11:00"),
        ("Closed due to snow", "2026-11-17 11:00"),
        ("Closed Tuesday", "2026-11-17 11:00"),
        ("Closed Wednesday", "2026-11-11 11:00"),  # last week's Wednesday
    ],
)
@pytest.mark.parametrize("first", [0, 5])
def test_old_rows_back_under_a_new_heading_light_nothing(
    tmp_path: Path, words: str, posted: str, first: int
) -> None:
    """Old rows stay up; on Wednesday morning one read finds the list blank (or cut), and the
    next finds under half of the same rows under a new heading."""
    start, morning = at(posted), at("2026-11-18 10:00")
    world = _world()
    world.read(start - timedelta(days=9), [], source=A)
    _warm(world, A, start)
    ingest = _ingest(world, tmp_path)
    ingest.boosted = lambda _source, _now: True
    old = [row(ALPHA_SCHOOL, words), *(row(f"SYNTHETIC Listing {n}", words) for n in range(40))]
    now = start
    while now < morning:
        world.ledger.observe(A, Outcome.OK, now, old)
        now += timedelta(hours=1)
    ingest.run_pass([SourceRead(A, Outcome.OK, now, tuple(old))], now)
    assert _published(tmp_path) == set()
    again = [replace(entry, section="Closings") for entry in old]
    reads = [again[20 : 20 + first], *([[*again[20 : 20 + first], *again[:15]]] * 3)]
    for step, rows in enumerate(reads):
        now = morning + timedelta(minutes=5 * (step + 1))
        outcome = Outcome.OK if rows else Outcome.EMPTY
        ingest.run_pass([SourceRead(A, outcome, now, tuple(rows))], now)
        assert _published(tmp_path) == set(), f"read {step}"
    state = world.ledger.source(A)
    assert state is not None
    assert state.rows_last == len(reads[-1])  # the shorter list was taken


def test_the_whole_list_back_after_a_cut_page_loses_nothing() -> None:
    ledger = Ledger(":memory:")
    assert _outcomes(OLD[:5], [*OLD, NEW[0]], ledger=ledger) == ["partial", "ok"]
    assert all(entry.absent_since is None for entry in ledger.rows("s"))


def test_a_pending_digest_of_older_code_matches_no_read(tmp_path: Path) -> None:
    ledger = Ledger(tmp_path / "ledger.sqlite")
    ledger.observe("s", Outcome.OK, START, OLD)
    with ledger._db:
        ledger._db.execute("UPDATE sources SET pending = ?", ("0" * 64,))
    later = [START + timedelta(minutes=5 * step) for step in (1, 2)]
    assert ledger.observe("s", Outcome.EMPTY, later[0]).outcome is Outcome.PARTIAL
    assert ledger.observe("s", Outcome.EMPTY, later[1]).outcome is Outcome.EMPTY
    ledger.close()


def test_lit_rows_stay_lit_and_new_districts_light_through_a_rollover(tmp_path: Path) -> None:
    """The whole pass: a school lit for Wednesday before the list clears Tuesday's rows is
    lit at every pass after it, and a school not on the old list lights from the second
    short read on when its words name the day."""
    world = _world()
    world.read(START - timedelta(days=9), [], source=A)  # the ledger has watched for a week
    _warm(world, A, START)
    ingest = _ingest(world, tmp_path)
    ingest.boosted = lambda _source, _now: True  # an alert: a list is held 45 minutes
    lit = row(ALPHA_SCHOOL, "Closed Wednesday")
    before = [*OLD[:40], lit]
    ingest.run_pass([SourceRead(A, Outcome.OK, START, tuple(before))], START)
    assert _published(tmp_path) == {(0, "CLOSED")}
    newcomer = row("SYNTHETIC Eastern School", "Closed Wednesday")
    for step in range(1, 16):
        now = START + timedelta(minutes=5 * step)
        rows = (lit, *([newcomer] if step > 1 else []), *NEW[:step])
        ingest.run_pass([SourceRead(A, Outcome.OK, now, rows)], now)
        expected = {(0, "CLOSED")} if step == 1 else {(0, "CLOSED"), (10, "CLOSED")}
        assert _published(tmp_path) == expected, f"{5 * step} minutes after the list cleared"


@pytest.mark.parametrize(
    ("again_from", "sizes"),
    [("2026-11-18 00:05", (0, 10, 41, 41)), ("2026-11-18 11:05", (0, 15, 29, 41, 41))],
    ids=["evening", "next-morning"],
)
def test_old_rows_that_come_back_in_steps_under_a_new_heading_light_nothing(
    tmp_path: Path, again_from: str, sizes: tuple[int, ...]
) -> None:
    """Tuesday morning's bare "Closed" rows: a blank read, then some of them under a new
    heading, then the rest. None of them is a closing for Wednesday."""
    now, back = at("2026-11-17 11:30"), at(again_from)
    world = _world()
    _warm(world, A, now)
    ingest = _ingest(world, tmp_path)
    ingest.boosted = lambda _source, _now: True
    old = [*(row(f"SYNTHETIC Listing {n}") for n in range(40)), row(ALPHA_SCHOOL)]
    while now < back:
        ingest.run_pass([SourceRead(A, Outcome.OK, now, tuple(old))], now)
        now += timedelta(minutes=30)
    again = [replace(entry, section="Closings") for entry in old]
    for step, size in enumerate(sizes):
        now = back + timedelta(minutes=5 * step)
        outcome = Outcome.OK if size else Outcome.EMPTY
        ingest.run_pass([SourceRead(A, outcome, now, tuple(again[:size]))], now)
        data = (tmp_path / "host" / "v1-shadow" / "live" / "closings.json").read_bytes()
        days = {
            closing.day.isoformat() for closing in ClosingsFile.from_json_bytes(data).closings()
        }
        assert "2026-11-18" not in days, f"read {step}"


def test_a_row_moved_to_another_heading_is_no_newer_than_it_was(tmp_path: Path) -> None:
    """Another station's later "Open" stands: a new heading over the same words says nothing."""
    world = _world()
    for source in (A, B):
        _warm(world, source, START)
    ingest = _ingest(world, tmp_path)
    small = [row(ALPHA_SCHOOL, "Closed Wednesday"), row("SYNTHETIC Listing 0", "Closed Wednesday")]
    opened = [row(ALPHA_SCHOOL, "Open Wednesday")]
    moved = [replace(one, section="Closings") for one in small]
    seen = []
    for step, (mine, theirs) in enumerate(
        [(small, []), (small, opened), (moved, opened), (moved, opened)]
    ):
        now = START + timedelta(minutes=30 * step)
        reads = [SourceRead(A, Outcome.OK, now, tuple(mine))]
        reads.append(SourceRead(B, Outcome.OK if theirs else Outcome.EMPTY, now, tuple(theirs)))
        ingest.run_pass(reads, now)
        seen.append(_published(tmp_path))
    assert seen == [{(0, "CLOSED")}, set(), set(), set()]


@pytest.mark.parametrize("day_headings", [False, True])
def test_a_heading_that_names_the_day_makes_a_new_closing(
    tmp_path: Path, day_headings: bool
) -> None:
    """Tuesday's "Closed" leaves "Tuesday" at 5 PM, and the same words go up under "Wednesday"
    90 minutes later."""
    now = at("2026-11-17 22:00")
    world = _world()
    _warm(world, A, at("2026-11-17 11:30"))
    ingest = _ingest(world, tmp_path)
    ingest.boosted = lambda _source, _now: True
    first, second = ("Tuesday", "Wednesday") if day_headings else ("Schools", "Closings")
    others = [row(f"SYNTHETIC Listing {n}", "Closed Tuesday") for n in range(12)]
    morning = at("2026-11-17 11:30")
    while morning < now:
        world.ledger.observe(A, Outcome.OK, morning, [*others, row(ALPHA_SCHOOL, section=first)])
        morning += timedelta(minutes=30)
    for step in range(6):
        rows = others if step < 4 else [*others, row(ALPHA_SCHOOL, section=second)]
        ingest.run_pass([SourceRead(A, Outcome.OK, now, tuple(rows))], now)
        now += timedelta(minutes=30)
    data = (tmp_path / "host" / "v1-shadow" / "live" / "closings.json").read_bytes()
    days = {closing.day.isoformat() for closing in ClosingsFile.from_json_bytes(data).closings()}
    assert ("2026-11-18" in days) is day_headings


def test_a_school_listed_twice_stays_lit_when_both_headings_change(tmp_path: Path) -> None:
    world = _world()
    _warm(world, A, START)
    ingest = _ingest(world, tmp_path)
    others = [row(f"SYNTHETIC Listing {n}", "Closed Wednesday") for n in range(12)]
    now = START + timedelta(minutes=60)
    world.ledger.observe(A, Outcome.OK, START, others)
    world.ledger.observe(A, Outcome.OK, now - timedelta(minutes=5), others)
    for headings in (("North", "South"), ("Upper", "Lower"), ("Upper", "Lower")):
        rows = [*others, *(row(ALPHA_SCHOOL, section=heading) for heading in headings)]
        ingest.run_pass([SourceRead(A, Outcome.OK, now, tuple(rows))], now)
        assert _published(tmp_path) == {(0, "CLOSED")}, headings
        now += timedelta(minutes=60)

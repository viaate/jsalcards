"""One live pass, wired (SYNTHETIC world): every known source resolved, holds only for sources
read in this process, orphans darken only, the healthy share, and the read conversion."""

import json
import logging
from collections.abc import Sequence
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from live.github_fake import GitHubFake
from live.test_cli import Clock
from live.test_edition import OWN, Source
from live.world import (
    ALPHA,
    ALPHA_SCHOOL,
    CHICAGO,
    LOS_ANGELES,
    NEW_YORK,
    SPLIT,
    World,
    at,
    row,
    station,
)
from snowlight.live.cadence import Blocks
from snowlight.live.edition import EditionState, EditionWatch
from snowlight.live.ingest import Ingest, SourceRead, by_tomorrow
from snowlight.live.ledger import Outcome as ReadOutcome
from snowlight.live.merge import AdminStatus, Merged, OpenSignal
from snowlight.live.morning import MorningLog, slot_of
from snowlight.live.publish import Exit, LivePublisher
from snowlight.live.publishers import DirPublisher
from snowlight.live.reads import source_read
from snowlight.live.resolve import f5_reader
from snowlight.schemas.directory import DirectoryEdition
from snowlight.schemas.live import ClosingsFile
from snowlight.schemas.vocab import Status
from snowlight.sources.stations.fetch import RunResult
from snowlight.sources.stations.model import HealthStatus, RawRow, SourceHealth

A, B = "gray-synthetic", "gray-other"
EDITION = DirectoryEdition.model_validate(
    {**OWN.model_dump(mode="json"), "schools": 11, "districts": 6}
)


def _world() -> World:
    world = World()
    world.stations[B] = station(B)
    return world


def _ingest(
    world: World, tmp_path: Path, name: str = "run", due: frozenset[str] = frozenset({A})
) -> Ingest:
    publisher = LivePublisher(
        host=DirPublisher(tmp_path / "host"),
        directory=world.dir,
        state_dir=tmp_path / "state",
        internal_dir=tmp_path / "internal",
    )
    return Ingest(
        ledger=world.ledger,
        resolver=world.resolver(),
        stations=world.stations,
        publisher=publisher,
        watch=EditionWatch(own=EDITION, source=Source([EDITION])),
        internal_dir=tmp_path / name,
        due=due,
    )


def _published(tmp_path: Path) -> set[tuple[int, str]]:
    data = (tmp_path / "host" / "v1-shadow" / "live" / "closings.json").read_bytes()
    return {(c.school, c.status.name) for c in ClosingsFile.from_json_bytes(data).closings()}


def _warm(world: World, source: str, when: datetime) -> None:
    world.read(when - timedelta(days=1), [], source=source)
    world.read(when - timedelta(minutes=5), [], source=source)


CLOSED = (row(ALPHA_SCHOOL, "Closed due to snow"),)
RESCINDED = (row(ALPHA_SCHOOL, "Closing rescinded"),)


def test_a_pass_lights_what_it_reads(tmp_path: Path) -> None:
    world = _world()
    now = at("2026-11-17 11:05")
    _warm(world, A, now)
    ingest = _ingest(world, tmp_path)
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, CLOSED)], now)
    assert report.exit is Exit.OK
    assert _published(tmp_path) == {(0, "CLOSED")}
    assert (tmp_path / "run" / "health.json").is_file()


def test_a_retraction_from_a_source_not_read_since_the_start_still_darkens(
    tmp_path: Path,
) -> None:
    world = _world()
    morning = at("2026-11-17 11:05")
    _warm(world, A, morning)
    _warm(world, B, morning + timedelta(minutes=15))
    world.read(morning, list(CLOSED), source=A)
    world.read(morning + timedelta(minutes=15), list(RESCINDED), source=B)
    # A process that read both and resolved before it stopped: B's retraction is derived.
    world.resolve()
    ingest = _ingest(world, tmp_path)
    later = morning + timedelta(minutes=20)
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, later, CLOSED)], later)
    assert report.exit is Exit.OK
    assert _published(tmp_path) == set()


def test_a_row_never_derived_withholds_its_sources_states_until_it_is_read(
    tmp_path: Path,
) -> None:
    world = _world()
    morning = at("2026-11-17 11:05")
    _warm(world, A, morning)
    _warm(world, B, morning + timedelta(minutes=15))
    world.read(morning, list(CLOSED), source=A)
    # a process read B's retraction and stopped before it resolved it
    world.read(morning + timedelta(minutes=15), list(RESCINDED), source=B)
    ingest = _ingest(world, tmp_path)
    later = morning + timedelta(minutes=20)
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, later, CLOSED)], later)
    # B covers the school's state and may have taken it back: its states stay dark
    assert report.exit is Exit.OK
    assert _published(tmp_path) == set()
    health = json.loads((tmp_path / "run" / "health.json").read_text())
    assert health["withheld"]["source_unknown"] == 1
    assert report.counts["unknown_states"] == 5
    # B read again: its retraction is derived, and the closing stays dark
    again = later + timedelta(minutes=5)
    report = ingest.run_pass([SourceRead(B, ReadOutcome.OK, again, RESCINDED)], again)
    assert report.exit is Exit.OK
    assert _published(tmp_path) == set()
    # a row never derived and first seen more than 36 hours ago no longer holds anything
    world2 = _world()
    _warm(world2, B, morning)
    world2.read(morning, list(RESCINDED), source=B)
    ingest2 = _ingest(world2, tmp_path / "second")
    assert ingest2.undecided(morning + timedelta(hours=36)) == {B: 1}
    assert ingest2.undecided(morning + timedelta(hours=36, seconds=1)) == {}
    # a source the registry no longer lists is never read again: its rows are left out
    del world2.stations[B]
    assert ingest2.undecided(morning + timedelta(hours=1)) == {}


def test_a_row_never_derived_elsewhere_leaves_other_states_lit(tmp_path: Path) -> None:
    world = World()
    world.stations[B] = station(B, states=("WY",))
    morning = at("2026-11-17 11:05")
    _warm(world, A, morning)
    _warm(world, B, morning)
    world.read(morning, list(RESCINDED), source=B)  # never derived
    ingest = _ingest(world, tmp_path)
    later = morning + timedelta(minutes=5)
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, later, CLOSED)], later)
    assert report.exit is Exit.OK
    assert _published(tmp_path) == {(0, "CLOSED")}


def test_a_source_not_read_since_the_start_lights_nothing(tmp_path: Path) -> None:
    world = _world()
    morning = at("2026-11-17 11:05")
    _warm(world, B, morning)
    world.read(morning, list(CLOSED), source=B)
    world.resolve()  # the process that read it resolved it
    _warm(world, A, morning)
    ingest = _ingest(world, tmp_path)
    later = morning + timedelta(minutes=5)
    assert ingest.held(later)[B] is False
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, later, ())], later)
    assert report.exit is Exit.OK
    assert _published(tmp_path) == set()
    # once B is read in this process, its closing stands
    again = later + timedelta(minutes=5)
    ingest.run_pass([SourceRead(B, ReadOutcome.OK, again, CLOSED)], again)
    assert _published(tmp_path) == {(0, "CLOSED")}


def test_a_source_gone_from_the_registry_only_darkens(tmp_path: Path) -> None:
    world = _world()
    morning = at("2026-11-17 11:05")
    _warm(world, A, morning)
    _warm(world, "gray-retired", morning + timedelta(minutes=15))
    world.read(morning, list(CLOSED), source=A)
    world.stations["gray-retired"] = station("gray-retired")
    world.read(morning + timedelta(minutes=15), list(RESCINDED), source="gray-retired")
    world.resolve()  # derived while it was listed
    del world.stations["gray-retired"]
    ingest = _ingest(world, tmp_path)
    later = morning + timedelta(minutes=20)
    ingest.run_pass([SourceRead(A, ReadOutcome.OK, later, CLOSED)], later)
    assert _published(tmp_path) == set()
    # and its own closings would never light
    world2 = _world()
    _warm(world2, "gray-retired", morning)
    world2.stations["gray-retired"] = station("gray-retired")
    world2.read(morning, list(CLOSED), source="gray-retired")
    world2.resolve()
    del world2.stations["gray-retired"]
    _warm(world2, A, morning)
    ingest2 = _ingest(world2, tmp_path / "second")
    ingest2.run_pass([SourceRead(A, ReadOutcome.OK, later, ())], later)
    assert _published(tmp_path / "second") == set()


def test_the_healthy_share_counts_each_source_once_in_15_minutes(tmp_path: Path) -> None:
    world = _world()
    ingest = _ingest(world, tmp_path, due=frozenset({A, B, "gray-third"}))
    now = at("2026-11-17 11:05")
    ingest.observe(
        [
            SourceRead(A, ReadOutcome.ERROR, now - timedelta(minutes=20)),
            SourceRead(B, ReadOutcome.OK, now - timedelta(minutes=10), ()),
            SourceRead(A, ReadOutcome.OK, now - timedelta(minutes=5), ()),
            SourceRead("gray-third", ReadOutcome.BLOCKED, now - timedelta(minutes=1)),
        ]
    )
    assert ingest.healthy_share(now) == pytest.approx(2 / 3)
    # a source due and not read counts as not healthy; one read and not due does not count
    ingest.due = frozenset({A, B, "gray-fourth"})
    assert ingest.healthy_share(now) == pytest.approx(2 / 3)
    ingest.due = None  # the active stations of the registry: A and B
    assert ingest.healthy_share(now) == 1.0
    assert ingest.healthy_share(now + timedelta(hours=1)) == 0.0


def test_a_pass_with_nothing_healthy_is_refused(tmp_path: Path) -> None:
    world = _world()
    now = at("2026-11-17 11:05")
    ingest = _ingest(world, tmp_path)
    report = ingest.run_pass([SourceRead(A, ReadOutcome.ERROR, now)], now)
    assert (report.exit, report.refusals) == (Exit.REFUSED, ("health",))


def test_a_pass_counts_the_blocks_its_share_left_out(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    world = _world()
    now = at("2026-11-17 13:05")
    _warm(world, A, now)
    ingest = _ingest(world, tmp_path)
    ingest.morning = MorningLog(tmp_path / "state" / "morning")
    ingest.blocks = Blocks(
        frozenset({"synthetic-held", "synthetic-new"}), frozenset({"synthetic-held"}), 10
    )
    with caplog.at_level(logging.INFO, logger="snowlight.live.ingest"):
        report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, CLOSED)], now)
    assert report.exit is Exit.OK
    health = json.loads((tmp_path / "run" / "health.json").read_text())
    assert health["blocks"] == {"blocked": 2, "standing": 1, "left_out": 1, "cap": 10}
    line = next(r.getMessage() for r in caplog.records if r.getMessage().startswith("pass:"))
    assert line.endswith("; blocks: 2 blocked, 1 standing, 1 left out (cap 10)")
    found = ingest.morning.day(now.date())
    assert found is not None
    assert found.slots[slot_of(now)].left_out == 1
    # over the cap (2 blocked, cap 1) the standing block counts: none left out
    ingest.blocks = Blocks(
        frozenset({"synthetic-held", "synthetic-new"}), frozenset({"synthetic-held"}), 1
    )
    caplog.clear()
    later = now + timedelta(minutes=5)
    with caplog.at_level(logging.INFO, logger="snowlight.live.ingest"):
        ingest.run_pass([SourceRead(A, ReadOutcome.OK, later, CLOSED)], later)
    health = json.loads((tmp_path / "run" / "health.json").read_text())
    assert health["blocks"] == {"blocked": 2, "standing": 1, "left_out": 0, "cap": 1}
    line = next(r.getMessage() for r in caplog.records if r.getMessage().startswith("pass:"))
    assert line.endswith("; blocks: 2 blocked, 1 standing, 0 left out (cap 1)")


def test_a_pass_leaves_the_refused_re_reads_of_its_standing_blocks_out_of_its_own_reads(
    tmp_path: Path,
) -> None:
    good = [f"synthetic-ok-{n}" for n in range(10)]
    held = [f"synthetic-held-{n}" for n in range(8)]
    now = at("2026-11-17 13:05")

    def run(blocks: Blocks, name: str) -> tuple[Exit, float]:
        world = World()
        for sid in good + held:
            world.stations[sid] = station(sid)
            _warm(world, sid, now)
        ingest = _ingest(world, tmp_path / name, due=frozenset(good))
        ingest.blocks = blocks
        reads = [SourceRead(sid, ReadOutcome.OK, now, ()) for sid in good] + [
            SourceRead(sid, ReadOutcome.BLOCKED, now) for sid in held
        ]
        report = ingest.run_pass(reads, now)
        health = json.loads((tmp_path / name / "run" / "health.json").read_text())
        return report.exit, health["healthy_share"]

    # 8 standing blocks, refused again at their re-reads, under the cap: out of the own reads
    standing = frozenset(held)
    assert run(Blocks(standing, standing, 10), "under") == (Exit.OK, 1.0)
    # the same pass with nothing left out counts them: 10 good of 18, refused
    refused, share = run(Blocks(), "none")
    assert refused is Exit.REFUSED
    assert share == round(10 / 18, 4)  # health.json keeps 4 places
    # and over the cap (8 blocked, cap 7) every block counts, as before
    refused, share = run(Blocks(standing, standing, 7), "over")
    assert refused is Exit.REFUSED
    assert share == round(10 / 18, 4)  # health.json keeps 4 places


def _health(status: HealthStatus, **extra: object) -> SourceHealth:
    return SourceHealth.model_validate(
        {
            "source_id": A,
            "url": "https://example.invalid/closings",
            "checked_at": "2026-11-17T11:05:00Z",
            "status": status,
            "rows": 1 if status is HealthStatus.OK else 0,
            **(
                {"reason": "SYNTHETIC reason"}
                if status not in {HealthStatus.OK, HealthStatus.EMPTY}
                else {}
            ),
            **extra,
        }
    )


def _raw() -> RawRow:
    return RawRow.model_validate(
        {
            "source_id": A,
            "fetched_at": "2026-11-17T11:04:30Z",
            "raw_name": ALPHA_SCHOOL,
            "raw_status": "Closed",
            "raw_updated_text": None,
            "raw_extra": {},
        }
    )


@pytest.mark.parametrize(
    ("health", "outcome", "rows"),
    [
        (_health(HealthStatus.OK, variant="v"), ReadOutcome.OK, 1),
        (_health(HealthStatus.OK, not_modified=True), ReadOutcome.NOT_MODIFIED, 1),
        (_health(HealthStatus.EMPTY), ReadOutcome.EMPTY, 0),
        (_health(HealthStatus.ERROR, http_status=403), ReadOutcome.BLOCKED, 0),
        (_health(HealthStatus.ERROR, http_status=500), ReadOutcome.ERROR, 0),
        (_health(HealthStatus.STALE), ReadOutcome.ERROR, 0),
    ],
)
def test_station_reads_become_ledger_reads(
    health: SourceHealth, outcome: ReadOutcome, rows: int
) -> None:
    world = _world()
    result = RunResult(health=[health], rows=[_raw()])
    read = source_read(world.stations[A], result, world.dir)
    assert read is not None
    assert (read.outcome, len(read.rows)) == (outcome, rows)
    if rows:
        assert read.fetched_at == at("2026-11-17 11:04").replace(second=30)
        assert read.rows[0].name == ALPHA_SCHOOL


def test_a_skipped_station_gives_no_read() -> None:
    world = _world()
    skipped = RunResult(health=[_health(HealthStatus.SKIPPED)])
    assert source_read(world.stations[A], skipped, world.dir) is None
    assert source_read(world.stations[A], RunResult(), world.dir) is None


# --- live-403: the handshake reads the public files only when other content is deployed ------


def _on_github(world: World, tmp_path: Path, source: Source) -> tuple[Ingest, GitHubFake]:
    clock = Clock(at("2026-11-17 11:05"))
    fake = GitHubFake(clock)
    publisher = LivePublisher(
        host=fake.publisher(),
        directory=world.dir,
        state_dir=tmp_path / "state",
        internal_dir=tmp_path / "internal",
    )
    ingest = Ingest(
        ledger=world.ledger,
        resolver=world.resolver(),
        stations=world.stations,
        publisher=publisher,
        watch=EditionWatch(own=EDITION, source=source),
        internal_dir=tmp_path / "run",
        due=frozenset({A}),
    )
    return ingest, fake


def test_the_edition_check_reads_no_public_file_while_the_deploy_is_equal(
    tmp_path: Path,
) -> None:
    world = _world()
    now = at("2026-11-17 11:05")
    _warm(world, A, now)
    ingest, fake = _on_github(world, tmp_path, Source([EDITION]))
    assert ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, CLOSED)], now).exit is Exit.OK
    fake.log.clear()
    for minute in range(1, 5):
        verdict, blank = ingest.guard(now + timedelta(minutes=minute))
        assert (verdict.state, blank) == (EditionState.EQUAL, None)
    assert fake.log == []  # four 60-s checks, no host call (they were 8 reads)


def test_other_content_still_reads_both_prefixes_and_blanks_under_a_public_stamp(
    tmp_path: Path,
) -> None:
    """T13d through the lazy stamps: other content under the stamp a public file carries
    reads both prefixes' closings, and blanks the file under that stamp at once."""
    world = _world()
    now = at("2026-11-17 11:05")
    _warm(world, A, now)
    other = EDITION.model_copy(update={"content_sha256": "c" * 64})
    ingest, fake = _on_github(world, tmp_path, Source([EDITION, other]))
    assert ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, CLOSED)], now).exit is Exit.OK
    fake.log.clear()
    verdict, blank = ingest.guard(now + timedelta(minutes=1))
    assert verdict.state is EditionState.DIFFERENT
    assert verdict.blank == EDITION.stamp()
    assert [str(one) for one in fake.log[:2]] == [
        "GET contents/v1/live/closings.json",
        "GET contents/v1-shadow/live/closings.json",
    ]
    assert blank is not None
    assert blank.blank
    shown = ClosingsFile.from_json_bytes(fake.tree()["v1-shadow/live/closings.json"])
    assert shown.days == ()


# A closing of several days ------------------------------------------------------------------


def _several_days(world: World, name: str) -> SourceRead:
    """A list that says on Tuesday Jan 5 at 5:30 AM Central that ``name`` is closed for three
    days, read again since."""
    posted = at("2027-01-05 11:30")
    _warm(world, A, posted)
    rows = [row(name, "Closed Tuesday - Thursday")]
    world.read(posted, rows)
    return SourceRead(A, ReadOutcome.OK, posted, tuple(rows))


def _days(tmp_path: Path) -> dict[int, list[date]]:
    data = (tmp_path / "host" / "v1-shadow" / "live" / "closings.json").read_bytes()
    found: dict[int, list[date]] = {}
    for closing in ClosingsFile.from_json_bytes(data).closings():
        found.setdefault(closing.school, []).append(closing.day)
    return found


@pytest.mark.parametrize(
    ("name", "school", "zone"),
    [
        ("SYNTHETIC Eastern School", 10, NEW_YORK),
        (ALPHA_SCHOOL, 0, CHICAGO),
        ("SYNTHETIC Split School", 8, CHICAGO),  # Central and Mountain: the later day counts
        ("SYNTHETIC Pacific School", 7, LOS_ANGELES),
    ],
)
def test_a_closing_of_three_days_shows_its_schools_today_and_tomorrow_only(
    name: str, school: int, zone: str, tmp_path: Path
) -> None:
    """From 04:00 UTC the day after tomorrow of a school whose own midnight is still to come
    is tomorrow in the East: it waits for that midnight, and no pass is refused for it."""
    world = World(reader=f5_reader())
    read = _several_days(world, name)
    ingest = _ingest(world, tmp_path)
    closed = [date(2027, 1, 5), date(2027, 1, 6), date(2027, 1, 7)]
    now = at("2027-01-06 03:50")
    while now <= at("2027-01-06 08:20"):
        report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, read.rows)], now)
        assert (report.exit, report.refusals) == (Exit.OK, ()), now
        today = now.astimezone(ZoneInfo(zone)).date()
        wanted = [day for day in closed if today <= day <= today + timedelta(days=1)]
        assert _days(tmp_path) == {school: wanted}, now
        health = json.loads((tmp_path / "run" / "health.json").read_text())
        early = [day for day in closed if day > today + timedelta(days=1)]
        assert health["withheld"].get("out_of_window", 0) == len(early), now
        now += timedelta(minutes=10)


def _by_hand(
    school: int, nces_id: str, days: Sequence[date], set_at: datetime
) -> list[AdminStatus]:
    return [
        AdminStatus(
            school=school,
            nces_id=nces_id,
            day=day,
            status=Status.CLOSED,
            shift_minutes=None,
            clock_minute=None,
            set_at=set_at,
            level="district",
            key="synthetic",
        )
        for day in days
    ]


def test_a_manual_status_for_today_stands_beside_a_list_that_names_later_days(
    tmp_path: Path,
) -> None:
    world = World(reader=f5_reader())
    read = _several_days(world, "SYNTHETIC Pacific School")
    ingest = _ingest(world, tmp_path)
    today = date(2027, 1, 5)
    ingest.overrides = lambda now: _by_hand(7, "060000000001", [today], now - timedelta(hours=1))
    now = at("2027-01-06 05:00")  # 9 PM on Jan 5 in Los Angeles
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, read.rows)], now)
    assert (report.exit, report.refusals) == (Exit.OK, ())
    assert _days(tmp_path) == {7: [today, today + timedelta(days=1)]}


@pytest.mark.parametrize(
    ("name", "school", "nces_id", "by_hand", "shown"),
    [
        # the school's district is a zone east of it: its day began, the school's has an hour
        (ALPHA_SCHOOL, 0, ALPHA[0], (6, 7), (6, 7)),
        # the school's district is a zone west of it: its day has an hour, the school's began
        ("SYNTHETIC Eastern School", 10, "360000000001", (5, 6), (5, 6)),
        ("SYNTHETIC Eastern School", 10, "360000000001", (5,), (5, 6)),
    ],
)
def test_a_manual_status_outranks_a_list_day_that_cannot_stand_beside_it(  # noqa: PLR0913, PLR0917
    name: str,
    school: int,
    nces_id: str,
    by_hand: tuple[int, ...],
    shown: tuple[int, ...],
    tmp_path: Path,
) -> None:
    """A manual status is for today and tomorrow in its district's time zone, a list's in the
    school's own. Between the two midnights they can name three days: the file holds two."""
    world = World(reader=f5_reader())
    read = _several_days(world, name)
    ingest = _ingest(world, tmp_path)
    days = [date(2027, 1, day) for day in by_hand]
    ingest.overrides = lambda now: _by_hand(school, nces_id, days, now - timedelta(hours=1))
    now = at("2027-01-06 05:30")  # half past midnight Eastern, 11:30 PM Central
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, read.rows)], now)
    assert (report.exit, report.refusals) == (Exit.OK, ())
    assert _days(tmp_path) == {school: [date(2027, 1, day) for day in shown]}


@pytest.mark.parametrize(
    ("district", "own", "shown"),
    [(Status.CLOSED, None, False), (Status.DELAYED, None, False), (None, Status.CLOSED, True)],
)
def test_a_district_and_one_of_its_schools_can_have_opposite_manual_statuses(
    district: Status | None, own: Status | None, shown: bool, tmp_path: Path
) -> None:
    """The school's own beats its district's, and every pass goes on, uploads included."""
    world = World(reader=f5_reader())
    read = _several_days(world, "SYNTHETIC Pacific School")
    ingest = _ingest(world, tmp_path)
    now = at("2027-01-05 18:00")
    [status] = _by_hand(0, ALPHA[0], [date(2027, 1, 5)], now - timedelta(hours=1))
    minutes = 60 if district is Status.DELAYED else None
    both = [
        replace(status, status=district, shift_minutes=minutes),
        replace(status, status=own, level="school", key="its own"),
    ]
    given = list(both)
    ingest.overrides = lambda _now: given
    for _ in range(2):  # either way round
        report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, read.rows)], now)
        assert (report.exit, report.refusals) == (Exit.OK, ())
        assert (0 in _days(tmp_path)) is shown
        given.reverse()
        now += timedelta(minutes=20)


def test_a_district_status_its_school_overrides_takes_no_list_day_away(tmp_path: Path) -> None:
    """Only the manual status that wins stands in the file, so only it can crowd out a day."""
    world = World(reader=f5_reader())
    read = _several_days(world, ALPHA_SCHOOL)
    ingest = _ingest(world, tmp_path)
    now = at("2027-01-06 05:30")  # 11:30 PM on Jan 5 at the school, Jan 6 in its district
    [status] = _by_hand(0, ALPHA[0], [date(2027, 1, 7)], now - timedelta(hours=1))
    ingest.overrides = lambda _now: [
        status,
        replace(status, status=None, level="school", key="its own"),
    ]
    report = ingest.run_pass([SourceRead(A, ReadOutcome.OK, now, read.rows)], now)
    assert (report.exit, report.refusals) == (Exit.OK, ())
    assert _days(tmp_path) == {0: [date(2027, 1, 5), date(2027, 1, 6)]}


def test_an_open_statement_waits_for_its_schools_own_tomorrow_too() -> None:
    world = World()
    now = at("2027-01-06 05:30")
    opens = tuple(
        OpenSignal(
            school=8,
            nces_id=SPLIT,
            day=date(2027, 1, day),
            at=now - timedelta(hours=1),
            source_id=A,
            source_type=None,
            confidence=0.9,
        )
        for day in (5, 6, 7)
    )
    merged = Merged(
        closings=(), opens=opens, provenance=(), withheld={}, breakers=(), fast_vanishes=()
    )
    found = by_tomorrow(merged, world.dir, now)
    assert [signal.day.day for signal in found.opens] == [5, 6]
    assert found.withheld == {"out_of_window": 1}
    assert by_tomorrow(found, world.dir, now) is found

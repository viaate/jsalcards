"""The spike hold (G12e) on the ingest the live run builds (``build_parts`` itself): a storm
under alerts publishes at once, a real rise without them is held one pass though a few of its
schools changed meanwhile, and wrong rows that change from pass to pass stay held. SYNTHETIC
schools and statuses; no network."""

import argparse
import json
from collections.abc import Callable
from dataclasses import replace
from datetime import timedelta
from pathlib import Path

import polars as pl
import pytest

from live.test_edition import Source
from live.world import CHICAGO, StubMatcher, accepted, at, row
from snowlight.directory.zones import EDITION_KEYS, ZONES_FILE
from snowlight.listed import cli as listed_cli
from snowlight.listed.located import Gazetteer
from snowlight.listed.matching import MatcherSpec
from snowlight.live import cli, publish, resolve
from snowlight.live.edition import EditionWatch, own_edition
from snowlight.live.ingest import Ingest, SourceRead
from snowlight.live.ledger import Outcome, SeenRow
from snowlight.live.merge import AdminStatus
from snowlight.live.publish import Exit, Memory, PassReport
from snowlight.live.publishers import HostRefusal, HostRefusedError, PublishError
from snowlight.replays.cli import DEFAULT_ALIASES, DEFAULT_REGISTRY
from snowlight.schemas.directory import DirectoryEdition
from snowlight.schemas.vocab import Status
from snowlight.sources.stations.registry import load_registry

BIG, FEW, OTHER, NOWHERE = "2000001", "2000002", "2000003", "2000004"
SIZES = {BIG: 2100, FEW: 60, OTHER: 2100, NOWHERE: 2100}
COUNTY = {BIG: "20091", FEW: "20091", OTHER: "20173", NOWHERE: None}
NAME = {district: f"SYNTHETIC District {district}" for district in SIZES}
START = at("2027-01-05 10:55")  # a Tuesday morning


def _files(folder: Path) -> None:
    """A SYNTHETIC built directory: its schools, zones and edition."""
    schools = [
        {
            "id": f"{district}{number:05d}",
            "state": "KS",
            "kind": "public",
            "status": "Open",
            "county_fips": COUNTY[district],
            "name": f"SYNTHETIC School {district} {number}",
            "district_id": district,
            "level": "Elementary",
            "school_type": "Regular School",
        }
        for district, count in SIZES.items()
        for number in range(count)
    ]
    frame = pl.DataFrame(schools).with_row_index("index")
    edition = DirectoryEdition.from_json_bytes(
        json.dumps(
            {
                "schema_version": 1,
                "generated_on": "2026-12-20",
                "schools": len(schools),
                "districts": len(SIZES),
                "content_sha256": "0" * 64,
            }
        ).encode()
    )
    (folder / "schools").mkdir(parents=True)
    (folder / "schools" / "edition.json").write_bytes(edition.to_json_bytes())
    frame.write_parquet(folder / "schools.parquet")
    pl.DataFrame({"id": list(SIZES)}).write_parquet(folder / "districts.parquet")
    named = edition.model_dump(mode="json")
    pl.DataFrame({"index": range(len(schools)), "zones": [[CHICAGO]] * len(schools)}).write_parquet(
        folder / ZONES_FILE,
        metadata={key: str(named[field]) for field, key in EDITION_KEYS.items()},
    )


class Run:
    """The parts ``build_parts`` made, and one station's list read into them."""

    def __init__(self, parts: cli.Parts, source: str, second: str) -> None:
        self.parts, self.source, self.second, self.now = parts, source, second, START
        self.unread: frozenset[str] = frozenset()  # sources due that no pass reads
        for before in (timedelta(days=1), timedelta(minutes=5)):
            for one in (source, second):
                parts.ingest.ledger.observe(one, Outcome.OK, START - before, [])

    def alert(self, *counties: str) -> None:
        self.parts.reads.cadence.alerted = frozenset(counties)  # type: ignore[attr-defined]

    def next(self, **said: str) -> PassReport:
        """One pass, 5 minutes on, over the first list, which says ``said`` of each district."""
        return self.reads(**{self.source: said})

    def reads(self, **lists: dict[str, str] | None) -> PassReport:
        """One pass, 5 minutes on, that reads only ``lists``, each saying that of each district
        (``None``: its read fails)."""
        ingest, now = self.parts.ingest, self.now
        ingest.due = self.unread | {self.source}
        found = []
        for source, said in lists.items():
            rows: tuple[SeenRow, ...] = tuple(
                row(NAME[d[1:]], text) for d, text in (said or {}).items()
            )
            outcome = Outcome.ERROR if said is None else Outcome.OK
            found.append(SourceRead(source, outcome, now, rows))
        report = ingest.run_pass(found, now)
        self.now = now + timedelta(minutes=5)
        return report

    @property
    def lit(self) -> int:
        return len(self.parts.ingest.publisher.memory.lit)


@pytest.fixture
def run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Run:
    _files(tmp_path / "built")
    table = {
        NAME[d]: accepted(via=tuple(f"{d}{n:05d}" for n in range(count)))
        for d, count in SIZES.items()
    }
    # The matcher and the county outlines need the real directory and a download.
    monkeypatch.setattr(listed_cli, "nws_counties", lambda: None)
    monkeypatch.setattr(Gazetteer, "build", lambda *_args: None)
    monkeypatch.setattr(MatcherSpec, "build", lambda _self: None)
    monkeypatch.setattr(resolve, "matcher_fn", lambda *_args: StubMatcher(table))
    monkeypatch.setattr(
        cli,
        "make_watch",
        lambda _config, _env, site: EditionWatch(
            own=own_edition(site), source=Source([own_edition(site)])
        ),
    )
    config = tmp_path / "live.yaml"
    config.write_text(
        f"host:\n  kind: dir\n  folder: {tmp_path / 'host'}\n"
        f"state:\n  kind: local\n  folder: {tmp_path / 'store'}\n"
        "site: https://synthetic.invalid\nsite_repository: synthetic/synthetic\n"
        "pass_minutes: 5\npush_every_minutes: 30\n"
        "edition_check_seconds: 60\nedition_max_wait_seconds: 120\n"
    )
    args = argparse.Namespace(
        directory=tmp_path / "built",
        site_data=tmp_path / "built",
        aliases=DEFAULT_ALIASES,
        registry=DEFAULT_REGISTRY,
        state=tmp_path / "state",
        internal=tmp_path / "internal",
        cache_dir=tmp_path / "cache",
    )
    registry = load_registry(DEFAULT_REGISTRY)
    source, second, *_ = sorted(
        sid for sid, s in registry.stations.items() if s.status == "active" and "KS" in s.states
    )
    parts = cli.build_parts(cli.LiveConfig.load(config), {"LIVE_PUBLISH": "on"}, args)
    return Run(parts, source, second)


CLOSED = "Closed Tuesday"


def test_a_big_rise_under_alerts_publishes_at_once(run: Run) -> None:
    run.alert("20091")  # set after the parts were built, as each pass's read of the feed does
    said = {"d2000001": CLOSED}
    assert run.reads(**{run.source: said, run.second: said}).refusals == ()
    assert run.lit == SIZES[BIG]


def test_a_big_rise_only_one_list_says_is_held_one_pass_under_alerts_too(run: Run) -> None:
    """A storm being there does not make one list right: it is read a second time first."""
    run.alert("20091", "20173")
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    assert run.next(d2000001="Open Tuesday").refusals == ()
    assert run.lit == 0
    assert run.next(d2000001="Open Tuesday", d2000003=CLOSED).refusals == ("spike_hold",)
    assert run.next(d2000001="Open Tuesday", d2000003=CLOSED).refusals == ()
    assert run.lit == SIZES[OTHER]


@pytest.mark.parametrize(
    ("district", "alerts"),
    [(BIG, ()), (OTHER, ("20091",)), (NOWHERE, ("20091", "20173"))],
    ids=["no-alert", "alert-elsewhere", "county-unknown"],
)
def test_a_big_rise_outside_the_alerts_is_held_one_pass(
    run: Run, district: str, alerts: tuple[str, ...]
) -> None:
    run.alert(*alerts)
    assert run.next(**{f"d{district}": CLOSED}).refusals == ("spike_hold",)
    assert run.lit == 0
    assert run.next(**{f"d{district}": CLOSED}).refusals == ()
    assert run.lit == SIZES[district]


def test_the_alerts_are_asked_at_each_pass(run: Run) -> None:
    ask: Callable[[int], bool] = run.parts.ingest.alerted
    first_other = SIZES[BIG] + SIZES[FEW]
    seen = []
    for counties in ((), ("20091",), ("20173",)):
        run.alert(*counties)
        seen.append((ask(0), ask(first_other), ask(sum(SIZES.values()))))
    assert seen == [(False, False, False), (True, False, False), (False, True, False)]


def test_a_held_rise_that_loses_a_few_schools_is_released(run: Run) -> None:
    assert run.next(d2000001=CLOSED, d2000002=CLOSED).refusals == ("spike_hold",)
    assert run.next(d2000001=CLOSED, d2000002="Open Tuesday").refusals == ()
    assert run.lit == SIZES[BIG]


def test_wrong_rows_that_change_from_pass_to_pass_stay_held(run: Run) -> None:
    opened = "Open Tuesday"
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    assert run.next(d2000001=opened, d2000003=CLOSED).refusals == ("spike_hold",)
    flood = run.next(d2000001=opened, d2000003=opened, d2000004=CLOSED)
    assert flood.refusals == ("spike_hold",)
    assert run.lit == 0


def test_a_rise_that_only_half_repeats_stays_held(run: Run) -> None:
    assert run.next(d2000001=CLOSED, d2000003=CLOSED).refusals == ("spike_hold",)
    half = run.next(d2000001=CLOSED, d2000003="Open Tuesday", d2000004=CLOSED)
    assert half.refusals == ("spike_hold",)
    assert run.lit == 0


@pytest.fixture
def among_many(monkeypatch: pytest.MonkeyPatch) -> None:
    """The run's many other lists read well, so one that fails refuses no pass (G12b)."""
    monkeypatch.setattr(Ingest, "gate_share", lambda *_args, **_kwargs: 1.0)


@pytest.mark.usefixtures("among_many")
@pytest.mark.parametrize("missed", ["unread", "failed"])
def test_a_held_rise_waits_for_its_own_lists_next_read(run: Run, missed: str) -> None:
    """A pass that does not read the list, or fails to, is no second look at it."""
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    lists: dict[str, dict[str, str] | None] = {} if missed == "unread" else {run.source: None}
    for _ in range(3):
        report = run.reads(**lists)
        assert (report.refusals, run.lit) == ((), 0)
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG]


@pytest.mark.usefixtures("among_many")
def test_a_rise_its_list_shows_only_once_never_lights(run: Run) -> None:
    """The ledger keeps rows that left their list through a short read and through their day:
    none of that is a second look, and the rest of the list goes up meanwhile."""
    few = {f"d{FEW}": CLOSED}
    assert run.next(**few).refusals == ()
    assert run.next(**few, d2000001=CLOSED, d2000003=CLOSED).refusals == ("spike_hold",)
    for _ in range(6):
        assert run.next(**few).refusals == ()
        assert run.lit == SIZES[FEW]


def test_one_unread_list_does_not_hold_the_others_rows(run: Run) -> None:
    both = {run.source: {"d2000001": CLOSED}, run.second: {"d2000003": CLOSED}}
    assert run.reads(**both).refusals == ("spike_hold",)
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG]
    assert run.reads(**both).refusals == ()
    assert run.lit == SIZES[BIG] + SIZES[OTHER]


def test_a_second_rise_beside_a_held_one_waits_for_its_own_next_read(run: Run) -> None:
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    assert run.next(d2000001=CLOSED, d2000003=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG]
    assert run.next(d2000001=CLOSED, d2000003=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG] + SIZES[OTHER]


@pytest.mark.usefixtures("among_many")
def test_a_failed_upload_does_not_start_the_hold_again(
    run: Run, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)

    def down(*_args: object, **_kwargs: object) -> None:
        raise PublishError("put: HTTP 502")

    with monkeypatch.context() as patch:
        patch.setattr(publish, "guarded_write", down)
        assert run.next(d2000001=CLOSED).exit is Exit.ERROR
    assert run.reads().refusals == ()  # no list is read: the look before counts
    assert run.lit == SIZES[BIG]


def test_a_host_refusal_of_the_admins_statuses_does_not_forget_the_hold(
    run: Run, monkeypatch: pytest.MonkeyPatch
) -> None:
    said = _admin(run)
    said += _by_hand(run, FEW, 1)
    until = run.now + timedelta(minutes=1)
    refusal = HostRefusal(status=429, reason="secondary_rate_limit", until=until)

    def limited(*_args: object, **_kwargs: object) -> None:
        raise HostRefusedError("put", refusal)

    with monkeypatch.context() as patch:
        patch.setattr(publish, "guarded_write", limited)
        assert run.next(d2000001=CLOSED).refusals == ("host",)
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG] + 1


def test_the_hold_goes_on_in_the_next_run(run: Run) -> None:
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    publisher = run.parts.ingest.publisher
    kept = Memory.load(publisher.memory_path)
    assert (kept.spike, kept.spike_at) == (publisher.memory.spike, START)
    publisher.memory = replace(kept, spike_at=None)  # as code from before the time wrote it
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == 0
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG]


def _by_hand(run: Run, district: str, count: int) -> list[AdminStatus]:
    """The admin's closed statuses for the first ``count`` schools of ``district``."""
    first = sum(size for other, size in SIZES.items() if other < district)
    return [
        AdminStatus(
            nces_id=f"{district}{number:05d}",
            school=first + number,
            day=run.now.date(),
            status=Status.CLOSED,
            shift_minutes=None,
            clock_minute=None,
            set_at=run.now,
            level="school",
            key="synthetic",
        )
        for number in range(count)
    ]


def _admin(run: Run) -> list[AdminStatus]:
    """The list the admin's statuses are read from, known (empty) after one pass."""
    said: list[AdminStatus] = []
    run.parts.ingest.overrides = lambda _now: said
    assert run.next().refusals == ()
    return said


def test_admin_statuses_shown_during_a_hold_do_not_start_it_again(run: Run) -> None:
    said = _admin(run)
    said += _by_hand(run, FEW, 1)
    held = run.next(d2000001=CLOSED)
    assert (held.refusals, run.lit) == (("spike_hold",), 1)  # the admin's alone
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG] + 1


@pytest.mark.parametrize("count", [400, 1800])
def test_held_schools_the_admin_lit_meanwhile_do_not_count_as_gone(run: Run, count: int) -> None:
    said = _admin(run)
    said += _by_hand(run, BIG, count)
    held = run.next(d2000001=CLOSED, d2000003=CLOSED)
    assert (held.refusals, run.lit) == (("spike_hold",), count)
    assert run.next(d2000001=CLOSED, d2000003=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG] + SIZES[OTHER]


def test_other_rows_are_held_after_the_admin_lit_every_held_school(run: Run) -> None:
    said = _admin(run)
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    said += _by_hand(run, BIG, SIZES[BIG])
    # The admin's statuses alone go up while the lists are refused for health.
    run.unread = frozenset({"synthetic-a", "synthetic-b"})
    assert run.next(d2000001=CLOSED).refusals == ("health",)
    assert run.lit == SIZES[BIG]
    run.unread = frozenset()
    assert run.next(d2000001=CLOSED, d2000003=CLOSED).refusals == ("spike_hold",)
    assert run.lit == SIZES[BIG]


def test_a_pass_refused_for_health_does_not_start_the_hold_again(run: Run) -> None:
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    run.unread = frozenset({"synthetic-a", "synthetic-b"})
    assert run.next(d2000001=CLOSED).refusals == ("health",)
    run.unread = frozenset()
    assert run.next(d2000001=CLOSED).refusals == ()
    assert run.lit == SIZES[BIG]


def test_other_rows_after_a_pass_refused_for_health_are_held(run: Run) -> None:
    assert run.next(d2000001=CLOSED).refusals == ("spike_hold",)
    run.unread = frozenset({"synthetic-a", "synthetic-b"})
    assert run.next(d2000001=CLOSED).refusals == ("health",)
    run.unread = frozenset()
    assert run.next(d2000001="Open Tuesday", d2000003=CLOSED).refusals == ("spike_hold",)
    assert run.lit == 0

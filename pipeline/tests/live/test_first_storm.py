"""The first storm after the winter break, from the lists to the phone (SYNTHETIC schools).

One made-up storm, Mon Jan 4 to Wed Jan 6, 2027, through the ingest the live run builds
(``build_parts``: ledger, real status reader, resolver, merge, gate, publisher), and after
every pass the real status sender over the files that pass published. Only the lists' rows,
the matcher's table, the accounts, the push service and the clock are made up; no network.
Each step looks at what a visitor's map and a phone would show.
"""

import argparse
import sys
from collections.abc import Callable, Collection, Iterable
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest

from live import test_spike_wiring
from live.lists import Where
from live.test_spike_wiring import Run, run  # noqa: F401 - the fixture: the parts a run builds
from live.world import CHICAGO, at, row, station
from snowlight.live import cli
from snowlight.live.carry import CARRY, finalize_carry
from snowlight.live.edition import own_edition
from snowlight.live.ingest import Ingest, SourceRead
from snowlight.live.ledger import Outcome
from snowlight.live.overrides import DeployedSchools
from snowlight.live.publish import PassReport
from snowlight.live.state import LocalStateStore
from snowlight.notify import cli as notify_cli
from snowlight.notify.sources import fresh
from snowlight.schemas.live import ClosingsFile, OpensFile

# pytest imports only the folder of the test it runs: the sender's fakes are one folder over.
sys.path.append(str(Path(__file__).resolve().parents[1]))
from notify.fakes import Browser, FakeD1, add_user, add_vapid, routed
from notify.test_cli import ARGS, ENV, database, opened

SCHOOLS = 56
"""Each district's schools."""
FIRST, DELAYED, ALONE, LATER, QUIET = 1, 4, 5, 42, 43
"""Closed from the first evening on; delayed and then closed; on one list only; closed on
Wednesday alone; never on a list."""
EARLY = range(1, 5)
PEAK = range(5, 42)
"""The districts that post while no list can be read: over the 2,000 school-days of the spike
hold at once."""
SECOND_DAY = (*range(1, 4), *range(6, 16), LATER, *range(16, 22))
DISTRICTS = {number: f"20{number:05}" for number in range(1, QUIET + 1)}
SIZES = dict.fromkeys(DISTRICTS.values(), SCHOOLS)
LISTS = tuple(f"gray-synthetic{number:02}" for number in range(24))
MON, TUE, WED, THU = (f"2027-01-0{day}" for day in (4, 5, 6, 7))
COUNTY = "20091"
central = Where("KS", "20", COUNTY, CHICAGO).at

type Shown = dict[tuple[int, str], str]


def _lists_of(district: int) -> frozenset[str]:
    """The lists a district's row is on: 4 of the 24, and one alone for :data:`ALONE`."""
    if district == ALONE:
        return frozenset(LISTS[:1])
    return frozenset(LISTS[(5 * district + 3 * step) % len(LISTS)] for step in range(4))


def _days(shown: Shown, day: str) -> dict[int, str]:
    return {district: status for (district, on), status in shown.items() if on == day}


def _all(districts: Iterable[int], status: str = "CLOSED") -> dict[int, str]:
    return dict.fromkeys(districts, status)


@dataclass
class Storm:
    """The lists, the reader, the published files and the phones."""

    args: argparse.Namespace
    build: Callable[[argparse.Namespace], cli.Parts]
    parts: cli.Parts
    folder: Path
    deployed: DeployedSchools
    alerted: frozenset[str] = frozenset()
    """The counties under a weather alert."""
    database: FakeD1 = field(default_factory=database)
    says: dict[int, str] = field(default_factory=dict)
    """What every list of a district says of it now."""
    lags: dict[str, dict[int, str]] = field(default_factory=dict)
    """Lists that still say what they said before."""
    phones: dict[int, Browser] = field(default_factory=dict)
    pushed: list[tuple[int, str, dict[str, Any]]] = field(default_factory=list)
    """Each push a phone got: its saved district, its topic and what it says."""

    def __post_init__(self) -> None:
        self._take(self.parts)
        add_vapid(self.database)
        for district in (FIRST, DELAYED, ALONE, 10, LATER, QUIET):
            phone = Browser.make(f"https://fcm.googleapis.com/fcm/send/{district}")
            school = f"{DISTRICTS[district]}{3:05}"
            add_user(self.database, f"u{district}", [(school, "SYNTHETIC School")], [phone])
            self.phones[district] = phone

    @property
    def ingest(self) -> Ingest:
        return self.parts.ingest

    def _take(self, parts: cli.Parts) -> None:
        """Read made-up lists with ``parts`` in place of the registry's."""
        self.parts = parts
        parts.ingest.stations = {name: station(name, states=("KS",)) for name in LISTS}
        self.alert(*self.alerted)

    def alert(self, *counties: str) -> None:
        self.alerted = frozenset(counties)
        self.parts.reads.cadence.alerted = self.alerted  # type: ignore[attr-defined]

    def go(
        self, when: str, *, down: Collection[str] = (), only: Collection[str] = LISTS
    ) -> PassReport:
        """One pass at a Central time over the lists ``only``, those ``down`` not answering,
        and the sender's pass after it."""
        now = central(when)
        self.ingest.due = frozenset(only)
        reads = []
        for name in only:
            says = self.lags.get(name, self.says)
            rows = tuple(
                row(f"SYNTHETIC District {DISTRICTS[district]}", text)
                for district, text in says.items()
                if name in _lists_of(district)
            )
            outcome = Outcome.OK if rows else Outcome.EMPTY
            reads.append(
                SourceRead(name, Outcome.ERROR, now)
                if name in down
                else SourceRead(name, outcome, now, rows)
            )
        report = self.ingest.run_pass(reads, now, started=now)
        world = notify_cli.World(
            env=lambda: ENV,
            client=lambda: routed(self.database, self._push),
            files=lambda _config, _env, _client: (
                self._file("closings").read_bytes(),
                self._file("opens").read_bytes(),
            ),
            schools=lambda _config, _env: self.deployed,
            clock=lambda: now + timedelta(seconds=30),
            pause=0,
        )
        assert notify_cli.run_status(ARGS, world) == 0
        return report

    def _push(self, request: httpx.Request) -> httpx.Response:
        district = int(request.url.path.rsplit("/", 1)[1])
        said = opened(self.phones[district], request.content)
        self.pushed.append((district, request.headers["Topic"], said))
        return httpx.Response(201)

    def told(self) -> list[tuple[int, str, str]]:
        """Each push since the last look: the saved district, the day and the status."""
        found = [(district, said["day"], said["status"]) for district, _topic, said in self.pushed]
        self.pushed.clear()
        return sorted(found)

    def _file(self, name: str) -> Path:
        return self.folder / "host" / "v1" / "live" / f"{name}.json"

    def map(self, when: str) -> Shown:
        """What a visitor at ``when`` sees: the file is fresh, and each district shows one
        status on all its schools or none."""
        file = ClosingsFile.from_json_bytes(self._file("closings").read_bytes())
        assert fresh(file.generated_at, central(when)), f"the file is old at {when}"
        found: dict[tuple[int, str], list[str]] = {}
        for closing in file.closings():
            where = (closing.school // SCHOOLS + 1, closing.day.isoformat())
            found.setdefault(where, []).append(closing.status.name)
        assert all(len(said) == SCHOOLS and len(set(said)) == 1 for said in found.values())
        return {where: said[0] for where, said in found.items()}

    def opens(self) -> set[int]:
        """The districts the published files say are open."""
        file = OpensFile.from_json_bytes(self._file("opens").read_bytes())
        return {item.school // SCHOOLS + 1 for item in file.opens}

    def hand_over(self, when: str) -> None:
        """The run ends, its state is pushed, and a successor pulls it."""
        old, state = self.args, self.folder / "successor"
        self.ingest.ledger.close()
        assert finalize_carry(old.state / CARRY).startswith("carry final: ")
        store = LocalStateStore(self.folder / "store")
        store.push(old.state)
        store.pull(state)
        self.args = argparse.Namespace(**{**vars(old), "state": state})
        self._take(self.build(self.args))
        # as at its start, but on the storm's clock
        self.ingest.start_carry(state / CARRY, central(when))


@pytest.fixture
def small(monkeypatch: pytest.MonkeyPatch) -> list[tuple[Any, ...]]:
    """This storm's directory in place of ``run``'s own; the arguments of each build."""
    for name, value in {
        "SIZES": SIZES,
        "COUNTY": dict.fromkeys(SIZES, COUNTY),
        "NAME": {district: f"SYNTHETIC District {district}" for district in SIZES},
        "START": at("2026-12-22 18:00"),
    }.items():
        monkeypatch.setattr(test_spike_wiring, name, value)
    built: list[tuple[Any, ...]] = []
    real = cli.build_parts

    def build(*args: Any) -> cli.Parts:
        built.append(args)
        return real(*args)

    monkeypatch.setattr(cli, "build_parts", build)
    return built


@pytest.fixture
def storm(
    small: list[tuple[Any, ...]],
    run: Run,  # noqa: F811 - the fixture
    tmp_path: Path,
) -> Storm:
    [(config, env, args)] = small
    edition = own_edition(args.site_data)
    ids = tuple(f"{district}{number:05}" for district in SIZES for number in range(SCHOOLS))
    deployed = DeployedSchools(
        stamp=edition.stamp(),
        content_sha256=edition.content_sha256,
        school_ids=ids,
        district_ids=tuple(SIZES),
        district_of=tuple(number // SCHOOLS for number in range(len(ids))),
        zones=(CHICAGO,) * len(SIZES),
    )
    return Storm(
        args=args,
        build=lambda later: cli.build_parts(config, env, later),
        parts=run.parts,
        folder=tmp_path,
        deployed=deployed,
    )


def _the_break(storm: Storm) -> None:
    """Empty lists read through the break and on the school day before the storm."""
    for when in ("2026-12-23 12:00", "2026-12-28 12:00", "2027-01-01 12:00", "2027-01-03 19:00"):
        storm.go(when)
    for hour in ("07:00", "12:00", "17:55"):
        assert storm.go(f"{MON} {hour}").refusals == ()
    assert storm.map(f"{MON} 17:55") == {}
    assert storm.told() == []


def _first_evening(storm: Storm) -> None:
    """Closings light for tomorrow and not for today; who saved a school is told once."""
    storm.says |= {FIRST: "Closed Tuesday", 2: "Closed Tomorrow", 3: "Closed"}
    storm.says[DELAYED] = "2 Hour Delay Tuesday"
    expected = {(district, TUE): "CLOSED" for district in EARLY} | {(DELAYED, TUE): "DELAYED"}
    for minute in ("18:00", "18:05"):
        storm.go(f"{MON} {minute}")
        assert storm.map(f"{MON} {minute}") == expected
    assert storm.told() == [(FIRST, TUE, "closed"), (DELAYED, TUE, "delayed")]


def _outage_at_the_peak(storm: Storm) -> None:
    """No list answers while most districts post. The lights stay, and the flood after it goes
    up at once under an alert and one pass later without, though a few rows change meanwhile."""
    before = storm.map(f"{MON} 18:05")
    storm.says |= dict.fromkeys(PEAK, "Closed Tuesday")
    for minute in ("18:10", "18:15", "18:20"):
        assert storm.go(f"{MON} {minute}", down=LISTS).refusals == ("health",)
        assert storm.map(f"{MON} {minute}") == before
    assert storm.told() == []
    refused = storm.go(f"{MON} 18:25").refusals
    if storm.alerted:
        assert refused == ()
    else:
        assert refused == ("spike_hold",)
        assert storm.map(f"{MON} 18:25") == before
    for minute, district in (("18:30", 41), ("18:35", 40)):
        storm.says[district] = "Open Tuesday"
        assert storm.go(f"{MON} {minute}").refusals == ()
    shown = _days(storm.map(f"{MON} 18:35"), TUE)
    assert shown == _all(range(1, 40)) | {DELAYED: "DELAYED"}
    assert storm.opens() == {40, 41}
    assert storm.told() == [(ALONE, TUE, "closed"), (10, TUE, "closed")]


def _the_morning(storm: Storm) -> None:
    """A delay that turns to closed changes the file and rings again, once: the same topic, so
    it takes the first one's place on the phone."""
    storm.go(f"{TUE} 05:00")
    assert _days(storm.map(f"{TUE} 05:00"), TUE)[DELAYED] == "DELAYED"
    assert storm.told() == []
    storm.says[DELAYED] = "Closed"
    storm.go(f"{TUE} 05:05")
    assert _days(storm.map(f"{TUE} 05:05"), TUE) == _all(range(1, 40))
    [(district, topic, said)] = storm.pushed
    assert (district, said["kind"], said["status"], said["day"]) == (
        DELAYED, "status", "closed", TUE,
    )  # fmt: skip
    assert topic == f"st-{DISTRICTS[DELAYED]}{3:05}-0105"
    storm.pushed.clear()  # the next step's passes send nothing more


def _one_list_dark(storm: Storm) -> None:
    """One list stops answering: its rows stand for 45 minutes in a window or an alert, then go
    dark, never open; districts on other lists too stay lit. Nobody is told of any of it."""
    everyone = _all(range(1, 40))
    for minute in ("05:30", "05:50"):  # the last good read was at 05:05
        storm.go(f"{TUE} {minute}", down=LISTS[:1])
        assert _days(storm.map(f"{TUE} {minute}"), TUE) == everyone
    storm.go(f"{TUE} 05:55", down=LISTS[:1])
    assert _days(storm.map(f"{TUE} 05:55"), TUE) == _all(set(range(1, 40)) - {ALONE})
    assert ALONE not in storm.opens()
    storm.go(f"{TUE} 06:00")
    assert _days(storm.map(f"{TUE} 06:00"), TUE) == everyone
    assert storm.told() == []


def _second_evening(storm: Storm) -> None:
    """Each list clears Tuesday's rows, a third of the lists at a time, while Wednesday's keep
    coming: no light is lost at any pass, and new districts light."""
    ahead = SECOND_DAY[:6]
    storm.says |= dict.fromkeys(ahead, "Closed Wednesday")
    storm.go(f"{TUE} 18:00")
    shown = storm.map(f"{TUE} 18:00")
    assert _days(shown, WED) == _all(ahead)
    before, storm.says = dict(storm.says), {}
    for step in range(1, 6):
        when = f"{TUE} {18 + step // 4}:{15 * step % 60:02}"
        arrived = SECOND_DAY[: 6 + 3 * step]
        storm.says = dict.fromkeys(arrived, "Closed Wednesday")
        storm.lags = {name: before for place, name in enumerate(LISTS) if place % 3 >= step}
        assert storm.go(when).refusals == ()
        kept, shown = shown, storm.map(when)
        assert _days(kept, WED).keys() <= _days(shown, WED).keys(), when
        # a listing with new words is Wednesday's alone; one that was cleared keeps its day
        assert _days(kept, TUE).keys() - set(arrived) <= _days(shown, TUE).keys(), when
    assert _days(shown, WED) == _all(SECOND_DAY)
    assert storm.told() == [(FIRST, WED, "closed"), (10, WED, "closed"), (LATER, WED, "closed")]


def _hand_over(storm: Storm) -> None:
    """A successor opened from the packed state, which has read a third of the lists, shows
    what the run before showed, and tells nobody again."""
    before = storm.map(f"{TUE} 19:15")
    storm.hand_over(f"{TUE} 19:19")
    assert storm.go(f"{TUE} 19:20", only=LISTS[::3]).refusals == ()
    assert storm.map(f"{TUE} 19:20") == before
    assert storm.go(f"{TUE} 19:25").refusals == ()
    assert storm.map(f"{TUE} 19:25") == before
    assert storm.told() == []


def _the_end(storm: Storm) -> None:
    """The lists clear on Wednesday evening but for two old rows. On Thursday nothing is lit,
    nobody is told anything, and the file is still fresh."""
    storm.says[2] = "Closed"
    storm.go(f"{WED} 05:00")
    assert _days(storm.map(f"{WED} 05:00"), WED) == _all(SECOND_DAY)
    before, storm.says = dict(storm.says), {FIRST: "Closed Wednesday", 2: "Closed"}
    for step, when in enumerate(
        (f"{WED} 18:00", f"{WED} 18:15", f"{WED} 18:30", f"{THU} 05:00", f"{THU} 07:00")
    ):
        storm.lags = {name: before for place, name in enumerate(LISTS) if place % 3 > step}
        assert storm.go(when).refusals == ()
        assert _days(storm.map(when), THU) == {}
    assert storm.told() == []


STEPS = (
    _the_break,
    _first_evening,
    _outage_at_the_peak,
    _the_morning,
    _one_list_dark,
    _second_evening,
    _hand_over,
    _the_end,
)


def _tell(
    storm: Storm, subtests: pytest.Subtests, steps: Iterable[Callable[[Storm], None]]
) -> None:
    for step in steps:
        with subtests.test(step.__name__.strip("_")):
            step(storm)


def test_the_first_storm(storm: Storm, subtests: pytest.Subtests) -> None:
    _tell(storm, subtests, STEPS)


def test_the_first_evening_under_an_alert(storm: Storm, subtests: pytest.Subtests) -> None:
    storm.alert(COUNTY)
    _tell(storm, subtests, STEPS[:3])

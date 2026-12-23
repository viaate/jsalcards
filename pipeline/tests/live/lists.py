"""One list read whole, for a test: from the bytes its address answers to the map.

The station is the registry's own entry, asked through the real polite client (a transport
that answers with the test's body), read by its real adapter, the live row reader, the ledger,
the resolver with the real status reader, and the merge with the real hold (G13). Only the
directory and the matcher are SYNTHETIC: two made-up districts of two schools each and a
private school in the list's state, and a table of the names that match them.
"""

from collections.abc import Mapping
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx

from live.world import StubMatcher, World, _school, accepted, directory, row, station
from snowlight.listed.matching import Outcome as Match
from snowlight.live.guards import held
from snowlight.live.ledger import Outcome
from snowlight.live.merge import Merged
from snowlight.live.reads import source_read
from snowlight.live.resolve import LiveSchool, f5_reader, pollable_platforms
from snowlight.sources.stations.fetch import read_station
from snowlight.sources.stations.http import (
    USER_AGENT,
    ConditionalStore,
    PoliteClient,
    Timing,
)
from snowlight.sources.stations.registry import load_registry

REGISTRY = load_registry()
F5 = f5_reader()
TV = "gray-synthetic"
MONDAY, TUESDAY, WEDNESDAY = date(2027, 1, 11), date(2027, 1, 12), date(2027, 1, 13)
ALDER, BIRCH, CEDAR = 20, 22, 24
"""Each SYNTHETIC district's first school (its second is the next index), and the private one."""


type Answer = bytes | int | Mapping[str, bytes]


@dataclass(frozen=True, slots=True)
class Where:
    """The state a list is for: its FIPS code, one of its counties and its clock."""

    state: str
    fips: str
    county: str
    zone: str

    @property
    def alder(self) -> str:
        """The LEAID of the SYNTHETIC Alder district."""
        return f"{self.fips}99991"

    @property
    def birch(self) -> str:
        return f"{self.fips}99992"

    def schools(self) -> list[LiveSchool]:
        found = [
            _school(
                f"{leaid}0000{number}",
                first + number,
                zones=(self.zone,),
                state=self.state,
                district=leaid,
                name=f"SYNTHETIC {name} {level}",
                level=level,
            )
            for leaid, first, name in ((self.alder, ALDER, "Alder"), (self.birch, BIRCH, "Birch"))
            for number, level in enumerate(("Elementary", "High"))
        ]
        private = _school(
            "A9999990", CEDAR, zones=(self.zone,), state=self.state, name="SYNTHETIC Cedar Academy"
        )
        private = replace(private, record=replace(private.record, public=False, district_id=None))
        return [
            replace(one, record=replace(one.record, county_fips=self.county))
            for one in (*found, private)
        ]

    def ids(self, first: int) -> tuple[str, ...]:
        """The NCES ids of the schools from published index ``first`` on (a district's two)."""
        return tuple(one.record.id for one in self.schools() if first <= one.index < first + 2)

    def at(self, text: str) -> datetime:
        """The instant of a local ``YYYY-MM-DD HH:MM``."""
        return datetime.fromisoformat(text).replace(tzinfo=ZoneInfo(self.zone)).astimezone(UTC)


class Lists:
    """The sources of one test, read into one ledger. Times are the list's own local ones."""

    def __init__(self, folder: Path, where: Where, *sources: str) -> None:
        self.where = where
        self.folder = folder
        table: dict[str, Match] = {}
        self.world = World(
            reader=F5,
            matcher=StubMatcher(table),
            stations={
                **{source: REGISTRY.stations[source] for source in sources},
                TV: station(TV, states=(where.state,)),
            },
            dir=directory(where.schools()),
            pollable=pollable_platforms(REGISTRY),
        )
        self.good: dict[str, datetime] = {}
        self.reasons: dict[str, str | None] = {}
        """Why each source's last read was no read, or held no current row."""

    def district(self, name: str, first: int = ALDER) -> None:
        """``name`` matches a SYNTHETIC district."""
        self.world.matcher.table[name] = accepted(via=self.where.ids(first))

    def school(self, name: str, index: int = ALDER) -> None:
        """``name`` matches one school."""
        (found,) = [one for one in self.where.schools() if one.index == index]
        self.world.matcher.table[name] = accepted(direct=(found.record.id,), reason="context")

    def read(self, source: str, when: str, answer: Answer) -> Outcome | None:
        """One read of ``source``: its address answers with a body, or with a status alone (a
        list in a page of another: a body for each path)."""
        now = self.where.at(when)

        def serve(request: httpx.Request) -> httpx.Response:
            if request.url.path == "/robots.txt":
                return httpx.Response(404)
            if isinstance(answer, int):
                return httpx.Response(answer)
            body = answer if isinstance(answer, bytes) else answer[request.url.path]
            return httpx.Response(200, content=body)

        client = PoliteClient(
            httpx.Client(transport=httpx.MockTransport(serve), headers={"User-Agent": USER_AGENT}),
            ConditionalStore(self.folder / source),
            timing=Timing(clock=lambda: now, monotonic=lambda: 0.0, sleep=lambda _seconds: None),
        )
        polled = self.world.stations[source]
        result = read_station(REGISTRY, polled, client, now)
        self.reasons[source] = result.health[-1].reason
        found = source_read(polled, result, self.world.dir)
        if found is None:
            return None
        outcome = self.world.read(now, found.rows, source=source, outcome=found.outcome)
        self._note(source, outcome, now)
        return outcome

    def tv(self, when: str, **words: str) -> None:
        """One read of a SYNTHETIC TV list: a row in ``words`` for each district named."""
        now = self.where.at(when)
        rows = [row(f"SYNTHETIC {name.title()} Schools", text) for name, text in words.items()]
        for name, first in (("alder", ALDER), ("birch", BIRCH)):
            self.district(f"SYNTHETIC {name.title()} Schools", first)
        outcome = self.world.read(
            now, rows, source=TV, outcome=Outcome.OK if rows else Outcome.EMPTY
        )
        self._note(TV, outcome, now)

    def tv_row(self, when: str, name: str, text: str) -> None:
        """One read of that TV list with one row, under a name of its own."""
        now = self.where.at(when)
        self._note(TV, self.world.read(now, [row(name, text)], source=TV), now)

    def _note(self, source: str, outcome: Outcome, now: datetime) -> None:
        """After a read, as a pass does: its time, and every row's derivation kept (a row gone
        before it was ever derived says nothing)."""
        if outcome in {Outcome.OK, Outcome.EMPTY, Outcome.NOT_MODIFIED}:
            self.good[source] = now
        self.world.resolve()

    def warm(self, when: str, bodies: Mapping[str, Answer]) -> None:
        """Four days of reads before ``when``, every source with nothing for the days to come."""
        last = datetime.fromisoformat(when)
        for hours in (96, 72, 48, 36, 24, 12, 6, 1, 0):
            local = f"{last - timedelta(hours=hours):%Y-%m-%d %H:%M}"
            for source, body in bodies.items():
                self.read(source, local, body)
            self.tv(local)

    def shows(self, when: str) -> Merged:
        now = self.where.at(when)
        rules = self.world.rules
        return self.world.publish(
            now,
            held={
                source: held(self.good.get(source), now, boosted=True, rules=rules)
                for source in self.world.last
            },
        )

    def lit(self, when: str) -> dict[tuple[int, date], str]:
        """What the map shows at ``when``: each (school, day) and its status."""
        return {
            (closing.school, closing.day): closing.status.name
            for closing in self.shows(when).closings
        }

    def held_back(self, source: str) -> list[str | None]:
        """Why each row now on ``source``'s list lights nothing (``None``: it does)."""
        return [
            None if result.derived.withheld is None else result.derived.withheld.value
            for resolved in self.world.resolve()
            if resolved.source_id == source
            for result in resolved.rows
            if result.present
        ]


def both(first: int, day: date, status: str) -> dict[tuple[int, date], str]:
    """A district's two schools with one status on one day."""
    return {(first, day): status, (first + 1, day): status}

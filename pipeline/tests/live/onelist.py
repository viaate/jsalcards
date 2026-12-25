"""One list of SYNTHETIC districts over days of reads, for tests of when the ledger dates a row.

Each district (``D0``, ``N0``, ...) is one school in New York, and the real status reader reads
the words. Times are Eastern clock times ("2027-01-04 05:00")."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from live.lists import F5
from live.world import World, _school, accepted, at, directory, row, station
from snowlight.live.ledger import Ledger, LedgerRow, Outcome

SOURCE = "gray-synthetic"
EASTERN = ZoneInfo("America/New_York")
NAMES = tuple(f"{letter}{number}" for letter in "DN" for number in range(12))
"""``D``: the districts of the tests' first storm; ``N``: those only a later one closes."""
CLOCK = "%Y-%m-%d %H:%M"


def local(text: str) -> datetime:
    """An instant from an Eastern clock time."""
    return datetime.fromisoformat(text).replace(tzinfo=EASTERN).astimezone(at(text).tzinfo)


def closed(*names: str, text: str = "Closed") -> dict[str, str]:
    """A list that says ``text`` for each of ``names``."""
    return dict.fromkeys(names, text)


class OneList:
    """The list, read into a ledger; ``address`` is what every read says unless told another."""

    def __init__(self, ledger: Ledger | None = None, *, address: str | None = None) -> None:
        self.address = address
        schools = [
            _school(
                f"3600{n:03d}00001",
                n + 100,
                zones=("America/New_York",),
                state="NY",
                district=f"3600{n:03d}",
            )
            for n in range(len(NAMES))
        ]
        self.world = World(reader=F5, dir=directory(schools), ledger=ledger or Ledger(":memory:"))
        self.world.stations = {SOURCE: station(states=("NY",))}
        for name, school in zip(NAMES, schools, strict=True):
            self.world.matcher.table[f"SYNTHETIC {name}"] = accepted(via=(school.record.id,))

    @property
    def ledger(self) -> Ledger:
        return self.world.ledger

    def read(  # noqa: PLR0913 - what a read is
        self,
        when: str,
        rows: dict[str, str],
        *,
        outcome: Outcome | None = None,
        address: str | None = None,
        has_moved: bool = False,
        stale: bool = False,
    ) -> Outcome:
        found = [row(f"SYNTHETIC {name}", text) for name, text in rows.items()]
        return self.world.read(
            local(when),
            found,
            outcome=outcome or (Outcome.OK if rows else Outcome.EMPTY),
            address=address or self.address,
            has_moved=has_moved,
            stale=stale,
        )

    def stands(
        self,
        first: str,
        last: str,
        rows: dict[str, str],
        *,
        address: str | None = None,
        stale: bool = False,
    ) -> None:
        """``rows`` read at ``first``, every 6 hours after it, and at ``last``."""
        moment, end = datetime.fromisoformat(first), datetime.fromisoformat(last)
        while moment < end:
            self.read(f"{moment:{CLOCK}}", rows, address=address, stale=stale)
            moment += timedelta(hours=6)
        self.read(last, rows, address=address, stale=stale)

    def empties(
        self, first: str, last: str, *, address: str | None = None, stale: bool = False
    ) -> None:
        self.stands(first, last, {}, address=address, stale=stale)

    def shown(self) -> dict[str, list[tuple[date, str]]]:
        """What each row now on the list lights: its days and statuses."""
        (resolved,) = self.world.resolve()
        by_key = {found.row.key: found.derived for found in resolved.rows}
        return {
            seen.name.removeprefix("SYNTHETIC "): [
                (claim.day, claim.kind) for claim in by_key[self.ledger.key(SOURCE, seen)].claims
            ]
            for seen in self.world.last[SOURCE]
        }

    def lit(self) -> set[str]:
        """The districts on the list whose row lights a day."""
        return {name for name, days in self.shown().items() if days}

    def entry(self, name: str, text: str = "Closed") -> LedgerRow:
        found = self.ledger.row(self.ledger.key(SOURCE, row(f"SYNTHETIC {name}", text)))
        assert found is not None
        return found

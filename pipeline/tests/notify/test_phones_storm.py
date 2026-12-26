"""A storm night for 10,000 phones: what one pass reads, writes and asks, that it ends in time
however slow Apple is, and that what it leaves goes out at the next one. Apple is a stand-in in
this process here (``tests/notify/test_apns.py`` and ``test_phones.py`` hold the real HTTP/2).

Every phone, school and district here is SYNTHETIC.
"""

import json
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest

from notify.apple import FakeApple
from notify.fakes import FakeD1
from notify.phones_world import (
    DAY,
    ELM,
    FIR,
    LINCOLN,
    OAK,
    PINE,
    Night,
    Says,
    add_phone,
    database,
    ny,
)
from snowlight.notify import phones, phones_store
from snowlight.notify.apns import CARD_TOPIC, Answer, Apple, Key, Said
from snowlight.schemas.vocab import Status

COUNT = 10_000
"""Twice as many as the API takes to start with (``MAX_PHONES`` in api/src/phones.ts)."""
SCHOOLS = (LINCOLN, PINE, FIR, OAK)


@dataclass
class Clock:
    now: float = 0.0


@dataclass(slots=True)
class QuickApple(Apple):
    """Takes everything; each request moves the clock by ``cost`` seconds."""

    watch: Clock = field(default_factory=Clock)
    cost: float = 0.0
    asked: list[Any] = field(default_factory=list)

    async def _ask(
        self,
        base: str,
        call: tuple[str, str],
        headers: Mapping[str, str],
        body: bytes | None,
        *,
        once: bool = False,
    ) -> Answer:
        assert base
        method, path = call
        assert once == (headers.get("apns-topic") == CARD_TOPIC), "only a start goes out once"
        self.requests += 1
        self.watch.now += self.cost
        self.asked.append((method, path, headers, body))
        channel = f"channel-{self.requests}" if path.endswith("/channels") else ""
        return Answer(Said.SENT, channel=channel)


@dataclass
class Count:
    """What a day's statements read and wrote, by D1's rules: each row a statement looks at,
    each row it changes (``sent`` is in no index)."""

    read: Counter[str] = field(default_factory=Counter)
    wrote: Counter[str] = field(default_factory=Counter)

    def watch(self, fake: FakeD1) -> None:
        real = fake.handle

        def handle(request: httpx.Request) -> httpx.Response:
            sql = json.loads(request.content)["sql"] if request.method == "POST" else ""
            before = fake.db.total_changes
            reply = real(request)
            rows = len(reply.json()["result"][0].get("results", ())) if sql else 0
            changed = fake.db.total_changes - before
            if sql == phones_store.ALL_SQL:
                self.read["phones"] += rows
            elif sql == phones_store.OF_SCHOOLS_SQL:
                self.read["by school"] += 3 * rows  # the name, its link, the phone
            elif sql == phones_store.SENT_SQL:
                self.read["sent"] += 2 * changed
                self.wrote["sent"] += changed
            elif sql:
                self.read["memory"] += 1
                self.wrote["memory"] += changed
            return reply

        fake.handle = handle  # type: ignore[method-assign]


class Storm(Night):
    """10,000 phones with two schools each, nine of ten with the card."""

    def __init__(self, tmp_path: Path, phones: int = COUNT) -> None:
        super().__init__(database(), FakeApple(folder=tmp_path))
        for n in range(phones):
            home, other = SCHOOLS[n % 4], ELM if n % 2 else SCHOOLS[(n + 1) % 4]
            add_phone(self.fake, f"p{n:05}", home, other, card=n % 10 > 0, chance=1,
                      night_before=1, commit=False)  # fmt: skip
        self.fake.db.commit()
        self.count = Count()
        self.count.watch(self.fake)
        self.quick: list[QuickApple] = []
        self.cost = 0.0
        self.how = {}

    def run(self, at: Any) -> list[Any]:
        clock = Clock()
        made: list[QuickApple] = []

        def apple(key: Key) -> Apple:
            made.append(QuickApple(key, watch=clock, cost=self.cost))
            return made[-1]

        self.how = {"apple": apple, "monotonic": lambda: clock.now}
        assert phones.run(self.world(at)) == 0
        self.took = clock.now
        return made[0].asked if made else []


@pytest.fixture
def storm(tmp_path: Path) -> Storm:
    return Storm(tmp_path)


def kinds(asked: list[Any]) -> Counter[str]:
    return Counter(
        headers.get("apns-push-type", "channel") if path.startswith("/3/") else "channel"
        for _method, path, headers, _body in asked
    )


@pytest.mark.parametrize(
    ("count", "most_read", "most_written"), [(5000, 375_000, 32_000), (COUNT, 750_000, 65_000)]
)
def test_a_storm_day_stays_within_the_free_plan(
    tmp_path: Path, count: int, most_read: int, most_written: int
) -> None:
    """A chance the evening before, a rise, the evening check, a delay, a closing and the card.
    D1's free plan: 5 million rows read and 100,000 written a day, for the whole site."""
    storm = Storm(tmp_path, count)
    evening = DAY - timedelta(1)
    storm.chances = {0: 55, 1: 55, 2: 55}
    alerts = 0
    for at, change in (
        (ny(18, 0, evening), dict),
        (ny(20, 0, evening), lambda: storm.chances.update({0: 80, 1: 80, 2: 80})),
        (ny(4, 30), dict),
        (ny(5, 0), lambda: storm.chances.update({0: 85, 1: 85, 2: 85})),
        (ny(5, 30), lambda: storm.chances.update({0: 20, 1: 20, 2: 20})),
        (ny(5, 40), lambda: storm.says.update({s: Says(Status.DELAYED) for s in SCHOOLS})),
        (ny(6, 15), lambda: storm.says.update({s: Says() for s in SCHOOLS})),
        (ny(12, 0), lambda: storm.says.update({ELM: Says(Status.DELAYED)})),
    ):
        change()
        alerts += kinds(storm.run(at))["alert"]
    assert alerts > 6 * count
    whole = 51 * count  # every phone at each forecast file and each mark of the day
    read = storm.count.read.total() - storm.count.read["phones"] + whole
    assert read < most_read, storm.count.read
    assert storm.count.wrote.total() < most_written, storm.count.wrote


def test_one_pass_sends_everything_in_few_statements(storm: Storm) -> None:
    storm.run(ny(4, 30))
    storm.chances = {}
    storm.says = {school: Says() for school in SCHOOLS}
    storm.fake.statements.clear()
    asked = storm.run(ny(6))
    assert kinds(asked)["alert"] == COUNT + COUNT // 2
    assert len(storm.fake.statements) < 100
    assert phones_store.ALL_SQL in storm.fake.statements


def test_a_slow_apple_never_keeps_a_pass_past_its_time(storm: Storm) -> None:
    """50 requests a second: the pass stops in time, and the next ones send the rest once."""
    storm.run(ny(5))
    storm.cost = 0.02
    storm.chances = {}
    storm.says = {school: Says() for school in SCHOOLS}
    told: Counter[str] = Counter()
    for n in range(4):
        asked = storm.run(ny(6, 5 * n))
        assert storm.took < 160, "its 200 seconds, with 40 to spare for reading and writing"
        told.update(
            path for _method, path, head, _b in asked if head.get("apns-push-type") == "alert"
        )
    assert len(told) == COUNT
    assert told.total() == COUNT + COUNT // 2, "each school once"


def test_the_reads_search_and_never_scan() -> None:
    db = database().db

    def scans(sql: str) -> list[str]:
        params = {str(n): "[]" for n in (1, 2) if f"?{n}" in sql}
        plan = [str(row[3]) for row in db.execute(f"EXPLAIN QUERY PLAN {sql}", params)]
        return [step for step in plan if "SCAN" in step and "VIRTUAL TABLE" not in step]

    assert scans(phones_store.OF_SCHOOLS_SQL) == []
    assert scans(phones_store.SENT_SQL) == []
    assert [step.split(" USING")[0] for step in scans(phones_store.ALL_SQL)] == ["SCAN p"]

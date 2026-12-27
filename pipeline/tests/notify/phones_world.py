"""Stand-ins for the iPhone sender's world: the phones' tables (migration 0007) in the fake D1,
a small made-up directory with its public files at any time, and passes against the fake Apple.

Every phone, school, district and key here is SYNTHETIC.
"""

import hashlib
import json
import sqlite3
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from notify.apple import APNS_ENV, FakeApple
from notify.fakes import API, MIGRATIONS, FakeD1, migrate, routed
from snowlight.live.overrides import DeployedSchools
from snowlight.notify import phones
from snowlight.notify.apns import Apple, Key
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import Closing, ClosingsFile, OpensFile
from snowlight.schemas.predictions import PredictionsFile
from snowlight.schemas.vocab import Status

NEW_YORK, CHICAGO = "America/New_York", "America/Chicago"
NY = ZoneInfo(NEW_YORK)
DAY = date(2027, 1, 12)
STAMP = DirectoryStamp(generated_on=date(2026, 9, 24), schools=6, districts=3)
LINCOLN, PINE, OAK, ANN, ELM, FIR = (
    "130000000001",
    "130000000002",
    "130000000003",
    "A0000004",
    "170000000005",
    "130000000009",
)
"""Lincoln, Pine and Fir are one district; Oak is next door; Saint Ann has none; Elm is an hour
west."""
NAMES = dict(
    zip(
        (LINCOLN, PINE, OAK, ANN, ELM, FIR),
        ("Lincoln High", "Pine", "Oak", "Saint Ann", "Elm", "Fir"),
        strict=True,
    )
)
IDS = tuple(NAMES)
ENV = {
    "CLOUDFLARE_API_TOKEN": "tok",
    "CLOUDFLARE_ACCOUNT_ID": "acct",
    "CLOUDFLARE_API_URL": API,
    **APNS_ENV,
}

TABLES = """
CREATE TABLE phones (
  id TEXT PRIMARY KEY, secret_hash TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
  env TEXT NOT NULL CHECK (env IN ('production','sandbox')), schools TEXT NOT NULL,
  status INTEGER NOT NULL, chance INTEGER NOT NULL, threshold INTEGER NOT NULL,
  night_before INTEGER NOT NULL, night_time TEXT NOT NULL, quiet_from TEXT NOT NULL,
  quiet_to TEXT NOT NULL, card INTEGER NOT NULL DEFAULT 0, start_token TEXT,
  sent TEXT NOT NULL DEFAULT '{}', created_on TEXT NOT NULL, seen_on TEXT NOT NULL,
  failures INTEGER NOT NULL DEFAULT 0, failing_since INTEGER);
CREATE TABLE phone_schools (
  school_id TEXT NOT NULL, phone_id TEXT NOT NULL REFERENCES phones(id) ON DELETE CASCADE,
  PRIMARY KEY (school_id, phone_id)) WITHOUT ROWID;
CREATE INDEX phone_schools_phone ON phone_schools (phone_id);
CREATE TABLE phone_state (name TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
"""The contract's tables (docs/notify.md, "iPhones"), for a tree without migration 0007."""
MIGRATION = next(iter(sorted(MIGRATIONS.glob("*_phones.sql"))), None)


def tables(db: sqlite3.Connection) -> dict[str, list[tuple[Any, ...]]]:
    """Each phone table's columns as the database has them."""
    return {
        name: [tuple(row)[1:] for row in db.execute(f"PRAGMA table_info({name})")]
        for name in ("phones", "phone_schools", "phone_state")
    }


def database() -> FakeD1:
    fake = FakeD1()
    migrate(fake.db)
    if MIGRATION is None:
        fake.db.executescript(TABLES)
    return fake


def add_phone(  # noqa: PLR0913 - one synthetic phone
    fake: FakeD1,
    phone_id: str,
    *schools: str,
    env: str = "production",
    card: bool = False,
    no_start: bool = False,
    sent: dict[str, str] | None = None,
    seen_on: str = "2027-01-11",
    names: dict[str, str] | None = None,
    commit: bool = True,
    **settings: Any,
) -> None:
    row: dict[str, Any] = {
        "id": phone_id,
        "secret_hash": "h",
        "token": token_of(phone_id),
        "env": env,
        "schools": json.dumps(
            [{"id": one, "name": ({**NAMES, **(names or {})}).get(one, one)} for one in schools]
        ),
        "status": 1,
        "chance": 0,
        "threshold": 50,
        "night_before": 0,
        "night_time": "20:00",
        "quiet_from": "22:00",
        "quiet_to": "06:00",
        "card": int(card),
        "start_token": start_of(phone_id) if card and not no_start else None,
        "sent": json.dumps(sent or {}),
        "created_on": "2027-01-01",
        "seen_on": seen_on,
        **settings,
    }
    fake.db.execute(
        f"INSERT INTO phones ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})",  # noqa: S608 - test only
        tuple(row.values()),
    )
    fake.db.executemany(
        "INSERT INTO phone_schools (school_id, phone_id) VALUES (?, ?)",
        [(school, phone_id) for school in dict.fromkeys(schools)],
    )
    if commit:
        fake.db.commit()


WHO: dict[str, str] = {}
"""The phone each made-up token belongs to, as "token-<id>" or "start-<id>"."""


def _hex(name: str) -> str:
    made = hashlib.sha256(name.encode()).hexdigest()
    WHO[made] = name
    return made


def token_of(phone_id: str) -> str:
    return _hex(f"token-{phone_id}")


def start_of(phone_id: str) -> str:
    return _hex(f"start-{phone_id}")


def starts_in(asked: list[Any]) -> list[Any]:
    """The card starts among what Apple was asked."""
    return [one for one in asked if WHO.get(one.token, "").startswith("start-")]


def directory() -> DeployedSchools:
    return DeployedSchools(
        stamp=STAMP,
        content_sha256="0" * 64,
        school_ids=IDS,
        district_ids=("1300001", "1300002", "1700003"),
        district_of=(0, 0, 1, None, 2, 0),
        zones=(NEW_YORK, NEW_YORK, CHICAGO),
        lon_e6=(-74_000_000, -74_010_000, -74_100_000, -74_020_000, -87_600_000, -74_030_000),
        lat_e6=(41_000_000, 41_010_000, 41_020_000, 41_030_000, 41_900_000, 41_040_000),
    )


def ny(hour: int, minute: int = 0, day: date = DAY) -> datetime:
    """A New York time as UTC."""
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=NY).astimezone(UTC)


@dataclass(frozen=True)
class Says:
    """What a school's listing says for a day."""

    status: Status = Status.CLOSED
    posted: datetime | None = None
    shift: int | None = None
    clock: int | None = None
    day: date = DAY


CLOSED = Says()


def closings_file(at: datetime, says: dict[str, Says]) -> bytes:
    rows = [
        Closing(
            school=IDS.index(school),
            day=one.day,
            status=one.status,
            announced_at=one.posted,
            reason=None,
            shift_minutes=one.shift,
            clock_minute=one.clock,
        )
        for school, one in says.items()
    ]
    return ClosingsFile.encode(rows, generated_at=at, directory=STAMP).to_json_bytes()


def opens_file(at: datetime, opened: dict[str, date]) -> bytes:
    stamp = f"{at:%Y-%m-%dT%H:%M:%SZ}"
    value = {
        "schema_version": 1,
        "generated_at": stamp,
        "directory": STAMP.model_dump(mode="json"),
        "opens": [
            {"at": stamp, "confidence": None, "day": day.isoformat(), "kind": "open", "school": n}
            for n, day in sorted((IDS.index(school), day) for school, day in opened.items())
        ],
    }
    return OpensFile.model_validate_json(json.dumps(value)).to_json_bytes()


def _outlook(percent: int | None) -> dict[str, Any]:
    if percent is None:
        return {"state": "no_threat"}
    base = {"kind": "pooled", "scope": "nearby", "points": percent}
    return {
        "state": "forecast",
        "p_no_school": percent / 100,
        "p_delay": 0.0,
        "reasons": [0],
        "why": {"base": base},
    }


def forecast_file(at: datetime, chances: dict[int, int | None]) -> bytes:
    """Each district's chance (by its index; -1: Saint Ann), the same on both of its days."""
    today = at.astimezone(NY).date()
    districts = [
        {
            "district": one,
            "time_zone": zone,
            "neighbors": next_door,
            "days": [_outlook(chances.get(one))] * 2,
        }
        for one, zone, next_door in ((0, NEW_YORK, [1]), (1, NEW_YORK, [0]), (2, CHICAGO, []))
    ]
    value = {
        "schema_version": 1,
        "generated_at": f"{at:%Y-%m-%dT%H:%M:%SZ}",
        "directory": STAMP.model_dump(mode="json"),
        "days": [today.isoformat(), (today + timedelta(days=1)).isoformat()],
        "districts": districts,
        "schools": [{"school": 3, "zone": 0, "neighbors": [0, 1], "days": [0, 0]}],
        "outlooks": [_outlook(chances.get(-1))],
        "zones": [NEW_YORK],
    }
    return PredictionsFile.model_validate_json(json.dumps(value)).to_json_bytes()


@dataclass
class Night:
    """The world at each pass: change ``says``, ``opened``, ``chances``, then :meth:`run`."""

    fake: FakeD1
    apple: FakeApple
    says: dict[str, Says] = field(default_factory=dict)
    opened: dict[str, date] = field(default_factory=dict)
    chances: dict[int, int | None] = field(default_factory=lambda: {0: 88, 1: 70, 2: 60, -1: 90})
    switches: phones.Switches = field(default_factory=lambda: phones.Switches(True, True))
    env: dict[str, str] = field(default_factory=lambda: dict(ENV))
    forecast_every: int = 30
    """Minutes between two forecast files."""
    how: dict[str, Any] = field(default_factory=dict)
    """More parts of the world to replace."""
    faults: tuple[str, ...] = ()
    """The faults of the fake Apple a test means to cause."""

    def files(self, at: datetime) -> tuple[bytes | None, bytes | None, bytes | None]:
        made = at.replace(minute=at.minute // self.forecast_every * self.forecast_every, second=0)
        return (
            closings_file(at, self.says),
            opens_file(at, self.opened),
            forecast_file(made, self.chances),
        )

    def world(self, at: datetime) -> phones.World:
        def apple(key: Key) -> Apple:
            return self.apple.apple(key, clock=at.timestamp)

        world = phones.World(
            env=lambda: self.env,
            switches=lambda: self.switches,
            client=lambda: routed(self.fake),
            files=lambda _config, _env, _client: self.files(at),
            schools=lambda _config, _env: directory(),
            apple=apple,
            clock=lambda: at,
            pause=0,
        )
        return replace(world, **self.how)

    def run(self, at: datetime) -> list[Any]:
        """One pass; what Apple was asked in it."""
        before = len(self.apple.asked)
        self.apple.now = at.timestamp
        assert phones.run(self.world(at)) == 0
        assert not [fault for fault in self.apple.faults if fault not in self.faults]
        return self.apple.asked[before:]

    def until(self, start: datetime, end: datetime, every: int = 5) -> list[Any]:
        asked: list[Any] = []
        while start <= end:
            asked += self.run(start)
            start += timedelta(minutes=every)
        return asked

    def state(self, name: str) -> dict[str, Any]:
        [(text,)] = self.fake.rows("SELECT value FROM phone_state WHERE name = ?", name)
        value: dict[str, Any] = json.loads(text)
        return value

    def sent(self, phone_id: str) -> dict[str, str]:
        [(text,)] = self.fake.rows("SELECT sent FROM phones WHERE id = ?", phone_id)
        value: dict[str, str] = json.loads(text)
        return value

    def there(self) -> set[str]:
        return {row[0] for row in self.fake.rows("SELECT id FROM phones")}


def to_whom(asked: list[Any]) -> list[str]:
    """The phones a pass's pushes went to, in order of their names."""
    return sorted(
        WHO[one.token].partition("-")[2]
        for one in asked
        if one.path.startswith(("/3/device/", "/sandbox/3/device/"))
    )


def no_secrets_in(text: str) -> None:
    """No token, name or key in what a pass printed or logged."""
    for word in (*WHO, *NAMES.values(), APNS_ENV["APNS_KEY_ID"], "BEGIN PRIVATE"):
        assert word not in text, word

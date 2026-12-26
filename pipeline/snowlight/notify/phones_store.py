"""What the iPhone sender reads from and writes to the database (migration 0007).

It reads ``phones`` (every one, or those that saved named schools) and its own memory,
``phone_state``. It writes ``sent``, ``failures`` and ``failing_since``, sets a dead
``start_token`` to NULL, and deletes the rows Apple says are gone: nothing else. The Worker
writes the same rows meanwhile, so a delete and a dead start token name the token they mean.

One run at a time: :func:`take` puts an end time in the ``seen`` row and reads the memory back,
in one statement. A run that finds another's time still to come does nothing.
"""

import base64
import json
import secrets
import zlib
from collections.abc import Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Final, cast

from snowlight.notify.apns import Env
from snowlight.notify.card import CALLS, Call, Memory
from snowlight.notify.d1 import D1, Row
from snowlight.notify.rules import Account, Kind, Record, School, SentKey
from snowlight.notify.store import KEEP_DAYS, KINDS, schools_of, settings_of

NAMED: Final = 5000
"""Schools named in one statement."""
WRITTEN: Final = 500
"""Phones written in one statement."""
STATE_MOST: Final = 1_900_000
"""D1 holds at most 2 MB in one row."""
CARD: Final = "card"
SEEN_ROW: Final = "seen"
CARD_ROW: Final = "card"

_PHONE: Final = """SELECT p.id, p.token, p.env, p.schools, p.status, p.chance, p.threshold,
  p.night_before, p.night_time, p.quiet_from, p.quiet_to, p.card, p.start_token, p.sent,
  p.seen_on, p.failures"""
ALL_SQL: Final = f"{_PHONE} FROM phones p ORDER BY p.id"
OF_SCHOOLS_SQL: Final = f"""{_PHONE} FROM phones p WHERE p.id IN (
  SELECT s.phone_id FROM json_each(?1) w CROSS JOIN phone_schools s ON s.school_id = w.value)"""  # noqa: S608 - no value in the text
"""Each phone once, found by the schools it saved."""

TAKE_SQL: Final = """INSERT INTO phone_state (name, value)
  VALUES ('seen', json_object('lease', ?1, 'run', ?3))
  ON CONFLICT (name) DO UPDATE SET value = CASE WHEN json_valid(value)
    THEN json_set(value, '$.lease', ?1, '$.run', ?3)
    ELSE json_object('lease', ?1, 'run', ?3) END
  WHERE CASE WHEN json_valid(value)
    THEN COALESCE(json_extract(value, '$.lease'), 0) <= ?2
      OR json_extract(value, '$.run') = ?3 ELSE 1 END
  RETURNING value"""

SENT_SQL: Final = """UPDATE phones SET sent = w.sent FROM (
    SELECT json_extract(value, '$[0]') AS id, json_extract(value, '$[1]') AS sent
    FROM json_each(?1)) AS w
  WHERE phones.id = w.id"""


def key_text(school: str, kind: str, day: date) -> str:
    """A key of ``phones.sent``."""
    return f"{school}|{kind}|{day.isoformat()}"


@dataclass(slots=True)
class Phone:
    """One row of ``phones``."""

    id: str
    token: str
    env: Env
    account: Account
    """The phone as the rules read it (:mod:`snowlight.notify.rules`)."""
    card: bool
    start_token: str | None
    sent: dict[str, str]
    seen_on: str
    failures: int = 0

    @property
    def user(self) -> str:
        return self.account.user_id

    @property
    def home(self) -> School | None:
        """The home school: the first one."""
        return self.account.schools[0] if self.account.schools else None

    def log(self) -> dict[SentKey, str]:
        """What it was sent, as the rules read it."""
        found: dict[SentKey, str] = {}
        for key, value in self.sent.items():
            parts = key.split("|")
            if len(parts) != 3 or parts[1] not in KINDS:  # noqa: PLR2004 - school, kind, day
                continue
            try:
                day = date.fromisoformat(parts[2])
            except ValueError:
                continue
            found[SentKey(self.user, parts[0], cast(Kind, parts[1]), day)] = value
        return found

    def had_card(self, day: date) -> str | None:
        """The school whose card it was sent for ``day``."""
        end = f"|{CARD}|{day.isoformat()}"
        return next((key[: -len(end)] for key in self.sent if key.endswith(end)), None)

    def note(self, records: Iterable[Record]) -> None:
        for record in records:
            key = record.key
            self.sent[key_text(key.school_id, key.kind, key.day)] = record.value


def _sent_of(text: object) -> dict[str, str]:
    try:
        value = json.loads(str(text))
    except ValueError:
        return {}
    if not isinstance(value, dict):
        return {}
    return {key: said for key, said in value.items() if isinstance(said, str)}


def phone_of(row: Row) -> Phone:
    start, failures = row.get("start_token"), row.get("failures")
    phone_id = str(row.get("id"))
    schools: dict[str, School] = {}
    for school in schools_of(row.get("schools")):  # one saved twice is told once
        schools.setdefault(school.id, school)
    return Phone(
        id=phone_id,
        token=str(row.get("token")),
        env="sandbox" if row.get("env") == "sandbox" else "production",
        account=Account(f"phone:{phone_id}", tuple(schools.values()), settings_of(row), ()),
        card=row.get("card") == 1,
        start_token=start if isinstance(start, str) and start else None,
        sent=_sent_of(row.get("sent")),
        seen_on=str(row.get("seen_on")),
        failures=failures if isinstance(failures, int) else 0,
    )


def _json(value: object) -> str:
    return json.dumps(value, separators=(",", ":"))


def read_all(db: D1) -> list[Phone]:
    return [phone_of(row) for row in db.query(ALL_SQL)]


def read_of_schools(db: D1, schools: Collection[str]) -> list[Phone]:
    """The phones that saved one of ``schools``."""
    named = sorted(schools)
    found: dict[str, Phone] = {}
    for start in range(0, len(named), NAMED):
        for row in db.query(OF_SCHOOLS_SQL, (_json(named[start : start + NAMED]),)):
            phone = phone_of(row)
            found[phone.id] = phone
    return list(found.values())


# --- the sender's memory -----------------------------------------------------------------


@dataclass(slots=True)
class Seen:
    """The ``seen`` row: what the last pass saw. Schools and chances, never a phone."""

    facts: frozenset[str] | None = None
    """The statuses and open statements it saw (``None``: none was kept)."""
    again: frozenset[str] = frozenset()
    """The schools with an alert that is still to send."""
    full_at: int = 0
    """When every phone was last read (Unix seconds)."""
    file: str = ""
    """The forecast file (its time) at that read."""
    cards_again: bool = False
    """A card is still to start: the next pass reads every phone."""
    units: dict[str, Memory] = field(default_factory=dict)
    trouble: int = 0
    """The passes in a row in which Apple took nothing from us."""
    hold: int = 0
    """No phone is read before this time (Unix seconds): Apple is down, or refuses our key."""
    swept: str = ""
    """The UTC day the channels were last compared with Apple's own list."""

    def pack(self, lease: int) -> str:
        value: dict[str, Any] = {
            "v": 1,
            "lease": lease,
            "facts": None,
            "again": sorted(self.again),
            "full_at": self.full_at,
            "file": self.file,
            "cards_again": self.cards_again,
            "swept": self.swept,
            "trouble": self.trouble,
            "hold": self.hold,
            "units": {
                name: {
                    "calls": {school: _kept(kept) for school, kept in memory.calls.items()},
                    "cards": sorted(memory.cards),
                    "told": memory.told,
                    "pushed": memory.pushed,
                }
                for name, memory in sorted(self.units.items())
            },
        }
        if self.facts is not None:
            facts = zlib.compress("\n".join(sorted(self.facts)).encode(), 9)
            value["facts"] = base64.b64encode(facts).decode("ascii")
        text = _json(value)
        if len(text) > STATE_MOST:  # without this the next pass reads every phone
            text = _json({**value, "facts": None, "again": [], "full_at": 0})
        if len(text) > STATE_MOST:
            text = _json({"v": 1, "lease": lease, "swept": self.swept, "hold": self.hold})
        return text

    @classmethod
    def unpack(cls, text: str) -> "Seen":
        """The row read back; one that does not read is a new one."""
        try:
            value = json.loads(text)
            if value.get("v") != 1:
                return cls()
            packed = value.get("facts")
            facts = None
            if packed is not None:
                lines = zlib.decompress(base64.b64decode(packed, validate=True)).decode()
                facts = frozenset(lines.split("\n")) - {""}
            return cls(
                facts=facts,
                again=frozenset(str(school) for school in value.get("again", ())),
                full_at=int(value.get("full_at", 0)),
                file=str(value.get("file", "")),
                cards_again=value.get("cards_again") is True,
                units={name: _memory(kept) for name, kept in value.get("units", {}).items()},
                swept=str(value.get("swept", "")),
                trouble=int(value.get("trouble", 0)),
                hold=int(value.get("hold", 0)),
            )
        except (ValueError, KeyError, TypeError, AttributeError, IndexError, zlib.error):
            return cls()


def _kept(kept: tuple[Call, int] | None) -> list[object] | None:
    if kept is None:
        return None
    call, since = kept
    return [call.call, call.posted, call.shift, call.clock, since]


def _memory(value: Mapping[str, Any]) -> Memory:
    calls: dict[str, tuple[Call, int] | None] = {}
    for school, kept in value["calls"].items():
        if kept is None:
            calls[school] = None
            continue
        call, posted, shift, clock, since = kept
        if call not in CALLS:
            raise ValueError("no such call")
        calls[school] = (Call(call, posted, shift, clock), int(since))
    return Memory(
        calls=calls,
        cards={str(school) for school in value["cards"]},
        told=str(value["told"]),
        pushed=int(value["pushed"]),
    )


def take(db: D1, now: int, until: int) -> Seen | None:
    """Takes the turn until ``until`` and gives the memory (``None``: another run has it).
    It writes, so a database that takes no writes stops the pass before anything is sent.

    Raises:
        D1Error: the row cannot be written.
    """
    # The run's own name: asked again after a lost answer, the turn is still its own.
    rows = db.query(TAKE_SQL, (until, now, secrets.token_hex(8)))
    return Seen.unpack(str(rows[0].get("value"))) if rows else None


def read_card(db: D1) -> str | None:
    rows = db.query("SELECT value FROM phone_state WHERE name = ?1", (CARD_ROW,))
    return str(rows[0].get("value")) if rows else None


def write_state(db: D1, name: str, value: str) -> None:
    db.query(
        "INSERT INTO phone_state (name, value) VALUES (?1, ?2)"
        " ON CONFLICT (name) DO UPDATE SET value = excluded.value",
        (name, value),
    )


# --- the phones' rows --------------------------------------------------------------------


def _chunks[T](items: Sequence[T]) -> Iterable[Sequence[T]]:
    for start in range(0, len(items), WRITTEN):
        yield items[start : start + WRITTEN]


def write_sent(db: D1, phones: Sequence[Phone], today: date) -> None:
    """Writes what these phones were sent, without the days older than four."""
    oldest = (today - timedelta(days=KEEP_DAYS)).isoformat()
    for some in _chunks(phones):
        rows = []
        for phone in some:
            phone.sent = {k: v for k, v in phone.sent.items() if k.rpartition("|")[2] >= oldest}
            rows.append([phone.id, _json(phone.sent)])
        db.query(SENT_SQL, (_json(rows),))


def delete_gone(db: D1, phones: Sequence[Phone]) -> list[Phone]:
    """Deletes phones Apple says are gone, and gives those that have a new token by now."""
    deleted: set[str] = set()
    for some in _chunks(phones):
        rows = db.query(
            "DELETE FROM phones WHERE id IN (SELECT json_extract(value, '$[0]') FROM json_each(?1))"
            " AND token IN (SELECT json_extract(value, '$[1]') FROM json_each(?1))"
            " RETURNING id",
            (_json([[phone.id, phone.token] for phone in some]),),
        )
        deleted |= {str(row.get("id")) for row in rows}
    return [phone for phone in phones if phone.id not in deleted]


def drop_start_tokens(db: D1, phones: Sequence[Phone]) -> None:
    """Sets dead start tokens to NULL, unless the phone has a new one by now."""
    for some in _chunks(phones):
        db.query(
            "UPDATE phones SET start_token = NULL"
            " WHERE id IN (SELECT json_extract(value, '$[0]') FROM json_each(?1))"
            " AND start_token IN (SELECT json_extract(value, '$[1]') FROM json_each(?1))",
            (_json([[phone.id, phone.start_token] for phone in some]),),
        )


def note_refusals(db: D1, phones: Sequence[Phone], at_ms: int) -> None:
    """Counts one more pass in a row that Apple refused these phones' alerts."""
    for some in _chunks(phones):
        db.query(
            "UPDATE phones SET failures = failures + 1,"
            " failing_since = COALESCE(failing_since, ?2)"
            " WHERE id IN (SELECT value FROM json_each(?1))",
            (_json([phone.id for phone in some]), at_ms),
        )


def clear_refusals(db: D1, phones: Sequence[Phone]) -> None:
    for some in _chunks(phones):
        db.query(
            "UPDATE phones SET failures = 0, failing_since = NULL"
            " WHERE id IN (SELECT value FROM json_each(?1))",
            (_json([phone.id for phone in some]),),
        )

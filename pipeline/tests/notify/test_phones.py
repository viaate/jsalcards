"""End to end: ``python -m snowlight.notify.phones`` against a fake Apple over real HTTP/2 and
the D1 API over the API's own migrations. A pass sends each new status, chance and storm card
once, to the phones that asked for it, survives a dead run, and never says a token or a name.

Every phone, school, district and key here is SYNTHETIC.
"""

import logging
import subprocess
import sys
from collections import Counter
from collections.abc import Callable, Iterator
from datetime import timedelta
from itertools import chain, repeat
from pathlib import Path
from typing import Any

import httpx
import pytest

from notify.apple import Asked, FakeApple, Reply, key, refuse, serve_apple
from notify.fakes import Browser, FakeD1, PushService, add_user, add_vapid, migrate, serve_push
from notify.phones_world import (
    ANN,
    CLOSED,
    DAY,
    ELM,
    FIR,
    LINCOLN,
    MIGRATION,
    OAK,
    PINE,
    TABLES,
    Night,
    Says,
    add_phone,
    database,
    no_secrets_in,
    ny,
    start_of,
    starts_in,
    tables,
    to_whom,
    token_of,
)
from notify.test_cli import ARGS, IDS, opened, world
from snowlight.live.cli import DEFAULT_CONFIG
from snowlight.notify import cli as web_cli
from snowlight.notify import phones, phones_store
from snowlight.notify.apns import CARD_TOPIC, Key
from snowlight.schemas.vocab import Status

ROOT = Path(__file__).resolve().parents[2]
ALERTS = phones.Switches(alerts=True, card=False)


@pytest.fixture
def apple(tmp_path: Path) -> Iterator[FakeApple]:
    yield from serve_apple(tmp_path)


@pytest.fixture
def push() -> Iterator[PushService]:
    yield from serve_push()


@pytest.fixture
def night(apple: FakeApple) -> Night:
    return Night(database(), apple)


@pytest.fixture(autouse=True)
def nothing_private_is_said(
    capsys: pytest.CaptureFixture[str], caplog: pytest.LogCaptureFixture
) -> Iterator[None]:
    """Whatever a test does: no token, name or key in the output or a log."""
    caplog.set_level(logging.INFO)
    yield
    no_secrets_in("".join(capsys.readouterr()) + caplog.text)


def said(capsys: pytest.CaptureFixture[str]) -> str:
    out = capsys.readouterr().out
    no_secrets_in(out)
    return out


def test_the_tables_are_the_contracts() -> None:
    """Migration 0007 when it is here, and the test's own copy of it, have the same columns."""
    own = FakeD1()
    own.db.executescript(TABLES)
    assert tables(own.db) == tables(database().db)
    if MIGRATION is not None:
        bare = FakeD1()
        migrate(bare.db)
        assert tables(bare.db) == tables(own.db)


# --- when nothing goes out ----------------------------------------------------------------


def test_the_switches_land_off_and_only_on_is_on(tmp_path: Path) -> None:
    assert phones.Switches.load() == phones.Switches(alerts=False, card=False)
    file = tmp_path / "phones.yaml"
    for text, alerts, card in (
        ('alerts: "on"\ncard: "off"\n', True, False),
        ('alerts: "off"\ncard: "on"\n', False, True),
        ("alerts: on\ncard: yes\n", False, False),  # YAML's true is not the word "on"
        ("alerts: 'ON'\n", False, False),
        ("- on\n", False, False),
        ("alerts: [\n", False, False),
    ):
        file.write_text(text)
        assert phones.Switches.load(file) == phones.Switches(alerts=alerts, card=card), text
    assert phones.Switches.load(tmp_path / "none.yaml") == phones.Switches()


def test_dark_and_green_without_switches_secrets_or_tables(
    night: Night, capsys: pytest.CaptureFixture[str]
) -> None:
    add_phone(night.fake, "p1", LINCOLN)
    night.says = {LINCOLN: CLOSED}
    whole = dict(night.env)
    night.switches = phones.Switches()
    assert night.run(ny(6)) == []
    assert said(capsys) == "phones: both switches are off: nothing to send\n"
    night.switches = phones.Switches(alerts=True)
    for name in ("APNS_KEY_ID", "APNS_KEY_P8", "APNS_TEAM_ID"):
        night.env = {**whole, name: ""}
        assert night.run(ny(6)) == []
        assert said(capsys) == "phones: no key for Apple's push service: nothing to send\n"
    night.env = {**whole, "CLOUDFLARE_API_TOKEN": ""}
    assert night.run(ny(6)) == []
    assert said(capsys) == "phones: no Cloudflare secrets: nothing to send\n"
    night.env = {**whole, "APNS_KEY_P8": "not a key"}
    assert night.run(ny(6)) == []
    assert said(capsys) == "::warning::phones: APNS_KEY_P8 is not a private key: nothing is sent\n"
    assert night.fake.statements == [], "the database was not asked"

    night.env = whole
    bare = FakeD1()
    migrate(bare.db, skip=lambda name: name.endswith("_phones.sql"))
    night.fake = bare
    assert night.run(ny(6)) == []
    assert said(capsys) == "phones: the tables for phones are not there yet: nothing to send\n"


def test_an_old_missing_or_broken_file_sends_no_status(
    night: Night, capsys: pytest.CaptureFixture[str]
) -> None:
    add_phone(night.fake, "p1", LINCOLN)
    night.says = {LINCOLN: CLOSED}
    night.switches = ALERTS
    closings, opens, forecast = night.files(ny(6))
    assert closings is not None
    other = closings.replace(b"2026-09-24", b"2026-09-25")
    for files, at, why in (
        ((closings, opens, forecast), ny(6, 25), "the closings file is old"),
        ((None, None, None), ny(6), "no closings file"),
        ((b"{}", opens, None), ny(6), "the closings file does not read"),
        ((other, opens, None), ny(6), "the closings file is for another directory"),
    ):
        night.how = {"files": lambda *_a, files=files: files}
        assert night.run(at) == []
        assert why in said(capsys)

    def fails(*_args: Any) -> Any:
        raise httpx.ConnectError("https://example.com/Lincoln High")

    night.how = {"files": fails}
    assert night.run(ny(6)) == []
    assert "the public files could not be read (ConnectError)" in said(capsys)
    # Nothing of this was taken for "no closing": it goes out when the file is back.
    night.how = {}
    assert to_whom(night.run(ny(6, 5))) == ["p1"]


# --- alerts --------------------------------------------------------------------------------


def test_a_closing_is_told_once_to_each_phone_that_saved_the_school(
    night: Night, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = night.fake
    night.switches = ALERTS
    add_phone(fake, "p1", LINCOLN, OAK)
    add_phone(fake, "p2", OAK, LINCOLN, LINCOLN, env="sandbox")
    add_phone(fake, "p3", OAK)
    add_phone(fake, "p4", LINCOLN, status=0)
    night.says = {LINCOLN: Says(posted=ny(5, 55))}
    asked = night.run(ny(6))
    assert to_whom(asked) == ["p1", "p2"]
    assert "2 alerts due, 2 sent, 0 for the next pass" in said(capsys)
    [one] = [each for each in asked if each.token == token_of("p1")]
    assert one.path == f"/3/device/{token_of('p1')}"
    assert one.headers["apns-push-type"] == "alert"
    assert one.headers["apns-topic"] == "com.snowlightmap.app"
    assert one.headers["apns-priority"] == "10"
    assert one.headers["apns-collapse-id"] == f"st-{LINCOLN}-0112"
    assert int(one.headers["apns-expiration"]) == int(ny(0, 0, DAY + timedelta(1)).timestamp())
    assert one.json["aps"]["alert"] == {"title": "Lincoln High", "body": "Closed today."}
    assert one.json["aps"]["interruption-level"] == "time-sensitive"
    [other] = [each for each in asked if each.token == token_of("p2")]
    assert other.path.startswith("/sandbox/"), "a phone from Xcode has Apple's other host"
    assert night.sent("p1") == {f"{LINCOLN}|status|2027-01-12": "closed#1"}
    assert night.until(ny(6, 5), ny(9)) == [], "never twice"
    night.says[LINCOLN] = Says(Status.DELAYED, shift=120)
    [again] = [one for one in night.run(ny(9, 5)) if one.token == token_of("p1")]
    assert again.json["aps"]["alert"]["body"] == "2-hour delay today."
    assert again.headers["apns-collapse-id"] == one.headers["apns-collapse-id"], "in its place"


def test_a_closing_that_leaves_the_map_is_not_taken_back_and_open_is_said(night: Night) -> None:
    night.switches = ALERTS
    add_phone(night.fake, "p1", LINCOLN)
    night.says = {LINCOLN: CLOSED}
    assert len(night.run(ny(6))) == 1
    night.says = {}
    assert night.until(ny(6, 5), ny(6, 50)) == []
    night.says = {LINCOLN: CLOSED}
    assert night.run(ny(6, 55)) == []
    night.says, night.opened = {}, {LINCOLN: DAY}
    [asked] = night.run(ny(7))
    assert asked.json["aps"]["alert"]["body"] == "Open today."
    assert asked.json["kind"] == "lifted"
    assert night.run(ny(7, 5)) == []


def test_at_most_four_statuses_a_school_and_day(night: Night) -> None:
    night.switches = ALERTS
    add_phone(night.fake, "p1", LINCOLN)
    asked = []
    for n in range(8):
        night.says = {LINCOLN: CLOSED if n % 2 else Says(Status.REMOTE)}
        asked += night.run(ny(6, 5 * n))
    assert len(asked) == 4


def test_chances_the_evening_check_and_quiet_hours(night: Night) -> None:
    night.switches = ALERTS
    evening = DAY - timedelta(1)
    night.chances = {0: 65, 1: 40}
    add_phone(night.fake, "p1", LINCOLN, chance=1)
    add_phone(night.fake, "p2", LINCOLN, OAK, night_before=1)
    add_phone(night.fake, "p3", LINCOLN, chance=1, threshold=70)
    [first] = night.run(ny(19, 30, evening))
    assert first.token == token_of("p1")
    assert first.json["aps"]["alert"]["body"] == "65% chance of no school tomorrow, Tuesday."
    assert first.json["aps"]["interruption-level"] == "active"
    assert first.headers["apns-collapse-id"] == f"ch-{LINCOLN}-0112"
    assert int(first.headers["apns-expiration"]) == int(ny(20, 15, evening).timestamp())
    checks = night.run(ny(20, 0, evening))
    assert to_whom(checks) == ["p2", "p2"]
    assert {one.json["kind"] for one in checks} == {"night"}
    assert {one.headers["apns-collapse-id"][:3] for one in checks} == {"nb-"}
    assert night.run(ny(20, 5, evening)) == []
    night.chances = {0: 85}
    risen = night.run(ny(21, 0, evening))
    assert to_whom(risen) == ["p1", "p3"]
    assert {one.token: one.json["aps"]["alert"]["body"] for one in risen} == {
        token_of("p1"): "85% chance of no school tomorrow, Tuesday. It went up.",
        token_of("p3"): "85% chance of no school tomorrow, Tuesday.",
    }
    night.chances = {0: 99}
    assert night.until(ny(22, 0, evening), ny(23, 55, evening)) == [], "quiet hours"


def test_only_the_phones_of_a_changed_school_are_read(night: Night) -> None:
    fake = night.fake
    night.switches = ALERTS
    for n in range(30):
        add_phone(fake, f"p{n:02}", LINCOLN if n % 2 else OAK)
    night.run(ny(6))
    fake.statements.clear()
    night.run(ny(6, 5))
    assert not [sql for sql in fake.statements if "FROM phones" in sql], "nothing new: no phone"
    night.says = {LINCOLN: CLOSED}
    fake.statements.clear()
    assert len(night.run(ny(6, 10))) == 15
    assert phones_store.OF_SCHOOLS_SQL in fake.statements
    assert phones_store.ALL_SQL not in fake.statements
    fake.statements.clear()
    night.run(ny(6, 30))
    assert fake.statements.count(phones_store.ALL_SQL) == 1, "once for a new forecast file"
    fake.statements.clear()
    night.until(ny(6, 35), ny(6, 55))
    assert phones_store.ALL_SQL not in fake.statements


def test_a_phone_that_signs_up_after_the_closing_is_told_with_the_next_forecast(
    night: Night,
) -> None:
    night.switches = ALERTS
    night.says = {LINCOLN: CLOSED}
    add_phone(night.fake, "p1", OAK)
    night.run(ny(6))
    add_phone(night.fake, "new", LINCOLN)
    assert to_whom(night.until(ny(6, 5), ny(7))) == ["new"]


# --- what Apple answers ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("status", "reason"),
    [(410, "Unregistered"), (410, "ExpiredToken"), (400, "BadDeviceToken"),
     (400, "DeviceTokenNotForTopic")],
)  # fmt: skip
def test_a_phone_apple_says_is_gone_is_deleted(night: Night, status: int, reason: str) -> None:
    night.switches = ALERTS
    for n in range(3):
        add_phone(night.fake, f"p{n}", LINCOLN, OAK)
    night.apple.answer = lambda asked: (
        refuse(status, reason) if asked.token == token_of("p1") else None
    )
    night.faults = (f"/3/device/{token_of('p1')}: {{'reason': 'DeviceTokenNotForTopic'}}",)
    night.says = {LINCOLN: CLOSED, OAK: CLOSED}
    night.run(ny(6))
    assert night.there() == {"p0", "p2"}
    assert night.fake.rows("SELECT DISTINCT phone_id FROM phone_schools ORDER BY 1") == [
        ("p0",),
        ("p2",),
    ]
    assert len(night.sent("p0")) == 2


def test_a_phone_back_since_then_or_with_a_new_token_stays(night: Night) -> None:
    fake = night.fake
    night.switches = ALERTS
    add_phone(fake, "back", LINCOLN, seen_on="2027-01-12")
    add_phone(fake, "gone", LINCOLN, seen_on="2027-01-11")
    add_phone(fake, "swap", LINCOLN, seen_on="2027-01-11")
    when = int(ny(12, day=DAY - timedelta(1)).timestamp() * 1000)
    fresh = "UPDATE phones SET token = 'newer' WHERE id = 'swap'"

    def answer(_asked: Asked) -> Reply:
        return refuse(410, "Unregistered", timestamp=when)

    night.apple.answer = answer
    real = fake.handle

    def handle(request: httpx.Request) -> httpx.Response:
        if b"DELETE FROM phones" in request.content:  # the app came in with a new token
            fake.db.execute(fresh)
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]
    night.says = {LINCOLN: CLOSED}
    night.run(ny(6))
    assert night.there() == {"back", "swap"}


def test_more_than_half_gone_deletes_nobody(
    night: Night, capsys: pytest.CaptureFixture[str]
) -> None:
    night.switches = ALERTS
    for n in range(20):
        add_phone(night.fake, f"p{n:02}", LINCOLN)
    lost = {token_of(f"p{n:02}") for n in range(11)}
    night.apple.answer = lambda asked: refuse(410, "Unregistered") if asked.token in lost else None
    night.says = {LINCOLN: CLOSED}
    night.run(ny(6))
    assert len(night.there()) == 20
    assert "::warning::phones: more than half of the phones look gone" in said(capsys)
    # Ten of twenty is half and no more: those ten are deleted.
    lost.pop()
    night.says = {LINCOLN: Says(Status.REMOTE)}
    night.run(ny(6, 5))
    assert len(night.there()) == 10


def test_many_dead_installs_never_keep_the_news_from_the_others(night: Night) -> None:
    """The first storm of a season: over half of the phones that signed up are gone."""
    night.switches = ALERTS
    for n in range(500):
        add_phone(night.fake, f"p{n:03}", LINCOLN, commit=False)
    night.fake.db.commit()
    night.run(ny(5, 55))
    lost = {token_of(f"p{n:03}") for n in range(300)}
    night.apple.answer = lambda asked: refuse(410, "Unregistered") if asked.token in lost else None
    night.says = {LINCOLN: CLOSED}
    told = {asked.token for asked in night.run(ny(6))} - lost
    assert len(told) == 200, "all of them, in the first pass"
    assert len(night.there()) == 500, "and nobody is deleted"
    assert night.run(ny(6, 5)) == [], "the dead are not asked again five minutes later"


def test_when_nearly_all_look_gone_the_sender_stops(night: Night) -> None:
    night.switches = ALERTS
    for n in range(1000):
        add_phone(night.fake, f"p{n:03}", LINCOLN, commit=False)
    night.fake.db.commit()
    night.run(ny(5, 55))
    night.apple.answer = lambda _asked: refuse(400, "BadDeviceToken")
    night.says = {LINCOLN: CLOSED}
    assert len(night.run(ny(6))) == 200
    night.apple.answer = lambda _asked: None
    assert night.until(ny(6, 5), ny(6, 25)) == []
    assert len(set(to_whom(night.run(ny(6, 30))))) == 1000
    assert len(night.there()) == 1000


def test_a_phone_with_a_new_token_is_told_five_minutes_later(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN)
    night.switches = ALERTS
    night.run(ny(5, 55))

    real = night.fake.handle

    def handle(request: httpx.Request) -> httpx.Response:
        if b"DELETE FROM phones" in request.content:
            night.fake.db.execute("UPDATE phones SET token = ? WHERE id = 'p1'", (token_of("new"),))
        return real(request)

    night.fake.handle = handle  # type: ignore[method-assign]
    old = token_of("p1")
    night.apple.answer = lambda asked: refuse(410, "Unregistered") if asked.token == old else None
    night.says = {LINCOLN: CLOSED}
    night.run(ny(6))
    assert [asked.token for asked in night.run(ny(6, 5))] == [token_of("new")]


def test_the_turn_is_its_own_when_the_answer_was_lost(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN)
    night.run(ny(5, 55))
    night.says = {LINCOLN: CLOSED}
    real, lost = night.fake.handle, [True]

    def handle(request: httpx.Request) -> httpx.Response:
        answer = real(request)
        if b"json_set(value, '$.lease', ?1" in request.content and lost:
            lost.clear()
            return httpx.Response(502, json={"success": False, "errors": []})
        return answer

    night.fake.handle = handle  # type: ignore[method-assign]
    assert to_whom(night.run(ny(6))) == ["p1"]
    assert not lost


def test_a_card_apple_does_not_like_never_stops_the_alerts(night: Night) -> None:
    for n in range(60):
        add_phone(night.fake, f"p{n:02}", LINCOLN, card=True, commit=False)
    night.fake.db.commit()
    night.until(ny(4, 30), ny(4, 55))
    night.apple.answer = lambda asked: (
        refuse(413, "PayloadTooLarge") if asked.headers.get("apns-topic") == CARD_TOPIC else None
    )
    night.run(ny(5))
    night.says = {LINCOLN: CLOSED}
    assert len(set(to_whom(night.run(ny(5, 5))))) == 60


def test_a_wrong_key_stops_with_one_warning_and_deletes_nobody(
    night: Night, capsys: pytest.CaptureFixture[str]
) -> None:
    for n in range(300):
        add_phone(night.fake, f"p{n:03}", LINCOLN, card=n % 2 == 0, commit=False)
    night.fake.db.commit()
    night.apple.answer = lambda _asked: refuse(403, "InvalidProviderToken")
    night.says = {OAK: CLOSED, LINCOLN: CLOSED}
    asked = night.run(ny(6))
    assert len(asked) <= 2, "one a host"
    out = said(capsys)
    assert out.count("::warning::") == 1
    assert "Apple does not take our key" in out
    assert "InvalidProviderToken" in out
    assert len(night.there()) == 300
    night.apple.answer = lambda _asked: None
    night.fake.statements.clear()
    assert night.until(ny(6, 5), ny(6, 25)) == []
    assert not [sql for sql in night.fake.statements if "FROM phones" in sql], "no phone is read"
    assert len(set(to_whom(night.run(ny(6, 30))))) == 300, "all of it goes out with a good key"


def test_with_apple_down_for_hours_few_phones_are_read(night: Night) -> None:
    night.switches = ALERTS
    for n in range(100):
        add_phone(night.fake, f"p{n:03}", LINCOLN, commit=False)
    night.fake.db.commit()
    night.run(ny(5, 55))
    night.apple.answer = lambda _asked: refuse(503, "ServiceUnavailable")
    night.says = {LINCOLN: CLOSED}
    night.fake.statements.clear()
    assert night.until(ny(6), ny(7, 55))
    reads = [sql for sql in night.fake.statements if "FROM phones" in sql]
    assert len(reads) <= 9, "two passes, then one in three"
    night.apple.answer = lambda _asked: None
    back = to_whom(night.until(ny(8), ny(8, 15)))
    assert Counter(back).most_common(1)[0][1] == 1
    assert len(back) == 100, "within a quarter of an hour, each once"


@pytest.mark.parametrize("reply", [refuse(429, "TooManyRequests"), refuse(503, "Shutdown")])
def test_what_apple_puts_off_goes_out_at_the_next_pass(night: Night, reply: Reply) -> None:
    night.switches = ALERTS
    for n in range(5):
        add_phone(night.fake, f"p{n}", LINCOLN)
    busy = {token_of("p3")}
    night.apple.answer = lambda asked: reply if asked.token in busy else None
    night.says = {LINCOLN: CLOSED}
    night.run(ny(6))
    assert night.sent("p3") == {}
    assert to_whom(night.run(ny(6, 5))) == ["p3"], "nobody else is sent it again"
    busy.clear()
    assert to_whom(night.run(ny(6, 10))) == ["p3"]
    assert night.run(ny(6, 15)) == []


def test_a_request_apple_refuses_is_counted_and_the_phone_stays(night: Night) -> None:
    night.switches = ALERTS
    for n in range(4):
        add_phone(night.fake, f"p{n}", LINCOLN)
    night.apple.answer = lambda asked: (
        refuse(413, "PayloadTooLarge") if asked.token == token_of("p1") else None
    )
    night.says = {LINCOLN: CLOSED}
    night.run(ny(6))
    row = "SELECT failures, failing_since FROM phones WHERE id = 'p1'"
    assert night.fake.rows(row) == [(1, int(ny(6).timestamp() * 1000))]
    night.apple.answer = lambda _asked: None
    night.says = {LINCOLN: Says(Status.REMOTE)}
    night.run(ny(6, 5))
    assert night.fake.rows(row) == [(0, None)]
    assert len(night.there()) == 4


# --- runs that die, hang or meet ------------------------------------------------------------


def test_a_run_that_dies_half_way_is_finished_by_the_next(night: Night) -> None:
    """GitHub kills the job: no more statements, nothing is given back."""
    fake = night.fake
    night.switches = ALERTS
    for n in range(500):
        add_phone(fake, f"p{n:03}", LINCOLN, commit=False)
    fake.db.commit()
    night.run(ny(5, 55))
    real, dead = fake.handle, False

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal dead
        if dead:
            raise httpx.ConnectError("the machine is gone")
        reply = real(request)
        dead = b"UPDATE phones SET sent" in request.content
        return reply

    fake.handle = handle  # type: ignore[method-assign]
    night.says = {LINCOLN: CLOSED}
    first = to_whom(night.run(ny(6)))
    assert 200 <= len(first) <= 400
    assert night.state("seen")["lease"] > 0
    fake.handle = real  # type: ignore[method-assign]
    second = to_whom(night.run(ny(6, 5)))
    told = Counter([*first, *second])
    assert len(told) == 500, "everyone"
    twice = sum(count - 1 for count in told.values())
    assert twice <= phones.BATCH, "at most one batch hears it again"


def test_a_closing_taken_back_while_a_run_was_dead_is_said_as_open(night: Night) -> None:
    fake = night.fake
    night.switches = ALERTS
    for n in range(300):
        add_phone(fake, f"p{n:03}", LINCOLN, commit=False)
    fake.db.commit()
    night.run(ny(5, 55))
    ticks = chain([0.0] * 2, repeat(1e9))
    night.how = {"monotonic": lambda: next(ticks)}  # the pass runs out of time after a batch
    night.says = {LINCOLN: CLOSED}
    told = to_whom(night.run(ny(6)))
    assert 0 < len(told) < 300
    night.how = {}
    night.says, night.opened = {}, {LINCOLN: DAY}
    lifted = night.run(ny(6, 5))
    assert to_whom(lifted) == told, "only those who heard of the closing"
    assert {one.json["kind"] for one in lifted} == {"lifted"}


def test_two_runs_at_once_send_once(night: Night, capsys: pytest.CaptureFixture[str]) -> None:
    fake = night.fake
    night.switches = ALERTS
    add_phone(fake, "p1", LINCOLN)
    night.says = {LINCOLN: CLOSED}
    inner: list[Any] = []

    def files(*_args: Any) -> Any:
        night.how = {}  # the second run comes while the first reads the files
        inner.extend(night.run(ny(6)))
        return night.files(ny(6))

    night.how = {"files": files}
    outer = night.run(ny(6))
    assert inner == []
    assert "another run is sending: nothing to do" in said(capsys)
    assert to_whom(outer) == ["p1"]
    assert night.state("seen")["lease"] == 0, "the turn is given back"
    # A run that died with the turn is not waited for past its time.
    until = int(ny(7).timestamp())
    fake.db.execute(
        "UPDATE phone_state SET value = json_set(value, '$.lease', ?) WHERE name = 'seen'", (until,)
    )
    fake.db.commit()
    night.says = {LINCOLN: Says(Status.REMOTE)}
    assert night.run(ny(6, 59)) == []
    assert to_whom(night.run(ny(7))) == ["p1"]


def test_a_database_that_takes_no_writes_sends_nothing(
    night: Night, capsys: pytest.CaptureFixture[str]
) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.says = {OAK: CLOSED, LINCOLN: CLOSED}
    real = night.fake.handle

    def handle(request: httpx.Request) -> httpx.Response:
        text = request.content
        if b"INSERT" in text or b"UPDATE" in text:
            return httpx.Response(429, json={"success": False, "errors": []})
        return real(request)

    night.fake.handle = handle  # type: ignore[method-assign]
    for minute in (0, 5, 10):
        assert night.run(ny(6, minute)) == []
        assert "::warning::phones: the pass stopped: " in said(capsys)


@pytest.mark.parametrize("row", ["seen", "card"])
@pytest.mark.parametrize("value", ["", "x", "[]", "null", "7", '{"v":2}', '{"v":1,"facts":"?"}'])
def test_a_memory_that_does_not_read_is_made_anew(night: Night, row: str, value: str) -> None:
    add_phone(night.fake, "p1", LINCOLN)
    night.fake.db.execute("INSERT INTO phone_state VALUES (?, ?)", (row, value))
    night.fake.db.commit()
    night.says = {LINCOLN: CLOSED}
    assert to_whom(night.run(ny(6))) == ["p1"]
    assert night.run(ny(6, 5)) == []
    assert night.state("seen")["v"] == 1


def test_an_odd_row_never_stops_the_others(night: Night) -> None:
    fake = night.fake
    night.switches = ALERTS
    add_phone(fake, "good", LINCOLN)
    add_phone(fake, "name", LINCOLN, names={LINCOLN: "\ud83c \x00 " * 500})
    add_phone(fake, "long", LINCOLN, names={LINCOLN: "\U0001f3eb" * 4000})
    add_phone(fake, "sent", LINCOLN)
    add_phone(fake, "json", LINCOLN)
    fake.db.execute("UPDATE phones SET sent = '[1' WHERE id = 'sent'")
    fake.db.execute("UPDATE phones SET schools = '{' WHERE id = 'json'")
    fake.db.commit()
    night.says = {LINCOLN: CLOSED}
    assert to_whom(night.run(ny(6))) == ["good", "long", "name", "sent"]
    assert night.run(ny(6, 5)) == []


# --- the storm card -------------------------------------------------------------------------


def kinds(asked: list[Asked]) -> list[str]:
    """What a pass did for cards: start, update, end, make, drop, list."""
    found = []
    for one in asked:
        if one.headers.get("apns-push-type") == "alert":
            continue
        if one.path.startswith("/3/device/"):
            found.append("start")
        elif one.path.startswith("/4/broadcasts/"):
            found.append(one.json["aps"]["event"])
        else:
            found.append({"POST": "make", "DELETE": "drop", "GET": "list"}[one.method])
    return found


def test_a_storm_morning_from_the_evening_before_to_noon(night: Night) -> None:  # noqa: PLR0915 - one long morning
    fake = night.fake
    add_phone(fake, "p1", LINCOLN, OAK, card=True)
    add_phone(fake, "p2", PINE, card=True)
    add_phone(fake, "p3", LINCOLN, card=False)
    add_phone(fake, "p4", OAK, card=True, env="sandbox")
    add_phone(fake, "p5", LINCOLN, card=True, no_start=True)
    evening = DAY - timedelta(1)
    night.chances[0] = 64
    assert night.until(ny(20, 0, evening), ny(21, 25, evening)) == []
    assert night.state("card")["units"] == {
        "d1300001": {"channel": None, "last": None, "ended": False, "evening": 64, "midnight": None}
    }
    night.chances[0] = 79
    assert night.until(ny(21, 30, evening), ny(4, 25)) == []
    night.chances[0] = 88
    assert kinds(night.run(ny(4, 30))) == ["make"], "one channel, for the one district"
    [channel] = night.apple.channels
    assert night.state("card")["units"]["d1300001"]["channel"] == channel
    assert night.until(ny(4, 35), ny(4, 55)) == []

    starts = night.run(ny(5))
    assert sorted(to_whom(starts)) == ["p1", "p2"]
    [one] = [each for each in starts if each.token == start_of("p1")]
    assert one.headers["apns-push-type"] == "liveactivity"
    assert one.headers["apns-topic"] == "com.snowlightmap.app.push-type.liveactivity"
    aps = one.json["aps"]
    assert aps["attributes"] == {
        "school": LINCOLN,
        "name": "Lincoln High",
        "day": "2027-01-12",
        "zone": "America/New_York",
    }
    assert aps["content-state"] == {
        "v": 1,
        "at": int(ny(5).timestamp()),
        "evening": 64,
        "midnight": 79,
        "now": 88,
        "near": 0,
        "call": None,
        "posted": None,
        "shift": None,
        "clock": None,
        "others": [],
    }
    assert aps["input-push-channel"] == channel
    assert "sound" not in aps
    assert "sound" not in aps["alert"]
    assert night.sent("p1") == {f"{LINCOLN}|card|2027-01-12": "started"}
    assert night.run(ny(5, 5)) == []

    night.says = {OAK: Says(posted=ny(5, 8))}  # the district next door closed
    asked = night.run(ny(5, 10))
    [update] = [each for each in asked if each.path.startswith("/4/")]
    assert update.path == "/4/broadcasts/apps/com.snowlightmap.app"
    assert update.headers["apns-channel-id"] == channel
    assert update.headers["apns-priority"] == "5"
    assert update.json["aps"]["content-state"]["near"] == 1

    night.says[LINCOLN] = Says(posted=ny(5, 41))
    asked = night.run(ny(5, 45))
    assert sorted(kinds(asked)) == ["update"]
    [update] = [each for each in asked if each.path.startswith("/4/")]
    assert update.headers["apns-priority"] == "10"
    assert to_whom([each for each in asked if each is not update]) == ["p1", "p3", "p5"]
    night.says[PINE] = Says(posted=ny(5, 51))
    night.run(ny(5, 55))
    rest = night.until(ny(6, 0), ny(11, 55))
    assert kinds(rest).count("end") == 1
    [end] = [each for each in rest if each.headers.get("apns-channel-id") and each.json["aps"][
        "event"] == "end"]  # fmt: skip
    assert end.json["aps"]["timestamp"] == int(ny(6, 25).timestamp())
    assert end.json["aps"]["content-state"]["call"] == "closed"
    assert not [each for each in rest if each.headers.get("apns-push-type") == "alert"], (
        "the end never rings"
    )
    assert "start" not in kinds(rest)
    assert kinds(night.run(ny(12))) == ["drop"]
    assert night.apple.channels == {}
    assert night.state("card") == {"v": 1, "day": {}, "units": {}}
    assert kinds(night.until(ny(12, 5), ny(17))) == ["list"], "once a day it looks for lost ones"


def test_no_card_starts_after_its_call(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    add_phone(night.fake, "p2", PINE, card=True)
    night.says = {LINCOLN: CLOSED}
    asked = night.until(ny(4, 30), ny(7, 30))
    assert to_whom(starts_in(asked)) == ["p2"]
    calm = Night(database(), night.apple, chances={0: 29})
    add_phone(calm.fake, "p1", LINCOLN, card=True)
    assert calm.until(ny(4, 30), ny(7, 30)) == []


def test_a_school_with_no_district_has_a_channel_of_its_own(night: Night) -> None:
    add_phone(night.fake, "p1", ANN, card=True)
    night.says = {LINCOLN: CLOSED, PINE: CLOSED}
    asked = night.until(ny(4, 30), ny(5))
    assert kinds(asked) == ["make", "start"]
    state = asked[-1].json["aps"]["content-state"]
    assert (state["now"], state["near"]) == (90, 1), "half of the district next door has posted"
    assert list(night.state("card")["units"]) == [f"s{ANN}"]


def test_each_time_zone_has_its_own_clock(night: Night) -> None:
    add_phone(night.fake, "east", LINCOLN, card=True)
    add_phone(night.fake, "west", ELM, card=True)
    asked = night.until(ny(4, 30), ny(6))
    starts = [(one.token, one.json["aps"]["timestamp"]) for one in starts_in(asked)]
    assert starts == [
        (start_of("east"), int(ny(5).timestamp())),
        (start_of("west"), int(ny(6).timestamp())),
    ]


def test_a_phone_that_turns_the_card_on_at_six_still_gets_one(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.until(ny(4, 30), ny(6))
    add_phone(night.fake, "late", FIR, card=True)
    asked = night.until(ny(6, 5), ny(7, 30))
    assert to_whom(starts_in(asked)) == ["late"]


def test_a_dead_card_token_is_dropped_and_the_phone_stays(night: Night) -> None:
    for n in range(3):
        add_phone(night.fake, f"p{n}", LINCOLN, card=True)
    night.apple.answer = lambda asked: (
        refuse(410, "Unregistered") if asked.token == start_of("p1") else None
    )
    night.until(ny(4, 30), ny(5))
    assert night.there() == {"p0", "p1", "p2"}
    assert night.fake.rows("SELECT id FROM phones WHERE start_token IS NULL") == [("p1",)]
    night.says = {LINCOLN: CLOSED}
    assert "p1" in to_whom(night.run(ny(5, 5))), "its alerts still come"


def test_a_start_apple_put_off_is_tried_at_the_next_pass(night: Night) -> None:
    for n in range(3):
        add_phone(night.fake, f"p{n}", LINCOLN, card=True)
    busy = {start_of("p1")}
    night.apple.answer = lambda asked: (
        refuse(503, "ServiceUnavailable") if asked.token in busy else None
    )
    night.until(ny(4, 30), ny(5))
    busy.clear()
    assert to_whom(starts_in(night.run(ny(5, 5)))) == ["p1"]
    assert "start" not in kinds(night.until(ny(5, 10), ny(7)))


def test_a_card_is_ended_before_its_channel_goes_however_late(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.until(ny(4, 30), ny(6))
    asked = night.until(ny(12, 35), ny(12, 40))
    assert [kind for kind in kinds(asked) if kind != "alert"][:1] == ["end"]
    assert night.apple.channels == {}


def test_a_school_without_a_card_never_keeps_another_ones_up(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    add_phone(night.fake, "p2", PINE, card=True)
    night.says = {PINE: Says(Status.DELAYED)}
    night.until(ny(4, 30), ny(5))
    night.says |= {LINCOLN: CLOSED}
    asked = night.until(ny(5, 10), ny(5, 35))
    assert "end" not in kinds(asked)
    assert "end" in kinds(night.run(ny(5, 40))), "half an hour after its own call"


def test_a_phone_that_moves_leaves_its_old_school_out(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    add_phone(night.fake, "p2", OAK, card=True)
    night.until(ny(4, 30), ny(5))
    night.fake.db.execute(
        "UPDATE phones SET schools = (SELECT schools FROM phones WHERE id = 'p1') WHERE id = 'p2'"
    )
    night.fake.db.commit()
    night.run(ny(5, 30))
    night.says = {LINCOLN: CLOSED}
    night.until(ny(5, 35), ny(6))
    unit = night.state("card")["units"]
    assert [one["ended"] for one in unit.values()].count(True) == 0
    night.run(ny(6, 5))
    assert [one["ended"] for one in night.state("card")["units"].values()].count(True) == 1


def test_a_morning_without_live_files_still_gets_its_card(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.forecast_every = 600
    night.until(ny(4, 30), ny(4, 55))
    old = night.files(ny(3))
    night.how = {"files": lambda *_args: (*old[:2], night.files(ny(5))[2])}
    assert night.run(ny(5)) == []
    night.how = {}
    assert to_whom(starts_in(night.run(ny(5, 5)))) == ["p1"], "at the next pass with good files"


def test_a_full_house_keeps_the_highest_chances(
    night: Night, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("snowlight.notify.card.UNITS_MOST", 1)
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.chances = {0: 3, 1: 95}
    night.run(ny(21))
    add_phone(night.fake, "p2", OAK, card=True)
    night.run(ny(22))
    assert [unit["evening"] for unit in night.state("card")["units"].values()] == [95]


def test_a_start_with_no_answer_is_not_tried_again(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.until(ny(4, 30), ny(4, 55))
    night.apple.silent = lambda asked: asked.headers.get("apns-topic") == CARD_TOPIC
    night.how = {"apple": lambda one: night.apple.apple(one, clock=ny(5).timestamp, seconds=0.3)}
    assert len(starts_in(night.run(ny(5)))) == 1
    night.apple.silent = lambda _asked: False
    night.how = {}
    assert starts_in(night.until(ny(5, 5), ny(7))) == [], "Apple may have it: never a second card"
    assert len(night.apple.channels) == 1, "and it is kept up to date like any other"


def test_a_run_that_died_with_cards_on_leaves_none_running(night: Night) -> None:
    """It dies right after Apple took the starts: the next one knows of them."""
    fake = night.fake
    for n in range(3):
        add_phone(fake, f"p{n}", LINCOLN, card=True)
    night.until(ny(4, 30), ny(4, 55))
    real, dead = fake.handle, False

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal dead
        dead = dead or b"UPDATE phones SET sent" in request.content
        if dead:
            raise httpx.ConnectError("the machine is gone")
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]
    assert kinds(night.run(ny(5))) == ["start"] * 3
    fake.handle = real  # type: ignore[method-assign]
    rest = night.until(ny(5, 5), ny(12))
    assert kinds(rest).count("end") == 1
    assert night.apple.channels == {}


def test_channels_of_a_run_that_died_are_deleted_the_same_day(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.until(ny(4, 30), ny(5))
    night.apple.channels |= {"bG9zdDE=": True, "bG9zdDI=": True}  # made, never written down
    night.until(ny(5, 5), ny(16))
    assert night.apple.channels == {}
    # The run that stopped before noon and never came back until the next day.
    night.until(ny(4, 30, DAY + timedelta(1)), ny(5, 0, DAY + timedelta(1)))
    assert len(night.apple.channels) == 1
    late = night.run(ny(9, 0, DAY + timedelta(2)))
    assert "drop" in kinds(late)
    assert night.apple.channels == {}


def test_a_channel_apple_cannot_make_or_delete_is_asked_for_again(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    down = True
    night.apple.answer = lambda asked: (
        refuse(503, "ServiceUnavailable") if down and "/channels" in asked.path else None
    )
    night.until(ny(4, 30), ny(5))
    assert night.apple.channels == {}
    down = False
    assert kinds(night.run(ny(5, 5))) == ["make", "start"]
    night.until(ny(5, 10), ny(11, 55))
    down = True
    night.run(ny(12))
    assert len(night.apple.channels) == 1
    down = False
    night.run(ny(12, 5))
    assert night.apple.channels == {}


def test_the_card_switched_off_ends_what_runs(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)
    night.until(ny(4, 30), ny(5))
    night.switches = ALERTS
    assert kinds(night.run(ny(5, 5))) == ["end"]
    assert kinds(night.run(ny(5, 10))) == ["drop"]
    assert night.apple.channels == {}
    assert night.until(ny(5, 15), ny(7)) == []


def test_alerts_off_sends_the_card_alone(night: Night) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True, chance=1, night_before=1)
    night.switches = phones.Switches(alerts=False, card=True)
    asked = night.until(ny(4, 30), ny(5))
    night.says = {LINCOLN: CLOSED}
    asked += night.until(ny(5, 5), ny(12))
    assert Counter(kinds(asked)) == {"make": 1, "start": 1, "update": 1, "end": 1, "drop": 1}
    assert night.apple.alerts() == []


def test_a_card_that_breaks_never_holds_an_alert_back(
    night: Night, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    add_phone(night.fake, "p1", LINCOLN, card=True)

    def breaks(*_args: Any) -> Any:
        raise KeyError("Lincoln High")

    monkeypatch.setattr("snowlight.notify.card.decide", breaks)
    night.says = {LINCOLN: CLOSED}
    assert "p1" in to_whom(night.run(ny(6)))
    assert "::warning::phones: the storm card stopped: KeyError" in said(capsys)


def test_a_silent_apple_ends_the_pass(night: Night) -> None:
    """No answer at all: the host is left alone after a few tries, and the pass goes on."""
    night.switches = ALERTS
    for n in range(400):
        add_phone(night.fake, f"p{n:03}", LINCOLN, commit=False)
    night.fake.db.commit()
    night.apple.silent = lambda _asked: True
    night.how = {"apple": lambda one: night.apple.apple(one, clock=ny(6).timestamp, seconds=0.2)}
    night.says = {LINCOLN: CLOSED}
    night.run(ny(6))
    assert night.state("seen")["again"] == [LINCOLN]
    night.apple.silent = lambda _asked: False
    night.how = {}
    assert len(to_whom(night.run(ny(6, 5)))) == 400


# --- the command ------------------------------------------------------------------------------


def test_the_command_is_its_own_and_says_one_line_with_the_switches_off() -> None:
    done = subprocess.run(
        [sys.executable, "-m", "snowlight.notify.phones"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        env={"PATH": "/usr/bin:/bin"},
        timeout=60,
        check=False,
    )
    assert (done.returncode, done.stderr) == (0, "")
    assert done.stdout == "phones: both switches are off: nothing to send\n"


def test_the_web_sender_never_loads_it() -> None:
    """A fault in these files cannot reach the site's own notifications."""
    code = (
        "import sys; from snowlight.cli import build_parser; build_parser();"
        "from snowlight.notify import cli, deliver;"
        "print([m for m in sys.modules if m.startswith('snowlight.notify.') and"
        " m.rsplit('.')[-1] in {'phones', 'phones_store', 'apns', 'card', 'words'}])"
    )
    done = subprocess.run(  # noqa: S603 - our own module
        [sys.executable, "-c", code],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.stdout == "[]\n", done.stderr


def test_the_real_configuration_is_there() -> None:
    assert DEFAULT_CONFIG.exists()
    assert phones.CONFIG.exists()
    assert isinstance(key(), Key)


# --- the site's own notifications ---------------------------------------------------------------


def web_pass(fake: FakeD1, push: PushService, browser: Browser) -> tuple[list[Any], list[Any]]:
    """What the site's own sender sends (as the browser reads it) and writes down."""
    push.received.clear()
    assert web_cli.run_status(ARGS, world(fake)) == 0
    got = [(path, opened(browser, body)) for path, _headers, body in push.received]
    kept = fake.rows(
        "SELECT user_id, school_id, kind, day, value FROM notify_sent ORDER BY 1,2,3,4"
    )
    return sorted(got, key=str), kept


def test_whatever_breaks_here_the_site_sends_what_it_always_did(
    night: Night, push: PushService, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*_args: Any, **_more: Any) -> Any:
        raise RuntimeError("broken")

    def no_answer(_asked: Asked) -> bool:
        return True

    browser = Browser.make(push.endpoint("web"))

    def site() -> FakeD1:
        fake = database()
        add_vapid(fake)
        add_user(fake, "u1", [(IDS[0], "Lincoln High"), (IDS[5], "Saint Ann")], [browser])
        add_phone(fake, "p1", LINCOLN, card=True)
        return fake

    alone = web_pass(site(), push, browser)
    assert len(alone[0]) == 3
    quick = {"apple": lambda one: night.apple.apple(one, seconds=0.2)}
    ways: list[Callable[[], None]] = [
        lambda: None,
        lambda: setattr(night.apple, "silent", no_answer),
        lambda: setattr(night.apple, "answer", lambda _asked: refuse(403, "InvalidProviderToken")),
        lambda: setattr(night.apple, "answer", lambda _asked: refuse(410, "Unregistered")),
        lambda: setattr(night, "how", {**quick, "files": broken}),
        lambda: setattr(night, "how", {**quick, "apple": broken}),
        lambda: setattr(night, "how", {**quick, "client": broken}),
        lambda: monkeypatch.setattr("snowlight.notify.phones._work", broken),
        lambda: monkeypatch.setattr("snowlight.notify.phones_store.take", broken),
    ]
    for breaks in ways:
        night.fake, night.says = site(), {LINCOLN: CLOSED}
        night.apple.answer, night.apple.silent = lambda _asked: None, lambda _asked: False
        night.how = quick
        breaks()
        night.run(ny(5))
        night.run(ny(5, 5))
        assert web_pass(night.fake, push, browser) == alone

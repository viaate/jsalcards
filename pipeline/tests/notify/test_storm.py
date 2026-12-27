"""A storm night's sender: it reads little from D1 when little changed, one dead push service
holds back nobody else, the wait is shared, and a log that cannot be written stops the pass
before the first send. Nobody loses a notification for any of it.

Every account, school, key and address here is SYNTHETIC.
"""

import json
import threading
import time
from collections import Counter
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from itertools import chain, repeat

import httpx
import pytest

from notify.fakes import API, Browser, FakeD1, add_user, add_vapid, d1, routed
from notify.test_cli import (
    ARGS,
    CLOSINGS,
    IDS,
    MADE,
    SEASON,
    blank,
    database,
    directory,
    moved,
    opens_for,
    shows,
    world,
)
from snowlight.notify import cli, store
from snowlight.notify.d1 import D1Error, Secrets
from snowlight.notify.deliver import PROBES, Clock, deliver
from snowlight.notify.rules import Account, Push, School, Settings, Subscription
from snowlight.notify.webpush import Delivery, Message
from snowlight.schemas.predictions import PredictionsFile

DAY = date(2027, 1, 12)
APPLE, GOOGLE = "https://web.push.apple.com", "https://fcm.googleapis.com"


@pytest.fixture(autouse=True)
def no_waiting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("snowlight.notify.deliver.PROBE_PAUSE", 0.0)


def account(n: int, *hosts: str, schools: int = 1) -> Account:
    return Account(
        user_id=f"u{n:04}",
        schools=tuple(School(f"{s:012}", f"School {s}") for s in range(schools)),
        settings=Settings(),
        subscriptions=tuple(
            Subscription(f"{host}/{n}-{i}", "k", "a") for i, host in enumerate(hosts)
        ),
    )


def pushes_for(accounts: list[Account], day: date = DAY) -> list[Push]:
    return [
        Push(a.user_id, school, "status", day, "closed#1", {"v": 1}, 60, "high", "t")
        for a in accounts
        for school in a.schools
    ]


def log_for(accounts: list[Account]) -> FakeD1:
    fake = database()
    for a in accounts:
        add_user(fake, a.user_id, [])
    return fake


# --- sending ---------------------------------------------------------------------------


def test_a_push_service_that_does_not_answer_holds_back_only_its_own_browsers() -> None:
    accounts = [account(n, APPLE if n % 3 == 0 else GOOGLE) for n in range(120)]
    fake = log_for(accounts)
    tried: Counter[str] = Counter()

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        host = subscription.endpoint.rsplit("/", 1)[0]
        tried[host] += 1
        return Delivery.NO_ANSWER if host == APPLE else Delivery.SENT

    report = deliver(d1(fake), pushes_for(accounts), accounts, send, MADE)
    assert report.sent == 80, "everyone on the other service is told in this pass"
    assert tried[APPLE] <= 16 + PROBES, "one round waits for it, then one browser at a time"
    assert report.failed == 40
    assert report.left == {IDS_0}, "its schools are due again at the next pass"
    assert len(told_in(fake)) == 80


IDS_0 = f"{0:012}"


def told_in(fake: FakeD1) -> list[tuple[str, ...]]:
    """The log's rows but the check of the first write (:func:`store.check_writes`)."""
    return fake.rows("SELECT * FROM notify_sent WHERE day > '2000-01-01'")


@pytest.mark.parametrize("silent_for", [1, 3])
def test_a_phone_is_told_when_its_service_answers_again(silent_for: int) -> None:
    """A phone and a laptop each: the laptop's push is logged, so only this pass can still
    reach the phone."""
    accounts = [account(n, APPLE, GOOGLE, schools=2) for n in range(60)]
    got: Counter[str] = Counter()
    tries = Counter[str]()

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        if subscription.endpoint.startswith(APPLE):
            tries["apple"] += 1
            if tries["apple"] <= 16 + silent_for - 1:  # one round, and then the first probes
                return Delivery.NO_ANSWER
        got[subscription.endpoint] += 1
        return Delivery.SENT

    fake = log_for(accounts)
    report = deliver(d1(fake), pushes_for(accounts), accounts, send, MADE)
    assert len(got) == 120, "every phone and every laptop"
    assert set(got.values()) == {2}, "each school once"
    assert (report.sent, report.browsers, report.failed) == (120, 240, 0)
    assert report.left == set()
    assert len(told_in(fake)) == 120


def test_a_service_is_tried_again_while_a_long_pass_goes_on() -> None:
    """Its browsers do not wait for the end, which the deadline may cut off."""
    accounts = [account(n, APPLE, GOOGLE) for n in range(100)]
    now = 0.0
    phones: list[str] = []

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        nonlocal now
        if not subscription.endpoint.startswith(APPLE):
            now += 1.0
            return Delivery.SENT
        if now < 40:
            return Delivery.NO_ANSWER
        phones.append(subscription.endpoint)
        return Delivery.SENT

    clock = Clock(seconds=99, monotonic=lambda: now)
    deliver(d1(log_for(accounts)), pushes_for(accounts), accounts, send, MADE, clock)
    assert len(set(phones)) == 100


def test_a_phone_that_failed_once_gets_the_other_schools() -> None:
    accounts = [account(1, APPLE, GOOGLE, schools=3)]
    calls: Counter[str] = Counter()

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        calls[subscription.endpoint] += 1
        phone = subscription.endpoint.startswith(APPLE)
        return Delivery.FAILED if phone and calls[subscription.endpoint] == 1 else Delivery.SENT

    report = deliver(d1(log_for(accounts)), pushes_for(accounts), accounts, send, MADE)
    assert (report.browsers, report.failed) == (6, 0)


def test_one_account_without_an_answer_does_not_close_a_service_at_the_end() -> None:
    """Its five schools are one browser that waits, not five."""
    accounts = [account(1, GOOGLE, schools=5), *(account(n, GOOGLE) for n in range(2, 5))]
    most: list[int] = []
    under_way = 0
    lock = threading.Lock()

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        nonlocal under_way
        if not subscription.endpoint.endswith("/1-0"):
            return Delivery.SENT
        with lock:
            under_way += 1
            most.append(under_way)
        time.sleep(0.02)
        with lock:
            under_way -= 1
        return Delivery.NO_ANSWER

    report = deliver(d1(log_for(accounts)), pushes_for(accounts), accounts, send, MADE)
    assert max(most) == 1
    assert len(most) == 2, "once in the rounds, once at the end"
    assert (report.sent, report.failed) == (3, 5)


def test_a_push_sent_at_the_end_is_logged_16_at_a_time() -> None:
    accounts = [account(n, APPLE) for n in range(60)]
    fake = log_for(accounts)
    tries, unlogged = 0, 0
    most: list[int] = []
    real = fake.handle
    lock = threading.Lock()

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal unlogged
        if b"INSERT INTO notify_sent" in request.content:
            most.append(unlogged)
            unlogged = 0
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]

    def send(_subscription: Subscription, _message: Message, _now: int) -> Delivery:
        nonlocal tries, unlogged
        with lock:
            tries += 1
            if tries <= 16:
                return Delivery.NO_ANSWER
            unlogged += 1
        return Delivery.SENT

    report = deliver(d1(fake), pushes_for(accounts), accounts, send, MADE)
    assert (report.sent, report.records, report.left) == (60, 60, set())
    assert max(most) <= 16
    assert len(told_in(fake)) == 60


def test_single_browsers_without_an_answer_do_not_close_a_service() -> None:
    accounts = [account(n, GOOGLE) for n in range(60)]

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        lost = subscription.endpoint.endswith(("/7-0", "/31-0"))
        return Delivery.NO_ANSWER if lost else Delivery.SENT

    report = deliver(d1(log_for(accounts)), pushes_for(accounts), accounts, send, MADE)
    assert (report.sent, report.failed) == (58, 2)


def test_a_browser_that_failed_is_tried_once_more_at_the_end() -> None:
    accounts = [account(1, GOOGLE, schools=4)]
    tried: list[str] = []

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        tried.append(subscription.endpoint)
        return Delivery.FAILED

    report = deliver(d1(log_for(accounts)), pushes_for(accounts), accounts, send, MADE)
    assert len(tried) == 2
    assert (report.sent, report.failed) == (0, 4)
    assert len(report.left) == 4, "all four are due again"


def test_pushes_go_out_side_by_side_and_the_log_keeps_every_one() -> None:
    accounts = [account(n, GOOGLE) for n in range(40)]
    fake = log_for(accounts)
    together = threading.Barrier(8, timeout=10)
    threads: set[int] = set()

    def send(_subscription: Subscription, _message: Message, _now: int) -> Delivery:
        threads.add(threading.get_ident())
        together.wait()  # passes only while 8 sends are under way at once
        return Delivery.SENT

    db = d1(fake)
    report = deliver(db, pushes_for(accounts), accounts, send, MADE)
    assert (report.sent, report.records) == (40, 40)
    assert threading.get_ident() not in threads
    assert len(fake.rows("SELECT DISTINCT user_id FROM notify_sent")) == 40


def test_a_log_that_stops_taking_rows_loses_at_most_16() -> None:
    accounts = [account(n, GOOGLE) for n in range(100)]
    fake = log_for(accounts)
    sent: list[str] = []
    real, inserts = fake.handle, 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal inserts
        if b"INSERT INTO notify_sent" in request.content:
            inserts += 1
            if inserts > 3:
                return httpx.Response(429, json={"success": False, "errors": []})
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        sent.append(subscription.endpoint)
        return Delivery.SENT

    with pytest.raises(D1Error):
        deliver(d1(fake), pushes_for(accounts), accounts, send, MADE)
    logged = len(told_in(fake))
    assert logged == 32
    assert len(sent) - logged == 16


def test_a_database_that_cannot_be_written_sends_nothing() -> None:
    """The same few people would get the same push again at every pass."""
    accounts = [account(n, GOOGLE) for n in range(40)]
    fake = log_for(accounts)
    real = fake.handle

    def handle(request: httpx.Request) -> httpx.Response:
        if b"INSERT INTO notify_sent" in request.content:
            return httpx.Response(429, json={"success": False, "errors": []})
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]
    sent: list[str] = []

    def send(subscription: Subscription, _message: Message, _now: int) -> Delivery:
        sent.append(subscription.endpoint)
        return Delivery.SENT

    for _ in range(3):
        with pytest.raises(D1Error):
            deliver(d1(fake), pushes_for(accounts), accounts, send, MADE)
    assert sent == []


def test_the_wait_is_shared_and_today_goes_first() -> None:
    accounts = [account(n, GOOGLE) for n in range(200)]
    tomorrow = pushes_for(accounts, DAY + timedelta(days=1))
    last_told: list[set[str]] = []
    for minutes in (0, 5):
        ticks = chain([0.0] * 7, repeat(1e9))
        told: list[str] = []

        def send(
            subscription: Subscription, _message: Message, _now: int, told: list[str] = told
        ) -> Delivery:
            told.append(subscription.endpoint)
            return Delivery.SENT

        report = deliver(
            d1(log_for(accounts)),
            [*tomorrow, *pushes_for(accounts[150:])],
            accounts,
            send,
            MADE + timedelta(minutes=minutes),
            Clock(seconds=10, monotonic=lambda ticks=ticks: next(ticks)),  # type: ignore[misc]
        )
        today = {f"{GOOGLE}/{n}-0" for n in range(150, 200)}
        assert set(told[:50]) == today, "today's news before tomorrow's"
        assert report.held == 250 - len(told) > 0
        last_told.append(set(told[50:]))
    first, second = last_told
    assert first != second, "another place in line at each pass"


# --- reading ---------------------------------------------------------------------------


@pytest.fixture
def crowd() -> tuple[FakeD1, list[str]]:
    """60 accounts on school 0 (closed in the file) and 60 on one the file never names; D1
    says a full read costs what 5,000 accounts would."""
    fake = database()
    add_vapid(fake)
    for n in range(60):
        add_user(fake, f"a{n:02}", [(IDS[0], "Lincoln High")], [Browser.make(f"{GOOGLE}/a{n:02}")])
        add_user(fake, f"b{n:02}", [("000000000009", "Pine")], [Browser.make(f"{GOOGLE}/b{n:02}")])
    fake.rows_read = lambda sql, returned: 50_000 if sql == store.SAVED_SQL else returned
    return fake, []


def passing(
    fake: FakeD1, got: list[str], answer: Callable[[str], int] = lambda _url: 201
) -> Callable[..., int]:
    """One status pass at so many minutes after MADE; returns how many statements it asked."""

    def push(request: httpx.Request) -> httpx.Response:
        status = answer(str(request.url))
        if status < 300:
            got.append(str(request.url).rsplit("/", 1)[1])
        return httpx.Response(status)

    def run(minutes: int, closings: bytes = CLOSINGS, opens: bytes | None = None) -> int:
        at = MADE + timedelta(minutes=minutes)
        here = world(fake, now=at, closings=moved(closings, at), opens=opens)
        here.client = lambda: routed(fake, push)
        before = len(fake.statements)
        assert cli.run_status(ARGS, here) == 0
        return len(fake.statements) - before

    return run


def asked(fake: FakeD1, since: int) -> str:
    return "\n".join(fake.statements[since:])


def test_an_unchanged_file_reads_no_account(
    crowd: tuple[FakeD1, list[str]], capsys: pytest.CaptureFixture[str]
) -> None:
    fake, got = crowd
    run = passing(fake, got)
    run(0)
    assert len(set(got)) == 60
    got.clear()
    capsys.readouterr()
    assert run(5) == 2, "is there a browser; the key pair and what the last pass had seen"
    assert got == []
    assert "nothing new since the last pass" in capsys.readouterr().out


def test_a_changed_school_reads_only_its_own_accounts(crowd: tuple[FakeD1, list[str]]) -> None:
    fake, got = crowd
    run = passing(fake, got)
    without = moved(CLOSINGS, MADE, drop_first_row_of_jan12=True)
    run(0, without)
    got.clear()
    fake.params.clear()
    run(5)  # school 0's closing on Jan 12 comes in
    assert sorted(got) == [f"a{n:02}" for n in range(60)]
    asked_for = json.dumps(fake.params)
    assert "a59" in asked_for
    assert "b01" not in asked_for, "nobody else's rows are read"


def test_someone_who_just_saved_a_school_is_told_within_the_hour(
    crowd: tuple[FakeD1, list[str]],
) -> None:
    fake, got = crowd
    run = passing(fake, got)
    run(0)
    got.clear()
    add_user(fake, "new", [(IDS[0], "Lincoln High")], [Browser.make(f"{GOOGLE}/new")])
    for minutes in range(5, 65, 5):
        run(minutes)
    assert set(got) == {"new"}
    assert len(got) == 2, "once for each day the school shows"


def test_few_accounts_are_read_at_every_pass() -> None:
    fake, got = database(), []  # type: tuple[FakeD1, list[str]]
    add_vapid(fake)
    add_user(fake, "u1", [(IDS[0], "Lincoln High")], [Browser.make(f"{GOOGLE}/u1")])
    run = passing(fake, got)
    run(0)
    got.clear()
    add_user(fake, "new", [(IDS[0], "Lincoln High")], [Browser.make(f"{GOOGLE}/new")])
    run(5)
    assert set(got) == {"new"}


def test_a_push_nobody_took_is_sent_at_the_next_pass(crowd: tuple[FakeD1, list[str]]) -> None:
    fake, got = crowd
    down = True
    run = passing(fake, got, lambda url: 503 if down and url.endswith("a07") else 201)
    run(0)
    assert len(set(got)) == 59
    got.clear()
    run(5)
    assert got == []
    down = False
    run(10)
    assert set(got) == {"a07"}
    before = len(fake.statements)
    run(15)
    assert store.SAVED_SQL not in asked(fake, before), "nothing is left over"


def test_what_the_deadline_left_goes_out_next_time(crowd: tuple[FakeD1, list[str]]) -> None:
    fake, got = crowd

    def push(request: httpx.Request) -> httpx.Response:
        got.append(str(request.url).rsplit("/", 1)[1])
        return httpx.Response(201)

    ticks = chain([0.0] * 2, repeat(1e9))
    here = world(fake, now=MADE)
    here.client = lambda: routed(fake, push)
    here.deadline = lambda: Clock(seconds=10, monotonic=lambda: next(ticks))
    assert cli.run_status(ARGS, here) == 0
    assert 0 < len(got) < 60
    passing(fake, got)(5)
    assert len(got) == 120
    assert max(Counter(got).values()) == 2, "each day once"


def test_a_pass_that_failed_halfway_is_made_good(
    crowd: tuple[FakeD1, list[str]], capsys: pytest.CaptureFixture[str]
) -> None:
    fake, got = crowd
    real, inserts = fake.handle, 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal inserts
        if b"INSERT INTO notify_sent" in request.content:
            inserts += 1
            if inserts == 3:
                return httpx.Response(400, json={"success": False, "errors": []})
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]
    run = passing(fake, got)
    run(0)
    assert "::warning::" in capsys.readouterr().out
    assert len(set(got)) < 60
    run(5)
    assert len(set(got)) == 60


def test_a_pass_that_failed_halfway_is_made_good_when_the_map_goes_back(
    crowd: tuple[FakeD1, list[str]],
) -> None:
    """Open, then closed (some are told, and the pass stops), then open as before."""
    fake, got = crowd
    run = passing(fake, got)
    gone = moved(CLOSINGS, MADE, drop_first_row_of_jan12=True)

    def opened(minutes: int) -> None:
        run(minutes, gone, opens_for(MADE + timedelta(minutes=minutes)))

    def closed_in_log() -> int:
        return len(
            fake.rows("SELECT 1 FROM notify_sent WHERE day = '2027-01-12' AND value LIKE 'closed%'")
        )

    opened(0)
    real, inserts = fake.handle, 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal inserts
        if b"INSERT INTO notify_sent" in request.content:
            inserts += 1
            if inserts == 3:
                return httpx.Response(400, json={"success": False, "errors": []})
        return real(request)

    fake.handle = handle  # type: ignore[method-assign]
    run(5)
    fake.handle = real  # type: ignore[method-assign]
    assert closed_in_log() == 16
    opened(10)
    assert closed_in_log() == 0, "they hear that it is open"
    before = len(fake.statements)
    opened(15)
    assert store.SAVED_SQL not in asked(fake, before), "nothing is left over"


def test_a_day_that_becomes_tomorrow_is_new(crowd: tuple[FakeD1, list[str]]) -> None:
    """The file shows Jan 13 already on Jan 11: due at the school's midnight, unchanged file."""
    fake, got = crowd
    run = passing(fake, got)
    evening = int((datetime(2027, 1, 12, 5, 50, tzinfo=UTC) - MADE).total_seconds() // 60)
    run(evening)  # 23:50 in Chicago on Jan 11
    assert len(got) == 60, "tomorrow, Jan 12"
    got.clear()
    run(evening + 15)
    assert len(got) == 60, "Jan 13, tomorrow from midnight"


def test_an_open_statement_is_new_and_a_lost_state_reads_all(
    crowd: tuple[FakeD1, list[str]],
) -> None:
    fake, got = crowd
    run = passing(fake, got)
    run(0)
    got.clear()
    gone = moved(CLOSINGS, MADE, drop_first_row_of_jan12=True)
    run(5, gone)
    at = MADE + timedelta(minutes=10)
    run(10, gone, opens_for(at))
    assert len(got) == 60, "open today"
    fake.db.execute("UPDATE settings SET value = 'x' WHERE name = ?", (store.PASS_ROW,))
    fake.db.commit()
    before = len(fake.statements)
    run(15, gone)
    assert store.SAVED_SQL in asked(fake, before)
    assert store.ACCOUNTS_OF_SQL not in asked(fake, before), "the log says all were told"
    assert len(got) == 60


def test_a_blank_file_and_back_sends_nothing(crowd: tuple[FakeD1, list[str]]) -> None:
    fake, got = crowd
    run = passing(fake, got)
    run(0)
    got.clear()
    run(5, blank(CLOSINGS, MADE))
    run(10)
    assert got == []


def test_the_reads_search_and_never_scan() -> None:
    """Only the list of saved schools walks a whole table (one row an account)."""
    db = database().db

    def scans(sql: str) -> list[str]:
        params = {str(n): "[]" for n in range(1, sql.count("?") + 1)}
        plan = [str(row[3]) for row in db.execute(f"EXPLAIN QUERY PLAN {sql}", params)]
        return [step for step in plan if step.startswith("SCAN") and "VIRTUAL TABLE" not in step]

    assert scans(store.ACCOUNTS_OF_SQL) == []
    assert scans(store.STATUS_SENT_OF_SQL) == []
    assert scans(store.CHANCE_SENT_OF_SQL) == []
    assert scans(store.SAVED_SQL) == ["SCAN users"]


# --- the predictions loop --------------------------------------------------------------


def test_the_loop_keeps_the_accounts_in_memory_and_checks_who_it_sends_to() -> None:
    from pathlib import Path  # noqa: PLC0415

    fake, got = database(), []  # type: tuple[FakeD1, list[str]]
    add_vapid(fake)
    for name in ("u1", "u2"):
        add_user(
            fake,
            name,
            [(IDS[0], "Lincoln High")],
            [Browser.make(f"{GOOGLE}/{name}")],
            settings={"chance": 0, "night_before": 1, "night_time": "17:00"},
        )
    fake.rows_read = lambda sql, returned: 50_000 if sql == store.ACCOUNTS_SQL else returned

    def push(request: httpx.Request) -> httpx.Response:
        got.append(str(request.url).rsplit("/", 1)[1])
        return httpx.Response(201)

    examples = Path(__file__).resolve().parents[1] / "schemas" / "examples"
    file = PredictionsFile.from_json_bytes((examples / "synthetic-predictions.json").read_bytes())
    before_five = now = datetime(2027, 1, 11, 22, 50, tzinfo=UTC)
    notifier = cli.ChanceNotifier(
        secrets=Secrets(token="tok", account="acct", api=API),  # noqa: S106 - a test token
        client=routed(fake, push),
        closings=lambda: shows(now),
        season=lambda: SEASON,
        pause=0,
    )

    def a_pass(minutes: int) -> str:
        nonlocal now
        now = before_five + timedelta(minutes=minutes)
        return notifier(file, directory(), now)

    assert "0 due" in a_pass(0)
    since = len(fake.statements)
    assert "0 due" in a_pass(5)
    assert len(fake.statements) - since == 2, "no account is read"
    # u2 logs out before its evening check: the accounts to send to are read again.
    fake.db.execute("DELETE FROM sessions WHERE user_id = 'u2'")
    fake.db.commit()
    since = len(fake.statements)
    assert "1 due, 1 sent" in a_pass(17)
    assert got == ["u1"]
    assert store.ACCOUNTS_SQL not in fake.statements[since:]
    assert "0 due" in a_pass(22)
    # An hour on, everyone is read again.
    since = len(fake.statements)
    a_pass(61)
    assert store.ACCOUNTS_SQL in fake.statements[since:]
    assert got == ["u1"]


def test_a_status_told_between_two_full_reads_holds_the_chance_back_until_it_is_lifted() -> None:
    """The status job writes to the log while the loop keeps its own copy of it."""
    from pathlib import Path  # noqa: PLC0415

    fake, got = database(), []  # type: tuple[FakeD1, list[str]]
    add_vapid(fake)
    add_user(
        fake,
        "u1",
        [(IDS[0], "Lincoln High")],
        [Browser.make(f"{GOOGLE}/u1")],
        settings={"chance": 0, "night_before": 1, "night_time": "17:00"},
    )
    fake.rows_read = lambda sql, returned: 50_000 if sql == store.ACCOUNTS_SQL else returned

    def push(request: httpx.Request) -> httpx.Response:
        got.append(str(request.url))
        return httpx.Response(201)

    examples = Path(__file__).resolve().parents[1] / "schemas" / "examples"
    file = PredictionsFile.from_json_bytes((examples / "synthetic-predictions.json").read_bytes())
    before_five = now = datetime(2027, 1, 11, 22, 50, tzinfo=UTC)
    notifier = cli.ChanceNotifier(
        secrets=Secrets(token="tok", account="acct", api=API),  # noqa: S106 - a test token
        client=routed(fake, push),
        closings=lambda: shows(now),  # the closing is off the map for a pass
        season=lambda: SEASON,
        pause=0,
    )
    assert "0 due" in notifier(file, directory(), now)

    def told(value: str) -> None:
        fake.db.execute(
            "INSERT OR REPLACE INTO notify_sent (user_id, school_id, kind, day, value, sent_at)"
            " VALUES ('u1', ?, 'status', '2027-01-12', ?, 1)",
            (IDS[0], value),
        )
        fake.db.commit()

    told("closed#1")
    now = before_five + timedelta(minutes=17)
    assert "0 due" in notifier(file, directory(), now)
    assert got == []
    told("none#2")
    now = before_five + timedelta(minutes=22)
    assert "1 due, 1 sent" in notifier(file, directory(), now)


def test_someone_who_signs_up_just_before_quiet_hours_is_told_that_evening() -> None:
    """The loop passes every half hour; with thousands of accounts it keeps them in between."""
    from pathlib import Path  # noqa: PLC0415

    fake, got = database(), []  # type: tuple[FakeD1, list[str]]
    add_vapid(fake)
    fake.rows_read = lambda sql, returned: 50_000 if sql == store.ACCOUNTS_SQL else returned

    def push(request: httpx.Request) -> httpx.Response:
        got.append(str(request.url).rsplit("/", 1)[1])
        return httpx.Response(201)

    def sign_up(name: str) -> None:
        settings = {"chance": 0, "night_before": 1, "night_time": "17:00"}
        browser = Browser.make(f"{GOOGLE}/{name}")
        add_user(fake, name, [(IDS[0], "Lincoln High")], [browser], settings=settings)

    examples = Path(__file__).resolve().parents[1] / "schemas" / "examples"
    file = PredictionsFile.from_json_bytes((examples / "synthetic-predictions.json").read_bytes())
    evening = datetime(2027, 1, 11, 23, 7, tzinfo=UTC)
    notifier = cli.ChanceNotifier(
        secrets=Secrets(token="tok", account="acct", api=API),  # noqa: S106 - a test token
        client=routed(fake, push),
        closings=lambda: shows(evening),
        season=lambda: SEASON,
        pause=0,
    )
    sign_up("u1")
    notifier(file, directory(), evening)
    sign_up("new")
    evening += timedelta(minutes=30)
    notifier(file, directory(), evening)
    assert got == ["u1", "new"]

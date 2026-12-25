"""Sends the due pushes to each account's browsers and keeps the log.

A push is logged (``notify_sent``) once at least one of the account's browsers took it, so
a pass where every push service failed sends it again at the next pass. Pushes go out in
rounds of at most :data:`~snowlight.notify.store.PER_INSERT` log rows, side by side, one for
each account; the log is written before the next round could pass that many, so a database
error after sending loses at most that many rows (sent again next pass) and the pass stops
there. One row is written before the first send: a database that takes no writes sends
nothing. All of the database's work is on the calling thread; the others only send.

News about today goes before tomorrow's, and the accounts are in another order at each pass,
so nobody is always last. A push service that lets :data:`SILENCES` browsers in a row wait for
nothing is closed: it holds back only its own browsers. What a browser missed (it failed, or its
service is closed) is kept and tried again in the same pass, as the account may be logged through
another of its browsers and then no later pass would: at the end, and every
:data:`PROBE_EVERY` seconds while a service is closed. One browser asks a closed service first,
and the others follow if it answers. What still fails then is due at the next pass only for an
account none of whose browsers took it.

A browser whose push service answers 404 or 410 has dropped the subscription: it is
deleted. One that keeps refusing (another 4xx) is deleted after
:data:`~snowlight.notify.store.STRIKES` refusals in a row over more than a day. A pass
stops sending at its deadline; what it did not send is due again next time.

One account's data never stops the others' pushes: whatever a push breaks on, it counts as
failed (due again next time), the report names the error's type, and the pass goes on.
"""

import hashlib
import json
import time as clock
from collections import Counter
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Final
from urllib.parse import urlsplit

import httpx

from snowlight.notify import store
from snowlight.notify.d1 import D1
from snowlight.notify.rules import Account, Push, Record, SentKey, Subscription
from snowlight.notify.webpush import Delivery, Message, Vapid, send

DEADLINE_SECONDS = 240.0
WORKERS: Final = 16
"""Browsers sent to at once."""
SILENCES: Final = 3
PROBES: Final = 3
"""How often, at the end of a pass, a push service that gives no answer is asked again."""
PROBE_PAUSE = 5.0
"""Seconds between those."""
PROBE_EVERY: Final = 30.0

type Try = tuple[Push, Subscription]
"""One push to one browser."""


@dataclass(slots=True)
class Report:
    """What a pass did, in counts (no address, name or key)."""

    due: int = 0
    sent: int = 0
    browsers: int = 0
    failed: int = 0
    gone: int = 0
    held: int = 0
    """Pushes left for the next pass (the deadline came)."""
    records: int = 0
    left: set[str] = field(default_factory=set)
    """The schools with a push to try again at the next pass: the deadline came, or no browser
    took it and one failed (one that only refused waits for the next full read)."""
    logged: list[Record] = field(default_factory=list)
    errors: Counter[str] = field(default_factory=Counter)
    """The failed ones a fault of ours or an account's odd data broke, by the error's type."""

    def line(self) -> str:
        ours = ""
        if self.errors:
            named = ", ".join(sorted(self.errors))
            ours = f"; errors of ours: {self.errors.total()} ({named})"
        return (
            f"{self.due} due, {self.sent} sent to {self.browsers} browsers, "
            f"{self.failed} failed, {self.gone} subscriptions gone, {self.held} left for "
            f"the next pass, {self.records} log rows{ours}"
        )


@dataclass(frozen=True, slots=True)
class Sender:
    """How one browser gets one message (tests replace it)."""

    client: httpx.Client
    vapid: Vapid
    loopback: bool = False

    def __call__(self, subscription: Subscription, message: Message, now: int) -> Delivery:
        return send(
            self.client,
            self.vapid,
            subscription.endpoint,
            subscription.p256dh,
            subscription.auth,
            message,
            now,
            loopback=self.loopback,
        )


@dataclass(slots=True)
class Clock:
    """The pass's deadline, counted from when it is made (tests replace the monotonic clock)."""

    seconds: float = DEADLINE_SECONDS
    monotonic: Callable[[], float] = clock.monotonic
    _start: float = field(init=False, default=0.0)

    def __post_init__(self) -> None:
        self._start = self.monotonic()

    def over(self) -> bool:
        return self.monotonic() - self._start > self.seconds


def message_of(push: Push) -> Message:
    # ASCII, so a name that is no valid text (half of a surrogate pair) still goes out.
    payload = json.dumps(push.payload, separators=(",", ":")).encode("ascii")
    return Message(payload=payload, ttl=push.ttl, urgency=push.urgency, topic=push.topic)


def _rounds(pushes: Iterable[Push], unix: int) -> Iterator[list[Push]]:
    """The pushes in the order they go out: by day, then each account's first push, then the
    second ones, the accounts in an order made from the pass's time. A round holds an account
    once, and no more than one statement's log rows."""

    def place(push: Push) -> bytes:
        return hashlib.sha256(f"{unix}:{push.user_id}".encode()).digest()

    nth: Counter[tuple[str, date]] = Counter()
    turns: dict[tuple[date, int], list[Push]] = {}
    for push in pushes:
        turns.setdefault((push.day, nth[push.user_id, push.day]), []).append(push)
        nth[push.user_id, push.day] += 1
    for turn in sorted(turns):
        together: list[Push] = []
        rows = 0
        for push in sorted(turns[turn], key=place):
            if rows + _rows(push) > store.PER_INSERT:
                yield together
                together, rows = [], 0
            together.append(push)
            rows += _rows(push)
        yield together


def _rows(push: Push) -> int:
    return 1 + len(push.also)


def _host(subscription: Subscription) -> str:
    try:
        return urlsplit(subscription.endpoint).netloc
    except ValueError:  # no address at all: a push service of its own
        return subscription.endpoint


@dataclass(slots=True)
class _Browsers:
    """What the push services answered so far in the pass, by endpoint."""

    took_once: set[str] = field(default_factory=set)
    """Took a push after refusals."""
    gone: set[str] = field(default_factory=set)
    refused: set[str] = field(default_factory=set)
    failed: set[str] = field(default_factory=set)
    unheard: set[str] = field(default_factory=set)
    """Gave no answer since the last time all were tried again."""
    silent: Counter[str] = field(default_factory=Counter)
    """Per push service, its browsers in a row with no answer."""

    def closed(self, subscription: Subscription) -> bool:
        """Whether its push service is left out for now."""
        return self.silent[_host(subscription)] >= SILENCES

    def out(self, subscription: Subscription) -> bool:
        """Whether a browser is not tried for now."""
        return (
            subscription.endpoint in self.failed
            or subscription.endpoint in self.unheard
            or self.closed(subscription)
        )

    def note(self, subscription: Subscription, result: Delivery) -> None:
        if result is Delivery.NO_ANSWER:
            self.silent[_host(subscription)] += 1
            self.unheard.add(subscription.endpoint)
            return
        self.silent[_host(subscription)] = 0
        if result is Delivery.SENT:
            if subscription.failures:
                self.took_once.add(subscription.endpoint)
        elif result is Delivery.GONE:
            self.gone.add(subscription.endpoint)
        elif result is Delivery.REFUSED:
            self.refused.add(subscription.endpoint)
        else:
            self.failed.add(subscription.endpoint)


@dataclass(slots=True)
class _Pass:
    """One pass's sending: its rounds, what is to be tried again, and the log."""

    db: D1
    pool: ThreadPoolExecutor
    sender: Callable[[Subscription, Message, int], Delivery]
    unix: int
    deadline: Clock
    report: Report
    browsers: _Browsers = field(default_factory=_Browsers)
    later: list[Try] = field(default_factory=list)
    """What a browser missed so far."""
    pending: list[Record] = field(default_factory=list)
    told: set[SentKey] = field(default_factory=set)
    """The pushes a browser took."""
    broken: dict[tuple[SentKey, str], str] = field(default_factory=dict)
    """The tries (a push, a browser's address) that broke on a fault of ours or an account's
    odd data, with the error's type. The browser itself did not fail: its other pushes go."""
    asked_at: float | None = None
    """When a closed service was first seen or last asked again."""

    def flush(self) -> None:
        self.report.records += store.write_sent(self.db, self.pending, self.unix * 1000)
        self.report.logged.extend(self.pending)
        self.pending.clear()

    def one(self, push: Push, browser: Subscription) -> Delivery:
        """One push to one browser, on a thread of the pool."""
        return self.sender(browser, message_of(push), self.unix)

    def round(self, tries: Sequence[Try], *, probe: bool = False) -> None:
        """Sends side by side, waits for the answers and logs the pushes taken for the first
        time. The tries hold no more than one statement's log rows. A ``probe`` goes to its
        push service though that is closed."""
        new = {_key(push): push for push, _browser in tries if _key(push) not in self.told}
        if len(self.pending) + sum(map(_rows, new.values())) > store.PER_INSERT:
            self.flush()
        going: list[tuple[Push, Subscription, Future[Delivery]]] = []
        for push, browser in tries:
            if browser.endpoint in self.browsers.gone:
                continue
            if self.browsers.out(browser) and not probe:
                self.later.append((push, browser))
                continue
            going.append((push, browser, self.pool.submit(self.one, push, browser)))
        for push, browser, answer in going:
            try:
                result = answer.result()
            except Exception as error:
                self.broken[_key(push), browser.endpoint] = type(error).__name__
                self.later.append((push, browser))
                continue
            self.broken.pop((_key(push), browser.endpoint), None)
            self.browsers.note(browser, result)
            if result is Delivery.SENT:
                self.report.browsers += 1
                self.told.add(_key(push))
            elif result is Delivery.REFUSED:
                self.report.failed += 1
            elif result is not Delivery.GONE:
                self.later.append((push, browser))
        for key, push in new.items():
            if key in self.told:
                self.report.sent += 1
                self.pending.extend(
                    Record(SentKey(push.user_id, push.school.id, kind, push.day), value)
                    for kind, value in ((push.kind, push.value), *push.also)
                )

    def again(self) -> None:
        """Tries what was missed once more. A closed service is asked with one browser, another
        one each time, and gets the others only if it answers."""
        waiting, self.later = self.later, []
        self.browsers.unheard.clear()
        probes = {
            _host(browser): place
            for place, (_push, browser) in enumerate(waiting)
            if self.browsers.closed(browser) and browser.endpoint not in self.browsers.failed
        }
        first = set(probes.values())
        for some in _chunks([waiting[place] for place in sorted(first)]):
            self.round(some, probe=True)
        for some in _chunks([one for place, one in enumerate(waiting) if place not in first]):
            if self.deadline.over():
                self.later.extend(some)
            else:
                self.round(some)

    def keep_asking(self) -> None:
        """Between rounds: every :data:`PROBE_EVERY` seconds while a service is closed."""
        if not any(self.browsers.closed(browser) for _push, browser in self.later):
            self.asked_at = None
            return
        at = self.deadline.monotonic()
        if self.asked_at is None:
            self.asked_at = at
        elif at - self.asked_at >= PROBE_EVERY:
            self.again()
            self.asked_at = self.deadline.monotonic()

    def finish(self) -> None:
        """After the last round: what was missed, with a few more waits for a closed service."""
        self.browsers.failed.clear()
        for turn in range(PROBES):
            closed = any(self.browsers.closed(browser) for _push, browser in self.later)
            if not self.later or (turn and not closed) or self.deadline.over():
                break
            if turn:
                clock.sleep(PROBE_PAUSE)
            self.again()
        self.report.failed += len(self.later)
        self.report.errors.update(self.broken.values())
        self.report.left.update(
            push.school.id for push, _browser in self.later if _key(push) not in self.told
        )
        self.flush()


def _key(push: Push) -> SentKey:
    return SentKey(push.user_id, push.school.id, push.kind, push.day)


def _chunks(tries: Iterable[Try]) -> Iterator[list[Try]]:
    """By day, then each browser's first push, then the second ones. Each holds a browser once,
    and no more than one statement's log rows."""
    nth: Counter[tuple[str, date]] = Counter()
    turns: dict[tuple[date, int], list[Try]] = {}
    for push, browser in tries:
        turns.setdefault((push.day, nth[browser.endpoint, push.day]), []).append((push, browser))
        nth[browser.endpoint, push.day] += 1
    for turn in sorted(turns):
        together: list[Try] = []
        rows = 0
        for one in turns[turn]:
            if rows + _rows(one[0]) > store.PER_INSERT:
                yield together
                together, rows = [], 0
            together.append(one)
            rows += _rows(one[0])
        yield together


def deliver(  # noqa: PLR0913, PLR0917 - the pushes, who gets them and how
    db: D1,
    pushes: Sequence[Push],
    accounts: Iterable[Account],
    sender: Callable[[Subscription, Message, int], Delivery],
    now: datetime,
    deadline: Clock | None = None,
) -> Report:
    """Sends ``pushes``, logs them, and deletes gone subscriptions. ``sender`` is called from
    several threads at once.

    Raises:
        D1Error: the log or the subscriptions could not be written; nothing more is sent.
    """
    deadline = deadline or Clock()
    by_user: Mapping[str, Account] = {account.user_id: account for account in accounts}
    report = Report(due=len(pushes))
    unix = int(now.timestamp())
    due = [push for push in pushes if push.user_id in by_user]
    if not due:
        return report
    store.check_writes(db, _key(due[0]), unix * 1000)
    with ThreadPoolExecutor(WORKERS, thread_name_prefix="push") as pool:
        sending = _Pass(db, pool, sender, unix, deadline, report)
        for together in _rounds(due, unix):
            if deadline.over():
                report.held += len(together)
                report.left.update(push.school.id for push in together)
                continue
            sending.round(
                [(push, one) for push in together for one in by_user[push.user_id].subscriptions]
            )
            sending.keep_asking()
        sending.finish()
    browsers = sending.browsers
    gone, refused, took_once = browsers.gone, browsers.refused, browsers.took_once
    if gone:
        store.delete_subscriptions(db, sorted(gone))
    report.gone = len(gone)
    # A browser that took one push and was refused another is not counted as refusing.
    if strikes := sorted(refused - took_once - gone):
        store.note_refusals(db, strikes, unix * 1000)
    if cleared := sorted(took_once - refused):
        store.clear_refusals(db, cleared)
    return report

"""Concurrent, polite reads of the live closings sources (spec 7.1, decision D5).

A pass reads the sources due (:mod:`snowlight.live.cadence`) on many threads at once
while staying exactly as polite as one careful reader:

* **One request in flight per key, starts spaced by the floor.** :class:`HostPacer` is
  shared by every worker: a request waits until no other request is in flight on its
  key and the key's last start is at least ``max(5 s, Crawl-delay)`` ago, and holds the
  key until its answer has been read. The key is the host (:func:`pace_key`), except
  that each of Gray's list files, path-style on ``s3.amazonaws.com``, is paced under
  its own bucket: the same as reading the bucket's documented virtual-host address
  (owner decision Q3, 2026-10-13), with no URL or robots.txt changed. The BLOX sites
  (:data:`BLOX_HOSTS`) are the other way round: many hosts on two servers of one company,
  which answers 429 when it is asked too fast, so all of them share one key.
* **robots.txt once per origin per day.** :class:`RobotsStore` keeps every client's
  verdicts: one read per origin at a time (single flight), kept for 24 hours in
  ``robots.json`` across runs. A verdict is still a record and never a gate (the
  owner's decision of 2026-09-26). An unreachable one (a 5xx or a failed connection) is
  kept the same 24 hours, so an origin that resets connections is not asked again each
  pass; so is one whose answer asked for a ``Retry-After`` the deadline would not wait
  for, and that wait holds the whole origin (every source on it is ``deferred`` until it
  ends; kept in ``robots.json`` too). A robots.txt refresh keeps the host's known
  Crawl-delay, and a refresh that fails (unreachable) keeps the last file read, its
  rules and Crawl-delay, for up to 30 days after that file was read (RFC 9309 2.4),
  so a host never drops to the 5 s floor for a day because its robots.txt was down once.
  The run's refused hosts are shared by every client.
* **Each worker thread has its own** :class:`~snowlight.sources.stations.http.PoliteClient`
  (its pacing and robots dicts are not thread-safe); all share one HTTP connection
  pool, the pacer, the robots store and the conditional store. Each task (a robots.txt
  read up front or a source) starts and ends with the client unstopped, so one source's
  stop never makes the worker skip the next task's requests.
* **Lanes.** The sources are grouped by the pace key of their address, and a worker
  reads one lane's sources in turn, longest lane first; within a lane, the sources the
  pass before left ``late`` go first, the one asked longest ago at their head, then those in
  an alert area. Before the lanes, each origin whose robots.txt is not kept is
  read once (so a first pass does not wait 5 s between each robots.txt and its page),
  those of one key by one worker.
* **Deadlines.** A source gets 60 s (all attempts and follows), and nothing starts
  after the pass's 240 s: a source not finished is ``late``. Live reads make two
  attempts. A ``Retry-After`` longer than the source's time left ends that source as
  ``deferred`` (due again only after it), and no other source waits for it.
* **The BLOX lane ends sooner.** A pass gives its lists only when its last lane is done, and
  this lane is one company's: were its servers down, twelve lists of 60 s each would hold
  back every other list of the country. So nothing starts in it, robots.txt reads included,
  after :data:`BLOX_DEADLINE`, and one of its sources gets :data:`BLOX_SOURCE_DEADLINE`. Those
  it did not reach are ``late`` and go first in the next pass, so each has its turn.
* **The pass cap.** A pass is cut :data:`PASS_CAP_GRACE` (30 s) after its deadline,
  whatever its workers are doing: the executor is shut down without waiting (queued
  lanes cancelled), every source not finished is ``late``, and a result that arrives
  later is dropped. A thread still running then is *abandoned* (:attr:`Pool.abandoned`
  counts those alive); the caller ends the process when too many pile up
  (:data:`MAX_ABANDONED`), so a successor starts clean.
* **The pacer outlives the process.** Each key's last request start is kept in
  ``pacer.json`` (wall-clock times, :meth:`HostPacer.save`) and seeds the next process's
  pacer (:meth:`HostPacer.seed`), so a host's Crawl-delay holds across a handoff.
* **A 403 (or a 401) blocks the source for 24 hours.** It is never worked around.
* **One read of a URL per pass.** Sources that read the same address (Cowles' five
  stations share one ticker file) share its answer within a pass
  (:class:`~snowlight.sources.stations.http.PassReads`): it is asked once, paced as
  always, and a failure is shared too.

Outcomes: ``ok | not_modified | empty | error | blocked | deferred | late``; the ledger
turns a read that lost half its rows into ``partial``. Every request is logged
(:class:`RequestLog`: its key, its floor, whether it asked for robots.txt and when it
held the key; no page text) so a sweep can prove the pacing (:func:`violations`) and
count every robots.txt request, retries and redirect hops included (:func:`robots_requests`),
and every robots.txt read (:func:`robots_reads`).
"""

import json
import logging
import threading
import time
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from itertools import pairwise
from pathlib import Path
from types import MappingProxyType
from typing import Final
from urllib.parse import urlsplit

from snowlight.live.ledger import Outcome
from snowlight.output import write_bytes_atomic
from snowlight.sources.stations.fetch import RunResult
from snowlight.sources.stations.http import ROBOTS_TTL, DeadlineError, PassReads, PoliteClient
from snowlight.sources.stations.model import HealthStatus
from snowlight.sources.stations.registry import Station
from snowlight.sources.stations.robots import Group, Robots, RobotsState, Rule

LOG: Final = logging.getLogger(__name__)

WORKERS: Final = 24
PASS_DEADLINE: Final = 240.0
"""Seconds after a pass starts when no source starts and no request starts."""
SOURCE_DEADLINE: Final = 60.0
"""Seconds one source may take, all attempts and follows included."""
LIVE_ATTEMPTS: Final = 2
BLOCKED_FOR: Final = timedelta(hours=24)
S3_PATH_HOST: Final = "s3.amazonaws.com"
BLOX_KEY: Final = "blox"
"""What every host in :data:`BLOX_HOSTS` is paced under."""
BLOX_HOSTS: Final = frozenset(
    {
        "local3news.com",
        "www.channel3000.com",
        "www.coasttv.com",
        "www.foxillinois.com",
        "www.kake.com",
        "www.khqa.com",
        "www.koamnewsnow.com",
        "www.komu.com",
        "www.kxly.com",
        "www.local3news.com",
        "www.newschannel20.com",
        "www.news8000.com",
        "www.wboc.com",
    }
)
"""The sites of TownNews' BLOX whose lists are read: they stand on its servers
192.104.182.109 and 192.104.183.109 (DNS, 2026-12-25), so a request to one is a request to all."""
BLOX_DEADLINE: Final = 90.0
"""Seconds after a pass starts when no request to a BLOX site starts: its 12 lists take about
65 s when all is well, so a longer lane needs a longer time here."""
BLOX_SOURCE_DEADLINE: Final = 30.0
"""Seconds one BLOX source may take: with one site hanging the others still have their turn."""
PASS_CAP_GRACE: Final = 30.0
"""Seconds after the pass deadline when the pass is cut, finished or not."""
MAX_ABANDONED: Final = 8
"""Abandoned worker threads still alive past which the process ends (exit 1)."""
PACER_KEEP: Final = timedelta(hours=24)
"""How long a key's last start is kept in ``pacer.json``."""
TICK_EVERY: Final = 5.0
"""Seconds between the caller's ticks while a pass's workers run."""
ROBOTS_VERSION: Final = 1
KEEP_KNOWN_FOR: Final = timedelta(days=30)
"""How long after it was read a robots.txt stands in for refreshes that fail (RFC 9309
2.4: a crawler may use a cached copy while the file is unreachable)."""
_BLOCKED: Final = frozenset({HTTPStatus.FORBIDDEN, HTTPStatus.UNAUTHORIZED})

type Monotonic = Callable[[], float]
type Clock = Callable[[], datetime]
type ReadOne = Callable[[Station, PoliteClient], RunResult]


def pace_key(url: str) -> str:
    """The key ``url`` is paced under: its host, ``s3.amazonaws.com/<bucket>`` for a
    path-style Amazon S3 address (each Gray list file's own bucket, owner Q3), or
    :data:`BLOX_KEY` for a BLOX site."""
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    if host in BLOX_HOSTS:
        return BLOX_KEY
    if host == S3_PATH_HOST:
        bucket = parts.path.lstrip("/").split("/", 1)[0]
        if bucket and bucket != "robots.txt":
            return f"{host}/{bucket}"
    return host


def _is_blox(url: str | None) -> bool:
    return url is not None and pace_key(url) == BLOX_KEY


# Request log ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Request:
    """One request as the pacer saw it: its key, the floor it waited for, and the
    ``monotonic`` times it took and gave back the key."""

    key: str
    floor: float
    start: float
    end: float
    robots: bool = False
    origin: str = ""
    """The scheme and host the request went to (the robots.txt origin)."""
    follow: bool = False
    """A retry, or a redirect hop of a robots.txt read already started."""


class RequestLog:
    """Every request a pass made (thread-safe); kept in memory, written as JSON lines."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.entries: list[Request] = []

    def add(self, entry: Request) -> None:
        with self._lock:
            self.entries.append(entry)

    def write(self, path: Path, *, origin: float, sweep: int) -> None:
        """Append the entries to ``path``, their times in seconds since ``origin``."""
        lines = [
            json.dumps(
                {
                    "sweep": sweep,
                    "key": entry.key,
                    "floor": entry.floor,
                    "start": round(entry.start - origin, 4),
                    "end": round(entry.end - origin, 4),
                    "robots": entry.robots,
                    "origin": entry.origin,
                    "follow": entry.follow,
                },
                sort_keys=True,
            )
            for entry in sorted(self.entries, key=lambda item: item.start)
        ]
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as handle:
            handle.writelines(line + "\n" for line in lines)


def violations(entries: Iterable[Request], *, tolerance: float = 1e-6) -> list[str]:
    """Each place the log breaks the pacing: two requests in flight on one key, or two
    starts on a key closer than the highest floor any request on that key waited for
    (its known ``max(5 s, Crawl-delay)``), robots.txt requests included."""
    by_key: dict[str, list[Request]] = defaultdict(list)
    for entry in entries:
        by_key[entry.key].append(entry)
    found: list[str] = []
    for key, requests in sorted(by_key.items()):
        requests.sort(key=lambda item: item.start)
        floor = max(item.floor for item in requests)
        for before, after in pairwise(requests):
            if after.start < before.end - tolerance:
                found.append(f"{key}: in flight together at {after.start:.3f}")
            if after.start - before.start < floor - tolerance:
                gap = after.start - before.start
                found.append(f"{key}: starts {gap:.3f} s apart under a {floor} s floor")
    return found


def robots_requests(entries: Iterable[Request]) -> Counter[str]:
    """How many robots.txt requests (retries and redirect hops included) went to each
    origin."""
    return Counter(entry.origin for entry in entries if entry.robots)


def robots_reads(entries: Iterable[Request]) -> Counter[str]:
    """How many robots.txt reads started at each origin (a read's retries and redirect
    hops are part of it)."""
    return Counter(entry.origin for entry in entries if entry.robots and not entry.follow)


# Pacer ---------------------------------------------------------------------------------


class HostPacer:
    """One request in flight per key, starts spaced by each request's floor (thread-safe)."""

    def __init__(self, monotonic: Monotonic = time.monotonic, log: RequestLog | None = None):
        self._monotonic = monotonic
        self._cond = threading.Condition()
        self._busy: set[str] = set()
        self._last: dict[str, float] = {}
        self.log = log

    @contextmanager
    def slot(  # noqa: PLR0913 - the key, its floor and deadline, and three log marks
        self,
        key: str,
        wait_for: float,
        deadline: float | None = None,
        *,
        robots: bool = False,
        origin: str = "",
        follow: bool = False,
    ) -> Iterator[None]:
        """Hold ``key`` for one request (see the module); :class:`TimeoutError` when the
        key's turn comes after ``deadline``. ``robots``, ``origin`` and ``follow`` go to the
        log."""
        with self._cond:
            while True:
                now = self._monotonic()
                last = self._last.get(key)
                ready = now if last is None else max(now, last + wait_for)
                busy = key in self._busy
                # The deadline first: a thread that wakes late (a busy machine) past the
                # deadline starts nothing, even when its key is free.
                if deadline is not None and (now >= deadline or (not busy and ready > deadline)):
                    raise TimeoutError(key)
                if not busy and ready <= now:
                    break
                timeout = None if busy else ready - now
                if deadline is not None:
                    timeout = deadline - now if timeout is None else min(timeout, deadline - now)
                self._cond.wait(timeout)
            self._busy.add(key)
            self._last[key] = now
        start = now
        try:
            yield
        finally:
            end = self._monotonic()
            with self._cond:
                self._busy.discard(key)
                self._cond.notify_all()
            if self.log is not None:
                self.log.add(Request(key, wait_for, start, end, robots, origin, follow))

    def starts(self, now: datetime) -> dict[str, datetime]:
        """Each key's last request start as a wall-clock time (``now`` is the wall clock at
        this moment)."""
        mono = self._monotonic()
        with self._cond:
            last = dict(self._last)
        return {key: now - timedelta(seconds=mono - start) for key, start in last.items()}

    def seed(self, starts: Mapping[str, datetime], now: datetime) -> None:
        """Take each key's last start from a past process (wall-clock times; ``now`` is the
        wall clock at this moment). A start this pacer already knows later wins."""
        mono = self._monotonic()
        with self._cond:
            for key, moment in starts.items():
                start = mono - (now - moment).total_seconds()
                if start <= mono and start > self._last.get(key, float("-inf")):
                    self._last[key] = start

    def save(self, path: Path, now: datetime) -> None:
        """Write the last starts of the keys used in the last :data:`PACER_KEEP` to ``path``
        (``pacer.json``: keys and times only)."""
        kept = {
            key: moment.astimezone(UTC).isoformat()
            for key, moment in sorted(self.starts(now).items())
            if now - moment <= PACER_KEEP
        }
        text = json.dumps({"version": 1, "starts": kept}, sort_keys=True)
        write_bytes_atomic(path, (text + "\n").encode("utf-8"))

    def load(self, path: Path, now: datetime) -> None:
        """Seed from ``path`` when it is there and reads (else nothing: the 5 s floor and
        each host's Crawl-delay start again from this process's first request)."""
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
            starts = {
                str(key): datetime.fromisoformat(str(value))
                for key, value in document["starts"].items()
            }
        except FileNotFoundError:
            return
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            LOG.warning("pacer.json unreadable, not seeded: %s", type(error).__name__)
            return
        self.seed({key: moment for key, moment in starts.items() if moment.tzinfo}, now)


# robots.txt ----------------------------------------------------------------------------


def _robots_json(
    read_at: datetime, robots: Robots, content_read_at: datetime | None = None
) -> dict[str, object]:
    found: dict[str, object] = {}
    if content_read_at is not None:
        found["content_read_at"] = content_read_at.astimezone(UTC).isoformat()
    return found | {
        "read_at": read_at.astimezone(UTC).isoformat(),
        "state": robots.state.value,
        "sha256": robots.sha256,
        "groups": [
            {
                "agents": list(group.agents),
                "rules": [[rule.allow, rule.pattern] for rule in group.rules],
                "crawl_delay": group.crawl_delay,
            }
            for group in robots.groups
        ],
    }


def _robots_from(value: Mapping[str, object]) -> tuple[datetime, Robots]:
    groups = value.get("groups")
    if not isinstance(groups, list):
        raise TypeError("groups")
    built = []
    for group in groups:
        rules = [Rule(bool(allow), str(pattern)) for allow, pattern in group["rules"]]
        delay = group.get("crawl_delay")
        built.append(
            Group(
                agents=[str(agent) for agent in group["agents"]],
                rules=rules,
                crawl_delay=float(delay) if delay is not None else None,
            )
        )
    sha = value.get("sha256")
    robots = Robots(
        RobotsState(str(value["state"])),
        tuple(built),
        sha if isinstance(sha, str) else None,
    )
    return datetime.fromisoformat(str(value["read_at"])), robots


class RobotsStore:
    """robots.txt verdicts shared by every client of a process and kept across runs.

    :meth:`get` reads an origin's file at most once at a time (single flight) and keeps it
    for :data:`~snowlight.sources.stations.http.ROBOTS_TTL`, an unreachable one too.
    :meth:`flush` writes the kept verdicts to
    ``path`` (the parsed rules, read times and digests; atomically).
    """

    def __init__(self, path: Path | None = None) -> None:
        self.path = path
        self.refused: dict[str, str] = {}
        self.reads: Counter[str] = Counter()
        self._lock = threading.Lock()
        self._origin_locks: dict[str, threading.Lock] = {}
        self._kept: dict[str, tuple[datetime, Robots]] = {}
        self._held: dict[str, datetime] = {}
        self._content_at: dict[str, datetime] = {}
        """When the kept file was read, for an origin whose later refreshes failed."""
        self._dirty = False
        if path is not None:
            self._load(path)

    def _load(self, path: Path) -> None:
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return
        except (OSError, ValueError) as error:
            LOG.warning("robots store unreadable, starting empty: %s", type(error).__name__)
            return
        if not isinstance(document, dict) or document.get("version") != ROBOTS_VERSION:
            return
        origins = document.get("origins")
        if not isinstance(origins, dict):
            return
        for origin, value in origins.items():
            try:
                self._kept[str(origin)] = _robots_from(value)
                since = value.get("content_read_at")
                if since is not None:
                    self._content_at[str(origin)] = datetime.fromisoformat(str(since))
            except (AttributeError, KeyError, TypeError, ValueError):
                continue
        held = document.get("held")
        for origin, until in (held if isinstance(held, dict) else {}).items():
            try:
                self._held[str(origin)] = datetime.fromisoformat(str(until))
            except ValueError:
                continue

    def _origin_lock(self, origin: str) -> threading.Lock:
        with self._lock:
            return self._origin_locks.setdefault(origin, threading.Lock())

    def fresh(self, origin: str, now: datetime) -> bool:
        """Whether a verdict younger than its time to live is kept for ``origin``."""
        with self._lock:
            kept = self._kept.get(origin)
        return kept is not None and now - kept[0] < ROBOTS_TTL

    def known(self, origin: str) -> Robots | None:
        """The origin's last kept robots.txt, however old."""
        with self._lock:
            kept = self._kept.get(origin)
        return kept[1] if kept is not None else None

    def hold(self, origin: str, until: datetime) -> None:
        """Ask nothing of ``origin`` before ``until`` (kept in ``robots.json``)."""
        with self._lock:
            self._held[origin] = max(until, self._held.get(origin, until))
            self._dirty = True

    def held(self, origin: str, now: datetime) -> float | None:
        """Seconds until ``origin``'s hold ends, or None when it is not held."""
        with self._lock:
            until = self._held.get(origin)
        if until is None or now >= until:
            return None
        return (until - now).total_seconds()

    def get(self, origin: str, now: datetime, read: Callable[[], Robots]) -> Robots:
        """The origin's robots.txt, read through ``read`` only when none is kept fresh."""
        with self._origin_lock(origin):
            with self._lock:
                kept = self._kept.get(origin)
            if kept is not None and now - kept[0] < ROBOTS_TTL:
                return kept[1]
            robots = read()
            with self._lock:
                self.reads[origin] += 1
                since = self._kept_since(origin, kept, robots, now)
                if since is not None and kept is not None:
                    robots = kept[1]  # a failed refresh: the last file read still stands
                    self._content_at[origin] = since
                else:
                    self._content_at.pop(origin, None)
                self._kept[origin] = (now, robots)
                self._dirty = True
            return robots

    def _kept_since(
        self, origin: str, kept: tuple[datetime, Robots] | None, robots: Robots, now: datetime
    ) -> datetime | None:
        """When the kept file was read, if it stands in for ``robots``: a refresh that
        failed (unreachable) while a file read in the last :data:`KEEP_KNOWN_FOR` is kept.
        Called holding the lock."""
        if robots.state is not RobotsState.UNREACHABLE or kept is None:
            return None
        if kept[1].state is RobotsState.UNREACHABLE:
            return None
        since = self._content_at.get(origin, kept[0])
        return since if now - since <= KEEP_KNOWN_FOR else None

    def flush(self) -> None:
        """Write the kept verdicts when any changed."""
        if self.path is None:
            return
        with self._lock:
            if not self._dirty:
                return
            origins = {
                origin: _robots_json(read_at, robots, self._content_at.get(origin))
                for origin, (read_at, robots) in sorted(self._kept.items())
            }
            held = {
                origin: until.astimezone(UTC).isoformat()
                for origin, until in sorted(self._held.items())
            }
            self._dirty = False
        document = {"version": ROBOTS_VERSION, "origins": origins, "held": held}
        text = json.dumps(document, sort_keys=True)
        write_bytes_atomic(self.path, (text + "\n").encode("utf-8"))


# The pass ------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class SourceResult:
    """How one source's read went this pass."""

    source_id: str
    outcome: Outcome
    seconds: float
    """From the source's start to its end (0 for a source never started)."""
    finished: float
    """Seconds from the pass's start to the source's end."""
    http_status: int | None = None
    retry_after: float | None = None
    result: RunResult = field(default_factory=RunResult, repr=False)


@dataclass(frozen=True, slots=True)
class PassResult:
    """One pass of the pool."""

    started: datetime
    seconds: float
    sources: tuple[SourceResult, ...]
    lanes: int

    def counts(self) -> dict[str, int]:
        """How many sources ended each way."""
        return dict(sorted(Counter(item.outcome.value for item in self.sources).items()))


def lanes_of(
    due: Iterable[Station],
    alerted: Callable[[Station], bool] = lambda _station: False,
    waited: Mapping[str, float] = MappingProxyType({}),
) -> list[list[Station]]:
    """The due sources grouped by the pace key of their address: longest lane first (then
    by key), and within a lane those of ``waited`` first, by when each was last asked, then
    the sources in an alert area (then by id)."""
    grouped: dict[str, list[Station]] = defaultdict(list)
    for station in due:
        if station.poll_url is not None:
            grouped[pace_key(station.poll_url)].append(station)
    for stations in grouped.values():
        stations.sort(
            key=lambda item: (waited.get(item.id, float("inf")), not alerted(item), item.id)
        )
    return [grouped[key] for key in sorted(grouped, key=lambda key: (-len(grouped[key]), key))]


def classify(result: RunResult, source_id: str) -> tuple[Outcome, int | None]:
    """A finished read's outcome (from its last health record) and HTTP status."""
    health = [entry for entry in result.health if entry.source_id == source_id]
    if not health:
        return Outcome.ERROR, None
    last = health[-1]
    if last.status is HealthStatus.OK:
        return (Outcome.NOT_MODIFIED if last.not_modified else Outcome.OK), last.http_status
    if last.status is HealthStatus.EMPTY:
        return Outcome.EMPTY, last.http_status
    if last.http_status in _BLOCKED:
        return Outcome.BLOCKED, last.http_status
    return Outcome.ERROR, last.http_status


@dataclass(slots=True)
class _PassRun:
    """One pass's results and running tasks (thread-safe); closed at the cut, after which a
    result is dropped."""

    found: list[SourceResult] = field(default_factory=list)
    running: set[threading.Thread] = field(default_factory=set)
    lock: threading.Lock = field(default_factory=threading.Lock)
    closed: threading.Event = field(default_factory=threading.Event)

    def keep(self, result: SourceResult) -> None:
        with self.lock:
            if not self.closed.is_set():
                self.found.append(result)

    def tracked(self, task: Callable[[], None]) -> Callable[[], None]:
        """``task``, counted as running on its thread while it runs."""

        def run() -> None:
            with self.lock:
                self.running.add(threading.current_thread())
            try:
                task()
            finally:
                with self.lock:
                    self.running.discard(threading.current_thread())

        return run

    def close(self) -> tuple[list[SourceResult], list[threading.Thread]]:
        """Stop taking results; the results so far and the threads still running."""
        with self.lock:
            self.closed.set()
            return list(self.found), list(self.running)


@dataclass(slots=True)
class Pool:
    """The workers' shared parts (see the module); one per process."""

    client: Callable[[], PoliteClient]
    """A new client for one worker thread, sharing the pacer, robots and stores."""
    workers: int = WORKERS
    pass_deadline: float = PASS_DEADLINE
    source_deadline: float = SOURCE_DEADLINE
    monotonic: Monotonic = time.monotonic
    clock: Clock = field(default=lambda: datetime.now(UTC))
    robots: RobotsStore | None = None
    pacer: HostPacer | None = None
    """The workers' shared pacer, when it is kept in ``pacer.json`` (:meth:`save_pacer`)."""
    pacer_path: Path | None = None
    cap_grace: float = PASS_CAP_GRACE
    blox_deadline: float = BLOX_DEADLINE
    blox_source_deadline: float = BLOX_SOURCE_DEADLINE
    _begun: dict[str, float] = field(default_factory=dict)
    """When each source was last begun (``monotonic``)."""
    _waited: dict[str, float] = field(default_factory=dict)
    """The sources the last pass left ``late``, by when each was begun before (``-inf``:
    never): they go first in the next one."""
    _local: threading.local = field(default_factory=threading.local)
    _abandoned: list[threading.Thread] = field(default_factory=list)

    @property
    def abandoned(self) -> int:
        """How many worker threads of cut passes are still alive."""
        self._abandoned = [thread for thread in self._abandoned if thread.is_alive()]
        return len(self._abandoned)

    def save_pacer(self) -> None:
        """Keep the pacer's last starts in ``pacer.json`` (a failed write is logged)."""
        if self.pacer is None or self.pacer_path is None:
            return
        try:
            self.pacer.save(self.pacer_path, self.clock())
        except OSError as error:
            LOG.error("pacer save: %s", type(error).__name__)

    def _worker_client(self) -> PoliteClient:
        client: PoliteClient | None = getattr(self._local, "client", None)
        if client is None:
            client = self.client()
            self._local.client = client
        return client

    def run_pass(
        self,
        due: Sequence[Station],
        read: ReadOne,
        *,
        alerted: Callable[[Station], bool] = lambda _station: False,
        tick: Callable[[], None] = lambda: None,
    ) -> PassResult:
        """Read every source in ``due`` once (see the module), calling ``tick`` every few
        seconds from this thread while the workers run."""
        started = self.clock()
        origin = self.monotonic()
        end = origin + self.pass_deadline
        blox_end = min(end, origin + self.blox_deadline)
        lanes = lanes_of(due, alerted, self._waited)
        run = _PassRun()
        shared = PassReads()

        def run_lane(lane: list[Station]) -> None:
            last = blox_end if _is_blox(lane[0].poll_url) else end
            for station in lane:
                if run.closed.is_set():
                    return
                run.keep(self._read_one(station, read, origin, last, shared))

        pool = ThreadPoolExecutor(max_workers=self.workers, thread_name_prefix="live-pool")
        pending: set[Future[None]] = set()
        try:
            pending = {
                pool.submit(
                    run.tracked(
                        lambda urls=urls: self._robots_first(  # type: ignore[misc]
                            urls, blox_end if _is_blox(urls[0]) else end
                        )
                    )
                )
                for urls in self._unread_origins(due, started)
            }
            pending |= {
                pool.submit(run.tracked(lambda lane=lane: run_lane(lane)))  # type: ignore[misc]
                for lane in lanes
            }
            pending = self._wait(pending, end + self.cap_grace, tick)
        finally:
            kept, stuck = run.close()
            if pending:
                self._abandoned.extend(stuck)
            pool.shutdown(wait=not pending, cancel_futures=True)
        if pending:
            LOG.warning("pass cut at its cap: %d lanes unfinished", len(pending))
            kept.extend(self._unfinished(lanes, kept, self.monotonic() - origin))
        self._waited = {
            item.source_id: self._begun.get(item.source_id, float("-inf"))
            for item in kept
            if item.outcome is Outcome.LATE
        }
        if self.robots is not None:
            self.robots.flush()
        self.save_pacer()
        return PassResult(started, self.monotonic() - origin, tuple(kept), len(lanes))

    def _wait(
        self, pending: set[Future[None]], cap: float, tick: Callable[[], None]
    ) -> set[Future[None]]:
        """Wait for ``pending`` until ``cap`` (``monotonic``), ticking; returns what is left."""
        while pending:
            left = cap - self.monotonic()
            if left <= 0:
                break
            done, pending = wait(
                pending, timeout=min(TICK_EVERY, left), return_when=FIRST_COMPLETED
            )
            for future in done:
                future.result()
            tick()
        return pending

    @staticmethod
    def _unfinished(
        lanes: Sequence[Sequence[Station]], kept: Sequence[SourceResult], at: float
    ) -> list[SourceResult]:
        """Every source of ``lanes`` without a result when the pass was cut: ``late``."""
        finished = {item.source_id for item in kept}
        return [
            SourceResult(station.id, Outcome.LATE, 0.0, at)
            for lane in lanes
            for station in lane
            if station.id not in finished
        ]

    def _unread_origins(self, due: Sequence[Station], now: datetime) -> list[list[str]]:
        """One address per origin whose robots.txt is not kept fresh (none without a store),
        those of one pace key together: they are read in turn."""
        if self.robots is None:
            return []
        seen: dict[str, str] = {}
        for station in due:
            url = station.poll_url
            if url is None:
                continue
            parts = urlsplit(url)
            origin = f"{parts.scheme}://{parts.netloc}".lower()
            if origin not in seen and not self.robots.fresh(origin, now):
                seen[origin] = url
        grouped: dict[str, list[str]] = defaultdict(list)
        for origin in sorted(seen):
            grouped[pace_key(f"{origin}/robots.txt")].append(seen[origin])
        return list(grouped.values())

    def _robots_first(self, urls: Sequence[str], end: float) -> None:
        for url in urls:
            self._robots_of(url, end)

    def _robots_of(self, url: str, end: float) -> None:
        client = self._worker_client()
        client.deadline = end
        client.stopped = None  # a task never inherits the stop of the one before it
        try:
            client.robots_for(url)
        except Exception as error:  # a page read reads it again, or records why not
            LOG.info("robots first %s: %s", urlsplit(url).hostname, type(error).__name__)
        finally:
            client.deadline = None
            client.stopped = None

    def _read_one(
        self,
        station: Station,
        read: ReadOne,
        origin: float,
        end: float,
        shared: PassReads | None = None,
    ) -> SourceResult:
        begin = self.monotonic()
        if begin >= end:
            return SourceResult(station.id, Outcome.LATE, 0.0, begin - origin)
        self._begun[station.id] = begin
        most = self.blox_source_deadline if _is_blox(station.poll_url) else self.source_deadline
        client = self._worker_client()
        client.deadline = min(begin + most, end)
        client.stopped = None
        client.shared = shared
        result: RunResult | None = None
        try:
            result = read(station, client)
        except Exception as error:
            if client.stopped is None:
                LOG.error("read %s: %s", station.id, type(error).__name__)
        finally:
            client.deadline = None
            client.shared = None
        finish = self.monotonic()
        stopped: DeadlineError | None = client.stopped
        client.stopped = None  # the worker's next task starts unstopped
        if stopped is not None:
            outcome = Outcome.DEFERRED if stopped.kind == "deferred" else Outcome.LATE
            return SourceResult(
                station.id,
                outcome,
                finish - begin,
                finish - origin,
                stopped.status,
                stopped.retry_after,
                result or RunResult(),
            )
        if result is None:
            return SourceResult(station.id, Outcome.ERROR, finish - begin, finish - origin)
        outcome, status = classify(result, station.id)
        return SourceResult(
            station.id, outcome, finish - begin, finish - origin, status, None, result
        )


def percentile(values: Sequence[float], share: float) -> float:
    """The nearest-rank percentile of ``values`` (0 when there are none)."""
    if not values:
        return 0.0
    ranked = sorted(values)
    index = max(0, min(len(ranked) - 1, -(-int(share * 100) * len(ranked) // 100) - 1))
    return ranked[index]

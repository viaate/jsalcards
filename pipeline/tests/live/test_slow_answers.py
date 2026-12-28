"""A host that sends its answer a byte at a time never holds the closings reader or the sender past
the time one whole answer has, and leaves what the map shows and what people were told as they
were (docs/live.md, "Slow answers").

Every https host is one server on this machine (:class:`Gate`), reached over real sockets by the
clients the live code makes itself. Behind it stand the made-up GitHub, site, API and database of
the other tests, each well or slow (:mod:`predict.slow_host`). The live limits are cut to a second:
a client with no limit on the whole answer is still held at :data:`HELD` and fails here. Everything
is SYNTHETIC.
"""

import argparse
import functools
import sqlite3
import sys
import threading
import time
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import httpx
import pytest

from live import github_fake, test_pass_overrides
from live.test_cli import MORNING, STORM, Clock, _loaders, _run, make_rig
from live.test_pass_overrides import Api, _at, _reads, _shown, _wire
from live.test_publish import Host
from live.world import ALPHA, at, row
from snowlight import bounded
from snowlight import cli as main_cli
from snowlight.directory import cli as directory_cli
from snowlight.directory import deployed
from snowlight.directory.deployed import DIRECTORY_ARTIFACT, PAGES_ARTIFACT
from snowlight.live import cli as live_cli
from snowlight.live import kept
from snowlight.live.alerts import IssueError, Issues
from snowlight.live.d1 import CloudflareD1, D1Error, Secrets
from snowlight.live.edition import EditionState, EditionWatch
from snowlight.live.ingest import SourceRead
from snowlight.live.ledger import Outcome
from snowlight.live.overrides import OverridesError, fetch_live
from snowlight.live.publish import Exit
from snowlight.live.publishers import PublishError
from snowlight.notify import cli as notify_cli
from snowlight.schemas.live import ClosingsFile

# pytest imports only the folder of the test it runs: these helpers are one folder over.
sys.path.append(str(Path(__file__).resolve().parents[1]))
from directory import test_directory_deployed as deployed_site
from notify import fakes
from notify import test_cli as notify_rig
from predict import slow_host

SECONDS = 1.0
"""One whole answer, as the tests have it: a well host on this machine needs a few milliseconds."""
HELD = 30.0
"""Far past all the tries any call here makes at :data:`SECONDS` each."""
GITHUB = "api.github.com"
SITE = httpx.URL(deployed_site.SITE).host
SMALL, WHOLE = "small.synthetic.example", "whole.synthetic.example"
"""Where GitHub keeps the small directory artifact and the site's whole one."""
D1 = "d1.synthetic.example"
ADMIN = "api.synthetic.example"
CLOSINGS = "v1/live/closings.json"
LIVE_TIMES = {
    name: getattr(live_cli, name)
    for name in ("ANSWER_SECONDS", "WHOLE_ARTIFACT_SECONDS", "DOWNLOADS_SECONDS")
}
"""The reader's times as it has them, before the tests cut them."""
CDN_KEEPS = 600
"""Seconds the site's CDN keeps a copy (``max-age``, docs/deployed-edition.md)."""

each_drip = pytest.mark.parametrize(
    "slow",
    [
        pytest.param(slow_host.body_drips, id="body"),
        pytest.param(slow_host.headers_drip, id="headers"),
    ],
)
"""The other slow hosts are the client's own tests' (tests/predict/test_bounded.py and
test_slow_hosts.py)."""


def _ended[T](call: Callable[[], T], most: float = HELD) -> T:
    """What ``call`` gave; a call still held after ``most`` seconds fails the test there."""
    _took, found = slow_host.held(call, most)
    if isinstance(found, BaseException):
        raise found
    return found


@dataclass
class Gate:
    """One server for every https host: ``hosts`` answer, unless ``slow`` names how one drips."""

    port: int = 0
    hosts: dict[str, Callable[[httpx.Request], httpx.Response]] = field(default_factory=dict)
    slow: dict[str, slow_host.Serve] = field(default_factory=dict)
    when: Callable[[], bool] = lambda: True
    """Whether the slow hosts are slow now."""
    dripped: list[str] = field(default_factory=list)
    """The requests that were given a drip, each ``host path``."""
    stop: threading.Event = field(default_factory=threading.Event)

    def handler(self) -> type[BaseHTTPRequestHandler]:
        gate = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: object) -> None:  # noqa: A002, ARG002
                return

            def _any(self) -> None:
                body = self.rfile.read(int(self.headers.get("content-length", 0)))
                host = self.headers["host"]
                try:
                    if host in gate.slow and gate.when():
                        gate.dripped.append(f"{host} {self.path.partition('?')[0]}")
                        gate.slow[host](self.connection, gate.stop)
                        return
                    asked = httpx.Request(
                        self.command,
                        f"https://{host}{self.path}",
                        headers=list(self.headers.items()),
                        content=body,
                    )
                    answer = gate.hosts[host](asked)
                    self.send_response_only(answer.status_code)  # its Date is the host's own
                    for name, value in answer.headers.items():
                        if name != "content-length":
                            self.send_header(name, value)
                    self.send_header("Content-Length", str(len(answer.content)))
                    self.end_headers()
                    self.wfile.write(answer.content)
                except OSError:  # the reader hung up, as it should
                    pass

            do_GET = do_POST = do_PATCH = do_PUT = _any  # noqa: N815 - http.server's names

        return Handler


class _Here(httpx.HTTPTransport):
    """A request to any host goes to the gate, over a real socket; its Host header still says
    which host it was for."""

    def __init__(self, port: int) -> None:
        super().__init__()
        self.port = port

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        meant = request.url
        request.url = meant.copy_with(scheme="http", host="127.0.0.1", port=self.port)
        try:
            return super().handle_request(request)
        finally:
            request.url = meant  # the address the answer says it came from


@pytest.fixture
def gate(monkeypatch: pytest.MonkeyPatch) -> Iterator[Gate]:
    """The gate, with every client the code makes (bounded or httpx's own) sent to it."""
    slow_host.no_proxies(monkeypatch)
    monkeypatch.delenv("SSL_CERT_FILE", raising=False)
    monkeypatch.setattr(live_cli, "ANSWER_SECONDS", SECONDS)
    monkeypatch.setattr(live_cli, "WHOLE_ARTIFACT_SECONDS", SECONDS)
    monkeypatch.setattr(live_cli, "DOWNLOADS_SECONDS", 2.5)
    monkeypatch.setattr(notify_cli, "ANSWER_SECONDS", SECONDS)
    monkeypatch.setattr(deployed, "TRIES", 2)
    monkeypatch.setattr(deployed, "RETRY_PAUSE", timedelta(0))
    monkeypatch.setattr(deployed, "POLL", timedelta(seconds=0.2))
    made = Gate()
    server = ThreadingHTTPServer(("127.0.0.1", 0), made.handler())
    server.daemon_threads = True
    made.port = server.server_address[1]

    def sent(settings: dict[str, Any]) -> dict[str, Any]:
        if "transport" in settings:  # one of a test's own, in memory
            return settings
        return {**settings, "mounts": {"https://": _Here(made.port)}}

    class Plain(httpx.Client):
        def __init__(self, **settings: Any) -> None:
            super().__init__(**sent(settings))

    class Bounded(bounded.Client):
        def __init__(self, **settings: Any) -> None:
            super().__init__(**sent(settings))

    monkeypatch.setattr(httpx, "Client", Plain)
    monkeypatch.setattr(bounded, "Client", Bounded)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield made
    made.stop.set()
    server.shutdown()
    server.server_close()
    thread.join(5)


# Every request of the reader ----------------------------------------------------------------------


def _host() -> Any:
    config = live_cli.LiveConfig(
        {"kind": "github", "repository": github_fake.REPOSITORY},
        {},
        deployed_site.SITE,
        deployed_site.REPO,
    )
    env = {"LIVE_HOST_TOKEN": github_fake.TOKEN}
    return live_cli.make_host(config, env, live_cli.make_client())


def _query() -> object:
    secrets = Secrets(token="SYNTHETIC", account="acct", api=f"https://{D1}")  # noqa: S106
    return CloudflareD1(live_cli.make_client(), secrets, pause=0).run("db", [("SELECT 1", ())])


def _evidence() -> object:
    config = live_cli.LiveConfig({}, {"kind": "d1"}, deployed_site.SITE, deployed_site.REPO)
    env = {
        "CLOUDFLARE_API_TOKEN": "SYNTHETIC",
        "CLOUDFLARE_ACCOUNT_ID": "acct",
        "CLOUDFLARE_API_URL": f"https://{D1}",
    }
    store = live_cli.make_evidence_reader(config, env, live_cli.make_client())
    return store.held(kept.KINDS, seconds=4.0)


def _newest_run() -> object:
    env = {"GITHUB_TOKEN": "token", "GITHUB_REPOSITORY": deployed_site.REPO}
    return live_cli.newest_ingest_run(env)


ASKS = [
    pytest.param(GITHUB, lambda: _host().read(CLOSINGS), PublishError, id="live-host-read"),
    pytest.param(
        GITHUB, lambda: _host().write({CLOSINGS: b"{}"}), PublishError, id="live-host-write"
    ),
    pytest.param(
        GITHUB,
        lambda: Issues(live_cli.make_client(), deployed_site.REPO, "token").open_issues(),
        IssueError,
        id="issues",
    ),
    pytest.param(GITHUB, _newest_run, type(None), id="runs"),  # None: it could not be read
    pytest.param(D1, _query, D1Error, id="state-database"),
    pytest.param(D1, _evidence, D1Error, id="evidence-databases"),
    pytest.param(
        ADMIN,
        lambda: fetch_live(live_cli.make_client(), f"https://{ADMIN}/", pause=0),
        OverridesError,
        id="admin-api",
    ),
]


@each_drip
@pytest.mark.parametrize(("host", "ask", "error"), ASKS)
def test_every_request_of_the_reader_is_over_in_its_time(
    host: str,
    ask: Callable[[], object],
    error: type[Exception],
    slow: slow_host.Serve,
    gate: Gate,
) -> None:
    """It fails as it does for a dead host, so each caller does what it did for one."""
    gate.slow[host] = slow
    took, found = slow_host.held(ask, HELD)
    assert isinstance(found, error), found
    assert gate.dripped
    assert took < 10 * SECONDS


# The live host ------------------------------------------------------------------------------------

START = at("2026-11-17 16:54") + timedelta(seconds=30)
SLOW_FROM, SLOW_TO = at("2026-11-17 17:04"), at("2026-11-17 17:11")
"""Two grid passes (17:05 and 17:10) meet a slow live host."""
LAG = timedelta(seconds=20)
NEW_ROW = row("SYNTHETIC Split School", "Closed Tuesday due to snow")
"""A closing that a list shows from the first slow pass on."""


def _live_run(
    tmp: Path, gate: Gate, monkeypatch: pytest.MonkeyPatch
) -> tuple[int, github_fake.GitHubFake]:
    """``live run`` from :data:`START` for 30 minutes of its own clock, on the reader's own client
    and live host; its exit and the made-up GitHub it wrote to."""
    tmp.mkdir(parents=True)
    clock = Clock(START)
    fake = github_fake.GitHubFake(clock)
    gate.hosts[GITHUB] = fake
    gate.when = lambda: SLOW_FROM <= clock.now < SLOW_TO
    base = _loaders(make_rig(), clock)
    (tmp / "live.yaml").write_text(
        f"host:\n  kind: github\n  repository: {github_fake.REPOSITORY}\n"
        f"state:\n  kind: local\n  folder: {tmp / 'store'}\n"
        "site: https://synthetic.example\nsite_repository: viaate/synthetic\n",
        encoding="utf-8",
    )

    def parts(
        config: live_cli.LiveConfig, env: live_cli.Env, args: argparse.Namespace
    ) -> live_cli.Parts:
        made = base.parts(config, env, args)
        made.ingest.publisher.host = live_cli.make_host(config, env, live_cli.make_client())

        def reads(
            started: datetime, _only: Sequence[str], tick: Callable[[], None]
        ) -> Sequence[SourceRead]:
            tick()
            clock.sleep(LAG.total_seconds())
            rows = (*STORM, NEW_ROW) if started >= SLOW_FROM else STORM
            return [SourceRead("gray-synthetic", Outcome.OK, clock.now, rows)]

        return live_cli.Parts(made.ingest, reads)

    loaders = replace(
        base,
        parts=parts,
        client=live_cli.make_client,
        env=lambda: {"LIVE_PUBLISH": "on", "LIVE_HOST_TOKEN": github_fake.TOKEN},
    )
    argv = ["live", "run", "--until", "+30m", "--config", str(tmp / "live.yaml")]
    argv += ["--state", str(tmp / "state"), "--internal", str(tmp / "internal")]
    return _run(argv, loaders, monkeypatch), fake


def _statuses(files: dict[str, bytes]) -> set[tuple[int, str, str]]:
    found = ClosingsFile.from_json_bytes(files[CLOSINGS]).closings()
    return {(one.school, one.day.isoformat(), one.status.name) for one in found}


def _hangs_up(conn: object, stop: threading.Event) -> None:
    """A dead host: the connection ends with no answer."""


def test_a_slow_live_host_ends_the_pass_and_the_next_one_publishes(
    gate: Gate, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    run = functools.partial(_live_run, gate=gate, monkeypatch=monkeypatch)
    code, well = _ended(lambda: run(tmp_path / "well"))
    assert code == int(Exit.OK)
    gate.slow[GITHUB] = _hangs_up
    dead_code, dead = _ended(lambda: run(tmp_path / "dead"))
    gate.slow[GITHUB], gate.dripped = slow_host.body_drips, []
    slow_code, slow = _ended(lambda: run(tmp_path / "slow"))
    assert len(gate.dripped) >= 2
    # A slow host is to the run what a dead one is: two failed passes, then the same uploads.
    assert slow_code == dead_code == int(Exit.REFUSED)
    shown = {
        name: [(when, _statuses(files)) for when, files in fake.uploads if CLOSINGS in files]
        for name, fake in (("well", well), ("dead", dead), ("slow", slow))
    }
    assert shown["slow"] == shown["dead"]
    # What the map showed stood until the host was well: nothing was written, so nothing cleared
    # and nothing half shown. The first pass after it shows what a well run shows.
    before = [said for when, said in shown["slow"] if when < SLOW_FROM]
    after = [(when, said) for when, said in shown["slow"] if when >= SLOW_FROM]
    assert before[-1] == {(0, "2026-11-17", "CLOSED"), (7, "2026-11-17", "DELAYED")}
    assert SLOW_TO <= after[0][0] <= SLOW_TO + timedelta(minutes=5)
    assert before[-1] < after[0][1] == shown["well"][-1][1]
    assert len(after[0][1]) == 3
    assert _statuses(slow.tree()) == _statuses(well.tree())


# The deployed directory ---------------------------------------------------------------------------


def _pages(gate: Gate) -> deployed_site.Pages:
    """The made-up site behind the gate, its deploy settled and its directory :data:`NEW`'s."""
    pages = deployed_site.Pages(deployed_site.Clock())
    pages.deploy(at=deployed_site.DEPLOYED_AT - timedelta(hours=2))
    pages.cdn_answers = lambda clock: (200, deployed_site.NEW.to_json_bytes(), clock.at)
    edition = deployed_site.NEW.to_json_bytes()
    pages.archive = deployed_site._artifact(
        deployed_site._site(deployed_site.NEW_META, edition=edition)
    )
    pages.artifacts = [
        {"name": name, "expired": False, "archive_download_url": f"https://{host}/{name}"}
        for name, host in ((DIRECTORY_ARTIFACT, SMALL), (PAGES_ARTIFACT, WHOLE))
    ]
    gate.hosts |= {GITHUB: pages.api, SITE: pages.cdn} | dict.fromkeys(
        (SMALL, WHOLE), lambda _request: httpx.Response(200, content=pages.archive)
    )
    return pages


def _watch(max_wait: int = 1) -> EditionWatch:
    config = live_cli.LiveConfig(
        {}, {}, deployed_site.SITE, deployed_site.REPO, edition_max_wait_seconds=max_wait
    )
    source = live_cli.make_deployed(config, {"GITHUB_TOKEN": "token"})
    return EditionWatch(own=deployed_site.NEW, source=source)


def _new_deploy(pages: deployed_site.Pages, renewed: Callable[[], bool] = lambda: False) -> None:
    """A new deploy of the same directory. Until ``renewed`` the CDN has the copy it fetched as
    the deploy ended, which cannot say what is deployed: then only an artifact can."""
    ended = deployed_site.DEPLOYED_AT - timedelta(hours=1)
    pages.deploy(at=ended)

    def fetched(clock: deployed_site.Clock) -> datetime:
        return clock.at if renewed() else ended

    pages.cdn_answers = lambda clock: (200, deployed_site.NEW.to_json_bytes(), fetched(clock))
    pages.page_fetched = fetched


@each_drip
def test_a_slow_github_keeps_the_last_verdict_and_blanks_nothing(
    slow: slow_host.Serve, gate: Gate
) -> None:
    _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    gate.slow[GITHUB] = slow
    kept = _ended(lambda: watch.check(MORNING + timedelta(minutes=1)))
    assert (kept.state, kept.ok, kept.wants_blank) == (EditionState.KEPT, True, False)
    gate.slow.clear()
    assert watch.check(MORNING + timedelta(minutes=2)).state is EditionState.EQUAL


@each_drip
def test_slow_downloads_of_a_new_deploy_leave_the_site_its_turn(
    slow: slow_host.Serve, gate: Gate, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A new deploy that cannot be read blanks the map (:class:`UnverifiedDeployError`), so slow
    downloads must end, all their tries in one time, and the site itself be read."""
    monkeypatch.setattr(deployed, "TRIES", 5)
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    pages.deploy(at=deployed_site.DEPLOYED_AT - timedelta(hours=1))
    gate.slow |= {SMALL: slow, WHOLE: slow}
    before = pages.cdn_reads()
    took, found = slow_host.held(lambda: watch.check(MORNING + timedelta(minutes=1)), HELD)
    assert not isinstance(found, BaseException), found
    assert took < 7 * SECONDS  # ten tries of a second each without a time for them all
    assert (found.state, found.wants_blank) == (EditionState.EQUAL, False), found.note
    assert gate.dripped
    assert pages.cdn_reads() > before


@pytest.mark.parametrize(
    "slow", [slow_host.body_drips, slow_host.headers_drip, slow_host.says_nothing]
)
def test_a_slow_small_artifact_leaves_the_whole_one_its_time(
    slow: slow_host.Serve, gate: Gate, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The site's own copy is from before the deploy, so a whole artifact never asked for would
    blank the map. The pause between tries is the live one, cut to the small one's time."""
    monkeypatch.setattr(deployed, "TRIES", 5)
    monkeypatch.setattr(deployed, "RETRY_PAUSE", timedelta(seconds=10))
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    _new_deploy(pages)
    gate.slow[SMALL] = slow
    found = _ended(lambda: watch.check(MORNING + timedelta(minutes=1)))
    assert (found.state, found.wants_blank) == (EditionState.EQUAL, False), found.note
    assert gate.dripped
    assert pages.cdn_reads() == 0


@pytest.mark.parametrize("slow", [slow_host.body_drips, slow_host.says_nothing])
def test_slow_downloads_never_blank_the_map_while_the_site_is_well(
    slow: slow_host.Serve, gate: Gate, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Every live time at a sixtieth, and the worst copy the CDN can have: one fetched just too
    early to count, so it is kept :data:`CDN_KEEPS` more. The downloads and the wait after them
    last until it is renewed, and no longer."""
    config = live_cli.LiveConfig.load(live_cli.DEFAULT_CONFIG)
    for name, seconds in LIVE_TIMES.items():
        monkeypatch.setattr(live_cli, name, seconds / 60)
    for name, seconds in (("RETRY_PAUSE", 10), ("POLL", 30)):
        monkeypatch.setattr(deployed, name, timedelta(seconds=seconds / 60))
    monkeypatch.setattr(deployed, "TRIES", 5)
    real = httpx.Timeout
    monkeypatch.setattr(httpx, "Timeout", lambda most, **_connect: real(most / 60))
    pages = _pages(gate)
    watch = _watch(config.edition_max_wait_seconds // 60)
    assert watch.check(MORNING).state is EditionState.EQUAL
    renewed = time.monotonic() + (deployed.SETTLE.total_seconds() + CDN_KEEPS) / 60
    _new_deploy(pages, lambda: time.monotonic() >= renewed)
    gate.slow |= {SMALL: slow, WHOLE: slow}
    took, found = slow_host.held(lambda: watch.check(MORNING + timedelta(minutes=1)), HELD)
    assert not isinstance(found, BaseException), found
    assert (found.state, found.wants_blank) == (EditionState.EQUAL, False), found.note
    assert {f"{SMALL} /{DIRECTORY_ARTIFACT}", f"{WHOLE} /{PAGES_ARTIFACT}"} == set(gate.dripped)
    assert took < 16.0  # 12 s, and over 16 without one time for all the downloads


@each_drip
def test_a_slow_github_before_the_downloads_takes_none_of_their_time(
    slow: slow_host.Serve, gate: Gate, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(deployed, "TRIES", 5)
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    _new_deploy(pages)
    gate.slow[GITHUB] = slow
    gate.when = lambda: len(gate.dripped) < 3  # 3 s, and the downloads have 2.5
    found = _ended(lambda: watch.check(MORNING + timedelta(minutes=1)))
    assert (found.state, found.wants_blank) == (EditionState.EQUAL, False), found.note
    assert len(gate.dripped) == 3


@each_drip
def test_a_slow_site_ends_the_check_as_a_dead_one_does(slow: slow_host.Serve, gate: Gate) -> None:
    """With no artifact to read either, a new deploy is unknown and the map is blanked, as when
    the site is down. It must end, and the next check read the site again."""
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    _new_deploy(pages, lambda: True)
    pages.artifacts = []
    gate.slow[SITE] = _hangs_up
    dead = _ended(lambda: watch.check(MORNING + timedelta(minutes=1)))
    gate.slow[SITE], gate.dripped = slow, []
    found = _ended(lambda: watch.check(MORNING + timedelta(minutes=2)))
    assert gate.dripped
    assert (found.state, found.wants_blank) == (dead.state, dead.wants_blank)
    assert (found.state, found.wants_blank) == (EditionState.UNREADABLE, True)
    gate.slow.clear()
    assert watch.check(MORNING + timedelta(minutes=3)).state is EditionState.EQUAL


def _slow_after(
    gate: Gate, pages: deployed_site.Pages, answers: int, slow: slow_host.Serve
) -> None:
    """GitHub's API gives this many more answers, and then only slow ones."""
    pages.calls.clear()
    gate.slow[GITHUB] = slow
    gate.when = lambda: len(_asked(pages)) >= answers


def _asked(pages: deployed_site.Pages) -> list[str]:
    """What GitHub's API answered well."""
    return [call for call in pages.calls if call.startswith("api ")]


@pytest.mark.parametrize("answers", [2, 3])
@each_drip
def test_a_github_that_turns_slow_in_a_check_blanks_nothing_while_the_site_is_well(
    slow: slow_host.Serve, answers: int, gate: Gate
) -> None:
    """GitHub has said which deploy is live, a new one, and then answers no more in time."""
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    pages.deploy(at=deployed_site.DEPLOYED_AT - timedelta(hours=1))
    _slow_after(gate, pages, answers, slow)
    found = _ended(lambda: watch.check(MORNING + timedelta(minutes=1)))
    assert (found.state, found.wants_blank) == (EditionState.EQUAL, False), found.note


def test_a_check_of_a_new_deploy_asks_github_each_question_once(gate: Gate) -> None:
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    pages.deploy(at=deployed_site.DEPLOYED_AT - timedelta(hours=1))
    pages.calls.clear()
    assert watch.check(MORNING + timedelta(minutes=1)).state is EditionState.EQUAL
    assert [call.rpartition("/")[2] for call in _asked(pages)] == [
        "deployments",
        "statuses",
        "artifacts",
    ]


@each_drip
def test_a_deploy_in_progress_keeps_the_map_while_github_is_slow_to_say_if_it_ended(
    slow: slow_host.Serve, gate: Gate
) -> None:
    """The deploy before it is served until it settles, so the last verdict stands, for its 30
    minutes and no longer; then passes are refused, and still nothing is blanked."""
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    pages.deploy("in_progress", at=deployed_site.DEPLOYED_AT - timedelta(hours=1))
    for minutes, state in ((1, EditionState.KEPT), (31, EditionState.UNREADABLE)):
        _slow_after(gate, pages, 2, slow)
        now = MORNING + timedelta(minutes=minutes)
        found = _ended(functools.partial(watch.check, now))
        assert {one.rpartition("/")[2] for one in gate.dripped} == {"7"}  # the deploy's run
        assert (found.state, found.wants_blank) == (state, False), found.note
        gate.slow.clear()
    pages.deploy(at=deployed_site.DEPLOYED_AT - timedelta(hours=1))
    assert watch.check(MORNING + timedelta(minutes=32)).state is EditionState.EQUAL


@pytest.mark.parametrize("run", [{}, [], {"message": "Server Error"}, "in progress"])
def test_a_deploy_in_progress_keeps_the_map_when_github_does_not_say_how_its_run_stands(
    run: Any, gate: Gate
) -> None:
    """An answer with no status in it tells as little as none."""
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    pages.deploy("in_progress", at=deployed_site.DEPLOYED_AT - timedelta(hours=1))
    pages.run = run
    for minutes, state in ((1, EditionState.KEPT), (31, EditionState.UNREADABLE)):
        found = watch.check(MORNING + timedelta(minutes=minutes))
        assert (found.state, found.wants_blank) == (state, False), found.note
        assert "UnsettledDeployError" in found.note


def test_a_deploy_whose_run_ended_and_that_no_source_can_read_still_blanks(gate: Gate) -> None:
    """GitHub says that the run was cancelled: whether its deploy went live is not known."""
    pages = _pages(gate)
    watch = _watch()
    assert watch.check(MORNING).state is EditionState.EQUAL
    ended = deployed_site.DEPLOYED_AT - timedelta(hours=1)
    pages.deploy("in_progress", at=ended)
    pages.run = {
        "status": "completed",
        "conclusion": "cancelled",
        "updated_at": deployed_site._iso(ended),
    }
    gate.slow[SITE] = _hangs_up
    found = _ended(lambda: watch.check(MORNING + timedelta(minutes=1)))
    assert (found.state, found.wants_blank) == (EditionState.UNREADABLE, True)


def _over_the_bytes(gate: Gate) -> deployed_site.Pages:
    """The made-up site with no small artifact, its whole one over the bytes any other answer
    may have."""
    pages = _pages(gate)
    edition = deployed_site.NEW.to_json_bytes()
    files = deployed_site._site(deployed_site.NEW_META, edition=edition)
    files["./data/schools/details/1.0123456789.json"] = bytes(bounded.MOST_BYTES)
    whole = deployed_site._artifact(files)
    assert len(whole) > bounded.MOST_BYTES
    gate.hosts |= {
        SMALL: lambda _request: httpx.Response(404),
        WHOLE: lambda _request: httpx.Response(200, content=whole),
    }
    return pages


def test_the_whole_artifact_is_read_past_the_bytes_of_every_other_answer(
    gate: Gate, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The site's whole artifact is over the cap one answer has by default, and is still read when
    the small one is not there."""
    monkeypatch.setattr(live_cli, "WHOLE_ARTIFACT_SECONDS", 60.0)
    monkeypatch.setattr(live_cli, "DOWNLOADS_SECONDS", 120.0)
    pages = _over_the_bytes(gate)
    assert _watch().check(MORNING).state is EditionState.EQUAL
    assert pages.cdn_reads() == 0


# The start of a run -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Start:
    """``deployed-edition``, the first command of each reader run, on times of the test's own."""

    monkeypatch: pytest.MonkeyPatch
    out: Path

    def run(self, **seconds: float) -> int:
        """Its exit, which comes before :data:`HELD`. An older file is there before it."""
        for name, value in seconds.items():
            self.monkeypatch.setattr(directory_cli, name, value)
        self.out.write_text("{}", encoding="utf-8")
        argv = ["directory", "deployed-edition", "--site", deployed_site.SITE]
        argv += ["--out", str(self.out), "--repository", deployed_site.REPO]
        return _ended(lambda: main_cli.main(argv))

    @property
    def read(self) -> bool:
        """Whether the edition is there; if not, the older file is gone too."""
        if self.out.exists():
            assert self.out.read_bytes() == deployed_site.NEW.to_json_bytes()
        return self.out.exists()


@pytest.fixture
def start(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Start:
    """The command, its tries and the pause between them the live ones: the pauses alone would
    hold it past :data:`HELD`."""
    monkeypatch.setenv("GITHUB_TOKEN", "token")
    monkeypatch.setattr(deployed, "TRIES", 5)
    monkeypatch.setattr(deployed, "RETRY_PAUSE", timedelta(seconds=10))
    return Start(monkeypatch, tmp_path / "edition.json")


SHARED = {"READ_SECONDS": 4.0, "SITE_SECONDS": 2.0, "WHOLE_SECONDS": 1.0}
"""One time for a read, less than the tries of either download alone would take."""
EACH = {"ANSWER_SECONDS": SECONDS, "WHOLE_ARTIFACT_SECONDS": SECONDS}


@pytest.mark.parametrize("slow", [slow_host.body_drips, _hangs_up])
def test_slow_downloads_leave_the_start_of_a_run_the_site(
    slow: slow_host.Serve, gate: Gate, start: Start
) -> None:
    pages = _pages(gate)
    gate.slow |= {SMALL: slow, WHOLE: slow}
    assert start.run(**SHARED, **EACH) == 0
    assert start.read
    assert {one.partition(" ")[0] for one in gate.dripped} == {SMALL, WHOLE}
    assert pages.cdn_reads()


def test_a_slow_small_artifact_leaves_the_start_of_a_run_the_whole_one(
    gate: Gate, start: Start
) -> None:
    pages = _pages(gate)
    gate.slow[SMALL] = slow_host.body_drips
    assert start.run(**SHARED, **EACH) == 0
    assert start.read
    assert pages.cdn_reads() == 0


def test_a_slow_list_of_the_artifacts_leaves_the_start_of_a_run_the_site(
    gate: Gate, start: Start
) -> None:
    """GitHub's API turns slow once it has said which deploy is live."""
    pages = _pages(gate)

    def api(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/statuses"):
            gate.slow[GITHUB] = slow_host.body_drips
        return pages.api(request)

    gate.hosts[GITHUB] = api
    assert start.run(**SHARED, **EACH) == 0
    assert start.read
    assert {one.rpartition("/")[2] for one in gate.dripped} == {"artifacts"}
    assert pages.cdn_reads()


NEVER = 600.0
"""A time that ends nothing here."""


@pytest.mark.parametrize(
    "seconds",
    [
        pytest.param({"ANSWER_SECONDS": 0.5}, id="one-answer"),
        pytest.param({"READ_SECONDS": 3.0, "SITE_SECONDS": 1.0, "WHOLE_SECONDS": 0.5}, id="all"),
    ],
)
@pytest.mark.parametrize("host", [GITHUB, SITE])
def test_the_start_of_a_run_fails_in_time_when_no_source_can_be_read(
    host: str, seconds: dict[str, float], gate: Gate, start: Start, monkeypatch: pytest.MonkeyPatch
) -> None:
    """GitHub's API slow, or the site with no artifact to read: by the time of one answer alone,
    and by the time of them all alone. No older file is left."""
    monkeypatch.setattr(deployed, "RETRY_PAUSE", timedelta(0))
    pages = _pages(gate)
    if host == SITE:
        pages.artifacts = []
    gate.slow[host] = slow_host.body_drips
    times = dict.fromkeys(("ANSWER_SECONDS", "WHOLE_ARTIFACT_SECONDS", "READ_SECONDS"), NEVER)
    assert start.run(**(times | seconds)) == 1
    assert not start.read
    assert {one.partition(" ")[0] for one in gate.dripped} == {host}


@pytest.mark.parametrize("wait", ["deploy", "copy"])
def test_the_waits_for_a_deploy_and_a_new_copy_take_none_of_the_reads_time(
    wait: str, gate: Gate, start: Start, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A deploy in progress, or a CDN copy from before it, for longer than a whole read has."""
    for name in ("DEPLOY_POLL", "POLL"):
        monkeypatch.setattr(deployed, name, timedelta(seconds=0.5))
    pages = _pages(gate)
    ready = time.monotonic() + 4.0
    if wait == "deploy":
        pages.deploy(state="in_progress")

        def before(pages: deployed_site.Pages) -> None:
            if time.monotonic() >= ready:
                pages.deploy()

        pages.before_api = before
    else:
        pages.artifacts = []
        _new_deploy(pages, lambda: time.monotonic() >= ready)
    times = {"READ_SECONDS": 2.5, "SITE_SECONDS": 1.0, "WHOLE_SECONDS": 0.5}
    assert start.run(**times) == 0
    assert time.monotonic() >= ready
    assert start.read


def test_the_start_of_a_run_reads_a_whole_artifact_of_its_size(gate: Gate, start: Start) -> None:
    pages = _over_the_bytes(gate)
    assert start.run() == 0
    assert start.read
    assert pages.cdn_reads() == 0


# The admin's statuses -----------------------------------------------------------------------------


def test_a_slow_admin_api_takes_no_status_down(
    gate: Gate, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """As an API that is down: two passes refused, and from the third its last good answer."""
    monkeypatch.setattr(live_cli, "fetch_live", functools.partial(fetch_live, pause=0))
    active = [_wire(ALPHA[1])]
    gate.hosts[ADMIN] = lambda _request: httpx.Response(200, json={"overrides": active})

    class Reached(Api):
        def client(self) -> httpx.Client:
            return live_cli.make_client()

    def passes() -> None:
        rig, host = make_rig(), Host(tmp_path / "host")
        ingest, overrides = test_pass_overrides._run(rig, host, tmp_path, Reached())
        assert ingest.run_pass(rig.reads, MORNING).exit is Exit.OK
        first = _shown(host)
        assert first[1] == {1}
        gate.slow[ADMIN] = slow_host.body_drips
        for minutes, refusals in ((5, ("overrides",)), (10, ("overrides",)), (15, ())):
            report = ingest.run_pass(_reads(rig, _at(minutes)), _at(minutes))
            assert report.refusals == refusals
            assert _shown(host)[1] == {1}
            assert _shown(host)[0] >= first[0]
        assert overrides.reused
        gate.slow.clear()
        active.clear()
        assert ingest.run_pass(_reads(rig, _at(20)), _at(20)).exit is Exit.OK
        assert _shown(host)[1] == set()

    _ended(passes)


# The sender ---------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("host", "says"),
    [
        (GITHUB, "notify: the closings file could not be read (ReadTimeout): no status is sent"),
        ("cf.test", "::warning::notify: the pass stopped: "),
    ],
    ids=["closings-file", "database"],
)
def test_a_slow_host_makes_the_sender_send_nothing_and_the_next_pass_sends(
    host: str,
    says: str,
    gate: Gate,
    capsys: pytest.CaptureFixture[str],
) -> None:
    fake = fakes.FakeD1(db=sqlite3.connect(":memory:", check_same_thread=False))
    fakes.migrate(fake.db)
    fakes.add_vapid(fake)
    files = {"closings.json": notify_rig.CLOSINGS, "opens.json": notify_rig.OPENS}
    gate.hosts |= {
        "cf.test": fake.handle,
        GITHUB: lambda request: httpx.Response(
            200, content=files[request.url.path.rpartition("/")[2]]
        ),
    }
    world = replace(
        notify_rig.world(fake), client=notify_cli.make_client, files=notify_cli.read_files
    )
    pushes = fakes.serve_push()
    push = next(pushes)
    phone = fakes.Browser.make(push.endpoint("phone"), 1)
    fakes.add_user(fake, "u1", [(notify_rig.IDS[0], "SYNTHETIC School")], [phone])
    try:
        gate.slow[host] = slow_host.body_drips
        assert _ended(lambda: notify_cli.run_status(notify_rig.ARGS, world)) == 0
        assert says in capsys.readouterr().out
        assert push.received == []
        assert fake.rows("SELECT * FROM notify_sent") == []
        gate.slow.clear()
        assert notify_cli.run_status(notify_rig.ARGS, world) == 0
        told = [notify_rig.opened(phone, body) for _path, _headers, body in push.received]
        assert sorted((one["day"], one["status"]) for one in told) == [
            ("2027-01-12", "closed"),
            ("2027-01-13", "closed"),
        ]
    finally:
        pushes.close()  # type: ignore[attr-defined]

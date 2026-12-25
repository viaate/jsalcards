"""The blend's reads end at the budget's deadline on a real socket (chart-shadow critic B1).

A socket read's timeout holds for each read, so a host that trickles a byte now and then and
then stalls kept a request open one read timeout (10 s) past the budget. These tests run
:func:`snowlight.predict.nbm.bounded_client` against a local server that does exactly that, or
never answers, or whose name never resolves, and check the read ends with ``nbm_slow`` within
the budget and a little slack (far under the 10 s an unbounded read would take).
"""

import socket
import ssl
import threading
import time
from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager

import httpcore
import httpx
import pytest

from snowlight.predict import nbm

READ_S = 4.0
"""The per-read timeout in these tests (10 s live), so they run in seconds."""
BUDGET_S = 4.5
"""More than one read timeout: a request starts with its whole read timeout, as live."""
ENDS_S = 7.0
"""A read that ends at the budget ends by here, with 2.5 s for thread start-up and a loaded
machine. An unbounded trickle ends at its first byte past the budget or one read timeout after
its last: at 7.2 s or later."""

Serve = Callable[[socket.socket, threading.Event], None]


@pytest.fixture(autouse=True)
def _short_reads(monkeypatch: pytest.MonkeyPatch) -> None:
    """The live limits scaled down: a 4 s read timeout, connects at most 1 s."""
    monkeypatch.setattr(nbm, "_READ_S", READ_S)
    monkeypatch.setattr(nbm, "READ_TIMEOUT", httpx.Timeout(READ_S, connect=1.0))


@contextmanager
def _server(serve: Serve) -> Iterator[str]:
    """A local HTTP server running ``serve`` for each connection; its base URL."""
    stop = threading.Event()
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(("127.0.0.1", 0))
    listener.listen(4)
    listener.settimeout(0.1)
    open_sockets: list[socket.socket] = []

    def accept() -> None:
        while not stop.is_set():
            try:
                conn, _addr = listener.accept()
            except TimeoutError:
                continue
            except OSError:
                return
            open_sockets.append(conn)
            threading.Thread(target=serve, args=(conn, stop), daemon=True).start()

    thread = threading.Thread(target=accept, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{listener.getsockname()[1]}"
    finally:
        stop.set()
        thread.join(2)
        listener.close()
        for conn in open_sockets:
            conn.close()


def _request(conn: socket.socket) -> None:
    conn.settimeout(5)
    data = b""
    while b"\r\n\r\n" not in data:
        more = conn.recv(4096)
        if not more:
            return
        data += more


def _trickle(times: Iterable[float]) -> Serve:
    """Headers at once, then one body byte at each of ``times`` (seconds after the request),
    then a stall until the test ends."""

    def serve(conn: socket.socket, stop: threading.Event) -> None:
        _request(conn)
        started = time.monotonic()
        conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n")
        for at in times:
            if stop.wait(max(0.0, started + at - time.monotonic())):
                return
            conn.sendall(b"x")
        stop.wait(30)

    return serve


def _silent(conn: socket.socket, stop: threading.Event) -> None:
    """Reads the request and never answers."""
    _request(conn)
    stop.wait(30)


def _answer(conn: socket.socket, stop: threading.Event) -> None:
    del stop
    _request(conn)
    conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nhello")


def _http(budget: nbm.Budget) -> nbm.NbmHttp:
    return nbm.NbmHttp(nbm.bounded_client(budget, proxy=None), budget)


def _timed(call: Callable[[], object]) -> tuple[float, BaseException | None]:
    started = time.monotonic()
    try:
        call()
    except Exception as error:
        return time.monotonic() - started, error
    return time.monotonic() - started, None


@pytest.mark.parametrize(
    "serve",
    [
        pytest.param(_trickle([3.6, 7.2]), id="trickle-then-stall"),
        pytest.param(_trickle([3.8, 4.3]), id="late-byte-then-stall"),
        pytest.param(_silent, id="no-headers"),
    ],
)
def test_a_trickling_or_silent_host_ends_at_the_budget(serve: Serve) -> None:
    with _server(serve) as base:
        budget = nbm.Budget(seconds=BUDGET_S)
        http = _http(budget)
        budget.start()
        elapsed, error = _timed(lambda: http.get(f"{base}/blend"))
        http.client.close()
    assert isinstance(error, nbm.NbmSlowError), error
    assert error.code == "nbm_slow"
    assert elapsed < ENDS_S


def test_every_socket_call_is_cut_to_the_time_left() -> None:
    # The exact limit, with no clock: the shorter of the call's own timeout and the time left.
    limits: list[float | None] = []

    class Inner(httpcore.NetworkStream):
        def read(self, max_bytes: int, timeout: float | None = None) -> bytes:
            del max_bytes
            limits.append(timeout)
            return b""

        def write(self, buffer: bytes, timeout: float | None = None) -> None:
            del buffer
            limits.append(timeout)

        def start_tls(
            self,
            ssl_context: ssl.SSLContext,
            server_hostname: str | None = None,
            timeout: float | None = None,
        ) -> httpcore.NetworkStream:
            del ssl_context, server_hostname
            limits.append(timeout)
            return self

    left = [0.5]
    plain = nbm._DeadlineStream(Inner(), lambda: left[0])
    secure = plain.start_tls(ssl.create_default_context(), None, 4.0)
    assert limits == [0.5]
    for stream in (plain, secure):
        limits.clear()
        for timeout in (4.0, 0.2, None):
            stream.read(1, timeout)
            stream.write(b"x", timeout)
        assert limits == [0.5, 0.5, 0.2, 0.2, 0.5, 0.5]
    left[0] = 0.0
    limits.clear()
    for stream in (plain, secure):
        with pytest.raises(httpcore.ReadTimeout):
            stream.read(1, 4.0)
        with pytest.raises(httpcore.WriteTimeout):
            stream.write(b"x", 4.0)
    assert limits == []


def test_a_lookup_that_hangs_ends_at_the_budget(monkeypatch: pytest.MonkeyPatch) -> None:
    # The budget's clock moves by each wait the read asks for, however busy the machine is.
    now = [0.0]
    joined: list[float | None] = []
    join = threading.Thread.join

    def recorded(thread: threading.Thread, timeout: float | None = None) -> None:
        if thread.name == "nbm-lookup":
            joined.append(timeout)
            now[0] += timeout or 0.0
        join(thread, timeout)

    def sleep(wait: float) -> None:
        now[0] += wait

    monkeypatch.setattr(threading.Thread, "join", recorded)
    release = threading.Event()

    def hangs(host: str, port: int) -> list[str]:
        del host, port
        release.wait(30)
        return ["127.0.0.1"]

    budget = nbm.Budget(seconds=0.6, clock=lambda: now[0])
    http = nbm.NbmHttp(nbm.bounded_client(budget, proxy=None, lookup=hangs), budget, sleep=sleep)
    budget.start()
    _elapsed, error = _timed(lambda: http.get("http://blend.test:9/x"))
    release.set()
    http.client.close()
    assert isinstance(error, nbm.NbmSlowError), error
    assert joined == [pytest.approx(0.6)]  # one wait for the lookup, for the whole budget
    assert now[0] == pytest.approx(0.6)


def test_a_name_that_never_resolves_is_unreadable_at_once() -> None:
    asked: list[str] = []
    slept: list[float] = []

    def missing(host: str, port: int) -> list[str]:
        asked.append(host)
        raise socket.gaierror(f"{host}:{port}: no such name")

    budget = nbm.Budget(seconds=30)
    http = nbm.NbmHttp(
        nbm.bounded_client(budget, proxy=None, lookup=missing), budget, sleep=slept.append
    )
    budget.start()
    _elapsed, error = _timed(lambda: http.get("http://blend.invalid/x"))
    http.client.close()
    assert isinstance(error, nbm.NbmUnreadableError), error
    assert not isinstance(error, nbm.NbmSlowError)
    assert asked == ["blend.invalid"] * 2
    assert slept == [1.0]  # the one wait between the two tries


def test_the_bounded_client_reads_an_answer_in_time() -> None:
    with _server(_answer) as base:
        budget = nbm.Budget(seconds=5)
        http = _http(budget)
        budget.start()
        assert http.get(f"{base}/blend") == b"hello"
        http.client.close()


def test_the_bounded_client_never_reads_proxies_from_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in ("http_proxy", "https_proxy", "all_proxy", "no_proxy"):
        monkeypatch.delenv(name, raising=False)
        monkeypatch.delenv(name.upper(), raising=False)
    monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:9")
    monkeypatch.setenv("HTTPS_PROXY", "http://127.0.0.1:9")
    with _server(_answer) as base:
        budget = nbm.Budget(seconds=5)
        http = _http(budget)
        budget.start()
        assert http.get(f"{base}/blend") == b"hello"
        http.client.close()
    assert nbm.env_proxy("https://noaa-nbm-grib2-pds.s3.amazonaws.com") == "http://127.0.0.1:9"


def test_the_wait_between_tries_never_sleeps_past_the_budget() -> None:
    now = [0.0]
    slept: list[float] = []
    budget = nbm.Budget(seconds=0.4, clock=lambda: now[0])
    budget.start()
    http = nbm.NbmHttp(nbm.bounded_client(budget, proxy=None), budget, sleep=slept.append)
    http._wait(1.0)
    http.client.close()
    assert slept == [pytest.approx(0.4)]

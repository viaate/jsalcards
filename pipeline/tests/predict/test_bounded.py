"""One whole answer is over in its time, whatever the host does (:mod:`snowlight.bounded`)."""

import socket
import threading
import time

import httpx
import pytest

from predict import slow_host
from snowlight import bounded

SECONDS = 0.8
ENDS = 4.0
"""Where a held read fails its test: far past the limit, for a loaded machine."""


@pytest.fixture(autouse=True)
def _no_proxies(monkeypatch: pytest.MonkeyPatch) -> None:
    slow_host.no_proxies(monkeypatch)


def client(seconds: float = SECONDS, **more: object) -> bounded.Client:
    return bounded.Client(seconds=seconds, timeout=30.0, follow_redirects=True, **more)  # type: ignore[arg-type]


@pytest.mark.parametrize("slow", slow_host.SLOW)
def test_a_slow_host_holds_an_answer_no_longer_than_its_time(slow: slow_host.Serve) -> None:
    with slow_host.host(slow) as base, client() as http:
        took, error = slow_host.held(lambda: http.get(base), ENDS)
    assert isinstance(error, httpx.TimeoutException), error
    assert took >= SECONDS - 0.1


@pytest.mark.parametrize("slow", slow_host.SLOW)
def test_a_streamed_answer_ends_in_its_time_too(slow: slow_host.Serve) -> None:
    def stream(http: httpx.Client, url: str) -> int:
        with http.stream("GET", url) as response:
            return sum(len(part) for part in response.iter_bytes())

    with slow_host.host(slow) as base, client() as http:
        _took, error = slow_host.held(lambda: stream(http, base), ENDS)
    assert isinstance(error, httpx.TimeoutException), error


@pytest.mark.parametrize("slow", [slow_host.headers_drip, slow_host.says_nothing])
def test_the_environments_proxy_is_asked_and_held_to_the_same_time(
    slow: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    with slow_host.host(slow) as base:
        monkeypatch.setenv("HTTPS_PROXY", base)
        with client() as http:
            took, error = slow_host.held(lambda: http.get("https://weather.test/"), ENDS)
    assert isinstance(error, httpx.TimeoutException), error
    assert took >= SECONDS - 0.1


def test_a_large_or_a_slow_and_steady_answer_is_read_whole() -> None:
    large = bytes(range(256)) * 40_000

    def steady(conn: socket.socket, stop: threading.Event) -> None:
        conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n")
        for _part in range(10):
            stop.wait(0.05)
            conn.sendall(b"y" * 100)

    with client(seconds=20.0) as http:
        with slow_host.host(slow_host.answers(large)) as base:
            assert http.get(base).content == large
        with slow_host.host(steady) as base:
            assert http.get(base).content == b"y" * 1000


def test_each_request_on_a_kept_connection_has_a_time_of_its_own() -> None:
    peers: list[tuple[str, int]] = []

    def twice(conn: socket.socket, stop: threading.Event) -> None:
        peers.append(conn.getpeername())
        while not stop.is_set():
            conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
            if not conn.recv(65536):
                return

    with slow_host.host(twice) as base, client() as http:
        assert http.get(base).content == b"ok"
        time.sleep(SECONDS + 0.1)  # the first request's time is over, the connection stays
        assert http.get(base).content == b"ok"
    assert len(peers) == 1


@pytest.mark.parametrize(("own", "given"), [(60.0, 0.3), (SECONDS, 60.0)])
def test_a_caller_may_give_a_request_less_time_and_never_more(own: float, given: float) -> None:
    with slow_host.host(slow_host.says_nothing) as base, client(seconds=own) as http:
        until = {bounded.UNTIL: time.monotonic() + given}
        took, error = slow_host.held(lambda: http.get(base, extensions=until), ENDS)
    assert isinstance(error, httpx.ReadTimeout), error
    assert took >= min(own, given) - 0.1


def test_an_upload_the_host_does_not_take_ends_in_its_time() -> None:
    def sips(conn: socket.socket, stop: threading.Event) -> None:
        while not stop.wait(0.05):
            conn.recv(20_000)

    with slow_host.host(sips) as base, client() as http:
        _took, error = slow_host.held(lambda: http.post(base, content=b"z" * 60_000_000), ENDS)
    assert isinstance(error, httpx.WriteTimeout), error


def test_a_name_no_lookup_can_be_made_for_is_raised_as_httpx_raises_it() -> None:
    # A label over 63 characters: the lookup refuses it before it asks anyone. The sender of the
    # notifications drops such an address for good (UnicodeError), and must still see it.
    with client() as http, pytest.raises(UnicodeError):
        http.get("https://" + "a" * 64 + ".weather.test/")


def test_an_answer_past_its_bytes_is_not_kept() -> None:
    with slow_host.host(slow_host.answers(b"x" * 200_000)) as base:
        with client(seconds=20.0, most=100_000) as http, pytest.raises(httpx.ReadError):
            http.get(base)
        with client(seconds=20.0, most=200_000) as http:
            assert len(http.get(base).content) == 200_000


def test_a_set_of_requests_shares_one_time() -> None:
    limit = bounded.Limit(SECONDS)
    asked: list[int] = []

    def silent(conn: socket.socket, stop: threading.Event) -> None:
        asked.append(1)
        slow_host.says_nothing(conn, stop)

    def tries(http: httpx.Client, base: str) -> int:
        limit.start()
        failed = 0
        for _attempt in range(5):
            try:
                http.get(base)
            except httpx.TimeoutException:
                failed += 1
                limit.sleep(10.0)
                limit.sleep_apart(10.0)
        return failed

    with slow_host.host(silent) as base, client(seconds=30.0, left=limit.left) as http:
        _took, failed = slow_host.held(lambda: tries(http, base), ENDS)
    assert failed == 5
    assert len(asked) == 1  # none is sent once the time is up


def test_a_wait_is_cut_to_the_time_left_or_stands_apart_from_it() -> None:
    now = [0.0]

    def pause(seconds: float) -> None:
        now[0] += seconds

    limit = bounded.Limit(10.0, clock=lambda: now[0], pause=pause)
    limit.start()
    limit.sleep_apart(100.0)
    assert (now[0], limit.left()) == (100.0, 10.0)
    limit.sleep(7.0)
    limit.sleep(7.0)
    assert (now[0], limit.left()) == (110.0, 0.0)
    limit.sleep_apart(100.0)
    assert now[0] == 110.0


def test_a_transport_with_no_socket_is_left_as_it_is() -> None:
    fake = httpx.MockTransport(lambda _request: httpx.Response(200, content=b"ok"))
    with client(transport=fake) as http:
        assert http.get("https://weather.test/").content == b"ok"

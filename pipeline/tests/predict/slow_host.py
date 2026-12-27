"""Made-up slow hosts on this machine: each takes the connection, then never finishes its answer."""

import os
import socket
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Final

import pytest

Serve = Callable[[socket.socket, threading.Event], None]
EVERY: Final = 0.1
"""Seconds between two bytes of a drip: far under every read timeout, so none ever ends it."""


def _drip(conn: socket.socket, stop: threading.Event, head: bytes) -> None:
    conn.sendall(head)
    while not stop.wait(EVERY):
        conn.sendall(b"x")


def body_drips(conn: socket.socket, stop: threading.Event) -> None:
    """The headers at once, then a body one byte at a time."""
    _drip(conn, stop, b"HTTP/1.1 200 OK\r\nContent-Length: 1000000\r\n\r\n")


def headers_drip(conn: socket.socket, stop: threading.Event) -> None:
    """One header that never ends."""
    _drip(conn, stop, b"HTTP/1.1 200 OK\r\nX-Slow: ")


def redirect_drips(conn: socket.socket, stop: threading.Event) -> None:
    """A redirect whose own body never ends."""
    _drip(conn, stop, b"HTTP/1.1 302 Found\r\nLocation: /on\r\nContent-Length: 1000000\r\n\r\n")


def redirects_go_on(conn: socket.socket, stop: threading.Event) -> None:
    """A redirect to itself, each one a little late."""
    stop.wait(3 * EVERY)
    conn.sendall(
        b"HTTP/1.1 302 Found\r\nLocation: /on\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    )


def stops_halfway(conn: socket.socket, stop: threading.Event) -> None:
    """Half the body it said, then nothing."""
    conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n" + b"x" * 500)
    stop.wait(30)


def says_nothing(conn: socket.socket, stop: threading.Event) -> None:
    """Takes the request and never answers."""
    del conn
    stop.wait(30)


SLOW: Final = [
    pytest.param(kind, id=kind.__name__)
    for kind in (
        body_drips,
        headers_drip,
        redirect_drips,
        redirects_go_on,
        stops_halfway,
        says_nothing,
    )
]


def answers(body: bytes) -> Serve:
    """A host that is well: ``body`` at once."""

    def serve(conn: socket.socket, stop: threading.Event) -> None:
        del stop
        head = f"HTTP/1.1 200 OK\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n"
        conn.sendall(head.encode() + body)

    return serve


@contextmanager
def host(serve: Serve) -> Iterator[str]:
    """``serve`` for each connection once its request is in; the host's base URL."""
    stop = threading.Event()
    listener = socket.create_server(("127.0.0.1", 0), backlog=64)
    listener.settimeout(0.1)
    kept: list[socket.socket] = []

    def one(conn: socket.socket) -> None:
        try:
            conn.settimeout(5)
            conn.recv(65536)
            serve(conn, stop)
        except OSError:  # the reader hung up, as it should
            pass
        finally:
            conn.close()

    def accept() -> None:
        while not stop.is_set():
            try:
                conn, _address = listener.accept()
            except TimeoutError:
                continue
            except OSError:
                return
            kept.append(conn)
            threading.Thread(target=one, args=(conn,), daemon=True).start()

    thread = threading.Thread(target=accept, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{listener.getsockname()[1]}"
    finally:
        stop.set()
        thread.join(2)
        listener.close()
        for conn in kept:
            conn.close()


def no_proxies(monkeypatch: pytest.MonkeyPatch) -> None:
    """The environment names no proxy."""
    for name in list(os.environ):
        if name.lower() in {"http_proxy", "https_proxy", "all_proxy", "no_proxy"}:
            monkeypatch.delenv(name)


def held[T](call: Callable[[], T], most: float) -> tuple[float, T | BaseException]:
    """How long ``call`` held its caller, and what it gave or raised. A call that is still held
    after ``most`` seconds fails the test there (it is left on its thread: the host's end lets
    it go), so a reader with no limit is a failed test and never a hung one."""
    ended: list[T | BaseException] = []

    def run() -> None:
        try:
            ended.append(call())
        except BaseException as error:  # the test looks at it
            ended.append(error)

    began = time.monotonic()
    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    thread.join(most)
    took = time.monotonic() - began
    if not ended:
        pytest.fail(f"still held after {took:.1f} s")
    return took, ended[0]

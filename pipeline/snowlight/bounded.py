"""An HTTP client whose every answer is over by a set time, whatever the host does.

httpx's timeouts hold for one step: one connect, one read of the socket. A host that sends a
byte every few seconds never meets them, so it can hold a request for hours, in the headers as
well as in the body. A pass of a loop cannot wait for that. :class:`Client` gives each request
one time for the whole answer: the name lookup, the connect to every address, the proxy, the TLS
handshake, the request, the headers, the body, and every redirect on the way with its own body.
Past it the request fails as :class:`httpx.ReadTimeout` (or a connect or write timeout), an
:class:`httpx.HTTPError` like any other, so each reader does what it did for a dead host.

``left`` puts a set of requests inside one time as well (a :class:`Limit`: an answer and all its
retries, or every page of a list), and ``most`` caps the bytes one answer may bring in.

The limit sits under httpx at the socket (:class:`DeadlineBackend`): each call on it gets at most
the time left. So a healthy answer that is large, or slow and steady, is read as before as long as
it is over in time.
"""

import math
import socket
import threading
import time
from collections.abc import Callable, Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Final

import httpcore
import httpx

UNTIL: Final = "snowlight_until"
"""The request extension that holds when (``time.monotonic``) the whole answer must be over. A
caller may give an earlier one than the client's own (``extensions={UNTIL: ...}``)."""
MOST_BYTES: Final = 64 * 1024 * 1024
"""The most bytes one answer may bring in by default, as sent: twice the largest answer the loops
read this way (the Flights pass's forecast bulletin, 30 MB on Dec 25, 2026). A forecast host that
sends a whole file for a range read is far under it too."""
_WRITE_BYTES: Final = 64 * 1024
"""One socket write, so the time left is asked again as a large upload goes out."""

type Lookup = Callable[[str, int], Iterable[str]]
"""A DNS lookup: a host's addresses for a TCP port."""


def lookup_addresses(host: str, port: int) -> list[str]:
    """The system resolver's addresses for ``host`` (TCP), in its order, each once."""
    found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return list(dict.fromkeys(str(item[4][0]) for item in found))


@dataclass(slots=True)
class Limit:
    """One time for a set of requests, their retries and the waits between them."""

    seconds: float
    clock: Callable[[], float] = time.monotonic
    pause: Callable[[float], None] = time.sleep
    until: float = math.inf

    def start(self) -> None:
        """Start the time."""
        self.until = self.clock() + self.seconds

    def left(self, keep: float = 0.0) -> float:
        """The seconds left (``inf`` before :meth:`start`), less the ``keep`` a later request of
        the set must still find."""
        return self.until - self.clock() - keep

    def sleep(self, seconds: float) -> None:
        """Wait between tries, never past the time."""
        self.pause(min(seconds, max(self.left(), 0.0)))

    def sleep_apart(self, seconds: float) -> None:
        """Wait without spending the time (a wait for something that is no request), or not at
        all once the time is up."""
        if self.left() > 0:
            self.pause(seconds)
            self.until += seconds


def _cut(timeout: float | None, left: float, error: type[Exception]) -> float | None:
    """A socket call's own timeout cut to the time left (``inf``: as it is).

    Raises:
        error: no time is left.
    """
    if left <= 0:
        raise error("the time for this answer is up")
    if math.isinf(left):
        return timeout
    return left if timeout is None else min(timeout, left)


class DeadlineStream(httpcore.NetworkStream):
    """A connection whose every read, write and TLS handshake ends by the deadline: each socket
    call's timeout is cut to the time left when it starts, and none starts with none left."""

    def __init__(self, stream: httpcore.NetworkStream, left: Callable[[], float]) -> None:
        self._stream = stream
        self._left = left

    def _limit(self, timeout: float | None, error: type[Exception]) -> float | None:
        return _cut(timeout, self._left(), error)

    def read(self, max_bytes: int, timeout: float | None = None) -> bytes:
        return self._stream.read(max_bytes, self._limit(timeout, httpcore.ReadTimeout))

    def write(self, buffer: bytes, timeout: float | None = None) -> None:
        # httpcore gives each partial send the whole timeout again, so a host that takes a
        # large upload a little at a time is asked for the time left piece by piece.
        for start in range(0, len(buffer), _WRITE_BYTES):
            piece = buffer[start : start + _WRITE_BYTES]
            self._stream.write(piece, self._limit(timeout, httpcore.WriteTimeout))

    def close(self) -> None:
        self._stream.close()

    def start_tls(
        self,
        ssl_context: Any,
        server_hostname: str | None = None,
        timeout: float | None = None,
    ) -> httpcore.NetworkStream:
        limit = self._limit(timeout, httpcore.ConnectTimeout)
        return DeadlineStream(
            self._stream.start_tls(ssl_context, server_hostname, limit), self._left
        )

    def get_extra_info(self, info: str) -> Any:
        return self._stream.get_extra_info(info)


class DeadlineBackend(httpcore.NetworkBackend):
    """httpcore's sockets with the deadline: the DNS lookup runs on a helper thread the caller
    stops waiting for at the deadline, each address's connect is cut to the time left, and the
    connection is a :class:`DeadlineStream`."""

    def __init__(
        self, inner: httpcore.NetworkBackend, left: Callable[[], float], lookup: Lookup
    ) -> None:
        self._inner = inner
        self._left = left
        self._lookup = lookup

    def _limit(self, timeout: float | None) -> float | None:
        return _cut(timeout, self._left(), httpcore.ConnectTimeout)

    def _addresses(self, host: str, port: int, limit: float | None) -> list[str]:
        found: list[str] = []
        failed: list[Exception] = []

        def look() -> None:
            try:
                found.extend(self._lookup(host, port))
            except Exception as error:  # the caller's to raise, never lost with this thread
                failed.append(error)

        thread = threading.Thread(target=look, name="bounded-lookup", daemon=True)
        thread.start()
        thread.join(limit)
        if thread.is_alive():
            raise httpcore.ConnectTimeout(f"{host}: no address in time")
        if failed and not isinstance(failed[0], OSError):
            raise failed[0]  # a name no lookup can be made for (UnicodeError), as httpx raises it
        if failed or not found:
            raise httpcore.ConnectError(f"{host}: {failed[0] if failed else 'no address'}")
        return found

    def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Iterable[Any] | None = None,
    ) -> httpcore.NetworkStream:
        error: Exception | None = None
        for address in self._addresses(host, port, self._limit(timeout)):
            try:
                stream = self._inner.connect_tcp(
                    address, port, self._limit(timeout), local_address, socket_options
                )
            except (httpcore.ConnectError, httpcore.ConnectTimeout) as failed:
                error = failed
                continue
            return DeadlineStream(stream, self._left)
        raise error if error is not None else httpcore.ConnectError(f"{host}: no address")

    def connect_unix_socket(
        self,
        path: str,
        timeout: float | None = None,
        socket_options: Iterable[Any] | None = None,
    ) -> httpcore.NetworkStream:  # pragma: no cover - nothing here is read from a unix socket
        stream = self._inner.connect_unix_socket(path, self._limit(timeout), socket_options)
        return DeadlineStream(stream, self._left)

    def sleep(self, seconds: float) -> None:  # pragma: no cover - httpcore's own retries are off
        self._inner.sleep(min(seconds, max(self._left(), 0.0)))


class _Under(threading.local):
    """When the answer this thread is on must be over."""

    until: float = math.inf

    @contextmanager
    def time(self, until: float) -> Iterator[None]:
        before, self.until = self.until, until
        try:
            yield
        finally:
            self.until = before


class _Body(httpx.SyncByteStream):
    """An answer's body, each part of it read under the answer's own time, up to ``most``."""

    def __init__(self, body: Any, under: _Under, until: float, most: float) -> None:
        self._body = body
        self._under = under
        self._until = until
        self._most = most

    def __iter__(self) -> Iterator[bytes]:
        parts = iter(self._body)
        size = 0
        while True:
            with self._under.time(self._until):
                part = next(parts, None)
            if part is None:
                return
            size += len(part)
            if size > self._most:
                raise httpx.ReadError(f"the answer is over {self._most:,.0f} bytes")
            yield part

    def close(self) -> None:
        self._body.close()


class _Transport(httpx.BaseTransport):
    """httpx's transport, each request on it under the time :class:`Client` gave the request."""

    def __init__(self, inner: httpx.HTTPTransport, under: _Under, most: float) -> None:
        self._inner = inner
        self._under = under
        self._most = most

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        until = float(request.extensions.get(UNTIL, math.inf))
        with self._under.time(until):
            response = self._inner.handle_request(request)
        response.stream = _Body(response.stream, self._under, until, self._most)
        return response

    def close(self) -> None:
        self._inner.close()


class Client(httpx.Client):
    """:class:`httpx.Client` whose every request, with its redirects and its whole body, is over
    ``seconds`` after it was sent, and never past ``left`` (the seconds left of a wider time: a
    :class:`Limit`'s). ``most`` is the most bytes one answer may bring in. Every other setting is
    httpx's own, the environment's proxies among them."""

    def __init__(
        self,
        *,
        seconds: float,
        left: Callable[[], float] | None = None,
        most: float = MOST_BYTES,
        lookup: Lookup | None = None,
        **settings: Any,
    ) -> None:
        super().__init__(**settings)
        self.seconds = seconds
        self.wider = left
        self._under = _Under()
        self._most = most
        self._lookup = lookup_addresses if lookup is None else lookup
        self._transport = self._timed(self._transport)
        self._mounts = {
            pattern: None if transport is None else self._timed(transport)
            for pattern, transport in self._mounts.items()
        }

    def _timed(self, transport: httpx.BaseTransport) -> httpx.BaseTransport:
        """``transport`` under the time; one that opens no socket (a test's) as it is."""
        if not isinstance(transport, httpx.HTTPTransport):
            return transport
        pool = transport._pool  # httpx has no hook for httpcore's network backend
        pool._network_backend = DeadlineBackend(pool._network_backend, self._left, self._lookup)
        return _Transport(transport, self._under, self._most)

    def _left(self) -> float:
        mine = self._under.until - time.monotonic()
        return mine if self.wider is None else min(mine, self.wider())

    def send(self, request: httpx.Request, **how: Any) -> httpx.Response:
        until = min(float(request.extensions.get(UNTIL, math.inf)), time.monotonic() + self.seconds)
        request.extensions = {**request.extensions, UNTIL: until}
        return super().send(request, **how)


def pause(client: httpx.Client, seconds: float) -> None:
    """Wait between two tries on ``client``, never past the wider time it is held to (``left``):
    once that is up, not at all."""
    wider = client.wider if isinstance(client, Client) else None
    time.sleep(seconds if wider is None else min(seconds, max(wider(), 0.0)))

"""One HTTP/2 connection to Apple, on ``h2``.

A push that is sent again may ring twice, or put a second card on a phone, so this connection
tells apart what an HTTP client does not:

* :class:`UnsentError`: Apple has not taken the request for certain, so it can be sent again.
* :class:`LostError`: Apple may have taken it.

Apple closes a connection by naming the last request it still answers (GOAWAY). Those answers
are waited for here; only the requests after it are unsent. Apple may also change how many
requests it takes at once, up or down, at any time.
"""

import asyncio
import ssl
from collections.abc import Mapping
from contextlib import suppress
from dataclasses import dataclass, field
from typing import Any, Final, Self, cast
from urllib.parse import urlsplit

import h2.config
import h2.connection
import h2.errors
import h2.events
import h2.exceptions
import h2.settings

STREAMS: Final = 100
"""Requests under way at once, at most (fewer when Apple says so)."""
BODY_MOST: Final = 4 * 1024 * 1024
"""More than the longest answer (every channel of the app)."""
_HEAD: Final = 9
_GOAWAY: Final = 7
_OF_A_STREAM: Final = (
    h2.events.ResponseReceived,
    h2.events.DataReceived,
    h2.events.StreamEnded,
    h2.events.StreamReset,
)


class UnsentError(Exception):
    """Apple has not taken this request."""


class LostError(Exception):
    """The answer did not come: Apple may have taken the request."""


@dataclass(frozen=True, slots=True)
class Reply:
    status: int
    headers: Mapping[str, str]
    body: bytes


@dataclass(slots=True)
class _Stream:
    done: asyncio.Future[None]
    status: int = 0
    headers: dict[str, str] = field(default_factory=dict)
    body: bytearray = field(default_factory=bytearray)


class Line(asyncio.Protocol):
    """One connection. Make it with :meth:`open`."""

    def __init__(self, host: str, root: str = "") -> None:
        self._host, self._root = host, root
        self._h2 = h2.connection.H2Connection(
            h2.config.H2Configuration(client_side=True, header_encoding="utf-8")
        )
        self._read = bytearray()
        self._open: dict[int, _Stream] = {}
        self._most = 1  # until Apple says how many
        self._closed = False
        self._moved = asyncio.Event()
        self._transport: asyncio.Transport | None = None

    @classmethod
    async def open(cls, base: str, verify: ssl.SSLContext, seconds: float) -> Self:
        """Connects.

        Raises:
            UnsentError: no connection, or not HTTP/2.
        """
        at = urlsplit(base)
        host = at.hostname or ""
        try:
            async with asyncio.timeout(seconds):
                transport, line = await asyncio.get_running_loop().create_connection(
                    lambda: cls(at.netloc.removesuffix(":443"), at.path),
                    host,
                    at.port or 443,
                    ssl=verify,
                )
        except (OSError, TimeoutError) as error:  # ssl's errors are OSErrors
            raise UnsentError(type(error).__name__) from error
        tls: Any = transport.get_extra_info("ssl_object")
        if tls is None or tls.selected_alpn_protocol() != "h2":
            transport.abort()
            raise UnsentError("NoHttp2")
        return line

    # --- asyncio's side ---

    def connection_made(self, transport: asyncio.BaseTransport) -> None:
        self._transport = cast("asyncio.Transport", transport)
        self._h2.local_settings = h2.settings.Settings(
            client=True, initial_values={h2.settings.SettingCodes.ENABLE_PUSH: 0}
        )
        self._h2.initiate_connection()
        self._flush()

    def data_received(self, data: bytes) -> None:
        self._read += data
        try:
            while (size := self._frame()) is not None:
                frame = bytes(self._read[:size])
                del self._read[:size]
                if frame[3] == _GOAWAY:
                    # h2 takes no answer after this one, though Apple still sends them.
                    self._going(int.from_bytes(frame[_HEAD : _HEAD + 4]) & 0x7FFFFFFF)
                    continue
                for event in self._h2.receive_data(frame):
                    self._take(event)
        except Exception:  # whatever came, it is no HTTP/2 any more
            self._flush()
            self.abort()
            return
        self._flush()
        self._wake()

    def connection_lost(self, _error: Exception | None) -> None:
        self._end()

    # --- one request ---

    async def ask(
        self,
        method: str,
        path: str,
        headers: Mapping[str, str],
        body: bytes | None,
        seconds: float,
    ) -> Reply:
        """One request and its answer, which may take ``seconds`` from when it goes out.

        Raises:
            UnsentError: it was not taken.
            LostError: it may have been.
            TimeoutError: no answer in time (it may have been taken).
        """
        await self._room(seconds * 2)
        number = self._h2.get_next_available_stream_id()
        stream = self._open[number] = _Stream(asyncio.get_running_loop().create_future())
        try:
            async with asyncio.timeout(seconds):
                head = [
                    (":method", method),
                    (":scheme", "https"),
                    (":authority", self._host),
                    (":path", self._root + path),
                    *headers.items(),
                ]
                if body is not None:
                    head.append(("content-length", str(len(body))))
                self._h2.send_headers(number, head, end_stream=body is None)
                if body is not None:
                    await self._send(number, stream, body)
                self._flush()
                await stream.done
        except h2.exceptions.ProtocolError as error:
            self.abort()
            raise LostError(type(error).__name__) from error
        finally:
            self._open.pop(number, None)
            if stream.done.done() and not stream.done.cancelled():
                stream.done.exception()  # seen, whoever raised first
            else:
                self._give_up(number)
            self._wake()
        return Reply(stream.status, stream.headers, bytes(stream.body))

    async def _room(self, seconds: float) -> None:
        """Waits until one more request may go out."""
        try:
            async with asyncio.timeout(seconds):
                while not self._closed and len(self._open) >= self._most:
                    self._moved.clear()
                    await self._moved.wait()
        except TimeoutError as error:
            raise UnsentError("NoRoom") from error
        if self._closed:
            raise UnsentError("Closed")

    async def _send(self, number: int, stream: _Stream, body: bytes) -> None:
        rest = body
        while rest and not stream.done.done():
            size = min(
                len(rest),
                self._h2.local_flow_control_window(number),
                self._h2.max_outbound_frame_size,
            )
            if size <= 0:
                self._flush()
                self._moved.clear()
                await self._moved.wait()
                continue
            self._h2.send_data(number, rest[:size], end_stream=size == len(rest))
            rest = rest[size:]

    def _give_up(self, number: int) -> None:
        """Tells Apple that nobody waits for this answer any more."""
        with suppress(h2.exceptions.ProtocolError):
            self._h2.reset_stream(number, h2.errors.ErrorCodes.CANCEL)
        self._flush()

    # --- what comes in ---

    def _frame(self) -> int | None:
        """The size of the next frame, once all of it is here."""
        if len(self._read) < _HEAD:
            return None
        size = int.from_bytes(self._read[:3])
        if size > self._h2.max_inbound_frame_size:
            raise ValueError("frame")
        return _HEAD + size if len(self._read) >= _HEAD + size else None

    def _take(self, event: h2.events.Event) -> None:
        if isinstance(event, h2.events.RemoteSettingsChanged):
            most = event.changed_settings.get(h2.settings.SettingCodes.MAX_CONCURRENT_STREAMS)
            if most is not None:
                self._most = min(int(most.new_value), STREAMS)
            elif self._most == 1 and not self._h2.remote_settings.get(
                h2.settings.SettingCodes.MAX_CONCURRENT_STREAMS
            ):
                self._most = STREAMS  # it names no limit
            return
        if isinstance(event, h2.events.DataReceived):
            # Taken off the window also when nobody waits for it any more.
            number = event.stream_id or 0
            self._h2.acknowledge_received_data(event.flow_controlled_length or 0, number)
        if not isinstance(event, _OF_A_STREAM):
            return
        stream = self._open.get(event.stream_id or 0)
        if stream is None or stream.done.done():
            return
        if isinstance(event, h2.events.ResponseReceived):
            head = {str(name): str(value) for name, value in event.headers or ()}
            stream.status, stream.headers = int(head.pop(":status", "0")), head
        elif isinstance(event, h2.events.DataReceived):
            stream.body += event.data or b""
            if len(stream.body) > BODY_MOST:
                raise ValueError("body")
        elif isinstance(event, h2.events.StreamEnded):
            stream.done.set_result(None)
        elif isinstance(event, h2.events.StreamReset):
            refused = event.error_code == h2.errors.ErrorCodes.REFUSED_STREAM
            stream.done.set_exception(UnsentError("Refused") if refused else LostError("Reset"))

    def _going(self, last: int) -> None:
        """Apple closes the connection and answers no request after number ``last``."""
        self._closed = True
        for number, stream in self._open.items():
            if number > last and not stream.done.done():
                stream.done.set_exception(UnsentError("GoAway"))

    def _end(self) -> None:
        self._closed = True
        for stream in self._open.values():
            if not stream.done.done():
                stream.done.set_exception(LostError("Closed"))
        self._wake()

    def _wake(self) -> None:
        self._moved.set()

    def _flush(self) -> None:
        data = self._h2.data_to_send()
        if data and self._transport is not None and not self._transport.is_closing():
            self._transport.write(data)

    # --- the end ---

    def retire(self) -> None:
        """No new request goes out on it; those under way keep their time."""
        self._closed = True
        self._wake()

    def abort(self) -> None:
        if self._transport is not None:
            self._transport.abort()
        self._end()

"""A stand-in for Apple's push service: real HTTP/2 over TLS on a loopback port (``h2``), as
strict as Apple's pages say. It checks each sign-in token with the throwaway key's public half,
each header and size, and keeps what it was sent.

Every key, token and name here is SYNTHETIC.
"""

import asyncio
import base64
import json
import ssl
import threading
import time
from collections import Counter
from collections.abc import Callable, Iterator
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import h2.config
import h2.connection
import h2.events
import h2.exceptions
import h2.settings
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat
from cryptography.x509.oid import NameOID

from snowlight.notify.apns import APP, CARD_TOPIC, Apple, Hosts, Key

KEY_ID, TEAM_ID = "TESTKEY123", "TESTTEAM12"
PRIVATE = ec.generate_private_key(ec.SECP256R1())
P8 = PRIVATE.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()).decode()
APNS_ENV = {"APNS_KEY_ID": KEY_ID, "APNS_KEY_P8": P8, "APNS_TEAM_ID": TEAM_ID}


def key() -> Key:
    found = Key.from_env(APNS_ENV)
    assert found is not None
    return found


@dataclass(frozen=True)
class Asked:
    """One request as it came in."""

    method: str
    path: str
    headers: dict[str, str]
    body: bytes
    connection: int

    @property
    def json(self) -> dict[str, Any]:
        value: dict[str, Any] = json.loads(self.body)
        return value

    @property
    def token(self) -> str:
        return self.path.rsplit("/", 1)[1]


type Reply = tuple[int, dict[str, Any], dict[str, str]]
"""A status, a JSON body and more headers."""


def refuse(status: int, reason: str, **more: Any) -> Reply:
    return status, {"reason": reason, **more}, {}


@dataclass
class FakeApple:
    """What it answers and what it got. ``answer`` may take over a request (``None``: the
    usual answer); ``silent`` requests get no answer at all; ``cut`` closes the connection
    with a GOAWAY before this many answers on it.

    ``script`` is for what Apple does in the middle of many requests: with ``hold`` requests in
    on one connection, none answered yet, it runs with that connection and their numbers."""

    answer: Callable[[Asked], Reply | None] = lambda _asked: None
    silent: Callable[[Asked], bool] = lambda _asked: False
    cut: list[int] = field(default_factory=list)
    hold: int = 0
    script: Callable[["_Line", list[int]], None] | None = None
    streams: int = 1000
    now: Callable[[], float] | None = None
    """The clock the sign-in tokens are held to (``None``: they are not held to a time)."""
    asked: list[Asked] = field(default_factory=list)
    channels: dict[str, bool] = field(default_factory=dict)
    made: int = 0
    connections: int = 0
    most_at_once: int = 0
    faults: list[str] = field(default_factory=list)
    took: set[str] = field(default_factory=set)
    port: int = 0
    folder: Path = field(default_factory=Path)

    @property
    def url(self) -> str:
        return f"https://localhost:{self.port}"

    def apple(self, key_: Key | None = None, **how: Any) -> Apple:
        """The sender's side, pointed at this server."""
        hosts = Hosts(production=self.url, sandbox=f"{self.url}/sandbox", channels=self.url)
        verify = ssl.create_default_context(cafile=str(self.folder / "cert.pem"))
        return Apple(key_ or key(), hosts=hosts, verify=verify, **how)

    def sent_to(self, path: str) -> list[Asked]:
        return [asked for asked in self.asked if asked.path.startswith(path)]

    def alerts(self) -> list[Asked]:
        return [a for a in self.asked if a.headers.get("apns-push-type") == "alert"]

    def starts(self) -> list[Asked]:
        return [a for a in self.sent_to("/3/device/") if a not in self.alerts()]

    def broadcasts(self) -> list[Asked]:
        return self.sent_to("/4/broadcasts/")

    # --- Apple's rules ---

    def reply(self, asked: Asked) -> Reply:
        reply = self.answer(asked)
        if reply is None:
            reply = self._usual(asked)
        if reply[0] == 400 and reply[1].get("reason") not in {"BadDeviceToken"}:
            self.faults.append(f"{asked.path}: {reply[1]}")
        return reply

    def _signed(self, asked: Asked) -> Reply | None:
        text = asked.headers.get("authorization", "")
        if not text.startswith("bearer "):
            return refuse(403, "MissingProviderToken")
        try:
            head, claims, signature = text.removeprefix("bearer ").split(".")
            raw = _unb64(signature)
            der = encode_dss_signature(
                int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")
            )
            PRIVATE.public_key().verify(der, f"{head}.{claims}".encode(), ec.ECDSA(hashes.SHA256()))
            made = json.loads(_unb64(claims))
            assert json.loads(_unb64(head)) == {"alg": "ES256", "kid": KEY_ID}
            assert set(made) == {"iss", "iat"}
            assert made["iss"] == TEAM_ID
        except Exception:
            return refuse(403, "InvalidProviderToken")
        if self.now is not None and abs(self.now() - made["iat"]) > 3600:
            return refuse(403, "ExpiredProviderToken")
        return None

    def _usual(self, asked: Asked) -> Reply:
        wrong = self._signed(asked)
        if wrong is not None:
            return wrong
        path = asked.path.removeprefix("/sandbox")
        if path.startswith("/3/device/"):
            return self._device(asked)
        if path == f"/4/broadcasts/apps/{APP}":
            return self._broadcast(asked)
        if path == f"/1/apps/{APP}/channels":
            return self._channel(asked)
        if path == f"/1/apps/{APP}/all-channels" and asked.method == "GET":
            return 200, {"channels": sorted(self.channels)}, {}
        return refuse(404, "BadPath")

    def _device(self, asked: Asked) -> Reply:  # noqa: PLR0911 - one answer a rule
        head = asked.headers
        topic = {"alert": APP, "liveactivity": CARD_TOPIC}.get(head.get("apns-push-type", ""))
        if asked.method != "POST":
            return refuse(405, "MethodNotAllowed")
        if topic is None:
            return refuse(400, "InvalidPushType")
        if head.get("apns-topic") != topic:
            return refuse(400, "BadTopic")
        if head.get("apns-priority") not in {"5", "10"}:
            return refuse(400, "BadPriority")
        if not head.get("apns-expiration", "").isdigit():
            return refuse(400, "BadExpirationDate")
        if len(head.get("apns-collapse-id", "").encode()) > 64:
            return refuse(400, "BadCollapseId")
        if len(asked.body) > 4096:
            return refuse(413, "PayloadTooLarge")
        aps = asked.json["aps"]
        if topic == CARD_TOPIC:
            if aps["event"] != "start" or not {"title", "body"} <= set(aps["alert"]):
                return refuse(400, "PayloadEmpty")
            if aps["input-push-channel"] not in self.channels:
                self.faults.append("a card starts on a channel that is not there")
        return 200, {}, {"apns-id": "00000000-0000-0000-0000-000000000000"}

    def _broadcast(self, asked: Asked) -> Reply:  # noqa: PLR0911 - one answer a rule
        head = asked.headers
        now = time.time() if self.now is None else self.now()
        if head.get("apns-push-type", "").lower() != "liveactivity":
            return refuse(400, "InvalidPushType")
        if "apns-channel-id" not in head:
            return refuse(400, "MissingChannelId")
        if head["apns-channel-id"] not in self.channels:
            return refuse(400, "ChannelNotRegistered")
        if head.get("apns-priority") not in {"5", "10"}:
            return refuse(400, "BadPriority")
        until = head.get("apns-expiration", "")
        if not until.isdigit() or (self.now and int(until) - now > 8 * 3600):
            return refuse(400, "BadExpirationDate")
        if len(asked.body) > 5120:
            return refuse(413, "PayloadTooLarge")
        if asked.json["aps"]["event"] not in {"update", "end"}:
            return refuse(400, "BadRequestPayload")
        return 200, {}, {}

    def _channel(self, asked: Asked) -> Reply:
        channel = asked.headers.get("apns-channel-id")
        if asked.method == "POST":
            if asked.json != {"message-storage-policy": 1, "push-type": "LiveActivity"}:
                return refuse(400, "BadRequestParams")
            self.made += 1
            name = base64.b64encode(f"channel-{self.made:08}".encode()).decode()
            self.channels[name] = True
            return 201, {}, {"apns-channel-id": name}
        if channel is None:
            return refuse(400, "MissingChannelId")
        if channel not in self.channels:
            return refuse(400, "ChannelNotRegistered")
        if asked.method == "DELETE":
            del self.channels[channel]
            return 204, {}, {}
        return refuse(405, "MethodNotAllowed")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


class _Line(asyncio.Protocol):
    """One connection."""

    def __init__(self, fake: FakeApple) -> None:
        self.fake = fake
        config = h2.config.H2Configuration(client_side=False, header_encoding="utf-8")
        self.h2 = h2.connection.H2Connection(config)
        self.open: dict[int, tuple[dict[str, str], bytearray]] = {}
        self.answered = 0
        self.held: dict[int, Asked] = {}

    def say(self, stream: int, *, data: bool = True) -> None:
        """The usual answer to a held request (``data`` false: its body is still to come)."""
        status, value, more = self.fake.reply(self.held[stream])
        body = json.dumps(value).encode() if value else b""
        head = [(":status", str(status)), *more.items()]
        self.h2.send_headers(stream, head, end_stream=not body)
        if body and data:
            self.h2.send_data(stream, body, end_stream=True)

    def goaway(self, last: int) -> None:
        """GOAWAY as bytes, as ``h2`` sends nothing after its own."""
        self.transport.write(self.h2.data_to_send())
        body = last.to_bytes(4) + (0).to_bytes(4)
        self.transport.write(len(body).to_bytes(3) + bytes([7, 0]) + (0).to_bytes(4) + body)

    def allow(self, streams: int) -> None:
        self.h2.update_settings({h2.settings.SettingCodes.MAX_CONCURRENT_STREAMS: streams})

    def connection_made(self, transport: Any) -> None:
        self.transport = transport
        self.fake.connections += 1
        self.number = self.fake.connections
        self.cut = self.fake.cut.pop(0) if self.fake.cut else None
        # One stream until a good sign-in token has come, as Apple does.
        self.h2.local_settings = h2.settings.Settings(
            client=False,
            initial_values={h2.settings.SettingCodes.MAX_CONCURRENT_STREAMS: 1},
        )
        self.h2.initiate_connection()
        self.transport.write(self.h2.data_to_send())

    def data_received(self, data: bytes) -> None:
        try:
            events = self.h2.receive_data(data)
        except h2.exceptions.ProtocolError as error:
            self.fake.faults.append(type(error).__name__)
            self.transport.write(self.h2.data_to_send())
            self.transport.close()
            return
        for event in events:
            if isinstance(event, h2.events.RequestReceived):
                headers = {str(k): str(v) for k, v in event.headers or ()}
                self.open[event.stream_id or 0] = (headers, bytearray())
                self.fake.most_at_once = max(self.fake.most_at_once, len(self.open))
            elif isinstance(event, h2.events.DataReceived):
                stream = event.stream_id or 0
                self.open[stream][1].extend(event.data or b"")
                self.h2.acknowledge_received_data(event.flow_controlled_length or 0, stream)
            elif isinstance(event, h2.events.StreamReset):
                self.open.pop(event.stream_id or 0, None)
            elif isinstance(event, h2.events.StreamEnded):
                self.finish(event.stream_id or 0)
                if self.transport.is_closing():
                    return
        self.transport.write(self.h2.data_to_send())

    def finish(self, stream: int) -> None:
        headers, body = self.open.pop(stream)
        plain = {name: value for name, value in headers.items() if not name.startswith(":")}
        asked = Asked(headers[":method"], headers[":path"], plain, bytes(body), self.number)
        if self.cut is not None and self.answered >= self.cut:
            self.h2.close_connection(last_stream_id=max(0, stream - 2))
            self.transport.write(self.h2.data_to_send())
            self.transport.close()
            return
        self.fake.asked.append(asked)
        if self.fake.silent(asked):
            return
        if self.fake.script is not None and self.answered:
            self.held[stream] = asked
            if len(self.held) == self.fake.hold:
                script, self.fake.script = self.fake.script, None
                script(self, list(self.held))
            return
        status, value, more = self.fake.reply(asked)
        data = json.dumps(value).encode() if value else b""
        self.h2.send_headers(stream, [(":status", str(status)), *more.items()], end_stream=not data)
        if data:
            self.h2.send_data(stream, data, end_stream=True)
        if self.answered == 0 and status != 403:
            self.h2.update_settings(
                {h2.settings.SettingCodes.MAX_CONCURRENT_STREAMS: self.fake.streams}
            )
        self.answered += 1


def certificate(folder: Path) -> ssl.SSLContext:
    private = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    now = datetime.now(UTC)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(private.public_key())
        .serial_number(1)
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost")]), critical=False)
        .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
        .add_extension(
            x509.SubjectKeyIdentifier.from_public_key(private.public_key()), critical=False
        )
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                key_cert_sign=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                crl_sign=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .sign(private, hashes.SHA256())
    )
    (folder / "cert.pem").write_bytes(cert.public_bytes(Encoding.PEM))
    (folder / "key.pem").write_bytes(
        private.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption())
    )
    context = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
    context.load_cert_chain(folder / "cert.pem", folder / "key.pem")
    context.set_alpn_protocols(["h2"])
    return context


def serve_apple(folder: Path) -> Iterator[FakeApple]:
    """The server, on a thread of its own."""
    fake = FakeApple(folder=folder)
    loop = asyncio.new_event_loop()
    context = certificate(folder)
    lines: list[_Line] = []

    def line() -> _Line:
        lines.append(_Line(fake))
        return lines[-1]

    async def open_() -> asyncio.Server:
        return await loop.create_server(line, "127.0.0.1", 0, ssl=context)

    server = loop.run_until_complete(open_())
    fake.port = server.sockets[0].getsockname()[1]
    thread = threading.Thread(target=loop.run_forever, daemon=True)
    thread.start()

    async def close() -> None:
        server.close()
        for one in lines:
            with suppress(Exception):
                one.transport.abort()
        await asyncio.sleep(0.02)

    try:
        yield fake
    finally:
        asyncio.run_coroutine_threadsafe(close(), loop).result(5)
        loop.call_soon_threadsafe(loop.stop)
        thread.join(5)
        loop.close()


def at_once(asked: list[Asked]) -> Counter[int]:
    """How many requests each connection had."""
    return Counter(one.connection for one in asked)

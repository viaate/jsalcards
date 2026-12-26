"""Apple's push service (APNs): signs in, sends alerts and storm cards, keeps channels.

What Apple's pages say, and what this file holds itself to (docs/notify.md links each page):

* **Sign-in**: a JWT signed with ES256, a new one every half hour. It is dated to the last
  full or half hour, and the same signature comes out each time, so all the runs of that half
  hour show Apple the same token (:data:`TOKEN_EVERY`).
* **One HTTP/2 connection a host** (:mod:`snowlight.notify.wire`), kept for the whole pass. The
  first request on it goes alone: Apple allows one stream until it has seen a good token.
* **Answers**: :func:`read_answer`. A 403 means our key is wrong: nothing more is sent to that
  host, and nobody is deleted for it.
* **A dead connection** (closed, or no answer in time) is replaced by a new one. What Apple did
  not take is sent once more. What it may have taken: an alert on a closed connection is sent
  once more (the same alert takes the place of the first), one that got no answer in time waits
  for the next pass, and the start of a card is never sent again, as it would be a second card.
* After :data:`DEAD` dead connections, :data:`BUSY` answers "later" or :data:`FAULTS` answers
  that our request is wrong, each in a row, the host is left alone for the rest of the pass.

Nothing here logs a token, a name or a key, and the HTTP libraries' own loggers, which write
each address with the phone's token in it, are held to warnings (:func:`quiet_libraries`).
"""

import asyncio
import base64
import json
import logging
import ssl
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from enum import StrEnum
from http import HTTPStatus
from types import TracebackType
from typing import Final, Literal, Self

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.serialization import load_pem_private_key

from snowlight.notify.wire import STREAMS, Line, LostError, Reply, UnsentError

APP: Final = "com.snowlightmap.app"
CARD_TOPIC: Final = f"{APP}.push-type.liveactivity"

TOKEN_EVERY: Final = 30 * 60
"""Seconds between two sign-in tokens (Apple: at least 20 minutes, and none older than 60)."""
DEAD: Final = 3
BUSY: Final = 40
FAULTS: Final = 20
ANSWER_SECONDS: Final = 10.0
ALERT_MOST: Final = 4096
"""Apple's limit for one push to a phone, in bytes."""
BROADCAST_MOST: Final = 5120
STORED_MOST: Final = 8 * 3600
"""Seconds Apple keeps a channel's newest message, at most."""

type Env = Literal["production", "sandbox"]


def quiet_libraries() -> None:
    """The HTTP libraries say each address at INFO, and a phone's token is in it."""
    for name in ("httpx", "httpcore", "hpack", "h2", "asyncio"):
        logging.getLogger(name).setLevel(logging.WARNING)


@dataclass(frozen=True, slots=True)
class Hosts:
    """Where Apple listens (tests name a fake one on this machine)."""

    production: str = "https://api.push.apple.com:443"
    sandbox: str = "https://api.sandbox.push.apple.com:443"
    channels: str = "https://api-manage-broadcast.push.apple.com:2196"


class ApnsKeyError(ValueError):
    """The secrets hold no usable key (the message never says what they hold)."""


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


@dataclass(frozen=True, slots=True)
class Key:
    """The owner's push key from Apple: its id, the team's id and the private half."""

    key_id: str
    team_id: str
    private: ec.EllipticCurvePrivateKey

    @classmethod
    def from_env(cls, env: Mapping[str, str]) -> "Key | None":
        """The key in the three secrets, or ``None`` when one is missing.

        Raises:
            ApnsKeyError: the private half is no P-256 key.
        """
        key_id, team_id, text = (
            env.get(name, "").strip() for name in ("APNS_KEY_ID", "APNS_TEAM_ID", "APNS_KEY_P8")
        )
        if not (key_id and team_id and text):
            return None
        try:
            private = load_pem_private_key(text.replace("\\n", "\n").encode(), password=None)
        except (ValueError, TypeError) as error:
            raise ApnsKeyError("APNS_KEY_P8 is not a private key") from error
        if not isinstance(private, ec.EllipticCurvePrivateKey) or private.curve.name != "secp256r1":
            raise ApnsKeyError("APNS_KEY_P8 is not a P-256 key")
        return cls(key_id, team_id, private)

    def sign(self, now: int) -> str:
        """A sign-in token made at Unix time ``now``."""
        parts = ({"alg": "ES256", "kid": self.key_id}, {"iss": self.team_id, "iat": now})
        signing = ".".join(_b64(json.dumps(p, separators=(",", ":")).encode()) for p in parts)
        how = ec.ECDSA(hashes.SHA256(), deterministic_signing=True)
        r, s = decode_dss_signature(self.private.sign(signing.encode(), how))
        return f"{signing}.{_b64(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"


class Said(StrEnum):
    """What an answer means for us."""

    SENT = "sent"
    GONE = "gone"
    """The phone (or its card token) is no more: delete it."""
    LATER = "later"
    """429, a 5xx or no answer: again at the next pass."""
    UNSURE = "unsure"
    """A card's start that got no answer: it may be on the phone, so it is not sent again."""
    REFUSED = "refused"
    """Another 4xx: our request is at fault, not the phone."""
    WRONG_KEY = "wrong key"
    """403: nothing more goes to this host in this pass."""


GONE_REASONS: Final = frozenset(
    {"BadDeviceToken", "DeviceTokenNotForTopic", "ExpiredToken", "Unregistered"}
)


@dataclass(frozen=True, slots=True)
class Answer:
    said: Said
    reason: str = ""
    """Apple's own word for it (from its fixed list), or ours for no answer."""
    gone_ms: int | None = None
    """With a 410: when Apple knew the token was dead (Unix milliseconds)."""
    channel: str | None = None
    """The new channel's id."""
    body: Mapping[str, object] = field(default_factory=dict)


NO_ANSWER: Final = Answer(Said.LATER, "NoAnswer")
UNSURE: Final = Answer(Said.UNSURE, "NoAnswer")
LEFT_ALONE: Final = Answer(Said.LATER, "LeftAlone")
STOPPED: Final = Answer(Said.WRONG_KEY)
OUR_FAULT: Final = frozenset({400, 404, 405, 413})


def _word(value: object) -> str:
    """A reason as the log may show it: letters only, so an odd answer never writes a line."""
    text = value if isinstance(value, str) else ""
    return text if text.isascii() and text.isalpha() and len(text) <= 40 else ""  # noqa: PLR2004


def read_answer(response: Reply) -> Answer:
    """What one of Apple's answers means."""
    try:
        body = json.loads(response.body) if response.body else {}
    except (ValueError, RecursionError):
        body = {}
    if not isinstance(body, dict):
        body = {}
    status, reason = response.status, _word(body.get("reason"))
    if 200 <= status < 300:  # noqa: PLR2004 - HTTP success
        return Answer(Said.SENT, channel=response.headers.get("apns-channel-id"), body=body)
    if status == HTTPStatus.GONE:
        at = body.get("timestamp")
        return Answer(Said.GONE, reason, gone_ms=at if type(at) is int else None)
    if status == HTTPStatus.BAD_REQUEST and reason in GONE_REASONS:
        return Answer(Said.GONE, reason)
    if status == HTTPStatus.FORBIDDEN:
        return Answer(Said.WRONG_KEY, reason or "Forbidden")
    if status in OUR_FAULT and reason and reason != "IdleTimeout":
        return Answer(Said.REFUSED, reason)
    # 429, a 5xx, and what Apple's pages do not name (another server may have said it)
    return Answer(Said.LATER, reason or f"HTTP{status}")


@dataclass(slots=True)
class _Host:
    """One host's connection."""

    base: str
    line: Line | None = None
    turn: int = 0
    """Which connection it is: whoever saw number N die replaces N, once."""
    dead: int = 0
    busy: int = 0
    faults: dict[str, tuple[str, int]] = field(default_factory=dict)
    """For each kind of push: the last word that said our request is wrong, and how many times
    in a row. A card Apple does not like never stops the alerts."""
    wrong: str = ""
    """The reason of the 403 that stopped it."""
    greeted: bool = False
    """Whether this connection has answered once."""
    first: asyncio.Lock = field(default_factory=asyncio.Lock)

    @property
    def left(self) -> bool:
        return self.dead >= DEAD or self.busy >= BUSY

    def faulty(self, kind: str) -> bool:
        return self.faults.get(kind, ("", 0))[1] >= FAULTS


@dataclass(slots=True)
class Apple:
    """Apple's hosts for one pass. Use it as ``async with Apple(key) as apple``."""

    key: Key
    hosts: Hosts = field(default_factory=Hosts)
    verify: ssl.SSLContext | None = None
    seconds: float = ANSWER_SECONDS
    clock: Callable[[], float] = time.time
    requests: int = 0
    """How many requests were made."""
    connections: int = 0
    taken: int = 0
    """How many Apple took."""
    _token: str = field(init=False, default="", repr=False)
    _signed: int = field(init=False, default=0)
    _open: dict[str, _Host] = field(init=False, default_factory=dict)
    _old: list[Line] = field(init=False, default_factory=list)
    _room: asyncio.Semaphore = field(init=False, default_factory=lambda: asyncio.Semaphore(STREAMS))

    async def __aenter__(self) -> Self:
        quiet_libraries()
        return self

    async def __aexit__(
        self,
        _type: type[BaseException] | None,
        _error: BaseException | None,
        _trace: TracebackType | None,
    ) -> None:
        for line in [*self._old, *(h.line for h in self._open.values() if h.line is not None)]:
            line.abort()

    def wrong_keys(self) -> list[str]:
        """The reasons of the 403s, one a host (empty: the key is good)."""
        return sorted({host.wrong for host in self._open.values() if host.wrong})

    def refuses(self) -> bool:
        """Whether the phones' own host does not take our key."""
        host = self._open.get(self.hosts.production)
        return host is not None and bool(host.wrong)

    def faults(self) -> list[str]:
        """What Apple found wrong with our requests, for each host left alone for it."""
        return sorted(
            {word for h in self._open.values() for word, n in h.faults.values() if n >= FAULTS}
        )

    def left_alone(self, env: Env = "production") -> bool:
        """Whether ``env``'s host takes no more alerts in this pass (a 403, dead, busy, or our
        alerts are wrong)."""
        host = self._open.get(self._base(env))
        return host is not None and (host.left or bool(host.wrong) or host.faulty(APP))

    def _base(self, env: str) -> str:
        return self.hosts.sandbox if env == "sandbox" else self.hosts.production

    def _authorization(self) -> str:
        now = int(self.clock())
        made = now - now % TOKEN_EVERY
        if not self._token or made != self._signed:
            self._token, self._signed = self.key.sign(made), made
        return f"bearer {self._token}"

    async def _line(self, host: _Host) -> Line:
        """The host's connection (a new one: only the first request asks for it at a time)."""
        if host.line is None:
            self.connections += 1
            tls = self.verify = self.verify or ssl.create_default_context()
            tls.set_alpn_protocols(["h2"])
            host.line = await Line.open(host.base, tls, self.seconds)
        return host.line

    def _replace(self, host: _Host, turn: int) -> None:
        """Puts a new connection in the place of number ``turn`` (once, whoever asks first)."""
        if host.turn != turn:
            return
        if host.line is not None:
            host.line.retire()
            self._old.append(host.line)
        host.line, host.greeted = None, False
        host.turn += 1
        host.dead += 1

    async def _ask(
        self,
        base: str,
        call: tuple[str, str],
        headers: Mapping[str, str],
        body: bytes | None,
        *,
        once: bool = False,
    ) -> Answer:
        """One request, and once more if its connection closed (``once``: only if Apple did not
        take it)."""
        host = self._open.setdefault(base, _Host(base))
        async with self._room:
            for _try in range(2):
                try:
                    if not host.greeted:
                        async with host.first:
                            if not host.greeted:
                                return await self._once(host, call, headers, body)
                    return await self._once(host, call, headers, body)
                except UnsentError:
                    continue
                except LostError:
                    if once:
                        return UNSURE
                except TimeoutError:
                    return UNSURE if once else NO_ANSWER
        return NO_ANSWER

    async def _once(
        self, host: _Host, call: tuple[str, str], headers: Mapping[str, str], body: bytes | None
    ) -> Answer:
        """One request."""
        if host.wrong:
            return STOPPED
        kind = headers.get("apns-topic", call[1])
        if host.left or host.faulty(kind):
            return LEFT_ALONE
        turn = host.turn
        self.requests += 1
        sent = {"authorization": self._authorization(), **headers}
        try:
            line = await self._line(host)
            answer = read_answer(await line.ask(*call, sent, body, self.seconds))
        except UnsentError as error:
            if str(error) not in {"NoRoom", "Refused"}:  # those say nothing of the connection
                self._replace(host, turn)
            raise
        except (LostError, TimeoutError):
            self._replace(host, turn)
            raise
        if host.turn == turn:
            host.greeted, host.dead = True, 0
        host.busy = host.busy + 1 if answer.said is Said.LATER else 0
        if answer.said is Said.REFUSED:
            word, count = host.faults.get(kind, ("", 0))
            host.faults[kind] = answer.reason, count + 1 if word == answer.reason else 1
        elif answer.said is not Said.LATER:
            host.faults.pop(kind, None)
        self.taken += answer.said is Said.SENT
        if answer.said is Said.WRONG_KEY:
            host.wrong = answer.reason
        return answer

    async def alert(
        self, token: str, body: bytes, *, env: Env, expiration: int, collapse: str
    ) -> Answer:
        """One alert to one phone."""
        headers = {
            "apns-topic": APP,
            "apns-push-type": "alert",
            "apns-priority": "10",
            "apns-expiration": str(expiration),
            "apns-collapse-id": collapse,
        }
        return await self._device(token, body, env, headers)

    async def start_card(self, token: str, body: bytes, *, expiration: int) -> Answer:
        """Starts a storm card on one phone, by its push-to-start token."""
        headers = {
            "apns-topic": CARD_TOPIC,
            "apns-push-type": "liveactivity",
            "apns-priority": "10",
            "apns-expiration": str(expiration),
        }
        return await self._device(token, body, "production", headers, once=True)

    async def _device(
        self,
        token: str,
        body: bytes,
        env: Env,
        headers: Mapping[str, str],
        *,
        once: bool = False,
    ) -> Answer:
        if len(body) > ALERT_MOST:
            return Answer(Said.REFUSED, "PayloadTooLarge")
        if not token or not set(token) <= set("0123456789abcdefABCDEF"):
            return Answer(Said.GONE, "BadDeviceToken")
        return await self._ask(
            self._base(env), ("POST", f"/3/device/{token}"), headers, body, once=once
        )

    async def broadcast(
        self, channel: str, body: bytes, *, priority: int, expiration: int
    ) -> Answer:
        """Updates or ends the cards of one channel."""
        if len(body) > BROADCAST_MOST:
            return Answer(Said.REFUSED, "PayloadTooLarge")
        headers = {
            "apns-channel-id": channel,
            "apns-push-type": "liveactivity",
            "apns-priority": str(priority),
            "apns-expiration": str(expiration),
        }
        path = f"/4/broadcasts/apps/{APP}"
        return await self._ask(self.hosts.production, ("POST", path), headers, body)

    async def make_channel(self) -> Answer:
        """A new channel that keeps its newest message; its id is the answer's ``channel``."""
        body = b'{"message-storage-policy":1,"push-type":"LiveActivity"}'
        return await self._ask(self.hosts.channels, ("POST", f"/1/apps/{APP}/channels"), {}, body)

    async def drop_channel(self, channel: str) -> Answer:
        """Deletes a channel (one that is not there any more counts as deleted)."""
        path, headers = f"/1/apps/{APP}/channels", {"apns-channel-id": channel}
        answer = await self._ask(self.hosts.channels, ("DELETE", path), headers, None)
        if answer.reason in {"ChannelNotRegistered", "BadChannelId"}:
            return Answer(Said.SENT)
        return answer

    async def channels(self) -> list[str] | None:
        """Every channel of the app (``None``: Apple did not say)."""
        answer = await self._ask(
            self.hosts.channels, ("GET", f"/1/apps/{APP}/all-channels"), {}, None
        )
        found = answer.body.get("channels")
        if answer.said is not Said.SENT or not isinstance(found, list):
            return None
        return [item for item in found if isinstance(item, str)]

"""One polite way to ask a website: one request at a time, a second apart, with our own name."""

from __future__ import annotations

import contextlib
import gzip
import http.client
import json
import socket
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from collections.abc import Mapping
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import IO, Any, Callable

USER_AGENT = "snowlight-pipeline/1.0 (+https://github.com/viaate/jsalcards)"
GAP = 1.2  # seconds between two requests to one host
TIMEOUT = 30  # seconds without a byte
DEADLINE = 120  # seconds for one whole answer
MAX_BYTES = 60_000_000


class SourceError(Exception):
    """A source could not be read. `outcome` is the word the history keeps for it."""

    outcome = "down"


class DownError(SourceError):
    """No answer, a broken answer, or an error on their side."""

    def __init__(self, message: str, wait: int | None = None) -> None:
        super().__init__(message)
        self.wait = wait  # seconds they asked us to wait


class RefusedError(SourceError):
    """They said no (401, 403, a login page). We stop asking for a day or longer."""

    outcome = "refused"


class ChangedError(SourceError):
    """They answered, but not in the form this program knows."""

    outcome = "changed"


class _HttpsOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(  # noqa: PLR0913, PLR0917 - the signature is the library's
        self,
        req: urllib.request.Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: http.client.HTTPMessage,
        newurl: str,
    ) -> urllib.request.Request | None:
        if not newurl.startswith("https://"):
            raise RefusedError(f"sent on to an address that is not https (HTTP {code})")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _context() -> ssl.SSLContext:
    context = ssl.create_default_context()
    # A Python from python.org on a Mac can come without a list of trusted authorities. The
    # system keeps one at this place.
    system = Path("/etc/ssl/cert.pem")
    if not context.cert_store_stats()["x509_ca"] and not context.get_ca_certs() and system.exists():
        context.load_verify_locations(str(system))
    return context


def _seconds(value: str | None, now: float) -> int | None:
    """A Retry-After header, in seconds, at most a day."""
    if not value:
        return None
    if value.strip().isdigit():
        wait = float(value)
    else:
        try:
            wait = parsedate_to_datetime(value).timestamp() - now
        except (TypeError, ValueError):
            return None
    return int(min(max(wait, 0), 86400))


class Web:
    """Asks for addresses. `requests` and `received` count what it did."""

    def __init__(
        self,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._opener = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=_context()), _HttpsOnly()
        )
        self._clock = clock
        self._sleep = sleep
        self._last: dict[str, float] = {}
        self.requests = 0
        self.received = 0

    def _wait(self, host: str) -> None:
        last = self._last.get(host)
        if last is not None:
            left = GAP - (self._clock() - last)
            if left > 0:
                self._sleep(left)

    def get(self, url: str, params: Mapping[str, Any] | None = None) -> bytes:
        if params:
            url += "?" + urllib.parse.urlencode(params)
        if not url.startswith("https://"):
            raise RefusedError("only https addresses are asked")
        host = urllib.parse.urlsplit(url).netloc
        self._wait(host)
        request = urllib.request.Request(
            url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"}
        )
        self.requests += 1
        try:
            with self._opener.open(request, timeout=TIMEOUT) as answer:
                return self._body(answer)
        except urllib.error.HTTPError as error:
            wait = _seconds(error.headers.get("Retry-After"), time.time())
            with contextlib.suppress(OSError):
                error.close()
            if error.code in (401, 403, 451):
                raise RefusedError(f"HTTP {error.code}") from None
            raise DownError(f"HTTP {error.code}", wait) from None
        except (urllib.error.URLError, http.client.HTTPException, socket.timeout, OSError) as error:
            reason = getattr(error, "reason", None) or error
            raise DownError(f"{type(error).__name__}: {reason}"[:200]) from None
        finally:
            self._last[host] = self._clock()

    def _body(self, answer: Any) -> bytes:
        started = self._clock()
        parts = []
        size = 0
        while True:
            part = answer.read(65536)
            if not part:
                break
            parts.append(part)
            size += len(part)
            self.received += len(part)
            if size > MAX_BYTES:
                raise ChangedError("the answer is far bigger than it ever was")
            if self._clock() - started > DEADLINE:
                raise DownError("the answer came too slowly")
        # The library says nothing when the line breaks in the middle, and half a page can look
        # like a whole one.
        told = answer.headers.get("Content-Length") or ""
        if told.isdigit() and size < int(told):
            raise DownError(f"the answer was cut off after {size} of {told} bytes")
        body = b"".join(parts)
        if answer.headers.get("Content-Encoding") == "gzip":
            try:
                body = gzip.decompress(body)
            except (OSError, EOFError, zlib.error):
                raise DownError("the packed answer was cut off") from None
        return body

    def text(self, url: str, params: Mapping[str, Any] | None = None) -> str:
        return self.get(url, params).decode("utf-8", "replace")

    def json(self, url: str, params: Mapping[str, Any] | None = None) -> Any:
        body = self.get(url, params)
        try:
            return json.loads(body)
        except ValueError:
            start = body[:60].decode("utf-8", "replace").strip()
            raise ChangedError(f"not JSON, it starts with {start!r}") from None

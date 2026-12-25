"""The live reader's alerts (S8-E section 4): where each goes depends on the mode.

**Kinds** (:class:`Kind`): ``gate`` (2 refused passes in a row; clears when a pass
publishes, but not while passes go on with the admin statuses' last answer because the API
cannot be read: ``why`` ``overrides``), ``health`` (healthy share under 60% for 3 passes in a
row; clears after 2 passes at 60% or more),
``platform`` (one for each platform: at least 3 and at least half of its polled lists have had
no good read for 60 minutes; clears when fewer are failing for 30 minutes, or for 3 hours
where it opened again within a day), ``source`` (the
daily digest of the lists with no good read for over 24 hours; clears when each list it named
has read well again), ``filled`` (a list only ever seen empty said something, in a form its
adapter does not know yet: a person must read it; clears when it reads well again; the three are
judged in :mod:`snowlight.live.health`), ``breaker`` (the breaker
or the spike hold fired; clears after 2 clean passes), ``edition`` (a mismatch, a blank, an
unreadable deployment, or code ahead of the deploy for 15 minutes; clears when the handshake
is good), ``cold`` (at
least 20 candidate rows and over 25% ``unknown_start`` in a morning window; clears when the
window ends), ``state`` (pull or push failed, the swap lost, overrides-only, the write cap,
packed state over 12 MB), ``chain`` (2 runs in a row exited 1, or a successor dispatch failed
3 times; raised by a workflow step), ``timer`` (no live-ingest run created in 15 minutes),
``stale`` (the watch job in live-ingest.yml), and ``evidence`` (a finished morning-record or
change-log day not kept in both evidence databases 2 days after it ended, or a day the
record's size valve dropped before any database held it; :mod:`snowlight.live.kept`).

**Where they go.**

* ``shadow`` (:class:`ShadowSink`): **no issue is ever opened**, so the owner gets no email.
  Each open and close is recorded in ``v1-shadow/live/alerts.json`` (one commit per change:
  kinds, UTC times, codes, counts, registry ids) and printed as one ``::warning::`` annotation
  (at most :data:`ANNOTATIONS` per process, under the 10-per-step cap; later ones are plain
  lines).
* ``on`` and ``off`` (:class:`IssueSink`): one open issue per kind and prefix, labelled
  ``live-alert`` (created if missing) and found by its body marker
  ``<!-- live-alert:<kind>:<prefix> -->``; at most one comment an hour; closed with
  "recovered at HH:MMZ". While ``state`` or ``stale`` is open, ``gate``, ``health``,
  ``cold`` and ``chain`` add one comment to it instead of opening their own
  (root cause first). ``platform`` and ``source`` (:data:`LASTING`) stay open for days, so
  they always have an issue of their own, each change of them is a comment whenever it comes
  (:mod:`snowlight.live.health` bounds how often) and is kept in ``alerts.json``, which the
  next run goes on from. An issue that could not be opened, or a change of these two that
  could not be told, is tried again an hour later: ``alerts.json`` is written after GitHub
  answered and says which alert is still ``untold``, so the next run tries it too.
  ``alerts.json`` is kept under the prefix the reader writes.

Bodies, titles, comments, annotations and ``alerts.json`` carry kinds, UTC times, counts,
codes, registry ids and the run link with a docs/live.md anchor; **never** listing text, a
school, district or person name, an email, a token, a URL other than the run's, or a
response body (:func:`clean`). An answer's body is never logged.
"""

import json
import logging
import re
import sys
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from functools import cache
from typing import Final, Protocol
from zoneinfo import ZoneInfo

import httpx

from snowlight.live.causes import Cause
from snowlight.live.publishers import Publisher, PublishError
from snowlight.output import JSONValue, dumps_json
from snowlight.sources.stations.registry import DEFAULT_REGISTRY_DIR

LOG: Final = logging.getLogger(__name__)

ALERTS: Final = "live/alerts.json"
LABEL: Final = "live-alert"
ANNOTATIONS: Final = 8
COMMENT_EVERY: Final = timedelta(hours=1)
ROOT_CAUSES: Final = ("state", "stale")
FOLLOWERS: Final = frozenset({"gate", "health", "cold", "chain"})
LASTING: Final = frozenset({"platform", "source"})
"""The alerts that stay open for days and name lists: a comment on another alert's issue would
be lost when that one closes, and what they told last must reach the next run (see the
module)."""
DOCS: Final = "docs/live.md#alerts"
HISTORY: Final = 50
"""Closed alerts kept in ``alerts.json`` (the newest)."""
_SAFE: Final = re.compile(r"[A-Za-z0-9_.:+\-]{0,120}")
"""What a detail key must be (a code)."""
_SOURCE: Final = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)+")
"""A registry id (``gray-kwch``): lowercase words joined by hyphens, never one word."""
_EXITS: Final = re.compile(r"-?\d{1,3}(?:--?\d{1,3}){0,4}")
_ENUMS: Final = {
    "edition": frozenset(
        {"equal", "kept", "different", "none_deployed", "unreadable", "ahead", "blank"}
    ),
    "why": frozenset(
        {
            "lost",
            "write_cap",
            "push",
            "end_push",
            "overrides_only",
            "overrides",
            "size",
            "plan",
            "unreadable",
            "cold",
            "unkept",
            "dropped",
        }
    ),
    "reason": frozenset(Cause),
}
"""The detail keys whose value is one of a fixed set of codes."""
_COUNTS: Final = frozenset(
    {"healthy_permille", "candidates", "unknown_start", "count", "lists", "unread"}
)
_TIME: Final = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ")
_PATTERNS: Final = {
    "exits": _EXITS,
    "since": _TIME,
    "counted": _TIME,
    "digest": re.compile(r"\d{4}-\d\d-\d\d"),
}
_LISTS: Final = {"sources": _SOURCE, "new": _SOURCE, "back": _SOURCE}
"""The detail keys whose value is a list, each item matching its pattern."""


class Kind(StrEnum):
    GATE = "gate"
    HEALTH = "health"
    PLATFORM = "platform"
    """At least half of one platform's polled lists have had no good read for an hour; one
    alert for each platform (its ``subject``)."""
    SOURCE = "source"
    FILLED = "filled"
    """A list only ever seen empty said something its adapter cannot read yet."""
    BREAKER = "breaker"
    EDITION = "edition"
    COLD = "cold"
    STATE = "state"
    CHAIN = "chain"
    TIMER = "timer"
    STALE = "stale"
    EVIDENCE = "evidence"
    """A finished morning day not yet kept in both evidence databases after 2 days, or one
    the size valve dropped before any held it (:mod:`snowlight.live.kept`)."""


type Detail = Mapping[str, int | str | Sequence[str]]


def clean(detail: Detail) -> dict[str, JSONValue]:
    """``detail`` with only the keys an alert may carry, each value checked against its own
    rule: a count (an integer), one of a fixed set of codes, the exits pattern, or a list of
    registry ids. Any other key or value is dropped, so no listing text, name (one word or
    several), URL or body can reach an alert, whatever a caller passes.

    Raises:
        ValueError: a key is not a code.
    """
    found: dict[str, JSONValue] = {}
    for key, value in detail.items():
        if not _SAFE.fullmatch(key):
            raise ValueError("an alert detail key is not a code")
        if key in _COUNTS:
            if isinstance(value, int) and not isinstance(value, bool):
                found[key] = int(value)
        elif key in _ENUMS:
            if isinstance(value, str) and value in _ENUMS[key]:
                found[key] = value
        elif key in _PATTERNS:
            if isinstance(value, str) and _PATTERNS[key].fullmatch(value):
                found[key] = value
        elif key in _LISTS and not isinstance(value, (str, int)):
            found[key] = [str(item) for item in value if _LISTS[key].fullmatch(str(item))]
    return found


@cache
def platform_ids() -> frozenset[str]:
    """The registry's platforms (its files' names): what an alert's subject may be."""
    return frozenset(path.stem for path in DEFAULT_REGISTRY_DIR.glob("*.yaml"))


def key_of(kind: Kind | str, subject: str = "") -> str:
    """An alert's name in the book: its kind, and for ``platform`` which one.

    Raises:
        ValueError: no such kind, a platform alert of no registered platform, or a subject
            for another kind.
    """
    name = Kind(kind)
    if name is Kind.PLATFORM:
        if subject not in platform_ids():
            raise ValueError("a platform alert is of a registered platform")
        return f"{name}:{subject}"
    if subject:
        raise ValueError("only a platform alert has a subject")
    return str(name)


def _when(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


@dataclass(slots=True)
class Open:
    """An alert open now."""

    kind: str
    opened: datetime
    detail: dict[str, JSONValue]
    commented: datetime | None = None
    subject: str = ""
    """Which platform a ``platform`` alert is of."""
    untold: datetime | None = None
    """When the sink last failed to open it or to tell its change (``None``: it is told)."""

    @property
    def key(self) -> str:
        return key_of(self.kind, self.subject)

    @property
    def title(self) -> str:
        return f"{self.kind} {self.subject}".rstrip()

    def entry(self) -> dict[str, JSONValue]:
        """Its kind (and platform) as ``alerts.json`` names it."""
        return {"kind": self.kind, **({"platform": self.subject} if self.subject else {})}


class Sink(Protocol):
    """Where alert changes go."""

    def opened(self, alert: Open, book: "AlertBook") -> None: ...

    def updated(self, alert: Open, book: "AlertBook") -> None: ...

    def closed(self, alert: Open, at: datetime, book: "AlertBook") -> None: ...


@dataclass(slots=True)
class AlertBook:
    """The open alerts of one process and the history it records (see the module)."""

    sink: Sink
    prefix: str
    run_url: str = ""
    open: dict[str, Open] = field(default_factory=dict)
    history: list[dict[str, JSONValue]] = field(default_factory=list)

    def set(
        self,
        kind: Kind | str,
        active: bool,
        now: datetime,
        detail: Detail | None = None,
        *,
        subject: str = "",
    ) -> None:
        """Open ``kind`` (or keep it open, updating its detail) when ``active``, else close
        it when open (a :data:`LASTING` one with the ``detail`` it closes on). ``subject``: the
        platform of a ``platform`` alert. A failing sink is logged by the error's type; the
        book keeps its state, so the next change is tried again, and what the sink marked
        :attr:`Open.untold` is told again once :data:`COMMENT_EVERY` has passed."""
        name = key_of(kind, subject)
        found = self.open.get(name)
        try:
            if active and found is None:
                alert = Open(str(Kind(kind)), now, clean(detail or {}), subject=subject)
                self.open[name] = alert
                self.sink.opened(alert, self)
            elif active and found is not None and found.untold is not None:
                found.detail = clean(detail or {})
                self.retry(found, now)
            elif active and found is not None:
                fresh = clean(detail or {})
                if fresh != found.detail:
                    found.detail = fresh
                    self.sink.updated(found, self)
            elif not active and found is not None:
                del self.open[name]
                if detail and found.kind in LASTING:
                    found.detail = clean(detail)
                self.history.append(
                    {
                        **found.entry(),
                        "opened": _when(found.opened),
                        "closed": _when(now),
                        **found.detail,
                    }
                )
                self.history = self.history[-HISTORY:]
                self.sink.closed(found, now, self)
        except Exception as error:
            LOG.error("alert %s: %s", name, type(error).__name__)

    def retry(self, alert: Open, now: datetime) -> None:
        """Tell ``alert`` again where that failed :data:`COMMENT_EVERY` or more ago (in this
        run or the one before): its issue is opened, or gets the comment it missed."""
        if alert.untold is None or now - alert.untold < COMMENT_EVERY:
            return
        alert.untold = None
        try:
            self.sink.opened(alert, self)
        except Exception as error:
            LOG.error("alert %s: %s", alert.key, type(error).__name__)

    def closed_since(self, name: str, moment: datetime) -> bool:
        """Whether the history has a closing of the alert ``name`` after ``moment``."""
        return any(
            ":".join(str(entry[key]) for key in ("kind", "platform") if key in entry) == name
            and str(entry.get("closed", "")) > _when(moment)  # one form, so text compares
            for entry in self.history
        )

    def document(self, now: datetime) -> dict[str, JSONValue]:
        """``alerts.json``: the open alerts and the recent closed ones (codes only)."""
        return {
            "schema_version": 1,
            "generated_at": _when(now),
            "prefix": self.prefix,
            "open": [
                {
                    **alert.entry(),
                    "opened": _when(alert.opened),
                    **({} if alert.untold is None else {"untold": _when(alert.untold)}),
                    **alert.detail,
                }
                for alert in sorted(self.open.values(), key=lambda item: item.key)
            ],
            "closed": list(self.history),
        }


def annotate(level: str, text: str) -> None:
    """One workflow annotation line (stdout), flushed at once: a pipe buffers stdout, so a
    reader the watcher or a cancel ends would otherwise take its notices with it."""
    sys.stdout.write(f"::{level}::{text}\n")
    sys.stdout.flush()


@dataclass(slots=True)
class ShadowSink:
    """Shadow: ``alerts.json`` under the reader's prefix and one annotation per change, never
    an issue."""

    host: Publisher | None
    clock: Callable[[], datetime] = field(default=lambda: datetime.now(UTC))
    printed: int = 0
    write: bool = True

    def _say(self, text: str) -> None:
        if self.printed < ANNOTATIONS:
            annotate("warning", text)
        else:
            sys.stdout.write(text + "\n")
            sys.stdout.flush()
        self.printed += 1

    def record_change(self, book: AlertBook, what: str) -> None:
        if self.host is None or not self.write:
            return
        now = self.clock()
        if hasattr(self.host, "message"):
            self.host.message = f"live {book.prefix} alerts {what} {_when(now)}"
        try:
            self.host.write({f"{book.prefix}/{ALERTS}": dumps_json(book.document(now))})
        except PublishError as error:
            LOG.error("alerts.json: %s", error)

    def opened(self, alert: Open, book: AlertBook) -> None:
        self._say(f"live alert {alert.title} opened at {_when(alert.opened)} ({book.prefix})")
        self.record_change(book, f"open {alert.kind}")

    def updated(self, alert: Open, book: AlertBook) -> None:
        if alert.kind in LASTING:
            self._say(f"live alert {alert.title} changed ({book.prefix})")
            self.record_change(book, f"update {alert.kind}")

    def closed(self, alert: Open, at: datetime, book: AlertBook) -> None:
        self._say(f"live alert {alert.title} closed at {_when(at)} ({book.prefix})")
        self.record_change(book, f"close {alert.kind}")


def marker(kind: str, prefix: str) -> str:
    return f"<!-- live-alert:{kind}:{prefix} -->"


def _named(alert: Open, key: str) -> list[str]:
    value = alert.detail.get(key)
    return [str(item) for item in value] if isinstance(value, list) else []


def words(alert: Open) -> list[str]:
    """What a :data:`LASTING` alert says, in lines (counts, times, codes and ids only)."""
    detail = alert.detail
    if alert.kind == Kind.PLATFORM:
        shown, unread = _named(alert, "sources"), detail.get("unread")
        since = detail.get("since")
        return [
            f"{unread} of the {detail.get('lists')} polled `{alert.subject}` lists have had no"
            " good read for 60 minutes or more, or have none on record"
            f" (counted at {detail.get('counted')})",
            f"at least half of the platform's lists: since {since}"
            if since
            else "at least half of the platform's lists: no good read on record",
            f"commonest reason: `{detail.get('reason', 'not known')}`",
            f"{len(shown)} of the {unread}: {', '.join(shown)}",
        ]
    new, back = _named(alert, "new"), _named(alert, "back")
    before = [item for item in _named(alert, "sources") if item not in set(new)]
    lines = [
        f"{detail.get('count')} lists have had no good read for over 24 hours, or have none on"
        f" record (digest of {detail.get('digest')})",
        f"NEW since the last digest ({len(new)}): {', '.join(new) or 'none'}",
        f"named before and still not read ({len(before)}): {', '.join(before) or 'none'}",
    ]
    if back:
        lines.append(f"read well again or no longer polled ({len(back)}): {', '.join(back)}")
    return lines


class IssueError(RuntimeError):
    """The issues API answered badly (its status only)."""


@dataclass(slots=True)
class Issues:
    """The repository's issues over ``GITHUB_TOKEN`` (``issues: write``)."""

    client: httpx.Client
    repository: str
    token: str = field(repr=False)
    api: str = "https://api.github.com"

    def _call(self, method: str, path: str, body: object = None) -> httpx.Response:
        try:
            response = self.client.request(
                method,
                f"{self.api}/repos/{self.repository}/{path}",
                headers={
                    "Accept": "application/vnd.github+json",
                    "Authorization": f"Bearer {self.token}",
                    "X-GitHub-Api-Version": "2022-11-28",
                },
                json=body,
                timeout=30.0,
            )
        except httpx.HTTPError as error:
            raise IssueError(
                f"{method} {path.split('?', maxsplit=1)[0]}: {type(error).__name__}"
            ) from error
        if response.status_code >= 400:  # noqa: PLR2004 - an HTTP error
            raise IssueError(
                f"{method} {path.split('?', maxsplit=1)[0]}: HTTP {response.status_code}"
            )
        return response

    def open_issues(self) -> list[dict[str, object]]:
        found = self._call("GET", f"issues?state=open&labels={LABEL}&per_page=100").json()
        return [item for item in found if isinstance(item, dict)] if isinstance(found, list) else []

    def ensure_label(self) -> None:
        try:
            self._call("GET", f"labels/{LABEL}")
        except IssueError:
            self._call("POST", "labels", {"name": LABEL, "color": "b60205"})

    def create(self, title: str, body: str) -> int:
        made = self._call(
            "POST", "issues", {"title": title, "body": body, "labels": [LABEL]}
        ).json()
        number = made.get("number") if isinstance(made, dict) else None
        if not isinstance(number, int):
            raise IssueError("POST issues: no number")
        return number

    def comment(self, number: int, body: str) -> None:
        self._call("POST", f"issues/{number}/comments", {"body": body})

    def close(self, number: int, body: str) -> None:
        self.comment(number, body)
        self._call("PATCH", f"issues/{number}", {"state": "closed", "state_reason": "completed"})


class IssueApi(Protocol):
    def open_issues(self) -> list[dict[str, object]]: ...

    def ensure_label(self) -> None: ...

    def create(self, title: str, body: str) -> int: ...

    def comment(self, number: int, body: str) -> None: ...

    def close(self, number: int, body: str) -> None: ...


@dataclass(slots=True)
class IssueSink:
    """``on`` and ``off``: issues (see the module), plus ``alerts.json`` when a host is given."""

    api: IssueApi
    clock: Callable[[], datetime] = field(default=lambda: datetime.now(UTC))
    record: ShadowSink | None = None

    def _number(self, kind: str, prefix: str) -> int | None:
        tag = marker(kind, prefix)
        for issue in self.api.open_issues():
            body = issue.get("body")
            number = issue.get("number")
            if isinstance(body, str) and tag in body and isinstance(number, int):
                return number
        return None

    def _body(self, alert: Open, book: AlertBook) -> str:
        lines = [f"{marker(alert.key, book.prefix)}", f"live alert `{alert.title}` ({book.prefix})"]
        lines.append(f"opened at {_when(alert.opened)}")
        if alert.kind in LASTING:
            lines.extend(f"- {line}" for line in words(alert))
        else:
            lines.extend(f"- {key}: {value}" for key, value in sorted(alert.detail.items()))
        if book.run_url:
            lines.append(f"run: {book.run_url}")
        lines.append(f"see {DOCS}")
        return "\n".join(lines)

    def _root(self, book: AlertBook) -> int | None:
        for kind in ROOT_CAUSES:
            if kind in book.open:
                number = self._number(kind, book.prefix)
                if number is not None:
                    return number
        return None

    @contextmanager
    def _telling(self, alert: Open, book: AlertBook, what: str) -> Iterator[None]:
        """Tell one change, then keep it in ``alerts.json``: as untold unless GitHub took it,
        so a run that ends before the next try leaves it to its successor."""
        alert.untold = self.clock()
        try:
            yield
            alert.untold = None
        finally:
            if self.record is not None:
                self.record.write = True
                self.record.record_change(book, f"{what} {alert.kind}")

    def opened(self, alert: Open, book: AlertBook) -> None:
        with self._telling(alert, book, "open"):
            self._open(alert, book)

    def _open(self, alert: Open, book: AlertBook) -> None:
        root = self._root(book) if alert.kind in FOLLOWERS else None
        if root is not None:
            self.api.comment(root, f"also `{alert.kind}` since {_when(alert.opened)} (see {DOCS})")
            alert.commented = self.clock()
            return
        self._issue(alert, book)

    def _issue(self, alert: Open, book: AlertBook) -> None:
        """A new issue where the alert has none open (its first, or it was closed by hand).
        Where it has one, a comment for a :data:`LASTING` alert: its change, or what it says
        now where the book was lost or the last closing failed on GitHub."""
        number = self._number(alert.key, book.prefix)
        if number is None:
            self.api.ensure_label()
            self.api.create(f"Live alert: {alert.title} ({book.prefix})", self._body(alert, book))
        elif alert.kind in LASTING:
            said = [f"still open at {_when(self.clock())}", *(f"- {it}" for it in words(alert))]
            self.api.comment(number, "\n".join(said))

    def updated(self, alert: Open, book: AlertBook) -> None:
        if alert.kind in LASTING:
            with self._telling(alert, book, "update"):
                self._issue(alert, book)
            return
        now = self.clock()
        if alert.commented is not None and now - alert.commented < COMMENT_EVERY:
            return
        number = self._number(alert.key, book.prefix)
        if number is None:
            return
        details = ", ".join(f"{key} {value}" for key, value in sorted(alert.detail.items()))
        self.api.comment(number, f"still open at {_when(now)}: {details or 'no counts'}")
        alert.commented = now

    def closed(self, alert: Open, at: datetime, book: AlertBook) -> None:
        if self.record is not None:
            self.record.record_change(book, f"close {alert.kind}")
        number = self._number(alert.key, book.prefix)
        if number is None:
            return
        text = f"recovered at {at.astimezone(UTC).strftime('%H:%MZ')}"
        if alert.kind == Kind.PLATFORM:
            text += f": {alert.detail.get('unread')} of {alert.detail.get('lists')} lists not read"
        elif alert.kind == Kind.SOURCE:
            text += ": every list it named has read well again or is no longer polled"
        elif alert.kind == Kind.FILLED:
            text += (
                ": the list reads well again or is no longer polled; what it held was not read,"
                " and the next filled one opens this again"
            )
        self.api.close(number, text)


# The reader's conditions --------------------------------------------------------------------

MORNING_ZONES: Final = (
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
)
COLD_MIN_ROWS: Final = 20
COLD_SHARE: Final = 0.25
HEALTH_MIN: Final = 0.6
CLEAN_PASSES: Final = 2
HEALTH_PASSES: Final = 3
"""Passes in a row under :data:`HEALTH_MIN` before ``health`` opens: a real reading problem lasts.
(The single-pass dips at :10 and :40 the 48-hour soak saw, 31 of them, were G12b's two windows
counted from different clocks; they are one window since S3.)"""
AHEAD_ALERT: Final = timedelta(minutes=15)
TIMER_LATE: Final = timedelta(minutes=15)


def morning(now: datetime) -> bool:
    """Whether ``now`` is inside the 04:00-09:00 window of any of the four main zones."""
    return any(4 <= now.astimezone(ZoneInfo(zone)).hour < 9 for zone in MORNING_ZONES)  # noqa: PLR2004


@dataclass(slots=True)
class ReaderAlerts:
    """Turns each pass of the reader into alert changes (see the module; ``platform``,
    ``source`` and ``filled`` are :class:`snowlight.live.health.ListHealth`'s)."""

    book: AlertBook
    good_health: int = 0
    bad_health: int = 0
    clean: int = 0
    ahead_since: datetime | None = None

    def after_pass(  # noqa: PLR0913 - one pass's parts
        self,
        now: datetime,
        *,
        published: bool,
        refused_alert: bool,
        share: float | None,
        breaker: bool,
        edition: str,
        ahead: bool,
        resolve_counts: Mapping[str, int],
        admin_reused: bool = False,
    ) -> None:
        book = self.book
        refused = refused_alert and not published
        why = {"why": "overrides"} if admin_reused else {}
        book.set(Kind.GATE, refused or admin_reused, now, {"edition": edition, **why})
        if share is not None:
            if share < HEALTH_MIN:
                self.good_health = 0
                self.bad_health += 1
                if self.bad_health >= HEALTH_PASSES:
                    book.set(Kind.HEALTH, True, now, {"healthy_permille": round(share * 1000)})
            else:
                self.bad_health = 0
                self.good_health += 1
                if self.good_health >= CLEAN_PASSES:
                    book.set(Kind.HEALTH, False, now)
        if breaker:
            self.clean = 0
            book.set(Kind.BREAKER, True, now)
        else:
            self.clean += 1
            if self.clean >= CLEAN_PASSES:
                book.set(Kind.BREAKER, False, now)
        self.edition(now, edition, ahead=ahead)
        kept = int(resolve_counts.get("kept", 0))
        held = int(resolve_counts.get("withheld:unknown_start", 0))
        candidates = kept + held
        # a row dated by the weekday or date its words name is kept, but its posting time is
        # as unknown as before the rule: the alert counts it as it did then
        unknown = held + int(resolve_counts.get("self_dated:unknown_start", 0))
        cold = morning(now) and candidates >= COLD_MIN_ROWS and unknown > COLD_SHARE * candidates
        if cold or not morning(now):
            book.set(Kind.COLD, cold, now, {"candidates": candidates, "unknown_start": unknown})

    def edition(self, now: datetime, state: str, *, ahead: bool, blank: bool = False) -> None:
        """The handshake's verdict (each pass and each 60-s check)."""
        if ahead:
            self.ahead_since = self.ahead_since or now
            if now - self.ahead_since >= AHEAD_ALERT:
                self.book.set(Kind.EDITION, True, now, {"edition": "ahead"})
            return
        self.ahead_since = None
        if state in {"equal", "kept"} and not blank:
            self.book.set(Kind.EDITION, False, now)
        elif state in {"different", "unreadable", "none_deployed"} or blank:
            self.book.set(Kind.EDITION, True, now, {"edition": state})


def timer_late(latest: datetime | None, now: datetime) -> bool:
    """Whether no live-ingest run was created in 15 minutes, by the watches or the timer.

    Not the owner's timer's own health: the reader's watch creates those runs too
    (docs/live.md, "live-ingest without the timer")."""
    return latest is None or now - latest > TIMER_LATE


def latest_ingest_run(
    client: httpx.Client, repository: str, token: str
) -> datetime | None:  # pragma: no cover - GitHub's API
    """When the newest live-ingest run was created (``None`` when it cannot be read)."""
    try:
        response = client.get(
            f"https://api.github.com/repos/{repository}/actions/workflows/live-ingest.yml/runs",
            params={"per_page": "1"},
            headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"},
            timeout=20.0,
        )
        runs = (
            response.json().get("workflow_runs") if response.status_code == httpx.codes.OK else None
        )
        created = runs[0].get("created_at") if isinstance(runs, list) and runs else None
        return (
            None
            if not isinstance(created, str)
            else datetime.fromisoformat(created.replace("Z", "+00:00"))
        )
    except (httpx.HTTPError, ValueError, AttributeError):
        return None


def book_for(  # noqa: PLR0913 - the mode's parts
    mode: str,
    prefix: str,
    *,
    host: Publisher | None,
    issues: IssueApi | None,
    run_url: str = "",
    clock: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> AlertBook:
    """The alert book of a mode: shadow writes ``alerts.json`` and annotations only; on and off
    open issues (when an issues API is given) and keep ``alerts.json`` under ``prefix``."""
    record = ShadowSink(host, clock)
    if mode == "shadow" or issues is None:
        return AlertBook(record, prefix, run_url)
    return AlertBook(IssueSink(issues, clock, record), prefix, run_url)


def _opened(entry: Mapping[str, JSONValue]) -> Open:
    """One open alert of ``alerts.json``.

    Raises:
        ValueError, KeyError, TypeError, AttributeError: it does not read.
    """
    opened = datetime.fromisoformat(str(entry["opened"]).replace("Z", "+00:00"))
    detail = {
        key: value
        for key, value in entry.items()
        if key not in {"kind", "platform", "opened", "untold"}
    }
    alert = Open(
        str(entry["kind"]),
        opened,
        clean(detail),  # type: ignore[arg-type]
        subject=str(entry.get("platform", "")),
    )
    if "untold" in entry:
        alert.untold = datetime.fromisoformat(str(entry["untold"]).replace("Z", "+00:00"))
    return alert


def load_book(book: AlertBook, data: bytes | None) -> None:
    """Take the open alerts and history from a published ``alerts.json`` (a successor goes on
    with them: an alert open when the last run ended stays one alert). An entry this code does
    not know (another version's kind, a platform the registry dropped) is left out alone."""
    if data is None:
        return
    try:
        document = json.loads(data)
        for entry in document.get("open", []):
            try:
                alert = _opened(entry)
                book.open[alert.key] = alert
            except (ValueError, KeyError, TypeError, AttributeError):
                LOG.warning("alerts.json: an open alert does not read; left out")
        book.history = [entry for entry in document.get("closed", []) if isinstance(entry, dict)][
            -HISTORY:
        ]
    except (ValueError, KeyError, TypeError, AttributeError):
        LOG.warning("alerts.json does not read; starting with no open alert")

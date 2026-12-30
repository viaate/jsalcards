"""The live path of the weather class: NWS active alerts as events, and where they reach.

Each actual alert or update with a P-VTEC code of
:data:`~snowlight.predict.situations.CLASS_BY_CODE` (and not only cancelled, upgraded or
expired) becomes one :class:`~snowlight.predict.situations.Event` per VTEC string:

* ``issued``: the alert's ``sent``;
* the span: ``[onset or effective, ends or the VTEC end)``, open-ended when the NWS
  gives neither (a tropical warning "until further notice").

An event reaches the schools of the UGC codes it lists (``geocode.UGC``): the public
forecast zone and the county each school lies in (:class:`UgcIndex`), as the history
path reaches the schools in the zone versions its rows were issued for. When the alert names
heights for where it applies ("above 8,000 feet", :mod:`snowlight.sources.nws.elevation`), the
event keeps them, and the pass counts only the schools of those zones within them
(:func:`snowlight.predict.serve.school_classes`). History has no such lines (the season CSVs
carry no text), so this too is a place the live path is stricter than the training snapshot.

The pass keeps every event it has seen in the last ``memory_hours`` (:class:`Memory`), so
an alert that ended at 2 AM still counts for the 6 AM pass, as it does at the training
snapshot. An event that left the feed before its stated end ends when it was last seen.
An event the NWS cancels or upgrades (a ``CAN`` or ``UPG`` product, for some or all of its
zones) is dropped from the memory for those zones when a pass reads that product, which is not at
once: a message whose type is ``Cancel`` is not in the active feed, so most are read only when
the memory is rebuilt (below). Until then the event is kept as one that left the feed, and a day
it still counts for says it is over (``why.alert_over``,
:func:`snowlight.predict.serve.alerts_over`). A registered test of Dec 22, 2026 changed none of
this; no change here goes without one (docs/predict.md, "The alert is over"). That is about alerts
that end. One moved to a later start before it began is below.

When the memory has a gap (a lost or stale state), the pass rebuilds it from the NWS alert
history (``api.weather.gov/alerts?start=...``): every product issued since, in order, as the
live feed would have shown them (:meth:`Memory.rebuild`).

Beside the events the memory keeps when each one starts or started, zone by zone
(:data:`Starts`): every update of an alert that is under way gives its own time as the start, and
takes the place of the form that gave the true one. The words read it (``why.alert_from``,
:func:`snowlight.predict.serve.alerts_from`), and so does what a pass counts, for one thing: an
alert the office moved to a later start before it began no longer counts from its old one
(:func:`moved_off`). No digest or remembered event does.
"""

import hashlib
import json
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from typing import Final, NamedTuple

import numpy as np
import numpy.typing as npt
import shapely

from snowlight.predict.situations import CLASS_BY_CODE, HEADS_UP_BY_CODE, Event
from snowlight.sources.nws.alerts import ActiveFeed, NwsAlert
from snowlight.sources.nws.elevation import ElevationLimit

ENDING_ACTIONS: Final = frozenset({"CAN", "UPG", "EXP"})
WITHDRAWN_ACTIONS: Final = frozenset({"CAN", "UPG"})
"""Actions that take an event back for the zones they list (expiry is a natural end)."""

type Withdrawal = tuple[str, frozenset[str], datetime]
"""An event's key, the zones a ``CAN`` or ``UPG`` message takes it back for, and when it was
sent."""


@dataclass(frozen=True, slots=True)
class LiveEvent:
    """One VTEC event of one alert, the UGC codes it lists, and its change key."""

    key: str
    """``OFFICE.PH.S.ETN``: the same event through every update."""
    ugcs: frozenset[str]
    event: Event
    action: str
    elevation: ElevationLimit | None = None
    """The heights the alert names for where it applies; ``None``: it names none (every
    school of its zones is reached)."""

    @property
    def change_key(self) -> str:
        """What a change compares: event, action, times, area and heights."""
        end = "" if self.event.end is None else self.event.end.isoformat()
        parts = [
            self.key,
            self.action,
            self.event.start.isoformat(),
            end,
            ",".join(sorted(self.ugcs)),
        ]
        if self.elevation is not None:
            parts.append(json.dumps(self.elevation.as_json()))
        return "|".join(parts)


def live_events(feed: ActiveFeed) -> list[LiveEvent]:
    """The class-making events of the feed (see the module docstring)."""
    found: list[LiveEvent] = []
    for alert in feed.alerts:
        found.extend(_events(alert))
    return found


def live_heads_ups(feed: ActiveFeed) -> list[LiveEvent]:
    """The feed's heads-up events (watches and cold advisories, S7-F spec-f s. 2), read as
    :func:`live_events` reads the class-making ones: for the frozen record, and what a day says of
    a watch (:func:`heads_ups_out`); the parity tests compare them with the history's heads-up
    rows."""
    found: list[LiveEvent] = []
    for alert in feed.alerts:
        found.extend(_events(alert, HEADS_UP_BY_CODE))
    return found


def heads_ups_out(feed: ActiveFeed) -> list[LiveEvent]:
    """The heads-ups (:func:`live_heads_ups`) that stand in the feed itself, for the words alone
    (``why.watch``, :func:`snowlight.predict.serve.watches_on`): nothing remembers them, so one
    that left the feed is gone. The feed may still hold a message once a newer one has taken its
    place or taken the event back, so in each zone an event is what its newest message there says,
    and one that message ends (``CAN``, ``UPG`` or ``EXP``) is not out there."""
    newest: dict[tuple[str, str], datetime] = {}
    for alert in feed.alerts:
        if alert.status != "Actual":
            continue
        for vtec in alert.vtec:
            code = f"{vtec.phenomena}.{vtec.significance}"
            if code in HEADS_UP_BY_CODE:
                key = f"{vtec.office}.{code}.{vtec.etn:04d}"
                for ugc in alert.ugc:
                    newest[key, ugc] = max(newest.get((key, ugc), alert.sent), alert.sent)
    found: list[LiveEvent] = []
    for item in live_heads_ups(feed):
        zones = frozenset(u for u in item.ugcs if newest[item.key, u] <= item.event.issued)
        if zones:
            found.append(replace(item, ugcs=zones))
    return found


def _events(alert: NwsAlert, codes: Mapping[str, object] = CLASS_BY_CODE) -> list[LiveEvent]:
    if alert.status != "Actual" or alert.message_type not in {"Alert", "Update"}:
        return []
    start = alert.onset or alert.effective
    if start is None or not alert.ugc:
        return []
    found: list[LiveEvent] = []
    for vtec in alert.vtec:
        code = f"{vtec.phenomena}.{vtec.significance}"
        if code not in codes or vtec.action in ENDING_ACTIONS:
            continue
        end = alert.ends or vtec.end
        key = f"{vtec.office}.{code}.{vtec.etn:04d}"
        found.append(
            LiveEvent(
                key=key,
                ugcs=frozenset(alert.ugc),
                event=Event(code=code, issued=alert.sent, start=start, end=end),
                action=vtec.action,
                elevation=alert.elevation,
            )
        )
    return found


def withdrawn(
    alerts: Iterable[NwsAlert], codes: Mapping[str, object] = CLASS_BY_CODE
) -> list[Withdrawal]:
    """What the ``CAN`` and ``UPG`` products of ``codes`` take back."""
    found: list[Withdrawal] = []
    for alert in alerts:
        if alert.status != "Actual" or not alert.ugc:
            continue
        for vtec in alert.vtec:
            code = f"{vtec.phenomena}.{vtec.significance}"
            if code in codes and vtec.action in WITHDRAWN_ACTIONS:
                key = f"{vtec.office}.{code}.{vtec.etn:04d}"
                found.append((key, frozenset(alert.ugc), alert.sent))
    return found


def running_out(
    alerts: Iterable[NwsAlert], codes: Mapping[str, object] = CLASS_BY_CODE
) -> list[tuple[str, frozenset[str], datetime]]:
    """The (event key, zones, end) of the events of ``codes`` whose newest message says they are
    about to run out (``EXP``). The NWS sends most of these up to half an hour before the end, in
    the place of the message the feed held, so :func:`live_events` no longer reads the event while
    it is still in force. Only the words read this (``why.alert_over``,
    :func:`snowlight.predict.serve.standing_at`), and the memory of the cold weather advisories
    (:mod:`snowlight.predict.cold_advisories`): no class, alert memory or digest does."""
    found: list[tuple[str, frozenset[str], datetime]] = []
    for alert in alerts:
        if alert.status != "Actual" or alert.message_type not in {"Alert", "Update"}:
            continue
        for vtec in alert.vtec:
            code = f"{vtec.phenomena}.{vtec.significance}"
            end = alert.ends or vtec.end
            if vtec.action == "EXP" and code in codes and end is not None and alert.ugc:
                found.append((f"{vtec.office}.{code}.{vtec.etn:04d}", frozenset(alert.ugc), end))
    return found


def alerts_digest(events: Iterable[LiveEvent]) -> str:
    """A digest of the live events' change keys: it moves when an alert is issued, upgraded,
    extended or cancelled anywhere (the addendum's rerun trigger)."""
    keys = sorted({event.change_key for event in events})
    return hashlib.sha256("\n".join(keys).encode()).hexdigest()


def memory_digest(events: Iterable[LiveEvent], taken: Iterable[Withdrawal]) -> str:
    """What the memory takes from a feed: the events' change keys and what CAN/UPG take back."""
    keys = sorted({event.change_key for event in events})
    gone = sorted({f"{key}|{','.join(sorted(zones))}" for key, zones, _sent in taken})
    return hashlib.sha256("\n".join([*keys, "", *gone]).encode()).hexdigest()


class Start(NamedTuple):
    """When an alert starts or started in one zone (``None``: no message seen told it), when the
    message that last spoke of it there was sent, and when it is over there."""

    at: datetime | None
    told: datetime
    until: datetime | None
    """The end that message states (``None``: it states none) or, once it has left the feed with no
    newer one in its place, when it was sent: the alert was called off there at some time since."""
    since: datetime | None = None
    """When the first message of this stretch of the alert was sent, with every move of a start
    still to come in the one stretch (``None``: ``told``). A start later than this and earlier
    than ``at`` is one the office took back before it came (:func:`moved_off`); an earlier one is
    of a stretch that had begun."""


type Starts = dict[str, dict[str, Start]]
"""When each event starts or started in each of its zones: event key, then UGC code."""

BEGINS_WHEN_SENT: Final = frozenset({"NEW", "EXA", "EXB"})
"""The actions whose message, sent with no later start, is itself the start in the zones it lists
where the alert was not on: a new alert, or one that takes in more zones, also ones it had left
(once from Dec 17 to 24, 2026: off at 3 PM, back at 3 AM). Any other (``CON``, ``EXT``) says one
goes on. Where the alert is on, these say no more than that: one may list zones it has already
(one that week did, all six of its own)."""


def take_starts(
    starts: Starts, events: Iterable[LiveEvent], taken: Iterable[Withdrawal] = ()
) -> None:
    """Take ``events`` and what calls one off (``taken``) into ``starts``, in the order they were
    sent. A message older than the one that last spoke for a zone is passed over: the feed may hold
    it for a day more, one that called the alert off there too.

    A form sent before its start says when the alert starts, and the newest such form is right: the
    office may move a start that is still to come. A form sent once the alert is under way gives its
    own time as the start (all 859 ``CON`` and ``EXT`` messages sent under way from Dec 17 to 24,
    2026, did), so the start known before stays. Where the alert was not on, as far as is known, it
    starts when a form of :data:`BEGINS_WHEN_SENT` is sent; of any other form the start is not
    known, and stays so while the alert is on.

    A stretch of the alert (:attr:`Start.since`) goes on while its start is still to come, wherever
    it is moved. A start still to come given once the alert is on, or was, begins another."""
    messages: list[tuple[datetime, str, frozenset[str], LiveEvent | None]] = [
        *((sent, key, zones, None) for key, zones, sent in taken),
        *((item.event.issued, item.key, item.ugcs, item) for item in events),
    ]
    for told, key, ugcs, item in sorted(messages, key=lambda message: message[0]):
        zones = starts.setdefault(key, {})
        for ugc in ugcs:
            known = zones.get(ugc)
            if known is not None and told < known.told:
                continue
            if item is None:
                zones.pop(ugc, None)
                continue
            start = item.event.start
            off = known is None or (
                known.told < told and known.until is not None and known.until <= told
            )
            at: datetime | None
            if start > told or (off and item.action in BEGINS_WHEN_SENT):
                at = start
            elif off or known is None or known.at is None:
                at = None
            else:
                at = min(known.at, start)
            ahead = known is not None and known.at is not None and known.at > told
            first = told
            if known is not None and (ahead or not (off or start > told)):
                first = known.since or known.told
            zones[ugc] = Start(at, told, item.event.end, None if first == told else first)
        if not zones:
            del starts[key]


def first_starts(events: Iterable[LiveEvent]) -> Starts:
    """The starts that ``events`` alone tell (:func:`take_starts`)."""
    starts: Starts = {}
    take_starts(starts, events)
    return starts


def moved_off(item: LiveEvent, starts: Starts) -> frozenset[str]:
    """The zones of ``item`` whose start the office moved later, in a newer message, before the
    start ``item`` gives had come: the alert was never on there from then. (Where the newer message
    has the same zones as ``item``, it takes its place in the memory, and there is no such zone.)

    A start that had come when the newer message was sent stays, whatever that one gives: the alert
    was on (an update of one under way gives its own time; one put back in force gives its next)."""
    zones = starts.get(item.key, {})
    start = item.event.start
    return frozenset(
        ugc
        for ugc in item.ugcs
        if (known := zones.get(ugc)) is not None
        and known.at is not None
        and item.event.issued < known.told
        and (known.since or known.told) < start < known.at
    )


def starts_json(starts: Starts) -> dict[str, object]:
    """``starts`` for the state store: event key, then ``[at, told, until, zones]`` for each
    start, and its ``since`` where it has one, in the order of the first zone of each."""
    found: dict[str, object] = {}
    for key, zones in sorted(starts.items()):
        rows: dict[Start, list[str]] = defaultdict(list)
        for ugc, start in sorted(zones.items()):
            rows[start].append(ugc)
        found[key] = [
            [
                *(None if when is None else when.isoformat() for when in start[:3]),
                ugcs,
                *(() if start.since is None else (start.since.isoformat(),)),
            ]
            for start, ugcs in rows.items()
        ]
    return found


def starts_from_json(value: Mapping[str, object]) -> Starts:
    """The starts the state store kept. What does not read is left out: the words then say
    nothing of that alert's start, no zone is taken from its forms, and no pass fails for it."""
    found: Starts = {}
    for key, rows in value.items():
        for row in rows if isinstance(rows, list) else ():
            try:
                at, told, until, ugcs, *more = row
                since = more[0] if more else None
                start = Start(
                    None if at is None else datetime.fromisoformat(at),
                    datetime.fromisoformat(told),
                    None if until is None else datetime.fromisoformat(until),
                    None if since is None else datetime.fromisoformat(since),
                )
            except (TypeError, ValueError):
                continue
            if any(when is not None and when.tzinfo is None for when in start):
                continue
            if not isinstance(ugcs, list):
                continue
            found.setdefault(str(key), {}).update(dict.fromkeys(map(str, ugcs), start))
    return found


@dataclass(frozen=True, slots=True)
class Remembered:
    """An event as last seen."""

    event: LiveEvent
    last_seen: datetime


@dataclass(slots=True)
class Memory:
    """The events seen in the last ``hours`` (the pass's private state)."""

    hours: int
    seen: dict[tuple[str, frozenset[str]], Remembered] = field(default_factory=dict)
    unread_heights: int = 0
    """Entries of the kept state whose heights did not read: each is kept as reaching its
    whole zones (as before heights were read), and the pass says how many."""
    starts: Starts = field(default_factory=dict)
    """When each remembered event starts or started, by zone (:func:`take_starts`), for the words
    and for :func:`moved_off`; no event of the memory is ever changed by it."""

    def withdraw(self, taken: Iterable[Withdrawal]) -> None:
        """Drop the zones a cancel or upgrade took back from every remembered entry of its
        event (an entry left with no zone is dropped)."""
        for key, zones, _sent in taken:
            for entry in [item for item in self.seen if item[0] == key]:
                remembered = self.seen.pop(entry)
                left = entry[1] - zones
                if left:
                    event = replace(remembered.event, ugcs=left)
                    self.seen[(key, left)] = Remembered(event, remembered.last_seen)

    def rebuild(self, alerts: Sequence[NwsAlert], now: datetime) -> None:
        """Take in the alert history (every product issued since some moment), in the order it
        was issued: each event as its latest product gave it, less what was later cancelled or
        upgraded. An event already remembered keeps its own entry."""
        for alert in sorted(alerts, key=lambda item: item.sent):
            taken = withdrawn([alert])
            self.withdraw(taken)
            products = _events(alert)
            take_starts(self.starts, products, taken)
            for event in products:
                entry = (event.key, event.ugcs)
                kept = self.seen.get(entry)
                if kept is None or kept.event.event.issued <= event.event.issued:
                    self.seen[entry] = Remembered(event, now)

    def update(
        self,
        events: Sequence[LiveEvent],
        now: datetime,
        taken: Sequence[Withdrawal] = (),
    ) -> list[LiveEvent]:
        """Record ``events`` as seen at ``now`` (after dropping what ``taken`` withdrew) and
        return every event to count: those in the feed, and those remembered (ended when last
        seen, if before their stated end), without the zones whose start was moved off theirs
        before it came (:func:`moved_off`). The memory itself keeps such an event whole."""
        self.withdraw(taken)
        take_starts(self.starts, events, taken)
        current = {(event.key, event.ugcs): event for event in events}
        for key, event in current.items():
            self.seen[key] = Remembered(event, now)
        self._end_starts(events)
        horizon = now - timedelta(hours=self.hours)
        self.seen = {key: item for key, item in self.seen.items() if item.last_seen >= horizon}
        kept_keys = {key for key, _ugcs in self.seen}
        self.starts = {k: zones for k, zones in self.starts.items() if zones and k in kept_keys}
        found = list(current.values())
        for key, item in sorted(
            self.seen.items(), key=lambda pair: (pair[0][0], sorted(pair[0][1]))
        ):
            if key in current:
                continue
            kept = item.event.event
            end = item.last_seen if kept.end is None else min(kept.end, item.last_seen)
            left = item.event.ugcs - moved_off(item.event, self.starts)
            if left:
                found.append(replace(item.event, ugcs=left, event=replace(kept, end=end)))
        return found

    def _end_starts(self, events: Iterable[LiveEvent]) -> None:
        """Note the zones whose last word on an alert is no longer in the feed
        (:attr:`Start.until`). An older message there says nothing: one may outlive a newer."""
        newest: dict[tuple[str, str], datetime] = {}
        for item in events:
            for ugc in item.ugcs:
                told = item.event.issued
                newest[item.key, ugc] = max(told, newest.get((item.key, ugc), told))
        for key, zones in self.starts.items():
            for ugc, known in zones.items():
                if newest.get((key, ugc)) != known.told:
                    zones[ugc] = known._replace(until=known.told)

    def as_json(self) -> list[dict[str, object]]:
        """The memory, for the state store."""
        return [
            {
                "key": item.event.key,
                "ugcs": sorted(item.event.ugcs),
                "code": item.event.event.code,
                "issued": item.event.event.issued.isoformat(),
                "start": item.event.event.start.isoformat(),
                "end": None if item.event.event.end is None else item.event.event.end.isoformat(),
                "action": item.event.action,
                "last_seen": item.last_seen.isoformat(),
                **(
                    {}
                    if item.event.elevation is None
                    else {"elevation": item.event.elevation.as_json()}
                ),
            }
            for _key, item in sorted(
                self.seen.items(), key=lambda pair: (pair[0][0], sorted(pair[0][1]))
            )
        ]

    @classmethod
    def from_json(
        cls,
        hours: int,
        items: Iterable[Mapping[str, object]],
        starts: Mapping[str, object] | None = None,
    ) -> "Memory":
        """The memory the state store kept. An entry whose heights do not read is kept with
        none, so it reaches its whole zones (counted in :attr:`unread_heights`). ``starts``: when
        its events start (:func:`starts_json`); of an event it does not name, what the kept
        entries themselves tell (a state from before the starts were kept).

        Raises:
            ValueError: an entry's times are not ISO 8601.
        """
        memory = cls(hours)
        for item in items:
            end = item.get("end")
            try:
                elevation = ElevationLimit.from_json(item.get("elevation"))
            except ValueError:
                elevation = None
                memory.unread_heights += 1
            event = LiveEvent(
                key=str(item["key"]),
                ugcs=frozenset(str(ugc) for ugc in item["ugcs"]),  # type: ignore[attr-defined]
                event=Event(
                    code=str(item["code"]),
                    issued=datetime.fromisoformat(str(item["issued"])),
                    start=datetime.fromisoformat(str(item["start"])),
                    end=None if end is None else datetime.fromisoformat(str(end)),
                ),
                action=str(item["action"]),
                elevation=elevation,
            )
            memory.seen[(event.key, event.ugcs)] = Remembered(
                event, datetime.fromisoformat(str(item["last_seen"]))
            )
        told = first_starts(kept.event for kept in memory.seen.values())
        memory.starts = told | starts_from_json(starts or {})
        return memory


# --- S7-F: every product as issued, for the states at any moment (rule D2, spec-f s. 3) ------

OUTLOOK_CODES: Final = {**CLASS_BY_CODE, **HEADS_UP_BY_CODE}
"""The codes the outlook's states read: the class-making ones and the heads-ups."""


@dataclass(frozen=True, slots=True)
class Product:
    """One product of one event for some zones, as the feed (or the alert history) gave it: a
    counting one (``withdraws`` false: its span, from its ``sent``) or a ``CAN``/``UPG`` that
    takes the zones back from its ``sent`` on."""

    key: str
    ugcs: frozenset[str]
    code: str
    sent: datetime
    start: datetime | None
    end: datetime | None
    action: str
    withdraws: bool
    last_seen: datetime
    elevation: ElevationLimit | None = None

    @property
    def identity(self) -> tuple[str, frozenset[str], str, str]:
        """What tells two products apart (the same product seen on two polls is one)."""
        return (self.key, self.ugcs, self.sent.isoformat(), self.action)


def products_of(alert: NwsAlert, now: datetime) -> list[Product]:
    """The outlook-code products of one alert, seen at ``now``: each counting VTEC string as
    :func:`live_events` reads it (any :data:`OUTLOOK_CODES` code), and each ``CAN`` or ``UPG``
    string as a withdrawal (``EXP`` is a natural end: its span says it)."""
    if alert.status != "Actual" or not alert.ugc:
        return []
    found: list[Product] = []
    zones = frozenset(alert.ugc)
    for vtec in alert.vtec:
        code = f"{vtec.phenomena}.{vtec.significance}"
        if code not in OUTLOOK_CODES:
            continue
        key = f"{vtec.office}.{code}.{vtec.etn:04d}"
        if vtec.action in WITHDRAWN_ACTIONS:
            found.append(Product(key, zones, code, alert.sent, None, None, vtec.action, True, now))
    for event in _events(alert, OUTLOOK_CODES):
        found.append(
            Product(
                event.key,
                event.ugcs,
                event.event.code,
                event.event.issued,
                event.event.start,
                event.event.end,
                event.action,
                False,
                now,
                event.elevation,
            )
        )
    return found


@dataclass(slots=True)
class ProductLog:
    """Every outlook-code product seen in the last ``hours`` (the pass's private state, beside
    :class:`Memory`, which it leaves as it is): with it a pass rebuilds the class issued and the
    heads-up at any moment it covers (:meth:`events_at`), so a sample hour a pass records a few
    minutes late, or the 05:00 record a pass takes at 05:40, reads exactly what stood then.

    Rule D2 on the live path: a ``CAN`` or ``UPG`` takes its zones back from its own ``sent``,
    never before, once a pass has read it. That is as late as in the live memory: a ``Cancel``
    message is not in the active feed, so the log holds a called-off alert, ended when it was last
    seen, until the product history is read again."""

    hours: int
    products: dict[tuple[str, frozenset[str], str, str], Product] = field(default_factory=dict)

    def take(self, alerts: Iterable[NwsAlert], now: datetime) -> None:
        """Take in the products of ``alerts`` as seen at ``now``, and forget those last seen
        more than ``hours`` before."""
        for alert in alerts:
            for product in products_of(alert, now):
                kept = self.products.get(product.identity)
                if kept is None or kept.last_seen <= now:
                    self.products[product.identity] = product
        horizon = now - timedelta(hours=self.hours)
        self.products = {k: p for k, p in self.products.items() if p.last_seen >= horizon}

    def events_at(self, as_of: datetime) -> list[LiveEvent]:
        """The events that stood at ``as_of`` (class-making and heads-ups): every product sent
        by then, replayed in the order sent as :meth:`Memory.rebuild` replays the alert
        history (withdrawals first within one moment), each event as its newest product by then
        gave it, less the zones withdrawn by then; an event whose product left the feed before
        ``as_of`` ends when it was last seen, as :meth:`Memory.update` ends it."""
        seen: dict[tuple[str, frozenset[str]], Product] = {}
        ordered = sorted(
            (p for p in self.products.values() if p.sent <= as_of),
            key=lambda p: (p.sent, not p.withdraws, p.key, sorted(p.ugcs)),
        )
        for product in ordered:
            if product.withdraws:
                for entry in [item for item in seen if item[0] == product.key]:
                    taken = seen.pop(entry)
                    left = entry[1] - product.ugcs
                    if left:
                        seen[(product.key, left)] = replace(taken, ugcs=left)
                continue
            entry = (product.key, product.ugcs)
            kept = seen.get(entry)
            if kept is None or kept.sent <= product.sent:
                seen[entry] = product
        found: list[LiveEvent] = []
        for (key, ugcs), product in sorted(
            seen.items(), key=lambda pair: (pair[0][0], sorted(pair[0][1]))
        ):
            assert product.start is not None  # noqa: S101 - a counting product has its span
            end = product.end
            if product.last_seen < as_of:
                end = product.last_seen if end is None else min(end, product.last_seen)
            found.append(
                LiveEvent(
                    key=key,
                    ugcs=ugcs,
                    event=Event(
                        code=product.code, issued=product.sent, start=product.start, end=end
                    ),
                    action=product.action,
                    elevation=product.elevation,
                )
            )
        return found

    def as_json(self) -> list[dict[str, object]]:
        """The log, for the state store."""

        def when(moment: datetime | None) -> str | None:
            return None if moment is None else moment.isoformat()

        return [
            {
                "key": p.key,
                "ugcs": sorted(p.ugcs),
                "code": p.code,
                "sent": p.sent.isoformat(),
                "start": when(p.start),
                "end": when(p.end),
                "action": p.action,
                "withdraws": p.withdraws,
                "last_seen": p.last_seen.isoformat(),
                **({} if p.elevation is None else {"elevation": p.elevation.as_json()}),
            }
            for _k, p in sorted(
                self.products.items(),
                key=lambda pair: (pair[0][0], sorted(pair[0][1]), pair[0][2], pair[0][3]),
            )
        ]

    @classmethod
    def from_json(cls, hours: int, items: Iterable[Mapping[str, object]]) -> "ProductLog":
        """The log the state store kept; an entry that does not read is left out (the pass
        then reads that event as not issued, and a sample it would change is skipped only if
        the log is rebuilt: :func:`snowlight.predict.cli.remember`)."""
        log = cls(hours)
        for item in items:
            try:
                start, end = item.get("start"), item.get("end")
                try:
                    elevation = ElevationLimit.from_json(item.get("elevation"))
                except ValueError:
                    elevation = None
                product = Product(
                    key=str(item["key"]),
                    ugcs=frozenset(str(ugc) for ugc in item["ugcs"]),  # type: ignore[attr-defined]
                    code=str(item["code"]),
                    sent=datetime.fromisoformat(str(item["sent"])),
                    start=None if start is None else datetime.fromisoformat(str(start)),
                    end=None if end is None else datetime.fromisoformat(str(end)),
                    action=str(item["action"]),
                    withdraws=bool(item["withdraws"]),
                    last_seen=datetime.fromisoformat(str(item["last_seen"])),
                    elevation=elevation,
                )
            except (KeyError, TypeError, ValueError):
                continue
            if not product.withdraws and product.start is None:
                continue
            log.products[product.identity] = product
        return log


@dataclass(frozen=True, slots=True)
class UgcIndex:
    """The schools each UGC code reaches: its public forecast zone and its county."""

    schools: Mapping[str, npt.NDArray[np.int64]]

    def reached(self, ugcs: Iterable[str]) -> npt.NDArray[np.int64]:
        """The schools of any of ``ugcs``, sorted and unique."""
        parts = [self.schools[ugc] for ugc in ugcs if ugc in self.schools]
        if not parts:
            return np.zeros(0, dtype=np.int64)
        return np.unique(np.concatenate(parts))

    @classmethod
    def build(
        cls,
        lon: npt.NDArray[np.float64],
        lat: npt.NDArray[np.float64],
        areas: Mapping[str, shapely.Geometry],
    ) -> "UgcIndex":
        """Place every school (by position) in the areas (UGC code to polygon) covering it."""
        codes = sorted(areas)
        tree = shapely.STRtree([areas[code] for code in codes])
        school, area = tree.query(shapely.points(lon, lat), predicate="intersects")
        found: dict[str, list[int]] = defaultdict(list)
        for s, a in zip(school.tolist(), area.tolist(), strict=True):
            found[codes[a]].append(s)
        return cls({code: np.array(sorted(items), dtype=np.int64) for code, items in found.items()})

"""The storm morning card (an iPhone Live Activity): what one pass does with one unit.

A **unit** is what one of Apple's channels stands for: a district (``d<id>``), or a school
without one (``s<id>``). :func:`decide` is the whole rule and touches nothing: from the time,
the chance, what the live files say and what is remembered, it says start, update, end or
nothing. :mod:`snowlight.notify.phones` only sends what it says.

Every time is the unit's own clock:

* 9 PM: the chance for tomorrow is kept as ``evening``; after midnight, as ``midnight``.
* from 4:30 AM: a channel, where the chance is :data:`STORM` or more.
* 5:00 to 7:00 AM: cards start, never for a school that has made its call.
* a call shows for 30 minutes, a delay until the new start (4 hours at most).
* 7:30 AM: a school that posted nothing says ``none``, and its card goes 15 minutes later.
* 11:45 AM: whatever still runs ends. Noon: the channel is deleted.

A call stands until the school says something else. One that only leaves the map is not taken
back (docs/notify.md: a school with no row has no status on file, which is not "open").
A card ends for the whole unit at once, so it ends when its last school is done.
"""

import hashlib
import json
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Any, Final, Literal
from zoneinfo import ZoneInfo

STORM: Final = 30
"""A storm morning: this chance of no school, in percent, or more (the lowest alert choice)."""
UNITS_MOST: Final = 5000
OTHERS_MOST: Final = 12

EVENING_FROM: Final = time(21)
MIDNIGHT_UNTIL: Final = time(2)
"""A pass later than this was not "after midnight" any more: the card shows no such number."""
MAKE_FROM: Final = time(4, 30)
START_FROM: Final = time(5)
START_UNTIL: Final = time(7)
NONE_FROM: Final = time(7, 30)
NONE_OFF: Final = time(7, 45)
LAST: Final = time(11, 45)
NOON: Final = time(12)
SHOWN: Final = timedelta(minutes=30)
DELAY_MOST: Final = timedelta(hours=4)
USUAL_START: Final = 8 * 60
"""When a school day starts, for a delay that names only its length (minutes after midnight)."""
USUAL_DELAY: Final = 120
"""A delay that names neither its length nor its start."""
STALE: Final = timedelta(minutes=90)
AGAIN: Final = timedelta(minutes=30)
"""With nothing new, a card is told so this often, so it never reads as out of date."""

CALLS: Final = frozenset({"closed", "remote", "delayed", "early_dismissal", "open"})


@dataclass(frozen=True, slots=True)
class Call:
    """What a school said about the day."""

    call: str
    posted: int | None = None
    shift: int | None = None
    clock: int | None = None

    def same(self, other: "Call | None") -> bool:
        """Whether both say the same thing, whenever it was posted."""
        return other is not None and self.said() == other.said()

    def said(self) -> tuple[str, int | None, int | None]:
        return self.call, self.shift, self.clock


NONE: Final = Call("none")


@dataclass(slots=True)
class Unit:
    """One unit in the ``card`` row."""

    day: date
    channel: str | None = None
    last: str | None = None
    """The hash of what its cards show (``None``: none was started)."""
    ended: bool = False
    evening: int | None = None
    midnight: int | None = None


@dataclass(slots=True)
class Memory:
    """What the ``seen`` row keeps of a unit for the sender alone."""

    calls: dict[str, tuple[Call, int] | None] = field(default_factory=dict)
    """The schools its cards are about: each one's call, and when a pass first saw it."""
    cards: set[str] = field(default_factory=set)
    """The schools a card was started for: only they decide what the cards say and when they
    end."""
    told: str = ""
    """The hash of the calls its cards show."""
    pushed: int = 0
    """When its channel was last sent something (Unix seconds)."""


@dataclass(frozen=True, slots=True)
class View:
    """What the public files say of a unit's day."""

    zone: str
    chance: int | None
    """The chance of no school that day, in percent (``None``: none, or the file is old)."""
    near: int | None = None
    calls: Mapping[str, Call] = field(default_factory=dict)
    """The calls of its schools on that day (a school not in it has none on file)."""
    current: bool = True
    """Whether the live files could be read and are current."""


@dataclass(frozen=True, slots=True)
class Step:
    """What a pass does with a unit's cards."""

    does: Literal["start", "update", "end", "nothing"]
    """``start``: only start (nothing runs yet). An ``update`` may come with starts too."""
    content: dict[str, Any] = field(default_factory=dict)
    loud: bool = False
    """A call or an end: Apple's priority 10, else 5."""
    starts: frozenset[str] = frozenset()
    """The schools a card may start for in this pass."""
    left_out: int = 0
    """The schools that differ and did not fit in ``others``."""


NOTHING: Final = Step("nothing")


def digest(value: object) -> str:
    text = json.dumps(value, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def _at(day: date, clock: time, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, clock, zone)


def _from_midnight(day: date, minutes: int, zone: ZoneInfo) -> datetime:
    """A wall-clock time given in minutes after midnight (right on a clock-change day too)."""
    minutes = min(max(minutes, 0), 24 * 60 - 1)
    return _at(day, time(minutes // 60, minutes % 60), zone)


def day_of(now: datetime, zone: str) -> date | None:
    """The day a unit's memory is about: tomorrow from 9 PM, today until noon, else none."""
    local = now.astimezone(ZoneInfo(zone))
    if local.time() >= EVENING_FROM:
        return local.date() + timedelta(days=1)
    return local.date() if local.time() < NOON else None


def remember(unit: Unit, now: datetime, zone: str, chance: int | None) -> None:
    """Keeps the evening's and the midnight's chance, each once."""
    local = now.astimezone(ZoneInfo(zone))
    before = local.date() < unit.day
    if before and local.time() >= EVENING_FROM and unit.evening is None:
        unit.evening = chance
    elif local.date() == unit.day and local.time() < MIDNIGHT_UNTIL and unit.midnight is None:
        unit.midnight = chance


def channel_due(now: datetime, unit: Unit, view: View) -> bool:
    """Whether a unit needs a channel now: from 4:30 to 7:00 AM on a storm morning."""
    return (
        unit.channel is None
        and not unit.ended
        and may_start(now, unit, view.zone)
        and view.chance is not None
        and view.chance >= STORM
    )


def over(now: datetime, unit: Unit, zone: str) -> bool:
    """Whether a unit's day is done and its channel can go: from noon on."""
    return now >= _at(unit.day, NOON, ZoneInfo(zone))


def take_in(memory: Memory, view: View, now: datetime) -> None:
    """Puts what the files say now over what is remembered of each school."""
    if not view.current:
        return
    for school, before in memory.calls.items():
        call = view.calls.get(school)
        if call is None:
            continue
        if before is not None and call.same(before[0]):
            memory.calls[school] = (call, before[1])
        else:
            memory.calls[school] = (call, int(now.timestamp()))


def may_start(now: datetime, unit: Unit, zone: str) -> bool:
    """Whether it is the time of the morning when channels are made and cards start."""
    local = now.astimezone(ZoneInfo(zone))
    return local.date() == unit.day and MAKE_FROM <= local.time() < START_UNTIL


def ends_at(memory: Memory, unit: Unit, zone: ZoneInfo) -> datetime:
    """When the last of the schools with a card is done."""
    calls = {school: kept for school, kept in memory.calls.items() if school in memory.cards}
    latest = _at(unit.day, NONE_OFF, zone) if not calls else None
    for kept in calls.values():
        if kept is None:
            end = _at(unit.day, NONE_OFF, zone)
        else:
            call, since = kept[0], datetime.fromtimestamp(kept[1], zone)
            end = since + SHOWN
            if call.call == "delayed":
                shift = USUAL_DELAY if call.shift is None else call.shift
                start = USUAL_START + shift if call.clock is None else call.clock
                end = min(max(end, _from_midnight(unit.day, start, zone)), since + DELAY_MOST)
        latest = end if latest is None or end > latest else latest
    last = _at(unit.day, LAST, zone)
    return last if latest is None or latest > last else latest


def _shown(memory: Memory, *, none: bool) -> dict[str, Call | None]:
    """The schools with a card, and those one may still start for."""
    return {
        school: (NONE if none else None) if kept is None else kept[0]
        for school, kept in memory.calls.items()
        if kept is None or school in memory.cards
    }


def _said(call: Call | None) -> tuple[str, int | None, int | None] | None:
    return None if call is None else call.said()


def _common(calls: Iterable[Call | None]) -> Call | None:
    """What most of the schools say; of the same call, the posting time most of them have."""
    known = list(calls)
    if not known:
        return None
    most = max(
        Counter(_said(call) for call in known).items(), key=lambda one: (one[1], str(one[0]))
    )
    same = [call for call in known if _said(call) == most[0]]
    times = Counter(None if call is None else call.posted for call in same)
    posted = max(times.items(), key=lambda one: (one[1], str(one[0])))[0]
    return next(call for call in same if (None if call is None else call.posted) == posted)


def _fields(call: Call | None) -> dict[str, Any]:
    if call is None:
        return {"call": None, "posted": None, "shift": None, "clock": None}
    return {"call": call.call, "posted": call.posted, "shift": call.shift, "clock": call.clock}


def content(
    now: datetime, unit: Unit, view: View, memory: Memory, *, none: bool
) -> tuple[dict[str, Any], int]:
    """The changing part of the card, and how many schools did not fit in ``others``."""
    shown = _shown(memory, none=none)
    common = _common(shown.values())
    # Those that said something first: they are the ones a wrong call would mislead.
    others = [
        {"s": school, **_fields(call)}
        for school, call in sorted(shown.items(), key=lambda one: (one[1] is None, one[0]))
        if _said(call) != _said(common)
    ]
    value = {
        "v": 1,
        "at": int(now.timestamp()),
        "evening": unit.evening,
        "midnight": unit.midnight,
        "now": view.chance,
        "near": view.near,
        **_fields(common),
        "others": others[:OTHERS_MOST],
    }
    return value, max(0, len(others) - OTHERS_MOST)


def calls_hash(value: Mapping[str, Any]) -> str:
    """The hash of a card's calls alone."""
    return digest([value[key] for key in ("call", "shift", "clock", "others")])


def content_hash(value: Mapping[str, Any]) -> str:
    """The hash of everything a card shows but its time."""
    return digest({key: said for key, said in value.items() if key != "at"})


def decide(now: datetime, unit: Unit, view: View, memory: Memory) -> Step:
    """What this pass does with a unit's cards (:func:`take_in` has been run)."""
    zone = ZoneInfo(view.zone)
    local = now.astimezone(zone)
    if unit.ended or unit.channel is None or local.date() < unit.day:
        return NOTHING
    clock = local.time() if local.date() == unit.day else time.max
    runs = unit.last is not None
    # "Nothing posted" is only said by a pass that could look.
    value, left_out = content(now, unit, view, memory, none=clock >= NONE_FROM and view.current)
    if runs and now >= ends_at(memory, unit, zone):
        return Step("end", value, loud=True)
    starts: frozenset[str] = frozenset()
    if (
        START_FROM <= clock < START_UNTIL
        and view.current
        and view.chance is not None
        and view.chance >= STORM
    ):
        starts = frozenset(school for school, kept in memory.calls.items() if kept is None)
    if not runs:
        return Step("start", value, starts=starts) if starts else NOTHING
    called = calls_hash(value) != memory.told
    quiet = int(now.timestamp()) - memory.pushed >= AGAIN.total_seconds()
    if content_hash(value) != unit.last or quiet:
        return Step("update", value, loud=called, starts=starts, left_out=left_out)
    return Step("nothing", value, starts=starts)


# --- what Apple gets --------------------------------------------------------------------


def start_body(  # noqa: PLR0913 - the parts of one start
    now: datetime, unit: Unit, value: Mapping[str, Any], *, school: str, name: str, zone: str
) -> dict[str, Any]:
    """The push that starts a card on one phone."""
    said = f"Storm morning. {value['now']}% chance of no school."
    return {
        "aps": {
            "timestamp": int(now.timestamp()),
            "event": "start",
            "attributes-type": "StormMorning",
            "attributes": {
                "school": school,
                "name": name,
                "day": unit.day.isoformat(),
                "zone": zone,
            },
            "content-state": dict(value),
            "input-push-channel": unit.channel,
            "stale-date": int((now + STALE).timestamp()),
            "alert": {"title": name, "body": said},
        }
    }


def change_body(now: datetime, step: Step) -> dict[str, Any]:
    """The push that updates or ends a channel's cards. An end takes the card off at once."""
    aps: dict[str, Any] = {
        "timestamp": int(now.timestamp()),
        "event": step.does,
        "content-state": step.content,
    }
    if step.does == "end":
        aps["dismissal-date"] = int(now.timestamp())
    else:
        aps["stale-date"] = int((now + STALE).timestamp())
    return {"aps": aps}


def start_expires(now: datetime, unit: Unit, zone: str) -> int:
    """A phone that is off gets no card half an hour later, nor once the starts are over: by
    then its school may have posted, and a card never starts after that."""
    unix = int(now.timestamp())
    last = int(_at(unit.day, START_UNTIL, ZoneInfo(zone)).timestamp())
    return max(unix + 60, min(unix + 1800, last))


def change_expires(now: datetime, unit: Unit, zone: str, most: int) -> int:
    """Apple keeps the newest change for phones that were off until noon (8 hours at most)."""
    noon = int(_at(unit.day, NOON, ZoneInfo(zone)).timestamp())
    unix = int(now.timestamp())
    return min(max(unix + 60, noon), unix + most)


# --- the ``card`` row --------------------------------------------------------------------


def pack(units: Mapping[str, Unit]) -> str:
    """The row as the contract has it (docs/notify.md, "iPhones")."""
    value = {
        "v": 1,
        "day": {name: unit.day.isoformat() for name, unit in sorted(units.items())},
        "units": {
            name: {
                "channel": unit.channel,
                "last": unit.last,
                "ended": unit.ended,
                "evening": unit.evening,
                "midnight": unit.midnight,
            }
            for name, unit in sorted(units.items())
        },
    }
    return json.dumps(value, separators=(",", ":"))


def _number(value: object) -> int | None:
    return value if type(value) is int else None


def unpack(text: str | None) -> dict[str, Unit]:
    """The row read back; an entry that does not read is left out (the daily sweep deletes
    its channel)."""
    try:
        value = json.loads(text or "")
        days, units = value["day"], value["units"]
        items = list(units.items())
    except (ValueError, KeyError, TypeError, AttributeError):
        return {}
    found: dict[str, Unit] = {}
    for name, entry in items:
        try:
            channel, last = entry.get("channel"), entry.get("last")
            found[name] = Unit(
                day=date.fromisoformat(days[name]),
                channel=channel if isinstance(channel, str) and channel else None,
                last=last if isinstance(last, str) else None,
                ended=entry.get("ended") is True,
                evening=_number(entry.get("evening")),
                midnight=_number(entry.get("midnight")),
            )
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return found

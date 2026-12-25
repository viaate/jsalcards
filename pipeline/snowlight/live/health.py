"""How the polled lists read, across runs: the ``platform`` alert, the daily ``source`` digest
and the ``filled`` alert (:mod:`snowlight.live.alerts` says where alerts go).

All are judged from what the private state keeps of each list, which a handover carries over:
the ledger's ``last_good_at`` and ``last_outcome`` and the cause of the last read in
``cadence.json``. A run's own memory only delays a change, never makes one. (From Dec 17 to 22
2026 a template change left 46 of one platform's 47 lists unread. The digest of the time counted
error hours in one run's memory, so a run that began after 12:00 UTC never reached its 3 hours,
and the next run, whose memory was empty, closed the issue as recovered.)

**Failing** is a polled list whose last try was not a good read (an error, a stale list, a
partial or late read, a wait or a block). A list that is merely not due, such as in calm hours or
after a time with no run, is not failing: its last read was good. A retired list is not polled,
so it is never counted.

**``platform``** (:meth:`ListHealth.after_pass`), one alert for each platform. It opens when at
least :data:`AT_LEAST` and at least half of the platform's polled lists are failing with no good
read for :data:`UNREAD_AFTER`, blocks and errors alike. It closes when fewer than that are
failing. Either must have held at every pass of this run for :data:`SETTLED`, in which every
list is due at least once: so a run's first passes change nothing, and one failed read after a
time with no run opens nothing. A platform that refuses for good (the 401 and 403 answers of one
platform's lists since Dec 1 2026) so opens one alert, which stays open with its number for as
long as the platform refuses. A changed number is told only when it moved by a tenth of the lists
(3 at least) and is still enough to open, at most hourly on the first day and daily after it.
An alert that opened within :data:`FIRST_DAY` of the same platform's last closing closes only
after :data:`SETTLED_AGAIN`: a platform that hovers at half, or whose one host goes up and down,
so opens two issues and not one each time.

**The network.** While fewer than :data:`~snowlight.live.alerts.HEALTH_MIN` of the lists of the
other platforms read well at their last try, the runner's own network is the likely cause: the
``health`` alert says so, no platform is judged and the time before a change starts again.

**``source``** (:meth:`ListHealth.digest`), once a day at the first pass after
:data:`DIGEST_HOUR` UTC at which the run has settled: the lists failing with no good read for
:data:`DIGEST_AFTER`. Once named, a list leaves only by a good read (or by retirement), and the
issue closes when none is left. The names new since the last digest stand first. A list of a
platform whose alert is open is not added: that alert speaks for it. A day on which nothing
changed says nothing.

**``filled``** (:meth:`ListHealth.filled`), at the pass itself: the lists only ever seen empty
that said something for the first time, in a form their adapter does not know yet
(:data:`~snowlight.live.causes.Cause.FIRST_FILLED`). Nothing lights by such a list, and a person
has to read it while it is up, to add the form of its rows. The other two are too slow for that:
one list is no platform's half, and it may be cleared before it has gone unread for a day. A list
stays named until it reads well again (the document of the evening before is an error of another
kind after midnight, and the storm is not over), so a storm opens one issue for each time the list
fills.

What could not be told on GitHub is tried again after an hour, at any pass
(:meth:`~snowlight.live.alerts.AlertBook.retry`), and a digest made before that was told still
counts the names of the untold one as new.
"""

import logging
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Final

from snowlight.live.alerts import HEALTH_MIN, AlertBook, Kind, Open
from snowlight.live.cadence import SourceClock
from snowlight.live.causes import Cause
from snowlight.live.ledger import GOOD, Outcome, SourceState
from snowlight.live.reads import due_sources
from snowlight.sources.stations.registry import Registry

LOG: Final = logging.getLogger(__name__)

AT_LEAST: Final = 3
"""The fewest lists of one platform that open its alert."""
UNREAD_AFTER: Final = timedelta(minutes=60)
SETTLED: Final = timedelta(minutes=30)
"""How long a change must hold in this run: the longest interval of any list
(:data:`~snowlight.live.cadence.CALM_FLOOR`), so each list was tried in it."""
SETTLED_AGAIN: Final = timedelta(hours=3)
"""The same for closing an alert that opened again within a day. A run lasts 5 h 20 min, so this
fits in the run in which the lists read again, or else in the next."""
SHOWN: Final = 10
"""How many lists a platform alert names."""
FIRST_DAY: Final = timedelta(hours=24)
DIGEST_HOUR: Final = 15
"""The UTC hour from which the day's digest is made (after the morning windows)."""
DIGEST_AFTER: Final = timedelta(hours=24)


@dataclass(frozen=True, slots=True)
class ListRead:
    """What the state keeps of one polled list's reads."""

    source_id: str
    platform: str
    good: bool | None
    """Whether its last try was a good read; ``None``: never tried."""
    last_good_at: datetime | None = None
    cause: str | None = None

    def unread(self, now: datetime, after: timedelta) -> bool:
        """Whether it is failing, with no good read for ``after``."""
        return self.good is False and (
            self.last_good_at is None or now - self.last_good_at >= after
        )


def polled_lists(
    registry: Registry, states: Iterable[SourceState], clocks: Mapping[str, SourceClock]
) -> list[ListRead]:
    """Every list the passes read, with its last try and last good read."""
    kept = {state.source_id: state for state in states}
    found = []
    for source_id in sorted(due_sources(registry)):
        platform = registry.stations[source_id].platform
        state, clock = kept.get(source_id), clocks.get(source_id)
        if state is None:
            found.append(ListRead(source_id, platform, None))
            continue
        good = state.last_outcome in GOOD
        cause = clock.cause if clock is not None else None
        if state.last_outcome is Outcome.PARTIAL:
            cause = Cause.PARTIAL  # the ledger's own judgment of a body that read
        found.append(ListRead(source_id, platform, good, state.last_good_at, cause))
    return found


def enough(lists: int) -> int:
    """How many of a platform's ``lists`` open its alert: half, and :data:`AT_LEAST`."""
    return max(AT_LEAST, (lists + 1) // 2)


def _utc(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _network_up(lists: Iterable[ListRead]) -> bool:
    """Whether at least :data:`HEALTH_MIN` of the tried ``lists`` read well (or none was
    tried)."""
    tried = [item.good for item in lists if item.good is not None]
    return not tried or sum(tried) >= HEALTH_MIN * len(tried)


def _ids(alert: Open | None, key: str) -> set[str]:
    """The registry ids an alert's detail keeps under ``key``."""
    kept = None if alert is None else alert.detail.get(key)
    return {str(item) for item in kept} if isinstance(kept, list) else set()


def _count(now: datetime, lists: Sequence[ListRead]) -> dict[str, int | str | list[str]]:
    """A platform alert's detail."""
    unread = [item for item in lists if item.unread(now, UNREAD_AFTER)]
    detail: dict[str, int | str | list[str]] = {
        "lists": len(lists),
        "unread": len(unread),
        "counted": _utc(now),
        "sources": [item.source_id for item in unread[:SHOWN]],
    }
    causes = Counter(item.cause for item in unread if item.cause is not None)
    if causes:
        detail["reason"] = min(causes, key=lambda cause: (-causes[cause], cause))
    if len(unread) >= enough(len(lists)):
        never = datetime.min.replace(tzinfo=UTC)
        stopped = sorted(item.last_good_at or never for item in unread)[enough(len(lists)) - 1]
        if stopped != never:
            detail["since"] = _utc(stopped)
    return detail


@dataclass(slots=True)
class ListHealth:
    """Turns the polled lists' state after each pass into the three alerts (see the module)."""

    book: AlertBook
    failing: dict[str, datetime] = field(default_factory=dict)
    """The platforms with enough lists failing, each since the pass of this run from which
    that held at every pass."""
    reading: dict[str, datetime] = field(default_factory=dict)
    """The platforms with too few, the same way."""
    up_since: datetime | None = None
    """The pass of this run from which the network was up at every pass."""
    digest_day: str | None = None

    def after_pass(self, now: datetime, lists: Sequence[ListRead]) -> None:
        """Judge every platform at ``now``, then the day's digest when it is due, then the lists
        that fill for the first time, then tell again what GitHub did not take."""
        self._judge(now, lists)
        self.filled(now, lists)
        for alert in list(self.book.open.values()):
            self.book.retry(alert, now)

    def _judge(self, now: datetime, lists: Sequence[ListRead]) -> None:
        groups: dict[str, list[ListRead]] = {
            alert.subject: [] for alert in self.book.open.values() if alert.subject
        }
        for item in lists:
            groups.setdefault(item.platform, []).append(item)
        for platform, group in sorted(groups.items()):
            if _network_up(item for item in lists if item.platform != platform):
                self._platform(now, platform, group)
            else:
                self.failing.pop(platform, None)
                self.reading.pop(platform, None)
        if not _network_up(lists):
            self.up_since = None
            return
        self.up_since = self.up_since or now
        if now - self.up_since >= SETTLED:
            self.digest(now, lists)

    def _platform(self, now: datetime, platform: str, group: Sequence[ListRead]) -> None:
        enough_failing = sum(item.good is False for item in group) >= enough(len(group))
        # a list never tried is no proof of either: it holds an open alert open
        too_few = sum(item.good is not True for item in group) < enough(len(group))
        for held, holds in ((self.failing, enough_failing), (self.reading, too_few)):
            if holds:
                held.setdefault(platform, now)
            else:
                held.pop(platform, None)
        name = f"{Kind.PLATFORM}:{platform}"
        found = self.book.open.get(name)
        detail = _count(now, group)
        unread = int(str(detail["unread"]))
        if found is None:
            since = self.failing.get(platform)
            if since is not None and now - since >= SETTLED and unread >= enough(len(group)):
                self.book.set(Kind.PLATFORM, True, now, detail, subject=platform)
            return
        since = self.reading.get(platform)
        again = self.book.closed_since(name, found.opened - FIRST_DAY)
        if since is not None and now - since >= (SETTLED_AGAIN if again else SETTLED):
            self.book.set(Kind.PLATFORM, False, now, detail, subject=platform)
            return
        told, counted = found.detail.get("unread"), found.detail.get("counted")
        moved = not isinstance(told, int) or abs(unread - told) >= max(AT_LEAST, len(group) // 10)
        every = timedelta(hours=1) if now - found.opened < FIRST_DAY else FIRST_DAY
        due = not isinstance(counted, str) or now - datetime.fromisoformat(counted) >= every
        if moved and due and unread >= enough(len(group)):  # not while it falls to its end
            self.book.set(Kind.PLATFORM, True, now, detail, subject=platform)

    def filled(self, now: datetime, lists: Sequence[ListRead]) -> None:
        """The ``filled`` alert: the lists that said something for the first time, each until
        it reads well again."""
        before = _ids(self.book.open.get(Kind.FILLED), "sources")
        named = sorted(
            item.source_id
            for item in lists
            if item.good is not True
            and (item.source_id in before or item.cause == Cause.FIRST_FILLED)
        )
        self.book.set(Kind.FILLED, bool(named), now, {"sources": named})

    def digest(self, now: datetime, lists: Sequence[ListRead]) -> None:
        """The day's ``source`` digest, once a UTC day from :data:`DIGEST_HOUR`."""
        moment = now.astimezone(UTC)
        day = moment.date().isoformat()
        found = self.book.open.get(Kind.SOURCE)
        if moment.hour < DIGEST_HOUR or self.digest_day == day:
            return
        self.digest_day = day
        if found is not None and found.detail.get("digest") == day:
            return  # the run before made it
        before = _ids(found, "sources")
        untold = found is not None and found.untold is not None
        if untold:  # the names as the last digest that was told left them
            before = (before - _ids(found, "new")) | _ids(found, "back")
        named = {
            item.source_id
            for item in lists
            if (item.source_id in before and item.good is None)  # a ledger begun again
            or (
                item.unread(now, DIGEST_AFTER)
                and (
                    item.source_id in before
                    or f"{Kind.PLATFORM}:{item.platform}" not in self.book.open
                )
            )
        }
        detail: dict[str, int | str | list[str]] = {
            "sources": sorted(named),
            "new": sorted(named - before),
            "back": sorted(before - named),
            "count": len(named),
            "digest": day,
        }
        if found is not None and named == before and not untold:
            return  # nothing new to say
        self.book.set(Kind.SOURCE, bool(named), now, detail)


__all__ = ["ListHealth", "ListRead", "enough", "polled_lists"]

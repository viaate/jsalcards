"""Whether a cold weather advisory is out for a district's day (docs/predict.md, "A very cold
morning with no warning"): the one question the rule of :mod:`snowlight.predict.cold_morning` asks
of the feed besides the classes.

An advisory counts for a day as an alert counts for its class: in effect in the hours that count
for the day (6 PM the evening before to 9 AM, local time), over at least half the district's
schools. A school under a cold warning counts with the advisory's, as every class counts a
stronger one: a district that the two share out, neither over half of it, has an advisory day. One
that the warning reaches by itself has a cold warning day.

An advisory makes no class, so the alert memory (:mod:`snowlight.predict.alerts_live`) does not
hold it. This one does, by zone (:class:`Advisories`), as one that runs to 8 AM leaves the feed at
8 while the morning it was out for goes on.

What left the feed counts on only where it was really out for the morning:

* it reached the end it stated, or its office's message that it is about to run out;
* or it was under way when last seen, from 5 AM of the day itself: schools had decided by it.

Any other one that is gone before its stated end was taken back, whatever took it (a cancel, an
update that left the zone out, a message nobody saw), and it counts for nothing, as one that
cannot be read does. An office's update of one under way gives its own time as the start, so the
first known start is kept."""

import math
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, time, timedelta
from typing import TYPE_CHECKING, Final
from zoneinfo import ZoneInfo

import numpy as np

from snowlight.predict.alerts_live import LiveEvent, UgcIndex
from snowlight.predict.serve import RunningOut, ServeModel, reached_by
from snowlight.predict.situations import (
    HEADS_UP_BY_CODE,
    Event,
    HeadsUp,
    WeatherClass,
    Window,
    counts,
    in_effect,
)
from snowlight.sources.nws.elevation import ElevationLimit

if TYPE_CHECKING:
    import numpy.typing as npt

CODES: Final = {
    code: kind for code, kind in HEADS_UP_BY_CODE.items() if kind is HeadsUp.COLD_WEATHER_ADVISORY
}
"""The advisory's codes, the wind chill advisory of the years before October 2024 with it."""


@dataclass(frozen=True, slots=True)
class Kept:
    """One advisory in one zone, as last seen."""

    code: str
    issued: datetime
    start: datetime
    end: datetime | None
    seen: datetime
    """When this memory first saw it there."""
    last: datetime
    """When the feed last held it there."""
    gone: bool = False
    """It left the feed before the end it stated."""
    elevation: ElevationLimit | None = None


@dataclass(slots=True)
class Advisories:
    """The cold weather advisories of the last ``hours``, by event and zone."""

    hours: int
    kept: dict[tuple[str, str], Kept]

    def take(
        self, out: Iterable[LiveEvent], ending: RunningOut, now: datetime, gap: timedelta
    ) -> None:
        """Take the feed in: ``out``, the heads-ups that stand in it
        (:func:`~snowlight.predict.alerts_live.heads_ups_out`), and ``ending``, those whose newest
        message says that they are about to run out. An advisory that is gone reached its end where
        that has passed and it was last seen no longer than ``gap`` before."""
        there: set[tuple[str, str]] = set()
        for item in out:
            event = item.event
            if event.code not in CODES:
                continue
            for ugc in item.ugcs:
                key = item.key, ugc
                before = self.kept.get(key)
                on = before is not None and not before.gone
                start = event.start
                if before is not None and on and before.start <= now:
                    start = min(before.start, start)
                self.kept[key] = Kept(
                    event.code, event.issued, start, event.end,
                    before.seen if before is not None and on else now, now, False, item.elevation,
                )  # fmt: skip
                there.add(key)
        for name, zones, end in ending:
            for ugc in zones:
                key = name, ugc
                before = self.kept.get(key)
                if before is not None and not before.gone and key not in there:
                    self.kept[key] = replace(before, end=end, last=now)
                    there.add(key)
        horizon = now - timedelta(hours=self.hours)
        for key, item_kept in list(self.kept.items()):
            if item_kept.last < horizon:
                del self.kept[key]
            elif key not in there and not item_kept.gone:
                end_at = item_kept.end
                reached = end_at is not None and end_at <= now and end_at - item_kept.last <= gap
                if not reached:
                    self.kept[key] = replace(item_kept, gone=True)

    def events(self) -> list[tuple[LiveEvent, Kept]]:
        """Each advisory once for all the zones where it is the same, with what is kept of it."""
        zones: dict[tuple[str, Kept], list[str]] = defaultdict(list)
        for (name, ugc), item in self.kept.items():
            zones[name, item].append(ugc)
        return [
            (
                LiveEvent(
                    key=name,
                    ugcs=frozenset(ugcs),
                    event=Event(code=item.code, issued=item.issued, start=item.start, end=item.end),
                    action="",
                    elevation=item.elevation,
                ),
                item,
            )
            for (name, item), ugcs in zones.items()
        ]

    def as_json(self) -> list[dict[str, object]]:
        """The memory for the private state."""
        found: list[dict[str, object]] = [
            {
                "key": event.key,
                "ugcs": sorted(event.ugcs),
                "code": item.code,
                "issued": item.issued.isoformat(),
                "start": item.start.isoformat(),
                "end": None if item.end is None else item.end.isoformat(),
                "seen": item.seen.isoformat(),
                "last": item.last.isoformat(),
                **({"gone": True} if item.gone else {}),
                **({} if item.elevation is None else {"elevation": item.elevation.as_json()}),
            }
            for event, item in self.events()
        ]
        return sorted(found, key=lambda row: (str(row["key"]), str(row["ugcs"])))

    @classmethod
    def from_json(cls, hours: int, items: Iterable[Mapping[str, object]]) -> "Advisories":
        """The memory the private state kept; an entry that does not read is left out, as an
        advisory that cannot be read counts as none."""
        found: dict[tuple[str, str], Kept] = {}
        for item in items:
            try:
                end = item.get("end")
                kept = Kept(
                    code=str(item["code"]),
                    issued=datetime.fromisoformat(str(item["issued"])),
                    start=datetime.fromisoformat(str(item["start"])),
                    end=None if end is None else datetime.fromisoformat(str(end)),
                    seen=datetime.fromisoformat(str(item["seen"])),
                    last=datetime.fromisoformat(str(item["last"])),
                    gone=item.get("gone") is True,
                    elevation=ElevationLimit.from_json(item.get("elevation")),
                )
                zones = item["ugcs"]
                if not isinstance(zones, list):
                    continue
                found.update({(str(item["key"]), str(ugc)): kept for ugc in zones})
            except (AttributeError, KeyError, TypeError, ValueError):
                continue
        return cls(hours, found)


@dataclass(frozen=True, slots=True)
class AdvisoryOut:
    """A cold weather advisory that counts for a district's day."""

    over: bool
    """None is out over half the schools any more: it was, and is over."""
    seen: datetime
    """When it was first seen over half the schools, or over what a cold warning leaves of them."""


def _counts(item: Kept, day: date, name: str, window: Window, hour: time) -> bool:
    """Whether an advisory counts for ``day`` in the time zone ``name`` (the module's rule), as
    known when it was last seen."""
    if item.gone:
        last = item.last.astimezone(ZoneInfo(name))
        if last.date() != day or not hour <= last.time() < window.window_until:
            return False
        if item.start > item.last:
            return False
    event = Event(code=item.code, issued=item.issued, start=item.start, end=item.end)
    return in_effect(event, day, name, window, item.last)


def advisories_on(  # noqa: PLR0913, PLR0917 - as serve.unit_classes: the model and the day window
    model: ServeModel,
    advisories: Advisories,
    ugcs: UgcIndex,
    days: Sequence[date],
    now: datetime,
    window: Window,
    share: float,
    morning_from: time,
    heights: "npt.NDArray[np.float64] | None" = None,
    margin: float = 0.0,
    warnings: Sequence[LiveEvent] = (),
) -> dict[tuple[int, int], AdvisoryOut]:
    """The cold weather advisory of each district-day (a district's index and the day's place in
    ``days``): over at least ``share`` of its eligible schools, by the rule a class has.
    ``warnings``: the alerts the pass counts; a school under a cold one counts with the advisory's
    where those alone are too few, and the warning's too."""
    items = advisories.events()
    if not items:
        return {}
    size = len(model.directory.points)
    schools = np.concatenate([np.zeros(0, dtype=np.int64), *model.eligible])
    owner = np.repeat(np.arange(len(model.eligible)), [mine.size for mine in model.eligible])
    names = sorted(set(model.time_zone))
    zone = np.full(size, -1, dtype=np.int64)
    zone[schools] = np.array([names.index(name) for name in model.time_zone], dtype=np.int64)[owner]
    never, always = np.inf, -np.inf
    seen = np.full((size, len(days)), never)
    warned = np.zeros((size, len(days)), dtype=np.bool_)
    standing = np.zeros((size, len(days)), dtype=np.bool_)

    cells = [(z, name, d, day) for z, name in enumerate(names) for d, day in enumerate(days)]

    def reach(
        live: LiveEvent, on: Sequence[tuple[int, int]]
    ) -> "list[tuple[npt.NDArray[np.int64], int]]":
        """The schools ``live`` reaches in each (time zone, day) of ``on``."""
        if not on:
            return []
        reached, _unknown = reached_by(live, ugcs, heights, margin)
        return [(reached[zone[reached] == z], d) for z, d in on]

    for live, item in items:
        stands = not item.gone and (item.end is None or item.end > now)
        on = [(z, d) for z, name, d, day in cells if _counts(item, day, name, window, morning_from)]
        for group, d in reach(live, on):
            seen[group, d] = np.minimum(seen[group, d], item.seen.timestamp())
            standing[group, d] |= stands
    hit = np.isfinite(seen[schools])
    if not hit.any():
        return {}
    for live in warnings:
        event = live.event
        if event.weather is not WeatherClass.COLD:
            continue
        on = [(z, d) for z, name, d, day in cells if counts(event, day, name, window, now)]
        for group, d in reach(live, on):
            warned[group, d] = True
            standing[group, d] |= event.end is None or event.end > now
    found: dict[tuple[int, int], AdvisoryOut] = {}
    for i in np.unique(owner[hit.any(axis=1)]).tolist():
        mine = model.eligible[i]
        needed = math.ceil(share * mine.size)
        for d in range(len(days)):
            own = seen[mine, d]
            first = np.sort(own)[needed - 1]
            if first == never and np.isfinite(own).any():
                first = np.sort(np.where(warned[mine, d], always, own))[needed - 1]
            if np.isfinite(first):
                found[i, d] = AdvisoryOut(
                    over=int(standing[mine, d].sum()) < needed,
                    seen=datetime.fromtimestamp(float(first), now.tzinfo),
                )
    return found

"""When each live source is read (spec 7.3; owner decision Q3, 2026-10-13).

* **Windows.** 18:00-23:00 and 04:00-09:00 in the station's local zone: the zone most of
  its counties are in (:func:`station_zones`; on a tie every tied zone, so the earliest
  window open in any of them counts). Real zone rules are used, so the windows follow
  daylight saving time (it ends Sun 2026-11-01).
* **Alerts.** An active, allowlisted NWS alert touching any of the station's counties
  (:func:`alert_counties`, from the alert's SAME county codes). An alert whose VTEC says
  it was cancelled or upgraded (every action ``CAN`` or ``UPG``, the set the map's
  :func:`snowlight.weather.live.select_alerts` drops) or that a later alert in the feed
  replaced (its ``references``) no longer counts: the boost ends with it, and an upgrade
  boosts the upgraded alert's own counties. An expiring one (``EXP``) counts until its
  end time (``ends``, else its VTEC end time, as the map's ``alert_times``) or ``expires``. The feed
  is read every 5 minutes through the same pacer (:class:`AlertWatch`); when it fails,
  the last good set is kept for up to 2 hours, then windows alone decide.
* **Cadence.** Every 5 minutes in a window or an alert; otherwise
  ``max(30 minutes, the registry's poll_minutes)``.
* **Failures.** A source the pass did not get to read (``late``) is due at the next pass.
  One whose server answered badly (``error``: a 429 or 5xx without ``Retry-After``, a
  failed connection, or a list judged stale on a good answer; ``partial``) keeps its
  cadence: the next pass in a window or an alert, else its calm interval, so a throttled
  host is never read more often than the owner's cadence allows. A ``deferred`` source
  is due once its ``Retry-After`` has passed, a ``blocked`` one (403) after 24 hours. A
  source refused on every read for 12 hours is a standing block: G12b leaves it out while no
  more than 15% of the polled sources are blocked (:meth:`Cadence.blocks`).
* **Grid.** Passes start on a 5-minute grid; a source is due when its cadence's number of
  grid slots lies between the slot of the pass that last read it and this pass's slot,
  and at least its cadence less a minute's grace has passed (grid jitter only). So a
  5-minute source is read at every pass of a window, while a second run inside the same
  slot (``live once``) or an off-grid start a minute or two later reads nothing again.
* **A new process** reads a source's rows itself (they live in memory only), so a source
  whose last good read held rows is read by a successor as soon as :meth:`Cadence.may_read`
  allows (another slot, 4 minutes on), whatever its cadence
  (:class:`~snowlight.live.reads.LiveReads`): one read more per such source a run. A source
  whose last read failed (``error``, ``partial``) is not read early: it keeps its cadence, as
  above, so the owner's cadence still bounds how often a throttled host is asked. Until its
  own read, the successor shows what the run before held of a source (its last good read's
  statuses, under the same G13 bound from that read's own time: :mod:`snowlight.live.carry`),
  so a handover changes nothing shown and asks nothing more of any server.

:class:`Cadence` keeps each source's last pass, outcome, its cause
(:mod:`snowlight.live.causes`), since when its reads have been refused (a block's run) and
earliest next read in ``cadence.json`` in the private state (ids, codes and times only).
"""

import contextlib
import json
import logging
import math
from collections import Counter, deque
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta
from pathlib import Path
from typing import Final
from zoneinfo import ZoneInfo

from snowlight.live.ledger import Outcome
from snowlight.output import write_bytes_atomic
from snowlight.sources.nws.vtec import ENDING_ACTIONS, Vtec, VtecError, parse_vtec
from snowlight.sources.stations.registry import Station
from snowlight.weather.hazards import alert_type_for_event

LOG: Final = logging.getLogger(__name__)

WINDOWS: Final = ((time(18), time(23)), (time(4), time(9)))
"""The local reading windows, each from its start up to (not including) its end."""
BOOSTED: Final = timedelta(minutes=5)
CALM_FLOOR: Final = timedelta(minutes=30)
GRID: Final = timedelta(minutes=5)
GRACE: Final = timedelta(minutes=1)
ALERT_EVERY: Final = timedelta(minutes=5)
ALERT_KEEP: Final = timedelta(hours=2)
BLOCKED_FOR: Final = timedelta(hours=24)
DUE_WINDOW: Final = timedelta(minutes=15)
"""G12b counts the sources due in passes of the last 15 minutes."""
STANDING_AFTER: Final = timedelta(hours=12)
"""How long a source's reads must all have been refused (a 401 or 403) before it is a
standing block, which G12b may leave out (:meth:`Cadence.blocks`). It is the morning record's
read band (09:00-21:00 UTC, 12 hours), so a block first refused at any hour counts as not
healthy in every pass the read labels look at for the next 12 hours, whatever the zone (6
hours would let one first refused overnight leave before the western morning windows). It is
longer than a zone's whole 04:00-09:00 reading window, :data:`DUE_WINDOW` and the health
alarm's 3 passes, and under :data:`BLOCKED_FOR`: the Dec 1 2026 onset (first refused
15:15-21:00 UTC) would have stood by 03:15-09:00 UTC Dec 2, before the first morning window
at 11:30 UTC, where 24 hours would have stood only at its re-reads, after the Eastern and
Central windows."""
STANDING_CAP: Final = 0.15
"""The most blocked sources, new and standing together, as a share of the polled sources
(:func:`~snowlight.live.reads.due_sources`, 853 at the landing: 127), under which G12b leaves
the standing blocks out; past it every block counts (all or nothing). A share of the polled
sources, not of the due set, which swings from about 850 (mornings) to 150-240 (day passes).
Before the Dec 1 2026 onset 7 sources were held (0.8%); since Dec 2 97 to 102 (11.4-12.0%),
which leaves 25-30 to spare. The largest platform's polled lists (158, 18.5%; the next 106,
90 and 85) can never leave, nor a second event the size of Dec 1's on top of it (about 165),
nor a block of 300; 20% (170) would let the largest platform alone leave."""
CADENCE_VERSION: Final = 1
_UNREAD: Final = frozenset({Outcome.LATE})
"""Outcomes of a pass that did not get to read the source: it is due at the next pass."""
_FAILED: Final = frozenset({Outcome.ERROR, Outcome.PARTIAL})
"""Outcomes of a server that answered badly: the source keeps its cadence."""
_EPOCH: Final = datetime(2000, 1, 1, tzinfo=UTC)


def grid_slot(moment: datetime) -> int:
    """The number of the 5-minute grid slot ``moment`` falls in."""
    return (moment - _EPOCH) // GRID


def next_mark(moment: datetime) -> datetime:
    """The grid mark that starts the slot after ``moment``'s."""
    return _EPOCH + GRID * (grid_slot(moment) + 1)


def in_window(zone: str, now: datetime) -> bool:
    """Whether ``now`` is inside a reading window in ``zone``."""
    local = now.astimezone(ZoneInfo(zone)).time()
    return any(start <= local < end for start, end in WINDOWS)


def county_zones(schools: Iterable[tuple[str | None, str | None]]) -> dict[str, str]:
    """Each county's zone: the zone most of its schools are in (``(county_fips, zone)``
    pairs; ties go to the zone named first alphabetically)."""
    counts: dict[str, Counter[str]] = {}
    for fips, zone in schools:
        if fips and zone:
            counts.setdefault(fips, Counter())[zone] += 1
    return {
        fips: sorted(found.items(), key=lambda item: (-item[1], item[0]))[0][0]
        for fips, found in counts.items()
    }


def station_zones(station: Station, zones: Mapping[str, str]) -> tuple[str, ...]:
    """The zone most of the station's counties are in; every tied zone on a tie; none when
    no county's zone is known."""
    fips = station.counties.fips if station.counties is not None else ()
    found = Counter(zones[code] for code in fips if code in zones)
    if not found:
        return ()
    most = max(found.values())
    return tuple(sorted(zone for zone, count in found.items() if count == most))


def alert_counties(payload: bytes, now: datetime) -> frozenset[str]:
    """The county FIPS codes under an active alert in an NWS ``/alerts/active`` body: alerts
    that are actual, not cancelled, of an allowlisted type and not yet expired (or ended),
    neither cancelled nor upgraded by their VTEC nor replaced by a later alert.

    Raises:
        ValueError: the body is not a GeoJSON collection of alerts.
    """
    document = json.loads(payload)
    if not isinstance(document, dict) or not isinstance(document.get("features"), list):
        raise ValueError("not an alerts collection")
    alerts = [
        props
        for feature in document["features"]
        if isinstance(feature, dict)
        and isinstance(props := feature.get("properties"), dict)
        and props.get("status") == "Actual"
    ]
    replaced = {ref for props in alerts for ref in _references(props)}
    found: set[str] = set()
    for props in alerts:
        vtec = _vtec(props)
        if props.get("messageType") == "Cancel" or (
            vtec and all(item.action in ENDING_ACTIONS for item in vtec)
        ):
            continue
        if str(props.get("id") or "") in replaced:
            continue  # a later alert in the feed updated it: that one counts
        if alert_type_for_event(str(props.get("event") or "")) is None:
            continue
        if any(_past(props.get(name), now) for name in ("expires", "ends")):
            continue
        ends = [item.end for item in vtec if item.end is not None]
        if not props.get("ends") and ends and max(ends) <= now:
            continue  # its VTEC end time has passed (an EXP alert runs until then)
        geocode = props.get("geocode")
        same = geocode.get("SAME") if isinstance(geocode, dict) else None
        for code in same if isinstance(same, list) else ():
            text = str(code)
            if len(text) == 6 and text.isdigit():  # noqa: PLR2004 - 0SSCCC
                found.add(text[1:])
    return frozenset(found)


def _vtec(props: Mapping[str, object]) -> list[Vtec]:
    """The alert's parsed VTEC strings (unreadable ones left out)."""
    parameters = props.get("parameters")
    texts = parameters.get("VTEC") if isinstance(parameters, dict) else None
    found: list[Vtec] = []
    for text in texts if isinstance(texts, list) else ():
        with contextlib.suppress(VtecError):
            found.append(parse_vtec(str(text)))
    return found


def _references(props: Mapping[str, object]) -> set[str]:
    """The ids of the earlier alerts this one updates."""
    references = props.get("references")
    return {
        str(item["identifier"])
        for item in (references if isinstance(references, list) else ())
        if isinstance(item, dict) and item.get("identifier")
    }


def _past(value: object, now: datetime) -> bool:
    if not isinstance(value, str) or not value:
        return False
    try:
        when = datetime.fromisoformat(value)
    except ValueError:
        return False
    return when.tzinfo is not None and when <= now


class AlertWatch:
    """The counties under an active alert, read at most every 5 minutes.

    ``read`` returns an ``/alerts/active`` body (through the pool's pacer). A read that
    fails keeps the last good set for up to :data:`ALERT_KEEP` after it was read; after
    that the set is empty (windows alone decide) until a read succeeds. When the feed asks
    for a ``Retry-After`` (a read that raised one, as the pool's deferral does), it is not
    read again until that wait ends.
    """

    def __init__(self, read: Callable[[], bytes]) -> None:
        self._read = read
        self._good: tuple[datetime, frozenset[str]] | None = None
        self._tried: datetime | None = None

    def counties(self, now: datetime) -> frozenset[str]:
        """The alerted counties at ``now`` (reading the feed when 5 minutes have passed)."""
        if self._tried is None or now - self._tried >= ALERT_EVERY:
            self._tried = now
            try:
                self._good = (now, alert_counties(self._read(), now))
            except Exception as error:
                LOG.warning("alerts feed: %s", type(error).__name__)
                wait = getattr(error, "retry_after", None)
                if isinstance(wait, int | float) and wait > 0:
                    # Tried again once ALERT_EVERY has passed from the end of the wait.
                    self._tried = now + timedelta(seconds=wait) - ALERT_EVERY
        if self._good is None or now - self._good[0] > ALERT_KEEP:
            return frozenset()
        return self._good[1]

    @property
    def last_good(self) -> datetime | None:
        """When the feed was last read whole."""
        return self._good[0] if self._good is not None else None


@dataclass(frozen=True, slots=True)
class SourceClock:
    """What the cadence keeps for one source (ids, codes and times only)."""

    last_pass: datetime
    """The start of the pass that last read (or tried) it."""
    outcome: Outcome
    not_before: datetime | None = None
    """Not due before this (deferred or blocked)."""
    cause: str | None = None
    """Why the last read went so (:class:`snowlight.live.causes.Cause`: a 401 apart from a
    403, a 429, a timeout, ...); ``None``: not known (a clock kept before causes were)."""
    refused_since: datetime | None = None
    """The start of the first pass of the source's current unbroken run of refused reads (a
    401 or 403: ``blocked``), kept while every read is refused (each within
    :data:`STANDING_AFTER` of the end of the hold the one before set) and cleared by any other
    outcome; ``None`` when its last read was not refused (G12b's standing blocks,
    :meth:`Cadence.blocks`)."""


@dataclass(frozen=True, slots=True)
class Blocks:
    """The sources blocked at a pass, as G12b counts them (:meth:`Cadence.blocks`)."""

    blocked: frozenset[str] = frozenset()
    """Every source blocked now (the blocked part of :meth:`Cadence.recently_due`)."""
    standing: frozenset[str] = frozenset()
    """Those whose reads have all been refused for :data:`STANDING_AFTER` or more."""
    cap: int = 0
    """The most blocked sources under which the standing ones are left out
    (:data:`STANDING_CAP` of the polled sources)."""

    @property
    def left_out(self) -> frozenset[str]:
        """The standing blocks G12b leaves out: all of them while no more than :attr:`cap`
        sources are blocked, else none (all or nothing, so a broad block counts in full)."""
        return self.standing if len(self.blocked) <= self.cap else frozenset()

    def line(self) -> str:
        """The counts, as a pass's log line ends."""
        return (
            f"{len(self.blocked)} blocked, {len(self.standing)} standing, "
            f"{len(self.left_out)} left out (cap {self.cap})"
        )


class Cadence:
    """Which sources are due each pass (see the module)."""

    def __init__(
        self,
        stations: Mapping[str, Station],
        zones: Mapping[str, str],
        poll_minutes: Callable[[Station], int],
        *,
        path: Path | None = None,
        alerts: AlertWatch | None = None,
    ) -> None:
        self.stations = stations
        self._county_zones = zones
        self._zones = {sid: station_zones(station, zones) for sid, station in stations.items()}
        self._poll_minutes = poll_minutes
        self.path = path
        self.alerts = alerts
        self.alerted: frozenset[str] = frozenset()
        """The counties under an alert at the last :meth:`refresh_alerts`."""
        self.clocks: dict[str, SourceClock] = self._load(path) if path is not None else {}
        self._picked: deque[tuple[datetime, frozenset[str]]] = deque()

    # What a station's cadence is -------------------------------------------------------

    def in_alert(self, station: Station) -> bool:
        """Whether an active alert touches one of the station's counties."""
        fips = station.counties.fips if station.counties is not None else ()
        return any(code in self.alerted for code in fips)

    def boosted(self, station: Station, now: datetime) -> bool:
        """Whether ``station`` is in a reading window or an alert at ``now``. A station
        whose zone is unknown counts as in a window (read often rather than late)."""
        zones = self._zones.get(station.id)
        if zones is None:
            zones = station_zones(station, self._county_zones)
        if not zones:
            return True
        return self.in_alert(station) or any(in_window(zone, now) for zone in zones)

    def interval(self, station: Station, now: datetime) -> timedelta:
        """How often ``station`` is read at ``now``."""
        if self.boosted(station, now):
            return BOOSTED
        return max(CALM_FLOOR, timedelta(minutes=self._poll_minutes(station)))

    # Each pass --------------------------------------------------------------------------

    def refresh_alerts(self, now: datetime) -> None:
        """Bring :attr:`alerted` to ``now`` (the feed is read at most every 5 minutes). Every
        question asked of a source's interval before a pass (:meth:`due` here, a successor's
        first-pass check in :meth:`~snowlight.live.reads.LiveReads.waits`) asks it first, so
        an alert county's source is never judged on the calm interval of an empty set."""
        if self.alerts is not None:
            self.alerted = self.alerts.counties(now)

    def due(self, now: datetime, candidates: Iterable[str]) -> list[Station]:
        """The sources among ``candidates`` due at ``now`` (refreshing the alert set)."""
        self.refresh_alerts(now)
        picked = []
        for source_id in sorted(set(candidates)):
            station = self.stations.get(source_id)
            if station is not None and self.is_due(station, now):
                picked.append(station)
        self._picked.append((now, frozenset(station.id for station in picked)))
        return picked

    def held_until(self, source_id: str, now: datetime) -> datetime | None:
        """When ``source_id`` may be asked again, while its server's wait (a
        ``Retry-After``) or its block (a 403) lasts at ``now``."""
        clock = self.clocks.get(source_id)
        if clock is None or clock.not_before is None or now >= clock.not_before:
            return None
        return clock.not_before

    def is_due(self, station: Station, now: datetime) -> bool:
        """Whether ``station`` is due at ``now`` (see the module)."""
        clock = self.clocks.get(station.id)
        if clock is None:
            return True
        if clock.not_before is not None and now < clock.not_before:
            return False
        if clock.outcome in _UNREAD or clock.not_before is not None:
            return True
        interval = self.interval(station, now)
        slots = grid_slot(now) - grid_slot(clock.last_pass)
        return slots >= interval // GRID and now >= clock.last_pass + interval - GRACE

    def may_read(self, station: Station, now: datetime) -> bool:
        """Whether ``station`` may be asked at ``now`` whatever its cadence: no server's wait
        or block holds it, and it was not read in this grid slot nor in the last 4 minutes
        (the politeness floor every read keeps, a successor's first read of a source
        included). A source whose last read failed (``error``, ``partial``) keeps its
        cadence: it may be asked only once it is due (:meth:`is_due`), so a throttled host
        is never read more often than its cadence allows."""
        clock = self.clocks.get(station.id)
        if clock is None:
            return True
        if clock.not_before is not None and now < clock.not_before:
            return False
        if clock.outcome in _FAILED:
            return self.is_due(station, now)
        return grid_slot(now) > grid_slot(clock.last_pass) and (
            now >= clock.last_pass + BOOSTED - GRACE
        )

    def record(
        self,
        started: datetime,
        results: Iterable[tuple[str, Outcome, float | None]],
        causes: Mapping[str, str] | None = None,
    ) -> None:
        """Keep each source's ``(id, outcome, wait)`` from the pass started at ``started``;
        ``wait`` is, for a deferred source, the seconds from ``started`` until the end of the
        wait its server asked for (when it answered plus its ``Retry-After``); ``causes``: each
        source's cause (:func:`snowlight.live.causes.cause_of`). A refused read keeps the start
        of its source's run of refusals (:attr:`SourceClock.refused_since`; this pass's start
        when the read before was not refused, or when the hold it set ended more than
        :data:`STANDING_AFTER` before: :func:`_run_start`), and any other outcome ends the
        run."""
        for source_id, outcome, wait in results:
            not_before = None
            refused_since = None
            if outcome is Outcome.BLOCKED:
                not_before = started + BLOCKED_FOR
                refused_since = _run_start(self.clocks.get(source_id), started)
            elif outcome is Outcome.DEFERRED:
                not_before = started + timedelta(seconds=wait or GRID.total_seconds())
            cause = (causes or {}).get(source_id)
            self.clocks[source_id] = SourceClock(started, outcome, not_before, cause, refused_since)

    def passed_in_slot(self, now: datetime) -> bool:
        """Whether a pass (this process's or the run's before, from the saved clocks) read
        a source in ``now``'s grid slot."""
        slot = grid_slot(now)
        return any(grid_slot(clock.last_pass) == slot for clock in self.clocks.values())

    def note(self, now: datetime, ids: Iterable[str]) -> None:
        """Count ``ids`` as due at ``now`` (a pass that read sources it was given)."""
        self._picked.append((now, frozenset(ids)))

    def recently_due(self, now: datetime) -> frozenset[str]:
        """The sources due in the passes of the last 15 minutes, and every source blocked
        now (a blocked source is not read healthy; G12b counts over these less
        :attr:`Blocks.left_out`, the standing blocks)."""
        while self._picked and now - self._picked[0][0] > DUE_WINDOW:
            self._picked.popleft()
        found: set[str] = set()
        for _, ids in self._picked:
            found |= ids
        found |= self._blocked(now)
        return frozenset(found)

    def _blocked(self, now: datetime) -> frozenset[str]:
        """The sources blocked at ``now`` (a 401 or 403 still holds them)."""
        return frozenset(
            sid
            for sid, clock in self.clocks.items()
            if clock.outcome is Outcome.BLOCKED
            and clock.not_before is not None
            and now < clock.not_before
            and sid in self.stations
        )

    def blocks(self, now: datetime, polled: int) -> Blocks:
        """The sources blocked at ``now`` and the standing blocks among them: those whose
        every read has been refused for :data:`STANDING_AFTER` or more, so a new block counts
        as not healthy for its first 12 hours. ``polled`` is how many sources the passes read
        (the cap is :data:`STANDING_CAP` of it): a pass with more blocked sources than the cap
        counts every one, as before (:attr:`Blocks.left_out`). A refused re-read of a standing
        block keeps its run, so it stays out; any other answer ends the run."""
        blocked = self._blocked(now)
        standing = frozenset(
            sid
            for sid in blocked
            if (since := self.clocks[sid].refused_since) is not None
            and now - since >= STANDING_AFTER
        )
        return Blocks(blocked, standing, math.floor(STANDING_CAP * polled))

    # Keeping it --------------------------------------------------------------------------

    @staticmethod
    def _load(path: Path) -> dict[str, SourceClock]:
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as error:
            LOG.warning("cadence state unreadable, starting empty: %s", type(error).__name__)
            return {}
        if not isinstance(document, dict) or document.get("version") != CADENCE_VERSION:
            return {}
        clocks: dict[str, SourceClock] = {}
        for sid, value in (document.get("sources") or {}).items():
            try:
                after = value.get("not_before")
                cause = value.get("cause")
                last_pass = datetime.fromisoformat(value["last_pass"])
                outcome = Outcome(value["outcome"])
                not_before = datetime.fromisoformat(after) if after else None
                clocks[str(sid)] = SourceClock(
                    last_pass,
                    outcome,
                    not_before,
                    cause if isinstance(cause, str) else None,
                    _refused_since(value.get("refused_since"), outcome, not_before, last_pass),
                )
            except (AttributeError, KeyError, TypeError, ValueError):
                continue
        return clocks

    def save(self) -> None:
        """Write the clocks to ``path`` (atomically)."""
        if self.path is None:
            return
        sources = {
            sid: {
                "last_pass": clock.last_pass.astimezone(UTC).isoformat(),
                "outcome": clock.outcome.value,
                "not_before": clock.not_before.astimezone(UTC).isoformat()
                if clock.not_before is not None
                else None,
                **({"cause": clock.cause} if clock.cause is not None else {}),
                **(
                    {"refused_since": clock.refused_since.astimezone(UTC).isoformat()}
                    if clock.refused_since is not None
                    else {}
                ),
            }
            for sid, clock in sorted(self.clocks.items())
        }
        text = json.dumps({"version": CADENCE_VERSION, "sources": sources}, sort_keys=True)
        write_bytes_atomic(self.path, (text + "\n").encode("utf-8"))


def _run_start(previous: SourceClock | None, started: datetime) -> datetime:
    """The start of the run of refusals a source refused in the pass started at ``started``
    is in: the run of ``previous`` (its kept clock) when that read was refused too and this
    one came no more than :data:`STANDING_AFTER` after the hold it set ended (the live loop
    reads a source again within minutes of its hold's end); else ``started``. So a refusal
    after a longer time unread (the runs stopped, a station paused and put back) is a new
    block that counts as not healthy for its first 12 hours again."""
    if (
        previous is not None
        and previous.outcome is Outcome.BLOCKED
        and previous.refused_since is not None
        and previous.not_before is not None
        and started - previous.not_before <= STANDING_AFTER
    ):
        return previous.refused_since
    return started


def _refused_since(
    raw: object, outcome: Outcome, not_before: datetime | None, last_pass: datetime
) -> datetime | None:
    """A kept clock's :attr:`SourceClock.refused_since`: ``None`` unless it is blocked; a
    block kept before the run was (no ``refused_since``) counts from its last refusal, the
    start of the pass that set its hold (``not_before`` less :data:`BLOCKED_FOR`; its last
    pass when it has none), never earlier than the truth.

    Raises:
        TypeError: the kept value is not a string.
        ValueError: it is not a time with its zone.
    """
    if outcome is not Outcome.BLOCKED:
        return None
    if raw is not None:
        if not isinstance(raw, str):
            raise TypeError("refused_since is a time")
        since = datetime.fromisoformat(raw)
        if since.utcoffset() is None:
            raise ValueError("refused_since has no zone")
        return since
    return not_before - BLOCKED_FOR if not_before is not None else last_pass


def active_holds(path: Path, now: datetime) -> list[tuple[str, datetime, str]]:
    """The blocks and ``Retry-After`` waits ``cadence.json`` holds past ``now``, as the state
    database keeps them (``(source id, until, why)``, codes and times only)."""
    return [
        (source_id, clock.not_before, clock.outcome.value)
        for source_id, clock in sorted(Cadence._load(path).items())
        if clock.not_before is not None
        and clock.not_before > now
        and clock.outcome in {Outcome.BLOCKED, Outcome.DEFERRED}
    ]


def merge_holds(path: Path, holds: Iterable[tuple[str, datetime, str]], now: datetime) -> int:
    """Fold the holds kept in the state database (``(source id, until, why)``: a block or a
    ``Retry-After`` wait) into ``cadence.json``: the later ``not_before`` wins. Returns how
    many sources it held longer. A file that does not read is replaced by the holds alone. A
    block taken from the database starts its own run of refusals at the start of the pass
    that set it (``until`` less :data:`BLOCKED_FOR`): a read between the file's and that one
    may have been good, so the file's run is never extended.
    """
    clocks = Cadence._load(path)
    changed = 0
    for source_id, until, why in holds:
        if until <= now:
            continue
        clock = clocks.get(source_id)
        if clock is not None and clock.not_before is not None and clock.not_before >= until:
            continue
        outcome = Outcome.BLOCKED if why == Outcome.BLOCKED.value else Outcome.DEFERRED
        clocks[source_id] = SourceClock(
            clock.last_pass if clock is not None else now,
            outcome,
            until,
            refused_since=until - BLOCKED_FOR if outcome is Outcome.BLOCKED else None,
        )
        changed += 1
    if changed:
        holder = Cadence({}, {}, lambda _station: 0, path=path)
        holder.clocks = clocks
        holder.save()
    return changed

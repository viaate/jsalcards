"""Putting ``predictions/latest.json`` on the live host, or keeping it dark (spec d).

A pass publishes through a :class:`Host`, the publisher interface of the live ingest
(S8-D's ``snowlight.live.publishers``: ``read(key)`` and ``write(files)``, keys under
``v1/`` or ``v1-shadow/`` only). ``PREDICT_PUBLISH`` picks the folder: ``on``
(``v1/``), ``shadow`` (``v1-shadow/``) or ``off`` (the default: nothing is written).

Fails dark (the pass exits 3, the old file ages out and the page hides the chance within 90
minutes; never a stale or invented chance) when one of these holds. Each but 6 uploads
nothing; a dark of 6 (``read_back``) comes after the commit, so the file went up but was not
confirmed, and it may well be live. A host error darks a pass the same way (exit 3); one whose
answer is lost after the commit can leave the file up too:

1. the alerts feed cannot be read, or its ``updated`` is older than
   ``alerts_max_age_minutes``;
2. the deployed edition cannot be read, or its ``meta.json`` and ``points.bin`` are not
   the ones it names;
3. fewer than ``min_district_share`` of the deployed districts are in the model;
4. the winter alerts drop by more than ``collapse_drop`` from a pass that had more than
   ``collapse_from``: publish only once the next pass confirms it;
5. the file does not validate, or breaks the size budget (raw and gzip);
6. no read-back after the upload gives the file sent: the host is read at once, then after
   2, 4 and 8 s while it gives other bytes (GitHub's API can answer with the file it held
   before the commit for a second or two), and the dark line says each read's HTTP status
   and blob sha and the blob sent; a read-back that fails is the same dark, and its line
   says the read that failed (no read is tried after it);
7. yesterday's day timeline on the host cannot be read (only a file that is not there means
   no district had a day off);
8. the 30-hour alert memory does not reach back to 18:00 the evening before the first day
   published (a lost or stale state) and cannot be rebuilt from the NWS alert history;
9. ``predict blank`` set the hold (``predictions/hold.json``): every upload is refused until
   ``predict release`` clears it.

A file whose content (all but ``generated_at``) equals the last one uploaded is not
uploaded again, except as the heartbeat: every pass on the grid (:07 and :37) uploads it
unless an upload went out less than ``heartbeat_skip_minutes`` before, and any pass does
once ``heartbeat_minutes`` have passed. The page hides a file older than 90 minutes, so
the heartbeat keeps a true file fresh. ``blank`` sets the hold and uploads a valid file
with no districts at once (an immediate dark that stays dark).
"""

import gzip
import hashlib
import json
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from enum import StrEnum
from typing import Final, Protocol

import httpx
from pydantic import ValidationError

from snowlight.live.publish import LiveHold, holds
from snowlight.live.publishers import (
    GuardRefusedError,
    HostRefusedError,
    PublishError,
    WriteGuard,
    guarded_write,
    read_back_until,
)
from snowlight.predict import parts as parts_module
from snowlight.predict.config import ServeSettings
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.predictions import PredictionsFile

PATH: Final = "predictions/latest.json"
HOLD_NAME: Final = "hold.json"
STAMP_NAME: Final = "stamp.json"
"""The stamp beside the file (``predictions/stamp.json``): the file's own ``generated_at`` and its
count of districts, about 80 bytes. Only the status page's checker reads it (docs/status.md)."""


class Host(Protocol):
    """Where the live files go (S8-D's ``Publisher``)."""

    def read(self, key: str) -> bytes | None:
        """The bytes the host holds at ``key``, or ``None``."""
        ...

    def write(self, files: Mapping[str, bytes]) -> None:
        """Write every file of one publish."""
        ...


class Mode(StrEnum):
    """``PREDICT_PUBLISH``: where a pass writes."""

    ON = "on"
    SHADOW = "shadow"
    OFF = "off"

    @property
    def key(self) -> str | None:
        """The file's key on the host, or ``None`` when nothing is written."""
        if self is Mode.ON:
            return f"v1/{PATH}"
        if self is Mode.SHADOW:
            return f"v1-shadow/{PATH}"
        return None


def mode_of(value: str | None) -> Mode:
    """The mode ``PREDICT_PUBLISH`` names; unset is ``off``.

    Raises:
        ValueError: it names another.
    """
    return Mode(value or Mode.OFF.value)


class Dark(StrEnum):
    """Why a pass published nothing."""

    ALERTS = "alerts_unreadable"
    ALERTS_STALE = "alerts_stale"
    EDITION = "edition_unreadable"
    COVERAGE = "coverage"
    COLLAPSE = "alert_collapse"
    INVALID = "invalid"
    SIZE = "size"
    READ_BACK = "read_back"
    DAY_FILE = "day_file_unreadable"
    OPENS = "opens_unreadable"
    MEMORY = "alert_memory"
    HELD = "held"
    FORECAST = "forecast_stale"
    """The outlook is on, its forecast is stale and ``serve.forecast_stale`` is ``dark``
    (S7-F; the lead chose ``identity``: the issued-alerts-only chance is served instead)."""


class DarkError(RuntimeError):
    """The pass refused to publish (exit 3)."""

    def __init__(self, reason: Dark, detail: str = "") -> None:
        super().__init__(f"{reason.value}: {detail}" if detail else reason.value)
        self.reason = reason


def content_digest(data: bytes) -> str:
    """SHA-256 of a file's content with ``generated_at`` left out (and ``previous`` times kept):
    equal digests mean no chance and no word of one changed. How cold it feels at 7 AM
    (``feels_7am``) is left out too: a school closing is no reason of its own to upload the file,
    so when a file goes up, and the times its previous chances name, are as they were without it.
    It goes up with the next file, as a rule the next pass on the grid."""
    document = json.loads(data)
    document.pop("generated_at", None)
    for entry in document.get("districts", ()):
        for day in entry["days"]:
            day.pop("feels_7am", None)
    return hashlib.sha256(json.dumps(document, sort_keys=True).encode()).hexdigest()


def check_budget(data: bytes, settings: ServeSettings) -> int:
    """The file's gzip size, when within the budget.

    Raises:
        DarkError: raw or gzip size over budget.
    """
    packed = len(gzip.compress(data, mtime=0))
    if len(data) > settings.budget_raw_bytes or packed > settings.budget_gzip_bytes:
        raise DarkError(Dark.SIZE, f"{len(data):,} bytes raw, {packed:,} gzip")
    return packed


def checked(data: bytes) -> PredictionsFile:
    """The file, parsed back strictly.

    Raises:
        DarkError: it does not validate.
    """
    try:
        return PredictionsFile.from_json_bytes(data)
    except ValidationError as error:
        raise DarkError(Dark.INVALID, f"{error.error_count()} errors") from error


def check_alert_age(updated: datetime | None, now: datetime, settings: ServeSettings) -> None:
    """Refuse a feed with no ``updated`` or one older than the limit.

    Raises:
        DarkError: the feed is stale.
    """
    if updated is None or now - updated > timedelta(minutes=settings.alerts_max_age_minutes):
        raise DarkError(Dark.ALERTS_STALE, f"updated {updated}")


def check_coverage(share: float, settings: ServeSettings) -> None:
    """Refuse a pass that knows too few deployed districts.

    Raises:
        DarkError: under ``min_district_share``.
    """
    if share < settings.min_district_share:
        raise DarkError(Dark.COVERAGE, f"{share:.4f} of deployed districts in the model")


@dataclass(slots=True)
class State:
    """What the pass remembers between runs (the private state)."""

    digest: str | None = None
    """:func:`content_digest` of the last file uploaded."""
    uploaded_at: datetime | None = None
    winter_alerts: int | None = None
    """Winter alert count of the last pass that was not held for a collapse."""
    held_count: int | None = None
    """The collapsed count a pass held, waiting for the next pass to confirm it."""
    alerts_digest: str | None = None
    """The alerts the last pass that published (or found nothing to change) was made from; a
    pass that went dark leaves it, so the loop tries again."""
    memory: list[dict[str, object]] = field(default_factory=list)
    alert_starts: dict[str, object] = field(default_factory=dict)
    """When each alert of the memory starts or started, zone by zone
    (:data:`snowlight.predict.alerts_live.Starts`), which only the words read
    (``why.alert_from``); empty where the memory holds none."""
    memory_since: datetime | None = None
    """Since when the memory holds every alert of the feed (it was read at least every
    ``memory_gap_minutes`` since then, or rebuilt from the NWS alert history, or, when a rebuild
    failed, proved whole by the 5-minute checks (``memory_checked``))."""
    observed_at: datetime | None = None
    """The last time the memory took in the feed."""
    memory_taken: str | None = None
    """The ``memory_digest`` of the feed the memory last took in, while the chain of reads since
    its last rebuild holds (``serve.memory_checks``); ``None``: the chain is broken."""
    checked_at: datetime | None = None
    """The last 5-minute check that proved the memory whole (``memory_checked``)."""
    snapshots: dict[str, object] = field(default_factory=dict)
    """Each district's weather class per school day as the passes up to its training snapshot
    saw it (:func:`snowlight.predict.live_labels.record_snapshots`): what the live days'
    labels are counted under."""
    days_off: dict[str, object] = field(default_factory=dict)
    """Each district's weather class on the days off of the last 10 days, taken as the school
    days' are (:mod:`snowlight.predict.days_off`), apart from ``snapshots``: neither the labels
    nor the evidence store read it. Empty: not known."""
    products: list[dict[str, object]] = field(default_factory=list)
    """The outlook's product log (S7-F, :class:`snowlight.predict.alerts_live.ProductLog`):
    kept only while ``PREDICT_OUTLOOK`` is shadow or on."""
    products_since: datetime | None = None
    """Since when the product log holds every outlook-code product (as ``memory_since``)."""
    products_observed: datetime | None = None
    """The last time the product log took in the feed."""
    outlook: dict[str, object] = field(default_factory=dict)
    """The outlook's private record of the newest days (:mod:`snowlight.predict.outlook_record`),
    which ``predict learn`` moves to the host."""
    outlook_health: dict[str, object] = field(default_factory=dict)
    """The last outlook pass: when, the forecast run it read, and how many rows it gave the
    issued-alerts-only chance for a stale forecast."""
    trial_health: dict[str, object] = field(default_factory=dict)
    """The last pass's trial (stage 2, :mod:`snowlight.predict.trial_serve`): the day and
    phase, whether C served and why not, the fit, the blend cycle and when the read was ready;
    empty while the trial has never run (nothing else of the state changes with it)."""
    trial_reads: dict[str, object] = field(default_factory=dict)
    """The last pass's A as C reads it (docs/predict.md, "The A that C reads"), on the days the
    forecast moved only: what a pass whose forecast read fails keeps, as it keeps the last file's
    A (:func:`snowlight.predict.trial_serve.kept_state`); empty where it is not known."""
    evidence: dict[str, object] = field(default_factory=dict)
    """What the evidence databases are known to hold of the snapshots and their district
    tables (:class:`snowlight.live.kept.PredictKept`), written by ``predict evidence`` only:
    a snapshot older than 45 days leaves the state only once a database holds it."""
    tables: dict[str, list[str]] = field(default_factory=dict)
    """The district table (LEAIDs in table order) of each directory content the snapshots
    index, kept here until an evidence database holds it
    (:func:`snowlight.predict.live_labels.pending_tables`), so a
    content no longer deployed still has its table kept."""
    carried: dict[str, object] = field(default_factory=dict)
    """Which list has lit a school of which district this school year, and from which day
    (:data:`snowlight.predict.morning_reads.Carried`), written by ``predict learn`` only: the live
    change log forgets it after 45 days. It names lists, so it never leaves this state."""
    cold_reads: dict[str, object] = field(default_factory=dict)
    """The districts a list was read whole for on each recent day with an extreme cold warning
    (:func:`snowlight.predict.cold_days.read_days`), written by ``predict learn`` only: what a run
    of cold days is proved with. Empty with ``cold_start`` off."""
    cold_feels: dict[str, object] = field(default_factory=dict)
    """How cold each such day's morning was last forecast to feel
    (:func:`snowlight.predict.cold_days.feels`), so a forecast that does not read moves no
    chance. Empty where no day of the file has a cold warning."""
    cold_advisories: list[dict[str, object]] = field(default_factory=list)
    """The cold weather advisories seen in the last hours, by zone
    (:mod:`snowlight.predict.cold_advisories`). Empty with ``cold_morning`` off."""
    cold_mornings: dict[str, object] = field(default_factory=dict)
    """How cold every district's morning was last forecast to feel, for the last 14 days, and when
    the last file on the host was made (:class:`snowlight.predict.cold_spell.Felt`). Empty with
    ``cold_morning`` off."""
    chart_health: dict[str, object] = field(default_factory=dict)
    """The last pass with the night chart not off: when, its mode, the nights it built, their
    NBM cycle, and what it withheld (``chart: withheld, <code>``)."""
    chart_shadow: list[dict[str, object]] = field(default_factory=list)
    """Each shadow pass of the last 48 hours (:func:`snowlight.predict.chart_evidence.record`):
    counts and times only, summed into ``predictions/chart-shadow.json`` on the host."""
    boundaries_held_since: datetime | None = None
    """Since when every ``predict run`` started on a saved copy of the NWS zone and county
    boundaries because the weather service's page did not answer or did not read (predict-next
    ON-AIR); ``None``: the last run started on a fresh answer. Moved only by ``predict run``,
    which reports a copy in use for a day."""

    def as_json(self) -> dict[str, object]:
        """For the state store."""

        def when(moment: datetime | None) -> str | None:
            return None if moment is None else moment.isoformat()

        return {
            "digest": self.digest,
            "uploaded_at": when(self.uploaded_at),
            "winter_alerts": self.winter_alerts,
            "held_count": self.held_count,
            "alerts_digest": self.alerts_digest,
            "memory": self.memory,
            "memory_since": when(self.memory_since),
            "observed_at": when(self.observed_at),
            "snapshots": self.snapshots,
        } | self._outlook_json(when)

    def _outlook_json(self, when: Callable[[datetime | None], str | None]) -> dict[str, object]:
        """The outlook's keys, only when it keeps any (so a pass with the outlook off keeps
        the state it kept before S7-F F3, byte for byte), and those of the evidence record, of
        who carries whom, of when the remembered alerts start and of the days off, only when they
        hold any."""
        found: dict[str, object] = {}
        if self.products or self.products_since is not None:
            found["products"] = self.products
            found["products_since"] = when(self.products_since)
            found["products_observed"] = when(self.products_observed)
        if self.outlook:
            found["outlook"] = self.outlook
        if self.outlook_health:
            found["outlook_health"] = self.outlook_health
        if self.trial_health:
            found["trial_health"] = self.trial_health
        if self.trial_reads:
            found["trial_reads"] = self.trial_reads
        kept = {
            "evidence": self.evidence,
            "tables": self.tables,
            "carried": self.carried,
            "cold_reads": self.cold_reads,
            "cold_feels": self.cold_feels,
            "cold_advisories": self.cold_advisories,
            "cold_mornings": self.cold_mornings,
        }
        found.update({name: value for name, value in kept.items() if value})
        if self.chart_health:
            found["chart_health"] = self.chart_health
        if self.chart_shadow:
            found["chart_shadow"] = self.chart_shadow
        if self.boundaries_held_since is not None:
            found["boundaries_held_since"] = when(self.boundaries_held_since)
        if self.alert_starts:
            found["alert_starts"] = self.alert_starts
        if self.days_off:
            found["days_off"] = self.days_off
        if self.memory_taken is not None:
            found["memory_taken"] = self.memory_taken
        if self.checked_at is not None:
            found["checked_at"] = when(self.checked_at)
        return found

    @classmethod
    def from_json(cls, value: Mapping[str, object]) -> "State":
        """The state as kept (missing fields are empty)."""
        uploaded = value.get("uploaded_at")
        memory = value.get("memory")
        winter = value.get("winter_alerts")
        held = value.get("held_count")
        digest = value.get("digest")
        alerts = value.get("alerts_digest")
        since = value.get("memory_since")
        observed = value.get("observed_at")
        snapshots = value.get("snapshots")
        days_off = value.get("days_off")
        products = value.get("products")
        products_since = value.get("products_since")
        products_observed = value.get("products_observed")
        outlook = value.get("outlook")
        health = value.get("outlook_health")
        trial_health = value.get("trial_health")
        trial_reads = value.get("trial_reads")
        evidence = value.get("evidence")
        tables = value.get("tables")
        carried = value.get("carried")
        cold_reads = value.get("cold_reads")
        cold_feels = value.get("cold_feels")
        advisories = value.get("cold_advisories")
        mornings = value.get("cold_mornings")
        chart = value.get("chart_health")
        shadow = value.get("chart_shadow")
        taken = value.get("memory_taken")
        starts = value.get("alert_starts")
        held_since: datetime | None = None
        try:
            text = value.get("boundaries_held_since")
            moment = datetime.fromisoformat(text) if isinstance(text, str) else None
            held_since = moment if moment is not None and moment.tzinfo is not None else None
        except ValueError:
            held_since = None
        checked_at: datetime | None = None
        try:
            text = value.get("checked_at")
            moment = datetime.fromisoformat(text) if isinstance(text, str) else None
            checked_at = moment if moment is not None and moment.tzinfo is not None else None
        except ValueError:
            checked_at = None
        return cls(
            digest=digest if isinstance(digest, str) else None,
            uploaded_at=datetime.fromisoformat(uploaded) if isinstance(uploaded, str) else None,
            winter_alerts=winter if isinstance(winter, int) else None,
            held_count=held if isinstance(held, int) else None,
            alerts_digest=alerts if isinstance(alerts, str) else None,
            memory=list(memory) if isinstance(memory, list) else [],
            alert_starts=dict(starts) if isinstance(starts, dict) else {},
            memory_since=datetime.fromisoformat(since) if isinstance(since, str) else None,
            observed_at=datetime.fromisoformat(observed) if isinstance(observed, str) else None,
            memory_taken=taken if isinstance(taken, str) and taken else None,
            checked_at=checked_at,
            snapshots=dict(snapshots) if isinstance(snapshots, dict) else {},
            days_off=dict(days_off) if isinstance(days_off, dict) else {},
            products=list(products) if isinstance(products, list) else [],
            products_since=datetime.fromisoformat(products_since)
            if isinstance(products_since, str)
            else None,
            products_observed=datetime.fromisoformat(products_observed)
            if isinstance(products_observed, str)
            else None,
            outlook=dict(outlook) if isinstance(outlook, dict) else {},
            outlook_health=dict(health) if isinstance(health, dict) else {},
            trial_health=dict(trial_health) if isinstance(trial_health, dict) else {},
            trial_reads=dict(trial_reads) if isinstance(trial_reads, dict) else {},
            evidence=dict(evidence) if isinstance(evidence, dict) else {},
            tables={
                str(content): [str(leaid) for leaid in table]
                for content, table in tables.items()
                if isinstance(table, list)
            }
            if isinstance(tables, dict)
            else {},
            carried=dict(carried) if isinstance(carried, dict) else {},
            cold_reads=dict(cold_reads) if isinstance(cold_reads, dict) else {},
            cold_feels=dict(cold_feels) if isinstance(cold_feels, dict) else {},
            cold_advisories=[item for item in advisories if isinstance(item, dict)]
            if isinstance(advisories, list)
            else [],
            cold_mornings=dict(mornings) if isinstance(mornings, dict) else {},
            chart_health=dict(chart) if isinstance(chart, dict) else {},
            chart_shadow=[dict(item) for item in shadow if isinstance(item, dict)]
            if isinstance(shadow, list)
            else [],
            boundaries_held_since=held_since,
        )


def check_collapse(count: int, state: State, settings: ServeSettings) -> None:
    """Hold a pass whose winter alerts collapsed, until the next pass confirms the count.

    A count within ``collapse_drop`` of the last one, or one a held pass already saw
    (within the same drop), is accepted and becomes the last count.

    Raises:
        DarkError: the first pass after the collapse.
    """
    last = state.winter_alerts
    collapsed = (
        last is not None
        and last > settings.collapse_from
        and count < (1.0 - settings.collapse_drop) * last
    )
    if collapsed and (
        state.held_count is None or count < (1.0 - settings.collapse_drop) * state.held_count
    ):
        state.held_count = count
        raise DarkError(Dark.COLLAPSE, f"{count} winter alerts after {last}")
    state.winter_alerts = count
    state.held_count = None


def due(state: State, digest: str, now: datetime, settings: ServeSettings, *, grid: bool) -> bool:
    """Whether to upload: the content changed; or the heartbeat: a pass on the grid, unless an
    upload went out less than ``heartbeat_skip_minutes`` before, or any pass once
    ``heartbeat_minutes`` have passed."""
    if state.digest != digest or state.uploaded_at is None:
        return True
    age = now - state.uploaded_at
    if age >= timedelta(minutes=settings.heartbeat_minutes):
        return True
    return grid and age >= timedelta(minutes=settings.heartbeat_skip_minutes)


def hold_key(key: str) -> str:
    """The hold beside a file's key (``v1/predictions/hold.json``)."""
    return f"{key.rsplit('/', 1)[0]}/{HOLD_NAME}"


def held(data: bytes | None) -> bool:
    """Whether a hold file holds the chances dark (one that does not read does)."""
    return holds(data)


def beside(key: str, name: str) -> str:
    """The key of file ``name`` in the folder of ``key`` (``v1/predictions/chart-shadow.json``)."""
    return f"{key.rsplit('/', 1)[0]}/{name}"


def upload(
    host: Host,
    key: str,
    data: bytes,
    *,
    extra: Mapping[str, bytes] | None = None,
    parts: Mapping[str, bytes] | None = None,
) -> bool:
    """Write the file, guarded by the hold (read in the very commit on GitHub), and read it
    back, up to 4 times over about 14 s while the host still gives other bytes
    (:func:`~snowlight.live.publishers.read_back_until`: GitHub's API can answer with the file
    it held before the commit for a second or two). ``extra``: files written in the same commit
    (the night chart's shadow summary, the stamp), never the predictions file itself.
    ``parts``: the file's parts, in the same commit too. They double what the commit carries, so
    where the host does not take it (:func:`_too_much`) the file goes up once more with each part
    gone (:data:`snowlight.predict.parts.GONE`). Gives back whether they went up as given.

    Raises:
        DarkError: the hold is set (nothing written), or no read-back gave the bytes sent or a
            read-back failed (the commit went up but is not confirmed; its detail says each
            read's status and blob, or the read that failed).
        PublishError: the host failed writing (an answer lost after the commit leaves it up).
    """
    beside_it, cut = dict(extra or {}), dict(parts or {})
    guard = WriteGuard(hold_key(key), held)
    whole = True
    try:
        try:
            guarded_write(host, {**beside_it, **cut, key: data}, guard)
        except PublishError as error:
            if not cut or not _too_much(error):
                raise
            whole = False
            guarded_write(host, {**beside_it, **parts_module.gone(cut), key: data}, guard)
    except GuardRefusedError as error:
        raise DarkError(Dark.HELD, hold_key(key)) from error
    try:
        back = read_back_until(host, key, data)
    except PublishError as error:  # after the commit: the file went up, unconfirmed
        raise DarkError(
            Dark.READ_BACK, f"{key} written, not confirmed (read failed: {error})"
        ) from error
    if not back.confirmed:
        raise DarkError(Dark.READ_BACK, f"{key} written, not confirmed ({back.text()})")
    return whole


def _too_much(error: PublishError) -> bool:
    """Whether a write failed the way one too large for the host may: it refused the request, with
    whatever status (GitHub names no size limit for a commit, nor what it answers past one), or
    the connection was lost or timed out once it was open. A rate limit, a lost token (a 401) and
    a branch that moved are none of these."""
    if isinstance(error, HostRefusedError):
        return not error.rate_limited and error.refusal.status != httpx.codes.UNAUTHORIZED
    cause = error.__cause__
    return isinstance(cause, httpx.TransportError) and not isinstance(
        cause, httpx.ConnectError | httpx.ConnectTimeout
    )


def stamp_file(data: bytes) -> bytes:
    """The stamp of a predictions file, made from the very bytes that go up: its own
    ``generated_at`` and how many districts it holds (compact, sorted keys, one newline).

    Raises:
        ValueError: the bytes are not a predictions file's (no such instant, no district list).
    """
    try:
        document = json.loads(data)
    except RecursionError as error:
        raise ValueError("the file does not parse") from error
    made = document.get("generated_at") if isinstance(document, dict) else None
    districts = document.get("districts") if isinstance(document, dict) else None
    if not isinstance(made, str) or not isinstance(districts, list):
        raise ValueError("not a predictions file")
    stamp = {"districts": len(districts), "generated_at": made, "schema_version": 1}
    return (json.dumps(stamp, sort_keys=True, separators=(",", ":")) + "\n").encode()


def hold_file(now: datetime, *, set_hold: bool, began: datetime | None) -> bytes:
    """The hold's bytes: set (``predict blank``) or cleared (``predict release``)."""
    moment = now.astimezone(UTC).replace(microsecond=0)
    return LiveHold(
        schema_version=1, held=set_hold, at=moment, held_at=moment if set_hold else began
    ).to_json_bytes()


def blank_file(stamp: DirectoryStamp, days: tuple[date, ...], now: datetime) -> bytes:
    """A valid file with no districts: every chance goes dark at once."""
    return PredictionsFile(
        schema_version=1,
        generated_at=now.replace(microsecond=0),
        directory=stamp,
        days=days,
        districts=(),
    ).to_json_bytes()


@dataclass(frozen=True, slots=True)
class Outcome:
    """What a publish step did."""

    uploaded: bool
    bytes: int
    gzip_bytes: int
    digest: str

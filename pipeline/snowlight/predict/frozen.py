"""The frozen record (predict-next P1): every chance served, with its inputs, frozen four times a
night and kept for good. Nothing served reads it.

**When.** For each school day D, each time zone the deployed districts are in, at four times on
that zone's clock: 20:07 the evening before (``d1_2007``, horizon 1), 21:30 the evening before
(``d1_2130``, when families look), 05:07 on the day (``d0_0507``, horizon 0) and 06:30 on the
day (``d0_0630``). A freeze is taken by the first pass that publishes (or finds its file
unchanged) at or after its time, once per (D, zone, freeze); no later pass rewrites it. It says
how late it was taken (``late_by_s``). A freeze more than :data:`LATE_MAX` late is written
``missed``, counts only, never filled from a later chance.

**What.** Codes and numbers only: LEAIDs, days, times, codes and chances; no names, no list
text, no URLs. A day is one file, ``<D>.jsonl``: each freeze of a zone is a header line
(``"k": "freeze"``: the freeze, zone, its time, when it was taken, how late, the pass's file
time, run id, code sha and the ``live_score`` sha256) followed by one line per district of the
zone (:data:`ROW_KEYS`), or one ``"k": "missed"`` line. A district with no chance in the file
still has a line (``"s": 0`` and why), so coverage is measurable.

**Where.** The pass state's folder (:data:`FOLDER`, its own Actions cache key) keeps each day
until both evidence databases hold the finished day byte for byte (kind ``frozen``, key D,
:mod:`snowlight.live.evidence`); a day is finished, and offered, once the last zone's (Hawaii's)
06:30 freeze has passed plus :data:`SETTLE`. Its ``index.json`` keeps which freezes each day
took or missed, the bytes written, and which databases hold each finished day.

The pass calls :func:`record` after it publishes; any error there is the caller's to log once
(the pass publishes as before). :func:`rows` reads days back from the folder and the store, every
copy merged (:func:`merge`).
"""

import hashlib
import json
import math
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any, Final, Protocol
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt

from snowlight.output import write_bytes_atomic
from snowlight.predict import trial_guard
from snowlight.predict.alerts_live import LiveEvent
from snowlight.predict.calendar import is_school_day
from snowlight.predict.cold_morning import Morning
from snowlight.predict.cold_start import NO_COLD, Before, ColdBefore, ColdDay, ColdNote
from snowlight.predict.config import PIPELINE_ROOT
from snowlight.predict.exposure import CLASS_OF_WEATHER, CLASSES
from snowlight.predict.forecast_adjust import AdjustSettings
from snowlight.predict.forecast_values import Forecasts
from snowlight.predict.serve import (
    ADJUST_KINDS,
    SITUATION_POSITION,
    AdjustDetail,
    AfterRecord,
    AlertLevel,
    BareDays,
    HighStart,
    Noted,
    ServeModel,
    adjust_detail,
    arm_chance,
    arm_chances,
    arms_agree,
    exposure_offsets,
    served_from,
)
from snowlight.predict.situations import SITUATIONS, Situation, WeatherClass, Window, counts
from snowlight.predict.why import ALERT_KIND, DAYS_OFF_STORM
from snowlight.schemas.predictions import (
    AfterHighBase,
    ClassBase,
    ColdMorningBase,
    ColdStartBase,
    DaysOffBase,
    Forecast,
    PredictionsFile,
    StateRecordBase,
    trial_line,
    without_trial,
)

FOLDER: Final = PIPELINE_ROOT / "out" / "internal" / "predict" / "frozen"
INDEX: Final = "index.json"
SCHEMA: Final = 1
FREEZES: Final = (
    ("d1_2007", -1, time(20, 7)),
    ("d1_2130", -1, time(21, 30)),
    ("d0_0507", 0, time(5, 7)),
    ("d0_0630", 0, time(6, 30)),
)
"""Each freeze: its name, its day against the school day, and its time on the zone's clock."""
NAMES: Final = tuple(name for name, _, _ in FREEZES)
LATE_MAX: Final = timedelta(minutes=90)
"""A freeze later than this is written missed, never taken from a later pass's chance."""
LATE_NEVER: Final = 1 << 62
"""How late a missed freeze counts as taken when versions of a day are merged (never)."""
SETTLE: Final = timedelta(hours=1)
LAST_ZONE: Final = "Pacific/Honolulu"
WAIT: Final = timedelta(days=2)
"""A finished day not in both databases this long after it finished fails the check."""
DONE_DAYS: Final = 14
"""Days a day released from the folder is remembered (so no pass takes it up again)."""
RESTORE_DAYS: Final = 7
"""Days back a restore asks the store for, after the folder was lost."""
ROUND: Final = 6
"""Decimals of the unrounded chances and the class level (a millionth)."""
TERM_ROUND: Final = 4
"""Decimals of the terms, their bounds and the exposure offset (log odds)."""
SNOW_ROUND: Final = 2
"""Decimals of the forecast snow read (hundredths of an inch: finer than the forecast's own
tenths)."""
ICE_ROUND: Final = 3
"""Decimals of the forecast ice read (thousandths of an inch: finer than its hundredths)."""
MORNINGS_ROUND: Final = 1
"""Decimals of the school mornings a winter (``cm``)."""
START_ROUND: Final = 3
"""Decimals of where a very cold morning starts (``cm``): a tenth of the point the page shows."""
CLAMPED: Final = 1e-12
"""A term the bounds moved by more than this was clamped."""
ROW_KEYS: Final[Mapping[str, str]] = {
    "l": "LEAID",
    "s": "1 when the chance was served in the public file, else 0",
    "why": "with s 0: no_chance (none in the file for the day), not_public (no public file), "
    "not_shown (the public file was not this pass's: held dark, or not yet uploaded), "
    "unconfirmed (the public file did not read back) or trial_unread (a day that may carry "
    "the trial's step whose chance without it could not be read: no A field is written)",
    "p": "the chance of no school as published (hundredths)",
    "q": "the chance of a delay as published (hundredths)",
    "pr": "the chance of no school before publishing rounds it, where known",
    "prb": "pr without the district's own part (own_part), only where the part is in the day and "
    "the two differ: what the model says alone. Every fit and every score reads it in place of pr "
    "(FrozenRow.p_raw), so the part never teaches itself",
    "qr": "the chance of a delay before publishing rounds it, where known",
    "sit": "the situation (weather class, _after for the day after a closing)",
    "c": "the serving class: none, advisory, warning or cold",
    "ak": "the alert kind of a one-code class",
    "b": "the base's kind",
    "lv": "the district's class level before rounding, its own part in it (a class day)",
    "pts": "the class level as published, in points (a class day)",
    "hi": "the day's forecast high the chance follows (whole degrees F), null where it was not "
    "read; only on a day right after a winter closing served by it",
    "o": "the exposure offset of the district in its class (log odds)",
    "rs": "the reasons shown: [kind, points] each",
    "cd": "an extreme cold warning day with cold_start on: [1 on a true first day else 0, the days "
    "of its run with school held, 1 after a day with no school else 0, the feel at 7 AM it was "
    "served with (null: none read), where the day started before that feel (null: its state's "
    "record serves it)]",
    "cm": "a morning forecast to feel 5 F or colder, with cold_morning on, a cold warning day too: "
    "[that feel at 7 AM, the school mornings a winter that cold there or colder (tenths), the "
    "chance of no school from it as if a cold weather advisory were out (its mornings before "
    "counted, 3 decimals), 1 with one out, 2 with one that was out and is over, 0 with none, the "
    "mornings before it that lowered it (school held on each), how the last of them is known: list "
    "or near (null: none)]. On a day whose base is cold_morning pr, qr and prb are absent and v is "
    "null: no fit and no score reads the cold's chance as the model's",
    "sa": "1 when the district said school is on",
    "fr": "the forecast adjustment's read: none, read or kept (or before, in older rows: until "
    "the change of Dec 21, 2026 a class day waited for its 9 PM snapshot); "
    "absent where the file did not apply the adjustment",
    "f": "the forecast read: sn window snow, cm commute snow, bb snow before the bus hour "
    "(07:00 local; inches, hundredths), pp periods "
    "[start, end, snow] (minutes from the day's 00:00 UTC), ice (inches, thousandths), fl 7 AM "
    "feel, code, rt run time",
    "t": "the adjustment's terms (snow, timing, ice, cold; log odds, 4 decimals): raw, lo/hi "
    "bounds, and only where a term was clamped b bounded and cl clamped flags (else b is raw)",
    "ab": "the class's alert begins",
    "ae": "the class's alert ends (absent: until further notice)",
    "h": "1 when the class's alert names heights",
    "wa": "the strongest watch in the active feed reaching the district that day",
    "v": "shadow variants scored on the same row: bt (predict-next TIMING-AUTO, d0_0507, a served "
    "advisory or warning row of the model's own chance) [off, on], the model's own chance "
    "before rounding under each arm of the live switch's bus term (6 decimals), without the "
    "district's own part, null where the pass read no forecast or the arms' even factors differ",
}
KEEP_DAYS: Final = 9
"""A finished day both databases hold leaves the folder once the live switch counted it (the
marker's ``through``) or once it finished this many days ago (predict-next TIMING-AUTO): two
days past the most a labeled date waits for its frozen day
(:data:`snowlight.predict.live_switch.WAIT_DAYS`, 7), so the days after one that never came
are still held when the switch passes it as absent (a test holds them so)."""
MARKER: Final = "switch.json"
"""The live switch's marker in the folder: ``through``, the last labeled date every term
counted, rewritten from the host's state after each read-back."""
DAY_BUDGET_XZ: Final = 1_310_720
"""The district day's budget (kind ``frozen``): 1.25 MiB of xz at the store's preset 9, on the
non-repeating every-district day ``snowlight predict drill --frozen-day`` builds (predict-next
FORECAST-ERROR G-SIZE r4; lead ruling LR-FE2 Q-L8 (a): the "1 MB check" of the earlier rulings
is this constant). Judged by that command and its CI step only: :func:`record` never reads it,
and never refuses, cuts, skips or delays a day for its size."""
WEATHER_DAY_BUDGET_XZ: Final = 262_144
"""The budget of the weather kind ``frozen_weather`` (predict-next FORECAST-ERROR P3, not written
yet): xz at preset 9 on the same day, judged the same way."""
ES_FOLDER: Final = FOLDER / "es"
"""The shadow arms' folder (each-school P6a, kind ``frozen_es``): inside the frozen record's
folder, so the same Actions cache keeps it; its own ``index.json`` and day files, released the
same way (:func:`note_held` with ``kind``)."""
ES_DAY_BUDGET_XZ: Final = 524_288
"""The shadow arms' day budget (kind ``frozen_es``; each-school lead rulings LR25 and LR26):
xz at preset 9 on the non-repeating every-district day with every arm moving at each freeze
(``snowlight predict drill --frozen-day``), P7y's later ``ky`` pair in (LR-FE2 Q-L8 (c)).
Judged by that command and its CI step only, as the district day's: :func:`record` never
reads it, and never refuses, cuts, skips or delays a day for its size."""
ES_DECIMALS: Final = 4
"""Decimals of a shadow arm's chance between :data:`ES_COARSE` (give-up step (a) of lead
ruling LR25, the step the drill's worst case needs: 556,784 B xz at 6 decimals everywhere,
over the budget). A rounding there moves a row's log loss by under 5e-5 / 0.01 = 0.005 nats,
the G1 per-unit no-harm limit, and its Brier by under 1e-4 (the limit 0.002); the drill shows
the most it moved on the worst-case day."""
ES_COARSE: Final = (0.01, 0.99)
"""The chances (exclusive) a shadow arm keeps at :data:`ES_DECIMALS`; outside them, 6."""


def es_round(p: float) -> float:
    """A shadow arm's chance as its line keeps it (:data:`ES_DECIMALS` between
    :data:`ES_COARSE`, else :data:`ROUND`)."""
    low, high = ES_COARSE
    return round(p, ES_DECIMALS if low < p < high else ROUND)


ES_ROW_KEYS: Final[Mapping[str, str]] = {
    "l": "LEAID",
    "es": "each shadow arm's chance before publishing rounds it (:func:`es_round`: 4 decimals "
    "between 1% and 99%, else 6), in the order of its freeze "
    "header's ``arms``; null where the arm has no part for the district (M5y outside "
    "Kentucky's districts with a count)",
    "ky": "reserved for P7y (each-school 7.1): [the chance with P7y off, the served chance]; "
    "not written while P7y does not serve",
}
"""A shadow arms' line (kind ``frozen_es``). Its freeze header (``"k": "freeze"``) holds the
day, freeze, zone, its time, when it was taken, how late, the arms in order (``arms``), the
nightly fit they were worked out from (``fit``, its UTC time) and its line count (``rows``).
A line is written only for a district served an advisory or warning chance from the model at
the freeze, not said open; nothing else."""


def freeze_at(day: date, zone: str, name: str) -> datetime:
    """When freeze ``name`` of school day ``day`` is on ``zone``'s clock (UTC)."""
    for found, offset, at in FREEZES:
        if found == name:
            local = datetime.combine(day + timedelta(days=offset), at, tzinfo=ZoneInfo(zone))
            return local.astimezone(UTC)
    raise ValueError(f"no freeze {name}")


def finished_at(day: date, zones: Iterable[str] = ()) -> datetime:
    """When school day ``day`` is finished: the last zone's 06:30 freeze plus :data:`SETTLE`."""
    return max(freeze_at(day, zone, "d0_0630") for zone in {LAST_ZONE, *zones}) + SETTLE


# --- the index --------------------------------------------------------------------------------


@dataclass(slots=True)
class DayEntry:
    """One day of the folder."""

    zones: list[str] = field(default_factory=list)
    groups: dict[str, str] = field(default_factory=dict)
    """``zone|freeze`` to ``taken`` or ``missed``."""
    bytes: int = 0
    closed: str | None = None
    """When it finished (ISO), once a pass saw it finished; it is then offered."""
    held: dict[str, str] = field(default_factory=dict)
    """Database to the sha256 it holds of the day."""

    def as_json(self) -> dict[str, object]:
        return {
            "zones": self.zones,
            "groups": self.groups,
            "bytes": self.bytes,
            "closed": self.closed,
            "held": self.held,
        }

    @classmethod
    def of(cls, value: object) -> "DayEntry":
        if not isinstance(value, dict):
            return cls()
        return cls(
            zones=[str(z) for z in value.get("zones") or []],
            groups={str(k): str(v) for k, v in (value.get("groups") or {}).items()},
            bytes=int(value.get("bytes") or 0),
            closed=None if value.get("closed") is None else str(value["closed"]),
            held={str(k): str(v) for k, v in (value.get("held") or {}).items()},
        )


@dataclass(slots=True)
class Index:
    """``index.json``: the days kept, the days released, and whether the folder began afresh
    (no index was there: a first run or a lost cache) and was not yet restored."""

    days: dict[str, DayEntry] = field(default_factory=dict)
    done: dict[str, str] = field(default_factory=dict)
    fresh: bool = False

    def as_json(self) -> dict[str, object]:
        return {
            "schema": SCHEMA,
            "days": {key: entry.as_json() for key, entry in sorted(self.days.items())},
            "done": dict(sorted(self.done.items())),
            "fresh": self.fresh,
        }


def load_index(folder: Path) -> Index:
    """The folder's index; where there is none, or it does not read or is of another
    :data:`SCHEMA`, one made again from the day files there (:func:`_rebuilt`), fresh."""
    try:
        found = json.loads((folder / INDEX).read_bytes())
    except (OSError, ValueError):
        return _rebuilt(folder)
    if not isinstance(found, dict) or found.get("schema") != SCHEMA:
        return _rebuilt(folder)
    return Index(
        days={str(k): DayEntry.of(v) for k, v in (found.get("days") or {}).items()},
        done={str(k): str(v) for k, v in (found.get("done") or {}).items()},
        fresh=bool(found.get("fresh")),
    )


def save_index(folder: Path, index: Index) -> None:
    write_bytes_atomic(folder / INDEX, json.dumps(index.as_json(), sort_keys=True).encode())


def day_path(folder: Path, day: str) -> Path:
    return folder / f"{day}.jsonl"


@dataclass(frozen=True, slots=True)
class _Block:
    """One whole freeze of a day file: its (zone, freeze), taken or missed, how late it was
    taken, where it ends in the file and its lines."""

    group: tuple[str, str]
    how: str
    late: int
    end: int
    data: bytes


def _blocks(data: bytes) -> Iterator[_Block]:
    """The whole freezes of a day file in order (a header and every row it counts, or a missed
    line, each line whole and read), up to the first that is not (a torn write or a cut
    file)."""
    pos = 0
    start = 0
    head: dict[str, Any] | None = None
    left = 0
    while (end := data.find(b"\n", pos)) >= 0:
        line, pos = data[pos:end], end + 1
        try:
            value = json.loads(line)
        except ValueError:
            return
        if not isinstance(value, dict):
            return
        kind = value.get("k")
        if kind in {"freeze", "missed"}:
            if head is not None:
                return  # a freeze cut short
            start = pos - len(line) - 1
            group = (str(value.get("zone")), str(value.get("freeze")))
            if kind == "missed":
                yield _Block(group, "missed", LATE_NEVER, pos, data[start:pos])
                continue
            head, left = value, int(value.get("rows") or 0)
        elif head is None:
            return
        else:
            left -= 1
        if left <= 0:
            group = (str(head.get("zone")), str(head.get("freeze")))
            late = int(head.get("late_by_s") or 0)
            yield _Block(group, "taken", late, pos, data[start:pos])
            head = None


def _scan(data: bytes) -> tuple[int, dict[str, str]]:
    """The bytes of a day file up to its last whole freeze, and the freezes held there
    (``zone|freeze`` to ``taken`` or ``missed``; the first copy of each)."""
    good = 0
    groups: dict[str, str] = {}
    for block in _blocks(data):
        groups.setdefault("|".join(block.group), block.how)
        good = block.end
    return good, groups


def _rebuilt(folder: Path) -> Index:
    """An index made again from the day files of the folder (its own was lost, does not read
    or is of another schema): each day open, with the freezes its file holds whole and its
    bytes up to them (a pass cuts the rest and closes the day when it has finished); fresh, so
    the evidence step restores the finished days the folder lacks."""
    index = Index(fresh=True)
    try:
        paths = sorted(folder.glob("*.jsonl"))
    except OSError:
        return index
    for path in paths:
        try:
            date.fromisoformat(path.stem)
            data = path.read_bytes()
        except (OSError, ValueError):
            continue
        good, groups = _scan(data)
        if groups:
            zones = sorted({group.split("|", 1)[0] for group in groups})
            index.days[path.stem] = DayEntry(zones=zones, groups=groups, bytes=good)
    return index


def _repair(folder: Path, key: str, entry: DayEntry) -> bool:
    """Make a day file hold exactly what its index counts: a longer file (a pass stopped
    between the append and the index) is cut back to the count, so a freeze is never in the
    file twice; a shorter one (a cut cache) is cut back to its last whole freeze and the index
    then counts only the freezes held there (a lost one is taken again while due, else written
    missed). Whether the index lost a freeze."""
    path = day_path(folder, key)
    try:
        size = path.stat().st_size
    except OSError:
        lost = bool(entry.bytes or entry.groups)
        entry.bytes = 0
        entry.groups = {}
        return lost
    if size > entry.bytes:
        with path.open("r+b") as handle:
            handle.truncate(entry.bytes)
    elif size < entry.bytes:
        good, groups = _scan(path.read_bytes())
        with path.open("r+b") as handle:
            handle.truncate(good)
        entry.bytes = good
        entry.groups = groups
        return True
    return False


# --- one pass's rows --------------------------------------------------------------------------


class Reach(Protocol):
    def __call__(self, event: LiveEvent) -> npt.NDArray[np.int64]: ...


@dataclass(frozen=True, slots=True)
class PassInputs:
    """What a pass served and made it from (the pass's own objects, read only)."""

    made: PredictionsFile
    model: ServeModel
    classes: npt.NDArray[np.int64]
    after: Mapping[date, frozenset[int]]
    forecasts: Forecasts
    events: Sequence[LiveEvent]
    """The alerts counted (the pass's alert memory)."""
    watches: Sequence[LiveEvent]
    """The active feed's heads-ups (watches among them)."""
    reach: Reach
    """The schools an event reaches (heights applied)."""
    reach_all: Reach
    """The schools an event's zones hold (for watches)."""
    window: Window
    shown: Callable[[], str | None]
    """Why the file's chances are not the public ones at the pass (``not_public``,
    ``not_shown`` or ``unconfirmed``: see :data:`ROW_KEYS`), or ``None`` where they are; asked
    once, and only by a pass that takes a freeze."""
    run_id: str | None
    code_sha: str | None
    live_score_sha256: str
    adjusted: bool
    """Whether the file applied the forecast adjustment (a regular file, adjusting, at a fit
    with reasons, and the reasons' terms off): only then does a row say what it read."""
    maker: str = "model"
    """What made the file's chances: ``model`` (the regular pass) or ``outlook``. An outlook
    file's rows hold what it published, not the regular model's level, offset or terms."""
    noted: Mapping[tuple[int, date], Noted] | None = None
    """The class order cap and terms of each adjusted district-day as the file applied them
    (``None``, or a day it lacks: worked out again)."""
    shadows: Sequence["Shadow"] = ()
    """The shadow variants of the live switch's terms that freeze one, each at its freeze
    (predict-next TIMING-AUTO)."""
    heads: Sequence["Head"] = ()
    """Every live switch term: the arm it serves and its key (every header's ``switch``)."""
    es: "EsArms | None" = None
    """The shadow arms (each-school P6a, :mod:`snowlight.predict.lines`), written to the folder
    ``es/`` beside the day (kind ``frozen_es``); ``None``: none written. Nothing served reads
    them, and the district day is written the same with or without them."""
    trial: str | None = None
    """The trial's state that pass where the file served C on any district (stage 2: ``C``, or
    ``A`` and why), the header's ``trial``; ``None`` (every pass before a switch) writes none, so
    the record is byte for byte as before."""
    trial_a: Mapping[tuple[int, date], Forecast] = field(default_factory=dict)
    """Stage 3: A's own day of each cell of the file that took the trial's step, as the pass made
    it before the step (empty while switch.json says A): each row's A fields are read from here,
    never from the day shown."""
    cold: ColdBefore = NO_COLD
    """What came before each extreme cold warning day and how cold its morning is forecast to
    feel, as the pass served it (:mod:`snowlight.predict.cold_days`); read only where the model
    holds the cold starts."""
    bare: BareDays = field(default_factory=BareDays)
    """The file's days without the districts' own parts (a row's ``prb``)."""
    mornings: Mapping[tuple[int, int], Morning] = field(default_factory=dict)
    """The very cold mornings by district index and the day's place among the file's days, those
    under an extreme cold warning too (a row's ``cm``)."""


class EsArms(Protocol):
    """The shadow arms a pass scores (:class:`snowlight.predict.lines.Shadow`)."""

    @property
    def arms(self) -> tuple[str, ...]:
        """The arms, in the order each line's ``es`` holds them."""
        ...

    @property
    def fit(self) -> str | None:
        """When the nightly fit the arms come from was made (UTC, ISO), or ``None``."""
        ...

    def lines(self, rows: Sequence[Mapping[str, object]]) -> list[dict[str, object]]:
        """The shadow lines (:data:`ES_ROW_KEYS`) of a freeze's district rows."""
        ...


@dataclass(frozen=True, slots=True)
class Head:
    """One live switch term at the pass, as each header names it: the arm served and the key
    its rows count under."""

    name: str
    arm: str
    sha256: str
    model_sha256: str


@dataclass(frozen=True, slots=True)
class Shadow:
    """One live switch term's shadow at the pass (:attr:`snowlight.predict.live_switch.Term.
    shadow`): the arm served and the forecast adjustment's settings under each arm (``off``,
    ``on``) for the variant ``key`` of each served row of ``classes`` at ``freeze``."""

    name: str
    key: str
    freeze: str
    classes: frozenset[str]
    arm: str
    settings: tuple[AdjustSettings, AdjustSettings]


@dataclass(frozen=True, slots=True)
class Taken:
    """One freeze a pass wrote: its day, name, how many zones and rows, the most late, missed
    zones."""

    day: str
    freeze: str
    zones: int
    rows: int
    late_s: int
    missed: int
    served: int
    shadow: tuple[tuple[str, int | str], ...] = ()
    """Each shadow variant written at the freeze: its key and the rows holding one, or why
    every row's is ``None``."""
    es: int | str | None = None
    """The shadow arms' lines written at the freeze (kind ``frozen_es``), why none were (an
    error's kind: the district day was written all the same), or ``None``: no arms."""


def _r(value: float | None, digits: int = ROUND) -> float | None:
    if value is None or not math.isfinite(value):
        return None
    return round(float(value), digits)


def _iso(at: datetime | None) -> str | None:
    return None if at is None else at.astimezone(UTC).isoformat()


@dataclass(slots=True)
class _Alerts:
    begin: datetime
    end: datetime | None
    heights: bool


def _school_district(model: ServeModel) -> npt.NDArray[np.int64]:
    found = np.full(len(model.directory.points), -1, dtype=np.int64)
    for index, schools in enumerate(model.eligible):
        found[schools] = index
    return found


def _alert_spans(
    inputs: PassInputs,
    d: int,
    day: date,
    wanted: npt.NDArray[np.bool_],
    owner: npt.NDArray[np.int64],
) -> dict[int, _Alerts]:
    """Per district (of ``wanted``), the span of the alerts of its class that count for it on
    ``day`` and whether one names heights."""
    model = inputs.model
    now = inputs.made.generated_at
    spans: dict[int, _Alerts] = {}
    checked: dict[tuple[int, str], bool] = {}
    for e, item in enumerate(inputs.events):
        weather = item.event.weather
        if weather is None:
            continue
        reached = owner[inputs.reach(item)]
        for i in np.unique(reached[reached >= 0]).tolist():
            if not wanted[i] or int(inputs.classes[i, d]) != int(weather):
                continue
            zone = model.time_zone[i]
            key = (e, zone)
            if key not in checked:
                checked[key] = counts(item.event, day, zone, inputs.window, now)
            if not checked[key]:
                continue
            found = spans.get(i)
            end = item.event.end
            if found is None:
                spans[i] = _Alerts(item.event.start, end, item.elevation is not None)
                continue
            found.begin = min(found.begin, item.event.start)
            found.end = None if found.end is None or end is None else max(found.end, end)
            found.heights = found.heights or item.elevation is not None
    return spans


def _watches(
    inputs: PassInputs, day: date, wanted: npt.NDArray[np.bool_], owner: npt.NDArray[np.int64]
) -> dict[int, str]:
    """Per district (of ``wanted``), the strongest watch of the active feed reaching it whose
    span meets its window on ``day``."""
    model = inputs.model
    now = inputs.made.generated_at
    watches: dict[int, tuple[int, str]] = {}
    for item in inputs.watches:
        heads = item.event.heads_up
        if not heads or not heads.label.endswith("_watch") or item.event.issued > now:
            continue
        reached = owner[inputs.reach_all(item)]
        for i in np.unique(reached[reached >= 0]).tolist():
            if not wanted[i]:
                continue
            start, end = inputs.window.span(day, model.time_zone[i])
            event = item.event
            if not (event.start < end and (event.end is None or event.end > start)):
                continue
            if i not in watches or int(heads) < watches[i][0]:
                watches[i] = (int(heads), heads.label)
    return {i: label for i, (_, label) in watches.items()}


def _calm(base: StateRecordBase | AfterHighBase) -> bool:
    """Whether a base of the day after a closing names no alert: the day has no alert class."""
    return base.alert is None and base.weather is None


def _unrounded(  # noqa: PLR0913, PLR0917 - the model, the cell, what was served and how
    model: ServeModel,
    i: int,
    k: int,
    item: Forecast,
    detail: AdjustDetail | None,
    kinds: set[str],
) -> tuple[float | None, float | None]:
    """The chance of no school and of a delay before publishing rounded them, where the pass's
    model says (``None``: the file's lines come from elsewhere, so it is not known here). A day
    served from a state's record (of the day after, of an alert class, or of a storm over the days
    off) has the record's share and late start; one that follows its forecast high, the rule's."""
    base = item.why.base
    record: AfterRecord | AlertLevel | HighStart | None = None
    # A day held up by a floor has that floor's share and its own class's late-start share.
    floor = (isinstance(base, StateRecordBase) and base.floor is not None) or (
        isinstance(base, AfterHighBase) and not _calm(base)
    )
    if isinstance(base, StateRecordBase):
        # An ice storm or blizzard warning day at the record's advisory days' share (its floor),
        # or an alert day at the record of the day after's (the day after's floor), has that
        # share and its own class's late-start share.
        weather = WeatherClass.ADVISORY if floor else SITUATIONS[k].weather
        record = (
            model.after_record.get(i)
            if (base.alert is None and base.weather is None) or base.floor == "day_after"
            else model.alert_record.get(i, {}).get((int(weather), base.after))
        )
    elif isinstance(base, DaysOffBase):
        by_storm = model.days_off_record.get(i, {})
        record = next((r for w, r in by_storm.items() if DAYS_OFF_STORM[w] == base.storm), None)
    elif isinstance(base, AfterHighBase) and model.after_high is not None:
        record = model.after_high.start(i, base.high)
    q_rate = (
        record.q_rate
        if record is not None and not floor
        else float(model.q_rate[i, k])
        if model.q_rate.size
        else math.nan
    )
    settings = model.artifact.settings
    if "said_open" in kinds:
        return item.p_no_school, 0.0
    if not kinds:
        raw = (
            record.level
            if record is not None
            else float(model.p_rate[i, k])
            if model.p_rate.size
            else math.nan
        )
        shown = min(max(round(raw, 2), settings.floor), settings.ceiling)
        if not math.isfinite(raw) or round(shown * 100) != round(item.p_no_school * 100):
            return None, None
        return raw, (1.0 - item.p_no_school) * q_rate
    if detail is not None and detail.raw is not None and kinds <= ADJUST_KINDS:
        shown = min(max(round(detail.raw, 2), settings.floor), settings.ceiling)
        if round(shown * 100) == round(item.p_no_school * 100):
            return detail.raw, (1.0 - item.p_no_school) * q_rate
    return None, None


@dataclass(frozen=True, slots=True)
class _Bare:
    """A row's day without its district's own part: the chance of no school before publishing
    rounds it (``None``: not known), and the forecast adjustment's terms on it."""

    p_raw: float | None
    detail: AdjustDetail | None


def _bare(
    inputs: PassInputs,
    plain: ServeModel | None,
    cell: tuple[int, int, date],
    started: ColdDay | None = None,
) -> _Bare | None:
    """The day without the district's own part (:class:`~snowlight.predict.serve.BareDays`), read
    as the day served is (:func:`_unrounded`, or ``started`` where it starts at the cold start);
    ``None`` where the file's own is that (``plain``: the model the day would have been served
    from). A failure is "not known": the row then gives no fit or score a chance the part is in,
    and no freeze is lost to it."""
    i, k, day = cell
    if plain is None:
        return None
    try:
        item = inputs.bare.day(i, day)
        if item is None:
            return None
        kinds = {str(reason.kind) for reason in item.why.reasons}
        read = inputs.adjusted and "said_open" not in kinds
        detail = adjust_detail(plain, i, k, day, inputs.forecasts) if read else None
        if isinstance(item.why.base, ColdStartBase) and "said_open" not in kinds:
            return _Bare(None if started is None else started.level, detail)
        return _Bare(_unrounded(plain, i, k, item, detail, kinds)[0], detail)
    except (ArithmeticError, LookupError, TypeError, ValueError):
        return _Bare(None, None)


def _minutes(at: datetime, day: date) -> int:
    """Minutes from ``day``'s 00:00 UTC to ``at`` (a period's bound in a row)."""
    return round((at - datetime.combine(day, time(0), tzinfo=UTC)).total_seconds() / 60)


def _forecast_json(detail: AdjustDetail, day: date) -> dict[str, object] | None:
    found = detail.forecast
    if found is None:
        return None
    value: dict[str, object] = {
        "sn": _r(found.snow, SNOW_ROUND),
        "cm": _r(found.snow_commute, SNOW_ROUND),
        "bb": _r(found.snow_bus, SNOW_ROUND),
        "pp": [
            [_minutes(p.start, day), _minutes(p.end, day), _r(p.snow, SNOW_ROUND)]
            for p in found.snow_parts
        ],
        "ice": _r(found.ice, ICE_ROUND),
        "fl": found.feels,
        "code": found.code,
        "rt": _iso(found.run_time),
    }
    return {key: v for key, v in value.items() if v is not None}


def _terms_json(detail: AdjustDetail) -> dict[str, object] | None:
    parts = detail.parts
    if parts is None:
        return None
    found: dict[str, object] = {
        "raw": [_r(v, TERM_ROUND) for v in parts.raw],
        "lo": _r(parts.low, TERM_ROUND),
        "hi": _r(parts.high, TERM_ROUND),
    }
    clamped = [int(abs(a - b) > CLAMPED) for a, b in zip(parts.raw, parts.bounded, strict=True)]
    if any(clamped):
        found["b"] = [_r(v, TERM_ROUND) for v in parts.bounded]
        found["cl"] = clamped
    return found


def _terms_read(value: object) -> Mapping[str, Any] | None:
    """A row's terms as the reader gives them: ``raw``, ``b``, ``cl``, ``lo`` and ``hi`` each
    (a row keeps ``b`` and ``cl`` only where a term was clamped)."""
    if not isinstance(value, dict):
        return None
    raw = list(value.get("raw") or ())
    return {
        "raw": raw,
        "b": list(value.get("b") or raw),
        "cl": list(value.get("cl") or [0] * len(raw)),
        "lo": value.get("lo"),
        "hi": value.get("hi"),
    }


def _cold_fields(
    inputs: PassInputs, model: ServeModel, cell: tuple[int, int], day: date
) -> tuple[ColdDay | None, list[object]]:
    """An extreme cold warning day as the pass started it (``None``: its state's record serves it,
    or nothing is known of the place), and its row's ``cd``."""
    starts, cold = model.cold, inputs.cold
    assert starts is not None  # noqa: S101 - asked only where the model holds them
    closed = cell[0] in inputs.after.get(day, frozenset())
    kind = Before(closed=True, first=False) if closed else cold.districts.get(cell, Before())
    feels = cold.feels.get(cell)
    found = starts.day(cell[0], kind, feels)
    start = None if found is None else _r(found.start)
    return found, [int(kind.first), kind.went, int(closed), feels, start]


COLD_OUT: Final[Mapping[str | None, int]] = {None: 0, "advisory": 1, "over": 2}
"""How a row's ``cm`` says the cold weather advisory (``Morning.out``)."""


def _morning_fields(morning: Morning) -> list[object]:
    """A very cold morning as its row keeps it (:data:`ROW_KEYS` ``cm``)."""
    return [
        morning.feels, _r(morning.n, MORNINGS_ROUND), _r(morning.start, START_ROUND),
        COLD_OUT[morning.out], morning.earlier, morning.how,
    ]  # fmt: skip


def _row(  # noqa: PLR0912, PLR0913, PLR0915, PLR0917 - one district's fields, each where it applies
    inputs: PassInputs,
    i: int,
    d: int,
    day: date,
    offsets: npt.NDArray[np.float64],
    spans: Mapping[int, _Alerts],
    watches: Mapping[int, str],
    hidden: str | None,
    arms: Sequence[tuple["Shadow", "ArmModels | None", Mapping[int, float | None]]] = (),
) -> dict[str, object]:
    made = inputs.made
    weather = WeatherClass(int(inputs.classes[i, d]))
    after = i in inputs.after.get(day, frozenset())
    # On one of the record's days off, a district whose state's record serves its alert days
    # serves its class levels (serve.forecast_file): its fields read the class's model there. So
    # they do the model without its own part where the morning is served from that one.
    model = served_from(inputs.model, i, day, weather, after=after)
    row: dict[str, object] = {"l": model.directory.district_ids[i]}
    shown = made.districts[i].days[d] if i < len(made.districts) else None
    # A's chain (P-B3): every field below is A's, from the pass's own A day where the day took
    # the step (stage 3), else read through the step; a day C served also keeps the chance
    # shown (``pc``) and the step's points (``tr``). No read fails (S3, trial_guard): a fault
    # reads the day as it is where it has no step, and writes no A field where it may have one.
    kept = inputs.trial_a.get((i, day)) if isinstance(shown, Forecast) else None
    item = (
        trial_guard.a_day("the frozen row", shown, without_trial, kept)
        if isinstance(shown, Forecast)
        else shown
    )
    if item is None:
        row.update(s=0, why="trial_unread", v={})
        return row
    if not isinstance(item, Forecast):
        row.update(s=0, why="no_chance", v={})
        return row
    row["s"] = 1 if hidden is None else 0
    if hidden is not None:
        row["why"] = hidden
    started: ColdDay | None = None
    if model.cold is not None and (
        weather is WeatherClass.COLD or isinstance(item.why.base, ColdStartBase)
    ):
        started, row["cd"] = _cold_fields(inputs, model, (i, d), day)
        if getattr(item.why.base, "weather", None) == "advisory":
            # The winter advisory beside the cold gave the chance: from the model such a day is
            # served from.
            weather = WeatherClass.ADVISORY
            model = served_from(inputs.model, i, day, weather, after=after)
    # A day served from a state's record of the day after is one, by the record's calendar; an
    # alert day served from a state's record is a later day as its base says; an alert day at the
    # day after's floor is its class's day, after a day off as the site's calendar says. A day
    # that follows its forecast high is read as the record of the day after's.
    base = item.why.base
    on_record = isinstance(base, StateRecordBase | AfterHighBase) and _calm(base)
    situation = (
        Situation.of(weather, base.after)
        if isinstance(base, StateRecordBase) and not on_record and base.floor != "day_after"
        else Situation.of(weather, on_record or after)
    )
    k = SITUATION_POSITION[situation.key]
    kinds: set[str] = {str(reason.kind) for reason in item.why.reasons}
    regular = inputs.maker == "model"
    detail = (
        adjust_detail(model, i, k, day, inputs.forecasts, inputs.noted)
        if regular and inputs.adjusted and "said_open" not in kinds
        else None
    )
    p_raw, q_raw = _unrounded(model, i, k, item, detail, kinds) if regular else (None, None)
    if regular and isinstance(base, ColdStartBase) and "said_open" not in kinds:
        # A cold start's own share (:meth:`ColdDay.level`), not its class's rate at the place.
        p_raw, q_raw = (
            (None, None)
            if started is None
            else (started.level, (1.0 - item.p_no_school) * started.q_rate)
        )
    by_cold = isinstance(base, ColdMorningBase)
    if by_cold:
        p_raw = q_raw = None  # the cold's chance, never the model's: nothing learns from it
    bare = _bare(inputs, model.plain, (i, k, day), started) if regular and not by_cold else None
    if bare is not None:
        if bare.p_raw is None:
            p_raw = None  # not known without the part: no fit or score is given it with the part
        elif p_raw is not None and _r(bare.p_raw) != _r(p_raw):
            row["prb"] = _r(bare.p_raw)
    morning = inputs.mornings.get((i, d))
    if morning is not None:
        row["cm"] = _morning_fields(morning)
    klass = CLASS_OF_WEATHER.get(int(weather), "none")
    row.update(p=item.p_no_school, q=item.p_delay, pr=_r(p_raw), qr=_r(q_raw))
    row.update(sit=situation.key, c=klass, ak=ALERT_KIND.get(weather), b=item.why.base.kind)
    if isinstance(item.why.base, ClassBase):
        row["pts"] = item.why.base.points
        if regular and model.p_rate.size:
            row["lv"] = _r(float(model.p_rate[i, k]))
    if isinstance(base, AfterHighBase):
        row["hi"] = base.high
    if regular and klass in CLASSES:
        row["o"] = _r(float(offsets[i, CLASSES.index(klass)]), TERM_ROUND)
    if item.why.reasons:
        row["rs"] = [[reason.kind, reason.points] for reason in item.why.reasons]
    step = (
        trial_guard.total("the frozen row's step", None, trial_line, shown)
        if isinstance(shown, Forecast)
        else None
    )
    if kept is not None and isinstance(shown, Forecast):
        shown_pc = round(shown.p_no_school * 100)  # the step from memory: C less A as made
        row.update(pc=shown_pc, tr=shown_pc - round(kept.p_no_school * 100))
    elif step is not None and isinstance(shown, Forecast):
        row.update(pc=round(shown.p_no_school * 100), tr=step.points)
    if "said_open" in kinds:
        row["sa"] = 1
    if detail is not None:
        row.update(_read_fields(detail, day, kinds))
    span = spans.get(i)
    if span is not None:
        row.update(ab=_iso(span.begin), ae=_iso(span.end), h=int(span.heights))
    if i in watches:
        row["wa"] = watches[i]
    variants: dict[str, object] = {}
    if regular and hidden is None and inputs.adjusted:
        for shadow, models, other in arms:
            if klass not in shadow.classes:
                continue
            # The arms stand on the class's levels: a day from its state's own, or from its very
            # cold morning, has none.
            values = (
                None
                if models is None or model.own_level or by_cold
                else _arm_values(
                    inputs, shadow, models, bare.detail if bare else detail, (i, k, day), other
                )
            )
            variants[shadow.key] = (
                [_r(v) for v in values] if values is not None and None not in values else None
            )
    row["v"] = variants
    return {key: value for key, value in row.items() if value is not None}


type ArmModels = tuple[ServeModel, ServeModel]


def _arm_values(  # noqa: PLR0913, PLR0917 - the pass, the shadow, the row and its cell
    inputs: PassInputs,
    shadow: Shadow,
    models: ArmModels,
    detail: AdjustDetail | None,
    cell: tuple[int, int, date],
    other: Mapping[int, float | None] | None = None,
) -> list[float | None]:
    """Each arm's chance of a row (:func:`snowlight.predict.serve.arm_chance`): the served
    arm's from the row's own detail where it has one (the terms the file applied: the same
    numbers :func:`~snowlight.predict.serve.arm_chance` works out again), the other from
    ``other`` (the freeze's rows worked out at once under its settings,
    :func:`~snowlight.predict.serve.arm_chances`) where it holds the row, else worked out
    here."""
    i, k, day = cell
    found: list[float | None] = []
    for arm, model in zip(("off", "on"), models, strict=True):
        if arm != shadow.arm and other is not None and i in other:
            found.append(other[i])
        elif arm != shadow.arm or detail is None:
            found.append(arm_chance(model, i, k, day, inputs.forecasts))
        elif detail.forecast is None:
            found.append(None)
        elif detail.raw is not None:
            found.append(detail.raw)
        else:
            found.append(float(model.p_rate[i, k]) if model.p_rate.size else detail.level)
    return found


def _other_arm(  # noqa: PLR0913, PLR0917 - the pass, the shadow and the freeze's rows
    inputs: PassInputs,
    shadow: Shadow,
    models: ArmModels,
    d: int,
    day: date,
    zone_rows: Mapping[str, list[int]],
) -> dict[int, float | None]:
    """The arm not served of every row of the freeze of a class the shadow scores, worked out
    at once (:func:`snowlight.predict.serve.arm_chances`), by district index."""
    model = models[1] if shadow.arm == "off" else models[0]
    made, after = inputs.made, inputs.after.get(day, frozenset())
    picked: list[int] = []
    cells: list[tuple[int, int]] = []
    for indexes in zone_rows.values():
        for i in indexes:
            item = made.districts[i].days[d] if i < len(made.districts) else None
            weather = WeatherClass(int(inputs.classes[i, d]))
            if not isinstance(item, Forecast):
                continue
            if CLASS_OF_WEATHER.get(int(weather), "none") not in shadow.classes:
                continue
            picked.append(i)
            cells.append((i, SITUATION_POSITION[Situation.of(weather, i in after).key]))
    values = arm_chances(model, cells, day, inputs.forecasts)
    return dict(zip(picked, values, strict=True))


def _scored(model: ServeModel) -> ServeModel:
    """The model the shadow arms are scored on: the pass's, without the districts' own parts."""
    return model.plain or model


_SHADOW_FOR: list[tuple[ServeModel, str, ArmModels | None, str | None]] = []
"""Each shadow's two arm models of the last model, built (and parity checked) once per model,
or why there are none."""
DIFFER: Final = "even factors differ by arm"
NOT_AN_ARM: Final = "the served settings are not the served arm's"


def _held(rows: Sequence[Mapping[str, object]], key: str) -> int:
    """The rows holding a shadow variant ``key`` with both arms' chances."""
    found = 0
    for row in rows:
        variants = row.get("v")
        if isinstance(variants, dict) and isinstance(variants.get(key), list):
            found += 1
    return found


def _arm_models(model: ServeModel, shadow: Shadow) -> tuple[ArmModels | None, str | None]:
    """The pass's model with each arm's settings in its anchor (its usual and G6 shared), or
    ``None`` and why: the arms' even factors differ in a zone holding a solved district (the
    shared usual would not be the shadow arm's: :func:`snowlight.predict.serve.arms_agree`),
    or the model's settings are not the served arm's (so ``v[served]`` would not be its own
    chance); ``None`` and no reason where the model adjusts nothing."""
    for known, name, models, reason in _SHADOW_FOR:
        if known is model and name == shadow.name:
            return models, reason
    anchor = model.anchor
    found: ArmModels | None = None
    why: str | None = None
    if anchor is not None and anchor.adjust is not None:
        off, on = shadow.settings
        if anchor.adjust != (on if shadow.arm == "on" else off):
            why = NOT_AN_ARM
        elif not arms_agree(model, off, on):
            why = DIFFER
        else:
            found = (
                replace(model, anchor=replace(anchor, adjust=off)),
                replace(model, anchor=replace(anchor, adjust=on)),
            )
    kept = [item for item in _SHADOW_FOR if item[0] is model and item[1] != shadow.name]
    _SHADOW_FOR[:] = [*kept, (model, shadow.name, found, why)]
    return found, why


_MADE_FOR: list[tuple[ServeModel, npt.NDArray[np.float64], npt.NDArray[np.int64]]] = []
"""The last model's exposure offsets and school owners, worked out once per model (a pass
keeps its model until the directory or the artifact changes)."""


def _of_model(model: ServeModel) -> tuple[npt.NDArray[np.float64], npt.NDArray[np.int64]]:
    for known, offsets, owner in _MADE_FOR:
        if known is model:
            return offsets, owner
    offsets, owner = exposure_offsets(model), _school_district(model)
    _MADE_FOR[:] = [(model, offsets, owner)]
    return offsets, owner


def _read_fields(detail: AdjustDetail, day: date, kinds: set[str]) -> dict[str, object]:
    """What a row says the forecast adjustment read (``fr``, ``f``, ``t``)."""
    if detail.forecast is not None:
        return {"fr": "read", "f": _forecast_json(detail, day), "t": _terms_json(detail)}
    return {"fr": "kept" if kinds and kinds <= ADJUST_KINDS else "none"}


def _lines(
    inputs: PassInputs,
    day: date,
    zone_rows: Mapping[str, list[int]],
    hidden: str | None,
    name: str = "",
) -> dict[str, list[dict[str, object]]]:
    made = inputs.made
    d = made.days.index(day)
    wanted = np.zeros(len(inputs.model.directory.district_ids), dtype=np.bool_)
    for indexes in zone_rows.values():
        wanted[indexes] = True
    offsets, owner = _of_model(inputs.model)
    spans = _alert_spans(inputs, d, day, wanted, owner)
    watches = _watches(inputs, day, wanted, owner)
    arms: list[tuple[Shadow, ArmModels | None, Mapping[int, float | None]]] = []
    for shadow in inputs.shadows:
        if shadow.freeze != name or inputs.maker != "model":
            continue
        models = _arm_models(_scored(inputs.model), shadow)[0]
        other: Mapping[int, float | None] = {}
        if models is not None and hidden is None and inputs.adjusted:
            other = _other_arm(inputs, shadow, models, d, day, zone_rows)
        arms.append((shadow, models, other))
    return {
        zone: [_row(inputs, i, d, day, offsets, spans, watches, hidden, arms) for i in indexes]
        for zone, indexes in zone_rows.items()
    }


def _dumps(value: Mapping[str, object]) -> bytes:
    return json.dumps(value, separators=(",", ":"), sort_keys=True).encode() + b"\n"


def record(inputs: PassInputs, folder: Path = FOLDER) -> list[Taken]:  # noqa: PLR0912, PLR0915
    """Take every freeze due at the pass (see the module), close the days that finished, and
    write them; what was written, per day and freeze.

    Raises:
        OSError, ValueError: the folder does not write (the caller logs it; nothing served
            changes).
    """
    made, model = inputs.made, inputs.model
    now = made.generated_at
    folder.mkdir(parents=True, exist_ok=True)
    index = load_index(folder)
    by_zone: dict[str, list[int]] = {}
    for i, zone in enumerate(model.time_zone):
        by_zone.setdefault(zone, []).append(i)
    for day in made.days:
        key = day.isoformat()
        if not is_school_day(day) or key in index.done:
            continue
        if key not in index.days and now >= finished_at(day, by_zone):
            continue  # first seen once finished (a lost folder): nothing left to take
        entry = index.days.setdefault(key, DayEntry())
        entry.zones = sorted(set(entry.zones) | set(by_zone))
    written: dict[tuple[str, str], list[int]] = {}
    variants: dict[tuple[str, str], dict[str, int | str]] = {}
    shown: list[str | None] = []
    # each day's shadow arms work in order: a missed freeze's line, or a taken freeze's header
    # and rows, whose arms are computed only once the district day is written
    es_out: dict[str, list[bytes | tuple[dict[str, object], list[dict[str, object]]]]] = {}
    es_said: dict[tuple[str, str], int | str] = {}

    def hidden() -> str | None:
        if not shown:
            shown.append(inputs.shown())
        return shown[0]

    for key, entry in sorted(index.days.items()):
        if _repair(folder, key, entry) and entry.closed is not None:
            entry.closed = None  # a finished day that lost a freeze: closed again below
            entry.held = {}
        if entry.closed is not None:
            continue
        day = date.fromisoformat(key)
        take: dict[str, list[tuple[str, datetime]]] = {}
        out: list[bytes] = []
        for zone in entry.zones:
            for name in NAMES:
                group = f"{zone}|{name}"
                if group in entry.groups:
                    continue
                at = freeze_at(day, zone, name)
                if now < at:
                    continue
                if now - at > LATE_MAX or day not in made.days or zone not in by_zone:
                    out.append(_missed(day, zone, name, at, len(by_zone.get(zone, ())), now))
                    if inputs.es is not None:
                        es_out.setdefault(key, []).append(out[-1])
                    entry.groups[group] = "missed"
                    count = written.setdefault((key, name), [0, 0, 0, 0, 0])
                    count[3] += 1
                    continue
                take.setdefault(name, []).append((zone, at))
        for name, zones in take.items():
            why = hidden()
            lines = _lines(inputs, day, {zone: by_zone[zone] for zone, _ in zones}, why, name)
            count = written.setdefault((key, name), [0, 0, 0, 0, 0])
            for zone, at in zones:
                rows = lines[zone]
                late = round((now - at).total_seconds())
                head = _header(inputs, day, zone, name, at, late, len(rows), why)
                out.append(_dumps(head))
                out.extend(_dumps(row) for row in rows)
                if inputs.es is not None:
                    es_out.setdefault(key, []).append((head, rows))
                entry.groups[f"{zone}|{name}"] = "taken"
                count[0] += 1
                count[1] += len(rows)
                count[2] = max(count[2], late)
                count[4] += sum(1 for row in rows if row.get("s") == 1)
                for shadow in inputs.shadows:
                    if shadow.freeze == name and inputs.maker == "model":
                        tally = variants.setdefault((key, name), {})
                        why = _arm_models(_scored(inputs.model), shadow)[1]
                        had = tally.get(shadow.key, 0)
                        tally[shadow.key] = (
                            why
                            if why is not None
                            else (had if isinstance(had, int) else 0) + _held(rows, shadow.key)
                        )
        if now >= finished_at(day, entry.zones):
            for zone in entry.zones:
                for name in NAMES:
                    group = f"{zone}|{name}"
                    if group not in entry.groups:
                        at = freeze_at(day, zone, name)
                        out.append(_missed(day, zone, name, at, len(by_zone.get(zone, ())), now))
                        if inputs.es is not None:
                            es_out.setdefault(key, []).append(out[-1])
                        entry.groups[group] = "missed"
                        written.setdefault((key, name), [0, 0, 0, 0, 0])[3] += 1
            entry.closed = finished_at(day, entry.zones).isoformat()
        if out:
            data = b"".join(out)
            with day_path(folder, key).open("ab") as handle:
                handle.write(data)
            entry.bytes += len(data)
    save_index(folder, index)
    if inputs.es is not None:  # after the district day is written: it never waits on the arms
        try:
            blocks: dict[str, list[bytes]] = {}
            for key, work in es_out.items():
                found = blocks.setdefault(key, [])
                for item in work:
                    if isinstance(item, bytes):
                        found.append(item)
                    else:
                        _es_block(inputs.es, item[0], item[1], found, es_said, key)
            _write_es(folder / ES_FOLDER.name, index, blocks)
        except Exception as error:  # the district day is saved: the arms' kind never undoes it
            es_said = {group: type(error).__name__ for group in written}
    return [
        Taken(
            day, name, c[0], c[1], c[2], c[3], c[4],
            tuple(sorted(variants.get((day, name), {}).items())),
            None if inputs.es is None else es_said.get((day, name), 0),
        )
        for (day, name), c in sorted(written.items())
    ]  # fmt: skip


def _es_block(  # noqa: PLR0913, PLR0917 - the arms, the freeze and where its lines go
    es: EsArms,
    head: Mapping[str, object],
    rows: Sequence[Mapping[str, object]],
    out: list[bytes],
    said: dict[tuple[str, str], int | str],
    key: str,
) -> None:
    """One freeze's shadow arms block (its header and :data:`ES_ROW_KEYS` lines) into ``out``,
    counted in ``said``; an arm that raises writes the freeze's header with no line and says
    the error's kind (the district day is written all the same)."""
    group = (key, str(head["freeze"]))
    try:
        lines = es.lines(rows)
    except Exception as error:  # an arm never touches the district day
        lines, said[group] = [], type(error).__name__
    else:
        had = said.get(group, 0)
        said[group] = (had if isinstance(had, int) else 0) + len(lines)
    found: dict[str, object] = {
        "k": "freeze",
        "day": head["day"],
        "freeze": head["freeze"],
        "zone": head["zone"],
        "at": head["at"],
        "late_by_s": head["late_by_s"],
        "generated_at": head.get("generated_at"),
        "arms": list(es.arms),
        "fit": es.fit,
        "rows": len(lines),
    }
    out.append(_dumps({k: v for k, v in found.items() if v is not None}))
    out.extend(_dumps(line) for line in lines)


def _write_es(folder: Path, index: Index, out: Mapping[str, list[bytes]]) -> None:
    """Append each day's shadow arms blocks to the folder ``es/`` and keep its index in step
    with the district day's: the same zones and freezes, closed when it closes, never cut or
    refused for its size."""
    folder.mkdir(parents=True, exist_ok=True)
    mine = load_index(folder)
    for key, entry in sorted(index.days.items()):
        had = mine.days.get(key)
        if had is None and key not in out:
            continue
        found = mine.days.setdefault(key, DayEntry())
        _repair(folder, key, found)
        data = b"".join(out.get(key, ()))
        if data:
            with day_path(folder, key).open("ab") as handle:
                handle.write(data)
            found.bytes += len(data)
            found.groups.update(_scan(data)[1])
        found.zones = sorted(set(found.zones) | set(entry.zones))
        if entry.closed is not None and found.closed is None:
            found.closed = entry.closed
    save_index(folder, mine)


def _header(  # noqa: PLR0913, PLR0917 - the pass, the freeze and its counts
    inputs: PassInputs,
    day: date,
    zone: str,
    name: str,
    at: datetime,
    late: int,
    rows: int,
    hidden: str | None,
) -> dict[str, object]:
    found: dict[str, object] = {
        "k": "freeze",
        "day": day.isoformat(),
        "freeze": name,
        "zone": zone,
        "at": _iso(at),
        "late_by_s": late,
        "generated_at": _iso(inputs.made.generated_at),
        "run_id": inputs.run_id,
        "code_sha": inputs.code_sha,
        "live_score_sha256": inputs.live_score_sha256,
        "public": hidden is None,
        "why": hidden,
        "maker": None if inputs.maker == "model" else inputs.maker,
        "rows": rows,
        "trial": inputs.trial,
        "switch": {
            head.name: {"arm": head.arm, "sha256": head.sha256, "model_sha256": head.model_sha256}
            for head in inputs.heads
        }
        or None,
    }
    return {key: value for key, value in found.items() if value is not None}


def _missed(  # noqa: PLR0913, PLR0917 - the freeze and the districts it would have held
    day: date, zone: str, name: str, at: datetime, districts: int, now: datetime
) -> bytes:
    return _dumps(
        {
            "k": "missed",
            "day": day.isoformat(),
            "freeze": name,
            "zone": zone,
            "at": _iso(at),
            "districts": districts,
            "noted_at": _iso(now),
        }
    )


def said(taken: Sequence[Taken]) -> list[str]:
    """One log line per day and freeze written."""
    found: list[str] = []
    for item in taken:
        missed = f", {item.missed} zones missed" if item.missed else ""
        rows = (
            f"{item.zones} zones, {item.rows:,} rows ({item.served:,} served), "
            f"up to {item.late_s} s late"
            if item.zones
            else "no zone taken"
        )
        shadow = "".join(
            f", {key} none ({count})" if isinstance(count, str) else f", {key} on {count:,} rows"
            for key, count in item.shadow
        )
        es = (
            ""
            if item.es is None or not item.zones
            else f", es none ({item.es})"
            if isinstance(item.es, str)
            else f", es on {item.es:,} rows"
        )
        found.append(f"predict frozen: {item.day} {item.freeze}: {rows}{missed}{shadow}{es}")
    return found


# --- the evidence -----------------------------------------------------------------------------


def offers(folder: Path = FOLDER) -> list[tuple[str, bytes]]:
    """The finished days of the folder (key, bytes) not yet in both databases: a day kept for
    the live switch whose current bytes every database holds is not offered again."""
    from snowlight.live.evidence import DATABASES  # noqa: PLC0415

    index = load_index(folder)
    found: list[tuple[str, bytes]] = []
    for key, entry in sorted(index.days.items()):
        if entry.closed is None:
            continue
        try:
            data = day_path(folder, key).read_bytes()[: entry.bytes]
        except OSError:
            continue
        digest = hashlib.sha256(data).hexdigest()
        if all(entry.held.get(name) == digest for name in DATABASES):
            continue
        found.append((key, data))
    return found


def read_marker(folder: Path) -> date | None:
    """The live switch's marker's ``through`` (``None``: no marker, or none counted)."""
    try:
        body = json.loads((folder / MARKER).read_bytes())
        through = body.get("through") if isinstance(body, dict) else None
        return None if through is None else date.fromisoformat(str(through))
    except (OSError, ValueError):
        return None


def write_marker(folder: Path, through: date | None) -> None:
    """Rewrite the marker from the host's state (after its read-back)."""
    folder.mkdir(parents=True, exist_ok=True)
    value = {"through": None if through is None else through.isoformat()}
    write_bytes_atomic(folder / MARKER, _dumps(value))


def switch_day(folder: Path, day: date, freeze: str) -> tuple[str, "FrozenDay | None"]:
    """A labeled day's frozen record for the live switch: ``ready`` with the day (every zone's
    ``freeze`` taken or missed), ``wait`` (the folder holds it, a zone's freeze still to come),
    ``released`` (the folder released it: never counted) or ``missing`` (the folder neither
    holds nor lists it: the evidence step may restore it).

    Raises:
        ValueError: the day does not read.
    """
    index = load_index(folder)
    key = day.isoformat()
    entry = index.days.get(key)
    if entry is None:
        return ("released" if key in index.done else "missing"), None
    if entry.closed is None and not all(f"{zone}|{freeze}" in entry.groups for zone in entry.zones):
        return "wait", None
    try:
        data = day_path(folder, key).read_bytes()[: entry.bytes]
    except OSError:
        return "missing", None
    return "ready", parse_day(data)


def freeze_lines(
    folder: Path, day: date, freeze: str, index: Index | None = None
) -> tuple[str, list[dict[str, Any]] | None]:
    """:func:`switch_day` for one freeze, and only its rows' lines (each the first block of its
    zone, as :func:`parse_day` counts it): every other freeze's lines are passed over unread,
    so a full day costs one freeze's parse.

    Raises:
        ValueError: a line of the freeze does not read.
    """
    index = load_index(folder) if index is None else index
    key = day.isoformat()
    entry = index.days.get(key)
    if entry is None:
        return ("released" if key in index.done else "missing"), None
    if entry.closed is None and not all(f"{zone}|{freeze}" in entry.groups for zone in entry.zones):
        return "wait", None
    try:
        data = day_path(folder, key).read_bytes()[: entry.bytes]
    except OSError:
        return "missing", None
    found: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    inside = False
    for line in data.split(b"\n"):
        if not line.strip():
            continue
        if b'"k":"' in line:
            value = json.loads(line)
            if isinstance(value, dict) and value.get("k") in {"freeze", "missed"}:
                group = (str(value.get("zone")), str(value.get("freeze")))
                inside = value.get("k") == "freeze" and group[1] == freeze and group not in seen
                seen.add(group)
                continue
        if inside:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError("a frozen row is not an object")
            found.append(row)
    return "ready", found


def note_held(
    folder: Path,
    held: Mapping[str, Mapping[tuple[str, str], frozenset[str]]],
    now: datetime,
    kind: str | None = None,
) -> list[str]:
    """Note which databases hold each finished day byte for byte (``held``: per database that
    answered, ``(kind, key)`` to the sha256s it holds, :meth:`snowlight.live.evidence.
    EvidenceStore.held`); a day both of ``databases`` hold leaves the folder (it is remembered
    :data:`DONE_DAYS` days) once the live switch counted it (on or before the marker's
    ``through``, :data:`MARKER`) or once it finished over :data:`KEEP_DAYS` days ago. The days
    released. ``kind``: the folder's evidence kind (default ``frozen``; the shadow arms' folder
    is ``frozen_es``, which has no marker, so its days leave once old)."""
    from snowlight.live.evidence import DATABASES, FROZEN  # noqa: PLC0415

    kind = FROZEN if kind is None else kind
    index = load_index(folder)
    through = read_marker(folder)
    released: list[str] = []
    for key, entry in sorted(index.days.items()):
        if entry.closed is None:
            continue
        try:
            data = day_path(folder, key).read_bytes()[: entry.bytes]
        except OSError:
            continue
        digest = hashlib.sha256(data).hexdigest()
        for database, versions in held.items():
            if digest in versions.get((kind, key), frozenset()):
                entry.held[database] = digest
        counted = through is not None and key <= through.isoformat()
        old = now - datetime.fromisoformat(entry.closed) > timedelta(days=KEEP_DAYS)
        if all(entry.held.get(name) == digest for name in DATABASES) and (counted or old):
            index.done[key] = digest
            released.append(key)
    for key in released:
        del index.days[key]
        day_path(folder, key).unlink(missing_ok=True)
    oldest = (now.astimezone(UTC).date() - timedelta(days=DONE_DAYS)).isoformat()
    index.done = {key: v for key, v in index.done.items() if key >= oldest}
    save_index(folder, index)
    return released


def check(folder: Path, now: datetime, what: str = "frozen") -> tuple[str, int]:
    """``predict evidence --check``'s line for the frozen record (``what``: ``frozen``, or
    ``frozen shadow arms`` for the folder ``es/``), and how many finished days have waited over
    :data:`WAIT` for both databases."""
    from snowlight.live.evidence import DATABASES  # noqa: PLC0415

    index = load_index(folder)
    closed = {key: entry for key, entry in index.days.items() if entry.closed is not None}
    late = sum(
        1
        for entry in closed.values()
        if entry.closed is not None
        and now - datetime.fromisoformat(entry.closed) > WAIT
        and not all(name in entry.held for name in DATABASES)
    )
    line = (
        f"predict evidence check: {len(closed)} finished {what} days wait for both databases,"
        f" {len(index.done)} released"
    )
    if late:
        line += f"; {late} waited over 2 days"
    return line, late


class Store(Protocol):
    def pull_all(self, kind: str, since: date | None = None) -> dict[tuple[str, str], bytes]: ...


def merge(versions: Iterable[bytes]) -> bytes:
    """One day from every copy of it (the folder's, each version a database keeps): each
    (zone, freeze) once, a taken copy over a missed one and of two taken the one taken
    first, in the order first seen. A day kept in one version comes back byte for byte (a
    torn tail left out).

    A version can say ``missed`` for a freeze another holds taken: a run whose folder was not
    saved after its push leaves the next run an older folder, which closes the day without
    the freezes taken since."""
    chosen: dict[tuple[str, str], _Block] = {}
    for data in versions:
        for block in _blocks(data):
            have = chosen.get(block.group)
            if have is None or block.late < have.late:
                chosen[block.group] = block
    return b"".join(block.data for block in chosen.values())


def _store_days(store: Store, since: date, *, es: bool = False) -> dict[str, list[bytes]]:
    """The store's versions of each frozen day from ``since``: of the district day's kind, or
    with ``es`` of the shadow arms' kind. It takes no kind: it reads these two alone."""
    from snowlight.live.evidence import FROZEN, FROZEN_ES  # noqa: PLC0415

    found: dict[str, list[bytes]] = {}
    for (key, _sha), data in sorted(store.pull_all(FROZEN_ES if es else FROZEN, since).items()):
        found.setdefault(key, []).append(data)
    return found


def restore(folder: Path, store: Store, now: datetime, *, es: bool = False) -> list[str]:
    """After the folder was lost (its index began afresh): the finished days of the last
    :data:`RESTORE_DAYS` days the store holds and the folder lacks, back into the folder as
    finished days (every version kept merged, :func:`merge`; so they are kept until both
    databases hold them, and none is taken up again). The days restored; none when the index
    is not fresh. ``es``: the folder is the shadow arms' (kind ``frozen_es``; else ``frozen``).
    It takes no kind: it reads these two alone."""
    index = load_index(folder)
    if not index.fresh:
        return []
    since = now.astimezone(UTC).date() - timedelta(days=RESTORE_DAYS)
    restored: list[str] = []
    for key, versions in sorted(_store_days(store, since, es=es).items()):
        if key in index.days or key in index.done:
            continue
        data = merge(versions)
        groups = (
            dict(parse_day(data).groups)
            if not es
            else {block.group: block.how for block in _blocks(data)}
        )
        if not groups:
            continue  # a shadow arms' day with no whole freeze: nothing to restore
        write_bytes_atomic(day_path(folder, key), data)
        index.days[key] = DayEntry(
            zones=sorted({z for z, _ in groups}),
            groups={f"{zone}|{name}": how for (zone, name), how in groups.items()},
            bytes=len(data),
            closed=finished_at(date.fromisoformat(key), {z for z, _ in groups}).isoformat(),
        )
        restored.append(key)
    index.fresh = False
    folder.mkdir(parents=True, exist_ok=True)
    save_index(folder, index)
    return restored


# --- the read path (L4) -----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class ColdMorningNote:
    """What a row keeps of its very cold morning (:data:`ROW_KEYS` ``cm``): what this rule is
    judged by, whatever the day was served from."""

    feels: int
    n: float
    start: float
    """As if a cold weather advisory were out."""
    advisory: bool | None
    """Out; ``None``: it was out and is over."""
    earlier: int
    how: str | None


@dataclass(frozen=True, slots=True)
class FrozenRow:
    """One district's frozen chance at one freeze, with its freeze's fields (typed)."""

    day: date
    freeze: str
    zone: str
    at: datetime
    late_by_s: int
    generated_at: datetime
    run_id: str | None
    code_sha: str | None
    live_score_sha256: str
    leaid: str
    served: bool
    why: str | None
    p: float | None
    q: float | None
    p_raw: float | None
    """Before publishing rounds it, without the district's own part (``prb``, else ``pr``): what
    every fit and score reads."""
    q_raw: float | None
    situation: str | None
    klass: str | None
    alert: str | None
    base: str | None
    level: float | None
    points: int | None
    offset: float | None
    reasons: tuple[tuple[str, int], ...]
    said_open: bool
    forecast_read: str | None
    forecast: Mapping[str, Any] | None
    terms: Mapping[str, Any] | None
    alert_begin: datetime | None
    alert_end: datetime | None
    heights: bool
    watch: str | None
    variants: Mapping[str, Any]
    switch: Mapping[str, Any] = field(default_factory=dict)
    """The freeze header's live switch terms (``arm``, ``sha256``, ``model_sha256`` each; empty
    in rows frozen before predict-next TIMING-AUTO)."""
    high: int | None = None
    """The forecast high a day right after a winter closing follows (base ``after_high``); ``None``
    on any other day, and where it was not read."""
    cold: ColdNote | None = None
    """On an extreme cold warning day served with ``cold_start`` on: whether it was a true first
    day, its feel, and where it started (``cd``), with the chance as published."""
    p_with: float | None = None
    """As served before publishing rounds it, the district's own part in it (``pr``)."""
    morning: ColdMorningNote | None = None
    """On a morning forecast to feel 5 F or colder, with ``cold_morning`` on (``cm``)."""


@dataclass(frozen=True, slots=True)
class Missed:
    """A freeze written missed: counts only."""

    day: date
    freeze: str
    zone: str
    at: datetime
    districts: int


@dataclass(frozen=True, slots=True)
class FrozenDay:
    """A day's rows and missed freezes, each (freeze, zone) once, and what each group was."""

    day: date
    rows: tuple[FrozenRow, ...]
    missed: tuple[Missed, ...]
    groups: Mapping[tuple[str, str], str]
    """``(zone, freeze)`` to ``taken`` or ``missed``."""


def _time(value: object) -> datetime | None:
    return None if value is None else datetime.fromisoformat(str(value))


def _float(value: object) -> float | None:
    return None if value is None else float(str(value))


def _make_row(header: Mapping[str, Any], row: Mapping[str, Any]) -> FrozenRow:
    points = row.get("pts")
    return FrozenRow(
        day=date.fromisoformat(str(header["day"])),
        freeze=str(header["freeze"]),
        zone=str(header["zone"]),
        at=datetime.fromisoformat(str(header["at"])),
        late_by_s=int(header["late_by_s"]),
        generated_at=datetime.fromisoformat(str(header["generated_at"])),
        run_id=header.get("run_id"),
        code_sha=header.get("code_sha"),
        live_score_sha256=str(header["live_score_sha256"]),
        leaid=str(row["l"]),
        served=row.get("s") == 1,
        why=row.get("why"),
        p=_float(row.get("p")),
        q=_float(row.get("q")),
        p_raw=_float(row.get("prb", row.get("pr"))),
        q_raw=_float(row.get("qr")),
        situation=row.get("sit"),
        klass=row.get("c"),
        alert=row.get("ak"),
        base=row.get("b"),
        level=_float(row.get("lv")),
        points=None if points is None else int(points),
        high=None if row.get("hi") is None else int(row["hi"]),
        offset=_float(row.get("o")),
        reasons=tuple((str(kind), int(n)) for kind, n in row.get("rs") or ()),
        said_open=row.get("sa") == 1,
        forecast_read=row.get("fr"),
        forecast=row.get("f"),
        terms=_terms_read(row.get("t")),
        alert_begin=_time(row.get("ab")),
        alert_end=_time(row.get("ae")),
        heights=row.get("h") == 1,
        watch=row.get("wa"),
        variants=dict(row.get("v") or {}),
        cold=_cold_read(row.get("cd"), row.get("p")),
        switch=dict(header.get("switch") or {}),
        p_with=_float(row.get("pr")),
        morning=_morning_read(row.get("cm")),
    )


def _morning_read(value: object) -> ColdMorningNote | None:
    """A row's ``cm``; ``None`` where it has none."""
    if not isinstance(value, list) or len(value) != 6:  # noqa: PLR2004 - its six fields
        return None
    feels, n, start, out, earlier, how = value
    return ColdMorningNote(
        feels=int(feels),
        n=float(n),
        start=float(start),
        advisory=None if out == COLD_OUT["over"] else out == COLD_OUT["advisory"],
        earlier=int(earlier),
        how=how,
    )


def _cold_read(value: object, said: object) -> ColdNote | None:
    """A row's ``cd``, with ``said`` its chance as published; ``None`` where it has none."""
    if not isinstance(value, list) or len(value) != 5:  # noqa: PLR2004 - its five fields
        return None
    first, _held, _closed, feels, start = value
    return ColdNote(
        first=first == 1,
        feels=None if feels is None else int(feels),
        start=_float(start),
        said=_float(said),
    )


def parse_day(data: bytes) -> FrozenDay:
    """A day file's rows and missed freezes; a (zone, freeze) given twice counts once, the
    first (a later copy is never read).

    Raises:
        ValueError: a line does not read, or a row has no freeze before it.
    """
    rows: list[FrozenRow] = []
    missed: list[Missed] = []
    groups: dict[tuple[str, str], str] = {}
    header: Mapping[str, Any] | None = None
    skip = False
    day: date | None = None
    for line in data.splitlines():
        if not line.strip():
            continue
        value = json.loads(line)
        kind = value.get("k")
        if kind in {"freeze", "missed"}:
            group = (str(value["zone"]), str(value["freeze"]))
            day = date.fromisoformat(str(value["day"]))
            skip = group in groups
            header = value if kind == "freeze" else None
            if skip:
                continue
            groups[group] = "taken" if kind == "freeze" else "missed"
            if kind == "missed":
                missed.append(
                    Missed(
                        day=day,
                        freeze=group[1],
                        zone=group[0],
                        at=datetime.fromisoformat(str(value["at"])),
                        districts=int(value["districts"]),
                    )
                )
            continue
        if skip:
            continue
        if header is None:
            raise ValueError("a frozen row with no freeze before it")
        rows.append(_make_row(header, value))
    if day is None:
        raise ValueError("an empty frozen day")
    return FrozenDay(day, tuple(rows), tuple(missed), groups)


def rows(
    first: date,
    last: date,
    folder: Path = FOLDER,
    store: Store | None = None,
) -> dict[date, FrozenDay]:
    """The frozen days from ``first`` to ``last``: each from the folder and, where a store is
    given, every version it keeps, merged (:func:`merge`: a freeze taken in any copy is read
    taken). A day neither holds is left out.

    Raises:
        ValueError: a day does not read.
        snowlight.live.evidence.EvidenceError: the store does not read.
    """
    index = load_index(folder)
    wanted = [first + timedelta(days=n) for n in range((last - first).days + 1)]
    copies: dict[str, list[bytes]] = {}
    for day in wanted:
        entry = index.days.get(day.isoformat())
        if entry is None or not entry.bytes:
            continue
        try:
            data = day_path(folder, day.isoformat()).read_bytes()[: entry.bytes]
        except OSError:
            continue
        copies[day.isoformat()] = [data]
    if store is not None:
        for key, versions in _store_days(store, first).items():
            if key <= last.isoformat():
                copies.setdefault(key, []).extend(versions)
    found = {date.fromisoformat(key): parse_day(merge(data)) for key, data in copies.items()}
    return dict(sorted(found.items()))


# --- the shadow arms' read path (each-school P6a) ---------------------------------------------


@dataclass(frozen=True, slots=True)
class EsFreeze:
    """One taken freeze of a shadow arms day: its zone, freeze, arms, fit and each district's
    arm chances (``None`` where the arm has no part for it)."""

    day: date
    freeze: str
    zone: str
    arms: tuple[str, ...]
    fit: str | None
    chances: Mapping[str, tuple[float | None, ...]]
    at: datetime | None = None
    """The freeze's time (its header's ``at``)."""


def parse_es(data: bytes) -> list[EsFreeze]:
    """A shadow arms day's taken freezes (each (zone, freeze) once, missed ones left out), in
    file order.

    Raises:
        ValueError: a line does not read, or an arm list is not its header's length.
    """
    found: list[EsFreeze] = []
    for block in _blocks(data):
        if block.how != "taken":
            continue
        lines = [json.loads(line) for line in block.data.splitlines() if line.strip()]
        head, rows = lines[0], lines[1:]
        arms = tuple(str(arm) for arm in head.get("arms") or ())
        chances: dict[str, tuple[float | None, ...]] = {}
        for row in rows:
            values = row.get("es")
            if not isinstance(values, list) or len(values) != len(arms):
                raise ValueError("a shadow line's arms are not its header's")
            chances[str(row["l"])] = tuple(None if v is None else float(v) for v in values)
        found.append(
            EsFreeze(
                day=date.fromisoformat(str(head["day"])),
                freeze=str(head["freeze"]),
                zone=str(head["zone"]),
                arms=arms,
                fit=None if head.get("fit") is None else str(head["fit"]),
                chances=chances,
                at=_time(head.get("at")),
            )
        )
    return found


def es_days(
    first: date,
    last: date,
    folder: Path = ES_FOLDER,
    store: Store | None = None,
) -> dict[date, list[EsFreeze]]:
    """The shadow arms days from ``first`` to ``last``, from the folder and, where a store is
    given, every version of kind ``frozen_es`` it keeps, merged (:func:`merge`). The scoring
    reader (:func:`snowlight.predict.backtest_lines.score_es`) reads them.

    Raises:
        ValueError: a day does not read.
        snowlight.live.evidence.EvidenceError: the store does not read.
    """
    index = load_index(folder)
    copies: dict[str, list[bytes]] = {}
    for key, entry in index.days.items():
        if first.isoformat() <= key <= last.isoformat() and entry.bytes:
            try:
                copies[key] = [day_path(folder, key).read_bytes()[: entry.bytes]]
            except OSError:
                continue
    if store is not None:
        for key, versions in _store_days(store, first, es=True).items():
            if key <= last.isoformat():
                copies.setdefault(key, []).extend(versions)
    return {date.fromisoformat(k): parse_es(merge(v)) for k, v in sorted(copies.items())}

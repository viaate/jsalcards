"""C, the trial, at each issue: the per-issue C files, their index and the in-season fits file
(docs/competitor.md, "C, the trial: beside A on the live board").

At each issue the pairs job makes the pair and, in the same publish, the issue's C file
``v1/competitor/trial/days/<day>-<issue>.json``: for every district active at the issue
(:func:`snowlight.predict.trial.active`) with an eligible school on the blend's grid, its LEAID and
the LEAID's state, its eligible schools, A (the paired file's chance less any trial line), C as
the pass that made the paired file would have had it (``c_job``: that file's phase, the newest fit
committed before it was made, and the snow and ice of the newest blend cycle posted by the time it
was made, :func:`c_cycle`, never the newer cycle the pair reads at the issue moment), the published
C where one was served (``c`` is ``c_job`` where none was), the snow and ice, the warning
flag, and the A that C read (``a_read``: at the class levels C was fitted on, from the pass's
beside record, :func:`reads_for`; A itself in every file made before ``serving.reads_from``). C is
compared with A as published and fitted on the A it reads. A calm issue writes an empty list, so
"no C made" differs from "nothing active", and reads no blend of C's own (:func:`any_active`).

Every file here is kept for good: nothing deletes or rewrites one, and the prune note of the docs
leaves ``trial/`` alone (:data:`snowlight.competitor.pairs.KEPT_FOR_GOOD`). The index, the fits
and the switch state are read through the publisher (the public copy can lag a deploy); the
per-issue files never change after they are written and are read from the public copy.
"""

import json
import sys
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final, Protocol

import httpx
import numpy as np
import numpy.typing as npt

from snowlight.competitor import blend, mapping, pairs, served
from snowlight.competitor.pairs import Issue, PairFile
from snowlight.competitor.places import Directory, ZipPlaces
from snowlight.predict import trial

type Floats = npt.NDArray[np.float64]

SCHEMA_VERSION: Final = 1
PREFIX: Final = pairs.TRIAL_PREFIX
ROOT: Final = PREFIX.rstrip("/")
DAYS_PREFIX: Final = f"{ROOT}/days/"
INDEX_KEY: Final = f"{ROOT}/index.json"
FITS_KEY: Final = f"{ROOT}/fits.json"
SWITCH_KEY: Final = f"{ROOT}/switch.json"
THROUGH_WRITER: Final = frozenset({INDEX_KEY, FITS_KEY, SWITCH_KEY})
"""The trial's files that change (read through the publisher, never the public copy)."""
FIRST_COLUMNS: Final = (
    "k", "leaid", "state", "weight", "a", "c", "c_job", "snow", "ice", "warning",
)  # fmt: skip
"""The columns of the C files made before Dec 22, 2026 (no ``a_read``: C read ``a``)."""
READ_COLUMNS: Final = (*FIRST_COLUMNS, "a_read")
"""The columns of the C files made before the cold start (no ``class``)."""
COLUMNS: Final = (*READ_COLUMNS, "class")
"""A C file row's values, in order: the district's index in the file's directory edition, its
LEAID and the LEAID's state, its eligible schools, A, C and the job's C in whole percent, the snow
in hundredths of an inch, the ice in thousandths, 1 on a warning class, the A that C read in
whole percent, and the class of the day's alert (:data:`KLASSES`)."""
KLASSES: Final = ("advisory", "warning", "cold")
"""A row's class: ``cold`` on every day an extreme cold warning counts for, one that starts by
``cold_start`` beside a stronger alert too."""
GIVE_UP_AFTER: Final = timedelta(days=2)
C_FIELDS: Final = (
    blend.Field.FREEZING_TYPE,
    blend.Field.SNOW,
    blend.Field.ICE,
    blend.Field.PRECIP,
    blend.Field.TEMP,
)
"""What C's own blend read takes: the 1-hour snow and ice (the precipitation and the chance it is
freezing rain stand in for a cycle with no 1-hour ice, as in the pair's read) and the 7 AM
temperature, which says which ZIP codes are on the grid."""

type Read = Callable[[date, Sequence[str], datetime, datetime], tuple[mapping.Hourly, datetime]]
"""C's blend read: the school day, each ZIP code's zone, the issue moment and the newest cycle C
may read; the window's hours of :data:`C_FIELDS` and the cycle read (an older one where a file of
the newest is missing, as the pair's read steps back)."""


def _out(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


def zulu(moment: datetime) -> str:
    """A moment as the files write it: UTC, ``Z``."""
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def key_of(day: date, issue: Issue) -> str:
    """An issue's C file on the live host."""
    return f"{DAYS_PREFIX}{day.isoformat()}-{issue.value}.json"


def class_of(entry: Mapping[str, Any], *, warning: bool) -> str:
    """The class of a published day C is asked on (:data:`KLASSES`), from its base: ``cold`` where
    an extreme cold warning's start or its class counts, ``warning`` as C reads it, else
    ``advisory``."""
    base = entry["why"]["base"]
    named = (base.get("kind"), base.get("weather"), base.get("alert"))
    if named[0] == trial.COLD_START or named[1] == "cold" or named[2] == "extreme_cold_warning":
        return "cold"
    return "warning" if warning else "advisory"


def starts_cold(entry: Mapping[str, Any]) -> bool:
    """Whether a published day starts at the cold start (docs/predict.md, "Where an extreme cold
    warning day starts"). No pass puts C's step on such a day, so what C shows there is A."""
    return bool(entry["why"]["base"].get("kind") == trial.COLD_START)


class TrialFileError(ValueError):
    """A trial file that does not read."""


@dataclass(frozen=True, slots=True)
class CRow:
    """One active district at an issue (see :data:`COLUMNS`)."""

    k: int
    leaid: str
    state: str
    weight: int
    a: int
    c: int
    c_job: int
    snow: int
    ice: int
    warning: int
    a_read: int
    """The A that C read (:func:`reads_for`)."""
    klass: str = ""
    """One of :data:`KLASSES`; empty in a row of a file made before the column (and in one such a
    file is stored again as)."""

    def values(self) -> list[Any]:
        """The row as stored, in :data:`COLUMNS` order."""
        return [
            self.k,
            self.leaid,
            self.state,
            self.weight,
            self.a,
            self.c,
            self.c_job,
            self.snow,
            self.ice,
            self.warning,
            self.a_read,
            self.klass,
        ]


@dataclass(frozen=True, slots=True)
class CFile:
    """One issue's C file."""

    day: date
    issue: Issue
    issued_at: datetime
    predictions_at: str
    cycle: datetime
    """The blend cycle C's snow and ice are of (:func:`c_cycle`)."""
    pair_cycle: datetime
    """The pair's own blend cycle (read at the issue moment: up to one cycle newer than C's, more
    when the paired file is stale)."""
    directory: Mapping[str, Any]
    model: str
    """The model C is of (:func:`snowlight.predict.trial.model_sha256`)."""
    morning: int | None
    """C's phase input for the paired file (``None``: made before the evening phase, so C is A)."""
    fit: Mapping[str, Any] | None
    """The in-season fit used: its ``through``, ``made_at`` and ``sha256`` (``None``: the base)."""
    served: str
    """``A``, or ``C`` where the paired file served C on any district (stage 2)."""
    rows: tuple[CRow, ...]
    passed: Mapping[str, Any] | None = None
    """Stage 2's parity block (``pass``): the predict pass's beside record of the paired file
    against C recomputed here from the record's own inputs (:func:`parity`); ``None`` on every
    C file before stage 2."""
    has_reads: bool = True
    """Whether the file names the A that C read (``False``: a stored one made before Dec 22, 2026,
    whose rows' ``a_read`` is their own ``a``)."""


def to_bytes(found: CFile) -> bytes:
    """A C file's JSON."""
    body = {
        "schema_version": SCHEMA_VERSION,
        "day": found.day.isoformat(),
        "issue": found.issue.value,
        "issued_at": zulu(found.issued_at),
        "predictions_at": found.predictions_at,
        "cycle": zulu(found.cycle),
        "pair_cycle": zulu(found.pair_cycle),
        "directory": dict(found.directory),
        "model": found.model,
        "morning": found.morning,
        "fit": None if found.fit is None else dict(found.fit),
        "served": found.served,
        "columns": list(COLUMNS),
        "districts": [row.values() for row in found.rows],
    }
    if found.passed is not None:
        body["pass"] = dict(found.passed)
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def from_bytes(data: bytes) -> CFile:
    """A stored C file (one made before Dec 22, 2026 has no ``a_read``: C read its ``a``; one made
    before the cold start has no ``class``).

    Raises:
        TrialFileError: it does not read, or its columns are not :data:`COLUMNS`,
            :data:`READ_COLUMNS` or :data:`FIRST_COLUMNS`.
    """
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise TrialFileError("the C file does not read: not an object of this schema")
        columns = tuple(body["columns"])
        if columns not in {COLUMNS, READ_COLUMNS, FIRST_COLUMNS}:
            raise TrialFileError(f"the C file holds columns {body['columns']!r}")
        rows = []
        for item in body["districts"]:
            if len(item) != len(columns):
                raise TrialFileError("a C row does not hold every column")
            k, leaid, state, weight, a, c, c_job, snow, ice, warning = item[: len(FIRST_COLUMNS)]
            klass = str(item[-1]) if columns == COLUMNS else ""
            if klass and klass not in KLASSES:
                raise TrialFileError(f"a C row holds the class {klass!r}")
            rows.append(
                CRow(
                    int(k),
                    str(leaid),
                    str(state),
                    int(weight),
                    int(a),
                    int(c),
                    int(c_job),
                    int(snow),
                    int(ice),
                    int(warning),
                    int(a) if columns == FIRST_COLUMNS else int(item[len(FIRST_COLUMNS)]),
                    klass,
                )
            )
        morning = body["morning"]
        return CFile(
            day=date.fromisoformat(body["day"]),
            issue=Issue(body["issue"]),
            issued_at=datetime.fromisoformat(body["issued_at"]),
            predictions_at=str(body["predictions_at"]),
            cycle=datetime.fromisoformat(body["cycle"]),
            pair_cycle=datetime.fromisoformat(body["pair_cycle"]),
            directory=dict(body["directory"]),
            model=str(body["model"]),
            morning=None if morning is None else int(morning),
            fit=None if body["fit"] is None else dict(body["fit"]),
            served=str(body["served"]),
            rows=tuple(rows),
            passed=None if body.get("pass") is None else dict(body["pass"]),
            has_reads=columns != FIRST_COLUMNS,
        )
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, TrialFileError):
            raise
        raise TrialFileError(f"the C file does not read: {type(error).__name__}") from error


# --- the index ----------------------------------------------------------------------------------


@dataclass(slots=True)
class Index:
    """The C index: every issue's C file made (key and active districts) or skipped for good
    (why), from ``trial.start`` on."""

    made: dict[tuple[str, str], dict[str, Any]] = field(default_factory=dict)
    skipped: dict[tuple[str, str], dict[str, str]] = field(default_factory=dict)

    def have(self) -> set[tuple[str, str]]:
        """The issues made or skipped."""
        return set(self.made) | set(self.skipped)

    def to_bytes(self, generated: datetime) -> bytes:
        """``v1/competitor/trial/index.json``, newest first."""
        body = {
            "schema_version": SCHEMA_VERSION,
            "generated_at": zulu(generated),
            "made": [self.made[k] for k in sorted(self.made, reverse=True)],
            "skipped": [
                self.skipped[k] for k in sorted(self.skipped, reverse=True) if k not in self.made
            ],
        }
        return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def index_of(data: bytes | None) -> Index:
    """The C index (empty when there is none).

    Raises:
        TrialFileError: it does not read (it is then never written over).
    """
    found = Index()
    if data is None:
        return found
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise TrialFileError("the C index does not read: not an object of this schema")
        for e in body["made"]:
            day, issue = str(e["day"]), Issue(e["issue"]).value
            entry = {
                "day": day,
                "issue": issue,
                "key": str(e["key"]),
                "districts": int(e["districts"]),
            }
            found.made[(day, issue)] = entry
        for e in body["skipped"]:
            skip = {"day": str(e["day"]), "issue": Issue(e["issue"]).value, "why": str(e["why"])}
            found.skipped[(skip["day"], skip["issue"])] = skip
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, TrialFileError):
            raise
        raise TrialFileError(f"the C index does not read: {type(error).__name__}") from error
    return found


# --- the fits -------------------------------------------------------------------------------------


def fits_of(data: bytes | None) -> list[trial.Fit]:
    """Every in-season fit of ``fits.json``, oldest first; a fit that is not its own sha256 is
    left out (logged), never used (:func:`snowlight.predict.trial.fits_from_bytes`, which the
    predict pass reads it with too).

    Raises:
        TrialFileError: the file does not read (it is then never written over).
    """
    try:
        return trial.fits_from_bytes(data, lambda said: _out(f"competitor: trial: {said}"))
    except trial.TrialError as error:
        raise TrialFileError(str(error)) from error


def fits_bytes(entries: Sequence[Mapping[str, Any]]) -> bytes:
    """``v1/competitor/trial/fits.json``: every fit ever made, append-only, oldest first."""
    body = {"schema_version": SCHEMA_VERSION, "fits": [dict(e) for e in entries]}
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def fit_entries(data: bytes | None) -> list[dict[str, Any]]:
    """``fits.json``'s entries exactly as held (every one, so an append never drops one)."""
    if data is None:
        return []
    return [dict(e) for e in json.loads(data)["fits"]]


# --- C at an issue ------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Setup:
    """What every C file of a run is made with: the model, the settings, the fits and (stage 3)
    the switch state's history, which says what each file was made under."""

    model: trial.Model
    settings: trial.Settings
    model_id: str
    fits: tuple[trial.Fit, ...]
    history: tuple[Mapping[str, Any], ...] = ()
    """``switch.json``'s history (empty: never switched, so every file was made under A)."""


def switched_at(
    history: Sequence[Mapping[str, Any]], moment: datetime, day: date | None = None
) -> bool:
    """Whether the switch state said C at ``moment`` (a file's ``generated_at``): the newest
    entry of its history at or before then is a switch (a revert, a fresh state or a new winter
    says A) and, for a file of ``day``, a switch of that day's winter (its ``through``'s; the
    pass refuses a switch of another winter, so such a file served A). DECISIONS3: a file made
    under C scores what it showed, whatever its record says."""
    said = False
    for entry in sorted(history, key=lambda h: str(h.get("at", ""))):
        try:
            at = datetime.fromisoformat(str(entry["at"])).astimezone(UTC)
        except (KeyError, TypeError, ValueError):
            continue
        if at > moment:
            break
        said = entry.get("action") == "switch" and (
            day is None or _winter_of(entry) in {None, trial.winter_of(day)}
        )
    return said


def _winter_of(entry: Mapping[str, Any]) -> str | None:
    """The winter of a history entry's ``through`` (``None`` where it has none that reads)."""
    try:
        return trial.winter_of(date.fromisoformat(str(entry["through"])))
    except (KeyError, TypeError, ValueError):
        return None


state_of = trial.state_of
"""A district's state from its LEAID (:func:`snowlight.predict.trial.state_of`)."""


def made_of(pair: PairFile) -> datetime:
    """When the paired predictions file was made (its ``generated_at``).

    Raises:
        TrialFileError: the time does not read.
    """
    try:
        return datetime.fromisoformat(pair.predictions_at).astimezone(UTC)
    except ValueError as error:
        raise TrialFileError(f"our file's time {pair.predictions_at!r} does not read") from error


def c_cycle(pair: PairFile) -> datetime:
    """The newest blend cycle C reads for an issue: the newest posted by the time the paired file
    was made (:data:`blend.POSTED_AFTER` before it, the pair's own rule), so C holds no forecast
    the pass that made the file could not have read (DECISIONS 4, L-B1); or the pair's own cycle
    where that is older (the pair stepped back past a file missing from the bucket). The pair
    itself reads at the issue moment: one cycle newer on a file made at :07 or :37 before it, up
    to 8 hours newer on a stale one.

    Raises:
        TrialFileError: the paired file's time does not read.
    """
    return min(pair.cycle, blend.floor_hour(made_of(pair) - blend.POSTED_AFTER))


def c_blend(
    read: Read | None, pair: PairFile, zones: Sequence[str], inputs: mapping.Inputs | None
) -> tuple[mapping.Inputs, datetime]:
    """C's snow, ice and grid at every ZIP code, and their cycle: the pair's own ``inputs`` where
    :func:`c_cycle` is the pair's cycle, else one read of :data:`C_FIELDS` from it (stepping back
    as the pair does where a file is missing).

    Raises:
        TrialFileError: the paired file's time does not read, or a read is needed and there is
            no ``read``.
        blend.BlendError: the blend's files did not read.
    """
    newest = c_cycle(pair)
    if inputs is not None and newest >= pair.cycle:
        return inputs, pair.cycle
    if read is None:
        raise TrialFileError(f"no blend read for C's cycle {zulu(newest)}")
    hourly, cycle = read(pair.day, zones, pair.issued_at, newest)
    if cycle > newest:
        raise TrialFileError(f"the blend read gave {zulu(cycle)}, newer than {zulu(newest)}")
    return mapping.inputs_of(hourly), cycle


def day_entries(
    day: date, found: Mapping[str, Any], directory: Directory
) -> dict[int, Mapping[str, Any]]:
    """Each district's entry for ``day`` in our file ``found``, by its index in ``directory``.

    Raises:
        served.ServedError: our file does not hold the day.
    """
    days = [str(d) for d in found["days"]]
    if day.isoformat() not in days:
        raise served.ServedError(f"the predictions file holds {days}, not {day.isoformat()}")
    at = days.index(day.isoformat())
    entries: dict[int, Mapping[str, Any]] = {}
    for item in found["districts"]:
        k = int(item["district"])
        if 0 <= k < len(directory.district_ids):
            entries[k] = item["days"][at]
    return entries


def any_active(day: date, found: Mapping[str, Any], directory: Directory) -> bool:
    """Whether C applies to any district of our file ``found`` on ``day``
    (:func:`snowlight.predict.trial.active`): on a calm issue C reads no blend of its own, and
    its file is an empty list. A file that does not hold the day, or whose day does not read,
    says yes, so :func:`c_file` says why it makes no C, as before: this never raises, so the
    backfill asks again and then gives up on such a file as on any C that does not compute."""
    try:
        entries = day_entries(day, found, directory)
        return any(trial.active(entry) is not None for entry in entries.values())
    except Exception:  # a file that does not read: c_file says why, under its own handling
        return True


class _NotAsked:
    """No record was asked for (every stage-1 caller): the C file has no ``pass`` block."""


NOT_ASKED: Final = _NotAsked()
RECORD_COLUMNS: Final = ("k", "a", "c", "snow", "ice")
"""The predict pass's beside record's columns (``snowlight.predict.trial_serve``)."""
RECORD_SCHEMAS: Final = frozenset({1, 2, 3})
"""The beside record's schemas this job reads: 1 (stage 2), 2 (stage 3, the held set) and 3 (Dec
22, 2026: ``reads``, the A that C reads; alone, with ``read.ready`` false, where the pass made no C
of its own for the file)."""
FAULT_ROWS: Final = 20


@dataclass(frozen=True, slots=True)
class PassRecord:
    """The predict pass's beside record of a paired file (``predictions/trial-pass.json``)."""

    generated_at: datetime
    day: date
    issue: str
    morning: int | None
    served: str
    why: str
    model: str
    fit: str | None
    """The fit's sha256 (``None``: the committed base)."""
    cycle: datetime
    directory: Mapping[str, Any]
    ready: bool
    rows: Mapping[int, tuple[int, int, int, int]]
    """Each district's (a, c, snow in hundredths, ice in thousandths)."""
    reads: Mapping[int, int] | None = None
    """Schema 3: the A that C reads for every active district of the day, in whole percent
    (``None``: an older record, whose file's own A C read)."""
    schema: int = 1
    least: tuple[int, float, float] | None = None
    """Schema 2: the gate's settings the pass used (alert days, effective count, key bound)."""
    held: frozenset[int] = frozenset()
    """Schema 2: the rows the pass held at A (no step is expected there; one is a fault)."""
    inside: frozenset[int] = frozenset()
    """Schema 2: the held rows of a state that serves (over ``district_max``, exposure unknown)."""
    states: Mapping[str, str] = field(default_factory=dict)
    """Schema 2: each of the record's states' verdict (``serves`` or why it is held)."""


def _ks(value: Any, rows: Mapping[int, Any], what: str) -> frozenset[int]:
    if not isinstance(value, list) or not all(type(k) is int for k in value):
        raise TrialFileError(f"the record's {what} is not a list of rows")
    if not set(value) <= set(rows):
        raise TrialFileError(f"the record's {what} names a row it does not hold")
    return frozenset(value)


READS_SCHEMA: Final = 3
"""The first schema whose record holds the A that C reads."""


def record_of(data: bytes) -> PassRecord:
    """A beside record (schema 1, 2 or 3) of a file the pass made C for.

    Raises:
        TrialFileError: it does not read, it holds the reads alone (the pass made no C for the
            file), its columns are not :data:`RECORD_COLUMNS`, or (schema 2 on) its held set
            does not read or names a row it does not hold.
    """
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") not in RECORD_SCHEMAS:
            raise TrialFileError("the record does not read: not an object of this schema")
        if body["schema_version"] >= READS_SCHEMA and body["read"]["ready"] is False:
            raise TrialFileError("the pass made no C of its own for this file")
        if tuple(body["columns"]) != RECORD_COLUMNS:
            raise TrialFileError(f"the record holds columns {body['columns']!r}")
        fit = body.get("fit")
        morning = body.get("morning")
        rows = {
            int(k): (int(a), int(c), int(snow), int(ice))
            for k, a, c, snow, ice in body["districts"]
        }
        schema = int(body["schema_version"])
        least: tuple[int, float, float] | None = None
        held: frozenset[int] = frozenset()
        inside: frozenset[int] = frozenset()
        states: dict[str, str] = {}
        if schema >= 2:  # noqa: PLR2004 - the held set's schema
            gate = body["least"]
            least = (int(gate["days"]), float(gate["neff"]), float(gate["key"]))
            held = _ks(body["held"], rows, "held list")
            inside = _ks(body["inside"], rows, "inside list")
            if not inside <= held:
                raise TrialFileError("the record's inside list names a row it does not hold")
            states = {str(st): str(v) for st, v in dict(body["states"]).items()}
        return PassRecord(
            generated_at=datetime.fromisoformat(str(body["generated_at"])).astimezone(UTC),
            day=date.fromisoformat(str(body["day"])),
            issue=str(body["issue"]),
            morning=None if morning is None else int(morning),
            served=str(body["served"]),
            why=str(body.get("why", "")),
            model=str(body["model"]),
            fit=None if fit is None else str(fit["sha256"]),
            cycle=datetime.fromisoformat(str(body["cycle"])).astimezone(UTC),
            directory=dict(body["directory"]),
            ready=bool(body["read"]["ready"]),
            rows=rows,
            schema=schema,
            least=least,
            held=held,
            inside=inside,
            states=states,
            reads=_reads(body),
        )
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, TrialFileError):
            raise
        raise TrialFileError(f"the record does not read: {type(error).__name__}") from error


def _reads(body: Mapping[str, Any]) -> dict[int, int] | None:
    """A record's A that C reads, by district (``None``: a schema before it)."""
    if int(body["schema_version"]) < READS_SCHEMA:
        return None
    return {int(k): int(a) for k, a in body["reads"]}


class NoReadsError(TrialFileError):
    """The A that C reads is not known for a file, and never will be: no C is made of it."""


def reads_for(
    since: datetime,
    made: datetime,
    day: date,
    picked: Sequence[tuple[int, trial.Active]],
    data: bytes | _NotAsked | None,
) -> dict[int, int]:
    """The A that C reads for each active district of our file made at ``made``, in whole
    percent (docs/predict.md, "The A that C reads"): what the pass's beside record of that very
    file says; the file's own A where that record is of an older schema, or the file was made
    before ``since`` (``serving.reads_from``), when A was the A C was fitted on.

    Raises:
        NoReadsError: a file made since then with no such record, or one without a district C
            applies to.
    """
    own = {k: round(act.a * 100) for k, act in picked}
    if not own:
        return {}
    found: dict[int, int] | None = None
    if isinstance(data, bytes):
        try:
            body = json.loads(data)
            if (
                isinstance(body, dict)
                and body.get("schema_version") in RECORD_SCHEMAS
                and datetime.fromisoformat(str(body["generated_at"])).astimezone(UTC) == made
                and str(body["day"]) == day.isoformat()
            ):
                found = _reads(body)
                if found is None:
                    return own
        except (KeyError, TypeError, ValueError):
            found = None
    if found is None:
        if made < since:
            return own
        raise NoReadsError("the pass kept no record of the A that C reads for our file")
    missing = sorted(set(own) - set(found))
    if missing:
        raise NoReadsError(
            f"the pass's record has no A that C reads for {len(missing)} active districts"
        )
    return {k: found[k] for k in own}


type Keep = list[tuple[int, trial.Active, str, str, float, float, int]]


def _keep_of(
    picked: Sequence[tuple[int, trial.Active]],
    directory: Directory,
    zips: ZipPlaces,
    inputs: mapping.Inputs | None,
) -> Keep:
    """The active districts C is made for: a state with a climate region, snow on the grid and
    an eligible school (each with its snow, ice and schools from ``inputs``)."""
    ks = [k for k, _ in picked]
    if inputs is None:
        snow = ice = np.zeros(0)
        schools = np.zeros(0, dtype=np.int64)
    else:
        snow, ice, schools = trial.amounts(
            ks,
            directory.district,
            directory.eligible,
            zips.school_zip,
            np.isfinite(np.asarray(inputs.t, dtype=np.float64)),
            np.asarray(inputs.snow, dtype=np.float64),
            np.asarray(inputs.ice, dtype=np.float64),
        )
    keep: Keep = []
    for j, (k, act) in enumerate(picked):
        leaid = directory.district_ids[k]
        state = state_of(leaid)
        if state is None or not np.isfinite(snow[j]) or schools[j] <= 0:
            continue
        keep.append((k, act, leaid, state, float(snow[j]), float(ice[j]), int(schools[j])))
    return keep


def _c_of(  # noqa: PLR0913, PLR0917 - the model, the districts, their A and what C is made with
    setup: Setup,
    keep: Keep,
    reads: Mapping[int, int],
    morning: int | None,
    winter: str,
    fit: trial.Fit | None,
) -> npt.NDArray[np.int64]:
    """C for each kept district from the A it reads (``reads``; A as published where the file was
    made before the evening phase: that file shows A): the one vector call the pass makes too
    (:func:`trial.c_whole`)."""
    settings = setup.settings.model
    if morning is None or not keep:
        shown = np.array([x[1].a for x in keep])
        return trial.whole_percent(shown, settings.floor, settings.ceiling)
    a = np.array([reads[x[0]] for x in keep], dtype=np.int64) / 100
    beta = setup.model.beta if fit is None else np.array(fit.beta)
    keys: Mapping[str, float] = {} if fit is None else fit.keys
    return trial.c_whole(
        setup.model,
        a,
        np.array([x[4] for x in keep]),
        np.array([x[5] for x in keep]),
        np.array([x[1].warning for x in keep]),
        np.full(len(keep), float(morning)),
        np.array([keys.get(f"{x[3]}|{winter}", 0.0) for x in keep]),
        beta,
        settings.floor,
        settings.ceiling,
    )


def _block(verdict: str, record: PassRecord | None, **more: Any) -> dict[str, Any]:
    found: dict[str, Any] = {
        "verdict": verdict,
        "served": None if record is None else record.served,
        "why": None if record is None else record.why,
        "fit": None if record is None else (record.fit or "base")[:12],
        "cycle": None if record is None else zulu(record.cycle),
    }
    found.update(more)
    return found


def parity(  # noqa: PLR0911, PLR0912, PLR0913, PLR0915, PLR0917 - every class of verdict, in order
    setup: Setup,
    pair: PairFile,
    entries: Mapping[int, Mapping[str, Any]],
    picked: Sequence[tuple[int, trial.Active]],
    directory: Directory,
    zips: ZipPlaces,
    own: tuple[mapping.Inputs | None, datetime],
    data: bytes | None,
    read: Read | None,
    reads: Mapping[int, int],
) -> tuple[dict[str, Any], dict[int, int]]:
    """The parity block (DECISIONS2 1, T-B1): the pass's record of the paired file against C
    recomputed here from the record's own inputs (``reads``, the A that C reads, its fit by
    sha256, its blend cycle read here by this job's own reader, its phase, day and directory),
    tolerance 0; A itself is compared as published; and, once the record
    is of this file and says C was served, the chance each of its districts showed, whatever
    the verdict (T-N2: what the public saw, :func:`_seen`).

    Verdicts: ``none`` (no record of this file: a 404, or a record of another time, compared as
    a moment), ``not_ready``, ``explained`` (another model), ``unchecked`` (the record's cycle
    cannot be read here now), ``compared`` or ``fault``. Faults: another day, morning or
    directory; an unknown fit or one newer than the file could have had; a newer cycle; a
    district in one set only; another A; another C; snow or ice beyond the stored rounding; a
    served cell whose C is not A with no step, or a step that is not the record's C; and a
    file that served C (a step) with no record."""
    made = made_of(pair)
    lined = {k for k, entry in entries.items() if trial.trial_points(entry) != 0}
    no_record = [{"why": "a served file with no record"}] if lined else []
    if data is None:
        return _block("fault" if lined else "none", None, faults=no_record), {}
    try:
        record = record_of(data)
    except TrialFileError as error:
        return _block("fault" if lined else "none", None, cause=str(error), faults=no_record), {}
    if record.generated_at != made:
        cause = "the record is of another file"
        return _block("fault" if lined else "none", None, cause=cause, faults=no_record), {}
    # The record is of this file: where it says C was served, the chance the public saw on
    # each of its cells is scored from every verdict on (T-N2), never C the job computes.
    seen = _seen(record, entries)
    if record.served == "C" and record.schema < 2:  # noqa: PLR2004 - the held set's schema
        # Only a stage-2 pass writes one, and it served C on the whole country (stage 3).
        why = [{"why": "a record without the held set served C"}]
        return _block("fault", record, faults=why), seen
    if not record.ready:
        return _block("not_ready", record), seen
    if record.model != setup.model_id:
        return _block("explained", record, cause="model"), seen
    settings = setup.settings.model
    faults: list[dict[str, Any]] = []
    morning = trial.phase(made, pair.day, timedelta(minutes=settings.lead_minutes))
    if record.day != pair.day:
        faults.append({"why": f"the record is of {record.day}"})
    if record.morning != morning:
        faults.append({"why": f"the record's morning is {record.morning}, not {morning}"})
    other = directory.edition_of(record.directory, _content_of(record.directory))
    if other:
        faults.append({"why": f"the record's directory: {other}"})
    fit: trial.Fit | None = None
    if record.fit is not None:
        fit = next((f for f in setup.fits if f.sha256 == record.fit), None)
        if fit is None:
            faults.append({"why": "the record's fit is not in fits.json"})
        elif fit.made_at + timedelta(minutes=settings.fit_commit_minutes) > made:
            faults.append({"why": "the record's fit is newer than the file could have had"})
    if record.cycle > c_cycle(pair):
        faults.append({"why": "the record's cycle is newer than the file could have read"})
    # The legs that need no blend read (the steps against the record's held set and what it
    # served, the evidence, the key bound, the gate's settings) run on every record of this
    # file and model, so one whose cycle cannot be read here is still checked for them.
    legs = _step_faults(record, entries, lined)
    legs += _gate_faults(
        setup, record, _row_states(record, directory), fit, trial.winter_of(pair.day)
    )
    if faults:
        return _block("fault", record, faults=(faults + legs)[:FAULT_ROWS]), seen
    # A cycle that cannot be read here is unchecked, never a fault, unless a leg above failed.
    unread = "fault" if legs else "unchecked"
    shown: dict[str, Any] = {"faults": legs[:FAULT_ROWS]} if legs else {}
    inputs, cycle = own
    if record.cycle != cycle:
        if read is None:
            cause = "no blend read for the record's cycle"
            return _block(unread, record, cause=cause, **shown), seen
        try:
            hourly, got = read(pair.day, zips.zone, pair.issued_at, record.cycle)
        except Exception as error:  # the bucket: unchecked, never a fault
            return _block(unread, record, cause=type(error).__name__, **shown), seen
        if got != record.cycle:
            return _block(unread, record, cause=f"the bucket gave {zulu(got)}", **shown), seen
        inputs = mapping.inputs_of(hourly)
    keep = _keep_of(picked, directory, zips, inputs)
    c_rec = _c_of(setup, keep, reads, record.morning, trial.winter_of(pair.day), fit)
    job = {
        x[0]: (round(x[1].a * 100), int(c), round(x[4] * 100), round(x[5] * 1000))
        for x, c in zip(keep, c_rec.tolist(), strict=True)
    }
    rows = record.rows
    only_pass = sorted(set(rows) - set(job))
    only_job = sorted(set(job) - set(rows))
    for k in only_pass:
        faults.append({"k": k, "why": "in the record only"})
    for k in only_job:
        faults.append({"k": k, "why": "in the job only"})
    exact = 0
    for k in sorted(set(rows) & set(job)):
        a, c, snow, ice = rows[k]
        ja, jc, jsnow, jice = job[k]
        row = {"k": k, "a": a, "c": c, "c_job": jc}
        if a != ja:
            faults.append({**row, "why": "another A"})
        elif c != jc:
            faults.append({**row, "why": "another C"})
        elif (snow, ice) != (jsnow, jice):
            faults.append({**row, "why": "other snow or ice"})
        else:
            exact += 1
    faults.extend(legs)
    more: dict[str, Any] = {}
    if record.schema >= 2:  # noqa: PLR2004 - the held set's schema
        more = {
            "held": sum(1 for k in rows if k in record.held),
            "states": _states_block(record, keep),
        }
    block = _block(
        "fault" if faults else "compared",
        record,
        rows=len(rows),
        exact=exact,
        only_pass=len(only_pass),
        only_job=len(only_job),
        faults=faults[:FAULT_ROWS],
        **more,
    )
    return block, seen


def _step_faults(
    record: PassRecord, entries: Mapping[int, Mapping[str, Any]], lined: set[int]
) -> list[dict[str, Any]]:
    """The file's steps against its record (no blend read): where it says C was served, a step
    on a held district or on a day that starts at the cold start, a served C with no step, or a
    step that is not the record's C; where it says A, any step."""
    faults: list[dict[str, Any]] = []
    if record.served != "C":
        return [{"why": "a step on a file the record says served A"}] if lined else []
    for k, (a, c, _snow, _ice) in record.rows.items():
        entry = entries.get(k)
        if entry is None:
            continue
        step = trial.trial_points(entry)
        if k in record.held:
            if step != 0:
                faults.append({"k": k, "a": a, "c": c, "why": "a step on a held district"})
        elif starts_cold(entry):
            if step != 0:
                faults.append({"k": k, "a": a, "c": c, "why": "a step on a cold start day"})
        elif c != a and step == 0:
            faults.append({"k": k, "a": a, "c": c, "why": "a served C with no step"})
        elif step != 0 and round(float(entry["p_no_school"]) * 100) != c:
            faults.append({"k": k, "a": a, "c": c, "why": "a step that is not the record's"})
    return faults


def _row_states(record: PassRecord, directory: Directory) -> list[tuple[int, str]]:
    """Each of the record's rows with its district's state, by the directory (no blend read)."""
    ids = directory.district_ids
    found: list[tuple[int, str]] = []
    for k in sorted(record.rows):
        state = state_of(ids[k]) if 0 <= k < len(ids) else None
        if state is not None:
            found.append((k, state))
    return found


def _gate_faults(
    setup: Setup,
    record: PassRecord,
    rows: Sequence[tuple[int, str]],
    fit: trial.Fit | None,
    winter: str,
) -> list[dict[str, Any]]:
    """The legs of the held set this job can check from the record's own fit (stage 3, schema
    2, served or not): the record's gate is at least the job's own settings, and every row of a
    state under the evidence gate or over the key bound is held. The pass's other verdicts
    (each state's own clauses, ``district_max``) need its serving model: carried for the board,
    never trusted for scoring."""
    if record.schema < 2:  # noqa: PLR2004 - the held set's schema
        return []
    serving = setup.settings.serving
    least = record.least
    if least is None:
        return [{"why": "the record has no gate"}]
    days, neff, bound = least
    faults: list[dict[str, Any]] = []
    # Each leg is the pass's own predicate, so a value that is not a number fails it (c076d65):
    # ``not x >= least`` and ``not key <= bound``, never ``x < least`` or ``key > bound``.
    if not (
        days >= serving.min_state_days
        and neff >= serving.min_state_neff
        and bound <= serving.max_state_key
    ):
        faults.append({"why": "the record's gate is under the job's settings"})
    days = days if days >= serving.min_state_days else serving.min_state_days
    neff = neff if neff >= serving.min_state_neff else serving.min_state_neff
    bound = bound if bound <= serving.max_state_key else serving.max_state_key
    state_days = {} if fit is None else dict(fit.state_days)
    state_neff = {} if fit is None else dict(fit.state_neff)
    keys = {} if fit is None else dict(fit.keys)
    for k, state in rows:
        if k not in record.rows or k in record.held:
            continue
        found = state_neff.get(state)
        if not (state_days.get(state, 0) >= days and found is not None and found >= neff):
            faults.append({"k": k, "why": "C not held in a state under the evidence gate"})
        elif not keys.get(f"{state}|{winter}", 0.0) <= bound:
            faults.append({"k": k, "why": "C not held in a state over the key bound"})
    return faults


def _states_block(record: PassRecord, keep: Keep) -> dict[str, list[Any]]:
    """Each state of the record's rows: [active, held at A, held inside a state that serves,
    the pass's verdict] (the C file's pass block, for the board)."""
    found: dict[str, list[Any]] = {}
    for x in keep:
        k, state = x[0], x[3]
        if k not in record.rows:
            continue
        entry = found.setdefault(state, [0, 0, 0, record.states.get(state, "")])
        entry[0] += 1
        entry[1] += k in record.held
        entry[2] += k in record.inside
    return dict(sorted(found.items()))


def _seen(record: PassRecord, entries: Mapping[int, Mapping[str, Any]]) -> dict[int, int]:
    """Where the record of this file says C was served, the chance each of its cells showed:
    the record's C where the file has the step, else A (C rounded to A, or a cell left at A)."""
    if record.served != "C":
        return {}
    return {
        k: c if trial.trial_points(entries[k]) != 0 else a
        for k, (a, c, _snow, _ice) in record.rows.items()
        if k in entries
    }


def _content_of(stamp: Mapping[str, Any]) -> str | None:
    """The directory content digest the pass's record names (its ``content``: the pass's
    ``learn.content_key``, a sha256 where the deployed directory has one, else its stamp, which
    the edition check compares by itself)."""
    found = stamp.get("content", stamp.get("content_sha256"))
    hexdigits = set("0123456789abcdef")
    if isinstance(found, str) and len(found) == SHA256_HEX and set(found) <= hexdigits:
        return found
    return None


SHA256_HEX: Final = 64
"""The length of a sha256 in hex."""


def c_file(  # noqa: PLR0913, PLR0917 - the issue, its pair, our file, the places and the forecast
    setup: Setup,
    pair: PairFile,
    found: Mapping[str, Any],
    directory: Directory,
    zips: ZipPlaces,
    inputs: mapping.Inputs | None,
    cycle: datetime,
    *,
    record: bytes | _NotAsked | None = NOT_ASKED,
    read: Read | None = None,
) -> CFile:
    """The issue's C file from its pair, the predictions file it paired (``found``) and C's own
    blend read (``inputs`` at every ZIP code, of ``cycle``: :func:`c_blend`). On a calm issue
    (no district active, :func:`any_active`) nothing is read: ``inputs`` is ``None`` and
    ``cycle`` the newest C would read (:func:`c_cycle`).

    Raises:
        TrialFileError: the file's time does not read, ``cycle`` is newer than :func:`c_cycle`
            (a forecast the pass that made the file could not have read), or a district is active
            and there are no ``inputs``; :class:`NoReadsError` where the A that C reads is not
            known (:func:`reads_for`).
        served.ServedError: our file does not hold the day.
    """
    day = pair.day
    entries = day_entries(day, found, directory)
    made = made_of(pair)
    if cycle > c_cycle(pair):
        raise TrialFileError(
            f"C's blend cycle {zulu(cycle)} is newer than the newest posted when our file was "
            f"made ({zulu(c_cycle(pair))})"
        )
    picked = [
        (k, act) for k, entry in sorted(entries.items()) if (act := trial.active(entry)) is not None
    ]
    if picked and inputs is None:
        raise TrialFileError(f"{len(picked)} districts are active and C read no blend")
    settings, settings_from = setup.settings.model, setup.settings.serving.reads_from
    morning = trial.phase(made, day, timedelta(minutes=settings.lead_minutes))
    winter = trial.winter_of(day)
    fit = trial.fit_for(
        setup.fits, made, timedelta(minutes=settings.fit_commit_minutes), winter, setup.model_id
    )
    reads = (
        {k: round(act.a * 100) for k, act in picked}
        if morning is None  # made before the evening phase: C is A, whatever it would read
        else reads_for(settings_from, made, day, picked, record)
    )
    keep = _keep_of(picked, directory, zips, inputs)
    c_job = _c_of(setup, keep, reads, morning, winter, fit)
    passed: dict[str, Any] | None = None
    seen: dict[int, int] = {}
    if not isinstance(record, _NotAsked):
        passed, seen = parity(
            setup, pair, entries, picked, directory, zips, (inputs, cycle), record, read, reads
        )
    rows: list[CRow] = []
    any_served = False
    # Made while the job's own switch state said C (stage 3, DECISIONS3): every row scores what
    # the file showed (C with its step, A where it was held or not stepped), whatever the record
    # says or if it is missing; before a switch, C the job computes. A day that starts at the cold
    # start scores what the file showed on either side of a switch: no pass steps it.
    under_c = switched_at(setup.history, made, day)
    for (k, act, leaid, state, s, i, w), cj in zip(keep, c_job.tolist(), strict=True):
        shown = round(float(entries[k]["p_no_school"]) * 100)
        lined = trial.trial_points(entries[k]) != 0
        any_served |= lined
        rows.append(
            CRow(
                k=k,
                leaid=leaid,
                state=state,
                weight=w,
                a=round(act.a * 100),
                c=shown if lined or under_c or starts_cold(entries[k]) else seen.get(k, int(cj)),
                c_job=int(cj),
                snow=round(s * 100),
                ice=round(i * 1000),
                warning=int(act.warning),
                a_read=reads[k],
                klass=class_of(entries[k], warning=act.warning > 0),
            )
        )
    return CFile(
        day=day,
        issue=pair.issue,
        issued_at=pair.issued_at,
        predictions_at=pair.predictions_at,
        cycle=cycle,
        pair_cycle=pair.cycle,
        directory=dict(pair.directory),
        model=setup.model_id,
        morning=morning,
        fit=None
        if fit is None
        else {
            "through": fit.through.isoformat(),
            "made_at": zulu(fit.made_at),
            "sha256": fit.sha256,
        },
        served="C" if any_served else "A",
        rows=tuple(rows),
        passed=passed,
    )


# --- the run's C files ----------------------------------------------------------------------------


class Store(Protocol):
    """Where the trial's files are read and written (the live publisher)."""

    def read(self, key: str) -> bytes | None: ...

    def write(self, files: Mapping[str, bytes]) -> None: ...


@dataclass(slots=True)
class Maker:
    """A run's C files: made at each issue beside its pair, or backfilled, with the index."""

    setup: Setup
    index: Index
    start: datetime
    read: Read | None = None
    """C's own blend read (:func:`blend_read`), where its cycle is older than the pair's."""
    record: Callable[[datetime], bytes | None] | None = None
    """Stage 2: the predict pass's beside record at the paired file's commit (``None`` for a
    404; a failed read raises, so the C file is made next run); ``None``: not asked (no
    ``pass`` block)."""
    pending: dict[str, bytes] = field(default_factory=dict)
    changed: bool = False

    def wanted(self, day: date, issue: Issue) -> bool:
        """Whether an issue gets a C file: on or after ``trial.start`` and none yet."""
        return (
            pairs.issued_at(day, issue) >= self.start
            and (day.isoformat(), issue.value) not in self.index.have()
        )

    def add(
        self,
        pair: PairFile,
        found: Mapping[str, Any],
        directory: Directory,
        zips: ZipPlaces,
        inputs: mapping.Inputs,
    ) -> bool:
        """Make the pair's C file at its issue (when wanted), from the pair's own blend
        ``inputs`` where C's cycle is the pair's, else from one read of its own
        (:func:`c_blend`), and none on a calm issue (:func:`any_active`); any failure is logged
        and makes nothing, so the pair is still written and the backfill asks again."""
        if not self.wanted(pair.day, pair.issue):
            return False
        try:
            own, cycle = (
                c_blend(self.read, pair, zips.zone, inputs)
                if any_active(pair.day, found, directory)
                else (None, c_cycle(pair))  # a calm issue: nothing of the blend is used
            )
            if self.record is None:
                made = c_file(self.setup, pair, found, directory, zips, own, cycle)
            else:
                record = self.record(pair.issued_at)
                made = c_file(
                    self.setup,
                    pair,
                    found,
                    directory,
                    zips,
                    own,
                    cycle,
                    record=record,
                    read=self.read,
                )
        except Exception as error:  # nothing in C may stop a pair
            _out(f"competitor: trial: {pair.day} {pair.issue.value}: no C ({error!r})")
            return False
        self.keep(made)
        return True

    def keep(self, made: CFile) -> None:
        """Hold a C file made, and list it in the index."""
        key = key_of(made.day, made.issue)
        self.pending[key] = to_bytes(made)
        self.index.made[(made.day.isoformat(), made.issue.value)] = {
            "day": made.day.isoformat(),
            "issue": made.issue.value,
            "key": key,
            "districts": len(made.rows),
        }
        self.changed = True
        _out(
            f"competitor: trial: {made.day} {made.issue.value}: C for {len(made.rows)} active "
            f"districts (fit {'base' if made.fit is None else made.fit['through']}, "
            f"cycle {zulu(made.cycle)})"
        )
        passed = made.passed or {}
        if passed.get("verdict") == "fault":
            count = len(passed.get("faults") or ())
            _out(
                f"::warning::competitor: trial: parity fault on {made.day} {made.issue.value} "
                f"({count} row{'s' * (count != 1)})"
            )

    def skip(self, day: date, issue: Issue, why: str) -> None:
        """Record an issue that gets no C file, for good."""
        self.index.skipped[(day.isoformat(), issue.value)] = {
            "day": day.isoformat(),
            "issue": issue.value,
            "why": why,
        }
        self.changed = True
        _out(f"competitor: trial: {day} {issue.value}: no C for good ({why})")

    def files(self, now: datetime) -> dict[str, bytes]:
        """The C files made and the index, once, when anything is new."""
        if not self.changed:
            return {}
        found = {**self.pending, INDEX_KEY: self.index.to_bytes(now)}
        self.pending = {}
        self.changed = False
        return found


def maker_of(
    store: Store,
    read: Read | None = None,
    record: Callable[[datetime], bytes | None] | None = None,
) -> Maker | None:
    """The run's maker (``read``: C's own blend read), or ``None`` with one line when C cannot
    be made this run: the model or the settings do not hold, the index does not read (it is then
    never written over), or a read of the index or the fits failed (the host answered with an
    error: no C rather than a C made with the wrong fit; the backfill makes it next run with the
    fit made by the paired file's time, so the same one). A fits file that reads but does not
    parse makes C from the committed base, logged (it is never written over)."""
    try:
        settings = trial.load_settings()
        model = trial.load_model(settings.model.sha256)
        index = index_of(store.read(INDEX_KEY))
        held_fits = store.read(FITS_KEY)
        # What each file was made under (stage 3): a file made while the switch said C scores
        # what it showed. A switch state that does not read makes no C this run (as the index).
        state = trial.switch_of(
            store.read(SWITCH_KEY), trial.rule_sha256(settings), trial.model_sha256(settings)
        )
    except Exception as error:  # nothing in C may stop a pair: no C this run
        _out(f"competitor: trial: no C this run ({error})")
        return None
    try:
        fits = tuple(fits_of(held_fits))
    except TrialFileError as error:
        _out(f"competitor: trial: C from the committed base this run ({error})")
        fits = ()
    setup = Setup(model, settings, trial.model_sha256(settings), fits, tuple(state.history))
    return Maker(setup=setup, index=index, start=settings.rule.start, read=read, record=record)


def blend_read(reader: blend.Reader) -> Read:
    """C's blend read through the pairs' own reader: :data:`C_FIELDS` only, from the newest
    cycle given, stepping back as the pair's read does where a file is missing."""

    def read(
        day: date, zones: Sequence[str], issued: datetime, newest: datetime
    ) -> tuple[mapping.Hourly, datetime]:
        hourly, plan_of = blend.forecast_or_older(
            reader, day, zones, issued, newest, fields=C_FIELDS
        )
        return hourly, plan_of.newest

    return read


@dataclass(frozen=True, slots=True)
class Backfill:
    """What the backfill reads: our file then, C's own blend cycle (:func:`blend_read`), the
    directory."""

    predictions_at: Callable[[datetime], bytes]
    read: Read
    directory: Directory
    record: Callable[[datetime], bytes | None] | None = None
    """Stage 2: the predict pass's beside record at the paired file's commit (as
    :attr:`Maker.record`)."""


def backfill(  # noqa: PLR0913, PLR0917 - the world, the store, the places and the clock
    world: Backfill,
    store: Store,
    zips: ZipPlaces,
    maker: Maker,
    limit: int,
    now: Callable[[], datetime],
    read_pair: Callable[[bytes], PairFile],
) -> int:
    """Make the C file of every issue from ``trial.start`` on that has a pair and no C file
    (``limit`` at most), by the same code path as at the issue: our file as it stood then (it
    must be the pair's), the blend's newest cycle posted by the time that file was made
    (:func:`c_cycle`), the fit made by then. An issue whose pair was skipped for good is recorded
    as skipped; so is one whose blend, file or C still fails :data:`GIVE_UP_AFTER` after its
    moment, so a C that never computes is not read again every run. Writes only the C files and
    their index, never a pair or the pairs' index. Returns how many were made."""
    held = store.read(pairs.INDEX_KEY)
    for e in pairs.index_skipped(held):
        day, issue = date.fromisoformat(e["day"]), Issue(e["issue"])
        if maker.wanted(day, issue):
            maker.skip(day, issue, f"no pair: {e['why']}")
    todo = [
        (date.fromisoformat(e["day"]), Issue(e["issue"]), e["key"])
        for e in sorted(pairs.index_entries(held), key=lambda e: (e["day"], e["issue"]))
        if maker.wanted(date.fromisoformat(e["day"]), Issue(e["issue"]))
    ][: max(limit, 0)]
    made = 0
    for day, issue, key in todo:
        made += _backfill_one(world, store, zips, maker, (day, issue, key), now, read_pair)
    files = maker.files(now())
    if files:
        store.write(files)
    return made


def _said(error: Exception) -> str:
    """An error as the backfill logs it: a blend or network error with its type named."""
    if isinstance(error, (served.UnreadableError, blend.MissingFileError, TrialFileError)):
        return str(error)
    return f"{type(error).__name__}: {error}"


def _backfill_one(  # noqa: PLR0911, PLR0913, PLR0917 - as backfill, for one issue
    world: Backfill,
    store: Store,
    zips: ZipPlaces,
    maker: Maker,
    issue_key: tuple[date, Issue, str],
    now: Callable[[], datetime],
    read_pair: Callable[[bytes], PairFile],
) -> int:
    day, issue, key = issue_key
    try:
        data = store.read(key)
        if data is None:
            _out(f"competitor: trial: {day} {issue.value}: the pair does not read yet")
            return 0
        pair = read_pair(data)
        other = world.directory.edition_of(pair.directory)
        if other:
            maker.skip(day, issue, f"the pair is of another directory edition: {other}")
            return 0
        found = served.parse(world.predictions_at(pair.issued_at))
        if served.generated_at(found) != pair.predictions_at:
            maker.skip(day, issue, "our file then is not the one the pair holds")
            return 0
        inputs, cycle = (
            c_blend(world.read, pair, zips.zone, None)
            if any_active(day, found, world.directory)
            else (None, c_cycle(pair))  # a calm issue: nothing of the blend is used
        )
    except (
        served.UnreadableError,
        blend.MissingFileError,
        TrialFileError,
        blend.BlendError,
    ) as error:
        # A blend cycle that cannot cover the window (a paired file many hours stale) never will,
        # so it is given up like a missing file once GIVE_UP_AFTER has passed.
        if now() - pairs.issued_at(day, issue) > GIVE_UP_AFTER:
            maker.skip(day, issue, f"given up after {GIVE_UP_AFTER.days} days: {_said(error)}")
        else:
            _out(f"competitor: trial: {day} {issue.value}: not made ({_said(error)})")
        return 0
    except (pairs.PairError, served.ServedError) as error:
        maker.skip(day, issue, str(error))
        return 0
    except httpx.HTTPError as error:  # the network: asked again next run, never given up on
        _out(f"competitor: trial: {day} {issue.value}: not made ({_said(error)})")
        return 0
    try:
        record = None if world.record is None else world.record(pair.issued_at)
    except Exception as error:  # a failed read of the record: asked again (only a 404 is none)
        _out(f"competitor: trial: {day} {issue.value}: not made (the record: {_said(error)})")
        return 0
    try:
        made = (
            c_file(maker.setup, pair, found, world.directory, zips, inputs, cycle)
            if world.record is None
            else c_file(
                maker.setup, pair, found, world.directory, zips, inputs, cycle,
                record=record, read=world.read,
            )
        )  # fmt: skip
    except Exception as error:  # a C that does not compute: asked again, then given up on
        if now() - pairs.issued_at(day, issue) > GIVE_UP_AFTER:
            maker.skip(day, issue, f"C failed: {error!r}")
        else:
            _out(f"competitor: trial: {day} {issue.value}: no C ({error!r}); asked again next run")
        return 0
    maker.keep(made)
    return 1


def read_c_files(
    store: Store, index: Index, through: date
) -> tuple[list[CFile], set[tuple[date, str]]]:
    """Every C file the index lists up to ``through``, and the issues whose listed file did not
    read this run (one before the first weekday still open holds the run's rule decision:
    Addendum 2.4, :func:`trial_switch.through`)."""
    found: list[CFile] = []
    unread: set[tuple[date, str]] = set()
    for (day_text, issue), entry in sorted(index.made.items()):
        day = date.fromisoformat(day_text)
        if day > through:
            continue
        data = store.read(entry["key"])
        try:
            if data is None:
                raise TrialFileError("not on the host yet")
            found.append(from_bytes(data))
        except TrialFileError as error:
            _out(f"competitor: trial: {entry['key']}: {error}")
            unread.add((day, issue))
    return found, unread


def issues_from(start: datetime, through: date) -> Iterable[tuple[date, Issue]]:
    """Every weekday issue from ``start`` to ``through``."""
    day = start.date()
    while day <= through:
        if day.isoweekday() <= 5:  # noqa: PLR2004 - Monday to Friday
            for issue in Issue:
                if pairs.issued_at(day, issue) >= start:
                    yield day, issue
        day += timedelta(days=1)

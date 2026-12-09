"""C, the trial, at each issue: the per-issue C files, their index and the in-season fits file
(docs/competitor.md, "C, the trial: beside A on the live board").

At each issue the pairs job makes the pair and, in the same publish, the issue's C file
``v1/competitor/trial/days/<day>-<issue>.json``: for every district active at the issue
(:func:`snowlight.predict.trial.active`) with an eligible school on the blend's grid, its LEAID and
the LEAID's state, its eligible schools, A (the paired file's chance less any trial line), C as
the pass that made the paired file would have had it (``c_job``: that file's phase, the newest fit
committed before it was made, and the snow and ice of the newest blend cycle posted by the time it
was made, :func:`c_cycle`, never the newer cycle the pair reads at the issue moment), the published
C where one was served (stage 2; ``c`` is ``c_job`` until then), the snow and ice and the warning
flag. A calm issue writes an empty list, so "no C made" differs from "nothing active", and reads
no blend of C's own (:func:`any_active`).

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
from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS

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
COLUMNS: Final = ("k", "leaid", "state", "weight", "a", "c", "c_job", "snow", "ice", "warning")
"""A C file row's values, in order: the district's index in the file's directory edition, its
LEAID and the LEAID's state, its eligible schools, A, C and the job's C in whole percent, the snow
in hundredths of an inch, the ice in thousandths, and 1 on a warning class."""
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
    return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def from_bytes(data: bytes) -> CFile:
    """A stored C file.

    Raises:
        TrialFileError: it does not read, or its columns are not :data:`COLUMNS`.
    """
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise TrialFileError("the C file does not read: not an object of this schema")
        if tuple(body["columns"]) != COLUMNS:
            raise TrialFileError(f"the C file holds columns {body['columns']!r}")
        rows = []
        for item in body["districts"]:
            if len(item) != len(COLUMNS):
                raise TrialFileError("a C row does not hold every column")
            k, leaid, state, weight, a, c, c_job, snow, ice, warning = item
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
    left out (logged), never used.

    Raises:
        TrialFileError: the file does not read (it is then never written over).
    """
    if data is None:
        return []
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != SCHEMA_VERSION:
            raise TrialFileError("fits.json does not read: not an object of this schema")
        entries = list(body["fits"])
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, TrialFileError):
            raise
        raise TrialFileError(f"fits.json does not read: {type(error).__name__}") from error
    found: list[trial.Fit] = []
    for entry in entries:
        try:
            found.append(trial.fit_of(entry))
        except trial.TrialError as error:
            _out(f"competitor: trial: a fit is left out: {error}")
    return found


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
    """What every C file of a run is made with: the model, the settings, the fits."""

    model: trial.Model
    settings: trial.Settings
    model_id: str
    fits: tuple[trial.Fit, ...]


def state_of(leaid: str) -> str | None:
    """A district's state from its LEAID, where it has a climate region (the 48 and DC)."""
    state = STATE_BY_FIPS.get(leaid[:2])
    return state if state is not None and state in REGION_OF else None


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


def c_file(  # noqa: PLR0913, PLR0917 - the issue, its pair, our file, the places and the forecast
    setup: Setup,
    pair: PairFile,
    found: Mapping[str, Any],
    directory: Directory,
    zips: ZipPlaces,
    inputs: mapping.Inputs | None,
    cycle: datetime,
) -> CFile:
    """The issue's C file from its pair, the predictions file it paired (``found``) and C's own
    blend read (``inputs`` at every ZIP code, of ``cycle``: :func:`c_blend`). On a calm issue
    (no district active, :func:`any_active`) nothing is read: ``inputs`` is ``None`` and
    ``cycle`` the newest C would read (:func:`c_cycle`).

    Raises:
        TrialFileError: the file's time does not read, ``cycle`` is newer than :func:`c_cycle`
            (a forecast the pass that made the file could not have read), or a district is active
            and there are no ``inputs``.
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
    settings = setup.settings.model
    morning = trial.phase(made, day, timedelta(minutes=settings.lead_minutes))
    winter = trial.winter_of(day)
    fit = trial.fit_for(
        setup.fits, made, timedelta(minutes=settings.fit_commit_minutes), winter, setup.model_id
    )
    beta = setup.model.beta if fit is None else np.array(fit.beta)
    keys: Mapping[str, float] = {} if fit is None else fit.keys
    keep: list[tuple[int, trial.Active, str, str, float, float, int]] = []
    for j, (k, act) in enumerate(picked):
        leaid = directory.district_ids[k]
        state = state_of(leaid)
        if state is None or not np.isfinite(snow[j]) or schools[j] <= 0:
            continue
        keep.append((k, act, leaid, state, float(snow[j]), float(ice[j]), int(schools[j])))
    a = np.array([x[1].a for x in keep])
    if morning is None or not keep:
        c_job = trial.whole_percent(a, settings.floor, settings.ceiling)
    else:
        p = trial.chance(
            setup.model,
            a,
            np.array([x[4] for x in keep]),
            np.array([x[5] for x in keep]),
            np.array([x[1].warning for x in keep]),
            np.full(len(keep), float(morning)),
            np.array([keys.get(f"{x[3]}|{winter}", 0.0) for x in keep]),
            beta,
        )
        c_job = trial.whole_percent(p, settings.floor, settings.ceiling)
    rows: list[CRow] = []
    any_served = False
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
                c=shown if lined else int(cj),
                c_job=int(cj),
                snow=round(s * 100),
                ice=round(i * 1000),
                warning=int(act.warning),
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
            made = c_file(self.setup, pair, found, directory, zips, own, cycle)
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


def maker_of(store: Store, read: Read | None = None) -> Maker | None:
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
    except Exception as error:  # nothing in C may stop a pair: no C this run
        _out(f"competitor: trial: no C this run ({error})")
        return None
    try:
        fits = tuple(fits_of(held_fits))
    except TrialFileError as error:
        _out(f"competitor: trial: C from the committed base this run ({error})")
        fits = ()
    setup = Setup(model, settings, trial.model_sha256(settings), fits)
    return Maker(setup=setup, index=index, start=settings.rule.start, read=read)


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
        made = c_file(maker.setup, pair, found, world.directory, zips, inputs, cycle)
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

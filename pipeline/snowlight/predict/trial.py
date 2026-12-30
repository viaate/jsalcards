"""C, the trial: the model beside A, the chance without the test step (docs/competitor.md, "C,
the trial").

The competitor job imports this module for its C files and scores (``snowlight.competitor``'s
``trial_issue`` and ``trial_score``); in the predict pass only :mod:`trial_read` and
:mod:`trial_serve` import it (stage 2), and C moves a published chance only where switch.json says
C and every check on the pass holds (docs/predict.md, "The trial on the passes").

**The model** (``data/predict/trial.json``, aggregates only, its sha256 pinned in
``config/trial.yaml``) is a logistic on A's logit, fitted once on the round-2 frame (winters
2020-21 to 2025-26, no row on or after 2026-07-01):

    eta = beta0 + a[state|winter] + beta_o * logit(A) + beta_snow * (log1p(snow) - m_s)
          + beta_ice * (log1p(10 * ice) - m_i) + beta_warn * warning + beta_morn * morning

with A held to [1e-4, 1 - 1e-4] before its logit and C to the same range after (round 2's own
clips), then to the published range [floor, ceiling] in whole percent, as A is published. It applies
on active district-days only (:func:`active`); every other district-day keeps A.

**In-season learning** (the Laplace route, DECISIONS Addendum 1 and 2): the pre-season frame is
replaced by a Gaussian on the 6 globals, centred at the committed fit, with the fit's observed
information on them as its precision (every other coefficient marginalised out). Each in-season
fit (:func:`refit`) jointly maximises that Gaussian, this winter's state keys under N(0, tau_sw^2)
and the in-season rows' plain likelihood.

**Which fit an issue uses** (:func:`fit_for`): the newest fit, by (made_at, through), made at least
``model.fit_commit_minutes`` before the paired predictions file was made, so it was committed on
the live host by then (DECISIONS 4, L-B2), and of the issue's own winter.
"""

import hashlib
import json
import math
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Any, Final, Literal

import numpy as np
import numpy.typing as npt
import yaml  # type: ignore[import-untyped, unused-ignore]
from pydantic import BaseModel, ConfigDict, Field, field_validator

from snowlight.predict.geography import REGION_OF, STATE_BY_FIPS

type Floats = npt.NDArray[np.float64]
type Ints = npt.NDArray[np.int64]
type Bools = npt.NDArray[np.bool_]

PIPELINE_ROOT: Final = Path(__file__).resolve().parents[2]
MODEL_PATH: Final = PIPELINE_ROOT / "data" / "predict" / "trial.json"
CONFIG_PATH: Final = PIPELINE_ROOT / "config" / "trial.yaml"
SCHEMA_VERSION: Final = 1
FILES_SCHEMA_VERSION: Final = 1
"""The schema of the trial's files on the live host (``fits.json``, ``switch.json``)."""

GLOBALS: Final = ("beta0", "beta_o", "beta_snow", "beta_ice", "beta_warn", "beta_morn")
WARNING_ALERTS: Final = frozenset({"winter_storm_warning", "blizzard_warning", "ice_storm_warning"})
"""The class alerts that are warnings (the frame's ``x_warning``: snow warning, blizzard, ice)."""
WARNING_WEATHERS: Final = frozenset({"lake_snow"})
"""The class weathers with no one alert kind that are warnings (lake effect snow)."""
INACTIVE_WEATHERS: Final = frozenset({"tropical"})
"""A storm class C never applies on: C was fitted on winter classes only."""
LEFT_AT_A: Final = frozenset({"said_open", "outlook"})
"""Reasons whose day keeps A: the district said school is on (the floor wins), or the
night-before outlook lines the day."""
TRIAL_KIND: Final = "trial"
"""The reason kind of the trial's step line (stage 2); A is the chance less its points."""
FORECAST: Final = "forecast"
STATE_RECORD: Final = "state_record"
"""A base from a state's own school records: an alert class's days (Missouri's alert days,
``model.alert_levels``) where it names an alert or a weather, else the day after a closing."""
AFTER_HIGH: Final = "after_high"
"""A base from the forecast high of a day after a closing (``model.day_after_high``): an alert
day held up by it where it names an alert or a weather."""
COLD_START: Final = "cold_start"
"""The base of a cold warning day that starts by ``config/predict.yaml`` ``cold_start``: a day of
its class as it was on the class's level, so C learns from it as before (it reads its own A). No
pass shows C on it, so it is scored as A on both sides. A very cold morning with no such warning
(``cold_morning``) is no day of C at all, a snow alert out or not: C knows nothing of the cold."""
EVENING_UTC: Final = time(3, 0)
MORNING_UTC: Final = time(11, 0)
JULY: Final = 7

TRIAL_RULE_SHA256: Final = "ca08b4648ade19cb8177b307736a0399ca0fadf8db001d050807a33ccc86150e"
"""The sha256 of the pre-registered switch rule (``config/trial.yaml``'s ``rule`` block,
:func:`rule_sha256`), locked 2026-12-09 before any live C was scored. A test holds the two equal,
so the rule never changes without this."""

NEWTON_STEPS: Final = 100
NEWTON_TOL: Final = 1e-9
"""A fit stops once every gradient entry is under this times (1 + the rows' weight)."""
ARMIJO: Final = 1e-4
HALVINGS: Final = 60


class TrialError(ValueError):
    """The model, the settings or a fit that does not read or does not hold."""


# --- the settings -----------------------------------------------------------------------------


class _Settings(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ModelSettings(_Settings):
    """C itself (``model:``): which trial.json, and how the job computes C at an issue."""

    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    lead_minutes: int = Field(ge=0, le=120)
    fit_commit_minutes: int = Field(ge=0, le=120)
    refit_key_bound: float = Field(gt=0)
    floor: float = Field(gt=0, lt=0.5)
    ceiling: float = Field(gt=0.5, lt=1)


class Ship(_Settings):
    """C's bar on a measure where A makes no call at that threshold and C does (Addendum 1.1)."""

    prec50: float = Field(gt=0, le=1)
    prec90: float = Field(gt=0, le=1)
    prec99: float = Field(gt=0, le=1)


class Bootstrap(_Settings):
    """The Brier gain's resamples."""

    reps: int = Field(ge=100)
    level: float = Field(gt=0, lt=1)
    seed: int


MEASURES: Final = (
    "auc",
    "brier",
    "ece",
    "prec50",
    "fa_at_a_recall",
    "prec90",
    "prec99",
    "log_loss",
)


class Rule(_Settings):
    """The switch rule (``rule:``), pre-registered; only this block is hashed."""

    start: datetime
    min_closing_storms: int = Field(ge=1)
    min_closed_district_days: int = Field(ge=1)
    min_mo_closing_storms: int = Field(ge=0)
    closing_storm_min: int = Field(ge=1)
    mo_storm_min: int = Field(ge=1)
    measures: tuple[str, ...]
    ship: Ship
    bootstrap: Bootstrap
    mo_brier_slack: float = Field(ge=0)
    revert_storms: int = Field(ge=1)
    reswitch_after_revert: bool
    giveup_hours: int = Field(ge=1)

    @field_validator("measures")
    @classmethod
    def _eight(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        if tuple(value) != MEASURES:
            raise ValueError(f"rule.measures are {list(MEASURES)}, not {list(value)}")
        return value

    @field_validator("start")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        if value.utcoffset() != timedelta(0):
            raise ValueError("rule.start is a UTC moment")
        return value.astimezone(UTC)


class ServingSettings(_Settings):
    """The predict pass's C (``serving:``, stage 2, docs/predict.md "The trial on the passes"):
    outside every hash, so a change here moves neither :func:`rule_sha256` nor
    :func:`model_sha256`."""

    dry_run: bool
    dry_build: bool
    hold_seconds: float = Field(gt=0, le=60)
    workers: int = Field(ge=1, le=16)
    max_api_bytes: int = Field(gt=0)
    max_message_bytes: int = Field(gt=0)
    max_read_bytes: int = Field(gt=0)
    hold_cycles: int = Field(ge=0, le=6)
    hold_minutes: int = Field(ge=0, le=120)
    stale_days: int = Field(ge=1)
    parity_window: int = Field(ge=1)
    parity_min: int = Field(ge=1)
    parity_faults: int = Field(ge=0)
    parity_days: int = Field(ge=1)
    trial_margin_raw: int = Field(ge=0)
    trial_margin_gzip: int = Field(ge=0)
    row_bytes: int = Field(ge=0)
    row_gzip_bytes: int = Field(ge=0)
    dry_build_seconds: float = Field(gt=0)
    min_state_days: int = Field(ge=1)
    """Stage 3: C serves only in a state whose fit counted this many alert days this winter
    (``Fit.state_days``)."""
    min_state_neff: float = Field(gt=0)
    """Stage 3: and this effective count of labeled district-days (``Fit.state_neff``)."""
    max_state_key: float = Field(ge=-10, le=10)
    """Stage 3: a state whose key is above this is held at A whole (C itself never changes)."""
    reads_from: datetime
    """A predictions file made from then on needs the pass's record of the A that C reads
    (docs/predict.md, "The A that C reads"): with none, no C is made of it. An older file's own A
    is the one C reads."""

    @field_validator("reads_from")
    @classmethod
    def _utc(cls, value: datetime) -> datetime:
        if value.utcoffset() != timedelta(0):
            raise ValueError("serving.reads_from is a UTC moment")
        return value.astimezone(UTC)


class Settings(_Settings):
    """Every setting of ``config/trial.yaml``."""

    serve: Literal["off", "auto"]
    model: ModelSettings
    rule: Rule
    serving: ServingSettings

    @field_validator("serve", mode="before")
    @classmethod
    def _off(cls, value: object) -> object:
        """``serve: off`` unquoted is YAML's false: it is the kill switch, never unreadable
        (an unreadable branch-head copy would keep the run's own value)."""
        return "off" if value is False else value


def serve_of(text: str) -> str | None:
    """The kill switch of a ``trial.yaml``'s text, read alone (the branch head's copy, stage 3):
    ``auto`` only where ``serve`` is exactly ``auto``; ``off`` for any other value, a missing
    key or a document that is not a mapping. Where the text is not YAML (a slip anywhere in
    it), its top-level ``serve:`` lines alone: ``off`` where any says other than ``auto``, else
    ``None`` (the run keeps its own value). No other setting is read, so no later setting can
    blind the kill switch."""
    try:
        body = yaml.safe_load(text)
    except yaml.YAMLError:
        said = [_bare(found.group(1)) for found in SERVE_LINE.finditer(text)]
        return "off" if any(value != "auto" for value in said) else None
    value = body.get("serve") if isinstance(body, dict) else None
    return "auto" if isinstance(value, str) and value == "auto" else "off"


SERVE_LINE: Final = re.compile(r"^serve:(.*)$", re.MULTILINE)
"""A top-level ``serve:`` line of a ``trial.yaml`` that is not YAML (:func:`serve_of`)."""


def _bare(value: str) -> str:
    """A ``serve:`` line's value as written: its comment, its spaces and one pair of quotes
    off."""
    found = re.sub(r"\s+#.*$", "", value).strip()
    if len(found) > 1 and found[0] == found[-1] and found[0] in "'\"":
        found = found[1:-1]
    return found


def read_settings(text: str) -> Settings:
    """The settings of a ``trial.yaml``'s text.

    Raises:
        TrialError: it is not YAML or a setting is missing or out of range.
    """
    try:
        return Settings.model_validate(yaml.safe_load(text))
    except (yaml.YAMLError, ValueError) as error:
        raise TrialError(f"config/trial.yaml does not read: {error}") from error


def load_settings(path: Path = CONFIG_PATH) -> Settings:
    """The committed settings.

    Raises:
        TrialError: they do not read.
        OSError: the file cannot be read.
    """
    return read_settings(path.read_text(encoding="utf-8"))


def _digest(body: object) -> str:
    text = json.dumps(body, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()


def rule_sha256(settings: Settings) -> str:
    """The sha256 of the ``rule`` block as key-sorted compact JSON (the kill switch and the
    model block are outside it)."""
    return _digest(settings.rule.model_dump(mode="json"))


def model_sha256(settings: Settings) -> str:
    """What makes C one model: the sha256 of the ``model`` block (trial.json's own sha256 is in
    it) as key-sorted compact JSON."""
    return _digest(settings.model.model_dump(mode="json"))


# --- the model --------------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Model:
    """The committed fit: the 6 globals, the centring, the Gaussian's precision and the key
    spread."""

    beta: Floats
    m_s: float
    m_i: float
    precision: Floats
    tau_sw: float
    offset_clip: float
    chance_clip: float
    sha256: str


def read_model(data: bytes, sha256: str) -> Model:
    """The model of a ``trial.json``'s bytes, refused unless its sha256 is ``sha256``.

    Raises:
        TrialError: another sha256, or it does not read.
    """
    found = hashlib.sha256(data).hexdigest()
    if found != sha256:
        raise TrialError(f"trial.json has sha256 {found[:12]}, not the pinned {sha256[:12]}")
    try:
        body = json.loads(data)
        if body["schema_version"] != SCHEMA_VERSION:
            raise TrialError(f"trial.json schema_version {body['schema_version']!r}")
        beta = np.array([float(body["global"][name]) for name in GLOBALS])
        precision = np.array(body["precision"], dtype=np.float64)
        model = Model(
            beta=beta,
            m_s=float(body["centering"]["m_s"]),
            m_i=float(body["centering"]["m_i"]),
            precision=precision,
            tau_sw=float(body["hyp"]["tau_sw"]),
            offset_clip=float(body["offset_clip"]),
            chance_clip=float(body["chance_clip"]),
            sha256=found,
        )
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, TrialError):
            raise
        raise TrialError(f"trial.json does not read: {type(error).__name__}") from error
    if precision.shape != (len(GLOBALS), len(GLOBALS)) or not np.all(np.isfinite(precision)):
        raise TrialError("trial.json's precision is not 6 x 6")
    if np.min(np.linalg.eigvalsh(0.5 * (precision + precision.T))) <= 0:
        raise TrialError("trial.json's precision is not positive definite")
    if not np.all(np.isfinite(beta)) or model.tau_sw <= 0:
        raise TrialError("trial.json's globals or key spread do not hold")
    return model


def load_model(sha256: str, path: Path = MODEL_PATH) -> Model:
    """The committed model, refused unless its sha256 is the pinned one.

    Raises:
        TrialError: another sha256, or it does not read.
        OSError: the file cannot be read.
    """
    return read_model(path.read_bytes(), sha256)


def logit(p: Floats, clip: float) -> Floats:
    """The logit of chances held to [clip, 1 - clip]."""
    q = np.clip(np.asarray(p, dtype=np.float64), clip, 1 - clip)
    return np.asarray(np.log(q / (1 - q)))


def sigmoid(z: Floats) -> Floats:
    """The logistic function (round 2's form)."""
    return np.asarray(0.5 * (1 + np.tanh(0.5 * np.asarray(z, dtype=np.float64))))


def design(  # noqa: PLR0913, PLR0917 - the model and each input
    model: Model, a: Floats, snow: Floats, ice: Floats, warning: Floats, morning: Floats
) -> Floats:
    """Each row's six global inputs: 1, logit(A), centred log snow and ice, warning, morning.
    ``snow`` and ``ice`` are inches (ice: of ice accretion)."""
    rows = np.asarray(a, dtype=np.float64).shape[0]
    return np.column_stack(
        [
            np.ones(rows),
            logit(a, model.offset_clip),
            np.log1p(np.nan_to_num(np.asarray(snow, dtype=np.float64))) - model.m_s,
            np.log1p(10 * np.nan_to_num(np.asarray(ice, dtype=np.float64))) - model.m_i,
            np.nan_to_num(np.asarray(warning, dtype=np.float64)),
            np.asarray(morning, dtype=np.float64),
        ]
    )


def chance(  # noqa: PLR0913, PLR0917 - the model, each input, the keys and the globals
    model: Model,
    a: Floats,
    snow: Floats,
    ice: Floats,
    warning: Floats,
    morning: Floats,
    key: Floats | float = 0.0,
    beta: Floats | None = None,
) -> Floats:
    """C on active rows (round 2's ``predict``, held to [chance_clip, 1 - chance_clip]):
    ``key`` each row's state key (0 where the state has none), ``beta`` the globals of the fit in
    use (the committed ones by default)."""
    globals_ = model.beta if beta is None else np.asarray(beta, dtype=np.float64)
    eta = design(model, a, snow, ice, warning, morning) @ globals_ + key
    return np.asarray(np.clip(sigmoid(eta), model.chance_clip, 1 - model.chance_clip))


def whole_percent(p: Floats, floor: float, ceiling: float) -> Ints:
    """Chances as published: held to [floor, ceiling], in whole percent."""
    held = np.clip(np.asarray(p, dtype=np.float64), floor, ceiling)
    return np.asarray(np.rint(held * 100), dtype=np.int64)


# --- where and when C applies -----------------------------------------------------------------


def winter_of(day: date) -> str:
    """A school day's winter: ``2026-27`` from July 1, 2026 to June 30, 2027."""
    start = day.year - (day.month < JULY)
    return f"{start}-{(start + 1) % 100:02d}"


def key_of(state: str, day: date) -> str:
    """A state's in-season key on a day: ``ST|YYYY-YY``."""
    return f"{state}|{winter_of(day)}"


@dataclass(frozen=True, slots=True)
class Active:
    """An active district-day at an issue: A as the file gave it (less any trial line) and
    whether its class is a warning."""

    a: float
    warning: float


def trial_points(entry: Mapping[str, Any]) -> int:
    """The points of a day's trial line (0 when it has none: every file before stage 2)."""
    reasons = entry.get("why", {}).get("reasons", ())
    return sum(int(r.get("points", 0)) for r in reasons if r.get("kind") == TRIAL_KIND)


def active_of(  # noqa: PLR0913, PLR0917 - the day's fields the predicate reads
    state: str | None,
    base_kind: str | None,
    base_of: str | None,
    weather: str | None,
    alert: str | None,
    kinds: Sequence[str],
) -> float | None:
    """The predicate both sides run (L-N1): C applies to a forecast day whose base is a storm
    class (advisory, cold, lake snow, snow warning, ice or blizzard; never tropical), or a
    state's own record of such a class's days (:func:`alert_base`), a district's own, with no
    said-open or outlook line; its warning input (1 on a warning class), else ``None``. The
    predict pass calls it on the values it holds; :func:`active` on a file's JSON."""
    if (
        state != FORECAST
        or not alert_base(base_kind, weather, alert)
        or (base_of or "districts") != "districts"
    ):
        return None
    if weather in INACTIVE_WEATHERS or any(kind in LEFT_AT_A for kind in kinds):
        return None
    warning = alert in WARNING_ALERTS or weather in WARNING_WEATHERS
    return 1.0 if warning else 0.0


def alert_base(kind: str | None, weather: str | None, alert: str | None) -> bool:
    """Whether a day's base counts an alert class: a storm class's level, or a state's own
    record of the class's days in its place (Missouri's alert days, ``model.alert_levels``),
    which names the alert or the weather. A state's record of the day after names neither, and so
    does a day after a closing that follows its forecast high: that day has no alert class. An
    alert day either holds up names its own."""
    return kind in {"class", COLD_START} or (
        kind in {STATE_RECORD, AFTER_HIGH} and (weather or alert) is not None
    )


def active(entry: Mapping[str, Any]) -> Active | None:
    """Whether C applies to a district's day entry of a predictions file, and its inputs there
    (:func:`active_of` on its fields). ``a`` is the file's chance less any trial line's points
    (L-N3), so A is the paired file's own."""
    why = entry.get("why", {})
    base = why.get("base", {})
    warning = active_of(
        entry.get("state"),
        base.get("kind"),
        base.get("of"),
        base.get("weather"),
        base.get("alert"),
        [str(r.get("kind")) for r in why.get("reasons", ())],
    )
    if warning is None:
        return None
    a = round(float(entry["p_no_school"]) * 100 - trial_points(entry)) / 100
    return Active(a=a, warning=warning)


def c_whole(  # noqa: PLR0913, PLR0917 - the model, each input, the keys, the globals and the range
    model: Model,
    a: Floats,
    snow: Floats,
    ice: Floats,
    warning: Floats,
    morning: Floats,
    key: Floats,
    beta: Floats,
    floor: float,
    ceiling: float,
) -> Ints:
    """C as published, in whole percent, for every row at once: the one vector call both the
    job (``trial_issue.c_file``) and the predict pass (``trial_serve.Plan.chances``) make on
    the same arrays, so the two agree to the bit (T-N1: tolerance 0)."""
    p = chance(model, a, snow, ice, warning, morning, key, beta)
    return whole_percent(p, floor, ceiling)


def phase(made: datetime, day: date, lead: timedelta) -> int | None:
    """C's ``morning`` input for a file made at ``made`` serving school day ``day``: 0 (the
    evening phase) from ``lead`` before 03:00 UTC on the day, 1 (the morning phase) from ``lead``
    before 11:00 UTC, ``None`` before the evening phase (that file shows A)."""
    at = made.astimezone(UTC)
    if at >= datetime.combine(day, MORNING_UTC, tzinfo=UTC) - lead:
        return 1
    if at >= datetime.combine(day, EVENING_UTC, tzinfo=UTC) - lead:
        return 0
    return None


def amounts(  # noqa: PLR0913, PLR0917 - the schools, their ZIP codes and the grid
    districts: Sequence[int],
    district_of_school: Ints,
    eligible: Bools,
    school_zip: Ints,
    inside: Bools,
    snow_z: Floats,
    ice_z: Floats,
) -> tuple[Floats, Floats, Ints]:
    """Each district's snow and ice: the school-weighted means over its eligible schools' ZIP
    codes on the blend's grid (NaN where none is), and its eligible schools."""
    on_grid = eligible & inside[school_zip]
    count = np.bincount(district_of_school[eligible], minlength=max(districts, default=-1) + 1)
    n = len(count)
    keep = on_grid & (district_of_school < n)
    d = district_of_school[keep]
    z = school_zip[keep]
    grid = np.bincount(d, minlength=n).astype(np.float64)
    snow = np.bincount(d, np.nan_to_num(snow_z[z]), minlength=n)
    ice = np.bincount(d, np.nan_to_num(ice_z[z]), minlength=n)
    with np.errstate(invalid="ignore", divide="ignore"):
        snow_d = np.where(grid > 0, snow / grid, np.nan)
        ice_d = np.where(grid > 0, ice / grid, np.nan)
    pick = np.asarray(list(districts), dtype=np.int64)
    if not len(pick):
        empty = np.zeros(0)
        return empty, empty, np.zeros(0, dtype=np.int64)
    return snow_d[pick], ice_d[pick], np.asarray(count[pick], dtype=np.int64)


# --- the in-season fits -----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class Fit:
    """One in-season fit: through the newest day every earlier day of the winter was final at
    ``made_at``, its globals and its state keys."""

    through: date
    made_at: datetime
    winter: str
    model: str
    """The model it is of (:func:`model_sha256`)."""
    beta: tuple[float, ...]
    keys: Mapping[str, float]
    rows: int
    days: int
    sha256: str = ""
    state_days: Mapping[str, int] = field(default_factory=dict)
    """Stage 2: each state's distinct finished days of this winter with a labeled active row the
    fit counted (the trial step's ``days``); empty on every fit before stage 2."""
    state_neff: Mapping[str, float] = field(default_factory=dict)
    """Stage 3: each state's effective count of the labeled district-days the fit counted,
    ``(sum w)^2 / sum w^2`` with ``w`` each district-day's fit weight (Kish); empty on every fit
    before stage 3 (serving then holds every state)."""

    def body(self) -> dict[str, Any]:
        """The fit as fits.json holds it, less its sha256 (``state_days`` only where it holds
        any, so every earlier fit still matches its sha256)."""
        found: dict[str, Any] = {
            "through": self.through.isoformat(),
            "made_at": self.made_at.astimezone(UTC).isoformat().replace("+00:00", "Z"),
            "winter": self.winter,
            "model": self.model,
            "globals": [float(v) for v in self.beta],
            "keys": {k: float(v) for k, v in sorted(self.keys.items())},
            "rows": self.rows,
            "days": self.days,
        }
        if self.state_days:
            found["state_days"] = {k: int(v) for k, v in sorted(self.state_days.items())}
        if self.state_neff:
            found["state_neff"] = {k: float(v) for k, v in sorted(self.state_neff.items())}
        return found

    def sealed(self) -> "Fit":
        """The fit with its sha256 (of :meth:`body` as key-sorted compact JSON)."""
        return Fit(
            through=self.through,
            made_at=self.made_at,
            winter=self.winter,
            model=self.model,
            beta=self.beta,
            keys=dict(self.keys),
            rows=self.rows,
            days=self.days,
            sha256=_digest(self.body()),
            state_days=dict(self.state_days),
            state_neff=dict(self.state_neff),
        )

    def entry(self) -> dict[str, Any]:
        """The fit's fits.json entry."""
        return {**self.body(), "sha256": self.sha256}


def fit_of(entry: Mapping[str, Any]) -> Fit:
    """A fits.json entry, checked against its own sha256.

    Raises:
        TrialError: it does not read or its sha256 is not its body's.
    """
    try:
        found = Fit(
            through=date.fromisoformat(str(entry["through"])),
            made_at=datetime.fromisoformat(str(entry["made_at"])).astimezone(UTC),
            winter=str(entry["winter"]),
            model=str(entry["model"]),
            beta=tuple(float(v) for v in entry["globals"]),
            keys={str(k): float(v) for k, v in dict(entry["keys"]).items()},
            rows=int(entry["rows"]),
            days=int(entry["days"]),
            sha256=str(entry["sha256"]),
            state_days={str(k): int(v) for k, v in dict(entry.get("state_days", {})).items()},
            state_neff={str(k): float(v) for k, v in dict(entry.get("state_neff", {})).items()},
        )
    except (KeyError, TypeError, ValueError) as error:
        raise TrialError(f"a fit does not read: {type(error).__name__}") from error
    if len(found.beta) != len(GLOBALS):
        raise TrialError("a fit holds other than 6 globals")
    if found.sealed().sha256 != found.sha256:
        raise TrialError(f"the fit through {found.through} is not its own sha256")
    return found


def fit_for(
    fits: Sequence[Fit], made: datetime, commit: timedelta, winter: str, model: str
) -> Fit | None:
    """The fit a file made at ``made`` would have had: the newest by (made_at, through) of
    ``model`` and ``winter`` made at least ``commit`` before, or ``None`` (the committed base)."""
    usable = [
        f
        for f in fits
        if f.model == model and f.winter == winter and f.made_at + commit <= made.astimezone(UTC)
    ]
    return max(usable, key=lambda f: (f.made_at, f.through), default=None)


@dataclass(frozen=True, slots=True)
class Rows:
    """In-season rows for a fit: each row's state key, inputs, outcome and schools."""

    key: tuple[str, ...]
    a: Floats
    snow: Floats
    ice: Floats
    warning: Floats
    morning: Floats
    y: Floats
    w: Floats

    def __len__(self) -> int:
        return len(self.key)


@dataclass(frozen=True, slots=True)
class Optimum:
    """A fit's optimum and how the Newton steps ended."""

    beta: Floats
    keys: dict[str, float]
    steps: int
    converged: bool
    gradient: float
    objective: float = field(default=math.nan)


def _objective(  # noqa: PLR0913, PLR0917 - the parameters and the problem
    x: Floats, g: Floats, code: Ints, y: Floats, w: Floats, model: Model, centre: Floats
) -> tuple[float, Floats, Floats]:
    ng = len(GLOBALS)
    beta, keys = x[:ng], x[ng:]
    eta = g @ beta + keys[code]
    p = sigmoid(eta)
    ll = y * -np.logaddexp(0.0, -eta) + (1 - y) * -np.logaddexp(0.0, eta)
    dg = beta - centre
    tau2 = model.tau_sw**2
    value = float(-np.sum(w * ll) + 0.5 * dg @ model.precision @ dg + 0.5 * np.sum(keys**2) / tau2)
    resid = w * (y - p)
    grad = np.concatenate(
        [-(g.T @ resid) + model.precision @ dg, -np.bincount(code, resid, len(keys)) + keys / tau2]
    )
    h = w * p * (1 - p)
    hess = np.zeros((len(x), len(x)))
    hess[:ng, :ng] = g.T @ (g * h[:, None]) + model.precision
    cross = np.zeros((ng, len(keys)))
    np.add.at(cross.T, code, g * h[:, None])
    hess[:ng, ng:] = cross
    hess[ng:, :ng] = cross.T
    hess[ng:, ng:] = np.diag(np.bincount(code, h, len(keys)) + 1 / tau2)
    return value, grad, hess


def optimum(model: Model, rows: Rows, centre: Floats | None = None) -> Optimum:
    """The in-season posterior mode (the Laplace route): the Gaussian on the globals (centred at
    ``centre``, the committed globals by default), each state key with rows under N(0, tau_sw^2),
    and the rows' plain likelihood at half their schools (each district-day is a row at both
    issues, the frame's convention). Damped Newton steps with halving on the exact objective,
    until every gradient entry is under :data:`NEWTON_TOL` times (1 + the rows' weight)."""
    mid = model.beta if centre is None else np.asarray(centre, dtype=np.float64)
    names = sorted(set(rows.key))
    index = {name: j for j, name in enumerate(names)}
    code = np.array([index[k] for k in rows.key], dtype=np.int64)
    g = design(model, rows.a, rows.snow, rows.ice, rows.warning, rows.morning)
    w = np.asarray(rows.w, dtype=np.float64) / 2.0
    y = np.asarray(rows.y, dtype=np.float64)
    x = np.concatenate([mid, np.zeros(len(names))])
    scale = 1.0 + float(np.sum(w))
    with np.errstate(invalid="ignore", over="ignore"):  # a fit gone to NaN is refused, not raised
        return _newton(x, g, code, y, w, model, mid, names, scale)


def _factor(hess: Floats) -> Floats | None:
    """The Cholesky factor of the Hessian, damped as far as it needs (it is positive definite
    on any finite point: the priors are), or ``None``."""
    lam = 0.0
    for _ in range(HALVINGS):
        try:
            return np.asarray(np.linalg.cholesky(hess + lam * np.eye(len(hess))))
        except np.linalg.LinAlgError:
            lam = max(1e-8, 10 * lam)
    return None


def _newton(  # noqa: PLR0913, PLR0917 - the start and the problem
    x: Floats,
    g: Floats,
    code: Ints,
    y: Floats,
    w: Floats,
    model: Model,
    mid: Floats,
    names: Sequence[str],
    scale: float,
) -> Optimum:
    value, grad, hess = _objective(x, g, code, y, w, model, mid)
    steps = 0
    while steps < NEWTON_STEPS and float(np.max(np.abs(grad))) >= NEWTON_TOL * scale:
        steps += 1
        chol = _factor(hess)
        if chol is None:
            break
        step = -np.linalg.solve(chol.T, np.linalg.solve(chol, grad))
        t = 1.0
        for _ in range(HALVINGS):
            moved = _objective(x + t * step, g, code, y, w, model, mid)[0]
            if moved <= value + ARMIJO * t * float(grad @ step):
                break
            t *= 0.5
        x = x + t * step
        value, grad, hess = _objective(x, g, code, y, w, model, mid)
    gmax = float(np.max(np.abs(grad)))
    return Optimum(
        beta=x[: len(GLOBALS)],
        keys={name: float(x[len(GLOBALS) + j]) for j, name in enumerate(names)},
        steps=steps,
        converged=gmax < NEWTON_TOL * scale,
        gradient=gmax,
        objective=value,
    )


def refit(  # noqa: PLR0913 - the model, the rows and what the fit is stamped with
    model: Model,
    rows: Rows,
    *,
    through: date,
    made_at: datetime,
    model_id: str,
    bound: float,
    days: int,
    state_days: Mapping[str, int] | None = None,
    state_neff: Mapping[str, float] | None = None,
) -> Fit:
    """One in-season fit (:func:`optimum`) through ``through``, of ``through``'s winter.

    Raises:
        TrialError: no rows, a row of another winter, or a broken fit: not finite, not
            converged, or a state key outside ``bound``.
    """
    winter = winter_of(through)
    if not len(rows):
        raise TrialError("no in-season rows to fit")
    if any(not k.endswith(f"|{winter}") for k in rows.key):
        raise TrialError(f"a row is of another winter than {winter}")
    found = optimum(model, rows)
    values = [*found.beta.tolist(), *found.keys.values()]
    if not all(math.isfinite(v) for v in values):
        raise TrialError("the fit is not finite")
    if not found.converged:
        raise TrialError(f"the fit did not converge (gradient {found.gradient:.3g})")
    wide = {k: v for k, v in found.keys.items() if abs(v) > bound}
    if wide:
        raise TrialError(f"the fit puts {sorted(wide)} outside +-{bound}")
    return Fit(
        through=through,
        made_at=made_at.astimezone(UTC),
        winter=winter,
        model=model_id,
        beta=tuple(float(v) for v in found.beta),
        keys=found.keys,
        rows=len(rows),
        days=days,
        state_days=dict(state_days or {}),
        state_neff=dict(state_neff or {}),
    ).sealed()


def state_of(leaid: str) -> str | None:
    """A district's state from its LEAID, where it has a climate region (the 48 and DC)."""
    state = STATE_BY_FIPS.get(leaid[:2])
    return state if state is not None and state in REGION_OF else None


def fits_from_bytes(data: bytes | None, say: Callable[[str], None]) -> list[Fit]:
    """Every in-season fit of ``fits.json``, oldest first; a fit that is not its own sha256 is
    left out (``say`` tells it), never used. ``None`` (no file) is no fit.

    Raises:
        TrialError: the file does not read.
    """
    if data is None:
        return []
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != FILES_SCHEMA_VERSION:
            raise TrialError("fits.json does not read: not an object of this schema")
        entries = list(body["fits"])
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, TrialError):
            raise
        raise TrialError(f"fits.json does not read: {type(error).__name__}") from error
    found: list[Fit] = []
    for entry in entries:
        try:
            found.append(fit_of(entry))
        except TrialError as error:
            say(f"a fit is left out: {error}")
    return found


# --- the switch state ---------------------------------------------------------------------------


class SwitchError(ValueError):
    """A switch state that does not read (it is then never written over)."""


@dataclass(frozen=True, slots=True)
class SwitchState:
    """The switch state as ``switch.json`` holds it (the competitor job writes it; the predict
    pass reads it every pass). ``parity``: the score step's newest compared parity verdicts of
    the pass's C against the job's (stage 2; outside the rule's fields, which never read it)."""

    rule: str
    model: str
    winter: str | None = None
    served: str = "A"
    through: date | None = None
    pending: date | None = None
    reverted: bool = False
    history: tuple[Mapping[str, Any], ...] = field(default_factory=tuple)
    parity: tuple[Mapping[str, Any], ...] = field(default_factory=tuple)
    held_back: date | None = None
    """The checked-through day on which the rule decided to switch and the fair board held it back
    (docs/competitor.md, "The fair key"), until the switch is carried out or ended. What is served
    is ``served`` alone: a reader that does not know this field reads the rest as before."""

    def to_bytes(self) -> bytes:
        """``switch.json`` (``parity`` only once there is a verdict, ``held_back`` only while a
        switch is held back)."""
        body: dict[str, Any] = {
            "schema_version": FILES_SCHEMA_VERSION,
            "rule_sha256": self.rule,
            "model_sha256": self.model,
            "winter": self.winter,
            "served": self.served,
            "checked_through": None if self.through is None else self.through.isoformat(),
            "pending": None if self.pending is None else self.pending.isoformat(),
            "reverted": self.reverted,
            "history": [dict(h) for h in self.history],
        }
        if self.parity:
            body["parity"] = [dict(p) for p in self.parity]
        if self.held_back is not None:
            body["held_back"] = self.held_back.isoformat()
        return json.dumps(body, separators=(",", ":"), sort_keys=True).encode()


def switch_of(data: bytes | None, rule: str, model: str) -> SwitchState:
    """The held switch state, or a fresh one (``rule``, ``model``, served A) when there is none.

    Raises:
        SwitchError: it does not read.
    """
    if data is None:
        return SwitchState(rule=rule, model=model)
    try:
        body = json.loads(data)
        if not isinstance(body, dict) or body.get("schema_version") != FILES_SCHEMA_VERSION:
            raise SwitchError("switch.json does not read: not an object of this schema")
        served = str(body["served"])
        if served not in {"A", "C"}:
            raise SwitchError(f"switch.json serves {served!r}")
        through, pending = body["checked_through"], body["pending"]
        held_back = body.get("held_back")
        return SwitchState(
            rule=str(body["rule_sha256"]),
            model=str(body["model_sha256"]),
            winter=None if body["winter"] is None else str(body["winter"]),
            served=served,
            through=None if through is None else date.fromisoformat(through),
            pending=None if pending is None else date.fromisoformat(pending),
            reverted=bool(body["reverted"]),
            history=tuple(dict(h) for h in body["history"]),
            parity=tuple(dict(p) for p in body.get("parity", ())),
            held_back=None if held_back is None else date.fromisoformat(held_back),
        )
    except (KeyError, TypeError, ValueError) as error:
        if isinstance(error, SwitchError):
            raise
        raise SwitchError(f"switch.json does not read: {type(error).__name__}") from error

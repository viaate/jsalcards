"""The model's settings, read from ``pipeline/config/predict.yaml``."""

import hashlib
import json
import re
from datetime import date, time
from pathlib import Path
from typing import Annotated, Final, Literal

import yaml  # type: ignore[import-untyped, unused-ignore]
from pydantic import BaseModel, ConfigDict, Field, model_validator

type ScoreValue = bool | int | float | str | list[int | float | str] | dict[str, int | float]
"""One setting of the ``live_score`` block."""

PIPELINE_ROOT: Final = Path(__file__).resolve().parents[2]
CONFIG_PATH: Final = PIPELINE_ROOT / "config" / "predict.yaml"


class _Settings(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class LabelSettings(_Settings):
    """How the archive's captures become district-day outcomes (spec a)."""

    read_from: time
    read_until: time
    no_school_share: float = Field(gt=0, le=1)
    delayed_share: float = Field(gt=0, le=1)
    open_max_share: float = Field(ge=0, lt=1)
    audience_days: int = Field(ge=1)
    market_rows_void: int = Field(ge=1)
    station_min_captures: int = Field(ge=1)
    capture_min_share: float = Field(ge=0, le=1)
    storm_absence_share: float = Field(gt=0, le=1)
    first_season: int
    excluded_from: date
    excluded_until: date
    reason_rule: Literal[2]
    """Rule 2 (predict-next REASONS, Nov 3, 2026): flooding, severe storms and a hurricane are
    a weather closing only on a ``tropical`` day, and Election Day, Veterans Day, Columbus Day
    and Good Friday are likely breaks (:func:`~snowlight.predict.labels.weather_positive`,
    :func:`~snowlight.predict.calendar.likely_break`)."""


class WeatherSettings(_Settings):
    """Which alerts count for a school day (spec b)."""

    snapshot_hour: int = Field(ge=0, le=23)
    window_from: time
    window_until: time
    covered_share: float = Field(gt=0, le=1)
    memory_hours: int = Field(ge=1)


class DayAfterRecord(_Settings):
    """A state's own school record of the day after a winter closing (``model.day_after``):
    of ``days`` school days that followed a no-school day under a winter alert class and had
    no alert class themselves, ``closed`` had no school. ``predict day-after-level`` counts both
    from the committed record and the class history whose SHA-256 is ``weather_sha256``."""

    closed: int = Field(ge=0)
    days: int = Field(ge=1)
    weather_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def _check(self) -> "DayAfterRecord":
        if self.closed > self.days:
            raise ValueError("a day-after record closes on at most all its days")
        return self

    @property
    def level(self) -> float:
        """The record's share: the chance it serves."""
        return self.closed / self.days


class RecordCount(_Settings):
    """Days of a state's record and those with no school."""

    closed: int = Field(ge=0)
    days: int = Field(ge=1)

    @model_validator(mode="after")
    def _check(self) -> "RecordCount":
        if self.closed > self.days:
            raise ValueError("a record count closes on at most all its days")
        return self

    @property
    def level(self) -> float:
        """The record's share: the chance it serves."""
        return self.closed / self.days


class AlertRecord(_Settings):
    """One alert class's days in a state's record: its first days, and its later days (the
    district had no school the school day before)."""

    first: RecordCount
    later: RecordCount


class AlertLevels(_Settings):
    """A state's own record of its winter alert days (``model.alert_levels``): each served
    class's first and later days. ``predict alert-levels`` counts them from the committed record
    and the class history whose SHA-256 is ``weather_sha256``."""

    advisory: AlertRecord | None = None
    snow_warning: AlertRecord | None = None
    cold: AlertRecord | None = None
    weather_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")

    def classes(self) -> dict[str, AlertRecord]:
        """Each served class's record, by the class's name (``snow_warning``)."""
        found = {"advisory": self.advisory, "snow_warning": self.snow_warning, "cold": self.cold}
        return {name: record for name, record in found.items() if record is not None}


class DaysOffRecord(_Settings):
    """A state's own school record of the first school day after days off that a winter alert was
    out over (``model.days_off``), behind a switch of its own (``serve``): of ``days`` such days
    with no alert class themselves, ``closed`` had no school, after a winter advisory and after a
    winter storm, ice storm or blizzard warning apart. ``predict state-test-levels`` counts both
    from the committed record and the two histories whose SHA-256 are kept here (its groups
    ``off_advisory`` and ``off_warning``)."""

    serve: Literal["off", "on"]
    advisory: RecordCount
    warning: RecordCount
    weather_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    """The class history's (``weather.parquet``)."""
    weather_off_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    """The same for the days off (``weather-off.parquet``)."""


class DayAfterHigh(_Settings):
    """The school day right after a winter closing, by that day's forecast high
    (``model.day_after_high``; the ruling of 2026-12-25), behind a switch of its own
    (``serve``). The chance's log odds are ``at_warm`` at ``warm`` degrees or more, ``cooling``
    more at ``cold`` or less, and in a straight line between; in every state not in ``full`` they
    are ``lower`` less, and in Missouri and Kentucky ``mo_ky`` less (:meth:`less`). ``predict
    day-after-high`` counts ``at_warm`` and ``cooling`` from Missouri's committed record, the
    committed forecast highs (``highs_sha256``, of the file's uncompressed bytes) and the class
    history (``weather_sha256``); ``full``, ``lower`` and ``mo_ky`` are rulings."""

    serve: Literal["off", "on"]
    warm: int = Field(ge=33, le=60)
    cold: int = Field(ge=0, le=40)
    at_warm: float = Field(ge=-10, le=0)
    cooling: float = Field(ge=0, le=10)
    lower: float = Field(gt=0, le=10, strict=True)
    full: tuple[Literal["mo", "ky", "wv", "nm"], ...]
    """The states (postal codes, small letters) at the level Missouri's record gives: Missouri,
    Kentucky by the ruling of 2026-12-25, and West Virginia and New Mexico once the state test's
    question ``high_full`` passes for them (docs/predict.md)."""
    mo_ky: Annotated[float, Field(ge=0, strict=True)] | Literal["flat"]
    """What January's judging may change in Missouri and Kentucky, which it judges as one: how much
    less their log odds are (0: the record's own level; never more than ``lower``), or ``"flat"``:
    their days start at ``model.day_after``'s flat share again, whatever the high. Only those of the
    two in ``full``: a Kentucky that is not goes with the other states."""
    highs_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    weather_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def _check(self) -> "DayAfterHigh":
        if self.cold >= self.warm:
            raise ValueError("model.day_after_high: cold is under warm")
        if len(set(self.full)) != len(self.full) or "mo" not in self.full:
            raise ValueError("model.day_after_high: full names Missouri, and each state once")
        if self.mo_ky != "flat" and self.mo_ky > self.lower:
            raise ValueError("model.day_after_high: mo_ky is at most lower, the other states'")
        return self

    def less(self, state: str | None) -> float | None:
        """How much less the log odds are in ``state`` (its postal code; ``None``: a district in no
        state), or ``None`` where its days take the flat share and not the high's chance."""
        name = "" if state is None else state.lower()
        if name not in self.full:
            return self.lower
        if name not in {"mo", "ky"}:
            return 0.0
        return None if self.mo_ky == "flat" else self.mo_ky


class ModelSettings(_Settings):
    """The pooled rates (spec c.1)."""

    own_min_days: int = Field(ge=1)
    level_min_days: int = Field(ge=1)
    nation_min_days: int = Field(ge=1)
    almost_share: float = Field(gt=0, lt=0.5)
    fallback: dict[str, str]
    m_grid: tuple[float, ...] = Field(min_length=1)
    floor: float = Field(gt=0, lt=0.5)
    ceiling: float = Field(gt=0.5, lt=1)
    record_days: int = Field(ge=1, le=8)
    private_level_min_days: int = Field(ge=1)
    """The private schools' chain names a place below the nation only with this many labeled
    private school-days (contract C3): private lists come a storm day at a time."""
    day_after: dict[str, DayAfterRecord] = Field(default_factory=dict)
    """By state (``mo``): the record a district of that state takes on a day with no alert
    class right after a day it had no school under a winter alert class (the lead's ruling of
    2026-12-14; :mod:`snowlight.predict.day_after`). Every other day after keeps the
    ``none_after`` fallback, and so does every other state unless ``day_after_lent`` is on."""

    day_after_lent: Literal["off", "alert_days", "on"]
    """What a district of a state with no record in ``day_after`` takes of Missouri's, right after
    such a closing: the number on a day with no alert class and the floor under a day with one
    (``"on"``: the lead's rulings of 2026-12-15 and 19), the floor alone (``"alert_days"``: a day
    with no alert keeps its chain's ``none_after``), or neither (``"off"``). No default: a file
    that does not say it is refused."""

    day_after_high: DayAfterHigh | None = None
    """The chance of a school day right after a winter closing by that day's forecast high, in
    every state (:mod:`snowlight.predict.after_high`). With its switch on it takes the place of
    ``day_after``'s flat share on a day with no alert class, and is the floor of a day with one
    where it says more (its ``mo_ky`` can give Missouri and Kentucky the flat share back); ``None``
    or off: ``day_after`` and ``day_after_lent`` alone."""

    alert_levels: dict[str, AlertLevels] = Field(default_factory=dict)
    """By state (``mo``): the record a district of that state takes on a day of a served alert
    class (advisory, snow warning, cold) in place of the class's level, first and later days
    apart (the lead's ruling of 2026-12-15; :mod:`snowlight.predict.alert_levels`), on the days
    the record counts. Every other class keeps its class's level (an ice storm or blizzard
    warning day never under the record's advisory level for the same day), and so does every
    other state."""

    days_off: dict[str, DaysOffRecord] = Field(default_factory=dict)
    """By state (``mo``): the record a district of that state takes, with its switch on, on a
    school day with no alert class whose days off just before it had a winter advisory or warning
    (:mod:`snowlight.predict.days_off`). No other state takes it, and no private school."""

    @model_validator(mode="after")
    def _check_day_after(self) -> "ModelSettings":
        for name, block in (
            ("day_after", self.day_after),
            ("alert_levels", self.alert_levels),
            ("days_off", self.days_off),
        ):
            unknown = sorted(set(block) - {"mo"})
            if unknown:
                raise ValueError(
                    f"model.{name}: only Missouri's record counts its open days, not {unknown}"
                )
        by_high = self.day_after_high
        if by_high is not None and by_high.serve == "on" and "mo" not in self.day_after:
            raise ValueError("model.day_after_high: a high not read needs model.day_after's share")
        return self

    def private(self) -> "ModelSettings":
        """The settings of the private schools' chain."""
        return self.model_copy(update={"level_min_days": self.private_level_min_days})


class BacktestSettings(_Settings):
    """The walk-forward backtest (spec c.3)."""

    test_seasons: tuple[int, ...]
    apart: tuple[int, ...]
    storm_day_market_closings: int = Field(ge=1)
    reliability_bins: int = Field(ge=2)
    reliability_min_rows: int = Field(ge=1)
    g1_min_storm_rows: int = Field(ge=1)
    g1_tolerance: float = Field(ge=0, lt=0.1)


class ServeSettings(_Settings):
    """The serving pass (spec d)."""

    forecast_zone: str
    neighbor_miles: float = Field(gt=0)
    min_district_share: float = Field(gt=0, le=1)
    alerts_max_age_minutes: int = Field(ge=1)
    capped_most: int = Field(ge=0)
    """The districts one model build may hold at the plausibility check's ``district_max`` with
    no warning in the pass's log (:meth:`snowlight.predict.anchor.Plausible.warns`)."""
    collapse_from: int = Field(ge=1)
    collapse_drop: float = Field(gt=0, lt=1)
    budget_raw_bytes: int = Field(ge=1)
    budget_gzip_bytes: int = Field(ge=1)
    standing_budget_raw_bytes: int = Field(default=4_000_000, ge=1)
    """The standing file's raw budget (predictions/standing/<stamp>.json, WHY-TRANSPARENT)."""
    standing_budget_gzip_bytes: int = Field(default=600_000, ge=1)
    """... and its gzip budget: a file over either is not written and no panel shows steps."""
    heartbeat_minutes: int = Field(ge=1)
    heartbeat_skip_minutes: int = Field(ge=0)
    memory_gap_minutes: int = Field(ge=1)
    history_lead_hours: int = Field(ge=0)
    check_minutes: int = Field(ge=1)
    min_gap_minutes: int = Field(ge=1)
    restart_after_dark: int = Field(default=0, ge=0, le=12)
    """After this many dark passes since the last good pass whose cause newer code may cure
    (a file of ours this code cannot read, an unforeseen error), ``predict run`` asks for the
    branch head after each such pass and ends early when it is not the commit it runs, so its
    successor starts on the head (predict-next ON-AIR). 0: it never asks."""
    memory_checks: bool = False
    """When the alert history read fails, a pass goes on from the memory the 5-minute checks
    kept whole since it was last rebuilt (predict-next MEMORY-GAP); off: that pass is dark, as
    before, and the state keeps neither of the checks' keys."""
    grid_minutes: tuple[int, ...] = Field(min_length=1)
    opens_max_age_minutes: int = Field(ge=1)
    elevation_margin_feet: float = Field(ge=0, le=5000)
    """An alert that names heights reaches a school within this many feet of its band
    (:mod:`snowlight.sources.nws.elevation`)."""
    anchor: bool = False
    """Advisory-sane L3: every storm-class day (``live_score.classes``) is served from its
    class's level (:mod:`snowlight.predict.anchor`), never from an archive closure share. Off:
    the served chain, as before."""
    forecast_adjust: Literal["off", "on"] = "off"
    """Advisory-sane L5: with ``anchor`` on, the forecast moves each advisory and warning day
    within its class (:mod:`snowlight.predict.forecast_adjust`,
    ``live_score.forecast_adjustment``). Off: the class level alone."""
    reasons: bool = False
    """Piece 3: the districts' chances carry the reasons' terms (the forecast amounts and the
    districts next door, ``data/predict/terms.json.gz``). Off: the base alone, as before."""
    announces: bool = False
    """Piece 3: a district's usual posting time is its forecasts' ``announces_at``."""
    reasons_gate_override: str = ""
    """Piece 3: terms whose recorded backtest v2 gate failed (or that record none) serve only
    while this names the lead who signed off on serving them anyway (for example "lead
    2026-11-02"); empty, the default: such terms are refused and the pass serves the base
    alone."""
    live_reads: bool = False
    """predict-next LIVE-READS: after each pass, the live view of the shipped morning record
    (:mod:`snowlight.predict.live_reads`), shadow only: nothing served or frozen reads it. It
    sits outside ``live_score``, so the scoring rules' sha256 does not move."""
    neighbors_max_age_minutes: int = Field(default=60, ge=1)
    """A closings file older than this says nothing of the districts next door."""
    habits: bool = False
    """How easily each district closes beside the districts around it
    (:mod:`snowlight.predict.habit_files`), by the ready made rows of ``own_part``'s file: it
    needs ``own_part.sha256``. Off, the predictions file names no habit files and none is made.
    It moves no chance."""
    feels_7am: bool = False
    """How cold it feels at 7 AM on a district's day that a school of it is closed on
    (:mod:`snowlight.predict.feels`). Off, no day says it. It moves no chance."""
    forecast_stale: Literal["identity", "dark"] = "identity"
    """S7-F with the outlook on: a district whose zone has no forecast run under 3 hours old
    gets the issued-alerts-only chance (``identity``, the lead's decision of 2026-10-20: every
    school gets a chance every day), or the pass goes dark (``dark``, ``Dark.FORECAST``)."""
    chart: Literal["off", "shadow", "on"] = "off"
    """The night chart (docs/predict.md, "The night chart"): off, the file is byte for byte the
    file before it and the chart reads nothing; shadow, the pass builds the file with nights in
    memory, reports it, and publishes the off file; on, it publishes the file with nights."""
    chart_nbm_max_age_minutes: int = Field(default=150, ge=1, le=150)
    """The oldest NBM cycle (cycle hour to pass) a night chart is drawn from; at most the
    contract's ``NIGHT_MAX_AGE``."""
    chart_hold_seconds: float = Field(default=15.0, gt=0, le=60)
    """With ``on``, the blend's reads hold a pass back before it publishes for at most this long
    (critic r3 S5): the live client ends every DNS lookup, connect, TLS handshake and socket
    read at the deadline (:func:`snowlight.predict.nbm.bounded_client`; a per-request timeout
    alone let a trickling host run one 10 s read past it, chart-shadow critic B1), and the
    budget is checked before each decode. A pass whose reads do not finish publishes without
    nights (``nbm_slow``), and what it read is kept for the next pass. The whole delay before
    an ``on`` pass publishes is this hold, plus the decode of a message already read when the
    time ran out, plus the larger with-nights file build. Shadow reads after publishing, inside
    :data:`snowlight.predict.nbm.READ_SECONDS`."""
    chart_min_inches: float = Field(default=1.0, ge=1.0, le=99.0)
    """A district charts only when its 50% value of the night's new snow is at least this."""
    night_max_raw_bytes: int = Field(default=16_446_182, ge=1)
    """A file with nights publishes only at or under this many bytes raw (today's measured worst
    case, so a phone never parses more than it did before the chart); otherwise the pass takes
    the next fit, without nights."""
    chart_fault: Literal[
        "none", "raise", "stale_night_at", "frozen_listing", "bad_host", "nbm_slow", "rotate"
    ] = "none"
    """GC4's fault injections, refused unless ``chart`` is shadow; they act on the in-memory
    shadow build only (:mod:`snowlight.predict.chart_evidence`): ``raise`` makes the night
    builder raise, ``stale_night_at`` sets ``night_at`` one minute past the cycle cap,
    ``frozen_listing`` hides every NBM file posted within the cap and a minute (so no cycle
    counts: ``nbm_stale``), ``bad_host`` sends every blend request to a host that never resolves
    (``nbm_unreadable``), ``nbm_slow`` reads on a budget already spent (``nbm_slow``), each on
    every pass; ``rotate`` injects them in turn on 1 grid slot in 6, by the pass's scheduled
    grid slot and once per slot, and leaves every other pass clean. Turning the chart ``on``
    sets this back to ``none`` in the same change: ``on`` with any fault is refused, so predict
    would not load its config."""

    @model_validator(mode="after")
    def _check_chart(self) -> "ServeSettings":
        if self.chart_fault != "none" and self.chart != "shadow":
            raise ValueError("serve.chart_fault is only for serve.chart: shadow")
        return self


class LearnSettings(_Settings):
    """Automatic learning from live-read days (:mod:`snowlight.predict.learn`)."""

    anchor_min_days: int = Field(ge=1)
    holdout_min_storm_rows: int = Field(ge=1)
    holdout_max_share: float = Field(gt=0, lt=1)
    ece_tolerance: float = Field(ge=0, lt=0.1)
    snapshot_slack_minutes: int = Field(ge=1)
    morning_reads_days: int = Field(ge=1)
    holdout_min_storm_days: int = Field(ge=1)
    holdout_min_states: int = Field(ge=1)
    holdout_min_situation_rows: int = Field(ge=1)
    holdout_bin_min_rows: int = Field(ge=1)
    excluded_days: tuple[date, ...] = ()
    """Live days never learned from (a day found misread): never labeled, never fit or held
    out, and a learned file that counted one is no longer served."""
    excluded_rows: tuple[tuple[date, Annotated[str, Field(pattern=r"^\d{7}$")]], ...] = ()
    """One district's row of one live day found misread (predict-next ONE-STORM): pairs of a
    school day and a 7-digit district id, the id a quoted string. The row is still written by
    the live reader and left out when read: the class levels drop the row and its trials, the
    live switch and the older learner drop the whole day. Outside the pre-registered rules, as
    ``excluded_days`` is: a take-back never needs a registered change."""

    def excludes_day(self, day: date) -> bool:
        """Whether ``day`` is in ``excluded_days``."""
        return day in self.excluded_days

    def excludes_row(self, day: date, district: str) -> bool:
        """Whether a district's row of ``day`` is left out: a listed pair, or any row of an
        excluded day."""
        return self.excludes_day(day) or (day, district) in self.excluded_rows

    def districts_left_out(self, day: date) -> frozenset[str]:
        """The districts a pair of ``excluded_rows`` names on ``day``."""
        return frozenset(district for listed, district in self.excluded_rows if listed == day)

    def left_out_days(self) -> tuple[date, ...]:
        """The excluded days and every day a pair names, oldest first: the days a reader that
        cannot take one row out of a day drops whole."""
        return tuple(sorted({*self.excluded_days, *(day for day, _ in self.excluded_rows)}))

    def left_out_by(self, day: date) -> str | None:
        """The list that leaves ``day`` out: ``learn.excluded_days`` (also when a pair names
        it too), ``learn.excluded_rows`` for a day only pairs name, or ``None``."""
        if self.excludes_day(day):
            return "learn.excluded_days"
        if any(listed == day for listed, _ in self.excluded_rows):
            return "learn.excluded_rows"
        return None


_ARMS: Final[dict[str, Literal["on", "off"]]] = {
    "m5o": "on",
    "m5y": "on",
    "mp": "off",
    "m5g": "off",
}


class EachSchoolGo(_Settings):
    """The lead's go values (each-school 10.4): outside :data:`EACH_SCHOOL_SHA256` by design;
    they change no rule, they only let the lead keep a piece serving past a registered stop."""

    p7y_unarmed: bool = False


class EachSchoolSettings(_Settings):
    """The ``each_school:`` block (each-school 10.4, pre-registered, public): the arms, priors,
    bounds, the shadow arms' kind and the gates P6a scores by. Hashed, all but ``go``, into
    :data:`EACH_SCHOOL_SHA256`; changing it restarts a piece's live evidence."""

    shadow: Literal["on", "off"] = "on"
    """Each district's own part fit nightly and scored in shadow (P6a; nothing serves)."""
    arms: dict[str, Literal["on", "off"]] = Field(default_factory=lambda: dict(_ARMS))
    own_prior_scale: float = 0.5
    own_bound: float = 1.5
    own_spread_step: float = 0.02
    quadrature_points: int = 20
    fit_hour_utc: str = "19:30"
    fit_max_age_hours: int = 36
    fit_budget_seconds: float = 10.0
    take_up_days: int = 2
    own_excluded: tuple[str, ...] = ("0900002",)
    """Honesty rule 4's units, listed by id: never in an own part's fit or gate."""
    es_decimals: int = 4
    es_coarse: tuple[float, float] = (0.01, 0.99)
    es_budget_xz: int = 524_288
    g1_log_loss: float = 0.005
    g1_brier: float = 0.002
    sign_p: float = 0.05
    sign_units: int = 100
    named_nats: float = 0.05
    group_min: int = 30
    shuffle_times: int = 1000
    shuffle_floor: float = 0.05
    shuffle_seed: int = 17
    ky_gate_fold: str = "2025-26"
    ky_cross_fit: str = "2024-25"
    ky_gap_points: float = 1.0
    starts: dict[str, date] = Field(default_factory=dict)
    go: EachSchoolGo = EachSchoolGo()

    @model_validator(mode="after")
    def _registered(self) -> "EachSchoolSettings":
        # each-school P6a: the four registered arms only; MP and M5g stay off while their
        # inputs (P2f's private live labels; the grown record, P2b and P2c) are not built.
        if set(self.arms) != set(_ARMS):
            raise ValueError(f"each_school.arms are {sorted(_ARMS)}, not {sorted(self.arms)}")
        if "0900002" not in self.own_excluded:
            raise ValueError("each_school.own_excluded lists CT Technical (0900002), rule 4's case")
        for arm in ("mp", "m5g"):
            if self.arms[arm] != "off":
                raise ValueError(f"each_school.arms.{arm} is off only: its inputs are not built")
        return self


EACH_SCHOOL_SHA256: Final = "1682b7872b696aeb84589b97d11942c2cdd0d473919f7f94dd2bebb692e24f0a"
"""The sha256 of the ``each_school:`` block but ``go`` (:func:`each_school_sha256`), pinned
beside :data:`LIVE_SCORE_SHA256` so neither moves the other. A test holds the two equal."""


def each_school_sha256(config: "PredictConfig") -> str:
    """The sha256 of the ``each_school`` block less ``go``, as key-sorted compact JSON."""
    body = config.each_school.model_dump(mode="json", exclude={"go"})
    return hashlib.sha256(
        json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


OWN_REFUSED: Final = frozenset({"wv", "nm"})
"""The two states whose records are kept for a test and never read (docs/predict.md, "Each
district's own history"): the own part and the state levels take no setting for them."""
OWN_LEVEL_STATES: Final = frozenset({"il", "nd", "oh", "ri", "sc"})
"""The states whose own level may be served in place of the class level (``state_level``): those
with whole records and a name for it in the published files."""
_STATE_NAME: Final = r"^[a-z]{2}$"


class OwnStrength(_Settings):
    """How much of an own part is served, 0 to 1: ``default`` for every state, and a state's own
    number by its postal code (``oh``) where it has one."""

    default: float = Field(default=0.0, ge=0.0, le=1.0)
    states: dict[
        Annotated[str, Field(pattern=_STATE_NAME)], Annotated[float, Field(ge=0.0, le=1.0)]
    ] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _known(self) -> "OwnStrength":
        refused = sorted(OWN_REFUSED & set(self.states))
        if refused:
            raise ValueError(f"own_part: {refused} are never read, so they have no strength")
        return self

    def of(self, state: str) -> float:
        """The strength in ``state`` (its postal code, small letters)."""
        return self.states.get(state, self.default)


type LevelClass = Literal["advisory", "warning"]
type LevelDay = Literal["first", "later"]
"""A day the district had school before, or one right after a day without."""
type StateLevel = dict[
    Annotated[str, Field(pattern=_STATE_NAME)], dict[LevelClass, tuple[LevelDay, ...]]
]


class OwnPartSettings(_Settings):
    """The ``own_part:`` block (docs/predict.md, "Each district's own history"): how a district's
    own record of storm days moves its chance on a snow or ice alert day, and the switch of the
    state levels. It stands outside :data:`EACH_SCHOOL_SHA256` and :data:`LIVE_SCORE_SHA256`: it
    changes no rule either holds. With ``serve`` 0 and no state in ``state_level`` nothing reads
    the files and every public byte is what it was without this block."""

    serve: float = Field(default=0.0, ge=0.0, le=1.0)
    """What every strength is multiplied by: 0, the part is off."""
    up: OwnStrength = OwnStrength()
    """The strength of a raise on an advisory day."""
    down: OwnStrength = OwnStrength()
    """The strength of a lowering on an advisory day."""
    warnings: OwnStrength = OwnStrength()
    """The strength on a storm, ice storm, blizzard or lake effect warning day, never more than
    the same direction's on an advisory day."""
    state_level: StateLevel = Field(default_factory=dict)
    """The days a state's districts start from the state's own records
    (:mod:`snowlight.predict.state_levels`): by its postal code and the class of the day, the
    kinds of day. Empty: every day starts from the class levels as before."""
    edition: int = Field(default=1, ge=1)
    """The files' edition: ``data/records/own/own-ed<edition>.csv.gz`` and
    ``own-levels-ed<edition>.csv``."""
    sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    """The SHA-256 of the own file's uncompressed bytes; ``None``: there is no file yet."""
    levels_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    """The SHA-256 of the state levels file's bytes; ``None``: there is no file yet."""
    a_changed: date | None = None
    """The last day before the A served now, for the fair board (:func:`snowlight.competitor.
    fair.a_changed`): the day before the first one served with a part or a state's own level, and
    after a way back the last day served with it. ``None``: neither was ever served."""

    @model_validator(mode="after")
    def _files(self) -> "OwnPartSettings":
        if self.serve > 0 and self.sha256 is None:
            raise ValueError("own_part.serve needs own_part.sha256: there is no file without it")
        if self.serve > 0 and self.a_changed is None:
            raise ValueError("own_part.serve needs own_part.a_changed: the day A changed")
        if self.state_level and self.a_changed is None:
            raise ValueError("own_part.state_level needs own_part.a_changed: the day A changed")
        if self.state_level and self.levels_sha256 is None:
            raise ValueError("own_part.state_level needs own_part.levels_sha256")
        refused = sorted(OWN_REFUSED & set(self.state_level))
        if refused:
            raise ValueError(f"own_part.state_level: {refused} are never read")
        if "mo" in self.state_level:
            raise ValueError("own_part.state_level: Missouri has its own (model.alert_levels)")
        unknown = sorted(set(self.state_level) - OWN_LEVEL_STATES)
        if unknown:
            raise ValueError(f"own_part.state_level: no level of its own for {unknown}")
        for state, classes in self.state_level.items():
            if not classes or any(len(set(k)) != len(k) or not k for k in classes.values()):
                raise ValueError(
                    f"own_part.state_level: {state} names no kind of day, or one twice"
                )
        return self

    @property
    def on(self) -> bool:
        """Whether any part can move a chance."""
        return self.serve > 0


LIVE_SCORE_SHA256: Final = "69a690bffb9179a59af6054b4e9e2b8f310e88f686d00553ddb9f72b1e030eba"
"""The sha256 of the pre-registered scoring rules (:func:`live_score_sha256`: the
``live_score`` block, the ``labels`` and ``weather`` blocks and ``learn.snapshot_slack_minutes``),
as S7 addendum h records it (and addendum i, for the forecast adjustment of advisory-sane L5;
revised Nov 2, 2026 by predict-next SNOW-AMOUNT: ``snow_amount``, ``snow_amount_high`` and
``snow_amount_floor_ratio`` added, the term off, no served value changed; revised Nov 3, 2026
by predict-next SNOW-AMOUNT-2: the term on, ``snow_amount_slope_advisory`` and
``snow_amount_slope_warning`` added, for rows after it; revised Nov 3, 2026 by predict-next
REASONS: ``labels.reason_rule`` 2 added, no served value changed; revised Nov 3, 2026 by
predict-next BUS-TIMING: ``timing_bus`` on, ``timing_after_bus`` and ``timing_bus_share_max``
added, for rows after it; revised Nov 3, 2026 by predict-next CALL-TIME: values registered, the
term off, no served value changed: ``call_time`` added; revised Nov 4, 2026 by predict-next
TIMING-AUTO: ``timing_after_bus`` 1.0, no timing served, for rows after it, and
``switch_bus_timing``, the live switch that serves the bus term's 0.95 only once it is
consistently better on live storm mornings, added; revised Nov 10, 2026 by predict-next
ONE-STORM: ``live_update.ramp``, ``ramp_storm_gap`` and each class's ``ramp_<class>`` added; the
served level and delay share ramp from the start by the class's rows, storms and market-days, no
storm holds more than its registered share, and tau stays registered until the ramp is full; no
served value changed: no class row was in use, so it is for every row there will be; revised Dec 9,
2026 by snow follow: ``snow_follow`` on and its ``snow_follow_*`` values added, so alert days take
one precipitation measure (offset 1, an inch of ice as 10 of snow, slopes 1.25 and 3.0, the usual
snow re-solved on it) and a no-alert day rises with its forecast snow and ice, capped at its
advisory day's chance, for rows after it; revised Dec 22, 2026 by the levels of Dec 22
(docs/predict.md): ``prior.advisory`` 0.25 for 0.10 and ``prior.warning`` 0.57 for 0.45, so
advisory and warning days start higher, for rows after it; ``earlier_levels`` added, the levels
before it, which the no-alert days and the A that C, the trial, reads keep, so no no-alert chance
and no C changed).
A test holds the two equal, so none of them changes without this."""


class ColdNumbers(_Settings):
    """What a kind of place starts at on a cold warning day (:class:`ColdStartSettings`)."""

    first: float = Field(gt=0, lt=1)
    """On a first day."""
    after: float = Field(gt=0, lt=1)
    """On a day right after a day with no school."""


class ColdStopSettings(_Settings):
    """When the learn step says a state's cold start does not fit (:class:`ColdStartSettings`)."""

    first_day: date
    last_day: date
    days: int = Field(ge=1)
    """Known district-days on true first days a state needs before anything is said."""
    said_high: float = Field(gt=0, lt=1)
    seen_low: float = Field(gt=0, lt=1)
    """Said at ``said_high`` or more, and under ``seen_low`` of them had no school."""
    said_low: float = Field(gt=0, lt=1)
    seen_high: float = Field(gt=0, lt=1)
    """Said at ``said_low`` or less, and over ``seen_high`` of them had no school."""


class ColdStartSettings(_Settings):
    """Where an extreme cold warning day starts (docs/predict.md, "Where an extreme cold warning day
    starts"; :mod:`snowlight.predict.cold_start`). Off, or with no block: the class level of
    ``live_score.prior.cold``, byte for byte as before."""

    serve: Literal["on", "off"] = "off"
    rare: ColdNumbers
    """A district that gets up to ``rare_until`` such days a winter."""
    rare_until: float = Field(gt=0)
    often_from: float
    """A district that gets this many or more starts at ``often``'s own numbers, at most the rare
    place's; one between the two on the straight line between them."""
    often: str = Field(pattern=r"^[a-z]{2}$")
    states: dict[str, ColdNumbers]
    """A state's own numbers, which its own districts take as they are."""
    lean: float = Field(gt=0)
    """The spread a run of cold days with school held is worked out with."""
    run_gap: int = Field(ge=1, le=7)
    """The most days between two cold days of one run."""
    alpha_sd: float = Field(gt=0)
    alpha_grid: tuple[float, float, int]
    feels_full: int
    feels_none: int
    """The feel at 7 AM (degrees F) at which the start counts in full, and from which it does not
    count at all."""
    by_hand: dict[str, float] = {}
    """A state's start set by hand under the stop rule (``stop``): the mean of its districts."""
    stop: ColdStopSettings

    @model_validator(mode="after")
    def _check(self) -> "ColdStartSettings":
        if not self.rare_until < self.often_from:
            raise ValueError("cold_start rare_until is not under often_from")
        if not self.feels_full < self.feels_none:
            raise ValueError("cold_start feels_full is not under feels_none")
        if self.often not in self.states:
            raise ValueError("cold_start often names a state with no numbers in states")
        low, high, count = self.alpha_grid
        if not low < high or count < 2:  # noqa: PLR2004
            raise ValueError("cold_start alpha_grid is not a low end, a high end and a count")
        for state, start in self.by_hand.items():
            if not re.fullmatch("[a-z]{2}", state) or not 0 < start < 1:
                raise ValueError(f"cold_start by_hand {state}: a state and a share under 1")
        return self


class ColdMorningSettings(_Settings):
    """Where a very cold morning with no cold warning out starts (docs/predict.md, "A very cold
    morning with no warning"; :mod:`snowlight.predict.cold_morning`). Off, with no block, or with
    ``cold_start`` off: every chance as without it, byte for byte."""

    serve: Literal["on", "off"] = "off"
    first: float = Field(gt=0, lt=1)
    """Cold that comes on up to one school morning a winter, with an advisory out."""
    common: float = Field(gt=0, lt=1)
    """Cold that comes on ``often_from`` or more: the chance such a day has without this rule."""
    often_from: float = Field(gt=1)
    strength: float = Field(gt=0, le=1)
    """With no cold weather advisory out: this much of the way from ``common``, on the log-odds."""
    states: dict[str, float]
    """A state's own number in the place of ``first``."""
    fades: tuple[str, ...]
    """The states of ``states`` whose number runs into the next state's near their lines."""
    near_km: float = Field(gt=0)
    feels_full: int
    feels_none: int
    """The feel at 7 AM (degrees F) from which a morning takes its start in full, and from which
    it takes none of it."""
    stands: tuple[float, float, float]
    """The degrees at which the three counts of a place stand in the rule."""
    counted: tuple[float, float, float]
    """The degrees at which they were counted, for the words."""
    near_miles: float = Field(gt=0)
    near_districts: int = Field(ge=1)
    near_share: float = Field(gt=0, le=1)
    """A district without a list of its own: school was held where at least ``near_districts``
    within ``near_miles`` in the same cold are known and at least ``near_share`` of them held."""
    alike: int = Field(ge=0)
    """An earlier morning was as cold as this one where it felt at most this much warmer."""
    advisory_gap_minutes: int = Field(ge=1)
    """An advisory last seen no longer than this before its stated end reached that end."""
    advisory_morning: str = Field(pattern=r"^\d{2}:\d{2}$")
    """One called off from this hour of the day on, local time, stays that day's."""
    by_hand: dict[str, float] = {}
    """How much of its number a state keeps, set by hand under this winter's watch: down only."""

    @model_validator(mode="after")
    def _check(self) -> "ColdMorningSettings":
        if not self.common < self.first:
            raise ValueError("cold_morning common is not under first")
        if not self.feels_full < self.feels_none:
            raise ValueError("cold_morning feels_full is not under feels_none")
        for name, at in (("stands", self.stands), ("counted", self.counted)):
            if not at[0] > at[1] > at[2]:
                raise ValueError(f"cold_morning {name} does not fall")
        if not set(self.fades) <= set(self.states):
            raise ValueError("cold_morning fades names a state with no number in states")
        for state, share in (*self.states.items(), *self.by_hand.items()):
            if not re.fullmatch("[a-z]{2}", state) or not 0 < share < 1:
                raise ValueError(f"cold_morning {state}: a state and a share under 1")
        return self


class PredictConfig(_Settings):
    """Every setting of ``config/predict.yaml``."""

    labels: LabelSettings
    weather: WeatherSettings
    model: ModelSettings
    backtest: BacktestSettings
    serve: ServeSettings
    learn: LearnSettings
    each_school: EachSchoolSettings = EachSchoolSettings()
    """Each school's own record (``each_school:``, each-school 10.4)."""
    cold_start: ColdStartSettings | None = None
    """Where an extreme cold warning day starts (``cold_start:``); ``None`` or its switch off: the
    class level."""
    cold_morning: ColdMorningSettings | None = None
    """Where a very cold morning with no warning starts (``cold_morning:``); ``None`` or its switch
    off: as without it."""
    own_part: OwnPartSettings = OwnPartSettings()
    """Each district's own history in its chance (``own_part:``)."""
    live_score: dict[str, dict[str, ScoreValue]]
    """The live scoring rules, pre-registered (advisory-sane L0): the class anchor
    (:mod:`snowlight.predict.anchor`) serves by them with ``serve.anchor`` on, and the live
    scorer scores by them; neither changes them."""

    @model_validator(mode="after")
    def _check_habits(self) -> "PredictConfig":
        if self.serve.habits and self.own_part.sha256 is None:
            raise ValueError("serve.habits needs own_part.sha256: their rows stand in that file")
        return self

    @model_validator(mode="after")
    def _check_call_time(self) -> "PredictConfig":
        # predict-next CALL-TIME: the usual call time's decline is off until LIVE-READS lands
        # (its per-pass proof and the parity test); any other value is refused.
        found = self.live_score.get("call_time", {}).get("serve", "off")
        if found != "off":
            raise ValueError(f"live_score.call_time.serve is off only, not {found!r}")
        return self

    @model_validator(mode="after")
    def _check_cold_start(self) -> "PredictConfig":
        # A state whose own record serves its cold days takes no other number (its record moves
        # only with model.alert_levels).
        kept = {s for s, r in (self.model.alert_levels or {}).items() if "cold" in r.classes()}
        found = self.cold_start
        named = kept & ({*found.states, *found.by_hand} if found is not None else set())
        if named:
            raise ValueError(f"cold_start names a state with its own record: {sorted(named)}")
        return self

    @model_validator(mode="after")
    def _check_switch(self) -> "PredictConfig":
        # predict-next TIMING-AUTO: each live switch's registry (live_score.switch_<name>):
        # registered arms only, the committed value the default arm's, numbers in range.
        from snowlight.predict.live_switch import check_config  # noqa: PLC0415

        check_config(self)
        return self

    @classmethod
    def load(cls, path: Path = CONFIG_PATH) -> "PredictConfig":
        """Read the settings file.

        Raises:
            OSError: it cannot be read.
            yaml.YAMLError: it is not YAML.
            pydantic.ValidationError: a setting is missing or out of range.
        """
        return cls.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


def pre_registered(config: PredictConfig) -> dict[str, object]:
    """What the live scoring is pre-registered on: the ``live_score`` block, and the label
    and weather-class rules the live labels are made by (the ``labels`` and ``weather``
    blocks, and ``learn.snapshot_slack_minutes``)."""
    return {
        "live_score": config.live_score,
        "labels": config.labels.model_dump(mode="json"),
        "weather": config.weather.model_dump(mode="json"),
        "learn.snapshot_slack_minutes": config.learn.snapshot_slack_minutes,
    }


def live_score_sha256(config: PredictConfig) -> str:
    """The sha256 of :func:`pre_registered` as key-sorted compact JSON."""
    body = json.dumps(pre_registered(config), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(body.encode()).hexdigest()

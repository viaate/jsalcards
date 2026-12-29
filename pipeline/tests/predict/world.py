"""A small synthetic world for the predict tests: districts, schools, a model, alerts.

Every name, place and number here is made up for the tests; nothing comes from a
real list or a real storm.
"""

import json
from datetime import UTC, date, datetime
from typing import Any, Final, Literal

import numpy as np
import shapely

from snowlight.directory.points import NO_DISTRICT, Points, decode, encode
from snowlight.predict.artifact import (
    SITUATION_KEYS,
    DistrictModel,
    ModelArtifact,
    RecordDay,
    Settings,
    Training,
)
from snowlight.predict.config import DayAfterHigh, PredictConfig
from snowlight.predict.pool import LEVELS
from snowlight.predict.serve import DeployedDirectory
from snowlight.predict.situations import GROUPS
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.predictions import Forecast, NoThreat, PredictionsFile, Why
from snowlight.schemas.vocab import Reason, Status


def alert_levels_off(config: PredictConfig) -> PredictConfig:
    """``config`` with Missouri's record of its alert days off (``model.alert_levels`` empty):
    the world's Missouri districts then take their class levels, as the tests of the class
    levels, the forecast's adjustment and the trial expect of any district. The committed config
    serves it in its own tests: the record's days, its days off, the ice storm and blizzard floor,
    no day with no alert class moved by the forecast, the adjustment's check
    (test_alert_record.py), the trial on its days (test_trial_pass.py) and the story and split
    story (test_drill.py)."""
    return config.model_copy(update={"model": config.model.model_copy(update={"alert_levels": {}})})


type Lent = Literal["off", "alert_days", "on"]


def day_after_lent(config: PredictConfig, to: Lent) -> PredictConfig:
    """``config`` with Missouri's record of the day after lent to the states with none of their own
    (``"on"``: the ruling of Dec 15, 2026), lent as the floor under their alert days alone
    (``"alert_days"``) or not lent (``"off"``), as it is served with the switch of
    ``model.day_after_high`` off: with it on, no day with no alert reads the record. The tests say
    which they mean, so turning a committed line breaks none of them."""
    return config.model_copy(
        update={
            "model": config.model.model_copy(update={"day_after_lent": to, "day_after_high": None})
        }
    )


def day_after_high(
    config: PredictConfig,
    *full: Literal["mo", "ky", "wv", "nm"],
    lower: float = 1.75,
    mo_ky: float | Literal["flat"] = 0,
) -> PredictConfig:
    """``config`` with the day after a winter closing following its forecast high
    (``model.day_after_high``, its switch on) at the numbers of the ruling of Dec 25, 2026, with
    ``full`` (Missouri unless told) at the level of Missouri's record and Missouri's flat number
    the floor of the other states' alert days; ``lower`` and ``mo_ky`` are the two numbers January's
    judging may change."""
    by_high = DayAfterHigh(
        serve="on", warm=45, cold=32, at_warm=-2.436, cooling=2.397, lower=lower,
        full=full or ("mo",), mo_ky=mo_ky, highs_sha256="0" * 64, weather_sha256="0" * 64,
    )  # fmt: skip
    return config.model_copy(
        update={
            "model": config.model.model_copy(
                update={"day_after_lent": "alert_days", "day_after_high": by_high}
            )
        }
    )


def before_dec_22(config: PredictConfig) -> PredictConfig:
    """``config`` as the code before Dec 22, 2026 read it: the class levels
    ``live_score.earlier_levels`` keeps back in ``prior``, and that block gone (one model then
    serves the alert days, the no-alert days and the A that C reads), and every extreme cold
    warning day at its class level (:func:`cold_start_off`: the cold start came later). The live
    scoring rules' sha256 is then the one those days' records name (test_retention.py holds it).
    For the tests that hold bytes written with the older code, and those that say what the levels
    changed."""
    score = {key: dict(block) for key, block in config.live_score.items()}
    kept = score.pop("earlier_levels")
    del kept["read_by"]
    score["prior"].update(kept)
    return cold_start_off(config.model_copy(update={"live_score": score}))


def cold_start_off(config: PredictConfig) -> PredictConfig:
    """``config`` with its one switch of the cold start off (``cold_start.serve``): every extreme
    cold warning day starts at its class level, as before it."""
    block = config.cold_start
    if block is None:
        return config
    return config.model_copy(update={"cold_start": block.model_copy(update={"serve": "off"})})


CONFIG = alert_levels_off(PredictConfig.load())
"""The world's config: the committed one, Missouri's alert record off (:func:`alert_levels_off`)."""

# One district in Kansas, three in one county of Missouri, one far away in Utah.
DISTRICTS = ("2000004", "2900001", "2900002", "2900003", "4900005")
# Each school: (lon, lat, district position or None, kind flags).
SCHOOLS: tuple[tuple[float, float, int | None, int], ...] = (
    (-94.58, 39.10, 1, 0),
    (-94.57, 39.11, 1, 0),
    (-94.50, 39.12, 2, 0),
    (-94.49, 39.13, 2, 2),  # a charter of district 2
    (-94.40, 39.05, 3, 0),
    (-94.68, 38.95, 0, 0),
    (-111.89, 40.76, 4, 0),
    (-94.59, 39.09, None, 1),  # a private school
    (-94.60, 39.08, None, 1),  # a private school next to it
    (-111.90, 40.75, None, 1),  # a private school in Utah
    (-149.90, 61.20, None, 1),  # a private school in Alaska: outside the contiguous states
)
FIRST_PRIVATE: Final = 7
PRIVATE_IDS: Final = ("A0000007", "A0000008", "A0000009", "A0000010")
"""The private schools' made-up NCES ids (schools 7 to 10)."""
STAMP = DirectoryStamp(generated_on=date(2026, 10, 14), schools=len(SCHOOLS), districts=5)
ZONES = {
    "2900001": "America/Chicago",
    "2900002": "America/Chicago",
    "2900003": "America/Chicago",
    "2000004": "America/Chicago",
    "4900005": "America/Denver",
}


def points() -> Points:
    """The schools as ``points.bin`` holds them."""
    return decode(points_bytes())


def points_bytes() -> bytes:
    """The schools as ``points.bin`` bytes."""
    return encode(
        [round(lon * 1e6) for lon, _lat, _d, _k in SCHOOLS],
        [round(lat * 1e6) for _lon, lat, _d, _k in SCHOOLS],
        [NO_DISTRICT if d is None else d for _lon, _lat, d, _k in SCHOOLS],
        [k for _lon, _lat, _d, k in SCHOOLS],
        len(DISTRICTS),
    )


def meta_bytes() -> bytes:
    """A ``meta.json`` for the schools (written the way the directory build writes it)."""
    value = {
        "schema_version": 1,
        "generated_on": STAMP.generated_on.isoformat(),
        "count": len(SCHOOLS),
        "ids": school_ids(),
        "names": [f"School {i}" for i in range(1, len(SCHOOLS) + 1)],
        "districts": {"ids": list(DISTRICTS), "names": [f"District {i}" for i in range(5)]},
        "school_years": {"private": "2023-2024", "public": "2024-2025"},
    }
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode()


def school_ids() -> list[str]:
    """Every school's id: the public ones' (12 digits), then the private ones'."""
    return [f"{i:012d}" for i in range(1, FIRST_PRIVATE + 1)] + list(PRIVATE_IDS)


def directory() -> DeployedDirectory:
    """The deployed directory."""
    return DeployedDirectory(STAMP, DISTRICTS, points(), school_ids=tuple(school_ids()))


def counts(n_none: int = 0, y_none: int = 0, n_snow: int = 0, y_snow: int = 0) -> dict[str, Any]:
    """Counts with ``none`` and ``snow_warning`` days (delays: none)."""
    n = [0] * len(SITUATION_KEYS)
    y = [0] * len(SITUATION_KEYS)
    n[SITUATION_KEYS.index("none")], y[SITUATION_KEYS.index("none")] = n_none, y_none
    n[SITUATION_KEYS.index("snow_warning")] = n_snow
    y[SITUATION_KEYS.index("snow_warning")] = y_snow
    nd = [a - b for a, b in zip(n, y, strict=True)]
    return {"y": tuple(y), "n": tuple(n), "yd": (0,) * len(n), "nd": tuple(nd)}


SETTINGS: Final = Settings(
    own_min_days=4,
    level_min_days=8,
    nation_min_days=8,
    almost_share=0.05,
    fallback={
        "lake_snow": "snow_warning",
        "blizzard": "snow_warning",
        "ice": "snow_warning",
        "cold": "snow_warning",
        "tropical": "snow_warning",
        "advisory_after": "advisory",
        "none_after": "none",
        "advisory": "snow_warning",
    },
    floor=0.01,
    ceiling=0.99,
)
"""The model settings of the synthetic world (the shipped rules, smaller minimums)."""


def private_models(*, with_counts: bool = True) -> dict[str, DistrictModel]:
    """The private schools' places and counts: the first Kansas City private school has its
    own snow record, its neighbor a short one; Utah's and Alaska's none."""
    found: dict[str, DistrictModel] = {}
    places = (("MO", "29095", "America/Chicago"), ("MO", "29095", "America/Chicago"),
              ("UT", "49035", "America/Denver"), ("AK", "02020", "America/Anchorage"))  # fmt: skip
    for i, (school, (state, county, zone)) in enumerate(zip(PRIVATE_IDS, places, strict=True)):
        extra: dict[str, Any] = {}
        if with_counts and i == 0:
            extra = counts(n_none=12, y_none=0, n_snow=6, y_snow=6)
            extra["record"] = {
                "snow_warning": (
                    RecordDay(day=date(2024, 1, 9), did="closed"),
                    RecordDay(day=date(2025, 1, 6), did="closed"),
                )
            }
        elif with_counts and i == 1:
            extra = counts(n_none=4, y_none=0, n_snow=3, y_snow=2)
        found[school] = DistrictModel(state=state, county=county, time_zone=zone, **extra)
    return found


def model(*, with_counts: bool = True, private: bool = True) -> ModelArtifact:
    """A model: district 1 has an own snow record, district 2 a short one, the others none;
    the private schools as :func:`private_models` (none with ``private`` false)."""
    strengths: dict[str, dict[str, float]] = {level: dict.fromkeys(GROUPS, 4.0) for level in LEVELS}
    districts: dict[str, DistrictModel] = {}
    for i, leaid in enumerate(DISTRICTS):
        state = "UT" if leaid.startswith("49") else ("KS" if leaid.startswith("20") else "MO")
        extra: dict[str, Any] = {}
        if with_counts and i == 1:
            extra = counts(n_none=40, y_none=0, n_snow=10, y_snow=6)
            extra["record"] = {
                "snow_warning": (
                    RecordDay(day=date(2024, 1, 9), did="closed"),
                    RecordDay(day=date(2025, 1, 6), did="remote"),
                    RecordDay(day=date(2025, 2, 18), did="open"),
                )
            }
        elif with_counts and i == 2:
            extra = counts(n_none=30, y_none=0, n_snow=6, y_snow=2)
        districts[leaid] = DistrictModel(
            state=state, county="29095" if state == "MO" else None, time_zone=ZONES[leaid], **extra
        )
    return ModelArtifact(
        schema_version=2,
        situations=SITUATION_KEYS,
        training=Training(
            seasons=(2023, 2024), labeled_days=86, directory_generated_on=date(2026, 9, 25)
        ),
        settings=SETTINGS,
        strengths={"no_school": strengths, "delay": strengths},
        districts=districts,
        private=private_models(with_counts=with_counts) if private else {},
        private_strengths={"no_school": strengths, "delay": strengths} if private else {},
        private_labeled_days=25 if private and with_counts else 0,
    )


def feature(  # noqa: PLR0913 - one alert's fields
    vtec: str,
    ugcs: tuple[str, ...],
    *,
    sent: str,
    onset: str | None,
    ends: str | None,
    event: str = "Winter Storm Warning",
    message_type: str = "Alert",
    status: str = "Actual",
) -> dict[str, Any]:
    """One CAP alert as the NWS active feed gives it."""
    return {
        "type": "Feature",
        "geometry": None,
        "properties": {
            "id": f"urn:test:{vtec}",
            "event": event,
            "status": status,
            "messageType": message_type,
            "severity": "Moderate",
            "sent": sent,
            "effective": sent,
            "onset": onset,
            "expires": ends,
            "ends": ends,
            "affectedZones": [],
            "geocode": {"UGC": list(ugcs)},
            "parameters": {"VTEC": [vtec]},
        },
    }


def feed_bytes(features: list[dict[str, Any]], updated: str) -> bytes:
    """An active-alerts response."""
    return json.dumps(
        {"type": "FeatureCollection", "updated": updated, "features": features}
    ).encode()


def utc(text: str) -> datetime:
    """``2026-01-07T12:00`` as an aware UTC time."""
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def ugc_areas() -> dict[str, shapely.Geometry]:
    """Two zones (a box over the Missouri and Kansas schools, one over Utah)."""
    return {
        "MOZ028": shapely.box(-94.65, 39.0, -94.3, 39.2),
        "KSZ104": shapely.box(-94.9, 38.8, -94.65, 39.0),
        "UTZ105": shapely.box(-112.2, 40.5, -111.5, 41.0),
    }


def lon_lat() -> tuple[np.ndarray, np.ndarray]:
    """The schools' longitudes and latitudes, in degrees, as points.bin rounds them."""
    found = points()
    return found.lon_e6.astype(np.float64) * 1e-6, found.lat_e6.astype(np.float64) * 1e-6


def timeline(stamp: DirectoryStamp = STAMP) -> DayTimeline:
    """SYNTHETIC: schools 0 and 1 (district 1) closed and remote for snow, school 4 closed with
    no reason named."""
    return DayTimeline(
        schema_version=1,
        day=date(2026, 1, 6),
        generated_at=utc("2026-01-07T05:00:00"),
        directory=stamp,
        content_sha256=None,
        final=True,
        gaps=(0, 0, 2),
        counts=(1, 1, 1),
        minutes=(-120, -100, 300),
        statuses=(Status.CLOSED, Status.REMOTE, Status.CLOSED),
        reasons=(Reason.WINTER_STORM, Reason.WINTER_STORM, None),
        shifts=(),
        clocks=(),
    )


type Change = tuple[int, Status | None, Reason | None]
"""A change of a school's status: its minute of the day (local), status and reason."""


def changes_timeline(
    changes: dict[int, tuple[Change, ...]], day: date = date(2026, 1, 6)
) -> DayTimeline:
    """SYNTHETIC: a day timeline of these schools' changes (school index to its changes, in
    order), of this world's directory."""
    schools = sorted(changes)
    runs = [changes[school] for school in schools]
    return DayTimeline(
        schema_version=1,
        day=day,
        generated_at=utc(f"{day.isoformat()}T23:00:00"),
        directory=STAMP,
        content_sha256=None,
        final=False,
        gaps=tuple(s - (schools[i - 1] + 1 if i else 0) for i, s in enumerate(schools)),
        counts=tuple(len(run) for run in runs),
        minutes=tuple(minute for run in runs for minute, _, _ in run),
        statuses=tuple(status for run in runs for _, status, _ in run),
        reasons=tuple(reason for run in runs for _, _, reason in run),
        shifts=(),
        clocks=(),
    )


def before_alert_out(data: bytes) -> bytes:
    """A predictions file's bytes as the code before ``why.alert_out`` (Dec 14, 2026),
    ``why.alert_over`` (Dec 22, 2026), and ``why.alert_from`` and ``why.watch`` (both Dec 24, 2026)
    wrote them: the four cleared on every day, districts' and private schools' (their shared
    outlooks then named once each, in the order the schools first name them, as the file builds
    them), and the file written again. The file must write back to its own bytes first, so the four
    are the only thing these bytes and the old ones can differ in (the goldens written once with
    older code hold their parity through it)."""
    found = PredictionsFile.from_json_bytes(data)
    assert found.to_json_bytes() == data, "the file does not write back to its own bytes"

    def cleared(day: Forecast | NoThreat) -> Forecast | NoThreat:
        if not isinstance(day, Forecast):
            return day
        bare = day.why.model_copy(
            update={"alert_out": False, "alert_over": False, "alert_from": None, "watch": None}
        )
        return day.model_copy(update={"why": bare})

    districts = tuple(
        entry.model_copy(update={"days": tuple(cleared(day) for day in entry.days)})
        for entry in found.districts
    )
    table: dict[Forecast | NoThreat, int] = {}
    schools = tuple(
        entry.model_copy(
            update={
                "days": tuple(
                    table.setdefault(cleared(found.outlooks[index]), len(table))
                    for index in entry.days
                )
            }
        )
        for entry in found.schools
    )
    update: dict[str, object] = {"districts": districts}
    if found.schools:
        update.update(schools=schools, outlooks=tuple(table))
    return found.model_copy(update=update).to_json_bytes()


def _whys(data: bytes) -> list[Why]:
    """Every day's why in a predictions file, districts' and private schools'."""
    found = PredictionsFile.from_json_bytes(data)
    days = (*(day for entry in found.districts for day in entry.days), *found.outlooks)
    return [day.why for day in days if isinstance(day, Forecast)]


def says_alert_out(data: bytes) -> bool:
    """Whether a predictions file says a winter alert is out on some day with no class."""
    return any(why.alert_out for why in _whys(data))


def says_alert_over(data: bytes) -> bool:
    """Whether a predictions file says the alert of some day with a class is over."""
    return any(why.alert_over for why in _whys(data))


def says_alert_from(data: bytes) -> bool:
    """Whether a predictions file names an alert that starts too late for some day."""
    return any(why.alert_from is not None for why in _whys(data))


def says_watch(data: bytes) -> bool:
    """Whether a predictions file names a watch for some day."""
    return any(why.watch is not None for why in _whys(data))

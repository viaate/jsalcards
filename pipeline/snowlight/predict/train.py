"""The training run's inputs from disk: the directory, the weather history and the archive.

Everything here reads files the other builds made (the directory, the IEM season
files and zone polygons the weights build cached, the station archive) and writes
only under ``out/internal/predict`` (gitignored): the per-day weather classes
(``weather.parquet``) and the labels (``labels.parquet``), with their report and the
audit sample, and the wind record beside the classes (``weather-wind.parquet``, never
counted). The model itself is fit from those by :mod:`snowlight.predict.pool`.
"""

import bisect
import json
from collections import Counter
from collections.abc import Callable, Collection, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Final
from zoneinfo import ZoneInfo

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.predict import pool
from snowlight.predict.alerts_history import (
    HistoryClasses,
    HistoryRow,
    HistoryWinds,
    Reach,
    district_day_classes,
    read_season,
    school_day_classes,
    school_day_winds,
    with_first_ends,
)
from snowlight.predict.artifact import (
    SITUATION_KEYS,
    DistrictModel,
    ModelArtifact,
    RecordDay,
    Settings,
    Training,
)
from snowlight.predict.backtest import FoldRows
from snowlight.predict.calendar import is_school_day, school_days, season_label
from snowlight.predict.config import PIPELINE_ROOT, LabelSettings, PredictConfig
from snowlight.predict.geography import REGION_OF, majority, neighbors
from snowlight.predict.labels import (
    COUNTED_STATES,
    LABEL_SCHEMA,
    DayLit,
    LabelChanges,
    LabelInputs,
    LitStatus,
    Outcome,
    ReadRecord,
    audiences,
    carries,
    fold_label_days,
    label_changes,
    parse_reads,
    peer_rule_changes,
    plan_rows,
    probe_day,
    station_stats,
    storm_absences,
)
from snowlight.predict.situations import WeatherClass, Window

if TYPE_CHECKING:
    from snowlight.weights.archive import EventRow, SchoolYearFile
    from snowlight.weights.cache import WeightsCache
    from snowlight.weights.zonepolys import VersionBook
    from snowlight.weights.zones import CountyList

INTERNAL: Final = PIPELINE_ROOT / "out" / "internal"
DEFAULT_OUT: Final = INTERNAL / "predict"
PRIVATE_FLAG: Final = 0x01
CHARTER_FLAG: Final = 0x02
VIRTUAL_FLAG: Final = 0x04
STAMP: Final = "%Y-%m-%dT%H:%M:%SZ"
QUIET_DROPS: Final = frozenset(
    {
        "not_for_day",
        "date_out_of_range",
        "outside_window",
        "weekend",
        "says_open",
        "unknown_source",
        "platform",
        "district_source",
    }
)
"""Row drops that leave a district absent from the day's list in effect: the row is about
another day, says school is open, or comes from a source replays never read. (A row the step
read as naming one school is not here: the audit found whole-district rows read that way.)"""


@dataclass(frozen=True, slots=True)
class TrainPaths:
    """Where the training run reads and writes."""

    archive: Path = INTERNAL / "stations" / "archive"
    registry: Path = PIPELINE_ROOT / "config" / "sources"
    directory: Path = INTERNAL / "directory"
    meta: Path = PIPELINE_ROOT / "out" / "site-data" / "schools" / "meta.json"
    aliases: Path = PIPELINE_ROOT / "config" / "aliases.yaml"
    weather_cache: Path = PIPELINE_ROOT / ".cache" / "weather"
    weights_cache: Path = PIPELINE_ROOT / ".cache" / "weights"
    out: Path = DEFAULT_OUT


def eligible_schools(schools: pl.DataFrame) -> pl.DataFrame:
    """The schools whose status labels a district: public, with a district, not a charter
    and not fully virtual (``kind_flags`` as ``points.bin`` gives them)."""
    flags = pl.col("kind_flags").cast(pl.Int32)
    return schools.filter(
        (pl.col("kind") == "public")
        & pl.col("district_id").is_not_null()
        & ((flags & (PRIVATE_FLAG | CHARTER_FLAG | VIRTUAL_FLAG)) == 0)
    )


def charter_lea_schools(schools: pl.DataFrame) -> pl.DataFrame:
    """The public schools of each district with no eligible school (every one of its schools a
    charter or fully virtual school, as a charter LEA's are): its class comes from all of
    them, as ``serve.eligible`` falls back to all its schools (records-mo MO-3)."""
    have = eligible_schools(schools)["district_id"].unique().implode()
    return schools.filter(
        (pl.col("kind") == "public")
        & pl.col("district_id").is_not_null()
        & ~pl.col("district_id").is_in(have)
    )


def private_schools(schools: pl.DataFrame) -> pl.DataFrame:
    """The private schools labeled as their own units (contract C3, spec c.1 "school type"):
    every private school that is not fully virtual. Each is its own unit, as a district is:
    its one school lit closed or remote is a day with no school."""
    flags = pl.col("kind_flags").cast(pl.Int32)
    return schools.filter((pl.col("kind") == "private") & ((flags & VIRTUAL_FLAG) == 0))


def private_table(schools: pl.DataFrame, zone_of_school: Mapping[int, str]) -> pl.DataFrame:
    """Per private school unit (its NCES id): its state, county and zone, as
    :func:`district_table` gives a district's (``district`` holds the school's id, so the
    pooled chain and the labels read both tables alike)."""
    found = private_schools(schools).sort("id")
    return pl.DataFrame(
        {
            "district": found["id"].to_list(),
            "state": found["state"].to_list(),
            "county": found["county_fips"].to_list(),
            "time_zone": [zone_of_school.get(int(index)) for index in found["index"].to_list()],
            "eligible": [1] * found.height,
        },
        schema={
            "district": pl.String,
            "state": pl.String,
            "county": pl.String,
            "time_zone": pl.String,
            "eligible": pl.Int64,
        },
    )


def district_table(schools: pl.DataFrame, zone_of_school: Mapping[int, str]) -> pl.DataFrame:
    """Per district (LEAID) with a school in the directory: its state, its schools' most
    common county and zone, and its eligible school count. ``zone_of_school`` maps a
    directory index to its IANA zone."""
    eligible = eligible_schools(schools).group_by("district_id").agg(pl.len().alias("eligible"))
    grouped = (
        schools.filter(pl.col("district_id").is_not_null())
        .group_by("district_id")
        .agg(pl.col("state").first(), pl.col("county_fips"), pl.col("index"))
        .join(eligible, on="district_id", how="left")
    )
    rows: list[dict[str, object]] = []
    for record in grouped.sort("district_id").iter_rows(named=True):
        zones = [zone_of_school.get(int(str(index))) for index in record["index"]]
        rows.append(
            {
                "district": record["district_id"],
                "state": record["state"],
                "county": majority(list(record["county_fips"])),
                "time_zone": majority(zones),
                "eligible": record["eligible"] or 0,
            }
        )
    return pl.DataFrame(
        rows,
        schema={
            "district": pl.String,
            "state": pl.String,
            "county": pl.String,
            "time_zone": pl.String,
            "eligible": pl.Int64,
        },
    )


# --- the weather history ----------------------------------------------------------------------


@dataclass(slots=True)
class HistoryPlaces:
    """Which schools each zone version reaches, and each school's time zone."""

    reach: Reach
    zone_of_school: dict[int, str] = field(default_factory=dict)
    files: dict[int, Path] = field(default_factory=dict)
    """Season to its cached IEM file."""
    headsup_files: dict[int, Path] = field(default_factory=dict)
    """Season to its cached heads-up file (S7-F; empty unless asked for)."""
    wind_files: dict[int, Path] = field(default_factory=dict)
    """Season to its cached wind file (SCHOOLS-WIND W1; empty unless asked for)."""
    outline_requests: int = 0
    """The IEM outline requests its zone book planned (each a cached fetch; the wind record's
    counts report the wind book's beside the class book's)."""
    first_ends: bool = False
    """Read every alert with its first end alone (:func:`~snowlight.predict.alerts_history.
    with_first_ends`): the signed state test's history, nothing else."""


def history_places(
    paths: TrainPaths,
    schools: pl.DataFrame,
    seasons: Sequence[int],
    headsup: Mapping[int, Path] | None = None,
    wind: Mapping[int, Path] | None = None,
) -> HistoryPlaces:  # pragma: no cover - reads the cached NWS and IEM files
    """Place every school in its zone versions, season by season, as the weights build does.
    ``headsup`` (S7-F) adds each season's heads-up file, so the zone book also holds the
    versions its watches and cold advisories were issued for; ``wind`` (SCHOOLS-WIND W1) adds
    each season's wind file the same way. A book with more rows can place a school apart
    (another season's versions, a closer archived outline), so ``predict labels`` takes the
    class reach from a placement without the wind files and only the wind rows' reach from
    one with them (``weather.parquet`` byte-equal with and without them)."""
    from snowlight.sources.nws.http import HttpCache, make_client  # noqa: PLC0415
    from snowlight.weights import archive, zones  # noqa: PLC0415
    from snowlight.weights.cache import WeightsCache  # noqa: PLC0415

    with HttpCache(make_client()) as http:
        cache = WeightsCache(http, root=paths.weights_cache, siblings=())
        counties = zones.load_counties(cache)
        files = [archive.load_year(cache, season) for season in seasons]
        if headsup:
            from dataclasses import replace  # noqa: PLC0415

            from snowlight.predict.inputs import read_headsup  # noqa: PLC0415

            files = [
                replace(
                    file,
                    rows=file.rows
                    + tuple(read_headsup(headsup[file.year].read_text(encoding="utf-8"))[0]),
                )
                if file.year in headsup
                else file
                for file in files
            ]
        if wind:
            from dataclasses import replace  # noqa: PLC0415

            from snowlight.predict.inputs import read_wind  # noqa: PLC0415

            files = [
                replace(
                    file,
                    rows=file.rows
                    + tuple(read_wind(wind[file.year].read_text(encoding="utf-8"))[0]),
                )
                if file.year in wind
                else file
                for file in files
            ]
        places = places_from_files(cache, counties, files, schools)
    places.headsup_files = dict(headsup or {})
    places.wind_files = dict(wind or {})
    return places


def places_from_files(
    cache: "WeightsCache",
    counties: "CountyList",
    files: Sequence["SchoolYearFile"],
    schools: pl.DataFrame,
    settle: Callable[["VersionBook", Sequence["EventRow"]], None] | None = None,
) -> HistoryPlaces:
    """Place ``schools`` in the zone versions the rows of ``files`` were issued for
    (:func:`history_places` once its files are read; ``predict state-history`` gives one
    state's). ``settle`` may give the versions the book leaves with no outline one, before
    the schools are placed; without it such a version stops the build.

    Raises:
        snowlight.weights.zonepolys.ZonePolygonError: a zone version has no outline.
    """
    from snowlight.weights import schools as weight_schools  # noqa: PLC0415
    from snowlight.weights import schoolzones, zonepolys  # noqa: PLC0415

    frame = schools.select(weight_schools.SCHOOL_COLUMNS)
    placement = weight_schools.place_schools(frame, counties)
    sets = zonepolys.load_zone_sets(cache)
    rows = [row for file in files for row in file.rows]
    book = zonepolys.build_book(cache, rows, sets)
    if settle is not None:
        settle(book, rows)
    zoned = schoolzones.place_in_zones(frame, placement, book.reference, counties)
    members = schoolzones.memberships(book.polygons, frame, placement, zoned)
    versions = schoolzones.year_versions(files, book)
    by_year = schoolzones.place_by_year(
        book.polygons,
        versions,
        zoned,
        members,
        coordinates=schoolzones.school_coordinates(frame, placement),
    )
    index_of = np.array([school.index for school in placement.schools], dtype=np.int64)
    reach = Reach(
        members={key: index_of[positions] for key, positions in members.items()},
        extra={
            pair: index_of[np.asarray(positions, dtype=np.int64)]
            for pair, positions in by_year.extra.items()
        },
        key_of={
            (version.ugc, version.area_km2): resolved.key
            for version, resolved in book.resolved.items()
        },
    )
    zone_of_school = {
        int(index_of[position]): school.time_zones[0]
        for position, school in enumerate(zoned.schools)
        if school.time_zones
    }
    return HistoryPlaces(
        reach,
        zone_of_school,
        {file.year: file.file.path for file in files},
        outline_requests=len(book.requests),
    )


def school_zones(
    places: HistoryPlaces, schools: pl.DataFrame
) -> tuple[pl.DataFrame, pl.DataFrame, list[str | None]]:
    """The eligible schools' districts and the private schools (``school`` directory index,
    ``district``), and each directory index's time zone for the class rule: an eligible
    school's district's zone, a private school's own."""
    table = district_table(schools, places.zone_of_school)
    zone_of_district = dict(zip(table["district"], table["time_zone"], strict=True))
    eligible = eligible_schools(schools)
    district_of_school = eligible.select(
        pl.col("index").cast(pl.Int64).alias("school"), pl.col("district_id").alias("district")
    )
    private = private_schools(schools)
    private_of_school = private.select(
        pl.col("index").cast(pl.Int64).alias("school"), pl.col("id").alias("district")
    )
    zone_by_index: list[str | None] = [None] * (
        schools.height and int(schools["index"].to_numpy().max()) + 1
    )
    for index, district in zip(
        district_of_school["school"].to_list(),
        district_of_school["district"].to_list(),
        strict=True,
    ):
        zone_by_index[index] = zone_of_district.get(district)
    for index in private_of_school["school"].to_list():
        zone_by_index[index] = places.zone_of_school.get(index)
    return district_of_school, private_of_school, zone_by_index


@dataclass(frozen=True, slots=True)
class SchoolClasses:
    """Every school-day above ``none`` (:func:`school_day_classes`) and the time zone each
    directory index was classed in: what :func:`weather_history` and :func:`wind_history`
    both read."""

    classes: HistoryClasses
    zone_by_index: list[str | None]


def history_rows(places: HistoryPlaces) -> list[HistoryRow]:
    """The class rows of ``places``' season files."""
    rows = [
        row
        for season, path in sorted(places.files.items())
        for row in read_season(path.read_text(encoding="utf-8"), season)
    ]
    return with_first_ends(rows) if places.first_ends else rows


def history_classes(
    places: HistoryPlaces,
    schools: pl.DataFrame,
    config: PredictConfig,
    days: Callable[[date], bool] = is_school_day,
) -> SchoolClasses:
    """Every school-day's class at the snapshot, from the class rows of ``places``' season
    files, each school in its district's zone (a private school in its own; a charter school
    in its charter LEA's). ``days``: another kind of day (``alerts_history.no_school_day``)."""
    weather = config.weather
    window = Window(weather.window_from, weather.window_until, weather.snapshot_hour)
    _, _, zone_by_index = school_zones(places, schools)
    charter = charter_lea_schools(schools)
    charter_of_school = charter.select(
        pl.col("index").cast(pl.Int64).alias("school"), pl.col("district_id").alias("district")
    )
    table = district_table(schools, places.zone_of_school)
    zone_of_district = dict(zip(table["district"], table["time_zone"], strict=True))
    for index, district in charter_of_school.iter_rows():
        if index < len(zone_by_index):
            zone_by_index[index] = zone_of_district.get(district)
    rows = history_rows(places)
    return SchoolClasses(
        school_day_classes(rows, places.reach, zone_by_index, window, days), zone_by_index
    )


def weather_history(
    places: HistoryPlaces,
    schools: pl.DataFrame,
    config: PredictConfig,
    found_classes: SchoolClasses | None = None,
) -> tuple[pl.DataFrame, pl.DataFrame, dict[str, object], pl.DataFrame]:
    """Each (district, day) whose class is above ``none``, each (private school, day) the same
    way (its own school's class), the counts behind them, and each (charter LEA, day) by all
    its schools (:func:`charter_lea_schools`; ``weather-charter.parquet``, apart from the
    districts' file so that no exposure or label moves). ``found_classes`` is
    :func:`history_classes` of the same inputs, when the caller already has it."""
    weather = config.weather
    district_of_school, private_of_school, _ = school_zones(places, schools)
    charter = charter_lea_schools(schools)
    charter_of_school = charter.select(
        pl.col("index").cast(pl.Int64).alias("school"), pl.col("district_id").alias("district")
    )
    found_classes = found_classes or history_classes(places, schools, config)
    classes = found_classes.classes
    found = district_day_classes(classes.frame, district_of_school, weather.covered_share)
    private_found = district_day_classes(classes.frame, private_of_school, weather.covered_share)
    charter_found = district_day_classes(classes.frame, charter_of_school, weather.covered_share)
    stats: dict[str, object] = {
        "rows": classes.rows,
        "rows_unresolved": classes.rows_unresolved,
        "rows_by_code": classes.by_code,
        "school_days_above_none": classes.frame.height,
        "district_days_by_class": {
            WeatherClass(int(value)).label: int(count)
            for value, count in found.group_by("weather").len().sort("weather").iter_rows()
        },
        "private_days_by_class": {
            WeatherClass(int(value)).label: int(count)
            for value, count in private_found.group_by("weather").len().sort("weather").iter_rows()
        },
    }
    return found, private_found, stats, charter_found


# --- the wind record (SCHOOLS-WIND W1: recorded beside the classes, never counted) --------------

WIND_MARK_SHARE: Final = 0.5
"""The wind mark rule's share: a district-day is marked when at least this share of its
eligible schools is under a High Wind Warning with no class code, and no class covers
``covered_share`` of them (the W3 spec may only reuse the rule)."""
WIND_COLUMNS: Final = (
    "district", "day", "hw_alone_share", "wi_alone_share", "strict", "wind_any", "wind_mark",
)  # fmt: skip


def wind_frame(
    winds: pl.DataFrame,
    classes: pl.DataFrame,
    district_of_school: pl.DataFrame,
    weather: pl.DataFrame,
) -> pl.DataFrame:
    """Each (district, day) with an eligible school under a High Wind Warning or a Wind
    Advisory at the snapshot (so ``wind_any`` is true on every row; a district-day with none
    is not in the frame).

    ``winds`` is :func:`~snowlight.predict.alerts_history.school_day_winds`' frame,
    ``classes`` :attr:`HistoryClasses.frame` (the school-days with a class code),
    ``district_of_school`` the eligible schools (``school``, ``district``) and ``weather``
    the district-day classes (``weather.parquet``). ``hw_alone_share`` is the share of the
    district's eligible schools under HW.W with no class code, ``wi_alone_share`` the same for
    WI.Y (an HW.W beside it or not), ``strict`` that no eligible school has a class code, and
    ``wind_mark`` the wind mark rule (:data:`WIND_MARK_SHARE`, no class by the covered share).
    """
    totals = district_of_school.group_by("district").agg(pl.len().alias("eligible"))
    coded = (
        classes.select("school", "day")
        .unique()
        .join(district_of_school, on="school", how="inner")
        .group_by("district", "day")
        .agg(pl.len().alias("coded"))
    )
    marked_class = weather.select("district", "day", pl.lit(True).alias("has_class"))
    per = (
        winds.join(district_of_school, on="school", how="inner")
        .join(
            classes.select("school", "day", pl.lit(True).alias("school_coded")),
            on=("school", "day"),
            how="left",
        )
        .with_columns(pl.col("school_coded").fill_null(False))
        .group_by("district", "day")
        .agg(
            (pl.col("hw") & ~pl.col("school_coded")).sum().alias("hw_alone"),
            (pl.col("wi") & ~pl.col("school_coded")).sum().alias("wi_alone"),
            (pl.col("hw") | pl.col("wi")).any().alias("wind_any"),
        )
        .join(totals, on="district", how="inner")
        .join(coded, on=("district", "day"), how="left")
        .join(marked_class, on=("district", "day"), how="left")
    )
    hw_share = (pl.col("hw_alone") / pl.col("eligible")).alias("hw_alone_share")
    return (
        per.with_columns(
            hw_share,
            (pl.col("wi_alone") / pl.col("eligible")).alias("wi_alone_share"),
            (pl.col("coded").fill_null(0) == 0).alias("strict"),
            pl.col("has_class").fill_null(False),
        )
        .with_columns(
            ((pl.col("hw_alone_share") >= WIND_MARK_SHARE) & ~pl.col("has_class")).alias(
                "wind_mark"
            )
        )
        .filter(pl.col("wind_any"))
        .select(WIND_COLUMNS)
        .sort("district", "day")
    )


def wind_history(
    wind_places: HistoryPlaces,
    schools: pl.DataFrame,
    config: PredictConfig,
    found_classes: SchoolClasses,
    weather: pl.DataFrame,
) -> tuple[pl.DataFrame, dict[str, object]]:
    """The wind record (``weather-wind.parquet``, :func:`wind_frame`) and its counts.

    The wind rows are each season's wind file in ``wind_places`` (a placement whose zone book
    holds their versions: :func:`history_places` with ``wind``), read as the class rows are
    (zone rows only, at the class rule's snapshot and window), each school in the zone it was
    classed in (``found_classes``). Nothing here changes a class: ``weather`` is read, not
    written.
    """
    window = Window(
        config.weather.window_from, config.weather.window_until, config.weather.snapshot_hour
    )
    from snowlight.predict.inputs import WIND_CODES  # noqa: PLC0415

    district_of_school, _, _ = school_zones(wind_places, schools)
    parts: list[pl.DataFrame] = []
    seasons: dict[str, object] = {}
    for season, path in sorted(wind_places.wind_files.items()):
        rows = read_season(path.read_text(encoding="utf-8"), season, codes=WIND_CODES)
        found = school_day_winds(rows, wind_places.reach, found_classes.zone_by_index, window)
        parts.append(found.frame)
        by_code = Counter(row.code for row in rows)
        seasons[str(season)] = wind_season_counts(by_code, found)
    winds = (
        pl.concat(parts)
        .group_by("school", "day")
        .agg(pl.col("hw").any(), pl.col("wi").any())
        .sort("school", "day")
        if parts
        else pl.DataFrame(
            schema={"school": pl.Int64, "day": pl.Date, "hw": pl.Boolean, "wi": pl.Boolean}
        )
    )
    frame = wind_frame(winds, found_classes.classes.frame, district_of_school, weather)
    stats: dict[str, object] = {
        "seasons": seasons,
        "district_days": frame.height,
        "wind_mark": int(frame["wind_mark"].sum()),
        "wind_mark_strict": int((frame["wind_mark"] & frame["strict"]).sum()),
    }
    return frame, stats


def wind_season_counts(by_code: Mapping[str, int], found: HistoryWinds) -> dict[str, object]:
    """One season's wind counts in ``weather-wind-stats.json``: the zone rows read, those that
    reached a school, and what could not be placed (rows with no outline, by UGC, and reached
    schools with no time zone). A district-day missing from the wind record had no wind row
    *placed*; a reader that takes absence as calm reads these counts first."""
    return {
        "rows_by_code": dict(sorted(by_code.items())),
        "rows_reaching_by_code": found.by_code,
        "rows_unresolved": found.rows_unresolved,
        "rows_unresolved_by_ugc": found.unresolved_by_ugc,
        "schools_without_zone": found.schools_without_zone,
        "school_days": found.frame.height,
    }


def _reached(reach: Reach, key: str | None, season: int) -> npt.NDArray[np.int64]:
    """The directory indexes polygon ``key`` reaches in ``season`` (none for no key)."""
    if key is None:
        return np.zeros(0, dtype=np.int64)
    parts = [
        part
        for part in (reach.members.get(key), reach.extra.get((key, season)))
        if part is not None and part.size
    ]
    return np.unique(np.concatenate(parts)) if parts else np.zeros(0, dtype=np.int64)


def placement_difference(
    plain: HistoryPlaces, windy: HistoryPlaces, eligible: Iterable[int]
) -> dict[str, int]:
    """How far the wind placement (a zone book with the wind rows too) sits from the class
    placement, over the eligible schools: those whose time zone differs, and those some class
    zone version reaches in one placement and not the other, in a season it is read. The class
    reach and every class come from ``plain`` alone; this measures what the wind reach adds."""
    schools = set(eligible)
    zone = {
        school
        for school in schools
        if plain.zone_of_school.get(school) != windy.zone_of_school.get(school)
    }
    reach: set[int] = set()
    versions = 0
    seasons = sorted(plain.files)
    for version, key in sorted(plain.reach.key_of.items()):
        other = windy.reach.key_of.get(version)
        moved: set[int] = set()
        for season in seasons:
            found = np.setxor1d(
                _reached(plain.reach, key, season), _reached(windy.reach, other, season)
            )
            moved.update(found.tolist())
        moved &= schools
        versions += bool(moved)
        reach |= moved
    return {
        "eligible_schools": len(schools),
        "zone_differs": len(zone),
        "class_reach_differs": len(reach),
        "schools_differ": len(zone | reach),
        "class_versions_differ": versions,
    }


WIND_RECORD_FILES: Final = ("weather-wind.parquet", "weather-wind-stats.json")
"""The wind record's two files in the labels folder."""


def wind_failures() -> tuple[type[Exception], ...]:
    """What a wind step can raise from IEM, the caches or the zone book (a fetch, a file or an
    outline that fails): ``predict labels`` reports it and writes no wind record, and its
    class outputs stand (they are written before the wind step starts)."""
    from snowlight.sources.nws.http import FetchError  # noqa: PLC0415

    return (FetchError, OSError, ValueError, pl.exceptions.PolarsError)


def file_sha256(path: Path) -> str:
    """The sha256 of ``path``'s bytes."""
    import hashlib  # noqa: PLC0415

    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def clear_wind_record(out: Path) -> None:
    """Remove the wind record, so that no step can leave an old one beside new weather."""
    for name in WIND_RECORD_FILES:
        (out / name).unlink(missing_ok=True)


def write_wind_record(out: Path, frame: pl.DataFrame, stats: Mapping[str, object]) -> None:
    """Write ``weather-wind.parquet`` and its counts, with the sha256 of the
    ``weather.parquet`` beside it that the record was built against (``weather_sha256``)."""
    from snowlight.output import write_json  # noqa: PLC0415

    found = {**stats, "weather_sha256": file_sha256(out / "weather.parquet")}
    frame.write_parquet(out / WIND_RECORD_FILES[0])
    write_json(out / WIND_RECORD_FILES[1], json.loads(json.dumps(found, default=str)))


def reused_wind_record(out: Path) -> str:
    """On ``--reuse-weather``: keep the wind record only when its ``weather_sha256`` is the
    reused ``weather.parquet``'s; otherwise remove it. Returns the line to print."""
    record, stats_path = (out / name for name in WIND_RECORD_FILES)
    if not record.exists():
        clear_wind_record(out)
        return "wind: no weather-wind.parquet to keep"
    try:
        stats = json.loads(stats_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        stats = None
    built = stats.get("weather_sha256") if isinstance(stats, dict) else None
    if built is None:
        clear_wind_record(out)
        return "wind: removed weather-wind.parquet: it names no weather.parquet it was built from"
    if built != file_sha256(out / "weather.parquet"):
        clear_wind_record(out)
        return "wind: removed weather-wind.parquet: it was built from another weather.parquet"
    return f"wind: kept weather-wind.parquet, built from this weather.parquet ({built[:12]})"


def record_wind(
    out: Path, build: Callable[[], tuple[pl.DataFrame, dict[str, object]]]
) -> tuple[bool, str]:
    """Build and write the wind record after the class outputs: the old record is removed
    first, and a failure (:func:`wind_failures`) leaves none. Returns whether it was written
    and the line to print."""
    clear_wind_record(out)
    try:
        frame, stats = build()
    except wind_failures() as error:
        clear_wind_record(out)
        return False, (
            f"wind: not recorded ({type(error).__name__}: {error}); no weather-wind.parquet, "
            "and every class output stands"
        )
    write_wind_record(out, frame, stats)
    return True, (
        f"wind: weather-wind.parquet, {frame.height:,} district-days, "
        f"{stats.get('wind_mark', 0):,} marked; recorded, never counted"
    )


def labels_sequence[T](  # noqa: PLR0913 - the run's steps
    out: Path,
    *,
    reuse: Callable[[], T] | None,
    weather: Callable[[], T],
    labels: Callable[[T], None],
    wind: Callable[[T], tuple[pl.DataFrame, dict[str, object]]] | None,
    say: Callable[[str], None],
    warn: Callable[[str], None],
) -> T:
    """``predict labels``' order: the wind record is removed before any weather file is
    written (or, with ``reuse``, kept only when built from the reused ``weather.parquet``);
    the weather and the labels come from the class placement alone; the wind record (``wind``;
    ``None`` for ``--no-wind``) is built last, so it can neither change nor stop them (a wind
    failure goes to ``warn``)."""
    if reuse is not None:
        say(reused_wind_record(out))
        found = reuse()
    else:
        out.mkdir(parents=True, exist_ok=True)
        clear_wind_record(out)
        found = weather()
    labels(found)
    if reuse is None:
        if wind is None:
            say("wind: --no-wind, so no wind file read and no weather-wind.parquet")
        else:
            written, line = record_wind(out, lambda: wind(found))
            (say if written else warn)(line)
    return found


# --- the archive --------------------------------------------------------------------------------


@dataclass(slots=True)
class DayIndex:
    """The archive's rows and reads in time order, to hand each day only its own."""

    loaded: object
    """The :class:`~snowlight.listed.evidence.LoadedRows` of the whole archive."""
    row_times: list[str]
    read_times: list[str]

    def near(self, day: date) -> tuple[slice, slice]:
        """The rows and reads fetched from three days before ``day`` to noon the day after
        (UTC): a superset of every window that can light ``day``."""
        start = (datetime.combine(day - timedelta(days=3), time(0), tzinfo=UTC)).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        end = (datetime.combine(day + timedelta(days=1), time(12), tzinfo=UTC)).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        rows = slice(
            bisect.bisect_left(self.row_times, start), bisect.bisect_left(self.row_times, end)
        )
        reads = slice(
            bisect.bisect_left(self.read_times, start), bisect.bisect_left(self.read_times, end)
        )
        return rows, reads


@dataclass(slots=True)
class ArchiveRun:  # pragma: no cover - the real archive
    """The archive matched once, ready to settle any day."""

    inputs: object
    """The replay builder's :class:`~snowlight.replays.build.DayInputs` for the whole archive."""
    index: DayIndex
    listings: list[tuple[str, str, date]]
    market_of: dict[str, str]
    reads: list[ReadRecord]
    markets: dict[str, str] = field(default_factory=dict)
    """District to its market (:func:`district_markets`), once labeled."""
    eligible: frozenset[str] = frozenset()
    """The eligible schools' NCES ids (set before labeling): only their rows hold a label."""
    captured: dict[tuple[str, str], set[tuple[str, date]]] = field(default_factory=dict)
    """Each archive capture (source, ``fetched_at``): the districts its accepted rows named,
    each with the capture's local day there (the read rule's closing-size captures)."""
    private: frozenset[str] = frozenset()
    """The private schools labeled as their own units (their NCES ids; set before labeling)."""
    settled_days: dict[date, DayLit] = field(default_factory=dict)
    """Each day's :meth:`lit_for`, kept so the districts and the private schools are labeled
    from one settling of the day."""

    def settle(self, day: date) -> object:
        """The replay step's :class:`~snowlight.replays.build.Settled` for ``day``."""
        from dataclasses import replace  # noqa: PLC0415

        from snowlight.listed.evidence import LoadedRows  # noqa: PLC0415
        from snowlight.replays.build import DayInputs, settle_day  # noqa: PLC0415

        inputs = self.inputs
        assert isinstance(inputs, DayInputs)  # noqa: S101
        loaded = inputs.loaded
        rows, reads = self.index.near(day)
        subset = LoadedRows(rows=loaded.rows[rows], reads=loaded.reads[reads], dropped={})
        return settle_day(replace(inputs, loaded=subset), day)

    def lit_for(self, day: date) -> DayLit:
        """The settled statuses of ``day``, and the populated reads the replay step kept (a
        read it dropped, unreadable or matched too little, never shows a district open)."""
        from snowlight.replays.build import Settled  # noqa: PLC0415

        known = self.settled_days.get(day)
        if known is not None:
            return known
        settled = self.settle(day)
        assert isinstance(settled, Settled)  # noqa: S101
        kept = frozenset(
            (check.source_id, datetime.strptime(check.fetched_at, STAMP).replace(tzinfo=UTC))
            for check in settled.reads
            if check.drop is None
        )
        found = DayLit(
            {sid: LitStatus(item.status, item.reason) for sid, item in settled.lit.items()},
            kept,
            self.listed_unlit(day, settled),
        )
        self.settled_days[day] = found
        return found

    def unit_of(self, school: str, district: str | None) -> str | None:
        """The labeled unit a school's row speaks for: its district (an eligible public
        school), itself (a private school labeled as its own unit), or none."""
        if district and school in self.eligible:
            return district
        if school in self.private:
            return school
        return None

    def listed_unlit(self, day: date, settled: object) -> frozenset[str]:
        """The units (districts and private schools) a row of ``day``'s window names (through
        an eligible school, the district row, or the private school) that the replay step did
        not light any eligible school of, unless it dropped the row as being about another day
        or saying school is open (:data:`QUIET_DROPS`)."""
        from snowlight.listed.build import row_query  # noqa: PLC0415
        from snowlight.replays.build import DayInputs, Settled  # noqa: PLC0415

        inputs = self.inputs
        assert isinstance(inputs, DayInputs)  # noqa: S101
        assert isinstance(settled, Settled)  # noqa: S101
        quiet = {
            (row.source_id, row.fetched_at, row.name, row.status)
            for row, drop in settled.dropped
            if drop.value in QUIET_DROPS
        }
        lit_units: set[str] = set()
        named: set[str] = set()
        directory = inputs.directory
        for school in settled.lit:
            found = directory.schools.get(school)
            if found is not None and (unit := self.unit_of(school, found.district_id)):
                lit_units.add(unit)
        rows, _reads = self.index.near(day)
        start, end = widest(day)
        for row in inputs.loaded.rows[rows]:
            if not start <= row.fetched_at < end:
                continue
            if (row.source_id, row.fetched_at, row.name, row.status) in quiet:
                continue
            outcome = inputs.book.outcomes.get(row_query(row, inputs.registry))
            if outcome is None or not outcome.accepted:
                continue
            for school in (*outcome.direct, *outcome.via_district):
                found = directory.schools.get(school)
                if found is not None and (unit := self.unit_of(school, found.district_id)):
                    named.add(unit)
        return frozenset(named - lit_units)

    def audit(  # noqa: PLR0913, PLR0917 - one label and what it was read from
        self,
        district: str,
        day: date,
        zone: str,
        eligible: Sequence[str],
        audience: Mapping[str, Mapping[str, date]],
        settings: LabelSettings,
    ) -> dict[str, object]:
        """The evidence of one label, for the audit by eye (internal: it holds list rows):
        the morning reads of the district's audience stations (time, rows, kept or the
        replay step's drop), every row in the day's window matched to the district, and the
        settled statuses of its eligible schools."""
        from collections import Counter  # noqa: PLC0415

        from snowlight.listed.build import row_query  # noqa: PLC0415
        from snowlight.replays.build import DayInputs, Settled  # noqa: PLC0415

        inputs = self.inputs
        assert isinstance(inputs, DayInputs)  # noqa: S101
        settled = self.settle(day)
        assert isinstance(settled, Settled)  # noqa: S101
        tz = ZoneInfo(zone)
        checks = {(c.source_id, c.fetched_at): c for c in settled.reads}
        stations = sorted(s for s in audience if district in carries(audience, s, day))
        morning: list[str] = []
        for read in self.reads:
            if read.source_id not in stations or read.state not in {"populated", "empty"}:
                continue
            local = read.fetched_at.astimezone(tz)
            if local.date() != day or not settings.read_from <= local.time() < settings.read_until:
                continue
            check = checks.get((read.source_id, read.fetched_at.strftime(STAMP)))
            gate = (
                "-"
                if read.state == "empty"
                else (
                    "not checked"
                    if check is None
                    else ("kept" if check.drop is None else check.drop.value)
                )
            )
            morning.append(
                f"{read.source_id} {local:%H:%M} {read.state} {read.rows} rows ({gate}); "
                f"market {self.market_of.get(read.source_id, '?')}"
            )
        rows, _reads = self.index.near(day)
        start, end = widest(day)
        matched: list[str] = []
        directory = inputs.directory
        for row in inputs.loaded.rows[rows]:
            if not start <= row.fetched_at < end:
                continue
            outcome = inputs.book.outcomes.get(row_query(row, inputs.registry))
            if outcome is None or not outcome.accepted:
                continue
            schools = (*outcome.direct, *outcome.via_district)
            districts = {
                found.district_id
                for school in schools
                if (found := directory.schools.get(school)) is not None
            }
            if district in districts:
                at = datetime.strptime(row.fetched_at, STAMP).replace(tzinfo=UTC).astimezone(tz)
                matched.append(f"{row.source_id} {at:%m-%d %H:%M}: {row.name} | {row.status}")
        lit = Counter(
            f"{shown.status.value}/{shown.reason.value if shown.reason else '-'}"
            for school in eligible
            if (shown := settled.lit.get(school)) is not None
        )
        return {
            "district": district,
            "day": day.isoformat(),
            "stations": stations,
            "morning_reads": morning,
            "matched_rows": sorted(set(matched)),
            "lit": dict(sorted(lit.items())),
            "eligible": len(eligible),
        }


def widest(day: date) -> tuple[str, str]:
    """The replay step's widest window for ``day``, as capture stamps."""
    from snowlight.replays.rows import widest_window  # noqa: PLC0415

    low, high = widest_window(day)
    return low.strftime(STAMP), high.strftime(STAMP)


def prepare_archive(
    paths: TrainPaths,
    zone_of_district: Mapping[str, str],
    workers: int,
    zone_of_private: Mapping[str, str] | None = None,
) -> ArchiveRun:  # pragma: no cover - the real archive, the reader and the matcher
    """Match the whole archive once with the landed matcher and status reader. A row lists
    the districts of the schools it names, and each private school of ``zone_of_private``
    it names directly (a private school is its own unit)."""
    privates = zone_of_private or {}
    from snowlight.listed.build import row_query  # noqa: PLC0415
    from snowlight.listed.cli import nws_counties  # noqa: PLC0415
    from snowlight.listed.evidence import LoadedRows, load_rows  # noqa: PLC0415
    from snowlight.listed.located import Gazetteer  # noqa: PLC0415
    from snowlight.listed.matching import MatcherSpec  # noqa: PLC0415
    from snowlight.replays.build import (  # noqa: PLC0415
        DayInputs,
        Directory,
        allowed_rows,
        market_of,
        match_archive,
    )
    from snowlight.replays.cli import load_reader, nws_lookup  # noqa: PLC0415
    from snowlight.replays.rows import row_extras  # noqa: PLC0415
    from snowlight.sources.stations.registry import load_registry  # noqa: PLC0415

    parse, _root = load_reader()
    loaded = load_rows(paths.archive / "reads.jsonl", paths.archive / "rows.jsonl")
    extras = row_extras(paths.archive / "rows.jsonl")
    registry = load_registry(paths.registry)
    spec = MatcherSpec(paths.directory, paths.aliases)
    matcher = spec.build()
    schools = pl.read_parquet(paths.directory / "schools.parquet")
    districts = pl.read_parquet(paths.directory / "districts.parquet")
    gazetteer = Gazetteer.build(schools, districts, nws_counties())
    book = match_archive(loaded, registry, matcher, gazetteer=gazetteer, spec=spec, workers=workers)
    directory = Directory.from_frame(schools)
    rows = sorted(loaded.rows, key=lambda row: row.fetched_at)
    reads = sorted(loaded.reads, key=lambda read: read.fetched_at)
    ordered = LoadedRows(rows=tuple(rows), reads=tuple(reads), dropped=loaded.dropped)
    lookup = nws_lookup(paths.weather_cache, date.today()).lookup
    inputs = DayInputs(
        loaded=ordered,
        registry=registry,
        book=book,
        directory=directory,
        lookup=lookup,
        parse=parse,
        extras=extras,
    )
    listings: list[tuple[str, str, date]] = []
    captured: dict[tuple[str, str], set[tuple[str, date]]] = {}
    for row in allowed_rows(ordered, registry):
        outcome = book.outcomes.get(row_query(row, registry))
        if outcome is None or not outcome.accepted:
            continue
        moment = datetime.strptime(row.fetched_at, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
        for district in sorted(
            {
                found.district_id
                for school in (*outcome.direct, *outcome.via_district)
                if (found := directory.schools.get(school)) is not None and found.district_id
            }
        ):
            zone = zone_of_district.get(district)
            if zone is not None:
                listings.append((row.source_id, district, _local_day(moment, zone)))
                captured.setdefault((row.source_id, row.fetched_at), set()).add(
                    (district, _local_day(moment, zone))
                )
        for school in sorted(set(outcome.direct)):
            zone = privates.get(school)
            if zone is not None:
                listings.append((row.source_id, school, _local_day(moment, zone)))
    markets = {sid: market_of(station) for sid, station in registry.stations.items()}
    with (paths.archive / "reads.jsonl").open(encoding="utf-8") as handle:
        records = sorted(parse_reads(handle), key=lambda read: read.fetched_at)
    index = DayIndex(ordered, [row.fetched_at for row in rows], [read.fetched_at for read in reads])
    return ArchiveRun(
        inputs, index, listings, markets, records, captured=captured, private=frozenset(privates)
    )


def _local_day(moment: datetime, zone: str) -> date:
    from zoneinfo import ZoneInfo  # noqa: PLC0415

    return moment.astimezone(ZoneInfo(zone)).date()


def run_labels(  # noqa: PLR0913, PLR0917 - the archive, the directory and the settings
    run: ArchiveRun,
    schools: pl.DataFrame,
    table: pl.DataFrame,
    weather: pl.DataFrame,
    config: PredictConfig,
    days: Sequence[date] | None = None,
    before: date | None = None,
) -> pl.DataFrame:
    """Label every school day of the archive's span (or ``days``).

    ``before``: label only the days before it, with the station audiences, the station gates
    and the markets built from the listings and reads before it too (a walk-forward fold's
    training labels, :func:`snowlight.predict.labels.fold_label_days`; the label audit,
    :func:`label_audit`, and the fold label files, :func:`write_fold_labels`); the run's own
    markets are left as they are."""
    inputs = label_inputs(run, schools, table, weather)
    days = list(days) if days is not None else archive_days(run, config)
    labels, markets = fold_label_days(
        days, inputs, run.listings, run.lit_for, config.labels, before
    )
    if before is None:
        run.markets = markets
    states = dict(zip(table["district"], table["state"], strict=True))
    return storm_absences(_clustered(labels, markets, states), config.labels.storm_absence_share)


def label_inputs(
    run: ArchiveRun, schools: pl.DataFrame, table: pl.DataFrame, weather: pl.DataFrame
) -> LabelInputs:
    """:func:`run_labels`' label inputs before the audiences and the station gates (which
    :func:`~snowlight.predict.labels.fold_label_days` builds), with ``run.eligible`` set."""
    eligible = eligible_schools(schools)
    by_district: dict[str, list[str]] = {}
    for district, school in zip(
        eligible["district_id"].to_list(), eligible["id"].to_list(), strict=True
    ):
        by_district.setdefault(district, []).append(school)
    zone_of = {
        district: zone
        for district, zone in zip(table["district"], table["time_zone"], strict=True)
        if zone is not None
    }
    run.eligible = frozenset(eligible["id"].to_list())
    return LabelInputs(
        eligible={district: tuple(ids) for district, ids in by_district.items()},
        zone_of=zone_of,
        audience={},
        reads=run.reads,
        market_of=run.market_of,
        weather={
            (district, day): WeatherClass(int(value))
            for district, day, value in weather.iter_rows()
        },
        district_of={school: district for district, ids in by_district.items() for school in ids},
    )


# --- the wind probe (SCHOOLS-WIND W1c: data only; no fit or backtest reads it) -----------------

PROBE_FILES: Final = ("labels-wind-probe.parquet", "labels-wind-probe-stats.json")
"""The wind probe's file and its counts, in the labels folder (internal)."""
PROBE_SEED: Final = 7
"""The placebo draw's seed (G-W1's noise null is another draw with the same seed)."""
MATCHED_PICKS: Final = 2
"""Matched calm days picked for each wind day."""
PROBE_SET_NAMES: Final = ("wind", "matched", "placebo")
PROBE_GROUPS: Final = ("hw_strict", "hw_alone", "partly_covered", "wind_class", "other")
"""The station groups of :func:`station_group` (``no_counties`` for a station without any)."""
PROBE_SCHEMA: Final[dict[str, pl.DataType | type[pl.DataType]]] = {
    "set": pl.String,
    "district": pl.String,
    "day": pl.Date,
    "wind_of": pl.Date,
    "pick": pl.Int8,
    "season": pl.Int32,
    "after": pl.Boolean,
    "outcome": pl.String,
    "did": pl.String,
    "unknown_why": pl.String,
    "readers": pl.Int32,
    "no_school_share": pl.Float64,
    "delayed_share": pl.Float64,
    "lit_share": pl.Float64,
    "weather": pl.Int8,
    "strict": pl.Boolean,
    "wind_any": pl.Boolean,
    "power_outage": pl.Int32,
    "outcome_power": pl.String,
    "groups": pl.List(pl.String),
    "thin_empty": pl.Boolean,
}
"""``labels-wind-probe.parquet``: one row per set and district-day (a matched day two wind days
share is in it twice, with each one's ``wind_of``). Numbers, codes and flags only."""
_PROBE_LABELED: Final = (
    "district", "day", "season", "outcome", "did", "unknown_why", "readers", "no_school_share",
    "delayed_share", "lit_share", "weather", "power_outage", "outcome_power", "groups",
    "thin_empty",
)  # fmt: skip
"""The columns a probe label gives (:func:`~snowlight.predict.labels.probe_day`)."""


def wind_probe_sets(
    labels: pl.DataFrame, wind: pl.DataFrame, *, seed: int = PROBE_SEED
) -> pl.DataFrame:
    """The wind probe's three sets (``set``, ``district``, ``day``, ``wind_of``, ``pick``), from the
    ``none`` rows of ``labels`` (``labels.parquet``, of any outcome, ``unknown`` included,
    before the probe relabels them) and ``wind`` (``weather-wind.parquet``):

    * ``wind``: the ``none`` rows whose district-day is wind-marked (``wind_of`` null);
    * ``matched``: for each wind day, up to :data:`MATCHED_PICKS` ``none`` rows of the same
      district, school year, part of year (fall August to November, winter December to
      February, spring March to July) and ``after``, with no wind (``wind_any`` false: not in
      ``wind``), nearest by (distance in days, the earlier date, the district id);
    * ``placebo``: for each wind day with two matched days, one of them, drawn by a generator
      seeded ``seed`` over the sorted list of those wind days (one draw each, in order).

    ``wind_of`` is a matched or placebo row's wind day (its district is the row's own), and
    ``pick`` its rank among that wind day's matched days, nearest first (null on wind rows).
    """
    from snowlight.sources.stations.storms import part_of_year  # noqa: PLC0415

    key = ["district", "day"]
    none = labels.filter(pl.col("weather") == 0).select(*key, "season", "after")
    marked = wind.filter(pl.col("wind_mark")).select(key).unique()
    windy = wind.filter(pl.col("wind_any")).select(key).unique()
    wind_rows = none.join(marked, on=key, how="inner").sort(key)
    calm = (
        none.join(windy, on=key, how="anti")
        .join(wind_rows.select("district").unique(), on="district", how="semi")
        .sort(key)
    )
    pools: dict[tuple[str, int, str, bool], list[date]] = {}
    for district, day, season, after in calm.iter_rows():
        pools.setdefault((district, season, part_of_year(day), bool(after)), []).append(day)
    rows: list[tuple[str, str, date, date | None, int | None]] = []
    pairs: list[tuple[str, date, list[date]]] = []
    for district, day, season, after in wind_rows.iter_rows():
        pool = pools.get((district, season, part_of_year(day), bool(after)), [])
        picks = sorted(pool, key=lambda other: (abs((other - day).days), other, district))
        picks = picks[:MATCHED_PICKS]
        rows.append(("wind", district, day, None, None))
        rows += [("matched", district, other, day, rank) for rank, other in enumerate(picks, 1)]
        if len(picks) == MATCHED_PICKS:
            pairs.append((district, day, picks))
    draws = np.random.default_rng(seed).integers(0, MATCHED_PICKS, size=len(pairs))
    rows += [
        ("placebo", district, picks[int(draw)], day, int(draw) + 1)
        for (district, day, picks), draw in zip(pairs, draws, strict=True)
    ]
    schema: dict[str, pl.DataType | type[pl.DataType]] = {
        name: PROBE_SCHEMA[name] for name in ("set", "district", "day", "wind_of", "pick")
    }
    return pl.DataFrame(rows, schema=schema, orient="row").sort(
        "set", "district", "day", "wind_of", nulls_last=False
    )


def probe_label_inputs(
    run: ArchiveRun,
    schools: pl.DataFrame,
    table: pl.DataFrame,
    weather: pl.DataFrame,
    settings: LabelSettings,
) -> LabelInputs:
    """The label inputs ``labels.parquet`` was labeled from: :func:`label_inputs` with the
    station audiences and the station gates of the whole archive, as
    :func:`~snowlight.predict.labels.fold_label_days` builds them with no fold."""
    captures, median_rows = station_stats(run.reads)
    return replace(
        label_inputs(run, schools, table, weather),
        audience=audiences(run.listings, settings.audience_days),
        captures=captures,
        median_rows=median_rows,
    )


def wind_probe_labels(  # noqa: PLR0913, PLR0917 - the sets, the labels, the wind and the inputs
    sets: pl.DataFrame,
    labels: pl.DataFrame,
    wind: pl.DataFrame,
    inputs: LabelInputs,
    lit_for: Callable[[date], DayLit],
    settings: LabelSettings,
    *,
    group_of: Callable[[str, date], str],
) -> pl.DataFrame:
    """Label every district-day of ``sets`` once with :func:`~snowlight.predict.labels.probe_day`
    (the stand-in class, ``none`` gates) and give each set row its label, ``labels``' ``after``
    and ``wind``'s ``strict`` and ``wind_any`` (``strict`` null and ``wind_any`` false where
    ``wind`` has no row). Raises ``ValueError`` when a set's district-day gets no label (the
    inputs are not the ones ``labels`` was made from)."""
    key = ["district", "day"]
    wanted = sets.select(key).unique().sort(key)
    by_day: dict[date, list[str]] = {}
    for district, day in wanted.iter_rows():
        by_day.setdefault(day, []).append(district)
    found: list[dict[str, object]] = []
    for day in sorted(by_day):
        found += probe_day(
            day, inputs, lit_for(day), settings, districts=by_day[day], group_of=group_of
        )
    schema: dict[str, pl.DataType | type[pl.DataType]] = {
        name: PROBE_SCHEMA[name] if name in PROBE_SCHEMA else LABEL_SCHEMA[name]
        for name in _PROBE_LABELED
    }
    labeled = pl.DataFrame(
        [{name: row[name] for name in _PROBE_LABELED} for row in found], schema=schema
    )
    missing = wanted.join(labeled.select(key), on=key, how="anti")
    if missing.height:
        raise ValueError(f"the wind probe labeled {missing.height} set district-days no row")
    return (
        sets.join(labeled, on=key, how="left")
        .join(labels.select(*key, "after"), on=key, how="left")
        .join(wind.select(*key, "strict", "wind_any"), on=key, how="left")
        .with_columns(pl.col("wind_any").fill_null(value=False))
        .select(list(PROBE_SCHEMA))
        .cast(pl.Schema(PROBE_SCHEMA))
        .sort("set", "district", "day", "wind_of", nulls_last=False)
    )


def station_group(codes: Sequence[Collection[str]]) -> str:
    """A reader station's group on a day, from each of its registry counties' codes at the
    training snapshot (:func:`snowlight.sources.stations.storms.county_codes`), first that
    holds: ``hw_strict`` (half or more of the counties under HW.W with no class code, and no
    class code in any county), ``hw_alone`` (the same, with a class code somewhere),
    ``partly_covered`` (some county, under half, under HW.W with no class code),
    ``wind_class`` (half or more under a wind code and half or more under a class code) or
    ``other``; ``no_counties`` when it has none."""
    from snowlight.sources.stations.storms import (  # noqa: PLC0415
        CLASS_CODES,
        HIGH_WIND,
        DayGroup,
        day_group,
    )

    if not codes:
        return "no_counties"
    group = day_group(codes)
    if group is DayGroup.HW_ALONE:
        coded = any(CLASS_CODES & set(found) for found in codes)
        return "hw_alone" if coded else "hw_strict"
    if any(HIGH_WIND in found and not CLASS_CODES & set(found) for found in codes):
        return "partly_covered"
    return "wind_class" if group is DayGroup.WIND_CLASS else "other"


def plan_read_keys(
    lines: Iterable[str], asks: Sequence[Mapping[str, object]]
) -> list[tuple[str, datetime, str] | None]:
    """For each of the wind plan's asks (``archive-wanted-wind.json`` ``asks``: ``station``
    and ``timestamp``), the archive read its page became (``reads.jsonl``: station, fetched
    at, state), or ``None``. A read is the ask's when its station is the ask's and its capture
    time, or that of a page on its ``via`` path (a page followed to its list), is the ask's
    timestamp."""
    wanted: dict[tuple[str, datetime], int] = {}
    for number, ask in enumerate(asks):
        moment = datetime.strptime(str(ask["timestamp"]), "%Y%m%d%H%M%S").replace(tzinfo=UTC)
        wanted.setdefault((str(ask["station"]), moment), number)
    found: list[tuple[str, datetime, str] | None] = [None] * len(asks)
    for line in lines:
        if not line.strip():
            continue
        item = json.loads(line)
        station = str(item["source_id"])
        fetched = datetime.fromisoformat(str(item["fetched_at"])).astimezone(UTC)
        times = [fetched] + [
            datetime.fromisoformat(str(hop["fetched_at"])).astimezone(UTC)
            for hop in item.get("via") or ()
            if isinstance(hop, dict) and hop.get("fetched_at")
        ]
        for moment in times:
            match = wanted.get((station, moment))
            if match is not None and found[match] is None:
                found[match] = (station, fetched, str(item["state"]))
    return found


def plan_gained(
    labels: pl.DataFrame,
    inputs: LabelInputs,
    settings: LabelSettings,
    plan: Collection[tuple[str, datetime]],
) -> pl.DataFrame:
    """The ``none`` rows of ``labels`` that exist only because of the wind plan's reads
    (:func:`~snowlight.predict.labels.plan_rows`, on each day one of them falls on, by UTC
    date: a morning read of a school day in a US time zone is fetched that UTC day)."""
    key = ["district", "day"]
    found: list[tuple[str, date]] = []
    for day in sorted({moment.date() for _station, moment in plan}):
        found += [(district, day) for district in sorted(plan_rows(day, inputs, settings, plan))]
    gained = pl.DataFrame(found, schema={"district": pl.String, "day": pl.Date}, orient="row")
    return labels.filter(pl.col("weather") == 0).join(gained, on=key, how="semi").sort(key)


def _counts(frame: pl.DataFrame, column: str) -> dict[str, int]:
    return {
        str(name): int(count)
        for name, count in frame.group_by(column).len().sort(column, nulls_last=True).iter_rows()
    }


def probe_set_counts(
    rows: pl.DataFrame, states: Mapping[str, str], test_seasons: Collection[int]
) -> dict[str, object]:
    """One probe set's counts (``labels-wind-probe-stats.json``): rows, district-days, dates,
    the dates of each region (:data:`REGION_OF` of the district's state, ``other`` when it has
    none), the labeled rows (outcome known), the ``thin_empty`` ones, why each unlabeled row is
    unknown, the rows in the test seasons, and the rows by station group (a row read by
    stations of two groups counts in both; ``none``: no reader)."""
    regions: dict[str, set[date]] = {}
    for district, day in rows.select("district", "day").unique().iter_rows():
        region = REGION_OF.get(states.get(district, "")) or "other"
        regions.setdefault(region, set()).add(day)
    groups: dict[str, int] = {}
    for found in rows["groups"].to_list():
        for name in found or ["none"]:
            groups[name] = groups.get(name, 0) + 1
    labeled = rows.filter(pl.col("outcome") != Outcome.UNKNOWN.value)
    unknown = rows.filter(pl.col("outcome") == Outcome.UNKNOWN.value)
    return {
        "rows": rows.height,
        "district_days": rows.select("district", "day").unique().height,
        "dates": rows["day"].n_unique(),
        "region_dates": {name: len(days) for name, days in sorted(regions.items())},
        "labeled": labeled.height,
        "labeled_not_thin_empty": int((~labeled["thin_empty"]).sum()),
        "outcomes": _counts(rows, "outcome"),
        "thin_empty": int(rows["thin_empty"].sum()),
        "unknown_why": _counts(unknown, "unknown_why"),
        "test_seasons": int(rows["season"].is_in(sorted(test_seasons)).sum()),
        "groups": dict(sorted(groups.items())),
        "strict": int(rows["strict"].fill_null(value=False).sum()),
        "after": int(rows["after"].sum()),
        "power_outage_rows": int((rows["power_outage"] > 0).sum()),
        "outcome_power": _counts(rows, "outcome_power"),
    }


def gained_counts(gained: pl.DataFrame, labels: pl.DataFrame) -> dict[str, object]:
    """The ``none`` rows of ``labels`` the wind plan's pages add (:func:`plan_gained`), by
    outcome (unknown ones by why), and their share of all its ``none`` rows (Q-L4)."""
    none = int((labels["weather"] == 0).sum())
    unknown = gained.filter(pl.col("outcome") == Outcome.UNKNOWN.value)
    return {
        "rows": gained.height,
        "outcomes": _counts(gained, "outcome"),
        "unknown_why": _counts(unknown, "unknown_why"),
        "none_rows": none,
        "share_of_none": round(gained.height / none, 6) if none else 0.0,
    }


def wind_probe(  # noqa: PLR0913, PLR0917 - the archive, the directory, the labels and the plan
    run: ArchiveRun,
    schools: pl.DataFrame,
    table: pl.DataFrame,
    weather: pl.DataFrame,
    labels: pl.DataFrame,
    wind: pl.DataFrame,
    config: PredictConfig,
    *,
    group_of: Callable[[str, date], str],
    asks: Sequence[Mapping[str, object]] = (),
    read_lines: Iterable[str] = (),
) -> tuple[pl.DataFrame, dict[str, object]]:
    """``predict labels --wind-probe`` (SCHOOLS-WIND W1c): ``labels-wind-probe.parquet``'s frame
    (:func:`wind_probe_sets`, :func:`wind_probe_labels`) and its counts: per set
    (:func:`probe_set_counts`); the wind plan's asks (``asks``) whose page became a read of
    ``read_lines`` (``reads.jsonl``), those read as a populated or empty list, and of those the
    ones whose station carried no district that day (the audience start); the ``none`` rows
    those reads add (:func:`gained_counts`); and the rows the peer rule would move
    (:func:`~snowlight.predict.labels.peer_rule_changes`). It reads ``labels`` and writes
    nothing: no label file changes."""
    settings = config.labels
    inputs = probe_label_inputs(run, schools, table, weather, settings)
    sets = wind_probe_sets(labels, wind)
    frame = wind_probe_labels(sets, labels, wind, inputs, run.lit_for, settings, group_of=group_of)
    states = dict(zip(table["district"], table["state"], strict=True))
    apart = set(config.backtest.apart)
    test_seasons = [season for season in config.backtest.test_seasons if season not in apart]
    keys = plan_read_keys(read_lines, asks)
    counted = [key for key in keys if key is not None and key[2] in COUNTED_STATES]
    no_audience = sum(
        1
        for station, moment, _state in counted
        if not carries(inputs.audience, station, moment.date())
    )
    plan = {(station, moment) for station, moment, _state in counted}
    changed, storm, mismatched = peer_rule_changes(
        labels, wind.filter(pl.col("wind_mark")), settings.storm_absence_share
    )
    stats: dict[str, object] = {
        "sets": {
            name: probe_set_counts(frame.filter(pl.col("set") == name), states, test_seasons)
            for name in PROBE_SET_NAMES
        },
        "plan": {
            "asks": len(asks),
            "read": sum(1 for key in keys if key is not None),
            "read_list": len(counted),
            "read_list_no_audience": no_audience,
        },
        "gained": gained_counts(plan_gained(labels, inputs, settings, plan), labels),
        "peer_rule": {
            "changed": changed,
            "storm_rows": storm,
            "storm_share": round(changed / storm, 6) if storm else 0.0,
            "rebuild_mismatched": mismatched,
        },
        "test_seasons": test_seasons,
        "seed": PROBE_SEED,
    }
    return frame, stats


def clear_wind_probe(out: Path) -> None:
    """Remove the wind probe's files, so none is left beside labels it was not made from."""
    for name in PROBE_FILES:
        (out / name).unlink(missing_ok=True)


def write_wind_probe(out: Path, frame: pl.DataFrame, stats: Mapping[str, object]) -> None:
    """Write ``labels-wind-probe.parquet`` and then its counts, with the sha256 of the
    ``labels.parquet`` beside it that the probe was made from (``labels_sha256``) and of the
    probe file just written (``probe_sha256``), so ``predict wind-screen`` can tell that the
    two files come from one run."""
    from snowlight.output import write_json  # noqa: PLC0415

    frame.write_parquet(out / PROBE_FILES[0])
    found = {
        **stats,
        "labels_sha256": file_sha256(out / "labels.parquet"),
        "probe_sha256": file_sha256(out / PROBE_FILES[0]),
    }
    write_json(out / PROBE_FILES[1], json.loads(json.dumps(found, default=str)))


def probe_lines(stats: Mapping[str, object]) -> list[str]:
    """The lines ``predict labels --wind-probe`` prints from its counts."""
    lines: list[str] = []
    sets = stats.get("sets")
    if isinstance(sets, dict):
        for name, found in sets.items():
            lines.append(f"wind probe {name}: {json.dumps(found, sort_keys=True)}")
    for name in ("plan", "gained", "peer_rule"):
        if name in stats:
            lines.append(f"wind probe {name}: {json.dumps(stats[name], sort_keys=True)}")
    return lines


@dataclass(frozen=True, slots=True)
class FoldAudit:
    """One fold of the label audit: the test season and how its training labels change."""

    season: int
    changes: LabelChanges


FOLDS: Final = "folds"
"""The labels folder's subfolder of fold label files (:func:`fold_label_path`)."""


def fold_start(season: int) -> date:
    """The first day of ``season`` (a walk-forward fold whose test season it is starts then)."""
    return date(season, 7, 1)


def fold_label_path(folder: Path, season: int, *, private: bool = False) -> Path:
    """The fold label file of test season ``season`` in ``folder``: the labels of the days
    before it, built from the listings and reads before it only."""
    stem = "labels-private" if private else "labels"
    return folder / f"{stem}-before-{fold_start(season).isoformat()}.parquet"


def fold_labels(  # noqa: PLR0913, PLR0917 - the archive, the directory and the settings
    run: ArchiveRun,
    schools: pl.DataFrame,
    table: pl.DataFrame,
    weather: pl.DataFrame,
    config: PredictConfig,
    seasons: Sequence[int],
) -> dict[int, pl.DataFrame]:
    """Each season's fold labels (:func:`run_labels` with ``before`` its first day)."""
    return {
        season: run_labels(run, schools, table, weather, config, before=fold_start(season))
        for season in seasons
    }


def private_fold_labels(
    run: ArchiveRun,
    table: pl.DataFrame,
    weather: pl.DataFrame,
    folds: Mapping[int, pl.DataFrame],
    config: PredictConfig,
) -> dict[int, pl.DataFrame]:
    """Each season's private fold labels (:func:`run_private_labels` with ``before`` its first
    day and the districts' fold labels ``folds`` of the same season)."""
    return {
        season: run_private_labels(
            run, table, weather, folds[season], config, before=fold_start(season)
        )
        for season in sorted(folds)
    }


def read_fold_labels(
    folder: Path, seasons: Iterable[int], *, private: bool = False
) -> dict[int, pl.DataFrame]:
    """The fold label files of ``seasons`` (written by ``predict label-audit``).

    Raises:
        FileNotFoundError: a season's file is missing (the per-fold rule never falls back to
            the whole archive's labels).
        ValueError: a file holds a day of its test season or later.
    """
    found: dict[int, pl.DataFrame] = {}
    for season in seasons:
        path = fold_label_path(folder, season, private=private)
        if not path.is_file():
            raise FileNotFoundError(f"no fold labels for {season_label(season)}: {path}")
        frame = pl.read_parquet(path)
        if frame.height and frame["day"].max() >= fold_start(season):  # type: ignore[operator]
            raise ValueError(f"{path.name} holds a day of {season_label(season)} or later")
        found[season] = frame
    return found


@dataclass(frozen=True, slots=True)
class FoldSet:
    """The fold label files of some test seasons, as a fit reads them."""

    usable: Mapping[int, pl.DataFrame]
    """Test season to its fold labels a fit uses (:func:`pool.usable_labels`)."""
    training: Mapping[int, FoldRows]
    """Test season to its rows and delay rows, in the order of ``usable``."""

    def days(self, season: int) -> tuple[npt.NDArray[np.int64], npt.NDArray[np.int64]]:
        """The day ordinals of a season's rows and of its delay rows."""
        frame = self.usable[season]
        day = np.array([d.toordinal() for d in frame["day"].to_list()], dtype=np.int64)
        delay = frame.filter(pl.col("outcome") != "no_school")
        return day, np.array([d.toordinal() for d in delay["day"].to_list()], dtype=np.int64)


def read_fold_set(
    folder: Path, seasons: Iterable[int], places: pool.Places, *, private: bool = False
) -> FoldSet:
    """The fold label files of ``seasons`` (:func:`read_fold_labels`) as rows of ``places``."""
    usable: dict[int, pl.DataFrame] = {}
    training: dict[int, FoldRows] = {}
    for season, frame in read_fold_labels(folder, seasons, private=private).items():
        usable[season] = pool.usable_labels(frame, places)
        training[season] = FoldRows(
            pool.rows_from_labels(usable[season], places, "no_school"),
            pool.rows_from_labels(usable[season], places, "delay"),
        )
    return FoldSet(usable, training)


def label_audit(whole: pl.DataFrame, folds: Mapping[int, pl.DataFrame]) -> list[FoldAudit]:
    """For every test season ``S`` of ``folds`` (each the labels :func:`run_labels` builds
    with ``before`` the first day of ``S``), how many of the training labels (the seasons
    before ``S``) of ``whole`` (:func:`run_labels` over the whole archive) change when the
    station audiences, the station gates and the markets are rebuilt from the listings and
    reads before ``S`` only (calc-research plan T1)."""
    return [
        FoldAudit(
            season,
            label_changes(whole.filter(pl.col("day") < fold_start(season)), folds[season]),
        )
        for season in sorted(folds)
    ]


def label_audit_markdown(found: Sequence[FoldAudit], limit: float) -> str:
    """The label audit's internal report: per fold, the training labels and how many change."""
    lines = [
        "# Label audit: station audiences from the training seasons only (internal)",
        "",
        "Each fold rebuilds the station audiences, the station gates (captures, median rows) and",
        "the markets from the listings and reads before its test season, relabels the seasons",
        "before it, and compares them with the labels built from the whole archive.",
        "",
        "| test season | training labels | changed | added | share | over the limit |",
        "|---|---:|---:|---:|---:|---|",
    ]
    for item in found:
        change = item.changes
        over = "yes" if change.share > limit else "no"
        lines.append(
            f"| {season_label(item.season)} | {change.training:,} | {change.changed:,} "
            f"| {change.added:,} | {change.share:.2%} | {over} |"
        )
    lines += ["", f"Limit: {limit:.0%} of a fold's training labels.", "", "Moves (whole -> fold):"]
    for item in found:
        moves = ", ".join(f"{a} -> {b}: {n}" for (a, b), n in sorted(item.changes.pairs.items()))
        lines.append(f"- {season_label(item.season)}: {moves or 'none'}")
    return "\n".join(lines) + "\n"


def archive_days(run: ArchiveRun, config: PredictConfig) -> list[date]:
    """Every school day of the archive's span."""
    first = run.reads[0].fetched_at.date()
    last = run.reads[-1].fetched_at.date()
    return list(school_days(max(first, date(config.labels.first_season, 8, 15)), last))


def _clustered(
    labels: pl.DataFrame, markets: Mapping[str, str], states: Mapping[str, str]
) -> pl.DataFrame:
    return labels.with_columns(
        pl.col("district")
        .map_elements(
            lambda d: markets.get(d) or f"state {states.get(d, '?')}", return_dtype=pl.String
        )
        .alias("cluster")
    )


def run_private_labels(  # noqa: PLR0913, PLR0917 - the archive, the units and the settings
    run: ArchiveRun,
    table: pl.DataFrame,
    weather: pl.DataFrame,
    district_labels: pl.DataFrame,
    config: PredictConfig,
    days: Sequence[date] | None = None,
    before: date | None = None,
) -> pl.DataFrame:
    """Label every private school of ``table`` (:func:`private_table`) as its own unit, by
    the districts' rules, from the same settled days (``before``: as :func:`run_labels`, with
    ``district_labels`` the same fold's). On a storm day, a private school absent
    from the lists is unknown when at least half of the other labeled units of its market
    (districts and private schools) had no school (``absent_in_storm``)."""
    zone_of = {
        unit: zone
        for unit, zone in zip(table["district"], table["time_zone"], strict=True)
        if zone is not None
    }
    run.private = frozenset(zone_of)
    inputs = LabelInputs(
        eligible={unit: (unit,) for unit in zone_of},
        zone_of=zone_of,
        audience={},
        reads=run.reads,
        market_of=run.market_of,
        weather={(unit, day): WeatherClass(int(value)) for unit, day, value in weather.iter_rows()},
        district_of={unit: unit for unit in zone_of},
    )
    days = list(days) if days is not None else archive_days(run, config)
    labels, markets = fold_label_days(
        days, inputs, run.listings, run.lit_for, config.labels, before
    )
    states = dict(zip(table["district"], table["state"], strict=True))
    mine = _clustered(labels, markets, states)
    both = pl.concat([district_labels.select(mine.columns), mine], how="vertical")
    judged = storm_absences(both, config.labels.storm_absence_share)
    return judged.filter(pl.col("district").is_in(list(zone_of))).sort("district", "day")


def named_share(eligible: Sequence[str], lit: Mapping[str, LitStatus]) -> float:
    """The share of ``eligible`` lit closed, remote or delayed with a weather reason named
    (S7-F GF1, GF3: a label that does not rest on the class of a no-reason closing)."""
    from snowlight.predict.labels import NO_SCHOOL, WEATHER_REASONS  # noqa: PLC0415
    from snowlight.schemas.vocab import Status  # noqa: PLC0415

    if not eligible:
        return 0.0
    named = 0
    for school in eligible:
        found = lit.get(school)
        if found is None or found.status not in (*NO_SCHOOL, Status.DELAYED):
            continue
        named += found.reason in WEATHER_REASONS
    return named / len(eligible)


def named_shares(
    run: ArchiveRun, labels: pl.DataFrame, schools: pl.DataFrame
) -> pl.DataFrame:  # pragma: no cover - the real archive
    """Per closed or delayed label (``district``, ``day``), :func:`named_share` of its eligible
    schools on that day."""
    eligible = eligible_schools(schools)
    by_district: dict[str, list[str]] = {}
    for district, school in zip(
        eligible["district_id"].to_list(), eligible["id"].to_list(), strict=True
    ):
        by_district.setdefault(district, []).append(school)
    run.eligible = frozenset(eligible["id"].to_list())
    positive = labels.filter(pl.col("outcome").is_in(["no_school", "delayed"]))
    rows: list[dict[str, object]] = []
    for (day,), group in positive.group_by("day"):
        assert isinstance(day, date)  # noqa: S101
        lit = run.lit_for(day).lit
        for district in group["district"].to_list():
            rows.append(
                {
                    "district": district,
                    "day": day,
                    "named_share": named_share(by_district.get(district, []), lit),
                }
            )
    return pl.DataFrame(
        rows, schema={"district": pl.String, "day": pl.Date, "named_share": pl.Float64}
    ).sort("district", "day")


def labels_report(labels: pl.DataFrame, states: Mapping[str, str]) -> str:
    """The internal labels report: counts by season, state and outcome."""
    lines = ["# Labels (internal)", ""]
    lines.append(f"Labeled district-days: {labels.height:,}")
    counts = Counter(labels["outcome"].to_list())
    lines.append(
        "By outcome: "
        + ", ".join(f"{outcome.value} {counts.get(outcome.value, 0):,}" for outcome in Outcome)
    )
    if "unknown_why" in labels.columns:
        why = Counter(labels["unknown_why"].drop_nulls().to_list())
        lines.append(
            "Unknown, by why: "
            + ", ".join(f"{key} {value:,}" for key, value in sorted(why.items()))
        )
    lines.extend(
        [
            "",
            "Why a row is unknown (each district an audience station read that day gets a row):",
            "- partly_lit: read, more than the open share lit, under the closing and delay shares",
            "- dropped_read: its stations' only morning reads were dropped by the replay step",
            "- thin_station: its stations have too few populated captures in the archive",
            "- small_capture: storm day, its stations' morning lists were far below their median",
            "- voided_empty: an empty list while a market peer held many rows",
            "- empty_uncorroborated: storm day, only an empty list and no market peer read",
            "- listed_unread: a list named it that day in a row the replay step did not light",
            "- absent_in_storm: storm day, absent from the lists while most of its market closed",
            "- break: a likely break day (Thanksgiving week, Dec 18 to Jan 3, MLK, Presidents')",
        ]
    )
    lines.extend(["", "| season | no_school | delayed | open | unknown |", "|---|---|---|---|---|"])
    for season in sorted(set(labels["season"].to_list())):
        part = Counter(labels.filter(pl.col("season") == season)["outcome"].to_list())
        lines.append(
            f"| {season_label(season)} | "
            + " | ".join(f"{part.get(outcome.value, 0):,}" for outcome in Outcome)
            + " |"
        )
    lines.extend(["", "| state | no_school | delayed | open | unknown |", "|---|---|---|---|---|"])
    by_state: dict[str, Counter[str]] = {}
    for district, outcome in zip(labels["district"], labels["outcome"], strict=True):
        by_state.setdefault(states.get(district, "?"), Counter())[outcome] += 1
    for state in sorted(by_state):
        part = by_state[state]
        lines.append(
            f"| {state} | " + " | ".join(f"{part.get(o.value, 0):,}" for o in Outcome) + " |"
        )
    return "\n".join(lines) + "\n"


def audit_markdown(items: Sequence[Mapping[str, object]]) -> str:
    """The audit sample for reading by eye: each label, its reads and its matched rows."""
    lines = ["# Labels audit (internal: holds list rows)", ""]
    for number, item in enumerate(items, 1):
        lines.append(
            f"## {number}. {item['district']} {item['day']}: {item['outcome']} "
            f"(weather {item['weather']}, lit {item['lit_share']}, of {item['eligible']} schools)"
        )
        lines.append(f"- audience stations: {', '.join(map(str, item['stations'])) or 'none'}")  # type: ignore[call-overload]
        for read in item["morning_reads"]:  # type: ignore[attr-defined]
            lines.append(f"- read {read}")
        lines.append(f"- lit: {item['lit']}")
        for row in item["matched_rows"]:  # type: ignore[attr-defined]
            lines.append(f"  - row {row}")
        lines.append("")
    return "\n".join(lines) + "\n"


def sample_rows(labels: pl.DataFrame, outcome: Outcome, count: int, seed: int = 7) -> pl.DataFrame:
    """A fixed random sample of ``count`` labels with ``outcome``, for the audit by eye."""
    part = labels.filter(pl.col("outcome") == outcome.value)
    if part.height <= count:
        return part
    return part.sample(n=count, seed=seed, shuffle=True).sort("district", "day")


def write_json_lines(path: Path, items: Iterator[dict[str, object]]) -> None:
    """Write one JSON object a line."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for item in items:
            handle.write(json.dumps(item, sort_keys=True, default=str) + "\n")


# --- the model ------------------------------------------------------------------------------


def training_places(table: pl.DataFrame, schools: pl.DataFrame, miles: float) -> pool.Places:
    """The chain's places of the training directory's districts (``table`` from
    :func:`district_table`), with neighbors from its schools' points."""
    districts = table["district"].to_list()
    position = {district: i for i, district in enumerate(districts)}
    located = schools.filter(pl.col("district_id").is_not_null())
    owner = np.array([position.get(d, -1) for d in located["district_id"].to_list()], np.int64)
    near = neighbors(
        located["lon"].to_numpy().astype(np.float64),
        located["lat"].to_numpy().astype(np.float64),
        owner,
        miles,
    )
    states = table["state"].to_list()
    return pool.make_places(
        districts,
        region=[REGION_OF.get(state) if state else None for state in states],
        state=states,
        county=table["county"].to_list(),
        neighbors={districts[d]: [districts[e] for e in es] for d, es in near.items()},
    )


def _record(labels: pl.DataFrame, keep: int) -> dict[str, dict[str, tuple[RecordDay, ...]]]:
    found: dict[str, dict[str, tuple[RecordDay, ...]]] = {}
    usable = labels.filter(pl.col("did").is_not_null()).sort("district", "day")
    keys = [
        pool.situation_of(int(w), bool(a)).key
        for w, a in zip(usable["weather"].to_list(), usable["after"].to_list(), strict=True)
    ]
    grouped: dict[tuple[str, str], list[RecordDay]] = {}
    for district, day, did, key in zip(
        usable["district"].to_list(),
        usable["day"].to_list(),
        usable["did"].to_list(),
        keys,
        strict=True,
    ):
        grouped.setdefault((district, key), []).append(RecordDay(day=day, did=did))
    for (district, key), days in grouped.items():
        found.setdefault(district, {})[key] = tuple(days[-keep:])
    return found


@dataclass(frozen=True, slots=True)
class FitUnits:
    """One chain's fit: each unit's place, counts and record, and the tuned strengths."""

    units: dict[str, DistrictModel]
    tuned: pool.Tuned
    tuned_delay: pool.Tuned
    labeled_days: int
    seasons: tuple[int, ...]


def fit_units(
    labels: pl.DataFrame, table: pl.DataFrame, places: pool.Places, config: PredictConfig
) -> FitUnits:
    """Fit one chain (the districts', or the private schools' over private schools only):
    the strengths on every labeled season, and every unit's counts and record."""
    settings = config.model
    usable = pool.usable_labels(labels, places)
    rows = pool.rows_from_labels(usable, places, "no_school")
    delay_rows = pool.rows_from_labels(usable, places, "delay")
    seasons = sorted(set(rows.season.tolist()))
    tables = pool.tables_from_rows(rows, places, seasons)
    tables_delay = pool.tables_from_rows(delay_rows, places, seasons)
    rules = pool.rules_of(settings)
    tuned = pool.tune(rows, places, tables, seasons, settings.m_grid, rules=rules)
    tuned_delay = pool.tune(
        delay_rows, places, tables_delay, seasons, settings.m_grid, rules=pool.delay_rules(rules)
    )
    y, n = tables.total()
    yd, nd = tables_delay.total()
    records = _record(usable, settings.record_days)
    units: dict[str, DistrictModel] = {}
    for i, record in enumerate(table.iter_rows(named=True)):
        unit = record["district"]
        assert places.districts[i] == unit  # noqa: S101 - same order by construction
        labeled = n[i].sum() > 0
        units[unit] = DistrictModel(
            state=record["state"],
            county=record["county"],
            time_zone=record["time_zone"],
            y=tuple(int(v) for v in y[i]) if labeled else None,
            n=tuple(int(v) for v in n[i]) if labeled else None,
            yd=tuple(int(v) for v in yd[i]) if labeled else None,
            nd=tuple(int(v) for v in nd[i]) if labeled else None,
            record=records.get(unit, {}),
        )
    return FitUnits(units, tuned, tuned_delay, len(rows), tuple(seasons))


def private_places(table: pl.DataFrame, schools: pl.DataFrame, miles: float) -> pool.Places:
    """The private chain's places (``table`` from :func:`private_table`): each private
    school's state, region and county, and its nearby units the other private schools within
    ``miles``."""
    units = table["district"].to_list()
    position = {unit: i for i, unit in enumerate(units)}
    located = schools.filter(pl.col("id").is_in(units))
    owner = np.array([position[s] for s in located["id"].to_list()], np.int64)
    near = neighbors(
        located["lon"].to_numpy().astype(np.float64),
        located["lat"].to_numpy().astype(np.float64),
        owner,
        miles,
    )
    states = table["state"].to_list()
    return pool.make_places(
        units,
        region=[REGION_OF.get(state) if state else None for state in states],
        state=states,
        county=table["county"].to_list(),
        neighbors={units[d]: [units[e] for e in es] for d, es in near.items()},
    )


def fit_artifact(  # noqa: PLR0913 - the districts' fit and the private schools'
    labels: pl.DataFrame,
    table: pl.DataFrame,
    places: pool.Places,
    config: PredictConfig,
    directory_generated_on: date,
    *,
    private: tuple[pl.DataFrame, pl.DataFrame, pool.Places] | None = None,
) -> tuple[ModelArtifact, pool.Tuned, pool.Tuned]:
    """Fit the strengths on every labeled season and keep every district's counts; with
    ``private`` (its labels, :func:`private_table` and :func:`private_places`), the private
    schools' chain too."""
    settings = config.model
    fit = fit_units(labels, table, places, config)
    private_config = config.model_copy(update={"model": settings.private()})
    private_fit = fit_units(*private, private_config) if private is not None else None
    artifact = ModelArtifact(
        schema_version=2,
        situations=SITUATION_KEYS,
        training=Training(
            seasons=fit.seasons,
            labeled_days=fit.labeled_days,
            directory_generated_on=directory_generated_on,
        ),
        settings=Settings(
            own_min_days=settings.own_min_days,
            level_min_days=settings.level_min_days,
            nation_min_days=settings.nation_min_days,
            almost_share=settings.almost_share,
            fallback=dict(sorted(settings.fallback.items())),
            floor=settings.floor,
            ceiling=settings.ceiling,
            private_level_min_days=settings.private_level_min_days
            if private_fit is not None
            else None,
        ),
        strengths={
            "no_school": fit.tuned.strengths.as_json(),
            "delay": fit.tuned_delay.strengths.as_json(),
        },
        districts=fit.units,
        private=private_fit.units if private_fit is not None else {},
        private_strengths={
            "no_school": private_fit.tuned.strengths.as_json(),
            "delay": private_fit.tuned_delay.strengths.as_json(),
        }
        if private_fit is not None
        else {},
        private_labeled_days=private_fit.labeled_days if private_fit is not None else 0,
    )
    return artifact, fit.tuned, fit.tuned_delay

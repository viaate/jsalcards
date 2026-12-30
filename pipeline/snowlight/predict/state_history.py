"""One state's alert-class history, rebuilt from public data (docs/predict.md, "One state's alert
history, rebuilt from public data").

``snowlight predict state-history --state MO --out DIR`` writes what the labels run's
``weather.parquet`` holds for one state's districts (LEAID, day, class: the days above none), its
charter LEAs' apart (``weather-charter.parquet``) as the labels run keeps them, and the counts
behind them (``history.json``). ``predict day-after-level`` and ``predict alert-levels`` read the
first as they read the labels run's. It serves nothing, scores nothing and reads no closing.

Two more files hold what the labels run never kept, for the districts alone; ``predict
state-test`` (:mod:`snowlight.predict.after_storm`) reads them beside the first:

* ``weather-off.parquet``: the class of the days that are no school days (weekends, holidays),
  worked out as a school day's is;
* ``weather-left.parquet``: the school days a winter alert over any school of the district left
  before the snapshot (:func:`snowlight.predict.alerts_history.row_left_days`).

The rules are the labels run's own functions (:func:`snowlight.predict.train.places_from_files`,
:func:`~snowlight.predict.train.history_classes`, :func:`~snowlight.predict.train.weather_history`):
the zones as they stood when each alert was issued, the 9 PM snapshot, the window and the half
rule of ``config/predict.yaml``'s ``weather`` block. What differs is what they are given:

* **The schools** are the deployed directory's (``meta.json`` and ``points.bin``), those whose
  district's LEAID is the state's. It names no county, so a school takes the county its point is
  in (:mod:`snowlight.weights.schools`).
* **The alerts** are the IEM rows of the state's own weather offices, one request a school year
  (:func:`snowlight.weights.archive.year_url`): every office that a zone-county release gives a
  zone of the state. Their zones across the state line come with them, so a school a few metres
  over it is still in its zone; the zones of an office with none in the state do not.
* **The outlines** are those the weights build finds for each zone version
  (:mod:`snowlight.weights.zonepolys`). For a version it finds none for, today's outline from
  api.weather.gov is taken and the zone is listed in ``history.json`` (:func:`fill_from_today`).

Every request goes through the pipeline's own client and cache, at most one a second.

An alert made longer counts for the days added (:mod:`snowlight.predict.alerts_history`). The
state test was registered before the reader did so and keeps the reading it was signed on:
``--first-ends`` makes its history, and ``predict state-test`` takes no other.

Codes, dates and counts only. No file of it is ever committed: the command writes outside the
repository or under ``out/internal/``.
"""

import argparse
import json
import os
import sys
import time
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING, Final

import httpx
import numpy as np
import polars as pl
import shapely

from snowlight.directory.points import NO_DISTRICT
from snowlight.output import JSONValue, write_json
from snowlight.predict import train
from snowlight.predict.alerts_history import no_school_day, school_left_days
from snowlight.predict.calendar import season_label, season_of
from snowlight.predict.config import PIPELINE_ROOT, PredictConfig
from snowlight.predict.geography import STATE_BY_FIPS
from snowlight.predict.situations import WeatherClass, Window
from snowlight.sources.nws.http import HttpCache, make_client
from snowlight.sources.nws.shapefile import Polygonal, polygonal
from snowlight.weights import archive, zones
from snowlight.weights.cache import WeightsCache, cache_path
from snowlight.weights.zonepolys import (
    Resolved,
    VersionBook,
    ZonePolygonError,
    equal_area_km2,
    versions_of,
)

if TYPE_CHECKING:
    from snowlight.predict.serve import DeployedDirectory

ZONE_API: Final = "https://api.weather.gov/zones/forecast/"
TODAY: Final = "today"
"""The source of an outline taken from :data:`ZONE_API` (``zonepolys.Resolved.source``)."""
HURRICANE_CENTER: Final = "NHC"
HURRICANE_STATES: Final = frozenset(
    {"CT", "DE", "FL", "GA", "MA", "MD", "NC", "NJ", "NY", "RI", "SC", "VA"}
)
"""The states IEM files the hurricane and tropical storm warnings of 2015-16 and 2016-17 for under
the hurricane center and not their own offices (no row of 2017-18 to 2025-26 is): its rows are
asked for with theirs."""
DISTRICTS, CHARTERS, OFF, LEFT = (
    "weather.parquet",
    "weather-charter.parquet",
    "weather-off.parquet",
    "weather-left.parquet",
)
COUNTS: Final = "history.json"
FILES: Final = (DISTRICTS, CHARTERS, OFF, LEFT, COUNTS)
FIRST_ENDS: Final = "first_ends"
"""In ``history.json``: whether every alert was read with its first end alone (``--first-ends``). A
history made before Dec 30, 2026 has no such line: it was."""


class StateHistoryError(RuntimeError):
    """The state's history cannot be built."""


@dataclass(slots=True)
class Pace:
    """An httpx request hook that starts no request within ``gap`` seconds of the last."""

    gap: float = 1.0
    clock: Callable[[], float] = time.monotonic
    sleep: Callable[[float], None] = time.sleep
    last: float | None = None

    def __call__(self, _request: httpx.Request) -> None:
        """Wait until the next request may start."""
        if self.last is not None and (wait := self.last + self.gap - self.clock()) > 0:
            self.sleep(wait)
        self.last = self.clock()


def fips_of(state: str) -> str:
    """The first two digits of the state's LEAIDs.

    Raises:
        StateHistoryError: not one of the contiguous states or DC.
    """
    for fips, code in STATE_BY_FIPS.items():
        if code == state:
            return fips
    raise StateHistoryError(f"{state!r} is not one of the contiguous states or DC")


def state_schools(directory: "DeployedDirectory", state: str) -> pl.DataFrame:
    """The deployed directory's schools whose district is one of ``state``'s, in the columns the
    labels run's directory has (:data:`snowlight.weights.schools.SCHOOL_COLUMNS`, ``district_id``,
    ``kind`` and ``kind_flags``). Private schools have no district and are not in it.

    Raises:
        StateHistoryError: the directory's school ids were not read, or it has no such school.
    """
    if directory.school_ids is None:
        raise StateHistoryError("the directory's school ids were not read")
    fips = fips_of(state)
    points = directory.points
    mine = np.array([leaid.startswith(fips) for leaid in directory.district_ids], dtype=np.bool_)
    placed = np.flatnonzero(points.district != NO_DISTRICT)
    index = placed[mine[points.district[placed].astype(np.int64)]]
    if not index.size:
        raise StateHistoryError(f"the directory has no school of a district of {state}")
    flags = points.kind[index]
    return pl.DataFrame(
        {
            "index": index.astype(np.int64),
            "id": [directory.school_ids[i] for i in index.tolist()],
            "state": [state] * index.size,
            "state_fips": [fips] * index.size,
            "county_fips": [None] * index.size,
            "lat": points.lat_e6[index] / 1e6,
            "lon": points.lon_e6[index] / 1e6,
            "district_id": [
                directory.district_ids[i] for i in points.district[index].astype(int).tolist()
            ],
            "kind": np.where(flags & train.PRIVATE_FLAG, "private", "public"),
            "kind_flags": flags,
        },
        schema_overrides={"county_fips": pl.String, "kind_flags": pl.UInt8},
    )


def offices(cache: WeightsCache, state: str, releases: Sequence[str] = zones.RELEASES) -> list[str]:
    """The weather offices a zone-county release gives a zone of ``state``, over every release (an
    office that handed its zones on keeps its older alerts), with the hurricane center for
    :data:`HURRICANE_STATES`.

    Raises:
        StateHistoryError: no release has a zone of the state.
    """
    found: set[str] = set()
    for name in releases:
        url = zones.release_url(name)
        text = cache.fetch(url, cache_path(cache.root, url)).path.read_bytes().decode("latin-1")
        found |= {r.cwa for r in zones.read_release(text, name) if r.ugc[:2] == state}
    if not found:
        raise StateHistoryError(f"no zone-county release has a zone of {state}")
    return sorted(found | ({HURRICANE_CENTER} if state in HURRICANE_STATES else set()))


def today_outline(cache: WeightsCache, ugc: str) -> Polygonal:
    """The zone's outline as the NWS draws it today (:data:`ZONE_API`).

    Raises:
        snowlight.sources.nws.http.FetchError: the NWS has no such zone, or did not answer.
        ZonePolygonError: its answer holds no outline.
    """
    url = ZONE_API + ugc
    file = cache.fetch(url, cache_path(cache.root, url, suffix=".json"))
    try:
        geometry = json.loads(file.path.read_text(encoding="utf-8"))["geometry"]
        found = polygonal(shapely.from_geojson(json.dumps(geometry)))
    except (ValueError, KeyError, TypeError, shapely.errors.GEOSException) as error:
        raise ZonePolygonError(f"{ugc}: today's outline does not read") from error
    if found is None:
        raise ZonePolygonError(f"{ugc}: the NWS gives no outline today")
    return found


def fill_from_today(
    book: VersionBook, rows: Iterable[archive.EventRow], outline: Callable[[str], Polygonal]
) -> None:
    """Give each version ``book`` found no outline for its zone's outline of today."""
    counts = versions_of(rows)
    for version in book.unresolved:
        shape = outline(version.ugc)
        key = f"{TODAY}/{version.ugc}"
        book.polygons[key] = shape
        difference = abs(equal_area_km2(shape) - version.area_km2) / version.area_km2
        book.resolved[version] = Resolved(version, key, TODAY, difference, counts[version])
    book.unresolved = []


def by_year(frame: pl.DataFrame) -> dict[str, dict[str, int]]:
    """The district-days of each school year by class (``{"2016-17": {"advisory": 12}}``)."""
    found: dict[int, Counter[int]] = defaultdict(Counter)
    for day, weather in frame.select("day", "weather").iter_rows():
        if isinstance(day, date):
            found[season_of(day)][int(weather)] += 1
    return {
        season_label(season): {
            WeatherClass(value).label: found[season][value] for value in sorted(found[season])
        }
        for season in sorted(found)
    }


@dataclass(frozen=True, slots=True)
class StateHistory:
    """One state's history: the districts' days and the charter LEAs' (``district``, ``day``,
    ``weather``), and what they were made from."""

    weather: pl.DataFrame
    charter: pl.DataFrame
    off: pl.DataFrame
    """The districts' days that are no school days, in the same columns."""
    left: pl.DataFrame
    """``district`` and ``day``: the school days an alert left before the snapshot."""
    offices: tuple[str, ...]
    today: tuple[str, ...]
    """The zone versions placed on today's outline, none being found of their own time."""
    rows: int
    rows_unresolved: int
    stats: Mapping[str, JSONValue]
    """The counts behind them, for ``history.json``."""


def build(  # noqa: PLR0913 - the inputs of one history
    cache: WeightsCache,
    schools: pl.DataFrame,
    config: PredictConfig,
    seasons: Sequence[int],
    of: Sequence[str],
    *,
    first_ends: bool = False,
) -> StateHistory:
    """The history of ``schools`` over the school years ``seasons``, from the rows of the offices
    ``of`` (see the module docstring). ``first_ends`` reads every alert with its first end alone,
    as the signed state test was registered.

    Raises:
        snowlight.sources.nws.http.FetchError: a file did not arrive.
        ValueError: a file is malformed, or a zone version has no outline anywhere.
    """
    files = [archive.load_year(cache, season, of) for season in seasons]
    today: list[str] = []
    sources: Counter[str] = Counter()

    def settle(book: VersionBook, rows: Sequence[archive.EventRow]) -> None:
        today.extend(version.label for version in book.unresolved)
        fill_from_today(book, rows, lambda ugc: today_outline(cache, ugc))
        sources.update(item.source for item in book.resolved.values())

    counties = zones.load_counties(cache)
    places = train.places_from_files(cache, counties, files, schools, settle)
    places.first_ends = first_ends
    classes = train.history_classes(places, schools, config)
    weather, _, _, charter = train.weather_history(places, schools, config, classes)
    off_classes = train.history_classes(places, schools, config, no_school_day)
    off = train.weather_history(places, schools, config, off_classes)[0]
    return StateHistory(
        weather,
        charter,
        off,
        left_days(places, schools, config, classes.zone_by_index),
        tuple(of),
        tuple(today),
        classes.classes.rows,
        classes.classes.rows_unresolved,
        {
            "alert_files": {
                file.label: {"rows": file.stats.kept, "sha256": file.file.provenance.sha256}
                for file in files
            },
            "zone_versions": dict(sorted(sources.items())),
            "outline_requests": places.outline_requests,
            "schools": schools.height,
            "schools_not_placed": schools.height - len(places.zone_of_school),
            "districts": train.eligible_schools(schools)["district_id"].n_unique(),
            "charter_leas": train.charter_lea_schools(schools)["district_id"].n_unique(),
            "district_days": {year: {**counts} for year, counts in by_year(weather).items()},
            "charter_days": {year: {**counts} for year, counts in by_year(charter).items()},
            FIRST_ENDS: first_ends,
        },
    )


def left_days(
    places: train.HistoryPlaces,
    schools: pl.DataFrame,
    config: PredictConfig,
    zone_by_index: Sequence[str | None],
) -> pl.DataFrame:
    """Each (district, day) a winter alert over any of the district's schools left before the
    snapshot."""
    hours = config.weather
    window = Window(hours.window_from, hours.window_until, hours.snapshot_hour)
    rows = train.history_rows(places)
    return (
        school_left_days(rows, places.reach, zone_by_index, window)
        .join(train.school_zones(places, schools)[0], on="school", how="inner")
        .select("district", "day")
        .unique()
        .sort("district", "day")
    )


def write(out: Path, found: StateHistory, more: Mapping[str, JSONValue]) -> dict[str, str]:
    """Write the files (:data:`FILES`); returns the SHA-256 of each but the counts'."""
    out.mkdir(parents=True, exist_ok=True)
    digests: dict[str, str] = {}
    frames = {DISTRICTS: found.weather, CHARTERS: found.charter, OFF: found.off, LEFT: found.left}
    for name, frame in frames.items():
        frame.write_parquet(out / name)
        digests[name] = train.file_sha256(out / name)
    write_json(
        out / COUNTS,
        {
            **more,
            "offices": list(found.offices),
            "rows": found.rows,
            "rows_unresolved": found.rows_unresolved,
            "outlines_of_today": list(found.today),
            **found.stats,
            "sha256": dict(digests),
        },
    )
    return digests


def lines(state: str, found: StateHistory, digests: Mapping[str, str]) -> list[str]:
    """What the command prints: counts by class and school year, and the files' SHA-256s."""
    said = [
        f"predict state-history: {state}: offices {', '.join(found.offices)};"
        f" {found.stats['districts']} districts and {found.stats['charter_leas']} charter LEAs;"
        f" {found.rows} alert rows, {found.rows_unresolved} with no zone outline,"
        f" {len(found.today)} zone versions on today's outline",
    ]
    for title, frame, name in (
        ("district-days", found.weather, DISTRICTS),
        ("charter LEA days", found.charter, CHARTERS),
    ):
        said.append(f"  {title} by school year and class:")
        for season, counts in by_year(frame).items():
            said.append(f"    {season}: {', '.join(f'{k} {n}' for k, n in counts.items())}")
        said.append(f"    all: {frame.height}; {name} SHA-256 {digests[name]}")
    for title, frame, name in (
        ("days off with a class", found.off, OFF),
        ("school days an alert left before the snapshot", found.left, LEFT),
    ):
        said.append(f"  {title}: {frame.height}; {name} SHA-256 {digests[name]}")
    return said


def may_hold(out: Path) -> bool:
    """Whether the files may go to ``out``: outside the repository, or in its ``out/internal``
    (never committed)."""
    folder = out.resolve()
    inside = folder.is_relative_to(PIPELINE_ROOT.parent)
    return not inside or folder.is_relative_to(train.INTERNAL.resolve())


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict state-history``."""
    parser = actions.add_parser(
        "state-history", help="one state's alert-class history from public data (never committed)"
    )
    parser.add_argument("--state", required=True, help="its postal code, as MO")
    parser.add_argument(
        "--out", type=Path, required=True, help="outside the repository or under out/internal"
    )
    parser.add_argument("--site", default="https://snowlightmap.com")
    parser.add_argument("--repository", default="viaate/jsalcards")
    parser.add_argument(
        "--site-data", type=Path, default=None, help="read meta.json and points.bin here instead"
    )
    parser.add_argument("--weights-cache", type=Path, default=train.TrainPaths().weights_cache)
    parser.add_argument(
        "--first-ends",
        action="store_true",
        help="read no alert as made longer: for the signed state test alone",
    )
    parser.set_defaults(handler=run)


def run(args: argparse.Namespace) -> int:
    """Run ``predict state-history``."""
    from snowlight.predict import inputs  # noqa: PLC0415
    from snowlight.predict.publish import DarkError  # noqa: PLC0415
    from snowlight.sources.nws.http import FetchError  # noqa: PLC0415

    if not may_hold(args.out):
        sys.stderr.write(
            "predict state-history: --out is inside the repository: a state's history is never"
            " committed, so write it outside or under out/internal\n"
        )
        return 1
    state = str(args.state).upper()
    config = PredictConfig.load(args.config)
    seasons = list(range(config.labels.first_season, season_of(date.today())))
    try:
        directory = (
            inputs.read_local(args.site_data)
            if args.site_data is not None
            else inputs.read_deployed(args.site, args.repository, os.environ.get("GITHUB_TOKEN"))
        )
        schools = state_schools(directory, state)
        client = make_client()
        client.event_hooks["request"].append(Pace())
        with HttpCache(client) as http:
            cache = WeightsCache(http, root=args.weights_cache, siblings=())
            of = offices(cache, state)
            found = build(cache, schools, config, seasons, of, first_ends=args.first_ends)
    except (StateHistoryError, DarkError, FetchError, OSError, ValueError) as error:
        sys.stderr.write(f"predict state-history: {type(error).__name__}: {error}\n")
        return 1
    more: dict[str, JSONValue] = {
        "state": state,
        "directory": {
            "generated_on": directory.stamp.generated_on.isoformat(),
            "content_sha256": directory.content_sha256,
        },
    }
    for line in lines(state, found, write(args.out, found, more)):
        sys.stdout.write(line + "\n")
    return 0

"""``snowlight predict``: the snow-day chance model's commands (docs/predict.md).

* ``predict labels``: the weather history and the labels from the archive (internal).
* ``predict train``: fit the model on every labeled season; write ``model.json.gz``.
* ``predict backtest``: the walk-forward backtest and its gates (internal report).
* ``predict once``: one serving pass; publishes as ``PREDICT_PUBLISH`` says.
* ``predict run --until +330m``: passes on the grid (the heartbeat) and whenever the
  alerts change (checked every ``check_minutes``, at most one extra pass per
  ``min_gap_minutes``), until then.
* ``predict blank``: set the hold and upload a valid file with no districts at once (an
  immediate dark that stays dark: every pass's upload is refused while the hold is set).
* ``predict release``: clear the hold.
* ``predict check --url URL --max-age 45m``: the watchdog.
* ``predict learn``: label the new live-read days and swap in a refit only when the
  walk-forward check finds it no worse (:mod:`snowlight.predict.learn`); exit 4 when it kept
  the model served because the refit was worse.

Exit codes: 0 published (or nothing to change), 3 dark (the gate refused: nothing
uploaded), 1 an error. Secrets come from the environment only: ``LIVE_HOST_TOKEN`` (a
token that may write the live host's repository), ``GITHUB_TOKEN`` (reads the site's
deployments), ``PREDICT_PUBLISH`` (``on``, ``shadow`` or ``off``, the default).
"""

import argparse
import contextlib
import functools
import gzip
import json
import logging
import math
import os
import re
import resource
import shutil
import sqlite3
import sys
import tempfile
import threading
import time
from collections.abc import Callable, Collection, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final, NamedTuple
from urllib.parse import quote

import httpx
import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight import bounded
from snowlight.elevation.pins import DEFAULT_PINS_PATH, load_pins
from snowlight.live.kept import (
    PredictKept,
    contents_of,
    fold_predict,
    predict_verdict,
    snapshot_finished,
)
from snowlight.live.publish import LiveHold
from snowlight.live.publishers import (
    DirPublisher,
    GitHubPublisher,
    PublishError,
    read_back_until,
)
from snowlight.output import write_bytes_atomic, write_json
from snowlight.predict import (
    after_high,
    after_storm,
    alert_levels,
    anchor_cli,
    backtest,
    candidates_cli,
    chart_evidence,
    cold_days,
    cold_morning,
    cold_places,
    cold_spell,
    dark_reads,
    day_after,
    days_off,
    drill,
    feels,
    forecast_adjust,
    forecast_adjust_cli,
    forecast_history,
    frozen,
    habit_files,
    host_files,
    inputs,
    learn,
    lines,
    live_switch,
    morning_reads,
    nbm,
    ndfd,
    night_replay,
    outlook_cli,
    own_part,
    own_winter,
    pool,
    read_cli,
    record,
    state_highs,
    state_history,
    state_levels,
    terms_cli,
    terms_file,
    train,
    trial_guard,
    trial_read,
    trial_serve,
    tuning_cli,
)
from snowlight.predict import artifact as artifact_module
from snowlight.predict import outlook_learn as ol
from snowlight.predict.alerts_live import (
    LiveEvent,
    Memory,
    ProductLog,
    UgcIndex,
    alerts_digest,
    heads_ups_out,
    live_events,
    live_heads_ups,
    memory_digest,
    running_out,
    starts_from_json,
    starts_json,
    withdrawn,
)
from snowlight.predict.anchor import Anchor, Grid
from snowlight.predict.anchor_labels import (
    ANCHOR_REPORT,
    anchor_line,
    earlier_anchor,
    serving_anchor,
    write_report,
)
from snowlight.predict.calendar import is_school_day, previous_school_day, season_of
from snowlight.predict.cold_advisories import CODES as ADVISORY_CODES
from snowlight.predict.cold_advisories import Advisories, advisories_on
from snowlight.predict.cold_morning import NO_MORNINGS, Mornings
from snowlight.predict.cold_notes import stop_lines
from snowlight.predict.cold_start import NO_COLD, ColdBefore
from snowlight.predict.config import (
    CONFIG_PATH,
    PIPELINE_ROOT,
    ModelSettings,
    PredictConfig,
    ServeSettings,
    live_score_sha256,
)
from snowlight.predict.forecast_high import HIGH_SECONDS, HighReader, ReadHighs
from snowlight.predict.forecast_values import NO_FORECASTS, NO_HIGHS, Forecasts, Highs
from snowlight.predict.frozen import EsArms
from snowlight.predict.heights import (
    Loaded,
    PinnedTable,
    heights_said,
    load_pinned,
    school_heights,
)
from snowlight.predict.labels import Outcome
from snowlight.predict.live_labels import pending_tables, record_snapshots, snapshot_classes
from snowlight.predict.live_reads import LiveReads
from snowlight.predict.named_private import NAMED_PRIVATE_ENV, named_private
from snowlight.predict.night_serve import (
    NO_NIGHTS,
    Nights,
    NightValues,
    Points,
    ReadBlend,
    Withheld,
    check_name,
    gate_days,
    night_stage,
    night_values,
)
from snowlight.predict.nowcast import UNREAD, Neighbors, neighbors_posted
from snowlight.predict.opens import NOTHING_SAID, OpensError, SaidOpen, said_open
from snowlight.predict.outlook import Outlook, OutlookMode
from snowlight.predict.outlook_live import (
    ADJUST_SECONDS,
    READ_ATTEMPTS,
    Budget,
    ReadForecast,
    Taken,
    as_shown,
    as_shown_percent,
    forecast_reader,
    outlook_mode_of,
    prune_reads,
    published_percent,
    settled_reader,
    stale_line,
    take_record,
)
from snowlight.predict.outlook_record import RECORD_PATH, STATE_DAYS, Record, carried, merged
from snowlight.predict.outlook_serve import (
    Chances,
    OutlookServe,
    after_rows,
    district_states,
    inputs_of,
    outlook_chances,
)
from snowlight.predict.outlook_states import slot_at
from snowlight.predict.parts import GONE, NAMES, cut
from snowlight.predict.publish import (
    STAMP_NAME,
    Dark,
    DarkError,
    Host,
    Mode,
    State,
    beside,
    blank_file,
    check_alert_age,
    check_budget,
    check_collapse,
    check_coverage,
    checked,
    content_digest,
    due,
    hold_file,
    hold_key,
    mode_of,
    stamp_file,
    upload,
)
from snowlight.predict.serve import (
    NO_ALERTS_FROM,
    NO_ALERTS_OUT,
    NO_ALERTS_OVER,
    NO_WATCHES,
    BareDays,
    DeployedDirectory,
    EarlierModelError,
    Fit,
    Noted,
    ServeError,
    ServeModel,
    StormsOff,
    TableError,
    TrialLast,
    TrialReads,
    _adjust_check,
    alerts_from,
    alerts_out,
    alerts_over,
    build_model,
    closed_before,
    closed_districts,
    closed_private,
    district_classes,
    follow_note,
    forecast_file,
    morning_minute,
    pass_days,
    reached_by,
    school_classes,
    unit_classes,
    watches_on,
    with_terms,
)
from snowlight.predict.situations import CLASS_BY_CODE, WeatherClass, Window
from snowlight.predict.standing import full_records_read as standing_full_records
from snowlight.predict.standing import guard as standing_guard
from snowlight.predict.standing import path_of as standing_path
from snowlight.schemas.live import DayTimeline
from snowlight.schemas.predictions import (
    AfterHighBase,
    DaysOffBase,
    PredictionsFile,
    StateRecordBase,
    Why,
    trial_line,
    without_alert_from,
    without_alert_over,
    without_feels,
    without_watch,
)
from snowlight.schemas.predictions import Forecast as ServedForecast
from snowlight.sources.nws.alerts import NwsAlert

if TYPE_CHECKING:
    from snowlight.sources.nws.boundaries import BoundaryCatalog, BoundarySet

LOG: Final = logging.getLogger("snowlight.predict")
HEIGHTS_RETRY_MINUTES: Final = 15
"""How long after a failed read of the pinned elevation table the loop reads it again."""
DEFAULT_STATE: Final = PIPELINE_ROOT / "out" / "internal" / "predict" / "state.json"
LIVE_INTERNAL: Final = PIPELINE_ROOT / "out" / "internal" / "live"
"""The live ingest's private folders (``state``, and ``store`` its state store keeps)."""
LEDGER: Final = "ledger.sqlite"
DEFAULT_SITE: Final = "https://snowlightmap.com"
DEFAULT_REPOSITORY: Final = "viaate/jsalcards"
LIVE_REPOSITORY: Final = "viaate/snowlight-live"
LIVE_ROOT: Final = "https://viaate.github.io/snowlight-live/"
EXIT_DARK: Final = 3
NAMED_DISTRICTS: Final = {
    "2011640": "Shawnee Mission",
    "2916400": "Kansas City 33",
    "2012000": "Blue Valley",
    "2010140": "Olathe",
    "2922800": "North Kansas City",
    "2918300": "Lee's Summit",
}
"""The KC districts of the named cases (spec c.3), by LEAID."""
NAMED_DAYS: Final = tuple(
    date.fromisoformat(day)
    for day in (
        "2024-01-09", "2025-01-06", "2025-01-07", "2025-01-08", "2025-01-09", "2025-01-10",
        "2025-02-18",
    )
)  # fmt: skip


def _out(line: str) -> None:
    sys.stdout.write(line + "\n")


def _err(line: str) -> None:
    sys.stderr.write(line + "\n")


def register(subparsers: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict`` and its actions."""
    parser = subparsers.add_parser(
        "predict", help="the chance of no school", description="The snow-day chance model."
    )
    parser.add_argument("--config", type=Path, default=CONFIG_PATH, help="predict.yaml")
    actions = parser.add_subparsers(dest="predict_action", metavar="ACTION", required=True)

    labels = actions.add_parser("labels", help="weather history and labels from the archive")
    _train_inputs(labels)
    labels.add_argument("--workers", type=int, default=4)
    labels.add_argument(
        "--reuse-weather",
        action="store_true",
        help="keep the weather history of an earlier run in --out (it reads no archive)",
    )
    labels.add_argument(
        "--wind-cache",
        type=Path,
        default=inputs.HEADS_UP_CACHE,
        help="where the wind files are cached (weather-wind.parquet: recorded, never counted)",
    )
    labels.add_argument(
        "--no-wind",
        action="store_true",
        help="fetch no wind file and write no weather-wind.parquet (the byte-equal gate's run)",
    )
    labels.add_argument(
        "--wind-probe",
        action="store_true",
        help="also write labels-wind-probe.parquet (SCHOOLS-WIND W1c: wind, matched and "
        "placebo days labeled one way; no fit or backtest reads it)",
    )
    labels.set_defaults(handler=run_labels)

    _register_wind_screen(actions)

    fit = actions.add_parser("train", help="fit the model and write model.json.gz")
    fit.add_argument("--work", type=Path, default=train.DEFAULT_OUT, help="labels folder")
    fit.add_argument("--directory", type=Path, default=train.TrainPaths().directory)
    fit.add_argument("--meta", type=Path, default=train.TrainPaths().meta)
    fit.add_argument("--out", type=Path, default=artifact_module.ARTIFACT_PATH)
    fit.set_defaults(handler=run_train)

    check = actions.add_parser("backtest", help="walk-forward backtest (internal report)")
    check.add_argument("--work", type=Path, default=train.DEFAULT_OUT, help="labels folder")
    check.add_argument("--directory", type=Path, default=train.TrainPaths().directory)
    labels_rule_options(check)
    check.set_defaults(handler=run_backtest)

    _register_serving(actions)

    blank = actions.add_parser("blank", help="hold every chance dark at once")
    _serve_inputs(blank)
    blank.set_defaults(handler=run_blank)

    free = actions.add_parser("release", help="clear the hold predict blank set")
    _serve_inputs(free)
    free.set_defaults(handler=run_release)

    watch = actions.add_parser("check", help="is the public file fresh?")
    watch.add_argument("--url", default=f"{LIVE_ROOT}v1/predictions/latest.json")
    watch.add_argument("--max-age", default="45m", help="45m, 2h")
    watch.set_defaults(handler=run_check)

    taught = actions.add_parser("learn", help="learn from the live-read days (nightly)")
    _serve_inputs(taught)
    taught.add_argument(
        "--live-state",
        type=Path,
        default=LIVE_INTERNAL / "state",
        help="the live ingest's state folder (read only)",
    )
    taught.add_argument(
        "--live-store",
        type=Path,
        default=LIVE_INTERNAL / "store",
        help="the live state store's folder (its packed state, unpacked to a scratch folder)",
    )
    taught.add_argument(
        "--registry", type=Path, default=train.TrainPaths().registry, help="station registry"
    )
    taught.set_defaults(handler=run_learn)

    heads = actions.add_parser("headsup", help="download the heads-up season files (watches)")
    heads.add_argument("--first", type=int, default=inputs.FIRST_HEADS_UP_SEASON)
    heads.add_argument("--last", type=int, default=None, help="default: this school year")
    heads.add_argument("--cache", type=Path, default=inputs.HEADS_UP_CACHE)
    heads.add_argument(
        "--out", type=Path, default=PIPELINE_ROOT / "out" / "internal" / "predict" / "headsup.json"
    )
    heads.set_defaults(handler=run_headsup)
    for register_more in (
        _register_evidence,
        *(
            m.register
            for m in (
                forecast_history,
                terms_cli,
                tuning_cli,
                outlook_cli,
                candidates_cli,
                night_replay,
                drill,
                read_cli,
                record,
                anchor_cli,
                forecast_adjust_cli,
                cold_places,
                day_after,
                after_high,
                alert_levels,
                state_history,
                state_highs,
                after_storm,
            )
        ),
    ):
        register_more(actions)


def _register_evidence(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    kept = actions.add_parser(
        "evidence", help="keep the finished weather-class snapshots for good (docs/predict.md)"
    )
    kept.add_argument("--state", type=Path, default=DEFAULT_STATE)
    kept.add_argument("--site", default=DEFAULT_SITE, help="the site whose directory to read")
    kept.add_argument(
        "--repository", default=os.environ.get("GITHUB_REPOSITORY", DEFAULT_REPOSITORY)
    )
    kept.add_argument(
        "--site-data", type=Path, default=None, help="read meta.json and points.bin here instead"
    )
    kept.add_argument(
        "--evidence-dir",
        type=Path,
        default=EVIDENCE_DIR,
        help="the district tables and labels predict learn left",
    )
    kept.add_argument(
        "--reads",
        type=Path,
        default=PIPELINE_ROOT / "out" / "internal" / "predict" / "reads",
        help="the outcome-blind live labels' private record (predict read-labels)",
    )
    kept.add_argument(
        "--frozen",
        type=Path,
        default=frozen.FOLDER,
        help="the frozen record's folder (docs/predict.md, The frozen record)",
    )
    kept.add_argument(
        "--check",
        action="store_true",
        help="only say whether every finished snapshot is in both databases (no network)",
    )
    kept.set_defaults(handler=run_evidence)


def _register_wind_screen(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Add ``predict wind-screen`` (SCHOOLS-WIND G-W1: internal report; nothing served)."""
    screen = actions.add_parser(
        "wind-screen",
        help="the G-W1 wind screen from the wind probe (internal report; nothing served)",
    )
    screen.add_argument(
        "--probe",
        type=Path,
        default=train.DEFAULT_OUT / train.PROBE_FILES[0],
        help="labels-wind-probe.parquet (its counts are read from beside it)",
    )
    screen.add_argument(
        "--report",
        type=Path,
        default=train.INTERNAL / "predict" / "wind-screen.json",
        help="where the report goes: under an out/internal/ folder, never anywhere else",
    )
    screen.set_defaults(handler=run_wind_screen)


def _under_internal(path: Path) -> bool:
    """Whether ``path`` is under an ``out/internal/`` folder (the repository's, or one in a
    scratch root): never committed, never served."""
    parts = path.resolve().parts
    return any(parts[at : at + 2] == ("out", "internal") for at in range(len(parts) - 2))


def _train_inputs(parser: argparse.ArgumentParser) -> None:
    paths = train.TrainPaths()
    parser.add_argument("--archive", type=Path, default=paths.archive)
    parser.add_argument("--registry", type=Path, default=paths.registry)
    parser.add_argument("--directory", type=Path, default=paths.directory)
    parser.add_argument("--meta", type=Path, default=paths.meta)
    parser.add_argument("--aliases", type=Path, default=paths.aliases)
    parser.add_argument("--weather-cache", type=Path, default=paths.weather_cache)
    parser.add_argument("--weights-cache", type=Path, default=paths.weights_cache)
    parser.add_argument("--out", type=Path, default=paths.out)


def _serve_inputs(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--site", default=DEFAULT_SITE, help="the site whose directory to read")
    parser.add_argument(
        "--repository", default=os.environ.get("GITHUB_REPOSITORY", DEFAULT_REPOSITORY)
    )
    parser.add_argument(
        "--site-data", type=Path, default=None, help="read meta.json and points.bin here instead"
    )
    parser.add_argument("--model", type=Path, default=artifact_module.ARTIFACT_PATH)
    parser.add_argument("--terms", type=Path, default=terms_file.TERMS_PATH)
    parser.add_argument(
        "--outlook-model",
        type=Path,
        default=PIPELINE_ROOT / "data" / "predict" / "model-f.json.gz",
        help="the outlook's v3 rates and T (read with PREDICT_OUTLOOK shadow or on)",
    )
    parser.add_argument("--state", type=Path, default=DEFAULT_STATE)
    parser.add_argument("--weather-cache", type=Path, default=PIPELINE_ROOT / ".cache" / "weather")
    parser.add_argument("--host", choices=("github", "dir"), default="github")
    parser.add_argument("--host-dir", type=Path, default=None, help="the folder of --host dir")
    parser.add_argument("--write", type=Path, default=None, help="also write each file here")
    parser.add_argument(
        "--elevation-pins", type=Path, default=DEFAULT_PINS_PATH, help="config/elevation.yaml"
    )
    parser.add_argument(
        "--elevation-cache",
        type=Path,
        default=PIPELINE_ROOT / ".cache" / "elevation",
        help="where the pinned elevation table is kept once read",
    )


def _register_serving(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """``predict once`` and ``predict run``."""
    once = actions.add_parser("once", help="one serving pass")
    _serve_inputs(once)
    _live_reads_inputs(once)
    once.set_defaults(handler=run_once)

    loop = actions.add_parser("run", help="passes until a time, on the grid and on changes")
    _serve_inputs(loop)
    _live_reads_inputs(loop)
    loop.add_argument("--until", required=True, help="+330m, or an ISO 8601 moment")
    loop.set_defaults(handler=run_loop)


def _live_reads_inputs(parser: argparse.ArgumentParser) -> None:
    """The live view's inputs (``serve.live_reads``): the live state export and L1's coverage."""
    from snowlight.predict import live_read  # noqa: PLC0415

    parser.add_argument("--live-state", type=Path, default=LIVE_INTERNAL / "state")
    parser.add_argument("--live-store", type=Path, default=LIVE_INTERNAL / "store")
    parser.add_argument("--registry", type=Path, default=train.TrainPaths().registry)
    parser.add_argument("--read-sources", type=Path, default=live_read.READ_SOURCES_PATH)
    parser.add_argument("--audiences", type=Path, default=live_read.AUDIENCES_PATH)
    parser.set_defaults(live_view=True)  # only the serving commands take the view


# --- the heads-up history -----------------------------------------------------------------------


def run_headsup(args: argparse.Namespace) -> int:  # pragma: no cover - IEM
    """Run ``predict headsup``: each season's file (cached with its SHA-256), its rows by code,
    and the codes found in a season they cannot be in (exit 1 when there are any)."""
    from snowlight.sources.nws.http import HttpCache  # noqa: PLC0415

    last = args.last if args.last is not None else season_of(date.today())
    seasons: list[inputs.HeadsUpSeason] = []
    with HttpCache(inputs.patient_client()) as http:
        for year in range(args.first, last + 1):
            found = inputs.load_headsup(year, http, args.cache)
            seasons.append(found)
            _out(
                f"{year}-{(year + 1) % 100:02d} rows {found.rows:,} {dict(found.by_code)}"
                f" tropical rows ended with their event {found.closed_tropical}"
            )
    problems = inputs.code_problems({found.year: found.by_code for found in seasons})
    write_json(
        args.out,
        {
            "seasons": [
                {
                    "season": found.year,
                    "rows": found.rows,
                    "by_code": dict(found.by_code),
                    "closed_tropical": found.closed_tropical,
                    "sha256": found.sha256,
                    "bytes": found.bytes,
                    "final": found.final,
                    "url": found.url,
                }
                for found in seasons
            ],
            "code_problems": list(problems),
        },
    )
    for problem in problems:
        _err(f"code out of its seasons: {problem}")
    return 1 if problems else 0


# --- training -----------------------------------------------------------------------------------


def run_wind_screen(args: argparse.Namespace) -> int:
    """Run ``predict wind-screen`` (SCHOOLS-WIND G-W1): read the wind probe, write the report
    under ``out/internal/`` and print its lines. A result below the floor is a full result:
    exit 0 whatever the verdict; 1 when the report path is outside ``out/internal/``, the
    probe or its counts cannot be read, or the counts are not the probe's."""
    from snowlight.predict import wind_screen  # noqa: PLC0415 - only this command needs it

    if not _under_internal(args.report):
        _err(f"wind-screen: the report goes under an out/internal/ folder, not {args.report}")
        return 1
    try:
        probe, stats = wind_screen.load_probe(args.probe)
    except (OSError, ValueError, pl.exceptions.PolarsError) as error:
        _err(f"wind-screen: cannot read the wind probe {args.probe}: {error}")
        return 1
    problems, how = wind_screen.probe_tie(args.probe, probe, stats)
    for problem in problems:
        _err(f"wind-screen: {problem}")
    if problems:
        return 1
    config = PredictConfig.load(args.config)
    report = wind_screen.screen(probe, None, stats, wind_screen.Seasons.of(config.backtest))
    args.report.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.report, json_safe(report))
    for line in wind_screen.report_lines(report):
        _out(line)
    _out(f"probe counts tied to the probe by {how}")
    _out(f"report: {args.report}")
    return 0


def run_labels(args: argparse.Namespace) -> int:  # pragma: no cover - the real archive
    """Run ``predict labels``."""
    config = PredictConfig.load(args.config)
    paths = train.TrainPaths(
        archive=args.archive,
        registry=args.registry,
        directory=args.directory,
        meta=args.meta,
        aliases=args.aliases,
        weather_cache=args.weather_cache,
        weights_cache=args.weights_cache,
        out=args.out,
    )
    schools = pl.read_parquet(paths.directory / "schools.parquet")
    seasons = list(range(config.labels.first_season, season_of(date.today())))
    train.clear_wind_probe(paths.out)

    def reused() -> _LabelsWeather:
        return _LabelsWeather(
            pl.read_parquet(paths.out / "districts.parquet"),
            pl.read_parquet(paths.out / "weather.parquet"),
            pl.read_parquet(paths.out / "private.parquet"),
            pl.read_parquet(paths.out / "weather-private.parquet"),
        )

    def made() -> _LabelsWeather:
        places = train.history_places(paths, schools, seasons)
        table = train.district_table(schools, places.zone_of_school)
        private = train.private_table(schools, places.zone_of_school)
        classes = train.history_classes(places, schools, config)
        weather, private_weather, stats, charter_weather = train.weather_history(
            places, schools, config, classes
        )
        table.write_parquet(paths.out / "districts.parquet")
        weather.write_parquet(paths.out / "weather.parquet")
        private.write_parquet(paths.out / "private.parquet")
        private_weather.write_parquet(paths.out / "weather-private.parquet")
        charter_weather.write_parquet(paths.out / "weather-charter.parquet")
        write_json(paths.out / "weather-stats.json", json.loads(json.dumps(stats, default=str)))
        return _LabelsWeather(table, weather, private, private_weather, places, classes)

    def wind(found: _LabelsWeather) -> tuple[pl.DataFrame, dict[str, object]]:
        if found.places is None or found.classes is None:
            raise RuntimeError("the wind record reads the weather step's own class placement")
        return labels_wind(
            args.wind_cache, paths, schools, seasons, config, found.places, found.classes,
            found.weather,
        )  # fmt: skip

    found = train.labels_sequence(
        paths.out,
        reuse=reused if args.reuse_weather else None,
        weather=made,
        labels=lambda found: labels_outputs(args, paths, schools, config, found),
        wind=None if args.no_wind else wind,
        say=_out,
        warn=_err,
    )
    code = labels_wind_probe(args, paths, schools, config, found) if args.wind_probe else 0
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    _out(f"labels: peak RSS {peak:,.0f} MB")
    return code


@dataclass(slots=True)
class _LabelsWeather:
    """``predict labels``' weather step: what the labels read, and (when it was made, not
    reused) the class placement and classes the wind record reads."""

    table: pl.DataFrame
    weather: pl.DataFrame
    private: pl.DataFrame
    private_weather: pl.DataFrame
    places: train.HistoryPlaces | None = None
    classes: train.SchoolClasses | None = None
    archive: train.ArchiveRun | None = None
    """The matched archive the labels were made from (set by the labels step)."""
    labels: pl.DataFrame | None = None
    """``labels.parquet``'s frame (set by the labels step)."""


def labels_outputs(  # pragma: no cover - the real archive
    args: argparse.Namespace,
    paths: train.TrainPaths,
    schools: pl.DataFrame,
    config: PredictConfig,
    found: _LabelsWeather,
) -> None:
    """``predict labels``' labels, posts, reports and audit, from the weather step alone."""
    table, weather, private, private_weather = (
        found.table, found.weather, found.private, found.private_weather
    )  # fmt: skip
    _out(f"weather: {weather.height:,} district-days, {private_weather.height:,} private days")
    zone_of = {
        d: z for d, z in zip(table["district"], table["time_zone"], strict=True) if z is not None
    }
    zone_of_private = {
        s: z for s, z in zip(private["district"], private["time_zone"], strict=True) if z
    }
    run = train.prepare_archive(paths, zone_of, args.workers, zone_of_private)
    labels = train.run_labels(run, schools, table, weather, config)
    labels.write_parquet(paths.out / "labels.parquet")
    found.archive, found.labels = run, labels
    private_labels = train.run_private_labels(run, private, private_weather, labels, config)
    private_labels.write_parquet(paths.out / "labels-private.parquet")
    write_json(paths.out / "district-markets.json", dict(sorted(run.markets.items())))
    states = dict(zip(table["district"], table["state"], strict=True))
    (paths.out / "labels-report.md").write_text(
        train.labels_report(labels, states), encoding="utf-8"
    )
    private_states = dict(zip(private["district"], private["state"], strict=True))
    (paths.out / "labels-private-report.md").write_text(
        train.labels_report(private_labels, private_states), encoding="utf-8"
    )
    write_audit(run, labels, schools, zone_of, config, paths.out)
    from snowlight.predict.posts import write_posts  # noqa: PLC0415

    posted, snapped = write_posts(
        run, labels, table, private, config.labels.audience_days, config.labels.read_until,
        paths.out, config.labels.no_school_share,
    )  # fmt: skip
    _out(f"posts: {posted:,} unit-days posted, {snapped:,} labeled days with a snapshot")
    _out(
        f"labels: {labels.height:,} district-days, {private_labels.height:,} private "
        f"school-days; report and audit in {paths.out}"
    )


def labels_wind(  # noqa: PLR0913, PLR0917 - the weather history's inputs and what it found
    cache: Path,
    paths: train.TrainPaths,
    schools: pl.DataFrame,
    seasons: Sequence[int],
    config: PredictConfig,
    places: train.HistoryPlaces,
    classes: train.SchoolClasses,
    weather: pl.DataFrame,
) -> tuple[pl.DataFrame, dict[str, object]]:  # pragma: no cover - IEM and the cached NWS files
    """``predict labels``' wind record (SCHOOLS-WIND W1): fetch each season's wind file, place
    its zone versions in a second zone book, and return ``weather-wind.parquet``'s frame and
    counts (:func:`train.record_wind` writes them). Nothing it does reaches ``weather.parquet``
    or a label: it runs after them, from the class placement and classes they were made from.
    """
    from snowlight.sources.nws.http import HttpCache  # noqa: PLC0415

    started = time.monotonic()
    with HttpCache(inputs.patient_client()) as http:
        files = [inputs.load_wind(season, http, cache) for season in seasons]
    fetched = time.monotonic() - started
    cache_before = _tree_bytes(paths.weights_cache)
    wind_places = train.history_places(
        paths, schools, seasons, wind={file.year: file.path for file in files}
    )
    cache_added = _tree_bytes(paths.weights_cache) - cache_before
    eligible = train.eligible_schools(schools)["index"].cast(pl.Int64).to_list()
    difference = train.placement_difference(places, wind_places, eligible)
    frame, stats = train.wind_history(wind_places, schools, config, classes, weather)
    wind_requests = wind_places.outline_requests
    del wind_places
    stats["files"] = {
        str(file.year): {
            "zone_rows_by_code": dict(file.by_code),
            "county_rows_dropped": dict(file.county_rows),
            "sha256": file.sha256,
            "bytes": file.bytes,
            "final": file.final,
            "url": file.url,
        }
        for file in files
    }
    stats["placement"] = {
        "class_outline_requests": places.outline_requests,
        "wind_outline_requests": wind_requests,
        "weights_cache_bytes_added": cache_added,
        **difference,
    }
    stats["fetch_seconds"] = round(fetched, 1)
    stats["seconds"] = round(time.monotonic() - started, 1)
    stats["peak_rss_mb"] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024)
    _out(
        f"wind: {len(files)} files ({sum(file.bytes for file in files):,} bytes, fetched in "
        f"{fetched:.1f} s); wind zone book {stats['placement']} ({stats['seconds']} s)"
    )
    return frame, stats


def labels_wind_probe(
    args: argparse.Namespace,
    paths: train.TrainPaths,
    schools: pl.DataFrame,
    config: PredictConfig,
    found: _LabelsWeather,
) -> int:  # pragma: no cover - the real archive, the cached NWS files and the registry
    """``predict labels --wind-probe`` (SCHOOLS-WIND W1c), after every other output is written:
    the probe file and its counts (:func:`train.wind_probe`), or, when it cannot be made, no
    probe file, a line saying why and exit 1 (every other output stands)."""
    from snowlight.sources.nws.http import HttpCache  # noqa: PLC0415
    from snowlight.sources.stations.cli import WIND_WANTED  # noqa: PLC0415
    from snowlight.sources.stations.registry import load_registry  # noqa: PLC0415
    from snowlight.sources.stations.storms import load_county_codes  # noqa: PLC0415

    record = paths.out / train.WIND_RECORD_FILES[0]
    if found.archive is None or found.labels is None:
        _err("wind probe: not made: the labels step left no archive run")
        return 1
    if not record.exists():
        _err(
            "wind probe: not made: no weather-wind.parquet beside this weather.parquet "
            "(run without --no-wind); every other output stands"
        )
        return 1
    started = time.monotonic()
    try:
        wind = pl.read_parquet(record)
        registry = load_registry(paths.registry)
        fips_of = {
            station.id: tuple(station.counties.fips)
            for station in registry.stations.values()
            if station.counties is not None
        }
        window = Window(
            config.weather.window_from, config.weather.window_until, config.weather.snapshot_hour
        )
        seasons = sorted({int(season) for season in found.labels["season"].unique().to_list()})
        with HttpCache(inputs.patient_client()) as http:
            codes, _zones = load_county_codes(
                seasons,
                {fips for found_fips in fips_of.values() for fips in found_fips},
                window,
                http,
                paths.weights_cache,
                args.wind_cache,
            )
        groups: dict[tuple[str, date], str] = {}

        def group_of(station: str, day: date) -> str:
            key = (station, day)
            if key not in groups:
                groups[key] = train.station_group(
                    [codes.get((fips, day), ()) for fips in fips_of.get(station, ())]
                )
            return groups[key]

        wanted = json.loads(WIND_WANTED.read_text(encoding="utf-8"))
        asks = list(wanted.get("asks") or []) if isinstance(wanted, dict) else []
        with (paths.archive / "reads.jsonl").open(encoding="utf-8") as handle:
            frame, stats = train.wind_probe(
                found.archive, schools, found.table, found.weather, found.labels, wind, config,
                group_of=group_of, asks=asks, read_lines=handle,
            )  # fmt: skip
        stats["seconds"] = round(time.monotonic() - started, 1)
        train.write_wind_probe(paths.out, frame, stats)
    except train.wind_failures() as error:
        train.clear_wind_probe(paths.out)
        _err(f"wind probe: not made ({type(error).__name__}: {error}); every other output stands")
        return 1
    for line in train.probe_lines(stats):
        _out(line)
    _out(
        f"wind probe: {frame.height:,} rows in {train.PROBE_FILES[0]} "
        f"({stats['seconds']} s); no fit or backtest reads it"
    )
    return 0


def _tree_bytes(root: Path) -> int:  # pragma: no cover - the weights cache
    """The bytes of every file under ``root`` (0 when it is missing)."""
    if not root.exists():
        return 0
    return sum(path.stat().st_size for path in root.rglob("*") if path.is_file())


def write_audit(  # noqa: PLR0913, PLR0917 - the run and the labels it made
    run: train.ArchiveRun,
    labels: pl.DataFrame,
    schools: pl.DataFrame,
    zone_of: Mapping[str, str],
    config: PredictConfig,
    out: Path,
) -> None:  # pragma: no cover - the real archive
    """The 100-label audit sample (50 open, 50 no school) with each label's evidence, for the
    audit by eye (internal: ``labels-audit.jsonl`` and ``labels-audit.md`` hold list rows)."""
    from snowlight.predict.labels import audiences  # noqa: PLC0415

    audit = pl.concat(
        [
            train.sample_rows(labels, Outcome.OPEN, 50),
            train.sample_rows(labels, Outcome.NO_SCHOOL, 50),
        ]
    )
    audit.write_csv(out / "labels-audit.csv")
    eligible = train.eligible_schools(schools)
    by_district: dict[str, list[str]] = {}
    for district, school in zip(
        eligible["district_id"].to_list(), eligible["id"].to_list(), strict=True
    ):
        by_district.setdefault(district, []).append(school)
    audience = audiences(run.listings, config.labels.audience_days)
    items = []
    for row in audit.iter_rows(named=True):
        district, day = str(row["district"]), row["day"]
        found = run.audit(
            district, day, zone_of[district], by_district.get(district, []), audience, config.labels
        )
        found.update(
            {
                key: row[key]
                for key in ("outcome", "did", "readers", "lit_share", "no_school_share", "weather")
            }
        )
        items.append(found)
    train.write_json_lines(out / "labels-audit.jsonl", iter(items))
    (out / "labels-audit.md").write_text(train.audit_markdown(items), encoding="utf-8")


def _load_training(
    work: Path, directory: Path, config: PredictConfig
) -> tuple[pl.DataFrame, pl.DataFrame, pool.Places]:
    labels = pl.read_parquet(work / "labels.parquet")
    table = pl.read_parquet(work / "districts.parquet")
    schools = pl.read_parquet(directory / "schools.parquet")
    places = train.training_places(table, schools, config.serve.neighbor_miles)
    return labels, table, places


def _load_private(
    work: Path, directory: Path, config: PredictConfig
) -> tuple[pl.DataFrame, pl.DataFrame, pool.Places] | None:  # pragma: no cover - real labels
    """The private schools' labels, table and places, when ``predict labels`` made them."""
    if not (work / "labels-private.parquet").is_file():
        return None
    labels = pl.read_parquet(work / "labels-private.parquet")
    table = pl.read_parquet(work / "private.parquet")
    schools = pl.read_parquet(directory / "schools.parquet")
    places = train.private_places(table, schools, config.serve.neighbor_miles)
    return labels, table, places


def run_train(args: argparse.Namespace) -> int:  # pragma: no cover - the real labels
    """Run ``predict train``."""
    config = PredictConfig.load(args.config)
    labels, table, places = _load_training(args.work, args.directory, config)
    generated = json.loads(args.meta.read_text(encoding="utf-8"))["generated_on"]
    model, tuned, tuned_delay = train.fit_artifact(
        labels,
        table,
        places,
        config,
        date.fromisoformat(generated),
        private=_load_private(args.work, args.directory, config),
    )
    size = model.write(args.out)
    write_json(
        args.work / "train-trials.json",
        {
            "no_school": [list(item) for item in tuned.trials],
            "delay": [list(item) for item in tuned_delay.trials],
        },
    )
    _out(
        f"model: {args.out} ({size:,} bytes), {model.training.labeled_days:,} labeled days, "
        f"{len(model.private):,} private schools with {model.private_labeled_days:,} labeled days"
    )
    _out("strengths: " + json.dumps(model.strengths, sort_keys=True))
    return 0


def labels_rule_options(parser: argparse.ArgumentParser) -> None:
    """The walk-forward's training labels: per fold (the rule) or the whole archive's."""
    parser.add_argument(
        "--labels-rule",
        choices=("fold", "whole"),
        default="fold",
        help="fold: each fold trains on its fold label files (the rule); whole: the whole "
        "archive's labels (the rule before 2026-10-25, for comparison)",
    )
    parser.add_argument(
        "--folds", type=Path, default=None, help="fold label files (default: WORK/folds)"
    )


def fold_set(
    args: argparse.Namespace, seasons: Sequence[int], places: pool.Places, *, private: bool = False
) -> "train.FoldSet | None":  # pragma: no cover - the real labels
    """The fold label files ``--labels-rule fold`` reads, or ``None`` for ``whole``."""
    if args.labels_rule == "whole":
        return None
    return train.read_fold_set(
        args.folds or args.work / train.FOLDS, seasons, places, private=private
    )


def run_backtest(args: argparse.Namespace) -> int:  # pragma: no cover - the real labels
    """Run ``predict backtest``."""
    config = PredictConfig.load(args.config)
    labels, _table, places = _load_training(args.work, args.directory, config)
    usable = pool.usable_labels(labels, places)
    markets_path = args.work / "district-markets.json"
    markets = json.loads(markets_path.read_text(encoding="utf-8")) if markets_path.is_file() else {}
    seasons = config.backtest.test_seasons
    folds = fold_set(args, seasons, places)
    report = backtest_report(
        usable,
        places,
        config,
        labels=labels,
        markets=markets,
        training=None if folds is None else folds.training,
    )
    out = args.work / "backtest"
    out.mkdir(parents=True, exist_ok=True)
    write_json(out / "metrics.json", json_safe(report.metrics))
    (out / "report.md").write_text(report.markdown, encoding="utf-8")
    (out / "reliability.svg").write_text(report.svg, encoding="utf-8")
    _out(report.markdown.splitlines()[2])
    private = _load_private(args.work, args.directory, config)
    if private is not None:
        private_labels, _private_table, private_places = private
        usable_private = pool.usable_labels(private_labels, private_places)
        private_folds = fold_set(args, seasons, private_places, private=True)
        named = named_private()
        found = backtest_report(
            usable_private,
            private_places,
            config.model_copy(update={"model": config.model.private()}),
            labels=private_labels,
            markets=markets,
            names={} if named is None else named.names,
            days=() if named is None else named.days,
            training=None if private_folds is None else private_folds.training,
        )
        folder = out / "private"
        folder.mkdir(parents=True, exist_ok=True)
        write_json(folder / "metrics.json", json_safe(found.metrics))
        (folder / "report.md").write_text(
            "Private schools (each its own unit, counted over private schools only; contract "
            "C3). The same gates against B0 over the private rows.\n\n" + found.markdown,
            encoding="utf-8",
        )
        (folder / "reliability.svg").write_text(found.svg, encoding="utf-8")
        weather = pl.read_parquet(args.work / "weather-private.parquet")
        table = oracle_table(
            private_labels,
            weather,
            private_places,
            config.model.private(),
            training=None if private_folds is None else private_folds.training,
            names=None if named is None else named.names,
            days=() if named is None else named.days,
        )
        if table:
            with (folder / "report.md").open("a", encoding="utf-8") as handle:
                handle.write("\n".join(table) + "\n")
        _out("private: " + found.markdown.splitlines()[2])
    return 0


def oracle_table(  # noqa: PLR0913 - the labels, the weather, the places, the settings, the cases
    labels: pl.DataFrame,
    weather: pl.DataFrame,
    places: pool.Places,
    settings: ModelSettings,
    *,
    training: backtest.FoldTraining | None = None,
    names: Mapping[str, str] | None = None,
    days: Sequence[date] = (),
) -> list[str]:
    """Each named private school on each named day, predicted walk-forward (fit on the
    seasons before its own only) from its weather class that day, labeled or not.

    ``names`` and ``days`` are the named private cases (:mod:`snowlight.predict.named_private`,
    kept out of the repository); without ``names`` there is no table, and one line says so.

    ``labels`` give the days after a closing and the label column; the fit trains on their
    usable rows (the whole archive's labels), or on ``training``'s fold labels of each day's
    season under the per-fold rule (:func:`backtest.chances_on`)."""
    if names is None:
        _err(
            f"private: no named private cases ({NAMED_PRIVATE_ENV} names no file); "
            "the table of named private schools is left out"
        )
        return []
    usable = pool.usable_labels(labels, places)
    rows = pool.rows_from_labels(usable, places, "no_school")
    delay_rows = pool.rows_from_labels(usable, places, "delay")
    classes = {(unit, day): int(value) for unit, day, value in weather.iter_rows()}
    closed = {
        (row["district"], row["day"])
        for row in labels.filter(pl.col("outcome") == "no_school").iter_rows(named=True)
    }
    outcome = {(row["district"], row["day"]): row for row in labels.iter_rows(named=True)}
    cells: list[tuple[str, int, int]] = []
    shown: list[tuple[str, date, int, bool]] = []
    for unit in names:
        for day in days:
            weather_class = classes.get((unit, day), 0)
            after = (unit, previous_school_day(day)) in closed
            key = pool.situation_of(weather_class, after).key
            cells.append((unit, pool.SITUATION_INDEX[key], season_of(day)))
            shown.append((unit, day, weather_class, after))
    chances = backtest.chances_on(rows, delay_rows, places, cells, settings, training=training)
    lines = [
        "",
        "## Named private schools, every named day, predicted",
        "",
        "Walk-forward: each day's chance from its weather class that day (alerts issued by "
        "21:00 the evening before), fit on the seasons before its own only, labeled or not.",
        "",
        backtest.WHOLE_NOTE if training is None else backtest.PER_FOLD_NOTE,
        "",
        "| school | day | weather class | day after | chance | label |",
        "|---|---|---|---|---|---|",
    ]
    for (unit, day, weather_class, after), chance in zip(shown, chances, strict=True):
        row = outcome.get((unit, day))
        label = "no morning read" if row is None else str(row["outcome"])
        lines.append(
            f"| {names[unit]} ({unit}) | {day} | {_class_label(str(weather_class))} | "
            f"{'yes' if after else 'no'} | {'-' if chance is None else f'{chance:.2f}'} | "
            f"{label} |"
        )
    return lines


def json_safe(value: Any) -> Any:
    """``value`` with every NaN as null (a metric over no rows), for JSON."""
    if isinstance(value, float):
        return None if math.isnan(value) else value
    if isinstance(value, dict):
        return {key: json_safe(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [json_safe(item) for item in value]
    return value


@dataclass(frozen=True, slots=True)
class BacktestReport:
    """The backtest's outputs."""

    metrics: dict[str, Any]
    markdown: str
    svg: str
    gates: backtest.Gates


def backtest_report(  # noqa: PLR0913 - the labels, the places, the settings and the cases
    usable: pl.DataFrame,
    places: pool.Places,
    config: PredictConfig,
    *,
    labels: pl.DataFrame | None = None,
    markets: Mapping[str, str] | None = None,
    names: Mapping[str, str] = NAMED_DISTRICTS,
    days: Sequence[date] = NAMED_DAYS,
    training: backtest.FoldTraining | None = None,
) -> BacktestReport:
    """Run the walk-forward backtest on the usable labels (with a ``cluster`` column).

    ``labels`` (every row, unknown ones with why) and ``markets`` (district to its market)
    word the named cases (``names`` on ``days``); without them the usable labels are used.
    ``training``: each test season's fold labels (the per-fold rule); without it every fold
    trains on the earlier seasons of ``usable``."""
    rows = pool.rows_from_labels(usable, places, "no_school")
    delay_rows = pool.rows_from_labels(usable, places, "delay")
    folds = backtest.walk_forward(
        rows, delay_rows, places, config.backtest.test_seasons, config.model, training=training
    )
    scored = backtest.scored_frame(folds, rows, places, usable)
    if scored.is_empty():
        raise ValueError("no test season has labeled rows")
    y = scored["y"].to_numpy().astype(np.float64)
    bins = backtest.reliability(
        scored["p_raw"].to_numpy().astype(np.float64),
        y,
        list(zip(scored["day"].to_list(), scored["cluster"].to_list(), strict=True)),
        config.backtest.reliability_bins,
    )
    judged = backtest.gates(
        scored,
        bins,
        config.backtest.apart,
        config.backtest.reliability_min_rows,
        g1_min_storm_rows=config.backtest.g1_min_storm_rows,
        g1_tolerance=config.backtest.g1_tolerance,
    )
    delays = scored.filter(pl.col("outcome") != "no_school")
    delay_recall, delay_precision = backtest.caught(
        delays["q"].to_numpy().astype(np.float64),
        (delays["outcome"] == "delayed").to_numpy().astype(np.float64),
    )
    clusters = list(zip(scored["day"].to_list(), scored["cluster"].to_list(), strict=True))
    by_region: dict[str, list[backtest.Bin]] = {}
    for region in sorted(set(scored["region"].to_list())):
        mask = (scored["region"] == region).to_numpy()
        by_region[str(region)] = backtest.reliability(
            scored["p_raw"].to_numpy().astype(np.float64)[mask],
            y[mask],
            [item for item, keep in zip(clusters, mask.tolist(), strict=True) if keep],
            config.backtest.reliability_bins,
        )
    storm_days = backtest.storm_day_briers(
        scored.filter(pl.col("weather") > 0), config.backtest.storm_day_market_closings
    )
    metrics: dict[str, Any] = {
        "all": backtest.summarize(scored).as_json(),
        "storm": backtest.summarize(scored.filter(pl.col("weather") > 0)).as_json(),
        "by_season": backtest.by_key(scored, "season"),
        "by_class": backtest.by_key(scored, "weather"),
        "by_region": backtest.by_key(scored, "region"),
        "ece": round(backtest.ece(bins), 5),
        "unmodeled_rows": backtest.unmodeled_rows(folds),
        "reliability": [_bin_json(item) for item in bins],
        "reliability_by_region": {
            region: [_bin_json(item) for item in found] for region, found in by_region.items()
        },
        "delay": {"caught_50": delay_recall, "precision_50": delay_precision},
        "storm_day_brier": {
            "days": len(storm_days),
            "quantiles": [round(float(np.quantile(storm_days, q)), 5) for q in (0.1, 0.5, 0.9)]
            if storm_days
            else [],
        },
        "gates": {
            "g1_pooled": judged.g1_pooled,
            "g1_pooled_without_2020_21": judged.g1_pooled_without_apart,
            "g1_seasons": judged.g1_seasons,
            "g1_counted": judged.g1_counted,
            "g1": judged.g1,
            "g1_by_season": {
                str(item.season): {
                    "storm_rows": item.storm_rows,
                    "brier": round(item.brier, 5),
                    "brier_b0": round(item.brier_b0, 5),
                    "excess": round(item.excess, 5),
                    "gated": item.gated,
                    "ok": item.ok,
                }
                for item in judged.g1_by_season
            },
            "g2": judged.g2,
            "g2_failing": list(judged.g2_failing),
            "g3": judged.g3,
            "passed_here": judged.passed,
            "gated_here": ["g1_pooled", "g1_pooled_without_2020_21"],
            "g4": "the leakage tests in tests/predict, run by pytest with every gate; not here",
            "reported": ["g1_by_season", "g2", "g3"],
        },
        "strengths": {
            str(fold.season): {
                "no_school": fold.strengths.as_json(),
                "delay": fold.strengths_delay.as_json(),
            }
            for fold in folds
        },
    }
    metrics["by_class"] = {_class_label(key): value for key, value in metrics["by_class"].items()}
    known = usable if labels is None else labels
    places_of = dict(markets or {})
    for district, cluster in zip(known["district"], known["cluster"], strict=True):
        places_of.setdefault(district, cluster)
    cases = backtest.named_cases(known, scored, names, days, places_of)
    comparison = None
    if training is not None:
        whole = backtest.walk_forward(
            rows, delay_rows, places, config.backtest.test_seasons, config.model
        )
        comparison = backtest.compare_rules(folds, whole, rows, config.backtest.test_seasons)
        metrics["per_fold_beside_whole"] = comparison.as_json()
    report_metrics = {**metrics, "reliability_by_region": by_region}
    metrics["labels_rule"] = "whole" if training is None else "fold"
    markdown = backtest.report_markdown(
        report_metrics, bins, judged, cases, per_fold=training is not None, comparison=comparison
    )
    return BacktestReport(metrics, markdown, backtest.reliability_svg(bins), judged)


def _bin_json(item: "backtest.Bin") -> dict[str, float | int]:
    return {
        "low": item.low,
        "high": item.high,
        "rows": item.rows,
        "clusters": item.clusters,
        "mean_p": round(item.mean_p, 5),
        "observed": round(item.observed, 5),
        "gap": round(item.gap, 5),
        "se": round(item.se, 5),
    }


def _class_label(key: str) -> str:
    from snowlight.predict.situations import WeatherClass  # noqa: PLC0415

    return WeatherClass(int(key)).label


# --- serving ------------------------------------------------------------------------------------


class ConfigError(RuntimeError):
    """The environment or the options are not usable."""


def make_host(args: argparse.Namespace, env: Mapping[str, str]) -> Host:  # pragma: no cover
    """The live host: the live ingest's GitHub publisher (``--host github``), or a folder."""
    if args.host == "dir":
        if args.host_dir is None:
            raise ConfigError("--host dir needs --host-dir")
        return DirPublisher(args.host_dir)
    token = env.get("LIVE_HOST_TOKEN", "")
    if not token:
        raise ConfigError("needs LIVE_HOST_TOKEN in the environment")
    from snowlight.predict.inputs import client  # noqa: PLC0415

    return GitHubPublisher(repository=LIVE_REPOSITORY, token=token, client=client(), branch="main")


def load_state(path: Path) -> State:
    """The private state, empty when there is none or it does not read."""
    try:
        return State.from_json(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, TypeError):
        return State()


def save_state(path: Path, state: State) -> None:
    """Keep the private state."""
    write_bytes_atomic(path, json.dumps(state.as_json(), sort_keys=True).encode())


type OwnParts = Callable[[DeployedDirectory, date], own_part.Parts | None]
"""The districts' own parts on a directory, as of a UTC date (:func:`own_parts`)."""


@dataclass(slots=True)
class Pass:
    """Everything a pass needs from the world, as callables (tests replace them)."""

    config: PredictConfig
    mode: Mode
    host: Host | None
    directory: Callable[[], DeployedDirectory]
    alerts: Callable[[], tuple[Any, bool]]
    """The feed (``ActiveFeed``) and whether it changed."""
    ugcs: Callable[[DeployedDirectory], UgcIndex]
    zone_fallback: Callable[[float, float], str | None]
    model: Callable[[], artifact_module.ModelArtifact]
    state: State
    learned: artifact_module.Learned | None = None
    """What the live days taught (``predictions/learned.json``), used with the committed
    model; ``None``: the committed model alone."""
    anchor: Anchor | None = None
    """The storm classes' levels (``serve.anchor``, :mod:`snowlight.predict.anchor`), fitted
    once a process on the live labels of the read record; ``None``: the served chain."""
    levels: Mapping[str, state_levels.StateCounts] = field(default_factory=dict)
    """The records of the states whose own level is switched on (``own_part.state_level``,
    :func:`snowlight.predict.state_levels.load`); empty: every state but Missouri has the class
    levels."""
    own: OwnParts | None = None
    """Each district's own history for the levels (``own_part``, :func:`own_parts`), asked once
    per serving model; ``None``: off, or its file can't be used, and every chance is without it."""
    anchor_report: Path | None = None
    """Where the private class-anchor report goes (``anchor.json``), rewritten with what the
    plausibility check did each time the serving model is built; ``None``: not kept."""
    now: Callable[[], datetime] = field(default=lambda: datetime.now(UTC))
    write: Path | None = None
    history: Callable[[datetime, datetime], Sequence[NwsAlert]] | None = None
    """The NWS alert products issued in a span, to rebuild a lost alert memory."""
    notify: Callable[[PredictionsFile, DeployedDirectory, datetime], str] | None = None
    """The chance notifier (:class:`snowlight.notify.cli.ChanceNotifier`), run after a pass
    whose file is the public one; ``None``: no notifications (no Cloudflare secrets)."""
    heights: Callable[[DeployedDirectory], npt.NDArray[np.float64] | None] | None = None
    """Feet per school position of a directory, NaN where not known
    (:mod:`snowlight.predict.heights`); ``None``, or ``None`` back: no height is known, so an
    alert that names heights reaches its whole zones."""
    terms: terms_file.TermsArtifact | None = None
    """The reasons' terms (``data/predict/terms.json.gz``), used only over the committed model
    they were fit on (``model_sha256``) and only with ``serve.reasons`` on."""
    model_sha256: str | None = None
    """The committed model's SHA-256 (the terms name the model they were fit over)."""
    forecast: Callable[[ServeModel, tuple[date, ...], datetime], Forecasts] | None = None
    """The NDFD forecast read for each day, from the first pass whose file holds it: the newest
    run before its class snapshot, the snapshot's from then on
    (:mod:`snowlight.predict.forecast_live`)."""
    highs: ReadHighs | None = None
    """The forecast highs of the days right after a winter closing (``model.day_after_high``,
    :mod:`snowlight.predict.forecast_high`); ``None``: its switch is off, or a test's pass."""
    adjust_reads: dict[datetime, frozenset[tuple[int, date]]] = field(default_factory=dict)
    """The district-days whose forecast this process's last pass read for the adjustment, by
    the time its file was made (:func:`snowlight.predict.serve.forecast_file`'s
    ``read_last``); empty after a restart, when it is not known."""
    standing_sent: str | None = None
    """The stamp of the standing file this process last put up (WHY-TRANSPARENT): a file
    names a stamp only once its file is up or goes up with it."""
    standing_checked: dict[int, tuple[str, bytes] | None] = field(default_factory=dict)
    """Per model built, its standing file's stamp and bytes once its guard passed, or
    ``None`` (refused: no file names a stamp)."""
    habits_made: dict[int, habit_files.Habits | None] = field(default_factory=dict)
    """Per model built, its habit files (``serve.habits``), or ``None``: nothing to say."""
    habits_sent: str | None = None
    """The stamp of the habit files this process put up or found up."""
    night: Callable[[ServeModel, frozenset[date], datetime], NightValues] | None = None
    """The night chart's blend reads for the gate's days (:class:`NightReader`,
    :mod:`snowlight.predict.nbm`); ``None``: no chart (``serve.chart`` off reads nothing either
    way). A :class:`NightReader` also says which districts can chart, and only they open the
    gate."""
    outlook_mode: OutlookMode = OutlookMode.OFF
    """``PREDICT_OUTLOOK`` (S7-F, :mod:`snowlight.predict.outlook_live`): off leaves the pass
    exactly as S7-L's."""
    outlook_model: Callable[[], tuple[artifact_module.ModelArtifact, Outlook]] | None = None
    """The v3 rates and ``T`` (``data/predict/model-f.json.gz``), read when the outlook is
    shadow or on."""
    outlook_forecast: ReadForecast | None = None
    """The NDFD forecast the outlook reads (the newest run at a moment)."""
    outlook_learned: artifact_module.Learned | None = None
    """What the live days taught the v3 rates (``predictions/outlook/learned-rates.json``),
    used with them; ``None``: the committed v3 rates alone."""
    outlook_newest: Callable[[datetime], datetime | None] | None = None
    """The newest complete NDFD run that counts at a moment (the loop's check for a new run
    with the outlook on); ``None``, or ``None`` back: not known."""
    outlook_budget: Budget | None = None
    """The time limit on the outlook's reads, started once per pass where the outlook's work
    begins (on: before its product log, in the pass; shadow: at the record step); its forecast
    reader checks it before every request and :attr:`product_history` before every page;
    ``None``: no limit (tests' readers)."""
    product_history: Callable[[datetime, datetime], Sequence[NwsAlert]] | None = None
    """The NWS alert history the outlook's product log rebuilds from: the classes' products and
    the heads-ups' (:data:`~snowlight.predict.inputs.PRODUCT_EVENTS`), read apart from the alert
    memory's (:attr:`history`, whose events and bound stay as they are) and within
    :attr:`outlook_budget`; ``None``: :meth:`alert_history` (tests' histories hold both)."""
    frozen: Path | None = None
    """The frozen record's folder (:mod:`snowlight.predict.frozen`): each pass that publishes
    (or finds its file unchanged) freezes what it served there at the night's four freezes;
    ``None``: nothing is frozen. Nothing served reads it."""
    es: EsArms | None = None
    """The shadow arms each freeze also writes, to the frozen folder's ``es/`` (kind
    ``frozen_es``, each-school P6a); ``None``: none. Nothing served reads them."""
    switch: live_switch.Served | None = None
    """The live switch's arms this run serves (read once a run, :func:`live_switch.
    served_arms`; the anchor is built with them), their keys for the frozen record's headers
    and shadow variants; ``None``: none (tests, and the committed defaults)."""
    live_reads: LiveReads | None = None
    """The live view of the shipped morning record (predict-next LIVE-READS, shadow:
    :mod:`snowlight.predict.live_reads`), taken after each pass; nothing served reads it.
    ``None``: no view (``serve.live_reads`` off, tests)."""
    boundaries_held: bool = False
    """Whether this run's NWS boundaries came from a saved copy because the weather service
    did not answer or did not read (:attr:`snowlight.sources.nws.boundaries.BoundaryCatalog.
    held`); ``predict run`` reports one that lasts (:func:`note_boundaries`)."""
    boundaries_pages: dict[str, tuple[datetime, date]] = field(default_factory=dict)
    """For each kind (zone, county) whose release list came from the saved page: when that
    page was last checked and the newest release date it lists."""
    _newer_code: bool = False
    """Whether the last pass went dark for a cause newer code may cure: a file one of our
    chains wrote that this code cannot read (:class:`host_files.Refused`), our own file not
    validating, or an error no one foresaw. The loop counts only these toward an early end."""
    _served_at: datetime | None = None
    """When the last pass's serving part ended and its live view began; ``None``: it raised
    before that."""
    _products_retry: datetime | None = None
    """After the record step's product log rebuild failed: no new try before this time."""
    _feed_seen: str | None = None
    """With ``serve.memory_checks`` on: the ``seen_in`` of the last pass's own read."""
    _check_seen: str | None = None
    """What the check of the loop iteration this pass runs in saw (``None``: no check read)."""
    _save: Callable[[State], None] | None = None
    """The loop's save, for a break a check's or a pass's own read finds (``keep_break``);
    ``None``: none (``predict once``)."""
    _built: tuple[object, ServeModel] | None = None
    _outlook: tuple[object, OutlookServe] | None = None
    _record_names: Record | None = None
    """The directory content and LEAIDs the last pass's outlook record was of (a new content
    in the same run carries the record over by LEAID)."""
    _history: tuple[tuple[datetime, datetime], Sequence[NwsAlert]] | None = None
    trial: trial_serve.TrialRun | None = None
    """C, the trial, on the passes (stage 2, :mod:`snowlight.predict.trial_serve`): its reads,
    held copies, latch and the last file's regime; ``None``: no trial code runs (tests, and
    ``predict read-labels``)."""

    def alert_history(self, start: datetime, end: datetime) -> Sequence[NwsAlert]:
        """The NWS alert products issued in a span (:attr:`history`), asked once per span: the
        alert memory, and the outlook's product log when there is no :attr:`product_history`
        (tests), rebuild from one read.

        Raises:
            DarkError: there is no history to read.
        """
        if self.history is None:
            raise DarkError(Dark.MEMORY, "no alert history to rebuild from")
        if self._history is None or self._history[0] != (start, end):
            self._history = ((start, end), self.history(start, end))
        return self._history[1]

    _index: tuple[object, UgcIndex] | None = None
    _heights: tuple[object, npt.NDArray[np.float64] | None] | None = None

    def serve_model(self, directory: DeployedDirectory) -> ServeModel:
        """The rates for this directory (built once per directory), with the reasons' terms
        when they were fit over this committed model."""
        if self._built is None or self._built[0] != directory.stamp:
            artifact = self.model()
            earlier, failed = self._earlier_levels(artifact)
            own = self._own_parts(directory)
            built, why = learn.serving_model(
                directory,
                artifact,
                self.learned,
                self.config,
                self.zone_fallback,
                anchor=self.anchor,
                full=standing_full_records(_warn),
                earlier=earlier,
                own=own,
                levels=self.levels,
            )
            if why is not None:
                _warn(why)
            if built.level_error is not None:
                _warn(
                    f"{state_levels.OFF} ({built.level_error}); every state keeps its class levels"
                )
            elif built.level_note is not None:
                _out(f"predict: {built.level_note}")
            if built.part_error is not None:
                _warn(f"{own_part.OFF} ({built.part_error}); every chance is served without it")
            elif built.part_note is not None:
                _out(f"predict: {built.part_note}")
            most = self.config.serve.capped_most
            said_plausible(built, capped_most=most, report=self.anchor_report)
            built.earlier_error = failed or built.earlier_error
            if built.earlier_model is not None:
                said_plausible(built.earlier_model, capped_most=most, prefix="earlier levels: ")
            self.earlier_failed(built)
            if self.terms is not None and self.config.serve.reasons:
                override = self.config.serve.reasons_gate_override
                refused = terms_refused(
                    self.terms.model_sha256,
                    self.model_sha256,
                    self.learned is not None and why is None,
                    gate=self.terms.gate,
                    override=override,
                )
                if refused is None:
                    with_terms(built, self.terms.model(), self.terms.announce)
                    if self.terms.gate is None or not self.terms.gate.passed:
                        _warn(f"serving terms that failed backtest v2's gate: {override}")
                else:
                    _warn(refused)
            self._built = (directory.stamp, built)
        return self._built[1]

    def _own_parts(self, directory: DeployedDirectory) -> own_part.Parts | None:
        """The districts' own parts on this directory, or ``None``, never quietly where the config
        serves them: the outlook on has its own chances, and a part that fails is no part."""
        if self.own is None:
            return None
        if self.outlook_mode is OutlookMode.ON:
            _warn(f"{own_part.OFF} (the outlook is on); every chance is served without it")
            return None
        try:
            return self.own(directory, self.now().astimezone(UTC).date())
        except Exception as error:  # the part never darkens a pass
            _warn(f"{own_part.OFF} ({type(error).__name__}); every chance is served without it")
            return None

    def _earlier_levels(
        self, artifact: artifact_module.ModelArtifact
    ) -> tuple[Anchor | None, str | None]:
        """The class anchor at the levels before Dec 22, 2026 (:func:`snowlight.predict.
        anchor_labels.earlier_anchor`), for the no-alert days and the A that C reads; ``None``
        where nothing keeps other levels, or with why where it could not be made. Never
        raises: the second model never darkens a pass."""
        try:
            return earlier_anchor(self.config, artifact, self.anchor), None
        except Exception as error:  # the served model stands alone
            return None, type(error).__name__

    def earlier_failed(self, built: ServeModel) -> None:
        """Where the model at the earlier levels could not be made, or failed on a no-alert day:
        the trial off for the run (the A that C reads is not known), and a warning that the
        no-alert days take the served model's cap."""
        if built.earlier_error is None:
            return
        _warn(
            f"predict: the model at the earlier levels: {built.earlier_error}: the no-alert days"
            " take the served levels' cap"
        )
        if self.trial is not None:
            self.trial.fault(f"the A that C reads: {built.earlier_error}")

    def outlook_serve(self, directory: DeployedDirectory) -> OutlookServe:
        """The outlook's v3 rates and ``T`` on this directory (built once per directory).

        Raises:
            ServeError: no outlook model is given, or its rates do not build.
        """
        if self._outlook is None or self._outlook[0] != directory.stamp:
            if self.outlook_model is None:
                raise ServeError("the outlook is on but no outlook model is given")
            rates, found = self.outlook_model()
            built, why = learn.serving_model(
                directory,
                rates,
                self.outlook_learned,
                self.config,
                self.zone_fallback,
                anchor=self.anchor,
                full=standing_full_records(_warn),
            )
            if why is not None:
                _warn(f"outlook: v3 rates: {why}")
            most = self.config.serve.capped_most
            said_plausible(built, capped_most=most, prefix="outlook: ")
            self._outlook = (directory.stamp, OutlookServe.of(built, found))
        return self._outlook[1]

    def ugc_index(self, directory: DeployedDirectory) -> UgcIndex:
        """The schools of each UGC (built once per directory)."""
        if self._index is None or self._index[0] != directory.stamp:
            self._index = (directory.stamp, self.ugcs(directory))
        return self._index[1]

    def school_heights(self, directory: DeployedDirectory) -> npt.NDArray[np.float64] | None:
        """The schools' heights (read once per directory; asked again while there are none,
        as the table may read on a later pass)."""
        if self.heights is None:
            return None
        key = (directory.stamp, directory.content_sha256)
        if self._heights is None or self._heights[0] != key or self._heights[1] is None:
            self._heights = (key, self.heights(directory))
        return self._heights[1]


def said_plausible(
    built: ServeModel,
    *,
    capped_most: int,
    prefix: str = "",
    report: Path | None = None,
) -> None:
    """Say what the plausibility check (G6) did on this model's deployed districts: one
    ``predict: anchor plausibility:`` line, and a warning (an annotation in Actions) where a
    class was shrunk toward its prior, more districts are capped than ``capped_most``
    (``serve.capped_most``, :meth:`~snowlight.predict.anchor.Plausible.warns`), or a clause still
    fails; never silent. Where the forecast adjustment is built, one ``predict: forecast
    adjustment plausibility:`` line too, a warning where districts are held back for a national
    clause, or where one fails all the same (then the class levels serve: PHYS-R3-S3).
    ``prefix``: which levels, where not the served ones. ``report``: the private ``anchor.json``
    is rewritten with it."""
    found = built.plausible
    if found is None or built.anchor is None:
        return
    line = f"{prefix}{found.line()}"
    _out(f"predict: {line}")
    if found.warns(capped_most):
        _warn(line)
    check = built.adjust_check
    if check is not None:
        # PHYS-R3-S3: G6 on the forecast adjustment's chances. Districts held back for a national
        # clause, and one that fails all the same (the class levels serve), warn.
        said = f"{prefix}{check.line()}"
        _out(f"predict: {said}")
        if check.failing or check.held_back:
            _warn(said)
    record = built.record_check
    if record is not None:
        # G6 with a state's record of its alert days (model.alert_levels); a failing clause
        # serves the class levels and warns.
        said = f"{prefix}{record.line()}"
        _out(f"predict: {said}")
        if record.failing:
            _warn(said)
    if report is not None:
        try:
            write_report(built.anchor, report, plausible=found)
        except OSError as error:
            _warn(f"anchor: the private report: {type(error).__name__}")


def terms_refused(
    terms_sha256: str,
    model_sha256: str | None,
    learned: bool,
    *,
    gate: terms_file.GateRecord | None,
    override: str = "",
) -> str | None:
    """Why a pass serves the base alone though the reasons are on, or ``None`` when it may
    use the terms: they were fit as offsets on the committed model's archive rates, so they
    apply only over that model (``terms_sha256``, the one they name) with no learned file
    serving (``learned``), which re-anchors rates they were not fit on. A learned file that
    re-anchors a base asks for the terms to be refit over it first (spec addendum b.3). The
    reasons publish only when backtest v2's gate passed (spec c.2): terms whose recorded
    ``gate`` failed, or that record none, serve only under the lead's named ``override``
    (``serve.reasons_gate_override``)."""
    if terms_sha256 != model_sha256:
        return "the reasons' terms were fit over another committed model; base only"
    if learned:
        return "the reasons' terms were fit over the archive rates, not the learned ones; base only"
    if override.strip():
        return None
    if gate is None:
        return (
            "the reasons' terms record no backtest v2 gate and no lead override is set; base only"
        )
    if not gate.passed:
        return (
            f"the reasons' terms failed backtest v2's gate (gain {gate.gain:+.1%}) and no lead "
            "override is set; base only"
        )
    return None


def winter_count(events: list[LiveEvent]) -> int:
    """The class-making alerts (distinct VTEC events) in the feed."""
    return len({event.key for event in events if event.event.code in CLASS_BY_CODE})


def memory_reach(days: tuple[date, ...], zones: Sequence[str], window: Window) -> datetime:
    """How far back the alert memory must reach for ``days``: the earliest start of the first
    day's alert window (``window_from`` the evening before) in any district's zone."""
    return min(window.span(days[0], zone)[0].astimezone(UTC) for zone in set(zones))


def remember(
    run: Pass,
    feed: Any,
    events: list[LiveEvent],
    now: datetime,
    reach: datetime,
) -> list[LiveEvent]:
    """Take the feed into the alert memory and return the events to count.

    The memory is whole since ``state.memory_since`` while the feed was read at least every
    ``memory_gap_minutes``. When it does not reach back to ``reach`` (a lost, stale or first
    state), it is rebuilt from the NWS alert history first. With ``serve.memory_checks`` on, a
    failed history read is a warning, not a dark pass, when the 5-minute checks kept the memory
    whole: it reached back to ``reach`` at the gap, every read since its last rebuild held
    nothing it had not taken (``chain_after``), the last check that proved it
    (``memory_checked``) is within ``memory_gap_minutes``, and this pass's own check, if any,
    read exactly what the pass takes in. The pass then counts from the kept memory and backs off
    the record step's product history read. ``state.memory_taken`` is set from this feed only
    when the pass rebuilt or the chain held as it began, so only a rebuild mends a broken chain.

    Raises:
        DarkError: it must be rebuilt and cannot be (``alert_memory``).
    """
    config = run.config
    state = run.state
    memory = Memory.from_json(config.weather.memory_hours, state.memory, state.alert_starts)
    if memory.unread_heights:
        _warn(
            f"predict: {memory.unread_heights} remembered alerts' heights do not read: they "
            "reach their whole zones"
        )
    gap = timedelta(minutes=config.serve.memory_gap_minutes)
    since = state.memory_since
    armed = state.memory_taken is not None
    rebuilt = False
    if state.observed_at is None or now - state.observed_at > gap:
        state.memory_since = None
    if state.memory_since is None or state.memory_since > reach:
        if run.history is None:
            raise DarkError(Dark.MEMORY, "the alert memory has a gap and no history to fill it")
        lead = timedelta(hours=config.serve.history_lead_hours)
        try:
            alerts = run.alert_history(reach - lead, now)
        except DarkError as error:
            checked = state.checked_at
            if not (
                config.serve.memory_checks
                and since is not None
                and state.memory_taken is not None
                and since <= reach
                and checked is not None
                and timedelta(0) <= now - checked <= gap
                and (
                    run._check_seen is None
                    or run._check_seen == memory_digest(events, withdrawn(feed.alerts))
                )
            ):
                raise
            _warn(
                f"predict: {error}; the memory was whole at the {checked:%H:%MZ} check: "
                "the pass goes on from it"
            )
            state.memory_since = since
            run._products_retry = now + PRODUCTS_RETRY
        else:
            memory.rebuild(alerts, now)
            state.memory_since = reach
            rebuilt = True
    taken = withdrawn(feed.alerts)
    counted = memory.update(events, now, taken)
    state.memory = memory.as_json()
    state.alert_starts = starts_json(memory.starts)
    state.observed_at = now
    if config.serve.memory_checks and (rebuilt or armed):
        state.memory_taken = memory_digest(events, taken)
    return counted


def memory_checked(state: State, feed: Any, now: datetime, serve: ServeSettings) -> str:
    """Judge a 5-minute check's feed and return its ``seen_in``.

    The check proves the memory whole at ``now`` (``state.checked_at = now``) only when the
    memory has a ``memory_since``, the feed holds exactly what the memory last took in
    (``state.memory_taken``), the feed is at most ``alerts_max_age_minutes`` old, and the later
    of the last read and the last check is at most ``memory_gap_minutes`` before ``now``. It
    changes no other field: a check never takes the feed into the memory."""
    seen = seen_in(feed)
    fresh = feed.updated is not None and now - feed.updated <= timedelta(
        minutes=serve.alerts_max_age_minutes
    )
    last = max((t for t in (state.observed_at, state.checked_at) if t is not None), default=None)
    if (
        state.memory_since is not None
        and seen == state.memory_taken
        and fresh
        and last is not None
        and timedelta(0) <= now - last <= timedelta(minutes=serve.memory_gap_minutes)
    ):
        state.checked_at = now
    return seen


def seen_in(feed: Any) -> str:
    """The ``memory_digest`` of a feed's live events and take-backs; ``""``, which no digest
    equals, when that raises."""
    try:
        return memory_digest(live_events(feed), withdrawn(feed.alerts))
    except Exception:
        return ""


def chain_after(state: State, *seen: str | None) -> None:
    """A read that saw what the memory has not taken breaks the chain: both of the checks' keys
    go, and no check proves until a pass rebuilds the memory from the history. ``None``: no
    read."""
    if any(one is not None and one != state.memory_taken for one in seen):
        state.memory_taken = None
        state.checked_at = None


def keep_break(run: Pass, seen: str | None) -> None:
    """Save a copy of the state with the chain broken when a read saw what the memory has not
    taken, before the pass that may take it in: a run that dies first hands on no chain."""
    state = run.state
    if run._save is None or seen is None or seen == state.memory_taken:
        return
    if state.memory_taken is None and state.checked_at is None:
        return
    try:
        run._save(replace(state, memory_taken=None, checked_at=None))
    except OSError as error:
        _warn(f"the state did not save: {error}")


PRODUCTS_RETRY: Final = timedelta(minutes=30)
"""After the record step's product log rebuild fails, how long before it tries again (the
passes between record nothing; the next sample hour's grace is 15 minutes)."""


def remember_products(
    run: Pass, feed: Any, now: datetime, reach: datetime, *, back_off: bool = False
) -> ProductLog:
    """Take the feed into the outlook's product log (S7-F) and return it. As :func:`remember`:
    the log is whole since ``state.products_since`` while the feed was read at least every
    ``memory_gap_minutes``, and rebuilt from the NWS alert history when it does not reach back
    to ``reach``: the classes' products and the heads-ups' (:attr:`Pass.product_history`), so
    a watch whose current product came after a sample hour still stood at it.

    ``back_off`` (the record step): a rebuild that fails is not tried again for
    :data:`PRODUCTS_RETRY`, so a history that is down cannot hold back pass after pass.

    Raises:
        DarkError: it must be rebuilt and cannot be (``alert_memory``), or a failed rebuild is
            backing off.
    """
    config = run.config
    state = run.state
    log = ProductLog.from_json(config.weather.memory_hours, state.products)
    gap = timedelta(minutes=config.serve.memory_gap_minutes)
    if state.products_observed is None or now - state.products_observed > gap:
        state.products_since = None
    if state.products_since is None or state.products_since > reach:
        if run.history is None and run.product_history is None:
            raise DarkError(Dark.MEMORY, "the product log has a gap and no history to fill it")
        retry = run._products_retry
        if back_off and retry is not None and now < retry:
            raise DarkError(
                Dark.MEMORY,
                f"the product log's history read failed; no new try before {retry:%H:%MZ}",
            )
        lead = timedelta(hours=config.serve.history_lead_hours)
        try:
            products = (
                run.product_history(reach - lead, now)
                if run.product_history is not None
                else run.alert_history(reach - lead, now)
            )
        except DarkError:
            if back_off:
                run._products_retry = now + PRODUCTS_RETRY
            raise
        run._products_retry = None
        log.take(products, now)
        state.products_since = reach
    log.take(feed.alerts, now)
    state.products = log.as_json()
    state.products_observed = now
    return log


@dataclass(slots=True)
class _Made:
    """A pass's file and what the outlook's record reads of it."""

    made: PredictionsFile
    data: bytes
    packed: int
    after: dict[date, frozenset[int]]
    log: ProductLog | None = None
    chances: Chances | None = None
    said: SaidOpen = NOTHING_SAID
    """The units that said school is on at the pass (their chance shows the floor)."""
    chart_after: Callable[[str | None], None] | None = None
    """``serve.chart: shadow``: the chart's in-memory build and report, run after publishing,
    with the fault the pass injects (:func:`snowlight.predict.chart_evidence.fault_for`)."""
    forecasts: Forecasts = NO_FORECASTS
    """The forecast the adjustment read for the file (the frozen record's inputs)."""
    noted: dict[tuple[int, date], Noted] = field(default_factory=dict)
    """The class order cap and terms of each adjusted district-day (the frozen record's)."""
    adjusted: bool = False
    """Whether the file applied the forecast adjustment: adjusting, the reasons' terms off, no
    outlook, at a fit with reasons (the frozen record's inputs)."""
    bare: BareDays = field(default_factory=BareDays)
    """The file's days without the districts' own parts (the frozen record's inputs)."""
    maker: str = "model"
    """What made the file's chances: ``model`` or ``outlook`` (the frozen record's)."""
    uploaded: bool = False
    """Whether this pass uploaded the file (the frozen record reads the host otherwise)."""
    trial_plan: trial_serve.Plan | None = None
    """The trial's plan the file was made with (served or dry; ``None``: none)."""
    trial_out: list[tuple[int, int, int]] = field(default_factory=list)
    """Each active district's (k, A, C) of the published build (T-N4)."""
    trial_a: dict[tuple[int, date], ServedForecast] = field(default_factory=dict)
    """Stage 3: A's own day of each cell of the published build that took the trial's step, as
    the pass made it before the step (empty while switch.json says A): the readers of A of this
    file take A from here."""
    trial_reads: TrialReads | None = None
    """The A that C reads on every alert district-day of the published build (``None``: not
    made)."""
    cold: ColdBefore = NO_COLD
    """What came before each extreme cold warning day of the file and how cold its morning is
    forecast to feel (the frozen record's)."""
    mornings: Mornings = NO_MORNINGS
    """The very cold mornings of its days (:func:`_cold_mornings`)."""
    trial_record: bytes | None = None
    """The beside record (``predictions/trial-pass.json``), for a file the pairs job can pair."""
    trial_after: Callable[[], None] | None = None
    """The dry build (``serving.dry_build``), run after publishing and the frozen record."""


def one_pass(run: Pass, *, grid: bool = True) -> int:
    """One serving pass: 0 published or unchanged, 3 dark. ``grid``: a pass on the grid (the
    heartbeat uploads an unchanged file only then, see :func:`~snowlight.predict.publish.due`).

    After it, published or dark, the live view (:func:`live_view`) takes the shipped morning
    record's proofs: after the file is out, so its reads never hold a file back, and nothing
    served or frozen reads them.

    The alerts it was made from count as handled (``state.alerts_digest``) only when it
    published or found nothing to change: a dark pass leaves them, so the loop tries again.

    With ``PREDICT_OUTLOOK`` on, the file is the outlook's (:func:`_outlook_file`); shadow or
    on, a pass that published (or found nothing to change) then takes the outlook's private
    record (:func:`_outlook_after`), which can never change the file or darken the pass.

    The moment between the serving part and the live view is kept (``run._served_at``), so
    the loop can print the two times apart.
    """
    with trial_guard.collecting():
        try:
            code = _serve_pass(run, grid=grid)
        finally:  # a pass that raises still latches and says what A's readers took (S3)
            _trial_faults(run)
    run._served_at = run.now()
    live_view(run)
    return code


def live_view(run: Pass) -> dict[str, Any] | None:
    """The pass's live view (:meth:`snowlight.predict.live_reads.LiveReads.step`), shadow
    only: its proofs reach no served value and no frozen key. It never raises."""
    if run.live_reads is None:
        return None
    try:
        built = run._built
        content = learn.content_key(built[1].directory) if built is not None else None
        return run.live_reads.step(run.now(), content)
    except Exception as error:  # the view never touches a pass
        _warn(f"predict: live reads: {type(error).__name__}")
        return None


def _serve_pass(run: Pass, *, grid: bool) -> int:  # noqa: PLR0915 - the pass's steps, in order
    config = run.config
    now = run.now()
    weather = config.weather
    window = Window(weather.window_from, weather.window_until, weather.snapshot_hour)
    try:
        feed, _changed = run.alerts()
        if config.serve.memory_checks:
            run._feed_seen = seen_in(feed)
            if run._check_seen in (None, run.state.memory_taken):  # else its check kept it
                keep_break(run, run._feed_seen)
        check_alert_age(feed.updated, now, config.serve)
        directory = run.directory()
        model = run.serve_model(directory)
        check_coverage(model.coverage, config.serve)
        events = live_events(feed)
        check_collapse(winter_count(events), run.state, config.serve)
        days = pass_days(now, config)
        _trial_start(run, model, days, now, winter_count(events))
        reach = memory_reach(days, model.time_zone, window)
        counted = remember(run, feed, events, now, reach)
        classes, private_classes, whole_zones, said_heights = _classes(
            run, model, directory, counted, days, now, window
        )
        known = PredictKept.of(run.state.evidence)
        content = learn.content_key(directory)
        run.state.snapshots = record_snapshots(
            run.state.snapshots,
            content=content,
            zones=model.time_zone,
            classes=whole_zones,
            days=days,
            now=now,
            window=window,
            kept=known,
        )
        run.state.days_off = days_off.record_days_off(
            run.state.days_off,
            content=content,
            zones=model.time_zone,
            classes=whole_zones,
            days=days,
            now=now,
            window=window,
        )
        _days_off_note(run, model)
        run.state.tables = pending_tables(
            run.state.tables,
            run.state.snapshots,
            content=content,
            district_ids=directory.district_ids,
            kept=known,
        )
        if run.outlook_mode is OutlookMode.ON:
            if run.outlook_budget is not None:
                run.outlook_budget.start()  # once per pass: the record step goes on with it
            log = remember_products(run, feed, now, reach)
            built = _outlook_file(run, directory, counted, days, now, window, log, feed)
        else:
            built = _pass_file(
                run, model, days, now, classes, private_classes, events=counted, feed=feed
            )
        checked(built.data)
    except DarkError as error:
        run._newer_code = isinstance(error, host_files.Refused) or error.reason is Dark.INVALID
        _err(f"predict: dark ({error})")
        return EXIT_DARK
    except ServeError as error:
        _err(f"predict: dark ({type(error).__name__}: {error})")
        return EXIT_DARK
    code = _publish_pass(
        run, built, model, directory, events, days, now, grid=grid, said_heights=said_heights
    )
    if built.chart_after is not None:
        try:
            setting, minutes = config.serve.chart_fault, config.serve.grid_minutes
            done = run.state.chart_shadow
            built.chart_after(chart_evidence.fault_for(setting, now, minutes, grid=grid, done=done))
        except Exception as error:  # the shadow chart never touches the pass
            _warn(f"predict: chart (shadow): withheld, invalid ({type(error).__name__})")
    if code == 0 and run.frozen is not None:
        _record_frozen(run, built, model, directory, classes, counted, feed, window)
    if code == 0 and run.outlook_mode is not OutlookMode.OFF:
        _outlook_after(run, model, directory, classes, days, now, window, feed, built)
    _trial_after(run, built, published=code == 0)
    return code


def _trial_start(
    run: Pass,
    model: ServeModel,
    days: tuple[date, date],
    now: datetime,
    alerts: int,
) -> None:
    """Start the trial's reads for this pass (T0), right after the pass read its directory and
    built its model (S1): the worker is handed the serving model's own directory, immutable,
    with its content key, and never reads one of its own. The file is made on that directory's
    indexes, and the model is kept by the directory's stamp, so a directory republished with the
    same stamp and other content still makes the file on the model's (stage 3, B1): the read,
    C and the held set index the same edition as the file. Never raises."""
    trial_run = run.trial
    if trial_run is None:
        return

    def start() -> None:
        trial_run.start(_pass_directory(trial_run, model.directory, model), days, now, alerts)

    trial_run.guarded("start", start, None)


def _pass_directory(
    trial_run: trial_serve.TrialRun, directory: DeployedDirectory, model: ServeModel
) -> trial_read.PassDirectory:
    """The directory as the trial's worker reads it, built once per directory content: each
    school's point, district, kind and the time zone the file gives it (its district's, a
    private school's own: the job's ``served.school_zones``)."""
    content = learn.content_key(directory)
    held = trial_run.directory
    if held is not None and held.content == content:
        return held
    from snowlight.predict.zips import school_arrays  # noqa: PLC0415

    arrays = school_arrays(directory.points)
    zone: list[str | None] = [
        model.time_zone[k] if 0 <= k < len(model.time_zone) else None
        for k in arrays.district.tolist()
    ]
    if model.private is not None:
        for position, own in zip(
            model.private.positions.tolist(), model.private.time_zone, strict=True
        ):
            if 0 <= position < len(zone):
                zone[position] = own
    found = trial_read.pass_directory(
        content,
        directory.district_ids,
        arrays.lat,
        arrays.lon,
        arrays.district,
        arrays.kind,
        zone,
    )
    trial_run.directory = found
    return found


def _trial_faults(run: Pass) -> None:
    """The faults A's own readers of the trial's step took so far this pass (:mod:`snowlight.
    predict.trial_guard`, each read as the file is): each latches the trial off for the run and
    is said once. With no trial on the run, each is said. Never raises."""
    for said in trial_guard.taken():
        if run.trial is not None:
            run.trial.fault(said)
        else:
            _warn(f"predict: trial: {said}; read as A with no trial step")


def _trial_after(run: Pass, built: _Made, *, published: bool = True) -> None:
    """After publishing, the frozen record and the outlook's (S3): the faults A's readers took,
    the dry build (only after a pass that published, as the frozen record), then the pass's
    trial health in the state. Never raises."""
    _trial_faults(run)
    trial_run = run.trial
    if trial_run is None:
        return
    if built.trial_after is not None and published:
        trial_run.guarded("the dry build", built.trial_after, None)
    if published:
        # The days the forecast moved in the A that C reads, for a pass whose read fails.
        run.state.trial_reads = trial_run.guarded(
            "the A that C reads, kept",
            lambda: trial_serve.kept_state(built.trial_reads, built.made.directory),
            {},
        )
    if trial_run.health:
        run.state.trial_health = dict(trial_run.health)


def _record_frozen(  # noqa: PLR0913, PLR0917 - the pass, what it served and made it from
    run: Pass,
    built: _Made,
    model: ServeModel,
    directory: DeployedDirectory,
    classes: npt.NDArray[np.int64],
    counted: Sequence[LiveEvent],
    feed: Any,
    window: Window,
) -> None:
    """Freeze what the pass served (:mod:`snowlight.predict.frozen`), one line per freeze
    written, then refresh the shadow arms (:meth:`lines.Shadow.refresh`: take-up and the
    nightly fit), so no freeze waits on them. It never touches the pass or its file: any
    failure is one warning."""
    if run.frozen is None:
        return
    try:
        ugcs = run.ugc_index(directory)
        heights = run.school_heights(directory)
        # A's own day of each stepped cell (stage 3); a pass with no trial code holds none.
        kept = getattr(built, "trial_a", None) or {}
        margin = run.config.serve.elevation_margin_feet
        inputs = frozen.PassInputs(
            made=built.made,
            model=model,
            classes=classes,
            after=built.after,
            forecasts=built.forecasts,
            noted=built.noted,
            events=counted,
            watches=live_heads_ups(feed),
            reach=lambda event: reached_by(event, ugcs, heights, margin)[0],
            reach_all=lambda event: ugcs.reached(event.ugcs),
            window=window,
            shown=lambda: _shown(run, built),
            run_id=os.environ.get("GITHUB_RUN_ID") or None,
            code_sha=os.environ.get("GITHUB_SHA") or None,
            live_score_sha256=live_score_sha256(run.config),
            adjusted=built.adjusted,
            maker=built.maker,
            shadows=frozen_shadows(run.config, run.switch),
            heads=frozen_heads(run.config, run.switch),
            es=run.es,
            trial=trial_guard.total(
                "the frozen header's trial", "C unread" if kept else None, _trial_frozen, built
            ),
            trial_a=kept,
            cold=built.cold,
            bare=built.bare,
            mornings=built.mornings.districts,
        )
        started = time.monotonic()
        taken = frozen.record(inputs, run.frozen)
        for line in frozen.said(taken):
            _out(line)
        if any(item.zones for item in taken):
            _out(f"predict frozen: recorded in {time.monotonic() - started:.2f} s")
    except Exception as error:  # the record never touches the pass
        _warn(f"predict: frozen record: {type(error).__name__}: nothing frozen this pass")
    if isinstance(run.es, lines.Shadow):
        try:  # after the freeze: no frozen day waits on it (this pass's lines: the last fit)
            run.es.refresh(built.made.generated_at, run.anchor)
        except Exception as error:  # refresh never raises; this is its last guard
            _warn(f"predict lines: the nightly step: {type(error).__name__}: the last fit kept")


def _trial_frozen(built: _Made) -> str | None:
    """The frozen header's ``trial``: ``C`` with its regime where the file served C on any
    district; ``None`` otherwise (every pass before a switch: the record is as it was)."""
    plan = getattr(built, "trial_plan", None)  # a pass with no trial code holds none
    out = getattr(built, "trial_out", ())
    if plan is None or not plan.served:
        return None
    if not any(a != c and not plan.held_at(k) for k, a, c in out):
        return None  # stage 3: every district C moved is held at A, so no day has a step
    return f"C {plan.regime}"


_SHADOWS: list[tuple[PredictConfig, live_switch.Served, tuple[frozen.Shadow, ...]]] = []
"""The last run's shadows, made once per config and served arms (each settings parse is
cheap, but a pass need not repeat it)."""


def frozen_shadows(
    config: PredictConfig, switch: live_switch.Served | None
) -> tuple[frozen.Shadow, ...]:
    """The shadow of each live switch term whose code freezes one
    (:attr:`live_switch.Term.shadow`): its arm served and both arms' settings, for the frozen
    record (predict-next TIMING-AUTO); none with no switch read. A term with no shadow freezes
    no variant."""
    if switch is None:
        return ()
    for known, served, found in _SHADOWS:
        if known is config and served is switch:
            return found
    made: list[frozen.Shadow] = []
    for name, rule in live_switch.rules(config).items():
        term = live_switch.TERMS.get(name)
        if name not in switch.keys or term is None or term.shadow is None:
            continue
        if rule.frozen_key is None:
            continue
        made.append(
            frozen.Shadow(
                name=name,
                key=rule.frozen_key,
                freeze=rule.freeze,
                classes=frozenset(rule.classes),
                arm=switch.arms.get(name, rule.default),
                settings=term.shadow(config, rule),
            )
        )
    _SHADOWS[:] = [(config, switch, tuple(made))]
    return tuple(made)


def frozen_heads(
    config: PredictConfig, switch: live_switch.Served | None
) -> tuple[frozen.Head, ...]:
    """Every live switch term's arm served and key, for each frozen header's ``switch``; none
    with no switch read."""
    if switch is None:
        return ()
    return tuple(
        frozen.Head(
            name=name,
            arm=switch.arms.get(name, rule.default),
            sha256=switch.keys[name].term_sha256,
            model_sha256=switch.keys[name].model_sha256,
        )
        for name, rule in live_switch.rules(config).items()
        if name in switch.keys
    )


def _shown(run: Pass, built: _Made) -> str | None:
    """Why the pass's file is not the public one now (:data:`snowlight.predict.frozen.
    ROW_KEYS`, ``why``), or ``None`` where it is: a pass that uploaded it is; one that found
    it unchanged reads the public file back, since ``predict blank`` may have put a file with
    no districts there since (or a release left that one up until the next upload)."""
    key = run.mode.key
    if run.mode is not Mode.ON or key is None or run.host is None:
        return "not_public"
    if built.uploaded:
        return None
    try:
        found = run.host.read(key)
        if found is None or content_digest(found) != content_digest(built.data):
            return "not_shown"
    except Exception:  # a read that fails: what the public saw is not known
        return "unconfirmed"
    return None


def _publish_pass(  # noqa: PLR0913, PLR0917 - the pass, its file and what its lines say
    run: Pass,
    built: _Made,
    model: ServeModel,
    directory: DeployedDirectory,
    events: list[LiveEvent],
    days: tuple[date, date],
    now: datetime,
    *,
    grid: bool,
    said_heights: str | None,
) -> int:
    """Upload the pass's file when due (see :func:`one_pass`): 0 published or unchanged, 3
    dark."""
    config = run.config
    made, data, packed = built.made, built.data, built.packed
    if run.write is not None:
        write_bytes_atomic(run.write, data)
    digest = content_digest(data)
    lit = sum(1 for d in range(len(days)) if is_school_day(days[d]))
    _out(
        f"predict: {len(made.districts):,} districts, {len(made.schools):,} private schools, "
        f"{len(days)} days ({lit} school days), {winter_count(events)} winter alerts, "
        f"{len(data):,} bytes ({packed:,} gzip)"
    )
    _say_left_out(model)
    if said_heights is not None:
        _out(said_heights)
    key = run.mode.key
    handled = alerts_digest(events)
    if key is None or run.host is None:
        _out("predict: publishing is off")
        run.state.alerts_digest = handled
        return 0
    if not due(run.state, digest, now, config.serve, grid=grid):
        _out("predict: unchanged, heartbeat not due")
        run.state.alerts_digest = handled
        _after_publish(run, made, directory, now)
        return 0
    try:
        standing = _standing_extra(run, key, made)
        habits = _habits_extra(run, key, made)
        extra = {
            **(_shadow_summary(run, key, now) or {}),
            **_stamp(key, data),
            **standing,
            **habits,
            **_trial_extra(run, built, key),
        }
        parts = _parts(key, data, directory.district_ids, directory.school_ids)
        if not upload(run.host, key, data, extra=extra, parts=parts):
            _warn("predict: the host did not take the parts: this file went up without them")
    except (DarkError, PublishError) as error:
        _err(f"predict: dark ({error})")
        return EXIT_DARK
    run.state.digest = digest
    run.state.uploaded_at = now
    run.state.alerts_digest = handled
    if run.state.cold_mornings:
        run.state.cold_mornings["file"] = made.generated_at.isoformat()
    _sent_standing(run, made, standing)
    if habits:
        run.habits_sent = made.habits
    built.uploaded = True
    _trial_published(run, built)
    _out(f"predict: uploaded {key}")
    _after_publish(run, made, directory, now)
    return 0


def _trial_extra(run: Pass, built: _Made, key: str) -> dict[str, bytes]:
    """The beside record (``predictions/trial-pass.json``) in the same commit as the file, for a
    file the pairs job can pair; it never changes the file, its digest or when it goes up."""
    trial_run, record = run.trial, built.trial_record
    if trial_run is None or record is None:
        return {}
    return trial_run.guarded(
        "the record's upload", lambda: {trial_serve.record_key(key): record}, {}
    )


def _trial_published(run: Pass, built: _Made) -> None:
    """After an upload: the file's regime and sizes, for the next pass (its previous chances
    and the size projection)."""
    trial_run = run.trial
    if trial_run is None:
        return
    plan = built.trial_plan
    regime = plan.regime if plan is not None and plan.served else "A"

    def keep() -> None:
        trial_run.last = TrialLast(built.made.generated_at, regime)
        # Less the words of the alerts that are over or start late and of the watches, which give
        # way first (_sized): they never cost C.
        # So does how cold it feels at 7 AM, whose gzip size is left out too: no school's closing
        # moves the trial.
        plain, packed = built.data, built.packed
        if FEELS.search(plain):
            plain = FEELS.sub(b"", plain)
            packed = len(gzip.compress(plain, mtime=0))
        over = len(ALERT_OVER) * plain.count(ALERT_OVER)
        named = sum(len(said) for part in (ALERT_FROM, WATCH) for said in part.findall(plain))
        trial_run.sizes = (len(plain) - over - named, packed)

    trial_run.guarded("the regime", keep, None)


def _standing(run: Pass, model: ServeModel, now: datetime) -> str | None:
    """The stamp of the model's standing file, its guard passed (checked once per model), or
    ``None``: no file then names one, and every panel keeps today's why. Any failure here is
    that, and one warning: the steps never touch the pass or its chances."""
    key = id(model)
    if key not in run.standing_checked:
        run.standing_checked = {key: None}
        try:
            run.standing_checked[key] = _checked_standing(run, model, now)
        except Exception as error:  # the steps only: never the pass
            _warn(f"predict: standing: none this model ({type(error).__name__})")
    found = run.standing_checked.get(key)
    return None if found is None else found[0]


def _checked_standing(run: Pass, model: ServeModel, now: datetime) -> tuple[str, bytes] | None:
    """The model's standing file (stamp and bytes, ``generated_at`` now) if its guard passes;
    else ``None``, with the pass's log saying why."""
    built, anchor = model.steps, model.anchor
    if model.steps_error is not None:
        _warn(f"predict: standing: not built ({model.steps_error})")
    if built is None or anchor is None:
        return None
    serve_settings = run.config.serve
    settings = model.artifact.settings
    problems = standing_guard(
        built,
        anchor.settings.beta,
        anchor.settings.offset,
        Grid(settings.floor, settings.ceiling),
        serve_settings.standing_budget_raw_bytes,
        serve_settings.standing_budget_gzip_bytes,
    )
    if problems:
        _warn(f"predict: standing: refused ({'; '.join(problems[:3])})")
        return None
    found = built.file.model_copy(
        update={"generated_at": now.astimezone(UTC).replace(microsecond=0)}
    )
    data = found.to_json_bytes()
    _out(f"predict: standing {found.stamp}, {len(data):,} bytes")
    return found.stamp, data


def _standing_extra(run: Pass, key: str, made: PredictionsFile) -> dict[str, bytes]:
    """The standing file the pass's file names, to go up in the same commit where this
    process has not put it up yet and the host does not hold it (a stamp is its contents, so
    a file at its path is this one: a process start uploads nothing again). Where the host
    cannot be read, it goes up."""
    stamp = made.standing
    if stamp is None or stamp == run.standing_sent:
        return {}
    for found in run.standing_checked.values():
        if found is not None and found[0] == stamp:
            path = beside(key, standing_path(stamp).removeprefix("predictions/"))
            if _held_by_host(run, path):
                run.standing_sent = stamp
                _out(f"predict: standing {stamp} already up")
                return {}
            return {path: found[1]}
    return {}


def _sent_standing(run: Pass, made: PredictionsFile, standing: Mapping[str, bytes]) -> None:
    """After an upload: the stamp is this process's sent one only where its file went up with
    it (``standing``) or before it; a file naming a stamp whose bytes were not in hand says so
    (its panels keep today's why until a file goes up)."""
    if standing:
        run.standing_sent = made.standing
    elif made.standing is not None and made.standing != run.standing_sent:
        _warn(f"predict: standing: {made.standing} named but its file is not in hand")


def _habits(run: Pass, model: ServeModel, now: datetime) -> str | None:
    """The stamp of the habit files (``serve.habits``, :mod:`snowlight.predict.habit_files`),
    made once per model, or ``None``: the file then names none and no page says how easily a
    school closes. A failure here is one warning; it touches neither the pass nor its chances."""
    if not run.config.serve.habits:
        return None
    key = id(model)
    if key not in run.habits_made:
        run.habits_made = {key: None}
        try:
            made = habit_files.build(
                run.config.own_part,
                model.directory.district_ids,
                now.astimezone(UTC).date(),
                own_part.FOLDER,
            )
        except own_part.OwnPartError as error:
            _warn(f"predict: habits: none this model ({error})")
        except Exception as error:  # the habit files only: never the pass
            _warn(f"predict: habits: none this model ({type(error).__name__})")
        else:
            run.habits_made[key] = made
            if made is None:
                _out("predict: habits: nothing to say")
            else:
                size = sum(len(data) for data in made.files.values())
                _out(f"predict: habits {made.stamp}, {made.rows} rows, {size:,} bytes")
    found = run.habits_made.get(key)
    return None if found is None else found.stamp


def _habits_extra(run: Pass, key: str, made: PredictionsFile) -> dict[str, bytes]:
    """The habit files the pass's file names, all of them, to go up in the same commit where
    this process has not put them up yet and the host's are of another stamp. Where the host
    cannot be read, they go up."""
    stamp = made.habits
    if stamp is None or stamp == run.habits_sent or run.host is None:
        return {}
    host = run.host
    found = next((one for one in run.habits_made.values() if one and one.stamp == stamp), None)
    if found is None:
        _warn(f"predict: habits: {stamp} named but its files are not in hand")
        return {}
    try:
        up = habit_files.stamp_on(lambda name: host.read(beside(key, name)))
    except PublishError:
        up = None
    if up == stamp:
        run.habits_sent = stamp
        _out(f"predict: habits {stamp} already up")
        return {}
    return {beside(key, name): data for name, data in found.files.items()}


def _held_by_host(run: Pass, path: str) -> bool:
    """Whether the host holds ``path`` (False where it cannot say)."""
    if run.host is None:
        return False
    try:
        return run.host.read(path) is not None
    except Exception:
        return False


def _stamp(key: str, data: bytes) -> dict[str, bytes]:
    """The stamp to go up beside the file in the same commit (``predictions/stamp.json``: the
    file's own ``generated_at`` and its count of districts, which only the status page reads);
    nothing, and one warning, on any failure here (it never touches the pass or its file)."""
    try:
        return {beside(key, STAMP_NAME): stamp_file(data)}
    except Exception as error:  # the stamp only: never the pass
        _warn(f"predict: no stamp this pass ({type(error).__name__})")
        return {}


def _parts(
    key: str, data: bytes, district_ids: Sequence[str], school_ids: Sequence[str] | None
) -> dict[str, bytes]:
    """The file's parts to go up in the same commit (``predictions/parts/<k>.json``, which a page
    that opens one school reads in place of the whole file: :mod:`snowlight.predict.parts`), for
    the folder the site reads only. On any failure here one warning and every part gone, so no
    part of an older file stays beside this one; it never touches the pass or its file."""
    if key != Mode.ON.key:
        return {}
    try:
        found = cut(data, district_ids, school_ids)
    except Exception as error:  # the parts only: never the pass
        _warn(f"predict: no parts this pass ({type(error).__name__})")
        found = dict.fromkeys(NAMES, GONE)
    return {beside(key, name): body for name, body in found.items()}


def _shadow_summary(run: Pass, key: str, now: datetime) -> dict[str, bytes] | None:
    """With ``serve.chart: shadow``, the counts-only summary of its last 48 hours of passes
    (:func:`snowlight.predict.chart_evidence.summary`), to go up beside the file in the same
    commit (``predictions/chart-shadow.json``); None otherwise, or on any failure here (it
    never touches the pass or its file)."""
    serve = run.config.serve
    if serve.chart != "shadow" or not run.state.chart_shadow:
        return None
    try:
        found = chart_evidence.summary(
            run.state.chart_shadow, now, mode=serve.chart, setting=serve.chart_fault
        )
        text = json.dumps(found, sort_keys=True, separators=(",", ":")) + "\n"
        return {beside(key, chart_evidence.NAME): text.encode()}
    except Exception as error:  # the summary only: never the pass
        _warn(f"predict: chart (shadow): no summary this pass ({type(error).__name__})")
        return None


def _outlook_forecasts(
    run: Pass, model: ServeModel, days: tuple[date, ...], now: datetime
) -> Forecasts:
    """The newest forecast run at the pass for the outlook; when it cannot be read, none (every
    district then gets the issued-alerts-only chance, and the pass says so)."""
    if run.outlook_forecast is None:
        return Forecasts(unread={day: dict.fromkeys(set(model.time_zone), "error") for day in days})
    # Only the days still before 5 AM somewhere: from then on the outlook is the identity.
    zones = sorted(set(model.time_zone))
    wanted = tuple(day for day in days if any(slot_at(day, zone, now) > 0 for zone in zones))
    if not wanted:
        return Forecasts()
    try:
        found = run.outlook_forecast(model, wanted, now, None, None, None)
    except (OSError, ValueError, ndfd.NdfdError) as error:
        _warn(f"outlook: forecast {type(error).__name__}: the issued-alerts-only chance this pass")
        return Forecasts(unread={day: dict.fromkeys(set(model.time_zone), "error") for day in days})
    for problem in found.problems[:3]:
        _warn(f"outlook: forecast: {problem}")
    return found


def _outlook_chances(  # noqa: PLR0913, PLR0917 - the pass, the outlook, the days, the day-after
    run: Pass,
    serve: OutlookServe,
    directory: DeployedDirectory,
    log: ProductLog,
    days: tuple[date, ...],
    now: datetime,
    window: Window,
    after: dict[date, frozenset[int]],
) -> tuple[Chances, datetime | None]:
    """The outlook's chances at the pass (:func:`~snowlight.predict.outlook_serve.
    outlook_chances`) and the forecast run its lines read (``forecast_at``): a line whose
    district read another run gives way to the identity, so every line is of that run."""
    config = run.config
    model = serve.rates
    c0, heads = district_states(
        model,
        log.events_at(now),
        run.ugc_index(directory),
        days,
        now,
        window,
        config.weather.covered_share,
        run.school_heights(directory),
        config.serve.elevation_margin_feet,
    )
    forecasts = _outlook_forecasts(run, model, days, now)
    inputs = inputs_of(
        model, c0, heads, after_rows(after, days, len(model.time_zone)), days, forecasts, now
    )
    settings = model.artifact.settings
    chances = outlook_chances(serve, inputs, floor=settings.floor, ceiling=settings.ceiling)
    runs = {
        found.run_time
        for (i, d) in chances.lines
        if (found := forecasts.get(days[d], i)) is not None and found.run_time is not None
    }
    at = max(runs) if runs else None
    for i, d in list(chances.lines):
        found = forecasts.get(days[d], i)
        if found is None or found.run_time != at:
            del chances.lines[(i, d)]
            chances.p[i, d], chances.delay[i, d] = chances.base[i, d], chances.base_delay[i, d]
            chances.applied[i, d] = False
    return chances, at if chances.lines else None


def _outlook_file(  # noqa: PLR0913, PLR0917 - the pass, the directory, the alerts and the days
    run: Pass,
    directory: DeployedDirectory,
    counted: list[LiveEvent],
    days: tuple[date, date],
    now: datetime,
    window: Window,
    log: ProductLog,
    feed: Any,
) -> _Made:
    """The file of a pass with the outlook on: every chance from the v3 rates, the class as
    issued under rule D2, and the outlook's line where it moves the chance (spec-f s. 7);
    private schools keep their base alone. The reasons' terms of piece 3 are not used (they
    were fit over the v2 rates). Its reads use the time :func:`one_pass` started."""
    serve = run.outlook_serve(directory)
    model = serve.rates
    config = run.config
    share = config.weather.covered_share
    classes, _heads = district_states(
        model,
        log.events_at(now),
        run.ugc_index(directory),
        days,
        now,
        window,
        share,
        run.school_heights(directory),
        config.serve.elevation_margin_feet,
    )
    _found, private_classes = unit_classes(
        model,
        counted,
        run.ugc_index(directory),
        days,
        now,
        window,
        share,
        run.school_heights(directory),
        config.serve.elevation_margin_feet,
    )
    holder: dict[str, Chances] = {}

    def outlook(after: dict[date, frozenset[int]]) -> tuple[Chances, datetime | None]:
        chances, at = _outlook_chances(run, serve, directory, log, days, now, window, after)
        holder["chances"] = chances
        if chances.stale and config.serve.forecast_stale == "dark":
            raise DarkError(
                Dark.FORECAST, f"{chances.stale:,} district-days have no forecast run under 3 hours"
            )
        line = stale_line(chances)
        if line is not None:
            _out(f"predict: {line}")
        return chances, at

    built = _pass_file(
        run, model, days, now, classes, private_classes, outlook=outlook, events=counted, feed=feed
    )
    built.log = log
    built.chances = holder.get("chances")
    return built


def _outlook_after(  # noqa: PLR0913, PLR0917 - the pass, its models, alerts, days and file
    run: Pass,
    model: ServeModel,
    directory: DeployedDirectory,
    classes: npt.NDArray[np.int64],
    days: tuple[date, date],
    now: datetime,
    window: Window,
    feed: Any,
    built: _Made,
) -> None:
    """Take the outlook's private record after a pass (:mod:`snowlight.predict.outlook_record`):
    with the outlook shadow, the chance it would show beside the file's; on, the file's beside
    the v2 rates' (``classes``: the v2 path's). Any error is warned and records nothing: the
    pass and its file stand as they are."""
    mode = run.outlook_mode.value
    if run.outlook_budget is not None and run.outlook_mode is OutlookMode.SHADOW:
        run.outlook_budget.start()  # on started it in the pass, before its product log
    try:
        serve = run.outlook_serve(directory)
        log = built.log
        if log is None:
            reach = memory_reach(days, model.time_zone, window)
            log = remember_products(run, feed, now, reach, back_off=True)
        count = len(directory.district_ids)
        chances = built.chances
        if chances is None:
            chances, _at = _outlook_chances(
                run, serve, directory, log, days, now, window, built.after
            )
        # Both chances as a district's page shows them: the floor where it said school is on.
        chances = replace(chances, p=as_shown(chances.p, built.said, days))
        if run.outlook_mode is OutlookMode.ON:
            v2 = as_shown_percent(_v2_percent(model, classes, built.after, days), built.said, days)

            def published(d: int) -> npt.NDArray[np.int64]:
                return v2[:, d]

        else:

            def published(d: int) -> npt.NDArray[np.int64]:
                return published_percent(built.made, count, d, built.trial_a)

        if run.outlook_forecast is None:
            raise ServeError("no forecast reader for the outlook's samples")
        leaids = tuple(directory.district_ids)
        record, moved = carried(
            run.state.outlook, learn.content_key(directory), leaids, run._record_names
        )
        if moved is not None:
            _out(f"predict ({mode}): {moved}")
        run._record_names = Record(record.content, count, leaids=leaids)
        taken = take_record(
            record,
            serve=serve,
            log=log,
            ugcs=run.ugc_index(directory),
            days=days,
            now=now,
            window=window,
            share=run.config.weather.covered_share,
            read=run.outlook_forecast,
            published=published,
            chances=chances,
        )
        oldest = now.astimezone(UTC).date() - timedelta(days=STATE_DAYS)
        kept = record.kept(oldest)
        kept.leaids = None  # the host's record keeps them; the pass state stays small
        run.state.outlook = kept.as_json()
        run.state.outlook_health = _health(now, chances, built, taken)
        for line in (stale_line(chances) if run.outlook_mode is OutlookMode.SHADOW else None,
                     taken.line()):  # fmt: skip
            if line is not None:
                _out(f"predict ({mode}): {line}")
    except Exception as error:  # the record never touches the pass
        detail = f" ({error})" if isinstance(error, DarkError) else ""  # our own words only
        _warn(f"outlook {mode}: {type(error).__name__}: nothing recorded this pass{detail}")


def _health(now: datetime, chances: Chances, built: _Made, taken: Taken) -> dict[str, object]:
    """The state's note of the last outlook pass (``state.outlook_health``)."""
    return {
        "at": now.astimezone(UTC).isoformat(),
        "stale": chances.stale,
        "unknown": chances.unknown,
        "unsaid": chances.unsaid,
        "no_rate": chances.no_rate,
        "lines": len(chances.lines),
        "samples": taken.samples,
        "skipped": taken.skipped,
        "forecast_at": None
        if built.made.forecast_at is None
        else built.made.forecast_at.isoformat(),
        "forecast_run": None if chances.run_time is None else chances.run_time.isoformat(),
    }


def _v2_percent(
    model: ServeModel,
    classes: npt.NDArray[np.int64],
    after: dict[date, frozenset[int]],
    days: tuple[date, ...],
) -> npt.NDArray[np.int64]:
    """The v2 rates' chance of each district (the base alone), in whole percent, (districts,
    days); 255 on a day that is not a school day."""
    from snowlight.predict.serve import SITUATION_POSITION  # noqa: PLC0415
    from snowlight.predict.situations import Situation, WeatherClass  # noqa: PLC0415

    found = np.full(classes.shape, 255, dtype=np.int64)
    for d, day in enumerate(days):
        if not is_school_day(day):
            continue
        for i in range(classes.shape[0]):
            situation = Situation.of(WeatherClass(int(classes[i, d])), i in after.get(day, ()))
            found[i, d] = round(float(model.p[i, SITUATION_POSITION[situation.key]]) * 100)
    return found


def _classes(  # noqa: PLR0913, PLR0917 - the pass, its model and directory, alerts and days
    run: Pass,
    model: ServeModel,
    directory: DeployedDirectory,
    counted: list[LiveEvent],
    days: tuple[date, date],
    now: datetime,
    window: Window,
) -> tuple[npt.NDArray[np.int64], npt.NDArray[np.int64], npt.NDArray[np.int64], str | None]:
    """Each unit's weather class per day (an alert that names heights reaching only the
    schools within them); the districts' classes with every alert reaching its whole zones,
    for the learning step's snapshots (the history labels count a zone whole, and training
    stays as it is: addendum e, E1 is serve only); and the pass's line on the alerts that
    name heights (``None``: there are none)."""
    ugcs = run.ugc_index(directory)
    heights = run.school_heights(directory)
    margin = run.config.serve.elevation_margin_feet
    share = run.config.weather.covered_share
    classes, private_classes = unit_classes(
        model, counted, ugcs, days, now, window, share, heights, margin
    )
    whole_zones = classes
    if heights is not None and any(event.elevation is not None for event in counted):
        whole_zones = district_classes(model, counted, ugcs, days, now, window, share)
    return (
        classes,
        private_classes,
        whole_zones,
        heights_said(counted, ugcs, heights, margin).line(),
    )


def _after_publish(
    run: Pass, made: PredictionsFile, directory: DeployedDirectory, now: datetime
) -> None:
    """The chance notifications, from the file the site now shows (published, or unchanged
    from the one it shows). Only on the live root; a failure only warns, and never touches
    the pass or its file."""
    if run.notify is None or run.mode is not Mode.ON:
        return
    try:
        _out(run.notify(made, directory, now))
    except Exception as error:
        # The sender's own errors name an HTTP status at most; anything else only its type.
        said = str(error) if type(error).__module__.startswith("snowlight.notify") else ""
        _warn(f"notify: {type(error).__name__} {said}".rstrip() + ": nothing sent this pass")


def _pass_file(  # noqa: PLR0913, PLR0915, PLR0917 - the pass, its model, days and classes
    run: Pass,
    model: ServeModel,
    days: tuple[date, date],
    now: datetime,
    classes: npt.NDArray[np.int64],
    private_classes: npt.NDArray[np.int64] | None,
    *,
    outlook: Callable[[dict[date, frozenset[int]]], tuple[Chances, datetime | None]] | None = None,
    events: Sequence[LiveEvent] = (),
    feed: Any = None,
) -> _Made:
    """The pass's file within the size budget (:func:`fitted`), its bytes and gzip size, and
    the day-after sets it was made with; the host's files it reads (the last file, the day
    timelines, the opens) are read once. ``outlook``: the outlook's chances and its forecast's
    time from the day-after sets (the outlook on: the file carries its lines, and the reasons'
    terms are not used). ``events``: the alerts the pass remembers (a private school's class
    the day before, :func:`_closed_on`, and the districts and private schools a winter alert
    is out for now, :func:`snowlight.predict.serve.alerts_out`, the days whose alert is over,
    :func:`snowlight.predict.serve.alerts_over`, and the alert that starts on a day too late to
    count, :func:`snowlight.predict.serve.alerts_from`, whose start ``run.state.alert_starts``
    holds); ``feed``: the feed the pass read, for the alerts about to run out, which only the days
    whose alert is over read, and for the watches, which only the words of a day with no alert
    class read (:func:`snowlight.predict.serve.watches_on`)."""
    last = _last_file(run)
    timelines: dict[date, DayTimeline | None] = {}
    closed_on = _closed_on(run, model, timelines)
    closed_schools = _closed_on(run, model, timelines, private=True, events=events, now=now)
    closed_alerted = _closed_on(run, model, timelines, alerted=True)
    alert_now = (
        alerts_out(
            model,
            events,
            run.ugc_index(model.directory),
            now,
            run.config.weather.covered_share,
            run.school_heights(model.directory),
            run.config.serve.elevation_margin_feet,
        )
        if events
        else NO_ALERTS_OUT
    )
    over = (
        alerts_over(
            model,
            events,
            run.ugc_index(model.directory),
            days,
            now,
            _window(run),
            run.config.weather.covered_share,
            classes,
            private_classes,
            run.school_heights(model.directory),
            run.config.serve.elevation_margin_feet,
            () if feed is None else running_out(feed.alerts),
        )
        if events
        else NO_ALERTS_OVER
    )
    late = (
        alerts_from(
            model,
            events,
            run.ugc_index(model.directory),
            days,
            now,
            _window(run),
            run.config.weather.covered_share,
            run.school_heights(model.directory),
            run.config.serve.elevation_margin_feet,
            starts_from_json(run.state.alert_starts),
        )
        if events
        else NO_ALERTS_FROM
    )
    watches = (
        NO_WATCHES
        if feed is None
        else watches_on(
            model,
            heads_ups_out(feed),
            run.ugc_index(model.directory),
            days,
            now,
            _window(run),
            run.config.weather.covered_share,
            run.school_heights(model.directory),
            run.config.serve.elevation_margin_feet,
        )
    )
    said = _said_open(run, model, now)
    serve = run.config.serve
    forecasts: Forecasts = NO_FORECASTS
    posted: Neighbors = UNREAD
    after = {day: closed_before(closed_on, day) for day in days}
    storms_off = _storms_off(run, model)
    chances: Chances | None = None
    forecast_at: datetime | None = None
    noted: dict[tuple[int, date], Noted] = {}
    reasons = serve.reasons and outlook is None
    adjust = outlook is None and _adjusting(model)
    fits: dict[int, Fit] = {}
    bares: dict[int, BareDays] = {}
    trial_run = run.trial
    plan = _trial_plan(run, model, now) if outlook is None else None
    current: list[trial_serve.Plan | None] = [plan]
    # The A that C reads (at the class levels it was fitted on), on every pass with a trial: the
    # pairs job needs it for each file it may pair, a plan or none. The outlook on, there is none.
    reading = trial_run is not None and trial_run.setup is not None and outlook is None
    kept_reads = (
        trial_run.guarded(
            "the A that C reads, last",
            lambda: trial_serve.kept_reads(run.state.trial_reads, model.directory.stamp),
            None,
        )
        if trial_run is not None and reading
        else None
    )
    outs: dict[
        int,
        tuple[
            list[tuple[int, int, int]],
            trial_serve.Plan | None,
            dict[tuple[int, date], ServedForecast],
            TrialReads | None,
        ],
    ] = {}
    if outlook is not None:
        chances, forecast_at = outlook(after)
    elif serve.reasons and model.terms.fits:
        forecasts = _forecasts(run, model, days, now)
        posted = _neighbors(run, model, days, now)
    elif adjust:
        forecasts = _forecasts(run, model, days, now)
    highs = _highs(run, model, closed_alerted, days, now)

    cold = _feels(run, model, days, forecasts)
    asked = outlook is not None or adjust or bool(serve.reasons and model.terms.fits)
    read = functools.cache(lambda: forecasts if asked else _forecasts(run, model, days, now))
    cold_before = _cold_before(
        run, model, days, now, classes, private_classes, events, feed, read, timelines
    )
    mornings = _cold_mornings(
        run, model, days, now, classes, events, feed, read, timelines,
        None if last is None else last.generated_at,
    )  # fmt: skip

    def make_with(  # noqa: PLR0913, PLR0917 - the step, the nights, the plan and what it notes
        fit: Fit,
        nights: Nights,
        used: trial_serve.Plan | None,
        noted_here: dict[tuple[int, date], Noted],
        out: list[tuple[int, int, int]],
        kept: dict[tuple[int, date], ServedForecast],
        reads: TrialReads | None,
        bare: BareDays | None = None,
    ) -> PredictionsFile:
        """One build of the file. Where the model at the earlier levels fails on a no-alert day,
        that model is dropped and the whole file made again on the served one alone, with no
        trial (off for the run, and said): as where it did not build, never a dark pass."""

        def build(plan: trial_serve.Plan | None, read_a: TrialReads | None) -> PredictionsFile:
            return forecast_file(
                model,
                classes,
                days,
                now,
                closed_on=closed_on,
                last=last,
                private_classes=private_classes,
                closed_schools=closed_schools,
                said=said,
                fit=fit,
                forecasts=forecasts,
                posted=posted,
                reasons=reasons,
                announces=serve.announces,
                outlook=chances,
                forecast_at=forecast_at,
                nights=nights,
                adjust=adjust and not reasons,
                read_last=run.adjust_reads.get(last.generated_at) if last is not None else None,
                noted=noted_here,
                standing=_standing(run, model, now),
                habits=_habits(run, model, now),
                trial=plan,
                trial_last=trial_run.last if trial_run is not None else None,
                trial_out=out if plan is not None else None,
                trial_a=kept,
                trial_reads=read_a,
                closed_alerted=closed_alerted,
                highs=highs,
                storms_off=storms_off,
                alert_out=alert_now,
                alert_over=over,
                alert_from=late,
                watches=watches,
                cold=cold_before,
                mornings=mornings,
                bare=bare,
            )

        try:
            return build(used, reads)
        except EarlierModelError as error:
            model.drop_earlier(str(error))
            run.earlier_failed(model)
            current[0] = None
            return build(None, None)

    def make(fit: Fit, nights: Nights) -> PredictionsFile:
        out: list[tuple[int, int, int]] = []
        kept: dict[tuple[int, date], ServedForecast] = {}
        used = current[0]
        reads = TrialReads(kept=kept_reads) if reading else None
        bare = BareDays()
        found = _with_feels(make_with(fit, nights, used, noted, out, kept, reads, bare), cold)
        if model.earlier_error is not None:
            used, reads = None, None  # the A that C reads is not known: no trial in this file
        fits[id(found)], bares[id(found)] = fit, bare
        outs[id(found)] = (out, used, kept, reads)
        return found

    def lighter(made: PredictionsFile) -> PredictionsFile | None:
        """The file's next lighter copy, for a budget only that one fits (:func:`_sized`): with no
        day saying how cold it feels at 7 AM, so the file as it was before that was said, then with
        no watch named, then with no late alert named either, then with no alert said to be over
        (``None``: it says none of them). What this pass notes of the one is true of the other."""
        found = without_feels(made)
        if found is made:
            found = without_watch(made)
        if found is made:
            found = without_alert_from(made)
        if found is made:
            found = without_alert_over(made)
        if found is made:
            return None
        fits[id(found)], outs[id(found)] = fits[id(made)], outs[id(made)]
        bares[id(found)] = bares[id(made)]
        return found

    def kept_a(made: PredictionsFile) -> dict[tuple[int, date], ServedForecast]:
        found = outs.get(id(made))
        return {} if found is None else found[2]

    def recorded(made: PredictionsFile) -> dict[str, Any]:
        fit = fits.get(id(made))
        applied = adjust and not reasons and fit is not None and fit.reasons
        return {
            "forecasts": forecasts if applied else NO_FORECASTS,
            "noted": noted,
            "adjusted": applied,
            "maker": "model" if outlook is None else "outlook",
            "bare": bares.get(id(made), BareDays()),
        }

    def trial_of(made: PredictionsFile, built: _Made, nights: Nights) -> _Made:
        built.cold, built.mornings = cold_before, mornings
        out, used, kept, reads = outs.get(id(made), ([], None, {}, None))
        built.trial_plan, built.trial_out, built.trial_a = used, out, kept
        if trial_run is None:
            return built
        if reads is not None and reads.failed is not None:
            trial_run.fault(f"the A that C reads: {reads.failed}")
        elif reads is not None and model.earlier_error is None:
            built.trial_reads = reads
            content = learn.content_key(model.directory)
            built.trial_record = trial_run.guarded(
                "the record", lambda: trial_run.record(made, used, out, content, reads.a), None
            )
        if used is None:
            return built

        def said() -> None:
            trial_run.counted(used, out)
            _out(trial_run.line(used, out, trial_run.clock() - (trial_run.t0() or 0.0)))
            if not used.served and _dry_build_due(trial_run, used):
                # The size's worst case: every district that can take C steps, the held set
                # aside (stage 3: while every state is held, the build would hold no step).
                served = replace(used, served=True, why="", held=frozenset())

                def dry_build() -> None:
                    _trial_dry_build(
                        run, served, make_with, serve, nights, TrialReads(kept=kept_reads)
                    )

                built.trial_after = dry_build

        trial_run.guarded("the trial's line", said, None)
        return built

    if serve.chart == "on":
        stage = _nights(run, model, days, now, classes)
        started = time.monotonic()
        made, data, packed, more = _ladder(run, current, make, serve, stage.nights, last, lighter)
        _adjust_note(made, adjust and not reasons, model, kept_a(made))
        _follow_note(made, adjust and not reasons, model, forecasts)
        _over_note(made)
        _late_note(made)
        _watch_note(made)
        _day_after_note(run, model, made, after, timelines)
        _keep_reads(run, made, forecasts if adjust and not reasons else NO_FORECASTS)
        built_ms = round((time.monotonic() - started) * 1000)
        _chart_report(run, made, stage.nights, stage.withheld + more, stage.read_ms, built_ms, now)
        return trial_of(
            made,
            _Made(made, data, packed, after, chances=chances, said=said, **recorded(made)),
            stage.nights,
        )
    made, data, packed, _none = _ladder(run, current, make, serve, NO_NIGHTS, last, lighter)
    _adjust_note(made, adjust and not reasons, model, kept_a(made))
    _follow_note(made, adjust and not reasons, model, forecasts)
    _over_note(made)
    _late_note(made)
    _watch_note(made)
    _day_after_note(run, model, made, after, timelines)
    _keep_reads(run, made, forecasts if adjust and not reasons else NO_FORECASTS)
    shadow = None
    if serve.chart == "shadow" and run.night is not None:
        published = data

        def shadow(fault: str | None) -> None:
            _shadow_chart(run, model, days, now, classes, make, published, fault, lighter)

    return trial_of(
        made,
        _Made(
            made,
            data,
            packed,
            after,
            chances=chances,
            said=said,
            chart_after=shadow,
            **recorded(made),
        ),
        NO_NIGHTS,
    )


def _trial_plan(run: Pass, model: ServeModel, now: datetime) -> trial_serve.Plan | None:
    """This pass's trial plan (:meth:`snowlight.predict.trial_serve.TrialRun.plan`), or
    ``None``; any failure latches the trial off and serves A (S3). ``None`` too where the model
    at the earlier levels did not build: the A that C reads is not known, so no C is made."""
    trial_run = run.trial
    if trial_run is None or model.earlier_error is not None:
        return None
    publishing = run.mode is Mode.ON and run.host is not None and run.mode.key is not None

    def failing(
        c_mean: npt.NDArray[np.float64],
        a_mean: npt.NDArray[np.float64],
        days: npt.NDArray[np.float64],
    ) -> tuple[str, ...]:
        if model.anchor is None:
            return ("no class anchor",)
        return _adjust_check(model.anchor, c_mean, a_mean, days, 0).failing

    def plan() -> trial_serve.Plan | None:
        rules = None if model.anchor is None else model.anchor.settings.plausibility
        judge = trial_serve.Judge(
            failing=failing,
            bars=None
            if rules is None
            else trial_serve.Bars(
                advisory_mean=rules.advisory_mean,
                advisory_p99=rules.advisory_p99,
                advisory_warning_mean=rules.advisory_warning_mean,
                district_max=rules.district_max,
            ),
            adjusting=_adjusting(model) and not run.config.serve.reasons,
        )
        return trial_run.plan(model, now, publishing, judge, learn.content_key(model.directory))

    return trial_run.guarded("the plan", plan, None)


def _trial_cells(last: PredictionsFile | None, plan: trial_serve.Plan) -> int:
    """The C cells a served plan may change, for the size projection: the alert-class days of
    its day in the last file (its active days then), else every district that can take C."""
    if last is not None and plan.day in last.days:
        d = last.days.index(plan.day)
        return sum(
            1
            for entry in last.districts
            if isinstance(item := entry.days[d], ServedForecast) and trial_serve.alert_day(item)
        )
    return sum(1 for k in range(len(plan.states)) if plan.ok(k))


ALERT_OVER: Final = b'"alert_over":true,'
"""``why.alert_over`` in a file's bytes (its keys are sorted, so the base always follows it)."""
ALERT_FROM: Final = re.compile(rb'"alert_from":\{[^{}]*\},')
"""``why.alert_from`` in a file's bytes (``alert_out`` always follows it)."""
WATCH: Final = re.compile(rb',"watch":\{[^{}]*\}')
"""``why.watch`` in a file's bytes (the last of the why's keys: the base always comes before it)."""

FEELS: Final = re.compile(rb'"feels_7am":-?[0-9]+,')
"""A day's ``feels_7am`` in a file's bytes (its keys are sorted, so another always follows it)."""

type Lighter = Callable[[PredictionsFile], PredictionsFile | None]
"""A made file's own next lighter copy: no day saying how cold it feels at 7 AM, then no watch
named, then no late alert named, then no alert said to be over (``None``: it says none of them)."""


def _ladder(  # noqa: PLR0913, PLR0917 - the pass, its plan, the maker, the settings and nights
    run: Pass,
    current: list[trial_serve.Plan | None],
    make: Callable[[Fit, Nights], PredictionsFile],
    serve: ServeSettings,
    nights: Nights,
    last: PredictionsFile | None,
    lighter: Lighter | None = None,
) -> tuple[PredictionsFile, bytes, int, Withheld]:
    """The pass's file (:func:`fitted`). With C served, it rides only on A's own first step (the
    whole file, with or without nights): that C file over the projection or a budget, or
    failing, makes A's ladder as today, so C never pushes A to a step that drops record days or
    previous chances (DESIGN2 3.6)."""
    plan, trial_run = current[0], run.trial
    if plan is not None and plan.served and trial_run is not None:
        first, carried = next(_fit_steps(nights, keep_records=serve.reasons))

        def project() -> str | None:
            return trial_run.projected(
                _trial_cells(last, plan), serve.budget_raw_bytes, serve.budget_gzip_bytes
            )

        refused: str | None = "the projection failed"
        why = trial_run.guarded("the projection", project, refused)
        if why is None:
            try:
                made, data, carry, failed = _made(make, first, carried)
                sized = _sized(made, data, serve, nights=carry is not NO_NIGHTS, lighter=lighter)
                if sized is None:
                    raise DarkError(Dark.SIZE, "the C file with nights is over its raw cap")
                return *sized, failed
            except (DarkError, TableError):
                why = "the C file is over the size budget"
            except Exception as error:  # the C file never touches A: A's ladder, latched
                trial_run.latch(error, "the C file")
                why = "the C file did not build"
        current[0] = plan.dry(why) if trial_run.latched is None else None
        _out(f"predict: trial: serving A ({why})")
    return fitted(make, serve, nights, lighter=lighter)


def _dry_build_due(trial_run: trial_serve.TrialRun, plan: trial_serve.Plan) -> bool:
    """Once a phase a day, with ``serving.dry_build`` on."""
    serving = trial_run.serving
    return (
        serving is not None
        and serving.dry_build
        and (plan.day, plan.morning) not in trial_run.dry_built
    )


def _trial_dry_build(  # noqa: PLR0913, PLR0917 - the pass, the plan, the maker and its inputs
    run: Pass,
    plan: trial_serve.Plan,
    make_with: Callable[
        [
            Fit,
            Nights,
            trial_serve.Plan | None,
            dict[tuple[int, date], Noted],
            list[tuple[int, int, int]],
            dict[tuple[int, date], ServedForecast],
            TrialReads | None,
        ],
        PredictionsFile,
    ],
    serve: ServeSettings,
    nights: Nights,
    reads: TrialReads,
) -> None:
    """The dry build (DESIGN2 2.3, S-N2): the file C would serve, built in memory at A's own
    first step with its own noted and fits, after publishing and the frozen record; it proves
    the schema, the previous-chance code and the size budget on live data and is never
    published. ``plan`` holds no district (stage 3: the worst case for the size, wherever the
    held set would serve). A failure is said and latches the trial (the guard)."""
    trial_run = run.trial
    if trial_run is None:
        return
    trial_run.dry_built.add((plan.day, plan.morning))
    started = time.monotonic()
    first, carried = next(_fit_steps(nights, keep_records=serve.reasons))
    out: list[tuple[int, int, int]] = []
    made, data, _carry, _failed = _made(
        lambda fit, wanted: make_with(fit, wanted, plan, {}, out, {}, reads), first, carried
    )
    PredictionsFile.from_json_bytes(data)  # the strict parse the pass gives its file
    steps = sum(
        1
        for entry in made.districts
        for item in entry.days
        if isinstance(item, ServedForecast) and trial_line(item) is not None
    )
    seconds = time.monotonic() - started
    try:
        packed = check_budget(data, serve)
        fits = "within budget"
    except DarkError:
        packed = len(gzip.compress(data, mtime=0))
        fits = "OVER the size budget: A's ladder would serve"
    slow = trial_run.serving is not None and seconds > trial_run.serving.dry_build_seconds
    _out(
        f"predict: trial (dry build, every district that can take C): {steps:,} lines, "
        f"{len(data):,} bytes (gzip {packed:,}), {fits}, {seconds:.1f} s{' (slow)' if slow else ''}"
    )


def _shadow_chart(  # noqa: PLR0913, PLR0917 - the pass, its model, days, classes and maker
    run: Pass,
    model: ServeModel,
    days: tuple[date, date],
    now: datetime,
    classes: npt.NDArray[np.int64],
    make: Callable[[Fit, Nights], PredictionsFile],
    published: bytes,
    fault: str | None = None,
    lighter: Lighter | None = None,
) -> None:
    """``serve.chart: shadow``, after the pass published its file (``published``, the chart-off
    file): the nights it would carry, built through the same guard and ladder in memory and
    reported, never published. Runs only after the chance is out, so a slow blend or a chart
    bug never holds a pass back; anything that fails here is reported as ``invalid (<type>)``
    and the pass goes on.

    ``fault`` (GC4, :mod:`snowlight.predict.chart_evidence`) acts on this in-memory build only.
    A pass that injects one and opens the gate builds the with-nights file whatever its nights,
    and checks in the pass that it has no night and the published file's bytes. Every pass
    adds its record to ``state.chart_shadow``."""
    began = time.monotonic()
    try:
        stage = _nights(run, model, days, now, classes, fault=fault)
        nights = stage.nights
        started = time.monotonic()
        more = Withheld()
        clean: bool | None = None
        if nights or (fault is not None and stage.gated):
            shadow, data, packed, more = fitted(
                make, run.config.serve, nights, shadow=True, lighter=lighter
            )
            if nights:
                _say_chart(run, shadow, data, packed, now)
            if fault is not None:
                clean = _no_night(shadow) and data == published
                _out(
                    f"predict: chart (shadow): fault {fault}: "
                    f"{'no night, the published bytes' if clean else 'NOT CLEAN'}"
                )
        built_ms = round((time.monotonic() - started) * 1000)
        withheld = stage.withheld + more
        _chart_report(run, None, nights, withheld, stage.read_ms, built_ms, now)
        _remember_shadow(
            run,
            now,
            chart_evidence.record(
                now,
                fault=fault,
                gated=stage.gated,
                cycle=nights.cycle,
                codes=[code for code, _n in withheld.codes],
                nights=len(nights),
                read_ms=stage.read_ms,
                build_ms=built_ms,
                extra_ms=round((time.monotonic() - began) * 1000),
                clean=clean,
            ),
        )
    except Exception as error:  # the chart's report only: never the pass
        _warn(f"predict: chart (shadow): withheld, invalid ({type(error).__name__})")


def _no_night(made: PredictionsFile) -> bool:
    """Whether a file carries no night and no ``night_at``."""
    return made.night_at is None and not any(
        getattr(day, "night", None) for entry in made.districts for day in entry.days
    )


def _remember_shadow(run: Pass, now: datetime, item: dict[str, object]) -> None:
    """Add a shadow pass's record to the state's last 48 hours."""
    run.state.chart_shadow = chart_evidence.kept([*run.state.chart_shadow, item], now)


def _chart_report(  # noqa: PLR0913, PLR0917 - what the chart did this pass
    run: Pass,
    published: PredictionsFile | None,
    nights: Nights,
    withheld: Withheld,
    read_ms: int,
    built_ms: int,
    now: datetime,
) -> None:
    """The chart's lines and health note; a failure here says so and never touches the pass."""
    try:
        _chart_health(run, published, nights, withheld, now)
        _out(
            f"predict: chart ({run.config.serve.chart}): read {read_ms:,} ms, built {built_ms:,} ms"
        )
    except Exception as error:  # the chart's report only: never the pass
        _warn(f"predict: chart: withheld, invalid ({type(error).__name__})")


class _Stage(NamedTuple):
    """The night stage of a pass: its nights, what it withheld, its time (ms), and whether the
    fetch gate opened (so it read the blend)."""

    nights: Nights
    withheld: Withheld
    read_ms: int
    gated: bool = False


def _nights(  # noqa: PLR0913 - the pass, its model, days, classes and fault
    run: Pass,
    model: ServeModel,
    days: tuple[date, ...],
    now: datetime,
    classes: npt.NDArray[np.int64],
    *,
    fault: str | None = None,
) -> _Stage:
    """The pass's night charts behind the fetch gate (:func:`night_serve.gate_days`), what was
    withheld, and the time the stage took (ms), with GC4's ``fault`` (shadow only) injected.
    Never raises for the chart's sake."""
    serve = run.config.serve
    if serve.chart == "off" or run.night is None:
        return _Stage(NO_NIGHTS, Withheld(), 0)
    started = time.monotonic()
    read = run.night
    try:
        charting = read.charting(model) if isinstance(read, NightReader) else None
        gated = gate_days(model.time_zone, days, classes, now, charting)
    except Exception as error:  # the gate is chart code too: no chart, never no file
        return _Stage(NO_NIGHTS, Withheld.invalid(type(error).__name__), 0)
    generated = now.astimezone(UTC).replace(microsecond=0)

    def broken(_inputs: object) -> None:
        raise RuntimeError("serve.chart_fault: raise")

    def reads(found: frozenset[date]) -> NightValues:
        if isinstance(read, NightReader):
            return read(model, found, now, fault=fault)
        return read(model, found, now)

    nights, withheld = night_stage(
        reads,
        gated,
        generated,
        build=broken if fault == "raise" else None,
        min_inches=serve.chart_min_inches,
    )
    if fault == "stale_night_at" and nights.at is not None:
        cap = timedelta(minutes=serve.chart_nbm_max_age_minutes)
        nights = Nights(nights.kept, generated - cap - timedelta(minutes=1), nights.cycle)
    return _Stage(nights, withheld, round((time.monotonic() - started) * 1000), bool(gated))


def _say_chart(run: Pass, made: PredictionsFile, data: bytes, packed: int, now: datetime) -> None:
    """The shadow pass's line on the file it would publish with nights."""
    count = sum(1 for entry in made.districts for day in entry.days if getattr(day, "night", None))
    at = made.night_at
    age = (
        ""
        if at is None
        else f" from the {at:%H}Z cycle, {round((now - at) / timedelta(minutes=1))} min old"
    )
    _out(
        f"predict: chart (shadow): {count:,} nights{age}; with them {len(data):,} bytes "
        f"({packed:,} gzip)"
    )
    del run


def _chart_health(
    run: Pass,
    published: PredictionsFile | None,
    nights: Nights,
    withheld: Withheld,
    now: datetime,
) -> None:
    """The pass's line and the state's note on the chart: what it built, from which cycle, and
    what it withheld."""
    line = withheld.line()
    if line is not None:
        _out(f"predict: {line}")
    run.state.chart_health = {
        "at": now.astimezone(UTC).isoformat(),
        "mode": run.config.serve.chart,
        "nights": len(nights),
        "night_at": None if nights.at is None else nights.at.isoformat(),
        "published_night_at": None
        if published is None or published.night_at is None
        else published.night_at.isoformat(),
        "withheld": [list(item) for item in withheld.codes],
    }


def _adjust_note(
    made: PredictionsFile,
    adjust: bool,
    model: ServeModel | None = None,
    trial_a: Mapping[tuple[int, date], ServedForecast] | None = None,
) -> None:
    """The pass's note of the forecast adjustment's shift off the class levels
    (:func:`snowlight.predict.forecast_adjust.shift_note`, with the share at each class's lower
    bound), where it is on; A's own day from the pass where it has it (``trial_a``)."""
    settings = model.anchor.adjust if model is not None and model.anchor is not None else None
    note = forecast_adjust.shift_note(made, settings, trial_a) if adjust else None
    if note is not None:
        _err(note)


def _follow_note(
    made: PredictionsFile, adjust: bool, model: ServeModel, forecasts: Forecasts
) -> None:
    """The pass's note of the snow-follow switch's no-alert days (:func:`snowlight.predict.
    serve.follow_note`), where the adjustment is on."""
    note = follow_note(made, model, forecasts) if adjust else None
    if note is not None:
        _err(note)


def _keep_reads(run: Pass, made: PredictionsFile, forecasts: Forecasts) -> None:
    """Keep the district-days this pass read the forecast for, by its file's time, for the
    next pass's previous chances (S-R2-3); only this pass's are kept."""
    run.adjust_reads = {
        made.generated_at: frozenset(
            (index, day) for day, found in forecasts.by_day.items() for index in found
        )
    }


def _adjusting(model: ServeModel) -> bool:
    """Whether the pass's storm-class days take the forecast adjustment (advisory-sane L5:
    ``serve.forecast_adjust`` on and the anchor carrying its climate)."""
    anchor = model.anchor
    return anchor is not None and anchor.adjust is not None and bool(model.usual_snow.size)


def _forecasts(run: Pass, model: ServeModel, days: tuple[date, ...], now: datetime) -> Forecasts:
    """The NDFD forecast read for each day, for the reasons and the forecast adjustment: the
    pass's newest run before the day's class snapshot, the snapshot's from then on; when it
    cannot be read, none (the forecast's terms add nothing, the pass says why, and the last
    file's lines, or else the base and the class levels, and the neighbors stand). Any failure of
    the read is that: a forecast never stops a pass."""
    if run.forecast is None:
        return NO_FORECASTS
    try:
        found = run.forecast(model, days, now)
    except Exception as error:  # any failure of the forecast read: the class levels stand
        _warn(f"forecast: {type(error).__name__}: no forecast this pass, the class levels stand")
        return NO_FORECASTS
    for problem in found.problems[:5]:
        _warn(f"forecast: {problem}")
    return found


def _highs(
    run: Pass,
    model: ServeModel,
    closed_alerted: Callable[[date], frozenset[int] | None],
    days: tuple[date, ...],
    now: datetime,
) -> Highs:
    """The forecast high of each district's day right after a day it had no school under a winter
    alert (:func:`snowlight.predict.day_after.closed_day`), and of no other: a pass with no such
    district asks for nothing, nor for one whose state takes the flat number. Any failure of the
    read is no high: the last file's stands, else the day says it was not read
    (:func:`snowlight.predict.serve.forecast_file`). It never stops a pass."""
    rule = model.after_high
    if run.highs is None or rule is None:
        return NO_HIGHS
    wanted: dict[date, frozenset[int]] = {}
    for day in days:
        closed = day_after.closed_day(day) if is_school_day(day) else None
        rows = closed_alerted(closed) if closed is not None else None
        rows = frozenset(i for i in rows or () if rule.less[i] is not None)
        if rows:
            wanted[day] = rows
    if not wanted:
        return NO_HIGHS
    try:
        found = run.highs(model, wanted, now)
    except Exception as error:  # any failure of the read: the last file's highs stand
        _warn(f"day after: {type(error).__name__}: no forecast high read this pass")
        return NO_HIGHS
    for problem in found.problems[:5]:
        _warn(f"day after: {problem}")
    return found


def _neighbors(run: Pass, model: ServeModel, days: tuple[date, ...], now: datetime) -> Neighbors:
    """The districts next door that posted (:mod:`snowlight.predict.nowcast`), from
    ``live/closings.json`` on the host; unreadable or invalid: unknown (no neighbors line)."""
    key = run.mode.key
    if key is None or run.host is None:
        return UNREAD
    path = f"{key.split('/', 1)[0]}/live/closings.json"
    try:
        data = run.host.read(path)
        closings = dark_reads.closings(data, where=path) if data else None
    except (OSError, PublishError, ValueError) as error:
        _warn(f"{path}: {type(error).__name__}: no neighbors reasons this pass")
        return UNREAD
    return neighbors_posted(
        closings,
        stamp=model.directory.stamp,
        eligible=model.eligible,
        neighbors=model.neighbors,
        days=days,
        now=now,
        max_age=timedelta(minutes=run.config.serve.neighbors_max_age_minutes),
        share=run.config.labels.no_school_share,
    )


def _feels(
    run: Pass, model: ServeModel, days: tuple[date, ...], forecasts: Forecasts
) -> dict[tuple[int, date], int]:
    """How cold it feels at 7 AM on each district's day that a school of it is closed on
    (:mod:`snowlight.predict.feels`), from ``live/closings.json`` on the host and the forecast the
    pass read. None with ``serve.feels_7am`` off, with no forecast read, or where the closings
    cannot be read: it is words beside the chance, so nothing here stops a pass."""
    key = run.mode.key
    if not run.config.serve.feels_7am or not forecasts.by_day or key is None or run.host is None:
        return {}
    path = f"{key.split('/', 1)[0]}/live/closings.json"
    try:
        data = run.host.read(path)
        if not data:
            return {}
        closed = feels.closed_days(
            host_files.closings(data, where=path), model.directory.stamp, model.directory.points
        )
        found = feels.at_seven(closed, forecasts, days)
    except Exception as error:  # never the pass
        _warn(f"feels at 7 AM: {type(error).__name__}: no day says it this pass")
        return {}
    if closed:
        _out(f"predict: feels at 7 AM: {len(found):,} of {len(closed):,} closed district-days")
    return found


def _cold_before(  # noqa: PLR0913, PLR0917 - the pass, its model, days, classes and reads
    run: Pass,
    model: ServeModel,
    days: tuple[date, date],
    now: datetime,
    classes: npt.NDArray[np.int64],
    private_classes: npt.NDArray[np.int64] | None,
    events: Sequence[LiveEvent],
    feed: Any,
    forecasts: Callable[[], Forecasts],
    timelines: dict[date, DayTimeline | None],
) -> ColdBefore:
    """What the extreme cold warning days of the pass's file start from besides their places
    (:mod:`snowlight.predict.cold_days`): the feel of each morning, the days before, and the other
    alerts out beside one. Nothing is read with ``cold_start`` off, or where no unit has a cold
    warning (``forecasts``: what the pass read, asked only then). The host's day timelines are read
    as the day after's are (one that does not read darkens the pass); any other failure leaves that
    part out, and the pass says so: with no run known a day starts as a first one, and with no feel
    at the level it had before."""
    if model.cold is None:
        return NO_COLD
    config, content = run.config, learn.content_key(model.directory)
    share, window = config.weather.covered_share, _window(run)
    found = NO_COLD
    if events:
        try:
            found = cold_days.beside(
                model, events, run.ugc_index(model.directory), days, now, window, share, classes,
                private_classes, run.school_heights(model.directory),
                config.serve.elevation_margin_feet,
                () if feed is None else running_out(feed.alerts),
            )  # fmt: skip
        except Exception as error:  # the strongest alert alone counts, as before
            _warn(f"cold start: the alerts beside it: {type(error).__name__}: left out this pass")
    school_day = [is_school_day(day) for day in days]
    cells = {
        (i, d) for i, d in np.argwhere(classes == cold_days.COLD).tolist() if school_day[d]
    } | {cell for cell in found.beside if school_day[cell[1]]}
    schools = {
        (i, d)
        for i, d in np.argwhere(
            np.zeros((0, 0)) if private_classes is None else private_classes == cold_days.COLD
        ).tolist()
        if school_day[d]
    } | {cell for cell in found.schools_beside if school_day[cell[1]]}
    if not cells and not schools:
        run.state.cold_feels = {}
        return found
    kept = run.state.cold_feels
    felt = cold_days.feels(model, cells, schools, days, forecasts(), kept, content)
    run.state.cold_feels = felt.kept
    found = replace(found, feels=felt.districts, school_feels=felt.schools)
    closed_on = _closed_on(run, model, timelines)

    def held_on(day: date, wanted: Collection[int]) -> frozenset[int]:
        read = cold_days.read_on(run.state.cold_reads, day, content, len(model.time_zone))
        return cold_days.school_held(day, timelines.get(day), model, wanted, read, config.labels)

    try:
        known = cold_days.before(
            cells,
            days,
            classes_on=lambda day: _district_classes_on(run, model, day),
            closed_on=closed_on,
            held_on=held_on,
            gap=model.cold.line.settings.run_gap,
        )
    except DarkError:
        raise
    except Exception as error:
        _warn(f"cold start: the days before: {type(error).__name__}: each day starts as a first")
        return found
    runs = sum(kind.went > 0 for kind in known.values())
    unread = sum(cell not in felt.districts for cell in cells)
    _out(
        f"predict: cold start: {len(cells):,} district-days with a cold warning, {runs:,} after "
        f"cold days with school, {unread:,} with no forecast of the morning; "
        f"{len(found.beside):,} beside a stronger alert, {len(found.advisories):,} with an advisory"
    )
    return replace(found, districts=known)


def _cold_mornings(  # noqa: PLR0913, PLR0917 - the pass, its model, days, classes and reads
    run: Pass,
    model: ServeModel,
    days: tuple[date, date],
    now: datetime,
    classes: npt.NDArray[np.int64],
    events: Sequence[LiveEvent],
    feed: Any,
    forecasts: Callable[[], Forecasts],
    timelines: dict[date, DayTimeline | None],
    last_file: datetime | None,
) -> Mornings:
    """The very cold mornings with no warning of the pass's days (:mod:`snowlight.predict.
    cold_spell`): how cold each is forecast to feel, whether a cold weather advisory is out for it,
    and the cold mornings before. With ``cold_morning`` or ``cold_start`` off nothing is read and
    the private state keeps nothing of it. Any failure leaves these mornings at the chance they
    have without, and the pass says so; one of the advisories alone leaves them as with none out."""
    line = cold_morning.line_of(run.config)
    if line is None or model.cold is None:
        run.state.cold_mornings, run.state.cold_advisories = {}, []
        return NO_MORNINGS
    config, settings, content = run.config, line.settings, learn.content_key(model.directory)
    share, window = config.weather.covered_share, _window(run)
    memory = Advisories.from_json(config.weather.memory_hours, run.state.cold_advisories)
    try:
        if feed is not None:
            memory.take(
                heads_ups_out(feed),
                running_out(feed.alerts, ADVISORY_CODES),
                now,
                timedelta(minutes=settings.advisory_gap_minutes),
            )
        run.state.cold_advisories = memory.as_json()
        advisories = advisories_on(
            model, memory, run.ugc_index(model.directory), days, now, window, share,
            settings.advisory_morning, run.school_heights(model.directory),
            config.serve.elevation_margin_feet, events,
        )  # fmt: skip
    except Exception as error:  # an advisory that cannot be read counts as none
        _warn(f"cold mornings: the advisories: {type(error).__name__}: none counts this pass")
        advisories = {}
    try:
        kept = cold_spell.Felt.from_json(run.state.cold_mornings, content, len(model.time_zone))
        felt = kept.taking(forecasts(), days, line)
        run.state.cold_mornings = felt.as_json()
        if not any(felt.cold(day, line).any() for day in days):
            return cold_spell.pass_mornings(({}, {}), model, kept, days, last_file)
        closed = _closed_on(run, model, timelines)
        unread: set[date] = set()

        def closed_on(day: date) -> frozenset[int] | None:
            try:
                return closed(day)
            except DarkError as error:  # a day long gone never darkens a pass
                _warn(f"cold mornings: {day}: {error}: nothing is known of that day")
                unread.add(day)
                return None

        def held_on(day: date, wanted: Collection[int]) -> frozenset[int]:
            if day in unread:
                return frozenset()
            read = cold_days.read_on(run.state.cold_reads, day, content, len(model.time_zone))
            return cold_days.school_held(
                day, timelines.get(day), model, wanted, read, config.labels
            )

        found = cold_spell.mornings(
            line,
            model,
            cold_spell.places_of(line, model, cold_places.load()),
            felt,
            days,
            classes=classes,
            advisories=advisories,
            before=cold_spell.DaysBefore(
                lambda day: _district_classes_on(run, model, day), closed_on, held_on
            ),
            floor=config.model.floor,
        )
    except Exception as error:  # these mornings then read as they did without the rule
        _warn(f"cold mornings: {type(error).__name__}: each keeps the chance it has without")
        return NO_MORNINGS
    mine = [one for one in found[0].values() if not one.warned]
    _out(
        f"predict: cold mornings: {len(mine):,} district-days at 5 F or colder with no cold "
        f"warning, {sum(one.out is not None for one in mine):,} with an advisory, "
        f"{sum(one.earlier > 0 for one in mine):,} after such days with school, "
        f"{sum(one.p >= 0.095 for one in mine):,} at 10% or more"  # noqa: PLR2004 - as shown
    )
    return cold_spell.pass_mornings(found, model, kept, days, last_file)


def _with_feels(made: PredictionsFile, cold: Mapping[tuple[int, date], int]) -> PredictionsFile:
    """The pass's file with those degrees on its days; the file as it was where that fails."""
    try:
        return feels.with_feels(made, cold)
    except Exception as error:  # never the pass
        _warn(f"feels at 7 AM: {type(error).__name__}: no day says it this pass")
        return made


def fitted(
    make: Callable[[Fit, Nights], PredictionsFile],
    settings: ServeSettings,
    nights: Nights = NO_NIGHTS,
    *,
    shadow: bool = False,
    lighter: Lighter | None = None,
) -> tuple[PredictionsFile, bytes, int, Withheld]:
    """The pass's file made with the first :class:`~snowlight.predict.serve.Fit` within the
    size budget and the private schools' shared tables, its bytes, its gzip size, and what of
    ``nights`` it withheld; a file that left anything out says what and why.

    With no nights the ladder is the one before the chart (:attr:`Fit.NO_NIGHTS` is skipped).
    With nights and ``settings.reasons`` on, the whole file without nights is tried before any
    fit without record days (:func:`_fit_steps`). With nights, a fit that carries them (layer 3
    of the chart's guard): any failure to make or
    write that file is made again at the same fit with no nights (``invalid (<check>)``), and
    raises only if that fails too, as it would have before the chart; a file with nights over
    ``night_max_raw_bytes`` takes the next fit. A :class:`TableError` (the private schools'
    outlooks, which nights never touch) skips :attr:`Fit.NO_NIGHTS`. ``shadow``: the file is
    built in memory and never published, and its lines say so. ``lighter``: a fit's file with
    no day saying how cold it feels at 7 AM, then with no watch named, then with no late alert
    named, then with no alert said to be over, tried before the next fit (:func:`_sized`), so those
    words never cost the file anything else.

    Raises:
        DarkError: over the budget even with the least it may hold (``size``).
        TableError: the districts' file alone named too many outlooks (it names none).
    """
    why: list[str] = []
    withheld = Withheld()
    last = list(Fit)[-1]
    tables = False
    for fit, wanted in _fit_steps(nights, keep_records=settings.reasons):
        if tables and wanted is NO_NIGHTS and (fit.nights or fit is Fit.NO_NIGHTS):
            continue  # the private schools' table, which nights never touch, overflowed here
        try:
            made, data, carry, failed = _made(make, fit, wanted)
        except TableError as error:
            tables = True
            if fit is last:
                raise
            if str(error) not in why:
                why.append(str(error))
            continue
        withheld += failed
        tables = False
        # Nights left out to fit, not for a failure (``failed`` says those).
        sized_out = bool(nights) and wanted is NO_NIGHTS
        left_out = "night charts" if sized_out and fit is Fit.WHOLE else fit.left_out
        try:
            sized = _sized(
                made, data, settings, nights=carry is not NO_NIGHTS, lighter=lighter, quiet=shadow
            )
        except DarkError:
            if fit is last:
                raise
            if not any("size budget" in item for item in why):
                which = "whole file" if fit is Fit.WHOLE else f"file with no {left_out}"
                why.append(f"the {which} is over the size budget ({len(data):,} bytes raw)")
            continue
        if sized is None:
            why.append(f"the file with nights is over {settings.night_max_raw_bytes:,} bytes raw")
            continue
        made, data, packed = sized
        if left_out != "nothing" and shadow:
            said = "; ".join(why)
            _out(f"predict: chart (shadow): {said}; would publish it with no {left_out}")
        elif left_out != "nothing":
            _err(f"predict: warning: {'; '.join(why)}; published it with no {left_out}")
        if sized_out:
            withheld += Withheld.of("size")
        return made, data, packed, withheld
    raise AssertionError("Fit has a last member")


def _sized(  # noqa: PLR0913 - the file, the settings, its nights and its lighter copy
    made: PredictionsFile,
    data: bytes,
    settings: ServeSettings,
    *,
    nights: bool,
    lighter: Lighter | None,
    quiet: bool = False,
) -> tuple[PredictionsFile, bytes, int] | None:
    """The file within the size budget (``nights``: it carries them, so it must be under their
    raw cap first), its bytes and its gzip size; ``None`` where it is over the night cap. A file
    over either is tried again with no day saying how cold it feels at 7 AM (``feels_7am``, at most
    16 bytes a day: the file before it), then with no watch named (``why.watch``, at most 67 bytes a
    day), then with no late alert named either (``why.alert_from``, at most 80), then with no alert
    said to be over (``why.alert_over``, 18), so those words never cost the file a step of the
    ladder: not a chance, a record day, a previous chance or a night. The page then says nothing of
    the watch, then only that the late alert is out, and last that an alert that is over is, as
    before each, and the pass warns (``quiet``: not for a file never published).

    Raises:
        DarkError: over the budget, with those words and without.
    """

    def packed_size(found: bytes) -> int | None:
        if nights and len(found) > settings.night_max_raw_bytes:
            return None
        return check_budget(found, settings)

    over: DarkError | None = None
    try:
        packed = packed_size(data)
    except DarkError as error:
        over, packed = error, None
    if packed is not None:
        return made, data, packed
    bare: PredictionsFile | None = made
    while lighter is not None and (was := bare) is not None:
        bare = lighter(was)
        if bare is None or bare is was:
            break
        thin = bare.to_json_bytes()
        with contextlib.suppress(DarkError):
            packed = packed_size(thin)
        if packed is not None:
            if not quiet:
                _err(_left_unsaid(data, thin))
            return bare, thin, packed
    if over is not None:
        raise over
    return None


def _left_unsaid(whole: bytes, thin: bytes) -> str:
    """The warning for a file published as a lighter copy of itself: the words it leaves out."""
    said: list[str] = []
    unsaid: list[str] = []
    if FEELS.search(whole) and not FEELS.search(thin):
        said.append("how cold it feels said")
        unsaid.append("none said")
    if WATCH.search(whole) and not WATCH.search(thin):
        said.append("the watches named")
        unsaid.append("no watch named")
    if ALERT_FROM.search(whole) and not ALERT_FROM.search(thin):
        said.append("the late alerts named")
        unsaid.append("no late alert named" if unsaid else "none named")
    if ALERT_OVER in whole and ALERT_OVER not in thin:
        said.append("the alerts that are over said so")
        unsaid.append("none said to be over")
    return (
        f"predict: warning: the file is over a size limit ({len(whole):,} bytes raw) with "
        f"{' and '.join(said)}; published it with {' and '.join(unsaid)}"
    )


def _fit_steps(nights: Nights, *, keep_records: bool) -> Iterator[tuple[Fit, Nights]]:
    """The ladder's steps, each a fit and the nights it carries: every fit in order, a fit that
    can carry nights with them. ``keep_records`` (``serve.reasons`` on, so the reasons' text
    reads the record days): the whole file without nights comes before any fit without record
    days, so nights never cost the reasons a record day (critic r1 S6, the lead's recorded
    order); off, record days show nowhere, and the chart keeps its place before them. With no
    nights, :attr:`Fit.NO_NIGHTS` is no step: the ladder before the chart."""
    for fit in Fit:
        if fit.nights and nights:
            yield fit, nights
            if fit is Fit.WHOLE and keep_records:
                yield fit, NO_NIGHTS
        elif fit is not Fit.NO_NIGHTS or nights:
            yield fit, NO_NIGHTS


def _made(
    make: Callable[[Fit, Nights], PredictionsFile], fit: Fit, nights: Nights
) -> tuple[PredictionsFile, bytes, Nights, Withheld]:
    """One fit's file and bytes, the nights it carries, and what it withheld: a file with
    nights that fails to make or write (anything but :class:`TableError`, which nights never
    cause) is made again with none, and that one raises as it would have before the chart."""
    try:
        made = make(fit, nights)
        data = made.to_json_bytes()
        if nights is not NO_NIGHTS:
            PredictionsFile.from_json_bytes(data)  # the strict parse the pass gives its file
        return made, data, nights, Withheld()
    except TableError:
        raise
    except Exception as error:  # layer 3: the chart's failure, never the file's
        if nights is NO_NIGHTS:
            raise
        made = make(fit, NO_NIGHTS)
        return made, made.to_json_bytes(), NO_NIGHTS, Withheld.invalid(check_name(error))


def _say_left_out(model: ServeModel) -> None:
    """Every school gets a chance every school day: a private school with no time zone cannot
    (its today is unknown), so every pass says how many, rather than drop them quietly."""
    left_out = model.private.left_out if model.private is not None else 0
    if left_out:
        _err(
            f"predict: warning: {left_out:,} private schools of the contiguous states have no "
            "time zone and get no chance"
        )


def _closed_on(  # noqa: PLR0913 - the pass, its model, the days read and the alerts
    run: Pass,
    model: ServeModel,
    timelines: dict[date, DayTimeline | None] | None = None,
    *,
    private: bool = False,
    events: Sequence[LiveEvent] = (),
    now: datetime | None = None,
    alerted: bool = False,
) -> Callable[[date], frozenset[int] | None]:
    """The districts (or, ``private``, the private schools by directory position) closed for
    weather on a day, from the live ingest's day timeline on the host
    (``live/days/<day>.json``, S8-D). ``None`` only when the host holds no timeline for the
    day (none was published: no unit had the day off). A timeline that cannot be read or does
    not validate darkens the pass: a chance is never published from fewer inputs.
    ``timelines`` keeps the days read, so the districts and the schools read each day once.

    A school counts as closed when it showed closed or remote at the morning read's end (09:30
    local, :func:`snowlight.predict.serve.morning_minute`) or at the day's last change, as the
    labels' record counts a day off: a source that swaps a day's line for the next day's before
    midnight takes the day's status back at its last change. A closing with no reason named
    counts on a day the unit's weather class was an alert class (the label rule). A district's
    class is the one the passes took at its snapshot, 9 PM the evening before (the state's
    snapshot record, as the labels read it); a private school's is its class from the alerts
    the pass still remembers (``events``, as known at ``now``), since no snapshot holds private
    schools. A class not known counts only a weather reason. ``alerted``: only the districts
    closed under an alert class that day (the day after a winter closing that a state's record
    counts, ``model.day_after``)."""
    read = timelines if timelines is not None else {}
    config = run.config
    window = _window(run)

    def private_classes_on(day: date) -> dict[int, WeatherClass | None]:
        if model.private is None or now is None or not events:
            return {}
        found = school_classes(
            model,
            events,
            run.ugc_index(model.directory),
            [day],
            now,
            window,
            run.school_heights(model.directory),
            config.serve.elevation_margin_feet,
        )
        return {
            position: WeatherClass(int(found[position, 0]))
            for position in model.private.positions.tolist()
        }

    def timeline_of(day: date) -> DayTimeline | None:
        if day in read:
            return read[day]
        key = run.mode.key
        if key is None or run.host is None:
            return None
        prefix = key.split("/", 1)[0]
        path = f"{prefix}/live/days/{day.isoformat()}.json"
        try:
            data = run.host.read(path)
        except (OSError, PublishError) as error:
            raise DarkError(Dark.DAY_FILE, f"{path}: {error}") from error
        found: DayTimeline | None = None
        if data is not None:
            try:
                found = dark_reads.timeline(data, where=path)
            except ValueError as error:
                raise host_files.Refused(Dark.DAY_FILE, f"{path} does not validate") from error
        read[day] = found
        return found

    def closed(day: date) -> frozenset[int] | None:
        timeline = timeline_of(day)
        if timeline is None:
            return None
        share = config.weather.covered_share
        morning = morning_minute(config.labels)
        if private:
            return closed_private(timeline, model, private_classes_on(day), morning=morning)
        classes = _district_classes_on(run, model, day)
        return closed_districts(timeline, model, share, classes, alerted=alerted, morning=morning)

    return closed


def _window(run: Pass) -> Window:
    weather = run.config.weather
    return Window(weather.window_from, weather.window_until, weather.snapshot_hour)


def _district_classes_on(run: Pass, model: ServeModel, day: date) -> list[WeatherClass | None]:
    """Each deployed district's class for ``day`` as the passes took it at its snapshot, 9 PM
    the evening before (the state's snapshot record, as the labels read it); ``None``: not
    known (not taken, taken for another directory, or taken too early)."""
    return snapshot_classes(
        run.state.snapshots,
        day,
        content=learn.content_key(model.directory),
        zones=model.time_zone,
        window=_window(run),
        slack=timedelta(minutes=run.config.learn.snapshot_slack_minutes),
    )


def _saying(made: PredictionsFile, says: Callable[[Why], bool]) -> tuple[int, int]:
    """How many district-days and private school days of the file have a why that ``says`` it."""

    def day_says(day: object) -> bool:
        return isinstance(day, ServedForecast) and says(day.why)

    districts = sum(day_says(day) for entry in made.districts for day in entry.days)
    named = {k for k, day in enumerate(made.outlooks) if day_says(day)}
    schools = sum(k in named for school in made.schools for k in school.days) if named else 0
    return districts, schools


def _over_note(made: PredictionsFile) -> None:
    """The pass's line on the days its file says have their alert over (``why.alert_over``), as
    the file has them: no day that is not a school day, and none the flag was left off to fit. No
    such day, no line."""
    districts, schools = _saying(made, lambda why: why.alert_over)
    if districts or schools:
        _out(
            f"predict: alert over: {districts:,} district-days and {schools:,} private school "
            "days keep the class of an alert that is over"
        )


def _late_note(made: PredictionsFile) -> None:
    """The pass's line on the days its file names a late alert for (``why.alert_from``), as the
    file has them. No such day, no line."""
    districts, schools = _saying(made, lambda why: why.alert_from is not None)
    if districts or schools:
        _out(
            f"predict: late alert: {districts:,} district-days and {schools:,} private school "
            "days name an alert that starts too late to count for them"
        )


def _watch_note(made: PredictionsFile) -> None:
    """The pass's line on the days its file names a watch for (``why.watch``), as the file has
    them. No such day, no line."""
    districts, schools = _saying(made, lambda why: why.watch is not None)
    if districts or schools:
        _out(
            f"predict: watch: {districts:,} district-days and {schools:,} private school days "
            "name a watch and have no alert that counts for them"
        )


def _day_after_note(
    run: Pass,
    model: ServeModel,
    made: PredictionsFile,
    after: Mapping[date, frozenset[int]],
    timelines: Mapping[date, DayTimeline | None],
) -> None:
    """The pass's note of the day after a closing, one line: for each school day of the file,
    the districts counted closed for weather the school day before (or that there is none: a day
    the record has off, or the first after a longer break,
    :func:`snowlight.predict.serve.closed_before`), how many of them by a closing that names a
    weather reason, for how many districts that day's class was known (0: no snapshot record holds
    the day, so only a closing that names a reason counts), and the district-days served from a
    state's record of the day after, and of an alert class (and how many of those are later days),
    and, where there are any, by the day's forecast high (and how many of those had none read) and
    from its record of a storm over the days off. No
    line where no unit had the days before off (no day timeline) and no day is served from a
    record."""
    share = run.config.weather.covered_share
    morning = morning_minute(run.config.labels)
    parts: list[str] = []
    said = False
    for d, day in enumerate(made.days):
        if not is_school_day(day):
            continue
        before = day_after.closed_day(day)
        counted = "no school day just before it"
        if before is not None:
            timeline = timelines.get(before)
            said = said or timeline is not None
            try:
                named = (
                    len(closed_districts(timeline, model, share, morning=morning))
                    if timeline is not None
                    else 0
                )
            except ServeError:
                named = 0
            known = sum(
                1 for found in _district_classes_on(run, model, before) if found is not None
            )
            counted = (
                f"{len(after.get(day, ())):,} closed {before} ({named:,} naming a reason;"
                f" classes known for {known:,} of {len(model.time_zone):,})"
            )
        bases = [
            item.why.base
            for entry in made.districts
            if isinstance(item := entry.days[d], ServedForecast)
            and isinstance(item.why.base, StateRecordBase)
        ]
        by_high = [
            item.why.base
            for entry in made.districts
            if isinstance(item := entry.days[d], ServedForecast)
            and isinstance(item.why.base, AfterHighBase)
        ]
        calm = [base for base in by_high if base.alert is None and base.weather is None]
        unread = sum(1 for base in calm if base.high is None)
        record = sum(1 for base in bases if base.alert is None and base.weather is None)
        floored = sum(1 for base in bases if base.floor == "day_after")
        alert_days = len(bases) - record - floored
        later = sum(1 for base in bases if base.after)
        off = sum(
            1
            for entry in made.districts
            if isinstance(item := entry.days[d], ServedForecast)
            and isinstance(item.why.base, DaysOffBase)
        )
        said = said or len(bases) > 0 or len(by_high) > 0 or off > 0
        parts.append(
            f"{day}: {counted}, {record:,} from a state's record; {alert_days:,} alert days from"
            f" a state's record ({later:,} after a day with no school); {floored:,} alert days at"
            " the day after's floor"
            + (
                f"; {len(calm):,} by the day's forecast high ({unread:,} not read) and"
                f" {len(by_high) - len(calm):,} alert days held up by it"
                if by_high
                else ""
            )
            + (f"; {off:,} from a state's record of a storm over the days off" if off else "")
        )
    if said:
        _out("predict: day after: " + "; ".join(parts))


def _storms_off(run: Pass, model: ServeModel) -> StormsOff | None:
    """Each district's strongest winter class over the days off just before a school day, from the
    days off the state holds (:func:`snowlight.predict.days_off.strongest_before`); ``None`` where
    no state's record of them is switched on: nothing then reads the days off."""
    if not model.days_off_record:
        return None
    return lambda day: days_off.strongest_before(
        run.state.days_off,
        day,
        content=learn.content_key(model.directory),
        zones=model.time_zone,
        window=_window(run),
        slack=timedelta(minutes=run.config.learn.snapshot_slack_minutes),
    )


def _days_off_note(run: Pass, model: ServeModel) -> None:
    """The pass's line on the days off its state holds (:func:`snowlight.predict.days_off.line`).
    None held, no line."""
    said = days_off.line(
        run.state.days_off,
        content=learn.content_key(model.directory),
        zones=model.time_zone,
        window=_window(run),
        slack=timedelta(minutes=run.config.learn.snapshot_slack_minutes),
    )
    if said is not None:
        _out(said)


def _said_open(run: Pass, model: ServeModel, now: datetime) -> SaidOpen:
    """Who said school is on (:mod:`snowlight.predict.opens`), from ``live/opens.json`` and
    ``live/closings.json`` on the host. Neither published: nothing is said. A file that cannot
    be read or does not validate darkens the pass, as a day timeline does."""
    key = run.mode.key
    if key is None or run.host is None:
        return NOTHING_SAID
    prefix = key.split("/", 1)[0]
    found: dict[str, bytes | None] = {}
    for name in ("opens", "closings"):
        path = f"{prefix}/live/{name}.json"
        try:
            found[name] = run.host.read(path)
        except (OSError, PublishError) as error:
            raise DarkError(Dark.OPENS, f"{path}: {error}") from error
    opens_data, closings_data = found["opens"], found["closings"]
    if opens_data is None:
        return NOTHING_SAID
    try:
        opens = host_files.opens(opens_data, where=f"{prefix}/live/opens.json")
        closings = (
            dark_reads.closings(closings_data, where=f"{prefix}/live/closings.json")
            if closings_data
            else None
        )
    except ValueError as error:
        raise host_files.Refused(Dark.OPENS, f"{prefix}/live: {type(error).__name__}") from error
    serve = run.config.serve
    private = model.private.positions if model.private is not None else np.zeros(0, np.int64)
    try:
        return said_open(
            opens,
            closings,
            stamp=model.directory.stamp,
            eligible=model.eligible,
            private=private,
            now=now,
            max_age=timedelta(minutes=serve.opens_max_age_minutes),
        )
    except OpensError as error:
        raise DarkError(Dark.OPENS, str(error)) from error


def _last_file(run: Pass) -> PredictionsFile | None:
    """The file the host holds now, for ``previous`` (none when it does not read)."""
    key = run.mode.key
    if key is None or run.host is None:
        return None
    try:
        data = run.host.read(key)
        return None if data is None else PredictionsFile.from_json_bytes(data)
    except (ValueError, PublishError):
        return None


def load_boundaries(catalog: "BoundaryCatalog", today: date) -> "tuple[BoundarySet, BoundarySet]":
    """The zone and county boundaries in effect today.

    Raises:
        ConfigError: the weather service gives none and no cached copy holds them, or no
            release is in effect.
    """
    from snowlight.sources.nws.boundaries import BoundaryError  # noqa: PLC0415
    from snowlight.sources.nws.http import FetchError  # noqa: PLC0415

    try:
        zones = catalog.boundaries_for("zone", today)
        counties = catalog.boundaries_for("county", today)
    except (FetchError, BoundaryError) as error:
        raise ConfigError(
            "the NWS boundaries cannot be had and no cached copy holds them "
            f"({type(error).__name__})"
        ) from error
    if zones is None or counties is None:
        raise ConfigError("no NWS boundary release is in effect")
    return zones, counties


BOUNDARIES_REPORT_AFTER: Final = timedelta(hours=24)
"""Runs that have started on a saved copy of the NWS boundaries for this long are reported."""
BOUNDARIES_OLD_COPY: Final = timedelta(days=7)
"""A saved release page last checked longer ago than this is reported at once."""


def note_boundaries(run: Pass, now: datetime, env: Mapping[str, str]) -> bool:
    """Keep since when the runs start on a saved copy of the NWS boundaries
    (``state.boundaries_held_since``; cleared by a start on a fresh answer) and report one that
    lasts: a warning, and ``boundaries=held`` in the file ``GITHUB_OUTPUT`` names (the
    workflow opens an issue), once the copy has been in use for
    :data:`BOUNDARIES_REPORT_AFTER`, or at once when a saved page was last checked over
    :data:`BOUNDARIES_OLD_COPY` ago. Returns whether it reported."""
    state = run.state
    if not run.boundaries_held:
        state.boundaries_held_since = None
        return False
    if state.boundaries_held_since is None:
        state.boundaries_held_since = now
    since = state.boundaries_held_since
    pages = sorted(run.boundaries_pages.items())
    old = any(now - checked > BOUNDARIES_OLD_COPY for _kind, (checked, _newest) in pages)
    if now - since < BOUNDARIES_REPORT_AFTER and not old:
        return False
    named = "; ".join(
        f"{kind}: page checked {checked:%Y-%m-%dT%H:%MZ}, newest release listed {newest}"
        for kind, (checked, newest) in pages
    )
    _warn(
        f"predict run: the NWS boundaries come from a saved copy since {since:%Y-%m-%dT%H:%MZ}"
        + (f" ({named})" if named else "")
        + ": the zones may be out of date"
    )
    output = env.get("GITHUB_OUTPUT")
    if output:
        try:
            with Path(output).open("a", encoding="utf-8") as handle:
                handle.write("boundaries=held\n")
        except OSError as error:
            _warn(f"predict run: the step output did not write: {type(error).__name__}")
    return True


def make_pass(  # pragma: no cover
    args: argparse.Namespace,
    env: Mapping[str, str],
    *,
    serving: bool = True,
    ask_boundaries: bool = False,
) -> Pass:
    """A pass against the real world; ``serving`` false (``predict read-labels``, which serves
    nothing): the live switch's state is not read and no serving line is said, and the anchor
    is the committed config's.

    The NWS boundaries fall back to a saved copy when the weather service does not answer
    (:class:`~snowlight.sources.nws.boundaries.BoundaryCatalog`, ``fallback``), and a service
    that was silent under 15 minutes ago is not asked again; ``ask_boundaries`` (``predict
    run``): it is asked once all the same, so the long run never serves on a saved copy
    without having asked itself."""
    from snowlight.predict.inputs import (  # noqa: PLC0415
        BOUNDARIES_SECONDS,
        alerts_history,
        alerts_reader,
        client,
        read_deployed,
        read_local,
    )
    from snowlight.sources.nws.boundaries import BoundaryCatalog  # noqa: PLC0415
    from snowlight.sources.nws.http import HttpCache  # noqa: PLC0415
    from snowlight.weather.timezones import TimeZoneLookup  # noqa: PLC0415

    config = PredictConfig.load(args.config)
    mode = mode_of(env.get("PREDICT_PUBLISH"))
    try:
        outlook_mode = outlook_mode_of(env.get("PREDICT_OUTLOOK"))
    except ValueError as error:
        _warn(f"{error}: the outlook is off")
        outlook_mode = OutlookMode.OFF
    host = make_host(args, env) if mode is not Mode.OFF else None
    model_bytes = Path(args.model).read_bytes()
    committed = artifact_module.ModelArtifact.from_bytes(model_bytes)
    terms = terms_file.load(Path(args.terms)) if config.serve.reasons else None
    learned = served_learned(host, mode, artifact_module.sha256_of(model_bytes))
    switch = (
        served_switch(config, host, mode, artifact_module.sha256_of(model_bytes))
        if serving
        else None
    )
    # Only the anchor is built from the served arms: the committed config (and its live_score
    # sha256) is the run's everywhere else (predict-next TIMING-AUTO).
    arms = switch.arms if switch is not None else {}
    anchor = serving_anchor(live_switch.served_config(config, arms), committed, warn=_warn)
    if anchor is not None:
        _out(f"predict: {anchor_line(anchor)}")
        try:
            write_report(anchor)
        except OSError as error:
            _warn(f"anchor: the private report: {type(error).__name__}")
    alerts = alerts_reader()
    history = alerts_history()
    asking = bounded.Limit(BOUNDARIES_SECONDS)
    asking.start()
    catalog = BoundaryCatalog(
        HttpCache(client(left=asking.left), attempts=2, sleep=asking.sleep),
        args.weather_cache,
        fallback=True,
        warn=_warn,
        ask_first=ask_boundaries,
    )
    zones, counties = load_boundaries(catalog, datetime.now(UTC).date())
    lookup = TimeZoneLookup(counties, zones)
    areas = {**zones.areas, **counties.areas}
    elevation = PinnedTable(
        read=lambda: _load_heights(args),
        retry=timedelta(minutes=HEIGHTS_RETRY_MINUTES),
        clock=lambda: datetime.now(UTC),
    )

    def directory() -> DeployedDirectory:
        if args.site_data is not None:
            return read_local(args.site_data)
        return read_deployed(args.site, args.repository, env.get("GITHUB_TOKEN"))

    def ugcs(found: DeployedDirectory) -> UgcIndex:
        points = found.points
        return UgcIndex.build(
            points.lon_e6.astype(np.float64) * 1e-6, points.lat_e6.astype(np.float64) * 1e-6, areas
        )

    outlook = _outlook_parts(
        config, Path(args.outlook_model), host, mode, outlook_mode, history.read
    )
    run = Pass(
        config=config,
        mode=mode,
        host=host,
        directory=directory,
        alerts=alerts.read,
        ugcs=ugcs,
        zone_fallback=lambda lon, lat: lookup.zone_for(None, lat, lon),
        model=lambda: committed,
        learned=learned,
        anchor=anchor,
        own=own_parts(config, host, mode) if serving else None,
        levels=own_levels(config) if serving else {},
        anchor_report=ANCHOR_REPORT if anchor is not None else None,
        state=load_state(args.state),
        write=args.write,
        history=history.read,
        notify=_make_notifier(env, host, mode),
        heights=lambda found: school_heights(elevation.current(), found.school_ids, found.points),
        terms=terms,
        model_sha256=artifact_module.sha256_of(model_bytes),
        forecast=_live_forecast(config)
        if config.serve.reasons
        else _adjust_reader(config)
        if config.serve.anchor and config.serve.forecast_adjust == "on"
        else None,
        highs=_high_reader(config),
        night=_live_night(config) if config.serve.chart != "off" else None,
        frozen=frozen.FOLDER,
        es=shadow_or_none(lambda: _make_shadow(config, env)) if serving else None,
        switch=switch,
        **outlook,
    )
    run.boundaries_held = catalog.held
    run.boundaries_pages = {str(kind): page for kind, page in catalog.held_pages.items()}
    if serving:
        run.trial = make_trial(env)
    if serving and config.serve.live_reads and getattr(args, "live_view", False):
        run.live_reads = _make_live_reads(args, env, run, committed)
    return run


def make_trial(env: Mapping[str, str]) -> trial_serve.TrialRun:
    """The run's trial (stage 2, :mod:`snowlight.predict.trial_serve`): the settings and the
    pinned model read once, and the pass's own reader (:class:`trial_read.TrialRead`): the live
    host's switch.json and fits.json with the live host's token, per request; the kill switch at
    this code's branch head with the job's own token (as :func:`branch_head` asks), only on a
    branch. A failure turns the trial off for the run with one warning, and A serves."""
    on_branch = env.get("GITHUB_REF_TYPE") == "branch"

    def reader(settings: Any, rule: str, model: str) -> trial_serve.Reader:
        return trial_read.TrialRead(
            settings.serving,
            rule=rule,
            model=model,
            live_repository=LIVE_REPOSITORY,
            live_token=env.get("LIVE_HOST_TOKEN") or None,
            code_repository=(env.get("GITHUB_REPOSITORY") or None) if on_branch else None,
            code_branch=(env.get("GITHUB_REF_NAME") or None) if on_branch else None,
            code_token=env.get("GITHUB_TOKEN") or None,
            api=env.get("GITHUB_API_URL") or GITHUB_API,
        )

    return trial_serve.load(reader, time.monotonic)


def shadow_or_none(make: Callable[[], "lines.Shadow | None"]) -> "lines.Shadow | None":
    """The shadow arms of the run, or ``None`` with one warning when making them fails: the
    run serves the same without them (each-school P6a)."""
    try:
        return make()
    except Exception as error:
        _warn(f"predict lines: the shadow arms: {type(error).__name__}: none this run")
        return None


def _make_shadow(
    config: PredictConfig, env: Mapping[str, str]
) -> lines.Shadow | None:  # pragma: no cover - the real world
    """Each district's own part in shadow (each-school P6a, :mod:`snowlight.predict.lines`):
    the nightly fit from the live labels and the frozen folder, R-KYY from the evidence store
    when its secrets are set; ``None`` with ``each_school.shadow`` off."""
    from contextlib import AbstractContextManager, contextmanager  # noqa: PLC0415

    from snowlight.live import evidence  # noqa: PLC0415
    from snowlight.predict import anchor, exposure, live_read  # noqa: PLC0415

    if config.each_school.shadow != "on":
        return None
    settings = anchor.AnchorSettings.of(config)
    kyy_store: Callable[[], AbstractContextManager[evidence.EvidenceStore]] | None = None
    if env.get("CLOUDFLARE_API_TOKEN") and env.get("CLOUDFLARE_ACCOUNT_ID"):

        @contextmanager
        def kyy_store() -> Iterator[evidence.EvidenceStore]:
            with inputs.client() as http:
                yield evidence.make_store(env, http)

    try:
        found = exposure.load()
        days = {leaid: tuple(row) for leaid, row in found.districts.items()}
    except (OSError, ValueError, KeyError):
        days = {}
    return lines.Shadow(
        folder=frozen.ES_FOLDER,
        reads=live_read.READS_DIR,
        since=settings.fit_from,
        learn=config.learn,
        class_of=settings.class_of,
        frozen_folder=frozen.FOLDER,
        kyy_store=kyy_store,
        exposure=lines.exposure_of(days, exposure.CLASSES),
        excluded=frozenset(config.each_school.own_excluded),
        take_up=config.each_school.take_up_days,
        say=_out,
    )


def _make_live_reads(
    args: argparse.Namespace,
    env: Mapping[str, str],
    run: Pass,
    committed: artifact_module.ModelArtifact,
    *,
    client: Callable[[], httpx.Client] | None = None,
) -> LiveReads | None:
    """The live view (:mod:`snowlight.predict.live_reads`) over the run's state export, L1's
    coverage, the registry, the live host's Pages copy for day timelines and the private
    state database's morning tables (SELECTs only). Nothing is read here: the registry, the
    coverage and the export are read (and the export unpacked) when the run's first
    class-morning context is built, on the view's bounded thread, and a failure there is
    coded ``none``; the unpacked folder is removed at the run's end
    (:meth:`~snowlight.predict.live_reads.LiveReads.close`). It never raises: any failure
    here is one warning and ``None`` (the passes run as before)."""
    try:
        make = functools.partial(inputs.client, seconds=LIVE_READS_SECONDS)
        return _live_reads_of(args, env, run, committed, client or make)
    except Exception as error:  # the view never holds the passes back
        _warn(f"predict: live reads: no view ({type(error).__name__})")
        return None


LIVE_READS_SECONDS: Final = 10.0
"""Each whole answer of the view (a day timeline from Pages, a morning table): the context
build's 90 s bound is asked before each read, so a slow one ends the build by 100 s at the
latest."""
LIVE_READS_TIMEOUT: Final = httpx.Timeout(LIVE_READS_SECONDS, connect=5.0)


def _live_reads_of(
    args: argparse.Namespace,
    env: Mapping[str, str],
    run: Pass,
    committed: artifact_module.ModelArtifact,
    client: Callable[[], httpx.Client],
) -> LiveReads:
    from snowlight.live.d1 import CloudflareD1, D1Error, MorningReader, Secrets  # noqa: PLC0415
    from snowlight.predict import live_read  # noqa: PLC0415
    from snowlight.predict import live_reads as view  # noqa: PLC0415
    from snowlight.predict.live_labels import StateSource, markets_of  # noqa: PLC0415
    from snowlight.sources.stations.registry import load_registry  # noqa: PLC0415

    config = run.config
    prefix = run.mode.key.split("/", 1)[0] if run.mode.key is not None else "v1"
    stop = threading.Event()
    cleanup: list[Callable[[], None]] = []
    pages: list[httpx.Client] = []

    def read_file(path: str) -> bytes | None:
        view.check_bound()  # no host read starts past its build's own bound
        if not pages:
            pages.append(client())
        answer = pages[0].get(f"{LIVE_ROOT}{prefix}/{path}", timeout=LIVE_READS_TIMEOUT)
        if answer.status_code == httpx.codes.NOT_FOUND:
            return None
        answer.raise_for_status()
        return answer.content

    def load() -> view.Loaded:
        stations = list(load_registry(args.registry).stations.values())
        coverage = read_cli.current_coverage(
            read_cli.coverage_of(
                config, committed, stations, read_sources=args.read_sources,
                audiences=args.audiences,
            ),
            datetime.now(UTC).date(),
        )  # fmt: skip
        scratch = Path(tempfile.mkdtemp(prefix="snowlight-live-reads-"))
        cleanup.append(lambda: shutil.rmtree(scratch, ignore_errors=True))
        folder = live_state_folder(args.live_state, args.live_store, scratch)
        _out(f"predict: live reads (off): {'a' if folder is not None else 'no'} state export")
        if folder is None:
            return view.Loaded(None, coverage)
        source = live_read.StateReadSource(
            StateSource(
                folder=folder, market_of=markets_of((s.id, s.market) for s in stations),
                zone_of={}, settings=config.labels, prefix=prefix, read_file=read_file,
            )
        )  # fmt: skip
        return view.Loaded(source, coverage)

    def directory() -> Any:
        built = run._built
        return learn.directory_of(built[1]) if built is not None else None

    setup = view.Setup(
        config=config, load=view.Once(load), directory=directory,
        snapshots=lambda: run.state.snapshots, stop=stop,
    )  # fmt: skip
    channel: MorningReader | None = None
    try:
        secrets = Secrets.from_env(env)
    except D1Error:
        channel = None
    else:
        channel = MorningReader(CloudflareD1(client(), secrets), seconds=view.REQUEST_SECONDS)
    _out(f"predict: live reads (off): {'a' if channel is not None else 'no'} channel")

    def close_pages() -> None:
        for page in pages:
            page.close()

    cleanup.append(close_pages)
    return view.LiveReads(
        channel, lambda day: view.build_context(setup, day), _out, cleanup=cleanup, stop=stop
    )


def _outlook_parts(  # noqa: PLR0913, PLR0917  # pragma: no cover - the files, the host and AWS
    config: PredictConfig,
    path: Path,
    host: Host | None,
    mode: Mode,
    outlook_mode: OutlookMode,
    read_history: Callable[..., list[NwsAlert]],
) -> dict[str, Any]:
    """The outlook's parts of a pass (:func:`outlook_parts`, over the real readers)."""
    from snowlight.predict.inputs import PRODUCT_EVENTS  # noqa: PLC0415

    def parts() -> dict[str, Any]:
        budget = Budget()

        def product_history(start: datetime, end: datetime) -> Sequence[NwsAlert]:
            return read_history(start, end, events=PRODUCT_EVENTS, before=budget.left)

        read = _outlook_model(path, host, mode)
        read()  # read now: a file that does not read turns the outlook off, never a pass dark
        return {
            "outlook_model": read,
            "outlook_forecast": _outlook_reader(config, budget),
            "outlook_newest": _outlook_newest() if outlook_mode is OutlookMode.ON else None,
            "outlook_learned": _outlook_learned(path, host, mode),
            "outlook_budget": budget,
            "product_history": product_history,
        }

    return outlook_parts(outlook_mode, parts)


def outlook_parts(outlook_mode: OutlookMode, parts: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    """The outlook's parts of a pass: none with it off; with it shadow or on, ``parts()``, or,
    when any of them fails to build (a missing ``model-f.json.gz``, a host that does not read,
    anything), a warning and the outlook off. Only the outlook's own inputs are built here, so
    nothing of the outlook can stop a run before its first pass."""
    if outlook_mode is OutlookMode.OFF:
        return {"outlook_mode": OutlookMode.OFF}
    try:
        found = parts()
    except Exception as error:  # any failure of the outlook's inputs
        _warn(f"outlook {outlook_mode.value}: {type(error).__name__}: {error}: the outlook is off")
        return {"outlook_mode": OutlookMode.OFF}
    return {"outlook_mode": outlook_mode, **found}


def _load_heights(args: argparse.Namespace) -> Loaded:  # pragma: no cover - the release
    """The pinned elevation table (:mod:`snowlight.predict.heights`), or none, said why."""
    from snowlight.predict.inputs import client  # noqa: PLC0415

    def get(url: str) -> bytes:
        try:
            with client() as http:
                response = http.get(url)
        except httpx.HTTPError as error:
            raise OSError(type(error).__name__) from error
        if response.status_code != httpx.codes.OK:
            raise OSError(f"HTTP {response.status_code}")
        return response.content

    loaded = load_pinned(load_pins(args.elevation_pins), args.elevation_cache, get)
    if loaded.table is None:
        _warn(f"predict: {loaded.problem}: no school's height is known")
    else:
        _out(
            f"predict: elevation table of {len(loaded.table.rows):,} schools "
            f"({loaded.table.unknown:,} with no height)"
        )
    return loaded


def _live_forecast(
    config: PredictConfig,
) -> Callable[[ServeModel, tuple[date, ...], datetime], Forecasts]:  # pragma: no cover - AWS
    """Reads the NDFD runs from AWS for each pass, each run's values once (kept between
    passes), with the history's reader (:mod:`snowlight.predict.forecast_live`) inside the
    pass's :data:`~snowlight.predict.outlook_live.ADJUST_SECONDS`."""
    from snowlight.predict import forecast_live  # noqa: PLC0415

    budget = Budget(seconds=ADJUST_SECONDS)
    fetcher = _forecast_fetcher(budget)
    cache: dict[tuple[datetime, date], forecast_history.RunValues] = {}
    built: dict[object, tuple[forecast_history.Schools, dict[str, int]]] = {}

    def read(model: ServeModel, days: tuple[date, ...], now: datetime) -> Forecasts:
        budget.start()
        stamp = model.directory.stamp
        if stamp not in built:
            built.clear()
            cache.clear()
            schools = forecast_history.deciding_schools(model.directory, model.artifact)
            index = {leaid: i for i, leaid in enumerate(model.directory.district_ids)}
            built[stamp] = (schools, index)
        schools, index = built[stamp]
        listings = forecast_history.Listings(fetcher.get)

        def runs_for(day: date) -> list[ndfd.Run] | None:
            around = listings.around(day)
            if around.error is not None:
                return None
            return list(ndfd.assemble_runs(around.listed).runs)

        reader = forecast_live.run_reader(schools, fetcher.opener(), cache)
        return forecast_live.forecasts(
            schools,
            index,
            days,
            now,
            runs_for,
            reader,
            config.weather.covered_share,
        )

    return read


class NightReader:
    """The night chart's reads for a pass (:attr:`Pass.night`): each district's deciding
    schools (the reasons' rule, :func:`forecast_history.deciding_schools`, built once per
    directory) and the blend at them from one cycle (``read``: the NBM reader's). Only the
    districts whose every deciding school is on the blend's grid (the contiguous states) are
    read for, and only they open the fetch gate (:meth:`charting`). ``start``: called once at
    the start of each pass's reads (the reads' time budget, :class:`snowlight.predict.nbm.
    Budget`)."""

    def __init__(
        self,
        read: ReadBlend,
        max_age: timedelta,
        start: Callable[[], None] | None = None,
        faults: Mapping[str, ReadBlend] | None = None,
    ) -> None:
        self._read = read
        self._max_age = max_age
        self._start = start
        self._faults = dict(faults or {})
        """GC4's reader faults (``frozen_listing``, ``bad_host``): the reads a pass injecting
        one makes instead (shadow only)."""
        self._built: dict[object, tuple[Points, npt.NDArray[np.bool_]]] = {}

    def _points(self, model: ServeModel) -> tuple[Points, npt.NDArray[np.bool_]]:
        stamp = model.directory.stamp
        if stamp not in self._built:
            self._built.clear()
            schools = forecast_history.deciding_schools(model.directory, model.artifact)
            index = {leaid: i for i, leaid in enumerate(model.directory.district_ids)}
            deployed = np.array([index[leaid] for leaid in schools.districts], dtype=np.int64)
            district = deployed[schools.district]
            off = np.unique(district[~nbm.cells(schools.lat, schools.lon).inside])
            keep = ~np.isin(district, off)
            charting = np.zeros(len(model.directory.district_ids), dtype=np.bool_)
            charting[np.unique(district[keep])] = True
            self._built[stamp] = (
                Points(schools.lat[keep], schools.lon[keep], district[keep]),
                charting,
            )
        return self._built[stamp]

    def charting(self, model: ServeModel) -> npt.NDArray[np.bool_]:
        """Each deployed district: whether its every deciding school is on the blend's grid."""
        return self._points(model)[1]

    def __call__(
        self, model: ServeModel, days: frozenset[date], now: datetime, *, fault: str | None = None
    ) -> NightValues:
        points, _charting = self._points(model)
        if self._start is not None:
            self._start()
        read = self._faults.get(fault, self._read) if fault is not None else self._read
        return night_values(points, model.time_zone, days, now, read=read, max_age=self._max_age)


def night_reader(
    read: ReadBlend,
    max_age: timedelta,
    start: Callable[[], None] | None = None,
    faults: Mapping[str, ReadBlend] | None = None,
) -> NightReader:
    """The night chart's reads for a pass (:class:`NightReader`)."""
    return NightReader(read, max_age, start, faults)


def blend_night(
    client: httpx.Client,
    serve: ServeSettings,
    budget: nbm.Budget,
    *,
    sleep: Callable[[float], None] = time.sleep,
) -> NightReader:
    """The blend from AWS for each pass that opens the gate: the client's User-Agent, each
    request and decode inside the pass's time ``budget`` (started once per pass; with ``on``,
    cut to ``serve.chart_hold_seconds``, the most the reads may hold a pass back before it
    publishes) with two tries and short timeouts (:class:`snowlight.predict.nbm.NbmHttp`), each
    (cycle, hour) read once and kept between passes."""
    client.timeout = nbm.READ_TIMEOUT
    if serve.chart == "on":
        budget.seconds = min(budget.seconds, serve.chart_hold_seconds)
    http = nbm.NbmHttp(client, budget, sleep=sleep)
    reader = nbm.NbmReader(http.get, http.ranged, budget.check)
    cap = timedelta(minutes=serve.chart_nbm_max_age_minutes)
    faults: dict[str, ReadBlend] = {}
    if serve.chart_fault != "none":  # shadow only (config): GC4's reader faults
        spent = nbm.Budget(seconds=0.0, clock=budget.clock, until=-math.inf)
        slow = nbm.NbmHttp(client, spent, sleep=sleep)
        faults = {
            "frozen_listing": frozen_read(reader, serve),
            "bad_host": nbm.NbmReader(
                _bad_host(http.get), _bad_host(http.ranged), budget.check
            ).read,
            "nbm_slow": nbm.NbmReader(slow.get, slow.ranged, spent.check).read,
        }
    return night_reader(reader.read, cap, budget.start, faults)


def _live_night(config: PredictConfig) -> NightReader:  # pragma: no cover - AWS
    """The blend from AWS (:func:`blend_night`), with the pipeline's User-Agent and TLS check
    on a client whose every lookup, connect and socket read ends at the pass's budget
    (:func:`snowlight.predict.nbm.bounded_client`)."""
    budget = nbm.Budget()
    client = nbm.bounded_client(
        budget,
        headers={"User-Agent": inputs.USER_AGENT},
        verify=inputs.verify(),
        proxy=nbm.env_proxy(),
    )
    return blend_night(client, config.serve, budget)


def frozen_read(reader: nbm.NbmReader, serve: ServeSettings) -> ReadBlend:
    """GC4's frozen listing: the reader's reads with every file posted within the cap and a
    minute hidden, so no cycle counts (``nbm_stale``)."""
    frozen = timedelta(minutes=serve.chart_nbm_max_age_minutes + 1)
    return functools.partial(reader.read, frozen=frozen)


def _bad_host[T](call: Callable[[str], T]) -> Callable[[str], T]:
    """GC4's bad host: ``call`` with every blend URL sent to a host that never resolves
    (:data:`snowlight.predict.nbm.BAD_HOST`), so every read fails (``nbm_unreadable``)."""

    def moved(url: str) -> T:
        return call(url.replace(nbm.BUCKET_ROOT, nbm.BAD_HOST, 1))

    return moved


def _outlook_model(
    path: Path, host: Host | None, mode: Mode
) -> Callable[[], tuple[artifact_module.ModelArtifact, Outlook]]:  # pragma: no cover - the file
    """Reads the v3 rates and ``T`` (``data/predict/model-f.json.gz``) once, with the live cases
    S7-L swapped in (``predictions/outlook/learned.json`` on the host, when it was made over
    this artifact and reads)."""
    from snowlight.predict import outlook as outlook_module  # noqa: PLC0415

    found: list[tuple[artifact_module.ModelArtifact, Outlook]] = []

    def read() -> tuple[artifact_module.ModelArtifact, Outlook]:
        if not found:
            data = path.read_bytes()
            rates = outlook_module.read_rates(path)
            _rates, table = outlook_module.read_artifact(path)
            learned = None
            if host is not None and mode.key is not None:
                key = f"{mode.key.split('/', 1)[0]}/{ol.LEARNED_PATH}"
                try:
                    learned = host.read(key)
                except PublishError as error:
                    _warn(f"{key} unreadable ({error}); the committed outlook serves")
            table, why = ol.served_outlook(table, learned, artifact_module.sha256_of(data))
            if why is not None:
                _warn(f"outlook: {why}")
            found.append((rates, table))
        return found[0]

    return read


def _outlook_learned(
    path: Path, host: Host | None, mode: Mode
) -> artifact_module.Learned | None:  # pragma: no cover - the live host
    """The v3 rates' learned file on the host, when it was made over this ``model-f.json.gz``
    and reads (else ``None`` and why)."""
    key = mode.key
    if host is None or key is None:
        return None
    where = f"{key.split('/', 1)[0]}/{ol.RATES_LEARNED_PATH}"
    try:
        data = host.read(where)
    except PublishError as error:
        _warn(f"{where} unreadable ({error}); the committed v3 rates")
        return None
    found, why = learn.read_learned(data, artifact_module.sha256_of(path.read_bytes()))
    if why is not None:
        _warn(f"outlook: {why}; the committed v3 rates")
    return found


def _forecast_fetcher(budget: Budget) -> forecast_history.Fetcher:
    """The NDFD's fetcher for the passes: short request limits, few tries, and everything it asks
    AWS for inside ``budget``. Every lookup, connect, TLS handshake, socket read and wait ends by
    then (:func:`snowlight.predict.nbm.bounded_client`), so a host that is silent, drips its
    headers, its body or a redirect, or never takes the connection holds a pass no longer."""
    http = nbm.bounded_client(
        budget.remaining,
        headers={"User-Agent": inputs.USER_AGENT},
        verify=inputs.verify(),
        proxy=nbm.env_proxy(ndfd.AWS_ROOT),
    )

    def before() -> None:
        """No request starts past the time, and a silent host gets only what is left of it."""
        budget.check()
        http.timeout = budget.timeout()

    def sleep(seconds: float) -> None:
        time.sleep(min(seconds, max(budget.remaining(), 0.0)))

    return forecast_history.Fetcher(
        http, attempts=READ_ATTEMPTS, before=before, left=budget.remaining, sleep=sleep
    )


def _outlook_reader(config: PredictConfig, budget: Budget) -> ReadForecast:
    """Reads the NDFD runs from AWS for the outlook (:func:`~snowlight.predict.outlook_live.
    forecast_reader`), all of it inside ``budget`` (:func:`_forecast_fetcher`)."""
    return forecast_reader(_forecast_fetcher(budget), config.weather.covered_share)


def _adjust_reader(
    config: PredictConfig,
) -> Callable[[ServeModel, tuple[date, ...], datetime], Forecasts]:
    """Reads the NDFD runs from AWS for the forecast adjustment (advisory-sane L5,
    :func:`~snowlight.predict.outlook_live.settled_reader`): the outlook's short request limits
    and few tries, everything (:func:`_forecast_fetcher`) inside the pass's
    :data:`~snowlight.predict.outlook_live.ADJUST_SECONDS`, the day listings once a pass, and
    each school day of the pass: the newest run before its class snapshot, the snapshot's from
    then on."""
    budget = Budget(seconds=ADJUST_SECONDS)
    fetcher = _forecast_fetcher(budget)
    return settled_reader(
        forecast_reader(fetcher, config.weather.covered_share, prune_reads), budget
    )


def _high_reader(config: PredictConfig) -> ReadHighs | None:
    """Reads the forecast highs of the days right after a winter closing from AWS
    (:class:`~snowlight.predict.forecast_high.HighReader`), with the forecast adjustment's short
    request limits and few tries, all of it inside the pass's :data:`~snowlight.predict.
    forecast_high.HIGH_SECONDS` (:func:`_forecast_fetcher`). ``None`` where
    ``model.day_after_high`` is off."""
    by_high = config.model.day_after_high
    if by_high is None or by_high.serve != "on":
        return None
    budget = Budget(seconds=HIGH_SECONDS)
    fetcher = _forecast_fetcher(budget)
    return HighReader(fetcher.get, fetcher.opener(), config.weather.covered_share, budget)


NEWEST_SECONDS: Final = 15.0
"""The most the question between passes (:func:`_outlook_newest`) may take: a few listing pages of
about 130 KB, as long as the forecast highs' read, which lists too, is given."""


def _outlook_newest() -> Callable[[datetime], datetime | None]:
    """The newest complete NDFD run that counts at a moment, from the AWS day listings (the
    previous UTC day's too, for the first hours after 00Z); ``None`` when they do not list, or
    not in :data:`NEWEST_SECONDS`."""
    budget = Budget(seconds=NEWEST_SECONDS)
    fetcher = _forecast_fetcher(budget)

    def newest(now: datetime) -> datetime | None:
        budget.start()
        around = forecast_history.Listings(fetcher.get).around(now.astimezone(UTC).date())
        if around.error is not None:
            return None
        run = ndfd.newest_run(list(ndfd.assemble_runs(around.listed).runs), now)
        return None if run is None else run.time

    return newest


def _make_notifier(  # pragma: no cover - the real world
    env: Mapping[str, str], host: Host | None, mode: Mode
) -> Callable[[PredictionsFile, DeployedDirectory, datetime], str] | None:
    """The chance notifier (docs/notify.md), or ``None`` without the Cloudflare secrets or
    off the live root."""
    from snowlight.notify.cli import chance_notifier  # noqa: PLC0415
    from snowlight.notify.cli import make_client as notify_client  # noqa: PLC0415

    key = mode.key
    if host is None or key is None or mode is not Mode.ON:
        return None
    closings_key = f"{key.split('/', 1)[0]}/live/closings.json"
    notifier = chance_notifier(
        env,
        notify_client(),
        closings=lambda: host.read(closings_key),
        parse=functools.partial(host_files.closings, where=closings_key),
    )
    if notifier is None:
        _out("predict: no Cloudflare secrets: no notification is sent")
    return notifier


def served_learned(
    host: Host | None, mode: Mode, archive_sha256: str
) -> artifact_module.Learned | None:
    """The learned file on the host the serving pass uses with the committed model, or
    ``None`` (none there, unreadable, or made over another committed model: the committed
    model alone serves, and the reason is warned)."""
    key = mode.key
    if host is None or key is None:
        return None
    path = f"{key.split('/', 1)[0]}/{learn.LEARNED_PATH}"
    try:
        data = host.read(path)
    except PublishError as error:
        _warn(f"{path} unreadable ({error}); serving the committed model")
        return None
    found, why = learn.read_learned(data, archive_sha256)
    if why is not None:
        _warn(f"{why}; serving the committed model")
    return found


def own_levels(config: PredictConfig) -> Mapping[str, state_levels.StateCounts]:
    """The records of the states whose own level is switched on (``own_part.state_level``), from
    the pinned file of the checkout: none where no state is, or where the file can't be used
    (said in one loud line)."""
    return state_levels.load(config.own_part, _warn, own_part.FOLDER)


def own_parts(
    config: PredictConfig, host: Host | None, mode: Mode, root: Path | None = None
) -> OwnParts | None:
    """Each district's own history for this run's levels (docs/predict.md, "Each district's own
    history"): the pinned file of the checkout, with this winter's finished storms from the host's
    labels (``predictions/learn.json``, read here once: a run is one night at the most). ``None``
    where ``own_part.serve`` is 0, or the file can't be used (said in one loud line). Labels that
    do not read leave the file alone, and are said."""
    settings = config.own_part
    file = own_part.load(settings, _warn, root or own_part.FOLDER) if settings.on else None
    if file is None:
        return None
    store: learn.LearnStore | None = None
    key = mode.key
    if host is not None and key is not None:
        path = f"{key.split('/', 1)[0]}/{learn.LEARN_PATH}"
        try:
            data = host.read(path)
            store = None if data is None else learn.LearnStore.from_bytes(data)
        except (PublishError, ValueError) as error:
            _warn(
                f"own part: {path} unreadable ({type(error).__name__}): none of this winter's "
                "storms are in"
            )
    excluded = frozenset(config.each_school.own_excluded)
    known = own_part.standings(file)

    def parts(directory: DeployedDirectory, today: date) -> own_part.Parts:
        ids = directory.district_ids
        winter = own_winter.of_winter(known, store, ids, directory.points, excluded, today)
        _out(f"predict: {winter.line()}")
        return own_part.parts_of(ids, winter.known, excluded)

    return parts


def served_switch(  # noqa: PLR0913 - the config, the host, the mode, the key, the date, the folder
    config: PredictConfig,
    host: Host | None,
    mode: Mode,
    model_sha256: str,
    *,
    today: date | None = None,
    folder: Path = frozen.FOLDER,
) -> live_switch.Served:
    """The live switch's arms this run serves, read from the host's ``switch.json``
    (:func:`live_switch.served_arms`): the committed default for each term on any doubt, one
    line each (a warning where the state is unreadable, invalid or not its replay).

    ``today``: the run's UTC date (now's by default). A state behind the frozen record's
    marker in ``folder`` (the step's last read-back: a host replica that has not caught up)
    is read once more; one still behind is served as read, with one warning."""
    key = mode.key
    data: bytes | None = None
    why: str | None = None
    late: date | None = None
    marker = frozen.read_marker(folder)
    if host is None or key is None:
        why = "publishing is off"
    else:
        path = f"{key.split('/', 1)[0]}/{live_switch.SWITCH_PATH}"
        try:
            data = host.read(path)
            if live_switch.behind(config, data, marker) is not None:
                data = host.read(path)
                late = live_switch.behind(config, data, marker)
        except PublishError as error:
            why = f"::warning::{live_switch.SWITCH_PATH} unreadable ({type(error).__name__})"
    found = live_switch.served_arms(
        config, data, model_sha256, today=today or datetime.now(UTC).date(), why=why
    )
    lines = list(found.lines)
    if why is None and late is not None and marker is not None:
        was = "none" if late == date.min else late.isoformat()
        lines.append(
            f"::warning::switch: {live_switch.SWITCH_PATH} is behind the step's read-back "
            f"(through {was}, the frozen marker {marker.isoformat()}): served as read"
        )
    for line in lines:
        if line.startswith("::warning::"):
            _warn(line.removeprefix("::warning::"))
        else:
            _out(f"predict: {line}")
    return found


def run_once(
    args: argparse.Namespace, env: Mapping[str, str] | None = None
) -> int:  # pragma: no cover
    """Run ``predict once``. With ``serve.memory_checks`` on, the pass's own read judges the
    chain before the state is saved (``chain_after``), as a loop's pass does."""
    environment = dict(os.environ) if env is None else env
    try:
        run = make_pass(args, environment)
    except (ConfigError, ValueError, OSError) as error:
        _err(f"predict once: error: {error}")
        return 1
    if not run.config.serve.memory_checks:
        run.state.memory_taken = run.state.checked_at = None
    try:
        code = safe_pass(run, grid=True)
        chain_after(run.state, run._feed_seen)
        save_state(args.state, run.state)
    finally:
        if run.live_reads is not None:
            run.live_reads.close()
        if run.trial is not None:
            run.trial.close()
    return code


def parse_until(text: str, now: datetime) -> datetime:
    """``+330m`` / ``+5h`` from now, or an ISO 8601 moment with its offset.

    Raises:
        ValueError: neither.
    """
    match = re.fullmatch(r"\+(\d+)([mh])", text)
    if match:
        amount = int(match[1])
        return now + (timedelta(minutes=amount) if match[2] == "m" else timedelta(hours=amount))
    moment = datetime.fromisoformat(text)
    if moment.tzinfo is None:
        raise ValueError(f"no UTC offset in {text!r}")
    return moment


def next_grid(now: datetime, minutes: tuple[int, ...]) -> datetime:
    """The next moment after ``now`` whose minute is on the grid."""
    base = now.replace(second=0, microsecond=0)
    for step in range(1, 61 * 2):
        moment = base + timedelta(minutes=step)
        if moment.minute in minutes:
            return moment
    raise ValueError("an empty grid")


@dataclass(slots=True)
class Loop:
    """The loop's clock and sleep (tests replace them)."""

    now: Callable[[], datetime] = field(default=lambda: datetime.now(UTC))
    sleep: Callable[[float], None] = time.sleep
    head: Callable[[], str | None] | None = None
    """The commit at the head of the branch this run is on (:func:`head_reader`); ``None``
    back: not known. ``None``: never asked, and the loop never ends early."""
    commit: str | None = None
    """The commit this run started on (``GITHUB_SHA``)."""


def safe_pass(run: Pass, *, grid: bool) -> int:
    """:func:`one_pass`, with any error it did not foresee counted as a dark pass (the loop
    goes on; the old file ages out on its own).

    It also keeps whether a dark pass's cause is one newer code may cure
    (``run._newer_code``): an error no one foresaw is; a pass that went dark on its own says so
    itself (:func:`_serve_pass`), and every other dark exit is not."""
    run._newer_code = False
    run._served_at = None
    try:
        return one_pass(run, grid=grid)
    except Exception as error:
        run._newer_code = True
        _err(f"predict: dark (unexpected {type(error).__name__}: {error})")
        return EXIT_DARK


HEAD_SECONDS: Final = 10.0
"""The branch head question waits this long at most, once, and is never tried again."""
HEAD_TIMEOUT: Final = httpx.Timeout(HEAD_SECONDS, connect=5.0)
GITHUB_API: Final = "https://api.github.com"
_COMMIT: Final = re.compile(r"[0-9a-f]{40}")
_HEAD_SAID: Final[set[str]] = set()
"""Holds one entry once the branch head's failure to answer was said (once per process)."""


def branch_head(
    http: httpx.Client, repository: str, branch: str, token: str, *, api: str = GITHUB_API
) -> str | None:
    """The commit at the head of ``branch``: one GET of GitHub's API with the job's own
    built-in token, no retry. Anything but a 200 that names a 40-hex commit is ``None``, never
    an error, with one warning per process (no token, header or body is ever printed)."""
    url = f"{api.rstrip('/')}/repos/{repository}/git/ref/heads/{quote(branch, safe='/')}"
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Authorization": f"Bearer {token}",
    }
    try:
        response = http.get(url, headers=headers, timeout=HEAD_TIMEOUT)
        if response.status_code != httpx.codes.OK:
            why = f"HTTP {response.status_code}"
        else:
            found = response.json()
            sha = found["object"]["sha"] if isinstance(found, dict) else None
            if isinstance(sha, str) and _COMMIT.fullmatch(sha):
                return sha
            why = "not a commit id"
    except Exception as error:  # the question never touches the run
        why = type(error).__name__
    if not _HEAD_SAID:
        _HEAD_SAID.add("said")
        _warn(f"predict: the branch head did not answer ({why}): the run goes on")
    return None


def head_reader(env: Mapping[str, str], http: httpx.Client) -> Callable[[], str | None] | None:
    """The question :attr:`Loop.head` asks, or ``None`` (nothing is ever asked) unless this
    is a GitHub job on a branch: ``GITHUB_SHA`` (40 hex), ``GITHUB_REPOSITORY``,
    ``GITHUB_REF_NAME`` and ``GITHUB_TOKEN`` are set and ``GITHUB_REF_TYPE`` is ``branch``.
    Only the job's built-in token is sent: the live host's token is never read here."""
    repository = env.get("GITHUB_REPOSITORY", "")
    branch = env.get("GITHUB_REF_NAME", "")
    token = env.get("GITHUB_TOKEN", "")
    if (
        not _COMMIT.fullmatch(env.get("GITHUB_SHA", ""))
        or not repository
        or not branch
        or not token
        or env.get("GITHUB_REF_TYPE") != "branch"
    ):
        return None
    api = env.get("GITHUB_API_URL") or GITHUB_API
    return functools.partial(branch_head, http, repository, branch, token, api=api)


def head_line(commit: str, head: str | None) -> str:
    """The start-up line: the commit this run is on, and the branch head beside it."""
    if head is None:
        return f"predict run: on {commit[:7]}; the branch head did not answer"
    if head == commit:
        return f"predict run: on {commit[:7]}, the branch head"
    return f"predict run: on {commit[:7]}; the branch head is {head[:7]}"


def _pass_times(  # noqa: PLR0913 - one pass's line
    run: Pass, number: int, began: datetime, ended: datetime, *, grid: bool, dark: bool
) -> str:
    """The start of a pass's line: its number in this run, grid or extra, ok or dark, the
    seconds its serving part took and the seconds the live view took after it (neither below
    0; a pass that raised before its view: all of it is the first, the second 0.0)."""
    served = run._served_at
    took = max(0.0, ((ended if served is None else served) - began).total_seconds())
    view = 0.0 if served is None else max(0.0, (ended - served).total_seconds())
    how = "dark" if dark else "ok"
    kind = "grid" if grid else "extra"
    return f"predict: pass {number} ({kind}) {how} in {took:.1f} s, the live view {view:.1f} s more"


def _ends_early(serve: ServeSettings, row: int, clock: Loop) -> bool:
    """Whether the loop ends now for a newer branch head (see :func:`loop`): the row has
    reached ``serve.restart_after_dark``, and the head, asked once, answers and is not this
    run's commit. It says so when it does."""
    if serve.restart_after_dark <= 0 or row < serve.restart_after_dark:
        return False
    if clock.head is None or not clock.commit:
        return False
    try:
        head = clock.head()
    except Exception:  # no answer changes nothing
        return False
    if head is None or head == clock.commit:
        return False
    _out(
        f"predict run: ending early: {row} dark passes since the last good pass that newer "
        f"code may cure; the branch head {head[:7]} is not this run's {clock.commit[:7]}"
    )
    return True


def loop(  # noqa: PLR0912, PLR0915 - the passes, the checks and their saves, in one loop
    run: Pass, until: datetime, clock: Loop, save: Callable[[State], None]
) -> int:
    """Passes on the grid and when the alerts change, until ``until``.

    * A pass on every grid minute (:07 and :37): the loop sleeps until the next check or the
      next grid minute, whichever comes first, so grid passes do not drift.
    * Between them, every ``check_minutes`` from the last check's start (a long pass checks
      again at once): a pass when the alerts differ from the ones the last good pass was made
      from, or when the last pass went dark (try again), at most one per ``min_gap_minutes``.
    * The state is saved after every pass.
    * Each pass prints one line as it ends: its number in this run, grid or extra, ok or dark,
      the seconds its serving part took and the seconds the live view took after it.
    * **The early end** (predict-next ON-AIR). A dark pass whose cause newer code may cure
      (``run._newer_code``: a file of ours this code cannot read, our own file not validating,
      an unforeseen error) adds one to a row; a good pass sets the row back to 0; a dark pass
      of any other cause (the feed, the upload, a host read error, ...) neither counts nor
      resets. After a counted pass whose state saved, once the row has reached
      ``serve.restart_after_dark`` (0: never), the branch head is asked once
      (:attr:`Loop.head`); when it answers and is not this run's commit, the loop ends, and
      the workflow's successor step starts the next run on the head. The same head, no answer
      or a state that did not save change nothing: the next counted dark pass asks again.
    * **The checks' proof** (predict-next MEMORY-GAP, ``serve.memory_checks``). Each check
      that read the feed may prove the memory whole (``memory_checked``), so a pass whose
      history read fails can go on from it (``remember``). A read, a check's or a pass's own,
      that saw what the memory has not taken, or a check's read whose digest raised, breaks
      the chain (``chain_after``) unless the pass of that same check (for a pass's own read,
      that pass) took exactly that in, and the break is saved at the read (``keep_break``), so
      a run that dies after it hands on no chain. With the switch on, the state is saved once
      more at ``until``, so the successor starts from the last check; off, the run starts
      without either of the checks' keys.

    Returns the number of dark passes (each printed as it happens); the watchdog
    (``predict check``) judges whether the public file stayed fresh.
    """
    serve = run.config.serve
    dark = 0
    row = 0
    passes = 0
    retry = False
    last_pass: datetime | None = None
    grid_at = clock.now()
    run._save = save
    if not serve.memory_checks:
        run.state.memory_taken = run.state.checked_at = None
    while clock.now() < until:
        now = clock.now()
        on_grid = now >= grid_at
        changed = False
        seen: str | None = None
        if not on_grid:
            try:
                feed, _fresh = run.alerts()
                if serve.memory_checks:
                    seen = ""  # the read answered: a digest that raises breaks the chain
                changed = alerts_digest(live_events(feed)) != run.state.alerts_digest
            except Exception:
                changed = False
            else:
                if serve.memory_checks:
                    try:
                        seen = memory_checked(run.state, feed, now, serve)
                    except Exception:
                        seen = ""
            keep_break(run, seen)
        if not on_grid and not changed:
            changed = outlook_changed(run, last_pass, now)
        gap_ok = last_pass is None or now - last_pass >= timedelta(minutes=serve.min_gap_minutes)
        if on_grid or ((changed or retry) and gap_ok):
            began = clock.now()
            run._feed_seen = None
            run._check_seen = seen
            code = safe_pass(run, grid=on_grid)
            ended = clock.now()
            chain_after(run.state, seen, run._feed_seen)
            passes += 1
            retry = code == EXIT_DARK
            said = _pass_times(run, passes, began, ended, grid=on_grid, dark=retry)
            counted = retry and run._newer_code
            if retry:
                dark += 1
                _warn("a pass stayed dark; the next check tries again")
                row += 1 if counted else 0
                _out(f"{said}, {row} since the last good pass that newer code may cure")
            else:
                row = 0
                _out(said)
            saved = True
            try:
                save(run.state)
            except OSError as error:
                saved = False
                _warn(f"the state did not save: {error}")
            last_pass = now
            if on_grid:
                grid_at = next_grid(clock.now(), serve.grid_minutes)
            if counted and saved and _ends_early(serve, row, clock):
                return dark
        else:
            chain_after(run.state, seen)
        # The next check counts from this one's start, so a pass's time (and a shadow chart's
        # tail after it publishes) never moves the alert checks later (critic r2 S3).
        wake = min(now + timedelta(minutes=serve.check_minutes), grid_at, until)
        clock.sleep(max(1.0, (wake - clock.now()).total_seconds()))
    if serve.memory_checks:
        try:
            save(run.state)
        except OSError as error:
            _warn(f"the state did not save: {error}")
    return dark


PERIOD_HOURS: Final = 6
"""The forecast's snow and ice periods end every 6 hours (00, 06, 12, 18 UTC)."""


def outlook_changed(run: Pass, last: datetime | None, now: datetime) -> bool:
    """With the outlook on, whether a pass is due for it between grid passes (spec-f s. 7): a
    slot boundary or 05:00 passed in a district's zone since the last pass, a forecast period
    ended, or a newer forecast run counts than the last pass read. Never with the outlook off
    or shadow (their passes stay S7-L's), and never on an error (the grid passes stand)."""
    if run.outlook_mode is not OutlookMode.ON or last is None:
        return False
    try:
        if int(now.timestamp()) // (PERIOD_HOURS * 3600) != int(last.timestamp()) // (
            PERIOD_HOURS * 3600
        ):
            return True
        built = run._built
        zones = sorted(set(built[1].time_zone)) if built is not None else []
        days = pass_days(now, run.config)
        for zone in zones:
            for day in days:
                if slot_at(day, zone, last) != slot_at(day, zone, now):
                    return True
        if run.outlook_newest is not None:
            newest = run.outlook_newest(now)
            read = run.state.outlook_health.get("forecast_run")
            if newest is not None and newest.isoformat() != read:
                return True
    except Exception:
        return False
    return False


def _warn(text: str) -> None:
    prefix = "::warning::" if os.environ.get("GITHUB_ACTIONS") == "true" else "warning: "
    _err(prefix + text)


def run_loop(args: argparse.Namespace) -> int:  # pragma: no cover - the real world
    """Run ``predict run``."""
    env = dict(os.environ)
    try:
        until = parse_until(args.until, datetime.now(UTC))
        run = make_pass(args, env, ask_boundaries=True)
    except (ConfigError, ValueError, OSError) as error:
        _err(f"predict run: error: {error}")
        return 1
    http = inputs.client(seconds=HEAD_SECONDS)
    try:
        head = head_reader(env, http)
        commit = env.get("GITHUB_SHA")
        if head is not None and commit:
            _out(head_line(commit, head()))
        note_boundaries(run, datetime.now(UTC), env)
        clock = Loop(head=head, commit=commit)
        dark = loop(run, until, clock, lambda state: save_state(args.state, state))
    finally:
        http.close()
        if run.live_reads is not None:
            _out(run.live_reads.summary())
            run.live_reads.close()
        if run.trial is not None:
            run.trial.close()
    _out(f"predict run: done, {dark} dark passes")
    return 0


def run_blank(args: argparse.Namespace) -> int:  # pragma: no cover - the real host
    """Run ``predict blank``: set the hold, then put a file with no districts in ``v1/`` and
    ``v1-shadow/``. Every later upload is refused until ``predict release``."""
    env = dict(os.environ)
    try:
        run = make_pass(args, env)
        directory = run.directory()
        host = make_host(args, env)
    except (ConfigError, DarkError, ValueError, OSError) as error:
        _err(f"predict blank: error: {error}")
        return 1
    try:
        return blank(host, directory.stamp, run.config, datetime.now(UTC))
    except PublishError as error:
        _err(f"predict blank: error: {error}")
        return 1


def blank(host: Host, stamp: Any, config: PredictConfig, now: datetime) -> int:
    """Set the hold in both folders (a write of its own, first), then write the empty files.

    Raises:
        PublishError: the host failed (the hold may already be set).
    """
    keys = [key for mode in (Mode.ON, Mode.SHADOW) if (key := mode.key) is not None]
    host.write({hold_key(key): hold_file(now, set_hold=True, began=None) for key in keys})
    _out("predict blank: hold set")
    data = blank_file(stamp, pass_days(now, config), now)
    files = dict.fromkeys(keys, data)
    for key in keys:
        files.update(_stamp(key, data))
        files.update(_parts(key, data, (), ()))
    host.write(files)
    for key in keys:
        if host.read(key) != data:
            raise PublishError(f"read back {key}")
        _out(f"predict blank: {key}")
    return 0


def release(host: Host, now: datetime) -> int:
    """Clear the hold in both folders: the next pass publishes.

    Raises:
        PublishError: the host failed.
    """
    files: dict[str, bytes] = {}
    for mode in (Mode.ON, Mode.SHADOW):
        key = mode.key
        if key is None:
            continue
        before = host.read(hold_key(key))
        began = None
        if before is not None:
            try:
                began = LiveHold.from_bytes(before).held_at
            except (KeyError, TypeError, ValueError):
                began = None
        files[hold_key(key)] = hold_file(now, set_hold=False, began=began)
    host.write(files)
    _out("predict release: hold cleared")
    return 0


def run_release(args: argparse.Namespace) -> int:  # pragma: no cover - the real host
    """Run ``predict release``."""
    try:
        host = make_host(args, dict(os.environ))
        return release(host, datetime.now(UTC))
    except (ConfigError, PublishError, OSError) as error:
        _err(f"predict release: error: {error}")
        return 1


def parse_age(text: str) -> timedelta:
    """``45m`` or ``2h``.

    Raises:
        ValueError: neither.
    """
    match = re.fullmatch(r"(\d+)([mh])", text)
    if not match:
        raise ValueError(f"not an age: {text!r}")
    amount = int(match[1])
    return timedelta(minutes=amount) if match[2] == "m" else timedelta(hours=amount)


def check_file(data: bytes | None, now: datetime, max_age: timedelta) -> str | None:
    """Why the public file is not healthy, or ``None``."""
    if data is None:
        return "missing"
    try:
        found = PredictionsFile.from_json_bytes(data)
    except ValueError:
        return "invalid"
    if found.generated_at > now + timedelta(minutes=15):
        return "ahead"
    if now - found.generated_at > max_age:
        return f"stale ({found.generated_at.isoformat()})"
    if not found.districts:
        return "blank"
    return None


def run_check(args: argparse.Namespace) -> int:  # pragma: no cover - the live host
    """Run ``predict check``: 0 fresh, 3 stale, missing, invalid or blank."""
    from snowlight.predict.inputs import client  # noqa: PLC0415

    with client() as http:
        try:
            response = http.get(args.url, headers={"Cache-Control": "no-cache"})
            data = response.content if response.status_code == 200 else None  # noqa: PLR2004
        except Exception as error:
            _err(f"predict check: {type(error).__name__}")
            return EXIT_DARK
    problem = check_file(data, datetime.now(UTC), parse_age(args.max_age))
    if problem is not None:
        _err(f"predict check: {problem}")
        return EXIT_DARK
    _out("predict check: fresh")
    return 0


# --- learning -----------------------------------------------------------------------------------


@dataclass(slots=True)
class LearnRun:
    """Everything ``predict learn`` needs, as values and callables (tests replace them)."""

    config: PredictConfig
    host: Host
    prefix: str
    """``v1``, ``v1-shadow``, or the local folder's ``v1`` when publishing is off."""
    source: Any
    """The live days (:class:`snowlight.predict.live_labels.LiveSource`)."""
    model: ServeModel
    """The committed model alone, on the deployed directory (its districts, schools, zones)."""
    archive_sha256: str
    snapshots: Mapping[str, object]
    build: Callable[[artifact_module.Learned | None], ServeModel]
    now: datetime
    outlook_mode: OutlookMode = OutlookMode.OFF
    """``PREDICT_OUTLOOK``: shadow or on, the step also learns the outlook
    (:mod:`snowlight.predict.outlook_learn`)."""
    outlook_state: Mapping[str, object] = field(default_factory=dict)
    """The passes' outlook record (their private state)."""
    carried: Mapping[str, object] = field(default_factory=dict)
    """Which list has lit a school of which district, as the passes' private state holds it
    (:data:`snowlight.predict.morning_reads.Carried`)."""
    keep_carried: Callable[[Mapping[str, object]], bool] | None = None
    """Writes that record back into the private state (:func:`note_carried`); ``None``: nowhere."""
    cold_reads: Mapping[str, object] = field(default_factory=dict)
    """The districts read whole on each recent cold warning day, as the private state holds them
    (:func:`snowlight.predict.cold_days.read_days`)."""
    keep_cold_reads: Callable[[Mapping[str, object]], bool] | None = None
    """Writes them back into the private state; ``None``: nowhere."""
    cold_mornings: Mapping[str, object] = field(default_factory=dict)
    """How cold each district's recent mornings felt, as the private state holds it
    (:class:`snowlight.predict.cold_spell.Felt`)."""
    anchor: Anchor | None = None
    """The class anchor on the live labels, for the cold start's stop rule."""
    outlook: Callable[[], tuple[OutlookServe, str]] | None = None
    """The v3 rates on the deployed directory with the committed ``T``, and the artifact's
    SHA-256."""
    outlook_build: Callable[[artifact_module.Learned | None], ServeModel] | None = None
    """Builds the v3 rates' serving model with a learned file (or none): the v3 rates learn
    from the 05:00 record's labels under their own no-worse swap (spec-f s. 10)."""
    output: Path | None = None
    """The file ``GITHUB_OUTPUT`` names: :data:`LEARNED_UNCONFIRMED` is added to it when the
    model's new version (``learned.json``) was written and its read-back did not confirm it
    (the workflow's issue then says so, not that the model kept its last version)."""


LEARNED_UNCONFIRMED: Final = "learned=unconfirmed"
"""The learn step's output when ``learned.json`` was written and not confirmed."""


def learn_once(run: LearnRun) -> int:
    """One learning run (:mod:`snowlight.predict.learn`): 0 swapped or nothing to change,
    :data:`~snowlight.predict.learn.EXIT_KEPT` kept because the refit was worse, 1 an error
    (nothing written, or files written and not confirmed by their read-back: a read that never
    gave the bytes written, or a read that failed; with ``learned.json`` among them,
    :data:`LEARNED_UNCONFIRMED` goes to :attr:`LearnRun.output`)."""
    store_key = f"{run.prefix}/{learn.LEARN_PATH}"
    reading_key = f"{run.prefix}/{learn.READING_PATH}"
    learned_key = f"{run.prefix}/{learn.LEARNED_PATH}"
    try:
        stored = run.host.read(store_key)
        held = run.host.read(reading_key)
        store = learn.LearnStore.empty() if stored is None else learn.LearnStore.from_bytes(stored)
    except (PublishError, ValueError) as error:
        _err(f"predict learn: error: {store_key} cannot be read ({type(error).__name__}): "
             "nothing is changed")  # fmt: skip
        return 1
    try:
        current, why = learn.read_learned(run.host.read(learned_key), run.archive_sha256)
    except PublishError as error:
        _err(f"predict learn: error: {learned_key} cannot be read ({error}): nothing is changed")
        return 1
    if why is not None:
        _out(f"predict learn: {why}; the served model is the committed one")
    try:
        labeled = learn.label_days(
            store, held, run.source, learn.directory_of(run.model), run.snapshots, run.config,
            run.now,
        )  # fmt: skip
    except (PublishError, sqlite3.Error, ValueError, OSError) as error:
        _err(f"predict learn: error: the live days cannot be read ({type(error).__name__}): "
             "nothing is changed")  # fmt: skip
        return 1
    labeling = labeled.labeling
    for line in labeled.lines:
        _out(f"predict learn: {line}")
    for reason, count in sorted(labeling.skipped.items()):
        _out(f"predict learn: {count} school days not labeled: {reason}")
    if labeling.added:
        days = ", ".join(day.isoformat() for day in labeling.added)
        _out(f"predict learn: labeled the live days {days}")
    decision = learn.decide(
        labeling.store, current, run.build, run.archive_sha256, run.config, run.now
    )
    files: dict[str, bytes] = {
        key: data
        for key, data in zip((store_key, reading_key), labeled.files(store, held), strict=True)
        if data is not None
    }
    files.update(_morning_reads(run, labeling.store))
    _cold_learn(run)
    if decision.kind in ("swap", "reset") and decision.learned is not None:
        files[learned_key] = decision.learned.to_bytes()
    if files and not _written(run, files, learned_key):
        return 1
    _out(f"predict learn: {decision.why}")
    if run.outlook_mode is not OutlookMode.OFF:
        _learn_outlook(run, labeling.store)
    return learn.EXIT_KEPT if decision.kind == "keep" else 0


def _morning_reads(run: LearnRun, store: learn.LearnStore) -> dict[str, bytes]:
    """The districts read each morning (:mod:`snowlight.predict.morning_reads`), to write with
    the labels when a labeled day had no entry yet. Nothing here may stop the labels: a failure
    writes no entry, and the boards wait for it and then call no district open that day. A file
    that does not read is started again from the days still in reach. Which list shows which
    district is kept in the passes' private state beside it (:attr:`LearnRun.keep_carried`)."""
    key = f"{run.prefix}/{morning_reads.READS_PATH}"
    try:
        data = run.host.read(key)
        try:
            held = morning_reads.MorningReads.from_bytes(data)
        except ValueError:
            _warn(f"predict learn: {key} does not read: it starts again")
            held = morning_reads.MorningReads.empty()
        carried = morning_reads.carried_from(run.carried)
        kept = morning_reads.add_days(
            held, store.labeled(), run.source, learn.directory_of(run.model), run.config, run.now,
            carried,
        )  # fmt: skip
        if kept.carried != carried and run.keep_carried is not None:
            pairs = sum(len(leaids) for leaids in kept.carried.values())
            if run.keep_carried(morning_reads.carried_json(kept.carried)):
                _out(f"predict learn: {pairs} pairs of a list and a district it showed are kept")
            else:
                _out("predict learn: no pass state to keep which list showed which district in")
    except Exception as error:  # the labels and the served model never wait for it
        _warn(f"predict learn: the districts read each morning: {type(error).__name__}: no entry")
        return {}
    for why, count in sorted(kept.skipped.items()):
        _out(f"predict learn: {count} labeled days have no list of the districts read: {why}")
    if not kept.added:
        return {}
    days = ", ".join(day.isoformat() for day in kept.added)
    _out(f"predict learn: listed the districts read on {days}")
    return {key: kept.reads.to_bytes()}


def _cold_learn(run: LearnRun) -> None:
    """The cold start's part of the step, with ``cold_start`` on: the districts read whole on each
    recent day with a cold warning or a very cold morning, for the runs of cold days the passes tell
    (:func:`snowlight.predict.cold_days.read_days`), and the stop rule's counts by state, loud where
    it is met (:func:`snowlight.predict.cold_notes.stop_lines`). It never touches the labels."""
    if run.config.cold_start is None or run.config.cold_start.serve != "on":
        return
    try:
        directory = learn.directory_of(run.model)
        rule = cold_morning.line_of(run.config)
        size = len(directory.districts)
        also = (
            cold_spell.cold_days_in(run.cold_mornings, directory.content, size, rule)
            if rule is not None
            else ()
        )
        found = cold_days.read_days(
            run.cold_reads,
            run.source,
            directory,
            run.config,
            run.now,
            classes_on=lambda day: read_cli.classes_on(run.config, run.snapshots, directory, day),
            carried=run.carried,
            also=also,
        )
        if found != run.cold_reads and run.keep_cold_reads is not None:
            kept = run.keep_cold_reads(found)
            _out(
                f"predict learn: cold start: the districts read on {len(found)} cold days "
                + ("are kept" if kept else "have no pass state to be kept in")
            )
    except Exception as error:  # a run of cold days is then not known: no start is lowered by it
        _warn(f"predict learn: cold start: the districts read: {type(error).__name__}")
    try:
        line = None if run.anchor is None else run.anchor.settings.cold
        told = (
            () if run.anchor is None or line is None else stop_lines(run.anchor.labels.rows, line)
        )
        for item in told:
            (_warn if item.met else _out)(f"predict learn: {item.text}")
        if line is not None and not told:
            _out("predict learn: cold start: no known district-day on a first cold day yet")
    except Exception as error:
        _warn(f"predict learn: cold start: the stop rule could not be read: {type(error).__name__}")


def _written(run: LearnRun, files: Mapping[str, bytes], learned_key: str) -> bool:
    """Write the step's files and read them back; whether every one is confirmed. A write that
    fails is said as the served model is as it was; a file written and not confirmed is said
    with every file written, and with ``learned.json`` among them :data:`LEARNED_UNCONFIRMED`
    goes to the step's output (the served version may be the new one)."""
    try:
        run.host.write(files)
    except PublishError as error:
        _err(f"predict learn: error: {error}: the served model is as it was")
        return False
    unconfirmed = _not_read_back(run.host, files)
    if unconfirmed is None:
        return True
    _err(f"predict learn: error: {unconfirmed}")
    if learned_key in files and run.output is not None:
        try:
            with run.output.open("a", encoding="utf-8") as handle:
                handle.write(f"{LEARNED_UNCONFIRMED}\n")
        except OSError as error:
            _warn(f"predict learn: the step output did not write: {type(error).__name__}")
    return False


def _learn_outlook(run: LearnRun, store: learn.LearnStore) -> None:
    """The outlook's learning step (:mod:`snowlight.predict.outlook_learn`): it never changes
    the step's own outcome. An error before its write is warned and writes nothing; a write
    that fails is warned as not confirmed (a host that writes file by file may have written
    some); a file written that its read-back does not confirm is warned with the files written,
    its key and its reads. Its lines are said only when every file is confirmed."""
    try:
        if run.outlook is None:
            raise ServeError("no outlook model is given")
        serve, sha = run.outlook()
        step = outlook_step(run, store, serve, sha)
    except Exception as error:  # the outlook never touches the step's own outcome
        _warn(f"predict learn: outlook: {type(error).__name__}: nothing written")
        return
    try:
        if step.files:
            run.host.write(step.files)
    except Exception as error:  # the outlook never touches the step's own outcome
        _warn(f"predict learn: outlook: writing {_listed(step.files)} failed "
              f"({type(error).__name__}): none of it is confirmed written")  # fmt: skip
        return
    try:
        unconfirmed = _not_read_back(run.host, step.files)
    except Exception as error:  # the outlook never touches the step's own outcome
        unconfirmed = f"wrote its files but a read-back failed ({type(error).__name__})"
    if unconfirmed is not None:
        _warn(f"predict learn: outlook: {unconfirmed}")
        return
    for line in step.lines:
        _out(f"predict learn: {line}")


def _not_read_back(host: Host, files: Mapping[str, bytes]) -> str | None:
    """Read each file just written back as the passes do
    (:func:`~snowlight.live.publishers.read_back_until`: at once, then after 2, 4 and 8 s while
    GitHub's API still gives the file it held before the commit). ``None`` when every file reads
    back as written; else what the first that does not says, after every file written: the
    write went up either way, so it is never said as nothing written. A read that gives other
    bytes every time is a mismatch with each read; a read that raises is said as an error of
    the read itself (no later file is read)."""
    for key, data in files.items():
        name = "it" if len(files) == 1 else key
        try:
            back = read_back_until(host, key, data)
        except PublishError as error:
            return (f"wrote {_listed(files)} but reading {name} back failed with an error "
                    f"({error}), so it is not confirmed")  # fmt: skip
        if not back.confirmed:
            return (f"wrote {_listed(files)} but {name} did not read back as written "
                    f"({back.text()})")  # fmt: skip
    return None


def _listed(keys: Iterable[str]) -> str:
    """``a``, ``a and b``, ``a, b and c``."""
    names = list(keys)
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def _learn_v3_rates(
    run: LearnRun, record: Record, sha: str, step: ol.Step
) -> learn.LearnStore | None:
    """The v3 rates' S7-L (spec-f s. 10, (1)): the live days labeled under the 05:00 record's
    class (``predictions/outlook/learn.json``, with which rule read each day beside it, as the
    served model's store: :func:`snowlight.predict.learn.label_days`) and the refit swapped in
    under S7-L's own no-worse check (``predictions/outlook/learned-rates.json``, over
    ``model-f.json.gz``). Returns the store, or ``None`` when its file does not read (then
    nothing of it is written)."""
    if run.outlook_build is None:
        return None
    store_key = f"{run.prefix}/{ol.RATES_STORE_PATH}"
    reading_key = f"{run.prefix}/{ol.RATES_READING_PATH}"
    learned_key = f"{run.prefix}/{ol.RATES_LEARNED_PATH}"
    try:
        stored = run.host.read(store_key)
        store = learn.LearnStore.empty() if stored is None else learn.LearnStore.from_bytes(stored)
    except ValueError:
        step.lines.append("outlook: the v3 rates' labels do not read: nothing of them changes")
        return None
    held = run.host.read(reading_key)
    current, why = learn.read_learned(run.host.read(learned_key), sha)
    if why is not None:
        step.lines.append(f"outlook: v3 rates: {why}; the committed v3 rates")
    model = run.outlook_build(None)
    labeled = learn.label_days(
        store,
        held,
        run.source,
        learn.directory_of(model),
        ol.morning_snapshots(record),
        run.config,
        run.now,
    )
    labeling = labeled.labeling
    step.lines.extend(f"outlook: v3 rates: {line}" for line in labeled.lines)
    for key, data in zip((store_key, reading_key), labeled.files(store, held), strict=True):
        if data is not None:
            step.files[key] = data
    if labeling.added:
        step.lines.append(
            "outlook: v3 rates labeled " + ", ".join(day.isoformat() for day in labeling.added)
        )
    decision = learn.decide(labeling.store, current, run.outlook_build, sha, run.config, run.now)
    step.lines.append(f"outlook: v3 rates: {decision.why}")
    if decision.kind in ("swap", "reset") and decision.learned is not None:
        step.files[learned_key] = decision.learned.to_bytes()
    return labeling.store


def _host_record(run: LearnRun, model: ServeModel, step: ol.Step) -> Record:
    """The host's record with the passes' days taken in (written when it changed). A record of
    another directory content is carried over by LEAID (:func:`~snowlight.predict.
    outlook_record.carried`), so a new directory loses none of the days not yet counted."""
    content = learn.content_key(model.directory)
    record_key = f"{run.prefix}/{RECORD_PATH}"
    stored = run.host.read(record_key)
    try:
        kept = json.loads(stored) if stored else None
    except ValueError:
        kept = None
        step.lines.append("outlook: the host's record does not read: it starts again")
    leaids = tuple(model.directory.district_ids)
    host_record, moved = carried(kept, content, leaids)
    state_record, state_moved = carried(run.outlook_state, content, leaids, Record.read_any(kept))
    step.lines.extend(line for line in (moved, state_moved) if line is not None)
    record = merged(host_record, state_record, model.time_zone)
    record.leaids = leaids
    data = json.dumps(record.as_json(), sort_keys=True, separators=(",", ":")).encode()
    if data != stored:
        step.files[record_key] = data
    return record


def outlook_step(run: LearnRun, store: learn.LearnStore, serve: OutlookServe, sha: str) -> ol.Step:
    """What the outlook's learning step writes (see :mod:`snowlight.predict.outlook_learn`)."""
    step = ol.Step()
    model = serve.rates
    cases_key = f"{run.prefix}/{ol.CASES_PATH}"
    learned_key = f"{run.prefix}/{ol.LEARNED_PATH}"
    record = _host_record(run, model, step)
    found = run.host.read(cases_key)
    cases = ol.LiveCases.empty() if found is None else ol.LiveCases.from_bytes(found)
    cases, added = ol.count_days(cases, record, model.time_zone, serve.state_index, run.now)
    if added:
        step.files[cases_key] = cases.to_bytes()
        step.lines.append(
            "outlook: counted the live cases of " + ", ".join(d.isoformat() for d in added)
        )
    current: ol.LearnedOutlook | None = None
    held = run.host.read(learned_key)
    if held is not None:
        try:
            current = ol.LearnedOutlook.from_bytes(held)
        except ValueError:
            step.lines.append(
                "outlook: the learned T does not validate: judged against the committed T"
            )
        if current is not None and current.artifact_sha256 != sha:
            current = None
    rates_store = _learn_v3_rates(run, record, sha, step)
    rows = store.rows()
    if rates_store is not None and rates_store.days:
        rows = pl.concat([rows, rates_store.rows()]).unique(["district", "day"], keep="first")
    labels = ol.labels_of(rows, model.directory.district_ids)
    decision = ol.decide(
        serve.outlook, current, cases, sha, run.now, ol.e20_score(serve, record, labels)
    )
    step.lines.append(decision.why)
    if decision.kind == "swap" and decision.learned is not None:
        step.files[learned_key] = decision.learned.to_bytes()
        current = decision.learned
    served = ol.with_live(serve.outlook, current.days if current is not None else [])
    made = ol.report(serve, served, record, labels, run.now, run.model)
    report_key = f"{run.prefix}/{ol.REPORT_PATH}"
    if ol.report_changed(run.host.read(report_key), made):
        step.files[report_key] = json.dumps(made, sort_keys=True).encode()
    step.lines.append(ol.summary_line(made))
    return step


NO_STATE_WHERE: Final = (
    "no ledger in out/internal/live/state and no packed state in out/internal/live/store "
    "(the live loop's Actions cache, keys live-state-*)"
)


def live_state_folder(state: Path, store: Path, scratch: Path) -> Path | None:
    """The live ingest's state folder to read: ``state`` when it holds the row ledger (the
    box), else the packed state in ``store`` (the Actions cache) unpacked into ``scratch``,
    else ``None`` (no live day was read here).

    Raises:
        snowlight.live.state.StateError: the packed state is damaged.
    """
    from snowlight.live.state import ARCHIVE, unpack  # noqa: PLC0415

    if (state / LEDGER).is_file():
        return state
    packed = store / ARCHIVE
    if not packed.is_file():
        return None
    unpack(packed.read_bytes(), scratch)
    return scratch if (scratch / LEDGER).is_file() else None


EVIDENCE_SECONDS: Final = 30.0
"""Seconds ``predict evidence`` starts new writes for (the rest waits for the next run)."""
EVIDENCE_FOR: Final = 45.0
"""Seconds its push gives the Cloudflare API in all."""
EVIDENCE_ASK_FOR: Final = 15.0
"""Seconds it then gives the question of what both databases hold (the step's own limit is
2 minutes)."""


def _state_json(state: Path) -> dict[str, Any] | None:
    """The pass state at ``state`` as JSON; ``None`` when there is none or it does not read."""
    try:
        found = json.loads(state.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return found if isinstance(found, dict) else None


def snapshots_of(state: Path) -> dict[str, object]:
    """The weather-class snapshots of the pass state at ``state`` (none when it does not read)."""
    found = (_state_json(state) or {}).get("snapshots")
    return dict(found) if isinstance(found, dict) else {}


def tables_of(state: Path) -> dict[str, tuple[str, ...]]:
    """The district tables the pass state keeps until a database holds them."""
    found = (_state_json(state) or {}).get("tables")
    if not isinstance(found, dict):
        return {}
    return {
        str(key): tuple(str(leaid) for leaid in table)
        for key, table in found.items()
        if isinstance(table, list)
    }


def kept_of(state: Path) -> PredictKept:
    """What the pass state knows the evidence databases hold."""
    return PredictKept.of((_state_json(state) or {}).get("evidence"))


def note_kept(state: Path, known: PredictKept) -> bool:
    """Write ``known`` as the pass state's ``evidence`` entry, nothing else changed (the next
    pass reads it: :func:`snowlight.predict.live_labels.record_snapshots`). False, and nothing
    written, when the state does not read."""
    return _note(state, "evidence", known.as_json())


def note_carried(state: Path, carried: Mapping[str, object]) -> bool:
    """Write ``carried`` (:func:`snowlight.predict.morning_reads.carried_json`) as the pass
    state's ``carried`` entry, nothing else changed (the passes carry it along). False, and
    nothing written, when the state does not read."""
    return _note(state, "carried", dict(carried))


def _note(state: Path, key: str, value: object) -> bool:
    found = _state_json(state)
    if found is None:
        return False
    found[key] = value
    write_bytes_atomic(state, json.dumps(found, sort_keys=True).encode())
    return True


def ask_kept(  # noqa: PLR0913, PLR0917 - the store, what to ask of, what was known and when
    store: Any,
    snapshots: Mapping[str, object],
    contents: Iterable[str],
    known: PredictKept,
    now: datetime,
    seconds: float | None = None,
) -> PredictKept:
    """``known`` with the databases' answer of which snapshots and district tables they hold
    (a database that does not answer keeps what was known of it; none answering changes
    nothing). The grace of the ``evidence`` check counts from the first such question. It
    never raises."""
    from snowlight.live import evidence  # noqa: PLC0415

    if known.watch_from is None:
        known = PredictKept(now, known.snapshots, known.tables)
    try:
        held = store.held((evidence.SNAPSHOT, evidence.DISTRICTS), seconds=seconds)
    except Exception as error:
        _err(f"predict evidence: what the databases hold: {type(error).__name__}; it stays")
        return known
    return fold_predict(known, held, snapshots, set(contents) | contents_of(snapshots))


EVIDENCE_DIR: Final = PIPELINE_ROOT / "out" / "internal" / "predict" / "evidence"
"""What ``predict learn`` leaves for ``predict evidence`` in the same run (a private folder):
the district table of the directory it read (``districts.json``: its content key to its
LEAIDs in table order) and the labels it published (``learn.json``), so the evidence step
reads neither the deployed site nor the live host again."""
LABELS_FILE: Final = "learn.json"
TABLES_FILE: Final = "districts.json"


def leave_for_evidence(
    folder: Path, *, directory: DeployedDirectory | None = None, labels: bytes | None = None
) -> None:
    """Write the directory's district table and the labels into ``folder``. It never raises
    (the evidence step then reads the deployed directory itself, and keeps no labels)."""
    try:
        if directory is not None:
            key = learn.content_key(directory)
            if evidence_key(key):
                table = {key: list(directory.district_ids)}
                write_bytes_atomic(folder / TABLES_FILE, json.dumps(table).encode())
        if labels is not None:
            write_bytes_atomic(folder / LABELS_FILE, labels)
    except OSError as error:
        _err(f"predict learn: the evidence files: {type(error).__name__}")


def evidence_key(key: str) -> bool:
    from snowlight.live import evidence  # noqa: PLC0415

    return evidence.KEY.fullmatch(key) is not None


def left_for_evidence(folder: Path) -> tuple[dict[str, tuple[str, ...]], bytes | None]:
    """The district tables and labels :func:`leave_for_evidence` wrote (none when absent)."""
    tables: dict[str, tuple[str, ...]] = {}
    try:
        found = json.loads((folder / TABLES_FILE).read_bytes())
        if isinstance(found, dict):
            tables = {
                str(key): tuple(str(leaid) for leaid in table)
                for key, table in found.items()
                if isinstance(table, list)
            }
    except (OSError, ValueError):
        tables = {}
    try:
        labels = (folder / LABELS_FILE).read_bytes()
    except OSError:
        labels = None
    return tables, labels


def keep_evidence(  # noqa: PLR0913 - the store, what it keeps and when
    store: Any,
    snapshots: Mapping[str, object],
    tables: Mapping[str, Sequence[str]],
    now: datetime,
    labels: bytes | None = None,
    *,
    reads: Sequence[Any] = (),
    frozen_folder: Path | None = None,
) -> int:
    """Keep the finished snapshots, every district table given (the directory content this
    run read: kept as soon as it is deployed, before any snapshot indexes it), the labels
    (``learn.json``, every version) and the frozen record's finished days (``frozen_folder``)
    in the evidence store (:mod:`snowlight.live.evidence`),
    then, with the time left, the outcome-blind record's ``reads`` offers
    (:func:`read_offers`); print one line a database and push, and a warning for a finished
    snapshot whose content has no table kept anywhere (its indexes could not be read back).
    0 when every database kept them, 1 otherwise."""
    from snowlight.live import evidence  # noqa: PLC0415

    offers = evidence.snapshot_offers(snapshots, tables, now)
    if labels is not None:
        offers.append(evidence.Offer(evidence.LABELS, "learn", labels))
    if frozen_folder is not None:
        offers.extend(
            evidence.Offer(evidence.FROZEN, key, data) for key, data in frozen.offers(frozen_folder)
        )
        es_folder = frozen_folder / frozen.ES_FOLDER.name
        offers.extend(
            evidence.Offer(evidence.FROZEN_ES, key, data) for key, data in frozen.offers(es_folder)
        )
    code = _push_evidence(
        store,
        offers,
        (
            evidence.SNAPSHOT,
            evidence.DISTRICTS,
            evidence.LABELS,
            evidence.FROZEN,
            evidence.FROZEN_ES,
        ),
    )
    if code is None:
        return 1
    _warn_untabled(store, snapshots, tables, now)
    if reads:
        left = _evidence_left(store)
        if left is not None and left < READS_LEAST:
            _out(
                f"predict evidence (read labels): {len(reads)} finished files offered, "
                f"{max(left, 0.0):.0f} s left of the push's time: they wait for the next run"
            )
            return code
        seconds = store.seconds
        if left is not None:
            # The second push's own budget ends before the first push's hard deadline, so it
            # stops writing on its own and leaves the rest for the next run.
            store.seconds = left - READS_MARGIN if seconds is None else min(
                seconds, left - READS_MARGIN
            )  # fmt: skip
        try:
            kinds = (evidence.LABELS, evidence.TRIALS, evidence.AUDIT)
            later = _push_evidence(store, reads, kinds, " (read labels)")
        finally:
            store.seconds = seconds
        code = 1 if later is None else max(code, later)
    return code


FROZEN_RESTORE_FOR: Final = 20.0
"""Seconds the frozen record's restore (only after its folder was lost) may take, before the
push's own :data:`EVIDENCE_FOR` starts; one cut short is tried again next run."""
READS_LEAST: Final = 15.0
"""Seconds the read labels' push needs left before the hard deadline to start at all."""
READS_MARGIN: Final = 10.0
"""Seconds kept back from it for listing what the databases hold and the writes of the file
in flight when its own budget ends (the first push keeps 15 of the 45 back the same way)."""


def _evidence_left(store: Any) -> float | None:
    """Seconds left before the store's hard deadline (``None``: it has none)."""
    api = getattr(store, "api", None)
    deadline = getattr(api, "deadline", None)
    if deadline is None:
        return None
    clock: Callable[[], float] = getattr(api, "monotonic", time.monotonic)
    return float(deadline) - float(clock())


def _push_evidence(
    store: Any, offers: Sequence[Any], kinds: Sequence[str], what: str = ""
) -> int | None:
    """One push to the evidence store and its lines: 0 kept everywhere, 1 a database failed,
    ``None`` none could be written."""
    from snowlight.live import evidence  # noqa: PLC0415
    from snowlight.live.d1 import D1Error  # noqa: PLC0415

    try:
        reports = store.push(offers, kinds)
        failed = ""
    except evidence.PartialPushError as error:
        reports, failed = list(error.reports), str(error)
    except D1Error as error:
        _err(f"::error::predict evidence{what}: {error}")
        return None
    for report in reports:
        wait = f", {report.left} wait for the next run" if report.left else ""
        held = "" if report.stored is None else f"; it holds {report.stored} B in all"
        _out(
            f"predict evidence {report.database}{what}: {len(offers)} finished files offered,"
            f" {report.held} held before, {report.kept} kept and read back ({report.copied}"
            f" copied from the other database), {report.bytes} B,"
            f" {report.rows_written} rows written{wait}{held}"
        )
    if failed:
        _err(f"::error::predict evidence{what}: {failed}")
        return 1
    return 0


def read_offers(folder: Path, days: int | None = None) -> list[Any]:
    """The outcome-blind record's newest ``days`` labeled days (every one when ``None``) as
    evidence offers, read as bytes only (each day is frozen once written, so a day is kept
    once): its rows (``labels``, key ``read-<day>``), its co-listing trials (``trials``, key
    ``<day>``) and its audit counts (``audit``, key ``<day>``). None when the record does
    not read (the next run offers them)."""
    from snowlight.live import evidence  # noqa: PLC0415
    from snowlight.predict import live_read  # noqa: PLC0415

    found: list[Any] = []
    try:
        labeled = live_read.labeled_days(folder)
        for day in labeled[-days:] if days is not None else labeled:
            key = day.isoformat()
            rows = live_read.rows_path(folder, day).read_bytes()
            found.append(evidence.Offer(evidence.LABELS, f"read-{key}", rows))
            trials = live_read.trials_path(folder, day)
            if trials.is_file():
                found.append(evidence.Offer(evidence.TRIALS, key, trials.read_bytes()))
            audit = live_read.audit_path(folder, day)
            data = (
                audit.read_bytes()
                if audit.is_file()
                else live_read.audit_bytes(live_read.ReadDay.from_bytes(rows).audit)
            )
            found.append(evidence.Offer(evidence.AUDIT, key, data))
    except (OSError, ValueError) as error:
        _err(f"predict evidence: the read record: {type(error).__name__}")
        return []
    return found


def restore_frozen(store: Any, folder: Path, now: datetime) -> None:
    """After the frozen record's folder was lost (its index began afresh), the finished days
    the store holds back into it (:func:`snowlight.predict.frozen.restore`), and the same for
    its shadow arms' folder ``es/`` (kind ``frozen_es``, each-school P6a). It never raises."""
    for where, es, what in (
        (folder, False, "the frozen record"),
        (folder / frozen.ES_FOLDER.name, True, "the frozen shadow arms"),
    ):
        try:
            restored = frozen.restore(where, store, now, es=es)
        except Exception as error:
            _err(f"predict evidence: {what}'s restore: {type(error).__name__}")
            continue
        if restored:
            _out(f"predict evidence: {what} restored {len(restored)} days from the store")


def note_frozen(store: Any, folder: Path, now: datetime, seconds: float | None = None) -> None:
    """Note which databases hold each finished frozen day; a day both hold leaves the folder
    (:func:`snowlight.predict.frozen.note_held`), the district days first and then, asked
    apart, the shadow arms' (``frozen_es``). A database that does not answer changes nothing
    known of it. It never raises."""
    from snowlight.live import evidence  # noqa: PLC0415

    try:
        held = store.held((evidence.FROZEN,), seconds=seconds)
        released = frozen.note_held(folder, held, now)
    except Exception as error:
        _err(f"predict evidence: the frozen days held: {type(error).__name__}")
        return
    _out(f"predict evidence: {len(released)} finished frozen days in both databases released")
    if not (folder / frozen.ES_FOLDER.name).is_dir():
        return
    # The shadow arms' kind is asked apart, after the district days are released: a slow or
    # failing answer for it never drops a database's answer for theirs.
    try:
        held = store.held((evidence.FROZEN_ES,), seconds=seconds)
        es = frozen.note_held(folder / frozen.ES_FOLDER.name, held, now, evidence.FROZEN_ES)
    except Exception as error:
        _err(f"predict evidence: the frozen shadow arms days held: {type(error).__name__}")
        return
    _out(f"predict evidence: {len(es)} finished frozen shadow arms days in both databases released")


def _warn_untabled(
    store: Any, snapshots: Mapping[str, object], tables: Mapping[str, Sequence[str]], now: datetime
) -> None:
    from snowlight.live import evidence  # noqa: PLC0415

    contents = {
        str(entry["content"])
        for offer in evidence.snapshot_offers(snapshots, {}, now)
        if isinstance(entry := snapshots.get(offer.key), dict) and "content" in entry
    } - set(tables)
    if not contents:
        return
    try:
        held = store.held((evidence.DISTRICTS,))
    except Exception as error:
        _err(f"predict evidence: the district tables kept: {type(error).__name__}")
        return
    kept = {key for versions in held.values() for _kind, key in versions}
    for content in sorted(contents - kept):
        _out(
            f"::warning::predict evidence: no district table is kept for the directory content"
            f" {content[:12]} a finished snapshot indexes (docs/predict.md, The evidence)."
        )


def check_kept(state: Path, now: datetime, frozen_folder: Path = frozen.FOLDER) -> int:
    """``predict evidence --check`` (no network): one line saying how many finished snapshots
    both databases hold, with their district tables; 1 and an ``::error::`` line when one has
    waited more than 2 days for that (:func:`snowlight.live.kept.predict_verdict`), which
    opens the workflow's issue. The first check starts the grace."""
    if _state_json(state) is None:
        _out("predict evidence check: no pass state")
        return check_frozen(frozen_folder, now)
    known, snapshots = kept_of(state), snapshots_of(state)
    if known.watch_from is None:
        known = PredictKept(now, known.snapshots, known.tables)
        note_kept(state, known)
    verdict = predict_verdict(known, snapshots, now)
    finished = [
        (key, entry)
        for key, entry in snapshots.items()
        if _finished_snapshot(key, now) and isinstance(entry, dict)
    ]
    whole = sum(
        1
        for key, entry in finished
        if known.snapshot_held(key, entry, every=True)
        and known.table_held(str(entry.get("content", "")), every=True)
    )
    late = f"; {verdict.count} waited over 2 days" if verdict.active else ""
    _out(
        f"predict evidence check: {whole} of {len(finished)} finished snapshots in both"
        f" databases with their district tables{late}"
    )
    code = check_frozen(frozen_folder, now)
    if not verdict.active:
        return code
    _out(
        f"::error::predict evidence: {verdict.count} finished weather-class snapshots (or their"
        " district tables) are not in both evidence databases after 2 days (docs/predict.md,"
        " The evidence)."
    )
    return 1


def check_frozen(folder: Path, now: datetime) -> int:
    """The frozen record's part of ``predict evidence --check`` (no network): 1 and an
    ``::error::`` line when a finished frozen day has waited over 2 days for both databases."""
    code = 0
    for where, what in (
        (folder, "frozen"),
        (folder / frozen.ES_FOLDER.name, "frozen shadow arms"),
    ):
        line, late = frozen.check(where, now, what)
        _out(line)
        if late:
            _out(
                f"::error::predict evidence: {late} finished {what} days are not in both"
                " evidence databases after 2 days (docs/predict.md, The frozen record)."
            )
            code = 1
    return code


def _finished_snapshot(key: str, now: datetime) -> bool:
    try:
        return snapshot_finished(date.fromisoformat(key), now) is not None
    except ValueError:
        return False


def run_evidence(args: argparse.Namespace) -> int:  # pragma: no cover - the real world
    """Run ``predict evidence``: the predict workflow's step after the passes (with
    ``--check``, the check after it)."""
    from snowlight.live import evidence  # noqa: PLC0415
    from snowlight.live.cli import make_client  # noqa: PLC0415
    from snowlight.live.d1 import CloudflareD1  # noqa: PLC0415
    from snowlight.predict import live_read  # noqa: PLC0415
    from snowlight.predict.inputs import read_deployed, read_local  # noqa: PLC0415

    if args.check:
        return check_kept(args.state, datetime.now(UTC), args.frozen)
    env = dict(os.environ)
    try:
        snapshots = snapshots_of(args.state)
        left, labels = left_for_evidence(args.evidence_dir)
        tables = {**tables_of(args.state), **left}
        if not tables:
            directory = (
                read_local(args.site_data)
                if args.site_data is not None
                else read_deployed(args.site, args.repository, env.get("GITHUB_TOKEN"))
            )
            tables = {learn.content_key(directory): tuple(directory.district_ids)}
        with make_client(seconds=inputs.ANSWER_SECONDS) as client:
            store = evidence.make_store(env, client)
            store.seconds = EVIDENCE_SECONDS
            reads = read_offers(args.reads, live_read.OFFER_DAYS)  # before the clock starts
            now = datetime.now(UTC)
            if isinstance(store.api, CloudflareD1):  # the restore's own time, before the push's
                store.api.deadline = time.monotonic() + FROZEN_RESTORE_FOR
            restore_frozen(store, args.frozen, now)
            if isinstance(store.api, CloudflareD1):
                store.api.deadline = time.monotonic() + EVIDENCE_FOR
            code = keep_evidence(
                store, snapshots, tables, now, labels, reads=reads, frozen_folder=args.frozen
            )
            if isinstance(store.api, CloudflareD1):
                store.api.deadline = None
            known = ask_kept(store, snapshots, tables, kept_of(args.state), now, EVIDENCE_ASK_FOR)
            if not note_kept(args.state, known):
                _out("predict evidence: no pass state to note what is kept in")
            note_frozen(store, args.frozen, now, EVIDENCE_ASK_FOR)
            return code
    except Exception as error:
        _err(f"::error::predict evidence: {type(error).__name__}")
        return 1


def run_learn(args: argparse.Namespace) -> int:  # pragma: no cover - the real world
    """Run ``predict learn``."""
    with tempfile.TemporaryDirectory() as scratch:
        return _run_learn(args, Path(scratch))


def learn_builder(
    directory: DeployedDirectory,
    rates: artifact_module.ModelArtifact,
    config: PredictConfig,
    zone_fallback: Callable[[float, float], str | None],
    anchor: Anchor | None,
) -> Callable[[artifact_module.Learned | None], ServeModel]:
    """The serving models predict learn scores and compares (the rates' own, and each learned
    file's), built as the passes build them: with the class anchor (R2-LEARN), so the
    no-worse decision scores every storm-class cell on the class level that serves it (the
    same in both models), never on the chain's numbers that no longer serve."""

    def build(learned: artifact_module.Learned | None) -> ServeModel:
        return build_model(directory, rates, config, zone_fallback, learned, anchor=anchor)

    return build


def _run_learn(args: argparse.Namespace, scratch: Path) -> int:  # pragma: no cover
    from snowlight.live.state import StateError  # noqa: PLC0415
    from snowlight.predict.live_labels import (  # noqa: PLC0415
        NO_STATE,
        NoLiveSource,
        StateSource,
        markets_of,
    )
    from snowlight.sources.stations.registry import load_registry  # noqa: PLC0415

    env = dict(os.environ)
    try:
        run = make_pass(args, env)
        # the pre-registered live scoring rules, timestamped by every run's public log
        _out(f"predict learn: live_score sha256 {live_score_sha256(run.config)}")
        directory = run.directory()
        leave_for_evidence(EVIDENCE_DIR, directory=directory)
        committed = run.model()
        build = learn_builder(directory, committed, run.config, run.zone_fallback, run.anchor)
        model = build(None)
        mode = run.mode
        host: Host
        if run.host is not None and mode.key is not None:
            host, prefix = run.host, mode.key.split("/", 1)[0]
        else:
            host, prefix = (
                DirPublisher(PIPELINE_ROOT / "out" / "internal" / "predict" / "learn"),
                "v1",
            )
            _out("predict learn: publishing is off: the files stay in out/internal/predict/learn")
        source: Any = NoLiveSource()
        folder = live_state_folder(args.live_state, args.live_store, scratch)
        if folder is not None:
            from snowlight.live.cli import morning_line  # noqa: PLC0415

            _out(f"predict learn: {morning_line(folder / 'morning')}")
            stations = load_registry(args.registry).stations.values()
            source = StateSource(
                folder=folder,
                market_of=markets_of((s.id, s.market) for s in stations),
                zone_of=dict(zip(directory.district_ids, model.time_zone, strict=True)),
                settings=run.config.labels,
                prefix=prefix,
                read_file=lambda path: host.read(f"{prefix}/{path}"),
            )
        else:
            _out(f"predict learn: {NO_STATE}: {NO_STATE_WHERE}")
        sha = artifact_module.sha256_of(Path(args.model).read_bytes())
        outlook_path = Path(args.outlook_model)

        outlook_built: dict[str, Any] = {}

        def outlook_rates() -> artifact_module.ModelArtifact:
            from snowlight.predict import outlook as outlook_module  # noqa: PLC0415

            if "rates" not in outlook_built:
                outlook_built["rates"] = outlook_module.read_rates(outlook_path)
            found: artifact_module.ModelArtifact = outlook_built["rates"]
            return found

        def outlook_build(learned: artifact_module.Learned | None) -> ServeModel:
            # The committed v3 rates' model is built once (the outlook and the v3 rates' own
            # learning both start from it); a learned one each time it is asked for.
            from_outlook = learn_builder(
                directory, outlook_rates(), run.config, run.zone_fallback, run.anchor
            )
            if learned is not None:
                return from_outlook(learned)
            if "model" not in outlook_built:
                outlook_built["model"] = from_outlook(None)
            found: ServeModel = outlook_built["model"]
            return found

        def outlook_of() -> tuple[OutlookServe, str]:
            from snowlight.predict import outlook as outlook_module  # noqa: PLC0415

            _rates, table = outlook_module.read_artifact(outlook_path)
            sha_f = artifact_module.sha256_of(outlook_path.read_bytes())
            return OutlookServe.of(outlook_build(None), table), sha_f

    except (ConfigError, ValueError, OSError, ServeError, PublishError, StateError) as error:
        _err(f"predict learn: error: {type(error).__name__}: the served model is as it was")
        return 1
    code = learn_once(
        LearnRun(
            config=run.config,
            host=host,
            prefix=prefix,
            source=source,
            model=model,
            archive_sha256=sha,
            snapshots=run.state.snapshots,
            build=build,
            now=datetime.now(UTC),
            outlook_mode=run.outlook_mode,
            outlook_state=run.state.outlook,
            carried=run.state.carried,
            keep_carried=lambda carried: note_carried(args.state, carried),
            cold_reads=run.state.cold_reads,
            keep_cold_reads=lambda found: _note(args.state, "cold_reads", dict(found)),
            cold_mornings=run.state.cold_mornings,
            anchor=run.anchor,
            outlook=outlook_of,
            outlook_build=outlook_build,
            output=Path(env["GITHUB_OUTPUT"]) if env.get("GITHUB_OUTPUT") else None,
        )
    )
    _leave_labels(host, prefix)
    return code


def _leave_labels(host: Host, prefix: str) -> None:  # pragma: no cover - the live host
    """The labels as published (``learn.json``), for the evidence step. It never raises."""
    try:
        labels = host.read(f"{prefix}/{learn.LEARN_PATH}")
    except Exception as error:
        _err(f"predict learn: the labels for the evidence: {type(error).__name__}")
        return
    leave_for_evidence(EVIDENCE_DIR, labels=labels)

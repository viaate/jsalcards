"""``competitor backtest`` (internal): the archive's labeled days, ours against our competitor's.

**Ours** is the walk-forward backtest's chance (``predict backtest``'s, :mod:`snowlight.predict.
backtest`): each test season fit on the seasons before it only, on the labels' whole-archive
rule (the per-fold label files are not kept). It is the pooled chance per weather situation the
backtest gates; the chances served since Oct 27, 2026 add the class levels and the forecast
adjustment, which only the live comparison scores.

**Theirs** is the formula on the blend's archived forecasts (AWS keeps every cycle from May 18,
2020), issued as a live pair is: the evening before (03:00 UTC) and the morning of (11:00 UTC).
Ours is the same chance at both issues (the archive's class is taken at 21:00 the evening
before).

**What is written.** ``--out`` gets the scoreboard's aggregate scores only (no ZIP-day row, no
outcome of any one district or day): it is committed as ``pipeline/data/competitor/backtest.json``
and published beside the live board. ``--frame`` keeps every scored row for study, outside the
repository: it holds labels.
"""

import argparse
import json
import sys
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Final

import numpy as np
import polars as pl

from snowlight.competitor import blend, mapping, pairs, places, score, served
from snowlight.competitor.pairs import Issue
from snowlight.competitor.places import Directory, Zctas, ZipPlaces
from snowlight.competitor.rows import Ours, Theirs, rows_of, wintry_of
from snowlight.competitor.truth import Outcome

STRICT_WINTRY_SHARE: Final = 60.0
"""A stricter reading of the mapping's wintry hour, kept beside the published one for study."""

BLEND_FROM: Final = date(2020, 5, 18)
"""The first day of the blend's archive on AWS."""

OUTCOMES: Final[Mapping[str, Outcome]] = {
    "no_school": Outcome.NO_SCHOOL,
    "delayed": Outcome.DELAYED,
    "open": Outcome.OPEN,
}


def _out(text: str) -> None:
    sys.stdout.write(text + "\n")
    sys.stdout.flush()


def theirs_of(cached: Mapping[str, Any]) -> Theirs:
    """Our competitor's side of a cached issue."""
    value = np.asarray(cached["value"], dtype=np.float64)
    storm = np.asarray(cached["storm_hours"]) > 0
    snow = cached.get("snow")
    ice = cached.get("ice")
    wintry = (
        None
        if snow is None or ice is None
        else wintry_of(storm, np.asarray(snow, dtype=np.float64), np.asarray(ice, dtype=np.float64))
    )
    return Theirs(value=value, storm=storm, wintry=wintry)


def issue_arrays(
    reader: blend.Reader, day: date, issue: Issue, zones: tuple[str, ...]
) -> dict[str, Any]:  # pragma: no cover - the blend's archive
    """One archived issue's formula inputs and value at every ZIP code."""
    hourly, plan_of = blend.forecast_or_older(reader, day, zones, pairs.issued_at(day, issue))
    found = mapping.inputs_of(hourly)
    value = mapping.values(found, day.isoweekday(), 0.0)
    strict = mapping.inputs_of(hourly, STRICT_WINTRY_SHARE)
    return {
        "value_strict": mapping.values(strict, day.isoweekday(), 0.0),
        "storm_hours_strict": strict.storm_hours,
        "value": value,
        "storm_hours": found.storm_hours,
        "s": found.s,
        "f": found.f,
        "st": found.st,
        "c": found.c,
        "t": found.t,
        "snow": found.snow,
        "ice": found.ice,
        "cycle": np.array([plan_of.newest.isoformat()]),
    }


def cached_issue(
    cache: Path, day: date, issue: Issue, make: Callable[[], dict[str, Any]]
) -> dict[str, Any]:  # pragma: no cover - the cache folder
    """An issue's arrays from ``cache``, made and kept once."""
    path = cache / f"{day.isoformat()}-{issue.value}.npz"
    if path.is_file():
        with np.load(path) as kept:
            return {key: kept[key] for key in kept.files}
    found = make()
    cache.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, **found)
    return found


def ours_by_day(
    scored: pl.DataFrame, directory: Directory
) -> dict[date, tuple[dict[int, Outcome], Ours]]:
    """Each labeled day's outcomes and our walk-forward chances, by directory district index
    (a district not in today's directory is left out)."""
    index = {leaid: k for k, leaid in enumerate(directory.district_ids)}
    found: dict[date, tuple[dict[int, Outcome], Ours]] = {}
    for (day,), part in scored.group_by("day"):
        outcomes: dict[int, Outcome] = {}
        p: dict[int, float] = {}
        alert: dict[int, bool] = {}
        delay: dict[int, float] = {}
        for row in part.iter_rows(named=True):
            k = index.get(str(row["district"]))
            outcome = OUTCOMES.get(str(row["outcome"]))
            if k is None or outcome is None:
                continue
            outcomes[k] = outcome
            p[k] = float(row["p"])
            alert[k] = int(row["weather"]) > 0
            q = row.get("q")
            delay[k] = 0.0 if q is None else (1.0 - float(row["p"])) * float(q)
        found[day] = (outcomes, Ours(p=p, alert=alert, delay=delay))
    return found


PUBLIC_MIN_ROWS: Final = 6
"""A ZIP code's own scores are published only over this many rows (three days at both issues),
so no one day's outcome can be read back from them."""


def public_board(board: Mapping[str, Any], frame: pl.DataFrame | None = None) -> dict[str, Any]:
    """The backtest board with only aggregate scores: no ZIP-day row, no count of the days any
    one ZIP code closed, and a ZIP code's own scores only over :data:`PUBLIC_MIN_ROWS` rows
    (picked from ``frame``'s ZIP codes of that many rows when it is given)."""
    kept = {key: value for key, value in board.items() if key not in {"worst", "theirs_gains"}}
    wins = dict(kept.get("zip_wins", {}))
    if frame is not None and not frame.is_empty():
        wins = score.zip_wins(score.zip_frame(frame), min_rows=PUBLIC_MIN_ROWS)
    wins["theirs_most"] = [
        {key: value for key, value in row.items() if key != "closed"}
        for row in wins.get("theirs_most", [])
        if row.get("rows", 0) >= PUBLIC_MIN_ROWS
    ]
    kept["zip_wins"] = wins
    return kept


def frame_for(
    labeled: Mapping[date, tuple[dict[int, Outcome], Ours]],
    issues: Mapping[tuple[date, Issue], Mapping[str, Any]],
    directory: Directory,
    zips: ZipPlaces,
    zctas: Zctas,
) -> pl.DataFrame:
    """Every labeled row at every issue read."""
    rows: list[dict[str, Any]] = []
    for (day, issue), cached in sorted(issues.items()):
        if day not in labeled:
            continue
        outcomes, ours = labeled[day]
        rows.extend(
            rows_of(day, issue.value, outcomes, ours, theirs_of(cached), directory, zips, zctas)
        )
    return score.frame_of(rows)


def run_backtest(args: argparse.Namespace) -> int:  # pragma: no cover - the real labels
    """Run ``competitor backtest``."""
    from snowlight.competitor.cli import Http  # noqa: PLC0415
    from snowlight.predict import backtest, inputs, nbm, pool, train  # noqa: PLC0415
    from snowlight.predict.config import PredictConfig  # noqa: PLC0415

    config = PredictConfig.load()
    labels = pl.read_parquet(args.labels / "labels.parquet")
    table = pl.read_parquet(args.labels / "districts.parquet")
    schools = pl.read_parquet(args.internal_directory / "schools.parquet")
    places_of = train.training_places(table, schools, config.serve.neighbor_miles)
    usable = pool.usable_labels(labels, places_of)
    rows = pool.rows_from_labels(usable, places_of, "no_school")
    delay_rows = pool.rows_from_labels(usable, places_of, "delay")
    folds = backtest.walk_forward(
        rows, delay_rows, places_of, config.backtest.test_seasons, config.model
    )
    scored = backtest.scored_frame(folds, rows, places_of, usable)
    scored = scored.filter(pl.col("day") >= BLEND_FROM)
    directory = places.read_directory(
        (args.site_data / "meta.json").read_bytes(), (args.site_data / "points.bin").read_bytes()
    )
    zctas = places.load_zctas()
    found = served.parse(args.predictions.read_bytes())
    zips = places.zip_places(zctas, directory, served.school_zones(found, directory))
    labeled = ours_by_day(scored, directory)
    http = Http(inputs.client())
    reader = blend.Reader(http.get, http.get_range, nbm.cells(zctas.lat, zctas.lon), workers=8)
    issues: dict[tuple[date, Issue], Mapping[str, Any]] = {}
    for day in sorted(labeled):
        for issue in Issue:

            def make(day: date = day, issue: Issue = issue) -> dict[str, Any]:
                return issue_arrays(reader, day, issue, zips.zone)

            try:
                issues[(day, issue)] = cached_issue(args.cache, day, issue, make)
            except (blend.BlendError, OSError, ValueError) as error:
                _out(f"competitor backtest: {day} {issue.value}: {type(error).__name__}: {error}")
        _out(f"competitor backtest: {day} read ({reader.requests} requests so far)")
    frame = frame_for(labeled, issues, directory, zips, zctas)
    if args.frame is not None:
        frame.write_parquet(args.frame)
    board = score.board(frame)
    board["since"] = str(frame["day"].min())
    board["through"] = str(frame["day"].max())
    board["rule"] = "walk-forward, whole-archive labels"
    board["generated_at"] = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    if args.details is not None:
        args.details.write_text(json.dumps(board, indent=1, default=str), encoding="utf-8")
    args.out.write_text(
        json.dumps(public_board(board, frame), indent=1, sort_keys=True, default=str) + "\n",
        encoding="utf-8",
    )
    _out("competitor backtest: " + score.summary_line(board))
    return 0


def register(actions: Any) -> None:
    """Add ``competitor backtest``."""
    parser = actions.add_parser("backtest", help="the archive's labeled days (internal)")
    parser.add_argument("--labels", type=Path, required=True, help="predict labels' folder")
    parser.add_argument("--internal-directory", type=Path, required=True)
    parser.add_argument("--site-data", type=Path, required=True, help="meta.json, points.bin")
    parser.add_argument("--predictions", type=Path, required=True, help="a predictions file")
    parser.add_argument("--cache", type=Path, required=True, help="each issue's arrays")
    parser.add_argument("--out", type=Path, required=True, help="the aggregate scores (JSON)")
    parser.add_argument("--frame", type=Path, default=None, help="every scored row (parquet)")
    parser.add_argument("--details", type=Path, default=None, help="the whole board (JSON)")
    parser.set_defaults(handler=run_backtest)

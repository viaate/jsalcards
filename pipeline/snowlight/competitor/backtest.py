"""``competitor backtest`` (internal): the archive's labeled days, ours against our competitor's.

**Ours** is the walk-forward backtest's chance (``predict backtest``'s, :mod:`snowlight.predict.
backtest`): each test season fit on the seasons before it only, on the labels' whole-archive
rule (the per-fold label files are not kept). It is the chain's chance per district and weather
situation the backtest gates (no snow amount, no forecast); the chances served since Oct 27,
2026 add the class levels and the forecast adjustment, which only the live comparison scores.

**The truth** (``--truth-labels``) is the archive labeled under the live truth's rule
(:func:`live_positive`, built by ``competitor truth-labels``): a closing or delay that names no
reason counts on a day with no alert class too, where the labels' own rule leaves it unknown
(so every no-alert row it labels is open). Then, as on the live winter-weather board, a closing
or delay counts only where either side could see winter weather (:func:`score.winter_only`).
A row our rule left unknown has no chance in the walk-forward frame; it takes the same fold's
chance for its district and situation (:func:`fold_chances`), fit on the seasons before it.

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
from collections.abc import Callable, Iterable, Iterator, Mapping
from contextlib import contextmanager
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any, Final

import numpy as np
import polars as pl

from snowlight.competitor import blend, mapping, pairs, places, score, served, truth
from snowlight.competitor.pairs import Issue
from snowlight.competitor.places import Directory, Zctas, ZipPlaces
from snowlight.competitor.rows import Ours, Theirs, rows_of, wintry_of
from snowlight.competitor.truth import Outcome
from snowlight.predict import labels as label_rules
from snowlight.predict.config import ModelSettings
from snowlight.predict.labels import NO_SCHOOL, LitStatus
from snowlight.predict.pool import SITUATION_INDEX, Places, Rows, situation_of
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.vocab import Status

WINTER_CLASSES: Final = frozenset(
    c for c in WeatherClass if c not in {WeatherClass.NONE, WeatherClass.TROPICAL}
)
"""The alert classes of winter weather (a tropical day's alert is not one)."""

THIN_TRAINING_ROWS: Final = 1000
"""A test season whose training seasons hold fewer labeled district-days than this is a thin
fold: its chances say more about the little it was fit on than about the model."""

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


# --- the live truth's rule on the archive --------------------------------------------------


def live_positive(lit: LitStatus, weather: WeatherClass) -> bool:
    """The live truth's rule (:attr:`snowlight.competitor.truth.Shown.winter`) in the labels'
    terms: a closing, remote day or delay that names a winter reason (a winter storm, ice,
    extreme cold) or none counts, whatever the day's alert class; one named for a flood, a
    storm, a hurricane or anything else does not. The labels' own rule
    (:func:`snowlight.predict.labels.weather_positive`) counts an unnamed status only on a day
    with an alert class, so every no-alert row it labels is open or unknown."""
    del weather
    if lit.status not in (*NO_SCHOOL, Status.DELAYED):
        return False
    return lit.reason is None or lit.reason in truth.WINTER_REASONS


@contextmanager
def live_rule() -> Iterator[None]:
    """``predict labels`` run with :func:`live_positive` in place of its weather rule (the
    archive's truth for the comparison; nothing a model reads), restored on the way out."""
    saved = label_rules.weather_positive
    vars(label_rules)["weather_positive"] = live_positive
    try:
        yield
    finally:
        vars(label_rules)["weather_positive"] = saved


def run_truth_labels(args: argparse.Namespace) -> int:  # pragma: no cover - the real archive
    """Run ``competitor truth-labels``: ``predict labels`` under :func:`live_rule`."""
    from snowlight import cli  # noqa: PLC0415 - the top-level parser, at run time

    forwarded = list(args.labels_args)
    if forwarded[:1] == ["--"]:
        forwarded = forwarded[1:]
    with live_rule():
        return cli.main(["predict", "labels", *forwarded])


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
            alert[k] = WeatherClass(int(row["weather"])) in WINTER_CLASSES
            q = row.get("q")
            delay[k] = 0.0 if q is None else (1.0 - float(row["p"])) * float(q)
        found[day] = (outcomes, Ours(p=p, alert=alert, delay=delay))
    return found


def folds_of(rows: Rows, seasons: Iterable[int]) -> dict[str, dict[str, Any]]:
    """Each test season's training, by its school year's name: the labeled district-days and
    closings of the seasons before it, and whether that is thin (:data:`THIN_TRAINING_ROWS`)."""
    found: dict[str, dict[str, Any]] = {}
    for season in sorted(seasons):
        before = rows.season < season
        n = int(before.sum())
        found[score.season_label(season)] = {
            "training_rows": n,
            "training_closings": int(rows.y[before].sum()),
            "thin": n < THIN_TRAINING_ROWS,
        }
    return found


def fold_chances(  # noqa: PLR0913 - the rows, the places, the cells, the settings
    rows: Rows,
    delay_rows: Rows,
    places_of: Places,
    cells: pl.DataFrame,
    settings: ModelSettings,
    *,
    fit: Callable[..., tuple[Any, Any, Any, Any, Any]] | None = None,
) -> pl.DataFrame:
    """``cells`` (district, situation, season) with the walk-forward chance ``p`` and delay
    chance ``q`` of each: one fit per season on the seasons before it, as
    :func:`snowlight.predict.backtest.walk_forward` fits its test rows (``fit``: its
    ``fit_predict``, by default). A cell of a season nothing comes before, of a district the
    places do not know, or one the fit cannot publish is left out."""
    from snowlight.predict import backtest as walk  # noqa: PLC0415

    fit = walk.fit_predict if fit is None else fit
    position = places_of.position()
    known = cells.filter(pl.col("district").is_in(list(position)))
    parts: list[pl.DataFrame] = []
    seasons = sorted(set(rows.season.tolist()))
    for (season,), part in sorted(known.group_by("season"), key=lambda item: int(item[0][0])):
        before = [s for s in seasons if s < int(season)]
        if not before:
            continue
        test = Rows(
            np.array([position[d] for d in part["district"].to_list()], dtype=np.int64),
            part["situation"].to_numpy().astype(np.int64),
            np.full(part.height, int(season), dtype=np.int64),
            np.full(part.height, np.nan),
        )
        _s, _d, _raw, p, q = fit(rows, delay_rows, test, places_of, before, settings)
        parts.append(part.with_columns(pl.Series("p", p), pl.Series("q", q)))
    if not parts:
        return cells.clear().with_columns(pl.lit(0.0).alias("p"), pl.lit(0.0).alias("q"))
    return pl.concat(parts).filter(pl.col("p").is_not_nan())


def truth_rows(
    scored: pl.DataFrame,
    truth: pl.DataFrame,
    labels: pl.DataFrame,
    chances: Callable[[pl.DataFrame], pl.DataFrame],
) -> pl.DataFrame:
    """The rows :func:`ours_by_day` reads, with the truth's outcomes (``truth``: the labels
    under the live rule) in place of our rule's: our chance from the walk-forward frame
    ``scored`` where our rule labeled the row too, else from ``chances`` of its cell (district,
    situation, season; its situation from our ``labels``' weather class and day-after flag, as
    our model saw the day)."""
    known = truth.filter(
        pl.col("outcome").is_in(list(OUTCOMES)) & (pl.col("day") >= BLEND_FROM)
    ).select("district", "day", "outcome")
    seen = labels.select("district", "day", "season", "weather", "after")
    joined = known.join(seen, on=["district", "day"], how="inner")
    have = scored.select("district", "day", "p", "q")
    found = joined.join(have, on=["district", "day"], how="left")
    missing = found.filter(pl.col("p").is_null()).drop("p", "q")
    columns = ["district", "day", "outcome", "p", "q", "weather"]
    kept = found.filter(pl.col("p").is_not_null()).select(columns)
    if missing.is_empty():
        return kept
    cells = missing.with_columns(
        pl.struct("weather", "after")
        .map_elements(
            lambda r: SITUATION_INDEX[situation_of(int(r["weather"]), bool(r["after"])).key],
            return_dtype=pl.Int64,
        )
        .alias("situation")
    )
    unique = cells.select("district", "situation", "season").unique()
    fitted = chances(unique)
    added = cells.join(fitted, on=["district", "situation", "season"], how="inner").select(columns)
    return pl.concat([kept, added.cast(kept.schema)]).sort("day", "district")


def archive_rows(frame: pl.DataFrame, *, live: bool) -> pl.DataFrame:
    """The rows the archive's board scores: under the live winter-weather rule (``live``: the
    truth is the labels under :func:`live_positive`, so a closing or delay counts only where
    either side saw winter weather, :func:`score.winter_only`), or every row (the labels'
    own rule)."""
    return score.winter_only(frame) if live else frame


def archive_board(
    rows: pl.DataFrame, folds: Mapping[str, Mapping[str, Any]], *, live: bool
) -> dict[str, Any]:
    """The archive's whole board of ``rows`` (:func:`archive_rows`), with its rule and each
    scored season's fold (:func:`folds_of`)."""
    board = score.board(rows)
    if rows.is_empty():
        return board
    board["since"] = str(rows["day"].min())
    board["through"] = str(rows["day"].max())
    board["rule"] = "live_winter" if live else "labels"
    tested = set(score.season_of(rows).unique().to_list())
    board["folds"] = {name: dict(fold) for name, fold in folds.items() if name in tested}
    board["generated_at"] = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    return board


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
    if args.truth_labels is not None:
        truth = pl.read_parquet(args.truth_labels / "labels.parquet")

        def chances(cells: pl.DataFrame) -> pl.DataFrame:
            return fold_chances(rows, delay_rows, places_of, cells, config.model)

        scored = truth_rows(scored, truth, labels, chances)
    directory = places.read_directory(
        (args.site_data / "meta.json").read_bytes(), (args.site_data / "points.bin").read_bytes()
    )
    zctas = places.load_zctas()
    found = served.parse(args.predictions.read_bytes())
    other = directory.edition_of(found.get("directory"))
    if other:
        raise SystemExit(f"competitor backtest: the predictions file is of {other}")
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
    live = args.truth_labels is not None
    kept = archive_rows(frame, live=live)
    board = archive_board(kept, folds_of(rows, config.backtest.test_seasons), live=live)
    if args.details is not None:
        args.details.write_text(json.dumps(board, indent=1, default=str), encoding="utf-8")
    args.out.write_text(
        json.dumps(public_board(board, kept), indent=1, sort_keys=True, default=str) + "\n",
        encoding="utf-8",
    )
    _out("competitor backtest: " + score.summary_line(board))
    return 0


def register(actions: Any) -> None:
    """Add ``competitor backtest`` and ``competitor truth-labels``."""
    rule = actions.add_parser(
        "truth-labels",
        help="predict labels under the live truth's rule (internal; the archive's truth)",
    )
    rule.add_argument(
        "labels_args", nargs=argparse.REMAINDER, help="-- and then predict labels' options"
    )
    rule.set_defaults(handler=run_truth_labels)
    parser = actions.add_parser("backtest", help="the archive's labeled days (internal)")
    parser.add_argument("--labels", type=Path, required=True, help="predict labels' folder")
    parser.add_argument(
        "--truth-labels",
        type=Path,
        default=None,
        help="the labels under the live rule (competitor truth-labels' folder): the truth",
    )
    parser.add_argument("--internal-directory", type=Path, required=True)
    parser.add_argument("--site-data", type=Path, required=True, help="meta.json, points.bin")
    parser.add_argument("--predictions", type=Path, required=True, help="a predictions file")
    parser.add_argument("--cache", type=Path, required=True, help="each issue's arrays")
    parser.add_argument("--out", type=Path, required=True, help="the aggregate scores (JSON)")
    parser.add_argument("--frame", type=Path, default=None, help="every scored row (parquet)")
    parser.add_argument("--details", type=Path, default=None, help="the whole board (JSON)")
    parser.set_defaults(handler=run_backtest)

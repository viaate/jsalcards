"""The G-W1 wind screen (SCHOOLS-WIND, internal): do High Wind Warning school days close more
schools than matched calm days, counted the same way?

It reads only the wind probe (``labels-wind-probe.parquet`` and its counts, W1c) and writes
only its report under ``out/internal/`` (``predict wind-screen``). Nothing served, no model,
no why text and no learn file reads it. It decides only whether a later spec on wind
(SCHOOLS-WIND-CLASS) is written; it re-runs each June.

Every rule here is fixed before the probe is read:

* **Rows.** One row per (district, day) across the sources (the probe; the live shadow once
  W2 lands, which is held): a district-day in both is kept once, as the probe's row, and the
  shadow rows dropped are counted. A wind day in July is left out and counted (LR-SW24 c).
* **Matched days** are picked from the joined rows by the probe's one rule
  (:func:`~snowlight.predict.train.wind_probe_sets`): same district, school year, part of
  year and ``after``, no wind (``wind_any`` false), nearest by (distance in days, the earlier
  date, the district id), at most two. A pair whose wind row and matched day come from two
  sources is *mixed* and counted under the wind row's source.
* **Counted.** A *wind row* is a labeled wind district-day (outcome known) that is not
  ``thin_empty`` and has at least one labeled matched day that is not ``thin_empty``; only
  those matched days count beside it. ``thin_empty`` rows of any set enter neither the lift,
  the null, the drift check nor the floor.
* **The lift**: the mean over wind rows of (wind no-school less the mean of its counted
  matched days' no-school), with a 90% interval that resamples the wind days' dates in
  blocks (2,000 draws, seed 23).
* **The noise null**: on wind rows with two counted matched days, 500 draws (seed 7), each
  resampling the dates in blocks and then, per row, playing one of the two matched days
  (drawn) against the other; the bar is the 95th percentile of the draws' means.
* **The drift check**: on the same rows, the mean of (earlier matched no-school less the
  later one's), with a 99% interval; an interval that leaves out 0 voids the screen.
* **The floor**: at least 300 wind rows, on at least 30 dates, in at least 3 regions with at
  least 5 dates each (a row's region is ``REGION_OF`` of its district's state; a state not
  in it counts toward rows and dates but is no region).
* **Pass**: the lift's lower 90% bound is above 0 and above the null's bar, and the lift on
  strict rows alone (no class code at any of the district's schools) is at least 0 at the
  point; with no strict wind row it does not pass.
"""

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final, Literal

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.predict.geography import REGION_OF
from snowlight.predict.labels import Outcome
from snowlight.predict.live_labels import district_state
from snowlight.predict.train import DEFAULT_OUT, INTERNAL, MATCHED_PICKS, PROBE_FILES
from snowlight.sources.stations.storms import part_of_year

REPORT_PATH: Final = INTERNAL / "predict" / "wind-screen.json"
"""Where ``predict wind-screen`` writes its report (internal: never committed)."""
PROBE_PATH: Final = DEFAULT_OUT / PROBE_FILES[0]
INTERVAL_SEED: Final = 23
INTERVAL_DRAWS: Final = 2_000
NULL_SEED: Final = 7
"""The noise null's seed (the probe's placebo set is its own draw with the same seed)."""
NULL_DRAWS: Final = 500
NULL_QUANTILE: Final = 0.95
LIFT_LEVEL: Final = 0.90
DRIFT_LEVEL: Final = 0.99
FLOOR_ROWS: Final = 300
FLOOR_DATES: Final = 30
FLOOR_REGIONS: Final = 3
FLOOR_REGION_DATES: Final = 5
LEFT_OUT_MONTHS: Final = (7,)
"""Wind days in July are left out (LR-SW24 c: July pools with spring in the probe's rule)."""
TRAINING_ONLY: Final = (2015, 2016, 2017, 2018, 2020)
"""The school years no backtest fold tests (2015-16 to 2018-19, and 2020-21)."""
NORTHERN_ROCKIES: Final = "northern_rockies"
OTHER_REGION: Final = "other"
SOURCES: Final = ("probe", "shadow")
SCREEN_SCHEMA: Final[dict[str, pl.DataType | type[pl.DataType]]] = {
    "source": pl.String,
    "district": pl.String,
    "day": pl.Date,
    "season": pl.Int32,
    "after": pl.Boolean,
    "wind": pl.Boolean,
    "wind_any": pl.Boolean,
    "strict": pl.Boolean,
    "outcome": pl.String,
    "outcome_power": pl.String,
    "unknown_why": pl.String,
    "readers": pl.Int32,
    "power_outage": pl.Int32,
    "groups": pl.List(pl.String),
    "thin_empty": pl.Boolean,
}
"""One screen row per source and district-day: ``wind`` is a wind-marked day (the probe's
``wind`` set), the rest are calm days a wind day can be matched to."""

Verdict = Literal["pass", "fail", "void", "below_floor"]
OutcomeColumn = Literal["outcome", "outcome_power"]


@dataclass(frozen=True, slots=True)
class Day:
    """One labeled, counted day of a pair: its no-school and delay marks."""

    day: date
    source: str
    no_school: float
    delayed: float


@dataclass(frozen=True, slots=True)
class Pair:
    """A counted wind row and its counted matched days (one or two, earlier first)."""

    district: str
    day: date
    source: str
    season: int
    region: str
    after: bool
    strict: bool
    groups: tuple[str, ...]
    wind: Day
    matched: tuple[Day, ...]

    @property
    def mixed(self) -> bool:
        """A matched day from another source than the wind row's."""
        return any(other.source != self.source for other in self.matched)

    def lift(self, delay: bool = False) -> float:
        """The wind day's mark less the mean of its matched days' marks."""
        if delay:
            return self.wind.delayed - float(np.mean([m.delayed for m in self.matched]))
        return self.wind.no_school - float(np.mean([m.no_school for m in self.matched]))


def region_of(district: str) -> str:
    """``REGION_OF`` of the district's state (the state its LEAID's first two digits name),
    :data:`OTHER_REGION` when the state is in none."""
    return REGION_OF.get(district_state(district)) or OTHER_REGION


def probe_rows(probe: pl.DataFrame) -> pl.DataFrame:
    """The probe's screen rows: one per district-day (a matched day two wind days share, and
    its placebo copy, once)."""
    return (
        probe.with_columns(pl.lit("probe").alias("source"), (pl.col("set") == "wind").alias("wind"))
        .select(list(SCREEN_SCHEMA))
        .cast(pl.Schema(SCREEN_SCHEMA))
        .unique(["district", "day"], keep="first", maintain_order=True)
        .sort("district", "day")
    )


def join_sources(
    probe: pl.DataFrame, shadow: pl.DataFrame | None = None
) -> tuple[pl.DataFrame, int]:
    """The probe's rows and the shadow's (``SCREEN_SCHEMA``), one per (district, day): a
    district-day in both is kept as the probe's row. Returns the rows and the count of shadow
    rows dropped."""
    if shadow is None or shadow.height == 0:
        return probe.sort("district", "day"), 0
    shadow = shadow.select(list(SCREEN_SCHEMA)).cast(pl.Schema(SCREEN_SCHEMA))
    kept = shadow.join(probe.select("district", "day"), on=["district", "day"], how="anti")
    return pl.concat([probe, kept]).sort("district", "day"), shadow.height - kept.height


def _counted(outcome: str | None) -> bool:
    return outcome is not None and outcome != Outcome.UNKNOWN.value


def _day(row: Mapping[str, object], column: OutcomeColumn) -> Day:
    outcome = row[column]
    day = row["day"]
    assert isinstance(day, date)  # noqa: S101 - the schema's Date column
    return Day(
        day=day,
        source=str(row["source"]),
        no_school=float(outcome == Outcome.NO_SCHOOL.value),
        delayed=float(outcome == Outcome.DELAYED.value),
    )


@dataclass(frozen=True, slots=True)
class Pairing:
    """The pairs of one outcome column, and what was left out on the way."""

    pairs: tuple[Pair, ...]
    wind_days: int
    left_out_july: int
    wind_unlabeled: int
    wind_thin_empty: int
    no_counted_match: int


def pair_rows(rows: pl.DataFrame, column: OutcomeColumn = "outcome") -> Pairing:
    """Match each wind row of ``rows`` (joined, one per district-day) to its calm days by the
    probe's one rule, then keep the counted ones (labeled under ``column``, not
    ``thin_empty``)."""
    records = rows.sort("district", "day").to_dicts()
    pools: dict[tuple[str, int, str, bool], list[dict[str, object]]] = {}
    for row in records:
        if not row["wind_any"] and not row["wind"]:
            day = row["day"]
            assert isinstance(day, date)  # noqa: S101 - the schema's Date column
            key = (str(row["district"]), int(str(row["season"])), part_of_year(day))
            pools.setdefault((*key, bool(row["after"])), []).append(row)
    pairs: list[Pair] = []
    wind_days = july = unlabeled = thin = unmatched = 0
    for row in records:
        if not row["wind"]:
            continue
        wind_days += 1
        day = row["day"]
        assert isinstance(day, date)  # noqa: S101 - the schema's Date column
        district = str(row["district"])
        if day.month in LEFT_OUT_MONTHS:
            july += 1
            continue
        if row["thin_empty"]:
            thin += 1
            continue
        if not _counted(_text(row[column])):
            unlabeled += 1
            continue
        pool = pools.get(
            (district, int(str(row["season"])), part_of_year(day), bool(row["after"])), []
        )
        picks = sorted(pool, key=lambda other: _distance(other, day, district))[:MATCHED_PICKS]
        counted = sorted(
            (
                _day(other, column)
                for other in picks
                if not other["thin_empty"] and _counted(_text(other[column]))
            ),
            key=lambda found: found.day,
        )
        if not counted:
            unmatched += 1
            continue
        groups = row["groups"]
        pairs.append(
            Pair(
                district=district,
                day=day,
                source=str(row["source"]),
                season=int(str(row["season"])),
                region=region_of(district),
                after=bool(row["after"]),
                strict=bool(row["strict"]),
                groups=tuple(sorted(set(groups))) if isinstance(groups, list) else (),
                wind=_day(row, column),
                matched=tuple(counted),
            )
        )
    return Pairing(tuple(pairs), wind_days, july, unlabeled, thin, unmatched)


def _text(value: object) -> str | None:
    return None if value is None else str(value)


def _distance(other: Mapping[str, object], day: date, district: str) -> tuple[int, date, str]:
    found = other["day"]
    assert isinstance(found, date)  # noqa: S101 - the schema's Date column
    return (abs((found - day).days), found, district)


def _blocks(pairs: Sequence[Pair]) -> tuple[list[date], dict[date, list[int]]]:
    rows_of: dict[date, list[int]] = {}
    for index, pair in enumerate(pairs):
        rows_of.setdefault(pair.day, []).append(index)
    return sorted(rows_of), rows_of


def block_interval(
    values: Sequence[float],
    days: Sequence[date],
    level: float,
    *,
    seed: int = INTERVAL_SEED,
    draws: int = INTERVAL_DRAWS,
) -> tuple[float, float] | None:
    """The ``level`` interval of the mean of ``values`` over ``draws`` resamples of their
    dates with replacement (every value of a drawn date goes with it); None with no value."""
    if not values:
        return None
    dates = sorted(set(days))
    index = {day: position for position, day in enumerate(dates)}
    sums = np.zeros(len(dates))
    counts = np.zeros(len(dates))
    for value, day in zip(values, days, strict=True):
        sums[index[day]] += value
        counts[index[day]] += 1
    drawn = np.random.default_rng(seed).integers(0, len(dates), size=(draws, len(dates)))
    means = sums[drawn].sum(axis=1) / counts[drawn].sum(axis=1)
    tail = (1 - level) / 2
    low, high = np.quantile(means, [tail, 1 - tail])
    return float(low), float(high)


def noise_bar(
    pairs: Sequence[Pair], *, seed: int = NULL_SEED, draws: int = NULL_DRAWS
) -> float | None:
    """The noise null's bar: the 95th percentile, over ``draws`` draws, of the mean of one
    matched day played against the other, on pairs with two counted matched days, the dates
    resampled in blocks first. None with no such pair."""
    two = [pair for pair in pairs if len(pair.matched) == MATCHED_PICKS]
    if not two:
        return None
    dates, rows_of = _blocks(two)
    gaps = np.array([pair.matched[0].no_school - pair.matched[1].no_school for pair in two])
    rng = np.random.default_rng(seed)
    means = np.empty(draws)
    for draw in range(draws):
        drawn = rng.integers(0, len(dates), size=len(dates))
        rows: npt.NDArray[np.int64] = np.concatenate(
            [np.array(rows_of[dates[int(at)]], dtype=np.int64) for at in drawn]
        )
        signs = np.where(rng.integers(0, MATCHED_PICKS, size=rows.size) == 0, 1.0, -1.0)
        means[draw] = float(np.mean(signs * gaps[rows]))
    return float(np.quantile(means, NULL_QUANTILE))


def lift_summary(pairs: Sequence[Pair], *, delay: bool = False) -> dict[str, object]:
    """Rows, dates, the lift at the point and its 90% date-block interval."""
    values = [pair.lift(delay=delay) for pair in pairs]
    interval = block_interval(values, [pair.day for pair in pairs], LIFT_LEVEL)
    return {
        "rows": len(pairs),
        "dates": len({pair.day for pair in pairs}),
        "lift": round(float(np.mean(values)), 6) if values else None,
        "low": None if interval is None else round(interval[0], 6),
        "high": None if interval is None else round(interval[1], 6),
    }


def drift_check(pairs: Sequence[Pair]) -> dict[str, object]:
    """On pairs with two counted matched days: the mean of (earlier matched no-school less
    the later one's) and its 99% interval; ``void`` when the interval leaves out 0."""
    two = [pair for pair in pairs if len(pair.matched) == MATCHED_PICKS]
    values = [pair.matched[0].no_school - pair.matched[1].no_school for pair in two]
    interval = block_interval(values, [pair.day for pair in two], DRIFT_LEVEL)
    void = interval is not None and (interval[0] > 0 or interval[1] < 0)
    return {
        "rows": len(two),
        "drift": round(float(np.mean(values)), 6) if values else None,
        "low": None if interval is None else round(interval[0], 6),
        "high": None if interval is None else round(interval[1], 6),
        "void": void,
    }


def floor_check(pairs: Sequence[Pair]) -> dict[str, object]:
    """The supply floor on the lift's own rows."""
    region_dates: dict[str, set[date]] = {}
    for pair in pairs:
        region_dates.setdefault(pair.region, set()).add(pair.day)
    regions = sorted(
        name
        for name, days in region_dates.items()
        if name != OTHER_REGION and len(days) >= FLOOR_REGION_DATES
    )
    dates = len({pair.day for pair in pairs})
    return {
        "rows": len(pairs),
        "dates": dates,
        "region_dates": {name: len(days) for name, days in sorted(region_dates.items())},
        "regions_with_5_dates": regions,
        "met": len(pairs) >= FLOOR_ROWS and dates >= FLOOR_DATES and len(regions) >= FLOOR_REGIONS,
        "needs": {
            "rows": FLOOR_ROWS,
            "dates": FLOOR_DATES,
            "regions": FLOOR_REGIONS,
            "dates_per_region": FLOOR_REGION_DATES,
        },
    }


def verdict(
    overall: Mapping[str, object],
    bar: float | None,
    strict: Mapping[str, object],
    floor: Mapping[str, object],
    drift: Mapping[str, object],
) -> tuple[Verdict, list[str]]:
    """The screen's verdict, with every reason it does not pass (none on a pass)."""
    reasons: list[str] = []
    if not floor["met"]:
        reasons.append("below the supply floor")
    if drift["void"]:
        reasons.append("the matched days drift (the 99% interval leaves out 0)")
    elif drift["rows"] == 0:
        reasons.append("no wind row has two counted matched days: no drift check and no bar")
    low = overall["low"]
    if not isinstance(low, float) or low <= 0:
        reasons.append("the lift's lower 90% bound is not above 0")
    if bar is None or not isinstance(low, float) or low <= bar:
        reasons.append("the lift's lower 90% bound is not above the noise bar")
    strict_lift = strict["lift"]
    if not isinstance(strict_lift, float):
        reasons.append("no strict wind row")
    elif strict_lift < 0:
        reasons.append("the strict rows' lift is below 0")
    if not reasons:
        return "pass", reasons
    if not floor["met"]:
        return "below_floor", reasons
    if drift["void"]:
        return "void", reasons
    return "fail", reasons


def _by(
    pairs: Sequence[Pair], key: Callable[[Pair], Iterable[str]]
) -> dict[str, dict[str, object]]:
    groups: dict[str, list[Pair]] = {}
    for pair in pairs:
        for name in key(pair):
            groups.setdefault(name, []).append(pair)
    return {name: lift_summary(found) for name, found in sorted(groups.items())}


def _set_counts(rows: pl.DataFrame) -> dict[str, object]:
    unknown = rows.filter(pl.col("outcome") == Outcome.UNKNOWN.value)
    return {
        "rows": rows.height,
        "dates": rows["day"].n_unique(),
        "labeled": int((rows["outcome"] != Outcome.UNKNOWN.value).sum()),
        "thin_empty": int(rows["thin_empty"].sum()),
        "no_reader": int((rows["readers"] == 0).sum()),
        "unknown_why": {
            str(name): int(count)
            for name, count in unknown.group_by("unknown_why")
            .len()
            .sort("unknown_why", nulls_last=True)
            .iter_rows()
        },
        "power_outage_rows": int((rows["power_outage"] > 0).sum()),
    }


def screen(
    probe: pl.DataFrame,
    shadow: pl.DataFrame | None = None,
    probe_stats: Mapping[str, object] | None = None,
) -> dict[str, object]:
    """The G-W1 report from the probe frame (``labels-wind-probe.parquet``), the shadow's
    screen rows (None while W2 is held) and the probe's counts."""
    rows, dropped = join_sources(probe_rows(probe), shadow)
    pairing = pair_rows(rows)
    pairs = pairing.pairs
    overall = lift_summary(pairs)
    two = [pair for pair in pairs if len(pair.matched) == MATCHED_PICKS]
    bar = noise_bar(pairs)
    strict = lift_summary([pair for pair in pairs if pair.strict])
    floor = floor_check(pairs)
    drift = drift_check(pairs)
    result, reasons = verdict(overall, bar, strict, floor, drift)
    probe_pairs = [pair for pair in pairs if pair.source == "probe"]
    power = pair_rows(rows.filter(pl.col("source") == "probe"), "outcome_power")
    source_counts: dict[str, object] = {}
    for source in SOURCES:
        mine = rows.filter(pl.col("source") == source)
        source_counts[source] = {
            "wind": _set_counts(mine.filter(pl.col("wind"))),
            "calm": _set_counts(mine.filter(~pl.col("wind"))),
            "pairs": sum(1 for pair in pairs if pair.source == source),
            "mixed_pairs": sum(1 for pair in pairs if pair.source == source and pair.mixed),
        }
    sets: dict[str, object] = {}
    for name in ("wind", "matched", "placebo"):
        found = probe.filter(pl.col("set") == name).unique(["district", "day"])
        sets[name] = _set_counts(found.with_columns(pl.col("readers").cast(pl.Int32)))
    stats = probe_stats or {}
    return {
        "verdict": result,
        "reasons": reasons,
        "lift": overall,
        "noise_bar": None if bar is None else round(bar, 6),
        "noise_rows": lift_summary(two),
        "strict": strict,
        "floor": floor,
        "drift": drift,
        "delay_lift": lift_summary(pairs, delay=True),
        "pairs_with_two_matched": len(two),
        "left_out": {
            "wind_days": pairing.wind_days,
            "july": pairing.left_out_july,
            "thin_empty": pairing.wind_thin_empty,
            "unlabeled": pairing.wind_unlabeled,
            "no_counted_match": pairing.no_counted_match,
        },
        "by_region": _by(pairs, lambda pair: [pair.region]),
        "without_northern_rockies": lift_summary(
            [pair for pair in pairs if pair.region != NORTHERN_ROCKIES]
        ),
        "by_part_of_year": _by(pairs, lambda pair: [part_of_year(pair.day)]),
        "after": lift_summary([pair for pair in pairs if pair.after]),
        "training_only_seasons": lift_summary(
            [pair for pair in pairs if pair.season in TRAINING_ONLY]
        ),
        "test_seasons": lift_summary([pair for pair in pairs if pair.season not in TRAINING_ONLY]),
        "by_source": _by(pairs, lambda pair: [pair.source]),
        "sources": source_counts,
        "shadow_dropped": dropped,
        "by_station_group": _by(pairs, lambda pair: pair.groups or ("none",)),
        "probe_power": {
            "power_outage_rows": int((probe["power_outage"] > 0).sum()),
            "lift": lift_summary(power.pairs),
            "lift_same_rows": lift_summary(probe_pairs),
        },
        "probe_sets": sets,
        "peer_rule": stats.get("peer_rule"),
        "plan": stats.get("plan"),
        "probe_labels_sha256": stats.get("labels_sha256"),
        "seeds": {"interval": INTERVAL_SEED, "null": NULL_SEED},
    }


def _fmt(summary: object) -> str:
    if not isinstance(summary, Mapping):
        return "none"
    lift = summary.get("lift")
    if lift is None:
        return f"{summary.get('rows', 0)} rows: no lift"
    return (
        f"{summary['rows']} rows on {summary['dates']} dates: {lift:+.3f} "
        f"[{summary['low']:+.3f}, {summary['high']:+.3f}]"
    )


def report_lines(report: Mapping[str, object]) -> list[str]:
    """The lines ``predict wind-screen`` prints."""
    floor = report["floor"]
    drift = report["drift"]
    left = report["left_out"]
    assert isinstance(floor, Mapping)  # noqa: S101 - built by screen()
    assert isinstance(drift, Mapping)  # noqa: S101
    assert isinstance(left, Mapping)  # noqa: S101
    sources = report["sources"]
    assert isinstance(sources, Mapping)  # noqa: S101
    reasons = report["reasons"]
    assert isinstance(reasons, list)  # noqa: S101
    bar = report["noise_bar"]
    regions = floor["regions_with_5_dates"]
    drift_text = (
        ""
        if drift["drift"] is None
        else f", {drift['drift']:+.3f} [{drift['low']:+.3f}, {drift['high']:+.3f}] (99%)"
    )
    lines = [
        f"G-W1: {report['verdict']}" + "".join(f"; {why}" for why in reasons),
        f"lift (no school): {_fmt(report['lift'])}",
        "noise bar: "
        + ("none" if bar is None else f"{bar:+.3f}")
        + f"; lift on its rows: {_fmt(report['noise_rows'])}",
        f"strict rows: {_fmt(report['strict'])}",
        f"delay lift: {_fmt(report['delay_lift'])}",
        f"floor: {floor['rows']} rows, {floor['dates']} dates, regions with 5+ dates "
        f"{len(regions)} ({', '.join(regions) or 'none'}); needs {FLOOR_ROWS}, {FLOOR_DATES}, "
        f"{FLOOR_REGIONS}",
        f"drift: {drift['rows']} rows" + drift_text + ("; void" if drift["void"] else ""),
        f"wind days {left['wind_days']}: left out {left['july']} in July, "
        f"{left['thin_empty']} thin_empty, {left['unlabeled']} unknown, "
        f"{left['no_counted_match']} with no counted matched day",
    ]
    for source, found in sources.items():
        assert isinstance(found, Mapping)  # noqa: S101
        wind, calm = found["wind"], found["calm"]
        assert isinstance(wind, Mapping)  # noqa: S101
        assert isinstance(calm, Mapping)  # noqa: S101
        lines.append(
            f"{source}: {wind['rows']} wind rows ({wind['thin_empty']} thin_empty), "
            f"{calm['rows']} calm rows ({calm['thin_empty']} thin_empty), {found['pairs']} "
            f"pairs, {found['mixed_pairs']} mixed"
        )
    lines.append(f"shadow rows dropped as duplicates: {report['shadow_dropped']}")
    return lines


def load_probe(path: Path) -> tuple[pl.DataFrame, dict[str, object]]:
    """The probe frame and its counts (``labels-wind-probe-stats.json`` beside it)."""
    import json  # noqa: PLC0415

    stats_path = path.with_name(PROBE_FILES[1])
    stats = json.loads(stats_path.read_text(encoding="utf-8")) if stats_path.is_file() else {}
    return pl.read_parquet(path), stats

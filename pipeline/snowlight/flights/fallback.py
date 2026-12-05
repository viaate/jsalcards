"""The rough-weather fallback for the committed model, once (FLIGHTS-STORM-A, docs/flights.md
"Rough-weather fallback").

The band gate itself (:func:`snowlight.flights.train.band_gate`) runs inside every refit's
:func:`~snowlight.flights.train.fit_and_gate`, on that refit's own validation year. This module
sets it for the model already committed, whose history was lost: the history is fetched again,
the gating fit is run again with the committed model's choices pinned (its inputs and its usual
rates' window), its airport gates are compared with the committed ones (a flip count over
:data:`FLIP_LIMIT` stops), and the band gate is set on the validation year with the pool taken
from the committed model's failed gates. The committed model is then written again with only
``fits[].fallback`` added, and the test year scores it once, as a second view
(``snowlight flights fallback``).
"""

import dataclasses
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Final

import polars as pl

from snowlight.flights import artifact as artifact_module
from snowlight.flights import model as fm
from snowlight.flights import report, train
from snowlight.flights.airports import Airport
from snowlight.flights.bts import Month, kept_months
from snowlight.flights.bts import months as months_between
from snowlight.flights.obs import FLAGS
from snowlight.schemas.flights import FlightsWhy

SIX: Final = report.SIX
"""The six airports the owner asked about: their lines come first in ``fallback.md``."""
FLIP_LIMIT: Final = 0.05
"""Gate flips over this share of the bits passing in either fit stop the run (the data source
changed): the lead decides."""
COVERAGE: Final = 0.90
"""An airport with any month under this share of its hours in the hourly reports is left out
of the gating fit and of the fallback (it keeps its committed gates and gets no fallback)."""
PINNED_YEARS: Final = 3
"""The committed model's usual rates' window (docs/flights.md "The model")."""
BAND_NAMES: Final = report.BAND_NAMES


# --- the hourly reports ---------------------------------------------------------------------


class DoubledHourError(ValueError):
    """A station's hour is in the month files twice (:func:`obs.before_runs` sums hours)."""


@dataclasses.dataclass(frozen=True)
class Seam:
    """Where one source hands over to the next, station by station: each station's own hour
    (UTC), and ``default`` for a station not named."""

    by_station: Mapping[str, datetime]
    default: datetime


Bound = datetime | Seam
"""One end of a source's hours: the same hour for every station, or a :class:`Seam`."""


def own_ends(paths: Sequence[Path], default: datetime) -> Seam:
    """The hour after each station's last report in ``paths``, as a :class:`Seam`: the next
    source takes over from there, so a station whose files end early loses no hour the next
    source holds (the open-data bucket's 2025 ISD files end on different days, from Aug 24 to
    Aug 27). ``default`` stands for a station with no report in them."""
    if not paths:
        return Seam({}, default)
    ends = (
        pl.scan_parquet(list(paths))
        .group_by("station")
        .agg(pl.col("hour").max())
        .collect()
        .sort("station")
    )
    return Seam(
        {
            str(row["station"]): row["hour"] + timedelta(hours=1)
            for row in ends.iter_rows(named=True)
        },
        default,
    )


def _bound(frame: pl.LazyFrame, bound: Bound, name: str) -> pl.LazyFrame:
    if isinstance(bound, datetime):
        return frame.with_columns(pl.lit(bound).cast(pl.Datetime("us", "UTC")).alias(name))
    stations = pl.LazyFrame(
        {"station": list(bound.by_station), name: list(bound.by_station.values())},
        schema={"station": pl.String, name: pl.Datetime("us", "UTC")},
    )
    return frame.join(stations, on="station", how="left").with_columns(
        pl.col(name).fill_null(pl.lit(bound.default).cast(pl.Datetime("us", "UTC")))
    )


def month_files(
    sources: Sequence[tuple[Sequence[Path], Bound, Bound]], out: Path
) -> tuple[list[str], int]:
    """Write the hourly flags as month files (``out/<year>_<month>.parquet``, the key unpadded
    as :attr:`snowlight.flights.bts.Month.key`), from per station-year files: each source is
    its files and the hours it supplies (``[start, end)``, UTC, the same for every station or a
    :class:`Seam` station by station). A month is built from every
    file whose hours reach it, so a local-time calendar year that runs past 05Z on Jan 1 puts
    those hours in January of the next year; where two year files of one source both hold an
    hour (the same report), it is kept once, with a flag set where either file sets it.

    Out: the months written, and how many station-hours were held twice within a source.

    Raises:
        DoubledHourError: a station's hour comes from two sources (their spans overlap), so
            :func:`snowlight.flights.obs.before_runs`, which sums hours, would count it twice.
    """
    parts = []
    merged = 0
    for index, (paths, start, end) in enumerate(sources):
        if not paths:
            continue
        frame = (
            _bound(_bound(pl.scan_parquet(list(paths)), start, "_start"), end, "_end")
            .filter((pl.col("hour") >= pl.col("_start")) & (pl.col("hour") < pl.col("_end")))
            .select("station", "hour", *FLAGS)
        )
        merged += int(
            frame.group_by("station", "hour")
            .len()
            .filter(pl.col("len") > 1)
            .select(pl.len())
            .collect()
            .item()
        )
        parts.append(
            frame.group_by("station", "hour")
            .agg(pl.col(*FLAGS).any())
            .with_columns(pl.lit(index).alias("source"))
        )
    if not parts:
        return [], merged
    hourly = pl.concat(parts).with_columns(
        pl.col("hour").dt.year().alias("y"), pl.col("hour").dt.month().alias("m")
    )
    doubled = hourly.group_by("station", "hour").len().filter(pl.col("len") > 1).collect()
    if not doubled.is_empty():
        first = doubled.sort("station", "hour").row(0, named=True)
        raise DoubledHourError(
            f"{len(doubled)} station-hours from two sources (first {first['station']} "
            f"{first['hour']})"
        )
    out.mkdir(parents=True, exist_ok=True)
    written = []
    table = hourly.drop("source").collect()
    for (year, month), rows in sorted(table.partition_by(["y", "m"], as_dict=True).items()):
        key = Month(int(str(year)), int(str(month))).key
        rows.drop("y", "m").sort("station", "hour").write_parquet(out / f"{key}.parquet")
        written.append(key)
    return written, merged


def coverage(obs_root: Path, stations: Sequence[str], first: Month, last: Month) -> pl.DataFrame:
    """Per station and month from ``first`` to ``last``: the hours the month files hold and
    their share of the month's hours (``station``, ``month``, ``hours``, ``share``)."""
    rows = []
    for month in months_between(first, last):
        path = obs_root / f"{month.key}.parquet"
        start = datetime(month.year, month.month, 1, tzinfo=UTC)
        after = month.back(-1)
        hours = (datetime(after.year, after.month, 1, tzinfo=UTC) - start) / timedelta(hours=1)
        held: dict[str, int] = {}
        if path.is_file():
            counts = pl.read_parquet(path, columns=["station"]).group_by("station").len()
            held = {str(r["station"]): int(r["len"]) for r in counts.iter_rows(named=True)}
        rows += [
            {
                "station": station,
                "month": month.key,
                "hours": held.get(station, 0),
                "share": held.get(station, 0) / hours,
            }
            for station in stations
        ]
    return pl.DataFrame(
        rows, schema={"station": pl.String, "month": pl.String, "hours": pl.Int64, "share": float}
    )


def first_thin_months(table: pl.DataFrame) -> dict[str, str]:
    """Per station with a month under :data:`COVERAGE`: its first such month and the share of
    its hours there (``2025_8 89%``)."""
    out: dict[str, str] = {}
    rows = table.filter(pl.col("share") < COVERAGE).iter_rows(named=True)
    for row in sorted(rows, key=lambda r: tuple(int(x) for x in str(r["month"]).split("_"))):
        out.setdefault(str(row["station"]), f"{row['month']} {100 * float(row['share']):.0f}%")
    return out


def thin(table: pl.DataFrame) -> list[str]:
    """The stations with any month under :data:`COVERAGE` of its hours."""
    return sorted(table.filter(pl.col("share") < COVERAGE).get_column("station").unique().to_list())


# --- the checks before the gate ---------------------------------------------------------------


def usual_mismatch(committed: artifact_module.Artifact, tables: train.Tables) -> list[str]:
    """Where the usual rates of the pinned window, from the history fetched again, differ from
    the committed model's in tenths of a percent (per airport, table, kind, block and month):
    the pin holds only if this is empty."""
    out = []
    for table in ("dep", "arr"):
        again, _ = artifact_module.base_tables(tables.base[table])
        for code, kinds in sorted(committed.base.get(table, {}).items()):
            mine = again.get(code)
            if mine is None:
                out.append(f"{table} {code}: not in the history fetched again")
                continue
            for kind in ("canc", "late"):
                for block in range(5):
                    for month in range(12):
                        said = round(1000 * kinds[kind][block][month])
                        new = round(1000 * mine[kind][block][month])
                        if said != new:
                            out.append(
                                f"{table} {code} {kind} block {block} month {month + 1}: "
                                f"{said} against {new} per mille"
                            )
    return out


@dataclasses.dataclass(frozen=True, slots=True)
class Flips:
    """The gating fit's airport gates against the committed model's."""

    either: int
    """Bits (airport, target, lead) that pass in either."""
    flips: tuple[tuple[str, str, int, bool], ...]
    """Those that differ: airport, target, lead and whether the refit passes it."""

    @property
    def share(self) -> float:
        """The flips over :attr:`either`."""
        return len(self.flips) / self.either if self.either else 0.0

    @property
    def stop(self) -> bool:
        """Whether they exceed :data:`FLIP_LIMIT`."""
        return self.share > FLIP_LIMIT


def flips(gating: fm.Model, committed: fm.Model, codes: Sequence[str]) -> Flips:
    """The gate flips at ``codes`` (the airports in the gating fit): over the bits passing in
    either fit."""
    either = 0
    found = []
    for code in sorted(codes):
        for target in fm.TARGETS:
            for lead in fm.leads():
                new = gating.is_published(code, target, lead)
                old = committed.is_published(code, target, lead)
                if new or old:
                    either += 1
                if new != old:
                    found.append((code, target, lead, new))
    return Flips(either=either, flips=tuple(found))


# --- the report ---------------------------------------------------------------------------------


def markdown(  # noqa: PLR0912, PLR0913 - the run's findings
    validated: Sequence[train.Tested],
    *,
    found: Flips,
    left_out: Sequence[str],
    pinned: Mapping[str, str],
    committed: fm.Model,
    kept: Mapping[tuple[str, int], Mapping[FlightsWhy, frozenset[str]]],
    split: tuple[date, date],
    second_view: Sequence[str] = (),
) -> str:
    """``fallback.md``: every band's validation-year lines, the flips, the pinned choices, the
    airports left out and the reasons for the six and for every airport, target and lead."""
    lines = [
        "# Flights: the rough-weather fallback for the committed model",
        "",
        f"Validation year: {split[0]} to {split[1]}. The gating fit (the years before it) is the",
        "committed model's, run again on the history fetched again, with its inputs and its",
        f"usual rates' window ({PINNED_YEARS} years) pinned. Every band below was gated alone on",
        "that year, at the airports whose committed gate failed for that target and lead; the",
        "test year chose nothing. That test year (Oct 2025 to Sep 2026) was already read band",
        "by band before this gate was fixed (the wind lane and the spec), so any test-year",
        "figure for the fallback is a second view on a year already looked at, not a fresh",
        "test. The fresh test is the year from Oct 2026, scored month by month as BTS posts it.",
        "",
        "## What changes at EWR JFK LGA PHL BOS DCA",
        "",
    ]
    chosen: dict[tuple[str, int], dict[FlightsWhy, frozenset[str]]] = {}
    for test in validated:
        for line in test.bands:
            if line.kept:
                chosen.setdefault((line.target, line.lead), {})[line.band] = frozenset(
                    line.choice.kept
                )
    holes = {item.split(" ")[0]: item for item in left_out}

    def where(
        code: str, bands: Mapping[tuple[str, int], Mapping[FlightsWhy, frozenset[str]]]
    ) -> str:
        return "; ".join(
            f"{target} lead {lead} in {BAND_NAMES[band]}"
            for (target, lead), by_band in sorted(bands.items())
            for band, codes in sorted(by_band.items())
            if code in codes
        )

    for code in SIX:
        if code in holes:
            said = (
                f"nothing: left out of the gating fit, its hourly reports have holes "
                f"({holes[code].split(' ', 1)[1].strip('()')}); the usual rate stays wherever its "
                "own gate failed"
            )
        elif found.stop:
            would = where(code, chosen)
            said = (
                "nothing: the run stopped at its gate flips, so the usual rate stays wherever "
                "its own gate failed"
                + (f" (the band gate alone kept it in {would})" if would else "")
            )
        elif shown := where(code, kept):
            said = f"the model's chance in {shown}, the usual rate elsewhere"
        else:
            said = "nothing: the usual rate stays wherever its own gate failed"
        lines.append(f"- {code}: {said}.")
    lines += ["", "## Kept bands", ""]
    listed = chosen if found.stop else kept
    if found.stop and listed:
        lines += [
            "Stopped at the gate flips (below): none of these is published and nothing shown",
            "changes. The band gate on the validation year kept:",
            "",
        ]
    for (target, lead), bands in sorted(listed.items()):
        for band, codes in sorted(bands.items()):
            lines.append(
                f"- {target} lead {lead}, {BAND_NAMES[band]}: {len(codes)} airports "
                f"({' '.join(sorted(codes))})."
            )
    if not listed:
        lines.append("None: no band passed. Nothing shown changes; the usual rate stays.")
    lines += [
        "",
        "## The checks before the gate",
        "",
        *[f"- {name}: {value}" for name, value in pinned.items()],
        f"- Left out (a month under {100 * COVERAGE:.0f}% of its hours in the reports; in "
        f"brackets the first such month and its share): {len(left_out)} airports: "
        f"{', '.join(left_out) or 'none'}. They keep their committed gates and get no fallback.",
        f"- Gate flips against the committed model: {len(found.flips)} of {found.either} bits "
        f"passing in either ({100 * found.share:.1f}%; the stop is over {100 * FLIP_LIMIT:.0f}%)"
        + (". STOPPED: the lead decides." if found.stop else "."),
    ]
    for target in fm.TARGETS:
        for lead in fm.leads():
            mine = [f for f in found.flips if f[1] == target and f[2] == lead]
            if mine:
                lines.append(
                    f"  - {target} lead {lead}: "
                    + " ".join(f"{code}{'+' if new else '-'}" for code, _, _, new in mine)
                )
    lines += ["", "(+: passes in the refit only; -: passes in the committed model only.)", ""]
    lines += ["## Every band on the validation year", ""]
    for test in validated:
        for line in test.bands:
            lines += report.band_lines(line, committed, [item.split(" ")[0] for item in left_out])
    lines += [
        "## Why each gate failed, on the validation year (the refit's own checks)",
        "",
        "The six first, then every airport. The committed gate is what the files follow.",
        "",
        "airport | target | lead | refit passes | committed passes | why not (refit)",
        "--- | --- | --- | --- | --- | ---",
    ]
    by_code: dict[str, list[str]] = {}
    for test in validated:
        for code in sorted(test.airports):
            why = test.reasons.get(code, ())
            refit = not why
            by_code.setdefault(code, []).append(
                f"{code} | {test.target} | {test.lead} | {'yes' if refit else 'no'} | "
                f"{'yes' if committed.is_published(code, test.target, test.lead) else 'no'} | "
                + (", ".join(why) or "")
            )
    for code in [*[c for c in SIX if c in by_code], *sorted(set(by_code) - set(SIX))]:
        lines += by_code[code]
    if second_view:
        lines += ["", "## The test year, once, as published (a second view)", "", *second_view]
    return "\n".join(lines) + "\n"


# --- the run ----------------------------------------------------------------------------------


def _span(window: tuple[date, date] | None) -> str:
    """A date window as ISO dates, both ends inclusive."""
    return "none" if window is None else f"{window[0].isoformat()} to {window[1].isoformat()}"


def _now() -> datetime:
    return datetime.now(UTC).replace(microsecond=0)


def run(  # noqa: PLR0913, PLR0915 - the steps  # pragma: no cover - the history on disk
    raw: Path,
    model_path: Path,
    out: Path,
    airports: Sequence[Airport],
    *,
    first_run: date = date(2020, 6, 1),
    coverage_last: Month | None = None,
    say: Callable[[str], None] = print,
) -> int:
    """``snowlight flights fallback``: 0 when the model file was written again, 2 when the
    pinned usual rates do not match, 3 when the gate flips stop the run, 1 when a month of
    reports is missing. ``coverage_last``: the last month the coverage check reads (default the
    newest BTS month); every month is still needed in the reports."""
    from snowlight.flights import build  # noqa: PLC0415 - the history readers

    out.mkdir(parents=True, exist_ok=True)
    committed = artifact_module.read(model_path)
    kept_bts = kept_months(raw / "bts")
    first = Month(first_run.year, first_run.month).back(1)
    gaps = build.observed_gaps(raw / "obs", first_run, kept_bts[0], kept_bts[-1])
    if gaps:
        say(f"flights fallback: the reports lack {len(gaps)} months ({', '.join(gaps[:6])})")
        return 1
    last = kept_bts[-1] if coverage_last is None else coverage_last
    table = coverage(raw / "obs", sorted({a.wx for a in airports}), first, last)
    table.write_csv(out / "coverage.csv")
    thin_stations = set(thin(table))
    first_thin = first_thin_months(table)
    left_out = [
        f"{a.code} ({first_thin[a.wx]})"
        for a in sorted(airports, key=lambda a: a.code)
        if a.wx in thin_stations
    ]
    kept_airports = [a for a in airports if a.wx not in thin_stations]
    say(f"flights fallback: {len(kept_airports)} airports kept, {len(left_out)} left out")
    rows = build.nbs_rows(raw).filter(pl.col("run").dt.date() >= first_run)
    flags = pl.scan_parquet(raw / "obs" / "*.parquet")
    tables = train.assemble(raw / "bts", rows, kept_airports, flags, base_years=PINNED_YEARS)
    mismatch = usual_mismatch(committed, tables)
    pinned = {
        "Coverage checked": (
            f"every month from {first.key} to {last.key}, per airport's station "
            f"(coverage.csv); under {100 * COVERAGE:.0f}% of a month's hours leaves it out"
        ),
        "Inputs (pinned to the committed model's)": " ".join(committed.model.inputs),
        "Usual rates' window (pinned)": f"{PINNED_YEARS} years, {_span(tables.usual_window)}",
        "Usual rates against the committed model's, per mille": (
            "equal" if not mismatch else f"{len(mismatch)} differ (first: {mismatch[0]})"
        ),
    }
    if mismatch:
        (out / "fallback.md").write_text(
            "# Stopped: the pinned usual rates do not match\n\n"
            + "\n".join(f"- {m}" for m in mismatch[:200])
            + "\n"
        )
        say(f"flights fallback: stopped, {len(mismatch)} usual rates differ")
        return 2
    features = train.forecast_features(rows, kept_airports, flags)
    years = train.choose_base_years(features, train.outcomes(raw / "bts", "dep"), tables.split)
    del features
    pinned["Usual rates' window the validation year would choose (a report only)"] = (
        f"{years} years" if years else "every posted year"
    )
    checks = train.validation_day_features(tables)
    chosen, _ = train.choose_inputs(checks)
    pinned["Inputs the validation year would choose (a report only)"] = (
        "the same" if tuple(chosen) == committed.model.inputs else " ".join(chosen)
    )
    gating, validated = train.gate_on_validation(
        tables, committed.model.inputs, reference=committed.model
    )
    found = flips(gating, committed.model, sorted({a.code for a in kept_airports}))
    window = train.validation_of(tables.split)
    split = (window.test_first, window.test_last)
    if found.stop:
        (out / "fallback.md").write_text(
            markdown(
                validated,
                found=found,
                left_out=left_out,
                pinned=pinned,
                committed=committed.model,
                kept={},
                split=split,
            )
        )
        say(f"flights fallback: stopped, {len(found.flips)} of {found.either} gates flip")
        return 3
    published = dataclasses.replace(committed.model, fallback=dict(gating.fallback))
    made = dataclasses.replace(committed, model=published)
    artifact_module.write(made, model_path)
    again = artifact_module.read(model_path)
    if again.model.fallback != published.fallback:  # pragma: no cover - a write that lost it
        raise RuntimeError("the model file lost its fallback")
    # Step 6, once, after the choice: the test year scores the model as published, on every
    # airport the model file serves (a left-out airport keeps its committed gates and shows no
    # fallback), so the record's counts are the live file's.
    del tables
    served = train.assemble(raw / "bts", rows, airports, flags, base_years=PINNED_YEARS)
    tests = train.evaluate(served, published, set_gates=False)
    second = [
        f"- {t.target} lead {t.lead}: the fallback showed {t.fallback_shown.units:,.0f} "
        f"flights ({report.score_line(t.fallback_shown)}); out of selection "
        f"{report.score_line(t.fallback_out)}."
        for t in tests
        if t.target in fm.BLOCK_TARGETS
    ]
    (out / "fallback.md").write_text(
        markdown(
            validated,
            found=found,
            left_out=left_out,
            pinned=pinned,
            committed=committed.model,
            kept=published.fallback,
            split=split,
            second_view=second,
        )
    )
    record = report.track_record(
        tests,
        made.gates(),
        _now(),
        build._usual(served),
        fallback=made.fallback_gates(),
        fit=made.digest(),
    )
    path = out / "files" / "flights" / "track-record.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(record.to_json_bytes())
    (out / "heldout.md").write_text(report.markdown(tests, made.gates(), []))
    kept_count = sum(len(bands) for bands in published.fallback.values())
    say(f"flights fallback: {kept_count} bands kept, model written to {model_path}")
    return 0

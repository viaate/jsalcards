"""How often each place's school mornings are as cold as this one (docs/predict.md, "A very cold
morning with no warning"): ``data/predict/cold-mornings.json.gz``, built by ``snowlight predict
cold-mornings`` and read by :mod:`snowlight.predict.cold_morning`.

For every district three counts: the school mornings a winter forecast, at 9 PM the evening before,
to feel 0, -10 and -20 F or colder at 7 AM (the steps of the forecast history's codes,
:mod:`snowlight.predict.forecast_history`). A school morning is a weekday the site's own calendar
calls a school day and no fixed day off, from October to May. Where the 9 PM forecast could not be
read, the last one of the same evening that could stands for it. A winter counts by the share of its
school mornings from December to February that could be read, and one read too little in any state
stops the build.

A state's own number fades out over its lines; :func:`near_lines` says who lives how near one.

Weather and places only: no outcome is read. The two states of the signed state test
(:data:`KEPT_APART`) are counted in nothing here: a district of theirs, like any the file does not
hold, takes the counts of the nearest one it does (:func:`counts_at`)."""

import argparse
import gzip
import json
import sys
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Final

import numpy as np
import numpy.typing as npt
import polars as pl
from scipy.spatial import cKDTree  # type: ignore[import-untyped]

from snowlight.predict import forecast_adjust
from snowlight.predict.calendar import is_school_day, season_label, season_of
from snowlight.predict.config import PIPELINE_ROOT
from snowlight.predict.geography import EARTH_MILES, STATE_BY_FIPS
from snowlight.predict.morning_obs import EARTH_KM
from snowlight.predict.open_days import fixed_off

type Floats = npt.NDArray[np.float64]

PLACES_PATH: Final = PIPELINE_ROOT / "data" / "predict" / "cold-mornings.json.gz"
SCHEMA_VERSION: Final = 1
KEPT_APART: Final = ("54", "35")
"""West Virginia and New Mexico, by FIPS: their part in the state test is signed and unopened."""
STEPS: Final = (10, 11, 12)
"""The codes of a morning that feels 0, -10 and -20 F or colder (each up to the next)."""
UNREAD: Final = 13
"""The code of a forecast that could not be read."""
SAMPLES: Final = (10, 13)
"""The evening's forecasts that count, from 6 PM to 9 PM (``forecast_adjust.SAMPLE``)."""
READ_SHARE: Final = 0.93
"""A winter read less than this in a state stops the build."""
SMALL: Final = 5
"""A state of this many districts or fewer is not judged by :data:`READ_SHARE` on its own."""
FAR_MILES: Final = 250.0
"""A district with no counts takes no other's from farther than this."""
_MONTHS: Final = (10, 11, 12, 1, 2, 3, 4, 5)
_WINTER: Final = (12, 1, 2)
_HUNDREDTHS: Final = 100


@dataclass(frozen=True, slots=True)
class ColdPlaces:
    """The file, read."""

    winters: tuple[str, str]
    counts: Mapping[str, tuple[float, float, float]]
    """LEAID to its school mornings a winter that feel 0, -10 and -20 F or colder."""


def _school_mornings(days: Collection[date]) -> list[date]:
    return [day for day in sorted(days) if is_school_day(day) and fixed_off(day) is None]


def _winter(path: Path) -> tuple[pl.DataFrame, pl.DataFrame]:
    """One codes file's cold school mornings (``district``, ``step``) and the share of the winter's
    school mornings read for each district."""
    f = pl.col
    codes = (
        pl.scan_parquet(path)
        .filter(
            f("sample").is_between(*SAMPLES)
            & f("night").dt.month().is_in(_MONTHS)
            & ~f("district").str.slice(0, 2).is_in(KEPT_APART)
        )
        .select("district", day="night", sample="sample", step="code_filled")
        .collect()
    )
    nine = codes.filter(f("sample") == SAMPLES[1]).select("district", "day", "step")
    unread = nine.filter(f("step") == UNREAD).select("district", "day")
    earlier = (
        codes.filter((f("sample") < SAMPLES[1]) & (f("step") < UNREAD))
        .join(unread, on=["district", "day"], how="semi")
        .sort("sample")
        .unique(["district", "day"], keep="last", maintain_order=True)
        .select("district", "day", "step")
    )
    mornings = _school_mornings(nine["day"].unique().to_list())
    read = pl.concat([nine.filter(f("step") < UNREAD), earlier]).filter(f("day").is_in(mornings))
    core = [day for day in mornings if day.month in _WINTER]
    if not core:
        raise ValueError(f"{path.name} holds no school morning of a winter")
    shares = (
        nine.select("district")
        .unique()
        .join(
            read.filter(f("day").is_in(core)).group_by("district").agg(read=pl.len()),
            on="district",
            how="left",
        )
        .select("district", share=f("read").fill_null(0) / len(core))
    )
    return read.filter(f("step").is_between(STEPS[0], STEPS[-1])), shares


def _states(shares: pl.DataFrame) -> pl.DataFrame:
    """Each state's mean share read, the least first."""
    return (
        shares.group_by(state=pl.col("district").str.slice(0, 2))
        .agg(pl.col("share").mean(), districts=pl.len())
        .filter(pl.col("districts") > SMALL)
        .sort("share")
    )


def counted(files: Sequence[Path]) -> tuple[pl.DataFrame, list[int]]:
    """The three counts of every district (``n0``, ``n10``, ``n20``) and the winters read.

    Raises:
        ValueError: no file, a winter twice, or one read less than :data:`READ_SHARE` in a state.
    """
    f = pl.col
    tables: list[pl.DataFrame] = []
    winters: list[int] = []
    for path in sorted(files):
        cold, shares = _winter(path)
        winter = season_of(date(int(path.stem.removeprefix("codes-")), 12, 1))
        if winter in winters:
            raise ValueError(f"the winter {season_label(winter)} is there twice")
        low = _states(shares)
        if low.height and float(low["share"][0]) < READ_SHARE:
            raise ValueError(
                f"the winter {season_label(winter)} was read to {float(low['share'][0]):.1%} in "
                f"{STATE_BY_FIPS.get(str(low['state'][0]), 'a state')}, under {READ_SHARE:.0%}"
            )
        winters.append(winter)
        by_step = cold.group_by("district").agg(
            *((f("step") >= step).sum().alias(f"n{k}") for k, step in enumerate(STEPS))
        )
        tables.append(shares.join(by_step, on="district", how="left").fill_null(0))
    if not tables:
        raise ValueError("no codes-<winter>.parquet to count")
    total = pl.concat(tables).group_by("district").agg(f("share", "n0", "n1", "n2").sum())
    return (
        total.filter(f("share") > 0)
        .select(
            "district",
            n0=f("n0") / f("share"),
            n10=f("n1") / f("share"),
            n20=f("n2") / f("share"),
        )
        .sort("district"),
        winters,
    )


def _sphere(lat: Floats, lon: Floats) -> Floats:
    a, o = np.radians(lat), np.radians(lon)
    return np.stack([np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)], axis=1)


def near_lines(  # noqa: PLR0913, PLR0917 - the districts, where they are and whose lines
    ids: Sequence[str],
    lat: Floats,
    lon: Floats,
    regular: npt.NDArray[np.bool_],
    own: Collection[str],
    within: float,
) -> dict[int, tuple[str, float]]:
    """Each district (by its place in ``ids``) within ``within`` km of a district of another
    state, where one of the two states is in ``own`` (upper case): that state and the km. Only
    districts with regular schools (``regular``) say where a state is."""
    mine = np.array(
        ["" if x[:2] in KEPT_APART else STATE_BY_FIPS.get(x[:2], "") for x in ids], dtype=object
    )
    there = (mine != "") & np.isfinite(lat) & np.isfinite(lon)
    asked = np.flatnonzero(there)
    at = _sphere(lat, lon)
    best = np.full(len(ids), np.inf)
    named = np.full(len(ids), "", dtype=object)
    for state in sorted({str(x) for x in mine[there & regular]}):
        group = np.flatnonzero(there & regular & (mine == state))
        chord, _hit = cKDTree(at[group]).query(at[asked])
        km = np.full(len(ids), np.inf)
        km[asked] = 2.0 * EARTH_KM * np.arcsin(np.clip(np.asarray(chord) / 2.0, 0.0, 1.0))
        closer = (mine != state) & (km < best)
        best[closer], named[closer] = km[closer], state
    return {
        i: (str(named[i]), float(best[i]))
        for i in np.flatnonzero(best <= within).tolist()
        if mine[i] in own or named[i] in own
    }


def build(files: Sequence[Path]) -> dict[str, object]:
    """The file's body: the counts in hundredths."""
    table, winters = counted(files)
    if winters != list(range(winters[0], winters[0] + len(winters))):
        raise ValueError(f"the winters are not one after the other: {winters}")
    counts = {
        leaid: [round(n * _HUNDREDTHS) for n in numbers]
        for leaid, *numbers in table.select("district", "n0", "n10", "n20").iter_rows()
    }
    return {
        "schema_version": SCHEMA_VERSION,
        "winters": [season_label(winters[0]), season_label(winters[-1])],
        "districts": counts,
    }


def load(path: Path = PLACES_PATH) -> ColdPlaces:
    """Read the file.

    Raises:
        ValueError: it is of another version, or a count is not a number of mornings.
        OSError: it is not there.
    """
    body = json.loads(gzip.decompress(path.read_bytes()))
    if body.get("schema_version") != SCHEMA_VERSION:
        raise ValueError(f"{path.name}: schema_version {body.get('schema_version')!r}")
    counts: dict[str, tuple[float, float, float]] = {}
    for leaid, (n0, n10, n20) in body["districts"].items():
        if not n0 >= n10 >= n20 >= 0:
            raise ValueError(f"{path.name}: the counts of {leaid} do not fall")
        counts[str(leaid)] = (n0 / _HUNDREDTHS, n10 / _HUNDREDTHS, n20 / _HUNDREDTHS)
    first, last = body["winters"]
    return ColdPlaces((str(first), str(last)), counts)


def counts_at(places: ColdPlaces, ids: Sequence[str], lat: Floats, lon: Floats) -> Floats:
    """The three counts of each district of ``ids``, at the places given: its own, else those of
    the nearest district of ``ids`` that has its own (``nan`` where none is within
    :data:`FAR_MILES`)."""
    found = np.array([places.counts.get(leaid, (np.nan,) * 3) for leaid in ids], dtype=np.float64)
    found = found.reshape(len(ids), 3)
    known = np.isfinite(found[:, 0])
    asked = np.flatnonzero(~known & np.isfinite(lat) & np.isfinite(lon))
    given = np.flatnonzero(known & np.isfinite(lat) & np.isfinite(lon))
    if asked.size and given.size:
        at = _sphere(lat, lon)
        chord, hit = cKDTree(at[given]).query(at[asked])
        miles = 2.0 * EARTH_MILES * np.arcsin(np.clip(np.asarray(chord) / 2.0, 0.0, 1.0))
        near = miles <= FAR_MILES
        found[asked[near]] = found[given[np.asarray(hit)[near]]]
    return found


def moved(before: ColdPlaces, after: ColdPlaces) -> list[str]:
    """How far each state's mean counts moved between two builds, the most first."""
    f = pl.col

    def table(places: ColdPlaces) -> pl.DataFrame:
        rows = [(STATE_BY_FIPS.get(k[:2], "BIE"), *n) for k, n in places.counts.items()]
        return (
            pl.DataFrame(rows, schema=["state", "n0", "n10", "n20"], orient="row")
            .group_by("state")
            .agg(f("n0", "n10", "n20").mean())
        )

    both = table(before).join(table(after), on="state", suffix="_now")
    both = both.with_columns(far=(f("n10_now") - f("n10")).abs()).sort(
        "far", "state", descending=[True, False]
    )
    return [
        f"{row['state']}: at 0 F {row['n0']:.1f} to {row['n0_now']:.1f} school mornings a winter, "
        f"at -10 F {row['n10']:.1f} to {row['n10_now']:.1f}, "
        f"at -20 F {row['n20']:.1f} to {row['n20_now']:.1f}"
        for row in both.iter_rows(named=True)
    ]


def register(actions: "argparse._SubParsersAction[argparse.ArgumentParser]") -> None:
    """Register ``predict cold-mornings``."""
    parser = actions.add_parser(
        "cold-mornings", help="how often each district's school mornings feel that cold"
    )
    parser.add_argument(
        "--codes", type=Path, required=True, help="folder of the forecast history's codes-*.parquet"
    )
    parser.add_argument("--out", type=Path, default=PLACES_PATH)
    parser.set_defaults(handler=run)


def run(args: argparse.Namespace) -> int:
    """Run ``predict cold-mornings``."""
    try:
        before = load(args.out) if args.out.is_file() else None
        body = build(sorted(args.codes.glob("codes-*.parquet")))
        size = forecast_adjust.write(body, args.out)
        after = load(args.out)
    except (OSError, ValueError, KeyError, pl.exceptions.PolarsError) as error:
        sys.stderr.write(f"predict cold-mornings: {type(error).__name__}: {error}\n")
        return 1
    sys.stdout.write(
        f"predict cold-mornings: {args.out} ({size:,} bytes): {len(after.counts):,} districts, "
        f"winters {after.winters[0]} to {after.winters[1]}\n"
    )
    for line in () if before is None else moved(before, after)[:10]:
        sys.stdout.write(f"predict cold-mornings: moved {line}\n")
    return 0

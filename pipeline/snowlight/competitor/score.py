"""Scoring our chance and our competitor's side by side, on the same rows.

A **row** is one district's schools in one ZIP code on one school day as one issue saw it (the
evening before or the morning of): ``ours`` our chance of no school for the district, ``theirs``
our competitor's chance at the ZIP code (:func:`snowlight.competitor.formula.chance`), ``y`` 1
when the district had no school, ``weight`` its eligible schools in that ZIP code. Three units
score the same rows:

* **school-day**: every row weighted by its schools;
* **ZIP-day**: one row per ZIP code and issue: ``y`` 1 when at least half its labeled schools'
  districts had no school, ``ours`` the school-weighted mean of our chances there;
* **district-day**: one row per district and issue: ``theirs`` the school-weighted mean of our
  competitor's chances over the district's ZIP codes;
* **school-day, any disruption**: the school-day rows with ``y`` 1 on a closing or a delay, our
  chance of either beside our competitor's one number (its bands mix delays and closings).

Each unit gets the Brier score, the log loss (chances held to 1% to 99%, the range we publish),
reliability in tenths, the share of closings each catches at 50% and how many of its 50% calls
closed, the AUC and the counts; the margin's 95% interval comes from resampling whole days.
"""

import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

import numpy as np
import numpy.typing as npt
import polars as pl

from snowlight.competitor import formula

type Floats = npt.NDArray[np.float64]

EPS: Final = 0.01
BINS: Final = 10
THRESHOLD: Final = 0.5
BOOTSTRAP: Final = 1000
SEED: Final = 20261207
TOP: Final = 25
MIN_GROUP_WEIGHT: Final = 1.0
TIE: Final = 1e-4
"""A Brier gap this small or smaller is even: it is our published floor (1%) against the
competitor's 0 on a row that stayed open (0.01 squared)."""
SLACK: Final = 1e-12

ROW_COLUMNS: Final = (
    "day",
    "issue",
    "district",
    "zip",
    "state",
    "region",
    "alert",
    "storm",
    "winter",
    "y",
    "delayed",
    "ours",
    "ours_any",
    "theirs",
    "value",
    "weight",
)
"""The columns every scored frame carries."""


def brier(p: Floats, y: Floats, w: Floats) -> float:
    """The weighted Brier score."""
    return float(np.sum(w * (p - y) ** 2) / np.sum(w))


def log_loss(p: Floats, y: Floats, w: Floats) -> float:
    """The weighted log loss, chances held to [EPS, 1 - EPS]."""
    q = np.clip(p, EPS, 1 - EPS)
    return float(-np.sum(w * (y * np.log(q) + (1 - y) * np.log(1 - q))) / np.sum(w))


def auc(p: Floats, y: Floats, w: Floats) -> float | None:
    """The weighted area under the ROC curve (ties count half), ``None`` with one class."""
    pos = y > 0.5  # noqa: PLR2004 - a 0/1 label
    wp, wn = float(np.sum(w[pos])), float(np.sum(w[~pos]))
    if wp == 0 or wn == 0:
        return None
    order = np.argsort(p, kind="stable")
    ps, ys, ws = p[order], pos[order], w[order]
    uniq, start = np.unique(ps, return_index=True)
    neg_w = np.add.reduceat(np.where(ys, 0.0, ws), start)
    pos_w = np.add.reduceat(np.where(ys, ws, 0.0), start)
    below = np.cumsum(neg_w) - neg_w
    del uniq
    return float(np.sum(pos_w * (below + 0.5 * neg_w)) / (wp * wn))


def reliability(p: Floats, y: Floats, w: Floats) -> list[dict[str, float]]:
    """Each tenth of chance with weight: its weight, mean chance and the share that closed."""
    bins = np.minimum((p * BINS).astype(np.int64), BINS - 1)
    found: list[dict[str, float]] = []
    for b in range(BINS):
        here = bins == b
        weight = float(np.sum(w[here]))
        if weight <= 0:
            continue
        found.append(
            {
                "low": b / BINS,
                "weight": round(weight, 1),
                "chance": round(float(np.sum(w[here] * p[here]) / weight), 4),
                "closed": round(float(np.sum(w[here] * y[here]) / weight), 4),
            }
        )
    return found


def calls(p: Floats, y: Floats, w: Floats) -> dict[str, float | None]:
    """At 50%: the share of closings called, the share of calls that closed, and the count of
    calls that did not."""
    called = p >= THRESHOLD
    closed = y > 0.5  # noqa: PLR2004 - a 0/1 label
    hits = float(np.sum(w[called & closed]))
    positives = float(np.sum(w[closed]))
    made = float(np.sum(w[called]))
    return {
        "caught": None if positives == 0 else round(hits / positives, 4),
        "precision": None if made == 0 else round(hits / made, 4),
        "false_alarms": round(made - hits, 1),
    }


@dataclass(frozen=True, slots=True)
class Pair:
    """One unit's rows: both chances, the outcome, the weight, and the day each row is of."""

    ours: Floats
    theirs: Floats
    y: Floats
    w: Floats
    day: npt.NDArray[np.int64]

    def __len__(self) -> int:
        return int(self.y.shape[0])


def margin_interval(pair: Pair, draws: int = BOOTSTRAP, seed: int = SEED) -> list[float] | None:
    """The 95% interval of ``Brier(ours) - Brier(theirs)``, resampling whole days."""
    days = np.unique(pair.day)
    if len(days) < 2:  # noqa: PLR2004 - an interval needs two days
        return None
    position = np.searchsorted(days, pair.day)
    ours = np.bincount(position, pair.w * (pair.ours - pair.y) ** 2, len(days))
    theirs = np.bincount(position, pair.w * (pair.theirs - pair.y) ** 2, len(days))
    weight = np.bincount(position, pair.w, len(days))
    rng = np.random.default_rng(seed)
    picks = rng.integers(0, len(days), size=(draws, len(days)))
    counts = np.apply_along_axis(np.bincount, 1, picks, None, len(days))
    total = counts @ weight
    diff = (counts @ ours - counts @ theirs) / np.where(total > 0, total, 1.0)
    low, high = np.percentile(diff, [2.5, 97.5])
    return [round(float(low), 5), round(float(high), 5)]


def metrics(pair: Pair, *, interval: bool = False) -> dict[str, Any]:
    """Both sides' scores on one unit's rows."""
    if not len(pair) or float(np.sum(pair.w)) <= 0:
        return {"rows": 0}
    sides: dict[str, Any] = {}
    for name, p in (("ours", pair.ours), ("theirs", pair.theirs)):
        found = auc(p, pair.y, pair.w)
        sides[name] = {
            "brier": round(brier(p, pair.y, pair.w), 5),
            "log_loss": round(log_loss(p, pair.y, pair.w), 5),
            "auc": None if found is None else round(found, 4),
            "mean": round(float(np.sum(pair.w * p) / np.sum(pair.w)), 4),
            **calls(p, pair.y, pair.w),
            "reliability": reliability(p, pair.y, pair.w),
        }
    ours, theirs = sides["ours"]["brier"], sides["theirs"]["brier"]
    result: dict[str, Any] = {
        "rows": len(pair),
        "weight": round(float(np.sum(pair.w)), 1),
        "days": len(np.unique(pair.day)),
        "closed": round(float(np.sum(pair.w * pair.y)), 1),
        "closed_share": round(float(np.sum(pair.w * pair.y) / np.sum(pair.w)), 4),
        **sides,
        "winner": winner(ours, theirs, float(np.sum(pair.w * pair.y))),
        "margin": round(ours - theirs, 5),
    }
    if interval:
        result["margin_interval"] = margin_interval(pair)
    return result


def winner(ours: float, theirs: float, closed: float = 1.0) -> str:
    """Who has the lower Brier score: ``ours``, ``theirs``, ``tie`` (a gap of :data:`TIE` or
    less), or ``none`` when nothing closed (``closed``: the closings' weight): rows that all
    stayed open cannot say which side calls a closing better, and there our 1% floor alone
    would hand the competitor's 0 the lower score."""
    if closed <= 0:
        return "none"
    if abs(ours - theirs) <= TIE + SLACK:
        return "tie"
    return "ours" if ours < theirs else "theirs"


# --- frames to units --------------------------------------------------------------------------


def _day_codes(frame: pl.DataFrame) -> npt.NDArray[np.int64]:
    return frame["day"].cast(pl.Date).cast(pl.Int64).to_numpy()


def any_pair(frame: pl.DataFrame) -> Pair:
    """The school-day unit scored on any disruption: a closing or a delay against our chance of
    either (no school plus a delay) and our competitor's one number, which covers both."""
    return Pair(
        ours=frame["ours_any"].to_numpy().astype(np.float64),
        theirs=frame["theirs"].to_numpy().astype(np.float64),
        y=np.maximum(frame["y"].to_numpy(), frame["delayed"].to_numpy()).astype(np.float64),
        w=frame["weight"].to_numpy().astype(np.float64),
        day=_day_codes(frame),
    )


def school_pair(frame: pl.DataFrame) -> Pair:
    """The school-day unit of a scored frame."""
    return Pair(
        ours=frame["ours"].to_numpy().astype(np.float64),
        theirs=frame["theirs"].to_numpy().astype(np.float64),
        y=frame["y"].to_numpy().astype(np.float64),
        w=frame["weight"].to_numpy().astype(np.float64),
        day=_day_codes(frame),
    )


def zip_frame(frame: pl.DataFrame) -> pl.DataFrame:
    """One row per ZIP code, day and issue (see the module), in that order: a group's order
    would otherwise change from run to run, and with it the ties of the lists and the last
    digit of a sum, so a run with nothing new would rewrite the scoreboard."""
    return (
        frame.group_by("day", "issue", "zip")
        .agg(
            (((pl.col("y") * pl.col("weight")).sum() / pl.col("weight").sum()) >= 0.5)  # noqa: PLR2004
            .cast(pl.Float64)
            .alias("y"),
            ((pl.col("ours") * pl.col("weight")).sum() / pl.col("weight").sum()).alias("ours"),
            pl.col("theirs").first(),
            pl.col("value").first(),
            pl.col("state").first(),
            pl.col("region").first(),
            pl.col("alert").any(),
            pl.col("storm").first(),
            pl.lit(1.0).alias("weight"),
        )
        .sort("day", "issue", "zip")
    )


def district_frame(frame: pl.DataFrame) -> pl.DataFrame:
    """One row per district, day and issue (see the module), in that order."""
    return (
        frame.group_by("day", "issue", "district")
        .agg(
            pl.col("y").first(),
            pl.col("ours").first(),
            ((pl.col("theirs") * pl.col("weight")).sum() / pl.col("weight").sum()).alias("theirs"),
            pl.col("state").first(),
            pl.col("region").first(),
            pl.col("alert").first(),
            pl.col("storm").any(),
            pl.lit(1.0).alias("weight"),
        )
        .sort("day", "issue", "district")
    )


def pair_of(frame: pl.DataFrame) -> Pair:
    """A unit frame's pair (any of the three)."""
    return school_pair(frame)


# --- the breakdowns ---------------------------------------------------------------------------


def _month(frame: pl.DataFrame) -> pl.Series:
    return frame["day"].cast(pl.Date).dt.strftime("%Y-%m")


def season_label(year: int) -> str:
    """A school year's name from its first calendar year: 2020 is ``2020-21``."""
    return f"{year}-{(year + 1) % 100:02d}"


def season_of(frame: pl.DataFrame) -> pl.Series:
    """Each row's school year (July to June), named as :func:`season_label` names it."""
    day = frame["day"].cast(pl.Date)
    start = day.dt.year() - (day.dt.month() < 7).cast(pl.Int32)  # noqa: PLR2004 - July
    return start.map_elements(season_label, return_dtype=pl.String)


GROUPS: Final[Mapping[str, Callable[[pl.DataFrame], pl.Series]]] = {
    "season": season_of,
    "issue": lambda f: f["issue"],
    "region": lambda f: f["region"].fill_null("other"),
    "state": lambda f: f["state"].fill_null("other"),
    "month": _month,
    "alert": lambda f: f["alert"].map_elements(
        lambda a: "alert" if a else "no_alert", return_dtype=pl.String
    ),
    "storm": lambda f: f["storm"].map_elements(
        lambda a: "storm" if a else "calm", return_dtype=pl.String
    ),
}
"""How each breakdown splits the rows: by school year, issue, region, state, month, whether the
district had a winter alert at the issue, and whether the competitor's forecast had a storm
hour."""


def breakdowns(frame: pl.DataFrame) -> dict[str, dict[str, Any]]:
    """Each breakdown's groups, scored (no reliability tables)."""
    found: dict[str, dict[str, Any]] = {}
    for name, key in GROUPS.items():
        keyed = frame.with_columns(key(frame).alias("_group"))
        groups: dict[str, Any] = {}
        for value in sorted(set(keyed["_group"].to_list())):
            part = keyed.filter(pl.col("_group") == value)
            if float(part["weight"].sum()) < MIN_GROUP_WEIGHT:
                continue
            scored = metrics(pair_of(part))
            for side in ("ours", "theirs"):
                scored[side].pop("reliability", None)
            groups[str(value)] = scored
        found[name] = groups
    return found


def bands(frame: pl.DataFrame) -> list[dict[str, Any]]:
    """Our competitor's bands (on the number it shows): each band's weight and the share of it
    that had no school and that was delayed."""
    found: list[dict[str, Any]] = []
    named = frame.with_columns(
        pl.col("value")
        .map_elements(lambda v: formula.band(float(v)).value, return_dtype=pl.String)
        .alias("_band")
    )
    for band in formula.Band:
        part = named.filter(pl.col("_band") == band.value)
        weight = float(part["weight"].sum())
        if weight <= 0:
            found.append({"band": band.value, "weight": 0.0})
            continue
        found.append(
            {
                "band": band.value,
                "weight": round(weight, 1),
                "no_school": round(float((part["y"] * part["weight"]).sum()) / weight, 4),
                "delayed": round(float((part["delayed"] * part["weight"]).sum()) / weight, 4),
            }
        )
    return found


def zip_wins(zips: pl.DataFrame, top: int = TOP, min_rows: int = 1) -> dict[str, Any]:
    """Per ZIP code over every day: who has the lower Brier score, the count each way, and the
    ZIP codes (of ``min_rows`` rows or more) where our competitor gains the most."""
    per = (
        zips.with_columns(
            ((pl.col("ours") - pl.col("y")) ** 2).alias("_o"),
            ((pl.col("theirs") - pl.col("y")) ** 2).alias("_t"),
        )
        .group_by("zip")
        .agg(
            pl.len().alias("rows"),
            pl.col("y").sum().alias("closed"),
            pl.col("_o").mean().alias("ours"),
            pl.col("_t").mean().alias("theirs"),
            pl.col("state").first(),
        )
        .with_columns((pl.col("ours") - pl.col("theirs")).alias("gain"))
    )
    theirs = per.filter(pl.col("gain") > TIE + SLACK)
    ours = per.filter(pl.col("gain") < -(TIE + SLACK))
    best = (
        theirs.filter(pl.col("rows") >= min_rows)
        .sort(["gain", "zip"], descending=[True, False])
        .head(top)
    )
    return {
        "zips": per.height,
        "theirs": theirs.height,
        "ours": ours.height,
        "tie": per.height - theirs.height - ours.height,
        "theirs_most": [
            {
                "zip": row["zip"],
                "state": row["state"],
                "rows": row["rows"],
                "closed": int(row["closed"]),
                "ours": round(float(row["ours"]), 4),
                "theirs": round(float(row["theirs"]), 4),
            }
            for row in best.iter_rows(named=True)
        ],
    }


def worst(zips: pl.DataFrame, side: str, top: int = TOP) -> list[dict[str, Any]]:
    """The ZIP-days a side missed by most (its squared error, largest first)."""
    error = ((pl.col(side) - pl.col("y")) ** 2).alias("_e")
    rows = zips.with_columns(error).sort(
        ["_e", "day", "issue", "zip"], descending=[True, False, False, False]
    )
    return [
        {
            "day": str(row["day"]),
            "issue": row["issue"],
            "zip": row["zip"],
            "state": row["state"],
            "closed": bool(row["y"] > 0.5),  # noqa: PLR2004 - a 0/1 label
            "ours": round(float(row["ours"]), 3),
            "theirs": round(float(row["theirs"]), 3),
        }
        for row in rows.head(top).iter_rows(named=True)
    ]


def gains(zips: pl.DataFrame, top: int = TOP) -> list[dict[str, Any]]:
    """The ZIP-days where our competitor beat us by most."""
    gain = (((pl.col("ours") - pl.col("y")) ** 2) - ((pl.col("theirs") - pl.col("y")) ** 2)).alias(
        "_g"
    )
    rows = zips.with_columns(gain).filter(pl.col("_g") > 0)
    rows = rows.sort(["_g", "day", "issue", "zip"], descending=[True, False, False, False])
    rows = rows.head(top)
    return [
        {
            "day": str(row["day"]),
            "issue": row["issue"],
            "zip": row["zip"],
            "state": row["state"],
            "closed": bool(row["y"] > 0.5),  # noqa: PLR2004 - a 0/1 label
            "ours": round(float(row["ours"]), 3),
            "theirs": round(float(row["theirs"]), 3),
        }
        for row in rows.iter_rows(named=True)
    ]


def by_day(frame: pl.DataFrame) -> list[dict[str, Any]]:
    """Each day and issue: the counts and both sides' Brier score on the school-day unit."""
    found: list[dict[str, Any]] = []
    for (day, issue), part in sorted(
        frame.group_by("day", "issue"), key=lambda item: (str(item[0][0]), str(item[0][1]))
    ):
        pair = school_pair(part)
        found.append(
            {
                "day": str(day),
                "issue": issue,
                "rows": len(pair),
                "weight": round(float(np.sum(pair.w)), 1),
                "closed": round(float(np.sum(pair.w * pair.y)), 1),
                "ours": round(brier(pair.ours, pair.y, pair.w), 5),
                "theirs": round(brier(pair.theirs, pair.y, pair.w), 5),
                "ours_mean": round(float(np.sum(pair.w * pair.ours) / np.sum(pair.w)), 4),
                "theirs_mean": round(float(np.sum(pair.w * pair.theirs) / np.sum(pair.w)), 4),
            }
        )
    return found


def board(frame: pl.DataFrame, *, details: bool = True) -> dict[str, Any]:
    """The whole scoreboard of a scored frame: each unit's scores, the breakdowns (school-day),
    the bands, the days, the ZIP codes each side wins and, with ``details``, the ZIP-days of
    the worst misses and of our competitor's largest gains."""
    if frame.is_empty():
        return {"rows": 0}
    zips = zip_frame(frame)
    districts = district_frame(frame)
    found: dict[str, Any] = {
        "units": {
            "school_day": metrics(school_pair(frame), interval=True),
            "zip_day": metrics(pair_of(zips), interval=True),
            "district_day": metrics(pair_of(districts), interval=True),
            "school_day_any": metrics(any_pair(frame), interval=True),
        },
        "breakdowns": breakdowns(frame),
        "zip_breakdowns": breakdowns(zips.with_columns(pl.lit(0.0).alias("delayed"))),
        "bands": bands(frame),
        "days": by_day(frame),
        "zip_wins": zip_wins(zips),
    }
    if details:
        found["theirs_gains"] = gains(zips)
        found["worst"] = {"ours": worst(zips, "ours"), "theirs": worst(zips, "theirs")}
    return found


def winter_only(frame: pl.DataFrame) -> pl.DataFrame:
    """The rows of a day with winter weather either side could see, and every open row: a
    closing or a delay with no winter alert and no snow or ice forecast is left out (unknown:
    the lists name no reason, so it may be a flood, a storm or fog)."""
    if frame.is_empty():
        return frame
    disrupted = (pl.col("y") > 0) | (pl.col("delayed") > 0)
    return frame.filter(~disrupted | pl.col("winter"))


def summary_line(found: Mapping[str, Any]) -> str:
    """One line: the school-day Brier scores and who wins."""
    unit = found.get("units", {}).get("school_day", {})
    if not unit.get("rows"):
        return "no rows scored"
    ours, theirs = unit["ours"]["brier"], unit["theirs"]["brier"]
    relative = (theirs - ours) / theirs if theirs else math.nan
    return (
        f"school-days {unit['weight']:.0f} on {unit['days']} days: Brier ours {ours:.5f}, "
        f"competitor {theirs:.5f} ({unit['winner']}; ours {relative:+.1%} vs theirs)"
    )


def frame_of(rows: Sequence[Mapping[str, Any]]) -> pl.DataFrame:
    """A scored frame from row dicts (every :data:`ROW_COLUMNS` key)."""
    return pl.DataFrame(
        list(rows),
        schema={
            "day": pl.Date,
            "issue": pl.String,
            "district": pl.Int64,
            "zip": pl.String,
            "state": pl.String,
            "region": pl.String,
            "alert": pl.Boolean,
            "storm": pl.Boolean,
            "winter": pl.Boolean,
            "y": pl.Float64,
            "delayed": pl.Float64,
            "ours": pl.Float64,
            "ours_any": pl.Float64,
            "theirs": pl.Float64,
            "value": pl.Float64,
            "weight": pl.Float64,
        },
    )

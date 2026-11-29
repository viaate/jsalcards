"""The rough-weather band gate (FLIGHTS-STORM-A): the guard, the pooled and out-of-selection
checks, the leads tried and the union check, on rows made up here."""

import dataclasses
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import cast

import numpy as np
import polars as pl
import pytest

from snowlight.flights import artifact, build, fallback, report, train
from snowlight.flights import model as fm
from snowlight.flights.airports import Airport
from snowlight.flights.bts import Month
from snowlight.flights.obs import FLAGS
from snowlight.schemas.flights import FlightsWhy


class Rows:
    """Rows of one target and lead: per airport and day one block of 100 flights."""

    def __init__(self) -> None:
        self.apts: list[str] = []
        self.days: list[int] = []
        self.p: list[float] = []
        self.events: list[float] = []
        self.band: list[FlightsWhy | None] = []

    def add(  # noqa: PLR0913, PLR0917 - one made-up block
        self,
        code: str,
        day: int,
        p: float,
        events: float,
        band: FlightsWhy | None = FlightsWhy.WIND,
        copies: int = 1,
    ) -> None:
        for _ in range(copies):
            self.apts.append(code)
            self.days.append(day)
            self.p.append(p)
            self.events.append(events)
            self.band.append(band)

    def gate(
        self, pool: Sequence[str] | None = None, lead_one: frozenset[FlightsWhy] | None = None
    ) -> tuple[list[train.BandLine], dict[FlightsWhy, frozenset[str]]]:
        apts = np.asarray(self.apts)
        days = np.asarray(self.days)
        p = np.asarray(self.p)
        events = np.asarray(self.events)
        trials = np.full(len(p), 100.0)
        base = np.full(len(p), 0.01)
        seen = events / trials
        scored = train._scorer(p, base, events, trials, seen, trials)
        half = (days // 7) % 2
        masks = {band: np.asarray([b == band for b in self.band], dtype=bool) for band in fm.BANDS}
        in_pool = np.ones(len(p), dtype=bool) if pool is None else np.isin(apts, list(pool))
        return train.band_gate(
            "dep_canc",
            1 if lead_one is None else 2,
            scored,
            (p, base, events, trials, days),
            apts,
            half,
            masks,
            in_pool,
            lead_one,
        )


def _good(rows: Rows, code: str, days: range, band: FlightsWhy = FlightsWhy.WIND) -> None:
    """Calibrated band blocks on every day: the model says 5% and 5% happen."""
    for day in days:
        rows.add(code, day, 0.05, 5.0, band)


def _line(lines: Sequence[train.BandLine], band: FlightsWhy) -> train.BandLine:
    return next(line for line in lines if line.band == band)


def test_a_band_whose_rows_pass_pooled_and_out_of_selection_is_kept() -> None:
    rows = Rows()
    _good(rows, "AAA", range(70))
    _good(rows, "BBB", range(70))
    lines, kept = rows.gate()
    assert kept == {FlightsWhy.WIND: frozenset({"AAA", "BBB"})}
    wind = _line(lines, FlightsWhy.WIND)
    assert wind.tried
    assert wind.passed
    assert wind.kept
    assert wind.shown.events == 700
    assert wind.out.units > 0
    assert not _line(lines, FlightsWhy.SNOW).passed  # no rows


def test_one_big_day_is_not_a_record_and_keeps_the_usual_rate() -> None:
    # LR-SF4: 50 events or more on 10 distinct days or more, else the usual rate in that band.
    rows = Rows()
    _good(rows, "AAA", range(70))
    rows.add("BIG", 3, 0.5, 60.0, copies=2)  # 120 events, all on one day
    lines, kept = rows.gate()
    assert kept[FlightsWhy.WIND] == frozenset({"AAA"})
    wind = _line(lines, FlightsWhy.WIND)
    assert wind.choice.few == ("BIG",)
    assert wind.choice.scores["BIG"].events == 120
    assert wind.choice.days["BIG"] == 1


def test_a_band_under_fifty_events_is_not_kept() -> None:
    rows = Rows()
    for day in range(40):
        rows.add("AAA", day, 0.01, 1.0)
    lines, kept = rows.gate()
    assert not kept
    assert not _line(lines, FlightsWhy.WIND).passed


def test_a_big_airport_the_model_says_half_of_is_taken_out_by_the_guard() -> None:
    # C1-B1: the pool passes on calibrated airports; the one said at half its level keeps the
    # usual rate in that band.
    rows = Rows()
    _good(rows, "AAA", range(70))
    _good(rows, "BBB", range(70))
    _good(rows, "CCC", range(70))
    for day in range(70):
        rows.add("LOW", day, 0.03, 6.0)
    lines, kept = rows.gate()
    wind = _line(lines, FlightsWhy.WIND)
    assert "LOW" in wind.choice.guarded
    assert kept[FlightsWhy.WIND] == frozenset({"AAA", "BBB", "CCC"})
    assert wind.choice.scores["LOW"].calibration < fm.CALIBRATION[0]


def test_a_band_that_passes_pooled_but_not_out_of_selection_is_not_kept() -> None:
    # Every event on the odd weeks: the even weeks choose no airport, and the airport the odd
    # weeks choose is scored on its even-week rows, where nothing happened.
    rows = Rows()
    for day in range(140):
        odd = (day // 7) % 2 == 1
        rows.add("AAA", day, 0.05, 10.0 if odd else 0.0)
    lines, kept = rows.gate()
    wind = _line(lines, FlightsWhy.WIND)
    assert wind.choice.kept == ("AAA",)
    assert fm.band_ok(wind.shown, wind.shown_lower) or wind.shown.events >= fm.AFTER_MIN_EVENTS
    assert not wind.passed
    assert not kept


def test_a_high_bin_said_far_too_high_fails_the_guard_and_the_pooled_check() -> None:
    rows = Rows()
    _good(rows, "AAA", range(70))
    _good(rows, "BBB", range(70))
    for day in range(0, 70, 7):
        rows.add("AAA", day, 0.6, 5.0)  # said 60%, 5% happened
    lines, kept = rows.gate()
    wind = _line(lines, FlightsWhy.WIND)
    assert wind.choice.guarded == ("AAA",)
    assert wind.choice.scores["AAA"].bad_bins
    assert kept == {FlightsWhy.WIND: frozenset({"BBB"})}
    # Pooled, a high bin over said fails the band whatever the rest says.
    assert wind.pooled.bad_bins
    assert not fm.band_ok(wind.pooled, wind.pooled_lower)
    assert fm.band_ok(wind.shown, wind.shown_lower)


def test_leads_two_and_three_are_tried_only_for_a_band_kept_at_lead_one() -> None:
    rows = Rows()
    _good(rows, "AAA", range(70))
    _good(rows, "BBB", range(70), FlightsWhy.SNOW)
    lines, kept = rows.gate(lead_one=frozenset({FlightsWhy.SNOW}))
    assert not _line(lines, FlightsWhy.WIND).tried
    assert _line(lines, FlightsWhy.SNOW).tried
    assert set(kept) == {FlightsWhy.SNOW}
    lines, kept = rows.gate(lead_one=frozenset())
    assert not any(line.tried for line in lines)
    assert not kept


def test_only_airports_in_the_pool_are_judged() -> None:
    rows = Rows()
    _good(rows, "AAA", range(70))
    _good(rows, "BBB", range(70))
    _, kept = rows.gate(pool=["BBB"])
    assert kept == {FlightsWhy.WIND: frozenset({"BBB"})}


def test_the_union_check_drops_the_band_with_the_most_excess() -> None:
    # Each band alone has too few blocks in a bin said too low to count (under 5); together
    # they have 7, and SNOW, with more events over what it said there, is dropped.
    rows = Rows()
    _good(rows, "AAA", range(70))
    _good(rows, "BBB", range(70), FlightsWhy.SNOW)
    for day in (0, 7, 14):
        rows.add("AAA", day, 0.25, 50.0)
    for day in (0, 7, 14, 21):
        rows.add("BBB", day, 0.25, 50.0, FlightsWhy.SNOW)
    lines, kept = rows.gate()
    assert _line(lines, FlightsWhy.WIND).passed
    assert _line(lines, FlightsWhy.SNOW).passed
    assert not _line(lines, FlightsWhy.SNOW).kept
    assert kept == {FlightsWhy.WIND: frozenset({"AAA"})}


def test_block_bands_follow_the_reason_lines_at_each_edge() -> None:
    assert fm.block_bands({}) == ()
    assert fm.block_bands({"gust": 34.9}) == ()
    assert fm.block_bands({"gust": 35}) == (FlightsWhy.WIND,)
    assert fm.block_bands({"snow": 0.49, "p_snow": 0.49}) == ()
    assert fm.block_bands({"snow": 0.5}) == (FlightsWhy.SNOW,)
    assert fm.block_bands({"p_snow": 0.5}) == (FlightsWhy.SNOW,)
    assert fm.block_bands({"ice": 0.009, "p_zr": 0.19}) == ()
    assert fm.block_bands({"ice": 0.01}) == (FlightsWhy.ICE,)
    assert fm.block_bands({"p_zr": 0.2}) == (FlightsWhy.ICE,)
    assert fm.block_bands({"thunder": 0.29}) == ()
    assert fm.block_bands({"thunder": 0.3}) == (FlightsWhy.THUNDER,)
    assert fm.block_bands({"gust": None, "snow": "x"}) == ()
    every = {"gust": 40, "snow": 1, "ice": 0.1, "thunder": 0.5}
    assert fm.block_bands(every) == fm.BANDS


def test_the_bands_are_the_live_reason_lines() -> None:
    # The page names these reasons (live.WHY_RULES) at the same edges the bands use.
    from snowlight.flights import live  # noqa: PLC0415

    calm = dict.fromkeys(live.WHY_INPUTS, 0.0) | {"vis": 10.0, "cig": 999.0, "tmp": 50.0}
    rules = dict(live.WHY_RULES)
    for row in (
        {"gust": 35.0},
        {"gust": 34.9},
        {"snow": 0.5},
        {"p_snow": 0.5},
        {"snow": 0.49},
        {"ice": 0.01},
        {"p_zr": 0.2},
        {"p_zr": 0.19},
        {"thunder": 0.3},
        {"thunder": 0.29},
    ):
        values = calm | row
        named = {band for band in fm.BANDS if rules[band](values)}
        assert named == set(fm.block_bands(values)), row


def test_the_frame_masks_match_the_row_bands() -> None:
    import polars as pl  # noqa: PLC0415

    frame = pl.DataFrame(
        {
            "gust": [35.0, None, 10.0],
            "snow": [0.0, 0.6, None],
            "p_snow": [0.0, 0.0, 0.0],
            "ice": [0.0, 0.0, 0.02],
            "p_zr": [0.0, 0.0, 0.0],
            "thunder": [0.3, 0.0, 0.0],
        }
    )
    assert fm.bands_of(frame) == [
        (FlightsWhy.WIND, FlightsWhy.THUNDER),
        (FlightsWhy.SNOW,),
        (FlightsWhy.ICE,),
    ]


# --- the one-off for the committed model ----------------------------------------------------


def _hours(station: str, first: datetime, count: int) -> pl.DataFrame:
    return pl.DataFrame(
        {
            "station": [station] * count,
            "hour": [first + timedelta(hours=h) for h in range(count)],
            **{flag: [False] * count for flag in FLAGS},
        }
    ).with_columns(pl.col("hour").cast(pl.Datetime("us", "UTC")))


def test_month_files_put_the_new_years_hours_in_january_and_refuse_a_doubled_hour(
    tmp_path: Path,
) -> None:
    # An LCD calendar year in local standard time runs to about 05Z on Jan 1 of the next year.
    year = tmp_path / "AAA_2024.parquet"
    _hours("AAA", datetime(2024, 12, 31, 20, tzinfo=UTC), 10).write_parquet(year)
    nxt = tmp_path / "AAA_2025.parquet"
    _hours("AAA", datetime(2025, 1, 1, 6, tzinfo=UTC), 5).write_parquet(nxt)
    out = tmp_path / "obs"
    every = (datetime(2020, 1, 1, tzinfo=UTC), datetime(2030, 1, 1, tzinfo=UTC))
    assert fallback.month_files([([year, nxt], *every)], out) == (["2024_12", "2025_1"], 0)
    january = pl.read_parquet(out / "2025_1.parquet")
    assert january.height == 6 + 5  # 00Z to 05Z from the 2024 file, then the 2025 file
    # The next year's file holds 05Z too, with snow: kept once, with the snow.
    snowy = _hours("AAA", datetime(2025, 1, 1, 5, tzinfo=UTC), 1).with_columns(snow=True)
    both = tmp_path / "AAA_2025b.parquet"
    pl.concat([snowy, pl.read_parquet(nxt)]).write_parquet(both)
    again, merged = fallback.month_files([([year, both], *every)], tmp_path / "merged")
    assert (again, merged) == (["2024_12", "2025_1"], 1)
    january = pl.read_parquet(tmp_path / "merged" / "2025_1.parquet")
    assert january.height == 11
    assert january.filter(pl.col("hour") == datetime(2025, 1, 1, 5, tzinfo=UTC))["snow"].item()
    # Two sources, each for its own hours: the cut leaves none twice.
    cut = datetime(2025, 1, 1, 3, tzinfo=UTC)
    split = [([year], every[0], cut), ([nxt, year], cut, every[1])]
    assert fallback.month_files(split, tmp_path / "split")[0] == ["2024_12", "2025_1"]
    with pytest.raises(fallback.DoubledHourError, match="two sources"):
        fallback.month_files([([year], *every), ([year], *every)], tmp_path / "bad")


def test_each_station_hands_over_at_its_own_last_report(tmp_path: Path) -> None:
    # The bucket's year files end on different days: AAA's ends a day before BBB's. The next
    # source takes each station from its own end, so AAA keeps the hours only it holds, and no
    # hour comes from both.
    isd = [tmp_path / "AAA_isd.parquet", tmp_path / "BBB_isd.parquet"]
    start = datetime(2025, 8, 24, tzinfo=UTC)
    _hours("AAA", start, 36).write_parquet(isd[0])  # to Aug 25 11Z
    _hours("BBB", start, 60).write_parquet(isd[1])  # to Aug 26 11Z
    lcd = [tmp_path / "AAA_lcd.parquet", tmp_path / "BBB_lcd.parquet", tmp_path / "CCC.parquet"]
    for station, path in zip(("AAA", "BBB", "CCC"), lcd, strict=True):
        _hours(station, start, 7 * 24).write_parquet(path)
    seam = fallback.own_ends(isd, datetime(2025, 8, 27, tzinfo=UTC))
    assert seam.by_station == {
        "AAA": datetime(2025, 8, 25, 12, tzinfo=UTC),
        "BBB": datetime(2025, 8, 26, 12, tzinfo=UTC),
    }
    every = (datetime(2020, 1, 1, tzinfo=UTC), datetime(2030, 1, 1, tzinfo=UTC))
    out = tmp_path / "obs"
    assert fallback.month_files([(isd, every[0], seam), (lcd, seam, every[1])], out)[0] == [
        "2025_8"
    ]
    month = pl.read_parquet(out / "2025_8.parquet")
    held = dict(month.group_by("station").len().iter_rows())
    assert held == {"AAA": 7 * 24, "BBB": 7 * 24, "CCC": 7 * 24 - 3 * 24}
    # CCC has no ISD file: the default seam stands for it.
    assert month.filter(pl.col("station") == "CCC")["hour"].min() == datetime(
        2025, 8, 27, tzinfo=UTC
    )
    assert fallback.own_ends([], every[0]) == fallback.Seam({}, every[0])


def test_coverage_names_a_station_with_a_thin_month(tmp_path: Path) -> None:
    _hours("AAA", datetime(2025, 1, 1, tzinfo=UTC), 31 * 24).write_parquet(
        tmp_path / "2025_1.parquet"
    )
    feb = pl.concat(
        [
            _hours("AAA", datetime(2025, 2, 1, tzinfo=UTC), 28 * 24),
            _hours("BBB", datetime(2025, 2, 1, tzinfo=UTC), 20 * 24),
        ]
    )
    feb.write_parquet(tmp_path / "2025_2.parquet")
    table = fallback.coverage(tmp_path, ["AAA", "BBB"], Month(2025, 1), Month(2025, 2))
    assert table.height == 4
    assert fallback.thin(table) == ["BBB"]
    shares = {(r["station"], r["month"]): r["share"] for r in table.iter_rows(named=True)}
    assert shares[("AAA", "2025_2")] == 1.0
    assert shares[("BBB", "2025_1")] == 0.0
    # Each station left out is named with its first thin month, by month order (not text).
    assert fallback.first_thin_months(table) == {"BBB": "2025_1 0%"}
    later = pl.DataFrame(
        {"station": ["CCC", "CCC"], "month": ["2025_10", "2025_9"], "share": [0.5, 0.8]}
    )
    assert fallback.first_thin_months(later) == {"CCC": "2025_9 80%"}
    # The refit's guard names the airports by code, from the month before the first run.
    airports = [cast(Airport, _Named(*pair)) for pair in (("AAX", "AAA"), ("BBX", "BBB"))]
    assert build.thin_airports(tmp_path, airports, date(2025, 2, 1), Month(2025, 2)) == {
        "BBX": "2025_1 0%"
    }
    assert build.thin_airports(tmp_path, airports, date(2025, 3, 1), Month(2025, 2)) == {
        "BBX": "2025_2 71%"
    }


@dataclasses.dataclass(frozen=True)
class _Named:
    code: str
    wx: str


def test_gate_flips_over_five_percent_of_the_bits_passing_in_either_stop() -> None:
    committed = fm.Model()
    gating = fm.Model()
    codes = [f"A{i:02d}" for i in range(40)]
    for code in codes:
        committed.published[(code, "dep_canc", 1)] = True
        gating.published[(code, "dep_canc", 1)] = True
    gating.published[("A00", "dep_canc", 1)] = False
    gating.published[("A01", "dep_late", 2)] = True
    found = fallback.flips(gating, committed, codes)
    assert found.either == 41
    assert found.flips == (("A00", "dep_canc", 1, False), ("A01", "dep_late", 2, True))
    assert not found.stop  # 2 of 41
    gating.published[("A02", "dep_canc", 1)] = False
    assert fallback.flips(gating, committed, codes).stop  # 3 of 41 is over 5%
    # An airport left out of the refit is not counted.
    assert fallback.flips(gating, committed, codes[3:]).flips == ()


def test_the_pinned_usual_rates_must_match_the_committed_model_per_mille() -> None:
    rates = pl.DataFrame(
        {
            "apt": ["AAA"] * 2,
            "block": [0, 1],
            "moy": [1, 1],
            "canc": [0.0124, 0.02],
            "late": [0.1, 0.1],
            "n": [100, 100],
        }
    )
    per, whole = artifact.base_tables(rates)
    committed = artifact.Artifact(
        model=fm.Model(),
        test_first=date(2025, 10, 1),
        test_last=date(2026, 9, 30),
        base={"dep": per, "arr": per},
        national={"dep": whole, "arr": whole},
        rough={},
        national_rough=[0.0] * 12,
    )

    def tables(canc: float) -> train.Tables:
        base = rates.with_columns(pl.Series("canc", [canc, 0.02]))
        return train.Tables(
            split=train.split(Month(2026, 9)),
            base={"dep": base, "arr": rates},
            rough=pl.DataFrame(),
            blocks={},
            days=pl.DataFrame(),
        )

    assert fallback.usual_mismatch(committed, tables(0.0122)) == []
    assert fallback.usual_mismatch(committed, tables(0.0126)) == [
        "dep AAA canc block 0 month 1: 12 against 13 per mille"
    ]


def test_the_report_says_what_changes_at_the_six() -> None:
    line = train.BandLine(target="dep_canc", lead=1, band=FlightsWhy.WIND, tried=True)
    tested = train.Tested(
        target="dep_canc",
        lead=1,
        split=(date(2024, 10, 1), date(2025, 9, 30)),
        pooled=fm.combined(()),
        reliability=[],
        airports={"JFK": fm.combined(()), "ORD": fm.combined(())},
        reasons={"JFK": (fm.WHY_HEAVY,), "ORD": ()},
        bands=(line,),
    )
    committed = fm.Model()
    committed.published[("ORD", "dep_canc", 1)] = True
    kept = {("dep_late", 1): {FlightsWhy.SNOW: frozenset({"DCA", "CLT"})}}
    text = fallback.markdown(
        [tested],
        found=fallback.Flips(either=100, flips=(("ORD", "dep_canc", 1, True),)),
        left_out=["HNL"],
        pinned={"Inputs": "base"},
        committed=committed,
        kept=kept,
        split=(date(2024, 10, 1), date(2025, 9, 30)),
    )
    assert "- DCA: the model's chance in dep_late lead 1 in snow, the usual rate elsewhere." in text
    assert "- JFK: nothing: the usual rate stays wherever its own gate failed." in text
    assert "- dep_late lead 1, snow: 2 airports (CLT DCA)." in text
    assert "JFK | dep_canc | 1 | no | no | heavy said too low" in text
    assert text.index("JFK | dep_canc") < text.index("ORD | dep_canc")
    assert "1 of 100 bits" in text
    assert "already read" in text
    none = fallback.markdown(
        [tested],
        found=fallback.Flips(either=0, flips=()),
        left_out=[],
        pinned={},
        committed=committed,
        kept={},
        split=(date(2024, 10, 1), date(2025, 9, 30)),
    )
    assert "None: no band passed. Nothing shown changes; the usual rate stays." in none
    # A run stopped at its flips publishes nothing, and says what the band gate alone kept.
    thunder = train.BandLine(
        target="arr_late",
        lead=1,
        band=FlightsWhy.THUNDER,
        tried=True,
        choice=train.BandChoice(kept=("DCA", "PHL"), few=(), guarded=(), dropped=()),
        passed=True,
        kept=True,
    )
    stopped = fallback.markdown(
        [dataclasses.replace(tested, bands=(thunder,))],
        found=fallback.Flips(
            either=10, flips=tuple(("ORD", "dep_canc", 1, True) for _ in range(3))
        ),
        left_out=["EWR (2025_8 89%)"],
        pinned={},
        committed=committed,
        kept={},
        split=(date(2024, 10, 1), date(2025, 9, 30)),
    )
    assert (
        "- DCA: nothing: the run stopped at its gate flips, so the usual rate stays wherever its "
        "own gate failed (the band gate alone kept it in arr_late lead 1 in thunder)."
    ) in stopped
    assert (
        "- EWR: nothing: left out of the gating fit, its hourly reports have holes (2025_8 89%); "
        "the usual rate stays wherever its own gate failed."
    ) in stopped
    assert "none of these is published" in stopped
    assert "- arr_late lead 1, thunder: 2 airports (DCA PHL)." in stopped
    assert "no band passed" not in stopped


def test_the_six_lines_name_why_an_airport_is_not_in_a_band() -> None:
    # Passed its own gate (not in the pool), failed it with no band rows, left out of the fit,
    # and each place in the choice: one reason each, never two merged.
    rows = fm.combined(())
    choice = train.BandChoice(
        kept=("EWR",),
        few=("LGA",),
        guarded=("JFK",),
        dropped=(),
        scores={"EWR": rows, "LGA": rows, "JFK": rows},
        days={"LGA": 3},
    )
    line = train.BandLine(
        target="dep_canc", lead=1, band=FlightsWhy.WIND, tried=True, choice=choice
    )
    gates = fm.Model()
    gates.published[("PHL", "dep_canc", 1)] = True
    text = "\n".join(report.band_lines(line, gates, left_out=["BOS"]))
    assert "  - EWR (kept): no rows." in text
    assert "  - JFK (taken out by the guard): no rows." in text
    assert "  - LGA (under the minimum (3 days with an event)): no rows." in text
    assert "  - PHL: passed its own gate, so it is not in the pool." in text
    assert "  - BOS: left out of the gating fit (its hourly reports have holes)." in text
    assert "  - DCA: its own gate failed; no rows in this band in the pool." in text
    assert " or " not in text


def test_the_fallback_rows_follow_the_gates_they_serve() -> None:
    # With a reference model (the one-off), the rows shown are those of the airports whose
    # reference gate failed, and after a storm only where the reference's after gate passed.
    frame = pl.DataFrame({"apt": ["AAA", "AAA", "BBB"], "snow": [1.0, 0.0, 1.0]})
    storm = np.array([False, False, True])
    gating = fm.Model()
    gating.published[("AAA", "dep_canc", 1)] = True
    gating.fallback[("dep_canc", 1)] = {FlightsWhy.SNOW: frozenset({"AAA", "BBB"})}
    reference = fm.Model()
    reference.after[("dep_canc", 1)] = True
    own = train.fallback_rows(gating, "dep_canc", 1, frame, storm)
    assert own.tolist() == [False, False, False]
    served = train.fallback_rows(gating, "dep_canc", 1, frame, storm, gates=reference)
    assert served.tolist() == [True, False, True]


def test_block_chances_show_a_listed_airports_block_in_its_band(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The flight test's block chances pass each block's bands to :meth:`Model.shows`, as the
    live pass and the wind report do: a failed-gate airport on the band's list shows the model's
    chance in that band; the same block at an airport not listed, or out of the band, shows the
    usual rate."""
    cut = train.split(Month(2026, 9))
    day = cut.test_first
    blocks = pl.DataFrame(
        {
            "apt": ["AAA", "AAA", "BBB", "CCC"],
            "day": [day] * 4,
            "block": [0, 1, 0, 0],
            "lead_class": [1] * 4,
            "gust": [50.0, 0.0, 50.0, 0.0],
            "usual": [0.02] * 4,
        }
    ).with_columns(pl.col("block").cast(pl.Int8))
    tables = train.Tables(
        split=cut, base={}, rough=pl.DataFrame(), blocks={"dep": blocks}, days=pl.DataFrame()
    )
    monkeypatch.setattr(train, "weather_days", lambda: pl.lit(value=True))
    monkeypatch.setattr(train, "stormy", lambda frame: np.zeros(len(frame), dtype=bool))
    monkeypatch.setattr(
        train,
        "_rows",
        lambda rows, _target: (rows, None, None, rows.get_column("usual").to_numpy()),
    )
    monkeypatch.setattr(fm.Model, "chance", lambda _self, _t, _l, x: np.full(len(x), 0.3))
    model = fm.Model()
    model.fitted[("dep_canc", 1)] = cast(fm.Fitted, object())  # never read: chance is patched
    model.published[("CCC", "dep_canc", 1)] = True
    model.fallback[("dep_canc", 1)] = {FlightsWhy.WIND: frozenset({"AAA"})}
    shown = train.block_chances(tables, model, "dep").sort("apt", "block")
    # AAA in wind: the band's; AAA calm and BBB (not listed) in wind: usual; CCC passed itself.
    assert shown.get_column("shown").to_list() == [0.3, 0.02, 0.02, 0.3]
    model.fallback.clear()
    assert train.block_chances(tables, model, "dep").sort("apt", "block").get_column(
        "shown"
    ).to_list() == [0.02, 0.02, 0.02, 0.3]

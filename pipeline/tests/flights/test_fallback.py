"""The rough-weather band gate (FLIGHTS-STORM-A): the guard, the pooled and out-of-selection
checks, the leads tried and the union check, on rows made up here."""

from collections.abc import Sequence

import numpy as np

from snowlight.flights import model as fm
from snowlight.flights import train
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

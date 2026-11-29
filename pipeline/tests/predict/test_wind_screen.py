"""The G-W1 wind screen (SCHOOLS-WIND, spec r8 section 5): its rows, lift, null, drift check,
floor, strict rule, sources and report, on stand-in probe frames."""

import json
from datetime import date, timedelta
from pathlib import Path

import polars as pl
import pytest

from snowlight.cli import main
from snowlight.predict import train, wind_screen
from snowlight.predict.config import PredictConfig
from snowlight.predict.wind_screen import SCREEN_SCHEMA, pair_rows, probe_rows, screen

OPEN = "open"
CLOSED = "no_school"
DELAYED = "delayed"
UNKNOWN = "unknown"


def _season(day: date) -> int:
    return day.year if day.month >= 8 else day.year - 1


def _row(  # noqa: PLR0913 - one probe row, every column a test may set
    kind: str,
    district: str,
    day: date,
    outcome: str,
    *,
    wind_of: date | None = None,
    pick: int | None = None,
    after: bool = False,
    strict: bool | None = True,
    thin_empty: bool = False,
    groups: tuple[str, ...] = ("hw_alone",),
    outcome_power: str | None = None,
    power_outage: int = 0,
) -> dict[str, object]:
    return {
        "set": kind,
        "district": district,
        "day": day,
        "wind_of": wind_of,
        "pick": pick,
        "season": _season(day),
        "after": after,
        "outcome": outcome,
        "did": None,
        "unknown_why": "thin_station" if outcome == UNKNOWN else None,
        "readers": 1,
        "no_school_share": 1.0 if outcome == CLOSED else 0.0,
        "delayed_share": 0.0,
        "lit_share": 0.0,
        "weather": 6,
        "strict": strict if kind == "wind" else None,
        "wind_any": kind == "wind",
        "power_outage": power_outage,
        "outcome_power": outcome_power or outcome,
        "groups": list(groups),
        "thin_empty": thin_empty,
    }


def _probe(rows: list[dict[str, object]]) -> pl.DataFrame:
    return pl.DataFrame(rows, schema=train.PROBE_SCHEMA)


def _case(  # noqa: PLR0913 - a wind day and its two matched days
    district: str,
    day: date,
    wind: str,
    before: str,
    later: str,
    *,
    strict: bool = True,
    thin: tuple[bool, bool, bool] = (False, False, False),
    gap: int = 1,
) -> list[dict[str, object]]:
    early, late = day - timedelta(days=gap), day + timedelta(days=gap)
    return [
        _row("wind", district, day, wind, strict=strict, thin_empty=thin[0]),
        _row("matched", district, early, before, wind_of=day, pick=1, thin_empty=thin[1]),
        _row("matched", district, late, later, wind_of=day, pick=2, thin_empty=thin[2]),
        _row("placebo", district, early, before, wind_of=day, pick=1, thin_empty=thin[1]),
    ]


STATES = ("36", "30", "08")
"""New York (northeast), Montana (northern Rockies) and Colorado (southwest), as LEAID prefixes."""


def _world(
    wind: str = CLOSED, before: str = OPEN, later: str = OPEN, *, per_date: int = 10
) -> list[dict[str, object]]:
    """Wind days on 33 dates, 11 in each of 3 regions, ``per_date`` districts a date: above the
    floor."""
    rows: list[dict[str, object]] = []
    start = date(2022, 12, 5)  # every wind day and its matched days in one winter
    for number in range(33):
        day = start + timedelta(days=2 * number)
        prefix = STATES[number % 3]
        for index in range(per_date):
            district = f"{prefix}{number:02d}{index:03d}"
            rows += _case(district, day, wind, before, later)
    return rows


def test_a_clear_world_passes() -> None:
    report = screen(_probe(_world()))
    assert report["verdict"] == "pass"
    assert report["reasons"] == []
    lift = report["lift"]
    assert isinstance(lift, dict)
    assert lift["rows"] == 330
    assert lift["lift"] == 1.0
    assert report["noise_bar"] == 0.0
    floor = report["floor"]
    assert isinstance(floor, dict)
    assert floor["met"] is True
    assert floor["regions_with_5_dates"] == ["northeast", "northern_rockies", "southwest"]


def test_under_the_floor_reports_and_does_not_pass() -> None:
    rows: list[dict[str, object]] = []
    for number in range(5):
        rows += _case(f"36{number:05d}", date(2023, 1, 9 + 2 * number), CLOSED, OPEN, OPEN)
    report = screen(_probe(rows))
    assert report["verdict"] == "below_floor"
    assert "below the supply floor" in report["reasons"]  # type: ignore[operator]
    lift = report["lift"]
    assert isinstance(lift, dict)
    assert lift["rows"] == 5
    assert lift["lift"] == 1.0
    assert lift["low"] is not None


def test_thin_empty_rows_enter_neither_lift_null_drift_nor_floor() -> None:
    rows = _world()
    # One wind row thin_empty: left out. One matched day thin_empty: the other one counts.
    rows += _case("3699001", date(2023, 3, 6), CLOSED, OPEN, OPEN, thin=(True, False, False))
    rows += _case("3699002", date(2023, 3, 6), CLOSED, CLOSED, OPEN, thin=(False, True, False))
    report = screen(_probe(rows))
    left = report["left_out"]
    assert isinstance(left, dict)
    assert left["thin_empty"] == 1
    lift = report["lift"]
    assert isinstance(lift, dict)
    assert lift["rows"] == 331
    assert lift["lift"] == 1.0  # the thin_empty matched day (closed) was not counted
    drift = report["drift"]
    assert isinstance(drift, dict)
    assert drift["rows"] == 330  # the row with one counted matched day has no drift pair
    assert report["pairs_with_two_matched"] == 330
    floor = report["floor"]
    assert isinstance(floor, dict)
    assert floor["rows"] == 331


def test_unlabeled_rows_do_not_count() -> None:
    rows = _case("3600001", date(2023, 1, 9), UNKNOWN, OPEN, OPEN)
    rows += _case("3600002", date(2023, 1, 9), CLOSED, UNKNOWN, UNKNOWN)
    pairing = pair_rows(probe_rows(_probe(rows)))
    assert pairing.pairs == ()
    assert pairing.wind_unlabeled == 1
    assert pairing.no_counted_match == 1


def test_july_wind_days_are_left_out_and_counted() -> None:
    rows = _world()
    rows += _case("3699001", date(2023, 7, 10), CLOSED, OPEN, OPEN)
    report = screen(_probe(rows))
    left = report["left_out"]
    assert isinstance(left, dict)
    assert left["july"] == 1
    lift = report["lift"]
    assert isinstance(lift, dict)
    assert lift["rows"] == 330


def test_drift_above_the_99_bound_voids() -> None:
    report = screen(_probe(_world(CLOSED, CLOSED, OPEN)))
    drift = report["drift"]
    assert isinstance(drift, dict)
    assert drift["void"] is True
    assert drift["drift"] == 1.0
    assert report["verdict"] == "void"


def test_a_pass_with_strict_rows_below_zero_does_not_pass() -> None:
    rows = [{**row, "strict": False} if row["set"] == "wind" else row for row in _world()]
    for number in range(4):
        rows += _case(f"3698{number:03d}", date(2023, 3, 6), OPEN, CLOSED, CLOSED, strict=True)
    report = screen(_probe(rows))
    overall = report["lift"]
    assert isinstance(overall, dict)
    assert isinstance(overall["low"], float)
    assert overall["low"] > 0
    strict = report["strict"]
    assert isinstance(strict, dict)
    assert strict["lift"] == -1.0
    assert report["verdict"] == "fail"
    assert report["reasons"] == ["the strict rows' lift is below 0"]


def test_no_strict_wind_row_does_not_pass() -> None:
    rows = [{**row, "strict": False} if row["set"] == "wind" else row for row in _world()]
    report = screen(_probe(rows))
    assert report["verdict"] == "fail"
    assert report["reasons"] == ["no strict wind row"]


def _gap_frame(dates: int) -> list[dict[str, object]]:
    """20 wind rows: 18 whose matched days are both open, 2 with one matched day closed. With
    ``dates`` 2, the 18 share one date and the 2 another (each date's rows have the same matched
    outcomes); with 20, every row has its own date."""
    rows: list[dict[str, object]] = []
    for index in range(20):
        number = (0 if index < 18 else 1) if dates == 2 else index
        day = date(2023, 1, 9) + timedelta(days=3 * number)
        before = CLOSED if index >= 18 else OPEN
        rows += _case(f"36{index:05d}", day, CLOSED, before, OPEN)
    return rows


def test_the_null_resamples_dates() -> None:
    clustered = wind_screen.noise_bar(pair_rows(probe_rows(_probe(_gap_frame(2)))).pairs)
    spread = wind_screen.noise_bar(pair_rows(probe_rows(_probe(_gap_frame(20)))).pairs)
    assert clustered is not None
    assert spread is not None
    assert clustered > spread


def test_the_null_is_its_own_draw_not_the_placebo_set() -> None:
    rows = _gap_frame(20)
    base = screen(_probe(rows))
    no_placebo = screen(_probe([row for row in rows if row["set"] != "placebo"]))
    other_pick = [
        {**row, "day": row["day"] + timedelta(days=2), "pick": 2}  # type: ignore[operator]
        if row["set"] == "placebo"
        else row
        for row in rows
    ]
    moved = screen(_probe(other_pick))
    assert base["noise_bar"] == no_placebo["noise_bar"]
    assert base["noise_bar"] == moved["noise_bar"]
    assert wind_screen.NULL_SEED == train.PROBE_SEED  # the same seed, another list


def test_the_report_prints_the_lift_on_the_nulls_own_rows() -> None:
    rows = _world()
    rows += [
        row for row in _case("3699001", date(2023, 3, 6), CLOSED, OPEN, OPEN) if row["pick"] != 2
    ]
    report = screen(_probe(rows))
    noise_rows = report["noise_rows"]
    assert isinstance(noise_rows, dict)
    assert noise_rows["rows"] == 330
    lift = report["lift"]
    assert isinstance(lift, dict)
    assert lift["rows"] == 331
    lines = wind_screen.report_lines(report)
    assert any(line.startswith("noise bar: +0.000; lift on its rows: 330 rows") for line in lines)


def test_regions_follow_the_districts_state_and_other_is_no_region() -> None:
    rows: list[dict[str, object]] = []
    start = date(2023, 1, 9)
    for number in range(6):
        day = start + timedelta(days=2 * number)
        rows += _case(f"02{number:05d}", day, CLOSED, OPEN, OPEN)  # Alaska: in no region
        rows += _case(f"30{number:05d}", day, CLOSED, OPEN, OPEN)  # Montana
    report = screen(_probe(rows))
    floor = report["floor"]
    assert isinstance(floor, dict)
    assert floor["rows"] == 12
    assert floor["dates"] == 6
    assert floor["region_dates"] == {"northern_rockies": 6, "other": 6}
    assert floor["regions_with_5_dates"] == ["northern_rockies"]
    assert wind_screen.region_of("3000001") == "northern_rockies"
    assert wind_screen.region_of("0200001") == "other"


def _screen_row(  # noqa: PLR0913 - one shadow row
    source: str, district: str, day: date, outcome: str, *, wind: bool, after: bool = False
) -> dict[str, object]:
    return {
        "source": source,
        "district": district,
        "day": day,
        "season": _season(day),
        "after": after,
        "wind": wind,
        "wind_any": wind,
        "strict": True if wind else None,
        "outcome": outcome,
        "outcome_power": outcome,
        "unknown_why": None,
        "readers": 1,
        "power_outage": 0,
        "groups": [],
        "thin_empty": False,
    }


def test_a_district_day_in_both_sources_is_kept_once_as_the_probes() -> None:
    day = date(2023, 1, 9)
    probe = _probe(_case("3600001", day, CLOSED, OPEN, OPEN))
    shadow = pl.DataFrame(
        [
            _screen_row("shadow", "3600001", day, OPEN, wind=True),
            _screen_row("shadow", "3600002", day, CLOSED, wind=True),
            _screen_row("shadow", "3600002", day + timedelta(days=1), OPEN, wind=False),
        ],
        schema=SCREEN_SCHEMA,
    )
    rows, dropped = wind_screen.join_sources(probe_rows(probe), shadow)
    assert dropped == 1
    kept = rows.filter((pl.col("district") == "3600001") & (pl.col("day") == day))
    assert kept.height == 1
    assert kept["source"].to_list() == ["probe"]
    assert kept["outcome"].to_list() == [CLOSED]
    report = screen(probe, shadow)
    assert report["shadow_dropped"] == 1
    sources = report["sources"]
    assert isinstance(sources, dict)
    assert sources["shadow"]["pairs"] == 1
    assert sources["probe"]["pairs"] == 1
    assert sources["shadow"]["wind"]["rows"] == 1
    assert any(
        line == "shadow rows dropped as duplicates: 1" for line in wind_screen.report_lines(report)
    )


def test_a_shadow_wind_row_matched_to_a_probe_day_is_a_mixed_pair_under_the_shadow() -> None:
    day = date(2023, 1, 9)
    probe = _probe(_case("3600001", day, CLOSED, OPEN, OPEN))
    later = day + timedelta(days=3)
    shadow = pl.DataFrame(
        [
            _screen_row("shadow", "3600001", later, CLOSED, wind=True),
            _screen_row("shadow", "3600001", later + timedelta(days=9), OPEN, wind=False),
        ],
        schema=SCREEN_SCHEMA,
    )
    rows, _dropped = wind_screen.join_sources(probe_rows(probe), shadow)
    pairs = {pair.source: pair for pair in pair_rows(rows).pairs}
    shadow_pair = pairs["shadow"]
    # Nearest by (distance, earlier date): day + 1 (2 days off, probe) and day - 1 (4 days off).
    assert [found.day for found in shadow_pair.matched] == [
        day - timedelta(days=1),
        day + timedelta(days=1),
    ]
    assert {found.source for found in shadow_pair.matched} == {"probe"}
    assert shadow_pair.mixed
    assert not pairs["probe"].mixed
    report = screen(probe, shadow)
    sources = report["sources"]
    assert isinstance(sources, dict)
    assert sources["shadow"]["mixed_pairs"] == 1
    assert sources["probe"]["mixed_pairs"] == 0


def test_matched_days_keep_the_probes_rule() -> None:
    """Re-picked from the joined rows, a probe wind day gets the probe's own matched days, also
    when another wind day of the district brings nearer calm days of another ``after``."""
    day = date(2023, 1, 9)
    rows = _case("3600001", day, CLOSED, OPEN, OPEN, gap=3)
    rows += [
        _row("matched", "3600001", day + timedelta(days=1), CLOSED, wind_of=day, after=True),
    ]
    pairing = pair_rows(probe_rows(_probe(rows)))
    (pair,) = pairing.pairs
    assert [found.day for found in pair.matched] == [
        day - timedelta(days=3),
        day + timedelta(days=3),
    ]


def test_the_power_lift_counts_power_closings_on_probe_rows() -> None:
    rows = _case("3600001", date(2023, 1, 9), UNKNOWN, OPEN, OPEN)
    rows[0] = {**rows[0], "outcome_power": CLOSED, "power_outage": 3}
    report = screen(_probe(rows))
    power = report["probe_power"]
    assert isinstance(power, dict)
    assert power["power_outage_rows"] == 1
    assert power["lift"]["rows"] == 1
    assert power["lift"]["lift"] == 1.0
    assert power["lift_same_rows"]["rows"] == 0


def test_the_delay_lift_and_breakdowns() -> None:
    rows = _world(DELAYED, OPEN, OPEN)
    report = screen(_probe(rows))
    delay = report["delay_lift"]
    assert isinstance(delay, dict)
    assert delay["lift"] == 1.0
    by_region = report["by_region"]
    assert isinstance(by_region, dict)
    assert set(by_region) == {"northeast", "northern_rockies", "southwest"}
    rockies_out = report["without_northern_rockies"]
    assert isinstance(rockies_out, dict)
    assert rockies_out["rows"] == 220
    assert set(report["by_part_of_year"]) == {"winter"}  # type: ignore[call-overload]
    assert set(report["by_station_group"]) == {"hw_alone"}  # type: ignore[call-overload]
    training = report["training_only_seasons"]
    assert isinstance(training, dict)
    assert training["rows"] == 0


def _command_files(tmp_path: Path, stats: dict[str, object] | None = None) -> tuple[Path, Path]:
    """A probe and its counts in ``tmp_path/out/internal/predict`` (with the probe's sha256
    unless ``stats`` says otherwise), and the report path beside them."""
    folder = tmp_path / "out" / "internal" / "predict"
    folder.mkdir(parents=True)
    probe = folder / train.PROBE_FILES[0]
    _probe(_case("3600001", date(2023, 1, 9), CLOSED, OPEN, OPEN)).write_parquet(probe)
    found = stats if stats is not None else {"probe_sha256": train.file_sha256(probe)}
    (folder / train.PROBE_FILES[1]).write_text(
        json.dumps({"peer_rule": {"changed": 0}, "labels_sha256": "ab", **found}), encoding="utf-8"
    )
    return probe, folder / "wind-screen.json"


def _command(probe: Path, report: Path) -> int:
    return main(["predict", "wind-screen", "--probe", str(probe), "--report", str(report)])


def test_wind_screen_command_writes_the_report(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    probe, report = _command_files(tmp_path)
    assert _command(probe, report) == 0
    found = json.loads(report.read_text(encoding="utf-8"))
    assert found["verdict"] == "below_floor"
    assert found["peer_rule"] == {"changed": 0}
    assert found["probe_labels_sha256"] == "ab"
    assert found["probe_sha256"] == train.file_sha256(probe)
    assert sorted(path.name for path in tmp_path.rglob("*")) == [
        "internal",
        "labels-wind-probe-stats.json",
        "labels-wind-probe.parquet",
        "out",
        "predict",
        "wind-screen.json",
    ]
    out = capsys.readouterr().out
    assert "G-W1: below_floor" in out
    assert "probe counts tied to the probe by probe_sha256" in out


def test_wind_screen_command_without_a_probe_fails(tmp_path: Path) -> None:
    missing = tmp_path / "out" / "internal" / "labels-wind-probe.parquet"
    report = tmp_path / "out" / "internal" / "wind-screen.json"
    assert _command(missing, report) == 1
    assert not report.exists()


def test_wind_screen_command_refuses_a_report_outside_out_internal(tmp_path: Path) -> None:
    probe, _ = _command_files(tmp_path)
    for report in (tmp_path / "wind-screen.json", tmp_path / "internal" / "wind-screen.json"):
        assert _command(probe, report) == 1
        assert not report.exists()


def test_wind_screen_command_without_the_probe_counts_fails(tmp_path: Path) -> None:
    probe, report = _command_files(tmp_path)
    probe.with_name(train.PROBE_FILES[1]).unlink()
    assert _command(probe, report) == 1
    assert not report.exists()


def test_wind_screen_command_refuses_counts_from_another_probe(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    probe, report = _command_files(tmp_path, {"probe_sha256": "0" * 64})
    assert _command(probe, report) == 1
    assert not report.exists()
    assert "not " + str(probe) in capsys.readouterr().err


def test_wind_screen_command_refuses_counts_of_other_labels(tmp_path: Path) -> None:
    probe, report = _command_files(tmp_path)
    pl.DataFrame({"district": ["3600001"]}).write_parquet(probe.with_name("labels.parquet"))
    assert _command(probe, report) == 1  # the counts name labels "ab"
    assert not report.exists()


def test_counts_without_a_probe_sha256_are_tied_by_their_sets(tmp_path: Path) -> None:
    sets = {
        "wind": {"rows": 1, "district_days": 1},
        "matched": {"rows": 2, "district_days": 2},
        "placebo": {"rows": 1, "district_days": 1},
    }
    probe, report = _command_files(tmp_path, {"sets": sets})
    frame = pl.read_parquet(probe)
    problems, how = wind_screen.probe_tie(probe, frame, {"sets": sets})
    assert problems == []
    assert how.startswith("rows and district-days per set")
    assert _command(probe, report) == 0
    moved = {**sets, "matched": {"rows": 3, "district_days": 3}}
    problems, _ = wind_screen.probe_tie(probe, frame, {"sets": moved})
    assert len(problems) == 1
    assert "matched" in problems[0]
    labels = probe.with_name("labels.parquet")
    pl.DataFrame({"district": ["3600001"]}).write_parquet(labels)
    named = {"sets": sets, "labels_sha256": train.file_sha256(labels)}
    assert wind_screen.probe_tie(probe, frame, named) == ([], how + ", and labels_sha256")


def _summary(low: float | None, lift: float = 0.5) -> dict[str, object]:
    return {"rows": 400, "dates": 40, "lift": lift, "low": low, "high": 1.0}


FLOOR_MET: dict[str, object] = {"met": True}
NO_DRIFT: dict[str, object] = {"void": False, "rows": 20}


def test_a_lower_bound_that_ties_the_bar_or_zero_does_not_pass() -> None:
    verdict = wind_screen.verdict
    assert verdict(_summary(0.7), 2 / 3, _summary(0.1), FLOOR_MET, NO_DRIFT) == ("pass", [])
    bar_tie = "the lift's lower 90% bound is not above the noise bar"
    zero_tie = "the lift's lower 90% bound is not above 0"
    assert verdict(_summary(2 / 3), 2 / 3, _summary(0.1), FLOOR_MET, NO_DRIFT) == (
        "fail",
        [bar_tie],
    )
    # The same tie reached by other arithmetic (a float a hair off) is still a tie.
    assert verdict(_summary(0.1 + 0.2), 0.3, _summary(0.1), FLOOR_MET, NO_DRIFT) == (
        "fail",
        [bar_tie],
    )
    assert verdict(_summary(1e-12), None, _summary(0.1), FLOOR_MET, NO_DRIFT)[1] == [
        zero_tie,
        bar_tie,
    ]
    # The strict rule is "at least 0": a strict lift that ties 0 passes, one below it does not.
    assert verdict(_summary(0.7), 0.1, _summary(0.1, -1e-12), FLOOR_MET, NO_DRIFT)[0] == "pass"
    assert verdict(_summary(0.7), 0.1, _summary(0.1, -0.01), FLOOR_MET, NO_DRIFT)[0] == "fail"


def test_the_verdict_reads_unrounded_numbers_and_the_report_rounds() -> None:
    rows: list[dict[str, object]] = []
    day = date(2023, 1, 9)
    for index, wind in enumerate((CLOSED, OPEN, OPEN)):
        rows += _case(f"36000{index:02d}", day, wind, OPEN, OPEN)
    pairs = pair_rows(probe_rows(_probe(rows))).pairs
    assert wind_screen.lift_summary(pairs)["lift"] == 1 / 3
    lift = screen(_probe(rows))["lift"]
    assert isinstance(lift, dict)
    assert lift["lift"] == round(1 / 3, 6)


def test_below_the_floor_and_void_names_both() -> None:
    rows: list[dict[str, object]] = []
    for number in range(5):
        rows += _case(f"36{number:05d}", date(2023, 1, 9 + 2 * number), CLOSED, CLOSED, OPEN)
    report = screen(_probe(rows))
    assert report["verdict"] == "below_floor"
    assert report["void"] is True
    reasons = report["reasons"]
    assert isinstance(reasons, list)
    assert reasons[:2] == [
        "below the supply floor",
        "the matched days drift (the 99% interval leaves out 0)",
    ]


def test_every_set_names_every_unknown_reason_and_its_no_reader_count() -> None:
    rows = _case("3600001", date(2023, 1, 9), CLOSED, OPEN, UNKNOWN)
    rows[1] = {**rows[1], "readers": 0}
    report = screen(_probe(rows))
    sets = report["probe_sets"]
    assert isinstance(sets, dict)
    assert set(sets) == {"wind", "matched", "placebo"}
    for found in sets.values():
        assert list(found["unknown_why"]) == list(wind_screen.UNKNOWN_WHYS)
        assert found["unknown_why"]["dropped_read"] == 0
        assert found["unknown_why"]["voided_empty"] == 0
        assert "thin_empty" in found
    assert sets["matched"]["unknown_why"]["thin_station"] == 1
    assert sets["matched"]["no_reader"] == 1
    assert sets["placebo"]["no_reader"] == 0


def test_the_season_split_follows_the_config() -> None:
    backtest = PredictConfig.load().backtest
    seasons = wind_screen.Seasons.of(backtest)
    tested = set(backtest.test_seasons) - set(backtest.apart)
    for season in range(2015, max(backtest.test_seasons) + 1):
        assert seasons.kind(season) == ("test" if season in tested else "training_only")
    assert seasons.kind(max(backtest.test_seasons) + 1) == "later"
    moved = wind_screen.Seasons.of(backtest.model_copy(update={"apart": (2020, 2021)}))
    assert moved.kind(2021) == "training_only"
    rows = _case("3600001", date(2023, 1, 9), CLOSED, OPEN, OPEN)
    assert screen(_probe(rows), seasons=moved)["training_only_seasons"]["rows"] == 0  # type: ignore[index]
    only_2022 = wind_screen.Seasons(frozenset(), 2021)
    report = screen(_probe(rows), seasons=only_2022)
    assert report["later_seasons"]["rows"] == 1  # type: ignore[index]
    assert report["test_seasons"]["rows"] == 0  # type: ignore[index]

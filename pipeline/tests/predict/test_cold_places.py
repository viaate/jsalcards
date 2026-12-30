"""How often each place's school mornings feel that cold (snowlight.predict.cold_places): what
counts as a school morning, a forecast that could not be read, a winter read too little, the states
kept apart, and who lives how near a line.

SYNTHETIC: every district, forecast code and place here is made up; the last tests read the
committed file, which holds weather counts alone."""

import gzip
import json
from collections.abc import Mapping
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import polars as pl
import pytest

from snowlight.cli import main
from snowlight.predict import cold_places as cp
from snowlight.predict.calendar import is_school_day
from snowlight.predict.open_days import fixed_off

PA = "4200001"
OH = "3900001"
WV = "5400001"
FAR = "0600001"


def mornings(winter: int) -> list[date]:
    """The school mornings of December, January and February of a winter."""
    first = date(winter, 12, 1)
    days = [first + timedelta(days=n) for n in range(90)]
    return [day for day in days if is_school_day(day) and fixed_off(day) is None]


def codes(
    folder: Path,
    winter: int,
    cold: Mapping[str, Mapping[date, int]],
    *,
    districts: tuple[str, ...] = (PA, OH, WV),
    earlier: Mapping[tuple[str, date, int], int] | None = None,
) -> Path:
    """A codes file: each district's 9 PM code on every day of the winter (0, or ``cold``'s), and
    its earlier samples of the evening (``earlier``: district, day, sample)."""
    first = date(winter, 10, 1)
    days = [first + timedelta(days=n) for n in range(240)]
    rows = [(x, day, 13, cold.get(x, {}).get(day, 0)) for x in districts for day in days]
    rows += [(x, day, sample, code) for (x, day, sample), code in (earlier or {}).items()]
    path = folder / f"codes-{winter}.parquet"
    folder.mkdir(parents=True, exist_ok=True)
    pl.DataFrame(
        rows,
        schema={"district": pl.String, "night": pl.Date, "sample": pl.Int8, "code_filled": pl.Int8},
        orient="row",
    ).write_parquet(path)
    return path


def test_the_counts_are_the_school_mornings_a_winter_at_each_step_or_colder(
    tmp_path: Path,
) -> None:
    a, b, c, d = mornings(2024)[:4]
    e, f = mornings(2025)[:2]
    codes(tmp_path, 2024, {PA: {a: 10, b: 11, c: 12, d: 9}, OH: {a: 12}})
    codes(tmp_path, 2025, {PA: {e: 10, f: 10}})
    table, winters = cp.counted(sorted(tmp_path.glob("codes-*.parquet")))
    assert winters == [2024, 2025]
    found = {row[0]: row[1:] for row in table.iter_rows()}
    assert found == {PA: (2.5, 1.0, 0.5), OH: (0.5, 0.5, 0.5)}


def test_a_weekend_a_holiday_and_the_break_are_no_school_mornings(tmp_path: Path) -> None:
    saturday, king_day, new_year = date(2025, 1, 11), date(2025, 1, 20), date(2025, 1, 1)
    assert is_school_day(king_day)
    assert fixed_off(king_day) is not None
    codes(tmp_path, 2024, {PA: dict.fromkeys((saturday, king_day, new_year), 12)})
    table, _winters = cp.counted(sorted(tmp_path.glob("codes-*.parquet")))
    assert table.filter(pl.col("district") == PA).row(0)[1:] == (0.0, 0.0, 0.0)


def test_an_unread_evening_takes_its_last_read_forecast_or_counts_for_no_winter(
    tmp_path: Path,
) -> None:
    days = mornings(2024)
    a, b = days[:2]
    codes(
        tmp_path,
        2024,
        {PA: {a: cp.UNREAD, b: cp.UNREAD}},
        earlier={(PA, a, 11): 12, (PA, a, 12): 11, (PA, b, 12): cp.UNREAD},
    )
    table, _winters = cp.counted(sorted(tmp_path.glob("codes-*.parquet")))
    read = (len(days) - 1) / len(days)
    assert table.filter(pl.col("district") == PA).row(0)[1:] == pytest.approx(
        (1 / read, 1 / read, 0.0)
    )


def test_a_winter_read_too_little_in_a_state_stops_the_build(tmp_path: Path) -> None:
    ids = tuple(f"42000{n:02d}" for n in range(6))
    days = mornings(2024)
    lost = dict.fromkeys(days[: len(days) // 10], cp.UNREAD)
    codes(tmp_path, 2024, dict.fromkeys(ids, lost), districts=ids)
    with pytest.raises(ValueError, match=r"2024-25 was read to 9\d\.\d% in PA, under 93%"):
        cp.counted(sorted(tmp_path.glob("codes-*.parquet")))


def test_the_two_states_kept_apart_are_counted_in_nothing(tmp_path: Path) -> None:
    codes(tmp_path, 2024, {WV: dict.fromkeys(mornings(2024), 12)})
    table, _winters = cp.counted(sorted(tmp_path.glob("codes-*.parquet")))
    assert WV not in table["district"].to_list()
    ids, at = [OH, WV], np.array([40.0, 40.05])
    regular = np.array([True, True])
    assert cp.near_lines(ids, at, np.array([-81.0, -81.0]), regular, {"OH"}, 50.0) == {}


def test_the_command_writes_the_same_bytes_twice_and_says_who_moved(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    folder, out = tmp_path / "codes", tmp_path / "out.json.gz"
    day = mornings(2024)[0]
    codes(folder, 2024, {PA: {day: 11}})
    args = ["predict", "cold-mornings", "--codes", str(folder), "--out", str(out)]
    assert main(args) == 0
    first = out.read_bytes()
    assert main(args) == 0
    assert out.read_bytes() == first
    said = capsys.readouterr().out
    assert "2 districts, winters 2024-25 to 2024-25" in said
    codes(folder, 2025, {})
    assert main(args) == 0
    assert "moved PA: at 0 F 1.0 to 0.5 school mornings a winter" in capsys.readouterr().out
    assert cp.load(out).counts == {PA: (0.5, 0.5, 0.0), OH: (0.0, 0.0, 0.0)}


def test_no_codes_or_a_winter_left_out_is_an_error(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    out = tmp_path / "out.json.gz"
    args = ["predict", "cold-mornings", "--codes", str(tmp_path), "--out", str(out)]
    assert main(args) == 1
    codes(tmp_path, 2022, {})
    codes(tmp_path, 2024, {})
    assert main(args) == 1
    said = capsys.readouterr().err
    assert "no codes-<winter>.parquet" in said
    assert "the winters are not one after the other: [2022, 2024]" in said
    assert not out.exists()


def test_a_file_of_another_version_or_with_counts_that_rise_is_refused(tmp_path: Path) -> None:
    path = tmp_path / "file.json.gz"
    body: dict[str, object] = {"schema_version": 1, "winters": ["2024-25", "2024-25"]}
    path.write_bytes(gzip.compress(json.dumps(body | {"districts": {PA: [1, 2, 0]}}).encode()))
    with pytest.raises(ValueError, match="do not fall"):
        cp.load(path)
    path.write_bytes(gzip.compress(json.dumps(body | {"schema_version": 2}).encode()))
    with pytest.raises(ValueError, match="schema_version 2"):
        cp.load(path)


def test_a_district_without_counts_takes_the_nearest_one_s_and_never_from_far_away() -> None:
    places = cp.ColdPlaces(("2018-19", "2025-26"), {PA: (3.0, 1.0, 0.1), OH: (2.0, 0.9, 0.2)})
    ids = [PA, WV, OH, FAR]
    lat, lon = np.array([40.0, 39.9, 41.0, 37.0]), np.array([-80.0, -80.1, -83.0, -120.0])
    found = cp.counts_at(places, ids, lat, lon)
    assert found[:3].tolist() == [[3.0, 1.0, 0.1], [3.0, 1.0, 0.1], [2.0, 0.9, 0.2]]
    assert np.isnan(found[3]).all()


def test_who_lives_near_the_line_of_a_state_with_its_own_number() -> None:
    ids = [OH, PA, "4200002", "4200003", "3600001", "3900002"]
    lat = np.array([41.0, 41.0, 41.0, 41.0, 41.05, 41.0])
    lon = np.array([-81.0, -80.7, -80.1, -76.0, -76.0, -80.72])
    regular = np.array([True, True, True, True, True, False])
    found = cp.near_lines(ids, lat, lon, regular, {"OH"}, 50.0)
    # The last one's schools are no regular ones: it says nothing of where Ohio is, but has a line.
    assert {i: state for i, (state, _km) in found.items()} == {0: "PA", 1: "OH", 5: "PA"}
    assert found[0][1] == pytest.approx(25.2, abs=0.1)
    assert found[1][1] == pytest.approx(found[0][1])


def test_the_committed_file_holds_every_state_but_the_two_kept_apart() -> None:
    places = cp.load()
    states = {leaid[:2] for leaid in places.counts}
    assert not states & set(cp.KEPT_APART)
    assert len(places.counts) == 18_011
    assert places.winters == ("2018-19", "2025-26")


def test_the_committed_file_says_where_such_cold_is_common() -> None:
    by_state: dict[str, list[float]] = {}
    for leaid, (_n0, n10, _n20) in cp.load().counts.items():
        by_state.setdefault(leaid[:2], []).append(n10)
    middle = {fips: float(np.median(numbers)) for fips, numbers in by_state.items()}
    assert middle["38"] > 8 > middle["17"] > middle["39"] > middle["42"] > middle["12"] == 0.0

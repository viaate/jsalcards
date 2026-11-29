"""The wind probe (SCHOOLS-WIND W1c): its three sets, one label rule for all of them, the read
gates of a ``none`` day, ``thin_empty``, the station groups and its counts (synthetic)."""

import hashlib
import io
import json
import os
import subprocess
import sys
from datetime import UTC, date, datetime
from pathlib import Path

import numpy as np
import polars as pl
import pytest

from snowlight.predict import train
from snowlight.predict.calendar import season_of
from snowlight.predict.config import PredictConfig
from snowlight.predict.labels import (
    PROBE_CLASS,
    DayLit,
    LitStatus,
    ReadRecord,
    label_day,
    peer_rule_changes,
    plan_rows,
    storm_absences,
)
from snowlight.predict.situations import WeatherClass
from snowlight.schemas.vocab import Reason, Status

CONFIG = PredictConfig.load()
SETTINGS = CONFIG.labels
CHICAGO = "America/Chicago"
DAYS = [date(2019, 1, day) for day in (7, 8, 9, 10, 11, 14, 15, 16, 17, 18)]
WIND_DAY = date(2019, 1, 9)
LATE_WIND_DAY = date(2019, 1, 16)
GROUPS = {"kaaa": "hw_alone", "kbbb": "other", "kccc": "partly_covered", "kddd": "other"}
CLOSED = Status.CLOSED


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=UTC)


def lit_of(day: date) -> dict[str, LitStatus]:
    """What each day lit (13:00 to 15:00 UTC is 07:00 to 09:00 in Chicago)."""
    if day == date(2019, 1, 7):  # d1 closed for snow: a no_school label, so Jan 8 is `after`
        return {s: LitStatus(CLOSED, Reason.WINTER_STORM) for s in ("s1", "s2")}
    if day == WIND_DAY:  # d1 closed with no reason, d2 for a power outage
        return {
            "s1": LitStatus(CLOSED, None),
            "s2": LitStatus(CLOSED, None),
            "s3": LitStatus(CLOSED, Reason.POWER_OUTAGE),
        }
    if day == date(2019, 1, 10):  # d1 closed with no reason, d2 for severe storms
        return {
            "s1": LitStatus(CLOSED, None),
            "s2": LitStatus(CLOSED, None),
            "s3": LitStatus(CLOSED, Reason.SEVERE_STORMS),
        }
    return {}


def world_reads(*, plan: bool = True) -> list[ReadRecord]:
    reads = [ReadRecord("kaaa", at(day, 13), "populated", 12) for day in DAYS]
    reads += [ReadRecord("kbbb", at(day, 13, 20), "empty", 0) for day in DAYS]  # thin: 0
    reads += [ReadRecord("kccc", at(day, 14), "populated", 12) for day in DAYS[5:]]  # 5
    reads.append(ReadRecord("kddd", at(date(2019, 1, 14), 14), "populated", 9))
    if plan:  # the wind plan's pages: kddd's Jan 15 list, and kccc's Jan 16 page
        reads.append(ReadRecord("kddd", at(date(2019, 1, 15), 14), "populated", 9))
    return sorted(reads, key=lambda read: (read.fetched_at, read.source_id))


LISTINGS = [
    *[(station, district, day) for station, district in (("kaaa", "d1"), ("kaaa", "d2"),
      ("kbbb", "d3"), ("kccc", "d3")) for day in DAYS[:2]],
    ("kddd", "d4", date(2019, 1, 14)),
    ("kddd", "d4", date(2019, 1, 15)),
]  # fmt: skip
MARKETS = {"kaaa": "Kansas City", "kbbb": "Wichita", "kccc": "Topeka", "kddd": "Joplin"}
SCHOOLS = pl.DataFrame(
    {
        "id": ["s1", "s2", "s3", "s4", "s5"],
        "district_id": ["d1", "d1", "d2", "d3", "d4"],
        "kind": ["public"] * 5,
        "kind_flags": [0] * 5,
    }
)
TABLE = pl.DataFrame(
    {
        "district": ["d1", "d2", "d3", "d4"],
        "time_zone": [CHICAGO] * 4,
        "state": ["MO", "KS", "MT", "MO"],
    }
)
WEATHER = pl.DataFrame(schema={"district": pl.String, "day": pl.Date, "weather": pl.Int64})


def fake_run(reads: list[ReadRecord]) -> train.ArchiveRun:
    """An archive run that settles each day with :func:`lit_of` (no replay step)."""
    return train.ArchiveRun(
        inputs=object(),
        index=train.DayIndex(object(), [], []),
        listings=list(LISTINGS),
        market_of=dict(MARKETS),
        reads=reads,
        settled_days={day: DayLit(lit_of(day)) for day in DAYS},
    )


def wind_rows(rows: list[tuple[str, date, bool, bool]]) -> pl.DataFrame:
    """A ``weather-wind.parquet`` frame from (district, day, wind_mark, strict)."""
    return pl.DataFrame(
        {
            "district": [row[0] for row in rows],
            "day": [row[1] for row in rows],
            "hw_alone_share": [1.0 if row[2] else 0.0 for row in rows],
            "wi_alone_share": [0.0 if row[2] else 1.0 for row in rows],
            "strict": [row[3] for row in rows],
            "wind_any": [True] * len(rows),
            "wind_mark": [row[2] for row in rows],
        },
        schema={
            "district": pl.String, "day": pl.Date, "hw_alone_share": pl.Float64,
            "wi_alone_share": pl.Float64, "strict": pl.Boolean, "wind_any": pl.Boolean,
            "wind_mark": pl.Boolean,
        },
    )  # fmt: skip


WIND = wind_rows(
    [
        ("d1", WIND_DAY, True, True),
        ("d2", date(2019, 1, 8), False, False),  # a Wind Advisory day: never a calm pick
        ("d2", WIND_DAY, True, False),
        ("d3", WIND_DAY, True, True),
        ("d3", LATE_WIND_DAY, True, True),
    ]
)
ASKS = [
    {"timestamp": "20190115140000", "url": "https://d.example/", "station": "kddd", "why": "x"},
    {"timestamp": "20190116135500", "url": "https://c.example/", "station": "kccc", "why": "x"},
    {"timestamp": "20190111140000", "url": "https://e.example/", "station": "keee", "why": "x"},
    {"timestamp": "20190114150000", "url": "https://a.example/", "station": "kaaa", "why": "x"},
]
READ_LINES = [
    json.dumps({"source_id": "kddd", "fetched_at": "2019-01-15T14:00:00Z", "state": "populated"}),
    json.dumps(
        {
            "source_id": "kccc",
            "fetched_at": "2019-01-16T14:00:00Z",
            "state": "populated",
            "via": [{"url": "https://c.example/", "fetched_at": "2019-01-16T13:55:00Z"}],
        }
    ),
    json.dumps({"source_id": "keee", "fetched_at": "2019-01-11T14:00:00Z", "state": "empty"}),
    "",
]


def labels_of(run: train.ArchiveRun) -> pl.DataFrame:
    return train.run_labels(run, SCHOOLS, TABLE, WEATHER, CONFIG)


def probe(run: train.ArchiveRun | None = None) -> tuple[pl.DataFrame, dict[str, object]]:
    run = run or fake_run(world_reads())
    return train.wind_probe(
        run, SCHOOLS, TABLE, WEATHER, labels_of(run), WIND, CONFIG,
        group_of=lambda station, _day: GROUPS[station], asks=ASKS, read_lines=READ_LINES,
    )  # fmt: skip


def parquet_bytes(frame: pl.DataFrame) -> bytes:
    sink = io.BytesIO()
    frame.write_parquet(sink)
    return sink.getvalue()


def probe_sha256() -> str:
    """The probe file's sha256 (the hash-seed test runs it in two interpreters)."""
    return hashlib.sha256(parquet_bytes(probe()[0])).hexdigest()


def picks(frame: pl.DataFrame, district: str, day: date, name: str = "matched") -> list[date]:
    found = frame.filter(
        (pl.col("set") == name) & (pl.col("district") == district) & (pl.col("wind_of") == day)
    )
    return found.sort("pick")["day"].to_list()


def row(frame: pl.DataFrame, name: str, district: str, day: date) -> dict[str, object]:
    found = frame.filter(
        (pl.col("set") == name) & (pl.col("district") == district) & (pl.col("day") == day)
    )
    assert found.height >= 1
    return found.row(0, named=True)


def test_the_three_sets_come_from_the_none_rows_of_the_labels() -> None:
    frame, stats = probe()
    assert list(frame.columns) == list(train.PROBE_SCHEMA)
    wind = frame.filter(pl.col("set") == "wind")
    assert sorted(wind.select("district", "day").iter_rows()) == [
        ("d1", WIND_DAY), ("d2", WIND_DAY), ("d3", WIND_DAY), ("d3", LATE_WIND_DAY),
    ]  # fmt: skip
    assert wind["wind_of"].null_count() == wind.height
    assert wind["wind_any"].all()
    assert wind["strict"].to_list() == [True, False, True, True]
    # Matched days: no wind that day, so wind_any false and no strict.
    matched = frame.filter(pl.col("set") == "matched")
    assert not matched["wind_any"].any()
    assert matched["strict"].null_count() == matched.height
    assert picks(frame, "d3", WIND_DAY) == [date(2019, 1, 8), date(2019, 1, 10)]
    assert picks(frame, "d3", LATE_WIND_DAY) == [date(2019, 1, 15), date(2019, 1, 17)]
    # Every probe day carries the stand-in class, and only the probe file holds it.
    assert set(frame["weather"].to_list()) == {int(PROBE_CLASS)}
    assert PROBE_CLASS is WeatherClass.ADVISORY
    sets = stats["sets"]
    assert isinstance(sets, dict)
    assert sets["wind"]["rows"] == 4
    assert sets["wind"]["dates"] == 2
    assert sets["wind"]["region_dates"] == {"northern_rockies": 2, "ohio_valley": 1, "south": 1}
    # A district whose state is in no region counts toward rows and dates as "other".
    elsewhere = train.probe_set_counts(wind, {"d1": "MO", "d2": "KS", "d3": "XX"}, [2018])
    assert elsewhere["region_dates"] == {"ohio_valley": 1, "other": 2, "south": 1}
    assert (elsewhere["rows"], elsewhere["dates"], elsewhere["test_seasons"]) == (4, 2, 4)


def test_an_unknown_none_row_is_a_matched_pick_and_rule_a_labels_it_no_school() -> None:
    run = fake_run(world_reads())
    labels = labels_of(run)
    held = labels.filter((pl.col("district") == "d1") & (pl.col("day") == date(2019, 1, 10)))
    assert held["outcome"].to_list() == ["unknown"]  # a no-reason closing on a clear day
    assert held["unknown_why"].to_list() == ["partly_lit"]
    frame, _stats = probe(run)
    assert picks(frame, "d1", WIND_DAY)[0] == date(2019, 1, 10)  # nearest
    assert row(frame, "matched", "d1", date(2019, 1, 10))["outcome"] == "no_school"


def test_matched_days_share_after_and_ties_go_to_the_earlier_date() -> None:
    frame, _stats = probe()
    # d1 closed for snow on Jan 7, so Jan 8 is `after` and the Jan 9 wind day is not: Jan 8
    # is never its pick. Jan 7 and Jan 11 tie at 2 days: the earlier one goes.
    assert picks(frame, "d1", WIND_DAY) == [date(2019, 1, 10), date(2019, 1, 7)]
    assert not row(frame, "wind", "d1", WIND_DAY)["after"]
    assert all(not after for after in frame.filter(pl.col("set") == "matched")["after"])
    # d2's Jan 8 had a Wind Advisory: not calm. Jan 7 and Jan 11 tie: Jan 7.
    assert picks(frame, "d2", WIND_DAY) == [date(2019, 1, 10), date(2019, 1, 7)]


def frame_of(rows: list[tuple[str, date, bool, int]]) -> pl.DataFrame:
    """A labels frame from (district, day, after, weather)."""
    return pl.DataFrame(
        {
            "district": [item[0] for item in rows],
            "day": [item[1] for item in rows],
            "season": [season_of(item[1]) for item in rows],
            "after": [item[2] for item in rows],
            "weather": [item[3] for item in rows],
        },
        schema={
            "district": pl.String, "day": pl.Date, "season": pl.Int32, "after": pl.Boolean,
            "weather": pl.Int8,
        },
    )  # fmt: skip


def test_the_part_of_year_school_year_after_and_class_bound_the_matched_days() -> None:
    labels = frame_of(
        [
            ("d1", date(2018, 8, 28), False, 0),  # wind day, fall (August)
            ("d1", date(2018, 8, 20), True, 0),  # after differs
            ("d1", date(2018, 9, 4), False, 0),  # fall: picked
            ("d1", date(2018, 6, 1), False, 0),  # school year 2017-18
            ("d1", date(2018, 8, 29), False, 5),  # a storm-class row, never a pick
            ("d1", date(2018, 12, 3), False, 0),  # wind day, winter
            ("d1", date(2018, 11, 30), False, 0),  # fall: never its pick
            ("d1", date(2018, 12, 10), False, 0),  # winter: picked
            ("d1", date(2019, 3, 1), False, 0),  # spring
            ("d1", date(2019, 6, 3), False, 0),  # June: spring
            ("d1", date(2019, 7, 1), False, 0),  # school year 2019-20: never a pick
            ("d1", date(2019, 3, 4), False, 0),  # wind day, spring
            ("d2", date(2018, 9, 4), False, 0),  # another district: never d1's pick
        ]
    )
    wind = wind_rows(
        [(d, day, True, True) for d, day in
         (("d1", date(2018, 8, 28)), ("d1", date(2018, 12, 3)), ("d1", date(2019, 3, 4)))]
    )  # fmt: skip
    sets = train.wind_probe_sets(labels, wind)
    matched = sets.filter(pl.col("set") == "matched")

    def of(day: date) -> list[date]:
        return matched.filter(pl.col("wind_of") == day).sort("pick")["day"].to_list()

    assert of(date(2018, 8, 28)) == [date(2018, 9, 4), date(2018, 11, 30)]  # August is fall
    assert of(date(2018, 12, 3)) == [date(2018, 12, 10)]  # Nov 30 is fall, not winter
    assert of(date(2019, 3, 4)) == [date(2019, 3, 1), date(2019, 6, 3)]
    assert set(matched["district"].to_list()) == {"d1"}
    placebo = sets.filter(pl.col("set") == "placebo")
    assert placebo.height == 2  # the winter wind day has one matched day only
    assert placebo["wind_of"].to_list() == [date(2018, 8, 28), date(2019, 3, 4)]


def test_each_placebo_row_is_one_of_its_wind_days_two_matched_days_by_the_seeded_draw() -> None:
    frame, _stats = probe()
    sets = frame.filter(pl.col("set") == "placebo").sort("district", "wind_of")
    wind = frame.filter(pl.col("set") == "wind").sort("district", "day")
    pairs = [
        (district, day)
        for district, day in wind.select("district", "day").iter_rows()
        if len(picks(frame, district, day)) == train.MATCHED_PICKS
    ]
    assert sets.select("district", "wind_of").rows() == pairs
    draws = np.random.default_rng(train.PROBE_SEED).integers(0, 2, size=len(pairs))
    for (district, day), draw, placebo, rank in zip(
        pairs, draws, sets["day"], sets["pick"], strict=True
    ):
        assert placebo == picks(frame, district, day)[int(draw)]
        assert rank == int(draw) + 1


def test_one_label_rule_on_every_set_and_power_and_severe_storms_stay_unknown() -> None:
    frame, _stats = probe()
    # A no-reason closing counts on wind, matched and placebo days alike.
    assert row(frame, "wind", "d1", WIND_DAY)["outcome"] == "no_school"
    assert row(frame, "matched", "d1", date(2019, 1, 10))["outcome"] == "no_school"
    placebo = frame.filter((pl.col("set") == "placebo") & (pl.col("district") == "d1"))
    assert placebo["day"].to_list() == [date(2019, 1, 7)]
    assert placebo["outcome"].to_list() == ["no_school"]
    # A power outage stays unknown, counted apart and in outcome_power.
    power = row(frame, "wind", "d2", WIND_DAY)
    assert (power["outcome"], power["unknown_why"]) == ("unknown", "partly_lit")
    assert (power["power_outage"], power["outcome_power"]) == (1, "no_school")
    # Severe storms are not weather on a day that is not tropical.
    storms = row(frame, "matched", "d2", date(2019, 1, 10))
    assert (storms["outcome"], storms["outcome_power"]) == ("unknown", "unknown")
    assert storms["power_outage"] == 0


def test_the_matched_days_reads_and_read_gates_are_those_of_a_none_day() -> None:
    run = fake_run(world_reads())
    frame, _stats = probe(run)
    inputs = train.probe_label_inputs(run, SCHOOLS, TABLE, WEATHER, SETTINGS)
    not_gates = {None, "partly_lit", "listed_unread", "absent_in_storm"}
    matched = frame.filter(pl.col("set") == "matched")
    assert matched.height > 0
    for district, day, readers, why in matched.select(
        "district", "day", "readers", "unknown_why"
    ).iter_rows():
        today = {
            str(item["district"]): item
            for item in label_day(day, inputs, run.lit_for(day), SETTINGS, none_gates={district})
        }[district]
        assert readers == today["readers"]
        assert (why if why not in not_gates else None) == (
            today["unknown_why"] if today["unknown_why"] not in not_gates else None
        )


def test_the_probe_reads_as_on_a_none_day_where_a_storm_day_would_not() -> None:
    run = fake_run(world_reads())
    inputs = train.probe_label_inputs(run, SCHOOLS, TABLE, WEATHER, SETTINGS)
    storm = {("d3", WIND_DAY): WeatherClass.ADVISORY}
    from dataclasses import replace  # noqa: PLC0415

    stormy = replace(inputs, weather=storm)
    found = {str(r["district"]): r for r in label_day(WIND_DAY, stormy, {}, SETTINGS)}
    assert found["d3"]["unknown_why"] == "empty_uncorroborated"  # kbbb's empty list alone
    calm = {
        str(r["district"]): r for r in label_day(WIND_DAY, stormy, {}, SETTINGS, none_gates={"d3"})
    }
    assert calm["d3"]["outcome"] == "open"
    assert calm["d3"]["weather"] == int(WeatherClass.ADVISORY)


def test_a_thin_stations_empty_list_gives_an_open_thin_empty_row() -> None:
    frame, stats = probe()
    alone = row(frame, "wind", "d3", WIND_DAY)  # read by kbbb only: thin, empty
    assert (alone["outcome"], alone["thin_empty"], alone["readers"]) == ("open", True, 1)
    both = row(frame, "wind", "d3", LATE_WIND_DAY)  # kccc (not thin) read it too
    assert (both["thin_empty"], both["readers"]) == (False, 2)
    assert not row(frame, "wind", "d1", WIND_DAY)["thin_empty"]
    sets = stats["sets"]
    assert isinstance(sets, dict)
    assert sets["wind"]["thin_empty"] == 1
    assert sets["wind"]["labeled"] == 3
    assert sets["wind"]["labeled_not_thin_empty"] == 2


def test_the_station_groups_of_each_row() -> None:
    frame, stats = probe()
    assert row(frame, "wind", "d1", WIND_DAY)["groups"] == ["hw_alone"]
    assert row(frame, "wind", "d3", LATE_WIND_DAY)["groups"] == ["other", "partly_covered"]
    sets = stats["sets"]
    assert isinstance(sets, dict)
    assert sets["wind"]["groups"] == {"hw_alone": 2, "other": 2, "partly_covered": 1}
    hw, wi, fl = "HW.W", "WI.Y", "WS.W"
    assert train.station_group([{hw}, {hw}, set()]) == "hw_strict"
    assert train.station_group([{hw}, {hw}, {fl}]) == "hw_alone"
    assert train.station_group([{hw, fl}, {hw, fl}, {hw}]) == "partly_covered"
    assert train.station_group([{hw}, set(), set()]) == "partly_covered"
    assert train.station_group([{wi, fl}, {hw, fl}, set()]) == "wind_class"
    assert train.station_group([{wi}, set(), set()]) == "other"
    assert train.station_group([set()]) == "other"
    assert train.station_group([]) == "no_counties"
    assert set(train.PROBE_GROUPS) >= {"hw_strict", "hw_alone", "partly_covered", "wind_class"}


def test_the_label_files_are_byte_equal_with_and_without_the_probe() -> None:
    run = fake_run(world_reads())
    labels = parquet_bytes(labels_of(run))
    folds = {s: parquet_bytes(f) for s, f in train.fold_labels(
        run, SCHOOLS, TABLE, WEATHER, CONFIG, [2018, 2019]).items()}  # fmt: skip
    probe(run)
    assert parquet_bytes(labels_of(run)) == labels
    again = train.fold_labels(run, SCHOOLS, TABLE, WEATHER, CONFIG, [2018, 2019])
    assert {s: parquet_bytes(f) for s, f in again.items()} == folds
    assert parquet_bytes(labels_of(fake_run(world_reads()))) == labels


def test_two_runs_under_different_hash_seeds_write_a_byte_equal_probe() -> None:
    script = (
        "import sys; sys.path.insert(0, sys.argv[1]); "
        "import test_wind_probe as t; sys.stdout.write(t.probe_sha256())"
    )
    here = Path(__file__).resolve()
    outs = []
    for seed in ("0", "5"):
        env = {**os.environ, "PYTHONHASHSEED": seed}
        done = subprocess.run(  # noqa: S603 - this interpreter, a fixed script
            [sys.executable, "-c", script, str(here.parent)],
            capture_output=True,
            text=True,
            check=True,
            env=env,
        )
        outs.append(done.stdout)
    assert outs[0] == outs[1] == probe_sha256()
    assert len(outs[0]) == 64


def test_the_peer_rule_count_equals_a_direct_recount() -> None:
    day = date(2019, 1, 9)
    rows = [  # (district, cluster, weather, outcome, lit_share)
        ("t1", "K", 5, "open", 0.0),  # storm target: 1 of its 2 peers closed
        ("p1", "K", 0, "no_school", 1.0),  # wind-marked: no one's peer when left out
        ("p2", "K", 0, "open", 0.0),
        ("t2", "W", 5, "open", 0.0),  # another market: 2 of 3 peers closed, none marked
        ("q1", "W", 0, "no_school", 1.0),
        ("q2", "W", 5, "no_school", 1.0),
        ("q3", "W", 0, "open", 0.0),
    ]
    before = pl.DataFrame(
        {
            "district": [r[0] for r in rows],
            "day": [day] * len(rows),
            "cluster": [r[1] for r in rows],
            "weather": [r[2] for r in rows],
            "outcome": [r[3] for r in rows],
            "did": [None] * len(rows),
            "unknown_why": [None] * len(rows),
            "readers": [1] * len(rows),
            "lit_share": [r[4] for r in rows],
        },
        schema_overrides={"did": pl.String, "unknown_why": pl.String, "readers": pl.Int32},
    )
    labels = storm_absences(before, 0.5)
    assert labels.filter(pl.col("unknown_why") == "absent_in_storm")["district"].to_list() == [
        "t1", "t2",
    ]  # fmt: skip
    marked = pl.DataFrame({"district": ["p1"], "day": [day]})
    # By hand: without p1, t1's peers are p2 alone (open), so t1 stays open; t2 is unchanged.
    assert peer_rule_changes(labels, marked, 0.5) == (1, 3, 0)
    assert peer_rule_changes(labels, marked.clear(), 0.5) == (0, 3, 0)
    # Left out of nothing, the rule is today's rule, byte for byte.
    assert parquet_bytes(storm_absences(before, 0.5, peers_left_out=None)) == parquet_bytes(labels)


def test_the_none_rows_the_wind_plans_pages_add_equal_a_direct_recount() -> None:
    run = fake_run(world_reads())
    frame, stats = probe(run)
    labels = labels_of(run)
    without = labels_of(fake_run(world_reads(plan=False)))
    key = ["district", "day"]
    gone = labels.filter(pl.col("weather") == 0).join(without.select(key), on=key, how="anti")
    gained = stats["gained"]
    assert isinstance(gained, dict)
    assert gone.select(key).rows() == [("d4", date(2019, 1, 15))]
    assert gained["rows"] == gone.height == 1
    assert gained["outcomes"] == {"unknown": 1}
    assert gained["unknown_why"] == {"thin_station": 1}
    none = int((labels["weather"] == 0).sum())
    assert gained["none_rows"] == none
    assert gained["share_of_none"] == round(1 / none, 6)
    plan = stats["plan"]
    assert plan == {"asks": 4, "read": 3, "read_list": 3, "read_list_no_audience": 1}
    inputs = train.probe_label_inputs(run, SCHOOLS, TABLE, WEATHER, SETTINGS)
    jan16 = {("kccc", at(LATE_WIND_DAY, 14))}  # kbbb also read d3 that morning
    assert plan_rows(LATE_WIND_DAY, inputs, SETTINGS, jan16) == frozenset()
    assert frame.height > 0


def test_the_plan_reads_follow_a_page_to_its_list() -> None:
    found = train.plan_read_keys(READ_LINES, ASKS)
    assert found == [
        ("kddd", at(date(2019, 1, 15), 14), "populated"),
        ("kccc", at(LATE_WIND_DAY, 14), "populated"),
        ("keee", at(date(2019, 1, 11), 14), "empty"),
        None,
    ]


def test_the_probe_files_are_written_with_the_labels_they_were_made_from(tmp_path: Path) -> None:
    frame, stats = probe()
    labels_of(fake_run(world_reads())).write_parquet(tmp_path / "labels.parquet")
    train.write_wind_probe(tmp_path, frame, stats)
    written = json.loads((tmp_path / train.PROBE_FILES[1]).read_text(encoding="utf-8"))
    assert written["labels_sha256"] == train.file_sha256(tmp_path / "labels.parquet")
    assert written["probe_sha256"] == train.file_sha256(tmp_path / train.PROBE_FILES[0])
    assert pl.read_parquet(tmp_path / train.PROBE_FILES[0]).equals(frame)
    lines = train.probe_lines(stats)
    assert [line.split(":")[0] for line in lines] == [
        "wind probe wind", "wind probe matched", "wind probe placebo", "wind probe plan",
        "wind probe gained", "wind probe peer_rule",
    ]  # fmt: skip
    train.clear_wind_probe(tmp_path)
    assert not any((tmp_path / name).exists() for name in train.PROBE_FILES)


def test_a_probe_whose_inputs_miss_a_day_fails_loudly() -> None:
    run = fake_run(world_reads())
    labels = labels_of(run)
    sets = train.wind_probe_sets(labels, WIND)
    inputs = train.probe_label_inputs(run, SCHOOLS, TABLE, WEATHER, SETTINGS)
    from dataclasses import replace  # noqa: PLC0415

    with pytest.raises(ValueError, match="no row"):
        train.wind_probe_labels(
            sets, labels, WIND, replace(inputs, audience={}), run.lit_for, SETTINGS,
            group_of=lambda station, _day: GROUPS[station],
        )  # fmt: skip

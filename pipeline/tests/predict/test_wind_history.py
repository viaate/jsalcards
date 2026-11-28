"""The wind record beside the classes (SCHOOLS-WIND W1): fetched, read and written, never
counted."""

import csv
import hashlib
import io
import json
from datetime import UTC, date, datetime, time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import numpy as np
import polars as pl
import pytest

from snowlight.predict import inputs, train
from snowlight.predict.alerts_history import Reach, read_season, school_day_winds
from snowlight.predict.alerts_live import OUTLOOK_CODES
from snowlight.predict.config import PredictConfig
from snowlight.predict.situations import (
    CLASS_BY_CODE,
    HEADS_UP_BY_CODE,
    WIND_BY_CODE,
    Event,
    WeatherClass,
    Window,
)
from snowlight.weights.archive import ArchiveCsvError, year_url

CHICAGO = "America/Chicago"
WINDOW = Window(time(18), time(9), 21)
MONDAY = date(2025, 1, 6)
COLUMNS = (
    "wfo", "utc_issue", "utc_expire", "utc_prodissue", "utc_init_expire", "phenomena", "gtype",
    "significance", "eventid", "status", "ugc", "area2d", "utc_updated", "hvtec_nwsli",
    "hvtec_severity", "hvtec_cause", "hvtec_record", "is_emergency", "utc_polygon_begin",
    "utc_polygon_end", "windtag", "hailtag", "tornadotag", "damagetag", "product_id", "fcster",
    "vtec_year",
)  # fmt: skip


def season_csv(rows: list[dict[str, str]]) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=COLUMNS, restval="")
    writer.writeheader()
    for row in rows:
        writer.writerow(
            {
                "wfo": "EAX", "gtype": "C", "area2d": "1000.5", "is_emergency": "False",
                "product_id": "202501042000-KEAX-WWUS83-NPWEAX", "vtec_year": "2025",
                "status": "EXP", "eventid": "1", "utc_issue": "2025-01-05 06:00",
                "utc_expire": "2025-01-06 18:00", "utc_prodissue": "2025-01-04 20:00",
                "utc_init_expire": "202501061800", "utc_updated": "2025-01-04 20:00",
                **row,
            }
        )  # fmt: skip
    return out.getvalue()


def alert(code: str, ugc: str, **fields: str) -> dict[str, str]:
    phenomena, significance = code.split(".")
    return {"phenomena": phenomena, "significance": significance, "ugc": ugc, **fields}


def test_the_wind_codes_make_no_class_and_no_heads_up() -> None:
    assert frozenset(WIND_BY_CODE) == inputs.WIND_CODES == {"HW.W", "WI.Y", "EW.W"}
    assert not inputs.WIND_CODES & (set(CLASS_BY_CODE) | set(HEADS_UP_BY_CODE))
    assert not inputs.WIND_CODES & set(OUTLOOK_CODES)
    moment = datetime(2025, 1, 5, tzinfo=UTC)
    for code in WIND_BY_CODE:
        assert Event(code, moment, moment, None).weather is None


def test_the_wind_url_has_the_weights_request_shape_with_the_wind_pairs() -> None:
    wind = urlsplit(inputs.wind_url(2024))
    weights = urlsplit(year_url(2024))
    assert wind[:3] == weights[:3]
    found, base = parse_qs(wind.query), parse_qs(weights.query)
    assert found["phenomena"] == ["HW,WI,EW"]
    assert found["significance"] == ["W,Y,W"]
    assert {
        key: value for key, value in found.items() if key not in {"phenomena", "significance"}
    } == {key: value for key, value in base.items() if key not in {"phenomena", "significance"}}
    assert found["sts"] == ["2024-08-01T00:00Z"]
    assert found["ets"] == ["2025-06-17T00:00Z"]
    path = inputs.wind_path(inputs.HEADS_UP_CACHE, 2024)
    assert path.parts[-5:] == (
        ".cache",
        "predict",
        "mesonet.agron.iastate.edu",
        "watchwarn-wind-csv",
        "2024-2025.csv",
    )
    assert path.parent != inputs.headsup_path(inputs.HEADS_UP_CACHE, 2024).parent


def test_the_wind_reader_keeps_zone_rows_and_counts_dropped_county_rows() -> None:
    text = season_csv(
        [
            alert("HW.W", "MOZ001"),
            alert("WI.Y", "MOZ002"),
            alert("WI.Y", "AKZ101"),  # outside the contiguous states
            alert("EW.W", "FLC086", eventid="7"),  # issued by county
        ]
    )
    rows, by_code, county = inputs.read_wind(text)
    assert [row.ugc for row in rows] == ["MOZ001", "MOZ002"]
    assert by_code == {"HW.W": 1, "WI.Y": 1}
    assert county == {"EW.W": 1}
    # The class history's reader drops the county row too: an Extreme Wind Warning makes no row.
    assert [row.code for row in read_season(text, 2024, inputs.WIND_CODES)] == ["HW.W", "WI.Y"]
    with pytest.raises(ArchiveCsvError, match="was not asked for"):
        inputs.read_wind(season_csv([alert("WS.W", "MOZ001")]))


# --- the record: one district-day per row --------------------------------------------------------

ZONES: dict[str, list[int]] = {
    "MOZ001": list(range(6)),  # a: HW.W on 6 of 10
    "MOZ002": [0],  # a: WW.Y on one of them
    "MOZ011": [10, 11, 12],  # b: WW.Y on 3 of 10
    "MOZ012": [13, 14, 15],  # b: HW.W alone on 3 of 10
    "MOZ021": list(range(20, 31)),  # c: HW.W alone on 11 of 20
    "MOZ031": list(range(40, 50)),  # d: HW.W on all 10
    "MOZ032": list(range(40, 45)),  # d: WW.Y on half: the district's class is advisory
    "MOZ041": [50, 51, 52, 53],  # e: WI.Y on 4 of 10
    "MOZ042": list(range(54, 60)),  # e: WI.Y issued after the snapshot
    "MOZ051": [60],  # f: HW.W on a charter school only
}
DISTRICTS = {"a": range(10), "b": range(10, 20), "c": range(20, 40), "d": range(40, 50)}
DISTRICTS |= {"e": range(50, 60), "f": range(60, 62)}
CLASS_ROWS = [alert("WW.Y", ugc) for ugc in ("MOZ002", "MOZ011", "MOZ032")]
WIND_ROWS = [
    alert("HW.W", ugc, eventid="2") for ugc in ("MOZ001", "MOZ012", "MOZ021", "MOZ031", "MOZ051")
] + [
    alert("WI.Y", "MOZ041", eventid="3"),
    alert("WI.Y", "MOZ042", eventid="4", utc_prodissue="2025-01-06 04:30"),  # 22:30 local
    alert("EW.W", "MOC095", eventid="5"),
]


def schools() -> pl.DataFrame:
    rows = [
        {
            "index": index,
            "id": f"s{index:03d}",
            "district_id": district,
            "kind": "public",
            "kind_flags": train.CHARTER_FLAG if index == 60 else 0,
            "state": "MO",
            "county_fips": "29095",
        }
        for district, indexes in DISTRICTS.items()
        for index in indexes
    ]
    return pl.DataFrame(rows).with_columns(pl.col("kind_flags").cast(pl.UInt8))


def reach(ugcs: list[str]) -> Reach:
    return Reach(
        members={f"{ugc}/a": np.array(ZONES[ugc], dtype=np.int64) for ugc in ugcs},
        extra={},
        key_of={(ugc, 1000.5): f"{ugc}/a" for ugc in ugcs},
    )


def places(tmp_path: Path, *, wind: bool) -> train.HistoryPlaces:
    classes = tmp_path / "classes.csv"
    classes.write_text(season_csv(CLASS_ROWS), encoding="utf-8")
    winds = tmp_path / "wind.csv"
    winds.write_text(season_csv(WIND_ROWS), encoding="utf-8")
    class_ugcs = ["MOZ002", "MOZ011", "MOZ032"]
    zone_of = {index: CHICAGO for indexes in DISTRICTS.values() for index in indexes}
    if not wind:
        return train.HistoryPlaces(reach(class_ugcs), zone_of, {2024: classes})
    return train.HistoryPlaces(reach(list(ZONES)), zone_of, {2024: classes}, {}, {2024: winds})


def record(tmp_path: Path) -> tuple[pl.DataFrame, dict[str, object], pl.DataFrame]:
    config = PredictConfig.load()
    frame = schools()
    found = train.history_classes(places(tmp_path, wind=False), frame, config)
    weather, _, _, _ = train.weather_history(places(tmp_path, wind=False), frame, config, found)
    wind, stats = train.wind_history(places(tmp_path, wind=True), frame, config, found, weather)
    return wind, stats, weather


def test_the_wind_record_has_its_columns_and_one_row_per_windy_district_day(
    tmp_path: Path,
) -> None:
    wind, stats, weather = record(tmp_path)
    assert wind.columns == list(train.WIND_COLUMNS)
    assert dict(wind.schema) == {
        "district": pl.String,
        "day": pl.Date,
        "hw_alone_share": pl.Float64,
        "wi_alone_share": pl.Float64,
        "strict": pl.Boolean,
        "wind_any": pl.Boolean,
        "wind_mark": pl.Boolean,
    }
    by = {row["district"]: row for row in wind.iter_rows(named=True)}
    # f's only windy school is a charter school, not eligible: f has no row.
    assert sorted(by) == ["a", "b", "c", "d", "e"]
    assert set(wind["day"].to_list()) == {MONDAY}
    assert wind["wind_any"].all()
    # The only district-day with a class is d's (advisory on half of its schools).
    assert weather.select("district", "weather").rows() == [("d", int(WeatherClass.ADVISORY))]
    seasons = stats["seasons"]
    assert isinstance(seasons, dict)
    assert seasons["2024"]["rows_by_code"] == {"HW.W": 5, "WI.Y": 2}  # the EW.W county row: none
    assert stats["district_days"] == 5
    assert stats["wind_mark"] == 2


def test_the_alone_shares_leave_out_schools_with_a_class_code(tmp_path: Path) -> None:
    by = {row["district"]: row for row in record(tmp_path)[0].iter_rows(named=True)}
    # a: HW.W on 6 of 10 schools, one of them under WW.Y: 5 of 10 alone.
    assert by["a"]["hw_alone_share"] == 0.5
    assert by["d"]["hw_alone_share"] == 0.5
    assert by["c"]["hw_alone_share"] == 0.55
    # e: WI.Y on 4 of 10 at the snapshot; the advisory issued at 22:30 does not count for Monday.
    assert by["e"]["wi_alone_share"] == 0.4
    assert by["e"]["hw_alone_share"] == 0.0
    assert by["a"]["wi_alone_share"] == 0.0


def test_strict_means_no_eligible_school_has_a_class_code(tmp_path: Path) -> None:
    by = {row["district"]: row for row in record(tmp_path)[0].iter_rows(named=True)}
    assert {name: row["strict"] for name, row in by.items()} == {
        "a": False,  # one school under WW.Y, though not a class
        "b": False,
        "c": True,
        "d": False,
        "e": True,
    }


def test_the_wind_mark_rule(tmp_path: Path) -> None:
    by = {row["district"]: row for row in record(tmp_path)[0].iter_rows(named=True)}
    # 50% HW.W alone with no class marks; 30% WW.Y plus 30% HW.W alone does not; 55% does;
    # 50% alone under a class that covers half does not; a Wind Advisory never marks.
    assert {name: row["wind_mark"] for name, row in by.items()} == {
        "a": True,
        "b": False,
        "c": True,
        "d": False,
        "e": False,
    }
    assert by["b"]["hw_alone_share"] == 0.3


def test_weather_is_byte_equal_with_and_without_the_wind_files(tmp_path: Path) -> None:
    config = PredictConfig.load()
    frame = schools()
    plain, plain_private, plain_stats, plain_charter = train.weather_history(
        places(tmp_path, wind=False), frame, config
    )
    windy, windy_private, windy_stats, windy_charter = train.weather_history(
        places(tmp_path, wind=True), frame, config
    )
    found = train.history_classes(places(tmp_path, wind=False), frame, config)
    given = train.weather_history(places(tmp_path, wind=False), frame, config, found)[0]

    def written(table: pl.DataFrame) -> bytes:
        out = io.BytesIO()
        table.write_parquet(out)
        return out.getvalue()

    assert written(plain) == written(windy) == written(given)
    assert written(plain_private) == written(windy_private)
    assert written(plain_charter) == written(windy_charter)
    assert plain_stats == windy_stats
    assert not plain.is_empty()


def test_the_school_winds_frame_is_empty_without_rows() -> None:
    found = school_day_winds([], reach([]), [CHICAGO], WINDOW)
    assert found.frame.is_empty()
    assert found.frame.columns == ["school", "day", "hw", "wi"]
    rows = read_season(season_csv([alert("HW.W", "MOZ999")]), 2024, inputs.WIND_CODES)
    unplaced = school_day_winds(rows, reach([]), [CHICAGO], WINDOW)
    assert unplaced.rows_unresolved == 1
    assert unplaced.frame.is_empty()


def test_the_school_winds_count_what_they_could_not_place() -> None:
    rows = read_season(
        season_csv(
            [
                alert("HW.W", "MOZ999"),
                alert("WI.Y", "MOZ999", eventid="2"),
                alert("HW.W", "MOZ001", eventid="3"),
            ]
        ),
        2024,
        inputs.WIND_CODES,
    )
    zones: list[str | None] = [CHICAGO, None, None, CHICAGO, None, CHICAGO]
    found = school_day_winds(rows, reach(["MOZ001"]), zones, WINDOW)
    assert found.rows_unresolved == 2
    assert found.unresolved_by_ugc == {"MOZ999": 2}
    # MOZ001 reaches schools 0-5; 1, 2 and 4 have no time zone, so no day is placed for them.
    assert found.schools_without_zone == 3
    assert sorted(set(found.frame["school"].to_list())) == [0, 3, 5]
    counts = train.wind_season_counts({"HW.W": 2, "WI.Y": 1}, found)
    assert counts["rows_unresolved_by_ugc"] == {"MOZ999": 2}
    assert counts["schools_without_zone"] == 3


# --- the run's order: the class outputs first, the wind record last, never stale ----------------


def parquet_bytes(table: pl.DataFrame) -> bytes:
    out = io.BytesIO()
    table.write_parquet(out)
    return out.getvalue()


def moved(tmp_path: Path) -> train.HistoryPlaces:
    """A wind placement whose book moves a class version: MOZ032 reaches all of d, not half."""
    windy = places(tmp_path, wind=True)
    members = dict(windy.reach.members) | {"MOZ032/a": np.arange(40, 50, dtype=np.int64)}
    return train.HistoryPlaces(
        Reach(members, {}, windy.reach.key_of),
        windy.zone_of_school,
        windy.files,
        {},
        windy.wind_files,
    )


def labels_run(
    tmp_path: Path, out: Path, wind: str, *, reuse: bool = False
) -> tuple[list[str], list[str]]:
    """``predict labels``' sequence on the fixture: the weather from the class placement, a
    stand-in labels step that reads only the weather, and the wind step ``wind`` (``none``,
    ``ok``, ``moved`` or ``fails``). Returns the steps in the order they ran, and the lines."""
    config = PredictConfig.load()
    frame = schools()
    steps: list[str] = []
    lines: list[str] = []

    def made() -> tuple[pl.DataFrame, train.SchoolClasses]:
        steps.append("weather")
        plain = places(tmp_path, wind=False)
        classes = train.history_classes(plain, frame, config)
        weather = train.weather_history(plain, frame, config, classes)[0]
        weather.write_parquet(out / "weather.parquet")
        return weather, classes

    def reused() -> tuple[pl.DataFrame, train.SchoolClasses]:
        steps.append("reuse")
        weather = pl.read_parquet(out / "weather.parquet")
        return weather, train.history_classes(places(tmp_path, wind=False), frame, config)

    def labels(found: tuple[pl.DataFrame, train.SchoolClasses]) -> None:
        steps.append("labels")
        found[0].with_columns(pl.lit("open").alias("outcome")).write_parquet(out / "labels.parquet")

    def winds(
        found: tuple[pl.DataFrame, train.SchoolClasses],
    ) -> tuple[pl.DataFrame, dict[str, object]]:
        steps.append("wind")
        if wind == "fails":
            raise ArchiveCsvError("a wind file could not be read")
        windy = moved(tmp_path) if wind == "moved" else places(tmp_path, wind=True)
        return train.wind_history(windy, frame, config, found[1], found[0])

    train.labels_sequence(
        out,
        reuse=reused if reuse else None,
        weather=made,
        labels=labels,
        wind=None if wind == "none" else winds,
        say=lines.append,
        warn=lambda line: lines.append(f"warn {line}"),
    )
    return steps, lines


def stale_record(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    pl.DataFrame({"district": ["old"]}).write_parquet(out / "weather-wind.parquet")
    (out / "weather-wind-stats.json").write_text('{"weather_sha256": "0"}', encoding="utf-8")


@pytest.mark.parametrize("wind", ["ok", "moved", "fails"])
def test_weather_and_labels_are_byte_equal_with_and_without_the_wind_step(
    tmp_path: Path, wind: str
) -> None:
    plain_out, windy_out = tmp_path / "plain", tmp_path / "windy"
    assert labels_run(tmp_path, plain_out, "none")[0] == ["weather", "labels"]
    steps, _ = labels_run(tmp_path, windy_out, wind)
    assert steps == ["weather", "labels", "wind"]
    for name in ("weather.parquet", "labels.parquet"):
        assert (plain_out / name).read_bytes() == (windy_out / name).read_bytes()
    assert not (plain_out / "weather-wind.parquet").exists()
    assert (windy_out / "weather-wind.parquet").exists() == (wind != "fails")


def test_a_wind_book_that_moves_a_class_changes_no_class(tmp_path: Path) -> None:
    config = PredictConfig.load()
    frame = schools()
    plain, windy = places(tmp_path, wind=False), moved(tmp_path)
    plain_classes = train.history_classes(plain, frame, config)
    # The moved book would change d's class: the run must not read it for the weather.
    assert parquet_bytes(train.history_classes(windy, frame, config).classes.frame) != (
        parquet_bytes(plain_classes.classes.frame)
    )
    out = tmp_path / "out"
    labels_run(tmp_path, out, "moved")
    assert pl.read_parquet(out / "weather.parquet").equals(
        train.weather_history(plain, frame, config, plain_classes)[0]
    )
    eligible = train.eligible_schools(frame)["index"].cast(pl.Int64).to_list()
    difference = train.placement_difference(plain, windy, eligible)
    assert difference["class_reach_differs"] == 5  # schools 45-49
    assert difference["class_versions_differ"] == 1
    assert difference["zone_differs"] == 0
    assert difference["schools_differ"] == 5
    same = train.placement_difference(plain, places(tmp_path, wind=True), eligible)
    assert same["schools_differ"] == same["class_versions_differ"] == 0


def test_a_failed_wind_step_leaves_no_old_wind_record(tmp_path: Path) -> None:
    out = tmp_path / "out"
    stale_record(out)
    steps, lines = labels_run(tmp_path, out, "fails")
    assert steps == ["weather", "labels", "wind"]
    assert not (out / "weather-wind.parquet").exists()
    assert not (out / "weather-wind-stats.json").exists()
    assert lines[-1].startswith("warn wind: not recorded (ArchiveCsvError")
    assert (out / "labels.parquet").exists()


def test_a_no_wind_run_removes_the_old_wind_record(tmp_path: Path) -> None:
    out = tmp_path / "out"
    stale_record(out)
    labels_run(tmp_path, out, "none")
    assert not (out / "weather-wind.parquet").exists()
    assert not (out / "weather-wind-stats.json").exists()


def test_the_wind_record_names_the_weather_it_was_built_from(tmp_path: Path) -> None:
    out = tmp_path / "out"
    labels_run(tmp_path, out, "ok")
    stats = json.loads((out / "weather-wind-stats.json").read_text(encoding="utf-8"))
    assert (
        stats["weather_sha256"]
        == hashlib.sha256((out / "weather.parquet").read_bytes()).hexdigest()
    )
    assert stats["district_days"] == pl.read_parquet(out / "weather-wind.parquet").height


def test_reuse_keeps_the_wind_record_only_when_built_from_this_weather(tmp_path: Path) -> None:
    out = tmp_path / "out"
    labels_run(tmp_path, out, "ok")
    kept = (out / "weather-wind.parquet").read_bytes()
    steps, lines = labels_run(tmp_path, out, "ok", reuse=True)
    assert steps == ["reuse", "labels"]  # a reuse run builds no wind record
    assert lines[0].startswith("wind: kept weather-wind.parquet")
    assert (out / "weather-wind.parquet").read_bytes() == kept
    # A new weather.parquet (another run's) beside the old record: it is removed, not kept.
    pl.read_parquet(out / "weather.parquet").head(0).write_parquet(out / "weather.parquet")
    lines = labels_run(tmp_path, out, "ok", reuse=True)[1]
    assert (
        lines[0] == "wind: removed weather-wind.parquet: it was built from another weather.parquet"
    )
    assert not (out / "weather-wind.parquet").exists()
    assert not (out / "weather-wind-stats.json").exists()
    assert (
        labels_run(tmp_path, out, "ok", reuse=True)[1][0] == "wind: no weather-wind.parquet to keep"
    )


@pytest.mark.parametrize("stats", [None, "{}", "not json"])
def test_reuse_removes_a_wind_record_that_names_no_weather(
    tmp_path: Path, stats: str | None
) -> None:
    out = tmp_path / "out"
    labels_run(tmp_path, out, "ok")
    if stats is None:
        (out / "weather-wind-stats.json").unlink()
    else:
        (out / "weather-wind-stats.json").write_text(stats, encoding="utf-8")
    line = labels_run(tmp_path, out, "ok", reuse=True)[1][0]
    assert (
        line == "wind: removed weather-wind.parquet: it names no weather.parquet it was built from"
    )
    assert not (out / "weather-wind.parquet").exists()
    assert not (out / "weather-wind-stats.json").exists()

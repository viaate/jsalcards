"""The wind record beside the classes (SCHOOLS-WIND W1): fetched, read and written, never
counted."""

import csv
import io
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

"""One state's alert-class history from public data (snowlight.predict.state_history).

SYNTHETIC: every district, school, zone outline and alert here is made up; the zones are boxes.
Two weather offices share the state. Office EAX has MOZ001 and MOZ003, office LSX has MOZ002,
whose outline reached further west in 2018-19 than it does now.
"""

import csv
import io
import json
import struct
import zipfile
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import httpx
import numpy as np
import polars as pl
import pytest
import shapely

from snowlight.cli import main
from snowlight.directory.points import NO_DISTRICT, decode, encode
from snowlight.predict import state_history, train
from snowlight.predict.calendar import season_of
from snowlight.predict.config import PIPELINE_ROOT, PredictConfig
from snowlight.predict.serve import DeployedDirectory
from snowlight.predict.situations import WeatherClass
from snowlight.predict.state_history import (
    Pace,
    StateHistoryError,
    fips_of,
    may_hold,
    offices,
    state_schools,
)
from snowlight.schemas.directory import DirectoryStamp
from snowlight.sources.nws import http as nws_http
from snowlight.sources.nws.http import HttpCache
from snowlight.weights import archive, zonepolys, zones
from snowlight.weights.cache import WeightsCache
from snowlight.weights.zonepolys import ZONE_RELEASES, RequestKey, ZoneSet, ZoneShape

CONFIG = PredictConfig.load()
OLD, NEW = 2018, 2024
SEASONS = (OLD, NEW)

# --- the made-up state ---------------------------------------------------------------------------

A, B, C, D = "2900001", "2900002", "2900003", "2900004"  # C is a charter LEA
KANSAS = "2000005"
DISTRICTS = (KANSAS, A, B, C, D)
SCHOOLS: tuple[tuple[float, float, int | None, int], ...] = (
    (-94.55, 39.10, 1, 0),  # A, in MOZ001
    (-94.45, 39.10, 1, 0),  # A, in MOZ001 today and in MOZ002 as it was in 2018-19
    (-94.30, 39.10, 2, 0),  # B, in MOZ002
    (-94.25, 39.10, 3, 2),  # C's one school, a charter, in MOZ002
    (-94.30, 39.30, 4, 0),  # D, in MOZ003
    (-94.70, 39.10, 0, 0),  # Kansas, in KSZ104
    (-94.30, 39.11, None, 1),  # a private school in MOZ002
)
BOXES = {
    "KSZ104": shapely.box(-94.8, 39.0, -94.6, 39.2),
    "MOZ001": shapely.box(-94.6, 39.0, -94.4, 39.2),
    "MOZ002": shapely.box(-94.4, 39.0, -94.2, 39.2),
    "MOZ003": shapely.box(-94.6, 39.2, -94.2, 39.4),
    "UTZ105": shapely.box(-112.0, 40.6, -111.8, 40.8),
}
MOZ002_IN_2018 = shapely.box(-94.5, 39.0, -94.2, 39.2)
AREA = {ugc: zonepolys.equal_area_km2(box) for ugc, box in BOXES.items()}
AREA_IN_2018 = zonepolys.equal_area_km2(MOZ002_IN_2018)

COLUMNS = (
    "wfo", "utc_issue", "utc_expire", "utc_prodissue", "utc_init_expire", "phenomena", "gtype",
    "significance", "eventid", "status", "ugc", "area2d", "utc_updated", "hvtec_nwsli",
    "hvtec_severity", "hvtec_cause", "hvtec_record", "is_emergency", "utc_polygon_begin",
    "utc_polygon_end", "windtag", "hailtag", "tornadotag", "damagetag", "product_id", "fcster",
    "vtec_year",
)  # fmt: skip


def alert(  # noqa: PLR0913 - one row's fields
    code: str,
    ugc: str,
    day: date,
    *,
    wfo: str = "EAX",
    issued: str = "15:00",
    ended: datetime | None = None,
    status: str = "EXP",
    event: int = 1,
    area: float | None = None,
) -> dict[str, str]:
    """An alert row from midnight to noon of ``day``, local time, issued the day before."""
    phenomena, significance = code.split(".")
    begin = datetime(day.year, day.month, day.day, 6, tzinfo=UTC)
    end = begin + timedelta(hours=12)
    return {
        "wfo": wfo,
        "utc_issue": f"{begin:%Y-%m-%d %H:%M}",
        "utc_expire": f"{ended or end:%Y-%m-%d %H:%M}",
        "utc_prodissue": f"{day - timedelta(days=1)} {issued}",
        "utc_init_expire": f"{end:%Y%m%d%H%M}",
        "utc_updated": f"{day - timedelta(days=1)} {issued}",
        "phenomena": phenomena,
        "significance": significance,
        "gtype": "C",
        "eventid": str(event),
        "status": status,
        "ugc": ugc,
        "area2d": repr(AREA[ugc] if area is None else area),
        "is_emergency": "False",
        "product_id": f"{day:%Y%m%d}0000-K{wfo}-WWUS43-WSW{wfo}",
        "vtec_year": str(day.year),
    }


REDRAWN = date(2019, 1, 9)
SAME_ZONE = date(2025, 1, 8)
CALLED_OFF = date(2025, 1, 15)
CALLED_OFF_LATE = date(2025, 1, 22)
UPGRADED = date(2025, 1, 28)
BY_HEIGHT = date(2025, 2, 4)
SATURDAY = date(2025, 1, 11)
ROWS: dict[int, list[dict[str, str]]] = {
    OLD: [alert("WW.Y", "MOZ002", REDRAWN, wfo="LSX", area=AREA_IN_2018)],
    NEW: [
        alert("WW.Y", "MOZ002", SAME_ZONE, wfo="LSX"),
        alert("WW.Y", "KSZ104", SAME_ZONE, event=2),
        # Called off at 5 PM the evening before, ahead of the 9 PM snapshot.
        alert(
            "WS.W",
            "MOZ001",
            CALLED_OFF,
            ended=datetime(2025, 1, 14, 23, tzinfo=UTC),
            status="CAN",
            event=3,
        ),
        # Called off at 11 PM, after it.
        alert(
            "WS.W",
            "MOZ001",
            CALLED_OFF_LATE,
            ended=datetime(2025, 1, 22, 5, tzinfo=UTC),
            status="CAN",
            event=4,
        ),
        # An advisory upgraded to a warning at 4 PM.
        alert(
            "WW.Y",
            "MOZ003",
            UPGRADED,
            ended=datetime(2025, 1, 27, 22, tzinfo=UTC),
            status="UPG",
            event=5,
        ),
        alert("WS.W", "MOZ003", UPGRADED, issued="22:00", event=6),
        # Issued "above 1000 feet": the archive has no such words, so the whole zone counts.
        alert("WW.Y", "MOZ003", BY_HEIGHT, event=7),
        alert("WS.W", "MOZ002", SATURDAY, wfo="LSX", event=8),
    ],
}
ELSEWHERE = alert("WS.W", "UTZ105", SAME_ZONE, wfo="SLC")
"""A row of an office with no zone in the state: only the nation's file has it."""

ADVISORY, WARNING = int(WeatherClass.ADVISORY), int(WeatherClass.SNOW_WARNING)
EXPECTED = [
    (A, REDRAWN, ADVISORY),  # one of its two schools was in the zone as it then was: half
    (A, CALLED_OFF_LATE, WARNING),
    (B, REDRAWN, ADVISORY),
    (B, SAME_ZONE, ADVISORY),
    (D, UPGRADED, WARNING),
    (D, BY_HEIGHT, ADVISORY),
]
EXPECTED_CHARTER = [(C, REDRAWN, ADVISORY), (C, SAME_ZONE, ADVISORY)]
EXPECTED_OFF = [(B, SATURDAY, WARNING)]
EXPECTED_LEFT = [
    (A, CALLED_OFF),
    (D, UPGRADED),  # its advisory; the warning that took its place is the day's class
]


def season_csv(rows: list[dict[str, str]]) -> bytes:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=COLUMNS, restval="")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue().encode()


def outline_zip(ugc: str, area: float, box: shapely.Polygon) -> bytes:
    """A one-record answer of IEM's archive: a zone's outline with its code and size."""
    ring = np.array(shapely.normalize(box).exterior.coords)
    if shapely.LinearRing(ring).is_ccw:
        ring = ring[::-1]
    content = (
        struct.pack("<i4d", 5, *box.bounds)
        + struct.pack("<iii", 1, len(ring), 0)
        + ring.astype("<f8").tobytes()
    )
    record = struct.pack(">ii", 1, len(content) // 2) + content
    header = bytearray(100)
    struct.pack_into(">i", header, 0, 9994)
    struct.pack_into(">i", header, 24, (100 + len(record)) // 2)
    struct.pack_into("<ii", header, 28, 1000, 5)
    fields = (("GTYPE", b"C", b"C"), ("NWS_UGC", b"C", ugc.encode()))
    values = [*fields, ("AREA_KM2", b"N", f"{area:24.12f}".encode())]
    descriptors = b""
    for name, kind, value in values:
        one = bytearray(32)
        one[: len(name)] = name.encode()
        one[11:12] = kind
        one[16] = len(value)
        descriptors += bytes(one)
    body = b" " + b"".join(value for _, _, value in values)
    top = bytearray(32)
    top[0] = 3
    struct.pack_into("<IHH", top, 4, 1, 32 + len(descriptors) + 1, len(body))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as members:
        members.writestr("zones.shp", bytes(header) + record)
        members.writestr("zones.dbf", bytes(top) + descriptors + b"\x0d" + body)
    return out.getvalue()


RELEASE_ROWS = b"""\
MO|001|EAX|West|MO001|Jackson|29095|C||39.1|-94.5
MO|002|LSX|East|MO002|Jackson|29095|C||39.1|-94.3
MO|003|EAX|North|MO003|Clay|29047|C||39.3|-94.4
KS|104|EAX|Wyandotte|KS104|Wyandotte|20209|C||39.1|-94.7
UT|105|SLC|Salt Lake|UT105|Salt Lake|49035|M||40.7|-111.9
"""
OLD_OUTLINE = RequestKey("LSX", "WW.Y", datetime(2019, 1, 9, 6, tzinfo=UTC), 2019).url


class Server:
    """Answers the made-up files at their real addresses and keeps what was asked."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {
            zones.release_url(name): RELEASE_ROWS for name in zones.RELEASES
        }
        self.files[OLD_OUTLINE] = outline_zip("MOZ002", AREA_IN_2018, MOZ002_IN_2018)
        for year in range(CONFIG.labels.first_season, season_of(date.today())):
            rows = ROWS.get(year, [])
            self.files[archive.year_url(year, offices=("EAX", "LSX"))] = season_csv(rows)
            nation = [*rows, ELSEWHERE] if year == NEW else rows
            self.files[archive.year_url(year)] = season_csv(nation)
        self.asked: list[str] = []

    def answer(self, request: httpx.Request) -> httpx.Response:
        self.asked.append(str(request.url))
        body = self.files.get(str(request.url))
        return httpx.Response(404) if body is None else httpx.Response(200, content=body)

    def client(self) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(self.answer))

    def cache(self, root: Path) -> WeightsCache:
        http = HttpCache(self.client(), attempts=1, sleep=lambda _: None)
        return WeightsCache(http, root, siblings=())


def zone_sets(_cache: WeightsCache) -> list[ZoneSet]:
    shapes = {
        ugc: ZoneShape(ugc, box, AREA[ugc], ("M" if ugc[:2] == "UT" else "C",))
        for ugc, box in BOXES.items()
    }
    return [ZoneSet(ZONE_RELEASES[0], shapes, len(shapes))]


def counties(_cache: WeightsCache) -> zones.CountyList:
    chicago = ("America/Chicago",)
    found = (
        zones.County("20209", "KS", "Wyandotte", chicago, BOXES["KSZ104"]),
        zones.County("29047", "MO", "Clay", chicago, BOXES["MOZ003"]),
        zones.County("29095", "MO", "Jackson", chicago, shapely.box(-94.6, 39.0, -94.2, 39.2)),
        zones.County("49035", "UT", "Salt Lake", ("America/Denver",), BOXES["UTZ105"]),
    )
    fips = {"KS": "20", "MO": "29", "UT": "49"}
    return zones.CountyList({county.fips: county for county in found}, fips, len(found))


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> Server:
    monkeypatch.setattr(zonepolys, "load_zone_sets", zone_sets)
    monkeypatch.setattr(zones, "load_counties", counties)
    return Server()


def points_bytes() -> bytes:
    return encode(
        [round(lon * 1e6) for lon, _, _, _ in SCHOOLS],
        [round(lat * 1e6) for _, lat, _, _ in SCHOOLS],
        [NO_DISTRICT if district is None else district for _, _, district, _ in SCHOOLS],
        [kind for _, _, _, kind in SCHOOLS],
        len(DISTRICTS),
    )


SCHOOL_IDS = tuple(f"{i:012d}" for i in range(len(SCHOOLS)))


def directory() -> DeployedDirectory:
    stamp = DirectoryStamp(
        generated_on=date(2026, 10, 14), schools=len(SCHOOLS), districts=len(DISTRICTS)
    )
    return DeployedDirectory(stamp, DISTRICTS, decode(points_bytes()), school_ids=SCHOOL_IDS)


def built(server: Server, root: Path) -> state_history.StateHistory:
    cache = server.cache(root)
    schools = state_schools(directory(), "MO")
    return state_history.build(cache, schools, CONFIG, SEASONS, offices(cache, "MO"))


# --- the history ---------------------------------------------------------------------------------


def test_the_history_of_a_state_worked_out_by_hand(server: Server, tmp_path: Path) -> None:
    found = built(server, tmp_path)
    assert found.weather.rows() == EXPECTED
    assert found.charter.rows() == EXPECTED_CHARTER
    assert found.weather.schema == {"district": pl.String, "day": pl.Date, "weather": pl.Int8}
    assert found.off.rows() == EXPECTED_OFF
    assert found.off.schema == found.weather.schema
    assert found.left.rows() == EXPECTED_LEFT
    assert found.left.schema == {"district": pl.String, "day": pl.Date}
    assert found.offices == ("EAX", "LSX")
    assert (found.rows, found.rows_unresolved, found.today) == (9, 0, ())
    assert found.stats["zone_versions"] == {"iem": 1, "z_18mr25": 4}
    assert found.stats["outline_requests"] == 1
    assert (found.stats["districts"], found.stats["charter_leas"]) == (3, 1)
    assert (found.stats["schools"], found.stats["schools_not_placed"]) == (5, 0)


def test_it_asks_for_the_state_s_offices_and_never_for_the_nation(
    server: Server, tmp_path: Path
) -> None:
    built(server, tmp_path)
    asked = [parse_qs(urlsplit(url).query) for url in server.asked if "watchwarn.py" in url]
    assert len(asked) == len(SEASONS) + 1  # a file a school year and the old outline
    assert all(query["location_group"] == ["wfo"] for query in asked)
    assert sorted(query["wfo"][0] for query in asked) == ["EAX,LSX", "EAX,LSX", "LSX"]
    before = len(server.asked)
    built(server, tmp_path)
    assert not [url for url in server.asked[before:] if "watchwarn.py" in url]  # all cached


def test_it_is_what_the_labels_run_makes_of_the_nation_s_files(
    server: Server, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The labels run's own path, with the nation's files and every school, cut to the state."""
    monkeypatch.setattr(nws_http, "make_client", server.client)
    everyone = pl.concat([state_schools(directory(), state) for state in ("KS", "MO")])
    paths = train.TrainPaths(weights_cache=tmp_path / "nation")
    places = train.history_places(paths, everyone, SEASONS)
    weather, _, _, charter = train.weather_history(places, everyone, CONFIG)
    assert archive.year_url(NEW) in server.asked
    assert (KANSAS, SAME_ZONE, ADVISORY) in weather.rows()

    found = built(server, tmp_path / "state")
    ours = pl.col("district").str.starts_with("29")
    assert found.weather.equals(weather.filter(ours))
    assert found.charter.equals(charter.filter(ours))


def test_a_zone_with_no_outline_of_its_time_takes_today_s(server: Server, tmp_path: Path) -> None:
    server.files[OLD_OUTLINE] = outline_zip("MOZ002", 5.0, MOZ002_IN_2018)
    api = state_history.ZONE_API + "MOZ002"
    server.files[api] = json.dumps(
        {"geometry": json.loads(shapely.to_geojson(BOXES["MOZ002"]))}
    ).encode()
    found = built(server, tmp_path)
    assert found.today == (f"MOZ002/{AREA_IN_2018:.4f}",)
    assert found.stats["zone_versions"] == {"today": 1, "z_18mr25": 4}
    assert found.rows_unresolved == 0
    assert found.weather.rows() == EXPECTED[1:]  # A's school is not in the zone of today


@pytest.mark.parametrize(
    ("body", "match"),
    [
        (b"not json", "does not read"),
        (b"{}", "does not read"),
        (b'{"geometry": {"type": "Point", "coordinates": [-94.3, 39.1]}}', "no outline today"),
    ],
)
def test_an_answer_with_no_outline_stops_the_build(
    server: Server, tmp_path: Path, body: bytes, match: str
) -> None:
    server.files[state_history.ZONE_API + "MOZ002"] = body
    with pytest.raises(zonepolys.ZonePolygonError, match=match):
        state_history.today_outline(server.cache(tmp_path), "MOZ002")


# --- the schools and the offices -----------------------------------------------------------------


def test_the_schools_are_those_of_the_state_s_districts() -> None:
    found = state_schools(directory(), "MO")
    assert found["index"].to_list() == [0, 1, 2, 3, 4]
    assert found["district_id"].to_list() == [A, A, B, C, D]
    assert found["id"].to_list() == list(SCHOOL_IDS[:5])
    assert set(found["kind"]) == {"public"}
    assert found["county_fips"].null_count() == found.height
    with pytest.raises(StateHistoryError, match="no school of a district of UT"):
        state_schools(directory(), "UT")
    with pytest.raises(StateHistoryError, match="not one of the contiguous states"):
        state_schools(directory(), "ZZ")
    stamp = directory().stamp
    unread = DeployedDirectory(stamp, DISTRICTS, directory().points)
    with pytest.raises(StateHistoryError, match="were not read"):
        state_schools(unread, "MO")
    assert fips_of("MO") == "29"


def test_the_offices_are_those_with_a_zone_of_the_state_in_any_release(
    server: Server, tmp_path: Path
) -> None:
    first = zones.RELEASES[0]
    server.files[zones.release_url(first)] = (
        RELEASE_ROWS + b"MO|002|SGF|East|MO002|Jackson|29095|C||39.1|-94.3\n"
        b"FL|072|MFL|Metro|FL072|Broward|12011|E||26.1|-80.2\n"
    )
    cache = server.cache(tmp_path)
    assert offices(cache, "MO") == ["EAX", "LSX", "SGF"]
    assert offices(cache, "KS") == ["EAX"]
    assert offices(cache, "FL") == ["MFL", "NHC"]
    with pytest.raises(StateHistoryError, match="no zone-county release"):
        offices(cache, "ME")


def test_the_offices_file_is_kept_apart_from_the_nation_s(tmp_path: Path) -> None:
    nation, ours = archive.year_path(tmp_path, NEW), archive.year_path(tmp_path, NEW, ("B", "A"))
    assert nation == tmp_path / "mesonet.agron.iastate.edu" / "watchwarn-csv" / "2024-2025.csv"
    assert ours.parts[-3:] == ("watchwarn-offices-csv", "A-B", "2024-2025.csv")
    whole = parse_qs(urlsplit(archive.year_url(NEW)).query)
    part = parse_qs(urlsplit(archive.year_url(NEW, offices=("B", "A", "B"))).query)
    assert whole.pop("location_group") == ["states"]
    assert whole.pop("states")
    assert part.pop("location_group") == ["wfo"]
    assert part.pop("wfo") == ["A,B"]
    assert part == whole


def test_no_two_requests_start_within_a_second() -> None:
    now = [100.0]
    slept: list[float] = []

    def sleep(seconds: float) -> None:
        slept.append(seconds)
        now[0] += seconds

    pace = Pace(clock=lambda: now[0], sleep=sleep)
    request = httpx.Request("GET", "https://example.org/")
    pace(request)
    now[0] += 0.25
    pace(request)
    now[0] += 3
    pace(request)
    assert slept == [0.75]


# --- the command ---------------------------------------------------------------------------------


@pytest.fixture
def site(tmp_path: Path) -> Path:
    folder = tmp_path / "site"
    folder.mkdir()
    (folder / "points.bin").write_bytes(points_bytes())
    meta = {
        "schema_version": 1,
        "generated_on": "2026-10-14",
        "count": len(SCHOOLS),
        "ids": list(SCHOOL_IDS),
        "names": [f"School {i}" for i in range(len(SCHOOLS))],
        "districts": {"ids": list(DISTRICTS), "names": [f"District {i}" for i in range(5)]},
        "school_years": {"private": "2023-2024", "public": "2024-2025"},
    }
    text = json.dumps(meta, sort_keys=True, separators=(",", ":"))
    (folder / "meta.json").write_text(text, encoding="utf-8")
    return folder


def test_the_command_writes_the_history_and_prints_counts_only(
    server: Server,
    site: Path,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    slept: list[float] = []
    monkeypatch.setattr(state_history, "make_client", server.client)
    monkeypatch.setattr(state_history, "Pace", lambda: Pace(clock=lambda: 0.0, sleep=slept.append))
    out = tmp_path / "out"
    args = ["--state", "mo", "--out", str(out), "--site-data", str(site)]
    cache = ["--weights-cache", str(tmp_path / "cache")]
    assert main(["predict", "state-history", *args, *cache]) == 0
    assert len(slept) == len(server.asked) - 1  # every request but the first waited its turn
    said = capsys.readouterr().out
    assert "MO: offices EAX, LSX; 3 districts and 1 charter LEAs; 9 alert rows" in said
    assert "    2018-19: advisory 2\n" in said
    assert "    2024-25: advisory 2, snow_warning 2\n" in said
    assert not [leaid for leaid in DISTRICTS if leaid in said]

    assert sorted(path.name for path in out.iterdir()) == sorted(state_history.FILES)
    weather = pl.read_parquet(out / "weather.parquet")
    assert weather.rows() == EXPECTED
    assert pl.read_parquet(out / "weather-off.parquet").rows() == EXPECTED_OFF
    assert pl.read_parquet(out / "weather-left.parquet").rows() == EXPECTED_LEFT
    assert "  days off with a class: 1; weather-off.parquet SHA-256 " in said
    assert "  school days an alert left before the snapshot: 2; weather-left.parquet" in said
    kept = json.loads((out / "history.json").read_text(encoding="utf-8"))
    parquet = [name for name in state_history.FILES if name.endswith(".parquet")]
    assert len(parquet) == 4
    assert kept["sha256"] == {name: train.file_sha256(out / name) for name in parquet}
    assert kept["sha256"]["weather.parquet"] in said
    assert (kept["state"], kept["offices"]) == ("MO", ["EAX", "LSX"])
    assert kept["directory"]["generated_on"] == "2026-10-14"
    assert not [leaid for leaid in DISTRICTS if leaid in json.dumps(kept)]


def test_an_alert_made_longer_counts_and_the_signed_test_s_reading_leaves_it_out(
    server: Server, site: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The advisory of a Wednesday, midnight to noon, made longer to noon on Friday.
    friday_noon = datetime(2025, 1, 10, 18, tzinfo=UTC)
    longer = [alert("WW.Y", "MOZ002", SAME_ZONE, wfo="LSX", ended=friday_noon)]
    server.files[archive.year_url(NEW, offices=("EAX", "LSX"))] = season_csv(longer)
    monkeypatch.setattr(state_history, "make_client", server.client)
    monkeypatch.setattr(state_history, "Pace", lambda: Pace(gap=0.0))
    shared = ["--site-data", str(site), "--weights-cache", str(tmp_path / "cache")]
    days: dict[bool, list[date]] = {}
    for first_ends in (False, True):
        out = tmp_path / f"out-{first_ends}"
        args = ["--state", "MO", "--out", str(out), *shared]
        flag = ["--first-ends"] if first_ends else []
        assert main(["predict", "state-history", *args, *flag]) == 0
        weather = pl.read_parquet(out / "weather.parquet")
        mine = weather.filter((pl.col("district") == B) & (pl.col("day") > date(2025, 1, 1)))
        days[first_ends] = mine["day"].to_list()
        kept = json.loads((out / "history.json").read_text(encoding="utf-8"))
        assert kept["first_ends"] is first_ends
    assert days == {
        False: [SAME_ZONE, date(2025, 1, 9), date(2025, 1, 10)],
        True: [SAME_ZONE],
    }


def test_the_command_says_why_it_cannot(
    server: Server,
    site: Path,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(state_history, "make_client", server.client)
    monkeypatch.setattr(state_history, "Pace", lambda: Pace(gap=0.0))
    server.files.clear()
    shared = ["--site-data", str(site), "--weights-cache", str(tmp_path / "cache")]
    out = tmp_path / "out"
    assert main(["predict", "state-history", "--state", "MO", "--out", str(out), *shared]) == 1
    assert "NotFoundError" in capsys.readouterr().err
    assert not out.exists()
    inside = PIPELINE_ROOT / "data"
    assert main(["predict", "state-history", "--state", "MO", "--out", str(inside), *shared]) == 1
    assert "never committed" in capsys.readouterr().err


def test_a_history_goes_outside_the_repository_or_under_out_internal(tmp_path: Path) -> None:
    assert may_hold(tmp_path)
    assert may_hold(train.INTERNAL / "history" / "MO")
    assert not may_hold(PIPELINE_ROOT / "data" / "MO")
    assert not may_hold(PIPELINE_ROOT.parent / "docs")

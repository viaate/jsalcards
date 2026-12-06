"""The airports table: its builder on made-up inputs, and the committed table itself."""

import json
from dataclasses import replace
from datetime import date
from pathlib import Path
from zoneinfo import ZoneInfo

import polars as pl

from snowlight.flights import airports, zones

HEADER = (
    "id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,"
    "iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code,"
    "home_link,wikipedia_link,keywords"
)
ROWS = (
    "1,KAAA,large_airport,Synthetic Field One,39.1,-94.1,1000,NA,US,US-MO,Synthetic City,"
    "yes,KAAA,AAA,KAAA,AAA,,,",
    "2,KNEW,large_airport,Synthetic Field Renamed,26.6,-80.1,19,NA,US,US-FL,Synthetic Beach,"
    "yes,KNEW,NEW,KNEW,NEW,,,",
    "3,XX-1,small_airport,Elsewhere Strip,1.0,1.0,1,AF,XX,XX-1,Far,no,,AAA,,,,,",
)
OURAIRPORTS = "\n".join((HEADER, *ROWS)) + "\n"


def _stations(tmp_path: Path) -> list[Path]:
    features = [
        {
            "id": "AAA",
            "properties": {
                "sname": "SYNTHETIC ONE",
                "tzname": "America/Chicago",
                "wfo": "XXX",
                "ugc_zone": "MOZ001",
                "ugc_county": "MOC001",
            },
            "geometry": {"coordinates": [-94.0, 39.0]},
        },
        {
            "id": "NEW",
            "properties": {
                "sname": "SYNTHETIC NEW",
                "tzname": "America/New_York",
                "wfo": None,
                "ugc_zone": None,
                "ugc_county": None,
            },
            "geometry": {"coordinates": [-80.0, 26.0]},
        },
        {
            "id": "PZZZ",
            "properties": {"sname": "SYNTHETIC FAR", "tzname": "Pacific/Guam"},
            "geometry": {"coordinates": [144.0, 13.0]},
        },
    ]
    path = tmp_path / "XX_ASOS.geojson"
    path.write_text(json.dumps({"features": features}))
    return [path]


def test_the_builder_joins_flights_names_and_stations(tmp_path: Path) -> None:
    named_path = tmp_path / "airports.csv"
    named_path.write_text(OURAIRPORTS)
    named = airports.read_ourairports(named_path)
    stations = airports.read_stations(_stations(tmp_path))
    day = [date(2026, 9, 1), date(2026, 9, 2)]
    dep = pl.DataFrame(
        {
            "apt": ["AAA", "AAA", "OLD", "ZZZ", "PZZ"],
            "day": day + day + day[:1],
            "n": [100, 100, 40, 5, 5],
        }
    )
    places = pl.DataFrame(
        {
            "apt": ["AAA", "OLD", "ZZZ", "PZZ"],
            "city": ["Synthetic City, MO", "Synthetic Beach, FL", "Nowhere, ZZ", "Far, GU"],
            "state": ["MO", "FL", "ZZ", "GU"],
            "n": [1, 1, 1, 1],
        }
    )
    original = dict(airports.RENAMED)
    airports.RENAMED.clear()
    airports.RENAMED["OLD"] = "NEW"
    try:
        built, left = airports.build(dep, places, named, stations, frozenset({"KAAA", "KOLD"}))
    finally:
        airports.RENAMED.clear()
        airports.RENAMED.update(original)
    codes = [a.code for a in built]
    assert codes == ["AAA", "NEW"]
    assert sorted(left) == ["PZZ: no weather station", "ZZZ: no weather station"]
    aaa, new = built
    assert (aaa.name, aaa.city, aaa.tz, aaa.zone, aaa.per_day) == (
        "Synthetic Field One",
        "Synthetic City",
        "America/Chicago",
        "MOZ001",
        100.0,
    )
    assert new.icao == "KOLD"  # the bulletin still uses the old code
    assert new.wfo == ""
    path = tmp_path / "out.json"
    airports.dump(built, path)
    assert airports.load(path) == tuple(built)


def test_the_builder_names_each_pacific_territory_bts_writes_as_tt(tmp_path: Path) -> None:
    # Two made-up fields, one on Guam and one on American Samoa, that BTS places alike in "TT".
    named_path = tmp_path / "airports.csv"
    named_path.write_text(
        "\n".join(
            (
                HEADER,
                "1,PGGG,medium_airport,Synthetic Field Guam,13.4,144.8,300,OC,GU,GU-U-A,"
                "Synthetic Town,yes,PGGG,GGG,PGGG,,,,",
                "2,NSSS,medium_airport,Synthetic Field Samoa,-14.3,-170.7,30,OC,AS,AS-U-A,"
                "Synthetic Bay,yes,NSSS,SSS,NSSS,,,,",
            )
        )
        + "\n"
    )
    named = airports.read_ourairports(named_path)
    stations = {
        "PGGG": {"tzname": "Pacific/Guam", "lat": 13.4, "lon": 144.8},
        "NSSS": {"tzname": "Pacific/Pago_Pago", "lat": -14.3, "lon": -170.7},
        "TTT": {"tzname": "Pacific/Guam", "lat": 15.1, "lon": 145.7},
    }
    day = [date(2026, 9, 1)]
    dep = pl.DataFrame({"apt": ["GGG", "SSS", "TTT"], "day": day * 3, "n": [30, 20, 10]})
    places = pl.DataFrame(
        {
            "apt": ["GGG", "SSS", "TTT"],
            "city": ["Synthetic Town, TT", "Synthetic Bay, TT", "Nowhere, TT"],
            "state": ["TT", "TT", "TT"],
            "n": [1, 1, 1],
        }
    )
    built, left = airports.build(dep, places, named, stations)
    assert left == []
    # Each by its own territory; one OurAirports does not list keeps BTS's word, as it cannot tell.
    assert [(a.code, a.city, a.state) for a in built] == [
        ("GGG", "Synthetic Town", "GU"),
        ("SSS", "Synthetic Bay", "AS"),
        ("TTT", "Nowhere", "TT"),
    ]
    assert airports.state_of("TT", "MP") == "MP"
    assert airports.state_of("TT", "US") == "TT"
    assert airports.state_of("HI", "US") == "HI"
    assert airports.state_of("PR", "PR") == "PR"


def test_the_committed_table() -> None:
    table = airports.load()
    codes = [a.code for a in table]
    assert len(codes) == len(set(codes)) >= 300
    assert all(len(a.icao) == 4 and len(a.code) == 3 for a in table)
    for a in table:
        ZoneInfo(a.tz)
        assert -180 <= a.lon <= 180
        assert -90 <= a.lat <= 90
    assert "PBI" not in codes
    assert "DJT" in codes
    # Guam and American Samoa by their own codes, never BTS's "TT" for both.
    by_code = {a.code: a for a in table}
    assert (by_code["GUM"].state, by_code["PPG"].state) == ("GU", "AS")
    assert all(len(a.state) == 2 and a.state != "TT" for a in table)
    assert [a.per_day for a in table] == sorted((a.per_day for a in table), reverse=True)


# The NWS's answers for Nome and Kotzebue (api.weather.gov, Dec 5 2026), cut to what is read.
def _zones(*found: tuple[str, str]) -> bytes:
    return json.dumps(
        {"features": [{"properties": {"id": zone, "type": kind}} for zone, kind in found]}
    ).encode()


def _point(county: str) -> bytes:
    return json.dumps(
        {
            "properties": {
                "forecastZone": "https://api.weather.gov/zones/forecast/PKZ809",
                "county": f"https://api.weather.gov/zones/county/{county}",
                "fireWeatherZone": "https://api.weather.gov/zones/fire/AKZ922",
            }
        }
    ).encode()


def _station(zone: str) -> bytes:
    return json.dumps(
        {
            "properties": {
                "forecast": f"https://api.weather.gov/zones/forecast/{zone}",
                "fireWeatherZone": "https://api.weather.gov/zones/fire/AKZ917",
            }
        }
    ).encode()


def test_the_nws_answers_are_read_as_public_zones_and_counties_only() -> None:
    assert zones.read_public_zones(_zones(("AKZ822", "public"), ("PKZ809", "coastal"))) == [
        "AKZ822"
    ]
    assert zones.read_public_zones(b"not json") == []
    assert zones.read_public_zones(None) == []
    assert zones.read_county(_point("AKC180")) == "AKC180"
    assert zones.read_county(b'{"properties": null}') is None
    assert zones.read_station_zone(_station("AKZ817")) == "AKZ817"
    fire = json.dumps({"properties": {"forecast": "https://api.weather.gov/zones/fire/UTZ478"}})
    assert zones.read_station_zone(fire.encode()) is None
    assert zones.is_public(json.dumps({"properties": {"type": "public"}}).encode())
    assert not zones.is_public(json.dumps({"properties": {"type": "coastal"}}).encode())


def test_a_refresh_takes_the_nws_codes_and_keeps_those_it_cannot_read() -> None:
    table = {a.code: a for a in airports.load()}
    nome = replace(table["OME"], zone="AKZ211")
    kotzebue = replace(table["OTZ"], zone="AKZ217", county="AKC188")
    other = table["ORD"]
    answers = {
        # Nome's point lies in one public zone.
        zones.public_zones_url(nome.lat, nome.lon): _zones(("AKZ822", "public")),
        zones.point_url(nome.lat, nome.lon): _point("AKC180"),
        # Kotzebue's airport lies in a marine zone only: its station's public zone is taken.
        zones.public_zones_url(kotzebue.lat, kotzebue.lon): _zones(("PKZ809", "coastal")),
        zones.station_url(kotzebue.icao): _station("AKZ817"),
        zones.zone_url("AKZ817"): json.dumps({"properties": {"type": "public"}}).encode(),
        zones.point_url(kotzebue.lat, kotzebue.lon): _point("AKC188"),
    }
    out, said = zones.refresh([nome, kotzebue, other], answers.get)
    assert [(a.zone, a.county) for a in out] == [
        ("AKZ822", "AKC180"),
        ("AKZ817", "AKC188"),
        (other.zone, other.county),
    ]
    assert said == [
        "OME: zone AKZ211 -> AKZ822",
        "OTZ: zone AKZ217 -> AKZ817",
        f"ORD: no public forecast zone, kept {other.zone}",
    ]
    # A station whose zone is not public is never taken either.
    answers[zones.zone_url("AKZ817")] = json.dumps({"properties": {"type": "coastal"}}).encode()
    out, _ = zones.refresh([kotzebue], answers.get)
    assert out[0].zone == "AKZ217"


def test_every_airport_has_a_current_public_forecast_zone_shape() -> None:
    table = airports.load()
    for a in table:
        assert zones.ZONE.match(a.zone), a.code
        assert zones.COUNTY.match(a.county), a.code
        # Each zone's code starts with the airport's own state or territory, Guam's and Samoa's too.
        assert a.zone[:2] == a.state, a.code
        assert a.county[:2] == a.zone[:2], a.code
    by_code = {a.code: a for a in table}
    # The NWS's codes as of Dec 5 2026 (snowlight.flights.zones): the alerts of Nov 30 at OME and
    # BET, missed under their retired codes, now match; no airport keeps a fire weather zone or a
    # retired one the go-live check found (SLC UTZ478, ANC AKZ101, LAX CAZ241), and none a
    # marine zone (STT and OTZ lie in one by their points).
    assert by_code["OME"].zone == "AKZ822"
    assert by_code["BET"].zone == "AKZ756"
    assert by_code["SLC"].zone != "UTZ478"
    assert by_code["ANC"].zone != "AKZ101"
    assert by_code["LAX"].zone != "CAZ241"
    assert by_code["STT"].zone == "VIZ001"
    assert by_code["OTZ"].zone == "AKZ817"

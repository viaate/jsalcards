"""The weather beside the school: what its two files hold, and that nothing of it can touch the
pass. Every map, picture, report and forecast here is SYNTHETIC: made for the tests."""

import base64
import gzip
import json
import os
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

import eccodes  # type: ignore[import-untyped]
import httpx
import numpy as np
import pytest

from predict import grib, slow_host, world
from predict.test_publish import NOW, MemoryHost, make_pass
from snowlight.live.publishers import HostRefusal, HostRefusedError
from snowlight.live.versions import live_files
from snowlight.predict import cli, nbm, ndfd, weather_now
from snowlight.predict.publish import Mode
from snowlight.predict.weather_now import (
    BUS,
    NOTE,
    Job,
    Places,
    Settings,
    WeatherError,
    WeatherReads,
    load_settings,
    read_reports,
    reports_snow,
)
from snowlight.schemas.directory import DirectoryStamp
from snowlight.schemas.weather import BusHour, WeatherNow

AT = grib.utc("2027-01-12T11:37").replace(second=40)
"""The made-up pass: 5:37 AM in Chicago, a Tuesday."""
DAY = date(2027, 1, 12)
SETTINGS = load_settings()
ON = SETTINGS.model_copy(update={"now": "on", "bus_hour": "on"})
SPOTS = (
    (39.10, -94.58, "America/Chicago"),
    (39.11, -94.57, "America/Chicago"),
    (40.76, -111.89, "America/Denver"),
    (42.36, -71.06, "America/New_York"),
    (34.05, -118.24, None),
    (33.45, -112.07, "America/Phoenix"),
    (44.98, -93.27, "America/Chicago"),
    (41.88, -87.63, "America/Chicago"),
    (47.61, -122.33, "America/Los_Angeles"),
)
PLACES = Places.of(
    np.array([lat for lat, _, _ in SPOTS]),
    np.array([lon for _, lon, _ in SPOTS]),
    [zone for _, _, zone in SPOTS],
)
STAMP = DirectoryStamp(generated_on=date(2026, 10, 14), schools=len(SPOTS), districts=3)


def kelvin(fahrenheit: float) -> float:
    return (fahrenheit - 32.0) / 1.8 + 273.15


def temperature_map(at: datetime, degrees: np.ndarray[Any, Any] | float, **keys: Any) -> bytes:
    """A made-up map of ``at`` (rows south to north, every row west to east)."""
    values = np.full(nbm.NX * nbm.NY, degrees) if isinstance(degrees, float) else degrees
    raw = grib.message(
        (0, 0, 0),
        at,
        lead_hours=0,
        values=np.asarray((values - 32.0) / 1.8 + 273.15),
        grid={
            "Nx": nbm.NX,
            "Ny": nbm.NY,
            "latitudeOfFirstGridPointInDegrees": 19.228976,
            "longitudeOfFirstGridPointInDegrees": 233.723448,
            "scanningMode": 64,
        },
    )
    handle = eccodes.codes_new_from_message(raw)
    try:
        surface = {"typeOfFirstFixedSurface": 103, "scaleFactorOfFirstFixedSurface": 0}
        for key, value in {**surface, "scaledValueOfFirstFixedSurface": 2, **keys}.items():
            eccodes.codes_set(handle, key, value)
        return bytes(eccodes.codes_get_message(handle))
    finally:
        eccodes.codes_release(handle)


def map_file(message: bytes) -> tuple[bytes, bytes]:
    """A map's file with other messages around the temperature, and its ``.idx``."""
    filler = b"GRIB" + b"\0" * 60 + b"7777"
    lines = ("PRES:surface:anl:", "TMP:2 m above ground:anl:", "DPT:2 m above ground:anl:")
    body, idx = b"", ""
    for number, line in enumerate(lines, start=1):
        idx += f"{number}:{len(body)}:d=2027011211:{line}\n"
        body += message if line.startswith("TMP") else filler
    return body, idx.encode()


def radar(at: datetime, snow: Mapping[tuple[float, float], int], other: int = 0) -> bytes:
    """A made-up radar picture: the precipitation type ``snow`` gives at its points."""
    values = np.full((3500, 7000), float(other))
    for (lat, lon), kind in snow.items():
        values[round((54.995 - lat) * 100), round((lon % 360 - 230.005) * 100)] = kind
    handle = eccodes.codes_grib_new_from_samples("regular_ll_sfc_grib2")
    try:
        for key, value in {
            "discipline": 209,
            "parameterCategory": 6,
            "parameterNumber": 0,
            "dataDate": int(at.strftime("%Y%m%d")),
            "dataTime": int(at.strftime("%H%M")),
            "Ni": 7000,
            "Nj": 3500,
            "latitudeOfFirstGridPointInDegrees": 54.995,
            "longitudeOfFirstGridPointInDegrees": 230.005,
            "latitudeOfLastGridPointInDegrees": 20.005,
            "longitudeOfLastGridPointInDegrees": 299.995,
            "iDirectionIncrementInDegrees": 0.01,
            "jDirectionIncrementInDegrees": 0.01,
            "scanningMode": 0,
            "bitsPerValue": 8,
        }.items():
            eccodes.codes_set(handle, key, value)
        eccodes.codes_set_values(handle, values.reshape(-1))
        return gzip.compress(bytes(eccodes.codes_get_message(handle)), 1)
    finally:
        eccodes.codes_release(handle)


HEADER = (
    "raw_text,station_id,observation_time,latitude,longitude,temp_c,wx_string,sky_cover,sky_cover"
)


def reports(*rows: tuple[str, datetime, float, float, str, str]) -> bytes:
    """A made-up file of station reports."""
    lines = ["No errors", HEADER]
    for name, at, lat, lon, celsius, groups in rows:
        lines.append(
            f'"{name} X",{name},{at:%Y-%m-%dT%H:%M:%S.000Z},{lat},{lon},{celsius},{groups},,'
        )
    return gzip.compress("\n".join(lines).encode())


SNOWING = ("AAAA", AT - timedelta(minutes=44), 39.12, -94.60, "-3", "-SN BR")
RADAR_AT = grib.utc("2027-01-12T11:34")
MAP_AT = grib.utc("2027-01-12T11:15")


def forecast(run: datetime, hours: Mapping[datetime, float]) -> bytes:
    """A made-up hourly temperature forecast: one value everywhere for each hour."""
    reference = run.replace(minute=0) + timedelta(hours=1)
    return grib.framed(
        [
            grib.message(
                (0, 0, 0),
                reference,
                lead_hours=(at - reference) / timedelta(hours=1),
                values=kelvin(degrees),
            )
            for at, degrees in sorted(hours.items())
        ],
        "YEUZ98 KWBN 121016",
    )


class Sky:
    """A made-up set of NOAA hosts."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.asked: list[str] = []
        self.lock = threading.Lock()

    def add_map(self, at: datetime, message: bytes) -> None:
        url = weather_now.map_url(at)
        self.files[url], self.files[f"{url}.idx"] = map_file(message)

    def add_radar(self, at: datetime, picture: bytes) -> None:
        key = (
            f"CONUS/PrecipFlag_00.00/{at:%Y%m%d}/MRMS_PrecipFlag_00.00_{at:%Y%m%d-%H%M%S}.grib2.gz"
        )
        self.files[f"{weather_now.MRMS_ROOT}/{key}"] = picture

    def add_forecast(self, run: datetime, body: bytes) -> None:
        key = f"wmo/temp/{run:%Y/%m/%d}/YEUZ98_KWBN_{run:%Y%m%d%H%M}"
        self.files[f"{ndfd.AWS_ROOT}/{key}"] = body

    def answer(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        with self.lock:
            self.asked.append(url)
        if "list-type=2" in url:
            return self._listing(request)
        body = self.files.get(url)
        if body is None:
            return httpx.Response(404)
        said = request.headers.get("range")
        if said is None:
            return httpx.Response(200, content=body)
        first, last = (int(part) for part in said.removeprefix("bytes=").split("-"))
        part = body[first : last + 1]
        end = first + len(part) - 1
        headers = {"Content-Range": f"bytes {first}-{end}/{len(body)}"}
        return httpx.Response(206, content=part, headers=headers)

    def _listing(self, request: httpx.Request) -> httpx.Response:
        root = f"https://{urlsplit(str(request.url)).netloc}/"
        prefix = unquote(request.url.params["prefix"])
        after = unquote(request.url.params.get("start-after", ""))
        keys = sorted(
            key
            for url in self.files
            if url.startswith(root)
            and (key := url.removeprefix(root)).startswith(prefix)
            and key > after
        )
        blocks = "".join(
            f"<Contents><Key>{key}</Key><LastModified>2027-01-12T10:22:00.000Z</LastModified>"
            f"<Size>{len(self.files[root + key])}</Size></Contents>"
            for key in keys
        )
        text = f"<ListBucketResult><IsTruncated>false</IsTruncated>{blocks}</ListBucketResult>"
        return httpx.Response(200, content=text.encode())


def sky(degrees: np.ndarray[Any, Any] | float = 28.4) -> Sky:
    """A morning with snow at the first two schools: seen by the radar, said by a station."""
    made = Sky()
    made.add_map(MAP_AT, temperature_map(MAP_AT, degrees))
    kinds = {(lat, lon): 3 for lat, lon, _ in (*SPOTS[:2], SPOTS[7])}
    made.add_radar(RADAR_AT, radar(RADAR_AT, kinds))
    made.files[weather_now.REPORTS_URL] = reports(SNOWING)
    return made


def do(  # noqa: PLR0913 - what a test may swap
    tmp_path: Path,
    made: Sky | Callable[[httpx.Request], httpx.Response],
    *,
    days: tuple[date, ...] = (),
    now: datetime = AT,
    seconds: float = 30.0,
    settings: Settings = ON,
    places: Places = PLACES,
) -> tuple[WeatherNow | None, BusHour | None, dict[str, str]]:
    """The process's work, in this one, on made-up hosts."""
    places.save(tmp_path / "places.npz")
    job = Job(
        settings=settings,
        directory=STAMP,
        now=now,
        days=days,
        until=time.monotonic() + seconds,
    )
    (tmp_path / "job.json").write_text(job.model_dump_json())
    answer = made.answer if isinstance(made, Sky) else made
    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        weather_now.read(tmp_path, tmp_path / "places.npz", client)
    said = json.loads((tmp_path / NOTE).read_bytes())["said"]
    paths = (tmp_path / weather_now.NOW, tmp_path / BUS)
    first = WeatherNow.model_validate_json(paths[0].read_bytes()) if paths[0].exists() else None
    second = BusHour.model_validate_json(paths[1].read_bytes()) if paths[1].exists() else None
    return first, second, said


def temps(text: str) -> list[int | None]:
    return [None if byte == 255 else byte - 100 for byte in base64.b64decode(text)]


def bits(text: str) -> list[int]:
    raw = base64.b64decode(text)
    return [k for k in range(len(raw) * 8) if raw[k // 8] >> (k % 8) & 1]


# --- the settings -------------------------------------------------------------------------------


def test_it_ships_switched_off() -> None:
    said: list[str] = []
    assert (SETTINGS.now, SETTINGS.bus_hour) == ("off", "off")
    assert weather_now.make(said.append, said.append) is None
    assert cli.make_weather() is None
    assert said == []


def test_a_config_that_does_not_read_is_off_with_one_warning(tmp_path: Path) -> None:
    path = tmp_path / "weather-now.yaml"
    shipped = weather_now.CONFIG_PATH.read_text()
    for text in (
        shipped.replace('now: "off"', "now: maybe"),
        shipped.replace('now: "off"', "now: on"),  # without quotes YAML reads true
        shipped + "surprise: 1\n",
        "[",
        "",
    ):
        assert text != shipped
        path.write_text(text)
        warned: list[str] = []
        assert weather_now.make(warned.append, warned.append, path) is None
        assert len(warned) == 1
    for name in ("now", "bus_hour"):
        for value in ("on", "shadow"):
            path.write_text(shipped.replace(f'\n{name}: "off"', f'\n{name}: "{value}"'))
            warned = []
            weather = weather_now.make(warned.append, warned.append, path)
            assert weather is not None
            assert getattr(weather.settings, name) == value
            assert {weather.settings.now, weather.settings.bus_hour} == {"off", value}
            assert warned == []


def test_no_version_of_the_closings_moves_with_it() -> None:
    names = {Path(path).name for path in live_files()}
    assert not names & {"weather_now.py", "weather.py", "weather-now.yaml"}


# --- now.json -----------------------------------------------------------------------------------


def test_the_file_of_a_snowy_morning(tmp_path: Path) -> None:
    now, bus, said = do(tmp_path, sky())
    assert now is not None
    assert bus is None
    assert now.generated_at == AT
    assert now.directory == STAMP
    assert (now.at, now.snow_at) == (MAP_AT, RADAR_AT)
    assert temps(now.temp) == [28] * len(SPOTS)
    # The third school under the radar's snow has no station near it that says so: no bit.
    assert bits(now.snow) == [0, 1]
    assert said["now"].startswith("9 temperatures of 11:15Z (not checked), snow at 2 schools")
    # The file as the contract writes it.
    found = json.loads((tmp_path / weather_now.NOW).read_bytes())
    assert found == {
        "schema_version": 1,
        "generated_at": "2027-01-12T11:37:40Z",
        "directory": {"schools": 9, "districts": 3, "generated_on": "2026-10-14"},
        "at": "2027-01-12T11:15:00Z",
        "temp": "gICAgICAgICA",
        "snow_at": "2027-01-12T11:34:00Z",
        "snow": "AwA=",
    }


def test_each_school_gets_its_own_square(tmp_path: Path) -> None:
    # A map whose value tells its square: a wrong row, column or direction shows.
    rows, columns = np.mgrid[0 : nbm.NY, 0 : nbm.NX]
    where = nbm.cells(PLACES.lat, PLACES.lon)
    assert where.inside.all()
    now, _, _ = do(tmp_path, sky(((rows * 7 + columns * 3) % 101).astype(np.float64).reshape(-1)))
    assert now is not None
    wanted = [(int(r) * 7 + int(c) * 3) % 101 for r, c in zip(where.row, where.col, strict=True)]
    assert temps(now.temp) == wanted


def test_a_square_without_a_value_or_an_odd_one_has_none() -> None:
    packed = weather_now.packed_temps(np.array([28.4, np.nan, -81.0, 136.0, -40.6, 0.0, 134.6]))
    assert packed.tolist() == [128, 255, 255, 255, 59, 100, 235]


@pytest.mark.parametrize(
    ("groups", "snows"),
    [
        ("-SN", True),
        ("+SN FZFG", True),
        ("BR SHSN", True),
        ("-SHSN BLSN", True),
        ("TSSN", True),
        ("-SNRA", True),
        ("SG", True),
        ("BLSN", False),
        ("DRSN", False),
        ("VCSH", False),
        ("RASN", False),
        ("-FZRASN", False),
        ("-RA -SN BR", False),
        ("-FZDZ SN BR", False),
        ("-PL -SN", False),
        ("-SN -RA", True),
        ("FZFG -SN", True),
        ("SHGS -SN", True),
        ("RESN", False),
        ("UP", False),
        ("PL", False),
        ("-RA BR", False),
        ("", False),
    ],
)
def test_which_reports_say_snow_is_falling(groups: str, snows: bool) -> None:
    assert reports_snow(groups) is snows


def test_no_snow_bit_without_both_the_radar_and_a_station(tmp_path: Path) -> None:
    dry = ("AAAA", AT - timedelta(minutes=4), 39.12, -94.60, "-3", "BR")
    old = ("BBBB", AT - timedelta(minutes=76), 39.12, -94.60, "-3", "-SN")
    far = ("CCCC", AT - timedelta(minutes=4), 39.50, -94.60, "-3", "-SN")
    for number, rows in enumerate(((dry, SNOWING), (old, dry), (far,))):
        made = sky()
        made.files[weather_now.REPORTS_URL] = reports(*rows)
        folder = tmp_path / str(number)
        folder.mkdir()
        now, _, _ = do(folder, made)
        assert now is not None
        # The station's newest report stands, an old one is none, and a far one is not asked.
        assert (now.snow_at, bits(now.snow)) == (RADAR_AT, [])


def test_only_the_nearest_stations_are_asked(tmp_path: Path) -> None:
    quiet = [
        (f"DRY{k}", AT - timedelta(minutes=9), 39.10 + k / 1000, -94.58, "-3", "") for k in range(3)
    ]
    made = sky()
    made.files[weather_now.REPORTS_URL] = reports(SNOWING, *quiet)
    now, _, _ = do(tmp_path, made)
    assert now is not None
    assert bits(now.snow) == []


def test_no_snow_where_the_map_is_too_warm_for_it(tmp_path: Path) -> None:
    now, _, _ = do(tmp_path, sky(41.0))
    assert now is not None
    assert (now.snow_at, bits(now.snow)) == (RADAR_AT, [])


@pytest.mark.parametrize("lost", ["radar", "reports", "old radar", "blind radar", "broken radar"])
def test_without_the_radar_or_the_stations_the_temperature_still_goes_up(
    tmp_path: Path, lost: str
) -> None:
    made = sky()
    if lost == "reports":
        del made.files[weather_now.REPORTS_URL]
    else:
        key = next(url for url in made.files if "PrecipFlag" in url)
        picture = made.files.pop(key)
        if lost == "old radar":
            made.add_radar(RADAR_AT - timedelta(minutes=14), picture)
        elif lost == "blind radar":
            made.files[key] = radar(RADAR_AT, {}, -3)
        elif lost == "broken radar":
            made.files[key] = picture[:-900]
    now, _, said = do(tmp_path, made)
    assert now is not None
    assert (now.snow_at, now.snow) == (None, "")
    assert temps(now.temp)[0] == 28
    assert said["now"].endswith("snow not read")


def test_a_late_map_gives_the_one_before_it_and_too_late_a_one_none(tmp_path: Path) -> None:
    made = Sky()
    before = MAP_AT - timedelta(minutes=30)
    made.add_map(before, temperature_map(before, 28.4))
    first, second = tmp_path / "a", tmp_path / "b"
    first.mkdir()
    second.mkdir()
    now, _, _ = do(first, made)
    assert now is not None
    assert now.at == before
    now, _, said = do(second, made, now=AT + timedelta(minutes=9))
    assert now is None
    assert "no temperature map" in said["now"]


def test_the_maps_of_the_day_before_are_asked_just_after_midnight() -> None:
    found = weather_now.map_times(grib.utc("2027-01-13T00:07"), timedelta(minutes=60))
    assert [f"{at:%d %H:%M}" for at in found] == ["12 23:45", "12 23:30", "12 23:15"]
    pages = weather_now.radar_listings(grib.utc("2027-01-13T00:07"), timedelta(minutes=15))
    assert ["20270112" in pages[0], "20270113" in pages[1]] == [True, True]
    assert ["start-after" in page for page in pages] == [True, False]


@pytest.mark.parametrize(
    "keys",
    [
        {"scaledValueOfFirstFixedSurface": 10},
        {"parameterNumber": 6},
        {"scanningMode": 80},
        {"latitudeOfFirstGridPointInDegrees": 20.0},
        {"minute": 0},
    ],
)
def test_an_odd_map_is_left_out(tmp_path: Path, keys: dict[str, Any]) -> None:
    made = sky()
    made.add_map(MAP_AT, temperature_map(MAP_AT, 28.4, **keys))
    now, _, said = do(tmp_path, made)
    assert now is None
    assert "left out (WeatherError" in said["map"]


def test_a_map_far_from_the_stations_is_left_out(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(weather_now, "CHECK_REPORTS", 3)
    rows = [
        (f"S{k}", AT - timedelta(minutes=9), 39.0 + k, -94.0, celsius, "")
        for k, celsius in enumerate(("-2", "5", "6", "", "7"))
    ]
    made = sky()
    made.files[weather_now.REPORTS_URL] = reports(*rows)
    now, _, said = do(tmp_path, made)
    assert now is None
    assert "degrees off the stations" in said["now"]


def test_a_map_with_holes_over_the_schools_is_left_out(tmp_path: Path) -> None:
    holes = np.full(nbm.NX * nbm.NY, 28.4)
    holes[: nbm.NX * 1000] = np.nan
    now, _, said = do(tmp_path, sky(holes))
    assert now is None
    assert "schools a temperature" in said["now"]


def test_a_host_that_sends_the_whole_map_is_refused(tmp_path: Path) -> None:
    made = sky()

    def whole(request: httpx.Request) -> httpx.Response:
        if "range" in request.headers:
            return httpx.Response(200, content=made.files[str(request.url)])
        return made.answer(request)

    now, _, said = do(tmp_path, whole)
    assert now is None
    assert "the whole file for a range read" in said["map"]


def test_reports_that_do_not_read_are_none() -> None:
    old = ("AAAA", AT - timedelta(hours=2), 39.0, -94.0, "1", "")
    odd = ("BBBB", AT, 390.0, -94.0, "1", "")
    age = timedelta(minutes=75)
    for data in (b"", b"<html></html>", gzip.decompress(reports(old, odd))):
        with pytest.raises(WeatherError):
            read_reports(data, AT, age)
    with pytest.raises(WeatherError, match="cut short"):
        weather_now.unpacked(reports(SNOWING)[:-9])
    with pytest.raises(WeatherError, match="too long"):
        weather_now.unpacked(gzip.compress(b"x" * 100), most=50)
    with pytest.raises(WeatherError, match="does not read"):
        weather_now.unpacked(b"no gzip")


# --- bus-hour.json ------------------------------------------------------------------------------


def test_the_bus_hour_is_seven_on_each_schools_own_clock(tmp_path: Path) -> None:
    made = Sky()
    run = grib.utc("2027-01-12T10:16")
    hours = {grib.utc(f"2027-01-12T{hour:02d}:00"): float(hour) for hour in range(12, 17)}
    hours |= {grib.utc(f"2027-01-13T{hour:02d}:00"): 40.0 + hour for hour in range(11, 18)}
    made.add_forecast(run, forecast(run, hours))
    _, bus, said = do(tmp_path, made, days=(DAY, date(2027, 1, 14 - 1)))
    assert bus is not None
    assert (bus.run_at, bus.directory, bus.generated_at) == (run, STAMP, AT)
    assert [entry.day for entry in bus.days] == [DAY, date(2027, 1, 13)]
    # Chicago, Chicago, Denver, New York, no clock known, Phoenix, Chicago, Chicago, Seattle.
    assert temps(bus.days[0].temp) == [13, 13, 14, 12, None, 14, 13, 13, 15]
    assert temps(bus.days[1].temp) == [53, 53, 54, 52, None, 54, 53, 53, 55]
    assert "8 on 2027-01-12, 8 on 2027-01-13" in said["bus"]


def padded(raw: bytes) -> bytes:
    """A framed message made 4,000 bytes longer, inside its last section but one (the data)."""
    start = raw.index(b"GRIB")
    message = bytearray(raw[start : raw.rindex(b"7777") + 4])
    at = 16
    while message[at + 4] != 7:
        at += int.from_bytes(message[at : at + 4], "big")
    size = int.from_bytes(message[at : at + 4], "big")
    message[at : at + 4] = (size + 4000).to_bytes(4, "big")
    message[at + size : at + size] = bytes(4000)
    message[8:16] = len(message).to_bytes(8, "big")
    return raw[:start] + bytes(message) + raw[raw.rindex(b"7777") + 4 :]


def test_each_heads_bytes_are_asked_for_once() -> None:
    run = grib.utc("2027-01-12T10:16")
    hours = [grib.utc(f"2027-01-12T{hour:02d}:00") for hour in range(12, 15)]
    # Every message longer than what one read holds, as the real ones are.
    small = [forecast(run, {at: 20.0}) for at in hours]
    data = b"".join(padded(raw) for raw in small)
    asked: list[tuple[int, int]] = []

    def plain(offset: int, size: int) -> bytes:
        asked.append((offset, size))
        return data[offset : offset + size]

    heads = list(ndfd.walk(plain))
    before = len(asked)
    asked.clear()
    reader = weather_now.one_read_a_head(plain)
    assert list(ndfd.walk(reader)) == heads
    assert len(heads) == len(hours)
    # One for each head, and what the walk reads at the file's end; without it, one more a head.
    assert len(asked) == before - len(heads)
    assert reader(0, len(data)) == data  # a whole message goes straight through
    end = len(data) - 1500
    assert reader(end, ndfd.HEAD_BYTES) == data[end:][: ndfd.HEAD_BYTES]
    cut = weather_now.one_read_a_head(lambda offset, size: data[:-9][offset : offset + size])
    with pytest.raises(ndfd.HeadError, match="the file ends"):
        list(ndfd.walk(cut))


def test_a_past_seven_has_no_bus_hour(tmp_path: Path) -> None:
    made = Sky()
    run = grib.utc("2027-01-12T13:16")
    made.add_forecast(run, forecast(run, {grib.utc("2027-01-12T14:00"): 9.0}))
    first, second, third = (tmp_path / name for name in "abc")
    for folder in (first, second, third):
        folder.mkdir()
    # 7:30 AM in Chicago: Denver and Phoenix are still to come; the run holds no hour for Seattle.
    _, bus, _ = do(first, made, days=(DAY,), now=grib.utc("2027-01-12T13:30"))
    assert bus is not None
    assert temps(bus.days[0].temp) == [None, None, 9, None, None, 9, None, None, None]
    _, bus, said = do(second, made, days=(DAY,), now=grib.utc("2027-01-12T15:00"))
    assert bus is None
    assert said["bus"] == "every 7 AM is past"
    # A forecast too old to use.
    _, bus, said = do(third, made, days=(date(2027, 1, 13),), now=grib.utc("2027-01-12T16:17"))
    assert bus is None
    assert "no hourly forecast is new enough" in said["bus"]


# --- slow hosts and the process's own end -------------------------------------------------------


@pytest.mark.parametrize("serve", slow_host.SLOW)
def test_a_slow_host_ends_with_the_time(
    tmp_path: Path, serve: slow_host.Serve, monkeypatch: pytest.MonkeyPatch
) -> None:
    slow_host.no_proxies(monkeypatch)
    PLACES.save(tmp_path / "places.npz")
    job = Job(settings=ON, directory=STAMP, now=AT, days=(DAY,), until=time.monotonic() + 2.0)
    (tmp_path / "job.json").write_text(job.model_dump_json())
    with slow_host.host(serve) as url:
        for name, module in (("RTMA_ROOT", weather_now), ("MRMS_ROOT", weather_now)):
            monkeypatch.setattr(module, name, url)
        monkeypatch.setattr(weather_now, "REPORTS_URL", url)
        monkeypatch.setattr(ndfd, "AWS_ROOT", url)
        took, ended = slow_host.held(
            lambda: weather_now.read(tmp_path, tmp_path / "places.npz"), most=6.0
        )
    assert ended is None
    assert took < 2.5
    assert not (tmp_path / weather_now.NOW).exists()
    assert not (tmp_path / BUS).exists()


def test_a_silent_radar_costs_the_snow_only(tmp_path: Path) -> None:
    made = sky()
    ended = threading.Event()

    def silent(request: httpx.Request) -> httpx.Response:
        if "mrms" in str(request.url):
            ended.wait(20)
            raise httpx.ReadTimeout("silent")
        return made.answer(request)

    try:
        now, _, _ = do(tmp_path, silent, seconds=4.0)
    finally:
        ended.set()
    assert now is not None
    assert now.snow_at is None


def test_the_process_ends_by_itself_whatever_it_is_stuck_in(tmp_path: Path) -> None:
    (tmp_path / "job.json").write_text(json.dumps({"until": time.monotonic() + 0.5}))
    stuck = (
        "import sys, time\nfrom snowlight.predict import weather_now\n"
        "weather_now.read = lambda *_: time.sleep(60)\nweather_now.main(sys.argv[1:])\n"
    )
    began = time.monotonic()
    done = subprocess.run(  # noqa: S603 - this Python
        [sys.executable, "-c", stuck, str(tmp_path), "places"], check=False, timeout=30
    )
    assert done.returncode == -14
    assert time.monotonic() - began < 15


# --- the pass -----------------------------------------------------------------------------------


def made_files(directory: DirectoryStamp) -> tuple[bytes, bytes]:
    """The two files of a made-up directory."""
    text = base64.b64encode(bytes([128]) * directory.schools).decode()
    head = {"schema_version": 1, "directory": directory.model_dump(mode="json")}
    now = {
        **head,
        "generated_at": "2026-01-07T02:00:00Z",
        "at": "2026-01-07T01:45:00Z",
        "temp": text,
        "snow_at": None,
        "snow": "",
    }
    bus = {
        **head,
        "generated_at": "2026-01-07T02:00:00Z",
        "run_at": "2026-01-07T01:16:00Z",
        "days": [{"day": "2026-01-07", "temp": text}],
    }
    return json.dumps(now).encode(), json.dumps(bus).encode()


READY = """
import pathlib, shutil, sys
folder = pathlib.Path(sys.argv[2])
job = pathlib.Path(folder / 'job.json').read_text()
for name in ('now.json', 'bus-hour.json'):
    if name == 'now.json' or '"days":[]' not in job:
        shutil.copy(pathlib.Path(sys.argv[1]) / name, folder / name)
note = '{"said": {"now": "made up"}, "seconds": 0.1, "cpu": 0.1, "mb": 9}'
(folder / 'note.json').write_text(note)
"""
BROKEN = """
import pathlib, sys
folder = pathlib.Path(sys.argv[2])
(folder / 'now.json').write_bytes(bytes(range(256)))
(folder / 'bus-hour.json').write_text('{"schema_version": 1}')
(folder / 'note.json').write_text('[')
"""
SILENT = "import time; time.sleep(60)"
CRASHES = "import os; os.abort()"


class Beside(WeatherReads):
    """The pass's side with a made-up process, given time to come to its end (or to be late)."""

    def __init__(self, script: str, made: Path, settle: float, settings: Settings = ON) -> None:
        self.said: list[str] = []
        self.warned: list[str] = []
        super().__init__(
            settings,
            self.said.append,
            self.warned.append,
            (sys.executable, "-c", script, str(made)),
        )
        self.settle = settle
        self.held = 0.0

    def ready(self, key: str, directory: DirectoryStamp) -> dict[str, bytes]:
        process = self._process
        if self.settle:
            assert process is not None
            process.wait(self.settle)
        began = time.monotonic()
        found = super().ready(key, directory)
        self.held = time.monotonic() - began
        return found


@pytest.fixture
def made(tmp_path: Path) -> Path:
    for name, body in zip((weather_now.NOW, BUS), made_files(world.STAMP), strict=True):
        (tmp_path / name).write_bytes(body)
    return tmp_path


def published(weather: WeatherReads | None) -> tuple[int, dict[str, bytes]]:
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    run.weather = weather
    try:
        code = cli.one_pass(run)
    finally:
        if weather is not None:
            weather.close()
    assert host.writes == 1
    return code, host.files


@pytest.mark.parametrize(
    ("script", "settle", "names"),
    [
        pytest.param(READY, 20.0, {"now.json", "bus-hour.json"}, id="on"),
        pytest.param(SILENT, 0.0, set(), id="silent"),
        pytest.param(BROKEN, 20.0, set(), id="broken"),
        pytest.param(CRASHES, 20.0, set(), id="crashes"),
        pytest.param("syntax error", 20.0, set(), id="does not start"),
    ],
)
def test_the_chances_are_the_same_to_the_byte_whatever_the_weather_does(
    made: Path, script: str, settle: float, names: set[str]
) -> None:
    code, off = published(None)
    assert code == 0
    weather = Beside(script, made, settle)
    code, on = published(weather)
    assert code == 0
    extra = {key: on.pop(key) for key in list(on) if "/weather/" in key}
    assert on == off
    assert {key.removeprefix("v1/weather/") for key in extra} == names
    assert weather.held < 0.5
    assert weather._home is None


def test_the_files_go_up_as_they_were_made(made: Path) -> None:
    weather = Beside(READY, made, 20.0)
    _, files = published(weather)
    assert files["v1/weather/now.json"] == (made / "now.json").read_bytes()
    assert files["v1/weather/bus-hour.json"] == (made / "bus-hour.json").read_bytes()
    assert weather.said == ["predict: weather: now: made up (0.1 s, 0.1 s of work, 9 MB)"]
    assert weather.warned == []


@pytest.mark.parametrize("mode", [Mode.ON, Mode.SHADOW])
@pytest.mark.parametrize("now", ["off", "shadow", "on"])
@pytest.mark.parametrize("bus_hour", ["off", "shadow", "on"])
def test_each_file_has_a_switch_of_its_own(made: Path, mode: Mode, now: str, bus_hour: str) -> None:
    def go(weather: WeatherReads | None) -> dict[str, bytes]:
        host = MemoryHost()
        run = make_pass(host, mode=mode, directory=world.directory())
        run.weather = weather
        assert cli.one_pass(run) == 0
        return host.files

    settings = SETTINGS.model_copy(update={"now": now, "bus_hour": bus_hour})
    none = now == bus_hour == "off"
    # The made-up process makes both files whatever it is asked: the pass's side holds the switch.
    weather = Beside(READY, made, 0.0 if none else 20.0, settings)
    files = go(weather)
    if none:
        assert (weather._home, weather.said) == (None, []), "nothing starts"
    weather.close()
    assert mode.key is not None
    own = mode.key.split("/", 1)[0]
    root = {"shadow": "v1-shadow", "on": own}
    wanted = {
        f"{root[switch]}/weather/{name}"
        for name, switch in (("now.json", now), ("bus-hour.json", bus_hour))
        if switch != "off"
    }
    assert {key for key in files if "/weather/" in key} == wanted
    assert {key: body for key, body in files.items() if key not in wanted} == go(None)


def test_only_the_files_asked_for_are_read(tmp_path: Path) -> None:
    made = sky()
    first, second, said = do(tmp_path, made, settings=ON.model_copy(update={"now": "off"}))
    assert (first, second, said, made.asked) == (None, None, {}, [])
    warned: list[str] = []
    alone = SETTINGS.model_copy(update={"bus_hour": "shadow"})
    weather = WeatherReads(alone, warned.append, warned.append, (sys.executable, "-c", ""))
    weather.start("one", lambda: PLACES, STAMP, (DAY,), NOW)
    folder = weather._folder
    assert folder is not None
    assert Job.model_validate_json((folder / "job.json").read_bytes()).days == (DAY,)
    weather.sent({f"v1-shadow/weather/{BUS}": b""}, NOW, taken=True)
    weather.start("one", lambda: PLACES, STAMP, (DAY,), NOW + timedelta(minutes=5))
    assert weather._process is None, "within the hour there is nothing to read"
    weather.close()
    assert warned == []


def test_a_file_of_another_directory_is_left_out(made: Path) -> None:
    other = world.STAMP.model_copy(update={"districts": 6})
    for name, body in zip((weather_now.NOW, BUS), made_files(other), strict=True):
        (made / name).write_bytes(body)
    weather = Beside(READY, made, 20.0)
    _, files = published(weather)
    assert not [key for key in files if "/weather/" in key]
    assert weather.warned == [
        "predict: weather: now.json left out (WeatherError)",
        "predict: weather: bus-hour.json left out (WeatherError)",
    ]


def test_the_bus_hours_go_up_once_an_hour(made: Path) -> None:
    host = MemoryHost()
    run = make_pass(host, directory=world.directory())
    run.weather = weather = Beside(READY, made, 20.0)
    went: list[bool] = []
    try:
        for minutes in (0, 30, 60, 90):
            moment = NOW + timedelta(minutes=minutes)
            run.now = lambda moment=moment: moment  # type: ignore[misc]
            run.alerts = lambda moment=moment: (  # type: ignore[misc]
                fresh_feed(moment),
                True,
            )
            host.files.clear()
            assert cli.one_pass(run) == 0
            assert "v1/weather/now.json" in host.files
            went.append("v1/weather/bus-hour.json" in host.files)
    finally:
        weather.close()
    assert went == [True, False, True, False]


class Refusing(MemoryHost):
    """A host that refuses every commit with a weather file in it, or every first one."""

    def __init__(self, *, first: bool = False) -> None:
        super().__init__()
        self.first = first
        self.tried: list[set[str]] = []

    def write(self, files: Mapping[str, bytes]) -> None:
        self.tried.append(set(files))
        if any("/weather/" in key for key in files) or (self.first and len(self.tried) == 1):
            raise HostRefusedError("write tree", HostRefusal(422, "too large", until=None))
        super().write(files)


@pytest.mark.parametrize("mode", [Mode.ON, Mode.SHADOW])
def test_a_host_that_refuses_the_weather_still_gets_the_chances(made: Path, mode: Mode) -> None:
    host = Refusing()
    run = make_pass(host, mode=mode, directory=world.directory())
    run.weather = weather = Beside(READY, made, 20.0)
    key = mode.key
    assert key is not None
    went = []
    try:
        for minutes in (0, 30, 60):
            moment = NOW + timedelta(minutes=minutes)
            run.now = lambda moment=moment: moment  # type: ignore[misc]
            run.alerts = lambda moment=moment: (  # type: ignore[misc]
                fresh_feed(moment),
                True,
            )
            weather.settle = 20.0 if minutes != 30 else 0.0
            host.tried.clear()
            host.files.clear()
            assert cli.one_pass(run) == 0
            assert key in host.files
            assert not [name for name in host.files if "/weather/" in name]
            went.append(len(host.tried))
            if minutes == 0:
                assert weather._bus_sent is None
    finally:
        weather.close()
    assert went == [2, 1, 2]  # the weather rests for an hour, then is tried again
    assert weather.warned == ["predict: weather: not taken by the host, left out for an hour"] * 2


def test_a_refused_commit_leaves_what_it_leaves_without_the_weather(made: Path) -> None:
    left = []
    for script in (None, READY):
        host = Refusing(first=True)
        run = make_pass(host, directory=world.directory())
        run.weather = None if script is None else Beside(script, made, 20.0)
        assert cli.one_pass(run) == 0
        assert len(host.tried) == 2
        left.append(host.files)
        if run.weather is not None:
            run.weather.close()
    assert left[0] == left[1]


def fresh_feed(moment: datetime) -> Any:
    from predict.test_publish import feed  # noqa: PLC0415

    return feed(updated=moment.isoformat())


def test_no_reads_start_where_nothing_goes_up(made: Path) -> None:
    for host, mode in ((MemoryHost(), Mode.OFF), (None, Mode.ON)):
        run = make_pass(host, mode=mode, directory=world.directory())
        run.weather = weather = Beside(READY, made, 0.0)
        assert cli.one_pass(run) == 0
        assert weather._process is None
        weather.close()


def test_a_folder_that_cannot_be_made_starts_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    def full(**_: Any) -> str:
        raise OSError(28, "No space left on device")

    monkeypatch.setattr("snowlight.predict.weather_now.tempfile.mkdtemp", full)
    said: list[str] = []
    weather = WeatherReads(ON, said.append, said.append)
    code, files = published(weather)
    assert code == 0
    assert not [key for key in files if "/weather/" in key]
    assert said == ["predict: weather: not started (OSError)"]


def test_the_process_is_given_no_secret() -> None:
    env = {
        "PATH": "/bin",
        "HTTPS_PROXY": "http://127.0.0.1:1",
        "SSL_CERT_FILE": "/ca.pem",
        "PYTHONPATH": "/x",
        "LIVE_HOST_TOKEN": "s",
        "GITHUB_TOKEN": "s",
        "CLOUDFLARE_API_TOKEN": "s",
        "PATH_TOKEN": "s",
    }
    assert set(weather_now.plain_environment(env)) == {
        "PATH",
        "HTTPS_PROXY",
        "SSL_CERT_FILE",
        "PYTHONPATH",
    }


def test_the_real_process_starts_and_ends(monkeypatch: pytest.MonkeyPatch) -> None:
    # The module as the pass runs it, on a network where nothing answers.
    for name in ("HTTPS_PROXY", "https_proxy"):
        monkeypatch.setenv(name, "http://127.0.0.1:9")
    monkeypatch.setenv("NO_PROXY", "")
    monkeypatch.setenv("no_proxy", "")
    warned: list[str] = []
    said: list[str] = []
    weather = WeatherReads(ON, said.append, warned.append)
    weather.start("one", lambda: PLACES, STAMP, (DAY,), datetime.now(UTC))
    process = weather._process
    assert process is not None
    assert process.wait(30) == 0
    assert weather.ready("v1/predictions/latest.json", STAMP) == {}
    weather.close()
    assert warned == []
    assert "now: left out (WeatherError: no temperature map)" in said[0]


# --- the files' own rules -----------------------------------------------------------------------


@pytest.mark.parametrize(
    "change",
    [
        {"temp": "gICA"},
        {"temp": "not base64!"},
        {"snow": "AwA="},
        {"snow_at": "2026-01-07T01:58:00Z"},
        {"snow_at": "2026-01-07T01:58:00Z", "snow": "//8="},
        {"source": "x"},
        {"schema_version": 2},
        {"at": "2026-01-07T01:45:00+01:00"},
    ],
)
def test_a_now_file_that_is_not_whole_is_refused(change: dict[str, Any]) -> None:
    body = json.loads(made_files(world.STAMP)[0])
    WeatherNow.model_validate_json(json.dumps(body))
    with pytest.raises(ValueError, match="validation error"):
        WeatherNow.model_validate_json(json.dumps({**body, **change}))


def test_a_bus_file_that_is_not_whole_is_refused() -> None:
    body = json.loads(made_files(world.STAMP)[1])
    entry = body["days"][0]
    BusHour.model_validate_json(json.dumps(body))
    for days in ([], [entry] * 2, [{**entry, "temp": ""}], [entry] * 3):
        with pytest.raises(ValueError, match="validation error"):
            BusHour.model_validate_json(json.dumps({**body, "days": days}))


def test_no_folder_is_left_behind(made: Path) -> None:
    weather = Beside(SILENT, made, 0.0)
    weather.start("one", lambda: PLACES, STAMP, (), NOW)
    home, process = weather._home, weather._process
    assert home is not None
    assert process is not None
    assert home.exists()
    weather.close()
    weather.close()
    assert not home.exists()
    with pytest.raises(ProcessLookupError):
        os.kill(process.pid, 0)

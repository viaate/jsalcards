"""A made-up blend bucket and GitHub contents API for the trial's pass reads (stage 2): every
value is synthetic, nothing is read from NOAA or GitHub."""

import re
import threading
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any, Final

import eccodes  # type: ignore[import-untyped]
import httpx
import numpy as np

from snowlight.predict import blendwin, nbm, ndfd, trial, trial_read, zips
from snowlight.predict.blendwin import Field

HOUR: Final = timedelta(hours=1)
CYCLE: Final = datetime(2026, 1, 26, 1, tzinfo=UTC)
"""The top cycle a pass at 03:37 UTC on Jan 26 reads (floor_hour of 01:37)."""
DAY: Final = date(2026, 1, 26)
LIVE: Final = "owner/live"
CODE: Final = "owner/code"
HOLD_MOST_S: Final = 30.0
"""The longest a held request waits: a caller that waited for it gets an answer, and its test
fails on that answer and does not hang."""
_PATH: Final = re.compile(r"/blend\.(\d{8})/(\d{2})/core/blend\.t\d{2}z\.core\.f(\d{3})\.co\.grib2")
_MESSAGES: dict[tuple[Field, float], bytes] = {}
GRID: Final[Mapping[str, Any]] = {
    "shapeOfTheEarth": 1,
    "scaleFactorOfRadiusOfSphericalEarth": 0,
    "scaledValueOfRadiusOfSphericalEarth": 6371200,
    "Nx": nbm.NX,
    "Ny": nbm.NY,
    "latitudeOfFirstGridPointInDegrees": nbm.LA1_DEG,
    "longitudeOfFirstGridPointInDegrees": nbm.LO1_DEG,
    "LaDInDegrees": ndfd.LATIN_DEG,
    "LoVInDegrees": ndfd.LOV_DEG,
    "Latin1InDegrees": ndfd.LATIN_DEG,
    "Latin2InDegrees": ndfd.LATIN_DEG,
    "DxInMetres": ndfd.DX_M,
    "DyInMetres": ndfd.DX_M,
    "scanningMode": ndfd.SCANNING_MODE,
}


def message(value: float) -> bytes:
    """One constant message on the blend's CONUS grid (the competitor tests' maker's form)."""
    handle = eccodes.codes_grib_new_from_samples("GRIB2")
    try:
        eccodes.codes_set(handle, "gridDefinitionTemplateNumber", 30)
        for key, item in GRID.items():
            eccodes.codes_set(handle, key, item)
        eccodes.codes_set(handle, "dataDate", int(CYCLE.strftime("%Y%m%d")))
        eccodes.codes_set(handle, "dataTime", int(CYCLE.strftime("%H%M")))
        eccodes.codes_set(handle, "indicatorOfUnitOfTimeRange", 1)
        eccodes.codes_set(handle, "forecastTime", 1)
        eccodes.codes_set(handle, "packingType", "grid_simple")
        eccodes.codes_set(handle, "bitsPerValue", 24)
        eccodes.codes_set_values(handle, np.full(nbm.NX * nbm.NY, value))
        return bytes(eccodes.codes_get_message(handle))
    finally:
        eccodes.codes_release(handle)


def _message(name: Field, value: float) -> bytes:
    key = (name, value)
    if key not in _MESSAGES:
        _MESSAGES[key] = message(value)
    return _MESSAGES[key]


def snow_m(valid: datetime) -> float:
    """The made-up 1-hour snow (metres): half an inch an hour from 04Z to 10Z."""
    return 0.0127 if 4 <= valid.hour <= 10 else 0.0


def ice_mm(valid: datetime) -> float:
    """The made-up 1-hour ice (mm): a tenth of an inch at 06Z."""
    return 2.54 if valid.hour == 6 else 0.0


@dataclass
class Bucket:
    """Core files: each (cycle, hour) an ``.idx`` and its messages (snow, ice, precipitation, the
    freezing-rain chance and the temperature), served by range; ``missing`` cycles answer 404;
    ``no_ice`` cycles carry no 1-hour ice (the precipitation and freezing chance stand in).
    With ``hold``, each request waits until it is set."""

    missing: set[datetime] = field(default_factory=set)
    no_ice: set[datetime] = field(default_factory=set)
    missing_range: set[datetime] = field(default_factory=set)
    whole_for_range: bool = False
    hold: threading.Event | None = None
    requests: list[httpx.Request] = field(default_factory=list)
    lock: threading.Lock = field(default_factory=threading.Lock)

    def file(self, cycle: datetime, hour: int) -> tuple[bytes, bytes]:
        valid = cycle + hour * HOUR
        fields: list[tuple[Field, float]] = [
            (Field.FREEZING_TYPE, 50.0),
            (Field.SNOW, snow_m(valid)),
        ]
        if cycle not in self.no_ice:
            fields.append((Field.ICE, ice_mm(valid)))
        fields += [(Field.PRECIP, 2.0 * ice_mm(valid)), (Field.TEMP, 268.15)]
        stamp = f"d={cycle:%Y%m%d%H}"
        body = b""
        lines: list[str] = []
        for k, (name, value) in enumerate(fields):
            lines.append(f"{k + 1}:{len(body)}:{stamp}:{blendwin.idx_line(name, hour)}")
            body += _message(name, value)
        lines.append(
            f"{len(fields) + 1}:{len(body)}:{stamp}:WIND:10 m above ground:{hour} hour fcst:"
        )
        body += b"GRIBxxxx7777"
        return ("\n".join(lines) + "\n").encode(), body

    def handle(self, request: httpx.Request) -> httpx.Response:
        with self.lock:
            self.requests.append(request)
        if self.hold is not None:
            self.hold.wait(HOLD_MOST_S)
        found = _PATH.search(request.url.path)
        if found is None:
            return httpx.Response(404)
        cycle = datetime.strptime(found[1] + found[2], "%Y%m%d%H").replace(tzinfo=UTC)
        hour = int(found[3])
        if cycle in self.missing:
            return httpx.Response(404)
        idx, body = self.file(cycle, hour)
        if request.url.path.endswith(".idx"):
            return httpx.Response(200, content=idx)
        if cycle in self.missing_range:
            return httpx.Response(404)
        if self.whole_for_range:
            return httpx.Response(200, content=body)
        span = request.headers["range"].removeprefix("bytes=").split("-")
        start, end = int(span[0]), min(int(span[1]), len(body) - 1)
        return httpx.Response(
            206,
            content=body[start : end + 1],
            headers={"Content-Range": f"bytes {start}-{end}/{len(body)}"},
        )

    def get(self, url: str) -> bytes:
        """The stage-1 reader's whole-file GET (the job's ``Http.get``)."""
        response = self.handle(httpx.Request("GET", url))
        if response.status_code == httpx.codes.NOT_FOUND:
            raise blendwin.MissingFileError(url)
        return response.content

    def get_range(self, url: str, offset: int, length: int | None) -> bytes:
        """The stage-1 reader's range GET."""
        end = "" if length is None else str(offset + length - 1)
        request = httpx.Request("GET", url, headers={"Range": f"bytes={offset}-{end or 10**12}"})
        response = self.handle(request)
        if response.status_code == httpx.codes.NOT_FOUND:
            raise blendwin.MissingFileError(url)
        return response.content


@dataclass
class Api:
    """The contents API: ``files`` by path (``None``: a 404), each with an ETag; a request
    carrying that ETag gets a 304. ``fail`` paths answer 500. With ``hold``, each request waits
    until it is set."""

    files: dict[str, bytes | None] = field(default_factory=dict)
    fail: set[str] = field(default_factory=set)
    hold: threading.Event | None = None
    requests: list[httpx.Request] = field(default_factory=list)

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.hold is not None:
            self.hold.wait(HOLD_MOST_S)
        path = request.url.path.split("/contents/", 1)[1]
        if path in self.fail:
            return httpx.Response(500)
        body = self.files.get(path)
        if body is None:
            return httpx.Response(404)
        etag = f'"{hash(body) & 0xFFFFFF:06x}"'
        if request.headers.get("if-none-match") == etag:
            return httpx.Response(304, headers={"ETag": etag})
        return httpx.Response(200, content=body, headers={"ETag": etag})


def transport(bucket: Bucket, api: Api) -> httpx.MockTransport:
    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.github.com":
            return api.handle(request)
        return bucket.handle(request)

    return httpx.MockTransport(handle)


def zctas() -> zips.Zctas:
    """Four made-up ZIP code points: two near Chicago, one near New York, one near Denver."""
    return zips.Zctas(
        ("60601", "60602", "10001", "80202"),
        np.array([41.88, 41.70, 40.75, 39.75]),
        np.array([-87.62, -87.90, -73.99, -104.99]),
    )


DISTRICTS: Final = ("1700001", "1700002", "3600001", "0800001")


def directory(content: str = "content-1") -> trial_read.PassDirectory:
    """Six made-up schools of four districts (Illinois, Illinois, New York, Colorado); the
    last is a private school with no district."""
    lat = np.array([41.88, 41.71, 41.69, 40.74, 39.76, 41.87])
    lon = np.array([-87.63, -87.91, -87.89, -73.98, -104.98, -87.61])
    district = np.array([0, 1, 1, 2, 3, -1], dtype=np.int64)
    kind = np.array([0, 0, 0x02, 0, 0, 0x01], dtype=np.uint8)
    zones = (
        "America/Chicago",
        "America/Chicago",
        "America/Chicago",
        "America/New_York",
        "America/Denver",
        "America/Chicago",
    )
    return trial_read.pass_directory(content, DISTRICTS, lat, lon, district, kind, zones)


def serving(**changed: object) -> trial.ServingSettings:
    """The committed serving settings, with ``changed``."""
    found = trial.load_settings().serving
    return found.model_copy(update=changed)


def reader(  # noqa: PLR0913 - the hosts, the settings, the pins and the clock
    bucket: Bucket,
    api: Api,
    settings: trial.ServingSettings | None = None,
    *,
    rule: str = "r",
    model: str = "m",
    clock: Callable[[], float] = time.monotonic,
    token: str | None = "live-token",  # noqa: S107 - a made-up token for the fake host
) -> trial_read.TrialRead:
    """A pass reader on the fake bucket and API (the deadline client's own backend is the real
    one's only on the network: here the transport is the mock)."""

    def client(_budget: nbm.Budget) -> httpx.Client:
        return httpx.Client(transport=transport(bucket, api), follow_redirects=True)

    return trial_read.TrialRead(
        settings or serving(),
        rule=rule,
        model=model,
        live_repository=LIVE,
        live_token=token,
        code_repository=CODE,
        code_branch="main",
        code_token="code-token",  # noqa: S106 - a made-up token for the fake host
        client=client,
        zctas=zctas,
        clock=clock,
        sleep=lambda _s: None,
    )


def switch_bytes(served: str = "C", **changed: object) -> bytes:
    """A switch.json of the committed rule and model."""
    settings = trial.load_settings()
    state = trial.SwitchState(
        rule=trial.rule_sha256(settings),
        model=trial.model_sha256(settings),
        winter="2025-26",
        served=served,
        through=DAY - timedelta(days=1),
    )
    for name, value in changed.items():
        object.__setattr__(state, name, value)
    return state.to_bytes()


def api_with(switch: bytes | None, fits: bytes | None = None, config: bytes | None = None) -> Api:
    """The contents API holding the live switch and fits files and the code's trial.yaml."""
    files: dict[str, bytes | None] = {
        f"{trial_read.LIVE_PREFIX}/{trial_read.SWITCH}": switch,
        f"{trial_read.LIVE_PREFIX}/{trial_read.FITS}": fits,
        trial_read.CONFIG_IN_REPOSITORY: config,
    }
    return Api(files=files)


def held(values: Mapping[str, object]) -> dict[str, object]:
    """A copy (tests change one value at a time)."""
    return dict(values)

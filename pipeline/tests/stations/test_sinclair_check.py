"""The Sinclair page check, on made-up pages, lists and a made-up registry (all synthetic).

Every page here is in the form the stations' pages had on 2026-12-24; every address, key and
row is made up, and the server is an in-memory httpx transport.
"""

import base64
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.cli import main
from snowlight.sources.stations import cli as stations_cli
from snowlight.sources.stations import sinclair_check
from snowlight.sources.stations.http import USER_AGENT, ConditionalStore, PoliteClient, Timing
from snowlight.sources.stations.registry import (
    DEFAULT_REGISTRY_DIR,
    Registry,
    RegistryError,
    load_registry,
)
from snowlight.sources.stations.sinclair_check import Verdict

NOW = datetime(2026, 12, 24, 15, 0, tzinfo=UTC)
FRESH = "Thu, 24 Dec 2026 14:55:00 GMT"
FILES = "/resources/ftptransfer"
WRITER = "https://sbgcg.com/TickCore/Ross-Flow"
KEY = "not-a-real-key"
EMPTY = b'{\n  "generated": "2026-12-24T14:55:00Z",\n  "bladeQueryItem": []\n}'


def _page(frame: str) -> bytes:
    """A station's Next.js closings page whose embed frames ``frame``."""
    payload = f'NewsCustomPage_htmlEmbed__x\\",\\"html\\":\\"<iframe src=\'{frame}\'></iframe>\\"'
    return f'<html><script>self.x("{payload},\\"presentationKey\\"")</script></html>'.encode()


def _beside(name: str) -> bytes:
    """A display page whose script loads the file beside it."""
    script = f'const response = await fetch("./{name}", {{ cache: "no-store" }});'
    return f"<head><title>Closings Display</title></head><script>{script}</script>".encode()


LOADER = (
    b"<head><title>Closings Display</title></head><h1>Loading closings...</h1><script>"
    b'var parts = window.location.pathname.split("/").filter(Boolean);\n'
    b'var station = parts.length >= 2 ? parts[parts.length - 2] : "";\n'
    b'var url = "../../closings-output.php?station=" + encodeURIComponent(station) + '
    b'"&file=closings.html";\nfetch(url, { cache: "no-store" })</script>'
)
WRITTEN = (
    '<head><title>Closings Display</title></head><script>const encodedJsonUrl = "'
    + base64.b64encode(f"https://ticker.example.invalid/q?api_key={KEY}".encode()).decode()
    + '";\nlet jsonUrl = "";\njsonUrl = encodedJsonUrl ? atob(encodedJsonUrl) : "";</script>'
).encode()

SITES: dict[str, tuple[bytes, str]] = {
    # aaaa: the page frames the registered file, as most do (with a cache-busting query).
    "https://aaaa.test/weather/closings": (_page(f"{FILES}/aaaa/closings/closings.html?1"), ""),
    f"https://aaaa.test{FILES}/aaaa/closings/closings.html": (b"<html></html>", FRESH),
    # bbbb: the page frames a display page, whose script loads the registered file beside it.
    "https://bbbb.test/weather/closings": (_page(f"{FILES}/bbbb/closings/cham.html"), ""),
    f"https://bbbb.test{FILES}/bbbb/closings/cham.html": (_beside("cham.json"), FRESH),
    f"https://bbbb.test{FILES}/bbbb/closings/cham.json": (EMPTY, FRESH),
    # cccc: the same move, and the registry still names the old file, unwritten since.
    "https://cccc.test/weather/closings": (_page(f"{FILES}/cccc/closings/cham.html"), ""),
    f"https://cccc.test{FILES}/cccc/closings/cham.html": (_beside("cham.json"), FRESH),
    f"https://cccc.test{FILES}/cccc/closings/old.html": (
        b"<html></html>",
        "Thu, 19 Nov 2026 15:42:48 GMT",
    ),
    # dddd: the page frames the writer's page; its list is read as a source of its own.
    "https://dddd.test/weather/closings": (_page(f"{WRITER}/Stations/DDDD/closings.html?1"), ""),
    f"{WRITER}/Stations/DDDD/closings.html": (LOADER, FRESH),
    # (the page that names a list by its address was written long ago; the list was not)
    f"{WRITER}/closings-output.php?station=DDDD&file=closings.html": (
        WRITTEN,
        "Tue, 02 Dec 2025 18:06:12 GMT",
    ),
    f"https://dddd.test{FILES}/dddd/closings/old.html": (b"<html></html>", FRESH),
    # eeee: the writer's page for a station the registry does not know there.
    "https://eeee.test/weather/closings": (_page(f"{WRITER}/Stations/EEEE/closings.html"), ""),
    f"{WRITER}/Stations/EEEE/closings.html": (LOADER, FRESH),
    f"https://eeee.test{FILES}/eeee/closings/old.html": (b"<html></html>", FRESH),
    # ffff: the page frames its file still, and nobody has written it since July.
    "https://ffff.test/weather/closings": (_page(f"{FILES}/ffff/closings/closings.html"), ""),
    f"https://ffff.test{FILES}/ffff/closings/closings.html": (
        b"<html></html>",
        "Tue, 21 Jul 2026 13:15:27 GMT",
    ),
    # jjjj: the station changed its domain: the old page leads to the new one, and both serve
    # the list. The page shows it at an address the registry does not hold yet.
    "https://kkkk.test/weather/closings": (_page(f"{FILES}/jjjj/closings/closings.html"), ""),
    f"https://kkkk.test{FILES}/jjjj/closings/closings.html": (b"<html></html>", FRESH),
    f"https://jjjj.test{FILES}/jjjj/closings/closings.html": (b"<html></html>", FRESH),
    # gggg: a page that frames nothing; hhhh: a page that refuses (not listed here).
    "https://gggg.test/weather/closings": (_page("x").replace(b"iframe", b"div"), ""),
    f"https://gggg.test{FILES}/gggg/closings/closings.html": (b"<html></html>", FRESH),
}
LISTS = {
    "sinclair-aaaa": f"https://aaaa.test{FILES}/aaaa/closings/closings.html",
    "sinclair-bbbb": f"https://bbbb.test{FILES}/bbbb/closings/cham.json",
    "sinclair-cccc": f"https://cccc.test{FILES}/cccc/closings/old.html",
    "sinclair-dddd": f"https://dddd.test{FILES}/dddd/closings/old.html",
    "sinclair-dddd-ross": f"{WRITER}/closings-output.php?station=DDDD&file=closings.html",
    "sinclair-eeee": f"https://eeee.test{FILES}/eeee/closings/old.html",
    "sinclair-ffff": f"https://ffff.test{FILES}/ffff/closings/closings.html",
    "sinclair-gggg": f"https://gggg.test{FILES}/gggg/closings/closings.html",
    "sinclair-hhhh": f"https://hhhh.test{FILES}/hhhh/closings/closings.html",
    "sinclair-jjjj": f"https://jjjj.test{FILES}/jjjj/closings/closings.html",
}


class Server:
    """The made-up sites; ``hhhh.test`` refuses, ``jjjj.test``'s page is ``kkkk.test``'s now,
    and an address not listed is not there."""

    def __init__(self) -> None:
        self.asked: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        assert request.headers["User-Agent"] == USER_AGENT
        assert request.method == "GET"
        if request.url.path == "/robots.txt":
            return httpx.Response(200, content=b"User-agent: *\nDisallow: /resources/\n")
        self.asked.append(url)
        if request.url.host == "hhhh.test":
            return httpx.Response(403, content=b"blocked")
        if request.url.host == "jjjj.test" and request.url.path == "/weather/closings":
            return httpx.Response(301, headers={"Location": url.replace("jjjj.test", "kkkk.test")})
        found = SITES.get(url.split("?1", 1)[0])
        if found is None:
            return httpx.Response(404)
        body, written = found
        headers = {"Last-Modified": written} if written else {}
        return httpx.Response(200, content=body, headers=headers)


class Clock:
    """A clock that only the client's own waits move."""

    def __init__(self) -> None:
        self.waited = 0.0

    def now(self) -> datetime:
        return NOW + timedelta(seconds=self.waited)

    def monotonic(self) -> float:
        return self.waited

    def sleep(self, seconds: float) -> None:
        self.waited += seconds


def _registry(folder: Path) -> Registry:
    """A registry of the ten made-up sources (synthetic)."""
    platform = {
        "id": "sinclair",
        "name": "Synthetic",
        "operator": "Nobody",
        "adapter": "sinclair",
        "poll_minutes": 10,
        "terms": {"automated_access": "unread", "summary": "not read", "evidence": []},
        "notes": "synthetic test platform",
    }
    stations = []
    for name, data_url in LISTS.items():
        call = name.split("-")[1]
        page = f"https://{call}.test/weather/closings"
        if name.endswith("-ross"):
            page = f"{WRITER}/Stations/{call.upper()}/closings.html"
        stations.append(
            {
                "id": name,
                "platform": "sinclair",
                "call_sign": call.upper(),
                "name": "Synthetic",
                "market": "Synthetic",
                "dma": "Synthetic",
                "states": ["NY"],
                "counties": {"basis": "dma", "source": "synthetic", "fips": ["36001"]},
                "page_url": page,
                "data_url": data_url,
                "archive_urls": [],
                "poll_minutes": None,
                "status": "active",
                "evidence": "synthetic",
            }
        )
    folder.mkdir(exist_ok=True)
    text = yaml.safe_dump({"platform": platform, "stations": stations}, sort_keys=False)
    (folder / "sinclair.yaml").write_text(text, encoding="utf-8")
    return load_registry(folder)


def _client(server: Server, folder: Path, clock: Clock) -> PoliteClient:
    transport = httpx.MockTransport(server)
    return PoliteClient(
        httpx.Client(transport=transport, headers={"User-Agent": USER_AGENT}),
        ConditionalStore(folder / "cache"),
        timing=Timing(clock=clock.now, monotonic=clock.monotonic, sleep=clock.sleep),
        attempts=1,
    )


def test_each_page_is_told_by_the_list_it_shows(tmp_path: Path) -> None:
    server, clock = Server(), Clock()
    registry = _registry(tmp_path / "sources")
    checks = sinclair_check.run(registry, _client(server, tmp_path, clock))
    assert {check.station_id: check.verdict for check in checks} == {
        "sinclair-aaaa": Verdict.SHOWN,
        "sinclair-bbbb": Verdict.SHOWN,
        "sinclair-cccc": Verdict.MOVED,
        "sinclair-dddd": Verdict.OTHER,
        "sinclair-dddd-ross": Verdict.SHOWN,
        "sinclair-eeee": Verdict.MOVED,
        "sinclair-ffff": Verdict.SHOWN,
        "sinclair-gggg": Verdict.UNREAD,
        "sinclair-hhhh": Verdict.UNREAD,
        "sinclair-jjjj": Verdict.MOVED,
    }
    lines: list[str] = []
    assert not sinclair_check.report(checks, NOW, lines.append)
    assert lines == [
        f"shown  sinclair-aaaa: the page shows aaaa.test{FILES}/aaaa/closings/closings.html",
        f"shown  sinclair-bbbb: the page shows bbbb.test{FILES}/bbbb/closings/cham.json",
        f"moved  sinclair-cccc: the page shows cccc.test{FILES}/cccc/closings/cham.json, which no "
        f"source reads; registered cccc.test{FILES}/cccc/closings/old.html; "
        "not written for 34 days",
        "other  sinclair-dddd: the page shows sbgcg.com/TickCore/Ross-Flow/closings-output.php"
        "?station=DDDD, read as sinclair-dddd-ross; registered "
        f"dddd.test{FILES}/dddd/closings/old.html",
        "shown  sinclair-dddd-ross: the page shows sbgcg.com/TickCore/Ross-Flow/"
        "closings-output.php?station=DDDD",
        "moved  sinclair-eeee: the page shows sbgcg.com/TickCore/Ross-Flow/closings-output.php"
        "?station=EEEE, which no source reads; registered "
        f"eeee.test{FILES}/eeee/closings/old.html",
        f"shown  sinclair-ffff: the page shows ffff.test{FILES}/ffff/closings/closings.html; "
        "not written for 156 days",
        "unread sinclair-gggg: the page's closings embed frames no list file; registered "
        f"gggg.test{FILES}/gggg/closings/closings.html",
        f"unread sinclair-hhhh: the page: HTTP 403; registered hhhh.test{FILES}/hhhh/closings/"
        "closings.html; the registered list: HTTP 403",
        f"moved  sinclair-jjjj: the page shows kkkk.test{FILES}/jjjj/closings/closings.html, which "
        f"no source reads; registered jjjj.test{FILES}/jjjj/closings/closings.html",
        "10 pages: 4 shown, 1 other, 3 moved, 2 unread; 2 registered lists not written for 30 days "
        "or more",
    ]
    # Each address is asked once, a host that refused is left alone after that one answer, and
    # one host's requests start at least five seconds apart (sbgcg.com was asked three times,
    # each other host at most three).
    assert len(server.asked) == len(set(server.asked))
    assert [url for url in server.asked if "hhhh" in url] == ["https://hhhh.test/weather/closings"]
    assert clock.waited >= 10.0


def test_no_line_holds_a_key_or_the_address_a_page_encodes(tmp_path: Path) -> None:
    server = Server()
    registry = _registry(tmp_path / "sources")
    checks = sinclair_check.run(registry, _client(server, tmp_path, Clock()))
    lines: list[str] = []
    sinclair_check.report(checks, NOW, lines.append)
    said = "\n".join(lines) + repr(checks)
    assert KEY not in said
    assert "ticker.example.invalid" not in said
    assert not any("ticker" in url for url in server.asked)
    keyed = f"https://x.test/list.json?api_key={KEY}&station=X"
    assert sinclair_check.shown_address(keyed) == "x.test/list.json?station=X"


def test_a_list_the_page_shows_and_nobody_can_read_is_unread(tmp_path: Path) -> None:
    server = Server()
    registry = _registry(tmp_path / "sources")
    kept = SITES.pop(LISTS["sinclair-aaaa"])
    old = SITES.pop(LISTS["sinclair-cccc"])
    try:
        only = ["sinclair-aaaa", "sinclair-cccc"]
        checks = sinclair_check.run(registry, _client(server, tmp_path, Clock()), only)
    finally:
        SITES[LISTS["sinclair-aaaa"]] = kept
        SITES[LISTS["sinclair-cccc"]] = old
    assert [(check.verdict, check.refused) for check in checks] == [
        (Verdict.UNREAD, "HTTP 404"),
        (Verdict.MOVED, "HTTP 404"),  # what a move often leaves behind: still a move
    ]


@pytest.mark.parametrize(
    ("url", "text", "loads"),
    [
        (f"{WRITER}/Stations/ABCD/closings.html", LOADER.decode(),
         f"{WRITER}/closings-output.php?station=ABCD&file=closings.html"),
        ("https://a.test/x/show.html", _beside("list.json").decode(), "https://a.test/x/list.json"),
        ("https://a.test/x/out.php?station=A", WRITTEN.decode(),
         "https://a.test/x/out.php?station=A"),
        # Not a display page, and a display page that names no list it can be followed to.
        ("https://a.test/x/show.html", 'fetch("./list.json")', None),
        ("https://a.test/x/show.html", "<title>Closings Display</title>", None),
    ],
    ids=["writer", "beside", "encoded", "other-page", "no-list"],
)  # fmt: skip
def test_what_a_display_page_loads(url: str, text: str, loads: str | None) -> None:
    assert sinclair_check.display_loads(url, text) == loads


def test_the_command_checks_only_the_stations_named(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    server = Server()
    folder = tmp_path / "sources"
    _registry(folder)
    # The command's own client, on the made-up sites and a clock its waits move.
    monkeypatch.setattr(
        stations_cli, "PoliteClient", lambda _http, store: _client(server, store.root, Clock())
    )
    monkeypatch.setattr(stations_cli, "system_clock", lambda: NOW)
    command = ["stations", "--registry", str(folder), "sinclair-check"]
    command += ["--cache-dir", str(tmp_path / "cache"), "--only"]
    assert main([*command, "sinclair-aaaa"]) == 0
    assert "1 pages: 1 shown, 0 other, 0 moved, 0 unread" in capsys.readouterr().out
    assert main([*command, "sinclair-gggg"]) == 1
    capsys.readouterr()
    assert main([*command, "sinclair-zzzz"]) == 1
    assert "no active Sinclair station with a page: sinclair-zzzz" in capsys.readouterr().err
    assert {httpx.URL(url).host for url in server.asked} == {"aaaa.test", "gggg.test"}


def test_every_active_sinclair_station_can_be_checked(tmp_path: Path) -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    mine = [s for s in registry.active() if s.platform == sinclair_check.PLATFORM]
    assert mine
    assert all(station.page_url and station.data_url for station in mine)
    with pytest.raises(RegistryError, match="gray-kctv"):
        sinclair_check.run(registry, _never(tmp_path), ["gray-kctv"])


def _never(folder: Path) -> PoliteClient:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise AssertionError(f"asked {request.url.host}")

    return PoliteClient(
        httpx.Client(transport=httpx.MockTransport(refuse)), ConditionalStore(folder)
    )

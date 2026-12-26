"""The registry files of part 3b: Sinclair, Allen, Cox, Graham, Hubbard and the regional lists.

Every platform file loads, names an adapter that exists, records its terms (with the
owner's decision where they forbid automated reading), and gives each active station
a poll URL, counties on a stated basis and robots.txt verdicts. Archived captures of
every URL a station uses map back to that station.
"""

import pytest

from snowlight.sources.stations import archive
from snowlight.sources.stations.adapters import AdapterRegistry, load_adapter
from snowlight.sources.stations.registry import (
    DEFAULT_REGISTRY_DIR,
    AccessPolicy,
    CountyBasis,
    StationStatus,
    load_registry,
)

PLATFORMS = (
    "allen",
    "blox",
    "cox",
    "delaware",
    "eventdelay",
    "graham",
    "hcoe",
    "heritage",
    "hubbard",
    "kvrr",
    "lockwood",
    "ncpr",
    "news12",
    "radio",
    "riba",
    "santacruzcoe",
    "sinclair",
    "spectrum",
    "station-articles",
    "townsquare",
    "weatherthreat",
    "whdh",
    "wibx",
    "wral",
    "wtop",
    "wveis",
)
REGISTRY = load_registry()
MINE = [s for s in REGISTRY.stations.values() if s.platform in PLATFORMS]
ACTIVE = [s for s in MINE if s.status is StationStatus.ACTIVE]


def test_every_platform_file_is_present_and_names_a_real_adapter() -> None:
    assert set(PLATFORMS) <= set(REGISTRY.platforms)
    names = AdapterRegistry(DEFAULT_REGISTRY_DIR)
    for platform in PLATFORMS:
        adapter = REGISTRY.platforms[platform].adapter
        assert adapter in names
        assert callable(load_adapter(adapter))


def test_station_counts() -> None:
    by_platform = {p: [s for s in MINE if s.platform == p] for p in PLATFORMS}
    active = {p: sum(s.status is StationStatus.ACTIVE for s in by_platform[p]) for p in PLATFORMS}
    assert active == {
        "allen": 7,
        "blox": 11,
        "cox": 6,
        "delaware": 1,
        "eventdelay": 1,
        "graham": 2,
        "hcoe": 1,
        "heritage": 1,
        "hubbard": 6,
        "kvrr": 1,
        "lockwood": 1,
        "ncpr": 1,
        "news12": 7,
        "radio": 1,
        "riba": 1,
        "santacruzcoe": 1,
        "sinclair": 37,
        "spectrum": 11,
        "station-articles": 3,
        "townsquare": 1,
        "weatherthreat": 2,
        "whdh": 1,
        "wibx": 1,
        "wral": 1,
        "wtop": 1,
        "wveis": 3,
    }


@pytest.mark.parametrize("platform", PLATFORMS)
def test_terms_are_recorded_and_forbidding_terms_carry_the_owner_decision(platform: str) -> None:
    terms = REGISTRY.platforms[platform].terms
    assert terms.automated_access is not AccessPolicy.UNREAD
    assert terms.evidence
    assert terms.pollable
    if terms.automated_access is AccessPolicy.FORBIDDEN:
        assert terms.owner_decision is not None
        assert str(terms.owner_decision.decided_on) == "2026-09-25"


def test_forbidding_platforms_are_the_ones_whose_terms_say_so() -> None:
    forbidden = {
        p
        for p in PLATFORMS
        if REGISTRY.platforms[p].terms.automated_access is AccessPolicy.FORBIDDEN
    }
    assert forbidden == {
        "blox",
        "eventdelay",
        "sinclair",
        "station-articles",
        "townsquare",
        "weatherthreat",
        "whdh",
        "wibx",
    }


@pytest.mark.parametrize("station", ACTIVE, ids=[s.id for s in ACTIVE])
def test_active_stations_have_counties_and_robots_verdicts(station: object) -> None:
    from snowlight.sources.stations.registry import Station  # noqa: PLC0415

    assert isinstance(station, Station)
    assert station.poll_url is not None
    assert station.counties is not None
    if station.id == "blox-wboc":
        # The counties its site's own menu names, more than its market's.
        assert station.counties.basis is CountyBasis.OBSERVED
        assert station.dma is not None
        assert station.dma in station.counties.source
        assert "Local News menu" in station.counties.source
    elif station.platform == "station-articles":
        # The counties whose districts its own articles named, and no others of its market.
        assert station.counties.basis is CountyBasis.OBSERVED
        assert "read 2026-12-26" in station.counties.source
    elif station.counties.basis is CountyBasis.DMA:
        assert station.dma is not None
        assert station.dma in station.counties.source
    elif station.counties.basis is CountyBasis.DISTRICT:
        # The county offices' lists (Santa Cruz, Humboldt) speak for their counties' districts.
        assert station.platform in {"santacruzcoe", "hcoe"}
        assert station.leaids
        assert "NCES CCD 2024-25 school directory" in station.counties.source
    else:
        assert station.counties.basis is CountyBasis.STATE
        assert station.dma is None
        assert len(station.states) == 1
        assert len({fips[:2] for fips in station.counties.fips}) == 1
    urls = {url for url in (station.page_url, station.data_url) if url}
    assert {check.url for check in station.robots} == urls


def test_statewide_lists_cover_their_whole_state() -> None:
    counts = {
        s.id: (s.states, len(s.counties.fips))
        for s in MINE
        if s.counties is not None and s.counties.basis is CountyBasis.STATE
    }
    assert counts == {
        "delaware-doe": (("DE",), 3),
        "riba-statewide": (("RI",), 5),
        "townsquare-wkxw": (("NJ",), 21),
        "wveis-charter": (("WV",), 55),
        "wveis-private": (("WV",), 55),
        "wveis-statewide": (("WV",), 55),
    }


def test_robots_disallowed_files_are_recorded_not_skipped() -> None:
    wham = REGISTRY.stations["sinclair-wham"]
    verdicts = {check.url: check.allowed for check in wham.robots}
    assert verdicts[wham.page_url or ""] is True
    assert verdicts[wham.data_url or ""] is False
    assert wham.status is StationStatus.ACTIVE


def test_archived_captures_map_to_their_station() -> None:
    index = archive.station_index(REGISTRY)
    for station in ACTIVE:
        for url in (station.page_url, station.data_url, *station.archive_urls):
            if url:
                assert index[archive.url_key(url)].id == station.id, (station.id, url)


def test_region_and_media_id_queries_keep_lists_apart() -> None:
    index = archive.station_index(REGISTRY)
    news12 = "https://itv.news12.com/school_closings/closings.jsp?region="
    assert index[archive.url_key(news12 + "LI")].id == "news12-li"
    assert index[archive.url_key(news12 + "BK&x=1")].id == "news12-bk"
    wt = "https://wt3.weatherthreat.com/wt_list/viewClosings.php?media_id=kneb&t=1&server=wt3"
    # Another WeatherThreat server holds the same list at another host: not this station's URL.
    assert archive.url_key(wt) not in index
    wt1 = "https://wt1.weatherthreat.com/wt_list/viewClosings.php?media_id=ntv&t=17&plugin=1"
    assert index[archive.url_key(wt1)].id == "weatherthreat-ntv"
    assert archive.url_key(wt1) == "wt1.weatherthreat.com/wt_list/viewClosings.php?media_id=ntv"


ROSS_FLOW = "https://sbgcg.com/TickCore/Ross-Flow"
MOVED_2026_12_24 = {
    "sinclair-wcyb": (
        "https://wcyb.com/resources/ftptransfer/wcyb/closings/Schools.html",
        "https://wcyb.com/resources/ftptransfer/wcyb/closings/cham-closings.json",
    ),
    "sinclair-wlos": (
        "https://wlos.com/resources/ftptransfer/wlos/closings/schoolclosing.html",
        "https://wlos.com/resources/ftptransfer/wlos/closings/cham-closings.json",
    ),
    "sinclair-wtov": (
        "https://wtov9.com/resources/ftptransfer/wtov/closings/closings.html",
        "https://wtov9.com/resources/ftptransfer/wtov/closings/cham-closings.json",
    ),
    "sinclair-wstm": (
        "https://cnycentral.com/resources/ftptransfer/wstm/closings/closings.htm",
        f"{ROSS_FLOW}/closings-output.php?station=WSTM&file=closings.html",
    ),
}
"""Sinclair lists whose pages showed a new address on 2026-12-24: the old one and the new."""


@pytest.mark.parametrize(("station_id", "urls"), MOVED_2026_12_24.items())
def test_a_moved_sinclair_list_is_read_where_its_page_shows_it(
    station_id: str, urls: tuple[str, str]
) -> None:
    old, new = urls
    station = REGISTRY.stations[station_id]
    assert station.status is StationStatus.ACTIVE
    assert station.data_url == new
    (former,) = station.former_urls
    assert former.url == old
    assert "framed it" in former.evidence
    assert {old, new} <= set(station.archive_urls)
    assert "Moved 2026-12-24 (piece SINCLAIR-MOVED): " in station.evidence
    check = station.page_check
    assert check is not None
    assert (check.page, str(check.checked_at.date())) == (station.page_url, "2026-12-24")
    assert new in check.loads
    assert old not in check.loads
    assert {str(robots.checked_at.date()) for robots in station.robots} == {"2026-12-24"}


def test_krcg_has_both_its_lists() -> None:
    kept, shown = (REGISTRY.stations[name] for name in ("sinclair-krcg", "sinclair-krcg-ross"))
    assert kept.data_url == "https://krcgtv.com/resources/ftptransfer/krcg/closings/WebClose.htm"
    assert shown.data_url == f"{ROSS_FLOW}/closings-output.php?station=KRCG&file=closings.html"
    assert {kept.status, shown.status} == {StationStatus.ACTIVE}
    assert (kept.call_sign, kept.dma, kept.counties) == (shown.call_sign, shown.dma, shown.counties)
    # One script writes WSTM's and KRCG's lists: only the station its query names tells them apart.
    index = archive.station_index(REGISTRY)
    assert index[archive.url_key(shown.data_url)].id == "sinclair-krcg-ross"
    wstm = REGISTRY.stations["sinclair-wstm"]
    assert index[archive.url_key(wstm.data_url or "")].id == "sinclair-wstm"


SECOND_LISTS_2026_12_24 = {
    "blox-komu": (
        "sinclair-krcg",
        "https://www.komu.com/weather/closings/",
        "https://www.komu.com/app/closings.xml",
    ),
    "blox-wisc": (
        "allen-wkow",
        "https://www.channel3000.com/weather/school-closings/",
        "https://www.channel3000.com/app/school-closings/closings.xml",
    ),
    "blox-wkbt": (
        "allen-wxow",
        "https://www.news8000.com/weather/school-closings",
        "https://www.news8000.com/app/bticlosings/WKBT-closings-C.xml",
    ),
}
"""Further lists of snowy markets: the list each stands beside, its page, its file."""


@pytest.mark.parametrize(("station_id", "beside"), SECOND_LISTS_2026_12_24.items())
def test_a_second_list_covers_the_first_ones_counties(
    station_id: str, beside: tuple[str, str, str]
) -> None:
    first, page, file = beside
    station, other = REGISTRY.stations[station_id], REGISTRY.stations[first]
    assert (station.status, other.status) == (StationStatus.ACTIVE, StationStatus.ACTIVE)
    assert station.call_sign != other.call_sign
    assert (station.dma, station.market, station.states) == (other.dma, other.market, other.states)
    assert station.counties == other.counties
    # The station's own page loads the file we read.
    assert (station.page_url, station.data_url, station.archive_urls) == (page, file, (page, file))
    assert [(item.url, item.loaded_by) for item in station.list_files] == [(file, "script")]
    assert {str(robots.checked_at.date()) for robots in station.robots} == {"2026-12-24"}
    for url in (page, file):
        assert f"Live read of {url} 2026-12-24T" in station.evidence
    # The terms its own site shows are kept with the platform's.
    origin = page.split("/", 3)[2]
    terms = {item.url: item.read_at for item in REGISTRY.platforms["blox"].terms.evidence}
    assert str(terms[f"https://{origin}/site/terms.html"].date()) == "2026-12-24"


def test_wbocs_page_covers_its_markets_counties_and_six_around_them() -> None:
    station, coast = REGISTRY.stations["blox-wboc"], REGISTRY.stations["blox-wrde"]
    assert (station.status, station.dma) == (StationStatus.ACTIVE, coast.dma)
    assert station.states == ("DE", "MD", "VA")
    assert station.counties is not None
    assert coast.counties is not None
    assert set(station.counties.fips) - set(coast.counties.fips) == {
        "10001",
        "24011",
        "24019",
        "24035",
        "24041",
        "51001",
    }
    assert set(coast.counties.fips) < set(station.counties.fips)
    # The page holds the list itself.
    page = "https://www.wboc.com/closings/"
    assert (station.poll_url, station.data_url, station.archive_urls) == (page, None, (page,))
    assert station.list_files == ()
    assert f"Live read of {page} 2026-12-24T" in station.evidence
    terms = {item.url: item.excerpt for item in REGISTRY.platforms["blox"].terms.evidence}
    assert any(
        "automated scripts" in text for text in terms["https://www.wboc.com/site/terms.html"]
    )


def test_list_files_are_archive_urls_and_the_poller_reads_the_file() -> None:
    for station in ACTIVE:
        for item in station.list_files:
            assert item.url in station.archive_urls
    assert REGISTRY.stations["sinclair-katv"].data_url == (
        "https://sbgcg.com/Ticker/Stations/KATV/closings.html"
    )
    # The Chameleon key the display page carries is never written into the registry.
    assert all("api_key" not in url for s in MINE for url in s.archive_urls)
    text = (DEFAULT_REGISTRY_DIR / "sinclair.yaml").read_text(encoding="utf-8")
    assert text.count("api_key=") == text.count("api_key=(key)")

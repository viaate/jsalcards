"""The station registry: the real files in config/sources/ and the loader's checks."""

import json
import re
from pathlib import Path

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]
from pydantic import ValidationError

from snowlight.sources.stations.adapters import ADAPTERS
from snowlight.sources.stations.fetch import skip_reason
from snowlight.sources.stations.registry import (
    _YAML_LOADER,
    DEFAULT_REGISTRY_DIR,
    AccessPolicy,
    CountyBasis,
    PlatformFile,
    Registry,
    RegistryError,
    Station,
    StationStatus,
    dump_platform_file,
    load_registry,
)

GRAY_EXPORT = re.compile(
    r"^https://s3\.amazonaws\.com/grayfilestore-[a-z0-9]+/closingsData/closings_[A-Z0-9]+\.json$"
)


def test_real_registry_loads_and_names_known_adapters() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    registry.check_adapters(ADAPTERS)
    assert {"gray", "hearst"} <= set(registry.platforms)


def test_every_gray_export_is_registered() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    gray = [s for s in registry.stations.values() if s.platform == "gray" and s.export_url]
    # The 123 exports the research verified, WBBJ's (an archived capture of it), KATC's
    # (read live in round 2) and WFLX's (its data_url until it was retired on 2026-11-12,
    # kept so its archived pages still follow it), each kept as its station's export_url.
    assert len(gray) == 126
    assert all(s.export_url and GRAY_EXPORT.match(s.export_url) for s in gray)
    assert all(s.export_url in s.archive_urls for s in gray)
    assert len({s.export_url for s in gray}) == 126
    missing = [s for s in registry.stations.values() if s.status is StationStatus.NO_ENDPOINT]
    assert {s.call_sign for s in missing if s.platform == "gray"} >= {"WAAY", "WDRB", "WREX"}
    assert "arc-site=wbbj" in registry.stations["gray-wbbj"].evidence
    assert "Fusion.arcSite" in registry.stations["gray-katc"].evidence
    kytv = registry.stations["gray-kytv"]
    assert kytv.export_url == (
        "https://s3.amazonaws.com/grayfilestore-ky3/closingsData/closings_KY3.json"
    )
    assert kytv.data_url == kytv.export_url


RECHECKED_2026_11_11 = {"gray-kmvt", "gray-wtoc", "gray-wwsb"}
"""Stations whose lists were last written before the last winter, their pages opened again
on 2026-11-11 (piece GRAY-STALE-RELOCATE): each still loads the same export, and no weather
that closes schools has come to its market since that write, so the list is idle, not dead."""

RETIRED_2026_11_12 = {
    "gray-kgns", "gray-kjct", "gray-kkco", "gray-kplc", "gray-wafb", "gray-wcjb", "gray-wcsc",
    "gray-wect", "gray-wflx", "gray-wjhg", "gray-wvue",
    "abc-owned-kabc", "abc-owned-kfsn", "abc-owned-kgo",
    "scripps-wtvq",
}  # fmt: skip
"""Sources retired on 2026-11-12 (piece GRAY-STALE-RELOCATE): fourteen whose pages still load a
list that weather closing schools in their markets passed by unwritten (dead, not idle), and
WTVQ, whose site now redirects to LEX18."""
RETIRED_NOTE = re.compile(r"Retired (\d{4}-\d{2}-\d{2}) \(piece [A-Z0-9-]+\): ")
RECHECK = re.compile(
    r"re-check [^;]+? by (\d{4}-\d{2}-\d{2}) \(queue: docs/research/firsthand/gaps\.md, "
    r"'Retired lists to re-check'\)",
    re.IGNORECASE,
)
"""A retired source is never read again by itself, so it names the day it is looked at again by
hand and the queue that holds it. A re-check that finds the list still unwritten names the next
day after its own note, so the last such sentence names the day the queue holds."""
RECHECKED = re.compile(r"Re-checked (\d{4}-\d{2}-\d{2}) \(piece [A-Z0-9-]+\): ")
SUCCESSOR = re.compile(r"is read live as ([a-z0-9-]+) since (\d{4}-\d{2}-\d{2})")
"""A retired source whose list a re-check found at a new address that another source reads (the
same list on the station's new platform) names that source and the day, and leaves the queue. A
source retired because its list was found there names it, dated by its retirement, and is never
queued."""
SHOWN_BY = re.compile(r"closings are ([a-z0-9-]+)'s, read once as \1(?![a-z0-9-])")
"""A retired source whose station's new page shows another station's list (the page's module is
filled from that station's feed) names the source that reads it and leaves the queue too; the
station's own entry on the new platform names the same source and has no endpoint, so the list
is read once."""
LEFT_GRAY_2026_12_07 = {"gray-kjct", "gray-kkco"}
"""Grand Junction: by 2026-12-07 KKCO's and KJCT's sites were Scripps' own, so neither page loads
a Gray export any more."""
RETIRED_2026_12_07 = {"gray-kktv", "gray-kmvt"}
"""Sources retired on 2026-12-07 (piece KKTV-KMVT): KKTV's and KMVT's sites are Scripps' own, so no
page of either station loads its Gray export. KKTV's Scripps closings page shows KOAA's list, read
as scripps-koaa; KMVT's site has no closings page."""
MOVED_2026_12_07 = {"gray-kkco": "scripps-kkco"}
"""KKCO's closings address leads to its Scripps closings module, read live as scripps-kkco. KJCT's
site has no closings page, and its Gray page's list (KKCO's export) is not shown to be the one
KKCO's Scripps page shows for it, so gray-kjct stays in the queue; KMVT's site has none either, so
gray-kmvt goes into it."""
SHOWN_2026_12_07 = {"gray-kktv": "scripps-koaa"}
"""KKTV's Scripps closings page holds one closings module filled from KOAA's feed (its datasource,
read 2026-12-07T18:49:51Z, is the one KOAA's page names), so its list is read as scripps-koaa."""
MOVED_2026_12_22 = {
    "finalsite-desoto-fl": "apptegy-desoto-fl",
    "nisd-northside-tx": "apptegy-northside-tx",
}
"""Two districts whose sites moved to Apptegy (piece SOURCE-ALERT): each homepage is read as an
Apptegy source of the same district, its earlier captures in the form they had."""
RETIRED_2026_12_24 = {"sinclair-wkef"}
"""WKEF's list (piece SINCLAIR-MOVED): its page still frames the file, last written in July while
the market's other two lists lit closings on three December days."""
RECHECK_QUEUE = DEFAULT_REGISTRY_DIR.parents[2] / "docs/research/firsthand/gaps.md"
THIN_VERDICT = "it rests on one closure event, and that event is a warning, not an observed closure"


def _recheck_queue() -> list[tuple[str, str]]:
    """The (source, re-check day) rows of the queue, in its order."""
    text = RECHECK_QUEUE.read_text(encoding="utf-8")
    section = text.split("\n## Retired lists to re-check (", 1)[1].split("\n## ", 1)[0]
    rows = re.findall(r"^\| \d+ \| `([a-z0-9-]+)` \| (\d{4}-\d{2}-\d{2}) \|", section, re.M)
    orders = [int(n) for n in re.findall(r"^\| (\d+) \| `", section, re.M)]
    assert orders == list(range(1, len(rows) + 1))
    return rows


def test_every_active_gray_station_reads_the_list_its_page_loads() -> None:
    """The live data_url is the list the station's page loaded in a browser check."""
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    gray = [s for s in registry.active() if s.platform == "gray"]
    # 119 before 2026-11-12, when 11 dead lists were retired, and 108 until 2026-12-07, when the
    # two whose sites had left Gray's platform were retired too.
    assert len(gray) == 106
    assert {s.id for s in gray} >= RECHECKED_2026_11_11 - RETIRED_2026_12_07
    assert not {s.id for s in gray} & RETIRED_2026_12_07
    for station in gray:
        check = station.page_check
        assert check is not None, station.id
        assert station.data_url in check.loads, station.id
        day = "2026-11-11" if station.id in RECHECKED_2026_11_11 else "2026-09-26"
        assert check.checked_at.isoformat().startswith(day), station.id
        assert station.page_url is not None, station.id
    stations = registry.stations
    framed = {
        "gray-wfsb": "https://webpubcontent.gray.tv/wfsb/xml/WFSBclosings.html",
        "gray-wggb": "https://webpubcontent.gray.tv/wggb/xml/WMNclosings.html",
        "gray-wlfi": "https://webpubcontent.gray.tv/wlfi/closings/WLFI_schools26.HTM",
        "gray-wlio": "https://webpubcontent.gray.tv/wlio/Closings/closings.html",
        "gray-wthi": "https://webpubcontent.gray.tv/wthi/closings/closings.html",
        "gray-wand": "https://webpubcontent.gray.tv/wand/bti/closings.html",
        "gray-wjrt": "https://ftp2.wjrt.com/school_closings/wjrtclosings.html",
        "gray-kake": "https://www.kake.com/app/closings/closings.xml",
    }
    for station_id, url in framed.items():
        station = stations[station_id]
        assert station.data_url == url, station_id
        assert url in {item.url for item in station.list_files}, station_id
        assert station.export != url  # the archive reader still follows to the export
    wfsb = stations["gray-wfsb"].page_check
    assert wfsb is not None
    assert "First Church/Christ Cong-E Haddam" in wfsb.shows
    # Pages that load a sister station's export (KJCT's loaded KKCO's until both were retired).
    assert stations["gray-ksnb"].data_url == stations["gray-koln"].data_url
    assert stations["gray-ktre"].data_url == stations["gray-kltv"].data_url
    # No page of their own, or a page that loads no list: no endpoint, with the check.
    for station_id in (
        "gray-kevn", "gray-kmot", "gray-kqcd", "gray-kumv", "gray-kspr", "gray-ktvk",
        "gray-kold", "gray-kvvu", "gray-kcwy", "gray-kgwn", "gray-wevv", "gray-wpga",
    ):  # fmt: skip
        station = stations[station_id]
        assert station.status is StationStatus.NO_ENDPOINT, station_id
        assert "Page check 2026-09-26" in station.evidence, station_id
    assert "HTTP 502" in stations["gray-wevv"].evidence


def _reader(
    registry: Registry,
    station: Station,
    note: re.Match[str],
    *,
    days: list[str],
    checked: list[str],
) -> tuple[str, str] | None:
    """The source a retired station names as reading its list live now, checked, and how: "moved"
    (the same station's source on its new platform) or "shown" (another station's source, whose
    list the station's new page shows); None if none.

    That source is active and covers every county this one did. A move is dated by the last
    re-check, which came after the day the retirement named; a source retired because its list
    was found there is dated by its retirement, and names no re-check day and no re-check. A list
    shown by another station's page is named by the retirement, with no re-check day, or by a
    re-check after the last day named; the station's own entry on the new platform has no
    endpoint and names the same source.
    """
    successor = SUCCESSOR.search(station.evidence, note.end())
    shown = SHOWN_BY.search(station.evidence, note.end())
    if successor is None and shown is None:
        return None
    assert successor is None or shown is None, station.id
    if successor is not None:
        if checked:
            assert days, station.id
            assert successor.group(2) == checked[-1], station.id
            assert days[-1] <= checked[-1], station.id
        else:
            assert successor.group(2) == note.group(1), station.id
            assert not days, station.id
        kind, reader = "moved", registry.stations[successor.group(1)]
        assert reader.call_sign == station.call_sign, station.id
        assert reader.platform != station.platform, station.id
    else:
        assert shown is not None
        assert not days or (checked and days[-1] <= checked[-1]), station.id
        kind, reader = "shown", registry.stations[shown.group(1)]
        assert reader.call_sign != station.call_sign, station.id
        (own,) = [
            other
            for other in registry.stations.values()
            if other.call_sign == station.call_sign and other.platform != station.platform
        ]
        assert own.status is StationStatus.NO_ENDPOINT, own.id
        assert (own.page_url, own.data_url, own.archive_urls) == (None, None, ()), own.id
        named = SHOWN_BY.search(own.evidence)
        assert named is not None, own.id
        assert named.group(1) == reader.id, own.id
    assert reader.status is StationStatus.ACTIVE, station.id
    assert station.counties is not None, station.id
    assert reader.counties is not None, station.id
    assert set(station.counties.fips) <= set(reader.counties.fips), station.id
    return kind, reader.id


def test_retired_sources_keep_their_reason_and_their_archive() -> None:
    """A retired source has no endpoint, says when and why, names when to look again, and keeps
    the addresses its earlier captures are read under (a Gray one, the export it followed)."""
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    retired = {}
    rechecks = {}
    read_as: dict[str, dict[str, str]] = {"moved": {}, "shown": {}}
    for station in registry.stations.values():
        note = RETIRED_NOTE.search(station.evidence)
        if note is None:
            continue
        retired[station.id] = note.group(1)
        assert station.status is StationStatus.NO_ENDPOINT, station.id
        assert (station.page_url, station.data_url, station.page_check) == (None, None, None)
        assert station.archive_urls, station.id
        if station.platform == "gray":
            assert station.export in station.archive_urls, station.id
        # Every day it names is later than the one before, the first later than its retirement.
        days = [found.group(1) for found in RECHECK.finditer(station.evidence, note.end())]
        assert days == sorted(set(days)), station.id
        assert all(day > note.group(1) for day in days), station.id
        checked = [found.group(1) for found in RECHECKED.finditer(station.evidence, note.end())]
        assert checked == sorted(set(checked)), station.id
        assert all(day > note.group(1) for day in checked), station.id
        reader = _reader(registry, station, note, days=days, checked=checked)
        if reader is not None:
            read_as[reader[0]][station.id] = reader[1]
            continue
        assert days, station.id
        if checked:
            assert days[-1] > checked[-1], station.id  # the re-check named the next day
        rechecks[station.id] = days[-1]
    assert {k for k, day in retired.items() if day == "2026-11-12"} == RETIRED_2026_11_12
    assert {k for k, day in retired.items() if day == "2026-12-07"} == RETIRED_2026_12_07
    assert {k for k, day in retired.items() if day == "2026-12-22"} == set(MOVED_2026_12_22)
    assert {k for k, day in retired.items() if day == "2026-12-24"} == RETIRED_2026_12_24
    moved = {**MOVED_2026_12_07, **MOVED_2026_12_22}
    assert read_as == {"moved": moved, "shown": SHOWN_2026_12_07}
    # Every retired source whose list is not read elsewhere is in the re-check queue once, under
    # the last day its entry names, and the verdicts that rest on one warning event come first,
    # then the rest by re-check day.
    queue = _recheck_queue()
    assert dict(queue) == rechecks
    assert len(queue) == len(rechecks)
    thin = [THIN_VERDICT in registry.stations[source].evidence for source, _ in queue]
    assert thin == sorted(thin, reverse=True)
    assert [source for source, _ in queue][: sum(thin)] == ["gray-kgns", "abc-owned-kgo"]
    rest = [day for (_, day), first in zip(queue, thin, strict=True) if not first]
    assert rest == sorted(rest)


def test_every_queued_entry_has_room_for_its_next_note() -> None:
    """Every queued entry keeps room under the registry's cap on evidence notes for the dated note
    its next re-check adds: as long as its own last re-check note (the next one records the same
    look at the same list), or, before its first re-check, as long as the longest last re-check
    note in the queue. The re-check notes of 2026-12-07 ran 707 to 1026 characters."""
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    queued = [registry.stations[source] for source, _day in _recheck_queue()]
    last_notes = {}
    for station in queued:
        starts = [found.start() for found in RECHECKED.finditer(station.evidence)]
        if starts:
            last_notes[station.id] = len(station.evidence) - starts[-1]
    longest = max(last_notes.values())
    for station in queued:
        room = last_notes.get(station.id, longest)
        grown = station.model_copy(update={"evidence": station.evidence + "x" * room})
        Station.model_validate_json(grown.model_dump_json())  # raises past the cap
    over = queued[0].model_copy(update={"evidence": "x" * 4001})
    with pytest.raises(ValidationError):
        Station.model_validate_json(over.model_dump_json())


def test_the_retired_lists_were_rechecked_on_2026_12_07() -> None:
    """The re-check due by 2026-12-01 found every list unwritten (each Gray export's write time
    and its page's GSync count recorded), KKCO's list at its Scripps closings module, and
    wtvq.com still redirecting to LEX18."""
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    for station_id in RETIRED_2026_11_12:
        station = registry.stations[station_id]
        assert "Re-checked 2026-12-07 (piece RETIRED-RECHECK): " in station.evidence, station_id
        if station.platform == "gray" and station_id not in LEFT_GRAY_2026_12_07:
            assert "Last-Modified still " in station.evidence, station_id
            assert "the page's GSync count was 0 (gray-fusion-count" in station.evidence, station_id
    # KJCT's site has no closings page yet: it stays queued, to be looked at again, and names no
    # source that reads its list.
    kjct = registry.stations["gray-kjct"].evidence.split("Re-checked 2026-12-07", 1)[1]
    assert "Re-check https://www.kjct8.com by 2027-01-08 (queue: " in kjct
    assert SUCCESSOR.search(kjct) is None
    assert ("gray-kjct", "2027-01-08") in _recheck_queue()
    kkco = registry.stations["scripps-kkco"]
    assert kkco.status is StationStatus.ACTIVE
    assert kkco.page_url == "https://www.kkco11news.com/weather/school-closings-delays"
    assert kkco.data_url is None
    assert "Read live since 2026-12-07 (piece RETIRED-RECHECK)" in kkco.evidence
    (raycom,) = registry.stations["gray-wafb"].list_files
    assert (
        raycom.url == "http://webpubcontent.raycommedia.com/wafb/NewsTicker/Closings/closings.html"
    )
    assert "the station's list from its Raycom Media years" in raycom.seen
    assert "an earlier address of the list, not a current one" in raycom.seen


def test_lists_closure_weather_passed_by_are_retired_as_dead() -> None:
    """The 2026-11-12 retirements but WTVQ's cite the closure-season record that found weather
    closing schools in the market after the list's last write; the idle lists stay active while a
    page of their station loads them. KMVT's, counted idle then, is retired since 2026-12-07 for its
    site's move, and the station's own story of school closures on 2026-12-04 came after its last
    write, so its idle verdict is withdrawn."""
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    for station_id in RETIRED_2026_11_12 - {"scripps-wtvq"}:
        evidence = registry.stations[station_id].evidence
        assert "closure-days.json of 2026-10-13" in evidence, station_id
        assert "so the list is dead, not idle" in evidence, station_id
        if station_id.startswith("gray-"):
            assert "/pf/api/v3/content/fetch/gsync-closings is no live list" in evidence
    for station_id in (*RECHECKED_2026_11_11, "sinclair-ktxs"):
        station = registry.stations[station_id]
        moved = station_id in RETIRED_2026_12_07
        status = StationStatus.NO_ENDPOINT if moved else StationStatus.ACTIVE
        assert station.status is status, station_id
        assert "Idle, not dead (2026-11-12" in station.evidence, station_id
    for station_id in RETIRED_2026_12_07:
        evidence = registry.stations[station_id].evidence
        note = "Retired 2026-12-07 (piece KKTV-KMVT): no page of the station loads the export any "
        assert note in evidence, station_id
        assert "so the list is dead, not idle" not in evidence, station_id
    kmvt = registry.stations["gray-kmvt"].evidence.split("Retired 2026-12-07 (piece KKTV-KMVT)", 1)
    assert "The list is not idle any more: " in kmvt[1]
    assert "the idle verdict above stands" not in kmvt[1]
    assert "not as dead" not in kmvt[1]
    method = registry.stations["gray-wtoc"].page_check
    assert method is not None
    assert "Chromium 141 (Playwright 1.56.1, headless)" in method.method


def test_a_data_url_the_page_does_not_load_is_refused(tmp_path: Path) -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    content = registry.files["gray"].model_dump(mode="json")
    for station in content["stations"]:
        if station["id"] == "gray-wfsb":
            station["data_url"] = station["export_url"]
    folder = tmp_path / "sources"
    folder.mkdir()
    (folder / "gray.yaml").write_text(json.dumps(content), encoding="utf-8")
    with pytest.raises(RegistryError, match="not among the files its page loads"):
        load_registry(folder)


# Every station the navbox Template:Hearst (English Wikipedia, read 2026-09-25) lists under
# Hearst Television with a news site of its own, plus WMOR-TV; sister channels that publish
# through one of these sites are named in the platform notes.
HEARST_CALLS = {
    "KCCI", "KCRA", "KETV", "KHBS", "KMBC", "KOAT", "KOCO", "KSBW", "WAPT", "WBAL",
    "WBBH", "WCVB", "WDSU", "WESH", "WGAL", "WISN", "WJCL", "WLKY", "WLWT", "WMOR",
    "WMTW", "WMUR", "WPBF", "WPTZ", "WTAE", "WVTM", "WXII", "WYFF",
}  # fmt: skip


def test_every_hearst_station_is_registered() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    hearst = [s for s in registry.stations.values() if s.platform == "hearst"]
    assert {s.call_sign for s in hearst} == HEARST_CALLS
    notes = registry.platforms["hearst"].notes
    for sister in ("KCWE", "KQCA", "WCWG", "WKCF", "KHOG", "WPXT", "WZVN", "WNNE"):
        assert sister in notes
    for station in hearst:
        if station.page_url:
            assert station.page_url.endswith("/weather/closings"), station.id
            assert station.page_url in station.archive_urls


def test_active_stations_have_counties_matching_their_states() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    for station in registry.active():
        assert station.counties is not None, station.id
        assert station.counties.fips, station.id
        if station.leaids:
            # A district-level source: its districts' counties, from the school directory.
            assert station.counties.basis.value == "district", station.id
            assert station.id in station.counties.source, station.id
            continue
        if station.counties.basis is CountyBasis.STATE:
            # A statewide list: every county of its one state, and no market.
            assert station.dma is None, station.id
            assert len(station.states) == 1, station.id
            assert f"every county of {station.states[0]}" in station.counties.source
            continue
        assert station.dma, station.id
        assert station.id in station.counties.source or station.dma in station.counties.source


def test_every_active_station_url_has_a_robots_check() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    for station in registry.active():
        checked = {check.url: check for check in station.robots}
        for url in (station.page_url, station.data_url):
            if url is not None:
                assert url in checked, (station.id, url)
                assert checked[url].rule, (station.id, url)


def test_every_page_url_is_also_an_archive_url() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    for station in registry.stations.values():
        if station.page_url is not None:
            assert station.page_url in station.archive_urls, station.id


def test_forbidding_terms_are_recorded_and_read_under_the_owners_decision() -> None:
    registry = load_registry(DEFAULT_REGISTRY_DIR)
    for platform_id in ("gray", "hearst"):
        terms = registry.platforms[platform_id].terms
        assert terms.automated_access is AccessPolicy.FORBIDDEN
        assert terms.permission is None
        assert terms.evidence
        assert terms.evidence[0].excerpt
        decision = terms.owner_decision
        assert decision is not None
        assert decision.decided_on.isoformat() == "2026-09-25"
        assert "robots.txt" in decision.scope
        assert "decided on 2026-09-26 to read" in decision.scope
        assert "always honored" not in decision.scope
        assert terms.pollable
    for station in registry.stations.values():
        reason = skip_reason(registry, station)
        if station.status is StationStatus.ACTIVE:
            assert reason is None, station.id
        else:
            assert reason == "no known closings endpoint"


def test_registry_files_round_trip() -> None:
    # The registry's own loader: the C parser where there is one, which reads each file as the
    # Python one does (test_the_c_parser_reads_the_real_registry_as_the_python_one_does).
    for path in sorted(DEFAULT_REGISTRY_DIR.glob("*.yaml")):
        text = path.read_text(encoding="utf-8")
        content = PlatformFile.model_validate_json(
            json.dumps(yaml.load(text, Loader=_YAML_LOADER))  # noqa: S506 - a safe loader
        )
        assert dump_platform_file(content) == path.read_bytes(), path.name


def _write(folder: Path, name: str, content: dict[str, object]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}.yaml").write_text(yaml.safe_dump(content), encoding="utf-8")


def _platform(pid: str = "demo") -> dict[str, object]:
    return {
        "id": pid,
        "name": "Demo platform (synthetic)",
        "operator": "Nobody",
        "adapter": "gray",
        "poll_minutes": 10,
        "terms": {"automated_access": "unread", "summary": "not read", "evidence": []},
        "notes": "synthetic test platform",
    }


def _station(changes: dict[str, object] | None = None) -> dict[str, object]:
    station: dict[str, object] = {
        "id": "demo-wxyz",
        "platform": "demo",
        "call_sign": "WXYZ",
        "name": "Synthetic",
        "market": "Nowhere",
        "dma": None,
        "states": ["KS"],
        "counties": {"basis": "observed", "source": "synthetic", "fips": ["20091"]},
        "page_url": "https://example.test/closings",
        "data_url": None,
        "archive_urls": [],
        "poll_minutes": None,
        "status": "active",
        "evidence": "synthetic",
    }
    station.update(changes or {})
    return station


def test_duplicate_station_ids_are_refused(tmp_path: Path) -> None:
    _write(tmp_path, "demo", {"platform": _platform(), "stations": [_station(), _station()]})
    with pytest.raises(RegistryError, match="used twice"):
        load_registry(tmp_path)


def test_platform_must_match_file_name(tmp_path: Path) -> None:
    _write(tmp_path, "other", {"platform": _platform(), "stations": []})
    with pytest.raises(RegistryError, match="holds platform"):
        load_registry(tmp_path)


@pytest.mark.parametrize(
    "changes",
    [
        {"counties": {"basis": "dma", "source": "x", "fips": ["20091", "20001"]}},
        {"counties": {"basis": "dma", "source": "x", "fips": ["2009"]}},
        {"page_url": None},
        {"status": "no_endpoint"},
        {"states": ["MO", "KS"]},
        {"id": "other-wxyz"},
        {"page_url": "ftp://example.test/x"},
    ],
)
def test_bad_stations_are_refused(tmp_path: Path, changes: dict[str, object]) -> None:
    _write(tmp_path, "demo", {"platform": _platform(), "stations": [_station(changes)]})
    with pytest.raises(RegistryError):
        load_registry(tmp_path)


def test_unknown_adapter_is_refused(tmp_path: Path) -> None:
    platform = _platform()
    platform["adapter"] = "nope"
    _write(tmp_path, "demo", {"platform": platform, "stations": [_station()]})
    with pytest.raises(RegistryError, match="unknown adapter"):
        load_registry(tmp_path).check_adapters(ADAPTERS)


def test_read_terms_need_evidence(tmp_path: Path) -> None:
    platform = _platform()
    platform["terms"] = {"automated_access": "permitted", "summary": "x", "evidence": []}
    _write(tmp_path, "demo", {"platform": platform, "stations": []})
    with pytest.raises(RegistryError, match="evidence"):
        load_registry(tmp_path)


def test_permission_lifts_forbidding_terms(tmp_path: Path) -> None:
    platform = _platform()
    platform["terms"] = {
        "automated_access": "forbidden",
        "summary": "x",
        "evidence": [
            {
                "url": "https://example.test/terms",
                "read_at": "2026-09-25T00:00:00Z",
                "sha256": None,
                "excerpt": ["no robots"],
            }
        ],
        "permission": {
            "granted_by": "Synthetic Station",
            "granted_on": "2026-09-30",
            "reference": "letter (synthetic)",
            "scope": "closings list polling",
        },
    }
    _write(tmp_path, "demo", {"platform": platform, "stations": [_station()]})
    registry = load_registry(tmp_path)
    assert registry.platforms["demo"].terms.pollable
    assert skip_reason(registry, registry.stations["demo-wxyz"]) is None


def _forbidding_terms() -> dict[str, object]:
    return {
        "automated_access": "forbidden",
        "summary": "x",
        "evidence": [
            {
                "url": "https://example.test/terms",
                "read_at": "2026-09-25T00:00:00Z",
                "sha256": None,
                "excerpt": ["no robots"],
            }
        ],
    }


def test_forbidding_terms_without_a_decision_hold_the_station(tmp_path: Path) -> None:
    platform = _platform()
    platform["terms"] = _forbidding_terms()
    _write(tmp_path, "demo", {"platform": platform, "stations": [_station()]})
    registry = load_registry(tmp_path)
    assert not registry.platforms["demo"].terms.pollable
    reason = skip_reason(registry, registry.stations["demo-wxyz"])
    assert reason is not None
    assert reason.startswith("terms forbid automated access")


def test_owner_decision_lifts_forbidding_terms_only(tmp_path: Path) -> None:
    decision = {
        "decided_by": "Synthetic Owner",
        "decided_on": "2026-09-25",
        "reference": "synthetic",
        "scope": "synthetic; robots.txt still honored",
    }
    platform = _platform()
    platform["terms"] = {**_forbidding_terms(), "owner_decision": decision}
    _write(tmp_path, "demo", {"platform": platform, "stations": [_station()]})
    registry = load_registry(tmp_path)
    assert registry.platforms["demo"].terms.pollable
    assert skip_reason(registry, registry.stations["demo-wxyz"]) is None
    platform["terms"] = {
        **_forbidding_terms(),
        "automated_access": "unread",
        "owner_decision": decision,
    }
    _write(tmp_path, "demo", {"platform": platform, "stations": [_station()]})
    with pytest.raises(RegistryError, match="owner's decision"):
        load_registry(tmp_path)


def test_empty_folder_is_an_error(tmp_path: Path) -> None:
    with pytest.raises(RegistryError, match="no registry files"):
        load_registry(tmp_path)


def test_malformed_yaml_is_an_error(tmp_path: Path) -> None:
    (tmp_path / "demo.yaml").write_text("platform: [unclosed", encoding="utf-8")
    with pytest.raises(RegistryError):
        load_registry(tmp_path)


def test_an_edited_file_is_read_again(tmp_path: Path) -> None:
    # The parsed text is kept by content, so a change on disk is never missed.
    _write(tmp_path, "demo", {"platform": _platform(), "stations": [_station()]})
    first = load_registry(tmp_path)
    _write(tmp_path, "demo", {"platform": _platform(), "stations": []})
    second = load_registry(tmp_path)
    assert len(first.stations) == 1
    assert second.stations == {}


def test_each_load_gives_its_own_objects(tmp_path: Path) -> None:
    _write(tmp_path, "demo", {"platform": _platform(), "stations": [_station()]})
    first = load_registry(tmp_path)
    first.stations.clear()
    assert len(load_registry(tmp_path).stations) == 1


def test_the_c_parser_reads_the_real_registry_as_the_python_one_does() -> None:
    loader = getattr(yaml, "CSafeLoader", None)
    if loader is None:
        pytest.skip("PyYAML was built without libyaml")
    for path in sorted(DEFAULT_REGISTRY_DIR.glob("*.yaml")):
        text = path.read_text(encoding="utf-8")
        assert yaml.load(text, Loader=loader) == yaml.safe_load(text), path.name  # noqa: S506

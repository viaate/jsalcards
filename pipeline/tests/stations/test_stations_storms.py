"""Storm days and the storm-ranked archive planners.

The warning tallies, registries and CDX listings here are synthetic; the counting
itself is the weights package's (tested with real IEM rows in tests/weights/).
"""

import json
import os
import re
import subprocess
import sys
from datetime import UTC, date, datetime, time
from pathlib import Path

import pytest
import yaml  # type: ignore[import-untyped, unused-ignore]

from snowlight.cli import main
from snowlight.sources.stations import archive, storms
from snowlight.sources.stations.registry import load_registry
from snowlight.weights.count import Tally, YearCounts

PAGE_URL = "https://www.wbtv.com/weather/closings/"
EXPORT = "https://s3.amazonaws.com/grayfilestore-wbtv/closingsData/closings_WBTV.json"
CDX_HEADER = ["timestamp", "original", "statuscode", "mimetype", "length", "digest"]


def _registry(tmp_path: Path) -> Path:
    folder = tmp_path / "sources"
    folder.mkdir()
    platform = {
        "id": "graydemo",
        "name": "Demo (synthetic)",
        "operator": "Nobody",
        "adapter": "gray",
        "poll_minutes": 10,
        "terms": {"automated_access": "unread", "summary": "synthetic", "evidence": []},
        "notes": "synthetic",
    }
    station = {
        "id": "graydemo-wbtv",
        "platform": "graydemo",
        "call_sign": "WBTV",
        "name": "synthetic",
        "market": "Charlotte",
        "dma": None,
        "states": ["NC"],
        "counties": {"basis": "observed", "source": "synthetic", "fips": ["37119", "37179"]},
        "page_url": PAGE_URL,
        "data_url": EXPORT,
        "archive_urls": [PAGE_URL, EXPORT],
        "poll_minutes": None,
        "status": "active",
        "evidence": "synthetic",
    }
    content = {"platform": platform, "stations": [station]}
    (folder / "graydemo.yaml").write_text(yaml.safe_dump(content), encoding="utf-8")
    return folder


def _artifact(tmp_path: Path) -> Path:
    """An artifact with no downloaded capture yet (an empty manifest)."""
    root = tmp_path / "artifact"
    (root / "snapshots").mkdir(parents=True)
    (root / "snapshots" / "manifest.jsonl").write_text("", encoding="utf-8")
    return root


def _tally() -> Tally:
    tally = Tally(years=[2024])
    counts = YearCounts()
    counts.by_code["WW.Y"][date(2025, 1, 6)].add("NCZ071")
    counts.by_code["WS.W"][date(2025, 1, 10)].add("NCZ071")
    counts.by_code["WW.Y"][date(2025, 1, 10)].add("NCZ071")
    counts.by_code["FF.W"][date(2025, 1, 21)].add("NCC119")
    tally.counties["37119"][2024] = counts
    other = YearCounts()
    other.by_code["WS.W"][date(2025, 1, 10)].add("NCZ072")
    tally.counties["37179"][2024] = other
    return tally


def test_county_days_keep_winter_and_cold_codes_at_their_weight() -> None:
    days = storms.county_days(_tally())
    # The flash flood day is left out; 10 January takes the warning's weight.
    assert days == {
        "37119": {date(2025, 1, 6): 0.25, date(2025, 1, 10): 1.0},
        "37179": {date(2025, 1, 10): 1.0},
    }


def test_station_score_is_the_market_mean_for_the_school_day(tmp_path: Path) -> None:
    registry = load_registry(_registry(tmp_path))
    found = storms.StormDays.build(registry, storms.county_days(_tally()))
    # The mean over the market's two counties: both under the warning on the 10th,
    # one under the advisory on the 6th.
    assert list(found.days("graydemo-wbtv")) == [
        (date(2025, 1, 10), 1.0),
        (date(2025, 1, 6), 0.125),
    ]
    # 9 January 21:00 UTC is the afternoon before: closings for the 10th are posted.
    assert found.score("graydemo-wbtv", datetime(2025, 1, 9, 21, tzinfo=UTC)) == 1.0
    assert found.score("graydemo-wbtv", datetime(2025, 1, 10, 13, tzinfo=UTC)) == 1.0
    assert found.score("graydemo-wbtv", datetime(2025, 1, 10, 17, tzinfo=UTC)) == 0.0
    assert found.score("graydemo-other", datetime(2025, 1, 10, 13, tzinfo=UTC)) == 0.0
    assert storms.school_day(datetime(2025, 1, 5, 23, tzinfo=UTC)) == date(2025, 1, 6)


def test_plan_snapshots_takes_storm_days_before_size(tmp_path: Path) -> None:
    registry = load_registry(_registry(tmp_path))
    found = storms.StormDays.build(registry, storms.county_days(_tally()))
    rows = [
        CDX_HEADER,
        ["20250103140000", PAGE_URL, "200", "text/html", "90000", "A"],
        ["20250110130000", PAGE_URL, "200", "text/html", "40000", "B"],
        ["20250106120000", PAGE_URL, "200", "text/html", "30000", "C"],
    ]
    path = tmp_path / "cdx.json"
    path.write_text(json.dumps(rows), encoding="utf-8")
    captures = {"graydemo-wbtv": archive.read_cdx(path)}
    by_size = archive.plan_snapshots(captures)
    assert by_size == [{"timestamp": "20250103140000", "url": PAGE_URL}]
    by_storm = archive.plan_snapshots(captures, archive.PlanOptions(per_season=2, storms=found))
    assert by_storm == [
        {"timestamp": "20250110130000", "url": PAGE_URL},
        {"timestamp": "20250106120000", "url": PAGE_URL},
    ]


def test_plan_follow_asks_an_unread_station_for_its_storm_days(tmp_path: Path) -> None:
    registry = load_registry(_registry(tmp_path))
    found = storms.StormDays.build(registry, storms.county_days(_tally()))
    root = _artifact(tmp_path)
    listing = root / "cdx" / "listing.json"
    listing.parent.mkdir(parents=True)
    rows = [
        CDX_HEADER,
        ["20250103140000", EXPORT + "?rnd=1&arc-site=wbtv", "200", "application/json", "9000", "A"],
        ["20250110120000", EXPORT + "?rnd=2&arc-site=wbtv", "200", "application/json", "85", "B"],
        ["20250110121000", EXPORT + "?rnd=3&arc-site=wbtv", "200", "application/json", "85", "C"],
        ["20250106120000", PAGE_URL, "200", "text/html", "30000", "D"],
    ]
    listing.write_text(json.dumps(rows), encoding="utf-8")
    plan = archive.plan_follow(registry, root, per_season=0, storms=found)
    # The warning day's export first (one per URL and day), then the advisory day's
    # page; the large capture of a quiet day is not asked for.
    assert plan == [
        {"timestamp": "20250110120000", "url": EXPORT + "?rnd=2&arc-site=wbtv"},
        {"timestamp": "20250106120000", "url": PAGE_URL},
    ]
    plain = archive.plan_follow(registry, root, per_season=0)
    assert plain[0] == {"timestamp": "20250103140000", "url": EXPORT + "?rnd=1&arc-site=wbtv"}


def test_cli_plan_ranks_by_storm_days_by_default(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    folder = _registry(tmp_path)
    cdx = tmp_path / "cdx"
    cdx.mkdir()
    rows = [
        CDX_HEADER,
        ["20250103140000", PAGE_URL, "200", "text/html", "90000", "A"],
        ["20250110130000", PAGE_URL, "200", "text/html", "40000", "B"],
        ["20250106120000", PAGE_URL, "200", "text/html", "30000", "C"],
    ]
    (cdx / "listing.json").write_text(json.dumps(rows), encoding="utf-8")
    # The storm days come from a synthetic tally instead of the cached IEM files.
    monkeypatch.setattr(storms, "load_county_days", lambda: storms.county_days(_tally()))
    args = ["stations", "--registry", str(folder), "archive", "plan", str(cdx)]
    assert main(args) == 0
    assert json.loads(capsys.readouterr().out)["snapshots"] == [
        {"timestamp": "20250110130000", "url": PAGE_URL}
    ]
    assert main([*args, "--by-size"]) == 0
    assert json.loads(capsys.readouterr().out)["snapshots"] == [
        {"timestamp": "20250103140000", "url": PAGE_URL}
    ]


# --- the wind-first archive requests (SCHOOLS-WIND W1b) ----------------------------------------
# Synthetic stations, codes and captures, all in North Carolina (America/New_York, UTC-5 in
# January): 12:30 UTC is 07:30 local.

WIND_A = "graydemo-wbtv"
WIND_B = "graydemo-wsoc"
URL_B = "https://www.wsoctv.com/weather/closings/"
FIPS_A = ("37025", "37119", "37179")
FIPS_B = ("37183",)
ZONE = "America/New_York"
ZONES = {WIND_A: ZONE, WIND_B: ZONE}
FIPS_OF = {WIND_A: FIPS_A, WIND_B: FIPS_B}


def _day(text: str) -> date:
    return date.fromisoformat(text)


def _capture(stamp: str, url: str = PAGE_URL, status: str = "200") -> archive.Capture:
    return archive.Capture(stamp, url, status, "text/html", 1000, "D")


def _wind_codes() -> dict[tuple[str, date], frozenset[str]]:
    c1, c2, c3 = FIPS_A
    codes = {
        # A, 15 Jan: two of three counties under HW.W with no class code (HW alone).
        (c1, "2025-01-15"): {"HW.W"},
        (c2, "2025-01-15"): {"HW.W"},
        # A, 13 Jan: a class code in one of three counties and no wind: still calm.
        (c3, "2025-01-13"): {"WS.W"},
        # A, 16 Jan: a Wind Advisory in one county: not calm (nearest, but never a pick).
        (c1, "2025-01-16"): {"WI.Y"},
        # A, 22 Jan: partly covered (HW alone in one of three), wind and class in two: wind with
        # class.
        (c1, "2025-01-22"): {"HW.W"},
        (c2, "2025-01-22"): {"WI.Y", "WS.W"},
        (c3, "2025-01-22"): {"WS.W"},
        # A, 27 Jan: partly covered, no class: clear, not asked.
        (c1, "2025-01-27"): {"HW.W"},
        # A, 28 Jan: the Wind Advisory alone in every county: never asked.
        (c1, "2025-01-28"): {"WI.Y"},
        (c2, "2025-01-28"): {"WI.Y"},
        (c3, "2025-01-28"): {"WI.Y"},
        # A, 29 Jan: a class day with no wind.
        (c1, "2025-01-29"): {"WS.W"},
        (c2, "2025-01-29"): {"WS.W"},
        # B, 15 Jan: HW alone, already read in the labels' window.
        (FIPS_B[0], "2025-01-15"): {"HW.W"},
    }
    return {(fips, _day(day)): frozenset(found) for (fips, day), found in codes.items()}


A_DAYS = ("13", "14", "15", "16", "17", "21", "22", "23", "24", "27", "28", "29")
B_DAYS = ("14", "15", "16", "17")


def _wind_mornings() -> dict[tuple[str, date], archive.Capture]:
    found = {(WIND_A, _day(f"2025-01-{d}")): _capture(f"202501{d}123000") for d in A_DAYS}
    found |= {(WIND_B, _day(f"2025-01-{d}")): _capture(f"202501{d}123000", URL_B) for d in B_DAYS}
    return found


WIND_READ = frozenset({(WIND_B, _day("2025-01-15")), (WIND_B, _day("2025-01-14"))})


def _wind_plan() -> list[storms.WindAsk]:
    mornings = _wind_mornings()
    days = storms.wind_days(mornings, FIPS_OF, _wind_codes(), WIND_READ)
    return storms.wind_order(days, mornings)


def wind_plan_json() -> str:
    """The synthetic plan's requests, for the hash-seed check."""
    return json.dumps([ask.request() for ask in _wind_plan()], indent=1)


def test_day_group_takes_hw_alone_on_half_or_more() -> None:
    group = storms.day_group
    assert group([{"HW.W"}, {"HW.W"}, set()]) is storms.DayGroup.HW_ALONE
    assert group([{"HW.W"}, set()]) is storms.DayGroup.HW_ALONE
    # Under half HW alone, no class: clear (partly covered), never a wind day.
    assert group([{"HW.W"}, set(), set()]) is storms.DayGroup.CLEAR
    # HW.W with a class code does not count as HW alone.
    assert group([{"HW.W", "WS.W"}, {"HW.W", "WS.W"}]) is storms.DayGroup.WIND_CLASS
    assert group([{"WI.Y"}, {"WI.Y"}]) is storms.DayGroup.OTHER
    assert group([{"WS.W"}, set(), set()]) is storms.DayGroup.CALM
    assert group([{"WS.W"}, {"WS.W"}, set()]) is storms.DayGroup.OTHER
    assert group([{"WI.Y"}, set(), set()]) is storms.DayGroup.CLEAR
    assert group([set()]) is storms.DayGroup.CALM
    with pytest.raises(ValueError, match="county"):
        group([])


def test_part_of_year_puts_august_in_fall_and_july_in_spring() -> None:
    part = storms.part_of_year
    assert [part(_day(d)) for d in ("2024-08-19", "2024-11-29", "2024-12-02", "2025-02-28")] == [
        "fall",
        "fall",
        "winter",
        "winter",
    ]
    assert [part(_day(d)) for d in ("2025-03-03", "2025-07-01")] == ["spring", "spring"]


def test_morning_capture_is_the_one_in_the_read_window_nearest_seven_thirty(
    tmp_path: Path,
) -> None:
    registry = load_registry(_registry(tmp_path))
    held = [
        _capture("20250115112000"),  # 06:20: before the window
        _capture("20250115114500"),  # 06:45
        _capture("20250115124000"),  # 07:40, 10 minutes off
        _capture("20250115122000"),  # 07:20, 10 minutes off and earlier: taken
        _capture("20250115122500", status="302"),  # 07:25, not a 200
        _capture("20250115122600", PAGE_URL + "?x=1"),  # 07:26, not an archive URL exactly
        _capture("20250116142900"),  # 09:29 on the 16th: in the window
        _capture("20250117143000"),  # 09:30 on the 17th: out
        _capture("20250116220000"),  # 17:00 on the 16th: the evening before, out
        _capture("20250115122000"),  # a second listing of the same capture
    ]
    captures = storms.station_captures(registry, held)
    # The 302, the address that is not an archive URL exactly, and the second listing go.
    assert len(captures["graydemo-wbtv"]) == 7
    zones = {"graydemo-wbtv": ZONE}
    found = storms.morning_captures(captures, zones, lambda _day: True)
    assert {key: capture.timestamp for key, capture in found.items()} == {
        ("graydemo-wbtv", _day("2025-01-15")): "20250115122000",
        ("graydemo-wbtv", _day("2025-01-16")): "20250116142900",
    }
    only = storms.morning_captures(captures, zones, lambda day: day.day == 16)
    assert list(only) == [("graydemo-wbtv", _day("2025-01-16"))]


def test_plan_day_keeps_school_days_of_the_label_seasons() -> None:
    wanted = storms.plan_day(2015, 2025, (_day("2020-03-13"), _day("2020-08-14")))
    assert wanted(_day("2025-01-15"))
    assert not wanted(_day("2025-01-18"))  # a Saturday
    assert not wanted(_day("2025-01-20"))  # Martin Luther King Jr. Day, a likely break
    assert not wanted(_day("2020-03-16"))  # the pandemic window
    assert not wanted(_day("2015-01-14"))  # school year 2014-15
    assert not wanted(_day("2026-09-16"))  # school year 2026-27


def test_label_window_reads_count_only_reads_in_the_window_on_the_day() -> None:
    reads = [
        (WIND_A, datetime(2025, 1, 15, 12, 0, tzinfo=UTC), "populated"),  # 07:00 on the 15th
        (WIND_A, datetime(2025, 1, 16, 22, 0, tzinfo=UTC), "empty"),  # the evening before the 17th
        (WIND_A, datetime(2025, 1, 21, 12, 0, tzinfo=UTC), "failed"),
        (WIND_A, datetime(2025, 1, 22, 11, 45, tzinfo=UTC), "empty"),  # 06:45 on the 22nd
        ("graydemo-other", datetime(2025, 1, 15, 12, 0, tzinfo=UTC), "populated"),
    ]
    assert storms.label_window_reads(reads, ZONES) == {
        (WIND_A, _day("2025-01-15")),
        (WIND_A, _day("2025-01-22")),
    }


def test_county_codes_take_the_class_rules_snapshot_and_window() -> None:
    from snowlight.predict.alerts_history import HistoryRow  # noqa: PLC0415
    from snowlight.predict.situations import Window  # noqa: PLC0415

    window = Window(time(18), time(9), 21)

    def at(text: str) -> datetime:
        return datetime.fromisoformat(text).replace(tzinfo=UTC)

    def row(code: str, issued: str, start: str, end: str) -> HistoryRow:
        return HistoryRow(2024, "k", "NCZ071", None, code, at(issued), at(start), at(end), at(end))

    rows = [
        # Issued 20:00 local on the 14th, for 03:00 to 15:00 on the 15th: counts for the 15th.
        row("HW.W", "2025-01-15T01:00", "2025-01-15T08:00", "2025-01-15T20:00"),
        # Issued 05:00 local on the 22nd, after that day's snapshot: counts for no day.
        row("WI.Y", "2025-01-22T10:00", "2025-01-22T10:00", "2025-01-22T13:00"),
    ]
    found = storms.county_codes(rows, lambda _row: ["37119", "99999"], {"37119": ZONE}, window)
    assert found == {("37119", _day("2025-01-15")): frozenset({"HW.W"})}


def test_calm_picks_share_station_school_year_and_part_and_take_the_earlier_tie() -> None:
    groups = {
        (WIND_A, _day("2025-03-05")): storms.DayGroup.HW_ALONE,
        # D-2 and D+2 tie: the earlier date goes first.
        (WIND_A, _day("2025-03-07")): storms.DayGroup.CALM,
        (WIND_A, _day("2025-03-03")): storms.DayGroup.CALM,
        # Nearer, but not calm.
        (WIND_A, _day("2025-03-04")): storms.DayGroup.CLEAR,
        (WIND_A, _day("2025-03-06")): storms.DayGroup.OTHER,
        # Nearer, but winter, or another school year, or another station.
        (WIND_A, _day("2025-02-28")): storms.DayGroup.CALM,
        (WIND_A, _day("2024-03-05")): storms.DayGroup.CALM,
        (WIND_B, _day("2025-03-05")): storms.DayGroup.CALM,
        # Farther: not picked.
        (WIND_A, _day("2025-03-10")): storms.DayGroup.CALM,
    }
    days = storms.WindDays(groups, frozenset())
    assert days.calm_of(WIND_A, _day("2025-03-05")) == [_day("2025-03-03"), _day("2025-03-07")]
    # An August wind day takes its calm days from the fall, never from the summer before.
    fall = storms.WindDays(
        {
            (WIND_A, _day("2024-08-19")): storms.DayGroup.HW_ALONE,
            (WIND_A, _day("2024-06-11")): storms.DayGroup.CALM,
            (WIND_A, _day("2024-11-29")): storms.DayGroup.CALM,
        },
        frozenset(),
    )
    assert fall.calm_of(WIND_A, _day("2024-08-19")) == [_day("2024-11-29")]


def test_wind_order_asks_hw_alone_days_first_each_with_its_calm_picks() -> None:
    mornings = _wind_mornings()
    days = storms.wind_days(mornings, FIPS_OF, _wind_codes(), WIND_READ)
    assert days.hw_alone == [(WIND_A, _day("2025-01-15")), (WIND_B, _day("2025-01-15"))]
    # The partly covered 22nd is a wind-with-class day, never an HW-alone one.
    assert days.wind_class == [(WIND_A, _day("2025-01-22"))]
    got = [(ask.station, ask.day.isoformat(), ask.why) for ask in storms.wind_order(days, mornings)]
    assert got == [
        (WIND_A, "2025-01-15", "wind day 2025-01-15"),
        (WIND_A, "2025-01-14", "calm match for 2025-01-15"),
        # 13 and 17 January tie at two days: the 13th, with a class code in one of three
        # counties and no wind, is calm and the earlier.
        (WIND_A, "2025-01-13", "calm match for 2025-01-15"),
        # B's wind day is already read, and so is its calm 14th (still a pick, not asked): it
        # gives only its other calm pick, in its place.
        (WIND_B, "2025-01-16", "calm match for 2025-01-15"),
        (WIND_A, "2025-01-22", "wind day 2025-01-22"),
        (WIND_A, "2025-01-21", "calm match for 2025-01-22"),
        (WIND_A, "2025-01-23", "calm match for 2025-01-22"),
    ]
    assert days.calm_of(WIND_B, _day("2025-01-15")) == [_day("2025-01-14"), _day("2025-01-16")]
    asked = {(ask.station, ask.day) for ask in storms.wind_order(days, mornings)}
    # The Wind Advisory day, the partly covered clear day and the class day are never asked.
    for day in ("2025-01-16", "2025-01-27", "2025-01-28", "2025-01-29"):
        assert (WIND_A, _day(day)) not in asked
    requests = [ask.request() for ask in storms.wind_order(days, mornings)]
    assert requests[3] == {
        "timestamp": "20250116123000",
        "url": URL_B,
        "station": WIND_B,
        "why": "calm match for 2025-01-15",
    }


def test_a_station_day_read_only_in_the_wide_window_is_asked() -> None:
    mornings = _wind_mornings()
    reads = [
        (WIND_A, datetime(2025, 1, 14, 22, 0, tzinfo=UTC), "populated"),  # the evening before
        (WIND_A, datetime(2025, 1, 15, 15, 0, tzinfo=UTC), "populated"),  # 10:00 on the day
    ]
    read = storms.label_window_reads(reads, ZONES)
    assert read == frozenset()
    days = storms.wind_days(mornings, FIPS_OF, _wind_codes(), read)
    assert storms.wind_order(days, mornings)[0].why == "wind day 2025-01-15"
    seven = datetime(2025, 1, 15, 12, tzinfo=UTC)
    in_window = storms.label_window_reads([(WIND_A, seven, "empty")], ZONES)
    days = storms.wind_days(mornings, FIPS_OF, _wind_codes(), in_window)
    first = storms.wind_order(days, mornings)[0]
    assert (first.day.isoformat(), first.why) == ("2025-01-14", "calm match for 2025-01-15")


def test_kept_and_reask_requests() -> None:
    asks = _wind_plan()
    existing = [
        {"timestamp": "20190120185947", "url": "https://boces5.org/", "station": "x", "why": "y"},
        asks[0].request(),
        {"timestamp": "20161208164729", "url": "http://www.boces5.org:80/"},
    ]
    kept = storms.kept_requests(existing, asks)
    assert kept == [existing[0], existing[2]]
    wanted = [ask.request() for ask in asks] + kept
    waiting = [
        ("20161208164729", "http://www.boces5.org:80/"),
        ("20990101000000", "https://elsewhere.example/"),
        (asks[2].capture.timestamp, asks[2].capture.original),
    ]
    assert storms.reask_requests(wanted, waiting) == [wanted[2], existing[2]]


def test_wind_plan_is_the_same_under_two_hash_seeds() -> None:
    script = (
        "import sys; sys.path.insert(0, sys.argv[1]); "
        "import test_stations_storms as t; sys.stdout.write(t.wind_plan_json())"
    )
    here = Path(__file__).resolve()
    outs = []
    for seed in ("0", "7"):
        env = {**os.environ, "PYTHONHASHSEED": seed}
        done = subprocess.run(  # noqa: S603 - this interpreter, a fixed script
            [sys.executable, "-c", script, str(here.parent)],
            capture_output=True,
            text=True,
            check=True,
            env=env,
            cwd=here.parents[2],
        )
        outs.append(done.stdout)
    assert outs[0] == outs[1] == wind_plan_json()
    assert len(json.loads(outs[0])) == 7


def _wind_registry(tmp_path: Path) -> Path:
    folder = _registry(tmp_path)
    path = folder / "graydemo.yaml"
    content = yaml.safe_load(path.read_text(encoding="utf-8"))
    first = content["stations"][0]
    first["counties"]["fips"] = list(FIPS_A)
    second = dict(first, id=WIND_B, call_sign="WSOC", page_url=URL_B, data_url=None)
    second["archive_urls"] = [URL_B]
    second["counties"] = dict(first["counties"], fips=list(FIPS_B))
    content["stations"].append(second)
    path.write_text(yaml.safe_dump(content), encoding="utf-8")
    return folder


def test_cli_wind_plan_writes_the_wanted_file_and_keeps_the_requests_after_its_asks(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    folder = _wind_registry(tmp_path)
    cdx = tmp_path / "wayback" / "cdx-1"
    cdx.mkdir(parents=True)
    rows = [CDX_HEADER]
    rows += [[f"202501{d}123000", PAGE_URL, "200", "text/html", "1", "A"] for d in A_DAYS]
    rows += [[f"202501{d}123000", URL_B, "200", "text/html", "1", "B"] for d in B_DAYS]
    # An evening capture is no morning's.
    rows.append(["20250115220000", PAGE_URL, "200", "text/html", "1", "C"])
    (cdx / "listing.json").write_text(json.dumps(rows), encoding="utf-8")
    reads = tmp_path / "reads.jsonl"
    lines = [
        {"source_id": WIND_B, "fetched_at": "2025-01-15T12:10:00Z", "state": "populated"},
        {"source_id": WIND_B, "fetched_at": "2025-01-14T13:00:00Z", "state": "empty"},
    ]
    reads.write_text("".join(json.dumps(line) + "\n" for line in lines), encoding="utf-8")
    before = [
        {"timestamp": "20190120185947", "url": "https://boces5.org/", "station": "s", "why": "w"},
        {"timestamp": "20161208164729", "url": "http://www.boces5.org:80/", "station": "s"},
    ]
    requests = tmp_path / "archive-requests.json"
    requests.write_text(json.dumps({"snapshots": before}, indent=1) + "\n", encoding="utf-8")
    wanted = tmp_path / "archive-wanted-wind.json"
    zones = dict.fromkeys((*FIPS_A, *FIPS_B), ZONE)
    seen: dict[str, object] = {}

    def fake_codes(seasons: range, counties: set[str], *_rest: object) -> object:
        seen["seasons"], seen["counties"] = list(seasons), set(counties)
        return _wind_codes(), zones

    monkeypatch.setattr(storms, "load_county_codes", fake_codes)
    args = [
        "stations", "--registry", str(folder), "archive", "plan", str(tmp_path / "wayback"),
        "--wind", "--archive-reads", str(reads), "--requests", str(requests),
        "--wanted", str(wanted), "--last-season", "2024",
    ]  # fmt: skip
    assert main(args) == 0
    out = capsys.readouterr().out
    assert "asks: 1 HW alone, 1 wind with class, 5 calm; 7 snapshots, then 2 kept" in out
    assert seen == {"seasons": list(range(2015, 2025)), "counties": {*FIPS_A, *FIPS_B}}
    plan = json.loads(wanted.read_text(encoding="utf-8"))
    assert plan["asks"] == json.loads(wind_plan_json())
    assert plan["kept"] == before
    written = json.loads(requests.read_text(encoding="utf-8"))
    assert written == {"snapshots": plan["asks"] + before}
    # A second plan, with the asks already in the requests file, writes the same bytes.
    first = (wanted.read_bytes(), requests.read_bytes())
    assert main(args) == 0
    assert (wanted.read_bytes(), requests.read_bytes()) == first
    assert main([*args[:5], str(cdx), "--reask"]) == 1
    assert "--reask needs --wind" in capsys.readouterr().err


def test_committed_wind_plan_names_registered_stations_and_their_archive_urls() -> None:
    from snowlight.sources.stations.registry import DEFAULT_REGISTRY_DIR  # noqa: PLC0415

    plan = json.loads((DEFAULT_REGISTRY_DIR / "archive-wanted-wind.json").read_text("utf-8"))
    assert set(plan) == {"about", "asks", "kept"}
    registry = load_registry()
    why = re.compile(r"^(wind day|calm match for) [0-9]{4}-[0-9]{2}-[0-9]{2}$")
    for ask in plan["asks"]:
        assert set(ask) == {"timestamp", "url", "station", "why"}
        assert ask["url"] in {str(url) for url in registry.stations[ask["station"]].archive_urls}
        assert why.match(ask["why"])
        # The why's day is the wind day; a wind day's own capture is on it.
        if ask["why"].startswith("wind day"):
            assert ask["why"].endswith(
                f"{ask['timestamp'][:4]}-{ask['timestamp'][4:6]}-{ask['timestamp'][6:8]}"
            )
    keys = [(item["timestamp"], item["url"]) for item in plan["asks"] + plan["kept"]]
    assert len(keys) == len(set(keys))

"""The ``stations robots`` and ``stations coverage`` commands, offline.

Every server here is synthetic (an in-memory httpx transport). Reference files
are the real slices in fixtures/reference/ and the NWS county shapefile slice the
weather tests use (tests/weather/fixtures/c_18mr25.zip, see its provenance.json).
"""

import json
import shutil
from pathlib import Path

import httpx
import polars as pl
import pytest

from snowlight.cli import main
from snowlight.sources.stations import cli as stations_cli
from snowlight.sources.stations import coverage
from snowlight.sources.stations import fetch as fetch_module
from snowlight.sources.stations.http import USER_AGENT
from snowlight.sources.stations.registry import DEFAULT_REGISTRY_DIR, load_registry

TESTS = Path(__file__).resolve().parents[1]
REFERENCE = TESTS / "stations" / "fixtures" / "reference"
COUNTIES = TESTS / "weather" / "fixtures" / "c_18mr25.zip"


def _robots(request: httpx.Request) -> httpx.Response:
    if request.url.host == "s3.amazonaws.com":
        return httpx.Response(403)
    if request.url.path == "/robots.txt":
        body = (
            b"User-agent: ClaudeBot\nDisallow: /\n\n"
            b"User-agent: *\nDisallow: /api/\nCrawl-Delay: 10\n"
        )
        return httpx.Response(200, content=body)
    return httpx.Response(599)


def test_robots_update_records_the_rules(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    folder = tmp_path / "sources"
    shutil.copytree(DEFAULT_REGISTRY_DIR, folder)
    monkeypatch.setattr(
        stations_cli,
        "make_client",
        lambda: httpx.Client(
            transport=httpx.MockTransport(_robots), headers={"User-Agent": USER_AGENT}
        ),
    )
    monkeypatch.setattr(fetch_module, "DEFAULT_CACHE_DIR", tmp_path / "cache")
    wanted = ["gray-kctv", "hearst-kmbc"]
    code = main(["stations", "--registry", str(folder), "robots", "--update", "--only", *wanted])
    assert code == 0
    out = capsys.readouterr().out
    assert "gray-kctv https://s3.amazonaws.com/" in out
    registry = load_registry(folder)
    kctv = registry.stations["gray-kctv"].robots
    export = next(check for check in kctv if check.url.startswith("https://s3.amazonaws.com/"))
    assert export.state.value == "unavailable"
    assert export.allowed
    kmbc = registry.stations["hearst-kmbc"].robots
    assert kmbc[0].allowed
    assert kmbc[0].crawl_delay == 10.0
    assert kmbc[0].disallowed_agents == ("claudebot",)
    # Stations not asked for keep what the registry already recorded.
    before = load_registry(DEFAULT_REGISTRY_DIR)
    assert registry.stations["gray-kait"].robots == before.stations["gray-kait"].robots


def test_coverage_command_offline(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    references = {
        "dma": REFERENCE / "usa-tvdma-county.slice.csv",
        "gazetteer": REFERENCE / "2025_Gaz_counties_national.slice.zip",
        "ct": REFERENCE / "ct_cou_to_cousub_crosswalk.xlsx",
        "shapes": COUNTIES,
        "states": REFERENCE / "state.txt",
    }
    monkeypatch.setattr(stations_cli, "_references", lambda _cache, _root: references)
    directory = tmp_path / "schools.parquet"
    pl.DataFrame(
        {
            "state": ["MO", "KS", "VT"],
            "county_fips": ["29095", "20091", "50015"],
            "county_name": ["Jackson County", "Johnson County", "Lamoille County"],
        }
    ).write_parquet(directory)
    out = tmp_path / "out"
    code = main(
        [
            "stations",
            "coverage",
            "--directory",
            str(directory),
            "--health",
            str(tmp_path / "missing.json"),
            "--out-dir",
            str(out),
            "--no-weights",
            "--no-storms",
        ]
    )
    assert code == 0
    assert "0 of 3 schools covered by a working source" in capsys.readouterr().out
    document = json.loads((out / "coverage.json").read_text(encoding="utf-8"))
    assert document["national"] == {
        "schools": 3,
        "covered": 0,
        "share": 0.0,
        "meets_target": False,
    }
    assert document["weights"] is None
    assert document["stations"]["gray-kctv"]["state"] == "not_read"
    assert document["health_generated_at"] is None
    assert (out / "coverage.png").read_bytes()[:4] == b"\x89PNG"


def test_county_shapes_reads_fips_named_files() -> None:
    shapes = coverage.county_shapes(COUNTIES)
    assert "50015" in shapes


def test_coverage_command_reports_errors(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = main(["stations", "--registry", str(tmp_path), "coverage"])
    assert code == 1
    assert "stations coverage failed" in capsys.readouterr().err


# --- the wind plan's re-ask (SCHOOLS-WIND W1b, step 2b) -----------------------------------------


def _snap(stamp: str, why: str = "wind day 2025-01-15") -> dict[str, str]:
    return {"timestamp": stamp, "url": "https://example.org/closings", "station": "s", "why": why}


def _manifest(root: Path, run: str, records: list[tuple[dict[str, str], str]]) -> None:
    """A run's manifest: each request saved, failed or not attempted."""
    folder = root / f"snapshots-{run}" / "snapshots"
    folder.mkdir(parents=True)
    lines = []
    for item, outcome in records:
        record: dict[str, object] = {
            "timestamp": item["timestamp"],
            "url": item["url"],
            "requested": f"https://web.archive.org/web/{item['timestamp']}id_/{item['url']}",
        }
        if outcome == "saved":
            record["sha256"] = "0" * 64
        elif outcome == "failed":
            record["error"] = "HTTP 404"
        else:
            record["error"] = "not attempted: the run's time budget was spent"
        lines.append(json.dumps(record) + "\n")
    (folder / "manifest.jsonl").write_text("".join(lines), encoding="utf-8")


def test_wind_reask_writes_only_the_wind_plans_unattempted_snapshots(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    asks = [_snap(f"2025011{n}123000") for n in range(5)]
    kept = [_snap("20190120185947", "storm day 2019-01-21 (market score 0.75)")]
    wanted = tmp_path / "archive-wanted-wind.json"
    wanted.write_text(json.dumps({"about": "x", "asks": asks, "kept": kept}), encoding="utf-8")
    requests = tmp_path / "archive-requests.json"
    requests.write_text(json.dumps({"snapshots": asks + kept}), encoding="utf-8")
    other = _snap("20990101000000", "not the wind plan's")
    root = tmp_path / "wayback"
    _manifest(
        root,
        "1",
        [
            (asks[0], "saved"),
            (asks[1], "not attempted"),
            (asks[2], "failed"),
            (asks[3], "not attempted"),
            (asks[4], "not attempted"),
            (kept[0], "not attempted"),
            (other, "not attempted"),
        ],
    )
    # Another run made asks[4] already: it is no longer waiting.
    _manifest(root, "0", [(asks[4], "failed")])
    args = ["stations", "archive", "plan", str(root), "--wind", "--reask"]
    args += ["--wanted", str(wanted), "--requests", str(requests)]
    assert main(args) == 0
    assert json.loads(requests.read_text(encoding="utf-8")) == {
        "snapshots": [asks[1], asks[3], kept[0]]
    }
    assert "3 of the wind plan's 6 snapshots" in capsys.readouterr().out
    # The first re-ask run reads asks[1] and asks[3], and again has no time for the kept one.
    # The requests file no longer names it, and the second re-ask still finds it.
    _manifest(root, "2", [(asks[1], "saved"), (asks[3], "failed"), (kept[0], "not attempted")])
    assert main(args) == 0
    assert json.loads(requests.read_text(encoding="utf-8")) == {"snapshots": [kept[0]]}
    capsys.readouterr()
    # With none left, it writes nothing and says so.
    _manifest(root, "3", [(kept[0], "saved")])
    before = requests.read_bytes()
    assert main(args) == 0
    assert requests.read_bytes() == before
    out = capsys.readouterr().out
    assert "none of the wind plan's 6 snapshots is waiting; wrote nothing" in out
    assert "(1 other requests wait, not the wind plan's)" in out


def test_wind_reask_refuses_a_wanted_file_of_another_shape(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    wanted = tmp_path / "wanted.json"
    root = tmp_path / "wayback"
    root.mkdir()
    args = ["stations", "archive", "plan", str(root), "--wind", "--reask", "--wanted", str(wanted)]
    for body in ("[]", json.dumps({"asks": [], "kept": "none"})):
        wanted.write_text(body, encoding="utf-8")
        assert main([*args, "--requests", str(tmp_path / "r.json")]) == 1
    assert "'kept' is not a list of snapshots" in capsys.readouterr().err
    assert not (tmp_path / "r.json").exists()

"""The fresh picture's render in the pre-installed headless Chromium, against a SYNTHETIC
fixture page that stands in for the site: the same lock check, the same files read from the
same paths, and a stand-in ``window.snowlightMap`` whose glow layer counts the schools the
closings file lights, each on its own map day by the site's rule (web/src/data/map-day.ts:
its today until 3:30 PM on its district's clock, from the predictions file it is served, its
tomorrow from then; without the file, the day every contiguous clock agrees on)
(snowlight.social.render). Skipped where no Chromium is installed (the workflow installs one;
this machine and CI need none)."""

import argparse
import json
import threading
from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, cast

import pytest
from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

from snowlight.directory.points import encode
from snowlight.social import cli
from snowlight.social.cards import Card
from snowlight.social.picture import REGION_TRIES, Picture, Seen, Taken, calm_regions, choose
from snowlight.social.render import (
    GL_ARGS,
    HOSTS,
    SETTLE_AGAIN_MS,
    STATE,
    Attempt,
    RenderError,
    View,
    _centered,
    allowed,
    directory_of,
    guard,
    launch,
    live_root,
    lock_value,
    render,
)
from snowlight.social.rules import (
    Facts,
    chances_shown,
    closings_shown,
    mentions_chance,
    mentions_closings,
    parse_facts,
)
from snowlight.social.shot import CAPTURE_ERROR

LOCK = "c3ludGhldGlj"  # SYNTHETIC: this fixture's own lock value


def switches(chances: str, closings: str) -> Facts:
    """A SYNTHETIC facts file with the two switches as given and the A card's model line."""
    return parse_facts(
        f"- [{chances}] chances: SYNTHETIC chances. | terms: chance\n"
        f"- [{closings}] closings: SYNTHETIC closings on the map. | terms: closings\n"
        "- [LIVE] model: A prediction model trained on real closing records, not a guess.\n"
    )


SHOWN = switches("LIVE", "LIVE")
NO_CHANCES = switches("TESTING", "LIVE")
HELD_BACK = switches("TESTING", "COMING")
SCHOOLS = ["360000100001", "360000100002", "360000100003", "270000100001"]
DISTRICTS = ["3600001", "2700001"]
STAMP = {"generated_on": "2026-10-14", "schools": 4, "districts": 2}
POINTS = encode(
    [-78_880_000, -78_800_000, -78_700_000, -93_260_000],
    [42_890_000, 42_950_000, 42_800_000, 44_980_000],
    [0, 0, 0, 1],
    [0, 0, 0, 0],
    2,
)
META = json.dumps(
    {"generated_on": "2026-10-14", "ids": SCHOOLS, "districts": {"ids": DISTRICTS}}
).encode()

PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>fixture</title>
<style>body { margin: 0; background: #05070c; color: #dde; font: 16px sans-serif; }
#lock:not([hidden]) { position: fixed; inset: 0; background: #223; }</style></head><body>
<div id="lock" hidden>waitlist</div><div id="panel"></div>
<script>
if (localStorage.getItem('sl-lock') === '__LOCK__') { /* unlocked */ }
else { document.getElementById('lock').hidden = false; }
const NOW = Date.parse('__NOW__');
const day = (offset) => new Date(NOW + offset * 3600000).toISOString().slice(0, 10);
const today = day(-4) === day(-8) ? day(-4) : null;
// The site's map day (web/src/data/map-day.ts mapDay), for this fixture's four schools.
const DISTRICT = __DISTRICT__;
const STAMP = __STAMP__;
const CONTIGUOUS = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
  'America/Los_Angeles'];
const nextDay = (d) => new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const mapDay = (zone) => {
  if (zone === null) return today;
  if (zone === '*') {
    return today !== null && CONTIGUOUS.every((z) => mapDay(z) === today) ? today : null;
  }
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit',
      hourCycle: 'h23' }).formatToParts(new Date(NOW)).map((p) => [p.type, p.value]));
    const local = `${parts.year}-${parts.month}-${parts.day}`;
    return Number(parts.hour) * 60 + Number(parts.minute) >= 15 * 60 + 30 ? nextDay(local) : local;
  } catch { return null; }
};
const stats = { dust: 0, frames: 0, glowCount: __GLOW_OFFSET__, dustInView: 0 };
const at = new URLSearchParams(location.search).get('at');
const STALL = __STALL__;  // views whose map never settles
const NO_DUST = __NO_DUST__;  // views that draw no school specks in view
const zoom = (at ? Number(at.split(',')[2]) : 4.08) + __ZOOM_OFFSET__;
window.snowlightMap = {
  ready: false,
  loaded() { return this.ready; }, areTilesLoaded() { return true; }, isMoving() { return false; },
  getZoom() { return zoom; },
  getCenter() {
    const [lat, lng] = at ? at.split(',').map(Number) : [38.5, -96];
    return { lat, lng: lng + __LNG_OFFSET__ };
  },
  getLayer(id) { return id === 'snowlight-glow' ? { implementation: { stats } } : undefined; },
  // The basemap, as a chance render reads it (render.NAMES, render.QUIET_SCHOOLS).
  hidden: [],
  getStyle() { return { layers: __LAYERS__ }; },
  setLayoutProperty(id, name, value) { this.hidden.push(`${id} ${name} ${value}`); },
  queryRenderedFeatures({ layers }) {
    return __NAMES__.filter((name) => layers.includes(name.layer.id));
  },
  project([x, y]) { return { x, y }; },  // the fixture's names sit at pixels
};
(async () => {
  await fetch('/data/schools/meta.0a1b2c.json');
  await fetch('/data/schools/points.0a1b2c.bin');
  // As the site: school dust only between zoom 5 and 10.
  if (STALL.includes(at)) return;
  if (zoom > 5 && zoom < 10) {
    stats.dust = 4;
    stats.dustInView = NO_DUST.includes(at) ? 0 : __DUST_IN_VIEW__;
  }
  // The zones, as the site reads them: only a file for this directory (else every school here,
  // all in the contiguous US, keeps the day every clock agrees on).
  let zones = null;
  const predictions = await fetch('/live-root/v1/predictions/latest.json');
  if (predictions.ok) {
    const file = await predictions.json();
    if (file.schema_version === 1 && JSON.stringify(file.directory) === JSON.stringify(STAMP)) {
      zones = new Map(file.districts.map((row) => [row.district, row.time_zone]));
    }
  }
  const zoneOf = (school) => (zones === null ? '*' : (zones.get(DISTRICT[school]) ?? null));
  const closings = await fetch('/live-root/v1/live/closings.json');
  const groups = closings.ok ? (await closings.json()).days : [];
  const light = (zone) => {
    let count = __GLOW_OFFSET__;
    for (const group of groups) {
      let school = -1;
      for (const gap of group.gaps) {
        school += 1 + gap;
        if (mapDay(zone(school)) === group.day) count += 1;
      }
    }
    stats.glowCount = count;
  };
  // As live.ts may: light first without the zones, and relight by them once they are read.
  const LATE = __LATE_ZONES__;
  light(LATE > 0 ? () => '*' : zoneOf);
  if (LATE > 0) setTimeout(() => light(zoneOf), LATE);
  stats.frames = 1;
  window.snowlightMap.ready = true;
})();
</script></body></html>"""


@dataclass
class Site:
    now: datetime
    closings: dict[str, Any] | None = None
    predictions: dict[str, Any] | None = None
    alerts: dict[str, Any] | None = None
    """The ops-shaped alerts file (a storm render must never ask for it)."""
    lock: bool = True
    glow_offset: int = 0
    zoom_offset: float = 0.0
    lng_offset: float = 0.0
    dust_in_view: int = 3
    stall: list[str] = field(default_factory=list)
    """``at`` values whose map never settles."""
    no_dust: list[str] = field(default_factory=list)
    """``at`` values whose map draws no school specks in view."""
    requests: list[str] = field(default_factory=list)
    layers: list[dict[str, Any]] = field(default_factory=list)
    """The basemap's layers, and ``names`` the town names it shows (a chance render's)."""
    names: list[dict[str, Any]] = field(default_factory=list)
    late_zones_ms: int = 0
    """When over 0, the page first lights with no zones and relights by them this long after."""
    meta: bytes = META
    points: bytes = POINTS
    stamp: dict[str, Any] = field(default_factory=lambda: dict(STAMP))
    district: list[int] = field(default_factory=lambda: [0, 0, 0, 1])
    """The directory the fixture serves (a storm test serves a bigger one)."""


def _handler(site: Site) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args: object) -> None:
            return

        def _send(self, status: int, body: bytes, kind: str) -> None:
            self.send_response(status)
            self.send_header("content-type", kind)
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            path = self.path.split("?", 1)[0]
            site.requests.append(path)
            if path == "/":
                page = (
                    PAGE.replace("__LOCK__", LOCK if site.lock else "")
                    .replace("__NOW__", site.now.isoformat().replace("+00:00", "Z"))
                    .replace("__GLOW_OFFSET__", str(site.glow_offset))
                    .replace("__ZOOM_OFFSET__", str(site.zoom_offset))
                    .replace("__LNG_OFFSET__", str(site.lng_offset))
                    .replace("__DUST_IN_VIEW__", str(site.dust_in_view))
                    .replace("__STALL__", json.dumps(site.stall))
                    .replace("__NO_DUST__", json.dumps(site.no_dust))
                    .replace("__STAMP__", json.dumps(site.stamp))
                    .replace("__DISTRICT__", json.dumps(site.district))
                    .replace("__LATE_ZONES__", str(site.late_zones_ms))
                    .replace("__LAYERS__", json.dumps(site.layers))
                    .replace("__NAMES__", json.dumps(site.names))
                )
                if not site.lock:
                    page = page.replace("localStorage.getItem('sl-lock') === ''", "true")
                self._send(200, page.encode(), "text/html")
            elif path == "/data/schools/meta.0a1b2c.json":
                self._send(200, site.meta, "application/json")
            elif path == "/data/schools/points.0a1b2c.bin":
                self._send(200, site.points, "application/octet-stream")
            elif path == "/live-root/v1/live/closings.json" and site.closings is not None:
                self._send(200, json.dumps(site.closings).encode(), "application/json")
            elif path == "/live-root/v1/predictions/latest.json" and site.predictions is not None:
                self._send(200, json.dumps(site.predictions).encode(), "application/json")
            elif path == "/live-root/v1/live/alerts.json" and site.alerts is not None:
                self._send(200, json.dumps(site.alerts).encode(), "application/json")
            else:
                self._send(404, b"not found", "text/plain")

    return Handler


@pytest.fixture(scope="module")
def chromium() -> bool:
    try:
        with sync_playwright() as playwright:
            playwright.chromium.launch().close()
    except PlaywrightError:
        pytest.skip("no Chromium is installed here")
    return True


@pytest.fixture
def served(chromium: bool) -> Iterator[tuple[Site, str]]:
    assert chromium
    site = Site(now=datetime(2026, 12, 10, 12, 10, tzinfo=UTC))
    server = ThreadingHTTPServer(("127.0.0.1", 0), _handler(site))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield site, f"http://127.0.0.1:{server.server_address[1]}/"
    finally:
        server.shutdown()
        server.server_close()


def _predictions(chances: list[float]) -> dict[str, Any]:
    """Thursday's chances, still the day named at the site's 7:10 AM Eastern (a day is under
    way from 07:30 on each district's own clock), and no threat Friday."""
    return {
        "generated_at": "2026-12-10T12:00:00Z",
        "directory": STAMP,
        "days": ["2026-12-10", "2026-12-11"],
        "districts": [
            {
                "district": i,
                "time_zone": "America/New_York",
                "days": [{"state": "forecast", "p_no_school": c}, {"state": "no_threat"}],
            }
            for i, c in enumerate(chances)
        ],
    }


def _png_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    assert data.startswith(b"\x89PNG\r\n\x1a\n")
    return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")


def test_practice_mode_takes_the_national_map(served: tuple[Site, str], tmp_path: Path) -> None:
    site, base = served
    site.predictions = _predictions([0.01, 0.01])
    said: list[str] = []
    taken = render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None
    assert taken.kind == "national"
    assert (
        "Not in the picture: Snowlight's chance of no school on Thursday, December 10 is at most 1%"
    ) in taken.shows
    assert _png_size(tmp_path / "picture.png") == (1600, 900)
    note = Taken.model_validate_json((tmp_path / "picture.json").read_text())
    assert note == taken
    assert "/live-root/v1/predictions/latest.json" in site.requests
    assert not any(LOCK in line for line in said), "the lock value is never said"


def test_the_open_site_needs_no_lock(served: tuple[Site, str], tmp_path: Path) -> None:
    # Since go-live the page holds no lock: nothing goes into the browser's storage, and the map
    # shows for the picture as it does for every visitor.
    site, base = served
    site.lock = False
    site.predictions = _predictions([0.01, 0.01])
    said: list[str] = []
    taken = render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None
    assert taken.kind == "national"
    assert _png_size(tmp_path / "picture.png") == (1600, 900)
    assert not any(LOCK in line or "no lock" in line for line in said)


def test_lit_schools_zoom_in_and_match_the_glow(served: tuple[Site, str], tmp_path: Path) -> None:
    site, base = served
    site.closings = {
        "generated_at": "2026-12-10T12:05:00Z",
        "directory": STAMP,
        "days": [{"day": "2026-12-10", "gaps": [0, 0, 1], "statuses": [0, 1, 0]}],
    }
    taken = render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=lambda _line: None)
    assert taken is not None
    assert taken.kind == "closings"
    assert taken.lit == 3
    assert taken.query.startswith("?at=42.")
    assert "Across the country the map shows 3 schools" in taken.shows


def _zones() -> dict[str, Any]:
    """The predictions file the page is served, for its zones (SYNTHETIC): the New York
    district in Eastern time, the Minnesota one in Central, no threat on either day."""
    return {
        "schema_version": 1,
        "generated_at": "2026-12-10T12:00:00Z",
        "directory": STAMP,
        "days": ["2026-12-10", "2026-12-11"],
        "districts": [
            {"district": 0, "time_zone": "America/New_York", "days": [{"state": "no_threat"}] * 2},
            {"district": 1, "time_zone": "America/Chicago", "days": [{"state": "no_threat"}] * 2},
        ],
    }


@pytest.mark.parametrize(
    "case",
    [
        # 7:10 AM Eastern: every school's own today, Dec 10.
        ("2026-12-10T12:10:00", False, 3, "for December 10."),
        ("2026-12-10T12:10:00", True, 3, "for December 10."),
        # 5:49 PM Eastern, 4:49 PM Central: every school shows Dec 11. Today's rows light none.
        ("2026-12-10T22:49:00", False, 0, ""),
        ("2026-12-10T22:49:00", True, 2, "for December 11."),
        # 2:19 AM Eastern, 1:19 AM Central: no day is today everywhere, yet each school's is
        # Dec 11, and the page lights it.
        ("2026-12-11T07:19:00", False, 3, "for December 11."),
        ("2026-12-11T07:19:00", True, 3, "for December 11."),
    ],
)
def test_the_glow_and_the_words_count_each_school_on_its_own_map_day(
    served: tuple[Site, str], tmp_path: Path, case: tuple[str, bool, int, str]
) -> None:
    """The evening and the overnight runs (SYNTHETIC files): the page lights each school's row
    of its own map day, by the zones of the predictions file it is served, and the render's
    words count those same schools and name their day, so the shot is taken (a mismatch drops
    it). The rows: "today" (the first run's local day) for three schools; with ``both``, the
    next day for two."""
    site, base = served
    now, both, lit, days = case
    site.now = datetime.fromisoformat(now).replace(tzinfo=UTC)
    first = "2026-12-10" if now.startswith("2026-12-10") else "2026-12-11"
    second = "2026-12-11" if first == "2026-12-10" else "2026-12-12"
    groups = [{"day": first, "gaps": [0, 0, 1], "statuses": [0, 1, 0]}]
    if both:
        groups.append({"day": second, "gaps": [0, 1], "statuses": [2, 0]})
    site.closings = {
        "generated_at": now + "Z",
        "directory": STAMP,
        "days": groups,
    }
    site.predictions = _zones()
    said: list[str] = []
    taken = render(tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None, said
    assert taken.lit == lit
    assert "/live-root/v1/predictions/latest.json" in site.requests
    if lit:
        assert taken.kind == "closings"
        counted = f"the map shows {lit} schools closed, delayed, remote or dismissing early"
        assert f"{counted} {days}" in taken.shows
    else:
        assert taken.kind == "region"
        assert "No school is lit up" in taken.shows
    assert taken.seen.chance is None
    assert not mentions_chance(taken.shows)


def test_the_shot_waits_for_the_page_to_relight_by_the_zones(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """The overnight run (SYNTHETIC files) on a page that lights first with no zones (no school:
    no day is today everywhere) and relights by them only after both settled checks: the render
    waits for the glow it counted, and takes the shot."""
    site, base = served
    site.now = datetime(2026, 12, 11, 7, 19, tzinfo=UTC)
    site.closings = {
        "generated_at": "2026-12-11T07:19:00Z",
        "directory": STAMP,
        "days": [{"day": "2026-12-11", "gaps": [0, 0, 1], "statuses": [0, 1, 0]}],
    }
    site.predictions = _zones()
    site.late_zones_ms = SETTLE_AGAIN_MS + 2000
    said: list[str] = []
    taken = render(tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None, said
    assert taken.kind == "closings"
    assert taken.lit == 3
    assert not any("picture try" in line and "failed" in line for line in said), said


def test_a_high_chance_frames_its_district(served: tuple[Site, str], tmp_path: Path) -> None:
    site, base = served
    site.predictions = _predictions([0.02, 0.41])
    taken = render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=lambda _line: None)
    assert taken is not None
    assert taken.kind == "district"
    assert taken.query.startswith("?at=44.")
    assert "41%" in taken.shows
    assert taken.seen.chance is not None
    assert taken.seen.chance.text == "41%"
    assert taken.seen.focus is not None


def test_a_calm_region_must_draw_its_specks(served: tuple[Site, str], tmp_path: Path) -> None:
    site, base = served
    view = View("?at=42.9,-78.8,6.1", "western New York")
    taken = render(
        tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=lambda _line: None, view=view
    )
    assert taken is not None
    assert taken.kind == "region"
    assert taken.seen.place == "western New York"
    said: list[str] = []
    far = View("?at=42.9,-78.8,11", "western New York")
    assert (
        render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append, view=far)
        is None
    )
    assert any("drew no school specks" in line for line in said)


@pytest.mark.parametrize(
    "case",
    [
        (True, 1, 0.0, "the map lit 1 schools; the description counts 0"),
        (True, 0, 0.5, "the map opened at zoom 7.25, not the 6.75 asked"),
    ],
)
def test_a_picture_that_does_not_match_is_dropped_after_one_retry(
    served: tuple[Site, str], tmp_path: Path, case: tuple[bool, int, float, str]
) -> None:
    site, base = served
    lock, glow_offset, zoom_offset, problem = case
    site.lock, site.glow_offset, site.zoom_offset = lock, glow_offset, zoom_offset
    if zoom_offset:
        site.closings = {
            "generated_at": "2026-12-10T12:05:00Z",
            "directory": STAMP,
            "days": [{"day": "2026-12-10", "gaps": [0], "statuses": [0]}],
        }
    said: list[str] = []
    assert render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append) is None
    tries = [line for line in said if "picture try" in line]
    assert len(tries) == 2
    assert problem in tries[0]
    assert not any(LOCK in line for line in said), "the lock value is never said"
    assert not (tmp_path / "picture.png").exists()
    assert not (tmp_path / "picture.json").exists()


def test_the_pure_parts() -> None:
    assert lock_value("if (localStorage.getItem('sl-lock') === 'QUJD') {") == "QUJD"
    assert lock_value("<html></html>") is None
    assert live_root("https://h.example/v1/live/closings.json") == "https://h.example/v1/"
    with pytest.raises(RenderError):
        live_root("https://h.example/v1/closings.json")
    directory = directory_of(META, POINTS)
    assert directory.stamp() == STAMP
    with pytest.raises(RenderError, match="disagree"):
        directory_of(
            json.dumps({"generated_on": "x", "ids": [], "districts": {"ids": []}}).encode(), POINTS
        )
    with pytest.raises(RenderError, match="malformed"):
        directory_of(b"[]", POINTS)
    with pytest.raises(RenderError, match="malformed"):
        directory_of(META, b"nope")


def test_the_render_command_takes_a_view_only_with_its_place(
    capsys: pytest.CaptureFixture[str],
) -> None:
    args = argparse.Namespace(
        out="unused", site="", live_dir="", view="?at=40.9,-80.6,6.1", place="", fallback=True
    )
    assert cli._render(args) == 2
    assert "--view and --place go together" in capsys.readouterr().out


@pytest.mark.parametrize(("quiet", "code"), [(True, 0), (False, 1)])
def test_a_storm_render_that_fails_every_try_exits_red_and_a_quiet_map_green(
    capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch, quiet: bool, code: int
) -> None:
    """S5: no story (a quiet map, the site locked) exits 0; a storm render whose tries all
    failed exits 1 with a warning, as the queue's render does."""
    from snowlight.social import render as render_module  # noqa: PLC0415
    from snowlight.social import storm as storm_module  # noqa: PLC0415

    def fake_render(_out: Path, **options: Any) -> None:
        if quiet:
            options["no_story"]()

    monkeypatch.setattr(render_module, "render", fake_render)
    monkeypatch.setattr(storm_module, "cities_of", lambda _root: [])
    monkeypatch.setattr(storm_module, "state_shapes", lambda _root: {})
    monkeypatch.setattr(cli, "site_of", lambda _root: "live")
    args = argparse.Namespace(
        out="unused",
        site="",
        live_dir="",
        view="",
        place="",
        fallback=False,
        sandbox=False,
        storm=True,
        root=str(Path(__file__).resolve().parents[3]),
    )
    assert cli._render(args) == code
    out = capsys.readouterr().out
    if quiet:
        assert "no storm picture this run" in out
    else:
        assert "::warning::social: the storm render failed every try" in out


def test_a_calm_map_is_the_day_s_city_lights_never_the_bare_national_map(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """Nothing lit and no chance shown: the day's first region, specks checked in the page,
    with its states in the description; the national map only when every region tried drew
    no specks in view."""
    site, base = served
    said: list[str] = []
    taken = render(tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None
    first = calm_regions(site.now)[0]
    assert (taken.kind, taken.query, taken.seen.place) == ("region", first.query, first.place)
    assert f"over {first.place}" in taken.shows
    assert "faint white specks" in taken.shows
    assert any(f"region view {first.query}" in line for line in said), said
    site.dust_in_view = 0
    said.clear()
    bare = render(tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append)
    assert bare is not None
    assert bare.kind == "national"
    tried = [line for line in said if "drew no school specks" in line]
    assert len(tried) == REGION_TRIES, said
    assert any("every region tried drew no specks" in line for line in said), said


def _at(query: str) -> str:
    return query.removeprefix("?at=")


def test_a_region_with_no_specks_gives_way_to_the_next_region(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """The slot's first region draws no specks in view: the second region is taken, with its
    own place and description, never the national map."""
    site, base = served
    first, second = calm_regions(site.now)[:2]
    site.no_dust = [_at(first.query)]
    said: list[str] = []
    taken = render(tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None
    assert (taken.kind, taken.query, taken.seen.place) == ("region", second.query, second.place)
    assert f"over {second.place}" in taken.shows
    assert first.place not in taken.shows
    assert any(f"the {first.place} view failed" in line for line in said), said
    assert not any("national" in line for line in said), said


def test_a_region_that_does_not_settle_ends_the_attempt_never_the_national_map(
    served: tuple[Site, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A slow or broken page would only fail again: the attempt ends (the next attempt, or
    the library's card, follows), and no national map is taken on the same page."""
    site, base = served
    monkeypatch.setattr("snowlight.social.render.TIMEOUT_MS", 3000)
    first = calm_regions(site.now)[0]
    site.stall = [_at(first.query)]
    said: list[str] = []
    taken = render(
        tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append, attempts=1
    )
    assert taken is None
    assert any(f"the {first.place} view failed" in line and "attempt ends" in line for line in said)
    assert any("did not settle" in line for line in said), said
    assert not any("national view" in line for line in said), said
    assert not (tmp_path / "picture.png").exists()


def test_while_chances_are_testing_no_picture_or_card_gives_one(
    served: tuple[Site, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Rule F (SYNTHETIC predictions): a 74% district and a 1% nation give the national map,
    and neither the description, the cards' words nor their alt text hold any chance."""
    site, base = served
    site.predictions = _predictions([0.01, 0.74])
    said: list[str] = []
    read: list[Mapping[str, object] | None] = []
    zones = Attempt.zones

    def recorded(self: Attempt, page: Any, root: str) -> Mapping[str, object] | None:
        found = zones(self, page, root)
        read.append(found)
        return found

    monkeypatch.setattr(Attempt, "zones", recorded)
    chosen: list[dict[str, Any]] = []

    def chose(**given: Any) -> Picture:
        chosen.append(given)
        return choose(**given)

    monkeypatch.setattr("snowlight.social.render.choose", chose)
    taken = render(tmp_path, facts=NO_CHANCES, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None
    assert taken.kind == "region"
    # The picture is chosen with the file's zones but never its chances: while chances are
    # TESTING it is told no predictions at all, even though the render read the file.
    assert chosen, "the render chose no picture"
    for given in chosen:
        assert given["predictions"] is None, "the picture was given the chances"
        assert given["chances"] is False
        assert given["zones"] == site.predictions
    monkeypatch.setattr("snowlight.social.render.choose", choose)
    assert taken.seen.chance is None
    assert not mentions_chance(taken.shows)
    # The render reads the file itself, for each school's time zone alone: no chance of it is
    # said.
    assert read, "the render did not read the predictions file for the zones"
    assert all(found == site.predictions for found in read), read
    for post in ("dev-log", "waitlist"):
        card = Card.model_validate_json((tmp_path / f"{post}.json").read_text())
        assert not mentions_chance(card.alt), card.alt
    assert not any("74" in line or "chance" in line.lower() for line in said), said
    # The same files with chances LIVE give the district's chance picture.
    shown = render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append)
    assert shown is not None
    assert shown.kind == "district"


def test_the_render_command_reads_the_switch_from_the_facts_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import snowlight.social.render as module  # noqa: PLC0415 - the module the command imports

    got: dict[str, object] = {}

    def fake(out: Path, **kwargs: object) -> None:
        got.update(kwargs, out=out)

    monkeypatch.setattr(module, "render", fake)
    repo = Path(__file__).resolve().parents[3]
    args = argparse.Namespace(
        out=str(tmp_path),
        root=str(repo),
        site="",
        live_dir="",
        view="",
        place="",
        fallback=False,
        sandbox=True,
    )
    assert cli._render(args) == 1  # the fake made no picture
    assert got["sandbox"] is True, "the workflow's --sandbox reaches the browser's launch"
    facts = got["facts"]
    assert isinstance(facts, Facts)
    assert chances_shown(facts), "social/facts.md marks chances LIVE since go-live"
    assert closings_shown(facts), "social/facts.md marks closings LIVE (the reader is on)"
    assert got["out"] == tmp_path
    # No facts file: no picture at all (never a guess at the switch).
    got.clear()
    args.root = str(tmp_path)
    assert cli._render(args) == 1
    assert got == {}


def test_while_closings_are_not_live_no_picture_or_card_shows_them(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    """The closings switch (SYNTHETIC closings): a file lighting three schools today while the
    facts file marks closings COMING gives a calm region's map, the page is served a 404
    for the file (no glow), and neither the description, the cards' words nor their alt text
    say anything of closings."""
    site, base = served
    site.closings = {
        "generated_at": "2026-12-10T12:05:00Z",
        "directory": STAMP,
        "days": [{"day": "2026-12-10", "gaps": [0, 0, 1], "statuses": [0, 1, 0]}],
    }
    said: list[str] = []
    taken = render(tmp_path, facts=HELD_BACK, site=base, now=lambda: site.now, say=said.append)
    assert taken is not None
    assert taken.kind == "region"
    assert taken.lit == 0
    assert not taken.seen.closings_read
    assert not mentions_closings(taken.shows), taken.shows
    assert not mentions_chance(taken.shows)
    for post in ("dev-log", "waitlist"):
        card = Card.model_validate_json((tmp_path / f"{post}.json").read_text())
        assert not mentions_closings(card.alt), card.alt
    # The same files with closings LIVE give the closings view.
    shown = render(tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append)
    assert shown is not None
    assert shown.kind == "closings"


# -- the browser reaches only the site, its live files and its tiles, in its sandbox ------------


def test_only_the_site_its_live_files_and_its_tiles_may_be_fetched() -> None:
    hosts = HOSTS | {"127.0.0.1"}
    assert allowed("https://snowlightmap.com/data/schools/meta.0a1b.json", hosts)
    assert allowed("https://viaate.github.io/snowlight-live/v1/live/closings.json", hosts)
    assert allowed("https://tiles.openfreemap.org/planet/1/2/3.pbf", hosts)
    assert allowed("http://127.0.0.1:4797/", hosts)
    assert allowed("data:image/png;base64,AAAA", hosts)
    assert allowed("blob:https://snowlightmap.com/1234", hosts)
    for url in (
        "https://evil.example/x.js",
        "https://snowlightmap.com.evil.example/",
        "https://tiles.openfreemap.org.example/",
        "ftp://snowlightmap.com/",
        "file:///etc/passwd",
        "https://snowlight-api.example.workers.dev/session",
    ):
        assert not allowed(url, hosts), url


def test_the_guard_aborts_every_other_host_and_says_it_once(
    served: tuple[Site, str],
) -> None:
    _site, base = served
    said: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            context = browser.new_context()
            blocked = guard(context, HOSTS | {"127.0.0.1"}, said.append)
            page = context.new_page()
            page.goto(base + "nothing-here", wait_until="load")
            fetched = page.evaluate(
                """async () => {
                  const results = [];
                  for (const url of ['https://outside.invalid/a.js', 'https://outside.invalid/b',
                                     'https://snowlightmap.com.outside.invalid/']) {
                    try { await fetch(url); results.push('fetched'); }
                    catch { results.push('blocked'); }
                  }
                  return results;
                }"""
            )
        finally:
            browser.close()
    assert fetched == ["blocked", "blocked", "blocked"]
    assert blocked == {"outside.invalid", "snowlightmap.com.outside.invalid"}
    assert said == [
        "social: the picture's browser blocked a request to outside.invalid",
        "social: the picture's browser blocked a request to snowlightmap.com.outside.invalid",
    ]


def test_the_guard_keeps_every_websocket_off_the_network_and_webrtc_off_udp(
    served: tuple[Site, str],
) -> None:
    _site, base = served
    said: list[str] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            context = browser.new_context()
            blocked = guard(context, HOSTS | {"127.0.0.1"}, said.append)
            page = context.new_page()
            page.goto(base + "nothing-here", wait_until="load")
            # The test server speaks no WebSocket: a socket that reached it would fail. One
            # that opens was answered by the guard's stand-in, which reaches no server.
            opened = page.evaluate(
                """(url) => new Promise((done) => {
                  const socket = new WebSocket(url);
                  socket.onopen = () => done('stand-in');
                  socket.onerror = () => done('reached the network');
                  setTimeout(() => done('timeout'), 5000);
                })""",
                base.replace("http", "ws", 1) + "socket",
            )
        finally:
            browser.close()
    assert opened == "stand-in"
    assert "127.0.0.1" in blocked
    assert said == ["social: the picture's browser blocked a WebSocket to 127.0.0.1"]
    assert "--force-webrtc-ip-handling-policy=disable_non_proxied_udp" in GL_ARGS


class _Chromium:
    """A stand-in browser type whose sandbox cannot start (as for root, or a runner that
    forbids it)."""

    def __init__(self, *, sandbox_starts: bool) -> None:
        self.sandbox_starts = sandbox_starts
        self.launches: list[bool] = []

    def launch(self, **options: Any) -> str:
        self.launches.append(options["chromium_sandbox"])
        if options["chromium_sandbox"] and not self.sandbox_starts:
            raise PlaywrightError("No usable sandbox!")
        return "browser"


@pytest.mark.parametrize("sandbox_starts", [True, False])
def test_the_workflow_s_browser_runs_in_its_sandbox_when_the_runner_allows_it(
    *, sandbox_starts: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("HTTPS_PROXY", raising=False)
    said: list[str] = []
    chromium = _Chromium(sandbox_starts=sandbox_starts)
    assert launch(chromium, sandbox=True, say=said.append) == "browser"  # type: ignore[arg-type, comparison-overlap]
    if sandbox_starts:
        assert chromium.launches == [True]
        assert said == ["social: the picture's browser runs in its sandbox"]
    else:
        assert chromium.launches == [True, False]
        assert said[0].startswith(
            "::warning::social: the picture's browser could not start in its sandbox"
        )
        assert "reaching only snowlightmap.com, tiles.openfreemap.org, viaate.github.io" in said[0]
    local = _Chromium(sandbox_starts=False)
    assert launch(local, sandbox=False, say=said.append) == "browser"  # type: ignore[arg-type, comparison-overlap]
    assert local.launches == [False]


class RetriedMap:
    """A stand-in page for :meth:`Attempt.take` whose first shot meets Chromium's capture
    error, and whose map state is read from ``states`` in turn (SYNTHETIC)."""

    def __init__(self, *states: dict[str, object]) -> None:
        self.states = list(states)
        self.shots: list[object] = []

    def goto(self, url: str, **_: object) -> None:
        pass

    def add_style_tag(self, **_: object) -> None:
        pass

    def wait_for_timeout(self, timeout: float) -> None:
        pass

    def wait_for_function(self, _script: str, **_: object) -> bool:
        return True

    def evaluate(self, script: str) -> object:
        if script == f"({STATE})()":
            return self.states.pop(0)
        return True  # the frame waits

    def screenshot(self, **kwargs: object) -> bytes:
        self.shots.append(kwargs.get("path"))
        if len(self.shots) == 1:
            raise PlaywrightError(f"Page.screenshot: {CAPTURE_ERROR}")
        return b"SYNTHETIC png"


MAP: dict[str, object] = {"glow": 3, "dustInView": 40, "zoom": 3.4, "locked": False}


def take_retried(page: RetriedMap, tmp_path: Path) -> list[str]:
    said: list[str] = []
    attempt = Attempt(cast("Any", None), "https://synthetic.example.test/", said.append)
    picture = Picture(
        kind="national",
        query="",
        shows="SYNTHETIC",
        taken_at=datetime(2026, 12, 10, 12, tzinfo=UTC),
        current=True,
        lit=3,
        seen=Seen(lit=3),
    )
    attempt.take(cast("Any", page), picture, tmp_path)
    return said


def test_a_retried_map_shot_is_taken_only_of_the_map_that_was_checked(tmp_path: Path) -> None:
    page = RetriedMap(MAP, dict(MAP))
    said = take_retried(page, tmp_path)
    assert page.shots == [tmp_path / "picture.png"] * 2
    assert page.states == []  # the state was read again before the second shot
    assert said == [
        "::warning::social: the screenshot had no frame to capture (attempt 1 of 3);"
        " taking it again"
    ]


@pytest.mark.parametrize(
    "after",
    [
        {**MAP, "zoom": 3.45},  # still inside the zoom slack, but not the map that was checked
        {**MAP, "dustInView": 39},
        {**MAP, "glow": 2},  # no longer what the description counts
        {**MAP, "locked": True},
    ],
)
def test_a_map_that_changed_before_a_retried_shot_ends_the_attempt(
    after: dict[str, object], tmp_path: Path
) -> None:
    page = RetriedMap(MAP, after)
    with pytest.raises(RenderError):
        take_retried(page, tmp_path)
    assert len(page.shots) == 1  # no picture of the changed map


# -- storm renders (SYNTHETIC: one made-up district of 12 schools near Buffalo) -------------

STORM_IDS = [f"36000010{n:04d}" for n in range(12)]
STORM_STAMP = {"generated_on": "2026-10-14", "schools": 12, "districts": 2}


def _storm_site(site: Site) -> None:
    site.meta = json.dumps(
        {
            "generated_on": "2026-10-14",
            "ids": STORM_IDS,
            "districts": {
                "ids": ["3600001", "3600002"],
                "names": ["<District S> Schools", "<District T> Schools"],
            },
        }
    ).encode()
    site.points = encode(
        [-78_880_000 + 9_000 * n for n in range(12)],
        [42_890_000 + 7_000 * (n % 4) for n in range(12)],
        [0] * 12,
        [0] * 12,
        2,
    )
    site.stamp = dict(STORM_STAMP)
    site.district = [0] * 12
    site.predictions = {
        "schema_version": 1,
        "generated_at": "2026-12-10T12:00:00Z",
        "directory": STORM_STAMP,
        "days": ["2026-12-10", "2026-12-11"],
        "districts": [
            {"district": i, "time_zone": "America/New_York", "days": [{"state": "no_threat"}] * 2}
            for i in range(2)
        ],
    }
    site.closings = {
        "generated_at": "2026-12-10T12:05:00Z",
        "directory": STORM_STAMP,
        "days": [{"day": "2026-12-10", "gaps": [0] * 12, "statuses": [0] * 12}],
    }


def test_a_storm_render_frames_the_story_and_lays_the_storm_card_alone(
    served: tuple[Site, str], tmp_path: Path
) -> None:
    from snowlight.social.cards import StormNote  # noqa: PLC0415
    from snowlight.social.render import StormInputs  # noqa: PLC0415

    site, base = served
    _storm_site(site)
    site.alerts = {  # SYNTHETIC, in the ops file's shape: served, and never asked for
        "generated_at": "2026-12-10T12:00:00Z",
        "alerts": [{"district": 0, "event": "Winter Storm Warning", "ends": "2026-12-11"}],
    }
    said: list[str] = []
    storm = StormInputs("live", (), ())
    taken = render(
        tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append, storm=storm
    )
    assert taken is not None, said
    story = StormNote.model_validate_json((tmp_path / "story-1.json").read_text()).story
    assert (story.kind, story.where, story.closed, story.total) == (
        "d",
        "<District S> Schools",
        12,
        12,
    )
    assert taken.slot == story.slot == "storm-2026-12-10-m-d0-36"
    assert taken.kind == "closings"
    assert taken.lit == 12
    assert "zoomed to the closed schools of <District S> Schools" in taken.shows
    card = Card.model_validate_json((tmp_path / "storm-1.json").read_text())
    assert (card.post, card.style, card.file) == ("storm", "c", "storm-1.png")
    assert card.alt == (
        "Snowlight map of <District S>, New York: 12 schools closed today, Thu, Dec 10."
        " The closed schools glow."
    )
    assert len(taken.seen.marks) == 12
    assert {status for _, _, status in taken.seen.marks} == {0}
    assert _png_size(tmp_path / "storm-1.png") == (1600, 900)
    assert sorted(path.name for path in tmp_path.iterdir()) == [
        "picture.png",
        "storm-1.json",
        "storm-1.png",
        "story-1.json",
    ]
    assert not any(LOCK in line for line in said)
    assert "/live-root/v1/predictions/latest.json" in site.requests
    assert not any("alerts" in path for path in site.requests)
    site.alerts = None
    # The site opened the view somewhere else: the card would mark the wrong places.
    site.lng_offset = 0.5
    said.clear()
    storm_again = render(
        tmp_path, facts=SHOWN, site=base, now=lambda: site.now, say=said.append, storm=storm
    )
    assert storm_again is None
    assert any("the map did not open at the center asked" in line for line in said)
    site.lng_offset = 0.0


def _state_site(site: Site, count: int) -> None:
    """A SYNTHETIC state of ``count`` public schools in districts of 25, all closed."""
    stamp = {"generated_on": "2026-10-14", "schools": count, "districts": count // 25}
    owners = [n // 25 for n in range(count)]
    site.meta = json.dumps(
        {
            "generated_on": "2026-10-14",
            "ids": [f"36{owner:05d}{n:05d}" for n, owner in enumerate(owners)],
            "districts": {
                "ids": [f"36{n:05d}" for n in range(count // 25)],
                "names": [f"<District {n}> Schools" for n in range(count // 25)],
            },
        }
    ).encode()
    site.points = encode(
        [-78_500_000 + 50_000 * (n % 70) for n in range(count)],
        [42_100_000 + 60_000 * (n // 70) for n in range(count)],
        owners,
        [0] * count,
        count // 25,
    )
    site.stamp = stamp
    site.district = owners
    site.predictions = {
        "schema_version": 1,
        "generated_at": "2026-12-10T12:00:00Z",
        "directory": stamp,
        "days": ["2026-12-10", "2026-12-11"],
        "districts": [
            {"district": i, "time_zone": "America/New_York", "days": [{"state": "no_threat"}] * 2}
            for i in range(count // 25)
        ],
    }
    site.closings = {
        "generated_at": "2026-12-10T12:05:00Z",
        "directory": stamp,
        "days": [{"day": "2026-12-10", "gaps": [0] * count, "statuses": [0] * count}],
    }


@pytest.mark.parametrize("count", [700, 2100])
def test_a_big_storms_report_goes_through_the_hand_over_and_posts(
    served: tuple[Site, str], tmp_path: Path, capsys: pytest.CaptureFixture[str], count: int
) -> None:
    """The render's own files, through the real relay-out and relay-in, to the post job: the
    picture's note stays small however many schools are lit."""
    from shapely.geometry import box  # noqa: PLC0415

    from snowlight.cli import main  # noqa: PLC0415
    from snowlight.social.render import StormInputs  # noqa: PLC0415
    from social import test_post_storm as posting  # noqa: PLC0415
    from social.fakes import World  # noqa: PLC0415

    site, base = served
    _state_site(site, count)
    storm = StormInputs("live", (), (("New York", box(-80.0, 40.5, -71.8, 45.1)),))
    made = tmp_path / "render"
    said: list[str] = []
    taken = render(made, facts=SHOWN, site=base, now=lambda: site.now, say=said.append, storm=storm)
    assert taken is not None, said
    assert len(taken.seen.marks) >= count * 0.9, "the card is made from every school in view"
    assert (made / "storm-1.png").is_file(), said
    capsys.readouterr()
    assert main(["social", "relay-out", "--dir", str(made)]) == 0
    log = capsys.readouterr().out
    assert "::" not in log
    digest = log.rsplit("(digest ", 1)[1].split(")")[0]
    (tmp_path / "render.log").write_text(log)
    folder = tmp_path / "picture"
    words = ["--log", str(tmp_path / "render.log"), "--digest", digest, "--out", str(folder)]
    assert main(["social", "relay-in", *words]) == 0
    assert sorted(path.name for path in folder.iterdir()) == [
        "storm-1.json",
        "storm-1.png",
        "story-1.json",
    ]
    world = World()
    runner = posting.Storm(tmp_path / "post", world)
    runner.now, runner.picture = site.now, folder
    assert runner() == 0
    assert len(world.x.posts) == 1, runner.log
    assert f"{count:,} public schools closed" in world.x.posts[0]["text"]


def test_a_locked_storm_render_writes_nothing(served: tuple[Site, str], tmp_path: Path) -> None:
    from snowlight.social.render import StormInputs  # noqa: PLC0415

    site, base = served
    _storm_site(site)
    said: list[str] = []
    for stale in ("story-1.json", "storm-1.png", "storm-3.json", "picture.json"):
        (tmp_path / stale).write_text("{}")  # from an earlier render
    taken = render(
        tmp_path,
        facts=SHOWN,
        site=base,
        now=lambda: site.now,
        say=said.append,
        storm=StormInputs("locked", (), ()),
    )
    assert taken is None
    assert "the site is not open: no storm story" in "\n".join(said)
    assert sorted(path.name for path in tmp_path.iterdir()) == []


@pytest.mark.parametrize(
    ("center", "ok"),
    [([-85.1, 41.2], True), ([-85.1005, 41.2], True), ([-85.2, 41.2], False), (None, False),
     ([-85.1], False)],
)  # fmt: skip
def test_a_storm_picture_must_open_at_the_center_asked(center: object, ok: bool) -> None:
    """The card draws the story's schools by the view asked, so a view the site moved (far
    off the contiguous US) is no picture."""
    assert _centered("?at=41.2000,-85.1000,10", center) is ok
    assert not _centered("", center)

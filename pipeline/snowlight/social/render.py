"""Takes a post's fresh picture of the real site in headless Chromium (``snowlight social
render``, the social-post workflow's Render step, which holds no secret).

One attempt:

1. Read the site's lock value from its own page, and set it in this browser's storage only
   (the way web/e2e/waitlist.spec.ts unlocks it), so the map shows instead of the waitlist.
   The value is never printed or written anywhere.
2. Open the map at :data:`FILES_VIEW`, signed out, and keep the bytes of the files it reads:
   the school directory (``schools/meta.*.json``, ``schools/points.*.bin``) and
   ``live/closings.json`` from the live root the page names (the site reads them only at the
   zooms it draws schools at, not at the national view). Keep ``predictions/latest.json``
   too: the page's own read when it made one, else read from the same root. It is read for
   each school's time zone, which decides the day the map lights each school on (from 3:30 PM
   on its clock, its tomorrow), and for a chance only while the facts file marks chances
   LIVE. While it marks closings
   not LIVE, the closings file is dropped: nothing is said about it and the page is served a
   404 for it (as in practice mode), so no school glows in the picture.
3. :func:`snowlight.social.picture.choose` picks the view and writes what it shows. When it
   is the national map with nothing on it (nothing lit, no chance shown), the day's regions
   (:func:`snowlight.social.picture.calm_regions`) are tried first: city lights, every school
   a faint speck, checked in the page; the national map only when every region tried fails.
   For the image library, :func:`snowlight.social.picture.region` takes a calm view asked
   for.
4. Open that view with the page served exactly those live files, hide every piece of the
   site's interface with a style injected in this page only (:data:`MAP_ONLY`), wait until
   the map is at rest with every tile in (:data:`SETTLED`, twice), check that it lit as many
   schools as the description counts, at the zoom asked, with the waitlist gone, and take a
   1600 x 900 PNG of the map alone. The branded card is laid over it afterwards
   (:mod:`snowlight.social.cards`).

The browser reaches only :data:`HOSTS` (the site, its live files and its map tiles; every
other request is aborted, :func:`guard`), and in the workflow it runs in Chromium's sandbox
(:func:`launch`; the render job also holds no secret and writes no cache). The card pages it
lays out next reach no network at all.

A failed attempt gets one more; a second failure exits 1 with no picture, and the post step
then uses the library's newest card with its own day and description (:mod:`.post`). The
result is ``picture.png`` (the map alone) and ``picture.json`` (:class:`Taken`) in the output
folder, and the branded card for each kind of post over it, ``dev-log.png`` and
``waitlist.png`` with their notes (:class:`snowlight.social.cards.Card`). A storm run's render
(``--storm``) makes up to three storm cards alone, and a chance run's (``--chance``) up to three
chance cards, each over its own picture (:func:`_storms`, :func:`_chances`).
"""

import json
import os
import re
from collections.abc import Callable, Collection, Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Final
from urllib.parse import urlsplit

import numpy as np
from playwright.sync_api import (
    Browser,
    BrowserContext,
    BrowserType,
    Page,
    Route,
    WebSocketRoute,
    sync_playwright,
)
from playwright.sync_api import Error as PlaywrightError
from pydantic import TypeAdapter, ValidationError
from shapely.geometry.base import BaseGeometry

from snowlight.directory.points import PointsFormatError, decode
from snowlight.social import storm as storms
from snowlight.social.cards import (
    POSTS,
    CardError,
    ChanceNote,
    Chances,
    Name,
    Post,
    StormNote,
    chance_card,
    compose,
    storm_card,
)
from snowlight.social.chance import STORIES, find_chance
from snowlight.social.chance import Told as ToldChance
from snowlight.social.content import Site
from snowlight.social.picture import (
    CHANCE_CLOSE,
    FILE,
    HEIGHT,
    NOTE,
    REGION_TRIES,
    SHOWN_ZONE,
    WIDTH,
    ChancePicture,
    Directory,
    NoPictureError,
    Picture,
    PictureError,
    Taken,
    calm_regions,
    chance_picture,
    choose,
    lit_schools,
    project,
    region,
    school_zones,
    story_picture,
)
from snowlight.social.rules import Facts, chances_shown, closings_shown
from snowlight.social.shot import screenshot

SITE: Final = "https://snowlightmap.com/"
LOCK_KEY: Final = "sl-lock"
LOCK_VALUE: Final = re.compile(r"getItem\(\s*'sl-lock'\s*\)\s*===\s*'([A-Za-z0-9+/=]{1,64})'")
META: Final = re.compile(r"/data/schools/meta\.[0-9a-f]+\.json$")
POINTS: Final = re.compile(r"/data/schools/points\.[0-9a-f]+\.bin$")
CLOSINGS: Final = "live/closings.json"
PREDICTIONS: Final = "predictions/latest.json"
GLOW_LAYER: Final = "snowlight-glow"
ATTEMPTS: Final = 2
TIMEOUT_MS: Final = 120_000
"""How long one wait in an attempt may take (SwiftShader draws the map on the CPU)."""
ZOOM_SLACK: Final = 0.05
CENTER_SLACK: Final = 3.0
"""How many pixels off its asked center a storm picture may open."""
FILES_VIEW: Final = "?at=40.9000,-80.6000,6.1"
"""A view where the site reads the school directory and the closings file (it reads them
only between zoom 5 and 10): the Great Lakes and the Northeast."""
GL_ARGS: Final = (
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
)
"""The browser's switches: WebGL in software, and WebRTC kept off direct UDP (the host list of
:func:`guard` covers requests and WebSockets; this covers the one channel a route cannot)."""
HOSTS: Final = frozenset({"snowlightmap.com", "viaate.github.io", "tiles.openfreemap.org"})
"""The only hosts the picture's browser may reach (and the ``--site`` host, for a dry run
against a local build): the site, its live files and its map tiles. Every other request is
aborted, so a page or a tile can pull nothing else into the browser."""

MAP_ONLY: Final = """
html, body { background: #000 !important; }
body * { visibility: hidden !important; }
main.stage > .map, main.stage > .map * { visibility: visible !important; }
main.stage > .map .maplibregl-control-container,
main.stage > .map .maplibregl-control-container * { visibility: hidden !important; }
*, *::before, *::after {
  transition: none !important; animation: none !important; caret-color: transparent !important;
}
"""
"""Hides every piece of the site's interface (header, search, menu, account button, legend,
panels, the waitlist, credits) in this headless page only, keeping the layout (visibility,
not display), so the map frames itself exactly as the site does."""
SETTLE_AGAIN_MS: Final = 2500
"""The pause between the two settled checks: late tiles and the glow's first frames."""
RELIGHT_MS: Final = 10_000
"""How long the shot waits, after the map settles, for it to light the schools the picture
counts."""
SETTLED: Final = """() => {
  if (document.querySelector('svg.still') !== null) return false;
  const map = window.snowlightMap;
  if (map === undefined || !map.loaded() || !map.areTilesLoaded() || map.isMoving()) return false;
  const stats = map.getLayer('snowlight-glow')?.implementation?.stats;
  const z = map.getZoom();
  // The site holds school dust only between zoom 5 and 10 (web/src/map/glow-mount.ts):
  // outside that band a settled map has none.
  return stats !== undefined && stats.frames > 0 && (stats.dust > 0 || !(z > 5 && z < 10));
}"""
WHY_NOT: Final = """() => {
  const map = window.snowlightMap;
  const stats = map?.getLayer('snowlight-glow')?.implementation?.stats;
  return { still: document.querySelector('svg.still') !== null, map: map !== undefined,
    loaded: map?.loaded() ?? null, tiles: map?.areTilesLoaded() ?? null,
    moving: map?.isMoving() ?? null, dust: stats?.dust ?? null, frames: stats?.frames ?? null,
    zoom: map?.getZoom() ?? null };
}"""
"""What a map that did not settle was waiting for (no value from the page's storage)."""
STATE: Final = """() => {
  const map = window.snowlightMap;
  const stats = map?.getLayer('snowlight-glow')?.implementation?.stats;
  const lock = document.getElementById('lock');
  return {
    glow: stats === undefined ? -1 : stats.glowCount,
    dustInView: stats?.dustInView ?? 0,
    zoom: map?.getZoom() ?? -1,
    locked: lock !== null && !lock.hidden,
  };
}"""
CENTER: Final = """() => {
  const center = window.snowlightMap?.getCenter();
  return center === undefined ? null : [center.lng, center.lat];
}"""
"""The map's center ([lng, lat])."""
TWO_FRAMES: Final = """() => new Promise((done) =>
  requestAnimationFrame(() => requestAnimationFrame(() => done(true))))"""


QUIET_SCHOOLS: Final = """() => {
  const map = window.snowlightMap;
  for (const layer of map.getStyle().layers) {
    if (layer.source === 'schools') map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
}"""
"""Takes the site's white school marks off a close view (from zoom 9, web/src/map/basemap/
schools.ts), in this page only: a chance card draws its own over them, small and gray."""
NAMES: Final = r"""() => {
  const map = window.snowlightMap;
  const layers = map.getStyle().layers.filter((layer) => layer.type === 'symbol'
    && layer.layout?.['text-transform'] !== 'uppercase'
    && (layer.source === 'us-cities' || layer['source-layer'] === 'place'));
  const pen = document.createElement('canvas').getContext('2d');
  // The lines MapLibre breaks a name into (its shaping's own rule): the breaks that leave the
  // lines most even around their mean width. It sets each letter by its own width, with no
  // kerning, and a line's width leaves the spaces out.
  const linesOf = (text, most, spacing) => {
    const wide = (letters) =>
      [...letters].reduce((sum, letter) => sum + pen.measureText(letter).width + spacing, 0);
    const parts = text.split(/(?<=[ &)+\-/\u00b7\u2010\u2013\u2027])|(?=\()/u);
    const width = (from, to) => wide(parts.slice(from, to).join('').replaceAll(' ', ''));
    const target = wide(text) / Math.max(1, Math.ceil(wide(text) / most));
    let best = [Infinity, [text]];
    for (let cuts = 0; cuts < 2 ** Math.min(parts.length - 1, 10); cuts++) {
      const lines = [];
      let from = 0;
      let bad = 0;
      for (let to = 1; to <= parts.length; to++) {
        const last = to === parts.length;
        if (!last && !(cuts & (1 << (to - 1)))) continue;
        const off = (width(from, to) - target) ** 2;
        bad += !last ? off : width(from, to) < target ? off / 2 : off * 2;
        lines.push(parts.slice(from, to).join('').trim());
        from = to;
      }
      if (bad < best[0]) best = [bad, lines];
    }
    return best[1];
  };
  const names = new Map();
  for (const place of map.queryRenderedFeatures({ layers: layers.map((layer) => layer.id) })) {
    if (place.geometry.type !== 'Point') continue;
    const style = place.layer.layout;
    const size = style['text-size'];
    const [right, down] = style['text-offset'] ?? [0, 0];
    const text = String(style['text-field']).trim();
    const at = map.project(place.geometry.coordinates);
    if (!text || !(size > 0)) continue;
    // MapLibre reads the weight from the font's name and draws every letter at 48 px.
    const spacing = style['text-letter-spacing'] ?? 0;
    const weight = /medium/i.test(style['text-font'][0]) ? 500 : 400;
    pen.font = `${weight} 48px ${style['text-font'].map((font) => `"${font}"`).join(', ')}`;
    const x = at.x + right * size;
    const y = at.y + down * size;
    const ink = place.layer.paint?.['text-color'];
    names.set(`${text} ${Math.round(x)} ${Math.round(y)}`, {
      lines: linesOf(text, (style['text-max-width'] ?? 10) * 48, spacing * 48), x, y, size,
      spacing, leading: style['text-line-height'] ?? 1.2, color: String(ink),
    });
  }
  return [...names.values()];
}"""
"""The town names the map shows, as it shows them (:class:`snowlight.social.cards.Name`): a
chance card writes the ones its lights would hide again, over them."""


class RenderError(RuntimeError):
    """An attempt did not give a picture that matches its description (safe for the log)."""


class NoSpecksError(RenderError):
    """A region's map drew no school specks in view: the next region may still (:func:`_calm`)."""


@dataclass(frozen=True, slots=True)
class View:
    """A calm view asked for by hand (the image library): the query and the place's name."""

    query: str
    place: str


MORE_FOR: Final = timedelta(minutes=4)
"""How long after its stories were found a storm render that has a card may still start the next
story's: a map that hangs costs two minutes or more, and the post job wants the closings under
20 minutes old (:data:`snowlight.social.picture.FRESH`)."""


@dataclass(frozen=True, slots=True)
class StormInputs:
    """What a ``--storm`` or ``--chance`` render reads beside the page's files: whether the
    checked-out site is open (:func:`snowlight.social.content.site_of`), the map's city points
    and the state outlines (:func:`snowlight.social.storm.cities_of`,
    :func:`~.storm.state_shapes`)."""

    site: Site | None
    cities: tuple[storms.City, ...]
    shapes: tuple[tuple[str, BaseGeometry], ...]


class NoStoryError(RenderError):
    """A storm or chance render with no story to picture (a quiet map, a locked site): nothing
    to take."""


@dataclass(slots=True)
class Kept:
    """A file the page read: where from, its status, headers and bytes."""

    url: str
    status: int
    headers: dict[str, str]
    body: bytes = field(repr=False)


def lock_value(html: str) -> str | None:
    """The site's unlock value, from its own page (never printed); None for an open page.

    Since go-live the site carries no lock, so its page holds none and nothing is put in the
    browser's storage; a re-locked page (the waitlist again) holds one, and the map shows past it.
    """
    found = LOCK_VALUE.search(html)
    return None if found is None else found.group(1)


def live_root(closings_url: str) -> str:
    """The live root the page names, from the closings file's address."""
    if not closings_url.endswith(CLOSINGS):
        raise RenderError("the closings file is not at live/closings.json")
    return closings_url.removesuffix(CLOSINGS)


def directory_of(meta: bytes, points: bytes) -> Directory:
    """The deployed directory from ``meta.json`` and ``points.bin``.

    Raises:
        RenderError: either file is malformed, or they disagree.
    """
    try:
        parsed = json.loads(meta)
        decoded = decode(points)
    except (ValueError, PointsFormatError) as error:
        raise RenderError(f"the school directory is malformed ({type(error).__name__})") from None
    ids = parsed.get("ids") if isinstance(parsed, dict) else None
    districts = parsed.get("districts") if isinstance(parsed, dict) else None
    district_ids = districts.get("ids") if isinstance(districts, dict) else None
    names = districts.get("names", []) if isinstance(districts, dict) else []
    generated_on = parsed.get("generated_on") if isinstance(parsed, dict) else None
    if (
        not isinstance(ids, list)
        or not isinstance(district_ids, list)
        or not isinstance(generated_on, str)
        or not isinstance(names, list)
        or not all(isinstance(value, str) for value in ids + district_ids + names)
    ):
        raise RenderError("the school directory's meta.json is malformed")
    if len(ids) != len(decoded) or len(district_ids) != decoded.district_count:
        raise RenderError("the school directory's meta.json and points.bin disagree")
    if names and len(names) != len(district_ids):
        raise RenderError("the school directory's district names and ids disagree")
    return Directory(generated_on, tuple(ids), tuple(district_ids), decoded, tuple(names))


def _json(kept: Kept | None) -> Mapping[str, object] | None:
    """A live file's JSON; ``None`` when the page got none (a 404 in practice mode)."""
    if kept is None or kept.status != 200:  # noqa: PLR2004
        return None
    try:
        value = json.loads(kept.body)
    except ValueError:
        raise RenderError(f"{kept.url.rsplit('/', 1)[-1]} is not JSON") from None
    if not isinstance(value, dict):
        raise RenderError(f"{kept.url.rsplit('/', 1)[-1]} is not a JSON object")
    return value


def allowed(url: str, hosts: Collection[str]) -> bool:
    """Whether the picture's browser may fetch ``url``: an https (or, for a local dry run,
    http) address on one of ``hosts``, or a ``data:`` or ``blob:`` one."""
    parts = urlsplit(url)
    if parts.scheme in {"data", "blob"}:
        return True
    return parts.scheme in {"https", "http"} and (parts.hostname or "") in hosts


def guard(context: BrowserContext, hosts: Collection[str], say: Callable[[str], None]) -> set[str]:
    """Abort every request of ``context`` to a host outside ``hosts``, and answer every
    WebSocket with a stand-in that reaches no server (the site opens none; a request route
    cannot see one); the blocked hosts, each said once (the host only: never a path or a
    query)."""
    blocked: set[str] = set()

    def handler(route: Route) -> None:
        url = route.request.url
        if allowed(url, hosts):
            route.fallback()
            return
        host = urlsplit(url).hostname or urlsplit(url).scheme
        if host not in blocked:
            blocked.add(host)
            say(f"social: the picture's browser blocked a request to {host}")
        route.abort("blockedbyclient")

    def socket(route: WebSocketRoute) -> None:
        # Never connect_to_server: the page gets a socket that reaches no server at all.
        # (Closing it from this handler would wait on the page forever in the sync API.)
        host = urlsplit(route.url).hostname or urlsplit(route.url).scheme
        if host not in blocked:
            blocked.add(host)
            say(f"social: the picture's browser blocked a WebSocket to {host}")

    context.route("**/*", handler)
    context.route_web_socket(re.compile(".*"), socket)
    return blocked


@dataclass(slots=True)
class Attempt:
    """One attempt's browser context and the files its page read."""

    context: BrowserContext
    site: str
    say: Callable[[str], None]
    kept: dict[str, Kept] = field(default_factory=dict)
    serve: dict[str, Kept] = field(default_factory=dict)
    live: Path | None = None
    hosts: frozenset[str] = HOSTS

    def _keep(self, name: str) -> Callable[[Route], None]:
        def handler(route: Route) -> None:
            url = route.request.url
            served = self.serve.get(name)
            if served is not None:
                route.fulfill(status=served.status, headers=served.headers, body=served.body)
                return
            if self.live is not None and name in {"closings", "predictions"}:
                path = self.live / (CLOSINGS if name == "closings" else PREDICTIONS)
                found = path.is_file()
                kept = Kept(
                    url,
                    200 if found else 404,
                    {"content-type": "application/json", "access-control-allow-origin": "*"},
                    path.read_bytes() if found else b"{}",
                )
                self.kept[name] = kept
                route.fulfill(status=kept.status, headers=kept.headers, body=kept.body)
                return
            response = route.fetch()
            self.kept[name] = Kept(url, response.status, dict(response.headers), response.body())
            route.fulfill(response=response)

        return handler

    def watch(self, page: Page) -> None:
        page.route(META, self._keep("meta"))
        page.route(POINTS, self._keep("points"))
        page.route(re.compile(re.escape(CLOSINGS) + r"$"), self._keep("closings"))
        page.route(re.compile(re.escape(PREDICTIONS) + r"$"), self._keep("predictions"))

    def settle(self, page: Page) -> None:
        """Wait until the map is at rest with every tile in, twice (late tiles and the
        glow's first frames come between), then two more frames. The expression is invoked:
        a bare function string is truthy and would pass at once."""
        for wait in (0, SETTLE_AGAIN_MS):
            page.wait_for_timeout(wait)
            try:
                page.wait_for_function(f"({SETTLED})()", timeout=TIMEOUT_MS, polling=250)
            except PlaywrightError:
                state = page.evaluate(f"({WHY_NOT})()")
                raise RenderError(f"the map did not settle: {json.dumps(state)}") from None
        page.evaluate(TWO_FRAMES)

    def files(self, page: Page) -> tuple[Directory, Mapping[str, object] | None, str]:
        """The directory and closings the map read, and the live root. The site reads them
        only at the zooms it draws schools at, so this opens :data:`FILES_VIEW`."""
        page.goto(self.site + FILES_VIEW, wait_until="load", timeout=TIMEOUT_MS)
        self.settle(page)
        waited = 0
        while "closings" not in self.kept and waited < TIMEOUT_MS:
            page.wait_for_timeout(250)
            waited += 250
        meta, points = self.kept.get("meta"), self.kept.get("points")
        if meta is None or points is None or meta.status != 200 or points.status != 200:  # noqa: PLR2004
            raise RenderError("the page did not read the school directory")
        closings = self.kept.get("closings")
        if closings is None:
            raise RenderError("the page did not ask for the closings file")
        return directory_of(meta.body, points.body), _json(closings), live_root(closings.url)

    def hide_closings(self) -> None:
        """Serve the page a 404 for the closings file from now on (no school glows)."""
        kept = self.kept.get("closings")
        if kept is not None:
            self.kept["closings"] = Kept(
                kept.url,
                404,
                {"content-type": "application/json", "access-control-allow-origin": "*"},
                b"{}",
            )

    def predictions(self, page: Page, root: str) -> Mapping[str, object] | None:
        if self.live is not None:
            path = self.live / PREDICTIONS
            body, status = (path.read_bytes(), 200) if path.is_file() else (b"{}", 404)
            headers = {"content-type": "application/json", "access-control-allow-origin": "*"}
        else:
            if not allowed(root + PREDICTIONS, self.hosts):
                raise RenderError("the live root is not on a host the picture may reach")
            response = page.request.get(root + PREDICTIONS, timeout=TIMEOUT_MS)
            body, status, headers = response.body(), response.status, dict(response.headers)
        kept = Kept(root + PREDICTIONS, status, headers, body)
        self.kept["predictions"] = kept
        return _json(kept)

    def zones(self, page: Page, root: str) -> Mapping[str, object] | None:
        """The predictions file the page lights each school's day by (its time zones): the
        page's own read when it made one, else read from ``root`` (:meth:`predictions`); kept
        either way, so the page is served these same bytes (:meth:`take`) and the picture's
        words count the schools it lights. ``None`` when the read gave no file (the page then
        tells each school's day without the zones, as the description does)."""
        kept = self.kept.get("predictions")
        if kept is not None:
            return _json(kept)
        return self.predictions(page, root)

    def take(self, page: Page, picture: Picture, out: Path) -> None:
        """Open the picture's view with the described files, hide the site's interface, and
        check the map before the shot: as many schools lit as the description counts, at
        the zoom asked, and school specks drawn where the description says so."""
        for name in ("closings", "predictions"):
            kept = self.kept.get(name)
            if kept is not None:
                self.serve[name] = kept
        page.goto(self.site + picture.query, wait_until="load", timeout=TIMEOUT_MS)
        page.add_style_tag(content=MAP_ONLY)
        self.settle(page)
        if picture.kind == "chance" and (_zoom(picture.query) or 0.0) >= CHANCE_CLOSE:
            page.evaluate(f"({QUIET_SCHOOLS})()")
            self.settle(page)
        self.relit(page, picture)
        checked = self.check(page, picture)

        def again() -> None:
            # A retried shot is taken only of the map that was checked: the same state.
            state = self.check(page, picture)
            if state != checked:
                raise RenderError(
                    f"the map changed before the shot was taken again: {json.dumps(state)}"
                )

        screenshot(page, out / FILE, say=self.say, again=again)

    def relit(self, page: Page, picture: Picture) -> None:
        """Wait, at most :data:`RELIGHT_MS`, until the map lights as many schools as the picture
        counts: the page may light first and relight by the zones of the predictions file once
        it reads them (live.ts), after the map has settled. Then two more frames. When it does
        not, :meth:`check` says what the map lit."""
        try:
            page.wait_for_function(
                f"(lit) => ({STATE})().glow === lit",
                arg=picture.lit,
                timeout=RELIGHT_MS,
                polling=250,
            )
        except PlaywrightError:
            return
        page.evaluate(TWO_FRAMES)

    def check(self, page: Page, picture: Picture) -> dict[str, object]:
        """The map's state, once it matches the picture: as many schools lit as the
        description counts, at the zoom asked, the lock gone, and school specks drawn where
        the description says so."""
        state = page.evaluate(f"({STATE})()")
        if not isinstance(state, dict):
            raise RenderError("the page's state could not be read")
        if state.get("locked") is not False:
            raise RenderError("the waitlist lock still shows")
        if state.get("glow") != picture.lit:
            raise RenderError(
                f"the map lit {state.get('glow')} schools; the description counts {picture.lit}"
            )
        asked = _zoom(picture.query)
        zoom = state.get("zoom")
        if asked is not None and (
            not isinstance(zoom, int | float) or abs(float(zoom) - asked) > ZOOM_SLACK
        ):
            raise RenderError(f"the map opened at zoom {zoom}, not the {asked} asked")
        framed = picture.seen.marks or picture.kind == "chance"
        if framed and not _centered(picture.query, page.evaluate(f"({CENTER})()")):
            # The card marks the story's schools by where the view asked puts them.
            raise RenderError("the map did not open at the center asked")
        if picture.kind == "region" and not state.get("dustInView"):
            raise NoSpecksError("the map drew no school specks; the description says it does")
        return state


def _zoom(query: str) -> float | None:
    """The zoom an ``?at=lat,lon,zoom`` query asks for."""
    if not query.startswith("?at="):
        return None
    try:
        return float(query.removeprefix("?at=").split(",")[2])
    except (IndexError, ValueError):
        raise RenderError(f"the view {query} is malformed") from None


def _centered(query: str, center: object) -> bool:
    """Whether the map's ``center`` ([lng, lat]) is the one ``query`` asks for, within
    :data:`CENTER_SLACK` pixels (the site moves a view it does not allow: far off the
    contiguous US)."""
    asked = _zoom(query)
    if asked is None or not isinstance(center, list) or len(center) != 2:  # noqa: PLR2004
        return False
    lat, lon = (float(part) for part in query.removeprefix("?at=").split(",")[:2])
    x, y = project(np.array([lon, float(center[0])]), np.array([lat, float(center[1])]), asked)
    return max(abs(float(x[0] - x[1])), abs(float(y[0] - y[1]))) <= CENTER_SLACK


@dataclass(frozen=True, slots=True)
class Opened:
    """An attempt whose page read its files: what a picture is made from."""

    attempt: Attempt
    page: Page
    directory: Directory
    closings: Mapping[str, object] | None
    """The closings file; ``None`` when the page got none, or closings are not LIVE."""
    zones: Mapping[str, object] | None
    """The predictions file (:meth:`Attempt.zones`)."""
    told: Callable[[Exception], str]
    """An error in one line for the log, never with the lock value."""


@contextmanager
def _open(
    browser: Browser,
    *,
    site: str,
    say: Callable[[str], None],
    live: Path | None,
    closings: bool,
) -> Iterator[Opened]:
    """One attempt's browser context with the site open and its live files read. Every error of
    the attempt comes out as a :class:`RenderError` without the lock value (a
    :class:`NoStoryError` as it is).

    Raises:
        RenderError: the site did not open, or what was made from it failed.
    """
    context = browser.new_context(
        viewport={"width": WIDTH, "height": HEIGHT},
        device_scale_factor=1,
        color_scheme="dark",
        reduced_motion="reduce",  # new lights appear without their pulse
        service_workers="block",
        timezone_id=str(SHOWN_ZONE),
        locale="en-US",
        # Only behind this machine's TLS-inspecting proxy (dry runs); never in Actions.
        ignore_https_errors=_proxy() is not None,
    )
    hosts = HOSTS | {urlsplit(site).hostname or ""}
    guard(context, hosts, say)
    try:
        home = context.request.get(site, timeout=TIMEOUT_MS)
        if home.status != 200:  # noqa: PLR2004
            raise RenderError(f"the site answered HTTP {home.status}")
        value = lock_value(home.text())

        def told(error: Exception) -> str:
            message = _short(error)
            return message if value is None else message.replace(value, "[lock]")

        if value is not None:
            # The value goes into this browser's storage only; it is never printed.
            context.add_init_script(
                script="try { localStorage.setItem("
                f"{json.dumps(LOCK_KEY)}, {json.dumps(value)}); }} catch {{}}"
            )
        try:
            page = context.new_page()
            attempt = Attempt(context, site, say, live=live, hosts=hosts)
            attempt.watch(page)
            directory, closings_file, root = attempt.files(page)
            if not closings:
                # Closings are not LIVE: the picture says nothing of them and the page is
                # served a 404 for the file, so no school glows (practice mode's map).
                attempt.hide_closings()
                closings_file = None
            # The predictions file decides the day the page lights each school on (its time
            # zone: from 3:30 PM on its clock, its tomorrow), so it is always read, and the page
            # is served the same bytes. Its chances go to the picture only while chances are
            # LIVE: while they are TESTING no picture is of a chance, and no words give one.
            zones = attempt.zones(page, root)
            yield Opened(attempt, page, directory, closings_file, zones, told)
        except NoStoryError:
            raise
        except (RenderError, PictureError, PlaywrightError) as error:
            # No message that leaves this attempt carries the lock value.
            raise RenderError(told(error)) from None
    finally:
        context.close()


def _attempt(  # noqa: PLR0913 - the attempt's parts
    browser: Browser,
    *,
    site: str,
    out: Path,
    now: Callable[[], datetime],
    say: Callable[[str], None],
    live: Path | None,
    view: View | None,
    chances: bool,
    closings: bool,
) -> Taken:
    with _open(browser, site=site, say=say, live=live, closings=closings) as opened:
        attempt, page, directory = opened.attempt, opened.page, opened.directory
        closings_file, zones = opened.closings, opened.zones
        predictions = zones if chances else None
        picture = _view(
            view, closings_file, predictions, zones, directory, now(), chances, closings
        )
        if view is None and picture.kind == "national" and picture.seen.chance is None:
            # Nothing lit: a region's city lights, never the bare national map (the site
            # draws no school specks at that zoom), unless every region tried fails.
            picture = _calm(
                attempt,
                page,
                picture,
                out,
                closings=closings_file,
                directory=directory,
                shown=closings,
                now=now,
                zones=zones,
            )
        else:
            say(f"social: the picture is the {picture.kind} view {picture.query or '(national)'}")
            attempt.take(page, picture, out)
    return _taken(picture, None)


def _taken(picture: Picture, slot: str | None) -> Taken:
    return Taken(
        kind=picture.kind,
        query=picture.query,
        shows=picture.shows,
        taken_at=picture.taken_at,
        current=picture.current,
        lit=picture.lit,
        seen=picture.seen,
        file=FILE,
        slot=slot,
    )


def _noted(taken: Taken) -> Taken:
    """The picture as the post job is told of it: without the schools' places, which only the
    card needs. A storm's thousands would take the note over the relay's size
    (:data:`snowlight.social.relay.FILES`)."""
    seen = taken.seen.model_copy(update={"spots": (), "marks": ()})
    return taken.model_copy(update={"seen": seen})


def _storms(  # noqa: PLR0913 - the attempt's parts
    browser: Browser,
    *,
    site: str,
    out: Path,
    now: Callable[[], datetime],
    say: Callable[[str], None],
    live: Path | None,
    facts: Facts,
    storm: StormInputs,
) -> Taken | None:
    """One attempt of a ``--storm`` render: the run's stories
    (:func:`snowlight.social.storm.framed`, the best first), each with its own picture and card.
    A story whose picture or card fails is left out, and the others go on, for
    :data:`MORE_FOR` once one card is made. The first card's picture; ``None`` when every story
    failed.

    Raises:
        NoStoryError: the site is not open, closings are not LIVE, or the map tells no story.
        RenderError: the site did not open, or a live file is malformed.
    """
    if storm.site != "live":
        raise NoStoryError("the site is not open: no storm story")
    if not closings_shown(facts):
        raise NoStoryError("closings are not LIVE: no storm story")
    first: Taken | None = None
    with _open(browser, site=site, say=say, live=live, closings=True) as opened:
        directory, began = opened.directory, now()
        stories = storms.framed(
            closings=opened.closings,
            predictions=opened.zones,
            directory=directory,
            areas=storms.areas(directory, storm.cities, storm.shapes),
            now=began,
            cities=storms.anchors(storm.cities, storm.shapes),
        )
        if not stories:
            raise NoStoryError("the map tells no storm story now")
        say("social: the storm stories are " + ", ".join(told.story.slot for told in stories))
        for number, told in enumerate(stories, start=1):
            slot = told.story.slot
            if first is not None and now() - began > MORE_FOR:
                say(f"social: no time left for {slot}: no card")
                continue
            try:
                taken = _storm_card(browser, opened, told, number, out, now(), facts=facts, say=say)
            except (RenderError, PictureError, PlaywrightError) as error:
                say(f"::warning::social: {slot} failed: {opened.told(error)}")
                continue
            first = first or taken
    return first


def _storm_card(  # noqa: PLR0913, PLR0917 - the story and the card's parts
    browser: Browser,
    opened: Opened,
    told: storms.Told,
    number: int,
    out: Path,
    now: datetime,
    *,
    facts: Facts,
    say: Callable[[str], None],
) -> Taken:
    """A storm story's picture taken, framed on its counted schools, and its card made (tried
    twice), with ``story-<number>.json`` (:class:`snowlight.social.cards.StormNote`) beside it.

    Raises:
        PictureError: the map does not light all of the story's schools.
        RenderError: the map did not match, or no card could be made.
    """
    story, directory = told.story, opened.directory
    lit = lit_schools(opened.closings, directory, now, school_zones(opened.zones, directory))
    if lit is None:
        raise RenderError("the map lights no school")
    statuses = [storms.STATUS_WORDS[i] for i, n in enumerate(story.counts) if n]
    aim = f"the {' and '.join(statuses)} schools of {story.where}"
    picture = story_picture(told.schools, aim, lit, directory, now)
    say(f"social: the picture is the storm view {picture.query} ({story.slot})")
    opened.attempt.take(opened.page, picture, out)
    say(f"social: the picture shows: {picture.shows}")
    taken = _taken(picture, story.slot)
    for attempt in range(1, ATTEMPTS + 1):
        try:
            storm_card(browser, taken, story, number, out / FILE, out, facts=facts, say=say)
        except (CardError, PlaywrightError) as error:
            say(f"::warning::social: storm card {number}, try {attempt}, failed: {_short(error)}")
            for name in _storm_files(number):
                (out / name).unlink(missing_ok=True)
            continue
        note = StormNote(story=story, picture=_noted(taken))
        (out / f"story-{number}.json").write_text(note.model_dump_json(indent=2) + "\n", "utf-8")
        return taken
    raise RenderError("its card could not be made")


def _storm_files(number: int) -> tuple[str, ...]:
    """The files a storm run leaves for its ``number``-th story."""
    return (f"story-{number}.json", f"storm-{number}.json", f"storm-{number}.png")


def _chances(  # noqa: PLR0913 - the attempt's parts
    browser: Browser,
    *,
    site: str,
    out: Path,
    now: Callable[[], datetime],
    say: Callable[[str], None],
    live: Path | None,
    facts: Facts,
    chance: StormInputs,
) -> Taken | None:
    """One attempt of a ``--chance`` render: the run's stories
    (:func:`snowlight.social.chance.find_chance`, the best first), each with its own picture and
    card. A story whose picture or card fails is left out, and the others go on. The first
    card's picture; ``None`` when every story failed.

    Raises:
        NoStoryError: the site is not open, chances or closings are not LIVE, no area stands at
            a high chance, or no picture can tell a story truly now.
        RenderError: the site did not open, or a live file is malformed.
    """
    if chance.site != "live":
        raise NoStoryError("the site is not open: no chance story")
    if not chances_shown(facts) or not closings_shown(facts):
        raise NoStoryError("chances or closings are not LIVE: no chance story")
    first: Taken | None = None
    with _open(browser, site=site, say=say, live=live, closings=True) as opened:
        directory = opened.directory
        stories = find_chance(
            predictions=opened.zones,
            closings=opened.closings,
            directory=directory,
            areas=storms.areas(directory, chance.cities, chance.shapes),
            now=now(),
            cities=storms.anchors(chance.cities, chance.shapes),
        )
        if not stories:
            raise NoStoryError("no area stands at a high chance of a snow day now")
        say("social: the chance stories are " + ", ".join(told.story.slot for told in stories))
        unseen = 0
        for number, told in enumerate(stories, start=1):
            try:
                drawn = _chance_view(told, opened, now())
            except NoPictureError as error:
                say(f"social: {told.story.slot}: {error}: no card")
                unseen += 1
                continue
            try:
                taken = _chance_card(
                    browser, opened, told, drawn, number, out, facts=facts, say=say
                )
            except (RenderError, PlaywrightError) as error:
                say(f"::warning::social: {told.story.slot} failed: {opened.told(error)}")
                continue
            first = first or taken
    if unseen == len(stories):
        raise NoStoryError("no chance story has a true picture now")
    return first


def _chance_view(told: ToldChance, opened: Opened, now: datetime) -> ChancePicture:
    """A chance story's picture (:func:`snowlight.social.picture.chance_picture`)."""
    story, directory = told.story, opened.directory
    return chance_picture(
        told.schools,
        told.chances,
        place=story.place,
        outcome=story.outcome,
        day=story.day,
        lit=lit_schools(opened.closings, directory, now, school_zones(opened.zones, directory)),
        closings_at=story.closings_at,
        directory=directory,
        now=now,
    )


def _chance_card(  # noqa: PLR0913, PLR0917 - the story, its picture and the card's parts
    browser: Browser,
    opened: Opened,
    told: ToldChance,
    drawn: ChancePicture,
    number: int,
    out: Path,
    *,
    facts: Facts,
    say: Callable[[str], None],
) -> Taken:
    """A chance story's picture taken and its card made (tried twice), with
    ``chance-<number>.json`` (:class:`snowlight.social.cards.ChanceNote`) beside it.

    Raises:
        RenderError: the map did not match, or no card could be made.
    """
    picture = drawn.picture
    say(f"social: the picture is the chance view {picture.query} ({told.story.slot})")
    opened.attempt.take(opened.page, picture, out)
    say(f"social: the picture shows: {picture.shows}")
    try:
        names = TypeAdapter(tuple[Name, ...]).validate_python(opened.page.evaluate(f"({NAMES})()"))
    except ValidationError:
        raise RenderError("the map's town names could not be read") from None
    taken = _taken(picture, told.story.slot)
    chances = Chances(told.story, drawn, names)
    for attempt in range(1, ATTEMPTS + 1):
        try:
            chance_card(browser, taken, chances, number, out / FILE, out, facts=facts, say=say)
        except (CardError, PlaywrightError) as error:
            say(f"::warning::social: chance card {number}, try {attempt}, failed: {_short(error)}")
            for name in _chance_files(number):
                (out / name).unlink(missing_ok=True)
            continue
        note = ChanceNote(story=told.story, picture=_noted(taken))
        (out / f"chance-{number}.json").write_text(note.model_dump_json(indent=2) + "\n", "utf-8")
        return taken
    raise RenderError("its card could not be made")


def _chance_files(number: int) -> tuple[str, ...]:
    """The files a chance run leaves for its ``number``-th story."""
    return (f"chance-{number}.json", f"snow-chance-{number}.json", f"snow-chance-{number}.png")


def _view(  # noqa: PLR0913, PLR0917 - the view and the live files
    view: View | None,
    closings_file: Mapping[str, object] | None,
    predictions: Mapping[str, object] | None,
    zones: Mapping[str, object] | None,
    directory: Directory,
    now: datetime,
    chances: bool,
    closings: bool,
) -> Picture:
    """The post's view (:func:`choose`), or the calm view asked for (:func:`region`)."""
    if view is not None:
        return region(
            query=view.query,
            place=view.place,
            closings=closings_file,
            directory=directory,
            now=now,
            closings_shown=closings,
            zones=zones,
        )
    return choose(
        closings=closings_file,
        predictions=predictions,
        directory=directory,
        now=now,
        chances=chances,
        closings_shown=closings,
        zones=zones,
    )


def _calm(  # noqa: PLR0913 - the attempt and the live files
    attempt: Attempt,
    page: Page,
    national: Picture,
    out: Path,
    *,
    closings: Mapping[str, object] | None,
    directory: Directory,
    shown: bool,
    now: Callable[[], datetime],
    zones: Mapping[str, object] | None,
) -> Picture:
    """The picture of a calm map, taken: the slot's regions in turn (:func:`calm_regions`, at
    most :data:`REGION_TRIES`), each checked to draw school specks in view; the national map
    only when every region tried drew none. Any other failure of a region (its map did not
    settle, the browser timed out or failed, a check of the page failed) ends the attempt: a
    slow or broken page would only fail again, so the attempt stays within the step's time,
    and the next attempt (or the library's card) follows.

    Raises:
        RenderError: a region failed other than by drawing no specks (said first).
        PlaywrightError: the browser failed on a region (said first).
    """
    for place in calm_regions(now())[:REGION_TRIES]:
        picture = region(
            query=place.query,
            place=place.place,
            closings=closings,
            directory=directory,
            now=now(),
            closings_shown=shown,
            zones=zones,
        )
        attempt.say(f"social: the picture is the region view {picture.query} ({place.place})")
        try:
            attempt.take(page, picture, out)
        except NoSpecksError as error:
            attempt.say(f"::warning::social: the {place.place} view failed: {_short(error)}")
            (out / FILE).unlink(missing_ok=True)
            continue
        except (RenderError, PlaywrightError) as error:
            attempt.say(
                f"::warning::social: the {place.place} view failed: {_short(error)}: this"
                " attempt ends"
            )
            (out / FILE).unlink(missing_ok=True)
            raise
        return picture
    attempt.say("social: every region tried drew no specks: the picture is the national view")
    attempt.take(page, national, out)
    return national


def launch(chromium: BrowserType, *, sandbox: bool, say: Callable[[str], None]) -> Browser:
    """The picture's browser. With ``sandbox`` (the workflow's render job) Chromium runs in
    its own sandbox; if the runner cannot start it, the browser runs without it, said as a
    warning, still reaching only :data:`HOSTS`. Without (a local dry run, as root) it runs
    unsandboxed."""
    proxy = _proxy()

    def start(sandboxed: bool) -> Browser:
        if proxy is not None:
            return chromium.launch(
                args=list(GL_ARGS),
                chromium_sandbox=sandboxed,
                proxy=proxy,  # type: ignore[arg-type]
            )
        return chromium.launch(args=list(GL_ARGS), chromium_sandbox=sandboxed)

    if not sandbox:
        return start(False)
    try:
        browser = start(True)
    except PlaywrightError as error:
        say(
            "::warning::social: the picture's browser could not start in its sandbox"
            f" ({_short(error)}): it runs without it, reaching only {', '.join(sorted(HOSTS))}"
        )
        return start(False)
    say("social: the picture's browser runs in its sandbox")
    return browser


def _proxy() -> dict[str, str] | None:
    """This machine's outbound proxy for the browser (dry runs); Actions sets none."""
    server = os.environ.get("HTTPS_PROXY")
    return {"server": server, "bypass": "127.0.0.1,localhost"} if server else None


def render(  # noqa: PLR0913 - the render's parts
    out: Path,
    *,
    facts: Facts,
    site: str = SITE,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
    say: Callable[[str], None],
    live: Path | None = None,
    attempts: int = ATTEMPTS,
    view: View | None = None,
    fallback: bool = False,
    sandbox: bool = False,
    storm: StormInputs | None = None,
    chance: StormInputs | None = None,
    no_story: Callable[[], None] | None = None,
) -> Taken | None:
    """The fresh picture in ``out`` and a card over it for each kind of post
    (``dev-log.png``, ``waitlist.png`` and their notes, :mod:`snowlight.social.cards`), or
    ``None`` after ``attempts`` failed attempts. A card that fails twice is left out (that
    post then goes with the library's card).

    ``live`` serves the live files from a local folder instead of the live root (a dry run
    against a local build); ``view`` and ``fallback`` make the image library's dated cards.
    The workflow passes none of them; it passes ``sandbox`` (:func:`launch`), and ``storm``
    on a dispatched storm run: then it makes up to three stories' cards instead, each with its
    own picture, framed on the story's counted schools (:func:`_storms`: ``story-1.json``,
    ``storm-1.png`` and its note, and so on); with no story (the site locked, closings not
    LIVE, a quiet map) nothing is taken, no file is written and ``no_story`` is called (so the
    caller tells a quiet map from a render that failed every try). With ``chance``, on a
    dispatched chance run, it does the same for up to three chance stories (:func:`_chances`:
    ``chance-1.json``, ``snow-chance-1.png`` and its note, and so on). For both, the second
    attempt comes only when the first made no card. ``facts`` holds
    the facts file's switches (:func:`snowlight.social.rules.chances_shown`,
    :func:`snowlight.social.rules.closings_shown`):
    without them no picture or card gives a chance or shows closings, and a card's line must be
    words of a LIVE fact.
    """
    chances = chances_shown(facts)
    closings = closings_shown(facts)
    out.mkdir(parents=True, exist_ok=True)
    stale_files = [
        FILE,
        NOTE,
        *(name for number in range(1, storms.STORIES + 1) for name in _storm_files(number)),
        *(name for number in range(1, STORIES + 1) for name in _chance_files(number)),
        *(f"{post}.{ext}" for post in POSTS for ext in ("png", "json")),
    ]
    for stale in stale_files:
        (out / stale).unlink(missing_ok=True)
    with sync_playwright() as playwright:
        browser = launch(playwright.chromium, sandbox=sandbox, say=say)
        try:
            for attempt in range(1, attempts + 1):
                try:
                    if storm is not None:
                        told = _storms(
                            browser,
                            site=site,
                            out=out,
                            now=now,
                            say=say,
                            live=live,
                            facts=facts,
                            storm=storm,
                        )
                        if told is not None:
                            return told
                        say(f"::warning::social: storm try {attempt} made no card")
                        continue
                    if chance is not None:
                        told = _chances(
                            browser,
                            site=site,
                            out=out,
                            now=now,
                            say=say,
                            live=live,
                            facts=facts,
                            chance=chance,
                        )
                        if told is not None:
                            return told
                        say(f"::warning::social: chance try {attempt} made no card")
                        continue
                    taken = _attempt(
                        browser,
                        site=site,
                        out=out,
                        now=now,
                        say=say,
                        live=live,
                        view=view,
                        chances=chances,
                        closings=closings,
                    )
                except NoStoryError as error:
                    say(f"social: {error}")
                    if no_story is not None:
                        no_story()
                    return None
                except (RenderError, PictureError, PlaywrightError) as error:
                    say(f"::warning::social: picture try {attempt} failed: {_short(error)}")
                    (out / FILE).unlink(missing_ok=True)
                    continue
                (out / NOTE).write_text(_noted(taken).model_dump_json(indent=2) + "\n", "utf-8")
                say(f"social: the picture shows: {taken.shows}")
                for post in POSTS:
                    _card(browser, taken, out, post, fallback=fallback, facts=facts, say=say)
                return taken
        finally:
            browser.close()
    return None


def _card(  # noqa: PLR0913 - the card's parts
    browser: Browser,
    taken: Taken,
    out: Path,
    post: Post,
    *,
    fallback: bool,
    facts: Facts,
    say: Callable[[str], None],
) -> None:
    """The card for ``post`` over the picture, tried twice; none after two failures."""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            compose(browser, taken, out / FILE, post, out, fallback=fallback, facts=facts, say=say)
        except (CardError, PlaywrightError) as error:
            say(f"::warning::social: the {post} card, try {attempt}, failed: {_short(error)}")
            for ext in ("png", "json"):
                (out / f"{post}.{ext}").unlink(missing_ok=True)
            continue
        return


def _short(error: Exception) -> str:
    """An error's first line, short (Playwright's messages carry the whole call log)."""
    text = str(error).strip()
    return (text.splitlines()[0] if text else type(error).__name__)[:300]

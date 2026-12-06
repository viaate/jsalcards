// @vitest-environment node
/**
 * Flights' reach (reach.ts): Alaska, Hawaii and the territories on the map while Flights shows,
 * every airport it lists on land the map takes in, the outline the map draws them by, and the
 * camera's ways about them: the fit beside the panel zoomed out until the limits allow it, the
 * flight there checked frame by frame, a route fitted the short way across the antimeridian.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  OPEN_SETTLE_MS,
  OPEN_SETTLE_ZOOM,
  settleEasing as basemapSettle,
} from '../../../map/basemap/flight';
import type { MapView } from '../../../map/basemap/bounds';
import { constrainView, nearUs, viewLimits, wayAllowed } from '../../../map/basemap/limits';
import type { Insets, ViewLimits } from '../../../map/basemap/limits';
import { OPENFREEMAP_MIN_ZOOM } from '../../../map/basemap/openfreemap';
import { PRECACHE_GLOBS } from '../../../pwa/config';
import {
  AIRPORT_ZOOM,
  OFFSHORE_MAX_ZOOM,
  SETTLE_MS,
  SETTLE_ZOOM,
  flight,
  flightsReach,
  inRoom,
  nearCopy,
  offshore,
  openZoom,
  panelRoom,
  routeBounds,
  sameView,
  settleEasing,
  framedView,
  ZOOM_OUT_STEP,
} from '../reach';
import type { Room } from '../reach';
import {
  OFFSHORE_OPEN_ZOOM,
  US_OFFSHORE,
  US_OFFSHORE_BOUNDS,
  US_OFFSHORE_FILE,
} from '../us-offshore';

const WEB = new URL('../../../../', import.meta.url);

// The page's address, which the outline's is read against (reach.ts flightsReach).
beforeEach(() => {
  vi.stubGlobal('document', { baseURI: 'https://snowlight.test/' });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

interface Place {
  readonly code: string;
  readonly lat: number;
  readonly lon: number;
  readonly per_day: number;
}
const AIRPORTS = (
  JSON.parse(readFileSync(fileURLToPath(new URL('public/flights/airports.json', WEB)), 'utf8')) as {
    airports: Place[];
  }
).airports;
const OFFSHORE = AIRPORTS.filter((airport) => !nearUs(airport, 0));
/** Routes flown to and from the islands, each way: Hawaii's, Alaska's, the Caribbean's, Guam's. */
const FLOWN = [
  ...['LAX', 'SFO', 'SEA', 'PDX', 'SAN', 'DEN', 'PHX', 'LAS', 'SLC', 'ORD', 'DFW', 'IAH'].map(
    (code) => `HNL-${code}`,
  ),
  ...['ATL', 'MSP', 'JFK', 'EWR', 'BOS', 'GUM', 'PPG', 'OGG', 'KOA', 'LIH', 'ITO', 'ANC'].map(
    (code) => `HNL-${code}`,
  ),
  ...['OGG-LAX', 'OGG-SFO', 'KOA-LAX', 'LIH-LAX'],
  ...['SEA', 'PDX', 'ORD', 'DEN', 'LAS', 'PHX', 'MSP', 'ATL', 'DFW', 'SLC'].map(
    (code) => `ANC-${code}`,
  ),
  ...[
    'FAI',
    'JNU',
    'KTN',
    'BET',
    'OME',
    'OTZ',
    'BRW',
    'ADQ',
    'CDV',
    'AKN',
    'DLG',
    'ADK',
    'SCC',
  ].map((code) => `ANC-${code}`),
  ...['FAI-SEA', 'JNU-SEA', 'KTN-SEA', 'SIT-SEA'],
  ...['EWR', 'JFK', 'MCO', 'MIA', 'ATL', 'BOS', 'PHL', 'CLT', 'IAD', 'FLL', 'ORD', 'DFW'].map(
    (code) => `SJU-${code}`,
  ),
  ...['SJU-STT', 'SJU-STX', 'BQN-JFK', 'BQN-MCO', 'PSE-JFK'],
  ...['STT-MIA', 'STT-ATL', 'STT-CLT', 'STT-JFK', 'STT-EWR', 'STT-BOS', 'STX-MIA', 'STX-ATL'],
];
const BUSIEST = AIRPORTS.filter((airport) => nearUs(airport, 0))
  .sort((a, b) => b.per_day - a.per_day)
  .slice(0, 10);
const byCode = (code: string): Place => {
  const found = AIRPORTS.find((airport) => airport.code === code);
  if (found === undefined) throw new Error(`No airport ${code}`);
  return found;
};

/** Whether the offshore land map (us-offshore.ts) has a piece over a place. */
function onOffshore(lat: number, lon: number): boolean {
  const x = nearCopy(lon, -140);
  const band = Math.floor((lat - US_OFFSHORE.start) / US_OFFSHORE.step);
  for (let b = band - 1; b <= band + 1; b++) {
    const run = US_OFFSHORE.runs[b] ?? [];
    for (let i = 0; i + 3 < run.length; i += 4) {
      const [west = 0, east = 0, south = 0, north = 0] = run.slice(i, i + 4);
      if (x >= west && x <= east && lat >= south && lat <= north) return true;
    }
  }
  return false;
}

/** The frame index.html lays out (as limits.test.ts has it). */
function frameInsets(width: number): Insets {
  const phone = width <= 719;
  const top = phone ? 16 + 40 + 48 + 24 : 20 + 44 + 24;
  const side = phone ? 16 : 48;
  return { top, right: side, bottom: phone ? 68 : 48, left: side };
}

const SCREENS = [
  { width: 1280, height: 800, phone: false },
  { width: 390, height: 844, phone: true },
] as const;

const limitsOf = (screen: { width: number; height: number }): ViewLimits =>
  viewLimits(screen, frameInsets(screen.width), null, flightsReach());

const mercatorX = (lon: number): number => (lon + 180) / 360;
const mercatorY = (lat: number): number =>
  (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
const latOf = (y: number): number =>
  (360 / Math.PI) * Math.atan(Math.exp(((180 - y * 360) * Math.PI) / 180)) - 90;

/**
 * MapLibre's cameraForBounds, unrotated: the zoom that fits the bounds inside the room (no
 * closer than `maxZoom`), the bounds' middle at the room's.
 */
function fitInRoom(
  bounds: [[number, number], [number, number]],
  screen: { width: number; height: number },
  room: Room,
  maxZoom: number,
): MapView {
  const [[west, south], [east, north]] = bounds;
  const x0 = mercatorX(west);
  const x1 = mercatorX(east);
  const y0 = mercatorY(north);
  const y1 = mercatorY(south);
  const across = (screen.width - room.left - room.right) / ((x1 - x0) * 512);
  const down = (screen.height - room.top - room.bottom) / ((y1 - y0) * 512);
  const zoom = Math.min(maxZoom, Math.log2(Math.min(across, down)));
  const scale = 512 * 2 ** zoom;
  return {
    lat: latOf((y0 + y1) / 2 - (room.top - room.bottom) / 2 / scale),
    lon: ((x0 + x1) / 2 - (room.left - room.right) / 2 / scale) * 360 - 180,
    zoom,
  };
}

/** Where a place is on the screen at a view, in the copy of the world nearest it, CSS px. */
function onScreen(
  view: MapView,
  place: { lat: number; lon: number },
  screen: { width: number; height: number },
): [number, number] {
  const scale = 512 * 2 ** view.zoom;
  return [
    screen.width / 2 + (mercatorX(nearCopy(place.lon, view.lon)) - mercatorX(view.lon)) * scale,
    screen.height / 2 + (mercatorY(place.lat) - mercatorY(view.lat)) * scale,
  ];
}

/** A glob as the service worker's precache list reads it: * within a folder, {a,b} either. */
function globMatches(glob: string, path: string): boolean {
  const pattern = glob
    .replace(/[.+^$()|[\]\\]/g, '\\$&')
    .replace(/\{([^}]*)\}/g, (_, list: string) => `(?:${list.split(',').join('|')})`)
    .replace(/\*/g, '[^/]*');
  return new RegExp(`^${pattern}$`).test(path);
}

/** Views of a flight checked evenly along the way (flightChecks), as the map checks first. */
const FLIGHT_CHECKS = 32;

/**
 * How far along a flight, 0 to 1, each view a test checks of it is: `steps` evenly, ends
 * included, and `ends` toward each end, each half as far from it as the one before, where
 * MapLibre's easing draws a flight's first and last frames; in order.
 */
function flightChecks(steps = FLIGHT_CHECKS, ends = 12): number[] {
  const along = new Set<number>();
  for (let i = 0; i <= steps; i++) along.add(i / steps);
  for (let k = 1; k <= ends; k++) {
    along.add(2 ** -k);
    along.add(1 - 2 ** -k);
  }
  return [...along].sort((a, b) => a - b);
}

/** The views of MapLibre's flight from `from` to `to` (reach.ts flight) `along` the way. */
function flyPath(
  from: MapView,
  to: MapView,
  size: { readonly width: number; readonly height: number },
  minZoom: number,
  along: readonly number[] = flightChecks(),
): MapView[] {
  return along.map(flight(from, to, size, minZoom));
}

/** Whether the limits allow every view of `path` as it is, its zoom held to the map's range. */
function pathAllowed(
  path: readonly MapView[],
  allowed: (view: MapView) => MapView,
  minZoom: number,
  maxZoom: number,
): boolean {
  return path.every((view) => {
    const held = { ...view, zoom: Math.min(maxZoom, Math.max(minZoom, view.zoom)) };
    return sameView(allowed(held), held);
  });
}

/** The offshore outline's states and territories, each its FIPS code and its polygons' rings. */
const FEATURES = (
  JSON.parse(readFileSync(fileURLToPath(new URL(`public/${US_OFFSHORE_FILE}`, WEB)), 'utf8')) as {
    features: { properties: { fips: string }; geometry: { coordinates: number[][][][] } }[];
  }
).features;
/** The outline's polygons, each its rings of [lon, lat] points (us-offshore.json). */
const POLYGONS = FEATURES.flatMap(({ geometry }) => geometry.coordinates);

/** CSS px each way from an open airport's point that its tag covers (build-geo.mjs OPEN_TAG). */
const OPEN_TAG = { across: 32, down: 12 };
/** CSS px of coast clear of the tag an airport opens with, or its whole island (build-geo.mjs). */
const OPEN_OUTLINE_PX = 250;

/**
 * Alaska's border with Canada on the outline, which counts as no coast (build-geo.mjs
 * alaskaBorder): the outer ring of Alaska's largest polygon, and the first corner of each of its
 * segments on the shorter run between the corners nearest the head of the Portland Canal and the
 * Beaufort Sea's shore at 141 degrees west.
 */
const ALASKA_BORDER = ((): { ring: number[][]; segments: ReadonlySet<number> } => {
  const alaska = FEATURES.find(({ properties }) => properties.fips === '02');
  const ring = (alaska?.geometry.coordinates ?? [])
    .map((polygon) => polygon[0] ?? [])
    .reduce((a, b) => (b.length > a.length ? b : a), []);
  const nearest = ([lon, lat]: readonly [number, number]): number => {
    let best = -1;
    let distance = Infinity;
    ring.forEach(([x = 0, y = 0], i) => {
      const d = Math.hypot(x - lon, y - lat);
      if (d < distance) {
        distance = d;
        best = i;
      }
    });
    return distance <= 0.05 ? best : -1;
  };
  const from = nearest([-130.01, 55.92]);
  const to = nearest([-141.0, 69.65]);
  const corners = ring.length - 1;
  const ahead: number[] = [];
  for (let i = from; from >= 0 && to >= 0 && i !== to; i = (i + 1) % corners) ahead.push(i);
  const back: number[] = [];
  for (let i = from; from >= 0 && to >= 0 && i !== to; i = (i - 1 + corners) % corners) {
    back.push((i - 1 + corners) % corners);
  }
  return { ring, segments: new Set(ahead.length <= back.length ? ahead : back) };
})();

interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** CSS px of the segment from a to b inside `box` (Liang and Barsky's clip). */
function lengthInside([ax, ay]: [number, number], [bx, by]: [number, number], box: Box): number {
  const dx = bx - ax;
  const dy = by - ay;
  let low = 0;
  let high = 1;
  for (const [p, q] of [
    [-dx, ax - box.x0],
    [dx, box.x1 - ax],
    [-dy, ay - box.y0],
    [dy, box.y1 - ay],
  ] as const) {
    if (p === 0) {
      if (q < 0) return 0;
      continue;
    }
    const t = q / p;
    if (p < 0) low = Math.max(low, t);
    else high = Math.min(high, t);
    if (low > high) return 0;
  }
  return Math.hypot(dx, dy) * (high - low);
}

/** Whether a point is inside a ring of [lon, lat] points, by the even-odd rule. */
function insideRing(ring: readonly number[][], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi = 0, yi = 0] = ring[i] ?? [];
    const [xj = 0, yj = 0] = ring[j] ?? [];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * What the room shows of the land about `airport` at `view`: CSS px of coast in the room, clear
 * of the airport's tag (the outline less Alaska's border with Canada), CSS px of that border so
 * shown, and whether the whole island it is on (the polygon whose outer ring holds it, else the
 * one with the corner nearest it) is in the room.
 */
function landShown(
  view: MapView,
  airport: { lat: number; lon: number },
  room: Room,
  screen: { width: number; height: number },
): { outline: number; border: number; island: boolean } {
  const box: Box = {
    x0: room.left,
    y0: room.top,
    x1: screen.width - room.right,
    y1: screen.height - room.bottom,
  };
  const [x, y] = onScreen(view, airport, screen);
  const tag: Box = {
    x0: x - OPEN_TAG.across,
    y0: y - OPEN_TAG.down,
    x1: x + OPEN_TAG.across,
    y1: y + OPEN_TAG.down,
  };
  const point = ([lon = 0, lat = 0]: number[]): [number, number] =>
    onScreen(view, { lat, lon: nearCopy(lon, airport.lon) }, screen);
  let outline = 0;
  let border = 0;
  for (const polygon of POLYGONS) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const a = point(ring[i - 1] ?? []);
        const b = point(ring[i] ?? []);
        const shown = lengthInside(a, b, box) - lengthInside(a, b, tag);
        if (ring === ALASKA_BORDER.ring && ALASKA_BORDER.segments.has(i - 1)) border += shown;
        else outline += shown;
      }
    }
  }
  const outer = (polygon: number[][][]): number[][] =>
    (polygon[0] ?? []).map(([lon = 0, lat = 0]) => [nearCopy(lon, airport.lon), lat]);
  let island = POLYGONS.find((polygon) => insideRing(outer(polygon), airport.lon, airport.lat));
  if (island === undefined) {
    let nearest = Infinity;
    for (const polygon of POLYGONS) {
      for (const [lon = 0, lat = 0] of outer(polygon)) {
        const distance = Math.hypot(lon - airport.lon, lat - airport.lat);
        if (distance < nearest) {
          nearest = distance;
          island = polygon;
        }
      }
    }
  }
  const whole = outer(island ?? []).every((corner) => {
    const [cx, cy] = point(corner);
    return cx >= box.x0 && cx <= box.x1 && cy >= box.y0 && cy <= box.y1;
  });
  return { outline, border, island: whole };
}

/** CSS px each of `places` lies outside `room` at `view`, added up: 0 with all of them in it. */
function outsideRoom(
  view: MapView,
  places: readonly { lat: number; lon: number }[],
  room: Room,
  screen: { width: number; height: number },
): number {
  let outside = 0;
  for (const place of places) {
    const [x, y] = onScreen(view, place, screen);
    const across = Math.max(0, room.left - x, x - (screen.width - room.right));
    const down = Math.max(0, room.top - y, y - (screen.height - room.bottom));
    outside += Math.hypot(across, down);
  }
  return outside;
}

describe("Flights' reach", () => {
  it('takes in every airport Flights lists off the continent, and only those', () => {
    expect(OFFSHORE).toHaveLength(31);
    for (const airport of AIRPORTS) {
      const onLand = nearUs(airport, 0) || onOffshore(airport.lat, airport.lon);
      expect(onLand, airport.code).toBe(true);
    }
    const [west, south, east, north] = US_OFFSHORE_BOUNDS;
    for (const code of ['GUM', 'PPG', 'BRW', 'ADK', 'STX', 'HNL']) {
      const { lat, lon } = byCode(code);
      const x = nearCopy(lon, -140);
      expect(x >= west && x <= east && lat >= south && lat <= north, code).toBe(true);
    }
    // Guam and the far Aleutians run on west of -180; Pago Pago is south of the equator.
    expect(west).toBeLessThan(nearCopy(byCode('GUM').lon, -140));
    expect(nearCopy(byCode('GUM').lon, -140)).toBeLessThan(-180);
    expect(south).toBeLessThan(byCode('PPG').lat);
  });

  it('tells the airports on its land from those on the continent’s, as the mode puts it on for them', () => {
    // The mode puts the reach on for a view of an airport on its land (FlightsMode.svelte).
    for (const airport of AIRPORTS)
      expect(offshore(airport), airport.code).toBe(!nearUs(airport, 0));
    expect(AIRPORTS.filter((airport) => offshore(airport))).toHaveLength(31);
    // In either copy of the world: Guam east of 180 as listed and west of -180, as a route from
    // Honolulu frames it.
    const guam = byCode('GUM');
    expect(offshore(guam)).toBe(true);
    expect(offshore({ lat: guam.lat, lon: guam.lon - 360 })).toBe(true);
    // Open water and abroad, near the reach's land, are not on it.
    for (const [lat, lon] of [
      [30, -140],
      [21.3, -150],
      [64, -120],
      [18.5, -72],
      [35.7, 139.7],
    ] as const)
      expect(offshore({ lat, lon }), `${String(lat)}, ${String(lon)}`).toBe(false);
  });

  it('draws its land from an outline beside the continent’s, read by Flights alone', () => {
    const reach = flightsReach();
    expect(reach.land).toBe(US_OFFSHORE);
    expect(reach.bounds).toBe(US_OFFSHORE_BOUNDS);
    expect(reach.outline).toBe(`https://snowlight.test/${US_OFFSHORE_FILE}`);
    const file = readFileSync(fileURLToPath(new URL(`public/${US_OFFSHORE_FILE}`, WEB)));
    expect(gzipSync(file, { level: 9 }).length).toBeLessThan(30 * 1024);
    const outline = JSON.parse(file.toString('utf8')) as {
      features: { properties: { fips: string }; geometry: { type: string } }[];
    };
    // Alaska, Hawaii, American Samoa, Guam, the Northern Marianas, Puerto Rico, the Virgin Islands.
    expect(outline.features.map(({ properties }) => properties.fips)).toEqual([
      '02',
      '15',
      '60',
      '66',
      '69',
      '72',
      '78',
    ]);
    for (const { geometry } of outline.features) expect(geometry.type).toBe('MultiPolygon');
    // Not precached: a visitor who never opens Flights never downloads it.
    for (const glob of PRECACHE_GLOBS)
      expect(globMatches(glob, US_OFFSHORE_FILE), glob).toBe(false);
    expect(globMatches('geo/*.json', 'geo/us-lines.0123456789.json')).toBe(true);
  });

  it('zooms in short of the street tiles over its land, and settles in as the basemap does', () => {
    expect(OFFSHORE_MAX_ZOOM).toBeLessThan(OPENFREEMAP_MIN_ZOOM);
    expect(Math.floor(OFFSHORE_MAX_ZOOM)).toBeLessThan(OPENFREEMAP_MIN_ZOOM);
    expect(flightsReach().maxZoom).toBe(OFFSHORE_MAX_ZOOM);
    expect(SETTLE_ZOOM).toBe(OPEN_SETTLE_ZOOM);
    expect(SETTLE_MS).toBe(OPEN_SETTLE_MS);
    for (let t = -0.25; t <= 1.25; t += 0.05) expect(settleEasing(t)).toBe(basemapSettle(t));
  });
});

describe('the camera beside the panel', () => {
  it('fits each island route, and each island with the busiest airports, with both ends on screen', () => {
    const failures: string[] = [];
    let atFloor = 0;
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      for (const from of OFFSHORE) {
        for (const to of [...OFFSHORE, ...BUSIEST]) {
          if (to === from) continue;
          const fitted = fitInRoom(routeBounds(from, to), screen, room, 7);
          const view = framedView(fitted, [from, to], allowed, limits.minZoom, room, screen);
          const where = `${screen.phone ? 'phone' : 'desktop'} ${from.code}-${to.code}`;
          if (!sameView(allowed(view), view)) failures.push(`${where}: not allowed`);
          const floor = Math.abs(view.zoom - limits.minZoom) < 1e-9;
          if (floor) atFloor++;
          for (const end of [from, to]) {
            const [x, y] = onScreen(view, end, screen);
            if (!(x >= 0 && x <= screen.width && y >= 0 && y <= screen.height)) {
              failures.push(`${where}: ${end.code} off screen at ${x.toFixed(0)},${y.toFixed(0)}`);
            }
            const inRoom =
              x >= room.left - 1 &&
              x <= screen.width - room.right + 1 &&
              y >= room.top - 1 &&
              y <= screen.height - room.bottom + 1;
            if (!floor && !inRoom) {
              failures.push(
                `${where}: ${end.code} out of the room at ${x.toFixed(0)},${y.toFixed(0)}`,
              );
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
    // Only made-up pairs from one end of the reach to the other (Guam to Puerto Rico, Pago Pago
    // to Alaska) are shown at the widest zoom, their ends still on screen.
    expect(atFloor).toBeGreaterThan(0);
  });

  it('frames every route flown to and from the islands near its fit, both ends in the room', () => {
    const failures: string[] = [];
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      for (const route of FLOWN) {
        const [a = '', b = ''] = route.split('-');
        for (const [from, to] of [
          [byCode(a), byCode(b)],
          [byCode(b), byCode(a)],
        ] as const) {
          const fitted = fitInRoom(routeBounds(from, to), screen, room, 7);
          const view = framedView(fitted, [from, to], allowed, limits.minZoom, room, screen);
          const where = `${screen.phone ? 'phone' : 'desktop'} ${from.code}-${to.code}`;
          if (!sameView(allowed(view), view)) failures.push(`${where}: not allowed`);
          // At the fit, or a step or two further out (within the islands, no closer than 6.75).
          const out = Math.min(fitted.zoom, OFFSHORE_MAX_ZOOM) - view.zoom;
          if (!(out <= 0.5 + 1e-9)) failures.push(`${where}: ${out.toFixed(2)} levels out`);
          for (const end of [from, to]) {
            const [x, y] = onScreen(view, end, screen);
            const inside =
              x >= room.left - 1 &&
              x <= screen.width - room.right + 1 &&
              y >= room.top - 1 &&
              y <= screen.height - room.bottom + 1;
            if (!inside) failures.push(`${where}: ${end.code} out of the room`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('frames every route between the continent’s corners and busiest airports in the room, under the reach', () => {
    // The mode puts the reach on before it frames a place on the continent too (FlightsMode
    // frame): under the continent's own limits a phone's Seattle to Miami, or a desktop's Seattle
    // to San Diego, beside the panel, has its fit's middle over the ocean they hold the map off.
    const corners =
      'SEA PDX SFO LAX SAN PHX ELP DEN MSP ORD DFW IAH ATL MIA EYW MCO JFK BOS BGR BLI GEG MFE';
    const codes = corners.split(' ');
    const failures: string[] = [];
    let framed = 0;
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      for (const a of codes) {
        for (const b of codes) {
          if (a === b) continue;
          const [from, to] = [byCode(a), byCode(b)];
          const ends = [from, { lat: to.lat, lon: nearCopy(to.lon, from.lon) }];
          const fitted = fitInRoom(routeBounds(from, to), screen, room, 7);
          const view = framedView(fitted, ends, allowed, limits.minZoom, room, screen);
          const where = `${screen.phone ? 'phone' : 'desktop'} ${a}-${b}`;
          framed++;
          if (!sameView(allowed(view), view)) failures.push(`${where}: not allowed`);
          if (!inRoom(view, ends, room, screen)) failures.push(`${where}: out of the room`);
          // At the fit, or a step further out at most, nowhere near the widest zoom.
          const out = fitted.zoom - view.zoom;
          if (!(out <= ZOOM_OUT_STEP + 1e-9))
            failures.push(`${where}: ${out.toFixed(2)} levels out`);
        }
      }
    }
    expect(failures).toEqual([]);
    expect(framed).toBe(2 * 22 * 21);
  });

  it('frames Los Angeles to Honolulu and Seattle to Anchorage as near as the limits allow', () => {
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      for (const [a, b] of [
        ['LAX', 'HNL'],
        ['SEA', 'ANC'],
        ['HNL', 'GUM'],
      ] as const) {
        const fitted = fitInRoom(routeBounds(byCode(a), byCode(b)), screen, room, 7);
        const view = framedView(
          fitted,
          [byCode(a), byCode(b)],
          allowed,
          limits.minZoom,
          room,
          screen,
        );
        // As close as the fit, or a few steps out from it, never at the widest.
        expect(view.zoom, `${a}-${b}`).toBeGreaterThan(limits.minZoom);
        expect(fitted.zoom - view.zoom, `${a}-${b}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('shows a made-up pair from one end of the reach to the other as near the room as the limits allow', () => {
    // Guam to Puerto Rico, Pago Pago to Barrow: wider than the room at the widest zoom, which
    // pans only a few percent of the screen either way. An end may sit under the panel or the
    // sheet there (docs/flights.md); no view the limits allow at that zoom shows more of the two
    // in the room, nor brings them nearer it.
    let floors = 0;
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      const scale = 512 * 2 ** limits.minZoom;
      for (const from of OFFSHORE) {
        for (const to of OFFSHORE) {
          if (to === from) continue;
          const ends = [from, { lat: to.lat, lon: nearCopy(to.lon, from.lon) }];
          const fitted = fitInRoom(routeBounds(from, to), screen, room, 7);
          const view = framedView(fitted, ends, allowed, limits.minZoom, room, screen);
          if (Math.abs(view.zoom - limits.minZoom) > 1e-9) continue;
          floors++;
          const where = `${screen.phone ? 'phone' : 'desktop'} ${from.code}-${to.code}`;
          const shown = ends.filter((end) => inRoom(view, [end], room, screen)).length;
          const outside = outsideRoom(view, ends, room, screen);
          for (let dx = -screen.width / 2; dx <= screen.width / 2; dx += screen.width / 16) {
            for (let dy = -screen.height / 2; dy <= screen.height / 2; dy += screen.height / 16) {
              const other = allowed({
                lat: latOf(mercatorY(view.lat) + dy / scale),
                lon: view.lon + (dx / scale) * 360,
                zoom: limits.minZoom,
              });
              const more = ends.filter((end) => inRoom(other, [end], room, screen)).length;
              expect(more, `${where} ${dx.toFixed(0)},${dy.toFixed(0)}`).toBeLessThanOrEqual(shown);
              expect(
                outsideRoom(other, ends, room, screen),
                `${where} ${dx.toFixed(0)},${dy.toFixed(0)}`,
              ).toBeGreaterThanOrEqual(outside - 0.5);
            }
          }
        }
      }
    }
    expect(floors).toBeGreaterThan(0);
  });

  it('opens each island airport at its zoom or a step out, in the middle of the room', () => {
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      for (const airport of OFFSHORE) {
        const fitted = fitInRoom(
          [
            [airport.lon, airport.lat],
            [airport.lon, airport.lat],
          ],
          screen,
          room,
          openZoom(airport.code),
        );
        const view = framedView(fitted, [airport], allowed, limits.minZoom, room, screen);
        expect(sameView(allowed(view), view), airport.code).toBe(true);
        expect(view.zoom, airport.code).toBeLessThanOrEqual(openZoom(airport.code) + 1e-9);
        expect(view.zoom, airport.code).toBeGreaterThanOrEqual(openZoom(airport.code) - 0.5);
        // In the room, and no further from its middle than a quarter of its size either way.
        const [x, y] = onScreen(view, airport, screen);
        const wide = screen.width - room.left - room.right;
        const tall = screen.height - room.top - room.bottom;
        expect(Math.abs(x - (room.left + wide / 2)), airport.code).toBeLessThanOrEqual(wide / 4);
        expect(Math.abs(y - (room.top + tall / 2)), airport.code).toBeLessThanOrEqual(tall / 4);
      }
    }
  });

  it('opens each island airport with land in view about it: a coast or its whole island', () => {
    const shown: string[] = [];
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const room = panelRoom(screen.phone, screen.height);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      for (const airport of OFFSHORE) {
        const fitted = fitInRoom(
          [
            [airport.lon, airport.lat],
            [airport.lon, airport.lat],
          ],
          screen,
          room,
          openZoom(airport.code),
        );
        const view = framedView(fitted, [airport], allowed, limits.minZoom, room, screen);
        const { outline, island } = landShown(view, airport, room, screen);
        const where = `${screen.phone ? 'phone' : 'desktop'} ${airport.code}`;
        if (!(island || outline >= OPEN_OUTLINE_PX)) {
          shown.push(`${where}: ${outline.toFixed(0)} px of coast, not its whole island`);
        }
      }
    }
    expect(shown).toEqual([]);
  });

  it('opens an airport further out than zoom 6 only where the room there shows no land about it', () => {
    // Fairbanks, inland, with Alaska's coasts west and south in view; Bethel, up its river, with
    // the coast.
    expect(Object.keys(OFFSHORE_OPEN_ZOOM).sort()).toEqual(['BET', 'FAI']);
    expect(OFFSHORE_OPEN_ZOOM.FAI).toBeLessThanOrEqual(3.25);
    expect(OFFSHORE_OPEN_ZOOM.BET).toBeGreaterThanOrEqual(5);
    expect(OFFSHORE_OPEN_ZOOM.BET).toBeLessThan(5.5);
    const screen = { width: 390, height: 844 };
    const room = panelRoom(true, screen.height);
    for (const airport of AIRPORTS) {
      const zoom = openZoom(airport.code);
      expect(zoom, airport.code).toBeLessThanOrEqual(AIRPORT_ZOOM);
      if (zoom < AIRPORT_ZOOM) expect(nearUs(airport, 0), airport.code).toBe(false);
      if (nearUs(airport, 0)) continue;
      // Each the closest a quarter level at a time with land in view, the airport in the middle
      // of a phone's room (scripts/build-geo.mjs): a quarter level closer there is none.
      const middle = (zoomed: number): MapView =>
        fitInRoom(
          [
            [airport.lon, airport.lat],
            [airport.lon, airport.lat],
          ],
          screen,
          room,
          zoomed,
        );
      const at = landShown(middle(zoom), airport, room, screen);
      expect(at.island || at.outline >= OPEN_OUTLINE_PX, airport.code).toBe(true);
      if (zoom < AIRPORT_ZOOM) {
        const closer = landShown(middle(zoom + 0.25), airport, room, screen);
        expect(closer.island || closer.outline >= OPEN_OUTLINE_PX, airport.code).toBe(false);
      }
    }
  });

  it("counts Alaska's border with Canada as no coast: Fairbanks opens with coast in view, not the border alone", () => {
    // The border: the panhandle's inland side and the 141st meridian, nothing of the coast.
    const { ring, segments } = ALASKA_BORDER;
    expect(segments.size).toBeGreaterThan(40);
    expect(segments.size).toBeLessThan(200);
    for (const i of segments) {
      const [lon = 0, lat = 0] = ring[i] ?? [];
      expect(lon).toBeGreaterThanOrEqual(-141.01);
      expect(lon).toBeLessThanOrEqual(-129.9);
      expect(lat).toBeGreaterThanOrEqual(55.9);
    }
    const meridian = [...segments].filter((i) => {
      const [a = 0] = ring[i] ?? [];
      const [b = 0] = ring[i + 1] ?? [];
      return Math.abs(a + 141) < 0.01 && Math.abs(b + 141) < 0.01;
    });
    const north = Math.max(
      ...meridian.map((i) => Math.max(ring[i]?.[1] ?? 0, ring[i + 1]?.[1] ?? 0)),
    );
    const south = Math.min(
      ...meridian.map((i) => Math.min(ring[i]?.[1] ?? 0, ring[i + 1]?.[1] ?? 0)),
    );
    expect(north).toBeGreaterThan(69.6);
    expect(south).toBeLessThan(60.5);
    // On a phone, Fairbanks a quarter level closer than it opens shows the border down the room's
    // side and too little coast; where it opens, Alaska's coasts.
    const screen = { width: 390, height: 844 };
    const room = panelRoom(true, screen.height);
    const fai = byCode('FAI');
    const middle = (zoom: number): MapView =>
      fitInRoom(
        [
          [fai.lon, fai.lat],
          [fai.lon, fai.lat],
        ],
        screen,
        room,
        zoom,
      );
    const closer = landShown(middle(openZoom('FAI') + 0.25), fai, room, screen);
    expect(closer.island).toBe(false);
    expect(closer.outline).toBeLessThan(OPEN_OUTLINE_PX);
    const old = landShown(middle(3.75), fai, room, screen);
    expect(old.border).toBeGreaterThan(OPEN_OUTLINE_PX / 2);
    expect(old.outline).toBeLessThan(OPEN_OUTLINE_PX / 2);
    expect(landShown(middle(openZoom('FAI')), fai, room, screen).outline).toBeGreaterThanOrEqual(
      OPEN_OUTLINE_PX,
    );
  });

  it('fits a route across the antimeridian the short way, Guam west of -180 from Honolulu', () => {
    expect(routeBounds(byCode('HNL'), byCode('GUM'))[0][0]).toBeCloseTo(byCode('GUM').lon - 360, 9);
    expect(routeBounds(byCode('GUM'), byCode('HNL'))[1][0]).toBeCloseTo(byCode('HNL').lon + 360, 9);
    const lax = routeBounds(byCode('LAX'), byCode('JFK'));
    expect(lax).toEqual([
      [byCode('LAX').lon, byCode('LAX').lat],
      [byCode('JFK').lon, byCode('JFK').lat],
    ]);
  });
});

describe('a flight there', () => {
  const desktop = { width: 1280, height: 800 };

  it('runs from where the map is to where it goes, rising no further out than the widest zoom', () => {
    const from: MapView = { lat: 38.76, lon: -95.86, zoom: 3.85 };
    const to: MapView = { lat: 21.42, lon: -160.34, zoom: 6 };
    for (const minZoom of [1.68, 3.5]) {
      const path = flyPath(from, to, desktop, minZoom);
      expect(path[0]?.lat).toBeCloseTo(from.lat, 9);
      expect(path[0]?.lon).toBeCloseTo(from.lon, 9);
      expect(path[0]?.zoom).toBeCloseTo(from.zoom, 9);
      expect(path.at(-1)).toEqual(to);
      // MapLibre holds the curve to about the widest zoom (and the zoom itself to it exactly).
      for (const view of path) expect(view.zoom).toBeGreaterThanOrEqual(minZoom - 0.1);
      // Out and back in: lower in the middle than at either end.
      const lowest = Math.min(...path.map((view) => view.zoom));
      expect(lowest).toBeLessThan(from.zoom);
      // Always on its way west, never back.
      for (let i = 1; i < path.length; i++) {
        expect(path[i]?.lon ?? 0).toBeLessThanOrEqual((path[i - 1]?.lon ?? 0) + 1e-9);
      }
    }
  });

  it('goes the short way round the world, from Honolulu west past -180 to Guam', () => {
    const path = flyPath(
      { lat: 21.3, lon: -157.9, zoom: 6 },
      { lat: 13.5, lon: 144.8, zoom: 6 },
      desktop,
      1.68,
    );
    expect(path.at(-1)?.lon).toBeCloseTo(144.8 - 360, 9);
    expect(Math.min(...path.map((view) => view.lon))).toBeCloseTo(144.8 - 360, 9);
    expect(Math.max(...path.map((view) => view.lon))).toBeCloseTo(-157.9, 9);
  });

  it('is a zoom in place where it goes nowhere across', () => {
    const path = flyPath(
      { lat: 21, lon: -158, zoom: 5.3 },
      { lat: 21, lon: -158, zoom: 6 },
      desktop,
      1,
    );
    for (const view of path) {
      expect(view.lat).toBeCloseTo(21, 9);
      expect(view.lon).toBeCloseTo(-158, 9);
    }
    expect(path.at(-1)?.zoom).toBe(6);
  });

  it('flies within the limits across the continent, and not across the water a phone cannot', () => {
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      const check = (from: MapView, to: MapView): boolean =>
        pathAllowed(
          flyPath(from, to, screen, limits.minZoom),
          allowed,
          limits.minZoom,
          limits.maxZoom,
        );
      // Kansas City to Denver, and the national view to Chicago: as Flights always flew.
      expect(check({ lat: 39.1, lon: -94.6, zoom: 6 }, { lat: 39.86, lon: -104.67, zoom: 6 })).toBe(
        true,
      );
      expect(check(limits.fit, { lat: 41.98, lon: -87.9, zoom: 6 })).toBe(true);
      // From Honolulu straight out to Guam at zoom 6: open ocean the limits hold no view over.
      expect(check({ lat: 21.3, lon: -157.9, zoom: 6 }, { lat: 13.5, lon: 144.8, zoom: 6 })).toBe(
        false,
      );
    }
  });
});

describe('a flight checked stride by stride (map/basemap/limits.ts wayAllowed)', () => {
  /** Where the mode frames each of these on a screen: an airport, or a route's two ends. */
  function framings(screen: (typeof SCREENS)[number]): Map<string, MapView> {
    const limits = limitsOf(screen);
    const room = panelRoom(screen.phone, screen.height);
    const allowed = (view: MapView): MapView => constrainView(limits, view);
    const views = new Map<string, MapView>();
    for (const code of [
      ...['HNL', 'KOA', 'ANC', 'FAI', 'BET', 'ADK', 'SJU', 'STX', 'GUM', 'PPG'],
      ...['LAX', 'SEA', 'DEN', 'ORD', 'ATL', 'JFK', 'MIA'],
    ]) {
      const { lat, lon } = byCode(code);
      const fitted = fitInRoom(
        [
          [lon, lat],
          [lon, lat],
        ],
        screen,
        room,
        openZoom(code),
      );
      views.set(code, framedView(fitted, [{ lat, lon }], allowed, limits.minZoom, room, screen));
    }
    for (const route of ['SEA-ANC', 'LAX-HNL', 'JFK-SJU', 'HNL-OGG', 'ANC-FAI', 'HNL-GUM']) {
      const [a = '', b = ''] = route.split('-');
      const from = byCode(a);
      const to = byCode(b);
      const ends = [from, { lat: to.lat, lon: nearCopy(to.lon, from.lon) }];
      const fitted = fitInRoom(routeBounds(from, to), screen, room, 7);
      views.set(route, framedView(fitted, ends, allowed, limits.minZoom, room, screen));
    }
    return views;
  }

  /** The most CSS px any of `path` is held back from where it is, at its zoom held to the map's range. */
  function heldBack(path: readonly MapView[], limits: ViewLimits): number {
    let most = 0;
    for (const view of path) {
      const zoom = Math.min(limits.maxZoom, Math.max(limits.minZoom, view.zoom));
      const held = constrainView(limits, { ...view, zoom });
      const scale = 512 * 2 ** zoom;
      const across = ((nearCopy(held.lon, view.lon) - view.lon) / 360) * scale;
      const down = (mercatorY(held.lat) - mercatorY(view.lat)) * scale;
      most = Math.max(most, Math.hypot(across, down), Math.abs(held.zoom - zoom) * 512);
    }
    return most;
  }

  /** Whether the map flies from `from` to `to` (FlightsMode.svelte frame), else cuts. */
  const allowedOn = (screen: (typeof SCREENS)[number], from: MapView, to: MapView): boolean => {
    const limits = limitsOf(screen);
    return wayAllowed(limits, flight(from, to, screen, limits.minZoom));
  };

  it('checks a flight, for tests, evenly along the way and ever nearer each end', () => {
    const along = flightChecks();
    expect(along[0]).toBe(0);
    expect(along.at(-1)).toBe(1);
    for (let i = 1; i < along.length; i++) expect(along[i]).toBeGreaterThan(along[i - 1] ?? 1);
    for (let i = 0; i <= FLIGHT_CHECKS; i++) expect(along).toContain(i / FLIGHT_CHECKS);
    expect(along).toContain(2 ** -12);
    expect(along).toContain(1 - 2 ** -12);
    const views = flyPath(
      { lat: 38.76, lon: -95.86, zoom: 3.85 },
      { lat: 21.42, lon: -160.34, zoom: 6 },
      { width: 1280, height: 800 },
      1.68,
    );
    const at = flight(
      { lat: 38.76, lon: -95.86, zoom: 3.85 },
      { lat: 21.42, lon: -160.34, zoom: 6 },
      { width: 1280, height: 800 },
      1.68,
    );
    along.forEach((t, i) => {
      expect(views[i]).toEqual(at(t));
    });
  });

  it('cuts from Anchorage to Seattle and Anchorage on a phone, whose last frames would be held back', () => {
    // The route is framed a little off its fit, on the limits' edge, which the flight from
    // Anchorage comes to from outside them in its last 1/64 of the way: between 32 even checks.
    const screen = SCREENS[1];
    const limits = limitsOf(screen);
    const allowed = (view: MapView): MapView => constrainView(limits, view);
    const views = framings(screen);
    const from = views.get('ANC');
    const to = views.get('SEA-ANC');
    if (from === undefined || to === undefined) throw new Error('No framing');
    const even = Array.from({ length: 33 }, (_, i) => i / 32);
    expect(
      pathAllowed(flyPath(from, to, screen, limits.minZoom, even), allowed, limits.minZoom, 22),
    ).toBe(true);
    expect(heldBack(flyPath(from, to, screen, limits.minZoom), limits)).toBeGreaterThan(1);
    expect(allowedOn(screen, from, to)).toBe(false);
  });

  it('cuts from Anchorage to Los Angeles on a desktop, whose middle crosses water the limits do not take in', () => {
    // Over the Gulf of Alaska at zoom 4, between Alaska's leash and the continent's, for about a
    // hundredth of the way: between 32 even checks too.
    const screen = SCREENS[0];
    const limits = limitsOf(screen);
    const views = framings(screen);
    const from = views.get('ANC');
    const to = views.get('LAX');
    if (from === undefined || to === undefined) throw new Error('No framing');
    expect(
      heldBack(flyPath(from, to, screen, limits.minZoom, flightChecks(1024)), limits),
    ).toBeGreaterThan(1);
    expect(allowedOn(screen, from, to)).toBe(false);
  });

  it('never flies where a frame would be held back, and settles in where it cuts', () => {
    let flown = 0;
    let cut = 0;
    // Far finer than any frame rate: 1024 views evenly and 24 toward each end.
    const fine = flightChecks(1024, 24);
    for (const screen of SCREENS) {
      const limits = limitsOf(screen);
      const allowed = (view: MapView): MapView => constrainView(limits, view);
      const views = framings(screen);
      for (const [fromName, from] of views) {
        for (const [toName, to] of views) {
          if (fromName === toName) continue;
          const where = `${screen.phone ? 'phone' : 'desktop'} ${fromName} to ${toName}`;
          if (allowedOn(screen, from, to)) {
            flown++;
            const path = flyPath(from, to, screen, limits.minZoom, fine);
            // Held back no frame by as much as half a pixel.
            expect(heldBack(path, limits), where).toBeLessThan(0.5);
            continue;
          }
          // FlightsMode.svelte frame: a cut to the place SETTLE_ZOOM out, where the limits allow
          // that, and a zoom in about the same center from there, every step of it allowed.
          const start = { ...to, zoom: to.zoom - SETTLE_ZOOM };
          if (!sameView(allowed(start), start)) continue;
          cut++;
          for (let i = 0; i <= 64; i++) {
            const step = { ...to, zoom: start.zoom + (SETTLE_ZOOM * i) / 64 };
            expect(sameView(allowed(step), step), `${where} settling, ${String(i)}`).toBe(true);
          }
        }
      }
    }
    // Across the continent and within Hawaii and Alaska it flies; across the water it cuts.
    expect(flown).toBeGreaterThan(50);
    expect(cut).toBeGreaterThan(50);
  }, 60_000);

  it('decides quickly, a few milliseconds at most', () => {
    const screen = SCREENS[1];
    const views = [...framings(screen).values()];
    const started = performance.now();
    let flights = 0;
    for (const from of views) {
      for (const to of views) {
        if (from === to) continue;
        allowedOn(screen, from, to);
        flights++;
      }
    }
    expect((performance.now() - started) / flights).toBeLessThan(20);
  });
});

describe('the room beside the panel', () => {
  it('is beside the panel on a desktop, and above the sheet on a phone', () => {
    expect(panelRoom(false, 800)).toEqual({ top: 100, bottom: 80, left: 520, right: 80 });
    expect(panelRoom(true, 844)).toEqual({ top: 150, bottom: 464, left: 40, right: 40 });
  });

  it('keeps what it frames in its middle as the view zooms out', () => {
    const room = panelRoom(true, 844);
    const screen = { width: 390, height: 844 };
    const fitted = fitInRoom(
      [
        [-157.9, 21.3],
        [-157.9, 21.3],
      ],
      screen,
      room,
      6,
    );
    // Allowed only from zoom 4 out, and then only as it is.
    const allowed = (view: MapView): MapView =>
      view.zoom <= 4 ? view : { lat: 0, lon: 0, zoom: view.zoom };
    const view = framedView(fitted, [{ lat: 21.3, lon: -157.9 }], allowed, 1, room, screen);
    expect(view.zoom).toBe(4);
    const [x, y] = onScreen(view, { lat: 21.3, lon: -157.9 }, screen);
    expect(x).toBeCloseTo(195, 6);
    expect(y).toBeCloseTo((150 + 844 - 464) / 2, 6);
  });
});

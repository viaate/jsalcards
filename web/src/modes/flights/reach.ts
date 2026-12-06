/**
 * Flights' reach (map/basemap/limits.ts MapReach): Alaska, Hawaii, Puerto Rico, the Virgin
 * Islands, Guam, the Northern Mariana Islands and American Samoa, whose airports Flights lists
 * beside the continental ones. Once Flights shows one of them, or someone moves its map by hand,
 * the map takes in their land (us-offshore.ts), draws its outline as it draws the country's, and
 * zooms out until all of it fits; Schools never sets a reach, so its map is held to the
 * continental US as before.
 *
 * And the camera's ways about it, plain math the mode and its tests share: which copy of the
 * world a place is drawn in, how far out a view must be for the limits to allow it, and the views
 * MapLibre's flight from one view to another passes through, which the map checks against its
 * limits (map/basemap/limits.ts wayAllowed: a flight across open water the limits do not take in
 * would be held back, so the mode cuts there instead).
 */
import type { MapReach, MapView } from '../../map/basemap';
import {
  OFFSHORE_OPEN_ZOOM,
  US_OFFSHORE,
  US_OFFSHORE_BOUNDS,
  US_OFFSHORE_FILE,
} from './us-offshore';

/**
 * The closest the map zooms in over Alaska, Hawaii and the territories: short of the street
 * tiles, which start at zoom 7 (map/basemap/openfreemap.ts) and which the US mask cuts away
 * there (the mask is the continental US's), and close enough to read the islands, which the
 * 1:10,000,000 outline draws as coasts up to about here.
 */
export const OFFSHORE_MAX_ZOOM = 6.75;

/** The zoom an airport opens at, in the middle of the room the panel leaves (FlightsMode.svelte). */
export const AIRPORT_ZOOM = 6;

/**
 * The zoom the airport `code` opens at: AIRPORT_ZOOM, or further out where the room would show
 * little or no land about it there (us-offshore.ts OFFSHORE_OPEN_ZOOM, worked out by
 * scripts/build-geo.mjs from the outline): Fairbanks, inland, opens with Alaska's coasts west
 * and south in view, not on an empty map or by its border with Canada alone.
 */
export function openZoom(code: string): number {
  return Math.min(AIRPORT_ZOOM, OFFSHORE_OPEN_ZOOM[code] ?? AIRPORT_ZOOM);
}

/** Flights' reach, its outline at the site's own address for it. */
export function flightsReach(): MapReach {
  return {
    land: US_OFFSHORE,
    bounds: US_OFFSHORE_BOUNDS,
    maxZoom: OFFSHORE_MAX_ZOOM,
    outline: new URL(`${import.meta.env.BASE_URL}${US_OFFSHORE_FILE}`, document.baseURI).href,
  };
}

/** `lon` moved by whole turns to within half a turn of `ref`: the place in the copy of the world nearest it. */
export function nearCopy(lon: number, ref: number): number {
  return lon + 360 * Math.round((ref - lon) / 360);
}

/**
 * Whether `place` is on the reach's land (US_OFFSHORE), a band either side included: Alaska,
 * Hawaii or a territory. Every airport Flights lists is on that land or on the continental US's,
 * never both (reach.test.ts), so a view of any such airport needs the reach on the map.
 */
export function offshore(place: { readonly lat: number; readonly lon: number }): boolean {
  const x = nearCopy(place.lon, -140);
  const band = Math.floor((place.lat - US_OFFSHORE.start) / US_OFFSHORE.step);
  for (let b = band - 1; b <= band + 1; b++) {
    const run = US_OFFSHORE.runs[b] ?? [];
    for (let i = 0; i + 3 < run.length; i += 4) {
      const [west = 0, east = 0, south = 0, north = 0] = run.slice(i, i + 4);
      if (x >= west && x <= east && place.lat >= south && place.lat <= north) return true;
    }
  }
  return false;
}

/** Two views the same, within what the limits' own math leaves over. */
export function sameView(a: MapView, b: MapView): boolean {
  return (
    Math.abs(a.lat - b.lat) <= 1e-9 &&
    Math.abs(a.lon - b.lon) <= 1e-9 &&
    Math.abs(a.zoom - b.zoom) <= 1e-9
  );
}

/**
 * A place the map cuts to across open water is first shown this many zoom levels out, and
 * settles in over SETTLE_MS, quick at first and slowing to a stop (settleEasing): the basemap's
 * own settle into a place it opens by itself (map/basemap/flight.ts OPEN_SETTLE_ZOOM,
 * OPEN_SETTLE_MS, settleEasing), held here as a copy, so this chunk loads none of the map's own
 * modules (the page's first script stays as it is). reach.test.ts checks the two agree.
 */
export const SETTLE_ZOOM = 0.7;
export const SETTLE_MS = 600;
export function settleEasing(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}

/** Zoom levels a view the limits do not allow is taken out by, a step at a time. */
export const ZOOM_OUT_STEP = 0.25;

/** The room the panel leaves the map, as padding from each edge of the screen, CSS px. */
export interface Room {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/**
 * The room the panel leaves: beside it on a desktop, above the sheet and below the search on a
 * phone, whose sheet takes the lower 55% of a screen `height` tall.
 */
export function panelRoom(phone: boolean, height: number): Room {
  return phone
    ? { top: 150, bottom: Math.round(height * 0.55), left: 40, right: 40 }
    : { top: 100, bottom: 80, left: 520, right: 80 };
}

/** A screen's size, CSS px. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Where `place` is on a screen of `size` at `view`, in the copy of the world nearest it, CSS px. */
export function screenPoint(
  view: MapView,
  place: { readonly lat: number; readonly lon: number },
  size: Size,
): { x: number; y: number } {
  const scale = 512 * 2 ** view.zoom;
  return {
    x: size.width / 2 + ((nearCopy(place.lon, view.lon) - view.lon) / 360) * scale,
    y: size.height / 2 + (mercatorY(place.lat) - mercatorY(view.lat)) * scale,
  };
}

/** Whether every place in `places` is inside `room` on a screen of `size` at `view`. */
export function inRoom(
  view: MapView,
  places: readonly { readonly lat: number; readonly lon: number }[],
  room: Room,
  size: Size,
): boolean {
  return places.every((place) => {
    const { x, y } = screenPoint(view, place, size);
    return (
      x >= room.left - ROOM_SLACK &&
      x <= size.width - room.right + ROOM_SLACK &&
      y >= room.top - ROOM_SLACK &&
      y <= size.height - room.bottom + ROOM_SLACK
    );
  });
}

/** CSS px a place may sit past the room's edge and still count as in it: a fit puts it on the edge. */
const ROOM_SLACK = 1;

/**
 * Where the camera goes to show `places`, fitted into `room` on a screen of `size` (`fitted`, as
 * MapLibre's cameraForBounds has it), as near as the limits (`allowed`) allow. At the fitted zoom
 * and then ZOOM_OUT_STEP further out each time, no further than `floor`: the view itself where
 * the limits allow it, else the view they allow nearest it, where that keeps every place in the
 * room. A small island opened above a phone's sheet sits a little lower in the room than its
 * middle; a route between the mainland and an island, whose fit puts the frame's middle over open
 * water the limits do not take in, is shown a little further out. It zooms out about the room's
 * middle, where the fit put the places, so they stay in the room. At `floor` it takes what the
 * limits allow there.
 *
 * The limits are the reach's (flightsReach), which the mode puts on before it frames anything
 * (FlightsMode.svelte frame), a place on the continent too. Under the continent's own, held close
 * about the country at their widest zoom, a route from coast to coast can have no view in the
 * room at any zoom, and is left at `floor` with an end under the panel or a phone's sheet
 * (Seattle to Miami on a phone); under the reach's, every route between the continent's corners
 * and busiest airports is framed in the room (reach.test.ts). Taking the limits' nearest view to
 * the fit instead, at `floor`, would put an end of some made-up pairs under the reach off a
 * phone's screen (San Juan to Pago Pago), which this keeps on it.
 */
export function framedView(
  fitted: MapView,
  places: readonly { readonly lat: number; readonly lon: number }[],
  allowed: (view: MapView) => MapView,
  floor: number,
  room: Room,
  size: Size,
): MapView {
  // The room's middle, from the screen's, in CSS px; and the place there, in world units.
  const offsetX = (room.left - room.right) / 2;
  const offsetY = (room.top - room.bottom) / 2;
  const scaleOf = (zoom: number): number => 512 * 2 ** zoom;
  const x = (fitted.lon + 180) / 360 + offsetX / scaleOf(fitted.zoom);
  const y = mercatorY(fitted.lat) + offsetY / scaleOf(fitted.zoom);
  let view = fitted;
  for (;;) {
    const held = allowed(view);
    if (sameView(held, view)) return view;
    if (Math.abs(held.zoom - view.zoom) <= 1e-9 && inRoom(held, places, room, size)) return held;
    if (view.zoom <= floor) return held;
    // Held further out (over the reach's land, no closer than its own zoom): there next.
    const zoom = Math.max(
      floor,
      held.zoom < view.zoom - 1e-9 ? held.zoom : view.zoom - ZOOM_OUT_STEP,
    );
    view = {
      lat: latOfMercatorY(y - offsetY / scaleOf(zoom)),
      lon: (x - offsetX / scaleOf(zoom)) * 360 - 180,
      zoom,
    };
  }
}

/** MapLibre's flyTo curve (its `curve` option's default): how far out a flight rises. */
const FLY_CURVE = 1.42;
/**
 * The views MapLibre's flyTo passes through from `from` to `to` on a screen of `size`, with the
 * map's widest zoom `minZoom`, as its own code works them out (van Wijk and Nuij's smooth zoom
 * and pan, its curve held so it rises no further out than the widest zoom): the view a share
 * `t` of the way along, 0 to 1, ends included. Easing changes when each comes, not which. The
 * center goes the short way round the world, as MapLibre's does where it draws copies of it.
 * The map checks the limits hold back none of them (map/basemap/limits.ts wayAllowed).
 */
export function flight(
  from: MapView,
  to: MapView,
  size: { readonly width: number; readonly height: number },
  minZoom: number,
): (t: number) => MapView {
  const x0 = (from.lon + 180) / 360;
  const y0 = mercatorY(from.lat);
  let dx = (to.lon + 180) / 360 - x0;
  dx -= Math.round(dx);
  const dy = mercatorY(to.lat) - y0;
  const end: MapView = { lat: to.lat, lon: (x0 + dx) * 360 - 180, zoom: to.zoom };
  const worldSize = 512 * 2 ** from.zoom;
  const w0 = Math.max(size.width, size.height);
  const w1 = w0 / 2 ** (to.zoom - from.zoom);
  const u1 = Math.hypot(dx, dy) * worldSize;
  const wMax = w0 / 2 ** (Math.min(minZoom, from.zoom, to.zoom) - from.zoom);
  const rho = Math.min(FLY_CURVE, Math.sqrt((wMax / u1) * 2));
  const rho2 = rho * rho;
  const zoomOut = (descent: boolean): number => {
    const b =
      (w1 * w1 - w0 * w0 + (descent ? -1 : 1) * rho2 * rho2 * u1 * u1) /
      (2 * (descent ? w1 : w0) * rho2 * u1);
    return Math.log(Math.sqrt(b * b + 1) - b);
  };
  const r0 = zoomOut(false);
  let w = (s: number): number => Math.cosh(r0) / Math.cosh(r0 + rho * s);
  let u = (s: number): number =>
    (w0 * ((Math.cosh(r0) * Math.tanh(r0 + rho * s) - Math.sinh(r0)) / rho2)) / u1;
  let length = (zoomOut(true) - r0) / rho;
  if (Math.abs(u1) < 0.000002 || !Number.isFinite(length)) {
    // No way to go across: a zoom in place (MapLibre eases a move with no zoom either).
    const k = w1 < w0 ? -1 : 1;
    length = Math.abs(Math.log(w1 / w0)) / rho;
    u = () => 0;
    w = (s) => Math.exp(k * rho * s);
    if (!Number.isFinite(length) || length === 0) {
      return (t) =>
        t >= 1
          ? end
          : {
              lat: latOfMercatorY(y0 + dy * t),
              lon: (x0 + dx * t) * 360 - 180,
              zoom: from.zoom + (to.zoom - from.zoom) * t,
            };
    }
  }
  return (t) => {
    if (t >= 1) return end;
    const s = t * length;
    const moved = u(s);
    return {
      lat: latOfMercatorY(y0 + dy * moved),
      lon: (x0 + dx * moved) * 360 - 180,
      zoom: from.zoom + Math.log2(1 / w(s)),
    };
  };
}

/**
 * The bounds a route's two ends fit in, the far end in the copy of the world nearest the near
 * one: a route across the antimeridian (Honolulu to Guam) is fitted the short way across.
 */
export function routeBounds(
  from: { readonly lat: number; readonly lon: number },
  to: { readonly lat: number; readonly lon: number },
): [[number, number], [number, number]] {
  const far = nearCopy(to.lon, from.lon);
  return [
    [Math.min(from.lon, far), Math.min(from.lat, to.lat)],
    [Math.max(from.lon, far), Math.max(from.lat, to.lat)],
  ];
}

// Web Mercator in world units, as map/glow/mercator.ts has it: held here as a copy, so this chunk
// loads none of the map's own modules (the page's first script stays as it is).
function mercatorY(lat: number): number {
  const phi = (Math.max(-85.051129, Math.min(85.051129, lat)) * Math.PI) / 180;
  return (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + phi / 2))) / 360;
}

function latOfMercatorY(y: number): number {
  return (360 / Math.PI) * Math.atan(Math.exp(((180 - y * 360) * Math.PI) / 180)) - 90;
}

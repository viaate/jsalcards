/**
 * How far the map zooms out and pans on a given screen, and where it opens.
 *
 * The national view fits the continental US into the frame, the box the
 * inline still is drawn in: on every screen, a phone's too, the whole country
 * with nothing cropped. The map opens at the home view: the national view, or,
 * for a phone whose viewer has let the site know where they are, their own
 * area at NEARBY_ZOOM (App.svelte, nearby.ts). From the national view:
 *
 * - Zooming out stops ZOOM_SLACK levels below that fit, so the country is
 *   never much smaller than at the national view.
 * - The screen stays inside the national view grown by VIEW_MARGIN. At the
 *   widest zoom that leaves a few percent of play either way, so the whole
 *   country stays on screen; zoomed in, it lets the view reach every edge.
 * - Zoomed in, part of the country stays on screen: the middle half of the
 *   frame, across and down, always takes in some US land, as mapped band by
 *   band from the outline (us-reach.ts). The frame is the part of the screen
 *   the page's own bars leave to the map, so land never hides behind them. A
 *   coast or border can be panned to, not past the middle of a half frame, so
 *   the view never drifts out over open ocean or into Canada or Mexico. Lakes
 *   and bays up to two degrees wide count as land, so they can be panned
 *   across at any zoom.
 * - Every school in the directory is inside that land map, the few on islands
 *   the outline leaves out (such as Monhegan, off Maine) too, so the map can
 *   center on any school at street zoom and pan around it.
 * - The center stays inside CENTER_BOUNDS, which view links share (bounds.ts).
 *
 * The national and home views themselves are always allowed, so nothing
 * moves on load or when the map takes over from the inline still.
 *
 * A mode can widen these limits with a reach of its own (MapReach): Flights'
 * airports in Alaska, Hawaii and the territories, on land the continental
 * files leave out. Its land counts as land, held by the same leash, but no
 * closer in than the reach's own zoom (street tiles there are cut away by the
 * US mask, and the reach's outline is drawn for the national view); the map
 * zooms out until all of it fits; and the center is free of CENTER_BOUNDS
 * and reads in whichever copy of the world it is in, as Guam lies past the
 * antimeridian. Links are still held to CENTER_BOUNDS: a view outside them is
 * recorded as none (src/state/url-store.ts). With no reach (Schools, and
 * every view a link opens on) the limits are exactly as above.
 * Everything here is plain math on Web Mercator world units (0..1, y
 * growing southward, as MapLibre uses), so the map, links and tests share
 * one implementation.
 */
import {
  latFromMercatorY,
  lngFromMercatorX,
  mercatorXFromLng,
  mercatorYFromLat,
} from '../glow/mercator';
import { CENTER_BOUNDS, MAX_ZOOM, MIN_ZOOM } from './bounds';
import type { MapView } from './bounds';
import { US_BOUNDS } from './us-geo';
import { US_LAND } from './us-reach';

/** Zoom levels the map zooms out past the national view, at most. */
export const ZOOM_SLACK = 0.3;

/**
 * How much larger than the screen at the widest zoom the area it pans in is,
 * as a share of the screen: 0.1 leaves 5% of play on each side.
 */
export const VIEW_MARGIN = 0.1;

/**
 * Share of a half frame, across and down, that a coast or border can move
 * past the frame's center: 0.5 keeps some of the US inside the middle half of the frame.
 */
export const LEASH = 0.5;

/** MapLibre's tiles are 512 px: the world is 512 * 2^zoom px wide. */
const TILE_SIZE = 512;

/** MapLibre refuses a minimum zoom below this. */
const MAPLIBRE_MIN_ZOOM = -2;

/** World units a position can sit past a limit and still count as inside: far below a pixel at zoom 16. */
const EPSILON = 1e-12;

/**
 * Degrees the center can always stray from the land map (us-reach.ts), at
 * least. The map comes from the outline drawn at the national view, whose
 * shores can sit a few kilometers inside the real ones; this keeps every real
 * shore reachable at street zoom, where the leash is shorter than that.
 */
const SHORE_SLACK = 0.04;

/** A screen size in CSS pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Distances from each edge of the screen to the frame the national view fits into, in CSS pixels. */
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** A rectangle in Web Mercator world units. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A place, in degrees. */
export interface Place {
  readonly lat: number;
  readonly lon: number;
}

/**
 * The zoom a phone opens at over its viewer's own area: a metro, their city
 * filling the screen.
 */
export const NEARBY_ZOOM = 10;

/**
 * Degrees off the land map (us-reach.ts) a viewer's place can be and still
 * have its area as the home view: a shore, a ferry, a bridge. Farther off,
 * the home view is the national view.
 */
export const NEARBY_SLACK = 0.25;

/**
 * Land past the continental US a mode's map also shows (Flights' Alaska,
 * Hawaii and territories: src/modes/flights/reach.ts), and how.
 */
export interface MapReach {
  /**
   * Where the land is, in US_LAND's shape (us-reach.ts): bands of `step`
   * degrees from `start`, each with its pieces as west, east, south, north
   * quadruples. Land past the antimeridian runs west of -180, so it is one
   * span with the continental US.
   */
  readonly land: {
    readonly start: number;
    readonly step: number;
    readonly runs: readonly (readonly number[])[];
  };
  /** West, south, east, north of that land, as its runs have it. */
  readonly bounds: readonly [number, number, number, number];
  /** The closest the map zooms in over that land. */
  readonly maxZoom: number;
  /** Its outline, GeoJSON, which the map draws as it draws the country's (index.ts). */
  readonly outline: string;
}

/** A reach as the limits hold it, in world units. */
export interface ReachLimits {
  /** Its land as rectangles, as LAND has the continental US: x0, y0, x1, y1 in turn. */
  readonly land: Float64Array;
  /** The closest the map zooms in over that land. */
  readonly maxZoom: number;
  /** The rectangle the screen stays inside: the national view's area and room for all the land. */
  readonly area: Box;
  /**
   * The middle of all the land across: a center is read in the copy of the
   * world whose land is nearest it, so one MapLibre hands over wrapped comes
   * back in the copy it came in.
   */
  readonly middle: number;
}

/** The limits for one screen. Recompute them whenever the screen or the frame changes size. */
export interface ViewLimits {
  /** The screen, in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** The national view: the continental US fitted into the frame. */
  readonly fit: MapView;
  /**
   * Where the map opens and goes back to: the national view itself, or the
   * area around a place at NEARBY_ZOOM, as near it as the limits allow.
   * Always allowed.
   */
  readonly home: MapView;
  /** The widest zoom: ZOOM_SLACK below the national view. */
  readonly minZoom: number;
  readonly maxZoom: number;
  /** The rectangle the screen stays inside, in world units. */
  readonly area: Box;
  /**
   * The frame, in CSS pixels: its size, and how far its center sits right of
   * and below the screen's. Land is kept in its middle half. A frame with no
   * area is the whole screen.
   */
  readonly frame: {
    readonly width: number;
    readonly height: number;
    readonly dx: number;
    readonly dy: number;
  };
  /**
   * A mode's reach (MapReach), or null: then the limits are the continental
   * US's alone, as Schools has them. With one, `minZoom` takes in its land too.
   */
  readonly reach: ReachLimits | null;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Element i of a list, or NaN past its ends (the lists here are never sparse). */
function item(values: readonly number[], index: number): number {
  return values[index] ?? Number.NaN;
}

function boxOf(bounds: readonly [number, number, number, number]): Box {
  const [west, south, east, north] = bounds;
  return {
    x0: mercatorXFromLng(west),
    y0: mercatorYFromLat(north),
    x1: mercatorXFromLng(east),
    y1: mercatorYFromLat(south),
  };
}

const US_BOX = boxOf(US_BOUNDS);
const CENTER_BOX = boxOf(CENTER_BOUNDS);

/**
 * A land map as rectangles in world units, one per piece of land in each
 * band of latitude: x0, y0, x1, y1 (north-west and south-east corners) in turn.
 */
function landRects(runs: readonly (readonly number[])[]): Float64Array {
  return Float64Array.from(
    runs.flatMap((run) => {
      const corners: number[] = [];
      for (let i = 0; i + 3 < run.length; i += 4) {
        corners.push(
          mercatorXFromLng(item(run, i)),
          mercatorYFromLat(item(run, i + 3)),
          mercatorXFromLng(item(run, i + 1)),
          mercatorYFromLat(item(run, i + 2)),
        );
      }
      return corners;
    }),
  );
}

/** The continental land map (us-reach.ts) as rectangles. */
const LAND = landRects(US_LAND.runs);

/** SHORE_SLACK in world units, the same across and down, as a leash is. */
const SLACK = SHORE_SLACK / 360;

/**
 * The limits for a screen of `size` whose national view fits the US inside
 * `insets`, and whose home view is the area around `near`, centered in the
 * frame, when that is on the continental US (nearUs), else the national
 * view. A frame with no area falls back to the whole screen. With a `reach`,
 * the map also shows that land (reachedLimits); without one, the limits are
 * the continental US's alone.
 */
export function viewLimits(
  size: Size,
  insets: Insets,
  near: Place | null = null,
  reach: MapReach | null = null,
): ViewLimits {
  const width = Number.isFinite(size.width) ? Math.max(0, size.width) : 0;
  const height = Number.isFinite(size.height) ? Math.max(0, size.height) : 0;
  let innerWidth = width - insets.left - insets.right;
  let innerHeight = height - insets.top - insets.bottom;
  let offsetX = (insets.left - insets.right) / 2;
  let offsetY = (insets.top - insets.bottom) / 2;
  if (!(innerWidth > 0 && innerHeight > 0)) {
    innerWidth = width;
    innerHeight = height;
    offsetX = 0;
    offsetY = 0;
  }
  const fitScale =
    innerWidth > 0 && innerHeight > 0
      ? Math.min(innerWidth / (US_BOX.x1 - US_BOX.x0), innerHeight / (US_BOX.y1 - US_BOX.y0))
      : TILE_SIZE * 2 ** MIN_ZOOM;
  const fitZoom = clamp(Math.log2(fitScale / TILE_SIZE), MAPLIBRE_MIN_ZOOM, MAX_ZOOM);
  // The same center MapLibre's fitBounds gives: the middle of the US, moved
  // by half the difference between opposite insets.
  const scale = TILE_SIZE * 2 ** fitZoom;
  const fitX = (US_BOX.x0 + US_BOX.x1) / 2 - offsetX / scale;
  const fitY = (US_BOX.y0 + US_BOX.y1) / 2 - offsetY / scale;
  // Tiny screens fit the US below MIN_ZOOM; they keep their fit, with no slack below it.
  const minZoom = clamp(
    Math.max(fitZoom - ZOOM_SLACK, Math.min(fitZoom, MIN_ZOOM)),
    MAPLIBRE_MIN_ZOOM,
    fitZoom,
  );
  const widest = TILE_SIZE * 2 ** minZoom;
  const halfWidth = (width / 2 / widest) * (1 + VIEW_MARGIN);
  const halfHeight = (height / 2 / widest) * (1 + VIEW_MARGIN);
  const fit: MapView = { lat: latFromMercatorY(fitY), lon: lngFromMercatorX(fitX), zoom: fitZoom };
  const limits: ViewLimits = {
    width,
    height,
    fit,
    home: fit,
    minZoom,
    maxZoom: MAX_ZOOM,
    area: {
      x0: fitX - halfWidth,
      y0: fitY - halfHeight,
      x1: fitX + halfWidth,
      y1: fitY + halfHeight,
    },
    frame: { width: innerWidth, height: innerHeight, dx: offsetX, dy: offsetY },
    reach: null,
  };
  if (near === null || !nearUs(near)) return reach === null ? limits : reachedLimits(limits, reach);
  // The place at the frame's center: the screen's center that far back from it.
  const nearScale = TILE_SIZE * 2 ** NEARBY_ZOOM;
  const home = constrainView(limits, {
    lat: latFromMercatorY(mercatorYFromLat(near.lat) - offsetY / nearScale),
    lon: lngFromMercatorX(mercatorXFromLng(near.lon) - offsetX / nearScale),
    zoom: NEARBY_ZOOM,
  });
  const nearby = { ...limits, home };
  return reach === null ? nearby : reachedLimits(nearby, reach);
}

/**
 * `limits` widened to take in a reach's land. The widest zoom fits the
 * continental US and the reach's land together into the frame, less
 * ZOOM_SLACK, never so wide that the screen shows more than the world across
 * (the US twice), nor narrower than the national view's widest. The screen
 * stays inside that fit's screen at the widest zoom, grown by VIEW_MARGIN,
 * and the national view's own area. Everything the continental limits allow,
 * these allow too: the national and home views are still allowed exactly.
 */
function reachedLimits(limits: ViewLimits, reach: MapReach): ViewLimits {
  const land = landRects(reach.land.runs);
  const [west, south, east, north] = reach.bounds;
  const box: Box = {
    x0: Math.min(US_BOX.x0, mercatorXFromLng(west)),
    y0: Math.min(US_BOX.y0, mercatorYFromLat(north)),
    x1: Math.max(US_BOX.x1, mercatorXFromLng(east)),
    y1: Math.max(US_BOX.y1, mercatorYFromLat(south)),
  };
  const { width, height, frame } = limits;
  const fitScale =
    frame.width > 0 && frame.height > 0
      ? Math.min(frame.width / (box.x1 - box.x0), frame.height / (box.y1 - box.y0))
      : TILE_SIZE * 2 ** MIN_ZOOM;
  const fitZoom = Math.log2(fitScale / TILE_SIZE);
  // The world once across the screen, at most.
  const oneWorld = width > 0 ? Math.log2(width / TILE_SIZE) : MAPLIBRE_MIN_ZOOM;
  const minZoom = clamp(
    Math.max(fitZoom - ZOOM_SLACK, oneWorld),
    MAPLIBRE_MIN_ZOOM,
    limits.minZoom,
  );
  const scale = TILE_SIZE * 2 ** fitZoom;
  const fitX = (box.x0 + box.x1) / 2 - frame.dx / scale;
  const fitY = (box.y0 + box.y1) / 2 - frame.dy / scale;
  const widest = TILE_SIZE * 2 ** minZoom;
  const halfWidth = (width / 2 / widest) * (1 + VIEW_MARGIN);
  const halfHeight = (height / 2 / widest) * (1 + VIEW_MARGIN);
  return {
    ...limits,
    minZoom,
    reach: {
      land,
      maxZoom: clamp(reach.maxZoom, minZoom, limits.maxZoom),
      area: {
        x0: Math.min(fitX - halfWidth, limits.area.x0),
        y0: Math.min(fitY - halfHeight, limits.area.y0),
        x1: Math.max(fitX + halfWidth, limits.area.x1),
        y1: Math.max(fitY + halfHeight, limits.area.y1),
      },
      middle: (box.x0 + box.x1) / 2,
    },
  };
}

/**
 * The allowed view nearest `view` under `limits`. A view already allowed
 * comes back exactly as given; anything else comes back at the nearest zoom
 * the limits allow and, at that zoom, the nearest allowed center.
 *
 * At one zoom the frame's center is allowed inside any piece of land grown by
 * the leash (so the middle half of the frame takes it in), cut to the box that
 * keeps the screen in the area and the center in CENTER_BOUNDS. Being the
 * nearest point of those rectangles, a view pushed against an edge slides
 * along it and comes to rest, and never flips back and forth between two
 * places. MapLibre runs this on every change of view, so it allocates nothing
 * and reads each rectangle once.
 */
export function constrainView(limits: ViewLimits, view: MapView): MapView {
  if (limits.reach !== null) return constrainReach(limits, limits.reach, view);
  const zoom = clamp(
    Number.isFinite(view.zoom) ? view.zoom : limits.fit.zoom,
    limits.minZoom,
    limits.maxZoom,
  );
  if (!Number.isFinite(view.lat) || !Number.isFinite(view.lon)) {
    return { lat: limits.fit.lat, lon: limits.fit.lon, zoom };
  }
  const x = mercatorXFromLng(view.lon);
  const y = mercatorYFromLat(view.lat);
  const scale = TILE_SIZE * 2 ** zoom;
  const halfWidth = limits.width / 2 / scale;
  const halfHeight = limits.height / 2 / scale;
  const { area, frame } = limits;
  const leashX = Math.max((LEASH * frame.width) / 2 / scale, SLACK);
  const leashY = Math.max((LEASH * frame.height) / 2 / scale, SLACK);
  // The screen's center that puts the frame's center on a point is that far back from it.
  const shiftX = frame.dx / scale;
  const shiftY = frame.dy / scale;
  const boxX0 = Math.max(area.x0 + halfWidth, CENTER_BOX.x0);
  const boxX1 = Math.min(area.x1 - halfWidth, CENTER_BOX.x1);
  const boxY0 = Math.max(area.y0 + halfHeight, CENTER_BOX.y0);
  const boxY1 = Math.min(area.y1 - halfHeight, CENTER_BOX.y1);
  let nearest = Infinity;
  let nearestX = mercatorXFromLng(limits.fit.lon);
  let nearestY = mercatorYFromLat(limits.fit.lat);
  for (let i = 0; i < LAND.length; i += 4) {
    const x0 = Math.max((LAND[i] ?? 0) - leashX - shiftX, boxX0);
    const x1 = Math.min((LAND[i + 2] ?? 0) + leashX - shiftX, boxX1);
    if (x0 > x1) continue;
    const y0 = Math.max((LAND[i + 1] ?? 0) - leashY - shiftY, boxY0);
    const y1 = Math.min((LAND[i + 3] ?? 0) + leashY - shiftY, boxY1);
    if (y0 > y1) continue;
    const cx = x < x0 ? x0 : x > x1 ? x1 : x;
    const cy = y < y0 ? y0 : y > y1 ? y1 : y;
    const distance = (cx - x) ** 2 + (cy - y) ** 2;
    if (distance <= EPSILON ** 2) return { lat: view.lat, lon: view.lon, zoom };
    if (distance < nearest) {
      nearest = distance;
      nearestX = cx;
      nearestY = cy;
    }
  }
  // With no rectangle at all (never at a zoom the limits allow, since the
  // national view's center is over land and inside the box), it holds that center.
  // Snap into CENTER_BOUNDS in degrees, which the round trip through world units can miss by a hair.
  const [west, south, east, north] = CENTER_BOUNDS;
  return {
    lat: clamp(latFromMercatorY(nearestY), south, north),
    lon: clamp(lngFromMercatorX(nearestX), west, east),
    zoom,
  };
}

/**
 * The nearest allowed center constrainReach has found so far, held here so a
 * frame allocates nothing: its distance (squared, world units), where it is
 * and at what zoom.
 */
const found = { distance: Infinity, x: 0, y: 0, zoom: 0 };

/**
 * Looks through `rects` at `zoom` for the allowed center nearest (x, y), in
 * world copy `copy` (x and y in that copy's own units), as constrainView does
 * for the continental land, cut to the reach's area alone, and notes it in
 * `found`. True, and it looks no further, when the view is inside one at the
 * zoom it was given (`given`): the view is allowed as it is.
 */
function nearestIn(
  limits: ViewLimits,
  area: Box,
  rects: Float64Array,
  zoom: number,
  given: number,
  x: number,
  y: number,
  copy: number,
): boolean {
  const scale = TILE_SIZE * 2 ** zoom;
  const halfWidth = limits.width / 2 / scale;
  const halfHeight = limits.height / 2 / scale;
  const { frame } = limits;
  const leashX = Math.max((LEASH * frame.width) / 2 / scale, SLACK);
  const leashY = Math.max((LEASH * frame.height) / 2 / scale, SLACK);
  const shiftX = frame.dx / scale;
  const shiftY = frame.dy / scale;
  const boxX0 = area.x0 + halfWidth;
  const boxX1 = area.x1 - halfWidth;
  const boxY0 = area.y0 + halfHeight;
  const boxY1 = area.y1 - halfHeight;
  for (let i = 0; i < rects.length; i += 4) {
    const x0 = Math.max((rects[i] ?? 0) - leashX - shiftX, boxX0);
    const x1 = Math.min((rects[i + 2] ?? 0) + leashX - shiftX, boxX1);
    if (x0 > x1) continue;
    const y0 = Math.max((rects[i + 1] ?? 0) - leashY - shiftY, boxY0);
    const y1 = Math.min((rects[i + 3] ?? 0) + leashY - shiftY, boxY1);
    if (y0 > y1) continue;
    const cx = x < x0 ? x0 : x > x1 ? x1 : x;
    const cy = y < y0 ? y0 : y > y1 ? y1 : y;
    const distance = (cx - x) ** 2 + (cy - y) ** 2;
    if (distance <= EPSILON ** 2 && zoom === given) return true;
    // Equally near (the view inside both), the closer zoom.
    if (distance < found.distance || (distance === found.distance && zoom > found.zoom)) {
      found.distance = distance;
      found.x = cx + copy;
      found.y = cy;
      found.zoom = zoom;
    }
  }
  return false;
}

/**
 * constrainView with a reach: the continental land at the view's zoom and
 * the reach's land no closer than its own zoom, each grown by the leash and
 * cut to the reach's area, in the copy of the world the view is in and the
 * copies either side. A view inside a piece at its own zoom comes back
 * exactly as given; any other comes back at the nearest allowed center, at
 * the zoom of the piece that holds it (over the reach's land, no closer in
 * than its own zoom), in the copy it was given in.
 */
function constrainReach(limits: ViewLimits, reach: ReachLimits, view: MapView): MapView {
  const zoom = clamp(
    Number.isFinite(view.zoom) ? view.zoom : limits.fit.zoom,
    limits.minZoom,
    limits.maxZoom,
  );
  if (!Number.isFinite(view.lat) || !Number.isFinite(view.lon)) {
    return { lat: limits.fit.lat, lon: limits.fit.lon, zoom };
  }
  const x = mercatorXFromLng(view.lon);
  const y = mercatorYFromLat(view.lat);
  const reachZoom = Math.min(zoom, reach.maxZoom);
  const nearest = Math.round(x - reach.middle);
  found.distance = Infinity;
  found.x = mercatorXFromLng(limits.fit.lon) + nearest;
  found.y = mercatorYFromLat(limits.fit.lat);
  found.zoom = zoom;
  for (let copy = nearest - 1; copy <= nearest + 1; copy++) {
    if (
      nearestIn(limits, reach.area, LAND, zoom, zoom, x - copy, y, copy) ||
      nearestIn(limits, reach.area, reach.land, reachZoom, zoom, x - copy, y, copy)
    ) {
      return { lat: view.lat, lon: view.lon, zoom };
    }
  }
  return { lat: latFromMercatorY(found.y), lon: lngFromMercatorX(found.x), zoom: found.zoom };
}

/**
 * The most, over `rects` at `zoom`, of how far (x, y) is inside the piece of
 * land grown by the leash and cut to the box that keeps the screen in `area`
 * (and, with `center`, the center in CENTER_BOUNDS, as constrainView has it;
 * else as nearestIn has it): its least distance to an edge across or down, in
 * world units, below 0 outside; and `best` where that is more.
 */
function leewayIn(
  limits: ViewLimits,
  area: Box,
  center: boolean,
  rects: Float64Array,
  zoom: number,
  x: number,
  y: number,
  best: number,
): number {
  const scale = TILE_SIZE * 2 ** zoom;
  const halfWidth = limits.width / 2 / scale;
  const halfHeight = limits.height / 2 / scale;
  const { frame } = limits;
  const leashX = Math.max((LEASH * frame.width) / 2 / scale, SLACK);
  const leashY = Math.max((LEASH * frame.height) / 2 / scale, SLACK);
  const shiftX = frame.dx / scale;
  const shiftY = frame.dy / scale;
  const boxX0 = center ? Math.max(area.x0 + halfWidth, CENTER_BOX.x0) : area.x0 + halfWidth;
  const boxX1 = center ? Math.min(area.x1 - halfWidth, CENTER_BOX.x1) : area.x1 - halfWidth;
  const boxY0 = center ? Math.max(area.y0 + halfHeight, CENTER_BOX.y0) : area.y0 + halfHeight;
  const boxY1 = center ? Math.min(area.y1 - halfHeight, CENTER_BOX.y1) : area.y1 - halfHeight;
  let most = best;
  for (let i = 0; i < rects.length; i += 4) {
    const x0 = Math.max((rects[i] ?? 0) - leashX - shiftX, boxX0);
    const x1 = Math.min((rects[i + 2] ?? 0) + leashX - shiftX, boxX1);
    if (x0 > x1) continue;
    const y0 = Math.max((rects[i + 1] ?? 0) - leashY - shiftY, boxY0);
    const y1 = Math.min((rects[i + 3] ?? 0) + leashY - shiftY, boxY1);
    if (y0 > y1) continue;
    const inside = Math.min(x - x0, x1 - x, y - y0, y1 - y);
    if (inside > most) most = inside;
  }
  return most;
}

/**
 * How far inside the limits `view` is, in CSS px at its zoom: the most, over
 * the pieces of land whose leash lets the center be there (constrainView), of
 * its least distance across or down to an edge of the piece. A view no
 * further than that from `view` across and down, at its zoom, is allowed as
 * it is, so a camera's way can be checked a stride at a time (wayAllowed).
 * Below 0 where the limits do not allow `view` as it is (a zoom outside their
 * range among it); -Infinity where it is no view at all. Plain reads of each
 * piece, as constrainView's.
 */
export function leeway(limits: ViewLimits, view: MapView): number {
  if (!Number.isFinite(view.lat) || !Number.isFinite(view.lon) || !Number.isFinite(view.zoom)) {
    return -Infinity;
  }
  const zoom = clamp(view.zoom, limits.minZoom, limits.maxZoom);
  const scale = TILE_SIZE * 2 ** zoom;
  const x = mercatorXFromLng(view.lon);
  const y = mercatorYFromLat(view.lat);
  const { reach } = limits;
  let most = -Infinity;
  if (reach === null) {
    most = leewayIn(limits, limits.area, true, LAND, zoom, x, y, most);
  } else {
    // The reach's land lets the center be there no closer in than its own zoom (constrainReach).
    const nearest = Math.round(x - reach.middle);
    for (let copy = nearest - 1; copy <= nearest + 1; copy++) {
      most = leewayIn(limits, reach.area, false, LAND, zoom, x - copy, y, most);
      if (zoom <= reach.maxZoom) {
        most = leewayIn(limits, reach.area, false, reach.land, zoom, x - copy, y, most);
      }
    }
  }
  // A zoom the limits hold the map from is outside them, however central its center.
  return zoom === view.zoom ? most * scale : Math.min(-1, most * scale);
}

/**
 * Views of a camera's way checked first, evenly, ends included (wayAllowed):
 * most ways that cross open water fail there.
 */
const WAY_CHECKS = 32;
/**
 * A stride along a camera's way (wayAllowed) this short, in CSS px, is taken
 * where the limits leave less room than that: a frame of it held back would be
 * held less than half a pixel, which no one sees, and a way that comes to the
 * limits' edge, as a view held a little off its fit, gets there in a few.
 */
const STRIDE_FLOOR = 0.5;
/** Strides a way is walked in at most (wayAllowed); past that, it counts as held back. */
const STRIDES = 512;
/** A stride's length taken a little longer than its middle and end make it (wayAllowed). */
const STRIDE_SLACK = 1.1;

/** Whether the limits allow `view` as it is, within the round trip through world units. */
function allowedAsIs(limits: ViewLimits, view: MapView): boolean {
  const held = constrainView(limits, view);
  return (
    Math.abs(held.lat - view.lat) <= 1e-9 &&
    Math.abs(held.lon - view.lon) <= 1e-9 &&
    Math.abs(held.zoom - view.zoom) <= 1e-9
  );
}

/**
 * Whether the limits allow every view along a camera's way as it is, so the
 * map holds back none of its frames: `at(t)` is the view a share `t` of the
 * way along, 0 to 1 (MapLibre's easeTo or flyTo worked out: flight.ts
 * easeWay, src/modes/flights/reach.ts flight), each at its zoom held to the
 * limits' range, as the map holds it. Checked at WAY_CHECKS views first, then
 * walked a stride at a time from its start, each stride reaching no further
 * from where it starts, across or down, than that view's leeway, less the
 * most a change of zoom on the way can move the limits' edges (the leash, the
 * frame's offset and half the screen, each a share of the screen); and the
 * end of each allowed in turn. So no frame is held back, between evenly
 * spread checks or in the last few, which MapLibre draws close by the end.
 */
export function wayAllowed(limits: ViewLimits, at: (t: number) => MapView): boolean {
  const held = (t: number): MapView => {
    const view = at(t);
    return { ...view, zoom: clamp(view.zoom, limits.minZoom, limits.maxZoom) };
  };
  for (let i = 0; i <= WAY_CHECKS; i++) {
    if (!allowedAsIs(limits, held(i / WAY_CHECKS))) return false;
  }
  const { width, height, frame } = limits;
  // CSS px the limits' edges move by, at most, for each share the zoom's scale changes by.
  const edges = Math.max(
    (LEASH * frame.width) / 2 + Math.abs(frame.dx) + width / 2,
    (LEASH * frame.height) / 2 + Math.abs(frame.dy) + height / 2,
  );
  let t = 0;
  let view = held(0);
  let stride = 1 / WAY_CHECKS;
  for (let strides = 0; strides < STRIDES; strides++) {
    if (!allowedAsIs(limits, view)) return false;
    if (t >= 1) return true;
    const from = view;
    const start = t;
    const scale = TILE_SIZE * 2 ** from.zoom;
    const room = Math.max(0, leeway(limits, from));
    const x = mercatorXFromLng(from.lon);
    const y = mercatorYFromLat(from.lat);
    // How far a stride from here to `ahead` takes a frame from its start, CSS px at its zoom,
    // with the limits' edges' own move: at its middle and its end, the way being smooth.
    const reach = (ahead: number): number => {
      let most = 0;
      for (const point of [held(start + (ahead - start) / 2), held(ahead)]) {
        let across = Math.abs(mercatorXFromLng(point.lon) - x);
        across = Math.min(across, Math.abs(1 - across));
        const down = Math.abs(mercatorYFromLat(point.lat) - y);
        const zoomed = Math.abs(2 ** (from.zoom - point.zoom) - 1) * edges;
        most = Math.max(most, Math.max(across, down) * scale * STRIDE_SLACK + zoomed);
      }
      return most;
    };
    stride = Math.min(stride * 2, 1 - start);
    while (reach(start + stride) > Math.max(room, STRIDE_FLOOR) && stride > 2 ** -40) stride /= 2;
    t = stride === 1 - start ? 1 : start + stride;
    view = held(t);
  }
  return false;
}

/**
 * Whether a place is on the continental US as the land map has it
 * (us-reach.ts: its islands in, lakes and bays up to two degrees wide
 * closed), or within `slack` degrees of it.
 */
export function nearUs(place: Place, slack = NEARBY_SLACK): boolean {
  const { lat, lon } = place;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  for (const run of US_LAND.runs) {
    for (let i = 0; i + 3 < run.length; i += 4) {
      if (
        lon >= item(run, i) - slack &&
        lon <= item(run, i + 1) + slack &&
        lat >= item(run, i + 2) - slack &&
        lat <= item(run, i + 3) + slack
      ) {
        return true;
      }
    }
  }
  return false;
}

/** The screen at a view, in world units: for tests and for callers placing things on screen. */
export function screenBox(limits: Pick<ViewLimits, 'width' | 'height'>, view: MapView): Box {
  const scale = TILE_SIZE * 2 ** view.zoom;
  const x = mercatorXFromLng(view.lon);
  const y = mercatorYFromLat(view.lat);
  const halfWidth = limits.width / 2 / scale;
  const halfHeight = limits.height / 2 / scale;
  return { x0: x - halfWidth, y0: y - halfHeight, x1: x + halfWidth, y1: y + halfHeight };
}

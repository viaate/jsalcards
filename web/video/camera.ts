/**
 * Where the camera stands: a center and a zoom on the site's own Web Mercator map, in the
 * screen's CSS pixels (a phone's, 360 by 640, drawn three times as fine).
 */
import type { School } from './story.ts';

/** The video, and the phone screen it is drawn as. */
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const SCALE = 3;
export const SCREEN = { width: WIDTH / SCALE, height: HEIGHT / SCALE };

/** MapLibre's tiles are 512 px: the world is 512 * 2^zoom px wide. */
const TILE = 512;

/**
 * No closer than this: from zoom 7 the site's map draws street tiles from another host, which
 * would need a credit on the screen. Out here it is the site's own lines and names alone.
 */
export const CLOSEST = 6.9;
/** The country from side to side of a phone. */
export const FARTHEST = 2;

export interface View {
  readonly lon: number;
  readonly lat: number;
  readonly zoom: number;
}

/** A box on the screen, in CSS pixels from its top left corner. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export function mercator({ lon, lat }: { lon: number; lat: number }): [number, number] {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

function degrees(x: number, y: number): { lon: number; lat: number } {
  return {
    lon: x * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  };
}

/** Where a place is on the screen at `view`, in CSS pixels. */
export function onScreen(view: View, place: { lon: number; lat: number }): [number, number] {
  const size = TILE * 2 ** view.zoom;
  const [x, y] = mercator(place);
  const [cx, cy] = mercator(view);
  return [(x - cx) * size + SCREEN.width / 2, (y - cy) * size + SCREEN.height / 2];
}

/**
 * The view that puts `places` in `box`, as close as CLOSEST lets it. The farthest ones, at most
 * the share `spare` of them, may fall outside it, as on the site's storm cards.
 */
export function fit(places: readonly School[], box: Box, spare = 0.1): View {
  if (places.length === 0) throw new Error('nothing to frame');
  let points = places.map(mercator);
  const leave = Math.floor(points.length * spare);
  if (leave > 0) {
    const middle = (values: number[]): number =>
      values.sort((a, b) => a - b)[values.length >> 1] ?? 0;
    const mx = middle(points.map(([x]) => x));
    const my = middle(points.map(([, y]) => y));
    // Far as the box sees it: a tall box minds a school to the side more than one above.
    const far = ([x, y]: [number, number]): number =>
      Math.max(Math.abs(x - mx) / (box.x1 - box.x0), Math.abs(y - my) / (box.y1 - box.y0));
    points = points.sort((a, b) => far(a) - far(b)).slice(0, points.length - leave);
  }
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const min = (values: number[]): number => values.reduce((a, b) => Math.min(a, b));
  const max = (values: number[]): number => values.reduce((a, b) => Math.max(a, b));
  const [x0, x1, y0, y1] = [min(xs), max(xs), min(ys), max(ys)];
  const size = Math.min(
    (box.x1 - box.x0) / Math.max(1e-9, x1 - x0),
    (box.y1 - box.y0) / Math.max(1e-9, y1 - y0),
  );
  const zoom = Math.min(CLOSEST, Math.max(FARTHEST, Math.log2(size / TILE)));
  const pixels = TILE * 2 ** zoom;
  return {
    ...degrees(
      (x0 + x1) / 2 - ((box.x0 + box.x1) / 2 - SCREEN.width / 2) / pixels,
      (y0 + y1) / 2 - ((box.y0 + box.y1) / 2 - SCREEN.height / 2) / pixels,
    ),
    zoom,
  };
}

/** The view a share `t` of the way from `a` to `b`, zooming evenly with the ground kept steady. */
export function between(a: View, b: View, t: number): View {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const zoom = a.zoom + (b.zoom - a.zoom) * t;
  const [ax, ay] = mercator(a);
  const [bx, by] = mercator(b);
  // The middle moves with the scale, so the camera heads straight for its place.
  const scale = (z: number): number => 2 ** -z;
  const way =
    Math.abs(b.zoom - a.zoom) < 1e-6
      ? t
      : (scale(a.zoom) - scale(zoom)) / (scale(a.zoom) - scale(b.zoom));
  return { ...degrees(ax + (bx - ax) * way, ay + (by - ay) * way), zoom };
}

/** A ground is used up to this many zoom levels out from the one it was drawn at. */
export const RUNG = 0.6;

/** A picture of the map the camera moves over: its middle, and its size in CSS pixels. */
export interface Ground {
  readonly view: View;
  readonly width: number;
  readonly height: number;
}

/** The camera's way, cut into rungs of zoom, and the ground each needs. */
export function rungs(way: readonly View[]): Ground[] {
  const zooms = way.map(({ zoom }) => zoom);
  const high = zooms.reduce((a, b) => Math.max(a, b));
  const low = zooms.reduce((a, b) => Math.min(a, b));
  const grounds: Ground[] = [];
  for (let zoom = high; grounds.length === 0 || zoom > low - 1e-9; zoom -= RUNG) {
    // Everything the camera sees while this ground is under it, the fade to the next one too.
    const seen = way.filter(
      (view) => view.zoom <= zoom + RUNG + 1e-9 && view.zoom >= zoom - RUNG - 1e-9,
    );
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const view of seen) {
      const [x, y] = mercator(view);
      const size = 512 * 2 ** view.zoom;
      x0 = Math.min(x0, x - SCREEN.width / 2 / size);
      x1 = Math.max(x1, x + SCREEN.width / 2 / size);
      y0 = Math.min(y0, y - SCREEN.height / 2 / size);
      y1 = Math.max(y1, y + SCREEN.height / 2 / size);
    }
    const pixels = 512 * 2 ** zoom;
    const y = (y0 + y1) / 2;
    grounds.push({
      view: {
        ...degrees((x0 + x1) / 2, y),
        zoom,
      },
      // A little over, so no edge of it ever shows.
      width: Math.ceil((x1 - x0) * pixels) + 8,
      height: Math.ceil((y1 - y0) * pixels) + 8,
    });
  }
  return grounds;
}

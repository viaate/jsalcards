/**
 * The street tiles the map around a linked school or district is first drawn
 * with (app/opening.ts), asked for as the last of the map's code comes,
 * before the map is made: asked for sooner they would share the line with that
 * code and keep it back, and the map would ask for them only once it has
 * started. They land in the browser's
 * cache, where the map's workers find them (map/basemap/openfreemap.ts), and
 * one that fails is asked for by them as ever. The tiles are the very ones the
 * map asks for there (map/basemap/prefetch.ts flightTiles, which its test
 * holds this to): worked out again here so that nothing of the map's code is
 * needed for them. Only for tiles wholly inside the US: any other waits for
 * the mask, as on the map.
 */

import type { MapView } from '../map/basemap/bounds';
import type { Opening } from './opening';

/** Where OpenFreeMap says what today's tiles are, and the zooms it is read at (openfreemap.ts). */
export const TILE_JSON = 'https://tiles.openfreemap.org/planet';
const TOP_ZOOM = 14;
const FIRST_ZOOM = 7;
/** How far out the place is first shown (map/basemap/flight.ts OPEN_SETTLE_ZOOM). */
const SETTLE_ZOOM = 0.7;
/** A phone's screen takes 4 to 6; a large screen's rest are asked for by the map. */
const MOST = 12;

/** The street tiles that cover a screen of `width` by `height` over `view`, the middle first. */
export function nearTiles(
  view: MapView,
  { width, height }: { readonly width: number; readonly height: number },
): (readonly [z: number, x: number, y: number])[] {
  const z = Math.min(TOP_ZOOM, Math.floor(view.zoom));
  if (z < FIRST_ZOOM) return [];
  const count = 2 ** z;
  const sin = Math.sin((view.lat * Math.PI) / 180);
  const cx = ((view.lon + 180) / 360) * count;
  const cy = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * count;
  // Half the screen, in tiles of 512 px at the view's zoom.
  const tile = 512 * 2 ** (view.zoom - z);
  const [halfX, halfY] = [width / 2 / tile, height / 2 / tile];
  const tiles: { readonly tile: readonly [number, number, number]; readonly away: number }[] = [];
  for (let x = Math.floor(cx - halfX); x <= Math.floor(cx + halfX); x++) {
    for (let y = Math.floor(cy - halfY); y <= Math.floor(cy + halfY); y++) {
      tiles.push({ tile: [z, x, y], away: Math.hypot(x + 0.5 - cx, y + 0.5 - cy) });
    }
  }
  return tiles.sort((a, b) => a.away - b.away).map(({ tile: each }) => each);
}

/** Asks for the tiles the map made at `aim` is first drawn with. */
export async function askNearTiles(
  aim: MapView,
  opening: Pick<Opening, 'take' | 'coded'>,
): Promise<void> {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = still ? aim : { ...aim, zoom: aim.zoom - SETTLE_ZOOM };
  const [{ insideUs }, { tiles }] = await Promise.all([
    // Through the workers' module, which has it: a chunk of its own would be one more for all.
    import('../map/basemap/street-tiles'),
    (opening.take(TILE_JSON) ?? fetch(TILE_JSON)).then(
      (answer) => answer.json() as Promise<{ tiles?: unknown }>,
    ),
    opening.coded,
  ]);
  const template: unknown = Array.isArray(tiles) ? tiles[0] : null;
  if (typeof template !== 'string') return;
  await Promise.all(
    nearTiles(view, { width: innerWidth, height: innerHeight })
      .slice(0, MOST)
      .filter((tile) => insideUs(...tile))
      .map(async ([z, x, y]) => {
        const url = template
          .replace('{z}', String(z))
          .replace('{x}', String(x))
          .replace('{y}', String(y));
        // Read to its end: only a whole answer is kept.
        await (await fetch(url)).arrayBuffer();
      }),
  );
}

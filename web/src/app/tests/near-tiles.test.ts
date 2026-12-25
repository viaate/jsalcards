/** The street tiles asked for as the map's code comes (app/near-tiles.ts). */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openFrom } from '../../map/basemap/flight';
import { flightTiles } from '../../map/basemap/prefetch';
import { TILE_JSON, askNearTiles, nearTiles } from '../near-tiles';

const PHONE = { width: 412, height: 839 };
const INSIDE = { lat: 39.0337, lon: -94.5889, zoom: 15 };
const TILES = 'https://tiles.test/20260101/{z}/{x}/{y}.pbf';
const none = { take: () => undefined, coded: Promise.resolve() };

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The addresses asked for while the tiles for `view` are. */
async function asked(view: typeof INSIDE, answer: unknown = { tiles: [TILES] }): Promise<string[]> {
  const urls: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    return Promise.resolve(new Response(JSON.stringify(answer)));
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('innerWidth', PHONE.width);
  vi.stubGlobal('innerHeight', PHONE.height);
  await askNearTiles(view, none);
  return urls;
}

describe('the near map’s street tiles', () => {
  it('are the ones the map itself asks for there, in the same order', () => {
    for (const zoom of [6, 7.6, 9.4, 12, 13.99, 14.3, 15.2, 16]) {
      for (const [lat, lon] of [
        [39.0337, -94.5889],
        [47.61, -122.33],
        [25.77, -80.19],
        [44.5, -69.1],
      ] as const) {
        for (const size of [PHONE, { width: 1280, height: 720 }]) {
          const view = { lat, lon, zoom };
          expect(nearTiles(view, size)).toEqual(flightTiles(view, size, Math.floor(zoom)));
        }
      }
    }
  });

  it('are asked for where the map first shows the place, a little out from it', async () => {
    const [first, ...tiles] = await asked(INSIDE);
    expect(first).toBe(TILE_JSON);
    const from = openFrom(INSIDE, false);
    expect(tiles).toEqual(
      flightTiles(from, PHONE, 14).map(
        ([z, x, y]) => `https://tiles.test/20260101/${[z, x, y].join('/')}.pbf`,
      ),
    );
  });

  it('are left to the map where they are not wholly inside the US, or not to be had', async () => {
    expect(await asked({ lat: 49.0021, lon: -122.76, zoom: 15 })).toEqual([TILE_JSON]);
    expect(await asked(INSIDE, {})).toEqual([TILE_JSON]);
  });
});

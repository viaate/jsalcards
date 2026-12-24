/** What every video's page is drawn with: its parts, and the site's own map with its schools on it. */
import type { Map as MapLibreMap } from 'maplibre-gl';

import { SCHOOL_DUST_FROM, SCHOOL_DUST_UNTIL } from '../src/map/basemap/dots';
import { loadBasemap } from '../src/map/basemap/load';
import { GLOW_LAYER_ID, mountGlow } from '../src/map/glow-mount';
import { NOTHING_LIT } from '../src/data/closings';
import type { View } from './camera.ts';

/** How long the map may take to come to rest. */
export const REST_MS = 60_000;

export const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`the page has no #${id}`);
  return found;
};

export const frames = (count: number): Promise<void> =>
  new Promise((resolve) => {
    const next = (left: number): void => {
      if (left === 0) resolve();
      else
        requestAnimationFrame(() => {
          next(left - 1);
        });
    };
    next(count);
  });

/** Loads the type the words are set in. */
export async function loadType(): Promise<void> {
  await document.fonts.ready;
  await Promise.all(
    ['400 20px', '600 20px', '700 20px'].flatMap((font) =>
      ['Geist Variable', 'Geist Mono Variable'].map((f) => document.fonts.load(`${font} "${f}"`)),
    ),
  );
}

export interface OpenMap {
  readonly map: MapLibreMap;
  /** Whether the plain schools are on the map, where `zoom` shows them. */
  readonly dotted: (zoom: number) => boolean;
}

/** The site's own map in `container` at `view`, dark, with the plain schools of `dots` on it. */
export async function openMap(
  container: HTMLElement,
  view: View,
  dots: Float64Array,
): Promise<OpenMap> {
  const factory = await loadBasemap();
  const { map, ready } = await factory.create({ container, frame: container, view });
  await ready;
  // The glow, and the open schools' dots with it, goes on a map whose style is whole. On one still
  // taking its style in it waits for an event that has been, and one browser's frames have no dots.
  const styled = performance.now() + REST_MS;
  while (map.isStyleLoaded() !== true) {
    if (performance.now() > styled) throw new Error('the map did not take its style in');
    await frames(1);
  }
  const glow = mountGlow(map);
  glow.light(NOTHING_LIT);
  glow.dust(() =>
    Promise.resolve({
      lngLat: dots,
      kind: new Uint8Array(dots.length / 2),
      ids: [],
      names: [],
    }),
  );
  return {
    map,
    dotted: (zoom) =>
      dots.length === 0 ||
      zoom <= SCHOOL_DUST_FROM ||
      zoom >= SCHOOL_DUST_UNTIL ||
      (glow.specks !== null && map.getLayer(GLOW_LAYER_ID) !== undefined),
  };
}

/**
 * The site's map alive, tilted and turned, down to the streets: each frame waits until every tile
 * of its view is in and drawn, so no frame ever shows a hole. Its names are off (they would jump
 * as the map turns): the picture writes the few it needs itself.
 *
 * From zoom 7 up the map is OpenStreetMap's data through OpenFreeMap's tiles, so CREDIT must stand
 * in the picture for as long as any of it does.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';

import { failedTiles } from '../src/map/basemap/heal';
import { element, openMap } from './ground.ts';
import { SCALE } from './camera.ts';
import type { View } from './camera.ts';

/** The credit the site's own map gives (src/map/basemap/openfreemap.ts), in its words. */
export const CREDIT = 'OpenFreeMap © OpenMapTiles © OpenStreetMap contributors';

/** Where the camera stands and how it leans: degrees from straight down, and from north. */
export interface Lean extends View {
  readonly pitch: number;
  readonly bearing: number;
}

const WAIT_MS = 45_000;
/** No layer has come for this long: the map has them all. It takes them on in steps, in its own time. */
const LAYERS_MS = 1_500;

export interface Street {
  readonly map: MapLibreMap;
  /** Draws the map at `lean` on `g`, over the whole picture. */
  draw(g: CanvasRenderingContext2D, lean: Lean): Promise<void>;
  /** Where a place is in the picture now, in its own pixels (1080 by 1920). */
  at(place: { lon: number; lat: number }): [number, number];
}

export async function openStreet(first: Lean, dots: readonly number[]): Promise<Street> {
  const { map, dotted } = await openMap(element('ground'), first, Float64Array.from(dots));
  map.setTransformConstrain((center, zoom) => ({ center, zoom }));
  map.setMinZoom(0);
  map.setMaxZoom(18);
  map.setMaxPitch(65);
  const rest = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 15));
  /** Hides every name there is; answers whether one had been showing. */
  const hideNames = (): boolean => {
    const showing = map
      .getLayersOrder()
      .filter(
        (id) =>
          map.getLayer(id)?.type === 'symbol' && map.getLayoutProperty(id, 'visibility') !== 'none',
      );
    for (const id of showing) map.setLayoutProperty(id, 'visibility', 'none');
    return showing.length > 0;
  };
  // Every layer first. With one still to come, two browsers would draw one view differently.
  const opened = performance.now();
  let count = -1;
  let since = opened;
  while (performance.now() - since < LAYERS_MS) {
    if (performance.now() - opened > WAIT_MS) throw new Error('the layers did not come to an end');
    const now = map.getLayersOrder().length;
    if (now !== count) [count, since] = [now, performance.now()];
    await rest();
  }
  hideNames();
  return {
    map,
    async draw(g, { lon, lat, zoom, pitch, bearing }) {
      map.jumpTo({ center: [lon, lat], zoom, pitch, bearing });
      const until = performance.now() + WAIT_MS;
      // One frame first: only then does the map know which tiles the view lacks.
      map.redraw();
      while (hideNames() || !map.loaded() || !map.areTilesLoaded() || !dotted(zoom)) {
        if (performance.now() > until) throw new Error('the street map did not come in');
        await rest();
      }
      // The map takes a tile that failed for one that came.
      const sources = Object.keys(map.getStyle().sources);
      if (sources.some((source) => failedTiles(map, source).length > 0)) {
        throw new Error('a part of the street map did not come in');
      }
      map.redraw();
      g.drawImage(map.getCanvas(), 0, 0, g.canvas.width, g.canvas.height);
    },
    at({ lon, lat }) {
      const { x, y } = map.project([lon, lat]);
      return [x * SCALE, y * SCALE];
    },
  };
}

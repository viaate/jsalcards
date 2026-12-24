/**
 * What every video's map is drawn with, in the page: the site's own map at rest, as pictures the
 * camera moves over, and the site's own glow on a map with nothing else on it.
 */
import { loadBasemap } from '../src/map/basemap/load';
import { mountGlow } from '../src/map/glow-mount';
import { NOTHING_LIT } from '../src/data/closings';
import { GlowLayer } from '../src/map/glow';
import { RUNG, SCALE, onScreen } from './camera.ts';
import type { Ground as Wanted, View } from './camera.ts';
import type { LitFrame } from './lit.ts';
import type { School } from './story.ts';

/** Two grounds fade into each other over this much of a rung: a name is double only for a blink. */
const FADE = 0.2;

/** How long the map may take to come to rest. */
const REST_MS = 60_000;
/** Still for this long, the map is at rest: its names are set and stay. */
const STILL_MS = 700;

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

/** The map's ground at rest: a picture of `view`, `width` by `height` CSS pixels around it. */
export interface Ground {
  readonly view: View;
  readonly width: number;
  readonly height: number;
  readonly image: ImageBitmap;
}

/** Draws each ground of `wanted`, with the plain schools of `dots` on it. */
export async function drawGrounds(
  wanted: readonly Wanted[],
  dots: Float64Array,
): Promise<Ground[]> {
  const container = element('ground');
  const first = wanted[0];
  if (first === undefined) throw new Error('the camera goes nowhere');
  container.style.width = `${String(first.width)}px`;
  container.style.height = `${String(first.height)}px`;
  const factory = await loadBasemap();
  const { map, ready } = await factory.create({ container, frame: container, view: first.view });
  await ready;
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
  const drawn: Ground[] = [];
  for (const { view, width, height } of wanted) {
    container.style.width = `${String(width)}px`;
    container.style.height = `${String(height)}px`;
    map.resize();
    // The map hears of its new size by itself, too, a little later.
    await frames(3);
    // The site keeps a visitor's map near the country, afresh at every new size; the camera
    // here goes where it is told.
    map.setTransformConstrain((center, zoom) => ({ center, zoom }));
    map.setMinZoom(0);
    map.jumpTo({ center: [view.lon, view.lat], zoom: view.zoom });
    let still = performance.now();
    const moved = (): void => {
      still = performance.now();
    };
    map.on('render', moved);
    const until = performance.now() + REST_MS;
    while (!map.loaded() || performance.now() - still < STILL_MS) {
      if (performance.now() > until) throw new Error('the map did not come to rest');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    map.off('render', moved);
    const { lng, lat } = map.getCenter();
    const held = Math.hypot(
      ...((a, b) => [a[0] - b[0], a[1] - b[1]] as const)(
        onScreen(view, { lon: lng, lat }),
        onScreen(view, view),
      ),
    );
    if (held > 1 || Math.abs(map.getZoom() - view.zoom) > 0.005) {
      throw new Error(
        `the map did not open where the camera asked: ${String(held)} px off, zoom ` +
          `${String(map.getZoom())} for ${String(view.zoom)}, ${String(width)} by ${String(height)}`,
      );
    }
    // In one task with its drawing, while the canvas still holds it.
    map.redraw();
    drawn.push({ view, width, height, image: await createImageBitmap(map.getCanvas()) });
  }
  map.remove();
  container.remove();
  return drawn;
}

/** The site's own glow under the lights, on a map with nothing else on it. */
export async function glowOf(): Promise<{
  draw(view: View, lit: LitFrame, schools: readonly School[]): HTMLCanvasElement;
}> {
  const { Map: MapLibreMap } = await import('../src/map/basemap/maplibre');
  const map = new MapLibreMap({
    container: element('glow'),
    style: { version: 8, sources: {}, layers: [] },
    attributionControl: false,
    maplibreLogo: false,
    interactive: false,
    fadeDuration: 0,
    maxPitch: 0,
    renderWorldCopies: false,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  map.setTransformConstrain((center, zoom) => ({ center, zoom }));
  await new Promise<void>((resolve) => {
    if (map.isStyleLoaded() === true) resolve();
    else
      map.once('style.load', () => {
        resolve();
      });
  });
  const layer = new GlowLayer({ id: 'glow', reducedMotion: true });
  map.addLayer(layer);
  return {
    draw(view, lit, schools) {
      const lngLat = new Float64Array(lit.size * 2);
      const status = new Uint8Array(lit.size);
      let row = 0;
      for (const [school, light] of lit) {
        const { lon = 0, lat = 0 } = schools[school] ?? {};
        lngLat.set([lon, lat], row * 2);
        status[row++] = light.status;
      }
      layer.setData({ lngLat, status });
      map.jumpTo({ center: [view.lon, view.lat], zoom: view.zoom });
      map.redraw();
      return map.getCanvas();
    },
  };
}

/** Lays the grounds of one ladder under `view`: the farther first, the closer over it. */
export function layGrounds(
  g: CanvasRenderingContext2D,
  grounds: readonly Ground[],
  view: View,
): void {
  for (const ground of [...grounds].reverse()) {
    const out = ground.view.zoom - view.zoom;
    if (out > RUNG + 1e-9 && grounds.length > 1 && ground !== grounds.at(-1)) continue;
    if (out < -RUNG) continue;
    g.globalAlpha =
      ground === grounds.at(-1) ? 1 : Math.min(1, Math.max(0, (RUNG - out) / (RUNG * FADE)));
    const scale = 2 ** -out * SCALE;
    const [x, y] = onScreen(view, ground.view);
    g.drawImage(
      ground.image,
      x * SCALE - (ground.width * scale) / 2,
      y * SCALE - (ground.height * scale) / 2,
      ground.width * scale,
      ground.height * scale,
    );
  }
  g.globalAlpha = 1;
}

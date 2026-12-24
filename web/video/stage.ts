/**
 * The page a video is drawn on, one frame at a time, in headless Chromium (make.ts drives it).
 *
 * The map is the site's own: its code (src/map/basemap), its lines and names, its dust of plain
 * schools and its glow, without the site's page around it. The ground is drawn at rest, larger
 * than the screen, and the camera moves over that picture, so no name jumps or blinks as it
 * goes. The lights go over it as the approved storm cards draw them (lights.ts).
 *
 * window.stage.draw(frame) puts a frame on the page and answers once it is there. A frame is
 * the same whichever were drawn before it, so several browsers can share a video.
 */
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';

import { loadBasemap } from '../src/map/basemap/load';
import { SCHOOL_DUST_FROM } from '../src/map/basemap/dots';
import { GLOW_LAYER_ID, mountGlow } from '../src/map/glow-mount';
import { NOTHING_LIT } from '../src/data/closings';
import { GlowLayer } from '../src/map/glow';
import { HEIGHT, RUNG, SCALE, WIDTH, onScreen, rungs } from './camera.ts';
import type { View } from './camera.ts';
import { count } from './count.ts';
import type { Job } from './design.ts';
import { coreOf, drawLights } from './lights.ts';
import type { Light } from './lights.ts';
import { litOn } from './lit.ts';
import type { LitFrame } from './lit.ts';
import { CLOSED } from './record.ts';
import { FPS } from './story.ts';
import type { School } from './story.ts';

/**
 * A storm card is 1600 pixels wide and a video 1080, and a phone shows both from side to side:
 * its lights are as large on the phone as a card's.
 */
const CARD_ON_PHONE = 1080 / 1600;
/** How strong the glow of the schools outside the place is, so they are not taken for its own. */
const BESIDE = 0.5;
/** Two grounds fade into each other over this much of a rung: a name is double only for a blink. */
const FADE = 0.2;

/** How long the map may take to come to rest. */
const REST_MS = 60_000;
/** Still for this long, the map is at rest: its names are set and stay. */
const STILL_MS = 700;

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`the page has no #${id}`);
  return found;
};

const frames = (count: number): Promise<void> =>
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
interface Ground {
  readonly view: View;
  readonly width: number;
  readonly height: number;
  readonly image: ImageBitmap;
}

async function drawGrounds(way: readonly View[], dots: Float64Array): Promise<Ground[]> {
  const container = element('ground');
  const wanted = rungs(way);
  const first = wanted[0];
  if (first === undefined) throw new Error('the camera goes nowhere');
  container.style.width = `${String(first.width)}px`;
  container.style.height = `${String(first.height)}px`;
  const factory = await loadBasemap();
  const { map, ready } = await factory.create({ container, frame: container, view: first.view });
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
    const dotted = (): boolean =>
      dots.length === 0 ||
      view.zoom <= SCHOOL_DUST_FROM ||
      (glow.specks !== null && map.getLayer(GLOW_LAYER_ID) !== undefined);
    while (!map.loaded() || !dotted() || performance.now() - still < STILL_MS) {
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
async function glowOf(): Promise<{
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

export interface Drawn {
  readonly closed: number;
  readonly late: number;
}

export interface Stage {
  /** Reads the job and draws its ground; answers with how many frames it has. */
  open(job: Job): Promise<number>;
  draw(frame: number): Promise<Drawn>;
}

declare global {
  interface Window {
    stage: Stage;
  }
}

let shown: ((frame: number) => Drawn) | null = null;

window.stage = {
  async open(job) {
    const design = count(job);
    await document.fonts.ready;
    await Promise.all(
      ['400 20px', '600 20px', '700 20px'].flatMap((font) =>
        ['Geist Variable', 'Geist Mono Variable'].map((f) => document.fonts.load(`${font} "${f}"`)),
      ),
    );
    const grounds = await drawGrounds(
      design.beats.map((_, frame) => design.camera(frame)),
      Float64Array.from(job.dots),
    );
    const glow = await glowOf();
    const canvas = element('picture') as HTMLCanvasElement;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    g.imageSmoothingQuality = 'high';
    const core = coreOf(job.story.closed + job.story.late) * CARD_ON_PHONE;
    design.mount(element('words'));
    shown = (frame) => {
      const view = design.camera(frame);
      const beat = design.beats[frame];
      if (beat === undefined) throw new Error(`there is no frame ${String(frame)}`);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = '#000';
      g.fillRect(0, 0, WIDTH, HEIGHT);
      // The farther ground first, then the closer one over it as the camera nears.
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
      const lit = litOn(design, job.story.changes, frame);
      const beside = litOn(design, job.story.around.changes, frame);
      const lights: Light[] = [];
      let closed = 0;
      for (const [school, light] of lit) {
        const place = job.story.schools[school];
        if (place === undefined) continue;
        if (light.status === CLOSED) closed++;
        const [x, y] = onScreen(view, place);
        const age = light.since < 0 ? Infinity : (frame - light.since + 1) / FPS;
        lights.push({ x: x * SCALE, y: y * SCALE, status: light.status, age });
      }
      // The glow is light on black: screened over the ground, as the site's layer lays it.
      g.globalCompositeOperation = 'screen';
      if (beside.size > 0) {
        g.globalAlpha = BESIDE;
        g.drawImage(glow.draw(view, beside, job.story.around.schools), 0, 0, WIDTH, HEIGHT);
        g.globalAlpha = 1;
      }
      g.drawImage(glow.draw(view, lit, job.story.schools), 0, 0, WIDTH, HEIGHT);
      drawLights(g, lights, core);
      const counts = { closed, late: lit.size - closed };
      design.paint({ frame, t: frame / FPS, minute: beat.minute, ...counts });
      return counts;
    };
    return design.beats.length;
  },
  async draw(frame) {
    if (shown === null) throw new Error('the stage is not open');
    const drawn = shown(frame);
    await frames(1);
    return drawn;
  },
};

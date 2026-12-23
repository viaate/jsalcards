/**
 * The post's picture, 1600 x 900: the site's own map off screen, close on the schools, with the
 * layout of the automatic closings card (pipeline/snowlight/social/cards/c) drawn over it.
 */
import type { PictureWords } from '../copy-post';
import { copy } from '../copy';
import { lightSchools } from '../data/closings';
import type { Directory } from '../data/directory';
import { inContiguous, zonesOf } from '../data/map-day';
import type { LiveFiles } from '../app/school';
import type { Basemap } from '../map/basemap';
import { loadBasemap } from '../map/basemap/load';
import type { Glow } from '../map/glow-mount';
import type { Mark } from './story';

export const WIDTH = 1600;
export const HEIGHT = 900;
/** Where the schools go: right of the words, well clear of the logo (picture.py STORM_BOXES). */
const BOX = { x0: 720, y0: 90, x1: 1510, y1: 680 } as const;
const ZOOMS = { low: 5.05, high: 11.5 } as const;
const TILE = 512;
/** From this many schools on, up to a tenth of them, the farthest, do not set the zoom. */
const TRIM_FROM = 40;
const MAP_WAIT_MS = 30_000;

const BLUE = [127, 212, 255] as const;
/** The site's status colors, closed first; a chance's schools glow in the dots' white. */
const COLORS = [BLUE, [255, 196, 107], [183, 156, 255], [107, 255, 176]] as const;
const WHITE = [245, 245, 245] as const;
const rgb = (color: readonly number[], alpha = 1): string =>
  `rgba(${color.join(', ')}, ${String(alpha)})`;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Web Mercator, in pixels at zoom 0. */
export function project(lon: number, lat: number): Point {
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * TILE,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * TILE,
  };
}

function unproject({ x, y }: Point): { lon: number; lat: number } {
  return {
    lon: (x / TILE) * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / TILE))) * 180) / Math.PI,
  };
}

export interface Framing {
  readonly lat: number;
  readonly lon: number;
  readonly zoom: number;
}

/**
 * The view whose schools fill BOX (picture.py story_view, its usual corner), the town with them
 * where it is given.
 */
export function framing(
  marks: readonly Mark[],
  town: { readonly lon: number; readonly lat: number } | null = null,
): Framing {
  let points = marks.map(({ lon, lat }) => project(lon, lat));
  if (points.length >= TRIM_FROM) {
    const middle = (values: number[]): number =>
      values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
    const x = middle(points.map((point) => point.x));
    const y = middle(points.map((point) => point.y));
    const away = (point: Point): number => Math.hypot(point.x - x, point.y - y);
    points = [...points].sort((a, b) => away(a) - away(b)).slice(0, Math.ceil(0.9 * points.length));
  }
  if (town !== null) points = [...points, project(town.lon, town.lat)];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = Math.log2(
    Math.min(
      (BOX.x1 - BOX.x0) / Math.max(x1 - x0, 1e-12),
      (BOX.y1 - BOX.y0) / Math.max(y1 - y0, 1e-12),
    ),
  );
  const zoom = Math.floor(Math.min(Math.max(fit, ZOOMS.low), ZOOMS.high) * 100) / 100;
  const scale = 2 ** zoom;
  const center = unproject({
    x: (x0 + x1) / 2 - ((BOX.x0 + BOX.x1) / 2 - WIDTH / 2) / scale,
    y: (y0 + y1) / 2 - ((BOX.y0 + BOX.y1) / 2 - HEIGHT / 2) / scale,
  });
  return { ...center, zoom };
}

interface Stage {
  readonly basemap: Basemap;
  readonly glow: Glow;
}

let stage: Promise<Stage> | null = null;

/** The site's map, made once, off screen at the picture's size and one pixel a pixel. */
async function makeStage(view: Framing): Promise<Stage> {
  // The map takes the screen's density as it starts: the picture's is 1, whatever the phone's.
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 1 });
  const holder = document.createElement('div');
  holder.className = 'post-stage';
  holder.setAttribute('aria-hidden', 'true');
  holder.inert = true;
  const container = document.createElement('div');
  container.style.cssText = `position:absolute;inset:0;width:${String(WIDTH)}px;height:${String(HEIGHT)}px`;
  holder.append(container);
  document.body.append(holder);
  try {
    const [factory, { mountGlow }] = await Promise.all([
      loadBasemap(),
      import('../map/glow-mount'),
    ]);
    const basemap = await factory.create({ container, frame: container, view });
    return { basemap, glow: mountGlow(basemap.map) };
  } catch (error) {
    holder.remove();
    throw error;
  }
}

const pause = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

/** The map at `view` with today's lights, as a bitmap of its own; null where it cannot draw. */
export async function mapPicture(
  view: Framing,
  directory: Directory,
  live: LiveFiles,
  now: Date,
): Promise<HTMLCanvasElement | null> {
  if (!inContiguous(view.lon, view.lat)) return null;
  try {
    stage ??= makeStage(view);
    const { basemap, glow } = await stage;
    const { map } = basemap;
    map.jumpTo({ center: [view.lon, view.lat], zoom: view.zoom });
    glow.dust(() => Promise.resolve({ ...directory, ...directory.meta }));
    if (live.closings !== null) {
      const zones = live.predictions === null ? null : zonesOf(live.predictions);
      glow.light(lightSchools(live.closings, directory, { now, previous: null, bornMs: 0, zones }));
    }
    const until = performance.now() + MAP_WAIT_MS;
    await Promise.race([basemap.ready, pause(MAP_WAIT_MS)]);
    // Settled twice over: the last tiles and the glow's first frames come after the first.
    for (let calm = 0; calm < 4 && performance.now() < until;) {
      await pause(250);
      calm = map.loaded() && map.areTilesLoaded() && !map.isMoving() ? calm + 1 : 0;
    }
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    await new Promise<void>((done, fail) => {
      const late = setTimeout(() => {
        fail(new Error('post: the map drew no frame'));
      }, 5000);
      // Copied in the frame's own task: the map keeps no frame after it.
      map.once('render', () => {
        clearTimeout(late);
        canvas.getContext('2d')?.drawImage(map.getCanvas(), 0, 0, WIDTH, HEIGHT);
        done();
      });
      map.triggerRepaint();
    });
    return canvas;
  } catch (error) {
    console.warn(error);
    stage = null;
    return null;
  }
}

/** The story's schools over the map's own lights, as the automatic card draws them. */
function drawMarks(g: CanvasRenderingContext2D, marks: readonly Mark[], view: Framing): void {
  const scale = 2 ** view.zoom;
  const center = project(view.lon, view.lat);
  const core = Math.min(11, Math.max(4.5, 17 - 2 * Math.log2(Math.max(marks.length, 1))));
  const spots = marks.map(({ lon, lat, status }) => {
    const at = project(lon, lat);
    return {
      x: (at.x - center.x) * scale + WIDTH / 2,
      y: (at.y - center.y) * scale + HEIGHT / 2,
      color: status === null ? WHITE : COLORS[status],
      soft: status === null ? 0.6 : 1,
    };
  });
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const { x, y, color, soft } of spots) {
    const reach = core * 4.6;
    const halo = g.createRadialGradient(x, y, 0, x, y, reach);
    halo.addColorStop(0, rgb(color, 0.5 * soft));
    halo.addColorStop(0.3, rgb(color, 0.2 * soft));
    halo.addColorStop(1, rgb(color, 0));
    g.fillStyle = halo;
    g.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);
  }
  g.globalCompositeOperation = 'source-over';
  for (const { x, y, color } of spots) {
    const dot = g.createRadialGradient(x, y, 0, x, y, core);
    dot.addColorStop(0, '#fff');
    dot.addColorStop(0.35, rgb(color.map((channel) => Math.round((channel + 510) / 3))));
    dot.addColorStop(0.7, rgb(color));
    dot.addColorStop(1, rgb(color, 0));
    g.fillStyle = dot;
    g.fillRect(x - core, y - core, 2 * core, 2 * core);
  }
  g.restore();
}

/** A soft dark ellipse filling a box, under the words. */
function shade(
  g: CanvasRenderingContext2D,
  box: { x0: number; y0: number; x1: number; y1: number },
  alpha: number,
  solid: number,
): void {
  g.save();
  g.translate((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
  g.scale((box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2);
  const dark = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  dark.addColorStop(0, `rgba(0, 0, 0, ${String(alpha)})`);
  dark.addColorStop(solid, `rgba(0, 0, 0, ${String(alpha)})`);
  dark.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = dark;
  g.beginPath();
  g.arc(0, 0, 1, 0, 2 * Math.PI);
  g.fill();
  g.restore();
}

interface Line {
  readonly text: string;
  readonly x: number;
  readonly baseline: number;
  readonly size: number;
  readonly weight: number;
  readonly color: string;
  readonly spacing: number;
}

const fontOf = (weight: number, size: number): string =>
  `${String(weight)} ${String(size)}px 'Geist Variable', system-ui, sans-serif`;

function setType(g: CanvasRenderingContext2D, weight: number, size: number, spacing: number): void {
  g.font = fontOf(weight, size);
  if ('letterSpacing' in g) g.letterSpacing = `${String(size * spacing)}px`;
}

function widthOf(
  g: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  spacing: number,
): number {
  setType(g, weight, size, spacing);
  return g.measureText(text).width;
}

function write(g: CanvasRenderingContext2D, line: Line): void {
  setType(g, line.weight, line.size, line.spacing);
  g.fillStyle = line.color;
  // The card's halo: black, tight, so no map label shows through a word.
  g.save();
  g.shadowColor = '#000';
  for (const blur of [6, 12, 16, 24]) {
    g.shadowBlur = blur;
    g.fillText(line.text, line.x, line.baseline);
  }
  g.restore();
  g.fillText(line.text, line.x, line.baseline);
}

const SAFE = 64;
const LEFT_WIDTH = 640;

/** The largest size, down from `size`, at which a line fits the words' column. */
function fitSize(
  g: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  spacing: number,
  width = LEFT_WIDTH,
): number {
  const wide = widthOf(g, text, weight, size, spacing);
  return wide <= width ? size : Math.floor((size * width) / wide);
}

function drawWords(g: CanvasRenderingContext2D, words: PictureWords): void {
  const color = words.status === null ? BLUE : COLORS[words.status];
  const lines: Line[] = [];
  const add = (
    text: string,
    baseline: number,
    size: number,
    weight: number,
    paint: string,
    spacing: number,
    x = SAFE,
  ): void => {
    lines.push({ text, x, baseline, size, weight, color: paint, spacing });
  };
  add(words.place, 124, fitSize(g, words.place, 600, 58, -0.025), 600, '#f5f5f5', -0.025);
  const size = fitSize(g, words.number, 700, 176, -0.05);
  const number = widthOf(g, words.number, 700, size, -0.05);
  add(words.number, 299, size, 700, rgb(color), -0.05, SAFE + 4);
  const beside = Math.max(...words.words.map((line) => widthOf(g, line, 600, 60, -0.025)));
  let y: number;
  if (number + 28 + beside <= LEFT_WIDTH + 40) {
    const x = SAFE + number + 28;
    add(words.words[0], 229, 60, 600, '#f5f5f5', -0.025, x);
    add(words.words[1], 291, 60, 600, '#f5f5f5', -0.025, x);
    y = 370;
  } else {
    add(words.words.join(' '), 376, 60, 600, '#f5f5f5', -0.025);
    y = 446;
  }
  if (words.of !== null) {
    add(words.of, y, fitSize(g, words.of, 500, 40, -0.01), 500, '#f5f5f5', -0.01);
    y += 63;
  }
  words.when.forEach((line, at) => {
    add(line, y, 42, 500, at === 0 ? '#cfcfcf' : '#a3a3a3', -0.005);
    y += 54;
  });
  const bottom = y - 40;
  shade(g, { x0: -260, y0: -110, x1: SAFE + LEFT_WIDTH + 100, y1: bottom + 120 }, 0.9, 0.62);
  for (const line of lines) write(g, line);
}

/** The logo's light, as the site's own mark (cards/c/card.html #bloom). */
const BLOOM: readonly (readonly [number, string, number])[] = [
  [0, '244, 251, 255', 0.996],
  [0.08, '229, 246, 255', 0.987],
  [0.15, '179, 230, 255', 0.929],
  [0.22, '138, 216, 255', 0.812],
  [0.31, '127, 212, 255', 0.65],
  [0.44, '127, 212, 255', 0.408],
  [0.6, '127, 212, 255', 0.209],
  [0.8, '127, 212, 255', 0.095],
  [1, '127, 212, 255', 0],
];

function drawBrand(g: CanvasRenderingContext2D): void {
  const wide = widthOf(g, copy.appName, 600, 56, -0.025);
  const x = WIDTH - SAFE - wide;
  const at = { x: x - 4 - 44, y: HEIGHT - SAFE - 44 };
  const bloom = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, 44);
  for (const [stop, color, alpha] of BLOOM) {
    bloom.addColorStop(stop, `rgba(${color}, ${String(alpha)})`);
  }
  g.fillStyle = bloom;
  g.fillRect(at.x - 44, at.y - 44, 88, 88);
  write(g, {
    text: copy.appName,
    x,
    baseline: 812,
    size: 56,
    weight: 600,
    color: '#f5f5f5',
    spacing: -0.025,
  });
}

/** The whole picture as a PNG; a plain dark card with the same words where there is no map. */
export async function drawPicture(
  map: HTMLCanvasElement | null,
  view: Framing,
  marks: readonly Mark[],
  words: PictureWords,
): Promise<Blob> {
  await Promise.all([500, 600, 700].map((weight) => document.fonts.load(fontOf(weight, 60)))).catch(
    () => undefined,
  );
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('post: no canvas');
  g.fillStyle = '#000';
  g.fillRect(0, 0, WIDTH, HEIGHT);
  if (map !== null) {
    g.drawImage(map, 0, 0);
    // The logo's shade first, so it dims none of the story's schools.
    shade(g, { x0: 1130, y0: 684, x1: WIDTH + 20, y1: 900 }, 0.92, 0.55);
    drawMarks(g, marks, view);
  }
  drawWords(g, words);
  drawBrand(g);
  return new Promise((done, fail) => {
    canvas.toBlob((blob) => {
      if (blob === null) fail(new Error('post: no picture'));
      else done(blob);
    }, 'image/png');
  });
}

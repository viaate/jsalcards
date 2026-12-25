/**
 * The picture of the line every "In this town" video ends on: "It tells you the chance at your school
 * the night before." The country goes dim behind it, and a school in the snow at night stands there
 * with the app's ring around it on the ground. The ring fills to 82% when she says "the chance", the
 * sign says whose school it is when she says "at your school", and the moon comes out with "the night
 * before". In the last moment all of it goes back into the country, and the story's own end leads
 * over to its first frame. What a story has standing at our name makes room for all of it (`stands`).
 *
 * It is nobody's school, and its chance is an example. The chance has the app's teal; blue would say
 * that it closed.
 */
import type { NightJob } from '../spoken-job.ts';
import { clamp, smooth } from './look.ts';
import type { Point } from './play.ts';
import { mix, sightOf } from './town-ground.ts';
import type { Sight } from './town-ground.ts';
import { edged, type } from './town-type.ts';

type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type RGB = readonly [number, number, number];
type V3 = readonly [x: number, y: number, up: number];

const W = 1080;
const H = 1920;
/** The chance on the picture. The app's own look for a high one (Shadows.swift, share-card.ts). */
const CHANCE = 82;
const TEAL: RGB = [95, 227, 204];
const LAMP: RGB = [255, 214, 160];
const MOON = '#ffeccb';
/** The part of the ring that is not filled. */
const TRACK = 'rgb(66 69 72)';

/** Where the middle of the captions stands while she says it, from 0 at the top to 1. */
export const NIGHT_CAPTIONS = 0.383;
/** The middle of the ring, in picture pixels, and its radius, in meters. */
const MIDDLE = { x: 540, y: 1078 };
const RING = 34;
/** Seconds before the video's end in which it goes, and how long that takes. */
const GOES = 0.46;
const GOING = 0.3;
const gone = (left: number): number => smooth((GOES - left) / GOING);
/** Where the snow is gone, in picture pixels: a white speck beside the number would read as a part of it. */
const LANDS = 1318;
/** How much larger than at first the sign is. */
const SIGN = 1.15;
/** They were finished with a smaller sign and flakes before it and the number. Made again, they stay the same. */
const FIRST_ONES: ReadonlySet<string> = new Set([
  'bobcat-housecat-scranton-pa-2021',
  'sunshine-bellingham-wa-2013',
]);

const rgb = ([r, g, b]: RGB, a = 1): string =>
  `rgb(${String(r)} ${String(g)} ${String(b)} / ${a.toFixed(3)})`;
/** From 0 to 1 and a little over it on the way: something that lands. */
const lands = (t: number): number => {
  const left = 1 - clamp(t);
  return 1 - left ** 3 + 0.9 * left ** 2 * clamp(t);
};

/** A light in the air. */
function gleam(g: G, x: number, y: number, r: number, color: RGB, much: number): void {
  if (much <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, rgb(color, much));
  light.addColorStop(0.35, rgb(color, much * 0.34));
  light.addColorStop(0.7, rgb(color, much * 0.07));
  light.addColorStop(1, rgb(color, 0));
  g.fillStyle = light;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

/** A side of something: its corners in the room, drawn only when it faces us. */
function side(g: G, sight: Sight, corners: readonly V3[], fill: string, line = 0): boolean {
  const seen = corners.map(([x, y, up]) => sight.see([x, y], up));
  const turned = seen.reduce((sum, [x, y], i) => {
    const [nx, ny] = seen[(i + 1) % seen.length] ?? [x, y];
    return sum + x * ny - nx * y;
  }, 0);
  if (turned <= 0) return false;
  g.beginPath();
  seen.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (line > 0) {
    g.lineWidth = line;
    g.strokeStyle = 'rgb(255 226 180 / 0.95)';
    g.stroke();
  }
  return true;
}

const WALL = { front: 'rgb(92 62 42)', side: 'rgb(58 40 30)' };
const SNOW = { flat: 'rgb(212 214 216)', bright: 'rgb(232 233 234)', dark: 'rgb(166 169 174)' };
const LINE = 3.2;

/** A row of windows on a wall that faces us; `lit` says how much light is in each. */
function windows(
  g: G,
  sight: Sight,
  { from, to, y, low, high, count }: { from: number; to: number; y: number; low: number; high: number; count: number }, // prettier-ignore
  lit: (i: number) => number,
): void {
  const wide = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const [a, b] = [from + wide * (i + 0.22), from + wide * (i + 0.78)];
    const light = clamp(lit(i));
    const fill = `rgb(${mix(46, 255, light).toFixed(0)} ${mix(38, 226, light).toFixed(0)} ${mix(36, 160, light).toFixed(0)})`;
    side(g, sight, [[a, y, high], [b, y, high], [b, y, low], [a, y, low]], fill); // prettier-ignore
  }
}

/** The school, in meters around its middle: two wings, a gable with a clock, a door, snow on it. */
function drawSchool(g: G, sight: Sight, lit: (window: number) => number): void {
  const wing = (from: number, to: number, first: number): void => {
    const [back, front, high] = [-7, 6, 9];
    side(g, sight, [[from, back, high], [from, front, high], [from, front, 0], [from, back, 0]], WALL.side, LINE); // prettier-ignore
    side(g, sight, [[to, front, high], [to, back, high], [to, back, 0], [to, front, 0]], WALL.side, LINE); // prettier-ignore
    if (
      side(
        g,
        sight,
        [
          [from, front, high],
          [to, front, high],
          [to, front, 0],
          [from, front, 0],
        ],
        WALL.front,
        LINE,
      )
    ) {
      // prettier-ignore
      const row = { from, to, y: front, count: 4 };
      windows(g, sight, { ...row, low: 1.4, high: 3.7 }, (i) => lit(first + i));
      windows(g, sight, { ...row, low: 5.5, high: 7.8 }, (i) => lit(first + 4 + i));
    }
    side(g, sight, [[from, back, high], [to, back, high], [to, front, high], [from, front, high]], SNOW.flat, LINE); // prettier-ignore
  };
  wing(-26, -7, 0);
  wing(7, 26, 8);
  const [half, back, front, eaves, top] = [8, -8, 10, 10.5, 16.5];
  const [over, out] = [half + 0.8, front + 0.6];
  side(g, sight, [[-half, back, eaves], [-half, front, eaves], [-half, front, 0], [-half, back, 0]], WALL.side, LINE); // prettier-ignore
  side(g, sight, [[half, front, eaves], [half, back, eaves], [half, back, 0], [half, front, 0]], WALL.side, LINE); // prettier-ignore
  side(g, sight, [[-over, back, eaves], [0, back, top], [0, out, top], [-over, out, eaves]], SNOW.bright, LINE); // prettier-ignore
  side(g, sight, [[0, back, top], [over, back, eaves], [over, out, eaves], [0, out, top]], SNOW.dark, LINE); // prettier-ignore
  side(g, sight, [[-half, front, eaves], [0, front, top - 0.6], [half, front, eaves], [half, front, 0], [-half, front, 0]], WALL.front, LINE); // prettier-ignore
  windows(g, sight, { from: -half, to: half, y: front, low: 6, high: 9, count: 3 }, (i) =>
    lit(16 + i),
  );
  const door = lit(19);
  const glass = `rgb(${mix(120, 255, door).toFixed(0)} ${mix(96, 232, door).toFixed(0)} ${mix(66, 184, door).toFixed(0)})`;
  side(g, sight, [[-2.3, front, 4.2], [2.3, front, 4.2], [2.3, front, 0], [-2.3, front, 0]], glass, LINE); // prettier-ignore
  // The clock in the gable: a quarter past eight in the evening.
  const [x, y] = sight.see([0, front], 11.9);
  const wide = Math.abs(sight.see([1.7, front], 11.9)[0] - x);
  const high = Math.abs(sight.see([0, front], 13.6)[1] - y);
  g.beginPath();
  g.ellipse(x, y, wide, high, 0, 0, 7);
  g.fillStyle = MOON;
  g.fill();
  g.beginPath();
  for (const [hour, long] of [
    [8.25, 0.5],
    [3, 0.74],
  ] as const) {
    // prettier-ignore
    const a = (hour / 12) * Math.PI * 2;
    g.moveTo(x, y);
    g.lineTo(x + Math.sin(a) * wide * long, y - Math.cos(a) * high * long);
  }
  g.strokeStyle = '#3a281e';
  g.lineWidth = 3;
  g.stroke();
}

/** A pine with snow on its top. */
function drawPine(g: G, sight: Sight, [x, y]: Point, tall: number): void {
  for (const [low, high, reach] of [
    [0.1, 0.55, 0.3],
    [0.36, 0.78, 0.24],
    [0.6, 1, 0.17],
  ] as const) {
    // prettier-ignore
    const [tx, ty] = sight.see([x, y], high * tall);
    const [bx, by] = sight.see([x, y], low * tall);
    const wide = Math.abs(sight.see([x + reach * tall, y], low * tall)[0] - bx);
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(bx + wide, by);
    g.quadraticCurveTo(bx, by + wide * 0.35, bx - wide, by);
    g.closePath();
    const fill = g.createLinearGradient(0, ty, 0, by);
    fill.addColorStop(0, 'rgb(206 212 210)');
    fill.addColorStop(0.45, 'rgb(74 84 80)');
    fill.addColorStop(1, 'rgb(26 32 32)');
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = 'rgb(226 224 214 / 0.8)';
    g.lineWidth = 2.4;
    g.stroke();
  }
}

/** The sign on the lawn, like the town's own at the start: `up` from 0 to 1 and a little over. */
function drawSign(g: G, sight: Sight, at: Point, up: number): void {
  if (up <= 0) return;
  const [x, y] = sight.see(at);
  g.save();
  g.translate(x, y);
  g.scale(up, up);
  g.textAlign = 'center';
  const size = 44;
  type(g as CanvasRenderingContext2D, size, 800, -0.03);
  const text = 'Your school';
  const [wide, high, foot] = [g.measureText(text).width + 44, 76, 40];
  gleam(g, 0, -foot - high / 2, wide * 0.95, LAMP, 0.3);
  g.fillStyle = rgb(LAMP);
  for (const post of [-1, 1]) g.fillRect(post * wide * 0.32 - 3.5, -foot - 4, 7, foot + 4);
  g.beginPath();
  g.roundRect(-wide / 2, -foot - high, wide, high, 18);
  g.fillStyle = '#17110c';
  g.fill();
  g.strokeStyle = rgb(LAMP);
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#ffe9c8';
  g.fillText(text, 0, -foot - high / 2 + size * 0.35);
  g.restore();
}

/** A young moon, its open side to the right. */
function drawMoon(
  g: G,
  shape: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  much: number,
): void {
  // prettier-ignore
  if (much <= 0) return;
  gleam(g, x, y, r * 5.4, [255, 232, 188], 0.36 * much);
  const half = shape.canvas.width / 2;
  shape.globalCompositeOperation = 'source-over';
  shape.clearRect(0, 0, half * 2, half * 2);
  shape.fillStyle = MOON;
  shape.beginPath();
  shape.arc(half, half, r, 0, 7);
  shape.fill();
  shape.globalCompositeOperation = 'destination-out';
  shape.beginPath();
  shape.arc(half + r * 0.46, half - r * 0.3, r * 0.86, 0, 7);
  shape.fill();
  g.save();
  g.globalAlpha *= clamp(much);
  g.drawImage(shape.canvas, x - half, y - half);
  g.restore();
}

/** Flakes between `top` and `foot`, each at its own pace. None is seen below `lands`. */
function drawFlakes(g: G, t: number, top: number, foot: number, lands?: number): void {
  g.save();
  g.fillStyle = '#f1f5f7';
  const all = g.globalAlpha;
  for (let i = 0; i < 96; i++) {
    const [a, b, c] = [(i * 0.7548777) % 1, (i * 0.5698403) % 1, (i * 0.618034) % 1];
    const down = (b + t * (0.1 + 0.12 * c)) % 1;
    g.globalAlpha = all * (0.25 + 0.6 * c) * smooth(down / 0.12) * smooth((1 - down) / 0.1);
    if (lands !== undefined) g.globalAlpha *= smooth((lands - mix(top, foot, down)) / 70);
    g.beginPath();
    g.arc(mix(60, 1020, a) + 22 * Math.sin(t * (0.7 + c) + i), mix(top, foot, down), 2 + 4.4 * c * c, 0, 7); // prettier-ignore
    g.fill();
  }
  g.restore();
}

export interface NightLook {
  /** Over the country and under our name, at `t`, with `left` seconds to the video's end. */
  readonly draw: (g: CanvasRenderingContext2D, t: number, left: number) => void;
  /** How much of the two small lines under our name stands. */
  readonly small: (t: number) => number;
  /** How far this picture has the place, 0 to 1: what is the story's own is not seen then. */
  readonly stands: (t: number, left: number) => number;
  /** How far the address has grown: at the very end it has its size of the first frame again. */
  readonly address: (t: number, left: number) => number;
}

export function openNight(job: NightJob, story: string): NightLook {
  const first = FIRST_ONES.has(story);
  const sheet = (wide: number, high: number): OffscreenCanvasRenderingContext2D => {
    const g = new OffscreenCanvas(wide, high).getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    return g;
  };
  const [ink, moon] = [sheet(W, H), sheet(200, 200)];

  /** The chance in one block: the number, and its words in three rows as high as it is. */
  const drawChance = (g: G, number: number, words: number, last: number): void => {
    const pen = g as CanvasRenderingContext2D;
    const [size, small, gap, foot] = [218, 57.4, 24, 1486];
    g.save();
    g.textAlign = 'left';
    type(pen, small, 700, -0.025);
    const beside = Math.max(...['chance of', 'no school', 'tomorrow'].map((row) => g.measureText(row).width)); // prettier-ignore
    type(pen, size, 800, -0.055);
    const text = `${String(CHANCE)}%`;
    const wide = g.measureText(text).width;
    const left = (W - wide - gap - beside) / 2;
    if (number > 0) {
      g.save();
      g.translate(left + wide / 2, foot - size * 0.36);
      g.scale(number, number);
      gleam(g, 0, 0, 420, TEAL, 0.12);
      edged(pen, text, -wide / 2, size * 0.36, size, rgb(TEAL));
      g.restore();
    }
    type(pen, small, 700, -0.025);
    ['chance of', 'no school', 'tomorrow'].forEach((row, i) => {
      const there = i === 2 ? last : words;
      if (there <= 0) return;
      g.save();
      g.globalAlpha *= clamp(there);
      edged(pen, row, left + wide + gap + 26 * (1 - clamp(there)), foot - (2 - i) * small, small, '#fff'); // prettier-ignore
      g.restore();
    });
    g.restore();
  };

  const small = (t: number): number => 1 - smooth((t - job.from + 1 / 30) / 0.1);
  return {
    small,
    stands: (t, left) => (1 - small(t)) * (1 - gone(left)),
    address: (t, left) => smooth((t - job.before) / 0.3) * (1 - gone(left)),
    draw: (g, t, left) => {
      const since = t - job.from;
      if (since < -1e-6) return;
      const goes = gone(left);
      // The country stays, far behind it.
      g.fillStyle = `rgb(0 0 0 / ${(0.84 * smooth((since + 0.04) / 0.2) * (1 - goes)).toFixed(3)})`;
      g.fillRect(0, 0, W, H);
      if (goes >= 1) return;

      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.globalCompositeOperation = 'source-over';
      ink.globalAlpha = 1;
      ink.clearRect(0, 0, W, H);
      ink.lineJoin = 'round';
      const scale = 3.6;
      const sight = sightOf({
        on: [0, 0],
        x: MIDDLE.x / 3,
        y: MIDDLE.y / 3,
        size: scale,
        scale,
        pitch: 62,
        // It turns slowly, and never stands still.
        bearing: -15 + 1.6 * since,
      });
      const [c, n] = [Math.cos(sight.bearing), Math.sin(sight.bearing)];
      /** A place of the ring: 0 is its far end, however the camera has turned, and it goes round as a clock does. */
      const round = (share: number): readonly [number, number] => {
        const a = share * Math.PI * 2;
        const [x, y] = [RING * Math.sin(a), -RING * Math.cos(a)];
        const [px, py] = sight.see([x * c - y * n, x * n + y * c]);
        return [px, py];
      };
      const arc = (from: number, to: number): void => {
        const steps = Math.max(2, Math.ceil((to - from) * 140));
        ink.beginPath();
        for (let i = 0; i <= steps; i++) ink.lineTo(...round(mix(from, to, i / steps)));
      };
      const flat = Math.cos((62 * Math.PI) / 180);
      const filled = (CHANCE / 100) * smooth((t - job.chance + 0.04) / 0.42);
      const awake = smooth((t - job.school + 0.06) / 0.25);
      const evening = smooth((t - job.before + 0.06) / 0.3);

      // The ring's light on the snow around it.
      ink.save();
      ink.translate(MIDDLE.x, MIDDLE.y + 14);
      ink.scale(1, flat);
      const air = ink.createRadialGradient(0, 0, 280, 0, 0, 600);
      const beat = 0.24 + 0.05 * Math.sin(since * 4.2);
      air.addColorStop(0, rgb(TEAL, (beat * filled * 100) / CHANCE));
      air.addColorStop(0.45, rgb(TEAL, (0.3 * beat * filled * 100) / CHANCE));
      air.addColorStop(1, rgb(TEAL, 0));
      ink.fillStyle = air;
      ink.fillRect(-W, -W, W * 2, W * 2);
      ink.restore();
      // The snow in it, lit from the door.
      ink.save();
      arc(0, 1);
      ink.closePath();
      ink.clip();
      ink.translate(MIDDLE.x, MIDDLE.y + 44);
      ink.scale(1, flat);
      const lawn = ink.createRadialGradient(0, 0, 0, 0, 0, 440);
      const lamp = 0.45 + 0.55 * awake;
      lawn.addColorStop(0, `rgb(${mix(96, 250, lamp).toFixed(0)} ${mix(94, 226, lamp).toFixed(0)} ${mix(94, 184, lamp).toFixed(0)})`); // prettier-ignore
      lawn.addColorStop(0.35, `rgb(${mix(84, 176, lamp).toFixed(0)} ${mix(86, 160, lamp).toFixed(0)} ${mix(90, 140, lamp).toFixed(0)})`); // prettier-ignore
      lawn.addColorStop(1, 'rgb(70 74 80)');
      ink.fillStyle = lawn;
      ink.fillRect(-W, -W, W * 2, W * 2);
      ink.restore();

      ink.lineCap = 'round';
      arc(0, 1);
      ink.strokeStyle = TRACK;
      ink.lineWidth = 28;
      ink.stroke();
      if (filled > 0) {
        for (const [wide, much] of [
          [88, 0.09],
          [56, 0.15],
          [28, 1],
        ] as const) {
          arc(0, filled);
          ink.lineWidth = wide;
          ink.strokeStyle = rgb(TEAL, much);
          ink.stroke();
        }
      }

      drawMoon(ink, moon, 862, mix(930, 896, evening), 50, 0.25 + 0.75 * evening);
      drawPine(ink, sight, [-26, -13], 12);
      drawPine(ink, sight, [26.5, -11], 11);
      // One window has light all evening; the others follow when she says whose school it is.
      drawSchool(
        ink,
        sight,
        (i) =>
        i === 5 || i === 19 ? 1 : [1, 9, 14, 17].includes(i) ? smooth((t - job.school - 0.04 * (i % 7)) / 0.12) : 0, // prettier-ignore
      );
      drawPine(ink, sight, [21, 14], 9);
      const up = lands((t - job.school + 0.04) / 0.26);
      if (first) {
        drawSign(ink, sight, [-16.5, 18], up);
        drawFlakes(ink, since + 3, 810, 1420);
      } else {
        drawFlakes(ink, since + 3, 810, 1420, LANDS);
        drawSign(ink, sight, [-16.5, 18], up * SIGN);
      }
      drawChance(
        ink,
        t < job.chance ? 0 : lands((t - job.chance + 1 / 30) / 0.24),
        smooth((t - job.chance - 0.1) / 0.16),
        smooth((t - job.before) / 0.16),
      );

      // It lands on the beat; at the end it goes back to where the country is.
      const size = mix(0.86, 1, lands((since + 1 / 30) / 0.3)) * mix(1, 0.4, goes);
      g.save();
      g.globalAlpha = smooth((since + 1 / 30) / 0.1) * (1 - goes);
      g.translate(MIDDLE.x, mix(MIDDLE.y, 1290, goes));
      g.scale(size, size);
      g.drawImage(ink.canvas, -MIDDLE.x, -MIDDLE.y);
      g.restore();
    },
  };
}

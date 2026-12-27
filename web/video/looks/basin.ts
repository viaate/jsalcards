/**
 * A steel sink with its tap running, and the water that comes out of it: the basin that fills, the
 * curtain over its rim, a drop, a stream and a pool. All of it stands on a stage in meters, so the
 * same sink lies on a school's roof, stands in a lab or drips close before us.
 *
 * Water here is pale and a little green, never blue: blue is a school that closed.
 */
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { chance, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import { band } from './strokes.ts';

export const WATER: Ink = [230, 243, 231];
const STEEL: Ink = [232, 234, 230];

/** The sink's own measures, in halves of its width: how high, how deep to the back and to the front. */
const SINK = { high: 0.66, floor: 0.16, back: -0.84, front: 0.66, lip: 0.11 } as const;
/** Where the tap stands, and where its water comes out. */
const FOOT = { r: -0.44, d: -0.75 } as const;
export const SPOUT = { r: 0.12, d: -0.06, u: SINK.high + 0.52 } as const;

const between = (a: V2, b: V2, t: number): V2 => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

/** One closed line around a sink: `a` half its width, from `back` to `front`, its corners round by `r`. */
function around(a: number, back: number, front: number, r: number, steps = 7): V2[] {
  const out: V2[] = [];
  const corners = [
    [a - r, front - r, 0],
    [-a + r, front - r, 1],
    [-a + r, back + r, 2],
    [a - r, back + r, 3],
  ] as const;
  for (const [x, y, quarter] of corners) {
    for (let i = 0; i <= steps; i++) {
      const w = (quarter + i / steps) * (Math.PI / 2);
      out.push([x + r * Math.cos(w), y + r * Math.sin(w)]);
    }
  }
  return out;
}

export interface Sink {
  /** Its middle on the stage, how high its foot is, and half its width, all in the stage's meters. */
  readonly x: number;
  readonly y: number;
  readonly up?: number;
  readonly size: number;
  /** How far it is turned, in radians. */
  readonly turn?: number;
  readonly t: number;
  /** How full it is: 0 empty, 1 to the rim, and a little more bulges over it. */
  readonly level: number;
  /** How far the tap is open: 0 is off. */
  readonly run: number;
  /** How far the water over the rim has come down, 0 to 1, and how far down that is below its foot. */
  readonly over?: number;
  readonly under?: number;
  /** Seen from so low that the basin hides the foot of its tap: the tap is drawn first, behind it. */
  readonly low?: boolean;
  readonly light?: number;
}

/** A place of the sink in the picture: its right, towards us and up, in halves of its width. */
export type OnSink = (r: number, d: number, u: number) => V2;
export function onSink(
  on: Stage,
  { x, y, up = 0, size, turn = 0 }: Omit<Sink, 't' | 'level' | 'run'>,
): OnSink {
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  return (r, d, u) => on.p(x + (r * c - d * n) * size, y + (r * n + d * c) * size, up + u * size);
}

/** A thick bright pipe through `points`: dark steel with one light along it and a line around it. */
export function pipe(g: Pen, points: readonly V2[], fat: number, line: number, light = 1): void {
  const all = points.length > 2 ? soft(points, false, 8) : points;
  g.strokeStyle = rgb(STEEL, light);
  draft(g, all, fat + line * 2);
  g.strokeStyle = rgb([70, 74, 74]);
  draft(g, all, fat);
  g.strokeStyle = rgb([150, 154, 152], light);
  draft(g, all.map(([x, y]): V2 => [x - fat * 0.14, y - fat * 0.1]), fat * 0.42); // prettier-ignore
  g.strokeStyle = rgb([250, 252, 248], light);
  draft(g, all.map(([x, y]): V2 => [x - fat * 0.2, y - fat * 0.14]), Math.max(1, fat * 0.12)); // prettier-ignore
}

/**
 * A sheet of water from the points `tops` down to `bottoms`, `fell` of the way: smooth, with light
 * running down in it, and an edge that comes down in fingers.
 */
export function curtain(
  g: Pen,
  tops: readonly V2[],
  bottoms: readonly V2[],
  { fell, t, fat, much = 1, seed = 0 }: { fell: number; t: number; fat: number; much?: number; seed?: number }, // prettier-ignore
): void {
  const n = tops.length;
  if (fell <= 0 || n < 3) return;
  const ends = tops.map((top, i) => {
    const wave = 0.5 + 0.5 * Math.sin(i * 0.9 + seed) * Math.cos(i * 0.37 + seed * 2.1);
    const share = clamp(fell * (1 + 0.55 * wave));
    return { share, at: between(top, bottoms[i] ?? top, share) };
  });
  const [, y0] = tops.reduce((a, b) => (b[1] < a[1] ? b : a));
  const y1 = Math.max(y0 + 1, ...ends.map(({ at }) => at[1]));
  const lit = g.createLinearGradient(0, y0, 0, y1);
  lit.addColorStop(0, rgb(WATER, 0.5 * much));
  lit.addColorStop(0.16, rgb(WATER, 0.2 * much));
  lit.addColorStop(1, rgb(WATER, 0.13 * much));
  const whole = [...tops, ...ends.map(({ at }) => at).reverse()];
  shape(g, whole, rgb([26, 32, 28], 0.22 * much));
  shape(g, whole, lit);
  // Light that runs down with it.
  for (let i = 0; i < n; i += 1) {
    const [top, low] = [tops[i], bottoms[i]];
    const end = ends[i]?.share ?? 0;
    if (top === undefined || low === undefined) continue;
    for (const k of [0, 1]) {
      const speed = 0.62 + 0.4 * chance(i, k + seed);
      const at = (((t * speed + chance(i, k + 5 + seed)) % 1.5) + 1.5) % 1.5;
      const [a, b] = [Math.min(end, clamp(at - 0.5)), Math.min(end, clamp(at))];
      if (b - a < 0.02) continue;
      // It comes and goes softly: at its two ends there is nothing of it.
      const [from, to] = [between(top, low, at - 0.5), between(top, low, at)];
      const soft_ = g.createLinearGradient(...from, ...to);
      const bright = 0.8 * much * (0.45 + 0.55 * chance(i, 9));
      soft_.addColorStop(0, rgb([250, 255, 248], 0));
      soft_.addColorStop(0.6, rgb([250, 255, 248], bright));
      soft_.addColorStop(1, rgb([250, 255, 248], 0));
      g.strokeStyle = soft_;
      draft(g, [between(top, low, a), between(top, low, b)], fat * (0.5 + 0.7 * chance(i, k + 3)));
    }
  }
  g.strokeStyle = rgb(WATER, 0.95 * much);
  draft(g, soft(ends.map(({ at }) => at), false, 3), fat * (fell < 1 ? 1.5 : 0.9)); // prettier-ignore
  for (const i of [0, n - 1]) {
    const [top, end] = [tops[i], ends[i]?.at];
    if (top !== undefined && end !== undefined) draft(g, [top, end], fat);
  }
}

/** A stream that falls from `a` to `b`, `fat` pixels wide where it leaves the tap. */
export function stream(g: Pen, a: V2, b: V2, fat: number, t: number, much = 1): void {
  if (much <= 0.01) return;
  const long = b[1] - a[1];
  const left: V2[] = [];
  const right: V2[] = [];
  for (let i = 0; i <= 16; i++) {
    const f = i / 16;
    const [x, y] = between(a, b, f);
    const wide = (fat / 2) * (1 - 0.32 * Math.sin(Math.PI * f * 0.8)) * (0.35 + 0.65 * much);
    const wave = 0.07 * fat * Math.sin(f * 11 - t * 21) * f;
    left.push([x - wide + wave, y]);
    right.push([x + wide + wave * 0.6, y]);
  }
  const whole = [...left, ...right.reverse()];
  shape(g, whole, rgb([182, 196, 184], 0.95));
  g.strokeStyle = rgb([252, 255, 250]);
  draft(g, left, Math.max(1.5, fat * 0.14));
  draft(g, right, Math.max(1.5, fat * 0.1));
  for (let k = 0; k < 4; k++) {
    const at = (((t * 1.5 + k / 4) % 1) + 1) % 1;
    const x = a[0] + (b[0] - a[0]) * at + fat * 0.26 * Math.sin(k * 2.4);
    g.strokeStyle = rgb([255, 255, 252], 0.95 * Math.sin(Math.PI * at));
    draft(g, [[x, a[1] + long * at], [x, a[1] + long * Math.min(1, at + 0.3)]], fat * 0.16); // prettier-ignore
  }
}

/** One drop, its tip up: `r` how round it is, `long` how far it is drawn out. */
export function drawDrop(g: Pen, [x, y]: V2, r: number, long = 1, much = 1): void {
  if (r <= 0.5 || much <= 0) return;
  g.save();
  g.globalAlpha *= clamp(much);
  gleam(g, [x, y], r * 3.4, WATER, 0.4);
  g.beginPath();
  g.moveTo(x, y - r * (1 + 1.25 * long));
  g.bezierCurveTo(x + r * 0.3, y - r * (0.7 + 0.6 * long), x + r, y - r * 0.55, x + r, y);
  g.arc(x, y, r, 0, Math.PI);
  g.bezierCurveTo(x - r, y - r * 0.55, x - r * 0.3, y - r * (0.7 + 0.6 * long), x, y - r * (1 + 1.25 * long)); // prettier-ignore
  g.closePath();
  const lit = g.createLinearGradient(x - r, y - r, x + r, y + r);
  lit.addColorStop(0, 'rgb(120 146 126)');
  lit.addColorStop(1, rgb(WATER));
  g.fillStyle = lit;
  g.fill();
  g.strokeStyle = 'rgb(250 255 248)';
  g.lineWidth = Math.max(1.6, r * 0.13);
  g.lineJoin = 'round';
  g.stroke();
  g.beginPath();
  g.ellipse(x - r * 0.36, y - r * 0.12, r * 0.13, r * 0.3, 0.3, 0, 7);
  g.fillStyle = 'rgb(255 255 255)';
  g.fill();
  g.restore();
}

/** Rings on a flat place of the picture: `age` from 0 to 1, `flat` how much lower than wide they are. */
export function ripple(
  g: Pen,
  [x, y]: V2,
  r: number,
  flat: number,
  age: number,
  fat: number,
  much = 1,
): void {
  if (age <= 0 || age >= 1) return;
  g.beginPath();
  g.ellipse(x, y, r * age, r * age * flat, 0, 0, 7);
  g.strokeStyle = rgb([248, 255, 248], 0.9 * much * (1 - age) ** 1.4);
  g.lineWidth = fat * (1.2 - 0.7 * age);
  g.stroke();
}

/** A pool on the floor: the closed line around it, a little alive, in the stage's meters. */
export function poolLine(
  on: Stage,
  x: number,
  y: number,
  a: number,
  b: number,
  t: number,
  seed = 0,
): V2[] {
  return Array.from({ length: 64 }, (_, i): V2 => {
    const w = (i / 64) * Math.PI * 2;
    const k = 1 + 0.07 * Math.sin(3 * w + seed) + 0.045 * Math.sin(5 * w - seed * 1.7 + t * 1.3) + 0.03 * Math.sin(7 * w + seed * 3 - t); // prettier-ignore
    return on.p(x + a * k * Math.cos(w), y + b * k * Math.sin(w));
  });
}

/** Water lying within `line`: thin, with a bright edge and slow lights on it. */
export function pool(g: Pen, line: readonly V2[], fat: number, t: number, much = 1): void {
  if (much <= 0 || line.length < 3) return;
  const [x0, x1] = [Math.min(...line.map(([x]) => x)), Math.max(...line.map(([x]) => x))];
  const [y0, y1] = [Math.min(...line.map(([, y]) => y)), Math.max(...line.map(([, y]) => y))];
  const lit = g.createLinearGradient(0, y0, 0, y1);
  lit.addColorStop(0, rgb([124, 138, 126], 0.6 * much));
  lit.addColorStop(1, rgb([67, 78, 70], 0.7 * much));
  shape(g, line, lit);
  g.save();
  g.beginPath();
  for (const [x, y] of line) g.lineTo(x, y);
  g.closePath();
  g.clip();
  const [w, h] = [x1 - x0, y1 - y0];
  for (let i = 0; i < 9; i++) {
    const [a, b] = [chance(i, 41), chance(i, 42)];
    const slide = 0.04 * Math.sin(t * (0.8 + a) + i * 2);
    const [x, y] = [x0 + w * (0.08 + 0.84 * a + slide), y0 + h * (0.12 + 0.76 * b)];
    const long = w * (0.05 + 0.08 * chance(i, 43)) * (0.8 + 0.3 * Math.sin(t * 2.1 + i));
    g.strokeStyle = rgb([250, 255, 250], 0.5 * much);
    draft(g, soft([[x - long, y], [x, y - fat * 0.8], [x + long, y]], false, 4), fat * 0.7); // prettier-ignore
  }
  g.restore();
  g.strokeStyle = rgb(WATER, 0.95 * much);
  draft(g, line, fat, { closed: true });
}

/** Points about `step` apart along a line. */
export function every(line: readonly V2[], step: number): V2[] {
  return line.flatMap((a, i): V2[] => {
    const b = line[i + 1];
    if (b === undefined) return [a];
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n }, (_, k) => between(a, b, k / n));
  });
}

/** The part of a closed line that looks at us: from its leftmost point along the lower side to the right. */
export function frontOf(line: readonly V2[]): number[] {
  const n = line.length;
  let [l, r] = [0, 0];
  line.forEach(([x], i) => {
    if (x < (line[l]?.[0] ?? 0)) l = i;
    if (x > (line[r]?.[0] ?? 0)) r = i;
  });
  const walk = (step: number): number[] => {
    const out = [l];
    for (let i = l; i !== r && out.length <= n;) {
      i = (i + step + n) % n;
      out.push(i);
    }
    return out;
  };
  const low = (all: readonly number[]): number => all.reduce((sum, i) => sum + (line[i]?.[1] ?? 0), 0) / all.length; // prettier-ignore
  const [a, b] = [walk(1), walk(-1)];
  return low(a) > low(b) ? a : b;
}

/** The sink. What stands before it is drawn after it by the caller. */
export function drawSink(g: Pen, on: Stage, sink: Sink): void {
  const { size, t, level, run, over = 0, under = 0, low: hides = false, light = 1 } = sink;
  const at = onSink(on, sink);
  const { high, floor, back, front, lip } = SINK;
  const wide = on.wide * size;
  const line = Math.max(2.2, wide * 0.017);
  const loop = (a: number, b: number, c: number, r: number, u: number): V2[] =>
    around(a, b, c, r).map(([x, y]) => at(x, y, u));
  const rim = loop(1, back, front, 0.2, high);
  const foot = loop(0.9, back + 0.1, front - 0.09, 0.2, 0);

  const fat = wide * 0.15;
  // Two handles on posts, one on each side of the tap. No hand is ever on them.
  const handles = (): void => {
    for (const side of [-1, 1]) {
      const r = FOOT.r + side * 0.32;
      pipe(g, [at(r, FOOT.d, high), at(r, FOOT.d, high + 0.17)], fat * 0.6, line * 0.7, light);
      pipe(g, [at(r - 0.12, FOOT.d + 0.03, high + 0.2), at(r + 0.12, FOOT.d - 0.03, high + 0.2)], fat * 0.5, line * 0.7, light); // prettier-ignore
    }
  };
  const neck = (): void => {
    pipe(g, [at(FOOT.r, FOOT.d, high), at(FOOT.r, FOOT.d, high + 0.09)], fat * 1.7, line, light);
    pipe(g, NECK.map(([r, d, h]) => at(r, d, high + h)), fat, line, light); // prettier-ignore
  };
  if (hides) {
    handles();
    neck();
  }

  // Its body: brushed steel, lighter where it looks at the light.
  const body = band([...rim, ...foot]);
  const [x0, x1] = [Math.min(...body.map(([x]) => x)), Math.max(...body.map(([x]) => x))];
  const steel = g.createLinearGradient(x0, 0, x1, 0);
  for (const [k, v] of [
    [0, 40],
    [0.12, 84],
    [0.3, 52],
    [0.55, 98],
    [0.72, 58],
    [0.92, 78],
    [1, 36],
  ] as const)
    // prettier-ignore
    steel.addColorStop(k, `rgb(${String(v)} ${String(v + 3)} ${String(v)})`);
  shape(g, body, steel);
  const low = g.createLinearGradient(0, at(0, front, high)[1], 0, at(0, front, 0)[1]);
  low.addColorStop(0, 'rgb(10 12 11 / 0)');
  low.addColorStop(1, 'rgb(10 12 11 / 0.62)');
  shape(g, body, low);
  g.strokeStyle = rgb(STEEL, light);
  draft(g, body, line, { closed: true });

  // The rim, and the hole in it.
  const top = g.createLinearGradient(0, at(0, back, high)[1], 0, at(0, front, high)[1]);
  top.addColorStop(0, 'rgb(84 88 85)');
  top.addColorStop(1, 'rgb(132 137 133)');
  shape(g, rim, top);
  draft(g, rim, line, { closed: true });
  const [ha, hb, hc] = [1 - lip, back + 0.24, front - lip];
  const hole = loop(ha, hb, hc, 0.16, high);
  const wall = g.createLinearGradient(0, at(0, hb, high)[1], 0, at(0, hc, high)[1]);
  wall.addColorStop(0, 'rgb(66 71 68)');
  wall.addColorStop(0.5, 'rgb(30 34 32)');
  wall.addColorStop(1, 'rgb(16 19 18)');
  shape(g, hole, wall);
  g.save();
  g.beginPath();
  for (const [x, y] of hole) g.lineTo(x, y);
  g.closePath();
  g.clip();
  /** The basin is narrower the deeper it is. */
  const inside = (u: number): V2[] => {
    const k = 0.12 * (1 - clamp((u - floor) / (high - floor)));
    return loop(ha - k, hb + k, hc - k, 0.16, u);
  };
  shape(g, inside(floor), 'rgb(58 62 60)');
  g.strokeStyle = rgb(STEEL, 0.45);
  draft(g, inside(floor), line * 0.6, { closed: true });
  for (const i of [3, 11, 19, 27]) {
    const [a, b] = [hole[i], inside(floor)[i]];
    if (a !== undefined && b !== undefined) draft(g, [a, b], line * 0.6);
  }
  // Its drain.
  const mid = at(0.05, -0.05, floor);
  const flat = Math.abs(at(0, 0.5, floor)[1] - at(0, -0.5, floor)[1]) / Math.max(1, Math.abs(at(0.5, 0, floor)[0] - at(-0.5, 0, floor)[0])); // prettier-ignore
  g.beginPath();
  g.ellipse(...mid, wide * 0.12, wide * 0.12 * flat, 0, 0, 7);
  g.fillStyle = 'rgb(12 14 13)';
  g.fill();
  g.strokeStyle = rgb(STEEL, 0.7);
  g.lineWidth = line * 0.6;
  g.stroke();
  const wet = clamp(level);
  const u = mix(floor, high, wet);
  const lands = at(SPOUT.r, SPOUT.d, level > 0.02 ? u : floor);
  if (level > 0.02) {
    const water = inside(u);
    const lit = g.createLinearGradient(0, at(0, hb, u)[1], 0, at(0, hc, u)[1]);
    lit.addColorStop(0, rgb([96, 108, 99], 0.95));
    lit.addColorStop(0.5, rgb([67, 78, 70], 0.95));
    lit.addColorStop(1, rgb([115, 128, 117], 0.95));
    shape(g, water, lit);
    g.strokeStyle = rgb(WATER, 0.95);
    draft(g, water, line * 0.8, { closed: true });
    if (run > 0.01)
      for (let k = 0; k < 4; k++) {
        const age = (((t * 0.6 + k / 4) % 1) + 1) % 1;
        ripple(g, lands, wide * 0.95, flat, 0.12 + 0.88 * age, line * 1.1, run);
      }
  }
  g.restore();
  g.strokeStyle = rgb(STEEL, light);
  draft(g, hole, line * 0.8, { closed: true });

  if (!hides) handles();

  // Full: the water stands over the rim, bulges, and goes over it in one smooth sheet.
  const swell = smooth((level - 1) / 0.12);
  if (swell > 0) {
    const grown = around(mix(1 - lip, 1.015, swell), mix(back + 0.24, back + 0.17, swell), mix(front - lip, front + 0.02, swell), 0.19); // prettier-ignore
    const skin = grown.map(([x, y]) => at(x, y, high + 0.035 * swell));
    const lit = g.createLinearGradient(0, at(0, back, high)[1], 0, at(0, front, high)[1]);
    lit.addColorStop(0, rgb([94, 106, 97], 0.92));
    lit.addColorStop(0.6, rgb([80, 92, 83], 0.88));
    lit.addColorStop(1, rgb([162, 176, 164], 0.92));
    shape(g, skin, lit);
    for (let k = 0; k < 4; k++) {
      const age = (((t * 0.6 + k / 4) % 1) + 1) % 1;
      ripple(g, at(SPOUT.r, SPOUT.d, high + 0.03), wide * 0.95, flat, 0.12 + 0.88 * age, line * 1.1, run); // prettier-ignore
    }
    if (over > 0) {
      const all = frontOf(skin);
      const edge = every(all.map((i): V2 => grown[i] ?? [0, 0]), 0.055); // prettier-ignore
      const tops = edge.map(([x, y]) => at(x, y, high + 0.035 * swell));
      const lows = edge.map(([x, y]) => at(x * 1.04, y * 1.04, -under));
      curtain(g, tops, lows, { fell: over, t, fat: line * 0.95 });
    }
    g.strokeStyle = 'rgb(250 255 250)';
    draft(g, skin, line * 1.1, { closed: true });
  }

  // The stream, and over it the neck of the tap.
  const spout = at(SPOUT.r, SPOUT.d, SPOUT.u);
  if (run > 0) {
    g.save();
    if (level < 1) {
      // While it lands deep in the basin, the basin's front wall stands before it.
      const near = frontOf(hole).map((i): V2 => hole[i] ?? [0, 0]);
      const [first, last] = [near[0]?.[0] ?? 0, near.at(-1)?.[0] ?? 0];
      g.beginPath();
      for (const [x, y] of [[first, -4000], ...near, [last, -4000]] as const) g.lineTo(x, y);
      g.closePath();
      g.clip();
    }
    stream(g, spout, at(SPOUT.r, SPOUT.d, level > 1 ? high + 0.03 : level > 0.02 ? u : floor), fat * 0.72, t, run); // prettier-ignore
    const foam = level > 1 ? at(SPOUT.r, SPOUT.d, high + 0.03) : lands;
    gleam(g, foam, wide * 0.18, WATER, 0.4 * run);
    g.fillStyle = 'rgb(252 255 250)';
    for (let k = 0; k < 7; k++) {
      const age = (((t * 1.6 + chance(k, 3)) % 1) + 1) % 1;
      const w = chance(k, 4) * 7;
      const far = wide * (0.05 + 0.13 * age);
      g.beginPath();
      g.arc(foam[0] + Math.cos(w) * far, foam[1] + Math.sin(w) * far * flat - wide * 0.12 * Math.sin(Math.PI * age), wide * 0.014 * (1.3 - age) * run + 0.4, 0, 7); // prettier-ignore
      g.fill();
    }
    g.restore();
  }
  if (!hides) neck();
  pipe(g, [at(SPOUT.r, SPOUT.d, SPOUT.u + 0.09), at(SPOUT.r, SPOUT.d, SPOUT.u)], fat * 1.12, line, light); // prettier-ignore
}

/** The tap's neck: straight up, over in a high round bend, and down over the basin. */
const NECK: readonly V3[] = [
  [FOOT.r, FOOT.d, 0.06],
  [FOOT.r, FOOT.d, 0.4],
  [FOOT.r + 0.01, FOOT.d + 0.01, 0.7],
  [FOOT.r + 0.1, FOOT.d + 0.13, 0.96],
  [FOOT.r + 0.27, FOOT.d + 0.33, 1.06],
  [SPOUT.r - 0.1, SPOUT.d - 0.13, 0.97],
  [SPOUT.r, SPOUT.d, 0.76],
  [SPOUT.r, SPOUT.d, 0.58],
];

/** Waters that run into one another, on a layer of their own: one body with one bright edge around it. */
export function waters(
  { ink, clear }: { ink: Pen; clear: () => void },
  lines: readonly (readonly V2[])[],
  fat: number,
  t: number,
): void {
  clear();
  const all = lines.filter((line) => line.length > 2);
  if (all.length === 0) return;
  ink.save();
  ink.strokeStyle = rgb(WATER, 0.95);
  for (const line of all) draft(ink, line, fat * 2, { closed: true });
  ink.globalCompositeOperation = 'destination-out';
  for (const line of all) shape(ink, line, '#000');
  ink.globalCompositeOperation = 'source-over';
  ink.beginPath();
  for (const line of all) {
    line.forEach(([x, y], i) => {
      if (i === 0) ink.moveTo(x, y);
      else ink.lineTo(x, y);
    });
    ink.closePath();
  }
  ink.fillStyle = 'rgb(92 110 96 / 0.6)';
  ink.fill('nonzero');
  ink.clip('nonzero');
  all.forEach((line, k) => {
    const [xs, ys] = [line.map(([x]) => x), line.map(([, y]) => y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = 0; i < 12; i++) {
      const drift = 0.05 * Math.sin(t * (1 + chance(i, 61)) + i * 2 + k);
      const x = mix(x0, x1, 0.05 + 0.9 * chance(i, 62 + k) + drift);
      const y = mix(y0, y1, 0.08 + 0.84 * chance(i, 72 + k));
      const long = fat * (9 + 16 * chance(i, 82)) * (0.8 + 0.3 * Math.sin(t * 2.4 + i));
      ink.strokeStyle = 'rgb(250 255 250 / 0.55)';
      draft(ink, soft([[x - long, y], [x, y - fat], [x + long, y]], false, 4), fat * 0.7); // prettier-ignore
    }
  });
  ink.restore();
}

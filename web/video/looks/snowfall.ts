/**
 * Snow as the videos need it by night: what falls, what lies on a street, a mountain of it, and a
 * small school with a white roof for a map seen from high above. All of it is white in lamplight:
 * blue is only for a school that closed.
 */
import type { Pen, V2 } from './blob.ts';
import { drawBox } from './block.ts';
import { chance, draft, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point } from './play.ts';
import { drawFlag } from './school-yard.ts';
import { blend, ink } from './stand.ts';
import type { RGB } from './stand.ts';

const [W, H] = [1080, 1920];
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A part of the picture with words on it: its left, top, right and lower edge. */
export type Board = readonly [number, number, number, number];
/** How much of a flake at `x`, `y` is seen beside `boards`: it goes behind them, softly at the edge. */
export const besides = (x: number, y: number, boards: readonly Board[]): number =>
  boards.reduce((seen, [left, top, right, low]) => {
    const inside = Math.min(x - left, right - x, y - top, low - y);
    return Math.min(seen, 1 - clamp(inside / 14 + 1));
  }, 1);

/**
 * Flakes over the whole picture, near ones large, soft and fast: the same second, the same flakes.
 * They fall behind `boards`, where a white speck would lie on a letter.
 */
export function drawSnowfall(
  g: CanvasRenderingContext2D,
  t: number,
  {
    count = 150,
    much = 1,
    seed = 0,
    wind = 30,
    boards = [],
  }: {
    count?: number;
    much?: number;
    seed?: number;
    wind?: number;
    boards?: readonly Board[];
  } = {},
): void {
  if (much <= 0) return;
  g.save();
  for (let i = 0; i < count; i++) {
    const near = chance(i, seed) ** 2.2;
    const [wide, high] = [W + 160, H + 120];
    const r = mix(3.4, 16, near);
    // No faster than its own width a few frames long: it falls and does not flicker.
    const speed = 15 * r + 26;
    const y = ((chance(i, seed + 1) * high + t * speed) % high) - 60;
    const drift = wind * mix(0.5, 1.5, near) * t + 34 * Math.sin(t * (0.8 + near) + i * 1.7);
    const x = ((((chance(i, seed + 2) * wide + drift) % wide) + wide) % wide) - 80;
    const seen = besides(x, y, boards);
    if (seen <= 0) continue;
    g.globalAlpha = much * mix(0.9, 0.72, near) * seen;
    if (r < 5) {
      g.fillStyle = 'rgb(250 246 238)';
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
      continue;
    }
    const soft = g.createRadialGradient(x, y, 0, x, y, r * 1.5);
    soft.addColorStop(0, 'rgb(252 248 240)');
    soft.addColorStop(0.45, 'rgb(252 248 240 / 0.8)');
    soft.addColorStop(1, 'rgb(252 248 240 / 0)');
    g.fillStyle = soft;
    g.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
  }
  g.restore();
}

/** A street under snow on a stage: from `back` to us, lit in the middle, with soft drifts at its back. */
export function drawSnowStreet(
  g: Pen,
  { p, wide }: Stage,
  { back, from, to, near = 5 }: { back: number; from: number; to: number; near?: number },
): void {
  const [[, top], [, low]] = [p(0, back), p(0, near)];
  const lit = g.createLinearGradient(0, top, 0, low);
  lit.addColorStop(0, 'rgb(150 143 134)');
  lit.addColorStop(0.16, 'rgb(122 116 109)');
  lit.addColorStop(1, 'rgb(5 6 8)');
  shape(g, [p(from, back), p(to, back), p(to, near), p(from, near)], lit);
  // The drifts, and a few lines the wind has drawn.
  const edge: V2[] = [];
  const steps = Math.ceil((to - from) / 0.12);
  for (let i = 0; i <= steps; i++) {
    const r = from + ((to - from) * i) / steps;
    edge.push(p(r, back, 0.07 + 0.05 * Math.sin(r * 2.3) + 0.03 * Math.sin(r * 5.1 + 1)));
  }
  shape(g, [...edge, p(to, back + 0.02), p(from, back + 0.02)], 'rgb(196 188 177)');
  g.strokeStyle = 'rgb(255 248 234)';
  draft(g, edge, Math.max(2, wide * 0.012));
  g.strokeStyle = 'rgb(255 248 234 / 0.22)';
  for (let i = 0; i < Math.ceil((to - from) * 2.2); i++) {
    const [r, d] = [mix(from, to, chance(i, 41)), mix(back + 0.3, near, chance(i, 42))];
    const long = 0.2 + 0.4 * chance(i, 43);
    draft(
      g,
      [0, 0.33, 0.66, 1].map((k) => p(r + long * k, d + 0.03 * Math.sin(k * 5 + i))),
      Math.max(1.5, wide * 0.008),
    );
  }
}

/** A mountain of snow, `r` meters to each side and `high`: its foot's middle at the zero of `put`. */
export function drawMountain(
  g: Pen,
  put: (right: number, down: number, up: number) => V2,
  { r, high }: { r: number; high: number },
): void {
  if (high <= 0.01) return;
  /** Its outline: a peak a little off the middle, and two shoulders. */
  const line = (u: number): number => {
    const bell = Math.cos((Math.min(1, Math.abs(u)) * Math.PI) / 2) ** 0.62;
    const peak = Math.exp(-(((u + 0.08) / 0.36) ** 2));
    return bell * (0.56 + 0.4 * peak + 0.035 * Math.sin(u * 13) + 0.02 * Math.sin(u * 29 + 1));
  };
  const steps = 60;
  const ridge = Array.from({ length: steps + 1 }, (_, i): V2 => {
    const u = -1 + (2 * i) / steps;
    return put(u * r, 0, line(u) * high);
  });
  const foot = Array.from({ length: 31 }, (_, i): V2 => {
    const a = (i / 30) * Math.PI;
    return put(Math.cos(a) * r, Math.sin(a) * r * 0.8, 0);
  });
  const all = [...ridge, ...foot];
  const [[lx], [rx], [, ty], [, by]] = [put(-r, 0, 0), put(r, 0, 0), put(0, 0, high), put(0, r * 0.8, 0)]; // prettier-ignore
  const fat = Math.max(2.5, (rx - lx) * 0.012);
  g.strokeStyle = 'rgb(255 252 244)';
  draft(g, all, fat * 2, { closed: true });
  const lit = g.createLinearGradient(lx, ty, rx, by);
  lit.addColorStop(0, 'rgb(238 234 226)');
  lit.addColorStop(0.5, 'rgb(196 190 181)');
  lit.addColorStop(1, 'rgb(116 110 104)');
  shape(g, all, lit);
  // Its slopes: soft hollows, deeper on the side away from the lamp.
  g.save();
  g.beginPath();
  for (const [x, y] of all) g.lineTo(x, y);
  g.closePath();
  g.clip();
  const wide = rx - lx;
  for (const [u, v, w, much] of [
    [0.2, 0.52, 0.3, 0.3],
    [0.62, 0.2, 0.34, 0.34],
    [-0.36, 0.3, 0.26, 0.2],
    [0.1, 0.08, 0.4, 0.2],
  ] as const) {
    const [x, y] = put(u * r, 0.2 * r, v * high);
    g.save();
    g.translate(x, y);
    g.scale(0.62, 1);
    const hollow = g.createRadialGradient(0, 0, 0, 0, 0, w * wide);
    hollow.addColorStop(0, `rgb(112 104 98 / ${String(much)})`);
    hollow.addColorStop(1, 'rgb(112 104 98 / 0)');
    g.fillStyle = hollow;
    g.fillRect(-wide, -wide, wide * 2, wide * 2);
    g.restore();
  }
  g.restore();
}

const OPEN: RGB = [255, 190, 112];
const SHUT: RGB = [127, 212, 255];

/**
 * A small school for the map: a house of blocks with a white roof and a flag, `size` meters wide at
 * `at`. `closed` 0 is warm, 1 the blue of a closed one; on its way there it hops once. `hop` lifts it.
 */
export function drawToySchool(
  frame: Frame,
  at: Point,
  {
    size,
    closed,
    hop = 0,
    t,
    light = 1,
  }: { size: number; closed: number; hop?: number; t: number; light?: number },
): void {
  const { g, room, ground, scale } = frame;
  if (light <= 0) return;
  const [x, y] = ground(at);
  const m = size * scale;
  const [px, py] = room.cast(x, y, 0);
  const [qx] = room.cast(x + m, y, 0);
  const wide = Math.abs(qx - px);
  if (px < -wide || px > W + wide || py < -wide || py > H + wide * 2) return;
  const share = clamp(closed);
  const flare = Math.sin(Math.PI * share);
  const color = blend(OPEN, SHUT, share);
  const up = (hop + 0.34 * flare) * m;
  g.save();
  g.globalAlpha *= light;
  g.globalCompositeOperation = 'lighter';
  const r = wide * (1.25 + 0.7 * flare);
  const glow = g.createRadialGradient(px, py, 0, px, py, r);
  glow.addColorStop(0, ink(color, 0.3));
  glow.addColorStop(0.4, ink(color, 0.13));
  glow.addColorStop(1, ink(color, 0));
  g.fillStyle = glow;
  g.fillRect(px - r, py - r, r * 2, r * 2);
  g.globalCompositeOperation = 'source-over';
  const turn = Math.PI / 2;
  const box = (a: number, b: number, c: number, lift: number, wear: RGB, bright = false): void => {
    drawBox(g, room, { x, y, up: up + lift * m, size: [b * m, a * m, c * m], turn, wear, bright }, m); // prettier-ignore
  };
  box(1, 0.52, 0.46, 0, color, true);
  box(1.1, 0.62, 0.1, 0.46, blend([255, 226, 180], [196, 236, 255], share), true);
  box(0.84, 0.36, 0.05, 0.56, blend([255, 252, 246], color, 0.22), true);
  const on = (right: number, high: number): V2 => {
    const [ax, ay] = room.cast(x + right * m, y + 0.27 * m, up + high * m);
    return [ax, ay];
  };
  // Windows and a door on the side that looks at us.
  const pane = (a: number, b: number, low: number, top: number, fill: string): void => {
    shape(g, [on(a, low), on(b, low), on(b, top), on(a, top)], fill);
  };
  const lamp = ink(blend([255, 248, 220], [232, 248, 255], share));
  const dark = ink(blend([92, 48, 24], [24, 62, 92], share));
  for (const k of [-0.42, -0.24, 0.12, 0.3]) pane(k, k + 0.12, 0.17, 0.33, lamp);
  pane(-0.07, 0.07, 0, 0.29, dark);
  g.restore();
  drawFlag(
    { ...frame, ground: () => [x + 0.36 * m, y], room: { ...room, cast: (a, b, c) => room.cast(a, b, c + up + 0.55 * m) } }, // prettier-ignore
    at,
    { tall: size * 0.62, t, light: light * smooth(light) },
  );
}

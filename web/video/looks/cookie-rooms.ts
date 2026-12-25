/**
 * The places of the cookies' story: the shop's clock, the cart of the cake, the house at the end of
 * the street with one lamp on, and the old scale. Each stands on a stage in meters (light.ts).
 */
import { rgb } from './blob.ts';
import type { Pen, V2, V3 } from './blob.ts';
import { LAMP, arrive, draft, gleam, shape } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp } from './look.ts';
import { drawMountain } from './snowfall.ts';
import { drawCookie, onPut } from './sweets.ts';
import type { Cookie, Put } from './sweets.ts';

const UP = Math.PI / 2;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Where the house's front stands, and its door: meters on the street's stage. */
export const WALL = -0.55;
export const DOOR = { x: 4.62, half: 0.44, high: 1.42 } as const;

/** A large clock on the shop's wall; its bells shake while its hands run. */
export function bigClock(
  g: Pen,
  { p, wide }: Place,
  [x, y, up]: V3,
  minutes: number,
  t: number,
): void {
  const [cx, cy] = p(x, y, up);
  const r = 0.265 * wide;
  const runs = minutes % 60 > 0.5 && minutes % 60 < 59.5 ? 1 : 0;
  g.save();
  g.translate(cx, cy);
  g.rotate(0.05 * runs * Math.sin(t * 46));
  gleam(g, [0, 0], r * 2.1, LAMP, 0.3);
  g.strokeStyle = rgb(LAMP);
  for (const side of [-1, 1]) {
    g.beginPath();
    g.arc(side * r * 0.62, -r * 0.92, r * 0.3, 0, 7);
    g.fillStyle = 'rgb(168 96 48)';
    g.fill();
    g.lineWidth = r * 0.06;
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fillStyle = 'rgb(255 242 216)';
  g.fill();
  g.lineWidth = r * 0.13;
  g.strokeStyle = 'rgb(222 132 66)';
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.strokeStyle = 'rgb(84 52 34)';
    draft(g, [i % 3 === 0 ? 0.66 : 0.76, 0.85].map((k): V2 => [Math.sin(a) * r * k, -Math.cos(a) * r * k]), r * (i % 3 === 0 ? 0.075 : 0.045)); // prettier-ignore
  }
  for (const [a, long, fat] of [
    [(minutes / 720) * Math.PI * 2, 0.48, 0.13],
    [(minutes / 60) * Math.PI * 2, 0.74, 0.085],
  ] as const) {
    g.strokeStyle = 'rgb(58 32 22)';
    draft(g, [[0, 0], [Math.sin(a) * r * long, -Math.cos(a) * r * long]], r * fat); // prettier-ignore
  }
  g.restore();
}

/** A wheel of the cake's cart, turned by `a`. */
export function wheel(g: Pen, put: Put, [x, y, up]: V3, r: number, a: number): void {
  const on = (k: number, w: number): V2 =>
    put(x + Math.cos(w) * r * k, y, up + Math.sin(w) * r * k);
  const round = Array.from({ length: 28 }, (_, i) => on(1, (i / 14) * Math.PI));
  shape(g, round, 'rgb(60 34 20)');
  g.strokeStyle = 'rgb(255 206 150)';
  draft(g, round, 4, { closed: true });
  for (const k of [0, 1]) draft(g, [on(0.8, -a + k * UP), on(0.8, -a + k * UP + Math.PI)], 3);
}

/** The house at the end of the street: dark windows with snow on their sills, and one with a lamp. */
export function office(g: Pen, on: Place, t: number): void {
  const { p, wide } = on;
  const [a, b, high] = [2.9, 6.9, 2.2];
  const fat = Math.max(3, wide * 0.011);
  const front = [p(a, WALL), p(b, WALL), p(b, WALL, high), p(a, WALL, high)];
  const lit = g.createLinearGradient(...p(a, WALL, high), ...p(b, WALL));
  lit.addColorStop(0, 'rgb(54 40 32)');
  lit.addColorStop(1, 'rgb(82 58 42)');
  shape(g, front, lit);
  g.strokeStyle = rgb(LAMP, 0.9);
  draft(g, front, fat, { closed: true });
  g.strokeStyle = rgb(LAMP, 0.12);
  for (let k = 1; k < 9; k++) draft(g, [p(a, WALL, k * 0.29), p(b, WALL, k * 0.29)], 2);
  // Snow on its roof.
  const roof = Array.from({ length: 25 }, (_, i) =>
    p(mix(a - 0.1, b + 0.1, i / 24), WALL, high + 0.13 + 0.035 * Math.sin(i * 1.3)),
  );
  shape(g, [...roof, p(b + 0.1, WALL, high - 0.03), p(a - 0.1, WALL, high - 0.03)], 'rgb(232 226 216)'); // prettier-ignore
  g.strokeStyle = 'rgb(255 252 244)';
  draft(g, roof, fat);
  const sill = (x: number, half: number, up: number): void => {
    const snow = Array.from({ length: 13 }, (_, i) => p(x + half * 1.16 * (i / 6 - 1), WALL + 0.03, up + 0.075 * Math.sin((i / 12) * Math.PI) ** 0.5)); // prettier-ignore
    shape(g, [...snow, p(x + half * 1.16, WALL + 0.03, up - 0.03), p(x - half * 1.16, WALL + 0.03, up - 0.03)], 'rgb(240 234 224)'); // prettier-ignore
  };
  for (const [x, up] of [
    [3.45, 1.32],
    [3.45, 0.34],
    [6.3, 0.34],
  ] as const) {
    const pane_ = [p(x - 0.27, WALL, up), p(x + 0.27, WALL, up), p(x + 0.27, WALL, up + 0.68), p(x - 0.27, WALL, up + 0.68)]; // prettier-ignore
    shape(g, pane_, 'rgb(24 20 20)');
    g.strokeStyle = rgb(LAMP, 0.45);
    draft(g, pane_, fat * 0.7, { closed: true });
    draft(g, [p(x, WALL, up), p(x, WALL, up + 0.68)], fat * 0.5);
    sill(x, 0.27, up);
  }
  // The one that is lit, and the lamp on the desk in it.
  const [x, up, half, tall] = [5.68, 1.22, 0.42, 0.84];
  gleam(g, p(x, WALL, up + 0.4), wide * 1.25, LAMP, 0.5);
  const glass = [p(x - half, WALL, up), p(x + half, WALL, up), p(x + half, WALL, up + tall), p(x - half, WALL, up + tall)]; // prettier-ignore
  const warm = g.createLinearGradient(...p(x, WALL, up + tall), ...p(x, WALL, up));
  warm.addColorStop(0, 'rgb(236 150 66)');
  warm.addColorStop(1, 'rgb(255 220 146)');
  shape(g, glass, warm);
  g.save();
  g.beginPath();
  for (const [qx, qy] of glass) g.lineTo(qx, qy);
  g.clip();
  gleam(
    g,
    p(x + 0.02, WALL, up + 0.42),
    wide * 0.42,
    [255, 250, 226],
    0.8 + 0.05 * Math.sin(t * 7),
  );
  g.strokeStyle = 'rgb(92 44 20)';
  draft(g, [p(x + 0.16, WALL, up), p(x + 0.22, WALL, up + 0.3), p(x + 0.05, WALL, up + 0.52)], fat * 1.7); // prettier-ignore
  shape(g, [p(x - 0.16, WALL, up + 0.4), p(x + 0.14, WALL, up + 0.44), p(x + 0.09, WALL, up + 0.62), p(x - 0.02, WALL, up + 0.62)], 'rgb(200 74 44)'); // prettier-ignore
  shape(g, [p(x - half, WALL, up), p(x + half, WALL, up), p(x + half, WALL, up + 0.05), p(x - half, WALL, up + 0.05)], 'rgb(92 44 20)'); // prettier-ignore
  g.restore();
  g.strokeStyle = rgb([255, 244, 220]);
  draft(g, glass, fat * 1.3, { closed: true });
  sill(x, half, up);
}

/** Its door: `open` 0 to 1, a crack wide enough for a box, and what is going in. */
export function entry(g: Pen, on: Place, open: number, goes?: () => void): void {
  const { p, wide } = on;
  const { x, half, high } = DOOR;
  const fat = Math.max(3, wide * 0.012);
  const hole = [p(x - half, WALL), p(x + half, WALL), p(x + half, WALL, high), p(x - half, WALL, high)]; // prettier-ignore
  if (open > 0.01) {
    const warm = g.createLinearGradient(...p(x, WALL, high), ...p(x, WALL));
    warm.addColorStop(0, 'rgb(232 142 62)');
    warm.addColorStop(1, 'rgb(255 214 140)');
    shape(g, hole, warm);
    g.save();
    g.beginPath();
    for (const [qx, qy] of hole) g.lineTo(qx, qy);
    g.clip();
    shape(g, [p(x - half, WALL), p(x + half, WALL), p(x + half, WALL - 1.4), p(x - half, WALL - 1.4)], 'rgb(150 86 42)'); // prettier-ignore
    goes?.();
    g.restore();
    // Its light on the snow.
    const spill = g.createLinearGradient(...p(x, WALL), ...p(x, WALL + 1.5));
    spill.addColorStop(0, rgb([255, 206, 130], 0.7 * open));
    spill.addColorStop(1, rgb([255, 206, 130], 0));
    shape(g, [p(x - half, WALL), p(x + half, WALL), p(x + half + 0.5, WALL + 1.5), p(x - half - 0.5, WALL + 1.5)], spill); // prettier-ignore
  }
  // The leaf turns inwards on its right side.
  const a = open * 1.12;
  const leaf = (u: number, h: number): V2 =>
    p(x + half - 2 * half * u * Math.cos(a), WALL - 2 * half * u * Math.sin(a), h);
  const door = [leaf(0, 0), leaf(1, 0), leaf(1, high), leaf(0, high)];
  shape(g, door, open > 0.3 ? 'rgb(168 62 40)' : 'rgb(150 54 36)');
  g.strokeStyle = 'rgb(255 178 146)';
  draft(g, door, fat, { closed: true });
  const inset = [leaf(0.2, 0.78), leaf(0.8, 0.78), leaf(0.8, high - 0.16), leaf(0.2, high - 0.16)];
  draft(g, inset, fat * 0.7, { closed: true });
  const [kx, ky] = leaf(0.88, 0.66);
  g.beginPath();
  g.arc(kx, ky, wide * 0.026, 0, 7);
  g.fillStyle = 'rgb(255 222 150)';
  g.fill();
  g.strokeStyle = rgb([255, 236, 204]);
  draft(g, [hole[0] ?? [0, 0], hole[3] ?? [0, 0], hole[2] ?? [0, 0], hole[1] ?? [0, 0]], fat * 1.4); // prettier-ignore
}

/** The cookies on the scale's plate. */
const WEIGHED: readonly Cookie[] = [
  { at: [-0.31, -0.08, 0.2], r: 0.225, lean: 0.95, to: UP, seed: 1 },
  { at: [0.31, -0.08, 0.2], r: 0.225, lean: 0.95, to: UP, seed: 4, spin: 2 },
  { at: [-0.14, 0.02, 0.4], r: 0.22, lean: 1.1, to: UP + 0.2, seed: 9 },
  { at: [0.0, 0.1, 0.17], r: 0.235, lean: 0.85, to: UP, seed: 7, spin: 1 },
  {
    at: [0.17, 0.06, 0.46],
    r: 0.22,
    lean: 1.2,
    to: UP - 0.2,
    seed: 12,
    bites: [{ at: 0.6, size: 0.5 }],
  },
];

/** Where the scale's beam turns, how long each arm is, and how far its plates hang. */
const BEAM = { x: -0.05, high: 1.8, arm: 0.99, hang: 0.86 } as const;
/** The middle of a plate and how high it is: -1 the snow's, 1 the cookies'. */
export const panOf = (tips: number, side: -1 | 1): readonly [x: number, up: number] => {
  const a = -0.86 * tips;
  return [BEAM.x + side * BEAM.arm * Math.cos(a), BEAM.high - side * BEAM.arm * Math.sin(a) - BEAM.hang]; // prettier-ignore
};

/** An old scale: `tips` 0 is level, 1 the snow's side on the floor. `leap` is how high each cookie is. */
export function balance(
  g: Pen,
  on: Place,
  tips: number,
  { snow, leap }: { snow: number; leap: (i: number) => number },
): void {
  const { p, wide } = on;
  const fat = wide * 0.05;
  const { x: mx, high, hang: HANG } = BEAM;
  const end = (side: -1 | 1): readonly [number, number] => {
    const [x, up] = panOf(tips, side);
    return [x, up + HANG];
  };
  const brass = 'rgb(255 206 128)';
  const bar = (points: readonly V2[], width: number): void => {
    g.strokeStyle = 'rgb(255 236 196)';
    draft(g, points, width + 6);
    g.strokeStyle = 'rgb(176 110 48)';
    draft(g, points, width);
    g.strokeStyle = 'rgb(255 214 140 / 0.7)';
    draft(g, points, width * 0.25);
  };
  // Its foot and its post.
  const foot = [p(mx - 0.42, 0.15), p(mx + 0.42, 0.15), p(mx + 0.3, 0.1, 0.13), p(mx - 0.3, 0.1, 0.13)]; // prettier-ignore
  shape(g, foot, 'rgb(150 92 42)');
  g.strokeStyle = 'rgb(255 236 196)';
  draft(g, foot, 5, { closed: true });
  bar([p(mx, 0, 0.12), p(mx, 0, high)], fat);
  const [l, r] = [end(-1), end(1)];
  bar([p(l[0], 0, l[1]), p(r[0], 0, r[1])], fat * 0.9);
  const [hx, hy] = p(mx, 0, high);
  g.beginPath();
  g.arc(hx, hy, fat * 1.15, 0, 7);
  g.fillStyle = brass;
  g.fill();
  for (const [side, [ex, eh]] of [
    [-1, l],
    [1, r],
  ] as const) {
    const pan = eh - HANG;
    const half = 0.6;
    const put = onPut(p, [ex, 0, pan]);
    g.strokeStyle = 'rgb(255 214 150)';
    const hang = p(ex, 0, eh);
    for (const k of [-half, half]) draft(g, [hang, put(k, 0, 0.05)], wide * 0.012);
    if (side < 0) {
      dish(g, put, half, wide);
      if (snow > 0) drawMountain(g, onPut(put, [0, 0, 0.05]), { r: 0.6 * mix(0.6, 1, snow), high: 1.02 * snow }); // prettier-ignore
    } else {
      dish(g, put, half, wide);
      WEIGHED.forEach((one, i) => {
        const [x, y, z] = one.at;
        const up = leap(i);
        drawCookie(g, put, { ...one, at: [x, y, z + 0.03 + up], lean: (one.lean ?? 0) + 0.5 * up, spin: (one.spin ?? 0) + up * 1.4 }); // prettier-ignore
      });
    }
  }
}
function dish(g: Pen, put: Put, half: number, wide: number): void {
  const bowl = Array.from({ length: 21 }, (_, i) => {
    const w = (i / 20) * Math.PI;
    return put(Math.cos(w) * half, 0.1, 0.05 - 0.13 * Math.sin(w));
  });
  shape(g, bowl, 'rgb(156 96 44)');
  g.strokeStyle = 'rgb(255 226 172)';
  draft(g, bowl, wide * 0.014, { closed: true });
}

/** The small shove the name gives: three short lines that jump out, `age` seconds ago. */
export function shove(g: Pen, [x, y]: V2, age: number): void {
  const f = clamp(age / 0.34);
  if (f <= 0 || f >= 1) return;
  g.strokeStyle = `rgb(255 252 240 / ${(1 - f ** 2).toFixed(3)})`;
  for (const k of [-1, 0, 1]) {
    const [from, to] = [30 * arrive(f), 30 * arrive(f) + 54 * Math.sin(Math.PI * Math.min(1, f + 0.2))]; // prettier-ignore
    draft(g, [[x + from, y + k * 24 + k * from * 0.2], [x + to, y + k * 24 + k * to * 0.2]], 10 * (1 - 0.5 * f)); // prettier-ignore
  }
}

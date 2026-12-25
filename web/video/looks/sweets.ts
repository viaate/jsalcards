/**
 * Cookies, the plate they lie on and a wedding cake, in the light everything else here is drawn in:
 * warm and brown on a dark ground, with one glowing line around each thing.
 *
 * Everything stands on a `Put`: a place in meters (right, towards us, up) and where that is in the
 * picture. So one cookie lies on a plate as wide as a city block, in a box, or rolls over a letter.
 */
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { rgb } from './blob.ts';
import { chance, draft, shape } from './light.ts';
import { clamp } from './look.ts';
import { drawSun } from './sun.ts';

export type Put = (right: number, down: number, up: number) => V2;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const UP = Math.PI / 2;

/** A `Put` straight on the picture: its zero at `x`, `y`, `m` pixels a meter, seen `pitch` degrees from above. */
export const flatPut = (x: number, y: number, m: number, pitch = 70, turn = 0): Put => {
  const [flat, high] = [Math.cos((pitch * Math.PI) / 180), Math.sin((pitch * Math.PI) / 180)];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return (right, down, up) => {
    const [a, b] = [right * m, down * m * flat - up * m * high];
    return [x + a * c - b * s, y + a * s + b * c];
  };
};
/** The same place, moved and made larger. */
export const onPut =
  (put: Put, [x, y, z]: V3, k = 1): Put =>
  (right, down, up) =>
    put(x + right * k, y + down * k, z + up * k);

/** A mouthful that is gone: where on the edge (radians), and how large (the cookie is 1). */
export interface Bite {
  readonly at: number;
  readonly size: number;
}
export interface Cookie {
  /** Its middle, how large it is (half its width), and how it is leaned: so far, to that side (UP is to us). */
  readonly at: V3;
  readonly r: number;
  readonly lean?: number;
  readonly to?: number;
  readonly spin?: number;
  readonly seed?: number;
  readonly bites?: readonly Bite[];
}

/** How far the edge is from the middle, on the way `a`: a bite is three teeth wide. */
export function edgeOf(a: number, bites: readonly Bite[], seed = 0): number {
  let far = 1 + 0.018 * Math.sin(a * 3 + seed) + 0.012 * Math.sin(a * 7 + seed * 2);
  for (const { at, size } of bites) {
    if (size <= 0) continue;
    for (const k of [-1, 0, 1]) {
      const way = at + k * size * 0.62;
      const [cx, cy, r] = [
        Math.cos(way) * 1.02,
        Math.sin(way) * 1.02,
        size * (k === 0 ? 0.62 : 0.5),
      ];
      // The first place where the way out of the middle meets this tooth's round.
      const along = cx * Math.cos(a) + cy * Math.sin(a);
      const under = along * along - (cx * cx + cy * cy - r * r);
      if (under <= 0 || along <= 0) continue;
      far = Math.min(far, Math.max(0.05, along - Math.sqrt(under)));
    }
  }
  return far;
}

const EDGE: Ink = [255, 216, 158];
const N = 72;

/** One cookie: a thick round, chips of dark chocolate on it, and maybe a bite out of its edge. */
export function drawCookie(g: Pen, put: Put, cookie: Cookie, light = 1): void {
  const { at, r, lean = 0, to = UP, spin = 0, seed = 0, bites = [] } = cookie;
  if (light <= 0 || r <= 0) return;
  const n: V3 = [Math.sin(lean) * Math.cos(to), Math.sin(lean) * Math.sin(to), Math.cos(lean)];
  const e1: V3 = [-Math.sin(to), Math.cos(to), 0];
  const e2: V3 = [
    n[1] * e1[2] - n[2] * e1[1],
    n[2] * e1[0] - n[0] * e1[2],
    n[0] * e1[1] - n[1] * e1[0],
  ];
  const on = (a: number, b: number, h: number): V2 =>
    put(
      at[0] + (e1[0] * a + e2[0] * b + n[0] * h) * r,
      at[1] + (e1[1] * a + e2[1] * b + n[1] * h) * r,
      at[2] + (e1[2] * a + e2[2] * b + n[2] * h) * r,
    );
  const [ox, oy] = on(0, 0, 0);
  const [ax, ay] = on(0.1, 0, 0);
  const [bx, by] = on(0, 0.1, 0);
  // Its top looks at us, or its flat underside does.
  const top = (ax - ox) * (by - oy) - (ay - oy) * (bx - ox) >= 0 ? 1 : -1;
  const px = 10 * Math.max(Math.hypot(ax - ox, ay - oy), Math.hypot(bx - ox, by - oy));
  if (px < 1.5) return;
  const ring = (k: number, h: number): V2[] =>
    Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2;
      const far = edgeOf(a, bites, seed) * k;
      return on(Math.cos(a + spin) * far, Math.sin(a + spin) * far, h);
    });
  const back = ring(0.94, -0.13 * top);
  const mid = ring(1, 0);
  const front = ring(0.93, 0.12 * top);
  const line = Math.max(1.3, Math.min(6, px * 0.036));
  g.save();
  g.globalAlpha *= clamp(light);
  g.lineJoin = 'round';
  const path = (points: readonly V2[]): void => {
    points.forEach(([x, y], i) => {
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  };
  const sides = (from: readonly V2[], into: readonly V2[]): void => {
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const k = (i + 1) % N;
      const [a, b, c, d] = [from[i], from[k], into[k], into[i]];
      if (a === undefined || b === undefined || c === undefined || d === undefined) continue;
      g.moveTo(...a);
      g.lineTo(...b);
      g.lineTo(...c);
      g.lineTo(...d);
      g.closePath();
    }
  };
  // The line around it first, twice as wide: the cookie covers its inner half.
  g.strokeStyle = rgb(EDGE);
  g.lineWidth = line * 2;
  for (const round of [back, mid, front]) {
    g.beginPath();
    path(round);
    g.stroke();
  }
  const [dark, less] = ['rgb(92 48 24)', 'rgb(138 78 38)'];
  for (const [from, into, color] of [
    [back, mid, dark],
    [mid, front, less],
  ] as const) {
    sides(from, into);
    g.fillStyle = color;
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.fill();
    g.stroke();
    g.beginPath();
    path(into);
    g.fill();
  }
  const lit = g.createLinearGradient(ox - px * 0.5, oy - px * 0.7, ox + px * 0.4, oy + px * 0.7);
  lit.addColorStop(0, 'rgb(240 170 96)');
  lit.addColorStop(0.5, 'rgb(208 132 68)');
  lit.addColorStop(1, 'rgb(158 90 44)');
  g.beginPath();
  path(front);
  g.fillStyle = lit;
  g.fill();
  g.clip();
  // What the oven does to its top: a few cracks, a paler ring.
  const flat = 0.125 * top;
  g.lineCap = 'round';
  g.strokeStyle = 'rgb(118 64 30 / 0.55)';
  for (let i = 0; i < 5; i++) {
    const a = seed * 1.3 + i * 1.27 + spin;
    const far = 0.34 + 0.4 * chance(i, seed + 3);
    draft(
      g,
      [0, 0.16, 0.32].map((k) =>
        on(Math.cos(a + k) * far, Math.sin(a + k) * (far + 0.12 * Math.sin(k * 14)), flat),
      ),
      Math.max(1, px * 0.022),
    );
  }
  if (top > 0) {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996 + seed * 1.7;
      const far = i === 0 ? 0.08 : Math.sqrt((i + 0.35) / 9) * 0.78;
      const size = 0.105 + 0.05 * chance(i, seed + 11);
      if (far + size > edgeOf(a, bites, seed) * 0.97) continue;
      const [cx, cy] = [Math.cos(a + spin) * far, Math.sin(a + spin) * far];
      const chip = (k: number, up: number): V2[] =>
        Array.from({ length: 14 }, (_, j) => {
          const w = (j / 14) * Math.PI * 2;
          const wide = size * k * (1 + 0.07 * Math.sin(w * 3 + i));
          return on(cx + Math.cos(w) * wide, cy + Math.sin(w) * wide * 0.86, up);
        });
      shape(g, chip(1.16, flat), 'rgb(102 54 26)');
      shape(g, chip(1, flat + 0.03), 'rgb(44 22 14)');
      shape(
        g,
        chip(0.4, flat + 0.06).map(([x, y]): V2 => [x - px * size * 0.28, y - px * size * 0.24]),
        'rgb(150 98 66)',
      );
    }
  }
  g.restore();
}

/** The crumbs of a bite: `age` seconds since it was taken, from `at` outwards, down to `floor`. */
export function drawCrumbs(
  g: Pen,
  put: Put,
  at: V3,
  {
    age,
    r,
    floor,
    seed = 0,
    count = 9,
  }: { age: number; r: number; floor: number; seed?: number; count?: number },
): void {
  if (age <= 0) return;
  for (let i = 0; i < count; i++) {
    const way = chance(i, seed) * Math.PI * 2;
    const [out, lift] = [
      r * (0.9 + 2.2 * chance(i, seed + 1)),
      r * (2.2 + 3 * chance(i, seed + 2)),
    ];
    const falls = 26 * r;
    const drop = at[2] - floor;
    const lands = (lift + Math.sqrt(lift * lift + 2 * falls * Math.max(0, drop))) / falls;
    const flies = Math.min(age, lands);
    const up = Math.max(floor, at[2] + lift * flies - (falls * flies * flies) / 2);
    const [x, y] = put(
      at[0] + Math.cos(way) * out * flies * 1.6,
      at[1] + Math.sin(way) * out * flies * 1.6,
      up,
    );
    const [ex] = put(at[0] + r, at[1], at[2]);
    const size = Math.max(2, Math.abs(ex - put(...at)[0]) * (0.055 + 0.06 * chance(i, seed + 5)));
    g.beginPath();
    g.arc(x, y, size * clamp(age * 14), 0, 7);
    g.fillStyle = i % 3 === 0 ? 'rgb(66 34 20)' : 'rgb(236 170 98)';
    g.fill();
  }
}

/** A white plate, `r` meters from its middle to its rim, with a warm band around it. */
export function drawPlate(g: Pen, put: Put, r: number): void {
  const ring = (k: number, up: number): V2[] =>
    Array.from({ length: 80 }, (_, i) => {
      const a = (i / 80) * Math.PI * 2;
      return put(Math.cos(a) * r * k, Math.sin(a) * r * k, up * r);
    });
  const [[lx], [rx]] = [put(-r, 0, 0), put(r, 0, 0)];
  const [[, ty], [, ly]] = [put(0, -r, 0.1 * r), put(0, r, 0)];
  const fat = Math.max(1.6, Math.min(7, Math.abs(rx - lx) * 0.0085));
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(255 246 230)';
  g.lineWidth = fat * 2;
  const rims = [ring(0.62, 0), ring(1, 0.1)];
  for (const one of rims) {
    draft(g, one, fat * 2, { closed: true });
  }
  // Its underside, from the foot out to the rim.
  shape(g, rims[0] ?? [], 'rgb(96 84 74)');
  const under = [...(rims[0] ?? []).slice(0, 41), ...(rims[1] ?? []).slice(0, 41).reverse()];
  shape(g, under, 'rgb(112 98 86)');
  const lit = g.createLinearGradient(lx, ty, rx, ly);
  lit.addColorStop(0, 'rgb(232 220 200)');
  lit.addColorStop(0.55, 'rgb(186 170 150)');
  lit.addColorStop(1, 'rgb(130 114 100)');
  shape(g, rims[1] ?? [], lit);
  g.strokeStyle = 'rgb(226 104 74)';
  draft(g, ring(0.9, 0.095), fat * 1.5, { closed: true });
  const well = g.createLinearGradient(lx, ty, rx, ly);
  well.addColorStop(0, 'rgb(158 142 126)');
  well.addColorStop(1, 'rgb(222 206 186)');
  shape(g, ring(0.72, 0.05), well);
  g.restore();
}

/** The cookies of a full plate, in plate widths: a round of them, some more on it, and one on top. */
export const HEAP: readonly Cookie[] = [
  ...Array.from({ length: 7 }, (_, i): Cookie => {
    const a = (i / 7) * Math.PI * 2 + 0.24;
    return {
      at: [Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.17],
      r: 0.335,
      lean: 0.26,
      to: a,
      spin: i * 1.9,
      seed: i,
    };
  }),
  ...Array.from({ length: 4 }, (_, i): Cookie => {
    const a = (i / 4) * Math.PI * 2 + 0.72;
    return {
      at: [Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0.36],
      r: 0.335,
      lean: 0.34,
      to: a,
      spin: i * 2.3,
      seed: i + 7,
    };
  }),
  {
    at: [0.0, 0.04, 0.6],
    r: 0.35,
    lean: 0.72,
    to: UP - 0.12,
    spin: 0,
    seed: 12,
    bites: [{ at: 0.52, size: 0.46 }],
  },
];

/** A plate with its cookies; `lifts` moves one of them (plate widths up), `keeps` how many there are. */
export function drawPlateful(
  g: Pen,
  put: Put,
  r: number,
  {
    heap = HEAP,
    lifts = () => 0,
  }: { heap?: readonly Cookie[]; lifts?: (i: number) => number } = {},
): void {
  drawPlate(g, put, r);
  const there = onPut(put, [0, 0, 0], r);
  heap
    .map((one, i) => ({ one, i }))
    // The lower ones first, and of one layer the farthest.
    .sort(
      (a, b) =>
        Math.round(a.one.at[2] * 6) - Math.round(b.one.at[2] * 6) || a.one.at[1] - b.one.at[1],
    )
    .forEach(({ one, i }) => {
      const [x, y, z] = one.at;
      drawCookie(g, there, { ...one, at: [x, y, z + lifts(i)] });
    });
}

/** What rises from warm cookies: three soft bands, always on their way up. `m` is a meter's pixels. */
export function drawSteam(
  g: CanvasRenderingContext2D,
  [x, y]: V2,
  t: number,
  { high, wide, much = 1 }: { high: number; wide: number; much?: number },
): void {
  if (much <= 0) return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  g.filter = `blur(${Math.max(2, wide * 0.022).toFixed(1)}px)`;
  for (const k of [-1, 0, 1]) {
    const at = (f: number): V2 => [
      x + k * wide * 0.27 + Math.sin(f * 6.2 - t * 2.6 + k * 1.9) * wide * (0.03 + 0.085 * f),
      y - f * high * (1 - 0.14 * Math.abs(k)),
    ];
    const steps = 22;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      // Thicker and thinner puffs go up along the band.
      const puff = 0.62 + 0.38 * Math.sin(f * 9 - t * 3.4 + k);
      const fade = Math.sin(Math.PI * Math.min(1, f + 0.06)) ** 0.8;
      g.strokeStyle = `rgb(255 238 214 / ${(0.42 * much * puff * fade).toFixed(3)})`;
      g.lineWidth = wide * mix(0.035, 0.085, f);
      g.beginPath();
      g.moveTo(...at(f));
      g.lineTo(...at(f + 1 / steps));
      g.stroke();
    }
  }
  g.restore();
}

/** One tier of the cake: from its foot `up`, so high now and at last, and so far out. */
interface Tier {
  readonly up: number;
  readonly r: number;
  readonly high: number;
  readonly rose: boolean;
}

/** How high each tier of a wedding cake is, and how far out it goes: meters for a cake of 1. */
export const TIERS = [
  { r: 0.4, high: 0.2 },
  { r: 0.325, high: 0.19 },
  { r: 0.25, high: 0.18 },
  { r: 0.178, high: 0.16 },
  { r: 0.11, high: 0.13 },
] as const;

function drawTier(g: Pen, put: Put, { up, r, high, rose }: Tier): void {
  if (high <= 0.002) return;
  const half = 30;
  const front = (h: number, k = 1): V2[] =>
    Array.from({ length: half + 1 }, (_, i) => {
      const a = (i / half) * Math.PI;
      return put(Math.cos(a) * r * k, Math.sin(a) * r * k, h);
    });
  const top = Array.from({ length: half * 2 }, (_, i) => {
    const a = (i / half) * Math.PI;
    return put(Math.cos(a) * r, Math.sin(a) * r, up + high);
  });
  const [[lx, ly], [rx]] = [put(-r, 0, up), put(r, 0, up)];
  const wide = rx - lx;
  const fat = Math.max(1.6, Math.min(5.5, wide * 0.012));
  const body = [...front(up), ...front(up + high).reverse()];
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(255 246 228)';
  draft(g, body, fat * 2, { closed: true });
  draft(g, top, fat * 2, { closed: true });
  const lit = g.createLinearGradient(lx, ly, rx, ly);
  const [a, b, c] = rose
    ? ['rgb(246 172 162)', 'rgb(214 124 114)', 'rgb(124 62 62)']
    : ['rgb(244 230 206)', 'rgb(208 186 158)', 'rgb(116 94 80)'];
  lit.addColorStop(0, b);
  lit.addColorStop(0.28, a);
  lit.addColorStop(0.62, b);
  lit.addColorStop(1, c);
  shape(g, body, lit);
  // Icing hangs from its edge, and beads lie around its foot.
  const drips = Math.max(7, Math.round(r * 26));
  const along = (f: number, h: number, k = 1.005): V2 => {
    const w = (1 - f) * Math.PI;
    return put(Math.cos(w) * r * k, Math.sin(w) * r * k, h);
  };
  const [x0] = along(0.48, up);
  const [x1] = along(0.52, up);
  const step = Math.abs(x1 - x0) / 0.04 / drips;
  const grown = clamp(high / 0.08);
  g.fillStyle = rose ? 'rgb(255 248 236)' : 'rgb(238 128 116)';
  g.beginPath();
  for (let i = 0; i < drips; i++) {
    const [f0, f1] = [i / drips, (i + 1) / drips];
    const [p, q] = [along(f0, up + high), along(f1, up + high)];
    const low = along((f0 + f1) / 2, up + high * (1 - 0.5 * grown));
    g.moveTo(...p);
    g.quadraticCurveTo(low[0], low[1], ...q);
  }
  g.fill();
  g.fillStyle = 'rgb(255 250 238)';
  for (let i = 0; i <= drips; i++) {
    const [x, y] = along(i / drips, up);
    const near = Math.sin((Math.PI * i) / drips);
    g.beginPath();
    g.arc(x, y - step * 0.12, Math.max(1.5, step * (0.12 + 0.16 * near)), 0, 7);
    g.fill();
  }
  const face = g.createLinearGradient(lx, ly, rx, ly);
  face.addColorStop(0, 'rgb(255 250 236)');
  face.addColorStop(1, 'rgb(206 186 166)');
  shape(g, top, face);
  g.restore();
}

/** The cake, `size` meters large: how far each tier has come up out of the one below, and the sun on it. */
export function drawCake(
  g: Pen,
  put: Put,
  size: number,
  t: number,
  { grown = [1, 1, 1, 1, 1], sun = 1 }: { grown?: readonly number[]; sun?: number } = {},
): void {
  const on = onPut(put, [0, 0, 0], size);
  let up = 0;
  TIERS.forEach(({ r, high }, i) => {
    const now = high * Math.max(0, grown[i] ?? 1);
    drawTier(g, on, { up, r, high: now, rose: i % 2 === 1 });
    up += now;
  });
  if (sun <= 0) return;
  const [x, y] = on(0, 0, up + 0.105 * sun);
  const [ex] = on(0.075, 0, up);
  const r = Math.abs(ex - x) * sun;
  drawSun(g, { x, y, r, t: t * 2, light: 1, low: 0.15 });
}

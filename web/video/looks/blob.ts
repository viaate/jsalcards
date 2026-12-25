/**
 * Bodies drawn in light as one line: a body is told as round pieces in space, each piece falls on
 * the picture as an ellipse or a tapering stroke, and this file grows them together and finds the
 * line around the whole, to a part of a pixel. So an animal's outline is right from every side.
 *
 * Pure: a distance to the edge for each cell of a grid (below 0 inside), and lines read off it.
 */
import { clamp, smooth } from './look.ts';

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V3): V3 => times(a, 1 / (Math.hypot(...a) || 1));
export const between = (a: V3, b: V3, t: number): V3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
/** A soft curve through four numbers, from the second to the third. */
export const curve = (a: number, b: number, c: number, d: number, f: number): number =>
  b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
/** A place on the soft curve through `points`, `at` counted in points. */
export function along(points: readonly V3[], at: number): V3 {
  const last = points.length - 1;
  const i = Math.min(last - 1, Math.max(0, Math.floor(at)));
  const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(
    (k) => points[Math.min(last, Math.max(0, k))] ?? [0, 0, 0],
  ) as [V3, V3, V3, V3];
  const one = (k: 0 | 1 | 2): number => curve(a[k], b[k], c[k], d[k], at - i);
  return [one(0), one(1), one(2)];
}

/** The part of the picture a body is worked out on: cells of `cell` pixels. */
export interface Grid {
  readonly x: number;
  readonly y: number;
  readonly cell: number;
  readonly wide: number;
  readonly high: number;
  /** Farther from a piece than this nothing is known, and nothing needs to be. */
  readonly reach: number;
}

export type Field = Float32Array;

export const gridOver = (
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  cell: number,
  reach: number,
): Grid => ({
  x: x0 - reach,
  y: y0 - reach,
  cell,
  wide: Math.max(4, Math.ceil((x1 - x0 + 2 * reach) / cell) + 1),
  high: Math.max(4, Math.ceil((y1 - y0 + 2 * reach) / cell) + 1),
  reach,
});
export const empty = (grid: Grid): Field =>
  new Float32Array(grid.wide * grid.high).fill(grid.reach);

function each(
  grid: Grid,
  field: Field,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  far: (x: number, y: number) => number,
): void {
  const { cell, reach, wide, high } = grid;
  const i0 = Math.max(0, Math.floor((x0 - reach - grid.x) / cell));
  const i1 = Math.min(wide - 1, Math.ceil((x1 + reach - grid.x) / cell));
  const j0 = Math.max(0, Math.floor((y0 - reach - grid.y) / cell));
  const j1 = Math.min(high - 1, Math.ceil((y1 + reach - grid.y) / cell));
  for (let j = j0; j <= j1; j++) {
    const y = grid.y + j * cell;
    for (let i = i0; i <= i1; i++) {
      const at = j * wide + i;
      const d = far(grid.x + i * cell, y);
      if (d < (field[at] ?? 0)) field[at] = d;
    }
  }
}

/** Adds a ball that is stretched along `axes` (picture pixels each), around `x`, `y`. */
export function ball(grid: Grid, field: Field, [x, y]: V2, axes: readonly V2[], grow = 0): void {
  let [a, b, c] = [0, 0, 0];
  for (const [ax, ay] of axes) {
    a += ax * ax;
    b += ax * ay;
    c += ay * ay;
  }
  if (grow !== 0) {
    const r = (Math.sqrt(a) + Math.sqrt(c)) / 2 || 1;
    const k = ((r + grow) / r) ** 2;
    [a, b, c] = [a * k, b * k, c * k];
  }
  // Never thinner than a hair, whatever side it is seen from.
  a += 0.2;
  c += 0.2;
  const det = a * c - b * b || 1e-6;
  const [p, q, r] = [c / det, -b / det, a / det];
  const [w, h] = [Math.sqrt(a), Math.sqrt(c)];
  each(grid, field, [x - w, y - h, x + w, y + h], (px, py) => {
    const [dx, dy] = [px - x, py - y];
    const [gx, gy] = [p * dx + q * dy, q * dx + r * dy];
    const k0 = Math.sqrt(Math.max(0, gx * dx + gy * dy));
    const k1 = Math.hypot(gx, gy);
    return k1 < 1e-9 ? -Math.min(w, h) : (k0 * (k0 - 1)) / k1;
  });
}

/** Adds a stroke from `a` to `b` that tapers from one round end to the other. */
export function taper(grid: Grid, field: Field, a: V2, ra: number, b: V2, rb: number): void {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(ux, uy);
  const box = [
    Math.min(a[0] - ra, b[0] - rb),
    Math.min(a[1] - ra, b[1] - rb),
    Math.max(a[0] + ra, b[0] + rb),
    Math.max(a[1] + ra, b[1] + rb),
  ] as const;
  // One round end holds the other.
  if (long <= Math.abs(ra - rb) + 1e-6) {
    const [[cx, cy], r] = ra > rb ? [a, ra] : [b, rb];
    each(grid, field, box, (x, y) => Math.hypot(x - cx, y - cy) - r);
    return;
  }
  const slope = (ra - rb) / long;
  const lean = Math.sqrt(1 - slope * slope);
  const [nx, ny] = [ux / long, uy / long];
  each(grid, field, box, (x, y) => {
    const [dx, dy] = [x - a[0], y - a[1]];
    const s = dx * nx + dy * ny;
    const w = Math.abs(dx * ny - dy * nx);
    // Along the stroke, square to its slanting side.
    const k = s * lean - w * slope;
    if (k < 0) return Math.hypot(w, s) - ra;
    if (k > long * lean) return Math.hypot(w, s - long) - rb;
    return w * lean + s * slope - ra;
  });
}

/** Nothing reaches over the grid's own edge, so every line around a body comes back to its start. */
export function close(grid: Grid, field: Field): Field {
  const { wide, high, reach } = grid;
  for (let i = 0; i < wide; i++) field[i] = field[(high - 1) * wide + i] = reach;
  for (let j = 0; j < high; j++) field[j * wide] = field[j * wide + wide - 1] = reach;
  return field;
}

/** Two bodies as one, grown together over `k` pixels where they meet. */
export function join(a: Field, b: Field, k: number): Field {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const [p, q] = [a[i] ?? 0, b[i] ?? 0];
    const h = Math.max(k - Math.abs(p - q), 0);
    out[i] = Math.min(p, q) - (k > 0 ? (h * h) / (4 * k) : 0);
  }
  return out;
}

/** The distance at a place of the picture. */
export function depthAt(grid: Grid, field: Field, x: number, y: number): number {
  const [u, v] = [(x - grid.x) / grid.cell, (y - grid.y) / grid.cell];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  if (i < 0 || j < 0 || i >= grid.wide - 1 || j >= grid.high - 1) return grid.reach;
  const at = j * grid.wide + i;
  const [f, g] = [u - i, v - j];
  return mix(
    mix(field[at] ?? 0, field[at + 1] ?? 0, f),
    mix(field[at + grid.wide] ?? 0, field[at + grid.wide + 1] ?? 0, f),
    g,
  );
}

/** The closed lines where `field` is 0, the inside always on the same hand. */
export function rings(grid: Grid, field: Field): V2[][] {
  const { wide, high, cell } = grid;
  /** From a cut of a cell's side to the next one around. A side's name: 2 x its first corner, + 1 if it runs down. */
  const next = new Map<number, number>();
  const cuts = new Map<number, V2>();
  const cut = (at: number, down: number): number => {
    const name = at * 2 + down;
    if (!cuts.has(name)) {
      const [p, q] = [field[at] ?? 0, field[at + (down === 1 ? wide : 1)] ?? 0];
      const f = clamp(p / (p - q || 1));
      const [i, j] = [at % wide, Math.floor(at / wide)];
      cuts.set(name, [
        grid.x + (i + (down === 1 ? 0 : f)) * cell,
        grid.y + (j + (down === 1 ? f : 0)) * cell,
      ]);
    }
    return name;
  };
  for (let j = 0; j < high - 1; j++) {
    for (let i = 0; i < wide - 1; i++) {
      const at = j * wide + i;
      const a = (field[at] ?? 0) < 0;
      const b = (field[at + 1] ?? 0) < 0;
      const c = (field[at + wide + 1] ?? 0) < 0;
      const d = (field[at + wide] ?? 0) < 0;
      if (a === b && b === c && c === d) continue;
      const top = (): number => cut(at, 0);
      const right = (): number => cut(at + 1, 1);
      const low = (): number => cut(at + wide, 0);
      const left = (): number => cut(at, 1);
      // Where the line goes in and out of the cell, with the inside on its right.
      const go = (from: number, to: number): void => {
        next.set(from, to);
      };
      const kind = (a ? 8 : 0) + (b ? 4 : 0) + (c ? 2 : 0) + (d ? 1 : 0);
      if (kind === 8) go(left(), top());
      else if (kind === 4) go(top(), right());
      else if (kind === 2) go(right(), low());
      else if (kind === 1) go(low(), left());
      else if (kind === 12) go(left(), right());
      else if (kind === 6) go(top(), low());
      else if (kind === 3) go(right(), left());
      else if (kind === 9) go(low(), top());
      else if (kind === 7) go(top(), left());
      else if (kind === 11) go(right(), top());
      else if (kind === 13) go(low(), right());
      else if (kind === 14) go(left(), low());
      else if (kind === 10) {
        go(left(), top());
        go(right(), low());
      } else {
        go(top(), right());
        go(low(), left());
      }
    }
  }
  const loops: V2[][] = [];
  const taken = new Set<number>();
  for (const start of next.keys()) {
    if (taken.has(start)) continue;
    const loop: V2[] = [];
    for (let at: number | undefined = start; at !== undefined && !taken.has(at);) {
      taken.add(at);
      const point = cuts.get(at);
      if (point !== undefined) loop.push(point);
      at = next.get(at);
    }
    if (loop.length > 6) loops.push(loop);
  }
  return loops;
}

/** The loop in even steps, its small jolts gone and its sharp corners kept. */
export function calm(loop: readonly V2[], step: number, passes = 2): V2[] {
  let long = 0;
  const far = loop.map(([x, y], i) => {
    const [px, py] = loop[i - 1] ?? [x, y];
    long += Math.hypot(x - px, y - py);
    return long;
  });
  const [first] = loop;
  const last = loop.at(-1);
  if (first === undefined || last === undefined) return [];
  const whole = long + Math.hypot(first[0] - last[0], first[1] - last[1]);
  const count = Math.max(8, Math.round(whole / step));
  let k = 0;
  let line: V2[] = Array.from({ length: count }, (_, n) => {
    const s = (n / count) * whole;
    while (k < loop.length - 1 && (far[k + 1] ?? 0) <= s) k++;
    const a = loop[k] ?? first;
    const b = loop[k + 1] ?? first;
    const [from, to] = [far[k] ?? 0, far[k + 1] ?? whole];
    const f = clamp((s - from) / (to - from || 1));
    return [mix(a[0], b[0], f), mix(a[1], b[1], f)];
  });
  for (let pass = 0; pass < passes; pass++) {
    line = line.map((p, i) => {
      const a = line[(i + count - 1) % count] ?? p;
      const b = line[(i + 1) % count] ?? p;
      const c = line[(i + count - 3) % count] ?? p;
      const d = line[(i + 3) % count] ?? p;
      // How sharply it turns here, over three steps each way.
      const [ax, ay, bx, by] = [p[0] - c[0], p[1] - c[1], d[0] - p[0], d[1] - p[1]];
      const turn = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
      const soft = 0.5 * smooth((turn - 0.1) / 0.5);
      return [mix(p[0], (a[0] + b[0]) / 2, soft), mix(p[1], (a[1] + b[1]) / 2, soft)];
    });
  }
  return line;
}

/** Fills the closed `lines` with the pen's own fill. */
export function fill(g: Pen, lines: readonly (readonly V2[])[], rule: CanvasFillRule = 'nonzero') {
  g.beginPath();
  for (const line of lines) {
    line.forEach(([x, y], i) => {
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  }
  g.fill(rule);
}

/**
 * Lays a line of light, `wide(i)` pixels wide at each of its points: a pen held at a slant, that
 * presses a little harder where it runs across the light from above.
 */
export function lay(
  g: Pen,
  points: readonly V2[],
  wide: (i: number) => number,
  closed = false,
): void {
  const n = points.length;
  if (n < 2) return;
  const at = (i: number): V2 =>
    (closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]) ?? [0, 0];
  let left: V2[] = [];
  let right: V2[] = [];
  const flush = (): void => {
    const [start] = left;
    if (start !== undefined && left.length > 1) {
      g.beginPath();
      g.moveTo(start[0], start[1]);
      for (const [x, y] of left) g.lineTo(x, y);
      for (const [x, y] of right.reverse()) g.lineTo(x, y);
      g.closePath();
      g.fill();
    }
    left = [];
    right = [];
  };
  for (let i = 0; i < n + (closed ? 1 : 0); i++) {
    const w = wide(i % n);
    if (w < 0.45) {
      flush();
      continue;
    }
    const [x, y] = at(i);
    const [px, py] = at(i - 1);
    const [nx, ny] = at(i + 1);
    const [dx, dy] = [nx - px, ny - py];
    const long = Math.hypot(dx, dy) || 1;
    const slant = 0.72 + 0.4 * Math.abs((dx * 0.86 + dy * 0.5) / long);
    const half = (w * slant) / 2;
    left.push([x - (dy / long) * half, y + (dx / long) * half]);
    right.push([x + (dy / long) * half, y - (dx / long) * half]);
  }
  flush();
}

/** A soft line through a few points of the picture. */
export function soft(points: readonly V2[], closed = false, steps = 6): V2[] {
  const n = points.length;
  const at = (i: number): V2 =>
    (closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]) ?? [0, 0];
  const out: V2[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      out.push([curve(a[0], b[0], c[0], d[0], f), curve(a[1], b[1], c[1], d[1], f)]);
    }
  }
  if (!closed) out.push(at(n - 1));
  return out;
}

/** How wide a drawn stroke is at point `i` of `n`: thin where it starts and where it ends. */
export const stroke =
  (n: number, width: number, start = 0.35, end = 0.35, to = 1): ((i: number) => number) =>
  (i) => {
    const s = i / Math.max(1, n - 1);
    if (s > to) return 0;
    return (
      width * (0.2 + 0.8 * Math.min(smooth(s / (start || 1e-6)), smooth((to - s) / (end || 1e-6))))
    );
  };

export type Ink = readonly [number, number, number];
export const rgb = ([r, g, b]: Ink, a = 1): string =>
  `rgb(${String(r)} ${String(g)} ${String(b)} / ${clamp(a).toFixed(3)})`;

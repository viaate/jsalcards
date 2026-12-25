/**
 * A large tree drawn in light, lit from below: a thick trunk with bark on it, branches strong enough
 * for a bear, and leaves in round clumps. It stands on a stage of its own (`Stage`, light.ts) and
 * always shows us the same side. What lies on a branch is drawn between `drawTree` and `drawLeaves`.
 */
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { chance, draft, flick, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';

/** Right and up, in the tree's meters: it is about ten high. */
type P = readonly [right: number, up: number];
export interface Bough {
  readonly line: readonly P[];
  readonly thick: readonly [from: number, to: number];
  /** The share of it that has no line, for it is still inside the trunk: on its right side, seen along it, and on its left. */
  readonly bare?: readonly [right: number, left: number];
}
export interface Clump {
  readonly at: P;
  readonly r: number;
  /** Behind the wood, or before it. */
  readonly near?: boolean;
}

/** The branches bears sit on: the mother's low on the right, one young one's on the left; the other sits in the fork. */
export const BOUGHS = {
  mother: { line: [[0.1, 2.75], [0.9, 3.2], [2.2, 3.42], [3.5, 3.55], [4.3, 4.1]], thick: [0.72, 0.2] }, // prettier-ignore
  left: { line: [[-0.1, 4.3], [-0.9, 4.75], [-2.2, 4.95], [-3.3, 5.0], [-4.0, 5.5]], thick: [0.58, 0.16] }, // prettier-ignore
} as const satisfies Record<string, Bough>;
/** Where the trunk ends and its two arms begin. */
export const FORK = { right: -0.02, up: 6.05 } as const;
/** The two arms go on where the trunk ends: their outer lines are the trunk's own. */
const ARMS: readonly Bough[] = [
  { line: [[-0.055, 5.6], [-0.25, 6.7], [-0.9, 7.7], [-1.7, 8.5]], thick: [0.74, 0.14], bare: [0.2, 0] },
  { line: [[0.05, 5.6], [0.16, 6.8], [0.4, 7.9], [0.7, 9.1]], thick: [0.75, 0.12], bare: [0, 0.2] },
]; // prettier-ignore
const WOOD: readonly Bough[] = [
  { line: [[0.1, 4.7], [0.9, 5.6], [2.0, 6.3], [3.2, 7.0]], thick: [0.44, 0.13] },
  { line: [[-0.2, 3.2], [-1.1, 3.55], [-2.3, 3.5]], thick: [0.36, 0.1] },
  BOUGHS.left,
  BOUGHS.mother,
]; // prettier-ignore
const CLUMPS: readonly Clump[] = [
  { at: [0.2, 9.1], r: 1.65 },
  { at: [-1.8, 8.5], r: 1.5 },
  { at: [2.2, 8.7], r: 1.45 },
  { at: [-3.3, 7.0], r: 1.45 },
  { at: [3.9, 7.2], r: 1.35 },
  { at: [-0.3, 7.6], r: 1.6 },
  { at: [-4.3, 5.4], r: 1.2 },
  { at: [4.6, 5.0], r: 1.2 },
  { at: [1.3, 7.7], r: 1.2 },
  { at: [-2.9, 3.6], r: 0.95 },
  { at: [-4.5, 5.0], r: 0.72, near: true },
  { at: [4.75, 4.0], r: 0.75, near: true },
  { at: [-3.1, 3.35], r: 0.55, near: true },
];

const LEAF = { line: [206, 222, 132], lit: [148, 146, 62], dark: [15, 19, 12] } as const satisfies Record<string, Ink>; // prettier-ignore

const puffsOf = ({ at: [x, y], r }: Clump, i: number, t: number): V2[] => {
  const sway = [0.05 * Math.sin(t * 1.3 + i * 1.9), 0.03 * Math.sin(t * 1.7 + i)] as const;
  return Array.from({ length: 9 }, (_, k): V2 => {
    const a = (k / 9) * Math.PI * 2 + chance(i, 3);
    const far = k % 2 === 0 ? 0.62 : 0.52;
    return [x + sway[0] + Math.cos(a) * r * far * 1.12, y + sway[1] + Math.sin(a) * r * far * 0.82];
  });
};

/** One clump of leaves. */
export function drawClump(
  g: Pen,
  on: Stage,
  one: Clump,
  i: number,
  t: number,
  light: number,
): void {
  const { p, wide } = on;
  const puffs = puffsOf(one, i, t);
  const lift = one.near === true ? 1 : 0.62;
  const r = one.r * 0.5;
  const spots = puffs.map(([x, y], k) => {
    const [px, py] = p(x, 0, y);
    return { x: px, y: py, r: r * (0.9 + 0.24 * chance(i * 9 + k, 5)) * wide };
  });
  const [, high] = p(one.at[0], 0, one.at[1] + one.r);
  const [, low] = p(one.at[0], 0, one.at[1] - one.r);
  const fat = Math.max(1.6, wide * 0.035);
  const [mx, my] = p(one.at[0], 0, one.at[1]);
  const blob = (grow: number): void => {
    g.beginPath();
    for (const s of spots) {
      g.moveTo(s.x + s.r + grow, s.y);
      g.arc(s.x, s.y, s.r + grow, 0, 7);
    }
    g.moveTo(mx + one.r * 0.6 * wide, my);
    g.arc(mx, my, one.r * 0.6 * wide, 0, 7);
  };
  // Its edge catches the light that comes from below.
  const edge = g.createLinearGradient(0, high, 0, low);
  edge.addColorStop(0, rgb(LEAF.line, 0.4 * lift * light));
  edge.addColorStop(1, rgb([255, 226, 142], lift * light));
  blob(fat / 2);
  g.fillStyle = rgb([10, 13, 9]);
  g.fill();
  g.fillStyle = edge;
  g.fill();
  blob(-fat / 2);
  g.fillStyle = rgb(LEAF.dark);
  g.fill();
  const inner = g.createLinearGradient(0, high, 0, low);
  inner.addColorStop(0, rgb(LEAF.lit, 0.12 * lift * light));
  inner.addColorStop(0.55, rgb(LEAF.lit, 0.32 * lift * light));
  inner.addColorStop(1, rgb([206, 158, 66], 0.62 * lift * light));
  g.fillStyle = inner;
  g.fill();
  // Single leaves on it.
  g.fillStyle = rgb(LEAF.line, 0.6 * lift * light);
  const count = Math.round(8 + one.r * 9);
  for (let k = 0; k < count; k++) {
    const [a, far] = [chance(i * 31 + k, 11) * 7, Math.sqrt(chance(i * 17 + k, 13)) * 0.92];
    const [x, y] = [mx + Math.cos(a) * far * one.r * wide, my + Math.sin(a) * far * one.r * 0.8 * wide]; // prettier-ignore
    const turn = a * 3 + 0.25 * Math.sin(t * 2.1 + k);
    const long = wide * (0.1 + 0.07 * chance(k, 21));
    const [c, n] = [Math.cos(turn) * long, Math.sin(turn) * long];
    flick(g, [[x - c, y - n], [x + n * 0.3, y - c * 0.3], [x + c, y + n]], fat * 1.7); // prettier-ignore
  }
}

/** A piece of wood between two sides, dark, with the light on its lower edge and bark along it. */
export function drawBough(
  g: Pen,
  on: Stage,
  { line, thick, bare = [0, 0] }: Bough,
  light: number,
  tone: string | CanvasGradient,
): void {
  // prettier-ignore
  const { p, wide } = on;
  const mid = soft(line.map(([x, y]) => p(x, 0, y)), false, 6); // prettier-ignore
  const n = mid.length;
  const side = (k: number): V2[] =>
    mid.map(([x, y], i) => {
      const [ax, ay] = mid[Math.max(0, i - 1)] ?? [x, y];
      const [bx, by] = mid[Math.min(n - 1, i + 1)] ?? [x, y];
      const long = Math.hypot(bx - ax, by - ay) || 1;
      const w = (mix(thick[0], thick[1], i / (n - 1)) * wide * k) / 2;
      return [x - ((by - ay) / long) * w, y + ((bx - ax) / long) * w];
    });
  const [a, b] = [side(1), side(-1)];
  const body = [...a, ...[...b].reverse()];
  shape(g, body, 'rgb(20 13 10)');
  shape(g, body, tone);
  g.strokeStyle = rgb([255, 208, 146], light);
  // No line where it comes out of the trunk.
  for (const [k, edge] of [a, b].entries())
    draft(g, edge.slice(Math.round(n * (bare[k] ?? 0))), Math.max(1.8, wide * 0.045));
  g.strokeStyle = rgb([226, 150, 92], 0.5 * light);
  for (const k of [-0.35, 0.3]) draft(g, side(k).slice(1, Math.round(n * 0.72)), Math.max(1.2, wide * 0.022)); // prettier-ignore
}

/** The tree as far as it stands behind who sits in it. `light` is how brightly it is lit. */
export function drawTree(g: Pen, on: Stage, t: number, { light = 1 } = {}): void {
  const { p, wide } = on;
  gleam(g, p(0, 0, 0.6), wide * 6.4, [255, 206, 140], 0.34 * light);
  CLUMPS.forEach((one, i) => {
    if (one.near !== true) drawClump(g, on, one, i, t, light);
  });
  const lit = g.createLinearGradient(...p(0, 0, 0), ...p(0, 0, 7));
  lit.addColorStop(0, rgb([190, 122, 70], 0.55 * light));
  lit.addColorStop(0.35, rgb([170, 104, 60], 0.44 * light));
  lit.addColorStop(1, rgb([140, 86, 52], 0.36 * light));
  for (const one of WOOD) drawBough(g, on, one, light, lit);
  // The trunk, wide at its roots.
  const left: readonly P[] = [[-1.75, 0], [-0.98, 0.34], [-0.7, 1.2], [-0.62, 2.6], [-0.54, 4.4], [-0.38, 5.7]]; // prettier-ignore
  const right: readonly P[] = [[1.8, 0], [1.0, 0.36], [0.72, 1.3], [0.66, 2.7], [0.54, 4.4], [0.38, 5.7]]; // prettier-ignore
  const edge = (points: readonly P[]): V2[] => soft(points.map(([x, y]) => p(x, 0, y)), false, 6); // prettier-ignore
  const [a, b] = [edge(left), edge(right)];
  const root = [p(0.9, 0.0, -0.06), p(0.35, 0, 0.14), p(-0.3, 0, -0.08), p(-0.85, 0, 0.1)];
  const body = [...a, ...[...b].reverse(), ...root];
  shape(g, body, 'rgb(20 13 10)');
  shape(g, body, lit);
  g.strokeStyle = rgb([255, 214, 152], light);
  draft(g, a, Math.max(2, wide * 0.05));
  draft(g, b, Math.max(2, wide * 0.05));
  draft(g, [b[0] ?? [0, 0], ...root, a[0] ?? [0, 0]], Math.max(2, wide * 0.05));
  g.fillStyle = rgb([232, 156, 96], 0.55 * light);
  for (let k = 0; k < 15; k++) {
    if (k === 12) continue;
    const [u, from] = [(k % 5) / 4, 0.35 + Math.floor(k / 5) * 1.6 + chance(k, 4) * 0.8];
    const x = mix(-0.42, 0.42, u) + 0.08 * (chance(k, 8) - 0.5);
    const long = 0.7 + 0.9 * chance(k, 6);
    const lean = 1 + 0.5 * Math.max(0, 1 - from);
    flick(g, [p(x * lean, 0, from), p(x + 0.05, 0, from + long / 2), p(x * 0.94, 0, from + long)], wide * 0.035); // prettier-ignore
  }
  for (const one of ARMS) drawBough(g, on, one, light, lit);
}

/** The few leaves that hang before the ends of its branches. */
export function drawLeaves(g: Pen, on: Stage, t: number, { light = 1 } = {}): void {
  CLUMPS.forEach((one, i) => {
    if (one.near === true) drawClump(g, on, one, i, t, light);
  });
}

/** How high the top of a branch is at `right` (meters). */
export function topOf({ line, thick }: Bough, right: number): number {
  const goes = Math.sign((line.at(-1)?.[0] ?? 1) - (line[0]?.[0] ?? 0));
  for (let i = 1; i < line.length; i++) {
    const [a = [0, 0], b = [0, 0]] = [line[i - 1], line[i]];
    if ((right - a[0]) * goes < 0 || (b[0] - right) * goes < 0) continue;
    const f = (right - a[0]) / (b[0] - a[0] || 1);
    return mix(a[1], b[1], f) + mix(...thick, (i - 1 + f) / (line.length - 1)) / 2;
  }
  throw new Error('the branch does not reach there');
}

/** One leaf on its way down: at a place of the picture, `size` pixels long. */
export function drawLeaf(g: Pen, [x, y]: V2, size: number, turn: number, tip = 1): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(1, Math.max(0.16, Math.abs(tip)));
  g.beginPath();
  g.moveTo(-size / 2, 0);
  g.quadraticCurveTo(-size * 0.05, -size * 0.42, size / 2, 0);
  g.quadraticCurveTo(-size * 0.05, size * 0.42, -size / 2, 0);
  g.fillStyle = rgb([92, 196, 62]);
  g.fill();
  g.strokeStyle = rgb([14, 34, 10]);
  g.lineWidth = Math.max(2, size * 0.07);
  g.stroke();
  g.beginPath();
  g.moveTo(-size * 0.72, 0);
  g.lineTo(size * 0.3, 0);
  g.stroke();
  g.restore();
}

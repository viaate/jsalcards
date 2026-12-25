/**
 * The things of the lion's English class (town-lion.ts): a door that opens on its hinges, a board with
 * a word in chalk, exam papers, a pencil, the teacher's desk, and the room itself with its roof off.
 * All of them stand on a stage in meters: right, towards us, and up.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { LAMP, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { onFace } from './stand.ts';

const TYPE = "'Geist Variable'";
const WOOD: Ink = [255, 196, 132];
/** It came before the school day began: the sheriff's office was called at about 8:20 in the morning. */
export const CLOCK = 8 * 60 + 20;

/** A place on a flat thing: `u` across and `v` down it, 0 to 1. */
export type Face = (u: number, v: number) => V2;

/** Lays the pen on a face whose own size is `wide` by `high`, and draws there. */
export function upon(
  g: Pen,
  at: Face,
  [wide, high]: readonly [number, number],
  draw: () => void,
): void {
  g.save();
  const [ox, oy] = at(0.5, 0.5);
  const [rx, ry] = at(1, 0.5);
  const [lx, ly] = at(0, 0.5);
  const [dx, dy] = at(0.5, 1);
  const [tx, ty] = at(0.5, 0);
  // From its middle, so a face seen at a slant is right on both its halves.
  onFace(
    g,
    [ox, oy],
    [ox + (rx - lx) / wide, oy + (ry - ly) / wide],
    [ox + (dx - tx) / high, oy + (dy - ty) / high],
  );
  g.translate(-wide / 2, -high / 2);
  draw();
  g.restore();
}

/** One line of type, as large as `size`, but no wider than `wide`. */
export function word(
  g: Pen,
  text: string,
  { x, y, size, wide, color, weight = 800 }: { x: number; y: number; size: number; wide: number; color: string; weight?: number }, // prettier-ignore
): void {
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `${String(weight)} 100px ${TYPE}`;
  const fits = Math.min(size, (wide * 100) / g.measureText(text).width);
  g.font = `${String(weight)} ${fits.toFixed(1)}px ${TYPE}`;
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** An exam paper: white, its title large, and lines to write on. `bites` are gone from a corner. */
export function drawPaper(
  g: Pen,
  at: Face,
  {
    title = '',
    fat = 3,
    light = 1,
    bitten = 0,
  }: { title?: string; fat?: number; light?: number; bitten?: number },
): void {
  const edge: V2[] = [at(0, 0)];
  if (bitten > 0) {
    // Three round bites out of its upper right corner.
    for (const [u, v] of [
      [0.62, 0],
      [0.6, 0.09],
      [0.68, 0.15],
      [0.75, 0.13],
      [0.73, 0.22],
      [0.81, 0.29],
      [0.88, 0.26],
      [0.88, 0.35],
      [1, 0.4],
    ] as const)
      edge.push(at(mix(1, u, bitten), mix(0, v, bitten)));
  } else edge.push(at(1, 0));
  edge.push(at(1, 1), at(0, 1));
  shape(g, edge, rgb([250, 238, 214], light));
  g.strokeStyle = rgb([255, 252, 240], light);
  draft(g, edge, fat, { closed: true });
  g.save();
  g.beginPath();
  for (const [x, y] of edge) g.lineTo(x, y);
  g.clip();
  g.strokeStyle = rgb([128, 84, 56], 0.95 * light);
  const from = title === '' ? 0.16 : 0.42;
  for (let i = 0; i < 5; i++) {
    const v = from + (i * (0.9 - from)) / 4.4;
    draft(g, [at(0.13, v), at(i === 4 ? 0.55 : 0.87, v)], fat * 0.9);
  }
  if (title !== '')
    upon(g, at, [300, 400], () => {
      word(g, title, { x: 150, y: 116, size: 74, wide: 246, color: rgb([64, 36, 24], light) });
    });
  g.restore();
}

/** A sheet lying `up` high on a desk, its middle at `x`, `y`, turned by `turn`. */
export const lying =
  (
    { p }: Stage,
    { x, y, up, wide = 0.3, high = 0.38, turn = 0 }: { x: number; y: number; up: number; wide?: number; high?: number; turn?: number }, // prettier-ignore
  ): Face =>
  (u, v) => {
    const [a, b] = [(u - 0.5) * wide, (v - 0.5) * high];
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    return p(x + a * c - b * n, y + a * n + b * c, up);
  };

/** Where a door is: `u` across it from its hinges, `v` up from its foot, `w` out of its wall, in its own widths. */
export type Gate = (u: number, v: number, w: number) => V2;

/** A door's place in a wall across the stage, its left edge at `x`. */
export const gateIn =
  (
    { p }: Stage,
    { x, y, wide, high }: { x: number; y: number; wide: number; high: number },
  ): Gate =>
  (u, v, w) =>
    p(x + u * wide, y + w * wide, v * high);

/**
 * The classroom's door: a frame, light behind it once it is `open` (radians), and the leaf with a pane
 * of glass, a handle and, when there is one, the sheet that hangs on it. `through` draws what comes
 * through it, before the leaf.
 */
export function drawGate(
  g: Pen,
  at: Gate,
  {
    open,
    fat,
    sign = [],
    light = 1,
    through,
    comes = false,
  }: {
    open: number;
    /** How wide its lines are, in picture pixels. */
    fat: number;
    sign?: readonly string[];
    light?: number;
    through?: (() => void) | undefined;
    /** It has come out before the frame, on the side the door opens to. */
    comes?: boolean;
  },
): void {
  const hole = [at(0, 0, 0), at(1, 0, 0), at(1, 1, 0), at(0, 1, 0)];
  const [ax, ay] = at(0.5, 0, 0);
  const [bx, by] = at(0.5, 1, 0);
  const hall = g.createLinearGradient(bx, by, ax, ay);
  hall.addColorStop(0, rgb([255, 214, 146], light));
  hall.addColorStop(1, rgb([196, 118, 58], light));
  shape(g, hole, hall);
  if (open > 0.02) {
    // Its light falls into the room.
    const spill = Math.min(1, open);
    const floor = [at(0, 0, 0), at(1, 0, 0), at(1.5, 0, 1.5 * spill), at(0.1, 0, 1.5 * spill)];
    const [cx, cy] = at(0.7, 0, 1.5 * spill);
    const lit = g.createLinearGradient(ax, ay, cx, cy);
    lit.addColorStop(0, rgb(LAMP, 0.55 * spill * light));
    lit.addColorStop(1, rgb(LAMP, 0));
    shape(g, floor, lit);
  }
  if (!comes) through?.();
  g.strokeStyle = rgb([255, 232, 196], light);
  draft(g, [at(-0.05, 0, 0), at(-0.05, 1.03, 0), at(1.05, 1.03, 0), at(1.05, 0, 0)], fat * 2.2);
  if (comes) through?.();
  const [c, n] = [Math.cos(open), Math.sin(open)];
  const leaf = (u: number, v: number): V2 => at(u * c, v, u * n);
  const panel = [leaf(0, 0), leaf(1, 0), leaf(1, 1), leaf(0, 1)];
  const wood = g.createLinearGradient(...leaf(0.5, 1), ...leaf(0.5, 0));
  wood.addColorStop(0, rgb([150, 88, 48], light));
  wood.addColorStop(1, rgb([98, 54, 30], light));
  shape(g, panel, wood);
  g.strokeStyle = rgb(WOOD, light);
  draft(g, panel, fat * 1.3, { closed: true });
  const pane = (u0: number, u1: number, v0: number, v1: number): V2[] => [leaf(u0, v0), leaf(u1, v0), leaf(u1, v1), leaf(u0, v1)]; // prettier-ignore
  g.strokeStyle = rgb(WOOD, 0.45 * light);
  draft(g, pane(0.14, 0.86, 0.07, 0.36), fat * 0.8, { closed: true });
  const glass = sign.length > 0 ? pane(0.24, 0.76, 0.8, 0.94) : pane(0.2, 0.8, 0.56, 0.9);
  shape(g, glass, rgb([255, 226, 168], light));
  g.strokeStyle = rgb([255, 244, 220], light);
  draft(g, glass, fat, { closed: true });
  g.strokeStyle = rgb([255, 240, 210], light);
  draft(g, [leaf(0.86, 0.43), leaf(0.86, 0.5)], fat * 2.6);
  if (sign.length > 0) {
    const sheet: Face = (u, v) => leaf(mix(0.07, 0.8, u), mix(0.76, 0.42, v));
    shape(g, [sheet(0, 0), sheet(1, 0), sheet(1, 1), sheet(0, 1)], rgb([255, 244, 222], light));
    g.strokeStyle = rgb([255, 255, 248], light);
    draft(g, [sheet(0, 0), sheet(1, 0), sheet(1, 1), sheet(0, 1)], fat, { closed: true });
    upon(g, sheet, [300, 286], () => {
      sign.forEach((text, i) => {
        word(g, text, {
          x: 150,
          y: (286 * (i + 1)) / sign.length - 36,
          size: 112,
          wide: 262,
          color: rgb([60, 30, 20], light),
        });
      });
    });
  }
}

/** A blackboard on a wall across the stage, in a frame of wood, with one word in chalk: from `from` to `to` of its length. */
export function drawChalk(
  g: Pen,
  { p, wide }: Stage,
  { x, y, up, long, high, text, from = 0.1, to = 0.9 }: { x: number; y: number; up: number; long: number; high: number; text: string; from?: number; to?: number }, // prettier-ignore
): void {
  const at: Face = (u, v) => p(x + (u - 0.5) * long, y, up + (1 - v) * high);
  const board = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  shape(g, board, 'rgb(24 38 30)');
  g.strokeStyle = rgb(WOOD);
  draft(g, board, Math.max(3, wide * 0.026), { closed: true });
  const tall = (1000 * high) / long;
  upon(g, at, [1000, tall], () => {
    const [a, b] = [from * 1000, to * 1000];
    word(g, text, { x: (a + b) / 2, y: tall * 0.56, size: tall * 0.52, wide: b - a, color: 'rgb(255 250 236)' }); // prettier-ignore
    g.strokeStyle = 'rgb(255 250 236 / 0.85)';
    draft(g, [[a + 8, tall * 0.7], [b - 8, tall * 0.68]], 11); // prettier-ignore
  });
}

/** A classroom with its roof off: a lit floor, a wall behind it and one on its left. */
export function drawRoom(
  g: Pen,
  stage: Stage,
  { left, right, back, front, high }: { left: number; right: number; back: number; front: number; high: number }, // prettier-ignore
): void {
  const { p, wide } = stage;
  const fat = Math.max(2.5, wide * 0.014);
  const thick = 0.09;
  const floor = [p(left, back), p(right, back), p(right, front), p(left, front)];
  // The slab it stands on.
  const slab = [p(left - thick, front, 0), p(right, front, 0), p(right, front, -0.14), p(left - thick, front, -0.14)]; // prettier-ignore
  shape(g, slab, 'rgb(70 44 28)');
  shape(g, [p(right, front, 0), p(right, back, 0), p(right, back, -0.14), p(right, front, -0.14)], 'rgb(52 32 22)'); // prettier-ignore
  shape(g, floor, 'rgb(58 36 24)');
  g.save();
  g.beginPath();
  for (const [x, y] of floor) g.lineTo(x, y);
  g.clip();
  gleam(g, p((left + right) / 2, front - 0.5), wide * 2.6, [255, 190, 116], 0.62);
  g.strokeStyle = rgb(WOOD, 0.16);
  for (let k = Math.ceil(left * 3); k < right * 3; k++)
    draft(g, [p(k / 3, back), p(k / 3, front)], fat * 0.5);
  g.restore();
  const walls: readonly (readonly [readonly V2[], number])[] = [
    [[p(left, front), p(left, back), p(left, back, high), p(left, front, high)], 0.72],
    [[p(left, back), p(right, back), p(right, back, high), p(left, back, high)], 1],
  ];
  for (const [wall, much] of walls) {
    const [a, , , d] = wall;
    if (a === undefined || d === undefined) continue;
    const lit = g.createLinearGradient(...d, ...a);
    lit.addColorStop(0, rgb([72 * much, 48 * much, 32 * much].map(Math.round) as unknown as Ink));
    lit.addColorStop(1, rgb([126 * much, 82 * much, 50 * much].map(Math.round) as unknown as Ink));
    shape(g, wall, lit);
  }
  // The tops of the walls, cut where the roof was.
  const tops = [
    [p(left, front, high), p(left, back, high), p(left - thick, back - thick, high), p(left - thick, front, high)], // prettier-ignore
    [p(left, back, high), p(right, back, high), p(right, back - thick, high), p(left - thick, back - thick, high)], // prettier-ignore
  ];
  for (const top of tops) {
    shape(g, top, rgb([255, 214, 154]));
    g.strokeStyle = rgb([255, 236, 204]);
    draft(g, top, fat * 0.8, { closed: true });
  }
  g.strokeStyle = rgb([255, 226, 186]);
  draft(g, [p(left, front, high), p(left, front, -0.14), p(right, front, -0.14), p(right, back, -0.14), p(right, back, high)], fat); // prettier-ignore
  g.strokeStyle = rgb(WOOD, 0.6);
  draft(g, [p(left, front), p(right, front), p(right, back)], fat * 0.8);
  draft(g, [p(left, front), p(left, back), p(right, back)], fat * 0.7);
}

/** The teacher's desk from the front: a thick top on two chests of drawers, and the dark between them. */
export function drawTeacherDesk(
  g: Pen,
  stage: Stage,
  { half, up, deep, chest, lit }: { half: number; up: number; deep: number; chest: number; lit: number }, // prettier-ignore
  inside: () => void,
): void {
  const { p, wide } = stage;
  const fat = Math.max(2, wide * 0.012);
  const wood = (k: number): string => rgb([Math.round(120 * k), Math.round(72 * k), Math.round(42 * k)]); // prettier-ignore
  const low = mix(0.3, 1, lit);
  // The hole under it, and its back wall.
  const hole = half - chest;
  shape(g, [p(-hole, -deep), p(hole, -deep), p(hole, -deep, up), p(-hole, -deep, up)], wood(0.24 * low)); // prettier-ignore
  shape(g, [p(-hole, -deep), p(hole, -deep), p(hole, 0), p(-hole, 0)], wood(0.34 * low));
  for (const s of [-1, 1])
    shape(g, [p(s * hole, -deep), p(s * hole, 0), p(s * hole, 0, up), p(s * hole, -deep, up)], wood(0.42 * low)); // prettier-ignore
  inside();
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-half, -hole] : [hole, half];
    const front = [p(a, 0), p(b, 0), p(b, 0, up), p(a, 0, up)];
    const face = g.createLinearGradient(...p(a, 0, up), ...p(a, 0, 0));
    face.addColorStop(0, wood(0.92 * low));
    face.addColorStop(1, wood(0.6 * low));
    shape(g, front, face);
    g.strokeStyle = rgb(WOOD, mix(0.4, 1, lit));
    draft(g, front, fat, { closed: true });
    for (let k = 0; k < 3; k++) {
      const [v0, v1] = [up * (0.08 + k * 0.3), up * (0.33 + k * 0.3)];
      g.strokeStyle = rgb(WOOD, mix(0.2, 0.6, lit));
      draft(g, [p(a + 0.06, 0, v0), p(b - 0.06, 0, v0), p(b - 0.06, 0, v1), p(a + 0.06, 0, v1)], fat * 0.8, { closed: true }); // prettier-ignore
      g.strokeStyle = rgb([255, 232, 196], mix(0.3, 1, lit));
      const [m, v] = [(a + b) / 2, (v0 + v1) / 2];
      draft(g, [p(m - 0.07, 0, v), p(m + 0.07, 0, v)], fat * 2);
    }
  }
  const edge = [p(-half - 0.07, 0.05, up), p(half + 0.07, 0.05, up), p(half + 0.07, 0.05, up + 0.09), p(-half - 0.07, 0.05, up + 0.09)]; // prettier-ignore
  const top = [p(-half - 0.07, 0.05, up + 0.09), p(half + 0.07, 0.05, up + 0.09), p(half + 0.07, -deep, up + 0.09), p(-half - 0.07, -deep, up + 0.09)]; // prettier-ignore
  shape(g, top, wood(1.1 * low));
  shape(g, edge, wood(1.25 * low));
  g.strokeStyle = rgb([255, 214, 160], mix(0.5, 1, lit));
  draft(g, top, fat, { closed: true });
  draft(g, edge, fat, { closed: true });
}

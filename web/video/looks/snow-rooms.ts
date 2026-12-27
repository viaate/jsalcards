/**
 * The places of a day of snow, on a stage in meters: a door with a gray morning and its snow behind it, a
 * teacher's desk with a puddle on a tray, a laptop full of faces, the window over it, a letter, and
 * the board on which a child's height is kept.
 */
import { WATER, drawDrop, pool, ripple } from './basin.ts';
import { drawBlock } from './block.ts';
import type { Block } from './block.ts';
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { LAMP, chance, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { upon, word } from './lion-class.ts';
import type { Face } from './lion-class.ts';
import { clamp, smooth } from './look.ts';
import type { Point } from './play.ts';
import { drawCarrot, drawCoal, drawGrade, nook } from './snowman.ts';
import { pane } from './town-school.ts';

const WOOD: Ink = [255, 196, 132];
const TYPE = "'Geist Variable'";

/** The same stage, `up` meters higher: what lies on a desk stands on that. */
export const raised = (on: Stage, up: number): Stage => ({
  ...on,
  p: (r, d, u = 0) => on.p(r, d, u + up),
  deep: (r, d, u = 0) => on.deep(r, d, u + up),
  spot: (r, d, u = 0) => on.spot(r, d, u + up),
});

/** The pen is kept inside the closed line through `points` while `draw` draws. */
export function within(g: Pen, points: readonly V2[], draw: () => void): void {
  g.save();
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
  g.clip();
  draw();
  g.restore();
}

/** A snowflake cut out of paper, on a thread: it turns slowly. */
export function paperFlake(
  g: Pen,
  [x, y]: V2,
  r: number,
  thread: number,
  t: number,
  seed = 0,
): void {
  const wide = 0.28 + 0.72 * Math.abs(Math.cos(t * 0.7 + seed * 1.9));
  g.strokeStyle = 'rgb(255 236 206 / 0.45)';
  draft(g, [[x, y - thread], [x, y - r]], Math.max(1.4, r * 0.03)); // prettier-ignore
  g.save();
  g.translate(x, y);
  g.scale(wide, 1);
  g.strokeStyle = 'rgb(255 246 228 / 0.92)';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const at = (k: number, off = 0): V2 => [Math.cos(a + off) * r * k, Math.sin(a + off) * r * k];
    draft(g, [at(0), at(1)], r * 0.1);
    for (const [k, far] of [
      [0.42, 0.72],
      [0.68, 0.94],
    ] as const)
      draft(g, [at(far, 0.36 / far / 1.6), at(k), at(far, -0.36 / far / 1.6)], r * 0.075);
  }
  g.restore();
}

/** Snow falling in a part of the picture, small and slow: what one sees through a door or a window. */
function flurry(
  g: Pen,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  t: number,
  count: number,
  r = 5,
): void {
  // prettier-ignore
  const [w, h] = [x1 - x0, y1 - y0];
  g.fillStyle = 'rgb(255 250 240)';
  for (let i = 0; i < count; i++) {
    const near = 0.5 + 0.5 * chance(i, 61);
    const y = y0 + ((chance(i, 62) * h + t * (50 + 70 * near)) % h);
    const x = x0 + ((((chance(i, 63) * w + 16 * Math.sin(t * 1.4 + i) + 14 * t) % w) + w) % w);
    g.globalAlpha = 0.5 + 0.45 * near;
    g.beginPath();
    g.arc(x, y, r * near, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** A pine under snow: `foot` in the picture, `high` pixels. */
function pine(g: Pen, [x, y]: V2, high: number, light: number): void {
  for (const [k, w] of [
    [0, 0.34],
    [0.27, 0.27],
    [0.52, 0.19],
  ] as const) {
    const [low, top] = [y - high * (0.08 + k), y - high * (0.48 + k)];
    shape(g, [[x - high * w, low], [x, top], [x + high * w, low]], rgb([44, 50, 38], light)); // prettier-ignore
    // Snow on it, thick at the tip and thin on its arms.
    const lies = (k: number, off: number): V2 => [x + high * w * k, mix(top, low, Math.abs(k)) + high * off]; // prettier-ignore
    shape(g, [lies(-0.92, 0), [x, top], lies(0.92, 0), lies(0.5, 0.02), lies(0.3, 0.09), lies(0.08, 0.05), lies(-0.16, 0.11), lies(-0.46, 0.04)], rgb([206, 192, 176], light)); // prettier-ignore
  }
}

/** An opening in the wall at `y`, and the snowy morning behind it. `through` draws what goes out there. */
export function doorway(
  g: Pen,
  on: Stage,
  { x, y, wide, high, t }: { x: number; y: number; wide: number; high: number; t: number },
  through?: () => void,
): void {
  const { p } = on;
  const hole = [p(x, y), p(x + wide, y), p(x + wide, y, high), p(x, y, high)];
  const [[left = 0], [right = 0]] = [hole[0] ?? [], hole[1] ?? []];
  const [low, top] = [hole[0]?.[1] ?? 0, hole[3]?.[1] ?? 0];
  within(g, hole, () => {
    const far = mix(low, top, 0.47);
    const sky = g.createLinearGradient(0, top, 0, far);
    // The sun is up behind the clouds: school has begun.
    sky.addColorStop(0, 'rgb(98 95 98)');
    sky.addColorStop(1, 'rgb(158 149 140)');
    g.fillStyle = sky;
    g.fillRect(left - 40, top - 10, right - left + 80, far - top + 20);
    const w = right - left;
    // Hills, trees on them, and the light that falls out of the door.
    shape(g, [[left - 20, far - w * 0.1], [mix(left, right, 0.3), far - w * 0.2], [mix(left, right, 0.7), far - w * 0.06], [right + 20, far - w * 0.16], [right + 20, low + 20], [left - 20, low + 20]], 'rgb(118 106 98)'); // prettier-ignore
    pine(g, [mix(left, right, 0.2), far - w * 0.02], w * 0.44, 0.9);
    pine(g, [mix(left, right, 0.8), far + w * 0.02], w * 0.56, 1);
    const snow = g.createLinearGradient(0, far, 0, low);
    snow.addColorStop(0, 'rgb(128 116 106)');
    snow.addColorStop(1, 'rgb(212 192 166)');
    shape(g, soft([[left - 30, far + w * 0.06], [mix(left, right, 0.4), far - w * 0.02], [right + 30, far + w * 0.05]], false, 6).concat([[right + 30, low + 20], [left - 30, low + 20]]), snow); // prettier-ignore
    gleam(g, [mix(left, right, 0.5), low], w * 0.8, LAMP, 0.26);
    through?.();
    flurry(g, [left, top, right, low], t, 34, Math.max(3, w * 0.014));
  });
  g.strokeStyle = rgb([255, 226, 186]);
  draft(g, [p(x, y), p(x, y, high), p(x + wide, y, high), p(x + wide, y)], Math.max(5, on.wide * 0.05)); // prettier-ignore
  g.strokeStyle = 'rgb(150 90 50)';
  draft(g, [p(x, y), p(x, y, high), p(x + wide, y, high), p(x + wide, y)], Math.max(3, on.wide * 0.03)); // prettier-ignore
}

/** A door's leaf that stands open into the room, its hinges at `x`: `way` radians off its wall. */
export function leaf(
  g: Pen,
  on: Stage,
  { x, y, wide, high, way }: { x: number; y: number; wide: number; high: number; way: number },
): void {
  const at = (k: number, u: number): readonly [number, number, number] => [x + Math.cos(way) * wide * k, y + Math.sin(way) * wide * k, u * high]; // prettier-ignore
  pane(g, on, [at(0, 0), at(1, 0), at(1, 1), at(0, 1)], [214, 116, 58], { holds: 0.72, fat: 1.6 });
  pane(g, on, [at(0.22, 0.56), at(0.78, 0.56), at(0.78, 0.88), at(0.22, 0.88)], [255, 226, 180], { holds: 0.3 }); // prettier-ignore
  pane(g, on, [at(0.18, 0.1), at(0.82, 0.1), at(0.82, 0.46), at(0.18, 0.46)], [255, 176, 110], { holds: 0.16, line: 0.6 }); // prettier-ignore
  g.strokeStyle = 'rgb(255 236 196)';
  draft(g, [on.p(...at(0.86, 0.49)), on.p(...at(0.86, 0.53))], on.wide * 0.05);
}

/** A rounded board lying level, `a` by `b` half its size, its corners round by `r`. */
function board(on: Stage, x: number, y: number, a: number, b: number, r: number, up = 0): V2[] {
  const out: V2[] = [];
  for (const [i, [sx, sy]] of ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).entries()) {
    for (let k = 0; k <= 6; k++) {
      const w = (i + k / 6) * (Math.PI / 2);
      out.push(on.p(x + sx * (a - r) + r * Math.cos(w), y + sy * (b - r) + r * Math.sin(w), up));
    }
  }
  return out;
} // prettier-ignore

/** The line of what was a snowman, a little alive: `wide` and `deep` half its size. */
const spilled = (on: Stage, x: number, y: number, wide: number, deep: number, t: number): V2[] =>
  Array.from({ length: 72 }, (_, i): V2 => {
    const w = (i / 72) * Math.PI * 2;
    const k = 1 + 0.085 * Math.sin(3 * w + 0.6) + 0.055 * Math.sin(5 * w - 1.1 + t * 0.9) + 0.03 * Math.sin(8 * w + 2 - t * 1.3); // prettier-ignore
    return on.p(x + wide * k * Math.cos(w), y + deep * k * Math.sin(w));
  });

export interface Puddle {
  readonly x: number;
  readonly y: number;
  readonly t: number;
  /** How it washes to a side while the tray is moved, in meters. */
  readonly wash?: number;
  /** How far the carrot has turned, in rounds, and the seconds since something fell in. */
  readonly spin?: number;
  readonly hit?: number;
  /** The flag in it: how far it has come down, 0 to 1, and seconds since it stood. */
  readonly flag?: number;
}
/** Where the flag stands, and what it is stuck in: the middle of the puddle. */
const MARK: Point = [0.17, -0.06];

/** A puddle on a tray, two buttons and a carrot in it. The stage's ground is the top of the desk. */
export function drawPuddle(
  g: Pen,
  on: Stage,
  { x, y, t, wash = 0, spin = 0, hit = Infinity, flag = 0 }: Puddle,
): void {
  const { p, wide } = on;
  const fat = Math.max(2.5, wide * 0.009);
  // The tray: its shadow, its rim, its floor.
  shape(g, board(on, x + 0.02, y + 0.05, 0.67, 0.4, 0.14), 'rgb(14 8 6 / 0.55)');
  const [outer, inner] = [
    board(on, x, y, 0.66, 0.39, 0.13, 0.05),
    board(on, x, y, 0.6, 0.335, 0.1, 0.015),
  ];
  shape(g, board(on, x, y + 0.012, 0.65, 0.39, 0.13, 0), 'rgb(120 40 26)');
  const rim = g.createLinearGradient(...p(x, y - 0.4), ...p(x, y + 0.4));
  rim.addColorStop(0, 'rgb(196 82 50)');
  rim.addColorStop(1, 'rgb(244 124 78)');
  shape(g, outer, rim);
  g.strokeStyle = 'rgb(255 216 188)';
  draft(g, outer, fat, { closed: true });
  shape(g, inner, 'rgb(112 40 28)');
  g.strokeStyle = 'rgb(255 170 130 / 0.75)';
  draft(g, inner, fat * 0.7, { closed: true });

  const [cx, cy] = [x + wash, y + 0.005];
  const line = spilled(raised(on, 0.02), cx, cy, 0.5, 0.265, t);
  within(g, inner, () => {
    pool(g, line, fat * 1.35, t, 1);
    // The lamp over the desk, seen in it.
    within(g, line, () => {
      g.save();
      const [lx, ly] = p(cx - 0.16, cy - 0.08);
      g.translate(lx, ly);
      g.scale(1, 0.42);
      gleam(g, [0, 0], wide * 0.3, [255, 236, 200], 0.55);
      g.restore();
      for (const lag of [0, 0.22]) {
        const age = (hit - lag) / 0.85;
        ripple(g, p(cx + MARK[0], cy + MARK[1]), wide * 0.62, 0.5, age, fat * 1.8);
      }
      // It never lies quite still.
      for (const [r, d, off] of [
        [-0.22, 0.1, 0],
        [0.2, 0.02, 0.5],
      ] as const)
        // prettier-ignore
        ripple(g, p(cx + r, cy + d), wide * 0.3, 0.5, (t * 0.7 + off) % 1, fat * 1.2, 0.6);
    });
  });
  // What hits it, or shakes the desk, sets all of it swinging.
  const rocks = hit > 0 && hit < 9 ? Math.exp(-hit * 2.2) : 0;
  const bob = (k: number): number => (0.009 + 0.02 * rocks) * Math.sin(t * (2.6 + 6 * rocks) + k * 2.1); // prettier-ignore
  const [bx, by] = [wide * 0.036, wide * 0.021];
  for (const [i, [r, d]] of (
    [
      [-0.33, 0.03],
      [-0.13, 0.15],
    ] as const
  ).entries()) {
    const at = p(
      cx + r + 0.045 * Math.sin(t * 1.3 + i * 3),
      cy + d + 0.02 * Math.sin(t * 1.7 + i),
      0.03 + bob(i),
    );
    g.fillStyle = rgb([20, 26, 22], 0.5);
    g.beginPath();
    g.ellipse(at[0] + bx * 0.2, at[1] + by * 0.9, bx * 1.5, by * 1.1, 0, 0, 7);
    g.fill();
    drawCoal(g, at, wide * 0.034, i + 3);
  }
  // The carrot, afloat.
  const way = -0.4 + 0.24 * Math.sin(t * 1.5) + spin * Math.PI * 2;
  const [mx, my] = [cx - 0.12 + 0.04 * Math.sin(t * 1.1 + 1), cy - 0.1];
  const end = (k: number): V2 => p(mx + Math.cos(way) * k, my + Math.sin(way) * k, 0.035 + bob(4) + 0.012 * k); // prettier-ignore
  const [a, b] = [end(-0.17), end(0.21)];
  g.strokeStyle = 'rgb(16 22 18 / 0.5)';
  draft(g, [[a[0] + 3, a[1] + wide * 0.03], [b[0] + 3, b[1] + wide * 0.03]], wide * 0.05); // prettier-ignore
  drawCarrot(g, a, b, wide * 0.105);
  if (flag > 0) {
    const [fx, fy] = p(cx + MARK[0], cy + MARK[1], 0.02);
    const down = clamp(flag);
    const high = wide * 0.56;
    const shakes = hit > 0 && hit < 9 ? 0.2 * Math.exp(-hit * 5) * Math.sin(hit * 24) : 0;
    // It comes down beside the face, not across it.
    drawGrade(g, [fx + 430 * (1 - down) ** 0.7, fy - (1 - down) * 620], high, t, 0.05 + shakes + 0.3 * (1 - down)); // prettier-ignore
  }
}

/** A long desk before us: its top from `y` to us, `up` high, with drawers in its front. */
export function drawLongDesk(
  g: Pen,
  on: Stage,
  { y, deep, up, half = 1.5 }: { y: number; deep: number; up: number; half?: number },
): void {
  const { p, wide } = on;
  const fat = Math.max(2.4, wide * 0.01);
  const near = y + deep;
  const front = [p(-half, near, up), p(half, near, up), p(half, near, 0), p(-half, near, 0)];
  const wood = g.createLinearGradient(...p(0, near, up), ...p(0, near, 0));
  wood.addColorStop(0, 'rgb(112 66 38)');
  wood.addColorStop(1, 'rgb(38 22 16)');
  shape(g, front, wood);
  for (const [a, b] of [
    [-1.46, -0.52],
    [-0.46, 0.46],
    [0.52, 1.46],
  ] as const) {
    g.strokeStyle = rgb(WOOD, 0.55);
    draft(g, [p(a, near, up - 0.13), p(b, near, up - 0.13), p(b, near, up - 0.42), p(a, near, up - 0.42)], fat * 0.8, { closed: true }); // prettier-ignore
    g.strokeStyle = 'rgb(255 228 184)';
    const mid = (a + b) / 2;
    draft(g, [p(mid - 0.09, near, up - 0.27), p(mid + 0.09, near, up - 0.27)], fat * 2.4);
  }
  const top = [p(-half, y, up), p(half, y, up), p(half, near, up), p(-half, near, up)];
  const lit = g.createLinearGradient(...p(0, y, up), ...p(0, near, up));
  lit.addColorStop(0, 'rgb(104 62 36)');
  lit.addColorStop(1, 'rgb(168 104 60)');
  shape(g, top, lit);
  within(g, top, () => {
    g.strokeStyle = 'rgb(255 206 150 / 0.13)';
    for (let i = 0; i < 9; i++) {
      const d = mix(y, near, (i + 0.5) / 9);
      draft(g, soft([-half, -half / 3, half / 3, half].map((r, k): V2 => p(r, d + 0.02 * Math.sin(k * 2 + i), up)), false, 5), fat); // prettier-ignore
    }
    gleam(g, p(0, mix(y, near, 0.45), up), wide * 0.95, LAMP, 0.42);
  });
  g.strokeStyle = 'rgb(255 222 176)';
  draft(g, [p(-half, near, up - 0.045), p(half, near, up - 0.045)], fat * 0.8);
  draft(g, top, fat, { closed: true });
}

/** Water over the desk's edge: a drop that gathers for a while and falls, then the next. */
export function drawDrip(
  g: Pen,
  on: Stage,
  { x, y, up, falls, first = 0, t }: { x: number; y: number; up: number; falls: number; first?: number; t: number }, // prettier-ignore
): void {
  const { p, wide } = on;
  // A thin way from the tray to the edge.
  const trail = soft([p(x - 0.1, y - 0.24, up), p(x - 0.03, y - 0.13, up), p(x, y, up)], false, 6);
  g.strokeStyle = 'rgb(60 74 66)';
  draft(g, trail, wide * 0.034);
  g.strokeStyle = rgb(WATER, 0.62);
  draft(g, trail, wide * 0.022);
  g.strokeStyle = 'rgb(255 255 252)';
  draft(g, trail.map(([a, b]): V2 => [a - wide * 0.004, b - 1]), wide * 0.005); // prettier-ignore
  const [ex, ey] = p(x, y, up - 0.045);
  const r = wide * 0.042;
  for (const [from, at] of [
    [first, falls],
    [falls + 0.12, falls + 1.35],
  ] as const) {
    const grown = clamp((t - from) / (at - from));
    if (grown <= 0) continue;
    const age = Math.max(0, t - at);
    const y1 = ey + r * (0.4 + 1.1 * grown) + 0.5 * 3300 * age * age;
    if (y1 > 1960) continue;
    drawDrop(g, [ex, y1], r * mix(0.45, 1, grown ** 0.7), age > 0 ? 0.75 : mix(0.4, 1.25, grown));
  }
}

export interface Class {
  readonly who: Pick<Block, 'age' | 'kind' | 'shirt' | 'hair' | 'hat' | 'hatWear' | 'scarf'>;
  /** How far out of the picture they are, 0 to 1. */
  readonly gone: number;
}

/** What is behind each of them at home, all warm. */
const HOMES: readonly Ink[] = [[150, 96, 58], [120, 104, 58], [150, 74, 58], [112, 84, 64], [160, 112, 60], [128, 70, 60], [118, 100, 70], [150, 88, 50], [134, 92, 72]]; // prettier-ignore

/** A laptop on a table: `lean` is how far its lid is open, 0 shut and 1 up. Three rows of faces are in it. */
export function drawLaptop(
  g: Pen,
  on: Stage,
  {
    x,
    y,
    up,
    wide: w,
    high,
    deep,
    open,
    t,
    all,
  }: {
    x: number;
    y: number;
    up: number;
    wide: number;
    high: number;
    deep: number;
    open: number;
    t: number;
    all: readonly Class[];
  },
): void {
  const { p, wide } = on;
  const fat = Math.max(2.4, wide * 0.012);
  const [a, b] = [x - w / 2, x + w / 2];
  // Its lower half: keys, and the light of the screen on them.
  const base = [p(a, y, up + 0.03), p(b, y, up + 0.03), p(b, y + deep, up + 0.03), p(a, y + deep, up + 0.03)]; // prettier-ignore
  shape(g, [p(a, y + deep, up + 0.03), p(b, y + deep, up + 0.03), p(b, y + deep, up - 0.01), p(a, y + deep, up - 0.01)], 'rgb(120 104 94)'); // prettier-ignore
  const metal = g.createLinearGradient(...p(x, y, up), ...p(x, y + deep, up));
  metal.addColorStop(0, `rgb(${[214, 190, 164].map((v) => Math.round(v * mix(0.5, 1, open))).join(' ')})`); // prettier-ignore
  metal.addColorStop(1, 'rgb(150 134 122)');
  shape(g, base, metal);
  g.strokeStyle = 'rgb(255 240 218)';
  draft(g, base, fat, { closed: true });
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 11; i++) {
      const at = (k: number, v: number): V2 => p(mix(a + 0.12, b - 0.12, (i + k) / 11), y + deep * (0.12 + (row + v) * 0.14), up + 0.032); // prettier-ignore
      shape(g, [at(0.1, 0.12), at(0.9, 0.12), at(0.9, 0.86), at(0.1, 0.86)], 'rgb(66 54 50)');
    }
  }
  // Its lid, from its hinges: up and a little back, or down on the keys.
  const angle = mix(Math.PI / 2, -0.2, open);
  const [c, n] = [Math.cos(angle), Math.sin(angle)];
  const at: Face = (u, v) => p(mix(a, b, u), y + 0.01 + n * (1 - v) * high, up + 0.035 + c * (1 - v) * high); // prettier-ignore
  const lid = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  if (open < 0.32) {
    // Nearly shut one sees its back.
    shape(g, lid, 'rgb(164 146 132)');
    g.strokeStyle = 'rgb(255 244 224)';
    draft(g, lid, fat * 1.2, { closed: true });
    // The mark on its back.
    const seen = 1 - open / 0.32;
    g.strokeStyle = rgb([255, 252, 240], seen);
    for (let i = 0; i < 6; i++) {
      const way = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const arm = (k: number, off = 0): V2 => at(0.5 + Math.cos(way + off) * 0.1 * k, 0.5 + Math.sin(way + off) * 0.15 * k); // prettier-ignore
      draft(g, [arm(0), arm(1)], fat * 1.2);
      draft(g, [arm(0.95, 0.4), arm(0.6), arm(0.95, -0.4)], fat);
    }
    return;
  }
  shape(g, lid, 'rgb(30 24 24)');
  g.strokeStyle = 'rgb(255 240 218)';
  draft(g, lid, fat * 1.3, { closed: true });
  all.forEach(({ who, gone }, i) => {
    const [col, row] = [i % 3, Math.floor(i / 3)];
    const [u0, v0] = [0.025 + col * 0.3217, 0.035 + row * 0.316];
    const [u1, v1] = [u0 + 0.307, v0 + 0.297];
    const tile = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
    const [left, right] = [at(u0, (v0 + v1) / 2), at(u1, (v0 + v1) / 2)];
    const [[, top], [, low]] = [at((u0 + u1) / 2, v0), at((u0 + u1) / 2, v1)];
    const [mx, my] = [(left[0] + right[0]) / 2, (top + low) / 2];
    const tall = low - top;
    const home = HOMES[i % HOMES.length] ?? HOMES[0] ?? LAMP;
    const lit = g.createLinearGradient(0, top, 0, low);
    lit.addColorStop(0, rgb(home));
    lit.addColorStop(1, rgb(home.map((v) => Math.round(v * 0.6)) as unknown as Ink));
    shape(g, tile, lit);
    within(g, tile, () => {
      gleam(g, [mx + tall * 0.3, top + tall * 0.2], tall * 1.1, LAMP, 0.4);
      // The chair they sat on.
      g.strokeStyle = 'rgb(48 28 20 / 0.9)';
      const seat = [[-0.3, 0.6], [-0.3, 0.04], [0.3, 0.04], [0.3, 0.6]].map(([k = 0, v = 0]): V2 => [mx + k * tall, my + v * tall]); // prettier-ignore
      draft(g, soft(seat, false, 1), tall * 0.075);
      draft(g, [[mx - 0.3 * tall, my + 0.26 * tall], [mx + 0.3 * tall, my + 0.26 * tall]], tall * 0.06); // prettier-ignore
      if (gone >= 1) return;
      // Up they jump, and out to a side.
      const size = tall * 1.62;
      const side = i % 2 === 0 ? -1 : 1;
      const jump = Math.sin(Math.PI * clamp(gone * 1.6)) * 0.16 * tall;
      const foot: V2 = [mx + side * tall * 1.6 * gone ** 1.6, my + tall * 1.06 - jump];
      const stands = nook(foot, 1, 86);
      drawBlock(g, stands.room, {
        ...who,
        x: 0,
        y: 0,
        size,
        turn: Math.PI / 2 + side * -0.9 * smooth(gone / 0.4),
        cheer: smooth(gone / 0.3),
        mood: gone > 0.02 ? 'smile' : 'flat',
        nod: 0.05 * Math.sin(t * 2.2 + i * 1.7),
        look: 0.16 * Math.sin(t * 1.3 + i * 2.3) * (1 - gone),
      });
    });
    g.strokeStyle = rgb([255, 236, 206], mix(1, 0.6, gone));
    draft(g, tile, fat * 0.75, { closed: true });
  });
}

/** Schools as they stand in a window: warm, or blue once they are closed. */
const OPEN: Ink = [255, 206, 140];
const SHUT: Ink = [127, 212, 255];

/** The county's schools on the snow outside, spread as they really lie, but none before another: 0 to 1. */
export function outside(places: readonly Point[]): Point[] {
  const [xs, ys] = [places.map(([x]) => x), places.map(([, y]) => y)];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const size = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
  let all = places.map(([x, y]): Point => [0.1 + (0.8 * (x - x0)) / size, 0.06 + (0.88 * (y - y0)) / size]); // prettier-ignore
  for (let round = 0; round < 80; round++) {
    all = all.map(([x, y], i) => {
      let [dx, dy] = [0, 0];
      all.forEach(([ox, oy], k) => {
        if (k === i) return;
        const [ax, ay] = [x - ox || (i - k) * 1e-3, (y - oy) * 1.15 || (i - k) * 1e-3];
        const far = Math.hypot(ax, ay);
        if (far >= 0.21) return;
        dx += (ax / far) * (0.21 - far) * 0.3;
        dy += (ay / far) * (0.21 - far) * 0.3;
      });
      return [Math.min(0.94, Math.max(0.06, x + dx)), Math.min(0.97, Math.max(0.03, y + dy))];
    });
  }
  return all;
}

/** A window in the wall at `y` with the county's night in it: `closed` says how far each school is. */
export function drawWindow(
  g: Pen,
  on: Stage,
  { left, right, low, high, y, t }: { left: number; right: number; low: number; high: number; y: number; t: number }, // prettier-ignore
  schools: readonly Point[],
  closed: (i: number) => number,
): void {
  const { p, wide } = on;
  const hole = [p(left, y, low), p(right, y, low), p(right, y, high), p(left, y, high)];
  const [x0, y1] = hole[0] ?? [0, 0];
  const [x1, y0] = hole[2] ?? [1, 1];
  const [w, h] = [x1 - x0, y1 - y0];
  within(g, hole, () => {
    const sky = g.createLinearGradient(0, y0, 0, y1);
    sky.addColorStop(0, 'rgb(10 9 14)');
    sky.addColorStop(0.3, 'rgb(40 32 36)');
    g.fillStyle = sky;
    g.fillRect(x0 - 4, y0 - 4, w + 8, h + 8);
    const hill = (k: number, seed: number): V2[] => soft([0, 0.25, 0.5, 0.75, 1].map((u, i): V2 => [x0 + (u * 1.1 - 0.05) * w, y0 + h * (k + 0.05 * Math.sin(i * 2.1 + seed))]), false, 6); // prettier-ignore
    for (const [k, seed, color] of [
      [0.24, 0.4, 'rgb(66 57 56)'],
      [0.32, 2.2, 'rgb(88 78 74)'],
    ] as const)
      shape(g, [...hill(k, seed), [x1 + 20, y1 + 9], [x0 - 20, y1 + 9]], color);
    const snow = g.createLinearGradient(0, y0 + h * 0.34, 0, y1);
    snow.addColorStop(0, 'rgb(104 93 87)');
    snow.addColorStop(1, 'rgb(142 128 117)');
    shape(g, [...hill(0.4, 4), [x1 + 20, y1 + 9], [x0 - 20, y1 + 9]], snow);
    schools
      .map((at, i) => ({ at, i }))
      .sort((a, b) => a.at[1] - b.at[1])
      .forEach(({ at: [u, v], i }) => {
        const share = closed(i);
        const flare = Math.sin(Math.PI * share);
        const near = mix(0.62, 1.12, v);
        const m = w * 0.066 * near;
        const [sx, sy] = [x0 + u * w, y0 + h * mix(0.42, 0.95, v) - m * 0.36 * flare];
        const color = OPEN.map((c, k) => Math.round(mix(c, SHUT[k] ?? c, share))) as unknown as Ink;
        gleam(g, [sx, sy - m * 0.3], m * mix(1.7, 2.3, Math.max(0.5 * share, flare)), color, mix(0.34, 0.4, share)); // prettier-ignore
        // A house with a white roof and three windows.
        shape(g, [[sx - m * 0.62, sy], [sx + m * 0.62, sy], [sx + m * 0.62, sy - m * 0.62], [sx - m * 0.62, sy - m * 0.62]], rgb(color)); // prettier-ignore
        shape(g, [[sx - m * 0.74, sy - m * 0.58], [sx + m * 0.74, sy - m * 0.58], [sx + m * 0.5, sy - m * 0.92], [sx - m * 0.5, sy - m * 0.92]], 'rgb(255 250 242)'); // prettier-ignore
        for (const k of [-0.38, 0, 0.38])
          shape(g, [[sx + (k - 0.11) * m, sy - m * 0.17], [sx + (k + 0.11) * m, sy - m * 0.17], [sx + (k + 0.11) * m, sy - m * 0.43], [sx + (k - 0.11) * m, sy - m * 0.43]], share > 0.5 ? 'rgb(20 62 92)' : 'rgb(112 56 22)'); // prettier-ignore
      });
    flurry(g, [x0, y0, x1, y1], t, 46, 4.5);
  });
  const mid = (left + right) / 2;
  for (const [fat, color] of [
    [0.07, 'rgb(255 228 188)'],
    [0.045, 'rgb(128 78 46)'],
  ] as const) {
    g.strokeStyle = color;
    draft(g, hole, wide * fat, { closed: true });
    draft(g, [p(mid, y, low), p(mid, y, high)], wide * fat * 0.7);
  }
  const sill = [p(left - 0.09, y + 0.1, low - 0.02), p(right + 0.09, y + 0.1, low - 0.02), p(right + 0.09, y + 0.1, low - 0.09), p(left - 0.09, y + 0.1, low - 0.09)]; // prettier-ignore
  shape(g, sill, 'rgb(168 108 66)');
  g.strokeStyle = 'rgb(255 228 188)';
  draft(g, sill, Math.max(2.4, wide * 0.011), { closed: true });
}

/** The letter's own size, in its own measure. */
export const LETTER = { wide: 1000, high: 700 } as const;
/** Where its three dots stand, across and down, and how large they are. */
export const DOTS = { u: [0.775, 0.83, 0.885], v: 0.462, r: 14 } as const;

/** The letter with its real last words. `dots` says which of its three still stand there. */
export function drawLetter(g: Pen, at: Face, dots: readonly number[], fat = 4): void {
  const edge = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
  const lit = g.createLinearGradient(...at(0.3, 0), ...at(0.6, 1));
  lit.addColorStop(0, 'rgb(240 224 194)');
  lit.addColorStop(1, 'rgb(206 180 142)');
  shape(g, edge, lit);
  g.strokeStyle = 'rgb(255 254 246)';
  draft(g, edge, fat, { closed: true });
  upon(g, at, [LETTER.wide, LETTER.high], () => {
    // What it says above that: lines, as one sees a letter from here.
    g.strokeStyle = 'rgb(168 124 90 / 0.5)';
    for (const [i, far] of [0.86, 0.92, 0.66].entries())
      draft(g, [[90, 74 + i * 50], [90 + 820 * far, 74 + i * 50]], 9); // prettier-ignore
    const color = 'rgb(58 32 22)';
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = color;
    g.letterSpacing = '-3px';
    // As wide as leaves the dots their place.
    g.font = `800 100px ${TYPE}`;
    g.font = `800 ${((660 * 100) / g.measureText('for tomorrow').width).toFixed(1)}px ${TYPE}`;
    g.fillText('for tomorrow', 84, 336);
    g.letterSpacing = '0px';
    word(g, 'go build a snowman.', { x: 500, y: 520, size: 112, wide: 836, color });
    DOTS.u.forEach((u, i) => {
      const much = dots[i] ?? 0;
      if (much <= 0) return;
      g.beginPath();
      g.arc(u * LETTER.wide, DOTS.v * LETTER.high, DOTS.r * much, 0, 7);
      g.fillStyle = color;
      g.fill();
    });
  });
}

/** One mark a year on the board beside a door: how high, in meters. The last one is this year's. */
export const MARKS = [
  { year: '2017', up: 0.96 },
  { year: '2018', up: 1.07 },
  { year: '2019', up: 1.16 },
] as const;

/** The board beside the door, with a pencil's marks on it. `now` is this year's: how high, how far drawn. */
export function drawMarks(
  g: Pen,
  on: Stage,
  { left, right, y, high }: { left: number; right: number; y: number; high: number },
  now: { readonly up: number; readonly drawn: number },
): void {
  const { p, wide } = on;
  const plank = [p(left, y), p(right, y), p(right, y, high), p(left, y, high)];
  const lit = g.createLinearGradient(...p(left, y, 1), ...p(right, y, 1));
  lit.addColorStop(0, 'rgb(190 128 80)');
  lit.addColorStop(1, 'rgb(230 172 116)');
  shape(g, plank, lit);
  g.strokeStyle = 'rgb(255 232 194)';
  draft(g, plank, Math.max(3, wide * 0.014), { closed: true });
  const mark = (up: number, year: string, drawn: number, fat: number): void => {
    if (drawn <= 0) return;
    const [a, b] = [p(left + 0.02, y, up), p(right - 0.02, y, up)];
    g.strokeStyle = 'rgb(70 36 22)';
    draft(g, [a, b], wide * 0.017 * fat, { to: drawn });
    g.save();
    g.globalAlpha *= smooth((drawn - 0.6) / 0.4);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.font = `800 ${(wide * 0.082 * fat).toFixed(1)}px ${TYPE}`;
    g.fillStyle = 'rgb(70 36 22)';
    g.fillText(year, a[0] + wide * 0.012, a[1] - wide * 0.018);
    g.restore();
  };
  for (const { year, up } of MARKS) mark(up, year, 1, 1);
  mark(now.up, '2020', now.drawn, 1.3);
}

/** A pencil on a string: `nail` where that hangs, `way` how far it swings, `long` in pixels. */
export function drawPencilOn(g: Pen, nail: V2, long: number, way: number, size: number): V2 {
  const at = (far: number): V2 => [nail[0] + Math.sin(way) * far, nail[1] + Math.cos(way) * far];
  g.strokeStyle = 'rgb(255 240 214)';
  draft(g, [nail, at(long)], Math.max(2.2, size * 0.035));
  g.fillStyle = 'rgb(255 236 204)';
  g.beginPath();
  g.arc(...nail, size * 0.07, 0, 7);
  g.fill();
  for (const [fat, wood, rubber, lead] of [
    [0.2, 'rgb(255 240 200)', 'rgb(255 206 190)', 'rgb(255 236 214)'],
    [0.13, 'rgb(244 170 44)', 'rgb(222 92 80)', 'rgb(60 38 28)'],
  ] as const)
    for (const [from, to, color] of [
      [0, 0.12, rubber],
      [0.12, 0.86, wood],
      [0.86, 1, lead],
    ] as const) {
      g.strokeStyle = color;
      draft(g, [at(long + from * size), at(long + to * size)], size * fat * (color === lead ? 0.55 : 1)); // prettier-ignore
    }
  return at(long + size);
}

/**
 * What the Olympics leave in a school (town-olympics.ts): a ski jump on its roof and who comes off it,
 * and a room of one's own inside a room, so that a block figure can lean, fly and lie down.
 *
 * Nothing here is a sign of the Games: no rings, no mascot, no name.
 */
import { mix } from './blob.ts';
import type { Pen, V2, V3 } from './blob.ts';
import { WEAR, drawBlock, drawBox } from './block.ts';
import type { Block, Wear } from './block.ts';
import type { Room } from './hen.ts';
import { draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import { blend, ink } from './stand.ts';
import type { RGB } from './stand.ts';

const NIGHT: RGB = [16, 10, 10];
const GLOW: RGB = [255, 240, 214];
export const SNOW: RGB = [236, 230, 220];

/** Three ways that stand square on each other: ahead, aside and up. */
export type Ways = readonly [ahead: V3, aside: V3, up: V3];

/** The ways of what faces `turn` in the room, tipped `ahead` and to its `right` (radians). */
export function waysOf(turn: number, ahead = 0, right = 0): Ways {
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const [ca, na] = [Math.cos(ahead), Math.sin(ahead)];
  const [cr, nr] = [Math.cos(right), Math.sin(right)];
  const front: V3 = [c * ca, n * ca, -na];
  const over: V3 = [c * na, n * na, ca];
  const side: V3 = [-n, c, 0];
  return [
    front,
    [side[0] * cr - over[0] * nr, side[1] * cr - over[1] * nr, side[2] * cr - over[2] * nr],
    [over[0] * cr + side[0] * nr, over[1] * cr + side[1] * nr, over[2] * cr + side[2] * nr],
  ];
}

/** A room inside `room`: its zero is at `at`, and it stands along `ways`. */
export function posed(room: Room, at: V3, [a, b, c]: Ways): Room {
  const { eye } = room;
  const off = [eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]] as const;
  const along = (way: V3): number => off[0] * way[0] + off[1] * way[1] + off[2] * way[2];
  return {
    cast: (x, y, h) =>
      room.cast(
        at[0] + x * a[0] + y * b[0] + h * c[0],
        at[1] + x * a[1] + y * b[1] + h * c[1],
        at[2] + x * a[2] + y * b[2] + h * c[2],
      ),
    eye: [along(a), along(b), along(c)],
  };
}

/** A block from one place of the room to another, `wide` across. */
export function limb(
  g: Pen,
  room: Room,
  from: V3,
  to: V3,
  { wide, wear, like, bright = false }: { wide: number; wear: Wear | RGB; like: number; bright?: boolean }, // prettier-ignore
): void {
  const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
  const long = Math.hypot(...way) || 1;
  const up: V3 = [way[0] / long, way[1] / long, way[2] / long];
  const flat = Math.hypot(up[0], up[1]);
  // Any two ways square on it will do: the block is as wide as it is deep.
  const front: V3 =
    flat < 1e-3 ? [0, up[2] > 0 ? 1 : -1, 0] : [(-up[0] * up[2]) / flat, (-up[1] * up[2]) / flat, flat]; // prettier-ignore
  const aside: V3 = [
    up[1] * front[2] - up[2] * front[1],
    up[2] * front[0] - up[0] * front[2],
    up[0] * front[1] - up[1] * front[0],
  ];
  drawBox(g, posed(room, from, [front, aside, up]), { x: 0, y: 0, size: [wide, wide, long], turn: 0, wear, bright }, like); // prettier-ignore
}

/** A band of cloth through `points` of the room, `wide` picture pixels. */
export function ribbon(g: Pen, room: Room, points: readonly V3[], wide: number, wear: RGB): void {
  const line = points.map((at): V2 => {
    const [x, y] = room.cast(...at);
    return [x, y];
  });
  g.strokeStyle = ink(blend(wear, GLOW, 0.5));
  draft(g, line, wide + Math.max(2, wide * 0.24));
  g.strokeStyle = ink(blend(NIGHT, wear, 0.78));
  draft(g, line, wide * 0.72);
}

export interface Jumper {
  /** Where the feet are in the room, which way they go there, and how tall: the room's pixels. */
  readonly at: V3;
  readonly turn: number;
  readonly size: number;
  /** How far the body lies ahead over the skis, and how far their tips are up (radians). */
  readonly lean: number;
  readonly tips: number;
  readonly who: Omit<Block, 'x' | 'y' | 'size' | 'turn'>;
  readonly skis: Wear;
  /** How hard the wind pulls at the scarf, 0 to 1. */
  readonly wind: number;
  /** The scarf stands straight behind them. */
  readonly straight?: boolean;
  readonly t: number;
}

/** Somebody on two long skis: in the air they lie on them, on the snow they stand. */
export function drawJumper(
  g: Pen,
  room: Room,
  { at, turn, size, lean, tips, who, skis, wind, t, straight = false }: Jumper,
): void {
  const board = posed(room, at, waysOf(turn, -tips));
  const wear = WEAR[skis];
  const [ax] = room.cast(at[0], at[1], at[2]);
  const [bx] = room.cast(at[0] + size, at[1], at[2]);
  const unit = Math.abs(bx - ax);
  for (const side of [-0.13, 0.13]) {
    const size_: V3 = [1.34 * size, 0.115 * size, 0.035 * size];
    drawBox(g, board, { x: 0.1 * size, y: side * size, up: -0.035 * size, size: size_, turn: 0, wear, bright: true }, size); // prettier-ignore
    // The tips are bent up.
    const [x, y, z] = [0.76 * size, side * size, -0.02 * size];
    limb(g, board, [x, y, z], [x + 0.2 * size, y, z + 0.1 * size], { wide: 0.1 * size, wear, like: size, bright: true }); // prettier-ignore
  }
  // He stands on them; his own small shadow is left behind in the air.
  const LIFT = 0.62;
  const ways = waysOf(turn, lean);
  const [, , up] = ways;
  const foot: V3 = [
    at[0] - up[0] * LIFT * size,
    at[1] - up[1] * LIFT * size,
    at[2] - up[2] * LIFT * size,
  ];
  const own = posed(room, foot, ways);
  const { scarf, ...rest } = who;
  if (scarf !== undefined && wind > 0) {
    const tail = Array.from({ length: 9 }, (_, i): V3 => {
      const k = i / 8;
      const wave = (straight ? 0.035 : 0.1) * k * Math.sin(t * 15 - k * 7);
      return [
        (-0.08 - 0.5 * k * wind) * size,
        (0.02 + 0.6 * wave) * size,
        (LIFT + 0.68 + (straight ? 0.3 : 0.12) * k * wind + wave) * size,
      ];
    });
    ribbon(g, own, tail, 0.11 * unit, WEAR[scarf]);
  }
  drawBlock(g, own, { ...rest, ...(scarf === undefined ? {} : { scarf }), x: 0, y: 0, size, turn: 0, hop: LIFT }); // prettier-ignore
}

/** The jump: its way down from the top to where it ends, in meters along it and up. */
export const JUMP = { top: -84, table: 20, high: 84, low: 32, half: 9, land: 142 } as const;

/** How high the jump's floor is `s` meters along it. */
export const floorAt = (s: number): number => {
  const u = clamp((s - JUMP.top) / (JUMP.table - JUMP.top));
  // Steep at the top, nearly level where it lets go of them.
  return mix(JUMP.high, JUMP.low, 1 - (1 - u) ** 1.75);
};
/** How high somebody is `s` meters along: on the floor, then in the air, then on the ground. */
export const flightAt = (s: number): number => {
  if (s <= JUMP.table) return floorAt(s);
  const u = (s - JUMP.table) / (JUMP.land - JUMP.table);
  return u >= 1 ? 0 : JUMP.low * (1 - u) + 74 * u * (1 - u) * (1 - 0.35 * u);
};

/** The jump on a stage, going `way` there, on legs that stand `base` meters up. */
export function drawJump(
  g: Pen,
  on: Stage,
  { way, base, t }: { way: number; base: number; t: number },
): void {
  const [c, n] = [Math.cos(way), Math.sin(way)];
  const at = (s: number, aside: number, up: number): V2 =>
    on.p(s * c - aside * n, s * n + aside * c, up);
  const { top, table, half } = JUMP;
  const thin = Math.max(2, on.wide * 0.85);
  const legs = 8;
  for (const side of [-half, half]) {
    const near = side > 0;
    const many = Array.from({ length: legs }, (_, i) => mix(top + 3, table - 3, i / (legs - 1)));
    g.strokeStyle = `rgb(255 206 140 / ${near ? '0.95' : '0.42'})`;
    many.forEach((s, i) => {
      draft(g, [at(s, side, base), at(s, side, floorAt(s) - 2)], thin * (near ? 1.5 : 1));
      const next = many[i + 1];
      if (next === undefined) return;
      // One cross brace a field, and a bar at half its height.
      const [h0, h1] = [floorAt(s) - 2, floorAt(next) - 2];
      const rows = Math.max(1, Math.round((h1 - base) / 24));
      for (let row = 0; row < rows; row++) {
        const [a, b] = [row / rows, (row + 1) / rows];
        draft(g, [at(s, side, mix(base, h0, a)), at(next, side, mix(base, h1, b))], thin * 0.8);
        draft(g, [at(next, side, mix(base, h1, a)), at(s, side, mix(base, h0, b))], thin * 0.8);
        if (row > 0) draft(g, [at(s, side, mix(base, h0, a)), at(next, side, mix(base, h1, a))], thin * 0.8); // prettier-ignore
      }
    });
  }
  const steps = Array.from({ length: 27 }, (_, i) => mix(top - 8, table, i / 26));
  const edge = (side: number, up = 0): V2[] => steps.map((s) => at(s, side, floorAt(s) + up));
  // Its side towards us, then the snow on it.
  shape(g, [...edge(half), ...edge(half, -5).reverse()], 'rgb(116 72 40)');
  g.strokeStyle = 'rgb(255 214 156)';
  draft(g, edge(half, -5), thin * 1.2);
  const [x0, y0] = at(top, 0, JUMP.high);
  const [x1, y1] = at(table, 0, JUMP.low);
  const lit = g.createLinearGradient(x0, y0, x1, y1);
  lit.addColorStop(0, ink([150, 140, 128]));
  lit.addColorStop(1, ink([246, 240, 230]));
  shape(g, [...edge(-half), ...edge(half).reverse()], lit);
  g.strokeStyle = 'rgb(120 108 96 / 0.85)';
  for (const side of [-0.3, 0.3]) draft(g, edge(half * side), thin * 0.9);
  g.strokeStyle = 'rgb(255 244 224)';
  for (const side of [-half, half]) draft(g, edge(side), thin * 1.7);
  const lip = [at(table, -half, JUMP.low), at(table, half, JUMP.low)];
  g.strokeStyle = 'rgb(255 96 74)';
  draft(g, lip, thin * 2.6);
  // Lamps along both edges: a light runs down them, ahead of whoever comes next.
  for (let i = 0; i < 9; i++) {
    const s = mix(top, table - 4, i / 8);
    const glow = 0.62 + 0.38 * Math.sin(t * 5 - i * 0.7);
    for (const side of [-half, half]) {
      const [x, y] = at(s, side, floorAt(s) + 1.5);
      gleam(g, [x, y], on.wide * 9, [255, 214, 150], 0.5 * glow);
      g.beginPath();
      g.arc(x, y, on.wide * 1.5, 0, 7);
      g.fillStyle = 'rgb(255 236 196)';
      g.fill();
    }
  }
}

/** Snow thrown up where somebody lands, `age` seconds ago, around a place of the stage. */
export function drawPuff(g: Pen, on: Stage, [x, y]: V2, age: number, size: number): void {
  if (age <= 0 || age > 0.9) return;
  const out = 1 - (1 - age / 0.9) ** 2.4;
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + i;
    const far = size * out * (0.45 + 0.55 * ((i * 0.618) % 1));
    const up = size * 0.55 * Math.sin(Math.PI * Math.min(1, age / 0.62)) * ((i * 0.382) % 1);
    const [px, py] = on.p(x + Math.cos(a) * far, y + Math.sin(a) * far * 0.8, up);
    const r = on.wide * size * mix(0.13, 0.05, age / 0.9) * (0.6 + 0.7 * ((i * 0.757) % 1));
    const soft = g.createRadialGradient(px, py, 0, px, py, r);
    const much = 0.85 * (1 - smooth((age - 0.25) / 0.65));
    soft.addColorStop(0, ink(SNOW, much));
    soft.addColorStop(0.5, ink(SNOW, much * 0.7));
    soft.addColorStop(1, ink(SNOW, 0));
    g.fillStyle = soft;
    g.fillRect(px - r, py - r, r * 2, r * 2);
  }
}

/** The dark mountains around the town, far off at the top of the picture: snow on them holds a little light. */
export function drawRidges(g: CanvasRenderingContext2D, foot: number, much = 1): void {
  g.save();
  g.globalAlpha *= much;
  for (const [i, base, high, light] of [
    [0, foot - 90, 230, 0.16],
    [1, foot - 20, 170, 0.26],
  ] as const) {
    // Peaks, and smaller ones on their sides.
    const tent = (u: number): number => 1 - Math.abs(((((u % 1) + 1) % 1) - 0.5) * 2);
    const line: V2[] = [];
    for (let x = -20; x <= 1100; x += 4) {
      const u = x / 1080 + i * 0.37;
      const hill =
        0.12 + 0.52 * tent(u * 1.9) + 0.2 * tent(u * 4.3 + 0.3) + 0.1 * tent(u * 9.7) + 0.05 * tent(u * 23 + 0.6); // prettier-ignore
      line.push([x, base - high * hill]);
    }
    const fall = g.createLinearGradient(0, base - high, 0, base + 40);
    fall.addColorStop(0, ink([30, 31, 38]));
    fall.addColorStop(0.7, ink([11, 12, 16]));
    fall.addColorStop(1, ink([5, 6, 8], 0));
    shape(g, [...line, [1100, base + 40], [-20, base + 40]], fall);
    g.strokeStyle = `rgb(255 240 214 / ${String(light)})`;
    draft(g, line, 7);
    g.strokeStyle = `rgb(255 244 224 / ${String(light * 2)})`;
    draft(g, line, 2.5);
  }
  g.restore();
}

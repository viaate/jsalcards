/**
 * The things of the quake that was announced and stayed away (town-quake.ts): a school that hops like
 * a washing machine and its neighbors that do not, the letter board before it, hard hats, a slice of
 * pizza, the coin that falls on neither side, and a burger torn in a zigzag. All warm: blue is only
 * for a school that closed, and for the name.
 */
import { band } from './strokes.ts';
import { rgb } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import type { Block } from './block.ts';
import { chance, draft, gleam, shape } from './light.ts';
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';
import type { Put } from './sweets.ts';

const TYPE = "'Geist Variable'";
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const EDGE = 'rgb(255 224 172)';
const turned = (points: readonly V2[]): number =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] ?? [x, y];
    return sum + x * ny - nx * y;
  }, 0);

/** Something that gets up on each beat: 0 to 1 and back within `long` beats, `beats` since the first one. */
export const hopAt = (beats: number, long = 0.62): number => {
  const f = (beats - Math.floor(beats)) / long;
  return beats < 0 || f >= 1 ? 0 : Math.sin(Math.PI * f) ** 1.25;
};
/** How far it is pressed down just after: 0 to 1. */
export const pressAt = (beats: number, long = 0.62): number => {
  const f = beats - Math.floor(beats) - long;
  return beats < 0 || f <= 0 ? 0 : Math.sin(Math.PI * clamp(f / (1 - long))) ** 2;
};

/** `put` with what stands on it rocked by `turn` (radians) about its foot, `up` off the ground, and pressed down. */
export const rocked =
  (put: Put, { up = 0, turn = 0, press = 0, half = 1 }): Put =>
  (right, down, high) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const foot = turn === 0 ? 0 : Math.sign(turn) * half;
    const [x, z] = [right * (1 + 0.5 * press) - foot, high * (1 - press)];
    return put(foot + x * c + z * s, down, up - x * s + z * c);
  };

/** A side of something, drawn when it looks at us: its corners run around it as we see it. */
function side(
  g: Pen,
  put: Put,
  corners: readonly V3[],
  fill: string | CanvasGradient,
  line = 0,
): boolean {
  const seen = corners.map(([x, y, z]) => put(x, y, z));
  if (turned(seen) <= 0) return false;
  shape(g, seen, fill);
  if (line > 0) {
    g.strokeStyle = EDGE;
    draft(g, seen, line, { closed: true });
  }
  return true;
}

const BRICK = { front: 'rgb(132 78 46)', side: 'rgb(74 45 30)', top: 'rgb(98 66 44)' } as const;
const GLASS = 'rgb(255 234 184)';

/** A school of light, two meters wide before it is made larger: two wings, a gable with a clock, a double door. */
export function drawQuakeSchool(g: Pen, put: Put, line: number): void {
  const pane = (x0: number, x1: number, y: number, low: number, top: number): void => {
    side(g, put, [[x0, y, top], [x1, y, top], [x1, y, low], [x0, y, low]], GLASS); // prettier-ignore
  };
  const wing = (from: number, to: number): void => {
    const [back, front, high] = [-0.3, 0.22, 0.5];
    side(g, put, [[from, back, high], [from, front, high], [from, front, 0], [from, back, 0]], BRICK.side, line); // prettier-ignore
    side(g, put, [[to, front, high], [to, back, high], [to, back, 0], [to, front, 0]], BRICK.side, line); // prettier-ignore
    side(g, put, [[from, back, high], [to, back, high], [to, front, high], [from, front, high]], BRICK.top, line); // prettier-ignore
    side(g, put, [[from, front, high], [to, front, high], [to, front, 0], [from, front, 0]], BRICK.front, line); // prettier-ignore
    // A band of pale stone under the roof, and two rows of windows.
    side(g, put, [[from, front, high], [to, front, high], [to, front, high - 0.045], [from, front, high - 0.045]], 'rgb(214 160 106)'); // prettier-ignore
    const wide = (to - from) / 4;
    for (let i = 0; i < 4; i++) {
      const [a, b] = [from + wide * (i + 0.22), from + wide * (i + 0.8)];
      pane(a, b, front, 0.29, 0.415);
      pane(a, b, front, 0.075, 0.2);
    }
  };
  wing(-1, -0.3);
  wing(0.3, 1);
  const [half, back, front, eaves, top] = [0.32, -0.32, 0.32, 0.56, 0.84];
  side(g, put, [[-half, back, eaves], [-half, front, eaves], [-half, front, 0], [-half, back, 0]], BRICK.side, line); // prettier-ignore
  side(g, put, [[half, front, eaves], [half, back, eaves], [half, back, 0], [half, front, 0]], BRICK.side, line); // prettier-ignore
  side(g, put, [[-half - 0.03, back, eaves], [0, back, top], [0, front + 0.03, top], [-half - 0.03, front + 0.03, eaves]], 'rgb(120 82 54)', line); // prettier-ignore
  side(g, put, [[0, back, top], [half + 0.03, back, eaves], [half + 0.03, front + 0.03, eaves], [0, front + 0.03, top]], 'rgb(86 58 40)', line); // prettier-ignore
  side(g, put, [[-half, front, eaves], [0, front, top - 0.03], [half, front, eaves], [half, front, 0], [-half, front, 0]], 'rgb(150 90 54)', line); // prettier-ignore
  for (const x of [-0.2, 0.2]) pane(x - 0.065, x + 0.065, front, 0.33, 0.47);
  // The door, its two leaves, and two steps before it.
  side(g, put, [[-0.13, front, 0.29], [0.13, front, 0.29], [0.13, front, 0], [-0.13, front, 0]], 'rgb(255 214 140)', line); // prettier-ignore
  g.strokeStyle = 'rgb(120 66 34)';
  draft(g, [put(0, front, 0.29), put(0, front, 0)], line * 1.2);
  side(g, put, [[-0.19, front, 0.035], [0.19, front, 0.035], [0.19, front + 0.09, 0.035], [-0.19, front + 0.09, 0.035]], 'rgb(196 150 104)', line * 0.6); // prettier-ignore
  side(g, put, [[-0.19, front + 0.09, 0.035], [0.19, front + 0.09, 0.035], [0.19, front + 0.09, 0], [-0.19, front + 0.09, 0]], 'rgb(120 84 56)', line * 0.6); // prettier-ignore
  // The clock in the gable: ten to eight, before the bell.
  const [cx, cy] = put(0, front, 0.625);
  const wide = Math.abs(put(0.085, front, 0.625)[0] - cx);
  const high = Math.abs(put(0, front, 0.71)[1] - cy);
  g.beginPath();
  g.ellipse(cx, cy, wide, high, 0, 0, 7);
  g.fillStyle = 'rgb(255 244 218)';
  g.fill();
  g.strokeStyle = EDGE;
  g.lineWidth = line;
  g.stroke();
  g.strokeStyle = 'rgb(66 38 24)';
  for (const [hour, long] of [
    [7.83, 0.46],
    [10, 0.72],
  ] as const) {
    const a = (hour / 12) * Math.PI * 2;
    draft(g, [[cx, cy], [cx + Math.sin(a) * wide * long, cy - Math.cos(a) * high * long]], line * 0.9); // prettier-ignore
  }
}

/** A small house of the neighbors, two meters wide before it is made larger: it stands still. */
export function drawNeighbor(g: Pen, put: Put, seed: number, line: number): void {
  const [back, front, eaves, top] = [-0.8, 0.7, 0.86, 1.5];
  const wood = seed % 2 === 0 ? 'rgb(62 57 60)' : 'rgb(72 60 52)';
  side(g, put, [[-1, back, eaves], [-1, front, eaves], [-1, front, 0], [-1, back, 0]], 'rgb(38 36 40)', line); // prettier-ignore
  side(g, put, [[1, front, eaves], [1, back, eaves], [1, back, 0], [1, front, 0]], 'rgb(38 36 40)', line); // prettier-ignore
  side(g, put, [[-1.12, back, eaves], [0, back, top], [0, front + 0.1, top], [-1.12, front + 0.1, eaves]], 'rgb(50 47 52)', line); // prettier-ignore
  side(g, put, [[0, back, top], [1.12, back, eaves], [1.12, front + 0.1, eaves], [0, front + 0.1, top]], 'rgb(36 34 39)', line); // prettier-ignore
  side(g, put, [[-1, front, eaves], [0, front, top - 0.08], [1, front, eaves], [1, front, 0], [-1, front, 0]], wood, line); // prettier-ignore
  const lit = (x0: number, x1: number, low: number, high: number, on: boolean): void => {
    side(g, put, [[x0, front, high], [x1, front, high], [x1, front, low], [x0, front, low]], on ? 'rgb(255 208 132)' : 'rgb(30 27 30)', line * 0.6); // prettier-ignore
  };
  lit(-0.72, -0.24, 0.3, 0.7, seed % 3 !== 0);
  lit(0.22, 0.66, 0, 0.66, false);
  lit(-0.2, 0.2, 0.9, 1.16, seed % 3 === 0);
}

/**
 * The far end of a small town behind a stage: two rows of low houses with some light in them, and the
 * poles of its one street. It slides by as the camera turns (`bearing`, in degrees).
 */
export function drawLowTown(g: Pen, bearing: number): void {
  for (const [row, { foot, half, wide, slide, clear }] of [
    { foot: 742, half: 47, wide: 142, slide: 17, clear: 0.5 },
    { foot: 806, half: 66, wide: 206, slide: 24, clear: 0.9 },
  ].entries()) {
    const shift = bearing * slide + 5000;
    const first = Math.floor(shift / wide) - 1;
    const all = Array.from({ length: Math.ceil(1080 / wide) + 3 }, (_, k) => first + k);
    g.save();
    g.globalAlpha *= clear;
    if (row === 1) {
      // The poles stand behind the near row, and their wires hang from one to the next.
      const top = foot - 150;
      const at = (i: number): number => i * wide - shift - 16;
      g.strokeStyle = 'rgb(150 130 108 / 0.55)';
      for (const i of all) {
        draft(g, [[at(i), foot - 6], [at(i), top]], 5); // prettier-ignore
        draft(g, [[at(i) - 20, top + 14], [at(i) + 20, top + 14]], 4); // prettier-ignore
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(at(i), top + 13);
        g.quadraticCurveTo(at(i) + wide / 2, top + 36, at(i + 1), top + 13);
        g.stroke();
      }
    }
    for (const i of all) {
      const s = half * (0.86 + 0.28 * chance(i, row + 21));
      const x = i * wide - shift + wide * (0.5 + 0.16 * (chance(i, row + 23) - 0.5));
      const put: Put = (right, down, up) => [x + right * s + down * s * 0.1, foot + down * s * 0.16 - up * s]; // prettier-ignore
      drawNeighbor(g, put, Math.floor(chance(i, row + 25) * 60), 2.4);
    }
    g.restore();
  }
}

/** The ball on the lawn, `r` pixels wide around `at`, turned by `spin`. */
export function drawBall(g: Pen, [x, y]: V2, r: number, spin: number, press = 0): void {
  g.save();
  g.translate(x, y + r * press * 0.22);
  g.scale(1 + press * 0.14, 1 - press * 0.22);
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  const lit = g.createRadialGradient(-r * 0.35, -r * 0.4, 0, 0, 0, r * 1.2);
  lit.addColorStop(0, 'rgb(255 176 104)');
  lit.addColorStop(1, 'rgb(206 98 34)');
  g.fillStyle = lit;
  g.fill();
  g.save();
  g.clip();
  g.rotate(spin);
  // Two seams that bow away from each other: a straight bar on red would be a road sign.
  g.strokeStyle = 'rgb(255 238 206)';
  g.lineWidth = r * 0.17;
  for (const way of [-1, 1]) {
    g.beginPath();
    g.arc(way * r * 1.16, 0, r * 0.86, 0, 7);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = EDGE;
  g.lineWidth = Math.max(2, r * 0.11);
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.stroke();
  g.restore();
}

/** One letter of the board: how far it is from its place, how it hangs, and what color it is. */
export interface Tile {
  readonly letter: string;
  readonly x?: number;
  readonly y?: number;
  readonly turn?: number;
  readonly grown?: number;
  readonly color?: string;
}
export const tilesOf = (text: string): Tile[] => Array.from(text, (letter) => ({ letter }));

/** How wide a letter of the board is, in heights of its type. */
const wideOf = (letter: string): number => (letter === ' ' ? 0.4 : letter === 'I' ? 0.36 : letter === ':' ? 0.34 : /[MW]/.test(letter) ? 0.9 : /[EFL]/.test(letter) ? 0.62 : 0.72); // prettier-ignore

/**
 * The letter board before the school: a lit panel with rails, its letters hung in one by one, on two
 * posts. `x`, `top` and `wide` are the case's in the picture. A row's letters keep their places when
 * one of them is gone.
 */
export function drawLetterBoard(
  g: Pen,
  {
    x,
    top,
    wide,
    rows,
    posts = 0,
    turn = 0,
    head: headed = true,
    grown = 1,
    light = 1,
  }: {
    x: number;
    top: number;
    wide: number;
    /** What hangs in each row; rows drawn on top of each other start with the same number. */
    rows: readonly { readonly row: number; readonly tiles: readonly Tile[] }[];
    /** How long its posts are under the case. */
    posts?: number;
    /** How far it swings on what it hangs from, and whether it has its head with SCHOOL on it. */
    turn?: number;
    head?: boolean;
    grown?: number;
    light?: number;
  },
): number {
  const k = wide / 700;
  const [head, line, pad] = [(headed ? 62 : 20) * k, 122 * k, 20 * k];
  const high = head + line * 2 + pad * 2;
  if (light <= 0 || grown <= 0) return high;
  g.save();
  g.globalAlpha *= clamp(light);
  g.translate(x, top);
  g.rotate(turn);
  g.translate(0, high);
  g.scale(grown, grown);
  g.translate(0, -high);
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  for (const way of posts > 0 ? [-1, 1] : []) {
    g.beginPath();
    g.roundRect(way * wide * 0.36 - 12 * k, high - 8 * k, 24 * k, posts + 8 * k, 5 * k);
    g.fillStyle = '#3a2a1e';
    g.fill();
    g.strokeStyle = EDGE;
    g.lineWidth = 4 * k;
    g.stroke();
  }
  g.beginPath();
  g.roundRect(-wide / 2, 0, wide, high, 26 * k);
  g.fillStyle = '#2a1a11';
  g.fill();
  g.strokeStyle = EDGE;
  g.lineWidth = 7 * k;
  g.stroke();
  if (headed) {
    g.font = `800 ${(42 * k).toFixed(1)}px ${TYPE}`;
    g.letterSpacing = `${(7 * k).toFixed(1)}px`;
    g.fillStyle = '#ffd88f';
    g.fillText('SCHOOL', 3.5 * k, head * 0.79);
    g.letterSpacing = '0px';
    // Small lamps along its head.
    for (const way of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.arc(way * (150 + i * 48) * k, head * 0.56, 7 * k, 0, 7);
        g.fillStyle = 'rgb(255 232 178)';
        g.fill();
      }
    }
  }
  const [left, up, w, h] = [-wide / 2 + pad, head, wide - pad * 2, line * 2 + pad];
  const lit = g.createLinearGradient(0, up, 0, up + h);
  lit.addColorStop(0, 'rgb(255 246 224)');
  lit.addColorStop(0.5, 'rgb(250 232 196)');
  lit.addColorStop(1, 'rgb(232 206 160)');
  g.beginPath();
  g.roundRect(left, up, w, h, 10 * k);
  g.fillStyle = lit;
  g.fill();
  g.save();
  g.clip();
  // The rails the letters hang on.
  for (const row of [0, 1]) {
    const y = up + pad / 2 + line * row;
    g.fillStyle = 'rgb(150 116 78 / 0.5)';
    g.fillRect(left, y + 11 * k, w, 4 * k);
    g.fillRect(left, y + line - 9 * k, w, 4 * k);
  }
  g.restore();
  for (const { row, tiles } of rows) {
    const size = Math.min(118 * k, (w * 0.95) / tiles.reduce((sum, { letter }) => sum + wideOf(letter), 0)); // prettier-ignore
    const long = tiles.reduce((sum, { letter }) => sum + wideOf(letter) * size, 0);
    const base = up + pad / 2 + line * (row + 0.5) + size * 0.36;
    let at = -long / 2;
    g.font = `800 ${size.toFixed(1)}px ${TYPE}`;
    tiles.forEach((tile, i) => {
      const own = wideOf(tile.letter) * size;
      const { x: dx = 0, y: dy = 0, turn = 0, grown: large = 1, color = '#21130c' } = tile;
      const middle = at + own / 2;
      at += own;
      if (tile.letter === ' ' || large <= 0) return;
      g.save();
      // By hand: none hangs quite like the next. It hangs by its upper left corner.
      const loose = 0.03 * (chance(i, 5) - 0.5);
      g.translate(middle + dx - own * 0.4, base + dy - size * 0.7 + 3 * k * (chance(i, 9) - 0.5));
      g.rotate(turn + loose);
      g.translate(own * 0.4, size * 0.7);
      g.translate(0, -size * 0.36);
      g.scale(large, large);
      g.fillStyle = color;
      g.fillText(tile.letter, 0, size * 0.36);
      g.restore();
    });
  }
  g.restore();
  return high;
}

/** A place on a child's head: ahead of its middle, to their left, and up from the neck, in their height. */
export type OnHead = (ahead: number, aside: number, up: number) => V2;

/** Where the head of a child of blocks is (block.ts): what is worn on it goes with it. */
export function headOf(room: Room, who: Block): OnHead {
  const { look = 0, nod = 0, tilt = 0, shrug = 0, hop = 0, x, y, size, turn } = who;
  const lean = who.lean ?? 0;
  const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const up: V3 = [Math.sin(lean), 0, Math.cos(lean)];
  const front: V3 = [Math.cos(lean), 0, -Math.sin(lean)];
  const o: V3 = [0, 0, 0];
  let ahead = add(add(o, front, Math.cos(look)), [0, 1, 0], Math.sin(look));
  let aside = add(add(o, front, -Math.sin(look)), [0, 1, 0], Math.cos(look));
  let over = up;
  [ahead, over] = [
    add(add(o, ahead, Math.cos(nod)), over, -Math.sin(nod)),
    add(add(o, over, Math.cos(nod)), ahead, Math.sin(nod)),
  ];
  [aside, over] = [
    add(add(o, aside, Math.cos(tilt)), over, -Math.sin(tilt)),
    add(add(o, over, Math.cos(tilt)), aside, Math.sin(tilt)),
  ];
  const neck = add(add([0, 0, 0.27], front, 0.005), up, 0.3 + 0.022 - 0.02 * shrug);
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  return (f, l, u) => {
    const [pf, pl, pu] = add(add(add(neck, ahead, f), aside, l), over, u);
    const [px, py] = room.cast(
      x + (pf * c + pl * n) * size,
      y + (pf * n - pl * c) * size,
      (pu + hop) * size,
    );
    return [px, py];
  };
}

export const YELLOW: Ink = [255, 205, 74];
export const ORANGE: Ink = [255, 138, 70];
/** Where a hat sits on the head, and how far above the one below a second sits. */
export const HAT = { sits: 0.265, stacks: 0.118 } as const;

/** A hard hat with its ridge and its brim, on a head or in the air: `up` is where its brim is. */
export function drawHardHat(g: Pen, at: OnHead, up: number, color: Ink, unit: number): void {
  const blend = (to: Ink, k: number): Ink => [mix(color[0], to[0], k), mix(color[1], to[1], k), mix(color[2], to[2], k)]; // prettier-ignore
  // Its back is behind the head: seen from a little below, it would lie over the face.
  const round = (half: V2, high: number, ahead = 0, all = false): V2[] =>
    Array.from({ length: 41 }, (_, i) => {
      const a = all ? (i / 40) * Math.PI * 2 : (i / 40 - 0.5) * Math.PI;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const k = (Math.abs(c) ** 3 + Math.abs(s) ** 3) ** (-1 / 3);
      return at(ahead + c * k * half[0], s * k * half[1], up + high);
    });
  const line = rgb(blend([255, 240, 214], 0.55));
  const fat = Math.max(1.6, unit * 0.0105);
  const [f, l, high] = [0.202, 0.224, 0.215];
  const grow = (v: number): number => (1 - v ** 2.5) ** (1 / 2.5);
  g.save();
  g.lineJoin = 'round';
  const brim = band([...round([0.246, 0.25], 0, 0.028), ...round([0.246, 0.25], 0.024, 0.028)]);
  shape(g, brim, rgb(blend([60, 26, 10], 0.34)));
  g.strokeStyle = line;
  draft(g, brim, fat, { closed: true });
  const dome = band(Array.from({ length: 12 }, (_, i) => round([f * grow(i / 11), l * grow(i / 11)], 0.02 + (high * i) / 11, 0, i > 4)).flat()); // prettier-ignore
  const [xs, ys] = [dome.map(([x]) => x), dome.map(([, y]) => y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const lit = g.createLinearGradient(x0, y0, mix(x0, x1, 0.75), y1);
  lit.addColorStop(0, rgb(blend([255, 255, 240], 0.42)));
  lit.addColorStop(0.4, rgb(color));
  lit.addColorStop(1, rgb(blend([70, 26, 8], 0.5)));
  shape(g, dome, lit);
  draft(g, dome, fat, { closed: true });
  // The ridge over the middle, and a rib on each side of it.
  const over = (aside: number, more: number): V2[] =>
    Array.from({ length: 13 }, (_, i) => {
      const v = i / 12;
      return at(f * grow(v) * 1.02, aside * mix(1, 0.8, v), up + 0.02 + high * v * (1 + more));
    });
  shape(g, [...over(-0.046, 0.06), ...over(0.046, 0.06).reverse()], rgb(blend([255, 252, 230], 0.3))); // prettier-ignore
  draft(g, [...over(-0.046, 0.06), ...over(0.046, 0.06).reverse()], fat * 0.7);
  g.strokeStyle = rgb(blend([90, 40, 10], 0.45), 0.8);
  for (const way of [-0.128, 0.128]) draft(g, over(way, 0).slice(2, 11), fat * 0.8);
  g.restore();
}

const CHEESE = { top: 'rgb(255 206 92)', dark: 'rgb(222 140 44)', line: 'rgb(255 236 176)' } as const; // prettier-ignore

/** A string of cheese between two places, hanging down by `sag` pixels, thinner in its middle. */
export function drawString(g: Pen, a: V2, b: V2, wide: number, sag: number): void {
  const steps = 22;
  const left: V2[] = [];
  const right: V2[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const x = mix(a[0], b[0], f);
    const y = mix(a[1], b[1], f) + sag * 4 * f * (1 - f);
    const w = (wide / 2) * (0.3 + 0.7 * Math.abs(2 * f - 1) ** 1.7);
    left.push([x, y - w]);
    right.push([x, y + w]);
  }
  const all = [...left, ...right.reverse()];
  g.strokeStyle = CHEESE.dark;
  draft(g, all, Math.max(2, wide * 0.09), { closed: true });
  shape(g, all, CHEESE.top);
}

/**
 * A slice of pizza lying on a table, its crust to our left and its point to our right: the zero of
 * `put` is its middle, and it is 1 long.
 */
export function drawSlice(g: Pen, put: Put): void {
  const thick = 0.05;
  const at = (x: number, y: number, z = thick): V2 => put(x, y, z);
  const edge = (way: number, f: number): V2 => {
    const x = mix(-0.4, 0.52, f);
    return [x, way * mix(0.4, 0.0, f) + way * 0.012 * Math.sin(f * 23 + way)];
  };
  const steps = Array.from({ length: 21 }, (_, i) => i / 20);
  const near = steps.map((f) => edge(1, f));
  const far = steps.map((f) => edge(-1, f));
  const top = [...far, ...[...near].reverse()].map(([x, y]) => at(x, y));
  // Its cut side towards us, with cheese running down over it.
  const run = near.map(([x, y], i) => at(x, y, thick * (0.62 - 0.5 * Math.max(0, Math.sin(i * 1.9 + 0.6))))); // prettier-ignore
  const low = near.map(([x, y]) => at(x, y, 0));
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = EDGE;
  draft(g, [...top.slice(0, 21), ...[...low].reverse()], 9, { closed: true });
  shape(g, [...near.map(([x, y]) => at(x, y)), ...[...low].reverse()], 'rgb(196 122 58)');
  const [lx, ly] = at(-0.4, -0.3);
  const [rx, ry] = at(0.4, 0.2);
  const lit = g.createLinearGradient(lx, ly, rx, ry);
  lit.addColorStop(0, 'rgb(255 222 118)');
  lit.addColorStop(0.55, 'rgb(255 190 78)');
  lit.addColorStop(1, 'rgb(244 160 56)');
  shape(g, top, lit);
  shape(g, [...near.map(([x, y]) => at(x, y)), ...[...run].reverse()], 'rgb(255 198 84)');
  // Sausage: rounds with a dark rim and a shine on each.
  const px = Math.hypot(at(0.1, 0)[0] - at(0, 0)[0], at(0.1, 0)[1] - at(0, 0)[1]) * 10;
  const disc = (x: number, y: number, r: number, z: number, color: string): void => {
    shape(g, Array.from({ length: 28 }, (_, i) => at(x + Math.cos((i / 14) * Math.PI) * r, y + Math.sin((i / 14) * Math.PI) * r, z)), color); // prettier-ignore
  };
  for (const [x, y, r] of [
    [-0.24, -0.17, 0.092],
    [-0.2, 0.15, 0.1],
    [0.02, 0.0, 0.094],
    [0.2, 0.055, 0.066],
  ] as const) {
    disc(x, y, r * 1.08, thick * 1.05, 'rgb(150 44 28)');
    disc(x, y, r * 0.95, thick * 1.35, 'rgb(222 84 54)');
    disc(x - r * 0.28, y - r * 0.3, r * 0.26, thick * 1.4, 'rgb(255 176 138)');
  }
  g.fillStyle = 'rgb(122 170 84)';
  for (let i = 0; i < 7; i++) {
    const f = 0.12 + 0.7 * chance(i, 21);
    const [x, y] = [mix(-0.36, 0.4, f), (chance(i, 22) - 0.5) * 0.62 * (1 - f)];
    const [ax, ay] = at(x, y, thick * 1.2);
    g.beginPath();
    g.ellipse(ax, ay, px * 0.026, px * 0.013, chance(i, 23) * 3, 0, 7);
    g.fill();
  }
  // The crust: a fat roll at its wide end.
  const roll = steps.map((f): V2 => [-0.43 - 0.055 * Math.sin(f * Math.PI), mix(-0.45, 0.45, f)]);
  const body = band(roll.flatMap(([x, y]) => [at(x - 0.055, y, 0), at(x + 0.055, y, 0.03), at(x - 0.045, y, 0.115), at(x + 0.04, y, 0.115)])); // prettier-ignore
  g.strokeStyle = EDGE;
  draft(g, body, 9, { closed: true });
  const [, cy0] = at(-0.45, -0.45, 0.1);
  const [cx1, cy1] = at(-0.45, 0.45, 0);
  const baked = g.createLinearGradient(cx1 - px * 0.08, cy0, cx1 + px * 0.08, cy1);
  baked.addColorStop(0, 'rgb(240 176 98)');
  baked.addColorStop(0.5, 'rgb(208 134 66)');
  baked.addColorStop(1, 'rgb(142 80 36)');
  shape(g, body, baked);
  g.strokeStyle = 'rgb(255 214 150 / 0.75)';
  draft(g, roll.slice(2, 19).map(([x, y]) => at(x - 0.012, y, 0.122)), px * 0.014); // prettier-ignore
  g.restore();
}

/** The part of the coin's rim that looks at us, who look down on it: this far up from its middle. */
const MIDDLE = 0.5;

/** The coin: how far it has turned (0 looks at us with a house, half a turn on with the cracked one), and how much of 50-50 is lit. */
export function drawCoin(
  g: Pen,
  put: Put,
  { r, thick, turn, lean = 0, lit = 0 }: { r: number; thick: number; turn: number; lean?: number; lit?: number }, // prettier-ignore
): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [lc, ls] = [Math.cos(lean), Math.sin(lean)];
  /** On the coin: along its face, up its face, and out of it; it stands on the zero of `put`. */
  const at = (a: number, b: number, out: number): V2 => {
    const [x, z] = [a * c - out * s, b + r];
    return put(x * lc + z * ls, a * s + out * c, -x * ls + z * lc);
  };
  const N = 72;
  const rim = (out: number, k = 1): V2[] =>
    Array.from({ length: N }, (_, i) => {
      const a = (i / N) * Math.PI * 2;
      return at(Math.cos(a) * r * k, Math.sin(a) * r * k, out);
    });
  const h = thick / 2;
  const [front, back] = [rim(h), rim(-h)];
  const px = Math.hypot(at(0, 0.1, 0)[0] - at(0, 0, 0)[0], at(0, 0.1, 0)[1] - at(0, 0, 0)[1]) * 10;
  const fat = Math.max(3, px * r * 0.017);
  g.save();
  g.lineJoin = 'round';
  const hull = band([...front, ...back]);
  g.strokeStyle = 'rgb(255 236 176)';
  draft(g, hull, fat * 2, { closed: true });
  // The rim: brighter where it looks up.
  shape(g, hull, 'rgb(120 72 26)');
  for (let i = 0; i < N; i++) {
    const k = (i + 1) % N;
    const quad = [front[i], back[i], back[k], front[k]] as const;
    if (quad.some((one) => one === undefined)) continue;
    const seen = quad as readonly V2[];
    if (turned(seen) >= 0) continue;
    const up = Math.sin(((i + 0.5) / N) * Math.PI * 2);
    const tone = 0.5 + 0.5 * up;
    const color = `rgb(${mix(128, 250, tone).toFixed(0)} ${mix(76, 184, tone).toFixed(0)} ${mix(24, 76, tone).toFixed(0)})`;
    shape(g, seen, color);
    g.strokeStyle = color;
    draft(g, seen, 1.2, { closed: true });
    // Its milled edge, left free where the number stands.
    if (i % 2 === 0) {
      const [a, b] = [seen[0] ?? [0, 0], seen[1] ?? [0, 0]] as const;
      g.strokeStyle = 'rgb(92 50 16 / 0.6)';
      for (const [from, to] of [
        [0, 0.09],
        [0.91, 1],
      ] as const) {
        draft(g, [[mix(a[0], b[0], from), mix(a[1], b[1], from)], [mix(a[0], b[0], to), mix(a[1], b[1], to)]], fat * 0.5); // prettier-ignore
      }
    }
  }
  // The face that looks at us.
  for (const way of [1, -1]) {
    const face = way > 0 ? front : back;
    const seen = turned(face) * way < 0;
    if (!seen) continue;
    const on = (a: number, b: number): V2 => at(a * way * r, b * r, h * way);
    const [gx, gy] = on(-0.6, 0.7);
    const [ex, ey] = on(0.6, -0.8);
    const gold = g.createLinearGradient(gx, gy, ex, ey);
    gold.addColorStop(0, 'rgb(255 224 130)');
    gold.addColorStop(0.5, 'rgb(244 178 70)');
    gold.addColorStop(1, 'rgb(188 112 38)');
    shape(g, face, gold);
    g.strokeStyle = 'rgb(255 242 196)';
    draft(g, face, fat, { closed: true });
    g.strokeStyle = 'rgb(140 80 26 / 0.8)';
    draft(g, rim(h * way, 0.87), fat * 0.8, { closed: true });
    // A house: walls, a roof, a door and a window.
    const ink = 'rgb(96 48 16)';
    const house: readonly V2[] = [[-0.4, -0.45], [-0.4, 0.08], [-0.54, 0.08], [0, 0.56], [0.54, 0.08], [0.4, 0.08], [0.4, -0.45]]; // prettier-ignore
    shape(g, house.map(([a, b]) => on(a, b)), 'rgb(255 240 200)'); // prettier-ignore
    g.strokeStyle = ink;
    draft(g, house.map(([a, b]) => on(a, b)), fat * 1.7, { closed: true }); // prettier-ignore
    const pane = (x0: number, x1: number, y0: number, y1: number, color: string): void => {
      shape(g, [on(x0, y0), on(x1, y0), on(x1, y1), on(x0, y1)], color);
    };
    pane(0.06, 0.28, -0.45, -0.05, ink);
    pane(-0.28, -0.06, -0.2, 0.02, ink);
    if (way < 0) {
      // The same one, with one crack from its roof to its foot.
      const crack: readonly V2[] = [[-0.07, 0.6], [0.05, 0.34], [-0.09, 0.2], [0.05, -0.02], [-0.07, -0.2], [0.02, -0.48]]; // prettier-ignore
      g.strokeStyle = 'rgb(214 128 44)';
      draft(g, crack.map(([a, b]) => on(a, b)), fat * 3.4); // prettier-ignore
      g.strokeStyle = ink;
      draft(g, crack.map(([a, b]) => on(a, b)), fat * 1.7); // prettier-ignore
    }
  }
  if (lit > 0) {
    // 50 over 50 with the dash between them, on the part of the rim that looks at us.
    const from = s >= 0 ? 1 : -1;
    const on = (out: number, angle: number): V2 => at(from * Math.cos(angle) * r, Math.sin(angle) * r, -out * from); // prettier-ignore
    const write = (text: string, angle: number, size: number): void => {
      const [ox, oy] = on(0, angle);
      const [rx, ry] = on(0.1, angle);
      const [dx, dy] = on(0, angle - 0.1 / r);
      g.save();
      g.transform((rx - ox) * 10, (ry - oy) * 10, (dx - ox) * 10, (dy - oy) * 10, ox, oy);
      g.scale(0.01, 0.01);
      const grown = mix(0.72, 1, clamp(lit));
      g.scale(grown, grown);
      g.globalAlpha *= clamp(lit * 1.4);
      g.font = `800 ${(size * 100).toFixed(1)}px ${TYPE}`;
      g.letterSpacing = `${(-3 * size).toFixed(2)}px`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.lineJoin = 'round';
      g.strokeStyle = 'rgb(70 32 8)';
      g.lineWidth = size * 20;
      g.strokeText(text, 0, size * 36);
      g.fillStyle = '#fff3c4';
      g.fillText(text, 0, size * 36);
      g.restore();
    };
    const size = thick * 0.7;
    write('50', MIDDLE + 0.5, size);
    write('50', MIDDLE - 0.5, size);
    const dash = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x = 0, y = 0]) => on(x * thick * 0.17, MIDDLE + y * 0.045)); // prettier-ignore
    g.globalAlpha *= clamp(lit * 1.4);
    g.strokeStyle = 'rgb(70 32 8)';
    draft(g, dash, fat * 3, { closed: true });
    shape(g, dash, '#fff3c4');
  }
  g.restore();
}

/** The jagged tear through the burger, from its foot to its top: how far to the right it runs at each height. */
const TEAR: readonly V2[] = [[-0.06, 0], [0.11, 0.13], [-0.1, 0.27], [0.12, 0.42], [-0.09, 0.57], [0.1, 0.72], [-0.07, 0.87], [0.04, 1.1]]; // prettier-ignore

/** The meat is lower, and torn with fewer teeth. */
const BITTEN: readonly V2[] = [[-0.09, 0], [0.1, 0.34], [-0.1, 0.68], [0.08, 1.1]]; // prettier-ignore

/** How the burger is just now, all from 0. */
export interface Burger {
  /** How far it is pressed together, how far its halves have come apart, and how high they hop. */
  readonly press?: number;
  readonly gap?: number;
  readonly hop?: number;
  /** How high each sesame seed is over the bun, by its number. */
  readonly seeds?: (i: number) => number;
  /** How much of a wedge is gone from its right side, 0 to 1. */
  readonly cut?: number;
}

/** A burger, one wide from its middle to its side: `put` stands on the plate, right, towards us, up. */
export function drawBurger(
  g: Pen,
  put: Put,
  { press = 0, gap = 0, hop = 0, seeds = () => 0, cut = 0 }: Burger = {},
): void {
  const flat = 1 - 0.34 * press;
  const wide = 1 + 0.12 * press;
  const at = (x: number, y: number, z: number): V2 => put(x * wide, y * wide, z * flat);
  const [[lx], [rx]] = [at(-1, 0, 0), at(1, 0, 0)];
  const px = (rx - lx) / 2;
  const fat = Math.max(2, px * 0.0135);
  const ring = (r: number, z: number, wave = 0, n = 0): V2[] =>
    Array.from({ length: 96 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2;
      const k = r * (1 + wave * Math.sin(a * n));
      return at(Math.cos(a) * k, Math.sin(a) * k, z + wave * 0.9 * Math.sin(a * n + 1));
    });
  const drum = (
    r: number,
    low: number,
    high: number,
    colors: readonly [string, string, string],
    swell = 0.04,
  ): V2[] => {
    const body = band([...ring(r * 0.97, low), ...ring(r * (1 + swell), mix(low, high, 0.5)), ...ring(r * 0.97, high)]); // prettier-ignore
    g.strokeStyle = EDGE;
    draft(g, body, fat * 2, { closed: true });
    const lit = g.createLinearGradient(lx, 0, rx, 0);
    colors.forEach((color, i) => {
      lit.addColorStop(i / 2, color);
    });
    shape(g, body, lit);
    return body;
  };
  g.save();
  g.lineJoin = 'round';
  if (cut > 0) {
    // What is gone from its right side, from its top down to the plate.
    const [top, low] = [at(mix(1.2, 0.36, cut), 0.4, 1.7), at(mix(1.3, 0.62, cut), 0.4, -0.2)];
    g.beginPath();
    for (const [x, y] of [[lx - px, top[1]], top, low, [lx - px, low[1]]] as const) g.lineTo(x, y); // prettier-ignore
    g.closePath();
    g.clip();
  }
  drum(0.96, 0, 0.27, ['rgb(236 168 92)', 'rgb(214 138 66)', 'rgb(134 74 32)']);
  g.strokeStyle = 'rgb(255 226 164 / 0.7)';
  draft(g, ring(0.965, 0.25).slice(2, 47), fat * 0.9);
  // Lettuce: a wavy leaf that looks out all around.
  const leaf = ring(1.05, 0.3, 0.028, 17);
  g.strokeStyle = 'rgb(214 240 170)';
  draft(g, leaf, fat * 2, { closed: true });
  shape(g, leaf, 'rgb(112 164 74)');
  /** One of two halves: what lies left or right of the tear, moved out and tipped. */
  const half = (
    way: number,
    line: readonly V2[],
    [low, high]: V2,
    deep: (f: number) => number,
    draw: () => V2[],
    edge: string,
  ): void => {
    const tear = line.map(([x, f]): V2 => {
      const z = mix(low, high, f);
      return at(x, deep(Math.min(1, f)), z);
    });
    const [[, y0], [, y1]] = [at(0, 0, high + 1), at(0, 1.4, low - 0.6)];
    const out = way * px * 4;
    const first = tear[0] ?? [0, 0];
    const last = tear.at(-1) ?? [0, 0];
    const area: V2[] = [[first[0], y1], ...tear, [last[0], y0], [last[0] + out, y0], [first[0] + out, y1]]; // prettier-ignore
    const [mx, my] = at(way * 0.5, 0, low);
    g.save();
    g.translate(way * gap * px * 0.5, -hop * px);
    g.translate(mx, my);
    g.rotate(way * gap * 0.34);
    g.translate(-mx, -my);
    g.beginPath();
    for (const [x, y] of area) g.lineTo(x, y);
    g.closePath();
    g.clip();
    const body = draw();
    // Its torn edge shows what is inside.
    if (gap > 0.004) {
      g.beginPath();
      for (const [x, y] of body) g.lineTo(x, y);
      g.closePath();
      g.clip();
      g.strokeStyle = edge;
      draft(g, tear, px * 0.055);
      g.strokeStyle = 'rgb(88 42 18 / 0.85)';
      draft(g, tear, fat * 1.1);
    }
    g.restore();
  };
  // It is dark between its halves.
  drum(0.97, 0.33, 0.55, ['rgb(52 24 14)', 'rgb(40 18 10)', 'rgb(30 14 8)'], 0.03);
  for (const way of [-1, 1]) {
    half(
      way,
      BITTEN,
      [0.3, 0.58],
      () => 1.03,
      () => {
        const meat = drum(1.0, 0.32, 0.56, ['rgb(150 82 46)', 'rgb(112 58 32)', 'rgb(66 32 18)'], 0.05); // prettier-ignore
        g.fillStyle = 'rgb(196 122 76 / 0.55)';
        for (let i = 0; i < 26; i++) {
          const a = 0.12 + (i / 26) * (Math.PI - 0.24);
          const [x, y] = at(Math.cos(a) * 1.03, Math.sin(a) * 1.03, 0.37 + 0.14 * chance(i, 31));
          g.beginPath();
          g.ellipse(x, y, px * 0.022, px * 0.012, 0, 0, 7);
          g.fill();
        }
        return meat;
      },
      'rgb(222 128 88)',
    );
  }
  // Cheese: a square leaf, its corners run down over the meat, left and right of the tear.
  const corners = 72;
  const cheese = Array.from({ length: corners }, (_, i) => {
    const a = (i / corners) * Math.PI * 2;
    const point = Math.abs(Math.cos(2 * (a - 0.16 - Math.PI / 4))) ** 5;
    const r = 0.98 + 0.13 * point;
    return at(Math.cos(a) * r, Math.sin(a) * r, 0.585 - 0.2 * point);
  });
  g.strokeStyle = CHEESE.line;
  draft(g, cheese, fat * 2, { closed: true });
  shape(g, cheese, CHEESE.top);
  drum(0.93, 0.6, 0.68, ['rgb(255 122 84)', 'rgb(226 74 48)', 'rgb(150 40 26)'], 0.02);
  for (const way of [-1, 1]) {
    half(
      way,
      TEAR,
      [0.68, 1.42],
      (f) => 1.02 * (1 - f ** 2.3) ** (1 / 2.3),
      () => {
        const levels = 30;
        const bun = band(
          Array.from({ length: levels + 1 }, (_, i) => {
            const v = i / levels;
            const r = v < 0.16 ? mix(0.94, 1.02, Math.sin((v / 0.16) * (Math.PI / 2))) : 1.02 * (1 - ((v - 0.16) / 0.84) ** 2.3) ** (1 / 2.3); // prettier-ignore
            return ring(r, 0.68 + 0.72 * v);
          }).flat(),
        );
        g.strokeStyle = EDGE;
        draft(g, bun, fat * 2, { closed: true });
        const [hx, hy] = at(-0.36, 0.2, 1.24);
        const lit = g.createRadialGradient(hx, hy, 0, hx, hy, px * 1.65);
        lit.addColorStop(0, 'rgb(255 208 128)');
        lit.addColorStop(0.32, 'rgb(236 164 82)');
        lit.addColorStop(0.72, 'rgb(188 108 46)');
        lit.addColorStop(1, 'rgb(112 58 24)');
        shape(g, bun, lit);
        return bun;
      },
      'rgb(255 236 196)',
    );
  }
  // Sesame: each seed on its own, for they hop higher than the bun.
  for (let i = 0; i < 24; i++) {
    const [u, v] = [chance(i, 41), (i + 0.5) / 24];
    const a = Math.PI * (0.06 + 0.88 * u);
    const lift = 0.24 + 0.68 * v;
    const r = 1.02 * (1 - lift ** 2.3) ** (1 / 2.3);
    const way = Math.cos(a) * r > 0.02 ? 1 : -1;
    const [x, y] = at(Math.cos(a) * r, Math.sin(a) * r * 0.98, 0.8 + 0.6 * lift);
    if (Math.abs(Math.cos(a) * r) < 0.13) continue;
    const up = seeds(i);
    g.save();
    g.translate(x + way * gap * px * 0.5, y - (hop + up) * px);
    g.rotate((chance(i, 42) - 0.5) * 1.5 + up * 6 * (chance(i, 43) - 0.5));
    g.beginPath();
    g.ellipse(0, 0, px * 0.044, px * 0.026, 0, 0, 7);
    g.fillStyle = 'rgb(255 244 214)';
    g.fill();
    g.strokeStyle = 'rgb(150 88 40)';
    g.lineWidth = fat * 0.55;
    g.stroke();
    g.restore();
  }
  if (cut > 0) {
    const [top, low] = [at(mix(1.2, 0.36, cut), 0.4, 1.36), at(mix(1.3, 0.62, cut), 0.4, 0)];
    g.strokeStyle = EDGE;
    draft(g, [top, low], fat * 4);
  }
  g.restore();
}

/**
 * A wedge out of that burger, held like a slice: its point to the left, its round side to the right.
 * The zero of `put` is its middle; one long. `bite` 0 to 1 is how much of its point is gone.
 */
export function drawWedge(g: Pen, put: Put, bite = 0): { readonly tip: V2; readonly low: V2 } {
  const at = (x: number, z: number, y = 0): V2 => put(x, y, z);
  const px = Math.hypot(at(1, 0)[0] - at(0, 0)[0], at(1, 0)[1] - at(0, 0)[1]);
  const fat = Math.max(2, px * 0.017);
  g.save();
  g.lineJoin = 'round';
  if (bite > 0) {
    // What is bitten off is cut out before anything is drawn.
    for (const [x, z, r] of [
      [-0.42, 0.24, 0.15],
      [-0.4, 0.04, 0.16],
      [-0.43, -0.16, 0.15],
    ] as const) {
      const [cx, cy] = at(x, z);
      g.beginPath();
      g.rect(-4000, -4000, 9000, 9000);
      g.moveTo(cx + r * px * bite, cy);
      g.arc(cx, cy, r * px * bite, 0, Math.PI * 2);
      g.clip('evenodd');
    }
  }
  /** One layer: from the point to the round side, `low` to `high`, a little rounded at its right. */
  const layer = (low: V2, high: V2, end: number, fill: string, line = EDGE): void => {
    const points: V2[] = [at(-0.5, low[0]), at(end - 0.06, low[1])];
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI / 2 + (i / 8) * Math.PI;
      points.push(at(end - 0.06 + 0.06 * Math.cos(a), mix(low[1], high[1], (Math.sin(a) + 1) / 2)));
    }
    points.push(at(-0.5, high[0]));
    g.strokeStyle = line;
    draft(g, points, fat * 1.6, { closed: true });
    shape(g, points, fill);
  };
  layer([-0.2, -0.3], [-0.1, -0.12], 0.47, 'rgb(214 142 72)');
  layer([-0.1, -0.14], [-0.075, -0.09], 0.53, 'rgb(122 172 80)', 'rgb(214 240 170)');
  layer([-0.075, -0.09], [0.03, 0.05], 0.49, 'rgb(118 62 36)');
  layer([0.03, 0.04], [0.055, 0.085], 0.51, CHEESE.top, CHEESE.line);
  layer([0.055, 0.085], [0.085, 0.125], 0.46, 'rgb(230 82 54)');
  // The bun: it swells from the point to the round side.
  const bun: V2[] = [at(-0.5, 0.085)];
  for (let i = 0; i <= 18; i++) {
    const f = i / 18;
    bun.push(at(mix(-0.5, 0.5, f), 0.1 + 0.34 * Math.sin(Math.min(1, f * 1.12) * Math.PI * 0.62) * (f > 0.86 ? 1 - ((f - 0.86) / 0.14) ** 2 * 0.72 : 1))); // prettier-ignore
  }
  bun.push(at(0.46, 0.125));
  g.strokeStyle = EDGE;
  draft(g, bun, fat * 1.6, { closed: true });
  const [ax, ay] = at(-0.1, 0.44);
  const [bx, by] = at(0.1, 0.08);
  const lit = g.createLinearGradient(ax, ay, bx, by);
  lit.addColorStop(0, 'rgb(250 190 106)');
  lit.addColorStop(0.55, 'rgb(222 146 70)');
  lit.addColorStop(1, 'rgb(160 90 40)');
  shape(g, bun, lit);
  g.fillStyle = 'rgb(255 244 214)';
  for (const [x, z, a] of [
    [-0.18, 0.27, -0.5],
    [0.0, 0.36, 0.3],
    [0.14, 0.3, -0.2],
    [0.27, 0.37, 0.5],
    [0.36, 0.25, -0.6],
  ] as const) {
    const [sx, sy] = at(x, z);
    g.beginPath();
    g.ellipse(sx, sy, px * 0.034, px * 0.02, a, 0, 7);
    g.fill();
  }
  g.restore();
  return { tip: at(-0.49, 0.05), low: at(-0.2, 0.05) };
}

/** A leaf of a small calendar with a day on it, as it clicks on. */
export function drawDay(g: Pen, [x, y]: V2, text: string, grown: number, wide = 236): void {
  if (grown <= 0) return;
  const high = wide * 0.62;
  g.save();
  g.translate(x, y);
  g.scale(grown, grown);
  g.lineJoin = 'round';
  g.shadowColor = 'rgb(255 206 140 / 0.6)';
  g.shadowBlur = 30;
  g.beginPath();
  g.roundRect(-wide / 2, -high / 2, wide, high, 22);
  g.fillStyle = '#ffd88f';
  g.fill();
  g.shadowBlur = 0;
  g.save();
  g.clip();
  g.fillStyle = 'rgb(214 86 56)';
  g.fillRect(-wide / 2, -high / 2, wide, high * 0.2);
  g.restore();
  g.beginPath();
  g.roundRect(-wide / 2, -high / 2, wide, high, 22);
  g.strokeStyle = 'rgb(255 240 214)';
  g.lineWidth = 6;
  g.stroke();
  for (const way of [-1, 1]) {
    g.beginPath();
    g.roundRect(way * wide * 0.27 - 7, -high / 2 - 18, 14, 36, 7);
    g.fillStyle = 'rgb(255 240 214)';
    g.fill();
  }
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const size = wide * 0.41;
  g.font = `800 ${size.toFixed(1)}px ${TYPE}`;
  g.letterSpacing = `${(-0.03 * size).toFixed(2)}px`;
  g.fillStyle = '#17110c';
  g.fillText(text, 0, high * 0.1 + size * 0.36);
  g.restore();
}

/** Dust that is blown out flat around something that has just landed: `age` seconds later. */
export function drawDust(g: Pen, put: Put, r: number, age: number, much = 1): void {
  if (age <= 0 || age > 0.7) return;
  const f = age / 0.7;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.4 * chance(i, 51);
    const far = r * (1 + (0.32 + 0.3 * chance(i, 52)) * (1 - (1 - f) ** 3));
    const at = put(Math.cos(a) * far, Math.sin(a) * far, r * 0.05 * chance(i, 53));
    gleam(g, at, (26 + 46 * f) * (0.7 + 0.6 * chance(i, 54)), [255, 226, 180], 0.3 * much * (1 - smooth(f))); // prettier-ignore
  }
}

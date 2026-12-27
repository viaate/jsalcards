/**
 * The things of the Olympics story (town-olympics.ts): a slide as tall as a hill with slalom gates, a
 * torch, a mop bucket that glides like a stone, a broom, typewriters, desks, a truck, a tree on wheels,
 * a podium, a plain medal and a page of a newspaper. All stand on a stage in meters, and all are a
 * function of the time alone.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { WEAR, drawBlock, drawBox } from './block.ts';
import type { Block, Wear } from './block.ts';
import type { Room } from './hen.ts';
import { LAMP, chance, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { upon, word } from './lion-class.ts';
import type { Face } from './lion-class.ts';
import { clamp } from './look.ts';
import { blend, ink } from './stand.ts';
import type { RGB } from './stand.ts';
import { limb } from './winter-games.ts';

const TYPE = "'Geist Variable'";
const DARK: RGB = [16, 10, 10];
const GLOW: RGB = [255, 240, 214];
const WOOD: RGB = [255, 190, 122];
export const GOLD: RGB = [255, 200, 64];
export const SILVER: RGB = [206, 208, 206];
export const BRONZE: RGB = [214, 126, 62];

/** A block on a stage: its foot's middle, its sizes along `turn`, across it and up, in meters. */
export function box(
  g: Pen,
  on: Stage,
  [x, y, up]: V3,
  size: V3,
  wear: Wear | RGB,
  { turn = 0, bright = false, like = 1.4 }: { turn?: number; bright?: boolean; like?: number } = {},
): void {
  const k = on.scale;
  drawBox(g, on.room, { ...on.at(x, y), up: up * k, size: [size[0] * k, size[1] * k, size[2] * k], turn: on.turn(turn), wear, bright }, like * k); // prettier-ignore
}

/** A disc that stands on its edge, as a wheel does: `way` is where it rolls. */
export function disc(
  g: Pen,
  on: Stage,
  [x, y, up]: V3,
  r: number,
  way: number,
  { fill, line, roll = 0, fat = 0.02 }: { fill: string; line: string; roll?: number; fat?: number },
): void {
  const [c, n] = [Math.cos(way), Math.sin(way)];
  const rim = (k: number, a: number): V2 =>
    on.p(x + c * r * k * Math.cos(a), y + n * r * k * Math.cos(a), up + r * k * Math.sin(a));
  const ring = Array.from({ length: 28 }, (_, i) => rim(1, (i / 28) * Math.PI * 2));
  shape(g, ring, fill);
  g.strokeStyle = line;
  draft(g, ring, Math.max(2, on.wide * fat), { closed: true });
  for (let i = 0; i < 2; i++) {
    const a = -roll + (i * Math.PI) / 2;
    draft(g, [rim(0.62, a), rim(0.62, a + Math.PI)], Math.max(1.4, on.wide * fat * 0.6));
  }
}

// ---- The torch.

/** A flame `high` picture pixels tall that stands at `foot`; `wind` bends its top to the left. */
export function drawFlame(g: Pen, [x, y]: V2, high: number, t: number, wind = 0): void {
  gleam(g, [x - wind * high * 0.3, y - high * 0.45], high * 2.5, [255, 170, 80], 0.5);
  for (const [k, wide, color] of [
    [1, 0.35, 'rgb(244 92 38)'],
    [0.74, 0.27, 'rgb(255 158 46)'],
    [0.46, 0.17, 'rgb(255 236 170)'],
  ] as const) {
    const side = (s: number): V2[] =>
      Array.from({ length: 15 }, (_, i) => {
        const u = i / 14;
        const w = wide * high * Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * u ** 0.72)) ** 1.15;
        const sway = high * k * u * (0.1 * Math.sin(t * 8.5 - u * 4.2) + 0.05 * Math.sin(t * 13.7 - u * 7)); // prettier-ignore
        return [
          x - wind * high * k * 0.75 * u ** 1.7 + sway + s * w * (0.8 + 0.2 * k),
          y - high * k * (1 + 0.05 * Math.sin(t * 7.3)) * u,
        ];
      });
    shape(g, [...side(-1), ...side(1).reverse()], color);
  }
}

/** Sparks that leave a flame and go out, up and with the wind. */
export function drawSparks(g: Pen, [x, y]: V2, high: number, t: number, wind = 0): void {
  for (let i = 0; i < 12; i++) {
    const age = (t * 1.5 + chance(i, 71)) % 1;
    const px = x - wind * high * 2.6 * age + (chance(i, 72) - 0.5) * high * (0.4 + 0.7 * age);
    const py = y - high * (0.5 + 1.5 * age) + 0.07 * high * Math.sin(t * 5 + i);
    g.beginPath();
    g.arc(px, py, high * 0.032 * (1 - 0.5 * age), 0, 7);
    g.fillStyle = `rgb(255 208 120 / ${(0.95 * Math.sin(Math.PI * age)).toFixed(3)})`;
    g.fill();
  }
}

/** A torch held at `hand`, `high` picture pixels tall and tipped by `tilt`: its flame, and a tag that says what it is. */
export function drawTorch(
  g: Pen,
  hand: V2,
  high: number,
  t: number,
  { tilt = 0, wind = 0, tag = '' }: { tilt?: number; wind?: number; tag?: string } = {},
): V2 {
  const [c, n] = [Math.cos(tilt), Math.sin(tilt)];
  const at = (r: number, u: number): V2 => [
    hand[0] + (r * c + u * n) * high,
    hand[1] + (r * n - u * c) * high,
  ];
  if (tag !== '') {
    // It hangs from the grip on a string, and swings behind.
    const swing = 0.5 * wind + 0.16 * Math.sin(t * 9);
    const [hx, hy] = at(0, 0.1);
    g.save();
    g.translate(hx, hy);
    g.rotate(swing);
    g.strokeStyle = 'rgb(255 240 214)';
    g.lineWidth = high * 0.022;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, high * 0.32);
    g.stroke();
    const [w, h] = [high * 0.98, high * 0.42];
    g.beginPath();
    g.roundRect(-w / 2, high * 0.3, w, h, high * 0.07);
    g.fillStyle = 'rgb(255 236 200)';
    g.fill();
    g.lineWidth = high * 0.03;
    g.strokeStyle = 'rgb(255 206 120)';
    g.stroke();
    word(g, 'HALL PASS', { x: 0, y: high * 0.585, size: high * 0.24, wide: w * 0.88, color: 'rgb(58 26 14)' }); // prettier-ignore
    g.restore();
  }
  const cup = [at(-0.05, -0.34), at(0.05, -0.34), at(0.11, 0.42), at(-0.11, 0.42)];
  shape(g, cup, 'rgb(150 92 40)');
  g.strokeStyle = 'rgb(255 214 140)';
  draft(g, cup, high * 0.035, { closed: true });
  const rim = [at(-0.15, 0.42), at(0.15, 0.42), at(0.13, 0.53), at(-0.13, 0.53)];
  shape(g, rim, 'rgb(236 170 70)');
  draft(g, rim, high * 0.03, { closed: true });
  const foot = at(0, 0.5);
  drawFlame(g, foot, high * 0.95, t, wind);
  drawSparks(g, foot, high * 0.95, t, wind);
  return at(0, 0.9);
}

// ---- The slide.

/** The way down the slide: where its middle is `u` along it (0 its top, 1 its end; past that, the snow). */
export const SLIDE = { from: [-1.75, -5.4], to: [1.05, 1.5], high: 3.35, half: 0.8 } as const;
export const slideWay = Math.atan2(SLIDE.to[1] - SLIDE.from[1], SLIDE.to[0] - SLIDE.from[0]);
export function slideAt(u: number, aside = 0): V3 {
  const { from, to, high } = SLIDE;
  const [c, n] = [Math.cos(slideWay), Math.sin(slideWay)];
  const v = Math.max(0, 1 - u / 0.97);
  // Two humps, as a long slide has them.
  const up = high * v ** 1.12 + 0.13 * Math.sin(u * Math.PI * 4) * Math.min(1, v * 4) + 0.1 * clamp((1.02 - u) / 0.05); // prettier-ignore
  return [mix(from[0], to[0], u) - n * aside, mix(from[1], to[1], u) + c * aside, up];
}

/** The slide itself: its ladder and its tower behind, the way down, and the side towards us. */
export function drawSlide(g: Pen, on: Stage, part: 'back' | 'front', t: number): void {
  const { half } = SLIDE;
  const steps = Array.from({ length: 41 }, (_, i) => i / 40);
  const edge = (side: number, up = 0): V2[] =>
    steps.map((u) => {
      const [x, y, h] = slideAt(u, side);
      return on.p(x, y, h + up);
    });
  const fat = Math.max(3, on.wide * 0.02);
  const rail = (side: number): void => {
    const band = [...edge(side, 0.24), ...edge(side, -0.08).reverse()];
    const [a, b] = [edge(side)[0] ?? [0, 0], edge(side).at(-1) ?? [0, 0]];
    const lit = g.createLinearGradient(a[0], a[1], b[0], b[1]);
    lit.addColorStop(0, 'rgb(120 44 26)');
    lit.addColorStop(1, 'rgb(214 84 48)');
    shape(g, band, lit);
    g.strokeStyle = 'rgb(255 168 124)';
    draft(g, band, fat, { closed: true });
  };
  if (part === 'front') {
    rail(half);
    return;
  }
  // Its legs, and the tower with a ladder and a roof.
  g.strokeStyle = 'rgb(255 206 140 / 0.8)';
  for (const u of [0.24, 0.46, 0.66]) {
    for (const side of [-half, half]) {
      const [x, y, h] = slideAt(u, side);
      draft(g, [on.p(x, y, h - 0.1), on.p(x, y, 0)], fat * 1.3);
    }
  }
  const [c, n] = [Math.cos(slideWay), Math.sin(slideWay)];
  const [tx, ty, th] = slideAt(0);
  const tower = (back: number, side: number, up: number): V2 =>
    on.p(tx - c * back - n * side, ty - n * back + c * side, up);
  for (const back of [1.1, 0]) {
    for (const side of [-half, half]) {
      draft(g, [tower(back, side, 0), tower(back, side, th + (back > 0 ? 0.75 : 1.35))], fat * 1.5);
    }
  }
  for (let i = 1; i < 12; i++) {
    const up = (th * i) / 12;
    draft(g, [tower(1.1, -half, up), tower(1.1, half, up)], fat);
  }
  // A small flag on each post of the gate they start from.
  for (const side of [-half, half]) {
    const [px, py] = tower(0, side, th + 1.35);
    const wave = 0.02 * Math.sin(t * 9 + side);
    const w = on.wide * 0.3;
    shape(g, [[px, py], [px + w, py + w * (0.24 + wave)], [px, py + w * 0.5]], side < 0 ? 'rgb(255 205 74)' : 'rgb(255 96 74)'); // prettier-ignore
  }
  rail(-half);
  const [a, b] = [edge(0)[0] ?? [0, 0], edge(0).at(-1) ?? [0, 0]];
  const lit = g.createLinearGradient(a[0], a[1], b[0], b[1]);
  lit.addColorStop(0, 'rgb(84 78 72)');
  lit.addColorStop(0.6, 'rgb(132 124 115)');
  lit.addColorStop(1, 'rgb(172 163 152)');
  shape(g, [...edge(-half), ...edge(half).reverse()], lit);
  g.strokeStyle = 'rgb(126 112 98 / 0.7)';
  for (const side of [-0.34, 0.34]) draft(g, edge(half * side), fat * 0.7);
}

/** One slalom gate on the slide: a pole with a cloth, pushed over by whoever has just passed it. */
export function drawGate(
  g: Pen,
  on: Stage,
  u: number,
  aside: number,
  i: number,
  hit: number,
): void {
  const [x, y, up] = slideAt(u, aside);
  const [c, n] = [Math.cos(slideWay), Math.sin(slideWay)];
  const lean = 0.55 * hit;
  const at = (h: number, side = 0): V2 =>
    on.p(x + c * h * Math.sin(lean) - n * side, y + n * h * Math.sin(lean) + c * side, up + h * Math.cos(lean)); // prettier-ignore
  const color: RGB = i % 2 === 0 ? [255, 96, 74] : [255, 205, 74];
  g.strokeStyle = ink(blend(color, GLOW, 0.5));
  draft(g, [at(0), at(1.02)], Math.max(4, on.wide * 0.05));
  const wide = aside > 0 ? 0.46 : -0.46;
  const cloth = [at(0.98), at(0.98, wide), at(0.52, wide), at(0.52)];
  shape(g, cloth, ink(blend(DARK, color, 0.82)));
  draft(g, cloth, Math.max(3, on.wide * 0.018), { closed: true });
}

// ---- What the janitor has.

/** A yellow mop bucket on four wheels, with its wringer and its mop: a stone with a handle, nearly. */
export function drawMopBucket(
  g: Pen,
  on: Stage,
  [x, y, up]: V3,
  { turn = 0, t = 0, roll = 0, size = 1 }: { turn?: number; t?: number; roll?: number; size?: number }, // prettier-ignore
): void {
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const at = (f: number, l: number, h: number): V3 => [
    x + (f * c - l * n) * size,
    y + (f * n + l * c) * size,
    up + h * size,
  ];
  const put = (f: number, l: number, h: number): V2 => on.p(...at(f, l, h));
  const wheel = (f: number, l: number): void => {
    disc(g, on, at(f, l, 0.055), 0.055 * size, turn, { fill: 'rgb(30 24 22)', line: 'rgb(232 214 186)', roll, fat: 0.014 }); // prettier-ignore
  };
  for (const f of [-0.2, 0.2]) wheel(f, -0.16);
  const like = 1.5 * size;
  const sizeOf = (a: number, b: number, h: number): V3 => [a * size, b * size, h * size];
  box(g, on, at(0, 0, 0.09), sizeOf(0.56, 0.38, 0.32), 'yellow', { turn, bright: true, like });
  // The water in it, and a little of the lamp's light on that.
  const pool = [put(-0.24, -0.15, 0.4), put(0.24, -0.15, 0.4), put(0.24, 0.15, 0.4), put(-0.24, 0.15, 0.4)]; // prettier-ignore
  shape(g, pool, 'rgb(70 60 50)');
  g.strokeStyle = 'rgb(255 244 220 / 0.8)';
  const wave = 0.03 * Math.sin(t * 9);
  draft(g, [put(-0.16, 0.05 + wave, 0.4), put(0, 0.02 - wave, 0.4), put(0.17, 0.05 + wave, 0.4)], on.wide * 0.016 * size); // prettier-ignore
  box(g, on, at(-0.17, 0, 0.36), sizeOf(0.22, 0.34, 0.2), 'coral', { turn, bright: true, like });
  for (const f of [-0.2, 0.2]) wheel(f, 0.19);
  // The mop stands in it, and its handle is what one lets go of.
  g.strokeStyle = 'rgb(120 70 34)';
  const top = put(0.2 + 0.02 * Math.sin(t * 7), 0, 1.16);
  draft(g, [put(0.07, 0, 0.42), top], on.wide * 0.062 * size);
  g.strokeStyle = 'rgb(255 206 146)';
  draft(g, [put(0.07, 0, 0.42), top], on.wide * 0.036 * size);
}

/** A broom from its brush on the floor through the hands: the brush's middle, and which way it lies. */
export function drawBrush(g: Pen, on: Stage, [x, y, up]: V3, turn: number): void {
  box(g, on, [x, y, up], [0.13, 0.52, 0.15], 'cream', { turn, bright: true, like: 1.5 });
  box(g, on, [x, y, up + 0.14], [0.11, 0.54, 0.07], 'rust', { turn, like: 1.5 });
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  g.strokeStyle = 'rgb(130 92 60)';
  for (let i = -4; i <= 4; i++) {
    const l = i * 0.055;
    draft(g, [on.p(x + n * l + c * 0.07, y - c * l + n * 0.07, up + 0.12), on.p(x + n * l + c * 0.07, y - c * l + n * 0.07, up + 0.02)], on.wide * 0.009); // prettier-ignore
  }
}
export function drawStick(g: Pen, from: V2, to: V2, wide: number): void {
  g.strokeStyle = 'rgb(255 214 156)';
  draft(g, [from, to], wide);
  g.strokeStyle = 'rgb(150 92 48)';
  draft(g, [from, to], wide * 0.52);
}

/** The rings painted on the floor, round one middle: nobody's sign, just where a stone should stop. */
export function drawTarget(g: Pen, on: Stage, [x, y]: V2, r: number): void {
  for (const [k, fill] of [
    [1, 'rgb(168 54 36)'],
    [0.7, 'rgb(226 214 194)'],
    [0.42, 'rgb(208 150 44)'],
    [0.14, 'rgb(255 246 226)'],
  ] as const) {
    const ring = Array.from({ length: 60 }, (_, i): V2 => {
      const a = (i / 60) * Math.PI * 2;
      return on.p(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
    });
    shape(g, ring, fill);
    g.strokeStyle = 'rgb(255 226 186 / 0.9)';
    draft(g, ring, on.wide * 0.012, { closed: true });
  }
}

// ---- The newsroom.

/** A school desk on its four legs. */
export function drawPupilDesk(g: Pen, on: Stage, [x, y, up]: V3, turn = 0): void {
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const at = (f: number, l: number, h: number): V2 => on.p(x + f * c - l * n, y + f * n + l * c, up + h); // prettier-ignore
  const fat = Math.max(3, on.wide * 0.045);
  for (const l of [-0.2, 0.2]) {
    for (const f of [-0.32, 0.32]) {
      g.strokeStyle = 'rgb(206 200 190)';
      draft(g, [at(f, l, 0.5), at(f * 1.06, l * 1.1, 0)], fat);
    }
  }
  box(g, on, [x, y, up + 0.46], [0.78, 0.54, 0.1], WOOD, { turn, bright: true, like: 1.3 });
  g.strokeStyle = 'rgb(110 66 34)';
  draft(g, [at(-0.28, -0.17, 0.57), at(0.28, -0.17, 0.57)], fat * 0.6);
}

/**
 * A typewriter with its keys towards us, so one sees them go; who writes on it sits behind it.
 * `typed` is how far the page has come.
 */
export function drawTypewriter(
  g: Pen,
  on: Stage,
  [x, y, up]: V3,
  { t, typed, wear, tilt = 0 }: { t: number; typed: number; wear: RGB; tilt?: number },
): void {
  const rise = up;
  const at = (r: number, d: number, h: number): V2 => on.p(x + r + tilt * h, y + d, rise + h);
  // The page behind the roller, with the lines that are on it already.
  const shift = 0.17 * (((typed * 6) % 1) - 0.5);
  const high = 0.12 + 0.24 * clamp(typed);
  const page = [at(-0.24 + shift, -0.12, 0.4 + high), at(0.24 + shift, -0.12, 0.4 + high), at(0.24 + shift, -0.1, 0.36), at(-0.24 + shift, -0.1, 0.36)]; // prettier-ignore
  shape(g, page, 'rgb(255 246 226)');
  g.strokeStyle = 'rgb(110 84 62)';
  const rows = Math.floor(high / 0.085);
  for (let i = 0; i < rows; i++) {
    const h = 0.4 + high - 0.06 - i * 0.085;
    const far = i === rows - 1 ? (typed * 6) % 1 : 1;
    draft(g, [at(-0.18 + shift, -0.11, h), at(-0.18 + shift + 0.36 * far, -0.11, h)], on.wide * 0.016); // prettier-ignore
  }
  box(g, on, [x + shift + tilt * 0.36, y - 0.08, rise + 0.32], [0.86, 0.13, 0.13], blend(wear, GLOW, 0.5), { bright: true, like: 1.2 }); // prettier-ignore
  box(g, on, [x + tilt * 0.1, y, rise], [0.74, 0.44, 0.3], wear, { bright: true, like: 1.2 });
  // Four rows of keys on its slope; each goes down when its turn comes.
  const beat = Math.floor(t * 15);
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 7; k++) {
      const down = chance(beat, row * 7 + k) > 0.86 ? 0.05 : 0;
      const [kx, ky] = at(-0.27 + k * 0.09, 0.03 + row * 0.095, 0.34 - down);
      g.beginPath();
      g.ellipse(kx, ky, on.wide * 0.036, on.wide * 0.027, 0, 0, 7);
      g.fillStyle = down > 0 ? 'rgb(255 214 120)' : 'rgb(255 246 230)';
      g.fill();
    }
  }
}

/** A toy truck with an open bed, its cab to the left: where its wheels stand, and how far they have turned. */
export function drawBedTruck(g: Pen, on: Stage, [x, y]: V2, roll: number, load: () => void): void {
  const wheels = (d: number): void => {
    for (const r of [-0.98, 0.72]) {
      disc(g, on, [x + r, y + d, 0.23], 0.23, 0, { fill: 'rgb(26 22 22)', line: 'rgb(255 226 176)', roll, fat: 0.03 }); // prettier-ignore
    }
  };
  wheels(-0.5);
  box(g, on, [x + 0.42, y, 0.2], [1.9, 1.06, 0.16], 'rust', { like: 1.6 });
  box(g, on, [x + 0.42, y - 0.5, 0.36], [1.9, 0.07, 0.22], 'coral', { like: 1.6 });
  load();
  box(g, on, [x + 0.42, y + 0.5, 0.36], [1.9, 0.07, 0.22], 'coral', { like: 1.6 });
  box(g, on, [x - 0.92, y, 0.2], [0.74, 1.06, 0.98], 'coral', { bright: true, like: 1.6 });
  // Its windows, warm: somebody is in there.
  const pane = (points: readonly V3[]): void => {
    const all = points.map(([a, b, h]) => on.p(x + a, y + b, h));
    shape(g, all, 'rgb(255 214 140)');
    g.strokeStyle = 'rgb(255 244 220)';
    draft(g, all, on.wide * 0.016, { closed: true });
  };
  pane([[-1.18, 0.54, 1.06], [-0.68, 0.54, 1.06], [-0.68, 0.54, 0.7], [-1.18, 0.54, 0.7]]); // prettier-ignore
  wheels(0.55);
}

/** The board over the classroom's door: it turns over once, and says something else. */
export function drawTurning(
  g: Pen,
  at: Face,
  size: V2,
  turned: number,
  one: string,
  two: string,
): void {
  const a = clamp(turned) * Math.PI;
  const flat = Math.abs(Math.cos(a));
  const text = a > Math.PI / 2 ? two : one;
  const face: Face = (u, v) => at(u, 0.5 + (v - 0.5) * flat);
  if (flat < 0.03) return;
  const edge = [face(0, 0), face(1, 0), face(1, 1), face(0, 1)];
  const news = a > Math.PI / 2;
  shape(g, edge, news ? 'rgb(255 214 120)' : 'rgb(58 34 20)');
  g.strokeStyle = 'rgb(255 226 170)';
  draft(g, edge, 7, { closed: true });
  upon(g, face, size, () => {
    word(g, text, { x: size[0] / 2, y: size[1] * 0.76, size: size[1] * 0.74, wide: size[0] * 0.88, color: news ? 'rgb(48 20 10)' : 'rgb(255 236 204)' }); // prettier-ignore
  });
}

// ---- Christmas.

/** A tree full of lamps on a board with wheels, `high` meters tall. */
export function drawTree(
  g: Pen,
  on: Stage,
  [x, y]: V2,
  high: number,
  t: number,
  { roll = 0, lean = 0 }: { roll?: number; lean?: number } = {},
): void {
  const FOOT = 0.2;
  for (const r of [-0.36, 0.36]) disc(g, on, [x + r, y + 0.2, 0.075], 0.075, 0, { fill: 'rgb(30 24 22)', line: 'rgb(232 214 186)', roll, fat: 0.016 }); // prettier-ignore
  box(g, on, [x, y, 0.13], [1.02, 0.5, 0.07], WOOD, { like: 1.4 });
  box(g, on, [x, y, FOOT], [0.36, 0.3, 0.26], 'rust', { like: 1.4 });
  const put = (r: number, h: number): V2 => on.p(x + r + lean * h, y, FOOT + 0.24 + h);
  const all = high - 0.44;
  const fat = Math.max(3, on.wide * 0.014);
  gleam(g, put(0, all * 0.45), on.wide * high * 0.75, [255, 214, 140], 0.34);
  for (const [from, to, half] of [
    [0, 0.5, 0.62],
    [0.26, 0.74, 0.49],
    [0.52, 1, 0.35],
  ] as const) {
    const foot = Array.from({ length: 9 }, (_, i): V2 => {
      const u = i / 8;
      // Its lower edge hangs in points.
      return put(mix(-half, half, u), all * from + (i % 2 === 0 ? 0 : 0.06) + 0.07 * (2 * u - 1) ** 2); // prettier-ignore
    });
    const [lx, ly] = put(-half, all * from);
    const [rx, ry] = put(half, all * to);
    const lit = g.createLinearGradient(lx, ly, rx, ry);
    lit.addColorStop(0, 'rgb(74 116 58)');
    lit.addColorStop(1, 'rgb(30 54 28)');
    const tier = [put(0, all * to), ...foot.reverse()];
    shape(g, tier, lit);
    g.strokeStyle = 'rgb(190 232 160)';
    draft(g, tier, fat, { closed: true });
  }
  const colors: readonly Ink[] = [[255, 205, 74], [255, 122, 84], [255, 240, 214], [255, 138, 160]]; // prettier-ignore
  // Its lamps go round it in chains that hang a little.
  const chains = [6, 5, 5, 4, 3, 2].flatMap((count, row) =>
    Array.from({ length: count }, (_, k) => ({
      row,
      u: (k + 0.5 + (row % 2 ? 0.12 : -0.12)) / count,
    })),
  );
  for (const [i, { row, u }] of chains.entries()) {
    const at = 0.09 + row * 0.15;
    const half = [0.5, 0.44, 0.36, 0.3, 0.2, 0.1][row] ?? 0.1;
    const h = at + 0.05 * (2 * u - 1) + 0.045 * (2 * u - 1) ** 2;
    const r = half * (2 * u - 1);
    const color = colors[i % colors.length] ?? LAMP;
    const glow = 0.72 + 0.28 * Math.sin(t * 2.6 + i * 1.9);
    const [px, py] = put(r, all * h);
    gleam(g, [px, py], on.wide * 0.13, color, 0.6 * glow);
    g.beginPath();
    g.arc(px, py, on.wide * 0.03, 0, 7);
    g.fillStyle = rgb(color);
    g.fill();
  }
  // A plain star.
  const [sx, sy] = put(0, all + 0.05);
  const r = on.wide * 0.13;
  gleam(g, [sx, sy], r * 3, [255, 220, 130], 0.7);
  shape(g, Array.from({ length: 10 }, (_, i): V2 => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const k = i % 2 === 0 ? r : r * 0.45;
    return [sx + Math.cos(a) * k, sy + Math.sin(a) * k];
  }), 'rgb(255 226 130)'); // prettier-ignore
}

/** A bow of ribbon at a place of the picture, `size` pixels wide; its tails hang and swing. */
export function drawBow(g: Pen, [x, y]: V2, size: number, t: number, tails = 1): void {
  g.lineJoin = 'round';
  for (const [wide, color] of [
    [0.17, 'rgb(255 236 170)'],
    [0.1, 'rgb(232 158 36)'],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = size * wide;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + side * size * 0.25, y - size * 0.5, x + side * size * 0.75, y - size * 0.34, x + side * size * 0.52, y); // prettier-ignore
      g.bezierCurveTo(x + side * size * 0.45, y + size * 0.16, x + side * size * 0.18, y + size * 0.08, x, y); // prettier-ignore
      g.stroke();
      const sway = 0.07 * Math.sin(t * 5 + side);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + side * size * 0.12, y + size * 0.3 * tails, x + size * (side * 0.26 + sway), y + size * 0.62 * tails); // prettier-ignore
      g.stroke();
    }
  }
  g.beginPath();
  g.arc(x, y, size * 0.11, 0, 7);
  g.fillStyle = 'rgb(255 214 110)';
  g.fill();
}

// ---- The podium.

/** A medal on its ribbon: from the two places it hangs from to its disc. It has nothing on it but a ring. */
export function drawMedal(
  g: Pen,
  [left, right]: readonly [V2, V2],
  at: V2,
  r: number,
  metal: RGB,
  ribbon: RGB = [214, 70, 50],
): void {
  for (const [wide, color] of [
    [0.52, blend(ribbon, GLOW, 0.55)],
    [0.34, ribbon],
  ] as const) {
    g.strokeStyle = ink(color);
    draft(g, [left, [at[0], at[1] - r * 0.95], right], r * wide);
  }
  gleam(g, at, r * 2.6, metal, 0.5);
  for (const [k, color] of [
    [1, blend(metal, GLOW, 0.6)],
    [0.86, blend(DARK, metal, 0.8)],
    [0.62, blend(metal, GLOW, 0.25)],
    [0.52, blend(DARK, metal, 0.92)],
  ] as const) {
    g.beginPath();
    g.arc(at[0], at[1], r * k, 0, 7);
    g.fillStyle = ink(color);
    g.fill();
  }
  // One glint, up on its left.
  g.strokeStyle = 'rgb(255 252 236 / 0.95)';
  g.lineWidth = r * 0.12;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(at[0], at[1], r * 0.72, Math.PI * 1.08, Math.PI * 1.42);
  g.stroke();
}

/** A step of the podium with its number on the front. */
export function drawStep(
  g: Pen,
  on: Stage,
  [x, y]: V2,
  [wide, deep, high]: V3,
  place: number,
): void {
  box(g, on, [x, y, 0], [wide, deep, high], [226, 196, 156], { like: 1.7 });
  const front = y + deep / 2;
  const face: Face = (u, v) => on.p(x + (u - 0.5) * wide, front, high * (1 - v));
  upon(g, face, [wide * 100, high * 100], () => {
    const size = Math.min(high * 86, 62);
    word(g, String(place), { x: wide * 50, y: high * 50 + size * 0.36, size, wide: wide * 90, color: 'rgb(255 236 200)' }); // prettier-ignore
  });
}

// ---- The paper.

/** Where the photo is on the page, and the page itself, in picture pixels. */
export const PAGE = { x: 96, y: 560, wide: 888, high: 1010, photo: [150, 720, 780, 500] } as const;

/** A page of a newspaper as light would print it: its date, what it says, and gray lines of the rest. */
export function drawPage(g: CanvasRenderingContext2D, t: number): void {
  const { x, y, wide, high, photo } = PAGE;
  g.save();
  g.shadowColor = 'rgb(255 226 176 / 0.55)';
  g.shadowBlur = 70;
  g.fillStyle = 'rgb(238 226 202)';
  g.fillRect(x, y, wide, high);
  g.restore();
  // Another page lies behind its edge, and moves a little.
  g.fillStyle = 'rgb(190 176 150)';
  shape(g, [[x + wide, y + 14], [x + wide + 15 + 3 * Math.sin(t * 2), y + 24], [x + wide + 12, y + high + 12], [x + 16, y + high + 14], [x + 14, y + high], [x + wide, y + high]], 'rgb(178 163 138)'); // prettier-ignore
  g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgb(44 32 24)';
  g.font = `700 46px ${TYPE}`;
  g.letterSpacing = '-0.6px';
  g.textAlign = 'left';
  g.fillText('Feb 16, 1980', x + 54, y + 84);
  g.strokeStyle = 'rgb(44 32 24)';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x + 54, y + 112);
  g.lineTo(x + wide - 54, y + 112);
  g.stroke();
  // Its own words, and under them the lines nobody reads on a phone.
  const under = photo[1] + photo[3];
  g.font = `800 73px ${TYPE}`;
  g.letterSpacing = '-2.4px';
  g.fillText('“only two days', x + 48, under + 92);
  g.fillText('at Christmas”', x + 74, under + 168);
  g.letterSpacing = '0px';
  g.strokeStyle = 'rgb(120 104 86 / 0.75)';
  g.lineWidth = 8;
  g.lineCap = 'round';
  for (let column = 0; column < 2; column++) {
    const [a, b] = [x + 54 + column * 400, x + 54 + column * 400 + 372];
    for (let row = 0; row < 5; row++) {
      const end = row === 4 ? mix(a, b, 0.6) : b - 26 * chance(row, column + 5);
      g.beginPath();
      g.moveTo(a, under + 208 + row * 21);
      g.lineTo(end, under + 208 + row * 21);
      g.stroke();
    }
  }
}

// ---- What people do with them.

/** Someone who has waited too long: standing with the legs crossed, one before the other. */
export function drawCrossed(g: Pen, room: Room, who: Block): void {
  const { x, y, size, turn, hop = 0 } = who;
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const at = (ahead: number, left: number, up: number): V3 => [
    x + (ahead * c + left * n) * size,
    y + (ahead * n - left * c) * size,
    (up + hop) * size,
  ];
  const pants = WEAR[who.pants ?? 'dark'];
  const shoe = blend(pants, GLOW, 0.55);
  for (const [side, ahead] of [
    [1, -0.055],
    [-1, 0.075],
  ] as const) {
    const [hip, foot] = [at(ahead * 0.5, side * 0.085, 0.3), at(ahead, -side * 0.1, 0.055)];
    limb(g, room, hip, foot, { wide: 0.15 * size, wear: pants, like: size });
    const tip = at(ahead, -side * 0.112, 0);
    limb(g, room, at(ahead, -side * 0.1, 0.075), tip, {
      wide: 0.17 * size,
      wear: shoe,
      like: size,
    });
  }
  // All of the rest, from the hips up.
  const [, waist] = room.cast(...at(0.09, 0, 0.246));
  g.save();
  g.beginPath();
  g.rect(-200, -200, 1480, waist + 200);
  g.clip();
  drawBlock(g, room, who);
  g.restore();
}

/** A board on the wall with a word and an arrow: where one goes to. */
export function drawBoardTo(g: Pen, on: Stage, [x, y, up]: V3, text: string): void {
  const [wide, high] = [1.36, 0.34];
  const face: Face = (u, v) => on.p(x + (u - 0.5) * wide, y, up + (0.5 - v) * high);
  const edge = [face(0, 0), face(1, 0), face(1, 1), face(0, 1)];
  shape(g, edge, 'rgb(255 214 130)');
  g.strokeStyle = 'rgb(255 242 212)';
  draft(g, edge, on.wide * 0.018, { closed: true });
  upon(g, face, [wide * 200, high * 200], () => {
    word(g, text, { x: 112, y: 48, size: 40, wide: 190, color: 'rgb(48 22 10)' });
    g.strokeStyle = 'rgb(48 22 10)';
    draft(g, [[216, 34], [254, 34]], 8); // prettier-ignore
    draft(g, [[238, 19], [254, 34], [238, 49]], 8); // prettier-ignore
  });
}

/** The brush of a broom that is held upright: its bristles are up. */
export function drawBroomHead(g: Pen, on: Stage, [x, y]: V2, wide: number): void {
  const high = wide * 0.42;
  const hair = [[x - wide / 2, y - wide * 0.12], [x + wide / 2, y - wide * 0.12], [x + wide * 0.56, y - high - wide * 0.1], [x - wide * 0.56, y - high - wide * 0.1]] as const; // prettier-ignore
  shape(g, hair, 'rgb(214 184 128)');
  const fat = Math.max(3, on.wide * 0.014);
  g.strokeStyle = 'rgb(120 84 50)';
  for (let i = -4; i <= 4; i++) {
    const k = i / 9;
    draft(g, [[x + wide * k, y - wide * 0.14], [x + wide * k * 1.12, y - high - wide * 0.07]], fat * 0.7); // prettier-ignore
  }
  g.strokeStyle = 'rgb(255 240 206)';
  draft(g, hair, fat, { closed: true });
  g.beginPath();
  g.roundRect(x - wide * 0.53, y - wide * 0.16, wide * 1.06, wide * 0.17, wide * 0.04);
  g.fillStyle = 'rgb(150 62 32)';
  g.fill();
  g.strokeStyle = 'rgb(255 176 130)';
  g.lineWidth = fat;
  g.stroke();
}

/** A present: a box with a ribbon round it. */
export function drawGift(g: Pen, on: Stage, [x, y]: V2, size: number, tied: boolean): void {
  box(g, on, [x, y, 0], [size, size, size * 0.82], 'coral', { bright: true, like: 1.4 });
  box(g, on, [x, y, size * 0.8], [size * 1.12, size * 1.12, size * 0.2], [255, 146, 108], { bright: true, like: 1.4 }); // prettier-ignore
  g.strokeStyle = 'rgb(255 214 110)';
  const front = y + size * 0.57;
  draft(g, [on.p(x, front, 0.02), on.p(x, front, size), on.p(x, y - size * 0.56, size)], on.wide * 0.045); // prettier-ignore
  if (tied)
    draft(g, [on.p(x - size * 0.56, y, size), on.p(x + size * 0.56, y, size)], on.wide * 0.04);
}

/** An angel in the snow: what arms and legs have swept away, `done` of it, `tall` meters from head to foot. */
export function drawAngel(g: Pen, on: Stage, [x, y]: V2, tall: number, done: number): void {
  // Head away from us, as whoever made it lay there.
  const at = (r: number, d: number): V2 => on.p(x + r * tall, y + d * tall);
  const fan = (cx: number, cy: number, r: number, from: number, to: number): V2[] => [
    at(cx, cy),
    ...Array.from({ length: 13 }, (_, i): V2 => {
      const a = mix(from, to, i / 12);
      return at(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }),
  ];
  const quarter = Math.PI / 2;
  const open = clamp(done);
  const parts: V2[][] = [];
  for (const side of [-1, 1]) {
    // From along the body up to beside the head.
    const down = quarter - side * 0.22;
    const up = down - side * 1.95 * open;
    parts.push(fan(side * 0.09, -0.6, 0.42, down, up));
  }
  parts.push(fan(0, -0.42, 0.5, quarter - 0.2 - 0.34 * open, quarter + 0.2 + 0.34 * open));
  const round = (cx: number, cy: number, rx: number, ry: number): V2[] =>
    Array.from({ length: 24 }, (_, i): V2 => {
      const a = (i / 24) * Math.PI * 2;
      return at(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    });
  parts.push(round(0, -0.42, 0.16, 0.26), round(0, -0.8, 0.17, 0.17));
  g.strokeStyle = 'rgb(255 252 244)';
  for (const one of parts) draft(g, one, Math.max(5, on.wide * tall * 0.045), { closed: true });
  for (const one of parts) shape(g, one, 'rgb(128 114 102)');
}

/** The number of a week, on a small board under its angel. */
export function drawWeek(g: Pen, [x, y]: V2, week: number, there: number): void {
  if (there <= 0) return;
  g.save();
  g.globalAlpha *= clamp(there * 2);
  g.translate(x, y);
  const grown = 0.7 + 0.3 * there;
  g.scale(grown, grown);
  g.beginPath();
  g.roundRect(-88, -32, 176, 64, 16);
  g.fillStyle = 'rgb(255 206 96)';
  g.fill();
  g.strokeStyle = 'rgb(255 242 210)';
  g.lineWidth = 5;
  g.stroke();
  word(g, `WEEK ${String(week)}`, { x: 0, y: 15, size: 42, wide: 160, color: 'rgb(44 22 12)' });
  g.restore();
}

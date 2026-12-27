/**
 * What the sink's story needs besides the sink: a small town that is snowed in and the cloud that
 * works on it, a school's front door, a science lab, the room below it with its tall racks, three
 * signs of light, and a school as small as a toy. All of it is drawn from the time alone.
 */
import { WATER } from './basin.ts';
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { LAMP, PLAIN, chance, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import { pane } from './town-school.ts';

const SNOW: Ink = [246, 243, 238];
const WOOD: Ink = [255, 206, 150];
/** The small lights of machines that are well. */
const WELL: Ink = [150, 255, 150];

// ---- The other town.

/** A house up to its windows in snow: `x`, `y` its middle, `w` half its width, `h` its wall. */
export function drawHome(
  g: Pen,
  on: Stage,
  { x, y, w, h, seed }: { x: number; y: number; w: number; h: number; seed: number },
): void {
  const { p, wide } = on;
  const deep = w * 0.9;
  const line = Math.max(2, wide * w * 0.028);
  const top = h + w * 0.72;
  const front = y + deep;
  // Side roof, front wall with its gable, and the snow that lies on both slopes.
  shape(g, [p(x - w, front), p(x + w, front), p(x + w, front, h), p(x, front, top), p(x - w, front, h)], 'rgb(38 32 30)'); // prettier-ignore
  g.strokeStyle = rgb(WOOD, 0.9);
  draft(g, [p(x - w, front), p(x - w, front, h), p(x, front, top), p(x + w, front, h), p(x + w, front)], line); // prettier-ignore
  for (const side of [-1, 1]) {
    const lit = chance(seed, side + 4) < 0.82;
    const [a, b] = [x + side * w * 0.48 - w * 0.24, x + side * w * 0.48 + w * 0.24];
    const pane_ = [p(a, front, h * 0.36), p(b, front, h * 0.36), p(b, front, h * 0.86), p(a, front, h * 0.86)]; // prettier-ignore
    shape(g, pane_, lit ? 'rgb(255 200 116)' : 'rgb(58 50 46)');
    if (lit) gleam(g, p(x + side * w * 0.48, front, h * 0.6), wide * w * 0.7, LAMP, 0.3);
    g.strokeStyle = 'rgb(38 28 22)';
    draft(g, [p((a + b) / 2, front, h * 0.36), p((a + b) / 2, front, h * 0.86)], line * 0.7);
  }
  const over = w * 0.16;
  const thick = w * 0.24;
  for (const side of [-1, 1]) {
    const cap = soft([p(x, front, top + thick * 1.1), p(x + side * w * 0.55, front, mix(top, h, 0.55) + thick * 1.25), p(x + side * (w + over), front, h - over * 0.5 + thick * 0.6), p(x + side * (w + over * 1.1), front, h - over * 0.8), p(x + side * w * 0.5, front, mix(top, h, 0.5)), p(x, front, top - w * 0.02)], true, 5); // prettier-ignore
    shape(g, cap, 'rgb(214 210 204)');
    g.strokeStyle = rgb(SNOW);
    draft(g, cap, line * 0.8, { closed: true });
  }
}

/** A bank of snow across the whole picture, its top `high` over the ground at `y`. */
export function drawBank(
  g: Pen,
  on: Stage,
  y: number,
  high: number,
  seed: number,
  tone: number,
): void {
  const top: V2[] = [];
  for (let i = -14; i <= 14; i++) {
    const x = i * 0.16;
    const wave = 0.5 + 0.28 * Math.sin(i * 0.55 + seed) + 0.22 * Math.sin(i * 1.13 + seed * 2.3);
    top.push(on.p(x, y, high * (0.62 + 0.5 * wave)));
  }
  const line = soft(top, false, 4);
  const [, y0] = line.reduce((a, b) => (b[1] < a[1] ? b : a));
  // Down to the lower edge of the picture, so that it ends nowhere on the way.
  const lit = g.createLinearGradient(0, y0, 0, 1960);
  const c = (k: number): string => rgb([SNOW[0] * k, SNOW[1] * k, SNOW[2] * k]);
  lit.addColorStop(0, c(0.66 * tone));
  lit.addColorStop(0.2, c(0.4 * tone));
  lit.addColorStop(0.6, c(0.15 * tone));
  lit.addColorStop(1, c(0.03 * tone));
  shape(g, [...line, [1200, 1960], [-120, 1960]], lit);
  g.strokeStyle = rgb(SNOW, tone);
  draft(g, line, 4);
}

/** The cloud: two dots and a line for a face, and it does what it can. `push` 1 is with all its might. */
export function drawCloud(g: Pen, [x, y]: V2, r: number, push: number, t: number, look = 0): void {
  const puffs = [
    [-1.12, 0.2, 0.46], [-0.62, -0.14, 0.62], [0.08, -0.36, 0.74], [0.72, -0.08, 0.6], [1.16, 0.22, 0.42], [0.36, 0.24, 0.6], [-0.4, 0.26, 0.6],
  ] as const; // prettier-ignore
  g.save();
  g.translate(x, y);
  g.scale(1 + 0.07 * push, 1 - 0.09 * push);
  const outline = (grow: number): void => {
    g.beginPath();
    puffs.forEach(([px, py, pr], i) => {
      const live = pr * (1 + 0.025 * Math.sin(t * 2.2 + i * 1.9));
      g.moveTo(px * r + live * r + grow, py * r);
      g.arc(px * r, py * r, live * r + grow, 0, 7);
    });
  };
  outline(r * 0.035);
  g.fillStyle = rgb([250, 244, 234]);
  g.fill();
  outline(0);
  const lit = g.createLinearGradient(0, -r, 0, r * 0.8);
  lit.addColorStop(0, 'rgb(150 146 142)');
  lit.addColorStop(0.55, 'rgb(98 95 95)');
  lit.addColorStop(1, 'rgb(62 60 62)');
  g.fillStyle = lit;
  g.fill();
  // Its face: shut tight while it pushes.
  const [fx, fy] = [r * 0.06 + r * 0.12 * look, r * 0.0];
  g.strokeStyle = 'rgb(24 20 20)';
  g.fillStyle = 'rgb(24 20 20)';
  for (const side of [-1, 1]) {
    const ex = fx + side * r * 0.3;
    if (push > 0.45) {
      draft(g, [[ex - side * r * 0.1, fy - r * 0.08], [ex + side * r * 0.03, fy], [ex - side * r * 0.1, fy + r * 0.08]], r * 0.05); // prettier-ignore
    } else {
      g.fillStyle = 'rgb(24 20 20)';
      g.beginPath();
      g.ellipse(ex, fy, r * 0.08, r * 0.105 * (1 - push), 0, 0, 7);
      g.fill();
    }
    gleam(g, [ex + side * r * 0.16, fy + r * 0.17], r * 0.17, [255, 128, 96], 0.25 + 0.5 * push);
  }
  if (push > 0.45) {
    g.fillStyle = 'rgb(24 20 20)';
    g.beginPath();
    g.ellipse(fx, fy + r * 0.26, r * 0.11, r * 0.075, 0, 0, 7);
    g.fill();
  } else draft(g, [[fx - r * 0.1, fy + r * 0.24], [fx + r * 0.1, fy + r * 0.24]], r * 0.05); // prettier-ignore
  g.restore();
}

// ---- A school's front door.

/** The front of a school: a wall, one word over the door, and the door wide open with light in it. */
export function drawFront(g: Pen, on: Stage, x: number, back: number, up: number): void {
  const { p, wide } = on;
  const [half, high] = [0.58, 1.58];
  const wall = [p(-4, back), p(4, back), p(4, back, 5), p(-4, back, 5)];
  shape(g, wall, 'rgb(27 20 16)');
  g.save();
  g.beginPath();
  for (const [px, py] of wall) g.lineTo(px, py);
  g.clip();
  gleam(g, p(x, back, 1.4), wide * 2.6, LAMP, 0.42);
  // Bricks, very faint.
  g.strokeStyle = rgb(WOOD, 0.11);
  for (let row = 0; row < 26; row++) {
    const u = row * 0.17;
    draft(g, [p(-3, back, u), p(3, back, u)], 2);
    for (let k = -9; k < 9; k++) {
      const at = (k + (row % 2) / 2) * 0.36;
      draft(g, [p(at, back, u), p(at, back, u + 0.17)], 2);
    }
  }
  g.restore();
  // The hall behind the door.
  const hole = [p(x - half, back, up), p(x + half, back, up), p(x + half, back, up + high), p(x - half, back, up + high)]; // prettier-ignore
  const lit = g.createLinearGradient(...p(x, back, up + high), ...p(x, back, up));
  lit.addColorStop(0, 'rgb(226 158 84)');
  lit.addColorStop(0.7, 'rgb(176 104 48)');
  lit.addColorStop(1, 'rgb(112 62 30)');
  shape(g, hole, lit);
  g.save();
  g.beginPath();
  for (const [px, py] of hole) g.lineTo(px, py);
  g.clip();
  const deep = back - 2.2;
  shape(g, [p(x - half, back, up), p(x + half, back, up), p(x + half, deep, up), p(x - half, deep, up)], 'rgb(150 84 40)'); // prettier-ignore
  gleam(g, p(x, deep, up + 1.3), wide * 0.6, LAMP, 0.25);
  g.restore();
  g.strokeStyle = rgb([255, 236, 196]);
  draft(g, hole, wide * 0.03, { closed: true });
  // Its two leaves, folded back against the wall.
  for (const side of [-1, 1]) {
    const [a, b] = [x + side * (half + 0.03), x + side * (half + 0.36)];
    const leaf = [p(a, back + 0.02, up), p(b, back + 0.3, up), p(b, back + 0.3, up + high), p(a, back + 0.02, up + high)]; // prettier-ignore
    shape(g, leaf, 'rgb(98 50 28)');
    g.strokeStyle = rgb(WOOD);
    draft(g, leaf, wide * 0.014, { closed: true });
    const [c, d] = [mix(a, b, 0.25), mix(a, b, 0.75)];
    shape(g, [p(c, back + 0.09, up + 0.95), p(d, back + 0.23, up + 0.95), p(d, back + 0.23, up + 1.5), p(c, back + 0.09, up + 1.5)], 'rgb(255 206 130 / 0.75)'); // prettier-ignore
  }
  // One word over it, in light.
  const [cx, cy] = p(x, back, up + high + 0.3);
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${String(Math.round(wide * 0.27))}px 'Geist Variable'`;
  if ('letterSpacing' in g) g.letterSpacing = `${String(Math.round(wide * 0.02))}px`;
  g.fillStyle = 'rgb(255 236 200)';
  g.fillText('SCHOOL', cx, cy);
  g.restore();
  // The step it stands on.
  pane(g, on, [[x - 0.95, back + 0.85, up], [x + 0.95, back + 0.85, up], [x + 0.95, back + 0.85, 0], [x - 0.95, back + 0.85, 0]], WOOD, { holds: 0.22 }); // prettier-ignore
  const top = [p(x - 0.95, back, up), p(x + 0.95, back, up), p(x + 0.95, back + 0.85, up), p(x - 0.95, back + 0.85, up)]; // prettier-ignore
  shape(g, top, 'rgb(118 80 52)');
  g.strokeStyle = rgb(WOOD);
  draft(g, top, wide * 0.012, { closed: true });
}

// ---- The lab.

/** A round clock, large: `past` minutes have gone by since `from`, and it shows them. */
export function drawHours(g: Pen, [x, y]: V2, r: number, from: number, past: number): void {
  const way = (minutes: number): number => (minutes / 60) * Math.PI * 2 - Math.PI / 2;
  gleam(g, [x, y], r * 1.9, LAMP, 0.3);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = 'rgb(28 23 19)';
  g.fill();
  // The time that is gone.
  if (past > 0) {
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r * 0.86, way(from), way(from + past));
    g.closePath();
    g.fillStyle = 'rgb(255 122 84 / 0.5)';
    g.fill();
  }
  g.strokeStyle = 'rgb(255 236 206)';
  g.lineWidth = r * 0.075;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const w = way(i * 5);
    const big = i % 3 === 0;
    g.strokeStyle = rgb(LAMP, big ? 1 : 0.6);
    draft(g, [big ? 0.72 : 0.78, 0.86].map((k): V2 => [x + Math.cos(w) * r * k, y + Math.sin(w) * r * k]), r * (big ? 0.06 : 0.035)); // prettier-ignore
  }
  const now = from + past;
  for (const [w, long, fat] of [
    [way(now / 12), 0.46, 0.1],
    [way(now), 0.74, 0.07],
  ] as const) {
    g.strokeStyle = 'rgb(255 250 238)';
    draft(g, [[x - Math.cos(w) * r * 0.1, y - Math.sin(w) * r * 0.1], [x + Math.cos(w) * r * long, y + Math.sin(w) * r * long]], r * fat); // prettier-ignore
  }
  g.beginPath();
  g.arc(x, y, r * 0.075, 0, 7);
  g.fillStyle = 'rgb(255 122 84)';
  g.fill();
}

/** A bench of the lab from `a` to `b`, its top `up` high. */
export function drawBench(
  g: Pen,
  on: Stage,
  a: number,
  b: number,
  y: number,
  deep: number,
  up: number,
): void {
  const { p, wide } = on;
  const front = y + deep;
  pane(g, on, [[a, front, up], [b, front, up], [b, front, 0], [a, front, 0]], WOOD, { holds: 0.13, line: 0.9 }); // prettier-ignore
  const n = Math.max(1, Math.round((b - a) / 0.5));
  for (let k = 0; k < n; k++) {
    const [l, r] = [mix(a, b, (k + 0.09) / n), mix(a, b, (k + 0.91) / n)];
    g.strokeStyle = rgb(WOOD, 0.5);
    draft(g, [p(l, front, up - 0.12), p(r, front, up - 0.12), p(r, front, 0.08), p(l, front, 0.08)], wide * 0.007, { closed: true }); // prettier-ignore
    draft(g, [p(mix(l, r, 0.4), front, up - 0.2), p(mix(l, r, 0.6), front, up - 0.2)], wide * 0.014); // prettier-ignore
  }
  const top = [p(a, y, up), p(b, y, up), p(b, front, up), p(a, front, up)];
  const lit = g.createLinearGradient(...p(a, y, up), ...p(a, front, up));
  lit.addColorStop(0, 'rgb(62 48 38)');
  lit.addColorStop(1, 'rgb(104 80 60)');
  shape(g, top, lit);
  g.strokeStyle = rgb([255, 226, 186]);
  draft(g, top, wide * 0.013, { closed: true });
}

/** Glass of the lab at `x`, `y`, `up`: a flask with a neck, a beaker, or tubes in a rack; something colored bubbles in it. */
export function drawGlass(
  g: Pen,
  on: Stage,
  kind: 'flask' | 'beaker' | 'tubes',
  [x, y, up]: readonly [number, number, number],
  s: number,
  color: Ink,
  t: number,
): void {
  const { p, wide } = on;
  const line = Math.max(1.8, wide * s * 0.045);
  const at = (r: number, u: number): V2 => p(x + r * s, y, up + u * s);
  const vessel = (outer: readonly V2[], held: readonly V2[]): void => {
    gleam(g, at(0, 0.4), wide * s * 1.3, color, 0.28);
    shape(g, held, rgb(color, 0.8));
    g.strokeStyle = rgb([255, 255, 255], 0.75);
    draft(g, held.slice(0, 2), line * 0.8);
    g.strokeStyle = rgb([255, 248, 236]);
    draft(g, outer, line);
  };
  if (kind === 'flask') {
    vessel(
      [at(-0.2, 1.42), at(-0.14, 1.36), at(-0.14, 0.86), at(-0.56, 0.1), at(-0.5, 0), at(0.5, 0), at(0.56, 0.1), at(0.14, 0.86), at(0.14, 1.36), at(0.2, 1.42)], // prettier-ignore
      [at(-0.33, 0.46), at(0.33, 0.46), at(0.5, 0.1), at(0.46, 0.04), at(-0.46, 0.04), at(-0.5, 0.1)], // prettier-ignore
    );
  } else if (kind === 'beaker') {
    vessel(
      [at(-0.5, 1), at(-0.42, 0.94), at(-0.42, 0.05), at(-0.36, 0), at(0.36, 0), at(0.42, 0.05), at(0.42, 0.98)], // prettier-ignore
      [at(-0.38, 0.6), at(0.38, 0.6), at(0.38, 0.06), at(-0.38, 0.06)],
    );
    g.strokeStyle = rgb([255, 248, 236], 0.8);
    for (const u of [0.35, 0.52, 0.7]) draft(g, [at(0.18, u), at(0.36, u)], line * 0.7);
  } else {
    [-0.55, 0, 0.55].forEach((r, i) => {
      const fill = [color, [255, 170, 90], [196, 158, 250]][i] as Ink;
      const high = 0.4 + 0.18 * i;
      shape(g, [at(r - 0.12, high), at(r + 0.12, high), at(r + 0.12, 0.16), at(r, 0.06), at(r - 0.12, 0.16)], rgb(fill, 0.85)); // prettier-ignore
      g.strokeStyle = rgb([255, 248, 236]);
      draft(g, [at(r - 0.15, 1.2), at(r - 0.15, 0.16), at(r, 0.03), at(r + 0.15, 0.16), at(r + 0.15, 1.2)], line * 0.8); // prettier-ignore
    });
    g.strokeStyle = rgb(WOOD);
    for (const u of [0.28, 0.82]) draft(g, [at(-0.85, u), at(0.85, u)], line * 1.6);
    for (const r of [-0.85, 0.85]) draft(g, [at(r, 0), at(r, 0.95)], line * 1.6);
    return;
  }
  for (let k = 0; k < 4; k++) {
    const age = (((t * 0.8 + chance(k, 21)) % 1) + 1) % 1;
    const [bx, by] = at(0.4 * (chance(k, 22) - 0.5), 0.1 + 0.34 * age);
    g.beginPath();
    g.arc(bx, by, line * (0.6 + 0.8 * age), 0, 7);
    g.fillStyle = rgb([255, 255, 248], Math.sin(Math.PI * age));
    g.fill();
  }
}

/** The chart of the elements on the wall, as squares of light with nothing written in them. */
export function drawElements(
  g: Pen,
  on: Stage,
  x: number,
  back: number,
  up: number,
  cell: number,
  t: number,
): void {
  const { p, wide } = on;
  const rows = ['#.......##', '##.....###', '##########', '##########'];
  const tints: readonly Ink[] = [[255, 170, 90], [150, 206, 128], [255, 138, 160], [196, 158, 250]]; // prettier-ignore
  const [w, h] = [rows[0]?.length ?? 0, rows.length];
  pane(g, on, [[x - 0.05, back, up - 0.05], [x + w * cell + 0.05, back, up - 0.05], [x + w * cell + 0.05, back, up + h * cell + 0.05], [x - 0.05, back, up + h * cell + 0.05]], WOOD, { holds: 0.05, line: 0.85 }); // prettier-ignore
  rows.forEach((row, r) => {
    Array.from(row).forEach((one, c) => {
      if (one !== '#') return;
      const [a, b] = [x + c * cell + cell * 0.1, up + (h - 1 - r) * cell + cell * 0.1];
      const s = cell * 0.8;
      const square = [p(a, back, b), p(a + s, back, b), p(a + s, back, b + s), p(a, back, b + s)];
      const tint = tints[c < 2 ? 0 : c < 6 ? 1 : c < 8 ? 2 : 3] ?? LAMP;
      shape(g, square, rgb(tint, 0.34 + 0.12 * Math.sin(t * 1.7 + r + c * 0.7)));
      g.strokeStyle = rgb(tint, 0.85);
      draft(g, square, Math.max(1.6, wide * 0.006), { closed: true });
    });
  });
}

/** A lamp on its cord, and the cone of light under it. */
export function drawLamp(
  g: Pen,
  on: Stage,
  [x, y, up]: readonly [number, number, number],
  s: number,
): void {
  const { p, wide } = on;
  const light = g.createLinearGradient(...p(x, y, up), ...p(x, y, up - 1.5));
  light.addColorStop(0, rgb(LAMP, 0.34));
  light.addColorStop(1, rgb(LAMP, 0));
  shape(g, [p(x - s * 0.9, y, up), p(x + s * 0.9, y, up), p(x + s * 3.2, y, up - 1.5), p(x - s * 3.2, y, up - 1.5)], light); // prettier-ignore
  // The cord is lost in the dark at once: the caption stands above the lamp, and nothing runs behind it.
  const [low, high] = [p(x, y, up + s * 0.9), p(x, y, up + s * 1.5)];
  const cord = g.createLinearGradient(...low, ...high);
  cord.addColorStop(0, rgb(PLAIN, 0.7));
  cord.addColorStop(1, rgb(PLAIN, 0));
  g.strokeStyle = cord;
  draft(g, [low, high], wide * 0.008);
  const hood = [p(x - s, y, up), p(x - s * 0.3, y, up + s * 0.9), p(x + s * 0.3, y, up + s * 0.9), p(x + s, y, up)]; // prettier-ignore
  shape(g, hood, 'rgb(74 52 34)');
  g.strokeStyle = rgb([255, 230, 186]);
  draft(g, hood, wide * 0.013, { closed: true });
  draft(g, [p(x - s * 0.8, y, up - 0.01), p(x + s * 0.8, y, up - 0.01)], wide * 0.03);
}

// ---- The room below.

/**
 * A tall rack with `rows` of small lights: `well` 1 all of them on, 0 none. A row goes out when the
 * water, `wet` high, comes to it.
 */
export function drawRack(
  g: Pen,
  on: Stage,
  { x, y, w, h, seed, well, t, rows = 9, wet = -1 }: { x: number; y: number; w: number; h: number; seed: number; well: number; t: number; rows?: number; wet?: number }, // prettier-ignore
): void {
  const { p, wide } = on;
  const line = Math.max(2, wide * 0.011);
  const edge: Ink = [mix(110, 232, well), mix(108, 234, well), mix(106, 226, well)];
  const front = [p(x - w, y), p(x + w, y), p(x + w, y, h), p(x - w, y, h)];
  shape(g, front, 'rgb(15 17 16)');
  if (well > 0) gleam(g, p(x, y, h * 0.55), wide * h * 0.5, WELL, 0.16 * well);
  g.strokeStyle = rgb(edge);
  draft(g, front, line, { closed: true });
  for (let r = 0; r < rows; r++) {
    const [u0, u1] = [(h * (r + 0.22)) / (rows + 0.3), (h * (r + 1.02)) / (rows + 0.3)];
    const shelf = [p(x - w * 0.86, y, u0), p(x + w * 0.86, y, u0), p(x + w * 0.86, y, u1), p(x - w * 0.86, y, u1)]; // prettier-ignore
    shape(g, shelf, 'rgb(34 38 35)');
    g.strokeStyle = rgb(edge, 0.42);
    draft(g, shelf, line * 0.5, { closed: true });
    // From the top row to the bottom one they go out.
    const mine = smooth((well * (rows + 3) - r) / 3) * smooth((u0 - wet) / 0.07 + 0.6);
    for (let k = 0; k < 5; k++) {
      const [lx, ly] = p(x + w * (-0.66 + k * 0.26), y, (u0 + u1) / 2);
      // They work: each breathes in its own time, none ever jumps.
      const busy = 0.62 + 0.38 * Math.sin(t * (2 + 3 * chance(k + r * 5, seed)) + 9 * chance(r, k + seed)); // prettier-ignore
      const lit = mine * busy;
      const s = wide * 0.0145;
      g.beginPath();
      g.arc(lx, ly, s, 0, 7);
      g.fillStyle = rgb([mix(40, WELL[0], lit), mix(46, WELL[1], lit), mix(42, WELL[2], lit)]);
      g.fill();
      if (lit > 0.05) gleam(g, [lx, ly], s * 3.6, WELL, 0.5 * lit);
    }
  }
}

/**
 * A sign of light in a frame, `s` half its size, whole at `lit` 1 and a dark tube at 0. Two straps
 * hold the frame's upper corners to the rail at `rail`; `tips` is how far it hangs crooked.
 */
export function drawIcon(
  g: Pen,
  kind: 'mail' | 'phone' | 'heat',
  [x, y]: V2,
  s: number,
  lit: number,
  tips: number,
  rail: number,
): void {
  const color: Ink = kind === 'mail' ? [255, 240, 214] : kind === 'phone' ? [150, 226, 140] : [255, 146, 74]; // prettier-ignore
  const [half, high] = [s * 1.2, s * 1.22];
  const [c, n] = [Math.cos(tips), Math.sin(tips)];
  g.strokeStyle = 'rgb(236 240 243 / 0.75)';
  for (const side of [-1, 1]) {
    const [hx, hy] = [side * half * 0.8, -high];
    draft(g, [[x + hx, rail], [x + hx * c - hy * n, y + hx * n + hy * c]], 5); // prettier-ignore
  }
  g.save();
  g.translate(x, y);
  g.rotate(tips);
  g.beginPath();
  g.roundRect(-half, -high, half * 2, high * 2, s * 0.2);
  g.fillStyle = 'rgb(17 15 14)';
  g.fill();
  g.strokeStyle = rgb([mix(112, 226, lit), mix(108, 214, lit), mix(104, 196, lit)]);
  g.lineWidth = 5;
  g.stroke();
  gleam(g, [0, 0], s * 2, color, 0.42 * lit);
  g.scale(0.84, 0.84);
  const tube = (line: readonly V2[], closed: boolean): void => {
    const all = line.map(([a, b]): V2 => [a * s, b * s]);
    g.strokeStyle = rgb([104, 99, 96]);
    draft(g, all, s * 0.13, { closed });
    g.strokeStyle = rgb([28, 26, 26]);
    draft(g, all, s * 0.07, { closed });
    if (lit <= 0) return;
    g.strokeStyle = rgb(color, lit);
    draft(g, all, s * 0.13, { closed });
    g.strokeStyle = rgb([255, 255, 250], lit * 0.9);
    draft(g, all, s * 0.045, { closed });
  };
  if (kind === 'mail') {
    tube([[-1, -0.68], [1, -0.68], [1, 0.68], [-1, 0.68]], true); // prettier-ignore
    tube([[-0.96, -0.62], [0, 0.18], [0.96, -0.62]], false); // prettier-ignore
  } else if (kind === 'phone') {
    // A receiver, as every phone still has it.
    tube(soft([[-0.86, -0.5], [-0.72, -0.86], [-0.42, -0.74], [-0.22, -0.34], [-0.4, -0.12], [-0.12, 0.3], [0.28, 0.56], [0.5, 0.36], [0.88, 0.62], [0.92, 0.92], [0.56, 1.02], [-0.2, 0.66], [-0.74, 0.06]], true, 5), true); // prettier-ignore
  } else {
    tube(soft([[0.02, -1.12], [0.44, -0.62], [0.72, -0.02], [0.66, 0.5], [0.3, 0.86], [-0.3, 0.86], [-0.68, 0.46], [-0.7, -0.02], [-0.42, -0.42], [-0.3, -0.12], [-0.08, -0.5]], true, 5), true); // prettier-ignore
    tube(soft([[0.0, -0.02], [0.28, 0.32], [0.16, 0.62], [-0.18, 0.62], [-0.28, 0.32]], true, 5), true); // prettier-ignore
  }
  g.restore();
}

// ---- A school as small as a toy.

/** It stands at the stage's middle, `s` half its width: warm, and blue once it is closed. */
export function drawToySchool(g: Pen, on: Stage, s: number, closed: number): void {
  const { p, wide } = on;
  const tone = (a: Ink, b: Ink): Ink => [mix(a[0], b[0], closed), mix(a[1], b[1], closed), mix(a[2], b[2], closed)]; // prettier-ignore
  const edge = tone([255, 224, 172], [127, 212, 255]);
  const line = Math.max(3, wide * s * 0.02);
  const box = (a: number, b: number, deep: number, h: number): void => {
    const wall = [p(a * s, deep * s), p(b * s, deep * s), p(b * s, deep * s, h * s), p(a * s, deep * s, h * s)]; // prettier-ignore
    const roof = [p(a * s, -deep * s, h * s), p(b * s, -deep * s, h * s), p(b * s, deep * s, h * s), p(a * s, deep * s, h * s)]; // prettier-ignore
    shape(g, roof, rgb(tone([110, 76, 46], [32, 74, 108])));
    shape(g, wall, rgb(tone([150, 104, 62], [44, 104, 150])));
    g.strokeStyle = rgb(edge);
    draft(g, roof, line, { closed: true });
    draft(g, wall, line, { closed: true });
  };
  box(-1, 1, 0.42, 0.5);
  const pane_ = rgb(tone([255, 240, 208], [206, 240, 255]));
  for (const side of [-1, 1])
    for (let k = 0; k < 3; k++) {
      const a = side * (0.42 + k * 0.2) - 0.06;
      shape(g, [p(a * s, 0.43 * s, 0.17 * s), p((a + 0.12) * s, 0.43 * s, 0.17 * s), p((a + 0.12) * s, 0.43 * s, 0.37 * s), p(a * s, 0.43 * s, 0.37 * s)], pane_); // prettier-ignore
    }
  // The middle, with its door and a gable.
  const d = 0.52 * s;
  const face = [p(-0.28 * s, d), p(0.28 * s, d), p(0.28 * s, d, 0.62 * s), p(0, d, 0.88 * s), p(-0.28 * s, d, 0.62 * s)]; // prettier-ignore
  shape(g, face, rgb(tone([174, 122, 74], [54, 122, 172])));
  g.strokeStyle = rgb(edge);
  draft(g, face, line, { closed: true });
  shape(g, [p(-0.12 * s, d), p(0.12 * s, d), p(0.12 * s, d, 0.36 * s), p(-0.12 * s, d, 0.36 * s)], pane_); // prettier-ignore
  const [cx, cy] = p(0, d, 0.6 * s);
  g.beginPath();
  g.arc(cx, cy, wide * s * 0.07, 0, 7);
  g.fillStyle = pane_;
  g.fill();
}

/** A sheet of standing water as wide as the picture, seen from its side: its surface at `y`, its foot at `foot`, and how much of what stands in it is lost in it. */
export function drawDepth(g: Pen, y: number, foot: number, t: number, much = 1, dark = 0): void {
  const top: V2[] = [];
  for (let x = -20; x <= 1100; x += 28) top.push([x, y + 4 * Math.sin(x * 0.013 + t * 2.6) + 2.4 * Math.sin(x * 0.031 - t * 3.7)]); // prettier-ignore
  if (dark > 0) shape(g, [...top, [1100, foot], [-20, foot]], rgb([30, 42, 35], dark));
  const lit = g.createLinearGradient(0, y, 0, foot);
  lit.addColorStop(0, rgb(WATER, 0.5 * much));
  lit.addColorStop(1, rgb(WATER, 0.16 * much));
  shape(g, [...top, [1100, foot], [-20, foot]], lit);
  g.strokeStyle = rgb([250, 255, 250], much);
  draft(g, soft(top, false, 3), 5);
}

/** The surface of a flooded floor from the wall at `y0` down to the lower edge, with slow lights on it. */
export function drawFlooded(g: Pen, y0: number, t: number, much: number): void {
  if (much <= 0) return;
  const lit = g.createLinearGradient(0, y0, 0, 1920);
  lit.addColorStop(0, rgb([150, 168, 154], 0.72 * much));
  lit.addColorStop(0.3, rgb([92, 110, 97], 0.74 * much));
  lit.addColorStop(1, rgb([26, 33, 29], 0.8 * much));
  g.fillStyle = lit;
  g.fillRect(0, y0, 1080, 1920 - y0);
  for (let i = 0; i < 34; i++) {
    const near = chance(i, 91) ** 1.3;
    const y = mix(y0 + 14, 1880, near);
    const long = mix(26, 150, near) * (0.75 + 0.35 * Math.sin(t * 2 + i * 1.7));
    const x = 1240 * chance(i, 92) - 80 + (36 + 60 * near) * Math.sin(t * 0.9 + i);
    g.strokeStyle = rgb([246, 252, 246], clamp(0.62 - 0.4 * near) * much);
    draft(g, soft([[x - long, y], [x - long * 0.3, y - 3 - 6 * near], [x + long * 0.3, y + 2 + 4 * near], [x + long, y]], false, 4), 2.5 + 3.5 * near); // prettier-ignore
  }
  g.strokeStyle = rgb(WATER, 0.9 * much);
  draft(g, [[-10, y0], [1090, y0]], 3.5); // prettier-ignore
}

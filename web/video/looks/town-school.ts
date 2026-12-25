/**
 * The rooms of a school as an "In this town" video needs them, in the same light as everything else:
 * a hallway with lockers, a classroom's desk with an open book, and the cafeteria's counter. Each
 * stands on a stage in meters: right, towards us, and up.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { LAMP, PLAIN, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';

const dark = (a = 1): string => `rgb(12 10 10 / ${a.toFixed(3)})`;
type P3 = readonly [right: number, down: number, up: number];

/** A flat piece through `points`, dark, with some light in it and one line around it. */
export function pane(
  g: Pen,
  { p, wide }: Stage,
  points: readonly P3[],
  color: Ink,
  { holds = 0.12, line = 1, fat = 1 }: { holds?: number; line?: number; fat?: number } = {},
): void {
  const flat = points.map(([r, d, u]) => p(r, d, u));
  shape(g, flat, dark());
  shape(g, flat, rgb(color, holds));
  if (line <= 0) return;
  g.strokeStyle = rgb(color, line);
  draft(g, flat, Math.max(1.6, wide * 0.011 * fat), { closed: true });
}

/** A wall at `back` with a light on it, and the line where it meets the floor. */
export function wall(g: Pen, stage: Stage, back: number, at: V2, much: number, color = LAMP): void {
  const { p, wide } = stage;
  const corners = [p(-6, back), p(6, back), p(6, back, 6), p(-6, back, 6)];
  shape(g, corners, 'rgb(9 8 9)');
  g.save();
  g.beginPath();
  for (const [x, y] of corners) g.lineTo(x, y);
  g.clip();
  gleam(g, at, 3.4 * wide, color, much);
  g.restore();
  g.strokeStyle = rgb(color, 0.5);
  draft(g, [p(-6, back), p(6, back)], Math.max(2, wide * 0.012));
}

/** A lamp under the ceiling, a long tube seen from below, and the light it gives. */
export function tube(g: Pen, { p, wide }: Stage, [x, y, up]: P3, long: number): void {
  const [a, b] = [p(x - long / 2, y, up), p(x + long / 2, y, up)];
  g.strokeStyle = rgb(PLAIN, 0.3);
  for (const k of [-0.32, 0.32])
    draft(g, [p(x + k * long, y, up), p(x + k * long, y, up + 1.4)], wide * 0.008);
  gleam(g, p(x, y, up), wide * long * 0.95, LAMP, 0.32);
  g.strokeStyle = rgb([255, 246, 226]);
  draft(g, [a, b], wide * 0.045);
}

export const LOCKER = { wide: 0.42, high: 1.34, foot: 0.07 } as const;
/** One locker, its left edge at `x` on the wall `back`; its door opens on its left side. */
export function drawLocker(
  g: Pen,
  stage: Stage,
  x: number,
  back: number,
  open: number,
  i: number,
): void {
  const { p, wide } = stage;
  const { wide: w, high, foot } = LOCKER;
  const top = foot + high;
  const fat = Math.max(1.6, wide * 0.011);
  const color: Ink = [226, 190, 146];
  const box = (inset: number): P3[] => [
    [x + inset, back, foot + inset],
    [x + w - inset, back, foot + inset],
    [x + w - inset, back, top - inset],
    [x + inset, back, top - inset],
  ];
  pane(g, stage, box(0), color, { holds: 0.13, line: 0.85 });
  const face = (u: number, v: number): V2 => {
    const a = open * 1.95;
    const r = w * u;
    return p(x + r * Math.cos(a), back + 0.012 + r * Math.sin(a), foot + high * v);
  };
  if (open > 0.02) {
    // What is in it: a light, a shelf, books and a bag.
    const hole = box(0.025).map(([r, d, u]) => p(r, d, u));
    const inner = g.createLinearGradient(...p(x, back, top), ...p(x, back, foot));
    inner.addColorStop(0, 'rgb(255 222 160)');
    inner.addColorStop(1, 'rgb(150 92 44)');
    g.globalAlpha = Math.min(1, open * 3);
    shape(g, hole, inner);
    g.strokeStyle = 'rgb(70 36 18)';
    draft(g, [p(x + 0.03, back, foot + 0.98), p(x + w - 0.03, back, foot + 0.98)], fat * 1.4);
    const books: readonly Ink[] = [[206, 92, 48], [116, 156, 92], [150, 116, 200]]; // prettier-ignore
    books.forEach((tint, k) => {
      const at = x + 0.09 + k * 0.075;
      const h = foot + 0.99 + 0.2 + 0.05 * ((k + i) % 3);
      const book = [
        p(at, back, foot + 0.99),
        p(at + 0.06, back, foot + 0.99),
        p(at + 0.06, back, h),
        p(at, back, h),
      ];
      shape(g, book, rgb(tint));
      g.strokeStyle = 'rgb(60 30 16)';
      draft(g, book, fat * 0.7, { closed: true });
    });
    g.globalAlpha = 1;
  }
  const door = [face(0, 0), face(1, 0), face(1, 1), face(0, 1)];
  shape(g, door, dark());
  shape(g, door, rgb(color, 0.17));
  g.strokeStyle = rgb(color);
  draft(g, door, fat, { closed: true });
  g.strokeStyle = rgb(color, 0.6);
  for (const v of [0.86, 0.9, 0.94]) draft(g, [face(0.26, v), face(0.74, v)], fat * 0.8);
  g.strokeStyle = rgb([255, 236, 204]);
  draft(g, [face(0.84, 0.47), face(0.84, 0.56)], fat * 1.7);
}

/** A round clock on a wall. */
export function drawClock(g: Pen, { p, wide }: Stage, [x, y, up]: P3, minutes: number): void {
  const [cx, cy] = p(x, y, up);
  const r = 0.17 * wide;
  g.beginPath();
  g.arc(cx, cy, r, 0, 7);
  g.fillStyle = 'rgb(26 21 17)';
  g.fill();
  g.strokeStyle = rgb(LAMP);
  g.lineWidth = r * 0.12;
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.strokeStyle = rgb(LAMP, i % 3 === 0 ? 0.95 : 0.45);
    draft(
      g,
      [0.76, 0.87].map((k): V2 => [cx + Math.sin(a) * r * k, cy - Math.cos(a) * r * k]),
      r * 0.05,
    );
  }
  for (const [a, long, fat] of [
    [(minutes / 720) * Math.PI * 2, 0.45, 0.11],
    [(minutes / 60) * Math.PI * 2, 0.68, 0.08],
  ] as const) {
    g.strokeStyle = rgb([255, 244, 224]);
    draft(
      g,
      [
        [cx, cy],
        [cx + Math.sin(a) * r * long, cy - Math.cos(a) * r * long],
      ],
      r * fat,
    );
  }
}

/** A desk: a top on four legs. `up` is how high its top is. */
export function drawDesk(
  g: Pen,
  stage: Stage,
  { x, y, long, deep, up }: { x: number; y: number; long: number; deep: number; up: number },
): void {
  const { p, wide } = stage;
  const color: Ink = [255, 196, 132];
  const [a, b, c, d] = [x - long / 2, x + long / 2, y - deep / 2, y + deep / 2];
  g.strokeStyle = rgb(PLAIN, 0.75);
  for (const [r, s] of [
    [a, c],
    [b, c],
    [a, d],
    [b, d],
  ] as const) {
    const lean = r === a ? 0.06 : -0.06;
    draft(g, [p(r + lean, s, up), p(r + lean * 0.3, s, 0)], wide * 0.03);
  }
  const thick = 0.05;
  const lit = g.createLinearGradient(...p(x, c, up), ...p(x, d, up));
  lit.addColorStop(0, 'rgb(74 48 28)');
  lit.addColorStop(1, 'rgb(48 30 18)');
  pane(g, stage, [[a, d, up], [b, d, up], [b, d, up - thick], [a, d, up - thick]], color, { holds: 0.3 }); // prettier-ignore
  const top = [p(a, c, up), p(b, c, up), p(b, d, up), p(a, d, up)];
  shape(g, top, lit);
  g.strokeStyle = rgb(color);
  draft(g, top, Math.max(2, wide * 0.013), { closed: true });
}

/** An open book lying `up` high: two pages with lines on them, its middle at `x`, `y`. */
export function drawBook(
  g: Pen,
  stage: Stage,
  { x, y, up, size, turn = 0 }: { x: number; y: number; up: number; size: number; turn?: number },
): void {
  const { p } = stage;
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  /** `u` from -1 to 1 over both pages, `v` from its head to its foot. */
  const at = (u: number, v: number, off = 0): V2 => {
    // The pages rise from the fold and fall to the edge.
    const rise = 0.09 * Math.sin(Math.min(1, Math.abs(u) * 1.25 + 0.05) * Math.PI) + 0.02 + off;
    const [r, d] = [u * size, v * size * 0.68];
    return p(x + r * c - d * n, y + r * n + d * c, up + rise * size);
  };
  const steps = [0, 0.12, 0.3, 0.5, 0.75, 1];
  const cover = [at(-1.06, -1.05, -0.03), at(1.06, -1.05, -0.03), at(1.06, 1.06, -0.03), at(-1.06, 1.06, -0.03)]; // prettier-ignore
  shape(g, cover, 'rgb(150 58 30)');
  g.strokeStyle = 'rgb(255 150 104)';
  const fat = Math.max(1.6, stage.wide * size * 0.022);
  draft(g, cover, fat, { closed: true });
  for (const side of [-1, 1]) {
    const page = [...steps.map((u) => at(u * side, -1)), ...[...steps].reverse().map((u) => at(u * side, 1))]; // prettier-ignore
    const lit = g.createLinearGradient(...at(0, 0), ...at(side, 0));
    lit.addColorStop(0, 'rgb(176 150 116)');
    lit.addColorStop(0.35, 'rgb(255 242 214)');
    lit.addColorStop(1, 'rgb(236 214 178)');
    shape(g, page, lit);
    g.strokeStyle = 'rgb(255 248 232)';
    draft(g, page, fat * 0.8, { closed: true });
    g.strokeStyle = 'rgb(120 84 56 / 0.75)';
    for (let i = 0; i < 7; i++) {
      const v = -0.76 + i * 0.25;
      const far = i === 6 ? 0.55 : 0.88;
      draft(g, [0.14, 0.4, far].map((u) => at(u * side, v)), fat * 0.75); // prettier-ignore
    }
  }
}

/** A pencil, `long` meters, its middle at `x`, `y`, `up`: which way it lies, and how far it has tipped. */
export function drawPencil(
  g: Pen,
  { p, wide }: Stage,
  { at: [x, y, up], long, way, tips = 0 }: { at: P3; long: number; way: number; tips?: number },
): void {
  const [c, n] = [Math.cos(way) * Math.cos(tips), Math.sin(way) * Math.cos(tips)];
  const on = (k: number): V2 => p(x + c * k * long, y + n * k * long, up - Math.sin(tips) * k * long); // prettier-ignore
  for (const [fat, wood, rubber, lead] of [
    [0.062, 'rgb(255 236 190)', 'rgb(255 190 176)', 'rgb(255 236 214)'],
    [0.04, 'rgb(236 160 40)', 'rgb(214 88 78)', 'rgb(60 40 30)'],
  ] as const) {
    for (const [from, to, color] of [
      [-0.5, -0.4, rubber],
      [-0.4, 0.38, wood],
      [0.38, 0.5, lead],
    ] as const) {
      g.strokeStyle = color;
      draft(g, [on(from), on(to)], wide * fat * (color === lead ? 0.6 : 1));
    }
  }
}

/** A dark board on a wall, with a frame of wood and a few lines of chalk. */
export function drawBoard(
  g: Pen,
  stage: Stage,
  {
    x,
    y,
    up,
    long,
    high,
    written,
  }: { x: number; y: number; up: number; long: number; high: number; written: number },
): void {
  const { p, wide } = stage;
  const [a, b] = [x - long / 2, x + long / 2];
  pane(g, stage, [[a, y, up], [b, y, up], [b, y, up + high], [a, y, up + high]], [255, 196, 132], { holds: 0.05, fat: 2 }); // prettier-ignore
  g.strokeStyle = rgb(PLAIN, 0.5);
  [0.9, 0.62, 0.8].forEach((far, i) => {
    const h = up + high * (0.76 - i * 0.24);
    draft(g, [p(a + 0.14, y, h), p(mix(a + 0.14, b - 0.14, far), y, h)], wide * 0.012, {
      to: Math.min(1, Math.max(0, written * 3 - i)),
    });
  });
}

/** The counter the food is given out over, long and lit, before us: its top is where a cat walks. */
export function drawBar(
  g: Pen,
  stage: Stage,
  { y, deep, up }: { y: number; deep: number; up: number },
): void {
  const { p, wide } = stage;
  const half = 4;
  pane(g, stage, [[-half, y + deep, up], [half, y + deep, up], [half, y + deep, 0], [-half, y + deep, 0]], [226, 190, 146], { holds: 0.1, line: 0.9 }); // prettier-ignore
  const fat = Math.max(2, wide * 0.013);
  // Its front: panels, and one long light under the edge.
  for (let k = -5; k < 5; k++) {
    const [a, b] = [k * 0.72 + 0.05, k * 0.72 + 0.67];
    g.strokeStyle = rgb([226, 190, 146], 0.5);
    draft(
      g,
      [
        p(a, y + deep, up - 0.2),
        p(b, y + deep, up - 0.2),
        p(b, y + deep, 0.1),
        p(a, y + deep, 0.1),
      ],
      fat * 0.7,
      { closed: true },
    );
  }
  const lit = g.createLinearGradient(...p(0, y, up), ...p(0, y + deep, up));
  lit.addColorStop(0, 'rgb(112 92 72)');
  lit.addColorStop(1, 'rgb(62 50 42)');
  const top = [p(-half, y, up), p(half, y, up), p(half, y + deep, up), p(-half, y + deep, up)];
  shape(g, top, lit);
  g.strokeStyle = rgb([255, 226, 186]);
  draft(g, top, fat, { closed: true });
  const under = g.createLinearGradient(...p(0, y + deep, up), ...p(0, y + deep, up - 0.5));
  under.addColorStop(0, rgb(LAMP, 0.34));
  under.addColorStop(1, rgb(LAMP, 0));
  shape(g, [p(-half, y + deep, up), p(half, y + deep, up), p(half, y + deep, up - 0.5), p(-half, y + deep, up - 0.5)], under); // prettier-ignore
}

/** A tray with a bowl, a cup and a roll on it, `up` high. */
export function drawTray(g: Pen, stage: Stage, x: number, y: number, up: number, size = 0.2): void {
  const { p, wide } = stage;
  const at = (u: number, v: number, h = 0): V2 => p(x + u * size, y + v * size * 0.72, up + h * size); // prettier-ignore
  const plate = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
  shape(g, plate, 'rgb(120 50 34)');
  g.strokeStyle = 'rgb(255 160 120)';
  const fat = Math.max(1.5, wide * size * 0.05);
  draft(g, plate, fat, { closed: true });
  const round = (u: number, v: number, r: number, fill: string, line: string, h = 0.12): void => {
    const [cx, cy] = at(u, v, h);
    const [ex] = at(u + r, v, h);
    const [, ey] = at(u, v + r, h);
    g.beginPath();
    g.ellipse(cx, cy, Math.abs(ex - cx), Math.abs(ey - cy), 0, 0, 7);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = fat * 0.8;
    g.stroke();
  };
  round(-0.35, 0, 0.45, 'rgb(236 190 120)', 'rgb(255 240 214)');
  round(0.5, -0.4, 0.22, 'rgb(196 226 170)', 'rgb(240 255 226)', 0.3);
  round(0.5, 0.42, 0.27, 'rgb(214 132 66)', 'rgb(255 206 150)');
}

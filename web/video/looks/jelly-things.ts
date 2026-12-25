/**
 * What goes with a bus that runs on jelly: jelly itself, the jar it comes out of, the pump and its
 * hose, the toaster and its two slices, backpacks in the air, and frost on the glass we look through.
 */
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { chance, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Put } from './jelly-bus.ts';

const TYPE = "'Geist Variable'";
const EDGE: Ink = [255, 236, 200];
const NIGHT: Ink = [22, 14, 14];
const STEEL: Ink = [214, 216, 212];

export const blend = (a: Ink, b: Ink, t: number): Ink => [
  Math.round(mix(a[0], b[0], t)),
  Math.round(mix(a[1], b[1], t)),
  Math.round(mix(a[2], b[2], t)),
];

const route = (g: Pen, line: readonly V2[]): void => {
  g.beginPath();
  line.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
};

/** A closed line filled with jelly: deep below, light at its rim, and one line of light around it. */
export function gel(g: Pen, line: readonly V2[], ink: Ink, fat: number, much = 1): void {
  if (line.length < 3 || much <= 0) return;
  const ys = line.map(([, y]) => y);
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  g.save();
  g.globalAlpha *= clamp(much);
  const body = g.createLinearGradient(0, y0, 0, y1 + 1);
  body.addColorStop(0, rgb(blend(ink, [255, 240, 255], 0.16)));
  body.addColorStop(0.45, rgb(ink));
  body.addColorStop(1, rgb(blend(ink, NIGHT, 0.42)));
  route(g, line);
  g.fillStyle = body;
  g.fill();
  g.save();
  g.clip();
  g.lineJoin = 'round';
  for (const [wide, light] of [
    [5.2, 0.16],
    [3, 0.22],
  ] as const) {
    route(g, line);
    g.strokeStyle = rgb(blend(ink, [255, 236, 255], 0.55), light);
    g.lineWidth = fat * wide;
    g.stroke();
  }
  g.restore();
  route(g, line);
  g.strokeStyle = rgb(blend(ink, [255, 244, 255], 0.62));
  g.lineWidth = fat;
  g.lineJoin = 'round';
  g.stroke();
  g.restore();
}

/** A streak of light on something wet. */
export function glint(g: Pen, points: readonly V2[], fat: number, much = 0.85): void {
  g.strokeStyle = `rgb(255 246 255 / ${clamp(much).toFixed(3)})`;
  draft(g, points.length > 2 ? soft(points, false, 5) : points, fat);
}

/** A ribbon along `points`, `wide(s)` pixels to each side at the share `s` of it. */
export function ribbon(points: readonly V2[], wide: (s: number) => number): V2[] {
  const n = points.length;
  const left: V2[] = [];
  const right: V2[] = [];
  points.forEach(([x, y], i) => {
    const [px, py] = points[Math.max(0, i - 1)] ?? [x, y];
    const [nx, ny] = points[Math.min(n - 1, i + 1)] ?? [x, y];
    const long = Math.hypot(nx - px, ny - py) || 1;
    const w = wide(i / (n - 1));
    left.push([x + ((ny - py) / long) * w, y - ((nx - px) / long) * w]);
    right.push([x - ((ny - py) / long) * w, y + ((nx - px) / long) * w]);
  });
  return [...left, ...right.reverse()];
}

/** A place on the curve from `a` to `d` that leaves towards `b` and comes in from `c`. */
export const bend = (a: V2, b: V2, c: V2, d: V2, count = 26): V2[] =>
  Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
    return [
      a[0] * k[0] + b[0] * k[1] + c[0] * k[2] + d[0] * k[3],
      a[1] * k[0] + b[1] * k[1] + c[1] * k[2] + d[1] * k[3],
    ];
  });

/** Half as wide as the jar is at each height, in its own heights: foot, belly, shoulder, neck, rim. */
const JAR: readonly V2[] = [
  [0.3, 0],
  [0.36, 0.025],
  [0.385, 0.09],
  [0.39, 0.4],
  [0.385, 0.66],
  [0.35, 0.755],
  [0.3, 0.81],
  [0.285, 0.85],
];
const RIM = { half: 0.315, low: 0.85, high: 0.965 } as const;

export interface Jar {
  /** The middle of it in the picture, and how high it is there. */
  readonly at: V2;
  readonly high: number;
  /** How far it is tipped over to the left, in radians: 0 stands upright. */
  readonly tips: number;
  readonly ink: Ink;
  readonly t: number;
  /** How high the jelly in it stands, as a share of its height above its lowest place. */
  readonly level: number;
  readonly line: number;
  readonly word?: string;
}
/** A place of the jar: across it, and up from its foot, in its own heights. */
export const onJar =
  ({ at: [x, y], high, tips }: Pick<Jar, 'at' | 'high' | 'tips'>) =>
  (across: number, up: number): V2 => {
    const [c, n] = [Math.cos(tips), Math.sin(tips)];
    const [a, b] = [across * high, (0.48 - up) * high];
    return [x + a * c + b * n, y - a * n + b * c];
  };

/** A glass jar of jelly with its lid off, its label, and what is still in it. */
export function drawJar(g: Pen, jar: Jar): void {
  const { ink, t, level, line, word, high } = jar;
  const p = onJar(jar);
  const half = soft(JAR, false, 5);
  const wall = [...half.map(([w, u]) => p(w, u)), ...[...half].reverse().map(([w, u]) => p(-w, u))];
  const inner = [
    ...half.map(([w, u]) => p(w * 0.93, 0.02 + u * 0.985)),
    ...[...half].reverse().map(([w, u]) => p(-w * 0.93, 0.02 + u * 0.985)),
  ];
  const [cx, cy] = p(0, 0.45);
  gleam(g, [cx, cy], high * 0.95, ink, 0.3);
  route(g, wall);
  g.fillStyle = 'rgb(38 28 44 / 0.88)';
  g.fill();
  // What is in it lies level, whatever way the jar is held, and shivers.
  const ys = inner.map(([, y]) => y);
  const xs = inner.map(([x]) => x);
  const [low, over] = [Math.max(...ys), Math.min(...ys)];
  const y0 = mix(low, over, level);
  const [x0, x1] = [Math.min(...xs) - 4, Math.max(...xs) + 4];
  g.save();
  route(g, inner);
  g.clip();
  const top = Array.from({ length: 25 }, (_, i): V2 => {
    const x = mix(x0, x1, i / 24);
    return [
      x,
      y0 + high * 0.012 * Math.sin(i * 0.9 + t * 6) + high * 0.008 * Math.sin(i * 0.45 - t * 9.8),
    ];
  });
  const body = g.createLinearGradient(0, y0, 0, low);
  body.addColorStop(0, rgb(blend(ink, [255, 240, 255], 0.2)));
  body.addColorStop(0.3, rgb(ink));
  body.addColorStop(1, rgb(blend(ink, NIGHT, 0.45)));
  shape(g, [...top, [x1, low + 9], [x0, low + 9]], body);
  g.strokeStyle = rgb(blend(ink, [255, 244, 255], 0.7));
  draft(g, top, line);
  // Whole grapes in it, and air.
  for (let i = 0; i < 13; i++) {
    const [gx, gy] = [
      mix(x0, x1, 0.06 + 0.88 * chance(i, 51)),
      mix(y0, low, 0.16 + 0.8 * chance(i, 52)) + high * 0.008 * Math.sin(t * 5 + i),
    ];
    const r = high * mix(0.022, 0.055, chance(i, 53));
    g.beginPath();
    g.arc(gx, gy, r, 0, 7);
    g.fillStyle = rgb(blend(ink, NIGHT, 0.38), 0.75);
    g.fill();
    g.beginPath();
    g.arc(gx - r * 0.3, gy - r * 0.34, r * 0.24, 0, 7);
    g.fillStyle = 'rgb(255 236 255 / 0.55)';
    g.fill();
  }
  g.restore();
  if (word !== undefined) {
    const label = (w: number, u: number): V2 =>
      p(w * (0.392 - 0.03 * (Math.abs(u - 0.4) / 0.3) ** 4), u);
    const paper = [
      ...[-1, -0.5, 0, 0.5, 1].map((w) => label(w, 0.17)),
      ...[1, 0.5, 0, -0.5, -1].map((w) => label(w, 0.63)),
    ];
    shape(g, paper, 'rgb(255 240 210)');
    g.strokeStyle = rgb(blend(ink, NIGHT, 0.15));
    for (const u of [0.205, 0.595]) draft(g, [label(-1, u), label(1, u)], line * 1.5);
    const [o, r, d] = [p(0, 0.33), p(0.1, 0.33), p(0, 0.23)];
    g.save();
    g.transform(
      (r[0] - o[0]) / 100,
      (r[1] - o[1]) / 100,
      (d[0] - o[0]) / 100,
      (d[1] - o[1]) / 100,
      ...o,
    );
    g.fillStyle = rgb(blend(ink, NIGHT, 0.3));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 200px ${TYPE}`;
    const k = 620 / g.measureText(word).width;
    g.scale(k, k);
    g.fillText(word, 0, 6);
    g.restore();
    // Three grapes and a leaf over the word.
    for (const [w, u] of [
      [-0.075, 0.5],
      [0.075, 0.5],
      [0, 0.452],
    ] as const) {
      const [x, y] = p(w, u);
      g.beginPath();
      g.arc(x, y, high * 0.052, 0, 7);
      g.fillStyle = rgb(ink);
      g.fill();
      g.strokeStyle = rgb(blend(ink, NIGHT, 0.4));
      g.lineWidth = line * 0.7;
      g.stroke();
    }
    shape(
      g,
      soft([p(0.01, 0.55), p(0.07, 0.585), p(0.13, 0.565), p(0.075, 0.54)], true, 4),
      'rgb(120 178 84)',
    );
  }
  // The glass: its line, and two lights along its side.
  g.strokeStyle = rgb([246, 236, 250]);
  draft(g, wall, line, { closed: true });
  glint(g, [p(-0.31, 0.12), p(-0.318, 0.4), p(-0.31, 0.66)], line * 2.4, 0.75);
  glint(g, [p(0.325, 0.5), p(0.32, 0.67)], line * 1.7, 0.5);
  // Its rim, open towards where it pours.
  const rim = [
    p(RIM.half, RIM.low),
    p(RIM.half, RIM.high),
    p(-RIM.half, RIM.high),
    p(-RIM.half, RIM.low),
  ];
  shape(g, rim, 'rgb(74 58 84 / 0.92)');
  g.strokeStyle = rgb([246, 236, 250]);
  draft(g, rim, line, { closed: true });
  for (const u of [0.888, 0.926])
    draft(g, [p(-RIM.half * 0.94, u), p(RIM.half * 0.94, u - 0.012)], line * 0.6);
}

/** Where the jelly leaves the jar: its lower lip, and the middle of what comes out. */
export function lipOf(jar: Pick<Jar, 'at' | 'high' | 'tips'>): { lip: V2; mid: V2; ahead: V2 } {
  const p = onJar(jar);
  const [lip, over] = [p(-RIM.half * 0.9, RIM.high), p(RIM.half * 0.2, RIM.high)];
  const [a, b] = [p(0, 0), p(0, 1)];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return {
    lip,
    mid: [(lip[0] + over[0]) / 2, (lip[1] + over[1]) / 2],
    ahead: [(b[0] - a[0]) / long, (b[1] - a[1]) / long],
  };
}

/**
 * Jelly that falls out of a jar down to `to`: thick, slow, in lumps that go down with it. `far` is how
 * far down it has come yet.
 */
export function pour(
  g: Pen,
  jar: Pick<Jar, 'at' | 'high' | 'tips'>,
  to: V2,
  {
    ink,
    t,
    line,
    far = 1,
    thin = 1,
  }: { ink: Ink; t: number; line: number; far?: number; thin?: number },
): void {
  if (far <= 0) return;
  const { mid, ahead } = lipOf(jar);
  const { high } = jar;
  const start: V2 = [mid[0] - ahead[0] * high * 0.07, mid[1] - ahead[1] * high * 0.07];
  const falls = to[1] - mid[1];
  const x = to[0];
  const whole = bend(
    start,
    [mid[0] + ahead[0] * high * 0.22, mid[1] + ahead[1] * high * 0.22],
    [x, mid[1] + falls * 0.25],
    [x, to[1]],
    44,
  );
  const count = Math.max(3, Math.ceil(whole.length * clamp(far)));
  const path = whole
    .slice(0, count)
    .map(([a, b], i): V2 => [a + high * 0.008 * Math.sin(i * 0.28 - t * 5) * (i / 44), b]);
  const share = (count - 1) / (whole.length - 1);
  const wide = (s: number): number => {
    const u = s * share;
    const lump = 1 + 0.17 * Math.sin(u * 15 - t * 7.2) * smooth(u / 0.25);
    const end =
      far < 1 ? Math.sqrt(clamp((1 - s) / 0.16)) * (1 + 0.5 * smooth((s - 0.7) / 0.2)) : 1;
    return high * thin * mix(0.185, 0.098, smooth(u / 0.55)) * lump * end;
  };
  gel(g, ribbon(path, wide), ink, line);
  // The light on it runs down with the lumps.
  const lit = path.map(([a, b], i): V2 => [a - wide(i / (count - 1)) * 0.42, b]);
  glint(g, lit.slice(Math.floor(count * 0.14), Math.ceil(count * 0.96)), line * 1.9, 0.6);
  for (let k = 0; k < 4; k++) {
    const u = (((k / 4 + t * 0.55) % 1) + 1) % 1;
    const i = Math.floor(u * (count - 5));
    glint(g, lit.slice(i, i + 5), line * 3.2, 0.85 * Math.sin(Math.PI * u));
  }
}

/** Jelly in a heap on what it falls on: `r` to each side, `up` high, shivering. */
export function heap(
  g: Pen,
  [x, y]: V2,
  r: number,
  up: number,
  ink: Ink,
  t: number,
  line: number,
): void {
  const edge = Array.from({ length: 33 }, (_, i): V2 => {
    const a = Math.PI - (i / 32) * Math.PI;
    const wave = 1 + 0.05 * Math.sin(a * 5 + t * 8) + 0.035 * Math.sin(a * 3 - t * 11);
    return [x + Math.cos(a) * r * wave, y - Math.sin(a) ** 0.8 * up * wave];
  });
  const foot = Array.from({ length: 17 }, (_, i): V2 => {
    const a = (i / 16) * Math.PI;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.24];
  });
  gel(g, [...edge, ...foot], ink, line);
  glint(
    g,
    [
      [x - r * 0.62, y - up * 0.42],
      [x - r * 0.42, y - up * 0.68],
      [x - r * 0.16, y - up * 0.8],
    ],
    line * 2.2,
    0.8,
  );
}

/** A box on a stage: its near face, the side of it we see, and its top, each in its own tone. */
export function crate(
  g: Pen,
  put: Put,
  [x0, x1, y0, y1, z0, z1]: readonly [number, number, number, number, number, number],
  {
    ink,
    line,
    tones = [0.5, 0.32, 0.66],
    edge = EDGE,
  }: { ink: Ink; line: number; tones?: readonly [number, number, number]; edge?: Ink },
): void {
  const faces: readonly (readonly [V2[], number])[] = [
    [[put(x0, y0, z1), put(x0, y1, z1), put(x0, y1, z0), put(x0, y0, z0)], tones[1]],
    [[put(x1, y1, z1), put(x1, y0, z1), put(x1, y0, z0), put(x1, y1, z0)], tones[1]],
    [[put(x0, y0, z1), put(x1, y0, z1), put(x1, y1, z1), put(x0, y1, z1)], tones[2]],
    [[put(x0, y1, z1), put(x1, y1, z1), put(x1, y1, z0), put(x0, y1, z0)], tones[0]],
  ];
  for (const [points, tone] of faces) {
    const sum = points.reduce((all, [x, y], i) => {
      const [nx, ny] = points[(i + 1) % 4] ?? [x, y];
      return all + x * ny - nx * y;
    }, 0);
    if (sum <= 0) continue;
    shape(g, points, rgb(blend(NIGHT, ink, tone)));
    g.strokeStyle = rgb(edge);
    draft(g, points, line, { closed: true });
  }
}

/** Words on an upright board from `x0` to `x1`, as large as they fit. */
export function letters(
  g: Pen,
  put: Put,
  [x0, x1, y, z]: readonly [number, number, number, number],
  word: string,
  high: number,
  color: string,
): void {
  const x = (x0 + x1) / 2;
  const [o, r, u] = [put(x, y, z), put(x + 0.1, y, z), put(x, y, z + 0.1)];
  g.save();
  g.transform(
    (r[0] - o[0]) / 100,
    (r[1] - o[1]) / 100,
    (o[0] - u[0]) / 100,
    (o[1] - u[1]) / 100,
    ...o,
  );
  g.font = `800 200px ${TYPE}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const k = Math.min(((x1 - x0) * 1000) / g.measureText(word).width, (high * 1000) / 200);
  g.scale(k, k);
  g.fillStyle = color;
  g.fillText(word, 0, 8);
  g.restore();
}

/** A pump of the old kind: a body with a dial, a glass over it with jelly in it, and a board with its name. */
export function drawPump(
  g: Pen,
  put: Put,
  {
    ink,
    word,
    t,
    level,
    line,
    lit = 1,
    puffs = 0,
  }: {
    ink: Ink;
    word: string;
    t: number;
    level: number;
    line: number;
    lit?: number;
    puffs?: number;
  },
): void {
  const [ox, oy] = put(0, 0, 2.2);
  const m = Math.abs(put(0.5, 0, 2.2)[0] - put(-0.5, 0, 2.2)[0]);
  gleam(g, [ox, oy], m * 2.6, ink, 0.34 * lit);
  const f = 1 + 0.05 * puffs;
  shape(
    g,
    [put(-0.62, 0.5, 0), put(0.62, 0.5, 0), put(0.62, -0.4, 0), put(-0.62, -0.4, 0)],
    'rgb(0 0 0 / 0.5)',
  );
  crate(g, put, [-0.5, 0.5, -0.32, 0.32, 0, 0.14], { ink: STEEL, line });
  crate(g, put, [-0.42 * f, 0.42 * f, -0.28, 0.28, 0.14, 1.5], {
    ink: [255, 206, 120],
    line,
    tones: [0.52, 0.3, 0.7],
  });
  // A dial that runs, and the hook of its hose.
  const [dx, dy] = put(0, 0.29, 1.1);
  const r = m * 0.25;
  g.beginPath();
  g.arc(dx, dy, r, 0, 7);
  g.fillStyle = 'rgb(255 246 226)';
  g.fill();
  g.strokeStyle = rgb(NIGHT);
  g.lineWidth = line * 1.3;
  g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    draft(
      g,
      [
        [dx + Math.cos(a) * r * 0.74, dy + Math.sin(a) * r * 0.74],
        [dx + Math.cos(a) * r * 0.9, dy + Math.sin(a) * r * 0.9],
      ],
      line * 0.8,
    );
  }
  const turn = (1 - level) * 9 - 1.5;
  g.strokeStyle = rgb(blend(ink, NIGHT, 0.1));
  draft(
    g,
    [
      [dx, dy],
      [dx + Math.cos(turn) * r * 0.7, dy + Math.sin(turn) * r * 0.7],
    ],
    line * 1.8,
  );
  g.strokeStyle = rgb(NIGHT, 0.7);
  for (const z of [0.34, 0.46, 0.58]) draft(g, [put(-0.26, 0.29, z), put(0.26, 0.29, z)], line);
  // The glass.
  const [low, high] = [1.5, 2.36];
  const glass = [
    put(-0.33, 0.05, low),
    put(-0.33, 0.05, high),
    put(0.33, 0.05, high),
    put(0.33, 0.05, low),
  ];
  shape(g, glass, 'rgb(40 28 44)');
  const z1 = mix(low + 0.03, high - 0.06, clamp(level));
  const top = Array.from({ length: 13 }, (_, i): V2 =>
    put(mix(-0.32, 0.32, i / 12), 0.05, z1 + 0.018 * Math.sin(i * 0.9 + t * 9)),
  );
  const body = g.createLinearGradient(0, put(0, 0, high)[1], 0, put(0, 0, low)[1]);
  body.addColorStop(0, rgb(blend(ink, [255, 236, 255], 0.22)));
  body.addColorStop(1, rgb(blend(ink, NIGHT, 0.3)));
  shape(g, [...top, put(0.32, 0.05, low), put(-0.32, 0.05, low)], body);
  for (let i = 0; i < 8; i++) {
    const up = (chance(i, 61) + t * (0.35 + 0.4 * chance(i, 62))) % 1;
    const [bx, by] = put(mix(-0.26, 0.26, chance(i, 63)), 0.05, mix(low, z1, up));
    g.beginPath();
    g.arc(bx, by, m * mix(0.014, 0.034, chance(i, 64)), 0, 7);
    g.strokeStyle = 'rgb(255 236 255 / 0.7)';
    g.lineWidth = line * 0.5;
    g.stroke();
  }
  g.strokeStyle = rgb([246, 236, 250]);
  draft(g, glass, line, { closed: true });
  glint(g, [put(-0.25, 0.05, low + 0.12), put(-0.25, 0.05, high - 0.12)], line * 2, 0.7);
  crate(g, put, [-0.42, 0.42, -0.26, 0.26, high, high + 0.12], { ink: [255, 206, 120], line });
  // Its board, lit from inside.
  const [b0, b1] = [high + 0.18, high + 0.92];
  crate(g, put, [-0.98, 0.98, -0.12, 0.12, b0, b1], {
    ink,
    line: line * 1.2,
    tones: [0.84 + 0.16 * lit, 0.5, 0.7],
    edge: [255, 244, 255],
  });
  letters(g, put, [-0.86, 0.86, 0.125, (b0 + b1) / 2], word, 0.6, 'rgb(255 250 240)');
}

/** A hose through `points`, `fat` pixels wide, with lumps of jelly on their way through it at these shares. */
export function drawHose(
  g: Pen,
  points: readonly V2[],
  fat: number,
  lumps: readonly { at: number; big: number }[],
  ink: Ink,
  line: number,
): void {
  const wide = (s: number): number =>
    fat / 2 +
    lumps.reduce(
      (sum, { at, big }) =>
        sum + fat * 0.62 * big * Math.exp(-(((s - at) / (0.055 * Math.max(1, big))) ** 2)),
      0,
    );
  const body = ribbon(points, wide);
  shape(g, body, 'rgb(36 26 34)');
  for (const { at, big } of lumps) {
    if (at < 0 || at > 1 || big <= 0) continue;
    const [x, y] = points[Math.round(at * (points.length - 1))] ?? [0, 0];
    g.save();
    route(g, body);
    g.clip();
    gleam(g, [x, y], fat * 2.1 * big, blend(ink, [255, 236, 255], 0.2), 1);
    gleam(g, [x, y], fat * 1.4 * big, ink, 1);
    g.restore();
  }
  g.strokeStyle = rgb(EDGE);
  draft(g, body, line, { closed: true });
}

/** Half the outline of a slice of bread, from its foot up: how wide at each height, in its own width. */
const BREAD: readonly V2[] = [
  [0.4, 0],
  [0.44, 0.03],
  [0.44, 0.5],
  [0.49, 0.62],
  [0.5, 0.74],
  [0.45, 0.87],
  [0.32, 0.94],
  [0.14, 0.965],
];
export interface Slice {
  /** Its foot's middle, how wide it is, and how far it is turned in the picture. */
  readonly put: (across: number, up: number) => V2;
  /** So much of it, from its top down, is seen. */
  readonly out?: number;
  readonly line: number;
  readonly frost?: number;
  readonly seed?: number;
  /** Which way its crust is seen, in its own widths. */
  readonly thick?: V2;
}
/** A slice of toast. */
export function drawSlice(
  g: Pen,
  { put, out = 1, line, frost = 0, seed = 0, thick = [0.07, 0.05] }: Slice,
): void {
  if (out <= 0.02) return;
  const low = 0.965 * (1 - out);
  const half = soft(BREAD, false, 5).filter(([, u]) => u >= low);
  const first = half[0];
  if (first === undefined) return;
  const rim = (k: number, dx = 0, du = 0): V2[] => {
    const right: V2[] = [[first[0], low], ...half];
    const mid = 0.5 * 0.965;
    const one = ([w, u]: V2, side: number): V2 =>
      put(side * w * k + dx, Math.max(low, mid + (u - mid) * k) + du);
    return [...right.map((c) => one(c, 1)), ...[...right].reverse().map((c) => one(c, -1))];
  };
  shape(g, rim(1, thick[0], thick[1]), 'rgb(112 58 24)');
  g.strokeStyle = 'rgb(226 150 84)';
  draft(g, rim(1, thick[0], thick[1]), line, { closed: true });
  shape(g, rim(1), 'rgb(150 82 36)');
  const [, y1] = put(0, 1);
  const [, y0] = put(0, low);
  const face = g.createLinearGradient(0, y1, 0, y0 + 1);
  face.addColorStop(0, 'rgb(232 170 92)');
  face.addColorStop(1, 'rgb(206 134 62)');
  shape(g, rim(0.86), face);
  g.save();
  route(g, rim(0.86));
  g.clip();
  // Where the wires were, and its crumb.
  g.strokeStyle = 'rgb(146 80 34 / 0.5)';
  for (const w of [-0.27, -0.09, 0.09, 0.27]) draft(g, [put(w, 0.06), put(w, 0.86)], line * 2.4);
  for (let i = 0; i < 16; i++) {
    const [x, y] = put(
      mix(-0.38, 0.38, chance(i, 71 + seed)),
      mix(0.05, 0.85, chance(i, 72 + seed)),
    );
    g.beginPath();
    g.arc(x, y, line * mix(0.5, 1.2, chance(i, 73)), 0, 7);
    g.fillStyle = 'rgb(255 214 146 / 0.7)';
    g.fill();
  }
  if (frost > 0) {
    // Frost sits on its top and comes down over it.
    for (let i = 0; i < 90; i++) {
      const u = 0.92 - 0.75 * chance(i, 81 + seed) ** 1.7;
      const [x, y] = put(mix(-0.46, 0.46, chance(i, 82 + seed)), u);
      const r = line * mix(0.7, 2.3, chance(i, 83));
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = `rgb(246 246 242 / ${(frost * mix(0.35, 0.9, chance(i, 84))).toFixed(3)})`;
      g.fill();
    }
  }
  g.restore();
  g.strokeStyle = 'rgb(255 214 150)';
  draft(g, rim(1), line, { closed: true });
  if (frost > 0) {
    g.strokeStyle = `rgb(250 250 246 / ${(0.95 * frost).toFixed(3)})`;
    const ridge = soft(BREAD, false, 5).filter(([, u]) => u > Math.max(low, 0.6));
    draft(
      g,
      [
        ...ridge.map(([w, u]) => put(w * 0.985, u)),
        ...[...ridge].reverse().map(([w, u]) => put(-w * 0.985, u)),
      ],
      line * 2.6,
    );
  }
}

/**
 * A toaster with two slices side by side: 1.5 wide, 0.8 deep, 0.86 high in the measure of `put`. `out`
 * says how far each slice stands out of it, `lever` how far down its lever is.
 */
export function drawToaster(
  g: Pen,
  put: Put,
  {
    out,
    lever = 0,
    line,
    frost = 0,
    glow = 0,
  }: {
    out: readonly [number, number];
    lever?: number;
    line: number;
    frost?: number;
    glow?: number;
  },
): void {
  const [w, d, h] = [0.76, 0.4, 0.86];
  const round = (y: number): V2[] => {
    const r = 0.2;
    const arc = (cx: number, from: number): V2[] =>
      Array.from({ length: 7 }, (_, i) => {
        const a = from + (i / 6) * (Math.PI / 2);
        return put(cx + Math.cos(a) * r, y, h - r + Math.sin(a) * r);
      });
    return [put(w, y, 0.06), ...arc(w - r, 0), ...arc(-w + r, Math.PI / 2), put(-w, y, 0.06)];
  };
  shape(
    g,
    [
      put(-w - 0.1, d + 0.1, 0),
      put(w + 0.1, d + 0.1, 0),
      put(w + 0.1, -d, 0),
      put(-w - 0.1, -d, 0),
    ],
    'rgb(0 0 0 / 0.55)',
  );
  const [far, near] = [round(-d), round(d)];
  // Its top and its ends are the way from the far outline to the near one.
  for (let i = 0; i + 1 < near.length; i++) {
    const quad = [far[i], far[i + 1], near[i + 1], near[i]].filter((c) => c !== undefined);
    const tone = Math.sin((i / (near.length - 2)) * Math.PI);
    shape(g, quad, rgb(blend(NIGHT, STEEL, 0.34 + 0.5 * tone)));
    g.strokeStyle = rgb(blend(NIGHT, STEEL, 0.34 + 0.5 * tone));
    draft(g, quad, 1.2, { closed: true });
  }
  g.strokeStyle = rgb(EDGE);
  draft(g, far, line);
  // Two slots, one before the other, and what stands in them.
  (
    [
      [-0.16, 0],
      [0.16, 1],
    ] as const
  ).forEach(([y, i]) => {
    const slot = [
      put(-0.56, y - 0.075, h),
      put(0.56, y - 0.075, h),
      put(0.56, y + 0.075, h),
      put(-0.56, y + 0.075, h),
    ];
    shape(g, slot, glow > 0 ? rgb(blend(NIGHT, [255, 120, 50], 0.75 * glow)) : 'rgb(16 11 12)');
    g.strokeStyle = rgb(NIGHT);
    draft(g, slot, line * 0.8, { closed: true });
    const much = out[i];
    if (much > 0.02) {
      drawSlice(g, {
        // What is still inside is not drawn: its foot lies so far under the slot.
        put: (a, u) => put(a * 1.02, y, h + (u - 0.965 * (1 - much)) * 1.0),
        out: much,
        line,
        frost,
        seed: i * 9,
        thick: [0.035, 0.03],
      });
    }
  });
  const front = g.createLinearGradient(...put(0, d, h), ...put(0, d, 0));
  front.addColorStop(0, rgb(blend(NIGHT, STEEL, 0.92)));
  front.addColorStop(0.35, rgb(blend(NIGHT, STEEL, 0.6)));
  front.addColorStop(1, rgb(blend(NIGHT, STEEL, 0.3)));
  shape(g, near, front);
  g.strokeStyle = rgb(EDGE);
  draft(g, near, line, { closed: true });
  // A light along its cheek, a dial, its feet.
  glint(g, [put(-0.6, d, 0.24), put(-0.6, d, 0.6)], line * 2.6, 0.7);
  g.strokeStyle = rgb(NIGHT, 0.75);
  for (const z of [0.2, 0.28]) draft(g, [put(-0.4, d, z), put(0.62, d, z)], line * 0.9);
  const [kx, ky] = put(0.3, d, 0.5);
  const r = Math.abs(put(0.4, d, 0.5)[0] - kx);
  g.beginPath();
  g.arc(kx, ky, r, 0, 7);
  g.fillStyle = 'rgb(255 108 70)';
  g.fill();
  g.strokeStyle = rgb(EDGE);
  g.lineWidth = line * 0.8;
  g.stroke();
  // The lever, in its groove at the right.
  g.strokeStyle = rgb(NIGHT);
  draft(g, [put(0.6, d, 0.66), put(0.6, d, 0.36)], line * 1.6);
  const z = mix(0.64, 0.38, lever);
  shape(
    g,
    [
      put(0.5, d + 0.05, z - 0.05),
      put(0.7, d + 0.05, z - 0.05),
      put(0.7, d + 0.05, z + 0.05),
      put(0.5, d + 0.05, z + 0.05),
    ],
    'rgb(30 20 20)',
  );
  g.strokeStyle = rgb(EDGE);
  draft(
    g,
    [
      put(0.5, d + 0.05, z - 0.05),
      put(0.7, d + 0.05, z - 0.05),
      put(0.7, d + 0.05, z + 0.05),
      put(0.5, d + 0.05, z + 0.05),
    ],
    line * 0.8,
    { closed: true },
  );
  if (frost > 0) {
    for (let i = 0; i < 70; i++) {
      const [a, up] = [mix(-0.72, 0.72, chance(i, 91)), h - 0.02 - 0.5 * chance(i, 92) ** 2.4];
      const [x, y] = put(a, d, up);
      g.beginPath();
      g.arc(x, y, line * mix(0.6, 1.9, chance(i, 93)), 0, 7);
      g.fillStyle = `rgb(248 248 244 / ${(frost * mix(0.3, 0.85, chance(i, 94))).toFixed(3)})`;
      g.fill();
    }
  }
}

/** A backpack in the air: `r` half its height in the picture, turned by `turn`. */
export function drawPack(
  g: Pen,
  [x, y]: V2,
  r: number,
  turn: number,
  wear: Ink,
  line: number,
  open = 0,
): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  const body = (w0: number, h0: number, w: number, h: number, c: number, fill: string): void => {
    g.beginPath();
    g.roundRect(w0 * r, h0 * r, w * r, h * r, c * r);
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = rgb(blend(wear, EDGE, 0.6));
    g.lineWidth = line;
    g.stroke();
  };
  g.lineJoin = 'round';
  // Its straps fly after it.
  g.strokeStyle = rgb(blend(NIGHT, wear, 0.7));
  for (const side of [-1, 1])
    draft(
      g,
      soft(
        [
          [side * 0.5 * r, -0.7 * r],
          [side * 1.12 * r, -0.2 * r],
          [side * 0.98 * r, 0.5 * r],
          [side * 0.62 * r, 0.72 * r],
        ],
        false,
        5,
      ),
      line * 2.2,
    );
  g.beginPath();
  g.arc(0, -1.0 * r, 0.2 * r, Math.PI, 0);
  g.strokeStyle = rgb(blend(wear, EDGE, 0.4));
  g.lineWidth = line * 1.5;
  g.stroke();
  body(-0.72, -1, 1.44, 1.96, 0.42, rgb(blend(NIGHT, wear, 0.72)));
  body(-0.54, 0.05, 1.08, 0.74, 0.2, rgb(blend(NIGHT, wear, 0.5)));
  g.strokeStyle = rgb(blend(wear, EDGE, 0.6));
  draft(
    g,
    [
      [-0.56 * r, -0.3 * r],
      [0, (-0.42 - 0.3 * open) * r],
      [0.56 * r, -0.3 * r],
    ],
    line * 0.9,
  );
  g.restore();
}

/** One needle of frost and what grows from it: where it starts, which way, how long, and when. */
interface Needle {
  readonly from: V2;
  readonly way: number;
  readonly long: number;
  readonly starts: number;
}
const NEEDLES: readonly Needle[] = Array.from({ length: 96 }, (_, i) => {
  const [side, along] = [i % 4, chance(i, 101)];
  const [w, h] = [1080, 1920];
  // More of it from the sides and from below than from above, where the address is.
  const from: V2 =
    side === 0
      ? [-6, along * h]
      : side === 1
        ? [w + 6, along * h]
        : side === 2
          ? [along * w, h + 6]
          : [chance(i, 102) > 0.5 ? along * 260 : w - along * 260, -6];
  const inwards = [0, Math.PI, -Math.PI / 2, Math.PI / 2][side] ?? 0;
  // A corner is where it is thickest.
  const corner = Math.max(
    0,
    1 -
      Math.min(
        Math.hypot(from[0], from[1] - h),
        Math.hypot(from[0] - w, from[1] - h),
        Math.hypot(from[0], from[1]),
        Math.hypot(from[0] - w, from[1]),
      ) /
        620,
  );
  return {
    from,
    way: inwards + (chance(i, 103) - 0.5) * 1.5,
    long: mix(70, 190, chance(i, 104) ** 1.4) + 150 * corner ** 1.5,
    starts: 0.5 * chance(i, 105),
  };
});

/**
 * The cloud behind a running engine in deep cold: one puff after another out of `from` (meters on the
 * stage), each wider, higher and fainter than the one before. None starts after `until`.
 */
export function drawPlume(
  g: Pen,
  on: Stage,
  [x, y, up]: V3,
  { t, until, i }: { readonly t: number; readonly until: number; readonly i: number },
): void {
  const [long, count] = [1.1, 10];
  const last = Math.floor((t * count) / long);
  for (let k = last - count; k <= last; k++) {
    const born = (k * long) / count;
    const age = (t - born) / long;
    if (age <= 0 || age >= 1 || born > until) continue;
    const [px, py] = on.p(
      x - 3.4 * age ** 0.8,
      y + 0.9 * (chance(k, i + 41) - 0.5) * age,
      up + 2.1 * age ** 1.2,
    );
    const r = on.wide * mix(0.42, 1.75, age ** 0.7) * (0.82 + 0.36 * chance(k, i + 43));
    const much = 0.46 * smooth(age / 0.12) * (1 - age) ** 1.1;
    const cloud = g.createRadialGradient(px, py, r * 0.2, px, py, r);
    cloud.addColorStop(0, `rgb(238 234 226 / ${much.toFixed(3)})`);
    cloud.addColorStop(1, 'rgb(238 234 226 / 0)');
    g.fillStyle = cloud;
    g.fillRect(px - r, py - r, r * 2, r * 2);
  }
}

/** Frost that grows in from the edges of the picture, as on a cold window: `much` from 0 to 1. */
export function drawFrost(g: CanvasRenderingContext2D, much: number, light = 1): void {
  if (much <= 0 || light <= 0) return;
  g.save();
  g.lineCap = 'round';
  const own = g.globalAlpha;
  g.globalAlpha = own * light;
  // A breath of white behind it.
  for (const [x0, y0, x1, y1] of [
    [0, 0, 210, 0],
    [1080, 0, 870, 0],
    [0, 1920, 0, 1690],
  ] as const) {
    const pale = g.createLinearGradient(x0, y0, x1, y1);
    pale.addColorStop(0, `rgb(240 240 236 / ${(0.3 * much).toFixed(3)})`);
    pale.addColorStop(1, 'rgb(240 240 236 / 0)');
    g.fillStyle = pale;
    g.fillRect(0, 0, 1080, 1920);
  }
  const grow = (
    from: V2,
    way: number,
    long: number,
    grown: number,
    wide: number,
    twigs: number,
  ): void => {
    if (grown <= 0) return;
    const bow = (s: number): V2 => {
      const a = way + 0.16 * s;
      return [from[0] + Math.cos(a) * long * s, from[1] + Math.sin(a) * long * s];
    };
    g.strokeStyle = 'rgb(250 250 246 / 0.82)';
    draft(
      g,
      [0, 0.25, 0.5, 0.75, 1].map((s) => bow(s * grown)),
      wide,
    );
    for (let k = 1; k <= twigs; k++) {
      const s = k / (twigs + 1);
      const opens = clamp((grown - s) / 0.4);
      for (const side of [-1, 1])
        grow(
          bow(s),
          way + side * 1.02,
          long * 0.42 * (1 - s * 0.6),
          opens,
          wide * 0.68,
          twigs > 5 ? 3 : 0,
        );
    }
  };
  for (const { from, way, long, starts } of NEEDLES) {
    // It is thin where the map's credit stands, at the bottom left.
    const over = from[1] > 1680 && from[0] < 800;
    g.globalAlpha = own * light * (over ? 0.26 : 1);
    grow(from, way, over ? long * 0.7 : long, smooth((much - starts) / 0.5), 3.4, 6);
  }
  g.restore();
}

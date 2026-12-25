/**
 * The side of a school bus, open like a drawing in a book: fuel runs from the tank through a pipe to
 * the engine, first in quick drops, then slower, then as one thick lump that stops just before it.
 * The fuel is amber. It is drawn flat, in the picture's own pixels.
 */
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { kidIn } from './jelly-bus.ts';
import { blend, drawFrost, gel, glint, ribbon } from './jelly-things.ts';
import type { Lit } from './jelly-rooms.ts';
import { LAMP, chance, draft, gleam, shape } from './light.ts';
import { clamp, smooth } from './look.ts';

export const FUEL: Ink = [255, 170, 52];
const NIGHT: Ink = [26, 16, 14];
const EDGE: Ink = [255, 232, 178];
const YELLOW = 'rgb(246 182 44)';

/** The pipe's bends, from the tank to the engine. */
const BENDS: readonly V2[] = [
  [812, 1196],
  [716, 1196],
  [716, 1072],
  [592, 1072],
  [592, 1206],
  [466, 1206],
  [466, 1112],
  [322, 1112],
];
/** Rounds its corners off. */
const PIPE: readonly V2[] = BENDS.flatMap((b, i): V2[] => {
  const [a, c] = [BENDS[i - 1], BENDS[i + 1]];
  if (a === undefined || c === undefined) return [b];
  const r = 42;
  const to = (q: V2): V2 => {
    const long = Math.hypot(q[0] - b[0], q[1] - b[1]);
    return [b[0] + ((q[0] - b[0]) / long) * r, b[1] + ((q[1] - b[1]) / long) * r];
  };
  const [p, q] = [to(a), to(c)];
  return Array.from({ length: 9 }, (_, k): V2 => {
    const f = k / 8;
    const u = 1 - f;
    return [
      u * u * p[0] + 2 * u * f * b[0] + f * f * q[0],
      u * u * p[1] + 2 * u * f * b[1] + f * f * q[1],
    ];
  });
});
const FAR: readonly number[] = PIPE.reduce<number[]>((all, [x, y], i) => {
  const [px, py] = PIPE[i - 1] ?? [x, y];
  return [...all, (all.at(-1) ?? 0) + Math.hypot(x - px, y - py)];
}, []);
const LONG = FAR.at(-1) ?? 1;
/** The place on the pipe at the share `s` of its length. */
export function onPipe(s: number): V2 {
  const far = clamp(s) * LONG;
  const i = Math.max(
    1,
    FAR.findIndex((one) => one >= far - 1e-6),
  );
  const [a = [0, 0], b = [0, 0]] = [PIPE[i - 1], PIPE[i]];
  const [from = 0, to = 1] = [FAR[i - 1], FAR[i]];
  const f = clamp((far - from) / (to - from || 1));
  return [mix(a[0], b[0], f), mix(a[1], b[1], f)];
}
const pieceOf = (from: number, to: number, steps = 40): V2[] =>
  Array.from({ length: steps + 1 }, (_, i) => onPipe(mix(from, to, i / steps)));

export interface Chill {
  readonly cold: number;
  readonly turned: number;
  readonly gel: number;
}
/** It stops so far before the engine. */
export const STOPS = 0.915;
/** How far the thick lump has come at `t`, as a share of the pipe: slower and slower, and never there. */
export const lumpAt = (t: number, { cold, gel: stops }: Chill): number => {
  const f = clamp((t - cold + 0.12) / (stops + 0.06 - cold + 0.12));
  return STOPS * (1 - (1 - f) ** 1.9);
};
/** Radians and shares of the pipe a second: a fifth of a blade, or of a gap, in a frame. More, and they seem to jump. */
export const [FAN, DROPS, GAP] = [9, 0.85, 0.14] as const;
/** How far the engine's fan has turned at `t` (radians): it runs out with the fuel. */
export const fanAt = (t: number, from: number, { gel: stops }: Chill): number => {
  const all = stops + 0.12 - from;
  const f = clamp((t - from) / all);
  return FAN * all * (f - f ** 2 * 0.5);
};

/** The whole drawing. */
export function cutaway(
  g: CanvasRenderingContext2D,
  lit: Lit,
  ink: OffscreenCanvasRenderingContext2D,
  { t, since, beats, ...chill }: Chill & { t: number; since: number; beats: number },
): void {
  const from = t - since;
  const chilled = clamp(since / Math.max(0.5, chill.gel + 0.1 - from));
  gleam(g, [540, 1060], 1000, LAMP, 0.16);
  const zoom = 1 + 0.02 * since;
  lit(g, 0.3, () => {
    ink.save();
    ink.translate(540, 1080);
    ink.scale(zoom, zoom);
    ink.translate(-540, -1080);
    body(ink, t, beats);
    // The cut: a dark hole in its side with a bright edge.
    const hole: V2[] = [];
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const [c, n] = [Math.cos(a), Math.sin(a)];
      const sq = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.34;
      hole.push([
        560 + 494 * sq(c) + 5 * Math.sin(i * 2.4),
        1146 + 172 * sq(n) + 5 * Math.cos(i * 1.9),
      ]);
    }
    const dark = ink.createLinearGradient(0, 970, 0, 1320);
    dark.addColorStop(0, 'rgb(20 15 16)');
    dark.addColorStop(1, 'rgb(46 34 30)');
    shape(ink, hole, dark);
    ink.strokeStyle = 'rgb(120 78 22)';
    draft(ink, hole, 17, { closed: true });
    ink.strokeStyle = rgb(EDGE);
    draft(ink, hole, 6, { closed: true });
    engine(ink, t, fanAt(t, from, chill), chilled);
    tank(ink, t, chilled);
    fuel(ink, t, from, chill, chilled);
    ink.restore();
    thermometer(ink, chilled, t);
  });
  // It was the cold alone that day: no snow falls, the frost creeps in from the edges.
  drawFrost(g, 0.12 + 0.4 * chilled);
}

/** The yellow side, its windows with kids behind them, its hood and its wheels on the snow. */
function body(g: Pen, t: number, beats: number): void {
  const road = g.createLinearGradient(0, 1440, 0, 1880);
  road.addColorStop(0, 'rgb(196 190 180)');
  road.addColorStop(0.3, 'rgb(104 100 96)');
  road.addColorStop(1, 'rgb(5 6 8)');
  shape(
    g,
    [
      [-80, 1470],
      [300, 1458],
      [700, 1466],
      [1160, 1454],
      [1160, 1990],
      [-80, 1990],
    ],
    road,
  );
  const side = g.createLinearGradient(0, 600, 0, 1360);
  side.addColorStop(0, 'rgb(255 204 84)');
  side.addColorStop(0.2, YELLOW);
  side.addColorStop(1, 'rgb(206 142 30)');
  const outline: V2[] = [
    [1180, 604],
    [420, 604],
    [366, 622],
    [344, 676],
    [330, 940],
    [96, 968],
    [52, 1002],
    [40, 1060],
    [40, 1356],
    [1180, 1356],
  ];
  shape(g, outline, side);
  g.strokeStyle = rgb(EDGE);
  draft(g, outline, 7, { closed: true });
  // Old snow on its roof, round the corner of it, and on its hood.
  for (const line of [
    [
      [1240, 612],
      [820, 608],
      [430, 610],
      [378, 626],
      [352, 672],
      [338, 664],
      [350, 612],
      [398, 578],
      [560, 566],
      [800, 574],
      [1240, 560],
    ],
    [
      [332, 938],
      [110, 964],
      [100, 952],
      [180, 926],
      [300, 916],
    ],
  ] as V2[][]) {
    shape(g, soft(line, true, 6), 'rgb(246 243 236)');
  }
  g.strokeStyle = 'rgb(34 20 12)';
  for (const y of [912, 962])
    draft(
      g,
      [
        [y === 912 ? 336 : 334, y],
        [1180, y],
      ],
      y === 912 ? 11 : 0.01,
    );
  // The windows, and who sits there: they look at each other, for it goes slower.
  for (let i = 0; i < 4; i++) {
    const x = 398 + i * 186;
    const pane: V2[] = [
      [x, 676],
      [x + 158, 676],
      [x + 158, 872],
      [x, 872],
    ];
    shape(g, pane, 'rgb(255 242 208)');
    g.save();
    g.beginPath();
    pane.forEach(([a, b], k) => {
      if (k === 0) g.moveTo(a, b);
      else g.lineTo(a, b);
    });
    g.clip();
    const bob = 5 * Math.sin(beats * Math.PI * 2 + i);
    const size = 142;
    kidIn(
      g,
      (u, v) => [x + 79 + u * size, 868 + bob - 26 - v * size],
      i + 5,
      size,
      i === 1 ? 'smile' : 'oh',
      t,
    );
    g.restore();
    g.strokeStyle = 'rgb(34 20 12)';
    draft(g, pane, 9, { closed: true });
  }
  // A lamp at its front, and the wheels.
  shape(g, circle([58, 1092], 24), 'rgb(255 250 226)');
  for (const x of [196, 962]) {
    shape(g, circle([x, 1378], 118), 'rgb(28 18 14)');
    shape(g, circle([x, 1384], 94), 'rgb(20 14 14)');
    g.strokeStyle = rgb(EDGE);
    draft(g, circle([x, 1384], 94), 7, { closed: true });
    shape(g, circle([x, 1384], 40), 'rgb(206 184 146)');
  }
}

const circle = ([x, y]: V2, r: number): V2[] =>
  Array.from({ length: 40 }, (_, i): V2 => {
    const a = (i / 40) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  });

/** The engine: a block with ribs, and a fan before it that runs out. */
function engine(g: Pen, t: number, turn: number, chilled: number): void {
  const warm = 1 - smooth((chilled - 0.4) / 0.6);
  const shake = 2.2 * warm * Math.sin(t * 60);
  const [x0, y0, x1, y1] = [156, 1034 + shake, 318, 1262 + shake];
  gleam(g, [230, 1150], 210, [255, 140, 70], 0.55 * warm);
  shape(
    g,
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    rgb(blend([70, 66, 66], [170, 96, 62], warm)),
  );
  g.strokeStyle = rgb(EDGE);
  draft(
    g,
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    6,
    { closed: true },
  );
  g.strokeStyle = rgb(NIGHT, 0.8);
  for (let i = 1; i < 6; i++)
    draft(
      g,
      [
        [x0 + 18, y0 + (i * (y1 - y0)) / 6],
        [x1 - 18, y0 + (i * (y1 - y0)) / 6],
      ],
      9,
    );
  shape(
    g,
    [
      [x0 + 24, y0 - 24],
      [x1 - 24, y0 - 24],
      [x1 - 24, y0],
      [x0 + 24, y0],
    ],
    rgb(blend([90, 86, 84], [226, 130, 70], warm)),
  );
  g.strokeStyle = rgb(EDGE);
  draft(
    g,
    [
      [x0 + 24, y0],
      [x0 + 24, y0 - 24],
      [x1 - 24, y0 - 24],
      [x1 - 24, y0],
    ],
    5,
  );
  // The fan, seen a little from the side.
  const [cx, cy] = [116, 1148];
  g.strokeStyle = 'rgb(150 144 138)';
  draft(
    g,
    [
      [cx, cy],
      [x0, cy + shake],
    ],
    13,
  );
  for (let k = 0; k < 4; k++) {
    const a = turn + (k * Math.PI) / 2;
    const at = (r: number, w: number): V2 => [
      cx + Math.cos(a + w) * r * 0.42,
      cy + Math.sin(a + w) * r,
    ];
    shape(
      g,
      [at(14, -0.5), at(96, -0.26), at(104, 0), at(96, 0.26), at(14, 0.5)],
      'rgb(214 210 202)',
    );
    g.strokeStyle = rgb(NIGHT);
    draft(g, [at(14, -0.5), at(96, -0.26), at(104, 0), at(96, 0.26), at(14, 0.5)], 3.4, {
      closed: true,
    });
  }
  shape(g, circle([cx, cy], 17), 'rgb(255 206 120)');
}

/** The tank: its fuel is quick at first, and does not move at the end. */
function tank(g: Pen, t: number, chilled: number): void {
  const [x0, y0, x1, y1] = [812, 1056, 1020, 1262];
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, 34);
  g.fillStyle = 'rgb(34 27 28)';
  g.fill();
  g.save();
  g.clip();
  const live = 1 - smooth((chilled - 0.3) / 0.6);
  const top = Array.from({ length: 21 }, (_, i): V2 => [
    mix(x0, x1, i / 20),
    1112 + 7 * live * Math.sin(i * 0.8 + t * 10) + 5 * (1 - live) * Math.sin(i * 1.7),
  ]);
  const body = g.createLinearGradient(0, 1105, 0, y1);
  const thick = blend(FUEL, [226, 150, 70], chilled);
  body.addColorStop(0, rgb(blend(thick, [255, 244, 214], 0.35)));
  body.addColorStop(1, rgb(blend(thick, NIGHT, 0.3)));
  shape(g, [...top, [x1, y1], [x0, y1]], body);
  g.strokeStyle = rgb([255, 236, 190]);
  draft(g, top, 5);
  g.restore();
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, 34);
  g.strokeStyle = rgb(EDGE);
  g.lineWidth = 7;
  g.stroke();
  glint(
    g,
    [
      [842, 1150],
      [842, 1222],
    ],
    11,
    0.6,
  );
}

/** What is in the pipe: drops first, then the lump that comes after them. */
function fuel(g: Pen, t: number, from: number, chill: Chill, chilled: number): void {
  const [wide, half] = [58, 23];
  const all = pieceOf(0, 1, 150);
  g.strokeStyle = rgb(EDGE);
  draft(g, all, wide + 14);
  g.strokeStyle = 'rgb(38 29 30)';
  draft(g, all, wide);
  const lump = lumpAt(t, chill);
  // The drops keep ahead of it, and slow down as it does.
  const all_ = chill.gel - from;
  const run = clamp((t - from) / all_);
  const gone = DROPS * all_ * (run - 0.42 * run ** 2);
  for (let k = -2; k < 22; k++) {
    const s = gone + 0.92 - k * GAP;
    if (s <= lump + 0.05 || s >= 1.0) continue;
    const [x, y] = onPipe(s);
    const [ax, ay] = onPipe(s - 0.012);
    const [bx, by] = onPipe(s + 0.012);
    const a = Math.atan2(by - ay, bx - ax);
    const r = half * 0.76;
    const long = mix(1.5, 1.05, run);
    const drop = Array.from({ length: 24 }, (_, i): V2 => {
      const w = (i / 24) * Math.PI * 2;
      const [u, v] = [Math.cos(w) * r * long, Math.sin(w) * r * (1 - 0.22 * Math.cos(w))];
      return [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)];
    });
    gel(g, drop, FUEL, 3, smooth((1.0 - s) / 0.03));
  }
  if (lump > 0.01) {
    // It wobbles where it stops, on her word.
    const rest = t - chill.gel;
    const shake = rest > 0 ? Math.exp(-rest * 2.6) * Math.sin(rest * 21) : 0.25 * Math.sin(t * 9);
    const head = lump + 0.012 * shake;
    const path = pieceOf(0, head, 90);
    const thick = blend(FUEL, [214, 140, 66], 0.65 * chilled);
    const shares = (s: number): number => {
      const left = (1 - s) * head * LONG;
      const round = left < half ? Math.sqrt(Math.max(0, 1 - ((half - left) / half) ** 2)) : 1;
      const lumps = 1 - 0.07 * chilled * (1 + Math.sin(s * head * 46));
      return (
        half *
        1.02 *
        round *
        lumps *
        (1 + 0.16 * shake * Math.exp(-((((1 - s) * head * LONG) / 70) ** 2)))
      );
    };
    gel(g, ribbon(path, shares), thick, 4);
    for (let i = 0; i < 16; i++) {
      const s = (i + 0.4) / 16;
      if (s > head - 0.03) continue;
      const [x, y] = onPipe(s);
      shape(
        g,
        circle(
          [x + 10 * (chance(i, 3) - 0.5), y + 14 * (chance(i, 4) - 0.5)],
          4 + 5 * chance(i, 5),
        ),
        `rgb(255 238 200 / ${(0.55 * chilled).toFixed(3)})`,
      );
    }
    const [hx, hy] = onPipe(head - 0.022);
    glint(
      g,
      [
        [hx - 5, hy - 12],
        [hx + 9, hy - 9],
      ],
      7,
      0.9,
    );
  }
  // Frost on the glass, from the tank on.
  for (let i = 0; i < 150; i++) {
    const s = chance(i, 11);
    const much = smooth((chilled * 1.3 - s * 0.6 - 0.25) / 0.3);
    if (much <= 0) continue;
    const [x, y] = onPipe(s);
    const [ax, ay] = onPipe(s + 0.01);
    const long = Math.hypot(ax - x, ay - y) || 1;
    const off = (wide / 2 + 3) * (chance(i, 12) > 0.4 ? -1 : 1) * mix(0.72, 1.12, chance(i, 13));
    shape(
      g,
      circle(
        [x - ((ay - y) / long) * off, y + ((ax - x) / long) * off],
        mix(2.4, 6.6, chance(i, 14)) * much,
      ),
      'rgb(250 250 246 / 0.85)',
    );
  }
}

/** A thermometer on a board: its red goes down as the morning goes on. No number: none was told. */
function thermometer(g: Pen, chilled: number, t: number): void {
  const [x, top, foot] = [930, 640, 1010];
  g.save();
  g.translate(x, 0);
  g.rotate(0.03 * Math.sin(t * 2.2));
  g.beginPath();
  g.roundRect(-76, top - 56, 152, foot - top + 128, 34);
  g.fillStyle = 'rgb(255 242 214)';
  g.shadowColor = 'rgb(255 206 140 / 0.55)';
  g.shadowBlur = 34;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = 'rgb(120 78 40)';
  g.lineWidth = 6;
  g.stroke();
  g.strokeStyle = rgb(NIGHT, 0.75);
  for (let i = 0; i < 9; i++)
    draft(
      g,
      [
        [32, mix(top, foot - 60, i / 8)],
        [i % 2 === 0 ? 58 : 48, mix(top, foot - 60, i / 8)],
      ],
      5,
    );
  g.beginPath();
  g.roundRect(-19, top - 22, 38, foot - top + 30, 19);
  g.fillStyle = 'rgb(214 200 176)';
  g.fill();
  shape(g, circle([0, foot + 14], 40), 'rgb(232 58 44)');
  const high = mix(top + 26, foot - 44, smooth(chilled * 1.02));
  g.beginPath();
  g.roundRect(-13, high, 26, foot + 10 - high, 13);
  g.fillStyle = 'rgb(232 58 44)';
  g.fill();
  shape(g, circle([-13, foot + 2], 9), 'rgb(255 214 200)');
  g.restore();
}

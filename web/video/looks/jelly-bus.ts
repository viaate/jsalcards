/**
 * A school bus that is soft: its body is told as cuts across it, from the tail to the nose, and every
 * place of it may lean, sag and swell. So it wobbles like pudding, fills with jelly from one end to
 * the other, and its kids wobble a little later than it does.
 *
 * All of it is in meters: along the bus from its tail, to the side we see, and up from the road.
 * Nothing on it is blue: that is a school that closed.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { chance, draft, shape } from './light.ts';
import { clamp, smooth } from './look.ts';

/** From a place on the bus to the picture. */
export type Put = (along: number, aside: number, up: number) => V2;

export const GRAPE: Ink = [158, 84, 226];
export const CHERRY: Ink = [226, 48, 62];
const YELLOW: Ink = [255, 190, 44];
const NIGHT: Ink = [30, 17, 12];
const EDGE: Ink = [255, 232, 178];
const GLASS: Ink = [244, 212, 148];

/** Half as wide as it is, where its body begins above the road, and how high its walls and its hood are. */
export const BUS = {
  half: 1.25,
  low: 0.5,
  wall: 2.85,
  top: 3.2,
  hood: 1.5,
  hoodHigh: 1.72,
  wheel: 0.52,
};

const SKINS: readonly Ink[] = [
  [255, 196, 144],
  [172, 104, 66],
  [230, 160, 108],
  [120, 74, 52],
];
const HAIRS: readonly Ink[] = [
  [140, 72, 32],
  [58, 36, 34],
  [236, 160, 62],
  [206, 86, 40],
];
const WOOL: readonly Ink[] = [
  [255, 122, 84],
  [150, 206, 128],
  [255, 138, 160],
  [255, 236, 204],
];

const blend = (a: Ink, b: Ink, t: number): Ink => [
  Math.round(mix(a[0], b[0], t)),
  Math.round(mix(a[1], b[1], t)),
  Math.round(mix(a[2], b[2], t)),
];

export interface Jelly {
  readonly ink: Ink;
  /** How far it has come, 0 to 1: from the tail to the nose, or from the floor up. */
  readonly full: number;
  readonly rises?: boolean;
}

export interface SoftBus {
  /** Meters from the tail to the nose. */
  readonly long: number;
  readonly windows: number;
  /** Seconds, and how far round a wobble is (radians). */
  readonly t: number;
  readonly round: number;
  /** How strongly it wobbles: 1 is a pudding that was just put down. */
  readonly wobble: number;
  /** How much later the kids do, in radians. */
  readonly late?: number;
  /** How much wider and higher than built it is `s` of the way to its nose, as a share. */
  readonly swell?: (s: number) => number;
  readonly jelly?: Jelly;
  /** The kids behind the windows, and what they make of it. */
  readonly mood?: 'smile' | 'oh';
  readonly empty?: boolean;
  readonly light?: number;
  /** How thick its lines are, in picture pixels. */
  readonly line: number;
  /** The red lamps at its corners: 0 to 1. */
  readonly lamps?: number;
  /** Where on its side the words begin, in meters from its tail: they read from left to right on either side. */
  readonly words?: number;
}

/** Where a place of the bus is while it wobbles, as the picture sees it. */
export function wobbled(
  put: Put,
  bus: Pick<SoftBus, 'long' | 'round' | 'wobble' | 'swell'>,
): (round?: number) => Put {
  const { long, wobble, swell } = bus;
  return (round = bus.round) =>
    (x, y, z) => {
      const share = Math.max(0, (z - 0.35) / BUS.top);
      const a = wobble * share;
      const fat = swell?.(clamp(x / long)) ?? 0;
      const turn = round - x * (4.4 / long);
      return put(
        x + a * 0.34 * Math.sin(turn),
        y * (1 + fat) + a * 0.2 * Math.sin(turn + 1.3),
        BUS.low + (z - BUS.low) * (1 + fat * 0.55) + a * 0.27 * Math.sin(turn * 1 + 2.2 + x * 0.35),
      );
    };
}

/** What lies on the side of a line where `value` is over 0, of a closed shape with a value at each corner. */
function cut(corners: readonly (readonly number[])[], values: readonly number[]): number[][] {
  const out: number[][] = [];
  corners.forEach((a, i) => {
    const n = (i + 1) % corners.length;
    const b = corners[n] ?? a;
    const [p, q] = [values[i] ?? 0, values[n] ?? 0];
    if (p > 0) out.push([...a]);
    if (p > 0 !== q > 0) {
      const f = p / (p - q);
      out.push(a.map((v, k) => mix(v, b[k] ?? v, f)));
    }
  });
  return out;
}

const area = (points: readonly V2[]): number =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] ?? [x, y];
    return sum + x * ny - nx * y;
  }, 0);

/** A kid's square head behind a window, on the plane that `on` lays: 1 is its whole height. */
export function kidIn(
  g: Pen,
  on: (x: number, y: number) => V2,
  i: number,
  unit: number,
  mood: 'smile' | 'oh',
  t: number,
): void {
  const skin = SKINS[Math.floor(chance(i, 11) * 4)] ?? NIGHT;
  const wool = chance(i, 12) > 0.45;
  const hair = wool
    ? (WOOL[Math.floor(chance(i, 13) * 4)] ?? NIGHT)
    : (HAIRS[Math.floor(chance(i, 14) * 4)] ?? NIGHT);
  const box = (x0: number, x1: number, y0: number, y1: number): V2[] => [
    on(x0, y1),
    on(x1, y1),
    on(x1, y0),
    on(x0, y0),
  ];
  const line = Math.max(1.2, unit * 0.045);
  // The shoulders, then the head, then what is on it.
  shape(g, box(-0.5, 0.5, -0.8, -0.06), rgb(blend(NIGHT, WOOL[(i * 7 + 2) % 4] ?? NIGHT, 0.62)));
  shape(g, box(-0.42, 0.42, 0, 0.78), rgb(blend(NIGHT, skin, 0.9)));
  g.strokeStyle = rgb(blend(skin, EDGE, 0.5));
  draft(g, box(-0.42, 0.42, 0, 0.78), line, { closed: true });
  shape(g, box(-0.47, 0.47, 0.64, 0.95), rgb(blend(NIGHT, hair, 0.85)));
  g.strokeStyle = rgb(blend(hair, EDGE, 0.5));
  draft(g, box(-0.47, 0.47, 0.64, 0.95), line, { closed: true });
  if (wool) shape(g, box(-0.12, 0.12, 0.95, 1.12), rgb(EDGE));
  const shut = (t * 0.31 + chance(i, 15)) % 1 < 0.045;
  g.fillStyle = rgb(NIGHT);
  for (const side of [-1, 1]) {
    const [x, y] = on(side * 0.17, 0.38);
    g.beginPath();
    g.ellipse(x, y, unit * 0.055, unit * (shut ? 0.012 : 0.08), 0, 0, 7);
    g.fill();
  }
  if (mood === 'oh') {
    const [x, y] = on(0, 0.17);
    g.beginPath();
    g.ellipse(x, y, unit * 0.06, unit * 0.075, 0, 0, 7);
    g.fill();
  } else {
    g.strokeStyle = rgb(NIGHT);
    draft(
      g,
      [on(-0.12, 0.2), on(-0.05, 0.155), on(0.05, 0.155), on(0.12, 0.2)],
      Math.max(1.4, unit * 0.045),
    );
  }
}

/** Draws the bus: what is farther off first, then its side with the kids and the words, then the nose. */
export function drawSoftBus(g: Pen, put: Put, bus: SoftBus): void {
  const {
    long,
    windows,
    t,
    round,
    jelly,
    line,
    late = Math.PI,
    light = 1,
    lamps = 0.6,
    words = 0.3,
  } = bus;
  if (light <= 0) return;
  const at = wobbled(put, bus);
  const p = at(round);
  const { half, low, wall, top, hood, hoodHigh, wheel } = BUS;
  const back = long - hood;
  g.save();
  g.globalAlpha *= light;
  g.lineJoin = 'round';
  // It stands on something.
  shape(
    g,
    [
      put(-0.3, half + 0.45, 0),
      put(long + 0.3, half + 0.45, 0),
      put(long + 0.3, -half - 0.3, 0),
      put(-0.3, -half - 0.3, 0),
    ],
    'rgb(0 0 0 / 0.5)',
  );

  /** Above 0 where there is jelly by now. */
  const inJelly = ([x = 0, y = 0, z = 0]: readonly number[]): number => {
    if (jelly === undefined) return -1;
    if (jelly.full >= 1) return 1;
    if (jelly.full <= 0) return -1;
    if (jelly.rises === true)
      return jelly.full * (top + 0.5) + 0.09 * Math.sin(x * 2.6 + t * 13) - z - 0.1;
    return (
      jelly.full * (long + 1.6) -
      0.8 -
      x +
      0.24 * Math.sin(z * 2.7 + t * 9) +
      0.12 * Math.sin(y * 2 + t * 7)
    );
  };
  /**
   * The ground is what is always seen from above: a side that runs around like it does is seen too.
   * Not the roof: a bus that jumps lifts it over the eye, and then all its sides would turn over.
   */
  const mid = long * 0.4;
  const seenAs =
    Math.sign(
      area([
        put(mid - 0.5, 0.3, 0),
        put(mid + 0.5, 0.3, 0),
        put(mid + 0.5, -0.3, 0),
        put(mid - 0.5, -0.3, 0),
      ]),
    ) || 1;
  const face = (corners: readonly V3[], tone: number): void => {
    const all = corners.map((c) => p(...c));
    if (area(all) * seenAs <= 0) return;
    const values = corners.map(inJelly);
    const paint = (points: readonly V2[], ink: Ink): void => {
      if (points.length < 3) return;
      const color = rgb(blend(NIGHT, ink, tone));
      shape(g, points, color);
      // No crack between one piece and the next.
      g.strokeStyle = color;
      g.lineWidth = 1.2;
      g.stroke();
    };
    if (values.some((v) => v <= 0)) paint(all, YELLOW);
    if (jelly !== undefined && values.some((v) => v > 0)) {
      const wet = values.every((v) => v > 0)
        ? all
        : cut(corners, values).map(([x = 0, y = 0, z = 0]) => p(x, y, z));
      paint(wet, blend(jelly.ink, [255, 226, 255], 0.16 * smooth((tone - 0.6) / 0.4)));
    }
  };
  /** A long face in pieces, so it bends: from the edge `a` to the edge `b`, each a place across. */
  const strip = (x0: number, x1: number, a: V2, b: V2, tone: number, rows = 1): void => {
    const steps = Math.max(2, Math.ceil((x1 - x0) / 0.34));
    for (let r = 0; r < rows; r++) {
      const [f, h] = [r / rows, (r + 1) / rows];
      const [ya, za, yb, zb] = [
        mix(a[0], b[0], f),
        mix(a[1], b[1], f),
        mix(a[0], b[0], h),
        mix(a[1], b[1], h),
      ];
      for (let i = 0; i < steps; i++) {
        const [u, v] = [mix(x0, x1, i / steps), mix(x0, x1, (i + 1) / steps)];
        face(
          [
            [u, ya, za],
            [v, ya, za],
            [v, yb, zb],
            [u, yb, zb],
          ],
          tone,
        );
      }
    }
  };
  /** An edge along the bus. */
  const run = (x0: number, x1: number, y: number, z: number): V2[] => {
    const steps = Math.max(2, Math.ceil((x1 - x0) / 0.3));
    return Array.from({ length: steps + 1 }, (_, i) => p(mix(x0, x1, i / steps), y, z));
  };
  const cheek = half - 0.12;
  const nose = (): void => {
    const [w, e] = [half - 0.14, long];
    const front: V3[] = [
      [e, w, low],
      [e, -w, low],
      [e, -w, hoodHigh - 0.1],
      [e, w, hoodHigh - 0.1],
    ];
    strip(back, e, [w, low], [w, hoodHigh - 0.1], 0.86, 3);
    strip(back, e, [w, hoodHigh - 0.1], [w - 0.16, hoodHigh], 1);
    strip(back, e, [w - 0.16, hoodHigh], [-w + 0.16, hoodHigh], 0.72, 2);
    face(front, 0.6);
    face(
      [
        [e, w, hoodHigh - 0.1],
        [e, -w, hoodHigh - 0.1],
        [e, -w + 0.16, hoodHigh],
        [e, w - 0.16, hoodHigh],
      ],
      0.66,
    );
    g.strokeStyle = rgb(EDGE);
    draft(g, run(back, e, w, low), line);
    draft(g, run(back, e, w - 0.05, hoodHigh - 0.04), line);
    const seen = area(front.map((c) => p(...c))) * seenAs > 0;
    if (seen) {
      draft(
        g,
        front.map((c) => p(...c)),
        line,
        { closed: true },
      );
      // The grille and two lamps.
      g.strokeStyle = rgb(NIGHT, 0.8);
      for (const z of [0.86, 1.02, 1.18, 1.34])
        draft(g, [p(e + 0.01, -0.5, z), p(e + 0.01, 0.5, z)], line * 1.1);
      for (const y of [-0.82, 0.82]) {
        const [x_, y_] = p(e + 0.02, y, 1.1);
        const r = Math.hypot(...minus(p(e + 0.02, y, 1.32), [x_, y_]));
        g.beginPath();
        g.arc(x_, y_, r, 0, 7);
        g.fillStyle = rgb([255, 250, 226]);
        g.fill();
      }
    } else draft(g, [p(e, w, low), p(e, w, hoodHigh - 0.1)], line);
  };
  const tail: V3[] = [
    [0, half, low],
    [0, half, wall],
    [0, cheek, wall + 0.2],
    [0, half - 0.5, top],
    [0, -half + 0.5, top],
    [0, -cheek, wall + 0.2],
    [0, -half, wall],
    [0, -half, low],
  ];
  const head_: V3[] = tail.map(([, y, z]): V3 => [back, y, z]).reverse();
  const noseSeen = area(head_.map((c) => p(...c))) * seenAs > 0;
  if (!noseSeen) nose();
  // The far side of the roof, the roof, its near edge, and the side.
  strip(0, back, [-half + 0.5, top], [-cheek, wall + 0.2], 0.6);
  strip(0, back, [half - 0.5, top], [-half + 0.5, top], 0.8, 3);
  strip(0, back, [cheek, wall + 0.2], [half - 0.5, top], 0.94, 2);
  strip(0, back, [half, wall], [cheek, wall + 0.2], 1);
  strip(0, back, [half, low], [half, wall], 0.92, 8);
  // Two ribs over the roof.
  g.strokeStyle = rgb(NIGHT, 0.22);
  for (const s of [0.33, 0.67])
    draft(
      g,
      [p(back * s, cheek, wall + 0.2), p(back * s, half - 0.5, top), p(back * s, -half + 0.5, top)],
      line * 0.8,
    );
  if (area(tail.map((c) => p(...c))) * seenAs > 0) {
    face(tail, 0.66);
    rear(g, p, line, lamps);
    g.strokeStyle = rgb(EDGE);
    draft(
      g,
      tail.map((c) => p(...c)),
      line,
      { closed: true },
    );
  }
  if (noseSeen) {
    face(head_, 0.62);
    const glass: V3[] = [
      [back + 0.01, half - 0.2, 1.86],
      [back + 0.01, half - 0.2, 2.76],
      [back + 0.01, -half + 0.2, 2.76],
      [back + 0.01, -half + 0.2, 1.86],
    ];
    shape(
      g,
      glass.map((c) => p(...c)),
      rgb(GLASS, 0.96),
    );
    g.strokeStyle = rgb(NIGHT, 0.9);
    draft(
      g,
      glass.map((c) => p(...c)),
      line,
      { closed: true },
    );
    draft(g, [p(back + 0.01, 0, 1.86), p(back + 0.01, 0, 2.76)], line);
    g.strokeStyle = rgb(EDGE);
    draft(
      g,
      head_.map((c) => p(...c)),
      line,
      { closed: true },
    );
  }
  // The lamps over its forehead and its back.
  for (const [x, y] of [
    [back - 0.12, half - 0.34],
    [0.12, half - 0.34],
  ] as const) {
    const [cx, cy] = p(x, y, top - 0.02);
    const r = line * 2.1;
    g.fillStyle = rgb([255, 86, 60], 0.28 * lamps);
    g.beginPath();
    g.arc(cx, cy, r * 2.4, 0, 7);
    g.fill();
    g.fillStyle = rgb(blend([120, 34, 26], [255, 104, 74], lamps));
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    g.fill();
  }

  // ---- What is on its side.
  const side = half + 0.005;
  const [ux] = p(1, side, 1.5);
  const [vx] = p(2, side, 1.5);
  const runs = vx >= ux ? 1 : -1;
  g.strokeStyle = rgb(NIGHT, 0.92);
  for (const z of [0.86, 1.66]) draft(g, run(0, back, side, z), line * 1.7);
  // The kids behind their windows, who come after.
  const [from, to] = [0.28, back - (windows > 2 ? 0.95 : 0.3)];
  const each = (to - from) / windows;
  const [wl, wh] = [1.88, 2.7];
  const then = at(round - late);
  for (let i = 0; i < windows; i++) {
    const [x0, x1] = [from + each * (i + 0.09), from + each * (i + 0.91)];
    const pane = [
      p(x0, side, wl),
      p((x0 + x1) / 2, side, wl),
      p(x1, side, wl),
      p(x1, side, wh),
      p((x0 + x1) / 2, side, wh),
      p(x0, side, wh),
    ];
    shape(g, pane, rgb(GLASS));
    if (bus.empty !== true && (windows < 4 || i !== 2)) {
      g.save();
      g.beginPath();
      pane.forEach(([x, y], k) => {
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.clip();
      const cx = (x0 + x1) / 2;
      const [ox, oy] = p(cx, side, wl);
      const [lx, ly] = then(cx, side, wl);
      const size = Math.min(0.74, each * 0.86);
      // So far it hangs behind, and it bobs.
      const [hx, hy] = [(lx - ox) * 0.8, (ly - oy) * 0.9];
      const on = (u: number, v: number): V2 => {
        const [x, y] = p(cx + u * size * runs, side, wl + 0.03 + v * size);
        return [x + hx * (0.6 + 0.6 * v), y + hy * 0.8];
      };
      const unit = Math.hypot(...minus(on(0, 1), on(0, 0)));
      kidIn(g, on, i + Math.round(long * 3), unit, bus.mood ?? 'smile', t);
      g.restore();
    }
    g.strokeStyle = rgb(NIGHT, 0.9);
    draft(g, pane, line * 0.9, { closed: true });
  }
  if (windows > 2) {
    // The door, right behind the nose.
    const [x0, x1] = [back - 0.82, back - 0.14];
    const door = [
      p(x0, side, low + 0.12),
      p(x1, side, low + 0.12),
      p(x1, side, wh),
      p(x0, side, wh),
    ];
    shape(g, door, rgb(blend(NIGHT, GLASS, 0.78)));
    g.strokeStyle = rgb(NIGHT, 0.9);
    draft(g, door, line, { closed: true });
    draft(g, [p((x0 + x1) / 2, side, low + 0.12), p((x0 + x1) / 2, side, wh)], line * 0.8);
  }
  {
    // Each letter stands where the side is by now.
    const text = 'SCHOOL BUS';
    const room = windows > 2 ? back - 1.1 : back - 0.3;
    const size = Math.min(0.66, (room - words) / (text.length * 0.68));
    const start = (words + room) / 2 - (runs * (text.length - 1) * size * 0.68) / 2;
    g.fillStyle = rgb(NIGHT);
    g.font = "800 100px 'Geist Variable'";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    text.split('').forEach((letter, i) => {
      const x = start + runs * i * size * 0.68;
      const [o, r, d] = [p(x, side, 1.25), p(x + 0.1 * runs, side, 1.25), p(x, side, 1.15)];
      g.save();
      g.transform(
        (r[0] - o[0]) * size * 0.1,
        (r[1] - o[1]) * size * 0.1,
        (d[0] - o[0]) * size * 0.1,
        (d[1] - o[1]) * size * 0.1,
        ...o,
      );
      g.fillText(letter, 0, 4);
      g.restore();
    });
  }
  // The light on wet jelly: a long streak under its roof, a short one, and bubbles that rise.
  if (jelly !== undefined && jelly.full > 0.02) {
    const upTo =
      jelly.rises === true ? back : Math.min(back, Math.max(0, jelly.full * (long + 1.6) - 1));
    const high = jelly.rises === true ? smooth((jelly.full - 0.86) / 0.14) : 1;
    g.strokeStyle = rgb([255, 240, 255], 0.75 * high);
    if (upTo > 0.9) {
      draft(g, run(0.35, Math.max(0.5, upTo - 0.55), half - 0.03, wall + 0.05), line * 1.9);
      g.strokeStyle = rgb([255, 240, 255], 0.5 * high);
      draft(g, run(0.5, Math.max(0.7, (upTo - 0.5) * 0.55), half - 0.62, top), line * 2.6);
    }
    for (let i = 0; i < Math.round(long * 2.2); i++) {
      const x = 0.3 + chance(i, 31) * (back - 0.6);
      const z = low + 0.12 + ((chance(i, 32) + t * (0.24 + 0.3 * chance(i, 33))) % 1) * 1.12;
      if (inJelly([x, side, z]) <= 0.1 || (z > 0.72 && z < 0.98)) continue;
      const [bx, by] = p(x, side, z);
      g.beginPath();
      g.arc(bx, by, line * (0.7 + 1.2 * chance(i, 34)), 0, 7);
      g.strokeStyle = rgb([255, 230, 255], 0.6);
      g.lineWidth = Math.max(1.2, line * 0.45);
      g.stroke();
    }
  }
  // Its lines of light.
  g.strokeStyle = rgb(EDGE);
  draft(g, run(0, back, half, low), line);
  draft(g, run(0, back, half - 0.02, wall + 0.02), line * 0.8);
  draft(g, run(0, back, -half + 0.5, top), line);
  draft(
    g,
    [
      p(0, half, low),
      p(0, half, wall),
      p(0, cheek, wall + 0.2),
      p(0, half - 0.5, top),
      p(0, -half + 0.5, top),
    ],
    line,
  );
  draft(
    g,
    [
      p(back, half, low),
      p(back, half, wall),
      p(back, cheek, wall + 0.2),
      p(back, half - 0.5, top),
      p(back, -half + 0.5, top),
    ],
    line,
  );
  if (noseSeen) nose();
  // The wheels stay on the road.
  for (const x of [long * 0.26, long - 1.25]) {
    const ring = (r: number, y: number): V2[] =>
      Array.from({ length: 26 }, (_, i) => {
        const a = (i / 26) * Math.PI * 2;
        return put(x + Math.cos(a) * r, y, wheel + Math.sin(a) * r);
      });
    shape(g, ring(wheel * 1.18, half + 0.01), rgb(NIGHT));
    shape(g, ring(wheel, half + 0.07), 'rgb(20 14 14)');
    g.strokeStyle = rgb(EDGE);
    draft(g, ring(wheel, half + 0.07), line, { closed: true });
    shape(g, ring(wheel * 0.42, half + 0.08), rgb([214, 190, 150]));
  }
  g.restore();
}

const minus = (a: V2, b: V2): [number, number] => [a[0] - b[0], a[1] - b[1]];

/** The back of it: a door with a window, two lamps, and the words again. */
function rear(g: Pen, p: Put, line: number, lamps: number): void {
  const x = -0.01;
  const pane = (y0: number, y1: number, z0: number, z1: number): V2[] => [
    p(x, y0, z0),
    p(x, y1, z0),
    p(x, y1, z1),
    p(x, y0, z1),
  ];
  const { half } = BUS;
  for (const [y0, y1] of [
    [-half + 0.16, -0.48],
    [-0.38, 0.38],
    [0.48, half - 0.16],
  ] as const) {
    shape(g, pane(y0, y1, 1.9, 2.66), rgb(GLASS));
    g.strokeStyle = rgb(NIGHT, 0.9);
    draft(g, pane(y0, y1, 1.9, 2.66), line, { closed: true });
  }
  g.strokeStyle = rgb(NIGHT, 0.85);
  draft(g, pane(-0.46, 0.46, 0.62, 2.74), line, { closed: true });
  for (const y of [-0.86, 0.86]) {
    for (const [z, r, color] of [
      [1.42, 0.2, [255, 92, 66]],
      [0.98, 0.13, [255, 190, 90]],
    ] as const) {
      const ring = (k: number): V2[] =>
        Array.from({ length: 20 }, (_, i) => {
          const a = (i / 20) * Math.PI * 2;
          return p(x - 0.01, y + Math.cos(a) * r * k, z + Math.sin(a) * r * k);
        });
      shape(g, ring(1.7), rgb(color, 0.3 * lamps));
      shape(g, ring(1), rgb(color, 0.5 + 0.5 * lamps));
    }
  }
  const [o, r, d] = [p(x, 0, 2.94), p(x, 0.1, 2.94), p(x, 0, 2.84)];
  const flip = r[0] < o[0] ? -1 : 1;
  g.save();
  g.transform(
    (flip * (r[0] - o[0])) / 34,
    (flip * (r[1] - o[1])) / 34,
    (d[0] - o[0]) / 34,
    (d[1] - o[1]) / 34,
    ...o,
  );
  g.fillStyle = rgb(NIGHT);
  g.font = "800 84px 'Geist Variable'";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SCHOOL BUS', 0, 0, 520);
  g.restore();
}

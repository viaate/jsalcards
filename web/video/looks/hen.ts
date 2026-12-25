/**
 * A hen drawn in light: a few lines on the dark, right from every side.
 *
 * She is one body, told as her side view (the line of her back, the line of her breast and belly,
 * and how wide she is between them), bent by her pose. What is drawn of it are only lines: where
 * the body turns away from the eye, the wing, the tail's feathers, and the comb, wattles, beak
 * and legs. Inside her line it is dark, so a hen in front hides the one behind.
 *
 * Pure: the same pose from the same place gives the same lines, whichever browser asks.
 */
import { clamp, smooth } from './look.ts';
import { joined, pen, through } from './strokes.ts';

/**
 * The room a hen stands in, in pixels of the ground seen straight down, turned as the camera is:
 * x to the right, y towards us, h up.
 */
export interface Room {
  /** Where a point is in the picture, and how far from the lens. */
  cast(x: number, y: number, h: number): readonly [number, number, number];
  readonly eye: readonly [number, number, number];
}

export interface Hen {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from her feet to her crown. */
  readonly size: number;
  /** Which way she faces: 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** How far her head is turned from her body, to her left. */
  readonly look?: number;
  /** 0 with her head up, 1 with her beak at the ground. */
  readonly peck?: number;
  /** 0 to 1: her head tipped to one side, as a hen does that wonders. */
  readonly tilt?: number;
  /** 0 standing, 1 at a run; `step` is where her feet are in their round (radians). */
  readonly run?: number;
  readonly step?: number;
  /** How far she is off the ground. */
  readonly hop?: number;
  /** 0 standing, 1 sat down on the ground. */
  readonly sit?: number;
  /** How much of her is drawn: her line runs round her once from 0 to 1. */
  readonly drawn?: number;
  /** How much light falls on her. */
  readonly light?: number;
}

type V3 = [number, number, number];
type V2 = readonly [number, number];

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Her side view, from the tail to the beak: a point of her back, the point across from it on her
 * underside, and half her width there. Her feet are at 0, her crown at 1.
 */
const SIDE: readonly (readonly [number, number, number, number, number])[] = [
  [-0.475, 0.795, -0.535, 0.7, 0.03],
  [-0.425, 0.785, -0.535, 0.6, 0.078],
  [-0.36, 0.748, -0.515, 0.495, 0.128],
  [-0.275, 0.706, -0.455, 0.395, 0.176],
  [-0.17, 0.68, -0.33, 0.312, 0.21],
  [-0.05, 0.674, -0.13, 0.264, 0.23],
  [0.06, 0.692, 0.09, 0.258, 0.232],
  [0.137, 0.738, 0.268, 0.308, 0.217],
  [0.189, 0.8, 0.374, 0.412, 0.186],
  [0.226, 0.845, 0.41, 0.535, 0.15],
  [0.248, 0.898, 0.4, 0.645, 0.12],
  [0.27, 0.945, 0.385, 0.735, 0.097],
  [0.3, 0.982, 0.386, 0.797, 0.084],
  [0.342, 1.002, 0.402, 0.842, 0.076],
  [0.388, 0.996, 0.428, 0.868, 0.064],
  [0.427, 0.968, 0.45, 0.888, 0.045],
  [0.45, 0.942, 0.457, 0.91, 0.016],
];
const LAST = SIDE.length - 1;
/** Rings along her, and points around each. */
const LONG = 48;
const ROUND = 22;

function spline(at: number, of: (i: number) => number): number {
  const i = Math.min(LAST - 1, Math.max(0, Math.floor(at)));
  const f = at - i;
  const [a, b, c, d] = [Math.max(0, i - 1), i, i + 1, Math.min(LAST, i + 2)].map(of) as [
    number,
    number,
    number,
    number,
  ];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** A ring at rest: its middle, half the way from belly to back, and its half width. */
interface Rib {
  readonly s: number;
  readonly m: V2;
  readonly d: V2;
  readonly w: number;
}
const RIBS: readonly Rib[] = Array.from({ length: LONG }, (_, i) => {
  const s = (i / (LONG - 1)) * LAST;
  const [tx, tz, bx, bz, w] = [0, 1, 2, 3, 4].map((k) =>
    spline(s, (at) => SIDE[at]?.[k as 0] ?? 0),
  ) as [number, number, number, number, number];
  return {
    s,
    m: [(tx + bx) / 2, (tz + bz) / 2],
    d: [(tx - bx) / 2, (tz - bz) / 2],
    w: Math.max(0.004, w),
  };
});
/** The ring that stays where it is as she bends: over her legs. */
const KEEL = 17;
/** The ring her head hangs on. */
const HEAD = Math.round((13 / LAST) * (LONG - 1));

/** A ring as she stands now: its middle and its three directions. */
interface Hoop {
  readonly m: V3;
  /** From belly to back, then to her left. */
  readonly d: V3;
  readonly side: V3;
  /** Forward, along her. */
  readonly on: V3;
}

/** Along her sides, in (place along her, height from -1 at the belly to 1 at the back). */
type Along = readonly V2[];
const WING: Along = [
  [7.9, 0.02], [7.75, 0.28], [7.1, 0.46], [5.9, 0.53], [4.4, 0.5], [2.9, 0.38], [1.35, 0.26],
  [2.2, 0.13], [3.2, 0.03], [4.4, -0.12], [5.6, -0.24], [6.8, -0.24], [7.5, -0.12],
]; // prettier-ignore
const FEATHERS: readonly Along[] = [
  [[5.4, 0.34], [4.4, 0.32], [3.2, 0.26], [2.0, 0.19]],
  [[5.7, 0.12], [4.9, 0.1], [4.0, 0.05], [3.2, 0.02]],
]; // prettier-ignore
/** The long feathers of her neck. */
const HACKLE: readonly Along[] = [
  [[10.6, 0.62], [9.6, 0.62], [8.7, 0.72]],
  [[10.2, 0.3], [9.2, 0.3], [8.2, 0.38]],
  [[10.5, -0.02], [9.5, -0.04], [8.55, 0.0]],
  [[10.1, -0.36], [9.2, -0.4], [8.35, -0.38]],
]; // prettier-ignore

/**
 * Her comb in her side view, by the head at rest: each tooth from the two ends of its foot to its
 * tip, and how far the tip leans to her left. A comb has a thickness, and its teeth do not stand in
 * one line, so from straight in front it is still a comb.
 */
const TEETH: readonly (readonly [
  back: number, front: number, foot: number, x: number, z: number, lean: number,
])[] = [
  [0.262, 0.312, 0.968, 0.212, 1.022, 0.05],
  [0.28, 0.335, 0.99, 0.25, 1.082, -0.056],
  [0.308, 0.37, 0.998, 0.308, 1.12, 0.012],
  [0.345, 0.405, 0.994, 0.374, 1.122, -0.018],
  [0.385, 0.438, 0.98, 0.43, 1.088, 0.05],
  [0.418, 0.456, 0.96, 0.472, 1.034, -0.03],
]; // prettier-ignore
/** The marks on her breast: rows of feathers, each a small bow: how far along her, how far aside. */
const BREAST: readonly V2[] = [
  [9.45, -0.5], [9.45, 0.5],
  [9.0, -0.95], [9.0, 0], [9.0, 0.95],
  [8.5, -0.5], [8.5, 0.5],
  [8.05, 0],
]; // prettier-ignore

/** Her tail's feathers, the lowest first: where each starts, its slant, its length. */
const TAIL: readonly (readonly [x: number, z: number, slant: number, long: number])[] = [
  [-0.37, 0.52, 19, 0.3],
  [-0.355, 0.56, 29, 0.36],
  [-0.33, 0.6, 39, 0.4],
  [-0.3, 0.63, 49, 0.41],
  [-0.265, 0.65, 59, 0.38],
];
/** The outline of a feather, from near its root around its tip and back: how far along, how wide. */
const VANE: readonly { readonly u: number; readonly wide: number }[] = ((): {
  u: number;
  wide: number;
}[] => {
  const us = Array.from({ length: 13 }, (_, i) => 0.06 + 0.94 * (1 - (1 - i / 12) ** 1.8));
  const edge = (u: number, side: number): { u: number; wide: number } => ({
    u,
    wide:
      side *
      0.066 *
      (u < 0.7 ? smooth(u / 0.7) ** 0.5 : Math.sqrt(Math.max(0, 1 - ((u - 0.7) / 0.3) ** 2))),
  });
  return [
    ...us.map((u) => edge(u, -1)),
    ...us
      .slice(0, -1)
      .reverse()
      .map((u) => edge(u, 1)),
  ];
})();
/** The fan is a tent: the lowest feathers lean farthest out, to both sides, and the top one stands. */
const PLUMES = TAIL.flatMap((_, i) =>
  (i === TAIL.length - 1 ? [0] : [1, -1]).map((side) => ({ i, lean: side * (0.16 - 0.04 * i) })),
);

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V3): V3 => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};

/** Her rings in her own space (x forward, y to her left, z up) for a pose. */
function hoops({ peck = 0, look = 0, tilt = 0, run = 0, step = 0, sit = 0, hop = 0 }: Hen): Hoop[] {
  // Her whole body tips forward to peck, and leans into a run.
  const lean = 0.42 * peck + 0.2 * run + 0.05 * run * Math.sin(step * 2);
  const drop = -0.19 * sit - 0.02 * peck + hop + 0.022 * run * Math.cos(step * 2);
  /** How far down each ring is turned, and how far around. */
  const bend = (s: number): number => {
    const neck = smooth((s - 6.6) / 3.6);
    const head = smooth((s - 10.4) / 2.6);
    // Pecking the neck goes down and out, and the beak a little less; running it stretches out.
    return (
      peck * (1.62 * neck - 0.72 * head) + run * (0.62 * neck - 0.7 * head) - sit * 0.05 * neck
    );
  };
  const round = (s: number): number => look * smooth((s - 7.6) / 4.4);
  const roll = (s: number): number => tilt * 0.55 * smooth((s - 10) / 3);
  const turned = ([x, z]: V2, s: number): V3 => {
    const b = bend(s);
    const r = round(s);
    const [c, n] = [Math.cos(b), Math.sin(b)];
    const [fx, fz] = [x * c + z * n, -x * n + z * c];
    return [fx * Math.cos(r), fx * Math.sin(r), fz];
  };
  const mids: V3[] = [];
  const keel = RIBS[KEEL]?.m ?? [0, 0];
  mids[KEEL] = [keel[0], 0, keel[1]];
  for (let i = KEEL + 1; i < LONG; i++) {
    const [a, b] = [RIBS[i - 1], RIBS[i]];
    const last = mids[i - 1];
    if (a === undefined || b === undefined || last === undefined) break;
    mids[i] = add(last, turned([b.m[0] - a.m[0], b.m[1] - a.m[1]], (a.s + b.s) / 2));
  }
  for (let i = KEEL - 1; i >= 0; i--) {
    const m = RIBS[i]?.m ?? [0, 0];
    mids[i] = [m[0], 0, m[1]];
  }
  const [lc, ln] = [Math.cos(lean), Math.sin(lean)];
  const hip = 0.36;
  const tipped = ([x, y, z]: V3): V3 => [x * lc + z * ln, y, -x * ln + z * lc];
  return RIBS.map(({ s, d }, i) => {
    const m = mids[i] ?? [0, 0, 0];
    const up = turned(d, s);
    const r = round(s);
    const side: V3 = [-Math.sin(r), Math.cos(r), 0];
    const q = roll(s);
    const high = Math.hypot(...up);
    const [cq, sq] = [Math.cos(q), Math.sin(q)];
    const u = unit(up);
    const rolledUp: V3 = [0, 1, 2].map(
      (k) => ((u[k] ?? 0) * cq + (side[k] ?? 0) * sq) * high,
    ) as V3;
    const rolledSide: V3 = [0, 1, 2].map((k) => (side[k] ?? 0) * cq - (u[k] ?? 0) * sq) as V3;
    const at = tipped([m[0], m[1], m[2] - hip]);
    const [dd, ss] = [tipped(rolledUp), tipped(rolledSide)];
    return { m: [at[0], at[1], at[2] + hip + drop], d: dd, side: ss, on: unit(cross(ss, dd)) };
  });
}

/** The light she is drawn in: gold over rust, for a Rhode Island Red. */
const INK = {
  high: [255, 236, 205],
  mid: [255, 178, 104],
  low: [226, 92, 40],
  comb: [255, 82, 66],
  leg: [255, 156, 58],
} as const;
const rgb = ([r, g, b]: readonly [number, number, number], a: number): string =>
  `rgb(${String(r)} ${String(g)} ${String(b)} / ${a.toFixed(3)})`;

/** Draws one hen on `g`, in picture pixels. */
export function drawHen(
  g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  room: Room,
  hen: Hen,
): void {
  const { drawn = 1, light = 1, size, turn, run = 0, step = 0, sit = 0, hop = 0, peck = 0 } = hen;
  if (drawn <= 0 || light <= 0) return;
  const [tc, tn] = [Math.cos(turn), Math.sin(turn)];
  /** From her own space to the room. Her left is away from us when she faces right. */
  const put = ([x, y, z]: V3): V3 => [
    hen.x + (x * tc + y * tn) * size,
    hen.y + (x * tn - y * tc) * size,
    z * size,
  ];
  const cast = (p: V3): readonly [number, number, number] => room.cast(...put(p));
  const eye = room.eye;
  /** The way to the eye from a point of her, in her own space. */
  const toEye = (p: V3): V3 => {
    const [x, y, z] = put(p);
    const [ex, ey, ez] = [eye[0] - x, eye[1] - y, eye[2] - z];
    return unit([ex * tc + ey * tn, ex * tn - ey * tc, ez]);
  };
  const [, feetY, deep] = cast([0, 0, 0]);
  const [, crownY] = cast([0, 0, 1]);
  /** Picture pixels from her feet to her crown. */
  const tall = Math.max(1, Math.abs(feetY - crownY)) / Math.max(0.5, Math.hypot(1));
  const fat = Math.min(9, Math.max(1.5, tall * 0.0155));
  if (deep < 1) return;

  const body = hoops(hen);
  /** A point of her skin: `v` from -1 at the belly to 1 at the back, on her left or right. */
  const skin = (s: number, v: number, left: number): { p: V3; n: V3 } => {
    const at = (s / LAST) * (LONG - 1);
    const i = Math.min(LONG - 2, Math.floor(at));
    const f = at - i;
    const [a, b] = [body[i], body[i + 1]];
    const [ra, rb] = [RIBS[i], RIBS[i + 1]];
    if (a === undefined || b === undefined || ra === undefined || rb === undefined) {
      return { p: [0, 0, 0], n: [0, 0, 1] };
    }
    const h = Math.sqrt(Math.max(0, 1 - v * v));
    const one = (hoop: Hoop, w: number): V3 => add(add(hoop.m, hoop.d, v), hoop.side, left * h * w);
    const p = one(a, ra.w).map((x, k) => mix(x, one(b, rb.w)[k] ?? 0, f)) as V3;
    const wide = mix(ra.w, rb.w, f);
    const high = Math.hypot(...a.d);
    return {
      p,
      n: unit(
        add(
          [0, 0, 0].map((_, k) => ((a.d[k] ?? 0) / high) * (v / high)) as V3,
          a.side,
          (left * h) / wide,
        ),
      ),
    };
  };

  // Her skin, ring by ring: where it is, which way it faces, and where that is in the picture.
  const spots: V3[] = [];
  const flat: (readonly [number, number, number])[] = [];
  for (let i = 0; i < LONG; i++) {
    const hoop = body[i];
    const rib = RIBS[i];
    if (hoop === undefined || rib === undefined) continue;
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2;
      const p = add(add(hoop.m, hoop.d, Math.cos(a)), hoop.side, Math.sin(a) * rib.w);
      spots.push(p);
      flat.push(cast(p));
    }
  }
  const id = (i: number, j: number): number => i * ROUND + ((j + ROUND) % ROUND);
  const faces: number[] = spots.map((p, k) => {
    const [i, j] = [Math.floor(k / ROUND), k % ROUND];
    const along = add(
      spots[id(Math.min(LONG - 1, i + 1), j)] ?? p,
      spots[id(Math.max(0, i - 1), j)] ?? p,
      -1,
    );
    const around = add(spots[id(i, j + 1)] ?? p, spots[id(i, j - 1)] ?? p, -1);
    return dot(unit(cross(around, along)), toEye(p));
  });

  // Where the skin turns away from the eye: her outline, chained into loops.
  const nodes = new Map<
    string,
    { at: V2; deep: number; s: number; a: number; next: string | null }
  >();
  const cut = (a: number, b: number): string => {
    const key = a < b ? `${String(a)}-${String(b)}` : `${String(b)}-${String(a)}`;
    if (!nodes.has(key)) {
      const [fa, fb] = [faces[a] ?? 0, faces[b] ?? 0];
      const f = fa / (fa - fb || 1);
      const [pa, pb] = [flat[a] ?? [0, 0, 0], flat[b] ?? [0, 0, 0]];
      const [ja, jb] = [a % ROUND, b % ROUND];
      const turnBy = Math.abs(ja - jb) > 1 ? (ja > jb ? jb + ROUND : jb - ROUND) : jb;
      nodes.set(key, {
        at: [mix(pa[0], pb[0], f), mix(pa[1], pb[1], f)],
        deep: mix(pa[2], pb[2], f),
        s: mix(Math.floor(a / ROUND), Math.floor(b / ROUND), f),
        a: Math.cos((mix(ja, turnBy, f) / ROUND) * Math.PI * 2),
        next: null,
      });
    }
    return key;
  };
  for (let i = 0; i < LONG - 1; i++) {
    for (let j = 0; j < ROUND; j++) {
      const [a, b, c, d] = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
      for (const [p, q, r] of [
        [a, b, c],
        [a, c, d],
      ] as const) {
        const on = [p, q, r].map((k) => (faces[k] ?? 0) > 0);
        const count = on.filter(Boolean).length;
        if (count === 0 || count === 3) continue;
        // The corner that is alone on its side; the lit side stays on the left.
        const alone = on.findIndex((v) => v === (count === 1));
        const [x, y, z] = [
          [p, q, r][alone],
          [p, q, r][(alone + 1) % 3],
          [p, q, r][(alone + 2) % 3],
        ] as [number, number, number];
        const [from, to] = count === 1 ? [cut(x, z), cut(x, y)] : [cut(x, y), cut(x, z)];
        const node = nodes.get(from);
        if (node !== undefined) node.next = to;
      }
    }
  }
  interface Node {
    readonly at: V2;
    readonly deep: number;
    readonly s: number;
    readonly a: number;
  }
  const chains: Node[][] = [];
  const taken = new Set<string>();
  const aimed = new Set([...nodes.values()].map(({ next }) => next));
  const follow = (start: string): void => {
    const chain: Node[] = [];
    for (let key: string | null = start; key !== null && !taken.has(key);) {
      taken.add(key);
      const node = nodes.get(key);
      if (node === undefined) break;
      chain.push(node);
      key = node.next;
    }
    if (chain.length > 1) chains.push(chain);
  };
  for (const key of nodes.keys()) if (!aimed.has(key)) follow(key);
  for (const key of nodes.keys()) if (!taken.has(key)) follow(key);
  // Two lines that end at her tail's tip, or at her beak, are one line.
  const loops: Node[][] = [];
  const open = chains.filter((c) => {
    const [a, b] = [c[0], c.at(-1)];
    const loose = (n: Node | undefined): boolean =>
      n !== undefined && (n.s <= 0.001 || n.s >= LONG - 1.001);
    if (loose(a) && loose(b)) return true;
    loops.push(c);
    return false;
  });
  while (open.length > 0) {
    const line = open.shift() ?? [];
    for (;;) {
      const end = line.at(-1);
      const start = line[0];
      if (end === undefined || start === undefined) break;
      if (Math.abs(end.s - start.s) < 1 && line.length > 6) break;
      const found = open.findIndex((c) => Math.abs((c[0]?.s ?? -9) - end.s) < 1);
      if (found < 0) break;
      line.push(...(open.splice(found, 1)[0] ?? []));
    }
    loops.push(line);
  }

  const small = tall < 170;
  // Her skin in upright strips of the picture, so a point is asked of the few faces over it.
  const xs = flat.map(([x]) => x);
  const [west, east] = [Math.min(...xs), Math.max(...xs)];
  const STRIPS = 40;
  const strip = (x: number): number =>
    Math.min(STRIPS - 1, Math.max(0, Math.floor(((x - west) / (east - west || 1)) * STRIPS)));
  type Spot = readonly [number, number, number];
  interface Face {
    readonly p: readonly [Spot, Spot, Spot, Spot];
    readonly deep: number;
    readonly top: number;
    readonly low: number;
  }
  const strips: Face[][] = Array.from({ length: STRIPS }, () => []);
  for (let i = 0; i < LONG - 1; i++) {
    for (let j = 0; j < ROUND; j++) {
      const [a, b, c, d] = [
        flat[id(i, j)],
        flat[id(i + 1, j)],
        flat[id(i + 1, j + 1)],
        flat[id(i, j + 1)],
      ];
      if (a === undefined || b === undefined || c === undefined || d === undefined) continue;
      const face: Face = {
        p: [a, b, c, d],
        deep: Math.min(a[2], c[2]),
        top: Math.min(a[1], b[1], c[1], d[1]),
        low: Math.max(a[1], b[1], c[1], d[1]),
      };
      const last = strip(Math.max(a[0], b[0], c[0], d[0]));
      for (let k = strip(Math.min(a[0], b[0], c[0], d[0])); k <= last; k++) strips[k]?.push(face);
    }
  }
  /** Whether something of her stands before a point of her outline. */
  const hidden = ([x, y]: V2, far: number): boolean => {
    const near = far - size * 0.05;
    if (x < west || x > east) return false;
    for (const { p, deep: first, top: high, low: under } of strips[strip(x)] ?? []) {
      if (first > near || high > y || under < y) continue;
      const [a, b, c, d] = p;
      for (const [o, q, r] of [
        [a, b, c],
        [a, c, d],
      ] as const) {
        const det = (q[0] - o[0]) * (r[1] - o[1]) - (r[0] - o[0]) * (q[1] - o[1]);
        if (Math.abs(det) < 1e-6) continue;
        const u = ((x - o[0]) * (r[1] - o[1]) - (r[0] - o[0]) * (y - o[1])) / det;
        const v = ((q[0] - o[0]) * (y - o[1]) - (x - o[0]) * (q[1] - o[1])) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        if (o[2] + (q[2] - o[2]) * u + (r[2] - o[2]) * v < near) return true;
      }
    }
    return false;
  };

  // The light comes from above: gold at her crown, rust at her belly.
  const ys = flat.map(([, y]) => y);
  const [top, low] = [Math.min(...ys), Math.max(...ys)];
  const ink = g.createLinearGradient(0, top - tall * 0.05, 0, low);
  ink.addColorStop(0, rgb(INK.high, light));
  ink.addColorStop(0.42, rgb(INK.mid, light));
  ink.addColorStop(1, rgb(INK.low, light));
  const feather = g.createLinearGradient(0, top, 0, low);
  feather.addColorStop(0, rgb(INK.mid, light * 0.8));
  feather.addColorStop(1, rgb(INK.low, light * 0.72));

  const tailInk = g.createLinearGradient(0, top - tall * 0.12, 0, mix(top, low, 0.5));
  tailInk.addColorStop(0, rgb(INK.high, light));
  tailInk.addColorStop(1, rgb(INK.low, light));

  const seen = smooth((drawn - 0.35) / 0.65);
  /** The part of a later line that is drawn, when it starts at `from` of her drawing. */
  const share = (from: number, long = 0.3): number => clamp((drawn - from) / long);

  // Her legs, under her.
  const away = smooth(1 - sit * 3);
  if (away > 0) {
    const legs = [1, -1].map((left) => {
      const phase = step + (left > 0 ? 0 : Math.PI);
      const foot: V3 = [
        0.03 + run * 0.27 * Math.cos(phase) - peck * 0.02,
        left * 0.085,
        Math.max(0, run * 0.2 * Math.sin(phase)) + hop,
      ];
      const hip: V3 = [-0.02 + 0.03 * run, left * 0.09, 0.345 - 0.02 * peck + hop];
      const [dx, dz] = [foot[0] - hip[0], foot[2] - hip[2]];
      const far = Math.hypot(dx, dz);
      const [thigh, shank] = [0.175, 0.205];
      const f = Math.min(far, thigh + shank - 0.002);
      const along = (thigh * thigh - shank * shank + f * f) / (2 * f);
      const out = Math.sqrt(Math.max(0, thigh * thigh - along * along));
      // A hen's heel points backwards.
      const hock: V3 = [
        hip[0] + (dx * along) / far + (dz * out) / far,
        hip[1],
        hip[2] + (dz * along) / far - (dx * out) / far,
      ];
      const tipDown = run * Math.max(0, Math.sin(phase));
      const toes = [-0.62, 0, 0.62].map((spread): V3 => [
        foot[0] + 0.135 * Math.cos(spread) * (1 - 0.3 * tipDown),
        foot[1] + 0.135 * Math.sin(spread),
        foot[2] - 0.09 * tipDown,
      ]);
      const heel: V3 = [foot[0] - 0.06, foot[1], foot[2] - 0.02 * tipDown];
      return { hip, hock, foot, toes, heel, deep: cast(foot)[2] };
    });
    legs.sort((a, b) => b.deep - a.deep);
    const to = share(0.7);
    g.fillStyle = rgb(INK.leg, light * 0.95 * away);
    for (const { hip, hock, foot, toes, heel } of legs) {
      const line = (points: V3[], w: number): void => {
        pen(
          g,
          points.map((p) => {
            const [x, y] = cast(p);
            return [x, y] as const;
          }),
          fat * w,
          { to, ends: 0, even: true },
        );
      };
      line([hock, foot], 1.05);
      for (const toe of toes) {
        const knuckle = foot.map((v, k) => mix(v, toe[k] ?? 0, 0.5) + (k === 2 ? 0.014 : 0)) as V3;
        line([foot, knuckle, toe], 0.85);
      }
      line([foot, heel], 0.75);
      // The feathers of her thigh, down to the heel.
      const [[hx, hy], [kx, ky]] = [cast(add(hip, [0, 0, 0.05])), cast(hock)];
      const long = Math.hypot(kx - hx, ky - hy) || 1;
      const [sx, sy] = [(-(ky - hy) / long) * tall, ((kx - hx) / long) * tall];
      const round = (k: number): V2[] =>
        through(
          [
            [hx + sx * 0.075 * k, hy + sy * 0.075 * k],
            [mix(hx, kx, 0.55) + sx * 0.062 * k, mix(hy, ky, 0.55) + sy * 0.062 * k],
            [mix(hx, kx, 0.98) + sx * 0.014 * k, mix(hy, ky, 0.98) + sy * 0.014 * k],
          ],
          false,
          5,
        );
      const [one, other] = [round(1), round(-1)];
      g.beginPath();
      [...one, ...other.reverse()].forEach(([x, y], i) => {
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.fillStyle = `rgb(6 4 5 / ${to.toFixed(3)})`;
      g.fill();
      g.fillStyle = rgb(INK.low, light * 0.9 * away);
      pen(g, one, fat * 0.8, { to, ends: 0 });
      pen(g, round(-1), fat * 0.8, { to, ends: 0 });
      g.fillStyle = rgb(INK.leg, light * 0.95 * away);
    }
  }

  // Her tail: behind her, or before her when she walks away.
  const rump = body[0];
  const tailward: V3 = rump === undefined ? [-1, 0, 0] : [-rump.on[0], 0, -rump.on[2]];
  const leaving = dot(unit(tailward), toEye(rump?.m ?? [0, 0, 0])) > -0.3;
  const [lean0, lean1] = [Math.cos(0.42 * peck + 0.2 * run), Math.sin(0.42 * peck + 0.2 * run)];
  /** How far we stand behind her: her tail stands up then. From behind and from before it opens. */
  const alongUs = dot([-1, 0, 0], toEye([0, 0, 0.5]));
  const behind = smooth((alongUs - 0.2) / 0.55);
  const open_ = smooth((Math.abs(alongUs) - 0.3) / 0.5);
  const plumes = (): void => {
    const base = body[KEEL];
    const root = RIBS[KEEL];
    if (base === undefined || root === undefined) return;
    // The ones on the far side first, then the near ones over them, from the lowest up.
    const near = Math.sign(dot([0, 1, 0], toEye([0, 0, 0.5]))) || 1;
    const order = [...PLUMES].sort(
      (a, b) => Math.sign(a.lean) * near - Math.sign(b.lean) * near || a.i - b.i,
    );
    // From the side the top one is the middle one; from behind all of them are in sight.
    const last = order.findIndex(({ lean }) => lean === 0);
    if (last >= 0) order.push(...order.splice(last, 1));
    if (behind > 0.5) order.sort((a, b) => a.i - b.i);
    for (const { lean, i } of order) {
      const [x, z, slant, long] = TAIL[i] ?? [0, 0, 0, 0];
      /** The feather's shaft, where it is `u` of its length. */
      const shaft = (u: number): V3 => {
        const a = ((mix(slant, 66 + 8 * i, behind) - 20 * u * u) * Math.PI) / 180;
        const [dx, dz] = [
          x - long * u * Math.cos(a) - root.m[0],
          z + long * u * Math.sin(a) - root.m[1],
        ];
        return [
          base.m[0] + dx * lean0 + dz * lean1,
          lean * (0.18 + u) * (1 + 0.6 * open_ + 0.12 * behind),
          base.m[2] - dx * lean1 + dz * lean0,
        ];
      };
      // Its flat side is turned to us, whichever way she stands.
      const over = unit(cross(add(shaft(1), shaft(0.4), -1), toEye(shaft(0.7))));
      const line = VANE.map(({ u, wide }): V2 => {
        const [px, py] = cast(add(shaft(u), over, wide * (1 + 0.15 * behind)));
        return [px, py];
      });
      g.beginPath();
      line.forEach(([px, py], k) => {
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      });
      g.closePath();
      g.fillStyle = `rgb(6 4 5 / ${share(0.1).toFixed(3)})`;
      g.fill();
      g.fillStyle = rgb([190, 60, 24], 0.2 * light * share(0.1));
      g.fill();
      g.fillStyle = tailInk;
      const shown = line.filter((_, k) => (VANE[k]?.u ?? 0) > 0.4);
      pen(g, shown, fat * 0.85, { to: share(0.04 * i, 0.35), ends: 0.3 });
    }
  };
  if (!leaving) plumes();

  // Her head: comb, wattles, beak and eye, on the ring they hang on.
  const hoop = body[HEAD];
  const rest = RIBS[HEAD];
  if (hoop === undefined || rest === undefined) return;
  const high = Math.hypot(...rest.d);
  const upRest: V2 = [rest.d[0] / high, rest.d[1] / high];
  const upNow = unit(hoop.d);
  /** From the side view at rest, `y` to her left, to where her head is now. */
  const head = (x: number, z: number, y = 0): V3 => {
    const [dx, dz] = [x - rest.m[0], z - rest.m[1]];
    const u = dx * upRest[0] + dz * upRest[1];
    const f = dx * upRest[1] - dz * upRest[0];
    return add(add(add(hoop.m, upNow, u), hoop.on, f), hoop.side, y);
  };
  const facing = dot(hoop.on, toEye(hoop.m));
  /** Picture pixels for her whole height, seen square on. */
  const whole = ((): number => {
    const at = put(hoop.m);
    const [dx, dy] = [eye[0] - at[0], eye[1] - at[1]];
    const long = Math.hypot(dx, dy) || 1;
    const [ax, ay] = room.cast(...at);
    const [bx, by] = room.cast(at[0] - (dy / long) * size, at[1] + (dx / long) * size, at[2]);
    return Math.hypot(bx - ax, by - ay);
  })();
  const dotOf = (p: V3): V2 => {
    const [x, y] = cast(p);
    return [x, y];
  };
  /** A round thing of `radius` at a point of her: the points around it in the picture. */
  const ball = (p: V3, radius: number): V2[] => {
    const [x, y] = cast(p);
    return Array.from({ length: 12 }, (_, k): V2 => {
      const a = (k / 12) * Math.PI * 2;
      return [x + Math.cos(a) * radius * whole, y + Math.sin(a) * radius * whole];
    });
  };
  /** Things grown together, each the band around its points: one line around all of them. */
  const grown = (
    parts: readonly (readonly V2[])[],
    fill: readonly [number, number, number],
    alpha: number,
    width: number,
    from: number,
  ): void => {
    const seenNow = share(from);
    if (seenNow <= 0) return;
    joined(g, parts, {
      line: rgb(fill, light * seenNow),
      width: width * 1.7,
      dark: `rgb(5 4 5 / ${seenNow.toFixed(3)})`,
      tint: rgb(fill, alpha * light * seenNow),
    });
  };
  const face = (): void => {
    // The red skin about her eyes.
    if (tall > 60) {
      for (const left of [1, -1]) {
        const at = head(0.41, 0.934, left * 0.055);
        const out = dot(unit(add(hoop.side.map((v) => v * left) as V3, hoop.on, 0.5)), toEye(at));
        if (out < 0.15) continue;
        g.beginPath();
        ball(at, 0.044 * smooth((out - 0.1) / 0.5)).forEach(([x, y], k) => {
          if (k === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        });
        g.closePath();
        g.fillStyle = rgb(INK.comb, 0.34 * light * share(0.5));
        g.fill();
      }
    }
    const sides = dot(hoop.side, toEye(hoop.m)) > 0 ? [-1, 1] : [1, -1];
    for (const left of sides) {
      grown(
        [
          [
            ...ball(head(0.432, 0.872, left * 0.026), 0.012),
            ...ball(head(0.436, 0.818, left * 0.031), 0.0235),
          ],
        ],
        INK.comb,
        0.5,
        fat * 0.7,
        0.6,
      );
    }
    // Her beak: a cone with a ridge, and the line of her mouth.
    const [ridge, tip, chin] = [head(0.436, 0.962), head(0.532, 0.898), head(0.445, 0.884)];
    const corners = [head(0.44, 0.918, 0.034), head(0.44, 0.918, -0.034)] as const;
    grown(
      [
        [ridge, head(0.495, 0.944, 0.008), head(0.495, 0.944, -0.008), tip, chin, ...corners].map(
          dotOf,
        ),
      ],
      INK.leg,
      0.55,
      fat * 0.75,
      0.55,
    );
    if (tall > 110) {
      g.fillStyle = rgb(INK.leg, light * 0.8 * share(0.6));
      for (const corner of corners) {
        if (
          dot(
            unit(
              add(hoop.side.map((v) => v * (corner === corners[0] ? 1 : -1)) as V3, hoop.on, 0.7),
            ),
            toEye(corner),
          ) > 0.1
        )
          pen(g, [corner, tip].map(dotOf), fat * 0.4, { ends: 0 });
      }
    }
  };
  // Seen from behind, her own head stands before her beak.
  const turnedAway = facing < -0.2;
  if (turnedAway) face();

  // The dark of her body, with the little light it holds.
  const fillAll = (): void => {
    g.beginPath();
    for (const loop of loops) {
      loop.forEach(({ at: [x, y] }, i) => {
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
    }
  };
  fillAll();
  g.fillStyle = `rgb(6 4 5 / ${seen.toFixed(3)})`;
  g.fill();
  // What light her body holds: a breath of rust under her back.
  const warm = g.createLinearGradient(0, top, 0, low);
  warm.addColorStop(0, rgb([196, 70, 30], 0.34 * light * seen));
  warm.addColorStop(0.6, rgb([150, 40, 18], 0.13 * light * seen));
  warm.addColorStop(1, rgb([150, 40, 18], 0.05 * light * seen));
  g.fillStyle = warm;
  g.fill();

  // Her outline: one stroke, from the tail along the back to the head, and home under her.
  g.fillStyle = ink;
  // Asked a hair outside her line, where only what truly stands before it can cover it.
  const round = Math.sign(
    loops.flat().length === 0
      ? 1
      : loops.reduce(
          (sum, loop) =>
            sum +
            loop.reduce((area, { at: [x, y] }, i) => {
              const [nx, ny] = loop[(i + 1) % loop.length]?.at ?? [x, y];
              return area + x * ny - nx * y;
            }, 0),
          0,
        ),
  );
  const covered = new Map<Node, boolean>();
  for (const loop of loops) {
    loop.forEach((node, i) => {
      const [a, b] = [loop[(i + loop.length - 1) % loop.length], loop[(i + 1) % loop.length]];
      if (a === undefined || b === undefined) return;
      const [dx, dy] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
      const k = ((tall * 0.014) / (Math.hypot(dx, dy) || 1)) * round;
      covered.set(node, hidden([node.at[0] + dy * k, node.at[1] - dx * k], node.deep));
    });
  }
  for (const loop of loops) {
    let start = 0;
    loop.forEach(({ s }, i) => {
      if (s < (loop[start]?.s ?? 0)) start = i;
    });
    let line = [...loop.slice(start), ...loop.slice(0, start)].map((node) => ({
      ...node,
      out: covered.get(node) ?? false,
    }));
    const early = line.slice(0, Math.ceil(line.length * 0.3));
    if (early.reduce((sum, { a }) => sum + a, 0) < 0)
      line = [...line.slice(0, 1), ...line.slice(1).reverse()];
    const first = line[0];
    if (first !== undefined) line.push(first);
    // A light hand: the small steps between the rings are smoothed away.
    for (let pass = 0; pass < 2; pass++) {
      line = line.map((node, i) => {
        const [a, b] = [line[i - 1], line[i + 1]];
        if (a === undefined || b === undefined) return node;
        const near = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < tall * 0.16;
        return near
          ? {
              ...node,
              at: [
                node.at[0] / 2 + (a.at[0] + b.at[0]) / 4,
                node.at[1] / 2 + (a.at[1] + b.at[1]) / 4,
              ] as const,
            }
          : node;
      });
    }
    // The parts of it nothing stands before.
    const runs: { nodes: Node[]; from: number }[] = [];
    let run: Node[] = [];
    line.forEach((node, i) => {
      if (node.out) {
        if (run.length > 1) runs.push({ nodes: run, from: i - run.length });
        run = [];
      } else run.push(node);
    });
    if (run.length > 1) runs.push({ nodes: run, from: line.length - run.length });
    for (const { nodes: part, from } of runs) {
      const long = part.reduce((sum, { at: [x, y] }, i) => {
        const last = part[i - 1];
        return last === undefined ? 0 : sum + Math.hypot(x - last.at[0], y - last.at[1]);
      }, 0);
      if (long < tall * 0.07) continue;
      const whole = part.length > line.length - 3;
      const to = clamp((drawn * 1.25 * line.length - from) / part.length);
      pen(
        g,
        part.map(({ at }) => at),
        fat * (small ? 1.12 : 1),
        { to, ends: whole && to >= 1 ? 0 : 0.2 },
      );
    }
  }

  /** A line on her side, where that side faces us. */
  const onSkin = (points: Along, closed: boolean, width: number, from: number): void => {
    for (const left of [1, -1]) {
      const smoothed = through(points, closed, 5);
      if (closed && smoothed[0] !== undefined) smoothed.push(smoothed[0]);
      const spotsOn = smoothed.map(([s, v]) => {
        const { p, n } = skin(s, v, left);
        const [x, y, far] = cast(p);
        const facing = dot(n, toEye(p));
        return { at: [x, y] as const, deep: far, s, a: v, ok: facing > 0.16 };
      });
      let part: V2[] = [];
      const lay = (): void => {
        if (part.length > 3) pen(g, part, width, { to: share(from), ends: closed ? 0.1 : 0.45 });
        part = [];
      };
      for (const spot of spotsOn) {
        if (spot.ok && !hidden(spot.at, spot.deep)) part.push(spot.at);
        else lay();
      }
      lay();
    }
  };
  g.fillStyle = feather;
  onSkin(WING, true, fat * 0.8, 0.45);
  if (tall > 60) for (const line of FEATHERS) onSkin(line, false, fat * 0.6, 0.62);
  if (tall > 110) for (const line of HACKLE) onSkin(line, false, fat * 0.55, 0.66);
  if (leaving) plumes();

  // The feathers of her breast: a few bows, where it faces us.
  if (tall > 95) {
    for (const [along, aside] of BREAST) {
      const bow = Array.from({ length: 7 }, (_, k): V2 => {
        const u = k / 3 - 1;
        const a = Math.PI + aside + u * 0.24;
        return [along - 0.32 * (1 - u * u), a];
      });
      const at = (s: number, a: number): V3 => skin(s, Math.cos(a), Math.sin(a) >= 0 ? 1 : -1).p;
      const spotsOn = bow.map(([s, a]) => {
        const p = at(s, a);
        const n = unit(
          cross(add(at(s + 0.2, a), at(s - 0.2, a), -1), add(at(s, a + 0.1), at(s, a - 0.1), -1)),
        );
        const [x, y, far] = cast(p);
        return { at: [x, y] as const, ok: dot(n, toEye(p)) > 0.35 && !hidden([x, y], far) };
      });
      if (spotsOn.every(({ ok }) => ok))
        pen(
          g,
          spotsOn.map(({ at }) => at),
          fat * 0.6,
          { to: share(0.66), ends: 0.45 },
        );
    }
  }

  const comb = [...TEETH].sort((a, b) => (facing > 0 ? a[3] - b[3] : b[3] - a[3]));
  grown(
    comb.map(([back, front, foot, x, z, lean]) => [
      ...ball(head(back, foot, lean * 0.3), 0.017),
      ...ball(head(front, foot, lean * 0.3), 0.017),
      ...ball(head(x, z, lean), 0.004),
    ]),
    INK.comb,
    0.42,
    fat * 0.8,
    0.5,
  );
  if (!turnedAway) face();
  for (const left of [1, -1]) {
    const p = head(0.398, 0.945, left * 0.06);
    const out = dot(unit(add(hoop.side.map((v) => v * left) as V3, hoop.on, 0.45)), toEye(p));
    const open = smooth((out - 0.02) / 0.25) * share(0.7, 0.1) * light;
    if (open <= 0) continue;
    const [x, y] = cast(p);
    const r = Math.max(1.2, tall * 0.013);
    g.fillStyle = `rgb(255 246 226 / ${open.toFixed(3)})`;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
}

/** Where her eyes are, for the dark: picture pixels, and how open each is to us. */
export function eyesOf(room: Room, hen: Hen): { x: number; y: number; open: number; r: number }[] {
  const [tc, tn] = [Math.cos(hen.turn), Math.sin(hen.turn)];
  const put = ([x, y, z]: V3): V3 => [
    hen.x + (x * tc + y * tn) * hen.size,
    hen.y + (x * tn - y * tc) * hen.size,
    z * hen.size,
  ];
  const hoop = hoops(hen)[HEAD];
  const rest = RIBS[HEAD];
  if (hoop === undefined || rest === undefined) return [];
  return [1, -1].map((left) => {
    const p = add(add(add(hoop.m, unit(hoop.d), 0.02), hoop.on, 0.03), hoop.side, left * 0.06);
    const at = put(p);
    const [x, y] = room.cast(...at);
    const [ex, ey, ez] = [room.eye[0] - at[0], room.eye[1] - at[1], room.eye[2] - at[2]];
    const eye = unit([ex * tc + ey * tn, ex * tn - ey * tc, ez]);
    const out = dot(unit(add(hoop.side.map((v) => v * left) as V3, hoop.on, 0.45)), eye);
    const [, a] = room.cast(at[0], at[1], 0);
    return { x, y, open: smooth((out - 0.02) / 0.25), r: Math.max(1.3, Math.abs(a - y) * 0.0175) };
  });
}

/**
 * A cat drawn in light: one line around a dark body, right from every side, and a face that looks
 * where it is told to.
 *
 * It is told as bones: seven places along its back, four paws, a head and a tail. Each pose names
 * those places, and between two poses every place glides, so it walks, sits, lies curled and
 * jumps without a cut. Around the bones lie round pieces that grow together (blob.ts).
 *
 * Its own space: x forward, y to its left, z up; it stands 1 high at the shoulder. Pure: the same
 * cat from the same place gives the same lines, whichever browser asks.
 */
import {
  add,
  along,
  ball,
  between,
  calm,
  close,
  cross,
  curve,
  depthAt,
  dot,
  empty,
  fill,
  gridOver,
  join,
  lay,
  mix,
  rgb,
  rings,
  soft,
  stroke,
  taper,
  times,
  unit,
} from './blob.ts';
import type { Field, Grid, Ink, Pen, V2, V3 } from './blob.ts';
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';

/** Where its bones are. */
export interface Pose {
  /** Along its back, in the middle of the body: tail, hips, waist, ribs, shoulders, neck, nape. */
  readonly spine: readonly V3[];
  /** How far its body is rolled over, to its left. */
  readonly roll?: number;
  /** The middle of its head. */
  readonly head: V3;
  /** Which way it looks, against its body: left, up, and tipped over. */
  readonly yaw?: number;
  readonly nod?: number;
  readonly tip?: number;
  /** Front left, front right, hind left, hind right: where each paw is. */
  readonly paws: readonly V3[];
  /** From a hind paw back to its heel. */
  readonly heel: V3;
  /** Which way its front and its hind paws point, when not the way of the body. */
  readonly toes?: readonly [V3, V3];
  /** How far its knees and elbows stand out to the sides. */
  readonly splay?: number;
  /** Five places along its tail, after its root. */
  readonly tail: readonly V3[];
}

export interface Cat {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from its paws to its shoulders. */
  readonly size: number;
  /** Which way it faces: 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** Its head against the rest of it: 1 as it is. */
  readonly brain?: number;
  /** The pose seen in a mirror: what was to its left is to its right. */
  readonly flip?: boolean;
  /** How high it is off the ground, in its own size. */
  readonly up?: number;
  readonly pose: Pose;
  /** Its ears turned back and out, 0 to 1. */
  readonly ears?: number;
  /** 0 with its eyes shut, 1 open. */
  readonly eyes?: number;
  /** 0 a slit, 1 round and dark. */
  readonly pupils?: number;
  readonly drawn?: number;
  readonly light?: number;
  /** How bright its inside is: 1 as it stands in the dark, more under a lamp. */
  readonly glow?: number;
  /** Only its shadow, in this color. */
  readonly shadow?: string;
  /** How wild its head looks, 0 to 1: tufts on its ears, a ruff on its cheeks, a blunt face. */
  readonly wild?: number;
}

// ---- How it stands.

const STAND: Pose = {
  spine: [
    [-0.67, 0, 0.87],
    [-0.5, 0, 0.8],
    [-0.16, 0, 0.77],
    [0.17, 0, 0.765],
    [0.43, 0, 0.81],
    [0.6, 0, 0.955],
    [0.7, 0, 1.08],
  ],
  head: [0.82, 0, 1.18],
  paws: [
    [0.44, 0.1, 0],
    [0.4, -0.1, 0],
    [-0.47, 0.11, 0],
    [-0.54, -0.11, 0],
  ],
  heel: [-0.15, 0, 0.23],
  tail: [
    [-0.85, 0, 0.84],
    [-1.02, 0, 0.66],
    [-1.2, 0, 0.52],
    [-1.42, 0, 0.55],
    [-1.56, 0, 0.74],
  ],
};

/** Sat up straight, its tail around its paws. */
const SIT: Pose = {
  spine: [
    [-0.5, 0, 0.13],
    [-0.34, 0, 0.24],
    [-0.16, 0, 0.46],
    [0.03, 0, 0.66],
    [0.14, 0, 0.84],
    [0.19, 0, 0.99],
    [0.22, 0, 1.1],
  ],
  head: [0.31, 0, 1.23],
  paws: [
    [0.3, 0.075, 0],
    [0.3, -0.075, 0],
    [0.12, 0.2, 0],
    [0.12, -0.2, 0],
  ],
  heel: [-0.27, 0.01, 0.03],
  splay: 0.2,
  tail: [
    [-0.62, 0.16, 0.06],
    [-0.5, 0.42, 0.05],
    [-0.15, 0.5, 0.05],
    [0.2, 0.42, 0.05],
    [0.42, 0.2, 0.06],
  ],
};

/** Down on its belly, its head up and its front paws before it. */
const LIE: Pose = {
  spine: [
    [-0.72, 0, 0.17],
    [-0.52, 0, 0.27],
    [-0.18, 0, 0.27],
    [0.14, 0, 0.27],
    [0.38, 0, 0.32],
    [0.52, 0, 0.47],
    [0.6, 0, 0.6],
  ],
  head: [0.71, 0, 0.71],
  paws: [
    [0.86, 0.11, 0],
    [0.8, -0.12, 0],
    [-0.18, 0.21, 0],
    [-0.18, -0.21, 0],
  ],
  heel: [-0.26, 0.01, 0.03],
  splay: 0.25,
  tail: [
    [-0.94, 0.06, 0.08],
    [-1.1, 0.22, 0.06],
    [-1.06, 0.44, 0.06],
    [-0.82, 0.56, 0.06],
    [-0.52, 0.52, 0.07],
  ],
};

/** Lying in a ring around what it keeps, which is to its right: its head comes home to its tail. */
const CURL: Pose = {
  spine: [
    [-0.68, -0.4, 0.19],
    [-0.71, -0.16, 0.23],
    [-0.55, 0.28, 0.235],
    [-0.12, 0.53, 0.235],
    [0.36, 0.46, 0.25],
    [0.6, 0.23, 0.31],
    [0.68, 0.05, 0.37],
  ],
  head: [0.7, -0.15, 0.42],
  yaw: -1.68,
  nod: 0.14,
  tip: 0.1,
  paws: [
    [0.76, -0.52, 0],
    [0.48, -0.46, 0],
    [-0.62, -0.5, 0],
    [-0.44, -0.36, 0],
  ],
  heel: [-0.2, 0.0, 0.03],
  toes: [
    [-0.35, -1, 0],
    [0.75, -0.75, 0],
  ],
  splay: 0.1,
  tail: [
    [-0.71, -0.64, 0.1],
    [-0.58, -0.86, 0.07],
    [-0.36, -0.99, 0.06],
    [-0.1, -1.02, 0.06],
    [0.13, -0.97, 0.06],
  ],
};

/** Low, all four paws under it, about to go. */
const CROUCH: Pose = {
  spine: [
    [-0.66, 0, 0.5],
    [-0.5, 0, 0.44],
    [-0.16, 0, 0.42],
    [0.14, 0, 0.38],
    [0.38, 0, 0.36],
    [0.55, 0, 0.45],
    [0.64, 0, 0.54],
  ],
  head: [0.75, 0, 0.62],
  nod: 0.25,
  paws: [
    [0.42, 0.11, 0],
    [0.36, -0.11, 0],
    [-0.36, 0.14, 0],
    [-0.42, -0.14, 0],
  ],
  heel: [-0.24, 0, 0.08],
  splay: 0.1,
  tail: [
    [-0.84, 0, 0.44],
    [-1.02, 0, 0.3],
    [-1.22, 0.03, 0.2],
    [-1.42, 0.05, 0.22],
    [-1.58, 0.05, 0.36],
  ],
};

/** Stretched out in the air, up and forward. */
const LEAP: Pose = {
  spine: [
    [-0.78, 0, 0.5],
    [-0.6, 0, 0.56],
    [-0.24, 0, 0.7],
    [0.12, 0, 0.84],
    [0.4, 0, 0.99],
    [0.57, 0, 1.13],
    [0.66, 0, 1.23],
  ],
  head: [0.78, 0, 1.33],
  nod: 0.1,
  paws: [
    [0.98, 0.1, 0.93],
    [0.88, -0.1, 0.82],
    [-1.04, 0.11, 0.02],
    [-1.12, -0.11, 0.1],
  ],
  heel: [0.03, 0, 0.27],
  tail: [
    [-0.96, 0, 0.5],
    [-1.18, 0, 0.42],
    [-1.4, 0, 0.42],
    [-1.6, 0, 0.52],
    [-1.76, 0, 0.7],
  ],
};

/** Coming down, front paws first. */
const LAND: Pose = {
  spine: [
    [-0.6, 0, 1.06],
    [-0.46, 0, 0.97],
    [-0.14, 0, 0.84],
    [0.15, 0, 0.7],
    [0.36, 0, 0.62],
    [0.52, 0, 0.7],
    [0.61, 0, 0.8],
  ],
  head: [0.73, 0, 0.87],
  nod: -0.3,
  paws: [
    [0.6, 0.1, 0.02],
    [0.52, -0.1, 0],
    [-0.42, 0.11, 0.42],
    [-0.5, -0.11, 0.36],
  ],
  heel: [-0.16, 0, 0.2],
  tail: [
    [-0.76, 0, 1.18],
    [-0.94, 0, 1.32],
    [-1.12, 0, 1.4],
    [-1.3, 0, 1.38],
    [-1.44, 0, 1.28],
  ],
};

export const POSES = { STAND, SIT, LIE, CURL, CROUCH, LEAP, LAND } as const;

/** One pose on its way to another. */
export function toward(a: Pose, b: Pose, t: number): Pose {
  const f = clamp(t);
  if (f === 0) return a;
  if (f === 1) return b;
  const list = (p: readonly V3[], q: readonly V3[]): V3[] =>
    p.map((v, i) => between(v, q[i] ?? v, f));
  return {
    spine: list(a.spine, b.spine),
    roll: mix(a.roll ?? 0, b.roll ?? 0, f),
    head: between(a.head, b.head, f),
    yaw: mix(a.yaw ?? 0, b.yaw ?? 0, f),
    nod: mix(a.nod ?? 0, b.nod ?? 0, f),
    tip: mix(a.tip ?? 0, b.tip ?? 0, f),
    paws: list(a.paws, b.paws),
    heel: between(a.heel, b.heel, f),
    splay: mix(a.splay ?? 0, b.splay ?? 0, f),
    tail: list(a.tail, b.tail),
  };
}

/** How far it comes in one round of its feet, in its own size: at a walk, and at a trot. */
export const STRIDE = { walk: 1.0, trot: 1.5 } as const;

/**
 * On its way: `round` counts the rounds of its feet, `trot` is 0 at a walk and 1 at a trot, `much`
 * how far it is in its stride (0 stands still).
 */
export function walking(round: number, trot = 0, much = 1, proud = 0): Pose {
  const ground = mix(0.64, 0.5, trot);
  const reach = (mix(STRIDE.walk, STRIDE.trot, trot) * ground) / 2;
  const late = [mix(0.25, 0, trot), mix(0.75, 0.5, trot), mix(0, 0.5, trot), mix(0.5, 1, trot)];
  const paws = STAND.paws.map((_, i): V3 => {
    const f = (((round + (late[i] ?? 0)) % 1) + 1) % 1;
    const [x0, side] = [i < 2 ? 0.43 : -0.5, i % 2 === 0 ? 1 : -1];
    const rest: V3 = STAND.paws[i] ?? [0, 0, 0];
    const down = f < ground;
    const u = down ? f / ground : (f - ground) / (1 - ground);
    const x = down ? mix(reach, -reach, u) : mix(-reach, reach, smooth(u));
    const lift = down ? 0 : Math.sin(Math.PI * u) ** 1.2 * mix(0.13, 0.24, trot);
    return between(rest, [x0 + x, side * mix(0.085, 0.07, trot), lift], much);
  });
  const beat = Math.sin(round * Math.PI * 4);
  const swing = Math.sin(round * Math.PI * 2);
  const rise = (k: number): number => 0.016 * much * Math.sin(round * Math.PI * 4 + k);
  const spine = STAND.spine.map(([x, y, z], i): V3 => [
    x,
    y + 0.02 * much * swing * Math.cos(i * 0.9),
    z + rise(i * 0.5) - 0.02 * much,
  ]);
  const up: readonly V3[] = [
    [-0.75, 0.01 * swing, 1.02],
    [-0.8, 0.03 * swing, 1.26],
    [-0.8, 0.06 * swing, 1.5],
    [-0.83, 0.09 * swing, 1.7],
    [-0.96, 0.1 * swing, 1.82],
  ];
  return {
    ...STAND,
    spine,
    head: [STAND.head[0] + 0.012 * beat * much, 0, STAND.head[2] - 0.02 * much + rise(3)],
    paws,
    tail: STAND.tail.map((v, i) =>
      between(
        [v[0], v[1] + 0.05 * (i + 1) * 0.5 * swing * much, v[2] + 0.02 * beat * much],
        up[i] ?? v,
        proud,
      ),
    ),
  };
}

/** Where a place of its body is in the picture: `s` along its back, `out` to its left, `over` up. */
export function onCat(room: Room, cat: Cat, s: number, out = 0, over = 0): V2 {
  const pose = cat.flip === true ? mirrored(cat.pose) : cat.pose;
  const [x, y, z] = add(along(pose.spine, s), [0, out, over]);
  const [c, n] = [Math.cos(cat.turn), Math.sin(cat.turn)];
  const [px, py] = room.cast(
    cat.x + (x * c + y * n) * cat.size,
    cat.y + (x * n - y * c) * cat.size,
    (z + (cat.up ?? 0)) * cat.size,
  );
  return [px, py];
}

function mirrored(pose: Pose): Pose {
  const over = (list: readonly V3[]): V3[] => list.map(([x, y, z]): V3 => [x, -y, z]);
  const [a, b, c, d] = over(pose.paws) as [V3, V3, V3, V3];
  return {
    ...pose,
    spine: over(pose.spine),
    roll: -(pose.roll ?? 0),
    head: [pose.head[0], -pose.head[1], pose.head[2]],
    yaw: -(pose.yaw ?? 0),
    tip: -(pose.tip ?? 0),
    paws: [b, a, d, c],
    ...(pose.toes === undefined ? {} : { toes: over(pose.toes) as [V3, V3] }),
    heel: [pose.heel[0], -pose.heel[1], pose.heel[2]],
    tail: over(pose.tail),
  };
}

// ---- What lies around the bones.

/** Half its height and half its width at each place of its back. */
const TRUNK: readonly (readonly [high: number, wide: number])[] = [
  [0.1, 0.09],
  [0.195, 0.165],
  [0.182, 0.168],
  [0.202, 0.176],
  [0.21, 0.158],
  [0.162, 0.13],
  [0.135, 0.125],
];
/** Its tail's thickness, from root to tip. */
const TAIL = [0.075, 0.062, 0.058, 0.057, 0.055, 0.042] as const;

/** Its head is a little larger than life: so are its eyes. */
const LARGE = 1.16;

/** Colors: a tabby in lamplight. */
const INK = {
  high: [255, 242, 216],
  mid: [255, 190, 108],
  low: [222, 112, 46],
  stripe: [236, 128, 58],
  nose: [255, 128, 112],
  eye: [220, 246, 118],
  whisker: [255, 244, 226],
} as const satisfies Record<string, Ink>;

interface Piece {
  readonly at: V2;
  /** A ball stretched along these. */
  readonly axes?: readonly V2[];
  /** Or one end of a stroke, and its other end. */
  readonly r?: number;
  readonly to?: V2;
  readonly end?: number;
}

export function drawCat(g: Pen, room: Room, cat: Cat): void {
  const { size, turn, up = 0, ears = 0, eyes = 1, pupils = 0.45 } = cat;
  const { drawn = 1, light = 1, glow = 1, shadow } = cat;
  const HEAD = LARGE * (cat.brain ?? 1);
  if (drawn <= 0 || light <= 0) return;
  const pose = cat.flip === true ? mirrored(cat.pose) : cat.pose;
  const [tc, tn] = [Math.cos(turn), Math.sin(turn)];
  const put = ([x, y, z]: V3): V3 => [
    cat.x + (x * tc + y * tn) * size,
    cat.y + (x * tn - y * tc) * size,
    (z + up) * size,
  ];
  const cast = (p: V3): readonly [number, number, number] => room.cast(...put(p));
  const spot = (p: V3): V2 => {
    const [x, y] = cast(p);
    return [x, y];
  };
  /** The way to the eye from a place of it, in its own space. */
  const toEye = (p: V3): V3 => {
    const [x, y, z] = put(p);
    const [ex, ey, ez] = [room.eye[0] - x, room.eye[1] - y, room.eye[2] - z];
    return unit([ex * tc + ey * tn, ex * tn - ey * tc, ez]);
  };
  const [cx, cy, deep] = cast([0, 0, 0.5]);
  if (deep < 1) return;
  /** Picture pixels for its own size, at its middle. */
  const tall = Math.max(
    ...(
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as const
    ).map((v) => {
      const [x, y] = cast([v[0] * 0.1, v[1] * 0.1, 0.5 + v[2] * 0.1]);
      return Math.hypot(x - cx, y - cy) * 10;
    }),
  );
  /** Picture pixels for its own size at a place of it: near paws are larger than a far tail. */
  const scaleAt = (p: V3): number => (tall * deep) / Math.max(1, cast(p)[2]);
  const fat = Math.min(8.5, Math.max(1.5, tall * 0.0165));

  // ---- The bones, and their round pieces in the picture.
  const { spine, paws, heel, tail, splay = 0, roll = 0 } = pose;
  const axesAt = (s: number): { at: V3; on: V3; side: V3; over: V3 } => {
    const [a, b] = [along(spine, Math.max(0, s - 0.2)), along(spine, Math.min(6, s + 0.2))];
    const on = unit(add(b, a, -1));
    const level = unit(cross([-0.05, 0, 1], on));
    const stand = cross(on, level);
    const [c, n] = [Math.cos(roll), Math.sin(roll)];
    return {
      at: along(spine, s),
      on,
      side: add(times(level, c), stand, n),
      over: add(times(stand, c), level, -n),
    };
  };
  const girth = (s: number): readonly [number, number] => {
    const i = Math.min(5, Math.max(0, Math.floor(s)));
    const of = (k: 0 | 1): number => {
      const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(
        (at) => TRUNK[Math.min(6, Math.max(0, at))]?.[k] ?? 0,
      ) as [number, number, number, number];
      return curve(a, b, c, d, s - i);
    };
    return [of(0), of(1)];
  };
  /** A vector at a place, as it falls on the picture. */
  const fall = (p: V3, v: V3): V2 => {
    const [ax, ay] = cast(p);
    const k = 0.02 / (Math.hypot(...v) || 1);
    const [bx, by] = cast(add(p, v, k));
    return [(bx - ax) / k, (by - ay) / k];
  };
  const stretched = (at: V3, ...axes: V3[]): Piece => ({
    at: spot(at),
    axes: axes.map((v) => fall(at, v)),
  });
  const between_ = (a: V3, ra: number, b: V3, rb: number): Piece => ({
    at: spot(a),
    r: ra * scaleAt(a),
    to: spot(b),
    end: rb * scaleAt(b),
  });
  /** A soft limb through places, each with its thickness. */
  const limb = (places: readonly V3[], thick: readonly number[], fine = 4): Piece[] => {
    const n = (places.length - 1) * fine;
    const at = (k: number): { p: V3; r: number } => {
      const s = k / fine;
      const i = Math.min(places.length - 2, Math.floor(s));
      return {
        p: along(places, s),
        r: mix(thick[i] ?? 0, thick[i + 1] ?? 0, smooth(s - i) * 0.5 + (s - i) * 0.5),
      };
    };
    return Array.from({ length: n }, (_, k) => {
      const [a, b] = [at(k), at(k + 1)];
      return between_(a.p, a.r, b.p, b.r);
    });
  };

  const trunk: Piece[] = [];
  const RINGS = 84;
  for (let k = 0; k <= RINGS; k++) {
    const s = (k / RINGS) * 6;
    const { at, on, side, over } = axesAt(s);
    const [high, wide] = girth(s);
    trunk.push(
      stretched(
        at,
        times(side, wide),
        times(over, high),
        times(on, 0.05 + 0.08 * smooth(Math.min(s, 6 - s) / 1.2)),
      ),
    );
  }

  /** The joint between two bones, bent to `way`. */
  const knee = (a: V3, b: V3, one: number, two: number, way: V3): V3 => {
    const line = add(b, a, -1);
    const far = Math.max(1e-4, Math.hypot(...line));
    const f = Math.min(far, one + two - 0.004);
    const s = (one * one - two * two + f * f) / (2 * f);
    const out = Math.sqrt(Math.max(0, one * one - s * s));
    const n = times(line, 1 / far);
    const square = unit(add(way, n, -dot(way, n)));
    const [x, y, z] = add(add(a, n, (s * far) / f), square, out);
    // Lying down it rests on the ground.
    return [x, y, Math.max(z, 0.075)];
  };
  interface Leg {
    readonly pieces: Piece[];
    readonly line: readonly V3[];
    readonly thick: readonly number[];
    readonly paw: V3;
    readonly on: V3;
    readonly side: V3;
    /** How far it stands before the body, towards us. */
    readonly near: number;
    /** Where it comes out of the body, and how far around there it draws no line of its own. */
    readonly root: V3;
    readonly bare: number;
  }
  const legs = paws.map((paw, i): Leg => {
    const left = i % 2 === 0 ? 1 : -1;
    const front = i < 2;
    const station = front ? 4 : 1;
    const { at, on, side, over } = axesAt(station);
    const flat = unit(pose.toes?.[front ? 0 : 1] ?? [on[0], on[1], 0]);
    const beside = cross([0, 0, 1], flat);
    const toe: V3 = [paw[0], paw[1], paw[2] + 0.045];
    let line: V3[];
    let thick: number[];
    if (front) {
      const shoulder = add(add(at, side, left * 0.085), over, -0.07);
      const wrist = add(add(toe, flat, -0.045), [0, 0, 1], 0.05);
      const elbow = knee(
        shoulder,
        wrist,
        0.3,
        0.36,
        add(add(times(on, -1), over, -0.2), side, left * splay),
      );
      line = [shoulder, elbow, wrist, toe];
      thick = [0.12, 0.072, 0.047, 0.05];
    } else {
      const hip = add(add(at, side, left * 0.075), over, -0.035);
      const hock: V3 = add(toe, add(times(flat, heel[0] - 0.0), [0, 0, 1], heel[2]));
      const bent = knee(hip, hock, 0.35, 0.36, add(add(on, over, 0.1), side, left * splay));
      line = [hip, bent, hock, toe];
      thick = [0.15, 0.1, 0.042, 0.045];
    }
    const [root = at, joint = at, ankle = at] = line;
    // A limb is flesh around straight bones: its curve is only as soft as its joints are.
    const pieces = [
      ...limb([root, joint], thick.slice(0, 2), 1),
      ...limb([joint, ankle], thick.slice(1, 3), 1),
      ...limb([ankle, toe], thick.slice(2, 4), 1),
      stretched(add(toe, flat, 0.035), times(flat, 0.092), times(beside, 0.062), [0, 0, 0.047]),
    ];
    if (!front) {
      // The round of its thigh.
      const mid = between(root, joint, 0.42);
      pieces.push(stretched(mid, times(on, 0.165), times(over, 0.175), times(side, 0.1)));
    }
    const half = between(root, joint, 0.9);
    const heart = along(spine, 2.5);
    return {
      pieces,
      line,
      thick,
      paw: toe,
      on: flat,
      side: beside,
      near: (cast([heart[0], heart[1], half[2]])[2] - cast(half)[2]) / size,
      root,
      bare: front ? 0.16 : 0.13,
    };
  });

  const { at: rump, on: ahead } = axesAt(0);
  const tailLine = [add(rump, ahead, 0.06), rump, ...tail];
  const tailPieces = limb(tailLine.slice(1), TAIL, 7);

  // The head: a skull, cheeks, the bridge of the nose, a muzzle, a chin, and two ears.
  const yaw = pose.yaw ?? 0;
  const nod = pose.nod ?? 0;
  const tip = pose.tip ?? 0;
  const [yc, yn, nc, nn] = [Math.cos(yaw), Math.sin(yaw), Math.cos(nod), Math.sin(nod)];
  const fwd: V3 = [yc * nc, yn * nc, nn];
  const lft0: V3 = [-yn, yc, 0];
  const top0 = cross(fwd, lft0);
  const lft = add(times(lft0, Math.cos(tip)), top0, Math.sin(tip));
  const top = add(times(top0, Math.cos(tip)), lft0, -Math.sin(tip));
  /** From the head's own space to the cat's. */
  const face = ([x, y, z]: V3): V3 =>
    add(add(add(pose.head, fwd, x * HEAD), lft, y * HEAD), top, z * HEAD);
  const lump = (at: V3, [rx, ry, rz]: V3): Piece =>
    stretched(face(at), times(fwd, rx * HEAD), times(lft, ry * HEAD), times(top, rz * HEAD));
  const wild = clamp(cat.wild ?? 0);
  // A cat's face is flat: the muzzle stands out little.
  const blunt = 0.022 + 0.026 * wild;
  const ruff = 1 + 0.1 * wild;
  const skull = [
    lump([-0.04, 0, 0.012], [0.172, 0.18, 0.162]),
    lump([0.025, 0.084, -0.045], [0.12 * ruff, 0.118 * ruff, 0.106 * ruff]),
    lump([0.025, -0.084, -0.045], [0.12 * ruff, 0.118 * ruff, 0.106 * ruff]),
    lump([0.112 - blunt, 0, -0.016], [0.1, 0.066, 0.07]),
    lump([0.186 - blunt, 0.032, -0.064], [0.062, 0.053, 0.044]),
    lump([0.186 - blunt, -0.032, -0.064], [0.062, 0.053, 0.044]),
    lump([0.152 - blunt, 0, -0.1], [0.06, 0.044, 0.04]),
    ...(wild > 0
      ? [1, -1].flatMap((left) =>
          [
            [0.2, 0.0, 0.07],
            [0.215, -0.06, 0.11],
            [0.2, -0.115, 0.1],
          ].map(([y = 0, z = 0, far = 0]) =>
            between_(
              face([-0.05, left * y * 0.8, z]),
              0.06 * HEAD * wild,
              face([-0.12, left * (y + far * 0.9 * wild), z - far * 0.55 * wild]),
              0.003,
            ),
          ),
        )
      : []),
  ];
  /** An ear's places: at its foot (inside, front, outside, back) and its tip. */
  const earOf = (left: number): { foot: V3; tip: V3; inner: V3; outer: V3; front: V3 } => {
    const back = ears;
    return {
      foot: [-0.035, left * 0.105, 0.105],
      tip: [
        mix(-0.02, -0.12, back),
        left * (mix(0.168, 0.25, back) + 0.02 * wild),
        // A bobcat's are short and broad: what makes them long is the tuft.
        mix(0.335, 0.27, back) - 0.115 * wild,
      ],
      inner: [0.015, left * 0.052, 0.14],
      outer: [0.0, left * 0.168, 0.085],
      front: [0.035, left * 0.115, 0.12],
    };
  };
  const earPieces = [1, -1].map((left) => {
    const { foot, tip: point } = earOf(left);
    const out: Piece[] = [];
    // Thick at the foot and pointed: wide from the front, narrower from the side.
    const STEPS = 20;
    const bowed = (u: number): V3 => {
      const at = between(foot, point, u);
      return face([at[0], at[1] + 0.018 * Math.sin(Math.PI * u) * left, at[2]]);
    };
    out.push(between_(bowed(0.72), 0.026 * HEAD, bowed(1), 0.004));
    for (let k = 0; k < STEPS * 0.8; k++) {
      const u = k / STEPS;
      const w = (1 - u) ** 0.86;
      out.push(
        stretched(
          bowed(u),
          times(lft, 0.096 * (1 + 0.35 * wild) * w + 0.003),
          times(fwd, 0.07 * w + 0.003),
          times(top, 0.028 * w + 0.003),
        ),
      );
    }
    if (wild > 0) {
      const p = face(point);
      out.push(
        between_(
          p,
          0.014,
          face([point[0] - 0.03, point[1] + left * 0.012, point[2] + 0.06 * wild]),
          0.002,
        ),
      );
    }
    return out;
  });

  // ---- The grid they are worked out on.
  const all = [trunk, skull, tailPieces, ...earPieces, ...legs.map(({ pieces }) => pieces)].flat();
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { at, axes, r = 0, to, end = 0 } of all) {
    const wide = axes === undefined ? r : Math.hypot(...axes.map(([x]) => x));
    const high = axes === undefined ? r : Math.hypot(...axes.map(([, y]) => y));
    x0 = Math.min(x0, at[0] - wide, (to?.[0] ?? Infinity) - end);
    y0 = Math.min(y0, at[1] - high, (to?.[1] ?? Infinity) - end);
    x1 = Math.max(x1, at[0] + wide, (to?.[0] ?? -Infinity) + end);
    y1 = Math.max(y1, at[1] + high, (to?.[1] ?? -Infinity) + end);
  }
  const canvas = g.canvas;
  if (x1 < -40 || y1 < -40 || x0 > canvas.width + 40 || y0 > canvas.height + 40) return;
  // What is far outside the picture is not worked out.
  const pad = fat * 6;
  [x0, y0] = [Math.max(x0, -pad), Math.max(y0, -pad)];
  [x1, y1] = [Math.min(x1, canvas.width + pad), Math.min(y1, canvas.height + pad)];
  const cell = Math.min(4, Math.max(1, tall / 95));
  const grid: Grid = gridOver([x0, y0, x1, y1], cell, Math.max(6, tall * 0.07));
  const field = (pieces: readonly Piece[]): Field => {
    const out = empty(grid);
    for (const { at, axes, r, to, end } of pieces) {
      if (axes !== undefined) ball(grid, out, at, axes);
      else if (to !== undefined) taper(grid, out, at, r ?? 0, to, end ?? 0);
    }
    return close(grid, out);
  };
  const step = cell * 1.25;
  const lines = (one: Field, passes = 3): V2[][] =>
    rings(grid, one).map((loop) => calm(loop, step, passes));

  const trunkField = field(trunk);
  const skullField = [0, 1].reduce(
    (sum, i) => join(sum, field(earPieces[i] ?? []), tall * 0.012),
    // The lumps of the face are one skin.
    skull
      .slice(1)
      .reduce((sum, one) => join(sum, field([one]), tall * 0.028), field(skull.slice(0, 1))),
  );
  const tailField = field(tailPieces);
  const legFields = legs.map((leg) => {
    // Each bone's flesh grows into the next one's.
    const parts = leg.pieces.map((piece) => field([piece]));
    return parts.reduce((sum, one) => join(sum, one, tall * 0.045));
  });

  if (shadow !== undefined) {
    let whole = join(trunkField, skullField, tall * 0.05);
    whole = join(whole, tailField, tall * 0.04);
    for (const one of legFields) whole = join(whole, one, tall * 0.05);
    g.fillStyle = shadow;
    fill(g, lines(whole));
    return;
  }

  // ---- What stands before what.
  const { on: nape } = axesAt(6);
  const headAway = dot(nape, toEye(pose.head)) < -0.72;
  const tailAway = dot(ahead, toEye(rump)) > 0.6;
  const farLegs = [0, 1, 2, 3].filter((i) => (legs[i]?.near ?? 0) <= 0.0);
  const nearLegs = [0, 1, 2, 3]
    .filter((i) => (legs[i]?.near ?? 0) > 0.0)
    .sort((a, b) => (legs[a]?.near ?? 0) - (legs[b]?.near ?? 0));

  const [top_, low_] = [y0, y1];
  const inkOf = (much: number): CanvasGradient => {
    const ink = g.createLinearGradient(0, top_ + (low_ - top_) * 0.02, 0, low_);
    ink.addColorStop(0, rgb(INK.high, light * much));
    ink.addColorStop(0.38, rgb(INK.mid, light * much));
    ink.addColorStop(1, rgb(INK.low, light * much));
    return ink;
  };
  const seen = smooth((drawn - 0.3) / 0.6);
  const share = (from: number, long = 0.3): number => clamp((drawn - from) / long);
  const warm = (much: number): CanvasGradient => {
    const lit = g.createLinearGradient(0, top_, 0, low_);
    lit.addColorStop(0, rgb([214, 108, 40], 0.34 * much * light * seen));
    lit.addColorStop(0.45, rgb([176, 70, 26], 0.22 * much * light * seen));
    lit.addColorStop(1, rgb([140, 46, 20], 0.08 * much * light * seen));
    return lit;
  };
  /** The dark of a part, with the light it holds. */
  const inside = (loops: readonly V2[][], much = 1): void => {
    g.fillStyle = `rgb(7 4 4 / ${seen.toFixed(3)})`;
    fill(g, loops);
    g.fillStyle = warm(much * glow);
    fill(g, loops);
  };
  /** A line around it, that runs once around as it is drawn. */
  const around = (loops: readonly V2[][], width: number, wide?: (p: V2) => number): void => {
    for (const loop of loops) {
      const to = clamp(drawn * 1.3) * loop.length;
      lay(
        g,
        loop,
        (i) => {
          const p = loop[i] ?? [0, 0];
          return width * smooth((to - i) / 6 + (drawn >= 1 ? 1 : 0)) * (wide?.(p) ?? 1);
        },
        true,
      );
    }
  };

  const dim = inkOf(0.62);
  const bright = inkOf(1);
  /** No line where a part comes out of the body. */
  const bare = (root: V3, r: number, soft_ = 0.12): ((p: V2) => number) => {
    const [x, y] = spot(root);
    const s = scaleAt(root);
    return ([px, py]) => smooth((Math.hypot(px - x, py - y) / s - r) / soft_);
  };
  /** A line only where it lies on `body`, thinning out towards the body's own edge. */
  const upon =
    (body: Field, thin = 0.05) =>
    ([x, y]: V2): number =>
      smooth((-depthAt(grid, body, x, y) - fat * 0.6) / (tall * thin));

  for (const i of farLegs) {
    const one = legFields[i];
    if (one === undefined) continue;
    const loops = lines(one);
    inside(loops, 0.4);
    g.fillStyle = dim;
    around(loops, fat * 0.85);
  }
  const headLoops = lines(skullField);
  if (tailAway) {
    const loops = lines(tailField);
    inside(loops, 0.8);
    g.fillStyle = dim;
    around(loops, fat * 0.9);
  }
  if (headAway) {
    inside(headLoops);
    g.fillStyle = bright;
    around(headLoops, fat);
  }

  // The body, with the legs on our side, the tail and the head grown into it.
  let body = trunkField;
  if (!headAway) body = join(body, skullField, tall * 0.055);
  if (!tailAway) body = join(body, tailField, tall * 0.05);
  // Each leg grows out of the body, never into the leg beside it.
  const whole = nearLegs.reduce(
    (sum, i) => join(sum, join(body, legFields[i] ?? body, tall * 0.06), 0),
    body,
  );
  const loops = lines(whole);
  inside(loops);
  g.fillStyle = bright;
  around(loops, fat);

  /** Whether something of it stands before a place on its trunk. */
  const covered = ([x, y]: V2): boolean =>
    (!headAway && depthAt(grid, skullField, x, y) < 0) ||
    (!tailAway && dot(ahead, toEye(rump)) < -0.2 && depthAt(grid, tailField, x, y) < 0) ||
    nearLegs.some((i) => depthAt(grid, legFields[i] ?? trunkField, x, y) < 0);

  // The stripes of a tabby, on its back and its sides.
  const stripeInk = (much: number): string => rgb(INK.stripe, 0.78 * much * light);
  if (tall > 46) {
    for (const [s, from, to, lean, wide] of [
      [1.15, 0.24, 1.05, 0.12, 1],
      [1.62, 0.2, 1.5, 0.1, 1.05],
      [2.1, 0.22, 1.75, 0.04, 1.1],
      [2.58, 0.2, 1.5, -0.04, 1.05],
      [3.06, 0.22, 1.8, -0.1, 1.1],
      [3.54, 0.2, 1.45, -0.16, 1],
      [5.0, 0.35, 1.7, -0.1, 0.8],
    ] as const) {
      const sides = [1, -1].map((left) => {
        const places: V2[] = [];
        let shown = 0;
        const N = 14;
        for (let k = 0; k <= N; k++) {
          const a = mix(from, to, k / N);
          const { at, side, over } = axesAt(
            clamp((s + lean * Math.sin((a - from) * 1.6) * 1.4) / 6) * 6,
          );
          const [high, w] = girth(s);
          const n = unit(add(times(over, Math.cos(a) / high), side, (left * Math.sin(a)) / w));
          const p = add(
            add(at, over, Math.cos(a) * high * 0.99),
            side,
            left * Math.sin(a) * w * 0.99,
          );
          const q = spot(p);
          places.push(q);
          if (dot(n, toEye(p)) > 0.36 && !covered(q)) shown = k;
          else if (shown > 0 || k < 4) {
            if (shown > 0) {
              places.pop();
              break;
            }
            places.length = 0;
          }
        }
        return places;
      });
      // Seen from above both sides show: the side turned away then only has the rest of it.
      const most = Math.max(...sides.map((places) => places.length));
      for (const places of sides) {
        if (places.length <= 3 || places.length < most * 0.72) continue;
        g.fillStyle = stripeInk(seen);
        const line = soft(places, false, 3);
        lay(g, line, stroke(line.length, fat * 0.95 * wide, 0.3, 0.75, share(0.5)));
      }
    }
  }
  /** Bands across a limb or the tail, from `from` to `to` of its line. */
  const bands = (
    line: readonly V3[],
    thick: readonly number[],
    spots: readonly number[],
    hidden: (p: V2) => boolean,
    much = 1,
  ): void => {
    for (const s of spots) {
      const p = along(line, s);
      const q = along(line, s + 0.05);
      const [a, b] = [spot(p), spot(q)];
      const i = Math.min(thick.length - 2, Math.floor(s));
      const r = mix(thick[i] ?? 0, thick[i + 1] ?? 0, s - i) * scaleAt(p);
      const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [ux, uy] = [(b[0] - a[0]) / far, (b[1] - a[1]) / far];
      const places = [-0.92, -0.5, 0, 0.45].map((k): V2 => {
        const bulge = r * 0.42 * (1 - k * k);
        return [a[0] - uy * r * k + ux * bulge, a[1] + ux * r * k + uy * bulge];
      });
      if (places.some(hidden)) continue;
      g.fillStyle = stripeInk(seen * much);
      const drawn_ = soft(places, false, 4);
      lay(g, drawn_, stroke(drawn_.length, fat * 0.8, 0.15, 0.8, share(0.6)));
    }
  };
  const before =
    (one: Field | undefined) =>
    ([x, y]: V2): boolean =>
      one !== undefined && depthAt(grid, one, x, y) < 0;

  // The lines of the legs that stand before the body.
  for (const i of nearLegs) {
    const [leg, one] = [legs[i], legFields[i]];
    if (leg === undefined || one === undefined) continue;
    const others = nearLegs.slice(0, nearLegs.indexOf(i)).map(
      (k) =>
        ([x, y]: V2): number =>
          smooth(0.2 - depthAt(grid, legFields[k] ?? body, x, y) / fat),
    );
    const legLoops = lines(one);
    const from = bare(leg.root, leg.bare);
    const onBody = upon(body);
    const on = (p: V2): number => Math.max(onBody(p), ...others.map((one_) => one_(p)));
    const over = nearLegs.slice(nearLegs.indexOf(i) + 1).map((k) => before(legFields[k]));
    if (!headAway) over.push(before(skullField));
    const free = (p: V2): number => (over.some((one_) => one_(p)) ? 0 : 1);
    g.fillStyle = bright;
    around(legLoops, fat * 0.92, (p) => from(p) * on(p) * free(p));
    if (tall > 90) {
      const hidden = (p: V2): boolean => over.some((one_) => one_(p));
      bands(leg.line, leg.thick, i < 2 ? [1.25, 1.6] : [0.95, 1.35], hidden, 0.9);
    }
  }
  // Its toes: two short strokes on each paw that is large enough.
  if (tall > 120) {
    for (const i of [...nearLegs]) {
      const leg = legs[i];
      if (leg === undefined) continue;
      if (dot(leg.on, toEye(leg.paw)) < -0.3) continue;
      const hide = nearLegs.slice(nearLegs.indexOf(i) + 1).map((k) => before(legFields[k]));
      for (const k of [-0.36, 0.36]) {
        const places = [0.128, 0.115, 0.085].map((x, n) =>
          spot(
            add(
              add(add(leg.paw, leg.on, x - 0.0), leg.side, k * 0.062),
              [0, 0, 1],
              [-0.012, 0.012, 0.03][n] ?? 0,
            ),
          ),
        );
        if (places.some((p) => hide.some((one) => one(p)))) continue;
        g.fillStyle = rgb(INK.mid, 0.85 * light * seen);
        lay(g, soft(places), stroke(13, fat * 0.6, 0.2, 0.7, share(0.7)));
      }
    }
  }
  // The tail, where it lies before the body.
  if (!tailAway) {
    const rest = nearLegs.reduce(
      (sum, i) => join(sum, legFields[i] ?? sum, 0),
      headAway ? trunkField : join(trunkField, skullField, 0),
    );
    const before_ = dot(ahead, toEye(rump)) < -0.25 || cast(along(tailLine, 3))[2] < cast(rump)[2];
    if (before_) {
      const from = bare(rump, 0.14);
      const on = upon(rest);
      const tailLoops = lines(tailField);
      g.fillStyle = bright;
      around(tailLoops, fat * 0.92, (p) => from(p) * on(p));
    }
  }
  if (tall > 60) {
    const hidden = (p: V2): boolean =>
      tailAway ? before(whole)(p) : nearLegs.some((i) => before(legFields[i])(p));
    bands(tailLine.slice(1), TAIL, [1.2, 1.9, 2.6, 3.25, 3.85, 4.35], hidden);
  }
  if (headAway) return;

  // ---- The head, before its neck.
  const rest = nearLegs.reduce((sum, i) => join(sum, legFields[i] ?? sum, 0), trunkField);
  // The fur of the neck does not run into the face.
  g.save();
  g.beginPath();
  for (const loop of headLoops) {
    loop.forEach(([x, y], i) => {
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  }
  g.clip();
  inside(headLoops);
  g.restore();
  const neck = along(spine, 5.6);
  // Seen from before, the whole line of the head stands on the chest.
  const front = smooth((dot(unit([nape[0], nape[1], 0]), toEye(neck)) - 0.3) / 0.4);
  const jaw = bare(neck, 0.15 * (1 - front), 0.13);
  const on = upon(rest);
  g.fillStyle = bright;
  around(headLoops, fat, (p) => jaw(p) * on(p));

  const facing = dot(fwd, toEye(pose.head));
  /** Whether a place of the face is to be seen: its skin looks our way. */
  const faces = (at: V3, n: V3): number =>
    dot(unit(add(add(times(fwd, n[0]), lft, n[1]), top, n[2])), toEye(face(at)));

  // Nothing of the face is drawn beside the head.
  g.save();
  g.beginPath();
  for (const loop of headLoops) {
    loop.forEach(([x, y], i) => {
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  }
  g.clip();
  // The inside of its ears.
  for (const left of [1, -1]) {
    const { foot, tip: point, inner, outer } = earOf(left);
    const shown = smooth(
      (faces(foot, [0.9 - ears * 1.1, left * (0.25 + ears * 0.7), 0.25]) - 0.08) / 0.3,
    );
    if (shown <= 0) continue;
    const at = (p: V3, k: number): V2 =>
      spot(face(between(p, [foot[0] + 0.045, foot[1], foot[2] + 0.03], k)));
    const apex = spot(face(between(point, foot, 0.2)));
    const shape = soft([at(inner, 0.28), apex, at(outer, 0.3)], false, 6);
    const base = between(inner, outer, 0.5);
    const rosy = g.createLinearGradient(...apex, ...at(base, 0.1));
    rosy.addColorStop(0, rgb(INK.nose, 0.3 * shown * light * seen));
    rosy.addColorStop(0.55, rgb(INK.nose, 0.13 * shown * light * seen));
    rosy.addColorStop(1, rgb(INK.nose, 0));
    g.fillStyle = rosy;
    fill(g, [shape]);
    // The fur that grows across it from its inner edge.
    if (tall > 220) {
      g.fillStyle = rgb(INK.mid, 0.75 * shown * light * seen);
      for (const [k, far] of [
        [0.12, 0.5],
        [0.3, 0.42],
        [0.46, 0.34],
      ] as const) {
        const [a, b] = [between(inner, point, k), between(outer, point, k + 0.3)];
        const hair = soft(
          [at(a, 0.2), at(between(a, b, far * 0.6), 0.16), at(between(a, b, far), 0.05)],
          false,
          5,
        );
        lay(g, hair, stroke(hair.length, fat * 0.5, 0.15, 0.8, share(0.7)));
      }
    }
    g.fillStyle = rgb(INK.low, 0.8 * shown * light);
    if (tall > 70) lay(g, shape, stroke(shape.length, fat * 0.62, 0.3, 0.3, share(0.6)));
  }

  // The marks on its brow: three strokes, as every tabby has.
  if (tall > 70) {
    for (const [y, z0, z1, out] of [
      [0.0, 0.085, 0.155, 0],
      [0.042, 0.082, 0.15, 0.012],
      [-0.042, 0.082, 0.15, -0.012],
    ] as const) {
      const places = [0, 0.5, 1].map((k): V3 => {
        const z = mix(z0, z1, k);
        const yy = y + out * k;
        // On the skull's own round.
        const x =
          -0.015 +
          0.187 * Math.sqrt(Math.max(0, 1 - (yy / 0.182) ** 2 - ((z - 0.015) / 0.167) ** 2));
        return [x, yy, z];
      });
      if (faces(places[1] ?? [0, 0, 0], [0.7, y * 4, 0.7]) < 0.12) continue;
      const line = soft(
        places.map((p) => spot(face(p))),
        false,
        4,
      );
      g.fillStyle = stripeInk(seen);
      lay(g, line, stroke(line.length, fat * 0.85, 0.35, 0.6, share(0.65)));
    }
    for (const left of [1, -1]) {
      // And two on each cheek.
      for (const [z, long] of [
        [-0.012, 0.075],
        [-0.055, 0.06],
      ] as const) {
        if (faces([0.02, left * 0.18, z], [0.25, left, 0]) < 0.1) continue;
        const places = [0, 0.5, 1].map((k): V2 =>
          spot(
            face([0.085 - long * 1.35 * k, left * (0.158 + 0.03 * Math.sin(k * 2)), z + 0.014 * k]),
          ),
        );
        const line = soft(places, false, 4);
        g.fillStyle = stripeInk(seen * 0.9);
        lay(g, line, stroke(line.length, fat * 0.7, 0.4, 0.6, share(0.7)));
      }
    }
  }

  // Its eyes.
  for (const left of [1, -1]) {
    const at: V3 = [0.142, left * 0.083, 0.02];
    const n: V3 = [0.92, left * 0.36, 0.14];
    const open = smooth((faces(at, n) - 0.02) / 0.2) * share(0.35, 0.2);
    // In its own skin: across, and up.
    const across = unit([-n[1], n[0], 0]);
    const rise = unit(cross(n, across));
    const upward = rise[2] < 0 ? times(rise, -1) : rise;
    const lid = mix(0.06, 1, clamp(eyes));
    const p = (u: number, v: number): V2 =>
      spot(face(add(add(at, across, u * 0.058 * left), upward, v * 0.048 + u * 0.012)));
    if (open <= 0.01) continue;
    const upper = soft(
      [p(-1, -0.18), p(-0.62, 0.55 * lid), p(0.02, 0.92 * lid), p(0.66, 0.68 * lid), p(1.08, 0.12)],
      false,
      5,
    );
    const under = soft(
      [
        p(1.08, 0.12),
        p(0.6, -0.5 * lid),
        p(-0.05, -0.82 * lid),
        p(-0.62, -0.62 * lid),
        p(-1, -0.18),
      ],
      false,
      5,
    );
    const shape = [...upper, ...under];
    const [mx, my] = p(0, 0);
    const r = 0.055 * scaleAt(face(at));
    if (clamp(eyes) > 0.12) {
      const iris = g.createRadialGradient(mx, my, r * 0.1, mx, my, r * 1.05);
      iris.addColorStop(0, rgb([238, 255, 176], open * light));
      iris.addColorStop(0.55, rgb(INK.eye, open * light));
      iris.addColorStop(1, rgb([150, 184, 60], open * light));
      g.fillStyle = iris;
      fill(g, [shape]);
      g.save();
      g.beginPath();
      shape.forEach(([x, y], i) => {
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.clip();
      const w = mix(0.13, 0.62, pupils);
      const pupil = soft(
        [p(0, 0.98), p(w, 0.3), p(w, -0.3), p(0, -0.98), p(-w, -0.3), p(-w, 0.3)].map(
          ([x, y]): V2 => [mix(mx, x, 0.92), mix(my, y, 0.92)],
        ),
        true,
        5,
      );
      g.fillStyle = rgb([6, 8, 4], open);
      fill(g, [pupil]);
      if (tall > 60) {
        const [hx, hy] = p(-0.26 * 1, 0.4);
        g.fillStyle = rgb([255, 255, 255], 0.95 * open * light);
        g.beginPath();
        g.arc(hx, hy, Math.max(0.8, r * 0.17), 0, 7);
        g.fill();
      }
      g.restore();
    }
    if (tall > 60) {
      g.fillStyle = rgb(INK.high, open * light);
      lay(g, upper, stroke(upper.length, fat * 0.72, 0.25, 0.25));
      g.fillStyle = rgb(INK.mid, 0.8 * open * light);
      lay(g, under, stroke(under.length, fat * 0.5, 0.25, 0.25));
    }
  }

  g.restore();

  // Its nose and its mouth.
  const short = (p: V3): V3 => face([p[0] - blunt, p[1], p[2]]);
  const muzzle = smooth((facing + 0.18) / 0.2) * seen;
  if (muzzle > 0) {
    const nose = [
      [0.228, 0.026, -0.026],
      [0.226, 0, -0.018],
      [0.228, -0.026, -0.026],
      [0.248, -0.008, -0.052],
      [0.248, 0.008, -0.052],
    ].map((p) => spot(short(p as unknown as V3)));
    g.fillStyle = rgb(INK.nose, muzzle * light);
    fill(g, [soft(nose, true, 4)]);
    if (tall > 50) {
      g.fillStyle = rgb(INK.mid, 0.95 * muzzle * light);
      const down = [
        [0.248, 0, -0.05],
        [0.24, 0, -0.074],
      ].map((p) => spot(short(p as unknown as V3)));
      lay(g, soft(down, false, 3), () => fat * 0.5);
      for (const left of [1, -1]) {
        if (faces([0.2, left * 0.05, -0.08], [0.7, left * 0.7, 0]) < 0.05) continue;
        const smile = (
          [
            [0.24, 0, -0.074],
            [0.23, left * 0.022, -0.093],
            [0.204, left * 0.05, -0.095],
            [0.172, left * 0.076, -0.08],
          ] as const
        ).map((p) => spot(short(p)));
        const line = soft(smile, false, 5);
        lay(g, line, stroke(line.length, fat * 0.6, 0.05, 0.5, share(0.75)));
      }
    }
  }
  // Its whiskers: long, fine and bright.
  if (tall > 60) {
    for (const left of [1, -1]) {
      const away = faces([0.18, left * 0.06, -0.06], [0.45, left, 0]);
      for (const [z, lift, long] of [
        [-0.044, 0.05, 0.3],
        [-0.062, -0.012, 0.33],
        [-0.08, -0.075, 0.29],
      ] as const) {
        const places = [0, 0.33, 0.66, 1].map((k) =>
          spot(
            face([
              0.19 - 0.1 * k - 0.03 * k * k,
              left * (0.066 + long * k),
              z + lift * k - 0.05 * k * k + 0.03 * Math.sin(k * 3),
            ]),
          ),
        );
        const line = soft(places, false, 5);
        g.fillStyle = rgb(INK.whisker, 0.85 * light * seen);
        const wide = stroke(line.length, fat * 0.42, 0.05, 0.95, share(0.75));
        lay(g, line, (i) => {
          const [x, y] = line[i] ?? [0, 0];
          const behind = away < 0.05 && depthAt(grid, skullField, x, y) < 0;
          return behind ? 0 : wide(i);
        });
      }
    }
  }
}

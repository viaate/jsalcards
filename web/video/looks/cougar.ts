/**
 * A young mountain lion drawn in light: one line around a tawny body, right from every side. It is
 * built the way the house cat is (cat.ts): bones, round pieces around them that grow together
 * (blob.ts), and poses that glide into each other. What it is known by is its own: a long body on
 * heavy legs, big paws, a thick tail with a dark tip that hangs to the ground, small round ears far
 * apart, and a broad pale muzzle with a dark mark on each side of the nose.
 *
 * Its own space: x forward, y to its left, z up; it stands 1 high at the shoulder. Pure: the same
 * lion from the same place gives the same lines.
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
import type { Pose } from './cat.ts';
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';

export interface Lion {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from its paws to its shoulders. */
  readonly size: number;
  /** Which way it faces: 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** How high it is off the ground, in its own size. */
  readonly up?: number;
  readonly pose: Pose;
  /** Its ears turned back and out, 0 to 1. */
  readonly ears?: number;
  /** 0 with its eyes shut, 1 open. */
  readonly eyes?: number;
  /** 0 a slit, 1 round and dark. */
  readonly pupils?: number;
  /** Its mouth: 0 shut, 1 a wide yawn. */
  readonly jaw?: number;
  readonly light?: number;
  /** How bright its inside is: 1 as it stands in the dark, more under a lamp. */
  readonly glow?: number;
  /** Only its eyes, as they are seen in the dark. */
  readonly stare?: boolean;
  /** Only its two front legs, for a pen that is held to the desk they lie on. */
  readonly arms?: boolean;
  /** Only its shadow, in this color. */
  readonly shadow?: string;
}

// ---- How it stands.

/** Its hips a little higher than its shoulders, its head low, its tail down to the ground and up again. */
const STAND: Pose = {
  spine: [
    [-0.8, 0, 0.88],
    [-0.62, 0, 0.84],
    [-0.24, 0, 0.77],
    [0.16, 0, 0.75],
    [0.46, 0, 0.8],
    [0.68, 0, 0.92],
    [0.82, 0, 1.01],
  ],
  head: [0.97, 0, 1.08],
  paws: [
    [0.48, 0.11, 0],
    [0.44, -0.11, 0],
    [-0.58, 0.12, 0],
    [-0.65, -0.12, 0],
  ],
  heel: [-0.15, 0, 0.23],
  tail: [
    [-0.99, 0, 0.74],
    [-1.16, 0, 0.47],
    [-1.36, 0, 0.23],
    [-1.66, 0, 0.14],
    [-1.94, 0, 0.3],
  ],
};

/** Sat up straight, its tail out on the ground beside it. */
const SIT: Pose = {
  spine: [
    [-0.52, 0, 0.14],
    [-0.36, 0, 0.25],
    [-0.18, 0, 0.47],
    [0.02, 0, 0.68],
    [0.14, 0, 0.87],
    [0.2, 0, 1.03],
    [0.23, 0, 1.15],
  ],
  head: [0.33, 0, 1.28],
  paws: [
    [0.3, 0.095, 0],
    [0.3, -0.095, 0],
    [0.12, 0.23, 0],
    [0.12, -0.23, 0],
  ],
  heel: [-0.27, 0.01, 0.03],
  splay: 0.2,
  tail: [
    [-0.7, 0.14, 0.08],
    [-0.8, 0.42, 0.07],
    [-0.7, 0.76, 0.07],
    [-0.46, 1.04, 0.08],
    [-0.16, 1.2, 0.16],
  ],
};

/** Down on its belly, its head up and its front paws before it. */
const LIE: Pose = {
  spine: [
    [-0.84, 0, 0.18],
    [-0.62, 0, 0.28],
    [-0.22, 0, 0.275],
    [0.16, 0, 0.275],
    [0.42, 0, 0.33],
    [0.58, 0, 0.48],
    [0.67, 0, 0.61],
  ],
  head: [0.79, 0, 0.72],
  paws: [
    [0.98, 0.14, 0],
    [0.92, -0.15, 0],
    [-0.24, 0.23, 0],
    [-0.24, -0.23, 0],
  ],
  heel: [-0.26, 0.01, 0.03],
  splay: 0.25,
  tail: [
    [-1.06, 0.08, 0.09],
    [-1.26, 0.28, 0.07],
    [-1.28, 0.58, 0.07],
    [-1.08, 0.84, 0.07],
    [-0.76, 0.92, 0.12],
  ],
};

export const LION = { STAND, SIT, LIE } as const;

/** How far it comes in one round of its feet, in its own size. */
export const LION_STRIDE = 1.12;

/**
 * On its way: `round` counts the rounds of its feet, `much` is how far it is in its stride (0 stands
 * still), and `low` how far it keeps its head down, as one who comes in late.
 */
export function prowling(round: number, much = 1, low = 0): Pose {
  const ground = 0.64;
  const reach = (LION_STRIDE * ground) / 2;
  const paws = STAND.paws.map((rest, i): V3 => {
    const f = (((round + ([0.25, 0.75, 0, 0.5][i] ?? 0)) % 1) + 1) % 1;
    const [x0, side] = [i < 2 ? 0.47 : -0.6, i % 2 === 0 ? 1 : -1];
    const down = f < ground;
    const u = down ? f / ground : (f - ground) / (1 - ground);
    const x = down ? mix(reach, -reach, u) : mix(-reach, reach, smooth(u));
    const lift = down ? 0 : Math.sin(Math.PI * u) ** 1.2 * 0.13;
    return between(rest, [x0 + x, side * 0.095, lift], much);
  });
  const beat = Math.sin(round * Math.PI * 4);
  const swing = Math.sin(round * Math.PI * 2);
  const rise = (k: number): number => 0.016 * much * Math.sin(round * Math.PI * 4 + k);
  return {
    ...STAND,
    spine: STAND.spine.map(([x, y, z], i): V3 => [
      x,
      y + 0.022 * much * swing * Math.cos(i * 0.9),
      z + rise(i * 0.5) - 0.02 * much - (i > 4 ? (i - 4) * 0.07 * low : 0),
    ]),
    head: [
      STAND.head[0] + 0.012 * beat * much + 0.02 * low,
      0,
      STAND.head[2] - 0.02 * much + rise(3) - 0.2 * low,
    ],
    paws,
    tail: STAND.tail.map((v, i): V3 => [
      v[0],
      v[1] + 0.045 * (i + 1) * swing * much,
      v[2] + 0.02 * beat * much,
    ]),
  };
}

/** The three ways of its head, as it is turned: ahead, to its left, up. */
function headOf(pose: Pose): readonly [fwd: V3, lft: V3, top: V3] {
  const { yaw = 0, nod = 0, tip = 0 } = pose;
  const [yc, yn, nc, nn] = [Math.cos(yaw), Math.sin(yaw), Math.cos(nod), Math.sin(nod)];
  const fwd: V3 = [yc * nc, yn * nc, nn];
  const lft: V3 = [-yn, yc, 0];
  const top = cross(fwd, lft);
  return [
    fwd,
    add(times(lft, Math.cos(tip)), top, Math.sin(tip)),
    add(times(top, Math.cos(tip)), lft, -Math.sin(tip)),
  ];
}

/** Where its mouth is in the picture, or another place of its head (ahead, left, up of its middle). */
export function mouthOf(room: Room, lion: Lion, [x, y, z]: V3 = [0.25, 0, -0.1]): V2 {
  const { pose, turn, size, up = 0 } = lion;
  const [fwd, lft, top] = headOf(pose);
  const at = add(add(add(pose.head, fwd, x * LARGE), lft, y * LARGE), top, z * LARGE);
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const [px, py] = room.cast(
    lion.x + (at[0] * c + at[1] * n) * size,
    lion.y + (at[0] * n - at[1] * c) * size,
    (at[2] + up) * size,
  );
  return [px, py];
}

// ---- What lies around the bones.

/** Half its height and half its width at each place of its back. */
const TRUNK: readonly (readonly [high: number, wide: number])[] = [
  [0.11, 0.1],
  [0.212, 0.176],
  [0.202, 0.176],
  [0.225, 0.186],
  [0.228, 0.174],
  [0.18, 0.15],
  [0.155, 0.142],
];
/** Its tail's thickness, from root to tip: thick to the end. */
const TAIL = [0.088, 0.072, 0.068, 0.068, 0.071, 0.056] as const;

/** A cub's head is large, and here a little larger than life. */
const LARGE = 1.2;

/** Colors: dry grass in lamplight, a pale muzzle, and dark marks. */
const INK = {
  high: [255, 246, 226],
  mid: [250, 214, 156],
  low: [214, 158, 98],
  coat: [206, 162, 108],
  pale: [255, 240, 216],
  dark: [44, 26, 18],
  nose: [226, 132, 112],
  eye: [255, 206, 96],
  whisker: [255, 248, 234],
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

export function drawLion(g: Pen, room: Room, lion: Lion): void {
  const { size, turn, up = 0, ears = 0, eyes = 1, pupils = 0.6, pose } = lion;
  const { light = 1, glow = 1, shadow } = lion;
  const jaw = clamp(lion.jaw ?? 0);
  const HEAD = LARGE;
  if (light <= 0) return;
  const [tc, tn] = [Math.cos(turn), Math.sin(turn)];
  const put = ([x, y, z]: V3): V3 => [
    lion.x + (x * tc + y * tn) * size,
    lion.y + (x * tn - y * tc) * size,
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
    const toe: V3 = [paw[0], paw[1], paw[2] + 0.055];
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
      thick = [0.13, 0.092, 0.066, 0.066];
    } else {
      const hip = add(add(at, side, left * 0.075), over, -0.035);
      const hock: V3 = add(toe, add(times(flat, heel[0] - 0.0), [0, 0, 1], heel[2]));
      const bent = knee(hip, hock, 0.35, 0.36, add(add(on, over, 0.1), side, left * splay));
      line = [hip, bent, hock, toe];
      thick = [0.18, 0.124, 0.06, 0.06];
    }
    const [root = at, joint = at, ankle = at] = line;
    // A limb is flesh around straight bones: its curve is only as soft as its joints are.
    const pieces = [
      ...limb([root, joint], thick.slice(0, 2), 1),
      ...limb([joint, ankle], thick.slice(1, 3), 1),
      ...limb([ankle, toe], thick.slice(2, 4), 1),
      stretched(add(toe, flat, 0.04), times(flat, 0.112), times(beside, 0.086), [0, 0, 0.058]),
    ];
    if (!front) {
      // The round of its thigh.
      const mid = between(root, joint, 0.42);
      pieces.push(stretched(mid, times(on, 0.18), times(over, 0.19), times(side, 0.108)));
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
  const [fwd, lft, top] = headOf(pose);
  /** From the head's own space to the lion's. */
  const face = ([x, y, z]: V3): V3 =>
    add(add(add(pose.head, fwd, x * HEAD), lft, y * HEAD), top, z * HEAD);
  const lump = (at: V3, [rx, ry, rz]: V3): Piece =>
    stretched(face(at), times(fwd, rx * HEAD), times(lft, ry * HEAD), times(top, rz * HEAD));
  /** Its lower jaw turns about a place under its ears. */
  const open = 0.72 * jaw;
  const jawed = ([x, y, z]: V3): V3 => {
    const [dx, dz] = [x - 0.02, z + 0.05];
    const [c, n] = [Math.cos(open), Math.sin(open)];
    return [0.02 + dx * c + dz * n, y, -0.05 + dz * c - dx * n];
  };
  const chin = jawed([0.158, 0, -0.112]);
  /**
   * How far it is seen from above. Its long skull would then stand up as a dome with the ears low on its
   * sides: it is drawn shorter, and the ears further back, so they stay on top as on every cat.
   */
  const high = smooth((dot(top, toEye(pose.head)) - 0.42) / 0.36);
  const skull = [
    lump([-0.04 + 0.045 * high, 0, 0.012], [0.176 - 0.05 * high, 0.186, 0.152 - 0.012 * high]),
    lump([0.02, 0.092, -0.048], [0.12, 0.116, 0.1]),
    lump([0.02, -0.092, -0.048], [0.12, 0.116, 0.1]),
    lump([0.116, 0, 0.0], [0.112, 0.074, 0.072]),
    lump([0.186, 0.044, -0.066], [0.07, 0.066, 0.052]),
    lump([0.186, -0.044, -0.066], [0.07, 0.066, 0.052]),
    lump(chin, [0.064, 0.06, 0.044]),
    between_(face(jawed([0.04, 0, -0.085])), 0.075 * HEAD, face(chin), 0.045 * HEAD),
  ];
  /** A place in an ear's own disc: across, up, and out of it to the front. */
  const earAt =
    (left: number) =>
    (u: number, v: number, w = 0): V3 => {
      const back = ears;
      const lean = 0.42 + 0.75 * back;
      const [c, n] = [Math.cos(lean), Math.sin(lean)];
      const [y, z] = [0.146 + u * c * 0.08 + v * n * 0.09, 0.128 - u * n * 0.08 + v * c * 0.09];
      return [-0.03 - 0.05 * back + w * 0.036 - 0.03 * v * back - (0.09 + 0.07 * v) * high, left * y, z]; // prettier-ignore
    };
  const earPieces = [1, -1].map((left) => {
    const at = earAt(left);
    const way = (a: V3, b: V3): V3 =>
      add(face([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), pose.head, -1);
    const mid = at(0, 0);
    return [
      stretched(
        face(at(0.02, -0.18)),
        times(way(mid, at(1, 0)), 0.92),
        times(way(mid, at(0, 1)), 0.78),
        way(mid, at(0, 0, 1)),
      ),
      stretched(
        face(at(0.1, 0.3)),
        times(way(mid, at(1, 0)), 0.6),
        times(way(mid, at(0, 1)), 0.62),
        way(mid, at(0, 0, 0.8)),
      ),
      stretched(
        face(at(-0.1, -0.7)),
        times(way(mid, at(1, 0)), 0.95),
        times(way(mid, at(0, 1)), 0.5),
        way(mid, at(0, 0, 1.3)),
      ),
    ];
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
  const warm = (much: number): CanvasGradient => {
    const lit = g.createLinearGradient(0, top_, 0, low_);
    lit.addColorStop(0, rgb(INK.coat, 0.5 * much * light));
    lit.addColorStop(0.45, rgb(INK.coat, 0.36 * much * light));
    lit.addColorStop(1, rgb(INK.coat, 0.2 * much * light));
    return lit;
  };
  /** The dark of a part, with the light it holds. */
  const inside = (loops: readonly V2[][], much = 1): void => {
    g.fillStyle = 'rgb(12 8 6)';
    fill(g, loops);
    g.fillStyle = warm(much * glow);
    fill(g, loops);
  };
  /** A line around it. */
  const around = (loops: readonly V2[][], width: number, wide?: (p: V2) => number): void => {
    for (const loop of loops) lay(g, loop, (i) => width * (wide?.(loop[i] ?? [0, 0]) ?? 1), true);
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

  const before =
    (one: Field | undefined) =>
    ([x, y]: V2): boolean =>
      one !== undefined && depthAt(grid, one, x, y) < 0;
  const toes = (i: number, hide: readonly ((p: V2) => boolean)[] = []): void => {
    const leg = legs[i];
    if (leg === undefined || tall <= 120 || dot(leg.on, toEye(leg.paw)) < -0.3) return;
    for (const k of [-0.5, 0, 0.5]) {
      const places = [0.152, 0.14, 0.108].map((x, n) =>
        spot(
          add(
            add(add(leg.paw, leg.on, x), leg.side, k * 0.086),
            [0, 0, 1],
            [-0.012, 0.012, 0.03][n] ?? 0,
          ),
        ),
      );
      if (places.some((p) => hide.some((one) => one(p)))) continue;
      g.fillStyle = rgb(INK.mid, 0.85 * light);
      lay(g, soft(places), stroke(13, fat * 0.7, 0.2, 0.7));
    }
  };
  /** Whether a place of the face is to be seen: its skin looks our way. */
  const faces = (at: V3, n: V3): number =>
    dot(unit(add(add(times(fwd, n[0]), lft, n[1]), top, n[2])), toEye(face(at)));
  /** Its eyes: a dark rim, amber, and a round pupil. */
  const gaze = (): void => {
    for (const left of [1, -1]) {
      const at: V3 = [0.138, left * 0.082, 0.022];
      const n: V3 = [0.92, left * 0.36, 0.14];
      const shown = smooth((faces(at, n) - 0.02) / 0.2);
      const across = unit([-n[1], n[0], 0]);
      const rise = unit(cross(n, across));
      const upward = rise[2] < 0 ? times(rise, -1) : rise;
      const lid = mix(0.05, 1, clamp(eyes));
      const p = (u: number, v: number): V2 =>
        spot(face(add(add(at, across, u * 0.045 * left), upward, v * 0.041 + u * 0.004)));
      if (shown <= 0.01) continue;
      const eye = (k: number): V2[] =>
        soft(
          [
            p(-1.02 * k, -0.22),
            p(-0.6 * k, 0.6 * lid * k),
            p(0.02, 0.94 * lid * k),
            p(0.64 * k, 0.7 * lid * k),
            p(1.02 * k, 0.05),
            p(0.6 * k, -0.62 * lid * k),
            p(-0.05, -0.88 * lid * k),
            p(-0.62 * k, -0.68 * lid * k),
          ],
          true,
          5,
        );
      g.fillStyle = rgb(INK.dark, 0.95 * shown * light);
      fill(g, [eye(mix(1.16, 1.36, clamp(eyes)))]);
      // From its inner corner down beside the nose.
      const tear = soft(
        [p(-1.05, -0.1), p(-1.4, -0.7), p(-1.6, -1.3)].map((q): V2 => q),
        false,
        5,
      );
      lay(g, tear, stroke(tear.length, fat * 1.5, 0.05, 0.8));
      const shape = eye(1);
      const [mx, my] = p(0, 0);
      const r = 0.05 * scaleAt(face(at));
      if (clamp(eyes) > 0.12) {
        const iris = g.createRadialGradient(mx, my, r * 0.1, mx, my, r * 1.05);
        iris.addColorStop(0, rgb([255, 236, 160], shown * light));
        iris.addColorStop(0.6, rgb(INK.eye, shown * light));
        iris.addColorStop(1, rgb([206, 132, 40], shown * light));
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
        const w = mix(0.3, 0.78, pupils);
        const pupil = soft(
          Array.from({ length: 10 }, (_, k): V2 => {
            const a = (k / 10) * Math.PI * 2;
            return p(Math.cos(a) * w, Math.sin(a) * w);
          }),
          true,
          4,
        );
        g.fillStyle = rgb([14, 8, 4], shown);
        fill(g, [pupil]);
        if (tall > 60) {
          const [hx, hy] = p(-0.24, 0.36);
          g.fillStyle = rgb([255, 255, 255], 0.95 * shown * light);
          g.beginPath();
          g.arc(hx, hy, Math.max(0.8, r * 0.2), 0, 7);
          g.fill();
        }
        g.restore();
      } else {
        const shut = soft([p(-1, -0.1), p(-0.3, -0.35), p(0.4, -0.3), p(1, 0.05)], false, 5);
        g.fillStyle = rgb(INK.high, 0.8 * shown * light);
        lay(g, shut, stroke(shut.length, fat * 0.6, 0.25, 0.25));
      }
    }
  };
  if (lion.stare === true) {
    gaze();
    return;
  }
  if (lion.arms === true) {
    for (const i of [0, 1]) {
      const loops = lines(legFields[i] ?? trunkField);
      inside(loops);
      g.fillStyle = bright;
      around(loops, fat);
      toes(i);
    }
    return;
  }

  for (const i of farLegs) {
    const one = legFields[i];
    if (one === undefined) continue;
    const loops = lines(one);
    inside(loops, 0.4);
    g.fillStyle = dim;
    around(loops, fat * 0.85);
  }
  const headLoops = lines(skullField);
  /** The end of its tail is dark. */
  const tipField = field(tailPieces.slice(-9));
  const darkTip = (over: readonly ((p: V2) => boolean)[] = []): void => {
    const tipLoops = lines(tipField);
    if (tipLoops.flat().some((p) => over.some((one) => one(p)))) return;
    g.fillStyle = rgb(INK.dark, light);
    fill(g, tipLoops);
    g.fillStyle = rgb(INK.low, 0.9 * light);
    around(tipLoops, fat * 0.85, (p) => (depthAt(grid, tailField, ...p) < -fat * 0.7 ? 0 : 1));
  };
  if (tailAway) {
    const loops = lines(tailField);
    inside(loops, 0.8);
    g.fillStyle = dim;
    around(loops, fat * 0.9);
    darkTip();
  }
  if (headAway) {
    inside(headLoops);
    g.fillStyle = bright;
    around(headLoops, fat);
  }

  /** Its throat and chest are pale, down to where its front legs meet: seen when it looks our way. */
  const bib = (body_: readonly V2[][]): void => {
    const breast = axesAt(4.6);
    const shown = smooth((dot(unit([breast.on[0] - breast.over[0], breast.on[1] - breast.over[1], 0]), toEye(breast.at)) - 0.35) / 0.4); // prettier-ignore
    if (shown <= 0) return;
    const sides: [V2[], V2[]] = [[], []];
    for (const [s, wide] of [
      [5.9, 0.8],
      [5.5, 0.88],
      [5.1, 0.86],
      [4.7, 0.76],
      [4.3, 0.58],
      [3.95, 0.36],
      [3.65, 0.1],
    ] as const) {
      const { at, side, over } = axesAt(s);
      const [high, broad] = girth(s);
      for (const left of [1, -1] as const)
        sides[left > 0 ? 0 : 1].push(
          spot(add(add(at, side, left * broad * Math.sin(wide)), over, -high * Math.cos(wide))),
        );
    }
    const edge = soft([...sides[0], ...sides[1].reverse()], true, 6);
    const [from, to] = [spot(axesAt(5.6).at), spot(axesAt(3.65).at)];
    const pale = g.createLinearGradient(...from, ...to);
    pale.addColorStop(0, rgb(INK.pale, 0.5 * shown * light));
    pale.addColorStop(1, rgb(INK.pale, 0.2 * shown * light));
    g.save();
    g.beginPath();
    for (const loop of body_) {
      loop.forEach(([x, y], i) => {
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
    }
    g.clip();
    g.fillStyle = pale;
    fill(g, [edge]);
    g.restore();
  };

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
  bib(loops);
  g.fillStyle = bright;
  around(loops, fat);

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
  }
  // Its toes: short strokes on each paw that is large enough.
  for (const i of nearLegs)
    toes(
      i,
      nearLegs.slice(nearLegs.indexOf(i) + 1).map((k) => before(legFields[k])),
    );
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
  if (!tailAway) darkTip(nearLegs.map((i) => before(legFields[i])));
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
  const throat = bare(neck, 0.15 * (1 - front), 0.13);
  const on = upon(rest);
  g.fillStyle = bright;
  around(headLoops, fat, (p) => throat(p) * on(p));

  const facing = dot(fwd, toEye(pose.head));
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
  /** A patch of its fur, over the places `points` of its head. */
  const patch = (points: readonly V3[], n: V3, color: Ink, much: number): void => {
    const [first = [0, 0, 0] as V3] = points;
    const shown = smooth((faces(first, n) - 0.02) / 0.25);
    if (shown <= 0) return;
    g.fillStyle = rgb(color, much * shown * light);
    fill(g, [
      soft(
        points.map((p) => spot(face(p))),
        true,
        6,
      ),
    ]);
  };
  for (const left of [1, -1]) {
    const at = earAt(left);
    const ring = (r: number, w: number): V3[] =>
      Array.from({ length: 10 }, (_, k) => {
        const a = (k / 10) * Math.PI * 2;
        return at(0.06 + Math.cos(a) * r * (1 - 0.2 * Math.sin(a)), Math.sin(a) * r, w);
      });
    const front = faces(at(0, 0), [1 - ears, left * 0.3, 0.1]);
    if (front > 0) {
      patch(ring(0.6, 0.6), [1 - ears, left * 0.3, 0.1], INK.dark, 0.75);
      patch(ring(0.4, 0.7), [1 - ears, left * 0.3, 0.1], INK.nose, 0.55);
    } else patch(ring(0.72, -0.6), [-1, left * 0.2, 0.1], INK.dark, 0.9);
  }
  for (const left of [1, -1]) {
    const L = (points: readonly V3[]): V3[] => points.map(([x, y, z]): V3 => [x, y * left, z]);
    // Pale over the eyes and under them, as on every big cat.
    patch(
      L([
        [0.118, 0.05, 0.078],
        [0.1, 0.086, 0.094 - 0.012 * high],
        [0.082, 0.118, 0.074 - 0.03 * high],
        [0.108, 0.086, 0.068 - 0.012 * high],
      ]),
      [0.8, left * 0.3, 0.4],
      INK.pale,
      0.6,
    );
    patch(
      L([
        [0.13, 0.095, -0.012],
        [0.105, 0.135, -0.02],
        [0.085, 0.15, -0.06],
        [0.12, 0.115, -0.045],
      ]),
      [0.7, left * 0.6, 0],
      INK.pale,
      0.45,
    );
    // The muzzle: pale, with a dark mark from the nose along its upper edge.
    patch(
      L([
        [0.25, 0.0, -0.055],
        [0.246, 0.045, -0.042],
        [0.215, 0.092, -0.052],
        [0.175, 0.11, -0.085],
        [0.2, 0.07, -0.115],
        [0.24, 0.02, -0.112],
      ]),
      [0.9, left * 0.4, 0],
      INK.pale,
      0.92,
    );
    patch(
      L([
        [0.24, 0.036, -0.024],
        [0.216, 0.08, -0.022],
        [0.176, 0.118, -0.046],
        [0.142, 0.126, -0.1],
        [0.176, 0.108, -0.09],
        [0.216, 0.078, -0.062],
        [0.24, 0.046, -0.048],
      ]),
      [0.7, left * 0.7, 0.1],
      INK.dark,
      0.88,
    );
  }
  patch(
    (
      [
        [0.215, 0.0, -0.095],
        [0.205, 0.042, -0.1],
        [0.18, 0.05, -0.125],
        [0.18, 0.0, -0.15],
        [0.18, -0.05, -0.125],
        [0.205, -0.042, -0.1],
      ] as const
    ).map(jawed),
    [0.95, 0, -0.1],
    INK.pale,
    0.9,
  );

  gaze();
  g.restore();

  // Its mouth, its teeth and its tongue when it opens; its nose.
  const muzzle = smooth((facing + 0.18) / 0.2);
  if (muzzle > 0) {
    const line = (points: readonly V3[]): V2[] => points.map((p) => spot(face(p)));
    if (jaw > 0.04) {
      const upper: readonly V3[] = [
        [0.1, 0.078, -0.088],
        [0.19, 0.066, -0.1],
        [0.236, 0.026, -0.1],
        [0.236, -0.026, -0.1],
        [0.19, -0.066, -0.1],
        [0.1, -0.078, -0.088],
      ];
      const under = (
        [
          [0.17, -0.046, -0.086],
          [0.206, 0, -0.084],
          [0.17, 0.046, -0.086],
        ] as const
      ).map(jawed);
      const hole = soft(line([...upper, ...under]), true, 5);
      g.fillStyle = rgb([58, 16, 14], muzzle * light);
      fill(g, [hole]);
      g.save();
      g.beginPath();
      for (const [x, y] of hole) g.lineTo(x, y);
      g.closePath();
      g.clip();
      const tongue = line(
        (
          [
            [0.06, 0.03, -0.075],
            [0.15, 0.034, -0.066],
            [0.196, 0, -0.07],
            [0.15, -0.034, -0.066],
            [0.06, -0.03, -0.075],
          ] as const
        ).map(jawed),
      );
      g.fillStyle = rgb([232, 122, 104], muzzle * light);
      fill(g, [soft(tongue, true, 5)]);
      g.restore();
      if (jaw > 0.35) {
        // A cub's teeth: small, and no threat.
        const big = 0.55 * smooth((jaw - 0.35) / 0.3);
        g.fillStyle = rgb([255, 250, 236], muzzle * light);
        for (const left of [1, -1]) {
          fill(g, [
            line([
              [0.222, left * 0.052, -0.098],
              [0.232, left * 0.03, -0.1],
              [0.226, left * 0.041, -0.1 - 0.042 * big],
            ]),
          ]);
          fill(g, [
            line(
              (
                [
                  [0.182, left * 0.042, -0.086],
                  [0.194, left * 0.024, -0.085],
                  [0.19, left * 0.033, -0.085 + 0.026 * big],
                ] as const
              ).map(jawed),
            ),
          ]);
        }
      }
    }
    const nose = line([
      [0.236, 0.04, -0.018],
      [0.236, 0, -0.008],
      [0.236, -0.04, -0.018],
      [0.254, -0.014, -0.052],
      [0.254, 0.014, -0.052],
    ]);
    g.fillStyle = rgb(INK.dark, muzzle * light);
    const pad = soft(nose, true, 4);
    lay(g, pad, () => fat * 1.1, true);
    g.fillStyle = rgb(INK.nose, muzzle * light);
    fill(g, [pad]);
    if (tall > 50) {
      g.fillStyle = rgb(INK.dark, 0.95 * muzzle * light);
      lay(g, soft(line([[0.256, 0, -0.052], [0.25, 0, -0.088]]), false, 3), () => fat * 0.7); // prettier-ignore
      for (const left of [1, -1]) {
        if (faces([0.2, left * 0.05, -0.08], [0.7, left * 0.7, 0]) < 0.05) continue;
        const smile = soft(
          line([
            [0.25, 0, -0.088],
            [0.238, left * 0.028, -0.108],
            [0.2, left * 0.066, -0.112],
            [0.14, left * 0.094, -0.104],
          ]),
          false,
          5,
        );
        lay(g, smile, stroke(smile.length, fat * 0.8, 0.05, 0.4));
      }
    }
  }
  // Its whiskers: long, fine and bright.
  if (tall > 60) {
    for (const left of [1, -1]) {
      const away = faces([0.18, left * 0.06, -0.06], [0.45, left, 0]);
      for (const [z, lift, long] of [
        [-0.05, 0.04, 0.2],
        [-0.068, -0.012, 0.22],
        [-0.086, -0.06, 0.19],
      ] as const) {
        const places = [0, 0.33, 0.66, 1].map((k) =>
          spot(
            face([
              0.19 - 0.1 * k - 0.03 * k * k,
              left * (0.09 + long * k),
              z + lift * k - 0.05 * k * k + 0.03 * Math.sin(k * 3),
            ]),
          ),
        );
        const line = soft(places, false, 5);
        g.fillStyle = rgb(INK.whisker, 0.85 * light);
        const wide = stroke(line.length, fat * 0.4, 0.05, 0.95);
        lay(g, line, (i) => {
          const [x, y] = line[i] ?? [0, 0];
          const behind = away < 0.05 && depthAt(grid, skullField, x, y) < 0;
          return behind ? 0 : wide(i);
        });
      }
    }
  }
}

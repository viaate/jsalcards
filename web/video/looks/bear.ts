/**
 * A black bear drawn in light: one warm line around a dark, round body with no hump, two round ears
 * well apart, a tan muzzle, thick legs and a stub of a tail. It is right from every side.
 *
 * It is told as bones, as the cat is (cat.ts): six places along its back, a head and four paws. Every
 * pose names those places, and between two poses each of them glides. A yearling is the same bear, smaller,
 * with a larger head for its size (`YOUNG`).
 *
 * Its own space: x forward, y to its left, z up; it stands 1 high at the shoulder. Pure: the same bear
 * from the same place gives the same lines.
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
export interface BearPose {
  /** Along its back, in the middle of the body: rump, hips, belly, ribs, shoulders, nape. */
  readonly spine: readonly V3[];
  readonly head: V3;
  /** Which way it looks, against its body: left, up, and tipped over. */
  readonly yaw?: number;
  readonly nod?: number;
  readonly tip?: number;
  /** Front left, front right, hind left, hind right. */
  readonly paws: readonly V3[];
  /** Which way its front and its hind paws point. */
  readonly toes: readonly [V3, V3];
  /** How far its elbows and its knees stand out to the sides. */
  readonly splay: readonly [number, number];
  /** How much wider than on its feet it is: sat down, a bear is a sack. 1 when left out. */
  readonly wide?: number;
  /** Which way its knees bend: 1 ahead, as it walks. */
  readonly knees?: number;
  /** How much of its round belly lies in its lap: nothing is seen through between its legs then. */
  readonly lap?: number;
}

export interface Bear {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from its paws to its shoulders, when it stands. */
  readonly size: number;
  /** Which way it faces: 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** How high it is off the ground, in its own size. */
  readonly up?: number;
  readonly pose: BearPose;
  /** The pose seen in a mirror. */
  readonly flip?: boolean;
  /** Its head against the rest of it: 1 for a grown one. */
  readonly brain?: number;
  /** Its left ear and its right ear turned back, 0 to 1. */
  readonly ears?: readonly [number, number];
  /** 0 with its eyes shut, 1 open. */
  readonly eyes?: number;
  readonly light?: number;
  /** How bright its inside is. */
  readonly glow?: number;
  /** Only its outline, filled with this color. */
  readonly shadow?: string;
}
/** A yearling's head against its body. */
export const YOUNG = 1.42;

// ---- How it stands.

const STAND: BearPose = {
  spine: [
    [-0.78, 0, 0.66],
    [-0.56, 0, 0.71],
    [-0.18, 0, 0.71],
    [0.2, 0, 0.7],
    [0.5, 0, 0.72],
    [0.74, 0, 0.82],
  ],
  head: [1.02, 0, 0.88],
  nod: -0.12,
  paws: [
    [0.52, 0.17, 0],
    [0.46, -0.17, 0],
    [-0.52, 0.18, 0],
    [-0.62, -0.18, 0],
  ],
  toes: [
    [1, 0, 0],
    [1, 0, 0],
  ],
  splay: [0.1, 0.1],
};

/** Sat down on the ground as a bear does: upright, its hind legs before it, the soles to us. */
const SIT: BearPose = {
  spine: [
    [-0.22, 0, 0.3],
    [-0.17, 0, 0.4],
    [-0.08, 0, 0.6],
    [0.0, 0, 0.82],
    [0.06, 0, 1.01],
    [0.12, 0, 1.17],
  ],
  wide: 1.22,
  lap: 1,
  head: [0.24, 0, 1.38],
  paws: [
    [0.5, 0.27, 0.42],
    [0.5, -0.27, 0.42],
    [0.7, 0.46, 0.14],
    [0.7, -0.46, 0.14],
  ],
  toes: [
    [0.8, 0, -0.5],
    [0.25, 0, 1],
  ],
  splay: [0.7, 0.9],
};

/** On a branch or a chair: the same, its front paws on its knees and its hind legs hanging down. */
const PERCH: BearPose = {
  ...SIT,
  paws: [
    [0.5, 0.3, 0.34],
    [0.5, -0.3, 0.34],
    [0.6, 0.4, -0.2],
    [0.6, -0.4, -0.2],
  ],
  toes: [
    [1, 0, -0.35],
    [1, 0, 0.1],
  ],
  splay: [0.8, 1.1],
};

/** Upright against a trunk before it, all four around it. */
const CLING: BearPose = {
  spine: [
    [-0.02, 0, 0.3],
    [-0.02, 0, 0.44],
    [0.0, 0, 0.72],
    [0.02, 0, 1.0],
    [0.06, 0, 1.24],
    [0.1, 0, 1.42],
  ],
  head: [0.16, 0, 1.62],
  paws: [
    [0.62, 0.34, 1.42],
    [0.62, -0.34, 1.3],
    [0.56, 0.36, 0.42],
    [0.56, -0.36, 0.3],
  ],
  toes: [
    [0.5, 0, 0.85],
    [0.5, 0, 0.85],
  ],
  splay: [0.9, 1.1],
};

/** Down on all fours along a branch, its head low and out over it. */
const LEAN: BearPose = {
  spine: [
    [-0.72, 0, 0.62],
    [-0.5, 0, 0.66],
    [-0.14, 0, 0.6],
    [0.22, 0, 0.52],
    [0.5, 0, 0.5],
    [0.76, 0, 0.56],
  ],
  head: [1.04, 0, 0.6],
  nod: 0.05,
  paws: [
    [0.72, 0.16, 0],
    [0.6, -0.16, 0],
    [-0.4, 0.18, 0],
    [-0.5, -0.18, 0],
  ],
  toes: [
    [1, 0, 0],
    [1, 0, 0],
  ],
  splay: [0.5, 0.3],
};

export const BEAR = { STAND, SIT, PERCH, CLING, LEAN } as const;

/** One pose on its way to another. */
export function bearToward(a: BearPose, b: BearPose, t: number): BearPose {
  const f = clamp(t);
  if (f === 0) return a;
  if (f === 1) return b;
  const list = (p: readonly V3[], q: readonly V3[]): V3[] =>
    p.map((v, i) => between(v, q[i] ?? v, f));
  return {
    spine: list(a.spine, b.spine),
    head: between(a.head, b.head, f),
    yaw: mix(a.yaw ?? 0, b.yaw ?? 0, f),
    nod: mix(a.nod ?? 0, b.nod ?? 0, f),
    tip: mix(a.tip ?? 0, b.tip ?? 0, f),
    paws: list(a.paws, b.paws),
    toes: [between(a.toes[0], b.toes[0], f), between(a.toes[1], b.toes[1], f)],
    splay: [mix(a.splay[0], b.splay[0], f), mix(a.splay[1], b.splay[1], f)],
    knees: mix(a.knees ?? 1, b.knees ?? 1, f),
    wide: mix(a.wide ?? 1, b.wide ?? 1, f),
    lap: mix(a.lap ?? 0, b.lap ?? 0, f),
  };
}

/** How far it comes in one round of its feet at a walk, and up a trunk, in its own size. */
export const BEAR_STRIDE = { walk: 1.15, climb: 0.62 } as const;

const wrap = (v: number): number => ((v % 1) + 1) % 1;

/** At a walk: `round` counts the rounds of its feet, `much` how far it is in its stride. */
export function bearWalk(round: number, much = 1): BearPose {
  const ground = 0.62;
  const reach = (BEAR_STRIDE.walk * ground) / 2;
  const late = [0.3, 0.8, 0, 0.5];
  const paws = STAND.paws.map((rest, i): V3 => {
    const f = wrap(round + (late[i] ?? 0));
    const down = f < ground;
    const u = down ? f / ground : (f - ground) / (1 - ground);
    const x = down ? mix(reach, -reach, u) : mix(-reach, reach, smooth(u));
    const lift = down ? 0 : Math.sin(Math.PI * u) * 0.15;
    return between(rest, [(i < 2 ? 0.49 : -0.55) + x, (i % 2 === 0 ? 1 : -1) * 0.15, lift], much);
  });
  // It rolls from side to side as it goes.
  const roll = Math.sin(round * Math.PI * 2);
  const beat = Math.sin(round * Math.PI * 4);
  return {
    ...STAND,
    spine: STAND.spine.map(([x, y, z], i): V3 => [
      x,
      y + 0.035 * much * roll * Math.cos(i * 0.9),
      z + 0.018 * much * Math.sin(round * Math.PI * 4 + i * 0.6),
    ]),
    head: add(STAND.head, [0.02 * beat, 0.03 * roll, -0.05 + 0.025 * beat], much),
    nod: -0.12 - 0.08 * much,
    paws,
  };
}

/** On a trunk: `round` counts the rounds of its paws, up or down; each lets go in its turn. */
export function bearClimb(round: number, much = 1): BearPose {
  const late = [0, 0.5, 0.5, 0];
  const pace = BEAR_STRIDE.climb;
  const paws = CLING.paws.map(([x, y, z], i): V3 => {
    const f = wrap(round + (late[i] ?? 0));
    const down = f < 0.7;
    const u = down ? f / 0.7 : (f - 0.7) / 0.3;
    const h = (down ? 0.5 - u : smooth(u) - 0.5) * pace * 0.7;
    const off = down ? 0 : Math.sin(Math.PI * u) * 0.12;
    return add([x, y, z], [-off, Math.sign(y) * off * 0.6, h], much);
  });
  const sway = Math.sin(round * Math.PI * 2) * 0.05 * much;
  return {
    ...CLING,
    spine: CLING.spine.map(([x, y, z], i): V3 => [x, y + sway * Math.cos(i * 0.8), z]),
    head: add(CLING.head, [0, sway, 0]),
    paws,
  };
}

function mirrored(pose: BearPose): BearPose {
  const over = (list: readonly V3[]): V3[] => list.map(([x, y, z]): V3 => [x, -y, z]);
  const [a, b, c, d] = over(pose.paws) as [V3, V3, V3, V3];
  return {
    ...pose,
    spine: over(pose.spine),
    head: [pose.head[0], -pose.head[1], pose.head[2]],
    yaw: -(pose.yaw ?? 0),
    tip: -(pose.tip ?? 0),
    paws: [b, a, d, c],
    toes: over(pose.toes) as [V3, V3],
  };
}

/** From the bear's own space to the room it stands in. */
const placed =
  ({ x, y, size, turn, up = 0 }: Bear) =>
  ([f, l, h]: V3): V3 => {
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    return [x + (f * c + l * n) * size, y + (f * n - l * c) * size, (h + up) * size];
  };

/** The ways of its head: ahead, to its left, and up. */
function headWays({ yaw = 0, nod = 0, tip = 0 }: BearPose): readonly [V3, V3, V3] {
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

/** Where a place of its head is in the picture: ahead, to its left and up from the middle of it. */
export function onBearHead(room: Room, bear: Bear, [f, l, h]: V3): V2 {
  const pose = bear.flip === true ? mirrored(bear.pose) : bear.pose;
  const [fwd, lft, top] = headWays(pose);
  const k = 1.12 * (bear.brain ?? 1);
  const at = add(add(add(pose.head, fwd, f * k), lft, l * k), top, h * k);
  const [x, y] = room.cast(...placed(bear)(at));
  return [x, y];
}

// ---- What lies around the bones.

/** Half its height and half its width at each place of its back. */
const TRUNK: readonly (readonly [high: number, wide: number])[] = [
  [0.21, 0.21],
  [0.335, 0.32],
  [0.36, 0.35],
  [0.335, 0.325],
  [0.3, 0.29],
  [0.235, 0.23],
];

const INK = {
  high: [255, 236, 206],
  mid: [255, 196, 128],
  low: [226, 126, 62],
  coat: [60, 42, 35],
  fur: [206, 138, 86],
  tan: [226, 170, 112],
  iris: [150, 84, 36],
} as const satisfies Record<string, Ink>;

type Piece =
  | { readonly at: V2; readonly axes: readonly V2[] }
  | { readonly at: V2; readonly r: number; readonly to: V2; readonly end: number };

export function drawBear(g: Pen, room: Room, bear: Bear): void {
  const { size, turn, ears = [0, 0], eyes = 1, light = 1, glow = 1, shadow } = bear;
  if (light <= 0) return;
  const HEAD = 1.12 * (bear.brain ?? 1);
  const pose = bear.flip === true ? mirrored(bear.pose) : bear.pose;
  const put = placed(bear);
  const cast = (p: V3): readonly [number, number, number] => room.cast(...put(p));
  const spot = (p: V3): V2 => {
    const [x, y] = cast(p);
    return [x, y];
  };
  const [tc, tn] = [Math.cos(turn), Math.sin(turn)];
  /** The way to the eye from a place of it, in its own space. */
  const toEye = (p: V3): V3 => {
    const [x, y, z] = put(p);
    const [ex, ey, ez] = [room.eye[0] - x, room.eye[1] - y, room.eye[2] - z];
    return unit([ex * tc + ey * tn, ex * tn - ey * tc, ez]);
  };
  const [cx, cy, deep] = cast([0, 0, 0.5]);
  if (deep < 1) return;
  const AXES: readonly V3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  /** Picture pixels for its own size, at its middle. */
  const tall = Math.max(
    ...AXES.map((v) => {
      const [x, y] = cast([v[0] * 0.1, v[1] * 0.1, 0.5 + v[2] * 0.1]);
      return Math.hypot(x - cx, y - cy) * 10;
    }),
  );
  const scaleAt = (p: V3): number => (tall * deep) / Math.max(1, cast(p)[2]);
  const fat = Math.min(9, Math.max(1.6, tall * 0.021));

  // ---- The bones, and their round pieces in the picture.
  const { spine, paws, toes, splay, knees = 1, wide: sack = 1, lap = 0 } = pose;
  const last = spine.length - 1;
  const axesAt = (s: number): { at: V3; on: V3; side: V3; over: V3 } => {
    const [a, b] = [along(spine, Math.max(0, s - 0.2)), along(spine, Math.min(last, s + 0.2))];
    const on = unit(add(b, a, -1));
    const side = unit(cross([-0.05, 0, 1], on));
    return { at: along(spine, s), on, side, over: cross(on, side) };
  };
  const girth = (s: number): readonly [number, number] => {
    const i = Math.min(last - 1, Math.max(0, Math.floor(s)));
    const of = (k: 0 | 1): number => {
      const [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(
        (at) => TRUNK[Math.min(last, Math.max(0, at))]?.[k] ?? 0,
      ) as [number, number, number, number];
      return curve(a, b, c, d, s - i);
    };
    // Most at the belly, nothing at the nape.
    const more = 1 + (sack - 1) * Math.sin(Math.PI * clamp((s + 0.6) / 5));
    return [of(0) * mix(1, more, 0.6), of(1) * more];
  };
  const fall = (p: V3, v: V3): V2 => {
    const [ax, ay] = cast(p);
    const k = 0.02 / (Math.hypot(...v) || 1);
    const [bx, by] = cast(add(p, v, k));
    return [(bx - ax) / k, (by - ay) / k];
  };
  const round = (at: V3, ...axes: V3[]): Piece => ({
    at: spot(at),
    axes: axes.map((v) => fall(at, v)),
  });
  const bone = (a: V3, ra: number, b: V3, rb: number): Piece => ({
    at: spot(a),
    r: ra * scaleAt(a),
    to: spot(b),
    end: rb * scaleAt(b),
  });

  const trunk: Piece[] = [];
  const RINGS = 60;
  for (let k = 0; k <= RINGS; k++) {
    const s = (k / RINGS) * last;
    const { at, on, side, over } = axesAt(s);
    const [high, wide] = girth(s);
    trunk.push(round(at, times(side, wide), times(over, high), times(on, 0.1 + 0.1 * smooth(Math.min(s, last - s))))); // prettier-ignore
  }
  const belly = round([0.12 * lap, 0, 0.3], [0.32 * lap, 0, 0], [0, 0.34 * lap, 0], [0, 0, 0.27 * lap]); // prettier-ignore
  if (lap > 0) trunk.push(belly);
  // The stub of its tail.
  const { at: rump, on: ahead, over: back } = axesAt(0);
  const tail = [bone(add(add(rump, ahead, -0.1), back, 0.06), 0.085, add(add(rump, ahead, -0.2), back, 0.05), 0.06)]; // prettier-ignore

  /** The joint between two bones, bent to `way`. */
  const joint = (a: V3, b: V3, one: number, two: number, way: V3): V3 => {
    const line = add(b, a, -1);
    const far = Math.max(1e-4, Math.hypot(...line));
    const f = Math.min(far, one + two - 0.004);
    const s = (one * one - two * two + f * f) / (2 * f);
    const out = Math.sqrt(Math.max(0, one * one - s * s));
    const n = times(line, 1 / far);
    return add(add(a, n, (s * far) / f), unit(add(way, n, -dot(way, n))), out);
  };
  interface Leg {
    readonly pieces: Piece[];
    readonly paw: V3;
    readonly on: V3;
    readonly side: V3;
    readonly over: V3;
    /** How far it stands before the body, towards us. */
    readonly near: number;
    readonly root: V3;
    readonly bare: number;
  }
  const heart = along(spine, last / 2);
  const legs = paws.map((paw, i): Leg => {
    const left = i % 2 === 0 ? 1 : -1;
    const front = i < 2;
    const { at, on, side, over } = axesAt(front ? 4 : 1);
    const flat = unit(toes[front ? 0 : 1]);
    const beside = unit(cross(Math.abs(flat[2]) > 0.8 ? [-1, 0, 0] : [0, 0, 1], flat));
    const sole = cross(flat, beside);
    const foot: V3 = add(paw, sole, 0.075);
    const root = front
      ? add(add(at, side, left * 0.15), over, -0.08)
      : add(add(at, side, left * 0.15), over, -0.06);
    const wrist = add(foot, flat, front ? -0.03 : -0.08);
    const bent = front
      ? joint(root, wrist, 0.32, 0.34, add(add(times(on, -1), over, -0.2), side, left * splay[0] * 1.4)) // prettier-ignore
      : joint(root, wrist, 0.34, 0.34, add(add(times(on, knees), over, 0.15), side, left * splay[1])); // prettier-ignore
    const [r0, r1, r2] = front ? [0.2, 0.15, 0.118] : [0.23, 0.175, 0.12];
    return {
      pieces: [
        bone(root, r0, bent, r1),
        bone(bent, r1, wrist, r2),
        round(
          add(foot, flat, front ? 0.05 : 0.04),
          times(flat, front ? 0.15 : 0.19),
          times(beside, front ? 0.125 : 0.12),
          times(sole, 0.085),
        ),
        ...(front ? [] : [round(between(root, bent, 0.35), times(on, 0.24), times(over, 0.25), times(side, 0.15))]), // prettier-ignore
      ],
      paw: foot,
      on: flat,
      side: beside,
      over: sole,
      near: (cast([heart[0], heart[1], bent[2]])[2] - cast(bent)[2]) / size,
      root,
      bare: front ? 0.2 : 0.24,
    };
  });

  // The head: a round skull, cheeks, a long muzzle, and two ears like coins, well apart.
  const [fwd, lft, top] = headWays(pose);
  const face = ([x, y, z]: V3): V3 =>
    add(add(add(pose.head, fwd, x * HEAD), lft, y * HEAD), top, z * HEAD);
  const lump = (at: V3, [rx, ry, rz]: V3): Piece =>
    round(face(at), times(fwd, rx * HEAD), times(lft, ry * HEAD), times(top, rz * HEAD));
  const snout = [
    bone(face([0.16, 0, -0.055]), 0.118 * HEAD, face([0.32, 0, -0.075]), 0.088 * HEAD),
    lump([0.2, 0, -0.1], [0.15, 0.115, 0.075]),
  ];
  const skull = [
    lump([-0.02, 0, 0.01], [0.23, 0.235, 0.215]),
    lump([0.02, 0.115, -0.065], [0.17, 0.14, 0.145]),
    lump([0.02, -0.115, -0.065], [0.17, 0.14, 0.145]),
    ...snout,
  ];
  const earAt = (left: 1 | -1): V3 => {
    const back = ears[left === 1 ? 0 : 1];
    return [-0.05 - 0.07 * back, left * (0.19 + 0.035 * back), 0.185 - 0.045 * back];
  };
  const earPieces = ([1, -1] as const).map((left) => {
    const [x, y, z] = earAt(left);
    const shut = 1 - 0.45 * ears[left === 1 ? 0 : 1];
    return [
      lump([x, y, z], [0.05, 0.088 * shut, 0.092]),
      lump([x, y * 0.86, z - 0.06], [0.06, 0.075, 0.06]),
    ];
  });

  // ---- The grid they are worked out on.
  const all = [trunk, tail, skull, ...earPieces, ...legs.map(({ pieces }) => pieces)].flat();
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const one of all) {
    const ends: readonly (readonly [V2, number, number])[] =
      'axes' in one
        ? [
            [
              one.at,
              Math.hypot(...one.axes.map(([x]) => x)),
              Math.hypot(...one.axes.map(([, y]) => y)),
            ],
          ]
        : [
            [one.at, one.r, one.r],
            [one.to, one.end, one.end],
          ];
    for (const [[x, y], w, h] of ends) {
      [x0, y0] = [Math.min(x0, x - w), Math.min(y0, y - h)];
      [x1, y1] = [Math.max(x1, x + w), Math.max(y1, y + h)];
    }
  }
  const { canvas } = g;
  if (x1 < -40 || y1 < -40 || x0 > canvas.width + 40 || y0 > canvas.height + 40) return;
  const pad = fat * 6;
  const box = [
    Math.max(x0, -pad),
    Math.max(y0, -pad),
    Math.min(x1, canvas.width + pad),
    Math.min(y1, canvas.height + pad),
  ] as const;
  const cell = Math.min(4, Math.max(1, tall / 90));
  const grid: Grid = gridOver(box, cell, Math.max(6, tall * 0.09));
  const field = (pieces: readonly Piece[]): Field => {
    const out = empty(grid);
    for (const one of pieces) {
      if ('axes' in one) ball(grid, out, one.at, one.axes);
      else taper(grid, out, one.at, one.r, one.to, one.end);
    }
    return close(grid, out);
  };
  const lines = (one: Field): V2[][] => rings(grid, one).map((loop) => calm(loop, cell * 1.25, 3));
  /** Pieces grown into each other, as flesh is. */
  const grown = (pieces: readonly Piece[], k: number): Field =>
    pieces
      .slice(1)
      .reduce((sum, one) => join(sum, field([one]), tall * k), field(pieces.slice(0, 1)));

  const trunkField = join(field(trunk), field(tail), tall * 0.05);
  const bareSkull = grown(skull, 0.05 * HEAD);
  const skullField = earPieces.reduce(
    (sum, pieces) => join(sum, field(pieces), tall * 0.02),
    bareSkull,
  );
  const legFields = legs.map(({ pieces }) => grown(pieces, 0.06));

  if (shadow !== undefined) {
    let whole = join(trunkField, skullField, tall * 0.06);
    for (const one of legFields) whole = join(whole, one, tall * 0.05);
    g.fillStyle = shadow;
    fill(g, lines(whole));
    return;
  }

  // ---- What stands before what.
  const { on: nape } = axesAt(last);
  const chest = along(spine, last);
  const headAway = cast(pose.head)[2] > cast(chest)[2] + 0.06 * size && dot(fwd, toEye(pose.head)) < -0.2; // prettier-ignore
  const nearOf = (i: number): number => legs[i]?.near ?? 0;
  const farLegs = [0, 1, 2, 3].filter((i) => nearOf(i) <= 0).sort((a, b) => nearOf(a) - nearOf(b));
  const nearLegs = [0, 1, 2, 3].filter((i) => nearOf(i) > 0).sort((a, b) => nearOf(a) - nearOf(b));

  const inkOf = (much: number): CanvasGradient => {
    const ink = g.createLinearGradient(0, y0, 0, y1);
    ink.addColorStop(0, rgb(INK.high, light * much));
    ink.addColorStop(0.42, rgb(INK.mid, light * much));
    ink.addColorStop(1, rgb(INK.low, light * much));
    return ink;
  };
  /** The dark of a part, with the light it holds: more above than below. */
  const inside = (loops: readonly V2[][], much = 1): void => {
    g.fillStyle = rgb([15, 9, 8], light);
    fill(g, loops);
    const lit = g.createLinearGradient(0, y0, 0, y1);
    lit.addColorStop(0, rgb(INK.coat, 0.62 * much * glow * light));
    lit.addColorStop(0.5, rgb(INK.coat, 0.34 * much * glow * light));
    lit.addColorStop(1, rgb(INK.coat, 0.2 * much * glow * light));
    g.fillStyle = lit;
    fill(g, loops);
  };
  const around = (loops: readonly V2[][], width: number, wide?: (p: V2) => number): void => {
    for (const loop of loops) lay(g, loop, (i) => width * (wide?.(loop[i] ?? [0, 0]) ?? 1), true);
  };
  const [dim, bright] = [inkOf(0.6), inkOf(1)];
  const bare = (root: V3, r: number, fades = 0.14): ((p: V2) => number) => {
    const [x, y] = spot(root);
    const s = scaleAt(root);
    return ([px, py]) => smooth((Math.hypot(px - x, py - y) / s - r) / fades);
  };
  /** A line only where it lies on `body`. */
  const upon =
    (body: Field, thin = 0.05) =>
    ([x, y]: V2): number =>
      smooth((-depthAt(grid, body, x, y) - fat * 0.6) / (tall * thin));
  const before =
    (one: Field | undefined) =>
    ([x, y]: V2): boolean =>
      one !== undefined && depthAt(grid, one, x, y) < 0;

  const drawToes = (i: number, much: number): void => {
    const leg = legs[i];
    if (leg === undefined || tall < 70) return;
    const hide = nearLegs.slice(nearLegs.indexOf(i) + 1).map((k) => before(legFields[k]));
    // Seen from under it is a sole: a pad, and the toes in a row over it.
    const under = dot(times(leg.over, -1), toEye(leg.paw));
    if (i > 1 && under > 0.35) {
      const pad = (f: number, s: number, rf: number, rs: number): void => {
        const at = add(add(add(leg.paw, leg.on, f), leg.side, s), leg.over, -0.085);
        const [x, y] = spot(at);
        if (hide.some((one) => one([x, y]))) return;
        const [a, b] = [fall(at, times(leg.on, rf)), fall(at, times(leg.side, rs))];
        const loop = Array.from({ length: 16 }, (_, k): V2 => {
          const w = (k / 16) * Math.PI * 2;
          return [
            x + a[0] * Math.cos(w) + b[0] * Math.sin(w),
            y + a[1] * Math.cos(w) + b[1] * Math.sin(w),
          ];
        });
        g.fillStyle = rgb(INK.tan, 0.85 * much * light);
        fill(g, [loop]);
      };
      pad(-0.0, 0, 0.082, 0.078);
      for (const k of [-1.5, -0.5, 0.5, 1.5]) pad(0.145 - 0.012 * k * k, k * 0.05, 0.026, 0.021);
      return;
    }
    if (dot(leg.on, toEye(leg.paw)) < -0.3) return;
    for (const k of [-0.5, 0, 0.5]) {
      const places = [0.195, 0.17, 0.115].map((x, n) =>
        spot(
          add(
            add(add(leg.paw, leg.on, x - 0.045 * k * k), leg.side, k * 0.125),
            leg.over,
            [-0.03, 0.03, 0.068][n] ?? 0,
          ),
        ),
      );
      if (places.some((p) => hide.some((one) => one(p)))) continue;
      g.fillStyle = rgb(INK.mid, 0.8 * much * light);
      lay(g, soft(places), stroke(13, fat * 0.55, 0.2, 0.7));
    }
  };

  for (const i of farLegs) {
    const loops = lines(legFields[i] ?? trunkField);
    inside(loops, 0.45);
    g.fillStyle = dim;
    around(loops, fat * 0.85);
  }
  const headLoops = lines(skullField);
  if (headAway) {
    inside(headLoops);
    g.fillStyle = bright;
    around(headLoops, fat);
  }

  // The body, with the legs on our side and the head grown into it.
  let body = trunkField;
  if (!headAway) body = join(body, skullField, tall * 0.07);
  const whole = nearLegs.reduce(
    (sum, i) => join(sum, join(body, legFields[i] ?? body, tall * 0.06), 0),
    body,
  );
  const loops = lines(whole);
  inside(loops);
  g.fillStyle = bright;
  around(loops, fat);

  // Its fur: short strokes that lie along its back and its sides.
  const covered = (p: V2): boolean =>
    (!headAway && before(skullField)(p)) || nearLegs.some((i) => before(legFields[i])(p));
  if (tall > 60) {
    for (let k = 0; k < 44; k++) {
      const [u, v] = [(k * 0.7548777 + 0.31) % 1, (k * 0.5698403 + 0.17) % 1];
      const s = 0.35 + u * (last - 0.75);
      const a = (v * 2 - 1) * 2.1;
      const places = [0, 0.5, 1].map((f): { p: V3; n: V3 } => {
        const { at, side, over } = axesAt(s - 0.34 * f);
        const [high, wide] = girth(s - 0.34 * f);
        const b = a + Math.sign(a) * 0.12 * f;
        const out = add(times(over, Math.cos(b) * high), side, Math.sin(b) * wide);
        return { p: add(at, out, 0.93), n: unit(out) };
      });
      const flat = places.map(({ p }) => spot(p));
      if (places.some(({ p, n }) => dot(n, toEye(p)) < 0.34) || flat.some(covered)) continue;
      g.fillStyle = rgb(INK.fur, 0.42 * light * glow);
      lay(g, soft(flat, false, 3), stroke(7, fat * 0.62, 0.2, 0.85));
    }
  }

  // The lines of the legs that stand before the body.
  for (const [n, i] of nearLegs.entries()) {
    const [leg, one] = [legs[i], legFields[i]];
    if (leg === undefined || one === undefined) continue;
    const others = nearLegs.slice(0, n).map(
      (k) =>
        ([x, y]: V2): number =>
          smooth(0.2 - depthAt(grid, legFields[k] ?? body, x, y) / fat),
    );
    const from = bare(leg.root, leg.bare);
    const onBody = upon(body);
    const over = nearLegs.slice(n + 1).map((k) => before(legFields[k]));
    if (!headAway) over.push(before(skullField));
    // No line of its thighs runs over its belly: seen small it would be a mark there.
    if (i > 1 && lap > 0.5) over.push(before(field([belly])));
    g.fillStyle = bright;
    around(lines(one), fat * 0.85, (p) =>
      over.some((hides) => hides(p))
        ? 0
        : from(p) * Math.max(onBody(p), ...others.map((other) => other(p))),
    );
  }
  for (const i of nearLegs) drawToes(i, 1);
  if (headAway) return;

  // ---- The head, before its neck.
  const rest = nearLegs.reduce((sum, i) => join(sum, legFields[i] ?? sum, 0), trunkField);
  const clipTo = (shapes: readonly V2[][]): void => {
    g.beginPath();
    for (const loop of shapes) {
      loop.forEach(([x, y], i) => {
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
    }
    g.clip();
  };
  const neck = along(spine, last - 0.4);
  const facesUs = smooth((dot(unit([nape[0], nape[1], 0.001]), toEye(neck)) - 0.2) / 0.4);
  const looksUs = smooth((dot(fwd, toEye(pose.head)) - 0.1) / 0.4);
  const jaw = bare(neck, 0.22 * (1 - Math.max(facesUs, looksUs)), 0.16);
  const onRest = upon(rest);
  g.save();
  clipTo(headLoops);
  inside(headLoops, 1.15);
  g.restore();
  g.fillStyle = bright;
  around(headLoops, fat, (p) => jaw(p) * onRest(p));

  /** Whether a place of the face is to be seen: its skin looks our way. */
  const faces = (at: V3, n: V3): number =>
    dot(unit(add(add(times(fwd, n[0]), lft, n[1]), top, n[2])), toEye(face(at)));
  const disc = (at: V3, a: V3, b: V3): V2[] => {
    const [x, y] = spot(at);
    const [p, q] = [fall(at, a), fall(at, b)];
    return Array.from({ length: 24 }, (_, k): V2 => {
      const w = (k / 24) * Math.PI * 2;
      return [
        x + p[0] * Math.cos(w) + q[0] * Math.sin(w),
        y + p[1] * Math.cos(w) + q[1] * Math.sin(w),
      ];
    });
  };
  g.save();
  clipTo(headLoops);
  for (const left of [1, -1] as const) {
    const [x, y, z] = earAt(left);
    const shown = smooth((faces([x, y, z], [1, left * 0.2, 0.1]) - 0.1) / 0.4);
    if (shown <= 0) continue;
    g.fillStyle = rgb(INK.tan, 0.42 * shown * light);
    const shut = 1 - 0.45 * ears[left === 1 ? 0 : 1];
    fill(g, [disc(face([x + 0.045, y, z - 0.004]), times(lft, 0.052 * HEAD * shut), times(top, 0.056 * HEAD))]); // prettier-ignore
  }
  // The muzzle is tan, up to between the eyes.
  const front = smooth((dot(fwd, toEye(pose.head)) + 0.45) / 0.3);
  const muzzle = lines(grown(snout, 0.05 * HEAD));
  const [nx, ny] = spot(face([0.33, 0, -0.03]));
  const wide = 0.3 * HEAD * scaleAt(pose.head);
  const tan = g.createRadialGradient(nx, ny, 0, nx, ny, wide);
  tan.addColorStop(0, rgb([222, 172, 120], 0.95 * front * light));
  tan.addColorStop(0.62, rgb([172, 116, 74], 0.92 * front * light));
  tan.addColorStop(1, rgb([92, 58, 40], 0.5 * front * light));
  g.fillStyle = tan;
  fill(g, muzzle);
  g.restore();

  // Its eyes: round, dark and calm, with a light in each.
  for (const left of [1, -1] as const) {
    const at: V3 = [0.185, left * 0.108, 0.052];
    // The one on the far side is gone before it is a sliver on the bridge of its nose.
    const far = dot(lft, toEye(pose.head)) * left < 0;
    const seen = smooth((faces(at, [0.9, left * 0.42, 0.12]) - (far ? 0.36 : 0.16)) / (far ? 0.1 : 0.2)) * light; // prettier-ignore
    if (seen <= 0.01) continue;
    const across = unit(add(times(lft, 1), fwd, -0.4 * left));
    const open = mix(0.1, 1, clamp(eyes));
    const ring = (k: number): V2[] =>
      disc(face(at), times(across, 0.04 * k * HEAD), times(top, 0.044 * k * open * HEAD));
    if (open <= 0.4) {
      // Shut: one round line of light where the lid lies, or the eye is gone for as long as it blinks.
      const lid = [-1, -0.5, 0, 0.5, 1].map(
        (u) =>
        spot(add(add(face(at), across, 0.047 * u * HEAD), top, (0.012 - 0.026 * (1 - u * u)) * HEAD)), // prettier-ignore
      );
      g.fillStyle = rgb(INK.mid, seen);
      lay(g, soft(lid, false, 4), stroke(16, fat * 1.05, 0.2, 0.2));
      continue;
    }
    g.fillStyle = rgb([216, 150, 92], 0.95 * seen);
    fill(g, [ring(1.16)]);
    g.fillStyle = rgb(INK.iris, seen);
    fill(g, [ring(0.98)]);
    g.fillStyle = rgb([10, 6, 6], seen);
    fill(g, [ring(0.82)]);
    const r = 0.013 * HEAD * scaleAt(pose.head);
    const [hx, hy] = spot(add(add(face(at), across, 0.012 * HEAD), top, 0.017 * HEAD));
    g.fillStyle = rgb([255, 255, 250], seen);
    g.beginPath();
    g.arc(hx, hy, Math.max(0.9, r), 0, 7);
    g.fill();
  }

  // Its nose, dark and wide, and a calm mouth.
  if (front > 0.02) {
    const nose = disc(face([0.398, 0, -0.045]), times(lft, 0.056 * HEAD), add(times(top, 0.04 * HEAD), fwd, -0.02 * HEAD)); // prettier-ignore
    g.fillStyle = rgb([18, 10, 10], front * light);
    fill(g, [nose]);
    g.fillStyle = rgb(INK.high, 0.9 * front * light);
    lay(g, nose, () => fat * 0.34, true);
    if (tall > 55) {
      const [sx, sy] = spot(face([0.41, 0.014, -0.022]));
      g.beginPath();
      g.arc(sx, sy, Math.max(0.8, 0.011 * HEAD * scaleAt(pose.head)), 0, 7);
      g.fill();
      g.fillStyle = rgb([34, 18, 14], 0.95 * front * light);
      lay(g, soft([spot(face([0.4, 0, -0.085])), spot(face([0.385, 0, -0.125]))], false, 3), () => fat * 0.5); // prettier-ignore
      for (const left of [1, -1]) {
        if (faces([0.32, left * 0.06, -0.12], [0.6, left * 0.8, -0.2]) < -0.05) continue;
        const smile = (
          [
            [0.385, 0, -0.125],
            [0.365, left * 0.035, -0.145],
            [0.315, left * 0.07, -0.142],
            [0.25, left * 0.098, -0.118],
          ] as const
        ).map((p) => spot(face(p)));
        lay(g, soft(smile, false, 5), stroke(16, fat * 0.55, 0.05, 0.6));
      }
    }
  }
}

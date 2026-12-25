/**
 * A toy person made of blocks, drawn in the same light as everything else here: dark blocks with one
 * glowing line around each, a square head with two dots and a line for a face.
 *
 * Every block stands in the room with its own turn, so a person is right from every side and in
 * every pose. A pose is a set of shares from 0 to 1 that may be mixed: half a shrug is a small one.
 * Pure: the same person from the same place gives the same lines.
 */
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';
import { band } from './strokes.ts';
import type { V2 } from './strokes.ts';

type V3 = readonly [number, number, number];
type RGB = readonly [number, number, number];
type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Colors a person may wear. None is blue: that is a school that closed. */
export const WEAR = {
  cream: [255, 236, 204],
  coral: [255, 122, 84],
  yellow: [255, 205, 74],
  rose: [255, 138, 160],
  sage: [150, 206, 128],
  lilac: [196, 158, 250],
  rust: [206, 92, 48],
  gray: [150, 156, 166],
  dark: [74, 70, 78],
} as const satisfies Record<string, RGB>;
export type Wear = keyof typeof WEAR;

const SKINS: readonly RGB[] = [[255, 196, 144], [172, 104, 66], [230, 160, 108], [120, 74, 52]]; // prettier-ignore
const HAIRS: readonly RGB[] = [[140, 72, 32], [58, 36, 34], [236, 160, 62], [40, 28, 32], [206, 86, 40], [186, 186, 192]]; // prettier-ignore

export interface Block {
  /** Where the feet are, in the room, and how tall: pixels of the ground from the feet to the crown. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** Which way they face: 0 to the right, a quarter turn (Math.PI / 2) to come towards us. */
  readonly turn: number;
  /** A child has a larger head on a shorter body. `size` is the whole height all the same. */
  readonly age?: 'grown' | 'child';
  readonly kind?: number;

  /** Where the feet are in their round (radians: `strideOf` says how far one goes), at a walk or a run. */
  readonly step?: number;
  readonly walk?: number;
  readonly run?: number;
  /** The head: turned to their left, nodding down, tipped to a side (radians). */
  readonly look?: number;
  readonly nod?: number;
  readonly tilt?: number;
  /** Both arms up. */
  readonly cheer?: number;
  /** The right arm straight ahead, `aim` radians up from level; `side` turns it to their left. */
  readonly point?: number;
  readonly aim?: number;
  readonly side?: number;
  /** Shoulders and hands up: who knows. */
  readonly shrug?: number;
  /** Both hands before the chest, under what they carry. */
  readonly carry?: number;
  /** Down on a chair; on the ground itself with `floor`. */
  readonly sit?: number;
  readonly floor?: boolean;
  /** Their room lies on its back, the head away from us: the light still falls from above. */
  readonly onBack?: boolean;
  /** How far they lean ahead (radians), and how far the feet are off the ground, in heights. */
  readonly lean?: number;
  readonly hop?: number;
  readonly mood?: 'flat' | 'smile' | 'oh';
  /** 1 with the eyes shut. */
  readonly blink?: number;
  /** Big sunglasses: 1 on the nose, less while they come down on it; and where a glint is on them, 0 to 1. */
  readonly shades?: number;
  readonly glint?: number;
  /** How much of the two stripes of sunscreen is on the cheeks: first on one, then on the other. */
  readonly cream?: number;

  readonly shirt: Wear;
  readonly pants?: Wear;
  readonly hair?: 'short' | 'long' | 'bun' | 'none';
  readonly hat?: 'beanie' | 'cap' | 'none';
  readonly hatWear?: Wear;
  readonly scarf?: Wear;
  readonly bag?: Wear;
  readonly vest?: boolean;
  /** A box in their hands: how wide, deep and high, in their own height. */
  readonly box?: { readonly size: V3; readonly wear: Wear };
  /** Something else there: drawn at this place of the picture, `unit` pixels for their height. */
  readonly thing?: (g: G, at: V2, unit: number) => void;

  readonly light?: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const lerp = (a: V3, b: V3, t: number): V3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const blend = (a: RGB, b: RGB, t: number): RGB => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const ink = ([r, g, b]: RGB, a = 1): string =>
  `rgb(${r.toFixed(0)} ${g.toFixed(0)} ${b.toFixed(0)} / ${a.toFixed(3)})`;
const NIGHT: RGB = [16, 10, 10];
const GLOW: RGB = [255, 240, 214];

/** Turned by `a` in the plane of ahead and up: a leg swings so. */
const swing = ([f, l, u]: V3, a: number): V3 => {
  const [c, n] = [Math.cos(a), Math.sin(a)];
  return [f * c - u * n, l, f * n + u * c];
};

/** How far a person of height 1 comes in one whole round of `step` (two steps). */
export const strideOf = ({ run = 0, age = 'grown' }: Pick<Block, 'run' | 'age'>): number =>
  mix(0.78, 1.7, run) * (age === 'child' ? 0.82 : 1);

/** The parts of a body, in heights: ahead, to their left, up. */
interface Shape {
  readonly hip: number;
  readonly leg: number;
  readonly legs: number;
  readonly body: V3;
  readonly arm: number;
  readonly long: number;
  readonly head: V3;
}
const GROWN: Shape = {
  hip: 0.36,
  leg: 0.075,
  legs: 0.082,
  body: [0.088, 0.168, 0.33],
  arm: 0.058,
  long: 0.3,
  head: [0.128, 0.142, 0.27],
};
const CHILD: Shape = {
  hip: 0.27,
  leg: 0.082,
  legs: 0.09,
  body: [0.098, 0.18, 0.3],
  arm: 0.062,
  long: 0.31,
  head: [0.172, 0.194, 0.37],
};

/** One block: where it starts, its three ways, how far it goes along each, and what it is made of. */
interface Part {
  readonly from: V3;
  readonly ahead: V3;
  readonly aside: V3;
  readonly along: V3;
  readonly half: readonly [ahead: number, aside: number];
  readonly long: number;
  readonly wear: RGB;
  /** Drawn later than its middle says, for what lies on something. */
  readonly near: number;
  readonly face?: boolean;
  /** It hangs on this side of them: seen from the other one everything else is before it. */
  readonly hangs?: 'front' | 'back';
  /** These sides of it are inside something else: no line runs there. */
  readonly shut?: readonly string[];
  readonly marks?: (paint: Paint) => void;
}
interface Paint {
  readonly g: G;
  /** A point on a side of the block: `s` its way out, `a` across, `b` along (both -1 to 1). */
  readonly on: (side: 'front' | 'back', a: number, b: number) => V2;
  readonly sees: (side: 'front' | 'back') => boolean;
  readonly unit: number;
  readonly line: RGB;
}

interface Bones {
  readonly parts: readonly Part[];
  /** The middle of the hands, and each hand. */
  readonly hands: { readonly mid: V3; readonly left: V3; readonly right: V3 };
}

function bones(who: Block): Bones {
  const { step = 0, walk = 0, run = 0, look = 0, nod = 0, tilt = 0, kind = 0 } = who;
  const { cheer = 0, point = 0, aim = 0, side = 0, shrug = 0, carry = 0, sit = 0 } = who;
  const { shirt, hair = 'short', hat = 'none', scarf, bag, vest = false, box } = who;
  const m = who.age === 'child' ? CHILD : GROWN;
  const goes = Math.max(walk, run);
  const lean = (who.lean ?? 0) + 0.2 * run;
  // It comes down on every step and up between them; at a run the feet leave the ground.
  const bob = goes * 0.016 * Math.abs(Math.cos(step)) + run * 0.05 * Math.abs(Math.cos(step));
  const seat = who.floor === true ? 0.075 : m.hip * 0.62;
  const hip = mix(m.hip, seat, sit) + bob;
  const skin = SKINS[kind % SKINS.length] ?? NIGHT;
  const top = WEAR[shirt];
  const pants = WEAR[who.pants ?? 'dark'];
  const parts: Part[] = [];

  // Legs of two blocks, so a knee can bend; standing they are one.
  for (const left of [1, -1] as const) {
    const round = step + (left > 0 ? 0 : Math.PI);
    const reach = mix(0.56 * walk, 0.95, run);
    const lifts = Math.max(0, Math.cos(round));
    const thigh = mix(Math.sin(round) * reach + run * 0.25 * lifts, Math.PI / 2 - 0.04, sit);
    const bent = mix(
      goes * mix(0.35, 1.5, run) * lifts + run * 0.25,
      who.floor === true ? 0 : Math.PI / 2 - 0.04,
      sit,
    );
    const from: V3 = [0, left * m.legs, hip];
    const down: V3 = [0, 0, -1];
    const upper = swing(down, thigh);
    const lower = swing(down, thigh - bent);
    const half = m.hip / 2;
    const knee = add(from, upper, half);
    const block = (at: V3, way: V3, long: number, wear: RGB, near: number, wide = m.leg): Part => ({
      from: at,
      ahead: unit(cross([0, 1, 0], way)),
      aside: [0, 1, 0],
      along: way,
      half: [wide * 0.98, wide],
      long,
      wear,
      near,
    });
    // Straight, it is one block; bent, two that meet at the knee.
    if (bent < 0.12) parts.push(block(from, upper, half * 1.6, pants, 0.02 * sit));
    else {
      parts.push(
        block(from, upper, half + m.leg * 0.7, pants, 0.02 * sit),
        block(knee, lower, half * 0.62, pants, 0.03 * sit),
      );
    }
    parts.push(
      block(add(knee, lower, half * 0.56), lower, half * 0.44, blend(pants, GLOW, 0.55), 0.035 * sit, m.leg * 1.06),
    ); // prettier-ignore
  }

  // The body leans about the hips.
  const up = unit([Math.sin(lean), 0, Math.cos(lean)]);
  const front = unit([Math.cos(lean), 0, -Math.sin(lean)]);
  const base: V3 = [0, 0, hip];
  const at = ([f, l, u]: V3): V3 => add(add(add(base, front, f), [0, 1, 0], l), up, u);
  const [bf, bl, bu] = m.body;
  parts.push({
    from: at([0, 0, -0.01]),
    ahead: front,
    aside: [0, 1, 0],
    along: up,
    half: [bf, bl],
    long: bu + 0.01,
    wear: vest ? WEAR.yellow : top,
    near: 0.05,
    marks: ({ g, on, sees, unit: px, line }) => {
      for (const way of ['front', 'back'] as const) {
        if (!sees(way)) continue;
        const stroke = (from: V2, to: V2, wide: number, color: string): void => {
          g.strokeStyle = color;
          g.lineWidth = wide * px;
          g.beginPath();
          g.moveTo(...on(way, ...from));
          g.lineTo(...on(way, ...to));
          g.stroke();
        };
        if (vest) {
          // Two bright bands, and it is open in front.
          for (const a of [-0.62, 0.62]) stroke([a, 0.96], [a, -0.96], 0.028, ink(GLOW, 0.95));
          stroke([-0.94, -0.35], [0.94, -0.35], 0.03, ink(GLOW, 0.95));
          if (way === 'front') stroke([0, 0.96], [0, -0.96], 0.012, ink(NIGHT, 0.8));
        } else if (bag !== undefined && way === 'front') {
          for (const a of [-0.6, 0.6]) stroke([a, 0.95], [a * 0.95, 0.02], 0.026, ink(WEAR[bag]));
        } else if (way === 'front') {
          stroke([-0.3, 0.97], [0, 0.72], 0.01, ink(line, 0.7));
          stroke([0, 0.72], [0.3, 0.97], 0.01, ink(line, 0.7));
        }
      }
    },
  });
  if (bag !== undefined) {
    parts.push({
      from: at([-bf - 0.062, 0, bu * 0.12]),
      ahead: front,
      aside: [0, 1, 0],
      along: up,
      half: [0.066, bl * 0.8],
      long: bu * 0.82,
      wear: WEAR[bag],
      near: 0.01,
      hangs: 'back',
      marks: ({ g, on, sees, unit: px, line }) => {
        if (!sees('back')) return;
        g.strokeStyle = ink(line, 0.85);
        g.lineWidth = px * 0.01;
        const pocket = ([[-0.6, -0.1], [0.6, -0.1], [0.6, -0.75], [-0.6, -0.75]] as const).map(([a, b]) => on('back', a, b)); // prettier-ignore
        g.beginPath();
        pocket.forEach(([x, y], i) => {
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        });
        g.closePath();
        g.stroke();
      },
    });
  }

  // Arms: the ways of the upper and the lower half, ahead, out and up, for each pose.
  type Arm = readonly [V3, V3];
  const hand: Record<'left' | 'right', V3> = { left: [0, 0, 0], right: [0, 0, 0] };
  for (const left of [1, -1] as const) {
    const back = -Math.sin(step + (left > 0 ? 0 : Math.PI));
    const swung = back * mix(0.5 * walk, 1.05, run);
    let arm: Arm = [
      swing([0, 0.07, -1], swung),
      swing([0.02, 0.05, -1], swung + 0.12 * walk + run * 1.35),
    ];
    const pose = (to: Arm, much: number): void => {
      if (much <= 0) return;
      const share = clamp(much);
      // By way of the side, so an arm that goes up does not go through the body.
      const out: V3 = [0.25, 0.9 * Math.sin(share * Math.PI), 0];
      arm = [
        unit(add(lerp(unit(arm[0]), unit(to[0]), share), out, 0.55 * Math.sin(share * Math.PI))),
        unit(add(lerp(unit(arm[1]), unit(to[1]), share), out, 0.55 * Math.sin(share * Math.PI))),
      ];
    };
    pose([[0.3, 0.02, -0.9], [0.98, -0.16, -0.06]], carry); // prettier-ignore
    pose([[0.1, 0.42, -0.8], [0.42, 0.95, 0.34]], shrug); // prettier-ignore
    pose([[0.05, 0.36, 1], [0.02, 0.2, 1]], cheer); // prettier-ignore
    if (left < 0) {
      const way: V3 = [
        Math.cos(aim) * Math.cos(side),
        -Math.cos(aim) * Math.sin(side),
        Math.sin(aim),
      ];
      pose([way, way], point);
    }
    const [upper, lower] = arm
      .map((way) => unit(way))
      .map(([f, o, u]): V3 => {
        const [ax, az] = [front, up];
        return unit(add(add(add([0, 0, 0], ax, f), [0, 1, 0], o * left), az, u));
      }) as [V3, V3];
    const lift = 0.035 * shrug + 0.03 * cheer;
    const shoulder = at([0, left * (bl + m.arm * 1.02), bu - m.arm * 0.85 + lift]);
    const half = m.long / 2;
    const elbow = add(shoulder, upper, half);
    const block = (
      from: V3,
      way: V3,
      long: number,
      wear: RGB,
      wide: number,
      near: number,
    ): Part => {
      const over = Math.abs(way[1]) > 0.8 ? ([0, 0, 1] as V3) : ([0, 1, 0] as V3);
      const ahead = unit(cross(over, way));
      return {
        from,
        ahead,
        aside: unit(cross(way, ahead)),
        along: way,
        half: [wide, wide],
        long,
        wear,
        near,
      };
    };
    const bends = upper[0] * lower[0] + upper[1] * lower[1] + upper[2] * lower[2] < 0.97;
    const near = 0.045 * Math.max(carry, point * (left < 0 ? 1 : 0));
    const start = add(shoulder, upper, -m.arm * 0.95);
    if (bends) {
      parts.push(
        block(start, upper, half + m.arm * 1.75, top, m.arm, near),
        block(add(elbow, lower, -m.arm * 0.7), lower, half * 0.62 + m.arm * 0.7, top, m.arm * 0.98, near + 0.004),
      ); // prettier-ignore
    } else parts.push(block(start, upper, half * 1.6 + m.arm * 0.95, top, m.arm, near));
    parts.push(
      block(add(elbow, lower, half * 0.56), lower, half * 0.4, skin, m.arm * 1.02, near + 0.008),
    ); // prettier-ignore
    hand[left > 0 ? 'left' : 'right'] = add(elbow, lower, half * 0.9);
  }
  const mid = lerp(hand.left, hand.right, 0.5);

  // The head turns on the neck.
  const [hf, hl, hu] = m.head;
  const [ct, st] = [Math.cos(look), Math.sin(look)];
  let ahead: V3 = add(add([0, 0, 0], front, ct), [0, 1, 0], st);
  let aside: V3 = add(add([0, 0, 0], front, -st), [0, 1, 0], ct);
  let over: V3 = up;
  [ahead, over] = [
    add(add([0, 0, 0], ahead, Math.cos(nod)), over, -Math.sin(nod)),
    add(add([0, 0, 0], over, Math.cos(nod)), ahead, Math.sin(nod)),
  ];
  [aside, over] = [
    add(add([0, 0, 0], aside, Math.cos(tilt)), over, -Math.sin(tilt)),
    add(add([0, 0, 0], over, Math.cos(tilt)), aside, Math.sin(tilt)),
  ];
  const neck = at([0.005, 0, bu + 0.022 - 0.02 * shrug]);
  const slab = (
    [f, l, u]: V3,
    half: readonly [number, number],
    long: number,
    wear: RGB,
    near: number,
    more: Partial<Part> = {},
  ): Part => ({
    from: add(add(add(neck, ahead, f), aside, l), over, u),
    ahead,
    aside,
    along: over,
    half,
    long,
    wear,
    near,
    ...more,
  });
  const { mood = 'flat', blink = 0, shades = 0, glint = 0, cream = 0 } = who;
  parts.push(
    slab([0, 0, 0], [hf, hl], hu, skin, 0.1, {
      face: true,
      marks: ({ g, on, sees, unit: px }) => {
        if (!sees('front')) return;
        const dark = blend(NIGHT, skin, 0.04);
        g.fillStyle = ink(dark);
        g.strokeStyle = ink(dark);
        g.lineCap = 'round';
        const oval = (a: number, b: number, ra: number, rb: number): void => {
          g.beginPath();
          for (let i = 0; i < 20; i++) {
            const w = (i / 20) * Math.PI * 2;
            const [x, y] = on('front', a + Math.cos(w) * ra, b + Math.sin(w) * rb);
            if (i === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.closePath();
          g.fill();
        };
        for (const a of [-0.4, 0.4]) oval(a, -0.02, 0.115, mix(0.165, 0.022, clamp(blink)));
        if (blink < 0.5 && px > 200) {
          g.fillStyle = ink(GLOW, 0.95);
          for (const a of [-0.36, 0.44]) oval(a, 0.05, 0.032, 0.045);
        }
        // A soft blush under the eyes.
        g.fillStyle = ink([255, 110, 90], 0.24);
        for (const a of [-0.66, 0.66]) oval(a, -0.33, 0.17, 0.11);
        if (cream > 0) {
          // As a finger leaves it: thick, and round at both ends.
          g.strokeStyle = ink([255, 252, 240]);
          g.lineWidth = px * 0.036;
          for (const [from, to, much] of [
            [-0.84, -0.5, cream * 2],
            [0.5, 0.84, cream * 2 - 1],
          ] as const) {
            if (much <= 0) continue;
            g.beginPath();
            g.moveTo(...on('front', from, -0.4));
            g.lineTo(...on('front', mix(from, to, clamp(much)), -0.4));
            g.stroke();
          }
          g.strokeStyle = ink(dark);
        }
        g.fillStyle = ink(dark);
        if (mood === 'oh') oval(0, -0.47, 0.13, 0.17);
        else {
          g.lineWidth = Math.max(1.2, px * 0.0115 * (hu / 0.27));
          g.beginPath();
          for (let i = 0; i <= 12; i++) {
            const a = mix(-0.27, 0.27, i / 12);
            const curve = mood === 'smile' ? 0.17 * (1 - (a / 0.27) ** 2) : 0;
            // Under big sunglasses it sits a little lower, so the nose has its place.
            const [x, y] = on('front', a, -0.42 - 0.16 * clamp(shades) - curve);
            if (i === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.stroke();
        }
      },
    }),
  );
  if (shades > 0) {
    parts.push(
      slab(
        [hf + 0.012, 0, hu * (0.375 + 0.95 * (1 - shades))],
        [0.014, hl * 1.06],
        hu * 0.32,
        WEAR.yellow,
        0.2,
        {
          marks: ({ g, on, sees }) => {
            if (!sees('front')) return;
            const pane = (a0: number, a1: number, b0: number, b1: number, slip = 0): void => {
              g.beginPath();
              g.moveTo(...on('front', a0 + slip, b0));
              g.lineTo(...on('front', a1 + slip, b0));
              g.lineTo(...on('front', a1, b1));
              g.lineTo(...on('front', a0, b1));
              g.closePath();
            };
            for (const side of [-1, 1]) {
              const [a0, a1] = side < 0 ? [-0.9, -0.1] : [0.1, 0.9];
              g.save();
              pane(a0, a1, -0.72, 0.72);
              g.fillStyle = ink([20, 12, 22]);
              g.fill();
              g.clip();
              // The evening in them, and a glint that runs over both.
              pane(a0, a1, -0.72, -0.2);
              g.fillStyle = ink([255, 122, 60], 0.5);
              g.fill();
              const at = mix(-1.7, 1.7, glint);
              for (const [from, wide, much] of [[at, 0.26, 0.85], [at + 0.36, 0.09, 0.6], [a0 + 0.12, 0.13, 0.4]] as const) {
                pane(from, from + wide, 0.72, -0.72, 0.3);
                g.fillStyle = ink([255, 246, 220], much);
                g.fill();
              }
              g.restore();
            }
          },
        },
      ),
    ); // prettier-ignore
  }
  const locks = HAIRS[(kind * 5 + 1) % HAIRS.length] ?? NIGHT;
  const g1 = hu * 0.055;
  if (hair !== 'none') {
    const cap = hat === 'none';
    if (cap)
      parts.push(
        slab([-0.004, 0, hu * 0.8], [hf + g1, hl + g1], hu * 0.27, locks, 0.21, {
          shut: ['under'],
        }),
      );
    // Around the back of the head, and for long hair down to the shoulders.
    parts.push(
      slab([-hf * 0.72, 0, hu * 0.28], [hf * 0.34 + g1, hl + g1], hu * 0.58, locks, 0.112, { shut: ['front', 'top', 'under'] }),
    ); // prettier-ignore
    if (hair === 'long') {
      parts.push(
        slab([-hf * 0.72, 0, -hu * 0.34], [hf * 0.34 + g1, hl + g1], hu * 1.2, locks, 0.17, { hangs: 'back', shut: ['front', 'top', 'under'] }),
      ); // prettier-ignore
    }
    if (hair === 'bun' && cap) {
      parts.push(slab([-hf * 0.3, 0, hu * 1.05], [hf * 0.42, hl * 0.42], hu * 0.27, locks, 0.22));
    }
  }
  const wool = WEAR[who.hatWear ?? 'coral'];
  if (hat === 'beanie') {
    parts.push(
      slab([0, 0, hu * 0.92], [hf * 0.94, hl * 0.94], hu * 0.27, wool, 0.24),
      slab([0, 0, hu * 0.72], [hf + g1 * 1.5, hl + g1 * 1.5], hu * 0.24, blend(wool, GLOW, 0.4), 0.25),
      slab([0, 0, hu * 1.17], [hf * 0.3, hl * 0.27], hu * 0.2, GLOW, 0.26),
    ); // prettier-ignore
  } else if (hat === 'cap') {
    parts.push(
      slab([hf * 1.15, 0, hu * 0.76], [hf * 0.55, hl * 0.86], hu * 0.075, blend(wool, NIGHT, 0.2), 0.2),
      slab([0, 0, hu * 0.76], [hf + g1, hl + g1], hu * 0.32, wool, 0.21),
    ); // prettier-ignore
  }
  if (scarf !== undefined) {
    const wrap = WEAR[scarf];
    const sway = 0.5 * goes * Math.sin(step * 2) * 0.3 + run * 0.9;
    const way = unit(add(add([0, 0, 0], up, -1), front, 0.1 - sway));
    parts.push({
      from: at([0, 0, bu - 0.035]),
      ahead: front,
      aside: [0, 1, 0],
      along: up,
      half: [bf + 0.035, bl * 0.86],
      long: 0.085,
      wear: wrap,
      near: 0.075,
    });
    parts.push({
      from: at([bf + 0.03, bl * 0.42, bu]),
      ahead: unit(cross([0, 1, 0], way)),
      aside: [0, 1, 0],
      along: way,
      half: [0.016, 0.045],
      long: bu * 0.62,
      wear: blend(wrap, GLOW, 0.15),
      near: 0.09,
      hangs: 'front',
    });
  }
  if (box !== undefined) {
    const [d, w, h] = box.size;
    const held = add(add(mid, front, d * 0.3), up, 0.02);
    parts.push({
      from: held,
      ahead: front,
      aside: [0, 1, 0],
      along: up,
      half: [d / 2, w / 2],
      long: h,
      wear: WEAR[box.wear],
      near: 0.06,
      marks: ({ g, on, sees, unit: px, line }) => {
        for (const way of ['front', 'back'] as const) {
          if (!sees(way)) continue;
          g.strokeStyle = ink(line, 0.6);
          g.lineWidth = px * 0.012;
          g.beginPath();
          g.moveTo(...on(way, 0, 1));
          g.lineTo(...on(way, 0, 0.35));
          g.stroke();
        }
      },
    });
  }
  return { parts, hands: { mid, ...hand } };
}

/** How a person stands in the room: from their own heights to the picture. */
function stand(room: Room, who: Block) {
  const [c, n] = [Math.cos(who.turn), Math.sin(who.turn)];
  const { x, y, size, hop = 0 } = who;
  const place = ([f, l, u]: V3): V3 => [
    x + (f * c + l * n) * size,
    y + (f * n - l * c) * size,
    (u + hop) * size,
  ];
  return {
    place,
    cast: (p: V3): readonly [number, number, number] => room.cast(...place(p)),
    /** A way of theirs, as a way of the room. */
    way: ([f, l, u]: V3): V3 => [f * c + l * n, f * n - l * c, u],
  };
}

/** Where a person's hands are in the picture, and pixels for one height there. */
export function handsOf(room: Room, who: Block): { left: V2; right: V2; mid: V2; unit: number } {
  const { cast } = stand(room, who);
  const { hands } = bones(who);
  const flat = (p: V3): V2 => {
    const [x, y] = cast(p);
    return [x, y];
  };
  return {
    left: flat(hands.left),
    right: flat(hands.right),
    mid: flat(hands.mid),
    unit: wholeOf(room, who),
  };
}

/** Picture pixels for one height of theirs, seen square on. */
function wholeOf(room: Room, { x, y, size }: Pick<Block, 'x' | 'y' | 'size'>): number {
  const [dx, dy] = [room.eye[0] - x, room.eye[1] - y];
  const long = Math.hypot(dx, dy) || 1;
  const [ax, ay] = room.cast(x, y, size / 2);
  const [bx, by] = room.cast(x - (dy / long) * size, y + (dx / long) * size, size / 2);
  return Math.hypot(bx - ax, by - ay);
}

/** A closed line through `points` with its corners rounded off by `r`. */
function rounded(g: G, points: readonly V2[], r: number): void {
  const n = points.length;
  g.beginPath();
  points.forEach((b, i) => {
    const a = points[(i + n - 1) % n] ?? b;
    const c = points[(i + 1) % n] ?? b;
    const [la, lc] = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const cut = Math.min(r, la * 0.45, lc * 0.45);
    const p: V2 = [
      b[0] + ((a[0] - b[0]) / (la || 1)) * cut,
      b[1] + ((a[1] - b[1]) / (la || 1)) * cut,
    ];
    const q: V2 = [
      b[0] + ((c[0] - b[0]) / (lc || 1)) * cut,
      b[1] + ((c[1] - b[1]) / (lc || 1)) * cut,
    ];
    if (i === 0) g.moveTo(...p);
    else g.lineTo(...p);
    g.quadraticCurveTo(b[0], b[1], q[0], q[1]);
  });
  g.closePath();
}

/** The six sides of a block, each by four of its eight corners (ahead, aside, along: 1 or 0 of each bit). */
const SIDES = [
  { name: 'front', at: [4, 6, 7, 5], out: [1, 0, 0] },
  { name: 'back', at: [0, 1, 3, 2], out: [-1, 0, 0] },
  { name: 'left', at: [2, 3, 7, 6], out: [0, 1, 0] },
  { name: 'right', at: [0, 4, 5, 1], out: [0, -1, 0] },
  { name: 'top', at: [1, 5, 7, 3], out: [0, 0, 1] },
  { name: 'under', at: [0, 2, 6, 4], out: [0, 0, -1] },
] as const;
/** So many soft lines make the glow around a block. */
const HALO = 6;
/** Where the light comes from, in the room: over our left shoulder. */
const LIGHT: V3 = unit([-0.45, 0.6, 0.75]);

interface Seen {
  readonly deep: number;
  readonly draw: () => void;
}

/** One block, ready to be drawn when its turn comes: whatever is farther off goes first. */
function solid(
  g: G,
  part: Part,
  stand: {
    readonly cast: (p: V3) => readonly [number, number, number];
    readonly way: (p: V3) => V3;
    /** Whether we see this side of whoever it belongs to. */
    readonly facing: (side: 'front' | 'back') => boolean;
    readonly size: number;
    /** Picture pixels for one height. */
    readonly whole: number;
  },
): Seen {
  const { whole, facing } = stand;
  const fine = whole > 90;
  const fat = Math.min(6.5, Math.max(1.3, whole * 0.0102));
  const { from, ahead, aside, along, half, long, wear, near, marks } = part;
  const corner = (f: number, l: number, u: number): V3 =>
    add(add(add(from, ahead, f * half[0]), aside, l * half[1]), along, u * long);
  const corners = Array.from({ length: 8 }, (_, i) =>
    stand.cast(corner(i & 4 ? 1 : -1, i & 2 ? 1 : -1, i & 1)),
  );
  const points = corners.map(([x, y]): V2 => [x, y]);
  const [, , deep] = stand.cast(corner(0, 0, 0.5));
  const visible = (at: readonly number[]): boolean => {
    let area = 0;
    at.forEach((k, i) => {
      const [ax, ay] = points[k] ?? [0, 0];
      const [bx, by] = points[at[(i + 1) % at.length] ?? 0] ?? [0, 0];
      area += ax * by - bx * ay;
    });
    return area < 0;
  };
  const line = blend(wear, GLOW, 0.52);
  const sideOf = (side: string): boolean =>
    visible(SIDES.find(({ name }) => name === side)?.at ?? []);
  const open = SIDES.filter(({ name, at }) => part.shut?.includes(name) !== true && visible(at));
  const hidden = part.hangs !== undefined && !facing(part.hangs);
  return {
    deep: deep - (hidden ? -0.5 : near) * stand.size,
    draw: () => {
      if (open.length === 0) return;
      const hull = band(
        part.shut === undefined
          ? points
          : open.flatMap(({ at }) => at.map((k): V2 => points[k] ?? [0, 0])),
      );
      const r = whole * 0.016;
      // A side seen from its edge is no more than a crumb of light.
      const [xs, ys] = [hull.map(([x]) => x), hull.map(([, y]) => y)];
      const [wide, high] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      if (part.shut !== undefined && Math.min(wide, high) < whole * 0.03) return;
      if (fine) {
        // The light it gives off, around it.
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < HALO; k++) {
          rounded(g, hull, r);
          g.strokeStyle = ink(wear, 0.026 + 0.012 * k);
          g.lineWidth = fat * mix(9, 2.2, k / (HALO - 1));
          g.stroke();
        }
        g.globalCompositeOperation = 'source-over';
      }
      rounded(g, hull, r);
      g.fillStyle = ink(blend(NIGHT, wear, 0.3));
      g.fill();
      g.save();
      g.clip();
      for (const { at, out } of open) {
        const [a, b, c] = out;
        const way = stand.way(unit(add(add(add([0, 0, 0], ahead, a), aside, b), along, c)));
        const falls = way[0] * LIGHT[0] + way[1] * LIGHT[1] + way[2] * LIGHT[2];
        g.fillStyle = ink(
          blend(NIGHT, wear, part.face === true ? 0.66 + 0.3 * falls : 0.3 + 0.36 * falls),
        );
        g.beginPath();
        at.forEach((k, i) => {
          const [x, y] = points[k] ?? [0, 0];
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        });
        g.closePath();
        g.fill();
      }
      if (fine) {
        // Where two sides meet: fainter than the line around.
        g.strokeStyle = ink(line, 0.42);
        g.lineWidth = fat * 0.62;
        for (const { at } of open) {
          rounded(
            g,
            at.map((k): V2 => points[k] ?? [0, 0]),
            r * 0.4,
          );
          g.stroke();
        }
      }
      g.restore();
      if (marks !== undefined && whole > 26) {
        marks({
          g,
          unit: whole,
          line,
          sees: sideOf,
          on: (side, a, b) => {
            const [x, y] = stand.cast(corner(side === 'front' ? 1 : -1, a, (b + 1) / 2));
            return [x, y];
          },
        });
      }
      rounded(g, hull, r);
      g.strokeStyle = ink(line);
      g.lineWidth = fat;
      g.stroke();
    },
  };
}

/** Draws a person. Whoever stands farther from us is drawn first by the caller. */
export function drawBlock(g: G, room: Room, who: Block): void {
  const { light = 1 } = who;
  if (light <= 0) return;
  const here = stand(room, who);
  const whole = wholeOf(room, who);
  const [fx, fy, fz] = room.cast(who.x, who.y, 0);
  if (whole < 3 || fz <= 1) return;
  if (
    fx < -whole ||
    fx > g.canvas.width + whole ||
    fy < -whole * 0.4 ||
    fy > g.canvas.height + whole * 1.6
  )
    return;
  g.save();
  g.globalAlpha *= clamp(light);
  g.lineJoin = 'round';

  // They stand on something: a soft dark spot under the feet, smaller the higher they are.
  const off = who.hop ?? 0;
  const spot = Array.from({ length: 20 }, (_, i): V2 => {
    const a = (i / 20) * Math.PI * 2;
    const r = who.size * 0.24 * (1 - 0.4 * clamp(off * 2));
    const [px, py] = room.cast(who.x + Math.cos(a) * r, who.y + Math.sin(a) * r, 0);
    return [px, py];
  });
  g.fillStyle = `rgb(0 0 0 / ${(0.42 * (1 - 0.6 * clamp(off * 2))).toFixed(3)})`;
  rounded(g, spot, 9);
  g.fill();

  const { parts, hands } = bones(who);
  /** Whether we see their front, or their back: by the way they face alone. */
  const facing = (side: 'front' | 'back'): boolean => {
    const [ax, ay] = here.way([side === 'front' ? 1 : -1, 0, 0]);
    return ax * (room.eye[0] - who.x) + ay * (room.eye[1] - who.y) > 0;
  };
  const way = (p: V3): V3 => {
    const [f, l, u] = here.way(p);
    return who.onBack === true ? [-l, -u, f] : [f, l, u];
  };
  const seen: Seen[] = parts.map((part) =>
    solid(g, part, { ...here, way, facing, size: who.size, whole }),
  );
  const { thing } = who;
  if (thing !== undefined) {
    const [x, y, deep] = here.cast(hands.mid);
    seen.push({
      deep: deep - 0.07 * who.size,
      draw: () => {
        thing(g, [x, y], whole);
      },
    });
  }
  for (const { draw } of seen.sort((a, b) => b.deep - a.deep)) draw();
  g.restore();
}

/** Whether somebody's eyes are shut at `t`: now and then, each in their own time. */
export function blinks(seed: number, t: number): number {
  const round = 2.6 + ((seed * 0.618034) % 1) * 1.9;
  const at = (((t + seed * 1.37) % round) + round) % round;
  return at > 0.16 ? 0 : 1 - Math.abs(at / 0.08 - 1);
}

/** Somebody of a crowd: the same `seed` is always the same person. */
export function someone(
  seed: number,
  age: 'grown' | 'child' = 'grown',
): Pick<Block, 'age' | 'kind' | 'shirt' | 'pants' | 'hair' | 'hat' | 'hatWear' | 'scarf' | 'bag'> {
  const pick = <T>(salt: number, from: readonly T[]): T =>
    from[Math.floor((((seed + 1) * (0.7548777 + salt * 0.1327)) % 1) * from.length)] as T;
  const tops: Wear[] = ['coral', 'yellow', 'rose', 'sage', 'lilac', 'cream', 'rust'];
  const shirt = pick(1, tops);
  const other = tops[(tops.indexOf(shirt) + 2 + (seed % 3)) % tops.length] ?? 'cream';
  const scarf = pick(4, [true, false, false]);
  const bag = age === 'child' && pick(5, [true, true, false]);
  return {
    age,
    kind: seed % 12,
    shirt,
    pants: pick(2, ['dark', 'gray', 'rust', 'dark'] as const),
    hair: pick(3, ['short', 'long', 'bun', 'short'] as const),
    hat: pick(6, ['none', 'beanie', 'none', 'cap'] as const),
    hatWear: other,
    ...(scarf ? { scarf: other } : {}),
    ...(bag ? { bag: other } : {}),
  };
}

/** A share from 0 to 1 that starts at `from`, takes `long` seconds, and may stay for `hold`. */
export const pose = (t: number, from: number, long = 0.18, hold = Infinity): number =>
  smooth((t - from) / long) * (1 - smooth((t - from - long - hold) / long));

/** A thing made of one block: a desk, a door, a box, a step. */
export interface Box {
  /** The middle of its foot in the room, how far off the ground it is, and its sizes: pixels of the ground. */
  readonly x: number;
  readonly y: number;
  readonly up?: number;
  /** Along the way it faces, across it, and high. */
  readonly size: V3;
  /** Which way its front faces, as a person's `turn`. */
  readonly turn: number;
  readonly wear: Wear | RGB;
  /** As bright as a face: for a hand, or what is white. */
  readonly bright?: boolean;
  readonly light?: number;
}

/** Draws a block that is not a person, in the same light. Its lines are as fat as a person's of `like`. */
export function drawBox(g: G, room: Room, box: Box, like = Math.max(...box.size)): void {
  const { x, y, up = 0, size, turn, wear, bright = false, light = 1 } = box;
  if (light <= 0) return;
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const way = ([f, l, u]: V3): V3 => [f * c + l * n, f * n - l * c, u];
  const cast = (p: V3): readonly [number, number, number] => {
    const [f, l, u] = way(p);
    return room.cast(x + f, y + l, up + u);
  };
  if (cast([0, 0, size[2] / 2])[2] <= 1) return;
  g.save();
  g.globalAlpha *= clamp(light);
  g.lineJoin = 'round';
  const whole = wholeOf(room, { x, y, size: like });
  solid(
    g,
    {
      from: [0, 0, 0],
      ahead: [1, 0, 0],
      aside: [0, 1, 0],
      along: [0, 0, 1],
      half: [size[0] / 2, size[1] / 2],
      long: size[2],
      wear: typeof wear === 'string' ? WEAR[wear] : wear,
      near: 0,
      face: bright,
    },
    { cast, way, facing: () => true, size: 1, whole },
  ).draw();
  g.restore();
}

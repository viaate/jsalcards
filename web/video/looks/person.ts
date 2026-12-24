/**
 * A person drawn in the same light as the hens (hen.ts): a few lines around the dark, no face.
 *
 * She or he is a handful of limbs in a room, each a round tube between two joints, so the figure is
 * right from every side. Feet stay where they are set down: `step` follows the way walked.
 *
 * Pure: the same pose from the same place gives the same lines.
 */
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';
import { band, joined, pen } from './strokes.ts';
import type { V2 } from './strokes.ts';

type V3 = readonly [number, number, number];
type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Person {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from the feet to the top of the head. */
  readonly size: number;
  /** Which way they face: 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** Where the feet are in their round (radians), and how wide they go: 0 standing, 1 walking. */
  readonly step?: number;
  readonly walk?: number;
  /** How far they lean forward, in radians. */
  readonly lean?: number;
  /** How far the head is turned, to their left. */
  readonly look?: number;
  /** Where the hands are: forward, to their left, up, in heights. They swing by the side if not given. */
  readonly left?: V3 | null;
  readonly right?: V3 | null;
  readonly wears: 'cap' | 'vest';
  /** How much light falls on them. */
  readonly light?: number;
  /** 0 not there, 1 whole. */
  readonly drawn?: number;
}

/** How far a person of height 1 comes in one round of `step` (two steps). */
export const STRIDE = 0.86;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V3): V3 => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The joint between two bones from `from` to `to`, bent towards `pole`; and where the end is. */
function bent(from: V3, to: V3, upper: number, lower: number, pole: V3): { mid: V3; end: V3 } {
  const way = add(to, from, -1);
  const on = unit(way);
  const far = Math.min(Math.hypot(...way), (upper + lower) * 0.995);
  const along = (upper * upper - lower * lower + far * far) / (2 * far);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = unit(add(pole, on, -dot(pole, on)));
  return { mid: add(add(from, on, along), side, out), end: add(from, on, far) };
}

const INK = {
  high: [255, 246, 230],
  low: [232, 196, 150],
  vest: [255, 214, 92],
} as const;
const rgb = ([r, g, b]: readonly [number, number, number], a: number): string =>
  `rgb(${String(r)} ${String(g)} ${String(b)} / ${a.toFixed(3)})`;

interface Bones {
  readonly at: (p: V3) => readonly [number, number, number];
  readonly hands: { readonly left: V3; readonly right: V3 };
  readonly parts: readonly {
    readonly deep: number;
    readonly draw: (g: G) => void;
  }[];
}

function bones(room: Room, who: Person): Bones {
  const { x, y, size, turn, step = 0, walk = 0, lean = 0, look = 0 } = who;
  const { light = 1, drawn = 1, wears } = who;
  const [tc, tn] = [Math.cos(turn), Math.sin(turn)];
  const at = ([f, l, u]: V3): readonly [number, number, number] =>
    room.cast(x + (f * tc + l * tn) * size, y + (f * tn - l * tc) * size, u * size);
  /** Picture pixels for one height, seen square on. */
  const whole = ((): number => {
    const [dx, dy] = [room.eye[0] - x, room.eye[1] - y];
    const long = Math.hypot(dx, dy) || 1;
    const [ax, ay] = room.cast(x, y, size / 2);
    const [bx, by] = room.cast(x - (dy / long) * size, y + (dx / long) * size, size / 2);
    return Math.hypot(bx - ax, by - ay);
  })();
  const ball = (p: V3, radius: number): V2[] => {
    const [cx, cy] = at(p);
    return Array.from({ length: 14 }, (_, k): V2 => {
      const a = (k / 14) * Math.PI * 2;
      return [cx + Math.cos(a) * radius * whole, cy + Math.sin(a) * radius * whole];
    });
  };
  const tube = (a: V3, ra: number, b: V3, rb: number): V2[] => [...ball(a, ra), ...ball(b, rb)];
  const fat = Math.min(8, Math.max(1.8, whole * 0.0105));

  const bob = walk * 0.012 * Math.cos(step * 2);
  /** Above the hips everything leans. */
  const HIP = 0.5;
  const upper = ([f, l, u]: V3): V3 => {
    const [c, n] = [Math.cos(lean), Math.sin(lean)];
    const h = u - HIP;
    return [f * c + h * n, l, HIP - f * n + h * c + bob];
  };
  // One foot on the ground goes back under the body as fast as the body goes on.
  const legs = ([1, -1] as const).map((side) => {
    const round = ((((step + (side > 0 ? 0 : Math.PI)) / (Math.PI * 2)) % 1) + 1) % 1;
    const DOWN = 0.6;
    const half = (STRIDE * DOWN) / 2;
    const u = (round - DOWN) / (1 - DOWN);
    const [front, up] =
      round < DOWN
        ? [mix(half, -half, round / DOWN), 0]
        : [mix(-half, half, smooth(u)), 0.075 * Math.sin(Math.PI * u)];
    const foot: V3 = [front * walk + (1 - walk) * 0.01 * side, side * 0.062, 0.035 + up * walk];
    const hip: V3 = [0, side * 0.052, HIP + 0.01 + bob];
    const { mid, end } = bent(hip, foot, 0.245, 0.24, [1, 0, 0.1]);
    return { side, hip, knee: mid, foot: end, tip: up * walk };
  });
  const swing = (side: 1 | -1): V3 => {
    const s = Math.sin(step + (side > 0 ? 0 : Math.PI));
    return [
      -0.13 * walk * s + 0.03,
      side * (0.165 + 0.01 * walk),
      0.455 + 0.03 * walk * Math.abs(s),
    ];
  };
  const arms = ([1, -1] as const).map((side) => {
    const shoulder = upper([0, side * 0.118, 0.775]);
    const want = (side > 0 ? who.left : who.right) ?? upper(swing(side));
    const { mid, end } = bent(shoulder, want, 0.165, 0.165, [-0.55, side * 0.5, -0.65]);
    return { side, shoulder, elbow: mid, hand: end };
  });

  const seen = clamp(drawn * 1.6);
  const [, topY] = at([0, 0, 1]);
  const [, lowY] = at([0, 0, 0]);
  const alpha = light * seen;
  const lit = (g: G): CanvasGradient => {
    const ink = g.createLinearGradient(0, topY, 0, lowY);
    ink.addColorStop(0, rgb(INK.high, alpha));
    ink.addColorStop(1, rgb(INK.low, alpha * 0.9));
    return ink;
  };
  const DARK = `rgb(7 9 12 / ${seen.toFixed(3)})`;
  const part = (g: G, shapes: readonly V2[][], tint = 0.07): void => {
    joined(g, shapes, {
      line: lit(g),
      width: fat * 1.9,
      dark: DARK,
      tint: rgb(INK.high, tint * alpha),
    });
  };
  const eye = unit(add(room.eye, [x, y, size / 2], -1));
  /** The way to us, in their own space. */
  const toUs: V3 = [eye[0] * tc + eye[1] * tn, eye[0] * tn - eye[1] * tc, eye[2]];

  const parts: { deep: number; draw: (g: G) => void }[] = [];
  for (const { side, hip, knee, foot, tip } of legs) {
    parts.push({
      deep: at([hip[0], side * 0.09, 0.3])[2] + size * 0.02,
      draw: (g) => {
        part(g, [
          tube(foot, 0.03, add(foot, [0.085, 0, -0.012 - tip * 0.5]), 0.022),
          tube(hip, 0.066, knee, 0.047),
          tube(knee, 0.046, add(foot, [0, 0, 0.02]), 0.034),
        ]);
      },
    });
  }
  parts.push({
    deep: at([0, 0, 0.62])[2],
    draw: (g) => {
      part(
        g,
        [
          [
            ...ball(upper([0, 0.086, 0.782]), 0.043),
            ...ball(upper([0, -0.086, 0.782]), 0.043),
            ...ball(upper([0, 0.052, 0.5]), 0.066),
            ...ball(upper([0, -0.052, 0.5]), 0.066),
          ],
        ],
        0.1,
      );
      // The stripes of a vest, or a jacket's hem and its zip.
      const ring = (z: number, wide: number, deep: number): V2[] => {
        const spots = Array.from({ length: 25 }, (_, k): V3 => {
          const a = (k / 24) * Math.PI * 2;
          return [Math.cos(a) * deep, Math.sin(a) * wide, z];
        });
        const facing = spots.map((p) => dot(unit([p[0] / deep, p[1] / wide, 0]), toUs) > 0.08);
        const start = facing.findIndex((on, k) => on && facing[(k + 24) % 25] !== true);
        const shown: V2[] = [];
        for (let k = 0; k < 25; k++) {
          const p = spots[(Math.max(0, start) + k) % 25];
          if (p === undefined || facing[(Math.max(0, start) + k) % 25] !== true) break;
          const [px, py] = at(upper(p));
          shown.push([px, py]);
        }
        return shown;
      };
      if (wears === 'vest') {
        g.fillStyle = rgb(INK.vest, alpha);
        pen(g, ring(0.585, 0.112, 0.07), fat * 2.5, { ends: 0, even: true });
        pen(g, ring(0.665, 0.116, 0.07), fat * 2.5, { ends: 0, even: true });
        const face = toUs[0] >= 0 ? 0.062 : -0.062;
        for (const side of [1, -1]) {
          const line = [0.815, 0.76, 0.69].map((z, i): V2 => {
            const [px, py] = at(upper([face * (i === 0 ? 0.3 : 1), side * (0.07 - i * 0.004), z]));
            return [px, py];
          });
          pen(g, line, fat * 2.3, { ends: 0, even: true });
        }
      } else {
        g.fillStyle = rgb(INK.low, alpha * 0.85);
        pen(g, ring(0.5, 0.112, 0.068), fat * 1.1, { ends: 0.1 });
        if (toUs[0] > 0.1) {
          const zip = [0.8, 0.65, 0.5].map((z): V2 => {
            const [px, py] = at(upper([0.066, 0, z]));
            return [px, py];
          });
          pen(g, zip, fat * 0.8, { ends: 0.2 });
        }
      }
    },
  });
  for (const { side, shoulder, elbow, hand } of arms) {
    parts.push({
      deep: at([hand[0] * 0.6, side * 0.16, 0.62])[2],
      draw: (g) => {
        part(g, [
          tube(shoulder, 0.043, elbow, 0.035),
          tube(elbow, 0.035, hand, 0.026),
          ball(hand, 0.031),
        ]);
      },
    });
  }
  parts.push({
    deep: at([0.02, 0, 0.9])[2] - size * 0.06,
    draw: (g) => {
      const [c, n] = [Math.cos(look), Math.sin(look)];
      const head = ([f, l, u]: V3): V3 => upper([f * c - l * n + 0.012, f * n + l * c, u]);
      part(g, [tube(upper([0, 0, 0.8]), 0.034, head([0, 0, 0.87]), 0.034)]);
      const skull = tube(head([0, 0, 0.918]), 0.082, head([0.006, 0, 0.892]), 0.074);
      part(g, [skull], 0.14);
      // A cap, its peak to where they look.
      const rim = (z: number, wide: number): V2[] =>
        Array.from({ length: 16 }, (_, k): V2 => {
          const a = (k / 16) * Math.PI * 2;
          const [px, py] = at(head([Math.cos(a) * wide, Math.sin(a) * wide, z]));
          return [px, py];
        });
      const peak = [-1.05, -0.6, 0, 0.6, 1.05].flatMap((a): V2[] =>
        [0.07, a === 0 ? 0.158 : Math.abs(a) < 1 ? 0.145 : 0.09].map((far): V2 => {
          const [px, py] = at(head([Math.cos(a) * far, Math.sin(a) * far * 0.92, 0.937]));
          return [px, py];
        }),
      );
      const crown = [...rim(0.94, 0.086), ...rim(0.985, 0.07), ...rim(1.003, 0.04)];
      const shapes = toUs[0] * c + toUs[1] * n > 0 ? [crown, peak] : [peak, crown];
      for (const one of shapes) part(g, [one], 0.2);
    },
  });
  parts.sort((a, b) => b.deep - a.deep);
  const hand = (side: 1 | -1): V3 => arms.find((arm) => arm.side === side)?.hand ?? [0, 0, 0];
  return { at, hands: { left: hand(1), right: hand(-1) }, parts };
}

/** Draws one person on `g`, in picture pixels. */
export function drawPerson(g: G, room: Room, who: Person): void {
  if ((who.drawn ?? 1) <= 0 || (who.light ?? 1) <= 0) return;
  for (const { draw } of bones(room, who).parts) draw(g);
}

/** Where a person's hands are, in the room: x, y and up. */
export function handsOf(room: Room, who: Person): { left: V3; right: V3 } {
  const { hands } = bones(room, who);
  const [tc, tn] = [Math.cos(who.turn), Math.sin(who.turn)];
  const put = ([f, l, u]: V3): V3 => [
    who.x + (f * tc + l * tn) * who.size,
    who.y + (f * tn - l * tc) * who.size,
    u * who.size,
  ];
  return { left: put(hands.left), right: put(hands.right) };
}

export { band };

/** One snowflake drawn in light, as a flat star that turns in the air, and how it melts. */
import { pen } from './hen.ts';
import { clamp, smooth } from './look.ts';
import { ink, mix, shape } from './stand.ts';
import type { G, RGB, V2 } from './stand.ts';

export const ICE: RGB = [222, 241, 255];

export interface Flake {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  /** How it is tipped from us, and turned in its own plane. */
  readonly tip: number;
  readonly side: number;
  readonly turn: number;
  /** 0 whole, 1 a drop. */
  readonly melt?: number;
  readonly light?: number;
}

/** Where the branches leave an arm, and how long they are. */
const BRANCHES = [
  [0.36, 0.22],
  [0.56, 0.38],
  [0.76, 0.24],
] as const;

export function drawFlake(g: G, { x, y, r, tip, side, turn, melt = 0, light = 1 }: Flake): void {
  if (light <= 0) return;
  g.save();
  g.globalAlpha *= light;
  const [ct, st, cs, ss] = [Math.cos(tip), Math.sin(tip), Math.cos(side), Math.sin(side)];
  /** A point of its plane, in the picture. */
  const at = (u: number, v: number): V2 => {
    const [a, b] = [u * cs, v * ct + u * ss * st];
    return [x + a * r, y + b * r];
  };
  const reach = mix(1, 0.3, smooth(melt * 1.25));
  const w = r * mix(0.062, 0.12, melt);
  const polar = (a: number, k: number, off = 0): V2 => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return at(c * k - s * off, s * k + c * off);
  };
  g.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    const a = turn + (i / 6) * Math.PI * 2;
    // The arms do not go all at once.
    const mine = clamp(melt * 1.35 - 0.06 * ((i * 5) % 6));
    const long = reach * mix(1, 0.72, mine);
    g.fillStyle = ink(ICE);
    pen(g, [polar(a, 0.05), polar(a, long)], w * 1.15, { ends: 0.1, even: true });
    BRANCHES.forEach(([k, size], n) => {
      const left = size * (1 - smooth(mine * 1.7 - (2 - n) * 0.16));
      if (left < 0.02) return;
      for (const s of [-1, 1]) {
        g.fillStyle = ink(ICE, 0.95);
        pen(g, [polar(a, k * long), polar(a, k * long + left * 0.5, s * left * 0.866)], w, {
          ends: 0.2,
        });
      }
    });
    // A plate at its end.
    const plate = 0.075 * (1 - mine);
    if (plate > 0.01) {
      shape(g, [
        polar(a, long + plate * 1.7),
        polar(a, long, plate),
        polar(a, long - plate * 1.1),
        polar(a, long, -plate),
      ]);
      g.fillStyle = ink(ICE);
      g.fill();
    }
  }
  // Its heart: a six-sided plate in a six-sided ring.
  for (const [k, much, wide] of [
    [0.25, 0.16, 0.8],
    [0.12, 0.5, 0.7],
  ] as const) {
    const ring = Array.from({ length: 6 }, (_, i) =>
      polar(turn + (i / 6) * Math.PI * 2 + (k > 0.2 ? Math.PI / 6 : 0), k * mix(1, 0.8, melt)),
    );
    shape(g, ring);
    g.fillStyle = ink(ICE, much);
    g.fill();
    g.strokeStyle = ink(ICE);
    g.lineWidth = w * wide;
    g.stroke();
  }
  if (melt > 0.25) {
    // What is left of it is a drop.
    const much = smooth((melt - 0.25) / 0.6);
    g.fillStyle = ink(ICE, much);
    g.beginPath();
    g.ellipse(x, y, r * 0.3 * much, r * 0.3 * much * Math.max(0.45, Math.abs(ct)), 0, 0, 7);
    g.fill();
  }
  g.restore();
}

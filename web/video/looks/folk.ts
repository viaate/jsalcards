/**
 * People as small figures drawn in light: a head, a coat, a bag, and legs that walk. No faces.
 */
import { calm, close, empty, fill, gridOver, join, lay, mix, rgb, rings, taper } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import type { Room } from './hen.ts';
import { clamp } from './look.ts';

export interface Person {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from the feet to the crown. */
  readonly size: number;
  /** 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** Rounds of the feet, and how far they are in their stride. */
  readonly step?: number;
  readonly walk?: number;
  readonly bag?: boolean;
  /** 0 with the arms down, 1 with both held out to somebody. */
  readonly open?: number;
  /** 0 standing, 1 down on the knees. */
  readonly kneel?: number;
  readonly light?: number;
}

export function drawPerson(g: Pen, room: Room, one: Person, color: Ink): void {
  const { size, turn, step = 0, walk = 0, bag = false, open = 0, kneel = 0, light = 1 } = one;
  if (light <= 0) return;
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const cast = ([x, y, z]: V3): readonly [number, number, number] =>
    room.cast(one.x + (x * c + y * n) * size, one.y + (x * n - y * c) * size, z * size);
  const [fx, fy] = cast([0, 0, 0]);
  const [hx, hy] = cast([0, 0, 1]);
  const tall = Math.hypot(hx - fx, hy - fy);
  if (tall < 4 || fx < -200 || fx > g.canvas.width + 200) return;
  const down = kneel * 0.27;
  const beat = 0.02 * walk * Math.cos(step * Math.PI * 4);
  const z = (v: number): number => v - down + beat;
  type Bone = readonly [V3, number, V3, number];
  const leg = (left: number): Bone[] => {
    const a = Math.sin((step + (left > 0 ? 0 : 0.5)) * Math.PI * 2) * walk;
    const lift = Math.max(0, Math.cos((step + (left > 0 ? 0 : 0.5)) * Math.PI * 2)) * walk;
    const hip: V3 = [0, left * 0.06, z(0.47)];
    const foot: V3 = [mix(a * 0.21, -0.22, kneel), left * 0.065, 0.03 + lift * 0.07];
    const knee: V3 = [
      mix(foot[0] * 0.5 + 0.03 + lift * 0.08, 0.12, kneel),
      left * 0.066,
      mix(0.26 + lift * 0.03, 0.06, kneel),
    ];
    return [
      [hip, 0.066, knee, 0.052],
      [knee, 0.052, foot, 0.04],
      [foot, 0.036, [foot[0] + 0.07, foot[1], 0.025 + lift * 0.06], 0.03],
    ];
  };
  const arm = (left: number): Bone[] => {
    const a = -Math.sin((step + (left > 0 ? 0 : 0.5)) * Math.PI * 2) * walk;
    const top: V3 = [0, left * 0.115, z(0.74)];
    const elbow: V3 = [
      mix(a * 0.09 - 0.01, 0.13, open),
      left * mix(0.15, 0.2, open),
      z(mix(0.6, 0.66, open)),
    ];
    const hand: V3 = [
      mix(a * 0.18 + 0.03, 0.27, open),
      left * mix(0.14, 0.2, open),
      z(mix(0.48, 0.66, open)),
    ];
    return [
      [top, 0.045, elbow, 0.038],
      [elbow, 0.038, hand, 0.034],
    ];
  };
  const body: Bone[] = [
    ...leg(1),
    ...leg(-1),
    // A coat that falls to the knees' height, shoulders, a neck and the head.
    [[0, 0, z(0.45)], 0.115, [0, 0, z(0.7)], 0.105],
    [[0, 0.055, z(0.735)], 0.062, [0, -0.055, z(0.735)], 0.062],
    [[0, 0, z(0.76)], 0.04, [0.01, 0, z(0.85)], 0.04],
    [[0.015, 0, z(0.9)], 0.108, [0.02, 0, z(0.905)], 0.108],
  ];
  const parts: { bones: Bone[]; deep: number }[] = [
    body,
    arm(1),
    arm(-1),
    ...(bag ? [[[[-0.135, 0, z(0.54)], 0.09, [-0.135, 0, z(0.71)], 0.082] as Bone]] : []),
  ].map((bones) => {
    const mid = bones === body ? 2 * 2 + 2 : 0;
    const one_ = bones[mid] ?? bones[0];
    return { bones, deep: one_ === undefined ? 0 : (cast(one_[0])[2] + cast(one_[2])[2]) / 2 };
  });
  parts.sort((a, b) => b.deep - a.deep);
  const deep0 = cast([0, 0, 0.5])[2];
  const [sx, sy] = [cast([0.1, 0, 0.5]), cast([0, 0, 0.6])];
  const base = cast([0, 0, 0.5]);
  const unitPx =
    Math.max(
      Math.hypot(sx[0] - base[0], sx[1] - base[1]),
      Math.hypot(sy[0] - base[0], sy[1] - base[1]),
    ) * 10;
  const pads = unitPx * 0.35;
  const grid = gridOver(
    [
      Math.min(fx, hx) - pads,
      Math.min(fy, hy) - pads * 0.2,
      Math.max(fx, hx) + pads,
      Math.max(fy, hy) + pads * 0.4,
    ],
    Math.max(0.8, unitPx / 80),
    Math.max(4, unitPx * 0.06),
  );
  const fat = Math.max(1.5, unitPx * 0.022);
  for (const { bones } of parts) {
    let whole = empty(grid);
    for (const [a, ra, b, rb] of bones) {
      const [pa, pb] = [cast(a), cast(b)];
      const field = empty(grid);
      const spot = (p: readonly [number, number, number]): V2 => [p[0], p[1]];
      taper(
        grid,
        field,
        spot(pa),
        (ra * unitPx * deep0) / pa[2],
        spot(pb),
        (rb * unitPx * deep0) / pb[2],
      );
      whole = join(whole, field, unitPx * 0.035);
    }
    const loops = rings(grid, close(grid, whole)).map((loop) => calm(loop, grid.cell * 1.3, 1));
    g.fillStyle = rgb([14, 11, 9], clamp(light * 1.4));
    fill(g, loops);
    g.fillStyle = rgb(color, 0.16 * light);
    fill(g, loops);
    g.fillStyle = rgb(color, light);
    for (const loop of loops) lay(g, loop, () => fat, true);
  }
}

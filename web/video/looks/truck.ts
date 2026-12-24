/**
 * An open farm truck drawn in light, with hens looking out over its sides: a few boxes and lines in
 * a room, so it is right from every side (hen.ts has the hens, strokes.ts the lines).
 */
import { drawHen } from './hen.ts';
import type { Hen, Room } from './hen.ts';
import { joined, pen } from './strokes.ts';
import type { V2 } from './strokes.ts';

type V3 = readonly [number, number, number];
type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Truck {
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from its bumper to its tail. */
  readonly size: number;
  /** Which way it drives: 0 to the right, a quarter turn to come towards us. */
  readonly turn: number;
  /** How far its wheels have turned, in radians. */
  readonly roll: number;
  /** How much of it is there. */
  readonly light: number;
  /** The hens in it, by place (SEATS): how each holds herself, or null for one that has got off. */
  readonly riders: readonly (Partial<Hen> | null)[];
}

/** Where the hens stand in it: forward, to its left, up, in truck lengths. */
export const SEATS: readonly V3[] = [
  [-0.36, 0.085, 0.13], [-0.17, 0.085, 0.13], [0.01, 0.085, 0.13],
  [-0.36, -0.085, 0.13], [-0.17, -0.085, 0.13], [0.01, -0.085, 0.13],
]; // prettier-ignore
/** A hen's height, in truck lengths. */
export const RIDER = 0.235;

const LINE = [255, 226, 176] as const;
const GLASS = [255, 246, 226] as const;
const rgb = ([r, g, b]: readonly [number, number, number], a: number): string =>
  `rgb(${String(r)} ${String(g)} ${String(b)} / ${a.toFixed(3)})`;

/** Where a place in the truck is in the room. */
export function aboard({ x, y, size, turn }: Truck, [f, l, u]: V3): V3 {
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  return [x + (f * c + l * n) * size, y + (f * n - l * c) * size, u * size];
}

/** The light of its two lamps on the road before it. */
export function headlights(g: CanvasRenderingContext2D, room: Room, truck: Truck): void {
  const spot = (p: V3): V2 => {
    const [x, y] = room.cast(...aboard(truck, p));
    return [x, y];
  };
  g.save();
  g.globalCompositeOperation = 'lighter';
  const [ax, ay] = spot([0.48, 0, 0]);
  const [bx, by] = spot([1.35, 0, 0]);
  const fall = g.createLinearGradient(ax, ay, bx, by);
  fall.addColorStop(0, rgb([255, 226, 160], 0.5 * truck.light));
  fall.addColorStop(0.5, rgb([255, 206, 130], 0.16 * truck.light));
  fall.addColorStop(1, rgb([255, 206, 130], 0));
  g.fillStyle = fall;
  for (const side of [1, -1]) {
    g.beginPath();
    [
      [0.48, 0.13 * side, 0],
      [1.35, 0.36 * side, 0],
      [1.35, -0.02 * side, 0],
      [0.48, 0.07 * side, 0],
    ].forEach((p, i) => {
      const [x, y] = spot(p as unknown as V3);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
    g.fill();
  }
  g.restore();
}

export function drawTruck(g: G, room: Room, truck: Truck): void {
  const { light, size, turn, roll, riders } = truck;
  if (light <= 0) return;
  const cast = (p: V3): readonly [number, number, number] => room.cast(...aboard(truck, p));
  const spot = (p: V3): V2 => {
    const [x, y] = cast(p);
    return [x, y];
  };
  const [ax, ay] = spot([0, 0, 0]);
  const [bx, by] = room.cast(truck.x + size, truck.y, 0);
  const whole = Math.hypot(bx - ax, by - ay);
  const fat = Math.min(4.6, Math.max(2, whole * 0.0078));
  /** Whether its left side is the one we see, and its front. */
  const [ex, ey] = [room.eye[0] - truck.x, room.eye[1] - truck.y];
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const leftNear = ex * n - ey * c > 0 ? 1 : -1;
  const frontNear = ex * c + ey * n > 0;
  const paint = {
    line: rgb(LINE, light),
    width: fat * 1.8,
    dark: rgb([9, 8, 7], light),
    tint: rgb(LINE, 0.1 * light),
  };
  type Box = readonly [f0: number, f1: number, l0: number, l1: number, u0: number, u1: number];
  /** The three sides of a box that we see: each with its own line, the top last. */
  const box = ([f0, f1, l0, l1, u0, u1]: Box): void => {
    const f = frontNear ? f1 : f0;
    const l = leftNear > 0 ? l1 : l0;
    for (const side of [
      [
        [f, l0, u0],
        [f, l1, u0],
        [f, l1, u1],
        [f, l0, u1],
      ],
      [
        [f0, l, u0],
        [f1, l, u0],
        [f1, l, u1],
        [f0, l, u1],
      ],
      [
        [f0, l0, u1],
        [f1, l0, u1],
        [f1, l1, u1],
        [f0, l1, u1],
      ],
    ] as const)
      // prettier-ignore
      joined(g, [side.map((p) => spot(p))], paint);
  };
  const wheel = (f: number, side: number): void => {
    const rim = (radius: number, out: number): V2[] =>
      Array.from({ length: 20 }, (_, k) => {
        const a = (k / 20) * Math.PI * 2;
        return spot([f + Math.cos(a) * radius, side * out, 0.075 + Math.sin(a) * radius]);
      });
    joined(g, [rim(0.075, 0.15), rim(0.075, 0.185)], { ...paint, tint: rgb(LINE, 0.05 * light) });
    joined(g, [rim(0.034, 0.187)], { ...paint, width: fat, tint: rgb(LINE, 0.35 * light) });
    g.fillStyle = rgb(LINE, 0.8 * light);
    for (let k = 0; k < 3; k++) {
      const a = roll + (k / 3) * Math.PI * 2;
      const at = (r: number): V2 =>
        spot([f + Math.cos(a) * r, side * 0.187, 0.075 + Math.sin(a) * r]);
      pen(g, [at(0.034), at(0.066)], fat * 0.8, { ends: 0, even: true });
    }
  };
  /** The rails of the bed on one of its four sides. */
  const rails = (from: V3, to: V3, posts: number): void => {
    g.fillStyle = rgb(LINE, light);
    const at = (s: number, up: number): V2 =>
      spot([from[0] + (to[0] - from[0]) * s, from[1] + (to[1] - from[1]) * s, up]);
    for (const up of [0.175, 0.23, 0.285])
      pen(g, [at(0, up), at(1, up)], fat * 1.5, { ends: 0, even: true });
    for (let k = 0; k <= posts; k++)
      pen(g, [at(k / posts, 0.12), at(k / posts, 0.295)], fat * 1.25, { ends: 0, even: true });
  };

  for (const f of [-0.3, 0.3]) wheel(f, -leftNear);
  const cab = (): void => {
    box([0.13, 0.5, -0.165, 0.165, 0.09, 0.27]);
    box([0.13, 0.36, -0.155, 0.155, 0.27, 0.43]);
    // Its windows: to the side we see, and the front or the back one.
    const glass = { ...paint, width: fat, tint: rgb(GLASS, 0.5 * light) };
    const l = leftNear * 0.156;
    joined(g, [[spot([0.17, l, 0.29]), spot([0.33, l, 0.29]), spot([0.33, l, 0.405]), spot([0.17, l, 0.405])]], glass); // prettier-ignore
    const f = frontNear ? 0.361 : 0.129;
    joined(g, [[spot([f, -0.12, 0.29]), spot([f, 0.12, 0.29]), spot([f, 0.12, 0.405]), spot([f, -0.12, 0.405])]], glass); // prettier-ignore
    if (frontNear) {
      for (const side of [1, -1]) {
        const lamp = Array.from({ length: 14 }, (_, k) => {
          const a = (k / 14) * Math.PI * 2;
          return spot([0.502, side * 0.115 + Math.cos(a) * 0.028, 0.18 + Math.sin(a) * 0.028]);
        });
        joined(g, [lamp], { ...paint, width: fat, tint: rgb(GLASS, light) });
      }
    }
  };
  const bed = (): void => {
    box([-0.5, 0.115, -0.17, 0.17, 0.07, 0.13]);
    const f = frontNear ? 1 : -1;
    const [far, close] = f > 0 ? [-0.5, 0.115] : [0.115, -0.5];
    rails([-0.5, -leftNear * 0.17, 0], [0.115, -leftNear * 0.17, 0], 4);
    rails([far, -0.17, 0], [far, 0.17, 0], 2);
    const hens = SEATS.flatMap((seat, i) => {
      const rider = riders[i];
      if (rider === null || rider === undefined) return [];
      const [x, y, up] = aboard(truck, seat);
      const own = size * RIDER;
      const hen: Hen = { x, y, size: own, turn, ...rider, hop: (rider.hop ?? 0) + up / own };
      return [hen];
    });
    for (const hen of hens.sort((a, b) => a.y - b.y))
      drawHen(g, room, { ...hen, light: (hen.light ?? 1) * light });
    rails([close, -0.17, 0], [close, 0.17, 0], 2);
    rails([-0.5, leftNear * 0.17, 0], [0.115, leftNear * 0.17, 0], 4);
  };
  if (frontNear) {
    bed();
    cab();
  } else {
    cab();
    bed();
  }
  for (const f of [-0.3, 0.3]) wheel(f, leftNear);
}

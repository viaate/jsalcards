/**
 * Things that stand on the map and are drawn by hand: where their points are in the picture, the
 * few strokes they are made of, and the glow around those strokes (sunshine.ts uses it).
 */
import type { Room } from './hen.ts';
import { clamp } from './look.ts';

export type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type V2 = readonly [number, number];
export type RGB = readonly [number, number, number];

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Starts and stops with no jolt at all. */
export const glide = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
/** Quick to go, slow to come to rest. */
export const arrive = (t: number): number => 1 - (1 - clamp(t)) ** 3;
/** Comes a little too far, then rests. */
export const spring = (t: number, much = 1.7): number => {
  const c = clamp(t) - 1;
  return 1 + (much + 1) * c * c * c + much * c * c;
};
/** A number from 0 to 1 that is always the same for `i` and `salt`. */
export function chance(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
export const between = (i: number, salt: number, a: number, b: number): number =>
  mix(a, b, chance(i, salt));

export const ink = ([r, g, b]: RGB, a = 1): string =>
  `rgb(${r.toFixed(1)} ${g.toFixed(1)} ${b.toFixed(1)} / ${clamp(a).toFixed(3)})`;
export const blend = (a: RGB, b: RGB, t: number): RGB => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

/** A thing's own place: `at` takes meters to its right, to its front and up from the ground. */
export interface Spot {
  readonly at: (right: number, front: number, up: number) => V2;
  /** The picture's pixels for one of its meters, about where it stands. */
  readonly unit: number;
  /** How far its foot is from the lens. */
  readonly deep: number;
}

/**
 * A spot at (`x`, `y`) of the room. `turn` is where its front points: 0 to the right, a quarter
 * turn towards us. Its right is ours when it faces us.
 */
export function spot(
  room: Room,
  x: number,
  y: number,
  scale: number,
  turn = Math.PI / 2,
  up = 0,
): Spot {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (right: number, front: number, high: number): V2 => {
    const [px, py] = room.cast(
      x + (right * s + front * c) * scale,
      y + (-right * c + front * s) * scale,
      (up + high) * scale,
    );
    return [px, py];
  };
  const [fx, fy, deep] = room.cast(x, y, up * scale);
  const [gx, gy] = room.cast(x + scale, y, up * scale);
  return { at, unit: Math.hypot(gx - fx, gy - fy), deep };
}

export function trace(g: G, points: readonly V2[], closed = true): void {
  points.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  if (closed) g.closePath();
}
export function shape(g: G, points: readonly V2[]): void {
  g.beginPath();
  trace(g, points);
}

/** Lays `g` on a face, from the places of its zero and of one step right and one step down it. */
export function onFace(g: G, [ox, oy]: V2, [rx, ry]: V2, [dx, dy]: V2): void {
  g.transform(rx - ox, ry - oy, dx - ox, dy - oy, ox, oy);
}

/** A layer of strokes that is laid on the picture with the light it throws. */
export interface Inked {
  readonly g: OffscreenCanvasRenderingContext2D;
  readonly clear: () => void;
  readonly shine: (on: CanvasRenderingContext2D, much?: number, alpha?: number) => void;
}

export function inked(wide: number, high: number): Inked {
  const layer = (w: number, h: number): OffscreenCanvasRenderingContext2D => {
    const g = new OffscreenCanvas(w, h).getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    return g;
  };
  const g = layer(wide, high);
  const glows = [
    { on: layer(wide / 4, high / 4), blur: 1.6, tone: 1.5, much: 0.42 },
    { on: layer(wide / 4, high / 4), blur: 7, tone: 1.8, much: 0.5 },
  ];
  return {
    g,
    clear: () => {
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, wide, high);
    },
    shine: (to, much = 1, alpha = 1) => {
      to.save();
      to.globalAlpha = alpha;
      to.drawImage(g.canvas, 0, 0);
      // Light on light stays a color: it never adds up to white.
      to.globalCompositeOperation = 'screen';
      for (const { on, blur, tone, much: own } of glows) {
        on.clearRect(0, 0, wide / 4, high / 4);
        on.filter = `blur(${String(blur)}px) saturate(${String(tone)})`;
        on.drawImage(g.canvas, 0, 0, wide / 4, high / 4);
        on.filter = 'none';
        to.globalAlpha = own * much * alpha;
        to.drawImage(on.canvas, 0, 0, wide, high);
      }
      to.restore();
    },
  };
}

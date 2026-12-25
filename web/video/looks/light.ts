/**
 * What the stories' things are drawn with: a sheet of ink whose lines throw light, and a place on
 * the map as a stage of its own, with a right, a front and a height in meters.
 */
import {
  add,
  ball,
  calm,
  close,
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
} from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import type { Room } from './hen.ts';
import { clamp } from './look.ts';
import type { Frame, Point } from './play.ts';

export const W = 1080;
export const H = 1920;
/** Plain light on plain things, and the light of a lamp at home. */
export const PLAIN: Ink = [236, 240, 243];
export const LAMP: Ink = [255, 222, 176];
/** People. */
export const FOLK: Ink = [255, 240, 220];
export const RED: Ink = [255, 96, 74];

export const glide = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
/** Quick to go, slow to come to rest. */
export const arrive = (t: number): number => 1 - (1 - clamp(t)) ** 3;
/** A number from 0 to 1 that is always the same for `i` and `salt`. */
export function chance(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export interface Sheet {
  readonly ink: OffscreenCanvasRenderingContext2D;
  readonly clear: () => void;
  /** Takes away the ink under the words: whole above `high`, none below `low` (CSS pixels). */
  readonly underWords: (low: number, high: number) => void;
  /** Lays the ink on the picture, and the light it throws around it. */
  readonly shine: (g: CanvasRenderingContext2D, light?: number, all?: number) => void;
}

export function sheet(): Sheet {
  const canvas = (w: number, h: number): OffscreenCanvasRenderingContext2D => {
    const g = new OffscreenCanvas(w, h).getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    g.imageSmoothingQuality = 'high';
    return g;
  };
  const ink = canvas(W, H);
  const near = canvas(W / 4, H / 4);
  const wide = canvas(W / 4, H / 4);
  return {
    ink,
    clear: () => {
      ink.globalAlpha = 1;
      ink.globalCompositeOperation = 'source-over';
      ink.clearRect(0, 0, W, H);
    },
    underWords: (low, high) => {
      ink.globalCompositeOperation = 'destination-out';
      const fade = ink.createLinearGradient(0, high * 3, 0, low * 3);
      fade.addColorStop(0, 'rgb(0 0 0 / 1)');
      fade.addColorStop(1, 'rgb(0 0 0 / 0)');
      ink.fillStyle = fade;
      ink.fillRect(0, 0, W, low * 3);
      ink.globalCompositeOperation = 'source-over';
    },
    shine: (g, light = 1, all = 1) => {
      for (const [layer, blur, tone] of [
        [near, 1.6, 1.4],
        [wide, 7, 1.6],
      ] as const) {
        layer.clearRect(0, 0, W / 4, H / 4);
        layer.filter = `blur(${String(blur)}px) saturate(${String(tone)})`;
        layer.drawImage(ink.canvas, 0, 0, W / 4, H / 4);
        layer.filter = 'none';
      }
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = all;
      g.drawImage(ink.canvas, 0, 0);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.55 * light * all;
      g.drawImage(near.canvas, 0, 0, W, H);
      g.globalAlpha = 0.42 * light * all;
      g.drawImage(wide.canvas, 0, 0, W, H);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    },
  };
}

/** A place on the map as a stage: meters to the right, towards us, and up. */
export interface Stage {
  readonly room: Room;
  /** In the picture. */
  readonly p: (right: number, down: number, up?: number) => V2;
  readonly deep: (right: number, down: number, up?: number) => number;
  /** In the room, where a cat stands. */
  readonly at: (right: number, down: number) => { readonly x: number; readonly y: number };
  readonly spot: (right: number, down: number, up?: number) => V3;
  /** How a thing turns in the picture that faces `way` on the stage (0 right, a quarter towards us). */
  readonly turn: (way: number) => number;
  /** The room's pixels for a meter, and the picture's, at the stage's middle. */
  readonly scale: number;
  readonly wide: number;
}

export function stageAt(
  { room, ground, scale, bearing }: Frame,
  [x0, y0]: Point,
  way: number,
  meter: number,
  /** How much larger than life what stands on it is. */
  grown = 1,
): Stage {
  const [c, n] = [Math.cos(way) * grown, Math.sin(way) * grown];
  const at = (right: number, down: number): readonly [number, number] =>
    ground([x0 + (right * c - down * n) * meter, y0 + (right * n + down * c) * meter]);
  const spot = (right: number, down: number, up = 0): V3 => {
    const [x, y] = at(right, down);
    return [x, y, up * scale * grown];
  };
  const [ax] = room.cast(...spot(-0.5, 0));
  const [bx] = room.cast(...spot(0.5, 0));
  return {
    room,
    spot,
    p: (right, down, up = 0) => {
      const [x, y] = room.cast(...spot(right, down, up));
      return [x, y];
    },
    deep: (right, down, up = 0) => room.cast(...spot(right, down, up))[2],
    at: (right, down) => {
      const [x, y] = at(right, down);
      return { x, y };
    },
    turn: (a) => a + way - bearing,
    scale: scale * grown,
    wide: Math.abs(bx - ax),
  };
}

/** Lines of one width through `points`, sharp where they turn. */
export function draft(
  g: Pen,
  points: readonly V2[],
  width: number,
  { to = 1, closed = false }: { readonly to?: number; readonly closed?: boolean } = {},
): void {
  const all = closed && points[0] !== undefined ? [...points, points[0]] : points;
  const far = [0];
  all.forEach(([x, y], i) => {
    const last = all[i - 1];
    if (last !== undefined) far.push((far.at(-1) ?? 0) + Math.hypot(x - last[0], y - last[1]));
  });
  const end = (far.at(-1) ?? 0) * clamp(to);
  if (end <= 0) return;
  g.beginPath();
  all.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y);
    else {
      const [a, b] = [far[i - 1] ?? 0, far[i] ?? 0];
      if (a >= end) return;
      const f = clamp((end - a) / (b - a || 1));
      const [px, py] = all[i - 1] ?? [x, y];
      g.lineTo(mix(px, x, f), mix(py, y, f));
    }
  });
  if (closed && to >= 1) g.closePath();
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
}

/** A soft stroke, thin at its ends. */
export function flick(g: Pen, points: readonly V2[], width: number, to = 1): void {
  const line = soft(points, false, 5);
  lay(g, line, stroke(line.length, width, 0.25, 0.35, to));
}

/** The closed shape through `points`, filled. */
export function shape(g: Pen, points: readonly V2[], color: string | CanvasGradient): void {
  g.beginPath();
  points.forEach(([x, y], i) => {
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/** A soft round light. */
export function gleam(g: Pen, [x, y]: V2, r: number, color: Ink, much: number): void {
  if (much <= 0.003 || r <= 0) return;
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, rgb(color, much));
  light.addColorStop(0.35, rgb(color, much * 0.42));
  light.addColorStop(1, rgb(color, 0));
  g.fillStyle = light;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A round piece of a thing: a ball along three axes, or a stroke from one round end to another. */
export type Lump =
  | { readonly at: V3; readonly axes: readonly [V3, V3, V3] }
  | { readonly a: V3; readonly ra: number; readonly b: V3; readonly rb: number };

/** Draws round pieces as one body: its dark, the light it holds, and the line around it. */
export function solid(
  g: Pen,
  room: Room,
  lumps: readonly Lump[],
  look: {
    readonly color: Ink;
    /** How far the pieces grow into each other, and how wide its line is, in picture pixels. */
    readonly grow: number;
    readonly line: number;
    readonly dark?: Ink;
    readonly holds?: number;
    readonly light?: number;
  },
): void {
  const { color, grow, line, dark = [8, 8, 9], holds = 0.1, light = 1 } = look;
  if (light <= 0) return;
  const spots = lumps.map((one) => {
    if ('axes' in one) {
      const [x, y] = room.cast(...one.at);
      const axes = one.axes.map((v): V2 => {
        const [ax, ay] = room.cast(...add(one.at, v, 0.1));
        return [(ax - x) * 10, (ay - y) * 10];
      });
      return { at: [x, y] as V2, axes };
    }
    const [a, b] = [one.a, one.b].map((p, i) => {
      const [x, y] = room.cast(...p);
      const r = i === 0 ? one.ra : one.rb;
      const [sx, sy] = room.cast(p[0] + 1, p[1], p[2]);
      return { at: [x, y] as V2, r: r * Math.hypot(sx - x, sy - y) };
    }) as [{ at: V2; r: number }, { at: V2; r: number }];
    return { at: a.at, r: a.r, to: b.at, end: b.r };
  });
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const one of spots) {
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
  if (x1 < -20 || y1 < -20 || x0 > W + 20 || y0 > H + 20) return;
  const wide = Math.max(x1 - x0, y1 - y0);
  const grid = gridOver(
    [Math.max(x0, -40), Math.max(y0, -40), Math.min(x1, W + 40), Math.min(y1, H + 40)],
    Math.min(3.5, Math.max(0.8, wide / 220)),
    Math.max(6, grow * 1.2, line * 3),
  );
  let whole = empty(grid);
  for (const one of spots) {
    const field = empty(grid);
    if ('axes' in one) ball(grid, field, one.at, one.axes);
    else taper(grid, field, one.at, one.r, one.to, one.end);
    whole = join(whole, field, grow);
  }
  const loops = rings(grid, close(grid, whole)).map((loop) => calm(loop, grid.cell * 1.3, 2));
  g.fillStyle = rgb(dark, clamp(light * 1.5));
  fill(g, loops);
  const lit = g.createLinearGradient(0, y0, 0, y1);
  lit.addColorStop(0, rgb(color, holds * 1.7 * light));
  lit.addColorStop(1, rgb(color, holds * 0.4 * light));
  g.fillStyle = lit;
  fill(g, loops);
  g.fillStyle = rgb(color, light);
  for (const loop of loops) lay(g, loop, () => line, true);
}

/** The picture itself as a room: x to the right, h up, `y` a little of the way down, in its pixels. */
export const flatRoom = (lean = 0.22): Room => ({
  cast: (x, y, h) => [x, y * lean - h, 6000 - y],
  eye: [540, 6000, 1400],
});

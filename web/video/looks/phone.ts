/** A phone that stands on the map, drawn in light, and the page it shows. */
import { ink, mix, onFace, shape } from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';

/** Its sides, in its own widths. */
export const TALL = 1.98;
const ROUND = 0.13;
const THICK = 0.1;
const EDGE: RGB = [255, 226, 178];

export interface Phone {
  /** Its width, in the spot's meters. */
  readonly wide: number;
  /** How far it leans back, in radians. */
  readonly lean: number;
  readonly light?: number;
  /** How bright its page is. */
  readonly on?: number;
  /** Draws the page, 1000 wide and `TALL` thousand high. */
  readonly page: (g: G) => void;
}

/** Its outline: right and up, in widths. */
const OUTLINE: readonly V2[] = (
  [
    [0.5 - ROUND, TALL - ROUND, 0],
    [-0.5 + ROUND, TALL - ROUND, 1],
    [-0.5 + ROUND, ROUND, 2],
    [0.5 - ROUND, ROUND, 3],
  ] as const
).flatMap(([x, y, quarter]) =>
  Array.from({ length: 9 }, (_, i): V2 => {
    const a = ((quarter + i / 8) * Math.PI) / 2;
    return [x + ROUND * Math.cos(a), y + ROUND * Math.sin(a)];
  }),
);

export function drawPhone(g: G, spot: Spot, { wide, lean, light = 1, on = 1, page }: Phone): void {
  if (light <= 0) return;
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  /** Right, up and out of the glass, in widths. */
  const at = (x: number, z: number, out = 0): V2 =>
    spot.at(x * wide, (-z * s + out * c) * wide, (z * c + out * s) * wide);
  const w = Math.max(2.4, spot.unit * wide * 0.012);
  g.save();
  g.globalAlpha *= light;
  g.lineJoin = 'round';
  // Its back and its side, then its front.
  for (let i = 6; i >= 0; i--) {
    shape(
      g,
      OUTLINE.map(([x, z]) => at(x, z, (-THICK * i) / 6)),
    );
    g.fillStyle = ink([26, 17, 12]);
    g.fill();
    g.strokeStyle = ink(EDGE, i === 6 ? 0.9 : 0.1);
    g.lineWidth = w * 0.8;
    g.stroke();
  }
  const face = OUTLINE.map(([x, z]) => at(x, z));
  shape(g, face);
  g.fillStyle = ink([12, 9, 9]);
  g.fill();
  g.save();
  const inner = OUTLINE.map(([x, z]) =>
    at(x * 0.93, TALL / 2 + (z - TALL / 2) * (1 - 0.07 / TALL)),
  );
  shape(g, inner);
  g.clip();
  onFace(g, at(-0.5, TALL), at(-0.499, TALL), at(-0.5, TALL - 0.001));
  g.fillStyle = ink([24, 16, 14]);
  g.fillRect(0, 0, 1000, 1000 * TALL);
  g.globalAlpha *= on;
  page(g);
  g.restore();
  shape(g, face);
  g.strokeStyle = ink([255, 240, 212]);
  g.lineWidth = w * 1.5;
  g.stroke();
  shape(g, inner);
  g.strokeStyle = ink(EDGE, 0.35);
  g.lineWidth = w * 0.6;
  g.stroke();
  // The slot it speaks through.
  g.fillStyle = ink(EDGE, 0.7);
  shape(g, [
    at(-0.07, TALL - 0.052),
    at(0.07, TALL - 0.052),
    at(0.07, TALL - 0.064),
    at(-0.07, TALL - 0.064),
  ]);
  g.fill();
  g.restore();
}

/** `text`'s letters one by one on a page, each with its own place, for `put` to draw. */
export function letters(
  g: G,
  text: string,
  x: number,
  put: (letter: string, x: number, i: number) => void,
): void {
  for (let i = 0; i < text.length; i++) {
    put(text[i] ?? '', x + g.measureText(text.slice(0, i)).width, i);
  }
}

/** Between two sizes, for a line of type that comes. */
export const grow = (from: number, to: number, t: number): number => mix(from, to, t);

/** A phone that stands on the map, drawn in light, and the page it shows. */
import { ink, onFace, shape } from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';

/** Its sides, in its own widths. */
export const TALL = 1.98;
const ROUND = 0.13;
const THICK = 0.1;
const EDGE: RGB = [255, 226, 178];

export interface Phone {
  /** Its width, in the spot's meters. */
  readonly wide: number;
  /** Its height in widths, TALL when left out. The page has as many thousand. */
  readonly tall?: number;
  /** How far it leans back, in radians. */
  readonly lean: number;
  readonly light?: number;
  /** How bright its page is. */
  readonly on?: number;
  /** Draws the page, 1000 wide and `TALL` thousand high. */
  readonly page: (g: G) => void;
}

/** Its outline: right and up, in widths. */
const outlineOf = (tall: number): V2[] =>
  (
    [
      [0.5 - ROUND, tall - ROUND, 0],
      [-0.5 + ROUND, tall - ROUND, 1],
      [-0.5 + ROUND, ROUND, 2],
      [0.5 - ROUND, ROUND, 3],
    ] as const
  ).flatMap(([x, y, quarter]) =>
    Array.from({ length: 9 }, (_, i): V2 => {
      const a = ((quarter + i / 8) * Math.PI) / 2;
      return [x + ROUND * Math.cos(a), y + ROUND * Math.sin(a)];
    }),
  );

const sheet = ((): OffscreenCanvasRenderingContext2D => {
  const g = new OffscreenCanvas(1000, 1000 * TALL).getContext('2d');
  if (g === null) throw new Error('no 2d canvas');
  return g;
})();

export function drawPhone(
  g: G,
  spot: Spot,
  { wide, tall = TALL, lean, light = 1, on = 1, page }: Phone,
): void {
  if (light <= 0) return;
  const outline = outlineOf(tall);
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
      outline.map(([x, z]) => at(x, z, (-THICK * i) / 6)),
    );
    g.fillStyle = ink([26, 17, 12]);
    g.fill();
    g.strokeStyle = ink(EDGE, i === 6 ? 0.9 : 0.1);
    g.lineWidth = w * 0.8;
    g.stroke();
  }
  const face = outline.map(([x, z]) => at(x, z));
  shape(g, face);
  g.fillStyle = ink([12, 9, 9]);
  g.fill();
  g.save();
  const inner = outline.map(([x, z]) =>
    at(x * 0.93, tall / 2 + (z - tall / 2) * (1 - 0.07 / tall)),
  );
  shape(g, inner);
  g.clip();
  // The page on its own, then laid on the glass in small pieces, so it is right from every side.
  sheet.globalAlpha = 1;
  sheet.fillStyle = ink([24, 16, 14]);
  sheet.fillRect(0, 0, 1000, 1000 * tall);
  sheet.save();
  sheet.globalAlpha = on;
  page(sheet);
  sheet.restore();
  const [ACROSS, DOWN] = [8, 16];
  const [dx, dy] = [1000 / ACROSS, (1000 * tall) / DOWN];
  const on_ = (px: number, py: number): V2 => at(px / 1000 - 0.5, tall - py / 1000);
  g.imageSmoothingQuality = 'high';
  for (let i = 0; i < ACROSS; i++) {
    for (let j = 0; j < DOWN; j++) {
      const [x, y] = [i * dx, j * dy];
      const [o, right, below] = [on_(x, y), on_(x + dx, y), on_(x, y + dy)];
      g.save();
      onFace(g, o, right, below);
      // Each a little larger than its place: no seam shows.
      const [across, down] = [Math.min(dx + 3, 1000 - x), Math.min(dy + 3, 1000 * tall - y)];
      g.drawImage(sheet.canvas, x, y, across, down, 0, 0, across / dx, down / dy);
      g.restore();
    }
  }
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
    at(-0.07, tall - 0.052),
    at(0.07, tall - 0.052),
    at(0.07, tall - 0.064),
    at(-0.07, tall - 0.064),
  ]);
  g.fill();
  g.restore();
}

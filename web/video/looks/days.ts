/** A day of the calendar as a tile on the ground: its name on one side, a sun on the other. */
import { drawSun } from './sun.ts';
import { clamp } from './look.ts';
import { blend, ink, mix, onFace, shape } from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';

const LINE: RGB = [206, 220, 232];
const GOLD: RGB = [255, 206, 104];

export interface Day {
  readonly name: string;
  /** Its side, in the spot's meters. */
  readonly size: number;
  /** 0 with its name up, 1 turned over. */
  readonly over?: number;
  readonly t: number;
  readonly light?: number;
  /** Light that passes over it. */
  readonly glint?: number;
  /** How far it stands up at its far side, in radians, to face us. */
  readonly raise?: number;
}

const CORNER = 0.13;
const TILE: readonly V2[] = (
  [
    [0.5 - CORNER, 0.5 - CORNER, 0],
    [-0.5 + CORNER, 0.5 - CORNER, 1],
    [-0.5 + CORNER, -0.5 + CORNER, 2],
    [0.5 - CORNER, -0.5 + CORNER, 3],
  ] as const
).flatMap(([x, y, q]) =>
  Array.from({ length: 6 }, (_, i): V2 => {
    const a = ((q + i / 5) * Math.PI) / 2;
    return [x + CORNER * Math.cos(a), y + CORNER * Math.sin(a)];
  }),
);

export function drawDay(
  g: G,
  spot: Spot,
  { name, size, over = 0, t, light = 1, glint = 0, raise = 0.5 }: Day,
): void {
  if (light <= 0) return;
  const turned = raise + over * Math.PI;
  const [c, s] = [Math.cos(turned), Math.sin(turned)];
  const lift = Math.sin(raise) * 0.5 + Math.sin(clamp(over) * Math.PI) * 0.75;
  const thick = 0.09;
  /** Right and away from us on the tile, and out of its named side, in its own sizes. */
  const at = (u: number, v: number, out = 0): V2 =>
    spot.at(u * size, (-v * c + out * s) * size, (v * s + out * c + lift) * size);
  const [a, b, d] = [at(0, 0), at(1, 0), at(0, 1)];
  const front = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0;
  const w = Math.max(2, spot.unit * size * 0.035);
  const line = front ? blend(LINE, [255, 255, 255], glint) : GOLD;
  g.save();
  g.globalAlpha *= light;
  g.lineJoin = 'round';
  for (const out of front ? [-thick, -thick / 2, 0] : [0, -thick / 2, -thick]) {
    const last = out === (front ? 0 : -thick);
    shape(
      g,
      TILE.map(([u, v]) => at(u, v, out)),
    );
    g.fillStyle = front ? ink([16, 21, 27]) : ink([58, 28, 8]);
    g.fill();
    if (front && last) {
      g.fillStyle = ink(LINE, 0.05 + 0.2 * glint);
      g.fill();
    }
    g.strokeStyle = ink(line, last ? 1 : 0.35);
    g.lineWidth = last ? w : w * 0.7;
    g.stroke();
  }
  // What stands on it, laid on its face: a hundred across.
  g.save();
  if (front) {
    onFace(g, at(-0.5, 0.5), at(-0.49, 0.5), at(-0.5, 0.49));
    g.fillStyle = ink(LINE, mix(0.92, 1, glint));
    g.font = "700 36px 'Geist Variable'";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name, 50, 53);
  } else {
    onFace(g, at(-0.5, -0.5, -thick), at(-0.49, -0.5, -thick), at(-0.5, -0.49, -thick));
    drawSun(g, { x: 50, y: 50, r: 21, t: t * 3, plain: true });
  }
  g.restore();
  g.restore();
}

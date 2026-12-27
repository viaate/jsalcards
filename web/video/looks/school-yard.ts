/**
 * What says "school" without a word, for any story told on the map: a flag on its pole before the
 * door, and the light a school is from far above, warm while it is open and blue once it is closed.
 */
import { H as HIGH, W as WIDE, gleam } from './light.ts';
import { clamp } from './look.ts';
import type { Frame, Point } from './play.ts';
import { blend, ink } from './stand.ts';
import type { RGB } from './stand.ts';

const OPEN: RGB = [255, 214, 150];
/** The blue of a closed school, everywhere on the site (BLUE in town-type.ts). */
const CLOSED: RGB = [127, 212, 255];

/**
 * A flag on a pole of `tall` meters at `at`: warm stripes and a plain field in the corner, moved by a
 * light wind, `t` seconds in. It flies to the right of the picture, or to the left with `side` -1.
 */
export function drawFlag(
  { g, room, ground, scale }: Frame,
  at: Point,
  {
    tall = 11,
    t,
    side = 1,
    light = 1,
  }: { tall?: number; t: number; side?: 1 | -1; light?: number },
): void {
  if (light <= 0) return;
  const [x, y] = ground(at);
  const [fx, fy] = room.cast(x, y, 0);
  const [tx, ty] = room.cast(x, y, tall * scale);
  const high = Math.hypot(tx - fx, ty - fy);
  if (high < 2) return;
  const [long, deep] = [high * 0.46, high * 0.27];
  g.save();
  g.globalAlpha *= light;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = ink([255, 240, 214]);
  g.lineWidth = Math.max(2.5, high * 0.026);
  g.beginPath();
  g.moveTo(fx, fy);
  g.lineTo(tx, ty);
  g.stroke();
  /** `u` along the cloth, `v` down it: it hangs a little, and waves more the farther it is out. */
  const cloth = (u: number, v: number): readonly [number, number] => {
    const wave = Math.sin(t * 5.2 - u * 5.4) * high * 0.022 * u;
    return [tx + side * long * u, ty + high * 0.02 + deep * v + wave + high * 0.035 * u * u];
  };
  const patch = (u1: number, v0: number, v1: number, color: string): void => {
    g.beginPath();
    for (let i = 0; i <= 12; i++) g.lineTo(...cloth((u1 * i) / 12, v0));
    for (let i = 12; i >= 0; i--) g.lineTo(...cloth((u1 * i) / 12, v1));
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  for (let row = 0; row < 7; row++) {
    patch(1, row / 7, (row + 1) / 7, ink(row % 2 === 0 ? [222, 82, 62] : [255, 240, 220]));
  }
  patch(0.42, 0, 4 / 7, ink([58, 62, 92]));
  g.beginPath();
  g.arc(tx, ty, Math.max(3, high * 0.024), 0, 7);
  g.fillStyle = ink([255, 222, 150]);
  g.fill();
  g.restore();
}

/**
 * A school seen from so high that it is only a light, `r` pixels of the picture wide: `closed` 0 is
 * warm, 1 blue. On its way there it flares up once, so one sees which it was.
 */
export function drawSchoolLight(
  { g, room, ground }: Pick<Frame, 'g' | 'room' | 'ground'>,
  at: Point,
  { r = 15, closed = 0, light = 1 }: { r?: number; closed?: number; light?: number },
): void {
  const [x, y] = room.cast(...ground(at), 0);
  if (light <= 0 || x < -200 || y < -200 || x > WIDE + 200 || y > HIGH + 200) return;
  const share = clamp(closed);
  const color = blend(OPEN, CLOSED, share);
  const flare = Math.sin(Math.PI * share);
  gleam(g, [x, y], r * (4.6 + 3 * flare), color, 0.55 * light);
  g.save();
  g.globalAlpha *= light;
  g.beginPath();
  g.arc(x, y, r * (0.62 + 0.4 * flare), 0, 7);
  g.fillStyle = ink(blend(color, [255, 255, 255], 0.45 + 0.4 * flare));
  g.fill();
  g.restore();
}

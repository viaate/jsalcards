/**
 * A school's cafeteria at night, a few lines: its floor, the wall at its end, long tables with
 * round seats, and the counter before us. What walks there is seen on the wall as a shadow, thrown
 * by a real light: the sums of the light decide how large it is.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import type { Room } from './hen.ts';
import { PLAIN, draft, shape } from './light.ts';
import type { Stage } from './light.ts';

/** The room on its stage, in meters. */
export const HALL: Readonly<Record<'half' | 'back' | 'front' | 'high', number>> = {
  half: 40,
  back: -30,
  front: 40,
  high: 80,
};

/** The way from the light through a place to the wall at `back`, as a room of its own. */
export function wallRoom(stage: Stage, light: V3, back: number): Room {
  const [lx, ly, lh] = stage.spot(...light);
  const [ox, oy] = stage.spot(0, back);
  const [px, py] = stage.spot(0, back + 1);
  const [nx, ny] = [px - ox, py - oy];
  const from = (lx - ox) * nx + (ly - oy) * ny;
  return {
    cast: (x, y, h) => {
      const at = (x - ox) * nx + (y - oy) * ny;
      // Never behind the light, nor beside it.
      const k = from / Math.max(from * 0.06, from - at);
      const [a, b, deep] = stage.room.cast(lx + (x - lx) * k, ly + (y - ly) * k, lh + (h - lh) * k);
      return [a, b, deep / k];
    },
    eye: [lx, ly, lh],
  };
}

/** The wall's own corners in the picture. */
export const wallOf = (stage: Stage, half: number, back: number, high: number): V2[] => [
  stage.p(-half, back),
  stage.p(-half, back, high),
  stage.p(half, back, high),
  stage.p(half, back),
];

/** The light on the wall and on the floor before it: whole at `x`, `up`, and going out from there. */
export function lightWall(
  g: Pen,
  stage: Stage,
  {
    half,
    back,
    high,
    x,
    up,
    wide,
    color,
    much,
  }: {
    readonly half: number;
    readonly back: number;
    readonly high: number;
    readonly x: number;
    readonly up: number;
    /** Meters from there to where it is out. */
    readonly wide: number;
    readonly color: Ink;
    readonly much: number;
  },
): void {
  if (much <= 0.003) return;
  const [cx, cy] = stage.p(x, back, up);
  const r = wide * stage.wide;
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  glow.addColorStop(0, rgb(color, 0.62 * much));
  glow.addColorStop(0.4, rgb(color, 0.42 * much));
  glow.addColorStop(0.75, rgb(color, 0.14 * much));
  glow.addColorStop(1, rgb(color, 0));
  g.save();
  shape(g, wallOf(stage, half, back, high), glow);
  // The floor takes less of it.
  const [fx, fy] = stage.p(x, back + 10);
  g.beginPath();
  for (const [a, b] of [
    [-half, back],
    [half, back],
    [half, 60],
    [-half, 60],
  ] as const)
    g.lineTo(...stage.p(a, b));
  g.closePath();
  g.clip();
  g.translate(fx, fy);
  g.scale(1, 0.55);
  const floor = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.95);
  floor.addColorStop(0, rgb(color, 0.34 * much));
  floor.addColorStop(0.5, rgb(color, 0.14 * much));
  floor.addColorStop(1, rgb(color, 0));
  g.fillStyle = floor;
  g.fillRect(-r, -r * 2, r * 2, r * 4);
  g.restore();
}

/** Its floor's tiles, its wall and the lines where they meet. */
export function drawHall(g: Pen, stage: Stage, seen: number, half = HALL.half): void {
  const { back, front, high } = HALL;
  g.lineCap = 'butt';
  for (let k = -half; k <= half; k += 8) {
    g.strokeStyle = rgb(PLAIN, 0.11 * seen);
    draft(g, [stage.p(k, back), stage.p(k, front)], 1.6);
  }
  for (let k = back; k <= front; k += 8) {
    g.strokeStyle = rgb(PLAIN, 0.11 * seen);
    draft(g, [stage.p(-half, k), stage.p(half, k)], 1.6);
  }
  g.strokeStyle = rgb(PLAIN, 0.55 * seen);
  draft(g, wallOf(stage, half, back, high), 3, { closed: true });
}

/** A long table with a row of round seats on each side of it. */
export function drawTable(
  g: Pen,
  stage: Stage,
  {
    x,
    y,
    long,
    deep = 7,
    seen,
  }: {
    readonly x: number;
    readonly y: number;
    readonly long: number;
    readonly deep?: number;
    readonly seen: number;
  },
): void {
  const top = 8;
  const w = Math.max(2, stage.wide * 0.24);
  const seat = (sx: number, sy: number): void => {
    const [cx, cy] = stage.p(sx, sy, 4.6);
    const [fx, fy] = stage.p(sx, sy, 0);
    const r = 2.1 * stage.wide;
    g.strokeStyle = rgb(PLAIN, 0.42 * seen);
    draft(
      g,
      [
        [cx, cy],
        [fx, fy],
      ],
      w * 0.9,
    );
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.55, 0, 0, 7);
    g.fillStyle = `rgb(14 16 18 / ${seen.toFixed(3)})`;
    g.fill();
    g.fillStyle = rgb(PLAIN, 0.1 * seen);
    g.fill();
    g.strokeStyle = rgb(PLAIN, 0.75 * seen);
    g.lineWidth = w * 0.8;
    g.stroke();
  };
  const seats = Math.max(2, Math.round(long / 8.5));
  const spots = Array.from({ length: seats }, (_, i) => x + ((i + 0.5) / seats - 0.5) * long);
  for (const s of spots) seat(s, y - deep / 2 - 4);
  g.strokeStyle = rgb(PLAIN, 0.6 * seen);
  for (const side of [-0.36, 0.36]) {
    draft(g, [stage.p(x + side * long, y, top), stage.p(x + side * long, y, 0)], w * 1.4);
    draft(g, [stage.p(x + side * long, y - 3, 0), stage.p(x + side * long, y + 3, 0)], w * 1.2);
  }
  const plate = (up: number): V2[] => [
    stage.p(x - long / 2, y - deep / 2, up),
    stage.p(x + long / 2, y - deep / 2, up),
    stage.p(x + long / 2, y + deep / 2, up),
    stage.p(x - long / 2, y + deep / 2, up),
  ];
  const under = plate(top - 0.9);
  shape(
    g,
    [...plate(top).slice(3), ...plate(top).slice(2, 3), ...under.slice(2)],
    `rgb(10 12 14 / ${seen.toFixed(3)})`,
  );
  g.strokeStyle = rgb(PLAIN, 0.6 * seen);
  draft(
    g,
    [plate(top)[3] ?? [0, 0], under[3] ?? [0, 0], under[2] ?? [0, 0], plate(top)[2] ?? [0, 0]],
    w * 0.8,
  );
  const face = g.createLinearGradient(
    0,
    (plate(top)[0] ?? [0, 0])[1],
    0,
    (plate(top)[3] ?? [0, 0])[1],
  );
  face.addColorStop(0, `rgb(44 48 52 / ${seen.toFixed(3)})`);
  face.addColorStop(1, `rgb(20 23 26 / ${seen.toFixed(3)})`);
  shape(g, plate(top), face);
  g.strokeStyle = rgb(PLAIN, 0.95 * seen);
  draft(g, plate(top), w, { closed: true });
  for (const s of spots) seat(s, y + deep / 2 + 4);
}

/** The counter the food is given out over: dark, before us, its top a line of light. */
export function drawCounter(g: Pen, stage: Stage, y: number, seen: number): void {
  const [half, deep, high] = [46, 9, 13];
  const top = [
    stage.p(-half, y, high),
    stage.p(half, y, high),
    stage.p(half, y + deep, high),
    stage.p(-half, y + deep, high),
  ];
  const front = [
    stage.p(-half, y + deep, high),
    stage.p(half, y + deep, high),
    stage.p(half, y + deep, 0),
    stage.p(-half, y + deep, 0),
  ];
  const [, t0] = top[0] ?? [0, 0];
  const [, t1] = top[3] ?? [0, 1];
  const lit = g.createLinearGradient(0, t0, 0, t1);
  lit.addColorStop(0, `rgb(66 71 75 / ${seen.toFixed(3)})`);
  lit.addColorStop(1, `rgb(30 33 36 / ${seen.toFixed(3)})`);
  shape(g, front, `rgb(9 11 13 / ${seen.toFixed(3)})`);
  shape(g, top, lit);
  g.strokeStyle = rgb(PLAIN, 0.95 * seen);
  const w = Math.max(2, stage.wide * 0.26);
  draft(g, top, w, { closed: true });
  g.strokeStyle = rgb(PLAIN, 0.35 * seen);
  for (let x = -half + 11.5; x < half; x += 11.5)
    draft(g, [stage.p(x, y + deep, high - 1.5), stage.p(x, y + deep, 0)], w * 0.6);
  // Two trays on it.
  for (const x of [-20, 13]) {
    const tray = (r: number): V2[] => [
      stage.p(x - 6 * r, y + deep / 2 - 3 * r, high + 0.3),
      stage.p(x + 6 * r, y + deep / 2 - 3 * r, high + 0.3),
      stage.p(x + 6 * r, y + deep / 2 + 3 * r, high + 0.3),
      stage.p(x - 6 * r, y + deep / 2 + 3 * r, high + 0.3),
    ];
    g.strokeStyle = rgb(PLAIN, 0.7 * seen);
    draft(g, tray(1), w * 0.7, { closed: true });
    draft(g, tray(0.78), w * 0.45, { closed: true });
  }
}

/** The look of a camera on a wall: gray, lines of a screen, its corners, a red dot and its clock. */
export function drawScreen(
  g: Pen,
  t: number,
  {
    from,
    seen,
    grain,
    top = 690,
    foot = 1700,
    clock: timed = true,
  }: {
    readonly from: number;
    readonly seen: number;
    readonly grain: OffscreenCanvas;
    /** Where its corners stand, in the picture's pixels. */
    readonly top?: number;
    readonly foot?: number;
    /** With the seconds it has run. */
    readonly clock?: boolean;
  },
): void {
  if (seen <= 0) return;
  const [x0, y0, x1, y1] = [48, top, 1032, foot];
  g.save();
  // One line of light goes slowly down the screen.
  const roll = y0 + (((t - from) * 0.33) % 1) * (y1 - y0 + 240) - 120;
  const band = g.createLinearGradient(0, roll - 110, 0, roll + 110);
  band.addColorStop(0, rgb(PLAIN, 0));
  band.addColorStop(0.5, rgb(PLAIN, 0.05 * seen));
  band.addColorStop(1, rgb(PLAIN, 0));
  g.fillStyle = band;
  g.fillRect(0, roll - 110, 1080, 220);
  g.globalAlpha = seen;
  // The grain drifts, a little every frame: it never blinks.
  const drift = ((t - from) * 40) % 256;
  g.globalCompositeOperation = 'overlay';
  for (let y = -256; y < 1920; y += 256)
    for (let x = -256; x < 1080; x += 256) g.drawImage(grain, x + drift * 0.6, y + drift);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgb(0 0 0 / 0.16)';
  for (let y = 0; y < 1920; y += 6) g.fillRect(0, y, 1080, 2);
  const wide = g.createRadialGradient(540, 1180, 420, 540, 1180, 1050);
  wide.addColorStop(0, 'rgb(0 0 0 / 0)');
  wide.addColorStop(1, 'rgb(0 0 0 / 0.72)');
  g.fillStyle = wide;
  g.fillRect(0, 0, 1080, 1920);
  // Its corners close in on the room as it starts.
  const near = mix(70, 0, seen);
  g.strokeStyle = rgb(PLAIN, 0.95);
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  g.lineWidth = 6;
  for (const [x, y, sx, sy] of [
    [x0 - near, y0 - near, 1, 1],
    [x1 + near, y0 - near, -1, 1],
    [x1 + near, y1 + near, -1, -1],
    [x0 - near, y1 + near, 1, -1],
  ] as const) {
    g.beginPath();
    g.moveTo(x + sx * 78, y);
    g.lineTo(x, y);
    g.lineTo(x, y + sy * 78);
    g.stroke();
  }
  const dot = 0.72 + 0.28 * Math.cos((t - from) * Math.PI * 2);
  g.fillStyle = `rgb(255 62 54 / ${dot.toFixed(3)})`;
  g.beginPath();
  g.arc(x0 + 52, y0 + 54, 15, 0, 7);
  g.fill();
  g.fillStyle = rgb(PLAIN);
  g.textBaseline = 'middle';
  g.font = "600 38px 'Geist Mono Variable'";
  g.textAlign = 'left';
  g.fillText('CAMERA', x0 + 84, y0 + 56);
  if (timed) {
    const clock = Math.max(0, t - from);
    const two = (v: number): string => String(Math.floor(v)).padStart(2, '0');
    g.textAlign = 'right';
    g.fillText(`00:${two(clock)}:${two((clock % 1) * 30)}`, x1 - 36, y0 + 56);
  }
  g.restore();
}

/** Grain, once: always the same. */
export function grainOf(chance: (i: number, salt: number) => number): OffscreenCanvas {
  const canvas = new OffscreenCanvas(256, 256);
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('no 2d canvas');
  const image = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = Math.round(255 * chance(i, 211));
    image.data.set([v, v, v, 34], i * 4);
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

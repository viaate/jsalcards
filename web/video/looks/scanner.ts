/**
 * A hand that holds a small scanner, as a shelter has it: a ring that reads, a handle with a
 * window on it, and the fingers around the handle. It lies in the picture's own plane.
 */
import { rgb } from './blob.ts';
import type { Ink, Pen, V3 } from './blob.ts';
import { FOLK, PLAIN, draft, flatRoom, solid } from './light.ts';
import type { Lump } from './light.ts';

const READ: Ink = [170, 255, 190];

export function drawScanner(
  g: Pen,
  {
    x,
    y,
    size,
    angle,
    light = 1,
    reads = 0,
    words = '',
  }: {
    /** Where the middle of its ring is, in picture pixels. */
    readonly x: number;
    readonly y: number;
    /** The ring's own radius. */
    readonly size: number;
    readonly angle: number;
    readonly light?: number;
    /** 0 to 1: it has found something. */
    readonly reads?: number;
    readonly words?: string;
  },
): void {
  if (light <= 0) return;
  const [c, n] = [Math.cos(angle), Math.sin(angle)];
  /** Its own plane: u along the handle, v down across it. */
  const at = (u: number, v: number): V3 => [
    x + (u * c - v * n) * size,
    0,
    -(y + (u * n + v * c) * size),
  ];
  const bone = (
    a: readonly [number, number],
    ra: number,
    b: readonly [number, number],
    rb: number,
  ): Lump => ({
    a: at(...a),
    ra: ra * size,
    b: at(...b),
    rb: rb * size,
  });
  const room = flatRoom(0);
  const line = Math.max(2.5, size * 0.062);
  const skin = {
    color: FOLK,
    grow: size * 0.16,
    line,
    holds: 0.13,
    light,
    dark: [18, 12, 9] as const,
  };
  // The arm in its sleeve, and the palm behind the handle.
  solid(g, room, [bone([3.9, 0.75], 0.5, [5.2, 1.5], 0.56)], skin);
  solid(g, room, [bone([4.6, 1.15], 0.78, [17, 7.6], 1.3)], {
    ...skin,
    color: PLAIN,
    holds: 0.05,
    dark: [12, 14, 16],
  });
  solid(g, room, [bone([4.45, 1.06], 0.84, [4.62, 1.15], 0.85)], {
    ...skin,
    color: PLAIN,
    holds: 0.12,
    dark: [12, 14, 16],
  });
  solid(
    g,
    room,
    [
      {
        at: at(3.05, 0.28),
        axes: [
          [0.8 * size * c, 0, -0.8 * size * n],
          [0.62 * size * n, 0, 0.62 * size * c],
          [0, 0.3 * size, 0],
        ],
      },
      bone([3.3, 0.4], 0.55, [3.95, 0.78], 0.46),
    ],
    skin,
  );
  // The ring and the handle.
  const [px, py] = room.cast(...at(0, 0));
  const round = (r: number): void => {
    g.moveTo(px + r * size, py);
    g.arc(px, py, r * size, 0, Math.PI * 2);
  };
  solid(
    g,
    room,
    [
      bone([0, 0], 1, [0.001, 0], 1),
      bone([0.8, 0], 0.34, [1.5, 0], 0.42),
      bone([1.5, 0], 0.42, [3.7, 0], 0.36),
    ],
    { color: PLAIN, grow: size * 0.25, line, holds: 0.12, light, dark: [13, 16, 18] },
  );
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.globalAlpha = light;
  g.beginPath();
  round(0.63);
  g.fill();
  g.restore();
  g.strokeStyle = rgb(PLAIN, light);
  g.lineWidth = line * 0.85;
  g.beginPath();
  round(0.63);
  g.stroke();
  g.strokeStyle = rgb(READ, (0.35 + 0.65 * reads) * light);
  g.lineWidth = line * (0.6 + 0.9 * reads);
  g.beginPath();
  round(0.81);
  g.stroke();
  // Its window.
  g.save();
  g.translate(...(room.cast(...at(1.62, 0)).slice(0, 2) as [number, number]));
  g.rotate(angle);
  g.fillStyle = `rgb(6 14 10 / ${light.toFixed(3)})`;
  g.strokeStyle = rgb(READ, (0.5 + 0.5 * reads) * light);
  g.lineWidth = line * 0.5;
  g.beginPath();
  g.roundRect(-0.46 * size, -0.22 * size, 0.92 * size, 0.44 * size, 0.07 * size);
  g.fill();
  g.fillStyle = rgb(READ, 0.18 * reads * light);
  g.fill();
  g.stroke();
  if (words !== '') {
    g.fillStyle = rgb(READ, light);
    g.font = `600 ${(size * 0.24).toFixed(1)}px 'Geist Mono Variable'`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(words, 0, size * 0.01, size * 0.84);
  }
  g.restore();
  // Four fingers come around from below, the thumb lies along the top.
  [0, 1, 2, 3].forEach((i) => {
    const u = 3.52 - i * 0.36;
    const far = [0.0, 0.05, 0.03, -0.05][i] ?? 0;
    solid(
      g,
      room,
      [
        bone([u + 0.12, 0.62], 0.2, [u - 0.02, 0.2], 0.195),
        bone([u - 0.02, 0.2], 0.195, [u - 0.06, -0.24 - far], 0.17),
      ],
      { ...skin, grow: size * 0.08 },
    );
    const [ax, ay] = room.cast(...at(u - 0.16, -0.27 - far));
    const [bx, by] = room.cast(...at(u + 0.04, -0.27 - far));
    g.strokeStyle = rgb(FOLK, 0.55 * light);
    draft(
      g,
      [
        [ax, ay],
        [bx, by],
      ],
      line * 0.45,
    );
  });
  solid(
    g,
    room,
    [
      bone([3.55, -0.12], 0.26, [2.95, -0.42], 0.21),
      bone([2.95, -0.42], 0.21, [2.28, -0.42], 0.165),
    ],
    { ...skin, grow: size * 0.12 },
  );
}

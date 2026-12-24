/** What a sunny day needs, drawn in light: a parasol, a deck chair, a kite. Meters are their own. */
import { pen, through } from './hen.ts';
import { clamp } from './look.ts';
import { blend, ink, mix, shape } from './stand.ts';
import type { G, RGB, Spot, V2 } from './stand.ts';

export const CORAL: RGB = [255, 104, 74];
export const CREAM: RGB = [255, 232, 196];
export const GOLD: RGB = [255, 196, 84];
export const ROSE: RGB = [255, 134, 150];
const DARK: RGB = [20, 10, 8];

/** A parasol two and a half meters high. `open` is 0 folded, 1 open. */
export function parasol(
  g: G,
  spot: Spot,
  color: RGB,
  { open = 1, lean = 0.12, spin = 0.2, light = 1 } = {},
): void {
  if (light <= 0) return;
  const { unit } = spot;
  const w = Math.max(2, unit * 0.045);
  const [lc, ls] = [Math.cos(lean), Math.sin(lean)];
  const at = (r: number, a: number, z: number): V2 =>
    spot.at(r * Math.cos(a) * lc + z * ls, r * Math.sin(a), z * lc - r * Math.cos(a) * ls);
  const top = 2.5;
  const wide = 1.55;
  /** A rib: from the crown down and out, `k` along it. */
  const rib = (k: number, a: number): V2 => {
    const bent = k * mix(0.06, 1.18, open);
    const r = mix(0.1 * k, (wide * Math.sin(bent)) / Math.sin(1.18), open);
    const z = mix(top - 1.5 * k, top - 0.74 * ((1 - Math.cos(bent)) / (1 - Math.cos(1.18))), open);
    return at(r, a, z);
  };
  g.save();
  g.globalAlpha *= light;
  g.lineJoin = 'round';
  g.fillStyle = ink(CREAM);
  pen(g, [at(0, 0, 0), at(0, 0, top + 0.16)], w * 0.95, { ends: 0, even: true });
  const many = 8;
  const gores = Array.from({ length: many }, (_, i) => {
    const [a, b] = [(i / many) * Math.PI * 2 + spin, ((i + 1) / many) * Math.PI * 2 + spin];
    const mid = (a + b) / 2;
    return { a, b, mid, y: rib(1, mid)[1], i };
  }).sort((p, q) => p.y - q.y);
  const crown = rib(0, 0);
  for (const { a, b, mid, i } of gores) {
    const left = Array.from({ length: 7 }, (_, k) => rib(k / 6, a));
    const right = Array.from({ length: 7 }, (_, k) => rib(k / 6, b));
    // Its edge hangs a little between two ribs.
    const [ex, ey] = rib(1, mid);
    const low: V2 = [ex, ey + unit * 0.1 * open];
    const edge = through([left[6] ?? crown, low, right[6] ?? crown], false, 5);
    const cloth = [...left, ...edge, ...[...right].reverse()];
    const base = i % 2 === 0 ? color : blend([255, 226, 176], color, 0.1);
    const from = crown;
    const glow = g.createLinearGradient(from[0], from[1], ex, ey);
    glow.addColorStop(0, ink(blend(DARK, base, 0.98)));
    glow.addColorStop(1, ink(blend(DARK, base, 0.5)));
    shape(g, cloth);
    g.fillStyle = ink(DARK);
    g.fill();
    g.fillStyle = glow;
    g.fill();
    g.fillStyle = ink(blend(base, [255, 240, 214], 0.45));
    pen(g, left, w * 0.62, { ends: 0.1, even: true });
    pen(g, right, w * 0.62, { ends: 0.1, even: true });
    pen(g, edge, w * 0.9, { ends: 0, even: true });
  }
  g.fillStyle = ink([255, 246, 226]);
  const [kx, ky] = at(0, 0, top + 0.1);
  g.beginPath();
  g.arc(kx, ky, w * 0.95, 0, 7);
  g.fill();
  g.restore();
}

/** Where someone in the chair has their hips, and how far they lean back. */
export const SEAT = { front: 0.02, up: 0.34, lie: 0.62 };

/** A deck chair, about a meter high: two crossed frames and a striped cloth hung between them. */
export function deckChair(g: G, spot: Spot, color: RGB, light = 1): void {
  if (light <= 0) return;
  const { at, unit } = spot;
  const w = Math.max(2, unit * 0.05);
  const half = 0.34;
  g.save();
  g.globalAlpha *= light;
  g.lineJoin = 'round';
  const wood = ink([255, 206, 138]);
  const frame = (side: number): void => {
    g.fillStyle = wood;
    pen(g, [at(side * half, -0.72, 1.12), at(side * half, 0.62, 0)], w, { ends: 0, even: true });
    pen(g, [at(side * half, 0.66, 0.5), at(side * half, -0.52, 0)], w, { ends: 0, even: true });
  };
  const far = at(-half, 0, 0)[1] < at(half, 0, 0)[1] ? -1 : 1;
  frame(far);
  g.fillStyle = wood;
  pen(g, [at(-half, -0.52, 0), at(half, -0.52, 0)], w * 0.8, { ends: 0, even: true });
  // The cloth: from the head rail, sagging, to the front rail.
  const hang = (k: number): readonly [number, number] => {
    const [ay, az, by, bz, cy, cz] = [-0.72, 1.12, -0.12, 0.05, 0.66, 0.5];
    const v = 1 - k;
    return [v * v * ay + 2 * v * k * by + k * k * cy, v * v * az + 2 * v * k * bz + k * k * cz];
  };
  const line = (x: number): V2[] =>
    Array.from({ length: 13 }, (_, i) => {
      const [y, z] = hang(i / 12);
      return at(x, y, z);
    });
  const stripes = 5;
  for (let i = 0; i < stripes; i++) {
    const [a, b] = [i, i + 1].map((k) => mix(-half, half, k / stripes) * 0.94) as [number, number];
    const cloth = [...line(a), ...line(b).reverse()];
    shape(g, cloth);
    g.fillStyle = ink(DARK);
    g.fill();
    g.fillStyle = ink(blend(DARK, i % 2 === 0 ? color : CREAM, i % 2 === 0 ? 0.7 : 0.5));
    g.fill();
  }
  g.fillStyle = ink(blend(color, [255, 240, 214], 0.5));
  for (const x of [-half * 0.94, half * 0.94]) pen(g, line(x), w * 0.6, { ends: 0, even: true });
  g.fillStyle = wood;
  for (const [y, z] of [
    [-0.72, 1.12],
    [0.66, 0.5],
    [0.62, 0],
  ] as const)
    pen(g, [at(-half * 1.12, y, z), at(half * 1.12, y, z)], w * 0.95, { ends: 0, even: true });
  frame(-far);
  g.restore();
}

/** A kite at a place of the picture, its string to `hand`, its tail in the wind. */
export function kite(
  g: G,
  [x, y]: V2,
  size: number,
  hand: V2,
  t: number,
  { light = 1, lean = 0, out = 1 } = {},
): void {
  if (light <= 0) return;
  g.save();
  g.globalAlpha *= light;
  const w = Math.max(2, size * 0.05);
  // The string sags a little.
  g.fillStyle = ink(CREAM, 0.75);
  const [hx, hy] = hand;
  pen(
    g,
    through(
      [
        [hx, hy],
        [mix(hx, x, 0.35), mix(hy, y, 0.35) + size * 0.5],
        [mix(hx, x, 0.72), mix(hy, y, 0.72) + size * 0.32],
        [x, y],
      ],
      false,
      8,
    ),
    Math.max(1.6, w * 0.5),
    { ends: 0, even: true, to: clamp(out) },
  );
  g.translate(x, y);
  g.rotate(lean + 0.1 * Math.sin(t * 2.3));
  // The tail: a wave that runs down it, with bows on it.
  const tail = Array.from({ length: 22 }, (_, i): V2 => {
    const k = i / 21;
    return [
      Math.sin(k * 7 - t * 5) * size * 0.2 * k - k * size * 0.7,
      size * (1.08 + k * 2.1 * clamp(out)),
    ];
  });
  g.fillStyle = ink(GOLD);
  pen(g, tail, w * 0.8, { ends: 0.2 });
  for (const i of [6, 11, 16, 21]) {
    const [bx, by] = tail[i] ?? [0, 0];
    const [nx, ny] = tail[i - 1] ?? [0, 0];
    const a = Math.atan2(by - ny, bx - nx);
    g.save();
    g.translate(bx, by);
    g.rotate(a + Math.PI / 2);
    g.fillStyle = ink(i % 2 === 0 ? CORAL : CREAM);
    for (const s of [-1, 1]) {
      shape(g, [
        [0, 0],
        [s * size * 0.2, -size * 0.1],
        [s * size * 0.2, size * 0.1],
      ]);
      g.fill();
    }
    g.restore();
  }
  const [up, right, down, left] = [
    [0, -size],
    [size * 0.72, -size * 0.18],
    [0, size * 1.08],
    [-size * 0.72, -size * 0.18],
  ] as const;
  const mid: V2 = [0, -size * 0.18];
  for (const [a, b, color] of [
    [up, right, CREAM],
    [right, down, CORAL],
    [down, left, GOLD],
    [left, up, ROSE],
  ] as const) {
    shape(g, [a, b, mid]);
    g.fillStyle = ink(blend(DARK, color, 0.62));
    g.fill();
  }
  g.fillStyle = ink([255, 244, 222]);
  pen(g, [up, down], w * 0.6, { ends: 0, even: true });
  pen(g, [left, right], w * 0.6, { ends: 0, even: true });
  g.strokeStyle = ink([255, 244, 222]);
  g.lineJoin = 'round';
  g.lineWidth = w;
  shape(g, [up, right, down, left]);
  g.stroke();
  g.restore();
}

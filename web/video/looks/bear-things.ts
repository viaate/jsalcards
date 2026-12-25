/**
 * The things of the bear day: the round school clock that stands on the lawn, a chair that is far too
 * small, the board of the detention room, the desk of the office with a phone and its cord, and the tag
 * of a closed school. All of them are drawn from what they are given alone, never from a clock of their own.
 */
import { mix, rgb } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { LAMP, PLAIN, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp } from './look.ts';

const TYPE = "'Geist Variable'";
const WOOD: Ink = [255, 196, 132];

/**
 * A round clock on a post, `r` pixels large, `post` of them long; it stands at the place given. `minutes`
 * are those since twelve; `tips` is how far it has fallen over (radians), `flat` how far it lies on its back.
 */
export function drawLawnClock(
  g: Pen,
  [x, y]: V2,
  r: number,
  { minutes, post, tips = 0, flat = 0 }: { minutes: number; post: number; tips?: number; flat?: number }, // prettier-ignore
): void {
  g.save();
  g.translate(x, y);
  g.scale(1, mix(1, 0.62, flat));
  g.rotate(tips);
  // Its post and its foot, its body behind, its face.
  for (const [fat, color] of [
    [0.2, rgb(WOOD)],
    [0.13, 'rgb(112 62 32)'],
  ] as const) {
    g.strokeStyle = color;
    draft(g, [[0, 0], [0, -post * r]], r * fat); // prettier-ignore
    draft(g, [[-r * 0.42, 0], [r * 0.42, 0]], r * fat); // prettier-ignore
  }
  g.translate(0, -(post + 1) * r);
  const disc = (dx: number, dy: number, k: number): void => {
    g.beginPath();
    g.arc(dx, dy, r * k, 0, 7);
  };
  disc(r * 0.09, r * 0.03, 1.02);
  g.fillStyle = 'rgb(58 34 20)';
  g.fill();
  g.strokeStyle = rgb(WOOD, 0.7);
  g.lineWidth = r * 0.03;
  g.stroke();
  disc(0, 0, 1);
  g.fillStyle = 'rgb(255 244 222)';
  g.fill();
  g.strokeStyle = 'rgb(186 92 44)';
  g.lineWidth = r * 0.13;
  g.stroke();
  disc(0, 0, 1.065);
  g.strokeStyle = 'rgb(255 214 160)';
  g.lineWidth = r * 0.03;
  g.stroke();
  g.fillStyle = 'rgb(62 34 22)';
  g.font = `800 ${(r * 0.3).toFixed(1)}px ${TYPE}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const [s, c] = [Math.sin(a), -Math.cos(a)];
    if (i % 3 === 0) g.fillText(String(i === 0 ? 12 : i), s * r * 0.68, c * r * 0.68 + r * 0.02);
    else {
      g.strokeStyle = 'rgb(62 34 22 / 0.75)';
      draft(g, [[s * r * 0.7, c * r * 0.7], [s * r * 0.82, c * r * 0.82]], r * 0.045); // prettier-ignore
    }
  }
  for (const [turns, long, fat, color] of [
    [minutes / 720, 0.44, 0.1, 'rgb(40 22 16)'],
    [minutes / 60, 0.7, 0.07, 'rgb(40 22 16)'],
  ] as const) {
    const a = turns * Math.PI * 2;
    g.strokeStyle = color;
    draft(
      g,
      [
        [-Math.sin(a) * r * 0.1, Math.cos(a) * r * 0.1],
        [Math.sin(a) * r * long, -Math.cos(a) * r * long],
      ],
      r * fat,
    );
  }
  disc(0, 0, 0.08);
  g.fillStyle = 'rgb(206 82 48)';
  g.fill();
  g.restore();
}

/** What time it says, on a small plate as the town's sign has one: `down` is how far it is out. */
export function drawPlate(g: Pen, [x, y]: V2, text: string, down: number, size = 74): void {
  if (down <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(1, down);
  g.font = `800 ${String(size)}px ${TYPE}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const wide = g.measureText(text).width + size * 0.9;
  g.beginPath();
  g.roundRect(-wide / 2, 0, wide, size * 1.5, size * 0.28);
  g.fillStyle = '#ffd88f';
  g.fill();
  g.strokeStyle = 'rgb(255 240 214)';
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = '#17110c';
  g.fillText(text, 0, size * 1.1);
  g.restore();
}

/** The site's own tag, over a school that closed. `much` is how far it has come up. */
export function drawClosed(g: Pen, [x, y]: V2, much: number): void {
  if (much <= 0) return;
  const [wide, high] = [330, 108];
  g.save();
  g.translate(x, y);
  g.scale(mix(0.8, 1, much), mix(0.8, 1, much));
  g.globalAlpha *= clamp(much);
  g.beginPath();
  g.roundRect(-wide / 2, -high, wide, high, 30);
  g.fillStyle = '#0a0a0a';
  g.fill();
  g.strokeStyle = '#4a4a4a';
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.arc(-wide / 2 + 56, -high / 2, 16, 0, 7);
  g.fillStyle = '#7fd4ff';
  g.fill();
  g.fillStyle = '#f5f5f5';
  g.font = `700 60px ${TYPE}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('Closed', -wide / 2 + 92, -high / 2 + 3);
  g.restore();
}

/** How high the seat of the small chair is, in meters, once `gives` of it has given way. */
export const seatOf = (gives: number): number => mix(0.5, 0.1, gives);

/**
 * A wooden school chair for somebody far smaller. `gives` from 0 to 1 is how far it has given way: its
 * legs go out to the sides, its seat comes down, and its back tips over. `last` is its last leg, which
 * stays up a while and then falls over too.
 */
export function drawSmallChair(
  g: Pen,
  { p, wide }: Stage,
  [x, y]: V2,
  gives: number,
  last = 0,
  part: 'behind' | 'under' | 'all' = 'all',
): void {
  const up = seatOf(gives);
  const [w, d] = [0.44, 0.24];
  const fat = wide * 0.032;
  const skew = 0.05 * Math.sin(gives * 9) * (1 - gives);
  const line = (points: readonly V2[], width = fat): void => {
    g.strokeStyle = 'rgb(112 62 32)';
    draft(g, points, width * 1.55);
    g.strokeStyle = rgb(WOOD);
    draft(g, points, width * 0.72);
  };
  const lean = 0.95 * gives;
  const post = (s: number, h: number): V2 =>
    p(x + s * w + skew - 0.24 * gives * h, y - d - Math.sin(lean) * h, up + Math.cos(lean) * h);
  if (part !== 'under') {
    for (const s of [-1, 1]) line([post(s, 0), post(s, 0.8)]);
    for (const h of [0.3, 0.52, 0.74]) {
      shape(g, [post(-1, h - 0.05), post(1, h - 0.05), post(1, h + 0.05), post(-1, h + 0.05)], 'rgb(112 62 32)'); // prettier-ignore
      g.strokeStyle = rgb(WOOD);
      draft(g, [post(-1, h - 0.05), post(1, h - 0.05), post(1, h + 0.05), post(-1, h + 0.05)], fat * 0.5, { closed: true }); // prettier-ignore
    }
  }
  if (part === 'behind') return;
  for (const [s, k] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    // Three go out flat under it; the last one stands beside it for a while.
    if (s === 1 && k === 1 && gives > 0) {
      const out = 0.24 * gives;
      const tip = (Math.PI / 2) * (0.12 * gives + 0.88 * last);
      const [fx, fy] = [x + w + out, y + d + 0.05 * gives];
      const long = 0.46;
      line([p(fx, fy, 0.012), p(fx + Math.sin(tip) * long, fy + 0.03 * last, 0.012 + Math.cos(tip) * long)]); // prettier-ignore
      continue;
    }
    const spread = 0.3 * gives;
    // It bends before it breaks.
    const bows = 0.13 * Math.sin(Math.PI * Math.min(1, gives * 1.25));
    line([
      p(x + s * w * 0.9 + skew, y + k * d, up),
      p(x + s * (w * 0.95 + spread / 2 + bows), y + k * (d + 0.2 * spread), up / 2),
      p(x + s * (w + spread), y + k * (d + 0.4 * spread), 0.01),
    ]);
  }
  const top = [
    p(x - w + skew, y - d, up + 0.015 * gives),
    p(x + w + skew, y - d, up - 0.03 * gives),
    p(x + w + skew, y + d, up - 0.03 * gives),
    p(x - w + skew, y + d, up + 0.015 * gives),
  ];
  const [a = [0, 0], b = [0, 0], c = [0, 0], e = [0, 0]] = top;
  const thick = 0.035 * wide;
  shape(g, [e, c, [c[0], c[1] + thick], [e[0], e[1] + thick]], 'rgb(96 52 28)');
  shape(g, [a, b, c, e], 'rgb(150 88 46)');
  g.strokeStyle = rgb(WOOD);
  draft(g, [a, b, c, e], fat * 0.5, { closed: true });
  draft(g, [e, [e[0], e[1] + thick], [c[0], c[1] + thick], c], fat * 0.5);
}

/** The board of the room, with one word on it in chalk. */
export function drawWordBoard(
  g: Pen,
  { p, wide }: Stage,
  { x, y, up, long, high, word }: { x: number; y: number; up: number; long: number; high: number; word: string }, // prettier-ignore
): void {
  const corners = (grow: number): V2[] => [
    p(x - long / 2 - grow, y, up - grow),
    p(x + long / 2 + grow, y, up - grow),
    p(x + long / 2 + grow, y, up + high + grow),
    p(x - long / 2 - grow, y, up + high + grow),
  ];
  shape(g, corners(0.035), 'rgb(128 76 42)');
  g.strokeStyle = rgb(WOOD);
  draft(g, corners(0.035), Math.max(2, wide * 0.01), { closed: true });
  shape(g, corners(0), 'rgb(25 33 27)');
  g.strokeStyle = rgb(WOOD, 0.55);
  draft(g, corners(0), Math.max(1.6, wide * 0.006), { closed: true });
  const [o, r, u] = [p(x, y, up + high / 2), p(x + 0.1, y, up + high / 2), p(x, y, up + high / 2 + 0.1)]; // prettier-ignore
  g.save();
  g.transform((r[0] - o[0]) / 100, (r[1] - o[1]) / 100, (o[0] - u[0]) / 100, (o[1] - u[1]) / 100, ...o); // prettier-ignore
  g.font = `800 200px ${TYPE}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const k = (long * 1000 * 0.86) / g.measureText(word).width;
  g.scale(k, k);
  g.fillStyle = rgb([250, 246, 232], 0.96);
  g.fillText(word, 0, 10);
  g.restore();
  // The ledge with its chalk.
  g.strokeStyle = rgb(WOOD);
  draft(g, [p(x - long / 2, y + 0.04, up - 0.05), p(x + long / 2, y + 0.04, up - 0.05)], wide * 0.022); // prettier-ignore
  g.strokeStyle = rgb(PLAIN);
  draft(g, [p(x + long * 0.24, y + 0.05, up - 0.025), p(x + long * 0.33, y + 0.05, up - 0.025)], wide * 0.02); // prettier-ignore
}

/** The front of a desk, seen by who comes in: a panel between two rows of drawers, and the floor under it. */
export function drawDeskFront(
  g: Pen,
  { p, wide }: Stage,
  { from, to, y, up }: { from: number; to: number; y: number; up: number },
): void {
  const box = (x0: number, x1: number, h0: number, h1: number): V2[] => [
    p(x0, y, h1),
    p(x1, y, h1),
    p(x1, y, h0),
    p(x0, y, h0),
  ];
  const fat = Math.max(2, wide * 0.009);
  const body = box(from, to, 0.04, up);
  const lit = g.createLinearGradient(...p(0, y, up), ...p(0, y, 0));
  lit.addColorStop(0, 'rgb(66 40 25)');
  lit.addColorStop(1, 'rgb(24 15 11)');
  shape(g, body, lit);
  g.strokeStyle = rgb(WOOD, 0.8);
  draft(g, body, fat, { closed: true });
  const middle = box(-0.42, 0.34, 0.12, up - 0.07);
  shape(g, middle, 'rgb(20 13 10)');
  g.strokeStyle = rgb(WOOD, 0.45);
  draft(g, middle, fat * 0.8, { closed: true });
  // The drawers, each with a handle that catches the light.
  for (const [x0, x1] of [
    [-1.06, -0.5],
    [0.42, 0.98],
  ] as const) {
    for (const [h0, h1] of [
      [0.1, 0.33],
      [0.37, up - 0.06],
    ] as const) {
      const face = box(x0, x1, h0, h1);
      shape(g, face, 'rgb(58 34 21)');
      g.strokeStyle = rgb(WOOD, 0.75);
      draft(g, face, fat * 0.8, { closed: true });
      const [m, h] = [(x0 + x1) / 2, (h0 + h1) / 2 + 0.01];
      g.strokeStyle = 'rgb(255 232 188)';
      draft(g, [p(m - 0.085, y, h + 0.018), p(m - 0.07, y, h - 0.01), p(m + 0.07, y, h - 0.01), p(m + 0.085, y, h + 0.018)], fat * 1.5); // prettier-ignore
    }
  }
}

/** The small plate on a desk that says whose it is: it stands upright, and its letters are carved in light. */
export function drawNamePlate(
  g: Pen,
  { p, wide }: Stage,
  [x, y, up]: readonly [number, number, number],
  word: string,
): void {
  const [w, h] = [0.2, 0.1];
  const plate = [p(x - w, y, up + h), p(x + w, y, up + h), p(x + w + 0.02, y + 0.04, up), p(x - w - 0.02, y + 0.04, up)]; // prettier-ignore
  shape(g, plate, 'rgb(60 34 20)');
  g.strokeStyle = rgb(WOOD);
  draft(g, plate, Math.max(2, wide * 0.009), { closed: true });
  const [cx, cy] = p(x, y + 0.02, up + h * 0.5);
  g.fillStyle = rgb([255, 240, 206]);
  g.font = `800 ${(wide * 0.078).toFixed(1)}px ${TYPE}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(word, cx, cy + wide * 0.004);
}

/** Where a bear went over the floor: a pad and its toes, one print after the other, on their way out. */
export function drawPrints(g: Pen, { p }: Stage, [x, y]: V2, count: number): void {
  for (let i = 0; i < count; i++) {
    const [cx, cy] = [x + i * 0.25, y + i * 0.03 + (i % 2 === 0 ? 0.075 : -0.075)];
    const pad = (dx: number, dy: number, rx: number, ry: number): void => {
      shape(
        g,
        Array.from({ length: 14 }, (_, k): V2 => {
          const w = (k / 14) * Math.PI * 2;
          return p(cx + dx + Math.cos(w) * rx, cy + dy + Math.sin(w) * ry, 0.002);
        }),
        rgb([214, 150, 96], 0.85),
      );
    };
    pad(0, 0, 0.065, 0.09);
    for (const k of [-1.5, -0.5, 0.5, 1.5]) pad(0.105 - 0.01 * k * k, k * 0.055, 0.026, 0.024);
  }
}

/** A round clock of which only the hand of the seconds is to be seen: it ticks, and tells no time. */
export function drawTicker(
  g: Pen,
  { p, wide }: Stage,
  at: readonly [number, number, number],
  seconds: number,
): void {
  // prettier-ignore
  const [x, y] = p(...at);
  const r = 0.165 * wide;
  gleam(g, [x, y], r * 2.2, LAMP, 0.16);
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = 'rgb(26 21 17)';
  g.fill();
  g.strokeStyle = rgb(LAMP);
  g.lineWidth = r * 0.12;
  g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.strokeStyle = rgb(LAMP, i % 3 === 0 ? 0.95 : 0.5);
    draft(g, [0.72, 0.86].map((k): V2 => [x + Math.sin(a) * r * k, y - Math.cos(a) * r * k]), r * 0.06); // prettier-ignore
  }
  // From one stroke to the next at once, and it shakes a little there.
  const f = seconds % 1;
  const a = ((Math.floor(seconds) + Math.min(1, f / 0.09) + 0.12 * Math.sin(f * 40) * Math.exp(-f * 12)) / 12) * Math.PI * 2; // prettier-ignore
  g.strokeStyle = 'rgb(255 150 96)';
  draft(g, [[x - Math.sin(a) * r * 0.2, y + Math.cos(a) * r * 0.2], [x + Math.sin(a) * r * 0.66, y - Math.cos(a) * r * 0.66]], r * 0.09); // prettier-ignore
  g.beginPath();
  g.arc(x, y, r * 0.09, 0, 7);
  g.fillStyle = rgb(LAMP);
  g.fill();
}

/** A lamp on its cord, `swings` radians out of plumb: its shade, its bulb and its cone of light. */
export function drawHangingLamp(g: Pen, [x, y]: V2, long: number, r: number, swings: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(swings);
  const cone = g.createLinearGradient(0, long, 0, long + r * 9);
  cone.addColorStop(0, rgb([255, 220, 160], 0.26));
  cone.addColorStop(1, rgb([255, 220, 160], 0));
  shape(g, [[-r * 0.9, long + r * 0.5], [r * 0.9, long + r * 0.5], [r * 4.4, long + r * 9], [-r * 4.4, long + r * 9]], cone); // prettier-ignore
  g.strokeStyle = rgb(PLAIN, 0.5);
  draft(g, [[0, 0], [0, long - r * 0.6]], Math.max(2, r * 0.07)); // prettier-ignore
  gleam(g, [0, long + r * 0.45], r * 2.6, LAMP, 0.55);
  g.beginPath();
  g.arc(0, long + r * 0.42, r * 0.36, 0, 7);
  g.fillStyle = 'rgb(255 248 226)';
  g.fill();
  const hood: V2[] = [[-r * 0.24, long - r * 0.6], [r * 0.24, long - r * 0.6], [r, long + r * 0.4], [-r, long + r * 0.4]]; // prettier-ignore
  shape(g, hood, 'rgb(104 54 30)');
  g.strokeStyle = rgb(WOOD);
  draft(g, hood, Math.max(2, r * 0.09), { closed: true });
  g.restore();
}

/** The part of a phone one holds, from its ear end to its mouth end. */
export function drawHandset(g: Pen, [ax, ay]: V2, [bx, by]: V2, r: number): void {
  const [dx, dy] = [bx - ax, by - ay];
  const long = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / long, dx / long];
  const bow: V2 = [(ax + bx) / 2 + nx * r * 0.9, (ay + by) / 2 + ny * r * 0.9];
  for (const [fat, color] of [
    [1.5, 'rgb(255 200 150)'],
    [1.12, 'rgb(150 58 36)'],
  ] as const) {
    g.strokeStyle = color;
    g.lineCap = 'round';
    g.lineWidth = r * fat;
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo(...bow, bx, by);
    g.stroke();
    g.lineWidth = r * (fat + 0.5);
    for (const [x, y] of [
      [ax, ay],
      [bx, by],
    ] as const) {
      // prettier-ignore
      g.beginPath();
      g.moveTo(x - nx * r * 0.32, y - ny * r * 0.32);
      g.lineTo(x + nx * r * 0.1, y + ny * r * 0.1);
      g.stroke();
    }
  }
}

/** Its cord, in curls from `a` to `b`, hanging down between. */
export function drawCord(g: Pen, a: V2, b: V2, hangs: number, curl: number): void {
  const at = (u: number): V2 => {
    const w = u * Math.PI * 2 * 15;
    return [
      mix(a[0], b[0], u) + Math.cos(w) * curl,
      mix(a[1], b[1], u) + hangs * 4 * u * (1 - u) + Math.sin(w) * curl,
    ];
  };
  g.strokeStyle = 'rgb(255 170 124)';
  g.lineWidth = curl * 0.42;
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i <= 260; i++) g.lineTo(...at(i / 260));
  g.stroke();
}

/** Grass on the ground of a stage, between two sides and two depths, moved a little by the wind. */
export function drawGrass(
  g: Pen,
  { p, wide }: Stage,
  t: number,
  { from, to, near, far, count, long = 0.09 }: { from: number; to: number; near: number; far: number; count: number; long?: number }, // prettier-ignore
): void {
  for (let i = 0; i < count; i++) {
    const [u, v] = [(i * 0.7548777) % 1, (i * 0.5698403) % 1];
    const [x, y] = [mix(from, to, u), mix(far, near, v)];
    const sway = 0.02 * Math.sin(t * 2.2 + x * 1.7 + i);
    const h = long * (0.7 + 0.6 * ((i * 0.618034) % 1));
    const edge = clamp(6 * Math.min(u, 1 - u)) * clamp(5 * Math.min(v, 1.2 - v));
    g.strokeStyle = rgb([176, 190, 96], 0.75 * edge);
    for (const k of [-1, 0, 1])
      draft(g, [p(x + k * 0.012, y), p(x + k * 0.045 + sway, y, h * (k === 0 ? 1.15 : 0.85))], Math.max(1.4, wide * 0.009)); // prettier-ignore
  }
}

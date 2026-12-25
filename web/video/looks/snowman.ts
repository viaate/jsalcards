/**
 * A snowman, and what goes with one: its carrot, its hat, a paper tag, what is left of it on a tray,
 * and the flag for that. It is built out of three balls, one after the other, and it can melt the
 * same way back. All of it is white in lamplight: blue is only for a school that closed.
 *
 * It is measured in its own heights: a `Put` says where its right, our side and its up are.
 */
import { mix, rgb, soft } from './blob.ts';
import type { Ink, Pen, V2, V3 } from './blob.ts';
import { chance, draft, gleam, shape } from './light.ts';
import type { Stage } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Put } from './sweets.ts';

const deg = Math.PI / 180;

const SNOW: Ink = [255, 251, 242];
const COAL: Ink = [38, 30, 34];
const TWIG: Ink = [132, 80, 44];
const FELT: Ink = [58, 42, 48];
export const WOOL: Ink = [232, 84, 58];
const CARROT: Ink = [255, 138, 36];

/** How long its arms are. */
const ARM = 0.3;

/** Its three balls from the ground up: how high their middles are, and how large they are. */
const BALLS = [
  { up: 0.265, r: 0.285 },
  { up: 0.63, r: 0.208 },
  { up: 0.905, r: 0.158 },
] as const;

/**
 * A small level place of its own in the picture: its zero at `at`, `m` pixels a meter, seen `pitch`
 * degrees from above. What stands on it is as large at its top as at its foot.
 */
export function nook([ox, oy]: V2, m: number, pitch = 76): Stage {
  const [lean, high] = [Math.cos(pitch * deg), Math.sin(pitch * deg)];
  const cast = (x: number, y: number, h: number): V3 => [
    ox + x,
    oy + y * lean - h * high,
    6000 - y * high - h * lean,
  ];
  return {
    room: { cast, eye: [0, 6000 * high, 6000 * lean] },
    p: (r, d, u = 0) => {
      const [x, y] = cast(r * m, d * m, u * m);
      return [x, y];
    },
    deep: (r, d, u = 0) => cast(r * m, d * m, u * m)[2],
    at: (r, d) => ({ x: r * m, y: d * m }),
    spot: (r, d, u = 0) => [r * m, d * m, u * m],
    turn: (way) => way,
    scale: m,
    wide: m,
  };
}

/** One lump of coal, a little crooked, with a light on it. */
export function drawCoal(g: Pen, [x, y]: V2, r: number, seed = 0, light = 1): void {
  if (r < 0.6 || light <= 0) return;
  const line = Array.from({ length: 9 }, (_, i): V2 => {
    const a = (i / 9) * Math.PI * 2 + seed;
    const k = r * (0.88 + 0.24 * chance(i, 11 + seed));
    return [x + Math.cos(a) * k, y + Math.sin(a) * k];
  });
  shape(g, line, rgb(COAL, light));
  g.strokeStyle = rgb([122, 96, 92], 0.9 * light);
  draft(g, line, Math.max(1.2, r * 0.16), { closed: true });
  g.beginPath();
  g.ellipse(x - r * 0.3, y - r * 0.36, r * 0.3, r * 0.17, -0.5, 0, 7);
  g.fillStyle = rgb([255, 244, 226], 0.85 * light);
  g.fill();
}

/** A carrot from its thick end `from` to its tip, `fat` pixels wide there; `green` still has its leaves. */
export function drawCarrot(
  g: Pen,
  from: V2,
  to: V2,
  fat: number,
  { green = false, light = 1 }: { green?: boolean; light?: number } = {},
): void {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dy);
  if (long < 2 || light <= 0) return;
  const at = (k: number, aside: number): V2 => [
    from[0] + dx * k - (dy / long) * aside,
    from[1] + dy * k + (dx / long) * aside,
  ];
  const half = (k: number): number => (fat / 2) * (1 - k) ** 0.62 * (0.86 + 0.14 * Math.sin(k * 9));
  if (green) {
    for (const [a, far] of [
      [-0.5, 0.34],
      [0.42, 0.36],
      [-0.06, 0.46],
    ] as const) {
      const tip = at(-far, a * fat * 1.7);
      g.strokeStyle = rgb([206, 240, 150], light);
      draft(g, soft([at(0.02, 0), at(-far * 0.5, a * fat * 0.6), tip], false, 5), fat * 0.27);
      g.strokeStyle = rgb([104, 158, 66], light);
      draft(g, soft([at(0.02, 0), at(-far * 0.5, a * fat * 0.6), tip], false, 5), fat * 0.16);
    }
  }
  const steps = 14;
  const side = (s: number): V2[] => Array.from({ length: steps + 1 }, (_, i) => at(i / steps, s * half(i / steps))); // prettier-ignore
  const round: V2[] = [at(-0.05, half(0) * 0.7), at(-0.07, 0), at(-0.05, -half(0) * 0.7)];
  const line = [...side(-1), ...side(1).reverse(), ...round];
  const [ax, ay] = at(0.4, -fat / 2);
  const [bx, by] = at(0.4, fat / 2);
  const lit = g.createLinearGradient(ax, ay, bx, by);
  const above = ay <= by;
  lit.addColorStop(above ? 0 : 1, rgb([255, 190, 92], light));
  lit.addColorStop(0.5, rgb(CARROT, light));
  lit.addColorStop(above ? 1 : 0, rgb([204, 78, 20], light));
  shape(g, line, lit);
  g.strokeStyle = rgb([176, 66, 18], 0.8 * light);
  for (const [k, s] of [
    [0.16, -0.5],
    [0.34, 0.45],
    [0.5, -0.4],
    [0.68, 0.35],
  ] as const)
    draft(g, [at(k, s * half(k) * 1.7), at(k + 0.015, s * half(k) * 0.5)], Math.max(1.4, fat * 0.06)); // prettier-ignore
  g.strokeStyle = rgb([255, 226, 172], light);
  draft(g, line, Math.max(2, fat * 0.075), { closed: true });
}

/** An old top hat: `at` is the middle of its brim, `r` half the brim's width, `tilt` how it leans. */
export function drawHat(g: Pen, [x, y]: V2, r: number, tilt = 0, light = 1): void {
  if (r < 2 || light <= 0) return;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  const line = Math.max(2.4, r * 0.055);
  const [w, h] = [r * 0.66, r * 1.02];
  g.fillStyle = rgb(FELT, light);
  g.strokeStyle = rgb([255, 226, 186], light);
  g.lineWidth = line;
  g.lineJoin = 'round';
  // The brim, then the crown on it, a little wider at its top.
  g.beginPath();
  g.ellipse(0, 0, r, r * 0.27, 0, 0, 7);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-w, 0);
  g.lineTo(-w * 1.1, -h);
  g.bezierCurveTo(-w * 0.8, -h - r * 0.16, w * 0.8, -h - r * 0.16, w * 1.1, -h);
  g.lineTo(w, 0);
  g.bezierCurveTo(w * 0.7, r * 0.17, -w * 0.7, r * 0.17, -w, 0);
  g.closePath();
  const lit = g.createLinearGradient(-w, 0, w, 0);
  lit.addColorStop(0, rgb([104, 78, 80], light));
  lit.addColorStop(0.45, rgb(FELT, light));
  lit.addColorStop(1, rgb([38, 28, 34], light));
  g.fillStyle = lit;
  g.fill();
  g.stroke();
  // Its band.
  g.beginPath();
  g.moveTo(-w * 1.0, -r * 0.02);
  g.bezierCurveTo(-w * 0.7, r * 0.15, w * 0.7, r * 0.15, w * 1.0, -r * 0.02);
  g.lineTo(w * 1.03, -r * 0.27);
  g.bezierCurveTo(w * 0.7, -r * 0.1, -w * 0.7, -r * 0.1, -w * 1.03, -r * 0.27);
  g.closePath();
  g.fillStyle = rgb(WOOL, light);
  g.fill();
  g.restore();
}

/** A stick of an arm from `a`, `way` radians up from level, out to `side`: where its hand is. */
function twig(g: Pen, a: V2, side: number, way: number, long: number, fat: number): V2 {
  const out = (k: number, off = 0): V2 => [
    a[0] + side * Math.cos(way + off) * long * k,
    a[1] - Math.sin(way + off) * long * k,
  ];
  const [elbow, hand] = [out(0.5, 0.12), out(1)];
  const tips: V2[] = [0.62, 0.02, -0.56].map((off): V2 => [
    hand[0] + side * Math.cos(way + off) * long * 0.24,
    hand[1] - Math.sin(way + off) * long * 0.24,
  ]);
  for (const [wide, color] of [
    [fat * 1.55, rgb([255, 214, 160])],
    [fat, rgb(TWIG)],
  ] as const) {
    g.strokeStyle = color;
    draft(g, [a, elbow, hand], wide);
    for (const tip of tips) draft(g, [hand, tip], wide * 0.66);
  }
  return hand;
}

export interface Snowman {
  /** The second it is, for what never stands still: the scarf in the wind. */
  readonly t: number;
  /** How many of its balls stand, 0 to 3. Between two numbers the top one grows, or melts away. */
  readonly balls?: number;
  /** How flat it has sunk, 0 to 1. */
  readonly melt?: number;
  /** Where it looks: 0 at us, 1 far to our right; and how far down. */
  readonly look?: number;
  readonly nod?: number;
  /** How many of its buttons are on, and how much of its face there is. */
  readonly buttons?: number;
  readonly face?: number;
  /** Radians up from level: its arm on our left, then on our right. None when left out. */
  readonly arms?: readonly [number, number];
  readonly hat?: boolean;
  readonly scarf?: boolean;
  /** A school backpack on its back. */
  readonly pack?: boolean;
  /** Carrots in its face: how far each is in, 0 not at all. */
  readonly carrots?: readonly number[];
  readonly seed?: number;
}

/** Where things are on it, in the picture. */
export interface Body {
  readonly hands: readonly [V2, V2];
  /** The middle of its face, and where a button goes that is not on yet. */
  readonly nose: V2;
  readonly button: V2;
  readonly crown: V2;
  /** Pixels for its whole height. */
  readonly unit: number;
}

/** Where a snowman's parts are, without drawing it. */
export function bodyOf(
  put: Put,
  one: Snowman,
): Body & {
  readonly balls: readonly { readonly at: V2; readonly rx: number; readonly ry: number }[];
  readonly face: { readonly at: V2; readonly r: number };
} {
  const { balls = 3, melt = 0, look = 0, nod = 0, arms = [0.5, 0.5] } = one;
  const [ox, oy] = put(0, 0, 0);
  const [rx, ry] = put(1, 0, 0);
  const unit = Math.hypot(rx - ox, ry - oy);
  // Each ball stands on what is under it, so the ones above come down as one gets smaller.
  let sunk = 0;
  const stack = BALLS.map(({ up, r }, i) => {
    const grown = clamp(balls - i);
    const high = (up - sunk - r * 0.92 * (1 - grown)) * (1 - 0.72 * melt);
    sunk += r * 1.62 * (1 - grown);
    const size = r * grown ** 0.7;
    return {
      at: put(0, 0, high),
      rx: size * unit * (1 + (i === 0 ? 1.15 : 0.4) * melt),
      ry: size * unit * (1 - 0.66 * melt),
      grown,
      high,
    };
  });
  const [low, belly, head] = stack as unknown as readonly [(typeof stack)[0], (typeof stack)[0], (typeof stack)[0]]; // prettier-ignore
  // The face slides down to the ball that is on top now.
  const there = smooth(head.grown / 0.75);
  const top = mix(mix(low.high, belly.high, smooth(belly.grown / 0.75)), head.high, there);
  const r = mix(mix(low.ry, belly.ry, smooth(belly.grown / 0.75)), head.ry, there);
  const face = { at: put(0, 0, top), r };
  const nose: V2 = [face.at[0] + r * Math.sin(look * 0.8) * 0.96, face.at[1] + r * (0.06 + 0.5 * nod)]; // prettier-ignore
  const crown: V2 = [face.at[0] + r * 0.06, face.at[1] - r * 0.8];
  const reach = ARM * unit;
  const shoulder = (side: number): V2 => [belly.at[0] + side * belly.rx * 0.86, belly.at[1] - belly.ry * 0.3]; // prettier-ignore
  const hand = (side: number, way: number): V2 => {
    const [x, y] = shoulder(side);
    return [x + side * Math.cos(way) * reach, y - Math.sin(way) * reach];
  };
  const button: V2 = [belly.at[0] + belly.rx * Math.sin(look * 0.42), belly.at[1] + belly.ry * 0.5];
  return {
    balls: stack,
    face,
    nose,
    crown,
    button,
    unit,
    hands: [hand(-1, arms[0]), hand(1, arms[1])],
  };
}

/** One ball of snow: round, lit from the upper left, with the marks of the hands that made it. */
export function drawBall(
  g: Pen,
  [x, y]: V2,
  rx: number,
  ry: number,
  { seed = 0, spin = 0, line = 1 }: { seed?: number; spin?: number; line?: number } = {},
): void {
  if (rx < 1 || ry < 1) return;
  const edge = Array.from({ length: 56 }, (_, i): V2 => {
    const a = (i / 56) * Math.PI * 2;
    const k = 1 + 0.011 * Math.sin(3 * a + seed - 3 * spin) + 0.008 * Math.sin(7 * a + seed * 2.3 - 7 * spin); // prettier-ignore
    return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k];
  });
  g.save();
  g.beginPath();
  for (const [ex, ey] of edge) g.lineTo(ex, ey);
  g.closePath();
  g.fillStyle = 'rgb(170 152 136)';
  g.fill();
  g.clip();
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const lit = g.createRadialGradient(-rx * 0.36, -rx * 0.42, rx * 0.06, -rx * 0.1, -rx * 0.12, rx * 1.12); // prettier-ignore
  lit.addColorStop(0, 'rgb(252 248 238)');
  lit.addColorStop(0.36, 'rgb(236 224 207)');
  lit.addColorStop(0.68, 'rgb(194 175 156)');
  lit.addColorStop(0.9, 'rgb(134 115 103)');
  lit.addColorStop(1, 'rgb(98 82 75)');
  g.fillStyle = lit;
  g.fillRect(-rx * 1.1, -rx * 1.1, rx * 2.2, rx * 2.2);
  // Where a hand has patted it: it turns with the ball.
  for (let i = 0; i < 11; i++) {
    const [a, far] = [
      chance(i, 91 + seed) * Math.PI * 2 + spin,
      0.25 + 0.62 * chance(i, 92 + seed),
    ];
    const [px, py] = [Math.cos(a) * far * rx, Math.sin(a) * far * rx];
    const long = rx * (0.09 + 0.1 * chance(i, 93 + seed));
    const bow = [-1, -0.33, 0.33, 1].map((k): V2 => {
      const b = a + Math.PI / 2;
      const bend = 0.28 * long * k * k;
      return [px + Math.cos(b) * k * long - Math.cos(a) * bend, py + Math.sin(b) * k * long - Math.sin(a) * bend]; // prettier-ignore
    });
    g.strokeStyle = i % 3 === 0 ? 'rgb(255 255 252 / 0.8)' : 'rgb(150 128 112 / 0.34)';
    draft(g, soft(bow, false, 4), Math.max(1.4, rx * 0.017));
  }
  g.restore();
  g.restore();
  g.strokeStyle = rgb(SNOW);
  draft(g, edge, Math.max(2, rx * 0.022) * line, { closed: true });
}

/** A school backpack seen from the side its owner's back is on: `[x, y]` its middle, `r` half its height. */
function drawPack(g: Pen, [x, y]: V2, r: number): void {
  const line = Math.max(2.4, r * 0.05);
  g.save();
  g.translate(x, y);
  g.rotate(-0.12);
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(255 238 178)';
  g.lineWidth = line;
  // Its handle.
  g.beginPath();
  g.ellipse(-r * 0.05, -r * 1.0, r * 0.2, r * 0.17, 0, Math.PI, 0);
  g.stroke();
  const lit = g.createLinearGradient(-r, 0, r * 0.6, 0);
  lit.addColorStop(0, 'rgb(196 110 22)');
  lit.addColorStop(0.35, 'rgb(255 190 54)');
  lit.addColorStop(1, 'rgb(214 134 30)');
  g.fillStyle = lit;
  g.beginPath();
  g.roundRect(-r * 0.82, -r, r * 1.5, r * 2, [r * 0.62, r * 0.5, r * 0.26, r * 0.34]);
  g.fill();
  g.stroke();
  // The pocket on it, its zip, and the thing that hangs from that.
  g.fillStyle = 'rgb(176 92 20)';
  g.beginPath();
  g.roundRect(-r * 0.95, -r * 0.02, r * 0.86, r * 0.84, r * 0.22);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgb(255 238 178)';
  draft(g, [[-r * 0.86, r * 0.2], [-r * 0.2, r * 0.2]], line * 0.8); // prettier-ignore
  draft(g, soft([[-r * 0.66, -r * 0.56], [-r * 0.1, -r * 0.7], [r * 0.4, -r * 0.6]], false, 5), line * 0.8); // prettier-ignore
  g.strokeStyle = rgb(WOOL);
  draft(g, [[-r * 0.24, r * 0.2], [-r * 0.24, r * 0.4]], line * 1.6); // prettier-ignore
  g.restore();
}

/** Hands as light as the people they belong to, by their `kind`. */
const HANDS = ['rgb(222 170 126)', 'rgb(156 94 60)', 'rgb(204 142 96)', 'rgb(110 68 48)'] as const;
/** The hand of a block person round the edge of what it holds, `size` pixels wide. */
export function drawFist(g: Pen, [x, y]: V2, size: number, kind: 0 | 1 | 2 | 3): void {
  if (size < 2) return;
  g.beginPath();
  g.roundRect(x - size / 2, y - size / 2, size, size * 1.1, size * 0.2);
  g.fillStyle = HANDS[kind];
  g.fill();
  g.strokeStyle = 'rgb(255 214 176)';
  g.lineWidth = Math.max(2.5, size * 0.08);
  g.stroke();
}

/** Draws a snowman and says where its hands, its nose and its hat are. */
export function drawSnowman(g: Pen, put: Put, one: Snowman): Body {
  const {
    t,
    melt = 0,
    look = 0,
    nod = 0,
    buttons = 3,
    face = 1,
    arms,
    hat = true,
    scarf = true,
    pack = false,
    carrots = [],
    seed = 0,
  } = one;
  const body = bodyOf(put, one);
  const { unit } = body;
  const [low, belly, head] = body.balls;
  if (low === undefined || belly === undefined || head === undefined) return body;
  const whole = clamp((belly.rx / unit) * 7 - 0.3);
  if (pack && whole > 0) {
    drawPack(g, [belly.at[0] - belly.rx * 0.92, belly.at[1] + belly.ry * 0.02], belly.ry * 0.96);
  }
  if (arms !== undefined && whole > 0.6) {
    // The far one goes behind it.
    const fat = 0.022 * unit;
    for (const [side, way] of [
      [-1, arms[0]],
      [1, arms[1]],
    ] as const)
      twig(g, [belly.at[0] + side * belly.rx * 0.86, belly.at[1] - belly.ry * 0.3], side, way, ARM * unit, fat); // prettier-ignore
  }
  [low, belly, head].forEach(({ at: [x, y], rx, ry }, i) => {
    drawBall(g, [x, y], rx, ry, { seed: seed + i * 3 });
    const above = [low, belly, head][i + 1];
    if (above === undefined || above.rx < 2) return;
    // The one that stands on it throws its shadow there.
    g.save();
    g.beginPath();
    g.ellipse(x, y, rx * 0.985, ry * 0.985, 0, 0, 7);
    g.clip();
    g.translate(above.at[0] + above.rx * 0.1, above.at[1] + above.ry * 0.84);
    g.scale(1, 0.42);
    gleam(g, [0, 0], above.rx * 1.15, [92, 72, 62], 0.78);
    g.restore();
  });

  // The straps of its backpack go over its shoulders and round under its arms.
  if (pack && whole > 0.6) {
    const [bx, by] = belly.at;
    for (const [from, mid, to] of [
      [-0.5, -0.78, -0.72],
      [0.62, 0.9, 0.78],
    ] as const) {
      const strap = soft(
        [
          [bx + belly.rx * from, by - belly.ry * 0.82],
          [bx + belly.rx * mid * 0.92, by - belly.ry * 0.1],
          [bx + belly.rx * to * 0.92, by + belly.ry * 0.56],
        ],
        false,
        7,
      );
      g.strokeStyle = 'rgb(255 238 178)';
      draft(g, strap, belly.rx * 0.185);
      g.strokeStyle = 'rgb(222 140 30)';
      draft(g, strap, belly.rx * 0.13);
    }
  }

  const spots = (count: number): V2[] =>
    Array.from({ length: count }, (_, i): V2 => {
      const pitch = 0.5 - 0.5 * i;
      const yaw = look * 0.42;
      return [
        belly.at[0] + belly.rx * Math.sin(yaw) * Math.cos(pitch),
        belly.at[1] - belly.ry * Math.sin(pitch) * 1.02,
      ];
    });
  const { at: middle, r } = body.face;
  spots(3).forEach((at, i) => {
    // One that its head has come down over is not seen.
    const free = clamp((at[1] - middle[1] - r * 0.95) / (0.02 * unit));
    drawCoal(g, at, 0.026 * unit * clamp(buttons - i) * whole * free, 2 + i + seed);
  });

  if (scarf && whole > 0.6) {
    // Round its neck, and one end in the wind.
    const [nx, ny] = [middle[0], middle[1] + r * 0.93];
    const fat = 0.064 * unit;
    const round = Array.from({ length: 13 }, (_, i): V2 => {
      const a = (i / 12) * Math.PI;
      return [nx - Math.cos(a) * r * 0.94, ny - r * 0.1 + Math.sin(a) * r * 0.26];
    });
    const sway = 0.035 * Math.sin(t * 2.6) + 0.02 * Math.sin(t * 4.7 + 1);
    const falls = [0, 0.33, 0.66, 1].map((k): V2 => [
      nx + r * 0.5 + (0.03 * k + sway * k * k) * unit,
      ny + r * 0.1 + 0.235 * k * unit,
    ]);
    const end = soft(falls, false, 5);
    for (const [wide, color] of [
      [fat * 1.24, 'rgb(255 206 176)'],
      [fat, rgb(WOOL)],
    ] as const) {
      g.strokeStyle = color;
      draft(g, end, wide * 0.92);
      draft(g, soft(round, false, 3), wide);
    }
    g.strokeStyle = 'rgb(255 214 178)';
    for (const k of [0.42, 0.6, 0.78]) {
      const i = Math.round(k * (end.length - 1));
      const [ex, ey] = end[i] ?? [nx, ny];
      draft(g, [[ex - fat * 0.42, ey + 1], [ex + fat * 0.42, ey - 1]], fat * 0.16); // prettier-ignore
    }
  }

  // Its face, on whatever ball is on top now.
  const on = (yaw: number, pitch: number): V2 => [
    middle[0] + r * Math.sin(yaw + look * 0.8) * Math.cos(pitch - nod),
    middle[1] - r * Math.sin(pitch - nod),
  ];
  if (face > 0 && r > 3) {
    const coal = (r / 0.158) * 0.0245 * face;
    for (const side of [-1, 1]) drawCoal(g, on(side * 0.42, 0.3), coal * 1.12, side + 5);
    for (let i = 0; i < 5; i++) {
      const k = i / 2 - 1;
      drawCoal(g, on(k * 0.52, -0.52 + 0.17 * k * k), coal * 0.62, i + 9);
    }
    // The place that waits for a nose.
    if (carrots.every((k) => k < 0.05)) {
      const [x, y] = on(0, 0.02);
      g.save();
      g.translate(x, y);
      gleam(g, [0, 0], r * 0.15, [120, 96, 82], 0.85 * face);
      g.restore();
    }
  }
  if (hat && r > 3) drawHat(g, body.crown, r * 0.98, 0.1 + 0.02 * look - 0.05 * melt);
  carrots.forEach((k, i) => {
    if (k <= 0) return;
    const [x, y] = on(carrots.length > 1 ? (i - (carrots.length - 1) / 2) * 0.34 : 0, 0.02);
    const [sx, sy] = noseWay(look, i, carrots.length);
    const long = r * 1.12;
    // What is in the snow is not seen.
    const [ax, ay] = [x + sx * long * (1 - k) * 1.2, y + sy * long * (1 - k) * 1.2];
    drawCarrot(g, [ax, ay], [ax + sx * long, ay + sy * long], r * 0.4);
  });
  return body;
}

/** Which way the `i`th of `count` carrots points out of a face that looks at `look`. */
export const noseWay = (look: number, i = 0, count = 1): V2 => {
  const a = (count > 1 ? (i === 0 ? Math.PI - 0.34 : 0.34) : 0.24) - (count > 1 ? 0 : 0);
  return [Math.cos(a) * (look < 0 && count === 1 ? -1 : 1), Math.sin(a)];
};

/** A paper tag on a string: `at` where it hangs from, `wide` in pixels. */
export function drawTag(
  g: Pen,
  [x, y]: V2,
  wide: number,
  { text = 'HOMEWORK', swing = 0, light = 1, string = 0.2 }: { text?: string; swing?: number; light?: number; string?: number } = {}, // prettier-ignore
): void {
  if (wide < 6 || light <= 0) return;
  const high = wide * 0.34;
  g.save();
  g.globalAlpha *= light;
  g.translate(x, y);
  g.rotate(swing);
  g.strokeStyle = 'rgb(255 238 206)';
  draft(g, [[0, 0], [0, wide * string]], Math.max(2, wide * 0.014)); // prettier-ignore
  g.translate(0, wide * string);
  g.beginPath();
  g.moveTo(-wide * 0.5, high * 0.12);
  g.lineTo(-wide * 0.42, -high * 0.02);
  g.lineTo(wide * 0.42, -high * 0.02);
  g.lineTo(wide * 0.5, high * 0.12);
  g.lineTo(wide * 0.5, high);
  g.lineTo(-wide * 0.5, high);
  g.closePath();
  const lit = g.createLinearGradient(0, 0, 0, high);
  lit.addColorStop(0, 'rgb(255 246 224)');
  lit.addColorStop(1, 'rgb(246 226 190)');
  g.fillStyle = lit;
  g.fill();
  g.strokeStyle = 'rgb(255 253 242)';
  g.lineWidth = Math.max(2, wide * 0.016);
  g.lineJoin = 'round';
  g.stroke();
  g.beginPath();
  g.arc(0, high * 0.13, wide * 0.018, 0, 7);
  g.fillStyle = 'rgb(120 70 44)';
  g.fill();
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = "800 100px 'Geist Variable'";
  const size = Math.min(high * 0.6, (wide * 0.88 * 100) / g.measureText(text).width);
  g.font = `800 ${size.toFixed(1)}px 'Geist Variable'`;
  g.fillStyle = 'rgb(60 32 22)';
  g.fillText(text, 0, high * 0.6 + size * 0.34);
  g.restore();
}

/** What a teacher writes on it, in the red pen: `at` its middle, `size` its height in pixels. */
export function drawMark(
  g: Pen,
  [x, y]: V2,
  text: string,
  size: number,
  { tilt = -0.08, light = 1 }: { tilt?: number; light?: number } = {},
): void {
  if (size < 2 || light <= 0) return;
  g.save();
  g.globalAlpha *= light;
  g.translate(x, y);
  g.rotate(tilt);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `900 ${size.toFixed(1)}px 'Geist Variable'`;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(40 8 6)';
  g.lineWidth = size * 0.26;
  g.strokeText(text, 0, size * 0.36);
  g.strokeStyle = 'rgb(255 214 200)';
  g.lineWidth = size * 0.1;
  g.strokeText(text, 0, size * 0.36);
  g.fillStyle = 'rgb(238 52 40)';
  g.fillText(text, 0, size * 0.36);
  g.restore();
}

/** A small paper flag on a toothpick: `foot` where it is stuck in, `high` pixels, waving a little. */
export function drawGrade(g: Pen, foot: V2, high: number, t: number, lean = 0): void {
  if (high < 4) return;
  g.save();
  g.translate(...foot);
  g.rotate(lean);
  g.strokeStyle = 'rgb(255 238 206)';
  draft(g, [[0, 0], [0, -high]], high * 0.036); // prettier-ignore
  g.strokeStyle = 'rgb(206 146 84)';
  draft(g, [[0, 0], [0, -high]], high * 0.02); // prettier-ignore
  const [w, h] = [high * 0.62, high * 0.52];
  const wave = (k: number): number => high * 0.022 * Math.sin(k * 5 - t * 6) * k;
  const top = Array.from({ length: 9 }, (_, i): V2 => [(i / 8) * w, -high * 0.97 + wave(i / 8)]);
  const low = Array.from({ length: 9 }, (_, i): V2 => [(i / 8) * w, -high * 0.97 + h + wave(i / 8)]); // prettier-ignore
  const all = [...top, ...low.reverse()];
  shape(g, all, 'rgb(255 248 230)');
  g.strokeStyle = 'rgb(255 255 248)';
  draft(g, all, high * 0.02, { closed: true });
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `900 ${(h * 0.92).toFixed(1)}px 'Geist Variable'`;
  g.fillStyle = 'rgb(232 44 34)';
  g.fillText('A', w * 0.5, -high * 0.97 + h * 0.83 + wave(0.5));
  g.restore();
}

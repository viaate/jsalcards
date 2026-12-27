/**
 * A goose of our own drawing, in the light everything else here is drawn in: a brown body, a long
 * black neck, a white band under the chin, and no wish to move. And a rubber duck.
 *
 * Both are told as round pieces in space (blob.ts), so their outline is right from every side.
 */
import { add, ball, calm, close, curve, empty, fill, gridOver, join, lay, mix, rgb, rings, soft, stroke, taper } from './blob.ts'; // prettier-ignore
import type { Field, Grid, Ink, Pen, V2, V3 } from './blob.ts';
import type { Room } from './hen.ts';
import { draft, shape } from './light.ts';
import { clamp, smooth } from './look.ts';

export interface Goose {
  /** Where it stands in the room, and how high it is with its neck up: pixels of the ground. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  /** Which way it faces: 0 to the right, a quarter turn towards us. */
  readonly turn: number;
  /** How far off the ground its feet are, in its own heights. */
  readonly up?: number;
  /** How far the neck is up, 0 at ease to 1; how far it reaches down ahead, 0 to 1. */
  readonly tall?: number;
  readonly dip?: number;
  /** The head: turned to its left (radians), and nodding down. */
  readonly look?: number;
  readonly nod?: number;
  /** Where the feet are in their round (radians), and how much it walks, 0 to 1. */
  readonly step?: number;
  readonly walk?: number;
  readonly blink?: number;
  /** How far its wings are lifted off its sides, 0 to 1. */
  readonly wings?: number;
  readonly light?: number;
}

/** How far a goose of height 1 comes in a whole round of `step`. */
export const GOOSE_STRIDE = 0.52;

const EDGE: Ink = [255, 236, 204];
const BLACK: Ink = [22, 19, 20];

/** A round piece of a body, along its own ways: ahead, to its left, up. */
type Piece =
  | { readonly at: V3; readonly r: readonly [ahead: number, left: number, up: number]; readonly rise?: number } // prettier-ignore
  | { readonly a: V3; readonly ra: number; readonly b: V3; readonly rb: number };

/** A body in its room: its own places in the picture, and its pieces grown together. */
interface Body {
  readonly at: (p: V3) => V2;
  readonly deep: (p: V3) => number;
  readonly unit: number;
  readonly field: (pieces: readonly Piece[], grow: number) => Field;
  readonly lines: (field: Field) => V2[][];
}

function bodyOf(
  room: Room,
  { x, y, size, turn, up = 0 }: Pick<Goose, 'x' | 'y' | 'size' | 'turn' | 'up'>,
  reach: number,
): Body {
  // prettier-ignore
  const [c, n] = [Math.cos(turn), Math.sin(turn)];
  const cast = ([f, l, u]: V3): readonly [number, number, number] =>
    room.cast(x + (f * c + l * n) * size, y + (f * n - l * c) * size, (u + up) * size);
  const at = (p: V3): V2 => {
    const [px, py] = cast(p);
    return [px, py];
  };
  const mid = cast([0, 0, 0.5]);
  const side = room.cast(x + size, y, (0.5 + up) * size);
  const unit = Math.hypot(side[0] - mid[0], side[1] - mid[1]);
  const grid: Grid = gridOver(
    [mid[0] - unit * reach, mid[1] - unit * reach, mid[0] + unit * reach, mid[1] + unit * reach],
    Math.min(3.4, Math.max(0.8, unit / 230)),
    unit * 0.06,
  );
  const spread = (p: V3): number => {
    const [ax, ay] = cast(p);
    const [bx, by] = room.cast(x + (p[0] * c + p[1] * n) * size + 1, y + (p[0] * n - p[1] * c) * size, (p[2] + up) * size); // prettier-ignore
    return Math.hypot(bx - ax, by - ay) * size;
  };
  return {
    at,
    unit,
    deep: (p) => cast(p)[2],
    field: (pieces, grow) =>
      pieces.reduce((whole, one) => {
        const mine = empty(grid);
        if ('r' in one) {
          const [f, l, u] = one.r;
          const [rc, rn] = [Math.cos(one.rise ?? 0), Math.sin(one.rise ?? 0)];
          const middle = at(one.at);
          const axes = ([[f * rc, 0, f * rn], [0, l, 0], [-u * rn, 0, u * rc]] as const).map((way): V2 => { // prettier-ignore
            const [px, py] = at(add(one.at, way, 0.1));
            return [(px - middle[0]) * 10, (py - middle[1]) * 10];
          });
          ball(grid, mine, middle, axes);
        } else taper(grid, mine, at(one.a), one.ra * spread(one.a), at(one.b), one.rb * spread(one.b)); // prettier-ignore
        return join(whole, mine, grow * unit);
      }, empty(grid)),
    lines: (field) => rings(grid, close(grid, field)).map((loop) => calm(loop, grid.cell * 1.3, 2)),
  };
}

/** A soft line through places of the body. */
const along = (points: readonly V3[], steps = 5): V3[] => {
  const n = points.length;
  const at = (i: number): V3 => points[Math.min(n - 1, Math.max(0, i))] ?? [0, 0, 0];
  const out: V3[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const one = (j: 0 | 1 | 2): number => curve(a[j], b[j], c[j], d[j], k / steps);
      out.push([one(0), one(1), one(2)]);
    }
  }
  return [...out, at(n - 1)];
};

function clipTo(g: Pen, loops: readonly (readonly V2[])[]): void {
  g.beginPath();
  for (const loop of loops) {
    loop.forEach(([x, y], i) => {
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  }
  g.clip();
}

export function drawGoose(g: Pen, room: Room, goose: Goose): void {
  const { tall = 0, dip = 0, look = 0, nod = 0, step = 0, walk = 0, blink = 0, wings = 0, light = 1 } = goose; // prettier-ignore
  if (light <= 0) return;
  // It rolls from foot to foot as it walks.
  const roll = 0.05 * walk * Math.sin(step);
  const body = bodyOf(room, goose, 1.05);
  const { at, deep, unit } = body;
  const line = Math.max(2, unit * 0.0115);
  g.save();
  g.globalAlpha *= clamp(light);
  g.lineJoin = 'round';

  // Its shadow.
  const spot = Array.from({ length: 24 }, (_, i): V2 => {
    const a = (i / 24) * Math.PI * 2;
    return at([0.38 * Math.cos(a) - 0.05, 0.2 * Math.sin(a), 0]);
  });
  shape(g, spot, 'rgb(0 0 0 / 0.42)');

  // Legs: black, short, with three toes and a web between them.
  const leg = (side: 1 | -1): void => {
    const round = step + (side > 0 ? 0 : Math.PI);
    const ahead = walk * (GOOSE_STRIDE / 4) * Math.cos(round);
    const lifts = walk * 0.075 * Math.max(0, -Math.sin(round));
    const hip: V3 = [-0.02, side * 0.08 + roll, 0.27];
    const heel: V3 = [-0.02 + ahead, side * 0.085, 0.035 + lifts];
    const web = ([[-0.03, 0], [0.15, 0.065], [0.175, 0], [0.15, -0.065]] as const).map(([f, l]) => at([heel[0] + f, heel[1] + l, Math.max(0.006, lifts * 0.8)])); // prettier-ignore
    for (const [fat, color] of [
      [0.05 * unit + line * 2, rgb(EDGE)],
      [0.05 * unit, 'rgb(58 50 48)'],
    ] as const) {
      // prettier-ignore
      g.strokeStyle = color;
      draft(g, [at(hip), at(heel)], fat);
      draft(g, web, line * (color === rgb(EDGE) ? 3 : 0.6), { closed: true });
    }
    shape(g, web, 'rgb(58 50 48)');
  };
  const legs = ([1, -1] as const)
    .map((side) => ({ side, far: deep([0, side * 0.08, 0.1]) }))
    .sort((a, b) => b.far - a.far);
  for (const { side } of legs) leg(side);

  const chest: V3 = [0.235, roll, 0.5 + 0.02 * tall];
  /** Where the head is: up over the breast; ahead and low when it looks at something down there. */
  const head: V3 = [
    mix(0.35, 0.66, dip) - 0.05 * tall,
    roll * 0.3,
    mix(mix(0.86, 0.945, tall), 0.5, dip),
  ];
  const neck = along([
    [0.1, roll, 0.4],
    chest,
    [mix(0.33, 0.44, dip) - 0.02 * tall, roll * 0.7, mix(mix(0.66, 0.7, tall), 0.62, dip)],
    [head[0] - mix(0.02, 0.09, dip), roll * 0.4, head[2] - mix(0.06, -0.015, dip)],
  ]);
  const [lc, ls] = [Math.cos(look), Math.sin(look)];
  const [nc, ns] = [Math.cos(nod), Math.sin(nod)];
  // How far its face is turned to us, and how much larger the head is then: the look is the joke.
  const facing = (deep(head) - deep([head[0] + 0.1 * lc, head[1] + 0.1 * ls, head[2]])) / (0.1 * goose.size); // prettier-ignore
  const nears = smooth((facing - 0.72) / 0.2);
  const big = 1 + 0.32 * nears;
  // Its face from before is another than from the side: one or the other, never both at once.
  const front = nears < 0.5 ? 0 : 1;
  /** A place on the head: ahead, to its left, up. */
  const on = ([f, l, u]: V3): V3 => {
    const [a, h] = [(f * nc + u * ns) * big, (u * nc - f * ns) * big];
    return [head[0] + a * lc - l * big * ls, head[1] + a * ls + l * big * lc, head[2] + h];
  };
  const trunk: Piece[] = [
    { at: [-0.03, roll, 0.43], r: [0.34, 0.185, 0.185], rise: 0.1 },
    { at: [0.17, roll, 0.43], r: [0.17, 0.155, 0.17] },
    { a: [-0.2, roll, 0.44], ra: 0.14, b: [-0.5, roll * 1.4, 0.45], rb: 0.04 },
    { a: [-0.48, roll * 1.4, 0.455], ra: 0.036, b: [-0.62, roll * 1.6, 0.47], rb: 0.02 },
  ];
  const throat: Piece[] = [];
  neck.forEach((p, i) => {
    const next = neck[i + 1];
    if (next === undefined || i < 3) return;
    const fat = (k: number): number => mix(0.115, 0.052, smooth((k / (neck.length - 1)) * 1.5 - 0.12)); // prettier-ignore
    throat.push({ a: p, ra: fat(i), b: next, rb: fat(i + 1) });
  });
  const skull: Piece[] = [
    { a: on([-0.022, 0, 0.004]), ra: 0.062 * big, b: on([0.045, 0, -0.004]), rb: 0.05 * big },
  ];
  const bill: Piece[] = [
    { a: on([0.07, 0, -0.008]), ra: 0.036 * big, b: on([0.175, 0, -0.03]), rb: 0.017 * big },
  ];
  const [low, high] = [body.field(trunk, 0.05), body.field([...throat, ...skull, ...bill], 0.02)];
  const whole = body.lines(join(Float32Array.from(low), Float32Array.from(high), 0.035 * unit));
  const [bulk, dark] = [body.lines(low), body.lines(high)];

  const nearer = (side: 1 | -1): boolean =>
    deep([-0.05, side * 0.2, 0.45]) < deep([-0.05, 0, 0.45]) - 0.03 * goose.size;
  /** A wing: folded on its side, or lifted from the shoulder, its tip the highest. */
  const wing = (side: 1 | -1): void => {
    const w = (f: number, u: number, l = 0.19): V2 => {
      const far = Math.max(0, 0.2 - f);
      return at([f + 0.12 * wings * far, side * (l + 0.3 * wings * far) + roll, u + 0.62 * wings * far]); // prettier-ignore
    };
    const outline = soft([w(0.17, 0.53, 0.15), w(0.2, 0.44, 0.17), w(0.1, 0.345), w(-0.1, 0.315), w(-0.3, 0.365, 0.15), w(-0.56, 0.47, 0.06), w(-0.36, 0.545, 0.1), w(-0.1, 0.6, 0.12), w(0.08, 0.585, 0.12)], true, 5); // prettier-ignore
    const lit = g.createLinearGradient(...w(0, 0.6), ...w(0, 0.3));
    lit.addColorStop(0, 'rgb(142 98 64)');
    lit.addColorStop(1, 'rgb(84 57 42)');
    shape(g, outline, lit);
    g.fillStyle = rgb(EDGE, 0.95);
    lay(g, outline, () => line * 0.8, true);
    g.fillStyle = rgb([255, 222, 180], 0.75);
    for (const feather of [
      [w(0.06, 0.5), w(-0.08, 0.455), w(-0.26, 0.455, 0.16), w(-0.42, 0.485, 0.1)],
      [w(0.04, 0.435), w(-0.1, 0.39), w(-0.27, 0.41, 0.16), w(-0.4, 0.45, 0.11)],
      [w(-0.02, 0.375), w(-0.14, 0.35), w(-0.27, 0.375, 0.16)],
    ]) {
      const flick = soft(feather, false, 6);
      lay(g, flick, stroke(flick.length, line * 0.85));
    }
  };
  if (wings > 0) for (const side of [1, -1] as const) if (!nearer(side)) wing(side);

  // The body: brown above, pale at the breast and below.
  const [, topY] = at([0, 0, 0.62]);
  const [, lowY] = at([0, 0, 0.24]);
  const brown = g.createLinearGradient(0, topY, 0, lowY);
  brown.addColorStop(0, 'rgb(128 88 58)');
  brown.addColorStop(0.55, 'rgb(98 68 48)');
  brown.addColorStop(1, 'rgb(206 176 142)');
  g.fillStyle = brown;
  fill(g, whole);
  g.save();
  clipTo(g, bulk);
  const [bx, by] = at([0.3, roll, 0.4]);
  const breast = g.createRadialGradient(bx, by, 0, bx, by, unit * 0.24);
  breast.addColorStop(0, 'rgb(236 212 180 / 0.95)');
  breast.addColorStop(0.5, 'rgb(214 184 150 / 0.6)');
  breast.addColorStop(1, 'rgb(214 184 150 / 0)');
  g.fillStyle = breast;
  g.fillRect(bx - unit, by - unit, unit * 2, unit * 2);
  // Under the tail it is white, the tail itself black.
  // Where it faces us, all of that is behind it.
  if (deep([-0.5, roll, 0.45]) < deep([0.1, roll, 0.45]) + 0.2 * goose.size) {
    shape(g, ([[-0.3, 0.3], [-0.42, 0.42], [-0.62, 0.45], [-0.62, 0.3]] as const).map(([f, u]) => at([f, roll, u])), 'rgb(246 236 220)'); // prettier-ignore
    shape(g, ([[-0.46, 0.452], [-0.66, 0.445], [-0.68, 0.56], [-0.46, 0.51]] as const).map(([f, u]) => at([f, roll, u])), rgb(BLACK)); // prettier-ignore
  }
  g.restore();

  // The wing on the side we see, folded, with its long feathers over the tail.
  // A folded one lies on the body: seen from before, nothing of it stands out behind the body's own line.
  g.save();
  if (wings <= 0) clipTo(g, whole);
  for (const side of [1, -1] as const) if (nearer(side)) wing(side);
  g.restore();

  // Neck and head: black, with a white band from cheek to cheek under the chin.
  g.fillStyle = rgb(BLACK);
  fill(g, dark);
  g.save();
  clipTo(g, dark);
  const sheen = at(on([0, 0, 0.05]));
  const shine = g.createLinearGradient(0, sheen[1], 0, sheen[1] + unit * 0.4);
  shine.addColorStop(0, 'rgb(92 78 74 / 0.75)');
  shine.addColorStop(1, 'rgb(60 50 48 / 0.2)');
  g.fillStyle = shine;
  g.fillRect(sheen[0] - unit, sheen[1] - unit, unit * 2, unit * 2);
  for (const side of [1, -1] as const) {
    if (deep(on([0, side * 0.06, 0])) > deep(on([0, 0, 0])) + 0.012 * goose.size) continue;
    const cheek = ([[-0.05, 0.03, 0.028], [-0.005, 0.058, 0.026], [0.012, 0.055, -0.02], [0.012, 0.02, -0.07], [-0.03, 0.0, -0.1], [-0.055, 0.03, -0.07], [-0.068, 0.045, -0.02]] as const).map(([f, l, u]) => at(on([f, side * l, u]))); // prettier-ignore
    shape(g, soft(cheek, true, 5), rgb([255, 248, 234], 1 - front));
  }
  g.restore();
  // The light around all of it, and between the neck and the body.
  g.fillStyle = rgb(EDGE);
  for (const loop of whole) lay(g, loop, () => line, true);
  g.save();
  clipTo(g, bulk);
  g.fillStyle = rgb(EDGE, 0.7);
  for (const loop of dark) lay(g, loop, () => line * 0.75, true);
  g.restore();

  // From before, its bill would be dark on dark: there it is lighter, round, and in the middle,
  // between two white cheeks.
  if (front > 0) {
    g.save();
    clipTo(g, dark);
    g.fillStyle = rgb([255, 248, 234], front);
    for (const side of [1, -1]) {
      const [cx, cy] = at(on([0.03, side * 0.05, -0.034]));
      g.beginPath();
      g.ellipse(cx, cy, unit * 0.021 * big, unit * 0.04 * big, 0, 0, 7);
      g.fill();
    }
    g.restore();
    const [tx, ty] = at(on([0.12, 0, -0.012]));
    const w = unit * 0.031 * big;
    const lid = soft([[tx - w * 0.8, ty - w * 0.75], [tx, ty - w * 1.25], [tx + w * 0.8, ty - w * 0.75], [tx + w, ty + w * 0.5], [tx, ty + w * 1.3], [tx - w, ty + w * 0.5]], true, 6); // prettier-ignore
    g.save();
    g.globalAlpha *= front;
    shape(g, lid, 'rgb(142 130 122)');
    g.strokeStyle = rgb(EDGE);
    draft(g, lid, line * 0.8, { closed: true });
    // Its mouth: one level line. It has nothing to add.
    g.strokeStyle = 'rgb(46 38 36)';
    draft(g, [[tx - w * 0.78, ty + w * 0.42], [tx + w * 0.78, ty + w * 0.42]], line * 0.8); // prettier-ignore
    g.restore();
  }

  // Its eyes: heavy lids. It has seen people wait before.
  for (const side of [1, -1] as const) {
    const [here, there] = [deep(on([0.03, side * 0.05, 0.02])), deep(on([0.03, 0, 0.02]))];
    if (here > there + 0.018 * goose.size) continue;
    const [ex, ey] = at(on([0.036, side * mix(0.045, 0.028, front), mix(0.02, 0.026, front)]));
    const r = unit * mix(0.0165, 0.0225 * big, front);
    g.beginPath();
    g.arc(ex, ey, r, 0, 7);
    g.fillStyle = 'rgb(255 250 238)';
    g.fill();
    const open = 1 - blink;
    g.save();
    g.beginPath();
    g.arc(ex, ey, r, 0, 7);
    g.clip();
    const [px, py] = at(on([0.05, side * 0.046, 0.017]));
    g.beginPath();
    g.arc(mix(ex, px, 0.3 * (1 - front)), mix(ey, py, 0.3 * (1 - front)) + r * mix(0.1, 0.2, front), r * mix(0.56, 0.5, front), 0, 7); // prettier-ignore
    g.fillStyle = 'rgb(20 14 12)';
    g.fill();
    g.fillStyle = rgb([mix(46, 96, front), mix(38, 80, front), mix(36, 74, front)]);
    g.fillRect(ex - r * 1.2, ey - r * 1.2, r * 2.4, r * (0.85 + 1.6 * (1 - open)));
    if (front > 0 && blink > 0.4) {
      // Shut, one still sees that they are eyes.
      g.strokeStyle = rgb([24, 18, 16], front * clamp((blink - 0.4) / 0.3));
      draft(g, [[ex - r * 0.8, ey + r * 0.35], [ex, ey + r * 0.6], [ex + r * 0.8, ey + r * 0.35]], line); // prettier-ignore
    }
    g.restore();
    if (front > 0) {
      g.beginPath();
      g.arc(ex, ey, r, 0, 7);
      g.strokeStyle = rgb([255, 250, 238], front);
      g.lineWidth = line * 0.7;
      g.stroke();
    }
  }
  // The line of its bill, from the side.
  if (front < 1) {
    g.strokeStyle = rgb(EDGE, 0.8 * (1 - front));
    const near = deep(on([0.1, 0.04, 0])) < deep(on([0.1, -0.04, 0])) ? 1 : -1;
    draft(g, [at(on([0.075, near * 0.03, -0.024])), at(on([0.172, near * 0.01, -0.036]))], line * 0.6); // prettier-ignore
  }
  g.restore();
}

export interface Duck {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly turn: number;
  readonly up?: number;
  /** How far it leans ahead, as a thing does that floats (radians). */
  readonly rock?: number;
  readonly light?: number;
}

/** A rubber duck: round, yellow, and quite calm. */
export function drawDuck(g: Pen, room: Room, duck: Duck): void {
  const { light = 1, rock = 0 } = duck;
  if (light <= 0) return;
  const body = bodyOf(room, duck, 0.95);
  const { at, deep, unit } = body;
  const line = Math.max(2, unit * 0.022);
  const [rc, rn] = [Math.cos(rock), Math.sin(rock)];
  const on = ([f, l, u]: V3): V3 => [f * rc + (u - 0.2) * rn, l, 0.2 + (u - 0.2) * rc - f * rn];
  const all = body.field(
    [
      { at: on([-0.02, 0, 0.26]), r: [0.42, 0.3, 0.25], rise: -rock },
      { a: on([-0.28, 0, 0.32]), ra: 0.17, b: on([-0.5, 0, 0.54]), rb: 0.05 },
      { at: on([0.2, 0, 0.7]), r: [0.255, 0.245, 0.25], rise: -rock },
      { a: on([0.12, 0, 0.4]), ra: 0.22, b: on([0.18, 0, 0.6]), rb: 0.17 },
    ],
    0.06,
  );
  const lines = body.lines(all);
  g.save();
  g.globalAlpha *= clamp(light);
  const lit = g.createLinearGradient(0, at([0, 0, 0.95])[1], 0, at([0, 0, 0])[1]);
  lit.addColorStop(0, 'rgb(255 208 74)');
  lit.addColorStop(0.55, 'rgb(236 166 36)');
  lit.addColorStop(1, 'rgb(158 92 20)');
  g.fillStyle = lit;
  fill(g, lines);
  g.fillStyle = 'rgb(255 244 206)';
  for (const loop of lines) lay(g, loop, () => line, true);
  const side = deep([0, 0.2, 0.3]) < deep([0, -0.2, 0.3]) ? 1 : -1;
  // A small wing, and one light on its head.
  const wing = soft([at(on([0.1, side * 0.3, 0.32])), at(on([-0.02, side * 0.32, 0.19])), at(on([-0.22, side * 0.29, 0.22])), at(on([-0.34, side * 0.2, 0.36]))], false, 6); // prettier-ignore
  g.fillStyle = 'rgb(255 240 190)';
  lay(g, wing, stroke(wing.length, line * 1.1));
  const [hx, hy] = at(on([0.12, side * 0.16, 0.85]));
  g.beginPath();
  g.ellipse(hx, hy, unit * 0.05, unit * 0.028, -0.4, 0, 7);
  g.fillStyle = 'rgb(255 250 226)';
  g.fill();
  const bill = body.lines(body.field([{ at: on([0.47, 0, 0.665]), r: [0.13, 0.13, 0.045], rise: -rock + 0.12 }, { at: on([0.45, 0, 0.62]), r: [0.1, 0.1, 0.035], rise: -rock - 0.1 }], 0.02)); // prettier-ignore
  g.fillStyle = 'rgb(226 92 34)';
  fill(g, bill);
  g.fillStyle = 'rgb(255 206 160)';
  for (const loop of bill) lay(g, loop, () => line * 0.8, true);
  for (const s of [1, -1] as const) {
    if (deep(on([0.34, s * 0.2, 0.76])) > deep(on([0.3, 0, 0.76])) + 0.05 * duck.size) continue;
    const [ex, ey] = at(on([0.35, s * 0.17, 0.77]));
    g.beginPath();
    g.ellipse(ex, ey, unit * 0.036, unit * 0.048, 0, 0, 7);
    g.fillStyle = 'rgb(34 18 10)';
    g.fill();
    g.beginPath();
    g.arc(ex - unit * 0.01, ey - unit * 0.016, unit * 0.013, 0, 7);
    g.fillStyle = 'rgb(255 255 250)';
    g.fill();
  }
  g.restore();
}

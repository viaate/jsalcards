/**
 * The places of the jelly story that stand on a floor of their own: the filling station with its two
 * pumps, the driver's seat seen through the open door, and the school with its roof off.
 */
import { blinks, drawBlock, handsOf, pose, someone } from './block.ts';
import type { Block } from './block.ts';
import { rgb } from './blob.ts';
import type { Ink, Pen, V2 } from './blob.ts';
import { BUS, CHERRY, GRAPE, drawSoftBus, wobbled } from './jelly-bus.ts';
import type { Put } from './jelly-bus.ts';
import {
  bend,
  blend,
  crate,
  drawHose,
  drawPack,
  drawPump,
  drawSlice,
  drawToaster,
  gel,
  glint,
} from './jelly-things.ts';
import { LAMP, arrive, chance, draft, gleam, shape } from './light.ts';
import type { Stage as Place } from './light.ts';
import { clamp, smooth } from './look.ts';
import type { Frame } from './play.ts';
import { drawSnowfall } from './snowfall.ts';

const UP = Math.PI / 2;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const EDGE: Ink = [255, 232, 178];
const NIGHT: Ink = [26, 16, 14];

export type Lit = (g: CanvasRenderingContext2D, much: number, draw: () => void) => void;

/** One thrown up at 0 and down again at 1. */
const arc = (f: number): number => (f <= 0 || f >= 1 ? 0 : 4 * f * (1 - f));

/** How far the small bus is off the ground after its gulp: up once, down, and still. Seconds after it. */
export const bounce = (after: number): number => 0.62 * arc(after / 0.42);

/** The filling station. The long bus fills from its tail to its nose, the short one in one gulp. */
export function forecourt(
  frame: Frame,
  on: Place,
  lit: Lit,
  ink: OffscreenCanvasRenderingContext2D,
  {
    kind,
    t,
    beats,
    from,
    full,
    says,
  }: {
    kind: 'grape' | 'cherry';
    t: number;
    beats: number;
    from: number;
    full: number;
    says: number;
  },
): void {
  const { g, bearing } = frame;
  const grape = kind === 'grape';
  const color = grape ? GRAPE : CHERRY;
  const line = Math.max(2.4, on.wide * (grape ? 0.05 : 0.042));
  const long = grape ? 11.4 : 4.3;
  // The long one goes away from us to the right, the short one comes towards us to the left.
  const put: Put = grape
    ? (x, y, z) => on.p(x - 3.3, y - 0.5, z)
    : (x, y, z) => on.p(1.2 - x, y - 0.6, z + bounce(t - full));
  /** A thing that looks at us, a little turned: across, towards us, and up. */
  const facing = (x: number, y: number, much: number, turn: number): Put => {
    const [c, n] = [Math.cos(bearing + turn), Math.sin(bearing + turn)];
    return (a, d, z) => on.p(x + (a * c - d * n) * much, y + (a * n + d * c) * much, z * much);
  };
  const pump = grape ? facing(-4.7, 1.75, 1.42, -0.2) : facing(1.45, 2.5, 1.12, 0.2);
  const goes = clamp((t - from) / Math.max(0.2, full - from));
  // Jelly: along the long one at an even pace, up the short one at once.
  const share = grape ? smooth(goes) * 0.35 + goes * 0.65 : smooth((t - full + 0.2) / 0.22);
  const front = share * 1.14 - 0.07;
  const after = t - full;
  // The hiccup: all of it jumps once, a little later than the last word.
  const hic = t - says - 0.42;
  const jump = grape ? 0.3 * arc(hic / 0.26) : 0;
  const settles =
    !grape && after > 0.42 ? Math.exp(-(after - 0.42) * 6) * Math.sin((after - 0.42) * 19) : 0;
  const bus = {
    long,
    windows: grape ? 7 : 2,
    t,
    line,
    round: beats * Math.PI * 2,
    words: grape ? 2 : 0.35,
    wobble: grape
      ? 0.35 + 0.75 * share + 0.8 * Math.exp(-Math.max(0, hic) * 4) * (hic > 0 ? 1 : 0)
      : 0.35 + (after > -0.1 ? 1.5 * Math.exp(-Math.max(0, after) * 1.9) : 0),
    swell: grape
      ? (s: number) =>
          0.13 * smooth((front - s) / 0.12) +
          0.2 * Math.exp(-(((s - front) / 0.1) ** 2)) * (share > 0 && share < 1 ? 1 : 0)
      : () => 0.13 * share + 0.24 * Math.exp(-(((after - 0.02) / 0.1) ** 2)) - 0.12 * settles,
    jelly: { ink: color, full: share, rises: !grape },
    mood: (after > -0.15 && after < 0.5) || (hic > 0 && hic < 0.3) ? 'oh' : 'smile',
  } as const;
  const hopped: Put = (x, y, z) => put(x, y, z + jump * (0.4 + (0.6 * x) / long));
  const [mx, my] = put(long / 2, 0, 1.4);
  gleam(g, [mx, my], on.wide * (grape ? 7 : 5), color, 0.12 + 0.16 * share);
  gleam(g, [540, 1330], 900, LAMP, 0.16);
  // A lamp over the place, and the light it throws on the ground.
  const p = wobbled(hopped, bus)();
  const tank = grape ? { x: 1.15, z: 1.22, r: 0.3 } : { x: 0.36, z: 0.74, r: 0.2 };
  const nozzle = p(tank.x, BUS.half + 0.05, tank.z);
  const hook = grape ? pump(0.42, 0.1, 1.0) : pump(-0.42, 0.1, 1.0);
  const sag = on.wide * (grape ? 1.5 : 0.95);
  const hose = bend(
    hook,
    [hook[0] + (nozzle[0] - hook[0]) * 0.22, hook[1] + sag],
    [nozzle[0] - (grape ? -0.5 : 0.35) * on.wide, nozzle[1] + sag],
    nozzle,
    60,
  );
  const lumps = grape
    ? Array.from({ length: 6 }, (_, i) => {
        const s = (t - from + 0.42) * 1.9 - i * 0.36;
        return { at: s, big: s > -0.1 && s < 1.05 && share < 1 ? 1 : 0 };
      })
    : [{ at: (t - full + 0.62) / 0.46, big: 1.7 }];
  const level = grape ? mix(0.96, 0.22, share) : mix(0.96, 0.3, smooth((t - full + 0.62) / 0.4));
  const fuels = (): void => {
    drawPump(ink, pump, {
      ink: color,
      word: grape ? 'GRAPE' : 'CHERRY',
      t,
      level,
      line,
      lit: 0.8 + 0.2 * Math.exp(-((t - from) % 0.64) * 4),
      puffs: Math.sin(t * 20) * (share > 0 && share < 1 ? 1 : 0),
    });
  };
  lit(g, 0.32, () => {
    // The curb the pumps stand on.
    const curb = grape ? ([-6.1, -3.5, 0.6, 2.9] as const) : ([0.45, 2.45, 1.55, 3.45] as const);
    canopy(ink, on, grape ? [-7.5, 9.5, -3.6, 1.2] : [-6, 6.5, -4.4, -0.4], line, t, color);
    crate(ink, (x, y, z) => on.p(x, y, z), [curb[0], curb[1], curb[2], curb[3], 0, 0.16], {
      ink: [150, 138, 128],
      line: line * 0.8,
    });
    drawSoftBus(ink, hopped, bus);
    fuels();
    // The flap, the nozzle, and the hose with its lumps.
    const flap = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i): V2 =>
      p(
        tank.x + tank.r * Math.cos((i / 6) * Math.PI),
        BUS.half + 0.03,
        tank.z + tank.r * Math.sin((i / 6) * Math.PI),
      ),
    );
    shape(ink, flap, rgb(NIGHT));
    ink.strokeStyle = rgb(EDGE);
    draft(ink, flap, line * 0.8, { closed: true });
    drawHose(ink, hose, on.wide * (grape ? 0.24 : 0.2), lumps, color, line * 0.8);
    ink.strokeStyle = 'rgb(226 224 216)';
    draft(ink, hose.slice(-7), on.wide * 0.2);
    ink.strokeStyle = 'rgb(90 86 84)';
    draft(ink, hose.slice(-6), on.wide * 0.1);
    if (grape && hic > 0) {
      // One bubble, out of its forehead: it swells, floats up, and is gone.
      const [bx, by] = p(long * 0.7, 0, BUS.top + 0.1);
      const up = arrive(hic / 0.7);
      const r = on.wide * 0.95 * arrive(hic / 0.34);
      const pops = smooth((hic - 0.62) / 0.08);
      bubble(
        ink,
        [bx + 10 * Math.sin(hic * 9), by - r * 0.8 - on.wide * 1.7 * up],
        r * (1 + 0.3 * pops),
        GRAPE,
        line,
        1 - pops,
      );
    }
    if (!grape) {
      // Drops fly off as it lands.
      const falls = after - 0.4;
      if (falls > 0 && falls < 0.5) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const far = falls * 5.2 * (0.6 + 0.6 * chance(i, 3));
          const [x, y] = put(
            long / 2 + Math.cos(a) * (1.6 + far),
            Math.sin(a) * (1 + far),
            Math.max(0, 0.2 + falls * 5 * (0.5 + chance(i, 4)) - 11 * falls * falls),
          );
          gel(
            ink,
            ring([x, y], on.wide * 0.1 * (0.7 + 0.8 * chance(i, 5))),
            CHERRY,
            line * 0.6,
            1 - smooth((falls - 0.3) / 0.2),
          );
        }
      }
    }
  });
  drawSnowfall(g, t, { count: 70, much: 0.7, wind: 24 });
}

/** The roof over the pumps: its edge of light, its posts, and snow on it. */
function canopy(
  g: Pen,
  { p, wide }: Place,
  [x0, x1, y0, y1]: readonly [number, number, number, number],
  line: number,
  t: number,
  color: Ink,
): void {
  const [low, high] = [5.5, 6.15];
  for (const x of [x0 + 0.9, (x0 + x1) / 2, x1 - 0.9]) {
    crate(g, (a, d, z) => p(x + a, y0 + 0.5 + d, z), [-0.14, 0.14, -0.14, 0.14, 0, low], {
      ink: [150, 138, 128],
      line: line * 0.8,
    });
  }
  // The light under it falls on the ground.
  const pool = p((x0 + x1) / 2, (y0 + y1) / 2, 0);
  gleam(g, pool, wide * 7, LAMP, 0.16);
  crate(g, (a, d, z) => p(a, d, z), [x0, x1, y0, y1, low, high], {
    ink: blend(NIGHT, color, 0.34),
    line,
    tones: [0.8, 1.5, 1.1],
  });
  // A tube of light runs round its edge.
  g.strokeStyle = rgb(blend(color, [255, 255, 255], 0.45));
  for (const z of [low + 0.1, high - 0.1])
    draft(g, [p(x0, y1 + 0.02, z), p(x1, y1 + 0.02, z)], line * 0.9);
  // Snow lies on it.
  const lies = Array.from({ length: 41 }, (_, i) => {
    const f = i / 40;
    return p(mix(x0, x1, f), y1 - 0.1, high + 0.16 + 0.1 * Math.sin(f * 17) * Math.cos(f * 7));
  });
  shape(g, [...lies, p(x1, y1, high), p(x0, y1, high)], 'rgb(214 210 204)');
  // A row of lamps along its edge, one a little brighter than the next as they run.
  const count = Math.round((x1 - x0) / 1.1);
  for (let i = 0; i <= count; i++) {
    const [x, y] = p(mix(x0 + 0.4, x1 - 0.4, i / count), y1 + 0.02, (low + high) / 2);
    const runs = 0.5 + 0.5 * Math.sin(t * 4.9 - i * 0.9);
    gleam(g, [x, y], wide * 0.42, LAMP, 0.4 + 0.3 * runs);
    shape(g, ring([x, y], wide * 0.1), rgb([255, 214, 140], 0.75 + 0.25 * runs));
  }
}

const ring = ([x, y]: V2, r: number, flat = 1): V2[] =>
  Array.from({ length: 22 }, (_, i): V2 => {
    const a = (i / 22) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r * flat];
  });

/** A bubble of jelly: you can look through it. */
function bubble(g: Pen, [x, y]: V2, r: number, ink: Ink, line: number, much: number): void {
  if (r < 1 || much <= 0) return;
  g.save();
  g.globalAlpha *= clamp(much);
  const body = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  body.addColorStop(0, rgb(blend(ink, [255, 236, 255], 0.6), 0.5));
  body.addColorStop(0.7, rgb(ink, 0.55));
  body.addColorStop(1, rgb(blend(ink, [255, 236, 255], 0.35), 0.9));
  shape(g, ring([x, y], r), body);
  g.strokeStyle = rgb(blend(ink, [255, 244, 255], 0.65));
  draft(g, ring([x, y], r), line, { closed: true });
  glint(
    g,
    [
      [x - r * 0.62, y - r * 0.1],
      [x - r * 0.5, y - r * 0.42],
      [x - r * 0.22, y - r * 0.62],
    ],
    line * 2.4,
    0.9,
  );
  g.restore();
}

/** How far the door is folded open, `since` seconds after the cut. */
export const opens = (since: number): number => arrive((since - 0.06) / 0.42);
/** Where a slice is after it was thrown: up out of the toaster at 0, in the hand from 1 on. */
export const caught = (t: number, toast: number): number => clamp((t - toast - 0.02) / 0.42);

/** Through the open door of the bus: the driver at the wheel, a toaster on the lap. */
export function driver(
  frame: Frame,
  on: Place,
  lit: Lit,
  ink: OffscreenCanvasRenderingContext2D,
  { t, since, toast }: { t: number; since: number; toast: number },
): void {
  const { g, room } = frame;
  const { p } = on;
  const line = on.wide * 0.012;
  const open = opens(since);
  const deep = -1.5;
  const flat = (x0: number, x1: number, y: number, z0: number, z1: number): V2[] => [
    p(x0, y, z0),
    p(x1, y, z0),
    p(x1, y, z1),
    p(x0, y, z1),
  ];
  const [left, right, low, high] = [-0.98, 0.98, 0.34, 2.62];
  gleam(g, [540, 1000], 900, LAMP, 0.2);
  const thrown = caught(t, toast);
  const has = thrown >= 1;
  const waits = smooth((t - toast - 0.62) / 0.24);
  lit(g, 0.3, () => {
    // ---- Inside: the far wall with a window, the windshield, the floor.
    const wall = ink.createLinearGradient(0, p(0, deep, high)[1], 0, p(0, deep, low)[1]);
    wall.addColorStop(0, 'rgb(98 70 38)');
    wall.addColorStop(1, 'rgb(40 27 20)');
    shape(ink, flat(-1.6, 1.6, deep, low, high + 0.4), wall);
    const night = flat(-0.5, 0.78, deep + 0.01, 1.42, 2.36);
    shape(ink, night, 'rgb(20 18 26)');
    ink.save();
    ink.beginPath();
    night.forEach(([x, y], i) => {
      if (i === 0) ink.moveTo(x, y);
      else ink.lineTo(x, y);
    });
    ink.closePath();
    ink.clip();
    // Snow goes by out there, and a lamp of the street.
    gleam(ink, p(0.5, deep, 2.1), on.wide * 0.5, LAMP, 0.7);
    for (let i = 0; i < 34; i++) {
      const [x, y] = p(
        mix(-0.5, 0.8, chance(i, 21)),
        deep,
        2.4 - ((chance(i, 22) + t * mix(0.24, 0.5, chance(i, 23))) % 1) * 1.05,
      );
      ink.beginPath();
      ink.arc(x, y, on.wide * mix(0.006, 0.016, chance(i, 24)), 0, 7);
      ink.fillStyle = 'rgb(252 248 240 / 0.9)';
      ink.fill();
    }
    ink.restore();
    ink.strokeStyle = rgb(EDGE);
    draft(ink, night, line, { closed: true });
    draft(ink, [p(0.14, deep + 0.01, 1.42), p(0.14, deep + 0.01, 2.36)], line * 0.8);
    const floor = [p(-1.6, deep, 0.74), p(1.6, deep, 0.74), p(1.6, 0, 0.74), p(-1.6, 0, 0.74)];
    shape(ink, floor, 'rgb(74 54 38)');
    // The dashboard at the left, with its lamps, and the wheel.
    const dash = [
      p(-1.3, -0.9, 0.74),
      p(-0.78, -0.9, 0.74),
      p(-0.74, -0.9, 1.3),
      p(-0.86, -0.9, 1.42),
      p(-1.3, -0.9, 1.46),
    ];
    shape(ink, dash, 'rgb(54 38 30)');
    ink.strokeStyle = rgb(EDGE);
    draft(ink, dash, line, { closed: true });
    for (const [x, z, c] of [
      [-0.9, 1.24, [255, 108, 70]],
      [-0.9, 1.1, [255, 206, 110]],
      [-0.9, 0.96, [168, 212, 120]],
    ] as const) {
      const [lx, ly] = p(x, -0.89, z);
      gleam(ink, [lx, ly], on.wide * 0.07, c, 0.7);
      shape(ink, ring([lx, ly], on.wide * 0.024), rgb(c));
    }
    // The seat behind the driver.
    crate(ink, (x, y, z) => p(x, y, z), [0.02, 0.62, -1.15, -0.55, 0.74, 1.12], {
      ink: [150, 74, 48],
      line,
    });
    crate(ink, (x, y, z) => p(x, y, z), [0.48, 0.68, -1.15, -0.55, 1.0, 1.98], {
      ink: [170, 84, 54],
      line,
    });
    // ---- The driver: sits, looks down at the toaster, up after the slices, then at us.
    const nods = pose(t, toast - 0.6, 0.2, 0.5);
    const who: Omit<Block, 'x' | 'y' | 'size'> = {
      turn: on.turn(Math.PI - 0.72),
      sit: 1,
      age: 'grown',
      kind: 2,
      shirt: 'sage',
      pants: 'dark',
      hair: 'short',
      hat: 'cap',
      hatWear: 'coral',
      scarf: 'cream',
      nod: 0.24 * nods * (1 - thrown) - 0.3 * Math.sin(Math.PI * thrown) - 0.05 * waits,
      look: -0.42 * waits,
      cheer: 0.58 * smooth((t - toast - 0.06) / 0.26) * (1 - 0.1 * waits),
      carry: 0.75 * (1 - smooth((t - toast - 0.04) / 0.2)),
      mood: thrown > 0 && !has ? 'oh' : has ? 'smile' : 'flat',
      blink: Math.max(blinks(3, t + 0.9), 0),
    };
    const size = 1.62 * on.scale;
    const spot = { ...on.at(0.2, -0.84) };
    drawBlock(
      ink,
      { ...room, cast: (x, y, h) => room.cast(x, y, h + 0.7 * on.scale) },
      { ...who, ...spot, size },
    );
    const hands = handsOf(
      { ...room, cast: (x, y, h) => room.cast(x, y, h + 0.7 * on.scale) },
      { ...who, ...spot, size },
    );
    // The wheel, before the driver.
    const hub: V2 = p(-0.56, -0.62, 1.42);
    const wheel = Array.from({ length: 30 }, (_, i) => {
      const a = (i / 30) * Math.PI * 2;
      return p(
        -0.56 + 0.12 * Math.cos(a),
        -0.62 + 0.3 * Math.sin(a),
        1.42 + 0.27 * Math.cos(a) * 0.9,
      );
    });
    ink.strokeStyle = 'rgb(30 22 20)';
    draft(ink, wheel, on.wide * 0.05, { closed: true });
    ink.strokeStyle = rgb(EDGE);
    draft(ink, wheel, line, { closed: true });
    draft(ink, [hub, p(-0.8, -0.62, 1.2)], line * 2.2);
    // The toaster on the lap, and its slices.
    const jolt =
      thrown > 0 && t < toast + 0.4
        ? 0.04 * Math.sin((t - toast) * 40) * Math.exp(-(t - toast) * 8)
        : 0;
    const k = 0.44;
    const box: Put = (x, y, z) => p(-0.16 + x * k, -0.42 + y * k, 1.03 + jolt + z * k);
    const glow = 1 - smooth((t - toast) / 0.3);
    drawToaster(ink, box, {
      out: thrown > 0 ? [0, 0] : [0.16, 0.16],
      lever: 1 - smooth((t - toast + 0.03) / 0.05),
      line: line * 0.85,
      glow,
    });
    if (!has && thrown <= 0) {
      // Heat stands over it.
      for (const i of [0, 1, 2]) {
        const [x, y] = box(mix(-0.4, 0.4, i / 2), 0, 1.1 + 0.2 * Math.sin(t * 3 + i));
        ink.strokeStyle = 'rgb(255 214 170 / 0.28)';
        draft(
          ink,
          [0, 1, 2, 3, 4].map((s): V2 => [x + 9 * Math.sin(s * 1.5 + t * 8 + i), y - s * 19]),
          line * 1.5,
        );
      }
    }
    if (thrown > 0) {
      ([hands.left, hands.right] as const).forEach((hand, i) => {
        const out = box(0, i === 0 ? 0.16 : -0.16, 0.9);
        const f = thrown;
        const [hx, hy] = [hand[0], hand[1] - on.wide * 0.03];
        const x = mix(out[0], hx, smooth(f));
        // Up past the hand and down into it.
        const y = mix(out[1], hy, f) - on.wide * 0.46 * Math.sin(Math.PI * f) * (1 - 0.4 * f);
        const turn =
          (i === 0 ? -1 : 1) *
          (Math.PI * 2 * smooth(f) + 0.12 + (has ? 0.05 * Math.sin((t - toast) * 5) : 0));
        const wide = on.wide * 0.44;
        const [c, n] = [Math.cos(turn), Math.sin(turn)];
        drawSlice(ink, {
          put: (a, u) => [x + (a * c + (u - 0.1) * n) * wide, y + (a * n - (u - 0.1) * c) * wide],
          line: line * 0.9,
          seed: i * 7,
        });
        // A thumb over it.
        if (has)
          shape(
            ink,
            ring([hx + (i === 0 ? 1 : -1) * on.wide * 0.03, hy + on.wide * 0.02], on.wide * 0.05),
            'rgb(230 160 108)',
          );
      });
    }
    // ---- The bus around it: its yellow side, the way in, two steps, and the door that folds.
    const [a0, a1] = [3.4, 2.82];
    const yellow = ink.createLinearGradient(0, p(0, 0, 3.4)[1], 0, p(0, 0, 0)[1]);
    yellow.addColorStop(0, 'rgb(214 152 34)');
    yellow.addColorStop(0.7, 'rgb(250 184 44)');
    yellow.addColorStop(1, 'rgb(170 118 28)');
    for (const part of [
      flat(-a0, left, 0, 0.12, a1),
      flat(right, a0, 0, 0.12, a1),
      flat(left, right, 0, high, a1),
      flat(left, right, 0, 0.12, low),
    ])
      shape(ink, part, yellow);
    // Snow on its roof, and the night over it.
    const roof = Array.from({ length: 45 }, (_, i) => {
      const f = i / 44;
      return p(mix(-a0, a0, f), 0, a1 + 0.085 + 0.035 * Math.sin(f * 23) * Math.cos(f * 9 + 1));
    });
    shape(ink, [...roof, p(a0, 0.02, a1 - 0.02), p(-a0, 0.02, a1 - 0.02)], 'rgb(226 222 214)');
    ink.strokeStyle = 'rgb(34 20 12)';
    for (const z of [0.78, 1.36]) {
      draft(ink, [p(-a0, 0.01, z), p(left - 0.06, 0.01, z)], line * 3);
      draft(ink, [p(right + 0.06, 0.01, z), p(a0, 0.01, z)], line * 3);
    }
    for (const [x0, x1] of [
      [-1.76, -1.2],
      [1.2, 1.76],
    ] as const) {
      shape(ink, flat(x0, x1, 0.01, 1.62, 2.5), 'rgb(255 240 204)');
      ink.strokeStyle = 'rgb(34 20 12)';
      draft(ink, flat(x0, x1, 0.01, 1.62, 2.5), line * 1.6, { closed: true });
    }
    for (const [y, z] of [
      [-0.02, low],
      [-0.3, 0.55],
    ] as const) {
      const step = [
        p(left, y, z),
        p(right, y, z),
        p(right, y - 0.28, z + 0.02),
        p(left, y - 0.28, z + 0.02),
      ];
      shape(ink, step, 'rgb(112 82 52)');
      ink.strokeStyle = rgb(EDGE);
      draft(ink, step, line, { closed: true });
    }
    ink.strokeStyle = 'rgb(34 20 12)';
    draft(ink, flat(left, right, 0.01, low, high), line * 3.4, { closed: true });
    ink.strokeStyle = rgb(EDGE);
    draft(ink, flat(left, right, 0.02, low, high), line * 1.2, { closed: true });
    // Two wings on each side: shut they fill the way in, open they stand out from it.
    for (const s of [-1, 1] as const) {
      const w = 0.49;
      const a = open * (Math.PI / 2 - 0.13);
      const edge = s < 0 ? left : right;
      const [x1, y1] = [edge - s * w * Math.cos(a), w * Math.sin(a)];
      const x2 = edge - s * 2 * w * Math.cos(a);
      for (const [xa, ya, xb, yb] of [
        [edge, 0.02, x1, y1 + 0.02],
        [x1, y1 + 0.02, x2, 0.03],
      ] as const) {
        const leaf = (f0: number, f1: number, z0: number, z1: number): V2[] => {
          const q = (f: number, z: number): V2 => p(mix(xa, xb, f), mix(ya, yb, f), z);
          return [q(f0, z0), q(f1, z0), q(f1, z1), q(f0, z1)];
        };
        shape(ink, leaf(0, 1, low + 0.02, high - 0.02), 'rgb(196 140 34)');
        shape(ink, leaf(0.16, 0.84, low + 0.2, high - 0.2), 'rgb(255 238 200 / 0.9)');
        ink.strokeStyle = 'rgb(34 20 12)';
        draft(ink, leaf(0.16, 0.84, low + 0.2, high - 0.2), line, { closed: true });
        ink.strokeStyle = rgb(EDGE);
        draft(ink, leaf(0, 1, low + 0.02, high - 0.02), line, { closed: true });
      }
    }
  });
}

/** The rooms of the school: three on each side of its hall, one row behind the other. */
const ROWS = [-3.45, -1.15, 1.15, 3.45] as const;
const HALL = 0.92;
const OUT = 3.55;
const WALL = 0.95;

/** The school with its roof off: rings from a speaker, backpacks out of room after room, and one kid. */
export function cheering(
  frame: Frame,
  on: Place,
  lit: Lit,
  ink: OffscreenCanvasRenderingContext2D,
  { t, news, cheer }: { t: number; since: number; news: number; cheer: number },
): void {
  const { g, room } = frame;
  const { p } = on;
  const line = Math.max(2.2, on.wide * 0.03);
  const put: Put = (x, y, z) => p(x, y, z);
  gleam(g, [540, 1040], 900, LAMP, 0.18);
  /** When room `i` hears it: from the speaker outwards. */
  const starts = (i: number): number => cheer + 0.09 * i;
  const kid = (
    at: V2,
    who: Omit<Block, 'x' | 'y' | 'size' | 'turn'> & { turn?: number },
    tall: number,
  ): void => {
    drawBlock(ink, room, {
      ...who,
      ...on.at(...at),
      turn: on.turn(who.turn ?? UP),
      size: tall * on.scale,
    });
  };
  lit(g, 0.3, () => {
    // The ground it stands on, in the snow.
    shape(
      ink,
      [
        p(-OUT - 0.7, ROWS[0] - 0.5),
        p(OUT + 0.7, ROWS[0] - 0.5),
        p(OUT + 0.9, ROWS[3] + 0.9),
        p(-OUT - 0.9, ROWS[3] + 0.9),
      ],
      'rgb(126 121 114)',
    );
    for (let row = 0; row < 3; row++) {
      const [y0, y1] = [ROWS[row] ?? 0, ROWS[row + 1] ?? 0];
      for (const [x0, x1, tone] of [
        [-OUT, -HALL, 0.42],
        [-HALL, HALL, 0.6],
        [HALL, OUT, 0.42],
      ] as const) {
        const [, a] = p(0, y0);
        const [, b] = p(0, y1);
        const wood = ink.createLinearGradient(0, a, 0, b);
        wood.addColorStop(0, rgb(blend(NIGHT, [255, 206, 140], tone + 0.12)));
        wood.addColorStop(1, rgb(blend(NIGHT, [255, 206, 140], tone - 0.08)));
        shape(ink, [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)], wood);
      }
      const brick = { ink: [214, 124, 78] as Ink, line, tones: [0.62, 0.42, 0.95] as const };
      const wall = (x0: number, x1: number, a: number, b: number, high = WALL): void => {
        crate(ink, put, [x0, x1, a, b, 0, high], brick);
      };
      // The wall behind this row; over the hall it is the school's own back wall, or none.
      wall(-OUT, -HALL, y0 - 0.06, y0 + 0.06);
      wall(HALL, OUT, y0 - 0.06, y0 + 0.06);
      if (row === 0) {
        wall(-HALL, HALL, y0 - 0.06, y0 + 0.06, 2.5);
        speaker(ink, put, [0, y0 + 0.08, 1.72], on.wide, line, t, news);
      }
      wall(-OUT - 0.06, -OUT + 0.06, y0, y1);
      wall(OUT - 0.06, OUT + 0.06, y0, y1);
      for (const s of [-1, 1] as const) {
        // Its door to the hall stands open, near us.
        wall(s * HALL - 0.05, s * HALL + 0.05, y0, y0 + 1.15);
      }
      for (const s of [-1, 1] as const) {
        const i = row * 2 + (s > 0 ? 1 : 0);
        const own = starts(i);
        const mid = s * ((OUT + HALL) / 2);
        // A board on its wall, desks, and three who hear it.
        shape(
          ink,
          [
            p(mid - 0.7, y0 + 0.07, 0.86),
            p(mid + 0.7, y0 + 0.07, 0.86),
            p(mid + 0.7, y0 + 0.07, 0.36),
            p(mid - 0.7, y0 + 0.07, 0.36),
          ],
          'rgb(40 58 44)',
        );
        ink.strokeStyle = 'rgb(240 206 150)';
        draft(
          ink,
          [
            p(mid - 0.7, y0 + 0.07, 0.86),
            p(mid + 0.7, y0 + 0.07, 0.86),
            p(mid + 0.7, y0 + 0.07, 0.36),
            p(mid - 0.7, y0 + 0.07, 0.36),
          ],
          line * 0.7,
          { closed: true },
        );
        for (const [k, dx, dy] of [
          [0, -0.72, 0.95],
          [1, 0.05, 1.3],
          [2, 0.8, 0.98],
        ] as const) {
          const seed = i * 3 + k;
          const up = smooth((t - own - 0.05 * k) / 0.16);
          const hop = up * 0.2 * Math.abs(Math.sin((t - own - 0.05 * k) * 8.6));
          const heard = smooth((t - news - 0.1) / 0.2) * (1 - up);
          kid(
            [mid + dx, y0 + dy],
            {
              ...someone(seed + 4, 'child'),
              cheer: up,
              hop,
              nod: -0.25 * heard,
              look: heard * -s * 0.6,
              mood: up > 0.3 ? 'smile' : heard > 0.5 ? 'oh' : 'flat',
              blink: blinks(seed, t),
            },
            1.18,
          );
          crate(
            ink,
            put,
            [mid + dx - 0.28, mid + dx + 0.28, y0 + dy + 0.24, y0 + dy + 0.5, 0.34, 0.42],
            { ink: [240, 190, 120], line: line * 0.7 },
          );
        }
      }
    }
    // The one in the hall, just in: the wet way from the door, and nobody else there.
    for (let i = 0; i < 5; i++) {
      const [x, y] = p(0.1 * (i % 2 === 0 ? 1 : -1) + 0.12 * Math.sin(i), 3.3 - i * 0.2, 0.01);
      shape(ink, ring([x, y], on.wide * 0.075, 0.6), 'rgb(240 236 228 / 0.75)');
    }
    kid(
      [0, 1.75],
      {
        age: 'child',
        kind: 0,
        shirt: 'rust',
        pants: 'dark',
        hair: 'short',
        hat: 'beanie',
        hatWear: 'yellow',
        scarf: 'cream',
        bag: 'gray',
        mood: 'flat',
        blink: blinks(1, t - news + 1.1),
        nod: 0.05,
        tilt: 0.05 * Math.sin(t * 1.4),
      },
      1.62,
    );
    // Snow is still on the hat.
    const [hx, hy] = p(0, 1.75, 1.72);
    shape(ink, ring([hx, hy + on.wide * 0.03], on.wide * 0.2, 0.42), 'rgb(252 249 242)');
    // The front of the school, with the door the kid came in by.
    crate(ink, put, [-OUT - 0.06, -HALL + 0.05, ROWS[3] - 0.06, ROWS[3] + 0.06, 0, 0.5], {
      ink: [214, 124, 78],
      line,
      tones: [0.62, 0.42, 0.95],
    });
    crate(ink, put, [HALL - 0.05, OUT + 0.06, ROWS[3] - 0.06, ROWS[3] + 0.06, 0, 0.5], {
      ink: [214, 124, 78],
      line,
      tones: [0.62, 0.42, 0.95],
    });
    // Rings of sound run down the hall.
    for (let k = 0; k < 7; k++) {
      const age = (t - news - k * 0.32) / 0.95;
      if (age <= 0 || age >= 1) continue;
      const [cx, cy] = p(0, ROWS[0] + 0.1, 1.72);
      const r = on.wide * mix(0.5, 4.4, arrive(age));
      ink.beginPath();
      ink.ellipse(cx, cy, r, r * 0.8, 0, Math.PI * 0.14, Math.PI * 0.86);
      ink.strokeStyle = `rgb(255 226 140 / ${(1 - age ** 2).toFixed(3)})`;
      ink.lineWidth = line * mix(4.6, 2.2, age);
      ink.lineCap = 'round';
      ink.stroke();
    }
    // Backpacks, out of room after room like popcorn.
    const wears: readonly Ink[] = [
      [255, 122, 84],
      [150, 206, 128],
      [255, 205, 74],
      [255, 138, 160],
      [196, 158, 250],
      [255, 236, 204],
    ];
    for (let n = 0; n < 26; n++) {
      const i = n % 6;
      const s = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const away = t - starts(i) - 0.06 - Math.floor(n / 6) * 0.36 - 0.13 * chance(n, 41);
      const f = away / mix(0.95, 1.2, chance(n, 42));
      if (f <= 0 || f >= 1) continue;
      const x =
        s * ((OUT + HALL) / 2) + mix(-0.9, 0.9, chance(n, 43)) + mix(-0.5, 0.5, chance(n, 44)) * f;
      const y = (ROWS[row] ?? 0) + 1.1 + 0.4 * (chance(n, 45) - 0.5);
      const [px, py] = p(x, y, 0.75 + mix(2.1, 3.5, chance(n, 46)) * arc(f));
      drawPack(
        ink,
        [px, py],
        on.wide * 0.36,
        (chance(n, 47) - 0.5) * 1.2 + f * mix(-6, 6, chance(n, 48)),
        wears[n % 6] ?? EDGE,
        line * 0.85,
      );
    }
  });
  drawSnowfall(g, t, { count: 60, much: 0.6, wind: 20 });
}

/** A loudspeaker on the wall: its cone comes out with every ring it sends. */
function speaker(
  g: Pen,
  put: Put,
  [x, y, z]: readonly [number, number, number],
  m: number,
  line: number,
  t: number,
  news: number,
): void {
  const beat = t < news ? 0 : Math.exp(-((t - news) % 0.32) * 12);
  crate(g, put, [x - 0.62, x + 0.62, y, y + 0.24, z - 0.5, z + 0.5], {
    ink: [150, 142, 134],
    line,
  });
  const [cx, cy] = put(x, y + 0.26, z);
  gleam(g, [cx, cy], m * 1.5, [255, 226, 140], 0.25 + 0.3 * beat);
  for (const [r, color] of [
    [0.4 + 0.03 * beat, 'rgb(40 32 30)'],
    [0.27 + 0.05 * beat, 'rgb(92 82 76)'],
    [0.11 + 0.04 * beat, 'rgb(255 226 140)'],
  ] as const) {
    shape(g, ring([cx, cy], m * r, 0.94), color);
    g.strokeStyle = rgb(EDGE);
    draft(g, ring([cx, cy], m * r, 0.94), line * 0.7, { closed: true });
  }
}

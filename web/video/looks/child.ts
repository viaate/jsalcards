/**
 * A small person drawn in light: a round head with no face, a shirt, shorts, arms and legs, each a
 * dark form with one line around it. The joints are worked out in the round, so a person is right
 * from every side and in every pose.
 */
import type { Room } from './hen.ts';
import { clamp, smooth } from './look.ts';
import { blend, ink, mix, shape, spot, pen, through } from './stand.ts';
import type { G, RGB, V2 } from './stand.ts';

export interface Person {
  /** Where the feet are, in the room. */
  readonly x: number;
  readonly y: number;
  /** Pixels of the ground from the feet to the crown. */
  readonly size: number;
  /** Which way they face: 0 to the right, a quarter turn towards us. */
  readonly turn: number;
  /** 0 standing, 1 at a run; `step` is where the legs are in their round (radians). */
  readonly run?: number;
  readonly step?: number;
  /** 0 to 1: both arms up in the air. */
  readonly cheer?: number;
  /** Arms wide apart when they are up. */
  readonly wide?: number;
  /** How far off the ground, in their own height. */
  readonly hop?: number;
  /** 0 to 1: the knees drawn up, as at the top of a jump. */
  readonly tuck?: number;
  /** 1 flat on the back; 0.5 lying in a chair. */
  readonly lie?: number;
  /** One arm held up and forward, as on a kite's string. */
  readonly hold?: number;
  readonly shirt: RGB;
  readonly hair: 'cap' | 'tail' | 'short' | 'long';
  /** Which of the skins and the hairs. */
  readonly kind?: number;
  readonly light?: number;
}

type V3 = readonly [number, number, number];
/** The people are not all the same: skin, and hair. */
const SKINS: readonly RGB[] = [[244, 176, 124], [150, 86, 52], [214, 140, 92], [104, 60, 40]]; // prettier-ignore
const HAIRS: readonly RGB[] = [[120, 58, 24], [44, 24, 20], [196, 116, 36], [30, 18, 18]]; // prettier-ignore
const DARK: RGB = [22, 12, 8];

/** The joints, in the person's own height: right, front, up. */
function joints(p: Person): Record<string, V3> {
  const { run = 0, step = 0, cheer = 0, wide = 0.6, tuck = 0, lie = 0, hold = 0 } = p;
  const lean = 0.24 * run;
  const hip = mix(0.43, 0.415, run) - 0.04 * tuck;
  // A limb: from a joint, so long, at an angle from straight down, forward; and out to a side.
  const limb = (from: V3, long: number, ahead: number, out = 0): V3 => [
    from[0] + long * Math.sin(out),
    from[1] + long * Math.sin(ahead) * Math.cos(out),
    from[2] - long * Math.cos(ahead) * Math.cos(out),
  ];
  const joints: Record<string, V3> = {};
  const torso = (up: number): V3 => [0, Math.sin(lean) * up, hip + Math.cos(lean) * up];
  joints.waist = torso(0);
  joints.chest = torso(0.255);
  joints.neck = torso(0.3);
  joints.head = torso(0.425 + 0.01 * cheer);
  for (const [name, side] of [
    ['l', -1],
    ['r', 1],
  ] as const) {
    const swing = Math.sin(step + (side > 0 ? Math.PI : 0));
    const back = Math.cos(step + (side > 0 ? Math.PI : 0));
    const top: V3 = [side * 0.046, joints.waist[1], hip];
    const thigh = run * swing * 0.95 + tuck * (side > 0 ? 1.15 : 0.55) + 0.05 * run;
    const bend = run * (0.35 + 0.85 * Math.max(0, back)) + tuck * (side > 0 ? 1.7 : 1.35);
    const knee = limb(top, 0.205, thigh, side * (0.05 + 0.12 * tuck));
    const foot = limb(knee, 0.2, thigh - bend, side * 0.03);
    joints[`${name}hip`] = top;
    joints[`${name}knee`] = knee;
    joints[`${name}foot`] = foot;
    joints[`${name}toe`] = limb(foot, 0.062, thigh - bend + 1.35);
    const [cx, cy, cz] = joints.chest;
    const shoulder: V3 = [cx + side * 0.083, cy, cz - 0.012];
    const held = side > 0 ? hold : 0;
    const up = Math.max(cheer, held);
    const arm = mix(-run * swing * 0.95, held > cheer ? 2.25 : 2.95, up);
    const out = side * mix(0.2, held > cheer ? 0.1 : 0.2 + 0.55 * wide, up);
    const elbow = limb(shoulder, 0.145, arm, out);
    const fold = mix(0.35 + run * 1.15, held > cheer ? 0.35 : 0.1, up);
    joints[`${name}arm`] = shoulder;
    joints[`${name}elbow`] = elbow;
    joints[`${name}hand`] = limb(elbow, 0.135, arm + fold, out * mix(0.6, 1.05, up));
  }
  if (lie > 0) {
    // Down on the back: turned about the hips, the head behind, the legs ahead.
    const turned = (lie * Math.PI) / 2;
    const [c, s] = [Math.cos(turned), Math.sin(turned)];
    const [, wy, wz] = joints.waist;
    for (const [name, [x, y, z]] of Object.entries(joints)) {
      const [dy, dz] = [y - wy, z - wz];
      joints[name] = [x, wy + dy * c - dz * s, mix(wz, 0.075, lie) + dy * s + dz * c];
    }
  }
  return joints;
}

export function drawPerson(g: G, room: Room, person: Person): void {
  const { x, y, size, turn, hop = 0, light = 1, shirt, hair, lie = 0, kind = 0 } = person;
  if (light <= 0) return;
  const here = spot(room, x, y, size, turn, hop);
  const at = joints(person);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const of = (name: string): V3 => at[name] ?? [0, 0, 0];
  const put = (name: string): V2 => here.at(...of(name));
  const between_ = (a: string, b: string, k: number): V2 => {
    const [p, q] = [of(a), of(b)];
    return here.at(mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k));
  };
  /** How near a joint is to us, in the person's own height. */
  const near = (name: string): number => {
    const [r, f, u] = of(name);
    return (-r * c + f * s) * 0.88 + u * 0.12;
  };
  const { unit } = here;
  const w = Math.max(2, unit * 0.0145);
  const line = blend([255, 226, 180], shirt, 0.42);
  const skin = SKINS[kind % SKINS.length] ?? DARK;
  const cloth = blend(DARK, shirt, 0.86);
  const shorts = blend(DARK, blend(shirt, [120, 96, 110], 0.5), 0.5);
  g.save();
  g.globalAlpha *= light;
  g.lineCap = 'round';
  g.lineJoin = 'round';

  /** A piece of a body: from one round end to another, and what it is made of. */
  interface Piece {
    readonly a: V2;
    readonly b: V2;
    readonly ra: number;
    readonly rb: number;
    readonly inside: RGB;
  }
  const piece = ({ a, b, ra, rb }: Piece, more: number): void => {
    const [p, q] = [ra * unit + more, rb * unit + more];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    shape(g, [
      [a[0] + nx * p, a[1] + ny * p],
      [b[0] + nx * q, b[1] + ny * q],
      [b[0] - nx * q, b[1] - ny * q],
      [a[0] - nx * p, a[1] - ny * p],
    ]);
    g.fill();
    for (const [[px, py], r] of [
      [a, p],
      [b, q],
    ] as const) {
      g.beginPath();
      g.arc(px, py, r, 0, 7);
      g.fill();
    }
  };
  /** One line around all of them, and their dark insides with no line between. */
  const together = (pieces: readonly Piece[]): void => {
    g.fillStyle = ink(line);
    for (const one of pieces) piece(one, w);
    for (const one of pieces) {
      g.fillStyle = ink(one.inside);
      piece(one, 0.4);
    }
  };
  const leg = (n: 'l' | 'r'): Piece[] => [
    { a: put(`${n}knee`), b: put(`${n}foot`), ra: 0.03, rb: 0.022, inside: skin },
    { a: put(`${n}foot`), b: put(`${n}toe`), ra: 0.025, rb: 0.021, inside: cloth },
    { a: put(`${n}hip`), b: put(`${n}knee`), ra: 0.048, rb: 0.032, inside: skin },
    { a: put(`${n}hip`), b: between_(`${n}hip`, `${n}knee`, 0.62), ra: 0.052, rb: 0.05, inside: shorts },
  ]; // prettier-ignore
  const arm = (n: 'l' | 'r'): Piece[] => [
    { a: put(`${n}elbow`), b: put(`${n}hand`), ra: 0.023, rb: 0.021, inside: skin },
    { a: put(`${n}arm`), b: put(`${n}elbow`), ra: 0.032, rb: 0.024, inside: skin },
    { a: put(`${n}arm`), b: between_(`${n}arm`, `${n}elbow`, 0.62), ra: 0.038, rb: 0.037, inside: cloth },
  ]; // prettier-ignore
  const body: Piece[] = [
    { a: put('chest'), b: put('neck'), ra: 0.03, rb: 0.026, inside: skin },
    { a: put('neck'), b: put('head'), ra: 0.026, rb: 0.03, inside: skin },
    { a: put('larm'), b: put('rarm'), ra: 0.04, rb: 0.04, inside: cloth },
    { a: put('larm'), b: put('lhip'), ra: 0.04, rb: 0.052, inside: cloth },
    { a: put('rarm'), b: put('rhip'), ra: 0.04, rb: 0.052, inside: cloth },
    { a: put('lhip'), b: put('rhip'), ra: 0.052, rb: 0.052, inside: cloth },
    { a: put('chest'), b: put('waist'), ra: 0.08, rb: 0.07, inside: cloth },
  ];
  const skull: Piece = { a: put('head'), b: put('head'), ra: 0.115, rb: 0.115, inside: skin };
  const side = (n: 'l' | 'r'): number => near(`${n}arm`) - near('chest');
  // Seen from the side one arm and one leg are behind, and one arm is before the body.
  const [far, close] = side('l') < side('r') ? (['l', 'r'] as const) : (['r', 'l'] as const);
  const aside = Math.abs(side('l')) > 0.03 || lie > 0;
  const heads = lie > 0.8 ? [] : [skull];
  if (aside) {
    together(arm(far));
    together(leg(far));
    together([...leg(close), ...body, ...heads]);
  } else together([...arm('l'), ...arm('r'), ...leg('l'), ...leg('r'), ...body, ...heads]);
  // Where the shirt ends: one stroke.
  g.fillStyle = ink(line, 0.8);
  if (lie > 0.8) together([skull]);

  const [hx, hy] = put('head');
  const r = 0.115 * unit;
  const [neck, crown] = [put('chest'), put('head')];
  const lean = Math.atan2(crown[0] - neck[0], neck[1] - crown[1]);
  g.save();
  g.translate(hx, hy);
  g.rotate(lean);
  // The hair or the cap: it covers the crown, and the more of the head the more we are behind it.
  const tone: RGB = hair === 'cap' ? shirt : (HAIRS[kind % HAIRS.length] ?? DARK);
  const low = mix(-0.16, 0.62, smooth(0.5 - s * 0.62));
  const slope = 0.42 * c;
  const rim = (k: number): V2[] =>
    Array.from({ length: 25 }, (_, i): V2 => {
      const from = Math.PI - Math.asin(clamp((low + slope + 1) / 2) * 2 - 1);
      const to = Math.PI * 2 + Math.asin(clamp((low - slope + 1) / 2) * 2 - 1);
      const a = mix(from, to, i / 24);
      return [Math.cos(a) * r * k, Math.sin(a) * r * k];
    });
  const over = rim(1.07);
  const first: V2 = over[0] ?? [0, 0];
  const last: V2 = over.at(-1) ?? [0, 0];
  const fringe = through(
    [last, [mix(last[0], first[0], 0.4), mix(last[1], first[1], 0.4) - r * (hair === 'cap' ? 0.04 : 0.16)], first],
    false,
    6,
  ); // prettier-ignore
  if (hair === 'tail' || hair === 'long') {
    // Behind the head, or over it when we see her back.
    const swing = 0.4 * Math.sin((person.step ?? 0) * 2) * (person.run ?? 0) + hop * 1.6;
    const back = -c;
    const strand = (k: number): readonly V2[] =>
      through(
        [
          [back * r * 0.86, r * (hair === 'tail' ? -0.42 : -0.1)],
          [back * r * (1.55 + 0.1 * k), r * (-0.1 - swing + 0.2 * k)],
          [back * r * (1.62 + 0.12 * k) + (k - 0.5) * 0.24 * r, r * (0.95 - swing * 2.4)],
        ],
        false,
      );
    if (s < 0.75 || Math.abs(c) > 0.5) {
      g.fillStyle = ink(line);
      pen(g, strand(0.5), r * 0.62, { ends: 0.55 });
      g.fillStyle = ink(tone);
      pen(g, strand(0.5), r * 0.62 - w * 1.6, { ends: 0.55 });
    }
  }
  shape(g, [...over, ...fringe]);
  g.fillStyle = ink(hair === 'cap' ? blend(DARK, tone, 0.8) : tone);
  g.fill();
  g.strokeStyle = ink(line);
  g.lineWidth = w;
  g.stroke();
  if (hair === 'cap' && s > -0.5) {
    g.fillStyle = ink(blend(tone, [255, 236, 200], 0.35));
    const across = r * (0.5 + 0.55 * Math.max(0, s));
    const mid = c * r * 0.95;
    pen(
      g,
      through(
        [
          [mid - across, (low + slope * (mid - across > 0 ? -1 : 1) * 0.6) * r],
          [mid + c * r * 0.2, (low + 0.13 + 0.12 * Math.max(0, s)) * r],
          [mid + across, (low + slope * (mid + across > 0 ? -1 : 1) * 0.6) * r],
        ],
        false,
      ),
      w * 2.6,
      { ends: 0.35 },
    );
  }
  g.restore();
  if (aside) together(arm(close));
  g.restore();
}

/** Where a hand is in the picture: the one that holds a kite. */
export function handOf(room: Room, person: Person): V2 {
  const here = spot(room, person.x, person.y, person.size, person.turn, person.hop ?? 0);
  return here.at(...(joints(person).rhand ?? [0, 0, 0]));
}

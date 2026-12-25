/**
 * Eighty-five hens in a school, drawn in light: on the building first; then a man with a flashlight
 * reaches for a switch, and there are twelve in a ring; then the other seventy-three; three workers
 * herd them all through two doors, the last one late; a truck takes them over the city to a farm;
 * and their eggs go up and become the schools of the whole country.
 */
import { drawHen, eyesOf } from './hen.ts';
import type { Hen } from './hen.ts';
import { clamp, smooth } from './look.ts';
import { STRIDE, drawPerson, handsOf } from './person.ts';
import type { Person } from './person.ts';
import { pen, through } from './strokes.ts';
import { RIDER, SEATS, aboard, drawTruck, headlights } from './truck.ts';
import type { Truck } from './truck.ts';
import type { Frame, Play, Point, Seat, Set as Stand } from './play.ts';

const W = 1080;
const H = 1920;
const ALL = 85;
/** Into how many lights an egg goes. */
const SPARKS = 6;
const RING = 12;
/** Meters up the first street from where the truck starts. */
const ROLL = 130;
/** A person in the school, in the hens' own large measure. */
const TALL = 32;
/**
 * The truck's way: real streets from the school to the farm's lane, as the map has them
 * (OpenStreetMap), longitude and latitude.
 */
const STREETS: readonly (readonly [lon: number, lat: number])[] = [
  [-75.07056, 40.05477], [-75.06733, 40.05612], [-75.06637, 40.05626], [-75.05894, 40.05568],
  [-75.05396, 40.05497], [-75.05202, 40.05954], [-75.05122, 40.06707], [-75.05784, 40.07131],
  [-75.05586, 40.07325], [-75.05608, 40.07491], [-75.05465, 40.07627], [-75.0545, 40.07695],
  [-75.05386, 40.07756], [-75.05381, 40.07844], [-75.04968, 40.08252], [-75.05307, 40.08454],
  [-75.05647, 40.08907], [-75.05728, 40.08981], [-75.05834, 40.09015], [-75.0641, 40.09068],
  [-75.06614, 40.09242], [-75.07214, 40.08853],
]; // prettier-ignore
const onWorld = (lon: number, lat: number): Point => [
  (lon + 180) / 360,
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2,
];
/** Fox Chase Farm, on the world. */
const FARM = onWorld(-75.074, 40.0908);

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const glide = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
/** Quick to go, slow to come to rest. */
const arrive = (t: number): number => 1 - (1 - clamp(t)) ** 3;
/** A number from 0 to 1 that is always the same for `i` and `salt`. */
function chance(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const between = (i: number, salt: number, a: number, b: number): number =>
  mix(a, b, chance(i, salt));
const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/** A hen looks about in jerks: she holds, then her head is somewhere else. */
function glance(i: number, t: number, wide: number): number {
  const pace = between(i, 31, 0.55, 0.95);
  const at = t / pace + chance(i, 32) * 9;
  const n = Math.floor(at);
  const spot = (k: number): number => (chance(i * 131 + k, 33) - 0.5) * 2 * wide;
  return mix(spot(n), spot(n + 1), smooth((at - n - 0.72) / 0.28));
}
/** Now and then she pecks, twice. */
function pecks(i: number, t: number, often = 0.5): number {
  const pace = between(i, 41, 1.5, 2.6);
  const at = t / pace + chance(i, 42) * 5;
  const n = Math.floor(at);
  if (chance(i * 77 + n, 43) > often) return 0;
  const f = (at - n) * pace;
  const down = smooth(f / 0.2) * (1 - smooth((f - 0.95) / 0.25));
  return down * (1 - 0.35 * Math.max(0, Math.sin(clamp((f - 0.2) / 0.7) * Math.PI * 2)));
}

/** A hen where she is on the world, in meters of the story. */
interface Bird {
  readonly at: Point;
  /** Her size in meters. */
  readonly size: number;
  /** Which way she faces on the world (0 east, a quarter turn south). */
  readonly way: number;
  /** How high she stands, in meters. */
  readonly up?: number;
  readonly pose?: Partial<Hen>;
  /** How much of her is there, 1 when not given: less, and what is behind her shows through. */
  readonly there?: number;
}

export function chickens(set: Stand): Play {
  const { heart, hub, meter, axis, said } = set;
  /** A place so many meters east and south of another. */
  const from = ([x, y]: Point, east: number, south: number): Point => [
    x + east * meter,
    y + south * meter,
  ];
  const apart = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]) / meter;
  const deg = Math.PI / 180;

  const back = said('Philadelphia');
  const engineer = said('The building');
  /** His hand is at the switch, and the lamp comes on. */
  const light = said('light') - 0.1;
  const reach = said('turns');
  const twelve = said('twelve');
  const circle = said('in a circle') + 0.08;
  const more = said('And there');
  const herd = said('Workers');
  const canceled = said('Classes');
  const farm = said('And the hens');
  const word = said('eggs');
  const leave = said('Snowlight');
  /** The doors fall shut, one hen is late, and then the roof is on again and the light runs through it. */
  const shut = canceled - 0.22;
  const late = canceled + 0.3;
  const roofed = canceled + 0.42;
  const blue = canceled + 0.5;
  /** The truck leaves the school's door, and is at the farm. */
  const drives = farm - 0.02;
  const there = farm + 1.38;

  // ---- Where the camera is.
  const inBearing = axis + 32;
  const crowdBearing = axis + 58;
  const doorBearing = axis + 96;
  /** The bearing's own right and down, on the world. */
  const along = (bearing: number, right: number, down: number): [number, number] => {
    const [c, n] = [Math.cos(bearing * deg), Math.sin(bearing * deg)];
    return [right * c - down * n, right * n + down * c];
  };
  const middle = heart;
  /** Between the two doors. Their wall runs away from us, so those who go in are seen from their side. */
  const door: Point = from(hub, ...along(doorBearing, 62, -44));
  const doorFace = doorBearing + 38;
  interface Key extends Seat {
    readonly at: number;
    readonly long: number;
    readonly in: number;
    readonly turn: number;
  }
  const farmBearing = 342 + 360 * Math.round((doorBearing + 60 - 342) / 360);
  const first: Seat = { on: hub, x: 172, y: 400, zoom: 15.98, pitch: 58, bearing: axis - 44 };
  const keys: Key[] = [
    { at: -0.4, long: 2.4, on: hub, x: 172, y: 404, zoom: 16.08, pitch: 58, bearing: axis - 34, in: 0.03, turn: 4 },
    { at: back + 0.2, long: 0.6, on: middle, x: 180, y: 372, zoom: 16.7, pitch: 56, bearing: inBearing - 26, in: 0.1, turn: 3 },
    { at: engineer - 0.5, long: 1.7, on: middle, x: 210, y: 388, zoom: 17.54, pitch: 60, bearing: inBearing, in: 0.03, turn: 4 },
    { at: light + 0.45, long: 2.7, on: middle, x: 222, y: 398, zoom: 17.74, pitch: 57, bearing: inBearing + 5, in: 0, turn: 2 },
    { at: more - 0.15, long: 1.5, on: hub, x: 166, y: 398, zoom: 16.56, pitch: 55, bearing: crowdBearing, in: 0.04, turn: 5 },
    { at: herd - 0.35, long: 1.05, on: door, x: 226, y: 334, zoom: 17.1, pitch: 58, bearing: doorBearing, in: 0.03, turn: 1.5 },
    { at: canceled + 0.12, long: 0.95, on: hub, x: 176, y: 372, zoom: 16.2, pitch: 55, bearing: doorBearing + 34, in: -0.03, turn: 5 },
    { at: farm + 0.35, long: 0.35, on: FARM, x: 176, y: 392, zoom: 17.45, pitch: 66, bearing: farmBearing, in: 0.03, turn: 3 },
  ]; // prettier-ignore
  const stand = (t: number): Seat =>
    keys.reduce<Seat>((was, key) => {
      const share = glide((t - key.at) / key.long);
      if (share <= 0) return was;
      const held = Math.max(0, t - key.at);
      return {
        on: [mix(was.on[0], key.on[0], share), mix(was.on[1], key.on[1], share)],
        x: mix(was.x, key.x, share),
        y: mix(was.y, key.y, share),
        zoom: mix(was.zoom, key.zoom + key.in * held, share),
        pitch: mix(was.pitch, key.pitch, share),
        bearing: mix(was.bearing, key.bearing + key.turn * held, share),
      };
    }, first);

  // ---- Where the hens are.
  /** Places at least `gap` meters apart, `need` of them, near ones first: always the same. */
  const scatter = (
    need: number,
    around: Point,
    reach: number,
    gap: number,
    good: (at: Point) => boolean,
    taken: readonly Point[] = [],
    salt = 1,
  ): Point[] => {
    for (let least = gap; ; least *= 0.94) {
      const found: Point[] = [];
      for (let i = 0; i < 6000 && found.length < need; i++) {
        const a = chance(i, salt) * Math.PI * 2;
        const r = reach * Math.sqrt(chance(i, salt + 1)) * Math.min(1, 0.3 + i / 900);
        const at = from(around, r * Math.cos(a), r * Math.sin(a));
        if (!good(at)) continue;
        if (
          [...taken, ...found].some(
            (other) => apart(at, other) < least + (other === taken[0] ? gap * 0.25 : 0),
          )
        )
          continue;
        found.push(at);
      }
      if (found.length === need) return found;
    }
  };

  /** The cover: hens far larger than the school, on its roof and all around it. */
  const GIANT = 58;
  const onRoof = (at: Point): boolean =>
    [
      [0, 0],
      [8, 0],
      [-8, 0],
      [0, 8],
      [0, -8],
    ].every(([e = 0, s = 0]) => set.within(from(at, e, s)));
  const shown = first.bearing + 8;
  /** Those of the first picture, by hand: right and down of the school's middle, and their way. */
  const POSED: readonly (readonly [number, number, number, number, Partial<Hen>])[] = [
    [-30, 78, 50, 1.9, { look: -0.1, tilt: 0.25 }],
    [-84, -56, 14, 1, {}],
    [12, -58, 168, 0.95, { look: 0.5 }],
    [72, -8, 200, 1.05, { look: 0.8 }],
    [118, 78, 168, 1.15, { peck: 1 }],
    [-128, 66, 18, 1.1, {}],
    [138, -72, 165, 0.95, {}],
    [-150, -96, 8, 0.9, { peck: 1 }],
    [-108, 190, 14, 1.35, { peck: 1 }],
    [62, 176, 192, 1.35, { look: 0.3 }],
  ];
  const posed = POSED.map(([right, down]) => from(hub, ...along(shown, right, down)));
  const crowd = scatter(
    ALL - posed.length,
    from(hub, ...along(shown, 0, 60)),
    330,
    46,
    (at) => !set.within(at) || chance(Math.round(at[0] * 1e9) % 9973, 12) < 0.22,
    posed,
    11,
  );
  const cover: Bird[] = [...posed, ...crowd].map((at, i) => ({
    at,
    size: GIANT * (POSED[i]?.[3] ?? between(i, 51, 0.74, 0.94)),
    way: (POSED[i] === undefined ? between(i, 52, 0, 360) : POSED[i][2] + shown) * deg,
    up: onRoof(at) ? set.roof(at) : 0,
    pose: POSED[i]?.[4] ?? {},
  }));

  /** The ring, and the seventy-three through the school's rooms. */
  const LARGE = 14.5;
  const WIDE = 24;
  const ring = Array.from({ length: RING }, (_, i): { at: Point; way: number } => {
    const a = ((i + 0.5) / RING) * Math.PI * 2 + inBearing * deg;
    return {
      at: from(middle, WIDE * Math.cos(a), WIDE * Math.sin(a)),
      way: a + Math.PI,
    };
  });
  /** When each of them has heard him and looks at us: one after another, never in a row around. */
  const looksAt = (i: number): number => circle + 0.1 + 0.038 * ((i * 7) % RING);
  /** The one nearest to us. */
  const front = ring.reduce((best, { at }, i) => {
    const down = (p: Point): number =>
      (p[1] - middle[1]) * Math.cos(inBearing * deg) -
      (p[0] - middle[0]) * Math.sin(inBearing * deg);
    return down(at) > down(ring[best]?.at ?? middle) ? i : best;
  }, 0);
  const rest = scatter(
    ALL - RING,
    hub,
    190,
    17,
    (at) => set.within(at) && apart(at, middle) > WIDE + 11,
    ring.map(({ at }) => at),
    21,
  ).sort((a, b) => apart(a, middle) - apart(b, middle));
  const inside = [...ring, ...rest.map((at, i) => ({ at, way: between(i, 53, 0, Math.PI * 2) }))];
  /** The lamps: the first over the ring, then others, each over the hens nearest to it. */
  const lamps = scatter(
    7,
    hub,
    160,
    50,
    (at) => set.within(at) && apart(at, middle) > 50,
    [middle],
    71,
  ).sort((a, b) => apart(a, middle) - apart(b, middle));
  const lampAt = (i: number): number => more + 0.03 + i * 0.205;
  const lampOf = rest.map((at) =>
    lamps.reduce(
      (best, lamp, i) => (apart(at, lamp) < apart(at, lamps[best] ?? hub) ? i : best),
      0,
    ),
  );
  /** When each hen is first seen: one by one, after her lamp. */
  const seenAt = [
    ...ring.map((_, i) => light + 0.02 + 0.02 * ((i * 5) % RING)),
    ...rest.map((_, i) => lampAt(lampOf[i] ?? 0) + 0.04 + chance(i, 61) * 0.36),
  ];

  /** The two doors, by how far each is along their wall from its middle. */
  const DOOR = { wide: 27, high: 27, apart: 31 };
  /** How deep the room behind them is, as far as it is seen. */
  const ROOM = 19;
  const [outX, outY] = along(doorFace, 0, 1);
  const [sideX, sideY] = along(doorFace, 1, 0);
  /** A place before the doors: along their wall, and out from it. */
  const before = (right: number, out: number): Point =>
    from(door, sideX * right + outX * out, sideY * right + outY * out);
  const alongWall = ({ at }: { at: Point }): number =>
    ((at[0] - door[0]) * sideX + (at[1] - door[1]) * sideY) / meter;
  /** The one that comes last, by herself: she stands far out, before us. */
  const lateHen = inside.reduce((best, one, i) => {
    const spot = before(-34, 96);
    return i >= RING && apart(one.at, spot) < apart(inside[best]?.at ?? hub, spot) ? i : best;
  }, RING);
  /** Half of them to each door, those on its side; in each, three lanes, the near ones first. */
  const halves = inside
    .map((one, i) => ({ i, side: alongWall(one) }))
    .filter(({ i }) => i !== lateHen)
    .sort((a, b) => a.side - b.side)
    .map(({ i }, n, all) => ({ i, to: n < all.length / 2 ? -1 : 1 }));
  /** Meters a second in the lanes, and how far before the door these begin. */
  const PACE = 158;
  const LANE = 58;
  interface Run {
    readonly start: number;
    /** When she is in her lane, and when over the sill. */
    readonly lane: number;
    readonly sill: number;
    readonly points: readonly Point[];
    readonly far: readonly number[];
    readonly long: number;
  }
  const runOf = (at: Point, right: number, sill: number, soonest: number): Run => {
    const near = before(right, LANE);
    const swing = before(right, LANE + 0.45 * Math.min(90, apart(at, near)));
    const points: Point[] = Array.from({ length: 33 }, (_, k) => {
      const [u, v] = [k / 32, 1 - k / 32];
      const bend = (j: 0 | 1): number => v * v * at[j] + 2 * v * u * swing[j] + u * u * near[j];
      return [bend(0), bend(1)];
    });
    const far = [0];
    points.forEach((p, k) => {
      const last = points[k - 1];
      if (last !== undefined) far.push((far.at(-1) ?? 0) + apart(p, last));
    });
    points.push(before(right, 0), before(right, -60));
    const long = far.at(-1) ?? 1;
    far.push(long + LANE, long + LANE + 60);
    const lane = sill - LANE / PACE;
    // From standing she takes twice the time that way would take her at full speed.
    return { start: Math.max(soonest, lane - (1.7 * long) / PACE), lane, sill, points, far, long };
  };
  const runs: Run[] = [];
  for (const to of [-1, 1]) {
    halves
      .filter((one) => one.to === to)
      .map(({ i }) => {
        const at = inside[i]?.at ?? hub;
        return { i, at, far: apart(at, before(to * DOOR.apart, LANE)) };
      })
      .sort((a, b) => a.far - b.far)
      .forEach(({ i, at }, n, all) => {
        // Three lanes and no even step: in two even rows each comes to where the one before her was
        // two pictures ago, and the eye sees a row that shakes and not hens that run.
        const right = to * DOOR.apart + ((n % 3) - 1) * 8 + between(i, 65, -1.6, 1.6);
        const turn = (n + (to > 0 ? 0.5 : 0) + between(i, 66, -0.7, 0.7)) / all.length;
        const sill = mix(herd + 0.38, shut - 0.02, clamp(turn));
        runs[i] = runOf(at, right, sill, herd - 0.12 + chance(i, 64) * 0.16);
      });
  }
  runs[lateHen] = runOf(inside[lateHen]?.at ?? hub, -DOOR.apart + 1, late, herd + 0.95);
  /** Where a running hen is at `t`, how far she has come, and which way she goes. */
  const running = (
    i: number,
    t: number,
  ): { at: Point; way: number; gone: number; past: number; speed: number } => {
    const run = runs[i];
    if (run === undefined) return { at: hub, way: 0, gone: 0, past: 0, speed: 0 };
    const { start, lane, sill, points, far, long } = run;
    const span = lane - start;
    const u = clamp((t - start) / span);
    // From standing to the lane, there at its pace; then all go at one pace, one after another.
    const quick = Math.min((PACE * span) / long, 3);
    const gone =
      t >= lane
        ? long + (t - lane) * PACE
        : long * (u * u * (3 - 2 * u) + quick * (u * u * u - u * u));
    const s = Math.max(0, Math.min(gone, far.at(-1) ?? 1));
    let k = 0;
    while (k < far.length - 2 && (far[k + 1] ?? 0) < s) k++;
    const f = (s - (far[k] ?? 0)) / Math.max(1e-6, (far[k + 1] ?? 1) - (far[k] ?? 0));
    const [p, q] = [points[k] ?? hub, points[k + 1] ?? hub];
    return {
      at: [mix(p[0], q[0], f), mix(p[1], q[1], f)],
      way: Math.atan2(q[1] - p[1], q[0] - p[0]),
      gone,
      past: (t - sill) * PACE,
      speed: clamp((t - start) / 0.25),
    };
  };

  // ---- The people.
  /** Meters from the middle of the ring, as we stand before it. */
  const byRing = (right: number, down: number): Point =>
    from(middle, ...along(inBearing + 4, right, down));
  /** The switch is on the end of a wall at the edge of the room, clear of the ring; he stops at it. */
  const POST = { right: -35.5, down: 25 };
  const STOP = { right: -45.3, down: 27 };
  const comes = engineer - 0.55;
  const stands = reach - 0.12;
  const engineerAt = (t: number, { ground, bearing, scale }: Frame): Person => {
    // He walks in at one pace and slows to a stop.
    const u = clamp((t - comes) / (stands - comes));
    const way = 46 * (1 - (1 - u) ** 1.6);
    // He sees them, and goes back a step.
    const starts = smooth((t - light - 0.32) / 0.22);
    const [x, y] = ground(byRing(STOP.right - 46 + way - 2 * starts, STOP.down));
    const pace = Math.min(1, (1 - u) * 3) * (u > 0 ? 1 : 0);
    const out = smooth((t - reach + 0.02) / (light - reach));
    const back_ = smooth((t - light - 0.12) / 0.25);
    /** At last he scratches his head. */
    const puzzled = smooth((t - circle - 0.1) / 0.3);
    const rub = 0.02 * Math.sin(t * 15) * puzzled;
    const hang = [0.05, 0.16, 0.46] as const;
    const at = (
      a: readonly [number, number, number],
      b: readonly [number, number, number],
      k: number,
    ): [number, number, number] =>
      [0, 1, 2].map((j) => mix(a[j as 0], b[j as 0], k)) as [number, number, number];
    const press = out * (1 - back_);
    const left = at(at(hang, [0.315, 0.09, 0.735], press), [-0.02 + rub, 0.1, 1.0], puzzled);
    const torch: [number, number, number] = [0.21, -0.13, 0.55 + 0.012 * Math.sin(t * 9)];
    const right = at(torch, [0.12, -0.17, 0.49], starts);
    return {
      x,
      y,
      size: TALL * scale,
      turn: (inBearing + 4) * deg - bearing,
      step: ((way - 46) / (TALL * STRIDE)) * Math.PI * 2 - 0.35,
      walk: pace,
      lean: 0.06 * pace - 0.13 * starts * (1 - puzzled * 0.6) + 0.05 * press,
      look: -0.25 * starts,
      left: pace > 0.6 && press < 0.01 ? null : left,
      right,
      wears: 'cap',
      light: mix(0.62, 1, lampOn(t)),
    };
  };
  /** The workers: where each comes in and where each ends, before the doors. */
  const WORKERS = [
    { from: [-122, 84], to: [-66, 24], phase: 0 },
    { from: [-52, 150], to: [20, 74], phase: 2.1 },
    { from: [48, 170], to: [55, 52], phase: 4 },
  ] as const;
  const workerAt = (i: number, t: number, { ground, scale }: Frame): Person | null => {
    const one = WORKERS[i];
    if (one === undefined) return null;
    const enters = herd - 0.12 + i * 0.09;
    if (t < enters) return null;
    const [[fr, fo], [tr, to]] = [one.from, one.to];
    const long = Math.hypot(tr - fr, to - fo);
    const u = clamp((t - enters) / (shut - 0.05 - enters));
    // In with a run, then on behind the last of the hens.
    const s = 0.42 * (1 - (1 - u) ** 2.4) + 0.58 * u * u * (3 - 2 * u);
    const [x, y] = ground(before(mix(fr, tr, s), mix(fo, to, s)));
    const [ax, ay] = ground(before(tr, to));
    const [bx, by] = ground(before(fr, fo));
    const way = Math.atan2(ay - by, ax - bx);
    const wave = (side: number): number => 0.035 * Math.sin(t * 13 + one.phase + side);
    const open_ = smooth((t - enters) / 0.2);
    const runs_ = Math.min(1, (1 - u) * 5);
    // Then they stand there, and wipe their foreheads.
    const done = smooth((t - late - 0.02) / 0.22);
    const arm = (side: 1 | -1): [number, number, number] => [
      mix(0.1, 0.14, open_) + wave(side * 2) * 0.6,
      side * mix(mix(0.2, 0.44, open_), side > 0 ? 0.13 : 0.2, done),
      mix(mix(0.5, 0.73, open_) + wave(side), side > 0 ? 0.93 : 0.5, done),
    ];
    return {
      x,
      y,
      size: TALL * scale,
      turn: way,
      step: ((s * long) / (TALL * STRIDE)) * Math.PI * 2 + one.phase,
      walk: runs_,
      lean: 0.12 * runs_,
      left: arm(1),
      right: arm(-1),
      wears: 'vest',
    };
  };

  // ---- The farm.
  const onFarm = (right: number, down: number): Point =>
    from(FARM, ...along(farmBearing + 4, right, down));
  /** The hens nearest to us, by hand; each lays. The first six come in the truck. */
  const LAYERS: readonly (readonly [number, number, number, Partial<Hen>])[] = [
    [-16, 20, 20, { sit: 1 }],
    [20, 28, 165, { sit: 1, look: 0.6 }],
    [2, -6, 30, {}],
    [39, 2, 190, { peck: 1 }],
    [-46, 22, 10, { peck: 1 }],
    [-13, 58, 5, {}],
    [40, 62, 200, { sit: 1 }],
  ];
  /** Her egg is the first: she stands nearest to us, and lifts herself as it comes. */
  const FIRST = 5;
  const layers = LAYERS.map(([right, down]) => onFarm(right, down));
  const farmhouse = onFarm(30, -52);
  /** The truck's way, smooth at its corners, into the yard. */
  const YARD = onFarm(-30, -20);
  const [gate, bend] = [onWorld(...(STREETS[0] ?? [0, 0])), onWorld(...(STREETS[1] ?? [0, 0]))];
  /** Up the first street, before the school. */
  const before_ = (meters: number): Point => {
    const k = meters / apart(gate, bend);
    return [mix(gate[0], bend[0], -k), mix(gate[1], bend[1], -k)];
  };
  const road = ((): { points: Point[]; far: number[]; long: number } => {
    let points: Point[] = [
      before_(ROLL),
      ...STREETS.map(([lon, lat]) => onWorld(lon, lat)),
      onFarm(118, 150),
      onFarm(84, 30),
      onFarm(34, -14),
      YARD,
    ];
    for (let pass = 0; pass < 4; pass++) {
      points = [
        points[0] ?? FARM,
        ...points.slice(0, -1).flatMap((a, i): Point[] => {
          const b = points[i + 1] ?? a;
          return [0.25, 0.75].map((k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)]);
        }),
        points.at(-1) ?? FARM,
      ];
    }
    const far = [0];
    points.forEach((p, k) => {
      const last = points[k - 1];
      if (last !== undefined) far.push((far.at(-1) ?? 0) + apart(p, last));
    });
    return { points, far, long: far.at(-1) ?? 1 };
  })();
  const onRoad = (meters: number): Point => {
    const s = Math.max(0, Math.min(road.long, meters));
    let k = 0;
    while (k < road.far.length - 2 && (road.far[k + 1] ?? 0) < s) k++;
    const f =
      (s - (road.far[k] ?? 0)) / Math.max(1e-6, (road.far[k + 1] ?? 1) - (road.far[k] ?? 0));
    const [p, q] = [road.points[k] ?? FARM, road.points[k + 1] ?? FARM];
    return [mix(p[0], q[0], f), mix(p[1], q[1], f)];
  };
  /** The same way for the camera: without its corners, so it does not swing with them. */
  const calmRoad = (meters: number): Point => {
    const all = Array.from({ length: 25 }, (_, k): readonly [Point, number] => {
      const off = (k - 12) / 12;
      return [onRoad(meters + off * 700), Math.exp(-3 * off * off)];
    });
    const whole = all.reduce((sum, [, much]) => sum + much, 0);
    const mean = (j: 0 | 1): number => all.reduce((sum, [at, much]) => sum + at[j] * much, 0);
    return [mean(0) / whole, mean(1) / whole];
  };
  const lane = Array.from({ length: 24 }, (_, k) => onRoad(road.long - k * 12));
  const grazing = scatter(
    ALL - layers.length,
    onFarm(0, -40),
    330,
    27,
    (at) => {
      // Not in the barn, nor right before the lens.
      const [e, s] = [(at[0] - FARM[0]) / meter, (at[1] - FARM[1]) / meter];
      const [c, n] = [Math.cos((farmBearing + 4) * deg), Math.sin((farmBearing + 4) * deg)];
      const [right, down] = [e * c + s * n, -e * n + s * c];
      return (
        down < 104 &&
        down > -80 &&
        !(Math.abs(right - 30) < 46 && down < -36) &&
        // Nor in the truck's way.
        lane.every((spot) => apart(at, spot) > 23)
      );
    },
    layers,
    81,
  );
  /** How far the truck has come. */
  const driven = (t: number): number => {
    const u = glide((t - drives) / (there - drives));
    // It rolls up to the school, then off over the city, and slow into the yard.
    return mix(Math.max(0, t - blue - 0.05) * 52, road.long, u);
  };
  /** The camera: from key to key, but over the city it goes with the truck. */
  const seat = (t: number): Seat => {
    const still = stand(t);
    const go = glide((t - drives + 0.12) / 0.42) * (1 - glide((t - there + 0.2) / 0.4));
    if (go <= 0) return still;
    const out = glide((t - drives + 0.1) / 0.66) * (1 - glide((t - there + 0.74) / 0.92));
    const turned = glide((t - drives) / (there - drives));
    // Before the truck and after it the camera stands at the school, then at the farm.
    const home = t < (drives + there) / 2;
    const near = stand(home ? Math.min(t, farm + 0.35) : Math.max(t, farm + 0.71));
    const [was, will] = [stand(Math.min(t, farm + 0.35)), stand(Math.max(t, farm + 0.71))];
    const at = calmRoad(driven(t));
    const corner = onRoad(driven(t));
    // Near the ground it is on the truck itself.
    const tight = 1 - out;
    const on: Point = [mix(at[0], corner[0], tight), mix(at[1], corner[1], tight)];
    return {
      on: [mix(near.on[0], on[0], go), mix(near.on[1], on[1], go)],
      x: mix(near.x, 180, go),
      y: mix(near.y, 384, go),
      zoom: mix(near.zoom, 13.25, out),
      pitch: mix(near.pitch, 50, out),
      bearing: mix(was.bearing, will.bearing, turned),
    };
  };
  /** When each of the six in it gets off. */
  const hopsAt = [2, 4, 1, 5, 3, 0].map((k) => there - 0.08 + 0.065 * k);
  /** When each of the others stands on the field, the near ones first: from nothing to whole. */
  const RISES = 0.2;
  const nearTo = grazing
    .map((at, i) => ({ i, far: apart(at, onFarm(6, 60)) }))
    .sort((a, b) => a.far - b.far)
    .reduce<number[]>((ranks, { i }, n) => {
      ranks[i] = n;
      return ranks;
    }, []);
  const standsAt = (i: number): number => there - 0.02 + 0.55 * ((nearTo[i] ?? 0) / grazing.length);
  const layerAt = (i: number): number => hopsAt[i] ?? there;
  /** The truck, as long in the picture whether the camera is near or far. */
  const truckAt = (t: number, { ground, scale, bearing }: Frame): Truck => {
    const s = driven(t);
    const [x, y] = ground(onRoad(s));
    // In the yard it is 46 m long, large as the hens are.
    const size =
      mix(Math.max(58, Math.min(700, 84 / scale)), 46, smooth((t - there + 0.5) / 0.5)) * scale;
    const span = size / scale;
    // It turns with the street a little before and after it, so a corner is no jerk: and more so
    // over the city, where it goes from bend to bend in a few frames.
    const reaches = span * mix(1.4, 3, smooth((span - 58) / 240));
    const [a, b] = [onRoad(s - reaches), onRoad(s + reaches)];
    const parked = smooth((s - road.long + 160) / 150);
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const home = (farmBearing + 164) * deg;
    const off = hopsAt.map((when) => t > when);
    return {
      x,
      y,
      size,
      turn: heading + wrap(home - heading) * parked - bearing,
      roll: (s / span) * 6,
      light: smooth((t - blue - 0.2) / 0.35) * (1 - smooth((t - leave - 0.22) / 0.42)),
      riders: SEATS.map((_, i) =>
        off[i] === true
          ? null
          : {
              turn:
                heading +
                wrap(home - heading) * parked -
                bearing +
                (i === 3 ? 2.6 : glance(i, 0, 0.8)),
              look: glance(i + 700, t * 1.4, 0.9),
              hop: 0.05 * Math.abs(Math.sin(t * 17 + i * 1.9)) * (1 - parked),
            },
      ),
    };
  };
  /** Each egg: beside its hen, and when it is laid. */
  const laid = [...layers, ...grazing]
    .map((at, i): { right: number; down: number; ready: number; first: boolean } => {
      const [e, d] = [(at[0] - FARM[0]) / meter, (at[1] - FARM[1]) / meter];
      const [c, n] = [Math.cos((farmBearing + 4) * deg), Math.sin((farmBearing + 4) * deg)];
      const ready =
        i < layers.length ? layerAt(i) + 0.44 : standsAt(i - layers.length) + RISES + 0.1;
      return { right: e * c + d * n, down: -e * n + d * c, ready, first: i === FIRST };
    })
    .filter(({ right, down }) => Math.abs(right) < 62 && down > -40 && down < 90)
    .flatMap(({ right, down, ready, first: hers }, n) =>
      [0, 1].map((k) => ({
        at: onFarm(right + (k === 0 ? -1 : 1) * between(n * 2 + k, 91, 7, 12), down + 7.5 + k * 2),
        rank: hers && k === 0 ? -9 : chance(n * 2 + k, 92) + k * 0.6,
        ready,
      })),
    )
    .sort((a, b) => a.rank - b.rank)
    // On the word, the first; then one after another, and none before its hen is there.
    .map(({ at, ready }, i, all) => ({
      at,
      i,
      when: i === 0 ? word : Math.max(ready, word + 0.1 + (i / all.length) * 0.72),
    }));
  /**
   * The schools the eggs become: real ones, over the whole country, each a little away from the
   * others and from those that turn blue at the end.
   */
  const homes = ((): Point[] => {
    const [west, north] = onWorld(-124.5, 49.2);
    const [east, south] = onWorld(-67, 25);
    const need = laid.length * SPARKS;
    const wide = 1 / 700;
    const near = (list: readonly Point[], [x, y]: Point, least: number): boolean =>
      list.some(([ox, oy]) => Math.hypot(x - ox, y - oy) < least);
    const found: Point[] = [];
    for (let i = 0; found.length < need; i++) {
      const n = Math.floor(chance(i, 95) * (set.schools.length / 2));
      const at: Point = [set.schools[n * 2] ?? 0, set.schools[n * 2 + 1] ?? 0];
      if (at[0] < west || at[0] > east || at[1] < north || at[1] > south) continue;
      // After many tries they may stand closer: the list is always filled.
      if (near(found, at, wide * 0.999 ** i) || near(set.closed, at, wide * 0.6 * 0.999 ** i))
        continue;
      found.push(at);
    }
    return found;
  })();

  // ---- The canvases the light is drawn on.
  const canvas = (w: number, h: number): OffscreenCanvasRenderingContext2D => {
    const g = new OffscreenCanvas(w, h).getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    g.imageSmoothingQuality = 'high';
    return g;
  };
  const ink = canvas(W, H);
  const soft = canvas(W / 4, H / 4);
  const wideGlow = canvas(W / 4, H / 4);
  /** Lays the ink on the picture, and the light it throws around it. */
  const shine = (g: CanvasRenderingContext2D, much = 1): void => {
    for (const [layer, blur, tone] of [
      [soft, 1.6, 1.4],
      [wideGlow, 7, 1.6],
    ] as const) {
      layer.clearRect(0, 0, W / 4, H / 4);
      layer.filter = `blur(${String(blur)}px) saturate(${String(tone)})`;
      layer.drawImage(ink.canvas, 0, 0, W / 4, H / 4);
      layer.filter = 'none';
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.drawImage(ink.canvas, 0, 0);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.55 * much;
    g.drawImage(soft.canvas, 0, 0, W, H);
    g.globalAlpha = 0.42 * much;
    g.drawImage(wideGlow.canvas, 0, 0, W, H);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };

  /** Draws hens, and what stands among them, the far ones first. */
  const flock = (
    frame: Frame,
    birds: readonly Bird[],
    among: readonly { readonly y: number; readonly draw: () => void }[] = [],
  ): void => {
    const { room, ground, scale, bearing } = frame;
    const hens = birds.map(({ at, size, way, up = 0, pose = {}, there: much = 1 }) => {
      const [x, y] = ground(at);
      const hen: Hen = {
        x,
        y,
        size: size * scale,
        turn: way - bearing,
        ...pose,
        hop: (pose.hop ?? 0) + up / size,
      };
      return {
        y,
        draw: (): void => {
          const [px, py] = room.cast(x, y, 0);
          const reach = hen.size * 4.5;
          if (px < -reach || px > W + reach || py < -reach || py > H + reach) return;
          ink.globalAlpha = much;
          drawHen(ink, room, hen);
          ink.globalAlpha = 1;
        },
      };
    });
    [...hens, ...among]
      .sort((a, b) => a.y - b.y)
      .forEach((one) => {
        one.draw();
      });
  };
  /** Which way is towards us, for a hen that faces `way`: her head's turn. */
  const toUs = (way: number, bearing: number): number =>
    Math.max(-2.5, Math.min(2.5, wrap(way - bearing - Math.PI / 2)));

  type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const COLD = '223 241 255';
  const WARM = '255 238 212';

  /** A pool of lamp light on the floor, `wide` meters across from its middle, and its cone. */
  const pool = (
    { g, room, ground, scale }: Frame,
    at: Point,
    wide: number,
    high: number,
    much: number,
    cone: number,
    tiles = cone,
    floor?: Path2D,
  ): void => {
    if (much <= 0.004) return;
    const [x, y] = ground(at);
    const rim = Array.from({ length: 72 }, (_, k) => {
      const a = (k / 72) * Math.PI * 2;
      return room.cast(x + wide * scale * Math.cos(a), y + wide * scale * Math.sin(a), 0);
    });
    const [, cy] = room.cast(x, y, 0);
    const xs = rim.map(([px]) => px);
    const ys = rim.map(([, py]) => py);
    const rx = (Math.max(...xs) - Math.min(...xs)) / 2;
    const ry = (Math.max(...ys) - Math.min(...ys)) / 2;
    const [mx, my] = [
      (Math.max(...xs) + Math.min(...xs)) / 2,
      (Math.max(...ys) + Math.min(...ys)) / 2,
    ];
    g.save();
    if (floor !== undefined) g.clip(floor, 'evenodd');
    g.globalCompositeOperation = 'lighter';
    // On the floor: whole to its rim, with a soft edge.
    g.save();
    g.translate(mx, my);
    g.scale(rx, ry);
    const lies = g.createRadialGradient(0, (cy - my) / ry, 0, 0, 0, 1.22);
    lies.addColorStop(0, `rgb(${COLD} / ${(0.4 * much).toFixed(3)})`);
    lies.addColorStop(0.5, `rgb(170 210 238 / ${(0.25 * much).toFixed(3)})`);
    lies.addColorStop(0.79, `rgb(140 196 232 / ${(0.17 * much).toFixed(3)})`);
    lies.addColorStop(0.845, `rgb(127 190 230 / ${(0.05 * much).toFixed(3)})`);
    lies.addColorStop(1, 'rgb(127 190 230 / 0)');
    g.fillStyle = lies;
    g.fillRect(-1.3, -1.3, 2.6, 2.6);
    g.restore();
    // The floor's tiles, where the light lies.
    g.save();
    g.beginPath();
    rim.forEach(([px, py], k) => {
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.closePath();
    g.clip();
    g.strokeStyle = `rgb(${COLD} / ${(0.17 * much * tiles).toFixed(3)})`;
    g.lineWidth = 1.6;
    const tile = 7;
    const [c, n] = [Math.cos(axis * deg), Math.sin(axis * deg)];
    g.beginPath();
    for (let k = -Math.ceil(wide / tile); k <= wide / tile; k++) {
      for (const [ax, ay, bx, by] of [
        [k * tile, -wide, k * tile, wide],
        [-wide, k * tile, wide, k * tile],
      ] as const) {
        const [p, q] = [
          ground(from(at, ax * c - ay * n, ax * n + ay * c)),
          ground(from(at, bx * c - by * n, bx * n + by * c)),
        ];
        const [px, py] = room.cast(p[0], p[1], 0);
        const [qx, qy] = room.cast(q[0], q[1], 0);
        g.moveTo(px, py);
        g.lineTo(qx, qy);
      }
    }
    g.stroke();
    g.restore();
    if (cone > 0.01) {
      // The cone: from the lamp's mouth to both sides of the pool.
      const [lx, ly] = room.cast(x, y, high * scale);
      const mouth = 3.4 * scale * 3;
      const left = rim.reduce((a, b) => (b[0] < a[0] ? b : a));
      const air = g.createLinearGradient(0, ly, 0, my + ry);
      air.addColorStop(0, `rgb(${COLD} / ${(0.34 * much * cone).toFixed(3)})`);
      air.addColorStop(0.35, `rgb(190 224 246 / ${(0.13 * much * cone).toFixed(3)})`);
      air.addColorStop(1, `rgb(160 208 238 / ${(0.02 * much * cone).toFixed(3)})`);
      g.fillStyle = air;
      g.beginPath();
      g.moveTo(lx - mouth, ly);
      g.lineTo(left[0], left[1]);
      g.ellipse(mx, my, rx, ry, 0, Math.PI, 0, true);
      g.lineTo(lx + mouth, ly);
      g.closePath();
      g.fill();
    }
    g.restore();
  };

  /** The lamp itself, a few lines: its cord, its shade, its bulb. */
  const lamp = (
    g: G,
    { room, ground, scale }: Frame,
    at: Point,
    high: number,
    on: number,
    seen: number,
  ): void => {
    const [x, y] = ground(at);
    const p = (r: number, up: number): readonly [number, number] => {
      const [px, py] = room.cast(x + r * scale, y, (high + up) * scale);
      return [px, py];
    };
    const w = Math.max(2, scale * 1.1);
    g.fillStyle = `rgb(${COLD} / ${(seen * mix(0.4, 0.95, on)).toFixed(3)})`;
    pen(g, [p(0, 60), p(0, 6)], w * 0.7, { ends: 0, even: true });
    pen(
      g,
      through(
        [p(-6.4, 0), p(-5.4, 2.6), p(-2.6, 4.9), p(0, 5.6), p(2.6, 4.9), p(5.4, 2.6), p(6.4, 0)],
        false,
      ),
      w,
      { ends: 0 },
    );
    pen(g, through([p(-6.4, 0), p(0, -1.1), p(6.4, 0)], false), w * 0.8, { ends: 0 });
    if (on > 0.01) {
      const [bx, by] = p(0, -0.6);
      const r = 4.2 * scale * 3;
      const bulb = g.createRadialGradient(bx, by, 0, bx, by, r);
      bulb.addColorStop(0, `rgb(255 255 255 / ${on.toFixed(3)})`);
      bulb.addColorStop(0.25, `rgb(${COLD} / ${(0.75 * on).toFixed(3)})`);
      bulb.addColorStop(1, `rgb(${COLD} / 0)`);
      g.fillStyle = bulb;
      g.fillRect(bx - r, by - r, r * 2, r * 2);
    }
  };

  /** The tube takes one breath, then it is on. */
  /** The lamp comes on once and stays: fast, and never a flicker. */
  const lampOn = (t: number): number => smooth((t - light) / 0.17);

  /** A lit surface standing up at the door's place: right and up, in meters, to the picture. */
  const doorway =
    ({ room, ground, scale }: Frame) =>
    (right: number, up: number, out = 0): readonly [number, number] => {
      const [x, y] = ground(from(door, sideX * right + outX * out, sideY * right + outY * out));
      const [px, py] = room.cast(x, y, up * scale);
      return [px, py];
    };

  const outline = (g: G, points: readonly (readonly [number, number])[]): void => {
    g.beginPath();
    points.forEach(([x, y], i) => {
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
  };

  /** How far each door stands open: they fall shut behind the hens, and one opens once more. */
  const doorOpen = (which: -1 | 1, t: number): number => {
    const falls = 1 - smooth((t - shut + (which > 0 ? 0.05 : 0)) / 0.2);
    if (which > 0) return falls;
    const gap = smooth((t - late + 0.32) / 0.2) * (1 - smooth((t - late - 0.09) / 0.13));
    return Math.max(falls, 0.96 * gap);
  };
  type At = (right: number, up: number, out?: number) => readonly [number, number];
  const holeOf = (at: At, which: -1 | 1): (readonly [number, number])[] => {
    const { wide, high } = DOOR;
    const x = which * DOOR.apart;
    return [
      at(x - wide / 2, 0),
      at(x - wide / 2, high),
      at(x + wide / 2, high),
      at(x + wide / 2, 0),
    ];
  };
  /** The wall with its two doors; `within` draws who is behind the one on that side. */
  const drawDoors = (frame: Frame, seen: number, within: (which: -1 | 1) => void): void => {
    const at = doorway(frame);
    const { wide, high } = DOOR;
    const w = frame.scale * 2;
    const [END, TOP] = [84, 39];
    const [lx, ly] = at(-END, 0);
    const [rx, ry] = at(END, 0);
    const across = (color: string, much: number): CanvasGradient => {
      const fade = ink.createLinearGradient(lx, ly, rx, ry);
      for (const [stop, a] of [
        [0, 0],
        [0.2, 1],
        [0.8, 1],
        [1, 0],
      ] as const)
        fade.addColorStop(stop, `rgb(${color} / ${(a * much * seen).toFixed(3)})`);
      return fade;
    };
    ink.fillStyle = across('8 16 23', 0.94);
    outline(ink, [at(-END, 0), at(-END, TOP), at(END, TOP), at(END, 0)]);
    ink.fill();
    ink.fillStyle = across('120 138 152', 0.13);
    ink.fill();
    ink.fillStyle = across('176 198 212', 0.6);
    pen(ink, [at(-END, TOP), at(END, TOP)], w * 0.55, { ends: 0, even: true });
    for (const [a, b] of [
      [-END, -DOOR.apart - wide / 2],
      [-DOOR.apart + wide / 2, DOOR.apart - wide / 2],
      [DOOR.apart + wide / 2, END],
    ] as const)
      pen(ink, [at(a, 0), at(b, 0)], w * 0.55, { ends: 0, even: true });
    for (const which of [-1, 1] as const) {
      const open = doorOpen(which, frame.t);
      const hole = holeOf(at, which);
      const x = which * DOOR.apart;
      ink.save();
      outline(ink, hole);
      ink.clip();
      const [, top] = at(x, high);
      const [, low] = at(x, 0);
      const inner = ink.createLinearGradient(0, top, 0, low);
      inner.addColorStop(0, `rgb(236 200 150 / ${(0.5 * seen).toFixed(3)})`);
      inner.addColorStop(1, `rgb(255 226 184 / ${(0.62 * seen).toFixed(3)})`);
      ink.fillStyle = inner;
      ink.fillRect(0, 0, W, H);
      // The room's floor, so that they run on something: tiles, as far as its back wall.
      const [fl, fr] = [x - 44, x + 44];
      outline(ink, [at(fl, 0), at(fr, 0), at(fr, 0, -ROOM), at(fl, 0, -ROOM)]);
      ink.fillStyle = `rgb(120 88 58 / ${(0.72 * seen).toFixed(3)})`;
      ink.fill();
      ink.fillStyle = `rgb(255 224 180 / ${(0.5 * seen).toFixed(3)})`;
      pen(ink, [at(fl, 0, -ROOM), at(fr, 0, -ROOM)], w * 0.5, { ends: 0, even: true });
      for (const out of [ROOM / 3, (2 * ROOM) / 3])
        pen(ink, [at(fl, 0, -out), at(fr, 0, -out)], w * 0.22, { ends: 0, even: true });
      for (let k = -4; k <= 4; k++)
        pen(ink, [at(x + k * 8, 0), at(x + k * 8, 0, -ROOM)], w * 0.22, { ends: 0, even: true });
      ink.restore();
      // The frame first: the door swings before it.
      ink.fillStyle = `rgb(${COLD} / ${seen.toFixed(3)})`;
      pen(ink, hole, w, { ends: 0, even: true });
      within(which);
      // The door itself, on its hinges at the far side of the hole.
      const turn = (1 - open) * Math.PI + open * 0.3;
      const [hinge, tip, out] = [
        x + wide / 2,
        x + wide / 2 + wide * Math.cos(turn),
        wide * Math.sin(turn),
      ];
      const leaf = [at(hinge, 0), at(hinge, high), at(tip, high, out), at(tip, 0, out)];
      outline(ink, leaf);
      ink.fillStyle = `rgb(9 17 24 / ${seen.toFixed(3)})`;
      ink.fill();
      ink.fillStyle = `rgb(127 190 230 / ${(0.16 * seen).toFixed(3)})`;
      ink.fill();
      ink.fillStyle = `rgb(${COLD} / ${seen.toFixed(3)})`;
      pen(ink, [...leaf, ...leaf.slice(0, 1)], w * 0.75, { ends: 0, even: true });
      const knob = (k: number): number => mix(hinge, tip, k);
      const [kx, ky] = at(knob(0.84), high * 0.47, out * 0.84);
      ink.beginPath();
      ink.arc(kx, ky, w * 0.9, 0, 7);
      ink.fill();
    }
    // Their sign.
    const [mx, my] = at(8, TOP + 9);
    const [sw, sh] = [43 * frame.scale * 3, 10.6 * frame.scale * 3];
    ink.save();
    ink.translate(mx - sw / 2, my - sh / 2);
    ink.globalAlpha = seen;
    ink.fillStyle = '#0a1016';
    ink.strokeStyle = `rgb(${COLD})`;
    ink.lineWidth = w * 0.4;
    ink.beginPath();
    ink.roundRect(0, 0, sw, sh, sh * 0.2);
    ink.fill();
    ink.stroke();
    ink.fillStyle = '#f5fbff';
    ink.font = `600 ${(sh * 0.66).toFixed(1)}px 'Geist Variable'`;
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.fillText('Bathrooms', sw / 2, sh * 0.53);
    ink.restore();
  };

  /** The light the open doors throw on the floor before them. */
  const spill = (frame: Frame, seen: number): void => {
    const { g } = frame;
    const at = doorway(frame);
    for (const which of [-1, 1] as const) {
      const much = seen * doorOpen(which, frame.t);
      if (much <= 0.004) continue;
      const x = which * DOOR.apart;
      const [ax, ay] = at(x, 0);
      const [bx, by] = at(x, 0, 62);
      g.save();
      g.globalCompositeOperation = 'lighter';
      const fall = g.createLinearGradient(ax, ay, bx, by);
      fall.addColorStop(0, `rgb(${WARM} / ${(0.4 * much).toFixed(3)})`);
      fall.addColorStop(0.4, `rgb(232 206 168 / ${(0.12 * much).toFixed(3)})`);
      fall.addColorStop(1, 'rgb(232 206 168 / 0)');
      g.fillStyle = fall;
      outline(g, [
        at(x - DOOR.wide / 2, 0),
        at(x - 26, 0, 62),
        at(x + 26, 0, 62),
        at(x + DOOR.wide / 2, 0),
      ]);
      g.fill();
      g.restore();
    }
  };

  /** The light of his flashlight: from his hand to a round patch of the floor before him. */
  const beam = (frame: Frame, who: Person, much: number): void => {
    if (much <= 0.004) return;
    const { g, room, ground, scale, t } = frame;
    const [hx, hy, up] = handsOf(room, who).right;
    const [ax, ay] = room.cast(hx + 0.1 * who.size, hy, up);
    const [fx, fy] = ground(
      byRing(
        STOP.right + 33,
        STOP.down - 9 + 5 * Math.sin(t * 2.4) - 26 * smooth((t - reach + 0.6) / 0.5),
      ),
    );
    const [px, py] = [Math.min(fx, hx + 46 * scale), fy];
    const rim = Array.from({ length: 40 }, (_, k) => {
      const a = (k / 40) * Math.PI * 2;
      return room.cast(px + 11 * scale * Math.cos(a), py + 11 * scale * Math.sin(a), 0);
    });
    const [cx, cy] = room.cast(px, py, 0);
    const [left, right] = [Math.min(...rim.map(([x]) => x)), Math.max(...rim.map(([x]) => x))];
    const [top, low] = [Math.min(...rim.map(([, y]) => y)), Math.max(...rim.map(([, y]) => y))];
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.save();
    g.translate(cx, cy);
    g.scale((right - left) / 2, (low - top) / 2);
    const lies = g.createRadialGradient(0, 0, 0, 0, 0, 1.25);
    lies.addColorStop(0, `rgb(255 240 206 / ${(0.42 * much).toFixed(3)})`);
    lies.addColorStop(0.66, `rgb(255 226 176 / ${(0.24 * much).toFixed(3)})`);
    lies.addColorStop(1, 'rgb(255 214 150 / 0)');
    g.fillStyle = lies;
    g.fillRect(-1.3, -1.3, 2.6, 2.6);
    g.restore();
    const air = g.createLinearGradient(ax, ay, cx, cy);
    air.addColorStop(0, `rgb(255 240 206 / ${(0.5 * much).toFixed(3)})`);
    air.addColorStop(0.45, `rgb(255 232 190 / ${(0.15 * much).toFixed(3)})`);
    air.addColorStop(0.94, 'rgb(255 226 176 / 0)');
    g.fillStyle = air;
    // The two lines from his hand that touch the patch.
    const angles = rim.map(([x, y]) => Math.atan2(y - ay, x - ax));
    const from_ = rim[angles.indexOf(Math.min(...angles))] ?? [cx, cy];
    const to_ = rim[angles.indexOf(Math.max(...angles))] ?? [cx, cy];
    outline(g, [
      [ax, ay],
      [from_[0], from_[1]],
      [to_[0], to_[1]],
    ]);
    g.fill();
    g.restore();
  };
  /** The flashlight in his hand. */
  const torch = (frame: Frame, who: Person, much: number): void => {
    const [x, y, up] = handsOf(frame.room, who).right;
    const [c, n] = [Math.cos(who.turn), Math.sin(who.turn)];
    const at = (f: number): readonly [number, number] => {
      const [px, py] = frame.room.cast(
        x + c * f * who.size,
        y + n * f * who.size,
        up - 0.12 * f * who.size,
      );
      return [px, py];
    };
    ink.fillStyle = `rgb(255 236 200 / ${much.toFixed(3)})`;
    pen(ink, [at(-0.03), at(0.09)], who.size * 0.11, { ends: 0, even: true });
    pen(ink, [at(0.085), at(0.115)], who.size * 0.17, { ends: 0, even: true });
  };
  /** The switch: the end of a wall, a plate on it, a lever that goes over. */
  const drawSwitch = ({ room, ground, scale }: Frame, seen: number, on: number): void => {
    if (seen <= 0) return;
    const p = (right: number, up: number): readonly [number, number] => {
      const [x, y] = ground(byRing(POST.right + right, POST.down));
      const [px, py] = room.cast(x, y, up * scale);
      return [px, py];
    };
    const w = Math.max(2, scale * 0.8);
    const cold = (a: number): string => `rgb(${COLD} / ${(a * seen).toFixed(3)})`;
    const wall = [p(-4.6, 0), p(-4.6, 36), p(4.6, 36), p(4.6, 0)];
    outline(ink, wall);
    ink.fillStyle = `rgb(9 15 21 / ${(0.94 * seen).toFixed(3)})`;
    ink.fill();
    ink.fillStyle = `rgb(96 134 160 / ${(mix(0.1, 0.24, on) * seen).toFixed(3)})`;
    ink.fill();
    ink.fillStyle = `rgb(140 200 236 / ${(mix(0.3, 0.62, on) * seen).toFixed(3)})`;
    pen(ink, [...wall, ...wall.slice(0, 1)], w * 0.8, { ends: 0, even: true });
    const plate = [p(-2.7, 19), p(-2.7, 28), p(2.7, 28), p(2.7, 19)];
    outline(ink, plate);
    ink.fillStyle = `rgb(12 18 24 / ${seen.toFixed(3)})`;
    ink.fill();
    ink.fillStyle = cold(mix(0.6, 1, on));
    pen(ink, [...plate, ...plate.slice(0, 1)], w, { ends: 0, even: true });
    ink.fillStyle = `rgb(255 214 140 / ${seen.toFixed(3)})`;
    pen(ink, [p(0, 23.5), p(-1.6, mix(26.2, 20.8, on))], w * 2, { ends: 0, even: true });
  };

  /** The barn, its fence and the furrows of the field: a dozen lines. */
  const barn = (frame: Frame, drawn: number, seen: number): void => {
    const { room, ground, scale } = frame;
    const [bc, bn] = [Math.cos((farmBearing + 22) * deg), Math.sin((farmBearing + 22) * deg)];
    const p = (right: number, back_: number, up: number): readonly [number, number] => {
      const [x, y] = ground(from(farmhouse, right * bc + back_ * bn, right * bn - back_ * bc));
      const [px, py] = room.cast(x, y, up * scale);
      return [px, py];
    };
    const w = scale * 1.5;
    const front = [
      [-20, 0],
      [-20, 17],
      [-14, 27],
      [0, 33.5],
      [14, 27],
      [20, 17],
      [20, 0],
    ] as const;
    const deep = 46;
    const g = ink;
    const body = [...front.map(([r, u]) => p(r, 0, u))];
    // The far gable first, its roof, then the front over them.
    g.fillStyle = `rgb(5 7 10 / ${seen.toFixed(3)})`;
    front.forEach(([r, u], i) => {
      const [nr, nu] = front[(i + 1) % front.length] ?? [r, u];
      outline(g, [p(r, 0, u), p(nr, 0, nu), p(nr, deep, nu), p(r, deep, u)]);
      g.fill();
    });
    const red = (a: number): string => `rgb(255 104 74 / ${(a * seen).toFixed(3)})`;
    g.fillStyle = red(0.75);
    const sideOn = p(20, deep, 0)[0] > p(20, 0, 0)[0] ? 1 : -1;
    const to = (from_: number): number => clamp((drawn - from_) / 0.4);
    const roofs =
      sideOn > 0
        ? [
            [0, 33.5],
            [14, 27],
            [20, 17],
            [20, 0],
          ]
        : [
            [0, 33.5],
            [-14, 27],
            [-20, 17],
            [-20, 0],
          ];
    for (const [r = 0, u = 0] of roofs)
      pen(g, [p(r, 0, u), p(r, deep, u)], w * 0.7, { to: to(0.35), ends: 0, even: true });
    pen(
      g,
      roofs.map(([r = 0, u = 0]) => p(r, deep, u)),
      w * 0.7,
      { to: to(0.55), ends: 0, even: true },
    );
    const other = roofs.slice(1, 3).map(([r = 0, u = 0]) => [-r, u] as const);
    for (const [r, u] of other)
      pen(g, [p(r, 0, u), p(r, deep, u)], w * 0.5, { to: to(0.35), ends: 0, even: true });
    pen(g, [p(0, deep, 33.5), ...other.map(([r, u]) => p(r, deep, u))], w * 0.5, {
      to: to(0.55),
      ends: 0,
      even: true,
    });
    outline(g, body);
    g.fillStyle = `rgb(8 7 9 / ${seen.toFixed(3)})`;
    g.fill();
    g.fillStyle = red(0.075);
    g.fill();
    g.fillStyle = red(1);
    pen(g, [...body, ...body.slice(0, 1)], w, { to: to(0), ends: 0, even: true });
    pen(g, [p(-20, 0, 17), p(20, 0, 17)], w * 0.6, { to: to(0.3), ends: 0, even: true });
    // Its door, with the crossed boards every barn has, and the hay loft's window.
    g.fillStyle = `rgb(255 214 190 / ${seen.toFixed(3)})`;
    pen(g, [p(-9, 0, 0), p(-9, 0, 14), p(9, 0, 14), p(9, 0, 0)], w * 0.8, {
      to: to(0.35),
      ends: 0,
      even: true,
    });
    for (const s of [-1, 1]) {
      pen(g, [p(0, 0, 0), p(0, 0, 14)], w * 0.6, { to: to(0.45), ends: 0, even: true });
      pen(g, [p(s * 9, 0, 0), p(0, 0, 14)], w * 0.5, { to: to(0.5), ends: 0, even: true });
      pen(g, [p(0, 0, 0), p(s * 9, 0, 14)], w * 0.5, { to: to(0.5), ends: 0, even: true });
    }
    pen(
      g,
      [p(-3.6, 0, 20), p(-3.6, 0, 26), p(3.6, 0, 26), p(3.6, 0, 20), p(-3.6, 0, 20)],
      w * 0.6,
      { to: to(0.55), ends: 0, even: true },
    );
  };
  const field = (frame: Frame, drawn: number, seen: number): void => {
    const { room, ground, scale } = frame;
    const p = (right: number, down: number, up = 0): readonly [number, number] => {
      const [x, y] = ground(onFarm(right, down));
      const [px, py] = room.cast(x, y, up * scale);
      return [px, py];
    };
    const w = scale * 1.1;
    // The field: a breath of green light on the ground, brightest in the yard.
    const { g } = frame;
    const [mx, my] = p(6, 10);
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.translate(mx, my);
    g.scale(1, 0.62);
    const lawn = g.createRadialGradient(0, 0, 0, 0, 0, 900);
    lawn.addColorStop(0, `rgb(62 128 92 / ${(0.34 * seen).toFixed(3)})`);
    lawn.addColorStop(0.5, `rgb(40 96 84 / ${(0.2 * seen).toFixed(3)})`);
    lawn.addColorStop(1, 'rgb(30 70 70 / 0)');
    g.fillStyle = lawn;
    g.fillRect(-1000, -1000, 2000, 3000);
    g.restore();
    // The fence behind, from one side of the picture to the other.
    ink.fillStyle = `rgb(200 226 240 / ${(0.55 * seen).toFixed(3)})`;
    for (let k = -14; k <= 14; k++) {
      const x = k * 14;
      const here = clamp(drawn * 1.6 - (k + 14) / 40);
      pen(ink, [p(x, -46), p(x, -46, 9 * here)], w * 0.9, { ends: 0, even: true });
      if (here > 0) {
        for (const up of [3.4, 6.8])
          pen(ink, [p(x - 14, -46, up), p(x, -46, up)], w * 0.6, { to: here, ends: 0, even: true });
      }
    }
    // Grass: small strokes, a few together.
    ink.fillStyle = `rgb(120 214 150 / ${(0.55 * seen).toFixed(3)})`;
    for (let i = 0; i < 90; i++) {
      const [right, down] = [between(i, 101, -120, 120), between(i, 102, -40, 105)];
      const here = clamp(drawn * 2 - chance(i, 103));
      if (here <= 0) continue;
      const bow = Math.sin(frame.t * 1.7 + right * 0.05 + down * 0.03) * 0.5;
      for (const lean of [-1.5, 0.1, 1.7]) {
        const h = between(i, 104, 2.6, 4.4) * here;
        pen(
          ink,
          through(
            [
              p(right + lean * 0.4, down),
              p(right + lean * 0.8 + bow * 0.3, down, h * 0.6),
              p(right + lean * 1.5 + bow, down, h),
            ],
            false,
            3,
          ),
          w * 0.6,
          { ends: 0.6 },
        );
      }
    }
  };

  /** The place on the world of a point of the room's floor. */
  const unground = ({ ground, scale, bearing }: Frame, [x, y]: Point): Point => {
    const [zx, zy] = ground(FARM);
    const [dx, dy] = [(x - zx) / scale, (y - zy) / scale];
    const [c, n] = [Math.cos(bearing), Math.sin(bearing)];
    return from(FARM, dx * c - dy * n, dx * n + dy * c);
  };
  /** The light the truck leaves on the streets behind it. */
  const trail = ({ room, ground }: Frame, t: number): void => {
    const s = driven(t);
    const fade = smooth((t - drives) / 0.15) * (1 - smooth((t - there + 0.3) / 0.5));
    if (fade <= 0) return;
    const long = Math.min(s, 3600);
    const spots = Array.from({ length: 121 }, (_, k): readonly [number, number, number] => {
      // Close together behind the truck, where the bends are large in the picture.
      const [x, y] = ground(onRoad(s - long * (1 - k / 120) ** 2.2));
      return room.cast(x, y, 0);
    });
    ink.lineCap = 'round';
    for (const [wide, much] of [
      [15, 0.2],
      [5, 0.95],
    ] as const) {
      for (let k = 1; k < spots.length; k++) {
        const [a, b] = [spots[k - 1], spots[k]];
        if (a === undefined || b === undefined || a[2] < 2 || b[2] < 2) continue;
        ink.strokeStyle = `rgb(255 208 128 / ${(much * fade * (k / 120) ** 1.6).toFixed(3)})`;
        ink.lineWidth = wide;
        ink.beginPath();
        ink.moveTo(a[0], a[1]);
        ink.lineTo(b[0], b[1]);
        ink.stroke();
      }
    }
    ink.lineCap = 'butt';
  };
  /** The sun comes up over the city: gold and rose from the right, never behind the words. */
  const morning = ({ g }: Frame, much: number): void => {
    if (much <= 0.004) return;
    const [w, h] = [W / 4, H / 4];
    wideGlow.clearRect(0, 0, w, h);
    const sky = wideGlow.createRadialGradient(w * 1.08, h * 0.4, 0, w * 1.08, h * 0.4, w * 1.65);
    sky.addColorStop(0, 'rgb(255 176 96 / 0.62)');
    sky.addColorStop(0.28, 'rgb(240 120 84 / 0.34)');
    sky.addColorStop(0.62, 'rgb(150 72 96 / 0.16)');
    sky.addColorStop(1, 'rgb(60 40 80 / 0)');
    wideGlow.fillStyle = sky;
    wideGlow.fillRect(0, 0, w, h);
    wideGlow.globalCompositeOperation = 'destination-in';
    const under = wideGlow.createLinearGradient(0, h * 0.31, 0, h * 0.44);
    under.addColorStop(0, 'rgb(0 0 0 / 0)');
    under.addColorStop(1, 'rgb(0 0 0 / 1)');
    wideGlow.fillStyle = under;
    wideGlow.fillRect(0, 0, w, h);
    wideGlow.globalCompositeOperation = 'source-over';
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = much;
    g.drawImage(wideGlow.canvas, 0, 0, W, H);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };

  /** One egg: its line, and the light in it. */
  const egg = (
    g: G,
    x: number,
    y: number,
    r: number,
    much: number,
    line_: number,
    /** 0 an egg's own warm light, 1 the gray-white of a school. */
    school = 0,
  ): void => {
    if (much <= 0 || r <= 0) return;
    g.save();
    g.translate(x, y);
    g.rotate(0.22);
    g.fillStyle = `rgb(6 4 5 / ${much.toFixed(3)})`;
    const shell = (k: number): void => {
      g.beginPath();
      g.moveTo(0, -1.32 * r * k);
      g.bezierCurveTo(
        0.78 * r * k,
        -1.32 * r * k,
        1.02 * r * k,
        -0.28 * r * k,
        1.0 * r * k,
        0.12 * r * k,
      );
      g.bezierCurveTo(0.96 * r * k, 0.72 * r * k, 0.52 * r * k, 1.0 * r * k, 0, 1.0 * r * k);
      g.bezierCurveTo(
        -0.52 * r * k,
        1.0 * r * k,
        -0.96 * r * k,
        0.72 * r * k,
        -1.0 * r * k,
        0.12 * r * k,
      );
      g.bezierCurveTo(-1.02 * r * k, -0.28 * r * k, -0.78 * r * k, -1.32 * r * k, 0, -1.32 * r * k);
      g.closePath();
    };
    shell(1);
    const inner = g.createRadialGradient(-0.2 * r, -0.4 * r, 0, 0, 0, 1.35 * r);
    // A small one is all light; a near one has a shaded side.
    const big = clamp((r - 6) / 12);
    const tone = (warm: readonly number[], cool: readonly number[]): string =>
      warm.map((v, k) => Math.round(mix(v, cool[k] ?? v, school))).join(' ');
    inner.addColorStop(
      0,
      `rgb(${tone([255, 240, 218], [240, 243, 246])} / ${(mix(1, 0.86, big) * much).toFixed(3)})`,
    );
    inner.addColorStop(
      0.5,
      `rgb(${tone([244, 204, 160], [214, 218, 222])} / ${(mix(1, 0.6, big) * much).toFixed(3)})`,
    );
    inner.addColorStop(
      1,
      `rgb(${tone([190, 112, 62], [150, 154, 158])} / ${(mix(0.8, 0.42, big) * much).toFixed(3)})`,
    );
    if (r > 6) g.fill();
    g.fillStyle = inner;
    g.fill();
    if (line_ > 0) {
      g.strokeStyle = `rgb(255 226 186 / ${(line_ * much).toFixed(3)})`;
      g.lineWidth = Math.max(1.4, r * 0.14);
      g.stroke();
    }
    g.restore();
  };

  const clear = (): void => {
    ink.globalAlpha = 1;
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, W, H);
  };
  /** Nothing stands behind the words: the ink goes out towards the top. */
  const underWords = (low: number, high: number): void => {
    ink.globalCompositeOperation = 'destination-out';
    const fade = ink.createLinearGradient(0, high * 3, 0, low * 3);
    fade.addColorStop(0, 'rgb(0 0 0 / 1)');
    fade.addColorStop(1, 'rgb(0 0 0 / 0)');
    ink.fillStyle = fade;
    ink.fillRect(0, 0, W, low * 3);
    ink.globalCompositeOperation = 'source-over';
  };

  const draw = (frame: Frame): void => {
    const { t, g, bearing, room, ground, scale } = frame;

    if (t < back + 0.8) {
      // The cover, and the hens that keep coming.
      const gone = 1 - smooth((t - back + 0.05) / 0.45);
      if (gone <= 0) return;
      clear();
      flock(
        frame,
        cover.flatMap((bird, i) => {
          const rank = i - posed.length;
          const comes = rank < 0 ? -9 : 0.35 + (rank / (ALL - posed.length)) ** 0.8 * 2.3;
          const drawn = clamp((t - comes) / 0.55);
          if (drawn <= 0) return [];
          const { look = 0, peck = 0, tilt = 0 } = bird.pose ?? {};
          const wakes = smooth((t - 0.15) / 0.5);
          return [
            {
              ...bird,
              pose: {
                drawn,
                light: gone,
                look: look + glance(i, t, 0.8) * (rank < 0 ? wakes : 1),
                peck:
                  rank < 0
                    ? mix(peck, pecks(i, t), smooth((t - 0.5 - chance(i, 5)) / 0.4))
                    : pecks(i, t),
                tilt,
              },
            },
          ];
        }),
      );
      underWords(262, 232);
      shine(g, 1);
      return;
    }

    if (t > engineer - 0.6 && t < roofed + 0.25) {
      const on = lampOn(t);
      const near = smooth((t - engineer + 0.3) / 0.9);
      const leaving = 1 - smooth((t - herd + 0.2) / 0.7);
      const gone = 1 - smooth((t - roofed) / 0.24);
      const HIGH = 37;
      const room_ = 1 - smooth((t - more) / 0.9);
      if (on > 0) {
        pool(
          frame,
          middle,
          WIDE + 12,
          HIGH,
          on * mix(0.55, 1, leaving) * gone,
          mix(0.25, 1, room_) * leaving,
        );
        const floor = t > more ? frame.floor() : undefined;
        lamps.forEach((at, i) => {
          const a = t - lampAt(i);
          pool(
            frame,
            at,
            44,
            HIGH,
            smooth(a / 0.14) * mix(0.55, 0.95, leaving) * gone,
            0,
            0.9 * leaving,
            floor,
          );
        });
      }
      const doorOn = smooth((t - herd + 0.15) / 0.45) * gone;
      if (doorOn > 0) spill(frame, doorOn);
      const his = engineerAt(t, frame);
      const dim = 1 - lampOn(t);
      const showsHim = smooth((t - comes) / 0.3);
      beam(frame, his, dim * showsHim);
      clear();

      // As the camera comes near again they are drawn smaller, so they are as large in the picture.
      const grow =
        mix(1, 1.22, smooth((t - more) / 1.2)) * mix(1, 0.62, smooth((t - herd + 0.25) / 0.8));
      const birds = inside.flatMap(({ at, way }, i): (Bird & { past: number })[] => {
        const seen = i < RING ? 0.4 + (t - (seenAt[i] ?? 0)) / 0.45 : (t - (seenAt[i] ?? 0)) / 0.45;
        if (i < RING && t < (seenAt[i] ?? 0)) return [];
        if (seen <= 0) return [];
        const go = running(i, t);
        // Two steps into the room she is gone in its light, before she is high in the door.
        if (go.past > ROOM) return [];
        const size = LARGE * grow * between(i, 54, 0.94, 1.06);
        if (go.gone <= 0) {
          // Not quite straight at us: from a little aside a hen is all comb and beak.
          const aside =
            0.3 *
            (Math.cos(way - bearing) > 0 || i % 2 === 0 ? 1 : -1) *
            (Math.cos(way - bearing) < -0.2 ? -1 : 1);
          const us = Math.max(-2.5, Math.min(2.5, wrap(way - bearing - Math.PI / 2 + aside)));
          const turnAt = i < RING ? looksAt(i) : herd - 0.3 + chance(i, 55) * 0.15;
          const turned = arrive((t - turnAt) / 0.16);
          // Then the one nearest to us tips her head: well?
          const well =
            i === front ? smooth((t - circle - 0.72) / 0.14) * (1 - smooth((t - more) / 0.2)) : 0;
          const calm = i < RING ? 1 - smooth((t - more - 0.6) / 0.5) : 0;
          const idle = glance(i, t, i < RING ? 0.35 : 0.9);
          return [
            {
              at,
              way,
              size,
              past: -1,
              pose: {
                drawn: clamp(seen),
                look:
                  i < RING
                    ? mix(idle, mix(idle, us, Math.max(calm, 0)), turned)
                    : mix(idle, us * 0.5, turned),
                // As he counts them, each hops, one after another around the ring.
                hop:
                  i < RING
                    ? 0.24 * Math.sin(Math.PI * clamp((t - twelve - 0.02 - i * 0.065) / 0.22)) +
                      0.1 * Math.sin(Math.PI * clamp((t - turnAt) / 0.2))
                    : 0,
                tilt: i < RING ? mix(turned * calm * (chance(i, 56) - 0.5) * 1.6, 1.25, well) : 0,
                peck: i < RING ? (1 - turned) * pecks(i, t, 0.35) : pecks(i, t, 0.4) * (1 - turned),
              },
            },
          ];
        }
        // She turns into her way as she starts.
        const facing = way + wrap(go.way - way) * smooth(go.gone / 22);
        const stride = go.gone / (size * 0.62) + chance(i, 57) * 6.3;
        return [
          {
            at: go.at,
            way: facing,
            size,
            past: go.past,
            there: 1 - smooth((go.past - 6) / (ROOM - 6)),
            pose: {
              run: go.speed,
              step: stride * Math.PI,
              hop: 0.085 * go.speed * Math.abs(Math.sin(stride * Math.PI)),
              light: 1,
            },
          },
        ];
      });
      const lampSeen = near * room_ * (1 - smooth((t - more - 0.1) / 0.6));
      const people = [
        ...(showsHim > 0 ? [{ ...his, light: (his.light ?? 1) * showsHim }] : []),
        ...WORKERS.flatMap((_, i) => workerAt(i, t, frame) ?? []),
      ];
      const among = [
        ...people.map((who) => ({
          y: who.y,
          draw: (): void => {
            drawPerson(ink, room, who);
            if (who.wears === 'cap') torch(frame, who, showsHim);
          },
        })),
        {
          y: ground(byRing(POST.right, POST.down))[1],
          draw: (): void => {
            drawSwitch(frame, near * room_, smooth((t - light + 0.02) / 0.07));
          },
        },
        {
          y: ground(middle)[1],
          draw: (): void => {
            if (lampSeen > 0) lamp(ink, frame, middle, HIGH, on, lampSeen);
          },
        },
      ];
      const outside = birds.filter(({ past }) => past <= 0);
      if (doorOn > 0) {
        const at = doorway(frame);
        const beyond = (one: Bird): boolean =>
          ((one.at[0] - door[0]) * outX + (one.at[1] - door[1]) * outY) / meter < -0.5;
        flock(frame, outside.filter(beyond));
        drawDoors(frame, doorOn, (which) => {
          const own = birds.filter(
            (one) => one.past > 0 && Math.abs(alongWall(one) - which * DOOR.apart) < DOOR.wide / 2,
          );
          // Whole behind the sill she is seen through the door only; on it, before the wall as well.
          const hole = holeOf(at, which);
          const [, , corner, foot] = hole;
          if (corner === undefined || foot === undefined) return;
          for (const [inside_, clip] of [
            [true, hole],
            [false, [[0, H], [0, 0], [corner[0], 0], corner, foot, [foot[0], H]] as const],
          ] as const) {
            ink.save();
            outline(ink, clip);
            ink.clip();
            flock(
              frame,
              own.filter(({ past, size }) => past > size * 0.55 === inside_),
            );
            ink.restore();
          }
        });
        flock(
          frame,
          outside.filter((one) => !beyond(one)),
          among,
        );
      } else flock(frame, outside, among);

      // Before the lamp: twelve pairs of eyes.
      const dark = 1 - smooth((t - light - 0.1) / 0.3);
      if (dark > 0 && t < light + 0.4) {
        ring.forEach(({ at, way }, i) => {
          const [x, y] = ground(at);
          const wakes = engineer + 0.35 + 0.075 * ((i * 5) % RING);
          const age = t - wakes;
          if (age <= 0) return;
          // Two blinks at most, never two hens together.
          const shut = [0.55 + chance(i, 71) * 0.5].reduce(
            (s, b) => s * (1 - Math.exp(-(((age - b) / 0.05) ** 2))),
            1,
          );
          const lids = smooth(age / 0.12) * shut * dark;
          const pose: Hen = {
            x,
            y,
            size: LARGE * scale,
            turn: way - bearing,
            look: toUs(way, bearing) * 0.9,
          };
          for (const eye of eyesOf(room, pose)) {
            const r = eye.r * 2.1;
            ink.fillStyle = `rgb(255 214 140 / ${(eye.open * Math.min(1, lids * 1.4)).toFixed(3)})`;
            ink.beginPath();
            ink.ellipse(eye.x, eye.y, r, r * Math.max(0.05, lids), 0, 0, 7);
            ink.fill();
            const halo = ink.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, r * 4);
            halo.addColorStop(0, `rgb(255 170 80 / ${(0.45 * eye.open * lids).toFixed(3)})`);
            halo.addColorStop(1, 'rgb(255 170 80 / 0)');
            ink.fillStyle = halo;
            ink.fillRect(eye.x - r * 4, eye.y - r * 4, r * 8, r * 8);
          }
        });
      }
      // As each looks at us, the lamp is in her eyes.
      if (t > circle && t < more + 0.8) {
        ring.forEach(({ at, way }, i) => {
          const age = t - looksAt(i) - 0.06;
          if (age <= 0) return;
          const [x, y] = ground(at);
          const much = smooth(age / 0.08) * (0.3 + 0.7 * Math.exp(-age * 3)) * room_;
          const size = LARGE * grow * between(i, 54, 0.94, 1.06) * scale;
          const pose: Hen = { x, y, size, turn: way - bearing, look: toUs(way, bearing) };
          for (const eye of eyesOf(room, pose)) {
            const r = eye.r * 5;
            const gleam = ink.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, r);
            gleam.addColorStop(0, `rgb(255 236 190 / ${(0.95 * eye.open * much).toFixed(3)})`);
            gleam.addColorStop(0.3, `rgb(255 214 140 / ${(0.5 * eye.open * much).toFixed(3)})`);
            gleam.addColorStop(1, 'rgb(255 190 110 / 0)');
            ink.fillStyle = gleam;
            ink.fillRect(eye.x - r, eye.y - r, r * 2, r * 2);
          }
        });
      }
      ink.globalAlpha = 1;
      if (gone < 1) {
        ink.globalCompositeOperation = 'destination-in';
        ink.fillStyle = `rgb(0 0 0 / ${gone.toFixed(3)})`;
        ink.fillRect(0, 0, W, H);
        ink.globalCompositeOperation = 'source-over';
      }
      underWords(212, 196);
      shine(g);
      return;
    }

    if (t > blue + 0.05) {
      const here = smooth((t - there + 0.55) / 0.4);
      const gone = 1 - smooth((t - leave - 0.22) / 0.42);
      morning(frame, smooth((t - farm - 0.15) / 1.3) * gone);
      const truck = truckAt(t, frame);
      if (t < there + 0.3)
        headlights(g, room, {
          ...truck,
          light: truck.light * (1 - smooth((t - there + 0.2) / 0.5)),
        });
      clear();
      trail(frame, t);
      const clutch = laid.flatMap(({ at, when, i }) => {
        const age = t - when;
        if (age <= 0) return [];
        const pop = arrive(age / 0.2) * (1 + 0.3 * Math.sin(clamp(age / 0.36) * Math.PI));
        const [x, y] = ground(at);
        const [px, py] = room.cast(x, y, 2.1 * scale);
        const go = clamp((t - leave - 0.1 - chance(i, 96) * 0.3) / 1.6);
        // Every egg goes up and out as a few lights, each to a school of its own: to the place that
        // has in the picture of the whole country. The camera is still on its way there: at the last
        // they are where their schools are now, so none stands in the sea.
        const lands = smooth((t - leave - 1.36) / 0.22);
        const goal = (n: number): Point => {
          const home = homes[n] ?? heart;
          const last = set.country(home, t);
          const [hx, hy] = ground(home);
          const [sx, sy] = room.cast(hx, hy, 0);
          return [mix(last[0], sx, lands), mix(last[1], sy, lands)];
        };
        const r = Math.max(2.1 * scale * 3 * pop, mix(0, 9, smooth(go * 4)));
        return [
          {
            y,
            draw: (): void => {
              for (let k = SPARKS - 1; k >= 0; k -= 1) {
                if (k > 0 && go <= 0) continue;
                const [sx, sy] = goal(i * SPARKS + k);
                const u = clamp(go * (1 + 0.12 * chance(i * SPARKS + k, 97)));
                const far = mix(glide(u), 1 - (1 - u) ** 2.4, 0.7);
                egg(
                  ink,
                  mix(px, sx, far),
                  mix(py, sy, far),
                  // There it stays, a little brighter than the schools around it.
                  mix(k === 0 ? r : Math.min(r, 7), 2.6, smooth((go - 0.2) / 0.8)),
                  mix(1, 0.62, smooth((go - 0.86) / 0.14)) * (k === 0 ? 1 : smooth(go * 5)),
                  k === 0 ? 1 - smooth(go * 2) : 0,
                  smooth((go - 0.3 - 0.2 * chance(i * SPARKS + k, 98)) / 0.35),
                );
              }
            },
          },
        ];
      });
      if (gone > 0) {
        const drawn = clamp((t - there + 0.5) / 0.9);
        field(frame, drawn, here * gone);
        const birds: Bird[] = [
          ...layers.flatMap((at, i): Bird | Bird[] => {
            const [, , way, pose] = LAYERS[i] ?? [0, 0, 0, {}];
            const off = hopsAt[i];
            const bird: Bird = {
              at,
              way: (way + farmBearing) * deg,
              size: 17,
              there: off === undefined ? smooth((t - there) / RISES) : 1,
              pose: {
                ...pose,
                look: (pose.look ?? 0) + glance(i + 200, t, 0.6),
                peck: (pose.sit ?? 0) > 0 ? 0 : pecks(i + 200, t, 0.7) * 1,
                light: gone,
                hop: i === FIRST ? 0.16 * Math.sin(Math.PI * clamp((t - word + 0.1) / 0.3)) : 0,
              },
            };
            // The first six come in the truck: over its side with a flutter, and down.
            if (off === undefined) return bird;
            if (t <= off) return [];
            const u = clamp((t - off) / 0.34);
            const seat_ = SEATS[i] ?? [0, 0, 0];
            const [sx, sy, sh] = aboard(truck, seat_);
            const [gx, gy] = ground(at);
            // Back from the room to the world: the camera has all but stopped by now.
            const start = unground(frame, [sx, sy]);
            const rest_ = smooth((u - 0.8) / 0.2);
            return {
              ...bird,
              at: [mix(start[0], at[0], u), mix(start[1], at[1], u)],
              way:
                Math.atan2(gy - sy, gx - sx) +
                bearing +
                wrap(bird.way - Math.atan2(gy - sy, gx - sx) - bearing) * smooth((u - 0.5) / 0.5),
              size: mix((truck.size * RIDER) / scale, 17, u),
              up: mix(sh / scale, 0, u * u) + 13 * 4 * u * (1 - u) * 0.8,
              pose: {
                ...bird.pose,
                sit: (pose.sit ?? 0) * smooth((t - off - 0.4) / 0.25),
                peck: (bird.pose?.peck ?? 0) * rest_,
                run: 0.8 * (1 - rest_),
                step: t * 26 + i,
              },
            };
          }),
          ...grazing.flatMap((at, i): Bird[] => {
            // She is whole from the first: half a hen on a field is only a tail and a loose line.
            const here_ = clamp((t - standsAt(i)) / RISES);
            if (here_ <= 0) return [];
            return [
              {
                at,
                way: between(i, 58, 0, Math.PI * 2),
                size: 17 * mix(0.72, 1, arrive(here_)),
                there: smooth(here_ * 1.6),
                pose: {
                  look: glance(i + 300, t, 0.8),
                  peck: pecks(i + 300, t, 0.7),
                  hop: 0.2 * Math.sin(Math.PI * here_),
                  light: gone,
                },
              },
            ];
          }),
        ];
        const back_ = ground(farmhouse)[1];
        flock(
          frame,
          birds.filter(({ at }) => ground(at)[1] < back_),
        );
        barn(frame, drawn, here * gone);
        flock(
          frame,
          birds.filter(({ at }) => ground(at)[1] >= back_),
          [
            ...(t < leave - 0.05 ? clutch : []),
            {
              y: truck.y,
              draw: (): void => {
                drawTruck(ink, room, truck);
              },
            },
          ],
        );
      }
      // As the camera leaves, each egg goes up and out, to a school of its own.
      if (t >= leave - 0.05) for (const { draw: put } of clutch) put();
      underWords(212, 196);
      shine(g);
    }
  };

  return {
    seat,
    open: (t) => smooth((t - engineer + 0.35) / 0.75) * (1 - smooth((t - roofed + 0.06) / 0.4)),
    lit: (t) => clamp((t - blue) / 0.75),
    point: (t) =>
      // It is gone as soon as the school itself is seen: blue is for a school that is closed.
      t < back ? 0 : 1 - smooth((t - engineer + 0.86) / 0.46) + smooth((t - blue + 0.04) / 0.3),
    dim: (t) => 1 - smooth((t - more) / 0.9),
    // It goes before the camera draws back and the truck drives over it.
    tag: (t) => smooth((t - blue) / 0.16) * (1 - smooth((t - farm + 0.1) / 0.1)),
    draw,
  };
}

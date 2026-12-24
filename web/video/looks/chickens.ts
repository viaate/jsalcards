/**
 * Eighty-five hens in a school, drawn in light: on the building first; then twelve in a ring as a
 * lamp comes on over them; then the other seventy-three; all of them through one door; a farm;
 * and their eggs, which go up and become the schools of the whole country.
 */
import { drawHen, eyesOf, pen, through } from './hen.ts';
import type { Hen } from './hen.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Play, Point, Seat, Set as Stand } from './play.ts';

const W = 1080;
const H = 1920;
const ALL = 85;
const RING = 12;
/** Fox Chase Farm, on the world. */
const FARM: Point = [
  (-75.074 + 180) / 360,
  (1 - Math.asinh(Math.tan((40.0908 * Math.PI) / 180)) / Math.PI) / 2,
];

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
const between = (i: number, salt: number, a: number, b: number): number => mix(a, b, chance(i, salt));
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
  const light = said('light') + 0.02;
  const circle = said('circle');
  const more = said('And there');
  const herd = said('Workers');
  const baths = said('bathrooms');
  const canceled = said('Classes');
  const farm = said('And the hens');
  const eggs = said('and lay');
  const leave = said('Snowlight');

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
  const door: Point = from(middle, ...along(doorBearing, 16, -30));
  interface Key extends Seat {
    readonly at: number;
    readonly long: number;
    readonly in: number;
    readonly turn: number;
    /** How far the camera goes up on its way here. */
    readonly hop?: number;
  }
  const first: Seat = { on: hub, x: 172, y: 400, zoom: 15.86, pitch: 58, bearing: axis - 44 };
  const keys: Key[] = [
    { at: -0.4, long: 2.4, on: hub, x: 172, y: 404, zoom: 15.98, pitch: 58, bearing: axis - 34, in: 0.03, turn: 4 },
    { at: back + 0.2, long: 0.6, on: middle, x: 180, y: 372, zoom: 16.7, pitch: 56, bearing: inBearing - 26, in: 0.1, turn: 3 },
    { at: engineer - 0.5, long: 1.7, on: middle, x: 180, y: 384, zoom: 17.72, pitch: 60, bearing: inBearing, in: 0.03, turn: 4 },
    { at: more - 0.15, long: 1.5, on: hub, x: 180, y: 398, zoom: 16.62, pitch: 55, bearing: crowdBearing, in: 0.04, turn: 5 },
    { at: herd - 0.35, long: 1.05, on: door, x: 226, y: 352, zoom: 17.45, pitch: 63, bearing: doorBearing, in: 0.03, turn: 1.5 },
    { at: canceled - 0.15, long: 1.3, on: hub, x: 176, y: 388, zoom: 16.15, pitch: 55, bearing: doorBearing + 40, in: -0.03, turn: 7 },
    { at: farm - 0.1, long: 1.25, on: FARM, x: 170, y: 392, zoom: 17.45, pitch: 66, bearing: 342 + 360 * Math.round((doorBearing + 60 - 342) / 360), in: 0.03, turn: 3, hop: 2.4 },
  ]; // prettier-ignore
  const seat = (t: number): Seat =>
    keys.reduce<Seat>((was, key) => {
      const share = glide((t - key.at) / key.long);
      if (share <= 0) return was;
      const held = Math.max(0, t - key.at);
      const hop = (key.hop ?? 0) * Math.sin(Math.PI * share) ** 2;
      return {
        on: [mix(was.on[0], key.on[0], share), mix(was.on[1], key.on[1], share)],
        x: mix(was.x, key.x, share),
        y: mix(was.y, key.y, share),
        zoom: mix(was.zoom, key.zoom + key.in * held, share) - hop,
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
        if ([...taken, ...found].some((other) => apart(at, other) < least)) continue;
        found.push(at);
      }
      if (found.length === need) return found;
    }
  };

  /** The cover: hens far larger than the school, on its roof and all around it. */
  const GIANT = 58;
  const onRoof = (at: Point): boolean =>
    [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]].every(([e = 0, s = 0]) => set.within(from(at, e, s)));
  const shown = first.bearing + 8;
  /** Those of the first picture, by hand: right and down of the school's middle, and their way. */
  const POSED: readonly (readonly [number, number, number, Partial<Hen>])[] = [
    [-58, -34, 20, {}],
    [18, -52, 165, { look: 0.5 }],
    [70, 0, 200, { look: 0.9 }],
    [-14, 14, 60, { look: -0.3, tilt: 0.7 }],
    [-112, 60, 35, { peck: 1 }],
    [40, 92, 150, {}],
    [128, 84, 190, { peck: 1 }],
    [-60, 128, 15, { look: -0.8 }],
    [-150, 150, 10, {}],
    [84, 176, 215, {}],
    [-10, 212, 160, { peck: 1 }],
    [150, -78, 170, {}],
    [-150, -40, 0, { peck: 1 }],
  ];
  const posed = POSED.map(([right, down]) => from(hub, ...along(shown, right, down)));
  const crowd = scatter(ALL - posed.length, from(hub, ...along(shown, 0, 60)), 330, 46, () => true, posed, 11);
  const cover: Bird[] = [...posed, ...crowd].map((at, i) => ({
    at,
    size: GIANT * between(i, 51, 0.92, 1.08),
    way: (POSED[i] === undefined ? between(i, 52, 0, 360) : POSED[i][2] + shown) * deg,
    up: onRoof(at) ? set.roof(at) : 0,
    pose: POSED[i]?.[3] ?? {},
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
  const rest = scatter(
    ALL - RING,
    hub,
    190,
    17,
    (at) => set.within(at) && apart(at, middle) > WIDE + 11,
    ring.map(({ at }) => at),
    21,
  ).sort((a, b) => apart(a, middle) - apart(b, middle));
  const inside = [
    ...ring,
    ...rest.map((at, i) => ({ at, way: between(i, 53, 0, Math.PI * 2) })),
  ];
  /** The lamps: the first over the ring, then others, each over the hens nearest to it. */
  const lamps = scatter(7, hub, 160, 52, (at) => set.within(at) && apart(at, middle) > 50, [middle], 71).sort(
    (a, b) => apart(a, middle) - apart(b, middle),
  );
  const lampAt = (i: number): number => more + 0.05 + i * 0.2;
  const lampOf = rest.map((at) =>
    lamps.reduce((best, lamp, i) => (apart(at, lamp) < apart(at, lamps[best] ?? hub) ? i : best), 0),
  );
  /** When each hen is first seen: one by one, after her lamp. */
  const seenAt = [
    ...ring.map((_, i) => light + 0.03 + 0.085 * ((i * 5) % RING)),
    ...rest.map((_, i) => lampAt(lampOf[i] ?? 0) + 0.04 + chance(i, 61) * 0.42),
  ];

  /** The run: from where each hen is, past one place before the door, and through it. */
  const DOOR = { wide: 21, high: 27 };
  const [outX, outY] = along(doorBearing, 0, 1);
  const [sideX, sideY] = along(doorBearing, 1, 0);
  const order = inside
    .map(({ at }, i) => ({ i, far: apart(at, door) + between(i, 62, 0, 30) }))
    .sort((a, b) => a.far - b.far)
    .map(({ i }) => i);
  const runs = inside.map(({ at }, i) => {
    const place = order.indexOf(i);
    const lane = between(i, 63, -1, 1);
    const near = from(door, outX * 54 + sideX * (-34 + lane * 17), outY * 54 + sideY * (-34 + lane * 17));
    const sill = from(door, sideX * lane * 6.5, sideY * lane * 6.5);
    const through_ = from(sill, -outX * 26, -outY * 26);
    const start = herd - 0.05 + between(i, 64, 0, 0.35);
    return { path: [at, near, sill, through_] as const, start, end: herd + 0.62 + place * 0.0265 };
  });
  const steps = 40;
  const paths = runs.map(({ path: [a, b, c, d] }) => {
    const points: Point[] = [];
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const v = 1 - u;
      points.push([0, 1].map((j) => v * v * (a[j as 0] ?? 0) + 2 * v * u * (b[j as 0] ?? 0) + u * u * (c[j as 0] ?? 0)) as [number, number]);
    }
    points.push(d);
    const far = [0];
    points.forEach((p, k) => {
      const last = points[k - 1];
      if (last !== undefined) far.push((far.at(-1) ?? 0) + apart(p, last));
    });
    return { points, far, sill: far[steps] ?? 1 };
  });
  /** Where a running hen is `t` seconds in, how far she has come, and which way she goes. */
  const running = (i: number, t: number): { at: Point; way: number; gone: number; past: number; speed: number } => {
    const [run, path] = [runs[i], paths[i]];
    if (run === undefined || path === undefined) return { at: hub, way: 0, gone: 0, past: 0, speed: 0 };
    const long = run.end - run.start;
    // She starts from standing and is at full speed in a third of a second.
    const dt = Math.max(0, t - run.start);
    const warm = 0.35;
    const speed = path.sill / (long - warm / 2);
    const gone = dt < warm ? (speed * dt * dt) / (2 * warm) : speed * (dt - warm / 2);
    const total = path.far.at(-1) ?? 1;
    const s = Math.min(gone, total);
    let k = 0;
    while (k < path.far.length - 2 && (path.far[k + 1] ?? 0) < s) k++;
    const f = (s - (path.far[k] ?? 0)) / Math.max(1e-6, (path.far[k + 1] ?? 1) - (path.far[k] ?? 0));
    const [p, q] = [path.points[k] ?? hub, path.points[k + 1] ?? hub];
    return {
      at: [mix(p[0], q[0], f), mix(p[1], q[1], f)],
      way: Math.atan2(q[1] - p[1], q[0] - p[0]),
      gone,
      past: gone - path.sill,
      speed: clamp(dt / warm),
    };
  };

  // ---- The farm.
  const farmBearing = keys.at(-1)?.bearing ?? 0;
  const onFarm = (right: number, down: number): Point => from(FARM, ...along(farmBearing + 4, right, down));
  /** The hens nearest to us, by hand; each lays. */
  const LAYERS: readonly (readonly [number, number, number, Partial<Hen>])[] = [
    [-30, 14, 15, { sit: 1 }],
    [14, 26, 165, { sit: 1, look: 0.6 }],
    [-4, -14, 30, {}],
    [34, 0, 190, { peck: 1 }],
    [-44, -22, 10, { peck: 1 }],
    [-14, 58, 5, {}],
    [40, 62, 200, { sit: 1 }],
  ];
  const layers = LAYERS.map(([right, down]) => onFarm(right, down));
  const grazing = scatter(ALL - layers.length, onFarm(0, -20), 210, 21, (at) => {
    // Not in the barn, nor right before the lens.
    const [e, s] = [(at[0] - FARM[0]) / meter, (at[1] - FARM[1]) / meter];
    const [c, n] = [Math.cos((farmBearing + 4) * deg), Math.sin((farmBearing + 4) * deg)];
    const [right, down] = [e * c + s * n, -e * n + s * c];
    return down < 100 && !(Math.abs(right - 30) < 48 && down < -38 && down > -100);
  }, layers, 81);
  const farmhouse = onFarm(30, -52);
  /** Each egg: beside its hen, and when it is laid. */
  const laid = layers.flatMap((at, i) =>
    [0, 1, 2].map((k) => {
      const a = (between(i * 3 + k, 91, 20, 160) + farmBearing) * deg;
      const r = 9 + 3.6 * k;
      return {
        at: from(at, r * Math.cos(a), r * Math.sin(a)),
        when: eggs - 0.18 + ((i * 3 + k * 7) % 21) * 0.05,
        i: i * 3 + k,
      };
    }),
  );
  /** The schools the eggs become: far apart, over the whole country. */
  const homes = laid.map(({ i }) => {
    const n = Math.floor(chance(i, 95) * (set.schools.length / 2));
    return [set.schools[n * 2] ?? 0, set.schools[n * 2 + 1] ?? 0] as const;
  });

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
    g.globalAlpha = 0.5 * much;
    g.drawImage(wideGlow.canvas, 0, 0, W, H);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };

  /** Draws hens, the far ones first. */
  const flock = (frame: Frame, birds: readonly Bird[], on = ink): void => {
    const { room, ground, scale, bearing } = frame;
    birds
      .map(({ at, size, way, up = 0, pose = {} }) => {
        const [x, y] = ground(at);
        const lift = (up * scale) / (size * scale);
        return { x, y, size: size * scale, turn: way - bearing, hop: 0, ...pose, up: lift };
      })
      .sort((a, b) => a.y - b.y)
      .forEach((hen) => {
        const [px, py] = room.cast(hen.x, hen.y, 0);
        const reach = hen.size * 4.5;
        if (px < -reach || px > W + reach || py < -reach || py > H + reach) return;
        const { up, ...rest_ } = hen;
        drawHen(on, room, { ...rest_, hop: rest_.hop + up });
      });
  };
  /** Which way is towards us, for a hen that faces `way`: her head's turn. */
  const toUs = (way: number, bearing: number): number =>
    Math.max(-2.45, Math.min(2.45, wrap(way - bearing - Math.PI / 2)));

  type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const COLD = '223 241 255';

  /** A pool of lamp light on the floor, `wide` meters across from its middle, and its cone. */
  const pool = ({ g, room, ground, scale }: Frame, at: Point, wide: number, high: number, much: number, cone: number): void => {
    if (much <= 0.004) return;
    const [x, y] = ground(at);
    const rim = Array.from({ length: 72 }, (_, k) => {
      const a = (k / 72) * Math.PI * 2;
      return room.cast(x + wide * scale * Math.cos(a), y + wide * scale * Math.sin(a), 0);
    });
    const [cx, cy] = room.cast(x, y, 0);
    const xs = rim.map(([px]) => px);
    const ys = rim.map(([, py]) => py);
    const rx = (Math.max(...xs) - Math.min(...xs)) / 2;
    const ry = (Math.max(...ys) - Math.min(...ys)) / 2;
    const [mx, my] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
    g.save();
    g.globalCompositeOperation = 'lighter';
    // On the floor: whole to its rim, with a soft edge.
    g.save();
    g.translate(mx, my);
    g.scale(rx, ry);
    const floor = g.createRadialGradient(0, (cy - my) / ry, 0, 0, 0, 1.22);
    floor.addColorStop(0, `rgb(${COLD} / ${(0.4 * much).toFixed(3)})`);
    floor.addColorStop(0.5, `rgb(170 210 238 / ${(0.25 * much).toFixed(3)})`);
    floor.addColorStop(0.79, `rgb(140 196 232 / ${(0.17 * much).toFixed(3)})`);
    floor.addColorStop(0.845, `rgb(127 190 230 / ${(0.05 * much).toFixed(3)})`);
    floor.addColorStop(1, 'rgb(127 190 230 / 0)');
    g.fillStyle = floor;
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
    g.strokeStyle = `rgb(${COLD} / ${(0.17 * much * cone).toFixed(3)})`;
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
      const right = rim.reduce((a, b) => (b[0] > a[0] ? b : a));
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
  const lamp = (g: G, { room, ground, scale }: Frame, at: Point, high: number, on: number, seen: number): void => {
    const [x, y] = ground(at);
    const p = (r: number, up: number): readonly [number, number] => {
      const [px, py] = room.cast(x + r * scale, y, (high + up) * scale);
      return [px, py];
    };
    const w = Math.max(2, scale * 1.1);
    g.fillStyle = `rgb(${COLD} / ${(seen * mix(0.4, 0.95, on)).toFixed(3)})`;
    pen(g, [p(0, 60), p(0, 6)], w * 0.7, { ends: 0, even: true });
    pen(g, through([p(-6.4, 0), p(-5.4, 2.6), p(-2.6, 4.9), p(0, 5.6), p(2.6, 4.9), p(5.4, 2.6), p(6.4, 0)], false), w, { ends: 0 });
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
  const lampOn = (t: number): number => {
    const a = t - light;
    if (a < 0) return 0;
    if (a < 0.05) return 0.75;
    if (a < 0.11) return 0.22;
    return mix(0.8, 1, smooth((a - 0.11) / 0.2));
  };

  /** A lit surface standing up at the door's place: right and up, in meters, to the picture. */
  const doorway = ({ room, ground, scale }: Frame) => (right: number, up: number, out = 0): readonly [number, number] => {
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

  const drawDoor = (frame: Frame, seen: number, within: () => void): void => {
    const at = doorway(frame);
    const { wide, high } = DOOR;
    const hole = [at(-wide / 2, 0), at(-wide / 2, high), at(wide / 2, high), at(wide / 2, 0)];
    ink.save();
    outline(ink, hole);
    ink.clip();
    const [, top] = at(0, high);
    const [, low] = at(0, 0);
    const inner = ink.createLinearGradient(0, top, 0, low);
    inner.addColorStop(0, `rgb(150 206 240 / ${(0.55 * seen).toFixed(3)})`);
    inner.addColorStop(1, `rgb(${COLD} / ${(0.9 * seen).toFixed(3)})`);
    ink.fillStyle = inner;
    ink.fillRect(0, 0, W, H);
    within();
    ink.restore();
    ink.fillStyle = `rgb(${COLD} / ${seen.toFixed(3)})`;
    const w = frame.scale * 2.4;
    const o = 1.4;
    pen(ink, [at(-wide / 2 - o, 0), at(-wide / 2 - o, high + o), at(wide / 2 + o, high + o), at(wide / 2 + o, 0)], w, { ends: 0, even: true });
    // The wall it stands in: a line to both sides, going into the dark.
    const [lx, ly] = at(-90, 0);
    const [rx, ry] = at(90, 0);
    const wall = ink.createLinearGradient(lx, ly, rx, ry);
    wall.addColorStop(0, 'rgb(127 212 255 / 0)');
    wall.addColorStop(0.42, `rgb(127 212 255 / ${(0.65 * seen).toFixed(3)})`);
    wall.addColorStop(0.58, `rgb(127 212 255 / ${(0.65 * seen).toFixed(3)})`);
    wall.addColorStop(1, 'rgb(127 212 255 / 0)');
    ink.fillStyle = wall;
    pen(ink, [at(-90, 0), at(-wide / 2 - o, 0)], w * 0.5, { ends: 0, even: true });
    pen(ink, [at(wide / 2 + o, 0), at(90, 0)], w * 0.5, { ends: 0, even: true });
    pen(ink, [at(-90, 40), at(90, 40)], w * 0.4, { ends: 0, even: true });
    // Its sign.
    const [ax, ay] = at(-14.5, 36.6);
    const [bx, by] = at(14.5, 36.6);
    const [cx, cy] = at(-14.5, 30.6);
    const [sw, sh] = [Math.hypot(bx - ax, by - ay), Math.hypot(cx - ax, cy - ay)];
    ink.save();
    ink.transform((bx - ax) / sw, (by - ay) / sw, (cx - ax) / sh, (cy - ay) / sh, ax, ay);
    ink.globalAlpha = seen;
    ink.fillStyle = '#0a1016';
    ink.strokeStyle = `rgb(${COLD})`;
    ink.lineWidth = w * 0.34;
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

  /** The light the open door throws on the floor before it. */
  const spill = (frame: Frame, seen: number): void => {
    const { g } = frame;
    const at = doorway(frame);
    const [ax, ay] = at(0, 0);
    const [bx, by] = at(0, 0, 62);
    g.save();
    g.globalCompositeOperation = 'lighter';
    const fall = g.createLinearGradient(ax, ay, bx, by);
    fall.addColorStop(0, `rgb(${COLD} / ${(0.42 * seen).toFixed(3)})`);
    fall.addColorStop(0.4, `rgb(150 206 240 / ${(0.13 * seen).toFixed(3)})`);
    fall.addColorStop(1, 'rgb(150 206 240 / 0)');
    g.fillStyle = fall;
    outline(g, [at(-DOOR.wide / 2, 0), at(-34, 0, 62), at(34, 0, 62), at(DOOR.wide / 2, 0)]);
    g.fill();
    g.restore();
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
    const front = [[-20, 0], [-20, 17], [-14, 27], [0, 33.5], [14, 27], [20, 17], [20, 0]] as const;
    const deep = 46;
    const g = ink;
    const body = [...front.map(([r, u]) => p(r, 0, u))];
    // The far gable first, its roof, then the front over them.
    g.fillStyle = `rgb(5 7 10 / ${(0.94 * seen).toFixed(3)})`;
    outline(g, [p(20, 0, 0), p(20, 0, 17), p(14, 0, 27), p(0, 0, 33.5), p(0, deep, 33.5), p(14, deep, 27), p(20, deep, 17), p(20, deep, 0)]);
    g.fill();
    outline(g, [p(-20, 0, 0), p(-20, 0, 17), p(-14, 0, 27), p(0, 0, 33.5), p(0, deep, 33.5), p(-14, deep, 27), p(-20, deep, 17), p(-20, deep, 0)]);
    g.fill();
    const red = (a: number): string => `rgb(255 104 74 / ${(a * seen).toFixed(3)})`;
    g.fillStyle = red(0.75);
    const sideOn = p(20, deep, 0)[0] > p(20, 0, 0)[0] ? 1 : -1;
    const to = (from_: number): number => clamp((drawn - from_) / 0.4);
    const roofs = sideOn > 0 ? [[0, 33.5], [14, 27], [20, 17], [20, 0]] : [[0, 33.5], [-14, 27], [-20, 17], [-20, 0]];
    for (const [r = 0, u = 0] of roofs) pen(g, [p(r, 0, u), p(r, deep, u)], w * 0.7, { to: to(0.35), ends: 0, even: true });
    pen(g, roofs.map(([r = 0, u = 0]) => p(r, deep, u)), w * 0.7, { to: to(0.55), ends: 0, even: true });
    outline(g, body);
    g.fillStyle = `rgb(8 7 9 / ${seen.toFixed(3)})`;
    g.fill();
    g.fillStyle = red(0.13);
    g.fill();
    g.fillStyle = red(1);
    pen(g, [...body, ...body.slice(0, 1)], w, { to: to(0), ends: 0, even: true });
    pen(g, [p(-20, 0, 17), p(20, 0, 17)], w * 0.6, { to: to(0.3), ends: 0, even: true });
    // Its door, with the crossed boards every barn has, and the hay loft's window.
    g.fillStyle = `rgb(255 214 190 / ${seen.toFixed(3)})`;
    pen(g, [p(-9, 0, 0), p(-9, 0, 14), p(9, 0, 14), p(9, 0, 0)], w * 0.8, { to: to(0.35), ends: 0, even: true });
    for (const s of [-1, 1]) {
      pen(g, [p(0, 0, 0), p(0, 0, 14)], w * 0.6, { to: to(0.45), ends: 0, even: true });
      pen(g, [p(s * 9, 0, 0), p(0, 0, 14)], w * 0.5, { to: to(0.5), ends: 0, even: true });
      pen(g, [p(0, 0, 0), p(s * 9, 0, 14)], w * 0.5, { to: to(0.5), ends: 0, even: true });
    }
    pen(g, [p(-3.6, 0, 20), p(-3.6, 0, 26), p(3.6, 0, 26), p(3.6, 0, 20), p(-3.6, 0, 20)], w * 0.6, { to: to(0.55), ends: 0, even: true });
  };
  const field = (frame: Frame, drawn: number, seen: number): void => {
    const { room, ground, scale } = frame;
    const p = (right: number, down: number, up = 0): readonly [number, number] => {
      const [x, y] = ground(onFarm(right, down));
      const [px, py] = room.cast(x, y, up * scale);
      return [px, py];
    };
    const w = scale * 1.1;
    // The fence behind, from one side of the picture to the other.
    ink.fillStyle = `rgb(200 226 240 / ${(0.55 * seen).toFixed(3)})`;
    for (let k = -14; k <= 14; k++) {
      const x = k * 14;
      const here = clamp(drawn * 1.6 - (k + 14) / 40);
      pen(ink, [p(x, -46), p(x, -46, 9 * here)], w * 0.9, { ends: 0, even: true });
      if (here > 0) {
        for (const up of [3.4, 6.8]) pen(ink, [p(x - 14, -46, up), p(x, -46, up)], w * 0.6, { to: here, ends: 0, even: true });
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
        pen(ink, through([p(right + lean * 0.4, down), p(right + lean * 0.8 + bow * 0.3, down, h * 0.6), p(right + lean * 1.5 + bow, down, h)], false, 3), w * 0.6, { ends: 0.6 });
      }
    }
  };

  /** One egg: its line, and the light in it. */
  const egg = (g: G, x: number, y: number, r: number, much: number, line_: number): void => {
    if (much <= 0 || r <= 0) return;
    g.save();
    g.translate(x, y);
    g.rotate(0.22);
    const shell = (k: number): void => {
      g.beginPath();
      g.moveTo(0, -1.32 * r * k);
      g.bezierCurveTo(0.78 * r * k, -1.32 * r * k, 1.02 * r * k, -0.28 * r * k, 1.0 * r * k, 0.12 * r * k);
      g.bezierCurveTo(0.96 * r * k, 0.72 * r * k, 0.52 * r * k, 1.0 * r * k, 0, 1.0 * r * k);
      g.bezierCurveTo(-0.52 * r * k, 1.0 * r * k, -0.96 * r * k, 0.72 * r * k, -1.0 * r * k, 0.12 * r * k);
      g.bezierCurveTo(-1.02 * r * k, -0.28 * r * k, -0.78 * r * k, -1.32 * r * k, 0, -1.32 * r * k);
      g.closePath();
    };
    shell(1);
    const inner = g.createRadialGradient(-0.2 * r, -0.4 * r, 0, 0, 0, 1.35 * r);
    inner.addColorStop(0, `rgb(255 255 255 / ${much.toFixed(3)})`);
    inner.addColorStop(0.45, `rgb(255 244 226 / ${(0.94 * much).toFixed(3)})`);
    inner.addColorStop(1, `rgb(255 205 150 / ${(0.8 * much).toFixed(3)})`);
    g.fillStyle = inner;
    g.fill();
    if (line_ > 0) {
      g.strokeStyle = `rgb(255 250 240 / ${(line_ * much).toFixed(3)})`;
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
                peck: rank < 0 ? mix(peck, pecks(i, t), smooth((t - 0.5 - chance(i, 5)) / 0.4)) : pecks(i, t),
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

    if (t > engineer - 0.6 && t < canceled + 0.9) {
      const on = lampOn(t);
      const near = smooth((t - engineer + 0.3) / 0.9);
      const leaving = 1 - smooth((t - herd + 0.2) / 0.7);
      const gone = 1 - smooth((t - canceled - 0.1) / 0.6);
      const HIGH = 37;
      const room_ = 1 - smooth((t - more) / 0.9);
      if (on > 0) {
        pool(frame, middle, WIDE + 12, HIGH, on * mix(0.55, 1, leaving) * gone, mix(0.25, 1, room_) * leaving);
        lamps.forEach((at, i) => {
          const a = t - lampAt(i);
          pool(frame, at, 27, HIGH, smooth(a / 0.14) * mix(0.5, 0.8, leaving) * gone, 0.4 * leaving * smooth(a / 0.14));
        });
      }
      const doorOn = smooth((t - herd + 0.15) / 0.45) * gone;
      if (doorOn > 0) spill(frame, doorOn);
      clear();

      const grow = mix(1, 1.32, smooth((t - more) / 1.2));
      const birds = inside.flatMap(({ at, way }, i): (Bird & { past: number })[] => {
        const seen = (t - (seenAt[i] ?? 0)) / 0.5;
        if (seen <= 0) return [];
        const go = running(i, t);
        if (go.past > 25) return [];
        const size = LARGE * grow * between(i, 54, 0.94, 1.06);
        if (go.gone <= 0) {
          const us = toUs(way, bearing);
          const turnAt = i < RING ? circle + 0.02 * ((i * 7) % RING) : herd - 0.3 + chance(i, 55) * 0.15;
          const turned = arrive((t - turnAt) / 0.16);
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
                look: i < RING ? mix(idle, mix(idle, us, Math.max(calm, 0)), turned) : mix(idle, us * 0.5, turned),
                tilt: i < RING ? turned * calm * (chance(i, 56) - 0.5) * 1.6 : 0,
                peck: i < RING ? (1 - turned) * pecks(i, t, 0.35) : pecks(i, t, 0.4) * (1 - turned),
              },
            },
          ];
        }
        // She turns into her way as she starts.
        const facing = way + wrap(go.way - way) * smooth(go.gone / 9);
        const stride = go.gone / (size * 0.62) + chance(i, 57) * 6.3;
        return [
          {
            at: go.at,
            way: facing,
            size,
            past: go.past,
            pose: {
              run: go.speed,
              step: stride * Math.PI,
              hop: 0.05 * go.speed * Math.abs(Math.sin(stride * Math.PI)),
              light: go.past > 0 ? 1 - smooth(go.past / 24) : 1,
            },
          },
        ];
      });
      if (doorOn > 0) {
        drawDoor(frame, doorOn, () => {
          flock(frame, birds.filter(({ past }) => past > 0));
        });
      }
      const lampSeen = near * room_ * (1 - smooth((t - more - 0.1) / 0.6));
      const mid = ground(middle)[1];
      const outside = birds.filter(({ past }) => past <= 0);
      flock(frame, outside.filter(({ at }) => ground(at)[1] <= mid));
      if (lampSeen > 0) lamp(ink, frame, middle, HIGH, on, lampSeen);
      flock(frame, outside.filter(({ at }) => ground(at)[1] > mid));

      // Before the lamp: twelve pairs of eyes.
      const dark = 1 - smooth((t - light - 0.1) / 0.3);
      if (dark > 0 && t < light + 0.4) {
        ring.forEach(({ at, way }, i) => {
          const [x, y] = ground(at);
          const wakes = engineer + 0.35 + 0.075 * ((i * 5) % RING);
          const age = t - wakes;
          if (age <= 0) return;
          // Two blinks at most, never two hens together.
          const shut = [0.55 + chance(i, 71) * 0.5].reduce((s, b) => s * (1 - Math.exp(-(((age - b) / 0.05) ** 2))), 1);
          const lids = smooth(age / 0.12) * shut * dark;
          const pose: Hen = { x, y, size: LARGE * scale, turn: way - bearing, look: toUs(way, bearing) * 0.9 };
          for (const eye of eyesOf(room, pose)) {
            const r = eye.r * 1.5;
            ink.fillStyle = `rgb(255 214 140 / ${(eye.open * Math.min(1, lids * 1.4)).toFixed(3)})`;
            ink.beginPath();
            ink.ellipse(eye.x, eye.y, r, r * Math.max(0.05, lids), 0, 0, 7);
            ink.fill();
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

    if (t > farm + 0.35 && t < leave + 2.6) {
      const here = smooth((t - farm - 0.35) / 0.4);
      const gone = 1 - smooth((t - leave - 0.05) / 0.55);
      clear();
      if (gone > 0) {
        const drawn = clamp((t - farm - 0.4) / 1.0);
        field(frame, drawn, here * gone);
        const birds: Bird[] = [
          ...layers.map((at, i): Bird => {
            const [, , way, pose] = LAYERS[i] ?? [0, 0, 0, {}];
            return {
              at,
              way: (way + farmBearing) * deg,
              size: 17,
              pose: {
                ...pose,
                look: (pose.look ?? 0) + glance(i + 200, t, 0.6),
                peck: (pose.sit ?? 0) > 0 ? 0 : pecks(i + 200, t, 0.7) * 1,
                drawn: clamp((t - farm - 0.45 - i * 0.07) / 0.5),
                light: gone,
              },
            };
          }),
          ...grazing.map((at, i): Bird => ({
            at,
            way: between(i, 58, 0, Math.PI * 2),
            size: 17,
            pose: {
              look: glance(i + 300, t, 0.8),
              peck: pecks(i + 300, t, 0.7),
              drawn: clamp((t - farm - 0.5 - chance(i, 59) * 0.7) / 0.5),
              light: gone,
            },
          })),
        ];
        const back_ = ground(farmhouse)[1];
        flock(frame, birds.filter(({ at }) => ground(at)[1] < back_));
        barn(frame, drawn, here * gone);
        flock(frame, birds.filter(({ at }) => ground(at)[1] >= back_));
      }
      // The eggs; then each goes up and out, to a school of its own.
      laid.forEach(({ at, when, i }) => {
        const age = t - when;
        if (age <= 0) return;
        const pop = arrive(age / 0.22) * (1 + 0.35 * Math.sin(clamp(age / 0.4) * Math.PI));
        const [x, y] = ground(at);
        const r = 2.6 * scale * 3;
        const [px, py] = room.cast(x, y, 2.4 * scale);
        const go = clamp((t - leave - chance(i, 96) * 0.25) / 1.7);
        const home = homes[i] ?? heart;
        const [hx, hy] = ground(home);
        const [sx, sy] = room.cast(hx, hy, 0);
        const far = glide(go);
        // Until the country is in the picture its school is far outside of it.
        const [tx, ty] = [Math.max(-300, Math.min(W + 300, sx)), Math.max(-300, Math.min(H + 300, sy))];
        egg(ink, mix(Math.max(-W, Math.min(2 * W, px)), tx, far), mix(Math.max(-H, Math.min(2 * H, py)), ty, far), mix(Math.max(r * pop, 8 * go), 4, smooth(go * 1.2)), go > 0.9 ? 1 - (go - 0.9) * 10 : 1, 1 - go);
      });
      underWords(212, 196);
      shine(g);
    }
  };

  return {
    seat,
    open: (t) => smooth((t - engineer + 0.35) / 0.75) * (1 - smooth((t - canceled + 0.05) / 0.5)),
    lit: (t) => clamp((t - canceled - 0.12) / 0.9),
    point: (t) =>
      t < back ? 0 : 1 - smooth((t - engineer + 0.2) / 0.5) + smooth((t - canceled - 0.1) / 0.4),
    draw,
  };
}

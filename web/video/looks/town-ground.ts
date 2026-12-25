/**
 * The ground of an "In this town" video: the camera's own sums, the town out of the street map's
 * tiles, and how it looks at night with its windows lit. All of it is drawn from the time alone.
 */
import { mercator } from '../camera.ts';
import type { Street } from '../street.ts';
import { clamp, smooth } from './look.ts';
import type { Frame, Point } from './play.ts';
import { LENS, inside, middle, outlines } from './why.ts';
import type { Ring, Shape } from './why.ts';

type G = CanvasRenderingContext2D;
const W = 1080;
const H = 1920;
const EARTH = 40_075_016.7;
type Ink = readonly [red: number, green: number, blue: number];
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A camera over any floor: `on` lies under the picture's place `x`, `y` (CSS pixels). */
export interface Eye {
  readonly on: Point;
  readonly x: number;
  readonly y: number;
  /** CSS pixels for one unit of the floor's own measure, and for one meter. */
  readonly size: number;
  readonly scale: number;
  /** Degrees. */
  readonly pitch: number;
  readonly bearing: number;
}

export interface Sight extends Omit<Frame, 't' | 'g' | 'floor'> {
  /** A place in the picture, `up` meters off the ground, and how far from the lens. */
  readonly see: (at: Point, up?: number) => readonly [x: number, y: number, deep: number];
  /** The place of the ground that is seen at this pixel. */
  readonly under: (x: number, y: number) => Point;
}

export function sightOf({ on, x: ox, y: oy, size, scale, pitch, bearing }: Eye): Sight {
  const turn = (bearing * Math.PI) / 180;
  const [tc, ts] = [Math.cos(turn), Math.sin(turn)];
  const lean = (pitch * Math.PI) / 180;
  const [lc, ls] = [Math.cos(lean), Math.sin(lean)];
  const cast = (x: number, y: number, h: number): readonly [number, number, number] => {
    const deep = LENS - y * ls - h * lc;
    const k = (LENS / Math.max(1, deep)) * 3;
    return [ox * 3 + x * k, oy * 3 + (y * lc - h * ls) * k, deep];
  };
  const ground = ([x, y]: Point): readonly [number, number] => {
    const [dx, dy] = [(x - on[0]) * size, (y - on[1]) * size];
    return [dx * tc + dy * ts, -dx * ts + dy * tc];
  };
  return {
    room: { cast, eye: [0, LENS * ls, LENS * lc] },
    ground,
    scale,
    bearing: turn,
    see: (at, up = 0) => {
      const [x, y] = ground(at);
      return cast(x, y, up * scale);
    },
    under: (px, py) => {
      const v = (py / 3 - oy) / LENS;
      const y = (v * LENS) / (lc + v * ls);
      const x = ((px / 3 - ox) * (LENS - y * ls)) / LENS;
      return [on[0] + (x * tc - y * ts) / size, on[1] + (x * ts + y * tc) / size];
    },
  };
}

type Line =
  | { readonly type: 'LineString'; readonly coordinates: number[][] }
  | { readonly type: 'MultiLineString'; readonly coordinates: number[][][] };

/** A building: its walls' lines on the world, how high it is in meters, and whether the school's. */
interface House {
  readonly rings: readonly Ring[];
  readonly height: number;
  readonly mid: Point;
  readonly school: boolean;
  /** Its lines, by ring and number, where the map cut one building in two: no wall stands there. */
  readonly seams?: ReadonlySet<string>;
}
interface Road {
  readonly line: readonly Point[];
  /** How wide, in meters, and how bright. */
  readonly wide: number;
  readonly bright: number;
  /** Meters along it to each of its points. */
  readonly along: readonly number[];
}

export interface City {
  readonly heart: Point;
  readonly meter: number;
  readonly hub: Point;
  readonly axis: number;
  /** Meters from the middle of the school to its ends. */
  readonly half: number;
  readonly houses: readonly House[];
  readonly roads: readonly Road[];
  readonly grounds: readonly Ring[];
}

const ROADS: Readonly<Record<string, readonly [wide: number, bright: number]>> = {
  motorway: [16, 1],
  trunk: [14, 1],
  primary: [12, 0.95],
  secondary: [10, 0.85],
  tertiary: [9, 0.7],
  minor: [6.5, 0.45],
};

/** Reads the town around `school` out of the tiles the map holds now: it must be drawn at zoom 14 or nearer. */
export function readCity(map: Street['map'], school: { lon: number; lat: number }): City {
  const heart = mercator(school);
  const meter = 1 / (EARTH * Math.cos((school.lat * Math.PI) / 180));
  const away = ([x, y]: Point): number => Math.hypot(x - heart[0], y - heart[1]) / meter;
  const seen = new Set<string>();
  /** Tiles repeat what lies on their edges. A school's ground and its building may be one shape. */
  const keyOf = (layer: string, points: readonly Point[]): string =>
    layer + points.map(([x, y]) => `${x.toFixed(8)} ${y.toFixed(8)}`).join();
  const once = (layer: string, points: readonly Point[]): boolean => {
    const key = keyOf(layer, points);
    if (points.length === 0 || seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const areas = (layer: string): { rings: Ring[]; props: Record<string, unknown> }[] =>
    map.querySourceFeatures('openfreemap', { sourceLayer: layer }).flatMap((feature) =>
      outlines(feature.geometry as Shape)
        .filter((rings) => once(layer, rings[0] ?? []))
        .map((rings) => ({ rings, props: feature.properties })),
    );
  const grounds = areas('landuse')
    .filter(({ props, rings }) => props.class === 'school' && inside(heart, rings[0] ?? []))
    .map(({ rings }) => rings[0] ?? []);
  const area = (ring: Ring): number =>
    Math.abs(
      ring.reduce((sum, [ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length] ?? [ax, ay];
        return sum + (ax - heart[0]) * (by - heart[1]) - (bx - heart[0]) * (ay - heart[1]);
      }, 0) / 2,
    ) /
    meter ** 2;
  const edgeAway = (ring: Ring): number =>
    Math.min(
      ...ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length] ?? a;
        const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
        const along = ((heart[0] - a[0]) * ux + (heart[1] - a[1]) * uy) / (ux * ux + uy * uy || 1);
        return away([a[0] + ux * clamp(along), a[1] + uy * clamp(along)]);
      }),
    );
  const houses = areas('building')
    .filter(({ rings }) => area(rings[0] ?? []) > 18)
    .flatMap(({ rings, props }): House[] => {
      const ring = rings[0] ?? [];
      const mid = middle(ring);
      const near = inside(heart, ring) || edgeAway(ring) < 12;
      const school =
        near ||
        (grounds.length > 0
          ? away(mid) < 400 && grounds.some((ground) => inside(mid, ground))
          : away(mid) < 30);
      const told = Number(props.render_height ?? 0);
      // One with the very outline of a piece of ground is the school's own, or none is drawn: which
      // windows are lit goes by a house's number, and one more house would change all after it.
      if (!school && seen.has(keyOf('landuse', ring))) return [];
      return [{ rings, mid, school, height: Math.max(school ? 9 : 5.5, told) }];
    });
  const roads = map
    .querySourceFeatures('openfreemap', { sourceLayer: 'transportation' })
    .flatMap((feature) => {
      const { properties } = feature;
      const geometry = feature.geometry as Shape | Line;
      const [wide, bright] = ROADS[String(properties.class)] ?? [0, 0];
      if (wide === 0) return [];
      const lines: number[][][] =
        geometry.type === 'LineString'
          ? [geometry.coordinates]
          : geometry.type === 'MultiLineString'
            ? geometry.coordinates
            : [];
      return lines.flatMap((one): Road[] => {
        const line = one.map(([lon = 0, lat = 0]): Point => mercator({ lon, lat }));
        if (line.length < 2 || !once('road', line)) return [];
        let far = 0;
        const along = line.map((at, i) => {
          const last = line[i - 1] ?? at;
          far += Math.hypot(at[0] - last[0], at[1] - last[1]) / meter;
          return far;
        });
        return [{ line, wide, bright, along }];
      });
    });

  const free = [...areas('water'), ...areas('park'), ...areas('landuse')]
    .filter(({ props }) => props.class !== 'residential')
    .map(({ rings }) => rings[0] ?? []);
  houses.push(...standIns({ heart, meter, houses, roads, grounds, free }));

  // The school's middle, and across which way it is long.
  const own = houses.filter(({ school }) => school).map(({ rings }) => rings[0] ?? []);
  const largest = Math.max(0, ...own.map(area));
  const main = own.filter((ring) => area(ring) > largest * 0.2).flat();
  let best = { axis: 20, hub: heart as Point, half: 45, deep: Infinity };
  for (let turn = 0; turn < 180 && main.length > 0; turn += 3) {
    const [c, n] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    const us = main.map(([x, y]) => x * c + y * n);
    const vs = main.map(([x, y]) => -x * n + y * c);
    const [u0, u1] = [Math.min(...us), Math.max(...us)];
    const [v0, v1] = [Math.min(...vs), Math.max(...vs)];
    if (v1 - v0 < best.deep) {
      const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
      const half = Math.max(u1 - u0, (v1 - v0) * 1.45) / 2 / meter;
      best = { axis: turn, hub: [u * c - v * n, u * n + v * c], half, deep: v1 - v0 };
    }
  }
  // Half a meter to each side of a line: both in the school, and it is a cut of the map's.
  const parts = houses.filter(({ school }) => school);
  const within = (at: Point): boolean =>
    parts.some(({ rings }) => rings.reduce((odd, ring) => odd !== inside(at, ring), false));
  const whole = houses.map((house): House => {
    if (!house.school || parts.length < 2) return house;
    const seams = house.rings.flatMap((ring, r) =>
      ring.flatMap(([ax, ay], k) => {
        const [bx, by] = ring[(k + 1) % ring.length] ?? [ax, ay];
        const long = Math.hypot(bx - ax, by - ay) || 1;
        const [ox, oy] = [(((ay - by) / long) * meter) / 2, (((bx - ax) / long) * meter) / 2];
        const [x, y] = [(ax + bx) / 2, (ay + by) / 2];
        return within([x + ox, y + oy]) && within([x - ox, y - oy])
          ? [`${String(r)} ${String(k)}`]
          : [];
      }),
    );
    return { ...house, seams: new Set(seams) };
  });
  return {
    heart,
    meter,
    hub: best.hub,
    axis: best.axis,
    half: Math.max(25, best.half),
    houses: whole,
    roads,
    grounds,
  };
}

/** The same number from 0 to 1 for the same two. */
const chance = (a: number, b: number): number => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/**
 * Plain toy houses for a town whose houses the map does not know: along its real small streets, and
 * only where it knows of hardly any. A school it does not know stands as one plain block. They are a
 * drawing of a town at night, and nobody's house.
 */
function standIns({
  heart,
  meter,
  houses,
  roads,
  grounds,
  free,
}: Pick<City, 'heart' | 'meter' | 'houses' | 'roads' | 'grounds'> & {
  /** Where nobody lives: water, parks, and grounds of other kinds. */
  readonly free: readonly Ring[];
}): House[] {
  const made: House[] = [];
  const block = (mid: Point, turn: number, long: number, deep: number, height: number): House => {
    const [c, n] = [(Math.cos(turn) * meter) / 2, (Math.sin(turn) * meter) / 2];
    const corner = (u: number, v: number): Point => [
      mid[0] + u * long * c - v * deep * n,
      mid[1] + u * long * n + v * deep * c,
    ];
    const ring = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    return { rings: [ring], mid, school: false, height };
  };
  // Squares of a hundred meters, so each spot asks only its own neighbors.
  const square = 100 * meter;
  const cells = <T>(all: readonly T[], at: (one: T) => Point): ((near: Point) => T[]) => {
    const kept = new Map<string, T[]>();
    const add = (one: T): void => {
      const [x, y] = at(one);
      const key = `${String(Math.floor(x / square))} ${String(Math.floor(y / square))}`;
      kept.set(key, [...(kept.get(key) ?? []), one]);
    };
    all.forEach(add);
    return ([x, y]) =>
      [-1, 0, 1].flatMap((i) =>
        [-1, 0, 1].flatMap(
          (k) =>
            kept.get(
              `${String(Math.floor(x / square) + i)} ${String(Math.floor(y / square) + k)}`,
            ) ?? [],
        ),
      );
  };
  const off = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]) / meter;
  const known = cells(houses, ({ mid }) => mid);
  const steps = roads.flatMap(({ line, along, wide }, road) => {
    const long = along.at(-1) ?? 0;
    return Array.from({ length: Math.floor(long / 10) + 1 }, (_, i) => {
      const n = Math.max(
        1,
        along.findIndex((one) => one >= i * 10),
      );
      const [a = heart, b = heart] = [line[n - 1], line[n]];
      const [from = 0, to = 1] = [along[n - 1], along[n]];
      const share = clamp((i * 10 - from) / Math.max(1e-6, to - from));
      const at: Point = [mix(a[0], b[0], share), mix(a[1], b[1], share)];
      return { at, road, i, wide, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    });
  });
  const paved = cells(steps, ({ at }) => at);
  if (!houses.some(({ school }) => school)) {
    const near = [...steps].sort((a, b) => off(a.at, heart) - off(b.at, heart))[0];
    made.push({ ...block(heart, near?.turn ?? 0, 74, 30, 10), school: true });
  }
  const taken: Point[] = [];
  for (const { at, road, i, wide, turn } of steps) {
    if (i % 2 === 1 || wide > 10 || off(at, heart) > 1300) continue;
    for (const side of [-1, 1]) {
      const dice = chance(road * 3 + i, side);
      if (dice > 0.86) continue;
      const away = (wide / 2 + 11 + 3 * dice) * side * meter;
      const mid: Point = [at[0] - Math.sin(turn) * away, at[1] + Math.cos(turn) * away];
      if (known(mid).filter((house) => off(house.mid, mid) < 95).length > 3) continue;
      if (known(mid).some((house) => off(house.mid, mid) < 26)) continue;
      if (off(mid, heart) < 62 || [...grounds, ...free].some((ring) => inside(mid, ring))) continue;
      if (paved(mid).some((other) => off(other.at, mid) < other.wide / 2 + 9)) continue;
      if (taken.some((other) => off(other, mid) < 15)) continue;
      taken.push(mid);
      made.push(block(mid, turn + 0.1 * (dice - 0.4), 9 + 5 * dice, 8 + 3 * dice, 5.6 + 3 * dice));
    }
  }
  return made;
}

/** Warm windows, from a lamp to a television, and the school's own. */
const PANES = [
  [255, 214, 140],
  [255, 186, 104],
  [255, 232, 188],
] as const;

/**
 * The town at night: its streets, cars on them, every house dark with a few windows lit, the
 * school in a warm light of its own: blue is only for a school that closed. `here` from 0 to 1 is
 * how much of it stands; `lit` how brightly the school does.
 */
export function drawCity(
  g: G,
  sight: Sight,
  city: City,
  {
    t,
    here,
    lit,
    closed = 0,
    rows,
    windows = () => 1,
  }: {
    t: number;
    here: number;
    lit: number;
    /** How far the school's light has gone from warm to the blue of a closed one. */
    closed?: number;
    /** How many rows of windows the school has: as many as its height holds when left out. */
    rows?: number | undefined;
    /** How far the windows of the house at this place are lit. */
    windows?: (at: Point) => number;
  },
): void {
  if (here <= 0) return;
  const { see, scale } = sight;
  /** A part of the school in its warm light, or in the blue one. */
  const own = (warm: Ink, blue: Ink): Ink => [
    mix(warm[0], blue[0], closed),
    mix(warm[1], blue[1], closed),
    mix(warm[2], blue[2], closed),
  ];
  const glow = own([255, 206, 140], [96, 190, 255])
    .map((part) => part.toFixed(0))
    .join(' ');
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const shown = ([x, y, deep]: readonly [number, number, number], more = 0): boolean =>
    deep > 60 && x > -more && x < W + more && y > -more && y < H + more;

  // Streets: a wide soft light, and a line in it.
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'butt';
  for (const [wide, much] of [
    [2.2, 0.06],
    [1, 0.24],
  ] as const) {
    for (const road of city.roads) {
      g.beginPath();
      let on = false;
      let any = false;
      for (const at of road.line) {
        const seen = see(at);
        if (seen[2] < 60) on = false;
        else {
          if (on) g.lineTo(seen[0], seen[1]);
          else g.moveTo(seen[0], seen[1]);
          on = true;
          any ||= shown(seen, 500);
        }
      }
      if (!any) continue;
      g.lineWidth = Math.max(1.2, road.wide * scale * 1.6) * wide;
      g.strokeStyle = `rgb(255 214 160 / ${(much * road.bright * here).toFixed(3)})`;
      g.stroke();
    }
  }
  // Cars: white towards us, warm red away.
  city.roads.forEach(({ along, line, wide, bright }, i) => {
    const long = along.at(-1) ?? 0;
    if (long < 60 || bright < 0.6) return;
    const count = Math.max(1, Math.round(long / 130));
    for (let k = 0; k < count; k++) {
      const back = chance(i, k) > 0.5;
      const far = (chance(k, i) * long + t * (9 + 6 * chance(i + k, 3))) % long;
      const place = back ? long - far : far;
      const n = Math.max(
        1,
        along.findIndex((one) => one >= place),
      );
      const [a, b] = [line[n - 1], line[n]];
      if (a === undefined || b === undefined) continue;
      const [from = 0, to = 0] = [along[n - 1], along[n]];
      const share = (place - from) / Math.max(1e-6, to - from);
      const side = ((back ? -1 : 1) * wide * city.meter) / 4;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const step = Math.hypot(dx, dy) || 1;
      const seen = see(
        [a[0] + dx * share - (dy / step) * side, a[1] + dy * share + (dx / step) * side],
        1,
      );
      if (!shown(seen)) continue;
      const [, y0] = see(a);
      const [, y1] = see(b);
      const towards = back ? y0 > y1 : y1 > y0;
      const r = Math.max(2.6, 2.6 * scale * 3 * (LENS / seen[2]));
      const light = g.createRadialGradient(seen[0], seen[1], 0, seen[0], seen[1], r * 3);
      const color = towards ? '255 244 220' : '255 120 84';
      const ends = Math.min(1, place / 12, (long - place) / 12);
      light.addColorStop(0, `rgb(${color} / ${(0.95 * here * ends).toFixed(3)})`);
      light.addColorStop(0.3, `rgb(${color} / ${(0.5 * here * ends).toFixed(3)})`);
      light.addColorStop(1, `rgb(${color} / 0)`);
      g.fillStyle = light;
      g.fillRect(seen[0] - r * 3, seen[1] - r * 3, r * 6, r * 6);
    }
  });

  // The school's light on the ground around it.
  const [hx, hy, hd] = see(city.hub);
  if (hd > 60 && lit > 0) {
    const r = Math.min(1100, city.half * 2.6 * scale * 3 * (LENS / hd));
    g.save();
    g.translate(hx, hy);
    g.scale(1, 0.6);
    const spill = g.createRadialGradient(0, 0, 0, 0, 0, r);
    spill.addColorStop(0, `rgb(${glow} / ${(0.34 * lit * here).toFixed(3)})`);
    spill.addColorStop(0.5, `rgb(${glow} / ${(0.1 * lit * here).toFixed(3)})`);
    spill.addColorStop(1, `rgb(${glow} / 0)`);
    g.fillStyle = spill;
    g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
    for (const ground of city.grounds) {
      g.beginPath();
      ground.forEach((at, i) => {
        const [x, y] = see(at);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
      g.strokeStyle = `rgb(${glow} / ${(0.3 * lit * here).toFixed(3)})`;
      g.lineWidth = 2;
      g.stroke();
    }
  }
  g.globalCompositeOperation = 'source-over';

  // Houses, far ones first.
  const standing = city.houses
    .map((house, i) => ({ house, i, seen: see(house.mid) }))
    .filter(({ seen, house }) => shown(seen, house.school ? 900 : 260))
    .sort((a, b) => b.seen[2] - a.seen[2]);
  const [ex, ey] = sight.room.eye;
  for (const { house, i, seen } of standing) {
    const { rings, school } = house;
    const near = LENS / seen[2];
    // Far ones go into the night.
    const clear = 1 - smooth((seen[2] - 1500) / 2600);
    if (clear < 0.02) continue;
    const up = house.height * 1.2 * here;
    const awake = school ? 1 : windows(house.mid);
    g.globalAlpha = here;
    /** A color, as far into the night as the house is. */
    const tint = (red: number, green: number, blue: number, a = 1): string =>
      `rgb(${mix(5, red, clear).toFixed(0)} ${mix(6, green, clear).toFixed(0)} ${mix(8, blue, clear).toFixed(0)} / ${a.toFixed(3)})`;
    for (const [r0, ring] of rings.entries()) {
      const n = ring.length;
      let turned = 0;
      ring.forEach(([ax, ay], k) => {
        const [bx, by] = ring[(k + 1) % n] ?? [ax, ay];
        turned +=
          (ax - house.mid[0]) * (by - house.mid[1]) - (bx - house.mid[0]) * (ay - house.mid[1]);
      });
      const way = Math.sign(turned) * (ring === rings[0] ? 1 : -1);
      const walls = ring
        .map((a, k) => {
          const b = ring[(k + 1) % n] ?? a;
          const [ax, ay] = sight.ground(a);
          const [bx, by] = sight.ground(b);
          return {
            a,
            b,
            k,
            ax,
            ay,
            bx,
            by,
            long: Math.hypot(b[0] - a[0], b[1] - a[1]) / city.meter,
          };
        })
        .filter(
          ({ ax, ay, bx, by, long, k }) =>
            house.seams?.has(`${String(r0)} ${String(k)}`) !== true &&
            long > 0.4 &&
            way * ((by - ay) * (ex - ax) - (bx - ax) * (ey - ay)) > 0,
        )
        .sort((one, two) => one.ay + one.by - two.ay - two.by);
      for (const { a, b, k, ax, ay, bx, by, long } of walls) {
        const corners = [see(a), see(b), see(b, up), see(a, up)] as const;
        const [p, q, r, s] = corners;
        const face = Math.abs(bx - ax) / (Math.hypot(bx - ax, by - ay) || 1);
        g.beginPath();
        g.moveTo(p[0], p[1]);
        for (const [x, y] of [q, r, s]) g.lineTo(x, y);
        g.closePath();
        const tone = mix(0.55, 1, face);
        const side = own([150, 104, 62], [44, 104, 150]);
        g.fillStyle = school
          ? tint(
              mix(34, side[0], lit) * tone,
              mix(33, side[1], lit) * tone,
              mix(38, side[2], lit) * tone,
            )
          : tint(34 * tone, 33 * tone, 38 * tone);
        g.fill();
        // Windows: as many as the wall holds, a third of them lit.
        const px = scale * 3 * near;
        const gap = Math.max(4.6, 7 / px);
        const columns = Math.min(16, Math.floor(long / gap));
        const fits = Math.min(24, Math.max(1, Math.floor(house.height / Math.max(3.5, 7 / px))));
        const floors = school ? (rows ?? fits) : fits;
        if (px < 0.7 || columns < 1) continue;
        const [w, h] = [0.58, school && rows === 1 ? 0.36 : 0.54];
        const put = (u: number, v: number): readonly [number, number] => {
          const [lx, ly] = [mix(p[0], s[0], v), mix(p[1], s[1], v)];
          const [mx, my] = [mix(q[0], r[0], v), mix(q[1], r[1], v)];
          return [mix(lx, mx, u), mix(ly, my, u)];
        };
        const shining: [number, number][][] = [[], [], []];
        for (let c = 0; c < columns; c++) {
          for (let f = 0; f < floors; f++) {
            const dice = chance(i * 3.1 + k * 7.7 + c * 1.3, f + 0.5);
            if (dice < (school ? 0.8 : 0.5)) shining[Math.floor(dice * 97) % 3]?.push([c, f]);
          }
        }
        shining.forEach((panes, pane) => {
          if (panes.length === 0) return;
          g.beginPath();
          for (const [c, f] of panes) {
            const [u0, v0] = [(c + 0.5 - w / 2) / columns, (f + 0.52 - h / 2) / floors];
            const [u1, v1] = [u0 + w / columns, v0 + h / floors];
            g.moveTo(...put(u0, v0));
            g.lineTo(...put(u1, v0));
            g.lineTo(...put(u1, v1));
            g.lineTo(...put(u0, v1));
            g.closePath();
          }
          const [red, green, low] = PANES[pane] ?? PANES[0];
          g.fillStyle = school
            ? tint(...own([255, 240, 208], [206, 240, 255]), mix(0.2, 0.97, lit))
            : tint(red, green, low, 0.94 * awake);
          g.fill();
        });
      }
    }
    g.beginPath();
    for (const ring of rings) {
      ring.forEach((at, k) => {
        const [x, y] = see(at, up);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.closePath();
    }
    const roof = own([96, 66, 40], [28, 66, 98]);
    g.fillStyle = school
      ? tint(mix(23, roof[0], lit), mix(23, roof[1], lit), mix(27, roof[2], lit))
      : tint(23, 23, 27);
    g.fill('evenodd');
    if (house.seams !== undefined) {
      // Over the cuts its roof is one; the light runs along its real edges alone.
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 2.5;
      for (const cut of [true, false]) {
        g.beginPath();
        rings.forEach((ring, r) => {
          ring.forEach((a, k) => {
            if (house.seams?.has(`${String(r)} ${String(k)}`) !== cut) return;
            const [ax, ay] = see(a, up);
            const [bx, by] = see(ring[(k + 1) % ring.length] ?? a, up);
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
          });
        });
        if (cut) g.stroke();
      }
    }
    g.lineWidth = school ? 3 : Math.min(2.2, Math.max(0.8, 1.5 * near));
    g.strokeStyle = school
      ? tint(...own([255, 224, 172], [127, 212, 255]), mix(0.3, 1, lit))
      : tint(214, 200, 180, 0.42);
    g.stroke();
  }
  g.restore();
}

/**
 * The edge of a town far behind a stage, as a painted cloth: two rows of small houses over the
 * captions, a few windows lit. It slides by as the camera turns; `much` is how clearly it stands.
 */
export function drawEdge(
  g: G,
  { bearing, on, much }: { bearing: number; on: Point; much: number },
): void {
  if (much <= 0) return;
  g.save();
  for (const [row, { foot, high, wide, slide, clear }] of [
    { foot: 742, high: 86, wide: 92, slide: 17, clear: 0.5 },
    { foot: 800, high: 132, wide: 138, slide: 24, clear: 0.85 },
  ].entries()) {
    const shift = bearing * slide + on[0] * slide * 0.9 + 5000;
    const light = much * clear;
    const tint = ([red, green, blue]: readonly [number, number, number], a = 1): string =>
      `rgb(${mix(5, red, light).toFixed(0)} ${mix(6, green, light).toFixed(0)} ${mix(8, blue, light).toFixed(0)} / ${a.toFixed(3)})`;
    const first = Math.floor(shift / wide) - 1;
    for (let i = first; i <= first + Math.ceil(W / wide) + 2; i++) {
      const w = wide * (0.6 + 0.26 * chance(i, row + 1));
      const h = high * (0.62 + 0.75 * chance(i, row + 7) ** 1.6);
      const x = i * wide - shift + wide * 0.2 * chance(i, row + 3);
      const [deep, top] = [w * 0.2, foot - h];
      // Its front, its side, its roof.
      g.fillStyle = tint([38, 37, 43]);
      g.fillRect(x, top, w, h);
      g.fillStyle = tint([22, 22, 27]);
      g.beginPath();
      g.moveTo(x + w, top);
      g.lineTo(x + w + deep, top - deep * 0.7);
      g.lineTo(x + w + deep, foot);
      g.lineTo(x + w, foot);
      g.fill();
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x + deep, top - deep * 0.7);
      g.lineTo(x + w + deep, top - deep * 0.7);
      g.lineTo(x + w, top);
      g.closePath();
      g.fillStyle = tint([28, 28, 33]);
      g.fill();
      g.strokeStyle = tint([214, 200, 180], 0.5);
      g.lineWidth = 2;
      g.stroke();
      const [columns, floors] = [2 + Math.round(chance(i, row + 11)), Math.max(1, Math.round(h / (wide * 0.3)))]; // prettier-ignore
      for (let c = 0; c < columns; c++) {
        for (let f = 0; f < floors; f++) {
          const dice = chance(i * 3.7 + c, f + row * 5);
          if (dice > 0.48) continue;
          const pane = PANES[Math.floor(dice * 97) % 3] ?? PANES[0];
          g.fillStyle = tint(pane, 0.95);
          const [cw, fh] = [w / columns, h / floors];
          g.fillRect(x + (c + 0.26) * cw, top + (f + 0.26) * fh, cw * 0.48, fh * 0.46);
        }
      }
    }
    // They stand in the dark.
    const dark = g.createLinearGradient(0, foot - 70, 0, foot + 12);
    dark.addColorStop(0, 'rgb(5 6 8 / 0)');
    dark.addColorStop(1, 'rgb(5 6 8)');
    g.fillStyle = dark;
    g.fillRect(0, foot - 70, W, 84);
  }
  g.restore();
}

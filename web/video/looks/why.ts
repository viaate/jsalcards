/**
 * One school, one light, one phrase at a time. The school stands lit under the headline; as the
 * voice says where it is, the camera jumps out to the whole country and dives back to it. It is
 * dark then but for one point, until the turn of the story, when the light runs through it. At
 * the end the camera leaves for good, and that light is one of every school on the map.
 */
import type { ExpressionSpecification } from 'maplibre-gl';

import { BASEMAP_IDS } from '../../src/map/basemap/ids';
import { mercator } from '../camera.ts';
import { coreOf, drawLights } from '../lights.ts';
import { SAFE, clamp, line, smooth } from './look.ts';
import type { Look } from './look.ts';
import { PLAYS, PLAYS_CLEAR } from './plays.ts';
import type { Phrase } from '../phrases.ts';
import type { WhyJob } from '../spoken-job.ts';
import { CREDIT, openStreet } from '../street.ts';
import type { Lean } from '../street.ts';
import { ADDRESS } from '../words.ts';

export const BLUE = '#7fd4ff';
const W = 1080;
const H = 1920;
const WIDE = SAFE.right - SAFE.left;

/** Where the school stands on the screen, in CSS pixels, while the camera is at the streets. */
const HOME = { x: 160, y: 346 };
/** The map's lens: MapLibre's own, 36.87 degrees, over 640 pixels. */
export const LENS = 320 / Math.tan((36.87 * Math.PI) / 360);
const EARTH = 40_075_016.7;
/** The whole country, where the apps leave it clear. */
const COUNTRY = { lon: -95.9, lat: 38.4, zoom: 2.06, x: 180, y: 422 };
/** Where the street tiles end, and with them the credit. */
const STREETS = 6.9;
/** Where the map's own coasts and state lines have wholly given way to the street tiles' (from 7 on). */
const HANDED = 8.6;

/** The least time, in seconds, from the school to every school on the map. */
const LEAVE = 3;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Starts and stops with no jolt at all. */
const glide = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
};
const plain = (word: string): string => word.toLowerCase().replaceAll(/[^\p{L}\p{N}.]|\.$/gu, '');

export type Point = readonly [x: number, y: number];
export type Ring = readonly Point[];

/** A building: its walls' lines on the world (0 to 1), and how high they stand, in meters. */
interface Block {
  readonly rings: readonly Ring[];
  readonly height: number;
}

/** A pose of the camera and how it goes on moving while it is held, for each second. */
interface Pose {
  readonly zoom: number;
  readonly pitch: number;
  readonly bearing: number;
  readonly in: number;
  readonly turn: number;
  /** 1 with every school of the story in the middle, 0 with the one it is on. */
  readonly all: number;
}

/** The camera goes to `pose` from `at` on, and is there `long` seconds later. */
interface Move {
  readonly at: number;
  readonly long: number;
  readonly pose: Pose;
}

export function inside([x, y]: Point, ring: Ring): boolean {
  let odd = false;
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length] ?? [0, 0];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  });
  return odd;
}

export const middle = (ring: Ring): Point => [
  ring.reduce((sum, [x]) => sum + x, 0) / ring.length,
  ring.reduce((sum, [, y]) => sum + y, 0) / ring.length,
];

/** What a feature of the tiles may be, as far as this picture draws it. */
export type Shape =
  | { readonly type: 'Polygon'; readonly coordinates: number[][][] }
  | { readonly type: 'MultiPolygon'; readonly coordinates: number[][][][] }
  | { readonly type: 'other' };

/** The outlines of a feature of the tiles, on the world. */
export function outlines(shape: Shape): Ring[][] {
  const world = (ring: number[][]): Ring =>
    ring.map(([lon = 0, lat = 0]) => mercator({ lon, lat }));
  if (shape.type === 'Polygon') return [shape.coordinates.map(world)];
  if (shape.type === 'MultiPolygon') return shape.coordinates.map((one) => one.map(world));
  return [];
}

/** What the voice says while the camera is on it: the caption, as large as its rows allow. */
function captions(root: HTMLElement, phrases: readonly Phrase[], top: number) {
  const box = line(root, {
    left: `${String(SAFE.left)}px`,
    top: `${String(top)}px`,
    letterSpacing: '-0.025em',
    lineHeight: '1.1',
  });
  const width = (words: string): number => {
    box.style.fontSize = '100px';
    box.textContent = words;
    return box.getBoundingClientRect().width / 100;
  };
  /** Each phrase cut in the two rows that let it stand largest, or one if that is large enough. */
  const set = phrases.map((phrase) => {
    const texts = phrase.words.map(({ text }) => text);
    const row = (from: number, to?: number): string => texts.slice(from, to).join(' ');
    let best = { cut: texts.length, size: Math.min(36, WIDE / width(row(0))) };
    let most = Infinity;
    if (best.size < 30) {
      for (let cut = 1; cut < texts.length; cut++) {
        const wide = Math.max(width(row(0, cut)), width(row(cut)));
        if (wide < most) best = { cut, size: Math.min(36, WIDE / wide) };
        most = Math.min(most, wide);
      }
    }
    return { phrase, ...best };
  });
  box.textContent = '';
  let shown = -1;
  let spans: HTMLElement[] = [];
  return (t: number): void => {
    let now = -1;
    set.forEach(({ phrase }, i) => {
      if (phrase.from <= t + 1e-6 && t < phrase.to + 0.5) now = i;
    });
    const one = set[now];
    if (now !== shown) {
      shown = now;
      box.textContent = '';
      spans = [];
      if (one !== undefined) {
        box.style.fontSize = `${one.size.toFixed(2)}px`;
        one.phrase.words.forEach(({ text }, i) => {
          if (i === one.cut) box.append(document.createElement('br'));
          else if (i > 0) box.append(' ');
          const span = document.createElement('span');
          span.textContent = text;
          box.append(span);
          spans.push(span);
        });
      }
    }
    one?.phrase.words.forEach(({ from }, i) => {
      const span = spans[i];
      if (span !== undefined)
        span.style.opacity = mix(0.78, 1, clamp((t - from) * 15 + 1)).toFixed(2);
    });
  };
}

export const look: Look<WhyJob> = async (job, { g, words }) => {
  /** Every school of the story, on the world: a district may have closed whole. */
  const places = job.places.map(mercator);
  const nearest = middle(places);
  // The camera is on the one the story names, or the one in their middle.
  const [central = { lon: 0, lat: 0 }] = [...job.places].sort((a, b) => {
    const from = (one: { lon: number; lat: number }): number => {
      const [x, y] = mercator(one);
      return Math.hypot(x - nearest[0], y - nearest[1]);
    };
    return from(a) - from(b);
  });
  const school = job.places[job.visit ?? -1] ?? central;
  const heart = mercator(school);
  const { phrases, seconds } = job;
  const spokenWords = phrases.flatMap((phrase) => phrase.words);
  /** When the voice starts to say this. */
  const said = (what: string): number => {
    const at = spokenWords.findIndex((_, i) =>
      spokenWords
        .slice(i, i + 4)
        .map(({ text }) => text)
        .join(' ')
        .startsWith(what),
    );
    const word = spokenWords[at];
    if (word === undefined) throw new Error(`the voice does not say "${what}"`);
    return word.from;
  };

  // The story's beats, from the voice.
  const lines = [...new Set(phrases.map((phrase) => phrase.line))];
  const of = (at: number): Phrase[] => phrases.filter((phrase) => phrase.line === lines[at]);
  const starts = lines.map((_, i) => of(i)[0]?.from ?? 0);
  const smallAt = starts[1] ?? 2;
  // The place comes first, then what happened there, which may begin within the same line. The
  // light is one point there, and runs through the building at the next line's turn.
  const placed = of(1).flatMap((phrase) => phrase.words);
  const stop = placed.findIndex(({ text }) => text.endsWith('.'));
  const darkAt = placed[stop + 1]?.from ?? starts[2] ?? smallAt;
  const turning = of(2);
  const hitAt = turning[1]?.from ?? turning[0]?.from ?? darkAt;
  /** She tells on while the camera leaves: the last phrase that gives it LEAVE seconds or more. */
  const outAt =
    phrases.findLast(({ from }) => seconds - from >= LEAVE && from > hitAt + 1)?.from ??
    seconds - LEAVE;
  /** When the country is under the picture, and the name comes in over it. */
  const siteAt = outAt + 1.1;
  /** Seconds: out to the country, and back down. */
  const RISE = 0.75;
  const diveAt = smallAt + 0.7;
  const dive = Math.min(1.8, Math.max(1.3, darkAt - diveAt));

  // The map's own dots end at one zoom, all at once, and the camera crosses it at speed: this
  // picture draws every school itself, below, and they come and go with the distance.
  const street = await openStreet({ ...school, zoom: 15.5, pitch: 0, bearing: 0 }, []);
  const { map } = street;
  const pad = ({ x, y }: { x: number; y: number }): void => {
    map.setPadding({
      left: Math.max(0, 2 * x - 360),
      right: Math.max(0, 360 - 2 * x),
      top: Math.max(0, 2 * y - 640),
      bottom: Math.max(0, 640 - 2 * y),
    });
  };

  // The streets a step brighter than the site's, as the light picks them out below; every building
  // up off the ground.
  map.addLayer(
    {
      id: 'blocks',
      type: 'fill-extrusion',
      source: 'openfreemap',
      'source-layer': 'building',
      minzoom: 14,
      paint: {
        'fill-extrusion-color': '#22262a',
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14.2,
          0,
          15.4,
          ['coalesce', ['get', 'render_height'], 5],
        ],
        // Over a whole step of the zoom: the camera is fast, and a town must not be there all at once.
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1],
        'fill-extrusion-vertical-gradient': true,
      },
    },
    'us-mask',
  );
  // The site hands its own lines over to the street tiles within half a step of the zoom. The camera
  // here goes through that in one frame, so it takes longer, and the roads go before they end.
  const ramp = (from: number, to: number, low: number, high: number): ExpressionSpecification => [
    'interpolate',
    ['linear'],
    ['zoom'],
    from,
    low,
    to,
    high,
  ];
  /** At once: a picture is a function of its time, and a fade of the map's own is not. */
  const still = { duration: 0 } as never;
  const handed: readonly string[] = [BASEMAP_IDS.usStates, BASEMAP_IDS.usOutline];
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'line' || !('source' in layer)) continue;
    const tiles = layer.source === 'openfreemap';
    const road = tiles && layer['source-layer'] === 'transportation';
    const own = !tiles && handed.includes(layer.id);
    if (!own && !road && !(tiles && /^(water|boundary)$/.test(layer['source-layer'] ?? '')))
      continue;
    if (own) map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, HANDED);
    map.setPaintProperty(layer.id, 'line-opacity-transition' as 'line-opacity', still);
    map.setPaintProperty(
      layer.id,
      'line-opacity',
      road
        ? ramp(7, 9.6, 0, 1)
        : own
          ? ['interpolate', ['linear'], ['zoom'], 5.5, 0, 6, 1, 7, 1, HANDED, 0]
          : ramp(7, HANDED, 0, 1),
    );
  }
  map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: 0.45, position: [1.3, 200, 40] });

  // The school's own grounds and buildings, out of the same tiles.
  await street.draw(g, { ...school, zoom: 15.5, pitch: 0, bearing: 0 });
  const read = (layer: string): { rings: Ring[]; props: Record<string, unknown> }[] => {
    const seen = new Set<string>();
    return map.querySourceFeatures('openfreemap', { sourceLayer: layer }).flatMap((feature) =>
      outlines(feature.geometry as Shape).flatMap((rings) => {
        const key = JSON.stringify(rings[0]?.map(([x, y]) => [x.toFixed(8), y.toFixed(8)]));
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ rings, props: feature.properties }];
      }),
    );
  };
  const grounds = read('landuse')
    .filter(({ props, rings }) => props.class === 'school' && inside(heart, rings[0] ?? []))
    .map(({ rings }) => rings[0] ?? []);
  const meter = 1 / (EARTH * Math.cos((school.lat * Math.PI) / 180));
  const away = ([x, y]: Point): number => Math.hypot(x - heart[0], y - heart[1]) / meter;
  /** Meters from the school's point to the nearest of a building's walls. */
  const edgeAway = (ring: Ring): number =>
    Math.min(
      ...ring.slice(1).map((b, i) => {
        const a = ring[i] ?? b;
        const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
        const along = ((heart[0] - a[0]) * ux + (heart[1] - a[1]) * uy) / (ux * ux + uy * uy || 1);
        return away([a[0] + ux * clamp(along), a[1] + uy * clamp(along)]);
      }),
    );
  const blocks: Block[] = read('building')
    .filter(({ rings }) => {
      const ring = rings[0] ?? [];
      const at = middle(ring);
      // The point is in it or at its wall; or it stands on the school's own grounds.
      if (inside(heart, ring) || edgeAway(ring) < 12) return true;
      return grounds.length > 0
        ? grounds.some((ground) => inside(at, ground)) && away(at) < 400
        : away(at) < 30;
    })
    .map(({ rings, props }) => ({
      rings,
      height: Math.max(9, Number(props.render_height ?? 0)),
    }));

  // The camera looks at the middle of the buildings, across their long side, from as near as they
  // are large: a small school is seen from nearer than a wide one.
  const area = (ring: Ring): number =>
    Math.abs(
      ring.reduce((sum, [ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length] ?? [ax, ay];
        return sum + (ax - heart[0]) * (by - heart[1]) - (bx - heart[0]) * (ay - heart[1]);
      }, 0) / 2,
    );
  const largest = Math.max(0, ...blocks.map(({ rings }) => area(rings[0] ?? [])));
  /** The buildings by themselves, their walls in pieces of two meters: not a shed at the gate. */
  const solids = blocks
    .filter(({ rings }) => area(rings[0] ?? []) > largest * 0.05)
    .map(({ rings, height }, own, all) => {
      const within = (at: Point): boolean =>
        all.some(
          (one, k) =>
            (k === own || one.height >= height) &&
            one.rings.reduce((odd, ring) => odd !== inside(at, ring), false),
        );
      const pieces = rings.flatMap((ring) =>
        ring.slice(0, -1).flatMap((a, i) => {
          const b = ring[i + 1] ?? a;
          const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const count = Math.max(1, Math.ceil(long / meter / 2));
          // Half a meter to each side of the wall.
          const side: Point = [
            ((a[1] - b[1]) / (long || 1)) * meter * 0.5,
            ((b[0] - a[0]) / (long || 1)) * meter * 0.5,
          ];
          return Array.from({ length: count }, (_, k) => {
            const from: Point = [mix(a[0], b[0], k / count), mix(a[1], b[1], k / count)];
            const to: Point = [mix(a[0], b[0], (k + 1) / count), mix(a[1], b[1], (k + 1) / count)];
            return { from, to, mid: middle([from, to]) };
          }).filter(
            // The map cuts one building into parts: where two meet, no wall stands.
            ({ mid: [x, y] }) =>
              !(within([x + side[0], y + side[1]]) && within([x - side[0], y - side[1]])),
          );
        }),
      );
      return { rings, height, pieces, mid: middle(rings[0] ?? []) };
    });
  const main = blocks
    .filter(({ rings }) => area(rings[0] ?? []) > largest * 0.2)
    .flatMap(({ rings }) => rings[0] ?? []);
  const { axis, hub, half } = ((): { axis: number; hub: Point; half: number } => {
    let best = { axis: 20, hub: heart as Point, half: 45, deep: Infinity };
    if (main.length === 0) return best;
    for (let turn = 0; turn < 180; turn += 3) {
      const [c, n] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      const us = main.map(([x, y]) => x * c + y * n);
      const vs = main.map(([x, y]) => -x * n + y * c);
      const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
      if (v1 - v0 < best.deep) {
        const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
        // A deep building counts as a wider one, so its name below it stays clear.
        const long = Math.max(u1 - u0, (v1 - v0) * 1.45) / 2 / meter;
        best = { axis: turn, hub: [u * c - v * n, u * n + v * c], half: long, deep: v1 - v0 };
      }
    }
    return best;
  })();
  const spot: Point = [
    mix(Math.min(...places.map(([x]) => x)), Math.max(...places.map(([x]) => x)), 0.5),
    mix(Math.min(...places.map(([, y]) => y)), Math.max(...places.map(([, y]) => y)), 0.5),
  ];
  /** Where the camera looks: at the buildings, or for a district at all of its schools. */
  const middleOf = (all: number): Point =>
    places.length > 1 ? [mix(hub[0], spot[0], all), mix(hub[1], spot[1], all)] : hub;
  const degrees = ([x, y]: Point): { lon: number; lat: number } => ({
    lon: x * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  });
  const reachMain = Math.max(40, ...main.map(away));
  /** The zoom at which the buildings are `wide` CSS pixels from end to end. */
  const zoomTo = (wide: number): number =>
    Math.min(17.7, Math.max(15.2, Math.log2(wide / (2 * Math.max(25, half) * meter * 512))));

  const home = zoomTo(212);
  const moves: Move[] = [
    {
      at: -0.35,
      long: 1.9,
      pose: { zoom: home, pitch: 56, bearing: axis - 32, in: 0.05, turn: 5, all: 0 },
    },
  ];
  /** From where the whole town is seen, or every school of the story. */
  const span = Math.max(
    0,
    ...places.map(([x, y]) => 2 * Math.max(Math.abs(x - spot[0]), Math.abs(y - spot[1]) * 0.9)),
  );
  const over = Math.max(9, Math.min(14.45, Math.log2(200 / 512 / Math.max(span, 1e-9))));
  // One line, one move, always turning the same way: down to the school from over its town, then
  // around it, near and less near, until the way out.
  const near = [380, 270, 330, 215];
  moves.push({
    at: smallAt - 0.12,
    long: RISE,
    pose: { zoom: over, pitch: 46, bearing: axis + 2, in: -0.03, turn: 8, all: 1 },
  });
  [darkAt, ...starts.slice(2).filter((from) => from > darkAt + 0.01 && from < outAt - 1)].forEach(
    (from, k) => {
      moves.push({
        at: from - 0.12,
        long: 1.6,
        pose: {
          zoom: zoomTo(near[k % near.length] ?? 215),
          pitch: k % 2 === 0 ? 63 : 57,
          bearing: axis + 32 + 42 * k,
          in: 0.05,
          turn: 7,
          all: 0,
        },
      });
    },
  );
  const pose = (t: number): Pose =>
    moves.reduce<Pose>(
      (from, { at, long, pose: to }) => {
        const share = glide((t - at) / long);
        const held = Math.max(0, t - at);
        return {
          zoom: mix(from.zoom, to.zoom + to.in * held, share),
          pitch: mix(from.pitch, to.pitch, share),
          bearing: mix(from.bearing, to.bearing + to.turn * held, share),
          in: 0,
          turn: 0,
          all: mix(from.all, to.all, share),
        };
      },
      { zoom: zoomTo(150), pitch: 46, bearing: axis - 54, in: 0, turn: 0, all: 0 },
    );

  const OUT = 2;
  const country = mercator(COUNTRY);
  /** How far out the camera is, from the streets (0) to the whole country (1). */
  const outward = (t: number): number => {
    const jump = glide((t - smallAt + 0.12) / RISE) * (1 - glide((t - diveAt) / dive));
    const share = clamp((t - outAt + 0.1) / OUT);
    return Math.max(jump, mix(glide(share), smooth(share), 0.35));
  };
  /** Where the buildings stand in the picture: lower under a headline of more rows. */
  let homeY = HOME.y;
  const camera = (t: number): Lean & { x: number; y: number; on: Point; all: number } => {
    const seat = play?.seat(t);
    const close = seat === undefined ? pose(t) : { ...pose(t), ...seat, all: 0 };
    const way = outward(t);
    const far = farZoom(t);
    const zoom = mix(close.zoom, far, way);
    const all = clamp((2 ** -close.zoom - 2 ** -home) / Math.max(1e-12, 2 ** -over - 2 ** -home));
    const [x, y] = seat?.on ?? middleOf(close.all > 0 ? all : 0);
    const flat = smooth(way * 1.35);
    const bearing = mix(close.bearing, 360 * Math.round(close.bearing / 360), flat);
    // The place glides over the picture, from where it stands to where it is in the country, so
    // it is never lost at an edge on the way.
    const wide = 512 * 2 ** far;
    const [dx, dy] = [(x - country[0]) * wide * way, (y - country[1]) * wide * way];
    const turned = (bearing * Math.PI) / 180;
    const world = 512 * 2 ** zoom;
    const on: Point = [
      x - (dx * Math.cos(turned) - dy * Math.sin(turned)) / world,
      y - (dx * Math.sin(turned) + dy * Math.cos(turned)) / world,
    ];
    return {
      ...degrees(on),
      on,
      all: close.all,
      zoom,
      pitch: close.pitch * (1 - flat),
      bearing,
      x: mix(seat?.x ?? HOME.x, COUNTRY.x, way),
      y: mix(seat?.y ?? homeY, COUNTRY.y, way),
    };
  };

  // The first line is the headline: what comes before the reason, then the reason, large.
  const opening = of(0).flatMap((phrase) => phrase.words);
  const heard = opening.map(({ text }) => plain(text));
  const because = heard.lastIndexOf('because');
  const whatFor = heard.indexOf('for');
  const cutAt =
    because >= 0
      ? because + (heard[because + 1] === 'of' ? 2 : 1)
      : whatFor > 0
        ? whatFor + 1
        : opening.length - (of(0).at(-1)?.words.length ?? 1);
  const reasonAt = opening[cutAt]?.from ?? 1;
  /** When the light beats: at the reason, the turn, the way out, and the story's last words. */
  const pulses = [reasonAt, hitAt, outAt, phrases.at(-1)?.from ?? siteAt];

  // Every school, for the end: where each is on the world, and how far from ours.
  const count = job.dots.length / 2;
  const every = new Float64Array(count * 2);
  const far = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y] = mercator({ lon: job.dots[i * 2] ?? 0, lat: job.dots[i * 2 + 1] ?? 0 });
    every[i * 2] = x;
    every[i * 2 + 1] = y;
    far[i] = Math.hypot(x - heart[0], y - heart[1]);
  }

  if (PLAYS[job.story] !== undefined) {
    // Nor are the flat shapes of buildings drawn under those that stand.
    for (const layer of map.getStyle().layers) {
      if (layer.id !== 'blocks' && 'source-layer' in layer && layer['source-layer'] === 'building')
        map.setLayoutProperty(layer.id, 'visibility', 'none');
    }
    // The school's own walls are drawn here, and its roof comes off: the map leaves it out.
    const points = solids.flatMap(({ rings }) => {
      const ring = rings[0] ?? [];
      const [xs, ys] = [ring.map(([x]) => x), ring.map(([, y]) => y)];
      const found: Point[] = [];
      for (let i = 1; i < 12; i++) {
        for (let j = 1; j < 12; j++) {
          const at: Point = [
            mix(Math.min(...xs), Math.max(...xs), i / 12),
            mix(Math.min(...ys), Math.max(...ys), j / 12),
          ];
          if (rings.reduce((odd, one) => odd !== inside(at, one), false)) found.push(at);
        }
      }
      // A few, spread over it: the map measures every house of the city against each of them.
      return found.filter((_, i) => i % Math.ceil(found.length / 8) === 0);
    });
    map.setFilter('blocks', [
      'all',
      [
        '>',
        [
          'distance',
          {
            type: 'MultiPoint',
            coordinates: points.map((at) => [degrees(at).lon, degrees(at).lat]),
          },
        ],
        0.5,
      ],
      ...(PLAYS_CLEAR[job.story] ?? []).map(
        ({ lon, lat, meters }) =>
          ['>', ['distance', { type: 'Point', coordinates: [lon, lat] }], meters] as never,
      ),
    ]);
  }

  /** The schools that closed on one real day, in their order: they turn blue at the end. */
  const closings = Array.from({ length: job.closings.length / 2 }, (_, i): Point =>
    mercator({ lon: job.closings[i * 2] ?? 0, lat: job.closings[i * 2 + 1] ?? 0 }),
  );
  /** How near the camera is to the country once it is there: it drifts on a little. */
  const farZoom = (t: number): number => COUNTRY.zoom + 0.035 * Math.max(0, t - outAt - OUT * 0.8);

  /** What this story shows besides the school, if it is one that is acted out. */
  const play = PLAYS[job.story]?.({
    heart,
    hub,
    axis,
    meter,
    said,
    seconds,
    schools: every,
    closed: closings,
    country: ([x, y], t) => {
      const wide = 512 * 2 ** farZoom(t);
      return [3 * (COUNTRY.x + (x - country[0]) * wide), 3 * (COUNTRY.y + (y - country[1]) * wide)];
    },
    within: (at) =>
      solids.some(({ rings }) => rings.reduce((odd, ring) => odd !== inside(at, ring), false)),
    roof: (at) =>
      Math.max(
        0,
        ...solids
          .filter(({ rings }) => rings.reduce((odd, ring) => odd !== inside(at, ring), false))
          .map(({ height }) => height),
      ),
  });

  // The words.
  const headTop = 96;
  const head = line(words, { left: `${String(SAFE.left)}px`, top: `${String(headTop)}px` });
  Object.assign(head.style, { letterSpacing: '-0.025em', lineHeight: '1.1' });
  /** Sets `texts` in at most `most` rows, as large as `size`, `wide` and `high` let them be. */
  const block = (
    texts: string[],
    most: number,
    size: number,
    wide: number,
    high: number,
    gain = 1.12,
  ) => {
    const element = document.createElement('div');
    Object.assign(element.style, { width: 'max-content', whiteSpace: 'pre', fontSize: '100px' });
    head.append(element);
    const wides = new Map<string, number>();
    const width = (from: number, to: number): number => {
      const row = texts.slice(from, to).join(' ');
      element.textContent = row;
      const known = wides.get(row) ?? element.getBoundingClientRect().width;
      wides.set(row, known);
      return known;
    };
    /** The best way to cut the words from `from` on into `rows` rows: its widest row. */
    const cutUp = (from: number, rows: number): { wide: number; cuts: number[] } => {
      if (rows === 1) return { wide: width(from, texts.length), cuts: [] };
      let best = { wide: Infinity, cuts: [] as number[] };
      for (let cut = from + 1; cut <= texts.length - rows + 1; cut++) {
        const rest = cutUp(cut, rows - 1);
        const widest = Math.max(width(from, cut), rest.wide);
        if (widest < best.wide) best = { wide: widest, cuts: [cut, ...rest.cuts] };
      }
      return best;
    };
    let chosen = { size: 0, cuts: [] as number[] };
    for (let rows = 1; rows <= Math.min(most, texts.length); rows++) {
      const { wide: widest, cuts } = cutUp(0, rows);
      const fits = Math.min(size, (100 * wide) / widest, high / rows);
      if (fits > chosen.size * gain) chosen = { size: fits, cuts };
    }
    element.textContent = texts
      .map((text, i) => (i === 0 ? text : `${chosen.cuts.includes(i) ? '\n' : ' '}${text}`))
      .join('');
    element.style.fontSize = `${chosen.size.toFixed(2)}px`;
    return element;
  };
  const texts = opening.map(({ text }) => text);
  // Before it, the caption's own rows where they read well.
  const before = of(0).flatMap((phrase) => {
    const mine = phrase.words.filter((word) => opening.indexOf(word) < cutAt);
    return mine.length === 0 ? [] : [mine.map(({ text }) => text)];
  });
  if (before.length === 2 && before.every((row) => row.length > 1 && row.join(' ').length < 22)) {
    for (const row of before) block(row, 1, 30, WIDE, 60);
  } else block(texts.slice(0, cutAt), 2, 30, WIDE, 60, 1.35);
  const reason = texts.slice(cutAt);
  reason.push((reason.pop() ?? '').replace(/\.$/, ''));
  head.style.letterSpacing = '-0.035em';
  const big = block(reason, 3, 82, WIDE / 1.05, 100);
  Object.assign(big.style, {
    color: BLUE,
    lineHeight: '1',
    marginTop: '3px',
    transformOrigin: '0 60%',
  });

  const where = document.createElement('div');
  where.textContent = job.town;
  Object.assign(where.style, {
    fontSize: '17px',
    letterSpacing: '-0.01em',
    marginTop: '9px',
    width: 'max-content',
  });
  head.append(where);
  // Under y 280 the apps' buttons leave it 220 of the picture's 360.
  where.style.fontSize = `${String(17 * Math.min(1, 220 / where.offsetWidth))}px`;
  homeY += Math.max(0, headTop + head.offsetHeight - 248);

  const told = captions(
    words,
    phrases.filter((phrase) => phrase.line !== lines[0]),
    96,
  );
  // She never says the address: it stands small under her words, and larger at the end.
  const site = line(words, {
    left: `${String(SAFE.left)}px`,
    top: '184px',
    transformOrigin: '0 0',
    letterSpacing: '-0.02em',
    fontSize: '40px',
  });
  site.textContent = ADDRESS;
  site.style.fontSize = `${String((40 * WIDE) / site.getBoundingClientRect().width)}px`;
  // At the end a stranger learns what this is: its name, large, and one short line, which stands
  // for two seconds. All of it is under both rows of her last words, so nothing moves again.
  const brand = line(words, {
    left: `${String(SAFE.left - 2)}px`,
    top: '177px',
    letterSpacing: '-0.045em',
    fontSize: '100px',
    color: BLUE,
    transformOrigin: '0 100%',
  });
  brand.textContent = 'Snowlight';
  brand.style.fontSize = `${String((100 * WIDE) / brand.getBoundingClientRect().width)}px`;
  const about = line(words, {
    left: `${String(SAFE.left)}px`,
    top: '249px',
    letterSpacing: '-0.015em',
    fontSize: '20px',
  });
  about.textContent = 'The chance of a snow day at your school';
  about.style.fontSize = `${String((20 * WIDE) / about.getBoundingClientRect().width)}px`;
  const credit = line(words, {
    left: '8px',
    bottom: '6px',
    fontSize: '7.5px',
    fontWeight: '400',
    color: '#c4c4c4',
  });
  credit.textContent = CREDIT;
  // What the blue lights at the end are, in small type.
  const what = line(words, {
    left: `${String(SAFE.left)}px`,
    top: '304px',
    fontSize: '12.5px',
    fontWeight: '500',
    letterSpacing: '0',
    display: 'flex',
    alignItems: 'center',
    color: '#dfe5ea',
  });
  const mark = document.createElement('span');
  Object.assign(mark.style, {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    background: BLUE,
    marginRight: '6px',
  });
  what.append(mark, job.closed);
  /** When the first of the day's closings comes on, after the name has been read, and the last. */
  const firstAt = Math.max(siteAt + 0.6, (phrases.at(-1)?.from ?? siteAt) - 0.3);
  const lastAt = Math.max(firstAt + 0.8, seconds - 0.35);
  const closesAt = (i: number): number =>
    mix(firstAt, lastAt, i / Math.max(1, closings.length - 1));

  const dust = new OffscreenCanvas(W, H);
  const d = dust.getContext('2d');
  if (d === null) throw new Error('no 2d canvas');
  const pixels = d.createImageData(W, H);
  const sum = new Float32Array(W * H);

  return async (t) => {
    const at = camera(t);
    pad(at);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    await street.draw(g, at);

    // The camera's own sums, so things can stand up from the ground and be drawn by hand.
    const size = 512 * 2 ** at.zoom;
    const [turnCos, turnSin] = [
      Math.cos((at.bearing * Math.PI) / 180),
      Math.sin((at.bearing * Math.PI) / 180),
    ];
    const [leanCos, leanSin] = [
      Math.cos((at.pitch * Math.PI) / 180),
      Math.sin((at.pitch * Math.PI) / 180),
    ];
    /** Picture pixels, and how far from the lens. */
    const see = (dx: number, dy: number, up: number): [number, number, number] => {
      const x = (dx * turnCos + dy * turnSin) * size;
      const y = (-dx * turnSin + dy * turnCos) * size;
      const h = up * meter * size;
      const deep = LENS - y * leanSin - h * leanCos;
      const k = (LENS / Math.max(1, deep)) * 3;
      return [at.x * 3 + x * k, at.y * 3 + (y * leanCos - h * leanSin) * k, deep];
    };
    const flat = ([x, y]: Point, up = 0): [number, number, number] =>
      see(x - at.on[0], y - at.on[1], up);

    const [hx, hy] = flat(heart);
    // Far from the school there is nothing of its night left.
    const gone = smooth((Math.hypot(hx - W / 2, hy - H * 0.65) - 1300) / 2600);
    const near = smooth((at.zoom - 11) / 3.5) * (1 - gone);

    // Night falls off with the distance from the school: its streets are lit, the rest is dark.
    // The site's lines are faint for a map this dark: twice as bright, they read on a phone.
    const lift = smooth((at.zoom - 5.5) / 2);
    if (lift > 0) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.8 * lift;
      g.drawImage(map.getCanvas(), 0, 0, W, H);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    if (near > 0) {
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.translate(hx, hy);
      const press = mix(1, 0.62, at.pitch / 60);
      g.scale(1, press);
      const pool = g.createRadialGradient(0, 0, 0, 0, 0, 1150);
      const dark = Math.round(mix(255, 84, near));
      pool.addColorStop(0, '#fff');
      pool.addColorStop(
        0.3,
        `rgb(${String(mix(255, 206, near))} ${String(mix(255, 212, near))} ${String(mix(255, 220, near))})`,
      );
      pool.addColorStop(1, `rgb(${String(dark)} ${String(dark + 3)} ${String(dark + 6)})`);
      g.fillStyle = pool;
      g.fillRect(-hx, -hy / press, W, H / press);
      g.restore();
    }

    // How far its light has gone through the building: whole, then one point, then whole again.
    const small = smooth((t - smallAt - 0.3) / 0.5);
    const spread = (play?.lit(t) ?? clamp((t - hitAt) / 0.85)) ** 1.2;
    /** How far the roof is off: then only the lines of the walls stand. */
    const open = play?.open(t) ?? 0;
    const lit = mix(reachMain * 1.5, 7, small) + spread * reachMain * 1.5;
    const level = (meters: number): number => 1 - smooth((meters - lit * 0.72) / (lit * 0.5 + 6));
    const solid = smooth((at.zoom - 12.2) / 2);

    if (solid > 0) {
      const path = (ring: Ring, up: number): void => {
        ring.forEach((point, i) => {
          const [x, y] = flat(point, up);
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        });
        g.closePath();
      };
      const whole = mix(1, 0.35, small) + spread * 0.65;
      g.lineJoin = 'round';
      for (const ground of grounds) {
        g.beginPath();
        path(ground, 0);
        g.globalAlpha = solid;
        g.fillStyle = `rgb(127 212 255 / ${(0.09 * whole).toFixed(3)})`;
        g.fill();
        g.strokeStyle = `rgb(127 212 255 / ${(0.5 * whole).toFixed(3)})`;
        g.lineWidth = 2.5;
        g.stroke();
      }
      // The glow it throws on the ground around it.
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(hx, hy);
      g.scale(1, mix(1, 0.55, at.pitch / 60));
      const wide = Math.min(
        900,
        Math.max(60, Math.min(lit, reachMain * 1.6) * 1.9 * meter * size * 3),
      );
      const spill = g.createRadialGradient(0, 0, 0, 0, 0, wide);
      spill.addColorStop(0, 'rgb(127 212 255 / 0.34)');
      spill.addColorStop(0.45, 'rgb(127 212 255 / 0.11)');
      spill.addColorStop(1, 'rgb(127 212 255 / 0)');
      g.fillStyle = spill;
      g.fillRect(-wide, -wide, wide * 2, wide * 2);
      g.restore();

      // Its buildings, far ones first: walls that shine, a roof that is dark but for its edge.
      g.globalAlpha = solid;
      const standing = solids
        .map((block) => ({ ...block, deep: flat(block.mid)[2] }))
        .sort((a, b) => b.deep - a.deep);
      // In a room lit by one lamp the walls far from it are nearly dark.
      const alone = open > 0 ? (play?.dim?.(t) ?? 0) : 0;
      const wall = (color: string, much: number): string | CanvasGradient => {
        if (alone <= 0) return `rgb(${color} / ${String(much)})`;
        const reach = 62 * meter * size * 3;
        const fall = g.createRadialGradient(hx, hy, reach * 0.5, hx, hy, reach);
        fall.addColorStop(0, `rgb(${color} / ${String(much)})`);
        fall.addColorStop(1, `rgb(${color} / ${(much * mix(1, 0.34, alone)).toFixed(3)})`);
        return fall;
      };
      const faint = wall('70 140 184', 0.1);
      const [foot, crest] = [wall('127 212 255', 0.2), wall('140 216 255', 0.62)];
      for (const { rings, height, pieces } of standing) {
        const up = height * smooth((at.zoom - 13.6) / 1.8) * mix(1, 0.7, open);
        const whole = solid * (1 - open);
        if (open > 0) {
          g.globalAlpha = solid * open;
          g.beginPath();
          for (const ring of rings) path(ring, 0);
          g.fillStyle = 'rgb(3 6 9 / 0.86)';
          g.fill('evenodd');
          for (const { from, to } of pieces) {
            const corners = [flat(from), flat(to), flat(to, up), flat(from, up)];
            const [[ax, ay], [bx, by], [cx, cy], [ex, ey]] = corners as [
              [number, number, number],
              [number, number, number],
              [number, number, number],
              [number, number, number],
            ];
            g.beginPath();
            g.moveTo(ax, ay);
            g.lineTo(bx, by);
            g.lineTo(cx, cy);
            g.lineTo(ex, ey);
            g.closePath();
            g.fillStyle = faint;
            g.fill();
          }
          for (const [high, color, wide] of [
            [0, foot, 1.6],
            [up, crest, 2.6],
          ] as const) {
            // One line for the whole of it, so its joints do not shine.
            g.beginPath();
            for (const { from, to } of pieces) {
              const [ax, ay] = flat(from, high);
              const [bx, by] = flat(to, high);
              g.moveTo(ax, ay);
              g.lineTo(bx, by);
            }
            g.strokeStyle = color;
            g.lineWidth = wide;
            g.stroke();
          }
        }
        g.globalAlpha = whole;
        if (whole <= 0.003) continue;
        const walls = pieces
          .map((piece) => ({ ...piece, deep: flat(piece.mid)[2] }))
          .sort((a, b) => b.deep - a.deep);
        for (const { from, to, mid } of walls) {
          const [ax, ay] = flat(from);
          const [bx, by] = flat(to);
          const [ex, ey] = flat(from, up);
          const bright = level(away(mid));
          // A wall across the view is brighter than one along it, so the corners read.
          const face = 0.72 + 0.28 * Math.abs(Math.cos(Math.atan2(by - ay, bx - ax)));
          const tone = (dark: number, light: number): string =>
            String(Math.round(mix(dark, light, bright) * face));
          // Drawn as a unit square laid on the wall, so its shade follows the wall's own slope.
          g.save();
          g.transform(bx - ax, by - ay, ex - ax, ey - ay, ax, ay);
          const down = g.createLinearGradient(0, 1, 0, 0);
          down.addColorStop(0, `rgb(${tone(26, 118)} ${tone(34, 202)} ${tone(42, 250)})`);
          down.addColorStop(1, `rgb(${tone(14, 40)} ${tone(19, 104)} ${tone(24, 148)})`);
          g.fillStyle = down;
          const seam = 0.7 / Math.max(1, Math.hypot(bx - ax, by - ay));
          g.fillRect(-seam, 0, 1 + 2 * seam, 1);
          g.restore();
        }
        g.beginPath();
        for (const ring of rings) path(ring, up);
        const [rx, ry] = flat(heart, up);
        const px = Math.max(20, Math.min(lit, reachMain * 1.15) * 1.25 * meter * size * 3);
        const roof = g.createRadialGradient(rx, ry, 0, rx, ry, px);
        roof.addColorStop(0, '#5fb4e0');
        roof.addColorStop(0.5, '#28658a');
        roof.addColorStop(1, '#131b22');
        g.fillStyle = roof;
        g.fill('evenodd');
        const edge = g.createRadialGradient(rx, ry, 0, rx, ry, px);
        edge.addColorStop(0, '#d9f2ff');
        edge.addColorStop(0.6, '#8fd9ff');
        edge.addColorStop(1, '#39464f');
        g.strokeStyle = edge;
        g.lineWidth = 2.5;
        g.lineCap = 'round';
        g.beginPath();
        for (const { from, to } of pieces) {
          const [ax, ay] = flat(from, up);
          const [bx, by] = flat(to, up);
          g.moveTo(ax, ay);
          g.lineTo(bx, by);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    // Every school there is, once the camera is far enough out: a ring of light wakes them.
    const wake = clamp((t - siteAt + 0.35) / 1.9);
    const dots = smooth((9.2 - at.zoom) / 2.4);
    if (dots > 0) {
      sum.fill(0);
      const front = wake * 0.17;
      for (let i = 0; i < count; i++) {
        const [x, y] = see((every[i * 2] ?? 0) - at.on[0], (every[i * 2 + 1] ?? 0) - at.on[1], 0);
        const [ix, iy] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
        if (ix < 1 || iy < 1 || ix > W - 3 || iy > H - 3) continue;
        const past = front - (far[i] ?? 0);
        const gleam = past < 0 ? 0.3 : 0.42 + 1.5 * Math.exp(-past / 0.006) * (1 - wake);
        const [fx, fy] = [x - 0.5 - ix, y - 0.5 - iy];
        const p = iy * W + ix;
        // A dot a little over two pixels wide, set between the pixels so it glides.
        for (let row = 0; row < 3; row++) {
          const v = row === 0 ? 1 - fy : row === 1 ? 1 : fy;
          for (let col = 0; col < 3; col++) {
            const h = col === 0 ? 1 - fx : col === 1 ? 1 : fx;
            const q = p + row * W + col;
            sum[q] = (sum[q] ?? 0) + gleam * v * h;
          }
        }
      }
      const { data } = pixels;
      for (let p = 0; p < sum.length; p++) {
        const s = sum[p] ?? 0;
        const q = p * 4;
        if (s === 0) data[q + 3] = 0;
        else {
          data[q] = 214;
          data[q + 1] = 218;
          data[q + 2] = 222;
          data[q + 3] = (118 * (1 - Math.exp(-s * 1.1)) + 84 * (1 - Math.exp(-s * 0.13))) * dots;
        }
      }
      d.putImageData(pixels, 0, 0);
      g.drawImage(dust, 0, 0);
    }

    // Blue is a closed school: those that did close on that day come on by themselves, in order,
    // each a little larger for a moment. They stand close: more glow than this, and a hundred
    // schools are one cloud, with the open ones between them blue as well.
    if (t >= firstAt) {
      for (const wide of [true, false]) {
        closings.forEach(([x, y], i) => {
          const age = t - closesAt(i);
          if (age < 0) return;
          const [px, py] = see(x - at.on[0], y - at.on[1], 0);
          const fresh = Math.exp(-age * 7);
          const r = wide ? 5.5 + 6 * fresh : 2.3 + 1.9 * fresh;
          const color = wide
            ? '127 212 255'
            : `${String(Math.round(127 + 45 * fresh))} ${String(Math.round(212 + 18 * fresh))} 255`;
          const light = g.createRadialGradient(px, py, 0, px, py, r);
          light.addColorStop(0, `rgb(${color} / ${wide ? (0.06 + 0.2 * fresh).toFixed(3) : '1'})`);
          light.addColorStop(
            wide ? 0.4 : 0.6,
            `rgb(${color} / ${wide ? (0.02 + 0.08 * fresh).toFixed(3) : '1'})`,
          );
          light.addColorStop(1, `rgb(${color} / 0)`);
          g.fillStyle = light;
          g.fillRect(px - r, py - r, r * 2, r * 2);
        });
      }
    }

    // The snow itself, over the country.
    const falls = smooth((t - firstAt + 0.35) / 0.7);
    if (falls > 0) {
      g.fillStyle = '#eaf6ff';
      for (let i = 0; i < 190; i++) {
        const [a, b, c] = [(i * 0.7548777) % 1, (i * 0.5698403) % 1, (i * 0.618034) % 1];
        const y = ((b + (t - firstAt) * (0.075 + 0.085 * c)) % 1) * (H - 780) + 780;
        const x = a * W + 26 * Math.sin(t * (0.7 + c) + i);
        // Over the land it is faint: there a white speck would be one more school.
        const land = smooth((y - 900) / 60) * (1 - smooth((y - 1560) / 120));
        g.globalAlpha = falls * (0.25 + 0.55 * c) * smooth((y - 860) / 120) * (1 - 0.72 * land);
        g.beginPath();
        g.arc(x, y, 1.6 + 3.2 * c * c, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // The top is black, as the storm's, so the words stand on nothing.
    const tall = mix(1000, 880, smooth((t - smallAt) / 0.4));
    const shade = g.createLinearGradient(0, 0, 0, tall);
    shade.addColorStop(0, 'rgb(0 0 0 / 0.94)');
    shade.addColorStop(0.62, 'rgb(0 0 0 / 0.86)');
    shade.addColorStop(0.82, 'rgb(0 0 0 / 0.38)');
    shade.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = shade;
    g.fillRect(0, 0, W, tall);

    // Under the address nothing at all, wherever in the country the school is.
    const still = smooth((t - siteAt + 0.5) / 0.6);
    if (still > 0) {
      const top = g.createLinearGradient(0, 0, 0, 950);
      top.addColorStop(0, `rgb(0 0 0 / ${still.toFixed(3)})`);
      top.addColorStop(0.78, `rgb(0 0 0 / ${(still * 0.94).toFixed(3)})`);
      top.addColorStop(1, 'rgb(0 0 0 / 0)');
      g.fillStyle = top;
      g.fillRect(0, 0, W, 950);
    }

    play?.draw({
      t,
      g,
      room: {
        cast: (x, y, h) => {
          const deep = LENS - y * leanSin - h * leanCos;
          const k = (LENS / Math.max(1, deep)) * 3;
          return [at.x * 3 + x * k, at.y * 3 + (y * leanCos - h * leanSin) * k, deep];
        },
        eye: [0, LENS * leanSin, LENS * leanCos],
      },
      ground: ([x, y]) => {
        const [dx, dy] = [x - at.on[0], y - at.on[1]];
        return [(dx * turnCos + dy * turnSin) * size, (-dx * turnSin + dy * turnCos) * size];
      },
      scale: meter * size,
      bearing: (at.bearing * Math.PI) / 180,
      floor: () => {
        const whole = new Path2D();
        for (const { rings } of solids) {
          for (const ring of rings) {
            ring.forEach((point, i) => {
              const [x, y] = flat(point);
              if (i === 0) whole.moveTo(x, y);
              else whole.lineTo(x, y);
            });
            whole.closePath();
          }
        }
        return whole;
      },
    });

    // The credit reads on whatever runs under it.
    const credits = smooth((at.zoom - STREETS + 0.3) / 0.3);
    if (credits > 0) {
      const under = g.createLinearGradient(0, H - 110, 0, H - 40);
      under.addColorStop(0, 'rgb(0 0 0 / 0)');
      under.addColorStop(1, `rgb(0 0 0 / ${(0.72 * credits).toFixed(3)})`);
      g.fillStyle = under;
      g.fillRect(0, H - 110, W, 110);
    }

    // While she says it is closed, the map says so too, as the site writes it.
    if (play !== undefined) {
      const tag = play.tag(t);
      if (tag > 0.01) {
        const [tx, ty] = flat(heart, 9);
        const [bw, bh] = [330, 108];
        g.save();
        g.translate(tx, ty - 120);
        g.scale(mix(0.85, 1, tag), mix(0.85, 1, tag));
        g.globalAlpha = tag;
        g.fillStyle = '#0a0a0a';
        g.strokeStyle = '#3a3a3a';
        g.lineWidth = 3;
        g.beginPath();
        g.roundRect(-bw / 2, -bh, bw, bh, 30);
        g.fill();
        g.stroke();
        g.fillStyle = BLUE;
        g.beginPath();
        g.arc(-bw / 2 + 56, -bh / 2, 15, 0, 7);
        g.fill();
        g.fillStyle = '#f5f5f5';
        g.font = "600 58px 'Geist Variable'";
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText('Closed', -bw / 2 + 92, -bh / 2 + 3);
        g.restore();
      }
    }

    // The light itself, on the roof.
    const roof =
      (blocks.find(({ rings }) => inside(heart, rings[0] ?? []))?.height ?? 0) *
      smooth((at.zoom - 13.6) / 1.8);
    const swell = pulses.reduce((sum, from) => {
      const age = (t - from) * 5;
      return age > 0 ? sum + age * Math.exp(1 - age) : sum;
    }, 0);
    const beat = 1 + 0.07 * Math.sin(t * 4.2) + 0.55 * swell;
    const lights = places.map((place) => {
      const ours = place[0] === heart[0] && place[1] === heart[1];
      const [x, y] = flat(place, ours ? roof : 0);
      return { x, y, status: 0 as const, age: Infinity, ours };
    });
    // The district's others, while the camera is on all of them.
    const others = at.all * smooth((at.zoom - 4) / 3);
    if (others > 0.02 && lights.length > 1) {
      const core = coreOf(lights.length) * 1.3 * others;
      drawLights(
        g,
        lights.filter(({ ours }) => !ours),
        core,
      );
    }
    // At the end blue is that one day's closings, so the story's school is a light like all others.
    const point = (play?.point(t) ?? 1) * (1 - smooth((t - siteAt - 0.1) / 0.8));
    if (point > 0.02) {
      drawLights(
        g,
        lights.filter(({ ours }) => ours),
        mix(15, 19, smooth((9 - at.zoom) / 4)) * beat * point,
      );
    }

    // The words.
    // The headline goes in the frame her next words come in, and no frame is without words.
    const first = smallAt - 1e-6;
    head.style.display = t < first ? 'block' : 'none';
    const kick = t < reasonAt ? 0 : Math.exp(-(t - reasonAt) * 6);
    big.style.transform = `scale(${(1 + 0.04 * kick).toFixed(4)})`;
    big.style.color = `color-mix(in srgb, #fff ${String(Math.round(kick * 70))}%, ${BLUE})`;
    told(t < first ? -9 : t);
    site.style.display = t < first ? 'none' : 'block';
    // The address makes room in one move, and the name comes in where it was.
    const named = smooth((t - siteAt + 0.2) / 0.36);
    site.style.transform = `translateY(${(91 * named).toFixed(2)}px) scale(${mix(0.46, 0.66, named).toFixed(4)})`;
    for (const [element, from, rise] of [
      [brand, siteAt + 0.08, 14],
      [about, siteAt + 0.26, 8],
    ] as const) {
      const here = 1 - (1 - clamp((t - from) / 0.35)) ** 3;
      element.style.opacity = here.toFixed(3);
      element.style.transform = `translateY(${(rise * (1 - here)).toFixed(2)}px)`;
    }
    what.style.opacity = smooth((t - firstAt) / 0.3).toFixed(3);
    credit.style.opacity = (0.85 * credits).toFixed(3);
  };
};

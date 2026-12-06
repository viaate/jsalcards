/**
 * The airport code tags (flights spec LR-F11, LR-F12): who wins a crowded spot, each airport's
 * place on the board, and each tag drawn as one image (LR-F13). The airports here are made up.
 */
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Basemap } from '../../../map/basemap';
import { BASEMAP_IDS } from '../../../map/basemap/ids';
import type { Airport, LiveRead } from '../data';
import {
  AIRPORT_TAGS,
  LAYER_ORDER,
  ROUTE_LINE,
  ROUTE_SOURCE,
  TAG_EDGE,
  airportLayers,
  boardRanks,
  dotStates,
  dotStatesInTurns,
  greatCircle,
  mountFlightsLayer,
  sameTags,
  tagBox,
  meets,
  placeTags,
  settleTags,
  spotBox,
  textSize,
  tagOrder,
} from '../layer';
import type { Colors, DrawnTag, TagSpot } from '../layer';
import { nearCopy } from '../reach';
import { airportLive, liveFile } from './fixtures';

function airport(code: string, lat: number, lon: number, perDay: number): Airport {
  return { code, name: code, city: code, state: 'MO', lat, lon, tz: 'America/Chicago', perDay };
}

/** MapLibre places the lowest symbol-sort-key first, so it wins an overlap. */
function winner(a: { risk: number; rank: number }, b: { risk: number; rank: number }): 'a' | 'b' {
  return tagOrder(a.risk, a.rank) < tagOrder(b.risk, b.rank) ? 'a' : 'b';
}

describe('a crowded spot', () => {
  it('goes to a small airport at high risk over a big calm one beside it', () => {
    expect(winner({ risk: 2, rank: 300 }, { risk: 0, rank: 0 })).toBe('a');
  });

  it('goes to some risk over calm, and high risk over some', () => {
    expect(winner({ risk: 1, rank: 350 }, { risk: 0, rank: 1 })).toBe('a');
    expect(winner({ risk: 1, rank: 0 }, { risk: 2, rank: 358 })).toBe('b');
  });

  it('goes to the busier airport when both are at the same risk', () => {
    expect(winner({ risk: 2, rank: 4 }, { risk: 2, rank: 40 })).toBe('a');
    expect(winner({ risk: 0, rank: 9 }, { risk: 0, rank: 2 })).toBe('b');
  });
});

describe('the board', () => {
  const big = airport('ORD', 41.98, -87.9, 1200);
  const sister = airport('MDW', 41.79, -87.75, 300);
  const far = airport('MCI', 39.3, -94.71, 250);

  it('ranks a metro by all its airports, its sister keeping its own place', () => {
    const ranks = boardRanks([far, sister, big]);
    expect(ranks.get('ORD')).toBe(0);
    // MDW keeps its own 300, still busier than MCI's 250.
    expect(ranks.get('MDW')).toBe(1);
    expect(ranks.get('MCI')).toBe(2);
  });

  it('lets a sister airport in trouble win over its calm metro lead', () => {
    const ranks = boardRanks([big, sister]);
    expect(
      winner({ risk: 2, rank: ranks.get('MDW') ?? 99 }, { risk: 0, rank: ranks.get('ORD') ?? 99 }),
    ).toBe('a');
  });

  it('keeps the same order between frames for airports that tie, by code', () => {
    const a = airport('BBB', 30, -100, 50);
    const b = airport('AAA', 35, -110, 50);
    expect([...boardRanks([a, b]).entries()]).toEqual([...boardRanks([b, a]).entries()]);
    expect(boardRanks([a, b]).get('AAA')).toBe(0);
  });
});

describe('placing the tags', () => {
  const view = { width: 400, height: 800 };
  const spot = (code: string, x: number, risk: number, rank: number) => ({
    code,
    x,
    y: 100,
    width: 40,
    height: 16,
    order: tagOrder(risk, rank),
  });

  it('gives a crowded spot to the airport in trouble, then to the busier one', () => {
    const codes = (spots: ReturnType<typeof spot>[]): string[] =>
      placeTags(spots, view).map((each) => each.code);
    // A small airport at high risk beside a big calm one: the small one shows.
    expect(codes([spot('ORD', 100, 0, 0), spot('MDW', 110, 2, 40)])).toEqual(['MDW']);
    // Both at the same risk: the busier one.
    expect(codes([spot('MDW', 110, 2, 40), spot('ORD', 100, 2, 0)])).toEqual(['ORD']);
    // Room for both: both, never over each other.
    expect(codes([spot('ORD', 100, 0, 0), spot('MCI', 200, 0, 9)]).sort()).toEqual(['MCI', 'ORD']);
  });

  it('never lets two tags overlap, and leaves out those off the view', () => {
    const spots = Array.from({ length: 60 }, (_, i) => spot(`A${String(i)}`, i * 9 - 30, i % 3, i));
    const placed = placeTags(spots, view);
    for (const a of placed)
      for (const b of placed)
        if (a !== b)
          expect(
            Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
              Math.abs(a.y - b.y) >= (a.height + b.height) / 2,
          ).toBe(true);
    expect(placed.every((each) => each.x + each.width / 2 >= 0)).toBe(true);
    // The same each time, whatever order they come in: no tag flickers.
    expect(placeTags([...spots].reverse(), view)).toEqual(placed);
  });

  it('sizes a tag from the face’s advances, so it keeps its size once the face is in', () => {
    // No pip or dot in a tag (LR-F18.1): every tag is its code and its padding alone.
    const plain = tagBox('MCI');
    expect(plain.start).toBe(5);
    expect(plain.width).toBeCloseTo(plain.start + plain.text + 5, 5);
    expect(tagBox('ORD').width).toBeGreaterThan(tagBox('IAH').width);
    expect(plain.start + plain.text).toBeLessThan(plain.width);
    expect(textSize(2)).toBe(10);
    expect(textSize(9)).toBe(12);
  });
});

describe('the layers as they go on the map', () => {
  /** A theme's colors, as colors() reads them from the page's tokens. */
  const COLORS: Colors = {
    lowTag: '#3a3a3a',
    low: '#a3a3a3',
    delay: '#ffc46b',
    cancel: '#7fd4ff',
    label: '#a3a3a3',
    surface: '#111111',
    hairline: '#2a2a2a',
    text1: '#f5f5f5',
    text3: '#6b6b6b',
    bg: '#000000',
    surfaceHigh: '#0a0a0a',
    onClosed: '#000000',
  };

  it('are each valid as MapLibre reads a style, since they go on unchecked', () => {
    const layers = airportLayers(COLORS, 'schools');
    const style: StyleSpecification = {
      version: 8,
      glyphs: 'https://example.invalid/{fontstack}/{range}.pbf',
      sources: {
        [ROUTE_SOURCE]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      },
      layers: [...layers.values()].map((placed) => placed.layer),
    };
    expect(validateStyleMin(style)).toEqual([]);
  });

  it('are only the route’s line, under the schools: no airport layer and no new program', () => {
    // The airports go on the overlay: a symbol, circle or text layer of Flights' own would make
    // the map build a WebGL program at start (LR-F13). The line draws only with an arc.
    const layers = airportLayers(COLORS, 'schools');
    expect([...layers.keys()]).toEqual([...LAYER_ORDER]);
    expect([...layers.values()].map((placed) => [placed.layer.type, placed.before])).toEqual([
      ['line', 'schools'],
    ]);
  });
});

/** A read of a live file with many airports, a third of them at a high risk of a cancel. */
function liveRead(): LiveRead {
  const high: [number, number, number, number, number] = [300, 300, 300, 300, 300];
  const airports = Array.from({ length: 60 }, (_, i) => {
    const entry = airportLive(`A${String(i).padStart(2, '0')}`, '2026-01-05');
    return i % 3 === 0
      ? { ...entry, dep_canc: [high, high, high] as typeof entry.dep_canc }
      : entry;
  });
  const file = liveFile(airports, '2026-01-05T13:50:00Z');
  return {
    file,
    byCode: new Map(airports.map((entry) => [entry.code, entry])),
    at: Date.parse(file.generated_at),
    named: true,
  };
}

describe('every airport’s dot, reckoned in turns', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the same states as all at once', async () => {
    const read = liveRead();
    const zones = new Map(read.file.airports.map((entry) => [entry.code, 'America/Chicago']));
    const at = Date.parse('2026-01-05T14:00:00Z');
    expect(await dotStatesInTurns(read, zones, at)).toEqual(dotStates(read, zones, at));
    expect(await dotStatesInTurns(null, zones, at)).toEqual(new Map());
  });

  it('reckons no airport’s day in the task that read the file', async () => {
    // The page's first time format starts the browser's date and time data, the longest piece of
    // the work: in a task of its own, never with the read before it.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const read = liveRead();
    const zones = new Map(read.file.airports.map((entry) => [entry.code, 'America/Chicago']));
    const asked: string[] = [];
    const watched = {
      get(code: string): string | undefined {
        asked.push(code);
        return zones.get(code);
      },
    } as unknown as ReadonlyMap<string, string>;
    const at = Date.parse('2026-01-05T14:00:00Z');
    const states = dotStatesInTurns(read, watched, at);
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
    expect(asked).toEqual([]);
    await vi.runAllTimersAsync();
    expect(await states).toEqual(dotStates(read, zones, at));
    expect(asked).toHaveLength(read.file.airports.length);
  });
});

describe('the tags on the overlay', () => {
  const image = {} as CanvasImageSource;
  const other = {} as CanvasImageSource;
  const tag = (x: number, picture = image): DrawnTag => ({
    image: picture,
    x,
    y: 40,
    width: 30,
    height: 16,
  });

  it('are the same only with the same images in the same boxes, in the same order', () => {
    expect(sameTags([], [])).toBe(true);
    expect(sameTags([tag(10), tag(60)], [tag(10), tag(60)])).toBe(true);
    // A tag moved, drawn in another look, gone, come in, or set before another: drawn again.
    expect(sameTags([tag(10), tag(60)], [tag(10), tag(61)])).toBe(false);
    expect(sameTags([tag(10), tag(60)], [tag(10), tag(60, other)])).toBe(false);
    expect(sameTags([tag(10), tag(60)], [tag(10)])).toBe(false);
    expect(sameTags([tag(10)], [tag(10), tag(60)])).toBe(false);
    expect(sameTags([tag(10), tag(60, other)], [tag(60, other), tag(10)])).toBe(false);
    expect(sameTags([tag(10)], [{ ...tag(10), width: 31 }])).toBe(false);
  });
});

/** What a 2D canvas was asked to draw, by canvas. */
interface Drawing {
  clears: number;
  images: number;
}

/**
 * Enough of a map for the layer: a style that is in or not, listeners to fire as the map would,
 * the repaints asked for, and the route's source and line as they go on.
 */
class FakeMap {
  loaded = true;
  repaints = 0;
  zoom = 3.5;
  readonly center = { lng: -96, lat: 38 };
  readonly container = document.createElement('div');
  readonly canvas = document.createElement('canvas');
  readonly sources = new Map<string, { data: unknown; setData(data: unknown): void }>();
  readonly layers: { id: string; before: string | undefined }[] = [];
  private readonly listeners = new Map<string, Set<(event?: unknown) => void>>();
  readonly style = {
    placement: null,
    _checkLoaded: (): void => {
      if (!this.loaded) throw new Error('Style is not done loading.');
    },
    addSource: (id: string, source: { data: unknown }): void => {
      const added = {
        data: source.data,
        setData(data: unknown): void {
          added.data = data;
        },
      };
      this.sources.set(id, added);
    },
    addLayer: (layer: { id: string }, before: string | undefined): void => {
      this.layers.push({ id: layer.id, before });
    },
  };

  constructor() {
    Object.defineProperty(this.canvas, 'clientWidth', { value: 400 });
    Object.defineProperty(this.canvas, 'clientHeight', { value: 300 });
    this.container.append(this.canvas);
  }

  on(event: string, listener: (event?: unknown) => void): void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener);
    this.listeners.set(event, set);
  }
  off(event: string, listener: (event?: unknown) => void): void {
    this.listeners.get(event)?.delete(listener);
  }
  /** A frame of the map: its listeners for `event` called, as MapLibre calls them. */
  fire(event: string): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener({});
  }
  triggerRepaint(): void {
    this.repaints += 1;
  }
  _update(): void {
    // The style takes the new source and line at its next frame.
  }
  getCanvasContainer(): HTMLElement {
    return this.container;
  }
  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }
  getZoom(): number {
    return this.zoom;
  }
  getCenter(): { lng: number; lat: number } {
    return this.center;
  }
  getBearing(): number {
    return 0;
  }
  getPitch(): number {
    return 0;
  }
  project([lon, lat]: [number, number]): { x: number; y: number } {
    return { x: 200 + (lon - this.center.lng) * 12, y: 150 - (lat - this.center.lat) * 12 };
  }
  getSource(id: string): { data: unknown; setData(data: unknown): void } | undefined {
    return this.sources.get(id);
  }
  getLayersOrder(): string[] {
    return [BASEMAP_IDS.schools];
  }
  getLayer(id: string): object | undefined {
    return this.layers.find((layer) => layer.id === id);
  }
  removeLayer(id: string): void {
    this.layers.splice(
      this.layers.findIndex((layer) => layer.id === id),
      1,
    );
  }
  removeSource(id: string): void {
    this.sources.delete(id);
  }
}

describe('the layer as it goes on the map', () => {
  const airports = [
    airport('ORD', 41.98, -87.9, 1200),
    airport('MCI', 39.3, -94.71, 250),
    airport('DEN', 39.86, -104.67, 900),
    airport('DFW', 32.9, -97.04, 1000),
  ];
  /** Each 2D canvas's drawing, and how many canvases were made for the tags. */
  let drawings = new Map<HTMLCanvasElement, Drawing>();

  function setUp(): FakeMap {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) =>
      setTimeout(() => {
        run(0);
      }, 16),
    );
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check: () => true, load: () => Promise.resolve([]) },
    });
    drawings = new Map();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      const drawing: Drawing = { clears: 0, images: 0 };
      drawings.set(this, drawing);
      const nothing = (): void => undefined;
      return {
        canvas: this,
        scale: nothing,
        beginPath: nothing,
        roundRect: nothing,
        stroke: nothing,
        fill: nothing,
        fillText: nothing,
        fillRect: nothing,
        setTransform: nothing,
        clearRect: () => {
          drawing.clears += 1;
        },
        drawImage: () => {
          drawing.images += 1;
        },
        measureText: () => ({ width: 20, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 0 }),
        getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }),
      } as unknown as CanvasRenderingContext2D;
    } as never);
    return new FakeMap();
  }

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const mount = (map: FakeMap, signal: AbortSignal) =>
    mountFlightsLayer({ map } as unknown as Basemap, airports, () => undefined, signal);
  const overlayOf = (map: FakeMap): HTMLCanvasElement => {
    const overlay = map.container.querySelector<HTMLCanvasElement>(`.${AIRPORT_TAGS}`);
    if (overlay === null) throw new Error('no overlay');
    return overlay;
  };

  it('throws before the style is in, putting nothing on the map', () => {
    const map = setUp();
    map.loaded = false;
    expect(() => mount(map, new AbortController().signal)).toThrow();
    expect(map.container.querySelector(`.${AIRPORT_TAGS}`)).toBeNull();
    expect(map.repaints).toBe(0);
  });

  it('draws its first tags ahead, then goes on in one frame of the map that draws no tag anew', async () => {
    const map = setUp();
    const alive = new AbortController();
    mount(map, alive.signal);
    // Nothing on the map yet: the tags are being drawn ahead, in turns of their own.
    expect(map.repaints).toBe(0);
    await vi.runAllTimersAsync();
    // On, in one frame.
    expect(map.repaints).toBe(1);
    const made = drawings.size;
    map.fire('render');
    const overlay = overlayOf(map);
    expect(overlay.dataset.tags?.split(' ').sort()).toEqual([
      'DEN:none',
      'DFW:none',
      'MCI:none',
      'ORD:none',
    ]);
    // Every tag that frame drew was drawn ahead: it made no canvas of its own.
    expect(drawings.size).toBe(made);
    expect(drawings.get(overlay)?.images).toBe(4);
    alive.abort();
  });

  it('draws its tags again only when they change, and asks for no new frame of the map', async () => {
    const map = setUp();
    const alive = new AbortController();
    mount(map, alive.signal);
    await vi.runAllTimersAsync();
    const repaints = map.repaints;
    map.fire('render');
    const drawing = drawings.get(overlayOf(map));
    expect(drawing).toEqual({ clears: 1, images: 4 });
    // A frame of the map that leaves them as they are (a tile come in): the overlay stays.
    map.fire('render');
    map.fire('render');
    expect(drawing).toEqual({ clears: 1, images: 4 });
    // The tags shown came in on the frame the map drew: none asked for after them.
    expect(map.repaints).toBe(repaints);
    // The map zoomed in: every tag drawn again, at its new size.
    map.zoom = 3.75;
    map.fire('render');
    expect(drawing).toEqual({ clears: 2, images: 8 });
    alive.abort();
  });

  it('puts the route’s source and line on the map only once a route is drawn', async () => {
    const map = setUp();
    const alive = new AbortController();
    const layer = mount(map, alive.signal);
    await vi.runAllTimersAsync();
    map.fire('render');
    // The whole country with no route: nothing for the map's worker to read.
    expect(map.sources.size).toBe(0);
    expect(map.layers).toEqual([]);
    const [ord, , den] = airports;
    if (ord === undefined || den === undefined) throw new Error('no airports');
    layer.route(ord, den);
    await vi.runAllTimersAsync();
    const source = map.sources.get(ROUTE_SOURCE);
    expect(source?.data).toEqual({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: greatCircle(ord, den) },
        },
      ],
    });
    expect(map.layers).toEqual([{ id: ROUTE_LINE, before: BASEMAP_IDS.schools }]);
    // Closed: the line stays on, empty, as it was before.
    layer.route(null, null);
    await vi.runAllTimersAsync();
    expect(map.sources.get(ROUTE_SOURCE)).toBe(source);
    expect(source?.data).toEqual({ type: 'FeatureCollection', features: [] });
    alive.abort();
    expect(map.sources.size).toBe(0);
    expect(map.layers).toEqual([]);
  });
});

describe('where each tag goes', () => {
  const view = { width: 400, height: 300 };
  const spot = (code: string, x: number, y: number, rank = 0): TagSpot => ({
    code,
    x,
    y,
    width: 30,
    height: 16,
    order: tagOrder(0, rank),
  });

  it('keeps a tag on its airport where it has room', () => {
    expect(settleTags([spot('MCI', 200, 150)], view, [])).toEqual([spot('MCI', 200, 150)]);
  });

  it('sets a tag beside its airport, off the page’s box it would sit under', () => {
    const legend = { x0: 170, y0: 120, x1: 260, y1: 160 };
    const [moved] = settleTags([spot('MCI', 185, 168)], view, [legend]);
    expect(moved).toBeDefined();
    if (moved === undefined) return;
    expect(meets(spotBox(moved), legend)).toBe(false);
    expect(Math.abs(moved.x - 185) + Math.abs(moved.y - 168)).toBeLessThan(40);
  });

  it('hides a tag with no room about its airport, but never the open airport’s', () => {
    const everywhere = { x0: 0, y0: 0, x1: 400, y1: 300 };
    expect(settleTags([spot('MCI', 200, 150)], view, [everywhere])).toEqual([]);
    const open = { ...spot('MCI', 200, 150), order: -1 };
    expect(settleTags([open], view, [everywhere])).toEqual([open]);
  });

  it('never draws a tag cut off at the view’s edges or under the page’s boxes', () => {
    const header = { x0: 0, y0: 0, x1: 400, y1: 40 };
    const spots = [spot('SMF', 2, 150), spot('OMA', 200, 30), spot('LNK', 398, 290)];
    const settled = settleTags(spots, view, [header]);
    expect(settled.length).toBeGreaterThan(0);
    for (const each of settled) {
      const box = spotBox(each);
      expect(box.x0).toBeGreaterThanOrEqual(TAG_EDGE);
      expect(box.y0).toBeGreaterThanOrEqual(TAG_EDGE);
      expect(box.x1).toBeLessThanOrEqual(view.width - TAG_EDGE);
      expect(box.y1).toBeLessThanOrEqual(view.height - TAG_EDGE);
      expect(meets(box, header)).toBe(false);
    }
  });

  it('never lets two set tags meet, the same each time', () => {
    const panel = { x0: 150, y0: 140, x1: 250, y1: 160 };
    const spots = Array.from({ length: 12 }, (_, i) => spot(`A${String(i)}`, 120 + i * 14, 150, i));
    const settled = settleTags(placeTags(spots, view), view, [panel]);
    for (const a of settled)
      for (const b of settled) if (a !== b) expect(meets(spotBox(a), spotBox(b))).toBe(false);
    expect(settleTags(placeTags(spots, view), view, [panel])).toEqual(settled);
  });
});

/** The arc's points as the formula gave them before arcs ran on past the antimeridian. */
function plainCircle(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
  steps = 64,
): [number, number][] {
  const rad = Math.PI / 180;
  const [la1, lo1, la2, lo2] = [a.lat * rad, a.lon * rad, b.lat * rad, b.lon * rad];
  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((la2 - la1) / 2) ** 2 +
          Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2,
      ),
    );
  const points: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const s1 = Math.sin((1 - f) * d) / Math.sin(d);
    const s2 = Math.sin(f * d) / Math.sin(d);
    const x = s1 * Math.cos(la1) * Math.cos(lo1) + s2 * Math.cos(la2) * Math.cos(lo2);
    const y = s1 * Math.cos(la1) * Math.sin(lo1) + s2 * Math.cos(la2) * Math.sin(lo2);
    const z = s1 * Math.sin(la1) + s2 * Math.sin(la2);
    points.push([Math.atan2(y, x) / rad, Math.atan2(z, Math.sqrt(x * x + y * y)) / rad]);
  }
  return points;
}

describe('a route’s arc', () => {
  const LAX = { lat: 33.9425, lon: -118.4081 };
  const JFK = { lat: 40.6398, lon: -73.7789 };
  const HNL = { lat: 21.3187, lon: -157.9224 };
  const GUM = { lat: 13.4834, lon: 144.796 };
  const ANC = { lat: 61.1743, lon: -149.9963 };

  it('is the great circle as before for a route that keeps to one side of the antimeridian', () => {
    for (const [a, b] of [
      [LAX, JFK],
      [JFK, LAX],
      [LAX, HNL],
      [HNL, ANC],
      [GUM, { lat: 15.119, lon: 145.729 }],
    ] as const) {
      expect(greatCircle(a, b)).toEqual(plainCircle(a, b));
    }
  });

  it('runs on past -180 from Honolulu to Guam in one line, and back', () => {
    for (const [a, b, end] of [
      [HNL, GUM, GUM.lon - 360],
      [GUM, HNL, HNL.lon + 360],
    ] as const) {
      const arc = greatCircle(a, b);
      expect(arc[0]?.[0]).toBeCloseTo(a.lon, 9);
      expect(arc.at(-1)?.[0]).toBeCloseTo(end, 9);
      for (let i = 1; i < arc.length; i++) {
        const step = Math.abs((arc[i]?.[0] ?? 0) - (arc[i - 1]?.[0] ?? 0));
        expect(step).toBeLessThan(5);
      }
      // The same places as the plain formula, each in the copy of the world beside the last.
      const plain = plainCircle(a, b);
      arc.forEach(([lon, lat], i) => {
        const [plainLon = 0, plainLat = 0] = plain[i] ?? [];
        expect(lat).toBeCloseTo(plainLat, 9);
        expect(nearCopy(plainLon, lon)).toBeCloseTo(lon, 9);
      });
    }
  });
});

describe('the copy of the world a tag is drawn in', () => {
  it('is the one nearest the view, and the place itself within half a turn of it', () => {
    expect(nearCopy(-157.9, -96)).toBe(-157.9);
    // Guam from the continent is nearer west across the Pacific than east across the Atlantic.
    expect(nearCopy(144.8, -96)).toBeCloseTo(-215.2, 9);
    expect(nearCopy(144.8, -170)).toBeCloseTo(-215.2, 9);
    expect(nearCopy(-170.7, 160)).toBeCloseTo(189.3, 9);
    expect(nearCopy(-66, 154.9)).toBeCloseTo(294, 9);
    expect(nearCopy(-66, -150)).toBe(-66);
    expect(nearCopy(10, 10 + 360 * 3)).toBe(10 + 360 * 3);
    for (let lon = -180; lon < 180; lon += 7.5) {
      for (const ref of [-215, -96, 0, 173.5]) {
        const near = nearCopy(lon, ref);
        expect(Math.abs(near - ref)).toBeLessThanOrEqual(180);
        expect(Math.round((near - lon) / 360) * 360).toBeCloseTo(near - lon, 9);
      }
    }
  });
});

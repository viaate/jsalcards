/**
 * The map up close, in Kansas City: streets, buildings and names drawn from
 * OpenFreeMap's tiles at the views someone uses to find a school, and nothing
 * asked of the network for them below zoom 7.
 *
 * The checks read what MapLibre drew (queryRenderedFeatures) through the
 * handle the page sets under automation, window.snowlightMap. Street tiles
 * come from tiles.openfreemap.org, not from the tests' own (streets.ts), so
 * these tests need the network, and say so when that server turns the machine
 * away.
 */
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Map as MapLibreMap } from 'maplibre-gl';
import sharp from 'sharp';

import { BASEMAP_IDS } from '../src/map/basemap/ids';
import { TILE_TRIES } from '../src/map/basemap/openfreemap';
import { test } from './streets';

declare global {
  interface Window {
    snowlightMap?: MapLibreMap;
  }
}

/** Chrome's own GPU driver chatter under software WebGL, not the page's. */
const GPU_DRIVER_NOISE =
  /GL Driver Message|GPU stall due to ReadPixels|Automatic fallback to software WebGL/;

/** Playwright's own line when a test blocks the service worker, not the page's. */
const BLOCKED_WORKER = 'Service Worker registration blocked by Playwright';

/**
 * The page's word, once, that the network failed a street tile: the network's
 * doing, not the page's. openView waits until the tile came all the same.
 */
const STREET_TILE_FAILED = 'Snowlight: street tiles unavailable for now ';

/** Where tiles, and the TileJSON that points at them, come from. */
const TILES = 'https://tiles.openfreemap.org/';

/** The families fonts.ts registers for map labels. */
const LABEL_FAMILY = /^Geist Map /;

// Software WebGL and tiles from the network.
test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ streets }) => {
  await streets.fromOutside();
});

function watch(page: Page): string[] {
  const problems: string[] = [];
  // The page's word that a street tile failed passes only once the network failed one, in
  // either order of the two events.
  let tileFailed = false;
  const failedTile = (): void => {
    tileFailed = true;
    for (let i = problems.length - 1; i >= 0; i -= 1) {
      if (problems[i]?.startsWith(`console.warning: ${STREET_TILE_FAILED}`)) problems.splice(i, 1);
    }
  };
  page.on('requestfailed', (request) => {
    if (request.url().startsWith(TILES)) failedTile();
  });
  page.on('response', (response) => {
    if (response.url().startsWith(TILES) && response.status() >= 400) failedTile();
  });
  page.on('console', (message) => {
    const type = message.type();
    const text = message.text();
    if (type === 'warning' && text.startsWith(STREET_TILE_FAILED) && tileFailed) return;
    if (text === BLOCKED_WORKER) return;
    if ((type === 'error' || type === 'warning') && !GPU_DRIVER_NOISE.test(text)) {
      problems.push(`console.${type}: ${text}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

/**
 * Opens a view from a link and waits until every tile is in and the map is at rest there.
 *
 * MapLibre counts a tile that failed as loaded, so a street tile the network
 * failed (every try its worker made) would leave its streets and names out of
 * the reading. The wait goes on until the page has asked for it again and it
 * came (heal.ts), as it does for someone looking at the map.
 *
 * It counts a tile asked for again while it was still loading as loaded too,
 * from its first answer on, with the rest still at its worker. The page puts
 * the street layers on a turn at a time (index.ts addPendingLayers), and a
 * frame drawn between two turns asks for the street tiles with the layers on
 * so far, the lines without the names; the turns after ask for them again.
 * So the map can be at rest, every tile loaded, the streets drawn, and their
 * names still on the way, for as long as a worker takes to lay a tile out
 * again. The wait goes on until the workers have answered all they were asked:
 * the tile itself forgets, at its first answer, that more are coming. And until the names'
 * layers are on: between two turns the map can be at rest with none of them yet.
 */
async function openView(page: Page, view: readonly [number, number, number]): Promise<void> {
  await page.goto(`/?at=${view.join(',')}`);
  await atRest(page, view[2]);
}

/** The layers of the streets' and places' names, among the last to go on. */
const NAME_LAYERS = [
  BASEMAP_IDS.ofmStreetLabel,
  BASEMAP_IDS.ofmMajorRoadLabel,
  BASEMAP_IDS.ofmNeighbourhoodLabel,
  BASEMAP_IDS.ofmVillageLabel,
];

/** The wait of openView, for a page already open on a view at `zoom`. */
async function atRest(page: Page, zoom: number): Promise<void> {
  await page.waitForFunction(
    ({ linked, nameLayers }) => {
      const map = window.snowlightMap;
      if (map === undefined) return false;
      interface Tiles {
        getIds: () => string[];
        getTileByID: (id: string) => { state?: string } | undefined;
      }
      interface Style {
        tileManagers: Record<string, Tiles>;
        /** One actor a worker, with every request it has yet to answer. */
        dispatcher: { actors: { resolveRejects: Record<string, unknown> }[] };
      }
      const { style } = map as unknown as { style?: Style };
      if (style === undefined) return false;
      // As heal.ts reads them: the style's tiles in view, by source.
      const failed = Object.values(style.tileManagers).some((source) =>
        source.getIds().some((id) => source.getTileByID(id)?.state === 'errored'),
      );
      const onTheWay = style.dispatcher.actors.some(
        (actor) => Object.keys(actor.resolveRejects).length > 0,
      );
      return (
        // An address store read past its deadline opens the map on the country, then on the link.
        Math.abs(map.getZoom() - linked) < 1e-6 &&
        map.loaded() &&
        map.areTilesLoaded() &&
        !failed &&
        !onTheWay &&
        nameLayers.every((id) => map.getLayer(id) !== undefined) &&
        !map.isMoving()
      );
    },
    { linked: zoom, nameLayers: NAME_LAYERS },
    { timeout: 90_000, polling: 250 },
  );
  // One more full frame: labels are placed on the frame after their tiles arrive.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.snowlightMap;
        if (map === undefined) {
          resolve();
          return;
        }
        map.once('idle', () => {
          // Told in a turn of its own, after the page's work (docs/checks.md).
          setTimeout(resolve);
        });
        map.triggerRepaint();
      }),
  );
}

interface Drawn {
  /** Features drawn, by layer id. */
  counts: Record<string, number>;
  /** Names on screen, by layer id. */
  names: Record<string, string[]>;
}

/** What the map drew on screen: features per layer and the names placed. */
async function drawn(page: Page): Promise<Drawn> {
  return page.evaluate(() => {
    const map = window.snowlightMap;
    const counts: Record<string, number> = {};
    const names: Record<string, string[]> = {};
    for (const feature of map?.queryRenderedFeatures() ?? []) {
      const id = feature.layer.id;
      counts[id] = (counts[id] ?? 0) + 1;
      const name: unknown = (feature.properties as Record<string, unknown>).name;
      if (feature.layer.type === 'symbol' && typeof name === 'string') {
        (names[id] ??= []).push(name);
      }
    }
    return { counts, names };
  });
}

/** Load status of the label faces. A newer Chrome gives a face's family in quotes. */
async function labelFaces(page: Page): Promise<string[]> {
  return page.evaluate(
    (family) =>
      [...document.fonts]
        .filter((face) => new RegExp(family).test(face.family.replace(/^["']|["']$/g, '')))
        .map((face) => face.status),
    LABEL_FAMILY.source,
  );
}

test('below zoom 7 the map asks nothing of the network for streets or names', async ({
  page,
  baseURL,
}) => {
  const problems = watch(page);
  const tiles: string[] = [];
  const fonts: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(TILES)) tiles.push(request.url());
    if (request.resourceType() === 'font') fonts.push(request.url());
  });
  await openView(page, [39.04, -94.59, 6.5]);
  await page.waitForTimeout(1_000);
  expect(tiles).toEqual([]);
  // The city names come from the bundled file, in the site's own Geist: no glyph server.
  const faces = await labelFaces(page);
  expect(faces.length).toBeGreaterThan(0);
  expect(faces.every((status) => status !== 'error')).toBe(true);
  for (const font of fonts) expect(new URL(font).origin).toBe(new URL(baseURL ?? '').origin);
  const { counts, names } = await drawn(page);
  expect(Object.keys(counts)).not.toContain(BASEMAP_IDS.ofmRoad);
  expect(Object.values(names).flat()).toContain('Kansas City');
  expect(problems).toEqual([]);
});

/** The Country Club Plaza. */
const PLAZA = [39.045, -94.595, 13.2] as const;

/** Opens the Country Club Plaza view and checks its roads, buildings, water and names. */
async function plazaView(page: Page, problems: string[]): Promise<void> {
  await openView(page, PLAZA);
  await plazaDrawn(page, problems);
}

/** Checks the roads, buildings, water and names of the Plaza view the page is at rest on. */
async function plazaDrawn(page: Page, problems: string[]): Promise<void> {
  const { counts, names } = await drawn(page);
  expect(counts[BASEMAP_IDS.ofmRoad] ?? 0).toBeGreaterThan(100);
  expect(counts[BASEMAP_IDS.ofmBuilding] ?? 0).toBeGreaterThan(0);
  expect(counts[BASEMAP_IDS.ofmWaterFill] ?? 0).toBeGreaterThan(0);
  // Street names along the lines, and the names of the places around.
  expect(names[BASEMAP_IDS.ofmStreetLabel]?.length ?? 0).toBeGreaterThan(3);
  expect(names[BASEMAP_IDS.ofmMajorRoadLabel] ?? []).toContain('Ward Parkway');
  const places = [
    ...(names[BASEMAP_IDS.ofmVillageLabel] ?? []),
    ...(names[BASEMAP_IDS.ofmNeighbourhoodLabel] ?? []),
  ];
  expect(places).toContain('Country Club Plaza');
  // Every label face loaded before the first name was drawn.
  const faces = await labelFaces(page);
  expect(faces.length).toBeGreaterThan(0);
  expect(faces.every((status) => status === 'loaded')).toBe(true);
  expect(problems).toEqual([]);
}

test('the Country Club Plaza view draws roads, buildings, water and names', async ({ page }) => {
  await plazaView(page, watch(page));
});

test.describe('with tiles failed on their way', () => {
  // A service worker that takes the page asks for its tiles itself, out of the route's sight.
  test.use({ serviceWorkers: 'block' });

  test('a street tile the network fails at first leaves no hole in the Plaza view', async ({
    page,
    context,
    streets,
  }) => {
    const problems = watch(page);
    // The zoom 13 tiles under the Plaza, Main Street and Ward Parkway fail every try a worker
    // makes at them (TILE_TRIES), as a bad network failed one on CI, then come.
    const tries = new Map<string, number>();
    await context.route(/^https:\/\/tiles\.openfreemap\.org\/.+\/13\/1943\/\d+\.pbf$/, (route) => {
      const url = route.request().url();
      const attempt = (tries.get(url) ?? 0) + 1;
      tries.set(url, attempt);
      streets.failedHere.add(url);
      return attempt <= TILE_TRIES ? route.abort('failed') : route.continue();
    });
    await openView(page, PLAZA);
    // The route saw the map's workers ask for them, and ask again past the tries it failed.
    expect(tries.size).toBeGreaterThan(0);
    expect(Math.max(...tries.values())).toBeGreaterThan(TILE_TRIES);
    await plazaDrawn(page, problems);
  });
});

test('a frame drawn between two turns of the layers going on is not lost', async ({ page }) => {
  // Every layer waits a turn for the tiles and a frame drawn in software, some dozens of them.
  test.setTimeout(300_000);
  const problems = watch(page);
  // The page puts the map's layers on a turn at a time (index.ts addPendingLayers). Here each
  // layer takes a whole turn. With the roads on, something else changes the style, so the map
  // asks for the street tiles before their names are on. The next turn waits until those tiles
  // are drawn; from there a frame is drawn after each turn, as one is when another tile comes.
  // A frame that throws is a page error.
  await page.addInitScript((road) => {
    /**
     * The layers of names that went on with nothing else new in the style and with a tile of
     * theirs already in, and that a whole frame was then drawn with.
     */
    const namesDrawn: string[] = [];
    let map: MapLibreMap | undefined;
    Object.defineProperty(window, 'snowlightMap', {
      get: () => map,
      set: (made: MapLibreMap) => {
        map = made;
        made.once('style.load', () => {
          const { style } = made;
          const add = style.addLayer.bind(style);
          const timer = window.setTimeout.bind(window);
          let inTurn = false;
          let more = false;
          // Whether a turn asked for by one before it is running. The lights' own layer goes on
          // outside the turns, asks for none after it, and must not pass for the last of them.
          let later = false;
          window.setTimeout = ((run: () => void, ms?: number) => {
            if (!inTurn) return timer(run, ms);
            // The next turn, asked for by this one.
            more = true;
            const turn = (): void => {
              if (made.areTilesLoaded() && !made._styleDirty) {
                later = true;
                run();
                later = false;
              } else timer(turn, 10);
            };
            return timer(turn, 10);
          }) as typeof window.setTimeout;
          style.addLayer = (...given) => {
            const [layer] = given;
            const upToDate = !made._styleDirty;
            const inLater = later;
            const added = add(...given);
            inTurn = true;
            more = false;
            // Longer than a turn may run, so the turn ends with this layer.
            const over = performance.now() + 10;
            while (performance.now() < over);
            queueMicrotask(() => {
              if (!inTurn) return;
              inTurn = false;
              if (layer.id === road) made._update(true);
              const tiles =
                'source' in layer && typeof layer.source === 'string'
                  ? (style.tileManagers[layer.source]?.getRenderableIds() ?? [])
                  : [];
              if (inLater && !more) Object.assign(window, { layersOn: true });
              made.redraw();
              if (layer.type === 'symbol' && upToDate && tiles.length > 0) {
                namesDrawn.push(layer.id);
              }
            });
            return added;
          };
        });
      },
    });
    Object.assign(window, { namesDrawn });
  }, BASEMAP_IDS.ofmRoad);
  await page.goto(`/?at=${PLAZA.join(',')}`);
  await page.waitForFunction(() => (window as unknown as { layersOn?: true }).layersOn, null, {
    timeout: 150_000,
  });
  await atRest(page, PLAZA[2]);
  await plazaDrawn(page, problems);
  const namesDrawn = await page.evaluate(
    () => (window as unknown as { namesDrawn: string[] }).namesDrawn,
  );
  expect(namesDrawn).toContain(BASEMAP_IDS.ofmStreetLabel);
  expect(namesDrawn).toContain(BASEMAP_IDS.ofmVillageLabel);
});

test('a view at a whole zoom level names its streets, and no highway by its number', async ({
  page,
}) => {
  const problems = watch(page);
  // Downtown Kansas City at zoom 13, the zoom street names come in at.
  await openView(page, [39.0997, -94.5786, 13]);
  const { names } = await drawn(page);
  // A Pixel 7 holds three to five side-street names here, one at its edge, so main roads count too.
  const sideStreets = names[BASEMAP_IDS.ofmStreetLabel]?.length ?? 0;
  expect(sideStreets).toBeGreaterThan(1);
  expect(sideStreets + (names[BASEMAP_IDS.ofmMajorRoadLabel]?.length ?? 0)).toBeGreaterThan(3);
  // Highway and exit numbers are nowhere: no label reads a route number.
  const numbered = await page.evaluate(
    () =>
      window.snowlightMap
        ?.getStyle()
        .layers.filter((layer) => layer.type === 'symbol')
        .filter((layer) =>
          JSON.stringify(
            (layer.layout as Record<string, unknown> | undefined)?.['text-field'] ?? '',
          ).includes('"ref"'),
        )
        .map((layer) => layer.id) ?? null,
  );
  expect(numbered).toEqual([]);
  expect(problems).toEqual([]);
});

test('at a downtown school the streets are named and the buildings drawn', async ({ page }) => {
  const problems = watch(page);
  // Crossroads - Central Street, a public charter school in downtown Kansas City, at street zoom.
  await openView(page, [39.10209, -94.586664, 15.2]);
  const { counts, names } = await drawn(page);
  expect(counts[BASEMAP_IDS.ofmBuilding] ?? 0).toBeGreaterThan(5);
  const streets = [
    ...(names[BASEMAP_IDS.ofmStreetLabel] ?? []),
    ...(names[BASEMAP_IDS.ofmMajorRoadLabel] ?? []),
  ];
  expect(streets).toContain('Broadway Boulevard');
  // West 11th Street, a block from the school, by name somewhere along it: where it has room
  // depends on the names around it. A phone is too narrow to count on it.
  if (test.info().project.name === 'desktop') {
    expect(streets).toContain('West 11th Street');
  }
  // The school stands on its grounds, and the park near it goes by its name.
  const grounds = await page.evaluate(
    ({ layer, lon, lat }) => {
      const map = window.snowlightMap;
      if (map === undefined) return 0;
      return map.queryRenderedFeatures(map.project([lon, lat]), { layers: [layer] }).length;
    },
    { layer: BASEMAP_IDS.ofmSchoolGrounds, lon: -94.586664, lat: 39.101946 },
  );
  expect(grounds).toBeGreaterThan(0);
  expect(names[BASEMAP_IDS.ofmParkLabel] ?? []).toContain('Tom and Patty Sweeny Memorial Park');
  // On screen, not only in the tiles: a good share of the map is lit by
  // footprints, streets and names, and none of it past the palette's grey.
  // The legend's colored key sits over the map's corner: it is not the map.
  await page.locator('ul.legend').evaluate((legend) => {
    (legend as HTMLElement).style.visibility = 'hidden';
  });
  const { data, info } = await sharp(await page.locator('.maplibregl-canvas').screenshot())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let lit = 0;
  let colored = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
    if (Math.max(r, g, b) > 12) lit += 1;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 6) colored += 1;
  }
  const pixels = info.width * info.height;
  expect(lit / pixels).toBeGreaterThan(0.15);
  expect(colored / pixels).toBeLessThan(0.001);
  expect(problems).toEqual([]);
});

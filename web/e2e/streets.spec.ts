/**
 * The street tiles most specs are given instead of the outside server's
 * (streets.ts): the app takes them for real ones, cuts them, draws the street
 * and its name, and nothing is asked of the outside server, by the page, by
 * the map's workers or by the service worker. If the app one day asks another
 * address, or refuses these tiles, it shows here first, by name.
 *
 * And the page while the outside server turns everyone away, played here: the
 * map shows all the rest of what it has, and says once that the streets are
 * missing.
 */
import { devices, expect } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';
import type { Map as MapLibreMap } from 'maplibre-gl';

import { BASEMAP_IDS } from '../src/map/basemap/ids';
import { OWN_STREET, STREETS_HOST, test } from './streets';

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
 * Kansas City and Denver, inland, and Detroit, whose tiles the US mask cuts at the border: each
 * the middle of a zoom 13 tile, where the street's name is, so that a phone's screen has it too.
 */
const PLACES = [
  ['Kansas City', [-94.5923, 39.0448]],
  ['Denver', [-105.0073, 39.7241]],
  ['Detroit', [-83.0347, 42.3423]],
] as const;

test.describe.configure({ timeout: 120_000 });

/** Resolves once the tests' own street is drawn with its name where the map is, all of it in. */
async function streetDrawn(page: Page): Promise<void> {
  await page.waitForFunction(
    ([road, name, street]) => {
      const map = window.snowlightMap;
      if (map?.getLayer(road) === undefined || map.getLayer(name) === undefined) return false;
      if (map.isMoving() || !map.loaded() || !map.areTilesLoaded()) return false;
      return (
        map.queryRenderedFeatures({ layers: [road] }).length > 0 &&
        map
          .queryRenderedFeatures({ layers: [name] })
          .some((feature) => (feature.properties as { name?: unknown }).name === street)
      );
    },
    [BASEMAP_IDS.ofmRoad, BASEMAP_IDS.ofmMajorRoadLabel, OWN_STREET] as const,
    { timeout: 90_000, polling: 250 },
  );
}

/** The page's problems, its console's and its own errors, as they come. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    if (GPU_DRIVER_NOISE.test(text) || text === BLOCKED_WORKER) return;
    problems.push(`console.${message.type()}: ${text}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

for (const serviceWorkers of ['block', 'allow'] as const) {
  test.describe(`with the service worker ${serviceWorkers === 'allow' ? 'on' : 'off'}`, () => {
    test.use({ serviceWorkers });

    test('the tests’ own street is drawn, and nothing is asked of the outside server', async ({
      context,
      page,
    }) => {
      const problems = watch(page);
      /** What the page got from the streets' server: itself, and through its service worker. */
      const got = { itself: new Set<string>(), byWorker: new Set<string>() };
      context.on('response', (response) => {
        if (!response.url().startsWith(STREETS_HOST)) return;
        got[response.fromServiceWorker() ? 'byWorker' : 'itself'].add(response.url());
      });

      const [[, [lon, lat]]] = PLACES;
      await page.goto(`/?at=${String(lat)},${String(lon)},13.2`);
      await streetDrawn(page);
      if (serviceWorkers === 'allow') {
        // From here on the worker asks for the page's tiles.
        await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
          timeout: 60_000,
        });
        got.byWorker.clear();
      }
      for (const [name, center] of PLACES.slice(1)) {
        await page.evaluate((to) => window.snowlightMap?.jumpTo({ center: [...to] }), center);
        await test.step(`the street in ${name}`, () => streetDrawn(page));
      }

      // The real server's list names a dated set of its own, and tiles of that set would follow.
      const own = `${STREETS_HOST}planet/tests/`;
      const all = [...got.itself, ...got.byWorker];
      expect(all.filter((url) => url.startsWith(own)).length).toBeGreaterThan(0);
      expect(all.filter((url) => !url.startsWith(own) && url !== `${STREETS_HOST}planet`)).toEqual(
        [],
      );
      const byWorker = [...got.byWorker].filter((url) => url.startsWith(own)).length;
      if (serviceWorkers === 'allow') expect(byWorker).toBeGreaterThan(0);
      else expect(byWorker).toBe(0);
      expect(problems).toEqual([]);
    });
  });
}

test.describe('while the outside server turns everyone away', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
  });

  /** Fails every request to the streets' server, as the browser does an answer it may not read. */
  const turnAway = (context: BrowserContext): Promise<void> =>
    context.route(`${STREETS_HOST}**`, (route) => route.abort('failed'));
  /** The browser's own line for each of them, and the page's one word about it. */
  const FAILED_REQUEST = 'console.error: Failed to load resource: net::ERR_FAILED';
  const SAID_ONCE = 'console.warning: Snowlight: street tiles unavailable for now Failed to fetch';
  const still = (page: Page): Promise<boolean> =>
    page.evaluate(() => document.querySelector('svg.still') !== null);

  test('a link into the streets shows its map with the names of its states and the credits', async ({
    browser,
  }) => {
    const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
    await turnAway(context);
    const page = await context.newPage();
    const problems = watch(page);
    // Kansas City, on the state line, from the street tiles' zoom on.
    await page.goto('/?at=39.1,-94.58,10');
    await expect.poll(() => still(page), { timeout: 60_000 }).toBe(false);
    // Nobody has touched the map.
    await expect(page.locator('.maplibregl-ctrl-attrib')).toHaveCount(1, { timeout: 30_000 });
    await expect
      .poll(
        () =>
          page.evaluate((layer) => {
            const map = window.snowlightMap;
            if (map?.getLayer(layer) === undefined) return [];
            return map
              .queryRenderedFeatures({ layers: [layer] })
              .map((feature) => String((feature.properties as { name?: unknown }).name))
              .sort();
          }, BASEMAP_IDS.usStateAreaLabel),
        { timeout: 30_000 },
      )
      .toEqual(['Kansas', 'Missouri']);
    expect(problems.filter((problem) => problem !== FAILED_REQUEST)).toEqual([SAID_ONCE]);
    await context.close();
  });

  test('a link into the streets shows its map when its address is read only after the map was made', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    await turnAway(context);
    const page = await context.newPage();
    // The code that reads the address, late as on a slow connection: the map is made for the
    // whole country, and sent to the link's place under its still.
    const held: Route[] = [];
    let late = false;
    await page.route(/\/assets\/url-store-[\w-]+\.js(?:\?|$)/, async (route) => {
      if (late) await route.continue();
      else held.push(route);
    });
    await page.goto('/?at=42.33,-83.05,12');
    await page.waitForFunction(
      () => performance.getEntriesByName('snowlight:map-created').length > 0,
      null,
      { timeout: 60_000 },
    );
    expect(held.length).toBeGreaterThan(0);
    late = true;
    await Promise.all(held.map((route) => route.continue()));
    await expect.poll(() => still(page), { timeout: 60_000 }).toBe(false);
    expect(await page.evaluate(() => window.snowlightMap?.getZoom())).toBeCloseTo(12, 3);
    await context.close();
  });
});

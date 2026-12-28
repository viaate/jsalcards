/**
 * The street tiles most specs are given instead of the outside server's
 * (streets.ts): the app takes them for real ones, cuts them, draws the street
 * and its name, and nothing is asked of the outside server, by the page, by
 * the map's workers or by the service worker. If the app one day asks another
 * address, or refuses these tiles, it shows here first, by name.
 */
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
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

for (const serviceWorkers of ['block', 'allow'] as const) {
  test.describe(`with the service worker ${serviceWorkers === 'allow' ? 'on' : 'off'}`, () => {
    test.use({ serviceWorkers });

    test('the tests’ own street is drawn, and nothing is asked of the outside server', async ({
      context,
      page,
    }) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        const text = message.text();
        if (message.type() !== 'error' && message.type() !== 'warning') return;
        if (GPU_DRIVER_NOISE.test(text) || text === BLOCKED_WORKER) return;
        problems.push(`console.${message.type()}: ${text}`);
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      /** What was asked of the streets' server, by the page and by its service worker. */
      const asked = { page: new Set<string>(), worker: new Set<string>() };
      context.on('request', (request) => {
        if (!request.url().startsWith(STREETS_HOST)) return;
        asked[request.serviceWorker() === null ? 'page' : 'worker'].add(request.url());
      });

      const [[, [lon, lat]]] = PLACES;
      await page.goto(`/?at=${String(lat)},${String(lon)},13.2`);
      await streetDrawn(page);
      if (serviceWorkers === 'allow') {
        // From here on the worker asks for the page's tiles.
        await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
          timeout: 60_000,
        });
        asked.worker.clear();
      }
      for (const [name, center] of PLACES.slice(1)) {
        await page.evaluate((to) => window.snowlightMap?.jumpTo({ center: [...to] }), center);
        await test.step(`the street in ${name}`, () => streetDrawn(page));
      }

      // The real server's list names a dated set of its own, and tiles of that set would follow.
      const own = `${STREETS_HOST}planet/tests/`;
      const all = [...asked.page, ...asked.worker];
      expect(all.filter((url) => url.startsWith(own)).length).toBeGreaterThan(0);
      expect(all.filter((url) => !url.startsWith(own) && url !== `${STREETS_HOST}planet`)).toEqual(
        [],
      );
      const byWorker = [...asked.worker].filter((url) => url.startsWith(own)).length;
      if (serviceWorkers === 'allow') expect(byWorker).toBeGreaterThan(0);
      else expect(byWorker).toBe(0);
      expect(problems).toEqual([]);
    });
  });
}

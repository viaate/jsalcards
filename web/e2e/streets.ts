/**
 * Street tiles of the tests' own, for every test that is not about them.
 *
 * From zoom 7 the map asks tiles.openfreemap.org for its streets
 * (src/map/basemap/openfreemap.ts), and a search pick, a school's link or a
 * ZIP code all pass zoom 7 on their way. That server is not ours: for a few
 * minutes it can turn one machine away, and then a test about a panel fails
 * for a server it says nothing of. So the specs that only pass through zoom 7
 * take `test` from here: in each browser context they open, the server's
 * address is answered on this machine, and nothing goes out to it. (A request
 * on its way as its page closes can still get out: nothing waits for it.)
 *
 * The app is told nothing and nothing it says is left out: it asks the real
 * address, reads the answer as it reads the real one, cuts it, draws it, and
 * a street tile it fails is a problem in these tests as it was before. A path
 * the real server does not have is answered 404, as there.
 *
 * What only the real server can prove stays with it. The specs about the
 * streets themselves (city-zoom.spec.ts, us-only.spec.ts), and a test that
 * reads the names of real towns, call `streets.fromOutside()`: they ask the
 * real server, and when it turned the machine away a failed test says so.
 *
 * streets.spec.ts proves that the app takes these tiles for real ones and draws
 * them, with its service worker and without it.
 */
import { test as base } from '@playwright/test';
import type { Browser, BrowserContext, Page, Route } from '@playwright/test';
import type { Map as MapLibreMap } from 'maplibre-gl';

import { BASEMAP_IDS } from '../src/map/basemap/ids';
import { EXTENT, LINE, encodeGeometry } from '../src/map/basemap/mask/mvt';
import { Writer } from '../src/map/basemap/mask/protobuf';

declare global {
  interface Window {
    snowlightMap?: MapLibreMap;
  }
}

/** The outside server the map's streets come from. */
export const STREETS_HOST = 'https://tiles.openfreemap.org/';
const EVERY_ADDRESS = `${STREETS_HOST}**`;

/** The one name in the tests' own tiles, a street's. */
export const OWN_STREET = 'Test Road';

/** The dated set of tiles its TileJSON names, as the real one names its own. */
const OWN_SET = `${STREETS_HOST}planet/tests/`;

const TILE_JSON = JSON.stringify({
  tilejson: '3.0.0',
  tiles: [`${OWN_SET}{z}/{x}/{y}.pbf`],
  minzoom: 0,
  maxzoom: 14,
});

/** A street's line right across the tile, west to east or north to south. */
const westEast = (y: number): number[] => [0, y, EXTENT, y];
const northSouth = (x: number): number[] => [x, 0, x, EXTENT];

/** One layer of the tile: these streets, as one feature with these properties. */
function layer(
  name: string,
  streets: number[][],
  properties: Readonly<Record<string, string>>,
): Uint8Array {
  const entries = Object.entries(properties);
  const street = new Writer()
    .packed(
      2,
      entries.flatMap((_, n) => [n, n]),
    )
    .uint(3, LINE)
    .packed(4, encodeGeometry(LINE, streets))
    .finish();
  const out = new Writer().uint(15, 2).string(1, name).bytes(2, street);
  for (const [key] of entries) out.string(3, key);
  for (const [, value] of entries) out.bytes(4, new Writer().string(1, value).finish());
  return out.uint(5, EXTENT).finish();
}

/** How many streets cross the tile each way: a city's blocks, 80 m of them, at zoom 14. */
const STREETS_ACROSS = 24;

/**
 * The tile, the same one everywhere: a grid of streets and the name of the
 * one through its middle, as OpenMapTiles has them. An empty tile would do for
 * the app's reader too, but then no street layer, no name and no label face
 * would ever be drawn in these tests, and a page that breaks on drawing them
 * would pass; nor would a test that looks for streets on the screen
 * (shell.spec.ts) find any. Primary roads are drawn at every zoom from 7 up,
 * and their names from zoom 12. There is no school, town or water in it,
 * which the tests look for.
 */
const TILE = Buffer.from(
  new Writer()
    .bytes(
      3,
      layer(
        'transportation',
        Array.from({ length: STREETS_ACROSS }, (_, n) =>
          Math.round((n * EXTENT) / STREETS_ACROSS),
        ).flatMap((at) => [westEast(at), northSouth(at)]),
        { class: 'primary' },
      ),
    )
    .bytes(
      3,
      layer('transportation_name', [westEast(EXTENT / 2)], { class: 'primary', name: OWN_STREET }),
    )
    .finish(),
);

/** What the real server says of every answer: any site may read it. */
const ANY_SITE = { 'access-control-allow-origin': '*' };

async function answer(route: Route): Promise<void> {
  const url = route.request().url();
  const { pathname } = new URL(url);
  let given: Parameters<Route['fulfill']>[0];
  if (pathname === '/planet') {
    given = { status: 200, headers: ANY_SITE, contentType: 'application/json', body: TILE_JSON };
  } else if (url.startsWith(OWN_SET) && /\/\d+\/\d+\/\d+\.pbf$/.test(pathname)) {
    const contentType = 'application/vnd.mapbox-vector-tile';
    given = { status: 200, headers: ANY_SITE, contentType, body: TILE };
  } else {
    given = { status: 404, headers: ANY_SITE, body: '' };
  }
  // A test may close its page while a tile is on the way.
  await route.fulfill(given).catch(() => undefined);
}

/**
 * Lets context.route() answer a service worker's requests too, as Playwright does in Chromium
 * only with this flag, read as each worker starts (live-fallback.spec.ts). Once a worker has the
 * page it asks for the page's tiles itself.
 */
const WORKER_ROUTES = 'PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS';

/**
 * Whether this run takes pictures for someone to look at (SNOWLIGHT_NIGHT_SHOTS and the like,
 * each a folder): those show the real streets.
 */
const PICTURES = Object.entries(process.env).some(
  ([name, folder]) => /^SNOWLIGHT_\w+_SHOTS?$/.test(name) && folder !== '',
);

/** Where this test's streets come from. */
class Streets {
  private outside = PICTURES;
  private readonly contexts: BrowserContext[] = [];
  /** The real server's refusals: each request that failed or was answered with an error. */
  readonly refusals: string[] = [];
  /** Tiles the test itself fails on their way: not refusals of the server. */
  readonly failedHere = new Set<string>();

  /**
   * This test is about the real streets: call it before a page of it goes anywhere. It then
   * needs the network, and says so when it fails with the server's refusals behind it.
   */
  async fromOutside(): Promise<void> {
    if (this.outside) return;
    this.outside = true;
    for (const context of this.contexts) {
      await context.unroute(EVERY_ADDRESS);
      this.listen(context);
    }
  }

  /**
   * Answers nothing more for `page` and its context, once its map is at rest with its streets in.
   * While anything is answered here, Playwright keeps the browser's own HTTP cache off: a test
   * that counts on that cache calls this first, and moves the map no more.
   */
  async stopAnswering(page: Page): Promise<void> {
    await page.waitForFunction(
      (road) => {
        const map = window.snowlightMap;
        if (map?.getLayer(road) === undefined) return false;
        return !map.isMoving() && map.loaded() && map.areTilesLoaded();
      },
      BASEMAP_IDS.ofmRoad,
      { timeout: 60_000 },
    );
    if (!this.outside) await page.context().unroute(EVERY_ADDRESS);
  }

  /** Sets a context just opened to its streets. */
  async open(context: BrowserContext): Promise<void> {
    this.contexts.push(context);
    if (this.outside) {
      this.listen(context);
      return;
    }
    process.env[WORKER_ROUTES] = '1';
    await context.route(EVERY_ADDRESS, answer);
  }

  /** Notes the real server's refusals in a context that asks it. */
  private listen(context: BrowserContext): void {
    context.on('requestfailed', (request) => {
      const url = request.url();
      const why = request.failure()?.errorText ?? '';
      if (!url.startsWith(STREETS_HOST) || this.failedHere.has(url)) return;
      // The map gives up tiles it no longer needs, and a page closing gives up the rest.
      if (why !== 'net::ERR_ABORTED') this.refusals.push(`${url}: ${why}`);
    });
    context.on('response', (response) => {
      if (response.url().startsWith(STREETS_HOST) && response.status() >= 400) {
        this.refusals.push(`${response.url()}: HTTP ${String(response.status())}`);
      }
    });
  }
}

/** Playwright's `test`, each context it opens with street tiles of the tests' own. */
export const test = base.extend<{ streets: Streets }>({
  streets: [
    async ({ browser }, use, testInfo) => {
      const streets = new Streets();
      const newContext: Browser['newContext'] = browser.newContext.bind(browser);
      const workerRoutes = process.env[WORKER_ROUTES];
      // The `context` and `page` of a test, and browser.newPage(), open theirs through it too.
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await streets.open(context);
        return context;
      };
      await use(streets);
      Reflect.deleteProperty(browser, 'newContext');
      if (workerRoutes === undefined) Reflect.deleteProperty(process.env, WORKER_ROUTES);
      else process.env[WORKER_ROUTES] = workerRoutes;
      const [first] = streets.refusals;
      if (testInfo.status !== testInfo.expectedStatus && first !== undefined) {
        throw new Error(
          `This test asks the outside street-tile server (${STREETS_HOST}), which turned this ` +
            `machine away ${String(streets.refusals.length)} times while it ran, first ${first}. ` +
            'If nothing else is wrong above, the site is not at fault: run it again later.',
        );
      }
    },
    { auto: true },
  ],
});

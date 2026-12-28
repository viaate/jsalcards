/**
 * Street tiles of the tests' own, for every test that is not about them.
 *
 * From zoom 7 the map asks tiles.openfreemap.org for its streets
 * (src/map/basemap/openfreemap.ts), and a search pick, a school's link or a
 * ZIP code all pass zoom 7 on their way. That server is not ours: for a few
 * minutes it can turn one machine away, and then a test about a panel fails
 * for a server it says nothing of. So the specs that only pass through zoom 7
 * take `test` from here: while a test runs, the server's address is answered
 * on this machine for the whole browser, its pages, their workers and the
 * service worker alike, and nothing goes out to it.
 *
 * It is answered by the browser itself (its Fetch domain, asked for this one
 * address), not by a route of Playwright's: a route turns off the browser's
 * own cache, and a page that shows an old file out of that cache would pass
 * (live-origin.spec.ts looks for one). Nothing else of a test's browser
 * changes.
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
import type { Browser, BrowserContext, CDPSession } from '@playwright/test';

import { EXTENT, LINE, encodeGeometry } from '../src/map/basemap/mask/mvt';
import { Writer } from '../src/map/basemap/mask/protobuf';

/** The outside server the map's streets come from. */
export const STREETS_HOST = 'https://tiles.openfreemap.org/';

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

/** An answer to a request, as the browser takes it. */
interface Answer {
  readonly responseCode: number;
  readonly responseHeaders: { name: string; value: string }[];
  /** In base64. */
  readonly body: string;
}

function answerTo(url: string): Answer {
  const { pathname } = new URL(url);
  const given = (responseCode: number, contentType: string, body: Buffer): Answer => ({
    responseCode,
    responseHeaders: [
      { name: 'content-type', value: contentType },
      // What the real server says of every answer: any site may read it.
      { name: 'access-control-allow-origin', value: '*' },
    ],
    body: body.toString('base64'),
  });
  if (pathname === '/planet') return given(200, 'application/json', Buffer.from(TILE_JSON));
  if (url.startsWith(OWN_SET) && /\/\d+\/\d+\/\d+\.pbf$/.test(pathname)) {
    return given(200, 'application/vnd.mapbox-vector-tile', TILE);
  }
  return given(404, 'text/plain', Buffer.from('no such tile'));
}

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
  private session: CDPSession | null = null;
  private readonly contexts: BrowserContext[] = [];
  /** The real server's refusals: each request that failed or was answered with an error. */
  readonly refusals: string[] = [];
  /** Tiles the test itself fails on their way: not refusals of the server. */
  readonly failedHere = new Set<string>();

  /** From here on the browser answers the streets' address itself. */
  async answer(browser: Browser): Promise<void> {
    if (this.outside) return;
    const session = await browser.newBrowserCDPSession();
    this.session = session;
    session.on('Fetch.requestPaused', ({ requestId, request }) => {
      // Its page may close while a tile is on the way.
      session
        .send('Fetch.fulfillRequest', { requestId, ...answerTo(request.url) })
        .catch(() => undefined);
    });
    await session.send('Fetch.enable', { patterns: [{ urlPattern: `${STREETS_HOST}*` }] });
  }

  /** The browser as it was, or gone with its test. */
  async stop(): Promise<void> {
    await this.session?.detach().catch(() => undefined);
    this.session = null;
  }

  /**
   * This test is about the real streets: call it before a page of it goes anywhere. It then
   * needs the network, and says so when it fails with the server's refusals behind it.
   */
  async fromOutside(): Promise<void> {
    if (this.outside) return;
    this.outside = true;
    await this.stop();
    for (const context of this.contexts) this.listen(context);
  }

  /** A context just opened. */
  open(context: BrowserContext): void {
    this.contexts.push(context);
    if (this.outside) this.listen(context);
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

/** Playwright's `test`, with street tiles of the tests' own in every page it opens. */
export const test = base.extend<{ streets: Streets }>({
  streets: [
    async ({ browser }, use, testInfo) => {
      const streets = new Streets();
      const newContext: Browser['newContext'] = browser.newContext.bind(browser);
      // The `context` and `page` of a test, and browser.newPage(), open theirs through it too.
      browser.newContext = async (options) => {
        const context = await newContext(options);
        streets.open(context);
        return context;
      };
      await streets.answer(browser);
      await use(streets);
      await streets.stop();
      Reflect.deleteProperty(browser, 'newContext');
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

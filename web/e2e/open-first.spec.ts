/**
 * A link to one school or one district opens in order (src/app/opening.ts):
 * its answer first, from its own small files, then the map around it, then
 * everything else. Each check holds back what comes next, and sees that
 * nothing later has been asked for, so the order cannot be lost without a
 * failure here, however fast the machine.
 *
 * One build, with data staged in a temporary folder as live-fallback.spec.ts
 * makes its own: its live root is the real live host and its street tiles
 * OpenFreeMap's, and every request to either is answered here, so nothing goes
 * out to them. The directory holds four schools and every file is SYNTHETIC:
 * made up for this test, living only in the temporary folder.
 *
 * Runs under the desktop project, on a phone's screen. The page's clock is
 * Playwright's, installed at the made-up morning.
 */
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { devices, expect, test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page, Route } from '@playwright/test';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

import { addressOf } from './address';
import { copy } from '../src/copy';
import { partOf, partPath } from '../src/data/open-address';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const LIVE_HOST = 'https://viaate.github.io/snowlight-live/v1/';
const TILES = 'https://tiles.openfreemap.org/';
const WAIT = { timeout: 30_000 };
/** SYNTHETIC: Monday Jan 12, 2026, 6:53 AM in Kansas City, the morning of a made-up storm. */
const NOW = new Date('2026-01-12T12:53:00Z');
const TODAY = '2026-01-12';
const TOMORROW = '2026-01-13';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Runs once, on a phone screen of its own.');
});
test.describe.configure({ timeout: 180_000, mode: 'default' });

/** SYNTHETIC: four made-up schools near Kansas City, in one made-up district. Beta is closed. */
const SCHOOLS = [
  { id: '290000000001', name: 'Alpha Elementary', lon: -94.6, lat: 39.05 },
  { id: '290000000002', name: 'Beta Middle', lon: -94.55, lat: 39.08 },
  { id: '290000000003', name: 'Gamma High', lon: -94.65, lat: 39.0 },
  { id: '290000000004', name: 'Delta Elementary', lon: -94.58, lat: 39.1 },
] as const;
const [ALPHA, BETA] = SCHOOLS;
const DISTRICT = '2900000';
const STAMP = { generated_on: '2026-09-25', schools: SCHOOLS.length, districts: 1 };

function points(): Buffer {
  const bytes = Buffer.alloc(16 + 13 * SCHOOLS.length);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(SCHOOLS.length, 8);
  bytes.writeUInt32LE(STAMP.districts, 12);
  SCHOOLS.forEach((school, i) => {
    const offset = 16 + 13 * i;
    bytes.writeInt32LE(Math.round(school.lon * 1e6), offset);
    bytes.writeInt32LE(Math.round(school.lat * 1e6), offset + 4);
  });
  return bytes;
}

const DATA: Readonly<Record<string, string | Buffer>> = {
  'schools/meta.json': JSON.stringify({
    schema_version: 1,
    generated_on: STAMP.generated_on,
    count: SCHOOLS.length,
    ids: SCHOOLS.map((school) => school.id),
    names: SCHOOLS.map((school) => school.name),
    districts: { ids: [DISTRICT], names: ['Made-up District'] },
    school_years: { public: '2024-2025', private: '2023-2024' },
  }),
  'schools/points.bin': points(),
  'schools/details/index.json': JSON.stringify({
    schema_version: 1,
    directory: STAMP,
    shards: 1,
    first_ids: [ALPHA.id],
    files: ['0.json'],
  }),
  'schools/details/0.json': JSON.stringify({
    schema_version: 1,
    directory: STAMP,
    first: 0,
    rows: SCHOOLS.map((school) => [
      ...[school.id, school.name, 0, 0, DISTRICT, 'Made-up District', '1 Main St', 'Kansas City'],
      ...['MO', '64113', 'Jackson County', 'KG', '05', 300, '8165550100', []],
    ]),
  }),
};

/** SYNTHETIC: 6:47 AM: Beta closed today, nothing said of the others. */
const CLOSINGS = JSON.stringify({
  schema_version: 1,
  generated_at: '2026-01-12T12:47:00Z',
  directory: STAMP,
  days: [
    {
      day: TODAY,
      gaps: [1],
      statuses: [0],
      announced: [null],
      reasons: [0],
      shifts: [],
      clocks: [],
    },
  ],
});
/** SYNTHETIC: a chance of 40 percent each day for the district, made at 6:50 AM. */
const day = { state: 'forecast', p_no_school: 0.4, p_delay: 0.05, reasons: [0] };
const CHANCES = {
  schema_version: 1,
  generated_at: '2026-01-12T12:50:00Z',
  directory: STAMP,
  days: [TODAY, TOMORROW],
  districts: [{ district: 0, time_zone: 'America/Chicago', days: [day, day] }],
};
const WHOLE = 'predictions/latest.json';
const PART = partPath(partOf(DISTRICT));
const LIVE: Readonly<Record<string, string>> = {
  'live/closings.json': CLOSINGS,
  [WHOLE]: JSON.stringify(CHANCES),
  [PART]: JSON.stringify({ ...CHANCES, part: partOf(DISTRICT), parts: 127, school_rows: [] }),
};

let site: { readonly root: string; readonly server: PreviewServer; readonly url: string };

function filesIn(folder: string, prefix = ''): string[] {
  return readdirSync(path.join(folder, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(folder, `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  );
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  if (test.info().project.name !== 'desktop') return;
  const root = mkdtempSync(path.join(tmpdir(), 'snowlight-open-first-e2e-'));
  const publicDir = path.join(root, 'public');
  const put = (file: string, bytes: string | Buffer): void => {
    mkdirSync(path.dirname(path.join(publicDir, file)), { recursive: true });
    writeFileSync(path.join(publicDir, file), bytes);
  };
  for (const file of filesIn(path.join(WEB, 'public'))) {
    if (!file.startsWith('data/')) put(file, readFileSync(path.join(WEB, 'public', file)));
  }
  for (const [file, bytes] of Object.entries(DATA)) put(`data/${file}`, bytes);
  const outDir = path.join(root, 'site');
  const before = process.env.VITE_SNOWLIGHT_LIVE_ROOT;
  process.env.VITE_SNOWLIGHT_LIVE_ROOT = LIVE_HOST;
  try {
    await build({
      root: WEB,
      publicDir,
      cacheDir: path.join(root, 'vite-cache'),
      logLevel: 'warn',
      build: { outDir, emptyOutDir: true },
    });
  } finally {
    if (before === undefined) delete process.env.VITE_SNOWLIGHT_LIVE_ROOT;
    else process.env.VITE_SNOWLIGHT_LIVE_ROOT = before;
  }
  const server = await preview({
    root: WEB,
    logLevel: 'warn',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  });
  const address = server.httpServer.address();
  if (typeof address !== 'object' || address === null) throw new Error('no address');
  site = { root, server, url: `http://127.0.0.1:${String(address.port)}/` };
});

test.afterAll(async () => {
  if (test.info().project.name !== 'desktop') return;
  await site.server.close();
  rmSync(site.root, { recursive: true, force: true });
});

interface Visit {
  readonly context: BrowserContext;
  readonly page: Page;
  /** Each address asked for, in order. */
  readonly asked: string[];
  readonly errors: string[];
  /** Lets go what `hold` held back, and holds nothing more. */
  readonly release: () => void;
}

/** Opens `query`, holding back every answer whose address `hold` matches until told to let go. */
async function visit(
  browser: Browser,
  query: string,
  hold: RegExp | null = null,
  options: BrowserContextOptions & {
    readonly script?: () => void;
    /** Whether every request for the street tiles fails. */
    readonly tilesFail?: boolean;
    /** Waits, in milliseconds, that never end: what they would do in the end has to come sooner. */
    readonly endless?: readonly number[];
  } = {},
): Promise<Visit> {
  const { script, tilesFail = false, endless = [], ...rest } = options;
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    timezoneId: 'America/Chicago',
    serviceWorkers: 'block',
    ...rest,
  });
  if (script !== undefined) await context.addInitScript(script);
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const page = await context.newPage();
  const asked: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  page.on('pageerror', (error) => errors.push(error.message));
  const origin = new URL(site.url).origin;
  const held = async (route: Route): Promise<void> => {
    if (hold?.test(route.request().url()) === true) await released;
  };
  const headers = { 'Access-Control-Allow-Origin': origin };
  await context.route(`${site.url}**`, async (route) => {
    await held(route);
    await route.continue().catch(() => undefined);
  });
  await context.route('https://viaate.github.io/**', async (route) => {
    await held(route);
    const body = LIVE[route.request().url().slice(LIVE_HOST.length)];
    const answer = body === undefined ? { status: 404 } : { status: 200, body };
    await route.fulfill({ ...answer, headers }).catch(() => undefined);
  });
  await context.route(`${TILES}**`, async (route) => {
    if (tilesFail) {
      await route.abort();
      return;
    }
    await held(route);
    const json = !route.request().url().endsWith('.pbf');
    const body = json ? JSON.stringify({ tiles: [`${TILES}t/{z}/{x}/{y}.pbf`] }) : '';
    const type = json ? 'application/json' : 'application/x-protobuf';
    await route
      .fulfill({ status: 200, headers: { ...headers, 'Content-Type': type }, body })
      .catch(() => undefined);
  });
  await page.clock.install({ time: NOW });
  // After the clock, which puts its own timers in.
  await context.addInitScript((waits: readonly number[]) => {
    const real = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, wait?: number, ...rest: unknown[]) =>
      waits.includes(wait ?? 0) ? 0 : real(run, wait, ...rest)) as typeof window.setTimeout;
  }, endless);
  await page.goto(`${site.url}${query}`, { waitUntil: 'commit' });
  return { context, page, asked, errors, release };
}

/** What waits for the map around the link's place: the whole of each file, and the other parts. */
const REST =
  /data\/schools\/(?:meta|points)[.]|predictions\/latest\.json|geo\/us-lines|\/sw\.js|assets\/(?:host|register|school-taps)-/;
const count = (asked: readonly string[], what: RegExp): number =>
  asked.filter((url) => what.test(url)).length;

test('a school’s answer comes from its own files, before the map and before anything whole', async ({
  browser,
}) => {
  const { context, page, asked, errors, release } = await visit(
    browser,
    `?school=${ALPHA.id}`,
    /assets\/maplibre-|tiles\.openfreemap/,
  );
  const panel = page.locator('aside.detail');
  await expect(panel.locator('h2')).toHaveText(ALPHA.name, WAIT);
  await expect(panel.locator('.number')).toHaveText('40%', WAIT);
  // The page is given time to ask for more than it should.
  await page.waitForTimeout(2000);
  expect(count(asked, REST)).toBe(0);
  expect(count(asked, /schools\/open\/[0-9a-f]+\/s\d+\.bin/)).toBe(1);
  expect(count(asked, /schools\/details\//)).toBe(0);
  expect(count(asked, /live\/closings\.json/)).toBe(1);
  // What the answer needs went out before any of the map's code.
  const at = (what: RegExp): number => asked.findIndex((url) => what.test(url));
  for (const first of [/s\d+\.bin/, /parts\/\d+\.json/, /closings\.json/, /DetailPanel-.*\.js/]) {
    expect(at(first)).toBeGreaterThan(-1);
    expect(at(first)).toBeLessThan(at(/assets\/maplibre-/));
  }
  release();
  await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
  expect(errors).toEqual([]);
  await context.close();
});

test('the map around it comes next, and everything else only once that is drawn', async ({
  browser,
}) => {
  for (const link of [`?school=${ALPHA.id}`, `?district=${DISTRICT}`]) {
    const { context, page, asked, errors, release } = await visit(browser, link, /\.pbf$/);
    await expect(page.locator('aside.detail .number')).toHaveText('40%', WAIT);
    // Its street tiles are on their way, and nothing else is asked for beside them.
    await expect.poll(() => count(asked, /\.pbf$/), WAIT).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    expect(asked.filter((url) => REST.test(url))).toEqual([]);
    // Made at the place: the country is never shown.
    await expect
      .poll(() => page.evaluate(() => window.snowlightMap?.getZoom() ?? 0), WAIT)
      .toBeGreaterThan(8);
    release();
    await expect.poll(() => count(asked, /predictions\/latest\.json/), WAIT).toBe(1);
    await expect.poll(() => count(asked, /data\/schools\/points/), WAIT).toBe(1);
    // (The map's worker reads the lines the page has fetched, here past the browser's cache.)
    await expect.poll(() => count(asked, /geo\/us-lines/), WAIT).toBeGreaterThan(0);
    // The same words once the whole files are in.
    await expect(page.locator('aside.detail .number')).toHaveText('40%');
    expect(errors).toEqual([]);
    await context.close();
  }
});

test('the rest comes as soon as the map is drawn, with a view of the link’s own and with reduced motion too', async ({
  browser,
}) => {
  for (const [link, reducedMotion] of [
    [`?school=${ALPHA.id}&at=${String(ALPHA.lat)},${String(ALPHA.lon)},13`, 'no-preference'],
    [`?school=${ALPHA.id}&at=${String(ALPHA.lat)},${String(ALPHA.lon)},13`, 'reduce'],
    [`?school=${ALPHA.id}`, 'reduce'],
  ] as const) {
    const { context, page, asked, errors } = await visit(browser, link, null, { reducedMotion });
    await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
    // Well within the 12 s nothing is ever held longer than (app/opener.ts).
    await expect
      .poll(() => count(asked, /data\/schools\/points/), { timeout: 6000 })
      .toBeGreaterThan(0);
    expect(errors).toEqual([]);
    await context.close();
  }
});

/** Notes every state the panel shows of its day, from its first frame on. */
const noteDays = (): void => {
  const said: string[] = [];
  Object.assign(window, { said });
  const look = (): void => {
    const panel = document.querySelector('aside.detail');
    if (panel !== null) {
      const now = [...panel.querySelectorAll('.headline, .number')]
        .map((each) => each.textContent.trim())
        .join(' | ');
      if (said.at(-1) !== now) said.push(now);
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
const daysOf = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { said: string[] }).said);

test('a closed school is never shown a chance, nor nothing, while the file that says so is late', async ({
  browser,
}) => {
  const { context, page, release } = await visit(browser, `?school=${BETA.id}`, /closings\.json/, {
    script: noteDays,
  });
  await expect(page.locator('aside.detail h2')).toHaveText(BETA.name, WAIT);
  await page.waitForTimeout(1500);
  await expect(page.locator('aside.detail .number, aside.detail .headline')).toHaveCount(0);
  release();
  await expect(page.locator('aside.detail .headline')).toHaveText(
    copy.statusLine.closed.today,
    WAIT,
  );
  // Nothing before its day, and its day never anything else.
  expect((await daysOf(page))[0]).toBe('');
  for (const said of (await daysOf(page)).slice(1))
    expect(said).toContain(copy.statusLine.closed.today);
  await context.close();
});

test('without its small files the panel says the same, from the whole ones', async ({
  browser,
}) => {
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  const bare = await context.newPage();
  const origin = new URL(site.url).origin;
  await context.route(/schools\/open\//, (route) => route.fulfill({ status: 404 }));
  await context.route(`${TILES}**`, (route) => route.abort());
  await context.route('https://viaate.github.io/**', (route) => {
    const name = route.request().url().slice(LIVE_HOST.length);
    const body = name.includes('parts/') ? undefined : LIVE[name];
    const headers = { 'Access-Control-Allow-Origin': origin };
    return route.fulfill(
      body === undefined ? { status: 404, headers } : { status: 200, headers, body },
    );
  });
  await bare.clock.install({ time: NOW });
  await bare.goto(`${site.url}?school=${ALPHA.id}`);
  await expect(bare.locator('aside.detail h2')).toHaveText(ALPHA.name, WAIT);
  await expect(bare.locator('aside.detail .number')).toHaveText('40%', WAIT);
  await context.close();
});

test('street tiles that never come keep neither the map nor the rest back for good', async ({
  browser,
}) => {
  const { context, page, asked } = await visit(browser, `?school=${ALPHA.id}`, /\.pbf$/);
  await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
  await expect.poll(() => count(asked, /predictions\/latest\.json/), WAIT).toBe(1);
  await context.close();
});

test('a connection lost as the near map is drawn keeps neither the mode switch nor the taps out', async ({
  browser,
}) => {
  const { context, page, release } = await visit(browser, `?school=${ALPHA.id}`, /\.pbf$/);
  // Each file's first request is lost; the next answers.
  const lost = new Set<string>();
  await context.route(/assets\/(?:host|school-taps)-[^/]*\.(?:js|css)/, async (route) => {
    // A sheet is asked for again under an address of its own (late-code.ts).
    const url = new URL(route.request().url()).pathname;
    if (lost.has(url)) await route.fallback();
    else {
      lost.add(url);
      await route.abort('internetdisconnected');
    }
  });
  await expect(page.locator('aside.detail .number')).toHaveText('40%', WAIT);
  release();
  await expect(page.locator('.mode-switch').first()).toBeVisible(WAIT);
  // With its own styles: a sheet lost once is asked for again before the switch goes on.
  const shown = page.locator('.mode-switch').first();
  expect(await shown.evaluate((node) => getComputedStyle(node).display)).toBe('flex');
  expect([...lost].some((url) => /\/host-[^/]*\.css/.test(url))).toBe(true);
  expect([...lost].some((url) => url.includes('/host-'))).toBe(true);
  expect([...lost].some((url) => url.includes('/school-taps-'))).toBe(true);
  await context.close();
});

/** The map is made, and has been given its layers: from here its street tiles are all it waits for. */
const mapMade = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.snowlightMap?.getZoom() !== undefined, null, WAIT);

/** How long a link's map waits for its tiles before it shows as it is (index.ts LINK_REVEAL_MS). */
const REVEAL = 4000;
/** How long the rest waits for the near map at the very most (opener.ts NEAR_LIMIT_MS). */
const NEAR_LIMIT = 12_000;

test('street tiles that fail do not hold the map back: it shows what it has at once', async ({
  browser,
}) => {
  const { context, page, asked } = await visit(browser, `?school=${ALPHA.id}`, null, {
    tilesFail: true,
    endless: [REVEAL, NEAR_LIMIT],
  });
  await mapMade(page);
  await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
  await expect.poll(() => count(asked, /data\/schools\/points/), WAIT).toBe(1);
  await context.close();
});

test('street tiles that are slow hold the lights back a few seconds, not for as long as they take', async ({
  browser,
}) => {
  const { context, page, asked } = await visit(browser, `?school=${ALPHA.id}`, /\.pbf$/, {
    endless: [NEAR_LIMIT],
  });
  await mapMade(page);
  await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
  await expect.poll(() => count(asked, /data\/schools\/points/), WAIT).toBe(1);
  await context.close();
});

test('a drag or a wheel on the still country moves the map, before its tiles are in', async ({
  browser,
}) => {
  for (const how of ['drag', 'wheel'] as const) {
    const { context, page } = await visit(browser, `?school=${ALPHA.id}`, /\.pbf$/, {
      viewport: { width: 1200, height: 800 },
      isMobile: false,
      hasTouch: false,
      endless: [REVEAL],
    });
    await mapMade(page);
    await expect
      .poll(() => page.evaluate(() => window.snowlightMap?.getZoom() ?? 0), WAIT)
      .toBeGreaterThan(8);
    const view = (): Promise<string> =>
      page.evaluate(() => {
        const at = window.snowlightMap?.getCenter();
        return `${String(at?.lng)} ${String(at?.lat)} ${String(window.snowlightMap?.getZoom())}`;
      });
    const before = await view();
    expect(await page.locator('.map.is-live').count()).toBe(0);
    await page.mouse.move(800, 400);
    if (how === 'drag') {
      await page.mouse.down();
      await page.mouse.move(700, 340, { steps: 5 });
      await page.mouse.up();
    } else {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(100);
      await page.mouse.wheel(0, 300);
    }
    await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
    await expect.poll(view, WAIT).not.toBe(before);
    await context.close();
  }
});

test('a phone without WebGL opens the panel, and says the day', async ({ browser }) => {
  const { context, page, asked } = await visit(browser, `?school=${ALPHA.id}`, null, {
    script: () => {
      HTMLCanvasElement.prototype.getContext = () => null;
    },
  });
  await expect(page.locator('aside.detail h2')).toHaveText(ALPHA.name, WAIT);
  await expect(page.locator('aside.detail .number')).toHaveText('40%', WAIT);
  // Nothing waits for a map that does not come.
  await expect.poll(() => count(asked, /predictions\/latest\.json/), WAIT).toBe(1);
  await context.close();
});

test('the panel closed before the map is there: the map comes, and the rest with it', async ({
  browser,
}) => {
  const { context, page, asked, errors, release } = await visit(
    browser,
    `?school=${ALPHA.id}`,
    /assets\/maplibre-/,
  );
  await expect(page.locator('aside.detail .number')).toHaveText('40%', WAIT);
  await page.locator('aside.detail').getByRole('button', { name: copy.detail.close }).click();
  await expect(page.locator('aside.detail')).toHaveCount(0);
  await expect.poll(() => addressOf(page.url()).get('school')).toBeNull();
  release();
  await expect(page.locator('.map.is-live')).toBeVisible(WAIT);
  await expect.poll(() => count(asked, /geo\/us-lines/), WAIT).toBeGreaterThan(0);
  await expect.poll(() => count(asked, /data\/schools\/points/), WAIT).toBe(1);
  expect(errors).toEqual([]);
  await context.close();
});

test('a link takes no focus as it opens, and a bare address asks for no school’s file', async ({
  browser,
}) => {
  const link = await visit(browser, `?school=${ALPHA.id}`);
  await expect(link.page.locator('aside.detail .number')).toHaveText('40%', WAIT);
  await expect(link.page.locator('.map.is-live')).toBeVisible(WAIT);
  expect(await link.page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
  await link.context.close();

  const bare = await visit(browser, '');
  await expect(bare.page.locator('.map.is-live')).toBeVisible(WAIT);
  expect(count(bare.asked, /schools\/open\/|predictions\/parts\/|assets\/opener-/)).toBe(0);
  await bare.context.close();
});

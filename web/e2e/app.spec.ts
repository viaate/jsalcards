/**
 * The integrated app: the shell, the map with its glow, search, share links,
 * the pinned school and the service worker, working as one.
 *
 * Two builds are checked:
 *
 * - the default build (playwright.config.ts builds it), which ships no data:
 *   nothing under data/ is ever requested, nothing glows, search shows
 *   nothing, and the build holds no data of any kind;
 * - a build with data staged in its public/data/ folder, made here in a
 *   temporary folder. Its search index is built by scripts/build-search-index.mjs
 *   from real records: two cities and one ZIP code copied from the pipeline's
 *   search records, and two schools with the names and places the pipeline's
 *   school directory gives them (but for the private one, made up). Its
 *   directory holds those two schools as the pipeline wrote them, and three
 *   more near Kansas City for the chance section (Shawnee Mission East and a
 *   school in each district next door).
 *   Its closings and predictions files are SYNTHETIC: no real closings or
 *   forecasts exist in September, so the statuses, the storm and its chances
 *   are made up for this test and live only in the temporary folder while it
 *   runs. So are its season stats and track record, for the menu: the
 *   pipeline publishes neither yet.
 *
 * Runs once, under the desktop project; tests set their own viewports.
 * The street tiles are the tests' own (streets.ts), so none of this needs the
 * network but the test of the later days' rings, which reads real towns' names.
 * WebGL here is SwiftShader, whose frames are slow, and a page's first flight
 * into streets holds the page for seconds (FIRST_FLIGHT_MS). A test that
 * waits on the map or on a timer waits in real time, with the date fixed
 * alone (fixDate): a faked clock would stretch each by the frames it draws.
 */
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { devices, expect } from '@playwright/test';
import type { Browser, BrowserContext, Locator, Page, Route } from '@playwright/test';
import sharp from 'sharp';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

import { addressOf, viewAt } from './address';
import { STATUS_KEYS, copy } from '../src/copy';
import { answerCopy } from '../src/copy-answer';
import { chanceCopy, chanceFormat } from '../src/copy-chance';
import { diagCopy, diagFormat } from '../src/copy-diag';
import { frontLinksCopy } from '../src/copy-front-links';
import { format } from '../src/copy-format';
import { laterCopy, laterFormat } from '../src/copy-later';
import { THEME_STORAGE_KEY } from '../src/theme/event';
import { DEFAULT_THEME, THEME_IDS, THEMES_UNRELEASED } from '../src/theme/ids';
import { shareCopy } from '../src/copy-share';
import { OPEN_SETTLE_ZOOM } from '../src/map/basemap/flight';
import { COPIED_MS } from '../src/ui/share';

import { smallFields } from './fields';
import { test } from './streets';
import { fontsReady } from './waits';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const GLOW_LAYER = 'snowlight-glow';
const FIRST_LABEL_LAYER = 'ofm-label-neighbourhood';
const WRENWOOD_HILL = 'A1900000';
/** The address of its own page, and of Border Star Montessori's (src/pages/slug.ts). */
const WRENWOOD_PAGE = `schools/mo/the-wrenwood-hill-school-foxmere-campus-${WRENWOOD_HILL}/`;
const BORDER_STAR_PAGE = 'schools/mo/border-star-montessori-291640000557/';
const BORDER_STAR_ID = '291640000557';
const BORDER_STAR = { lon: -94.592692, lat: 39.013304 };
/** Where Wrenwood Hill, the made-up private school, is in the test's directory. */
const WRENWOOD_HILL_PLACE = { lon: -94.580311, lat: 39.033929 };
const SHAWNEE_MISSION_EAST = '201164001574';
/** Where Blue Valley High is, as the staged directory has it. */
const BLUE_VALLEY = { lon: -94.656, lat: 38.839 };
const PIN_KEY = 'snowlight:pin';
/** Chrome's own lines about SwiftShader, not the page's. */
const GPU_DRIVER_NOISE =
  /GL Driver Message|GPU stall due to ReadPixels|Automatic fallback to software WebGL/;
/** What a module breakModule broke says as it runs. */
const LOST_MODULE = 'made to fail for this test';
/** Playwright's own line when a test blocks the service worker, not the page's. */
const BLOCKED_WORKER = 'Service Worker registration blocked by Playwright';

/** Words that would give away made-up data in a build. */
const SYNTHETIC_MARKERS = /synthetic|lorem ipsum|sample data|placeholder data|dummy data|fixture/i;

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
});

test.describe.configure({ timeout: 120_000 });

interface Watch {
  problems: string[];
  requests: string[];
}

/** Console errors and warnings, page errors, failed and non-2xx requests, and every URL asked for. */
function watch(page: Page): Watch {
  const problems: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    const type = message.type();
    const text = message.text();
    if (
      (type === 'error' || type === 'warning') &&
      !GPU_DRIVER_NOISE.test(text) &&
      text !== BLOCKED_WORKER
    ) {
      problems.push(`console.${type}: ${text}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    // The map cancels tiles it no longer needs, and leaving a page cancels what it was loading.
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') {
      problems.push(`requestfailed: ${request.url()}`);
    }
  });
  page.on('response', (response) => {
    if (response.status() >= 400)
      problems.push(`HTTP ${String(response.status())}: ${response.url()}`);
  });
  page.on('request', (request) => requests.push(request.url()));
  return { problems, requests };
}

/** Every request of `page` that failed, as "<error> <url>", in order: what a failed wait says. */
function failedRequests(page: Page): string[] {
  const failed: string[] = [];
  page.on('requestfailed', (request) => {
    failed.push(`${request.failure()?.errorText ?? ''} ${request.url()}`);
  });
  return failed;
}

/**
 * `error`, a wait on `page` that failed, with what the page itself shows of why: whether it has
 * a panel at all, its worker, the style sheets that have not loaded, its failed requests and its
 * problems (test-only: the page is read as the test fails).
 */
async function withPageState(
  error: unknown,
  page: Page,
  failed: readonly string[],
  problems: readonly string[],
): Promise<unknown> {
  const state = await page
    .evaluate(() => ({
      url: location.href,
      ready: document.readyState,
      panels: document.querySelectorAll('aside.detail').length,
      headlines: [...document.querySelectorAll('aside.detail .status .headline')].map(
        (line) => line.textContent,
      ),
      controlled: navigator.serviceWorker.controller !== null,
      unstyled: [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
        .filter((link) => link.sheet === null)
        .map((link) => link.href),
    }))
    .catch((reason: unknown) => String(reason));
  const said = `\nThe page as the wait failed: ${JSON.stringify(state)}\nIts failed requests: ${JSON.stringify(failed)}\nIts problems: ${JSON.stringify(problems)}`;
  if (error instanceof Error) {
    error.message += said;
    return error;
  }
  return new Error(`${String(error)}${said}`);
}

/**
 * Stops the page's calendar at `now`, and nothing else: `new Date()` and `Date.now()` give `now`,
 * while timers, animation frames and performance.now run as they do. page.clock fakes those too,
 * and its time then moves on 16 ms for each frame the page draws: where a frame takes longer, as
 * the map's do in software, a flight or a timer takes that many times as long in real time.
 */
async function fixDate(page: Page, now: Date): Promise<void> {
  await page.addInitScript((time: number) => {
    class FixedDate extends Date {
      constructor(...args: unknown[]) {
        super(...((args.length === 0 ? [time] : args) as [number]));
      }

      static override now(): number {
        return time;
      }
    }
    globalThis.Date = FixedDate as unknown as DateConstructor;
  }, now.getTime());
}

/**
 * How long a page's first flight into streets may take here. The first frames that draw the
 * street layers hold the page while the software renderer builds what it draws them with: 10 to
 * 20 s on a busy machine (Chrome's trace: the frame's commit waits in ReadPixels on
 * ContextVk::finishImpl), on top of the flight's own seconds. Later flights take seconds.
 */
const FIRST_FLIGHT_MS = 90_000;

async function waitForMap(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelector('svg.still') === null, null, {
    timeout: FIRST_FLIGHT_MS,
  });
}

/**
 * What `button` says from here on, each change of its words in turn, kept in the page: words that
 * show for a moment are seen however late the test looks. `stayed` is how long `word` was there, in
 * milliseconds, once it has gone (null before), and `late` whether it stayed longer than `ms`, by a
 * timer of the page's own begun as it came: a page held by a frame holds that timer and the
 * button's alike, so a slow machine lengthens `stayed` but does not make the word late.
 */
async function sayings(
  button: Locator,
  word: string,
  ms: number,
): Promise<() => Promise<{ said: string[]; stayed: number | null; late: boolean }>> {
  const record = await button.evaluateHandle(
    (element, { brief, most }) => {
      const words = (): string => element.textContent.replace(/\s+/g, ' ').trim();
      const kept = { said: [words()], stayed: null as number | null, late: false };
      let came: number | null = null;
      new MutationObserver(() => {
        const now = words();
        if (now === kept.said.at(-1)) return;
        kept.said.push(now);
        if (came !== null) kept.stayed = performance.now() - came;
        came = null;
        if (now !== brief) return;
        came = performance.now();
        setTimeout(() => {
          if (words() === brief) kept.late = true;
        }, most);
      }).observe(element, { childList: true, characterData: true, subtree: true });
      return kept;
    },
    { brief: word, most: ms },
  );
  return () => record.evaluate(({ said, stayed, late }) => ({ said, stayed, late }));
}

/**
 * The least a button's word for what it did stays, in milliseconds: long enough to read, and
 * COPIED_MS but for what a busy page takes from setting its timer to showing the word.
 */
const READABLE_MS = COPIED_MS - 500;

interface GlowStats {
  count: number;
  glowCount: number;
  frames: number;
  mode: string;
}

/** Every layout shift the page has had, by the text of what moved: none is ever expected. */
async function layoutShifts(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const done = (shifts: string[]): void => {
          observer.disconnect();
          resolve(shifts);
        };
        const observer = new PerformanceObserver((list) => {
          done(
            list.getEntries().map((entry) => {
              const { value, sources } = entry as unknown as {
                value: number;
                sources: { node?: Node | null }[];
              };
              const moved = sources.map((source) => source.node?.textContent?.trim() ?? '?');
              return `${String(value)} ${moved.join(' | ')}`;
            }),
          );
        });
        // Buffered: the shifts so far come at once, and with none nothing comes.
        observer.observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => {
          done([]);
        }, 500);
      }),
  );
}

/** The glow layer's own numbers, once it is on the map. */
async function glowStats(page: Page): Promise<GlowStats> {
  await page.waitForFunction((id) => window.snowlightMap?.getLayer(id) !== undefined, GLOW_LAYER, {
    timeout: 30_000,
  });
  return page.evaluate((id) => {
    const layer = window.snowlightMap?.getLayer(id) as unknown as {
      implementation: { stats: GlowStats };
    };
    const { count, glowCount, frames, mode } = layer.implementation.stats;
    return { count, glowCount, frames, mode };
  }, GLOW_LAYER);
}

/** Resolves once the map is at rest with every tile in. */
async function settleMap(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const map = window.snowlightMap;
      return map !== undefined && map.loaded() && map.areTilesLoaded() && !map.isMoving();
    },
    null,
    { timeout: FIRST_FLIGHT_MS, polling: 100 },
  );
}

/** Where a place is on the screen, in CSS pixels. */
async function onScreen(
  page: Page,
  place: { readonly lon: number; readonly lat: number },
): Promise<{ x: number; y: number }> {
  return page.evaluate(({ lon, lat }) => {
    const map = window.snowlightMap;
    if (map === undefined) throw new Error('no map');
    const point = map.project([lon, lat]);
    const box = map.getContainer().getBoundingClientRect();
    return { x: box.left + point.x, y: box.top + point.y };
  }, place);
}

async function mapView(page: Page): Promise<{ lat: number; lon: number; zoom: number }> {
  return page.evaluate(() => {
    const map = window.snowlightMap;
    if (map === undefined) throw new Error('no map');
    const center = map.getCenter();
    return { lat: center.lat, lon: center.lng, zoom: map.getZoom() };
  });
}

/**
 * Resolves once the map has come to rest near a place. The map is waited for first: a linked
 * school's panel can show before MapLibre has loaded, and a poll that throws is not polled again.
 */
async function expectMapNear(
  page: Page,
  lat: number,
  lon: number,
  zoom: number,
  timeout = FIRST_FLIGHT_MS,
): Promise<void> {
  await page.waitForFunction(() => window.snowlightMap !== undefined, null, { timeout });
  await expect
    .poll(
      async () => {
        const view = await mapView(page);
        return (
          Math.abs(view.lat - lat) < 0.01 &&
          Math.abs(view.lon - lon) < 0.01 &&
          Math.abs(view.zoom - zoom) < 0.05
        );
      },
      { timeout },
    )
    .toBe(true);
}

function filesIn(folder: string, prefix = ''): string[] {
  return readdirSync(path.join(folder, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(folder, `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`],
  );
}

/**
 * The address of the chunk of the build in `site` that holds the module `source` (as
 * "src/app/boot.ts"), found by the chunks' source maps: two chunks may share a name (app/boot.ts
 * and account/boot.ts are both boot-*.js).
 */
function chunkHolding(site: string, source: string): RegExp {
  const assets = path.join(site, 'assets');
  const chunks = readdirSync(assets).filter((file) => {
    if (!file.endsWith('.js.map')) return false;
    const map = JSON.parse(readFileSync(path.join(assets, file), 'utf8')) as { sources: string[] };
    return map.sources.some((from) => from.endsWith(`/web/${source}`));
  });
  if (chunks.length !== 1) throw new Error(`${source} is in ${String(chunks.length)} chunks`);
  const file = (chunks[0] ?? '').replace(/\.map$/u, '').replace(/[.]/gu, '\\.');
  return new RegExp(`/assets/${file}(?:\\?|$)`, 'u');
}

/**
 * How a test fails a request once: refused (no answer at all, as a dropped connection), answered
 * with a server's error (a 503, as a host overloaded or a deploy in flight answers), or never
 * answered (as a request that stalls).
 */
type Failing = 'refused' | 'server error' | 'stalled';

/** "<what> is refused once", and so on, for a test's name. */
function failing(what: string, how: Failing): string {
  if (how === 'refused') return `${what} is refused once`;
  if (how === 'server error') return `the server answers ${what} with an error once`;
  return `${what} never answers the first time`;
}

/** The directory's own files, which a panel waits on only without its small one. */
const WHOLE_FILE = /details|meta|points/;

/** A link's own small file comes empty (data/open.ts), so its panel reads the whole ones. */
async function withoutOwnFile(page: Page): Promise<void> {
  await page.route(/\/data\/schools\/open\//, (route) => route.fulfill({ status: 200, body: '' }));
}

/**
 * Fails, as `how` says, the first request of `page` that `matching` matches (the first `times`),
 * and lets every later one through. Resolves to the list of the URLs failed, filled in as they are.
 */
async function failOnce(page: Page, matching: RegExp, how: Failing, times = 1): Promise<string[]> {
  const failures: string[] = [];
  await page.route(matching, async (route) => {
    if (failures.length >= times) {
      await route.fallback();
      return;
    }
    failures.push(route.request().url());
    if (how === 'refused') await route.abort('failed');
    else if (how === 'server error') await route.fulfill({ status: 503, body: '' });
    // Never answered: held for as long as the page is open.
    else await new Promise<never>(() => undefined);
  });
  return failures;
}

/**
 * Answers every request of `page` for the chunk `matching` with a module that says LOST_MODULE in
 * the console and throws as it runs, for as long as `broken` says, and with the chunk itself from
 * then on. Every browser keeps a module that threw failed for as long as the page is open; one
 * whose request failed, only some keep. So the page cannot get this one back but by loading again,
 * whichever browser it is in. Resolves to a list with the page's address at each time the broken
 * module ran, once a page at most, filled in as it does.
 */
async function breakModule(
  page: Page,
  matching: RegExp,
  broken: () => boolean = () => true,
): Promise<string[]> {
  const ran: string[] = [];
  page.on('console', (message) => {
    if (message.text() === LOST_MODULE) ran.push(page.url());
  });
  await page.route(matching, async (route) => {
    if (!broken()) {
      await route.fallback();
      return;
    }
    // The chunk's own code follows, for the names it exports.
    const chunk = await route.fetch();
    const said = JSON.stringify(LOST_MODULE);
    await route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      headers: { 'cache-control': 'no-store' },
      body: `console.info(${said}); throw new Error(${said});${await chunk.text()}`,
    });
  });
  return ran;
}

/** Each document `page` asks for, by its address, in order: its first load, and any after it. */
function documentsOf(page: Page): string[] {
  const documents: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents.push(request.url());
    }
  });
  return documents;
}

/** When the page last loaded again for a module it had lost (index.html snowlightLost), or null. */
function lastLost(page: Page): Promise<string | null> {
  return page.evaluate(() => sessionStorage.getItem('snowlight:lost'));
}

/** Every page of `context` opens as one that last loaded again for a lost module at `at` left it. */
async function lostAt(context: BrowserContext, at: number): Promise<void> {
  await context.addInitScript((time: number) => {
    if (sessionStorage.getItem('snowlight:lost') === null) {
      sessionStorage.setItem('snowlight:lost', String(time));
    }
  }, at);
}

/** Resolves once the page holds no style sheet that has not loaded. */
async function expectSheetsIn(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
          .filter((link) => link.sheet === null)
          .map((link) => link.href),
      ),
    )
    .toEqual([]);
}

/**
 * How long a page may take to give up on a part of its map: every wait before asking again, half
 * a minute in all (src/map/basemap/load.ts askAgain), then a new page's first frames.
 */
const MAP_GIVEN_UP_MS = FIRST_FLIGHT_MS + 60_000;

/** Resolves once the map is up: made, and the still of the country gone from under it. */
async function expectMapUp(page: Page, timeout = FIRST_FLIGHT_MS): Promise<void> {
  await page.waitForFunction(
    () => window.snowlightMap !== undefined && document.querySelector('svg.still') === null,
    null,
    { timeout },
  );
}

// The default build: no data. -----------------------------------------------------------

test.describe('with no data shipped', () => {
  test('the glow is on the map, under every label and dark, and nothing under data/ is asked for', async ({
    browser,
    baseURL,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const { problems, requests } = watch(page);
    await page.goto('/');
    await waitForMap(page);
    const stats = await glowStats(page);
    // Empty, it holds nothing on the GPU either: no shaders are compiled until schools light up.
    expect(stats.mode).toBe('none');
    expect([stats.count, stats.glowCount]).toEqual([0, 0]);
    const order = await page.evaluate(() => window.snowlightMap?.getLayersOrder() ?? []);
    expect(order.indexOf(GLOW_LAYER)).toBeGreaterThan(0);
    expect(order.indexOf(GLOW_LAYER)).toBeLessThan(order.indexOf(FIRST_LABEL_LAYER));

    // The worker registers and the page settles: still nothing asked of data/ or of other sites.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
      timeout: 30_000,
    });
    await page.waitForTimeout(1000);
    const origin = new URL(baseURL ?? '').origin;
    expect(requests.filter((url) => new URL(url).pathname.includes('/data/'))).toEqual([]);
    // MapLibre starts its workers from blob: URLs the page makes; they carry the site's origin.
    expect(
      requests.filter(
        (url) =>
          !url.startsWith(`${origin}/`) &&
          !url.startsWith(`blob:${origin}/`) &&
          !url.startsWith('data:'),
      ),
    ).toEqual([]);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the menu opens from its button beside the field: what the map shows and About, asking nothing of data/', async ({
    browser,
  }) => {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const where = `${String(viewport.width)}x${String(viewport.height)}`;
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      await page.goto('/');
      await waitForMap(page);
      const button = page.getByRole('button', { name: copy.menu.label, exact: true });
      await expect(button).toHaveAttribute('aria-expanded', 'false');

      await button.click();
      const menu = page.locator('aside.menu');
      await expect(menu).toBeVisible();
      await arrived(menu);
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await expect(button).toHaveAttribute('aria-controls', (await menu.getAttribute('id')) ?? '');
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute('aria-label', copy.menu.label);
      // Today's statuses and the kinds of school, then About: all four statuses in use on the
      // pill, nothing counted, and nothing says there is nothing.
      await expect(menu.locator('h2')).toHaveText([copy.menu.today, copy.menu.kinds]);
      await expect(menu.locator('.item .name')).toHaveText([
        copy.menu.all,
        ...STATUS_KEYS.map((key) => copy.status[key]),
        copy.menu.public,
        copy.menu.private,
        copy.nav.about,
      ]);
      await expect(menu.locator('.item.is-on .name')).toHaveText([copy.menu.all]);
      await expect(menu.getByRole('radio', { name: copy.menu.all })).toBeChecked();
      await expect(menu.getByRole('checkbox', { name: copy.menu.public })).toBeChecked();
      await expect(menu.getByRole('checkbox', { name: copy.menu.private })).toBeChecked();
      await expect(menu.locator('.value:not(:empty)')).toHaveCount(0);
      expect(await menu.textContent()).not.toMatch(/not enough|no data/iu);
      await expectMenuGrid(menu, viewport.width >= 720 ? 40 : 44, where);
      // Last, the page's own links (index.html), in rows like About's.
      const links = menu.locator('#links a');
      await expect(links).toHaveText([
        frontLinksCopy.schools,
        frontLinksCopy.how,
        frontLinksCopy.about,
      ]);
      await expect(links.first()).toHaveAttribute('href', '/schools/');
      await expect(links.last()).toHaveAttribute('href', '/about/');
      const about = await menu.getByRole('button', { name: copy.nav.about }).boundingBox();
      if (about === null) throw new Error('no box');
      for (const [n, link] of (await links.all()).entries()) {
        await expect(link).toBeVisible();
        expect(await link.boundingBox(), where).toEqual({
          ...about,
          y: about.y + (n + 1) * about.height,
        });
      }

      // Under the field and lined up with it (at a desktop's size its left edge on the field's),
      // clear of the key at the foot of the screen, and nothing on it moved.
      const field = await page.locator('.search').boundingBox();
      const panel = await menu.boundingBox();
      const legend = await page.locator('ul.legend').boundingBox();
      if (field === null || panel === null || legend === null) throw new Error('no box');
      expect(panel.y, where).toBe(field.y + field.height + 8);
      if (viewport.width >= 720) {
        expect(panel.x, where).toBe(field.x);
        expect(panel.x, where).toBe(124);
        expect(panel.width, where).toBeLessThan(field.width);
        expect(panel.y + panel.height, where).toBeLessThan(legend.y);
      } else {
        expect(panel.x, where).toBe(field.x);
        expect(panel.width, where).toBe(field.width);
      }
      expect(await layoutShifts(page), where).toEqual([]);

      // About opens its page: what the site is and how to read its lights, nothing counted, and
      // the way back, which goes back to the list and to About's row.
      await menu.getByRole('button', { name: copy.nav.about }).click();
      const back = menu.getByRole('button', { name: copy.detail.back, exact: true });
      await expect(back).toBeFocused();
      await expect(menu.locator('.lead')).toHaveText(copy.about.what);
      await expect(menu.locator('.text')).toHaveText([copy.about.glow]);
      await expect(menu.locator('dl, table')).toHaveCount(0);
      await back.click();
      await expect(menu.getByRole('button', { name: copy.nav.about })).toBeFocused();

      // One status chosen: its row takes the pill, the key steps back from the others, and the
      // button says the map shows less than everything; all four again, and it is as it was.
      await menu.locator('label.item', { hasText: copy.status.closed }).click();
      await expect(menu.locator('.item.is-on .name')).toHaveText([copy.status.closed]);
      await expect.poll(() => keyMarks(page)).toEqual([1, 0.4, 0.4, 0.4]);
      await expect.poll(() => filteredDot(page)).toBe(true);
      await menu.locator('label.item', { hasText: copy.menu.all }).click();
      await expect.poll(() => keyMarks(page)).toEqual([1, 1, 1, 1]);
      await expect.poll(() => filteredDot(page)).toBe(false);

      // Escape closes it and gives the keyboard back to the button.
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(button).toHaveAttribute('aria-expanded', 'false');
      await expect(button).toBeFocused();

      // A press on the map closes it too, and it opens again on its list.
      await button.click();
      await expect(menu).toBeVisible();
      await expect(menu.locator('h2')).toHaveText([copy.menu.today, copy.menu.kinds]);
      // On the map, clear of the menu: on a phone it ends about 140 px from the foot of the screen.
      const below = panel.y + panel.height + 16;
      await page.mouse.click(viewport.width - 60, Math.max(viewport.height - 150, below));
      await expect(menu).toHaveCount(0);

      await page.waitForTimeout(500);
      expect(requests.filter((url) => new URL(url).pathname.includes('/data/'))).toEqual([]);
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('search takes text and shows nothing, says nothing, and loads no index', async ({
    browser,
  }) => {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      await page.goto('/');
      await waitForMap(page);
      const input = page.locator('input.search-input');
      await input.click();
      await input.pressSequentially('kansas city', { delay: 20 });
      await page.waitForTimeout(1500);
      await expect(input).toHaveValue('kansas city');
      await expect(input).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('[role="listbox"], [role="option"], .results')).toHaveCount(0);
      await expect(page.locator('[role="status"]')).toHaveText('');
      await input.press('Enter');
      await page.waitForTimeout(300);
      expect(new URL(page.url()).search).toBe('');
      expect(requests.filter((url) => url.includes('search-index'))).toEqual([]);
      expect(page.workers().filter((worker) => !worker.url().startsWith('blob:'))).toEqual([]);
      // The clear button empties the field and keeps focus in it.
      await page.locator('button.search-clear').click();
      await expect(input).toHaveValue('');
      await expect(input).toBeFocused();
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('the service worker registers only after the page has loaded, and takes the page', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    // When the page loaded and when it first asked to register a worker, on the page's own clock.
    await context.addInitScript(() => {
      const times = { load: Number.NaN, register: Number.NaN };
      Object.assign(window, { swTimes: times });
      window.addEventListener('load', () => {
        times.load = performance.now();
      });
      const container = navigator.serviceWorker;
      const register = container.register.bind(container);
      container.register = (...args: Parameters<ServiceWorkerContainer['register']>) => {
        if (Number.isNaN(times.register)) times.register = performance.now();
        return register(...args);
      };
    });
    const page = await context.newPage();
    await page.goto('/');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
      timeout: 30_000,
    });
    const times = await page.evaluate(
      () => (window as unknown as { swTimes: { load: number; register: number } }).swTimes,
    );
    expect(Number.isFinite(times.load)).toBe(true);
    expect(Number.isFinite(times.register)).toBe(true);
    expect(times.register).toBeGreaterThanOrEqual(times.load);
    expect(
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope),
    ).toBe(new URL('/', page.url()).href);
    await context.close();
  });

  test('a plain visit opens the pinned school without a history entry; a link keeps its own', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    await context.addInitScript(
      ([key, school]) => {
        localStorage.setItem(key, JSON.stringify({ v: 1, school }));
      },
      [PIN_KEY, WRENWOOD_HILL] as const,
    );
    const page = await context.newPage();
    await page.goto('/');
    const before = await page.evaluate(() => history.length);
    await expect.poll(() => addressOf(page.url()).get('school')).toBe(WRENWOOD_HILL);
    expect(await page.evaluate(() => history.length)).toBe(before);

    // A shared view is what the sender saw: the pin does not replace it.
    await page.goto('/?at=39.045,-94.595,13.2');
    await waitForMap(page);
    await page.waitForTimeout(500);
    expect(addressOf(page.url()).get('school')).toBeNull();

    // A shared school opens that school, whatever is pinned.
    await page.goto('/?school=291640000557');
    await waitForMap(page);
    await page.waitForTimeout(500);
    expect(addressOf(page.url()).get('school')).toBe('291640000557');
    await context.close();
  });

  test('a link the address store reads while the map is being created opens there, and the address keeps it', async ({
    browser,
  }) => {
    // Two pages' first frames of streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    // The store's code is held past its first try's deadline, so the map is created without it,
    // and let go once MapLibre's code is in, after the map has taken the stand-in's view.
    for (const [shape, options] of [
      ['desktop', { viewport: { width: 1440, height: 900 } }],
      ['phone', devices['Pixel 7']],
    ] as const) {
      const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
      // The map's setup after its creation waits until the store's code has run, so it is read
      // before the map is up whatever the machine's speed.
      await context.addInitScript(() => {
        const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
        const yieldNow = scheduler?.yield?.bind(scheduler);
        if (scheduler === undefined || yieldNow === undefined) return;
        let run: (code: Promise<unknown>) => void = () => undefined;
        const ran = new Promise<unknown>((resolve) => {
          run = resolve;
        });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.name.includes('/assets/url-store-')) {
              run(import(entry.name).catch(() => undefined));
            }
          }
        }).observe({ type: 'resource' });
        scheduler.yield = async () => {
          if (performance.getEntriesByName('snowlight:map-created').length > 0) await ran;
          await yieldNow();
        };
      });
      const page = await context.newPage();
      const held: Route[] = [];
      let answered = false;
      await page.route(/\/assets\/url-store-[\w-]+\.js(?:\?|$)/, async (route) => {
        if (answered) await route.continue();
        else held.push(route);
      });
      await page.goto('/?at=42.33,-83.05,12');
      await page.waitForFunction(
        () => performance.getEntriesByName('snowlight:map-loaded').length > 0,
        null,
        { polling: 5, timeout: 30_000 },
      );
      answered = true;
      await Promise.all(held.map((route) => route.continue()));
      await expectMapNear(page, 42.33, -83.05, 12);
      await waitForMap(page);
      expect(new URL(page.url()).search, shape).toBe('?at=42.33,-83.05,12');
      await context.close();
    }
  });

  test('"/" goes to the search field; its key shows only with a keyboard, and no update time shows', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const { problems } = watch(page);
    await page.goto('/');
    await waitForMap(page);
    const input = page.locator('input.search-input');
    const key = page.locator('.search-key');
    await expect(key).toBeVisible();
    await expect(input).toHaveAttribute('aria-keyshortcuts', '/');

    // From the map: the field takes focus, nothing is typed, and the key steps aside.
    await page.mouse.click(720, 500);
    await expect(input).not.toBeFocused();
    await page.keyboard.press('/');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('');
    await expect(key).toHaveCSS('opacity', '0');
    // In the field, "/" is text like any other.
    await page.keyboard.type('a/b');
    await expect(input).toHaveValue('a/b');
    // Back on the map, "/" returns to the field with its text selected, ready to replace.
    await page.mouse.click(720, 500);
    await page.keyboard.press('/');
    await expect(input).toBeFocused();
    await page.keyboard.type('duluth');
    await expect(input).toHaveValue('duluth');

    // Nothing live is shown, so no time is given.
    await expect(page.locator('.updated, time')).toHaveCount(0);
    expect(problems).toEqual([]);
    await context.close();

    // A touch screen has no "/" key: the hint is not shown.
    const phone = await browser.newContext(devices['Pixel 7']);
    const touch = await phone.newPage();
    await touch.goto('/');
    await expect(touch.locator('input.search-input')).toBeVisible();
    await expect(touch.locator('.search-key')).toBeHidden();
    await phone.close();
  });

  test('the build holds no data, and nothing made up', () => {
    const dist = path.join(WEB, 'dist');
    const files = filesIn(dist);
    expect(files.filter((file) => file.startsWith('data/'))).toEqual([]);
    const flagged = files.filter((file) =>
      SYNTHETIC_MARKERS.test(readFileSync(path.join(dist, file)).toString('latin1')),
    );
    expect(flagged).toEqual([]);
  });

  test('the wordmark is marked for masking, and the shell reads from the copy', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('h1.wordmark')).toHaveAttribute('data-brand', '');
    await expect(page.locator('h1.wordmark')).toHaveText(`${copy.appName}: ${answerCopy.headline}`);
    await expect(page.locator('input.search-input')).toHaveAttribute(
      'placeholder',
      copy.search.placeholder,
    );
  });
});

/**
 * How many frames the page may draw from its same-place worker made to all of it asked: eight
 * short tasks at most (src/map/same-places.ts), each a frame or two's wait on a busy page. A step
 * that waited for the page to be idle, or on a timer, takes far more.
 */
const ASK_FRAMES = 30;

/**
 * How long the same-place worker may take to answer once it runs and has all it was asked, in
 * milliseconds, by its own clock: a frame that holds the page does not count against it.
 */
const SAME_PLACE_MS = 2_000;

/** How many times the phone test makes its cards, each on a phone new to the site. */
const CARD_MAKES = 5;

/** How many times the reference picture is timed beside each make. */
const REFERENCE_SAMPLES = 3;

/**
 * How long the reference picture below takes at a quarter of the CPU on the machine the
 * card's 500 ms was set and measured on, in milliseconds: its median there over the two
 * quietest of five runs (30 timings, Nov 10 2026). With it, the 500 ms reads: a Story takes
 * no longer than five thirds of the reference picture, on any machine.
 */
const REFERENCE_MS = 300;

/** The trace categories ownTimes reads: the page's tasks, and its measures. */
const OWN_TIME_TRACE = ['disabled-by-default-devtools.timeline', 'blink.user_timing'];

/** One event of Chrome's trace, as far as ownTimes reads it; its times are in microseconds. */
interface TraceEvent {
  readonly name: string;
  readonly ph: string;
  readonly pid: number;
  readonly tid: number;
  readonly ts: number;
  readonly dur?: number;
  /** How long the thread itself ran of `dur`. */
  readonly tdur?: number;
  readonly args?: { readonly name?: string };
}

/**
 * How long each of the page's measures took by the page's own time, in milliseconds, by name and
 * in turn, from Chrome's trace of it (OWN_TIME_TRACE): from its start to its end, less what the
 * machine took from the page in the middle of its tasks to run something else (another test's
 * browser, or this one's own drawing, which has no graphics card here). A wait of the page's own,
 * with no task of it running, counts in full. On a machine with nothing else to do it is the time
 * on the clock.
 */
function ownTimes(trace: Buffer): Map<string, number[]> {
  const { traceEvents } = JSON.parse(trace.toString()) as { traceEvents: TraceEvent[] };
  const main = new Set(
    traceEvents
      .filter((event) => event.name === 'thread_name' && event.args?.name === 'CrRendererMain')
      .map(({ pid, tid }) => `${String(pid)} ${String(tid)}`),
  );
  const tasks = traceEvents.filter(
    ({ name, ph, pid, tid }) =>
      name === 'RunTask' && ph === 'X' && main.has(`${String(pid)} ${String(tid)}`),
  );
  const times = new Map<string, number[]>();
  const begun = new Map<string, number>();
  const marks = traceEvents
    .filter(({ ph }) => ph === 'b' || ph === 'e')
    .sort((a, b) => a.ts - b.ts);
  for (const { name, ph, pid, ts: end } of marks) {
    if (ph === 'b') {
      begun.set(name, end);
      continue;
    }
    const start = begun.get(name);
    if (start === undefined) continue;
    let taken = 0;
    for (const { pid: page, ts, dur = 0, tdur = dur } of tasks) {
      const inside = Math.min(end, ts + dur) - Math.max(start, ts);
      if (page === pid && inside > 0) taken += (inside / dur) * Math.max(0, dur - tdur);
    }
    times.set(name, [...(times.get(name) ?? []), (end - start - taken) / 1000]);
  }
  return times;
}

/** What the reference picture's measure is called on the page's performance timeline. */
const REFERENCE_MEASURE = 'reference picture';

/**
 * A reference picture, made in the page and timed: a Story's size, a glow over the whole of
 * it and a few hundred bars, encoded to a PNG as a card is. It never changes, so its time says
 * how fast the page runs at that moment: on a slower runner, or one busy with the test beside
 * this one, it takes longer by as much as a card does. Its time is measured as `name`.
 */
function referencePicture(name: string): Promise<number> {
  const started = performance.now();
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx === null) return Promise.reject(new Error('no 2D canvas'));
  ctx.fillStyle = '#05070a';
  ctx.fillRect(0, 0, 1080, 1920);
  for (const [radius, light] of [
    [1400, 'rgba(127, 212, 255, 0.3)'],
    [420, 'rgba(127, 212, 255, 0.42)'],
  ] as const) {
    const glow = ctx.createRadialGradient(540, 700, 0, 540, 700, radius);
    glow.addColorStop(0, light);
    glow.addColorStop(1, 'rgba(127, 212, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1080, 1920);
  }
  // The same bars every time: a fixed sequence stands in for chance.
  let seed = 12_345;
  const next = (): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  for (let bar = 0; bar < 600; bar++) {
    ctx.fillStyle = `rgba(255, 255, 255, ${String(0.2 + 0.8 * next())})`;
    ctx.beginPath();
    ctx.roundRect(80 + 700 * next(), 120 + 1700 * next(), 12 + 220 * next(), 4 + 28 * next(), 6);
    ctx.fill();
  }
  return new Promise<number>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error('no PNG'));
      else resolve(performance.measure(name, { start: started, end: performance.now() }).duration);
    }, 'image/png');
  });
}

/** A text's measures at 100 pixels, as the card's layout reads a face (src/ui/share-card.ts Face). */
type Face = (text: string, weight: number) => { advance: number; left: number; right: number };

/** What these tests use of the card's own code. */
interface CardCode {
  readonly CARD_TONES: Readonly<
    Record<string, { readonly field: string; readonly flake: string; readonly hill: string }>
  >;
  readonly LEFT: number;
  readonly RIGHT: number;
  readonly fontOf: (size: number, weight: number) => string;
  readonly offsets: (
    face: Face,
    text: string,
    weight: number,
    tracking: number,
    wordSpace: number,
  ) => number[];
}

/**
 * The card's own code (src/ui/share-card.ts), loaded as a test runs rather than imported above:
 * its types reach the panel's view, whose modules this suite's type check does not read.
 */
async function cardCode(): Promise<CardCode> {
  const file = new URL('../src/ui/share-card.ts', import.meta.url).href;
  return (await import(file)) as CardCode;
}

/** A color's three channels, from #rrggbb. */
function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * A saved card, read back as pixels, is the poster of its status: its field's color at the top
 * left and low on the left edge, the white hill at the middle of its foot, and no type past
 * the measure. Left of the left edge and right of the right one (a column in from each, for a
 * letter's faint edge), above the hill's ends, every pixel lies between the field's color and
 * the crystal's, give or take 2: so in the real face, as the browser draws it, no letter
 * starts before the edge every line starts on, and none runs past the edge every line ends by.
 */
async function expectPoster(png: Buffer, card: CardCode, tone: string): Promise<void> {
  const colors = card.CARD_TONES[tone];
  if (colors === undefined) throw new Error(`no poster for ${tone}`);
  const { LEFT, RIGHT } = card;
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  expect([width, info.channels]).toEqual([1080, 3]);
  const pixel = (x: number, y: number): number[] => [
    ...data.subarray((y * width + x) * 3, (y * width + x) * 3 + 3),
  ];
  const field = channels(colors.field);
  const flake = channels(colors.flake);
  expect(pixel(10, 10)).toEqual(field);
  expect(pixel(4, height - 40)).toEqual(field);
  expect(pixel(540, height - 4)).toEqual(channels(colors.hill));
  const low = field.map((value, n) => Math.min(value, flake[n] ?? value) - 2);
  const high = field.map((value, n) => Math.max(value, flake[n] ?? value) + 2);
  const outside: string[] = [];
  let toned = 0;
  for (let y = 0; y <= height - 61; y++) {
    for (let x = 0; x < width; x++) {
      const at = pixel(x, y);
      if (at.every((value, n) => value === flake[n])) toned++;
      if (x >= LEFT - 1 && x <= RIGHT) continue;
      if (at.some((value, n) => value < (low[n] ?? 0) || value > (high[n] ?? 255))) {
        if (outside.length < 5) outside.push(`${String(x)},${String(y)}: ${at.join(' ')}`);
      }
    }
  }
  expect(outside).toEqual([]);
  // The crystal stands behind the type, tone on tone.
  expect(toned).toBeGreaterThan(20_000);
}

// A build with data staged. ------------------------------------------------------------

/**
 * Real records (September 2026): the cities and the ZIP code as
 * pipeline/out/site-data/search has them, the schools as search records made
 * from their names and places in pipeline/out/site-data/schools (the private
 * school made up, in the same shape).
 */
const SEARCH_RECORDS = [
  '{"geoid":"2036000","kind":"city","lat":39.122539,"lon":-94.741781,"name":"Kansas City","population":157805,"state":"KS"}',
  '{"geoid":"2938000","kind":"city","lat":39.125155,"lon":-94.550313,"name":"Kansas City","population":521220,"state":"MO"}',
  '{"districts":[{"leaid":"2916400","name":"Kansas City 33 School District","share":1.0}],"lat":39.01414,"lon":-94.595493,"states":["MO"],"zcta":"64113"}',
  '{"kind":"school","id":"291640000557","name":"BORDER STAR MONTESSORI","sub":"","state":"MO","lat":39.013304,"lon":-94.592692,"weight":0}',
  '{"kind":"school","id":"A1900000","name":"THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS","sub":"","state":"MO","lat":39.033929,"lon":-94.580311,"weight":0}',
];

/**
 * Those two schools as the pipeline's directory has them (schools/meta.json, points.bin; the
 * private one made up),
 * three near Kansas City for the chance section, and two private schools the directory puts
 * at one place (one building in Clinton, Iowa), in the directory's order (by id).
 */
const DIRECTORY_SCHOOLS = [
  {
    id: '201014000137',
    name: 'Olathe North Sr High',
    lon: -94.8093,
    lat: 38.888,
    district: 0,
    kind: 0,
  },
  {
    id: SHAWNEE_MISSION_EAST,
    name: 'Shawnee Mission East High',
    lon: -94.631999,
    lat: 38.991687,
    district: 1,
    kind: 0,
  },
  {
    id: '201200000112',
    name: 'Blue Valley High',
    lon: -94.656,
    lat: 38.839,
    district: 2,
    kind: 0,
  },
  {
    id: '291640000557',
    name: 'BORDER STAR MONTESSORI',
    lon: -94.592692,
    lat: 39.013304,
    district: 3,
    kind: 0,
  },
  {
    id: WRENWOOD_HILL,
    name: 'THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS',
    lon: -94.580311,
    lat: 39.033929,
    district: 0xffffffff,
    kind: 1,
  },
  {
    id: 'A2392105',
    name: 'THE LIGHTHOUSE SCHOOLS',
    lon: -90.198864,
    lat: 41.851665,
    district: 0xffffffff,
    kind: 1,
  },
  {
    id: 'A2400078',
    name: 'DIAMOND STAR ACADEMY',
    lon: -90.198864,
    lat: 41.851665,
    district: 0xffffffff,
    kind: 1,
  },
] as const;
const DIRECTORY_ON = '2026-09-25';
/** The directory's districts, in its order (by id). */
const DISTRICTS = [
  ['2010140', 'Olathe'],
  ['2011640', 'Shawnee Mission Pub Sch'],
  ['2012000', 'Blue Valley'],
  ['2916400', 'KANSAS CITY 33'],
] as const;
const STAMP = {
  generated_on: DIRECTORY_ON,
  schools: DIRECTORY_SCHOOLS.length,
  districts: DISTRICTS.length,
};

function directoryMeta(): string {
  return JSON.stringify({
    schema_version: 1,
    generated_on: DIRECTORY_ON,
    count: DIRECTORY_SCHOOLS.length,
    ids: DIRECTORY_SCHOOLS.map((school) => school.id),
    names: DIRECTORY_SCHOOLS.map((school) => school.name),
    districts: {
      ids: DISTRICTS.map(([id]) => id),
      names: DISTRICTS.map(([, name]) => name),
    },
    school_years: { public: '2024-2025', private: '2023-2024' },
  });
}

function directoryPoints(): Buffer {
  const bytes = Buffer.alloc(16 + 13 * DIRECTORY_SCHOOLS.length);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(DIRECTORY_SCHOOLS.length, 8);
  bytes.writeUInt32LE(DISTRICTS.length, 12);
  DIRECTORY_SCHOOLS.forEach((school, i) => {
    const at = 16 + 13 * i;
    bytes.writeInt32LE(Math.round(school.lon * 1e6), at);
    bytes.writeInt32LE(Math.round(school.lat * 1e6), at + 4);
    bytes.writeUInt32LE(school.district, at + 8);
    bytes.writeUInt8(school.kind, at + 12);
  });
  return bytes;
}

/**
 * Those schools as the directory's own tables list them (the detail files
 * scripts/stage-data.mjs writes, src/data/details-format.ts), one shard and its index.
 */
function directoryDetails(): { index: string; shard: string } {
  const directory = STAMP;
  const kansas = (
    id: string,
    name: string,
    district: number,
    street: string,
    city: string,
    zip: string,
    enrollment: number,
    phone: string,
  ): unknown[] => {
    const [districtId, districtName] = DISTRICTS[district] ?? ['', ''];
    return [
      id,
      name,
      0,
      district,
      districtId,
      districtName,
      street,
      city,
      'KS',
      zip,
      'Johnson County',
      '09',
      '12',
      enrollment,
      phone,
      [],
    ];
  };
  /** One of the two schools at one place in Clinton, which lists the other (at `at`) as 0 m away. */
  type Listed = (typeof DIRECTORY_SCHOOLS)[number];
  const clinton = (
    own: Listed,
    other: Listed,
    at: number,
    low: string,
    high: string,
    enrollment: number,
    phone: string,
  ): unknown[] => [
    own.id,
    own.name,
    own.kind,
    null,
    null,
    null,
    '400 N BLUFF BLVD',
    'CLINTON',
    'IA',
    '52732',
    'Clinton County',
    low,
    high,
    enrollment,
    phone,
    [[at, other.id, other.name, 0, other.lon, other.lat]],
  ];
  const [lighthouse, diamond] = [DIRECTORY_SCHOOLS[5], DIRECTORY_SCHOOLS[6]];
  const rows = [
    kansas(
      '201014000137',
      'Olathe North Sr High',
      0,
      '600 E Prairie St',
      'Olathe',
      '66061',
      2011,
      '9137807140',
    ),
    kansas(
      SHAWNEE_MISSION_EAST,
      'Shawnee Mission East High',
      1,
      '7500 Mission Rd',
      'Prairie Village',
      '66208',
      1737,
      '9139936600',
    ),
    kansas(
      '201200000112',
      'Blue Valley High',
      2,
      '6001 W. 159th St.',
      'Stilwell',
      '66085',
      1396,
      '9132394800',
    ),
    [
      '291640000557',
      'BORDER STAR MONTESSORI',
      0,
      3,
      '2916400',
      'KANSAS CITY 33',
      '6321 WORNALL RD',
      'KANSAS CITY',
      'MO',
      '64113',
      'Jackson County',
      'PK',
      '06',
      251,
      '8164185150',
      [
        [
          4,
          WRENWOOD_HILL,
          'THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS',
          2530,
          -94.580311,
          39.033929,
        ],
      ],
    ],
    [
      WRENWOOD_HILL,
      'THE WRENWOOD HILL SCHOOL - FOXMERE CAMPUS',
      1,
      null,
      null,
      null,
      '100 W 1ST ST',
      'KANSAS CITY',
      'MO',
      '64112',
      'Jackson County',
      'PK',
      '12',
      1180,
      '8165550142',
      [[3, '291640000557', 'BORDER STAR MONTESSORI', 2530, -94.592692, 39.013304]],
    ],
    clinton(lighthouse, diamond, 6, '06', '12', 30, '5632494566'),
    clinton(diamond, lighthouse, 5, 'KG', '08', 222, '5632499086'),
  ];
  return {
    index: JSON.stringify({
      schema_version: 1,
      directory,
      shards: 1,
      first_ids: [DIRECTORY_SCHOOLS[0].id],
      files: ['0.json'],
    }),
    shard: JSON.stringify({ schema_version: 1, directory, first: 0, rows }),
  };
}

/** SYNTHETIC: made-up statuses for Border Star and Wrenwood Hill, for this test only. */
const SYNTHETIC_DAY = '2026-01-12';
const SYNTHETIC_NOW = new Date('2026-01-12T18:00:00Z');
function syntheticClosings(): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T12:42:00Z',
    directory: STAMP,
    days: [
      {
        day: SYNTHETIC_DAY,
        gaps: [3, 0],
        statuses: [0, 1],
        announced: [98, 40],
        reasons: [0, 1],
        shifts: [120],
        clocks: [null],
      },
    ],
  });
}

/**
 * Two schools the staged directory puts at one place, picked from it: the first two found at
 * exactly the same longitude and latitude, in its order.
 */
function samePlacePair(): readonly [number, number] {
  for (let a = 0; a < DIRECTORY_SCHOOLS.length; a++) {
    for (let b = a + 1; b < DIRECTORY_SCHOOLS.length; b++) {
      const [one, two] = [DIRECTORY_SCHOOLS[a], DIRECTORY_SCHOOLS[b]];
      if (one?.lon === two?.lon && one?.lat === two?.lat) return [a, b];
    }
  }
  throw new Error('the staged directory has no two schools at one place');
}

/**
 * Where a Nearby row lays its words out, in CSS pixels: the right edge of its distance's ink
 * (the text's own boxes, line by line) and of the label column the distance stands in, the left
 * edge of the name's ink, and the gutter the rows keep between their columns.
 */
async function nearbyLayout(
  row: Locator,
): Promise<{ ink: number; column: number; name: number; gutter: number }> {
  return row.evaluate((element) => {
    const label = element.querySelector('.near-distance');
    const name = element.querySelector('.near-name');
    if (label === null || name === null) throw new Error('a Nearby row without its two columns');
    const ink = (node: Element): DOMRect => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect();
    };
    return {
      ink: ink(label).right,
      column: label.getBoundingClientRect().right,
      name: ink(name).left,
      gutter: Number.parseFloat(getComputedStyle(element).columnGap),
    };
  });
}

/** That a Nearby row's distance stays in its column, the gutter clear before the name. */
async function expectNearbyInColumns(row: Locator): Promise<void> {
  const { ink, column, name, gutter } = await nearbyLayout(row);
  expect(gutter).toBeGreaterThan(0);
  expect(ink).toBeLessThanOrEqual(column + 0.5);
  expect(name - ink).toBeGreaterThanOrEqual(gutter - 0.5);
}

/** SYNTHETIC: a made-up day with one school closed, at the place of `school`, for this test only. */
function syntheticClosedAt(school: number): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T12:42:00Z',
    directory: STAMP,
    days: [
      {
        day: SYNTHETIC_DAY,
        gaps: [school],
        statuses: [0],
        announced: [98],
        reasons: [0],
        shifts: [],
        clocks: [],
      },
    ],
  });
}

/** SYNTHETIC: a made-up season for the menu, for this test only, adding up as the pipeline's must. */
function syntheticSeason(): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T12:42:00Z',
    season: '2025-2026',
    through: '2026-01-12',
    days: [
      ['2026-01-05', 1, 0, 0, 0],
      ['2026-01-12', 1, 1, 0, 0],
    ],
    states: [['MO', 2, 1, 0, 0]],
    schools: 2,
    districts: 1,
  });
}

/** SYNTHETIC: a made-up track record for the menu, for this test only. */
function syntheticTrackRecord(): string {
  const calibration = (given: number, happened: number) => ({
    forecasts: given,
    outcomes: happened,
    bins: Array.from({ length: 10 }, (_, n) => [
      n * 10,
      n * 10 + 10,
      n === 8 ? given : 0,
      n === 8 ? happened : 0,
    ]),
  });
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T12:42:00Z',
    first_day: '2026-01-05',
    last_day: '2026-01-12',
    leads: [{ lead_days: 1, no_school: calibration(4, 3), delay: calibration(0, 0) }],
  });
}

/** SYNTHETIC: that Monday at 9:05 PM in Kansas City, the evening before the made-up storm. */
const EVENING = new Date('2026-01-13T03:05:00Z');
const ZONE = 'America/Chicago';

/**
 * SYNTHETIC: the live file that evening at 9:00 PM. Monday's two statuses as before, and for
 * Tuesday, Blue Valley (8:41 PM) and Olathe (8:52 PM), next door to Shawnee Mission, canceled.
 */
function syntheticEveningClosings(): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-13T03:00:00Z',
    directory: STAMP,
    days: [
      {
        day: SYNTHETIC_DAY,
        gaps: [3, 0],
        statuses: [0, 1],
        announced: [956, 898],
        reasons: [0, 1],
        shifts: [120],
        clocks: [null],
      },
      {
        day: '2026-01-13',
        gaps: [0, 1],
        statuses: [0, 0],
        announced: [8, 19],
        reasons: [0, 0],
        shifts: [],
        clocks: [],
      },
    ],
  });
}

/**
 * SYNTHETIC: the chances made that evening, in the shape the prediction engine is to write
 * (pipeline/snowlight/schemas/predictions.py). Shawnee Mission (district 1): 64% for Tuesday,
 * the snow on the ground hour by hour and how that adds up. Kansas City 33 (district 3), closed
 * Monday: 22% for Tuesday, with how cold it will feel. Olathe and Blue Valley: no forecast.
 */
function syntheticPredictions(): string {
  const nothing = { state: 'no_threat' };
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-13T03:00:00Z',
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    districts: [
      {
        district: 1,
        time_zone: ZONE,
        neighbors: [2, 0],
        days: [
          nothing,
          {
            state: 'forecast',
            p_no_school: 0.64,
            p_delay: 0.18,
            reasons: [0, 2],
            previous: { p_no_school: 0.41, at: '2026-01-12T23:00:00Z' },
            announces_at: '2026-01-13T11:30:00Z',
            buses_at: '2026-01-13T13:00:00Z',
            hours: {
              kind: 'snow_total',
              start: '2026-01-13T03:00:00Z',
              values: [0.0, 0.0, 0.2, 0.6, 1.1, 1.8, 3.3, 4.8, 6.3, 7.1, 7.5],
              low: 6.0,
              high: 9.0,
              heavy: { first: 6, last: 8 },
            },
            why: {
              base: {
                kind: 'alert',
                points: 30,
                alert: 'winter_storm_warning',
                borrowed: false,
                live: false,
              },
              reasons: [
                { kind: 'snow_total', points: 16, low: 6.0, high: 9.0, overnight: true },
                { kind: 'neighbors', points: 9, districts: [2, 0], status: 0 },
                {
                  kind: 'timing',
                  points: 7,
                  start: '2026-01-13T08:00:00Z',
                  end: '2026-01-13T11:00:00Z',
                },
                { kind: 'wind_chill', points: 5, feels_like: -4 },
                { kind: 'snow_stops', points: -3, at: '2026-01-13T13:00:00Z' },
              ],
            },
            record: {
              proves: 'snow_total',
              inches: 6.0,
              days: [
                { day: '2024-01-09', inches: 8.0, status: 0 },
                { day: '2025-01-06', inches: 10.0, status: 0 },
                { day: '2025-01-10', inches: 6.0, status: 0 },
                { day: '2025-02-05', inches: 6.0, status: 1 },
                { day: '2025-02-18', inches: 7.0, status: 0 },
              ],
            },
            events: [],
          },
        ],
      },
      {
        district: 3,
        time_zone: ZONE,
        neighbors: [],
        days: [
          nothing,
          {
            state: 'forecast',
            p_no_school: 0.22,
            p_delay: 0.31,
            reasons: [2, 0],
            previous: { p_no_school: 0.3, at: '2026-01-12T15:00:00Z' },
            announces_at: '2026-01-13T11:30:00Z',
            buses_at: '2026-01-13T13:00:00Z',
            hours: {
              kind: 'wind_chill',
              start: '2026-01-13T03:00:00Z',
              values: [-1.0, -2.0, -3.0, -3.0, -4.0, -5.0, -6.0, -6.0, -7.0, -8.0, -8.0],
              low: null,
              high: null,
              heavy: null,
            },
            why: {
              base: { kind: 'day_after', points: 25, live: false },
              reasons: [
                { kind: 'snow_stops', points: -8, at: '2026-01-12T12:00:00Z' },
                { kind: 'cold', points: 6, feels_like: -8 },
                { kind: 'sun', points: -5 },
                { kind: 'icy_roads', points: 4, inches: 8.0 },
              ],
            },
            record: {
              proves: 'base',
              inches: null,
              days: [
                { day: '2024-01-10', inches: null, status: null },
                { day: '2025-01-07', inches: null, status: 0 },
                { day: '2025-01-13', inches: null, status: null },
                { day: '2025-02-19', inches: null, status: null },
              ],
            },
            events: [{ kind: 'snow_stopped', at: '2026-01-12T12:00:00Z', inches: 8.0 }],
          },
        ],
      },
    ],
  });
}

/** SYNTHETIC: that Monday at 8:05 PM in Kansas City, the evening before, nothing issued yet. */
const OUTLOOK_NOW = new Date('2026-01-13T02:05:00Z');
const OUTLOOK_FORECAST_AT = '2026-01-12T22:46:00Z';

/**
 * SYNTHETIC: one night-before outlook line (S7-F) for Shawnee Mission (district 1) on Tuesday,
 * over the base, as the pipeline writes it with PREDICT_OUTLOOK on (it is shadow: the site
 * shows none yet). Three nights: 6 to 9 inches with nothing out (+45), a cold night (+12), and
 * an advisory out with the snow gone from the forecast (−9).
 */
const OUTLOOK_NIGHTS = {
  snow: {
    chance: 0.46,
    base: { kind: 'similar_days', points: 1 },
    reasons: [0],
    line: {
      kind: 'outlook',
      points: 45,
      now: 0,
      f: [0, 6, 9],
      like: [4, 4, 0],
      to: 5,
      share: 60,
      scope: 0,
    },
  },
  cold: {
    chance: 0.13,
    base: { kind: 'similar_days', points: 1 },
    reasons: [2],
    line: {
      kind: 'outlook',
      points: 12,
      now: 0,
      f: [2, -22, -15],
      like: [11, 11, 0],
      to: 3,
      share: 33,
      scope: 0,
    },
  },
  fading: {
    chance: 0.03,
    base: { kind: 'alert', points: 12, alert: 'winter_weather_advisory' },
    reasons: [0],
    line: { kind: 'outlook', points: -9, now: 6, like: [0, 0, 0], to: 0, share: 25, scope: 0 },
  },
} as const;

function outlookPredictions(night: keyof typeof OUTLOOK_NIGHTS): string {
  const { chance, base, reasons, line } = OUTLOOK_NIGHTS[night];
  return JSON.stringify({
    schema_version: 1,
    generated_at: OUTLOOK_NOW.toISOString().replace('.000Z', 'Z'),
    forecast_at: OUTLOOK_FORECAST_AT,
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    districts: [
      {
        district: 1,
        time_zone: ZONE,
        neighbors: [2, 0],
        days: [
          { state: 'no_threat' },
          {
            state: 'forecast',
            p_no_school: chance,
            p_delay: 0.02,
            reasons,
            why: { base, reasons: [line] },
          },
        ],
      },
    ],
  });
}

/** SYNTHETIC: the live file of that evening at 8:00 PM, Monday's two made-up statuses only. */
function outlookClosings(): string {
  return syntheticClosings().replace('"2026-01-12T12:42:00Z"', '"2026-01-13T02:00:00Z"');
}

/**
 * SYNTHETIC: Tuesday Jan 13, 2026, 8:05 AM in Kansas City, 9:05 AM for a viewer in New York: the
 * school day is under way on the school's clock (from 7:30 AM), and its chance is spent.
 */
const MORNING = new Date('2026-01-13T14:05:00Z');
/** SYNTHETIC: the live files of that morning at 8:00 AM. */
const MORNING_FILES = '2026-01-13T14:00:00Z';
/**
 * SYNTHETIC: that Tuesday at 7:29 AM in Kansas City, a minute before the day is under way, with
 * the live files of 7:25 AM: most districts have not called it yet.
 */
const BEFORE_UNDER_WAY = new Date('2026-01-13T13:29:00Z');
const BEFORE_UNDER_WAY_FILES = '2026-01-13T13:25:00Z';
const MORNING_VIEWER = 'America/New_York';

/**
 * SYNTHETIC: the chances made that morning at `generatedAt`, as the pipeline writes them (no bus
 * time): Tuesday's, 93%, and Wednesday's, 12% at Olathe and Shawnee Mission.
 */
function morningPredictions(generatedAt: string): string {
  const day = (chance: number) => ({
    state: 'forecast',
    p_no_school: chance,
    p_delay: 0.04,
    reasons: [],
    why: {
      base: {
        kind: 'similar_days',
        points: Math.round(chance * 100),
        borrowed: false,
        live: false,
      },
    },
  });
  return JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days: ['2026-01-13', '2026-01-14'],
    districts: [0, 1].map((district) => ({
      district,
      time_zone: ZONE,
      days: [day(0.93), day(0.12)],
    })),
  });
}

/**
 * SYNTHETIC: the chances made at `generatedAt` for `days`, in every district alike: a school day's
 * chance where one is given, else a day that is no school day in the file (no_threat), as the
 * pipeline writes a weekend.
 */
function weekPredictions(
  generatedAt: string,
  days: readonly (readonly [day: string, chance: number | null])[],
): string {
  const day = (chance: number | null) =>
    chance === null
      ? { state: 'no_threat' }
      : {
          state: 'forecast',
          p_no_school: chance,
          p_delay: 0.04,
          reasons: [],
          why: {
            base: {
              kind: 'similar_days',
              points: Math.round(chance * 100),
              borrowed: false,
              live: false,
            },
          },
        };
  return JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days: days.map(([on]) => on),
    districts: DISTRICTS.map((_, district) => ({
      district,
      time_zone: ZONE,
      days: days.map(([, chance]) => day(chance)),
    })),
  });
}

/**
 * SYNTHETIC: a Friday after 7:30 AM in Kansas City (Jan 16, 2026, 8:05 AM), when the file holds
 * Friday, under way, and Saturday, no school day; that Saturday at 10 AM; and the Thursday before
 * at 8:05 AM, when Friday's chance takes over. Each with the chances made five minutes before.
 */
const NEXT_CHANCE_MOMENTS = [
  {
    name: 'friday-0805',
    now: new Date('2026-01-16T14:05:00Z'),
    days: [
      ['2026-01-16', 0.06],
      ['2026-01-17', null],
    ],
    line: 'Monday’s chance of no school shows up here on Sunday.',
  },
  {
    name: 'saturday-1000',
    now: new Date('2026-01-17T16:00:00Z'),
    days: [
      ['2026-01-17', null],
      ['2026-01-18', null],
    ],
    line: 'Monday’s chance of no school shows up here on Sunday.',
  },
  {
    name: 'thursday-0805',
    now: new Date('2026-01-15T14:05:00Z'),
    days: [
      ['2026-01-15', 0.02],
      ['2026-01-16', 0.06],
    ],
    line: null,
  },
  {
    // Winter break: the reason, and the date the chances are back.
    name: 'break-1000',
    now: new Date('2026-12-28T16:00:00Z'),
    days: [
      ['2026-12-28', null],
      ['2026-12-29', null],
    ],
    line: 'Most schools are on winter break. Snow day chances are back Sunday, Jan 3.',
  },
] as const;

/**
 * SYNTHETIC: the chances made that morning at `generatedAt` on a winter advisory, served from
 * the storm class's level (a class base): Shawnee Mission's Tuesday at 7%, under the usual 10%
 * because it gets more advisories than most; Olathe's Wednesday at the usual 10%; Wrenwood
 * Hill's Tuesday at its county's level, 12%, a private school's with no standing.
 */
function classPredictions(generatedAt: string): string {
  const day = (chance: number, base: Record<string, unknown>) => ({
    state: 'forecast',
    p_no_school: chance,
    p_delay: 0.08,
    reasons: [],
    why: { base: { kind: 'class', points: Math.round(chance * 100), ...base } },
  });
  const advisory = { weather: 'advisory' };
  return JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days: ['2026-01-13', '2026-01-14'],
    districts: [
      { district: 0, time_zone: ZONE, days: [day(0.1, advisory), day(0.1, advisory)] },
      {
        district: 1,
        time_zone: ZONE,
        days: [day(0.07, { ...advisory, standing: 'more', usual: 10 }), day(0.1, advisory)],
      },
    ],
    schools: [{ school: 4, zone: 0, days: [0, 0] }],
    outlooks: [day(0.12, { ...advisory, of: 'private_schools' })],
    zones: [ZONE],
  });
}

/**
 * SYNTHETIC: the chances made at `generatedAt` for `days`, with a winter alert out that starts on
 * Tuesday, too late to count for it (why.alert_from): at Shawnee Mission a winter storm warning
 * from 2 PM, its chance at the least; at Olathe a winter advisory from 10:30 AM, its chance raised
 * by the forecast's snow; at Wrenwood Hill, a private school, a warning from 6 PM, when school is
 * out. The other day of the file names no alert: it says only that one is out.
 */
function latePredictions(generatedAt: string, days: readonly [string, string]): string {
  const day = (
    on: string,
    alert: Record<string, unknown>,
    base: Record<string, unknown> = {},
    snow = 0,
  ) => ({
    state: 'forecast',
    p_no_school: (1 + snow) / 100,
    p_delay: 0.02,
    reasons: snow === 0 ? [] : [0],
    why: {
      base: { kind: 'similar_days', points: 1, ...base },
      ...(snow === 0
        ? {}
        : {
            reasons: [
              {
                kind: 'snow_total',
                points: snow,
                low: 2,
                high: 3,
                overnight: false,
                against: 'none',
                at: generatedAt,
              },
            ],
          }),
      alert_out: true,
      ...(on === '2026-01-13' ? { alert_from: alert } : {}),
    },
  });
  const warning = { alert: 'winter_storm_warning', at: '2026-01-13T20:00:00Z' };
  const advisory = { alert: 'advisory', at: '2026-01-13T16:30:00Z' };
  const evening = { alert: 'winter_storm_warning', at: '2026-01-14T00:00:00Z' };
  const pool = { kind: 'pooled', scope: 'state', of: 'private_schools' };
  return JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days,
    districts: [
      { district: 0, time_zone: ZONE, days: days.map((on) => day(on, advisory, {}, 6)) },
      { district: 1, time_zone: ZONE, days: days.map((on) => day(on, warning)) },
    ],
    schools: [{ school: 4, zone: 0, days: [0, 1] }],
    outlooks: days.map((on) => day(on, evening, pool)),
    zones: [ZONE],
  });
}

/**
 * SYNTHETIC: Monday 9:05 PM and Tuesday 7:29 AM in Kansas City, each with the chances made at
 * 9 PM and 7:25 AM: the alert's day named, then not. In the morning the reader is in New York.
 */
const LATE_MOMENTS = [
  {
    name: 'evening',
    now: EVENING,
    made: '2026-01-13T03:00:00Z',
    days: ['2026-01-12', '2026-01-13'],
    viewer: ZONE,
    starts: {
      two: '2\u00a0PM on Tuesday',
      half: '10:30\u00a0AM on Tuesday',
      six: '6\u00a0PM on Tuesday',
    },
  },
  {
    name: 'morning',
    now: BEFORE_UNDER_WAY,
    made: BEFORE_UNDER_WAY_FILES,
    days: ['2026-01-13', '2026-01-14'],
    viewer: MORNING_VIEWER,
    starts: {
      two: '2\u00a0PM\u00a0CT',
      half: '10:30\u00a0AM\u00a0CT',
      six: '6\u00a0PM\u00a0CT',
    },
  },
] as const;

/**
 * SYNTHETIC: Monday 9 PM's chances with a watch out for Tuesday, which has no alert that counts
 * (why.watch): at Shawnee Mission a winter storm watch, its chance at the least; at Olathe the
 * same, its chance raised by the forecast's snow; at Wrenwood Hill, a private school, a cold
 * watch. Monday has none.
 */
function watchPredictions(generatedAt: string, days: readonly [string, string]): string {
  const found = JSON.parse(latePredictions(generatedAt, days)) as {
    districts: { days: { why: Record<string, unknown> }[] }[];
    outlooks: { why: Record<string, unknown> }[];
  };
  const named = (day: { why: Record<string, unknown> } | undefined, alert: string | null): void => {
    if (day === undefined) return;
    const { base, reasons } = day.why;
    const at = '2026-01-13T00:00:00Z';
    // A part that is not there is left out of the file, as the pipeline leaves it.
    day.why = { base, reasons, ...(alert === null ? {} : { watch: { alert, at } }) };
  };
  for (const [days, alert] of [
    ...found.districts.map((entry) => [entry.days, 'winter_storm_watch'] as const),
    [found.outlooks, 'extreme_cold_watch'] as const,
  ]) {
    days.forEach((day, at) => {
      named(day, at === 1 ? alert : null);
    });
  }
  return JSON.stringify(found);
}

/** SYNTHETIC: the standing file's stamp the step-by-step chances name (WHY-TRANSPARENT). */
const STEPS_STAMP = '0123456789ab';

/**
 * SYNTHETIC: classPredictions with the forecast step read on Tuesday (no snow to speak of) and
 * without a forecast read yet on Wednesday (fc 0), naming the standing file STEPS_STAMP.
 */
function stepsPredictions(generatedAt: string): string {
  const found = JSON.parse(classPredictions(generatedAt)) as {
    districts: { days: { why: Record<string, unknown> }[] }[];
  };
  for (const entry of found.districts) {
    const [tuesday, wednesday] = entry.days;
    if (tuesday !== undefined) tuesday.why = { ...tuesday.why, snow: 0 };
    if (wednesday !== undefined) wednesday.why = { ...wednesday.why, fc: 0 };
  }
  return JSON.stringify({ ...found, standing: STEPS_STAMP });
}

/**
 * SYNTHETIC: the standing file STEPS_STAMP names: Shawnee Mission (district 1) gets 5.7
 * advisory days a winter against a middle of 4, so its advisory day starts 3 points under the
 * usual 10%; its record holds 2 advisory days, one with no school.
 */
function stepsStanding(): string {
  const count = STAMP.districts;
  const each = <T>(value: T): T[] => Array.from({ length: count }, () => value);
  const level = { prior: 10, fit: 10, now: 10, storms: 0, q: 0.08, alpha: -2.95, tau: 1.5 };
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-13T13:25:00Z',
    directory: STAMP,
    stamp: STEPS_STAMP,
    ref: { advisory: 4, warning: 1.4, cold: 0.3 },
    nodes: 20,
    winters: [2015, 2024],
    climate_winters: [2018, 2025],
    record_winters: [2015, 2025],
    climate_window: 'whole',
    levels: { advisory: level, warning: { ...level, prior: 45, fit: 45, now: 45 }, cold: level },
    region_delta: { advisory: [], warning: [], cold: [] },
    winter: Array.from({ length: count }, (_, i) => (i === 1 ? [5.7, 1, 0] : [4, 1.4, 0.3])),
    flags: each(0),
    usual: { advisory: each(120), warning: each(300) },
    alone: { advisory: each(null), warning: each(null) },
    own: { advisory: each(12), warning: each(5) },
    region: { advisory: [], warning: [], cold: [] },
    held: { advisory: [], warning: [], cold: [] },
    record: { advisory: [[1, 1, 0, 2]], warning: [], cold: [] },
    record_sum: { advisory: [495, 93, 667], warning: [1027, 10, 1071], cold: [24, 6, 32] },
    private: {
      rows: [[[4, 1.4, 0.3], 0, 0]],
      of: [0],
      record: { advisory: [], warning: [], cold: [] },
      record_sum: { advisory: [226, 0, 248], warning: [231, 0, 237], cold: [4, 0, 4] },
      held: { advisory: [], warning: [], cold: [] },
    },
  });
}

/** SYNTHETIC: a snow forecast's hours, so the panel draws its chart above the why. */
const STEPS_HOURS = {
  kind: 'snow_total',
  start: '2026-01-13T03:00:00Z',
  values: [0.0, 0.0, 0.2, 0.6, 1.1, 1.8, 2.3, 2.8, 3.3, 3.7, 3.9],
  low: 3.0,
  high: 5.0,
  heavy: { first: 6, last: 8 },
} as const;

/**
 * SYNTHETIC: the step-by-step days shaped like the Sierra's (WHY-TRANSPARENT 5, the 390 px
 * fixtures), on the test world's schools: a warning day with a snow row and a cold row held
 * by the bend over the upper bound (Creekside's shape, Shawnee Mission's Tuesday); an
 * advisory day with a region row and both lines (Tahoe-Truckee's shape, Olathe's Wednesday,
 * whose panel heads with today's delay first, as a closed-today panel heads with its status);
 * and the private school's (Wrenwood Hill's Tuesday). Every number is made up and adds up.
 */
/**
 * The panel from its top to the bottom of the How link, folds closed, in CSS px, whatever the
 * sheet's scroll: both ends move together. The early signals and a drawn chart sit above the
 * why (the owner, Nov 19) and are not counted: the bar holds the chance and its why.
 */
async function whyHeight(panel: Locator): Promise<number> {
  const found = await panel.evaluate((node) => {
    const how = node.querySelector('.chance .how');
    if (how === null) return null;
    const why = node.querySelector('.chance .why');
    const chart = node.querySelector('.chance figure');
    const moments = node.querySelector('.chance .moments');
    const blockOf = (inner: Element | null): number =>
      inner === null ? 0 : (inner.closest('.block') ?? inner).getBoundingClientRect().height;
    return {
      height:
        how.getBoundingClientRect().bottom -
        node.getBoundingClientRect().top -
        blockOf(chart) -
        blockOf(moments),
      nightAbove:
        why !== null &&
        [chart, moments].every(
          (part) =>
            part === null ||
            part.getBoundingClientRect().bottom <= why.getBoundingClientRect().top + 0.5,
        ),
    };
  });
  if (found === null) throw new Error('no How link in the panel');
  expect(found.nightAbove).toBe(true);
  return found.height;
}

/** What the panel's height is made of, for the report a shot writes. */
async function whyParts(panel: Locator): Promise<string> {
  return panel.evaluate((node) => {
    const top = node.getBoundingClientRect().top;
    const at = (selector: string): string => {
      const found = node.querySelector(selector);
      if (found === null) return `${selector} -`;
      const box = found.getBoundingClientRect();
      return `${selector} ${String(Math.round(box.top - top))}+${String(Math.round(box.height))}`;
    };
    return [
      'h2',
      '.chance',
      '.status',
      '.hero',
      '.reason',
      '.delay',
      '.why-title',
      '.why .sum',
      '.total',
      '.quiet',
      '.habit',
      '.how',
    ]
      .map(at)
      .join(' | ');
  });
}

type StepsShape = 'warning' | 'advisory' | 'private';
function sierraPredictions(generatedAt: string, shape: StepsShape): string {
  const found = JSON.parse(classPredictions(generatedAt)) as {
    districts: { days: Record<string, unknown>[] }[];
    outlooks: Record<string, unknown>[];
  };
  const lined = (
    base: Record<string, unknown>,
    snow: number,
    cold: number,
    read: Record<string, unknown>,
    ice = 0,
  ) => {
    const points = (base.points as number) + snow + cold + ice;
    return {
      state: 'forecast',
      p_no_school: points / 100,
      p_delay: Math.round((1 - points / 100) * 11) / 100,
      reasons: [],
      hours: STEPS_HOURS,
      why: {
        base,
        reasons: [
          { kind: 'snow_total', points: snow, low: 3.0, high: 5.0, overnight: true },
          { kind: 'wind_chill', points: cold, feels_like: 13 },
          ...(ice === 0 ? [] : [{ kind: 'ice', points: ice, inches: 0.1, at: null }]),
        ],
        ...read,
      },
    };
  };
  const [olathe, shawnee] = found.districts;
  if (shape === 'warning' && shawnee !== undefined) {
    // An ice line as well, so the snow row joins a part and has the one fold.
    shawnee.days[0] = lined(
      { kind: 'class', points: 47, alert: 'winter_storm_warning' },
      8,
      2,
      { snow: 3.9, feels: 13, ice: 0.1, held: 'high' },
      1,
    );
  }
  if (shape === 'advisory' && olathe !== undefined) {
    olathe.days[1] = lined({ kind: 'class', points: 12, weather: 'advisory' }, 6, 1, {
      snow: 2.4,
      feels: 13,
    });
  }
  return JSON.stringify({ ...found, standing: STEPS_STAMP });
}

/** SYNTHETIC: the standing file the Sierra-shaped days name: stepsStanding with Olathe's
 * advisory region row (3 points over) and both districts' records and usual snow. */
function sierraStanding(): string {
  const found = JSON.parse(stepsStanding()) as Record<string, unknown>;
  return JSON.stringify({
    ...found,
    region_delta: {
      advisory: [{ region: 'ohio_valley', delta: 0.21, clipped: false }],
      warning: [],
      cold: [],
    },
    // Olathe gets more advisories than the middle (so it starts lower), Shawnee Mission fewer
    // warnings (higher), the private school's county fewer advisories (higher).
    winter: Array.from({ length: STAMP.districts }, (_, i) =>
      i === 0 ? [5, 1.4, 0.3] : i === 1 ? [5.7, 1, 0] : [4, 1.4, 0.3],
    ),
    private: { ...(found.private as Record<string, unknown>), rows: [[[3, 1.4, 0.3], 0, 0]] },
    region: { advisory: [[0, 3, 0]], warning: [], cold: [] },
    usual: {
      advisory: Array.from({ length: STAMP.districts }, () => 91),
      warning: Array.from({ length: STAMP.districts }, () => 177),
    },
    record: {
      advisory: [
        [0, 4, 2, 11],
        [1, 1, 0, 2],
      ],
      warning: [[1, 6, 1, 9]],
      cold: [],
    },
  });
}

/** SYNTHETIC: the live file that morning at `generatedAt`: Olathe North on a two-hour delay today. */
function morningClosings(generatedAt: string): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days: [
      {
        day: '2026-01-13',
        gaps: [0],
        statuses: [1],
        announced: [75],
        reasons: [0],
        shifts: [120],
        clocks: [null],
      },
    ],
  });
}

/** SYNTHETIC: the live check of that same file reached every school, so with no row each is open. */
function morningCovered(generatedAt: string): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    ranges: [[0, STAMP.schools - 1]],
  });
}

/** SYNTHETIC: a live check of no school, made with no closings file this spec ships. */
function inertCovered(): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-01T00:00:00Z',
    directory: STAMP,
    ranges: [],
  });
}

/** SYNTHETIC: that Monday at 1:05 AM in Kansas City, a day and a half before Tuesday's buses. */
const SHAPE_NOW = new Date('2026-01-12T07:05:00Z');
const SHAPE_BUSES = '2026-01-13T13:00:00Z';

/** SYNTHETIC: a night for the chart to draw, and how many bars it takes. */
interface NightShape {
  readonly name: string;
  readonly kind: 'snow_total' | 'wind_chill';
  readonly start: string;
  readonly values: readonly number[];
  readonly range: readonly [number, number] | null;
  readonly heavy: { readonly first: number; readonly last: number } | null;
  readonly announces: string;
  readonly bars: number;
}

/**
 * Snow on the ground since the storm began, hour by hour, in tenths, up to `total`: three times
 * as fast in the heaviest hours (value i is the snow at the end of the hour before it).
 */
function snowNight(
  length: number,
  heavy: { first: number; last: number } | null,
  total: number,
): number[] {
  const weights = Array.from({ length }, (_, i): number =>
    i === 0 ? 0 : heavy !== null && i >= heavy.first && i <= heavy.last ? 3 : 1,
  );
  const sum = weights.reduce((a, b) => a + b, 0);
  let running = 0;
  return weights.map((weight) => {
    running += weight;
    return Math.round((running / sum) * total * 10) / 10;
  });
}

/** The nights the chart's words must fit around: long and short, the heaviest early, late and at the end. */
const NIGHT_SHAPES: readonly NightShape[] = [
  {
    name: 'thirty hours, two to a bar, the heaviest early, the announcement after it',
    kind: 'snow_total',
    start: '2026-01-12T07:00:00Z',
    values: snowNight(31, { first: 3, last: 8 }, 12.3),
    range: [10.5, 14.5],
    heavy: { first: 3, last: 8 },
    announces: '2026-01-13T11:30:00Z',
    bars: 16,
  },
  {
    name: 'the heaviest at the bus hour, the announcement inside it',
    kind: 'snow_total',
    start: '2026-01-13T01:00:00Z',
    values: snowNight(13, { first: 10, last: 12 }, 12.3),
    range: [10.5, 14.5],
    heavy: { first: 10, last: 12 },
    announces: '2026-01-13T11:30:00Z',
    bars: 13,
  },
  {
    name: 'eighteen bars, the announcement the evening before, ahead of the heaviest',
    kind: 'snow_total',
    start: '2026-01-12T20:00:00Z',
    values: snowNight(18, { first: 12, last: 15 }, 8.8),
    range: [7.5, 10.5],
    heavy: { first: 12, last: 15 },
    announces: '2026-01-13T02:00:00Z',
    bars: 18,
  },
  {
    name: 'twenty hours, two to a bar, the heaviest at the start, no range',
    kind: 'snow_total',
    start: '2026-01-12T18:00:00Z',
    values: snowNight(20, { first: 1, last: 4 }, 0.8),
    range: null,
    heavy: { first: 1, last: 4 },
    announces: '2026-01-13T11:30:00Z',
    bars: 10,
  },
  {
    name: 'thirty hours of cold',
    kind: 'wind_chill',
    start: '2026-01-12T07:00:00Z',
    values: Array.from({ length: 31 }, (_, i) => -2 - Math.round(i * 0.8)),
    range: null,
    heavy: null,
    announces: '2026-01-13T11:30:00Z',
    bars: 16,
  },
];

/**
 * SYNTHETIC: Shawnee Mission's (district 1) chance for Tuesday, 64%, with the night `shape`
 * draws; Monday has no threat.
 */
function shapedPredictions(shape: NightShape): string {
  const snow = shape.kind === 'snow_total';
  const last = shape.values.at(-1) ?? 0;
  return JSON.stringify({
    schema_version: 1,
    generated_at: '2026-01-12T07:00:00Z',
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    districts: [
      {
        district: 1,
        time_zone: ZONE,
        neighbors: [2, 0],
        days: [
          { state: 'no_threat' },
          {
            state: 'forecast',
            p_no_school: 0.64,
            p_delay: 0.18,
            reasons: [0],
            previous: null,
            announces_at: shape.announces,
            buses_at: SHAPE_BUSES,
            hours: {
              kind: shape.kind,
              start: shape.start,
              values: shape.values,
              low: shape.range?.[0] ?? null,
              high: shape.range?.[1] ?? null,
              heavy: shape.heavy,
            },
            why: {
              base: {
                kind: 'alert',
                points: 50,
                alert: 'winter_storm_warning',
                borrowed: false,
                live: false,
              },
              reasons: [
                snow
                  ? {
                      kind: 'snow_total',
                      points: 14,
                      low: shape.range?.[0] ?? last,
                      high: shape.range?.[1] ?? last,
                      overnight: true,
                    }
                  : { kind: 'wind_chill', points: 14, feels_like: last },
              ],
            },
            record: null,
            events: [],
          },
        ],
      },
    ],
  });
}

/**
 * SYNTHETIC: Shawnee Mission's Tuesday as the pipeline writes it with the night chart on
 * (option (iv), pipeline/snowlight/schemas/predictions.py NightSnow): 64% (a base of 48 and the
 * forecaster's snow line), and new snow hour by hour from the 7 PM hourly forecast at 9 PM
 * (`late`: at 3 AM, from the 2 AM one, three hours left). `calm`: no night at all. Every amount is
 * made up, and none is the approved picture's (critic r1 B2) or any real night's of REAL_NIGHTS
 * (critic r2 S1): 7 to 8 inches, heaviest 12 to 4 AM; 3 to 4 inches at 3 AM. Its screenshots are
 * named "made-up-...". `raised`: the evening's, on a day with no alert that the snow raised.
 */
function nightPredictions(kind: 'evening' | 'raised' | 'late' | 'calm'): string {
  const generated = kind === 'late' ? '2026-01-13T09:00:00Z' : '2026-01-13T03:00:00Z';
  const night =
    kind === 'evening' || kind === 'raised'
      ? { least: [0.3, 0.8, 1.6, 2.7, 3.9, 5.0, 6.0, 6.8, 7.3], low: 7.0, high: 8.0, heavy: [2, 6] }
      : { least: [1.0, 2.0, 3.1], low: 3.0, high: 4.0 };
  return JSON.stringify({
    schema_version: 1,
    generated_at: generated,
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    ...(kind === 'calm'
      ? {}
      : { night_at: kind === 'late' ? '2026-01-13T08:00:00Z' : '2026-01-13T01:00:00Z' }),
    districts: [
      {
        district: 1,
        time_zone: ZONE,
        neighbors: [2, 0],
        days: [
          { state: 'no_threat' },
          {
            state: 'forecast',
            p_no_school: 0.64,
            p_delay: 0.18,
            reasons: [0],
            ...(kind === 'calm' ? {} : { night }),
            why: {
              base: {
                points: 48,
                borrowed: false,
                live: false,
                ...(kind === 'raised'
                  ? { kind: 'similar_days' }
                  : { kind: 'alert', alert: 'winter_storm_warning' }),
              },
              reasons: [
                {
                  kind: 'snow_total',
                  points: 16,
                  low: 6.0,
                  high: 8.0,
                  overnight: false,
                  at: '2026-01-13T01:19:00Z',
                  ...(kind === 'raised' ? { against: 'none' } : {}),
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

/**
 * The live closings file a few minutes before `now`, with no status in it: the header's
 * "Updated" time then belongs to the scene's own clock (critic r1 S5), never a morning's.
 */
function quietClosings(now: Date): string {
  return JSON.stringify({
    schema_version: 1,
    generated_at: new Date(now.getTime() - 5 * 60_000).toISOString().replace('.000Z', 'Z'),
    directory: STAMP,
    days: [],
  });
}

/**
 * REAL NIGHTS, each on a school of its own district (critic r2 S1): the test site's directory row
 * of Shawnee Mission East is served, for that scene only, as a public school of the night's own
 * district as the NCES directory lists it (its name, district, address, county and grades), in
 * the district's own time zone and with its own date. The bars, range and span are NOAA's
 * National Blend of Models as the GC1 replays of the night chart give them (`snowlight predict
 * night-replay`, gc1 r2, the moment and cycle named). The chance and its sum beside them are
 * made up: the screenshots are named "real-<district>-..." and captioned so.
 */
interface RealNight {
  /** For the screenshot's name: whose night, and when. */
  readonly name: string;
  /** A public school of the night's own district, as its directory row lists it. */
  readonly school: RealSchool;
  readonly zone: string;
  /** The viewer's clock, where it is not the district's (the chart then names the zone). */
  readonly viewer?: string;
  /** The district's usual announcement (`announces_at`), where the scene has one. */
  readonly announces?: string;
  readonly now: string;
  readonly nightAt: string;
  readonly night: {
    readonly least: readonly number[];
    readonly low: number;
    readonly high: number;
    readonly heavy?: readonly [number, number];
  };
  /** Its night day, and the local day before it (the file's two days, today first). */
  readonly days: readonly [string, string];
  /** Which of the two the night is on. */
  readonly on: 0 | 1;
  /** The answer and the first time at the foot, as the panel must say them. */
  readonly words: string;
  readonly first: string;
}

/** A directory row's place: name, district (LEAID and name), street, city, state, zip, county, grades. */
interface RealSchool {
  readonly name: string;
  readonly leaid: string;
  readonly district: string;
  readonly street: string;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly county: string;
  readonly grades: readonly [string, string];
  readonly enrollment: number;
  readonly phone: string;
}

/** Public schools of the replays' districts (NCES 2024-25, as the pipeline's directory has them). */
const REAL_SCHOOLS = {
  boston: {
    name: 'Blackstone Elementary School',
    leaid: '2502790',
    district: 'Boston',
    street: '380 Shawmut Avenue',
    city: 'Boston',
    state: 'MA',
    zip: '02118',
    county: 'Suffolk County',
    grades: ['PK', '06'],
    enrollment: 582,
    phone: '6176358471',
  },
  desMoines: {
    name: 'Downtown School',
    leaid: '1908970',
    district: 'Des Moines Independent Comm School District',
    street: '1800 Grand Avenue',
    city: 'Des Moines',
    state: 'IA',
    zip: '50309',
    county: 'Polk County',
    grades: ['KG', '05'],
    enrollment: 197,
    phone: '5152845848',
  },
  shawneeMission: {
    name: 'Shawnee Mission East High',
    leaid: '2011640',
    district: 'Shawnee Mission Pub Sch',
    street: '7500 Mission Rd',
    city: 'Prairie Village',
    state: 'KS',
    zip: '66208',
    county: 'Johnson County',
    grades: ['09', '12'],
    enrollment: 1737,
    phone: '9139936600',
  },
  eastMarshall: {
    name: 'East Marshall Senior High School',
    leaid: '1900040',
    district: 'East Marshall Comm School District',
    street: '201 N Franklin',
    city: 'Le Grand',
    state: 'IA',
    zip: '50142',
    county: 'Marshall County',
    grades: ['09', '12'],
    enrollment: 217,
    phone: '6414792785',
  },
  beachPark: {
    name: 'Kenneth Murphy School',
    leaid: '1700010',
    district: 'Beach Park CCSD 3',
    street: '11315 W Wadsworth Rd',
    city: 'Beach Park',
    state: 'IL',
    zip: '60099',
    county: 'Lake County',
    grades: ['KG', '05'],
    enrollment: 394,
    phone: '8475995060',
  },
  albia: {
    name: 'Albia High School',
    leaid: '1903270',
    district: 'Albia Comm School District',
    street: '503 B Ave East',
    city: 'Albia',
    state: 'IA',
    zip: '52531',
    county: 'Monroe County',
    grades: ['09', '12'],
    enrollment: 348,
    phone: '6419322161',
  },
} as const satisfies Record<string, RealSchool>;

const BOSTON_9PM = {
  // 2026-01-26T0207: district 6812, cycle 2026-01-26T00:00:00Z
  school: REAL_SCHOOLS.boston,
  zone: 'America/New_York',
  now: '2026-01-26T02:07:00Z',
  nightAt: '2026-01-26T00:00:00Z',
  night: {
    least: [0.9, 1.9, 2.9, 3.3, 3.5, 3.7, 3.9, 4.2, 4.5],
    low: 4.0,
    high: 6.0,
    heavy: [0, 3],
  },
  days: ['2026-01-25', '2026-01-26'],
  on: 1,
  words: '4 to 6\u00a0in by 7\u00a0AM',
  first: '10\u00a0PM',
} as const;

const DES_MOINES_9PM = {
  // 2024-01-09T0307: district 5584, cycle 2024-01-09T02:00:00Z
  school: REAL_SCHOOLS.desMoines,
  zone: 'America/Chicago',
  now: '2024-01-09T03:07:00Z',
  nightAt: '2024-01-09T02:00:00Z',
  night: { least: [0.3, 0.7, 1.0, 1.4, 1.8, 2.3, 2.8, 3.3, 3.7], low: 3.0, high: 5.0 },
  days: ['2024-01-08', '2024-01-09'],
  on: 1,
  words: '3 to 5\u00a0in by 7\u00a0AM',
  first: '10\u00a0PM',
} as const;

const SHAWNEE_MISSION_5PM = {
  // 2025-01-05T2307 (chart-shadow GC5 replay, night-check 0 failures): district 6068, cycle
  // 2025-01-05T22:00:00Z, 5:07 PM CT. The replays of 6:07 PM and 9:07 PM carry no night for it.
  name: 'shawnee-mission-5pm-2025-01-05',
  school: REAL_SCHOOLS.shawneeMission,
  zone: 'America/Chicago',
  now: '2025-01-05T23:07:00Z',
  nightAt: '2025-01-05T22:00:00Z',
  night: {
    least: [0.3, 0.5, 0.7, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8],
    low: 0.8,
    high: 1.9,
    heavy: [0, 3],
  },
  days: ['2025-01-05', '2025-01-06'],
  on: 1,
  words: '0.8 to 1.9\u00a0in by 7\u00a0AM',
  first: '6\u00a0PM',
} as const;

/**
 * A calm district on a storm night (GC5): Beach Park CCSD 3 at 8:07 PM CT on Sunday 2026-01-25
 * (02:07Z on the 26th), when the GC1 replay (2026-01-26T0207, gate open for the East's storm)
 * gives it no night. Scenes are named by the local evening, never the UTC date.
 */
const CALM_BEACH_PARK = {
  name: 'calm-beach-park-8pm-2026-01-25-night',
  school: REAL_SCHOOLS.beachPark,
  zone: 'America/Chicago',
  now: '2026-01-26T02:07:00Z',
  days: ['2026-01-25', '2026-01-26'],
  on: 1,
} as const;

const REAL_NIGHTS: readonly RealNight[] = [
  { ...BOSTON_9PM, name: 'boston-9pm' },
  { ...DES_MOINES_9PM, name: 'des-moines-9pm' },
  SHAWNEE_MISSION_5PM,
  {
    // 2024-01-09T0307: district 6068, cycle 2024-01-09T02:00:00Z
    name: 'shawnee-mission-9pm',
    school: REAL_SCHOOLS.shawneeMission,
    zone: 'America/Chicago',
    now: '2024-01-09T03:07:00Z',
    nightAt: '2024-01-09T02:00:00Z',
    night: { least: [0.1, 0.5, 1.1, 1.8, 2.5, 3.1, 3.5, 3.9, 4.3], low: 4.0, high: 5.0 },
    days: ['2024-01-08', '2024-01-09'],
    on: 1,
    words: '4 to 5\u00a0in by 7\u00a0AM',
    first: '10\u00a0PM',
  },
  {
    // 2024-01-08T2307: district 5498, cycle 2024-01-08T22:00:00Z
    name: 'east-marshall-13-bars-5pm',
    school: REAL_SCHOOLS.eastMarshall,
    zone: 'America/Chicago',
    now: '2024-01-08T23:07:00Z',
    nightAt: '2024-01-08T22:00:00Z',
    night: {
      least: [0.1, 0.5, 0.9, 1.3, 1.7, 2.1, 2.4, 2.7, 3.1, 3.5, 4.0, 4.8, 5.4],
      low: 5.0,
      high: 7.0,
      heavy: [10, 13],
    },
    days: ['2024-01-08', '2024-01-09'],
    on: 1,
    words: '5 to 7\u00a0in by 7\u00a0AM',
    first: '6\u00a0PM',
  },
  {
    // 2024-01-09T0307: district 4139, cycle 2024-01-09T02:00:00Z
    name: 'beach-park-tenths-9pm',
    school: REAL_SCHOOLS.beachPark,
    zone: 'America/Chicago',
    now: '2024-01-09T03:07:00Z',
    nightAt: '2024-01-09T02:00:00Z',
    night: { least: [0.0, 0.1, 0.3, 0.4, 0.6, 0.8, 0.9, 1.0, 1.0], low: 1.0, high: 1.5 },
    days: ['2024-01-08', '2024-01-09'],
    on: 1,
    words: '1 to 1.5\u00a0in by 7\u00a0AM',
    first: '10\u00a0PM',
  },
  {
    // 2024-01-09T0907: district 5505, cycle 2024-01-09T08:00:00Z
    name: 'albia-3am',
    school: REAL_SCHOOLS.albia,
    zone: 'America/Chicago',
    now: '2024-01-09T09:07:00Z',
    nightAt: '2024-01-09T08:00:00Z',
    night: { least: [0.7, 1.4, 2.0], low: 2.0, high: 3.0 },
    days: ['2024-01-09', '2024-01-10'],
    on: 0,
    words: '2 to 3\u00a0in by 7\u00a0AM',
    first: '4\u00a0AM',
  },
  // Critic r2 S2: the usual announcement's dashed line and words on a real night (a 5:30 AM
  // announcement made up for the scene), and a viewer an hour ahead of the district's clock.
  { ...BOSTON_9PM, name: 'boston-9pm-announces-530', announces: '2026-01-26T10:30:00Z' },
  {
    ...DES_MOINES_9PM,
    name: 'des-moines-9pm-seen-from-new-york',
    viewer: 'America/New_York',
    words: '3 to 5\u00a0in by 7\u00a0AM CT',
    first: '10\u00a0PM CT',
  },
];

/** The test site's directory rows with Shawnee Mission East's served as `school` instead. */
function realDetails(school: RealSchool): string {
  const { shard } = directoryDetails();
  const value = JSON.parse(shard) as { rows: unknown[][] };
  const rows = value.rows.map((row) =>
    row[0] === SHAWNEE_MISSION_EAST
      ? [
          SHAWNEE_MISSION_EAST,
          school.name,
          0,
          1,
          school.leaid,
          school.district,
          school.street,
          school.city,
          school.state,
          school.zip,
          school.county,
          school.grades[0],
          school.grades[1],
          school.enrollment,
          school.phone,
          [],
        ]
      : row,
  );
  return JSON.stringify({ ...value, rows });
}

/** What a scene's file needs: its moment, days and zone, and its night when it has one. */
type SceneFile = Pick<RealNight, 'now' | 'days' | 'zone' | 'on' | 'announces'> &
  Partial<Pick<RealNight, 'night' | 'nightAt'>>;

function realPredictions(scene: SceneFile): string {
  const day = (on: boolean) =>
    on
      ? {
          state: 'forecast',
          p_no_school: 0.64,
          p_delay: 0.18,
          reasons: [0],
          ...(scene.night === undefined ? {} : { night: scene.night }),
          ...(scene.announces === undefined ? {} : { announces_at: scene.announces }),
          why: {
            base: {
              kind: 'alert',
              points: 64,
              alert: 'winter_storm_warning',
              borrowed: false,
              live: false,
            },
            reasons: [],
          },
        }
      : { state: 'no_threat' };
  return JSON.stringify({
    schema_version: 1,
    generated_at: scene.now,
    directory: STAMP,
    days: scene.days,
    ...(scene.nightAt === undefined ? {} : { night_at: scene.nightAt }),
    districts: [
      {
        district: 1,
        time_zone: scene.zone,
        // No district next door: the test site's are Kansas's, never the real district's.
        neighbors: [],
        days: [day(scene.on === 0), day(scene.on === 1)],
      },
    ],
  });
}

/** Opens a school, or closes it, as the back button would: the address, then popstate. */
async function showSchool(page: Page, id: string | null): Promise<void> {
  await page.evaluate((school) => {
    const url = new URL(location.href);
    // Open on its own page's address, the view is with the entry (src/state/url-store.ts).
    const kept = history.state as { snowlightAt?: string } | null;
    if (kept?.snowlightAt !== undefined) url.searchParams.set('at', kept.snowlightAt);
    if (/^\/(?:schools|districts)\//u.test(url.pathname)) url.pathname = '/';
    if (school === null) url.searchParams.delete('school');
    else url.searchParams.set('school', school);
    history.pushState(null, '', url);
    dispatchEvent(new PopStateEvent('popstate'));
  }, id);
}

/**
 * The chance chart as laid out: every bar 3 px wide or more; the times at its foot inside the
 * plot, none meeting another; the dashed lines' words over the plot inside it, none meeting
 * another, a bar, the range or a time; the key's rows inside the panel, none cut off, none
 * meeting another or a time; and nothing in the panel scrolling sideways.
 */
/**
 * The night chart's key reads as one unit with its words (the owner's change, Nov 1): the lit
 * bar drawn small from the chart's left edge like the hours, 6 to 8 px before its words, its
 * height the words' cap height from their baseline up, and the words wrapping under themselves.
 */
async function expectKeyWithWords(chart: Locator, label: string): Promise<void> {
  const rows = await chart.locator('.key li').evaluateAll((items) =>
    items.map((item) => {
      const [sample, words] = [...item.children] as [HTMLElement, HTMLElement];
      // An empty inline box sits on the baseline: its foot is the words' first baseline.
      const probe = document.createElement('span');
      probe.style.cssText = 'display:inline-block;width:0;height:0';
      words.prepend(probe);
      const baseline = probe.getBoundingClientRect().bottom;
      probe.remove();
      const style = getComputedStyle(words);
      const context = document.createElement('canvas').getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const cap = context.measureText('H').actualBoundingBoxAscent;
      const bar = sample.getBoundingClientRect();
      const text = words.getBoundingClientRect();
      const plot = item.closest('.chart')?.querySelector('.drawing')?.getBoundingClientRect();
      return {
        gap: text.left - bar.right,
        height: bar.height,
        cap,
        foot: bar.bottom - baseline,
        left: bar.left - (plot?.left ?? Number.NaN),
        right: item.getBoundingClientRect().right - (plot?.right ?? Number.NaN),
        textLeft: text.left,
        lines: (() => {
          const range = document.createRange();
          range.selectNodeContents(words);
          return [...range.getClientRects()].map((rect) => rect.left);
        })(),
      };
    }),
  );
  for (const row of rows) {
    expect(row.gap, label).toBeGreaterThanOrEqual(6);
    expect(row.gap, label).toBeLessThanOrEqual(8);
    expect(Math.abs(row.height - row.cap), label).toBeLessThanOrEqual(1.5);
    expect(Math.abs(row.foot), label).toBeLessThanOrEqual(1);
    expect(Math.abs(row.left), label).toBeLessThanOrEqual(0.5);
    expect(row.right, label).toBeLessThanOrEqual(0.5);
    for (const left of row.lines)
      expect(Math.abs(left - row.textLeft), label).toBeLessThanOrEqual(0.5);
  }
}

async function expectChartFits(page: Page, label: string): Promise<void> {
  const layout = await page.locator('aside.detail').evaluate((panel) => {
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const chart = panel.querySelector('.chance .chart');
    const plot = chart?.querySelector('.plot') ?? null;
    const body = panel.querySelector('.body') ?? panel;
    return {
      panel: box(panel),
      plot: plot === null ? null : box(plot),
      bars: [...(chart?.querySelectorAll('.col') ?? [])].map(box),
      ranges: [...(chart?.querySelectorAll('.range') ?? [])].map(box),
      times: [...(chart?.querySelectorAll('.time') ?? [])].map(box),
      words: [...(chart?.querySelectorAll('.words') ?? [])].map(box),
      // Each dashed line, and the words that are not its own.
      lines: [...(chart?.querySelectorAll('.line') ?? [])].map((line) => ({
        ...box(line),
        others: [...(chart?.querySelectorAll('.words') ?? [])]
          .filter((words) => !line.classList.contains(words.classList[1] ?? ''))
          .map(box),
      })),
      rows: [...(chart?.querySelectorAll('.key .row') ?? [])].map((row) => ({
        ...box(row),
        cut: row.scrollWidth > row.clientWidth,
      })),
      scrolls: body.scrollWidth > body.clientWidth,
    };
  });
  const { panel, plot, bars, ranges, times, words, rows, lines } = layout;
  // A dashed line runs clear of the other line's words.
  lines.forEach((line, i) => {
    for (const other of line.others) {
      expect(overlaps(line, other), `${label}: line ${String(i)} and other words`).toBe(false);
    }
  });
  if (plot === null) throw new Error(`${label}: no chart`);
  expect(bars.length, label).toBeGreaterThan(1);
  for (const bar of bars) expect(bar.width, `${label}: a bar`).toBeGreaterThanOrEqual(3);
  // The answer, and the announcement's words where it falls in the night drawn.
  expect(words.length, label).toBeGreaterThan(0);
  words.forEach((word, i) => {
    expect(word.x, `${label}: words ${String(i)}`).toBeGreaterThanOrEqual(plot.x - 0.5);
    expect(word.x + word.width, `${label}: words ${String(i)}`).toBeLessThanOrEqual(
      plot.x + plot.width + 0.5,
    );
    for (const mark of [...bars, ...ranges, ...times]) {
      expect(overlaps(word, mark), `${label}: words ${String(i)} and a bar, range or time`).toBe(
        false,
      );
    }
    words.slice(i + 1).forEach((other, j) => {
      expect(overlaps(word, other), `${label}: words ${String(i)}, ${String(i + 1 + j)}`).toBe(
        false,
      );
    });
  });
  times.forEach((time, i) => {
    expect(time.x, `${label}: time ${String(i)}`).toBeGreaterThanOrEqual(plot.x - 0.5);
    expect(time.x + time.width, `${label}: time ${String(i)}`).toBeLessThanOrEqual(
      plot.x + plot.width + 0.5,
    );
    times.slice(i + 1).forEach((other, j) => {
      expect(overlaps(time, other), `${label}: times ${String(i)}, ${String(i + 1 + j)}`).toBe(
        false,
      );
    });
  });
  rows.forEach((row, i) => {
    expect(row.cut, `${label}: key row ${String(i)} cut off`).toBe(false);
    expect(row.x, `${label}: key row ${String(i)}`).toBeGreaterThanOrEqual(panel.x);
    expect(row.x + row.width, `${label}: key row ${String(i)}`).toBeLessThanOrEqual(
      panel.x + panel.width,
    );
    for (const time of times) {
      expect(overlaps(row, time), `${label}: key row ${String(i)} and a time`).toBe(false);
    }
    rows.slice(i + 1).forEach((other, j) => {
      expect(overlaps(row, other), `${label}: key rows ${String(i)}, ${String(i + 1 + j)}`).toBe(
        false,
      );
    });
  });
  expect(layout.scrolls, `${label}: the panel scrolls sideways`).toBe(false);
}

/** The words a part of the page shows, as one line; what only a screen reader reads, or none, left out. */
async function shownText(part: Locator): Promise<string> {
  return part.evaluate((root) => {
    const words: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent?.closest('.sr-only') !== null) continue;
      if (getComputedStyle(parent).visibility === 'hidden') continue;
      words.push(node.textContent ?? '');
    }
    return words.join(' ').replace(/\s+/gu, ' ');
  });
}

/** Whether two boxes on the page overlap. */
function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/** How brightly the key at the foot of the screen draws each status's mark, in code order. */
async function keyMarks(page: Page): Promise<number[]> {
  return page
    .locator('ul.legend .glyph')
    .evaluateAll((marks) => marks.map((mark) => Number(getComputedStyle(mark).opacity)));
}

/** Whether the menu's button carries its dot: the map shows less than everything. */
async function filteredDot(page: Page): Promise<boolean> {
  return page
    .locator('button.menu-button')
    .evaluate((button) => getComputedStyle(button, '::before').content !== 'none');
}

/** Where the menu's rows put things, in px from the panel's left edge, each as the distinct values found. */
interface MenuGrid {
  /** Each row's height. */
  heights: number[];
  /** Each row's 16px icon: its left edge, width and height. */
  icons: number[];
  iconSizes: string[];
  /** Where each row's name starts, and each line and label on a page. */
  names: number[];
  /** Where each row's count, arrow or value ends. */
  ends: number[];
  /** Where each heading's words start. */
  headings: number[];
  /** The pill around the row in use: its corner radius against its height, and whether it is filled. */
  pills: string[];
}

async function menuGrid(menu: Locator): Promise<MenuGrid> {
  return menu.evaluate((panel) => {
    const origin = panel.getBoundingClientRect().left;
    const at = (value: number): number => Math.round((value - origin) * 2) / 2;
    const words = (element: Element): DOMRect | null => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const rect = range.getBoundingClientRect();
      return rect.width > 0 ? rect : null;
    };
    const distinct = <T>(values: T[]): T[] => [...new Set(values)];
    const rows = [...panel.querySelectorAll('.item, .row')];
    const icons = rows
      .map((row) => row.querySelector('.icon'))
      .filter((icon) => icon !== null)
      .map((icon) => icon.getBoundingClientRect());
    const names = [
      ...panel.querySelectorAll(
        '.item .name, .line, dt, .record tbody th, .record thead th:first-child',
      ),
    ]
      .map((element) => {
        // A label on a page starts after the mark in its icon column.
        const text = element.matches('dt') ? element.lastChild : element;
        if (text === null) return null;
        const range = document.createRange();
        range.selectNodeContents(text);
        if (text.nodeType === Node.TEXT_NODE) {
          const content = text.textContent ?? '';
          range.setStart(text, content.length - content.trimStart().length);
        }
        const rect = range.getBoundingClientRect();
        return rect.width > 0 ? rect.left : null;
      })
      .filter((left) => left !== null);
    const ends = [...panel.querySelectorAll('.value, .more, dd, .record td:last-child')]
      .map((element) =>
        element.matches('.more') ? element.getBoundingClientRect() : words(element),
      )
      .filter((rect) => rect !== null)
      .map((rect) => at(rect.right));
    // Layout can land a size a hair off a whole pixel on CI's GPU-less Chromium (a row of
    // 40.000015, an icon 15.999985 tall).
    const px = (value: number): number => Math.round(value * 100) / 100;
    const pills = [...panel.querySelectorAll('.item.is-on')].map((row) => {
      const style = getComputedStyle(row);
      return `${style.borderTopLeftRadius} of ${String(px(row.getBoundingClientRect().height))}, ${style.backgroundColor}`;
    });
    return {
      heights: distinct(
        rows
          .filter((row) => row.matches('.item'))
          .map((row) => px(row.getBoundingClientRect().height)),
      ),
      icons: distinct(icons.map((rect) => at(rect.left))),
      iconSizes: distinct(
        icons.map((rect) => `${String(px(rect.width))}x${String(px(rect.height))}`),
      ),
      names: distinct(names.map(at)),
      ends: distinct(ends),
      headings: distinct(
        [...panel.querySelectorAll('h2.label')]
          .map(words)
          .filter((rect) => rect !== null)
          .map((rect) => at(rect.left)),
      ),
      pills,
    };
  });
}

/**
 * Waits out a panel's arrival (the menu slides 4px down as it fades in, a phone's sheet glides to
 * its height), so its box is where it rests.
 */
async function arrived(menu: Locator): Promise<void> {
  await menu.evaluate(async (panel) => {
    await Promise.all(panel.getAnimations().map((animation) => animation.finished));
  });
}

/** A part of the screen, in CSS pixels. */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Resolves once a tap's zoom toward Border Star and Wrenwood Hill has landed, and checks it framed
 * them in `area`, as a tap that could mean either does (school-taps.ts drillView): at zoom 11, tens
 * of pixels apart, both inside it, and the middle of them in its middle.
 */
async function zoomedInto(page: Page, area: Box): Promise<void> {
  await expect
    .poll(async () => (await mapView(page)).zoom, { timeout: FIRST_FLIGHT_MS })
    .toBeGreaterThan(10.9);
  await settleMap(page);
  expect((await mapView(page)).zoom).toBeLessThan(11.01);
  const star = await onScreen(page, BORDER_STAR);
  const hill = await onScreen(page, WRENWOOD_HILL_PLACE);
  expect(Math.hypot(star.x - hill.x, star.y - hill.y)).toBeGreaterThan(30);
  for (const place of [star, hill]) {
    expect(place.x).toBeGreaterThan(area.left);
    expect(place.x).toBeLessThan(area.right);
    expect(place.y).toBeGreaterThan(area.top);
    expect(place.y).toBeLessThan(area.bottom);
  }
  expect(Math.abs((star.x + hill.x) / 2 - (area.left + area.right) / 2)).toBeLessThan(3);
  expect(Math.abs((star.y + hill.y) / 2 - (area.top + area.bottom) / 2)).toBeLessThan(3);
}

/**
 * The menu's one grid: every row the same height, its 16px icon in one column and its name in
 * one column 28px after it, the headings' words over the icons, and every count, arrow or value
 * ending at one right edge; the row in use on a filled pill as round as the row is tall.
 */
async function expectMenuGrid(menu: Locator, row: number, where: string): Promise<void> {
  const grid = await menuGrid(menu);
  expect(grid.heights, where).toEqual([row]);
  expect(grid.iconSizes, where).toEqual(['16x16']);
  expect(grid.icons, where).toHaveLength(1);
  const [icon = 0] = grid.icons;
  expect(grid.names, where).toEqual([icon + 28]);
  expect(grid.headings, where).toEqual([icon]);
  expect(grid.ends, where).toHaveLength(1);
  expect(grid.pills.length, where).toBeLessThanOrEqual(1);
  for (const pill of grid.pills) {
    expect(pill, where).toMatch(
      new RegExp(`^${String(row / 2)}px of ${String(row)}, rgb\\(42, 42, 42\\)$`, 'u'),
    );
  }
}

test.describe('with data staged', () => {
  // One build in each worker that runs these tests, shared by the tests that worker runs. In
  // parallel mode, with these hooks, Playwright deals the tests out in one run of them per worker
  // rather than all to one worker while its shard's other worker waits (a desktop shard's time
  // was this one run's). Each test makes its own browser context and only reads the build, so
  // none needs another to have run before it.
  test.describe.configure({ mode: 'parallel' });
  let root = '';
  let server: PreviewServer | undefined;
  let site = '';

  test.beforeAll(async () => {
    test.setTimeout(240_000);
    if (test.info().project.name !== 'desktop') return;
    root = mkdtempSync(path.join(tmpdir(), 'snowlight-app-e2e-'));
    const publicDir = path.join(root, 'public');
    // The app's own public files, then the staged data.
    for (const file of filesIn(path.join(WEB, 'public'))) {
      if (file.startsWith('data/')) continue;
      mkdirSync(path.dirname(path.join(publicDir, file)), { recursive: true });
      writeFileSync(path.join(publicDir, file), readFileSync(path.join(WEB, 'public', file)));
    }
    const data = path.join(publicDir, 'data');
    mkdirSync(path.join(data, 'schools'), { recursive: true });
    mkdirSync(path.join(data, 'live'), { recursive: true });
    const records = path.join(root, 'records.jsonl');
    writeFileSync(records, `${SEARCH_RECORDS.join('\n')}\n`);
    execFileSync(
      process.execPath,
      ['scripts/build-search-index.mjs', '--out', path.join(data, 'search-index.bin'), records],
      { cwd: WEB, stdio: 'pipe' },
    );
    writeFileSync(path.join(data, 'schools/meta.json'), directoryMeta());
    writeFileSync(path.join(data, 'schools/points.bin'), directoryPoints());
    writeFileSync(path.join(data, 'live/closings.json'), syntheticClosings());
    // Shipped, so the page reads it; its check is of no live file here, so it says no school
    // open until a test serves one made with that test's closings.
    writeFileSync(path.join(data, 'live/covered.json'), inertCovered());
    mkdirSync(path.join(data, 'stats'), { recursive: true });
    writeFileSync(path.join(data, 'stats/season.json'), syntheticSeason());
    writeFileSync(path.join(data, 'track-record.json'), syntheticTrackRecord());
    mkdirSync(path.join(data, 'predictions'), { recursive: true });
    writeFileSync(path.join(data, 'predictions/latest.json'), syntheticPredictions());
    mkdirSync(path.join(data, 'schools/details'), { recursive: true });
    const details = directoryDetails();
    writeFileSync(path.join(data, 'schools/details/index.json'), details.index);
    writeFileSync(path.join(data, 'schools/details/0.json'), details.shard);
    // Staged as the pipeline writes it: its own records sit next to the outputs, never published.
    writeFileSync(path.join(data, 'schools/manifest.internal.json'), '{}');
    writeFileSync(path.join(data, '.gitkeep'), '');

    const outDir = path.join(root, 'site');
    // A school's page is its one address here in Missouri (src/one-address.ts); in Kansas, and in
    // every other state of the test's directory, a school is at its link by id.
    process.env.SNOWLIGHT_ONE_ADDRESS = 'mo';
    try {
      await build({
        root: WEB,
        publicDir,
        // A cache of its own, so this build never races another spec's.
        cacheDir: path.join(root, 'vite-cache'),
        logLevel: 'warn',
        build: { outDir, emptyOutDir: true },
      });
    } finally {
      delete process.env.SNOWLIGHT_ONE_ADDRESS;
    }
    const port = await freePort();
    server = await preview({
      root: WEB,
      logLevel: 'warn',
      build: { outDir },
      preview: { host: '127.0.0.1', port, strictPort: true },
    });
    site = `http://127.0.0.1:${String(port)}/`;
  });

  test.afterAll(async () => {
    await server?.close();
    if (root !== '') rmSync(root, { recursive: true, force: true });
  });

  test('the staged build ships exactly its published files, none of the pipeline’s own', () => {
    const all = filesIn(path.join(root, 'site', 'data')).sort();
    // The small files a link to one school or district opens from (tools/open-files.ts), all of
    // one version, which the page's code names.
    const open = /^schools\/open\/[0-9a-f]{10}\/[sd]\d+\.(?:bin|json)$/u;
    expect(
      new Set(all.filter((file) => open.test(file)).map((file) => file.split('/')[2])).size,
    ).toBe(1);
    // The small files the Worker's search finds a name or an id in (tools/find-files.ts), of one
    // version too.
    const find = /^schools\/find\/[0-9a-f]{10}\/(?:all|w\d+|d[a-z0-9]|i\d+)\.bin$/u;
    const finder = all.filter((file) => find.test(file));
    expect(new Set(finder.map((file) => file.split('/')[2])).size).toBe(1);
    const shipped = all.filter((file) => !open.test(file) && !find.test(file));
    expect(shipped).toEqual([
      'files.json',
      'live/closings.json',
      'live/covered.json',
      'predictions/latest.json',
      'schools/details/0.json',
      'schools/details/index.json',
      'schools/meta.json',
      'schools/points.bin',
      'search-index.bin',
      'stats/season.json',
      'track-record.json',
    ]);
    expect(statSync(path.join(root, 'site', 'data', 'search-index.bin')).size).toBeGreaterThan(0);
    // files.json names the rest but the shards, which their index names (tools/data-files.ts).
    const list = JSON.parse(
      readFileSync(path.join(root, 'site', 'data', 'files.json'), 'utf8'),
    ) as unknown;
    const named = shipped.filter((file) => !/^files\.json$|\/details\/\d/u.test(file));
    expect(list).toMatchObject({
      schema_version: 1,
      files: Object.fromEntries(named.map((file) => [file, file])),
      live: { root: null, fallback: null },
    });
  });

  // LR-F14.1: one table of (Flights piece, Schools piece), walked under every released theme
  // on a phone and a desktop, so a theme that dresses Schools' piece never skips Flights': one
  // test for each device and theme (LOOK-R11-S3).
  for (const [deviceName, device] of [
    ['desktop', devices['Desktop Chrome']],
    ['phone', devices['Pixel 7']],
  ] as const)
    for (const theme of THEME_IDS.filter((id) => !THEMES_UNRELEASED.has(id)))
      test(`draws every Flights piece with a Schools counterpart as Schools draws it, in ${theme} on a ${deviceName}`, async ({
        browser,
      }) => {
        test.setTimeout(120_000);
        /** How to show each piece: the address, then what to do there. */
        const PAIRS: readonly {
          readonly name: string;
          readonly flights: string;
          readonly schools: string;
          readonly pseudo?: '::before';
        }[] = [
          {
            name: 'search',
            flights: 'header.bar .search.mode-own',
            schools: 'header.bar > .search:not(.mode-own)',
          },
          {
            name: 'menu button',
            flights: '.fl-head > .menu-button',
            schools: 'header.bar > .menu-button',
          },
          { name: 'menu', flights: '.fl-menu', schools: 'aside.menu' },
          { name: 'results', flights: '.fl-results', schools: '.results' },
          { name: 'update line', flights: '.fl-updated', schools: 'p.updated' },
          {
            name: 'update sticker',
            flights: '.fl-updated',
            schools: 'p.updated',
            pseudo: '::before',
          },
          { name: 'panel', flights: '.mode-ui .detail', schools: '.detail' },
        ];
        type Look = Record<string, string>;
        const lookOf = (page: Page, selector: string, pseudo?: string): Promise<Look | null> =>
          page.evaluate(
            ([box, after]) => {
              const element = document.querySelector(box);
              if (element === null) return null;
              const style = getComputedStyle(element, after);
              return {
                borderWidth: style.borderTopWidth,
                // A border of no width draws no color (its color is the text's, which says the
                // line's own state, live or old).
                borderColor: style.borderTopWidth === '0px' ? '' : style.borderTopColor,
                shadow: style.boxShadow,
                radius: style.borderTopLeftRadius,
                font: style.fontFamily,
                textShadow: style.textShadow,
              };
            },
            [selector, pseudo] as const,
          );
        const live = (): { latest: string; slot: string } => {
          const at = new Date(Date.now() - 5 * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
          const stamp = `${at.slice(0, 16).replace(/[-:]/g, '')}Z`;
          return {
            latest: JSON.stringify({ schema_version: 1, generated_at: at, slot: 'slot-0', stamp }),
            slot: JSON.stringify({
              schema_version: 1,
              generated_at: at,
              slot: 'slot-0',
              stamp,
              run: at,
              programs_at: at,
              alerts_at: at,
              weather_at: at,
              observed_at: at,
              airports: [],
            }),
          };
        };
        const context = await browser.newContext({ ...device, serviceWorkers: 'block' });
        await context.addInitScript(
          ([key, id]) => {
            localStorage.setItem(key, JSON.stringify({ id }));
          },
          [THEME_STORAGE_KEY, theme] as const,
        );
        const page = await context.newPage();
        const files = live();
        await page.route('**/data/flights/**', async (route) => {
          const name = new URL(route.request().url()).pathname.replace(/^.*\/data\/flights\//, '');
          const body =
            name === 'latest.json' ? files.latest : name === 'live/slot-0.json' ? files.slot : null;
          if (body === null) await route.fulfill({ status: 404, body: '' });
          else await route.fulfill({ status: 200, contentType: 'application/json', body });
        });
        const themed = (): Promise<string | null> =>
          page.evaluate(() => document.documentElement.getAttribute('data-theme'));
        const want = theme === DEFAULT_THEME ? null : theme;
        const seen = {
          flights: new Map<string, Look | null>(),
          schools: new Map<string, Look | null>(),
        };
        const read = async (side: 'flights' | 'schools', only?: string): Promise<void> => {
          await fontsReady(page);
          for (const pair of PAIRS)
            if (only === undefined || pair.name === only)
              seen[side].set(pair.name, await lookOf(page, pair[side], pair.pseudo));
        };
        // Schools: its strip and update line, its menu, its results, then a school's panel.
        await page.goto(site);
        await waitForMap(page);
        await expect.poll(themed, { timeout: 30_000 }).toBe(want);
        await expect(page.locator('p.updated')).toBeVisible({ timeout: 30_000 });
        await read('schools');
        await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
        await arrived(page.locator('aside.menu'));
        await read('schools', 'menu');
        await page.keyboard.press('Escape');
        const field = page.locator('header.bar > .search:not(.mode-own) input');
        await field.click();
        await field.pressSequentially('qqqzzx', { delay: 20 });
        await expect(page.locator('.results')).toBeVisible();
        await read('schools', 'results');
        await page.goto(`${site}?school=${WRENWOOD_HILL}`);
        await expect(page.locator('.detail')).toBeVisible({ timeout: 30_000 });
        await arrived(page.locator('.detail'));
        await read('schools', 'panel');
        // Flights: the same pieces.
        await page.goto(`${site}?mode=flights`);
        await expect(page.locator('.fl-updated')).toBeVisible({ timeout: 60_000 });
        await expect.poll(themed, { timeout: 30_000 }).toBe(want);
        await page.locator('.fl-updated').evaluate(async (line) => {
          await Promise.all(line.getAnimations().map((animation) => animation.finished));
        });
        await read('flights');
        await page.getByRole('button', { name: 'Flights menu' }).click();
        await arrived(page.locator('.fl-menu'));
        await read('flights', 'menu');
        await page.keyboard.press('Escape');
        await page
          .getByRole('combobox', { name: 'Search an airport, flight or route' })
          .fill('MCI');
        await expect(page.locator('.fl-results')).toBeVisible();
        await read('flights', 'results');
        await page.goto(`${site}?mode=flights&airport=MCI`);
        await expect(page.locator('.mode-ui .detail')).toBeVisible({ timeout: 60_000 });
        await arrived(page.locator('.mode-ui .detail'));
        await read('flights', 'panel');
        for (const pair of PAIRS) {
          const where = `${theme}, ${String(device.viewport.width)}px: ${pair.name}`;
          expect(seen.schools.get(pair.name), where).not.toBeNull();
          expect(seen.flights.get(pair.name), where).toEqual(seen.schools.get(pair.name));
        }
        await context.close();
      });

  test('the menu counts today’s schools, and opens the season, the track record and About from their files', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const { problems, requests } = watch(page);
    await page.goto(site);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
    const menu = page.locator('aside.menu');
    await expect(menu).toBeVisible();
    await arrived(menu);
    // The map in words is at its foot, in a build with school pages.
    await expect(menu.locator('h2')).toHaveText([
      copy.menu.today,
      copy.menu.kinds,
      answerCopy.heading,
    ]);
    // Today's schools as the live file lights them: one closed, one delayed.
    const counted = async (): Promise<string[][]> =>
      menu
        .locator('.item')
        .evaluateAll((found) =>
          found.map((item) =>
            [item.querySelector('.name'), item.querySelector('.value')].map(
              (cell) => cell?.textContent.trim() ?? '',
            ),
          ),
        );
    expect(await counted()).toEqual([
      [copy.menu.all, format.number(2)],
      [copy.status.closed, format.number(1)],
      [copy.status.delayed, format.number(1)],
      [copy.status.remote, ''],
      [copy.status.earlyDismissal, ''],
      [copy.menu.public, ''],
      [copy.menu.private, ''],
      [copy.nav.seasonStats, ''],
      [copy.nav.trackRecord, ''],
      [copy.nav.about, ''],
    ]);
    await expectMenuGrid(menu, 40, 'list');
    const panel = await menu.boundingBox();
    if (panel === null) throw new Error('no box');
    const list = await menuGrid(menu);

    /** The rows of the page open: each label and its value (a table's cells in order). */
    const rows = async (): Promise<string[][]> =>
      menu
        .locator('.row, tr')
        .evaluateAll((found) =>
          found.map((row) =>
            [...row.children].map((cell) => cell.textContent.replace(/\s+/gu, ' ').trim()),
          ),
        );
    const back = menu.getByRole('button', { name: copy.detail.back, exact: true });

    // The season as its file counts it: two schools, one district, three school-days.
    await menu.getByRole('button', { name: copy.nav.seasonStats }).click();
    await expect(back).toBeFocused();
    await expect(menu.locator('.title')).toHaveText(copy.nav.seasonStats);
    await expect(menu.locator('.note')).toHaveText([
      `${format.season('2025-2026')} · ${format.through('2026-01-12')}`,
    ]);
    expect(await rows()).toEqual([
      [copy.season.schoolsAffected, '2'],
      [copy.season.districtsAffected, '1'],
      [copy.season.closures, '2'],
      [copy.season.delays, '1'],
      [copy.season.busiestDay, `${format.day('2026-01-12')} · ${format.schools(2)}`],
    ]);
    // On the list's grid: the labels in its text column, the values ending where its counts do.
    const season = await menuGrid(menu);
    expect(season.names).toEqual(list.names);
    expect(season.ends).toEqual(list.ends);
    await back.click();
    await expect(menu.getByRole('button', { name: copy.nav.seasonStats })).toBeFocused();

    // The track record: of the 4 days given 80–90% the day before, 3 had no school.
    await menu.getByRole('button', { name: copy.nav.trackRecord }).click();
    await expect(menu.locator('.title')).toHaveText(copy.nav.trackRecord);
    await expect(menu.locator('.note')).toHaveText([format.span('2026-01-05', '2026-01-12')]);
    await expect(menu.locator('caption')).toHaveText(copy.trackRecord.caption);
    expect(await rows()).toEqual([
      [copy.trackRecord.chanceGiven, format.lead(1)],
      [format.percentRange(80, 90), format.outOf(3, 4)],
    ]);
    const record = await menuGrid(menu);
    expect(record.names).toEqual(list.names);
    expect(record.ends).toEqual(list.ends);
    await back.click();

    // About: what the site is, then what the map holds: the directory's seven schools (Border
    // Star and Wrenwood Hill, the three the chance section needs and the two at one place in
    // Clinton) in four districts.
    await menu.getByRole('button', { name: copy.nav.about }).click();
    await expect(menu.locator('.lead')).toHaveText(copy.about.what);
    await expect(menu.locator('.note')).toHaveText([copy.menu.onMap]);
    expect(await rows()).toEqual([
      [copy.menu.schools, '7'],
      [copy.menu.districts, '4'],
    ]);
    const about = await menuGrid(menu);
    expect(about.names).toEqual(list.names);
    expect(about.ends).toEqual(list.ends);

    for (const file of ['stats/season.json', 'track-record.json', 'schools/details/index.json']) {
      expect(
        requests.some((url) => url.endsWith(`/data/${file}`)),
        file,
      ).toBe(true);
    }
    // Every page in the same place, no wider, and nothing on the page moved as it opened.
    const after = await menu.boundingBox();
    expect([after?.x, after?.y, after?.width]).toEqual([panel.x, panel.y, panel.width]);
    expect(await layoutShifts(page)).toEqual([]);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('each school shows its tomorrow from 3:30 PM on its clock, the day named; the morning shows today', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    // SYNTHETIC: the evening's chances, with every district of the made-up directory, and the
    // private school, on Kansas City's clock, so each school's day is its own.
    const zoned = JSON.parse(syntheticPredictions()) as {
      days: string[];
      districts: { district: number; time_zone: string; days: unknown[] }[];
      schools?: unknown[];
      outlooks?: unknown[];
      zones?: string[];
    };
    const calm = zoned.days.map(() => ({ state: 'no_threat' }));
    for (const district of [0, 2]) {
      if (!zoned.districts.some((entry) => entry.district === district)) {
        zoned.districts.push({ district, time_zone: ZONE, days: calm });
      }
    }
    zoned.districts.sort((a, b) => a.district - b.district);
    zoned.outlooks = [{ state: 'no_threat' }];
    zoned.zones = [ZONE];
    zoned.schools = [{ school: 4, zone: 0, days: zoned.days.map(() => 0) }];
    const body = JSON.stringify(zoned);
    const dayLine = format.mapDays(
      [{ day: '2026-01-13', regions: ['central'], today: false }],
      '2026-01-12',
    );
    expect(dayLine).toBe('Showing Tuesday');
    for (const [name, device] of [
      ['desktop', { viewport: { width: 1440, height: 900 } }],
      ['phone', devices['Pixel 7']],
    ] as const) {
      for (const evening of [true, false]) {
        const context = await browser.newContext({
          ...device,
          timezoneId: ZONE,
          // The live files come from the routes below, not a worker's cache.
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await fixDate(page, evening ? EVENING : SYNTHETIC_NOW);
        const { problems } = watch(page);
        await page.route('**/data/predictions/latest.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body }),
        );
        if (evening) {
          await page.route('**/data/live/closings.json*', (route) =>
            route.fulfill({ contentType: 'application/json', body: syntheticEveningClosings() }),
          );
        }
        // Over Blue Valley High, closed Tuesday, and Olathe North beside it.
        await page.goto(`${site}?at=${String(BLUE_VALLEY.lat)},${String(BLUE_VALLEY.lon)},11`);
        await waitForMap(page);
        const counts = page.locator('.legend li');
        if (evening) {
          // 9:05 PM in Kansas City: Tuesday's two closings, never Monday's closing and delay.
          await expect
            .poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 })
            .toBe(2);
          await expect(counts.nth(0).locator('.count'), name).toHaveText(format.number(2));
          await expect(counts.nth(1).locator('.count'), name).toHaveCount(0);
          // The day named over the key, clear of it, and on the screen.
          const line = page.locator('.map-day');
          await expect(line, name).toHaveText(dayLine ?? '');
          const [above, key] = await Promise.all([
            line.boundingBox(),
            page.locator('.legend').boundingBox(),
          ]);
          expect(above, name).not.toBeNull();
          expect((above?.y ?? 0) + (above?.height ?? 0), name).toBeLessThanOrEqual(key?.y ?? 0);
          expect(above?.x ?? -1, name).toBeGreaterThanOrEqual(0);
          expect((above?.x ?? 0) + (above?.width ?? 0), name).toBeLessThanOrEqual(
            page.viewportSize()?.width ?? 0,
          );
          // The map's credits open over the key's corner: the key steps aside, and the day line
          // stays, named, clear above them.
          const credits = page.locator('.maplibregl-ctrl-attrib');
          await credits.locator('.maplibregl-ctrl-attrib-button').click();
          await expect(credits, name).toHaveClass(/maplibregl-compact-show/);
          await expect(page.locator('.legend'), name).toBeHidden();
          await expect(line, name).toBeVisible();
          await expect
            .poll(
              async () => {
                const [words, chip] = await Promise.all([
                  line.boundingBox(),
                  credits.boundingBox(),
                ]);
                return (words?.y ?? 0) + (words?.height ?? 0) <= (chip?.y ?? 0);
              },
              { message: name },
            )
            .toBe(true);
          // Closed by its button from the keyboard: the button sits under the locate button now.
          await credits.locator('.maplibregl-ctrl-attrib-button').press('Enter');
          await expect(credits, name).not.toHaveClass(/maplibregl-compact-show/);
          await expect(page.locator('.legend'), name).toBeVisible();
          // The menu's counts are Tuesday's, and headed so: never Today.
          await page.locator('button.menu-button').click();
          const menu = page.locator('aside.menu');
          await expect(menu.locator('h2'), name).toHaveText([
            'Tuesday',
            copy.menu.kinds,
            answerCopy.heading,
          ]);
          await expect(
            menu.getByRole('heading', { name: copy.menu.today, exact: true }),
            name,
          ).toHaveCount(0);
          await page.locator('button.menu-button').click();
          await expect(menu, name).toHaveCount(0);
          // A tap on Blue Valley's light: its panel says the closing the light shows is tomorrow's.
          await settleMap(page);
          const light = await onScreen(page, BLUE_VALLEY);
          if (name === 'phone') {
            await page.touchscreen.tap(Math.round(light.x), Math.round(light.y));
          } else {
            await page.mouse.click(Math.round(light.x), Math.round(light.y));
          }
          const panel = page.locator('aside.detail');
          await expect(panel.locator('h2'), name).toHaveText('Blue Valley High', {
            timeout: 30_000,
          });
          await expect(panel.locator('.status .headline'), name).toHaveText([
            copy.statusLine.closed.tomorrow,
          ]);
        } else {
          // Noon: Monday's closing and delay, the visitor's own today: no day line.
          await expect
            .poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 })
            .toBe(2);
          await expect(counts.nth(0).locator('.count'), name).toHaveText(format.number(1));
          await expect(counts.nth(1).locator('.count'), name).toHaveText(format.number(1));
          await expect(page.locator('.map-day'), name).toHaveCount(0);
          // The menu's counts are today's, and headed so.
          await page.locator('button.menu-button').click();
          const menu = page.locator('aside.menu');
          await expect(menu.locator('h2'), name).toHaveText([
            copy.menu.today,
            copy.menu.kinds,
            answerCopy.heading,
          ]);
          await page.locator('button.menu-button').click();
          await expect(menu, name).toHaveCount(0);
        }
        // Border Star's panel: Wrenwood Hill beside it, delayed Monday, keys its light's status
        // at noon, and none in the evening, when the map shows its Tuesday, with no row.
        await page.goto(`${site}?school=291640000557`);
        const near = page.locator('aside.detail .near');
        await expect(near, name).toHaveCount(1, { timeout: 30_000 });
        await expect(near.locator('.near-distance'), name).toHaveText(format.apart(2530));
        await expect(near.locator('.glyph'), name).toHaveCount(evening ? 0 : 1);
        if (evening && name === 'desktop') {
          // On a short window the panel fills its height, and ends clear above the day line.
          await page.setViewportSize({ width: 1280, height: 560 });
          const line = page.locator('.map-day');
          await expect(line, name).toHaveText('Showing Tuesday', { timeout: 30_000 });
          const panel = page.locator('aside.detail');
          expect(
            await panel.locator('.body').evaluate((body) => body.scrollHeight > body.clientHeight),
            name,
          ).toBe(true);
          const [foot, top] = await Promise.all([panel.boundingBox(), line.boundingBox()]);
          expect((foot?.y ?? 0) + (foot?.height ?? 0) + 4, name).toBeLessThanOrEqual(top?.y ?? 0);
        }
        if (evening && name === 'phone') {
          // Opened by its link, the panel is on the page before the day line: its sheet covers
          // the line all the same, and no word of it is drawn over the panel's own.
          const line = page.locator('.map-day');
          await expect(line, name).toHaveText('Showing Tuesday', { timeout: 30_000 });
          expect(
            await line.evaluate((words) => {
              // The line takes no touches, so it is asked for as if it did.
              words.style.pointerEvents = 'auto';
              const at = words.getBoundingClientRect();
              const over = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
              words.style.pointerEvents = '';
              return (over?.closest('aside.detail') ?? null) !== null;
            }),
            name,
          ).toBe(true);
        }
        expect(problems, name).toEqual([]);
        await context.close();
      }
    }
  });

  test('names both days and where while the map shows two, and relights at 3:30 PM with no reload', async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    // SYNTHETIC: Olathe and Blue Valley on New York's clock, the rest on Kansas City's. At 3 PM
    // in Kansas City (4 PM in New York) the map shows two days: the East's Tuesday (Olathe and
    // Blue Valley closed) and Kansas City's Monday (Border Star closed, Wrenwood Hill delayed).
    const zoned = JSON.parse(syntheticPredictions()) as {
      days: string[];
      districts: { district: number; time_zone: string; days: unknown[] }[];
      schools?: unknown[];
      outlooks?: unknown[];
      zones?: string[];
    };
    const calm = zoned.days.map(() => ({ state: 'no_threat' }));
    const EAST = 'America/New_York';
    for (const district of [0, 2]) {
      if (!zoned.districts.some((entry) => entry.district === district)) {
        zoned.districts.push({ district, time_zone: EAST, days: calm });
      }
    }
    zoned.districts.sort((a, b) => a.district - b.district);
    zoned.outlooks = [{ state: 'no_threat' }];
    zoned.zones = [ZONE];
    zoned.schools = [{ school: 4, zone: 0, days: zoned.days.map(() => 0) }];
    const body = JSON.stringify(zoned);
    // The evening's file, as made at 2:55 PM in Kansas City.
    const closings = JSON.stringify({
      ...(JSON.parse(syntheticEveningClosings()) as object),
      generated_at: '2026-01-12T20:55:00Z',
    });
    const mixed = format.mapDays(
      [
        { day: '2026-01-13', regions: ['eastern'], today: false },
        { day: SYNTHETIC_DAY, regions: ['central'], today: true },
      ],
      SYNTHETIC_DAY,
    );
    expect(mixed).toBe('Tuesday in ET · Monday in CT');
    const both = format.dayHeading(
      [
        { day: '2026-01-13', today: false },
        { day: SYNTHETIC_DAY, today: true },
      ],
      SYNTHETIC_DAY,
    );
    expect(both).toBe('Monday and Tuesday');
    for (const [name, device] of [
      ['desktop', { viewport: { width: 1440, height: 900 } }],
      ['phone', devices['Pixel 7']],
    ] as const) {
      const context = await browser.newContext({
        ...device,
        timezoneId: ZONE,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems } = watch(page);
      // 3 PM in Kansas City, on Playwright's clock, so the turn can be stepped to.
      await page.clock.install({ time: new Date('2026-01-12T21:00:00Z') });
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: closings }),
      );
      await page.goto(`${site}?at=${String(BLUE_VALLEY.lat)},${String(BLUE_VALLEY.lon)},10`);
      await waitForMap(page);
      const counts = page.locator('.legend li');
      const line = page.locator('.map-day');
      // Each school on its own day: three closings (two Tuesday's, one Monday's) and a delay.
      await expect(counts.nth(0).locator('.count'), name).toHaveText(format.number(3), {
        timeout: 30_000,
      });
      await expect(counts.nth(1).locator('.count'), name).toHaveText(format.number(1));
      await expect(line, name).toHaveText(mixed ?? '');
      await page.locator('button.menu-button').click();
      const menu = page.locator('aside.menu');
      await expect(menu.locator('h2'), name).toHaveText([
        both ?? '',
        copy.menu.kinds,
        answerCopy.heading,
      ]);
      await page.locator('button.menu-button').click();
      await expect(menu, name).toHaveCount(0);
      // 3:30 PM in Kansas City, with no reload: its schools on Tuesday, which has no row for
      // them, so only the East's two closings stay lit, and the map names Tuesday alone. The
      // page's clock is stepped on to the turn, and again whenever it is found short of it, until
      // the line says so: Playwright's clock can fall back after a step, when a run of its own
      // timers it had begun before the step ends after it and sets the clock back to where that
      // run began, and the page must then relight when its clock reaches the turn once more.
      const turn = Date.parse('2026-01-12T21:30:05Z');
      await expect
        .poll(
          async () => {
            const left = turn - (await page.evaluate(() => Date.now()));
            if (left > 0) await page.clock.fastForward(left);
            return page.evaluate(() => document.querySelector('.map-day')?.textContent ?? null);
          },
          { message: name, timeout: 30_000 },
        )
        .toBe('Showing Tuesday');
      await expect(counts.nth(0).locator('.count'), name).toHaveText(format.number(2));
      await expect(counts.nth(1).locator('.count'), name).toHaveCount(0);
      await page.locator('button.menu-button').click();
      await expect(menu.locator('h2'), name).toHaveText([
        'Tuesday',
        copy.menu.kinds,
        answerCopy.heading,
      ]);
      expect(problems, name).toEqual([]);
      await context.close();
    }
  });

  test('the menu shows one status or all four, and public schools, private ones or both', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const { problems } = watch(page);
    await page.goto(site);
    await waitForMap(page);
    const lit = async (): Promise<number> => (await glowStats(page)).glowCount;
    await expect.poll(lit, { timeout: 30_000 }).toBe(2);
    const button = page.getByRole('button', { name: copy.menu.label, exact: true });
    await button.click();
    const menu = page.locator('aside.menu');
    await expect(menu).toBeVisible();
    const legend = page.locator('ul.legend');
    /** Presses a kind's row, as a person does, and checks its box took the press. */
    const toggle = async (name: string, shown: boolean): Promise<void> => {
      await menu.locator('label.item', { hasText: name }).click();
      const box = menu.getByRole('checkbox', { name });
      await (shown ? expect(box).toBeChecked() : expect(box).not.toBeChecked());
    };

    // Closed alone: Border Star lights, Wrenwood Hill (delayed) does not; the key steps back
    // from the other statuses, and the counts stay, so each status says what it would show.
    await menu.locator('label.item', { hasText: copy.status.closed }).click();
    await expect.poll(lit).toBe(1);
    await expect(menu.getByRole('radio', { name: copy.status.closed })).toBeChecked();
    await expect(menu.locator('.item.is-on .name')).toHaveText([copy.status.closed]);
    await expect(page.locator('main.stage')).toHaveAttribute('data-status', '0');
    // Remote and early dismissal have none today, and step back as they did.
    await expect.poll(() => keyMarks(page)).toEqual([1, 0.4, 0.4, 0.4]);
    await expect(legend.locator('li')).toHaveText([
      `${copy.status.closed} ${format.number(1)}`,
      `${copy.status.delayed} ${format.number(1)}`,
      copy.status.remote,
      copy.status.earlyDismissal,
    ]);
    await expect.poll(() => filteredDot(page)).toBe(true);
    // The keyboard moves the choice along, as a radio group's arrows do.
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('radio', { name: copy.status.delayed })).toBeChecked();
    await expect.poll(lit).toBe(1);
    await menu.locator('label.item', { hasText: copy.menu.all }).click();
    await expect.poll(lit).toBe(2);
    await expect(page.locator('main.stage')).not.toHaveAttribute('data-status');
    await expect.poll(() => keyMarks(page)).toEqual([1, 1, 0.4, 0.4]);

    // Public schools alone: Wrenwood Hill is private, so only Border Star lights; the counts are
    // of public schools. (This build has no school tiles: e2e/real-data.spec.ts checks the dots.)
    await toggle(copy.menu.private, false);
    await expect.poll(lit).toBe(1);
    await expect(legend.locator('.count')).toHaveText([format.number(1)]);
    await expect(menu.locator('.item').first().locator('.value')).toHaveText(format.number(1));
    await expect.poll(() => filteredDot(page)).toBe(true);
    // Private alone: Wrenwood Hill.
    await toggle(copy.menu.public, false);
    await toggle(copy.menu.private, true);
    await expect.poll(lit).toBe(1);
    await expect(legend.locator('li')).toHaveText([
      copy.status.closed,
      `${copy.status.delayed} ${format.number(1)}`,
      copy.status.remote,
      copy.status.earlyDismissal,
    ]);
    // Both again: everything, as it opened.
    await toggle(copy.menu.public, true);
    await expect.poll(lit).toBe(2);
    await expect.poll(() => filteredDot(page)).toBe(false);
    await expect(legend.locator('.count')).toHaveText([format.number(1), format.number(1)]);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('a theme going on with the day’s data shown moves no word: Snowball and back', async ({
    browser,
  }) => {
    for (const device of [
      { viewport: { width: 1440, height: 900 } },
      { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    ]) {
      const context = await browser.newContext(device);
      const page = await context.newPage();
      await page.clock.setFixedTime(SYNTHETIC_NOW);
      // On Aurora, so the theme engine runs; every layout shift from the first, with what moved.
      await page.addInitScript(() => {
        localStorage.setItem('snowlight:theme', JSON.stringify({ id: 'aurora' }));
        const moved: string[] = [];
        (window as unknown as { moved: string[] }).moved = moved;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const { value, sources } = entry as unknown as {
              value: number;
              sources: { node?: Node | null }[];
            };
            const nodes = sources.map((source) => source.node?.nodeName ?? '?');
            moved.push(`${String(value)} ${nodes.join(' ')}`);
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      const { problems } = watch(page);
      await page.goto(site);
      await waitForMap(page);
      await expect(page.locator('ul.legend .count')).toHaveCount(2, { timeout: 30_000 });
      await expect(page.locator('p.updated')).toBeVisible();
      await fontsReady(page);
      await page.waitForTimeout(1500);
      const moved = (): Promise<string[]> =>
        page.evaluate(() => (window as unknown as { moved: string[] }).moved);
      const before = await moved();
      interface ThemeWindow {
        snowlightTheme: { useTheme(id: string | null): Promise<boolean> };
        __themeDone: { ok: true; v: boolean } | { ok: false; error: string } | undefined;
      }
      // Chromium 141's inspector holds an evaluate's awaited promise weakly ("Promise was
      // collected"), so an evaluate must not await app work that queues microtasks.
      const engine = async (id: string | null): Promise<boolean | undefined> => {
        await page.evaluate((next) => {
          const w = window as unknown as ThemeWindow;
          w.__themeDone = undefined;
          setTimeout(() => {
            Promise.resolve()
              .then(() => w.snowlightTheme.useTheme(next))
              .then(
                (v) => {
                  w.__themeDone = { ok: true, v };
                },
                (e: unknown) => {
                  w.__themeDone = {
                    ok: false,
                    error: String((e as Error | undefined)?.message ?? e),
                  };
                },
              );
          }, 0);
        }, id);
        const answer: { done?: ThemeWindow['__themeDone'] } = {};
        await expect
          .poll(
            async () => {
              answer.done = await page.evaluate(
                () => (window as unknown as ThemeWindow).__themeDone,
              );
              return answer.done;
            },
            { timeout: 30_000 },
          )
          .toBeDefined();
        if (answer.done?.ok === false) throw new Error(answer.done.error);
        return answer.done?.v;
      };
      // A theme in the same face changes colors alone: the same line stays, not one drawn anew.
      await page.evaluate(() => {
        document.querySelector('p.updated')?.setAttribute('data-first', '');
      });
      expect(await engine('glacier')).toBe(true);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme')))
        .toBe('glacier');
      await expect(page.locator('p.updated[data-first]')).toHaveCount(1);
      // Snowball sets the key and the update time in its own face, narrower than Geist; Aurora,
      // and Midnight after it, in Geist again: each drawn anew in it.
      for (const id of ['snowball', 'aurora', 'snowball', null]) {
        expect(await engine(id)).toBe(true);
        await expect
          .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme')))
          .toBe(id);
        await page.waitForTimeout(1200);
        await expect(page.locator('ul.legend .count')).toHaveCount(2);
        await expect(page.locator('p.updated')).toBeVisible();
        await expect(page.locator('p.updated[data-first]')).toHaveCount(0);
      }
      expect(await moved()).toEqual(before);
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('what was typed on /snow-day-chance/ is in the field, with what it finds listed', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const { problems } = watch(page);
    await page.goto(`${site}#find=${encodeURIComponent('kansas city')}`);
    await expect(page.locator('input.search-input')).toHaveValue('kansas city');
    await expect(page.locator('[role="option"]')).toHaveCount(2);
    await expect(page).toHaveURL(site);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('search loads the index on first focus, lists results, and a pick takes the map there', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS), and two after it.
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const { problems, requests } = watch(page);
    await page.goto(site);
    await waitForMap(page);
    // The index is asked for once, whenever the service worker takes the page over: a file the
    // page reads before then is kept for the worker as it is read (src/data/files.ts fetchFile).
    const indexRequests = (): string[] => requests.filter((url) => url.includes('search-index'));
    expect(indexRequests()).toEqual([]);

    const input = page.locator('input.search-input');
    await input.click();
    await expect.poll(() => indexRequests().length).toBe(1);
    await input.pressSequentially('kansas city', { delay: 20 });
    const options = page.locator('[role="option"]');
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toContainText('Kansas City');
    await expect(options.nth(0)).toContainText('Missouri');
    // Each kind of result is a group under its heading; the places come first.
    const groups = page.locator('[role="listbox"] > [role="group"]');
    await expect(groups).toHaveCount(1);
    await expect(groups.nth(0)).toHaveAccessibleName(copy.search.sections.city);
    await expect(groups.nth(0).locator('[role="option"]')).toHaveCount(2);
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    await expect(input).toHaveAttribute('aria-controls', 'search-results');

    // The best match is highlighted as the results come; keys move through the list, around
    // its ends; Enter picks, and the map goes to the city.
    await expect(input).toHaveAttribute('aria-activedescendant', 'search-results-0');
    await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
    await input.press('ArrowDown');
    await expect(input).toHaveAttribute('aria-activedescendant', 'search-results-1');
    await expect(options.nth(0)).toHaveAttribute('aria-selected', 'false');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    await input.press('ArrowDown');
    await expect(input).toHaveAttribute('aria-activedescendant', 'search-results-0');
    await input.press('ArrowUp');
    await input.press('ArrowUp');
    await expect(input).toHaveAttribute('aria-activedescendant', 'search-results-0');
    await input.press('Enter');
    await expect(input).toHaveValue('Kansas City');
    await expect(page.locator('[role="listbox"]')).toHaveCount(0);
    await expectMapNear(page, 39.125155, -94.550313, 11);

    // A ZIP code opens as a selection of its own.
    await input.click();
    await input.fill('');
    await input.pressSequentially('64113', { delay: 20 });
    await expect(options).toHaveCount(1);
    await expect(groups.nth(0)).toHaveAccessibleName(copy.search.sections.zip);
    await options.nth(0).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('64113');
    await expectMapNear(page, 39.01414, -94.595493, 12);

    // The school: its link, and the map at street level on it.
    await input.click();
    await input.fill('');
    await input.pressSequentially('wrenwood', { delay: 20 });
    await expect(options).toHaveCount(1);
    // The directory writes this name in capitals; it shows in title case.
    await expect(options.nth(0)).toContainText('The Wrenwood Hill School - Foxmere Campus');
    await expect(options.nth(0).locator('b')).toHaveText('Wrenwood');
    await expect(groups.nth(0)).toHaveAccessibleName(copy.search.sections.school);
    await options.nth(0).click();
    await expect(input).toHaveValue('The Wrenwood Hill School - Foxmere Campus');
    await expect.poll(() => addressOf(page.url()).get('school')).toBe(WRENWOOD_HILL);
    await expectMapNear(page, 39.033929, -94.580311, 15);

    // Text that matches nothing says so, plainly.
    await input.click();
    await input.fill('');
    await input.pressSequentially('qqqzzx', { delay: 20 });
    await expect(page.locator('.results')).toHaveText(copy.search.noResults);
    await expect(page.locator('[role="status"]')).toHaveText(copy.search.noResults);
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    // Escape hides it and keeps the text; a second Escape clears the field.
    await input.press('Escape');
    await expect(page.locator('.results')).toHaveCount(0);
    await expect(page.locator('[role="status"]')).toHaveText('');
    await expect(input).toHaveValue('qqqzzx');
    await expect(input).toBeFocused();
    await input.press('Escape');
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    expect(indexRequests()).toHaveLength(1);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the first Escape hides the list and keeps the text; the second clears it', async ({
    browser,
  }) => {
    for (const options of [
      { viewport: { width: 1440, height: 900 } },
      // A phone, as Chrome on Android sees the page: touch, mobile viewport.
      devices['Pixel 7'],
    ]) {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const { problems } = watch(page);
      await page.goto(site);
      await waitForMap(page);
      const input = page.locator('input.search-input');
      const listed = page.locator('[role="option"]');
      const typeInto = async (text: string): Promise<void> => {
        await input.click();
        await input.fill('');
        await input.pressSequentially(text, { delay: 20 });
      };

      await typeInto('kansas city');
      await expect(listed).toHaveCount(2);
      const url = page.url();
      await input.press('Escape');
      await expect(listed).toHaveCount(0);
      await expect(input).toHaveValue('kansas city');
      await expect(input).toHaveAttribute('aria-expanded', 'false');
      await expect(input).toBeFocused();
      // Down brings the list back as it was; Escape hides it again, and the text stays.
      await input.press('ArrowDown');
      await expect(listed).toHaveCount(2);
      await expect(input).toHaveAttribute('aria-expanded', 'true');
      await input.press('Escape');
      await expect(listed).toHaveCount(0);
      await expect(input).toHaveValue('kansas city');
      // Nothing was picked: the address and the history are as they were.
      expect(page.url()).toBe(url);
      // The second Escape clears the field, and focus stays in it.
      await input.press('Escape');
      await expect(input).toHaveValue('');
      await expect(input).toBeFocused();

      // After a pick, coming back to the field lists its results again; Escape keeps the text.
      await typeInto('64113');
      await expect(listed).toHaveCount(1);
      await listed.first().click();
      await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('64113');
      await expect(input).not.toBeFocused();
      const picked = await input.inputValue();
      expect(picked).toContain('64113');
      await input.click();
      await expect(listed).toHaveCount(1);
      await input.press('Escape');
      await expect(listed).toHaveCount(0);
      await expect(input).toHaveValue(picked);
      // Leaving the field and coming back shows the results Escape hid.
      await input.blur();
      await input.click();
      await expect(listed).toHaveCount(1);
      await input.press('Escape');
      await input.press('Escape');
      await expect(input).toHaveValue('');
      expect(new URL(page.url()).searchParams.get('zip')).toBe('64113');
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('each pick is a step: Back goes from a city to the ZIP code before it, then to the start', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS), and more after it.
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const { problems } = watch(page);
    await page.goto(site);
    await waitForMap(page);
    const start = await mapView(page);
    const entries = await page.evaluate(() => history.length);
    const search = (): URLSearchParams => addressOf(page.url());

    const input = page.locator('input.search-input');
    const options = page.locator('[role="option"]');
    const pickFirst = async (text: string): Promise<void> => {
      await input.click();
      await input.fill('');
      await input.pressSequentially(text, { delay: 20 });
      await expect(options.first()).toBeVisible();
      await options.first().click();
    };

    await pickFirst('64113');
    await expect.poll(() => search().get('zip')).toBe('64113');
    await expectMapNear(page, 39.01414, -94.595493, 12);
    await pickFirst('kansas city');
    await expect.poll(() => search().get('zip')).toBeNull();
    await expectMapNear(page, 39.125155, -94.550313, 11);
    expect(search().get('at')).toBe('39.1252,-94.5503,11');
    expect(await page.evaluate(() => history.length)).toBe(entries + 2);

    await expect(input).toHaveValue('Kansas City');

    // Back: the ZIP code again, where it was, and the field no longer names the city.
    await page.goBack();
    await expect.poll(() => search().get('zip')).toBe('64113');
    await expectMapNear(page, 39.0141, -94.5955, 12);
    await expect(input).toHaveValue('');
    // Back again: the start, still in the app.
    await page.goBack();
    await expect.poll(() => page.url()).toBe(site);
    await expectMapNear(page, start.lat, start.lon, start.zoom);
    // Forward twice: the city.
    await page.goForward();
    await expect.poll(() => search().get('zip')).toBe('64113');
    await page.goForward();
    await expect.poll(() => search().get('at')).toBe('39.1252,-94.5503,11');
    await expectMapNear(page, 39.1252, -94.5503, 11);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('a link to a school, or the pinned school, opens there', async ({ browser }) => {
    // Two pages' first frames of streets.
    test.setTimeout(240_000);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const { problems } = watch(page);
    await page.goto(`${site}?school=291640000557`);
    await waitForMap(page);
    await expectMapNear(page, 39.013304, -94.592692, 15);
    await expect.poll(() => viewAt(page)).not.toBeNull();

    await page.addInitScript(
      ([key, school]) => {
        localStorage.setItem(key, JSON.stringify({ v: 1, school }));
      },
      [PIN_KEY, WRENWOOD_HILL] as const,
    );
    await page.goto(site);
    await waitForMap(page);
    await expectMapNear(page, 39.033929, -94.580311, 15);
    expect(addressOf(page.url()).get('school')).toBe(WRENWOOD_HILL);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('a linked school and the pinned one open straight at their view, no flight on the way; with reduced motion, no settle either', async ({
    browser,
  }) => {
    // Four pages' first frames of streets.
    test.setTimeout(240_000);
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        reducedMotion,
      });
      // Every zoom the map is at, from the moment the page hands it over: its first jump comes
      // after that, so no move is missed however late the page's next frame is.
      await context.addInitScript(() => {
        const zooms: number[] = [];
        Object.assign(window, { snowlightZooms: zooms });
        let handed: Window['snowlightMap'];
        Object.defineProperty(window, 'snowlightMap', {
          configurable: true,
          get: () => handed,
          set: (map: Window['snowlightMap']) => {
            handed = map;
            if (map === undefined) return;
            zooms.push(map.getZoom());
            map.on('move', () => zooms.push(map.getZoom()));
          },
        });
      });
      const page = await context.newPage();
      const { problems } = watch(page);
      const zooms = (): Promise<number[]> =>
        page.evaluate(() => (window as unknown as { snowlightZooms: number[] }).snowlightZooms);
      const opensStraight = async (final: number): Promise<void> => {
        const after = await zooms();
        // Made where it is first shown, then only the settle in: never the country, no zoom of a
        // flight's way in, no stop, and never out again.
        const from = reducedMotion === 'reduce' ? final : final - OPEN_SETTLE_ZOOM;
        expect(after.length).toBeGreaterThan(0);
        for (const zoom of after) {
          expect(zoom).toBeGreaterThanOrEqual(from - 1e-3);
          expect(zoom).toBeLessThanOrEqual(final + 1e-3);
        }
        for (let i = 1; i < after.length; i++) {
          expect(after[i]).toBeGreaterThanOrEqual((after[i - 1] ?? 0) - 1e-6);
        }
        await expect(page.locator('aside.detail h2')).not.toHaveText('');
      };

      await page.goto(`${site}?school=291640000557`);
      await waitForMap(page);
      await expectMapNear(page, 39.013304, -94.592692, 15);
      await expect.poll(() => viewAt(page)).not.toBeNull();
      await opensStraight(15);

      await page.addInitScript(
        ([key, school]) => {
          localStorage.setItem(key, JSON.stringify({ v: 1, school }));
        },
        [PIN_KEY, WRENWOOD_HILL] as const,
      );
      await page.goto(site);
      await waitForMap(page);
      await expectMapNear(page, 39.033929, -94.580311, 15);
      await opensStraight(15);
      await expect(page.locator('aside.detail h2')).toHaveText(
        'The Wrenwood Hill SchoolFoxmere Campus',
      );
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('a picked school lands in its panel: its day from the live file, what it is, pin, share and close', async ({
    browser,
  }) => {
    // Two first flights into streets, one a page (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'America/Chicago',
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();
    // Its calendar alone: the flights below and the share button's timer run in real time.
    await fixDate(page, SYNTHETIC_NOW);
    const { problems } = watch(page);
    await page.goto(site);
    await waitForMap(page);
    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('wrenwood', { delay: 20 });
    await page.locator('[role="option"]').first().click();

    const panel = page.locator('aside.detail');
    // The panel comes as that flight starts, while its first frames of streets hold the page.
    await expect(panel).toHaveAccessibleName(copy.detail.label, { timeout: FIRST_FLIGHT_MS });
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('.kind')).toHaveText(`${copy.detail.privateSchool} · PK–12`, {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('.place')).toHaveText('Kansas City, MO · Jackson County');
    // SYNTHETIC statuses: delayed today, as the made-up live file says, and nothing made up here.
    await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.delayed.today]);
    await expect(panel.locator('.status .line-detail')).toHaveText(format.delay(120, null) ?? '');
    await expect(panel.locator('.status .line-note')).toHaveText(
      `${copy.reason.ice} · ${format.posted(new Date('2026-01-12T12:02:00Z'), 'America/Chicago', SYNTHETIC_NOW)}`,
    );
    await expect(panel.locator('.status .glyph.is-delayed')).toHaveCount(1);
    // The made-up chances file gives Wrenwood Hill no entry of its own: there is no chance card.
    await expect(panel.locator('.outlook')).toHaveCount(0);
    await expect(panel.locator('.chance')).toHaveCount(0);
    await expect(panel.locator('.fact dt')).toHaveText([
      copy.detail.students,
      copy.detail.address,
      copy.detail.phone,
    ]);
    await expect(panel.locator('.fact a')).toHaveAttribute('href', 'tel:+18165550142');
    // The school nearest it, keyed with its status today (SYNTHETIC: closed).
    await expect(panel.locator('.near-name')).toHaveText(['Border Star Montessori']);
    await expect(panel.locator('.near-distance')).toHaveText([format.miles(2530)]);
    await expect(panel.locator('.near .glyph.is-closed')).toHaveCount(1);
    // After a pick the panel has the focus.
    await expect(panel).toBeFocused();
    // The map lands on the school: the share button's timer below then runs on a page at rest.
    await expectMapNear(page, 39.033929, -94.580311, 15);

    const [pin, share] = [panel.locator('.action').nth(0), panel.locator('.action').nth(1)];
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(pin).toHaveText(copy.pin.mySchool);
    expect(await page.evaluate((key) => localStorage.getItem(key), PIN_KEY)).toBe(
      JSON.stringify({ v: 1, school: WRENWOOD_HILL }),
    );
    // Share opens its options; Copy link copies the link, and says so for a moment.
    await share.click();
    await expect(share).toHaveAttribute('aria-expanded', 'true');
    const copyLink = panel.locator('.option[data-link]');
    await settleMap(page);
    const copied = await sayings(copyLink, copy.share.copied, COPIED_MS + 1000);
    await copyLink.click();
    // Copy link, Copied, and Copy link again once the button's own time is up.
    await expect
      .poll(async () => (await copied()).said)
      .toEqual([shareCopy.copyLink, copy.share.copied, shareCopy.copyLink]);
    const shown = await copied();
    expect(shown.late).toBe(false);
    expect(shown.stayed).toBeGreaterThan(READABLE_MS);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      `${site}${WRENWOOD_PAGE}`,
    );
    // The address bar has it too, the school picked from the search.
    expect(page.url()).toBe(`${site}${WRENWOOD_PAGE}`);

    // Escape closes it: the school leaves the address.
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    expect(addressOf(page.url()).get('school')).toBeNull();

    // A link to a public school opens its panel too: closed today, with its district.
    await page.goto(`${site}?school=291640000557`);
    await expect(panel.locator('h2')).toHaveText('Border Star Montessori', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.closed.today]);
    await expect(panel.locator('.status .glyph.is-closed')).toHaveCount(1);
    await expect(panel.locator('.fact dt').first()).toHaveText(copy.detail.district);
    await expect(panel.locator('.fact dd').first()).toHaveText('Kansas City 33');
    // It lands there first, as a link does: the nearby school below is picked from its streets.
    await expectMapNear(page, 39.013304, -94.592692, 15);
    // Its nearest school opens from the list: the map goes there, and its panel takes this one's place.
    await panel.locator('.near').first().click();
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
    await expect.poll(() => addressOf(page.url()).get('school')).toBe(WRENWOOD_HILL);
    // The new panel takes the focus, as after a pick in search.
    await expect(panel).toBeFocused();
    await expectMapNear(page, 39.033929, -94.580311, 15);
    await panel.locator('.close').click();
    await expect(panel).toHaveCount(0);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('share cards on a computer: Story and Post save their PNG at its size and copy the link', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'America/Chicago',
      permissions: ['clipboard-read', 'clipboard-write'],
      acceptDownloads: true,
    });
    const page = await context.newPage();
    await fixDate(page, SYNTHETIC_NOW);
    const card = await cardCode();
    const { fontOf, offsets } = card;
    const { problems, requests } = watch(page);
    await page.goto(`${site}?school=${BORDER_STAR_ID}`);
    const panel = page.locator('aside.detail');
    await expect(panel.locator('h2')).toHaveText('Border Star Montessori', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.closed.today]);
    // The cards' code is not loaded until Share is pressed.
    expect(requests.filter((url) => /share-cards?-[\w-]+\.js/.test(url))).toEqual([]);
    const share = panel.locator('.action').nth(1);
    await share.click();
    const options = panel.locator('.option');
    await expect(options).toHaveText([shareCopy.story, shareCopy.post, shareCopy.copyLink]);
    await expect.poll(() => requests.some((url) => /share-cards?-[\w-]+\.js/.test(url))).toBe(true);

    for (const [kind, size] of [
      ['story', { width: 1080, height: 1920 }],
      ['post', { width: 1080, height: 1350 }],
    ] as const) {
      await page.evaluate(() => navigator.clipboard.writeText(''));
      const button = panel.locator(`.option[data-card="${kind}"]`);
      const saved = await sayings(button, shareCopy.saved, COPIED_MS + 1000);
      const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
      // The button says so for COPIED_MS from the save on (DetailPanel.svelte), and it says so
      // only once the link is copied.
      await expect.poll(async () => (await saved()).said).toContain(shareCopy.saved);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        `${site}${BORDER_STAR_PAGE}`,
      );
      expect(download.suggestedFilename()).toBe(`snowlight-291640000557-${kind}.png`);
      const png = readFileSync(await download.path());
      // A PNG's signature, then its header's width and height.
      expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
      expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual(size);
      // The school is closed today: the Closed poster, in the real face, inside its measure.
      await expectPoster(png, card, 'closed');
      // The words stay long enough to read, then go.
      await expect.poll(async () => (await saved()).stayed).not.toBeNull();
      const shown = await saved();
      expect(shown.late).toBe(false);
      expect(shown.stayed).toBeGreaterThan(READABLE_MS);
    }

    // The cards' code is its own small file, and none of it is in the page's first script.
    const chunk = requests.find((url) => /share-cards?-[\w-]+\.js/.test(url)) ?? '';
    const cards = await (await page.request.get(chunk)).text();
    expect(cards.length).toBeGreaterThan(5_000);
    expect(cards.length).toBeLessThan(20_000);
    expect(cards).toContain('1791dc');
    const first = await page.evaluate(
      () => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '',
    );
    expect(first).toMatch(/\/assets\/index-[\w-]+\.js$/);
    const script = await (await page.request.get(first)).text();
    expect(script.length).toBeGreaterThan(10_000);
    expect(script).not.toContain('1791dc');

    // The card's layout counts on Geist's cap height (0.71) and descender (0.17): the face the
    // page has, at the card's boldest weight, measures so.
    const face700 = fontOf(1000, 700);
    const metrics = await page.evaluate(async (font) => {
      await document.fonts.load(font, 'Hgjpqy');
      const ctx = document.createElement('canvas').getContext('2d');
      if (ctx === null) throw new Error('no 2D canvas');
      ctx.font = font;
      return {
        loaded: document.fonts.check(font, 'Hgjpqy'),
        cap: ctx.measureText('H').actualBoundingBoxAscent / 1000,
        descender: ctx.measureText('gjpqy').actualBoundingBoxDescent / 1000,
      };
    }, face700);
    expect(metrics.loaded).toBe(true);
    expect(metrics.cap).toBeGreaterThanOrEqual(0.7);
    expect(metrics.cap).toBeLessThanOrEqual(0.73);
    expect(metrics.descender).toBeGreaterThanOrEqual(0.155);
    expect(metrics.descender).toBeLessThanOrEqual(0.185);

    // The card draws each letter itself, at the places offsets() works out from the face's
    // measures. With no tracking those are the browser's own: a line drawn letter by letter
    // in the page, from the page's measures of each prefix and each letter, is the line one
    // fillText draws, kerns and all, at 150 pixels, with the face read from the page at that
    // same size (this suite's Chromium fits a web font's advances to whole pixels at each size,
    // so the measures are taken where the line is drawn).
    const line = 'Tuesday, Jan 13';
    const letters = Array.from(line);
    const texts = [
      ...new Set([...letters.map((_, n) => letters.slice(0, n + 1).join('')), ...letters]),
    ];
    const measured = await page.evaluate(
      ([font, all]) => {
        const ctx = document.createElement('canvas').getContext('2d');
        if (ctx === null) throw new Error('no 2D canvas');
        ctx.font = font;
        return all.map((text): [string, number, number, number] => {
          const box = ctx.measureText(text);
          return [text, box.width, box.actualBoundingBoxLeft, box.actualBoundingBoxRight];
        });
      },
      [fontOf(150, 700), texts] as const,
    );
    const boxes = new Map(
      measured.map(([text, advance, left, right]) => [text, { advance, left, right }]),
    );
    const face: Face = (text, weight) => {
      const box = boxes.get(text);
      if (box === undefined || weight !== 700) throw new Error(`not measured: ${text}`);
      return box;
    };
    const places = offsets(face, line, 700, 0, 0);
    expect(places).toHaveLength(letters.length);
    // "Tu" is kerned in Geist: the "u" starts nearer the "T" than the "T" alone is wide.
    expect(places[1] ?? 0).toBeLessThan((boxes.get('T')?.advance ?? 0) - 1);
    // The whole line sits inside the canvas it is drawn on.
    expect(40 + (boxes.get(line)?.right ?? Infinity)).toBeLessThan(1760);
    const drawn = await page.evaluate(
      ([font, text, at]) => {
        const draw = (each: boolean): Uint8ClampedArray => {
          const canvas = document.createElement('canvas');
          canvas.width = 1800;
          canvas.height = 300;
          const ctx = canvas.getContext('2d');
          if (ctx === null) throw new Error('no 2D canvas');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 1800, 300);
          ctx.fillStyle = '#000000';
          ctx.font = font;
          ctx.textBaseline = 'alphabetic';
          if (each) {
            Array.from(text).forEach((letter, n) => {
              ctx.fillText(letter, 40 + (at[n] ?? 0), 220);
            });
          } else ctx.fillText(text, 40, 220);
          return ctx.getImageData(0, 0, 1800, 300).data;
        };
        const byLetter = draw(true);
        const whole = draw(false);
        let worst = 0;
        let inked = 0;
        for (let n = 0; n < whole.length; n += 4) {
          worst = Math.max(worst, Math.abs((byLetter[n] ?? 0) - (whole[n] ?? 0)));
          if ((whole[n] ?? 255) < 128) inked++;
        }
        return { worst, inked };
      },
      [fontOf(150, 700), line, places] as const,
    );
    expect(drawn.inked).toBeGreaterThan(20_000);
    expect(drawn.worst).toBeLessThanOrEqual(32);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('share cards on a phone: the share sheet gets the Story’s PNG, its words and the link, made in under 500 ms at a quarter of the CPU', async ({
    browser,
  }) => {
    test.setTimeout(300_000);
    /** A phone that has never opened the site, its share sheet stubbed. */
    const openPhone = async (): Promise<{ context: BrowserContext; page: Page } & Watch> => {
      const context = await browser.newContext({
        ...devices['Pixel 7'],
        timezoneId: 'America/Chicago',
      });
      const page = await context.newPage();
      await fixDate(page, SYNTHETIC_NOW);
      // The phone's share sheet, stubbed: what it is handed, and the image's own size.
      await page.addInitScript(() => {
        const shared: unknown[] = [];
        Object.assign(window, { __shared: shared });
        Object.defineProperty(navigator, 'canShare', {
          configurable: true,
          value: (data: ShareData) => (data.files ?? []).every((file) => file.type === 'image/png'),
        });
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: async (data: ShareData) => {
            const files = await Promise.all(
              (data.files ?? []).map(async (file) => {
                const bitmap = await createImageBitmap(file);
                return {
                  name: file.name,
                  type: file.type,
                  width: bitmap.width,
                  height: bitmap.height,
                };
              }),
            );
            shared.push({ title: data.title, text: data.text, url: data.url, files });
          },
        });
      });
      return { context, page, ...watch(page) };
    };
    // One make times the runner as much as the page: a shared machine runs a third slower from
    // one run to the next, and slower again while the test beside this one draws its map in
    // software. So the cards are made several times, each on a phone that has never opened the
    // site, as a first press of Share finds it; the reference picture is timed beside each, and
    // each Story's time is read as the mid phone's: scaled by how the reference picture fared
    // beside it, on the same phone, against its time on the machine the 500 ms was set on. The
    // median of those is held to the 500 ms, so what slowed one phone counts against it alone.
    // Both are read by the page's own time (ownTimes): a busy machine takes the page's processor
    // away for hundreds of milliseconds during one of them and not the other, and the picture,
    // made a moment later, then says nothing of what the card lost.
    const makes: {
      story: number;
      post: number;
      references: number[];
      own: { story: number; references: number[] };
    }[] = [];
    let phone = await openPhone();
    for (;;) {
      const { context, page } = phone;
      const panel = page.locator('aside.detail');
      await page.goto(`${site}?school=${WRENWOOD_HILL}`);
      await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
        timeout: FIRST_FLIGHT_MS,
      });
      await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.delayed.today]);
      // The page at rest (the map landed on the school), so the time is the card's own.
      await waitForMap(page);
      let last = '';
      await expect
        .poll(
          async () => {
            const now = JSON.stringify(await mapView(page));
            const still = now === last;
            last = now;
            return still;
          },
          { timeout: FIRST_FLIGHT_MS, intervals: [1000] },
        )
        .toBe(true);
      /** The cards' times on the page's performance timeline, by card. */
      const cardTimes = (): Promise<Record<string, number>> =>
        page.evaluate(() =>
          Object.fromEntries(
            performance
              .getEntriesByType('measure')
              .filter((entry) => entry.name.startsWith('share-card '))
              .map((entry) => [entry.name.slice('share-card '.length), entry.duration]),
          ),
        );
      // Share is pressed by a finger's own touch, and the page then left alone until it has made
      // the Story, as it is while it makes the reference picture. A press by Playwright here puts
      // its scripts, and with a trace kept its copies of the whole page, among the page's own
      // work: up to a third of a Story's time on a busy machine was the test's.
      const share = panel.locator('.action').nth(1);
      await share.scrollIntoViewIfNeeded();
      const button = await share.boundingBox();
      if (button === null) throw new Error('no Share button on the screen');
      await page.evaluate(() => {
        const made = new Promise<void>((resolve) => {
          new PerformanceObserver((list, observer) => {
            if (list.getEntriesByName('share-card story').length === 0) return;
            observer.disconnect();
            resolve();
          }).observe({ type: 'measure' });
        });
        Object.assign(window, { __storyMade: () => made });
      });
      await browser.startTracing(page, { categories: OWN_TIME_TRACE });
      // A mid phone: the CPU at a quarter of its speed while the cards are made.
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: button.x + button.width / 2, y: button.y + button.height / 2 }],
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.evaluate(() =>
        (window as unknown as { __storyMade: () => Promise<void> }).__storyMade(),
      );
      await panel.locator('.option[data-card="story"]').click();
      await expect
        .poll(() =>
          page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length),
        )
        .toBe(1);
      // The Post is made after the Story; the reference picture after both, the page at rest.
      await expect.poll(async () => Object.keys(await cardTimes())).toEqual(['story', 'post']);
      const { story = Infinity, post = Infinity } = await cardTimes();
      const references: number[] = [];
      for (let sample = 0; sample < REFERENCE_SAMPLES; sample++) {
        references.push(await page.evaluate(referencePicture, REFERENCE_MEASURE));
      }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      const own = ownTimes(await browser.stopTracing());
      const ownReferences = own.get(REFERENCE_MEASURE) ?? [];
      expect(ownReferences).toHaveLength(REFERENCE_SAMPLES);
      makes.push({
        story,
        post,
        references,
        own: { story: own.get('share-card story')?.[0] ?? Infinity, references: ownReferences },
      });
      // The last phone stays open: what its sheet was handed is read below.
      if (makes.length === CARD_MAKES) break;
      expect(phone.problems).toEqual([]);
      await context.close();
      phone = await openPhone();
    }
    const { context, page, problems } = phone;
    const panel = page.locator('aside.detail');
    const ms = (times: number[]): string => times.map((time) => time.toFixed(0)).join(', ');
    const median = (times: number[]): number =>
      [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? Infinity;
    const stories = makes.map((make) => make.story);
    const onMidPhone = median(
      makes.map(({ own }) => (own.story * REFERENCE_MS) / median(own.references)),
    );
    test.info().annotations.push({
      type: 'share card ms (CPU / 4)',
      description: JSON.stringify({ onMidPhone, makes }),
    });
    console.warn(
      `share card story on a mid phone: ${onMidPhone.toFixed(0)} ms; by the page's own time, in turn: story ${ms(makes.map(({ own }) => own.story))}; reference picture ${ms(makes.flatMap(({ own }) => own.references))}; on the clock: story ${ms(stories)}; post ${ms(makes.map((make) => make.post))}; reference picture ${ms(makes.flatMap((make) => make.references))}`,
    );
    expect(onMidPhone).toBeLessThan(500);
    const [sheet] = (await page.evaluate(
      () => (window as unknown as { __shared: unknown[] }).__shared,
    )) as {
      title: string;
      text: string;
      url: string;
      files: { name: string; type: string; width: number; height: number }[];
    }[];
    expect(sheet?.url).toBe(`${site}${WRENWOOD_PAGE}`);
    expect(sheet?.title).toBe('The Wrenwood Hill School');
    expect(sheet?.files).toEqual([
      {
        name: `snowlight-${WRENWOOD_HILL}-story.png`,
        type: 'image/png',
        width: 1080,
        height: 1920,
      },
    ]);
    // Its words are the panel's, short for a message: the school, the status, the day it is
    // for and its times, as of when; the reason and the rest stay on the card's face. The made-up
    // chances file gives Wrenwood Hill no clock of its own: as of when on the viewer's, named.
    expect(sheet?.text).toBe(
      `The Wrenwood Hill School · Foxmere Campus: ${copy.statusLine.delayed.today} · Monday, Jan 12 · ${format.delay(120, null) ?? ''}. As of ${format.time(new Date('2026-01-12T12:42:00Z'), 'America/Chicago')}\u00a0CT.`,
    );
    expect(sheet?.text).not.toContain(copy.detail.posted);
    // Nothing saved, nothing said on the button: the sheet took it.
    await expect(panel.locator('.option[data-card="story"]')).toHaveText(shareCopy.story);
    // The link alone, through the same sheet, as Share gave it before the cards.
    const link = panel.locator('.option[data-link]');
    await expect(link).toHaveText(shareCopy.shareLink);
    await link.click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length),
      )
      .toBe(2);
    const [, linkSheet] = (await page.evaluate(
      () => (window as unknown as { __shared: unknown[] }).__shared,
    )) as { title: string; url: string; files: unknown[] }[];
    expect(linkSheet).toMatchObject({
      title: 'The Wrenwood Hill School',
      url: `${site}${WRENWOOD_PAGE}`,
      files: [],
    });
    expect(problems).toEqual([]);
    await context.close();
  });

  test('share cards before the school’s clock is read: the card is made, as of when on the viewer’s clock, named', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      ...devices['Pixel 7'],
      timezoneId: 'America/New_York',
      // The predictions file comes from the route below, not a worker's cache.
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, SYNTHETIC_NOW);
    await page.addInitScript(() => {
      const shared: unknown[] = [];
      Object.assign(window, { __shared: shared });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (data: ShareData) => {
          shared.push({ text: data.text, files: (data.files ?? []).length });
          return Promise.resolve();
        },
      });
    });
    const { problems } = watch(page);
    // The predictions file refused, as in a predictions outage or a failed fetch: the school's
    // clock cannot be read (UNREAD_ZONE), and its panel still says its status.
    let refused = 0;
    await page.route('**/data/predictions/latest.json*', async (route) => {
      refused++;
      await route.abort();
    });
    await page.goto(`${site}?school=${WRENWOOD_HILL}`);
    const panel = page.locator('aside.detail');
    await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.delayed.today], {
      timeout: FIRST_FLIGHT_MS,
    });
    await panel.locator('.action').nth(1).click();
    await expect(panel.locator('.option')).toHaveText([
      shareCopy.story,
      shareCopy.post,
      shareCopy.shareLink,
    ]);
    await panel.locator('.option[data-card="post"]').click();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length),
      )
      .toBe(1);
    const [sheet] = (await page.evaluate(
      () => (window as unknown as { __shared: unknown[] }).__shared,
    )) as { text: string; files: number }[];
    expect(sheet?.files).toBe(1);
    // 6:42 AM in Kansas City, told on the viewer's clock and named: a true time either way.
    expect(sheet?.text).toContain(`${copy.statusLine.delayed.today} · Monday, Jan 12`);
    expect(sheet?.text).toMatch(/ As of 7:42\u00a0AM\u00a0ET\.$/u);
    expect(refused).toBeGreaterThan(0);
    // The refused file's own failures, and nothing else.
    const refusal = (line: string): boolean =>
      line.includes('/data/predictions/latest.json') ||
      line === 'console.error: Failed to load resource: net::ERR_FAILED';
    expect(problems.filter((line) => !refusal(line))).toEqual([]);
    expect(problems.filter(refusal).length).toBeLessThanOrEqual(refused * 2);
    await context.close();
  });

  test('the chance section, the night before: the chance first, the evening, the night, and how it adds up', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: ZONE,
      // The evening's live file comes from the route below, not a worker's cache.
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, EVENING);
    const { problems } = watch(page);
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: syntheticEveningClosings() }),
    );
    await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
    const panel = page.locator('aside.detail');
    const section = panel.locator('.chance');
    await expect(panel.locator('h2')).toHaveText('Shawnee Mission East High');

    // The chance is the headline, for Tuesday, with what moved it.
    await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
    await expect(section.locator('.meaning')).toContainText(chanceFormat.chanceOn('2026-01-13'));
    await expect(section.locator('.change')).toHaveText(
      chanceFormat.moved({
        previous: 0.41,
        current: 0.64,
        at: new Date('2026-01-12T23:00:00Z'),
        now: EVENING,
        zones: { school: ZONE, viewer: ZONE },
      }) ?? '',
    );
    // No status is posted for this school yet: none above the chance.
    await expect(section.locator('.status')).toHaveCount(0);

    // The districts next door that canceled, from the live file; when this one announces is
    // the chart's to say.
    // (Their names come with the directory, once the map around the school is drawn.)
    await expect(section.locator('.moment')).toHaveText(
      [
        `${format.time(new Date('2026-01-13T02:41:00Z'), ZONE)} Blue Valley canceled Tuesday`,
        `${format.time(new Date('2026-01-13T02:52:00Z'), ZONE)} Olathe canceled Tuesday`,
      ],
      { timeout: 30_000 },
    );
    // Each with a filled dot in the map's blue for closed, between the gray time and the words,
    // and a dotted rail from the first dot down to the second.
    const marks = await section.locator('.moment').evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = (selector: string) => {
          const found = node.querySelector(selector);
          if (found === null) return null;
          const { x, y, width, height } = found.getBoundingClientRect();
          return { x, y, width, height };
        };
        const mark = node.querySelector('.mark');
        return {
          fill: mark === null ? null : getComputedStyle(mark).backgroundColor,
          mark: box('.mark'),
          time: box('.label'),
          words: box('.m-text'),
          link: box('.link'),
        };
      }),
    );
    expect(marks.map(({ fill }) => fill)).toEqual(['rgb(127, 212, 255)', 'rgb(127, 212, 255)']);
    for (const { mark, time, words } of marks) {
      if (mark === null || time === null || words === null) throw new Error('no marker');
      expect(mark.width).toBeCloseTo(8, 0);
      expect(time.x + time.width).toBeLessThan(mark.x);
      expect(mark.x + mark.width).toBeLessThan(words.x);
    }
    const [first, second] = marks;
    if (first === undefined || second === undefined) throw new Error('no rows');
    if (first.link === null || first.mark === null || second.mark === null) {
      throw new Error('no rail');
    }
    expect(second.link).toBeNull();
    expect(first.link.y).toBeGreaterThan(first.mark.y + first.mark.height);
    expect(first.link.y + first.link.height).toBeLessThan(second.mark.y);

    // The chart: a bar an hour, the heaviest lit, the buses and the range at their hour; over
    // it the two dashed lines' words, the answer first, and under it the lit bars' key row.
    const chart = section.locator('.chart');
    const zones = { school: ZONE, viewer: ZONE };
    await expect(chart.locator('figcaption')).toHaveText(chanceCopy.snowTitle);
    await expect(chart.locator('.col')).toHaveCount(11);
    // The heaviest snow, 2 to 5 AM, is the 3, 4 and 5 AM bars' growth: three lit.
    await expect(chart.locator('.col.is-lit')).toHaveCount(3);
    await expect(chart.locator('.range')).toHaveCount(1);
    await expect(chart.locator('.line')).toHaveCount(2);
    const buses = chanceFormat.busesKey(
      chanceFormat.inches(6, 9),
      new Date('2026-01-13T13:00:00Z'),
      zones,
    );
    await expect(chart.locator('.words')).toHaveText([
      `${buses.value}${buses.rest}`,
      chanceFormat.announcesKey(new Date('2026-01-13T11:30:00Z'), zones, EVENING),
    ]);
    await expect(chart.locator('.words .value')).toHaveText(chanceFormat.inches(6, 9));
    await expect(chart.locator('.key .row')).toHaveText([
      chanceFormat.heaviestKey(
        new Date('2026-01-13T08:00:00Z'),
        new Date('2026-01-13T11:00:00Z'),
        zones,
      ),
    ]);
    // The 460 px panel has room for the heaviest snow's end, 5 AM, under its last lit bar.
    await expect(chart.locator('.time')).toHaveText([
      chanceCopy.now,
      ...['2026-01-13T05:00:00Z', '2026-01-13T11:00:00Z', '2026-01-13T13:00:00Z'].map((iso) =>
        chanceFormat.clock(new Date(iso), zones),
      ),
    ]);
    // Laid out, no words meet, none meets a bar or the range, and all are in the panel.
    const boxes = async (selector: string) =>
      (await chart.locator(selector).evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        }),
      )) as { x: number; y: number; width: number; height: number }[];
    const panelBox = await panel.boundingBox();
    if (panelBox === null) throw new Error('no panel');
    const words = [
      ...(await boxes('.time')),
      ...(await boxes('.words')),
      ...(await boxes('.key .row')),
    ];
    words.forEach((box, i) => {
      words.slice(i + 1).forEach((other, j) => {
        expect(overlaps(box, other), `words ${String(i)} and ${String(i + 1 + j)}`).toBe(false);
      });
      expect(box.x).toBeGreaterThanOrEqual(panelBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width);
    });
    const bars = await boxes('.col, .range');
    for (const box of words) {
      for (const bar of bars) expect(overlaps(box, bar)).toBe(false);
    }
    // The 5:30 AM line falls inside the lit 5 AM bar: the bar is painted over it, so where they
    // meet the bar shows, and above the bar the line does.
    await chart.locator('.plot').scrollIntoViewIfNeeded();
    const [announceLine] = await boxes('.line.is-announces');
    const fiveBar = (await boxes('.col.is-lit')).at(-1);
    if (announceLine === undefined || fiveBar === undefined) throw new Error('no line or bar');
    expect(announceLine.x).toBeGreaterThan(fiveBar.x);
    expect(announceLine.x).toBeLessThan(fiveBar.x + fiveBar.width);
    // What is drawn at a point, topmost first: the bar's own class, or the line's.
    const stackAt = async (x: number, y: number) =>
      page.evaluate(
        ([px, py]) =>
          document
            .elementsFromPoint(px ?? 0, py ?? 0)
            .map((node) =>
              node.classList.contains('col')
                ? 'col'
                : node.classList.contains('line')
                  ? 'line'
                  : '',
            )
            .filter((name) => name !== ''),
        [x, y],
      );
    const lineX = announceLine.x + announceLine.width / 2;
    expect(await stackAt(lineX, fiveBar.y + fiveBar.height / 2)).toEqual(['col', 'line']);
    expect(await stackAt(lineX, fiveBar.y - 4)).toEqual(['line']);

    // How it adds up, always open: the base and each reason's points, adding up to the headline.
    await expect(section.locator('.why-title')).toHaveText(chanceFormat.plain.why(64));
    const rows = section.locator('.sum > li');
    await expect(rows).toHaveCount(6);
    // Each reason names itself: its numbers are the chart's, and who canceled is the timeline's.
    // Each line row by its kind of day, then today's sentence under it.
    await expect(rows.nth(1).locator('.name')).toHaveText('Snow');
    await expect(rows.nth(2).locator('.name')).toHaveText('Districts next door');
    await expect(rows.nth(3).locator('.name')).toHaveText('Heaviest snow');
    await expect(rows.nth(1).locator('.says')).toHaveText(
      'The forecast has more snow than most storms. We looked at its last 5 days with 6 inches of snow or more. It closed on 4 of them. So the chance goes up.',
    );
    await expect(rows.nth(2).locator('.says')).toHaveText(
      'Districts next door closed. So the chance goes up.',
    );
    await expect(rows.nth(3).locator('.says')).toHaveText(
      'The heaviest snow falls just before the buses go out. So the chance goes up.',
    );
    // Nothing said twice in the section as it shows.
    const shown = await shownText(section);
    for (const fact of ['6 to 9', '2 to 5', '5:30', 'Blue Valley', 'Olathe', 'announces']) {
      expect(shown.split(fact).length - 1, fact).toBe(1);
    }
    const numbers = (await section.locator('.sum .num').allTextContents()).map((text) =>
      Number(text.replace('−', '-').replace('%', '')),
    );
    expect(numbers.reduce((sum, n) => sum + n, 0)).toBe(64);
    await expect(section.locator('.total')).toHaveText(`${chanceFormat.plain.build.total} 64%`);
    await expect(section.locator('details, [aria-expanded="false"]')).toHaveCount(0);
    await expect(section.locator('.delay')).toHaveText(chanceFormat.delayInstead(0.18));

    // Wider beside the map on a wide screen, so the chart is bigger: 460 px, 420 px, then 368.
    expect(panelBox.width).toBeCloseTo(460, 0);
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect.poll(async () => (await panel.boundingBox())?.width).toBeCloseTo(420, 0);
    await page.setViewportSize({ width: 900, height: 900 });
    await expect.poll(async () => (await panel.boundingBox())?.width).toBeCloseTo(368, 0);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the chance section with the night-before outlook: its line and what it counted add up to the chance', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS), and with SNOWLIGHT_OUTLOOK_SHOTS set, the
    // three nights at a desktop's and a phone's width for the owner to read the words.
    test.setTimeout(480_000);
    const shots = process.env.SNOWLIGHT_OUTLOOK_SHOTS ?? '';
    const layouts = shots === '' ? [{ phone: false }] : [{ phone: false }, { phone: true }];
    for (const { phone } of layouts) {
      const context = await browser.newContext({
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
        timezoneId: ZONE,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await fixDate(page, OUTLOOK_NOW);
      const { problems } = watch(page);
      let night: keyof typeof OUTLOOK_NIGHTS = 'snow';
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: outlookPredictions(night) }),
      );
      // The live file of that evening, so the header's update time is the scene's.
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: outlookClosings() }),
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      for (const [i, name] of (['snow', 'cold', 'fading'] as const).entries()) {
        night = name;
        if (i === 0) {
          await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
        } else {
          await showSchool(page, null);
          await expect(panel).toHaveCount(0);
          await showSchool(page, SHAWNEE_MISSION_EAST);
        }
        const { chance, line } = OUTLOOK_NIGHTS[name];
        await expect(section.locator('.number')).toHaveText(
          `${String(Math.round(chance * 100))}%`,
          {
            timeout: 60_000,
          },
        );
        const rows = section.locator('.sum > li');
        await expect(rows).toHaveCount(2);
        const input = {
          kind: 'outlook' as const,
          points: line.points,
          c0: line.now >= 6 ? (1 as const) : (0 as const),
          heads: line.now % 6,
          forecast:
            'f' in line
              ? {
                  kind: (['snow', 'ice', 'feels'] as const)[line.f[0]],
                  low: line.f[1],
                  high: line.f[2],
                }
              : null,
          like: { low: line.like[0], high: line.like[1], heads: line.like[2] },
          to: line.to,
          share: line.share,
          scope: 'state' as const,
          state: 'KS',
          at: new Date(OUTLOOK_FORECAST_AT),
          generatedAt: OUTLOOK_NOW,
          day: '2026-01-13',
          record: new Date('2026-01-13T11:00:00Z'),
          busTime: new Date('2026-01-13T13:00:00Z'),
        };
        const zones = { school: ZONE, viewer: ZONE };
        const text = chanceFormat.plain.line(input, 'Shawnee Mission', OUTLOOK_NOW, zones);
        await expect(rows.nth(1).locator('p').first()).toHaveText(text);
        if (name === 'snow') {
          // The words themselves, as the owner reads them (spec-f s. 8's first example).
          const S = '\u00a0';
          await expect(rows.nth(1).locator('p').first()).toHaveText(
            `Most of Shawnee Mission’s schools have no winter warning, advisory or watch yet. The forecast has 6 to 9 inches of snow at its schools. That much falls from 6${S}PM Monday to noon Tuesday. We looked at past times like this in Kansas. By 5${S}AM, 3 in 5 had a winter storm warning. So the chance goes up.`,
          );
          await expect(rows.nth(1).locator('.help')).toHaveText(
            'Each time is one district at one hour. The hour is between 7:30 and 10:30 PM the night before. It had no winter warning, advisory or watch for half its schools. Half its schools or more had a forecast of 6 inches of snow or more. Fewer than half had 9 inches or more.',
          );
        }
        await expect(rows.nth(1).locator('.help')).toHaveText(
          chanceFormat.plain.outlookHelp(input, zones),
        );
        await expect(rows.nth(1).locator('.num')).toHaveText(chanceFormat.points(line.points));
        // The sum adds up to the headline.
        const numbers = (await section.locator('.sum .num').allTextContents()).map((found) =>
          Number(found.replace('−', '-').replace('%', '')),
        );
        expect(numbers.reduce((sum, n) => sum + n, 0)).toBe(Math.round(chance * 100));
        // Nothing in the panel scrolls sideways at this width.
        const sideways = await panel.evaluate((node) => node.scrollWidth - node.clientWidth);
        expect(sideways).toBeLessThanOrEqual(0);
        if (shots !== '') {
          await section.locator('.why').scrollIntoViewIfNeeded();
          const file = path.join(shots, `${name}-${phone ? 'phone' : 'desktop'}.png`);
          // On a phone the sheet scrolls inside itself: bring the sum to its top, then the screen.
          if (phone) {
            // Up to full height, so the whole line and what it counted fit on the screen.
            if ((await panel.getAttribute('data-detent')) !== 'full') {
              await panel.locator('.grip').tap();
              await expect(panel).toHaveAttribute('data-detent', 'full');
            }
            await section.locator('.why').evaluate((node) => {
              let box = node.parentElement;
              while (box !== null && box.scrollHeight <= box.clientHeight) box = box.parentElement;
              if (box !== null) {
                const top = node.getBoundingClientRect().top - box.getBoundingClientRect().top;
                box.scrollTop += top - 16;
              }
            });
            // A line too long for that: its foot, what it counted, at the screen's foot.
            await rows
              .nth(1)
              .locator('.help')
              .evaluate((node) => {
                let box = node.parentElement;
                while (box !== null && box.scrollHeight <= box.clientHeight) {
                  box = box.parentElement;
                }
                const over = node.getBoundingClientRect().bottom - (window.innerHeight - 16);
                if (box !== null && over > 0) box.scrollTop += over;
              });
            const line = await rows.nth(1).boundingBox();
            const help = await rows.nth(1).locator('.help').boundingBox();
            expect(line?.y ?? -1).toBeGreaterThanOrEqual(0);
            expect((help?.y ?? 844) + (help?.height ?? 0)).toBeLessThanOrEqual(844);
            await page.screenshot({ path: file });
          } else await panel.screenshot({ path: file });
        }
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('the chance section for a viewer in New York: each time the school’s, its zone under it, clear of its words, at 1440 and 320 px', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'America/New_York',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, EVENING);
    const { problems } = watch(page);
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: syntheticEveningClosings() }),
    );
    await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
    const panel = page.locator('aside.detail');
    const section = panel.locator('.chance');
    await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
    await expect(section.locator('.moment .label')).toHaveText(
      [/^8:41\sPM CT$/u, /^8:52\sPM CT$/u],
      { timeout: 30_000 },
    );
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      // The time's own words, however they wrap, end before the moment's words start.
      const rows = await section.locator('.moment').evaluateAll((nodes) =>
        nodes.map((node) => {
          const extent = (part: Element | undefined) => {
            const range = document.createRange();
            if (part !== undefined) range.selectNodeContents(part);
            const { x, y, width, height } = range.getBoundingClientRect();
            return { x, y, width, height };
          };
          return { time: extent(node.children[0]), words: extent(node.children[1]) };
        }),
      );
      expect(rows).toHaveLength(2);
      for (const [i, { time, words }] of rows.entries()) {
        const label = `${String(width)} px, moment ${String(i)}`;
        expect(time.width, label).toBeGreaterThan(0);
        expect(overlaps(time, words), label).toBe(false);
        expect(time.x + time.width, label).toBeLessThanOrEqual(words.x);
      }
    }
    expect(
      problems.filter((line) => !line.includes('Service Worker registration blocked')),
    ).toEqual([]);
    await context.close();
  });

  test('the chance section on a phone: in the sheet, the chance above the fold, all of it in the sheet’s width', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      timezoneId: ZONE,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, EVENING);
    const { problems } = watch(page);
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: syntheticEveningClosings() }),
    );
    await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
    const sheet = page.locator('aside.detail');
    const section = sheet.locator('.chance');
    await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    // Open part way, the sheet shows the chance, before the buttons.
    await expect.poll(async () => (await sheet.boundingBox())?.y).toBeCloseTo(844 - 422, 0);
    const hero = await section.locator('.hero').boundingBox();
    expect((hero?.y ?? 844) + (hero?.height ?? 0)).toBeLessThan(844);
    const actions = await sheet.locator('.actions').boundingBox();
    expect(actions?.y).toBeGreaterThan((hero?.y ?? 0) + (hero?.height ?? 0));
    // The night above the why (the owner, Nov 19): the chance and its why at most 1,250 px with
    // the folds closed, the hour-by-hour chart drawn above the why and not counted.
    // Its start row says the chance comes from its own past days; with no standing file read,
    // there is no past days box to say anything more (the owner, Nov 30).
    await expect(section.locator('.why .sum > li').first().locator('.says')).toContainText(
      'This chance comes from Shawnee Mission’s own past days like this.',
    );
    await expect(section.locator('.habit')).toHaveCount(0);
    await expect(section.locator('figure')).toHaveCount(1);
    const tall = await whyHeight(sheet);
    if (process.env.SNOWLIGHT_STEPS_SHOT !== undefined) {
      console.warn(`steps evening: ${String(Math.round(tall))} px ${await whyParts(sheet)}`);
    }
    expect(tall).toBeLessThanOrEqual(1250);
    // Up to full height, then down to the sum: every part of the section inside the sheet.
    await sheet.locator('.grip').tap();
    await expect(sheet).toHaveAttribute('data-detent', 'full');
    // The build-up is a part of its own.
    for (const part of ['.delay', '.moments', '.chart', '.why']) {
      const node = section.locator(part);
      await node.scrollIntoViewIfNeeded();
      const box = await node.boundingBox();
      if (box === null) throw new Error(`no ${part}`);
      expect(box.x, part).toBeGreaterThanOrEqual(16);
      expect(box.x + box.width, part).toBeLessThanOrEqual(390 - 16 + 0.5);
      expect(box.y, part).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, part).toBeLessThanOrEqual(844);
    }
    // The chart's words stay in the sheet too, and nothing scrolls sideways.
    const end = await section.locator('.chart .time.is-end').boundingBox();
    expect((end?.x ?? 0) + (end?.width ?? 0)).toBeLessThanOrEqual(390);
    expect(
      await sheet.locator('.body').evaluate((body) => body.scrollWidth <= body.clientWidth),
    ).toBe(true);
    expect(problems).toEqual([]);
    await context.close();
  });

  for (const under of [true, false]) {
    const now = under ? MORNING : BEFORE_UNDER_WAY;
    const files = under ? MORNING_FILES : BEFORE_UNDER_WAY_FILES;
    const title = under
      ? 'a school day under way on the school’s clock (8:05 AM): the next day’s chance, today’s status where it is posted, and Open today, at 1440 and 390 px'
      : 'a school day not yet under way on the school’s clock (7:29 AM): today’s chance alone where nothing is posted, the next day’s beside a posted status, at 1440 and 390 px';
    test(title, async ({ browser }) => {
      // First flights into streets (FIRST_FLIGHT_MS); with SNOWLIGHT_PANEL_TODAY_SHOTS set, each
      // panel as shown, for the owner to see.
      test.setTimeout(480_000);
      const shots = process.env.SNOWLIGHT_PANEL_TODAY_SHOTS ?? '';
      for (const phone of [false, true]) {
        const context = await browser.newContext({
          viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
          ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
          timezoneId: MORNING_VIEWER,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await fixDate(page, now);
        const { problems } = watch(page);
        await page.route('**/data/predictions/latest.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: morningPredictions(files) }),
        );
        await page.route('**/data/live/closings.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: morningClosings(files) }),
        );
        await page.route('**/data/live/covered.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: morningCovered(files) }),
        );
        const panel = page.locator('aside.detail');
        const section = panel.locator('.chance');
        const width = phone ? 'phone' : 'desktop';
        for (const [i, [id, name]] of (
          [
            [SHAWNEE_MISSION_EAST, 'Shawnee Mission East High'],
            ['201014000137', 'Olathe North Senior High'],
          ] as const
        ).entries()) {
          if (i === 0) await page.goto(`${site}?school=${id}`);
          else await showSchool(page, id);
          await expect(panel.locator('h2')).toHaveText(name, { timeout: 60_000 });
          // Olathe North posted a delay, so its Tuesday is decided at any hour; from 7:30 AM in
          // Kansas City every school's Tuesday is under way and its 93% spent.
          const spent = under || id !== SHAWNEE_MISSION_EAST;
          if (spent) {
            // Wednesday's chance, and how the chance adds up is Wednesday's.
            await expect(section.locator('.number')).toHaveText('12%', { timeout: 60_000 });
            await expect(section.locator('.meaning')).toContainText(
              chanceFormat.chanceOn('2026-01-14'),
            );
            await expect(section.locator('.why-title')).toHaveText(chanceFormat.plain.why(12));
            await expect(panel).not.toContainText('93%');
            await expect(panel).not.toContainText(chanceFormat.chanceOn('2026-01-13'));
          } else {
            // Tuesday's chance, still to be called: no Open today beside it.
            await expect(section.locator('.number')).toHaveText('93%', { timeout: 60_000 });
            await expect(section.locator('.meaning')).toContainText(
              chanceFormat.chanceOn('2026-01-13'),
            );
            await expect(section.locator('.why-title')).toHaveText(chanceFormat.plain.why(93));
            await expect(panel).not.toContainText(chanceFormat.chanceOn('2026-01-14'));
          }
          if (id === SHAWNEE_MISSION_EAST) {
            if (under) {
              // Checked live with nothing posted, the day under way: Open today, above the chance.
              await expect(section.locator('.status .headline')).toHaveText([copy.open.today]);
            } else {
              // Checked live with nothing posted, before the call: nothing said about today.
              await expect(panel.locator('.status')).toHaveCount(0);
              await expect(panel).not.toContainText(copy.open.today);
            }
          } else {
            // Today's status as posted, above the chance.
            await expect(section.locator('.status .headline')).toHaveText([
              copy.statusLine.delayed.today,
            ]);
            await expect(section.locator('.status .glyph.is-delayed')).toHaveCount(1);
          }
          if (shots !== '') {
            mkdirSync(shots, { recursive: true });
            const file = path.join(shots, `${width}-${under ? 'under' : 'before'}-${id}.png`);
            if (phone) await page.screenshot({ path: file });
            else await panel.screenshot({ path: file });
          }
        }
        expect(problems).toEqual([]);
        await context.close();
      }
    });
  }

  test('a Friday after 7:30 AM and a Saturday say when the next chance shows, in its place, in the school and district panels; a weekday gives the chance alone, at 1440 and 390 px', async ({
    browser,
  }) => {
    // The report of Dec 11: a fresh file, Friday under way and Saturday no school day in it, and a
    // panel with no chance and no word of why. With SNOWLIGHT_NEXT_CHANCE_SHOTS set, each panel
    // as shown, for the owner to see.
    test.setTimeout(600_000);
    const shots = process.env.SNOWLIGHT_NEXT_CHANCE_SHOTS ?? '';
    for (const moment of NEXT_CHANCE_MOMENTS) {
      for (const phone of ['friday-0805', 'break-1000'].includes(moment.name)
        ? [false, true]
        : [false]) {
        const context = await browser.newContext({
          viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
          deviceScaleFactor: 2,
          ...(phone ? { isMobile: true, hasTouch: true } : {}),
          timezoneId: MORNING_VIEWER,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await fixDate(page, moment.now);
        const { problems } = watch(page);
        const made = new Date(moment.now.getTime() - 5 * 60_000).toISOString();
        await page.route('**/data/predictions/latest.json*', (route) =>
          route.fulfill({
            contentType: 'application/json',
            body: weekPredictions(made.replace('.000Z', 'Z'), moment.days),
          }),
        );
        await page.route('**/data/live/closings.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: quietClosings(moment.now) }),
        );
        const panel = page.locator('aside.detail');
        const line = panel.getByTestId('next-chance');
        const width = phone ? 'phone' : 'desktop';
        await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
        await expect(panel.locator('h2')).toHaveText('Shawnee Mission East High', {
          timeout: 60_000,
        });
        if (moment.line !== null) {
          // No chance to give, and the line in its place, above the school's facts.
          await expect(line).toHaveText(moment.line, { timeout: 60_000 });
          await expect(panel.locator('.chance')).toHaveCount(0);
          await expect(panel).not.toContainText('6%');
          const said = await line.boundingBox();
          const facts = await panel.locator('.facts').boundingBox();
          expect(said).not.toBeNull();
          expect(facts).not.toBeNull();
          expect((said?.y ?? 0) + (said?.height ?? 0)).toBeLessThanOrEqual(facts?.y ?? 0);
          if (phone) {
            // Inside the sheet's gutters.
            expect(said?.x ?? 0).toBeGreaterThanOrEqual(16);
            expect((said?.x ?? 0) + (said?.width ?? 0)).toBeLessThanOrEqual(390 - 16 + 0.5);
          }
        } else {
          // Thursday under way: Friday's chance, and no line.
          await expect(panel.locator('.chance .number')).toHaveText('6%', { timeout: 60_000 });
          await expect(panel.locator('.chance .meaning')).toContainText(
            chanceFormat.chanceOn('2026-01-16'),
          );
          await expect(line).toHaveCount(0);
        }
        if (shots !== '') {
          mkdirSync(shots, { recursive: true });
          const file = path.join(shots, `school-${moment.name}-${width}.png`);
          if (phone) await page.screenshot({ path: file });
          else await panel.screenshot({ path: file });
        }
        if (moment.name === 'friday-0805' && !phone) {
          // The district's panel: the same line, by the same rule.
          await page.goto(`${site}?district=2011640`);
          await expect(line).toHaveText(moment.line, { timeout: 60_000 });
          await expect(panel.locator('.chance')).toHaveCount(0);
          if (shots !== '') {
            await panel.screenshot({
              path: path.join(shots, `district-${moment.name}-${width}.png`),
            });
          }
        }
        expect(problems).toEqual([]);
        await context.close();
      }
    }
  });

  test('a winter alert that starts too late to count is named, with its hour and why the chance leaves it out, at 1440 and 390 px', async ({
    browser,
  }) => {
    // With SNOWLIGHT_LATE_SHOTS set, each panel as shown, for the owner to see.
    test.setTimeout(480_000);
    const shots = process.env.SNOWLIGHT_LATE_SHOTS ?? '';
    const WHY = 'Most schools decide before then, so it does not raise this chance.';
    const OUT = 'Most schools are out by then, so it does not raise this chance.';
    for (const phone of [false, true]) {
      for (const moment of LATE_MOMENTS) {
        const context = await browser.newContext({
          viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
          deviceScaleFactor: 2,
          ...(phone ? { isMobile: true, hasTouch: true } : {}),
          timezoneId: moment.viewer,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await fixDate(page, moment.now);
        const { problems } = watch(page);
        await page.route('**/data/predictions/latest.json*', (route) =>
          route.fulfill({
            contentType: 'application/json',
            body: latePredictions(moment.made, moment.days),
          }),
        );
        await page.route('**/data/live/closings.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: quietClosings(moment.now) }),
        );
        const panel = page.locator('aside.detail');
        const section = panel.locator('.chance');
        const names = section.locator('.why .sum > li .name');
        const { two, half, six } = moment.starts;
        for (const [at, query, number, reason, titles] of [
          [
            'school',
            `school=${SHAWNEE_MISSION_EAST}`,
            '1%',
            `A winter storm warning starts at ${two}. ${WHY}`,
            ['No winter alert before school'],
          ],
          [
            'raised',
            'school=201014000137',
            '7%',
            `A winter advisory starts at ${half}. ${WHY} The snow or ice in the forecast does raise it.`,
            ['No winter alert before school', 'Snow'],
          ],
          [
            'private',
            `school=${WRENWOOD_HILL}`,
            '1%',
            `A winter storm warning starts at ${six}. ${OUT}`,
            ['No winter alert before school'],
          ],
          [
            'district',
            'district=2011640',
            '1%',
            `A winter storm warning starts at ${two}. ${WHY}`,
            ['No winter alert before school'],
          ],
        ] as const) {
          await page.goto(`${site}?${query}`);
          await expect(section.locator('.number')).toHaveText(number, { timeout: 60_000 });
          await expect(section.locator('.meaning')).toContainText(
            chanceFormat.chanceOn('2026-01-13'),
          );
          await expect(section.locator('.reason')).toHaveText(reason);
          await expect(names).toHaveText([...titles]);
          // Nothing on the panel says that no alert is out, or that the day has none.
          await expect(panel).not.toContainText('No winter warning or advisory is out');
          await expect(panel).not.toContainText('No winter alert for this day');
          // The line is whole, inside the panel, and under the number.
          const said = await section.locator('.reason').boundingBox();
          const top = await section.locator('.number').boundingBox();
          const frame = await panel.boundingBox();
          expect(said).not.toBeNull();
          expect(said?.x ?? 0).toBeGreaterThanOrEqual((frame?.x ?? 0) + 16);
          expect((said?.x ?? 0) + (said?.width ?? 0)).toBeLessThanOrEqual(
            (frame?.x ?? 0) + (frame?.width ?? 0) - 16 + 0.5,
          );
          expect(said?.y ?? 0).toBeGreaterThanOrEqual((top?.y ?? 0) + (top?.height ?? 0));
          if (shots !== '' && (at === 'school' || at === 'raised' || moment.name === 'evening')) {
            mkdirSync(shots, { recursive: true });
            const file = path.join(
              shots,
              `late-${phone ? 'phone' : 'desktop'}-${moment.name}-${at}.png`,
            );
            // The sheet at full height on a phone, so the why shows too.
            if (phone) await panel.locator('button.grip').tap();
            await page.waitForTimeout(900);
            await page.screenshot({ path: file });
          }
        }
        expect(problems).toEqual([]);
        await context.close();
      }
    }
  });

  test('a watch out for the day is named, with what a warning would do to the chance, at 1440 and 390 px', async ({
    browser,
  }) => {
    // With SNOWLIGHT_WATCH_SHOTS set, each panel as shown, for the owner to see.
    test.setTimeout(480_000);
    const shots = process.env.SNOWLIGHT_WATCH_SHOTS ?? '';
    const STORM =
      'A winter storm watch is out for Tuesday. The National Weather Service is watching for a big storm.';
    const COLD =
      'A cold watch is out for Tuesday. The National Weather Service is watching for very cold air.';
    const GOES = 'If the watch turns into a warning, this chance goes up.';
    const TITLE = 'No warning or advisory for this day';
    for (const phone of [false, true]) {
      const context = await browser.newContext({
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        deviceScaleFactor: 2,
        ...(phone ? { isMobile: true, hasTouch: true } : {}),
        timezoneId: ZONE,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await fixDate(page, EVENING);
      const { problems } = watch(page);
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: watchPredictions('2026-01-13T03:00:00Z', ['2026-01-12', '2026-01-13']),
        }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: quietClosings(EVENING) }),
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      const names = section.locator('.why .sum > li .name');
      for (const [at, query, number, reason, titles] of [
        ['school', `school=${SHAWNEE_MISSION_EAST}`, '1%', `${STORM} ${GOES}`, [TITLE]],
        [
          'raised',
          'school=201014000137',
          '7%',
          `${STORM} The forecast has snow or ice, so the chance goes up. If the watch turns into a warning, it can go up more.`,
          [TITLE, 'Snow'],
        ],
        ['private', `school=${WRENWOOD_HILL}`, '1%', `${COLD} ${GOES}`, [TITLE]],
        ['district', 'district=2011640', '1%', `${STORM} ${GOES}`, [TITLE]],
      ] as const) {
        await page.goto(`${site}?${query}`);
        await expect(section.locator('.number')).toHaveText(number, { timeout: 60_000 });
        await expect(section.locator('.meaning')).toContainText(
          chanceFormat.chanceOn('2026-01-13'),
        );
        await expect(section.locator('.reason')).toHaveText(reason);
        await expect(names).toHaveText([...titles]);
        // Nothing on the panel says that the day has no alert at all.
        await expect(panel).not.toContainText('No winter warning or advisory is out');
        await expect(panel).not.toContainText('No winter alert');
        // The line is whole, inside the panel, and under the number.
        const said = await section.locator('.reason').boundingBox();
        const top = await section.locator('.number').boundingBox();
        const frame = await panel.boundingBox();
        expect(said).not.toBeNull();
        expect(said?.x ?? 0).toBeGreaterThanOrEqual((frame?.x ?? 0) + 16);
        expect((said?.x ?? 0) + (said?.width ?? 0)).toBeLessThanOrEqual(
          (frame?.x ?? 0) + (frame?.width ?? 0) - 16 + 0.5,
        );
        expect(said?.y ?? 0).toBeGreaterThanOrEqual((top?.y ?? 0) + (top?.height ?? 0));
        if (shots !== '') {
          mkdirSync(shots, { recursive: true });
          // The sheet at full height on a phone, so the why shows too.
          if (phone) await panel.locator('button.grip').tap();
          await page.waitForTimeout(900);
          await page.screenshot({
            path: path.join(shots, `watch-${phone ? 'phone' : 'desktop'}-${at}.png`),
          });
        }
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('a storm-class chance says how it is got: a standing district’s, a usual one’s and a private school’s, at 1440 and 390 px', async ({
    browser,
  }) => {
    // R3-S2: the class base end to end, on a winter advisory before the day is under way.
    test.setTimeout(480_000);
    for (const phone of [false, true]) {
      const context = await browser.newContext({
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
        timezoneId: MORNING_VIEWER,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await fixDate(page, BEFORE_UNDER_WAY);
      const { problems } = watch(page);
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: classPredictions(BEFORE_UNDER_WAY_FILES),
        }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: morningClosings(BEFORE_UNDER_WAY_FILES),
        }),
      );
      await page.route('**/data/live/covered.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: morningCovered(BEFORE_UNDER_WAY_FILES),
        }),
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      const base = section.locator('.sum > li').first();
      const said = async (): Promise<string> => ((await base.textContent()) ?? '').trim();
      const cases = [
        {
          id: SHAWNEE_MISSION_EAST,
          name: 'Shawnee Mission East High',
          chance: 0.07,
          // Tuesday's chance, before 7:30 AM Tuesday in Kansas City: today.
          day: null,
          words:
            /For Shawnee Mission, days like that start at 7%\. Shawnee Mission gets more winter advisories than a typical district\. Places like that close less often when one comes\.$/u,
        },
        {
          id: '201014000137',
          name: 'Olathe North Senior High',
          chance: 0.1,
          // Olathe's chance is Wednesday's (the hero says "Chance of no school Wednesday").
          day: 'Wednesday',
          words:
            /days like that start at 10%\. That number counts how often these alerts come here, too\.$/u,
        },
        {
          id: WRENWOOD_HILL,
          name: null,
          chance: 0.12,
          day: null,
          words:
            /For this school, days like that start at 12%\. That number counts how often these alerts come here, too\.$/u,
        },
      ] as const;
      for (const [i, item] of cases.entries()) {
        if (i === 0) await page.goto(`${site}?school=${item.id}`);
        else await showSchool(page, item.id);
        if (item.name !== null) {
          await expect(panel.locator('h2')).toHaveText(item.name, { timeout: 60_000 });
        } else {
          await expect(panel.locator('.kind')).toContainText(copy.detail.privateSchool, {
            timeout: 60_000,
          });
        }
        const percent = `${String(Math.round(item.chance * 100))}%`;
        await expect(section.locator('.number')).toHaveText(percent, { timeout: 60_000 });
        await expect(section.locator('.why-title')).toHaveText(
          chanceFormat.plain.why(Math.round(item.chance * 100)),
        );
        await expect.poll(said).toMatch(item.words);
        // Never a share of a record, never a hedge, and inside the panel's width; with no
        // standing file there is no past days box at all, never one that says it cannot show
        // them (the owner, Nov 30).
        expect(await said()).not.toMatch(/recorded|read live|about/u);
        await expect(section.locator('.why-title')).toBeVisible();
        await expect(section.locator('.habit')).toHaveCount(0);
        await expect(section).not.toContainText(/on file|too few|cannot show/u);
        // The day the chance is for, as the hero names it.
        await expect(section.locator('.meaning')).toContainText(
          chanceFormat.chanceOn(item.day === null ? '2026-01-13' : '2026-01-14'),
        );
        await base.scrollIntoViewIfNeeded();
        const box = await base.boundingBox();
        const width = phone ? 390 : 1440;
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test("Kansas City 33's complete record in the habit box at 390 px, in place of the lists", async ({
    browser,
  }) => {
    // records-mo MO-4: the standing file's record_full row for Kansas City 33 (unit 3), as the
    // committed Missouri records give it (13 advisory days: 7 no school, 2 at home, 1 short).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      timezoneId: MORNING_VIEWER,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, BEFORE_UNDER_WAY);
    const { problems } = watch(page);
    const standing = {
      ...(JSON.parse(stepsStanding()) as Record<string, unknown>),
      record: { advisory: [[3, 12, 0, 12]], warning: [], cold: [] },
      record_full: {
        advisory: [[3, 7, 2, 1, 13, 720, 5]],
        warning: [[3, 6, 2, 0, 6, 599, 5]],
        cold: [],
      },
    };
    // Kansas City 33 (district 3) gets Olathe's (district 0) advisory days.
    const predictions = JSON.parse(stepsPredictions(BEFORE_UNDER_WAY_FILES)) as {
      districts: { district: number }[];
    };
    const first = predictions.districts.find((entry) => entry.district === 0);
    if (first === undefined) throw new Error('no district 0');
    predictions.districts.push({ ...first, district: 3 });
    await page.route('**/data/predictions/latest.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(predictions) }),
    );
    await page.route(`**/data/predictions/standing/${STEPS_STAMP}.json*`, (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(standing) }),
    );
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: morningClosings(BEFORE_UNDER_WAY_FILES),
      }),
    );
    await page.route('**/data/live/covered.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: morningCovered(BEFORE_UNDER_WAY_FILES),
      }),
    );
    const section = page.locator('aside.detail .chance');
    await page.goto(`${site}?school=${BORDER_STAR_ID}`);
    await expect(section.locator('.habit-title')).toHaveText(
      'Kansas City’s past winter advisory days',
      { timeout: 60_000 },
    );
    // The complete record, never the lists' 12 closings beside it: its 13 days as marks (closed,
    // remote, school), the key, the lead and no gap line (7 of 13 against 7.2), never "like most".
    await expect(section.locator('.habit .cell')).toHaveCount(13);
    await expect(section.locator('.habit .cell.is-closed')).toHaveCount(5);
    await expect(section.locator('.habit .cell.is-remote')).toHaveCount(2);
    await expect(section.locator('.habit .cell.is-school')).toHaveCount(6);
    await expect(section.locator('.habit-key .key-item')).toHaveText([
      'Closed 5',
      'Remote 2',
      'School 6',
    ]);
    await expect(section.locator('.habit-text')).toHaveText('No school on 7 of 13.');
    await expect(section.locator('.habit-end')).toHaveText(
      'These past days do not change today’s 10%.',
    );
    await expect(section).not.toContainText('like most');
    await expect(section).not.toContainText('closing lists');
    await expect(section.locator('.number')).toHaveText('10%');
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the past days box names the day on the evening before: Tuesday’s, never today’s (WHY-V2 V3)', async ({
    browser,
  }) => {
    // Monday 9:05 PM in Kansas City, Shawnee Mission's Tuesday chance from a pool's storm warning
    // days (the habit not in it): the ending names Tuesday, by the school's clock.
    test.setTimeout(180_000);
    const evening = JSON.parse(syntheticPredictions()) as {
      districts: { district: number; days: { why?: { base: Record<string, unknown> } }[] }[];
    };
    const tuesday = evening.districts.find((entry) => entry.district === 1)?.days[1];
    if (tuesday?.why === undefined) throw new Error('no Tuesday why');
    tuesday.why.base = {
      kind: 'pooled',
      points: tuesday.why.base.points,
      scope: 'county',
      alert: 'winter_storm_warning',
      borrowed: false,
      live: false,
      of: 'districts',
    };
    // The box shows only with a record to say (the owner, Nov 30): the file names its standing
    // file, which the page reads ahead for a storm-class day (an outlook no school uses), with
    // 5 of Shawnee Mission's storm warning days in the closing lists.
    const named = {
      ...evening,
      standing: STEPS_STAMP,
      outlooks: [
        {
          state: 'forecast',
          p_no_school: 0.1,
          p_delay: 0,
          reasons: [],
          why: { base: { kind: 'class', points: 10, weather: 'advisory', of: 'private_schools' } },
        },
      ],
    };
    const standing = {
      ...(JSON.parse(stepsStanding()) as Record<string, unknown>),
      record: { advisory: [], warning: [[1, 3, 0, 5]], cold: [] },
    };
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: ZONE,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, EVENING);
    const { problems } = watch(page);
    await page.route('**/data/predictions/latest.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(named) }),
    );
    await page.route(`**/data/predictions/standing/${STEPS_STAMP}.json*`, (route) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(standing) }),
    );
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: syntheticEveningClosings() }),
    );
    // The map first, so the standing file is read before the panel opens.
    const read = page.waitForResponse(`**/data/predictions/standing/${STEPS_STAMP}.json*`, {
      timeout: 60_000,
    });
    await page.goto(site);
    await read;
    await showSchool(page, SHAWNEE_MISSION_EAST);
    const section = page.locator('aside.detail .chance');
    await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
    await expect(section.locator('.meaning')).toContainText(chanceFormat.chanceOn('2026-01-13'));
    await expect(section.locator('.habit-end')).toHaveText(
      'These past days do not change Tuesday’s 64%.',
    );
    await expect(section).not.toContainText(/today’s|Today’s/u);
    expect(
      problems.filter((line) => !line.includes('Service Worker registration blocked')),
    ).toEqual([]);
    await context.close();
  });

  test('the past days box in every form at 390 px, light and dark: what is different, never "like most" (WHY-V2)', async ({
    browser,
  }) => {
    // WHY-V2 V6: Kansas City 33 (district 3) on Olathe's 10% advisory day, its standing file's
    // record of the kind in each form the habit box has. Every record is made up.
    test.setTimeout(420_000);
    const forms: {
      name: string;
      full: number[] | null;
      lists: number[] | null;
      lead: string | null;
      text: string;
      marks: number;
    }[] = [
      {
        name: 'all no school',
        full: [3, 6, 2, 0, 6, 599, 5],
        lists: null,
        lead: 'No school on all 6.',
        text: '',
        marks: 6,
      },
      {
        name: 'gap fewer',
        full: [3, 3, 0, 0, 10, 440, 5],
        lists: null,
        lead: 'No school on 3 of 10.',
        text: 'That is a bit fewer than districts near it, about 4 of 10.',
        marks: 10,
      },
      {
        name: 'gap more',
        full: [3, 8, 0, 0, 12, 666, 5],
        lists: null,
        lead: 'No school on 8 of 12.',
        text: 'That is a bit more than districts near it, about 7 of 12.',
        marks: 12,
      },
      {
        name: 'verdict close',
        full: [3, 8, 0, 0, 11, 476, 5],
        lists: null,
        lead: 'No school on 8 of 11.',
        text: 'It tends to close easily. Districts near it had no school on about 5 of those 11 days.',
        marks: 11,
      },
      {
        name: 'verdict hold',
        full: [3, 3, 1, 0, 6, 576, 5],
        lists: null,
        lead: 'No school on 3 of 6.',
        text: 'It tends to hold out. Districts near it had no school on about 6 of those 6 days.',
        marks: 6,
      },
      {
        name: 'under 5 days',
        full: [3, 2, 1, 1, 3, 255, 2],
        lists: null,
        lead: 'No school on 2 of 3.',
        text: 'Districts near it had no school on about 3 of those 3 days.',
        marks: 3,
      },
      {
        name: 'lists only',
        full: null,
        lists: [3, 4, 1, 9],
        lead: null,
        text: 'Past closing lists show 9 of these days. Kansas City closed on 4 of them. Those lists show mostly days off.',
        marks: 0,
      },
    ];
    const predictions = JSON.parse(stepsPredictions(BEFORE_UNDER_WAY_FILES)) as {
      districts: { district: number }[];
    };
    const first = predictions.districts.find((entry) => entry.district === 0);
    if (first === undefined) throw new Error('no district 0');
    predictions.districts.push({ ...first, district: 3 });
    // The dark pass's surface color, which the light pass must not have.
    let darkPanel: string | null = null;
    for (const scheme of ['dark', 'light'] as const) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: scheme,
        timezoneId: MORNING_VIEWER,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      // Snowlight takes its theme from its own setting, not the system's: light is Daylight.
      if (scheme === 'light') {
        await page.addInitScript(() => {
          localStorage.setItem('snowlight:theme', JSON.stringify({ id: 'daylight' }));
        });
      }
      await fixDate(page, BEFORE_UNDER_WAY);
      const { problems } = watch(page);
      let form = forms[0];
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: JSON.stringify(predictions) }),
      );
      await page.route(`**/data/predictions/standing/${STEPS_STAMP}.json*`, (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            ...(JSON.parse(stepsStanding()) as Record<string, unknown>),
            record: { advisory: form?.lists === null ? [] : [form?.lists], warning: [], cold: [] },
            ...(form?.full === null
              ? {}
              : { record_full: { advisory: [form?.full], warning: [], cold: [] } }),
          }),
        }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: morningClosings(BEFORE_UNDER_WAY_FILES),
        }),
      );
      await page.route('**/data/live/covered.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: morningCovered(BEFORE_UNDER_WAY_FILES),
        }),
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      const habit = section.locator('.habit');
      // Light shows every form; dark the first two, for the colors.
      for (const one of scheme === 'light' ? forms : forms.slice(0, 2)) {
        form = one;
        await page.goto(`${site}?school=${BORDER_STAR_ID}`);
        await expect(habit.locator('.habit-title')).toHaveText(
          'Kansas City’s past winter advisory days',
          { timeout: 60_000 },
        );
        // The scheme took: Daylight on the light pass, never on the dark one.
        expect(
          (await page.evaluate(() => document.documentElement.dataset.theme ?? '')) === 'daylight',
        ).toBe(scheme === 'light');
        await expect(habit.locator('.cell')).toHaveCount(one.marks);
        if (one.lead === null) await expect(habit.locator('strong')).toHaveCount(0);
        else await expect(habit.locator('.habit-text strong')).toHaveText(one.lead);
        await expect(habit.locator('.habit-text')).toHaveText(
          [one.lead ?? '', one.text].filter((x) => x !== '').join(' '),
        );
        // The ending, on the day the chance is for (today here).
        await expect(habit.locator('.habit-end')).toHaveText(
          'These past days do not change today’s 10%.',
        );
        // A remote day is never called closed.
        if (one.full !== null && (one.full[2] ?? 0) > 0) {
          await expect(habit).not.toContainText(/Closed on (every|all)/u);
          await expect(habit.locator('.cell.is-remote')).toHaveCount(one.full[2] ?? 0);
        }
        await expect(section).not.toContainText('like most');
        // At 390 px nothing in the box runs past the panel's 16 px gutter, or sideways.
        await habit.scrollIntoViewIfNeeded();
        const right = await habit.evaluate((node) =>
          Math.max(...[...node.querySelectorAll('*')].map((x) => x.getBoundingClientRect().right)),
        );
        expect(right, one.name).toBeLessThanOrEqual(390 - 16 + 0.5);
        expect(
          await panel.evaluate((node) => node.scrollWidth - node.clientWidth),
        ).toBeLessThanOrEqual(0);
      }
      // With no record of the kind: no box at all, never one that says there is none (the
      // owner, Nov 30).
      if (scheme === 'light') {
        form = { name: 'none', full: null, lists: null, lead: null, text: '', marks: 0 };
        await page.goto(`${site}?school=${BORDER_STAR_ID}`);
        await expect(section.locator('.why-title')).toBeVisible({ timeout: 60_000 });
        await expect(habit).toHaveCount(0);
        await expect(section).not.toContainText(/on file|too few|cannot show/u);
      }
      // The marks in the map's own colors for the same meanings, in this scheme.
      await page.goto(`${site}?school=${BORDER_STAR_ID}`);
      form = forms[0];
      await expect(habit.locator('.cell')).toHaveCount(forms[0]?.marks ?? 0, { timeout: 60_000 });
      const colors = await habit.evaluate((node) => {
        const probe = document.createElement('span');
        document.body.append(probe);
        const token = (name: string): string => {
          probe.style.background = `var(${name})`;
          return getComputedStyle(probe).backgroundColor;
        };
        const closed = token('--status-closed');
        const remote = token('--status-remote');
        probe.remove();
        const cell = (kind: string): string =>
          getComputedStyle(node.querySelector(`.cell.is-${kind}`) ?? node).backgroundColor;
        return { closed, remote, cellClosed: cell('closed'), cellRemote: cell('remote') };
      });
      expect(colors.cellClosed).toBe(colors.closed);
      expect(colors.cellRemote).toBe(colors.remote);
      // The panel itself is in this scheme's colors: the light pass's differs from the dark's.
      const panelColor = await habit.evaluate((node) => {
        const probe = document.createElement('span');
        node.append(probe);
        probe.style.background = 'var(--surface-1)';
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      });
      if (scheme === 'dark') {
        darkPanel = panelColor;
      } else {
        expect(darkPanel).not.toBeNull();
        expect(panelColor).not.toBe(darkPanel);
      }
      if (process.env.SNOWLIGHT_STEPS_SHOT !== undefined) {
        // The whole card, scrolled into the sheet, as the page shows it.
        await page.locator('.grip').tap();
        await section.locator('.why').scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `${process.env.SNOWLIGHT_STEPS_SHOT}-habit-${scheme}.png`,
          fullPage: false,
        });
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('a storm-class chance in plain words at 390 px: the reason, the habit box, rows that add up, the total and the How page', async ({
    browser,
  }) => {
    // WHY-TRANSPARENT: the standing file named by the predictions file, read once.
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      timezoneId: MORNING_VIEWER,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, BEFORE_UNDER_WAY);
    const { problems } = watch(page);
    let standingReads = 0;
    await page.route('**/data/predictions/latest.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: stepsPredictions(BEFORE_UNDER_WAY_FILES),
      }),
    );
    await page.route(`**/data/predictions/standing/${STEPS_STAMP}.json*`, (route) => {
      standingReads += 1;
      return route.fulfill({ contentType: 'application/json', body: stepsStanding() });
    });
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: morningClosings(BEFORE_UNDER_WAY_FILES),
      }),
    );
    await page.route('**/data/live/covered.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: morningCovered(BEFORE_UNDER_WAY_FILES),
      }),
    );
    const panel = page.locator('aside.detail');
    const section = panel.locator('.chance');
    await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
    await expect(panel.locator('h2')).toHaveText('Shawnee Mission East High', { timeout: 60_000 });
    await expect(section.locator('.number')).toHaveText('7%', { timeout: 60_000 });
    // The why: the reason, "Why 7%", the start and the one part that moved it, the total once,
    // the quiet line for the snow that did not, then its past days.
    await expect(section.locator('.reason')).toHaveText(
      chanceFormat.plain.headline.moreOwn('Shawnee Mission', 'advisory'),
      { timeout: 60_000 },
    );
    const rows = section.locator('.why .sum > li');
    await expect(rows).toHaveCount(2);
    await expect(rows.locator('.amount')).toHaveText(['10%', '\u22123']);
    await expect(rows.locator('.name')).toHaveText([
      'Winter advisory',
      'Winter advisories come more often here',
    ]);
    await expect(rows.locator('.says')).toHaveText([
      'The chance starts at 10% on a winter advisory day.',
      // The hero says why already, so the row does not.
      'About 6 school days a winter. That is more than the 4 a typical district gets.',
    ]);
    // Each bar on one 0 to 100 track: the start's 10, then the 3 it takes away, struck through.
    const segs = async (n: number) =>
      rows
        .nth(n)
        .locator('.seg')
        .evaluateAll((all) =>
          all.map((seg) => [
            [...seg.classList].filter((c) => c.startsWith('is-')).join(' '),
            (seg as HTMLElement).style.left,
            (seg as HTMLElement).style.width,
          ]),
        );
    expect(await segs(0)).toEqual([['is-base', '', '10%']]);
    expect(await segs(1)).toEqual([
      ['is-base', '', '7%'],
      ['is-off', '7%', '3%'],
    ]);
    await expect(section.locator('.total')).toHaveText('All together 7%');
    await expect(section.locator('.quiet')).toHaveText(
      'The National Weather Service forecast’s snow does not change the chance.',
    );
    await expect(section.locator('.habit-title')).toHaveText(
      'Shawnee Mission’s past winter advisory days',
    );
    await expect(section.locator('.habit-text')).toHaveText(
      'Past closing lists show 2 of these days. Shawnee Mission closed on 1 of them. Those lists show mostly days off.',
    );
    await expect(section.locator('.habit-end')).toHaveText(
      'These past days do not change today’s 7%.',
    );
    // The past days come after the rows, and the How link last.
    const order = await section.evaluate((node) =>
      ['.why-title', '.build', '.total', '.quiet', '.habit', '.how'].map(
        (one) => node.querySelector(one)?.getBoundingClientRect().top ?? -1,
      ),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((top) => top >= 0)).toBe(true);
    // The card holds all it says: no line stands taller than its words (the page's own
    // classes never reach it) and nothing spills past its box onto the rows below it (the
    // How link's own line box stands 3 px over it).
    const quiet = await section.locator('.quiet').boundingBox();
    expect(quiet?.height ?? 0).toBeLessThanOrEqual(40);
    expect(
      await section.locator('.why').evaluate((node) => node.scrollHeight - node.clientHeight),
    ).toBeLessThanOrEqual(4);
    // No row joins parts here: no fold.
    await expect(section.locator('button.fold')).toHaveCount(0);
    // From the chance's number to the How link, at most 1,250 px at 390 px wide.
    const top = await section.locator('.hero').boundingBox();
    const how = await section.locator('.how').boundingBox();
    if (top === null || how === null) throw new Error('no panel or link');
    if (process.env.SNOWLIGHT_STEPS_SHOT !== undefined) {
      await section.screenshot({ path: `${process.env.SNOWLIGHT_STEPS_SHOT}-kansas.png` });
    }
    expect(how.y + how.height - top.y).toBeLessThanOrEqual(1250);
    // The link opens How Snowlight guesses over the app, and Back closes it.
    await section.locator('.how a').click();
    await expect(page.locator('[role="dialog"] h1')).toHaveText('How Snowlight guesses');
    await page.goBack();
    await expect(page.locator('[role="dialog"]')).toHaveCount(0);
    expect(standingReads).toBe(1);
    expect(problems).toEqual([]);
    await context.close();
  });

  for (const shape of ['warning', 'advisory', 'private'] as const) {
    test(`a Sierra-shaped ${shape} day in plain words at 390 px: from the panel's top to the How link at most 1,250 px, the night above the why, its fold open by tap, Tab, Enter and Space`, async ({
      browser,
    }) => {
      // WHY-TRANSPARENT acceptance bar 2's height on the day shapes the Sierra's panels have.
      test.setTimeout(240_000);
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        timezoneId: MORNING_VIEWER,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await fixDate(page, BEFORE_UNDER_WAY);
      const { problems } = watch(page);
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: sierraPredictions(BEFORE_UNDER_WAY_FILES, shape),
        }),
      );
      await page.route(`**/data/predictions/standing/${STEPS_STAMP}.json*`, (route) =>
        route.fulfill({ contentType: 'application/json', body: sierraStanding() }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: morningClosings(BEFORE_UNDER_WAY_FILES),
        }),
      );
      await page.route('**/data/live/covered.json*', (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: morningCovered(BEFORE_UNDER_WAY_FILES),
        }),
      );
      const id = {
        warning: SHAWNEE_MISSION_EAST,
        advisory: '201014000137',
        private: WRENWOOD_HILL,
      }[shape];
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      await page.goto(`${site}?school=${id}`);
      const rows = section.locator('.why .sum > li');
      const expected = {
        warning: ['45%', '+2', '+9', '+2'],
        // How often advisories come, its part of the country: each its own row (COPY-RULES 1).
        advisory: ['10%', '\u22121', '+3', '+6', '+1'],
        // The private school's forecast is not in its chance: the quiet line says so, no 0 row.
        private: ['10%', '+2'],
      }[shape];
      await expect(rows.locator('.amount')).toHaveText(expected, { timeout: 60_000 });
      if (shape === 'warning') {
        // 9 storm warning days in the lists: a closings-only record is never judged (records-mo
        // MO-4: its open days are mostly unseen), so the box says what the lists show.
        await expect(section.locator('.habit-text')).toHaveText(
          'Past closing lists show 9 of these days. Shawnee Mission closed on 6 of them. Those lists show mostly days off.',
        );
        await expect(section.locator('.habit-end')).toHaveText(
          'These past days do not change today’s 58%.',
        );
        await expect(rows.nth(2).locator('.name')).toContainText('About 3.9 inches of snow by');
        await expect(rows.nth(2).locator('.says')).toContainText(
          'More than twice the 1.8 inches usual here.',
        );
        await expect(rows.nth(2).locator('.says')).toContainText(
          'Each extra inch adds a little less.',
        );
        await expect(rows.nth(3).locator('.name')).toHaveText('Cold at 7 AM');
        await expect(rows.nth(3).locator('.says')).toContainText(
          'At 7 AM it will feel like 13 degrees or colder.',
        );
      }
      if (shape === 'advisory') {
        // Each row's title agrees with its own sign: more advisories, so −1; its part of the
        // country closes more, so +3.
        await expect(rows.nth(1).locator('.name')).toHaveText(
          'Winter advisories come more often here',
        );
        await expect(rows.nth(1).locator('.says')).toHaveText(
          'About 5 school days a winter. That is more than the 4 a typical district gets. Districts that get more of these alerts close less often when one comes.',
        );
        await expect(rows.nth(2).locator('.name')).toHaveText('This part of the country');
        await expect(rows.nth(2).locator('.says')).toHaveText(
          'Districts here close more on days like this.',
        );
        await expect(section).not.toContainText('But districts');
        // Read at 7:29 AM the day before: today's noon comes first, so the title names the day, and
        // the zone, since this viewer's clock is another.
        await expect(rows.nth(3).locator('.name')).toHaveText(
          'About 2.4 inches of snow by noon CT Wed',
        );
        await expect(section.locator('.status')).toBeVisible();
        // A chance for a later day names that day, never "today’s" (WHY-V2 V3).
        await expect(section.locator('.habit-end')).toHaveText(
          'These past days do not change Wednesday’s 19%.',
        );
      }
      if (shape === 'private') {
        await expect(section.locator('.quiet')).toHaveText(chanceFormat.plain.row.privateDay);
      }
      // Every fold closed: from the panel's top to the How link at most 1,250 px, the night
      // above the why (the owner, Nov 19) and not counted.
      const folds = section.locator('button.fold');
      await expect(folds).toHaveCount(shape === 'warning' ? 1 : 0);
      for (const fold of await folds.all())
        await expect(fold).toHaveAttribute('aria-expanded', 'false');
      // From the top of the panel to the How link, folds closed, the night not counted.
      const height = await whyHeight(panel);
      if (process.env.SNOWLIGHT_STEPS_SHOT !== undefined) {
        await section.screenshot({ path: `${process.env.SNOWLIGHT_STEPS_SHOT}-${shape}.png` });
        console.warn(`steps ${shape}: ${String(Math.round(height))} px ${await whyParts(panel)}`);
      }
      expect(height).toBeLessThanOrEqual(1250);
      // The fold and the How link: each hit area 44 px tall around its 24 px box (LR-V7).
      const reach = async (target: Locator): Promise<boolean[]> =>
        target.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const x = box.left + Math.min(box.width / 2, 20);
          const y = box.top + box.height / 2;
          return [y - 21, y + 21].map((at) => {
            const hit = document.elementFromPoint(x, at);
            return hit !== null && (hit === node || node.contains(hit));
          });
        });
      const how = section.locator('.how a');
      await how.scrollIntoViewIfNeeded();
      expect(await reach(how)).toEqual([true, true]);
      for (const fold of await folds.all()) {
        await fold.scrollIntoViewIfNeeded();
        expect(await reach(fold)).toEqual([true, true]);
      }
      if (shape === 'warning') {
        // The one fold opens by a tap, by Enter and by Space, in place, listing each part.
        const fold = folds.first();
        await fold.tap();
        await expect(fold).toHaveAttribute('aria-expanded', 'true');
        await expect(section.locator('.fold-help .part')).toHaveText([
          `${chanceFormat.plain.part.snow}+8`,
          `${chanceFormat.plain.part.ice}+1`,
          `${chanceFormat.plain.part.sum}+9`,
        ]);
        await fold.tap();
        await expect(fold).toHaveAttribute('aria-expanded', 'false');
        // Reached by Tab from the focusable thing before it, as a keyboard reaches it.
        await panel.evaluate((node) => {
          const all = [
            ...node.querySelectorAll<HTMLElement>(
              'a[href], button, [tabindex]:not([tabindex="-1"])',
            ),
          ].filter((one) => one.offsetParent !== null);
          const at = all.findIndex((one) => one.classList.contains('fold'));
          all[at - 1]?.focus();
        });
        await page.keyboard.press('Tab');
        await expect(fold).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(fold).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Space');
        await expect(fold).toHaveAttribute('aria-expanded', 'false');
        await expect(section.locator('.fold-help')).toBeHidden();
      }
      expect(problems).toEqual([]);
      await context.close();
    });
  }

  /** A 390 px phone in dark (the default) or Daylight, on the morning the Sierra days are for. */
  async function sierraPage(
    browser: Browser,
    scheme: 'dark' | 'light',
    predictions: string,
    standing: string,
  ) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      colorScheme: scheme,
      timezoneId: MORNING_VIEWER,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    if (scheme === 'light') {
      await page.addInitScript(() => {
        localStorage.setItem('snowlight:theme', JSON.stringify({ id: 'daylight' }));
      });
    }
    await fixDate(page, BEFORE_UNDER_WAY);
    const { problems } = watch(page);
    await page.route('**/data/predictions/latest.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: predictions }),
    );
    await page.route(`**/data/predictions/standing/${STEPS_STAMP}.json*`, (route) =>
      route.fulfill({ contentType: 'application/json', body: standing }),
    );
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: morningClosings(BEFORE_UNDER_WAY_FILES),
      }),
    );
    await page.route('**/data/live/covered.json*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: morningCovered(BEFORE_UNDER_WAY_FILES),
      }),
    );
    return { context, page, problems };
  }

  test('a take-away under 3 points looks like a take-away in dark and Daylight, never like the carried base or an up step (LR-V3)', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    for (const scheme of ['dark', 'light'] as const) {
      const { context, page, problems } = await sierraPage(
        browser,
        scheme,
        sierraPredictions(BEFORE_UNDER_WAY_FILES, 'advisory'),
        sierraStanding(),
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      await page.goto(`${site}?school=201014000137`);
      const rows = section.locator('.why .sum > li');
      await expect(rows.locator('.amount')).toHaveText(['10%', '−1', '+3', '+6', '+1'], {
        timeout: 60_000,
      });
      expect(
        (await page.evaluate(() => document.documentElement.dataset.theme ?? '')) === 'daylight',
      ).toBe(scheme === 'light');
      // The −1 row: the carried base to 9%, then the small take-away ending at the old 10%.
      const small = rows.nth(1).locator('.seg.is-off.is-small');
      await expect(small).toHaveCount(1);
      await expect(rows.nth(2).locator('.seg.is-off.is-small')).toHaveCount(0);
      const seen = await section.evaluate((node) => {
        // Any CSS color as sRGB 0 to 255, through a canvas (color-mix included).
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx === null) throw new Error('no canvas');
        const rgb = (color: string): number[] => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = '#000';
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
        };
        const colorIn = (text: string): string => {
          const found = /(rgba?\([^)]*\)|color\([^)]*\)|#[0-9a-f]{3,8})/iu.exec(text);
          if (found === null) throw new Error(`no color in ${text}`);
          return found[1] ?? '';
        };
        const steps = node.querySelectorAll('.why .sum > li');
        const style = (selector: string, n: number): CSSStyleDeclaration => {
          const seg = steps[n]?.querySelector(selector);
          if (seg === null || seg === undefined) throw new Error(`no ${selector}`);
          return getComputedStyle(seg);
        };
        const mark = style('.seg.is-small', 1);
        const box = steps[1]?.querySelector('.seg.is-small')?.getBoundingClientRect();
        const above = steps[0]?.querySelector('.seg.is-base')?.getBoundingClientRect();
        const one = steps[1]?.querySelector('.track')?.getBoundingClientRect();
        return {
          right: box?.right ?? 0,
          aboveEnd: above?.right ?? -100,
          pointPx: (one?.width ?? 0) / 100,
          base: rgb(style('.seg.is-base', 1).backgroundColor),
          up: rgb(style('.seg.is-up', 2).backgroundColor),
          stripe: rgb(colorIn(mark.backgroundImage)),
          outline: rgb(colorIn(mark.boxShadow)),
          fill: mark.backgroundColor,
          width: box?.width ?? 0,
        };
      });
      // Clearly apart: some channel at least 40 levels off from both the base and the up step.
      const apart = (a: number[], b: number[]): boolean =>
        a.some((value, i) => Math.abs(value - (b[i] ?? 0)) >= 40);
      for (const part of [seen.stripe, seen.outline]) {
        expect([scheme, part, apart(part, seen.base), apart(part, seen.up)]).toEqual([
          scheme,
          part,
          true,
          true,
        ]);
      }
      // A strike over the track, never a solid fill like the base or an up step.
      expect(seen.fill).toBe('rgba(0, 0, 0, 0)');
      expect(seen.width).toBeGreaterThanOrEqual(8);
      // It ends where the row above ended (the old 10%), its 8 px reaching back toward 9%,
      // never past the old total.
      expect(Math.abs(seen.right - seen.aboveEnd)).toBeLessThanOrEqual(1);
      expect(seen.width).toBeLessThanOrEqual(Math.max(8, seen.pointPx) + 1);
      if (process.env.SNOWLIGHT_STEPS_SHOT !== undefined) {
        // The sheet at full height, the −1 and +3 rows in view, for the picture only.
        await panel.locator('button.grip').tap();
        await page.waitForTimeout(900);
        await rows.nth(1).evaluate((node) => {
          node.scrollIntoView({ block: 'center' });
        });
        await page.waitForTimeout(400);
        const one = await rows.nth(1).boundingBox();
        const two = await rows.nth(2).boundingBox();
        if (one !== null && two !== null) {
          await page.screenshot({
            path: `${process.env.SNOWLIGHT_STEPS_SHOT}-small-${scheme}.png`,
            clip: { x: 0, y: one.y - 8, width: 390, height: two.y + two.height - one.y + 16 },
          });
        }
      }
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('the quiet line names how often the alerts come, the snow and the ice and cold that joined it, whole at 390 px in dark and Daylight', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    // SYNTHETIC: Olathe's Wednesday at the usual 10%: as many advisories as a typical district,
    // no region row, about the usual snow and a little ice and cold, none of it in the chance.
    const predictions = JSON.parse(sierraPredictions(BEFORE_UNDER_WAY_FILES, 'private')) as {
      districts: { days: Record<string, unknown>[] }[];
    };
    const olathe = predictions.districts[0];
    if (olathe === undefined) throw new Error('no Olathe');
    olathe.days[1] = {
      state: 'forecast',
      p_no_school: 0.1,
      p_delay: 0.1,
      reasons: [],
      hours: STEPS_HOURS,
      why: {
        base: { kind: 'class', points: 10, weather: 'advisory' },
        reasons: [],
        snow: 0.9,
        feels: 13,
        ice: 0.05,
      },
    };
    const standing = JSON.parse(sierraStanding()) as Record<string, unknown>;
    const quietStanding = JSON.stringify({
      ...standing,
      region_delta: { advisory: [], warning: [], cold: [] },
      region: { advisory: [], warning: [], cold: [] },
      winter: Array.from({ length: STAMP.districts }, (_, i) =>
        i === 1 ? [5.7, 1, 0] : [4, 1.4, 0.3],
      ),
    });
    for (const scheme of ['dark', 'light'] as const) {
      const { context, page, problems } = await sierraPage(
        browser,
        scheme,
        JSON.stringify(predictions),
        quietStanding,
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      await page.goto(`${site}?school=201014000137`);
      const rows = section.locator('.why .sum > li');
      await expect(rows.locator('.amount')).toHaveText(['10%'], { timeout: 60_000 });
      // The start is the whole chance: it sets it (LR-V2).
      await expect(section.locator('.reason')).toHaveText(
        chanceFormat.plain.headline.start('advisory', 'Wednesday'),
      );
      const quiet = section.locator('.quiet');
      await expect(quiet).toHaveText(
        'How often winter advisories come here does not change the chance. The National Weather Service forecast’s snow, ice or cold does not change it. The snow is about usual here.',
      );
      await expect(section.locator('button.fold')).toHaveCount(0);
      // Whole: it wraps inside the card, nothing clipped or spilling onto the past days.
      const fit = await section.evaluate((node) => {
        const line = node.querySelector('.quiet');
        const why = node.querySelector('.why');
        const habit = node.querySelector('.habit');
        if (line === null || why === null || habit === null) return null;
        const box = line.getBoundingClientRect();
        return {
          lines: Math.round(box.height / parseFloat(getComputedStyle(line).lineHeight)),
          clipped: line.scrollHeight - line.clientHeight,
          spill: why.scrollHeight - why.clientHeight,
          right: box.right <= why.getBoundingClientRect().right + 0.5,
          above: box.bottom <= habit.getBoundingClientRect().top + 0.5,
        };
      });
      expect(fit).not.toBeNull();
      expect(fit?.lines ?? 0).toBeGreaterThanOrEqual(2);
      expect(fit?.lines ?? 9).toBeLessThanOrEqual(4);
      expect(fit?.clipped ?? 9).toBeLessThanOrEqual(0);
      expect(fit?.spill ?? 9).toBeLessThanOrEqual(4);
      expect([fit?.right, fit?.above]).toEqual([true, true]);
      const height = await whyHeight(panel);
      if (process.env.SNOWLIGHT_STEPS_SHOT !== undefined) {
        // The sheet at full height, the why and the past days in view, for the picture only.
        await panel.locator('button.grip').tap();
        await page.waitForTimeout(900);
        await section.locator('.why').evaluate((node) => {
          node.scrollIntoView({ block: 'start' });
        });
        await page.waitForTimeout(400);
        const why = await section.locator('.why').boundingBox();
        const habit = await section.locator('.habit').boundingBox();
        if (why !== null && habit !== null) {
          await page.screenshot({
            path: `${process.env.SNOWLIGHT_STEPS_SHOT}-quiet-${scheme}.png`,
            clip: { x: 0, y: why.y - 8, width: 390, height: habit.y + habit.height - why.y + 16 },
          });
        }
        console.warn(`steps quiet ${scheme}: ${String(Math.round(height))} px`);
      }
      expect(height).toBeLessThanOrEqual(1250);
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('the chance section the evening of a closed day: the status first, then tomorrow’s chance and its cold night', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: ZONE,
    });
    const page = await context.newPage();
    await fixDate(page, EVENING);
    const { problems } = watch(page);
    // The staged live file, from that morning: Border Star closed Monday.
    await page.goto(`${site}?school=291640000557`);
    const panel = page.locator('aside.detail');
    const section = panel.locator('.chance');
    await expect(section.locator('.number')).toHaveText('22%', { timeout: 60_000 });
    await expect(section.locator('.status .headline')).toHaveText([copy.statusLine.closed.today]);
    await expect(section.locator('.status .glyph.is-closed')).toHaveCount(1);
    const status = await section.locator('.status').boundingBox();
    const hero = await section.locator('.hero').boundingBox();
    expect((status?.y ?? 0) + (status?.height ?? 0)).toBeLessThanOrEqual(hero?.y ?? 0);
    await expect(section.locator('.meaning')).toContainText(chanceFormat.chanceOn('2026-01-13'));
    await expect(section.locator('.change')).toHaveText(
      chanceFormat.moved({
        previous: 0.3,
        current: 0.22,
        at: new Date('2026-01-12T15:00:00Z'),
        now: EVENING,
        zones: { school: ZONE, viewer: ZONE },
      }) ?? '',
    );
    await expect(section.locator('.moment')).toHaveText([
      `${format.time(new Date('2026-01-12T12:00:00Z'), ZONE)} Snow stopped, 8 inches in all`,
    ]);
    await expect(section.locator('.chart .words.is-announces')).toHaveText(
      chanceFormat.announcesKey(
        new Date('2026-01-13T11:30:00Z'),
        { school: ZONE, viewer: ZONE },
        EVENING,
      ),
    );
    // How cold, and when the snow stopped, are the chart's and the timeline's.
    await expect(section.locator('.sum > li').nth(1).locator('.name')).toHaveText(
      'When the snow ends',
    );
    await expect(section.locator('.sum > li').nth(1).locator('.amount')).toHaveText('−8');
    await expect(section.locator('.sum > li').nth(1).locator('.says')).toHaveText(
      'The snow has stopped. The plows get a full day. So the chance goes down.',
    );
    await expect(section.locator('.sum > li').nth(2).locator('.amount')).toHaveText('+6');
    await expect(section.locator('.sum > li').nth(2).locator('.says')).toHaveText(
      'It will be cold at the bus stop Tuesday morning. So the chance goes up.',
    );
    const chart = section.locator('.chart');
    await expect(chart.locator('figcaption')).toHaveText(chanceCopy.coldTonight);
    await expect(chart.locator('.col.is-below')).toHaveCount(11);
    await expect(chart.locator('.words .value')).toHaveText(chanceFormat.degrees(-8));
    await expect(chart.locator('.key')).toHaveCount(0);
    const numbers = (await section.locator('.sum .num').allTextContents()).map((text) =>
      Number(text.replace('−', '-').replace('%', '')),
    );
    expect(numbers.reduce((sum, n) => sum + n, 0)).toBe(22);
    await expect(section.locator('.delay')).toHaveText(chanceFormat.delayInstead(0.31));
    // The rest of the panel is as it was: the district, and no chance card of the old kind.
    await expect(panel.locator('.fact dd').first()).toHaveText('Kansas City 33');
    await expect(panel.locator('.outlook')).toHaveCount(0);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the chance chart at 320, 390 and 460 px: for nights long and short, its words fit and none meet', async ({
    browser,
  }) => {
    // Three first flights into streets, and five nights at each width.
    test.setTimeout(720_000);
    const layouts = [
      { phone: true, widths: [320, 390], viewer: ZONE },
      // The panel beside the map on a wide screen: 460 px.
      { phone: false, widths: [1440], viewer: ZONE },
      // A viewer in New York: every time the school's, with "CT" after it, at the narrowest.
      { phone: true, widths: [320], viewer: 'America/New_York' },
    ];
    for (const { phone, widths, viewer } of layouts) {
      const height = phone ? 844 : 900;
      const context = await browser.newContext({
        viewport: { width: widths[0] ?? 390, height },
        ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
        timezoneId: viewer,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await fixDate(page, SHAPE_NOW);
      const { problems } = watch(page);
      let body = '';
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body }),
      );
      const panel = page.locator('aside.detail');
      const chart = panel.locator('.chance .chart');
      for (const [i, shape] of NIGHT_SHAPES.entries()) {
        body = shapedPredictions(shape);
        await page.setViewportSize({ width: widths[0] ?? 390, height });
        if (i === 0) {
          await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
        } else {
          await showSchool(page, null);
          await expect(panel).toHaveCount(0);
          await showSchool(page, SHAWNEE_MISSION_EAST);
        }
        const last = shape.values.at(-1) ?? 0;
        const value =
          shape.range !== null
            ? chanceFormat.inches(shape.range[0], shape.range[1])
            : shape.kind === 'snow_total'
              ? chanceFormat.inches(last)
              : chanceFormat.degrees(last);
        await expect(chart.locator('.words .value'), shape.name).toHaveText(value, {
          timeout: 60_000,
        });
        await expect(chart.locator('.col'), shape.name).toHaveCount(shape.bars);
        // The heaviest hours' key row on a snowy night; none on a cold one.
        await expect(chart.locator('.key .row'), shape.name).toHaveCount(
          shape.heavy === null ? 0 : 1,
        );
        if (viewer !== ZONE) {
          await expect(chart.locator('.time.is-end'), shape.name).toHaveText(/\sCT$/u);
        }
        for (const width of widths) {
          await page.setViewportSize({ width, height });
          const panelWidth = phone ? width : 460;
          await expect
            .poll(async () => (await panel.boundingBox())?.width)
            .toBeCloseTo(panelWidth, 0);
          await expectChartFits(page, `${shape.name}, ${String(panelWidth)} px, ${viewer}`);
        }
      }
      // With workers blocked (so each night comes from the route), the app says so once it
      // tries to register its own; nothing else.
      expect(
        problems.filter((line) => !line.includes('Service Worker registration blocked')),
      ).toEqual([]);
      await context.close();
    }
  });

  test('on a phone a school opens in a sheet half up, over the map with the school in the middle of what it leaves, and the sheet drags', async ({
    browser,
  }) => {
    // Two pages' first frames of streets.
    test.setTimeout(240_000);
    const context = await browser.newContext({
      ...devices['Pixel 7'],
      timezoneId: 'America/Chicago',
    });
    const page = await context.newPage();
    const { problems } = watch(page);
    const touch = await context.newCDPSession(page);
    /** A finger put down at (x, from), moved to (x, to) over `ms`, and lifted. */
    const drag = async (x: number, from: number, to: number, ms: number): Promise<void> => {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y: from }],
      });
      const steps = Math.max(2, Math.round(ms / 16));
      for (let step = 1; step <= steps; step++) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: from + ((to - from) * step) / steps }],
        });
        await page.waitForTimeout(16);
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    const sheet = page.locator('aside.detail');
    const grip = sheet.locator('.grip');
    const sheetTop = async (): Promise<number> => (await sheet.boundingBox())?.y ?? Number.NaN;
    const opensAt = height - Math.round(height / 2);

    // A link with no view: the map goes to the school, which lands on its streets in the middle
    // of the map between the search field and the sheet, as a search pick lands.
    await page.goto(`${site}?school=${WRENWOOD_HILL}`);
    await expect(sheet.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    await expect(grip).toHaveAttribute('aria-expanded', 'false');
    const barBottom = await page
      .locator('.bar')
      .evaluate((bar) => bar.getBoundingClientRect().bottom);
    await expect.poll(sheetTop).toBeCloseTo(opensAt, 0);
    await expect.poll(() => viewAt(page), { timeout: FIRST_FLIGHT_MS }).not.toBeNull();
    const school = await page.evaluate(() => {
      const map = window.snowlightMap;
      if (map === undefined) throw new Error('no map');
      const point = map.project([-94.580311, 39.033929]);
      return { x: point.x, y: point.y, zoom: map.getZoom() };
    });
    expect(school.zoom).toBeCloseTo(15, 1);
    expect(Math.abs(school.x - width / 2)).toBeLessThan(4);
    expect(Math.abs(school.y - (barBottom + opensAt) / 2)).toBeLessThan(4);

    // Down by the grip: the name alone, and the most of the map in view.
    await drag(width / 2, opensAt + 12, height - 200, 400);
    await expect(sheet).toHaveAttribute('data-detent', 'peek');
    await expect.poll(sheetTop).toBeGreaterThan(height - 260);
    // Its top once it has glided to rest: read on the way down, the drag up by the name below
    // starts above the sheet when the glide ends first, and the sheet stays at the peek.
    await arrived(sheet);
    const peekTop = await sheetTop();
    const name = await sheet.locator('h2').boundingBox();
    expect((name?.y ?? height) + (name?.height ?? 0)).toBeLessThan(height);
    // Up by the name, most of the way: open again.
    await drag(width / 2, peekTop + 40, opensAt + 60, 400);
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    await expect.poll(sheetTop).toBeCloseTo(opensAt, 0);
    // The grip takes it up to just under the search field, and says so.
    await grip.tap();
    await expect(sheet).toHaveAttribute('data-detent', 'full');
    await expect(grip).toHaveAttribute('aria-expanded', 'true');
    await expect(grip).toHaveAttribute('aria-label', copy.detail.less);
    await expect.poll(sheetTop).toBeCloseTo(barBottom + 12, 0);
    // Dragged down by the name, even at full height: open.
    const named = await sheet.locator('h2').boundingBox();
    const nameY = (named?.y ?? 0) + 8;
    await drag(width / 2, nameY, nameY + 220, 300);
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    await expect.poll(sheetTop).toBeCloseTo(opensAt, 0);
    // Its buttons take a tap: a thumb's height, and the pin pins.
    const pin = sheet.locator('.action').first();
    expect((await pin.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await pin.tap();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    // Pulled down past the name, it goes, and the school leaves the address.
    await drag(width / 2, opensAt + 12, height - 8, 300);
    await expect(sheet).toHaveCount(0);
    expect(addressOf(page.url()).get('school')).toBeNull();

    // On the made-up storm day: the answer (today's status and the chance of a closure) is above
    // the fold as the sheet opens, and the buttons come after it.
    const stormy = await context.newPage();
    const stormProblems = watch(stormy).problems;
    const stormFailed = failedRequests(stormy);
    await fixDate(stormy, SYNTHETIC_NOW);
    await stormy.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
    const panel = stormy.locator('aside.detail');
    await expect(panel.locator('.status .headline'))
      .toHaveText([copy.statusLine.delayed.today], { timeout: FIRST_FLIGHT_MS })
      .catch(async (error: unknown) => {
        throw await withPageState(error, stormy, stormFailed, stormProblems);
      });
    await expect(panel).toHaveAttribute('data-detent', 'open');
    await expect.poll(async () => (await panel.boundingBox())?.y).toBeCloseTo(opensAt, 0);
    const bottomOf = async (selector: string): Promise<number> => {
      const box = await panel.locator(selector).boundingBox();
      return (box?.y ?? Number.POSITIVE_INFINITY) + (box?.height ?? 0);
    };
    expect(await bottomOf('.head')).toBeLessThan(height);
    expect(await bottomOf('.status')).toBeLessThan(height);
    // The made-up chances file gives Wrenwood Hill no entry of its own: no chance card.
    await expect(panel.locator('.outlook')).toHaveCount(0);
    expect((await panel.locator('.actions').boundingBox())?.y).toBeGreaterThan(
      await bottomOf('.status'),
    );
    // Its close button: the sheet glides away, and the school leaves the address.
    await panel.locator('.close').tap();
    await expect(panel).toHaveCount(0);
    expect(addressOf(stormy.url()).get('school')).toBeNull();
    expect(problems).toEqual([]);
    expect(stormProblems).toEqual([]);
    await context.close();
  });

  // Each request a school's panel needs, failed once, as a phone on a poor connection or a host
  // having a bad moment fails one: refused (no answer at all), answered with a server's error
  // (a 503), or for a style sheet never answered. The panel and its status come all the same, a
  // while later (each part is asked for again, src/app/late-code.ts, src/app/school.ts), with
  // the nearby school's light, the request is made again, and every style sheet the page holds
  // is in. The page's worker is blocked, so its routes see every request.
  for (const [what, failedAs, how] of [
    ['the app’s code (app/boot.ts)', 'src/app/boot.ts', 'refused'],
    ['the panel’s view code (app/school.ts)', /\/assets\/school-[\w-]{7}\.js(?:\?|$)/u, 'refused'],
    [
      'the panel’s code (ui/DetailPanel.svelte)',
      /\/assets\/DetailPanel-[\w-]{7}\.js(?:\?|$)/u,
      'refused',
    ],
    ['the panel’s style sheet', /\/assets\/DetailPanel-[\w-]{7}\.css(?:\?|$)/u, 'refused'],
    ['the panel frame’s code', /\/assets\/PanelShell-[\w-]{7}\.js(?:\?|$)/u, 'refused'],
    ['the panel frame’s style sheet', /\/assets\/PanelShell-[\w-]{7}\.css(?:\?|$)/u, 'refused'],
    ['the legal links’ code', /\/assets\/LegalLinks-[\w-]{7}\.js(?:\?|$)/u, 'refused'],
    ['the legal links’ style sheet', /\/assets\/LegalLinks-[\w-]{7}\.css(?:\?|$)/u, 'refused'],
    ['the chance words’ code', /\/assets\/copy-chance-[\w-]{7}\.js(?:\?|$)/u, 'refused'],
    ['the live files’ code (data/live.ts)', /\/assets\/live-[\w-]{7}\.js(?:\?|$)/u, 'refused'],
    ['the school records’ index', /\/data\/schools\/details\/index\.json(?:\?|$)/u, 'refused'],
    ['the school records’ shard', /\/data\/schools\/details\/0\.json(?:\?|$)/u, 'refused'],
    ['the closings file', /\/data\/live\/closings\.json(?:\?|$)/u, 'refused'],
    ['the covered file', /\/data\/live\/covered\.json(?:\?|$)/u, 'refused'],
    ['the predictions file', /\/data\/predictions\/latest\.json(?:\?|$)/u, 'refused'],
    ['the directory', /\/data\/schools\/meta\.json(?:\?|$)/u, 'refused'],
    ['the directory’s points', /\/data\/schools\/points\.bin(?:\?|$)/u, 'refused'],
    ['the school records’ index', /\/data\/schools\/details\/index\.json(?:\?|$)/u, 'server error'],
    ['the school records’ shard', /\/data\/schools\/details\/0\.json(?:\?|$)/u, 'server error'],
    ['the closings file', /\/data\/live\/closings\.json(?:\?|$)/u, 'server error'],
    ['the covered file', /\/data\/live\/covered\.json(?:\?|$)/u, 'server error'],
    ['the predictions file', /\/data\/predictions\/latest\.json(?:\?|$)/u, 'server error'],
    ['the directory', /\/data\/schools\/meta\.json(?:\?|$)/u, 'server error'],
    ['the panel’s style sheet', /\/assets\/DetailPanel-[\w-]{7}\.css(?:\?|$)/u, 'stalled'],
    ['the panel frame’s style sheet', /\/assets\/PanelShell-[\w-]{7}\.css(?:\?|$)/u, 'stalled'],
  ] as const) {
    test(`a school's link opens its panel and its status when ${failing(what, how)}`, async ({
      browser,
    }) => {
      // The panel waits on the page's first frames of streets (FIRST_FLIGHT_MS).
      test.setTimeout(240_000);
      const matching =
        typeof failedAs === 'string' ? chunkHolding(path.join(root, 'site'), failedAs) : failedAs;
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      const failed = failedRequests(page);
      if (WHOLE_FILE.test(matching.source)) await withoutOwnFile(page);
      const failures = await failOnce(page, matching, how);
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
      const panel = page.locator('aside.detail');
      // A part asked for again comes a second later (app/tries.ts TRY_TIMES.wait), or a sheet
      // that never answered three (past a try's deadline).
      await expect(panel.locator('.status .headline'))
        .toHaveText([copy.statusLine.delayed.today], { timeout: FIRST_FLIGHT_MS })
        .catch(async (error: unknown) => {
          throw await withPageState(error, page, failed, problems);
        });
      await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
      // The school nearest it, keyed with its status today (SYNTHETIC: closed): of its own
      // district, so with the answer, before the directory is asked for (app/school.ts nearbyZone).
      const nearest = panel.locator('.near .glyph.is-closed');
      await expect(nearest).toHaveCount(1, { timeout: FIRST_FLIGHT_MS });
      // It failed, and was asked for again: a retry that fetches anew, not a kept failure (a file
      // the status needs nothing of, as the covered file, a second later: app/school.ts
      // readAgain).
      await expect.poll(() => failures.length, { timeout: FIRST_FLIGHT_MS }).toBe(1);
      await expect
        .poll(() => requests.filter((url) => matching.test(url)).length)
        .toBeGreaterThanOrEqual(2);
      expect(failures).toHaveLength(1);
      await expect(nearest).toHaveCount(1);
      // Every style sheet the page holds has loaded: the panel is drawn as it should be.
      await expectSheetsIn(page);
      expect(await panel.evaluate((element) => getComputedStyle(element).position)).not.toBe(
        'static',
      );
      // Nothing failed but the request refused, and no promise was left failing unheard. (The
      // map cancels tiles it no longer needs, and the page a sheet it no longer waits for: those
      // the page called off itself.)
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual(
        how === 'refused' ? failures.map((url) => `net::ERR_FAILED ${url}`) : [],
      );
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // The same for a district's panel, whose code, style sheet, directory and school records the
  // school panel's share the ways of: each failed once, the panel, its name and what each of its
  // schools is come all the same.
  for (const [what, matching, how] of [
    [
      'the district panel’s view code (app/district.ts)',
      /\/assets\/district-[\w-]{7}\.js(?:\?|$)/u,
      'refused',
    ],
    [
      'the district panel’s code (ui/district-host.ts)',
      /\/assets\/district-host-[\w-]{7}\.js(?:\?|$)/u,
      'refused',
    ],
    [
      'the district panel’s style sheet',
      /\/assets\/district-host-[\w-]{7}\.css(?:\?|$)/u,
      'refused',
    ],
    ['the directory', /\/data\/schools\/meta\.json(?:\?|$)/u, 'refused'],
    ['the directory’s points', /\/data\/schools\/points\.bin(?:\?|$)/u, 'refused'],
    ['the school records’ index', /\/data\/schools\/details\/index\.json(?:\?|$)/u, 'refused'],
    ['the school records’ shard', /\/data\/schools\/details\/0\.json(?:\?|$)/u, 'refused'],
    ['the directory', /\/data\/schools\/meta\.json(?:\?|$)/u, 'server error'],
    ['the school records’ index', /\/data\/schools\/details\/index\.json(?:\?|$)/u, 'server error'],
    ['the school records’ shard', /\/data\/schools\/details\/0\.json(?:\?|$)/u, 'server error'],
    [
      'the district panel’s style sheet',
      /\/assets\/district-host-[\w-]{7}\.css(?:\?|$)/u,
      'stalled',
    ],
  ] as const) {
    test(`a district's link opens its panel when ${failing(what, how)}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      const failed = failedRequests(page);
      if (WHOLE_FILE.test(matching.source)) await withoutOwnFile(page);
      const failures = await failOnce(page, matching, how);
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?district=2011640`);
      const panel = page.locator('aside.detail');
      await expect(panel.locator('h2.name'))
        .toHaveText('Shawnee Mission Public Schools', { timeout: FIRST_FLIGHT_MS })
        .catch(async (error: unknown) => {
          throw await withPageState(error, page, failed, problems);
        });
      // What its school is, from the school records, read again after a read that got no answer.
      await expect(panel.locator('button.school .kind')).toHaveText(
        [`${copy.detail.publicSchool} · ${format.grades('09', '12')}`],
        { timeout: FIRST_FLIGHT_MS },
      );
      expect(failures).toHaveLength(1);
      await expect
        .poll(() => requests.filter((url) => matching.test(url)).length)
        .toBeGreaterThanOrEqual(2);
      await expectSheetsIn(page);
      expect(await panel.evaluate((element) => getComputedStyle(element).position)).not.toBe(
        'static',
      );
      // (The map cancels tiles it no longer needs: those are the map's own.)
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual(
        how === 'refused' ? failures.map((url) => `net::ERR_FAILED ${url}`) : [],
      );
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // What search needs at the first tap on its field, each failed once: the text typed is found all
  // the same, its list drawn as it should be, with nothing typed again (src/app/search.ts). The
  // list's code is failed twice: its preload takes the first, and its import asks again by itself.
  for (const [what, matching, how, times] of [
    ['its results list’s code', /\/assets\/SearchResults-[\w-]{7}\.js(?:\?|$)/u, 'refused', 2],
    [
      'its results list’s style sheet',
      /\/assets\/SearchResults-[\w-]{7}\.css(?:\?|$)/u,
      'refused',
      1,
    ],
    ['its client’s code', 'src/search/client.ts', 'refused', 1],
    ['its worker’s code', /\/assets\/worker-[\w-]+\.js(?:\?|$)/u, 'refused', 1],
    ['its index', /\/data\/search-index\.bin(?:\?|$)/u, 'refused', 1],
    ['its index', /\/data\/search-index\.bin(?:\?|$)/u, 'server error', 1],
  ] as const) {
    const name = failing(what, how).replace(/once$/u, times === 2 ? 'twice' : 'once');
    test(`search finds the school typed when ${name}`, async ({ browser }) => {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      const page = await context.newPage();
      const { problems } = watch(page);
      const failures = await failOnce(
        page,
        typeof matching === 'string' ? chunkHolding(path.join(root, 'site'), matching) : matching,
        how,
        times,
      );
      await page.goto(site);
      await waitForMap(page);
      const input = page.locator('input.search-input');
      await input.click();
      await input.pressSequentially('wrenwood');
      const results = page.locator('.results');
      await expect(results.getByRole('option').first()).toContainText('Wrenwood', {
        timeout: 15_000,
      });
      expect(failures).toHaveLength(times);
      expect(await results.evaluate((element) => getComputedStyle(element).position)).toBe(
        'absolute',
      );
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // An iPhone's keyboard covers the page's foot and shrinks only the visual viewport.
  test('the search results end above a phone’s keyboard and scroll to the last one, in Schools and in Flights', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const VISIBLE = 240;
    const context = await browser.newContext({
      viewport: { width: 390, height: 664 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const view = window.visualViewport;
      if (view === null) return;
      let height: number | null = null;
      Object.defineProperty(view, 'height', { get: () => height ?? window.innerHeight });
      (window as unknown as { keyboard: (visible: number) => void }).keyboard = (visible) => {
        height = visible;
        view.dispatchEvent(new Event('resize'));
      };
    });
    const reach = async (list: string, field: Locator, text: string): Promise<void> => {
      await field.click();
      await field.fill(text);
      const options = page.locator(`${list} [role="option"]`);
      await expect(options.nth(1)).toBeVisible({ timeout: 30_000 });
      await page.evaluate((visible) => {
        (window as unknown as { keyboard: (visible: number) => void }).keyboard(visible);
      }, VISIBLE);
      const bottom = (of: Locator): Promise<number> =>
        of.evaluate((element) => element.getBoundingClientRect().bottom);
      await expect.poll(() => bottom(page.locator(list))).toBeLessThanOrEqual(VISIBLE);
      await page.locator(list).evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      expect(await bottom(options.last())).toBeLessThanOrEqual(VISIBLE);
    };
    await page.goto(site);
    await waitForMap(page);
    await reach('.results', page.locator('input.search-input'), 'kansas');
    await page.goto(`${site}?mode=flights`);
    await reach(
      '.fl-results',
      page.getByRole('combobox', { name: 'Search an airport, flight or route' }),
      'San',
    );
    await context.close();
  });

  // The directory, or its points, never answered the first time: the read is given up once it
  // has had nothing for twenty seconds (data/files.ts READ_TIMEOUT_MS), both its requests with
  // it, and the panel that waits on it reads it again then (data/directory.ts loadDirectory),
  // rather than wait on the stalled one for as long as the page is open.
  for (const [what, matching] of [
    ['the directory', /\/data\/schools\/meta\.json(?:\?|$)/u],
    ['the directory’s points', /\/data\/schools\/points\.bin(?:\?|$)/u],
  ] as const) {
    test(`a school's panel keys the school nearest it with its status when ${failing(what, 'stalled')}: the directory is read again`, async ({
      browser,
    }) => {
      // Twenty seconds with nothing, then a try of the panel's (app/tries.ts), beside a first
      // flight into streets (FIRST_FLIGHT_MS).
      test.setTimeout(240_000);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      const failed = failedRequests(page);
      const failures = await failOnce(page, matching, 'stalled');
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
      const panel = page.locator('aside.detail');
      await expect(panel.locator('.status .headline'))
        .toHaveText([copy.statusLine.delayed.today], { timeout: FIRST_FLIGHT_MS })
        .catch(async (error: unknown) => {
          throw await withPageState(error, page, failed, problems);
        });
      // The school nearest it, keyed with its status today (SYNTHETIC: closed): with the answer,
      // and still once the directory is read again.
      const nearest = panel.locator('.near .glyph.is-closed');
      await expect(nearest)
        .toHaveCount(1, { timeout: FIRST_FLIGHT_MS })
        .catch(async (error: unknown) => {
          throw await withPageState(error, page, failed, problems);
        });
      await expect.poll(() => failures.length, { timeout: FIRST_FLIGHT_MS }).toBe(1);
      await expect
        .poll(() => requests.filter((url) => matching.test(url)).length, {
          timeout: FIRST_FLIGHT_MS,
        })
        .toBeGreaterThanOrEqual(2);
      expect(failures).toHaveLength(1);
      await expect(nearest).toHaveCount(1);
      // The stalled request was called off by the page itself; nothing else failed.
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual([]);
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });

    test(`a district's link opens its panel when ${failing(what, 'stalled')}: the directory is read again`, async ({
      browser,
    }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      const failed = failedRequests(page);
      await withoutOwnFile(page);
      const failures = await failOnce(page, matching, 'stalled');
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?district=2011640`);
      const panel = page.locator('aside.detail');
      await expect(panel.locator('h2.name'))
        .toHaveText('Shawnee Mission Public Schools', { timeout: FIRST_FLIGHT_MS })
        .catch(async (error: unknown) => {
          throw await withPageState(error, page, failed, problems);
        });
      await expect(panel.locator('button.school .kind')).toHaveText(
        [`${copy.detail.publicSchool} · ${format.grades('09', '12')}`],
        { timeout: FIRST_FLIGHT_MS },
      );
      await expect(panel).not.toHaveAttribute('aria-busy', 'true');
      expect(failures).toHaveLength(1);
      expect(requests.filter((url) => matching.test(url)).length).toBeGreaterThanOrEqual(2);
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual([]);
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // A part of the page's code lost to it, for this page's life or for a moment: some browsers keep
  // a module whose request failed failed for as long as the page is open, and the page then loads
  // again for it, as it opened (index.html snowlightLost); others ask again at the next import, and
  // it need not. Either way the visitor gets the panel, its status, the map and every style sheet,
  // and the page loads again once at most.

  /** What every one of these pages shows in the end, whichever way its browser took. */
  async function expectSchoolAndMap(
    page: Page,
    failed: readonly string[],
    problems: readonly string[],
  ): Promise<void> {
    const panel = page.locator('aside.detail');
    await expect(panel.locator('.status .headline'))
      .toHaveText([copy.statusLine.delayed.today], { timeout: FIRST_FLIGHT_MS })
      .catch(async (error: unknown) => {
        throw await withPageState(error, page, failed, problems);
      });
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
    await expectMapUp(page);
    await expectSheetsIn(page);
  }

  // The import's own request refused after its files have come: a script, not the fetch before it,
  // as when a worker stops as it answers. The app's own code is imported once a page
  // (src/App.svelte), so the page loads again for it in every browser.
  for (const [what, source, reloads] of [
    ['the app’s code (app/boot.ts)', 'src/app/boot.ts', [1]],
    ['the panel’s view code (app/school.ts)', 'src/app/school.ts', [0, 1]],
    ['the panel’s code (ui/DetailPanel.svelte)', 'src/ui/DetailPanel.svelte', [0, 1]],
  ] as const) {
    test(`a school's link opens its panel, its status and the map when the import of ${what} is refused once its file has come`, async ({
      browser,
    }) => {
      // Two loads of the page, each with its first frames of streets (FIRST_FLIGHT_MS).
      test.setTimeout(300_000);
      const refused = chunkHolding(path.join(root, 'site'), source);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems } = watch(page);
      const failed = failedRequests(page);
      const documents = documentsOf(page);
      const refusals: string[] = [];
      await page.route(refused, async (route) => {
        if (route.request().resourceType() !== 'script' || refusals.length > 0) {
          await route.fallback();
          return;
        }
        refusals.push(route.request().url());
        await route.abort('failed');
      });
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
      // The import made a request of its own, which this refused.
      await expect.poll(() => refusals.length, { timeout: FIRST_FLIGHT_MS }).toBe(1);
      await expectSchoolAndMap(page, failed, problems);
      expect(refusals).toHaveLength(1);
      // At the school's address each time, and marked only if it loaded again.
      expect(reloads).toContain(documents.length - 1);
      for (const url of documents) {
        expect(addressOf(url).get('school')).toBe(WRENWOOD_HILL);
      }
      expect(await lastLost(page)).toBe(
        documents.length === 1 ? null : String(SYNTHETIC_NOW.getTime()),
      );
      // (The map cancels tiles it no longer needs, and the first page's requests as it goes.)
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual(
        refusals.map((url) => `net::ERR_FAILED ${url}`),
      );
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // A chunk the app's code shares with the map's code or search's, whose first request, theirs,
  // is refused, and the page's first script, without which there is no app at all: for that one
  // the page loads again in every browser. In a tab that loaded again for a lost module eleven
  // minutes before (an installed app's tab stays open for days), as in a new one.
  for (const [what, source, before, reloads] of [
    [
      'the chunk holding data/files.ts, which the map’s code asks for first',
      'src/data/files.ts',
      11,
      [0, 1],
    ],
    [
      'the chunk holding map/basemap/bounds.ts, which the address store and the map’s code ask for first',
      'src/map/basemap/bounds.ts',
      11,
      [0, 1],
    ],
    ['the page’s first script', 'src/app/late-formats.ts', null, [1]],
  ] as const) {
    test(`a school's link opens its panel, its status and the map when ${what} is refused once${before === null ? '' : `, ${String(before)} minutes after the page last loaded again`}`, async ({
      browser,
    }) => {
      test.setTimeout(300_000);
      const refused = chunkHolding(path.join(root, 'site'), source);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const last = before === null ? null : SYNTHETIC_NOW.getTime() - before * 60_000;
      if (last !== null) await lostAt(context, last);
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      const failed = failedRequests(page);
      const documents = documentsOf(page);
      const failures = await failOnce(page, refused, 'refused');
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
      await expectSchoolAndMap(page, failed, problems);
      // Refused once, and asked for again.
      expect(failures).toHaveLength(1);
      expect(requests.filter((url) => refused.test(url)).length).toBeGreaterThanOrEqual(2);
      expect(reloads).toContain(documents.length - 1);
      for (const url of documents) {
        expect(addressOf(url).get('school')).toBe(WRENWOOD_HILL);
      }
      const unmarked = last === null ? null : String(last);
      expect(await lastLost(page)).toBe(
        documents.length === 1 ? unmarked : String(SYNTHETIC_NOW.getTime()),
      );
      // (The map cancels tiles it no longer needs, and the first page's requests as it goes.)
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual(
        failures.map((url) => `net::ERR_FAILED ${url}`),
      );
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // The same modules failed for as long as the first page is open, in every browser (breakModule):
  // the page loads again, exactly once, as it opened, and marks when. Eleven minutes after it last
  // did, too: not twice in a row is not once in a tab.
  for (const [what, source, before] of [
    ['the app’s code (app/boot.ts)', 'src/app/boot.ts', null],
    ['the panel’s view code (app/school.ts)', 'src/app/school.ts', null],
    ['the panel’s code (ui/DetailPanel.svelte)', 'src/ui/DetailPanel.svelte', null],
    ['the chunk holding data/files.ts', 'src/data/files.ts', 11],
    ['the chunk holding map/basemap/bounds.ts', 'src/map/basemap/bounds.ts', 11],
  ] as const) {
    test(`a school's link whose page has lost ${what} for good loads again, once, and opens its panel, its status and the map${before === null ? '' : `, ${String(before)} minutes after it last did`}`, async ({
      browser,
    }) => {
      test.setTimeout(300_000);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      if (before !== null) await lostAt(context, SYNTHETIC_NOW.getTime() - before * 60_000);
      const page = await context.newPage();
      const { problems } = watch(page);
      const failed = failedRequests(page);
      const documents = documentsOf(page);
      const ran = await breakModule(
        page,
        chunkHolding(path.join(root, 'site'), source),
        () => documents.length < 2,
      );
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
      await expectSchoolAndMap(page, failed, problems);
      expect(ran).toHaveLength(1);
      expect(documents.map((url) => addressOf(url).get('school'))).toEqual([
        WRENWOOD_HILL,
        WRENWOOD_HILL,
      ]);
      // When it loaded again, by the page's clock: not again within ten minutes of that.
      expect(await lastLost(page)).toBe(String(SYNTHETIC_NOW.getTime()));
      expect(failed.filter((request) => !request.startsWith('net::ERR_ABORTED '))).toEqual([]);
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // A part of the map's code refused once, as a poor connection drops one: it is asked for again
  // (src/map/basemap/load.ts askAgain), or, in a browser that keeps the module failed, the page
  // loads again for it once those tries are over, half a minute on (src/app/map-lost.ts).
  for (const [what, matching] of [
    ['the map’s code (map/basemap/index.ts)', 'src/map/basemap/index.ts'],
    ['MapLibre’s shared module', /\/assets\/maplibre-shared-[\w-]+\.js(?:\?|$)/u],
  ] as const) {
    test(`the map comes when ${failing(what, 'refused')}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const chunk =
        typeof matching === 'string' ? chunkHolding(path.join(root, 'site'), matching) : matching;
      const context = await browser.newContext({ serviceWorkers: 'block' });
      const page = await context.newPage();
      const { problems, requests } = watch(page);
      const documents = documentsOf(page);
      const failures = await failOnce(page, chunk, 'refused');
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(site);
      await expectMapUp(page, MAP_GIVEN_UP_MS);
      expect(failures).toHaveLength(1);
      expect(requests.filter((url) => chunk.test(url)).length).toBeGreaterThanOrEqual(2);
      expect([1, 2]).toContain(documents.length);
      expect(await lastLost(page)).toBe(
        documents.length === 1 ? null : String(SYNTHETIC_NOW.getTime()),
      );
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // The bundled files are fetched, so every browser asks for one again: failed once, it comes in the
  // same page. Failed every time, the page loads again for it once, as for the map's code (below).
  for (const [what, matching] of [
    ['the bundled lines', /\/geo\/us-lines\.[\w-]+\.json(?:\?|$)/u],
    ['the bundled names', /\/geo\/us-names\.[\w-]+\.json(?:\?|$)/u],
  ] as const) {
    for (const how of ['refused', 'server error'] as const) {
      test(`the map comes in the same page when ${failing(what, how)}`, async ({ browser }) => {
        test.setTimeout(240_000);
        const context = await browser.newContext({ serviceWorkers: 'block' });
        const page = await context.newPage();
        const { problems, requests } = watch(page);
        const documents = documentsOf(page);
        const failures = await failOnce(page, matching, how);
        await page.goto(site);
        await expectMapUp(page);
        expect(failures).toHaveLength(1);
        expect(requests.filter((url) => matching.test(url)).length).toBeGreaterThanOrEqual(2);
        expect(documents).toHaveLength(1);
        expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
        await context.close();
      });
    }
  }

  // Flights hides Schools' controls from the first paint, and needs the map. Vite tells the page of
  // a failed import, and nothing but the map's loader of a failed file (ask-again.ts tellLost).
  for (const [what, matching] of [
    ['the bundled lines', /\/geo\/us-lines\.[\w-]+\.json(?:\?|$)/u],
    ['the bundled names', /\/geo\/us-names\.[\w-]+\.json(?:\?|$)/u],
  ] as const) {
    test(`with ${what} refused every time, a link to Flights shows Schools whole before the map is given up, and the page loads again once`, async ({
      browser,
    }) => {
      test.setTimeout(360_000);
      const context = await browser.newContext({ serviceWorkers: 'block' });
      const page = await context.newPage();
      const { problems } = watch(page);
      const documents = documentsOf(page);
      // What the page did, in its own order: how long each step took is not the claim.
      const steps: string[] = [];
      page.on('console', (message) => {
        if (message.text() === 'Schools whole') steps.push('Schools whole');
        else if (message.text().includes('map unavailable')) steps.push('map given up');
      });
      await page.addInitScript(() => {
        new MutationObserver(() => {
          if (!document.documentElement.hasAttribute('data-mode')) console.warn('Schools whole');
        }).observe(document, { subtree: true, attributeFilter: ['data-mode'] });
      });
      await page.route(matching, (route) => route.abort('failed'));
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?mode=flights`);
      await expect.poll(() => steps[0], { timeout: FIRST_FLIGHT_MS }).toBe('Schools whole');
      await expect(page.locator('input.search-input')).toBeVisible();
      await expect(page.locator('.menu-button')).toBeVisible();
      // Given up there, the page loads again at the address of what it shows; given up again, it
      // stays.
      await expect
        .poll(() => steps, { timeout: 2 * MAP_GIVEN_UP_MS })
        .toEqual(['Schools whole', 'map given up', 'map given up']);
      await page.waitForTimeout(3_000);
      expect(documents.map((url) => new URL(url).searchParams.get('mode'))).toEqual([
        'flights',
        null,
      ]);
      expect(await lastLost(page)).toBe(String(SYNTHETIC_NOW.getTime()));
      await expect(page.locator('input.search-input')).toBeVisible();
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  // The map comes once the names do, half a minute in: whoever uses Schools by then keeps it, and
  // with nothing of Schools in use the link opens Flights after all (src/modes/host.ts).
  for (const [what, uses] of [
    ['someone who opened a school meanwhile keeps it', true],
    ['the link still opens Flights with nothing of Schools in use', false],
  ] as const) {
    test(`with the bundled names lost a while, ${what}`, async ({ browser }) => {
      test.setTimeout(300_000);
      const context = await browser.newContext({
        timezoneId: 'America/Chicago',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const { problems } = watch(page);
      const documents = documentsOf(page);
      let lost = true;
      await page.route(/\/geo\/us-names\.[\w-]+\.json(?:\?|$)/u, async (route) => {
        if (lost) await route.abort('failed');
        else await route.fallback();
      });
      await fixDate(page, SYNTHETIC_NOW);
      await page.goto(`${site}?mode=flights`);
      const search = page.getByRole('combobox', { name: copy.search.placeholder });
      await expect(search).toBeVisible({ timeout: FIRST_FLIGHT_MS });
      const panel = page.locator('aside.detail');
      if (uses) {
        await search.fill('Wrenwood Hill');
        await page.getByRole('option').first().click();
        await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
      }
      expect(await page.evaluate(() => window.snowlightMap === undefined)).toBe(true);
      lost = false;
      await expectMapUp(page);
      // The switch is the modes' own code: it is there once that has chosen what to show.
      await expect(page.locator('.mode-switch')).toBeVisible();
      const mode = (): Promise<string | undefined> =>
        page.evaluate(() => document.documentElement.dataset.mode);
      const address = addressOf(page.url());
      if (uses) {
        expect(await mode()).toBeUndefined();
        expect(address.get('mode')).toBeNull();
        expect(address.get('school')).toBe(WRENWOOD_HILL);
        await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
        await expect(search).toHaveValue(/Wrenwood Hill/);
      } else {
        await expect.poll(mode).toBe('flights');
        expect(address.get('mode')).toBe('flights');
        await expect(page.locator('header.bar .fl-head')).toBeVisible();
      }
      expect(documents).toHaveLength(1);
      expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
      await context.close();
    });
  }

  test('the map’s code lost for as long as the page is open: the page loads again, once, and the map comes', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const { problems } = watch(page);
    const documents = documentsOf(page);
    const ran = await breakModule(
      page,
      chunkHolding(path.join(root, 'site'), 'src/map/basemap/index.ts'),
      () => documents.length < 2,
    );
    await fixDate(page, SYNTHETIC_NOW);
    await page.goto(site);
    await expectMapUp(page, MAP_GIVEN_UP_MS);
    expect(ran).toHaveLength(1);
    expect(documents).toHaveLength(2);
    expect(await lastLost(page)).toBe(String(SYNTHETIC_NOW.getTime()));
    expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
    await context.close();
  });

  test('the map’s code lost for as long as the page is open, under a school’s panel: the panel stays, and the page never loads again', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      timezoneId: 'America/Chicago',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const { problems } = watch(page);
    const documents = documentsOf(page);
    await breakModule(page, chunkHolding(path.join(root, 'site'), 'src/map/basemap/index.ts'));
    await fixDate(page, SYNTHETIC_NOW);
    await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
    // The page's word that it has given the map up: every try is over.
    await expect
      .poll(() => problems.filter((problem) => problem.includes('map unavailable')).length, {
        timeout: MAP_GIVEN_UP_MS,
      })
      .toBe(1);
    await expect(page.locator('aside.detail .status .headline')).toHaveText([
      copy.statusLine.delayed.today,
    ]);
    expect(documents).toHaveLength(1);
    expect(await lastLost(page)).toBeNull();
    expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
    await context.close();
  });

  test('a module lost again once the page has loaded again: it loads no more, and opens no panel it cannot show', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const refused = chunkHolding(path.join(root, 'site'), 'src/app/boot.ts');
    const context = await browser.newContext({
      timezoneId: 'America/Chicago',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const documents = documentsOf(page);
    const refusals: string[] = [];
    // Every import of the app's code fails; the fetches before them come.
    await page.route(refused, async (route) => {
      if (route.request().resourceType() !== 'script') {
        await route.fallback();
        return;
      }
      refusals.push(route.request().url());
      await route.abort('failed');
    });
    await fixDate(page, SYNTHETIC_NOW);
    await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
    await expect.poll(() => refusals.length, { timeout: FIRST_FLIGHT_MS }).toBe(2);
    // Not twice in a row: the page that loaded again stays, with no panel it cannot show.
    await page.waitForTimeout(3_000);
    expect(documents).toHaveLength(2);
    expect(refusals).toHaveLength(2);
    await expect(page.locator('aside.detail')).toHaveCount(0);
    await context.close();
  });

  // A panel's code lost to every page for good (it throws as it runs: breakModule), the
  // page having loaded again for it once: the panel is closed, and eleven minutes pass. The page
  // loads again for no panel the person no longer has open, however long it stays (late-code.ts
  // wanted): its tries stopped as the panel closed. Opened again from search, the panel asks
  // again, and the page loads again for it then, once.
  test('a panel’s code lost to the page for good: closed, it loads the page again no more, and picked again eleven minutes later, it does, once', async ({
    browser,
  }) => {
    test.setTimeout(360_000);
    const context = await browser.newContext({
      timezoneId: 'America/Chicago',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const { problems } = watch(page);
    const documents = documentsOf(page);
    // Each page that imports it runs it once.
    const ran = await breakModule(
      page,
      chunkHolding(path.join(root, 'site'), 'src/ui/DetailPanel.svelte'),
    );
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    await page.goto(`${site}?school=${WRENWOOD_HILL}&at=39.0313,-94.5803,15`);
    // Lost, the page loaded again; lost again there, it stays.
    await expect.poll(() => ran.length, { timeout: FIRST_FLIGHT_MS }).toBe(2);
    await page.waitForTimeout(3_000);
    expect(documents).toHaveLength(2);
    // Closed, as Escape closes a school whose panel has yet to show.
    await page.keyboard.press('Escape');
    await expect.poll(() => addressOf(page.url()).get('school'), { timeout: 10_000 }).toBeNull();
    // Eleven minutes on, past the ten that keep the page from loading again, and more than the
    // longest wait between two tries (app/tries.ts TRY_TIMES.longest) with no panel open.
    await page.clock.setFixedTime(new Date(SYNTHETIC_NOW.getTime() + 11 * 60_000));
    await page.waitForTimeout(40_000);
    expect(documents).toHaveLength(2);
    expect(ran).toHaveLength(2);
    // Opened again, picked from search: a panel waits on the code, so the page loads again for
    // it, at the school's address, and once only.
    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('wrenwood', { delay: 20 });
    await page.locator('[role="option"]').first().click();
    await expect.poll(() => documents.length, { timeout: FIRST_FLIGHT_MS }).toBe(3);
    expect(addressOf(documents[2] ?? '').get('school')).toBe(WRENWOOD_HILL);
    await expect.poll(() => ran.length, { timeout: FIRST_FLIGHT_MS }).toBe(3);
    await page.waitForTimeout(3_000);
    expect(documents).toHaveLength(3);
    expect(problems.filter((problem) => problem.startsWith('pageerror'))).toEqual([]);
    await context.close();
  });

  test('on a phone a control focused below the sheet’s fold takes the sheet up, and nothing scrolls the page out from under the search field', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ...devices['Pixel 7'],
      timezoneId: 'America/Chicago',
    });
    const page = await context.newPage();
    const { problems } = watch(page);
    const height = page.viewportSize()?.height ?? 0;
    const sheet = page.locator('aside.detail');
    const barTop = (): Promise<number> =>
      page.locator('.bar').evaluate((bar) => bar.getBoundingClientRect().top);
    const bottomOf = async (control: Locator): Promise<number> => {
      const box = await control.boundingBox();
      return (box?.y ?? Number.POSITIVE_INFINITY) + (box?.height ?? 0);
    };

    await page.goto(`${site}?school=${WRENWOOD_HILL}`);
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    const top = await barTop();
    // A scroll into view, as a test runner or an assistive tool asks for one, moves nothing.
    await sheet
      .locator('.action')
      .first()
      .evaluate((pin) => {
        pin.scrollIntoView({ block: 'center' });
      });
    expect(await barTop()).toBe(top);

    // Focus on the last control, as Tab gives it: below the fold until the sheet goes up.
    const last = sheet.locator('button, a').last();
    expect(await bottomOf(last)).toBeGreaterThan(height);
    await last.focus();
    await expect(sheet).toHaveAttribute('data-detent', 'full');
    await expect.poll(() => bottomOf(last)).toBeLessThan(height);
    expect(await barTop()).toBe(top);
    expect(await page.locator('.stage').evaluate((stage) => stage.scrollTop)).toBe(0);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the update time is the live file’s own time: live while recent, then when it was updated', async ({
    browser,
  }) => {
    const zone = 'America/Chicago';
    const generated = new Date('2026-01-12T12:42:00Z');
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const context = await browser.newContext({ viewport, timezoneId: zone });
      const page = await context.newPage();
      // Eight minutes after the file was made.
      await page.clock.setFixedTime(new Date('2026-01-12T12:50:00Z'));
      const { problems } = watch(page);
      await page.goto(site);
      await waitForMap(page);
      const updated = page.locator('.updated');
      await expect(updated).toHaveText(format.liveAt(generated, zone), { timeout: 30_000 });
      await expect(updated.locator('time')).toHaveAttribute('datetime', '2026-01-12T12:42:00Z');
      await expect(updated.locator('.dot')).toHaveCount(1);

      // On the search field's line at the right edge; on a phone, whose strip has no room for it
      // beside the mode switch, just under the field, at its right end.
      await expect(page.locator('.mode-switch')).toBeVisible({ timeout: 30_000 });
      const line = await updated.boundingBox();
      const field = await page.locator('.search').boundingBox();
      if (line === null || field === null) throw new Error('no box');
      if (viewport.width >= 720) {
        expect(Math.abs(line.y + line.height / 2 - (field.y + field.height / 2))).toBeLessThan(1);
        expect(Math.abs(viewport.width - 20 - (line.x + line.width))).toBeLessThan(3);
        expect(line.x).toBeGreaterThan(field.x + field.width + 100);
      } else {
        expect(line.y).toBeGreaterThan(field.y + field.height + 4);
        expect(line.y).toBeLessThan(field.y + field.height + 16);
        expect(Math.abs(field.x + field.width - 8 - (line.x + line.width))).toBeLessThan(3);
      }

      // Offline, it says so, and keeps the file's time.
      await context.setOffline(true);
      await expect(updated).toHaveText(
        format.offline(generated, zone, new Date('2026-01-12T12:50:00Z')),
      );
      await expect(updated.locator('.dot')).toHaveCount(0);
      await context.setOffline(false);
      await expect(updated).toHaveText(format.liveAt(generated, zone));
      expect(problems).toEqual([]);
      await context.close();
    }

    // That afternoon the same file is no longer live: the line says when it was updated.
    const later = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: zone,
    });
    const page = await later.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    await page.goto(site);
    await waitForMap(page);
    const updated = page.locator('.updated');
    await expect(updated).toHaveText(format.updatedAt(generated, zone, SYNTHETIC_NOW), {
      timeout: 30_000,
    });
    await expect(updated.locator('.dot')).toHaveCount(0);
    await later.close();
  });

  test('typing keeps the search field when the panel picked before comes in late', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/assets\/DetailPanel-[\w-]{7}\.js/u, async (route) => {
      await held;
      await route.continue();
    });
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    await page.goto(site);
    await waitForMap(page);
    const field = page.locator('input.search-input');
    await field.fill('wrenwood');
    await page.locator('.results').getByRole('option').first().click();
    await field.fill('');
    await field.pressSequentially('wren');
    release();
    await expect(page.locator('aside.detail')).toBeVisible({ timeout: 20_000 });
    await expect(field).toBeFocused();
    await page.keyboard.type('wood');
    await expect(field).toHaveValue('wrenwood');
    await context.close();
  });

  test('on a phone the update time is not drawn while a full sheet, the results or the menu covers its place', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    await page.goto(site);
    await waitForMap(page);
    const updated = page.locator('.updated');
    await expect(updated).toBeVisible({ timeout: 30_000 });
    await expect(updated).toHaveCSS('opacity', '1');
    await page.locator('button.menu-button').click();
    await expect(page.locator('aside.menu')).toBeVisible();
    await expect(updated).toHaveCSS('opacity', '0');
    await page.keyboard.press('Escape');
    await expect(updated).toHaveCSS('opacity', '1');
    await page.locator('input.search-input').fill('wrenwood');
    const first = page.locator('.results').getByRole('option').first();
    await expect(first).toBeVisible();
    await expect(updated).toHaveCSS('opacity', '0');
    await first.click();
    // The sheet at its first height leaves the line alone.
    const sheet = page.locator('aside.detail');
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    await expect(updated).toHaveCSS('opacity', '1');
    await sheet.locator('.grip').click();
    await expect(sheet).toHaveAttribute('data-detent', 'full');
    await expect(updated).toHaveCSS('opacity', '0');
    await context.close();
  });

  test('the update time at its longest keeps clear of the field, the menu’s button and the mode switch, and the list opens under the field', async ({
    browser,
  }) => {
    const zone = 'America/Chicago';
    const generated = new Date('2026-01-12T12:42:00Z');
    // The next day, so the line names the file's day; offline too, it runs longest.
    const nextDay = new Date('2026-01-13T15:00:00Z');

    /**
     * The line's words in full, at the page's right edge: from 1280 px inside the strip, right of
     * the mode switch, and narrower just under it. With the account's room kept or not, as builds
     * with an accounts API and without one are.
     */
    async function clearOfStrip(page: Page, width: number, where: string): Promise<void> {
      for (const accounts of [false, true]) {
        const at = await page.evaluate((kept) => {
          document.documentElement.toggleAttribute('data-accounts', kept);
          const box = (selector: string): { left: number; right: number; bottom: number } => {
            const found = document.querySelector(selector)?.getBoundingClientRect();
            if (found === undefined) throw new Error(`no ${selector}`);
            return { left: found.left, right: found.right, bottom: found.bottom };
          };
          const time = document.querySelector('.updated time');
          if (time === null) throw new Error('no update time');
          const range = document.createRange();
          range.selectNodeContents(time);
          const { left, right, top, bottom } = range.getBoundingClientRect();
          const clipped = time.scrollWidth > time.clientWidth;
          const room = getComputedStyle(document.documentElement).getPropertyValue(
            '--account-room',
          );
          document.documentElement.removeAttribute('data-accounts');
          return {
            words: { left, right, top, bottom, clipped },
            kept: room !== '',
            field: box('.search'),
            fieldTop: document.querySelector('.search')?.getBoundingClientRect().top ?? 0,
            strip: box('header.bar'),
            switcher: box('.mode-switch'),
          };
        }, accounts);
        const { words, field, switcher } = at;
        const here = `${where}${accounts ? ', account' : ''}`;
        expect(at.kept, here).toBe(accounts);
        expect(words.clipped, here).toBe(false);
        expect(words.left, here).toBeGreaterThanOrEqual(at.strip.left);
        if (width >= 1280) {
          expect(words.left, here).toBeGreaterThanOrEqual(switcher.right + 12);
          expect(Math.abs(width - 20 - (accounts ? 180 : 0) - words.right), here).toBeLessThan(4);
          expect(words.top, here).toBeGreaterThanOrEqual(at.fieldTop);
          expect(words.bottom, here).toBeLessThanOrEqual(field.bottom);
        } else {
          expect(words.top, here).toBeGreaterThanOrEqual(field.bottom + 4);
          expect(words.top, here).toBeGreaterThanOrEqual(switcher.bottom);
          expect(words.bottom - words.top, here).toBeLessThan(24);
          expect(Math.abs(at.strip.right - (width < 720 ? 8 : 0) - words.right), here).toBeLessThan(
            4,
          );
        }
      }
    }

    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 720, height: 900 },
      { width: 800, height: 900 },
      { width: 1024, height: 768 },
      { width: 1279, height: 800 },
      { width: 1280, height: 800 },
      { width: 844, height: 390 },
    ]) {
      const where = `${String(viewport.width)}x${String(viewport.height)}`;
      const context = await browser.newContext({ viewport, timezoneId: zone });
      const page = await context.newPage();
      await page.clock.setFixedTime(nextDay);
      const { problems } = watch(page);
      await page.goto(site);
      await waitForMap(page);

      // The results list runs under the field, as wide as it.
      const input = page.locator('.search-input');
      await input.click();
      await input.pressSequentially('kansas city', { delay: 20 });
      await expect(page.locator('.results [role="option"]').first()).toBeVisible();
      const field = await page.locator('.search').boundingBox();
      const list = await page.locator('.results').boundingBox();
      if (field === null || list === null) throw new Error('no box');
      expect(Math.abs(list.x - field.x), where).toBeLessThan(0.5);
      expect(Math.abs(list.width - field.width), where).toBeLessThan(0.5);
      expect(list.y, where).toBeGreaterThan(field.y + field.height);

      const updated = page.locator('.updated');
      await expect(updated).toHaveText(format.updatedAt(generated, zone, nextDay), {
        timeout: 30_000,
      });
      await expect(page.locator('.mode-switch')).toBeVisible({ timeout: 30_000 });
      await clearOfStrip(page, viewport.width, where);
      await context.setOffline(true);
      await expect(updated).toHaveText(format.offline(generated, zone, nextDay));
      await clearOfStrip(page, viewport.width, `${where}, offline`);
      await context.setOffline(false);
      expect(problems).toEqual([]);
      await context.close();
    }
  });

  test('today’s schools glow, read from the live file against the directory', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const { problems, requests } = watch(page);
    await page.goto(site);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    await expect.poll(async () => (await glowStats(page)).mode).toBe('float');
    const closings = requests.filter((url) => url.endsWith('/data/live/closings.json'));
    expect(closings.length).toBeGreaterThanOrEqual(1);

    // The legend counts the schools lit in each status, and dims a status with none; nothing
    // on the page moves as the counts come.
    const legend = page.locator('ul.legend');
    await expect(legend.locator('li')).toHaveText([
      `${copy.status.closed} ${format.number(1)}`,
      `${copy.status.delayed} ${format.number(1)}`,
      copy.status.remote,
      copy.status.earlyDismissal,
    ]);
    await expect(legend.locator('li.is-none')).toHaveText([
      copy.status.remote,
      copy.status.earlyDismissal,
    ]);
    await expect(legend.locator('.count')).toHaveText([format.number(1), format.number(1)]);
    expect(await layoutShifts(page)).toEqual([]);
    expect(problems).toEqual([]);

    // The day after, the same file lights nothing.
    const later = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const next = await later.newPage();
    await next.clock.setFixedTime(new Date('2026-01-13T18:00:00Z'));
    const nextWatch = watch(next);
    await next.goto(site);
    await waitForMap(next);
    await expect
      .poll(() => nextWatch.requests.filter((url) => url.endsWith('/data/live/closings.json')))
      .not.toEqual([]);
    await next.waitForTimeout(2000);
    expect((await glowStats(next)).glowCount).toBe(0);
    // Nothing lit, nothing counted: the legend is the key alone.
    await expect(next.locator('ul.legend li')).toHaveText(
      STATUS_KEYS.map((key) => copy.status[key]),
    );
    await expect(next.locator('ul.legend .count')).toHaveCount(0);
    await expect(next.locator('ul.legend li.is-none')).toHaveCount(0);
    expect(nextWatch.problems).toEqual([]);
    await later.close();
    await context.close();
  });

  test('with the formatters’ code refused, the map, its lights, the key’s counts and search still work', async ({
    browser,
  }) => {
    // The formatters (src/copy-format.ts) load after the page's first script, for what words with
    // them: the menu, the panel, the update time. The first script and the services need none.
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const refused: string[] = [];
    await page.route(/\/assets\/copy-format-[\w-]+\.js$/, async (route) => {
      refused.push(route.request().url());
      await route.abort();
    });
    await page.goto(site);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    // The key's counts are set with the page's own formatter (copy.ts shellFormat).
    await expect(page.locator('ul.legend .count')).toHaveText([format.number(1), format.number(1)]);
    // The page asked for the formatters, and was refused them.
    await expect.poll(() => refused.length).toBeGreaterThan(0);
    await expect(page.locator('.updated')).toHaveCount(0);

    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('kansas city', { delay: 20 });
    const options = page.locator('[role="option"]');
    await expect(options).toHaveCount(2);
    await expect(options.nth(0)).toContainText('Kansas City');
    await context.close();
  });

  test('with the address store’s code refused, the map, its lights, the menu, search and a pick still work, and the address stays', async ({
    browser,
  }) => {
    // The address store (src/state/url-store.ts) loads after the page's first script. Without it
    // the app starts as on a plain visit, keeps what it opens in memory and asks for it again.
    // The pick's flight is the page's first into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const refused: string[] = [];
    await page.route(/\/assets\/url-store-[\w-]+\.js(?:\?|$)/, async (route) => {
      refused.push(route.request().url());
      await route.abort();
    });
    const link = `${site}?at=39.05,-94.6,12`;
    await page.goto(link);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    await expect(page.locator('ul.legend .count')).toHaveText([format.number(1), format.number(1)]);

    const menuButton = page.getByRole('button', { name: copy.menu.label, exact: true });
    await menuButton.click();
    const menu = page.locator('aside.menu');
    await expect(menu).toBeVisible();
    await arrived(menu);
    await menuButton.click();
    await expect(menu).toBeHidden();

    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('wrenwood', { delay: 20 });
    await page.locator('[role="option"]').first().click();
    const panel = page.locator('aside.detail');
    // The panel comes as that flight starts, while its first frames of streets hold the page.
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
      timeout: FIRST_FLIGHT_MS,
    });

    // Asked for again, under a new address each time; the address bar left as the link was.
    await expect.poll(() => refused.length, { timeout: FIRST_FLIGHT_MS }).toBeGreaterThan(1);
    expect(new Set(refused).size).toBe(refused.length);
    expect(page.url()).toBe(link);
    await context.close();
  });

  test('with the formatters’ code refused once, the update time, the menu and a school’s panel still show', async ({
    browser,
  }) => {
    // A browser keeps a module it could not download as failed, with all that imports it, for as
    // long as the page is open: the page fetches the formatters again before anything imports them.
    // The pick's flight is the page's first into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const tries: string[] = [];
    await page.route(/\/assets\/copy-format-[\w-]+\.js$/, async (route) => {
      tries.push(route.request().url());
      if (tries.length === 1) await route.abort();
      else await route.continue();
    });
    await page.goto(site);
    await waitForMap(page);
    await expect(page.locator('.updated')).toBeVisible({ timeout: 30_000 });

    const menuButton = page.getByRole('button', { name: copy.menu.label, exact: true });
    await menuButton.click();
    const menu = page.locator('aside.menu');
    await expect(menu).toBeVisible();
    await arrived(menu);
    await menuButton.click();
    await expect(menu).toBeHidden();

    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('wrenwood', { delay: 20 });
    await page.locator('[role="option"]').first().click();
    const panel = page.locator('aside.detail');
    // The panel comes as that flight starts, while its first frames of streets hold the page.
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('.status .line-detail')).toHaveText(format.delay(120, null) ?? '', {
      timeout: FIRST_FLIGHT_MS,
    });
    expect(tries.length).toBeGreaterThan(1);
    await context.close();
  });

  test('with the address store’s code never answered, the map, its lights, the menu and search start, and a pick opens with no Share', async ({
    browser,
  }) => {
    // A download that hangs rather than fails: the first try's deadline starts the app without it.
    // The pick's flight is the page's first into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const held: Route[] = [];
    await page.route(/\/assets\/url-store-[\w-]+\.js(?:\?|$)/, (route) => {
      held.push(route);
    });
    const link = `${site}?school=291640000557`;
    await page.goto(link);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    await expect(page.locator('ul.legend .count')).toHaveText([format.number(1), format.number(1)]);

    const menuButton = page.getByRole('button', { name: copy.menu.label, exact: true });
    await menuButton.click();
    const menu = page.locator('aside.menu');
    await expect(menu).toBeVisible();
    await arrived(menu);
    await menuButton.click();
    await expect(menu).toBeHidden();

    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('wrenwood', { delay: 20 });
    await page.locator('[role="option"]').first().click();
    const panel = page.locator('aside.detail');
    // The panel comes as that flight starts, while its first frames of streets hold the page.
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
      timeout: FIRST_FLIGHT_MS,
    });
    // Only the store's code writes a link: Pin alone until it comes.
    await expect(panel.locator('.action')).toHaveText([copy.actions.pin], {
      timeout: FIRST_FLIGHT_MS,
    });

    // Asked for again past the hung try, under a new address; the address bar left as the link was.
    // (The opener asks for it first, at the address the first try joins.)
    await expect.poll(() => held.length, { timeout: FIRST_FLIGHT_MS }).toBeGreaterThan(2);
    expect(new Set(held.map((route) => route.request().url())).size).toBe(held.length - 1);
    expect(page.url()).toBe(link);
    await context.close();
  });

  test('with the address store’s code past its deadline, a pick made meanwhile is one step on from the link, which Back returns to', async ({
    browser,
  }) => {
    // The pick's flight is the page's first into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const held: Route[] = [];
    let answered = false;
    await page.route(/\/assets\/url-store-[\w-]+\.js(?:\?|$)/, async (route) => {
      if (answered) await route.continue();
      else held.push(route);
    });
    const link = `${site}?school=291640000557`;
    await page.goto(link);
    await waitForMap(page);
    const input = page.locator('input.search-input');
    await input.click();
    await input.pressSequentially('wrenwood', { delay: 20 });
    await page.locator('[role="option"]').first().click();
    const panel = page.locator('aside.detail');
    // The panel comes as that flight starts, while its first frames of streets hold the page.
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus', {
      timeout: FIRST_FLIGHT_MS,
    });
    expect(page.url()).toBe(link);

    answered = true;
    await Promise.all(held.map((route) => route.continue()));
    await expect
      .poll(() => addressOf(page.url()).get('school'), { timeout: FIRST_FLIGHT_MS })
      .toBe(WRENWOOD_HILL);
    await expect(panel.locator('.action')).toHaveText([copy.actions.pin, copy.actions.share], {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');

    await page.goBack();
    await expect(panel.locator('h2')).toHaveText('Border Star Montessori');
    // The link again, now by the address of the school's page.
    await expect(page).toHaveURL(`${site}${BORDER_STAR_PAGE}`);
    await context.close();
  });

  test('with the address store’s code refused once, a link opens as a later try brings it', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(SYNTHETIC_NOW);
    const tries: string[] = [];
    await page.route(/\/assets\/url-store-[\w-]+\.js(?:\?|$)/, async (route) => {
      tries.push(route.request().url());
      if (tries.length === 1) await route.abort();
      else await route.continue();
    });
    await page.goto(`${site}?school=291640000557`);
    await waitForMap(page);
    // The page's first flight into streets, from the country the map opened on without the link:
    // the panel comes as it starts, while its first frames of streets hold the page.
    await expect(page.locator('aside.detail h2')).toHaveText('Border Star Montessori', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expectMapNear(page, 39.013304, -94.592692, 15);
    await expect.poll(() => viewAt(page)).not.toBeNull();
    expect(addressOf(page.url()).get('school')).toBe('291640000557');
    expect(tries).toHaveLength(2);
    await context.close();
  });

  test('a click on two lights at the national view zooms in toward them; one alone opens as a search pick does', async ({
    browser,
  }) => {
    // Two first flights into streets, one a page (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'America/Chicago',
    });
    const page = await context.newPage();
    // Its calendar alone: the flights and the click's wait for a second click run in real time.
    await fixDate(page, SYNTHETIC_NOW);
    const { problems } = watch(page);
    const panel = page.locator('aside.detail');
    const input = page.locator('input.search-input');
    const cursor = (): Promise<string> =>
      page.evaluate(() => {
        const canvas = document.querySelector('.maplibregl-canvas');
        return canvas === null ? '' : getComputedStyle(canvas).cursor;
      });
    /** Where the map lands for Border Star once its panel is open, as the address and the screen say. */
    const landing = async (): Promise<number[]> => {
      const barBottom = await page
        .locator('.bar')
        .evaluate((bar) => bar.getBoundingClientRect().bottom);
      const panelRight = await panel.evaluate((aside) => aside.getBoundingClientRect().right);
      // At street level, with the school in the middle of what the panel leaves in view.
      await expect
        .poll(
          async () => {
            const view = await mapView(page);
            const school = await onScreen(page, BORDER_STAR);
            return (
              Math.abs(view.zoom - 15) < 0.01 &&
              Math.abs(school.x - (panelRight + 1440) / 2) < 2 &&
              Math.abs(school.y - (barBottom + 900) / 2) < 2
            );
          },
          { timeout: FIRST_FLIGHT_MS },
        )
        .toBe(true);
      await settleMap(page);
      const at = ((await viewAt(page)) ?? '').split(',').map(Number);
      const school = await onScreen(page, BORDER_STAR);
      return [...at, school.x, school.y];
    };

    // Picked in search, from the national view.
    await page.goto(site);
    await waitForMap(page);
    await input.click();
    await input.pressSequentially('border star', { delay: 20 });
    await page.locator('[role="option"]').first().click();
    // The panel comes as the pick’s flight starts, while its first frames of streets hold the page.
    await expect(panel.locator('h2')).toHaveText('Border Star Montessori', {
      timeout: FIRST_FLIGHT_MS,
    });
    const picked = await landing();

    // Clicked on the national view, where the two schools' lights are under a pixel apart: a
    // click a few pixels under Border Star's could mean either, so it opens neither. The map
    // zooms in toward them instead, to where they stand apart.
    await page.goto(site);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    const national = await mapView(page);
    expect(national.zoom).toBeLessThan(5);
    const light = await onScreen(page, BORDER_STAR);
    const click = { x: Math.round(light.x), y: Math.round(light.y) + 3 };
    await page.mouse.move(click.x, click.y);
    await expect.poll(cursor).toBe('pointer');
    await page.mouse.move(click.x + 60, click.y);
    await expect.poll(cursor).toBe('grab');
    await page.mouse.click(click.x, click.y);
    // No panel is open: into the middle of all the map under the search strip.
    const strip = await page.locator('.bar').evaluate((bar) => bar.getBoundingClientRect().bottom);
    await zoomedInto(page, { left: 0, top: strip, right: 1440, bottom: 900 });
    await expect(panel).toHaveCount(0);
    expect(addressOf(page.url()).get('school')).toBeNull();
    const star = await onScreen(page, BORDER_STAR);

    // There, a click on Border Star's light means it: the same panel, the same address and the
    // same camera as the pick.
    await page.mouse.click(Math.round(star.x), Math.round(star.y));
    await expect(panel.locator('h2')).toHaveText('Border Star Montessori', {
      timeout: FIRST_FLIGHT_MS,
    });
    await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.closed.today], {
      timeout: FIRST_FLIGHT_MS,
    });
    expect(addressOf(page.url()).get('school')).toBe('291640000557');
    await expect(input).toHaveValue('Border Star Montessori');
    await expect(panel).toBeFocused();
    // The search index keeps places to 4 decimals (search/format.ts), about 10 m, and the glow
    // the directory's own: the view in the address, and the school on the screen, as near as that.
    const clicked = await landing();
    expect(clicked).toHaveLength(5);
    clicked.forEach((value, i) => {
      expect(Math.abs(value - (picked[i] ?? Number.NaN))).toBeLessThan(i < 3 ? 2e-5 : 1);
    });

    // A click on the map where no school is leaves the panel open.
    await page.mouse.click(1300, 200);
    await page.waitForTimeout(1000);
    await expect(panel.locator('h2')).toHaveText('Border Star Montessori');
    expect(addressOf(page.url()).get('school')).toBe('291640000557');
    // The click was a step of its own: Back returns to where the zoom toward the two had come.
    await page.goBack();
    await expect(panel).toHaveCount(0);
    expect(addressOf(page.url()).get('school')).toBeNull();
    expect(Number(((await viewAt(page)) ?? '').split(',')[2])).toBeCloseTo(11, 1);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('a click where two schools share one place opens the lit one, which lists the other as at the same place', async ({
    browser,
  }) => {
    // A first flight into streets (FIRST_FLIGHT_MS), and the other school's.
    test.setTimeout(240_000);
    const [lit, dark] = samePlacePair();
    const [open, other] = [DIRECTORY_SCHOOLS[lit], DIRECTORY_SCHOOLS[dark]];
    if (open === undefined || other === undefined) throw new Error('no pair');
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'America/Chicago',
      // The day's live file comes from the route below, not a worker's cache.
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await fixDate(page, SYNTHETIC_NOW);
    const { problems, requests } = watch(page);
    // The same-place workers the page makes, by the frames the page had begun when each step came.
    await page.addInitScript(() => {
      const seen = {
        frame: 0,
        lit: -1,
        made: [] as number[],
        asked: -1,
        askedAt: 0,
        tookMs: -1,
        ended: false,
      };
      Object.assign(window, { samePlaceWorker: seen });
      interface Answer {
        startedAt: number;
        answeredAt: number;
      }
      const own = (worker: object): boolean => worker instanceof Watched && worker.index;
      class Watched extends Worker {
        readonly index: boolean;
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          this.index = /\/assets\/same-places-worker-[\w-]+\.js$/.test(String(url));
          if (!this.index) return;
          seen.made.push(seen.frame);
          this.addEventListener('message', ({ data }: MessageEvent<Partial<Answer>>) => {
            if (data.answeredAt === undefined || data.startedAt === undefined) return;
            seen.tookMs = data.answeredAt - Math.max(seen.askedAt, data.startedAt);
          });
        }

        override postMessage(message: unknown, options?: unknown): void {
          super.postMessage(message, options as Transferable[]);
          // The lit schools go last: the page has then asked all it asks.
          if (own(this) && typeof message === 'object' && message !== null && 'lit' in message) {
            seen.asked = seen.frame;
            seen.askedAt = Date.now();
          }
        }

        override terminate(): void {
          super.terminate();
          if (own(this)) seen.ended = true;
        }
      }
      window.Worker = Watched;
      const next = (): void => {
        seen.frame += 1;
        const layer = window.snowlightMap?.getLayer('snowlight-glow') as unknown as
          { implementation: { stats: { glowCount: number } } } | undefined;
        if (seen.lit < 0 && (layer?.implementation.stats.glowCount ?? 0) > 0) seen.lit = seen.frame;
        requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    });
    // The worker's last answer, its index, says when the worker started and when it was sent.
    await page.route(/\/assets\/same-places-worker-[\w-]+\.js$/, async (route) => {
      const response = await route.fetch();
      const timed = `const startedAt = Date.now();
        const send = globalThis.postMessage.bind(globalThis);
        globalThis.postMessage = (message, transfer) =>
          send('start' in message ? { ...message, startedAt, answeredAt: Date.now() } : message, transfer);`;
      await route.fulfill({ response, body: `{${timed}}\n${await response.text()}` });
    });
    // SYNTHETIC: one of the two closed today, the other with no word.
    await page.route('**/data/live/closings.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: syntheticClosedAt(lit) }),
    );
    const panel = page.locator('aside.detail');
    await page.goto(`${site}?at=${String(open.lat)},${String(open.lon)},14`);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(1);
    // The directory's same-place index comes from its own worker, off the page's thread, a
    // moment after the light, not seconds on: made with the light, asked within a few frames of
    // it (its steps wait on no idle time and no timer), answered within SAME_PLACE_MS, and let go
    // then.
    const sameplace = (): Promise<{
      lit: number;
      made: number[];
      asked: number;
      tookMs: number;
      ended: boolean;
    }> =>
      page.evaluate(
        () =>
          (window as unknown as { samePlaceWorker: Awaited<ReturnType<typeof sameplace>> })
            .samePlaceWorker,
      );
    await expect
      .poll(async () => (await sameplace()).ended, { timeout: FIRST_FLIGHT_MS })
      .toBe(true);
    const { lit: litAt, made, asked, tookMs } = await sameplace();
    expect(made).toHaveLength(1);
    expect(made[0], 'the worker is made with the light').toBeLessThanOrEqual(litAt);
    expect(asked - (made[0] ?? Number.NaN), 'frames to the ask').toBeLessThan(ASK_FRAMES);
    expect(tookMs, 'the worker answered with its index').toBeGreaterThanOrEqual(0);
    expect(tookMs, 'the worker answers within 2 s').toBeLessThan(SAME_PLACE_MS);
    expect(
      requests.filter((url) => /\/assets\/same-places-worker-[\w-]+\.js$/.test(url)),
    ).toHaveLength(1);
    await settleMap(page);
    // A click on the middle of the light, where both schools are: the lit one, with its status.
    const light = await onScreen(page, open);
    await page.mouse.click(Math.round(light.x), Math.round(light.y));
    await expect(panel.locator('h2')).toHaveText('The Lighthouse Schools', { timeout: 30_000 });
    expect(addressOf(page.url()).get('school')).toBe(open.id);
    await expect(panel.locator('.status .headline')).toHaveText([copy.statusLine.closed.today]);
    // The other first under Nearby, at the same place, with no status of its own to key.
    const first = panel.locator('.near').first();
    await expect(first.locator('.near-name')).toHaveText('Diamond Star Academy');
    await expect(first.locator('.near-distance')).toHaveText(format.apart(0));
    await expect(first.locator('.near-distance')).toHaveText('Same place');
    await expect(first.locator('.glyph')).toHaveCount(0);
    // Wider than the label column, it wraps within it, clear of the name.
    await expectNearbyInColumns(first);
    // Opened from there, the other school's panel says nothing of the closed one's day.
    await first.click();
    await expect(panel.locator('h2')).toHaveText('Diamond Star Academy');
    await expect.poll(() => addressOf(page.url()).get('school')).toBe(other.id);
    await expect(panel.locator('.status .headline')).toHaveCount(0);
    await expect(panel.locator('.status .glyph')).toHaveCount(0);
    const back = panel.locator('.near').first();
    await expect(back.locator('.near-name')).toHaveText('The Lighthouse Schools');
    await expect(back.locator('.near-distance')).toHaveText('Same place');
    await expect(back.locator('.glyph.is-closed')).toHaveCount(1);
    await expectNearbyInColumns(back);
    expect(problems).toEqual([]);
    await context.close();

    // On a phone too, in the sheet.
    const phone = await browser.newContext({
      ...devices['Pixel 7'],
      timezoneId: 'America/Chicago',
      serviceWorkers: 'block',
    });
    const small = await phone.newPage();
    await fixDate(small, SYNTHETIC_NOW);
    const watched = watch(small);
    await small.route('**/data/live/closings.json*', (route) =>
      route.fulfill({ contentType: 'application/json', body: syntheticClosedAt(lit) }),
    );
    const sheet = small.locator('aside.detail');
    await small.goto(`${site}?school=${open.id}`);
    await expect(sheet.locator('h2')).toHaveText('The Lighthouse Schools', { timeout: 30_000 });
    const row = sheet.locator('.near').first();
    await expect(row.locator('.near-distance')).toHaveText('Same place');
    await expectNearbyInColumns(row);
    expect(watched.problems).toEqual([]);
    await phone.close();
  });

  test('a click on two lights zooms them into the map right of a school’s panel, and the menu open gives way to the panel at the press', async ({
    browser,
  }) => {
    // Two flights into streets, the first a page's first (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      timezoneId: 'America/Chicago',
    });
    const page = await context.newPage();
    await fixDate(page, SYNTHETIC_NOW);
    const { problems } = watch(page);
    const panel = page.locator('aside.detail');
    const menu = page.locator('aside.menu');
    /** Clicks a few pixels under Border Star's light, where either school's could be meant. */
    const clickLights = async (): Promise<void> => {
      const light = await onScreen(page, BORDER_STAR);
      await page.mouse.click(Math.round(light.x), Math.round(light.y) + 3);
    };
    /** The map right of `aside`, under the search strip. */
    const rightOf = async (aside: Locator): Promise<Box> => {
      const strip = await page
        .locator('.bar')
        .evaluate((bar) => bar.getBoundingClientRect().bottom);
      const right = await aside.evaluate((element) => element.getBoundingClientRect().right);
      return { left: right, top: strip, right: 1440, bottom: 900 };
    };

    // A school open in its panel, over a view far out: the two zoom into the map right of it, and
    // the panel stays open.
    await page.goto(`${site}?school=${WRENWOOD_HILL}&at=37,-94.59,4`);
    await waitForMap(page);
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
    await arrived(panel);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    const besidePanel = await rightOf(panel);
    await clickLights();
    await zoomedInto(page, besidePanel);
    await expect(panel.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
    expect(addressOf(page.url()).get('school')).toBe(WRENWOOD_HILL);

    // The menu open in the school's place, ending tens of pixels from where the panel ends: the
    // press on the map closes it (MenuPanel.svelte), so the two zoom into the map right of the
    // school's panel, back.
    await page.evaluate(() => {
      window.snowlightMap?.jumpTo({ center: [-94.59, 37], zoom: 4 });
    });
    await settleMap(page);
    await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
    await expect(menu).toBeVisible();
    await arrived(menu);
    await expect(panel).toBeHidden();
    expect(Math.abs((await rightOf(menu)).left - besidePanel.left)).toBeGreaterThan(20);
    await clickLights();
    await expect(menu).toHaveCount(0);
    await expect(panel).toBeVisible();
    await zoomedInto(page, besidePanel);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('on a phone a tap on the map takes the focus from the search field, and a tap on two lights zooms them into the map the sheet leaves', async ({
    browser,
  }) => {
    // Three flights into streets, the first a page's first (FIRST_FLIGHT_MS).
    test.setTimeout(240_000);
    const context = await browser.newContext({
      ...devices['Pixel 7'],
      timezoneId: 'America/Chicago',
    });
    const page = await context.newPage();
    // Its calendar alone: the flights and the tap's wait for a second tap run in real time.
    await fixDate(page, SYNTHETIC_NOW);
    // As on iOS, where a tap on the map moves no focus, so the keyboard stays: the press's own
    // focus change is held off.
    await page.addInitScript(() => {
      document.addEventListener(
        'mousedown',
        (event) => {
          if (event.target instanceof Element && event.target.closest('.map') !== null) {
            event.preventDefault();
          }
        },
        { capture: true },
      );
    });
    const { problems } = watch(page);
    const input = page.locator('input.search-input');
    const sheet = page.locator('aside.detail');
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    const touch = await context.newCDPSession(page);
    /** A finger put down at (x, from), moved to (x, to) over `ms`, and lifted. */
    const drag = async (x: number, from: number, to: number, ms: number): Promise<void> => {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y: from }],
      });
      const steps = Math.max(2, Math.round(ms / 16));
      for (let step = 1; step <= steps; step++) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: from + ((to - from) * step) / steps }],
        });
        await page.waitForTimeout(16);
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const sheetTop = async (): Promise<number> => (await sheet.boundingBox())?.y ?? Number.NaN;
    /** Taps a few pixels under Border Star's light, where either school's could be meant. */
    const tapLights = async (): Promise<void> => {
      const light = await onScreen(page, BORDER_STAR);
      await page.touchscreen.tap(Math.round(light.x), Math.round(light.y) + 3);
    };

    // The national view, nothing open, the field focused: a tap where no school is takes the
    // focus from it, and so does a tap on the two lights, which zooms them into the middle of all
    // the map under the search strip.
    await page.goto(site);
    await waitForMap(page);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    const strip = await page.locator('.bar').evaluate((bar) => bar.getBoundingClientRect().bottom);
    const national = await mapView(page);
    await input.tap();
    await expect(input).toBeFocused();
    await page.touchscreen.tap(Math.round(width / 4), Math.round(strip + 80));
    await expect(input).not.toBeFocused();
    expect(await mapView(page)).toEqual(national);
    await input.tap();
    await expect(input).toBeFocused();
    await tapLights();
    await expect(input).not.toBeFocused();
    await zoomedInto(page, { left: 0, top: strip, right: width, bottom: height });
    await expect(sheet).toHaveCount(0);

    // A school open in its sheet, half up, over a view far out: the two zoom into the map above
    // the sheet, which stays open.
    await page.goto(`${site}?school=${WRENWOOD_HILL}&at=33.5,-94.59,4`);
    await waitForMap(page);
    await expect(sheet.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
    await expect(sheet).toHaveAttribute('data-detent', 'open');
    const opensAt = height - Math.round(height / 2);
    await expect.poll(sheetTop).toBeCloseTo(opensAt, 0);
    await arrived(sheet);
    await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
    expect((await onScreen(page, BORDER_STAR)).y).toBeLessThan(opensAt - 40);
    await input.tap();
    await expect(input).toBeFocused();
    await tapLights();
    await expect(input).not.toBeFocused();
    await zoomedInto(page, { left: 0, top: strip, right: width, bottom: await sheetTop() });
    await expect(sheet.locator('h2')).toHaveText('The Wrenwood Hill SchoolFoxmere Campus');
    expect(addressOf(page.url()).get('school')).toBe(WRENWOOD_HILL);

    // Down to its name alone, the sheet leaves more of the map: the two zoom into that.
    await drag(width / 2, opensAt + 12, height - 200, 400);
    await expect(sheet).toHaveAttribute('data-detent', 'peek');
    await expect.poll(sheetTop).toBeGreaterThan(height - 260);
    await arrived(sheet);
    const peekTop = await sheetTop();
    await page.evaluate(() => {
      window.snowlightMap?.jumpTo({ center: [-94.59, 36], zoom: 4 });
    });
    await settleMap(page);
    await tapLights();
    await zoomedInto(page, { left: 0, top: strip, right: width, bottom: peekTop });
    expect(await sheetTop()).toBeCloseTo(peekTop, 0);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('nothing leaves the screen at any size, with a mouse or a touch screen, safe areas or none, and the page never scrolls sideways', async ({
    browser,
  }) => {
    // Three pages, each resized through every size below: a few seconds a size in software.
    test.setTimeout(480_000);
    /** Phones, split views and windows, folds, tablets, laptops and desktops, upright and on their side. */
    const SIZES = [
      [320, 568],
      [375, 667],
      [390, 844],
      [507, 768],
      [540, 720],
      [640, 360],
      [678, 1024],
      [694, 768],
      [719, 900],
      [720, 900],
      [844, 390],
      [932, 430],
      [951, 543],
      [981, 700],
      [1000, 571],
      [1024, 768],
      [1114, 720],
      [1180, 820],
      [1366, 700],
      [1366, 1024],
      [1440, 900],
      [1920, 1080],
      [2560, 1600],
    ] as const;
    const IPHONE_UA = devices['iPhone 15 Pro Max'].userAgent;
    const TOUCH = { deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: IPHONE_UA };
    const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
    /**
     * An iPhone's safe areas at a size: upright, the island's strip at the top and the home bar;
     * on its side, the island's side and the other kept clear, and the home bar.
     */
    const iPhoneSafeAreas = (width: number, height: number): typeof NONE =>
      width > height
        ? { top: 0, right: 59, bottom: 21, left: 59 }
        : { top: 59, right: 0, bottom: 34, left: 0 };
    const profiles = [
      { name: 'mouse', options: { deviceScaleFactor: 1 }, touch: false, safeAreas: false },
      { name: 'touch', options: TOUCH, touch: true, safeAreas: false },
      { name: 'touch, safe areas', options: TOUCH, touch: true, safeAreas: true },
    ] as const;
    /** What is off the screen or cut off, and where everything sits (to tell when it settled). */
    const measure = (insets: typeof NONE): { problems: string[]; boxes: string } => {
      const problems: string[] = [];
      const boxes: string[] = [];
      const width = window.innerWidth;
      const height = window.innerHeight;
      const root = document.documentElement;
      if (root.scrollWidth > root.clientWidth) {
        problems.push(`page ${String(root.scrollWidth)} wide in ${String(root.clientWidth)}`);
      }
      // Nothing for the page to scroll to sideways, even asked to.
      window.scrollTo(10_000, 0);
      if (window.scrollX !== 0) problems.push(`page scrolls ${String(window.scrollX)} sideways`);
      window.scrollTo(0, 0);
      const view = window.visualViewport;
      if (view !== null && (view.scale !== 1 || view.offsetLeft !== 0)) {
        problems.push(`zoomed ${String(view.scale)} at ${String(view.offsetLeft)}`);
      }
      const left = insets.left;
      const right = width - insets.right;
      // The strip and the controls over the map, all of each on the screen and clear of its
      // safe areas; the panel's words, all of each across the screen (they scroll down in it).
      const parts: [string, boolean][] = [
        ['h1.wordmark', true],
        ['form.search', true],
        ['.menu-button', true],
        ['.legend li', true],
        ['.locate', true],
        ['p.updated', true],
        ['.maplibregl-ctrl-attrib', true],
        ['aside.detail', false],
        ['aside.detail h2', false],
        ['aside.detail .kind', false],
        ['aside.detail .place', false],
        ['aside.detail .action', false],
        ['aside.detail .chance .number', false],
        ['aside.detail .close', false],
      ];
      for (const [selector, whole] of parts) {
        const nodes = [...document.querySelectorAll(selector)];
        if (nodes.length === 0 && !selector.startsWith('.maplibregl')) {
          problems.push(`${selector} missing`);
        }
        for (const node of nodes) {
          const box = node.getBoundingClientRect();
          boxes.push(
            `${selector} ${box.left.toFixed(1)} ${box.top.toFixed(1)} ${box.width.toFixed(1)} ${box.height.toFixed(1)}`,
          );
          if (box.width === 0 || getComputedStyle(node).visibility === 'hidden') continue;
          // The sheet itself runs edge to edge; what is in it keeps clear of the safe areas.
          const [from, to] = selector === 'aside.detail' ? [0, width] : [left, right];
          const where = `${selector} ${box.left.toFixed(1)}–${box.right.toFixed(1)} × ${box.top.toFixed(1)}–${box.bottom.toFixed(1)}`;
          if (box.left < from - 0.5 || box.right > to + 0.5) problems.push(`${where} across`);
          if (whole && (box.top < -0.5 || box.bottom > height + 0.5)) {
            problems.push(`${where} down`);
          }
          // The wordmark's and the key's words inside their own boxes: none cut off at either end.
          const words = selector === 'h1.wordmark' || selector === '.legend li';
          if (words && node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 0) {
            problems.push(
              `${where} words ${String(node.scrollWidth)} in ${String(node.clientWidth)}`,
            );
          }
        }
      }
      return { problems, boxes: boxes.join('\n') };
    };
    const out: string[] = [];
    for (const profile of profiles) {
      const context = await browser.newContext({
        ...profile.options,
        viewport: { width: 1440, height: 900 },
        timezoneId: ZONE,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await fixDate(page, EVENING);
      const { problems } = watch(page);
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: syntheticEveningClosings() }),
      );
      // The page reads its safe areas through env(); this sets what env() gives, size by size.
      const cdp = profile.safeAreas ? await context.newCDPSession(page) : null;
      const insetsAt = (width: number, height: number): typeof NONE =>
        profile.safeAreas ? iPhoneSafeAreas(width, height) : NONE;
      let held = insetsAt(1440, 900);
      const setSize = async (width: number, height: number): Promise<typeof NONE> => {
        const insets = insetsAt(width, height);
        const same = (['top', 'right', 'bottom', 'left'] as const).every(
          (side) => insets[side] === held[side],
        );
        if (!same) await cdp?.send('Emulation.setSafeAreaInsetsOverride', { insets });
        await page.setViewportSize({ width, height });
        if (cdp !== null && !same) {
          // The page's own reading of them, in one wait in the page, long enough for software
          // drawing: a big window keeps the page busy for seconds after it resizes.
          await page.waitForFunction(
            (want) =>
              ['top', 'right', 'bottom', 'left']
                .map((side) =>
                  getComputedStyle(document.documentElement).getPropertyValue(`--inset-${side}`),
                )
                .join(' ') === want,
            `${String(insets.top)}px ${String(insets.right)}px ${String(insets.bottom)}px ${String(insets.left)}px`,
            { polling: 100, timeout: 30_000 },
          );
        }
        held = insets;
        return insets;
      };
      await cdp?.send('Emulation.setSafeAreaInsetsOverride', { insets: held });
      await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
      const panel = page.locator('aside.detail');
      await expect(panel.locator('.chance .number')).toHaveText('64%', { timeout: 60_000 });
      // The map drawn at one device pixel a pixel: the grid reads where boxes sit, not how sharp
      // the map is, and at three a big window takes software drawing seconds a frame. The page's
      // own pixel ratio, and so its CSS, stays the device's.
      await page.waitForFunction(() => window.snowlightMap !== undefined, null, {
        timeout: 30_000,
      });
      await page.evaluate(() => {
        window.snowlightMap?.setPixelRatio(1);
      });
      // The key's counts in: until they come it is one line of four, then two rows on a phone.
      await expect
        .poll(() => page.locator('.legend .count').count(), { timeout: 30_000 })
        .toBeGreaterThan(0);
      for (const [width, height] of SIZES) {
        const insets = await setSize(width, height);
        // Focused, as after a search: on an iPhone the page zooms in on a field under 16 px.
        await page.locator('input.search-input').focus();
        // The panel turns into a sheet, or back, at the phone's width, and what sits by it moves
        // with it: read until two reads a moment apart agree.
        await page.waitForTimeout(250);
        let found = await page.evaluate(measure, insets);
        for (let read = 0; read < 40; read += 1) {
          await page.waitForTimeout(150);
          const again = await page.evaluate(measure, insets);
          const settled = again.boxes === found.boxes;
          found = again;
          if (settled) break;
        }
        // On a touch screen every field that takes text is 16 px or more.
        if (profile.touch) {
          for (const field of await page.evaluate(smallFields)) {
            found.problems.push(`${field} on a touch screen`);
          }
        }
        await page.locator('input.search-input').blur();
        for (const problem of found.problems) {
          out.push(`${profile.name} ${String(width)}×${String(height)}: ${problem}`);
        }
      }
      if (profile.safeAreas) {
        // The credits opened on a phone on its side: their line keeps clear of both safe areas.
        // The school's sheet closed first: open, it covers them.
        const insets = await setSize(640, 360);
        await panel.locator('.close').click();
        await expect(panel).toHaveCount(0, { timeout: 30_000 });
        await page.locator('.maplibregl-ctrl-attrib-button').click();
        const credits = page.locator('.maplibregl-ctrl-attrib.maplibregl-compact-show');
        await expect(credits).toBeVisible({ timeout: 30_000 });
        const box = await credits.boundingBox();
        if (box === null) {
          out.push(`${profile.name} 640×360: no credits`);
        } else if (box.x < insets.left - 0.5 || box.x + box.width > 640 - insets.right + 0.5) {
          // With every other problem, so one run names every cause.
          out.push(
            `${profile.name} 640×360: credits ${box.x.toFixed(1)}–${(box.x + box.width).toFixed(1)} across`,
          );
        }
      }
      // A big window at three device pixels a pixel is past MapLibre's canvas limit: it says so
      // and draws at a lower ratio. Nothing to do with where things sit.
      for (const problem of problems) {
        if (!problem.includes('larger than maxCanvasSize')) out.push(`${profile.name}: ${problem}`);
      }
      await context.close();
    }
    expect(out).toEqual([]);
  });

  test('?diag=1 shows the screen check: the window, its zoom and shift, the page’s width, the safe areas, the screen and the browser', async ({
    browser,
  }) => {
    const userAgent = devices['iPhone 15 Pro Max'].userAgent;
    const context = await browser.newContext({
      viewport: { width: 951, height: 543 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const { problems } = watch(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 0, right: 59, bottom: 21, left: 59 },
    });
    await page.goto(`${site}?diag=1`);
    const box = page.getByRole('region', { name: diagCopy.label });
    await expect(box).toBeVisible();
    await expect(box.locator('dt')).toHaveText([
      diagCopy.window,
      diagCopy.visible,
      diagCopy.zoom,
      diagCopy.shift,
      diagCopy.page,
      diagCopy.safe,
      diagCopy.pixels,
      diagCopy.screen,
      diagCopy.browser,
    ]);
    const value = (name: string): Locator => box.locator(`[data-diag="${name}"]`);
    await expect(value('window')).toHaveText('951 × 543');
    await expect(value('visible')).toHaveText('951 × 543');
    await expect(value('zoom')).toHaveText('1');
    await expect(value('shift')).toHaveText('0, 0');
    await expect(value('page')).toHaveText('951 / 951');
    await expect(value('safe')).toHaveText('0 · 59 · 21 · 59');
    await expect(value('pixels')).toHaveText('3');
    const screenSize = await page.evaluate(() => [screen.width, screen.height] as const);
    await expect(value('screen')).toHaveText(`${String(screenSize[0])} × ${String(screenSize[1])}`);
    await expect(value('browser')).toHaveText(userAgent);
    // Zoomed in as iOS Safari zooms on a field under 16 px, and panned right to the end, as the
    // owner's unfolded iPhone showed the page: the box reads the zoom and the shift.
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 16 / 15 });
    await expect(value('zoom')).toHaveText('1.07');
    await expect(value('visible')).toHaveText('891.56 × 509.06');
    await expect(value('window')).toHaveText('951 × 543');
    // Panned right to the end with the wheel over the wordmark: the box lets the pointer through
    // to the map, and the map takes a drag or a wheel over it as its own, not the page's.
    const wordmark = await page.locator('h1.wordmark').boundingBox();
    if (wordmark === null) throw new Error('no wordmark');
    await page.mouse.move(wordmark.x + wordmark.width / 2, wordmark.y + wordmark.height / 2);
    await page.mouse.wheel(2000, 0);
    // Most of the way or all of it (951 less 891.56 at most), wherever the browser stops it.
    await page.waitForFunction(() => (window.visualViewport?.offsetLeft ?? 0) > 50, null, {
      timeout: 30_000,
    });
    const [left, top] = await page.evaluate(
      () =>
        [
          window.visualViewport?.offsetLeft ?? Number.NaN,
          window.visualViewport?.offsetTop ?? Number.NaN,
        ] as const,
    );
    expect(left).toBeLessThanOrEqual(951 - (951 * 15) / 16 + 0.01);
    expect(top).toBe(0);
    await expect(value('shift')).toHaveText(diagFormat.pair(left, top));
    await expect(value('page')).toHaveText('951 / 951');
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await expect(value('zoom')).toHaveText('1');
    await expect(value('shift')).toHaveText('0, 0');
    // It reads again as the window changes, and stays on the screen, clear of its safe areas.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(value('window')).toHaveText('390 × 844');
    const where = await box.boundingBox();
    expect(where?.x).toBeGreaterThanOrEqual(59);
    expect((where?.x ?? 0) + (where?.width ?? 0)).toBeLessThanOrEqual(390 - 59);
    // Not there without ?diag=1.
    await page.goto(site);
    await waitForMap(page);
    await expect(page.locator('h1.wordmark')).toBeVisible();
    await expect(box).toHaveCount(0);
    expect(problems).toEqual([]);
    await context.close();
  });
  test('the night chart: new snow hour by hour, its range by 7 AM and never its forecast’s time, on a phone and a desktop, and none on a calm night', async ({
    browser,
  }) => {
    // First flights into streets, at two widths and three nights; with SNOWLIGHT_NIGHT_SHOTS
    // set, a screenshot of each for the owner.
    test.setTimeout(600_000);
    const shots = process.env.SNOWLIGHT_NIGHT_SHOTS ?? '';
    const S = '\u00a0';
    for (const phone of [true, false]) {
      const context = await browser.newContext({
        viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
        ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
        timezoneId: ZONE,
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      let kind: 'evening' | 'raised' | 'late' | 'calm' = 'evening';
      let clock = new Date('2026-01-13T03:05:00Z');
      await fixDate(page, clock);
      const { problems } = watch(page);
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: nightPredictions(kind) }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: quietClosings(clock) }),
      );
      const panel = page.locator('aside.detail');
      const section = panel.locator('.chance');
      const chart = section.locator('.chart');
      await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
      await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
      await expect(chart.locator('figcaption')).toHaveText('New snow, hour by hour');
      await expect(chart.locator('.col')).toHaveCount(10);
      await expect(chart.locator('.col.is-lit')).toHaveCount(4);
      await expect(chart.locator('.words.is-end')).toHaveText(`7 to 8${S}in by 7${S}AM`);
      await expect(chart.locator('.key li')).toHaveText([`Heaviest snow 12 to 4${S}AM`]);
      // No time under the gray bar where the span starts (12 AM) or under a lit bar but the
      // last (1 to 3 AM): only 4 AM, the span's end, may be named of its hours (critic r2 B1).
      const feet = await chart.locator('.time').allTextContents();
      for (const hour of ['12', '1', '2', '3']) expect(feet).not.toContain(`${hour}${S}AM`);
      // The header's time is the evening's own, never a morning's beside a night chart.
      await expect(page.locator('p.updated:not(.replay) time')).toHaveAttribute(
        'datetime',
        '2026-01-13T03:00:00Z',
      );
      // Never the forecast's time, in words or to a screen reader (the owner's ruling, Nov 1).
      await expect(chart.locator('.note')).toHaveCount(0);
      await expect(chart).not.toContainText(`7${S}PM`);
      await expect(chart).not.toContainText('hourly forecast');
      await expect(chart.locator('.time').first()).toHaveText(`10${S}PM`);
      await expect(chart).not.toContainText('Now');
      await expect(chart).not.toContainText('uses');
      // The snow line states no amount while the chart does (O6), never its forecast's time.
      await expect(section.locator('.sum > li').nth(1).locator('p').first()).toHaveText(
        'The forecast has more snow by noon than most storms. So the chance goes up.',
      );
      await expectChartFits(page, `night ${phone ? 'phone' : 'desktop'}`);
      const sideways = await panel.evaluate((node) => node.scrollWidth - node.clientWidth);
      expect(sideways).toBeLessThanOrEqual(0);
      const shoot = async (name: string): Promise<void> => {
        if (shots === '') return;
        const file = path.join(shots, `${name}-${phone ? 'phone' : 'desktop'}.png`);
        if (phone) {
          if ((await panel.getAttribute('data-detent')) !== 'full') {
            await panel.locator('.grip').tap();
            await expect(panel).toHaveAttribute('data-detent', 'full');
          }
          // A calm night has no chart: the chance and its sum, then.
          const chartShown = (await section.locator('.chart').count()) > 0;
          await section.locator(chartShown ? '.chart' : '.why').scrollIntoViewIfNeeded();
          await page.screenshot({ path: file });
        } else await panel.screenshot({ path: file });
      };
      await shoot('made-up-9pm');

      // The same night with no alert, the chance raised by the snow alone: the reason still shows.
      kind = 'raised';
      await page.reload();
      await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
      await expect(chart.locator('.col')).toHaveCount(10);
      await expect(section.locator('.reason')).toHaveText(
        'No winter warning or advisory is out. The forecast has snow or ice, so the chance goes up.',
      );
      await expect(section.locator('.sum > li').nth(1).locator('p').first()).toHaveText(
        'The forecast has snow by noon. So the chance goes up.',
      );
      await shoot('made-up-raised');

      // 3 AM: three hours left, from the 2 AM forecast; no span to name.
      kind = 'late';
      await showSchool(page, null);
      await expect(panel).toHaveCount(0);
      clock = new Date('2026-01-13T09:05:00Z');
      await fixDate(page, clock);
      await page.reload();
      await showSchool(page, SHAWNEE_MISSION_EAST);
      await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
      await expect(chart.locator('.col')).toHaveCount(4);
      await expect(chart.locator('.col.is-lit')).toHaveCount(0);
      await expect(chart.locator('.words.is-end')).toHaveText(`3 to 4${S}in by 7${S}AM`);
      await expect(chart.locator('.time').first()).toHaveText(`4${S}AM`);
      await expectChartFits(page, `late ${phone ? 'phone' : 'desktop'}`);
      await shoot('made-up-3am');

      // A calm night: no chart, the chance and its sum as before, the snow line its amount.
      kind = 'calm';
      await showSchool(page, null);
      await expect(panel).toHaveCount(0);
      clock = new Date('2026-01-13T03:05:00Z');
      await fixDate(page, clock);
      await page.reload();
      await showSchool(page, SHAWNEE_MISSION_EAST);
      await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
      await expect(section.locator('.chart')).toHaveCount(0);
      await expect(section.locator('.sum > li').nth(1).locator('p').first()).toContainText(
        '6 to 8 inches',
      );
      await shoot('made-up-calm');
      expect(problems).toEqual([]);
      await context.close();
    }
  });
  test('the GC5 owner pictures: Boston, Des Moines and Shawnee Mission on their real nights, and a calm district, every made-up fact blanked', async ({
    browser,
  }) => {
    // Only with SNOWLIGHT_OWNER_SHOTS (a folder): the lead's pictures for the owner, on the
    // default theme, the light one and Snowball. The bars, range and span are the GC1 replays'
    // own; the chance, its moves, its delay and its sum are made up for the scene and covered by
    // a plain block that says so, as is any usual announcement (none of these scenes has one).
    // Each picture's key box goes in keys.json beside it, for the key's crops.
    const folder = process.env.SNOWLIGHT_OWNER_SHOTS ?? '';
    test.skip(folder === '', 'SNOWLIGHT_OWNER_SHOTS is not set');
    test.setTimeout(600_000);
    const scenes = [
      { ...BOSTON_9PM, name: 'boston-9pm-2026-01-25-night' },
      { ...DES_MOINES_9PM, name: 'des-moines-9pm-2024-01-08-night' },
      SHAWNEE_MISSION_5PM,
      CALM_BEACH_PARK,
    ];
    const keys: Record<string, unknown> = {};
    for (const theme of ['midnight', 'daylight', 'snowball']) {
      for (const phone of [true, false]) {
        for (const scene of scenes) {
          const now = new Date(new Date(scene.now).getTime() + 5 * 60_000);
          const context = await browser.newContext({
            viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
            ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
            timezoneId: scene.zone,
            serviceWorkers: 'block',
          });
          const page = await context.newPage();
          if (theme !== 'midnight') {
            await page.addInitScript((id) => {
              localStorage.setItem('snowlight:theme', JSON.stringify({ id }));
            }, theme);
          }
          await fixDate(page, now);
          const { problems } = watch(page);
          await page.route('**/data/predictions/latest.json*', (route) =>
            route.fulfill({ contentType: 'application/json', body: realPredictions(scene) }),
          );
          await page.route('**/data/schools/details/0*.json*', (route) =>
            route.fulfill({ contentType: 'application/json', body: realDetails(scene.school) }),
          );
          await page.route('**/data/live/closings.json*', (route) =>
            route.fulfill({ contentType: 'application/json', body: quietClosings(now) }),
          );
          const panel = page.locator('aside.detail');
          const section = panel.locator('.chance');
          const chart = section.locator('.chart');
          await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
          await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
          const label = `${scene.name} ${theme} ${phone ? 'phone' : 'desktop'}`;
          await expect(panel.locator('h2'), label).toHaveText(scene.school.name);
          const night = 'night' in scene;
          await expect(chart, label).toHaveCount(night ? 1 : 0);
          if ('words' in scene) {
            await expect(chart.locator('.words.is-end'), label).toHaveText(scene.words);
          }
          await expect(section.locator('.words.is-announces'), label).toHaveCount(0);
          if (theme === 'snowball') {
            // Kept on this device, as one who bought it: the page opens in it, in its own face.
            await expect
              .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
              .toBe('snowball');
            await fontsReady(page);
            await page.waitForTimeout(1000);
          }
          await expect(chart.locator('.note'), label).toHaveCount(0);
          if (night) await expect(chart, label).not.toContainText('hourly forecast');
          // The made-up facts under a plain block that says so, in the theme's own quiet colors.
          await section.evaluate((node) => {
            for (const hidden of node.querySelectorAll('.hero, .why')) {
              if (!(hidden instanceof HTMLElement)) continue;
              if (getComputedStyle(hidden).position === 'static')
                hidden.style.position = 'relative';
              const block = document.createElement('div');
              block.textContent = 'test number hidden';
              block.style.cssText =
                'position:absolute;inset:-3px;z-index:5;display:flex;align-items:center;' +
                'justify-content:center;font:12px/1.2 sans-serif;color:var(--text-2);' +
                'background:color-mix(in srgb, var(--text-2) 18%, var(--surface-1));' +
                'border-radius:6px';
              hidden.append(block);
            }
          });
          const mask = [
            section.locator('.words.is-announces'),
            section.locator('.line.is-announces'),
          ];
          const file = path.join(
            folder,
            `${scene.name}-${theme}-${phone ? 'phone' : 'desktop'}.png`,
          );
          if (phone) {
            if ((await panel.getAttribute('data-detent')) !== 'full') {
              await panel.locator('.grip').tap();
              await expect(panel).toHaveAttribute('data-detent', 'full');
            }
            await section.locator(night ? '.chart' : '.why').scrollIntoViewIfNeeded();
            await page.screenshot({ path: file, mask, maskColor: '#808080' });
          } else await panel.screenshot({ path: file, mask, maskColor: '#808080' });
          if (night) {
            if ((await chart.locator('.key li').count()) > 0) {
              await expectKeyWithWords(chart, label);
            }
            const box = await chart.locator('.key, .times').last().boundingBox();
            const origin = phone ? { x: 0, y: 0 } : await panel.boundingBox();
            const scale = phone ? 2 : 1;
            if (box !== null && origin !== null) {
              keys[path.basename(file)] = {
                x: Math.round((box.x - origin.x) * scale),
                y: Math.round((box.y - origin.y) * scale),
                width: Math.round(box.width * scale),
                height: Math.round(box.height * scale),
              };
            }
          }
          expect(problems, label).toEqual([]);
          await context.close();
        }
      }
    }
    writeFileSync(path.join(folder, 'keys.json'), `${JSON.stringify(keys, null, 2)}\n`);
  });
  test('the night chart on real nights: 13 bars at 5 PM with the last lit, tenths, Boston and Des Moines at 9 PM, and 3 AM, on a phone and a desktop', async ({
    browser,
  }) => {
    // The GC1 replays' own numbers (REAL_NIGHTS), each at its own moment and zone; with
    // SNOWLIGHT_NIGHT_SHOTS set, a screenshot of each for the owner, named "real-...".
    test.setTimeout(900_000);
    const shots = process.env.SNOWLIGHT_NIGHT_SHOTS ?? '';
    expect(REAL_NIGHTS.length).toBeGreaterThanOrEqual(5);
    for (const phone of [true, false]) {
      for (const scene of REAL_NIGHTS) {
        const now = new Date(new Date(scene.now).getTime() + 5 * 60_000);
        const context = await browser.newContext({
          viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
          ...(phone ? { deviceScaleFactor: 2, isMobile: true, hasTouch: true } : {}),
          timezoneId: scene.viewer ?? scene.zone,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await fixDate(page, now);
        const { problems } = watch(page);
        await page.route('**/data/predictions/latest.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: realPredictions(scene) }),
        );
        await page.route('**/data/schools/details/0*.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: realDetails(scene.school) }),
        );
        await page.route('**/data/live/closings.json*', (route) =>
          route.fulfill({ contentType: 'application/json', body: quietClosings(now) }),
        );
        // The school is made up in the details above: its own small file comes empty.
        await withoutOwnFile(page);
        const panel = page.locator('aside.detail');
        const section = panel.locator('.chance');
        const chart = section.locator('.chart');
        await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
        await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
        const label = `${scene.name} ${phone ? 'phone' : 'desktop'}`;
        // The night's own district's school heads the panel, never another's.
        await expect(panel.locator('h2'), label).toHaveText(scene.school.name);
        await expect(panel, label).toContainText(scene.school.city);
        await expect(chart.locator('figcaption'), label).toHaveText('New snow, hour by hour');
        await expect(chart.locator('.col'), label).toHaveCount(scene.night.least.length + 1);
        const lit =
          scene.night.heavy === undefined ? 0 : scene.night.heavy[1] - scene.night.heavy[0];
        await expect(chart.locator('.col.is-lit'), label).toHaveCount(lit);
        if (scene.night.heavy?.[1] === scene.night.least.length) {
          // The last bar lit, under the range glyph.
          await expect(chart.locator('.col').last(), label).toHaveClass(/is-lit/u);
        }
        await expect(chart.locator('.words.is-end'), label).toHaveText(scene.words);
        await expect(chart.locator('.time').first(), label).toHaveText(scene.first);
        // The heaviest span's key and the foot rule on real numbers (critic r3 S8): the key
        // names the span's own hours, and no time sits under the gray bar where it starts or
        // under a lit bar but the last, so the key's hours are never contradicted.
        const HOUR = 3_600_000;
        const start = Math.ceil(new Date(scene.now).getTime() / HOUR) * HOUR;
        if (scene.night.heavy === undefined) {
          await expect(chart.locator('.key li'), label).toHaveCount(0);
        } else {
          const [first, last] = scene.night.heavy;
          const zones = { school: scene.zone, viewer: scene.viewer ?? scene.zone };
          await expect(chart.locator('.key li'), label).toHaveText([
            chanceFormat.heaviestKey(
              new Date(start + first * HOUR),
              new Date(start + last * HOUR),
              zones,
            ),
          ]);
          const hourOf = (at: number): string =>
            new Intl.DateTimeFormat('en-US', { hour: 'numeric', timeZone: scene.zone })
              .format(new Date(at))
              .replace(' ', '\u00a0');
          const feet = (await chart.locator('.time').allTextContents()).map((time) =>
            time.replace(/\s[A-Z]T$/u, ''),
          );
          expect(feet, label).toContain(hourOf(start + last * HOUR));
          for (let bar = Math.max(first, 1); bar < last; bar += 1) {
            expect(feet, `${label}: a time under bar ${String(bar)}`).not.toContain(
              hourOf(start + bar * HOUR),
            );
          }
          await expectKeyWithWords(chart, label);
          if (phone) {
            // The narrowest phone: the key still one unit, its words wrapping under themselves.
            await page.setViewportSize({ width: 320, height: 700 });
            await expectKeyWithWords(chart, `${label} 320`);
            await page.setViewportSize({ width: 390, height: 844 });
            // Snowball, the one theme in another face (Fredoka, narrower than Geist): the key
            // still sits with its words at 390 and 320 px (chart-on critic S4), then back.
            const keep = (id: string | null): Promise<void> =>
              page.evaluate((next) => {
                if (next === null) localStorage.removeItem('snowlight:theme');
                else localStorage.setItem('snowlight:theme', JSON.stringify({ id: next }));
              }, id);
            await keep('snowball');
            // By its id again, not a reload: the night's own name for the school is not the one
            // this build has a page for.
            await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
            await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
            await expect
              .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
              .toBe('snowball');
            await fontsReady(page);
            await expect
              .poll(() => chart.evaluate((node) => getComputedStyle(node).fontFamily))
              .toMatch(/Fredoka/u);
            await expectKeyWithWords(chart, `${label} snowball`);
            await page.setViewportSize({ width: 320, height: 700 });
            await expectKeyWithWords(chart, `${label} snowball 320`);
            await page.setViewportSize({ width: 390, height: 844 });
            await keep(null);
            await page.goto(`${site}?school=${SHAWNEE_MISSION_EAST}`);
            await expect(section.locator('.number')).toHaveText('64%', { timeout: 60_000 });
          }
        }
        // Seen from another zone, every time at the foot names the district's.
        if (scene.viewer !== undefined) {
          for (const time of await chart.locator('.time').allTextContents())
            expect(time, label).toMatch(/\sCT$/u);
        }
        // The usual announcement: its dashed line and words in the night drawn, both rows read.
        await expect(chart.locator('.line.is-announces'), label).toHaveCount(
          scene.announces === undefined ? 0 : 1,
        );
        if (scene.announces !== undefined) {
          await expect(chart.locator('.words.is-announces'), label).toContainText(
            'Usually announces 5:30\u00a0AM',
          );
          // Both rows of words over the plot: the answer and the announcement (each kept clear
          // of the other, the bars and the times by expectChartFits below).
          await expect(chart.locator('.words'), label).toHaveCount(2);
        }
        await expect(chart, label).not.toContainText('Now');
        await expect(chart, label).not.toContainText('uses');
        // The header follows the scene's reading.
        await expect(page.locator('p.updated:not(.replay) time'), label).toHaveAttribute(
          'datetime',
          new Date(now.getTime() - 5 * 60_000).toISOString().replace('.000Z', 'Z'),
        );
        await expectChartFits(page, label);
        const sideways = await panel.evaluate((node) => node.scrollWidth - node.clientWidth);
        expect(sideways, label).toBeLessThanOrEqual(0);
        if (shots !== '') {
          const file = path.join(shots, `real-${scene.name}-${phone ? 'phone' : 'desktop'}.png`);
          // The chance, its delay line and its sum are made up for the scene, as is the usual
          // announcement where a scene has one: blanked in the picture, so no made-up number,
          // record or time sits under a real district's name (critic r3 S1, data lens).
          const mask = [
            section.locator('.hero'),
            section.locator('.why'),
            chart.locator('.words.is-announces'),
            chart.locator('.line.is-announces'),
          ];
          if (phone) {
            if ((await panel.getAttribute('data-detent')) !== 'full') {
              await panel.locator('.grip').tap();
              await expect(panel).toHaveAttribute('data-detent', 'full');
            }
            await chart.scrollIntoViewIfNeeded();
            await page.screenshot({ path: file, mask });
          } else await panel.screenshot({ path: file, mask });
        }
        expect(problems, label).toEqual([]);
        await context.close();
      }
    }
  });

  test('closings for later days show as quiet rings up close, never further out, yielding to every label, with their key line and panel lines', async ({
    browser,
    streets,
  }) => {
    test.setTimeout(420_000);
    // The names the rings give way to are the real map's, Olathe's among them.
    await streets.fromOutside();
    // SYNTHETIC: every district and the private school on Kansas City's clock, as above.
    const zoned = JSON.parse(syntheticPredictions()) as {
      days: string[];
      districts: { district: number; time_zone: string; days: unknown[] }[];
      schools?: unknown[];
      outlooks?: unknown[];
      zones?: string[];
    };
    const calm = zoned.days.map(() => ({ state: 'no_threat' }));
    for (const district of [0, 1, 2, 3]) {
      if (!zoned.districts.some((entry) => entry.district === district)) {
        zoned.districts.push({ district, time_zone: ZONE, days: calm });
      }
    }
    zoned.districts.sort((a, b) => a.district - b.district);
    zoned.outlooks = [{ state: 'no_threat' }];
    zoned.zones = [ZONE];
    zoned.schools = [{ school: 4, zone: 0, days: zoned.days.map(() => 0) }];
    const predictions = JSON.stringify(zoned);
    // SYNTHETIC, in the published file's own bounds (pipeline/snowlight/schemas/live.py: each
    // day today or tomorrow somewhere at generated_at): Monday as the staged file has it (Border
    // Star closed, Wrenwood Hill delayed); Tuesday, the later day before 3:30 PM, Olathe North
    // closed, Blue Valley remote and Border Star closed again.
    const closings = JSON.stringify({
      schema_version: 1,
      generated_at: '2026-01-12T17:40:00Z',
      directory: STAMP,
      days: [
        {
          day: SYNTHETIC_DAY,
          gaps: [3, 0],
          statuses: [0, 1],
          announced: [98, 40],
          reasons: [0, 1],
          shifts: [120],
          clocks: [null],
        },
        {
          day: '2026-01-13',
          gaps: [0, 1, 0],
          statuses: [0, 2, 0],
          announced: [8, 19, 8],
          reasons: [0, 0, 0],
          shifts: [],
          clocks: [],
        },
      ],
    });
    const RING_LAYERS = ['later-rings', 'later-rings-close', 'later-rings-near'];
    /** The rings drawn now: each one's school id and status. */
    const ringsShown = (page: Page): Promise<string[]> =>
      page.evaluate((layers) => {
        const map = window.snowlightMap;
        const on = layers.filter((id) => map?.getLayer(id) !== undefined);
        if (map === undefined || on.length === 0) return [];
        return [
          ...new Set(
            map.queryRenderedFeatures({ layers: on }).map((feature) => {
              const { id, status } = feature.properties as { id: string; status: number };
              return `${id} ${String(status)}`;
            }),
          ),
        ].sort();
      }, RING_LAYERS);
    /** The place names drawn now, from the first label layer up, with the rings on or off. */
    const labelsWith = async (page: Page, rings: boolean): Promise<string[]> => {
      await page.evaluate(
        ([layers, on]) => {
          const map = window.snowlightMap;
          for (const id of layers) {
            if (map?.getLayer(id) !== undefined) {
              map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
            }
          }
        },
        [RING_LAYERS, rings] as const,
      );
      await settleMap(page);
      return page.evaluate((first) => {
        const map = window.snowlightMap;
        if (map === undefined) return [];
        const order = map.getLayersOrder();
        const labels = order
          .slice(order.indexOf(first))
          .filter((id) => map.getLayer(id)?.type === 'symbol');
        return [
          ...new Set(
            map
              .queryRenderedFeatures({ layers: labels })
              .map((feature) => `${feature.layer.id} ${String(feature.properties.name ?? '')}`),
          ),
        ].sort();
      }, FIRST_LABEL_LAYER);
    };
    const tuesday = laterFormat.day('2026-01-13', SYNTHETIC_DAY);
    /** A page on this theme, size and clock, the later days staged. */
    const open = async (
      theme: 'midnight' | 'daylight',
      options: Parameters<typeof browser.newContext>[0],
    ): Promise<{ page: Page; problems: string[]; close: () => Promise<void> }> => {
      const context = await browser.newContext({ serviceWorkers: 'block', ...options });
      const page = await context.newPage();
      // Noon in Kansas City on Monday: the map shows Monday's lights, and Tuesday is a later day.
      await fixDate(page, SYNTHETIC_NOW);
      if (theme === 'daylight') {
        await page.addInitScript(
          ([key, value]) => {
            localStorage.setItem(key, value);
          },
          [THEME_STORAGE_KEY, JSON.stringify({ id: 'daylight' })] as const,
        );
      }
      const { problems } = watch(page);
      await page.route('**/data/predictions/latest.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: predictions }),
      );
      await page.route('**/data/live/closings.json*', (route) =>
        route.fulfill({ contentType: 'application/json', body: closings }),
      );
      return { page, problems, close: () => context.close() };
    };
    /** A box's top and bottom, or a failure naming it. */
    const span = async (
      page: Page,
      selector: string,
    ): Promise<{ top: number; bottom: number; left: number; right: number }> => {
      const box = await page.locator(selector).boundingBox();
      if (box === null) throw new Error(`${selector} has no box`);
      return { top: box.y, bottom: box.y + box.height, left: box.x, right: box.x + box.width };
    };
    for (const theme of ['midnight', 'daylight'] as const) {
      const { page, problems, close } = await open(theme, {
        viewport: { width: 1440, height: 900 },
        timezoneId: ZONE,
      });
      // Over Blue Valley High, up close: Olathe North beside it.
      await page.goto(`${site}?at=${String(BLUE_VALLEY.lat)},${String(BLUE_VALLEY.lon)},11`);
      await waitForMap(page);
      // Today's two lights, as ever: Border Star closed, Wrenwood Hill delayed.
      await expect.poll(async () => (await glowStats(page)).glowCount, { timeout: 30_000 }).toBe(2);
      // A ring for each school with a later day and no light today: Olathe North closed and Blue
      // Valley remote, Tuesday; none for Border Star, lit today.
      await expect
        .poll(
          () =>
            page.evaluate(() =>
              [
                ...new Set(
                  (window.snowlightMap?.querySourceFeatures('later-days') ?? []).map((feature) => {
                    const { id, status } = feature.properties as { id: string; status: number };
                    return `${id} ${String(status)}`;
                  }),
                ),
              ].sort(),
            ),
          { timeout: 30_000 },
        )
        .toEqual(['201014000137 0', '201200000112 2']);
      // Across the county, Blue Valley's is drawn; Olathe North's sits under the town's name
      // there, and gives way to it.
      await expect.poll(() => ringsShown(page), { timeout: 30_000 }).toEqual(['201200000112 2']);
      // Under the lights and every label, over the school dots, and keeping no label's room.
      const order = await page.evaluate(() => window.snowlightMap?.getLayersOrder() ?? []);
      for (const id of RING_LAYERS) {
        expect(order.indexOf(id), `${theme} ${id}`).toBeGreaterThan(-1);
        expect(order.indexOf(id), `${theme} ${id}`).toBeLessThan(order.indexOf(GLOW_LAYER));
        expect(order.indexOf(id), `${theme} ${id}`).toBeLessThan(order.indexOf(FIRST_LABEL_LAYER));
      }
      expect(order.filter((id) => id.startsWith('later-')).sort(), theme).toEqual(RING_LAYERS);
      // Every place name drawn without the rings is drawn with them, across a county and closer.
      for (const zoom of [10.6, 11.5, 13.5]) {
        await page.evaluate((z) => {
          window.snowlightMap?.jumpTo({ zoom: z });
        }, zoom);
        const without = await labelsWith(page, false);
        expect(await labelsWith(page, true), `${theme} zoom ${String(zoom)}`).toEqual(without);
      }
      // Closer in, where the names keep clear of every school's dot, every ring is drawn:
      // Olathe North's too.
      await page.evaluate(() => {
        window.snowlightMap?.jumpTo({ center: [-94.8093, 38.888], zoom: 13.5 });
      });
      await settleMap(page);
      expect(await ringsShown(page), theme).toContain('201014000137 0');
      // The key's line names the rings and the later day with its count.
      const key = page.locator('.later-key');
      await expect(key, theme).toBeVisible();
      await expect(key.locator('.visible'), theme).toHaveText(`${laterCopy.title} ${tuesday} 3`, {
        useInnerText: true,
      });
      await expect(key.locator('.sr-only'), theme).toHaveText('Later days: Tuesday, 3 schools');
      // Over the key, clear of it.
      expect((await span(page, '.later-key')).bottom, theme).toBeLessThanOrEqual(
        (await span(page, '.legend')).top,
      );
      // The regional view and the national one: no ring, and the key's line all the same.
      for (const zoom of [7, 4]) {
        await page.evaluate((z) => {
          window.snowlightMap?.jumpTo({ zoom: z });
        }, zoom);
        await settleMap(page);
        expect(await ringsShown(page), `${theme} zoom ${String(zoom)}`).toEqual([]);
        await expect(key, theme).toBeVisible();
      }
      // Border Star's panel: lit today and closed tomorrow too, both lines, the later one with
      // the ring's glyph; and the key's line steps aside under the open panel.
      await page.goto(`${site}?school=${BORDER_STAR_ID}`);
      const headlines = page.locator('.detail .status .headline');
      await expect(headlines, theme).toHaveText([
        copy.statusLine.closed.today,
        copy.statusLine.closed.tomorrow,
      ]);
      await expect(headlines.nth(0).locator('.glyph'), theme).not.toHaveClass(/is-later/);
      await expect(headlines.nth(1).locator('.glyph'), theme).toHaveClass(/is-later/);
      await expect(key, theme).toHaveCount(1, { timeout: 30_000 });
      await expect(key, theme).toBeHidden();
      // Blue Valley's: tomorrow, a later day on the map before 3:30 PM, with the ring's glyph.
      await page.goto(`${site}?school=201200000112`);
      await expect(headlines, theme).toHaveText([copy.statusLine.remote.tomorrow]);
      await expect(headlines.nth(0).locator('.glyph'), theme).toHaveClass(/is-later/);
      await expect(key, theme).toHaveCount(1, { timeout: 30_000 });
      await expect(key, theme).toBeHidden();
      expect(problems, theme).toEqual([]);
      await close();
    }
    // A visitor whose own today is Tuesday already (Tokyo), on a desktop and a phone: the day
    // line ("Showing Monday") and the later days' line both, each over the next, inside the
    // screen and clear of the locate button; with the credits open, the later days' line steps
    // aside and the day line is lifted clear of them.
    for (const [name, options] of [
      ['desktop', { viewport: { width: 1280, height: 800 } }],
      ['phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
      ['narrow phone', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }],
    ] as const) {
      const { page, problems, close } = await open('daylight', {
        ...options,
        timezoneId: 'Asia/Tokyo',
      });
      await page.goto(`${site}?at=${String(BLUE_VALLEY.lat)},${String(BLUE_VALLEY.lon)},11`);
      await waitForMap(page);
      const key = page.locator('.later-key');
      const day = page.locator('.map-day');
      await expect(key, name).toBeVisible({ timeout: 30_000 });
      await expect(day, name).toBeVisible();
      await expect(day, name).toHaveText(
        format.mapDays([{ day: SYNTHETIC_DAY, today: true, regions: [] }], '2026-01-13') ?? '',
      );
      await expect(key.locator('.visible'), name).toHaveText(`${laterCopy.title} ${tuesday} 3`, {
        useInnerText: true,
      });
      const width = options.viewport.width;
      const [line, later, legend] = await Promise.all([
        span(page, '.map-day'),
        span(page, '.later-key'),
        span(page, '.legend'),
      ]);
      // The locate button, where the screen has one (a phone's).
      const locate = await page.locator('.locate').boundingBox();
      expect(line.bottom, name).toBeLessThanOrEqual(later.top);
      expect(later.bottom, name).toBeLessThanOrEqual(legend.top);
      for (const [what, box] of [
        ['day line', line],
        ['later days', later],
      ] as const) {
        expect(box.left, `${name} ${what}`).toBeGreaterThanOrEqual(0);
        expect(box.right, `${name} ${what}`).toBeLessThanOrEqual(width);
        expect(box.top, `${name} ${what}`).toBeGreaterThanOrEqual(0);
      }
      // Clear of the locate button across from it, where they share a height.
      if (locate !== null && later.bottom > locate.y && later.top < locate.y + locate.height) {
        expect(later.right, name).toBeLessThanOrEqual(locate.x);
      }
      // Every day the line lists is on its one line, whole, inside it: none wrapped to the
      // second line, which is cut off, so the line shows every day the map rings.
      const placed = await key.locator('.visible').evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll('.day')].map((day) => {
          const at = day.getBoundingClientRect();
          return (
            at.width > 0 &&
            at.left >= box.left - 0.5 &&
            at.right <= box.right + 0.5 &&
            at.top >= box.top - 0.5 &&
            at.bottom <= box.bottom + 0.5
          );
        });
      });
      expect(placed, name).toEqual([true]);
      await page.locator('.maplibregl-ctrl-attrib-button').click();
      const credits = page.locator('.maplibregl-ctrl-attrib.maplibregl-compact-show');
      await expect(credits, name).toBeVisible({ timeout: 30_000 });
      await expect(key, name).toBeHidden();
      await expect(day, name).toBeVisible();
      const [lifted, shown] = await Promise.all([
        span(page, '.map-day'),
        span(page, '.maplibregl-ctrl-attrib.maplibregl-compact-show'),
      ]);
      expect(lifted.bottom, name).toBeLessThanOrEqual(shown.top);
      expect(problems, name).toEqual([]);
      await close();
    }
  });
});

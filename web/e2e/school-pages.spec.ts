/**
 * The school pages (tools/school-pages.ts): a build of the open site of its own, with the small
 * directory of tests/fixtures/school-pages.ts staged and live files made here at the time the
 * test runs (their statuses and chances are made up for it, and live only in its temporary
 * folder), read through SNOWLIGHT_PAGES_LIVE, with a live root of its own (LIVE, answered by
 * page.route) for the pages' live refresh (src/pages/live.ts). And the locked site the suite
 * already serves (the waitlist build): no page at all, and robots.txt as it was.
 *
 * The preview answers an address with no file as GitHub Pages does: the site's 404.html, with
 * status 404 (pagesNotFound).
 *
 * Runs once, under the desktop project; tests set their own viewports.
 */
import {
  existsSync,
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

import { expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import type { Plugin, PreviewServer } from 'vite';

import { chanceFormat } from '../src/copy-chance';
import { format } from '../src/copy-format';
import {
  SHAWNEE_MISSION_EAST,
  closings,
  detailsIndex,
  meta,
  points,
  predictions,
  shard,
} from '../tests/fixtures/school-pages';
import { WAITLIST_URL } from './waitlist-server';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const EAST = '/schools/ks/shawnee-mission-east-high-201164001574/';
/** The live root this build names: never a real host, every read answered by page.route. */
const LIVE = 'https://live.snow.test/v1/';
const STAR = '/schools/mo/border-star-montessori-291640000557/';

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
});

test.describe.configure({ timeout: 120_000 });

function filesIn(folder: string, prefix = ''): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesIn(path.join(folder, entry.name), `${prefix}${entry.name}/`)
      : [`${prefix}${entry.name}`],
  );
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

/**
 * GitHub Pages' answer to an address with no file in `outDir`: the site's 404.html, with status
 * 404. After the preview's own files and pages (a folder's index.html), before its empty 404.
 */
function pagesNotFound(outDir: string): Plugin {
  return {
    name: 'e2e:pages-not-found',
    configurePreviewServer(server) {
      return () => {
        server.middlewares.use((request, response, next) => {
          const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
          const file = path.join(outDir, pathname);
          if (existsSync(file) && statSync(file).isFile()) {
            next();
            return;
          }
          response.statusCode = 404;
          response.setHeader('content-type', 'text/html; charset=utf-8');
          response.end(readFileSync(path.join(outDir, '404.html')));
        });
      };
    },
  };
}

/** The calendar day in Kansas City at `at`, and the one after it. */
function kansasDays(at: Date): [string, string] {
  const day = format.localDay(at, 'America/Chicago');
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return [day, next];
}

test.describe('the open site', () => {
  test.describe.configure({ mode: 'default' });
  let root = '';
  let server: PreviewServer | undefined;
  let site = '';
  let today = '';

  test.beforeAll(async () => {
    test.setTimeout(240_000);
    if (test.info().project.name !== 'desktop') return;
    root = mkdtempSync(path.join(tmpdir(), 'snowlight-school-pages-e2e-'));
    const publicDir = path.join(root, 'public');
    for (const file of filesIn(path.join(WEB, 'public'))) {
      if (file.startsWith('data/')) continue;
      mkdirSync(path.dirname(path.join(publicDir, file)), { recursive: true });
      writeFileSync(path.join(publicDir, file), readFileSync(path.join(WEB, 'public', file)));
    }
    const data = path.join(publicDir, 'data', 'schools');
    mkdirSync(path.join(data, 'details'), { recursive: true });
    writeFileSync(path.join(data, 'meta.json'), JSON.stringify(meta()));
    writeFileSync(path.join(data, 'points.bin'), points());
    writeFileSync(path.join(data, 'details', 'index.json'), JSON.stringify(detailsIndex()));
    writeFileSync(path.join(data, 'details', '0.json'), JSON.stringify(shard()));
    // The live files of this moment: Shawnee Mission East closed on its today.
    const now = Date.now();
    const days = kansasDays(new Date(now));
    today = days[0];
    const live = path.join(root, 'live');
    mkdirSync(path.join(live, 'live'), { recursive: true });
    mkdirSync(path.join(live, 'predictions'), { recursive: true });
    writeFileSync(
      path.join(live, 'live', 'closings.json'),
      JSON.stringify(
        closings(new Date(now - 5 * 60_000).toISOString().replace(/\.\d+Z$/u, 'Z'), {
          [today]: [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 30 }],
        }),
      ),
    );
    writeFileSync(
      path.join(live, 'predictions', 'latest.json'),
      JSON.stringify(
        predictions(
          new Date(now - 10 * 60_000).toISOString().replace(/\.\d+Z$/u, 'Z'),
          days,
          [0.62, 0.2, 0.3, 0.1],
          // Each day's why as the file gives it: a calm day's, counted over the region's days.
          [
            { base: { kind: 'pooled', points: 62, scope: 'region' } },
            { base: { kind: 'pooled', points: 30, scope: 'region' } },
          ],
        ),
      ),
    );
    const outDir = path.join(root, 'site');
    process.env.SNOWLIGHT_PAGES_LIVE = live;
    const before = process.env.VITE_SNOWLIGHT_LIVE_ROOT;
    process.env.VITE_SNOWLIGHT_LIVE_ROOT = LIVE;
    try {
      await build({
        root: WEB,
        publicDir,
        cacheDir: path.join(root, 'vite-cache'),
        logLevel: 'warn',
        build: { outDir, emptyOutDir: true },
      });
    } finally {
      delete process.env.SNOWLIGHT_PAGES_LIVE;
      if (before === undefined) delete process.env.VITE_SNOWLIGHT_LIVE_ROOT;
      else process.env.VITE_SNOWLIGHT_LIVE_ROOT = before;
    }
    const port = await freePort();
    server = await preview({
      root: WEB,
      logLevel: 'warn',
      plugins: [pagesNotFound(outDir)],
      build: { outDir },
      preview: { host: '127.0.0.1', port, strictPort: true },
    });
    site = `http://127.0.0.1:${String(port)}`;
  });

  test.afterAll(async () => {
    await server?.close();
    if (root !== '') rmSync(root, { recursive: true, force: true });
  });

  test('a school page reads whole with no script: name, district, place, dated status and chance, map link', async ({
    browser,
    request,
  }) => {
    const served = await request.get(`${site}${EAST}`);
    expect(served.status()).toBe(200);
    const html = await served.text();
    const closed = `Closed ${format.day(today)} · Winter storm`;
    for (const text of [
      '<h1>Shawnee Mission East High</h1>',
      'Public school in Prairie Village, KS · <a href="/districts/ks/',
      closed,
      'Updated <time datetime="',
      'Chance of no school on ',
      // The one plain reason the panel shows under the chance (its Wednesday's: Tuesday is closed).
      `<p class="reason">${chanceFormat.plain.headline.calm(30)}</p>`,
      // What the forecast is for, by the directory's one entry.
      'This forecast is for Shawnee Mission East High as the federal school directory lists it: one entry, grades 9–12, at 7500 Mission Rd, Prairie Village, KS 66208.',
      'href="/?school=201164001574"',
    ]) {
      expect(html).toContain(text);
    }
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${site}${EAST}`);
    await expect(page.locator('h1')).toHaveText('Shawnee Mission East High');
    await expect(page.locator('main')).toContainText(closed);
    await expect(page.locator('main')).toContainText(
      /Updated \w{3}, \w{3} \d+, \d+:\d\d\s[AP]M CS?T/u,
    );
    await expect(page.locator('main')).toContainText(
      /Chance of no school on \w{3}, \w{3} \d+: \d+%/u,
    );
    await expect(
      page.getByRole('link', { name: 'Open Shawnee Mission East High on the live map' }),
    ).toHaveAttribute('href', '/?school=201164001574');
    // A school in a district with no storm in the forecast: the live map for its chance.
    await page.goto(`${site}${STAR}`);
    await expect(page.locator('main')).toContainText(
      'The chance of a snow day is on the live map.',
    );
    await expect(page.locator('main')).toContainText(`No closing, delay or remote day posted for`);
    await context.close();
  });

  test('with a script, the status and chance are worked out again from the live files', async ({
    browser,
    request,
  }) => {
    const html = await (await request.get(`${site}${EAST}`)).text();
    const script = /<script src="(\/pages\/live\.[0-9a-f]{10}\.js)" defer><\/script>/u.exec(
      html,
    )?.[1];
    expect(script).toBeDefined();
    expect(html).toMatch(/<main data-school="\d+" data-district="\d+">/u);
    // The live files of now: East delayed two hours today, its chance as before.
    const now = Date.now();
    const days = kansasDays(new Date(now));
    const iso = (at: number): string => new Date(at).toISOString().replace(/\.\d+Z$/u, 'Z');
    const fresh = closings(iso(now - 60_000), {
      [days[0]]: [{ school: SHAWNEE_MISSION_EAST, status: 1, shift: 120, reason: 0, ago: 3 }],
    });
    const chances = predictions(iso(now - 60_000), days, [0.62, 0.2, 0.3, 0.1]);
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const asked: string[] = [];
    await page.route(`${LIVE}**`, async (route) => {
      const url = route.request().url();
      asked.push(url.slice(LIVE.length));
      await route.fulfill({
        json: url.endsWith('live/closings.json') ? fresh : chances,
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    await page.goto(`${site}${EAST}`);
    const status = page.locator('section', { hasText: 'Latest status' });
    await expect(status).toContainText(`Delayed start ${format.day(today)} · 2-hour delay`);
    await expect(status).not.toContainText('Closed');
    await expect(status.locator('time')).toHaveAttribute('datetime', iso(now - 60_000));
    await expect(page.locator('main')).toContainText(
      /Chance of no school on \w{3}, \w{3} \d+: \d+%/u,
    );
    expect(asked.sort()).toEqual(['live/closings.json', 'predictions/latest.json']);
    await context.close();
  });

  test('with a script, a page whose live files cannot be read stays as built', async ({
    browser,
  }) => {
    const closed = `Closed ${format.day(today)} · Winter storm`;
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    let failed = 0;
    await page.route(`${LIVE}**`, async (route) => {
      failed++;
      await route.abort('connectionrefused');
    });
    await page.goto(`${site}${EAST}`);
    await expect.poll(() => failed).toBe(2);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('section', { hasText: 'Latest status' })).toContainText(closed);
    await expect(page.locator('main')).toContainText(/Chance of no school on /u);
    // A file for another directory changes nothing either.
    await page.unroute(`${LIVE}**`);
    const elsewhere = { generated_on: '2026-01-01', schools: 1, districts: 1 };
    await page.route(`${LIVE}**`, async (route) => {
      await route.fulfill({
        json: closings(new Date().toISOString().replace(/\.\d+Z$/u, 'Z'), {}, elsewhere),
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('section', { hasText: 'Latest status' })).toContainText(closed);
    await context.close();
  });

  test('the sitemaps, robots.txt and llms.txt are served', async ({ request }) => {
    const index = await (await request.get(`${site}/sitemap.xml`)).text();
    expect(index).toContain('<loc>https://snowlightmap.com/sitemaps/schools-1.xml</loc>');
    const schools = await (await request.get(`${site}/sitemaps/schools-1.xml`)).text();
    expect(schools).toContain(`<loc>https://snowlightmap.com${EAST}</loc>`);
    const robots = await (await request.get(`${site}/robots.txt`)).text();
    expect(robots).toContain('User-agent: GPTBot\n');
    expect(robots).toContain('Sitemap: https://snowlightmap.com/sitemap.xml\n');
    const llms = await (await request.get(`${site}/llms.txt`)).text();
    expect(llms).toContain('## Credit');
    expect(llms).toContain('/schools/<state>/names/<first two letters of the name>.txt');
    expect((await request.get(`${site}/schools/`)).status()).toBe(200);
    // A school found by its name: its state's list for its first two letters, as plain text.
    const list = await request.get(`${site}/schools/ks/names/sh.txt`);
    expect(list.status()).toBe(200);
    expect(list.headers()['content-type']).toMatch(/^text\/plain/u);
    expect(await list.text()).toContain(
      `Shawnee Mission East High | Prairie Village | 9–12 | Public | https://snowlightmap.com${EAST}\n`,
    );
  });

  test("a school's guessed address: the 404 page says how to find it, and with a script goes to its page", async ({
    browser,
    request,
  }) => {
    // The address an AI tool guessed for a school, a word too many in its name.
    const guess = '/schools/ks/shawnee-mission-east-high-school-201164001574/';
    const served = await request.get(`${site}${guess}`);
    expect(served.status()).toBe(404);
    const html = await served.text();
    for (const text of [
      '<h1>Page not found</h1>',
      'By name: https://snowlightmap.com/schools/&lt;state&gt;/names/&lt;first two letters of the name&gt;.txt',
      'By NCES id: https://snowlightmap.com/schools/ids/&lt;first 7 digits of the id&gt;.txt',
      '<a href="/schools/">https://snowlightmap.com/schools/</a>',
    ]) {
      expect(html).toContain(text);
    }
    // The id file it names: the school's status and chance, and its page, in one plain line.
    const ids = await request.get(`${site}/schools/ids/2011640.txt`);
    expect(ids.status()).toBe(200);
    expect(ids.headers()['content-type']).toMatch(/^text\/plain/u);
    expect(await ids.text()).toMatch(
      new RegExp(
        `\\n201164001574 \\| Shawnee Mission East High \\| Prairie Village, KS \\| Closed ${format.day(today)} · Winter storm · [^|]+ · Updated [^|]+ \\| Chance of no school on [^|]+ · Updated [^|]+ \\| https://snowlightmap\\.com${EAST}\\n`,
        'u',
      ),
    );
    // With no script, the page's words stay where the address was.
    const plain = await browser.newContext({ javaScriptEnabled: false });
    const still = await plain.newPage();
    await still.goto(`${site}${guess}`);
    await expect(still.locator('h1')).toHaveText('Page not found');
    await expect(still.locator('main')).toContainText('By NCES id: ');
    expect(still.url()).toBe(`${site}${guess}`);
    await plain.close();
    // With one, the school's page, found by its id.
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`${site}${guess}`);
    await expect(page).toHaveURL(`${site}${EAST}`);
    await expect(page.locator('h1')).toHaveText('Shawnee Mission East High');
    // An address that names no school stays on the 404 page.
    await page.goto(`${site}/schools/ks/no-such-school/`);
    await expect(page.locator('h1')).toHaveText('Page not found');
    await context.close();
  });

  test("the map link opens the map with the school's panel", async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    await page.goto(`${site}${EAST}`);
    await page
      .getByRole('link', { name: 'Open Shawnee Mission East High on the live map' })
      .click();
    await expect(page).toHaveURL(`${site}/?school=201164001574`);
    await expect(page.locator('aside.detail')).toContainText('Shawnee Mission East High', {
      timeout: 90_000,
    });
    await context.close();
  });

  test("with the map's service worker in control, a school's address still gets the school's page", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto(`${site}/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 120_000,
    });
    await page.goto(`${site}${EAST}`);
    await expect(page.locator('h1')).toHaveText('Shawnee Mission East High');
    await expect(page.locator('canvas')).toHaveCount(0);
    await context.close();
  });

  test('a school page has no sideways scroll on a 360 px screen', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    for (const address of [
      EAST,
      STAR,
      '/schools/ks/',
      '/districts/ks/shawnee-mission-public-schools-2011640/',
      // The 404 page, its addresses written out in full.
      '/no-such-page/',
    ]) {
      await page.goto(`${site}${address}`);
      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(sideways, address).toBeLessThanOrEqual(0);
    }
    await context.close();
  });
});

test('the locked site serves no school page, list, sitemap, llms.txt or 404 page, and robots.txt as it was', async ({
  request,
}) => {
  for (const address of [
    '/schools/',
    EAST,
    '/sitemap.xml',
    '/sitemaps/schools-1.xml',
    '/llms.txt',
    '/schools/ks/names/sh.txt',
    '/schools/ids/2011640.txt',
    '/404.html',
  ]) {
    expect((await request.get(`${WAITLIST_URL}${address}`)).status(), address).toBe(404);
  }
  // public/robots.txt, as the site served it before the pages.
  expect(await (await request.get(`${WAITLIST_URL}/robots.txt`)).text()).toBe(
    readFileSync(path.join(WEB, 'public', 'robots.txt'), 'utf8'),
  );
});

/**
 * The school pages (tools/school-pages.ts): a build of the open site of its own, with the small
 * directory of tests/fixtures/school-pages.ts staged and live files made there (liveFiles) for the
 * time the test runs (their statuses and chances are made up for it, and live only in its temporary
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

import { chromium, devices, expect, test } from '@playwright/test';
import type { BrowserContextOptions, Page } from '@playwright/test';
import { build, preview } from 'vite';
import type { Plugin, PreviewServer } from 'vite';

import { copy } from '../src/copy';
import { answerCopy } from '../src/copy-answer';
import { aboutCopy } from '../src/copy-about';
import { frontLinksCopy } from '../src/copy-front-links';
import { nearCopy, pagesCopy } from '../src/copy-pages';
import { snowDayCopy } from '../src/copy-snow-day';
import { chanceFormat } from '../src/copy-chance';
import { format } from '../src/copy-format';
import { PIN_KEY } from '../src/state/pin';
import {
  detailsIndex,
  kansasMoment,
  liveFiles,
  meta,
  points,
  shard,
} from '../tests/fixtures/school-pages';
import { WAITLIST_URL } from './waitlist-server';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const EAST = '/schools/ks/shawnee-mission-east-high-201164001574/';
/** The live root this build names: never a real host, every read answered by page.route. */
const LIVE = 'https://live.snow.test/v1/';
const DISTRICT = '/districts/ks/shawnee-mission-public-schools-2011640/';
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

/**
 * Every address the page is at from here on, in turn. The map changes an address in place, which
 * on a busy machine can be before a test first looks: what the page was at is read from these.
 */
function addressesOf(page: Page): string[] {
  const been: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) been.push(frame.url());
  });
  return been;
}

/**
 * Notes, frame by frame, when the page of a closed school does not say so: neither its own text nor,
 * once that has gone, its panel above the text at its foot. Read with `silent`.
 */
async function noteSilence(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const noted: string[] = [];
    Object.assign(window, { noted });
    let begun = false;
    const look = (): void => {
      const text = document.querySelector<HTMLElement>('body > main');
      const panel = document.querySelector<HTMLElement>('aside.detail');
      const foot = panel?.querySelector<HTMLElement>('.page-text')?.innerText ?? '';
      const says = text?.innerText ?? panel?.innerText.replace(foot, '') ?? '';
      begun ||= text !== null && document.readyState !== 'loading';
      if (begun && !/\bclosed\b/iu.test(says))
        noted.push(`${String(Math.round(performance.now()))} ms: ${says.slice(0, 80)}`);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}
const silent = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { noted: string[] }).noted);

test.describe('the open site', () => {
  test.describe.configure({ mode: 'default' });
  let root = '';
  let server: PreviewServer | undefined;
  let site = '';
  let outDir = '';
  /** The built site, answered as GitHub Pages answers, at a port of its own; without what `gone` names. */
  const serve = async (
    gone: () => RegExp | null = () => null,
  ): Promise<{ server: PreviewServer; url: string }> => {
    const port = await freePort();
    const one = await preview({
      root: WEB,
      logLevel: 'warn',
      plugins: [
        {
          name: 'e2e:gone',
          configurePreviewServer({ middlewares }) {
            middlewares.use((request, response, next) => {
              if (gone()?.test(request.url ?? '') !== true) {
                next();
                return;
              }
              response.statusCode = 404;
              response.end();
            });
          },
        },
        pagesNotFound(outDir),
      ],
      build: { outDir },
      preview: { host: '127.0.0.1', port, strictPort: true },
    });
    return { server: one, url: `http://127.0.0.1:${String(port)}` };
  };
  let today = '';
  let next = '';
  /** When the live files were made: each block's Updated time. */
  let made = '';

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
    // The live files of this moment (liveFiles): Shawnee Mission East closed on its today, and
    // its chance the next day's, whatever the time of day the build runs.
    const files = liveFiles(Date.now());
    [today, next] = files.days;
    made = files.at;
    const live = path.join(root, 'live');
    mkdirSync(path.join(live, 'live'), { recursive: true });
    mkdirSync(path.join(live, 'predictions'), { recursive: true });
    writeFileSync(path.join(live, 'live', 'closings.json'), JSON.stringify(files.closings));
    writeFileSync(path.join(live, 'predictions', 'latest.json'), JSON.stringify(files.predictions));
    outDir = path.join(root, 'site');
    process.env.SNOWLIGHT_PAGES_LIVE = live;
    // One address per place in Kansas (src/one-address.ts); Missouri's pages send people on.
    process.env.SNOWLIGHT_ONE_ADDRESS = 'ks';
    const before = process.env.VITE_SNOWLIGHT_LIVE_ROOT;
    process.env.VITE_SNOWLIGHT_LIVE_ROOT = LIVE;
    const flights = process.env.VITE_FLIGHTS;
    process.env.VITE_FLIGHTS = 'on';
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
      delete process.env.SNOWLIGHT_ONE_ADDRESS;
      if (before === undefined) delete process.env.VITE_SNOWLIGHT_LIVE_ROOT;
      else process.env.VITE_SNOWLIGHT_LIVE_ROOT = before;
      if (flights === undefined) delete process.env.VITE_FLIGHTS;
      else process.env.VITE_FLIGHTS = flights;
    }
    ({ server, url: site } = await serve());
  });

  test.afterAll(async () => {
    await server?.close();
    if (root !== '') rmSync(root, { recursive: true, force: true });
  });

  test('a school page reads whole with no script: name, district, place, dated status and chance', async ({
    browser,
    request,
  }) => {
    const served = await request.get(`${site}${EAST}`);
    expect(served.status()).toBe(200);
    const html = await served.text();
    const closed = `Closed ${format.day(today)} · Winter storm`;
    // The status's and the chance's Updated time, both the files' own: on Kansas City's clock,
    // CST or CDT as that instant has it, whatever zone and season the test runs in.
    const updated = `Updated ${kansasMoment(made)}`;
    for (const text of [
      '<h1>Shawnee Mission East High</h1>',
      'Public school in Prairie Village, KS · <a href=/districts/ks/',
      closed,
      `Updated <time datetime=${made}>`,
      'Chance of no school on ',
      // The one plain reason the panel shows under the chance (its Wednesday's: Tuesday is closed).
      `<p class=reason>${chanceFormat.plain.headline.calm(30)}</p>`,
      // Which school the chance is for: its name, grades and address.
      '<p class=for>This chance is for Shawnee Mission East High, grades 9–12, at 7500 Mission Rd, Prairie Village, KS 66208.</p>',
    ]) {
      expect(html).toContain(text);
    }
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${site}${EAST}`);
    await expect(page.locator('h1')).toHaveText('Shawnee Mission East High');
    await expect(page.locator('main')).toContainText(closed);
    // Once, under the closing: the day after which a copy of the page is old, the one the map
    // showed at the build (the next from 3:30 PM). The chance under it is for the next.
    const first = page.locator('main p.at').first();
    const isNext = (await first.textContent())?.includes(`After ${format.day(next)},`) === true;
    const shown = format.day(isNext ? next : today);
    await expect(page.locator('main p.at')).toHaveText([
      `${updated}. After ${shown}, this copy is old: open this page again.`,
      updated,
    ]);
    await expect(page.locator('main')).toContainText(
      /Chance of no school on \w{3}, \w{3} \d+: \d+%/u,
    );
    // A school in a district with no school day in the file: when a chance shows, whatever the day.
    await page.goto(`${site}${STAR}`);
    await expect(page.locator('main')).toContainText(
      /[Cc]hances? of no school (?:are back|shows up here)|Snow day chances are back/u,
    );
    await expect(page.locator('main')).not.toContainText(pagesCopy.chanceMissing);
    await expect(page.locator('p.for')).toHaveCount(0);
    await expect(page.locator('main')).toContainText(`No closing, delay or remote day posted for`);
    await context.close();
  });

  test('the lists are rows with a status each, that fold with no script and fit a small phone', async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const day = format.day(today);
    for (const width of [320, 393, 1280]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(`${site}/schools/`);
      // What a screen reader says of a row: its state and what is posted there, under the day; its
      // name alone once that day is over in Kansas, at 3 PM.
      const kansas = page.getByRole('link', { name: /^Kansas/u });
      const over = (await page.locator('h2').first().textContent()) === pagesCopy.schoolsByState;
      if (!over) await expect(page.locator('h2').first()).toHaveText(day);
      await expect(kansas).toHaveAccessibleName(over ? 'Kansas' : /^Kansas ?, 1 closed$/u);
      await expect(page.getByRole('link', { name: 'Missouri', exact: true })).toBeVisible();
      const fits = async (): Promise<void> => {
        const small = await page.evaluate(() => ({
          over: document.documentElement.scrollWidth - innerWidth,
          low: [...document.querySelectorAll('a,summary')]
            .filter((one) => one.checkVisibility())
            .filter((one) => one.getBoundingClientRect().height < 44)
            .map((one) => one.textContent),
        }));
        expect(small, `${page.url()} at ${String(width)}`).toEqual({ over: 0, low: [] });
      };
      await fits();
      await kansas.click();
      await expect(page).toHaveURL(`${site}/schools/ks/`);
      // A day that is over is one row, that unfolds to its list.
      if (over) await page.locator('.day > details > summary', { hasText: day }).click();
      const row = page.locator('.day').getByRole('link');
      await expect(row).toHaveAccessibleName(/, 1 of 4 closed$/u);
      // Blue, as the map paints it, and the row a finger's height; its commas are out of sight.
      await expect(row.locator('b')).toHaveCSS('color', 'rgb(127, 212, 255)');
      expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(52);
      expect((await row.locator('span span').first().boundingBox())?.width).toBeLessThanOrEqual(1);
      await fits();
      // The state's districts, folded away; the keyboard opens them as a tap does.
      const all = page.locator('.all > details', { hasText: pagesCopy.districts });
      const said = all.locator('a');
      await expect(said).toBeHidden();
      const fold = all.locator('summary', { hasText: pagesCopy.districts });
      await fold.focus();
      await page.keyboard.press('Enter');
      // There it says the same, with the day.
      await expect(said).toBeVisible();
      if (!over) await expect(said).toHaveAccessibleName(/\d ?, 1 of 4 closed$/u);
      await fits();
      await fold.click();
      await expect(said).toBeHidden();
    }
    await context.close();
  });

  test('a person who goes back to a list finds open what they had opened', async ({ browser }) => {
    // The back button loads the page anew here: Playwright's browser keeps none it has left.
    const context = await browser.newContext({
      viewport: { width: 393, height: 500 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.goto(`${site}/schools/ks/`);
    const fold = page.locator('details', { hasText: pagesCopy.districts });
    await expect(fold).not.toHaveAttribute('open');
    await fold.locator('summary').click();
    // They read the list they opened, at the top of the window. Chrome goes back to the line of
    // text it had there, and up to 141 at least (CI's) it was up to 14 px off when that was a line
    // in the middle of a paragraph, on a page of any kind; 159 is not. A list's own top it finds.
    // The window is as low as what is left of the page from there, whatever the hour puts below it.
    const rest = await fold.evaluate(
      (one) => document.body.getBoundingClientRect().bottom - one.getBoundingClientRect().top,
    );
    await page.setViewportSize({ width: 393, height: Math.floor(rest) });
    await fold.evaluate((one) => {
      one.scrollIntoView();
    });
    // The page's own size too: a place that differs because the page does says so.
    const place = (): Promise<{ from: number; height: number; main: number }> =>
      page.evaluate(() => ({
        from: scrollY,
        height: document.documentElement.getBoundingClientRect().height,
        main: scrollY + (document.querySelector('main')?.getBoundingClientRect().top ?? 0),
      }));
    const left = await place();
    // Further down than the page goes while the list is folded.
    const folded = await fold.evaluate((one) => {
      const rows = one.lastElementChild?.getBoundingClientRect().height ?? 0;
      return document.documentElement.getBoundingClientRect().height - rows - innerHeight;
    });
    expect(left.from).toBeGreaterThan(folded);
    // Clicked where it is: a pointer would scroll to it first.
    await page.getByRole('link', { name: pagesCopy.schoolsByState }).evaluate((one) => {
      (one as HTMLElement).click();
    });
    await expect(page).toHaveURL(`${site}/schools/`);
    await page.goBack();
    await expect(page).toHaveURL(`${site}/schools/ks/`);
    await expect(fold).toHaveAttribute('open');
    await expect.poll(place).toEqual(left);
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
    const line = (await list.text())
      .split('\n')
      .find((each) => each.startsWith('Shawnee Mission East'));
    const school = `Shawnee Mission East High | Prairie Village | 9–12 | Public | https://snowlightmap.com${EAST}`;
    // What it has posted is on its own line, until that day is over there.
    expect(line).toMatch(/East High.*\/(?: \| Closed [^|]+)?$/u);
    expect(line?.slice(0, school.length)).toBe(school);
  });

  test('the menu leads to /about/, which says what the site is with no script and fits a small phone', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 320, height: 568 },
    });
    const page = await context.newPage();
    await page.goto(`${site}/`);
    await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
    const row = page.locator('aside.menu').getByRole('link', { name: frontLinksCopy.about });
    await expect(row).toHaveAttribute('href', '/about/');
    await row.click();
    await expect(page).toHaveURL(`${site}/about/`);
    await expect(page.locator('h1')).toHaveText(aboutCopy.heading);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await context.close();

    const plain = await browser.newContext({ javaScriptEnabled: false });
    const still = await plain.newPage();
    await still.goto(`${site}/schools/`);
    await still.locator('footer').getByRole('link', { name: copy.nav.about, exact: true }).click();
    await expect(still).toHaveURL(`${site}/about/`);
    await expect(still.locator('main')).toContainText(aboutCopy.what);
    for (const line of [...aboutCopy.closings.lines, ...aboutCopy.chance.lines]) {
      await expect(still.locator('main')).toContainText(line);
    }
    await still.locator('main').getByRole('link', { name: pagesCopy.schoolsByState }).click();
    await expect(still).toHaveURL(`${site}/schools/`);
    await plain.close();
  });

  test('/snow-day-chance/ gives the chances with no script, and its box opens the map without sending what was typed', async ({
    browser,
  }) => {
    const plain = await browser.newContext({ javaScriptEnabled: false });
    const still = await plain.newPage();
    // The front page's words fit the smallest phone, its long example address too.
    await still.setViewportSize({ width: 320, height: 700 });
    await still.goto(`${site}/`);
    await expect(still.locator('#words a[href*="/ask?q="]')).toBeVisible();
    expect(await still.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await still.locator('#words').getByRole('link', { name: snowDayCopy.link }).click();
    await expect(still).toHaveURL(`${site}/snow-day-chance/`);
    await expect(still.locator('h1')).toHaveText(snowDayCopy.heading);
    await expect(still.locator('p.answer')).toContainText(/snow day chance/iu);
    for (const { lines } of [snowDayCopy.how, snowDayCopy.when, snowDayCopy.cannot]) {
      for (const line of lines) await expect(still.locator('main')).toContainText(line);
    }
    for (const width of [320, 393, 1280]) {
      await still.setViewportSize({ width, height: 700 });
      const small = await still.evaluate(() => ({
        over: document.documentElement.scrollWidth - innerWidth,
        low: [...document.querySelectorAll('a,summary,input,form button')]
          .filter((one) => one.checkVisibility() && one.getBoundingClientRect().height < 44)
          .map((one) => one.outerHTML),
      }));
      expect(small, String(width)).toEqual({ over: 0, low: [] });
    }
    // How the chance is made unfolds with no script, and is out of sight until then.
    const how = still.getByText('Snowlight gives each school a chance');
    await expect(how).toBeHidden();
    await still.getByText(snowDayCopy.how.heading).click();
    await expect(how).toBeVisible();
    // The lists lead to it too, and a form sent with no script takes nothing typed with it.
    for (const list of ['/schools/', '/schools/ks/', '/about/']) {
      await still.goto(`${site}${list}`);
      await still.locator('main').getByRole('link', { name: snowDayCopy.link }).click();
      await expect(still).toHaveURL(`${site}/snow-day-chance/`);
    }
    await still.locator('.find input').fill('00000');
    await still.locator('.find button').click();
    await expect(still).toHaveURL(/\/\??$/u);
    await plain.close();

    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const asked: string[] = [];
    page.on('request', (request) => asked.push(request.url()));
    await page.goto(`${site}/snow-day-chance/`);
    await page.getByRole('searchbox', { name: copy.search.placeholder }).fill('Pine & 100% St');
    await page.keyboard.press('Enter');
    await expect(page.locator('input.search-input')).toHaveValue('Pine & 100% St');
    await expect(page).toHaveURL(`${site}/`);
    expect(asked.filter((url) => /Pine|find/u.test(url))).toEqual([]);
    await context.close();
  });

  test('an address with no id: the 404 page goes to the one of that name, or offers the likely ones', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await page.goto(`${site}/schools/kansas/`);
    await expect(page).toHaveURL(`${site}/schools/ks/`);
    // Near a name, not one: what is most like it, under the heading and over the page's own words.
    await page.goto(`${site}/schools/KS/shawnee-mission-east/`);
    const offer = page.getByRole('status');
    await expect(offer.getByRole('heading')).toHaveText(/^Did you mean /u);
    await expect(page.locator('h1')).toHaveText('Page not found');
    const first = offer.getByRole('link').first();
    await expect(first).toHaveAttribute('href', EAST);
    await expect(first).toContainText('Shawnee Mission East High');
    expect(await offer.getByRole('link').count()).toBeLessThanOrEqual(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    // The whole name, with no id: straight there, which opens the map at the school.
    const been = addressesOf(page);
    await page.goto(`${site}/schools/ks/shawnee-mission-east-high/`);
    await expect.poll(() => been.some((address) => address.endsWith(EAST))).toBe(true);
    await context.close();
  });

  test("a school's guessed address: the 404 page says how to find it, and with a script opens the school in the map", async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000);
    // The address an AI tool guessed for a school, a word too many in its name.
    const guess = '/schools/ks/shawnee-mission-east-high-school-201164001574/';
    const served = await request.get(`${site}${guess}`);
    expect(served.status()).toBe(404);
    const html = await served.text();
    for (const text of [
      '<h1>Page not found</h1>',
      'By name: https://snowlightmap.com/schools/&lt;state&gt;/names/&lt;first two letters of the name&gt;.txt',
      'By NCES id: https://snowlightmap.com/schools/ids/&lt;first 7 digits of the id&gt;.txt',
      '<p class="map"><a href="/">Live map</a></p><p class="map"><a href="/schools/">Schools by state</a></p>',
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
    // A person meets the live map first, then the states, above the lines for tools.
    await expect(still.locator('main a')).toHaveText(['Live map', 'Schools by state']);
    await still.getByRole('link', { name: 'Schools by state' }).click();
    await expect(still.locator('h1')).toHaveText(pagesCopy.nearYou);
    await expect(still).toHaveURL(`${site}/schools/`);
    await still.goBack();
    expect(still.url()).toBe(`${site}${guess}`);
    await plain.close();
    // With one, the school found by its id, open in the Snowlight map.
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const been = addressesOf(page);
    await page.goto(`${site}${guess}`);
    await expect.poll(() => been, { timeout: 60_000 }).toContain(`${site}${EAST}`);
    await expect(page.locator('aside.detail')).toContainText('Shawnee Mission East High');
    // An address that names no school stays on the 404 page.
    await page.goto(`${site}/schools/ks/no-such-school/`);
    await expect(page.locator('h1')).toHaveText('Page not found');
    await context.close();
  });

  test("a school's address opens the Snowlight map with the school's panel, and a district's the district's panel", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    const been = addressesOf(page);
    await page.goto(`${site}${DISTRICT}`);
    // The district's own panel, named in the tab's title by the very words of its page.
    await expect(page.locator('aside.detail h2.name')).toHaveText(
      'Shawnee Mission Public Schools',
      {
        timeout: 90_000,
      },
    );
    await expect(page).toHaveTitle(
      /^Shawnee Mission Public Schools, Prairie Village, KS: closings today and tomorrow, snow day chance \| Snowlight$/u,
    );
    expect(page.url()).toBe(`${site}${DISTRICT}`);
    // And the map says whose page it is on: the district's own, once.
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveAttribute(
      'href',
      'https://snowlightmap.com/districts/ks/shawnee-mission-public-schools-2011640/',
    );
    // The lists stay, from wherever a person comes: each has a button to the map of their area.
    for (const address of ['/schools/ks/', '/schools/']) {
      await page.goto(`${site}${address}`);
      await expect(page.getByRole('link', { name: copy.map.locate })).toHaveAttribute(
        'href',
        '/?near',
      );
      expect(page.url()).toBe(`${site}${address}`);
    }
    await page.getByRole('link', { name: copy.map.locate }).click();
    // Nothing answers the question here: the map says to type a town instead.
    await expect(page.locator('.search-input')).toHaveAttribute('placeholder', nearCopy.typeTown, {
      timeout: 90_000,
    });
    await expect(canonical).toHaveAttribute('href', 'https://snowlightmap.com/');
    // The map's menu leads to them, state by state, down to a school, which opens in the map.
    await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
    await page.locator('aside.menu').getByRole('link', { name: frontLinksCopy.schools }).click();
    await expect(page.locator('h1')).toHaveText(pagesCopy.nearYou);
    await expect(page).toHaveURL(`${site}/schools/`);
    await page.getByRole('link', { name: /^Kansas\b/u }).click();
    await expect(page.locator('h1')).toHaveText('School closings and delays in Kansas');
    await expect(page).toHaveURL(`${site}/schools/ks/`);
    been.length = 0;
    await page.locator('summary', { hasText: pagesCopy.districts }).click();
    await page
      .locator('section.all')
      .getByRole('link', { name: /^Shawnee Mission Public Schools\b/u })
      .click();
    await expect(page.locator('aside.detail h2.name')).toHaveText(
      'Shawnee Mission Public Schools',
      {
        timeout: 90_000,
      },
    );
    await page.goto(`${site}${EAST}`);
    // The map names the open school in the tab's title, as the school's own page does.
    await expect(page).toHaveTitle(
      /^Shawnee Mission East High, Prairie Village, KS: closings and snow day chance \| Snowlight$/u,
      { timeout: 90_000 },
    );
    await expect(page.locator('aside.detail')).toContainText('Shawnee Mission East High', {
      timeout: 90_000,
    });
    await expect(canonical).toHaveAttribute('href', `https://snowlightmap.com${EAST}`);
    // Each at its own page's address from first to last, never by way of another. (The list keeps
    // which of its folds are open with its own address, src/pages/render.ts.)
    const list = `${site}/schools/ks/`;
    expect(new Set([...been, list])).toEqual(
      new Set([list, `${site}${DISTRICT}`, `${site}${EAST}`]),
    );
    // The privacy policy, at a link by id: it becomes a part of that school's page, as at its own address.
    await page.goto(`${site}/?school=201164001574&privacy`);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveURL(`${site}${EAST}?privacy`, { timeout: 60_000 });
    await expect(canonical).toHaveAttribute('href', `https://snowlightmap.com${EAST}`);
    await context.close();
  });

  test('outside the listed states a page is as it was: a person is sent on by id, a crawler stays', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    const been = addressesOf(page);
    await page.goto(`${site}${STAR}`);
    await expect.poll(() => been, { timeout: 60_000 }).toContain(`${site}/?school=291640000557`);
    await expect(page.locator('aside.detail h2.name')).toHaveText('Border Star Montessori', {
      timeout: 60_000,
    });
    // By its page's name for a search engine, by its id in the address bar.
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://snowlightmap.com${STAR}`,
    );
    expect(new URL(page.url()).searchParams.get('school')).toBe('291640000557');
    await context.close();

    const crawler = await browser.newContext({
      serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    });
    const read = await crawler.newPage();
    await read.goto(`${site}${STAR}`);
    await expect(read.locator('h1')).toHaveText('Border Star Montessori');
    await expect(
      read.getByRole('link', { name: 'Open Border Star Montessori on the live map' }),
    ).toHaveAttribute('href', '/?school=291640000557');
    expect(read.url()).toBe(`${site}${STAR}`);
    await crawler.close();
  });

  test('in a listed state, one page for every visitor: the same bytes, the same words, whoever asks and whatever their browser can do', async ({
    request,
  }) => {
    test.setTimeout(300_000);
    const GOOGLEBOT =
      'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    // Playwright's browser says it is one a program drives (navigator.webdriver); a person's says no.
    const person = ['--disable-blink-features=AutomationControlled'];
    const visitors: readonly {
      name: string;
      args: string[];
      as?: BrowserContextOptions;
      map: boolean;
      driven?: true;
    }[] = [
      { name: 'a person at a computer', args: person, map: true },
      { name: 'a person on a phone', args: person, as: devices['Pixel 7'], map: true },
      {
        name: 'Googlebot smartphone',
        args: person,
        as: { ...devices['Pixel 7'], userAgent: GOOGLEBOT },
        map: true,
      },
      { name: 'a browser a program drives', args: [], map: true, driven: true },
      { name: 'no WebGL', args: [...person, '--disable-3d-apis'], map: false },
      { name: 'no scripts', args: person, as: { javaScriptEnabled: false }, map: false },
    ];
    const plain = await (await request.get(`${site}${EAST}`)).text();
    let said: string | undefined;
    /** What the page says for good and its panel does not, in the page's order. */
    const lasting = ['Kansas', 'Shawnee Mission Public Schools', 'Schools by state', 'Privacy'];
    /** And what the panel says itself: not a second time at its foot. */
    const inPanel = ['Shawnee Mission East High', 'Public school', '7500 Mission Rd'];
    for (const { name, args, as, map, driven } of visitors) {
      const own = await chromium.launch({ args });
      const context = await own.newContext({ serviceWorkers: 'block', ...as });
      const page = await context.newPage();
      const asked: string[] = [];
      page.on('request', (one) => asked.push(one.url()));
      const answer = await page.goto(`${site}${EAST}`);
      expect(await answer?.text(), name).toBe(plain);
      if (as?.javaScriptEnabled !== false)
        expect(await page.evaluate(() => navigator.webdriver), name).toBe(driven === true);
      const panel = page.locator('aside.detail');
      if (map) {
        await expect(panel.locator('h2.name'), name).toHaveText('Shawnee Mission East High', {
          timeout: 60_000,
        });
        await expect(page.locator('#app[data-app]'), name).toHaveCount(0, { timeout: 60_000 });
        await expect(page.locator('body > main'), name).toHaveCount(0);
      } else {
        // The page as it was served, in good order, and nothing of the map's half built.
        await page.waitForTimeout(1500);
        await expect(page.locator('#app'), name).toHaveCount(0);
        await expect(page.locator('body > main h1'), name).toBeVisible();
        await expect(page.locator('h1'), name).toHaveCSS('font-weight', '700');
      }
      if (map) {
        // What the page said is in the panel, for anybody to read: nothing folded, nothing hidden.
        // What is not the panel's own is at its foot, in the page's own order.
        const text = panel.locator('.page-text');
        await expect(text.locator('details'), name).toHaveCount(0);
        const words = (await text.innerText()).replace(/\s+/gu, ' ');
        expect(await text.evaluate((one) => one.checkVisibility()), name).toBe(true);
        let from = 0;
        for (const fact of lasting) {
          const at = words.indexOf(fact, from);
          expect(at, `${name}: ${fact} in ${words}`).toBeGreaterThanOrEqual(from);
          from = at;
        }
        expect(words, name).not.toContain(`Closed ${format.day(today)}`);
        const all = (await panel.innerText()).replace(/\s+/gu, ' ');
        for (const fact of inPanel) {
          expect(all, `${name}: ${fact}`).toContain(fact);
          expect(await text.locator('h1, h2, p, dl').allInnerTexts(), name).not.toContainEqual(
            expect.stringContaining(fact),
          );
        }
        // The reader is on the live map: no way to it, which on an iPhone may leave the site.
        await expect(text.locator('a[href="/"]'), name).toHaveCount(0);
      } else {
        const words = await page.locator('body > main').evaluate((element) => element.textContent);
        said ??= words;
        // With no WebGL the page's status is worked out again from the live files, unreachable here.
        expect(words, name).toBe(said);
        for (const fact of [
          'Shawnee Mission East High',
          `Closed ${format.day(today)}`,
          'Chance of',
        ])
          expect(words, name).toContain(fact);
      }
      // The map and the page name one address between them.
      await expect(page.locator('link[rel="canonical"]'), name).toHaveCount(1);
      if (name === 'no WebGL') {
        // None of the map is asked for where it cannot draw.
        expect(
          asked
            .map((url) => new URL(url).pathname)
            .filter((at) => /^\/(?:assets\/(?!p\/)|data\/|geo\/)/u.test(at)),
        ).toEqual([]);
      }
      expect(page.url(), name).toBe(`${site}${EAST}`);
      expect(asked.filter((url) => /[?&](?:school|district)=/u.test(url), name)).toEqual([]);
      await own.close();
    }
  });

  test('the page’s words show first and stay up until the map can take their place, and for good where it cannot come', async ({
    browser,
  }) => {
    const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
    const page = await context.newPage();
    // The map's own code is held back.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await context.route(/\/assets\/index-[^/]+\.js$/u, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`${site}${EAST}`, { waitUntil: 'commit' });
    const heading = page.locator('body > main h1');
    await expect(heading).toBeVisible();
    await expect(page.locator('#app')).toHaveAttribute('data-app');
    // The page looks as it is served, the map's page unseen behind it and out of the way.
    const look = (): Promise<unknown> =>
      page.evaluate(() => ({
        height: document.documentElement.scrollHeight,
        body: getComputedStyle(document.body).font,
        h1: document.querySelector('h1')?.getBoundingClientRect().toJSON() as unknown,
        last: document.querySelector('footer')?.getBoundingClientRect().toJSON() as unknown,
      }));
    const beside = await look();
    const still = await browser.newContext({ ...devices['Pixel 7'], javaScriptEnabled: false });
    const alone = await still.newPage();
    await alone.goto(`${site}${EAST}`);
    const [h1, last, font] = await Promise.all([
      alone.locator('h1').boundingBox(),
      alone.locator('body > footer').boundingBox(),
      alone.locator('body').evaluate((body) => getComputedStyle(body).font),
    ]);
    expect(beside).toMatchObject({ body: font, h1: { y: h1?.y }, last: { y: last?.y } });
    await still.close();
    release();
    await expect(heading).toHaveCount(0, { timeout: 60_000 });
    await expect(page.locator('aside.detail h2.name')).toHaveText('Shawnee Mission East High');
    await context.close();

    // The map's code never comes: the page stays, whole, and is not loaded again.
    const lost = await browser.newContext({ serviceWorkers: 'block' });
    const broken = await lost.newPage();
    const been = addressesOf(broken);
    await lost.route(/\/assets\/index-[^/]+\.js$/u, (route) => route.abort());
    await broken.goto(`${site}${EAST}`);
    await expect(broken.locator('#app')).toHaveCount(0);
    await broken.waitForTimeout(1500);
    await expect(broken.locator('body > main h1')).toHaveText('Shawnee Mission East High');
    await expect(broken.locator('body > footer')).toBeVisible();
    expect(been).toEqual([`${site}${EAST}`]);
    await lost.close();

    // The address store's code never comes: the map starts without it and knows of nothing open. The
    // page never says it is the front page meanwhile, by its address or in the front page's words.
    const blind = await browser.newContext({ serviceWorkers: 'block' });
    const unread = await blind.newPage();
    let asked = 0;
    await blind.route(/\/assets\/url-store-[^/]+\.js/u, (route) => {
      asked++;
      return route.abort();
    });
    await unread.goto(`${site}${EAST}`);
    await expect(unread.locator('#app main:not([data-static-shell])')).toHaveCount(1);
    // The app's services have started by the time it is asked for again.
    await expect.poll(() => asked).toBeGreaterThan(1);
    await unread.waitForTimeout(1000);
    await expect(unread.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://snowlightmap.com${EAST}`,
    );
    await expect(unread.locator('#words')).toHaveCount(0);
    await expect(unread.locator('body > main h1')).toHaveText('Shawnee Mission East High');
    await blind.close();
  });

  test('with the live files out of reach a page’s own dated lines stand in its panel, and give way to the first that answers', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
    const page = await context.newPage();
    const files = liveFiles(Date.now());
    let lost = true;
    await page.route(`${LIVE}**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      const json = pathname.endsWith('live/closings.json')
        ? files.closings
        : pathname.endsWith('predictions/latest.json')
          ? files.predictions
          : null;
      if (lost || json === null) return route.abort();
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json });
    });
    for (const [address, name] of [
      [EAST, 'Shawnee Mission East High'],
      [DISTRICT, 'Shawnee Mission Public Schools'],
    ] as const) {
      lost = true;
      await page.goto(`${site}${address}`);
      const panel = page.locator('aside.detail');
      await expect(panel.locator('h2.name')).toHaveText(name, { timeout: 60_000 });
      const own = panel.getByTestId('page-day');
      await expect(own).toContainText(`Closed ${format.day(today)}`, { timeout: 60_000 });
      await expect(own.locator('time')).toHaveCount(2);
      // In the answer's place, right under the name, before what the page says for good.
      const [day, text] = await Promise.all([
        own.boundingBox(),
        panel.locator('.page-text').boundingBox(),
      ]);
      expect(day?.y).toBeLessThan(text?.y ?? 0);
      lost = false;
      // Read again a few times soon after the first that got no answer (app/school.ts readAgain).
      await expect(own).toHaveCount(0, { timeout: 40_000 });
      await expect(panel.getByText(/^Closed/u).first()).toBeVisible();
    }
    await context.close();
  });

  test('a page that says a school is closed never stops saying so: not while the live files are late, nor where they never answer', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const files = liveFiles(Date.now());
    for (const late of [6000, null]) {
      const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
      const page = await context.newPage();
      await page.route(`${LIVE}**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        const closings = pathname.endsWith('live/closings.json');
        if (closings && late === null) return;
        if (closings) await new Promise((resolve) => setTimeout(resolve, late ?? 0));
        await (
          closings
            ? route.fulfill({
                headers: { 'access-control-allow-origin': '*' },
                json: files.closings,
              })
            : route.abort()
        ).catch(() => undefined);
      });
      await noteSilence(page);
      await page.goto(`${site}${EAST}`);
      const panel = page.locator('aside.detail');
      await expect(page.locator('body > main')).toHaveCount(0, { timeout: 60_000 });
      // By the live files once they are in; else by the page's own lines, once they are given up.
      await expect(panel.getByTestId('page-day')).toHaveCount(late === null ? 1 : 0);
      await expect(panel.getByText(/^Closed/u).first()).toBeVisible();
      await page.waitForTimeout(1000);
      expect(await silent(page), String(late)).toEqual([]);
      await context.close();
    }
  });

  test('without WebGL a page is read again from its own address, a district’s with its lists', async () => {
    const own = await chromium.launch({ args: ['--disable-3d-apis'] });
    const context = await own.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(`${site}${DISTRICT}`);
    const main = page.locator('body > main');
    const link = await main.locator('ul a').first().getAttribute('href');
    // The site is built anew: the page as it is a while later, with other words in it.
    await page.route(`${site}${DISTRICT}`, async (route) => {
      const html = await (await route.fetch()).text();
      await route.fulfill({
        contentType: 'text/html',
        headers: { 'last-modified': new Date(Date.now() + 240_000).toUTCString() },
        body: html.replaceAll('Closed ', 'Dismissing early '),
      });
    });
    await expect(main).toContainText('Closed ');
    await page.mouse.wheel(0, 200);
    await expect
      .poll(() => page.locator('script[src^="/pages/"]').count(), { timeout: 30_000 })
      .toBe(1);
    await page.clock.runFor(610_000);
    await expect(main).toContainText('Dismissing early ');
    await expect(main).not.toContainText('Closed ');
    await expect(main.locator('ul a').first()).toHaveAttribute('href', link ?? '');
    await expect(page.locator('#app')).toHaveCount(0);
    await own.close();
  });

  test('from a school’s page a person goes on as from the map: search, back, forward, reload, share, close, Flights', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: 'block',
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    const panel = page.locator('aside.detail');
    const canonical = page.locator('link[rel="canonical"]');
    const open = async (address: string, name: string): Promise<void> => {
      await expect(panel.locator('h2.name')).toHaveText(name, { timeout: 60_000 });
      // In Missouri, outside the listed states, the address bar has the school by its id.
      if (address === STAR) {
        await expect.poll(() => new URL(page.url()).pathname).toBe('/');
        expect(new URL(page.url()).searchParams.get('school')).toBe('291640000557');
      } else await expect(page).toHaveURL(`${site}${address}`);
      await expect(canonical).toHaveAttribute('href', `https://snowlightmap.com${address}`);
      await expect(page).toHaveTitle(new RegExp(`^${name}, `, 'u'));
    };
    const EAST_NAME = 'Shawnee Mission East High';
    await page.goto(`${site}${EAST}`);
    await open(EAST, EAST_NAME);
    await expect(panel.locator('.page-text')).toHaveCount(1);
    await expect(panel.locator('.page-text')).toBeVisible();

    // Another school, opened on the map: this small site has no list to search (e2e/app.spec.ts
    // picks one from the search), so its address by id stands in for the pick.
    await page.evaluate(() => {
      history.pushState(null, '', '/?school=291640000557');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await open(STAR, 'Border Star Montessori');
    await expect(panel.locator('div.page-text')).toHaveCount(0);
    await page.goBack();
    await open(EAST, EAST_NAME);
    await expect(panel.locator('div.page-text')).toHaveCount(1);
    await page.goForward();
    await open(STAR, 'Border Star Montessori');
    // The district it is in, from its panel.
    await page.reload();
    await open(STAR, 'Border Star Montessori');

    // The link a person shares is the page's plain address, in a listed state.
    const shared = async (address: string): Promise<void> => {
      await panel.getByRole('button', { name: copy.actions.share, exact: true }).first().click();
      const link = panel.locator('.option[data-link]');
      if (await link.isVisible()) await link.click();
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(`${site}${address}`);
    };
    await shared('/?school=291640000557');
    await page.goBack();
    await open(EAST, EAST_NAME);
    await shared(EAST);

    // Closed, it is the front page, by its own names too.
    await page.keyboard.press('Escape');
    if (await panel.isVisible())
      await panel.getByRole('button', { name: copy.detail.close }).first().click();
    await expect(panel).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).pathname).toBe('/');
    await expect(canonical).toHaveAttribute('href', 'https://snowlightmap.com/');
    await expect(page).toHaveTitle(copy.meta.title);

    // Flights has its own address, and Schools comes back.
    await page.goto(`${site}${EAST}`);
    await open(EAST, EAST_NAME);
    await page.locator('.mode-switch [data-mode="flights"], .mode-switch .mode').last().click();
    await expect(page).toHaveURL(/\/\?(?:.*&)?mode=flights/u);
    expect(new URL(page.url()).pathname).toBe('/');
    await page.goBack();
    await open(EAST, EAST_NAME);
    expect(problems).toEqual([]);
    await context.close();
  });

  test('the front page answers in words: as served, after its scripts, in the menu and by the keyboard', async ({
    browser,
    request,
  }) => {
    test.setTimeout(180_000);
    const html = await (await request.get(`${site}/`)).text();
    // As a reader with no script gets it: the day's words with their time. It is what every link to
    // a school by id is served too, so it names no address until its script has read its own.
    expect(html).not.toMatch(/<link[^>]*canonical/u);
    const words = /<p data-at=([^>]+)>(.+?)<\/p>/u.exec(html);
    expect(Date.parse(words?.[1] ?? '')).toBeGreaterThan(Date.parse(made) - 60_000);
    const served = (words?.[2] ?? '').replace(/<[^>]+>/gu, '').replace(/\u00a0/gu, ' ');
    // The one district's school is closed, or its day is over: said either way, never the school open.
    expect(served).toMatch(/^\w{3}, \w{3} \d+, \d{4}, \d+:\d\d [AP]M E[SD]T\. /u);
    expect(served).toMatch(/snow day chance/iu);
    expect(served).not.toMatch(/\b(?:is|are) open\b/u);

    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: 'block',
      userAgent:
        'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    });
    const page = await context.newPage();
    await page.route(`${LIVE}**`, async (route) => {
      if (!route.request().url().includes('live/closings.json')) return route.abort();
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: {
          ...(liveFiles(Date.now()).closings as Record<string, unknown>),
          generated_at: new Date().toISOString().replace(/\.\d+/u, ''),
        },
      });
    });
    await page.goto(`${site}/`);
    const answer = page.locator('#words [data-at]');
    // The map has rewritten them from the live file, newer than the build's.
    await expect
      .poll(async () => Date.parse((await answer.getAttribute('data-at')) ?? ''), {
        timeout: 90_000,
      })
      .toBeGreaterThan(Date.parse(words?.[1] ?? ''));
    await expect(answer).toContainText(/snow day chance/iu);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      `${copy.appName}: ${answerCopy.headline}`,
    );
    await expect(page.getByRole('heading', { name: answerCopy.heading })).toHaveCount(1);
    // It is out of sight on the map, and nothing scrolls for it.
    expect((await page.locator('#words').boundingBox())?.width).toBeLessThanOrEqual(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - innerHeight),
    ).toBeLessThanOrEqual(0);
    // The keyboard on one of its links brings it into sight.
    await page.locator('#words a').last().focus();
    await expect(page.locator('#words')).toBeInViewport({ ratio: 1 });
    expect((await page.locator('#words').boundingBox())?.width).toBe(1280);
    // The menu shows the very same words at its foot, and gives them back.
    await page.getByRole('button', { name: copy.menu.label, exact: true }).click();
    const menu = page.locator('aside.menu');
    await expect(menu.getByRole('heading', { name: answerCopy.heading })).toBeVisible();
    await expect(menu.locator('[data-at]')).toHaveText((await answer.textContent()) ?? '');
    await page.keyboard.press('Escape');
    await expect(page.locator('body > #words')).toHaveClass('sr-only');
    // A school's link is served the same page: it never says it is the front page.
    await page.goto(`${site}/?school=201164001574`, { waitUntil: 'commit' });
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveAttribute('href', `https://snowlightmap.com${EAST}`, {
      timeout: 90_000,
    });
    await context.close();
  });

  test('a returning visitor who is offline never finds an old answer', async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width: 393, height: 851 } });
    const page = await context.newPage();
    await page.goto(`${site}/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 120_000,
    });
    const answer = page.locator('#words [data-at]');
    await context.setOffline(true);
    // At once, while its words are true, the page the worker keeps has them.
    await page.reload();
    await expect(answer).not.toHaveText('');
    // The next day they are gone before anything else runs, and nothing brings them back.
    await page.clock.setFixedTime(Date.now() + 86_400_000);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(answer).toHaveText('');
    await expect(page.locator('.maplibregl-map')).toBeVisible({ timeout: 90_000 });
    await expect(answer).toHaveText('');
    await expect(page.locator('#words')).toContainText(frontLinksCopy.find);
    await context.close();
  });

  test('a link by id opens as ever and becomes the page’s plain address; a pinned school and a ZIP code open as they did', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    // Every main address the document names from its first moment on, but the front page's own, which
    // index.html is served with and takes out again at once where the address has a query.
    await page.addInitScript(() => {
      const named: string[] = [];
      Object.assign(window, { named });
      new MutationObserver(() => {
        const href = document.querySelector<HTMLLinkElement>(
          'link[rel=canonical]:not([data-front])',
        )?.href;
        if (href !== undefined && named.at(-1) !== href) named.push(href);
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    for (const [link, address] of [
      ['/?school=201164001574', EAST],
      ['/?school=201164001574&at=38.99,-94.63,13', EAST],
      ['/?district=2011640', DISTRICT],
    ] as const) {
      await page.goto(`${site}${link}`);
      await expect(page).toHaveURL(`${site}${address}`, { timeout: 60_000 });
      expect(await page.evaluate(() => (window as unknown as { named: string[] }).named)).toEqual([
        `https://snowlightmap.com${address}`,
      ]);
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    }
    // A made-up id is no school's and no district's: once that is known, what shows is the front page.
    for (const none of ['/?school=209999909999', '/?at=38.99,-94.63,9&district=2099990']) {
      await page.goto(`${site}${none}`);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        'https://snowlightmap.com/',
        { timeout: 60_000 },
      );
      await expect(page.locator('aside.detail')).toHaveCount(0);
    }
    // How Snowlight guesses, at a link by id: it becomes a part of that place's page.
    await page.goto(`${site}/?district=2011640&how`);
    await expect(page).toHaveURL(`${site}${DISTRICT}?how`, { timeout: 60_000 });
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://snowlightmap.com${DISTRICT}`,
    );
    // A view of the map and a ZIP code's are the front page's, from the first moment on.
    for (const view of ['/?at=38.991234,-94.631234,13', '/?zip=66208']) {
      await page.goto(`${site}${view}`, { waitUntil: 'commit' });
      const main = page.locator('link[rel="canonical"]');
      await expect(main).toHaveAttribute('href', 'https://snowlightmap.com/');
      await expect(page.locator('.map.is-live')).toBeVisible({ timeout: 60_000 });
      await expect(main).toHaveAttribute('href', 'https://snowlightmap.com/');
      expect(new URL(page.url()).search).toMatch(/^\?(?:at|zip)=/u);
    }
    await expect.poll(() => new URL(page.url()).searchParams.get('zip')).toBe('66208');
    // A page of the site's own opened over a school's is a part of it, and the school's page still.
    await page.goto(`${site}${EAST}?privacy`);
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://snowlightmap.com${EAST}`,
    );
    await page.evaluate(
      ([key, school]) => {
        localStorage.setItem(key, JSON.stringify({ v: 1, school }));
      },
      [PIN_KEY, '201164001574'] as const,
    );
    await page.goto(`${site}/`);
    await expect(page.locator('aside.detail h2.name')).toHaveText('Shawnee Mission East High', {
      timeout: 60_000,
    });
    await expect(page).toHaveURL(`${site}${EAST}`);
    // Another school's page is that school's, whatever is pinned: in Missouri, by its id.
    await page.goto(`${site}${STAR}`);
    await expect(page.locator('aside.detail h2.name')).toHaveText('Border Star Montessori', {
      timeout: 60_000,
    });
    expect(new URL(page.url()).searchParams.get('school')).toBe('291640000557');
    await context.close();
  });

  test("with the map's service worker in control, a school's page comes from the site, and with no network the map opens at its address", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    // A server of its own, to be gone.
    const own = await serve();
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    // Every canonical address a page has had, however short.
    await context.addInitScript(() => {
      const named: string[] = [];
      Object.assign(window, { named });
      new MutationObserver(() => {
        for (const { href } of document.querySelectorAll<HTMLLinkElement>('link[rel=canonical]'))
          if (named.at(-1) !== href) named.push(href);
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    const page = await context.newPage();
    const been = addressesOf(page);
    const panel = page.locator('aside.detail h2.name');
    await page.goto(`${own.url}/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 120_000,
    });
    been.length = 0;
    await page.goto(`${own.url}${EAST}`);
    await expect(panel).toHaveText('Shawnee Mission East High', { timeout: 90_000 });
    // The site's own page, with its text.
    await expect(page.locator('div.page-text')).toHaveCount(1);
    expect(new Set(been)).toEqual(new Set([`${own.url}${EAST}`]));
    await expect(page.locator('.map.is-live')).toBeVisible({ timeout: 60_000 });
    await own.server.close();
    await context.setOffline(true);
    await page.reload();
    await expect(panel).toHaveText('Shawnee Mission East High', { timeout: 90_000 });
    await expect(page).toHaveURL(`${own.url}${EAST}`);
    await expect(page.locator('div.page-text')).toHaveCount(0);
    // The worker's copy of the front page never names itself there.
    expect(await page.evaluate(() => (window as unknown as { named: string[] }).named)).toEqual([
      `https://snowlightmap.com${EAST}`,
    ]);
    await context.close();
  });

  test('someone who has been here before reads the day all the while, and keeps the page where a file of a newer build is lost', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    let gone: RegExp | null = null;
    const own = await serve(() => gone);
    const context = await browser.newContext({ ...devices['Pixel 7'] });
    const page = await context.newPage();
    const panel = page.locator('aside.detail');
    await page.goto(`${own.url}/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, {
      timeout: 120_000,
    });
    await noteSilence(page);
    await page.goto(`${own.url}${EAST}`);
    await expect(page.locator('body > main')).toHaveCount(0, { timeout: 60_000 });
    await expect(panel.locator('h2.name')).toHaveText('Shawnee Mission East High');
    expect(await silent(page)).toEqual([]);
    for (const name of ['index', 'DetailPanel', 'boot']) {
      // The worker is that of the build before, so it has none of this build's own: the file comes
      // from the site, or not at all.
      gone = new RegExp(`/assets/${name}-[\\w-]+\\.js`, 'u');
      const left = await page.evaluate(async (file) => {
        let count = 0;
        for (const key of await caches.keys()) {
          const cache = await caches.open(key);
          for (const { url } of await cache.keys())
            if (new RegExp(file, 'u').test(url)) {
              await cache.delete(url, { ignoreVary: true, ignoreSearch: true });
              count++;
            }
        }
        return count;
      }, gone.source);
      expect(left, name).toBeGreaterThan(0);
      await page.goto('about:blank');
      await page.goto(`${own.url}${EAST}`);
      await expect(page.locator('#app'), name).toHaveCount(0, { timeout: 60_000 });
      await page.waitForTimeout(1000);
      await expect(page.locator('body > main h1'), name).toHaveText('Shawnee Mission East High');
      expect(await silent(page), name).toEqual([]);
    }
    await own.server.close();
    await context.close();
  });

  test('a school page, as a reader with no script gets it, has no sideways scroll on a 360 px screen', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
      serviceWorkers: 'block',
      javaScriptEnabled: false,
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
    '/about/',
    '/snow-day-chance/',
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

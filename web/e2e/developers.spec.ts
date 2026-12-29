/**
 * /developers/, the page for people whose own program asks the Snowlight API (developers.html, built
 * on its own by vite.developers.config.ts). Built once here as it is once the API is switched on and
 * answered from those files, with a stand-in for the accounts API, so every request the page makes
 * is seen and none leaves the machine.
 */
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { build } from 'vite';

import { developersCopy } from '../src/copy-developers';
import { developersKeysCopy as words } from '../src/copy-developers-keys';
import { developersTryCopy as tryWords } from '../src/copy-developers-try';
import { developersUseCopy as useWords } from '../src/copy-developers-use';
import { CHANCES } from '../src/developers/use';
import { openApiOn } from '../tools/developers-page';
import { DEVELOPERS_API, FakeApi, OPEN_API, SESSION, type Answer } from './developers-api';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://snowlightmap.com';
const ADDRESS = `${SITE}/developers/`;
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

let shown = '';
let hidden = '';

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const make = async (mode: string): Promise<string> => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'snowlight-developers-'));
    const before = { root: process.env.VITE_API_ROOT, data: process.env.SNOWLIGHT_DATA };
    process.env.VITE_API_ROOT = DEVELOPERS_API;
    process.env.SNOWLIGHT_DATA = 'none';
    try {
      await build({
        root: WEB,
        mode,
        configFile: path.join(WEB, 'vite.developers.config.ts'),
        logLevel: 'warn',
        build: { outDir },
      });
    } finally {
      if (before.root === undefined) delete process.env.VITE_API_ROOT;
      else process.env.VITE_API_ROOT = before.root;
      if (before.data === undefined) delete process.env.SNOWLIGHT_DATA;
      else process.env.SNOWLIGHT_DATA = before.data;
    }
    return outDir;
  };
  shown = await make('show');
  hidden = await make('production');
});

test.afterAll(() => {
  for (const dir of [shown, hidden]) if (dir !== '') rmSync(dir, { recursive: true, force: true });
});

/** The API's own examples, of made-up schools (api/test/open.test.ts). */
const EXAMPLES = JSON.parse(
  readFileSync(path.join(WEB, '../api/test/open-golden.json'), 'utf8'),
) as Record<string, { readonly answer: { readonly days: readonly object[] } }>;
const STATE = EXAMPLES['one state']?.answer ?? { days: [] };
const GOOD: Answer = { status: 200, body: STATE };
/** As in a school break: nothing is listed anywhere. */
const BREAK: Answer = {
  status: 200,
  body: {
    ...STATE,
    days: STATE.days.map((day) => ({
      ...day,
      totals: { closed: 0, delayed: 0, remote: 0, early_dismissal: 0 },
      districts: [],
      schools: [],
    })),
  },
};
const CALL = `GET ${OPEN_API}/open/v1/closings?state=mi`;

let api: FakeApi;
/** What the page asked of anyone but the site and the API, and what went wrong in it. */
let strangers: string[];
/** What a key's question waits for before it is answered. */
let holding: Promise<void>;
let errors: string[];

test.beforeEach(async ({ context }) => {
  api = new FakeApi();
  strangers = [];
  holding = Promise.resolve();
  api.open = GOOD;
  errors = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === DEVELOPERS_API) {
      if (api.no === 'down') {
        await route.abort('connectionrefused');
        return;
      }
      const headers = {
        'Access-Control-Allow-Origin': SITE,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
      };
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers });
        return;
      }
      const { status, body } = api.answer(
        request.method(),
        url.pathname + url.search,
        await request.headerValue('authorization').then((value) => value ?? undefined),
        request.postData() ?? '',
      );
      await route.fulfill({ status, headers, json: body });
      return;
    }
    if (url.origin === OPEN_API) {
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      };
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers });
        return;
      }
      api.calls.push({
        address: `${request.method()} ${url.href}`,
        authorization: await request.headerValue('authorization'),
      });
      await holding;
      if (api.open === 'down') await route.abort('connectionrefused');
      else await route.fulfill({ status: api.open.status, headers, json: api.open.body });
      return;
    }
    const name = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
    const file = [path.join(shown, name), path.join(WEB, 'public', name)].find((each) =>
      existsSync(each),
    );
    if (url.origin !== SITE) strangers.push(url.href);
    if (url.origin !== SITE || file === undefined) {
      await route.fulfill({ status: 404, contentType: 'text/html', body: '<title>Map</title>' });
      return;
    }
    await route.fulfill({
      body: readFileSync(file),
      contentType: TYPES[path.extname(file)] ?? 'application/octet-stream',
    });
  });
});

test.afterEach(() => {
  expect(strangers).toEqual([]);
  expect(errors).toEqual([]);
});

function watch(page: Page): void {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // The browser's own line about an answer that is no success, which the page handles.
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource'))
      errors.push(message.text());
  });
}

const logIn = (context: BrowserContext): Promise<void> =>
  context.addInitScript((token) => {
    localStorage.setItem('snowlight:session', token);
  }, SESSION);

async function open(page: Page, loggedIn = true): Promise<Locator> {
  watch(page);
  if (loggedIn) await logIn(page.context());
  await page.goto(ADDRESS);
  await page.evaluate(() => document.fonts.ready);
  return page.locator('#keys');
}

const say = (page: Page): Locator => page.locator('#said');
const button = (at: Locator, name: string): Locator =>
  at.getByRole('button', { name, exact: true });
const row = (page: Page, name: string): Locator =>
  page.locator('#keys .key').filter({ has: page.getByText(name, { exact: true }) });

test('is there once the API is on, and not before', () => {
  // The Worker's own switch. Either way passes, so that turning it is one line and nothing else.
  expect(readdirSync(hidden).includes('developers')).toBe(openApiOn());
  if (!openApiOn()) expect(readdirSync(hidden)).toEqual([]);
});

test('says all of it to someone who is not logged in, and asks nobody', async ({ page }) => {
  const keys = await open(page, false);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(developersCopy.title);
  await expect(keys).toContainText(developersCopy.keys.out);
  const map = keys.getByRole('link', { name: developersCopy.keys.open });
  await expect(map).toHaveAttribute('href', '/');
  await expect(map).toHaveAttribute('target', '_blank');
  await expect(page.locator('.call code')).toContainText(
    'https://api.snowlightmap.com/open/v1/closings?state=mi',
  );
  // One example is open; the others open with a tap.
  await expect(page.locator('details[open]')).toHaveCount(1);
  const find = page.locator('details').filter({ hasText: developersCopy.ask.find });
  await find.locator('summary').click();
  await expect(find.locator('.code')).toContainText('"Pine Hollow Area Schools"');
  await expect(find).toContainText(developersCopy.ask.findMore);
  await expect(page.locator('#use')).toBeHidden();
  expect(api.asked).toEqual([]);
  await expect(page.locator('body')).not.toContainText('snowlight.test');
});

test('fits a narrow phone with every example open', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  api.add('A name of forty letters without one spa', { used: 9 });
  api.role = 'admin';
  const keys = await open(page);
  await expect(page.locator('#use li').first()).toBeVisible();
  await page.evaluate(() => {
    for (const each of document.querySelectorAll('details')) each.open = true;
  });
  await button(keys, words.replace).click();
  const wide = await page.evaluate(() => {
    const most = document.documentElement.clientWidth;
    return [...document.querySelectorAll('body *')]
      .filter((each) => each.getBoundingClientRect().right > most + 0.5)
      .map((each) => each.outerHTML.slice(0, 80));
  });
  expect(wide).toEqual([]);
});

test('sees a log in made in another tab, and a log out', async ({ page, context }) => {
  const keys = await open(page, false);
  api.add('Front desk board');
  const map = await context.newPage();
  await map.goto(`${SITE}/favicon-32.v2.png`);
  await map.evaluate((token) => {
    localStorage.setItem('snowlight:session', token);
  }, SESSION);
  await expect(keys).toContainText('14 of 100 calls used this month');
  await expect(row(page, 'Front desk board')).toBeVisible();
  await map.evaluate(() => {
    localStorage.removeItem('snowlight:session');
  });
  await expect(keys).toContainText(developersCopy.keys.out);
  await expect(keys).not.toContainText('Front desk board');
});

test('makes a key and shows it once', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'the clipboard is read back');
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  const keys = await open(page);
  const name = keys.getByLabel(words.name);
  await button(keys, words.make).click();
  await expect(say(page)).toHaveText(words.badName);
  await expect(name).toBeFocused();
  await expect(keys.getByRole('link', { name: words.terms })).toHaveAttribute('href', '/?terms');

  // A name is text, whatever is in it.
  await name.fill('Mom & Dad’s &amp; board');
  await name.press('Enter');
  const field = page.locator('.fresh code');
  await expect(field).toHaveText(/^snow_[a-z0-9]{32}$/u);
  await expect(say(page)).toHaveText('');
  const key = (await field.textContent()) ?? '';
  await expect(row(page, 'Mom & Dad’s &amp; board')).toContainText(`Ends in ${key.slice(-4)}`);
  await button(keys, words.copy).click();
  await expect(button(keys, words.copied)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(key);
  await expect(button(keys, words.copy)).toBeVisible();
  // As long as it is shown the first call has it too, and runs as it is copied.
  await page.locator('#copy-call').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `curl -H "Authorization: Bearer ${key}" "https://api.snowlightmap.com/open/v1/closings?state=mi"`,
  );

  // It is kept nowhere, so looking again can't bring it back.
  const kept = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(kept).not.toContain(key);
  expect(page.url()).toBe(ADDRESS);
  await page.reload();
  await expect(row(page, 'Mom & Dad’s &amp; board')).toBeVisible();
  await expect(page.locator('.fresh')).toHaveCount(0);
  expect(await page.content()).not.toContain(key);
});

test('puts a key away once it is saved', async ({ page }) => {
  const keys = await open(page);
  await keys.getByLabel(words.name).fill('My website');
  await button(keys, words.make).click();
  await expect(page.locator('.fresh')).toBeVisible();
  await expect(page.locator('.call mark')).toHaveText(/^snow_[a-z0-9]{32}$/u);
  await button(keys, words.saved).click();
  await expect(page.locator('.fresh')).toHaveCount(0);
  await expect(page.locator('.call mark')).toHaveText('$SNOW_KEY');
  await expect(row(page, 'My website')).toBeVisible();
});

test('renames, replaces and deletes a key', async ({ page }) => {
  api.add('Front desk board', { used: 12 });
  const keys = await open(page);
  await button(row(page, 'Front desk board'), words.rename).click();
  const name = page.locator('.ask input');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Front desk board');
  await name.fill('Hallway screen');
  await button(keys, words.save).click();
  const key = row(page, 'Hallway screen');
  await expect(key).toContainText('12 calls this month');
  await expect(button(key, words.rename)).toBeFocused();

  // Both ask first, and Cancel changes nothing.
  const before = api.keys[0]?.hint ?? '';
  await button(key, words.replace).click();
  await expect(key).toContainText(words.replaceAsk);
  await button(key, words.cancel).click();
  await expect(button(key, words.replace)).toBeFocused();
  await expect(key).toContainText(`Ends in ${before}`);
  await button(key, words.replace).click();
  await button(key, words.replace).click();
  await expect(page.locator('.fresh code')).toHaveText(/^snow_/u);
  await expect(key).toContainText(`Ends in ${api.keys[0]?.hint ?? ''}`);
  await expect(key).toContainText('12 calls this month');

  await button(key, words.delete).click();
  await expect(key).toContainText(words.deleteAsk);
  await button(key, words.delete).click();
  await expect(page.locator('#keys .key')).toHaveCount(0);
  // The key that was just deleted is not shown for copying any more.
  await expect(page.locator('.fresh')).toHaveCount(0);
  await expect(button(keys, words.make)).toBeVisible();
  expect(api.asked.filter((each) => !each.startsWith('GET'))).toEqual([
    'PUT /open/v1/keys/1',
    'POST /open/v1/keys/1/replace',
    'DELETE /open/v1/keys/1',
  ]);
});

test('has room for two keys, and none beside one we stopped', async ({ page }) => {
  api.add('Front desk board');
  api.add('My website');
  const keys = await open(page);
  await expect(keys).toContainText(words.most);
  await expect(button(keys, words.make)).toHaveCount(0);

  api.keys = [];
  api.add('Front desk board', { stopped: true });
  await page.reload();
  await expect(row(page, 'Front desk board')).toContainText(words.stopped);
  await expect(keys.getByRole('button')).toHaveCount(0);
  await expect(keys.getByRole('link')).toHaveAttribute('href', 'mailto:hello@snowlightmap.com');
});

test('says what went wrong', async ({ page }) => {
  const keys = await open(page);
  const make = async (): Promise<void> => {
    await keys.getByLabel(words.name).fill('My website');
    await button(keys, words.make).click();
  };
  for (const [status, error, text] of [
    [503, 'full', words.full],
    [429, 'slow_down', words.tooMany],
    [400, 'bad_name', words.badName],
    [503, 'try_again', words.notDone],
    [500, '', words.notDone],
  ] as const) {
    api.no = { status, body: { error } };
    await make();
    await expect(say(page)).toHaveText(text);
    // What was typed is still there for the next try.
    await expect(keys.getByLabel(words.name)).toHaveValue('My website');
  }

  // The session ended on another device.
  api.no = { status: 401, body: { error: 'signed_out' } };
  await make();
  await expect(keys).toContainText(developersCopy.keys.out);
  await expect(say(page)).toHaveText('');
});

test('says so when the keys can’t be read, and tries again', async ({ page }) => {
  api.no = 'down';
  const keys = await open(page);
  await expect(keys).toContainText(words.failed);
  // The rest of the page doesn't wait for it.
  await expect(page.locator('.call code')).toBeVisible();
  api.no = null;
  await button(keys, words.again).click();
  await expect(button(keys, words.make)).toBeVisible();
});

test('shows everyone’s use to the admin alone', async ({ page }) => {
  await open(page);
  await expect.poll(() => api.asked).toContain('GET /v1/me');
  await expect(page.locator('#use')).toBeHidden();

  api.role = 'admin';
  await page.reload();
  const use = page.locator('#use');
  await expect(use.getByRole('heading')).toHaveText([useWords.own, useWords.heading]);
  await expect(use).toContainText('420 of 1,000');
  await expect(use).toContainText('sledhill');
  await expect(use).toContainText('#0041');
  await expect(use).toContainText('64 of 100 calls this month, 80 last month');
  await use.getByText(useWords.days).click();
  await expect(use).toContainText('Jan 12');
  const key = use.locator('.key').first();
  await button(key, useWords.stop).click();
  await expect(key).toContainText(useWords.stopped);
  await button(key, useWords.start).click();
  await expect(button(key, useWords.stop)).toBeVisible();
  await expect(key).not.toContainText(useWords.stopped);
  expect(api.asked.filter((each) => each.startsWith('POST'))).toHaveLength(2);
});

test('tells the admin that their own account has no limit', async ({ page }) => {
  api.role = 'admin';
  const keys = await open(page);
  await keys.getByLabel(words.name).fill('My board');
  await button(keys, words.make).click();
  await expect(page.locator('.fresh code')).toHaveText(/^snow_/u);
  await expect(keys.locator('.month')).toHaveText(`${words.noLimit}${words.notCounted}`);
  await expect(row(page, 'My board')).not.toContainText('calls');
  await expect(row(page, 'My board')).toContainText(`Ends in ${api.keys[0]?.hint ?? ''}`);
  // What it can do beside everybody's, and what to look out for, is said to the admin alone.
  await expect(page.locator('#use')).toContainText(useWords.chance);
  for (const ask of CHANCES)
    await expect(page.locator('#use code', { hasText: ask })).toBeVisible();
  await expect(page.locator('#use')).toContainText(useWords.paceMore);
  await expect(page.locator('#use')).toContainText(useWords.lost);
  // In the list of everyone too, and no Stop there: it is deleted above.
  const own = page.locator('#use .people > li').filter({ hasText: 'snowfan' });
  await expect(own).toContainText(useWords.noLimit);
  await expect(own).toContainText('My board, ends in w3rk');
  await expect(own.getByRole('button')).toHaveCount(0);
});

test('copies the first call, or marks it where the clipboard is shut', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  await open(page, false);
  const copy = page.locator('#copy-call');
  await copy.click();
  await expect(copy).toHaveText(words.copied);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'curl -H "Authorization: Bearer $SNOW_KEY" "https://api.snowlightmap.com/open/v1/closings?state=mi"',
  );
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('shut'));
  });
  await expect(copy).toHaveText(developersCopy.copy);
  await copy.click();
  await expect.poll(() => page.evaluate(() => getSelection()?.toString() ?? '')).toContain('curl');
});

const trying = (page: Page) => ({
  field: page.getByLabel(developersCopy.first.tryKey, { exact: true }),
  go: page.getByRole('button', { name: developersCopy.first.try, exact: true }),
  said: page.locator('#tried'),
  sent: page.locator('#try-sent'),
});

test('tries a key just made, with nothing to type', async ({ page }) => {
  const keys = await open(page);
  const { field, go, said, sent } = trying(page);
  await expect(field).toBeVisible();
  await keys.getByLabel(words.name).fill('My website');
  await button(keys, words.make).click();
  const key = (await page.locator('.fresh code').textContent()) ?? '';
  await expect(field).toBeHidden();
  await expect(page.locator('#try-fresh')).toHaveText(developersCopy.first.tryFresh);
  await expect(page.locator('#try-cost')).toHaveText(developersCopy.first.tryCost);
  await go.click();
  await expect(said).toContainText(tryWords.works);
  expect(api.calls).toEqual([{ address: CALL, authorization: `Bearer ${key}` }]);
  // What came is folded away, and whole.
  await expect(sent.locator('.code')).toBeHidden();
  await sent.locator('summary').click();
  expect(JSON.parse((await sent.locator('code').textContent()) ?? '')).toEqual(STATE);
  // Saved and put away, the next try is with a pasted one.
  await button(keys, words.saved).click();
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('');
});

test('tries a pasted key for someone not logged in, and keeps it nowhere', async ({
  page,
  context,
}) => {
  await open(page, false);
  const { field, go, said } = trying(page);
  await expect(field).toHaveAttribute('type', 'password');
  await expect(field).toHaveAttribute('autocomplete', 'off');
  await expect(field).toHaveAttribute('autocapitalize', 'none');
  await expect(field).toHaveAttribute('spellcheck', 'false');
  expect(await field.getAttribute('name')).toBeNull();
  const key = api.newKey();
  await field.fill(`  ${key} `);
  await field.press('Enter');
  await expect(said).toContainText(tryWords.works);
  expect(api.calls).toEqual([{ address: CALL, authorization: `Bearer ${key}` }]);

  const kept = await page.evaluate(async () =>
    JSON.stringify([
      localStorage,
      sessionStorage,
      document.cookie,
      await indexedDB.databases(),
      await caches.keys(),
      history.state,
      document.documentElement.outerHTML,
    ]),
  );
  expect(kept).not.toContain(key);
  expect(JSON.stringify(await context.storageState())).not.toContain(key);
  expect(page.url()).toBe(ADDRESS);
  // Gone and come back, also where the browser kept the page as it was.
  await page.goto(`${SITE}/favicon-32.v2.png`);
  await page.goBack();
  await expect(go).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(said).toHaveText('');
});

test('says that the key works when nothing is listed', async ({ page }) => {
  api.open = BREAK;
  await open(page, false);
  const { field, go, said } = trying(page);
  await field.fill(api.newKey());
  await go.click();
  await expect(said).toContainText(tryWords.works);
  await expect(said).toContainText(tryWords.nothing);
});

test('makes one call for a busy double tap', async ({ page }) => {
  let release = (): void => undefined;
  holding = new Promise((resolve) => (release = resolve));
  await open(page, false);
  const { field, go, said } = trying(page);
  await field.fill(api.newKey());
  await go.dblclick();
  await go.click();
  await field.press('Enter');
  await expect(said).toHaveText(tryWords.asking);
  release();
  await expect(said).toContainText(tryWords.works);
  expect(api.calls).toHaveLength(1);
});

test('says what is wrong with a try, and what to do', async ({ page, context }) => {
  await open(page, false);
  const { field, go, said, sent } = trying(page);
  await go.click();
  await expect(said).toHaveText(tryWords.empty);
  await expect(field).toBeFocused();
  await field.fill('snow_short');
  await go.click();
  await expect(said).toHaveText(tryWords.notWhole);
  expect(api.calls).toEqual([]);

  const key = api.newKey();
  await field.fill(key);
  for (const [status, error, retry_after, text] of [
    [401, 'wrong_key', undefined, tryWords.wrong],
    [403, 'key_stopped', undefined, words.stopped],
    [429, 'too_fast', 23, `${tryWords.tooFast} Try again in 23 seconds.`],
    [429, 'all_used_today', 7200, `${tryWords.dayUsed} Try again in 2 hours.`],
    [503, 'updating', 600, `${tryWords.down} Try again in 10 minutes.`],
    [503, 'try_again', 60, `${tryWords.down} Try again in 60 seconds.`],
    [500, '', undefined, `${tryWords.down} Try again in a few minutes.`],
  ] as const) {
    api.open = { status, body: { error, message: 'As the API says it.', retry_after } };
    await go.click();
    await expect(said).toHaveText(text);
    await expect(sent).toBeVisible();
  }
  const month = 20 * 86_400;
  api.open = { status: 429, body: { error: 'month_used_up', retry_after: month } };
  await go.click();
  await expect(said).toContainText(tryWords.monthUsed);
  await expect(said).toContainText(/You get new ones on [A-Z][a-z]{2} \d{1,2}\./u);

  api.open = 'down';
  await go.click();
  await expect(said).toHaveText(tryWords.noAnswer);
  await expect(sent).toBeHidden();
  await context.setOffline(true);
  await go.click();
  await expect(said).toHaveText(tryWords.offline);
  await context.setOffline(false);
  api.open = GOOD;
  await go.click();
  await expect(said).toContainText(tryWords.works);
  await expect(page.locator('body')).not.toContainText(key);
});

test('fits a narrow phone after a try, with targets for a thumb', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const name = 'Northwestern'.repeat(12);
  api.open = { status: 200, body: { ...STATE, credit: name } };
  await open(page, false);
  const { field, go, said, sent } = trying(page);
  await field.fill(api.newKey());
  await go.click();
  await expect(said).toContainText(tryWords.works);
  await sent.locator('summary').click();
  await expect(sent.locator('.code')).toBeVisible();
  for (const each of [field, go, sent.locator('summary')])
    expect((await each.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(() => {
      const code = document.querySelector('#try-sent .code');
      return [
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        code === null ? null : code.scrollWidth - code.clientWidth,
      ];
    }),
  ).toEqual([0, 0]);
  // The try comes before the command to copy.
  const [tap, call] = [await go.boundingBox(), await page.locator('.call').boundingBox()];
  expect(tap?.y ?? 0).toBeLessThan(call?.y ?? 0);
});

test.describe('without a script', () => {
  test.use({ javaScriptEnabled: false });

  test('reads whole', async ({ page }) => {
    watch(page);
    await page.goto(ADDRESS);
    await expect(page.locator('noscript p')).toHaveText(developersCopy.keys.noScript);
    await expect(page.locator('body')).toContainText(developersCopy.rules.safety);
    await expect(page.locator('details[open] .code')).toContainText('"closed"');
    await expect(page.locator('#copy-call')).toBeHidden();
    await expect(page.locator('#try')).toBeHidden();
    await expect(page.locator('.call code')).toBeVisible();
  });
});

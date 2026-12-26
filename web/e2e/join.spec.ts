/**
 * The invite page, /join/ (join.html, built on its own by vite.join.config.ts), at the address an
 * invite has: https://snowlightmap.com/join/#CODE.SCHOOL. Built once here without the App Store's
 * address and once with one, and answered from those files, so every request the page makes is seen
 * and none leaves the machine.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  devices,
  expect,
  test,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import { build } from 'vite';

import { joinCopy } from '../src/copy-join';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADDRESS = 'https://snowlightmap.com/join/';
/** The made-up code and school of the contract's example. */
const CODE = 'K7QM2XWD9FTR';
const SCHOOL = '130000000001';
const GOOD = `#${CODE}.${SCHOOL}`;
const STORE = 'https://apps.apple.com/us/app/example/id1234567890';
const IPHONE = devices['iPhone 15'];
const IPAD = devices['iPad Pro 11'];
const COMPUTER = devices['Desktop Chrome'];
const ANDROID = devices['Pixel 7'];

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

let plain = '';
let withStore = '';

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const make = async (store: string): Promise<string> => {
    const outDir = await mkdtemp(path.join(tmpdir(), 'snowlight-join-'));
    process.env.VITE_APP_STORE_URL = store;
    try {
      await build({
        root: WEB,
        configFile: path.join(WEB, 'vite.join.config.ts'),
        logLevel: 'warn',
        build: { outDir },
      });
    } finally {
      delete process.env.VITE_APP_STORE_URL;
    }
    return outDir;
  };
  plain = await make('');
  withStore = await make(STORE);
});

test.afterAll(() => {
  for (const dir of [plain, withStore])
    if (dir !== '') rmSync(dir, { recursive: true, force: true });
});

interface Opened {
  readonly page: Page;
  /** Every request of the page, whole: its address, its headers and what it sends. */
  readonly asked: string[];
  readonly close: () => Promise<void>;
}

/** The page at `hash`, on `device`, from the build in `dir`. */
async function open(
  browser: Browser,
  hash: string,
  device: BrowserContextOptions,
  dir = plain,
): Promise<Opened> {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block' });
  const asked: string[] = [];
  const errors: string[] = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    asked.push(
      [request.url(), JSON.stringify(await request.allHeaders()), request.postData() ?? ''].join(
        ' ',
      ),
    );
    const url = new URL(request.url());
    const name = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
    const file = [path.join(dir, name), path.join(WEB, 'public', name)].find((each) =>
      existsSync(each),
    );
    if (url.origin !== new URL(ADDRESS).origin || file === undefined) {
      await route.fulfill({ status: 404, body: '' });
      return;
    }
    await route.fulfill({
      body: readFileSync(file),
      contentType: TYPES[path.extname(file)] ?? 'application/octet-stream',
    });
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${ADDRESS}${hash}`);
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
  return {
    page,
    asked,
    close: async () => {
      expect(errors).toEqual([]);
      await context.close();
    },
  };
}

/** Nothing of the invite went out, nobody else was asked, and nothing of the school shows. */
async function keptTheInvite({ page, asked }: Opened): Promise<void> {
  expect(asked.length).toBeGreaterThan(0);
  for (const request of asked) {
    expect(new URL(request.split(' ')[0] ?? '').origin).toBe('https://snowlightmap.com');
    expect(request).not.toContain('#');
    expect(request.toUpperCase()).not.toContain(CODE);
    expect(request).not.toContain(SCHOOL);
  }
  const seen = await page.locator('body').innerText();
  expect(seen.toUpperCase()).not.toContain(CODE);
  expect(seen).not.toContain(SCHOOL);
}

const button = (page: Page) => page.getByRole('link', { name: joinCopy.open });

for (const [name, device] of [
  ['an iPhone', IPHONE],
  // Safari on an iPad says it is a Mac.
  [
    'an iPad',
    {
      ...IPAD,
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    },
  ],
] as const) {
  test(`a whole link on ${name}: the button opens the app with it`, async ({ browser }) => {
    const opened = await open(browser, GOOD, device);
    const { page } = opened;
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(joinCopy.heading);
    await expect(button(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('href', `snowlight://join/${CODE}.${SCHOOL}`);
    await expect(page.getByText(joinCopy.noApp)).toBeVisible();
    await expect(page.getByText(joinCopy.broken)).toBeHidden();
    await expect(page.getByText(joinCopy.elsewhere)).toBeHidden();
    // Without the store's address there is no way there, and the page still says what to do.
    await expect(page.getByRole('link', { name: joinCopy.store })).toHaveCount(0);
    await keptTheInvite(opened);
    await opened.close();
  });
}

for (const [name, device] of [
  ['a computer', COMPUTER],
  ['another phone', ANDROID],
] as const) {
  test(`a whole link on ${name}: says where to open it, with no dead button`, async ({
    browser,
  }) => {
    const opened = await open(browser, GOOD, device);
    await expect(opened.page.getByText(joinCopy.elsewhere)).toBeVisible();
    await expect(opened.page.locator('#open')).toBeHidden();
    await expect(opened.page.getByText(joinCopy.broken)).toBeHidden();
    await keptTheInvite(opened);
    await opened.close();
  });
}

test('a private school, and a code in small letters, are taken too', async ({ browser }) => {
  const opened = await open(browser, `#${CODE.toLowerCase()}.A0000001`, IPHONE);
  await expect(button(opened.page)).toHaveAttribute('href', `snowlight://join/${CODE}.A0000001`);
  await opened.close();
});

for (const [name, hash] of [
  ['none', ''],
  ['an empty one', '#'],
  // Not cut to eight, which is the form of a private school's id.
  ['a cut-off school', `#${CODE}.1300000`],
  ['a cut-off code', `#${CODE.slice(0, 7)}`],
  ['no school', `#${CODE}`],
  ['a letter no code has', `#A${CODE.slice(1)}.${SCHOOL}`],
  ['more after it', `${GOOD}/../x`],
  ['a script', '#javascript:alert(1)'],
  ['markup', '#<img src=x onerror=alert(1)>'],
] as const) {
  test(`a link with ${name}: asks for a new one, and opens nothing`, async ({ browser }) => {
    const opened = await open(browser, hash, IPHONE);
    await expect(opened.page.getByText(joinCopy.broken)).toBeVisible();
    await expect(opened.page.locator('#open')).toBeHidden();
    expect(await opened.page.locator('#open').getAttribute('href')).toBeNull();
    await expect(opened.page.locator('img')).toHaveCount(0);
    await keptTheInvite(opened);
    await opened.close();
  });
}

test('a second link opened in the same tab takes the place of the first', async ({ browser }) => {
  const opened = await open(browser, '#cut', IPHONE);
  await expect(opened.page.getByText(joinCopy.broken)).toBeVisible();
  await opened.page.goto(`${ADDRESS}${GOOD}`);
  await expect(button(opened.page)).toHaveAttribute('href', `snowlight://join/${CODE}.${SCHOOL}`);
  await opened.close();
});

test('without scripts it says so, and shows no button that does nothing', async ({ browser }) => {
  const opened = await open(browser, GOOD, { ...IPHONE, javaScriptEnabled: false });
  await expect(opened.page.getByRole('heading', { level: 1 })).toHaveText(joinCopy.heading);
  await expect(opened.page.getByText(joinCopy.noScript)).toBeVisible();
  await expect(opened.page.locator('#open')).toBeHidden();
  await expect(opened.page.getByText(joinCopy.broken)).toBeHidden();
  await opened.close();
});

test('with the app in the store: the way there, with nothing of the invite in it', async ({
  browser,
}) => {
  const opened = await open(browser, GOOD, IPHONE, withStore);
  await expect(opened.page.getByRole('link', { name: joinCopy.store })).toHaveAttribute(
    'href',
    STORE,
  );
  await expect(button(opened.page)).toBeVisible();
  await keptTheInvite(opened);
  await opened.close();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`fits a small phone and a computer, ${scheme}`, async ({ browser }) => {
    for (const device of [{ ...IPHONE, viewport: { width: 320, height: 568 } }, COMPUTER]) {
      const opened = await open(browser, GOOD, { ...device, colorScheme: scheme }, withStore);
      const { page } = opened;
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      // Every link is big enough for a finger.
      for (const link of await page.getByRole('link').all()) {
        if (!(await link.isVisible())) continue;
        expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(36);
      }
      await opened.close();
    }
  });
}

/**
 * The update line at every width: nothing on the page may cover it, for it is the page's one
 * sign of how fresh the map is.
 *
 * The spec builds a site of its own, with the accounts' made-up API root and one SYNTHETIC live
 * file that lists no school, so the strip is as full as it ever is. One page is taken through
 * the widths for each wording. Runs once, under the desktop project.
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';

import { flightsCopy } from '../src/copy-flights';
import { format } from '../src/copy-format';
import { THEME_STORAGE_KEY } from '../src/theme/event';

import { ACCOUNTS_API } from './accounts-server';
import { fontsReady } from './waits';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const WIDTHS = [320, 360, 390, 719, 720, 768, 820, 1024, 1100, 1159, 1160, 1180, 1280] as const;
/** Ten to midnight on Monday in Tokyo: soon its own day before, so the longest words show. */
const MADE = new Date('2026-01-12T14:50:00Z');
const ZONE = 'Asia/Tokyo';
const FRESH = new Date('2026-01-12T14:53:00Z');
const OLD = new Date('2026-01-12T23:00:00Z');

// One worker, so the site is built once.
test.describe.configure({ mode: 'default' });

let root = '';
let server: PreviewServer | undefined;
let site = '';

test.beforeAll(async () => {
  test.setTimeout(300_000);
  if (test.info().project.name !== 'desktop') return;
  root = mkdtempSync(path.join(tmpdir(), 'snowlight-update-line-'));
  const publicDir = path.join(root, 'public');
  const staged = path.join(WEB, 'public', 'data');
  cpSync(path.join(WEB, 'public'), publicDir, {
    recursive: true,
    filter: (from) => from !== staged,
  });
  mkdirSync(path.join(publicDir, 'data', 'live'), { recursive: true });
  writeFileSync(
    path.join(publicDir, 'data', 'live', 'closings.json'),
    JSON.stringify({
      schema_version: 1,
      generated_at: MADE.toISOString().replace('.000Z', 'Z'),
      directory: { generated_on: '2026-01-03', schools: 1, districts: 1 },
      days: [],
    }),
  );
  const outDir = path.join(root, 'site');
  const before = process.env.VITE_API_ROOT;
  process.env.VITE_API_ROOT = ACCOUNTS_API;
  try {
    await build({
      root: WEB,
      publicDir,
      cacheDir: path.join(root, 'vite-cache'),
      logLevel: 'warn',
      build: { outDir, emptyOutDir: true },
    });
  } finally {
    if (before === undefined) delete process.env.VITE_API_ROOT;
    else process.env.VITE_API_ROOT = before;
  }
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const found = (probe.address() as AddressInfo).port;
      probe.close(() => {
        resolve(found);
      });
    });
  });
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

/** What is wrong with the line's words as drawn: nothing, or what covers which of them. */
async function faults(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((line) => {
    const element = document.querySelector<HTMLElement>(line);
    const words = element?.querySelector('time') ?? element;
    if (element === null || words === null) return ['no line'];
    const range = document.createRange();
    range.selectNodeContents(words);
    const found: string[] = [];
    // The line takes no touches, so it is asked for as if it did.
    element.style.pointerEvents = 'auto';
    for (const box of range.getClientRects()) {
      if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
        found.push('off the screen');
      }
      for (let x = box.left + 1; x < box.right; x += 4) {
        const top = document.elementFromPoint(x, (box.top + box.bottom) / 2);
        if (top === null || !element.contains(top)) found.push(`under ${String(top?.className)}`);
      }
      // Beside the page's other words and controls, never over them either.
      for (const other of document.querySelectorAll<HTMLElement>(
        '.wordmark, .search, .menu-button, .mode-switch, .account, .legend, .map-day, .locate, .maplibregl-ctrl-attrib',
      )) {
        const at = other.getBoundingClientRect();
        if (at.width === 0 || getComputedStyle(other).visibility === 'hidden') continue;
        if (
          box.left < at.right &&
          box.right > at.left &&
          box.top < at.bottom &&
          box.bottom > at.top
        ) {
          found.push(`over ${other.className}`);
        }
      }
    }
    element.style.pointerEvents = '';
    return [...new Set(found)];
  }, selector);
}

for (const theme of ['midnight', 'daylight', 'snowball'] as const)
  test(`nothing covers the update line at any width, in either mode, in ${theme}`, async ({
    browser,
  }) => {
    test.skip(test.info().project.name !== 'desktop', 'Sets its own viewports; runs once.');
    test.setTimeout(240_000);
    const found: string[] = [];
    for (const [address, accounts, now, offline] of [
      ['', true, FRESH, false],
      ['', false, FRESH, false],
      ['', true, OLD, false],
      ['', true, OLD, true],
      ['?mode=flights', true, OLD, false],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        serviceWorkers: 'block',
        timezoneId: ZONE,
      });
      await context.addInitScript(
        ([key, id]) => {
          localStorage.setItem(key, JSON.stringify({ id }));
        },
        [THEME_STORAGE_KEY, theme] as const,
      );
      const page = await context.newPage();
      await page.clock.setFixedTime(now);
      await page.route(`${ACCOUNTS_API}/**`, (route) =>
        accounts
          ? route.fulfill({
              contentType: 'application/json',
              headers: { 'access-control-allow-origin': '*' },
              body: '{"ok":true,"api":1}',
            })
          : route.abort(),
      );
      await page.goto(`${site}${address}`);
      const flights = address !== '';
      const selector = flights ? '.fl-updated' : 'p.updated';
      const line = page.locator(selector);
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('.mode-switch')).toBeVisible({ timeout: 60_000 });
      if (accounts) await expect(page.locator('.account')).toBeVisible();
      if (now === OLD && !flights) {
        await expect(page.locator('.map-day')).toHaveText('Showing Monday');
      }
      await context.setOffline(offline);
      const words = flights
        ? flightsCopy.live.notRead
        : offline
          ? format.offline(MADE, ZONE, now)
          : now === OLD
            ? format.updatedAt(MADE, ZONE, now)
            : format.liveAt(MADE, ZONE);
      await expect(line).toHaveText(words);
      await fontsReady(page);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        for (const fault of await faults(page, selector)) {
          found.push(`${words} at ${String(width)} px, accounts ${String(accounts)}: ${fault}`);
        }
        const folder = process.env.UPDATE_LINE_SHOTS;
        if (folder !== undefined) {
          await page.screenshot({
            path: path.join(
              folder,
              `${theme}-${flights ? 'flights' : 'schools'}-${now === OLD ? (offline ? 'offline' : 'old') : accounts ? 'live' : 'noapi'}-${String(width)}.png`,
            ),
          });
        }
      }
      await context.close();
    }
    expect(found).toEqual([]);
  });

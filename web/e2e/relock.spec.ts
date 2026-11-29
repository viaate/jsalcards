/**
 * A re-lock after go-live (docs/launch: the go-live commit reverted, so the deployed page is the
 * waitlist again): which visit of a returning visitor shows the locked page, when its browser
 * keeps the open map's service worker. The open build and the locked one are served, in turn, at
 * one address by a server of this test's own: the suite's own build (dist/, the open site) and its
 * waitlist build (dist-waitlist/, the page a re-lock deploys).
 *
 * What it pins: the first visit after the re-lock still shows the open map (the worker answers
 * from its own copy while the locked build's worker installs beside it); once that tab has closed
 * (or been hidden: src/app/service-worker.ts applyWhenHidden), the next visit shows the locked
 * page. So a returning visitor sees the lock on its second visit after the re-lock at the latest.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { WAITLIST_DIST } from './waitlist-server';

const WEB = path.join(import.meta.dirname, '..');
const OPEN = path.join(WEB, 'dist');
const LOCKED = path.join(WEB, WAITLIST_DIST);

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.bin': 'application/octet-stream',
};

/** Serves `root()` as it is at each request, so the test can swap the build under one address. */
function serve(root: () => string): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://x');
    let file = path.join(root(), decodeURIComponent(url.pathname));
    if (!file.startsWith(root())) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, origin: `http://127.0.0.1:${String(port)}` });
    });
  });
}

/** Whether the page shows the waitlist (the locked page) rather than the map. */
async function locked(page: Page): Promise<boolean> {
  await page.waitForLoadState('load');
  await page.waitForTimeout(800);
  return page.evaluate(() => {
    const waitlist = document.getElementById('waitlist');
    return waitlist !== null && getComputedStyle(waitlist).display !== 'none';
  });
}

test('a returning visitor sees the lock again by its second visit after a re-lock', async ({
  browser,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'one browser profile is enough');
  test.setTimeout(120_000);
  expect(existsSync(path.join(OPEN, 'index.html')), 'the suite builds dist/').toBe(true);
  expect(existsSync(path.join(LOCKED, 'index.html')), 'the suite builds the waitlist').toBe(true);
  let root = OPEN;
  const { server, origin } = await serve(() => root);
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    // Visit 1, the open site: the map, and the worker takes the page.
    const first = await context.newPage();
    await first.goto(`${origin}/`);
    await expect(first.locator('main.stage')).toBeVisible();
    expect(await locked(first)).toBe(false);
    await expect
      .poll(() => first.evaluate(() => navigator.serviceWorker.controller !== null), {
        timeout: 60_000,
      })
      .toBe(true);

    // The re-lock deploys.
    root = LOCKED;

    // Visit 2 in the same tab: the open map's worker answers from its own copy.
    await first.goto(`${origin}/`);
    expect(await locked(first)).toBe(false);
    // The locked build's worker installs beside it and waits.
    await expect
      .poll(
        () =>
          first.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            return registration?.waiting !== null && registration?.waiting !== undefined;
          }),
        { timeout: 60_000 },
      )
      .toBe(true);
    await first.close();

    // The next visit, the earlier tab closed: the locked page.
    const next = await context.newPage();
    await next.goto(`${origin}/`);
    expect(await locked(next)).toBe(true);
  } finally {
    await context.close();
    server.close();
  }
});

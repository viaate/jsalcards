/* global document -- the functions given to page.evaluate run in Chromium's page */
/**
 * What a search engine's crawler finds on a built site, with scripts on: each address's title, its
 * canonical addresses, its description and its links. Reads a finished build of the open site
 * (dist/ by default) from a small server of its own, and sends nothing anywhere but where the map
 * itself reads from.
 *
 *   node scripts/crawler-view.mjs [dist] [--no-webgl] [--person]
 *
 * --no-webgl opens the map as a crawler with no graphics does; --person opens every address as a
 * browser that names no crawler. Both kinds of page are opened, where the build has both: one that
 * is its place's one address (src/one-address.ts), the same for either reader, and one that sends a
 * person on. Exits 1 where an address has no title,
 * or not exactly one canonical address.
 */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { chromium } from '@playwright/test';

const flags = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const root = path.resolve(process.argv.slice(2).find((arg) => !arg.startsWith('--')) ?? 'dist');

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

const server = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://x');
  let file = path.join(root, decodeURIComponent(pathname));
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file.startsWith(root) || !existsSync(file)) {
    response.writeHead(404).end();
    return;
  }
  const { size } = statSync(file);
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  const range = /^bytes=(\d+)-(\d*)$/u.exec(request.headers.range ?? '');
  const start = range === null ? 0 : Number(range[1]);
  const end = range === null || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
  response.writeHead(range === null ? 200 : 206, {
    'content-type': type,
    'content-length': Math.max(0, end - start + 1),
    'accept-ranges': 'bytes',
    ...(range === null ? {} : { 'content-range': `bytes ${start}-${end}/${size}` }),
  });
  if (size === 0) response.end();
  else createReadStream(file, { start, end }).pipe(response);
});
await new Promise((resolve) => {
  server.listen(0, '127.0.0.1', () => resolve(undefined));
});
const address = server.address();
const site = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`;

/**
 * The first page of a folder in the first state that has one of the kind asked for, as its address
 * and its id: one that sends a person on to the map, or not. Null where the build has none.
 */
function firstPage(
  /** @type {string} */ folder,
  /** @type {RegExp} */ name,
  /** @type {boolean} */ sends,
) {
  for (const state of readdirSync(path.join(root, folder)).sort()) {
    if (!/^[a-z]{2}$/u.test(state)) continue;
    const page = readdirSync(path.join(root, folder, state))
      .sort()
      .find((entry) => name.test(entry));
    if (
      page !== undefined &&
      readFileSync(path.join(root, folder, state, page, 'index.html'), 'utf8').includes(
        'location.replace(',
      ) === sends
    ) {
      return {
        state,
        page: `/${folder}/${state}/${page}/`,
        id: page.slice(page.lastIndexOf('-') + 1),
      };
    }
  }
  return null;
}

const places = [false, true].flatMap((sends) => {
  const school = firstPage('schools', /-\d{12}$/u, sends);
  const district = firstPage('districts', /-\d{7}$/u, sends);
  if (school === null || district === null) return [];
  return [
    `/?school=${school.id}`,
    `/?district=${district.id}`,
    school.page,
    district.page,
    `/schools/${school.state}/`,
  ];
});
if (places.length === 0)
  throw new Error(`no school page in ${root}: build the open site with its directory first`);
const addresses = ['/', '/?at=39.1,-94.6,8', '/?privacy', ...places];

const browser = await chromium.launch({
  ...(existsSync('/opt/pw-browsers/chromium')
    ? { executablePath: '/opt/pw-browsers/chromium' }
    : {}),
  args: flags.includes('--no-webgl') ? ['--disable-gpu', '--disable-3d-apis'] : [],
});
const person = flags.includes('--person');
let wrong = 0;
await Promise.all(
  addresses.map(async (at) => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      ...(person
        ? {}
        : {
            userAgent:
              'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
          }),
      viewport: { width: 412, height: 732 },
    });
    const page = await context.newPage();
    await page.goto(`${site}${at}`);
    // A panel's page is named once its record is read; a page with none is read as it settles.
    const wants = /\?(?:school|district)=/u.test(at) || (person && at.length > 20);
    if (wants) {
      await page
        .waitForFunction(
          () =>
            /\/(?:schools|districts)\/./u.test(
              document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '',
            ),
          undefined,
          { timeout: 30_000 },
        )
        .catch(() => undefined);
    }
    await page.waitForTimeout(3000);
    const found = await page.evaluate(() => ({
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.getAttribute('content'),
      canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((link) =>
        link.getAttribute('href'),
      ),
      links: [...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')),
    }));
    if (found.title === '' || found.canonical.length !== 1) wrong++;
    const links = found.links.slice(0, 8).join('  ');
    console.log(
      [
        at,
        `  at           ${page.url().slice(site.length)}`,
        `  title        ${found.title}`,
        `  description  ${found.description ?? 'none'}`,
        `  canonical    ${found.canonical.join('  ') || 'none'}`,
        `  links        ${String(found.links.length)}: ${links}${found.links.length > 8 ? '  …' : ''}`,
        '',
      ].join('\n'),
    );
    await context.close();
  }),
);
await browser.close();
server.close();
process.exitCode = wrong > 0 ? 1 : 0;

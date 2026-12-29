#!/usr/bin/env node
// @ts-check
/* global window, document, location, navigator, requestAnimationFrame, ServiceWorker */
/**
 * How long a link to one school takes to open: "npm run perf:open".
 *
 * Opens the built site as a phone on slow 4G does (Lighthouse's mobile numbers, put on every
 * connection by serve.mjs: 150 ms round trip, 1.6 Mbps down, 750 kbps up; the page's processor
 * slowed 4 times), and as a desktop on cable does (40 ms, 10 Mbps both ways, not slowed), and
 * notes when
 *   text:   a school's own page shows what it says, before the map comes;
 *   answer: the panel shows the school's name and its day (a status, a chance, or the sentence
 *           that stands in the chance's place), for a visit that opens a panel;
 *   near:   the map shows, at rest at the view it was sent to, with every tile of it drawn;
 *   counts: the key under the map counts the lit schools, or says the day: the live lights are on;
 *   quiet:  the last byte came (nothing more for 2.5 s).
 * Medians and worsts are printed, and every run is written to perf/raw/open/<label>.json.
 *
 *   node perf/open/measure.mjs --dist <dir> --label before [--runs 3] [--scene break,whole,calm,storm]
 *     [--visit search,school,district,map,again,back] [--device phone,desktop] [--frames <dir>]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { chromium, devices } from '@playwright/test';

import { scenes } from './scenes.mjs';
import { SITE, serve } from './serve.mjs';

const RAW = join(dirname(fileURLToPath(import.meta.url)), '../raw/open');
/** @param {string} name @param {string} fallback */
const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? fallback : (process.argv[at + 1] ?? fallback);
};

const DEVICES = {
  phone: { line: { rttMs: 150, down: 1_638_400, up: 750_000 }, cpu: 4, device: devices['Pixel 7'] },
  desktop: {
    line: { rttMs: 40, down: 10_240_000, up: 10_240_000 },
    cpu: 1,
    device: devices['Desktop Chrome'],
  },
};
/** A public school and its district, as the docs' own example page names them. */
const SCHOOL = '201164001574';
const DISTRICT = '2011640';
const VISITS = {
  search: { path: `/schools/ks/shawnee-mission-east-high-${SCHOOL}/`, panel: true, twice: false },
  school: { path: `/?school=${SCHOOL}`, panel: true, twice: false },
  district: { path: `/?district=${DISTRICT}`, panel: true, twice: false },
  map: { path: '/', panel: false, twice: false },
  /** The bare map, then a school's link, by someone whose browser keeps the site. */
  again: { path: `/?school=${SCHOOL}`, panel: true, twice: true },
  /** The same person, on the school's own page. */
  back: { path: `/schools/ks/shawnee-mission-east-high-${SCHOOL}/`, panel: true, twice: true },
};

/** Runs in the page before its own scripts: the scene's clock, and when each thing first shows. */
function watch(/** @type {{ now: number }} */ { now }) {
  const RealDate = Date;
  const ahead = now - RealDate.now();
  // @ts-expect-error The scene's time, going on as real time does.
  globalThis.Date = class extends RealDate {
    constructor(/** @type {[]} */ ...args) {
      if (args.length === 0) super(RealDate.now() + ahead);
      else super(...args);
    }
    static now() {
      return RealDate.now() + ahead;
    }
  };
  if (window !== window.top) return;
  /** @type {Record<string, number>} */
  const seen = {};
  /** @type {[number, string][]} */
  const said = [];
  const at = () => Math.round(performance.timeOrigin + performance.now());
  const first = (/** @type {string} */ name) => (seen[name] ??= at());
  Object.assign(window, { opened: { seen, said } });
  let still = 0;
  let layers = 0;
  const look = () => {
    // A school's own page shows as text first, the map's page unseen behind it until it can show
    // (src/pages/takeover.ts): nothing of that counts as shown before then.
    const unseen = document.querySelector('#app[data-front]') !== null;
    if (
      document.querySelector('body > main h1') !== null &&
      performance.getEntriesByName('first-contentful-paint').length > 0
    )
      first('text');
    const panel = unseen ? null : document.querySelector('.detail');
    if (panel !== null) {
      first('panel');
      if ((panel.querySelector('.name')?.textContent ?? '').trim() !== '') first('name');
      const day = panel.querySelector('.number, .status .headline, .next-chance');
      if (day !== null) first('answer');
      const words = [...panel.querySelectorAll('.name, .number, .headline, .next-chance, .as-of')]
        .map((each) => each.textContent.trim().replace(/\s+/g, ' '))
        .join(' | ');
      if (said.at(-1)?.[1] !== words) said.push([at(), words]);
    }
    if (!unseen && document.querySelector('.legend .count, .map-day, .legend .is-none') !== null)
      first('counts');
    const map = /** @type {{ snowlightMap?: any }} */ (window).snowlightMap;
    if (map !== undefined && seen.near === undefined) {
      const shown = !unseen && document.querySelector('.map.is-live') !== null;
      if (shown) first('shown');
      let drawn = false;
      try {
        const wants = /[?&/](school|district)s?[=/]/.test(location.href);
        // Closer in than the lines of the whole country are drawn, those may still be coming.
        const loaded = wants
          ? ['openfreemap', 'schools'].every((source) => map.isSourceLoaded(source))
          : map.isStyleLoaded() && map.areTilesLoaded();
        // With every layer on: they go on a few at a time.
        const { length } = map.getStyle().layers;
        drawn = shown && !map.isMoving() && loaded && length === layers;
        layers = length;
        if (wants && map.getZoom() < 8) drawn = false;
      } catch {
        // Not ready to say.
      }
      still = drawn ? still + 1 : 0;
      if (still >= 3) first('near');
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** @param {number[]} values */
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const label = option('label', 'run');
const runs = Number(option('runs', '3'));
const dist = resolve(option('dist', 'dist'));
const frames = option('frames', '');
const wantedScenes = option('scene', 'break,calm,storm').split(',');
const wantedVisits = option('visit', 'search,school,district,map,again').split(',');
const wantedDevices = option('device', 'phone').split(',');

const all = await scenes(join(RAW, 'scenes'));
const server = await serve({
  dist,
  live: all.break.dir,
  kept: join(RAW, 'kept'),
  line: DEVICES.phone.line,
});

/**
 * @param {keyof typeof DEVICES} deviceName @param {keyof typeof all} sceneName
 * @param {keyof typeof VISITS} visitName @param {string | null} film
 */
async function visit(deviceName, sceneName, visitName, film) {
  const { line, cpu, device } = DEVICES[deviceName];
  const scene = all[sceneName];
  const { path, panel, twice } = VISITS[visitName];
  const profile = await mkdtemp(join(os.tmpdir(), 'snowlight-open-'));
  const emulated = { ...device, defaultBrowserType: undefined };
  const context = await chromium.launchPersistentContext(profile, {
    ...(process.env.CHROME_PATH === undefined ? {} : { executablePath: process.env.CHROME_PATH }),
    ...emulated,
    timezoneId: 'America/Chicago',
    args: [
      `--host-resolver-rules=MAP * 127.0.0.1:${String(server.port)}`,
      // Trusted, not only let through: the browser keeps no file from a server it does not trust.
      `--ignore-certificate-errors-spki-list=${server.trust}`,
      '--no-proxy-server',
      '--disable-background-networking',
      '--disable-component-update',
      ...['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      ...(film === null ? [] : ['--force-device-scale-factor=2']),
    ],
  });
  try {
    await context.addInitScript(watch, { now: Date.parse(scene.now) });
    let page = context.pages()[0] ?? (await context.newPage());
    if (twice) {
      server.set({ live: scene.dir, line: { rttMs: 1, down: 1e9, up: 1e9 } });
      await page.goto(`${SITE}/`);
      await page.waitForFunction(
        () =>
          navigator.serviceWorker.controller !== null ||
          navigator.serviceWorker.getRegistration().then((r) => r?.active instanceof ServiceWorker),
        null,
        { timeout: 60_000 },
      );
      await page.waitForTimeout(2500);
      await page.close();
      page = await context.newPage();
    }
    server.set({ live: scene.dir, line });
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    /** @type {string[]} */
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (film !== null) {
      mkdirSync(film, { recursive: true });
      // A film shows the browser's own window, the phone's whole screen at its top left.
      const { windowId } = await session.send('Browser.getWindowForTarget');
      await session.send('Browser.setWindowBounds', {
        windowId,
        bounds: { width: 500, height: 1100 },
      });
      session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        const ms = Math.round((metadata.timestamp ?? 0) * 1000);
        writeFileSync(join(film, `${String(ms)}.jpg`), Buffer.from(data, 'base64'));
        void session.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
      });
      await session.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 80,
        maxWidth: 2000,
        maxHeight: 2600,
      });
    }
    const from = server.log.length;
    const bytesFrom = server.sent();
    const started = Date.now();
    const zero = performance.now();
    await page.goto(`${SITE}${path}`, { waitUntil: 'commit' });
    /** @type {{ seen: Record<string, number>, said: [number, string][] } | null} */
    let found = null;
    const wants = panel ? ['answer', 'near', 'counts'] : ['near', 'counts'];
    while (Date.now() - started < 60_000) {
      await page.waitForTimeout(500);
      // @ts-expect-error Put there by watch().
      found = await page.evaluate(() => window.opened).catch(() => null);
      const last = server.log.at(-1)?.at ?? zero;
      const quiet = performance.now() - last > 2500;
      if (
        quiet &&
        found !== null &&
        (wants.every((w) => found?.seen[w] !== undefined) || Date.now() - started > 40_000)
      )
        break;
    }
    if (film !== null) await session.send('Page.stopScreencast');
    const requests = server.log.slice(from).map((r) => ({ ...r, at: Math.round(r.at - zero) }));
    const times = Object.fromEntries(
      Object.entries(found?.seen ?? {}).map(([k, v]) => [k, v - started]),
    );
    return {
      device: deviceName,
      scene: sceneName,
      visit: visitName,
      times: { ...times, quiet: requests.at(-1)?.at ?? 0 },
      said: (found?.said ?? []).map(([t, words]) => [t - started, words]),
      kilobytes: Math.round((server.sent() - bytesFrom) / 1000),
      errors,
      started,
      requests,
    };
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
}

const results = [];
for (const deviceName of /** @type {(keyof typeof DEVICES)[]} */ (wantedDevices)) {
  for (const sceneName of /** @type {(keyof typeof all)[]} */ (wantedScenes)) {
    for (const visitName of /** @type {(keyof typeof VISITS)[]} */ (wantedVisits)) {
      const own = [];
      for (let run = 0; run < runs; run++) {
        const name = `${label}-${deviceName}-${sceneName}-${visitName}-${String(run)}`;
        own.push(
          await visit(deviceName, sceneName, visitName, frames === '' ? null : join(frames, name)),
        );
      }
      results.push(...own);
      const cell = (/** @type {string} */ key) => {
        const values = own.map((r) => /** @type {Record<string, number>} */ (r.times)[key] ?? NaN);
        return `${key} ${(median(values) / 1000).toFixed(1)} (${(Math.max(...values) / 1000).toFixed(1)})`;
      };
      const kb = median(own.map((r) => r.kilobytes));
      const count = median(own.map((r) => r.requests.length));
      process.stdout.write(
        `${label} ${deviceName} ${sceneName} ${visitName}: ${['text', 'name', 'answer', 'shown', 'near', 'counts', 'quiet'].map(cell).join(', ')}, ${String(kb)} kB, ${String(count)} requests` +
          `${own.some((r) => r.errors.length > 0) ? `, errors: ${own.flatMap((r) => r.errors).join('; ')}` : ''}\n`,
      );
    }
  }
}
writeFileSync(join(RAW, `${label}.json`), JSON.stringify(results, null, 1));
server.close();
process.exit(0);

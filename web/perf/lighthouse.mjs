#!/usr/bin/env node
/**
 * Performance gate for the app shell: "npm run perf".
 *
 * Builds the site, serves it with vite preview, and runs Lighthouse against it:
 * the mobile preset (simulated slow 4G, 4x CPU) and the desktop preset, three
 * runs each, plus one mobile run with applied (devtools) 4G throttling. Medians
 * go to perf/lighthouse.json and full reports to perf/raw/ (not committed).
 *
 * Gate: Performance, Accessibility, Best Practices and SEO at 90 or more in
 * both presets; mobile FCP under 1.5 s; CLS 0 in every run; nothing logged to
 * the console as an error; no request leaves the site at the initial view;
 * FCP under 1.5 s with applied throttling too; MapLibre's scripts at or under
 * 310 KB gzipped, with one copy of its shared module among every script loaded.
 *
 * Environment: PERF_PORT (default 5104), CHROME_PATH (default: the Chromium
 * Playwright installed, as the e2e tests use it), PERF_RUNS (default 3), and
 * --skip-build to reuse dist/. CI runs it as the perf job in ci.yml.
 *
 * A build that names a live root (VITE_SNOWLIGHT_LIVE_ROOT) reads
 * live/closings.json from it at the initial view: that one file, once a run,
 * is the one request allowed to leave the site, and it is gated too.
 * --live-origin checks such a build before live closings go on: it serves a
 * closings file with no schools (nothing lit, the update line shown) from a
 * second server on this machine (PERF_LIVE_PORT, default PERF_PORT + 1), with
 * CORS for the site, builds with the variable naming it, and writes its
 * report to perf/raw/lighthouse-live.json, leaving perf/lighthouse.json as it
 * is. Its gate of exactly one live read a run holds for that dark shell only:
 * with a directory staged and schools lit, the live code can load after a run
 * has ended its trace. It is a step of the go-live check (S8 spec, S8-S).
 *
 * --waitlist measures the waitlist build instead (tools/waitlist.ts: built
 * with a made-up Kit form id into dist-waitlist/, report in
 * perf/lighthouse-waitlist.json, full reports in perf/raw/waitlist/). Its
 * gates: mobile Performance at 95 or more and the other categories at 90 or
 * more; FCP and CLS as above; nothing asked of another site; and no script
 * file at all, since the waitlist runs inline and the map app is not loaded
 * behind it. --waitlist --chrome measures the waitlist with its headline in
 * the wordmark's chrome lettering (VITE_WAITLIST_HEADLINE=chrome), into
 * dist-waitlist-chrome/ and perf/lighthouse-waitlist-chrome.json, against the
 * same gates. `npm run perf:waitlist` runs both; CI's perf job runs it.
 *
 * --mode=flights measures the site opened in Flights mode (/?mode=flights), built into
 * dist-flights/ with a SYNTHETIC live file for every airport and a SYNTHETIC track record
 * (flights/track-record.json, which the mode reads as it loads and the live site always has)
 * written into its data folder after the build (perf/flights-fixture.mjs: both made up for the
 * run, never published), report in perf/raw/lighthouse-flights.json. The live file is a storm
 * map, the costliest to draw: many airports at risk, each tag at risk placed clear of the
 * others, over the calm tags of every view; --calm measures the usual day instead. The gates
 * are the site's.
 *
 * --theme=<id> measures the site with that theme kept on the device, as a
 * returning visitor who has put it on: built with VITE_THEMES_PREVIEW naming
 * it (so a theme waiting for approval, such as Snowball, can be measured
 * before it is released) into dist-theme/, each run's tab keeping the id
 * before the page's first script runs, report in
 * perf/raw/lighthouse-theme-<id>.json. The gates are the site's. CI's perf job
 * measures Snowball so, the one theme a kept device fetches a style sheet for
 * before its first paint.
 *
 * WebGL runs wherever Chrome can run it. On a machine without a GPU that is
 * SwiftShader, a software renderer, which makes every map frame much slower
 * than on real hardware; the report records which renderer was used.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { dirname, join, relative } from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import prettier from 'prettier';
import puppeteer from 'puppeteer-core';

import { writeFlightsFixture } from './flights-fixture.mjs';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const WAITLIST = process.argv.includes('--waitlist');
/** The theme kept on the device for every run (--theme=<id>), or null. */
const THEME =
  process.argv.find((arg) => arg.startsWith('--theme='))?.slice('--theme='.length) ?? null;
if (THEME !== null && !/^[a-z]+$/.test(THEME)) throw new Error(`Not a theme id: ${THEME}`);
/**
 * The face the kept theme's words are set in, as the built page carries it (index.html
 * #sl-themes), which its first script asks for where the theme is on: null for none.
 * @type {string | null}
 */
let themeFace = null;
/** The waitlist's other look: its headline in chrome lettering. */
const CHROME = WAITLIST && process.argv.includes('--chrome');
const FLIGHTS = process.argv.includes('--mode=flights');
const WAITLIST_NAME = CHROME ? 'waitlist-chrome' : 'waitlist';
/** The Kit form id the waitlist build is made with; the page never sends a signup here. */
const WAITLIST_FORM = '1234567';
const OUT_DIR = WAITLIST
  ? `dist-${WAITLIST_NAME}`
  : THEME !== null
    ? 'dist-theme'
    : FLIGHTS
      ? 'dist-flights'
      : 'dist';
const DIST = join(WEB, OUT_DIR);
const RAW_DIR = join(WEB, WAITLIST ? `perf/raw/${WAITLIST_NAME}` : 'perf/raw');
const REPORT = process.argv.includes('--live-origin')
  ? join(RAW_DIR, 'lighthouse-live.json')
  : THEME !== null
    ? join(RAW_DIR, `lighthouse-theme-${THEME}.json`)
    : FLIGHTS
      ? join(RAW_DIR, 'lighthouse-flights.json')
      : join(WEB, WAITLIST ? `perf/lighthouse-${WAITLIST_NAME}.json` : 'perf/lighthouse.json');
/** Mobile Performance the waitlist must reach: the page phones come to from a video. */
const MIN_WAITLIST_PERFORMANCE = 0.95;
const PORT = Number(process.env.PERF_PORT ?? '5104');
const RUNS = Number(process.env.PERF_RUNS ?? '3');
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;
const URL_UNDER_TEST = FLIGHTS ? `${ORIGIN}/?mode=flights` : `${ORIGIN}/`;
const CHROME_PATH = process.env.CHROME_PATH ?? chromium.executablePath();
const LIVE_ORIGIN_MODE = process.argv.includes('--live-origin');
const LIVE_PORT = Number(process.env.PERF_LIVE_PORT ?? String(PORT + 1));
/** The live root the build reads closings from: the local one, or the one its variable names. */
const LIVE_ROOT = LIVE_ORIGIN_MODE
  ? `http://127.0.0.1:${String(LIVE_PORT)}/v1/`
  : process.env.VITE_SNOWLIGHT_LIVE_ROOT || null;
/** The one request allowed to leave the site at the initial view, when the build has a live root. */
const LIVE_CLOSINGS_URL = LIVE_ROOT === null ? null : new URL('live/closings.json', LIVE_ROOT).href;

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];
const MIN_SCORE = 0.9;
const MAX_FCP_MS = 1500;
/** MapLibre's scripts, which load after first paint, gzipped at zlib's default level. */
const MAX_MAPLIBRE_GZIP_BYTES = 310_000;
/**
 * The first script (the one index.html names), gzipped at zlib's default level as the preview
 * server sends it: a FIXED budget of 28,820 B (lead ruling LR-F17.2, in place of LR-F16.5's
 * 28,900 B), never loosened without a new ruling; the 75,000-character budget stands beside it.
 * The reason: past some 28,830 B the transfer, with its some 370 B of headers, takes a 21st TCP
 * segment of 1,460 B, and Lighthouse's simulated load one round trip more before the first paint
 * (about 150 ms on mobile and 40 ms on desktop, LOOK-R11-B1), so the budget sits just under that
 * line and no gate passes while Schools pays it. Origin was 28,780 B and FL-2 28,701 B when it was
 * set; the perf line shows the spare bytes.
 */
const MAX_FIRST_SCRIPT_GZIP_BYTES = 28_820;
/** A name only MapLibre's shared module defines: each file containing it is a copy. */
const SHARED_MODULE_MARKER = 'REGISTERED_PROTOCOLS';

const CHROME_FLAGS = process.env.PERF_CHROME_FLAGS?.split(' ') ?? [
  '--headless=new',
  '--no-sandbox',
  '--no-first-run',
  '--disable-extensions',
  // Chrome only runs WebGL on SwiftShader when asked to; without it the map would not render at all.
  '--enable-unsafe-swiftshader',
];

/**
 * Flags that keep Chrome's own background work out of the measurement, the
 * ones Lighthouse's launcher passes by default.
 */
const QUIET_CHROME_FLAGS = [
  '--disable-features=Translate,OptimizationHints,MediaRouter,DialMediaRouteProvider,InterestFeedContentSuggestions,CertificateTransparencyComponentUpdater,AutofillServerCommunication,PrivacySandboxSettings4,RenderDocument',
  '--disable-component-extensions-with-background-pages',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-client-side-phishing-detection',
  '--disable-sync',
  '--metrics-recording-only',
  '--disable-default-apps',
  '--mute-audio',
  '--no-default-browser-check',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
  '--disable-ipc-flooding-protection',
  '--password-store=basic',
  '--use-mock-keychain',
  '--disable-hang-monitor',
  '--disable-prompt-on-repost',
  '--disable-domain-reliability',
];

/** @param {number[]} values */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? NaN)
    : ((sorted[middle - 1] ?? NaN) + (sorted[middle] ?? NaN)) / 2;
}

/** @param {string} command @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: WEB, stdio: 'inherit', env });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

async function startPreview() {
  const vite = join(WEB, 'node_modules/vite/bin/vite.js');
  const server = spawn(
    process.execPath,
    [
      vite,
      'preview',
      '--outDir',
      OUT_DIR,
      '--host',
      '127.0.0.1',
      '--port',
      String(PORT),
      '--strictPort',
    ],
    { cwd: WEB, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  server.stdout.on('data', (chunk) => (output += String(chunk)));
  server.stderr.on('data', (chunk) => (output += String(chunk)));
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`vite preview exited:\n${output}`);
    try {
      const response = await globalThis.fetch(URL_UNDER_TEST);
      if (response.ok) return server;
    } catch {
      // Not listening yet.
    }
    await sleep(200);
  }
  server.kill();
  throw new Error(`vite preview did not start on ${ORIGIN}:\n${output}`);
}

/**
 * A live root on this machine, as the live host is to be: live/closings.json
 * under /v1/, CORS for the site alone, a 15-second cache time. Its file names
 * no school today, so nothing is lit and the update line shows "Live".
 */
async function startLiveOrigin() {
  const generatedAt = new Date(Date.now() - 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const body = JSON.stringify({
    schema_version: 1,
    generated_at: generatedAt,
    directory: { generated_on: '2026-09-25', schools: 1, districts: 1 },
    days: [],
  });
  /** @type {string[]} */
  const reads = [];
  const server = createServer((request, response) => {
    const headers = { 'Access-Control-Allow-Origin': ORIGIN, Vary: 'Origin' };
    reads.push(request.url ?? '');
    if (request.url !== '/v1/live/closings.json') {
      response.writeHead(404, headers).end();
      return;
    }
    response
      .writeHead(200, {
        ...headers,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=15',
      })
      .end(body);
  });
  await new Promise((resolve) => server.listen(LIVE_PORT, '127.0.0.1', () => resolve(undefined)));
  return { server, reads };
}

/**
 * Starts Chrome with a fresh profile and remote debugging on a free port, for
 * Lighthouse to drive. Chrome prints the port it chose on stderr.
 */
async function launchChrome() {
  const profile = await mkdtemp(join(os.tmpdir(), 'snowlight-perf-'));
  const chrome = spawn(
    CHROME_PATH,
    [
      ...CHROME_FLAGS,
      ...QUIET_CHROME_FLAGS,
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const exited = new Promise((resolve) => chrome.once('exit', resolve));
  const kill = async () => {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      chrome.kill();
      await exited;
    }
    // A tab that hangs can outlive its browser and would keep this pipe, and so this script, open.
    chrome.stderr.destroy();
    // Chrome's helper processes can still be writing to the profile for a moment after the
    // browser exits (ENOTEMPTY in CI run 36455905517), so the removal tries again as they finish.
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  let stderr = '';
  try {
    /** @type {number} */
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Chrome did not open a debugging port:\n${stderr}`));
      }, 30_000);
      chrome.stderr.on('data', (chunk) => {
        stderr += String(chunk);
        const match = /DevTools listening on ws:\/\/[^:]+:(\d+)\//.exec(stderr);
        if (match !== null) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
      chrome.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited (${String(code)}) before it was ready:\n${stderr}`));
      });
    });
    const running = () => chrome.exitCode === null && chrome.signalCode === null;
    return { port, kill, running, said: () => stderr };
  } catch (error) {
    await kill();
    throw error;
  }
}

/**
 * A run that measured nothing: the tab never answered the navigation, though Chrome was still
 * running and the server answered. Chrome answers Page.navigate once the document has begun to
 * arrive, so no code of the page had run.
 */
class TabNeverAnswered extends Error {}

/**
 * @param {import('lighthouse').Config | undefined} config
 * @param {Record<string, unknown>} settings
 */
async function audit(config, settings) {
  const chrome = await launchChrome();
  const startedAt = Date.now();
  // Lighthouse leaves its navigation unwatched while it waits for the page to load, so the failure
  // of a navigation can come up as an unhandled rejection: before Lighthouse's own answer, or just
  // after it has handed over a report without a page. Either way it is the run's failure.
  /** @type {unknown} */
  let failure = null;
  /** @type {PromiseWithResolvers<never>} */
  const lost = Promise.withResolvers();
  const unwatched = (/** @type {unknown} */ error) => {
    failure ??= error;
    lost.reject(error);
  };
  process.on('unhandledRejection', unwatched);
  /** @type {import('lighthouse').Result | null} */
  let lhr = null;
  try {
    const page = THEME === null ? undefined : await tabWithTheme(chrome.port, THEME);
    const running = lighthouse(
      URL_UNDER_TEST,
      { port: chrome.port, output: 'json', logLevel: 'error', ...settings },
      config,
      page,
    );
    const result = await Promise.race([running, lost.promise]);
    // Lighthouse closes a tab it opened itself; this one is ours to close. A navigation that was
    // never answered has failed before this: it ends as Lighthouse lets go of the tab.
    await Promise.race([page?.close(), lost.promise]);
    if (result === undefined) throw new Error('Lighthouse returned no result');
    lhr = result.lhr;
  } catch (error) {
    failure ??= error;
    // A Chrome that has just died takes a moment to say so.
    await sleep(1000);
  }
  const alive = chrome.running();
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  await chrome.kill();
  process.off('unhandledRejection', unwatched);
  if (failure === null && lhr !== null) return lhr;

  const serves = await serverAnswers();
  process.stderr.write(
    `The run failed after ${String(seconds)} s: Chrome ${alive ? 'was still running' : 'had ended'}, ` +
      `and the server ${serves ? 'answers' : 'does not answer'}. Chrome's own messages:\n${chrome.said()}\n`,
  );
  if (navigationClosed(failure) && alive && serves) {
    throw new TabNeverAnswered(`the tab never answered the navigation in ${String(seconds)} s`);
  }
  throw failure;
}

/**
 * Whether the run ended with its navigation unanswered. On GitHub's machines that happened in 5 of
 * some 11,700 runs up to December 26, 2026, on the site and on the waitlist, mobile and desktop; what
 * held them is not known. Lighthouse then runs out its own timeouts one after the other and lets go
 * of the tab, which ends the navigation: after 632 s in CI run 46575537659 (the waitlist's desktop
 * #1) and 663 s in 51673088569 (the site's desktop #2).
 *
 * @param {unknown} error
 */
function navigationClosed(error) {
  return (
    error instanceof Error &&
    'protocolMethod' in error &&
    error.protocolMethod === 'Page.navigate' &&
    error.message.includes('Target closed')
  );
}

/** Whether the preview server answers the page's address now. */
async function serverAnswers() {
  try {
    const signal = globalThis.AbortSignal.timeout(5000);
    return (await globalThis.fetch(URL_UNDER_TEST, { signal })).ok;
  } catch {
    return false;
  }
}

/**
 * A tab for Lighthouse in the browser at `port`, opened the way Lighthouse opens its own, with theme
 * `id` kept on the site as the page keeps it (src/theme/engine.ts). It is written as the page
 * arrives, before any script of the page runs, so a run opens the site once, in the tab Lighthouse
 * watches, and a navigation never answered there is the one navigationClosed knows. (Until CI run
 * 52014481586 a second tab wrote it from robots.txt, and there that tab did not load it in 30 s.)
 *
 * @param {number} port
 * @param {string} id
 */
async function tabWithTheme(port, id) {
  const browser = await puppeteer.connect({
    browserURL: `http://127.0.0.1:${String(port)}`,
    defaultViewport: null,
  });
  const page = await browser.newPage();
  // A string, as the scripts' tsconfig has no DOM types. Lighthouse's blank page comes first, and
  // has no storage to write to.
  await page.evaluateOnNewDocument(
    `if (origin === ${JSON.stringify(ORIGIN)}) ` +
      `localStorage.setItem('snowlight:theme', ${JSON.stringify(JSON.stringify({ id }))});`,
  );
  return page;
}

/**
 * Whether the run never got the page's document: Chrome aborted the navigation
 * before the page arrived (CI run 47999586191, the chrome waitlist's desktop #3,
 * with every score 0 and every timing NaN). Such a run measured nothing, so it is
 * taken again once; the retakes have a gate of their own.
 *
 * @param {import('lighthouse').Result} lhr
 */
function pageNeverLoaded(lhr) {
  const error = lhr.runtimeError;
  return (
    error !== undefined &&
    error.code === 'FAILED_DOCUMENT_REQUEST' &&
    error.message.includes('net::ERR_ABORTED')
  );
}

/** @param {import('lighthouse').Result} lhr */
function summarize(lhr) {
  /** @param {string} id */
  const numeric = (id) => lhr.audits[id]?.numericValue ?? NaN;
  /** @type {Record<string, number>} */
  const scores = {};
  for (const id of CATEGORIES) scores[id] = Math.round((lhr.categories[id]?.score ?? 0) * 100);

  const consoleAudit = lhr.audits['errors-in-console'];
  const consoleItems =
    /** @type {{ items?: Array<{ description?: string, source?: string }> } | undefined} */ (
      consoleAudit?.details
    )?.items ?? [];
  const requests =
    /** @type {{ items?: Array<{ url?: string }> } | undefined} */ (
      lhr.audits['network-requests']?.details
    )?.items ?? [];
  // Blob URLs the page made itself (MapLibre's workers start from one) carry the site's origin.
  const offSite = requests
    .map((item) => item.url ?? '')
    .filter(
      (url) =>
        url !== '' &&
        !url.startsWith(`${ORIGIN}/`) &&
        !url.startsWith(`blob:${ORIGIN}/`) &&
        !url.startsWith('data:'),
    );
  // The live root's closings file, and nothing else there, may be read.
  const liveReads = offSite.filter((url) => url === LIVE_CLOSINGS_URL);
  const foreign = offSite.filter((url) => url !== LIVE_CLOSINGS_URL);
  const scripts = [
    ...new Set(
      requests
        .map((item) => item.url ?? '')
        .filter((url) => url.startsWith(`${ORIGIN}/assets/`) && url.endsWith('.js'))
        .map((url) => url.slice(ORIGIN.length + 1)),
    ),
  ].sort();
  // Where the kept theme has a face of its own, the page asked for it: the theme was on.
  const themeOn =
    themeFace === null || requests.some((item) => item.url === `${ORIGIN}${themeFace}`);

  return {
    themeOn,
    scores,
    fcpMs: Math.round(numeric('first-contentful-paint')),
    lcpMs: Math.round(numeric('largest-contentful-paint')),
    speedIndexMs: Math.round(numeric('speed-index')),
    tbtMs: Math.round(numeric('total-blocking-time')),
    cls: numeric('cumulative-layout-shift'),
    consoleErrors: consoleItems.map((item) => item.description ?? item.source ?? 'error'),
    foreignRequests: foreign,
    liveReads: liveReads.length,
    requests: requests.length,
    scripts,
    benchmarkIndex: lhr.environment.benchmarkIndex,
    warnings: lhr.runWarnings,
  };
}

/** @param {ReturnType<typeof summarize>[]} runs */
function medians(runs) {
  /** @type {Record<string, number>} */
  const scores = {};
  for (const id of CATEGORIES) scores[id] = median(runs.map((r) => r.scores[id] ?? 0));
  return {
    scores,
    fcpMs: median(runs.map((r) => r.fcpMs)),
    lcpMs: median(runs.map((r) => r.lcpMs)),
    speedIndexMs: median(runs.map((r) => r.speedIndexMs)),
    tbtMs: median(runs.map((r) => r.tbtMs)),
    cls: median(runs.map((r) => r.cls)),
  };
}

async function lighthouseVersion() {
  /** @type {unknown} */
  const parsed = JSON.parse(
    await readFile(join(WEB, 'node_modules/lighthouse/package.json'), 'utf8'),
  );
  return /** @type {{ version: string }} */ (parsed).version;
}

/** Runs in the page (the scripts' tsconfig has no DOM types, hence a string). */
const RENDERER_SCRIPT = `(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (gl === null) return 'no WebGL2';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL));
})()`;

/**
 * The WebGL renderer this Chrome uses with these flags, e.g. SwiftShader when
 * the machine has no GPU. Recorded so frame costs can be read in context.
 */
async function webglRenderer() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    args: CHROME_FLAGS.filter((flag) => flag !== '--headless=new'),
  });
  try {
    const page = await browser.newPage();
    /** @type {unknown} */
    const renderer = await page.evaluate(RENDERER_SCRIPT);
    return String(renderer);
  } finally {
    await browser.close();
  }
}

function chromeVersion() {
  const result = spawnSync(CHROME_PATH, ['--version'], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : 'unknown';
}

/**
 * The script index.html names, read from dist/: its path, its length in characters and its size
 * gzipped at zlib's default level, as a static host serves it; null when index.html names none.
 */
async function firstScript() {
  const html = await readFile(join(DIST, 'index.html'), 'utf8');
  const path = /<script type="module"[^>]+src="\/([^"]+)"/.exec(html)?.[1];
  if (path === undefined) return null;
  const code = await readFile(join(DIST, path));
  return { path, chars: code.toString('utf8').length, gzipBytes: gzipSync(code).length };
}

/**
 * The scripts loaded after first paint, read from dist/: every script
 * requested except the one index.html names. Sizes are gzipped at zlib's
 * default level, as a static host serves them.
 * @param {string[]} scripts paths under the site root, e.g. assets/basemap-XXXX.js
 */
async function lazyScripts(scripts) {
  const html = await readFile(join(DIST, 'index.html'), 'utf8');
  const entries = [...html.matchAll(/<script[^>]+src="\/([^"]+)"/g)].map((match) => match[1]);
  const files = [];
  for (const path of scripts) {
    if (entries.includes(path)) continue;
    const code = await readFile(join(DIST, path));
    files.push({
      path,
      bytes: code.length,
      gzipBytes: gzipSync(code).length,
      maplibre: path.startsWith('assets/maplibre'),
      sharedModule: code.includes(SHARED_MODULE_MARKER),
    });
  }
  const maplibre = files.filter((file) => file.maplibre);
  return {
    files,
    maplibreFiles: maplibre.length,
    maplibreGzipBytes: maplibre.reduce((sum, file) => sum + file.gzipBytes, 0),
    sharedModuleCopies: files.filter((file) => file.sharedModule).length,
  };
}

async function main() {
  if (!existsSync(CHROME_PATH)) throw new Error(`No Chrome at ${CHROME_PATH}; set CHROME_PATH`);
  if (LIVE_ORIGIN_MODE) {
    // The page's build reads the variables Vite sees as it builds.
    process.env.VITE_SNOWLIGHT_LIVE_ROOT = LIVE_ROOT ?? '';
    process.env.VITE_SNOWLIGHT_LIVE_LOOPBACK = '1';
  }
  if (!process.argv.includes('--skip-build')) {
    run(process.execPath, ['scripts/build-geo.mjs', '--check']);
    if (WAITLIST) {
      run(
        process.execPath,
        [join(WEB, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', OUT_DIR, '--emptyOutDir'],
        {
          ...process.env,
          VITE_WAITLIST_KIT_FORM: WAITLIST_FORM,
          VITE_WAITLIST_HEADLINE: CHROME ? 'chrome' : 'text',
        },
      );
    } else if (THEME !== null) {
      run(
        process.execPath,
        [join(WEB, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', OUT_DIR, '--emptyOutDir'],
        { ...process.env, VITE_THEMES_PREVIEW: THEME },
      );
    } else if (FLIGHTS) {
      // Flights shown whatever tools/flights-switch.ts says: this run measures the Flights mode.
      run(
        process.execPath,
        [join(WEB, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', OUT_DIR, '--emptyOutDir'],
        { ...process.env, VITE_FLIGHTS: 'on' },
      );
    } else {
      run('npm', ['run', 'build']);
    }
  }
  if (FLIGHTS) await writeFlightsFixture(DIST, { calm: process.argv.includes('--calm') });
  await mkdir(RAW_DIR, { recursive: true });
  if (THEME !== null) {
    const html = await readFile(join(DIST, 'index.html'), 'utf8');
    const block = /<script type="application\/json" id="sl-themes">([\s\S]*?)<\/script>/.exec(html);
    /** @type {Record<string, { font?: string }>} */
    const carried = JSON.parse(block?.[1] ?? '{}');
    const kept = carried[THEME];
    if (kept === undefined) throw new Error(`The build does not carry the theme ${THEME}`);
    themeFace = kept.font ?? null;
  }

  const liveOrigin = LIVE_ORIGIN_MODE ? await startLiveOrigin() : null;
  const server = await startPreview();
  /** @type {Record<string, ReturnType<typeof summarize>[]>} */
  const results = { mobile: [], desktop: [], devtools4g: [] };
  /** @type {string[]} The runs taken again because the page never loaded, with Lighthouse's reason. */
  const retaken = [];
  try {
    const plans = [
      ...Array.from({ length: RUNS }, () => ({
        preset: 'mobile',
        config: undefined,
        settings: {},
      })),
      ...Array.from({ length: RUNS }, () => ({
        preset: 'desktop',
        config: desktopConfig,
        settings: {},
      })),
      { preset: 'devtools4g', config: undefined, settings: { throttlingMethod: 'devtools' } },
    ];
    for (const plan of plans) {
      const runs = results[plan.preset] ?? [];
      const name = `${plan.preset}-${String(runs.length + 1)}`;
      let lhr = await audit(plan.config, plan.settings).catch((/** @type {unknown} */ error) => {
        if (error instanceof TabNeverAnswered) return error;
        throw error;
      });
      if (lhr instanceof TabNeverAnswered || pageNeverLoaded(lhr)) {
        const silent = lhr instanceof TabNeverAnswered;
        const reason = silent ? lhr.message : (lhr.runtimeError?.message ?? '');
        await writeFile(
          join(RAW_DIR, `${name}-not-loaded.json`),
          JSON.stringify(silent ? { reason } : lhr),
        );
        retaken.push(`${name}: ${reason}`);
        process.stdout.write(
          `${plan.preset} #${String(runs.length + 1)}: the page never loaded (${reason}); taking the run again\n`,
        );
        lhr = await audit(plan.config, plan.settings);
      }
      await writeFile(join(RAW_DIR, `${name}.json`), JSON.stringify(lhr));
      const summary = summarize(lhr);
      runs.push(summary);
      process.stdout.write(
        `${plan.preset} #${String(runs.length)}: ${CATEGORIES.map((id) => `${id} ${String(summary.scores[id])}`).join(', ')}; ` +
          `FCP ${String(summary.fcpMs)} ms, LCP ${String(summary.lcpMs)} ms, TBT ${String(summary.tbtMs)} ms, ` +
          `SI ${String(summary.speedIndexMs)} ms, CLS ${String(summary.cls)}\n`,
      );
    }
  } finally {
    server.kill();
    liveOrigin?.server.close();
  }

  const mobile = medians(results.mobile ?? []);
  const desktop = medians(results.desktop ?? []);
  const devtools = results.devtools4g?.[0];
  const allRuns = Object.values(results).flat();

  /** @type {{ gate: string, value: number | string, limit: string, pass: boolean }[]} */
  const gates = [];
  for (const [preset, summary] of /** @type {const} */ ([
    ['mobile', mobile],
    ['desktop', desktop],
  ])) {
    for (const id of CATEGORIES) {
      const value = summary.scores[id] ?? 0;
      const min =
        WAITLIST && preset === 'mobile' && id === 'performance'
          ? MIN_WAITLIST_PERFORMANCE
          : MIN_SCORE;
      gates.push({
        gate: `${preset} ${id}`,
        value,
        limit: `>= ${String(Math.round(min * 100))}`,
        pass: value >= min * 100,
      });
    }
  }
  gates.push({
    gate: 'mobile FCP (simulated slow 4G, median)',
    value: mobile.fcpMs,
    limit: `< ${String(MAX_FCP_MS)} ms`,
    pass: mobile.fcpMs < MAX_FCP_MS,
  });
  gates.push({
    gate: 'mobile FCP (applied devtools 4G)',
    value: devtools?.fcpMs ?? NaN,
    limit: `< ${String(MAX_FCP_MS)} ms`,
    pass: devtools !== undefined && devtools.fcpMs < MAX_FCP_MS,
  });
  gates.push({
    gate: 'runs taken again because the page never loaded',
    value: retaken.length,
    limit: '<= 1',
    pass: retaken.length <= 1,
  });
  const worstCls = Math.max(...allRuns.map((r) => r.cls));
  gates.push({ gate: 'CLS, every run', value: worstCls, limit: '0', pass: worstCls === 0 });
  const consoleErrors = allRuns.flatMap((r) => r.consoleErrors);
  gates.push({
    gate: 'console errors, every run',
    value: consoleErrors.length,
    limit: '0',
    pass: consoleErrors.length === 0,
  });
  const foreign = [...new Set(allRuns.flatMap((r) => r.foreignRequests))];
  gates.push({
    gate: 'requests leaving the site at the initial view',
    value: foreign.length,
    limit: '0',
    pass: foreign.length === 0,
  });
  if (LIVE_CLOSINGS_URL !== null) {
    // Each run reads the live root's closings file once at the initial view, and no more.
    const reads = allRuns.map((r) => r.liveReads);
    gates.push({
      gate: `reads of ${LIVE_CLOSINGS_URL} at the initial view, each run`,
      value: reads.join(' '),
      limit: '1',
      pass: reads.every((count) => count === 1),
    });
  }
  const scripts = [...new Set(allRuns.flatMap((r) => r.scripts))];
  const lazy = await lazyScripts(scripts);
  if (WAITLIST) {
    gates.push({
      gate: 'script files loaded behind the waitlist',
      value: scripts.length,
      limit: '0',
      pass: scripts.length === 0,
    });
  } else {
    const first = await firstScript();
    const gzip = first?.gzipBytes ?? Infinity;
    gates.push({
      gate: 'the first script, gzipped',
      value:
        first === null
          ? 'none'
          : `${String(gzip)} B (${String(MAX_FIRST_SCRIPT_GZIP_BYTES - gzip)} B to spare; ${String(first.chars)} chars)`,
      limit: `<= ${String(MAX_FIRST_SCRIPT_GZIP_BYTES)} B`,
      pass: gzip <= MAX_FIRST_SCRIPT_GZIP_BYTES,
    });
    gates.push({
      gate: "MapLibre's scripts, gzipped",
      value: lazy.maplibreGzipBytes,
      limit: `<= ${String(MAX_MAPLIBRE_GZIP_BYTES)} B`,
      pass: lazy.maplibreFiles > 0 && lazy.maplibreGzipBytes <= MAX_MAPLIBRE_GZIP_BYTES,
    });
    gates.push({
      gate: "copies of MapLibre's shared module downloaded",
      value: lazy.sharedModuleCopies,
      limit: '1',
      pass: lazy.sharedModuleCopies === 1,
    });
  }

  if (THEME !== null && themeFace !== null) {
    const on = allRuns.filter((r) => r.themeOn).length;
    gates.push({
      gate: `runs in ${THEME}, its face asked for`,
      value: `${String(on)} of ${String(allRuns.length)}`,
      limit: 'every run',
      pass: on === allRuns.length,
    });
  }

  const pass = gates.every((g) => g.pass);
  const report = {
    generatedAt: new Date().toISOString(),
    url: URL_UNDER_TEST,
    environment: {
      lighthouse: await lighthouseVersion(),
      chrome: chromeVersion(),
      chromeFlags: CHROME_FLAGS,
      webglRenderer: await webglRenderer(),
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      benchmarkIndex: median(allRuns.map((r) => r.benchmarkIndex)),
      runsPerPreset: RUNS,
    },
    presets: {
      mobile: { throttling: 'simulated slow 4G, 4x CPU', median: mobile, runs: results.mobile },
      desktop: { throttling: 'simulated desktop dense 4G', median: desktop, runs: results.desktop },
      devtools4g: { throttling: 'applied (devtools) slow 4G, 4x CPU', runs: results.devtools4g },
    },
    retaken,
    consoleErrors,
    foreignRequests: foreign,
    liveRoot: LIVE_ROOT,
    lazyScripts: lazy,
    gates,
    pass,
  };
  // Formatted as "npm run format" would, so the committed report passes format:check.
  const prettierConfig = (await prettier.resolveConfig(REPORT)) ?? {};
  await writeFile(
    REPORT,
    await prettier.format(JSON.stringify(report), { ...prettierConfig, filepath: REPORT }),
  );

  for (const g of gates) {
    process.stdout.write(
      `${g.pass ? 'pass' : 'FAIL'}  ${g.gate}: ${String(g.value)} (${g.limit})\n`,
    );
  }
  process.stdout.write(
    `perf: wrote ${relative(WEB, REPORT)}, ${pass ? 'all gates pass' : 'gate failed'}\n`,
  );
  if (!pass) process.exitCode = 1;
}

await main();

/**
 * What the service worker caches and how, in one place for both sides:
 * the build (vite.config.ts passes `pwaOptions()` to VitePWA and adds
 * `pwaHead()`) and the page (register.ts and data.ts read the same names).
 *
 * - The app shell (index.html, scripts, styles, the Latin fonts, the bundled
 *   US lines) is precached at install.
 * - Files under data/ that change during the day, live/ first among them, are
 *   served stale-while-revalidate: the last copy at once, then the network
 *   copy into the cache, and the page told when it differs.
 * - A build that reads live/closings.json from a live root of its own
 *   (liveRootOf, VITE_SNOWLIGHT_LIVE_ROOT) serves that one file network-first:
 *   the network's copy while it answers within LIVE_TIMEOUT_SECONDS, the last
 *   copy only when it does not, in the same cache as the data files. A build
 *   that names a second root as well (VITE_SNOWLIGHT_LIVE_FALLBACK, read only
 *   when the first does not answer: data/live-roots.ts) serves that root's
 *   closings file the same way, and marks the copy it gives in place of an
 *   answer from either (markKept), so the page can tell it is not one.
 * - The school directory, the search index and finished storm replays change
 *   rarely; they are cache-first and expire after a week.
 * - A data file the page or its search worker reads before the first worker
 *   takes the page over goes into the cache its route uses as it is read
 *   (keep.ts), so the worker never downloads it again. The worker's limits
 *   cover only what it has cached or served itself, so the page drops the
 *   copies of hashed files its build no longer ships (data.ts dropOldData).
 * - OpenFreeMap tiles (zoom 7 and up) keep a small cache of recent tiles: only
 *   answers that are tiles (onlyTiles), and never for a request that asks to
 *   go past the cache. A cache an earlier build kept and this one does not is
 *   deleted as this build's worker takes over (RETIRED_CACHES).
 * - Files read in byte ranges (the school vector tiles, *.pmtiles) are never
 *   cached, and any request for part of a file goes to the network as it is:
 *   a cache holds whole files, and a whole file is the wrong answer to a
 *   range request.
 * - schools/edition.json, which names the deployed directory, and files.json,
 *   which lists the deployed data files (tools/data-files.ts), are in no route:
 *   the page never reads them, and a reader that did must get the deployed
 *   file, never a copy a cache kept (NETWORK_ONLY_DATA).
 * - The US mask (geo/us-mask.<hash>.pmtiles) is a .pmtiles file too, but read
 *   whole, once, by the page, when someone heads for the streets
 *   (src/map/basemap/mask/feed.ts): not precached, so a visit that never
 *   leaves the national view never downloads it, and in no route, so it goes
 *   to the network (and the browser's cache) as it is.
 *
 * The manifest is a static file, public/manifest.webmanifest, written with the
 * icons by scripts/build-icons.mjs from src/copy.ts. Its URLs are relative to
 * where pwaHead() links it, <base>manifest.webmanifest, so one file serves any
 * base. Registration is the page's job (register.ts), after load, so the
 * build injects no script.
 *
 * This module imports nothing at run time, so Vite's config loader and the
 * page can both load it, and the page's bundle keeps only what it uses.
 */

import type { HtmlTagDescriptor, Plugin } from 'vite';
import type { VitePWAOptions } from 'vite-plugin-pwa';

export const SW_FILE = 'sw.js';
export const MANIFEST_FILE = 'manifest.webmanifest';
/** Where the pipeline's files are published, under the site base. */
export const DATA_DIR = 'data/';
/** The OpenFreeMap host (src/map/basemap/openfreemap.ts). */
export const TILE_ORIGIN = 'https://tiles.openfreemap.org';

/**
 * Where a live root keeps the closings file, as data/ does: PUBLISHED_PATHS.closings
 * (src/types/generated), which this module, importing nothing, cannot name (a test holds them equal).
 */
export const LIVE_CLOSINGS_PATH = 'live/closings.json';

/** Hosts a live root may name over plain http, in a build that allows it: this machine. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The live root a build names (VITE_SNOWLIGHT_LIVE_ROOT), as an absolute URL
 * ending in a slash, or null when it names none or one that cannot serve the
 * page: anything but https, a path that is not a folder, or one with a query,
 * a fragment or credentials. Plain http on this machine only when `loopback`
 * (VITE_SNOWLIGHT_LIVE_LOOPBACK, which only the e2e's build sets).
 */
export function liveRootOf(value: string | null | undefined, loopback = false): string | null {
  if (value === null || value === undefined || value === '') return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const secure =
    url.protocol === 'https:' ||
    (loopback && url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  const plain = url.search === '' && url.hash === '' && url.username === '' && url.password === '';
  return secure && plain && url.pathname.endsWith('/') ? url.href : null;
}

/** The build's variable naming the live root; unset or empty, the page reads its own data/. */
export const LIVE_ROOT_ENV = 'VITE_SNOWLIGHT_LIVE_ROOT';

/** The build's variable that, as "1", lets a live root be plain http on this machine (e2e only). */
export const LIVE_LOOPBACK_ENV = 'VITE_SNOWLIGHT_LIVE_LOOPBACK';

/**
 * The build's variable naming a second live root, on the site's own domain, that serves the
 * same files: read only when the first does not answer (data/live-roots.ts).
 */
export const LIVE_FALLBACK_ENV = 'VITE_SNOWLIGHT_LIVE_FALLBACK';

/**
 * The live root a build's variables name, checked (liveRootOf): null when
 * VITE_SNOWLIGHT_LIVE_ROOT is unset or empty. One set to anything liveRootOf
 * refuses throws, so a mistyped root fails the build rather than turning live
 * reads off without a word.
 */
export function checkedLiveRoot(env: Readonly<Record<string, unknown>> | undefined): string | null {
  const value = env?.[LIVE_ROOT_ENV];
  if (value === undefined || value === null || value === '') return null;
  const root =
    typeof value === 'string' ? liveRootOf(value, env?.[LIVE_LOOPBACK_ENV] === '1') : null;
  if (root === null) {
    throw new Error(
      `${LIVE_ROOT_ENV} must be an https URL of a folder, ending in "/", with no query, fragment or credentials; got ${JSON.stringify(value)}`,
    );
  }
  return root;
}

/**
 * The second live root a build's variables name, checked as the first is
 * (liveRootOf): null when VITE_SNOWLIGHT_LIVE_FALLBACK is unset or empty, or
 * when the build names no first root (it is only a second one). One set to
 * anything liveRootOf refuses, or to the first root itself, throws.
 */
export function checkedLiveFallback(
  env: Readonly<Record<string, unknown>> | undefined,
): string | null {
  const root = checkedLiveRoot(env);
  const value = env?.[LIVE_FALLBACK_ENV];
  if (root === null || value === undefined || value === null || value === '') return null;
  const fallback =
    typeof value === 'string' ? liveRootOf(value, env?.[LIVE_LOOPBACK_ENV] === '1') : null;
  if (fallback === null || fallback === root) {
    throw new Error(
      `${LIVE_FALLBACK_ENV} must be an https URL of a folder, ending in "/", with no query, fragment or credentials, other than ${LIVE_ROOT_ENV}; got ${JSON.stringify(value)}`,
    );
  }
  return fallback;
}

/**
 * The header the worker adds to a live closings file it gives from its cache
 * in place of the network's answer (markKept), which the page reads as no
 * answer from that root (data/live-roots.ts).
 */
export const KEPT_HEADER = 'x-snowlight-kept';

/** Runtime cache names. The precache is Workbox's own. */
export const CACHE_NAMES = Object.freeze({
  data: 'snowlight-data-v1',
  staticData: 'snowlight-static-data-v1',
  assets: 'snowlight-assets-v1',
  tileJson: 'snowlight-tilejson-v1',
  tiles: 'snowlight-tiles-v2',
});

const DAY_SECONDS = 86_400;

/**
 * Bounds on each runtime cache. The data cache keeps its last copies for as
 * long as it takes. The tile cache is for the last place looked at, offline:
 * 32 tiles is about one desktop screen at zoom 7 and up. OpenFreeMap tiles
 * over seven US cities averaged 146 KB decoded (112 tiles, zooms 7 to 14,
 * September 2026), so it holds about 5 MB; the HTTP cache serves revisits
 * online.
 */
export const CACHE_LIMITS = Object.freeze({
  data: { maxEntries: 64 },
  staticData: { maxEntries: 32, maxAgeSeconds: 7 * DAY_SECONDS },
  assets: { maxEntries: 32, maxAgeSeconds: 30 * DAY_SECONDS },
  tileJson: { maxEntries: 2, maxAgeSeconds: 7 * DAY_SECONDS },
  tiles: { maxEntries: 32, maxAgeSeconds: 7 * DAY_SECONDS },
});

/**
 * Caches earlier builds kept that this one does not use: deleted as this
 * build's worker takes over (retireCachesScript). snowlight-tiles-v1 kept any
 * 200 that was not text, so a network's block page sent as a tile could stay
 * in it for a week.
 */
export const RETIRED_CACHES: readonly string[] = Object.freeze(['snowlight-tiles-v1']);

/** The script the worker imports that deletes RETIRED_CACHES (pwaHead writes it). */
export const RETIRE_FILE = 'sw-retire.js';

/**
 * The script the worker imports that opens a newer version, installed and
 * waiting, as a page is opened (freshPageScript; pwaHead writes it).
 */
export const FRESH_FILE = 'sw-fresh.js';

/**
 * The least time between two switches one worker asks for (freshPageScript),
 * so a newer version that never takes over cannot keep a page reloading.
 */
export const FRESH_SWITCH_GAP_MS = 10_000;

/**
 * The script the worker imports that shows notifications and opens a tapped
 * one's school (src/pwa/push.ts, docs/notify.md), bundled by
 * tools/push-worker.ts. It is precached too, so its revision is in the worker
 * and a new version of it updates the worker.
 */
export const PUSH_FILE = 'sw-push.js';

/**
 * The icon set's version, in the address of every icon the page, the
 * manifest and the worker name (scripts/build-icons.mjs writes the files;
 * docs/live.md, "The logo and the icons"). A redrawn logo bumps it, so every
 * address is new and no cache answers with the earlier picture. The names
 * below are written out whole, not built from it, so the page's first script
 * carries nothing more for them; a test holds each to this version.
 */
export const ICON_SET = 'v2';

/**
 * The tab icons index.html and privacy.html link, in the order they link
 * them: 16 and 32 real pixels, each drawn for its size, and the app icon's
 * tile at 48. The 32 goes last, for a browser that ignores `sizes`.
 */
export const FAVICONS: readonly string[] = Object.freeze([
  'favicon-16.v2.png',
  'favicon-48.v2.png',
  'favicon-32.v2.png',
]);

/** The icon a notification shows, under the site base. */
export const NOTIFY_ICON = 'icons/icon-192.v2.png';

/** The source of RETIRE_FILE: on the worker's activate, it deletes `names`. */
export function retireCachesScript(names: readonly string[] = RETIRED_CACHES): string {
  return `// Deletes the caches earlier builds kept that this one does not (src/pwa/config.ts).
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all(${JSON.stringify(names)}.map((name) => caches.delete(name))));
});
`;
}

/** How long the page the worker answers with waits for the newer version before it reloads. */
export const FRESH_WAIT_MS = 3_000;

/** The device's kept theme (src/theme/event.ts THEME_STORAGE_KEY; a test holds them equal). */
export const FRESH_THEME_KEY = 'snowlight:theme';

/**
 * The background of each released theme with a light scheme (src/theme/themes.ts; a test holds
 * them equal), for FRESH_PAGE: every other theme's is near black, as the page's own is.
 */
export const FRESH_LIGHT_BACKGROUNDS: Readonly<Record<string, string>> = Object.freeze({
  daylight: '#e9ecef',
});

/**
 * What the worker answers a page with as it switches (freshPageScript): a blank page in the
 * site's background (the kept theme's, where that is light) that reloads once the newer version
 * has taken over and claimed it, and at once when it already has; or after FRESH_WAIT_MS
 * whatever happened. The old worker cannot simply answer with a reload: while it is busy with
 * requests an open page made, the newer version takes over only once it is idle, so the reload
 * could still reach the old one. It reloads at most once. Its icon is an empty one: with none
 * named, the browser asks the site for /favicon.ico, which starts the old worker again just as
 * the newer version is about to take over, and the page then waits out FRESH_WAIT_MS and is
 * answered by the old worker once more.
 */
export const FRESH_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Snowlight</title><link rel="icon" href="data:,"><meta name="theme-color" content="#000000"><meta name="color-scheme" content="dark"><style>html{background:#000}</style><script>
(function () {
  try {
    var kept = JSON.parse(localStorage.getItem(${JSON.stringify(FRESH_THEME_KEY)}) || 'null');
    var light = ${JSON.stringify(FRESH_LIGHT_BACKGROUNDS)};
    if (kept && Object.prototype.hasOwnProperty.call(light, kept.id)) {
      document.documentElement.style.background = light[kept.id];
      document.querySelector('meta[name=theme-color]').content = light[kept.id];
      document.querySelector('meta[name=color-scheme]').content = 'light';
    }
  } catch (e) {}
  var done = false;
  var go = function () {
    if (done) return;
    done = true;
    location.reload();
  };
  setTimeout(go, ${String(FRESH_WAIT_MS)});
  var container = navigator.serviceWorker;
  if (!container || !container.controller) return go();
  container.addEventListener('controllerchange', go);
  container.getRegistration().then(function (registration) {
    if (!registration || (!registration.waiting && registration.active === container.controller)) go();
  }, go);
})();
</script>`;

/**
 * The source of FRESH_FILE. After a deploy, the worker that holds the old version keeps serving
 * it while the new one installs, and the new one then waits for the page to switch
 * (src/pwa/register.ts), which a reload alone never did: a returning visitor kept the old version,
 * with whatever the deploy fixed still broken in it, until every Snowlight tab had closed.
 *
 * With this, as a page is opened or reloaded while a newer version is installed and waiting, the
 * worker asks the newer version to take over and answers with FRESH_PAGE, which reloads into it.
 * The old page is never drawn and no old code runs. Only a GET for a page: every other request
 * goes on to Workbox's routes as before. Imported scripts run before Workbox adds its own
 * listener, so this one is first, and stops Workbox's for the page it answers.
 *
 * At most one switch in FRESH_SWITCH_GAP_MS. A page opened again within it while the newer
 * version still waits (FRESH_PAGE's own reload, once FRESH_WAIT_MS is up, when this worker is
 * still busy with requests an open page made) comes from the network, where the newer version
 * is deployed, rather than from the old copy; from the old copy only when the network fails. The
 * newer version then takes over the page once this worker is idle.
 */
export function freshPageScript(): string {
  return `// Opens a newer version that is installed and waiting as a page is opened (src/pwa/config.ts).
(() => {
  let lastSwitch = -Infinity;
  self.addEventListener('fetch', (event) => {
    const waiting = self.registration.waiting;
    if (waiting === null || event.request.mode !== 'navigate' || event.request.method !== 'GET') {
      return;
    }
    event.stopImmediatePropagation();
    if (Date.now() - lastSwitch < ${String(FRESH_SWITCH_GAP_MS)}) {
      const scope = new URL(self.registration.scope);
      const url = new URL(event.request.url);
      const shell = url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html' ||
        ${String(PAGE_VISIT)}.test(url.pathname);
      event.respondWith(
        fetch(event.request)
          .catch(() =>
            shell ? caches.match(new URL('index.html', scope).href, { ignoreSearch: true }) : undefined,
          )
          .then((response) => response || Response.error()),
      );
      return;
    }
    lastSwitch = Date.now();
    event.respondWith(
      new Response(${JSON.stringify(FRESH_PAGE)}, {
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      }),
    );
    try {
      waiting.postMessage(${JSON.stringify(SKIP_WAITING_MESSAGE)});
    } catch (error) {
      // A worker that went redundant meanwhile: the page FRESH_PAGE reloads comes from this one.
    }
  });
})();
`;
}

/** How long the TileJSON may take before its cached copy is used instead. */
export const TILEJSON_TIMEOUT_SECONDS = 4;

/** How long the live root's closings file may take before its cached copy is used instead. */
export const LIVE_TIMEOUT_SECONDS = 4;

/**
 * Precached files, as globs in the build output. Scripts and styles are
 * content-hashed, the two that bring the map onto a school's own page
 * (tools/page-takeover.ts) among them, and those pages' style sheet, 21 kB in
 * all, so a link to a school opens as fast for whoever has been here before; only the Latin font subsets are
 * taken, the rest load on demand. The tab icons are in; source maps, the app icons under icons/, the
 * picture of a link's preview (share-card.v2.png, which only other apps show),
 * robots.txt and data/ stay out.
 */
export const PRECACHE_GLOBS: readonly string[] = /* @__PURE__ */ Object.freeze([
  'index.html',
  'favicon-*.png',
  MANIFEST_FILE,
  'assets/*.{js,css}',
  'assets/p/*.js',
  'pages/*.css',
  'assets/geist-*latin*.woff2',
  'geo/*.json',
  PUSH_FILE,
]);

/** Paths under data/ served cache-first: the directory, the search index, finished replays. */
const STATIC_DATA = String.raw`(?:schools/|search(?:[-./]|$)|replays/(?!index\.json))`;

/**
 * Extensions of the files the page reads in byte ranges instead of whole:
 * schools/schools.pmtiles, tens of megabytes that PMTiles reads a few
 * kilobytes at a time with HTTP Range requests. No route caches them and a
 * first visit keeps none of them (keep.ts), so the browser always asks the
 * server for just the bytes it needs. A file read this way must be listed here.
 */
export const RANGE_SERVED_EXTENSIONS: readonly string[] = Object.freeze(['pmtiles']);

/** Matches a URL's path (and what follows it) when it names a range-served file. */
const RANGE_SERVED_PATH = String.raw`[^?#]*\.(?:${RANGE_SERVED_EXTENSIONS.join('|')})(?:[?#]|$)`;

/**
 * Files under data/ that no route serves, so the worker never answers for them
 * from a cache: schools/edition.json and files.json have plain names and change
 * with a deploy that changes the directory, or any file files.json names.
 */
const NETWORK_ONLY_DATA = String.raw`(?:schools/edition|files)\.json(?:[?#]|$)`;

/** Whether `url` (absolute, or a path) names a file read in byte ranges. */
export function isRangeServed(url: string): boolean {
  return new RegExp(`^${RANGE_SERVED_PATH}`).test(new URL(url, 'https://x.invalid/').pathname);
}

/** Escapes a string for use inside a RegExp. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** A site base as Vite gives it ("/" or "/repo/"), with both slashes. */
export function normalizeBase(base: string): string {
  let path = base.trim();
  if (!path.startsWith('/')) path = `/${path}`;
  if (!path.endsWith('/')) path = `${path}/`;
  return path;
}

export interface RoutePatterns {
  /**
   * The closings file at the build's live root, and at its second root when it names one,
   * served network-first; null without a root.
   */
  readonly live: RegExp | null;
  /** Files under data/ served cache-first. */
  readonly staticData: RegExp;
  /** Every other file under data/ but range-served ones, served stale-while-revalidate. */
  readonly data: RegExp;
  /** Build assets not in the precache, such as other font subsets. */
  readonly assets: RegExp;
  readonly tileJson: RegExp;
  readonly tiles: RegExp;
  /** Navigations answered with the precached index.html (tested against path and query). */
  readonly navigation: RegExp;
}

/** A school's or a district's own page, by its path (state/page-path.ts). */
const PAGE_VISIT = /^\/(?:schools|districts)\/[a-z]{2}\/[^/]+-(?:\d{12}|\d{7}|[0-9A-Z]{8})\/?$/;

/**
 * A visit to a school's or a district's own page (state/page-path.ts): the site's own answer, the
 * same page for every visitor, whenever there is one. With no network, the precached index.html,
 * which opens the map on the same address, so a school opened once opens offline too. Workbox writes
 * this function into sw.js as source text, so it must stay self-contained.
 */
export function isPageVisit({
  url,
  request,
  sameOrigin,
}: {
  url: URL;
  request: Request;
  sameOrigin: boolean;
}): boolean {
  return (
    sameOrigin &&
    request.mode === 'navigate' &&
    /^\/(?:schools|districts)\/[a-z]{2}\/[^/]+-(?:\d{12}|\d{7}|[0-9A-Z]{8})\/?$/.test(url.pathname)
  );
}

/**
 * The routes for a site at `base`. Workbox tests a RegExp against the full
 * URL. The site's own routes are anchored to the path right after the host
 * and base, so "data/" deeper in a path never matches; the host itself is left
 * open because the site's domain is not known at build time, and the page
 * requests nothing under data/ or assets/ from any other host. The live route
 * names its file in full at `liveRoot`, a root liveRootOf gave (checked where
 * the build or the page reads its variable), and at `liveFallback`, the second
 * root, when there is one, and is tried before the others.
 */
export function routePatterns(
  base: string,
  liveRoot: string | null = null,
  liveFallback: string | null = null,
): RoutePatterns {
  const root = escapeRegExp(normalizeBase(base));
  const site = String.raw`^https?://[^/?#]+${root}`;
  // Under data/, but never a range-served or network-only file: those go to the network untouched.
  const data = `${site}${escapeRegExp(DATA_DIR)}(?!${RANGE_SERVED_PATH}|${NETWORK_ONLY_DATA})`;
  const tiles = escapeRegExp(TILE_ORIGIN);
  const roots = liveRoot === null || liveRoot === '' ? [] : [liveRoot];
  if (roots.length > 0 && liveFallback !== null && liveFallback !== '') roots.push(liveFallback);
  const files = roots.map((root) => escapeRegExp(`${root}${LIVE_CLOSINGS_PATH}`));
  return {
    live:
      files.length === 0
        ? null
        : new RegExp(
            `^${files.length === 1 ? files.join('') : `(?:${files.join('|')})`}(?:[?#]|$)`,
          ),
    staticData: new RegExp(`${data}${STATIC_DATA}`),
    data: new RegExp(data),
    assets: new RegExp(`${site}assets/[^?#]+\\.(?:woff2|js|css)(?:[?#]|$)`),
    tileJson: new RegExp(`^${tiles}/planet(?:[?#]|$)`),
    tiles: new RegExp(`^${tiles}/`),
    navigation: new RegExp(`^${root}(?:index\\.html)?(?:\\?.*)?$`),
  };
}

/**
 * Whether a request asks for part of a file. The worker's first route: such a
 * request goes to the network as it is and its answer (a 206) is never stored.
 * Workbox writes this function into sw.js as source text, so it must stay
 * self-contained.
 */
export const isRangeRequest = ({ request }: { request: Request }): boolean =>
  request.headers.has('range');

/**
 * Keeps nothing but tiles in the tile cache: a 200 whose body is a vector
 * tile, empty or starting with its layers (field 3, length-delimited: 0x1a;
 * OpenFreeMap's tiles, as the browser unzips them, all do). An answer that
 * is not (a network's block page or challenge sent with a 200, whatever its
 * type) goes on to the map, which refuses it and asks again past the cache
 * (openfreemap.ts), but it is never kept, to be served for that tile from
 * then on. A request that asks to go past the cache (cache: 'reload') gets
 * the network's answer, whatever the cache holds. Workbox writes this plugin
 * into sw.js as source text, so it must stay self-contained.
 */
export const onlyTiles = {
  cacheWillUpdate: async ({ response }: { response: Response }): Promise<Response | null> => {
    if (response.status !== 200) return null;
    if (/^\s*text\//i.test(response.headers.get('content-type') ?? '')) return null;
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    return bytes.length === 0 || bytes[0] === 0x1a ? response : null;
  },
  cachedResponseWillBeUsed: ({
    request,
    cachedResponse,
  }: {
    request: Request;
    cachedResponse?: Response;
  }): Promise<Response | null> =>
    Promise.resolve(request.cache === 'reload' ? null : (cachedResponse ?? null)),
};

/**
 * Marks the live closings file the worker gives from its cache in place of
 * the network's answer (a network that closes the connection, or one that
 * does not answer within LIVE_TIMEOUT_SECONDS) with KEPT_HEADER, so the page
 * can tell the root did not answer and ask the other (data/live-roots.ts),
 * and still has this copy if neither does. Only a build with a second live
 * root has it. Workbox writes this plugin into sw.js as source text, so it
 * must stay self-contained, the header written out (a test holds it equal).
 */
export const markKept = {
  cachedResponseWillBeUsed: ({
    cachedResponse,
  }: {
    cachedResponse?: Response;
  }): Promise<Response | null> => {
    if (cachedResponse === undefined) return Promise.resolve(null);
    const headers = new Headers(cachedResponse.headers);
    headers.set('x-snowlight-kept', '1');
    return Promise.resolve(
      new Response(cachedResponse.body, {
        status: cachedResponse.status,
        statusText: cachedResponse.statusText,
        headers,
      }),
    );
  },
};

/** Finds the copy of a file a cache keeps; in the worker, whichever of its caches holds it. */
type Held = (request: Request) => Promise<Response | undefined>;

/**
 * The closings file at the build's live root, newer only, in the worker as in
 * the page: newer is a later generated_at, which, as a UtcInstant of fixed
 * form, compares as text, and a copy that is not a 200 with a generated_at is
 * no file at all.
 *
 * - cacheWillUpdate keeps a copy only when it is newer than the copy kept. An
 *   older copy (an edge or a worker that has not caught up) or an equal one
 *   never replaces the newer kept copy.
 * - handlerWillRespond gives the page the kept copy in place of an older
 *   answer. A page that has just opened holds no file to set an older one
 *   against: offline, the browser's own cache can answer with the last copy
 *   it fetched, which may be older than the one kept; and an edge behind
 *   answers with an older one too.
 *
 * The kept copy, and only it, can stand against nothing: when it is stamped
 * more than ten minutes past the device's clock (data/live.ts LIVE_AHEAD_MS)
 * and, as well, more than an hour past the answer's own stamp
 * (LIVE_AHEAD_OF_ANSWER_MS). Such a stamp says the publisher's clock was
 * wrong, so it never holds off what the network answers, across reloads.
 * Either test alone is not enough: on a device whose clock runs slow, every
 * sound kept copy is past the clock, and an edge behind answers with a copy
 * minutes older than the kept one; neither may replace the newer kept copy.
 * With no answer to set it by (an error), the clock alone decides. The
 * network's answer is never refused for its stamp: a device clock set back,
 * or one that runs slow, never keeps a newer file from the page.
 *
 * `held` finds the copy kept: by default, whichever cache of the worker holds
 * it; the page passes its own (keep.ts). Workbox writes this plugin into sw.js
 * as source text, so each function must stay self-contained, the stamp reader
 * in each included.
 */
export const keepNewerClosings = {
  cacheWillUpdate: async (
    { request, response }: { request: Request; response: Response },
    held: Held = (key) => (globalThis as unknown as { caches: { match: Held } }).caches.match(key),
  ): Promise<Response | null> => {
    const stampOf = async (copy: Response | undefined): Promise<string> => {
      try {
        const file =
          copy?.status === 200 ? (JSON.parse(await copy.clone().text()) as unknown) : null;
        const stamp = (file as { generated_at?: unknown }).generated_at;
        return typeof stamp === 'string' ? stamp : '';
      } catch {
        return '';
      }
    };
    // The kept copy's stamp, or '' when it stands against nothing: stamped more than ten minutes
    // past this device's clock (data/live.ts LIVE_AHEAD_MS) and, as well, more than an hour past
    // the answer's own (LIVE_AHEAD_OF_ANSWER_MS), or past the clock with no answer to set it by.
    const standing = (kept: string, answer: string): string => {
      const at = Date.parse(kept);
      return at <= Date.now() + 10 * 60_000 ||
        (answer !== '' && at <= Date.parse(answer) + 60 * 60_000)
        ? kept
        : '';
    };
    const stamp = await stampOf(response);
    if (stamp === '') return null;
    return stamp > standing(await stampOf(await held(request)), stamp) ? response : null;
  },
  handlerWillRespond: async (
    { request, response }: { request: Request; response: Response },
    held: Held = (key) => (globalThis as unknown as { caches: { match: Held } }).caches.match(key),
  ): Promise<Response> => {
    const stampOf = async (copy: Response | undefined): Promise<string> => {
      try {
        const file =
          copy?.status === 200 ? (JSON.parse(await copy.clone().text()) as unknown) : null;
        const stamp = (file as { generated_at?: unknown }).generated_at;
        return typeof stamp === 'string' ? stamp : '';
      } catch {
        return '';
      }
    };
    // The kept copy's stamp, or '' when it stands against nothing: stamped more than ten minutes
    // past this device's clock (data/live.ts LIVE_AHEAD_MS) and, as well, more than an hour past
    // the answer's own (LIVE_AHEAD_OF_ANSWER_MS), or past the clock with no answer to set it by.
    const standing = (kept: string, answer: string): string => {
      const at = Date.parse(kept);
      return at <= Date.now() + 10 * 60_000 ||
        (answer !== '' && at <= Date.parse(answer) + 60 * 60_000)
        ? kept
        : '';
    };
    const kept = await held(request);
    if (kept === undefined) return response;
    const answer = await stampOf(response);
    return standing(await stampOf(kept), answer) > answer ? kept : response;
  },
};

/** The routes the worker tries, in order, for a request that is not a navigation. */
export type RouteName = 'range' | Exclude<keyof RoutePatterns, 'navigation'>;

/**
 * Which route serves a GET for `url` on a site at `base` whose build reads
 * live/closings.json from `liveRoot` (a root liveRootOf gave; null for its
 * own data/), or from `liveFallback`, its second root, in the order
 * the worker tries them; `range` when the request carries a Range header.
 * Null means no route: the browser fetches it as if there were no worker.
 */
export function routeFor(
  url: string,
  base: string,
  init: { range?: boolean; liveRoot?: string | null; liveFallback?: string | null } = {},
): RouteName | null {
  if (init.range === true) return 'range';
  const patterns = routePatterns(base, init.liveRoot ?? null, init.liveFallback ?? null);
  const order = ['live', 'staticData', 'data', 'assets', 'tileJson', 'tiles'] as const;
  return order.find((name) => patterns[name]?.test(url) === true) ?? null;
}

/** The message Workbox's broadcast-update plugin posts when a cached file changed. */
export interface CacheUpdatedMessage {
  readonly type: 'CACHE_UPDATED';
  readonly meta: 'workbox-broadcast-update';
  readonly payload: { readonly cacheName: string; readonly updatedURL: string };
}

export function isCacheUpdatedMessage(data: unknown): data is CacheUpdatedMessage {
  if (typeof data !== 'object' || data === null) return false;
  const { type, meta, payload } = data as Record<string, unknown>;
  if (type !== 'CACHE_UPDATED' || meta !== 'workbox-broadcast-update') return false;
  if (typeof payload !== 'object' || payload === null) return false;
  const { cacheName, updatedURL } = payload as Record<string, unknown>;
  return typeof cacheName === 'string' && typeof updatedURL === 'string';
}

/**
 * What the page (register.ts), or the old worker as it answers a page (FRESH_FILE), posts to a
 * waiting worker to make it take over (generateSW listens for it).
 */
export const SKIP_WAITING_MESSAGE = Object.freeze({ type: 'SKIP_WAITING' });

/** The home-screen icon iOS reads from a <link>. */
export const APPLE_TOUCH_ICON = 'icons/apple-touch-icon.v2.png';

type WorkboxOptions = NonNullable<VitePWAOptions['workbox']>;

/**
 * The generated worker's options for a site at `base`, whose build reads
 * live/closings.json from `liveRoot` when it names one (checkedLiveRoot), and
 * from `liveFallback` when the first does not answer (checkedLiveFallback).
 */
export function workboxOptions(
  base: string,
  liveRoot: string | null = null,
  liveFallback: string | null = null,
): WorkboxOptions {
  const patterns = routePatterns(base, liveRoot, liveFallback);
  // With a second root, a copy given in place of an answer is marked, so the page asks the other.
  const second =
    liveRoot !== null && liveRoot !== '' && liveFallback !== null && liveFallback !== '';
  // Network-first: the newest file whenever the network answers, never a broadcast. Only a
  // build with a live root has the route; one without builds the same worker as before.
  const live: NonNullable<WorkboxOptions['runtimeCaching']> =
    patterns.live === null
      ? []
      : [
          {
            urlPattern: patterns.live,
            handler: 'NetworkFirst',
            options: {
              cacheName: CACHE_NAMES.data,
              networkTimeoutSeconds: LIVE_TIMEOUT_SECONDS,
              expiration: { ...CACHE_LIMITS.data, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [200] },
              plugins: second ? [keepNewerClosings, markKept] : [keepNewerClosings],
            },
          },
        ];
  return {
    globPatterns: [...PRECACHE_GLOBS],
    // A precached file asked for under these queries is the precached one: Workbox's own two,
    // and the retry a panel's style sheet is added again under after one did not load
    // (app/late-code.ts), which the precache then answers, offline too. Setting the list
    // replaces Workbox's default, so it names those two again.
    ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^retry$/],
    // No sw.js.map: vite-plugin-pwa would otherwise follow build.sourcemap and ship one.
    sourcemap: false,
    inlineWorkboxRuntime: true,
    disableDevLogs: true,
    // Deletes the caches earlier builds kept (RETIRED_CACHES), as this worker takes over.
    // The notifications (PUSH_FILE): shown in the site's words, a tap opens the school.
    // A page opened while a newer version waits comes from that one (FRESH_FILE).
    importScripts: [RETIRE_FILE, FRESH_FILE, PUSH_FILE],
    cleanupOutdatedCaches: true,
    // The first worker takes the open page at once, so this visit's data is cached for offline.
    clientsClaim: true,
    // Updates wait: the page decides when to switch (register.ts), or the old worker does as it
    // answers a page (FRESH_FILE).
    skipWaiting: false,
    navigateFallback: 'index.html',
    navigateFallbackAllowlist: [patterns.navigation],
    runtimeCaching: [
      {
        // First, so no cache ever answers part of a file with the whole of it.
        urlPattern: isRangeRequest,
        handler: 'NetworkOnly',
      },
      ...live,
      {
        urlPattern: isPageVisit,
        handler: 'NetworkOnly',
        options: { precacheFallback: { fallbackURL: 'index.html' } },
      },
      {
        urlPattern: patterns.staticData,
        handler: 'CacheFirst',
        options: {
          cacheName: CACHE_NAMES.staticData,
          expiration: { ...CACHE_LIMITS.staticData, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
        },
      },
      {
        urlPattern: patterns.data,
        handler: 'StaleWhileRevalidate',
        options: {
          cacheName: CACHE_NAMES.data,
          expiration: { ...CACHE_LIMITS.data, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
          // Tells the page when the network copy differs from the one it was just given.
          broadcastUpdate: { options: {} },
        },
      },
      {
        urlPattern: patterns.assets,
        handler: 'CacheFirst',
        options: {
          cacheName: CACHE_NAMES.assets,
          expiration: { ...CACHE_LIMITS.assets, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
        },
      },
      {
        urlPattern: patterns.tileJson,
        handler: 'NetworkFirst',
        options: {
          cacheName: CACHE_NAMES.tileJson,
          networkTimeoutSeconds: TILEJSON_TIMEOUT_SECONDS,
          expiration: { ...CACHE_LIMITS.tileJson, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
        },
      },
      {
        urlPattern: patterns.tiles,
        handler: 'CacheFirst',
        options: {
          cacheName: CACHE_NAMES.tiles,
          expiration: { ...CACHE_LIMITS.tiles, purgeOnQuotaError: true },
          cacheableResponse: { statuses: [200] },
          plugins: [onlyTiles],
        },
      },
    ],
  };
}

/**
 * Adds to index.html, under the site base: the manifest link, the home-screen
 * icon iOS reads (it ignores manifest icons), and a black iOS status bar for
 * the installed app; and writes the scripts the worker imports to delete
 * retired caches (RETIRE_FILE) and to open a newer version that waits (FRESH_FILE).
 */
export function pwaHead(): Plugin {
  let base = '/';
  return {
    name: 'snowlight:pwa-head',
    configResolved(config) {
      base = normalizeBase(config.base);
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: RETIRE_FILE, source: retireCachesScript() });
      this.emitFile({ type: 'asset', fileName: FRESH_FILE, source: freshPageScript() });
    },
    transformIndexHtml(): HtmlTagDescriptor[] {
      return [
        {
          tag: 'link',
          attrs: { rel: 'manifest', href: `${base}${MANIFEST_FILE}` },
          injectTo: 'head',
        },
        {
          tag: 'link',
          attrs: { rel: 'apple-touch-icon', href: `${base}${APPLE_TOUCH_ICON}` },
          injectTo: 'head',
        },
        // The name under the icon on an iPhone's Home Screen: the page's title is longer.
        {
          tag: 'meta',
          attrs: { name: 'apple-mobile-web-app-title', content: 'Snowlight' },
          injectTo: 'head',
        },
        {
          tag: 'meta',
          attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black' },
          injectTo: 'head',
        },
      ];
    },
  };
}

/** The VitePWA options: a generated worker, the static manifest, no injected registration. */
export function pwaOptions(): Partial<VitePWAOptions> {
  return {
    strategies: 'generateSW',
    filename: SW_FILE,
    injectRegister: false,
    registerType: 'prompt',
    // public/manifest.webmanifest is the manifest; pwaHead() links it.
    manifest: false,
    includeAssets: [],
    integration: {
      // The routes depend on the base and the live root, only known once Vite has resolved its
      // config.
      configureOptions(viteConfig, options) {
        const env = viteConfig.env as Readonly<Record<string, unknown>> | undefined;
        // A root set but refused fails the build here.
        options.workbox = workboxOptions(
          viteConfig.base,
          checkedLiveRoot(env),
          checkedLiveFallback(env),
        );
      },
    },
  };
}

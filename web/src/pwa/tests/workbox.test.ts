// @vitest-environment node
import { runInNewContext } from 'node:vm';

import type { HtmlTagDescriptor, ResolvedConfig } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import {
  APPLE_TOUCH_ICON,
  CACHE_LIMITS,
  CACHE_NAMES,
  LIVE_ROOT_ENV,
  LIVE_TIMEOUT_SECONDS,
  FRESH_FILE,
  FRESH_LIGHT_BACKGROUNDS,
  FRESH_PAGE,
  FRESH_SWITCH_GAP_MS,
  FRESH_THEME_KEY,
  FRESH_WAIT_MS,
  RETIRED_CACHES,
  PUSH_FILE,
  RETIRE_FILE,
  SKIP_WAITING_MESSAGE,
  isPageVisit,
  isRangeRequest,
  keepNewerClosings,
  onlyTiles,
  pwaHead,
  pwaOptions,
  freshPageScript,
  retireCachesScript,
  routePatterns,
  workboxOptions,
} from '../config';
import { LIVE_AHEAD_MS, LIVE_AHEAD_OF_ANSWER_MS } from '../../data/live';
import { copy } from '../../copy';
import { THEME_STORAGE_KEY } from '../../theme/event';
import { THEMES } from '../../theme/themes';

const SITE = 'https://snow.test';

type RuntimeRoute = NonNullable<ReturnType<typeof workboxOptions>['runtimeCaching']>[number];

/**
 * The runtime route the generated worker picks for a GET, as Workbox's router
 * does: routes in order, the first match wins; a RegExp is tested against the
 * full URL (and must match from its first character for another origin), a
 * function is called with the request. Undefined means no route: the browser
 * fetches it as if there were no worker.
 */
function routeOf(
  routes: readonly RuntimeRoute[],
  url: string,
  headers: HeadersInit = {},
): RuntimeRoute | undefined {
  const request = new Request(url, { headers });
  const parsed = new URL(url);
  return routes.find(({ urlPattern }) => {
    if (urlPattern instanceof RegExp) {
      const result = urlPattern.exec(parsed.href);
      return result !== null && (parsed.origin === SITE || result.index === 0);
    }
    if (typeof urlPattern === 'function') {
      const context = { url: parsed, request, sameOrigin: parsed.origin === SITE };
      return Boolean(urlPattern(context as Parameters<typeof urlPattern>[0]));
    }
    return false;
  });
}

describe('workboxOptions', () => {
  const options = workboxOptions('/');
  const routes = options.runtimeCaching ?? [];
  const byCache = (name: string) => routes.find((route) => route.options?.cacheName === name);
  const cachingRoutes = routes.filter((route) => route.options?.cacheName !== undefined);

  it('lets the first worker take the page, but never forces an update on it', () => {
    expect(options.clientsClaim).toBe(true);
    expect(options.skipWaiting).toBe(false);
    expect(options.cleanupOutdatedCaches).toBe(true);
    expect(options.sourcemap).toBe(false);
  });

  it('answers a precached style sheet added again under a retry of its own from the precache, and keeps Workbox’s own ignored queries', () => {
    const ignored = options.ignoreURLParametersMatching ?? [];
    // As Workbox's precache matches a request: each query whose name one of these matches goes.
    const precached = (url: string): string => {
      const parsed = new URL(url);
      for (const name of [...parsed.searchParams.keys()]) {
        if (ignored.some((pattern) => pattern.test(name))) parsed.searchParams.delete(name);
      }
      return parsed.href;
    };
    const sheet = `${SITE}/assets/DetailPanel-1234567.css`;
    expect(precached(`${sheet}?retry=2`)).toBe(sheet);
    expect(precached(`${sheet}?utm_source=mail&fbclid=x`)).toBe(sheet);
    // Any other query is a file of its own, as before.
    expect(precached(`${sheet}?v=2`)).toBe(`${sheet}?v=2`);
    expect(precached(`${sheet}?retries=2`)).toBe(`${sheet}?retries=2`);
    expect(ignored.map(String)).toEqual(['/^utm_/', '/^fbclid$/', '/^retry$/']);
  });

  it('answers share links with the precached shell', () => {
    expect(options.navigateFallback).toBe('index.html');
    expect(options.navigateFallbackAllowlist).toEqual([routePatterns('/').navigation]);
  });

  it('revalidates data and tells the page when it changed', () => {
    const data = byCache(CACHE_NAMES.data);
    expect(data?.handler).toBe('StaleWhileRevalidate');
    expect(data?.urlPattern).toEqual(routePatterns('/').data);
    expect(data?.options?.broadcastUpdate).toBeDefined();
    expect(data?.options?.cacheableResponse).toEqual({ statuses: [200] });
    expect(data?.options?.expiration?.maxAgeSeconds).toBeUndefined();
  });

  it('serves the directory and search index cache-first, expiring', () => {
    const staticData = byCache(CACHE_NAMES.staticData);
    expect(staticData?.handler).toBe('CacheFirst');
    expect(staticData?.options?.expiration).toMatchObject(CACHE_LIMITS.staticData);
    // Tried before the broader data route, which would otherwise catch it.
    const order = routes.map((route) => route.options?.cacheName);
    expect(order.indexOf(CACHE_NAMES.staticData)).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(CACHE_NAMES.staticData)).toBeLessThan(order.indexOf(CACHE_NAMES.data));
  });

  it('keeps a small, bounded cache of tiles', () => {
    const tiles = byCache(CACHE_NAMES.tiles);
    expect(tiles?.handler).toBe('CacheFirst');
    expect(tiles?.options?.expiration).toMatchObject({
      ...CACHE_LIMITS.tiles,
      purgeOnQuotaError: true,
    });
    expect(byCache(CACHE_NAMES.tileJson)?.handler).toBe('NetworkFirst');
  });

  it('keeps nothing but tiles in the tile cache: never a block page sent as a 200', async () => {
    expect(byCache(CACHE_NAMES.tiles)?.options?.plugins).toEqual([onlyTiles]);
    const keep = async (response: Response): Promise<boolean> =>
      (await onlyTiles.cacheWillUpdate({ response })) !== null;
    const tile = (): Response =>
      new Response(new Uint8Array([0x1a, 0]), {
        headers: { 'content-type': 'application/vnd.mapbox-vector-tile' },
      });
    expect(await keep(tile())).toBe(true);
    // An empty tile: nothing there, and nothing to ask for again.
    expect(await keep(new Response(new Uint8Array(0)))).toBe(true);
    expect(await keep(new Response('<html>', { headers: { 'content-type': 'text/html' } }))).toBe(
      false,
    );
    // Not text by its type, and still no tile: a filter's page, or a challenge's.
    for (const type of ['application/vnd.mapbox-vector-tile', 'application/octet-stream']) {
      const page = new Response('<!doctype html><title>Blocked</title>', {
        headers: { 'content-type': type },
      });
      expect(await keep(page)).toBe(false);
    }
    expect(await keep(new Response('busy', { status: 503 }))).toBe(false);
    // What it keeps can still be read by the map: it reads a copy.
    const kept = await onlyTiles.cacheWillUpdate({ response: tile() });
    expect(new Uint8Array((await kept?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([0x1a, 0]),
    );
    // Written into sw.js as source text: it refers to nothing outside itself.
    const rebuilt = runInNewContext(`(${onlyTiles.cacheWillUpdate.toString()})`, {
      Promise,
      Uint8Array,
    }) as typeof onlyTiles.cacheWillUpdate;
    const page = new Response('<html>', { headers: { 'content-type': 'text/html' } });
    expect(await rebuilt({ response: page })).toBeNull();
    expect(await rebuilt({ response: tile() })).not.toBeNull();
  });

  it('answers a request asking to go past the cache from the network, not the cache', async () => {
    const cached = new Response(new Uint8Array([0x1a, 0]));
    const use = (cache: RequestCache): Promise<Response | null> =>
      onlyTiles.cachedResponseWillBeUsed({
        request: new Request('https://tiles.openfreemap.org/planet/x/7/32/45.pbf', { cache }),
        cachedResponse: cached,
      });
    expect(await use('default')).toBe(cached);
    expect(await use('reload')).toBeNull();
    const rebuilt = runInNewContext(`(${onlyTiles.cachedResponseWillBeUsed.toString()})`, {
      Promise,
    }) as typeof onlyTiles.cachedResponseWillBeUsed;
    expect(
      await rebuilt({
        request: new Request('https://tiles.openfreemap.org/planet/x/7/32/45.pbf', {
          cache: 'reload',
        }),
        cachedResponse: cached,
      }),
    ).toBeNull();
  });

  it('deletes the tile cache an earlier build kept, as its worker takes over', async () => {
    expect(RETIRED_CACHES).toContain('snowlight-tiles-v1');
    expect(Object.values(CACHE_NAMES)).not.toContain('snowlight-tiles-v1');
    expect(workboxOptions('/').importScripts).toEqual([RETIRE_FILE, FRESH_FILE, PUSH_FILE]);
    const listeners: ((event: { waitUntil(done: Promise<unknown>): void }) => void)[] = [];
    const deleted: string[] = [];
    runInNewContext(retireCachesScript(), {
      self: {
        addEventListener: (_type: string, listener: (typeof listeners)[number]) =>
          listeners.push(listener),
      },
      caches: {
        delete: (name: string) => {
          deleted.push(name);
          return Promise.resolve(true);
        },
      },
      Promise,
    });
    const waits: Promise<unknown>[] = [];
    for (const listener of listeners) listener({ waitUntil: (done) => waits.push(done) });
    await Promise.all(waits);
    expect(deleted).toEqual([...RETIRED_CACHES]);
  });

  describe('as a page is opened while a newer version waits (FRESH_FILE)', () => {
    interface FakeFetchEvent {
      readonly request: { mode: string; method: string; url: string };
      readonly answers: (Response | Promise<Response>)[];
      stopped: boolean;
      respondWith(response: Response | Promise<Response>): void;
      stopImmediatePropagation(): void;
    }
    const SCOPE = `${SITE}/`;
    /** The worker's global scope as the script sees it, at `clock.now` milliseconds. */
    function worker(waiting: { messages: unknown[]; fails?: boolean } | null) {
      const listeners: ((event: FakeFetchEvent) => void)[] = [];
      const clock = { now: 1_000_000 };
      const network = { fails: false, asked: [] as string[] };
      const cached: { url: string; options: unknown }[] = [];
      const registration = {
        scope: SCOPE,
        waiting:
          waiting === null
            ? null
            : {
                postMessage: (message: unknown) => {
                  if (waiting.fails === true) throw new DOMException('gone', 'InvalidStateError');
                  waiting.messages.push(message);
                },
              },
      };
      runInNewContext(freshPageScript(), {
        self: {
          registration,
          addEventListener: (type: string, listener: (typeof listeners)[number]) => {
            expect(type).toBe('fetch');
            listeners.push(listener);
          },
        },
        Date: { now: () => clock.now },
        URL,
        Response,
        fetch: (request: { url: string }) => {
          network.asked.push(request.url);
          return network.fails
            ? Promise.reject(new TypeError('Failed to fetch'))
            : Promise.resolve(new Response('from the network'));
        },
        caches: {
          match: (url: string, options: unknown) => {
            cached.push({ url, options });
            return Promise.resolve(new Response('the old copy'));
          },
        },
      });
      expect(listeners).toHaveLength(1);
      const [listener] = listeners;
      const fetch = (
        mode = 'navigate',
        method = 'GET',
        url = `${SITE}/?mode=flights`,
      ): FakeFetchEvent => {
        const event: FakeFetchEvent = {
          request: { mode, method, url },
          answers: [],
          stopped: false,
          respondWith(response) {
            this.answers.push(response);
          },
          stopImmediatePropagation() {
            this.stopped = true;
          },
        };
        listener?.(event);
        return event;
      };
      return { fetch, clock, registration, network, cached };
    }

    it('asks the newer version to take over and answers the page with one that reloads into it', async () => {
      const waiting = { messages: [] as unknown[] };
      const { fetch } = worker(waiting);
      const event = fetch();
      expect(waiting.messages).toEqual([SKIP_WAITING_MESSAGE]);
      expect(event.stopped).toBe(true);
      expect(event.answers).toHaveLength(1);
      const answer = event.answers[0] as Response | undefined;
      expect(answer?.status).toBe(200);
      expect(answer?.headers.get('cache-control')).toBe('no-store');
      expect(answer?.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(await answer?.text()).toBe(FRESH_PAGE);
    });

    it('leaves every other request, and every page with nothing waiting, to Workbox', () => {
      const waiting = { messages: [] as unknown[] };
      const { fetch, registration } = worker(waiting);
      for (const event of [
        fetch('cors'),
        fetch('no-cors'),
        fetch('same-origin'),
        fetch('navigate', 'POST'),
      ]) {
        expect(event.answers).toEqual([]);
        expect(event.stopped).toBe(false);
      }
      expect(waiting.messages).toEqual([]);
      registration.waiting = null;
      const page = fetch();
      expect(page.answers).toEqual([]);
      expect(page.stopped).toBe(false);
    });

    it('switches at most once in FRESH_SWITCH_GAP_MS, so a version that never takes over cannot loop', () => {
      const waiting = { messages: [] as unknown[] };
      const { fetch, clock } = worker(waiting);
      expect(fetch().answers[0]).toBeInstanceOf(Response);
      clock.now += FRESH_SWITCH_GAP_MS - 1;
      const again = fetch();
      expect(again.answers[0]).toBeInstanceOf(Promise);
      clock.now += 1;
      expect(fetch().answers[0]).toBeInstanceOf(Response);
      expect(waiting.messages).toEqual([SKIP_WAITING_MESSAGE, SKIP_WAITING_MESSAGE]);
    });

    it('within the gap, while the newer version still waits, answers from the network, not the old copy', async () => {
      const waiting = { messages: [] as unknown[] };
      const { fetch, clock, network, cached } = worker(waiting);
      fetch();
      clock.now += FRESH_WAIT_MS;
      const reload = fetch();
      expect(reload.stopped).toBe(true);
      expect(await (await reload.answers[0])?.text()).toBe('from the network');
      expect(network.asked).toEqual([`${SITE}/?mode=flights`]);
      expect(cached).toEqual([]);
      expect(waiting.messages).toEqual([SKIP_WAITING_MESSAGE]);
    });

    it("within the gap, with no network, answers the site's own page from the old copy, any other with an error", async () => {
      const waiting = { messages: [] as unknown[] };
      const { fetch, network, cached } = worker(waiting);
      fetch();
      network.fails = true;
      for (const url of [`${SITE}/`, `${SITE}/?at=39,-94.6,6`, `${SITE}/index.html`]) {
        expect(await (await fetch('navigate', 'GET', url).answers[0])?.text()).toBe('the old copy');
      }
      expect(cached).toEqual(
        Array.from({ length: 3 }, () => ({
          url: `${SITE}/index.html`,
          options: { ignoreSearch: true },
        })),
      );
      // A school's or a district's own page too: the map opens on the same address.
      cached.length = 0;
      for (const page of ['schools/ks/wrenwood-201164001574/', 'districts/ks/wrenwood-2011640/']) {
        const answer = await fetch('navigate', 'GET', `${SITE}/${page}`).answers[0];
        expect(await answer?.text()).toBe('the old copy');
      }
      expect(cached.map(({ url }) => url)).toEqual(Array(2).fill(`${SITE}/index.html`));
      const other = await fetch('navigate', 'GET', `${SITE}/privacy.html`).answers[0];
      expect(other?.type).toBe('error');
      expect(cached).toHaveLength(2);
    });

    it('answers the page even when the waiting worker cannot be told, as one gone redundant', async () => {
      const waiting = { messages: [] as unknown[], fails: true };
      const { fetch } = worker(waiting);
      const event = fetch();
      expect(event.stopped).toBe(true);
      expect(await (event.answers[0] as Response).text()).toBe(FRESH_PAGE);
    });

    describe('the page it answers with', () => {
      /** FRESH_PAGE's script, run in a page the old worker serves; `found` is what it finds. */
      function answered(
        found: 'waiting' | 'activated' | 'switched' | 'none' | 'unread' | 'unregistered',
        controlled = true,
        theme: string | null = null,
      ) {
        const script = /<script>([\s\S]*)<\/script>/.exec(FRESH_PAGE)?.[1];
        expect(script).toBeDefined();
        const reload = vi.fn();
        const timers: { ms: number; run: () => void }[] = [];
        const changes: (() => void)[] = [];
        const old = { name: 'old' };
        const container = {
          controller: controlled ? old : null,
          addEventListener: (type: string, listener: () => void) => {
            expect(type).toBe('controllerchange');
            changes.push(listener);
          },
          getRegistration: () => {
            if (found === 'unread') return Promise.reject(new Error('denied'));
            if (found === 'unregistered') return Promise.resolve(undefined);
            return Promise.resolve({
              waiting: found === 'waiting' ? { name: 'new' } : null,
              active:
                found === 'activated'
                  ? { name: 'new' }
                  : found === 'switched'
                    ? container.controller
                    : old,
            });
          },
        };
        const metas: Record<string, { content: string }> = {
          'meta[name=theme-color]': { content: '#000000' },
          'meta[name=color-scheme]': { content: 'dark' },
        };
        const root = { style: { background: '' } };
        runInNewContext(script ?? '', {
          navigator: { serviceWorker: container },
          location: { reload },
          setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
          localStorage: {
            getItem: (key: string) =>
              key === FRESH_THEME_KEY && theme !== null ? JSON.stringify({ id: theme }) : null,
          },
          document: { documentElement: root, querySelector: (selector: string) => metas[selector] },
          JSON,
          Object,
        });
        return { reload, timers, changes, container, root, metas };
      }

      it('waits for the newer version to claim it, then reloads once', async () => {
        const { reload, timers, changes, container } = answered('waiting');
        await Promise.resolve();
        await Promise.resolve();
        expect(reload).not.toHaveBeenCalled();
        expect(timers.map((timer) => timer.ms)).toEqual([FRESH_WAIT_MS]);
        container.controller = { name: 'new' };
        for (const change of changes) change();
        expect(reload).toHaveBeenCalledOnce();
        for (const timer of timers) timer.run();
        expect(reload).toHaveBeenCalledOnce();
      });

      it('reloads after FRESH_WAIT_MS when the newer version never takes over', async () => {
        const { reload, timers } = answered('waiting');
        await Promise.resolve();
        expect(reload).not.toHaveBeenCalled();
        for (const timer of timers) timer.run();
        expect(reload).toHaveBeenCalledOnce();
      });

      it('reloads at once when the newer version took over before it looked', async () => {
        const { reload } = answered('switched');
        await Promise.resolve();
        await Promise.resolve();
        expect(reload).toHaveBeenCalledOnce();
      });

      it('waits for a newer version that has activated but not yet claimed it', async () => {
        const { reload, changes } = answered('activated');
        await Promise.resolve();
        await Promise.resolve();
        expect(reload).not.toHaveBeenCalled();
        for (const change of changes) change();
        expect(reload).toHaveBeenCalledOnce();
      });

      it('reloads at once when the page has no registration', async () => {
        const { reload } = answered('unregistered');
        await Promise.resolve();
        await Promise.resolve();
        expect(reload).toHaveBeenCalledOnce();
      });

      it("takes a light kept theme's background, so the switch shows no flash in it", () => {
        const light = answered('waiting', true, 'daylight');
        expect(light.root.style.background).toBe('#e9ecef');
        expect(light.metas['meta[name=theme-color]']?.content).toBe('#e9ecef');
        expect(light.metas['meta[name=color-scheme]']?.content).toBe('light');
        for (const theme of [null, 'midnight', 'aurora', 'constructor']) {
          const dark = answered('waiting', true, theme);
          expect(dark.root.style.background).toBe('');
          expect(dark.metas['meta[name=color-scheme]']?.content).toBe('dark');
        }
      });

      it('knows every light theme and the key the device keeps its theme under', () => {
        expect(FRESH_THEME_KEY).toBe(THEME_STORAGE_KEY);
        expect(FRESH_LIGHT_BACKGROUNDS).toEqual(
          Object.fromEntries(
            Object.values(THEMES)
              .filter((theme): theme is NonNullable<typeof theme> => theme?.scheme === 'light')
              .map((theme) => [theme.id, theme.tokens.bg]),
          ),
        );
        expect(THEMES.midnight.tokens.bg).toBe('#000000');
      });

      it('reloads at once with no worker in control, or when it cannot read the registration', async () => {
        expect(answered('none', false).reload).toHaveBeenCalledOnce();
        const unread = answered('unread');
        await Promise.resolve();
        await Promise.resolve();
        expect(unread.reload).toHaveBeenCalledOnce();
      });

      it('is black, as the site, titled and in English, so the switch shows no flash', () => {
        expect(FRESH_PAGE).toContain('<meta name="color-scheme" content="dark">');
        expect(FRESH_PAGE).toContain('<meta name="theme-color" content="#000000">');
        expect(FRESH_PAGE).toContain('html{background:#000}');
        expect(FRESH_PAGE).toContain(`<title>${copy.appName}</title>`);
        expect(FRESH_PAGE).toContain('<html lang="en">');
        // An icon of its own, so the browser asks the site, and so the old worker, for none.
        expect(FRESH_PAGE).toContain('<link rel="icon" href="data:,">');
      });
    });

    it('is written into the build next to the worker', () => {
      const emitted: { fileName: string; source: string }[] = [];
      const plugin = pwaHead();
      (plugin.generateBundle as unknown as (this: unknown) => void).call({
        emitFile: (file: { fileName: string; source: string }) => emitted.push(file),
      });
      expect(emitted.find((file) => file.fileName === FRESH_FILE)?.source).toBe(freshPageScript());
    });
  });

  it('caches only successful responses, never opaque ones or parts of files', () => {
    expect(cachingRoutes.length).toBe(Object.keys(CACHE_NAMES).length);
    for (const route of cachingRoutes) {
      expect(route.options?.cacheableResponse).toEqual({ statuses: [200] });
    }
  });

  it('passes every request for part of a file to the network, first of all routes', () => {
    const [first] = routes;
    expect(first).toEqual({ urlPattern: isRangeRequest, handler: 'NetworkOnly' });
    for (const url of [
      `${SITE}/data/schools/schools.pmtiles`,
      `${SITE}/data/schools/meta.json`,
      `${SITE}/data/live/closings.json`,
      `${SITE}/assets/geist-latin-wght-normal-abc.woff2`,
      'https://tiles.openfreemap.org/planet/x/7/32/45.pbf',
    ]) {
      expect([url, routeOf(routes, url, { Range: 'bytes=0-126' })]).toEqual([url, first]);
    }
  });

  it('gives a school’s or a district’s page from the network alone, and the map in its place with none', () => {
    const page = routes.find(({ urlPattern }) => urlPattern === isPageVisit);
    // The site's own page, never a kept copy: it dates its status and its chance.
    expect(page).toEqual({
      urlPattern: isPageVisit,
      handler: 'NetworkOnly',
      options: { precacheFallback: { fallbackURL: 'index.html' } },
    });
    expect(cachingRoutes).not.toContain(page);
  });

  it('leaves range-served files to the browser, so a whole one is never cached', () => {
    for (const url of [
      `${SITE}/data/schools/schools.pmtiles`,
      `${SITE}/data/schools/schools.pmtiles?v=2`,
      `${SITE}/snow/data/schools/schools.pmtiles`,
    ]) {
      expect([url, routeOf(routes, url)]).toEqual([url, undefined]);
      expect([url, routeOf(workboxOptions('/snow/').runtimeCaching ?? [], url)]).toEqual([
        url,
        undefined,
      ]);
    }
  });

  it('sends whole-file requests to the caches as before', () => {
    const cacheOf = (url: string) => routeOf(routes, url)?.options?.cacheName;
    expect(cacheOf(`${SITE}/data/schools/meta.json`)).toBe(CACHE_NAMES.staticData);
    expect(cacheOf(`${SITE}/data/schools/points.bin`)).toBe(CACHE_NAMES.staticData);
    expect(cacheOf(`${SITE}/data/live/closings.json`)).toBe(CACHE_NAMES.data);
    expect(cacheOf(`${SITE}/assets/index-abc.js`)).toBe(CACHE_NAMES.assets);
    expect(cacheOf('https://tiles.openfreemap.org/planet')).toBe(CACHE_NAMES.tileJson);
    expect(cacheOf('https://tiles.openfreemap.org/planet/x/7/32/45.pbf')).toBe(CACHE_NAMES.tiles);
  });

  it('writes a range matcher that works from its source alone, as sw.js holds it', () => {
    // Workbox writes a function matcher into sw.js with toString(): nothing it closes over survives.
    // Rebuilt from that text alone, in a fresh global scope, it must still work.
    const rebuilt = runInNewContext(`(${isRangeRequest.toString()})`) as typeof isRangeRequest;
    const ranged = new Request(`${SITE}/data/schools/schools.pmtiles`, {
      headers: { range: 'bytes=0-126' },
    });
    expect(rebuilt({ request: ranged })).toBe(true);
    expect(rebuilt({ request: new Request(`${SITE}/data/schools/meta.json`) })).toBe(false);
  });
});

describe('workboxOptions with a live root', () => {
  const LIVE = 'https://live.snow.test/v1/';
  const plain = workboxOptions('/');
  const options = workboxOptions('/', LIVE);
  const routes = options.runtimeCaching ?? [];

  it('serves the closings file at the root network-first, into the data cache, unbroadcast', () => {
    const live = routeOf(routes, `${LIVE}live/closings.json`);
    expect(live).toEqual({
      urlPattern: routePatterns('/', LIVE).live,
      handler: 'NetworkFirst',
      options: {
        cacheName: CACHE_NAMES.data,
        networkTimeoutSeconds: LIVE_TIMEOUT_SECONDS,
        expiration: { ...CACHE_LIMITS.data, purgeOnQuotaError: true },
        cacheableResponse: { statuses: [200] },
        plugins: [keepNewerClosings],
      },
    });
    expect(LIVE_TIMEOUT_SECONDS).toBe(4);
    expect(live?.options?.broadcastUpdate).toBeUndefined();
  });

  it('tries it right after the range route, before the data routes', () => {
    expect(routes[0]).toEqual(plain.runtimeCaching?.[0]);
    expect(routes[1]?.handler).toBe('NetworkFirst');
    expect(routes[1]?.urlPattern).toEqual(routePatterns('/', LIVE).live);
    expect(routes.slice(2)).toEqual(plain.runtimeCaching?.slice(1));
    // Everything else is as without a root.
    expect({ ...options, runtimeCaching: [] }).toEqual({ ...plain, runtimeCaching: [] });
    expect(routeOf(routes, `${SITE}/data/live/closings.json`)?.handler).toBe(
      'StaleWhileRevalidate',
    );
  });

  it('adds nothing without a root', () => {
    expect(workboxOptions('/', '')).toEqual(plain);
    expect(workboxOptions('/', null)).toEqual(plain);
  });
});

describe('keepNewerClosings', () => {
  const URL_ = 'https://live.snow.test/v1/live/closings.json';
  const file = (generatedAt: string, status = 200): Response =>
    new Response(JSON.stringify({ schema_version: 1, generated_at: generatedAt, days: [] }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  const keep = async (next: Response, held: Response | undefined): Promise<boolean> =>
    (await keepNewerClosings.cacheWillUpdate({ request: new Request(URL_), response: next }, () =>
      Promise.resolve(held),
    )) !== null;

  it('keeps only a copy newer than the one kept', async () => {
    expect(await keep(file('2026-01-12T12:47:00Z'), undefined)).toBe(true);
    expect(await keep(file('2026-01-12T12:47:00Z'), file('2026-01-12T12:42:00Z'))).toBe(true);
    // An edge or a worker behind: an older copy, or the same one, leaves the kept copy.
    expect(await keep(file('2026-01-12T12:42:00Z'), file('2026-01-12T12:47:00Z'))).toBe(false);
    expect(await keep(file('2026-01-12T12:47:00Z'), file('2026-01-12T12:47:00Z'))).toBe(false);
    // A blank file is a newer file like any other.
    expect(await keep(file('2026-01-12T12:52:00Z'), file('2026-01-12T12:47:00Z'))).toBe(true);
  });

  it('never keeps a copy without a generated_at, and replaces a kept copy without one', async () => {
    expect(await keep(new Response('<html>'), undefined)).toBe(false);
    expect(await keep(new Response('{}'), undefined)).toBe(false);
    expect(await keep(new Response('null'), undefined)).toBe(false);
    expect(await keep(new Response(JSON.stringify({ generated_at: 7 })), undefined)).toBe(false);
    expect(await keep(file('2026-01-12T12:47:00Z', 500), undefined)).toBe(false);
    expect(await keep(file('2026-01-12T12:47:00Z'), new Response('garbage'))).toBe(true);
  });

  it('sets only the kept copy against the clock: one more than ten minutes ahead holds nothing off', async () => {
    const at = (minutes: number): string =>
      new Date(Date.now() + minutes * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const give = (answer: Response, held: Response | undefined): Promise<Response> =>
      keepNewerClosings.handlerWillRespond({ request: new Request(URL_), response: answer }, () =>
        Promise.resolve(held),
      );
    expect(LIVE_AHEAD_MS).toBe(10 * 60_000);
    // The network's answer is never refused for its stamp, however far ahead.
    expect(await keep(file(at(11)), file(at(-5)))).toBe(true);
    expect(await keep(file('2099-01-01T00:00:00Z'), undefined)).toBe(true);
    const far = file('2099-01-01T00:00:00Z');
    expect(await give(far, file(at(-3)))).toBe(far);
    // A kept copy up to ten minutes ahead stands against an older answer.
    const near = file(at(9));
    expect(await give(file(at(-1)), near)).toBe(near);
    expect(await keep(file(at(-1)), file(at(9)))).toBe(false);
    // One kept further ahead (a publisher clock fault) gives way to the next sound file.
    expect(await keep(file(at(-1)), file('2099-01-01T00:00:00Z'))).toBe(true);
    const sound = file(at(-1));
    expect(await give(sound, file('2099-01-01T00:00:00Z'))).toBe(sound);
  });

  for (const back of [15, 60]) {
    it(`takes a blank published after the device clock went back ${String(back)} minutes`, async () => {
      const real = Date.now();
      const stamp = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
      // Kept at the device's own now; then the clock goes back, and a blank is published.
      const kept = file(stamp(real));
      const clock = vi.spyOn(Date, 'now').mockReturnValue(real - back * 60_000);
      try {
        const blank = file(stamp(real + 60_000));
        expect(await keep(blank, kept)).toBe(true);
        const answer = file(stamp(real + 60_000));
        expect(await keep(answer, kept)).toBe(true);
        expect(
          await keepNewerClosings.handlerWillRespond(
            { request: new Request(URL_), response: answer },
            () => Promise.resolve(kept),
          ),
        ).toBe(answer);
      } finally {
        clock.mockRestore();
      }
    });
  }

  for (const slow of [11, 12, 30, 24 * 60]) {
    it(`keeps the newer copy against an older answer on a device clock ${String(slow)} minutes slow`, async () => {
      const real = Date.parse('2026-01-12T12:00:00Z');
      const stamp = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
      const lit = (generatedAt: string): Response =>
        new Response(
          JSON.stringify({
            schema_version: 1,
            generated_at: generatedAt,
            days: [{ day: '2026-01-12', schools: [[0, 0]] }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      const clock = vi.spyOn(Date, 'now').mockReturnValue(real - slow * 60_000);
      try {
        // Kept: the newer file, a blank that called a closing off at 12:00. The answer: an edge
        // behind, or the browser's own cache, with the older file that still lit it.
        const kept = file(stamp(real));
        for (const behind of [1, 10, 59, 60]) {
          const older = stamp(real - behind * 60_000);
          expect(await keep(lit(older), file(stamp(real)))).toBe(false);
          expect(
            await keepNewerClosings.handlerWillRespond(
              { request: new Request(URL_), response: lit(older) },
              () => Promise.resolve(kept),
            ),
          ).toBe(kept);
        }
        // A newer answer is still taken, and kept.
        const newer = file(stamp(real + 60_000));
        expect(await keep(newer, file(stamp(real)))).toBe(true);
        expect(
          await keepNewerClosings.handlerWillRespond(
            { request: new Request(URL_), response: newer },
            () => Promise.resolve(kept),
          ),
        ).toBe(newer);
        // A kept copy a publisher clock stamped far ahead still gives way to the next sound file.
        const sound = lit(stamp(real - 5 * 60_000));
        expect(await keep(lit(stamp(real - 5 * 60_000)), file('2099-01-01T00:00:00Z'))).toBe(true);
        expect(
          await keepNewerClosings.handlerWillRespond(
            { request: new Request(URL_), response: sound },
            () => Promise.resolve(file('2099-01-01T00:00:00Z')),
          ),
        ).toBe(sound);
      } finally {
        clock.mockRestore();
      }
    });
  }

  it('gives up a kept copy only when it is past both the clock and the answer by their limits', async () => {
    const real = Date.parse('2026-01-12T12:00:00Z');
    const stamp = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    expect(LIVE_AHEAD_OF_ANSWER_MS).toBe(60 * 60_000);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(real);
    try {
      const answer = stamp(real - 30 * 60_000);
      // Past the clock by more than ten minutes: it stands up to an hour past the answer.
      expect(await keep(file(answer), file(stamp(real + 30 * 60_000)))).toBe(false);
      expect(await keep(file(answer), file(stamp(real + 30 * 60_000 + 1000)))).toBe(true);
      // Within ten minutes of the clock: it stands however far past the answer.
      expect(await keep(file(stamp(real - 3 * 60 * 60_000)), file(stamp(real + 9 * 60_000)))).toBe(
        false,
      );
      // With no answer to set it by (an error), the clock alone decides.
      const far = file(stamp(real + 11 * 60_000));
      const error = new Response('', { status: 500 });
      expect(
        await keepNewerClosings.handlerWillRespond(
          { request: new Request(URL_), response: error },
          () => Promise.resolve(far),
        ),
      ).toBe(error);
      const near = file(stamp(real + 9 * 60_000));
      expect(
        await keepNewerClosings.handlerWillRespond(
          { request: new Request(URL_), response: new Response('', { status: 500 }) },
          () => Promise.resolve(near),
        ),
      ).toBe(near);
    } finally {
      clock.mockRestore();
    }
  });

  it('sets the kept copy against the clock at LIVE_AHEAD_MS in both hooks, with the answer far behind', async () => {
    const real = Date.parse('2026-01-12T12:00:00Z');
    const stamp = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(real);
    try {
      // The answer is two hours behind the clock, so only the clock's limit decides.
      const answer = (): Response => file(stamp(real - 2 * 60 * 60_000));
      const kept = (past: number): Response => file(stamp(real + LIVE_AHEAD_MS + past));
      // Just past the limit: the kept copy gives way, in what is kept and in what the page gets.
      expect(await keep(answer(), kept(60_000))).toBe(true);
      const sound = answer();
      expect(
        await keepNewerClosings.handlerWillRespond(
          { request: new Request(URL_), response: sound },
          () => Promise.resolve(kept(60_000)),
        ),
      ).toBe(sound);
      // Just within it: the kept copy stands, in both.
      expect(await keep(answer(), kept(-60_000))).toBe(false);
      const near = kept(-60_000);
      expect(
        await keepNewerClosings.handlerWillRespond(
          { request: new Request(URL_), response: answer() },
          () => Promise.resolve(near),
        ),
      ).toBe(near);
    } finally {
      clock.mockRestore();
    }
  });

  it('leaves the copy it keeps whole, for the cache and the page', async () => {
    const next = file('2026-01-12T12:47:00Z');
    const kept = await keepNewerClosings.cacheWillUpdate(
      {
        request: new Request(URL_),
        response: next,
      },
      () => Promise.resolve(undefined),
    );
    expect(kept).toBe(next);
    expect(await kept?.json()).toMatchObject({ generated_at: '2026-01-12T12:47:00Z' });
  });

  it('gives the page the kept copy in place of an older answer, and a newer answer as it is', async () => {
    const give = async (answer: Response, held: Response | undefined): Promise<Response> =>
      keepNewerClosings.handlerWillRespond({ request: new Request(URL_), response: answer }, () =>
        Promise.resolve(held),
      );
    const kept = file('2026-01-12T12:47:00Z');
    // Offline, the browser's cache answers with the last copy it fetched, older than the kept one.
    const older = file('2026-01-12T12:42:00Z');
    expect(await give(older, kept)).toBe(kept);
    const newer = file('2026-01-12T12:52:00Z');
    expect(await give(newer, kept)).toBe(newer);
    const same = file('2026-01-12T12:47:00Z');
    expect(await give(same, kept)).toBe(same);
    // Nothing kept: the answer, whatever it is.
    expect(await give(older, undefined)).toBe(older);
    // The host fails: the kept copy, with its own time, rather than no file.
    expect(await give(new Response('', { status: 500 }), kept)).toBe(kept);
    // The page can still read what it is given.
    expect(await (await give(older, kept)).json()).toMatchObject({
      generated_at: '2026-01-12T12:47:00Z',
    });
  });

  it('works from its source text alone, finding the kept copy in the worker’s caches', async () => {
    const held = file('2026-01-12T12:47:00Z');
    const caches = {
      match: (request: Request) => Promise.resolve(request.url === URL_ ? held : undefined),
    };
    // Workbox writes the plugin into sw.js as text, comments stripped.
    const context = { caches, JSON, globalThis: {} };
    context.globalThis = context;
    const rebuilt = runInNewContext(
      `(${keepNewerClosings.cacheWillUpdate.toString()})`,
      context,
    ) as (param: { request: Request; response: Response }) => Promise<Response | null>;
    const request = new Request(URL_);
    expect(await rebuilt({ request, response: file('2026-01-12T12:42:00Z') })).toBeNull();
    expect(await rebuilt({ request, response: file('2026-01-12T12:47:00Z') })).toBeNull();
    expect(await rebuilt({ request, response: file('2026-01-12T12:52:00Z') })).not.toBeNull();
    const respond = runInNewContext(`(${keepNewerClosings.handlerWillRespond.toString()})`, {
      caches,
      JSON,
    }) as (param: { request: Request; response: Response }) => Promise<Response>;
    expect(await respond({ request, response: file('2026-01-12T12:42:00Z') })).toBe(held);
    const newer = file('2026-01-12T12:52:00Z');
    expect(await respond({ request, response: newer })).toBe(newer);
  });
});

describe('pwaOptions', () => {
  it('generates the worker, leaves the manifest and registration to us', () => {
    expect(pwaOptions()).toMatchObject({
      strategies: 'generateSW',
      filename: 'sw.js',
      injectRegister: false,
      registerType: 'prompt',
      manifest: false,
      includeAssets: [],
    });
  });

  it('sets the worker routes for the base Vite resolves', async () => {
    const options = pwaOptions();
    await options.integration?.configureOptions?.({ base: '/snow/' } as ResolvedConfig, options);
    expect(options.workbox).toEqual(workboxOptions('/snow/'));
  });

  it('sets the live route for the live root the build’s variable names, and none without one', async () => {
    const LIVE = 'https://live.snow.test/v1/';
    const named = pwaOptions();
    const env = { [LIVE_ROOT_ENV]: LIVE };
    await named.integration?.configureOptions?.(
      { base: '/', env } as unknown as ResolvedConfig,
      named,
    );
    expect(named.workbox).toEqual(workboxOptions('/', LIVE));
    expect(LIVE_ROOT_ENV).toBe('VITE_SNOWLIGHT_LIVE_ROOT');
    const unset = pwaOptions();
    await unset.integration?.configureOptions?.(
      { base: '/', env: { BASE_URL: '/' } } as unknown as ResolvedConfig,
      unset,
    );
    expect(unset.workbox).toEqual(workboxOptions('/'));
  });

  it('fails the build for a live root set to one the page cannot read from', () => {
    const options = pwaOptions();
    for (const bad of ['https://live.snow.test/v1', 'http://live.snow.test/v1/']) {
      expect(() =>
        options.integration?.configureOptions?.(
          { base: '/', env: { [LIVE_ROOT_ENV]: bad } } as unknown as ResolvedConfig,
          options,
        ),
      ).toThrow(LIVE_ROOT_ENV);
    }
  });
});

describe('pwaHead', () => {
  function tagsFor(base: string): HtmlTagDescriptor[] {
    const links = pwaHead();
    const resolved = links.configResolved;
    const transform = links.transformIndexHtml;
    if (typeof resolved !== 'function' || typeof transform !== 'function') {
      throw new Error('links plugin hooks missing');
    }
    void resolved.call({} as never, { base } as ResolvedConfig);
    return transform.call({} as never, '', {} as never) as HtmlTagDescriptor[];
  }

  it('links the manifest and the home-screen icon under the base, with a black status bar', () => {
    expect(tagsFor('/')).toEqual([
      { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' }, injectTo: 'head' },
      {
        tag: 'link',
        attrs: { rel: 'apple-touch-icon', href: `/${APPLE_TOUCH_ICON}` },
        injectTo: 'head',
      },
      {
        tag: 'meta',
        attrs: { name: 'apple-mobile-web-app-title', content: copy.appName },
        injectTo: 'head',
      },
      {
        tag: 'meta',
        attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black' },
        injectTo: 'head',
      },
    ]);
    expect(tagsFor('/snow/').map((tag) => tag.attrs?.href)).toEqual([
      '/snow/manifest.webmanifest',
      `/snow/${APPLE_TOUCH_ICON}`,
      undefined,
      undefined,
    ]);
  });
});

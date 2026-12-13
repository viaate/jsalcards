import { afterEach, describe, expect, it, vi } from 'vitest';

import { CACHE_NAMES } from '../../pwa/config';
import { FakeCaches } from '../../pwa/tests/fakes';
import {
  createDataFiles,
  dataRootFor,
  fetchBytes,
  fetchData,
  fetchFile,
  fetchJson,
  hearing,
  noAnswer,
  readJsonFile,
  readsPastWorker,
  withLiveRoot,
} from '../files';
import type { Fetch } from '../files';
import { jsonResponse } from './builders';

const ROOT = 'https://snow.test/repo/data/';

describe('the files a build ships', () => {
  it('resolves shipped files under the data root and nothing else', () => {
    const files = createDataFiles(['live/closings.json', 'search-index.bin'], ROOT);
    expect(files.has('live/closings.json')).toBe(true);
    expect(files.url('live/closings.json')).toBe(`${ROOT}live/closings.json`);
    expect(files.has('schools/meta.json')).toBe(false);
    expect(files.url('schools/meta.json')).toBeNull();
  });

  it('finds a replay day by its plain name and the replay index as it is', () => {
    const files = createDataFiles(
      ['replays/2026-01-05.9094e408c4.json', 'replays/index.json'],
      ROOT,
    );
    expect(files.url('replays/2026-01-05.json')).toBe(`${ROOT}replays/2026-01-05.9094e408c4.json`);
    expect(files.url('replays/index.json')).toBe(`${ROOT}replays/index.json`);
    expect(files.has('replays/2026-01-06.json')).toBe(false);
  });

  it('finds a file published under a hashed name by its plain name', () => {
    const files = createDataFiles(
      [
        'live/closings.json',
        'schools/meta.0123456789.json',
        'schools/schools.abcdef0123.pmtiles',
        'search-index.9876543210.bin',
      ],
      ROOT,
    );
    expect(files.url('schools/meta.json')).toBe(`${ROOT}schools/meta.0123456789.json`);
    expect(files.url('schools/schools.pmtiles')).toBe(`${ROOT}schools/schools.abcdef0123.pmtiles`);
    expect(files.url('search-index.bin')).toBe(`${ROOT}search-index.9876543210.bin`);
    expect(files.url('live/closings.json')).toBe(`${ROOT}live/closings.json`);
    expect(files.has('schools/meta.0123456789.json')).toBe(false);
    expect(files.has('schools/points.bin')).toBe(false);
  });

  it('finds the data root for a site at the domain root or on a project path', () => {
    expect(dataRootFor('/', 'https://snow.test/?at=1,2,3')).toBe('https://snow.test/data/');
    expect(dataRootFor('/repo/', 'https://x.test/repo/')).toBe('https://x.test/repo/data/');
  });
});

describe('a live root', () => {
  const LIVE = 'https://live.snow.test/v1/';
  const shipped = createDataFiles(
    ['live/closings.json', 'live/covered.json', 'schools/meta.0123456789.json'],
    ROOT,
  );

  it('maps the closings and the chances to the root, and leaves every other file to the build', () => {
    const files = withLiveRoot(shipped, LIVE);
    expect(files.has('live/closings.json')).toBe(true);
    expect(files.url('live/closings.json')).toBe(`${LIVE}live/closings.json`);
    expect(files.has('predictions/latest.json')).toBe(true);
    expect(files.url('predictions/latest.json')).toBe(`${LIVE}predictions/latest.json`);
    expect(files.url('live/covered.json')).toBe(`${ROOT}live/covered.json`);
    expect(files.url('schools/meta.json')).toBe(`${ROOT}schools/meta.0123456789.json`);
    expect(files.has('live/predictions.json')).toBe(false);
    expect(files.url('live/predictions.json')).toBeNull();
    // The build's own copy is never named, even where the build ships one.
    expect(files.url('live/closings.json')).not.toContain(ROOT);
  });

  it('reads the closings and the chances from the root even in a build that ships neither', () => {
    const files = withLiveRoot(createDataFiles([], ROOT), LIVE);
    expect(files.has('live/closings.json')).toBe(true);
    expect(files.url('live/closings.json')).toBe(`${LIVE}live/closings.json`);
    expect(files.has('predictions/latest.json')).toBe(true);
    expect(files.url('predictions/latest.json')).toBe(`${LIVE}predictions/latest.json`);
    expect(files.has('live/covered.json')).toBe(false);
    expect(files.url('live/predictions.json')).toBeNull();
  });

  it("without a root, the chances are only the build's own copy, if it ships one", () => {
    const own = createDataFiles(['predictions/latest.json'], ROOT);
    expect(withLiveRoot(own, null).url('predictions/latest.json')).toBe(
      `${ROOT}predictions/latest.json`,
    );
    expect(withLiveRoot(createDataFiles([], ROOT), '').has('predictions/latest.json')).toBe(false);
  });

  it('changes nothing for a root that is null, empty or not one the page can read from', () => {
    for (const root of [
      null,
      undefined,
      '',
      'live.snow.test/v1/',
      '/v1/',
      'http://live.snow.test/v1/',
      'https://live.snow.test/v1',
      'https://live.snow.test/v1/?key=1',
      'https://live.snow.test/v1/#x',
      'https://user:pass@live.snow.test/v1/',
      'ftp://live.snow.test/v1/',
      'javascript:alert(1)//',
    ]) {
      expect([root, withLiveRoot(shipped, root)]).toEqual([root, shipped]);
    }
  });

  it('takes plain http only from this machine, and only in a build that allows it', () => {
    for (const root of ['http://127.0.0.1:4180/v1/', 'http://localhost:4180/', 'http://[::1]:9/']) {
      // The site's build: https alone.
      expect(withLiveRoot(shipped, root)).toBe(shipped);
      expect(withLiveRoot(shipped, root, false)).toBe(shipped);
      // The e2e's build (VITE_SNOWLIGHT_LIVE_LOOPBACK=1).
      const files = withLiveRoot(shipped, root, true);
      expect(files.url('live/closings.json')).toBe(new URL('live/closings.json', root).href);
    }
    expect(withLiveRoot(shipped, 'http://127.0.0.2/v1/', true)).toBe(shipped);
    expect(withLiveRoot(shipped, 'http://localhost.snow.test/v1/', true)).toBe(shipped);
    expect(withLiveRoot(shipped, 'http://live.snow.test/v1/', true)).toBe(shipped);
  });

  it('fetches the closings file from the root, and the rest from the build', async () => {
    const files = withLiveRoot(shipped, LIVE);
    const fetchImpl = vi.fn<Fetch>(() => Promise.resolve(jsonResponse({ ok: true })));
    await fetchJson(files, 'live/closings.json', { cache: 'no-cache' }, fetchImpl);
    await fetchJson(files, 'live/covered.json', {}, fetchImpl);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      `${LIVE}live/closings.json`,
      `${ROOT}live/covered.json`,
    ]);
  });
});

describe('reading a file', () => {
  it('never asks for a file the build does not ship', async () => {
    const fetchImpl = vi.fn<(input: string) => Promise<Response>>();
    const files = createDataFiles([], ROOT);
    expect(await fetchData(files, 'live/closings.json', {}, fetchImpl)).toBeNull();
    expect(await fetchJson(files, 'live/closings.json', {}, fetchImpl)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('comes back empty, quietly, for a missing file, a failed request or bad JSON', async () => {
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const files = createDataFiles(['live/closings.json'], ROOT);
    const answers: (() => Promise<Response>)[] = [
      () => Promise.resolve(jsonResponse({ missing: true }, 404)),
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => Promise.resolve(new Response('{not json', { status: 200 })),
    ];
    for (const answer of answers) {
      expect(await fetchJson(files, 'live/closings.json', {}, answer)).toBeNull();
    }
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    warn.mockRestore();
    error.mockRestore();
  });

  it('passes the request options through and returns the parsed file', async () => {
    const files = createDataFiles(['live/closings.json'], ROOT);
    const fetchImpl = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(jsonResponse({ schema_version: 1 })),
    );
    const value = await fetchJson(files, 'live/closings.json', { cache: 'no-cache' }, fetchImpl);
    expect(value).toEqual({ schema_version: 1 });
    expect(fetchImpl).toHaveBeenCalledWith(`${ROOT}live/closings.json`, { cache: 'no-cache' });
  });

  it('reads binary files whole', async () => {
    const files = createDataFiles(['schools/points.bin'], ROOT);
    const bytes = await fetchBytes(files, 'schools/points.bin', {}, () =>
      Promise.resolve(new Response(new Uint8Array([1, 2, 3]))),
    );
    expect(bytes === null ? null : [...new Uint8Array(bytes)]).toEqual([1, 2, 3]);
  });

  it('still rejects when the caller aborts, so a cancelled read is not taken for a missing file', async () => {
    const files = createDataFiles(['live/closings.json'], ROOT);
    const controller = new AbortController();
    controller.abort();
    const aborted = fetchData(files, 'live/closings.json', { signal: controller.signal }, () =>
      Promise.reject(new DOMException('Aborted', 'AbortError')),
    );
    await expect(aborted).rejects.toThrow('Aborted');
  });
});

describe('telling an answer from none', () => {
  it('takes a server\u2019s error, or a wait it asks for, as no answer, and any other answer as one', () => {
    expect([500, 502, 503, 504, 408, 429].map(noAnswer)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect([200, 204, 301, 304, 400, 401, 403, 404, 410].map(noAnswer)).toEqual(
      Array.from({ length: 9 }, () => false),
    );
  });

  it('reads a JSON file: null for a 404 or a body that is not JSON, and fails without an answer', async () => {
    const parse = (value: unknown): unknown => value;
    const answer =
      (response: Response): Fetch =>
      () =>
        Promise.resolve(response);
    const url = `${ROOT}schools/details/index.json`;
    expect(await readJsonFile(url, parse, answer(jsonResponse({ a: 1 })), 1_000)).toEqual({ a: 1 });
    expect(await readJsonFile(url, parse, answer(jsonResponse({}, 404)), 1_000)).toBeNull();
    expect(
      await readJsonFile(url, parse, answer(new Response('<html>', { status: 200 })), 1_000),
    ).toBeNull();
    for (const status of [500, 503, 408, 429]) {
      await expect(
        readJsonFile(url, parse, answer(jsonResponse({}, status)), 1_000),
      ).rejects.toThrow(`HTTP ${String(status)}`);
    }
    await expect(
      readJsonFile(url, parse, () => Promise.reject(new TypeError('Failed to fetch')), 1_000),
    ).rejects.toThrow('Failed to fetch');
  });

  it('hears an answer once it has come whole, but not a server\u2019s error or a wait it asks for', async () => {
    const heard: number[] = [];
    for (const status of [200, 404, 403, 503, 500, 429, 408]) {
      const fetchImpl = hearing(
        () => Promise.resolve(jsonResponse({}, status)),
        () => heard.push(status),
      );
      const response = await fetchImpl(`${ROOT}live/closings.json`);
      // Handed on as it came, heard or not.
      expect(response.status).toBe(status);
    }
    expect(heard).toEqual([200, 404, 403]);
  });
});

describe('reading before the service worker takes over', () => {
  // The site at the domain root, the base these tests build for.
  const SITE_ROOT = 'https://snow.test/data/';
  const META = `${SITE_ROOT}schools/meta.json`;
  const BODY = '{"schema_version":1}';

  /** A production page with Cache Storage and service workers; `controlled` once one has it. */
  function page(options: { controlled?: boolean; production?: boolean; status?: number } = {}) {
    vi.stubEnv('PROD', options.production ?? true);
    const caches = new FakeCaches();
    vi.stubGlobal('caches', caches);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: options.controlled === true ? {} : null },
    });
    const network = vi.fn<Fetch>(() =>
      Promise.resolve(new Response(BODY, { status: options.status ?? 200 })),
    );
    vi.stubGlobal('fetch', network);
    return { caches, network };
  }

  /** What the static-data cache holds for `url` once any keep on its way is written. */
  async function heldAfterAWhile(caches: FakeCaches, url: string): Promise<string | undefined> {
    await new Promise((resolve) => setTimeout(resolve, 50));
    return caches.text(CACHE_NAMES.staticData, url);
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('keeps the file in the worker’s cache as it reads it, and hands the page the same file', async () => {
    const { caches, network } = page();
    expect(readsPastWorker()).toBe(true);
    const response = await fetchFile(META, { cache: 'no-cache' });
    expect(await response.text()).toBe(BODY);
    expect(network).toHaveBeenCalledOnce();
    expect(network).toHaveBeenCalledWith(META, { cache: 'no-cache' });
    await vi.waitFor(async () => {
      expect(await caches.text(CACHE_NAMES.staticData, META)).toBe(BODY);
    });
  });

  it('is how every data file is read', async () => {
    const { caches } = page();
    const files = createDataFiles(['schools/meta.json'], SITE_ROOT);
    expect(await fetchJson(files, 'schools/meta.json')).toEqual({ schema_version: 1 });
    await vi.waitFor(async () => {
      expect(await caches.text(CACHE_NAMES.staticData, META)).toBe(BODY);
    });
  });

  it('keeps nothing once a worker controls the page: what it fetches, it keeps itself', async () => {
    const { caches } = page({ controlled: true });
    expect(readsPastWorker()).toBe(false);
    expect(await (await fetchFile(META)).text()).toBe(BODY);
    expect(await heldAfterAWhile(caches, META)).toBeUndefined();
  });

  it('keeps nothing in a development build, which has no worker, nor an answer but a 200', async () => {
    const dev = page({ production: false });
    expect(readsPastWorker()).toBe(false);
    await fetchFile(META);
    expect(await heldAfterAWhile(dev.caches, META)).toBeUndefined();
    vi.unstubAllEnvs();
    const missing = page({ status: 404 });
    expect((await fetchFile(META)).status).toBe(404);
    expect(await heldAfterAWhile(missing.caches, META)).toBeUndefined();
  });

  it('keeps nothing where the browser has no service workers', () => {
    page();
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(readsPastWorker()).toBe(false);
  });
});

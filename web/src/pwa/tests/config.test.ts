// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PUBLISHED_PATHS } from '../../types/generated';
import {
  CACHE_LIMITS,
  CACHE_NAMES,
  DATA_DIR,
  PRECACHE_GLOBS,
  RANGE_SERVED_EXTENSIONS,
  TILE_ORIGIN,
  LIVE_CLOSINGS_PATH,
  LIVE_LOOPBACK_ENV,
  LIVE_ROOT_ENV,
  checkedLiveRoot,
  isCacheUpdatedMessage,
  isRangeServed,
  liveRootOf,
  normalizeBase,
  routeFor,
  routePatterns,
} from '../config';

const SITE = 'https://snowlight.example';

describe('a live root', () => {
  const LIVE = 'https://live.snowlight.example/v1/';

  it('names the closings file where the site publishes it', () => {
    expect(LIVE_CLOSINGS_PATH).toBe(PUBLISHED_PATHS.closings);
  });

  it('takes https roots that name a folder, and http only on this machine when allowed', () => {
    expect(liveRootOf(LIVE)).toBe(LIVE);
    expect(liveRootOf('https://live.snowlight.example')).toBe('https://live.snowlight.example/');
    for (const local of [
      'http://127.0.0.1:4180/v1/',
      'http://localhost:4180/',
      'http://[::1]:9/',
    ]) {
      expect(liveRootOf(local)).toBeNull();
      expect(liveRootOf(local, true)).toBe(local);
    }
    expect(liveRootOf('http://live.snowlight.example/v1/', true)).toBeNull();
    expect(liveRootOf('http://127.0.0.2/v1/', true)).toBeNull();
    for (const bad of [
      null,
      undefined,
      '',
      ' ',
      '/v1/',
      'v1/',
      'http://live.snowlight.example/v1/',
      'https://live.snowlight.example/v1',
      'https://live.snowlight.example/v1/?k=1',
      'https://live.snowlight.example/v1/#k',
      'https://a:b@live.snowlight.example/v1/',
      'ws://live.snowlight.example/v1/',
    ]) {
      expect([bad, liveRootOf(bad)]).toEqual([bad, null]);
    }
  });

  it('routes the closings file at the root first, network-first, and nothing else there', () => {
    expect(routeFor(`${LIVE}live/closings.json`, '/', { liveRoot: LIVE })).toBe('live');
    expect(routeFor(`${LIVE}live/closings.json?b=1`, '/', { liveRoot: LIVE })).toBe('live');
    expect(routeFor(`${LIVE}live/closings.json`, '/snowlight/', { liveRoot: LIVE })).toBe('live');
    for (const other of [
      `${LIVE}live/closings.json.bak`,
      `${LIVE}live/covered.json`,
      `${LIVE}../live/closings.json`,
      'https://live.snowlight.example/v1-shadow/live/closings.json',
      'https://evil.example/https://live.snowlight.example/v1/live/closings.json',
    ]) {
      expect([other, routeFor(other, '/', { liveRoot: LIVE })]).toEqual([other, null]);
    }
    // The open-host data route never matches the root's path, whatever the base.
    expect(routeFor(`${LIVE}live/closings.json`, '/')).toBeNull();
    // The site's own files keep their routes.
    expect(routeFor(`${SITE}/data/live/closings.json`, '/', { liveRoot: LIVE })).toBe('data');
    expect(routeFor(`${SITE}/data/schools/meta.json`, '/', { liveRoot: LIVE })).toBe('staticData');
    // A request for part of it is still the range route's.
    expect(routeFor(`${LIVE}live/closings.json`, '/', { range: true, liveRoot: LIVE })).toBe(
      'range',
    );
  });

  it('has no live route without a root', () => {
    expect(routePatterns('/').live).toBeNull();
    expect(routePatterns('/', null).live).toBeNull();
    expect(routeFor(`${LIVE}live/closings.json`, '/', { liveRoot: null })).toBeNull();
  });

  it('fails the build for a root that is set but cannot serve the page', () => {
    // Unset or empty: no root, as the preview build has until live closings go on.
    expect(checkedLiveRoot(undefined)).toBeNull();
    expect(checkedLiveRoot({})).toBeNull();
    expect(checkedLiveRoot({ [LIVE_ROOT_ENV]: '' })).toBeNull();
    expect(checkedLiveRoot({ [LIVE_ROOT_ENV]: LIVE })).toBe(LIVE);
    // Spaces around it are no part of a URL; the root read is the same one the page reads.
    expect(checkedLiveRoot({ [LIVE_ROOT_ENV]: ` ${LIVE} ` })).toBe(LIVE);
    for (const bad of [
      'https://live.snowlight.example/v1',
      'http://live.snowlight.example/v1/',
      'https://live.snowlight.example/v1/?k=1',
      'live.snowlight.example/v1/',
      'http://127.0.0.1:4180/v1/',
    ]) {
      expect(() => checkedLiveRoot({ [LIVE_ROOT_ENV]: bad })).toThrow(LIVE_ROOT_ENV);
    }
    // Plain http on this machine, only with the e2e's flag; never another host.
    const local = 'http://127.0.0.1:4180/v1/';
    expect(checkedLiveRoot({ [LIVE_ROOT_ENV]: local, [LIVE_LOOPBACK_ENV]: '1' })).toBe(local);
    expect(() =>
      checkedLiveRoot({ [LIVE_ROOT_ENV]: 'http://live.example/v1/', [LIVE_LOOPBACK_ENV]: '1' }),
    ).toThrow(LIVE_ROOT_ENV);
    expect(LIVE_LOOPBACK_ENV).toBe('VITE_SNOWLIGHT_LIVE_LOOPBACK');
  });

  it('takes plain http on this machine in no site build: no workflow sets the loopback flag', () => {
    const dir = new URL('../../../../.github/workflows/', import.meta.url);
    const workflows = readdirSync(dir).filter((name) => /\.ya?ml$/.test(name));
    expect(workflows).toContain('preview.yml');
    for (const name of workflows) {
      expect(readFileSync(new URL(name, dir), 'utf8'), name).not.toContain(LIVE_LOOPBACK_ENV);
    }
    // The site's build reads the root from the owner's variable, or else the owner's Pages
    // host, over https.
    const preview = readFileSync(new URL('preview.yml', dir), 'utf8');
    expect(preview.match(/VITE_SNOWLIGHT_LIVE_ROOT:.*$/gm)).toEqual([
      "VITE_SNOWLIGHT_LIVE_ROOT: ${{ vars.SNOWLIGHT_LIVE_ROOT || 'https://viaate.github.io/snowlight-live/v1/' }}",
    ]);
    expect(liveRootOf('https://viaate.github.io/snowlight-live/v1/')).toBe(
      'https://viaate.github.io/snowlight-live/v1/',
    );
  });
});

describe('routeFor', () => {
  it.each([
    ['/data/live/closings.json', 'data'],
    ['/data/live/covered.json', 'data'],
    ['/data/live/alerts.json?t=1', 'data'],
    ['/data/predictions/latest.json', 'data'],
    ['/data/stats/season.json', 'data'],
    ['/data/track-record.json', 'data'],
    ['/data/replays/index.json', 'data'],
    ['/data/replays/2026-01-12.json', 'staticData'],
    ['/data/replays/2026-01-12-b.json', 'staticData'],
    ['/data/schools/meta.json', 'staticData'],
    ['/data/schools/points.bin', 'staticData'],
    ['/data/search-index.bin', 'staticData'],
    ['/data/search/index.3f2a.bin', 'staticData'],
    ['/data/searchable.json', 'data'],
    ['/assets/geist-cyrillic-wght-normal-X_5orZeX.woff2', 'assets'],
    ['/assets/index-h0gZq8Cr.js', 'assets'],
    ['/assets/index-h0gZq8Cr.js.map', null],
    ['/index.html', null],
    ['/sw.js', null],
    ['/manifest.webmanifest', null],
    ['/icons/icon-192.png', null],
    ['/other/data/live/closings.json', null],
    ['/datalive/closings.json', null],
    // Range-served: no route, so the browser asks the server for exactly the bytes it needs.
    ['/data/schools/schools.pmtiles', null],
    ['/data/schools/schools.pmtiles?v=2', null],
    ['/data/schools/schools.pmtiles#x', null],
    ['/data/replays/2026-01-12.pmtiles', null],
    ['/data/overlay.pmtiles', null],
    ['/data/schools/schools.pmtiles.json', 'staticData'],
    ['/data/schools/pmtiles.json', 'staticData'],
    ['/data/live/closings.json?f=a.pmtiles', 'data'],
    ['/data/schools/edition.json', null],
    ['/data/schools/edition.json?b=1', null],
    ['/data/schools/edition.json#x', null],
    ['/data/schools/edition.json.bak', 'staticData'],
    ['/data/schools/editions.json', 'staticData'],
    ['/data/files.json', null],
    ['/data/files.json?b=1', null],
    ['/data/files.json#x', null],
    ['/data/files.json.bak', 'data'],
    ['/data/profiles.json', 'data'],
    ['/data/live/files.json', 'data'],
  ])('%s → %s', (path, route) => {
    expect(routeFor(`${SITE}${path}`, '/')).toBe(route);
  });

  it('sends every request for part of a file to the range route, whatever the file', () => {
    for (const path of [
      '/data/schools/schools.pmtiles',
      '/data/schools/meta.json',
      '/data/live/closings.json',
      '/assets/index-h0gZq8Cr.js',
    ]) {
      expect([path, routeFor(`${SITE}${path}`, '/', { range: true })]).toEqual([path, 'range']);
    }
    expect(routeFor(`${TILE_ORIGIN}/planet/x/7/32/45.pbf`, '/', { range: true })).toBe('range');
    expect(routeFor(`${SITE}/data/schools/meta.json`, '/', { range: false })).toBe('staticData');
  });

  it('sends every published file to the right cache', () => {
    const expected: Record<keyof typeof PUBLISHED_PATHS, string | null> = {
      alerts: 'data',
      closings: 'data',
      covered: 'data',
      // No route: a reader must get the deployed file, never a cached copy.
      directoryEdition: null,
      // Flights (FL-1): read like the other data files until the Flights mode routes them.
      flightsAirports: 'data',
      flightsArchive: 'data',
      flightsLatest: 'data',
      flightsLive: 'data',
      flightsModel: 'data',
      flightsRecord: 'data',
      flightsReplay: 'data',
      flightsReplayIndex: 'data',
      flightsRoutes: 'data',
      flightsTrackRecord: 'data',
      // How easily a district closes, one of 127 small files.
      habits: 'data',
      liveDay: 'data',
      liveDays: 'data',
      liveSeason: 'data',
      opens: 'data',
      predictions: 'data',
      // The why's steps, by stamp: a stamp's file never changes.
      standing: 'data',
      replayIndex: 'data',
      replay: 'staticData',
      schoolDirectory: 'staticData',
      seasonStats: 'data',
      trackRecord: 'data',
    };
    for (const [key, path] of Object.entries(PUBLISHED_PATHS)) {
      const url = `${SITE}/${DATA_DIR}${path.replace('{id}', '2026-01-12')}`;
      expect([key, routeFor(url, '/')]).toEqual([key, expected[key as keyof typeof expected]]);
    }
  });

  it('caches none of the files the registry publishes for range reads, and the rest cache-first', () => {
    // The published files that are not JSON documents, from the pipeline's registry.
    const registry = readFileSync(
      new URL('../../../../pipeline/snowlight/schemas/registry.py', import.meta.url),
      'utf8',
    );
    const block = /OTHER_PUBLISHED_FILES[^=]*=\s*\(([^)]*)\)/.exec(registry)?.[1] ?? '';
    const files = [...block.matchAll(/"([^"]+)"/g)].map((match) => match[1] ?? '');
    expect(files).toContain('schools/schools.pmtiles');
    for (const file of files) {
      const url = `${SITE}/${DATA_DIR}${file}`;
      expect([file, routeFor(url, '/')]).toEqual([file, isRangeServed(url) ? null : 'staticData']);
    }
  });

  it('follows the site base', () => {
    expect(routeFor(`${SITE}/snowlight/data/live/closings.json`, '/snowlight/')).toBe('data');
    expect(routeFor(`${SITE}/data/live/closings.json`, '/snowlight/')).toBeNull();
    expect(routeFor(`${SITE}/snowlight/data/schools/meta.json`, 'snowlight')).toBe('staticData');
  });

  it('keeps OpenFreeMap tiles and the TileJSON apart', () => {
    expect(routeFor(`${TILE_ORIGIN}/planet`, '/')).toBe('tileJson');
    expect(routeFor(`${TILE_ORIGIN}/planet/20260101_001001_pt/7/32/45.pbf`, '/')).toBe('tiles');
    expect(routeFor(`${TILE_ORIGIN}/fonts/Noto%20Sans/0-255.pbf`, '/')).toBe('tiles');
    expect(routeFor('https://evil.example/https://tiles.openfreemap.org/planet', '/')).toBeNull();
    expect(routeFor('http://tiles.openfreemap.org/planet/1/2/3.pbf', '/')).toBeNull();
  });

  it('uses the host the basemap uses', () => {
    const source = readFileSync(
      new URL('../../map/basemap/openfreemap.ts', import.meta.url),
      'utf8',
    );
    const tilejson = /TILEJSON_URL = '([^']+)'/.exec(source)?.[1];
    expect(tilejson).toBeDefined();
    expect(new URL(tilejson ?? '').origin).toBe(TILE_ORIGIN);
    expect(routeFor(tilejson ?? '', '/')).toBe('tileJson');
  });
});

describe('navigation', () => {
  it('serves the app shell for the page and its share links only', () => {
    const { navigation } = routePatterns('/');
    for (const path of ['/', '/index.html', '/?school=010000500870&at=40,-90,6', '/?']) {
      expect([path, navigation.test(path)]).toEqual([path, true]);
    }
    for (const path of ['/about', '/data/live/closings.json', '/index.htm', '//x', '/sw.js']) {
      expect([path, navigation.test(path)]).toEqual([path, false]);
    }
  });

  it('follows the site base', () => {
    const { navigation } = routePatterns('/snowlight/');
    expect(navigation.test('/snowlight/?zip=02139')).toBe(true);
    expect(navigation.test('/?zip=02139')).toBe(false);
  });
});

describe('isRangeServed', () => {
  it.each([
    ['/data/schools/schools.pmtiles', true],
    [`${SITE}/data/schools/schools.pmtiles`, true],
    [`${SITE}/jsalcards/data/schools/schools.pmtiles?v=1`, true],
    ['schools.pmtiles', true],
    [`${SITE}/data/schools/schools.pmtiles.json`, false],
    [`${SITE}/data/schools/points.bin`, false],
    [`${SITE}/data/live/closings.json?x=.pmtiles`, false],
    [`${SITE}/data/live/closings.json#a.pmtiles`, false],
  ])('%s → %s', (url, expected) => {
    expect(isRangeServed(url)).toBe(expected);
  });

  it('lists plain extensions only', () => {
    for (const extension of RANGE_SERVED_EXTENSIONS) expect(extension).toMatch(/^[a-z\d]+$/);
  });
});

describe('normalizeBase', () => {
  it.each([
    ['/', '/'],
    ['', '/'],
    ['snow', '/snow/'],
    ['/snow', '/snow/'],
    ['/a/b/', '/a/b/'],
  ])('%j → %j', (base, normal) => {
    expect(normalizeBase(base)).toBe(normal);
  });
});

describe('limits', () => {
  it('keeps the tile cache small and bounded', () => {
    // About 5 MB at the 146 KB OpenFreeMap tiles averaged when measured.
    expect(CACHE_LIMITS.tiles.maxEntries).toBeLessThanOrEqual(32);
    expect(CACHE_LIMITS.tiles.maxAgeSeconds).toBeGreaterThan(0);
    expect(CACHE_LIMITS.staticData.maxAgeSeconds).toBeGreaterThan(0);
  });

  it('gives every cache its own versioned name', () => {
    const names = Object.values(CACHE_NAMES);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name).toMatch(/^snowlight-[a-z-]+-v\d+$/);
  });

  it('never precaches data, source maps or icons', () => {
    for (const glob of PRECACHE_GLOBS) {
      expect(glob).not.toMatch(/data|\.map|icons|\*\*/);
    }
  });
});

describe('isCacheUpdatedMessage', () => {
  const message = {
    type: 'CACHE_UPDATED',
    meta: 'workbox-broadcast-update',
    payload: { cacheName: CACHE_NAMES.data, updatedURL: `${SITE}/data/live/closings.json` },
  };

  it('recognizes Workbox broadcast updates', () => {
    expect(isCacheUpdatedMessage(message)).toBe(true);
  });

  it.each([
    null,
    'CACHE_UPDATED',
    { ...message, type: 'SKIP_WAITING' },
    { ...message, meta: 'other' },
    { ...message, payload: null },
    { ...message, payload: { cacheName: 1, updatedURL: 'x' } },
  ])('rejects %j', (data) => {
    expect(isCacheUpdatedMessage(data)).toBe(false);
  });
});

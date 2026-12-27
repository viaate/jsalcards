/**
 * A past day asked for while the file of replay mode's code gets no answer, a late one or a
 * failure: the page asks again and waits a while, then shows live as it is and drops the day from
 * the address. An answer in time opens the day; one after that changes nothing on the screen.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StatusCounts } from '../../data/closings';
import { createDirectory, parsePoints } from '../../data/directory';
import { createDataFiles } from '../../data/files';
import {
  jsonResponse,
  testClosings,
  testDay,
  testMeta,
  testPoints,
  testReplay,
} from '../../data/tests/builders';
import type { Basemap } from '../../map/basemap';
import type { Glow } from '../../map/glow-mount';
import { createUrlStore } from '../../state/url-store';
import type { LocalDate } from '../../types/generated';
import { boot } from '../boot';

/** SYNTHETIC: the file replay mode's code is in, as a build names it. */
const CODE = '/assets/replay-0123456.js';
vi.mock('virtual:snowlight/files/replay', () => ({ default: ['/assets/replay-0123456.js'] }));

const SCHOOLS = [
  { id: '010000500870', name: 'First', lon: -86.8, lat: 33.5, district: -1 },
  { id: '010000500871', name: 'Second', lon: -86.6, lat: 33.7, district: -1 },
];
const META = testMeta(SCHOOLS);
const POINTS = parsePoints(testPoints(SCHOOLS, 0), META);
if (POINTS === null) throw new Error('points did not parse');
const DIRECTORY = createDirectory(META, POINTS);
/** SYNTHETIC: live closes the first school today; the past day had the other one remote. */
const LIVE = testClosings('2026-01-12T12:42:00Z', META, [testDay('2026-01-12', [[0, 0]])]);
const REPLAY = testReplay('2026-01-05', META, [[1, 2, 0]]);
const LIVE_COUNTS = [1, 0, 0, 0];
const DAY_COUNTS = [0, 0, 1, 0];

// The page's own file, ready before the tests: their waits are for the page, not for its code.
beforeAll(async () => {
  await import('../replay');
}, 60_000);

/** One request for the code's file, and what has become of it. */
interface Asked {
  readonly answer: () => void;
  state: 'open' | 'answered' | 'called off' | 'refused';
}
let asked: Asked[] = [];
/** What becomes of each request for it as it is made. */
let network: 'silent' | 'refuses' | 'answers' = 'silent';

beforeEach(() => {
  asked = [];
  network = 'silent';
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'performance'] });
  vi.setSystemTime(new Date('2026-01-12T18:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url !== CODE) {
        return Promise.resolve(jsonResponse(url.includes('/replays/') ? REPLAY : LIVE));
      }
      return new Promise<Response>((resolve, reject) => {
        const request: Asked = {
          state: 'open',
          answer: () => {
            if (request.state !== 'open') return;
            request.state = 'answered';
            resolve(new Response('export {};'));
          },
        };
        asked.push(request);
        init?.signal?.addEventListener('abort', () => {
          if (request.state !== 'open') return;
          request.state = 'called off';
          reject(new DOMException('called off', 'AbortError'));
        });
        if (network === 'answers') request.answer();
        else if (network === 'refuses') {
          request.state = 'refused';
          reject(new TypeError('Failed to fetch'));
        }
      });
    }),
  );
  Object.defineProperty(document, 'fonts', {
    value: { ready: Promise.resolve() },
    configurable: true,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

/** Lets the page's code load, for real, with its clock standing still, until `check` holds. */
async function until(check: () => void): Promise<void> {
  const by = process.hrtime.bigint() + 4_000_000_000n;
  for (;;) {
    await new Promise((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(0);
    try {
      check();
      return;
    } catch (error) {
      if (process.hrtime.bigint() > by) throw error;
    }
  }
}

/** Lets `ms` of the page's clock go by, and what it set off settle. */
async function pass(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
}

function start() {
  const counts: (StatusCounts | null)[] = [];
  const days: (LocalDate | null)[] = [];
  const glow = {
    light: () => undefined,
    dust: () => undefined,
    showSchools: () => undefined,
    select: () => undefined,
    remove: () => undefined,
    lit: null,
    specks: null,
  } as unknown as Glow;
  const controller = new AbortController();
  const services = boot({
    links: createUrlStore(),
    map: Promise.resolve({ moved: false, showSchools: () => undefined } as unknown as Basemap),
    glow: Promise.resolve(glow),
    signal: controller.signal,
    show: () => undefined,
    listId: 'list',
    onResults: () => undefined,
    onCounts: (next) => {
      if (next !== null) counts.push(next);
    },
    onReplay: (replay) => days.push(replay?.day ?? null),
    data: {
      files: createDataFiles(
        [
          'live/closings.json',
          'replays/2026-01-05.0123456789.json',
          'schools/meta.json',
          'schools/points.bin',
        ],
        'https://snow.test/data/',
      ),
      directories: () =>
        Promise.resolve({
          get: () => Promise.resolve(DIRECTORY),
          read: () => Promise.resolve(DIRECTORY),
        }),
    },
  });
  const stop = (): void => {
    controller.abort();
  };
  return { services, counts, days, stop };
}

/** The day the address asks for. */
const addressDay = (): string | null => new URL(location.href).searchParams.get('replay');

describe('a past day whose code gets no answer', () => {
  it('holds a link’s day for 30 s, then shows live and the address without it, and never the day after', async () => {
    history.replaceState(null, '', '/?replay=2026-01-05&school=010000500870');
    const { counts, days, stop } = start();
    await pass(29_900);
    // Nothing shown yet, and the address still asks for the day.
    expect(counts).toEqual([]);
    expect(addressDay()).toBe('2026-01-05');
    // Asked for again meanwhile: the first request still going, and the newest beside it.
    expect(asked.map(({ state }) => state)).toEqual([
      'open',
      'called off',
      'called off',
      'called off',
      'open',
    ]);
    await pass(100);
    await until(() => {
      expect(counts).toEqual([LIVE_COUNTS]);
    });
    expect(location.search).toBe('?school=010000500870');
    // The answer after all: the page stays as it is.
    asked[0]?.answer();
    await pass(60_000);
    expect(days).toEqual([]);
    expect(counts).toEqual([LIVE_COUNTS]);
    expect(location.search).toBe('?school=010000500870');
    stop();
  });

  it.each([
    ['20 s', 'its first request is answered after all', 20_000, ['answered', 'called off']],
    ['3 s', 'its second request is answered', 3_000, ['called off', 'answered', 'answered']],
    [
      '23 s',
      'its fifth request is answered',
      23_000,
      ['called off', 'called off', 'called off', 'called off', 'answered', 'answered'],
    ],
  ] as const)('opens a link’s day %s in, when %s', async (_, _what, after, states) => {
    history.replaceState(null, '', '/?replay=2026-01-05');
    const { counts, days, stop } = start();
    await pass(after - 100);
    expect(days).toEqual([]);
    if (after === 20_000) asked[0]?.answer();
    else network = 'answers';
    await pass(100);
    await until(() => {
      expect(days).toEqual(['2026-01-05']);
      // Its own counts, and live's never.
      expect(counts).toEqual([DAY_COUNTS]);
    });
    // Long after: the wait is over with the answer, and so is every request.
    await pass(60_000);
    expect(days).toEqual(['2026-01-05']);
    expect(counts).toEqual([DAY_COUNTS]);
    expect(addressDay()).toBe('2026-01-05');
    expect(asked.map(({ state }) => state).slice(0, states.length)).toEqual(states);
    expect(asked.filter(({ state }) => state === 'open')).toEqual([]);
    stop();
  });

  it('shows live for a link’s day once four requests in a row have failed, with no page loaded again', async () => {
    const lost = vi.fn();
    vi.stubGlobal('snowlightLost', lost);
    network = 'refuses';
    history.replaceState(null, '', '/?replay=2026-01-05&school=010000500870');
    const { counts, days, stop } = start();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(6_900);
    expect(counts).toEqual([]);
    expect(asked).toHaveLength(3);
    await pass(200);
    await until(() => {
      expect(counts).toEqual([LIVE_COUNTS]);
    });
    expect(asked).toHaveLength(4);
    expect(location.search).toBe('?school=010000500870');
    expect(days).toEqual([]);
    expect(lost).not.toHaveBeenCalled();
    stop();
  });

  it.each(['Back', 'the wordmark'])(
    '%s out of a link’s day is live at once, and the day never comes',
    async (leave) => {
      history.replaceState(null, '', '/?replay=2026-01-05&school=010000500870');
      const { services, counts, days, stop } = start();
      await pass(2_000);
      expect(counts).toEqual([]);
      if (leave === 'Back') {
        history.replaceState(null, '', '/?school=010000500870');
        window.dispatchEvent(new PopStateEvent('popstate'));
      } else {
        services.home();
      }
      await until(() => {
        expect(counts).toEqual([LIVE_COUNTS]);
      });
      const search = leave === 'Back' ? '?school=010000500870' : '';
      expect(location.search).toBe(search);
      asked[0]?.answer();
      await pass(60_000);
      expect(days).toEqual([]);
      expect(counts).toEqual([LIVE_COUNTS]);
      expect(location.search).toBe(search);
      stop();
    },
  );

  it('a day pressed over live, not there in 30 s, leaves live as it is; pressed again once it can come, it opens', async () => {
    const { services, counts, days, stop } = start();
    await until(() => {
      expect(counts).toEqual([LIVE_COUNTS]);
    });
    services.replay('2026-01-05');
    await pass(30_000);
    asked[0]?.answer();
    await pass(60_000);
    expect(days).toEqual([]);
    expect(counts).toEqual([LIVE_COUNTS]);
    expect(location.search).toBe('');
    services.replay('2026-01-05');
    await until(() => {
      expect(days).toEqual(['2026-01-05']);
    });
    expect(location.search).toBe('?replay=2026-01-05');
    stop();
  });
});

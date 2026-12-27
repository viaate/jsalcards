/**
 * The menu, what it shows, and the line naming the day the map shows, while a file of their code,
 * or one the menu reads, gets no answer: each is asked for again, a press of the menu's button is
 * kept, and the menu shows without what does not come.
 */
import { flushSync } from 'svelte';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDirectory, parsePoints } from '../../data/directory';
import { createDataFiles } from '../../data/files';
import {
  jsonResponse,
  testClosings,
  testDay,
  testMeta,
  testPoints,
} from '../../data/tests/builders';
import type { Basemap } from '../../map/basemap';
import type { Glow } from '../../map/glow-mount';
import { createUrlStore } from '../../state/url-store';
import { boot } from '../boot';

/** SYNTHETIC: the files the code is in, as a build names them. */
vi.mock('virtual:snowlight/files/menu-host', () => ({ default: ['/assets/menu-host-01.js'] }));
vi.mock('virtual:snowlight/files/menu', () => ({ default: ['/assets/menu-01.js'] }));
vi.mock('virtual:snowlight/files/map-day-host', () => ({ default: ['/assets/map-day-01.js'] }));

const SCHOOLS = [
  { id: '010000500870', name: 'First', lon: -86.8, lat: 33.5, district: -1 },
  { id: '010000500871', name: 'Second', lon: -86.6, lat: 33.7, district: -1 },
];
const META = testMeta(SCHOOLS);
const POINTS = parsePoints(testPoints(SCHOOLS, 0), META);
if (POINTS === null) throw new Error('points did not parse');
const DIRECTORY = createDirectory(META, POINTS);
/** SYNTHETIC: on a Monday evening, live has the first school closed that day. */
const LIVE = testClosings('2026-01-13T01:42:00Z', META, [testDay('2026-01-12', [[0, 0]])]);
/** SYNTHETIC: the season's numbers, which the menu has a page of. */
const SEASON = {
  schema_version: 1,
  generated_at: '2026-01-13T12:00:00Z',
  season: '2025-2026',
  through: '2026-01-13',
  days: [
    ['2026-01-05', 10, 4, 0, 1],
    ['2026-01-12', 30, 6, 0, 0],
    ['2026-01-13', 20, 16, 0, 0],
  ],
  states: [
    ['IA', 25, 10, 0, 1],
    ['MO', 35, 16, 0, 0],
  ],
  schools: 51,
  districts: 9,
};
/** SYNTHETIC: the chances given the day before, scored, which the menu has a page of too. */
const RECORD = {
  schema_version: 1,
  generated_at: '2026-01-13T12:00:00Z',
  first_day: '2025-12-01',
  last_day: '2026-01-12',
  leads: [
    {
      lead_days: 1,
      no_school: scored(40, 2),
      delay: scored(0, 0),
    },
  ],
};
/** Chances given under 10%, `outcomes` of them right, and none given above. */
function scored(forecasts: number, outcomes: number) {
  return {
    forecasts,
    outcomes,
    bins: Array.from({ length: 10 }, (_, n) =>
      n === 0 ? [0, 10, forecasts, outcomes] : [n * 10, (n + 1) * 10, 0, 0],
    ),
  };
}

// The page's own files, ready before the tests: their waits are for the page, not for its code.
beforeAll(async () => {
  await Promise.all([
    import('../menu'),
    import('../../ui/menu-host'),
    import('../../ui/map-day-host'),
  ]);
}, 60_000);

/** The file that gets no answer, and its requests, each with the function that answers it. */
let silent = '';
let asked: (() => void)[] = [];
/** Whether its requests are answered from now on. */
let answers = false;

beforeEach(() => {
  silent = '';
  asked = [];
  answers = false;
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'performance'] });
  vi.setSystemTime(new Date('2026-01-13T02:00:00Z'));
  vi.stubGlobal('snowlightLost', vi.fn());
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const body = (): Response =>
        url.startsWith('/assets/')
          ? new Response('export {};')
          : jsonResponse(
              url.includes('closings') ? LIVE : url.includes('/track-record.') ? RECORD : SEASON,
            );
      if (silent === '' || !url.includes(silent)) return Promise.resolve(body());
      return new Promise<Response>((resolve, reject) => {
        asked.push(() => {
          resolve(body());
        });
        if (answers) resolve(body());
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('called off', 'AbortError'));
        });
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
  document.body.innerHTML = '';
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

/** The page; `more` are files it ships beside the usual ones. */
function start(more: readonly string[] = []) {
  const stage = document.createElement('div');
  stage.className = 'stage';
  const button = document.createElement('button');
  stage.append(button);
  document.body.append(stage);
  const controller = new AbortController();
  const services = boot({
    links: createUrlStore(),
    map: Promise.resolve({
      moved: false,
      showSchools: () => undefined,
      controlsChanged: () => undefined,
    } as unknown as Basemap),
    glow: Promise.resolve({
      light: () => undefined,
      dust: () => undefined,
      showSchools: () => undefined,
      select: () => undefined,
      remove: () => undefined,
      lit: null,
      specks: null,
    } as unknown as Glow),
    signal: controller.signal,
    show: () => undefined,
    listId: 'list',
    onResults: () => undefined,
    onCounts: () => undefined,
    onReplay: () => undefined,
    data: {
      files: createDataFiles(
        [
          'live/closings.json',
          'stats/season.json',
          'schools/meta.json',
          'schools/points.bin',
          ...more,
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
  return {
    services,
    press: () => {
      services.toggleMenu(button, () => null);
    },
    /** Whether the button says the menu is open. */
    expanded: () => {
      flushSync();
      return button.getAttribute('aria-expanded') === 'true';
    },
    /** The pages the menu offers, or null while it does not show. */
    menu: () => {
      flushSync();
      const menu = stage.querySelector('.menu');
      return menu === null
        ? null
        : [...menu.querySelectorAll<HTMLElement>('[data-page]')].map((item) => item.dataset.page);
    },
    line: () => {
      flushSync();
      return stage.querySelector('.map-day')?.textContent.trim() ?? null;
    },
    stop: () => {
      controller.abort();
    },
  };
}

/** Whether the menu's code has read the season's file. */
const fetchedSeason = (): boolean =>
  vi.mocked(fetch).mock.calls.some(([url]) => (url as string).includes('/stats/season.'));

describe('the menu whose code gets no answer', () => {
  it('opens once its code comes at the second request, however often its button was pressed', async () => {
    silent = '/menu-host-';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    page.press();
    await pass(2_900);
    expect(page.menu()).toBeNull();
    answers = true;
    await pass(100);
    await until(() => {
      expect(page.menu()).not.toBeNull();
    });
    expect(page.expanded()).toBe(true);
    // From then on each press is its own.
    page.press();
    expect(page.menu()).toBeNull();
    page.press();
    expect(page.menu()).not.toBeNull();
    page.stop();
  });

  it('opens as its first request is answered late, those asked beside it called off', async () => {
    silent = '/menu-host-';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(5_000);
    expect(page.menu()).toBeNull();
    asked[0]?.();
    await until(() => {
      expect(page.menu()).not.toBeNull();
    });
    expect(asked).toHaveLength(2);
    page.stop();
  });

  it('does not open once the wordmark is pressed, and is asked for no more, until the next press', async () => {
    silent = '/menu-host-';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    page.services.home();
    await pass(120_000);
    expect(asked).toHaveLength(1);
    expect(page.menu()).toBeNull();
    answers = true;
    page.press();
    await pass(30_000);
    await until(() => {
      expect(page.menu()).not.toBeNull();
    });
    page.stop();
  });

  it('shows after 10 s without the parts whose code does not come, and with them the next time it opens once it has', async () => {
    silent = '/menu-01';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(5_000);
    // Pressed again as nothing has come of it: it opens all the same.
    page.press();
    await pass(4_900);
    expect(page.menu()).toBeNull();
    await pass(200);
    expect(page.menu()).toEqual(['about']);
    expect(self.snowlightLost).not.toHaveBeenCalled();
    page.press();
    answers = true;
    // Open again, it shows at once as it did, and stays so while it is open.
    page.press();
    expect(page.menu()).toEqual(['about']);
    await pass(3_000);
    await until(() => {
      expect(fetchedSeason()).toBe(true);
    });
    await pass(0);
    expect(page.menu()).toEqual(['about']);
    page.press();
    page.press();
    expect(page.menu()).toEqual(['season', 'about']);
    page.stop();
  });

  it('shows after 10 s without the part whose file does not come', async () => {
    silent = '/stats/season.';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(9_800);
    expect(page.menu()).toBeNull();
    await pass(300);
    expect(page.menu()).toEqual(['about']);
    page.stop();
  });

  it('reads such a file again the next time it opens, and shows what it brings from the opening after that', async () => {
    silent = '/stats/season.';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(10_100);
    expect(page.menu()).toEqual(['about']);
    const before = asked.length;
    await pass(60_000);
    // Nothing is asked while no one opens it.
    expect(asked).toHaveLength(before);
    answers = true;
    page.press();
    page.press();
    // Nothing in it moves while it is open.
    expect(page.menu()).toEqual(['about']);
    await until(() => {
      expect(asked).toHaveLength(before + 1);
    });
    await pass(0);
    expect(page.menu()).toEqual(['about']);
    page.press();
    page.press();
    expect(page.menu()).toEqual(['season', 'about']);
    // Read whole: no opening asks again.
    page.press();
    page.press();
    await pass(30_000);
    expect(page.menu()).toEqual(['season', 'about']);
    expect(asked).toHaveLength(before + 1);
    page.stop();
  });

  it('asks again only for the file that got no answer, and keeps what the others brought', async () => {
    silent = '/track-record.';
    const page = start(['track-record.json']);
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(10_100);
    expect(page.menu()).toEqual(['season', 'about']);
    // From here the record comes, and the season's file would not.
    silent = '/stats/season.';
    asked = [];
    page.press();
    page.press();
    await pass(10_100);
    page.press();
    page.press();
    expect(page.menu()).toEqual(['season', 'record', 'about']);
    expect(asked).toEqual([]);
    page.stop();
  });

  it('shows whole once that file’s second request is answered', async () => {
    silent = '/stats/season.';
    const page = start();
    page.press();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(2_900);
    answers = true;
    await pass(200);
    await until(() => {
      expect(page.menu()).toEqual(['season', 'about']);
    });
    page.stop();
  });
});

describe('the day line whose code gets no answer', () => {
  it('names the day once its code comes at the second request', async () => {
    silent = '/map-day-';
    const page = start();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(2_900);
    expect(page.line()).toBeNull();
    answers = true;
    await pass(100);
    await until(() => {
      expect(page.line()).toBe('Showing Monday');
    });
    expect(self.snowlightLost).not.toHaveBeenCalled();
    page.stop();
  });

  it('names the day as its first request is answered late', async () => {
    silent = '/map-day-';
    const page = start();
    await until(() => {
      expect(asked).toHaveLength(1);
    });
    await pass(20_000);
    expect(page.line()).toBeNull();
    asked[0]?.();
    await until(() => {
      expect(page.line()).toBe('Showing Monday');
    });
    page.stop();
  });
});

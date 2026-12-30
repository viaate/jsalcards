/**
 * The map in words, kept current by the running map (words.ts): made-up schools, and closings
 * files made here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createDataFiles } from '../../data/files';
import type { AppData } from '../data';
import { placesOf, startWords } from '../words';

vi.mock('virtual:snowlight/private-states', () => ({
  PRIVATE_STATES: 'KSVA',
  PRIVATE_SCHOOLS: '01',
}));

/** Two schools of a Kansas district, one of a Missouri one, and two outside any. */
const DIRECTORY = {
  district: Int32Array.from([0, 0, 1, -1, -1]),
  meta: { districts: { ids: ['2000001', '2900001'] } },
} as unknown as Parameters<typeof placesOf>[0];
const STAMP = { generated_on: '2026-10-14', schools: 5, districts: 2 };

const MORNING = new Date('2026-12-08T11:45:00Z');
const file = (at: string, schools: readonly number[]): unknown => ({
  schema_version: 1,
  generated_at: at,
  directory: STAMP,
  days: (schools.length === 0 ? [] : ['2026-12-08']).map((day) => ({
    day,
    gaps: schools.map((school, i) => school - (schools[i - 1] ?? -1) - 1),
    statuses: schools.map(() => 0),
    reasons: schools.map(() => null),
    announced: schools.map(() => null),
    shifts: [],
    clocks: [],
    manual: [],
    details: [],
  })),
});
const FACTS = {
  v: 1,
  at: '2026-12-08T11:30:00Z',
  chance: { none: false, days: ['2026-12-08', '2026-12-09'], over: [['VT', [40, 10]]] },
  directory: STAMP,
  names: {},
};

describe('the map in words', () => {
  let stop = new AbortController();
  /** What the server has; null does not answer. */
  let served: { closings: unknown; facts: unknown };
  let asked: string[];
  const directory = vi.fn(() => Promise.resolve(DIRECTORY));

  beforeEach(() => {
    vi.useFakeTimers({ now: MORNING });
    stop = new AbortController();
    asked = [];
    directory.mockClear();
    served = { closings: file('2026-12-08T11:40:00Z', []), facts: FACTS };
    vi.stubGlobal('fetch', (url: string | URL | Request) => {
      const at = url instanceof Request ? url.url : String(url);
      asked.push(at);
      const body = at.endsWith('pages/now.json') ? served.facts : served.closings;
      if (body === null) return Promise.reject(new TypeError('offline'));
      return Promise.resolve(new Response(JSON.stringify(body)));
    });
    document.body.innerHTML =
      '<section id="words"><p data-at="2026-12-08T11:20Z">Old words.</p></section>';
  });
  afterEach(() => {
    stop.abort();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  const start = (): void => {
    const files = createDataFiles(['live/closings.json'], 'https://map.test/data/');
    const data = {
      files,
      directories: () => Promise.resolve({ get: directory, read: directory }),
    } as unknown as AppData;
    startWords({ data, signal: stop.signal });
  };
  const said = (): string =>
    (document.querySelector('[data-at]')?.textContent ?? '').replace(/\u00a0/gu, ' ');
  const wait = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

  it('writes the day from the live file in place of the build’s words, with links', async () => {
    served.closings = file('2026-12-08T11:40:00Z', [0, 1, 4]);
    start();
    await wait(50);
    expect(said()).toBe(
      'Tue, Dec 8, 2026, 6:40 AM EST. Closings or delays are posted for today (Tue, Dec 8) in 2 states: Kansas (1 district or school) and Virginia (1). More can come in these 2 and in Vermont: open the state’s page. In every other state on the map, each school has the same answer: no closing, delay or remote day found so far for today (Tue, Dec 8), and a snow day chance of 5% or less for today (Tue, Dec 8) and tomorrow (Wed, Dec 9). Each of the 5 schools on Snowlight has its own page, which says what is posted for it. Snowlight doesn’t know school holidays, and some closings can be missing, so check with your school. Alaska and Hawaii are not on the map.',
    );
    expect(
      [...document.querySelectorAll('#words a')].map((link) => link.getAttribute('href')),
    ).toEqual(['/schools/ks/', '/schools/va/', '/schools/vt/']);
  });

  it('asks for no directory while nothing is listed', async () => {
    start();
    await wait(50);
    expect(said()).toContain(
      'Snowlight has found no closing, delay or remote day so far for today',
    );
    expect(directory).not.toHaveBeenCalled();
  });

  it('follows the file through the morning', async () => {
    start();
    await wait(50);
    served.closings = file('2026-12-08T11:47:00Z', [2]);
    await wait(3 * 60_000);
    expect(said()).toMatch(
      /^Tue, Dec 8, 2026, 6:47 AM EST\. .*in 1 state: Missouri \(1 district or school\)\./u,
    );
  });

  it('lets no sentence stand past its time: offline, it goes once the file is 90 minutes old', async () => {
    start();
    await wait(50);
    served = { closings: null, facts: null };
    await wait(80 * 60_000);
    expect(said()).toContain('Snowlight has found no closing');
    await wait(10 * 60_000);
    expect(said()).toBe('');
  });

  it('drops last night’s words at once when the tab is seen again, though no read answers', async () => {
    start();
    await wait(50);
    expect(said()).not.toBe('');
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      await wait(10 * 3_600_000);
      seen.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(said()).toBe('');
    } finally {
      seen.mockRestore();
    }
  });

  it('empties the build’s own words too once they are old, with no answer from the start', async () => {
    served = { closings: null, facts: null };
    start();
    await wait(60_000);
    expect(said()).toBe('Old words.');
    await wait(66 * 60_000);
    expect(said()).toBe('');
  });

  it('keeps no more to itself than one ask of the build’s facts in ten minutes', async () => {
    start();
    await wait(9 * 60_000);
    expect(asked.filter((url) => url.endsWith('pages/now.json'))).toHaveLength(1);
    await wait(3 * 60_000);
    expect(asked.filter((url) => url.endsWith('pages/now.json'))).toHaveLength(2);
  });

  it('leaves a page with no answer in it alone', async () => {
    document.querySelector('[data-at]')?.remove();
    start();
    await wait(5 * 60_000);
    expect(asked).toEqual([]);
  });

  it('knows no private school’s state from a list of another directory’s schools', () => {
    expect(placesOf(DIRECTORY).stateOfSchool(4)).toBe('VA');
    expect(placesOf(DIRECTORY).stateOfSchool(0)).toBeNull();
    expect(placesOf(DIRECTORY, 'KSVA', '011').stateOfSchool(4)).toBeNull();
  });
});

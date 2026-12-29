/**
 * The panel a link opens the page on, read from the school's or district's own small files ahead
 * of the whole ones (app/school.ts readEarly, app/district.ts): it says what it would have said
 * from the whole files, or waits for them. Made-up schools and files.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SchoolRecord } from '../../data/details';
import { createDirectory, parsePoints } from '../../data/directory';
import { createDataFiles, withLiveRoot } from '../../data/files';
import type { OpenedDistrict, PredictionsPart } from '../../data/open';
import {
  brokenResponse,
  jsonResponse,
  testClosings,
  testDay,
  testMeta,
  testPoints,
} from '../../data/tests/builders';
import type { PredictionsFile } from '../../types/generated';
import { watchDistrict } from '../district';
import type { DistrictView } from '../district';
import { EARLY_WAIT_MS, partInUse, partStands, privateRow, watchSchool } from '../school';
import type { EarlySchool, SchoolView } from '../school';

const LIVE = 'https://live.test/v1/';
/** 6 AM in Kansas City on a Monday. */
const NOW = new Date('2026-01-12T12:00:00Z');
const SCHOOLS = [
  { id: '290000100001', name: 'ELM ELEM.', lon: -94.5, lat: 39, district: 0 },
  { id: '290000100002', name: 'OAK HIGH', lon: -94.6, lat: 39.1, district: 0 },
  { id: '290000200001', name: 'ASH MIDDLE', lon: -90.1, lat: 38.7, district: 1 },
];
const META = testMeta(SCHOOLS, ['2900001', '2900002']);
const POINTS = parsePoints(testPoints(SCHOOLS, 2), META);
if (POINTS === null) throw new Error('the points do not read');
const WHOLE = createDirectory(META, POINTS);
const STAMP = { generated_on: META.generated_on, schools: 3, districts: 2 };
const record = (n: number): SchoolRecord => ({
  id: SCHOOLS[n]?.id ?? '',
  index: n,
  name: SCHOOLS[n]?.name ?? '',
  private: false,
  charter: false,
  virtual: false,
  district: { index: 0, id: '2900001', name: 'Test County R-I' },
  street: null,
  city: 'KANSAS CITY',
  state: 'MO',
  zip: null,
  county: null,
  grades: { low: 'KG', high: '05' },
  enrollment: 200,
  phone: null,
  nearby: [],
  directory: STAMP,
});
const near = (n: number): SchoolRecord['nearby'][number] => ({
  id: SCHOOLS[n]?.id ?? '',
  index: n,
  name: SCHOOLS[n]?.name ?? '',
  metres: 900,
  lon: SCHOOLS[n]?.lon ?? 0,
  lat: SCHOOLS[n]?.lat ?? 0,
});
const forecast = (chance: number): object => ({
  state: 'forecast',
  p_no_school: chance,
  p_delay: 0.05,
  reasons: [0],
});
const predictions = (chance: number, made = '2026-01-12T11:50:00Z'): PredictionsFile =>
  ({
    schema_version: 1,
    generated_at: made,
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    zones: ['America/Chicago'],
    districts: [
      { district: 0, time_zone: 'America/Chicago', days: [forecast(chance), forecast(chance)] },
    ],
  }) as unknown as PredictionsFile;
const part = (chance: number, made?: string): PredictionsPart => ({
  ...predictions(chance, made),
  school_rows: [],
});
const CLOSINGS = testClosings('2026-01-12T11:55:00Z', META, [testDay('2026-01-12', [[1, 0]])]);

/** A view's words: what it holds but for its functions. */
const words = (view: unknown): unknown => JSON.parse(JSON.stringify(view)) as unknown;

/** The live files as the live host gives them; a function answers for itself. */
let live: { closings: unknown; whole: unknown };
/** The addresses asked for so far. */
const urls: string[] = [];
const asked = (path: string): number => urls.filter((url) => url.endsWith(path)).length;
const WHOLE_FILE = 'predictions/latest.json';

beforeEach(() => {
  urls.length = 0;
  vi.useFakeTimers({ now: NOW });
  live = { closings: CLOSINGS, whole: predictions(0.4) };
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = input as string;
    urls.push(url);
    const found = url.endsWith(WHOLE_FILE) ? live.whole : live.closings;
    if (typeof found === 'function') return (found as () => Promise<Response>)();
    return Promise.resolve(jsonResponse(found));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const files = (): ReturnType<typeof withLiveRoot> =>
  withLiveRoot(
    createDataFiles(['schools/details/index.0123456789.json'], 'https://snow.test/data/'),
    LIVE,
  );
const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

interface Opened {
  readonly views: (SchoolView | null)[];
  readonly get: ReturnType<typeof vi.fn>;
  answered: number;
  /** The near map is drawn: the rest may come. */
  readonly arrive: () => void;
}
function open(
  early: Partial<{ [K in keyof EarlySchool]: Awaited<EarlySchool[K]> | EarlySchool[K] }>,
  n = 0,
): Opened {
  let arrive = (): void => undefined;
  const later = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  const views: (SchoolView | null)[] = [];
  const get = vi.fn(() => Promise.resolve(record(n)));
  const opened: Opened = { views, get, answered: 0, arrive };
  const stop = watchSchool({
    files: files(),
    details: { get },
    directory: () => Promise.resolve(WHOLE),
    id: record(n).id,
    hint: null,
    onView: (view) => views.push(view),
    timeZone: () => 'America/Chicago',
    later,
    early: {
      record: Promise.resolve(early.record === undefined ? record(n) : early.record),
      part: Promise.resolve(early.part === undefined ? part(0.4) : early.part),
    },
    onAnswer: () => {
      opened.answered += 1;
    },
  });
  cleanups.push(stop);
  return opened;
}
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const stop of cleanups.splice(0)) stop();
});
const never = <T>(): Promise<T> => new Promise(() => undefined);

describe('a linked school’s panel', () => {
  it('says its day from the small files alone, the same as from the whole ones', async () => {
    const early = open({});
    await settle();
    expect(early.answered).toBe(1);
    expect(early.get).not.toHaveBeenCalled();
    expect(asked(WHOLE_FILE)).toBe(0);
    const first = early.views.at(-1);
    expect(first).toMatchObject({ loading: false });
    expect(first?.chance).not.toBeNull();

    const whole = open({ record: null, part: null });
    await settle();
    expect(words(first)).toEqual(words(whole.views.at(-1)));
  });

  it('reads the whole chances file once, after the near map, and says the same then', async () => {
    const early = open({});
    await settle();
    const first = early.views.at(-1);
    await settle(20_000);
    expect(asked(WHOLE_FILE)).toBe(0);
    early.arrive();
    await settle();
    expect(asked(WHOLE_FILE)).toBe(1);
    expect(words(early.views.at(-1))).toEqual(words(first));
  });

  it('says nothing of the day until both the closings and the chances have come', async () => {
    let answer: (response: Response) => void = () => undefined;
    live.closings = () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      });
    // This school is closed today: until the file that says so has come, no chance and no "open".
    const early = open({}, 1);
    await settle(2000);
    expect(early.answered).toBe(0);
    for (const view of early.views)
      expect(view).toMatchObject({ loading: true, status: [], chance: null, facts: [] });
    // Its name comes first, as for a school picked from the search.
    expect(early.views.at(-1)?.name).toBe('Oak High');
    answer(jsonResponse(CLOSINGS));
    await settle();
    expect(early.answered).toBe(1);
    expect(early.views.at(-1)?.status).toMatchObject([{ tone: 'closed' }]);
  });

  it('shows a posted closing at once while its chances never come, and is not done answering', async () => {
    live.whole = () => never<Response>();
    const early = open({ part: never() }, 1);
    await settle();
    expect(early.views.at(-1)).toMatchObject({ loading: false, status: [{ tone: 'closed' }] });
    await settle(EARLY_WAIT_MS + 100);
    expect(early.views.at(-1)).toMatchObject({ status: [{ tone: 'closed' }], chance: null });
    expect(early.answered).toBe(0);
    // One with nothing posted says nothing of its day until then.
    const open0 = open({ part: never() });
    await settle();
    expect(open0.views.at(-1)).toMatchObject({ loading: true, status: [] });
  });

  it('waits for the whole file where the part did not come', async () => {
    const early = open({ part: null });
    await settle();
    expect(asked(WHOLE_FILE)).toBe(1);
    expect(early.answered).toBe(1);
    expect(early.views.at(-1)?.chance).not.toBeNull();
  });

  it('waits for a part a while, then for the whole file', async () => {
    const early = open({ part: never() });
    await settle(EARLY_WAIT_MS - 100);
    expect([early.answered, asked(WHOLE_FILE)]).toEqual([0, 0]);
    await settle(200);
    expect([early.answered, asked(WHOLE_FILE)]).toEqual([1, 1]);
  });

  it('takes no part too old, from the future, or of another directory: the whole file says it', async () => {
    for (const refused of [
      part(0.9, '2026-01-12T10:29:00Z'),
      part(0.9, '2026-01-12T12:16:00Z'),
      { ...part(0.9), directory: { ...STAMP, schools: 4 } },
    ]) {
      const early = open({ part: refused });
      await settle();
      const whole = open({ record: null, part: null });
      await settle();
      expect(words(early.views.at(-1))).toEqual(words(whole.views.at(-1)));
    }
  });

  it('keeps its part over an older whole file, and gives way to a newer one', async () => {
    live.whole = predictions(0.7, '2026-01-12T11:30:00Z');
    const early = open({});
    await settle();
    const own = early.views.at(-1)?.chance;
    early.arrive();
    await settle();
    expect(asked(WHOLE_FILE)).toBe(1);
    expect(words(early.views.at(-1)?.chance)).toEqual(words(own));

    live.whole = predictions(0.7, '2026-01-12T11:58:00Z');
    const next = open({});
    await settle();
    next.arrive();
    await settle();
    expect(words(next.views.at(-1)?.chance)).toMatchObject({ number: '70' });
  });

  it('reads the record from the details where its own file did not come, or never answers', async () => {
    const early = open({ record: null });
    await settle();
    expect(early.get).toHaveBeenCalledTimes(1);
    expect(early.answered).toBe(1);
    expect(early.views.at(-1)?.chance).not.toBeNull();

    const stalled = open({ record: never() });
    await settle(EARLY_WAIT_MS + 100);
    expect(stalled.get).toHaveBeenCalledTimes(1);
    expect(stalled.answered).toBe(1);
  });

  it('reads the whole file beside the closings, not after them, where the part does not stand', async () => {
    live.closings = () => never<Response>();
    open({ part: null });
    await settle();
    expect(asked(WHOLE_FILE)).toBe(1);
  });

  it('asks again for the whole file its turn did not bring, within seconds', async () => {
    live.whole = () => Promise.reject(new TypeError('off'));
    const early = open({});
    await settle();
    early.arrive();
    await settle();
    expect(asked(WHOLE_FILE)).toBe(1);
    live.whole = predictions(0.4);
    await settle(1100);
    expect(asked(WHOLE_FILE)).toBe(2);
  });

  it('has its record kept for a later visit offline, once the near map is drawn', async () => {
    const early = open({});
    await settle();
    expect(early.get).not.toHaveBeenCalled();
    early.arrive();
    await settle();
    expect(early.get).toHaveBeenCalledTimes(1);
  });

  it('asks again for the closings where the first read got no answer, as any panel', async () => {
    live.closings = () => Promise.resolve(brokenResponse());
    const early = open({}, 1);
    await settle();
    expect(early.views.at(-1)?.status).toEqual([]);
    live.closings = CLOSINGS;
    await settle(1000);
    expect(early.views.at(-1)?.status).toMatchObject([{ tone: 'closed' }]);
  });

  it('reads what completes a storm’s why with its answer, and nothing of it on any other day', async () => {
    const reads = async (kind: string, stamp: string): Promise<[number, number]> => {
      const why = {
        base: { kind, points: 40, alert: 'winter_storm_warning', standing: 'usual' },
        reasons: [],
      };
      const day = { ...forecast(0.4), why };
      const early = open({
        part: {
          ...part(0.4),
          standing: stamp,
          districts: [{ district: 0, time_zone: 'America/Chicago', days: [day, day] }],
        } as unknown as PredictionsPart,
      });
      await settle();
      expect(early.answered).toBe(1);
      const before = asked(`standing/${stamp}.json`);
      early.arrive();
      await settle();
      return [before, asked(`standing/${stamp}.json`)];
    };
    expect(await reads('class', 'a1b2c3d4e5f6')).toEqual([1, 1]);
    // The file serves a storm day's rows alone: no other why reads it, near map drawn or not.
    expect(await reads('alert', 'b1b2c3d4e5f6')).toEqual([0, 0]);
  });

  it('says a nearby school is closed with its first answer, and where the whole file never comes', async () => {
    // 6 AM in Kansas City: the same day on every clock of the lower 48, so no zone is needed.
    live.closings = testClosings('2026-01-12T11:55:00Z', META, [
      testDay('2026-01-12', [
        [1, 0],
        [2, 0],
      ]),
    ]);
    live.whole = () => Promise.resolve(new Response('', { status: 404 }));
    const early = open({ record: { ...record(0), nearby: [near(1), near(2)] } });
    await settle();
    expect(early.views.at(-1)?.nearby.map(({ tone }) => tone)).toEqual(['closed', 'closed']);
    early.arrive();
    await settle(60_000);
    expect(early.views.at(-1)?.nearby.map(({ tone }) => tone)).toEqual(['closed', 'closed']);
  });

  it('tells a nearby school’s day by its own district’s clock where the clocks differ', async () => {
    // 4 PM in Kansas City, 2 PM in Los Angeles: tomorrow for one, not yet for all. The school of
    // its own district keeps its clock; the other district's is not known yet.
    vi.setSystemTime(new Date('2026-01-12T22:00:00Z'));
    live.whole = () => Promise.resolve(new Response('', { status: 404 }));
    live.closings = testClosings('2026-01-12T21:55:00Z', META, [
      testDay('2026-01-12', [[2, 0]]),
      testDay('2026-01-13', [
        [1, 0],
        [2, 0],
      ]),
    ]);
    const early = open({
      record: { ...record(0), nearby: [near(1), near(2)] },
      part: part(0.4, '2026-01-12T21:50:00Z'),
    });
    await settle();
    expect(early.views.at(-1)?.nearby.map(({ tone }) => tone)).toEqual(['closed', null]);
    // Nor once the directory is read, while no file says that district's clock.
    early.arrive();
    await settle(60_000);
    expect(early.views.at(-1)?.nearby.map(({ tone }) => tone)).toEqual(['closed', null]);
  });

  it('gives no chance, nor when the next shows, while the closings got no answer', async () => {
    // The day may well be called off: a chance beside no word of it would say it is not.
    live.closings = () => Promise.resolve(brokenResponse());
    for (const early of [open({}, 1), open({ part: null }, 1)]) {
      await settle();
      expect(early.views.at(-1)).toMatchObject({ loading: false, chance: null, waitLine: null });
      early.arrive();
      await settle(60_000);
      expect(early.views.at(-1)).toMatchObject({ loading: false, chance: null, waitLine: null });
      expect(early.views.every((view) => view?.chance === null)).toBe(true);
    }
    // They come at a later read: the closing.
    const early = open({}, 1);
    await settle();
    live.closings = CLOSINGS;
    await settle(1000);
    expect(early.views.at(-1)?.status).toMatchObject([{ tone: 'closed' }]);
  });

  it('gives the chance where the server says it has no closings file', async () => {
    live.closings = () => Promise.resolve(new Response('', { status: 404 }));
    const early = open({}, 0);
    await settle();
    expect(early.views.at(-1)?.chance).not.toBeNull();
  });
});

describe('a linked district’s panel', () => {
  const own: OpenedDistrict = {
    directory: { ...WHOLE, districtIndex: (id) => (id === '2900001' ? 0 : -1) },
    bounds: [-94.6, 39, -94.5, 39.1],
    records: new Map([0, 1].map((n) => [record(n).id, record(n)])),
  };
  const openDistrict = (
    district: OpenedDistrict | null | Promise<OpenedDistrict | null>,
    chances: PredictionsPart | null = part(0.4),
  ): {
    views: (DistrictView | null)[];
    directory: ReturnType<typeof vi.fn>;
    arrive: () => void;
  } => {
    let arrive = (): void => undefined;
    const later = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const views: (DistrictView | null)[] = [];
    const directory = vi.fn(() => Promise.resolve(WHOLE));
    cleanups.push(
      watchDistrict({
        files: files(),
        directory,
        details: { get: (id) => Promise.resolve(own.records.get(id) ?? null) },
        id: '2900001',
        onView: (view) => views.push(view),
        timeZone: () => 'America/Chicago',
        later,
        early: { district: Promise.resolve(district), part: Promise.resolve(chances) },
      }),
    );
    return { views, directory, arrive };
  };

  it('says its day and lists its schools without the whole directory, which comes after', async () => {
    const early = openDistrict(own);
    await settle();
    const first = early.views.at(-1);
    expect(early.directory).not.toHaveBeenCalled();
    expect(asked(WHOLE_FILE)).toBe(0);
    expect(first).toMatchObject({ loading: false, count: 2 });
    expect(first?.schools.map(({ tone }) => tone)).toContain('closed');
    early.arrive();
    await settle();
    expect(early.directory).toHaveBeenCalledTimes(1);
    expect(words(early.views.at(-1))).toEqual(words(first));

    const whole = openDistrict(null, null);
    await settle();
    expect(words(whole.views.at(-1))).toEqual(words(first));
  });

  it('shows a posted closing from its own file while its chances never come', async () => {
    live.whole = () => never<Response>();
    const early = openDistrict(own, null);
    await settle();
    expect(early.directory).not.toHaveBeenCalled();
    expect(early.views.at(-1)).toMatchObject({ loading: false, count: 2, chance: null });
    expect(early.views.at(-1)?.schools.map(({ tone }) => tone)).toContain('closed');
  });

  it('names the district next door only once the whole directory says its name', async () => {
    // Its own file holds this district alone: the other's name there is nobody's.
    const day = forecast(0.4);
    const entry = { district: 0, time_zone: 'America/Chicago', neighbors: [1], days: [day, day] };
    live.closings = testClosings('2026-01-12T11:55:00Z', META, [
      { ...testDay('2026-01-12', [[2, 0]]), announced: [30] },
    ]);
    const early = openDistrict(own, {
      ...part(0.4),
      districts: [entry],
    } as unknown as PredictionsPart);
    live.whole = {
      ...predictions(0.4),
      districts: [entry],
    };
    const said = (): string => JSON.stringify(early.views.at(-1));
    await settle();
    expect(early.views.at(-1)?.chance).not.toBeNull();
    expect(said()).not.toContain('District 2900002');
    early.arrive();
    await settle();
    expect(said()).toContain('District 2900002');
  });

  it('gives no chance while the closings got no answer', async () => {
    live.closings = () => Promise.resolve(brokenResponse());
    for (const early of [openDistrict(own), openDistrict(null, null)]) {
      await settle();
      early.arrive();
      await settle(60_000);
      expect(early.views.at(-1)).toMatchObject({ loading: false, chance: null, waitLine: null });
      expect(early.views.every((view) => view?.chance === null)).toBe(true);
    }
  });

  it('reads the whole files at once where the live files point into another directory', async () => {
    live.closings = { ...CLOSINGS, directory: { ...STAMP, generated_on: '2026-01-11' } };
    const early = openDistrict(own);
    await settle();
    expect(early.directory).toHaveBeenCalledTimes(1);
    expect(asked(WHOLE_FILE)).toBe(1);
  });

  it('does not wait for good on a file that never answers', async () => {
    const early = openDistrict(never());
    await settle(EARLY_WAIT_MS + 100);
    expect(early.directory).toHaveBeenCalledTimes(1);
    expect(early.views.at(-1)).toMatchObject({ loading: false });
  });
});

describe('a part of the chances', () => {
  it('says where each of its private schools stands in the whole file’s list', () => {
    const schools = [{ school: 7 }, { school: 9 }] as unknown as NonNullable<
      PredictionsFile['schools']
    >;
    const few = { ...part(0.4), schools, school_rows: [5, 12] };
    expect([7, 9, 8].map((school) => privateRow(few, school))).toEqual([5, 12, null]);
    expect(privateRow({ ...predictions(0.4), schools }, 9)).toBe(1);
  });

  it('stands only for a school its id finds it by', () => {
    expect(partStands(part(0.4), record(0), NOW)).toBe(true);
    // A school whose district is not the one its id starts with is in another district's part.
    const moved = { ...record(0), district: { index: 1, id: '2900002', name: 'B' } };
    expect(partStands(part(0.4), moved, NOW)).toBe(false);
  });

  it('is in use until a whole file as new is read', () => {
    expect(partInUse(part(0.4), null)).toBe(true);
    expect(partInUse(part(0.4), predictions(0.4))).toBe(false);
    expect(partInUse(part(0.4), predictions(0.4, '2026-01-12T11:00:00Z'))).toBe(true);
  });
});

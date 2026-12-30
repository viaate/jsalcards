/**
 * The district a link or a pick opens, from a made-up directory, school records, closings and
 * predictions files: the storm, its chances and its closings are invented for these tests.
 *
 * Monday Jan 12, 2026, 9:05 PM in Kansas City. Tuesday: Kansas City 33 gives 64%, Center 58
 * 31%. Kansas City 33's Zeta and the private Delta canceled Tuesday.
 */
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { copy } from '../../copy';
import { format } from '../../copy-format';
import { pagesFormat } from '../../copy-pages';
import type { DetailsSource, SchoolRecord } from '../../data/details';
import { createDirectory, parsePoints } from '../../data/directory';
import type { Directory } from '../../data/directory';
import { createDataFiles } from '../../data/files';
import { toldZones } from '../../data/live';
import { schoolOutlook, schoolStatus } from '../../data/school-day';
import type { ReplayOn } from '../../data/replay';
import { testPoints } from '../../data/tests/builders';
import type { ClosingsFile, DirectoryStamp, PredictionsFile } from '../../types/generated';
import { districtTurn, districtView, watchDistrict } from '../district';
import type { DistrictInput, DistrictView } from '../district';
import { namesOf, schoolView } from '../school';

const ZONE = 'America/Chicago';
const NOW = new Date('2026-01-13T03:05:00Z');
const STAMP: DirectoryStamp = { generated_on: '2026-01-05', schools: 7, districts: 3 };
const DISTRICTS = [
  { index: 0, id: '2916400', name: 'KANSAS CITY 33' },
  { index: 1, id: '2908250', name: 'CENTER 58' },
  { index: 2, id: '2011640', name: 'Shawnee Mission Pub Sch' },
] as const;
const KC33 = '2916400';

function school(
  index: number,
  id: string,
  name: string,
  district: number | null,
  lon: number,
  lat: number,
): SchoolRecord & { lon: number; lat: number } {
  return {
    id,
    index,
    name,
    private: district === null,
    charter: false,
    virtual: false,
    district: district === null ? null : (DISTRICTS[district] ?? null),
    street: null,
    city: 'KANSAS CITY',
    state: 'MO',
    zip: '64111',
    county: 'Jackson County',
    grades: { low: 'KG', high: '05' },
    enrollment: 400,
    phone: null,
    nearby: [],
    directory: STAMP,
    lon,
    lat,
  };
}

/** The directory's order: Kansas City 33's Zeta is listed after the private schools' ids. */
const SCHOOLS = [
  school(0, '291640000002', 'BETA EL', 0, -94.59, 39.05),
  school(1, '291640000001', 'ALPHA EL', 0, -94.58, 39.06),
  school(2, '290825000003', 'GAMMA EL', 1, -94.57, 39.07),
  school(3, 'A0000001', 'DELTA ACADEMY', null, -94.56, 39.08),
  school(4, 'A0000002', 'EPSILON SCHOOL', null, -94.55, 39.09),
  school(5, '291640000006', 'ZETA EL', 0, -94.6, 39.04),
  school(6, '201164000007', 'ETA EL', 2, -94.62, 39.03),
];
const RECORDS = new Map<string, SchoolRecord | null>(SCHOOLS.map((record) => [record.id, record]));

function directory(): Directory {
  const meta = {
    schema_version: 1 as const,
    generated_on: STAMP.generated_on,
    count: SCHOOLS.length,
    ids: SCHOOLS.map((one) => one.id),
    names: SCHOOLS.map((one) => one.name),
    districts: { ids: DISTRICTS.map((d) => d.id), names: DISTRICTS.map((d) => d.name) },
    school_years: { public: '2024-2025', private: '2023-2024' },
  };
  const points = parsePoints(
    testPoints(
      SCHOOLS.map((one) => ({
        id: one.id,
        name: one.name,
        lon: one.lon,
        lat: one.lat,
        district: one.district?.index ?? -1,
        kind: one.private ? 1 : 0,
      })),
      DISTRICTS.length,
    ),
    meta,
  );
  if (points === null) throw new Error('points did not parse');
  return createDirectory(meta, points);
}
const DIRECTORY = directory();

/** Tuesday's closings, posted Monday evening at 8:30 PM: Delta (private) and Kansas City 33's Zeta. */
function closings(rows: readonly (readonly [school: number, status: number])[]): ClosingsFile {
  let before = -1;
  return {
    schema_version: 1,
    generated_at: '2026-01-13T03:00:00Z',
    directory: STAMP,
    days: [
      {
        day: '2026-01-13',
        gaps: rows.map(([at]) => {
          const gap = at - before - 1;
          before = at;
          return gap;
        }),
        statuses: rows.map(([, status]) => status),
        announced: rows.map(() => 30),
        reasons: rows.map(() => 0),
        shifts: [],
        clocks: [],
        manual: [],
        details: [],
      },
    ],
  } as unknown as ClosingsFile;
}
const CLOSINGS = closings([
  [3, 0],
  [5, 0],
]);

function forecast(chance: number): unknown {
  return {
    state: 'forecast',
    p_no_school: chance,
    p_delay: 0.1,
    reasons: [0],
    previous: null,
    announces_at: '2026-01-13T11:30:00Z',
    buses_at: '2026-01-13T13:00:00Z',
    hours: {
      kind: 'snow_total',
      start: '2026-01-13T03:00:00Z',
      values: [0, 0.2, 0.6, 1.1, 1.8, 3.3, 4.8, 6.3, 7.1, 7.5, 7.5],
      low: 6,
      high: 9,
      heavy: { first: 5, last: 7 },
    },
    why: {
      base: {
        kind: 'similar_days',
        points: Math.round(chance * 100),
        borrowed: false,
        live: false,
      },
      reasons: [],
    },
    record: null,
    events: [],
  };
}

const PREDICTIONS = {
  schema_version: 1,
  generated_at: '2026-01-13T03:00:00Z',
  directory: STAMP,
  days: ['2026-01-12', '2026-01-13'],
  districts: [
    {
      district: 0,
      time_zone: ZONE,
      neighbors: [1],
      days: [{ state: 'no_threat' }, forecast(0.64)],
    },
    {
      district: 1,
      time_zone: ZONE,
      neighbors: [0],
      days: [{ state: 'no_threat' }, forecast(0.31)],
    },
    {
      district: 2,
      time_zone: ZONE,
      neighbors: [],
      days: [{ state: 'no_threat' }, { state: 'no_threat' }],
    },
  ],
} as unknown as PredictionsFile;

const FILES = createDataFiles(
  ['predictions/latest.json', 'live/closings.json', 'schools/meta.json', 'schools/points.bin'],
  'https://snow.test/data/',
);

function input(overrides: Partial<DistrictInput> = {}): DistrictInput {
  const live = overrides.live ?? { closings: CLOSINGS, covered: null, predictions: PREDICTIONS };
  return {
    id: KC33,
    directory: DIRECTORY,
    settled: true,
    records: RECORDS,
    live,
    shipped: true,
    told: toldZones(FILES, STAMP, live.predictions),
    now: NOW,
    timeZone: ZONE,
    ...overrides,
  };
}

function view(overrides: Partial<DistrictInput> = {}): DistrictView {
  const found = districtView(input(overrides));
  if (found === null) throw new Error('no district view');
  return found;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the district panel’s view', () => {
  it('names the district as the school panel does, with its state and how many schools it has', () => {
    const found = view();
    expect(found.name).toBe('Kansas City 33');
    expect(found.state).toBe('MO');
    expect(found.stateName).toBe('Missouri');
    expect(found.count).toBe(3);
    expect(found.size).toBe(format.schools(3));
    expect(found.size).toBe('3 schools');
    expect(found.heading).toBe('3 schools');
    expect(found.loading).toBe(false);
    // What its page's title and description say, for the tab while the panel is open.
    expect(pagesFormat.districtTitle(found.name, found.state ?? '')).toBe(
      'Kansas City 33, MO: school closings today and tomorrow, snow day chance | Snowlight',
    );
  });

  it('names its own page, under its first school’s state where its id names none', () => {
    expect(view().page).toBe('/districts/mo/kansas-city-33-2916400/');
    const meta = DIRECTORY.meta;
    const ids = meta.districts.ids.map((id) => (id === KC33 ? '5900001' : id));
    const directory = {
      ...DIRECTORY,
      meta: { ...meta, districts: { ...meta.districts, ids } },
      districtIndex: (id: string) => ids.indexOf(id),
    };
    expect(view({ id: '5900001', directory }).page).toBe('/districts/mo/kansas-city-33-5900001/');
    expect(view({ id: '5900001', directory, records: new Map() }).page).toBeUndefined();
    // A record that does not say its state (data/open.ts) gives no address, never one without it.
    const unsaid = new Map(
      [...RECORDS].map(([school, record]) => [school, record && { ...record, state: '' }] as const),
    );
    expect(view({ id: '5900001', directory, records: unsaid }).page).toBeUndefined();
  });

  it('lists every school of the district by name, with what it is once its record is read', () => {
    const found = view();
    expect(found.schools.map((row) => [row.id, row.name])).toEqual([
      ['291640000001', 'Alpha Elementary'],
      ['291640000002', 'Beta Elementary'],
      ['291640000006', 'Zeta Elementary'],
    ]);
    expect(found.schools[0]?.kind).toBe(
      `${copy.detail.publicSchool} · ${format.grades('KG', '05')}`,
    );
    // Where the directory puts it, for the map to go there.
    expect(found.schools[0]?.lon).toBeCloseTo(-94.58, 6);
    expect(found.schools[0]?.lat).toBeCloseTo(39.06, 6);
    // Before the records are read (or with none), the list is there all the same.
    const bare = view({ records: new Map() });
    expect(bare.schools.map((row) => row.kind)).toEqual([null, null, null]);
    expect(bare.schools.map((row) => row.name)).toEqual(found.schools.map((row) => row.name));
  });

  it('says each school’s own status in its row where they differ, counted over the list as the map lights them', () => {
    const found = view();
    // Only Zeta canceled Tuesday: no line for the whole district.
    expect(found.status).toEqual([]);
    const zeta = found.schools.find((row) => row.id === '291640000006');
    expect(zeta?.tone).toBe('closed');
    expect(zeta?.lines).toHaveLength(1);
    expect(zeta?.lines[0]).toMatch(/^Closed tomorrow · Winter storm · Posted /u);
    expect(found.schools.filter((row) => row.id !== zeta?.id).map((row) => row.lines)).toEqual([
      [],
      [],
    ]);
    expect(found.counts).toEqual([{ status: 'closed', text: '1 closed' }]);
    // The file's time, said once over the list.
    expect(found.updated).toBe(format.updatedAt(new Date('2026-01-13T03:00:00Z'), ZONE, NOW));
    expect(found.updated).toMatch(/^Updated 9:00\sPM$/u);
  });

  it('says once what every school of the district says the same, in the school panel’s words', () => {
    const all = closings([
      [0, 0],
      [1, 0],
      [3, 0],
      [5, 0],
    ]);
    const found = view({ live: { closings: all, covered: null, predictions: PREDICTIONS } });
    const alpha = schoolView({
      id: '291640000001',
      hint: null,
      record: RECORDS.get('291640000001') ?? null,
      settled: true,
      status: schoolStatus({
        school: 1,
        directory: STAMP,
        closings: all,
        covered: null,
        now: NOW,
        timeZone: ZONE,
      }),
      outlook: schoolOutlook({
        district: 0,
        directory: STAMP,
        shipped: true,
        predictions: PREDICTIONS,
        now: NOW,
      }),
      zone: ZONE,
      closings: all,
      names: namesOf(DIRECTORY),
      now: NOW,
      timeZone: ZONE,
    });
    expect(found.status).toEqual(alpha?.status);
    expect(found.status.map((line) => line.headline)).toEqual(['Closed tomorrow']);
    expect(found.schools.every((row) => row.lines.length === 0)).toBe(true);
    expect(found.counts).toEqual([{ status: 'closed', text: '3 closed' }]);
    expect(found.updated).toMatch(/^Updated 9:00\sPM$/u);
    // Every school decided Tuesday, and Monday is spent: no chance, as each school's panel has none.
    expect(alpha?.chance).toBeNull();
    expect(found.chance).toBeNull();
  });

  it('says the day once where the schools differ only in when each posted it, each row its own time', () => {
    const all = closings([
      [0, 0],
      [1, 0],
      [3, 0],
      [5, 0],
    ]);
    const day = all.days[0];
    if (day === undefined) throw new Error('no day');
    const posted = {
      ...all,
      days: [{ ...day, announced: day.announced.map((at, n) => (at ?? 0) + n) }],
    };
    const found = view({ live: { closings: posted, covered: null, predictions: PREDICTIONS } });
    expect(found.status.map((line) => line.headline)).toEqual(['Closed tomorrow']);
    expect(found.status.map((line) => line.note)).toEqual(['Winter storm']);
    const rows = found.schools.map((row) => row.lines);
    expect(
      rows.every((lines) => lines.length === 1 && (lines[0] ?? '').startsWith('Posted ')),
    ).toBe(true);
    expect(new Set(rows.map((lines) => lines[0])).size).toBe(rows.length);
    expect(found.counts).toEqual([{ status: 'closed', text: '3 closed' }]);
  });

  it('gives the district’s chance exactly as a school of it with no status of its own shows it', () => {
    const found = view();
    const alpha = schoolView({
      id: '291640000001',
      hint: null,
      record: RECORDS.get('291640000001') ?? null,
      settled: true,
      status: schoolStatus({
        school: 1,
        directory: STAMP,
        closings: CLOSINGS,
        covered: null,
        now: NOW,
        timeZone: ZONE,
      }),
      outlook: schoolOutlook({
        district: 0,
        directory: STAMP,
        shipped: true,
        predictions: PREDICTIONS,
        now: NOW,
      }),
      zone: ZONE,
      closings: CLOSINGS,
      names: namesOf(DIRECTORY),
      now: NOW,
      timeZone: ZONE,
    });
    expect(alpha?.chance).not.toBeNull();
    expect(found.chance).not.toBeNull();
    expect(found.chance?.number).toBe('64');
    expect(found.chance?.meaning).toBe('Chance of no school Tuesday');
    // The same section, word for word: its number, timeline, chart and why.
    expect(JSON.stringify(found.chance)).toBe(JSON.stringify(alpha?.chance));
    expect(found.chance?.status).toEqual([]);
    expect(found.chance?.why).not.toBeNull();
  });

  it('gives no chance, and says nothing of one, with no predictions file or for a past day', () => {
    // A build with no predictions file: the day that is today everywhere tells each school's day.
    const live = { closings: CLOSINGS, covered: null, predictions: null };
    const none = view({ shipped: false, live, told: null });
    expect(none.chance).toBeNull();
    expect(JSON.stringify({ ...none, chance: undefined })).not.toMatch(/%|[Cc]hance|forecast/u);
    // Its statuses all the same.
    expect(none.schools.find((row) => row.id === '291640000006')?.lines).toEqual([
      expect.stringMatching(/^Closed tomorrow · /u),
    ]);
    // A past day on the map: each school by the replay, and no chance.
    const replay: ReplayOn = {
      day: '2024-01-16',
      lookup: (id: string) => (id === '291640000002' ? { status: 1, reason: 0 } : null),
    } as unknown as ReplayOn;
    const past = view({ replay });
    expect(past.chance).toBeNull();
    expect(past.tallyLabel).toBe(format.replayDay('2024-01-16'));
    expect(past.schools.map((row) => row.tone)).toEqual([null, 'delayed', null]);
    expect(past.counts).toEqual([{ status: 'delayed', text: '1 delayed' }]);
    expect(past.updated).toBeNull();
  });

  it('says that nothing is posted only where no school of it has anything, with its file’s time', () => {
    expect(view().quiet).toBeUndefined();
    const live = { closings: { ...CLOSINGS, days: [] }, covered: null, predictions: PREDICTIONS };
    expect(view({ live }).quiet).toEqual({
      day: expect.stringMatching(/^2026-01-1\d$/u) as string,
      updated: expect.stringMatching(/^Updated /u) as string,
    });
    const other = { ...CLOSINGS.directory, schools: CLOSINGS.directory.schools + 1 };
    expect(
      view({ live: { ...live, closings: { ...live.closings, directory: other } } }).quiet,
    ).toBeUndefined();
  });

  it('is loading until the directory is read, and nothing for a district it does not hold', () => {
    expect(districtView(input({ directory: null, settled: false }))).toMatchObject({
      id: KC33,
      name: '',
      loading: true,
      schools: [],
      chance: null,
    });
    expect(districtView(input({ directory: null, settled: true }))).toBeNull();
    expect(districtView(input({ id: '2900001' }))).toBeNull();
  });

  it('turns with the map’s lights and the chance’s day, without a read', () => {
    // 9:05 PM: the next turn is the visitor's midnight (the counts' heading), before 7 AM buses.
    const turn = districtTurn(input());
    expect(turn?.toISOString()).toBe('2026-01-13T06:00:00.000Z');
    expect(districtTurn(input({ directory: null }))).toBeNull();
  });
});

describe('watching a district', () => {
  it('reads the directory, the live files and its schools’ records, and shows each step', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            (url instanceof Request ? url.url : url.toString()).includes('predictions')
              ? PREDICTIONS
              : CLOSINGS,
          ),
        ),
      ),
    );
    const get = vi.fn((id: string) => Promise.resolve(RECORDS.get(id) ?? null));
    const details: DetailsSource = { get };
    const directoryOf = vi.fn(() => Promise.resolve(DIRECTORY));
    const views: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: FILES,
      directory: directoryOf,
      details,
      id: KC33,
      onView: (next) => views.push(next),
      now: () => NOW,
      timeZone: () => ZONE,
    });
    await vi.waitFor(() => {
      expect(views.at(-1)?.schools[0]?.kind).toMatch(/^Public school/u);
    });
    stop();
    expect(views[0]).toMatchObject({ loading: true, name: '' });
    expect(views.at(-1)?.name).toBe('Kansas City 33');
    expect(views.at(-1)?.chance?.number).toBe('64');
    // Its own three schools' records, and no other school's.
    expect(get.mock.calls.map(([id]) => id).sort()).toEqual([
      '291640000001',
      '291640000002',
      '291640000006',
    ]);
    // The directory the live files point into.
    expect(directoryOf).toHaveBeenCalledWith(STAMP);
  });

  it('says for a link what its schools posted from its own small file, while its chances are on their way', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(JSON.stringify(CLOSINGS))));
    const directoryOf = vi.fn(() => Promise.resolve(DIRECTORY));
    const onAnswer = vi.fn();
    let give: (part: null) => void = () => undefined;
    const seen: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: createDataFiles(['live/closings.json'], 'https://link.snow.test/data/'),
      directory: directoryOf,
      early: {
        district: Promise.resolve({
          directory: { ...DIRECTORY },
          bounds: null as never,
          records: new Map(SCHOOLS.map((record) => [record.id, record])),
        }),
        part: new Promise((resolve) => {
          give = resolve;
        }),
      },
      later: new Promise<void>(() => undefined),
      onAnswer,
      id: KC33,
      onView: (next) => seen.push(next),
      now: () => new Date('2026-01-13T10:00:00Z'),
      timeZone: () => ZONE,
    });
    await vi.waitFor(() => {
      expect(seen.at(-1)).toMatchObject({
        name: 'Kansas City 33',
        loading: false,
        chance: null,
        counts: [{ status: 'closed' }],
      });
    });
    // The map around it and the whole directory wait for all of the answer.
    expect(onAnswer).not.toHaveBeenCalled();
    give(null);
    await vi.waitFor(() => {
      expect(onAnswer).toHaveBeenCalledTimes(1);
    });
    expect(directoryOf).not.toHaveBeenCalled();
    stop();
    fetchSpy.mockRestore();
  });

  it('says what its schools posted as soon as the closings and the directory are in, and the chance when its file comes', async () => {
    let answer: (response: Response) => void = () => undefined;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      (url instanceof Request ? url.url : url.toString()).includes('predictions')
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : Promise.resolve(new Response(JSON.stringify(CLOSINGS))),
    );
    const directoryOf = vi.fn(() => Promise.resolve(DIRECTORY));
    const get = vi.fn((id: string) => Promise.resolve(RECORDS.get(id) ?? null));
    const seen: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: createDataFiles(
        ['predictions/latest.json', 'live/closings.json'],
        'https://slow.snow.test/data/',
      ),
      directory: directoryOf,
      details: { get },
      id: KC33,
      onView: (next) => seen.push(next),
      // 4 AM in Kansas City: every US clock is on Tuesday, so no school waits for its zone.
      now: () => new Date('2026-01-13T10:00:00Z'),
      timeZone: () => ZONE,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(seen.at(-1)).toMatchObject({
      name: 'Kansas City 33',
      loading: false,
      chance: null,
      counts: [{ status: 'closed' }],
    });
    answer(new Response(JSON.stringify({ ...PREDICTIONS, generated_at: '2026-01-13T09:55:00Z' })));
    await vi.waitFor(() => {
      expect(seen.at(-1)?.chance?.number).toBe('64');
    });
    stop();
    // Each file, the directory and each school's record read once.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(directoryOf).toHaveBeenCalledTimes(1);
    expect(directoryOf).toHaveBeenCalledWith(STAMP);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('reads the directory again after a read that got no answer, saying it is reading meanwhile, never that there is no such district', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            (url instanceof Request ? url.url : url.toString()).includes('predictions')
              ? PREDICTIONS
              : CLOSINGS,
          ),
        ),
      ),
    );
    // The first read gets no answer (the glow's read of it failed, and this one with it).
    let reads = 0;
    const directoryOf = vi.fn(() =>
      ++reads === 1 ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(DIRECTORY),
    );
    const views: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: FILES,
      directory: directoryOf,
      details: { get: (id) => Promise.resolve(RECORDS.get(id) ?? null) },
      id: KC33,
      onView: (next) => views.push(next),
      now: () => NOW,
      timeZone: () => ZONE,
    });
    onTestFinished(stop);
    await vi.advanceTimersByTimeAsync(500);
    expect(directoryOf).toHaveBeenCalledTimes(1);
    expect(views.every((view) => view?.loading === true)).toBe(true);
    // A while later (app/tries.ts TRY_TIMES) it is read again, and the district shows.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(directoryOf).toHaveBeenCalledTimes(2);
    expect(views.at(-1)?.name).toBe('Kansas City 33');
    expect(views).not.toContain(null);
    expect(views.at(-1)).not.toHaveProperty('unread');
    stop();
  });

  it('says which of its live files did not come, for what its own page was served with, until they do', async () => {
    vi.useFakeTimers();
    let lost = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      if (lost) return Promise.reject(new TypeError('Failed to fetch'));
      const chances = (url instanceof Request ? url.url : url.toString()).includes('predictions');
      return Promise.resolve(new Response(JSON.stringify(chances ? PREDICTIONS : CLOSINGS)));
    });
    const views: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: createDataFiles(
        ['predictions/latest.json', 'live/closings.json'],
        'https://lost.snow.test/data/',
      ),
      directory: () => Promise.resolve(DIRECTORY),
      details: { get: (id) => Promise.resolve(RECORDS.get(id) ?? null) },
      id: KC33,
      onView: (next) => views.push(next),
      now: () => NOW,
      timeZone: () => ZONE,
    });
    onTestFinished(stop);
    await vi.advanceTimersByTimeAsync(500);
    expect(views.at(-1)).toMatchObject({ loading: false, status: [], unread: 'closings' });
    lost = false;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(views.at(-1)?.unread).toBeUndefined();
    stop();
  });

  it('shows nothing, and asks no more, where the server answers with no directory', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(CLOSINGS))),
    );
    const directoryOf = vi.fn(() => Promise.resolve(null));
    const views: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: FILES,
      directory: directoryOf,
      id: KC33,
      onView: (next) => views.push(next),
      now: () => NOW,
      timeZone: () => ZONE,
    });
    onTestFinished(stop);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(views.at(-1)).toBeNull();
    // The one the live files name, then the one the page reads: once each.
    expect(directoryOf).toHaveBeenCalledTimes(2);
    stop();
  });

  it('reads a school\u2019s record again after a read that got no answer, so its lines come', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(CLOSINGS))),
    );
    // The records' first reads get no answer (the shard's request was dropped), the next do.
    let failing = true;
    const get = vi.fn((id: string) =>
      failing
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve(RECORDS.get(id) ?? null),
    );
    const views: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: FILES,
      directory: () => Promise.resolve(DIRECTORY),
      details: { get },
      id: KC33,
      onView: (next) => views.push(next),
      now: () => NOW,
      timeZone: () => ZONE,
    });
    onTestFinished(stop);
    await vi.advanceTimersByTimeAsync(500);
    // The list is there, each school without what it is.
    expect(views.at(-1)?.schools.map((row) => row.kind)).toEqual([null, null, null]);
    expect(get).toHaveBeenCalledTimes(3);
    failing = false;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(get).toHaveBeenCalledTimes(6);
    expect(views.at(-1)?.schools[0]?.kind).toBe(
      `${copy.detail.publicSchool} · ${format.grades('KG', '05')}`,
    );
    // Once each has come, none is read again.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(get).toHaveBeenCalledTimes(6);
    stop();
  });

  it('shows nothing for a district the directory does not hold', async () => {
    const views: (DistrictView | null)[] = [];
    const stop = watchDistrict({
      files: createDataFiles(
        ['schools/meta.json', 'schools/points.bin'],
        'https://snow.test/data/',
      ),
      directory: () => Promise.resolve(DIRECTORY),
      id: '2900001',
      onView: (next) => views.push(next),
      now: () => NOW,
      timeZone: () => ZONE,
    });
    await vi.waitFor(() => {
      expect(views.at(-1)).toBeNull();
    });
    stop();
  });
});

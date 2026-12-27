/**
 * When a panel asks for a place's habit (data/habit.ts) and when it says nothing: the block jokes
 * about snow days, so it has no place beside a flood, a hurricane or an outage. Every school,
 * district, closing and chance here is made up.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DetailsSource, SchoolRecord } from '../../data/details';
import { createDirectory, parsePoints } from '../../data/directory';
import { createDataFiles } from '../../data/files';
import type { ReplayOn } from '../../data/replay';
import { NO_STATUS } from '../../data/school-day';
import type { DayOutlook, Outlook, SchoolStatus, StatusRow } from '../../data/school-day';
import {
  jsonResponse,
  testClosings,
  testDay,
  testMeta,
  testPoints,
} from '../../data/tests/builders';
import type { PredictionsFile } from '../../types/generated';
import { districtView, watchDistrict } from '../district';
import type { DistrictView } from '../district';
import { habitsRoot, namesOf, schoolView, watchSchool } from '../school';
import type { SchoolView, ViewInput } from '../school';

const ROOT = 'https://snow.test/data/';
const HABITS = `${ROOT}predictions/habits/`;
const WAIT = { timeout: 4_000 };
const ZONE = 'America/Chicago';
/** Monday noon in Kansas City. */
const NOON = new Date('2026-01-12T18:00:00Z');
const TODAY = '2026-01-12';
const TOMORROW = '2026-01-13';

// District 0 has two schools; district 1 is next door with two; district 2 is far away.
const SCHOOLS = [
  { id: '990004800001', name: 'MAPLE STREET SCHOOL', lon: -94.6, lat: 39, district: 0 },
  { id: '990004800002', name: 'MAPLE STREET HIGH', lon: -94.6, lat: 39, district: 0 },
  { id: '990017500001', name: 'NEXT DOOR ELEM.', lon: -94.5, lat: 39, district: 1 },
  { id: '990017500002', name: 'NEXT DOOR HIGH', lon: -94.5, lat: 39, district: 1 },
  { id: '990030200001', name: 'FAR AWAY ELEM.', lon: -95.7, lat: 39, district: 2 },
];
const META = testMeta(SCHOOLS, ['9900048', '9900175', '9900302']);
const points = parsePoints(testPoints(SCHOOLS, 3), META);
if (points === null) throw new Error('no points');
const DIRECTORY = createDirectory(META, points);
const NAMES = namesOf(DIRECTORY);
const STAMP = { generated_on: META.generated_on, schools: 5, districts: 3 };

const RECORD: SchoolRecord = {
  id: '990004800001',
  index: 0,
  name: 'MAPLE STREET SCHOOL',
  private: false,
  charter: false,
  virtual: false,
  district: { index: 0, id: '9900048', name: 'MAPLE STREET SCHOOLS' },
  street: null,
  city: 'MAPLE STREET',
  state: 'MO',
  zip: null,
  county: null,
  grades: { low: 'KG', high: '05' },
  enrollment: null,
  phone: null,
  nearby: [],
  directory: STAMP,
};

const [WINTER, ICE, COLD, FLOOD, HURRICANE, STORMS, HEAT, POWER] = [0, 1, 2, 3, 4, 5, 6, 7];
const row = (reason: number | null, status = 0): StatusRow => ({
  status: status as StatusRow['status'],
  reason: reason,
  announcedAt: null,
  shiftMinutes: null,
  clockMinute: null,
  manual: false,
  details: [],
});
const today = (reason: number | null, status = 0): SchoolStatus => ({
  today: row(reason, status),
  tomorrow: null,
});

type Row = readonly [school: number, reason: number | null];
const closings = (days: Record<string, readonly Row[]>, generated = '2026-01-12T17:55:00Z') =>
  testClosings(
    generated,
    META,
    Object.entries(days).map(([on, rows]) => ({
      ...testDay(
        on,
        rows.map(([school]) => [school, 0] as const),
      ),
      reasons: rows.map(([, reason]) => reason as 0 | null),
    })),
  );

const QUIET = { state: 'no_threat' } as const;
const storm = (reasons: readonly number[], heads: number | null = null): DayOutlook =>
  ({
    state: 'forecast',
    noSchool: 0.4,
    delay: 0.1,
    reasons,
    detail:
      heads === null
        ? null
        : { why: { base: { kind: 'similar_days' }, reasons: [{ kind: 'outlook', heads }] } },
  }) as unknown as DayOutlook;
const outlookOf = (first: DayOutlook, second: DayOutlook = QUIET): Outlook => ({
  today: first,
  tomorrow: second,
  neighbors: [1],
  timeZone: ZONE,
});

const PUBLIC_ASK = {
  root: HABITS,
  id: '9900048',
  whose: 'public',
  charter: false,
  closedToday: false,
};

function view(over: Partial<ViewInput> = {}): SchoolView {
  const found = schoolView({
    id: RECORD.id,
    hint: null,
    record: RECORD,
    settled: true,
    status: NO_STATUS,
    outlook: outlookOf(QUIET),
    zone: ZONE,
    closings: null,
    names: NAMES,
    now: NOON,
    timeZone: ZONE,
    habits: HABITS,
    ...over,
  });
  if (found === null) throw new Error('no view');
  return found;
}
/** Whether the panel asks for the school's habit. */
const asks = (over: Partial<ViewInput> = {}): boolean => view(over).habit !== undefined;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('what a school’s panel asks with', () => {
  it('asks with its district’s id, and with a private school’s own', () => {
    expect(view().habit).toEqual(PUBLIC_ASK);
    expect(view({ record: { ...RECORD, charter: true } }).habit).toEqual({
      ...PUBLIC_ASK,
      charter: true,
    });
    const own = { ...RECORD, id: 'A9900107', private: true, district: null };
    expect(view({ id: own.id, record: own }).habit).toEqual({
      ...PUBLIC_ASK,
      id: 'A9900107',
      whose: 'private',
    });
  });

  it('asks nothing without the habit files’ folder, and holds no word of it: the way it is off', () => {
    for (const habits of [null, undefined]) {
      const off = view(habits === null ? { habits } : { habits: null });
      expect('habit' in off).toBe(false);
    }
  });

  it('asks nothing for a school with no building, none with no district, and none while loading', () => {
    expect(asks({ record: { ...RECORD, virtual: true } })).toBe(false);
    expect(asks({ record: { ...RECORD, district: null } })).toBe(false);
    expect('habit' in view({ record: null, settled: false })).toBe(false);
  });

  it('asks nothing on a past day of the map', () => {
    const replay = { day: '2026-01-05', lookup: () => null } as unknown as ReplayOn;
    expect(asks({ replay })).toBe(false);
  });

  it('says the school is closed today, only for a closing of today', () => {
    expect(view({ status: today(WINTER) }).habit?.closedToday).toBe(true);
    expect(view({ status: today(null) }).habit?.closedToday).toBe(true);
    // Late, at home, open, or closed only tomorrow: not closed today.
    expect(view({ status: today(WINTER, 1) }).habit?.closedToday).toBe(false);
    expect(view({ status: today(WINTER, 2) }).habit?.closedToday).toBe(false);
    expect(view({ status: { today: 'open', tomorrow: null } }).habit?.closedToday).toBe(false);
    expect(view({ status: { today: null, tomorrow: row(WINTER) } }).habit?.closedToday).toBe(false);
  });
});

describe('the days the block has no place on', () => {
  it('stands beside snow, ice, cold and a closing with no reason, and beside no other', () => {
    for (const reason of [WINTER, ICE, COLD, null]) {
      expect([reason, asks({ status: today(reason) })]).toEqual([reason, true]);
    }
    // Flood, hurricane, severe storms, heat, an outage, and a cause the page has no words for.
    for (const reason of [FLOOD, HURRICANE, STORMS, HEAT, POWER, 8, 13, 255]) {
      expect([reason, asks({ status: today(reason) })]).toEqual([reason, false]);
      // Tomorrow's and a later day's closing as well: each has its line on the panel.
      expect(asks({ status: { today: null, tomorrow: row(reason) } })).toBe(false);
      const later = [{ day: '2026-01-15', row: row(reason) }];
      expect(asks({ status: { today: null, tomorrow: null, later } })).toBe(false);
      // A late start for it too.
      expect(asks({ status: today(reason, 1) })).toBe(false);
    }
  });

  it('is hidden where the forecast file has the place under a hurricane or tropical storm', () => {
    expect(asks({ outlook: outlookOf(storm([WINTER])) })).toBe(true);
    // Its warning, today or tomorrow, whatever else the day names.
    expect(asks({ outlook: outlookOf(storm([HURRICANE])) })).toBe(false);
    expect(asks({ outlook: outlookOf(QUIET, storm([WINTER, HURRICANE])) })).toBe(false);
    for (const reason of [FLOOD, STORMS, HEAT, POWER]) {
      expect(asks({ outlook: outlookOf(storm([reason])) })).toBe(false);
    }
    // Its watch, as the outlook line of the why names it (4 and 5); a winter storm watch is not one.
    for (const [heads, shown] of [
      [1, true],
      [4, false],
      [5, false],
    ] as const) {
      expect([heads, asks({ outlook: outlookOf(QUIET, storm([0], heads)) })]).toEqual([
        heads,
        shown,
      ]);
    }
  });

  it('is hidden where a school of its own district or of one next door is off for a flood, a hurricane or storms', () => {
    for (const reason of [FLOOD, HURRICANE, STORMS]) {
      for (const on of [TODAY, TOMORROW]) {
        for (const school of [1, 2]) {
          const file = closings({ [on]: [[school, reason]] });
          expect([on, school, asks({ closings: file })]).toEqual([on, school, false]);
        }
        // Far away, it is another place's weather.
        expect(asks({ closings: closings({ [on]: [[4, reason]] }) })).toBe(true);
      }
      // Yesterday's, or a day past tomorrow's, is not the day's.
      expect(asks({ closings: closings({ '2026-01-11': [[2, reason]] }) })).toBe(true);
    }
    // One building's outage next door is not the area's weather, and snow is what the joke is on.
    for (const reason of [WINTER, ICE, COLD, POWER, null, 99]) {
      const file = closings({ [TODAY]: [[2, reason]] });
      expect([reason, asks({ closings: file })]).toEqual([reason, true]);
    }
  });

  it('waits while it is not known whose a flood in the file is, and not for a file with none', () => {
    const flood = closings({ [TODAY]: [[4, FLOOD]] });
    expect(asks({ closings: flood, names: null })).toBe(false);
    expect(asks({ closings: flood, names: NAMES })).toBe(true);
    expect(asks({ closings: closings({ [TODAY]: [[2, 0]] }), names: null })).toBe(true);
    // A file for another directory points at other schools.
    const other = { ...flood, directory: { ...flood.directory, generated_on: '2025-12-01' } };
    expect(asks({ closings: other })).toBe(true);
  });
});

describe('what a district’s panel asks with', () => {
  const district = (over: Partial<Parameters<typeof districtView>[0]> = {}): DistrictView => {
    const found = districtView({
      id: '9900048',
      directory: DIRECTORY,
      settled: true,
      live: { closings: null, covered: null, predictions: null },
      shipped: true,
      told: null,
      now: NOON,
      timeZone: ZONE,
      habits: HABITS,
      ...over,
    });
    if (found === null) throw new Error('no district view');
    return found;
  };
  const live = (days: Record<string, readonly Row[]>) => ({
    closings: closings(days),
    covered: null,
    predictions: null,
  });

  it('asks with the district’s id, as the district’s own', () => {
    expect(district().habit).toEqual({ ...PUBLIC_ASK, whose: 'district' });
  });

  it('is off without the folder, on a past day of the map and while it loads', () => {
    expect('habit' in district({ habits: null })).toBe(false);
    const replay = { day: '2026-01-05', lookup: () => null } as unknown as ReplayOn;
    expect('habit' in district({ replay })).toBe(false);
    expect('habit' in district({ directory: null, settled: false })).toBe(false);
  });

  it('says it is closed today only where every school of it is', () => {
    const both = live({
      [TODAY]: [
        [0, 0],
        [1, 0],
      ],
    });
    expect(district({ live: both }).habit?.closedToday).toBe(true);
    expect(district({ live: live({ [TODAY]: [[0, 0]] }) }).habit?.closedToday).toBe(false);
  });

  it('is hidden by one school’s flood or outage, and by a flood next door', () => {
    expect(district({ live: live({ [TODAY]: [[1, FLOOD]] }) }).habit).toBeUndefined();
    expect(district({ live: live({ [TODAY]: [[1, POWER]] }) }).habit).toBeUndefined();
    // Next door: its outlook in the predictions file names its neighbors.
    const predictions = {
      schema_version: 1,
      generated_at: '2026-01-12T17:00:00Z',
      directory: STAMP,
      days: [TODAY, TOMORROW],
      districts: [{ district: 0, time_zone: ZONE, neighbors: [1], days: [QUIET, QUIET] }],
    } as unknown as PredictionsFile;
    const near = { ...live({ [TODAY]: [[2, FLOOD]] }), predictions };
    expect(district({ live: near }).habit).toBeUndefined();
    const snow = { ...live({ [TODAY]: [[2, 0]] }), predictions };
    expect(district({ live: snow }).habit).toBeDefined();
    const far = { ...live({ [TODAY]: [[4, FLOOD]] }), predictions };
    expect(district({ live: far }).habit).toBeDefined();
  });
});

describe('where the habit files are', () => {
  const files = createDataFiles(['predictions/latest.json'], ROOT);
  const named = (habits: unknown) => habitsRoot(files, { habits } as unknown as PredictionsFile);

  it('are beside the predictions file, once it names them', () => {
    expect(named('0a1b2c3d4e5f')).toBe(HABITS);
    expect(habitsRoot(createDataFiles([], ROOT), { habits: 'x' } as never)).toBeNull();
  });

  it('are nowhere without the stamp', () => {
    expect(habitsRoot(files, null)).toBeNull();
    for (const none of [undefined, null, '', 0, true, {}]) expect(named(none)).toBeNull();
  });
});

describe('a panel kept open', () => {
  /** Each panel's own: a page keeps the files it read, for the panels after it. */
  const filesOf = () =>
    createDataFiles(
      ['live/closings.json', 'predictions/latest.json', 'schools/details/index.0123456789.json'],
      ROOT,
    );
  const DETAILS: DetailsSource = { get: () => Promise.resolve(RECORD) };
  const predictions = (over: Record<string, unknown> = {}) => ({
    schema_version: 1,
    generated_at: '2026-01-12T17:55:00Z',
    directory: STAMP,
    days: [TODAY, TOMORROW],
    districts: [{ district: 0, time_zone: ZONE, neighbors: [1], days: [QUIET, QUIET] }],
    ...over,
  });
  /** The network, with these two files and any other by a part of its address; every address asked
   * for. */
  function network(
    file: unknown,
    chances: unknown,
    others: Readonly<Record<string, unknown>> = {},
  ): string[] {
    const asked: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((request) => {
      const url = request instanceof Request ? request.url : request.toString();
      asked.push(url);
      const other = Object.keys(others).find((part) => url.includes(part));
      if (other !== undefined) return Promise.resolve(jsonResponse(others[other]));
      return Promise.resolve(jsonResponse(url.includes('predictions') ? chances : file));
    });
    return asked;
  }
  const watch = (directory: () => Promise<typeof DIRECTORY>) => {
    const views: (SchoolView | null)[] = [];
    const stop = watchSchool({
      files: filesOf(),
      details: DETAILS,
      id: RECORD.id,
      hint: null,
      onView: (next) => views.push(next),
      now: () => NOON,
      timeZone: () => ZONE,
      directory,
    });
    return { views, stop };
  };

  it('asks once the predictions file names the files, and never without the stamp', async () => {
    for (const [habits, asked] of [
      [{ habits: '0a1b2c3d4e5f' }, PUBLIC_ASK],
      [{}, undefined],
    ] as const) {
      network(closings({}), predictions(habits));
      const { views, stop } = watch(() => Promise.resolve(DIRECTORY));
      await vi.waitFor(() => {
        expect(views.at(-1)?.kind).toBe('Public school · K–5');
      }, WAIT);
      expect(views.at(-1)?.habit).toEqual(asked);
      stop();

      const seen: (DistrictView | null)[] = [];
      const stopDistrict = watchDistrict({
        files: filesOf(),
        directory: () => Promise.resolve(DIRECTORY),
        id: '9900048',
        onView: (next) => seen.push(next),
        now: () => NOON,
        timeZone: () => ZONE,
      });
      await vi.waitFor(() => {
        expect(seen.at(-1)?.loading).toBe(false);
      }, WAIT);
      expect(seen.at(-1)?.habit).toEqual(
        asked === undefined ? undefined : { ...asked, whose: 'district' },
      );
      stopDistrict();
    }
  });

  it('reads the directory to hear whose a flood is, and only where there is one and the files are named', async () => {
    for (const [habits, rows, reads, shown] of [
      [{ habits: 's' }, [[4, FLOOD]], 1, true],
      [{ habits: 's' }, [[2, FLOOD]], 1, false],
      [{ habits: 's' }, [[4, 0]], 0, true],
      // Off: the same reads as a panel that knows nothing of the block.
      [{}, [[4, FLOOD]], 0, false],
    ] as const) {
      network(closings({ [TODAY]: rows }), predictions(habits));
      const directory = vi.fn(() => Promise.resolve(DIRECTORY));
      const { views, stop } = watch(directory);
      await vi.waitFor(() => {
        expect(views.at(-1)?.kind).toBe('Public school · K–5');
        expect(directory).toHaveBeenCalledTimes(reads);
        expect(views.at(-1)?.habit !== undefined).toBe(shown);
      }, WAIT);
      // What it says it keeps saying: a moment later too.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(directory).toHaveBeenCalledTimes(reads);
      expect(views.at(-1)?.habit !== undefined).toBe(shown);
      stop();
    }
  });

  describe('where the district’s own past moves its chance', () => {
    const FILE = '7c4cc6e710a6';
    const level = (now: number) => ({
      prior: now,
      fit: now,
      now,
      storms: 0,
      q: 0.1,
      alpha: 0,
      tau: 1,
    });
    const none = { advisory: [], warning: [], cold: [] };
    const columns = [null, null, null];
    /** SYNTHETIC: a standing file that gives district 0 nine points on a storm warning day. */
    const standing = (history: readonly (readonly number[])[]) => ({
      schema_version: 1,
      directory: STAMP,
      stamp: FILE,
      ref: { advisory: 4, warning: 1.4, cold: 0.3 },
      levels: { advisory: level(25), warning: level(57), cold: level(77) },
      winter: columns,
      flags: [0, 0, 0],
      usual: { advisory: columns, warning: columns },
      alone: { advisory: columns, warning: columns },
      region: none,
      held: none,
      record: none,
      record_sum: { advisory: [0, 0, 0], warning: [0, 0, 0], cold: [0, 0, 0] },
      private: { rows: [], of: [], record: none, held: none },
      ...(history.length === 0 ? {} : { history }),
    });
    const OWN = [0, 6, 4, 9, 7, 5, 3, 25, 57];
    const stormy = (points: number, base: Record<string, unknown> = {}) => ({
      standing: FILE,
      habits: '0a1b2c3d4e5f',
      districts: [
        {
          district: 0,
          time_zone: ZONE,
          neighbors: [1],
          days: [
            QUIET,
            {
              state: 'forecast',
              p_no_school: points / 100,
              p_delay: 0.1,
              reasons: [WINTER],
              why: {
                base: { kind: 'class', points, alert: 'winter_storm_warning', ...base },
                fc: 0,
              },
            },
          ],
        },
      ],
    });
    /** SYNTHETIC: the habit file of 9900048's part, with its row. */
    const habits = {
      schema_version: 1,
      part: 9900048 % 127,
      parts: 127,
      districts: [['9900048', 4, 8, 6, 0, 3, 7, 5, 0]],
      schools: [],
    };
    const pastOf = (seen: SchoolView | DistrictView | null | undefined) =>
      seen?.chance?.why?.rows.find((one) => one.key === 'history');
    const COUNTS = 'No school on 6 of 8 storm days. Nearby: about 3 of the same 8.';
    const ALONE = 'Next to districts nearby, storm by storm, that raises this chance.';

    it('reads its counts once, and says them only where the block does not', async () => {
      // A flood next door hides the block; its own row still says what it did.
      for (const [rows, text, block] of [
        [[], '', true],
        [[[2, FLOOD]], COUNTS, false],
      ] as const) {
        const asked = network(closings({ [TODAY]: rows }), predictions(stormy(66)), {
          '/standing/': standing([OWN]),
          '/habits/': habits,
        });
        const { views, stop } = watch(() => Promise.resolve(DIRECTORY));
        await vi.waitFor(() => {
          expect(pastOf(views.at(-1))?.text).toBe(text);
          expect(views.at(-1)?.habit !== undefined).toBe(block);
          expect(views.at(-1)?.chance?.why?.headline).toContain('had no school more often than');
        }, WAIT);
        expect(pastOf(views.at(-1))?.number).toBe('+9');
        expect(asked.filter((url) => url.includes('/habits/')).length).toBeLessThanOrEqual(1);
        stop();

        const seen: (DistrictView | null)[] = [];
        const stopDistrict = watchDistrict({
          files: filesOf(),
          directory: () => Promise.resolve(DIRECTORY),
          id: '9900048',
          onView: (next) => seen.push(next),
          now: () => NOON,
          timeZone: () => ZONE,
        });
        await vi.waitFor(() => {
          expect(pastOf(seen.at(-1))?.text).toBe(text);
          expect(seen.at(-1)?.habit !== undefined).toBe(block);
        }, WAIT);
        stopDistrict();
      }
    });

    it('says it without counts where the predictions file names no habit files', async () => {
      const asked = network(closings({}), predictions({ ...stormy(66), habits: undefined }), {
        '/standing/': standing([OWN]),
        '/habits/': habits,
      });
      const { views, stop } = watch(() => Promise.resolve(DIRECTORY));
      await vi.waitFor(() => {
        expect(pastOf(views.at(-1))?.text).toBe(ALONE);
      }, WAIT);
      expect(asked.some((url) => url.includes('/habits/'))).toBe(false);
      expect(views.at(-1)?.habit).toBeUndefined();
      stop();
    });

    it('has no such row, and reads no counts for one, where the standing file has none', async () => {
      const asked = network(closings({}), predictions(stormy(57)), {
        '/standing/': standing([]),
        '/habits/': habits,
      });
      const { views, stop } = watch(() => Promise.resolve(DIRECTORY));
      await vi.waitFor(() => {
        expect(views.at(-1)?.chance?.why?.rows.map((one) => one.key)).toEqual(['start']);
        expect(asked.some((url) => url.includes('/standing/'))).toBe(true);
      }, WAIT);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(asked.some((url) => url.includes('/habits/'))).toBe(false);
      stop();
    });

    it('reads the standing file for an alert day of a state’s own record too', async () => {
      const base = { kind: 'state_record', state: 'OH', alert: undefined, weather: 'advisory' };
      const asked = network(closings({}), predictions(stormy(54, base)), {
        '/standing/': standing([OWN]),
        '/habits/': habits,
      });
      const { views, stop } = watch(() => Promise.resolve(DIRECTORY));
      await vi.waitFor(() => {
        expect(pastOf(views.at(-1))?.number).toBe('+6');
      }, WAIT);
      expect(asked.some((url) => url.includes('/standing/'))).toBe(true);
      expect(views.at(-1)?.chance?.why?.rows[0]?.text).toBe(
        'In Ohio, days like this close more schools than in most states. So the chance starts at 48%.',
      );
      stop();
    });
  });
});

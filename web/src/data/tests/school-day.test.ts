import { describe, expect, it } from 'vitest';

import type {
  ClosingsDay,
  ClosingsFile,
  CoveredFile,
  PredictionsFile,
} from '../../types/generated';
import { NO_DETAIL } from '../forecast-detail';
import {
  NO_STATUS,
  PREDICTIONS_AHEAD_MS,
  PREDICTIONS_FRESH_MS,
  covers,
  nextDay,
  parseCovered,
  parsePredictions,
  quietDay,
  schoolOutlook,
  schoolStatus,
} from '../school-day';
import { testClosings, testDay, testMeta } from './builders';
import type { TestSchool } from './builders';

/** Made up for these tests. */
const SCHOOLS: TestSchool[] = [
  { id: '010000500870', name: 'First', lon: -86.8, lat: 33.5, district: 0 },
  { id: '010000500871', name: 'Second', lon: -86.6, lat: 33.7, district: 0 },
  { id: '010000500872', name: 'Third', lon: -86.5, lat: 33.8, district: 0 },
  { id: 'A1900000', name: 'Fourth', lon: -94.6, lat: 39.0, district: -1 },
];
const META = testMeta(SCHOOLS, ['0100005']);
const STAMP = { generated_on: META.generated_on, schools: 4, districts: 1 };
/** Noon in Alabama, 18:00 UTC on Jan 12: the same day everywhere in the contiguous US. */
const NOON = new Date('2026-01-12T18:00:00Z');
const GENERATED = '2026-01-12T17:40:00Z';
const ZONE = 'America/Chicago';
/** A forecast's chance section parts, all left out but how its 34% adds up. */
const NO_PARTS = {
  previous: null,
  announces_at: null,
  buses_at: null,
  hours: null,
  why: { base: { kind: 'similar_days', points: 34, borrowed: false, live: false }, reasons: [] },
  record: null,
  events: [],
} as const;

function covered(ranges: CoveredFile['ranges'], generatedAt = GENERATED): CoveredFile {
  return { schema_version: 1, generated_at: generatedAt, directory: STAMP, ranges };
}

/** A delayed row with its time columns filled in, set by the site's team, then a closed one. */
function delayedDay(day: string): ClosingsDay {
  return {
    day,
    gaps: [1, 0],
    statuses: [1, 0],
    announced: [45, null],
    reasons: [1, null],
    shifts: [120],
    clocks: [600],
    manual: [0],
    details: [[0, [3, 8]]],
  };
}

describe('reading covered.json and predictions', () => {
  it('reads covered ranges and finds a school in them', () => {
    const file = covered([
      [0, 1],
      [3, 3],
    ]);
    expect(parseCovered(file)).toEqual(file);
    expect([0, 1, 2, 3, 4].map((school) => covers(file, school))).toEqual([
      true,
      true,
      false,
      true,
      false,
    ]);
    // Ranges touching or out of order have another encoding: refused.
    expect(
      parseCovered(
        covered([
          [0, 1],
          [2, 3],
        ]),
      ),
    ).toBeNull();
    expect(parseCovered(covered([[3, 1]]))).toBeNull();
    expect(parseCovered({ ...file, generated_at: 'today' })).toBeNull();
  });

  it('reads a predictions file of consecutive days and checked forecasts', () => {
    const file: PredictionsFile = {
      schema_version: 1,
      generated_at: GENERATED,
      directory: STAMP,
      days: ['2026-01-12', '2026-01-13'],
      districts: [
        {
          district: 0,
          time_zone: ZONE,
          neighbors: [],
          days: [
            { state: 'forecast', p_no_school: 0.34, p_delay: 0.12, reasons: [0, 1], ...NO_PARTS },
            { state: 'no_threat' },
          ],
        },
      ],
    };
    expect(parsePredictions(file)).toEqual(file);
    // Each district in a time zone this browser knows.
    const zoned = (time_zone: unknown) => ({
      ...file,
      districts: file.districts.map((entry) => ({ ...entry, time_zone })),
    });
    expect(parsePredictions(zoned('Mars/Olympus_Mons'))).toBeNull();
    expect(parsePredictions(zoned(undefined))).toBeNull();
    // A certainty, or a day with no number: never in the file.
    const day = (value: unknown) => ({
      ...file,
      districts: [{ ...file.districts[0], days: [value, { state: 'no_threat' }] }],
    });
    expect(
      parsePredictions(day({ state: 'forecast', p_no_school: 1, p_delay: 0, reasons: [0] })),
    ).toBeNull();
    expect(parsePredictions(day({ state: 'not_enough_data' }))).toBeNull();
    // A forecast without its reasons list: the contract always writes it, even empty.
    expect(parsePredictions(day({ state: 'forecast', p_no_school: 0.3, p_delay: 0 }))).toBeNull();
    expect(parsePredictions({ ...file, days: ['2026-01-12', '2026-01-14'] })).toBeNull();
    expect(
      parsePredictions({
        ...file,
        districts: [
          { district: 0, time_zone: ZONE, days: [{ state: 'forecast', p_no_school: 1.2 }, file] },
        ],
      }),
    ).toBeNull();
    expect(
      parsePredictions({ ...file, districts: [{ district: 0, time_zone: ZONE, days: [] }] }),
    ).toBeNull();
    // The private schools' section: each school's zone by its place in the file's zones, its
    // days by their place in the shared outlooks.
    const outlook = { state: 'forecast', p_no_school: 0.01, p_delay: 0, reasons: [] };
    const privateFile = {
      ...file,
      schools: [{ school: 3, zone: 0, days: [0, 1] }],
      outlooks: [outlook, { state: 'no_threat' }],
      zones: [ZONE],
    };
    expect(parsePredictions(privateFile)).toEqual(privateFile);
    const school = (entry: unknown, zones: unknown = [ZONE]) => ({
      ...privateFile,
      schools: [entry],
      zones,
    });
    expect(parsePredictions(school({ school: 3, zone: 1, days: [0, 1] }))).toBeNull();
    expect(parsePredictions(school({ school: 3, days: [0, 1] }))).toBeNull();
    expect(parsePredictions(school({ school: 3, time_zone: ZONE, days: [0, 1] }))).toBeNull();
    expect(
      parsePredictions(school({ school: 3, zone: 0, days: [0, 1] }, ['Mars/Olympus_Mons'])),
    ).toBeNull();
    expect(parsePredictions(school({ school: 3, zone: 0, days: [0, 2] }))).toBeNull();
    expect(nextDay('2026-02-28')).toBe('2026-03-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
  });
});

describe('a school’s status', () => {
  const closings = testClosings(GENERATED, META, [
    testDay('2026-01-12', [[0, 0]]),
    delayedDay('2026-01-13'),
  ]);

  it('reads its row today and tomorrow, every column', () => {
    expect(
      schoolStatus({ school: 0, directory: STAMP, closings, covered: null, now: NOON }),
    ).toEqual({
      today: {
        status: 0,
        reason: 0,
        announcedAt: null,
        shiftMinutes: null,
        clockMinute: null,
        manual: false,
        details: [],
      },
      tomorrow: null,
    });
    expect(
      schoolStatus({ school: 1, directory: STAMP, closings, covered: null, now: NOON }),
    ).toEqual({
      today: null,
      tomorrow: {
        status: 1,
        reason: 1,
        announcedAt: new Date('2026-01-12T16:55:00Z'),
        shiftMinutes: 120,
        clockMinute: 600,
        manual: true,
        details: [3, 8],
      },
    });
    expect(
      schoolStatus({ school: 2, directory: STAMP, closings, covered: null, now: NOON }).tomorrow,
    ).toMatchObject({ status: 0, shiftMinutes: null, clockMinute: null, manual: false });
  });

  it('reads its rows for the days after tomorrow, earliest first, and none where it has none', () => {
    const later = testClosings(GENERATED, META, [
      testDay('2026-01-15', [[0, 2]]),
      testDay('2026-01-12', [[0, 0]]),
      testDay('2026-01-14', [
        [0, 0],
        [2, 1],
      ]),
    ]);
    const status = schoolStatus({
      school: 0,
      directory: STAMP,
      closings: later,
      covered: null,
      now: NOON,
    });
    // Closed today, and the days after tomorrow: Wednesday closed, Thursday remote.
    expect(status.today).toMatchObject({ status: 0 });
    expect(status.tomorrow).toBeNull();
    expect(status.later?.map(({ day, row }) => [day, row.status])).toEqual([
      ['2026-01-14', 0],
      ['2026-01-15', 2],
    ]);
    // A school with no row after tomorrow has no later days at all.
    expect(
      schoolStatus({ school: 1, directory: STAMP, closings: later, covered: null, now: NOON }),
    ).not.toHaveProperty('later');
  });

  it("reads a row's plain details, and none from a file without the column or a bad one", () => {
    const day = delayedDay('2026-01-13');
    const today = testDay('2026-01-12', [[0, 0]]);
    const file = (details: unknown): ClosingsFile => ({
      ...closings,
      days: [today, { ...day, details } as unknown as ClosingsDay],
    });
    const tomorrow = (found: ClosingsFile) =>
      schoolStatus({ school: 1, directory: STAMP, closings: found, covered: null, now: NOON })
        .tomorrow?.details;
    expect(tomorrow(file([[0, [3, 8]]]))).toEqual([3, 8]);
    expect(tomorrow(file([[1, [15]]]))).toEqual([]);
    const old = Object.fromEntries(
      Object.entries(day).filter(([key]) => key !== 'details'),
    ) as unknown as ClosingsDay;
    expect(Object.hasOwn(old, 'details')).toBe(false);
    expect(tomorrow({ ...closings, days: [today, old] })).toEqual([]);
    for (const bad of [
      'x',
      [[0]],
      [[0, []]],
      [[0, [8, 3]]],
      [[0, [3, 3]]],
      [[0, [22]]],
      [[0, ['3']]],
      [
        [1, [3]],
        [0, [8]],
      ],
      [[-1, [3]]],
    ]) {
      expect(tomorrow(file(bad))).toEqual([]);
    }
    // A column that does not read never hides the status.
    expect(
      schoolStatus({ school: 1, directory: STAMP, closings: file('x'), covered: null, now: NOON })
        .tomorrow?.status,
    ).toBe(1);
  });

  it('says open only where the school was checked today and has no row', () => {
    const checked = covered([[0, 3]]);
    const status = (school: number, file: CoveredFile | null, now = NOON) =>
      schoolStatus({ school, directory: STAMP, closings, covered: file, now });
    expect(status(3, checked)).toEqual({ today: 'open', tomorrow: null });
    // Closed today is closed, checked or not; open is only ever today.
    expect(status(0, checked).today).toMatchObject({ status: 0 });
    expect(status(1, checked)).toMatchObject({ today: 'open', tomorrow: { status: 1 } });
    // Not checked, checked with another file, or checked another day: nothing said.
    expect(status(3, covered([[0, 2]]))).toEqual(NO_STATUS);
    expect(status(3, covered([[0, 3]], '2026-01-12T17:45:00Z'))).toEqual(NO_STATUS);
    const yesterday = testClosings('2026-01-11T17:40:00Z', META, []);
    expect(
      schoolStatus({
        school: 3,
        directory: STAMP,
        closings: yesterday,
        covered: covered([[0, 3]], '2026-01-11T17:40:00Z'),
        now: NOON,
      }),
    ).toEqual(NO_STATUS);
    expect(status(3, null)).toEqual(NO_STATUS);
  });

  it('reads the school’s own today in its time zone, overnight too', () => {
    // 11 PM Monday in Kansas City: the country is not on one day, but the school is.
    const overnight = new Date('2026-01-13T05:00:00Z');
    const at = (timeZone: string | null) =>
      schoolStatus({
        school: 1,
        directory: STAMP,
        closings,
        covered: null,
        now: overnight,
        timeZone,
      });
    expect(at(null)).toEqual(NO_STATUS);
    expect(at(ZONE)).toMatchObject({ today: null, tomorrow: { status: 1 } });
    // Midnight has come in New York: its today is Tuesday.
    expect(at('America/New_York')).toMatchObject({ today: { status: 1 }, tomorrow: null });
  });

  it('says nothing overnight, without a file, or from another directory’s file', () => {
    const overnight = new Date('2026-01-13T05:00:00Z');
    expect(
      schoolStatus({ school: 0, directory: STAMP, closings, covered: null, now: overnight }),
    ).toEqual(NO_STATUS);
    expect(
      schoolStatus({ school: 0, directory: STAMP, closings: null, covered: null, now: NOON }),
    ).toEqual(NO_STATUS);
    expect(
      schoolStatus({
        school: 0,
        directory: { ...STAMP, generated_on: '2026-01-06' },
        closings,
        covered: null,
        now: NOON,
      }),
    ).toEqual(NO_STATUS);
  });
});

describe('the day a panel says nothing is posted for', () => {
  const file = (generatedAt: string): ClosingsFile => testClosings(generatedAt, META, []);

  it('is the day the map shows the school, its tomorrow from 3:30 PM, as its page has it', () => {
    expect(quietDay(file(GENERATED), NOON, ZONE)).toBe('2026-01-12');
    const quietAt = (at: string): string | null => quietDay(file(at), new Date(at), ZONE);
    expect(quietAt('2026-01-12T21:29:00Z')).toBe('2026-01-12');
    expect(quietAt('2026-01-12T21:30:00Z')).toBe('2026-01-13');
    expect(quietAt('2026-01-13T05:59:00Z')).toBe('2026-01-13');
    expect(quietAt('2026-01-13T06:00:00Z')).toBe('2026-01-13');
  });

  it('is Monday from 3:30 PM on a Friday through the weekend, and Tuesday from then', () => {
    const quietAt = (at: string): string | null => quietDay(file(at), new Date(at), ZONE);
    expect(quietAt('2026-01-16T21:29:00Z')).toBe('2026-01-16');
    expect(quietAt('2026-01-16T21:30:00Z')).toBe('2026-01-19');
    expect(quietAt('2026-01-17T22:00:00Z')).toBe('2026-01-19');
    expect(quietAt('2026-01-18T22:00:00Z')).toBe('2026-01-19');
    expect(quietAt('2026-01-19T21:30:00Z')).toBe('2026-01-20');
    expect(quietDay(file('2026-01-17T17:40:00Z'), new Date('2026-01-17T18:00:00Z'), ZONE)).toBe(
      '2026-01-19',
    );
    expect(quietDay(file('2026-01-18T17:40:00Z'), new Date('2026-01-18T18:00:00Z'), ZONE)).toBe(
      '2026-01-19',
    );
  });

  it('is none where the file is of another day, or not there: then nobody can say', () => {
    expect(quietDay(null, NOON, ZONE)).toBeNull();
    expect(quietDay(file('2026-01-12T05:40:00Z'), NOON, ZONE)).toBeNull();
    expect(quietDay(file(GENERATED), new Date('2026-01-12T07:00:00Z'), null)).toBeNull();
  });
});

describe('a school’s outlook', () => {
  const predictions: PredictionsFile = {
    schema_version: 1,
    generated_at: GENERATED,
    directory: STAMP,
    days: ['2026-01-12', '2026-01-13'],
    districts: [
      {
        district: 0,
        time_zone: ZONE,
        neighbors: [],
        days: [
          { state: 'forecast', p_no_school: 0.34, p_delay: 0.12, reasons: [0], ...NO_PARTS },
          { state: 'no_threat' },
        ],
      },
    ],
  };
  const input = { district: 0, directory: STAMP, shipped: true, predictions, now: NOON };
  /** The file as a pass 20 minutes before `now` writes it. */
  const madeBefore = (now: Date) => ({
    ...input,
    predictions: {
      ...predictions,
      generated_at: new Date(now.getTime() - 20 * 60_000).toISOString().replace('.000', ''),
    },
    now,
  });

  it('gives today’s and tomorrow’s chances from the district’s forecast', () => {
    expect(schoolOutlook(input)).toEqual({
      today: {
        state: 'forecast',
        noSchool: 0.34,
        delay: 0.12,
        reasons: [0],
        day: '2026-01-12',
        detail: {
          ...NO_DETAIL,
          why: {
            base: { kind: 'similar_days', points: 34, borrowed: false, live: false },
            reasons: [],
          },
        },
      },
      tomorrow: { state: 'no_threat' },
      neighbors: [],
      timeZone: ZONE,
      // When the file was made, for the share cards' "As of".
      generatedAt: new Date(GENERATED),
      // Its today is the file's first day.
      fileDay: 0,
    });
    // The file's last day is today: tomorrow has none.
    expect(schoolOutlook(madeBefore(new Date('2026-01-13T18:00:00Z')))).toEqual({
      today: { state: 'no_threat' },
      tomorrow: null,
      neighbors: [],
      timeZone: ZONE,
      generatedAt: new Date('2026-01-13T17:40:00Z'),
      // Its today is the file's second day.
      fileDay: 1,
    });
  });

  it('keeps to the district’s own today, however late it is in the east', () => {
    // 11 PM Monday in Kansas City, past midnight in New York.
    const late = schoolOutlook(madeBefore(new Date('2026-01-13T05:00:00Z')));
    expect(late?.today).toMatchObject({ state: 'forecast', day: '2026-01-12' });
    expect(late?.tomorrow).toEqual({ state: 'no_threat' });
  });

  it('says nothing where there is no forecast for the school, or the files cannot say', () => {
    // Not shipped, no district, a district the file has no entry for.
    expect(schoolOutlook({ ...input, shipped: false, predictions: null })).toBeNull();
    expect(schoolOutlook({ ...input, district: null })).toBeNull();
    expect(schoolOutlook({ ...input, district: 7 })).toBeNull();
    // Shipped but not read, from another directory, or stale.
    expect(schoolOutlook({ ...input, predictions: null })).toBeNull();
    expect(
      schoolOutlook({ ...input, directory: { ...STAMP, generated_on: '2026-01-06' } }),
    ).toBeNull();
    expect(schoolOutlook(madeBefore(new Date('2026-01-15T18:00:00Z')))).toBeNull();
  });

  it('gives no chance from a file the passes have stopped writing, never an old one', () => {
    // Made at 11:40 AM in Kansas City: still read 90 minutes on, three of the slowest passes.
    const made = Date.parse(GENERATED);
    const after = (ms: number) => schoolOutlook({ ...input, now: new Date(made + ms) });
    expect(PREDICTIONS_FRESH_MS).toBe(90 * 60_000);
    expect(after(PREDICTIONS_FRESH_MS)?.today).toMatchObject({ state: 'forecast', noSchool: 0.34 });
    expect(after(PREDICTIONS_FRESH_MS + 1)).toBeNull();
    // The same day still, and the file still the last one read: stale is stale.
    expect(after(5 * 3_600_000)).toBeNull();
    // A clock here that runs a few minutes behind the pipeline's still reads it; a file stamped
    // further ahead is a clock gone wrong, which would never go stale: no chance from it.
    expect(after(-5 * 60_000)?.today).toMatchObject({ state: 'forecast' });
    expect(PREDICTIONS_AHEAD_MS).toBe(15 * 60_000);
    expect(after(-PREDICTIONS_AHEAD_MS)?.today).toMatchObject({ state: 'forecast' });
    expect(after(-PREDICTIONS_AHEAD_MS - 1)).toBeNull();
    expect(after(-24 * 3_600_000)).toBeNull();
    expect(
      schoolOutlook({ ...input, predictions: { ...predictions, generated_at: 'noon' } }),
    ).toBeNull();
  });
});

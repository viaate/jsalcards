/**
 * A small directory for the school pages' tests (tests/school-pages.test.ts, e2e/school-pages.spec.ts):
 * five public schools as the directory lists them (four of Shawnee Mission in Kansas, one of
 * Kansas City 33 in Missouri), in the files npm run stage writes (meta.json, the details index
 * and one shard), and live files made for each test at the time it asks for: their statuses and
 * chances are made up for the test, and no real closing list is in them.
 */
import { format } from '../../src/copy-format.ts';
import type { NameFixes } from '../../src/text/school-names.ts';

/** The directory's stamp, as live files carry it. */
export interface Stamp {
  readonly generated_on: string;
  readonly schools: number;
  readonly districts: number;
}

export const STAMP: Stamp = { generated_on: '2026-10-14', schools: 5, districts: 2 };

export const DISTRICTS: readonly (readonly [id: string, name: string])[] = [
  ['2011640', 'Shawnee Mission Pub Sch'],
  ['2916400', 'KANSAS CITY 33'],
];

export type Row = readonly [
  string,
  string,
  number,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  readonly (readonly [number, string, string, number, number, number])[],
];

/** The schools, in meta.json order (sorted by id), as the details rows give them. */
export const ROWS: readonly Row[] = [
  [
    '201164001521',
    'Belinder Elem',
    0,
    0,
    '2011640',
    'Shawnee Mission Pub Sch',
    '7230 Belinder Rd',
    'Prairie Village',
    'KS',
    '66208',
    'Johnson County',
    'PK',
    '06',
    489,
    '9139931800',
    [[2, '201164001574', 'Shawnee Mission East High', 1430, -94.6343, 38.9877]],
  ],
  [
    '201164001529',
    'Crestview Elem',
    0,
    0,
    '2011640',
    'Shawnee Mission Pub Sch',
    '6101 Craig St.',
    'Merriam',
    'KS',
    '66202',
    'Johnson County',
    'PK',
    '06',
    374,
    '9139933000',
    [[3, '201164001575', 'Shawnee Mission North High', 680, -94.6705, 39.0157]],
  ],
  [
    '201164001574',
    'Shawnee Mission East High',
    0,
    0,
    '2011640',
    'Shawnee Mission Pub Sch',
    '7500 Mission Rd',
    'Prairie Village',
    'KS',
    '66208',
    'Johnson County',
    '09',
    '12',
    1737,
    '9139936600',
    [[0, '201164001521', 'Belinder Elem', 1430, -94.6271, 38.9937]],
  ],
  [
    '201164001575',
    'Shawnee Mission North High',
    0,
    0,
    '2011640',
    'Shawnee Mission Pub Sch',
    '7401 Johnson Dr',
    'Overland Park',
    'KS',
    '66202',
    'Johnson County',
    '09',
    '12',
    1502,
    '9139936900',
    [[1, '201164001529', 'Crestview Elem', 680, -94.6766, 39.0189]],
  ],
  [
    '291640000557',
    'BORDER STAR MONTESSORI',
    0,
    1,
    '2916400',
    'KANSAS CITY 33',
    '6321 WORNALL RD',
    'KANSAS CITY',
    'MO',
    '64113',
    'Jackson County',
    'PK',
    '06',
    251,
    '8164185150',
    [],
  ],
];

export const SHAWNEE_MISSION_EAST = 2;
export const NORTH = 3;
export const BELINDER = 0;
export const BORDER_STAR = 4;

export function meta(stamp: Stamp = STAMP): unknown {
  return {
    schema_version: 1,
    generated_on: stamp.generated_on,
    count: ROWS.length,
    ids: ROWS.map((row) => row[0]),
    names: ROWS.map((row) => row[1]),
    districts: { ids: DISTRICTS.map(([id]) => id), names: DISTRICTS.map(([, name]) => name) },
    school_years: { public: '2024-2025', private: '2023-2024' },
  };
}

/** Where each school is, as the directory has it, in meta.json order. */
export const PLACES: readonly (readonly [lon: number, lat: number])[] = [
  [-94.6271, 38.9937],
  [-94.6766, 39.0189],
  [-94.6343, 38.9877],
  [-94.6705, 39.0157],
  [-94.592692, 39.013304],
];

/** points.bin (src/data/directory.ts): a 16-byte header, then 13 bytes a school. */
export function points(): Buffer {
  const bytes = Buffer.alloc(16 + 13 * ROWS.length);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(ROWS.length, 8);
  bytes.writeUInt32LE(DISTRICTS.length, 12);
  ROWS.forEach((row, i) => {
    const at = 16 + 13 * i;
    const [lon = 0, lat = 0] = PLACES[i] ?? [];
    bytes.writeInt32LE(Math.round(lon * 1e6), at);
    bytes.writeInt32LE(Math.round(lat * 1e6), at + 4);
    bytes.writeUInt32LE(row[3], at + 8);
    bytes.writeUInt8(row[2], at + 12);
  });
  return bytes;
}

export function detailsIndex(): unknown {
  return {
    schema_version: 1,
    directory: STAMP,
    shards: 1,
    first_ids: [ROWS[0]?.[0]],
    files: ['0.json'],
  };
}

export function shard(): unknown {
  return { schema_version: 1, directory: STAMP, first: 0, rows: ROWS };
}

/** A school of a third district in a town of the first: Prairie Village then has a page. */
export const SHARED_TOWN: Row = [
  '201200000001',
  'Town Hill Elementary',
  0,
  0,
  '2012000',
  'Blue Valley',
  '1 Hill Rd',
  'Prairie Village',
  'KS',
  '66208',
  'Johnson County',
  'KG',
  '05',
  300,
  '9130000000',
  [],
];

/** A directory of `rows`, in the files the stage writes, with the stamp its live files carry. */
export function directoryOf(rows: readonly Row[]): {
  readonly stamp: Stamp;
  readonly meta: unknown;
  readonly detailsIndex: unknown;
  readonly shard: unknown;
  /** Each school's position, by its NCES id. */
  readonly at: ReadonlyMap<string, number>;
} {
  const sorted = [...rows].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const districts = new Map<string, string>();
  for (const row of sorted) if (row[4] !== '') districts.set(row[4], row[5]);
  const ids = [...districts.keys()].sort();
  const stamp = { generated_on: '2026-10-14', schools: sorted.length, districts: ids.length };
  return {
    stamp,
    meta: {
      schema_version: 1,
      generated_on: stamp.generated_on,
      count: sorted.length,
      ids: sorted.map((row) => row[0]),
      names: sorted.map((row) => row[1]),
      districts: { ids, names: ids.map((id) => districts.get(id) ?? '') },
      school_years: { public: '2024-2025', private: '2023-2024' },
    },
    detailsIndex: {
      schema_version: 1,
      directory: stamp,
      shards: 1,
      first_ids: [sorted[0]?.[0]],
      files: ['0.json'],
    },
    shard: {
      schema_version: 1,
      directory: stamp,
      first: 0,
      rows: sorted.map((row) =>
        // A row with no district id is a school of none, a private one.
        row.map((value, i) =>
          i < 3 || i > 5 ? value : row[4] === '' ? null : i === 3 ? ids.indexOf(row[4]) : value,
        ),
      ),
    },
    at: new Map(sorted.map((row, i) => [row[0], i])),
  };
}

export const NO_FIXES: NameFixes = { schools: {}, districts: {} };

/** One school's row on a day of a closings file: its position, status code, and the rest. */
export interface FixtureRow {
  readonly school: number;
  readonly status: 0 | 1 | 2 | 3;
  readonly reason?: number | null;
  /** Minutes before the file's time it was posted. */
  readonly ago?: number | null;
  readonly shift?: number | null;
}

/** A closings file made at `at`, with `days` rows. */
export function closings(
  at: string,
  days: Readonly<Record<string, readonly FixtureRow[]>>,
  stamp: Stamp = STAMP,
): unknown {
  return {
    schema_version: 1,
    generated_at: at,
    directory: stamp,
    // The pipeline writes no day without a row, and the site reads no file that has one.
    days: Object.keys(days)
      .filter((day) => (days[day] ?? []).length > 0)
      .sort()
      .map((day) => {
        const rows = [...(days[day] ?? [])].sort((a, b) => a.school - b.school);
        let previous = -1;
        const shifted = rows.filter((row) => row.status === 1 || row.status === 3);
        return {
          day,
          gaps: rows.map((row) => {
            const gap = row.school - previous - 1;
            previous = row.school;
            return gap;
          }),
          statuses: rows.map((row) => row.status),
          reasons: rows.map((row) => row.reason ?? null),
          announced: rows.map((row) => row.ago ?? null),
          shifts: shifted.map((row) => row.shift ?? null),
          clocks: shifted.map(() => null),
          manual: [],
          details: [],
        };
      }),
  };
}

/** A day's forecast in a predictions file, with the why the file gives for it, if any. */
function forecast(noSchool: number | null, delay = 0, why: unknown = null): unknown {
  return noSchool === null
    ? { state: 'no_threat' }
    : {
        state: 'forecast',
        p_no_school: noSchool,
        p_delay: delay,
        reasons: [],
        ...(why === null ? {} : { why }),
      };
}

/**
 * A predictions file made at `at` for `days` (two consecutive days): Shawnee Mission's chances
 * as given, with the why given for each day (none by default), Kansas City 33 with no storm on
 * either day; both on Central time.
 */
export function predictions(
  at: string,
  days: readonly [string, string],
  shawneeMission: readonly [number, number, number, number],
  whys: readonly [unknown, unknown] = [null, null],
): unknown {
  const [a, b, c, d] = shawneeMission;
  return {
    schema_version: 1,
    generated_at: at,
    directory: STAMP,
    days,
    districts: [
      {
        district: 0,
        time_zone: 'America/Chicago',
        days: [forecast(a, b, whys[0]), forecast(c, d, whys[1])],
      },
      { district: 1, time_zone: 'America/Chicago', days: [forecast(null), forecast(null)] },
    ],
    schools: [],
    zones: [],
    outlooks: [],
  };
}

/** The calendar day in Kansas City at `at`, and the one after it. */
export function kansasDays(at: Date): [string, string] {
  const day = format.localDay(at, 'America/Chicago');
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return [day, next];
}

/** The live files a build at `now` reads in e2e/school-pages.spec.ts, and the day they say. */
export interface LiveFiles {
  readonly closings: unknown;
  readonly predictions: unknown;
  /** The instant both files were made (their generated_at), to the second. */
  readonly at: string;
  /** Kansas City's day when both files were made, the forecast's first day, and the next. */
  readonly days: readonly [string, string];
}

/**
 * The live files of a moment, for a build at `now` (e2e/school-pages.spec.ts): both stamped at one
 * instant five minutes before it, Shawnee Mission East closed on its today then, and the
 * forecast's days named from that instant, as the pipeline names a file's days from the instant
 * it stamps (pipeline/snowlight/predict/serve.py forecast_file, calendar.py forecast_days): that
 * day and the next, in Kansas City, the directory's one zone. A page reads each file as of its own
 * time (src/pages/lines.ts), so East's day is closed in both, and its chance is the next day's,
 * whatever the time of day. Named from `now` instead, the days of a file stamped before Kansas
 * City's midnight and built after it began the day after the file's own, and the page gave no
 * chance (CI, Dec 13).
 */
export function liveFiles(now: number): LiveFiles {
  const made = new Date(now - 5 * 60_000).toISOString().replace(/\.\d+Z$/u, 'Z');
  const days = kansasDays(new Date(made));
  return {
    closings: closings(made, {
      [days[0]]: [{ school: SHAWNEE_MISSION_EAST, status: 0, reason: 0, ago: 30 }],
    }),
    predictions: predictions(
      made,
      days,
      [0.62, 0.2, 0.3, 0.1],
      // Each day's why as the file gives it: a calm day's, counted over the region's days.
      [
        { base: { kind: 'pooled', points: 62, scope: 'region' } },
        { base: { kind: 'pooled', points: 30, scope: 'region' } },
      ],
    ),
    at: made,
    days,
  };
}

/**
 * The time a page states for `at` on Kansas City's clock, as "Mon, Jul 13, 11:59 PM CDT": its
 * weekday, date and time, and the zone's short name for that instant, CST in winter and CDT from
 * March to November, whatever zone the test runs in. Worked out with Intl alone, not with the
 * pages' own wording (src/copy-pages.ts moment), so a test that compares a page with it checks
 * that wording. A plain space before AM or PM, where the page has a no-break space: the tests
 * read any run of white space as one space, as Playwright's text matchers do.
 */
export function kansasMoment(at: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).formatToParts(new Date(at));
  const part = (type: Intl.DateTimeFormatPartTypes): string => {
    const found = parts.find((entry) => entry.type === type);
    if (found === undefined) throw new Error(`no ${type} in ${at} on Kansas City's clock`);
    return found.value;
  };
  return `${part('weekday')}, ${part('month')} ${part('day')}, ${part('hour')}:${part('minute')} ${part('dayPeriod')} ${part('timeZoneName')}`;
}

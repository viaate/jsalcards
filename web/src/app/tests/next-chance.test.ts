/**
 * A report (Friday Dec 11, 2026, about 8:40 AM Eastern): a school's panel showed its district,
 * students, address, phone and nearby schools, and no chance at all, as if broken. The file was
 * fresh. Friday was under way on the school's clock (from 7:30 AM, chance.ts underWay), and the
 * file's only other day, Saturday, is no school day in the file's one calendar (no_threat): the
 * file holds today and the next calendar day alone, so no chance shows until it holds Monday,
 * early on Sunday. The school, district and area panels now say when the next chance shows, in
 * the chance's place, where that is the reason and only then, with the day it shows and, in a long
 * break, why (the first line named no day and could not be understood). Made-up schools, districts and
 * chances, in the files' shapes.
 */

import { describe, expect, it } from 'vitest';

import { chanceCopy } from '../../copy-chance';
import type { AreaRecord } from '../../data/areas';
import type { SchoolRecord } from '../../data/details';
import { createDirectory, parsePoints } from '../../data/directory';
import type { Directory } from '../../data/directory';
import { NO_STATUS, parsePredictions, postedAny, schoolOutlook } from '../../data/school-day';
import type { Outlook, SchoolStatus, StatusRow } from '../../data/school-day';
import { testPoints } from '../../data/tests/builders';
import { Status } from '../../types/generated';
import type {
  ClosingsFile,
  DirectoryStamp,
  LocalDate,
  PredictionsFile,
} from '../../types/generated';
import { areaView } from '../area';
import type { AreaView } from '../area';
import { waitLine, waitsForNextDay } from '../chance';
import { districtView } from '../district';
import type { DistrictView } from '../district';
import { schoolView } from '../school';
import type { SchoolView } from '../school';

/** The line before a Monday, and after the midnight before that chance shows, word for word. */
const LINE = 'Monday’s chance of no school shows up here on Sunday.';
const LATER = 'Monday’s chance of no school shows up here later today.';

const EASTERN = 'America/New_York';
const STAMP: DirectoryStamp = { generated_on: '2026-10-14', schools: 3, districts: 3 };
const DISTRICTS = [
  { index: 0, id: '4799990', name: 'Test Ridge' },
  { index: 1, id: '4799991', name: 'Test Valley' },
  // A district the directory lists with no school of its own, and the file gives a day for.
  { index: 2, id: '4799992', name: 'Test Hollow' },
] as const;

function record(index: number, id: string, name: string, district: 0 | 1): SchoolRecord {
  return {
    id,
    index,
    name,
    private: false,
    charter: false,
    virtual: false,
    district: DISTRICTS[district],
    street: null,
    city: 'TEST RIDGE',
    state: 'TN',
    zip: '37999',
    county: null,
    grades: { low: 'PK', high: '05' },
    enrollment: 400,
    phone: null,
    nearby: [],
    directory: STAMP,
  };
}

const SCHOOLS = [
  record(0, '479999000001', 'TEST RIDGE ELEMENTARY', 0),
  record(1, '479999000002', 'TEST RIDGE MIDDLE', 0),
  record(2, '479999100003', 'TEST VALLEY HIGH', 1),
] as const;
const RIDGE = SCHOOLS[0];
const RECORDS = new Map<string, SchoolRecord | null>(SCHOOLS.map((one) => [one.id, one]));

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
      SCHOOLS.map((one, i) => ({
        id: one.id,
        name: one.name,
        lon: -82.2 - i * 0.01,
        lat: 36.35 + i * 0.01,
        district: one.district?.index ?? -1,
        kind: 0,
      })),
      DISTRICTS.length,
    ),
    meta,
  );
  if (points === null) throw new Error('points did not parse');
  return createDirectory(meta, points);
}
const DIRECTORY = directory();

/** The ZIP code's own schools: every one of them. */
const AREA: AreaRecord = {
  zip: '37999',
  lon: -82.21,
  lat: 36.36,
  states: ['TN'],
  own: SCHOOLS.map((one, i) => ({
    index: one.index,
    id: one.id,
    metres: 200 + i * 100,
    lon: -82.2 - i * 0.01,
    lat: 36.35 + i * 0.01,
  })),
  near: [],
  directory: STAMP,
};

/** A day of the file: a school day's chance, or a day that is no school day in the file. */
type Day = { readonly day: LocalDate; readonly chance: number } | { readonly day: LocalDate };

function forecast(chance: number): unknown {
  return {
    state: 'forecast',
    p_no_school: chance,
    p_delay: 0.1,
    reasons: [],
    previous: null,
    announces_at: null,
    buses_at: null,
    hours: null,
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

/** The predictions file made at `generatedAt`, both districts on Eastern time. */
function predictions(generatedAt: string, days: readonly Day[]): PredictionsFile {
  const parsed = parsePredictions({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days: days.map(({ day }) => day),
    districts: DISTRICTS.map(({ index }) => ({
      district: index,
      time_zone: EASTERN,
      days: days.map((day) => ('chance' in day ? forecast(day.chance) : { state: 'no_threat' })),
    })),
  });
  if (parsed === null) throw new Error('the test file does not parse');
  return parsed;
}

/** `minutes` before `iso`, as the files write their times. */
function before(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) - minutes * 60_000).toISOString().replace('.000', '');
}

/** The file the pass made six minutes before `iso`. */
function fileAt(iso: string, days: readonly Day[]): PredictionsFile {
  return predictions(before(iso, 6), days);
}

/** Thursday, then Friday with a chance. */
const THURSDAY: readonly Day[] = [
  { day: '2026-12-10', chance: 0.01 },
  { day: '2026-12-11', chance: 0.06 },
];
/** Friday with a chance, then Saturday: no school day in the file. */
const FRIDAY: readonly Day[] = [{ day: '2026-12-11', chance: 0.06 }, { day: '2026-12-12' }];
/** Saturday and Sunday. */
const WEEKEND: readonly Day[] = [{ day: '2026-12-12' }, { day: '2026-12-13' }];
/** Sunday, then Monday with a chance: the file from the first pass after midnight Pacific. */
const SUNDAY: readonly Day[] = [{ day: '2026-12-13' }, { day: '2026-12-14', chance: 0.02 }];
/** The Wednesday before Thanksgiving, then Thanksgiving: the eve of a break. */
const EVE: readonly Day[] = [{ day: '2026-11-25', chance: 0.03 }, { day: '2026-11-26' }];
/**
 * Friday alone: a file of one day, as the schema allows (PredictionsFile.days, min_length=1) and
 * the pipeline never writes (calendar.py forecast_days writes two). No next day's chance would
 * ever show from it the day before, so the line is never said from it.
 */
const FRIDAY_ALONE: readonly Day[] = [{ day: '2026-12-11', chance: 0.06 }];

/** Friday 7:15 AM Eastern, before the day is under way. */
const FRIDAY_715 = '2026-12-11T12:15:00Z';
/** Friday 8:41 AM Eastern, as reported. */
const FRIDAY_841 = '2026-12-11T13:41:00Z';
/** Thursday 8:41 AM Eastern. */
const THURSDAY_841 = '2026-12-10T13:41:00Z';
/** Saturday 5:40 PM Eastern. */
const SATURDAY_540 = '2026-12-12T22:40:00Z';
/** Sunday 1:00 AM Eastern: Saturday 10 PM Pacific, so the file still holds Saturday and Sunday. */
const SUNDAY_100 = '2026-12-13T06:00:00Z';

function outlookAt(iso: string, days: readonly Day[]): Outlook {
  return schoolOutlook({
    district: 0,
    directory: STAMP,
    shipped: true,
    predictions: fileAt(iso, days),
    now: new Date(iso),
  });
}

function panel(
  iso: string,
  outlook: Outlook,
  status: SchoolStatus = NO_STATUS,
  extra: Partial<Parameters<typeof schoolView>[0]> = {},
): SchoolView {
  const view = schoolView({
    id: RIDGE.id,
    hint: null,
    record: RIDGE,
    settled: true,
    status,
    outlook,
    now: new Date(iso),
    timeZone: 'America/Chicago',
    ...extra,
  });
  if (view === null) throw new Error('no view');
  return view;
}

/** A closing posted for a day. */
function closed(at: string): StatusRow {
  return {
    status: Status.closed,
    reason: null,
    announcedAt: new Date(at),
    shiftMinutes: null,
    clockMinute: null,
    manual: false,
    details: [],
  };
}

const NOTHING = { today: false, tomorrow: false };

describe('a school panel with no chance for now says when the next one shows', () => {
  it('takes its words from the copy', () => {
    expect(chanceCopy.waitLine).toBe(
      'The chance of no school shows up here the day before each school day.',
    );
    // Never "no chance", which reads as 0%, nor a day off as if it were this school's own.
    for (const line of [chanceCopy.waitLine, LINE, LATER]) {
      expect(line).not.toMatch(/no chance|no school (?:today|tomorrow|monday)/iu);
    }
  });

  it('gives Friday’s chance until 7:30 AM, then says when the next chance shows', () => {
    const early = panel(FRIDAY_715, outlookAt(FRIDAY_715, FRIDAY));
    expect(early.chance?.number).toBe('6');
    expect(early.waitLine ?? null).toBeNull();
    // 8:41 AM Eastern, as reported: no chance, and the line in its place.
    const late = panel(FRIDAY_841, outlookAt(FRIDAY_841, FRIDAY));
    expect(late.chance).toBeNull();
    expect(late.waitLine).toBe(LINE);
  });

  it('says it on a Saturday, through the night until the file holds Monday, and stops then', () => {
    const saturday = panel(SATURDAY_540, outlookAt(SATURDAY_540, WEEKEND));
    expect(saturday.chance).toBeNull();
    expect(saturday.waitLine).toBe(LINE);
    // After the school's midnight the file does not hold its Monday yet: it comes that same day.
    const night = outlookAt(SUNDAY_100, WEEKEND);
    expect(night?.today.state).toBe('no_threat');
    expect(night?.tomorrow).toBeNull();
    const overnight = panel(SUNDAY_100, night);
    expect(overnight.chance).toBeNull();
    expect(overnight.waitLine).toBe(LATER);
    // Its Sunday is the file's second day: Monday is not in the file yet, and the next pass writes it.
    expect(night?.fileDay).toBe(1);
    // The first pass after midnight Pacific holds Monday: its chance, and no line.
    const sunday = panel('2026-12-13T08:15:00Z', outlookAt('2026-12-13T08:15:00Z', SUNDAY));
    expect(sunday.chance?.meaning).toBe('Chance of no school Monday');
    expect(sunday.waitLine ?? null).toBeNull();
  });

  it('says it on the eve of a break once the day is under way', () => {
    const view = panel('2026-11-25T14:00:00Z', outlookAt('2026-11-25T14:00:00Z', EVE));
    expect(view.chance).toBeNull();
    expect(view.waitLine).toBe(LINE);
  });

  it('says nothing new on a weekday, when the next day’s chance takes over at 7:30 AM', () => {
    const view = panel(THURSDAY_841, outlookAt(THURSDAY_841, THURSDAY));
    expect(view.chance?.meaning).toBe('Chance of no school Friday');
    expect(view.waitLine ?? null).toBeNull();
  });

  it('says nothing where the file is missing, stale, ahead or for another directory', () => {
    const now = new Date(FRIDAY_841);
    const read = (file: PredictionsFile | null, directory = STAMP): Outlook =>
      schoolOutlook({ district: 0, directory, shipped: true, predictions: file, now });
    // No file read, and a build that ships none.
    expect(panel(FRIDAY_841, read(null)).waitLine ?? null).toBeNull();
    const shipped = schoolOutlook({
      district: 0,
      directory: STAMP,
      shipped: false,
      predictions: fileAt(FRIDAY_841, FRIDAY),
      now,
    });
    expect(panel(FRIDAY_841, shipped).waitLine ?? null).toBeNull();
    // Two hours old: past the 90 minutes a file is read for.
    const stale = read(predictions(before(FRIDAY_841, 120), FRIDAY));
    expect(stale).toBeNull();
    expect(panel(FRIDAY_841, stale).waitLine ?? null).toBeNull();
    // Made an hour from now.
    const ahead = read(predictions(before(FRIDAY_841, -60), FRIDAY));
    expect(panel(FRIDAY_841, ahead).waitLine ?? null).toBeNull();
    // A file for another directory.
    const other = read(fileAt(FRIDAY_841, FRIDAY), { ...STAMP, generated_on: '2026-10-15' });
    expect(panel(FRIDAY_841, other).waitLine ?? null).toBeNull();
  });

  it('says nothing where a status is posted for any day: the status says the day', () => {
    const outlook = outlookAt(FRIDAY_841, FRIDAY);
    // Closed Friday, posted at 5 AM.
    const today: SchoolStatus = { today: closed('2026-12-11T10:00:00Z'), tomorrow: null };
    const view = panel(FRIDAY_841, outlook, today);
    expect(view.status.length).toBeGreaterThan(0);
    expect(view.waitLine ?? null).toBeNull();
    // Closed Monday, posted on Friday: a later day's ring, and no line either.
    const later: SchoolStatus = {
      today: null,
      tomorrow: null,
      later: [{ day: '2026-12-14', row: closed('2026-12-11T13:00:00Z') }],
    };
    expect(postedAny(later)).toBe(true);
    expect(panel(FRIDAY_841, outlook, later).waitLine ?? null).toBeNull();
    // Saturday's row, however a list came to post one.
    const saturday: SchoolStatus = { today: null, tomorrow: closed('2026-12-11T13:00:00Z') };
    expect(panel(FRIDAY_841, outlook, saturday).waitLine ?? null).toBeNull();
    // "Open today" is no post: no closing is posted yet, so the line still says its part.
    const open: SchoolStatus = { today: 'open', tomorrow: null };
    expect(postedAny(open)).toBe(false);
    expect(panel(FRIDAY_841, outlook, open).waitLine).toBe(LINE);
  });

  it('never says it for a past day on the map', () => {
    const view = panel(FRIDAY_841, outlookAt(FRIDAY_841, FRIDAY), NO_STATUS, {
      replay: { day: '2026-01-16', lookup: () => null },
    });
    expect(view.chance).toBeNull();
    expect(view.waitLine ?? null).toBeNull();
  });

  it('never says it from a file of one day, which shows no next day’s chance the day before', () => {
    const early = panel(FRIDAY_715, outlookAt(FRIDAY_715, FRIDAY_ALONE));
    expect(early.chance?.number).toBe('6');
    const late = outlookAt(FRIDAY_841, FRIDAY_ALONE);
    const view = panel(FRIDAY_841, late);
    expect(view.chance).toBeNull();
    expect(view.waitLine ?? null).toBeNull();
    // Its Friday is the file's first and only day: no tomorrow, and none to come from it.
    expect(late?.tomorrow).toBeNull();
    expect(late?.fileDay).toBe(0);
  });
});

describe('waitsForNextDay', () => {
  it('holds only where each day of the file is no school day, under way or not in it yet', () => {
    const now = new Date(FRIDAY_841);
    const friday = outlookAt(FRIDAY_841, FRIDAY);
    if (friday === null) throw new Error('no outlook');
    expect(waitsForNextDay(friday, NOTHING, now)).toBe(true);
    // A school day ahead of the clock (a weekday's tomorrow): a chance to give, so no.
    const thursday = outlookAt(THURSDAY_841, THURSDAY);
    expect(waitsForNextDay(thursday, NOTHING, new Date(THURSDAY_841))).toBe(false);
    // Before 7:30 AM, Friday's own chance shows.
    expect(waitsForNextDay(outlookAt(FRIDAY_715, FRIDAY), NOTHING, new Date(FRIDAY_715))).toBe(
      false,
    );
    // A clock ahead of the file (Guam's, after 7:30 AM): today under way and the file's second
    // day, tomorrow not in the file until the next pass that day. The next chance still shows
    // the day before its day.
    expect(waitsForNextDay({ ...friday, tomorrow: null, fileDay: 1 }, NOTHING, now)).toBe(true);
    // The same today as the file's first day, with no tomorrow: a file of one day, which never
    // shows a next day's chance the day before it. Read as such where it is not said.
    expect(waitsForNextDay({ ...friday, tomorrow: null }, NOTHING, now)).toBe(false);
    const unsaid: Outlook = { today: friday.today, tomorrow: null, timeZone: friday.timeZone };
    expect(waitsForNextDay(unsaid, NOTHING, now)).toBe(false);
    expect(friday.fileDay).toBe(0);
    // A day decided by a posted status: never.
    expect(waitsForNextDay(friday, { today: true, tomorrow: false }, now)).toBe(false);
    expect(waitsForNextDay(friday, { today: false, tomorrow: true }, now)).toBe(false);
    // No outlook: no file, a stale one, no entry.
    expect(waitsForNextDay(null, NOTHING, now)).toBe(false);
    // A clock this browser cannot read: no chance shows for any day, so nothing is said of one.
    expect(waitsForNextDay({ ...friday, timeZone: 'Not/A_Zone' }, NOTHING, now)).toBe(false);
  });
});

/** A closings file made five minutes before `iso`, with one closed school on `day`. */
function closingsAt(iso: string, day: LocalDate, school: number): ClosingsFile {
  return {
    schema_version: 1,
    generated_at: before(iso, 5),
    directory: STAMP,
    days: [
      {
        day,
        gaps: [school],
        statuses: [0],
        announced: [30],
        reasons: [0],
        shifts: [],
        clocks: [],
        manual: [],
        details: [],
      },
    ],
  } as unknown as ClosingsFile;
}

function district(iso: string, file: PredictionsFile | null, closings: ClosingsFile | null = null) {
  const found: DistrictView | null = districtView({
    id: DISTRICTS[0].id,
    directory: DIRECTORY,
    settled: true,
    records: RECORDS,
    live: { closings, covered: null, predictions: file },
    shipped: true,
    now: new Date(iso),
    timeZone: 'America/Chicago',
  });
  if (found === null) throw new Error('no district view');
  return found;
}

describe('the district panel says it the same way, by the same rule', () => {
  it('says it on Friday after 7:30 AM and on Saturday, and gives the chance before', () => {
    // 8:41 AM Eastern, as reported: no chance, and the line in its place.
    const late = district(FRIDAY_841, fileAt(FRIDAY_841, FRIDAY));
    expect(late.chance).toBeNull();
    expect(late.waitLine).toBe(LINE);
    // 7:15 AM: Friday's chance, and no line.
    const early = district(FRIDAY_715, fileAt(FRIDAY_715, FRIDAY));
    expect(early.chance?.number).toBe('6');
    expect(early.waitLine).toBeNull();
    expect(district(SATURDAY_540, fileAt(SATURDAY_540, WEEKEND)).waitLine).toBe(LINE);
    expect(district(SUNDAY_100, fileAt(SUNDAY_100, WEEKEND)).waitLine).toBe(LATER);
  });

  it('says nothing on a weekday, with a stale or missing file, a posted status or a past day', () => {
    const thursday = district(THURSDAY_841, fileAt(THURSDAY_841, THURSDAY));
    expect(thursday.chance?.meaning).toBe('Chance of no school Friday');
    expect(thursday.waitLine).toBeNull();
    expect(district(FRIDAY_841, null).waitLine).toBeNull();
    expect(district(FRIDAY_841, predictions(before(FRIDAY_841, 120), FRIDAY)).waitLine).toBe(null);
    // One school of the district closed Friday: its status says the day.
    const posted = district(
      FRIDAY_841,
      fileAt(FRIDAY_841, FRIDAY),
      closingsAt(FRIDAY_841, '2026-12-11', 1),
    );
    expect(posted.waitLine).toBeNull();
    const past = districtView({
      id: DISTRICTS[0].id,
      directory: DIRECTORY,
      settled: true,
      records: RECORDS,
      live: { closings: null, covered: null, predictions: fileAt(FRIDAY_841, FRIDAY) },
      shipped: true,
      now: new Date(FRIDAY_841),
      timeZone: 'America/Chicago',
      replay: { day: '2026-01-16', lookup: () => null },
    });
    expect(past?.waitLine).toBeNull();
    // A file of one day: no next day's chance would show the day before it.
    expect(district(FRIDAY_841, fileAt(FRIDAY_841, FRIDAY_ALONE)).waitLine).toBeNull();
  });

  it('says nothing for a district with no school of its own: it gives no chance on any day', () => {
    for (const [iso, days] of [
      [FRIDAY_841, FRIDAY],
      [SATURDAY_540, WEEKEND],
    ] as const) {
      const hollow = districtView({
        id: DISTRICTS[2].id,
        directory: DIRECTORY,
        settled: true,
        records: RECORDS,
        live: { closings: null, covered: null, predictions: fileAt(iso, days) },
        shipped: true,
        now: new Date(iso),
        timeZone: 'America/Chicago',
      });
      expect(hollow?.count).toBe(0);
      // Its entry in the file waits for the next school day as the others do: its panel still
      // says nothing, as no chance ever shows in it.
      const outlook = schoolOutlook({
        district: DISTRICTS[2].index,
        directory: STAMP,
        shipped: true,
        predictions: fileAt(iso, days),
        now: new Date(iso),
      });
      expect(waitsForNextDay(outlook, NOTHING, new Date(iso))).toBe(true);
      expect(hollow?.chance).toBeNull();
      expect(hollow?.waitLine).toBeNull();
    }
  });
});

function area(iso: string, file: PredictionsFile | null, closings: ClosingsFile | null = null) {
  const found: AreaView | null = areaView({
    zip: AREA.zip,
    hint: null,
    area: AREA,
    records: RECORDS,
    settled: true,
    live: { closings, covered: null, predictions: file },
    shipped: true,
    now: new Date(iso),
    timeZone: 'America/Chicago',
  });
  if (found === null) throw new Error('no area view');
  return found;
}

describe('the area panel says it the same way, by the same rule', () => {
  it('says it on Friday after 7:30 AM and on Saturday, and gives the chance before', () => {
    // 8:41 AM Eastern, as reported: no chance, and the line in its place.
    const late = area(FRIDAY_841, fileAt(FRIDAY_841, FRIDAY));
    expect(late.chance).toBeNull();
    expect(late.waitLine).toBe(LINE);
    // 7:15 AM: Friday's chance, and no line.
    const early = area(FRIDAY_715, fileAt(FRIDAY_715, FRIDAY));
    expect(early.chance?.number).toBe('6');
    expect(early.waitLine).toBeNull();
    expect(area(SATURDAY_540, fileAt(SATURDAY_540, WEEKEND)).waitLine).toBe(LINE);
  });

  it('says nothing on a weekday, with a stale or missing file, a posted status or a past day', () => {
    const thursday = area(THURSDAY_841, fileAt(THURSDAY_841, THURSDAY));
    expect(thursday.chance?.meaning).toBe('Chance of no school Friday');
    expect(thursday.waitLine).toBeNull();
    expect(area(FRIDAY_841, null).waitLine).toBeNull();
    expect(area(FRIDAY_841, predictions(before(FRIDAY_841, 120), FRIDAY)).waitLine).toBeNull();
    const posted = area(
      FRIDAY_841,
      fileAt(FRIDAY_841, FRIDAY),
      closingsAt(FRIDAY_841, '2026-12-11', 2),
    );
    expect(posted.waitLine).toBeNull();
    const past = areaView({
      zip: AREA.zip,
      hint: null,
      area: AREA,
      records: RECORDS,
      settled: true,
      live: { closings: null, covered: null, predictions: fileAt(FRIDAY_841, FRIDAY) },
      shipped: true,
      now: new Date(FRIDAY_841),
      timeZone: 'America/Chicago',
      replay: { day: '2026-01-16', lookup: () => null },
    });
    expect(past?.waitLine).toBeNull();
    // A file of one day: no next day's chance would show the day before it.
    expect(area(FRIDAY_841, fileAt(FRIDAY_841, FRIDAY_ALONE)).waitLine).toBeNull();
  });

  it('says nothing while a school of it could not be read, once reading is done', () => {
    // TEST VALLEY HIGH's record could not be read: its status is not known, so neither is the
    // area's, and no chance shows either.
    const records = new Map(RECORDS);
    records.set(SCHOOLS[2].id, null);
    const view = areaView({
      zip: AREA.zip,
      hint: null,
      area: AREA,
      records,
      settled: true,
      live: { closings: null, covered: null, predictions: fileAt(FRIDAY_841, FRIDAY) },
      shipped: true,
      now: new Date(FRIDAY_841),
      timeZone: 'America/Chicago',
    });
    expect(view?.unread).not.toBeNull();
    expect(view?.chance).toBeNull();
    expect(view?.waitLine).toBeNull();
    // With every record read, the same area says it.
    expect(area(FRIDAY_841, fileAt(FRIDAY_841, FRIDAY)).waitLine).toBe(LINE);
  });
});

/**
 * Stage 3 serves the trial's step on the open day in some states only: a served district's day
 * carries one last trial line over A's chance, and a held district's day is A's to the byte. The
 * pass makes the file on A's days, with A's no-school days and A's bus times (pipeline
 * tests/predict/test_trial_serve.py: a served plan's days zip with A's, a cell without the step is
 * A's, and one with it reads back to A's), so the line holds where it holds on A's file. Each
 * school day here is a winter storm warning day (a district's storm-class day, where alone a step
 * is read), with its buses at 7:05 AM: from then the day is under way by its buses (chance.ts
 * underWay), before 7:30 AM, on the served day as on A's (FRIDAY_715). With `step` 0 the file is
 * A's, the dry pass's.
 */
function stormFile(generatedAt: string, days: readonly Day[], step: number): PredictionsFile {
  const parsed = parsePredictions({
    schema_version: 1,
    generated_at: generatedAt,
    directory: STAMP,
    days: days.map(({ day }) => day),
    districts: DISTRICTS.map(({ index }) => ({
      district: index,
      time_zone: EASTERN,
      days: days.map((day, d) => {
        if (!('chance' in day)) return { state: 'no_threat' };
        const points = Math.round(day.chance * 100);
        // 7:05 AM Eastern (UTC-5 in November and December) on the day itself.
        const a = { ...(forecast(day.chance) as object), buses_at: `${day.day}T12:05:00Z` };
        const base = { kind: 'class', points, alert: 'winter_storm_warning' };
        // Test Ridge's state serves on the file's first day; Test Valley's is held.
        if (step === 0 || index !== 0 || d !== 0) return { ...a, why: { base, reasons: [] } };
        return {
          ...a,
          p_no_school: (points + step) / 100,
          why: { base, reasons: [{ kind: 'trial', points: step, state: 'TN', days: 4 }] },
        };
      }),
    })),
  });
  if (parsed === null) throw new Error('the storm test file does not parse');
  return parsed;
}

describe('the line where the trial serves in one state and not another (stage 3)', () => {
  const MOMENTS = [
    [FRIDAY_715, FRIDAY],
    [FRIDAY_841, FRIDAY],
    [THURSDAY_841, THURSDAY],
    [SATURDAY_540, WEEKEND],
    [SUNDAY_100, WEEKEND],
    ['2026-12-13T08:15:00Z', SUNDAY],
    ['2026-11-25T14:00:00Z', EVE],
    [FRIDAY_841, FRIDAY_ALONE],
  ] as const;

  it('reads the served day, step and all, before its buses run', () => {
    // Friday 7:00 AM Eastern: before the buses at 7:05 AM.
    const early = '2026-12-11T12:00:00Z';
    const now = new Date(early);
    const read = (step: number, district = 0): Outlook =>
      schoolOutlook({
        district,
        directory: STAMP,
        shipped: true,
        predictions: stormFile(before(early, 6), FRIDAY, step),
        now,
      });
    const reasons = (outlook: Outlook): (string | undefined)[] => {
      const today = outlook?.today;
      return today?.state === 'forecast'
        ? (today.detail?.why?.reasons.map((reason) => reason.kind) ?? [])
        : [];
    };
    // Test Ridge's day carries the step, read as the why's last line; Test Valley's is A's.
    expect(reasons(read(5))).toEqual(['trial']);
    expect(reasons(read(5, 1))).toEqual([]);
    expect(reasons(read(0))).toEqual([]);
    // The bus time reads on the served day as on A's.
    const buses = (outlook: Outlook): string | null => {
      const today = outlook?.today;
      return today?.state === 'forecast' ? (today.detail?.busesAt?.toISOString() ?? null) : null;
    };
    expect(buses(read(5))).toBe('2026-12-11T12:05:00.000Z');
    expect(buses(read(0))).toBe('2026-12-11T12:05:00.000Z');
    const view = panel(early, read(5));
    expect(view.chance?.number).toBe('11');
    expect(view.waitLine ?? null).toBeNull();
    expect(panel(early, read(0)).chance?.number).toBe('6');
  });

  it('says it exactly where it says it on the chance without the step, in each panel', () => {
    for (const [iso, days] of MOMENTS) {
      const now = new Date(iso);
      const c = stormFile(before(iso, 6), days, 5);
      const a = stormFile(before(iso, 6), days, 0);
      for (const index of [0, 1, 2]) {
        const read = (file: PredictionsFile): Outlook =>
          schoolOutlook({
            district: index,
            directory: STAMP,
            shipped: true,
            predictions: file,
            now,
          });
        expect([iso, index, waitsForNextDay(read(c), NOTHING, now)]).toEqual([
          iso,
          index,
          waitsForNextDay(read(a), NOTHING, now),
        ]);
      }
      const school = (file: PredictionsFile): SchoolView =>
        panel(
          iso,
          schoolOutlook({ district: 0, directory: STAMP, shipped: true, predictions: file, now }),
        );
      expect([iso, school(c).waitLine ?? null]).toEqual([iso, school(a).waitLine ?? null]);
      expect([iso, school(c).chance === null]).toEqual([iso, school(a).chance === null]);
      expect([iso, district(iso, c).waitLine]).toEqual([iso, district(iso, a).waitLine]);
      expect([iso, area(iso, c).waitLine]).toEqual([iso, area(iso, a).waitLine]);
    }
    // The reported moment still says it, on the served file too.
    expect(district(FRIDAY_841, stormFile(before(FRIDAY_841, 6), FRIDAY, 5)).waitLine).toBe(LINE);
    // So does 7:15 AM, before 7:30 AM: the served day is under way by its buses at 7:05 AM.
    const buses = stormFile(before(FRIDAY_715, 6), FRIDAY, 5);
    expect(district(FRIDAY_715, buses).waitLine).toBe(LINE);
    const ridge = schoolOutlook({
      district: 0,
      directory: STAMP,
      shipped: true,
      predictions: buses,
      now: new Date(FRIDAY_715),
    });
    expect(panel(FRIDAY_715, ridge).waitLine).toBe(LINE);
  });
});

describe('the day the line names', () => {
  /** An outlook whose file holds `day` and the day after, neither a school day ahead. */
  const waitingAt = (timeZone: string, fileDay = 0): Outlook => ({
    today: { state: 'no_threat' },
    tomorrow: fileDay > 0 ? null : { state: 'no_threat' },
    timeZone,
    fileDay,
  });
  const said = (iso: string, timeZone = EASTERN, fileDay = 0): string =>
    waitLine(waitingAt(timeZone, fileDay), new Date(iso)).replaceAll('\u00a0', ' ');
  const BREAK = 'Most schools are on winter break. Snow day chances are back Sunday, Jan 3.';

  it('says why and until when in winter break, each morning and evening of it', () => {
    // Wednesday, Dec 23, is the last school day of the calendar: no school is said to be off yet.
    expect(said('2026-12-23T14:00:00Z')).toBe(
      'Snow day chances are back Sunday, Jan 3, after winter break.',
    );
    for (const day of [
      '2026-12-24',
      '2026-12-25',
      '2026-12-28',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]) {
      for (const hour of ['05:01', '13:00'])
        expect([day, said(`${day}T${hour}:00Z`)]).toEqual([day, BREAK]);
    }
    // Sunday, Jan 3, 1 AM Eastern: the pass after midnight Pacific writes Monday's chance.
    expect(said('2027-01-03T06:00:00Z', EASTERN, 1)).toBe(
      'Most schools are on winter break. Snow day chances are back later today.',
    );
  });

  it('turns with the school’s own midnight, not the reader’s or the east’s', () => {
    const eve = '2026-12-24T06:30:00Z';
    expect(said(eve)).toBe(BREAK);
    expect(said(eve, 'America/Los_Angeles')).toContain('after winter break');
    expect(said(eve, 'Pacific/Honolulu')).toContain('after winter break');
    const sunday = '2027-01-03T07:30:00Z';
    expect(said(sunday, EASTERN, 1)).toContain('later today');
    for (const zone of ['America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu']) {
      expect([zone, said(sunday, zone)]).toEqual([zone, BREAK]);
    }
  });

  it('names Monday after a weekend, a holiday Monday and Thanksgiving, whose chances show too', () => {
    // Friday, Jan 8; the Friday before Martin Luther King Jr. Day; the eve of Thanksgiving, the
    // day itself and the Saturday after it.
    for (const iso of [
      '2027-01-08T14:00:00Z',
      '2027-01-15T14:00:00Z',
      '2026-11-25T14:00:00Z',
      '2026-11-26T14:00:00Z',
      '2026-11-28T14:00:00Z',
    ]) {
      expect([iso, said(iso)]).toEqual([iso, LINE]);
    }
  });

  it('says summer as summer', () => {
    expect(said('2027-06-15T14:00:00Z')).toBe(
      'Chances of no school are back Sunday, Aug 15, after summer break.',
    );
    expect(said('2027-07-04T14:00:00Z')).toBe(
      'Most schools are out for the summer. Chances of no school are back Sunday, Aug 15.',
    );
  });

  it('names no day where the file takes tomorrow off and the calendar does not', () => {
    // A Tuesday in January whose Wednesday is no school day in the file alone.
    expect(said('2027-01-12T14:00:00Z')).toBe(chanceCopy.waitLine);
    expect(waitLine(null, new Date('2027-01-12T14:00:00Z'))).toBe(chanceCopy.waitLine);
    expect(said('2026-12-28T14:00:00Z', 'Not/A_Zone')).toBe(chanceCopy.waitLine);
  });

  it('speaks for an area by the school whose day is the earliest', () => {
    // Sunday 12:30 AM Eastern is Saturday 11:30 PM Central: "on Sunday" is true in both.
    const now = new Date('2026-12-13T05:30:00Z');
    const east = waitingAt(EASTERN, 1);
    const central = waitingAt('America/Chicago');
    expect(waitLine([east, null, central], now)).toBe(LINE);
    expect(waitLine([central, east], now)).toBe(LINE);
    expect(waitLine([east, null], now)).toBe(LATER);
  });
});

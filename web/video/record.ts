/**
 * The public record of one school day, as a video reads it.
 *
 * live/days/<day>.json (pipeline/snowlight/schemas/live.py DayTimeline) holds, for every
 * school the map lit for that day, each change of its status and the minute the map first
 * showed it, on the school's own clock. This module decodes it, checks it, and puts every
 * change on one clock, so schools in two time zones light up in the true order.
 *
 * Four things are read out of the record rather than shown as they stand:
 *
 * - The map lights a school for this day only from 3:30 PM of the day before to 3:30 PM of the
 *   day itself, on the school's own clock (docs/live.md, "What the page lights"). A closing put
 *   up earlier lights at that first minute; one put up later never lights.
 * - A light that goes dark and comes back within BLANK_MINUTES never went dark: the whole map
 *   does that when the reader starts again. Neither did one that goes dark in the first hours
 *   after midnight and comes back the same later: many schools at once lose the evening's word
 *   then (docs/live.md) and get it back in the morning. No school took anything back.
 * - Only closed and late (delayed) schools light. A remote or an early dismissal day is not
 *   drawn or counted: the school stays one of the plain dots.
 * - So does one the record says is closed or late for a cause that is not the weather (heat, a
 *   power outage, or a cause it has no name for): the label says "for weather".
 *
 * Nothing here reads the network or a clock, so it is tested without either.
 */

/** Closed and delayed as the record writes them (schemas/vocab.py Status). */
export const CLOSED = 0;
export const LATE = 1;
export type Shown = typeof CLOSED | typeof LATE;
/** A remote day (Status.remote), and this module's own code for a cause that is not the weather. */
const REMOTE = 2;
const NO_WEATHER = -1;

/**
 * The causes a video may call weather: winter storm, ice, extreme cold, flooding, hurricane and
 * severe storms (schemas/vocab.py Reason 0 to 5). Heat (6) and a power outage (7) are not, as in
 * the project's own labels (predict/labels.py), nor is a cause with no name (8 and up).
 */
const LAST_WEATHER = 5;

const DAY_MINUTES = 24 * 60;
/** When a school's light turns to its next day, on its own clock (src/data/map-day.ts MAP_DAY_TURN). */
export const TURN = 15 * 60 + 30;

/** A light dark for this long or less was a gap in the reading, whatever it came back as. */
export const BLANK_MINUTES = 30;

/** Until 4 AM on the school's own clock nobody takes a closing back: a light lost then was a miss. */
const SMALL_HOURS = 4 * 60;

/** The directory the record's school numbers point into. */
export interface Stamp {
  readonly generated_on: string;
  readonly schools: number;
  readonly districts: number;
}

/** One change of one school's light; null takes the light away. */
export interface Change {
  /** The school's place in the directory. */
  readonly school: number;
  /** Minutes after midnight at the start of the day, on the video's clock. */
  readonly minute: number;
  readonly status: Shown | null;
  /** The light went out because the school went remote, or gave a cause that is not the weather. */
  readonly turned?: true;
  /** The minute the map lit it in, where `minute` is its turn among that minute's (oneByOne). */
  readonly burst?: number;
}

/** One school's changes on its own clock, before the zones are applied. */
export interface Run {
  readonly school: number;
  readonly changes: readonly Omit<Change, 'school'>[];
  /** The same as the map had it, gaps and all: null while it was dark. */
  readonly raw: readonly { readonly minute: number; readonly status: number | null }[];
  /** The last weather the record names for it (schemas/vocab.py Reason), or null: most name none. */
  readonly cause: number | null;
}

export interface DayRecord {
  readonly day: string;
  /** Whether the day is over everywhere; a day in progress still grows. */
  readonly final: boolean;
  /** When the site last wrote it: a day in progress is told up to then. */
  readonly written: Date;
  readonly directory: Stamp;
  readonly runs: readonly Run[];
  /**
   * The schools the record has closed or late for a cause that is not the weather, and the first
   * minute of it on their own clock. No video lights them for it.
   */
  readonly others: readonly { readonly school: number; readonly minute: number }[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function fail(what: string): never {
  throw new Error(`the day's record does not read: ${what}`);
}

/** Whether `value` is a real calendar day, YYYY-MM-DD. */
export function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function wholes(value: unknown, name: string): number[] {
  if (!Array.isArray(value)) fail(`${name} is not a list`);
  for (const item of value as unknown[]) {
    if (!Number.isInteger(item)) fail(`${name} holds something that is not a whole number`);
  }
  return value as number[];
}

/** The directory stamp of a published file. */
export function readStamp(value: unknown): Stamp {
  const { generated_on, schools, districts } = (value ?? {}) as Record<string, unknown>;
  if (typeof generated_on !== 'string' || !isDay(generated_on)) fail('directory.generated_on');
  if (!Number.isInteger(schools) || !Number.isInteger(districts)) fail('directory');
  return { generated_on, schools: schools as number, districts: districts as number };
}

export function sameStamp(a: Stamp, b: Stamp): boolean {
  return (
    a.generated_on === b.generated_on && a.schools === b.schools && a.districts === b.districts
  );
}

/**
 * One school's lights from its raw changes: other statuses read as dark, short gaps closed,
 * and what then changes nothing left out.
 */
export function settle(
  raw: readonly { readonly minute: number; readonly status: number | null }[],
): Omit<Change, 'school'>[] {
  const kept: { minute: number; status: Shown | null; raw: number | null; said: boolean }[] = [];
  raw.forEach(({ minute, status }) => {
    const last = kept.at(-1);
    // A gap in the reading: the light that comes back takes up where it left off.
    if (last !== undefined && !last.said && status !== null) {
      const same = last.minute >= 0 && last.minute < SMALL_HOURS && kept.at(-2)?.raw === status;
      if (same || minute - last.minute <= BLANK_MINUTES) kept.pop();
    }
    kept.push({
      minute,
      status: status === CLOSED || status === LATE ? status : null,
      raw: status,
      said: status !== null,
    });
  });
  const lights: Omit<Change, 'school'>[] = [];
  for (const { minute, status, raw: said } of kept) {
    // Two changes in one minute: the later one is what the map showed.
    while (lights.at(-1)?.minute === minute) lights.pop();
    const before = lights.at(-1);
    const turned = said === REMOTE || said === NO_WEATHER;
    // Dark already, and only now the word that it went remote: that is news of the school too.
    const news = turned && before !== undefined && before.turned !== true;
    if (status === (before?.status ?? null) && !news) continue;
    lights.push({ minute, status, ...(turned ? { turned } : {}) });
  }
  return lights;
}

/** What of `lights` the map could show: this day comes on it at 3:30 PM of the day before. */
function onTheMap(lights: readonly Omit<Change, 'school'>[]): Omit<Change, 'school'>[] {
  const from = TURN - DAY_MINUTES;
  // What stood as the map turned to this day; dark by then, it never lit.
  const stood = lights.filter(({ minute }) => minute <= from).slice(-1);
  const shown = [
    ...stood.map((light) => ({ ...light, minute: from })),
    ...lights.filter(({ minute }) => minute > from),
  ];
  const first = shown.findIndex(({ status }) => status !== null);
  return first < 0 ? [] : shown.slice(first);
}

/** Whether the map had this school dark at `minute` on its own clock, whatever a video shows. */
export function darkThen({ raw }: Pick<Run, 'raw'>, minute: number): boolean {
  return (raw.findLast((change) => change.minute <= minute)?.status ?? null) === null;
}

/** The day's record, checked. Throws when it is not one. */
export function readDay(value: unknown): DayRecord {
  if (typeof value !== 'object' || value === null) fail('it is not an object');
  const file = value as Record<string, unknown>;
  if (file.schema_version !== 1) fail('schema_version is not 1');
  if (typeof file.day !== 'string' || !isDay(file.day)) fail('day');
  const written = new Date(typeof file.generated_at === 'string' ? file.generated_at : Number.NaN);
  if (Number.isNaN(written.getTime())) fail('generated_at');
  const directory = readStamp(file.directory);
  const gaps = wholes(file.gaps, 'gaps');
  const counts = wholes(file.counts, 'counts');
  const minutes = wholes(file.minutes, 'minutes');
  if (!Array.isArray(file.statuses)) fail('statuses is not a list');
  const statuses = file.statuses as unknown[];
  if (!Array.isArray(file.reasons)) fail('reasons is not a list');
  const reasons = file.reasons as unknown[];
  if (gaps.length !== counts.length) fail('gaps and counts differ in length');
  if (minutes.length !== statuses.length) fail('minutes and statuses differ in length');
  if (minutes.length !== reasons.length) fail('minutes and reasons differ in length');
  const runs: Run[] = [];
  const others: { school: number; minute: number }[] = [];
  let school = -1;
  let at = 0;
  gaps.forEach((gap, i) => {
    const count = counts[i] ?? 0;
    if (gap < 0 || count < 1) fail('a gap or a count is too small');
    school += gap + 1;
    const raw: { minute: number; status: number | null }[] = [];
    let cause: number | null = null;
    let other: number | null = null;
    for (let n = 0; n < count; n++, at++) {
      const status = statuses[at];
      const minute = minutes[at];
      if (minute === undefined) fail('it has fewer changes than its counts say');
      if (status !== null && !Number.isInteger(status)) fail('a status is not a number');
      const reason = reasons[at];
      if (reason !== null && !Number.isInteger(reason)) fail('a reason is not a number');
      if (n > 0 && minute < (raw[n - 1]?.minute ?? minute)) fail('changes are out of order');
      const weather = status === null || reason === null || (reason as number) <= LAST_WEATHER;
      if (minute >= TURN) continue;
      if (!weather && (status === CLOSED || status === LATE)) other ??= minute;
      if (weather && reason !== null) cause = reason as number;
      raw.push({ minute, status: weather ? (status as number | null) : NO_WEATHER });
    }
    // What the record learns once the map shows the next day changes nothing of this one, not even
    // over a gap: from then on the day is told the same whenever it is read (when.ts isTold).
    const changes = onTheMap(settle(raw.filter(({ minute }) => minute < TURN)));
    if (changes.length > 0) runs.push({ school, changes, raw, cause });
    if (other !== null) others.push({ school, minute: other });
  });
  if (at !== minutes.length) fail('it has more changes than its counts say');
  if (school >= directory.schools) fail('a school is not in the directory');
  return { day: file.day, final: file.final === true, written, directory, runs, others };
}

const offsets = new Map<string, number>();

/** Minutes `zone` is ahead of UTC at noon (UTC) on `day`. */
export function offsetOf(zone: string, day: string): number {
  const key = `${zone} ${day}`;
  let offset = offsets.get(key);
  if (offset === undefined) {
    const noon = new Date(`${day}T12:00:00Z`);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    }).formatToParts(noon);
    const part = (type: string): number =>
      Number(parts.find((item) => item.type === type)?.value ?? Number.NaN);
    const wall = Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
    );
    offset = Math.round((wall - noon.getTime()) / 60_000);
    offsets.set(key, offset);
  }
  return offset;
}

/** `when` as minutes after midnight at the start of `day`, on the clock of `clock`. */
export function minuteOn(when: Date, day: string, clock: string): number {
  return (when.getTime() - Date.parse(`${day}T00:00:00Z`)) / 60_000 + offsetOf(clock, day);
}

/**
 * Every change of `runs` on the clock of `clock`, in the order the map showed them: a school in
 * `zoneOf(school)` at its own 6:00 is an hour before one an hour to its west at 6:00.
 */
export function onOneClock(
  record: Pick<DayRecord, 'day' | 'runs'>,
  zoneOf: (school: number) => string,
  clock: string,
): Change[] {
  const base = offsetOf(clock, record.day);
  return record.runs
    .flatMap(({ school, changes }) => {
      const shift = base - offsetOf(zoneOf(school), record.day);
      return changes.map((change) => ({ ...change, school, minute: change.minute + shift }));
    })
    .sort((a, b) => a.minute - b.minute || a.school - b.school);
}

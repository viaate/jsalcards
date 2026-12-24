/**
 * The public record of one school day, as a video reads it.
 *
 * live/days/<day>.json (pipeline/snowlight/schemas/live.py DayTimeline) holds, for every
 * school the map lit for that day, each change of its status and the minute the map first
 * showed it, on the school's own clock. This module decodes it, checks it, and puts every
 * change on one clock, so schools in two time zones light up in the true order.
 *
 * Two things are read out of the record rather than shown as they stand:
 *
 * - A light that goes dark and comes back within BLANK_MINUTES never went dark: the whole map
 *   does that when the reader starts again. Neither did one that goes dark in the first hours
 *   after midnight and comes back the same later: many schools at once lose the evening's word
 *   then (docs/live.md) and get it back in the morning. No school took anything back.
 * - Only closed and late (delayed) schools light. A remote or an early dismissal day is not
 *   drawn or counted: the school stays one of the plain dots.
 *
 * Nothing here reads the network or a clock, so it is tested without either.
 */

/** Closed and delayed as the record writes them (schemas/vocab.py Status). */
export const CLOSED = 0;
export const LATE = 1;
export type Shown = typeof CLOSED | typeof LATE;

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
}

/** One school's changes on its own clock, before the zones are applied. */
export interface Run {
  readonly school: number;
  readonly changes: readonly { readonly minute: number; readonly status: Shown | null }[];
}

export interface DayRecord {
  readonly day: string;
  /** Whether the day is over everywhere; a day in progress still grows. */
  readonly final: boolean;
  readonly directory: Stamp;
  readonly runs: readonly Run[];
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
): { minute: number; status: Shown | null }[] {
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
  const lights: { minute: number; status: Shown | null }[] = [];
  for (const { minute, status } of kept) {
    // Two changes in one minute: the later one is what the map showed.
    while (lights.at(-1)?.minute === minute) lights.pop();
    if (status !== (lights.at(-1)?.status ?? null)) lights.push({ minute, status });
  }
  return lights;
}

/** The day's record, checked. Throws when it is not one. */
export function readDay(value: unknown): DayRecord {
  if (typeof value !== 'object' || value === null) fail('it is not an object');
  const file = value as Record<string, unknown>;
  if (file.schema_version !== 1) fail('schema_version is not 1');
  if (typeof file.day !== 'string' || !isDay(file.day)) fail('day');
  const directory = readStamp(file.directory);
  const gaps = wholes(file.gaps, 'gaps');
  const counts = wholes(file.counts, 'counts');
  const minutes = wholes(file.minutes, 'minutes');
  if (!Array.isArray(file.statuses)) fail('statuses is not a list');
  const statuses = file.statuses as unknown[];
  if (gaps.length !== counts.length) fail('gaps and counts differ in length');
  if (minutes.length !== statuses.length) fail('minutes and statuses differ in length');
  const runs: Run[] = [];
  let school = -1;
  let at = 0;
  gaps.forEach((gap, i) => {
    const count = counts[i] ?? 0;
    if (gap < 0 || count < 1) fail('a gap or a count is too small');
    school += gap + 1;
    const raw: { minute: number; status: number | null }[] = [];
    for (let n = 0; n < count; n++, at++) {
      const status = statuses[at];
      const minute = minutes[at];
      if (minute === undefined) fail('it has fewer changes than its counts say');
      if (status !== null && !Number.isInteger(status)) fail('a status is not a number');
      if (n > 0 && minute < (raw[n - 1]?.minute ?? minute)) fail('changes are out of order');
      raw.push({ minute, status: status as number | null });
    }
    const changes = settle(raw);
    if (changes.length > 0) runs.push({ school, changes });
  });
  if (at !== minutes.length) fail('it has more changes than its counts say');
  if (school >= directory.schools) fail('a school is not in the directory');
  return { day: file.day, final: file.final === true, directory, runs };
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
      return changes.map(({ minute, status }) => ({ school, minute: minute + shift, status }));
    })
    .sort((a, b) => a.minute - b.minute || a.school - b.school);
}

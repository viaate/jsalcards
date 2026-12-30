/**
 * The answers about closings (docs/open-api.md), worked out from live/closings.json and the names
 * of one school, one district or one state. Pure: nothing here fetches or knows a key.
 *
 * A request has 10 ms of computing, so a day's rows are walked once beside the wanted schools,
 * both in the directory's order: nothing is searched, and only the names an answer shows are cut
 * out of their columns.
 *
 * "No report" is never "open": a school no list named is `no_report`, a day we can't say anything of
 * yet is `too_early`, and `not_known` says so in words.
 */

import type { ClosingsDay, ClosingsFile } from '../../../web/src/types/generated';
import type { StateFile } from '../../../web/src/data/state-format.ts';
import { addDays, localDate } from '../days';
import { isoSeconds } from '../util';

/** The words for a status and a reason, by the codes of the published files (schemas/vocab.py). */
export const STATUS_WORDS = ['closed', 'delayed', 'remote', 'early_dismissal'] as const;
export const REASON_WORDS = [
  'winter_storm',
  'ice',
  'extreme_cold',
  'flooding',
  'hurricane',
  'severe_storms',
  'heat',
  'power_outage',
] as const;
export type StatusWord = (typeof STATUS_WORDS)[number];
export type Counts = Record<StatusWord, number>;

export const SITE = 'https://snowlightmap.com';
const CREDIT = 'Closings from Snowlight, https://snowlightmap.com';
const MINUTE = 60_000;
/** Our reader goes around every five minutes, and a reading takes up to three to be on the host. */
const EVERY = 5 * MINUTE;
const LANDS_IN = 3 * MINUTE;
/** From here a reading is late, as the status page has it; from three hours it isn't used. */
const LATE_SECONDS = 900;
export const TOO_OLD = 3 * 60 * MINUTE;

/** A closings file or a file of names that does not read: nothing is answered from it. */
export class Unreadable extends Error {}

export type Which = 'today' | 'next_school_day';

export interface AskedDay {
  readonly day: string;
  readonly which: Which;
}

/** Today in `zone` and the next Monday to Friday after it. */
export function daysAt(now: number, zone: string): [today: AskedDay, next: AskedDay] {
  const today = localDate(now, zone);
  let next = addDays(today, 1);
  while ([0, 6].includes(new Date(`${next}T00:00:00Z`).getUTCDay())) next = addDays(next, 1);
  return [
    { day: today, which: 'today' },
    { day: next, which: 'next_school_day' },
  ];
}

/**
 * The day before `day`, when a reading made at `readAt` can't have known `day` yet; else null. A
 * reading holds each school's own today and tomorrow, and no day after them.
 */
function knownFrom(day: string, readAt: number, zone: string): string | null {
  return day > addDays(localDate(readAt, zone), 1) ? addDays(day, -1) : null;
}

/** Runs of positions [from, to), ascending and apart. */
export interface Runs {
  readonly from: readonly number[];
  readonly to: readonly number[];
}

/**
 * Hands `each` every row of `day` whose school is in `runs`: the run, the school's position, the
 * row, and the row's place in `shifts` and `clocks` (-1 for a status that has none).
 */
export function walk(
  day: ClosingsDay,
  { from, to }: Runs,
  each: (run: number, position: number, row: number, shift: number) => void,
): void {
  const { gaps, statuses } = day;
  const rows = gaps.length;
  let run = 0;
  let position = -1;
  let shifted = 0;
  let start = from[0] ?? Infinity;
  for (let row = 0; row < rows; row++) {
    position += gaps[row]! + 1;
    const status = statuses[row];
    const shift = status === 1 || status === 3 ? shifted++ : -1;
    // Most rows are of other states: one comparison and on.
    if (position < start) continue;
    while (run < to.length && to[run]! <= position) run++;
    if (run === to.length) return;
    start = from[run]!;
    if (start <= position) each(run, position, row, shift);
  }
}

/** What the reports of a group of schools have in common, gathered row by row. */
class Reports {
  readonly counts: Counts = { closed: 0, delayed: 0, remote: 0, early_dismissal: 0 };
  total = 0;
  private reason: number | null = null;
  private minutes: number | null = null;
  private clock: number | null = null;
  private oneReason = true;
  private oneMinutes = true;
  private oneClock = true;
  /** Minutes before the reading, of the first report that says; -1 with none. */
  private first = -1;

  add(day: ClosingsDay, row: number, shift: number): StatusWord {
    const status = STATUS_WORDS[day.statuses[row]!];
    if (status === undefined) throw new Unreadable('a status of no name');
    const reason = day.reasons[row] ?? null;
    const minutes = shift < 0 ? null : (day.shifts[shift] ?? null);
    const clock = shift < 0 ? null : (day.clocks[shift] ?? null);
    if (this.total === 0) {
      this.reason = reason;
      this.minutes = minutes;
      this.clock = clock;
    } else {
      this.oneReason &&= reason === this.reason;
      this.oneMinutes &&= minutes === this.minutes;
      this.oneClock &&= clock === this.clock;
    }
    this.first = Math.max(this.first, day.announced[row] ?? -1);
    this.counts[status]++;
    this.total++;
    return status;
  }

  /** The one word for a group of `schools`, or `some_schools`. */
  word(schools: number): StatusWord | 'some_schools' | 'no_report' {
    if (this.total === 0) return 'no_report';
    const one = STATUS_WORDS.find((word) => this.counts[word] === this.total);
    return one !== undefined && this.total * 2 > schools ? one : 'some_schools';
  }

  facts(postedAt: PostedAt): {
    reason: string | null;
    posted_at: string | null;
    minutes: number | null;
    time: string | null;
  } {
    return {
      reason: this.oneReason && this.reason !== null ? (REASON_WORDS[this.reason] ?? null) : null,
      posted_at: this.first < 0 ? null : postedAt(this.first),
      minutes: this.oneMinutes ? this.minutes : null,
      time: this.oneClock && this.clock !== null ? timeOf(this.clock) : null,
    };
  }
}

/** 630 is "10:30". */
function timeOf(minute: number): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(Math.floor(minute / 60))}:${two(minute % 60)}`;
}

/** "Minutes before the reading" as the minute it was; each text is made once. */
type PostedAt = (minutesAgo: number) => string;
function postedAtOf(readAt: number): PostedAt {
  const minute = Math.floor(readAt / MINUTE) * MINUTE;
  const made = new Map<number, string>();
  return (ago) => {
    let text = made.get(ago);
    if (text === undefined) made.set(ago, (text = isoSeconds(minute - ago * MINUTE)));
    return text;
  };
}

const NO_FACTS = { reason: null, posted_at: null, minutes: null, time: null } as const;

/** What every answer about closings is worked out from. */
export interface Asked {
  readonly file: ClosingsFile;
  readonly days: readonly AskedDay[];
  readonly zone: string;
  readonly now: number;
}

function dayIn(file: ClosingsFile, day: string): ClosingsDay | null {
  return file.days.find((each) => each.day === day) ?? null;
}

export function readAtOf(file: ClosingsFile): number {
  const at = Date.parse(file.generated_at);
  if (!Number.isFinite(at)) throw new Unreadable('no time of reading');
  return at;
}

/** When it was read, how old that is, when the next reading is due, and what we do not know. */
function footer(asked: Asked, noReport: string, link: string) {
  const readAt = readAtOf(asked.file);
  const age = Math.max(0, Math.floor((asked.now - readAt) / 1000));
  const due = (Math.floor(readAt / EVERY) + 1) * EVERY + LANDS_IN;
  const early = asked.days
    .map(({ day }) => [day, knownFrom(day, readAt, asked.zone)] as const)
    .filter(([, from]) => from !== null);
  return {
    read_at: isoSeconds(readAt),
    age_seconds: age,
    late: age > LATE_SECONDS,
    next_due: due > asked.now ? isoSeconds(due) : null,
    not_known: [
      noReport,
      'We do not know holidays or breaks.',
      ...early.map(([day, from]) => `We do not know ${day} yet. Ask again on ${from}.`),
    ],
    credit: CREDIT,
    link,
  };
}

/** What is posted for a run of schools on one day, as a school's or a district's answer has it. */
export function reportOn(file: ClosingsFile, day: string, first: number, schools: number) {
  return reportOver(file, day, { from: [first], to: [first + schools] }, schools);
}

/** The same for several runs of schools, `schools` in all: a city of many districts. */
export function reportOver(file: ClosingsFile, day: string, runs: Runs, schools: number) {
  const reports = new Reports();
  const group = dayIn(file, day);
  if (group !== null && schools > 0)
    walk(group, runs, (_, __, row, shift) => reports.add(group, row, shift));
  return {
    word: reports.word(schools),
    counts: reports.counts,
    ...reports.facts(postedAtOf(readAtOf(file))),
  };
}

/** One school, as its file has it. */
export interface SchoolPlace {
  readonly id: string;
  readonly position: number;
  readonly name: string;
  readonly city: string | null;
  readonly state: string;
  readonly district: { readonly id: string; readonly name: string } | null;
  /** The district's place in the directory. */
  readonly districtPosition: number | null;
}

export function schoolAnswer(school: SchoolPlace, asked: Asked) {
  const readAt = readAtOf(asked.file);
  const postedAt = postedAtOf(readAt);
  const runs = { from: [school.position], to: [school.position + 1] };
  return {
    school: {
      id: school.id,
      name: school.name,
      city: school.city,
      state: school.state,
      district: school.district,
    },
    days: asked.days.map(({ day, which }) => {
      const from = knownFrom(day, readAt, asked.zone);
      if (from !== null)
        return { day, which, status: 'too_early', ...NO_FACTS, known_from: from } as const;
      const reports = new Reports();
      const group = dayIn(asked.file, day);
      if (group !== null) walk(group, runs, (_, __, row, shift) => reports.add(group, row, shift));
      return {
        day,
        which,
        status: reports.word(1),
        ...reports.facts(postedAt),
        known_from: null,
      };
    }),
    ...footer(
      asked,
      'no_report means no list we read named the school. It does not mean the school is open.',
      `${SITE}/?school=${school.id}`,
    ),
  };
}

/** One district, as its file has it: its schools are one run of positions. */
export interface DistrictPlace {
  readonly id: string;
  readonly name: string;
  readonly state: string | null;
  /** Its own place in the directory, and its first school's. */
  readonly position: number;
  readonly first: number;
  readonly ids: readonly string[];
  /** A school's name by its place in the district, made only for a school that is shown. */
  readonly nameOf: (n: number) => string;
}

export function districtAnswer(district: DistrictPlace, asked: Asked) {
  const readAt = readAtOf(asked.file);
  const postedAt = postedAtOf(readAt);
  const { id, name, state, first, ids } = district;
  const runs =
    ids.length === 0 ? { from: [], to: [] } : { from: [first], to: [first + ids.length] };
  return {
    district: { id, name, state, schools: ids.length },
    days: asked.days.map(({ day, which }) => {
      const from = knownFrom(day, readAt, asked.zone);
      if (from !== null)
        return {
          day,
          which,
          status: 'too_early',
          ...NO_FACTS,
          known_from: from,
          counts: null,
          schools: [],
        } as const;
      const reports = new Reports();
      const schools: { id: string; name: string; status: StatusWord }[] = [];
      const group = dayIn(asked.file, day);
      if (group !== null)
        walk(group, runs, (_, position, row, shift) => {
          const n = position - first;
          const status = reports.add(group, row, shift);
          schools.push({ id: ids[n]!, name: district.nameOf(n), status });
        });
      return {
        day,
        which,
        status: reports.word(ids.length),
        ...reports.facts(postedAt),
        known_from: null,
        counts: { ...reports.counts, no_report: ids.length - reports.total },
        schools,
      };
    }),
    ...footer(
      asked,
      'no_report means no list we read named the district or that school. It does not mean the school is open.',
      `${SITE}/?district=${id}`,
    ),
  };
}

/** A state's file, ready to be walked: `row` of a run is its district, or -1 less its place in `others`. */
export interface StatePlaces extends Runs {
  readonly file: StateFile;
  readonly row: readonly number[];
}

export function placesOf(file: StateFile): StatePlaces {
  const { gap, count } = file.districts;
  const { at } = file.others;
  if (gap.length !== count.length) throw new Unreadable('columns of two lengths');
  const from: number[] = [];
  const to: number[] = [];
  const row: number[] = [];
  let other = 0;
  const others = (before: number): void => {
    for (; other < at.length && at[other]! < before; other++) {
      from.push(at[other]!);
      to.push(at[other]! + 1);
      row.push(-1 - other);
    }
  };
  let end = 0;
  for (let n = 0; n < gap.length; n++) {
    const start = end + gap[n]!;
    others(start);
    from.push(start);
    to.push((end = start + count[n]!));
    row.push(n);
  }
  others(Infinity);
  return { file, from, to, row };
}

/** Lines of a column by their numbers, asked in ascending order: only those are cut out. */
export function lineReader(text: string): (line: number) => string {
  let line = 0;
  let from = 0;
  return (wanted) => {
    for (; line < wanted; line++) {
      const end = text.indexOf('\n', from);
      if (end < 0) throw new Unreadable('a column that is too short');
      from = end + 1;
    }
    const end = text.indexOf('\n', from);
    return text.slice(from, end < 0 ? undefined : end);
  };
}

/** The digits of a district's id. */
const DISTRICT = 7;

export function stateAnswer(places: StatePlaces, asked: Asked) {
  const { file, row: rowOf } = places;
  const readAt = readAtOf(asked.file);
  const postedAt = postedAtOf(readAt);
  const { count, ids } = file.districts;
  const idOf = (n: number): string => ids.slice(n * (DISTRICT + 1), n * (DISTRICT + 1) + DISTRICT);
  /** The first row of a district that has several, one after the other. */
  const firstOf = (n: number): number => {
    while (n > 0 && idOf(n - 1) === idOf(n)) n--;
    return n;
  };
  const schoolsOf = (n: number): number => {
    let sum = 0;
    for (let k = n; k < count.length && idOf(k) === idOf(n); k++) sum += count[k]!;
    return sum;
  };
  return {
    state: file.state,
    days: asked.days.map(({ day, which }) => {
      const from = knownFrom(day, readAt, asked.zone);
      if (from !== null)
        return { day, which, known_from: from, totals: null, districts: [], schools: [] } as const;
      const totals: Counts = { closed: 0, delayed: 0, remote: 0, early_dismissal: 0 };
      const districts: { readonly n: number; readonly reports: Reports }[] = [];
      const others: { readonly n: number; readonly reports: Reports }[] = [];
      const group = dayIn(asked.file, day);
      let lastRow = -1;
      if (group !== null)
        walk(group, places, (run, _, row, shift) => {
          const at = rowOf[run]!;
          let reports: Reports;
          if (at < 0) others.push({ n: -1 - at, reports: (reports = new Reports()) });
          else {
            if (at !== lastRow) {
              lastRow = at;
              const n = firstOf(at);
              if (districts.at(-1)?.n !== n) districts.push({ n, reports: new Reports() });
            }
            reports = districts.at(-1)!.reports;
          }
          totals[reports.add(group, row, shift)]++;
        });
      const name = lineReader(file.districts.names);
      const [otherId, otherName, city] = [
        lineReader(file.others.ids),
        lineReader(file.others.names),
        lineReader(file.others.cities),
      ];
      return {
        day,
        which,
        known_from: null,
        totals,
        districts: districts.map(({ n, reports }) => {
          const schools = schoolsOf(n);
          return {
            id: idOf(n),
            name: name(n),
            schools,
            status: reports.word(schools),
            ...reports.counts,
            ...reports.facts(postedAt),
          };
        }),
        schools: others.map(({ n, reports }) => ({
          id: otherId(n),
          name: otherName(n),
          city: city(n),
          status: reports.word(1),
          ...reports.facts(postedAt),
        })),
      };
    }),
    ...footer(
      asked,
      'Anyone not listed here has no report. It does not mean the school is open.',
      `${SITE}/schools/${file.state.toLowerCase()}/`,
    ),
  };
}

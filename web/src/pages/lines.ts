/**
 * A school page's status and chance lines (tools/school-pages.ts), worked out when the site is
 * built with the school panel's own rules: the status from live/closings.json (schoolStatus, at
 * the file's own time and on the school's clock), the chance from predictions/latest.json
 * (schoolOutlook and headlineDay, at that file's own time). Every line names its day, and each
 * block carries the time it is as of, so a page read later still says only what was so then.
 *
 * A block is left out (null), and the page points to the live map instead, when its file was
 * not read, is for another directory, is more than PREDICTIONS_FRESH_MS older than the build
 * (or stamped ahead of it), or the school has no time zone in the predictions file; the chance
 * also where the file has no entry or no forecast for the school. Where a fresh file gives none
 * because of a posted status or a break, the block says that instead (noChance), as the panel does.
 *
 * A school's chance carries the one plain reason the panel shows under its chance (app/chance.ts
 * chanceView, its why's headline), worked out by the panel's own code from the same files (the
 * standing file the predictions file names, and the directory's district names) at the
 * predictions file's time, with no chart drawn, as a page draws none. Where the panel would show
 * no reason, or its reason points at the rows of its build-up below it, which a page does not
 * show, there is none.
 */

import {
  atLocalTime,
  chanceView,
  headlineDay,
  waitInput,
  waitsForNextDay,
  wayBegan,
} from '../app/chance.ts';
import type { Names } from '../app/chance.ts';
import type { StepsSource } from '../app/steps.ts';
import { REASON_KEYS, STATUS_KEYS, copy } from '../copy.ts';
import { chanceFormat } from '../copy-chance.ts';
import { format } from '../copy-format.ts';
import { pagesCopy, pagesFormat } from '../copy-pages.ts';
import type { StatusKey } from '../copy.ts';
import { decodeDay } from '../data/closings.ts';
import { mapDay, zoneOf, zonesOf } from '../data/map-day.ts';
import type { MapZones } from '../data/map-day.ts';
import {
  NO_STATUS,
  PREDICTIONS_AHEAD_MS,
  PREDICTIONS_FRESH_MS,
  sameStamp,
  schoolOutlook,
  schoolStatus,
} from '../data/school-day.ts';
import type { Outlook, SchoolStatus, StatusRow } from '../data/school-day.ts';
import { parseInstant } from '../state/instant.ts';
import { Status } from '../types/generated/index.ts';
import type {
  ClosingsFile,
  DirectoryStamp,
  LocalDate,
  PredictionsFile,
  StandingFile,
} from '../types/generated/index.ts';

const DOT = ' · ';

/** The live files a build read, checked, and when it was built. */
export interface LiveInputs {
  readonly closings: ClosingsFile | null;
  readonly predictions: PredictionsFile | null;
  /** The standing file the predictions file names (data/standing.ts), checked, or null. */
  readonly standing?: StandingFile | null;
  /** When the build ran: a file older than this by more than PREDICTIONS_FRESH_MS is not used. */
  readonly builtAt: Date;
}

/** What a build says about a school's days: each line dated, and the time they are as of. */
export interface Block {
  readonly lines: readonly string[];
  /** The file's generated_at, as an instant and as the file writes it. */
  readonly at: Date;
  readonly generatedAt: string;
  /** The clock the lines and the time are told by. */
  readonly timeZone: string;
  /** A chance's one plain reason, as the panel says it under the chance, or null for none. */
  readonly reason?: string | null;
  /** A status's rows by day, earliest first, and the day it is told for when it has no row. */
  readonly rows?: readonly DayStatus[];
  /** Those rows as a list says them after a name, without when they were posted. */
  readonly posted?: readonly string[];
  readonly shown?: LocalDate | null;
  /** A chance's day and its chance of no school; absent where the lines say why there is none. */
  readonly forecast?: { readonly day: LocalDate; readonly noSchool: number };
  /**
   * For a place's range (placeChance), each day still ahead at the file's time that the file gives
   * a chance for, earliest first, and whether a posted status decides it here already.
   */
  readonly ahead?: readonly DayChance[];
  /** Where the lines say when the next chance shows, the clock's day they are told on. */
  readonly waitsFrom?: LocalDate;
  /**
   * When what the lines say last changed, as far as the files tell (changedAt, chanceChanged):
   * the page's sitemap lastmod, which a file read again with the same news in it never moves.
   */
  readonly changed?: Date;
}

/** One day's chance of no school, before a place's schools are read together. */
export interface DayChance {
  readonly day: LocalDate;
  readonly noSchool: number;
  readonly decided: boolean;
}

/** The days a place's schools have a posted status for: any of them, and more than half of them. */
export interface PostedDays {
  readonly some: ReadonlySet<LocalDate>;
  readonly most: ReadonlySet<LocalDate>;
  /** Every one of them. */
  readonly all: ReadonlySet<LocalDate>;
}

/** One day's status, without when it was posted. */
export interface DayStatus {
  readonly day: LocalDate;
  readonly status: StatusKey;
  /** "2-hour delay", "Starts at 10:00 AM", or null. */
  readonly detail: string | null;
}

/** The live inputs with the zones read from the predictions file, for one directory. */
export interface LiveContext {
  readonly live: LiveInputs;
  readonly stamp: DirectoryStamp;
  /** The predictions file's zones, when it is for this directory. */
  readonly zones: MapZones | null;
  /** The schools the closings file has a row for on any day, when it is for this directory. */
  readonly listed: ReadonlySet<number>;
  /** Those of each day. */
  readonly postedOn: ReadonlyMap<LocalDate, ReadonlySet<number>>;
  /** Each district's outlook, worked out once for all its schools. */
  readonly outlooks: Map<number, Outlook>;
  /** The directory's district names, as the panel reads them for the districts next door. */
  readonly names: Names | null;
  /** Each district's reason, by the days its school's status decides, worked out once. */
  readonly reasons: Map<string, string | null>;
  /** Each private school's place in the predictions file's schools, for its standing. */
  readonly privates: Map<number, number>;
  /** When the map day of a clock began (dayBegan), by clock and instant. */
  readonly began: Map<string, Date>;
}

/** The context for a directory: the zones of a predictions file written for it. */
export function liveContext(
  live: LiveInputs,
  stamp: DirectoryStamp,
  names: Names | null = null,
): LiveContext {
  const { predictions, closings } = live;
  const zones =
    predictions !== null && sameStamp(predictions.directory, stamp) ? zonesOf(predictions) : null;
  const listed = new Set<number>();
  const postedOn = new Map<LocalDate, ReadonlySet<number>>();
  if (closings !== null && sameStamp(closings.directory, stamp)) {
    for (const group of closings.days) {
      const { schools } = decodeDay(group);
      postedOn.set(group.day, new Set(schools));
      for (const school of schools) listed.add(school);
    }
  }
  const privates = new Map<number, number>();
  if (predictions !== null && sameStamp(predictions.directory, stamp)) {
    (predictions.schools ?? []).forEach((entry, i) => privates.set(entry.school, i));
  }
  return {
    live,
    stamp,
    zones,
    listed,
    postedOn,
    outlooks: new Map(),
    names,
    reasons: new Map(),
    privates,
    began: new Map(),
  };
}

/**
 * The standing file as the panel reads it (data/standing.ts standingOf, whose module reads the
 * page's live roots as it loads, so it cannot load here): the stamp's, with the columns its rows
 * read, or null.
 */
export function standingFor(value: unknown, stamp: string | null | undefined): StandingFile | null {
  if (typeof stamp !== 'string' || !/^[0-9a-f]{12}$/u.test(stamp)) return null;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const file = value as Partial<StandingFile>;
  if (file.schema_version !== 1 || file.stamp !== stamp) return null;
  const count = file.directory?.districts;
  if (typeof count !== 'number') return null;
  const columns = [file.winter, file.flags, file.usual?.advisory, file.usual?.warning];
  if (!columns.every((column) => Array.isArray(column) && column.length === count)) return null;
  if (file.levels === undefined || file.ref === undefined || file.record === undefined) return null;
  return file as StandingFile;
}

/**
 * Whose steps the standing file gives, as the panel finds them (app/school.ts stepsSource): the
 * school's district, or the private school by its place in the predictions file's schools; null
 * without the file, or with one for another directory. `school` is null for a district's page.
 */
export function stepsOf(
  context: LiveContext,
  school: number | null,
  district: number,
): StepsSource | null {
  const { predictions, standing } = context.live;
  if (predictions === null || standing === undefined || standing === null) return null;
  if (!sameStamp(standing.directory, predictions.directory)) return null;
  const forecastCheck = predictions.forecast_check ?? [];
  if (district >= 0)
    return { file: standing, unit: { kind: 'district', index: district }, forecastCheck };
  const index = school === null ? undefined : context.privates.get(school);
  return index === undefined
    ? null
    : { file: standing, unit: { kind: 'school', index }, forecastCheck };
}

/** Who a school's chance section names: its district's short name, or a private school's own. */
export interface ChanceUnit {
  readonly name: string;
  readonly state: string | null;
}

/**
 * The one plain reason the panel shows under a school's chance (its why's headline), from the
 * panel's own chanceView at the predictions file's time, with no chart drawn; null where it shows
 * none, or where its reason sends the reader to the build-up's rows ("The parts below add up to
 * this chance"), which the page does not show.
 */
export function reasonOf(
  context: LiveContext,
  input: {
    readonly outlook: NonNullable<Outlook>;
    readonly decided: { readonly today: boolean; readonly tomorrow: boolean };
    readonly school: number;
    readonly district: number;
    readonly unit: ChanceUnit;
    readonly at: Date;
    /** What the panel heads at `at` (headlineDay): its why's base says the day's alert. */
    readonly base:
      | { readonly kind: string; readonly alert?: string | null; readonly weather?: string | null }
      | undefined;
  },
): string | null {
  const { outlook, decided, school, district, unit, at, base } = input;
  const key =
    district >= 0
      ? `${String(district)}:${String(decided.today)}:${String(decided.tomorrow)}`
      : null;
  if (key !== null && context.reasons.has(key)) return context.reasons.get(key) ?? null;
  const { closings } = context.live;
  let reason: string | null;
  try {
    const view = chanceView({
      outlook,
      decided,
      status: [],
      district: unit.name,
      state: unit.state,
      closings: closings !== null && sameStamp(closings.directory, context.stamp) ? closings : null,
      names: context.names,
      now: at,
      timeZone: outlook.timeZone,
      steps: stepsOf(context, school, district),
    });
    const headline = (view?.bare ?? view)?.why?.headline ?? null;
    const named = base?.kind === 'class' ? (base.alert ?? base.weather ?? null) : null;
    // The day's alert out, or over: the same line but for that.
    const below =
      view !== null &&
      named !== null &&
      [false, true].some(
        (over) =>
          headline ===
          chanceFormat.plain.headline.parts(named, chanceFormat.weekday(view.day), over),
      );
    reason = below ? null : headline;
  } catch {
    // A value the panel's words refuse: no reason rather than a wrong one.
    reason = null;
  }
  if (key !== null) context.reasons.set(key, reason);
  return reason;
}

/** A file's time, when it is fresh enough at the build to be written into a page. */
function freshAt(generatedAt: string, builtAt: Date): Date | null {
  const at = parseInstant(generatedAt);
  if (at === null) return null;
  const age = builtAt.getTime() - at.getTime();
  return age <= PREDICTIONS_FRESH_MS && age >= -PREDICTIONS_AHEAD_MS ? at : null;
}

function statusKey(status: Status): StatusKey {
  return STATUS_KEYS[status] ?? 'closed';
}

/** How long a delay is or when a day starts or ends: "2-hour delay", or null. */
function rowDetail(row: StatusRow): string | null {
  if (row.status === Status.delayed) return format.delay(row.shiftMinutes, row.clockMinute);
  if (row.status === Status.early_dismissal) {
    return format.dismissal(row.shiftMinutes, row.clockMinute);
  }
  return null;
}

/** One row's line: "Delayed start Mon, Nov 30 · 2-hour delay · Ice · Posted Mon, Nov 30, 5:12 AM CST". */
function rowLine(row: StatusRow, day: LocalDate, timeZone: string): string {
  const parts = [pagesFormat.statusOn(statusKey(row.status), day)];
  const detail = rowDetail(row);
  if (detail !== null) parts.push(detail);
  if (row.manual) parts.push(copy.detail.confirmed);
  const reason = row.reason === null ? undefined : REASON_KEYS[row.reason];
  if (reason !== undefined) parts.push(copy.reason[reason]);
  if (row.announcedAt !== null) parts.push(pagesFormat.posted(row.announcedAt, timeZone));
  return parts.join(DOT);
}

/** The status read at `at` on the school's clock (NO_STATUS without a closings file for it). */
function statusAt(context: LiveContext, school: number, timeZone: string, at: Date): SchoolStatus {
  const { closings } = context.live;
  if (closings === null || !sameStamp(closings.directory, context.stamp)) return NO_STATUS;
  // A school with no row on any day: what schoolStatus gives it, without reading the rows.
  if (!context.listed.has(school)) return NO_STATUS;
  return schoolStatus({
    school,
    directory: context.stamp,
    closings,
    // live/covered.json is not read: a page never says a school is open.
    covered: null,
    now: at,
    timeZone,
  });
}

/**
 * The days a place's schools have a status for, from the closings file however old it is and
 * whether or not every school's clock is known: a day a school is posted closed on is decided even
 * where the status itself cannot be shown (statusBlock), as on the school's own page.
 */
export function postedDays(context: LiveContext, schools: readonly number[]): PostedDays {
  const some = new Set<LocalDate>();
  const most = new Set<LocalDate>();
  const all = new Set<LocalDate>();
  for (const [day, posted] of context.postedOn) {
    const n = schools.reduce((sum, school) => (posted.has(school) ? sum + 1 : sum), 0);
    if (n > 0) some.add(day);
    if (2 * n > schools.length) most.add(day);
    if (n > 0 && n === schools.length) all.add(day);
  }
  return { some, most, all };
}

/** A school's time zone, as the predictions file gives it (its district's, or its own). */
export function schoolZoneOf(
  context: LiveContext,
  school: number,
  district: number,
): string | null {
  return context.zones === null ? null : zoneOf(context.zones, school, district);
}

/**
 * The status block: one line for each day the panel would show a row for at the file's time (its
 * today, its tomorrow and any later day), and for the day the map shows the school at that time
 * when it has no row, "No closing, delay or remote day posted for <day>." Null where it cannot
 * be said (see the module's note).
 */
export function statusBlock(context: LiveContext, school: number, district: number): Block | null {
  const { closings, builtAt } = context.live;
  if (closings === null || !sameStamp(closings.directory, context.stamp)) return null;
  const timeZone = schoolZoneOf(context, school, district);
  const at = freshAt(closings.generated_at, builtAt);
  if (timeZone === null || at === null) return null;
  try {
    const status = statusAt(context, school, timeZone, at);
    const rows: {
      day: LocalDate;
      line: string;
      told?: DayStatus;
      posted?: Date | null;
    }[] = [];
    const today = format.localDay(at, timeZone);
    const tomorrow = nextDay(today);
    const add = (day: LocalDate, row: StatusRow): void => {
      rows.push({
        day,
        line: rowLine(row, day, timeZone),
        told: { day, status: statusKey(row.status), detail: rowDetail(row) },
        posted: row.announcedAt,
      });
    };
    if (status.today !== null && status.today !== 'open') add(today, status.today);
    if (status.tomorrow !== null) add(tomorrow, status.tomorrow);
    for (const { day, row } of status.later ?? []) add(day, row);
    const shown = mapDay(at, timeZone);
    if (shown !== null && !rows.some((row) => row.day === shown)) {
      rows.push({ day: shown, line: pagesFormat.nothingPosted(shown) });
    }
    if (rows.length === 0) return null;
    rows.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    const told = rows.flatMap((row) => (row.told === undefined ? [] : [row.told]));
    return {
      lines: rows.map((row) => row.line),
      at,
      generatedAt: closings.generated_at,
      timeZone,
      rows: told,
      posted: told.map(({ day, status: key, detail }) =>
        [pagesFormat.statusOn(key, day), detail].filter((part) => part !== null).join(DOT),
      ),
      shown,
      changed: rows.reduce(
        (newest, { posted }) =>
          posted === null || posted === undefined || posted > at ? newest : later(newest, posted),
        dayBegan(context, at, timeZone),
      ),
    };
  } catch {
    // A zone or a value the formatters refuse: no status rather than a wrong one.
    return null;
  }
}

const HALF_HOUR_MS = 30 * 60_000;

/**
 * When the day the map shows at `at` began on a clock (3:30 PM the day before: map-day.ts), found
 * by its half hours; `at` itself where the clock cannot be read.
 */
function dayBegan(context: LiveContext, at: Date, timeZone: string): Date {
  const key = `${timeZone} ${String(at.getTime())}`;
  const known = context.began.get(key);
  if (known !== undefined) return known;
  const shown = mapDay(at, timeZone);
  let began = at;
  if (shown !== null) {
    let half = Math.floor(at.getTime() / HALF_HOUR_MS) * HALF_HOUR_MS;
    // A map day is 24 hours, one more or less where the clocks change.
    for (let n = 0; n < 52 && mapDay(new Date(half), timeZone) === shown; n++) {
      began = new Date(half);
      half -= HALF_HOUR_MS;
    }
  }
  context.began.set(key, began);
  return began;
}

/** The later of two instants. */
function later(a: Date, b: Date): Date {
  return a > b ? a : b;
}

/** The calendar day after `day`. */
function nextDay(day: LocalDate): LocalDate {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * The chance block: "Chance of no school on Tue, Dec 1: 4% · Delayed start: 2%", for the day the
 * panel would head at the predictions file's time (headlineDay), its decided days told by the
 * closings file. `school` is the school's position, or null for a district's page; `district`
 * its district's, or -1 for a private school; `unit`, who its chance section names, for a
 * school's reason, and `explain`, what finds it (reasonOf): the build gives it, the page's live
 * refresh (live.ts) does not, so its script carries none of the panel's why. `place`, for a
 * district's page, is the days its schools have a status for (postedDays): a day most of them have
 * one for is decided, so its page and lists give no chance for it, and one some have it for says
 * that the chance is the others'.
 */
export function chanceBlock(
  context: LiveContext,
  school: number | null,
  district: number,
  unit: ChanceUnit | null = null,
  explain: typeof reasonOf | null = null,
  place: PostedDays | null = null,
): Block | null {
  const { predictions, builtAt } = context.live;
  if (predictions === null || !sameStamp(predictions.directory, context.stamp)) return null;
  const at = freshAt(predictions.generated_at, builtAt);
  if (at === null) return null;
  try {
    const read = (): Outlook =>
      schoolOutlook({
        district: district >= 0 ? district : null,
        school,
        directory: context.stamp,
        shipped: true,
        predictions,
        now: at,
      });
    let outlook: Outlook;
    if (district >= 0) {
      // A district's schools share its outlook: the file is read for it once.
      const known = context.outlooks.get(district);
      outlook = known === undefined ? read() : known;
      if (known === undefined) context.outlooks.set(district, outlook);
    } else outlook = read();
    if (outlook === null) return null;
    const status = school === null ? NO_STATUS : statusAt(context, school, outlook.timeZone, at);
    const today = format.localDay(at, outlook.timeZone);
    const decided = {
      today: (status.today !== null && status.today !== 'open') || place?.most.has(today) === true,
      tomorrow: status.tomorrow !== null || place?.most.has(nextDay(today)) === true,
    };
    // Only what a place's range is read from: a public school's page speaks for itself alone.
    const ahead =
      school === null || district < 0 ? { ahead: daysAhead(outlook, decided, today, at) } : {};
    const forecast = headlineDay(outlook, decided, at);
    if (forecast === null) {
      const none = noChance(context, outlook, decided, at);
      if (none === null) return null;
      // Decided for most of a place, and still open at a school whose own page gives the chance.
      const open =
        place !== null &&
        none.lines[0] === pagesCopy.chanceDecided &&
        ahead.ahead?.some(({ day }) => !place.all.has(day)) === true;
      return { ...none, ...ahead, ...(open ? { lines: [pagesCopy.chanceMostDecided] } : {}) };
    }
    const partly = place?.some.has(forecast.day) === true;
    const reason =
      school === null || unit === null || explain === null
        ? null
        : explain(context, {
            outlook,
            decided,
            school,
            district,
            unit,
            at,
            base: forecast.detail?.why?.base,
          });
    return {
      lines: [pagesFormat.chanceLine(forecast.day, forecast.noSchool, forecast.delay, partly)],
      at,
      generatedAt: predictions.generated_at,
      timeZone: outlook.timeZone,
      reason,
      forecast: { day: forecast.day, noSchool: forecast.noSchool },
      ...ahead,
      changed: chanceChanged(
        forecast,
        at,
        later(
          dayBegan(context, at, outlook.timeZone),
          forecast.day === today ? new Date(0) : tomorrowBegan(outlook, decided.today, today, at),
        ),
      ),
    };
  } catch {
    return null;
  }
}

/** The days a file still gives a chance for at `at` (headlineDay with nothing decided). */
function daysAhead(
  outlook: Outlook,
  decided: { readonly today: boolean; readonly tomorrow: boolean },
  today: LocalDate,
  at: Date,
): DayChance[] {
  const found: DayChance[] = [];
  for (const only of [
    { today: false, tomorrow: true },
    { today: true, tomorrow: false },
  ]) {
    const day = headlineDay(outlook, only, at);
    if (day === null) continue;
    found.push({
      day: day.day,
      noSchool: day.noSchool,
      decided: day.day === today ? decided.today : decided.tomorrow,
    });
  }
  return found;
}

/**
 * When tomorrow's chance took the place of what was there: as the school day today got under way,
 * or, where today gives no chance (a day off, or a posted status), as today began, when the file
 * first holds tomorrow (chance.ts waitsForNextDay).
 */
function tomorrowBegan(
  outlook: NonNullable<Outlook>,
  decided: boolean,
  today: LocalDate,
  at: Date,
): Date {
  const { today: day, timeZone } = outlook;
  const began =
    day.state === 'forecast' && !decided
      ? wayBegan(today, timeZone, day.detail?.busesAt ?? null)
      : atLocalTime(today, 0, 0, timeZone);
  return began > at ? at : began;
}

/**
 * When a chance last read otherwise: the predictions file carries the last other percent and its
 * time for as long as the chance holds. With none, when the page began to speak of its day: never
 * the file's own time, which moves with every file.
 */
function chanceChanged(
  forecast: {
    readonly detail?: { readonly previous: { at: Date } | null };
  },
  at: Date,
  began: Date,
): Date {
  const previous = forecast.detail?.previous ?? null;
  return previous === null || previous.at > at ? began : later(began, previous.at);
}

/**
 * Why a fresh file gives no chance, as the panel tells it: every day ahead has a posted status, or
 * no school day is near enough yet (app/chance.ts waitsForNextDay, whose words are said here with
 * their days dated). Null for any other cause: the page then points to the live map.
 */
function noChance(
  context: LiveContext,
  outlook: NonNullable<Outlook>,
  decided: { readonly today: boolean; readonly tomorrow: boolean },
  at: Date,
): Block | null {
  let line: string;
  let waits: { readonly waitsFrom?: LocalDate } = {};
  if (decided.today || decided.tomorrow) line = pagesCopy.chanceDecided;
  else if (waitsForNextDay(outlook, decided, at)) {
    const wait = waitInput(outlook, at);
    line = wait === null ? pagesCopy.chanceWaits : pagesFormat.waiting(wait);
    waits = { waitsFrom: format.localDay(at, outlook.timeZone) };
  } else return null;
  return {
    lines: [line],
    at,
    generatedAt: context.live.predictions?.generated_at ?? '',
    timeZone: outlook.timeZone,
    reason: null,
    ...waits,
    changed: dayBegan(context, at, outlook.timeZone),
  };
}

/**
 * The status of a place's schools together (a district's, a town's, a county's, a state's), from
 * their own blocks: for each day with a status, one line for each status and how many schools have
 * it ("Closed Mon, Jan 11: 43 of 45 schools"), all of them whatever each delay's length; and for
 * the day the map shows, when none of them has
 * a row for it, that nothing is posted. Null unless every school's status can be told.
 */
export function placeStatus(blocks: readonly (Block | null)[]): Block | null {
  const told = blocks.filter((block): block is Block => block !== null);
  const first = told[0];
  if (first === undefined || told.length !== blocks.length) return null;
  const counts = new Map<string, DayStatus & { schools: number }>();
  const days = new Set<LocalDate>();
  let shown: LocalDate | null = null;
  let changed = new Date(0);
  // Past midnight on one of a place's clocks, the day that is over there is over for its count.
  const zones = new Set(told.map((block) => block.timeZone));
  const today =
    [...zones]
      .map((zone) => format.localDay(first.at, zone))
      .sort()
      .at(-1) ?? '';
  for (const block of told) {
    if (block.changed !== undefined) changed = later(changed, block.changed);
    // Two clocks can show two days (a state in two zones, near 3:30 PM): the later one is said.
    const day = block.shown ?? null;
    if (day !== null && (shown === null || day > shown)) shown = day;
    for (const row of block.rows ?? []) {
      if (row.day < today) continue;
      days.add(row.day);
      const key = `${row.day} ${row.status}`;
      const found = counts.get(key);
      if (found === undefined) counts.set(key, { ...row, schools: 1 });
      else {
        // How long a delay is, said only where it is the same at every one of them: each line's
        // count is then all the schools with that status, never a part that reads as all.
        counts.set(key, {
          ...found,
          detail: found.detail === row.detail ? row.detail : null,
          schools: found.schools + 1,
        });
      }
    }
  }
  const rows = [...counts.values()].sort((a, b) =>
    a.day < b.day ? -1 : a.day > b.day ? 1 : b.schools - a.schools,
  );
  const lines = rows.map(({ day, status, detail, schools }) => ({
    day,
    line: pagesFormat.statusAmong(status, detail, day, schools, blocks.length),
  }));
  // In a list, a day with several statuses says them in one line.
  const posted = [...days].sort().map((day) => {
    const those = rows.filter((row) => row.day === day);
    return those.length > 1
      ? pagesFormat.statusesAmong(day, blocks.length, those)
      : (lines.find((line) => line.day === day)?.line ?? '');
  });
  if (shown !== null && !days.has(shown)) {
    lines.push({ day: shown, line: pagesFormat.nothingPosted(shown) });
    lines.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  }
  return {
    lines: lines.map(({ line }) => line),
    at: first.at,
    generatedAt: first.generatedAt,
    timeZone: mostZone(told),
    rows,
    posted,
    shown,
    changed,
  };
}

/** The clock most of a place's schools or districts are on, the first of them on a tie. */
function mostZone(blocks: readonly Block[]): string {
  const counts = new Map<string, number>();
  for (const { timeZone } of blocks) counts.set(timeZone, (counts.get(timeZone) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/**
 * The chances of a place's districts (or private schools) together, for one day: from the lowest
 * to the highest of all that have that day open, or the one line they say (the wait for the next
 * school day). The day is the first that most of them still have ahead and that most of its
 * schools have no status for (`posted`, postedDays); so where one clock of two is past a morning,
 * the few on the other do not speak for the place. With no such day, the chance of those still
 * open on a day most are decided on. A day some schools have a status for says that the chance is
 * the others'. Null where they say neither.
 */
export function placeChance(
  blocks: readonly (Block | null)[],
  posted: PostedDays | null = null,
  by: 'district' | 'school' = 'district',
): Block | null {
  const told = blocks.filter((block): block is Block => block !== null);
  const first = told[0];
  if (first === undefined) return null;
  const { at, generatedAt } = first;
  const timeZone = mostZone(told);
  const changed = told.reduce(
    (newest, block) => (block.changed === undefined ? newest : later(newest, block.changed)),
    new Date(0),
  );
  // Each day most of them have ahead, and the chances of those it is still open for.
  const days = new Map<LocalDate, { ahead: number; open: number[] }>();
  for (const block of told) {
    for (const { day, noSchool, decided } of block.ahead ?? []) {
      const found = days.get(day) ?? { ahead: 0, open: [] };
      days.set(day, found);
      found.ahead++;
      if (!decided) found.open.push(noSchool);
    }
  }
  const given = [...days]
    .filter(([, { ahead, open }]) => 2 * ahead >= told.length && open.length > 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const chosen = given.find(([day]) => posted?.most.has(day) !== true) ?? given[0];
  if (chosen !== undefined) {
    const [day, { open }] = chosen;
    // Some of thousands of schools: Math.min takes no list that long.
    const low = open.reduce((least, each) => Math.min(least, each));
    const high = open.reduce((most, each) => Math.max(most, each));
    const line = pagesFormat.chanceRange(day, low, high, by, posted?.some.has(day) === true);
    return { lines: [line], at, generatedAt, timeZone, changed };
  }
  if (told.length !== blocks.length) return null;
  // Where some have a status for every day ahead and the others wait, the wait is what is left;
  // past midnight on one clock of two, the one told on the earlier day holds for both.
  const waits = told
    .filter((block) => block.waitsFrom !== undefined)
    .sort((a, b) => ((a.waitsFrom ?? '') < (b.waitsFrom ?? '') ? -1 : 1));
  const line =
    waits[0]?.lines[0] ??
    // Each says that its days are decided, at every school or at most.
    (told.some(({ lines }) => lines[0] === pagesCopy.chanceMostDecided)
      ? pagesCopy.chanceMostDecided
      : told.every(({ lines }) => lines[0] === pagesCopy.chanceDecided)
        ? pagesCopy.chanceDecided
        : undefined);
  return line === undefined ? null : { lines: [line], at, generatedAt, timeZone, changed };
}

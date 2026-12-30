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
 * also where a status posted for the school decides each day there would be one for.
 *
 * Where the file is read and only holds no school day ahead yet (from 7:30 AM on a Friday, through
 * a weekend or a break), the chance's place says when the next one shows, in the words and by the
 * rule of the panel (app/chance.ts waitsForNextDay and waitLine). They always name the day it
 * shows, never "later today": a page is read later than it is built. They turn with the calendar on
 * every page at once, so they are no change of a page (key '': changes.ts).
 *
 * A school's chance carries the one plain reason the panel shows under its chance (app/chance.ts
 * chanceView, its why's headline), worked out by the panel's own code from the same files (the
 * standing file the predictions file names, and the directory's district names) at the
 * predictions file's time, with no chart drawn, as a page draws none. Where the panel would show
 * no reason, or its reason points at the rows of its build-up below it, which a page does not
 * show, there is none.
 */

import { chanceView, headlineDay, waitLine, waitsForNextDay } from '../app/chance.ts';
import type { Names } from '../app/chance.ts';
import type { StepsSource } from '../app/steps.ts';
import { REASON_KEYS, STATUS_KEYS, copy } from '../copy.ts';
import { chanceFormat } from '../copy-chance.ts';
import { format } from '../copy-format.ts';
import { pagesFormat } from '../copy-pages.ts';
import type { StatusKey } from '../copy.ts';
import { decodeDay } from '../data/closings.ts';
import { mapDay, zoneOf, zonesOf } from '../data/map-day.ts';
import type { MapZones } from '../data/map-day.ts';
import type { WhyDetail } from '../data/forecast-detail.ts';
import {
  NO_STATUS,
  PREDICTIONS_AHEAD_MS,
  PREDICTIONS_FRESH_MS,
  sameStamp,
  schoolDayFrom,
  schoolOutlook,
  schoolStatus,
} from '../data/school-day.ts';
import type { Outlook, SchoolStatus, StatusRow } from '../data/school-day.ts';
import { nextChance } from '../data/school-calendar.ts';
import type { UnitPosts } from './posted.ts';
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
/** No posted status decides a day: whether the file has a chance ahead at all (waitsForNextDay). */
const NONE_DECIDED = { today: false, tomorrow: false } as const;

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
  /**
   * What of the lines a page's lastmod counts as a change (changes.ts): each posted row's day and
   * what it says, '' for none; for a chance, its day (the build adds how high it is and what it is
   * from, changes.ts chanceKey), '' for the words in its place while the next is waited for (`waits`).
   */
  readonly key: string;
  /**
   * The day after which this is old: a chance's own; the last day before the next one shows; for a
   * status with something posted, the day the map shows. A page says the earlier of its two
   * (render.ts oldOnce).
   */
  readonly until?: LocalDate | undefined;
  /** Whether it is no chance but the words in its place: when the next one shows. */
  readonly waits?: true;
  /** A chance's chance of no school, 0 to 1. */
  readonly chance?: number;
  /** A chance's one plain reason, as the panel says it under the chance, or null for none. */
  readonly reason?: string | null;
  /** What that reason is from: the file's own why of the day, or null where it gives none. */
  readonly why?: WhyDetail | null;
  /** A status's days, as its first sentence answers for them (copy-pages.ts answer); null for none posted. */
  readonly days?: readonly PostedDay[];
}

/** A day a status block has a line for, and what is posted for it, or null for nothing. */
export interface PostedDay {
  readonly day: LocalDate;
  readonly status: StatusKey | null;
  /** How many of a district's schools have it, of how many, where not all do. */
  readonly some?: readonly [some: number, all: number];
}

/** The live inputs with the zones read from the predictions file, for one directory. */
export interface LiveContext {
  readonly live: LiveInputs;
  readonly stamp: DirectoryStamp;
  /** The predictions file's zones, when it is for this directory. */
  readonly zones: MapZones | null;
  /** The schools the closings file has a row for on any day, when it is for this directory. */
  readonly listed: ReadonlySet<number>;
  /** Each district's outlook, worked out once for all its schools. */
  readonly outlooks: Map<number, Outlook>;
  /** The directory's district names, as the panel reads them for the districts next door. */
  readonly names: Names | null;
  /** Each district's reason, by the days its school's status decides, worked out once. */
  readonly reasons: Map<string, string | null>;
  /** Each private school's place in the predictions file's schools, for its standing. */
  readonly privates: Map<number, number>;
  /** Each listed school's status, by the instant it is read at, worked out once for all that say it. */
  readonly statuses: Map<number, Map<number, SchoolStatus>>;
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
  if (closings !== null && sameStamp(closings.directory, stamp)) {
    for (const group of closings.days)
      for (const school of decodeDay(group).schools) listed.add(school);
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
    outlooks: new Map(),
    names,
    reasons: new Map(),
    privates,
    statuses: new Map(),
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
      // The page has no "Up from 15% yesterday" for the reason to agree with.
      movedHidden: true,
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

export function statusKey(status: Status): StatusKey {
  return STATUS_KEYS[status] ?? 'closed';
}

/** How late a row's day starts or how early it ends ("2-hour delay"), or null. */
export function rowDetail(row: StatusRow): string | null {
  if (row.status === Status.delayed) return format.delay(row.shiftMinutes, row.clockMinute);
  if (row.status === Status.early_dismissal)
    return format.dismissal(row.shiftMinutes, row.clockMinute);
  return null;
}

/** How long a row's delay is, without when it starts ("2-hour delay"), or null. */
export function rowDelay(row: StatusRow): string | null {
  return row.status === Status.delayed ? format.delay(row.shiftMinutes, null) : null;
}

/** The weather a row names ("Winter storm"), or null. */
export function rowReason(row: StatusRow): string | null {
  const reason = row.reason === null ? undefined : REASON_KEYS[row.reason];
  return reason === undefined ? null : copy.reason[reason];
}

/** One row's line: "Delayed start Mon, Nov 30 · 2-hour delay · Ice · Posted Mon, Nov 30, 5:12 AM CST". */
function rowLine(row: StatusRow, day: LocalDate, timeZone: string): string {
  const parts = [pagesFormat.statusOn(statusKey(row.status), day)];
  const detail = rowDetail(row);
  if (detail !== null) parts.push(detail);
  if (row.manual) parts.push(copy.detail.confirmed);
  const reason = rowReason(row);
  if (reason !== null) parts.push(reason);
  if (row.announcedAt !== null) parts.push(pagesFormat.posted(row.announcedAt, timeZone));
  return parts.join(DOT);
}

/** The status read at `at` on the school's clock (NO_STATUS without a closings file for it). */
export function statusAt(
  context: LiveContext,
  school: number,
  timeZone: string,
  at: Date,
): SchoolStatus {
  const { closings } = context.live;
  if (closings === null || !sameStamp(closings.directory, context.stamp)) return NO_STATUS;
  // A school with no row on any day: what schoolStatus gives it, without reading the rows.
  if (!context.listed.has(school)) return NO_STATUS;
  let known = context.statuses.get(at.getTime());
  if (known === undefined) {
    known = new Map();
    context.statuses.set(at.getTime(), known);
  }
  let status = known.get(school);
  if (status === undefined) {
    status = schoolStatus({
      school,
      directory: context.stamp,
      closings,
      // live/covered.json is not read: a page never says a school is open.
      covered: null,
      now: at,
      timeZone,
    });
    known.set(school, status);
  }
  return status;
}

/** A school's time zone, as the predictions file gives it (its district's, or its own). */
export function schoolZoneOf(
  context: LiveContext,
  school: number,
  district: number,
): string | null {
  return context.zones === null ? null : zoneOf(context.zones, school, district);
}

/** The closings file's time, where a build may say what it holds (freshAt); null otherwise. */
export function closingsAt(context: LiveContext): Date | null {
  const { closings, builtAt } = context.live;
  if (closings === null || !sameStamp(closings.directory, context.stamp)) return null;
  return freshAt(closings.generated_at, builtAt);
}

/** Each of a status's rows with its day, earliest first: today's, tomorrow's, then the later ones. */
export function postedRows(
  status: SchoolStatus,
  today: LocalDate,
): { readonly day: LocalDate; readonly row: StatusRow }[] {
  const rows: { day: LocalDate; row: StatusRow }[] = [];
  if (status.today !== null && status.today !== 'open')
    rows.push({ day: today, row: status.today });
  if (status.tomorrow !== null) rows.push({ day: nextDay(today), row: status.tomorrow });
  return [...rows, ...(status.later ?? [])];
}

/**
 * The status block: one line for each day the panel would show a row for at the file's time (its
 * today, its tomorrow and any later day), and for the day the map shows the school at that time,
 * or Monday on a weekend, when it has no row, "No closing, delay or remote day posted for <day>."
 * Null where it cannot be said (see the module's note).
 */
export function statusBlock(context: LiveContext, school: number, district: number): Block | null {
  const { closings, builtAt } = context.live;
  if (closings === null || !sameStamp(closings.directory, context.stamp)) return null;
  const timeZone = schoolZoneOf(context, school, district);
  const at = freshAt(closings.generated_at, builtAt);
  if (timeZone === null || at === null) return null;
  try {
    const status = statusAt(context, school, timeZone, at);
    const posted = postedRows(status, format.localDay(at, timeZone));
    const rows: { day: LocalDate; line: string; status: StatusKey | null }[] = posted.map(
      ({ day, row }) => ({
        day,
        line: rowLine(row, day, timeZone),
        status: statusKey(row.status),
      }),
    );
    const keys = posted.map(({ day, row }) => {
      const { status: code, shiftMinutes, clockMinute, manual, reason } = row;
      return [day, code, shiftMinutes, clockMinute, manual ? 1 : 0, reason].join(':');
    });
    const mapped = mapDay(at, timeZone);
    const shown = mapped === null ? null : schoolDayFrom(mapped);
    if (shown !== null && !rows.some((row) => row.day === shown)) {
      rows.push({ day: shown, line: pagesFormat.nothingPosted(shown), status: null });
    }
    if (rows.length === 0) return null;
    rows.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    return {
      lines: rows.map((row) => row.line),
      at,
      generatedAt: closings.generated_at,
      timeZone,
      days: rows.map((row) => ({ day: row.day, status: row.status })),
      key: keys.sort().join(' '),
      ...(posted[0] === undefined ? {} : { until: mapped ?? posted[0].day }),
    };
  } catch {
    // A zone or a value the formatters refuse: no status rather than a wrong one.
    return null;
  }
}

/** The calendar day after `day`, or `days` after it. */
export function nextDay(day: LocalDate, days = 1): LocalDate {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * The chance block: "Chance of no school on Tue, Dec 1: 4% · Delayed start: 2%", for the day the
 * panel would head at the predictions file's time (headlineDay), its decided days told by the
 * closings file. `school` is the school's position, or null for a district's page; `district`
 * its district's, or -1 for a private school; `unit`, who its chance section names, for a
 * school's reason, and `explain`, what finds it (reasonOf): the build gives it, the page's live
 * refresh (live.ts) does not, so its script carries none of the panel's why. `posts` is what a
 * district's schools have posted: as in its panel, no chance is given for a day every school of it
 * has a status for.
 *
 * Where no day of the file is a school day ahead yet, the block is when the next chance shows
 * (`waits`), in the panels' words, also where something is posted for the days before it: a school
 * closed in a break still gets its next chance when the others do. Only a status posted for the very
 * day that chance is for leaves none to come; a district's, only where every school of it has one.
 */
export function chanceBlock(
  context: LiveContext,
  school: number | null,
  district: number,
  unit: ChanceUnit | null = null,
  explain: typeof reasonOf | null = null,
  posts: Pick<UnitPosts, 'settled'> | null = null,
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
    const decided = posts?.settled ?? {
      today: status.today !== null && status.today !== 'open',
      tomorrow: status.tomorrow !== null,
    };
    const forecast = headlineDay(outlook, decided, at);
    if (forecast === null) {
      // Something posted for these days leaves the wait as it is; for the very day the next chance
      // is for, there is none to come.
      if (!waitsForNextDay(outlook, NONE_DECIDED, at)) return null;
      const today = format.localDay(at, outlook.timeZone);
      const { day: next, shows } = nextChance(today);
      const taken =
        posts === null
          ? postedRows(status, today).some(({ day }) => day === next)
          : posts.settled.days.includes(next);
      if (taken) return null;
      return {
        lines: [waitLine(outlook, at, true)],
        at,
        generatedAt: predictions.generated_at,
        timeZone: outlook.timeZone,
        key: '',
        // On the day it shows, a copy without it is old; that day itself is the last one left then.
        until: shows > today ? nextDay(shows, -1) : today,
        waits: true,
      };
    }
    const why = forecast.detail?.why ?? null;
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
            base: why?.base,
          });
    return {
      lines: [pagesFormat.chanceLine(forecast.day, forecast.noSchool, forecast.delay)],
      at,
      generatedAt: predictions.generated_at,
      timeZone: outlook.timeZone,
      key: forecast.day,
      until: forecast.day,
      chance: forecast.noSchool,
      reason,
      why,
    };
  } catch {
    return null;
  }
}

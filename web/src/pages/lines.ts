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
 * also where the panel would show none (no entry, a day with no forecast, a day under way).
 */

import { headlineDay } from '../app/chance.ts';
import { REASON_KEYS, STATUS_KEYS, copy } from '../copy.ts';
import { format } from '../copy-format.ts';
import { pagesFormat } from '../copy-pages.ts';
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
} from '../types/generated/index.ts';

const DOT = ' · ';

/** The live files a build read, checked, and when it was built. */
export interface LiveInputs {
  readonly closings: ClosingsFile | null;
  readonly predictions: PredictionsFile | null;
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
}

/** The context for a directory: the zones of a predictions file written for it. */
export function liveContext(live: LiveInputs, stamp: DirectoryStamp): LiveContext {
  const { predictions, closings } = live;
  const zones =
    predictions !== null && sameStamp(predictions.directory, stamp) ? zonesOf(predictions) : null;
  const listed = new Set<number>();
  if (closings !== null && sameStamp(closings.directory, stamp)) {
    for (const group of closings.days)
      for (const school of decodeDay(group).schools) listed.add(school);
  }
  return { live, stamp, zones, listed, outlooks: new Map() };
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

/** One row's line: "Delayed start Mon, Nov 30 · 2-hour delay · Ice · Posted Mon, Nov 30, 5:12 AM CST". */
function rowLine(row: StatusRow, day: LocalDate, timeZone: string): string {
  const parts = [pagesFormat.statusOn(statusKey(row.status), day)];
  const detail =
    row.status === Status.delayed
      ? format.delay(row.shiftMinutes, row.clockMinute)
      : row.status === Status.early_dismissal
        ? format.dismissal(row.shiftMinutes, row.clockMinute)
        : null;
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
    const rows: { day: LocalDate; line: string }[] = [];
    const today = format.localDay(at, timeZone);
    const tomorrow = nextDay(today);
    if (status.today !== null && status.today !== 'open') {
      rows.push({ day: today, line: rowLine(status.today, today, timeZone) });
    }
    if (status.tomorrow !== null) {
      rows.push({ day: tomorrow, line: rowLine(status.tomorrow, tomorrow, timeZone) });
    }
    for (const { day, row } of status.later ?? [])
      rows.push({ day, line: rowLine(row, day, timeZone) });
    const shown = mapDay(at, timeZone);
    if (shown !== null && !rows.some((row) => row.day === shown)) {
      rows.push({ day: shown, line: pagesFormat.nothingPosted(shown) });
    }
    if (rows.length === 0) return null;
    rows.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    return {
      lines: rows.map((row) => row.line),
      at,
      generatedAt: closings.generated_at,
      timeZone,
    };
  } catch {
    // A zone or a value the formatters refuse: no status rather than a wrong one.
    return null;
  }
}

/** The calendar day after `day`. */
function nextDay(day: LocalDate): LocalDate {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/**
 * The chance block: "Chance of no school on Tue, Dec 1: 4% · Delayed start: 2%", for the day the
 * panel would head at the predictions file's time (headlineDay), its decided days told by the
 * closings file. `school` is the school's position, or null for a district's page; `district`
 * its district's, or -1 for a private school.
 */
export function chanceBlock(
  context: LiveContext,
  school: number | null,
  district: number,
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
    const decided = {
      today: status.today !== null && status.today !== 'open',
      tomorrow: status.tomorrow !== null,
    };
    const forecast = headlineDay(outlook, decided, at);
    if (forecast === null) return null;
    return {
      lines: [pagesFormat.chanceLine(forecast.day, forecast.noSchool, forecast.delay)],
      at,
      generatedAt: predictions.generated_at,
      timeZone: outlook.timeZone,
    };
  } catch {
    return null;
  }
}

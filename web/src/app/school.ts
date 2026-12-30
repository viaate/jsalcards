/**
 * The school a search pick or a link opens: what its detail panel shows,
 * worked out from the data this build ships and nothing else.
 *
 * `watchSchool` reads the school's record (src/data/details.ts), then the
 * live files (closings, covered, predictions) this build ships, and hands
 * the panel a view each time something new is known: at once from what a
 * search pick already knows (the name and the town), then the record, then
 * the day. The live files are read again every few minutes while the panel
 * is open, and the view is worked out again as the day moves on.
 *
 * `schoolView` turns what is known into the panel's lines, every word from
 * src/copy.ts or the directory itself. A status line shows only where the
 * live files state one (or confirm the school open today), on the school's
 * own today (its district's time zone, or a private school's own, from the
 * predictions file); a chance only where the district (or the private school
 * itself) has a forecast for a day not yet under way. Where the file is fresh but holds no school
 * day ahead yet (from 7:30 AM on a Friday until early on Sunday, through a break: chance.ts
 * waitsForNextDay) and no status is posted, one line in the chance's place says when the next
 * chance shows; nothing where the files cannot say for now. A day's chance never shows
 * beside a status the school decided for that day (closed, delayed, remote,
 * early dismissal): the fact beats the forecast. "Open today" is no decision,
 * only that no closing is posted yet: before today is under way on the school's
 * clock (7:30 AM, or its buses before that: chance.ts underWay, the rule that
 * spends today's chance) most districts have not called it, so the panel says
 * no "Open today" before then, whatever the forecast (a stale or missing file,
 * or no threat, included), and today's chance shows alone where there is one;
 * from then "Open today" shows beside the next day's. Without the file's zone
 * the school's clock is the latest any part of its state keeps (chance.ts
 * latestZone), and "Open today" shows only while today is still its today there.
 * An open panel shows again at the minute its day turns (chance.ts nextTurn).
 */

import { ALIKE_DISTRICTS } from 'virtual:snowlight/district-names';
import { DISTRICT_NAME_FIXES, SCHOOL_NAME_FIXES } from 'virtual:snowlight/school-names';

import { REASON_KEYS, STATUS_KEYS, copy } from '../copy';
import { detailsFormat } from '../copy-details';
import { format } from '../copy-format';
import { seasonFormat } from '../copy-season';
import type { StatusKey } from '../copy';
import type { NearbyReasonKey } from '../copy-format';
import { decodeDay, litStatus } from '../data/closings';
import { createDetailsSource } from '../data/details';
import { sameDirectory } from '../data/directory';
import { DETAILS_INDEX_PATH } from '../data/details-format';
import type { DetailsSource, SchoolRecord } from '../data/details';
import { fetchFile, fetchJson, hearing } from '../data/files';
import type { DataFiles } from '../data/files';
import {
  LIVE_POLL_MS,
  LIVE_READ_TIMEOUT_MS,
  LIVE_SIDE_POLL_MS,
  closingsReader,
  dueEvery,
  newerClosings,
  newerPredictions,
  pollWhileVisible,
  predictionsReader,
  toldZones,
  turnTimer,
} from '../data/live';
import type { ClosingsReader } from '../data/live';
import { mapDay, nextTurnOf, schoolZone, unreadZoneOf, zoneOf } from '../data/map-day';
import type { ToldZones } from '../data/map-day';
import {
  NO_STATUS,
  PREDICTIONS_AHEAD_MS,
  PREDICTIONS_FRESH_MS,
  nextDay,
  parseCovered,
  postedAny,
  quietDay,
  sameStamp,
  schoolOutlook,
  schoolStatus,
  schoolToday,
} from '../data/school-day';
import type { Outlook, SchoolStatus, StatusRow } from '../data/school-day';
import type { Directory } from '../data/directory';
import type { PredictionsPart } from '../data/open';
import type { ReplayOn } from '../data/replay';
import { readSeason, schoolSeason } from '../data/season';
import type * as HabitReader from '../data/habit';
import type { HabitAsk, HabitPlace } from '../data/habit';
import { recordDay } from '../data/past';
import { awaitStanding, heldStanding, readStanding } from '../data/standing';
import { parseInstant } from '../state/instant';
import { casedName, displayName } from '../text/names';
import { stateOfId } from '../text/school-names';
import { schoolPath } from '../pages/slug';
import { PUBLISHED_PATHS, Reason, Status } from '../types/generated';
import type {
  ClosingsFile,
  CoveredFile,
  DirectoryStamp,
  LocalDate,
  PredictionsFile,
  ReasonCode,
  SchoolId,
  SeasonFile,
} from '../types/generated';
import {
  chanceView,
  latestZone,
  nextTurn,
  shortDistrictName,
  todayUnderWay,
  waitLine,
  waitsForNextDay,
} from './chance';
import type { ChanceView, DistrictNaming, Names } from './chance';
import { pastRow } from './steps';
import type { StepsSource } from './steps';
import { readAgain, tries } from './tries';
import type { Tries } from './tries';

/** What a search pick already knows about a school: its shown name and its town. */
export interface SchoolHint {
  readonly id: SchoolId;
  readonly name: string;
  /** "Kansas City, MO", or ''. */
  readonly sub: string;
}

/** One line of the status block. */
export interface StatusLineView {
  /** The status's key, for its glyph and color; "open" for a school confirmed open. */
  readonly tone: StatusKey | 'open';
  /** "Closed today", "Delayed start tomorrow", "Open today". */
  readonly headline: string;
  /** "2-hour delay · Starts at 10:00 AM", or null. */
  readonly detail: string | null;
  /** "Winter storm · Posted 5:12 AM", or null. */
  readonly note: string | null;
  /** "For students and staff. Buses run snow routes.", or null (src/copy-details.ts). */
  readonly said: string | null;
  /**
   * The school's own day the line is for, by the clock its status was read by; null for a
   * line with no day of the school's clock to name (a past day's, which names its own).
   * The share cards (app/share-card.ts) name it.
   */
  readonly day?: LocalDate | null;
  /** The reason in the note ("Winter storm"), or null: the share cards show it alone. */
  readonly reason?: string | null;
  /**
   * Whether the line is for a day after the one the map shows for the school (its later-day
   * ring's day, map/later-rings.ts): its glyph is the ring's, not the light's.
   */
  readonly later?: boolean;
  /** Whether the headline names its own date ("Closed Fri, Nov 13"): the share cards add none. */
  readonly dated?: boolean;
}

/** A school near this one, as the panel lists it. */
export interface NearbyView {
  readonly id: SchoolId;
  /** Its name as the map shows it. */
  readonly name: string;
  /** "0.4 mi". */
  readonly distance: string;
  /** Its status today, where the live file states one; null otherwise. */
  readonly tone: StatusKey | null;
  /** Where it is, for the map to go there. */
  readonly lon: number;
  readonly lat: number;
}

/** One fact about the school, with its label: a value on one or more lines. */
export interface FactView {
  readonly label: string;
  readonly lines: readonly string[];
  /** A link the value opens (a phone number's tel: link), or null. */
  readonly href: string | null;
}

/** Everything the panel shows, as text. */
export interface SchoolView {
  readonly id: SchoolId;
  /** The school's name, as the map and search show it, up to a campus written after it. */
  readonly name: string;
  /** The campus, from after a spaced dash ("Foxmere Campus"), or null. */
  readonly campus: string | null;
  /** "Private school · PK–12", "Public school · K–5", …; null until the record is read. */
  readonly kind: string | null;
  /** "Kansas City, MO · Jackson County", or null. */
  readonly place: string | null;
  /** The status block's lines, today first; empty when the files state nothing. */
  readonly status: readonly StatusLineView[];
  /**
   * The chance section (app/chance.ts): the chance of no school for the first
   * day not decided or under way, with the status lines above it; null when
   * there is no chance to give, and the panel shows the status lines alone.
   */
  readonly chance: ChanceView | null;
  /**
   * In the chance's place where the file is fresh but holds no school day ahead yet and no status
   * is posted for any day (chance.ts waitsForNextDay): when the next chance shows. Null or absent
   * otherwise: a chance given, no file or a stale one, a posted status, a past day on the map.
   */
  readonly waitLine?: string | null;
  readonly facts: readonly FactView[];
  /** The schools nearest it, nearest first; empty until its record is read, or where none is near. */
  readonly nearby: readonly NearbyView[];
  /** True until the school's record is read. */
  readonly loading: boolean;
  /** What says that nothing is posted, where the panel has no status line; absent otherwise. */
  readonly quiet?: Quiet;
  /** The school's own page ("/schools/ks/…/", src/pages/slug.ts); absent until its record is read. */
  readonly page?: string;
  /**
   * The season line: the school's closed, delayed, remote and early-dismissal
   * days this school year (data/season.ts); null or absent when the season
   * file counts none for it, or does not speak for now.
   */
  readonly season?: string | null;
  /**
   * What the share cards (app/share-card.ts) need beyond the panel's words, from the same
   * files at the same moment: absent or null where the panel offers no card (a past day).
   */
  readonly share?: ShareFacts | null;
  /**
   * What the school's habit is asked for with (data/habit.ts): absent on a past day, for a school
   * with no building, while the predictions file names no habit files, and on a day the block has
   * no place on (habitFits).
   */
  readonly habit?: HabitAsk;
}

/** When the panel's day was current, and by which clock, for the share cards. */
export interface ShareFacts {
  /** The school's own clock, the one its status lines and chance are told by; null without one. */
  readonly zone: string | null;
  /** When the live closings file the status lines come from was made; null without one. */
  readonly statusAt: Date | null;
  /** When the predictions file the chance comes from was made; null without a chance. */
  readonly chanceAt: Date | null;
}

/** Where a name's campus starts: after a spaced dash, as the map's labels break it (schools.ts). */
const CAMPUS_MARK = ' - ';
const DOT = ' · ';

/** Whether a reason code is one Reason names (0-7: the weather and a power outage). */
function isReason(code: ReasonCode): code is Reason {
  return Number.isInteger(code) && code >= 0 && code < REASON_KEYS.length;
}

function statusKey(status: Status): StatusKey {
  return STATUS_KEYS[status] ?? 'closed';
}

/** The name of a row's reason; null (no words) for a code this page has no name for. */
function reasonName(reason: ReasonCode): string | null {
  const key = REASON_KEYS[reason];
  return key === undefined ? null : copy.reason[key];
}

/** The shown name and its campus, cut where the map's label breaks it. */
function splitName(shown: string): { name: string; campus: string | null } {
  const cut = shown.indexOf(CAMPUS_MARK);
  if (cut <= 0) return { name: shown, campus: null };
  const campus = shown.slice(cut + CAMPUS_MARK.length).trim();
  return campus === '' ? { name: shown, campus: null } : { name: shown.slice(0, cut), campus };
}

/** What the school is, and its grades: "Private school · PK–12". */
export function kindOf(record: SchoolRecord): string {
  const kind = record.private
    ? copy.detail.privateSchool
    : record.virtual
      ? copy.detail.virtualSchool
      : record.charter
        ? copy.detail.charterSchool
        : copy.detail.publicSchool;
  if (record.grades === null) return kind;
  try {
    return `${kind}${DOT}${format.grades(record.grades.low, record.grades.high)}`;
  } catch {
    // A grade code the page does not know: the kind alone rather than wrong grades.
    return kind;
  }
}

/** "Kansas City, MO", or null where the directory gives no town. */
export function townOf(record: SchoolRecord): string | null {
  return record.city === null ? null : `${casedName(record.city)}, ${record.state}`;
}

/**
 * What districts next door said of a day, for a status line whose own row names no reason:
 * the one reason any row of theirs in `day`'s group of the closings file names, when it is the
 * weather of an area (never a power outage) and at least one of them stands whole with it
 * (every school the directory gives it listed that day, each row naming it). Worded by how
 * many stand so: "A district nearby said flooding", "Districts nearby said flooding". Null
 * otherwise, and wherever the file's directory is not the one `names` comes from. A row whose
 * reason is not a named Reason code (a cause other than the weather) is read as no row at all.
 */
export function nearbyReason(
  closings: ClosingsFile | null,
  day: LocalDate,
  neighbors: readonly number[],
  names: Names | null,
): string | null {
  if (closings === null || names === null || neighbors.length === 0) return null;
  const { stamp } = names;
  const same =
    closings.directory.generated_on === stamp.generated_on &&
    closings.directory.schools === stamp.schools &&
    closings.directory.districts === stamp.districts;
  const group = closings.days.find((item) => item.day === day);
  if (!same || group === undefined) return null;
  const next = new Set(neighbors);
  const rows = decodeDay(group);
  const said = new Set<Reason>();
  const found = new Map<number, { listed: number; reasons: Set<Reason | null> }>();
  rows.schools.forEach((school, i) => {
    const district = names.districtOf(school);
    if (!next.has(district)) return;
    const reason = group.reasons[i] ?? null;
    // A cause other than the weather: read as if the school had no row (never a note).
    if (reason !== null && !isReason(reason)) return;
    if (reason !== null) said.add(reason);
    const seen = found.get(district);
    if (seen === undefined) found.set(district, { listed: 1, reasons: new Set([reason]) });
    else {
      seen.listed++;
      seen.reasons.add(reason);
    }
  });
  const [reason] = said;
  if (said.size !== 1 || reason === undefined || reason === Reason.power_outage) return null;
  const key = REASON_KEYS[reason];
  if (key === undefined || key === 'powerOutage') return null;
  let whole = 0;
  for (const [district, { listed, reasons }] of found) {
    if (listed === names.schools(district) && reasons.size === 1 && reasons.has(reason)) whole++;
  }
  if (whole === 0) return null;
  const area: NearbyReasonKey = key;
  return format.reasonNearby(area, whole);
}

function statusLine(
  row: StatusRow,
  day: 'today' | 'tomorrow',
  now: Date,
  timeZone: string,
  nearby: string | null = null,
  date: LocalDate | null = null,
): StatusLineView {
  const key = statusKey(row.status);
  const detail =
    row.status === Status.delayed
      ? format.delay(row.shiftMinutes, row.clockMinute)
      : row.status === Status.early_dismissal
        ? format.dismissal(row.shiftMinutes, row.clockMinute)
        : null;
  const notes: string[] = [];
  // The school's own reason; with none, what districts nearby said, in its place.
  const reason = row.reason === null ? nearby : reasonName(row.reason);
  if (row.manual) notes.push(copy.detail.confirmed);
  if (reason !== null) notes.push(reason);
  if (row.announcedAt !== null) notes.push(format.posted(row.announcedAt, timeZone, now));
  return {
    tone: key,
    headline: copy.statusLine[key][day],
    detail,
    note: notes.length > 0 ? notes.join(DOT) : null,
    said: detailsFormat.said(row.details),
    day: date,
    reason,
  };
}

/**
 * A school's line on a replay's day: one, dated with its year, for a school
 * the replay lights; none for any other, never "Open".
 */
function replayLines(id: SchoolId, replay: ReplayOn): StatusLineView[] {
  const found = replay.lookup(id);
  if (found === null) return [];
  const key = statusKey(found.status);
  return [
    {
      tone: key,
      headline: format.replayStatus(key, replay.day),
      detail: null,
      note: found.reason === null ? null : reasonName(found.reason),
      said: null,
      day: null,
    },
  ];
}

/** What districts nearby said of the school's today and tomorrow (see nearbyReason). */
interface NearbySaid {
  readonly today: string | null;
  readonly tomorrow: string | null;
}

const NOTHING_SAID: NearbySaid = { today: null, tomorrow: null };

function statusLines(
  status: SchoolStatus,
  now: Date,
  timeZone: string,
  said: NearbySaid = NOTHING_SAID,
  today: LocalDate | null = null,
  shown: LocalDate | null = null,
): StatusLineView[] {
  const lines: StatusLineView[] = [];
  if (status.today === 'open') {
    lines.push({
      tone: 'open',
      headline: copy.open.today,
      detail: null,
      note: null,
      day: today,
      reason: null,
      said: null,
    });
  } else if (status.today !== null) {
    lines.push(statusLine(status.today, 'today', now, timeZone, said.today, today));
  }
  if (status.tomorrow !== null) {
    const next = today === null ? null : nextDay(today);
    const line = statusLine(status.tomorrow, 'tomorrow', now, timeZone, said.tomorrow, next);
    // Before the map turns to tomorrow (3:30 PM), tomorrow is a later day on it: a ring.
    lines.push(next !== null && shown !== null && next > shown ? { ...line, later: true } : line);
  }
  // Each day after tomorrow, dated in the site's words ("Closed Fri, Nov 13"), with its ring.
  for (const { day, row } of status.later ?? []) {
    const line = statusLine(row, 'tomorrow', now, timeZone, null, day);
    lines.push({
      ...line,
      headline: format.statusDated(statusKey(row.status), day),
      later: true,
      dated: true,
    });
  }
  return lines;
}

/** Whether a day's row is a status that names no reason of its own. */
function unnamed(row: StatusRow | 'open' | null): boolean {
  return row !== null && row !== 'open' && row.reason === null;
}

/**
 * What districts next door said of each day a status line shows without a reason of its own:
 * the school's today (the same day schoolStatus reads, by the outlook's zone) from today's
 * group, its tomorrow from tomorrow's; the school's own district never counts.
 */
function nearbySaid(input: LinesInput, own: number | null): NearbySaid {
  const neighbors = (input.outlook?.neighbors ?? []).filter((district) => district !== own);
  const closings = input.closings ?? null;
  const names = input.names ?? null;
  if (neighbors.length === 0 || closings === null || names === null) return NOTHING_SAID;
  const today = schoolToday(input.now, viewZone(input));
  if (today === null) return NOTHING_SAID;
  return {
    today: unnamed(input.status.today) ? nearbyReason(closings, today, neighbors, names) : null,
    tomorrow: unnamed(input.status.tomorrow)
      ? nearbyReason(closings, nextDay(today), neighbors, names)
      : null,
  };
}

/** A district's name as the panel shows it whole: "Shawnee Mission Public Schools". */
export function districtShown(id: string, name: string): string {
  return displayName(name, { state: stateOfId(id), district: true }, DISTRICT_NAME_FIXES[id] ?? {});
}

function factsOf(record: SchoolRecord): FactView[] {
  const facts: FactView[] = [];
  if (record.district !== null) {
    const { id, name } = record.district;
    facts.push({ label: copy.detail.district, lines: [districtShown(id, name)], href: null });
  }
  if (record.enrollment !== null && record.enrollment > 0) {
    facts.push({
      label: copy.detail.students,
      lines: [format.number(record.enrollment)],
      href: null,
    });
  }
  const town = townOf(record);
  const address = [
    ...(record.street === null ? [] : [casedName(record.street)]),
    ...(town === null ? [] : [record.zip === null ? town : `${town} ${record.zip}`]),
  ];
  if (address.length > 0) facts.push({ label: copy.detail.address, lines: address, href: null });
  if (record.phone !== null) {
    facts.push({
      label: copy.detail.phone,
      lines: [format.phone(record.phone)],
      href: `tel:+1${record.phone}`,
    });
  }
  return facts;
}

let alike: ReadonlySet<string> | null = null;

/** How the panel names a district: whole as it shows it, its state, and whether another reads the same. */
function districtNaming(id: string, name: string): DistrictNaming {
  alike ??= new Set(ALIKE_DISTRICTS);
  const state = stateOfId(id);
  return {
    shown: displayName(name, { state, district: true }, DISTRICT_NAME_FIXES[id] ?? {}),
    state,
    alike: alike.has(id),
  };
}

/** The school's own district for the chance section: its short name, as a family says it, and its state. */
export function ownDistrict(id: string, name: string): { district: string; state: string | null } {
  const { shown, state, alike: same } = districtNaming(id, name);
  return { district: shortDistrictName(shown, same, state), state };
}

/**
 * A private school's own name for the chance section, where a district's short name would
 * stand: its shown name without a leading "The", so it reads within a sentence ("Private
 * schools near Wrenwood Hill School closed ...").
 */
export function ownSchool(name: string): string {
  return name.replace(/^The\s+/u, '');
}

/** The directory's district names and each school's district, for the chance section. */
export function namesOf(directory: Directory): Names {
  const { ids, names } = directory.meta.districts;
  const stamp: DirectoryStamp = {
    generated_on: directory.meta.generated_on,
    schools: directory.count,
    districts: ids.length,
  };
  const named = new Map<number, DistrictNaming | null>();
  let sizes: Uint32Array | null = null;
  return {
    stamp,
    districtOf: (school) => directory.district[school] ?? -1,
    schools: (district) => {
      if (sizes === null) {
        sizes = new Uint32Array(ids.length);
        for (const d of directory.district) {
          if (d >= 0 && d < ids.length) sizes[d] = (sizes[d] ?? 0) + 1;
        }
      }
      return sizes[district] ?? 0;
    },
    naming: (district) => {
      if (!named.has(district)) {
        const id = ids[district];
        const name = names[district];
        named.set(
          district,
          id === undefined || name === undefined ? null : districtNaming(id, name),
        );
      }
      return named.get(district) ?? null;
    },
  };
}

/** A school's name as the map and search show it. */
export function shownName(id: string, name: string): string {
  return displayName(name, { state: stateOfId(id) }, SCHOOL_NAME_FIXES[id] ?? {});
}

/**
 * The zones the nearby schools' lights are told by (live.ts toldZones), and
 * each school's district, by its position, where the directory is read (a
 * district's zone is its schools'); null before it is, when the schools of
 * the record's own district are told by its zone, and any other as where no
 * zones can be had: by the day every clock agrees on (map-day.ts UNREAD_ZONE).
 */
export interface NearbyZones {
  readonly told: ToldZones;
  readonly districtOf: ((school: number) => number) | null;
}

/** With no zones given: every nearby school by the day that is today everywhere. */
const NO_ZONES: NearbyZones = { told: null, districtOf: null };

/**
 * The status a nearby school's light shows (closings.ts litStatus), so its glyph is always its
 * light: its row on its own map day, by the clock the map tells it by.
 */
function nearbyStatus(
  near: SchoolRecord['nearby'][number],
  record: SchoolRecord,
  closings: ClosingsFile | null,
  zones: NearbyZones,
  now: Date,
): Status | null {
  return litStatus(closings, record.directory, near.index, nearbyZone(near, record, zones), now);
}

/** The clock a nearby school's light is told by (map-day.ts schoolZone). */
function nearbyZone(
  near: SchoolRecord['nearby'][number],
  record: SchoolRecord,
  { told, districtOf }: NearbyZones,
): string | null {
  const tell = (zones: ToldZones, district: number): string | null =>
    schoolZone(zones, near.index, district, near.lon, near.lat);
  if (told === null || told === undefined) return tell(told, -1);
  if (districtOf !== null) return tell(told, districtOf(near.index));
  // A public school's id begins with its district's.
  const own = record.district;
  return own !== null && near.id.startsWith(own.id) ? tell(told, own.index) : tell(undefined, -1);
}

/**
 * The next instant a light the panel shows can change by the clock alone: the next turn
 * (map-day.ts nextMapTurn: 3:30 PM, midnight) of the school's own clock and of each nearby
 * school's, so its glyphs turn with the map's lights at that minute, not at the next read.
 */
export function nearbyTurn(
  record: SchoolRecord,
  zone: string | null,
  zones: NearbyZones,
  now: Date,
): Date | null {
  const clocks = new Set<string | null>([zone]);
  for (const near of record.nearby) clocks.add(nearbyZone(near, record, zones));
  return nextTurnOf(now, [...clocks]);
}

/** The earlier of two instants, either of which may be none. */
export function earlier(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}

function nearbyOf(
  record: SchoolRecord,
  closings: ClosingsFile | null,
  now: Date,
  replay: ReplayOn | null,
  zones: NearbyZones,
): NearbyView[] {
  return record.nearby.map((near) => {
    if (replay !== null) {
      const found = replay.lookup(near.id);
      return {
        id: near.id,
        name: shownName(near.id, near.name),
        distance: format.apart(near.metres),
        tone: found === null ? null : statusKey(found.status),
        lon: near.lon,
        lat: near.lat,
      };
    }
    const status = nearbyStatus(near, record, closings, zones, now);
    return {
      id: near.id,
      name: shownName(near.id, near.name),
      distance: format.apart(near.metres),
      tone: status === null ? null : statusKey(status),
      lon: near.lon,
      lat: near.lat,
    };
  });
}

export interface ViewInput {
  readonly id: SchoolId;
  readonly hint: SchoolHint | null;
  /** The school's record; null when it is not read yet or there is none. */
  readonly record: SchoolRecord | null;
  /** Whether reading the record is done. */
  readonly settled: boolean;
  readonly status: SchoolStatus;
  readonly outlook: Outlook;
  /**
   * The school's own clock, the one its status was read by: its zone from the
   * predictions file for its directory, however old (data/map-day.ts, as the
   * map tells its day by). Absent: the outlook's.
   */
  readonly zone?: string | null;
  /** The live closings file, for the nearby schools' statuses; null when there is none. */
  readonly closings?: ClosingsFile | null;
  /**
   * The zones the nearby schools' lights are told by, so each glyph is its
   * light. Absent: each by the day that is today everywhere.
   */
  readonly nearbyZones?: NearbyZones;
  /** The directory's district names, for the districts next door; null until read. */
  readonly names?: Names | null;
  readonly now: Date;
  /** The viewer's time zone, for posted times. */
  readonly timeZone: string;
  /** A past day on the map: the status is that day's, and no chance is given. */
  readonly replay?: ReplayOn | null;
  /** The season file (data/season.ts), checked; null or absent when there is none. */
  readonly season?: SeasonFile | null;
  /**
   * The standing file the predictions file names, once read, and whose steps
   * (WHY-TRANSPARENT): a storm-class day shows its steps. Null or absent: today's why.
   */
  readonly steps?: StepsSource | null;
  /** The folder of the habit files, where the predictions file names them (habitsRoot). */
  readonly habits?: string | null;
}

/** The season line for a school, or null where the file says nothing that holds now. */
function seasonLine(file: SeasonFile | null, record: SchoolRecord, now: Date): string | null {
  if (file === null) return null;
  const found = schoolSeason(file, record.index, record.directory, now);
  if (found === null) return null;
  try {
    return seasonFormat.line(found.days, found.since);
  } catch {
    // A count the formatter refuses: no line rather than a wrong one.
    return null;
  }
}

/** The day the map shows for a school by its clock (map-day.ts mapDay), or null for none. */
function shownDay(now: Date, zone: string | null): LocalDate | null {
  try {
    return mapDay(now, zone);
  } catch {
    return null;
  }
}

/** The clock a view reads the school's today by: the one its status was read by. */
function viewZone(input: Pick<ViewInput, 'zone' | 'outlook'>): string | null {
  return input.zone === undefined ? (input.outlook?.timeZone ?? null) : input.zone;
}

/**
 * What a school's status lines are worked out from: its panel's own input, and each school of a
 * district for the district's panel (app/district.ts), so both word a status the same way.
 */
export interface LinesInput extends Pick<
  ViewInput,
  'id' | 'status' | 'outlook' | 'zone' | 'closings' | 'names' | 'now' | 'timeZone' | 'replay'
> {
  /** The school's district position, or null for none: its own district never counts as next door. */
  readonly district: number | null;
  /** The school's state (USPS): the latest clock any part of it keeps, for "Open today". */
  readonly state: string;
}

/** A school's status lines, as its panel shows them, and which of its days they decide. */
export interface SchoolLines {
  readonly status: readonly StatusLineView[];
  /** Each day's decided status, where its line shows: no chance for that day. */
  readonly decided: { readonly today: boolean; readonly tomorrow: boolean };
}

/**
 * A school's status lines (today, tomorrow, later days), or a past day's one line: no "Open
 * today" before today is under way on the school's clock, and none the formatters refuse.
 */
export function schoolLines(input: LinesInput): SchoolLines {
  const { id, now, timeZone } = input;
  const replay = input.replay ?? null;
  // The school's today by the clock its status was read by, which each line names.
  const zone = viewZone(input);
  const today = schoolToday(now, zone);
  let status: StatusLineView[] = [];
  try {
    status =
      replay === null
        ? statusLines(
            input.status,
            now,
            timeZone,
            nearbySaid(input, input.district),
            today,
            shownDay(now, zone),
          )
        : replayLines(id, replay);
  } catch {
    // A time zone or a value the formatters refuse: no status rather than a wrong one.
  }
  // Each day's decided status, where its line shows (none does where the formatters refuse
  // them); "open" says only that no closing is posted, and decides nothing.
  const decided = {
    today: input.status.today !== null && input.status.today !== 'open' && status.length > 0,
    tomorrow: input.status.tomorrow !== null && status.length > 0,
  };
  // Before today is under way on the school's clock it is not called yet: no "Open today".
  if (replay === null && input.status.today === 'open') {
    if (today === null || !todayUnderWay(today, input.outlook, latestZone(input.state), now)) {
      status = status.filter((line) => line.tone !== 'open');
    }
  }
  return { status, decided };
}

/** The panel's view, or null when there is nothing to show for this id (no such school). */
export function schoolView(input: ViewInput): SchoolView | null {
  const { id, record, settled, now, timeZone } = input;
  const hint = input.hint?.id === id ? input.hint : null;
  if (record === null) {
    if (hint === null) return settled ? null : loadingView(id);
    // What the pick knew: the name and the town, until the record is read (or for good, without one).
    const { name, campus } = splitName(hint.name);
    return {
      id,
      name,
      campus,
      kind: null,
      place: hint.sub === '' ? null : hint.sub,
      status: [],
      chance: null,
      facts: [],
      nearby: [],
      loading: !settled,
    };
  }
  const shown = shownName(id, record.name);
  const { name, campus } = splitName(shown);
  const town = townOf(record) ?? (hint === null || hint.sub === '' ? null : hint.sub);
  const place = [town, record.county].filter((part): part is string => part !== null);
  const replay = input.replay ?? null;
  const zone = viewZone(input);
  const lines = schoolLines({
    ...input,
    district: record.district?.index ?? null,
    state: record.state,
  });
  const { decided } = lines;
  const status = [...lines.status];
  // A past day on the map says nothing of the school's habit.
  const whose = replay !== null ? null : habitPlace(input.habits ?? null, record);
  const fits =
    whose === null
      ? false
      : habitFits({
          statuses: [input.status],
          outlook: input.outlook,
          closings: input.closings ?? null,
          names: input.names ?? null,
          own: record.district?.index ?? null,
          zone,
          now,
        });
  // A private school has no district: its own chance, its own short name where the
  // district's would stand (contract C3). A past day gives no chance.
  const chance =
    replay !== null
      ? null
      : chanceView({
          outlook: input.outlook,
          decided,
          status,
          ...(record.district === null
            ? { district: ownSchool(name), state: record.state }
            : ownDistrict(record.district.id, record.district.name)),
          closings: input.closings ?? null,
          names: input.names ?? null,
          now,
          timeZone,
          steps: pastSteps(input.steps ?? null, whose, fits),
        });
  // No chance for now only because the file holds no school day ahead yet, nothing posted: the
  // panel says when the next one shows, never a blank where it goes.
  const waits =
    replay === null &&
    chance === null &&
    !postedAny(input.status) &&
    waitsForNextDay(input.outlook, decided, now);
  const habit =
    whose !== null && fits === true ? { ...whose, closedToday: closedNow([input.status]) } : null;
  const quiet =
    replay === null && status.length === 0
      ? quietOf(input.closings ?? null, record.directory, now, zone, input.timeZone)
      : null;
  return {
    id,
    name,
    campus,
    kind: kindOf(record),
    place: place.length > 0 ? place.join(DOT) : null,
    status,
    chance,
    waitLine: waits ? waitLine(input.outlook, now) : null,
    facts: factsOf(record),
    nearby: nearbyOf(record, input.closings ?? null, now, replay, input.nearbyZones ?? NO_ZONES),
    loading: false,
    page: schoolPath(record.state, shown, id),
    // A past day on the map is that day's: the season so far is not.
    season: replay === null ? seasonLine(input.season ?? null, record, now) : null,
    // A past day's card is not offered: the cards say what is current, as of when.
    share:
      replay === null
        ? {
            zone,
            statusAt: status.length > 0 ? closingsAt(input.closings ?? null) : null,
            chanceAt: chance === null ? null : (input.outlook?.generatedAt ?? null),
          }
        : null,
    ...(habit === null ? {} : { habit }),
    ...(quiet === null ? {} : { quiet }),
  };
}

/**
 * Whether one of its days is a storm's (its why starts from the warning's class, or from its
 * state's own record of such days): the standing file gives that why its full rows, so only then is
 * it read. A day with no storm needs nothing of it.
 */
export function stormDay(outlook: Outlook): boolean {
  if (outlook === null) return false;
  return [outlook.today, outlook.tomorrow].some((day) => {
    const base = day?.state === 'forecast' ? day.detail?.why?.base : undefined;
    return (
      base !== undefined && (base.kind === 'class' || base.kind === 'cold_start' || recordDay(base))
    );
  });
}

/** The habit files' reader, once a chance has asked for it: a page that says nothing of them never
 * loads it. */
let reader: typeof HabitReader | null = null;

/**
 * The steps with what the habit files say of the district (`place`), where its own past moves its
 * chances (the standing file's `history`): its row can show the counts that bear that out. `fits`:
 * habitFits, whether the block that says the same counts stands on the panel (null: it waits to).
 */
export function pastSteps(
  steps: StepsSource | null,
  place: HabitPlace | null,
  fits: boolean | null,
): StepsSource | null {
  if (steps === null || place === null || pastRow(steps) === null) return steps;
  return { ...steps, habit: reader?.heldHabit(place) ?? null, told: fits !== false };
}

/** Reads the counts that pastSteps shows, where they are not in yet, then says so (`then`). */
export function readPast(
  steps: StepsSource | null,
  place: HabitPlace | null,
  then: () => void,
): void {
  if (place === null || pastRow(steps) === null || reader?.heldHabit(place) !== undefined) return;
  void import('../data/habit')
    .then((found) => {
      reader = found;
      return found.readHabit(place);
    })
    // Its code did not come: the row keeps its short sentence, and the next look asks again.
    .then(then, () => undefined);
}

/** The day nothing is posted for (quietDay), and when the file that says so was made: "Updated 6:42 AM". */
export interface Quiet {
  readonly day: LocalDate;
  readonly updated: string;
}

/**
 * What a school's or a district's panel over its own page says where nothing is posted, or null
 * where the page would not say it either (pages/lines.ts): from a file for another directory, whose
 * rows are other schools', or one so old that much may have been posted since.
 */
export function quietOf(
  closings: ClosingsFile | null,
  directory: DirectoryStamp,
  now: Date,
  zone: string | null,
  timeZone: string,
): Quiet | null {
  const day = quietDay(closings, now, zone);
  const made = closingsAt(closings);
  if (closings === null || day === null || made === null) return null;
  if (!sameStamp(closings.directory, directory)) return null;
  if (now.getTime() - made.getTime() > PREDICTIONS_FRESH_MS) return null;
  return { day, updated: format.updatedAt(made, timeZone, now) };
}

/** When a live closings file was made, or null without one or a time it can be read by. */
function closingsAt(closings: ClosingsFile | null): Date | null {
  return closings === null ? null : parseInstant(closings.generated_at);
}

/** The folder of the habit files the predictions file names, or null where it names none. */
export function habitsRoot(files: DataFiles, predictions: PredictionsFile | null): string | null {
  const named = predictions?.habits;
  const latest = files.url(PUBLISHED_PATHS.predictions);
  return typeof named !== 'string' || named === '' || latest === null
    ? null
    : new URL('habits/', latest).href;
}

/** The weather the habit block may stand beside: snow, ice and cold. */
const WINTER_REASONS: ReadonlySet<number> = new Set<number>([
  Reason.winter_storm,
  Reason.ice,
  Reason.extreme_cold,
]);
/** The weather of an area it has no place beside, whichever district next door names it. */
const AREA_REASONS: readonly number[] = [Reason.flooding, Reason.hurricane, Reason.severe_storms];
/** The outlook line's heads-ups that are a hurricane or tropical storm watch. */
const TROPICAL_WATCHES: ReadonlySet<number> = new Set([4, 5]);

/** Whether the place's outlook holds a day under an alert the block has no place beside. */
function underOtherAlert(outlook: Outlook): boolean {
  return [outlook?.today, outlook?.tomorrow].some(
    (day) =>
      day?.state === 'forecast' &&
      (day.reasons.some((reason) => !WINTER_REASONS.has(reason)) ||
        (day.detail?.why?.reasons ?? []).some(
          (line) => line.kind === 'outlook' && TROPICAL_WATCHES.has(line.heads),
        )),
  );
}

/** The schools listed today or tomorrow, by the place's clock, for an area's other weather. */
function areaListed(closings: ClosingsFile | null, zone: string | null, now: Date): number[] {
  const today = schoolToday(now, zone);
  if (closings === null || today === null) return [];
  const days = [today, nextDay(today)];
  const named = (reason: number | null | undefined): boolean =>
    reason !== null && reason !== undefined && AREA_REASONS.includes(reason);
  return closings.days
    .filter((group) => days.includes(group.day) && group.reasons.some(named))
    .flatMap((group) => [...decodeDay(group).schools].filter((_, i) => named(group.reasons[i])));
}

export interface HabitDay {
  /** The day of the school, or of each school of the district. */
  readonly statuses: readonly SchoolStatus[];
  readonly outlook: Outlook;
  readonly closings: ClosingsFile | null;
  readonly names: Names | null;
  /** The place's own district position, or null for none. */
  readonly own: number | null;
  readonly zone: string | null;
  readonly now: Date;
}

/**
 * Whether the habit block, which jokes about snow days, may stand on the panel now: not beside a
 * day off for a flood, a hurricane, severe storms, heat, a power outage or a cause this page has
 * no words for; not where the forecast file has the place under a hurricane or tropical storm
 * warning or watch; and not where a school of its own district or of one next door is listed for
 * a flood, a hurricane or severe storms today or tomorrow. That last one stands in for a flood
 * alert, which no file the page reads says. Null while the directory, which says whose those rows
 * are, is not read: the block waits.
 */
export function habitFits(day: HabitDay): boolean | null {
  const { statuses, outlook, closings, names, own, zone, now } = day;
  if (underOtherAlert(outlook)) return false;
  const rows = statuses.flatMap((status) => [
    ...(status.today === null || status.today === 'open' ? [] : [status.today]),
    ...(status.tomorrow === null ? [] : [status.tomorrow]),
    ...(status.later ?? []).map((later) => later.row),
  ]);
  if (rows.some((row) => row.reason !== null && !WINTER_REASONS.has(row.reason))) return false;
  const area = new Set([...(outlook?.neighbors ?? []), ...(own === null ? [] : [own])]);
  const listed = area.size === 0 ? [] : areaListed(closings, zone, now);
  if (listed.length === 0) return true;
  if (names === null) return null;
  // A file for another directory points at other schools: it says nothing of this place.
  if (closings !== null && !sameStamp(closings.directory, names.stamp)) return true;
  return !listed.some((school) => area.has(names.districtOf(school)));
}

/** Whose row a school's habit is, or null where the page says nothing of it (data/habit.ts). */
function habitPlace(root: string | null, record: SchoolRecord): HabitPlace | null {
  if (root === null || record.virtual) return null;
  const id = record.private ? record.id : record.district?.id;
  return id === undefined
    ? null
    : { root, id, whose: record.private ? 'private' : 'public', charter: record.charter };
}

/** Whether every one of these schools is closed today. */
export function closedNow(statuses: readonly SchoolStatus[]): boolean {
  return (
    statuses.length > 0 &&
    statuses.every(
      ({ today }) => today !== null && today !== 'open' && today.status === Status.closed,
    )
  );
}

function loadingView(id: SchoolId): SchoolView {
  return {
    id,
    name: '',
    campus: null,
    kind: null,
    place: null,
    status: [],
    chance: null,
    facts: [],
    nearby: [],
    loading: true,
  };
}

/** The live files a school's day is read from, as last read. */
export interface LiveFiles {
  closings: ClosingsFile | null;
  covered: CoveredFile | null;
  predictions: PredictionsFile | null;
}

/** Which live files a read asks for: 'fresh' reads one at once, whenever the page last read it. */
export interface LiveSides {
  /** True by default. */
  readonly closings?: boolean | 'fresh';
  readonly covered: boolean;
  readonly predictions: boolean | 'fresh';
}

/** The live files a read brought, and which of those it asked for got no answer. */
export interface LiveRead extends LiveFiles {
  /**
   * Each true where the file's last read got no answer: its request failed, the server answered
   * with an error or asked to be asked later, its body stopped coming, or it brought nothing
   * within its time (data/live.ts ClosingsReader.unanswered). Any other answer, come whole, is
   * one, the file or not.
   */
  readonly unanswered: {
    readonly closings: boolean;
    readonly covered: boolean;
    readonly predictions: boolean;
  };
}

/**
 * The live files this build ships, read now; each null where it ships none,
 * cannot be read, or is not asked for (`sides`: all three by default). The
 * closings file comes from the page's one reader (data/live.ts
 * closingsReader): the newest the page has taken, the map's reads or a
 * panel's, read again only when the last read began most of a poll (`pollMs`,
 * default LIVE_POLL_MS) ago or more, or at once for 'fresh'. The predictions
 * file comes from the page's one reader of it too (predictionsReader), which
 * the map reads each school's zone from: read again when its last read began
 * most of LIVE_SIDE_POLL_MS ago, or at once for 'fresh' (a panel opening).
 * The covered file is read here, and given up, as the closings file is, after
 * LIVE_READ_TIMEOUT_MS without an answer. `onClosings` hears the closings file as soon as it is
 * in, without waiting for the others: the predictions file is large, and slow on a weak line.
 */
export async function readLiveFiles(
  files: DataFiles,
  pollMs?: number,
  sides: LiveSides = { covered: true, predictions: true },
  onClosings?: (file: ClosingsFile) => void,
): Promise<LiveRead> {
  let coveredAnswered = false;
  const read = async <T>(path: string, parse: (value: unknown) => T | null): Promise<T | null> => {
    if (!files.has(path)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, LIVE_READ_TIMEOUT_MS);
    try {
      // no-cache: past the HTTP cache to the server (or the worker's revalidation), as live.ts reads.
      return parse(
        await fetchJson(
          files,
          path,
          { cache: 'no-cache', signal: controller.signal },
          hearing(fetchFile, () => {
            coveredAnswered = true;
          }),
        ),
      );
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const closingsRead = sides.closings === false ? null : closingsReader(files);
  // The page's one reader of the predictions file: the map reads it too, for each school's zone.
  const predictionsRead = sides.predictions === false ? null : predictionsReader(files);
  const readClosings = async (): Promise<ClosingsFile | null> => {
    const file = (await closingsRead?.read({ pollMs, force: sides.closings === 'fresh' })) ?? null;
    if (file !== null) onClosings?.(file);
    return file;
  };
  const [closings, covered, predictions] = await Promise.all([
    readClosings(),
    sides.covered ? read(PUBLISHED_PATHS.covered, parseCovered) : null,
    predictionsRead?.read({ force: sides.predictions === 'fresh' }) ?? null,
  ]);
  return {
    closings,
    covered,
    predictions,
    unanswered: {
      closings: closingsRead?.unanswered ?? false,
      covered: sides.covered && files.has(PUBLISHED_PATHS.covered) && !coveredAnswered,
      predictions: predictionsRead?.unanswered ?? false,
    },
  };
}

/**
 * The live files a panel holds none of because their last read got no answer (`read`), each to
 * be read again at once ('fresh'), or null when there is none: a file that answered, the file or
 * not (one not published yet, a 404), is left to the panel's next poll.
 */
export function missingLive(live: LiveFiles, read: LiveRead): LiveSides | null {
  const closings = live.closings === null && read.unanswered.closings;
  const covered = live.covered === null && read.unanswered.covered;
  const predictions = live.predictions === null && read.unanswered.predictions;
  if (!closings && !covered && !predictions) return null;
  return { closings: closings && 'fresh', covered, predictions: predictions && 'fresh' };
}

/**
 * Whether the closings are not known only because their file got no answer: the day may well be
 * called off, so a panel gives no chance until they are read. A server that answers it has no
 * such file is an answer, and none is waited for then.
 */
export function unheard(live: LiveFiles, reader: ClosingsReader | null): boolean {
  return live.closings === null && reader?.unanswered === true;
}

/** A linked school's own small files, on their way (data/open.ts). */
export interface EarlySchool {
  readonly record: Promise<SchoolRecord | null>;
  readonly part: Promise<PredictionsPart | null>;
}

export interface WatchOptions {
  readonly files: DataFiles;
  readonly details: DetailsSource;
  readonly id: SchoolId;
  readonly hint: SchoolHint | null;
  /** Called with each new view; null when there is no such school. */
  readonly onView: (view: SchoolView | null) => void;
  readonly now?: () => Date;
  readonly timeZone?: () => string;
  /** How often to read the live files again. Default LIVE_POLL_MS. */
  readonly pollMs?: number;
  /**
   * The directory a stamp names, or null, for the names of the districts next
   * door; asked only for a district that has neighbors, when a chance is shown
   * or a status line names no reason of its own (what they said may fill it),
   * and for each nearby school's district, for its light. One that fails (a
   * file it needs got no answer) is asked for again a while later
   * (app/tries.ts), while the panel is open; null is the server's answer.
   */
  readonly directory?: (stamp: DirectoryStamp) => Promise<Directory | null>;
  /**
   * A past day on the map: the panel shows that day's status from it, and no
   * live file is read (nothing is polled).
   */
  readonly replay?: ReplayOn | null;
  /**
   * For the school a link opened the page on: what its own small files say of it
   * (data/open.ts), read ahead of the whole ones so its panel answers first
   * (app/opener.ts). A record or a part that did not come (null) is read from
   * the whole files, as for any other school.
   */
  readonly early?: EarlySchool | null;
  /** What the answer does not need waits for this (app/opening.ts near). By default nothing does. */
  readonly later?: Promise<void>;
  /** Hears, once, that the view given last says all the first read of the day brought. */
  readonly onAnswer?: () => void;
  /**
   * Whether the panel reads the season file (data/season.ts readSeason) for
   * its season line, as it opens. The page's panel does; off by default.
   */
  readonly seasons?: boolean;
}

export function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

/**
 * Whether a school's (or a district's) part of the chances may be shown in the whole file's place:
 * made against the record's directory, and no older than a chance may be shown at all
 * (schoolOutlook). Any other is no word on the day: the whole file is read before one is given.
 */
export function partStands(
  part: PredictionsPart,
  { directory, district, id }: Pick<SchoolRecord, 'directory' | 'district' | 'id'>,
  now: Date,
): boolean {
  if (!sameStamp(part.directory, directory)) return false;
  // A public school is found by its district's id, the first digits of its own.
  if (district !== null && !id.startsWith(district.id)) return false;
  const age = now.getTime() - Date.parse(part.generated_at);
  return age <= PREDICTIONS_FRESH_MS && age >= -PREDICTIONS_AHEAD_MS;
}

/**
 * How long a panel waits for a link's own small files before it reads the whole ones, in
 * milliseconds: longer than the second live root takes to answer where the first never does
 * (data/live-roots.ts LIVE_ROOT_WAIT_MS), so a part that comes from there is still in time.
 */
export const EARLY_WAIT_MS = 6000;

/** `file`, or null once it has taken EARLY_WAIT_MS from now: a slow one is not waited for. */
export function soon<T>(file: Promise<T | null>): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(null);
    }, EARLY_WAIT_MS);
    void file.then((found) => {
      clearTimeout(timer);
      resolve(found);
    });
  });
}

/** A linked school's small files, none waited for longer than `soon` does; null for none. */
function ownFiles(early: EarlySchool | null | undefined): EarlySchool | null {
  if (early === null || early === undefined) return null;
  return { record: soon(early.record), part: soon(early.part) };
}

/** What a link's own small file says of its school before its day is read, as a pick knows it. */
function hintOf(id: SchoolId, record: SchoolRecord): SchoolHint {
  return { id, name: shownName(id, record.name), sub: townOf(record) ?? '' };
}

/**
 * A private school's place in the whole chances file's own list, which the standing file goes by,
 * or null where the file or part has none: a part says where each of its few schools is there.
 */
export function privateRow(file: PredictionsFile | PredictionsPart, school: number): number | null {
  const n = (file.schools ?? []).findIndex((item) => item.school === school);
  return n < 0 ? null : ((file as Partial<PredictionsPart>).school_rows?.[n] ?? n);
}

/** Whether a part still says more than the whole file read: it is newer, or none is read yet. */
export function partInUse(part: PredictionsPart, whole: PredictionsFile | null): boolean {
  return whole === null || Date.parse(part.generated_at) > Date.parse(whole.generated_at);
}

/** Reads a school and its day, and keeps its view current. Returns the function that stops it. */
export function watchSchool(options: WatchOptions): () => void {
  const { files, details, id, hint, onView } = options;
  const now = options.now ?? (() => new Date());
  const timeZone = options.timeZone ?? viewerTimeZone;
  const replay = options.replay ?? null;
  let stopped = false;
  let record: SchoolRecord | null = null;
  let settled = false;
  /** The season file, once read (a past day reads none). */
  let season: SeasonFile | null = null;
  // The page's one reader of the closings file: the panel's first read gets at least the file
  // the map holds, and never one older than it. A past day takes none.
  const reader = replay === null ? closingsReader(files) : null;
  const live: LiveFiles = { closings: null, covered: null, predictions: null };
  const later = options.later ?? Promise.resolve();
  /** The school's part of the chances, until the whole file is read (partInUse). */
  let part: PredictionsPart | null = null;
  /** The directory, once asked for and read: the districts' names, and each school's district. */
  let directory: Directory | null = null;
  /** The panel's asks for it, once it has asked: again after one that got no answer. */
  let directoryRead: Tries<Directory | null> | null = null;
  let directoryAsked = false;
  /** The directory's names, once asked for and read. */
  let names: Names | null = null;
  let wantNames = false;
  /** Each school's district, from the directory, for the nearby schools' zones; null till read. */
  let districtOf: ((school: number) => number) | null = null;
  // The minute the school's day turns under way: shown again then, not at the next read.
  const turn = turnTimer(
    () => {
      show();
    },
    () => now().getTime(),
  );

  /**
   * Shows the panel. `first`: before its chance is in, only where the closings post a status for
   * the school; one with none posted keeps its loading look until every file is in.
   */
  const draw = (first: boolean): void => {
    if (stopped) return;
    const at = now();
    if (part !== null && !partInUse(part, live.predictions)) part = null;
    const predictions = part ?? live.predictions;
    const outlook =
      record === null
        ? null
        : schoolOutlook({
            district: record.district?.index ?? null,
            school: record.district === null ? record.index : null,
            directory: record.directory,
            shipped: files.has(PUBLISHED_PATHS.predictions),
            predictions: unheard(live, reader) ? null : predictions,
            now: at,
          });
    // The school's own today: its district's time zone (a private school's own), where the
    // predictions file for its directory gives it, however old the file (a district's clock does
    // not age), as the map tells the school's day by (data/map-day.ts): its words always agree
    // with its light.
    // The zones the map lights the school by (live.ts toldZones): those it holds, or this
    // panel's own read, or the page's newest; while none can be had, the day every contiguous US
    // clock agrees on, as the map's (map-day.ts UNREAD_ZONE), and none outside it.
    const told: ToldZones =
      record === null ? null : toldZones(files, record.directory, predictions);
    let zone: string | null = null;
    if (record !== null) {
      zone =
        told === undefined
          ? unreadZoneOf(record.state)
          : told === null
            ? null
            : zoneOf(told, record.index, record.district?.index ?? -1);
    }
    const status =
      record === null
        ? NO_STATUS
        : schoolStatus({
            school: record.index,
            directory: record.directory,
            closings: live.closings,
            covered: live.covered,
            now: at,
            timeZone: zone,
          });
    if (first) {
      if (!postedAny(status)) return;
      settled = true;
    }
    const steps = record === null ? null : stepsSource(record, predictions);
    // A part gives the zones of its own schools alone: no other district's is looked for in it.
    const whole = record === null || part === null ? told : toldZones(files, record.directory);
    const nearbyZones: NearbyZones =
      whole === undefined && part !== null
        ? { told, districtOf: null }
        : { told: whole, districtOf };
    const habits = habitsRoot(files, predictions);
    const view = schoolView({
      id,
      hint: hint ?? (record === null ? null : hintOf(id, record)),
      // Until its day has been read, its name alone: the rest of the record with no day beside it
      // would read as nothing posted.
      record: settled ? record : null,
      settled,
      status,
      outlook,
      steps,
      zone,
      closings: live.closings,
      nearbyZones,
      names,
      now: at,
      timeZone: timeZone(),
      replay,
      season,
      habits,
    });
    onView(view);
    // A storm day's why: the standing file its predictions file names, read once.
    const named = predictions?.standing ?? null;
    if (
      replay === null &&
      steps === null &&
      named !== null &&
      stormDay(outlook) &&
      awaitStanding(files, named)
    ) {
      void readStanding(files, named).then((found) => {
        if (found !== null && !stopped) show();
      });
    }
    // The counts its district's own row can show, where a day of it has one.
    if (replay === null && record !== null && stormDay(outlook)) {
      readPast(steps, habitPlace(habits, record), () => {
        if (!stopped) show();
      });
    }
    if (replay === null && record !== null) {
      // The chance's turn (7:30 AM, or the buses), and the map's (3:30 PM, midnight) of each
      // light the panel shows: the earlier of the two.
      const lights = nearbyTurn(record, zone, nearbyZones, at);
      turn.set(earlier(nextTurn(outlook, latestZone(record.state), at), lights), at);
    }
    // Nearby schools' glyphs by the zones the map lights them by: a district's zone is its
    // schools', so the directory says each one's district. A chance for a district with
    // neighbors, or a status line with no reason of its own: their names come from it too. It
    // is read once, for both (the glow has most often read it already).
    const listed = live.closings !== null && live.closings.days.length > 0;
    const nearbyNeed =
      replay === null &&
      record !== null &&
      record.nearby.length > 0 &&
      listed &&
      told !== null &&
      told !== undefined;
    const neighbors = outlook?.neighbors ?? [];
    const namesNeed =
      (view !== null &&
        (view.chance !== null || unnamed(status.today) || unnamed(status.tomorrow)) &&
        neighbors.length > 0) ||
      // The habit block waits to hear whose the flood or hurricane rows in the file are.
      (habits !== null &&
        view !== null &&
        replay === null &&
        names === null &&
        (neighbors.length > 0 || (record?.district ?? null) !== null) &&
        areaListed(live.closings, zone, at).length > 0);
    if (namesNeed && !wantNames) {
      wantNames = true;
      if (directory !== null) {
        names = namesOf(directory);
        show();
        return;
      }
    }
    const stamp = live.closings?.directory ?? predictions?.directory ?? null;
    const ask = options.directory;
    if (!directoryAsked && (nearbyNeed || namesNeed) && stamp !== null && ask) {
      directoryAsked = true;
      void later.then(() => {
        if (!stopped) readDirectory(() => ask(stamp));
      });
    }
  };
  const show = (): void => {
    draw(false);
  };

  /**
   * Shows the panel once the record and the closings are in, where they post a status for the
   * school: "Closed today" never waits for the predictions file.
   */
  const showPosted = (): void => {
    if (!settled && record !== null && live.closings !== null) draw(true);
  };

  /** Reads the directory the panel's view needs, through `ask`. */
  const readDirectory = (ask: () => Promise<Directory | null>): void => {
    // Asked again a while later after an ask that got no answer (the glow's read may have
    // been the one to fail), until one answers: a nearby school's light never stays out.
    directoryRead = tries(ask);
    void directoryRead.won.then((found) => {
      if (found === null || stopped) return;
      directory = found;
      if (wantNames) names = namesOf(found);
      // Its districts, only for the directory the record points into.
      if (record !== null && sameDirectory(found, record.directory)) {
        districtOf = (school) => found.district[school] ?? -1;
      }
      show();
    });
  };

  /** Whose steps the standing file gives: the school's district, or the private school. */
  const stepsSource = (
    found: SchoolRecord,
    predictions: LiveFiles['predictions'],
  ): StepsSource | null => {
    const stamp = predictions?.standing ?? null;
    if (predictions === null || stamp === null) return null;
    const file = heldStanding(files, stamp);
    if (file === null) return null;
    const a = file.directory;
    const b = predictions.directory;
    if (
      a.generated_on !== b.generated_on ||
      a.schools !== b.schools ||
      a.districts !== b.districts
    ) {
      return null;
    }
    const forecastCheck = predictions.forecast_check ?? [];
    if (found.district !== null) {
      return { file, unit: { kind: 'district', index: found.district.index }, forecastCheck };
    }
    const index = privateRow(predictions, found.index);
    if (index === null) return null;
    return { file, unit: { kind: 'school', index }, forecastCheck };
  };

  const pollMs = options.pollMs ?? LIVE_POLL_MS;
  // Covered and predictions, which S8 does not publish live, are read as often as before it.
  const sidesDue = dueEvery(LIVE_SIDE_POLL_MS);
  let readOnce = false;
  /** What a read brought: a read that fails keeps what was read before. */
  const take = (read: LiveFiles): void => {
    // What was read before is still true as of its own time. The reader takes only a newer
    // closings file; newerClosings here holds the panel to that too, in depth, so a panel never
    // steps back whatever the reader hands it.
    live.closings = newerClosings(live.closings, read.closings);
    live.covered = read.covered ?? live.covered;
    live.predictions = newerPredictions(live.predictions, read.predictions);
  };
  /** The closings, as soon as a read has them. */
  const heard = (file: ClosingsFile): void => {
    live.closings = newerClosings(live.closings, file);
    showPosted();
  };
  const readLive = async (): Promise<LiveRead> => {
    const due = sidesDue();
    // The first read of a panel just opened reads its chance afresh; later ones share the page's.
    const predictions = due && !readOnce ? 'fresh' : due;
    readOnce = true;
    const read = await readLiveFiles(files, pollMs, { covered: due, predictions }, heard);
    take(read);
    return read;
  };
  const readingAgain: (() => void)[] = [];
  /**
   * The panel's first read of the live files, and, where a file it asked for got no answer, a
   * few more soon after (readAgain), so one failed request does not leave the panel without the
   * school's day until the next poll.
   */
  const readFirst = async (): Promise<void> => {
    const missing = missingLive(live, await readLive());
    if (missing !== null) retry(missing);
  };
  /** Reads what is `missing` a few more times. */
  const retry = (first: LiveSides): void => {
    if (stopped) return;
    let missing: LiveSides | null = first;
    readingAgain.push(
      readAgain(async () => {
        if (missing === null || stopped) return true;
        const read = await readLiveFiles(files, pollMs, missing);
        take(read);
        missing = missingLive(live, read);
        show();
        return missing === null;
      }),
    );
  };

  /** The page's own read of the whole chances file, for a panel its part answered. */
  const readWhole = async (): Promise<void> => {
    if (stopped) return;
    const read = await readLiveFiles(files, pollMs, {
      closings: false,
      covered: false,
      predictions: true,
    });
    live.predictions = newerPredictions(live.predictions, read.predictions);
    show();
    const missing = missingLive(live, read);
    if (missing !== null) retry(missing);
  };
  /**
   * A linked school's first read: the closings and its own part of the chances. The whole file
   * is read where the part did not come, or cannot stand for it (partStands), before anything of
   * the day is shown; else in its turn, after the near map.
   */
  const readEarly = async (early: EarlySchool): Promise<void> => {
    // The panel's polls leave the chances to the reads below until their next turn.
    sidesDue();
    readOnce = true;
    /** The part, where it stands; else the whole file, read beside the closings and not after. */
    const chances = async (): Promise<PredictionsPart | LiveRead> => {
      const [own] = await Promise.all([early.part, loading]);
      if (own !== null && record !== null && partStands(own, record, now())) return own;
      return readLiveFiles(files, pollMs, {
        closings: false,
        covered: false,
        predictions: 'fresh',
      });
    };
    const [read, rest] = await Promise.all([
      readLiveFiles(files, pollMs, { covered: true, predictions: false }, heard),
      chances(),
    ]);
    take(read);
    if (!('unanswered' in rest)) {
      part = rest;
      const missing = missingLive(live, read);
      if (missing !== null) retry(missing);
      void later.then(readWhole);
      return;
    }
    live.predictions = newerPredictions(live.predictions, rest.predictions);
    const missing = missingLive(live, {
      ...rest,
      unanswered: { ...read.unanswered, predictions: rest.unanswered.predictions },
    });
    if (missing !== null) retry(missing);
  };

  // Nothing to read and nothing known: no such school here, and no panel, not even for a moment.
  if (hint === null && !files.has(DETAILS_INDEX_PATH)) {
    onView(null);
    return () => undefined;
  }
  show();
  // The season file, read as the panel opens (at most once a SEASON_READ_MS for every panel); for
  // a link's own school, right after its answer, so its line does not come in late among the rest.
  const early = ownFiles(replay === null ? options.early : null);
  let answered = (): void => undefined;
  const afterAnswer =
    early === null
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          answered = resolve;
        });
  if (replay === null && options.seasons === true) {
    void afterAnswer
      .then(() => (stopped ? null : readSeason(files)))
      .then((file) => {
        season = file;
        if (settled && file !== null) show();
      })
      .catch(() => undefined);
  }
  // The school's record, read again after a read that failed (app/tries.ts), until one brings it
  // or says there is no such school: the panel shows it reading meanwhile, never that there is
  // no such school.
  // Its own small file first; the details are read beside it once it has kept the first try waiting.
  const reading = tries(async (count) => {
    const own = count === 0 ? await early?.record : null;
    return own ?? record ?? details.get(id);
  });
  const loading = reading.won.then((found) => {
    record = found;
    showPosted();
    // A link's own school: its name at once, as a tapped one's, while its day is on the way.
    if (!settled && early !== null && found !== null) show();
  });
  // A past day reads no live file: the replay holds all the panel says of the day.
  const readDay = (): Promise<void> => (early === null ? readFirst() : readEarly(early));
  void Promise.all([loading, replay === null ? readDay() : null]).then(() => {
    settled = true;
    show();
    answered();
    options.onAnswer?.();
    // Its record as any panel reads it, kept by the page's worker: it opens offline from a tap or
    // the search too, not only by its link.
    if (early !== null) {
      void later.then(() => (stopped ? null : details.get(id))).catch(() => undefined);
    }
  });
  // Live, read again while the page is seen, and as soon as it is seen again.
  const stopPolling =
    reader === null
      ? () => undefined
      : pollWhileVisible(
          () => {
            // The view at once by the clock as it reads now (a phone just woken: a chart past its
            // window, a day under way), then again with what the read brings.
            if (settled) show();
            void readLive().then(show);
          },
          pollMs,
          // Paced by the page's one reader: a read the map makes runs the panel's work too, and
          // starts its period again.
          { pace: reader },
        );
  // A newer closings file the map read: shown now, not at the panel's next read.
  const stopHearing =
    reader === null
      ? () => undefined
      : reader.subscribe((file) => {
          live.closings = newerClosings(live.closings, file);
          if (settled) show();
          else showPosted();
        });

  return () => {
    stopped = true;
    reading.stop();
    directoryRead?.stop();
    for (const stop of readingAgain) stop();
    turn.stop();
    stopPolling();
    stopHearing();
  };
}

export { createDetailsSource };

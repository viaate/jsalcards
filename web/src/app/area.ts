/**
 * The area a ZIP code opens (ui/AreaPanel.svelte): the schools around it, as
 * the area files give them (data/areas-format.ts), and, when the live files
 * give a chance for a day not yet decided or under way, one chance of no
 * school for the area and how it is made.
 *
 * The area's day is the first day any of its schools would show a chance for
 * in its own panel (chance.ts headlineDay): today, until today is decided or
 * under way, then tomorrow. On that day each school counts as the live files
 * say, and as nothing else:
 *
 * - a status posted for that day decides it: closed or remote is no school
 *   (100, as a chance of no school counts both), a delayed start or an early
 *   dismissal is school (0);
 * - otherwise its district's chance (a private school's own, contract C3),
 *   where its own panel shows that chance for that day;
 * - otherwise, where its district's (or its own) forecast says no weather
 *   threat that day, nothing (0): the area's chance is over all its schools,
 *   and leaving the ones with no threat out would raise it;
 * - otherwise it is not counted, and the panel says how many are not.
 *
 * A school with no student count weighs nothing, so it is not counted either,
 * and said to be. The area's chance is the average of the counted schools'
 * chances, each weighed by its students: the chance for a student picked at
 * random from them. It shows only where a chance is given for at least one school, so
 * the posted statuses alone never make a number, and with no predictions
 * file nothing of it shows. Where the file is fresh but holds no school day
 * ahead yet for any of its schools (chance.ts waitsForNextDay) and none of
 * them has a status posted, one line in its place says when the next chance
 * shows, in the school panel's words. Under it, who decides: each district (or school
 * deciding for itself) with its number and how many of the area's schools it
 * decides for, so the rows' numbers, weighed by the students under each, make
 * the headline to its rounding; then the night ahead, as the chance section draws it,
 * for the district with the most students counted with a chance, named where
 * another district's forecast counts too.
 *
 * The list is every school of the area, its own first and then the others
 * taken in, each nearest the ZIP code's point first, with today's status
 * where the live file states one, as the map lights it. A school whose record
 * cannot be read is left off the list, said to be, and read again with the
 * live files; the chance waits for every one.
 *
 * Every word comes from src/copy.ts, src/copy-chance.ts and src/copy-area.ts.
 */

import { STATUS_KEYS, copy } from '../copy';
import type { StatusKey } from '../copy';
import { areaFormat } from '../copy-area';
import { chanceFormat } from '../copy-chance';
import type { Zones } from '../copy-chance';
import { format } from '../copy-format';
import { AREA_MIN_SCHOOLS, AREA_NEAR_MILES } from '../data/areas-format';
import type { AreaRecord, AreaSchoolEntry, AreaSource } from '../data/areas';

export { createAreaSource } from '../data/areas';
import type { DetailsSource, SchoolRecord } from '../data/details';
import type { DataFiles } from '../data/files';
import {
  LIVE_POLL_MS,
  LIVE_SIDE_POLL_MS,
  closingsReader,
  dueEvery,
  newerClosings,
  newerPredictions,
  pollWhileVisible,
  toldZones,
  turnTimer,
} from '../data/live';
import { litStatus } from '../data/closings';
import { clockToday, localDay, mapDay, nextTurnOf, schoolZone } from '../data/map-day';
import type { ToldZones } from '../data/map-day';
import { nextDay, postedAny, schoolOutlook, schoolStatus, schoolToday } from '../data/school-day';
import type { Outlook, StatusRow } from '../data/school-day';
import type { ReplayOn } from '../data/replay';
import { PUBLISHED_PATHS, Status } from '../types/generated';
import type { ClosingsFile, DirectoryStamp, LocalDate, SchoolId } from '../types/generated';
import { chartView, headlineDay, nextTurn, waitLine, waitsForNextDay } from './chance';
import type { ChartView } from './chance';
import {
  districtShown,
  kindOf,
  missingLive,
  readLiveFiles,
  shownName,
  townOf,
  unheard,
  viewerTimeZone,
} from './school';
import type { LiveFiles, LiveRead } from './school';
import { readAgain, tries } from './tries';

/** What a pick of a ZIP code already knows: the states search names it by. */
export interface AreaHint {
  readonly zip: string;
  /** "Missouri", or ''. */
  readonly sub: string;
}

/** A school of the area, as its row shows it. */
export interface AreaSchoolView {
  readonly id: SchoolId;
  /** Its name as the map shows it. */
  readonly name: string;
  /** "Private school · PK–12". */
  readonly kind: string;
  /** "0.4 mi" from the ZIP code's point. */
  readonly distance: string;
  /** Its status today, where the live file states one, as the map lights it; null otherwise. */
  readonly tone: StatusKey | null;
  readonly lon: number;
  readonly lat: number;
}

/** One row of who decides: its number and its sentence. */
export interface AreaWhyRow {
  readonly key: string;
  /** "64%", "100%". */
  readonly number: string;
  readonly text: string;
}

export interface AreaChanceView {
  /** The day the chance is for. */
  readonly day: LocalDate;
  /** "64", "<1". */
  readonly number: string;
  /** "Chance of no school Tuesday". */
  readonly meaning: string;
  /** Who decides, most students first. */
  readonly why: readonly AreaWhyRow[];
  /** How many of the area's schools the chance leaves out, and why; null when it counts them all. */
  readonly left: string | null;
  /** The night ahead, as the chance section draws it; null without one. */
  readonly chart: ChartView | null;
  /** "Kansas City 33’s forecast", where the chart is one of several districts' forecasts; else null. */
  readonly chartOf: string | null;
  /** The chart's words at the announcement's line as the clock reads `now`, or null without one. */
  readonly announces: (now: Date) => string | null;
}

/** How many of the area's schools hold a status today, in the legend's order. */
export interface AreaCountView {
  readonly status: StatusKey;
  /** "9 closed". */
  readonly text: string;
}

export interface AreaView {
  readonly zip: string;
  /** "Kansas City, MO" where most of its own schools say so, else its states: "Missouri". */
  readonly place: string | null;
  /** "Schools around 64112", for a screen reader. */
  readonly label: string;
  /** "Back to 64112", for a school its list opens. */
  readonly back: string;
  readonly chance: AreaChanceView | null;
  /**
   * In the chance's place, as the school panel says it (school.ts SchoolView.waitLine): when
   * the next chance shows (areaWaitLine); null otherwise.
   */
  readonly waitLine: string | null;
  /** The day the counts are for: "Today", or a past day on the map, "Tue, Jan 16, 2024". */
  readonly tallyLabel: string;
  readonly counts: readonly AreaCountView[];
  /** "14 schools": the ZIP code's own, under its code. */
  readonly heading: string;
  readonly own: readonly AreaSchoolView[];
  /** "4 more within 2 miles", over the others taken in; null when none are. */
  readonly nearHeading: string | null;
  readonly near: readonly AreaSchoolView[];
  /** "No others within 2 miles", where the ZIP code has few schools and none are near. */
  readonly noneNear: string | null;
  /** "2 schools did not load", for the schools of the area whose records cannot be read; else null. */
  readonly unread: string | null;
  /** True until the area and its schools are read. */
  readonly loading: boolean;
}

/** One school of the area, read: where the file puts it, and its record. */
interface Member {
  readonly entry: AreaSchoolEntry;
  readonly record: SchoolRecord;
  readonly own: boolean;
}

/** What one school counts as on the area's day. */
type Counted =
  | { readonly how: 'forecast'; readonly chance: number }
  | { readonly how: 'clear'; readonly chance: 0 }
  | { readonly how: 'posted'; readonly status: StatusKey; readonly chance: number };

export interface AreaInput {
  readonly zip: string;
  readonly hint: AreaHint | null;
  /** The area; null when it is not read yet, or there is none. */
  readonly area: AreaRecord | null;
  /** Each school's record by id, once read (null for one that cannot be); null before. */
  readonly records: ReadonlyMap<string, SchoolRecord | null> | null;
  /** Whether reading the area and its schools is done. */
  readonly settled: boolean;
  readonly live: LiveFiles;
  /** Whether this build ships a predictions file. */
  readonly shipped: boolean;
  readonly now: Date;
  /** The viewer's time zone, for the chart's times. */
  readonly timeZone: string;
  /** A past day on the map: each school's status is that day's, and no chance is given. */
  readonly replay?: ReplayOn | null;
  /**
   * The zones the map lights the area's schools by (live.ts toldZones), so each
   * glyph is its light; undefined while none can be had. Absent: each by the
   * day that is today everywhere.
   */
  readonly told?: ToldZones;
}

function sameStamp(a: DirectoryStamp, b: DirectoryStamp): boolean {
  return (
    a.generated_on === b.generated_on && a.schools === b.schools && a.districts === b.districts
  );
}

function statusKey(status: Status): StatusKey {
  return STATUS_KEYS[status] ?? 'closed';
}

/** Whether a posted status is no school: closed or remote, as a chance of no school counts them. */
function noSchool(status: Status): boolean {
  return status === Status.closed || status === Status.remote;
}

/** The town most of its own schools give, where more than half give one; else null. */
function townOfMost(records: readonly SchoolRecord[]): string | null {
  const towns = new Map<string, number>();
  for (const record of records) {
    const town = townOf(record);
    if (town !== null) towns.set(town, (towns.get(town) ?? 0) + 1);
  }
  for (const [town, n] of towns) if (n * 2 > records.length) return town;
  return null;
}

function rowView(member: Member, tone: StatusKey | null): AreaSchoolView {
  const { entry, record } = member;
  return {
    id: record.id,
    name: shownName(record.id, record.name),
    kind: kindOf(record),
    distance: format.miles(entry.metres),
    tone,
    lon: entry.lon,
    lat: entry.lat,
  };
}

/**
 * The clock a member's light is told by (map-day.ts schoolZone), as the map's: its zone from
 * the zones the map lights by, or while none can be had the day every contiguous US clock
 * agrees on where it is.
 */
function memberZone(member: Member, told: ToldZones): string | null {
  const { entry, record } = member;
  return schoolZone(told, record.index, record.district?.index ?? -1, entry.lon, entry.lat);
}

/**
 * The status a school's light shows (closings.ts litStatus): its row on its own map day, so
 * the glyph is always its light, as the school panel's nearby list reads it too.
 */
function lightTone(member: Member, live: LiveFiles, now: Date, told: ToldZones): StatusKey | null {
  const status = litStatus(
    live.closings,
    member.record.directory,
    member.record.index,
    memberZone(member, told),
    now,
  );
  return status === null ? null : statusKey(status);
}

/**
 * The heading over the counts of schools whose lights are told by `zones` (an area's, a
 * district's): the day their lights are for, by its weekday (or both, while they are on two),
 * where it is not the visitor's own today; else Today.
 */
export function tallyDay(zones: readonly (string | null)[], now: Date, timeZone: string): string {
  const days = new Map<LocalDate, boolean>();
  for (const zone of zones) {
    const day = mapDay(now, zone);
    if (day === null) continue;
    days.set(day, (days.get(day) ?? true) && clockToday(now, zone) === day);
  }
  const shown = [...days].map(([day, today]) => ({ day, today }));
  return format.dayHeading(shown, localDay(now, timeZone)) ?? copy.days.today;
}

/**
 * The next instant the area's lights can change by the clock alone (map-day.ts nextMapTurn:
 * 3:30 PM, midnight) on the clock of any of its schools read, as the map's lights do, or the
 * visitor's own midnight (the heading names a day against the visitor's today); null where
 * none can be read.
 */
export function lightTurn(
  area: AreaRecord | null,
  records: ReadonlyMap<string, SchoolRecord | null> | null,
  told: ToldZones,
  now: Date,
  timeZone: string,
): Date | null {
  if (area === null || records === null) return null;
  const clocks = new Set<string | null>();
  for (const entry of [...area.own, ...area.near]) {
    const record = records.get(entry.id) ?? null;
    if (record === null) continue;
    clocks.add(memberZone({ entry, record, own: false }, told));
  }
  if (clocks.size === 0) return null;
  // The visitor's clock's turns with them (its midnight among them), as the map's day line's.
  return nextTurnOf(now, [...clocks, timeZone]);
}

/**
 * When the next chance shows (chance.ts waitLine), where the area gives none only because the file
 * holds no school day ahead yet: the file is read and fresh for at least one of its schools, each
 * school with an outlook waits for its next school day (chance.ts waitsForNextDay), and none of
 * them has a status posted for any day. Null otherwise.
 */
export function areaWaitLine(
  members: readonly Member[],
  input: Pick<AreaInput, 'live' | 'shipped' | 'now'>,
): string | null {
  const { live, shipped, now } = input;
  if (!shipped || live.predictions === null || members.length === 0) return null;
  const outlooks: Outlook[] = members.map(({ record }) =>
    schoolOutlook({
      district: record.district?.index ?? null,
      school: record.district === null ? record.index : null,
      directory: record.directory,
      shipped,
      predictions: live.predictions,
      now,
    }),
  );
  // A school with no outlook of its own: its status by the area's zone, as areaChance reads it.
  const areaZone = outlooks.find((outlook) => outlook !== null)?.timeZone ?? null;
  if (areaZone === null) return null;
  const nothing = { today: false, tomorrow: false };
  const waits = members.every(({ record }, i) => {
    const outlook = outlooks[i] ?? null;
    const status = schoolStatus({
      school: record.index,
      directory: record.directory,
      closings: live.closings,
      covered: null,
      now,
      timeZone: outlook?.timeZone ?? areaZone,
    });
    return !postedAny(status) && (outlook === null || waitsForNextDay(outlook, nothing, now));
  });
  return waits ? waitLine(outlooks, now) : null;
}

/** The area's chance, and who decides, or null where no chance is given for its day. */
export function areaChance(
  members: readonly Member[],
  input: Pick<AreaInput, 'live' | 'shipped' | 'now' | 'timeZone'>,
): AreaChanceView | null {
  const { live, shipped, now } = input;
  if (!shipped || live.predictions === null || members.length === 0) return null;
  const outlooks: Outlook[] = members.map(({ record }) =>
    schoolOutlook({
      district: record.district?.index ?? null,
      school: record.district === null ? record.index : null,
      directory: record.directory,
      shipped,
      predictions: live.predictions,
      now,
    }),
  );
  // A school with no outlook of its own: the area's zone, from the outlooks there are.
  const areaZone = outlooks.find((outlook) => outlook !== null)?.timeZone ?? null;
  if (areaZone === null) return null;
  const days = members.map(({ record }, i) => {
    const zone = outlooks[i]?.timeZone ?? areaZone;
    const status = schoolStatus({
      school: record.index,
      directory: record.directory,
      closings: live.closings,
      covered: null,
      now,
      timeZone: zone,
    });
    const today = schoolToday(now, zone);
    const posted = (day: LocalDate): StatusRow | null => {
      if (day === today) return status.today === 'open' ? null : status.today;
      return today !== null && day === nextDay(today) ? status.tomorrow : null;
    };
    const decided = { today: posted(today ?? '') !== null, tomorrow: status.tomorrow !== null };
    const shown = headlineDay(outlooks[i] ?? null, decided, now);
    // Whether the district's forecast says no weather threat that day.
    const clear = (day: LocalDate): boolean => {
      const outlook = outlooks[i] ?? null;
      if (outlook === null || today === null) return false;
      const on = day === today ? outlook.today : day === nextDay(today) ? outlook.tomorrow : null;
      return on?.state === 'no_threat';
    };
    return { posted, shown, clear };
  });
  // The first day any school would show a chance for.
  const day = days
    .map(({ shown }) => shown?.day ?? null)
    .filter((found): found is LocalDate => found !== null)
    .sort()[0];
  if (day === undefined) return null;

  const given: (Counted | null)[] = days.map(({ posted, shown, clear }) => {
    const row = posted(day);
    if (row !== null) {
      return { how: 'posted', status: statusKey(row.status), chance: noSchool(row.status) ? 1 : 0 };
    }
    if (shown?.day === day) return { how: 'forecast', chance: shown.noSchool };
    return clear(day) ? { how: 'clear', chance: 0 } : null;
  });
  const weightOf = (record: SchoolRecord): number => Math.max(record.enrollment ?? 0, 0);
  const counted = given.map((count, i) => {
    const record = members[i]?.record;
    return record !== undefined && weightOf(record) > 0 ? count : null;
  });
  let students = 0;
  let sum = 0;
  members.forEach(({ record }, i) => {
    const count = counted[i];
    if (count === null || count === undefined) return;
    const weight = weightOf(record);
    students += weight;
    sum += weight * count.chance;
  });
  if (students <= 0) return null;
  const chance = sum / students;

  // Who decides: a district, or a school outside one deciding for itself, and what it counts as.
  interface Decider {
    key: string;
    /** The district, or the school deciding for itself. */
    by: string;
    name: string;
    school: boolean;
    counted: Counted;
    schools: number;
    students: number;
    order: number;
  }
  const deciders = new Map<string, Decider>();
  members.forEach(({ record }, i) => {
    const count = counted[i];
    if (count === null || count === undefined) return;
    const district = record.district;
    const by = district === null ? `school ${record.id}` : `district ${String(district.index)}`;
    const key = `${by} ${count.how === 'posted' ? count.status : count.how}`;
    const found = deciders.get(key);
    if (found !== undefined) {
      found.schools += 1;
      found.students += weightOf(record);
      return;
    }
    deciders.set(key, {
      key,
      by,
      name:
        district === null
          ? shownName(record.id, record.name)
          : districtShown(district.id, district.name),
      school: district === null,
      counted: count,
      schools: 1,
      students: weightOf(record),
      order: i,
    });
  });
  const of = members.length;
  let why: AreaWhyRow[];
  let number: string;
  let meaning: string;
  try {
    number = chanceFormat.chanceNumber(chance);
    meaning = chanceFormat.chanceOn(day);
    why = [...deciders.values()]
      .sort((a, b) => b.students - a.students || a.order - b.order)
      .map((decider) => {
        const { counted: count } = decider;
        if (count.how === 'forecast') {
          return {
            key: decider.key,
            number: format.chance(count.chance),
            text: decider.school
              ? areaFormat.decidesItself(decider.name)
              : areaFormat.decides(decider.name, decider.schools, of),
          };
        }
        if (count.how === 'clear') {
          return {
            key: decider.key,
            number: areaFormat.share(false),
            text: decider.school
              ? areaFormat.schoolNoThreat(decider.name, day)
              : areaFormat.noThreat(decider.name, decider.schools, of, day),
          };
        }
        return {
          key: decider.key,
          number: areaFormat.share(count.chance === 1),
          text: decider.school
            ? areaFormat.schoolPosted(decider.name, count.status, day)
            : areaFormat.districtPosted(decider.name, count.status, decider.schools, of, day),
        };
      });
  } catch {
    // A value the words refuse: no chance rather than a wrong one.
    return null;
  }
  const noChance = given.filter((count) => count === null).length;
  const noCount = counted.filter((count) => count === null).length - noChance;
  let left: string | null = null;
  if (noChance + noCount > 0) {
    try {
      left = areaFormat.notCounted(noChance, noCount, of, day);
    } catch {
      return null;
    }
  }

  // The night ahead: the district with the most students counted with a chance.
  const forecasts = [...deciders.values()].filter((d) => d.counted.how === 'forecast');
  const lead = forecasts.sort((a, b) => b.students - a.students || a.order - b.order)[0];
  const leadShown = lead === undefined ? null : (days[lead.order]?.shown ?? null);
  const zones: Zones = {
    school: outlooks[lead?.order ?? -1]?.timeZone ?? areaZone,
    viewer: input.timeZone,
  };
  let chart: ChartView | null = null;
  if (leadShown?.detail !== undefined) {
    try {
      // No night chart here (spec chart-data 8: the ZIP panel's chart is not covered): the
      // night chart is a district's own, drawn on its own panel only.
      chart = chartView({ ...leadShown.detail, night: null }, now, zones);
    } catch {
      chart = null;
    }
  }
  // When the district usually announces is its own: said only where it alone decides by chance.
  if (chart !== null && forecasts.length > 1) {
    chart = { ...chart, announces: null, key: chart.key.filter((row) => row.mark !== 'announces') };
  }
  // Whose forecast it is, where another district's forecast counts too.
  const forecastsBy = new Set(
    [...deciders.values()].filter((d) => d.counted.how !== 'posted').map((d) => d.by),
  );
  let chartOf: string | null = null;
  if (chart !== null && lead !== undefined && forecastsBy.size > 1) {
    try {
      chartOf = areaFormat.forecastOf(lead.name);
    } catch {
      chartOf = null;
    }
  }
  const announcement = chart?.key.find((row) => row.mark === 'announces');
  return {
    day,
    number,
    meaning,
    why,
    left,
    chart,
    chartOf,
    announces: (clock) => {
      if (announcement?.mark !== 'announces') return null;
      try {
        return chanceFormat.announcesKey(announcement.at, zones, clock);
      } catch {
        return announcement.text;
      }
    },
  };
}

/** "Kansas City, MO" where most of its own schools say so, else its states: "Missouri". */
function placeOf(area: AreaRecord, own: readonly Member[]): string | null {
  return (
    townOfMost(own.map(({ record }) => record)) ??
    (area.states.length > 0 ? areaFormat.states(area.states) : null)
  );
}

/** [west, south, east, north] around a ZIP code's point and every school of its area: where the map looks. */
export function areaBounds(area: AreaRecord): [number, number, number, number] {
  const places = [area, ...area.own, ...area.near];
  const lons = places.map(({ lon }) => lon);
  const lats = places.map(({ lat }) => lat);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

/** The panel's view, or null when there is no area for this ZIP code. */
export function areaView(input: AreaInput): AreaView | null {
  const { zip, hint, area, records, settled, live, now } = input;
  const replay = input.replay ?? null;
  const label = areaFormat.label(zip);
  const back = areaFormat.backTo(zip);
  const reading: AreaView = {
    zip,
    place: hint?.zip === zip && hint.sub !== '' ? hint.sub : null,
    label,
    back,
    chance: null,
    waitLine: null,
    tallyLabel: replay === null ? copy.days.today : format.replayDay(replay.day),
    counts: [],
    heading: '',
    own: [],
    nearHeading: null,
    near: [],
    noneNear: null,
    unread: null,
    loading: true,
  };
  if (area === null || records === null) return settled && area === null ? null : reading;
  // A school is listed by the record the file names, from the same directory. Until every one
  // is read, the list keeps its shape; once reading is done, it lists those read and says how
  // many are not, and the chance waits for them all.
  const read = (entry: AreaSchoolEntry, own: boolean): Member[] => {
    const record = records.get(entry.id) ?? null;
    return record !== null &&
      record.index === entry.index &&
      sameStamp(record.directory, area.directory)
      ? [{ entry, record, own }]
      : [];
  };
  const own = area.own.flatMap((entry) => read(entry, true));
  const near = area.near.flatMap((entry) => read(entry, false));
  const members = [...own, ...near];
  const unread = area.own.length + area.near.length - members.length;
  if (unread > 0 && !settled) return { ...reading, place: placeOf(area, own) };
  // Given as undefined: no zones to be had (the day every contiguous US clock agrees on).
  const told = 'told' in input ? input.told : null;
  const tones = members.map((member) => {
    if (replay === null) return lightTone(member, live, now, told);
    const found = replay.lookup(member.record.id);
    return found === null ? null : statusKey(found.status);
  });
  const rows = members.map((member, i) => rowView(member, tones[i] ?? null));

  const counts: AreaCountView[] = [];
  for (const status of STATUS_KEYS) {
    const n = tones.filter((tone) => tone === status).length;
    if (n > 0) counts.push({ status, text: areaFormat.statusCount(status, n) });
  }
  const chance = unread === 0 && replay === null ? areaChance(members, input) : null;
  // No chance only because the file holds no school day ahead yet, and nothing posted.
  const waits =
    unread === 0 && replay === null && chance === null ? areaWaitLine(members, input) : null;
  const few = area.own.length < AREA_MIN_SCHOOLS;
  return {
    zip,
    place: placeOf(area, own),
    label,
    back,
    chance,
    waitLine: waits,
    tallyLabel:
      replay === null
        ? tallyDay(
            members.map((member) => memberZone(member, told)),
            now,
            input.timeZone,
          )
        : reading.tallyLabel,
    counts,
    heading: areaFormat.schoolCount(area.own.length),
    own: rows.slice(0, own.length),
    nearHeading:
      area.near.length > 0
        ? areaFormat.nearOthers(area.near.length, area.own.length, AREA_NEAR_MILES)
        : null,
    near: rows.slice(own.length),
    noneNear:
      few && area.near.length === 0 ? areaFormat.noneNear(area.own.length, AREA_NEAR_MILES) : null,
    unread: unread > 0 ? areaFormat.unread(unread) : null,
    loading: false,
  };
}

export interface WatchAreaOptions {
  readonly files: DataFiles;
  readonly areas: AreaSource;
  readonly details: DetailsSource;
  readonly zip: string;
  readonly hint: AreaHint | null;
  /** Called with each new view; null when there is no area for this ZIP code. */
  readonly onView: (view: AreaView | null) => void;
  readonly now?: () => Date;
  readonly timeZone?: () => string;
  /** How often to read the live files again. Default LIVE_POLL_MS. */
  readonly pollMs?: number;
  /** A past day on the map: the panel counts that day's statuses, and reads no live file. */
  readonly replay?: ReplayOn | null;
}

/** Reads a ZIP code's area and its day, and keeps its view current. Returns the function that stops it. */
export function watchArea(options: WatchAreaOptions): () => void {
  const { files, areas, details, zip, hint, onView } = options;
  const now = options.now ?? (() => new Date());
  const timeZone = options.timeZone ?? viewerTimeZone;
  const replay = options.replay ?? null;
  let stopped = false;
  let area: AreaRecord | null = null;
  let records: Map<string, SchoolRecord | null> | null = null;
  let settled = false;
  // The page's one reader of the closings file: the panel's first read gets at least the file
  // the map holds, and never one older than it. A past day takes none.
  const reader = replay === null ? closingsReader(files) : null;
  const live: LiveFiles = { closings: null, covered: null, predictions: null };
  // The first minute one of its schools' days turns under way: shown again then.
  const turn = turnTimer(
    () => {
      show();
    },
    () => now().getTime(),
  );

  const shipped = files.has(PUBLISHED_PATHS.predictions);
  const viewAt = (at: Date, told: ToldZones): AreaView | null =>
    areaView({
      zip,
      hint,
      area,
      records,
      settled,
      live: { ...live, predictions: unheard(live, reader) ? null : live.predictions },
      shipped,
      now: at,
      timeZone: timeZone(),
      replay,
      told,
    });
  const toldNow = (): ToldZones =>
    area === null ? null : toldZones(files, area.directory, live.predictions);

  /**
   * Shows the panel before its chance is in, once its schools and the closings are, where they
   * post a status for a school of the area, as a school's panel does.
   */
  const early = (): void => {
    if (stopped || settled || live.closings === null) return;
    // Loading still while a school of it is not read.
    const view = viewAt(now(), toldNow());
    if (view === null || view.loading || view.counts.length === 0) return;
    settled = true;
    show();
  };

  const show = (): void => {
    if (stopped) return;
    const at = now();
    const told = toldNow();
    const predictions = unheard(live, reader) ? null : live.predictions;
    onView(viewAt(at, told));
    if (replay !== null || records === null) return;
    let next: Date | null = null;
    for (const record of records.values()) {
      if (record === null) continue;
      const outlook = schoolOutlook({
        district: record.district?.index ?? null,
        school: record.district === null ? record.index : null,
        directory: record.directory,
        shipped,
        predictions,
        now: at,
      });
      // A school with no outlook gives the area no chance, so no turn of its day changes it.
      if (outlook === null) continue;
      const found = nextTurn(outlook, outlook.timeZone, at);
      if (found !== null && (next === null || found < next)) next = found;
    }
    // The map's turns (3:30 PM, midnight) of each school's light, and the visitor's midnight
    // the tally's heading names its day against: its glyphs, counts and heading turn with the
    // map's lights at that minute, not at the next read.
    const lights = lightTurn(area, records, told, at, timeZone());
    if (lights !== null && (next === null || lights < next)) next = lights;
    turn.set(next, at);
  };
  const pollMs = options.pollMs ?? LIVE_POLL_MS;
  // Predictions, which S8 does not publish live, are read as often as before it; the area shows
  // nothing of covered, so it is never read here.
  const predictionsDue = dueEvery(LIVE_SIDE_POLL_MS);
  let readOnce = false;
  /** What a read brought: a read that fails keeps what was read before. */
  const take = (read: LiveFiles): void => {
    // What was read before is still true as of its own time. The reader takes only a newer
    // closings file; newerClosings here holds the panel to that too, in depth, so a panel never
    // steps back whatever the reader hands it.
    live.closings = newerClosings(live.closings, read.closings);
    live.predictions = newerPredictions(live.predictions, read.predictions);
  };
  /** The closings, as soon as a read has them. */
  const heard = (file: ClosingsFile): void => {
    live.closings = newerClosings(live.closings, file);
    early();
  };
  const readLive = async (): Promise<LiveRead> => {
    const due = predictionsDue();
    // The first read of a panel just opened reads its chance afresh; later ones share the page's.
    const predictions = due && !readOnce ? 'fresh' : due;
    readOnce = true;
    const read = await readLiveFiles(files, pollMs, { covered: false, predictions }, heard);
    take(read);
    return read;
  };
  let stopReadingAgain: () => void = () => undefined;
  /** The first read, and a few more soon after of a file it got no answer for, as a school's. */
  const readFirst = async (): Promise<void> => {
    let missing = missingLive(live, await readLive());
    if (stopped || missing === null) return;
    stopReadingAgain = readAgain(async () => {
      if (missing === null || stopped) return true;
      const read = await readLiveFiles(files, pollMs, missing);
      take(read);
      missing = missingLive(live, read);
      if (settled) show();
      return missing === null;
    });
  };

  // Nothing to read: no area here, and no panel, not even for a moment.
  if (!areas.shipped) {
    onView(null);
    return () => undefined;
  }
  show();
  /** Reads the area's schools not read yet: all of them at first, then any a read missed. */
  const readSchools = async (): Promise<void> => {
    if (area === null) return;
    const missing = [...area.own, ...area.near].filter(
      ({ id }) => (records?.get(id) ?? null) === null,
    );
    const read = await Promise.all(missing.map(({ id }) => details.get(id).catch(() => null)));
    records = new Map([
      ...(records ?? []),
      ...missing.map(({ id }, i) => [id, read[i] ?? null] as const),
    ]);
  };
  // The area as the panel opens, read again after a read that got no answer (app/tries.ts) until
  // one answers: the panel shows it reading meanwhile, never that there is no such area.
  const reading = tries(() => areas.get(zip));
  let first: Promise<AreaRecord | null> | null = reading.won;
  /**
   * Reads the area while it is not read (one that answered with none is asked for again at each
   * poll; one that got no answer, at the next), then its schools: those a read missed, again.
   */
  const readArea = async (): Promise<void> => {
    area ??= await (first ?? areas.get(zip).catch(() => null));
    first = null;
    await readSchools();
    early();
  };
  // A past day reads no live file, and nothing is read again: the replay holds the day.
  void Promise.all([readArea(), replay === null ? readFirst() : null]).then(() => {
    settled = true;
    show();
  });
  // Live, read again while the page is seen, and as soon as it is seen again.
  const stopPolling =
    reader === null
      ? () => undefined
      : pollWhileVisible(
          () => {
            // The view at once by the clock as it reads now (a phone just woken), then again with
            // what the reads bring.
            if (settled) show();
            void Promise.all([readLive(), settled ? readArea() : null]).then(show);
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
          else early();
        });

  return () => {
    stopped = true;
    reading.stop();
    stopReadingAgain();
    turn.stop();
    stopPolling();
    stopHearing();
  };
}

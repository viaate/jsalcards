/**
 * The school panel's chance section, as the panel shows it (ui/ChanceSection.svelte):
 *
 * 1. the chance of no school as the headline, for the first day that is not
 *    decided or under way in the school's own time zone, what moved it since
 *    the run before, and the chance of a delayed start instead;
 * 2. the early signals: weather that already happened, and the districts next
 *    door whose schools all posted one status for that day (live/closings.json
 *    rows, mapped to districts through the directory), each with its time, all
 *    in time order; and when this district usually announces, with a live
 *    countdown, where the chart does not say it;
 * 3. the night hour by hour, drawn to scale, a bar an hour (or two or three,
 *    so every bar stays a readable width), its marks and their key (the
 *    chart's numbers are worked out here, so they are tested);
 * 4. how the chance adds up: the base, then each reason's points, each in a
 *    short sentence, the district's record in the sentence it proves. It
 *    shows only when every part can be said and the parts add up to the
 *    headline exactly; a sum that does not is never shown.
 *
 * Nothing is said twice: a number the chart or the timeline gives is left
 * out of the reason it belongs to, which then only names it.
 *
 * Every time is the school's wall clock, in its district's time zone, with
 * the zone's short name where the viewer's differs (copy-chance.ts Zones).
 * Every word comes from src/copy.ts and src/copy-chance.ts. A part the files
 * do not give is left out, and nothing is filled in.
 */

import { STATUS_KEYS } from '../copy';
import { format } from '../copy-format';
import type { StatusKey } from '../copy';
import { chanceCopy, chanceFormat, localHour } from '../copy-chance';
import type { ReasonInput, RecordCount, WaitInput, Zones } from '../copy-chance';
import { decodedDay } from '../data/closings';
import { NO_DETAIL } from '../data/forecast-detail';
import { nightShows, nightUntil } from '../data/night';
import type { NightDetail } from '../data/night';
import type {
  EventDetail,
  ForecastDetail,
  HoursDetail,
  ReasonDetail,
  RecordDetail,
} from '../data/forecast-detail';
import { isSchoolDay, nextChance } from '../data/school-calendar';
import type { DayOutlook, Outlook } from '../data/school-day';
import { STATES } from '../search/states';
import { parseInstant } from '../state/instant';
import { stepsView } from './steps';
import type { PlainWhyView, StepsSource } from './steps';
import { districtName } from '../text/district-names';
import type { ClosingsDay, ClosingsFile, DirectoryStamp, LocalDate } from '../types/generated';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** At most this many districts next door on the timeline, the first to post first. */
export const MAX_NEIGHBOR_MOMENTS = 4;
/**
 * A school day is under way from 7:30 AM on the school's own clock, or from its buses where
 * they run before that: its chance is spent (pipeline/snowlight/social/picture.py SCHOOL_STARTS,
 * the same rule for the X cards). The file's next day's chance shows then only where the file
 * holds that day as a school day: it holds today and the next calendar day alone
 * (pipeline/snowlight/predict/calendar.py forecast_days), so from 7:30 AM on a Friday, or on the
 * eve of a break, no chance shows until a pass early the day before the next school day writes
 * it (waitsForNextDay says so in its place).
 */
export const UNDER_WAY_AT = { hour: 7, minute: 30 } as const;
/** The usual announcement stays on the timeline this long after its time. */
const ANNOUNCE_GRACE_MS = 3 * HOUR_MS;

/** A status line, as the panel's status block shows it (app/school.ts StatusLineView). */
export interface StatusLine {
  readonly tone: StatusKey | 'open';
  readonly headline: string;
  readonly detail: string | null;
  readonly note: string | null;
  readonly said: string | null;
  /** The school's day the line is for (StatusLineView.day), for the share cards. */
  readonly day?: LocalDate | null;
  /** The reason in the note (StatusLineView.reason), for the share cards. */
  readonly reason?: string | null;
  /** A later day's line, its glyph the map's ring (StatusLineView.later). */
  readonly later?: boolean;
  /** The headline names its own date (StatusLineView.dated): the share cards add none. */
  readonly dated?: boolean;
}

/** How the directory names a district, for its short name and for telling it from another. */
export interface DistrictNaming {
  /** As the panel shows it whole: "Teton County School District #1". */
  readonly shown: string;
  readonly state: string | null;
  /** Another district of its state reads the same, so it keeps its number. */
  readonly alike: boolean;
}

/** District names and which district each school is in, from the directory. */
export interface Names {
  /** The directory these positions are in: a closings file for another is not read with it. */
  readonly stamp: DirectoryStamp;
  /** A school's district position, or -1. */
  districtOf(school: number): number;
  /** How many schools the directory gives a district. */
  schools(district: number): number;
  /** How the directory names a district, or null. */
  naming(district: number): DistrictNaming | null;
}

/** A district next door as the section names it ("Blue Valley"), or null where it is not named. */
export type NameOf = (district: number) => string | null;

export interface MovedView {
  readonly direction: 'up' | 'down' | 'same';
  readonly text: string;
}

/** One moment on the timeline. */
export interface MomentView {
  readonly key: string;
  /** "8:41 PM", "8:41 PM CT". */
  readonly time: string;
  readonly text: string;
  /**
   * Its marker on the timeline: a status a district posted (a dot in that
   * status's color), a weather event that happened (a gray dot), or when this
   * district usually announces (a ring: its habit, never a post).
   */
  readonly mark: StatusKey | 'event' | 'announces';
  /** For the announcement still to come: when, for its live countdown; null otherwise. */
  readonly at: Date | null;
}

/** One bar, in pixels above the plot's foot. */
export interface BarView {
  readonly bottom: number;
  readonly height: number;
  readonly lit: boolean;
  /** A value below 0, hanging from the zero rule. */
  readonly below: boolean;
}

/** A time along the chart's foot, under the bar at `at`: "11 PM", or "Now" under this hour. */
export interface TimeView {
  readonly at: number;
  readonly label: string;
  /** The last, the bus hour's: set to end where the plot ends, so it never runs past it. */
  readonly end: boolean;
  /**
   * Centred under its bar, which is wider than its words (the night chart's few wide bars):
   * the words then mark the bar they name, never the empty space beside it.
   */
  readonly centred?: boolean;
}

/** A bar's share of its hour's width across the plot (ChanceChart.svelte draws it so). */
export const BAR_SHARE = 0.6;

/** One row of the chart's key: its mark, drawn small, and what the mark is. */
export type KeyRowView =
  | { readonly mark: 'heavy'; readonly text: string }
  | {
      readonly mark: 'announces';
      /** "Usually announces 5:30 AM": ChanceView.announces adds the live countdown. */
      readonly text: string;
      readonly at: Date;
      /** As wide as the words with any countdown: the room they keep all night. */
      readonly widest: string;
    }
  | {
      readonly mark: 'end';
      /** The value at the chart's end, said first: "6 to 9 in". */
      readonly value: string;
      /** " by 7 AM" (the night chart), or " when buses run at 7 AM" (a real bus time). */
      readonly rest: string;
      /** How the end is drawn: its range, else its lit bar, else its line. */
      readonly glyph: 'range' | 'bar' | 'line';
    };

export interface ChartView {
  readonly kind: 'snow_total' | 'wind_chill';
  readonly title: string;
  /** The chart in a sentence, for a screen reader. */
  readonly summary: string;
  /** The plot's height in pixels. */
  readonly plot: number;
  /** The zero rule, in pixels above the plot's foot. */
  readonly zero: number;
  /** Hours a bar stands for: 1, or 2 or 3 on a long night. */
  readonly step: number;
  readonly bars: readonly BarView[];
  /** The times at the foot of the narrowest plot. */
  readonly times: readonly TimeView[];
  /** Where a wider plot has room for more: its times, from the widest plot down. */
  readonly wider: readonly { readonly plot: number; readonly times: readonly TimeView[] }[];
  /** The usual announcement's dashed line, at its time, in bars from the first bar's left edge. */
  readonly announces: number | null;
  /** Where the end's dashed line stops, in pixels above the plot's foot. */
  readonly endTop: number;
  /** The end's low-to-high range, on the last bar; null without one. */
  readonly range: { readonly bottom: number; readonly height: number } | null;
  /** The key under the chart, a row a mark, in time order, the end's last. */
  readonly key: readonly KeyRowView[];
  /** The night chart (data/night.ts), not the legacy hourly series. */
  readonly night: boolean;
  /**
   * The night chart is shown before this moment only (data/night.ts nightUntil, the moment
   * nightShows turns false), so a panel left open hides it on its own clock; null for the
   * legacy chart, which the view's next reading drops.
   */
  readonly until: Date | null;
}

/**
 * The why in plain words (WHY-PLAIN, app/steps.ts): the headline reason, "Why 22%", the habit
 * box, the rows that add up to the chance and the total line.
 */
export type WhyView = PlainWhyView;

export interface ChanceView {
  /** The school's status lines, decided first: "Closed today". */
  readonly status: readonly StatusLine[];
  /** The day the chance is for. */
  readonly day: LocalDate;
  /** "64", "<1". */
  readonly number: string;
  /** "Chance of no school Tuesday". */
  readonly meaning: string;
  readonly moved: MovedView | null;
  readonly moments: readonly MomentView[];
  readonly chart: ChartView | null;
  readonly why: WhyView | null;
  /** "18% chance of a late start instead", or null. */
  readonly delay: string | null;
  /**
   * The live countdown to a moment, as the clock reads `now`: "in 8h 25m",
   * or null once it has come. Here, so the panel's own code carries none of
   * the chance section's words.
   */
  readonly countdown: (at: Date, now: Date) => string | null;
  /** The chart's words at the announcement's line as the clock reads `now`, or null without one. */
  readonly announces: (now: Date) => string | null;
  /**
   * The same section without its chart, for the panel to show the moment the chart stops
   * showing: on its own clock at the chart's `until`, or when it fails to draw. Its timeline
   * then says when the district usually announces, and the snow reason states its amount, at
   * once, never a read later (critic r3 S1, S2). Null when there is no chart.
   */
  readonly bare: ChartParts | null;
}

/** The parts of the section that depend on the chart: what the chart says is left out of them. */
export interface ChartParts {
  readonly moments: readonly MomentView[];
  readonly why: WhyView | null;
  readonly announces: (now: Date) => string | null;
}

export interface ChanceInput {
  readonly outlook: Outlook;
  /** Each day's status is decided (closed, delayed, remote, dismissing early): no chance for it. */
  readonly decided: { readonly today: boolean; readonly tomorrow: boolean };
  readonly status: readonly StatusLine[];
  /** The school's district, by its short name ("Shawnee Mission"). */
  readonly district: string;
  /** The district's state ("KS"): a district next door in another says its own. */
  readonly state: string | null;
  readonly closings: ClosingsFile | null;
  /** The directory's names, once read; null before (the neighbors wait for it). */
  readonly names: Names | null;
  readonly now: Date;
  /** The viewer's time zone: the school's zone is named after a time where they differ. */
  readonly timeZone: string;
  /**
   * The standing file the predictions file names, once read, and whose steps (the school's
   * district, or the private school itself): a storm-class day then shows its steps
   * (WHY-TRANSPARENT). Null or absent: today's why.
   */
  readonly steps?: StepsSource | null;
}

type Forecast = Extract<DayOutlook, { state: 'forecast' }>;

// Names ---------------------------------------------------------------------------------

/** A district's name as a family says it ("Indian Prairie"), its number kept where `alike`. */
export function shortDistrictName(
  shown: string,
  alike = false,
  state: string | null = null,
): string {
  const { words, number, whole, named } = districtName(shown, state);
  if (words === null) return number === null ? whole : chanceFormat.district(number);
  if (!alike) return words;
  if (number !== null) return `${words} ${number}`;
  // Its kind's words, where they are what tells it from the other: "Franklin Regional".
  return named.toLowerCase() === words.toLowerCase() ? whole : named;
}

/** A district's names, each saying more: "Teton County", "Teton County 1", then whole, then with the state's id. */
function longerNames({ shown, state, alike }: DistrictNaming): string[] {
  const { words, number, whole, named } = districtName(shown, state);
  const forms = [
    shortDistrictName(shown, alike, state),
    words !== null && number !== null ? `${words} ${number}` : null,
    named,
    whole,
    shown,
  ];
  const longer: string[] = [];
  for (const form of forms) {
    // Each says more than the last: "Midway" never follows "Midway ISD".
    if (form !== null && form.length > (longer.at(-1)?.length ?? 0)) longer.push(form);
  }
  return longer;
}

/** Districts next door named apart from the school's own and one another: by state, then by more of the name, else not at all. */
export function toldApart(
  names: Names | null,
  own: string,
  state: string | null,
  districts: readonly number[],
): NameOf {
  if (names === null) return () => null;
  const ids = [...new Set(districts)];
  const namings = ids.map((district) => names.naming(district));
  const forms = namings.map((naming) => (naming === null ? [] : longerNames(naming)));
  const level = ids.map(() => 0);
  const away = ids.map(() => false);
  const say = (i: number): string | null => {
    const form = forms[i]?.[level[i] ?? 0] ?? null;
    const where = namings[i]?.state ?? null;
    if (form === null || away[i] !== true || where === null) return form;
    try {
      return chanceFormat.inState(form, where);
    } catch {
      // A state the words do not know: not named, rather than named as another.
      return null;
    }
  };
  const mine = own.toLowerCase();
  /** The states of what reads as district i: the school's own district, then the others. */
  const rivals = (said: readonly (string | null)[], i: number): (string | null)[] => {
    const key = said[i];
    if (key === null || key === undefined) return [];
    return [
      ...(key === mine ? [state] : []),
      ...said.flatMap((other, j) => (j !== i && other === key ? [namings[j]?.state ?? null] : [])),
    ];
  };
  for (let changed = true; changed;) {
    changed = false;
    const said = ids.map((_, i) => say(i)?.toLowerCase() ?? null);
    ids.forEach((_, i) => {
      const states = rivals(said, i);
      const where = namings[i]?.state ?? null;
      if (states.length === 0) return;
      if (
        away[i] === false &&
        where !== null &&
        where !== state &&
        states.some((s) => s !== where)
      ) {
        away[i] = true;
        changed = true;
      }
      if (states.includes(where) && (level[i] ?? 0) < (forms[i]?.length ?? 0) - 1) {
        level[i] = (level[i] ?? 0) + 1;
        changed = true;
      }
    });
  }
  const said = ids.map((_, i) => say(i)?.toLowerCase() ?? null);
  const told = new Map(
    ids.map((district, i) => [district, rivals(said, i).length === 0 ? say(i) : null]),
  );
  return (district) => told.get(district) ?? null;
}

// The headline ----------------------------------------------------------------------------

/** The wall clock of an instant in a time zone, as milliseconds of that day and time in UTC. */
function wallClock(instant: Date, timeZone: string): number {
  const parts = format.dateTimeFormat('clock', timeZone).formatToParts(instant);
  const minutes = localHour(instant, timeZone) * 60 + Number(format.part(parts, 'minute'));
  return Date.parse(`${format.localDay(instant, timeZone)}T00:00:00Z`) + minutes * MINUTE_MS;
}

/** The instant a calendar day's hour strikes in a time zone: 9 AM on Tuesday in Kansas City. */
export function atLocalHour(day: LocalDate, hour: number, timeZone: string): Date {
  return atLocalTime(day, hour, 0, timeZone);
}

/** The instant a calendar day's time strikes in a time zone: 7:30 AM on Tuesday in Kansas City. */
export function atLocalTime(day: LocalDate, hour: number, minute: number, timeZone: string): Date {
  const target = Date.parse(`${day}T00:00:00Z`) + hour * HOUR_MS + minute * MINUTE_MS;
  let at = target;
  // Two steps settle any offset; a third, the rare hour a clock change moves.
  for (let i = 0; i < 3; i++) at += target - wallClock(new Date(at), timeZone);
  return new Date(at);
}

/**
 * When a school day gets under way on the school's clock (underWay): 7:30 AM, or its buses where
 * they run before that.
 */
export function wayBegan(day: LocalDate, timeZone: string, buses: Date | null): Date {
  const morning = atLocalTime(day, UNDER_WAY_AT.hour, UNDER_WAY_AT.minute, timeZone);
  return buses !== null && buses < morning ? buses : morning;
}

/**
 * Whether a school day is under way at `now`: from 7:30 AM on the school's clock
 * (UNDER_WAY_AT), or once its buses have run where they run before that. The one rule for every
 * chance the site names for a day (the school panel, the area's chance).
 */
export function underWay(day: LocalDate, now: Date, timeZone: string, buses: Date | null): boolean {
  if (buses !== null && now >= buses) return true;
  try {
    return now >= atLocalTime(day, UNDER_WAY_AT.hour, UNDER_WAY_AT.minute, timeZone);
  } catch {
    // A clock this browser cannot read: the day is not said.
    return true;
  }
}

/**
 * The latest clock each state keeps where it keeps one other than Eastern's, or more than one:
 * Central where part of the state is (Florida's panhandle, western Kentucky and Tennessee,
 * Indiana's and Michigan's Central counties), Mountain where part is (western Kansas,
 * Nebraska, the Dakotas, El Paso), the Pacific where part is (northern Idaho, Oregon),
 * Arizona's own (behind the Navajo Nation's in summer), the Aleutians', and each territory's.
 */
const LATEST_ZONE: Readonly<Record<string, string>> = {
  AL: 'America/Chicago',
  AR: 'America/Chicago',
  FL: 'America/Chicago',
  IA: 'America/Chicago',
  IL: 'America/Chicago',
  IN: 'America/Chicago',
  KY: 'America/Chicago',
  LA: 'America/Chicago',
  MI: 'America/Chicago',
  MN: 'America/Chicago',
  MO: 'America/Chicago',
  MS: 'America/Chicago',
  OK: 'America/Chicago',
  TN: 'America/Chicago',
  WI: 'America/Chicago',
  CO: 'America/Denver',
  KS: 'America/Denver',
  MT: 'America/Denver',
  ND: 'America/Denver',
  NE: 'America/Denver',
  NM: 'America/Denver',
  SD: 'America/Denver',
  TX: 'America/Denver',
  UT: 'America/Denver',
  WY: 'America/Denver',
  AZ: 'America/Phoenix',
  CA: 'America/Los_Angeles',
  ID: 'America/Los_Angeles',
  NV: 'America/Los_Angeles',
  OR: 'America/Los_Angeles',
  WA: 'America/Los_Angeles',
  AK: 'America/Adak',
  HI: 'Pacific/Honolulu',
  AS: 'Pacific/Pago_Pago',
  GU: 'Pacific/Guam',
  MP: 'Pacific/Saipan',
  PR: 'America/Puerto_Rico',
  VI: 'America/St_Thomas',
};

/** The states that keep Eastern time alone. */
const EASTERN_STATES = new Set([
  'CT',
  'DC',
  'DE',
  'GA',
  'MA',
  'MD',
  'ME',
  'NC',
  'NH',
  'NJ',
  'NY',
  'OH',
  'PA',
  'RI',
  'SC',
  'VA',
  'VT',
  'WV',
]);

/**
 * The clock a school keeps where the predictions file gives it none: the latest any part of
 * its state keeps (LATEST_ZONE; Eastern's for a state that keeps it alone), so a day is never
 * taken for under way before it is there, and "Open today" is not held back hours past 7:30
 * AM in the east. A state not known: American Samoa's, the latest of any US clock.
 */
export function latestZone(state: string): string {
  if (EASTERN_STATES.has(state)) return 'America/New_York';
  return LATEST_ZONE[state] ?? 'Pacific/Pago_Pago';
}

/** A day's buses, where its outlook gives them. */
function busesOn(outlook: Outlook, day: LocalDate): Date | null {
  for (const on of [outlook?.today, outlook?.tomorrow]) {
    if (on?.state === 'forecast' && on.day === day) return on.detail?.busesAt ?? null;
  }
  return null;
}

/**
 * Whether the school's today (`today`, as its status has it) is under way at `now` on its
 * clock (the outlook's zone, else `zone`), by the one rule (underWay), and still its today
 * there. Before then most districts have not called the day, so the panel says no "Open
 * today"; after it (a clock already on the next day, as Guam's is in the US evening) the
 * day is behind it, and "Open today" would name a day gone.
 */
export function todayUnderWay(
  today: LocalDate,
  outlook: Outlook,
  zone: string,
  now: Date,
): boolean {
  const timeZone = outlook?.timeZone ?? zone;
  try {
    if (format.localDay(now, timeZone) !== today) return false;
  } catch {
    // A clock this browser cannot read: the day is not said.
    return false;
  }
  return underWay(today, now, timeZone, busesOn(outlook, today));
}

/**
 * The next instant after `now` a day turns under way on a school's clock (underWay): 7:30 AM
 * there today or tomorrow, or a day's buses before that; null where no clock can be read. A
 * panel shows again then, so the next day's chance (and "Open today") shows at that minute,
 * not at its next read of the live files.
 */
export function nextTurn(outlook: Outlook, zone: string, now: Date): Date | null {
  const timeZone = outlook?.timeZone ?? zone;
  const turns: Date[] = [];
  try {
    const today = format.localDay(now, timeZone);
    const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 24 * HOUR_MS)
      .toISOString()
      .slice(0, 10);
    for (const day of [today, tomorrow]) {
      // The day's turn: 7:30 AM, or its buses where they run before that.
      const starts = atLocalTime(day, UNDER_WAY_AT.hour, UNDER_WAY_AT.minute, timeZone);
      const buses = busesOn(outlook, day);
      turns.push(buses !== null && buses < starts ? buses : starts);
    }
  } catch {
    return null;
  }
  const ahead = turns.filter((turn) => turn.getTime() > now.getTime());
  return ahead.reduce<Date | null>(
    (first, turn) => (first === null || turn < first ? turn : first),
    null,
  );
}

/**
 * The day the chance is for: the first of today and tomorrow, in the
 * school's time zone, that is not decided, has a forecast, and is not under way.
 */
export function headlineDay(
  outlook: Outlook,
  decided: ChanceInput['decided'],
  now: Date,
): (Forecast & { readonly day: LocalDate }) | null {
  if (outlook === null) return null;
  const days = [decided.today ? null : outlook.today, decided.tomorrow ? null : outlook.tomorrow];
  for (const day of days) {
    if (day?.state !== 'forecast' || day.day === undefined) continue;
    const dated = day as Forecast & { readonly day: LocalDate };
    if (underWay(dated.day, now, outlook.timeZone, dated.detail?.busesAt ?? null)) continue;
    return dated;
  }
  return null;
}

/**
 * Whether a school (or a district) gives no chance for now only because the file holds no school
 * day ahead for it yet: the file is read and fresh (an outlook), no day is decided by a posted
 * status, and each of its days is not a school day in the file (no_threat), or under way, or (its
 * tomorrow) not in the file yet. The file holds today and the next calendar day by the Pacific
 * clock (calendar.py forecast_days, predict.yaml forecast_zone), so this holds from 7:30 AM on a
 * Friday or the eve of a break until the first pass after midnight Pacific on the day before the
 * next school day: through the weekend or the break, the hours after the school's own midnight
 * before that pass included (about three in the east). Whatever the school's own calendar, the
 * next chance the file gives shows then, on the day before the day it is for, and never sooner.
 * A tomorrow not in the file counts only where the school's today is past the file's first day
 * (Outlook.fileDay): after its midnight, before the pass that writes its tomorrow. A file of one
 * day alone (the schema allows it; the pipeline writes two) never shows a tomorrow's chance, so
 * nothing is said of one from it. False where a chance is given, where there is no outlook (no
 * file, a stale one, no entry), where a day is decided, and where the school's clock cannot be
 * read: the panels then say nothing in the chance's place.
 */
export function waitsForNextDay(
  outlook: Outlook,
  decided: ChanceInput['decided'],
  now: Date,
): boolean {
  if (outlook === null || decided.today || decided.tomorrow) return false;
  const { timeZone } = outlook;
  try {
    format.localDay(now, timeZone);
  } catch {
    // A clock this browser cannot read: no chance shows for any day, so nothing is said of one.
    return false;
  }
  // Its tomorrow not in the file: written by the next pass only where the file holds more than
  // the school's today (its yesterday too, after its midnight).
  const pending = (outlook.fileDay ?? 0) > 0;
  return [outlook.today, outlook.tomorrow].every((day) =>
    day === null
      ? pending
      : day.state === 'no_threat' ||
        (day.day !== undefined && underWay(day.day, now, timeZone, day.detail?.busesAt ?? null)),
  );
}

/**
 * The line in the chance's place while the outlook waits (waitsForNextDay): when the next chance
 * shows, and for which day, by the calendar the chances are made by. Where the file and that
 * calendar differ on tomorrow (a day off in the file alone), no day is named. Of several
 * outlooks (an area's schools), the one whose day is the earliest speaks: past midnight in the
 * east alone, "on Sunday" is true for them all and "later today" is not.
 */
export function waitLine(outlooks: Outlook | readonly Outlook[], now: Date): string {
  const wait = waitInput(outlooks, now);
  return wait === null ? chanceCopy.waitLine : chanceFormat.waiting(wait);
}

/** What waitLine says the wait from, or null where no day can be named. */
export function waitInput(outlooks: Outlook | readonly Outlook[], now: Date): WaitInput | null {
  let first: { readonly today: LocalDate; readonly outlook: NonNullable<Outlook> } | null = null;
  for (const outlook of [outlooks].flat() as readonly Outlook[]) {
    if (outlook === null) continue;
    let today: LocalDate;
    try {
      today = format.localDay(now, outlook.timeZone);
    } catch {
      return null;
    }
    if (first === null || today < first.today) first = { today, outlook };
  }
  if (first === null) return null;
  const { today, outlook } = first;
  const next = nextChance(today);
  if (outlook.tomorrow?.state === 'no_threat' && next.shows === today) return null;
  return { today, schoolToday: isSchoolDay(today), ...next };
}

/** Which way the chance moved since the run before, in whole percent, and in words. */
export function movedView(
  current: number,
  previous: ForecastDetail['previous'],
  now: Date,
  zones: Zones,
): MovedView | null {
  if (previous === null) return null;
  let text: string | null;
  try {
    text = chanceFormat.moved({
      previous: previous.noSchool,
      current,
      at: previous.at,
      now,
      zones,
    });
  } catch {
    return null;
  }
  if (text === null) return null;
  const before = Math.round(previous.noSchool * 100);
  const after = Math.round(current * 100);
  return { direction: before === after ? 'same' : before < after ? 'up' : 'down', text };
}

// The timeline ----------------------------------------------------------------------------

/** One district next door that holds a status for the day, since all its schools have. */
interface Posted {
  readonly district: number;
  readonly status: StatusKey;
  readonly at: Date;
}

/** How a district stands for a day: the one status all its schools hold, and since when. */
export interface Standing {
  readonly district: number;
  /** Null where its schools differ, or only some of them are listed. */
  readonly status: StatusKey | null;
  /**
   * When the last of its schools posted that status, by now. Null without a
   * status, or where one of its schools gives no time or posts after now.
   */
  readonly at: Date | null;
}

/** Each day's rows by district, found once for a directory: the pages ask for every district's. */
const byDistrict = new WeakMap<ClosingsDay, WeakMap<Names, Map<number, number[]>>>();

function districtRows(group: ClosingsDay, names: Names): Map<number, number[]> {
  const known = byDistrict.get(group) ?? new WeakMap<Names, Map<number, number[]>>();
  byDistrict.set(group, known);
  let rows = known.get(names);
  if (rows === undefined) {
    rows = new Map();
    for (const [i, school] of decodedDay(group).schools.entries()) {
      const district = names.districtOf(school);
      const list = rows.get(district);
      if (list === undefined) rows.set(district, [i]);
      else list.push(i);
    }
    known.set(names, rows);
  }
  return rows;
}

/**
 * How each of `districts` with a school listed for `day` stands, from the
 * closings rows of that day, through the directory's district of each school.
 * A district holds a status only when every school the directory gives it is
 * listed with it, as the pipeline lists a post for the whole district, so a
 * district is never named with a status some of its schools do not hold, nor
 * timed before the last of them held it.
 */
export function standings(
  closings: ClosingsFile | null,
  day: LocalDate,
  districts: readonly number[],
  names: Names | null,
  now: Date,
): Standing[] {
  if (closings === null || names === null || districts.length === 0) return [];
  const { stamp } = names;
  const same =
    closings.directory.generated_on === stamp.generated_on &&
    closings.directory.schools === stamp.schools &&
    closings.directory.districts === stamp.districts;
  const group = closings.days.find((item) => item.day === day);
  const generated = parseInstant(closings.generated_at);
  if (!same || group === undefined || generated === null) return [];
  const rows = decodedDay(group);
  const places = districtRows(group, names);
  const found = new Map<number, { status: StatusKey | null; at: Date | null; listed: number }>();
  const minute = Math.floor(generated.getTime() / MINUTE_MS);
  const wanted = [...new Set(districts)].flatMap((district) =>
    (places.get(district) ?? []).map((i) => [i, district] as const),
  );
  wanted.sort(([a], [b]) => a - b);
  for (const [i, district] of wanted) {
    const ago = group.announced[i] ?? null;
    const status = STATUS_KEYS[rows.statuses[i] ?? -1] ?? null;
    const posted = ago === null ? null : new Date((minute - ago) * MINUTE_MS);
    const at = posted !== null && posted <= now ? posted : null;
    const seen = found.get(district);
    if (seen === undefined) {
      found.set(district, { status, at, listed: 1 });
      continue;
    }
    seen.listed++;
    if (seen.status !== status) seen.status = null;
    // A school with no time by now may be the last to have posted, so the district has none.
    seen.at = seen.at === null || at === null ? null : at > seen.at ? at : seen.at;
  }
  return [...found].map(([district, { status, at, listed }]) => {
    const held = listed === names.schools(district) ? status : null;
    return { district, status: held, at: held === null ? null : at };
  });
}

/** The districts next door that stand as one for `day` by `now`, the first to stand first. */
export function neighborPosts(stood: readonly Standing[], neighbors: readonly number[]): Posted[] {
  const next = new Set(neighbors);
  return stood
    .flatMap(({ district, status, at }) =>
      status !== null && at !== null && next.has(district) ? [{ district, status, at }] : [],
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.district - b.district)
    .slice(0, MAX_NEIGHBOR_MOMENTS);
}

/**
 * The timeline, in time order: what happened, who posted, and (unless the
 * chart says it: `announces` false) when this district usually announces,
 * which counts down while it is still to come and takes its place among what
 * happened once it has passed.
 */
export function momentsOf(
  detail: ForecastDetail,
  posts: readonly Posted[],
  nameOf: NameOf,
  input: {
    readonly day: LocalDate;
    readonly district: string;
    readonly now: Date;
    readonly zones: Zones;
    readonly announces: boolean;
  },
): MomentView[] {
  const { day, district, now, zones } = input;
  const moments: { at: Date; moment: MomentView }[] = [];
  const events: readonly EventDetail[] = detail.events;
  for (const event of events) {
    if (event.at > now) continue;
    moments.push({
      at: event.at,
      moment: {
        key: `event ${event.kind} ${String(event.at.getTime())}`,
        time: chanceFormat.momentTime(event.at, now, zones),
        text: chanceFormat.weatherEvent(
          event.kind,
          event.kind === 'snow_stopped' ? event.inches : null,
        ),
        mark: 'event',
        at: null,
      },
    });
  }
  for (const post of posts) {
    const name = nameOf(post.district);
    if (name === null) continue;
    moments.push({
      at: post.at,
      moment: {
        key: `district ${String(post.district)}`,
        time: chanceFormat.momentTime(post.at, now, zones),
        text: chanceFormat.neighborPosted(name, post.status, day),
        mark: post.status,
        at: null,
      },
    });
  }
  const at = detail.announcesAt;
  if (input.announces && at !== null && now.getTime() - at.getTime() <= ANNOUNCE_GRACE_MS) {
    const ahead = at > now;
    moments.push({
      at,
      moment: {
        key: 'announces',
        time: chanceFormat.momentTime(at, now, zones),
        text: chanceFormat.usuallyAnnounces(district),
        mark: 'announces',
        at: ahead ? at : null,
      },
    });
  }
  return moments.sort((a, b) => a.at.getTime() - b.at.getTime()).map((item) => item.moment);
}

// The chart -------------------------------------------------------------------------------

/** Pixels between two steps of the scale. */
export const TICK_PX = 40;
/**
 * At most this many bars: past it, a bar stands for 2 or 3 hours, so each is
 * 16 px wide or more on the narrowest plot, its bar 60% of that.
 */
export const MAX_BARS = 18;
/**
 * The narrowest plot: the panel's width on a 320 px phone, less its 16 px
 * gutters. A time's words at the chart's foot are at most TIME_LABEL_PX wide
 * (13 px Geist, "12 AM"), with TIME_GAP_PX between two of them.
 */
export const NARROWEST_PLOT_PX = 288;
/** The plots on a 390 px phone and in the 460 px panel, each with room for more times. */
export const WIDER_PLOTS_PX = [358, 428];
export const TIME_LABEL_PX = 40;
/** What the school's zone adds to a time where the viewer's clock differs: " CT", " AKT". */
export const ZONE_LABEL_PX = 30;
const TIME_GAP_PX = 8;
const SNOW_STEPS = [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];
const COLD_STEPS = [5, 10, 20, 25, 40, 50];

export interface Scale {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** The steps' values, from the foot up. */
  readonly ticks: readonly number[];
}

/**
 * The chart's scale: 2 or 3 steps of a round size from 0 up to the most snow
 * (the range's high end included), or around 0 for how cold it feels.
 */
export function chartScale(
  kind: HoursDetail['kind'],
  values: readonly number[],
  high: number | null,
): Scale {
  if (kind === 'snow_total') {
    const top = Math.max(0, high ?? 0, ...values);
    const step = SNOW_STEPS.find((size) => Math.ceil(top / size) <= 3) ?? 60;
    const steps = Math.max(2, Math.ceil(top / step));
    return {
      min: 0,
      max: step * steps,
      step,
      ticks: Array.from({ length: steps + 1 }, (_, i) => i * step),
    };
  }
  const low = Math.min(0, ...values);
  const top = Math.max(0, ...values);
  const count = (size: number): number => Math.ceil(top / size) + Math.ceil(-low / size);
  const step = COLD_STEPS.find((size) => count(size) <= 3) ?? 100;
  let above = Math.ceil(top / step);
  let below = Math.ceil(-low / step);
  // At least two steps, the second on the side the values are.
  if (above + below < 2) {
    if (top > 0) above = 2 - below;
    else below = 2 - above;
  }
  return {
    min: -below * step,
    max: above * step,
    step,
    ticks: Array.from({ length: above + below + 1 }, (_, i) => (i - below) * step),
  };
}

/** Hours a bar stands for, so no more than MAX_BARS bars draw `hours` hours. */
export function hoursPerBar(hours: number): number {
  return Math.max(1, Math.ceil(hours / MAX_BARS));
}

/**
 * The times at the chart's foot, by bar: the first ("Now", when it is this
 * hour) and the last (the buses) always; then `marks` (where the heaviest
 * snow ends, when the snow starts), and every third hour (or sixth, or
 * ninth, a bar standing for more), each only where its words keep clear of
 * those placed on the plot (the narrowest, unless `plot` says), and none
 * under a `quiet` bar. Each is the school's time, with its zone where the
 * viewer's clock differs, as the chart's words are; each starts at its bar's
 * left edge, and the last ends where the plot does.
 */
export function chartTimes(input: {
  readonly instants: readonly Date[];
  readonly step: number;
  readonly marks: readonly number[];
  readonly quiet?: readonly number[];
  readonly isNow: boolean;
  readonly zones: Zones;
  /** The plot's width, in pixels: the narrowest's when not given. */
  readonly plot?: number;
  /** Centre each time under its bar where the bar is wider than its words (the night chart). */
  readonly centre?: boolean;
}): TimeView[] {
  const { instants, step, marks, isNow, zones } = input;
  const centre = input.centre ?? false;
  const quiet = input.quiet ?? [];
  const plot = input.plot ?? NARROWEST_PLOT_PX;
  const count = instants.length;
  const last = count - 1;
  const slot = plot / count;
  const label = (at: number): string =>
    at === 0 && isNow ? chanceCopy.now : chanceFormat.clock(instants[at] ?? new Date(NaN), zones);
  const wide = (at: number): number =>
    label(at) === chanceFormat.shortTime(instants[at] ?? new Date(NaN), zones.school) ||
    label(at) === chanceCopy.now
      ? TIME_LABEL_PX
      : TIME_LABEL_PX + ZONE_LABEL_PX;
  const centred = (at: number): boolean => centre && BAR_SHARE * slot >= wide(at);
  const box = (at: number): [number, number] => {
    if (centred(at)) {
      const middle = (at + BAR_SHARE / 2) * slot;
      return [middle - wide(at) / 2, middle + wide(at) / 2];
    }
    return at === last ? [plot - wide(at), plot] : [at * slot, at * slot + wide(at)];
  };
  const wanted: number[] = [0, last, ...marks];
  instants.forEach((instant, at) => {
    if (at > 0 && at < last && localHour(instant, zones.school) % (3 * step) === 0) {
      wanted.push(at);
    }
  });
  const placed: number[] = [];
  for (const at of wanted) {
    if (at < 0 || at >= count || placed.includes(at)) continue;
    if (at > 0 && at < last && quiet.includes(at)) continue;
    const [left, right] = box(at);
    const clear = placed.every((other) => {
      const [l, r] = box(other);
      return right + TIME_GAP_PX <= l || r + TIME_GAP_PX <= left;
    });
    if (clear) placed.push(at);
  }
  return placed
    .sort((a, b) => a - b)
    .map((at) => ({
      at,
      label: label(at),
      end: at === last,
      ...(centred(at) ? { centred: true } : {}),
    }));
}

/**
 * The night hour by hour, from this hour to the bus hour: bars on a scale (a
 * bar an hour, or one for every 2 or 3 on a long night, back from the bus
 * hour), the lit hours, the times at its foot, the usual announcement's
 * dashed line and the bus hour's, with its range, and the key to them. Null
 * when there is no series, or fewer than two of its hours are still to come.
 */
export function chartView(detail: ForecastDetail, now: Date, zones: Zones): ChartView | null {
  const { hours, busesAt, announcesAt } = detail;
  if (detail.night !== null) {
    // The blend's chart or none: never the forecaster's hours in its place once it stops
    // showing, so one night never shows two charts from two forecasts (spec 4.8; critic r3 S3).
    return nightShows(detail.night, now) ? nightView(detail.night, announcesAt, now, zones) : null;
  }
  if (hours === null || busesAt === null) return null;
  const zone = zones.school;
  // From this hour on: the hours gone by are not the night ahead.
  const gone = Math.max(0, Math.floor((now.getTime() - hours.start.getTime()) / HOUR_MS));
  const series = hours.values.slice(gone);
  if (series.length < 2) return null;
  const start = new Date(hours.start.getTime() + gone * HOUR_MS);
  const step = hoursPerBar(series.length);
  const count = Math.floor((series.length - 1) / step) + 1;
  /** The series' hour bar `at` draws: every step-th, back from the bus hour. */
  const hourOf = (at: number): number => series.length - 1 - (count - 1 - at) * step;
  const values = Array.from({ length: count }, (_, at) => series[hourOf(at)] ?? 0);
  const last = values.at(-1) ?? 0;
  const scale = chartScale(hours.kind, series, hours.range?.high ?? null);
  const plot = TICK_PX * (scale.ticks.length - 1);
  const y = (value: number): number =>
    ((Math.min(scale.max, Math.max(scale.min, value)) - scale.min) / (scale.max - scale.min)) *
    plot;
  const zero = y(0);
  const snow = hours.kind === 'snow_total';
  const instants = values.map((_, at) => new Date(start.getTime() + hourOf(at) * HOUR_MS));
  // Value i grew in the hour before it, so the heaviest snow falls from first - 1 to last.
  const heavy =
    snow && hours.heavy !== null
      ? {
          first: hours.heavy.first - gone,
          last: hours.heavy.last - gone,
          from: new Date(hours.start.getTime() + (hours.heavy.first - 1) * HOUR_MS),
          to: new Date(hours.start.getTime() + hours.heavy.last * HOUR_MS),
        }
      : null;
  // A bar is lit where its own hours of snowfall are among the heaviest.
  const lit = (at: number): boolean => {
    if (!snow) return at === count - 1;
    if (heavy === null) return false;
    const from = at === 0 ? 0 : hourOf(at - 1) + 1;
    return Math.max(from, heavy.first) <= Math.min(hourOf(at), heavy.last);
  };
  // Each bar exactly its value: a trace is a sliver, no snow is no bar.
  const bars = values.map((value, at): BarView => {
    const end = y(value);
    return {
      bottom: Math.min(zero, end),
      height: Math.abs(end - zero),
      lit: lit(at),
      below: value < 0,
    };
  });
  const litBars = bars.map((bar, at) => (bar.lit ? at : -1)).filter((at) => at >= 0);
  const firstSnow = snow ? values.findIndex((value) => value > 0) : -1;
  // Only the heaviest snow's end gets a time; any other under it would contradict the key.
  const marks: number[] = [];
  const lastLit = litBars.at(-1);
  if (
    heavy !== null &&
    lastLit !== undefined &&
    instants[lastLit]?.getTime() === heavy.to.getTime()
  ) {
    marks.push(lastLit);
  }
  const quiet = litBars.filter((at) => snow && !marks.includes(at));
  if (heavy !== null && litBars.length > 0) {
    quiet.push(instants.findIndex((instant) => instant.getTime() === heavy.from.getTime()));
  }
  const timesAt = (plotPx: number): TimeView[] =>
    chartTimes({
      instants,
      step,
      marks: firstSnow > 0 ? [...marks, firstSnow] : marks,
      quiet,
      isNow: hourOf(0) === 0 && now >= start && now.getTime() < start.getTime() + HOUR_MS,
      zones,
      plot: plotPx,
    });
  const times = timesAt(NARROWEST_PLOT_PX);
  const wider: { plot: number; times: TimeView[] }[] = [];
  for (const plotPx of WIDER_PLOTS_PX) {
    const more = timesAt(plotPx);
    if (more.length > (wider[0]?.times ?? times).length)
      wider.unshift({ plot: plotPx, times: more });
  }
  // The announcement's line, where it falls within the night drawn.
  let announces: number | null = null;
  if (announcesAt !== null) {
    const bar = ((announcesAt.getTime() - start.getTime()) / HOUR_MS - hourOf(0)) / step;
    if (bar >= 0 && bar <= count - 1) announces = bar;
  }
  const key: { at: number; row: KeyRowView }[] = [];
  if (heavy !== null && litBars.length > 0) {
    key.push({
      at: heavy.from.getTime(),
      row: { mark: 'heavy', text: chanceFormat.heaviestKey(heavy.from, heavy.to, zones) },
    });
  }
  if (announcesAt !== null && announces !== null) {
    key.push({
      at: announcesAt.getTime(),
      row: {
        mark: 'announces',
        text: chanceFormat.announcesKey(announcesAt, zones),
        at: announcesAt,
        widest: chanceFormat.announcesWidest(announcesAt, zones),
      },
    });
  }
  key.sort((a, b) => a.at - b.at);
  const value =
    hours.range !== null
      ? chanceFormat.inches(hours.range.low, hours.range.high)
      : snow
        ? chanceFormat.inches(last)
        : chanceFormat.degrees(last);
  const answer = chanceFormat.busesKey(value, busesAt, zones);
  const evening = localHour(start, zone) >= 17;
  return {
    kind: hours.kind,
    title: snow ? chanceCopy.snowTitle : evening ? chanceCopy.coldTonight : chanceCopy.coldTitle,
    summary: chanceFormat.chartSummary(
      hours.kind,
      busesAt,
      hours.range?.low ?? last,
      hours.range?.high ?? last,
      zones,
    ),
    plot,
    zero,
    step,
    bars,
    times,
    wider,
    announces,
    endTop: hours.range !== null ? y(hours.range.high) : Math.max(y(last), zero),
    range:
      hours.range === null
        ? null
        : { bottom: y(hours.range.low), height: y(hours.range.high) - y(hours.range.low) },
    key: [
      ...key.map((item) => item.row),
      {
        mark: 'end',
        ...answer,
        glyph: hours.range !== null ? 'range' : bars.at(-1)?.lit === true ? 'bar' : 'line',
      },
    ],
    night: false,
    until: null,
  };
}

/**
 * The night chart's foot rule for its heaviest span (bars first + 1 to last lit, the key's hours
 * from instant first to instant last): the span's end is the one time it asks for; every lit bar
 * but the last, and the gray bar where the span starts (when it is not Start), stay unlabelled.
 */
export function nightMarks(heavy: { readonly first: number; readonly last: number } | null): {
  marks: number[];
  quiet: number[];
} {
  if (heavy === null) return { marks: [], quiet: [] };
  const quiet: number[] = [];
  if (heavy.first > 0) quiet.push(heavy.first);
  for (let at = heavy.first + 1; at < heavy.last; at++) quiet.push(at);
  return { marks: [heavy.last], quiet };
}

/**
 * The night chart (option (iv), data/night.ts): a bar an hour from Start, the first empty and
 * labelled by its clock time (never "Now"), each after it the least new snow at any public
 * school by that hour's end; the heaviest span's bars lit; the range at the last bar; the usual
 * announcement's dashed line only where it falls within [max(Start, now - 3 h), End] (the
 * timeline's own grace, so the same fact is never shown or hidden by where it would land); the
 * times at the foot: Start and End always, the span's end and every third hour where they keep
 * clear, none under the span's other bars (nightMarks). The forecast's time is never shown
 * (the owner's ruling, Nov 1).
 */
function nightView(
  night: NightDetail,
  announcesAt: Date | null,
  now: Date,
  zones: Zones,
): ChartView {
  const { instants, least, range, heavy, start, end } = night;
  const values = [0, ...least];
  const scale = chartScale('snow_total', values, range.high);
  const plot = TICK_PX * (scale.ticks.length - 1);
  const y = (value: number): number =>
    ((Math.min(scale.max, Math.max(scale.min, value)) - scale.min) / (scale.max - scale.min)) *
    plot;
  const zero = y(0);
  const lit = (at: number): boolean => heavy !== null && at > heavy.first && at <= heavy.last;
  const bars = values.map((value, at): BarView => ({
    bottom: zero,
    height: y(value) - zero,
    lit: lit(at),
    below: false,
  }));
  // Only the heaviest span's end gets a time, as on the forecast's chart (4300322): a time under
  // the gray bar where the span starts, or under a lit bar but the last, would contradict the
  // key's hours. Start and End keep theirs (chartTimes labels the first and last bar always).
  const { marks, quiet } = nightMarks(heavy);
  const timesAt = (plotPx: number): TimeView[] =>
    chartTimes({
      instants,
      step: 1,
      marks,
      quiet,
      isNow: false,
      zones,
      plot: plotPx,
      centre: true,
    });
  const times = timesAt(NARROWEST_PLOT_PX);
  const wider: { plot: number; times: TimeView[] }[] = [];
  for (const plotPx of WIDER_PLOTS_PX) {
    const more = timesAt(plotPx);
    if (more.length > (wider[0]?.times ?? times).length)
      wider.unshift({ plot: plotPx, times: more });
  }
  // In bars (an hour each) from Start, where it falls within the night drawn and its grace.
  let announces: number | null = null;
  if (announcesAt !== null) {
    const from = Math.max(start.getTime(), now.getTime() - ANNOUNCE_GRACE_MS);
    if (announcesAt.getTime() >= from && announcesAt <= end) {
      announces = (announcesAt.getTime() - start.getTime()) / HOUR_MS;
    }
  }
  const key: { at: number; row: KeyRowView }[] = [];
  if (heavy !== null) {
    key.push({
      at: heavy.from.getTime(),
      row: { mark: 'heavy', text: chanceFormat.heaviestKey(heavy.from, heavy.to, zones) },
    });
  }
  if (announcesAt !== null && announces !== null) {
    key.push({
      at: announcesAt.getTime(),
      row: {
        mark: 'announces',
        text: chanceFormat.announcesKey(announcesAt, zones),
        at: announcesAt,
        widest: chanceFormat.announcesWidest(announcesAt, zones),
      },
    });
  }
  key.sort((a, b) => a.at - b.at);
  return {
    kind: 'snow_total',
    title: chanceCopy.newSnowTitle,
    summary: chanceFormat.nightSummary({ start, end }, range.low, range.high, zones),
    plot,
    zero,
    step: 1,
    bars,
    times,
    wider,
    announces,
    endTop: y(range.high),
    range: { bottom: y(range.low), height: y(range.high) - y(range.low) },
    key: [
      ...key.map((item) => item.row),
      {
        mark: 'end',
        ...chanceFormat.endKey(chanceFormat.inches(range.low, range.high), end, zones),
        glyph: 'range',
      },
    ],
    night: true,
    until: nightUntil(night),
  };
}

// How the chance adds up ------------------------------------------------------------------

/** The record's count, for the sentence that cites it; null when it is not a record of storms. */
export function recordCount(record: RecordDetail | null): RecordCount | null {
  const inches = record?.inches ?? null;
  if (record === null || inches === null) return null;
  const closed = record.days.filter((past) => past.status === 0 || past.status === 2).length;
  const remote = record.days.filter((past) => past.status === 2).length;
  return { closed, remote, days: record.days.length, inches };
}

/** What the chart and the timeline already say, which the sum's reasons then only name. */
export interface Said {
  /** The chart's answer at the bus hour: how much snow, low to high; or how cold it feels. */
  readonly snow: { readonly low: number; readonly high: number } | null;
  readonly cold: number | null;
  /** The chart's key says the heaviest snow's hours. */
  readonly heavy: boolean;
  /** The districts next door the timeline lists, each with what it posted. */
  readonly neighbors: readonly { readonly district: number; readonly status: StatusKey }[];
  /** How the districts with a school listed stand, the live file's word on each. */
  readonly stood: readonly Standing[];
  /** When the snow stopped, where the timeline says so. */
  readonly stopped: readonly Date[];
  /** The chart's answer says the bus hour. */
  readonly buses: boolean;
  /**
   * A night chart shows (data/night.ts): the snow reason states no amount, so the panel never
   * gives the night's snow twice, from two forecasts (owner decision O6).
   */
  readonly night?: boolean;
}

export const NOTHING_SAID: Said = Object.freeze({
  snow: null,
  cold: null,
  heavy: false,
  neighbors: [],
  stood: [],
  stopped: [],
  buses: false,
});

/** Two measures the same as the section words them: in tenths. */
function same(a: number, b: number): boolean {
  return Math.round(a * 10) === Math.round(b * 10);
}

/**
 * The UTC hour on the school day where the forecast's snow and ice window ends (the last of
 * the 6-hour periods the pipeline counts: pipeline/snowlight/predict/ndfd.py
 * WINDOW_END_HOURS, which a pipeline test holds to this number).
 */
export const FORECAST_WINDOW_END_UTC_HOUR = 18;

/** The outlook's record (S7-F): 5 AM on the school day, what the district woke up to. */
const OUTLOOK_RECORD_HOUR = 5;
/** The hour a forecast's feel is read at: 7 AM on the school day. */
const OUTLOOK_BUS_HOUR = 7;

/** Where the forecast's window ends on a school day: 18:00 UTC that day. */
function windowEnd(day: LocalDate): Date {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date, FORECAST_WINDOW_END_UTC_HOUR));
}

/** A reason as copy.ts words it: its numbers, and what its sentence needs from the rest. */
function reasonInput(
  reason: ReasonDetail,
  detail: ForecastDetail,
  day: LocalDate,
  nameOf: NameOf,
  said: Said,
  place: { readonly timeZone: string; readonly state: string | null },
): ReasonInput | null {
  switch (reason.kind) {
    case 'outlook':
      return {
        ...reason,
        state: place.state,
        day,
        record: atLocalHour(day, OUTLOOK_RECORD_HOUR, place.timeZone),
        busTime: atLocalHour(day, OUTLOOK_BUS_HOUR, place.timeZone),
      };
    case 'snow_total':
      if (said.night === true && reason.against === 'none') {
        // The chart states the amount, and a line with no comparison is its amount alone: two
        // forecasts' amounts are never said side by side, so the sum is not said.
        return null;
      }
      if (said.night === true) {
        // The night chart states the amount: the reason says its comparison alone, never its
        // forecast's time or day ("The forecast has more snow by 1 PM than most storms.").
        return {
          ...reason,
          low: null,
          high: null,
          overnight: false,
          until: reason.at === null ? null : windowEnd(day),
          record: detail.record?.proves === 'snow_total' ? recordCount(detail.record) : null,
          said: false,
        };
      }
      return {
        ...reason,
        until: reason.at === null ? null : windowEnd(day),
        record: detail.record?.proves === 'snow_total' ? recordCount(detail.record) : null,
        // A line with no amount names the comparison alone, whatever the chart says.
        said:
          said.snow !== null &&
          reason.low !== null &&
          reason.high !== null &&
          same(said.snow.low, reason.low) &&
          same(said.snow.high, reason.high),
      };
    case 'record': {
      const count = detail.record?.proves === 'record' ? recordCount(detail.record) : null;
      return count === null ? null : { kind: 'record', points: reason.points, record: count };
    }
    case 'neighbors': {
      const found = reason.districts.map(nameOf);
      const status = STATUS_KEYS[reason.status];
      if (status === undefined) return null;
      return {
        kind: 'neighbors',
        points: reason.points,
        names: found.every((name): name is string => name !== null) ? found : null,
        count: reason.districts.length,
        status,
        // Only where the timeline lists every one of them, as having done what the reason says.
        said: reason.districts.every((district) =>
          said.neighbors.some((listed) => listed.district === district && listed.status === status),
        ),
        otherwise: reason.districts.some((district) =>
          said.stood.some((one) => one.district === district && one.status !== status),
        ),
      };
    }
    case 'timing':
      return { ...reason, buses: detail.busesAt, said: said.heavy };
    case 'snow_hours':
      return { ...reason, buses: detail.busesAt };
    case 'wind_chill':
      return {
        ...reason,
        said:
          said.cold !== null &&
          reason.feelsLike !== null &&
          Math.round(said.cold) === Math.round(reason.feelsLike),
      };
    case 'cold':
      return {
        ...reason,
        day,
        said: said.cold !== null && Math.round(said.cold) === Math.round(reason.feelsLike),
      };
    case 'sun':
      return { ...reason, day };
    case 'snow_stops':
      return {
        ...reason,
        buses: detail.busesAt,
        day,
        said: said.stopped.some((at) => at.getTime() === reason.at.getTime()),
        busesSaid: said.buses,
      };
    case 'ice':
      // The ice falls by the window's end ("by 1 PM"), as a snow line's amount does.
      return { ...reason, until: reason.at === null ? null : windowEnd(day) };
    case 'icy_roads':
    case 'said_open':
      return reason;
    case 'trial':
      return {
        kind: 'trial',
        points: reason.points,
        state: STATE_NAME.get(reason.state) ?? null,
        days: reason.days,
      };
  }
}

/** Each state's name by its two capitals (the test step names the district's state). */
const STATE_NAME: ReadonlyMap<string, string> = new Map(STATES);

/** Whether a day is today on the school's clock (the why says "today’s" only then). */
function isToday(day: LocalDate, now: Date, timeZone: string): boolean {
  try {
    return format.localDay(now, timeZone) === day;
  } catch {
    return false;
  }
}

/**
 * How the chance adds up, or null. Null unless the base and every reason's
 * points add up to the headline exactly and every reason can be said. The
 * file never gives a certainty (0.01 to 0.99), so the sum always has whole
 * points to show, 1% and 99% too. A reason whose numbers the chart or the
 * timeline gives (`said`) only names itself.
 */
export function whyView(input: {
  readonly detail: ForecastDetail;
  readonly chance: number;
  readonly day: LocalDate;
  readonly district: string;
  readonly nameOf: NameOf;
  readonly now: Date;
  readonly zones: Zones;
  readonly said?: Said;
  /** The district's state ("KS"), for an outlook's share across its districts. */
  readonly state?: string | null;
  /** The standing file and whose it is (WHY-PLAIN): the habit box and the full rows. */
  readonly steps?: StepsSource | null;
}): WhyView | null {
  const { detail, chance, day, district, nameOf, now, zones } = input;
  const state = input.state ?? null;
  const said = input.said ?? NOTHING_SAID;
  const why = detail.why;
  const percent = Math.round(chance * 100);
  if (why === null || percent < 1 || percent > 99) return null;
  const parts = [why.base.points, ...why.reasons.map((reason) => reason.points)];
  if (!parts.every((part) => Number.isInteger(part))) return null;
  if (parts.reduce((sum, part) => sum + part, 0) !== percent) return null;
  // Each line in plain words, for the lines the plain rows do not word themselves.
  const lines: (string | null)[] = [];
  const helps: (string | undefined)[] = [];
  for (const reason of why.reasons) {
    try {
      const words = reasonInput(reason, detail, day, nameOf, said, {
        timeZone: zones.school,
        state,
      });
      lines.push(words === null ? null : chanceFormat.plain.line(words, district, now, zones));
      helps.push(
        words?.kind === 'outlook' ? chanceFormat.plain.outlookHelp(words, zones) : undefined,
      );
    } catch {
      lines.push(null);
      helps.push(undefined);
    }
  }
  return stepsView({
    detail,
    chance,
    day,
    district,
    zones,
    source: input.steps ?? null,
    lines,
    helps,
    today: isToday(day, now, zones.school),
    now,
    seven: atLocalHour(day, OUTLOOK_BUS_HOUR, zones.school),
  });
}

// The section -----------------------------------------------------------------------------

/**
 * The chance section, or null when there is no chance to give: no forecast
 * for a day that is not decided or under way. Each part is null (or empty)
 * where the files do not give it; the headline shows whenever the chance
 * itself is known.
 */
export function chanceView(input: ChanceInput): ChanceView | null {
  const { outlook, decided, status, district, state, closings, names, now, timeZone } = input;
  if (outlook === null) return null;
  const forecast = headlineDay(outlook, decided, now);
  if (forecast === null) return null;
  const { day, noSchool } = forecast;
  const zones: Zones = { school: outlook.timeZone, viewer: timeZone };
  const detail = forecast.detail ?? NO_DETAIL;
  const neighbors = outlook.neighbors ?? [];
  const reasons = detail.why?.reasons ?? [];
  const named = [
    ...neighbors,
    ...reasons.flatMap((reason) => (reason.kind === 'neighbors' ? reason.districts : [])),
  ];
  const nameOf = toldApart(names, district, state, named);
  let number: string;
  let meaning: string;
  try {
    number = chanceFormat.chanceNumber(noSchool);
    meaning = chanceFormat.chanceOn(day);
  } catch {
    return null;
  }
  let chart: ChartView | null;
  try {
    chart = chartView(detail, now, zones);
  } catch {
    chart = null;
  }

  /** The timeline, the sum and the announcement's words, with `shown` the chart beside them. */
  const partsWith = (shown: ChartView | null): ChartParts => {
    // The usual announcement is said once: on the chart where it falls in the night drawn.
    const announcement = shown?.key.find((row) => row.mark === 'announces');
    let moments: MomentView[];
    let listed: Said['neighbors'] = [];
    let stood: Standing[] = [];
    let stopped: Date[] = [];
    try {
      stood = standings(closings, day, named, names, now);
      const posts = neighborPosts(stood, neighbors);
      moments = momentsOf(detail, posts, nameOf, {
        day,
        district,
        now,
        zones,
        announces: announcement === undefined,
      });
      listed = posts.filter((post) => nameOf(post.district) !== null);
      stopped = detail.events.flatMap((event) =>
        event.kind === 'snow_stopped' && event.at <= now ? [event.at] : [],
      );
    } catch {
      moments = [];
    }
    const answer = detail.hours?.values.at(-1) ?? null;
    const night = shown?.night === true ? detail.night : null;
    const said: Said = {
      snow:
        night !== null
          ? { low: night.range.low, high: night.range.high }
          : shown?.kind === 'snow_total' && answer !== null
            ? (detail.hours?.range ?? { low: answer, high: answer })
            : null,
      cold: shown?.kind === 'wind_chill' ? answer : null,
      // A night chart's key names the blend's hours, never a forecaster's timing reason's
      // (critic r3 S4): that line always states its own hours.
      heavy: night === null && (shown?.key.some((row) => row.mark === 'heavy') ?? false),
      neighbors: listed,
      stood,
      stopped,
      // A night chart ends at 7 AM, never at the buses: the "snow stops" words never claim them.
      buses: shown !== null && night === null,
      night: night !== null,
    };
    return {
      moments,
      why: whyView({
        detail,
        chance: noSchool,
        day,
        district,
        nameOf,
        now,
        zones,
        said,
        state,
        steps: input.steps ?? null,
      }),
      announces: (clock) => {
        if (announcement?.mark !== 'announces') return null;
        try {
          return chanceFormat.announcesKey(announcement.at, zones, clock);
        } catch {
          return announcement.text;
        }
      },
    };
  };
  const parts = partsWith(chart);
  const moved = movedView(noSchool, detail.previous, now, zones);
  let delay: string | null = null;
  if (Math.round(forecast.delay * 100) >= 1) {
    try {
      delay = chanceFormat.delayInstead(forecast.delay);
    } catch {
      delay = null;
    }
  }
  return {
    status,
    day,
    number,
    meaning,
    moved,
    moments: parts.moments,
    chart,
    why: parts.why,
    delay,
    countdown: (at, clock) => {
      try {
        return chanceFormat.countdown(at, clock, outlook.timeZone);
      } catch {
        return null;
      }
    },
    announces: parts.announces,
    bare: chart === null ? null : partsWith(null),
  };
}

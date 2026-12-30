/**
 * The chance section's sentences (ui/ChanceSection.svelte): the part of
 * src/copy.ts that loads with the school panel rather than with the page, so
 * the first paint carries none of it. The same rules hold here as there: every
 * word the section shows is written in this file or in copy.ts (its fixed words
 * are chanceCopy), in the house style, and `npm run lint:copy` reads both as
 * the site's copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * The predictions file sends kinds and numbers, never words
 * (pipeline/snowlight/schemas/predictions.py): each sentence here is written
 * from them, and a forecast is said as the forecast's claim ("The forecast has
 * the snow ending by 6 AM"), never hedged. Every time is the school's wall
 * clock, in its district's time zone, with the zone's short name after it where
 * the viewer's clock differs ("7 AM CT"): one zone in every sentence.
 */

import { copy } from './copy.ts';
import { format } from './copy-format.ts';
import type { StatusKey } from './copy.ts';
import { schoolDayBefore } from './data/school-calendar.ts';
import { STATES } from './search/states.ts';
import type { CountedWeather as SchemaWeather, WatchKind } from './types/generated/index.ts';

const { checkInstant, checkKey, clockText, dateTimeFormat, localDay, parseLocalDate, part } =
  format;

/** Recursively freezes an object graph so no string can be changed at runtime. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/**
 * chanceCopy.waitLine, on its own: a school page's small script (pages/live-entry.ts) says it, and
 * `waiting` below, and would carry every word of this file with either of its objects.
 */
export const WAIT_LINE = 'The chance of no school shows up here the day before each school day.';

/**
 * The section's fixed words. Its sentences, which carry live values, are the
 * functions of chanceFormat below.
 */
export const chanceCopy = /* @__PURE__ */ deepFreeze({
  /** Before the weekday: "Chance of no school Tuesday". */
  noSchool: 'Chance of no school',
  /** The chart's titles. */
  snowTitle: 'Snow on the ground, hour by hour',
  /** The night chart's title (data/night.ts): new snow, never depth. */
  newSnowTitle: 'New snow, hour by hour',
  coldTonight: 'How cold it will feel tonight',
  coldTitle: 'How cold it will feel, hour by hour',
  /** The chart's first hour, when that hour is this one. */
  now: 'Now',
  /** The chart's key: "Usually announces 5:30 AM", "Heaviest snow 2 to 5 AM". */
  usuallyAnnounces: 'Usually announces',
  heaviest: 'Heaviest snow',
  /** The why's one fold (WHY-PLAIN): the parts of a row that joins more than one. */
  fold: 'See each part',
  /**
   * In the chance's place in the school, district and area panels, where the file holds no
   * school day ahead yet (app/chance.ts waitsForNextDay) and its days are not the ones the
   * calendar gives, so no day can be named. chanceFormat.waiting says it with the day.
   */
  waitLine: WAIT_LINE,
});

const NBSP = ' ';
let weekdayFormat: Intl.DateTimeFormat | undefined;
const MS_PER_DAY = 86_400_000;

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** A true minus, the one on the site, so a take-away and a cold both line up: "−3", "−8 F". */
const MINUS = '−';
/** The shares a rate is said as, besides "1 in N", the easiest to read first. */
const SHARES: readonly (readonly [some: number, of: number])[] = [
  [1, 2],
  [1, 3],
  [2, 3],
  [1, 4],
  [3, 4],
  [1, 5],
  [2, 5],
  [3, 5],
  [4, 5],
  [1, 10],
  [3, 10],
  [7, 10],
  [9, 10],
  [19, 20],
  [49, 50],
  [99, 100],
];

/**
 * The weather alerts a district's base chance is counted over, with its article: the
 * sentence counts the recorded days under one, never all the alerts the weather service
 * issues (the archive holds lists mostly from the storm days it captured). A day "with" an
 * alert is one whose weather class was that alert's: the strongest class that, with stronger
 * ones, covered half the district's schools by the morning (docs/predict.md).
 */
const ALERT_DAYS = {
  winter_storm_warning: 'a winter storm warning',
  winter_weather_advisory: 'a winter weather advisory',
  ice_storm_warning: 'an ice storm warning',
  blizzard_warning: 'a blizzard warning',
  extreme_cold_warning: 'an extreme cold warning',
} as const;

export type AlertKind = keyof typeof ALERT_DAYS;

/**
 * The weather of a class with alerts but no one alert kind, as its days are named: "recorded
 * winter advisory days" (winter weather, freezing rain and lake effect snow advisories).
 */
const WEATHER_DAYS = {
  advisory: 'winter advisory',
  cold: 'cold warning',
  lake_snow: 'lake effect snow warning',
  tropical: 'hurricane or tropical storm warning',
} as const satisfies Record<SchemaWeather, string>;

/** Every weather the contract names, and only those (checked by `satisfies` above). */
export type CountedWeather = keyof typeof WEATHER_DAYS;

/**
 * A storm class's alerts, as a standing sentence counts them: "Methow Valley gets more winter
 * advisories than most." The warning class (winter storm, ice storm, blizzard, lake effect
 * snow, hurricane or tropical storm warnings) is one class, named by the storms it warns of,
 * never by amounts ("more snow" is not the claim), and from the district's own history: winter
 * storm warnings where it has had no hurricane or tropical storm warning day (or the file does
 * not say), storm warnings where it has (:data:`TROPICAL_WARNINGS`). Never a tropical storm for
 * a district that has had none.
 */
const CLASS_ALERTS = {
  advisory: 'winter advisories',
  cold: 'cold warnings',
  warning: 'winter storm warnings',
} as const;

/** The warning class of a district that has had hurricane or tropical storm warning days too. */
const TROPICAL_WARNINGS = 'storm warnings';

type StormClass = keyof typeof CLASS_ALERTS;

/** The storm class of each alert a class base can name its day by. */
const CLASS_OF_ALERT = {
  winter_storm_warning: 'warning',
  winter_weather_advisory: 'advisory',
  ice_storm_warning: 'warning',
  blizzard_warning: 'warning',
  extreme_cold_warning: 'cold',
} as const satisfies Record<AlertKind, StormClass>;

/** The storm class of each weather a class base can name its day by. */
const CLASS_OF_WEATHER = {
  advisory: 'advisory',
  cold: 'cold',
  lake_snow: 'warning',
  tropical: 'warning',
} as const satisfies Record<CountedWeather, StormClass>;

/**
 * A level as a share of days, true to the whole percent with no hedge, by the record's own rule
 * (:func:`shareOf`): "1 in 14", "half of", else "more than 2 in 5" (the plain shares only: no
 * twentieths but 19 in 20).
 */
function levelShare(percent: number): string {
  const { some, of, more } = shareOf(percent);
  const share = some === 1 && of === 2 ? 'half of' : `${String(some)} in ${String(of)}`;
  return more ? `more than ${share}` : share;
}

/**
 * A level as a share said against the usual level, its bound pointing the sentence's own way:
 * exact where a plain share is true to the whole percent; else, for a smaller share, "under"
 * the smallest plain share over it ("a smaller share of them: under 2 in 5" for 34 to 39), and
 * for a larger one "more than" the largest under it. ``null``: no plain share bounds it that way.
 */
function standingShare(percent: number, smaller: boolean): string | null {
  const said = (some: number, of: number): string =>
    some === 1 && of === 2 ? 'half' : `${String(some)} in ${String(of)}`;
  const found = shareOf(percent);
  if (!found.more) return said(found.some, found.of);
  if (!smaller) return `more than ${said(found.some, found.of)}`;
  let above: readonly [number, number] | null = null;
  for (const share of [...SHARES, ...Array.from({ length: 99 }, (_, n) => [1, n + 2] as const)]) {
    const [some, of] = share;
    if ((some * 100) / of >= percent + 0.5 && (above === null || some / of < above[0] / above[1])) {
      above = share;
    }
  }
  return above === null ? null : `under ${said(above[0], above[1])}`;
}

/** The districts a pooled base counts, as the start of its sentence, around the district's name. */
const POOLS = {
  nearby: (district: string) => `Districts near ${district}`,
  county: (district: string) => `Districts in ${district}’s county`,
  state: (district: string) => `Districts in ${district}’s state`,
  region: (district: string) => `Districts in ${district}’s region`,
  nation: () => 'Districts across the country',
} as const;

/** The states whose own school records count the day after a winter closing, by code. */
const RECORD_STATE_NAMES = { MO: 'Missouri' } as const;

/** A state whose own school records count the day after a winter closing. */
export type RecordState = keyof typeof RECORD_STATE_NAMES;

/** The days of an alert class a state's record counts, as a sentence names them. */
const RECORD_DAYS = {
  winter_storm_warning: 'winter storm warning days',
  advisory: 'winter advisory days',
  cold: 'cold warning days',
} as const;

/** The alert a state record's alert day names, and the weather of a class that mixes codes. */
export type RecordAlert = 'winter_storm_warning';
export type RecordWeather = 'advisory' | 'cold';
/** The alerts whose days start no lower than a state record's advisory days (the class order). */
export type FloorAlert = 'ice_storm_warning' | 'blizzard_warning';

/** What was out over the days off before a first school day back (a `days_off` base). */
export type DaysOffStorm = 'advisory' | 'winter_storm_warning' | FloorAlert;

function recordName(state: RecordState): string {
  return RECORD_STATE_NAMES[checkKey(RECORD_STATE_NAMES, state, 'state')];
}

/** A state by its code, "Ohio". */
function stateSaid(state: string): string {
  const named = STATES.find(([code]) => code === state)?.[1];
  if (named === undefined) throw new RangeError(`copy: no state ${state}`);
  return named;
}

/** Whether a state's days of a kind close more or fewer schools than in most states, or as many. */
export type LevelSide = 'more' | 'fewer' | 'same';
const LEVEL_SAID = {
  more: 'more schools than in most states',
  fewer: 'fewer schools than in most states',
  same: 'about as many schools as in most states',
} as const satisfies Record<LevelSide, string>;

function recordDays(named: RecordAlert | RecordWeather): string {
  return RECORD_DAYS[checkKey(RECORD_DAYS, named, 'alert')];
}

/** The private schools a private school's pooled base counts (contract C3), around its name. */
const PRIVATE_POOLS = {
  nearby: (school: string) => `Private schools near ${school}`,
  county: (school: string) => `Private schools in ${school}’s county`,
  state: (school: string) => `Private schools in ${school}’s state`,
  region: (school: string) => `Private schools in ${school}’s region`,
  nation: () => 'Private schools across the country',
} as const satisfies Record<keyof typeof POOLS, (school: string) => string>;

/** A status a district posted, as the chance section words it. */
export type PostedKey = StatusKey;

/**
 * Where the section's times are said: the school's time zone, and the
 * viewer's, for the school's zone name after a time when their clocks differ.
 */
export interface Zones {
  readonly school: string;
  readonly viewer: string;
}

/**
 * The base of the sum: where the chance starts for a district. `borrowed`: the day's own
 * weather (or the day after a snow day) has too few recorded days, so the chance is counted
 * over the recorded days with `alert`, or with no alert over the recorded days like this that
 * did not follow a recorded snow day (the day before has no recorded closing, which is all the
 * labels can say of it), and the sentence says which. `live`: the days counted are the days
 * the live pipeline read (complete daily reads), not the archive's recorded days, and the
 * sentence says "days we read live" where it would say "recorded days".
 */
export type BaseInput =
  | {
      readonly kind: 'alert';
      readonly points: number;
      readonly alert: AlertKind;
      readonly borrowed: boolean;
      readonly live: boolean;
    }
  | { readonly kind: 'day_after'; readonly points: number; readonly live: boolean }
  | {
      readonly kind: 'similar_days';
      readonly points: number;
      /** The weather the days are named by ("winter advisory days"); null: "days like this". */
      readonly weather?: CountedWeather | null;
      readonly borrowed: boolean;
      readonly live: boolean;
    }
  | {
      readonly kind: 'pooled';
      readonly points: number;
      readonly scope: keyof typeof POOLS;
      readonly alert: AlertKind | null;
      /** With no alert, the weather the days are named by; null: "days like this". */
      readonly weather?: CountedWeather | null;
      readonly borrowed: boolean;
      readonly live: boolean;
      /** Whose recorded days: districts' (the default), or private schools' only. */
      readonly of?: 'districts' | 'private_schools';
    }
  | {
      /**
       * Counted over this state's own school records: the day after a winter closing, or with
       * an alert or a weather a day of that alert class (`after`: right after a day with no
       * school).
       */
      readonly kind: 'state_record';
      readonly points: number;
      readonly state: RecordState;
      readonly alert?: RecordAlert | FloorAlert;
      readonly weather?: RecordWeather;
      readonly after?: true;
      /** The days counted are winter advisory days, which this alert's day starts no lower than. */
      readonly floor?: 'advisory';
      /** The day after only: this state's record, lent to a district of another state. */
      readonly borrowed: boolean;
      readonly live: false;
    }
  | {
      /**
       * An alert day right after a winter closing, at this state's record of the day after,
       * which it starts no lower than: named by its own alert, or with none by its weather.
       * `borrowed`: the record is lent to a district of another state.
       */
      readonly kind: 'state_record';
      readonly points: number;
      readonly state: RecordState;
      readonly alert?: AlertKind;
      readonly weather?: CountedWeather;
      readonly floor: 'day_after';
      readonly borrowed: boolean;
      readonly live: false;
    }
  | {
      /**
       * The day after a winter closing by its forecast high (`high`, whole degrees F; null: not
       * read), a rule counted from Missouri's own school records. `lower`: the district's state
       * starts lower. With an alert or a weather: a day of it, which starts no lower.
       */
      readonly kind: 'after_high';
      readonly points: number;
      readonly high: number | null;
      readonly lower: boolean;
      readonly alert?: AlertKind;
      readonly weather?: CountedWeather;
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * Counted over this state's own school records: the first school day after days off that a
       * winter storm was out over (`storm`), with no alert class of its own.
       */
      readonly kind: 'days_off';
      readonly points: number;
      readonly state: RecordState;
      readonly storm: DaysOffStorm;
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * A storm-class day: the class's level for districts (or schools) like this one, never a
       * share of recorded days. Named by the day's alert, or with none by its weather.
       */
      readonly kind: 'class';
      readonly points: number;
      readonly alert: AlertKind | null;
      readonly weather?: CountedWeather | null;
      /** The district gets more of the class's alerts than most districts, fewer, or not. */
      readonly standing: 'usual' | 'more' | 'fewer';
      /** With a standing: the class's level for a usual district, in points. */
      readonly usual?: number | null;
      /**
       * On a warning-class day: the district has had hurricane or tropical storm warning days,
       * so its warnings are storm warnings; absent or false: winter storm warnings.
       */
      readonly tropical?: boolean;
      /** A district's chance (the default), or a private school's. */
      readonly of?: 'districts' | 'private_schools';
      /** Never counted over other days, and never a count of days read live. */
      readonly borrowed: false;
      readonly live: false;
    };

/** The district's record in storms like this, counted, for the sentence that cites it. */
export interface RecordCount {
  /** Days with no school (closed or remote). */
  readonly closed: number;
  /** Of those, the days the district went remote. */
  readonly remote: number;
  /** Days counted. */
  readonly days: number;
  /** The least snow of a storm counted. */
  readonly inches: number;
}

/** One reason and what it needs to be said. Times are instants; the school's zone words them. */
export type ReasonInput =
  | {
      readonly kind: 'snow_total';
      readonly points: number;
      /**
       * The range the sentence states, or both null where a deciding school's forecast
       * leaves it: the sentence then states only the comparison.
       */
      readonly low: number | null;
      readonly high: number | null;
      readonly overnight: boolean;
      /** The record the sentence cites, or null to leave that sentence out. */
      readonly record: RecordCount | null;
      /** The chart already says how much: the sentence names the reason alone. */
      readonly said?: boolean;
      /**
       * A night chart gives the night's amount, from another forecast: a line with no amount and
       * no comparison (`none`) then says only that there is snow.
       */
      readonly charted?: boolean;
      /**
       * The days the snow is weighed against: recorded storms (the default), recorded winter
       * advisory days, the snow usual on the district's own days of its alert's class ("more
       * than usual here"), or nothing (`none`: the deciding schools' snow lies on both sides
       * of the usual, so the sentence states the range alone).
       */
      readonly against?: 'storms' | 'advisory' | 'here' | 'none';
      /**
       * When the forecast was issued, or null. The sentence never says when, neither its time nor
       * its day (the owner's ruling, Nov 1): "The forecast has", while null keeps the shorter
       * approved forms.
       */
      readonly at?: Date | null;
      /** Where the forecast's amount ends ("by 1 PM"), said when it is not all overnight. */
      readonly until?: Date | null;
    }
  | { readonly kind: 'record'; readonly points: number; readonly record: RecordCount }
  | {
      readonly kind: 'neighbors';
      readonly points: number;
      /** The districts' short names, or null where they cannot be read: then only how many. */
      readonly names: readonly string[] | null;
      readonly count: number;
      readonly status: PostedKey;
      /** The timeline already lists who: the sentence names the reason alone. */
      readonly said?: boolean;
      /** The live file has one of them posting otherwise: what they did goes unsaid, never said two ways. */
      readonly otherwise?: boolean;
    }
  | {
      readonly kind: 'timing';
      readonly points: number;
      readonly start: Date;
      readonly end: Date;
      readonly buses: Date | null;
      /** The chart's key already says the hours. */
      readonly said?: boolean;
    }
  | {
      /** Snow in these hours, where they are not the heaviest snow's. */
      readonly kind: 'snow_hours';
      readonly points: number;
      readonly start: Date;
      readonly end: Date;
      readonly buses: Date | null;
    }
  | {
      readonly kind: 'wind_chill';
      readonly points: number;
      /** How cold it feels, or null where the schools' forecasts do not all read it. */
      readonly feelsLike: number | null;
      /** The chart already says how cold. */
      readonly said?: boolean;
      /**
       * When the forecast was issued, or null: never said (the owner's ruling, Nov 1), the
       * sentence is "The forecast has".
       */
      readonly at?: Date | null;
    }
  | {
      readonly kind: 'cold';
      readonly points: number;
      readonly feelsLike: number;
      /** The day it is for (YYYY-MM-DD). */
      readonly day: string;
      /** The chart already says how cold. */
      readonly said?: boolean;
    }
  | {
      readonly kind: 'snow_stops';
      readonly points: number;
      readonly at: Date;
      readonly buses: Date | null;
      /** The day the chance is for (YYYY-MM-DD). */
      readonly day: string;
      /** The timeline already says when it stopped. */
      readonly said?: boolean;
      /** The chart already says the bus hour. */
      readonly busesSaid?: boolean;
    }
  | {
      readonly kind: 'sun';
      readonly points: number;
      /** The day the chance is for (YYYY-MM-DD): the sun is the afternoon before it. */
      readonly day: string;
    }
  | { readonly kind: 'icy_roads'; readonly points: number; readonly inches: number }
  | {
      readonly kind: 'ice';
      readonly points: number;
      /** The ice, or null where the schools' forecasts do not all read it. */
      readonly inches: number | null;
      /**
       * When the forecast was issued, or null: never said (the owner's ruling, Nov 1), the
       * sentence is "The forecast has".
       */
      readonly at?: Date | null;
      /** Where the forecast's ice ends ("by 1 PM"). */
      readonly until?: Date | null;
    }
  /** The district or the school said school is on: the chance drops to the floor. */
  | { readonly kind: 'said_open'; readonly points: number }
  /**
   * The test step (stage 2): `state` the district's state by name (null where the table has
   * none), `days` the state's alert days this winter the step learned from.
   */
  | {
      readonly kind: 'trial';
      readonly points: number;
      readonly state: string | null;
      readonly days: number;
    }
  | OutlookInput;

/**
 * The night-before outlook (S7-F): what was out at the file's time (`c0` 0 nothing, 1 a
 * winter advisory; `heads` its heads-up, 0 none), the forecast's kind and its least and most
 * over the district's schools (null: little or no snow or ice), the cases counted (`like`),
 * the class they moved the chance toward (`to`), and the percent of them at `scope` whose
 * 5 AM record was `to`. `at` is the forecast's time and `generatedAt` the file's; `day` the
 * school day, `record` its 5 AM and `busTime` its 7 AM on the school's clock.
 */
export interface OutlookInput {
  readonly kind: 'outlook';
  readonly points: number;
  readonly c0: 0 | 1;
  readonly heads: number;
  readonly forecast: {
    readonly kind: 'snow' | 'ice' | 'feels';
    readonly low: number;
    readonly high: number;
  } | null;
  readonly like: { readonly low: number; readonly high: number; readonly heads: number };
  readonly to: number;
  readonly share: number;
  readonly scope: 'state' | 'region' | 'nation';
  /** The district's state ("KS"), for a share across its districts. */
  readonly state: string | null;
  readonly at: Date;
  readonly generatedAt: Date;
  readonly day: string;
  readonly record: Date;
  readonly busTime: Date;
}

/** Where a chance moved from: the run before, and when it was made. */
export interface MovedInput {
  readonly previous: number;
  readonly current: number;
  readonly at: Date;
  readonly now: Date;
  readonly zones: Zones;
}

/**
 * The hour of the day (0 to 23) an instant falls in, in a time zone. Not words:
 * the chance section's chart uses it to choose which hours to name.
 */
export function localHour(instant: Date, timeZone: string): number {
  const parts = dateTimeFormat('clock', timeZone).formatToParts(checkInstant(instant));
  return Number(part(parts, 'hour')) % 24;
}

/** A calendar day (YYYY-MM-DD) as its weekday: "Tuesday". */
function weekday(localDate: string): string {
  weekdayFormat ??= new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });
  return weekdayFormat.format(parseLocalDate(localDate));
}

/** The calendar days from the school day before `localDate` to it, on a day right after a closing. */
function daysSince(closed: string, localDate: string): number {
  return (parseLocalDate(localDate).getTime() - parseLocalDate(closed).getTime()) / 86_400_000;
}

/** The calendar day `days` before `localDate`. */
function daysBefore(localDate: string, days: number): string {
  if (!Number.isInteger(days) || days < 1) throw new RangeError('copy: days before are 1 or more');
  return new Date(parseLocalDate(localDate).getTime() - days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

/**
 * When the closing before `localDate` was, on a day right after one: "the day before", or "on
 * Friday" for a Monday and for the Tuesday after a holiday Monday.
 */
function closedWhen(localDate: string): string {
  const closed = schoolDayBefore(localDate);
  return daysSince(closed, localDate) === 1 ? 'the day before' : `on ${weekday(closed)}`;
}

/** What such a day is to its closing: "the next day" (with `too`, "the next day too"), or over days
 * off "the next school day", which leaves no room for the word. */
function nextDaySaid(localDate: string, too = false): string {
  if (daysSince(schoolDayBefore(localDate), localDate) !== 1) return 'the next school day';
  return too ? 'the next day too' : 'the next day';
}

/** "Chance of no school Tuesday", for a calendar day. */
function chanceOn(localDate: string): string {
  return `${chanceCopy.noSchool} ${weekday(localDate)}`;
}

/** What the wait for the next chance is said from (app/chance.ts waitLine). */
export interface WaitInput {
  /** The school's today. */
  readonly today: string;
  /** Whether that is a school day in the calendar the chances are made by. */
  readonly schoolToday: boolean;
  /** The day the next chance is for, and the day it first shows: that day or one before it. */
  readonly day: string;
  readonly shows: string;
  /** The long break before that day, or null on a weekend or at Thanksgiving. */
  readonly after: 'winter' | 'summer' | null;
  /** Whether the day it first shows is named even on that day, for words read later: a page's. */
  readonly dated?: boolean;
}

/**
 * When the next chance shows, in the chance's place (app/chance.ts waitsForNextDay): "Monday’s
 * chance of no school shows up here on Sunday." In a long break the reason comes first, of most
 * schools and never of this one, whose calendar the site does not hold: "Most schools are on
 * winter break. Snow day chances are back Sunday, Jan 3." On the last school day before one, no
 * school is said to be off yet. After the midnight before it shows, "later today", but for words
 * that are read later (`dated`). Never "no chance", which reads as a chance of 0%.
 */
export function waiting({ today, schoolToday, day, shows, after, dated }: WaitInput): string {
  const later = shows === today && dated !== true;
  if (after === null) {
    const when = later ? 'later today' : `on ${weekday(shows)}`;
    return `${weekday(day)}’s chance of no school shows up here ${when}.`;
  }
  const date = dateTimeFormat('monthDay', 'UTC').format(parseLocalDate(shows)).replace(' ', NBSP);
  const back = `back ${later ? 'later today' : `${weekday(shows)}, ${date}`}`;
  const chances = after === 'winter' ? 'Snow day chances are' : 'Chances of no school are';
  if (schoolToday) return `${chances} ${back}, after ${after} break.`;
  const off = after === 'winter' ? 'on winter break' : 'out for the summer';
  return `Most schools are ${off}. ${chances} ${back}.`;
}

/** The headline number without its sign: "64", or "<1" and ">99" at the ends, as format.chance() says. */
function chanceNumber(probability: number): string {
  return format.chance(probability).slice(0, -1);
}

/** Whole percentage points with their sign: "+16", "−3". */
function points(n: number): string {
  if (!Number.isInteger(n) || n === 0) {
    throw new RangeError(`copy: points are a whole number other than 0, not ${String(n)}`);
  }
  return n > 0 ? `+${String(n)}` : `${MINUS}${String(-n)}`;
}

/** A time of day, to the minute only where it is not on the hour: "5 PM", "5:30 AM". */
function shortTime(instant: Date, timeZone: string): string {
  const parts = dateTimeFormat('clock', timeZone).formatToParts(checkInstant(instant));
  const hour24 = Number(part(parts, 'hour')) % 24;
  const minute = Number(part(parts, 'minute'));
  if (minute !== 0) return clockText(hour24, minute);
  const hour = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour)}${NBSP}${hour24 < 12 ? 'AM' : 'PM'}`;
}

const zoneNames = new Map<string, string>();

/** A time zone's short name: "CT", "ET"; "MST" where it keeps one time all year. */
function zoneName(timeZone: string, at: Date): string {
  let name = zoneNames.get(timeZone);
  if (name === undefined) {
    let parts: Intl.DateTimeFormatPart[];
    try {
      parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'shortGeneric',
      }).formatToParts(at);
    } catch {
      parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(
        at,
      );
    }
    name = part(parts, 'timeZoneName');
    zoneNames.set(timeZone, name);
  }
  return name;
}

/**
 * After a school's time, its zone's short name where the viewer's clock
 * reads otherwise at that moment (" CT"); nothing where the clocks agree.
 */
function zoneAfter(at: Date, zones: Zones): string {
  const { school, viewer } = zones;
  if (school === viewer) return '';
  const same =
    shortTime(at, school) === shortTime(at, viewer) &&
    localDay(at, school) === localDay(at, viewer);
  return same ? '' : `${NBSP}${zoneName(school, at)}`;
}

/** A school's time, with its zone where the viewer's differs: "7 AM", "7 AM CT". */
function clock(instant: Date, zones: Zones): string {
  return `${shortTime(instant, zones.school)}${zoneAfter(instant, zones)}`;
}

/** Hours from one time to another: "2 to 5 AM", "11 PM to 2 AM", "2:30 to 5 AM CT". */
function hourSpan(start: Date, end: Date, zones: Zones): string {
  const from = shortTime(start, zones.school);
  const to = shortTime(end, zones.school);
  const half = (text: string): string => text.slice(-2);
  const bare = (text: string): string => text.slice(0, -3);
  const span = half(from) === half(to) ? `${bare(from)} to ${to}` : `${from} to ${to}`;
  return `${span}${zoneAfter(end, zones)}`;
}

/** The local calendar day of an instant (YYYY-MM-DD). */
function dayOf(instant: Date, timeZone: string): string {
  return localDay(instant, timeZone);
}

/**
 * Which way the chance moved since the run before, and from what:
 * "Up from 41% at 5 PM", "Down from 30% last night", "Up from 12% yesterday",
 * "Down from 50% on Sunday", "Same as at 5 PM". Null for a run more than six
 * days old, which says nothing about tonight.
 */
function moved(input: MovedInput): string | null {
  const { previous, current, at, now, zones } = input;
  const zone = zones.school;
  const days = Math.round(
    (parseLocalDate(dayOf(now, zone)).getTime() - parseLocalDate(dayOf(at, zone)).getTime()) /
      MS_PER_DAY,
  );
  if (days < 0 || days > 6 || at.getTime() > now.getTime()) return null;
  const hour = localHour(at, zone);
  const when =
    days === 0
      ? `at ${clock(at, zones)}`
      : days === 1
        ? hour >= 17
          ? 'last night'
          : 'yesterday'
        : `on ${weekday(dayOf(at, zone))}`;
  const before = Math.round(previous * 100);
  const after = Math.round(current * 100);
  if (before === after) return `Same as ${when}`;
  return `${before < after ? 'Up' : 'Down'} from ${format.chance(previous)} ${when}`;
}

/**
 * How long until a moment, for the district's usual announcement: "in 8h 25m",
 * "in 45m", "in 8h"; with its weekday when it is half a day or more away:
 * "Wednesday, in 23h 10m". Null once the moment has come.
 */
function countdown(at: Date, now: Date, timeZone: string): string | null {
  const left = until(at, now);
  if (left === null) return null;
  const span = left.text.replaceAll(NBSP, ' ');
  return left.minutes >= 12 * 60 ? `${weekday(dayOf(at, timeZone))}, in ${span}` : `in ${span}`;
}

/** How long until a moment, unbroken: "8h 25m", "45m", "8h"; null once it has come. */
function until(at: Date, now: Date): { text: string; minutes: number } | null {
  // Whole minutes still to go, rounded up: 30 seconds before is "1m".
  const minutes = Math.ceil((checkInstant(at).getTime() - checkInstant(now).getTime()) / MINUTE_MS);
  if (minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const text =
    hours === 0
      ? `${String(rest)}m`
      : rest === 0
        ? `${String(hours)}h`
        : `${String(hours)}h${NBSP}${String(rest)}m`;
  return { text, minutes };
}

/** A moment on the section's timeline: its time within the last day, else its day: "8:41 PM", "Mon, Jan 12". */
function momentTime(instant: Date, now: Date, zones: Zones): string {
  const ago = checkInstant(now).getTime() - checkInstant(instant).getTime();
  // A plain space before the zone: in the timeline's narrow first column it takes a line of its own.
  return ago < 24 * HOUR_MS
    ? `${format.time(instant, zones.school)}${zoneAfter(instant, zones).replace(NBSP, ' ')}`
    : format.day(localDay(instant, zones.school));
}

/** What a district next door posted for a day: "Blue Valley canceled Tuesday". */
function neighborPosted(name: string, status: PostedKey, localDate: string): string {
  const on = weekday(localDate);
  switch (checkKey(copy.status, status, 'status')) {
    case 'closed':
      return `${name} canceled ${on}`;
    case 'delayed':
      return `${name} starts late ${on}`;
    case 'remote':
      return `${name} is remote ${on}`;
    case 'earlyDismissal':
      return `${name} lets out early ${on}`;
  }
}

/** A district next door in another state, by its state: "Teton County in Wyoming". */
function inState(name: string, state: string): string {
  return `${name} in ${stateSaid(state)}`;
}

/** A district known by its number alone: "District 300". */
function district(number: string): string {
  return `District ${number}`;
}

/** "Shawnee Mission usually announces". */
function usuallyAnnounces(name: string): string {
  return `${name} usually announces`;
}

/** Weather that already happened: "Snow started", "Snow stopped, 8 inches in all". */
function weatherEvent(kind: 'snow_started' | 'snow_stopped', inches: number | null): string {
  if (kind === 'snow_started') return 'Snow started';
  return inches === null ? 'Snow stopped' : `Snow stopped, ${inchWords(inches, inches)} in all`;
}

/** A measure in tenths, without a trailing zero: 7.5, 8. */
function tenths(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError(`copy: ${String(value)} is not a measure`);
  const rounded = Math.round(value * 10) / 10;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** Snow in words: "8 inches", "6 to 9 inches", "1 inch", "0.5 to 1 inch". */
function inchWords(low: number, high: number): string {
  const unit = tenths(high) === '1' ? 'inch' : 'inches';
  return low === high ? `${tenths(high)} ${unit}` : `${tenths(low)} to ${tenths(high)} ${unit}`;
}

/** Snow on the chart: "7.5 in", "6 to 9 in". */
function inches(low: number, high: number = low): string {
  return low === high ? `${tenths(high)}${NBSP}in` : `${tenths(low)} to ${tenths(high)}${NBSP}in`;
}

/** How cold it feels, with the site's one minus sign: "−8 F", "12 F". */
function degrees(value: number): string {
  const whole = Math.round(value);
  return `${whole < 0 ? MINUS : ''}${String(Math.abs(whole))}${NBSP}F`;
}

/** "Usually announces 5:30 AM", then ", in 8h 25m" while to come; one night, so no weekday. */
function announcesKey(instant: Date, zones: Zones, now: Date | null = null): string {
  const key = `${chanceCopy.usuallyAnnounces} ${clock(instant, zones)}`;
  const left = now === null ? null : until(instant, now);
  return left === null ? key : `${key}, in${NBSP}${left.text}`;
}

/** The announcement's words as wide as any countdown on a night of at most 36 hours makes them. */
function announcesWidest(instant: Date, zones: Zones): string {
  return `${chanceCopy.usuallyAnnounces} ${clock(instant, zones)}, in${NBSP}99h${NBSP}59m`;
}

/** The chart's key: "Heaviest snow 2 to 5 AM". */
function heaviestKey(start: Date, end: Date, zones: Zones): string {
  return `${chanceCopy.heaviest} ${hourSpan(start, end, zones)}`;
}

/**
 * The chart's answer, in two parts, the value first: "6 to 9 in" and
 * " when buses run at 7 AM".
 */
function busesKey(value: string, buses: Date, zones: Zones): { value: string; rest: string } {
  return { value, rest: ` when buses run at ${clock(buses, zones)}` };
}

/**
 * The night chart's answer, in two parts, the value first: "6 to 9 in" and " by 7 AM" (its
 * end, never the buses: no bus times are known).
 */
function endKey(value: string, end: Date, zones: Zones): { value: string; rest: string } {
  return { value, rest: ` by ${clock(end, zones)}` };
}

/**
 * The night chart in a sentence, for a screen reader: "From 10 PM to 7 AM, the forecast has
 * 6 to 9 inches of new snow at the district’s public schools." It never names the forecast's
 * time (the owner's ruling, Nov 1): the chart shows only from a fresh run.
 */
function nightSummary(
  input: { readonly start: Date; readonly end: Date },
  low: number,
  high: number,
  zones: Zones,
): string {
  const { start, end } = input;
  return (
    `From ${clock(start, zones)} to ${clock(end, zones)}, the forecast has ` +
    `${inchWords(low, high)} of new snow at the district’s public schools.`
  );
}

/** The chart in a sentence, for a screen reader. */
function chartSummary(
  kind: 'snow_total' | 'wind_chill',
  buses: Date,
  low: number,
  high: number,
  zones: Zones,
): string {
  const at = clock(buses, zones);
  return kind === 'snow_total'
    ? `By ${at}, when the buses run, the forecast has ${inchWords(low, high)} of snow on the ground.`
    : `At ${at}, when the buses run, the forecast has it feeling like ${degrees(high)}.`;
}

/** The late start, as one plain line: "18% chance of a late start instead". */
function delayInstead(probability: number): string {
  return `${format.chance(probability)} chance of a late start instead`;
}

/** A share read at a glance, true to the whole percent ("3 in 10"), else "more than 3 in 5". */
function shareOf(percent: number): { some: number; of: number; more: boolean } {
  if (!Number.isInteger(percent) || percent < 1 || percent > 99) {
    throw new RangeError(`copy: a share is 1 to 99 percent, not ${String(percent)}`);
  }
  const one = Math.round(100 / percent);
  const shares = [...SHARES, [1, one] as const];
  const exact = shares.find(([some, of]) => Math.round((some * 100) / of) === percent);
  if (exact !== undefined) return { some: exact[0], of: exact[1], more: false };
  let below: readonly [number, number] = [1, 100];
  for (const share of [...SHARES, ...Array.from({ length: 99 }, (_, n) => [1, n + 2] as const)]) {
    const [some, of] = share;
    if ((some * 100) / of <= percent - 0.5 && some / of > below[0] / below[1]) below = share;
  }
  return { some: below[0], of: below[1], more: true };
}

/** The district's record, counted: "It closed 4 of the last 5 times it got 6 inches or more." */
function recordSentence(record: RecordCount, subject: string): string {
  const { closed, remote, days, inches: least } = record;
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    !Number.isInteger(closed) ||
    closed > days ||
    !Number.isInteger(remote) ||
    remote < 0 ||
    remote > closed
  ) {
    throw new RangeError(`copy: ${String(closed)} of ${String(days)} is not a record`);
  }
  const storms = `it got ${inchWords(least, least)} or more`;
  // What it did on those days, and no more: a remote day is not a closing.
  const did = remote === 0 ? 'closed' : remote === closed ? 'went remote' : 'closed or went remote';
  if (days === 1) {
    return closed === 1
      ? `${subject} ${did} the last time ${storms}.`
      : `${subject} stayed open the last time ${storms}.`;
  }
  const count =
    closed === days
      ? `each of the last ${String(days)}`
      : closed === 0
        ? `none of the last ${String(days)}`
        : `${String(closed)} of the last ${String(days)}`;
  return `${subject} ${did} ${count} times ${storms}.`;
}

/** "Blue Valley and Olathe", "A, B and C", "A, B and 2 more". */
function names(list: readonly string[]): string {
  if (list.length === 0) throw new RangeError('copy: no names to list');
  if (list.length <= 3) {
    return list.length === 1
      ? (list[0] ?? '')
      : `${list.slice(0, -1).join(', ')} and ${list.at(-1) ?? ''}`;
  }
  return `${list.slice(0, 2).join(', ')} and ${String(list.length - 2)} more`;
}

/** Where the sum starts: the district's own rate, or its neighbors', as a count. */
function baseReason(input: BaseInput, district: string): string {
  const { points: percent } = input;
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
    throw new RangeError(`copy: a base is 0 to 100 percent, not ${String(percent)}`);
  }
  // 1% is the published floor and 99% the ceiling: they read as almost never and almost
  // always, which the pipeline says only of a record under 1 in 20 (or over 19 in 20).
  const extreme = percent <= 1 ? 'almost never' : percent >= 99 ? 'almost always' : null;
  const share = extreme === null ? shareOf(percent) : null;
  const rate = (noun: string): string =>
    share === null
      ? ''
      : `${share.more ? 'more than ' : ''}${String(share.some)} ${noun}in ${String(share.of)}`;
  const times = rate(share?.some === 1 ? 'time ' : 'times ');
  // Every count is of the recorded days, in the past tense: true of the days the archive
  // read, never a claim about every alert or every day like this to come. The pipeline names
  // a place only when this share is true of its recorded days (pipeline/snowlight/predict/
  // share.py, which keeps the same rule as shareOf). A day with no school counts closed and
  // remote days alike, so the sentence says both.
  // Days the live pipeline read are counted as such: "days we read live", never "recorded
  // days", which are the archive's.
  const did = 'closed or went remote';
  const counted = input.live ? 'days we read live' : 'recorded days';
  const snowDay = input.live ? 'a snow day we read live' : 'a recorded snow day';
  // Days with an alert say which: its alert ("recorded days with a winter storm warning"), or
  // for a class with no one alert kind its weather ("recorded winter advisory days"). Only
  // days with no winter alert are "days like this".
  const weather = 'weather' in input ? (input.weather ?? null) : null;
  const named = (kind: CountedWeather): string => {
    const noun = WEATHER_DAYS[checkKey(WEATHER_DAYS, kind, 'weather')];
    return input.live ? `${noun} days we read live` : `recorded ${noun} days`;
  };
  const days = (alert: AlertKind | null): string =>
    alert !== null
      ? `${counted} with ${ALERT_DAYS[checkKey(ALERT_DAYS, alert, 'alert')]}`
      : weather !== null
        ? named(weather)
        : `${counted} like this`;
  // Pooled counts are district-days: "of their recorded days", never calendar days.
  const closed = (who: string, alert: AlertKind | null, pooled: boolean): string =>
    extreme === null
      ? `${who} ${did} on ${rate('')} ${pooled ? 'of their ' : ''}${days(alert)}.`
      : `${who} ${extreme} ${did} on ${pooled ? 'their ' : ''}${days(alert)}.`;
  // Counted over other recorded days than the day's own: name them first, then the count.
  const lent = (who: string, alert: AlertKind | null): string => {
    const over = alert === null ? `${days(null)} that did not follow ${snowDay}` : days(alert);
    const count =
      extreme === null
        ? `${who} ${did} on ${rate('')} of them.`
        : `${who} ${extreme} ${did} on them.`;
    return `The chance is counted over ${over}. ${count}`;
  };
  switch (input.kind) {
    case 'alert':
      return input.borrowed ? lent(district, input.alert) : closed(district, input.alert, false);
    case 'day_after':
      return extreme === null
        ? `After ${snowDay}, ${district} stayed closed or went remote the next day ${times}.`
        : `After ${snowDay}, ${district} ${extreme} stayed closed or went remote the next day.`;
    case 'similar_days':
      return input.borrowed ? lent(district, null) : closed(district, null, false);
    case 'state_record': {
      if (input.floor === 'day_after') return afterFloor(input.state, percent, input.borrowed);
      const named = input.alert ?? input.weather ?? null;
      if (named === null) return afterRecord(input.state, percent, input.borrowed);
      return input.floor === 'advisory'
        ? floorRecord(input.state, input.after === true, percent)
        : alertRecord(input.state, input.after === true, percent);
    }
    case 'after_high':
      return afterHigh(input.high, input.lower, (input.alert ?? input.weather ?? null) !== null);
    case 'days_off':
      return daysOffRecord(input.state, input.storm, percent);
    case 'pooled': {
      const pools = input.of === 'private_schools' ? PRIVATE_POOLS : POOLS;
      const who = pools[checkKey(pools, input.scope, 'pool')](district);
      return input.borrowed ? lent(who, input.alert) : closed(who, input.alert, true);
    }
    case 'class':
      return classReason(input, district, extreme);
  }
}

/**
 * The day after a winter closing, from a state's own school records: "In Missouri, more than 3
 * in 10 districts had no school the next day." True to the whole percent (:func:`levelShare`);
 * the records count the next school day with no new alert. `borrowed`: a district of another
 * state, which takes that state's record, and the sentence says so.
 */
function afterRecord(state: RecordState, percent: number, borrowed: boolean): string {
  const name = RECORD_STATE_NAMES[checkKey(RECORD_STATE_NAMES, state, 'state')];
  const said = `In ${name}, ${levelShare(percent)} districts had no school the next day.`;
  return borrowed ? `${said} ${row.ordLent(state)}` : said;
}

/**
 * The day after a winter closing by its forecast high: "This day comes right after a day with no
 * school. The forecast high is 25 degrees, and the chance follows it." It is not told which day it
 * is of, so it names none. `floor`: an alert day, which starts no lower.
 */
function afterHigh(high: number | null, lower: boolean, floor: boolean): string {
  return [
    ...(floor ? ['It starts no lower than if no alert were out.'] : []),
    high === null
      ? 'This day comes right after a day with no school. We have no forecast high for it. So the chance starts at a set number.'
      : `This day comes right after a day with no school. The forecast high is ${degreesSaid(high)}, and the chance follows it.`,
    ...(lower ? [row.ordHighLower] : []),
  ].join(' ');
}

/**
 * The first school day after days off that a winter storm was out over, from a state's own school
 * records: "A winter storm warning was out over the days off. In Missouri, more than 2 in 5
 * districts had no school the first day back." True to the whole percent (:func:`levelShare`).
 */
function daysOffRecord(state: RecordState, storm: DaysOffStorm, percent: number): string {
  return `${stormOver(storm)} In ${recordName(state)}, ${levelShare(percent)} districts had no school the first day back.`;
}

/**
 * An alert day right after a winter closing at a state's record of the day after, which it
 * starts no lower than: "It starts no lower than if no alert were out. In Missouri, more than 3
 * in 10 districts had no school the next day." `borrowed`: the sentence says the record is lent.
 */
function afterFloor(state: RecordState, percent: number, borrowed: boolean): string {
  return `It starts no lower than if no alert were out. ${afterRecord(state, percent, borrowed)}`;
}

/**
 * An alert day from a state's own school records: "In Missouri, more than 1 in 3 districts had no
 * school on days like this." True to the whole percent (:func:`levelShare`); a later day says the
 * days counted came right after a day with no school.
 */
function alertRecord(state: RecordState, after: boolean, percent: number): string {
  // The alert is said by the start's title and line: here only the share.
  const said = `In ${recordName(state)}, ${levelShare(percent)} districts had no school on days like this.`;
  return after ? `${said} Those days came right after a day with no school.` : said;
}

/**
 * An ice storm or blizzard warning day at a state record's advisory days' share, which it starts
 * no lower than: "It starts no lower than a winter advisory day like this. In Missouri, more than
 * 3 in 5 districts had no school on those days."
 */
function floorRecord(state: RecordState, after: boolean, percent: number): string {
  const said = `It starts no lower than a winter advisory day like this. In ${recordName(state)}, ${levelShare(percent)} districts had no school on those days.`;
  return after ? `${said} Those days came right after a day with no school.` : said;
}

/**
 * A storm-class day's base: the class's level for districts like this one, in the present
 * tense of what districts like it do ("Districts like Pine Hollow close or go remote on 1 in 8
 * winter advisory days."), its share true to the whole percent with no hedge (:func:`levelShare`).
 * Where the district gets more of the class's alerts than most districts and its chance reads as
 * a smaller share than the usual level's (or fewer and larger), it says so, and why its number
 * differs: "Methow Valley gets more winter advisories than most, so it closes or goes remote on
 * a smaller share of them: 1 in 14." (a share, never "fewer of them": a district that gets more
 * advisories may close on more of them in all). The share is one unbroken run (no-break spaces),
 * so a phone never wraps it; a bound points the sentence's way (:func:`standingShare`). A
 * warning-class standing names the warnings by the district's own history (:data:`CLASS_ALERTS`).
 * Never "recorded": the level is not a share of a record.
 */
function classReason(
  input: Extract<BaseInput, { kind: 'class' }>,
  district: string,
  extreme: 'almost never' | 'almost always' | null,
): string {
  const { alert } = input;
  const weather = input.weather ?? null;
  if ((alert === null) === (weather === null)) {
    throw new RangeError('copy: a class base names its day by alert or by weather');
  }
  const days =
    alert !== null
      ? `days with ${ALERT_DAYS[checkKey(ALERT_DAYS, alert, 'alert')]}`
      : `${WEATHER_DAYS[checkKey(WEATHER_DAYS, weather ?? 'advisory', 'weather')]} days`;
  const school = input.of === 'private_schools';
  if (school && input.standing !== 'usual') {
    throw new RangeError('copy: a private school has no standing');
  }
  const who = school ? `Schools like ${district}` : `Districts like ${district}`;
  const did = 'close or go remote';
  if (extreme !== null) return `${who} ${extreme} ${did} on ${days}.`;
  const share = levelShare(input.points);
  const rate = `${who} ${did} on ${share.endsWith('half of') ? `${share} the` : share} ${days}.`;
  const usual = input.usual ?? null;
  if (input.standing === 'usual' || usual === null) return rate;
  // Said only on its side of the usual level, and only where the two read differently.
  const more = input.standing === 'more';
  if ((more ? input.points >= usual : input.points <= usual) || usual < 2 || usual > 98) {
    return rate;
  }
  if (levelShare(usual) === share) return rate;
  const klass =
    alert !== null
      ? CLASS_OF_ALERT[checkKey(CLASS_OF_ALERT, alert, 'alert')]
      : CLASS_OF_WEATHER[checkKey(CLASS_OF_WEATHER, weather ?? 'advisory', 'weather')];
  const of = standingShare(input.points, more);
  if (of === null) return rate;
  const alerts =
    klass === 'warning' && input.tropical === true ? TROPICAL_WARNINGS : CLASS_ALERTS[klass];
  const unbroken = of.replaceAll(' ', NBSP);
  return `${district} gets ${more ? 'more' : 'fewer'} ${alerts} than most, so it closes or goes remote on a ${more ? 'smaller' : 'larger'} share of them: ${unbroken}.`;
}

/** When the heaviest snow falls against the buses: "just before the buses". */
function timingRest(start: Date, end: Date, buses: Date): string {
  const b = buses.getTime();
  if (start.getTime() > b) return 'after the buses are out';
  if (end.getTime() > b) return 'while the buses are out';
  if (b - end.getTime() <= 3 * HOUR_MS) return 'just before the buses';
  return 'well before the buses';
}

/**
 * One reason, as one short sentence: "Blue Valley and Olathe, next door,
 * canceled."; a forecast as the forecast's claim. `district` is the
 * district's short name; `now` and `zones` word the times.
 */
function reason(input: ReasonInput, district: string, now: Date, zones: Zones): string {
  points(input.points);
  const zone = zones.school;
  switch (input.kind) {
    case 'snow_total': {
      const cited = input.record === null ? '' : ` ${recordSentence(input.record, 'It')}`;
      const than = input.points > 0 ? 'more' : 'less';
      const most =
        input.against === 'advisory'
          ? 'most advisory days'
          : input.against === 'here'
            ? 'usual here'
            : 'most storms';
      const at = input.at ?? null;
      const until = input.until ?? null;
      const { low, high } = input;
      const none = high === 0;
      if (none && input.overnight) throw new RangeError('copy: no snow overnight');
      if ((low === null) !== (high === null)) throw new RangeError('copy: half a snow range');
      // No amount: a school's forecast leaves the range, so only the comparison, which is of
      // the window's snow (never "overnight").
      if (low === null || high === null) {
        if (input.overnight) throw new RangeError('copy: overnight with no amount');
        if (input.against === 'none') throw new RangeError('copy: no amount and no comparison');
        const lighter = input.against === 'advisory' && than === 'less';
        if (input.said === true || at === null) {
          return lighter
            ? `Lighter than most advisory days.${cited}`
            : `${than === 'more' ? 'More' : 'Less'} snow than ${most}.${cited}`;
        }
        const by = until === null ? '' : ` by ${clock(until, zones)}`;
        return `The forecast has ${than} snow${by} than ${most}.${cited}`;
      }
      // The snow still to fall from the forecast's time: overnight, or by the window's end.
      const when = input.overnight
        ? ' overnight'
        : until === null
          ? ''
          : ` by ${clock(until, zones)}`;
      const amount = none ? 'no new snow' : inchWords(low, high);
      if (input.against === 'none') {
        // The deciding schools' snow lies on both sides of the usual: the range alone.
        if (none) throw new RangeError('copy: no snow with no comparison');
        return `The forecast has ${amount}${when}.${cited}`;
      }
      if (input.said === true) {
        if (input.against === 'advisory' && than === 'less') {
          return `Lighter than most advisory days.${cited}`;
        }
        return `${than === 'more' ? 'More' : 'Less'} snow than ${most}.${cited}`;
      }
      if (at === null) {
        // No forecast time given: the approved forms, said of the forecast as it stands.
        if (none) throw new RangeError('copy: no snow with no forecast time');
        if (input.against === 'advisory' && than === 'less') {
          return `Lighter than most advisory days, ${amount}${when}.${cited}`;
        }
        return `The forecast has ${amount}${when}, ${than} than ${most}.${cited}`;
      }
      if (input.against === 'advisory' && than === 'less') {
        return `The forecast has ${amount}${when}, lighter than most advisory days.${cited}`;
      }
      return `The forecast has ${amount}${when}, ${than} than ${most}.${cited}`;
    }
    case 'record':
      return recordSentence(input.record, district);
    case 'neighbors': {
      const { count, status } = input;
      if (!Number.isInteger(count) || count < 1) {
        throw new RangeError(`copy: ${String(count)} districts next door`);
      }
      const done = {
        closed: 'canceled',
        delayed: 'delayed the start',
        remote: 'went remote',
        earlyDismissal: 'called an early dismissal',
      }[checkKey(copy.status, status, 'status')];
      if (input.otherwise === true) {
        return count === 1 ? 'A district next door posted.' : 'Districts next door posted.';
      }
      if (input.said === true) {
        return count === 1 ? `A district next door ${done}.` : `Districts next door ${done}.`;
      }
      if (input.names === null || input.names.length === 0) {
        return count === 1
          ? `A district next door ${done}.`
          : `${String(count)} districts next door ${done}.`;
      }
      return `${names(input.names)}, next door, ${done}.`;
    }
    case 'timing': {
      if (input.end.getTime() <= input.start.getTime()) {
        throw new RangeError('copy: the heaviest snow ends before it starts');
      }
      const span = hourSpan(input.start, input.end, zones);
      if (input.buses === null) return `The forecast has the heaviest snow ${span}.`;
      const rest = timingRest(input.start, input.end, input.buses);
      return input.said === true
        ? `${chanceCopy.heaviest} ${rest}.`
        : `The forecast has the heaviest snow ${span}, ${rest}.`;
    }
    case 'snow_hours': {
      if (input.end.getTime() <= input.start.getTime()) {
        throw new RangeError('copy: the snow ends before it starts');
      }
      const span = hourSpan(input.start, input.end, zones);
      if (input.buses === null) return `The forecast has snow ${span}.`;
      return `The forecast has snow ${span}, ${timingRest(input.start, input.end, input.buses)}.`;
    }
    case 'wind_chill': {
      if (input.said === true) return 'Wind chill at the bus stop.';
      const forecast = 'The forecast has';
      return input.feelsLike === null
        ? `${forecast} a wind chill at the bus stop.`
        : `${forecast} a wind chill of ${degrees(input.feelsLike)} at the bus stop.`;
    }
    case 'cold':
      return input.said === true
        ? `Cold at the bus stop ${weekday(input.day)} morning.`
        : `The forecast has it feeling like ${degrees(input.feelsLike)} at the bus stop ${weekday(input.day)} morning.`;
    case 'snow_stops': {
      const at = clock(input.at, zones);
      const buses = input.buses?.getTime() ?? null;
      if (input.at.getTime() <= now.getTime()) {
        const full = dayOf(input.at, zone) < input.day;
        if (input.said === true) {
          return full
            ? 'The snow stopped, a full day for the plows.'
            : 'The snow stopped, a head start for the plows.';
        }
        return full
          ? `The snow stopped at ${at}, a full day for the plows.`
          : `The snow stopped at ${at}, a head start for the plows.`;
      }
      if (buses !== null && input.at.getTime() > buses) {
        return `The forecast has snow until ${at}, after the buses go out.`;
      }
      if (buses !== null && input.at.getTime() === buses) {
        return input.busesSaid === true
          ? 'The forecast has the snow ending as the buses go out.'
          : `The forecast has the snow ending at ${at}, as the buses go out.`;
      }
      return `The forecast has the snow ending by ${at}, a head start for the plows.`;
    }
    case 'sun': {
      // The afternoon before the day the chance is for: this afternoon the evening before, but
      // yesterday's once that day has begun.
      const before = dayOf(new Date(parseLocalDate(input.day).getTime() - MS_PER_DAY), 'UTC');
      const today = dayOf(now, zone);
      if (today < before) {
        return `The forecast has sun ${weekday(before)} afternoon to help melt the ice.`;
      }
      if (today > before) {
        return today === input.day
          ? 'Sun yesterday afternoon helped melt the ice.'
          : `Sun ${weekday(before)} afternoon helped melt the ice.`;
      }
      return localHour(now, zone) < 15
        ? 'The forecast has sun this afternoon to help melt the ice.'
        : 'Sun earlier today helped melt the ice.';
    }
    case 'icy_roads':
      return `Side streets stay icy after ${inchWords(input.inches, input.inches)} of snow.`;
    case 'ice': {
      const forecast = 'The forecast has';
      // The ice still to fall by the window's end, which can be after the buses ("by 1 PM").
      const until = input.until ?? null;
      const by = until === null ? '' : ` by ${clock(until, zones)}`;
      return input.inches === null
        ? `${forecast} freezing rain${by}.`
        : `${forecast} freezing rain leaving ${inchWords(input.inches, input.inches)} of ice${by}.`;
    }
    case 'said_open':
      return `${district} said school is on.`;
    case 'trial':
      return trialSaid(input.state, input.days);
    case 'outlook':
      return outlookReason(input, district, zones);
  }
}

/**
 * The test step's sentences (stage 2): what it learns from, true before and after it is on.
 * The forecast it reads is named apart from the National Weather Service forecast the steps
 * before it read (DECISIONS2 12).
 */
export function trialSaid(state: string | null, days: number): string {
  // "the District of Columbia" takes its article, as no state name does.
  const where =
    state === null ? 'this state' : state === 'District of Columbia' ? `the ${state}` : state;
  const blend = 'Its snow and ice come from a NOAA forecast that blends many other forecasts.';
  if (days < 1) {
    return `This test uses past winters’ alert days. ${blend} No alert day in ${where} has counted yet this winter.`;
  }
  const count = days === 1 ? '1 alert day' : `${String(days)} alert days`;
  return `This test looks at ${count} in ${where} this winter. It sees how often schools there closed. It also uses past winters. ${blend}`;
}

// The outlook (S7-F) ---------------------------------------------------------------------------

/** The heads-ups by index (spec-f s. 2), with their article. */
const HEADS_UPS = [
  '',
  'a winter storm watch',
  'an extreme cold watch',
  'a cold weather advisory',
  'a hurricane watch',
  'a tropical storm watch',
] as const;
/** `like`'s heads-up for "with or without one". */
const ANY_HEADS_UP = 6;

/** What the cases moved the chance toward, by weather class value, with its article. */
const OUT_BY_FIVE = [
  '',
  'a winter advisory',
  'a hurricane or tropical storm warning',
  'an extreme cold warning',
  'a lake effect snow warning',
  'a winter storm warning',
  'an ice storm warning',
  'a blizzard warning',
] as const;

/**
 * With nothing out, exactly the products the outlook's forecast kind is weighed against. The
 * class and the heads-up are each a district's 50% value (pipeline outlook_serve.district_states:
 * the strongest that, with stronger ones, covers half its eligible schools), so "nothing out"
 * is said as none of them covering half its schools, true of every school. "Winter advisory"
 * is the class (winter weather, freezing rain or lake effect snow advisory), as WEATHER_DAYS
 * names it.
 */
const NOT_YET = {
  snow: 'winter storm warning, winter advisory or winter storm watch',
  ice: 'ice storm warning, winter advisory or winter storm watch',
  feels: 'extreme cold warning, extreme cold watch or cold weather advisory',
} as const;

/** The 50% rule as the outlook's words say it. */
const HALF_ITS = 'half of its schools';

/** The forecast buckets' lower ends (snow and ice) or warmer ends (feels), by bucket. */
const SNOW_FROM = ['0.5', '2', '4', '6', '9'] as const;
const ICE_FROM = ['0.01', '0.10', '0.25'] as const;
const FEELS_FROM = [10, 0, -10, -20] as const;
const LAST_BUCKET = 13;

/** The hours a slot's cases were counted at (spec-f s. 5), by slot 1 to 7. */
const SLOT_HOURS = [
  '',
  'before 10:30 AM the day before',
  'between 10:30 AM and 1:30 PM the day before',
  'between 1:30 and 4:30 PM the day before',
  'between 4:30 and 7:30 PM the day before',
  'between 7:30 and 10:30 PM the night before',
  'between 10:30 PM and 1:30 AM the night before',
  'between 1:30 and 5 AM the night before',
] as const;

/** A sentence's first letter in capitals. */
function sentenceCase(text: string): string {
  return `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;
}

/**
 * The slot (1 to 7) of a moment for school day `day` in `timeZone`, or 0 from 5 AM on the day
 * (the outlook no longer applies): pipeline/snowlight/predict/outlook_states.py `slot_at`,
 * held to it by the shared golden table (tests/predict/golden/outlook_slots.json).
 */
function outlookSlot(at: Date, day: string, timeZone: string): number {
  const local = localDay(at, timeZone);
  const parts = dateTimeFormat('clock', timeZone).formatToParts(checkInstant(at));
  const minutes = (Number(part(parts, 'hour')) % 24) * 60 + Number(part(parts, 'minute'));
  const dayBefore = dayOf(new Date(parseLocalDate(day).getTime() - MS_PER_DAY), 'UTC');
  if (local > day) return 0;
  if (local === day) return minutes >= 5 * 60 ? 0 : minutes < 90 ? 6 : 7;
  if (local < dayBefore) return 1;
  const edges = [630, 810, 990, 1170, 1350];
  return 1 + edges.filter((edge) => minutes >= edge).length;
}

/**
 * The forecast's snow and ice window on a school day: 00:00 to 18:00 UTC on the day
 * (pipeline/snowlight/predict/ndfd.py window_ends), the periods the outlook counts.
 */
function outlookWindow(day: string): { readonly from: Date; readonly until: Date } {
  const start = parseLocalDate(day).getTime();
  return { from: new Date(start), until: new Date(start + 18 * HOUR_MS) };
}

/**
 * A time on a school day's clock with its weekday: "12 PM Tuesday". Never "today" or
 * "tomorrow": a file stays on screen past midnight, and a weekday stays true.
 */
function onDay(at: Date, zones: Zones): string {
  return `${clock(at, zones)} ${weekday(dayOf(at, zones.school))}`;
}

/** "6 to 9 inches", "up to 2 inches", "3 inches": a range true of every school. */
function wholeInches(low: number, high: number): string {
  return low === 0 && high > 0 ? `up to ${inchWords(high, high)}` : inchWords(low, high);
}

/** Ice in hundredths: "0.10 to 0.23 inches", "up to 0.05 inches". */
function iceInches(low: number, high: number): string {
  const text = (n: number): string => n.toFixed(2);
  if (low === high) return `${text(high)} inches`;
  return low === 0 ? `up to ${text(high)} inches` : `${text(low)} to ${text(high)} inches`;
}

/** How cold, as a range: "−22 to −15 F", "−8 F". */
function degreeRange(low: number, high: number): string {
  if (low === high) return degrees(low);
  const signed = (n: number): string => `${n < 0 ? MINUS : ''}${String(Math.abs(Math.round(n)))}`;
  return `${signed(low)} to ${signed(high)}${NBSP}F`;
}

/** The outlook's line: what is out, the forecast, and how the cases like it ended. */
function outlookReason(input: OutlookInput, district: string, zones: Zones): string {
  const { c0, heads, forecast, scope, share, to, at, day } = input;
  const named = HEADS_UPS[heads];
  const outcome = OUT_BY_FIVE[to];
  if (named === undefined || outcome === undefined || to === c0) {
    throw new RangeError('copy: an outlook names a heads-up or a class it does not have');
  }
  const up = input.points > 0;
  const kind = forecast?.kind ?? 'snow';
  const schools = `${district}’s schools`;
  // "But" only where the forecast goes the other way from what is out: nothing out reads low
  // and something out high; a quiet forecast reads low, and any other the way the chance moved.
  const somethingOut = c0 === 1 || heads > 0;
  const forecastHigh = forecast !== null && up;
  const joined = somethingOut === forecastHigh ? 'and' : 'but';
  let opening: string;
  if (!somethingOut) {
    opening = `No ${NOT_YET[kind]} covers half of ${schools} yet, ${joined}`;
  } else {
    const out =
      c0 === 1 && heads > 0
        ? `A winter advisory and ${named} are out`
        : c0 === 1
          ? 'A winter advisory is out'
          : `${sentenceCase(named)} is out`;
    opening = `${out}, ${joined}`;
  }
  const when = 'the forecast';
  let said: string;
  if (forecast === null) {
    // Quiet: under half reach 0.5 inches of snow, and under half 0.01 inches of ice, each
    // on its own (two halves that need not be the same schools).
    said = `${when} has little or no snow at most of ${schools} and little or no ice at most of them`;
  } else if (forecast.kind === 'feels') {
    said = `${when} has it feeling like ${degreeRange(forecast.low, forecast.high)} at ${onDay(input.busTime, zones)} at ${schools}`;
  } else {
    const { from, until } = outlookWindow(day);
    // From the forecast's own time it counts the snow still to come: "by" the window's end.
    const span = at >= from ? 'by' : `between ${onDay(from, zones)} and`;
    const amount =
      forecast.kind === 'snow'
        ? `${wholeInches(forecast.low, forecast.high)} of snow`
        : `${iceInches(forecast.low, forecast.high)} of ice`;
    said = `${when} has ${amount} at ${schools} ${span} ${onDay(until, zones)}`;
  }
  let where: string;
  if (scope === 'state') {
    const name = STATES.find(([code]) => code === input.state)?.[1];
    if (name === undefined) throw new RangeError('copy: a state share needs its state');
    where = `Across ${name} districts`;
  } else {
    where = scope === 'region' ? `Across districts in ${district}’s region` : 'Across the country';
  }
  let count: string;
  // The ends are exact: 100 is every case (the pipeline sends it only then), 99 nearly all
  // but not all, 1 some but nearly none.
  if (share <= 1) count = 'in almost no case like this';
  else if (share >= 100) count = 'in every case like this';
  else if (share >= 99) count = 'in almost every case like this';
  else {
    const found = shareOf(share);
    count = `in ${found.more ? 'more than ' : ''}${String(found.some)} of ${String(found.of)} cases like this`;
  }
  const by = clock(input.record, zones);
  const ended =
    to === 0
      ? c0 === 1
        ? `the weather service had called off the advisory by ${by}`
        : `nothing was out by ${by}`
      : `${outcome} was out by ${by}`;
  return `${opening} ${said}. ${where}, ${count}, ${ended}.`;
}

/** What the cases an outlook counted had out, as its help line says it (each a 50% value). */
function outlookCasesHad(input: OutlookInput): string {
  const { c0, like } = input;
  const named = HEADS_UPS[like.heads];
  const kind = input.forecast?.kind ?? 'snow';
  const any = 'with or without a watch or a cold weather advisory';
  if (c0 === 0) {
    if (like.heads === 0) return `with no ${NOT_YET[kind]} covering ${HALF_ITS} yet`;
    if (like.heads === ANY_HEADS_UP) {
      return `with no warning or winter advisory covering ${HALF_ITS} yet, ${any}`;
    }
    if (named === undefined) throw new RangeError('copy: no such heads-up');
    return `with ${named} out and no warning or winter advisory covering ${HALF_ITS} yet`;
  }
  if (like.heads === 0) {
    return `with a winter advisory out and no watch or cold weather advisory covering ${HALF_ITS}`;
  }
  if (like.heads === ANY_HEADS_UP) return `with a winter advisory out, ${any}`;
  if (named === undefined) throw new RangeError('copy: no such heads-up');
  return `with a winter advisory and ${named} out`;
}

/** What the cases an outlook counted had forecast, as its help line says it. */
function outlookCasesForecast(low: number, high: number): string {
  const half = 'half or more of its schools forecast';
  if (low === 0 && high === LAST_BUCKET) return 'any forecast';
  if (low === 0 && high === 0) {
    // Quiet: each of the three under half on its own, never one half of schools under all three.
    const under = 'fewer than half of its schools forecast';
    return `${under} 0.5 inches of snow or more, fewer than half 0.01 inches of ice or more and fewer than half a feel of ${degrees(10)} or colder at 7 AM`;
  }
  if (low >= 1 && high <= 5) {
    const upper = high < 5 ? ` but fewer than half ${SNOW_FROM[high] ?? ''} or more` : '';
    return `${half} ${SNOW_FROM[low - 1] ?? ''} inches of snow or more${upper}`;
  }
  if (low >= 6 && high <= 8) {
    const upper = high < 8 ? ` but fewer than half ${ICE_FROM[high - 5] ?? ''} or more` : '';
    return `${half} ${ICE_FROM[low - 6] ?? ''} inches of ice or more${upper}`;
  }
  if (low >= 9 && high <= 12) {
    const at = (bucket: number): string => degrees(FEELS_FROM[bucket - 9] ?? 0);
    const upper = high < 12 ? ` but fewer than half ${at(high + 1)} or colder` : '';
    return `${half} to feel ${at(low)} or colder at 7 AM${upper}`;
  }
  throw new RangeError(`copy: no cases like buckets ${String(low)} to ${String(high)}`);
}

/**
 * The outlook's help line, from the cases it counted: "A case is one district at one hour
 * between 7:30 and 10:30 PM the night before, with no winter storm warning, winter advisory or
 * winter storm watch covering half of its schools yet, and half or more of its schools
 * forecast 6 inches of snow or more but fewer than half 9 or more." True of the cases' 50%
 * values, as the line above it is true of every school.
 */
function outlookHelp(input: OutlookInput, zones: Zones): string {
  const slot = outlookSlot(input.generatedAt, input.day, zones.school);
  const hours = SLOT_HOURS[slot];
  if (slot === 0 || hours === undefined) throw new RangeError('copy: no outlook from 5 AM on');
  const forecast = outlookCasesForecast(input.like.low, input.like.high);
  return `A case is one district at one hour ${hours}, ${outlookCasesHad(input)}, and ${forecast}.`;
}

// The why in plain words (WHY-PLAIN) ------------------------------------------------------
//
// For middle schoolers and parents: under the chance, one plain reason; then "Why 22%", at most
// four short rows that add up to the chance, a total line and a link to the page "How Snowlight
// guesses" (copy-how.ts). Every number comes from the predictions file or the standing file it names
// (pipeline/snowlight/predict/standing.py); the words never compute one. Each sentence is short
// and reads at grade 6 or under (copy-chance.test.ts holds every form to it).

/** The classes a storm-class day is in. */
export type StepClass = 'advisory' | 'warning' | 'cold';

/** The day's alert, as the panel names it, by the base's alert or weather. */
const STEP_ALERTS = {
  winter_storm_warning: 'winter storm warning',
  winter_weather_advisory: 'winter advisory',
  ice_storm_warning: 'ice storm warning',
  blizzard_warning: 'blizzard warning',
  extreme_cold_warning: 'cold warning',
  advisory: 'winter advisory',
  cold: 'cold warning',
  lake_snow: 'lake effect snow warning',
  tropical: 'hurricane or tropical storm warning',
} as const;

export type StepAlert = keyof typeof STEP_ALERTS;

/** A watch, as the panel names it, and what the weather service watches for. */
const WATCH_WORDS = {
  winter_storm_watch: { name: 'winter storm watch', of: 'a big storm' },
  extreme_cold_watch: { name: 'cold watch', of: 'very cold air' },
} as const satisfies Record<WatchKind, Record<'name' | 'of', string>>;

/** A class's words: one alert, many, one day, many days. */
const CLASS_WORDS = {
  warning: {
    alert: 'storm warning',
    plural: 'storm warnings',
    day: 'storm warning day',
    days: 'storm warning days',
  },
  advisory: {
    alert: 'winter advisory',
    plural: 'winter advisories',
    day: 'winter advisory day',
    days: 'winter advisory days',
  },
  cold: {
    alert: 'cold warning',
    plural: 'cold warnings',
    day: 'cold warning day',
    days: 'cold warning days',
  },
} as const satisfies Record<StepClass, Record<'alert' | 'plural' | 'day' | 'days', string>>;

function words(klass: StepClass): (typeof CLASS_WORDS)[StepClass] {
  return CLASS_WORDS[checkKey(CLASS_WORDS, klass, 'class')];
}

function alertOf(alert: string): string {
  return STEP_ALERTS[checkKey(STEP_ALERTS, alert, 'alert')];
}

/** "A winter storm warning", "An ice storm warning". */
function anAlert(alert: string): string {
  return /^[aeiou]/.test(alert) ? `An ${alert}` : `A ${alert}`;
}

/** "a winter advisory", "an ice storm warning". */
function withArticle(text: string): string {
  return /^[aeiou]/.test(text) ? `an ${text}` : `a ${text}`;
}

function capital(text: string): string {
  return text.length === 0 ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** School days a winter: whole from 2, tenths under 2; null at 0.0 ("almost no"). */
function perWinter(days: number): string | null {
  if (!Number.isFinite(days) || days < 0) throw new RangeError('copy: days a winter are 0 or more');
  const tenths = Math.round(days * 10) / 10;
  if (tenths === 0) return null;
  return days >= 2 ? String(Math.round(days)) : String(tenths);
}

type Winters = 'a winter' | 'in 10 winters';
interface SchoolDays {
  readonly n: number;
  readonly over: Winters;
}

/** School days as a count a visitor can picture, never "0.7": whole a winter from 2, or where the
 * tenths are whole (1.0); else over 10 winters ("7 school days in 10 winters"). Null at 0.0. */
function schoolDays(days: number): SchoolDays | null {
  if (perWinter(days) === null) return null;
  if (days >= 2) return { n: Math.round(days), over: 'a winter' };
  const ten = Math.round(days * 10);
  return ten % 10 === 0 ? { n: ten / 10, over: 'a winter' } : { n: ten, over: 'in 10 winters' };
}

/** A typical district's school days in the unit the other count is said in, or null where it is
 * said in the other unit. */
function typicalDays(ref: number, over: Winters): number | null {
  if (over === 'in 10 winters') return ref < 2 ? Math.round(ref * 10) : null;
  const said = schoolDays(ref);
  return said?.over === over ? said.n : null;
}

/** Inches to tenths, a trailing zero dropped: "5.6", "4". */
function inchTenths(value: number): string {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('copy: an amount is 0 or more');
  return String(Math.round(value * 10) / 10);
}

/** "1 inch", "5.6 inches". */
function inchesSaid(value: number): string {
  const said = inchTenths(value);
  return said === '1' ? '1 inch' : `${said} inches`;
}

/** Water freezes at this (F): a day with a lower high stays below freezing. The day after a winter
 * closing is at its highest chance from this high down (`cold` of `model.day_after_high` in
 * pipeline/config/predict.yaml). */
const FREEZING = 32;
/** The day after a winter closing is at its lowest chance from this high on (F): `warm` of
 * `model.day_after_high` in pipeline/config/predict.yaml. */
const THAW = 45;

/** "1 degree", "12 degrees". */
function degreeCount(n: number): string {
  return `${String(n)} ${n === 1 ? 'degree' : 'degrees'}`;
}

/** The 7 AM feel, or a day's high: "12 degrees", "1 degree below zero". */
function degreesSaid(feels: number): string {
  if (!Number.isInteger(feels)) throw new RangeError('copy: a feel is whole degrees');
  return feels < 0 ? `${degreeCount(-feels)} below zero` : degreeCount(feels);
}

/** How a day with a high of 32 degrees or less stays: at 32 itself it is not below freezing. */
function freezingSaid(high: number): string {
  return high < FREEZING ? 'and it stays below freezing' : 'and it does not get above freezing';
}
const COLD_DAYS = 'On cold days like this, more schools stay closed.';
/** Only where a colder day has a higher chance: over 32 and under 45 degrees. */
const COLDER = 'The colder it stays, the higher the chance.';

/**
 * How many of the past days had no school, as a sentence's start, true to the published whole
 * percent: at the floor and the ceiling the pipeline names a base only where its days are under
 * 1 in 20 (or over 19 in 20) with no school (config/predict.yaml almost_share), so those say so.
 */
function shareStart(points: number): string {
  return capital(shareWords(points));
}

/** The same share inside a sentence: "fewer than 1 in 20", "half", "more than 3 in 10". */
function shareWords(points: number): string {
  if (points <= 1) return 'fewer than 1 in 20';
  if (points >= 99) return 'more than 19 in 20';
  const { some, of, more } = shareOf(points);
  const share = some === 1 && of === 2 ? 'half' : `${String(some)} in ${String(of)}`;
  return more ? `more than ${share}` : share;
}

/** At or under this many points a calm day's chance is said to be low. */
const LOW_POINTS = 5;

/** How often, by the published percent: an ordinary day's headline. */
function oftenWords(points: number): readonly [close: string, stay: string] {
  if (points <= 1) return ['almost never close', 'almost never stay closed'];
  if (points <= 20) return ['do not often close', 'do not often stay closed'];
  if (points <= 40) return ['sometimes close', 'sometimes stay closed'];
  if (points <= 60) return ['close about half the time', 'stay closed about half the time'];
  if (points <= 98) return ['close most of the time', 'stay closed most of the time'];
  return ['almost always close', 'almost always stay closed'];
}

/** The amount in a row's left column: "45%" for the start, "+12", "−8", or "0". */
function rowPoints(n: number): string {
  if (!Number.isInteger(n)) throw new RangeError('copy: a row is whole points');
  return n === 0 ? '0' : points(n);
}

function startLabel(now: number): string {
  if (!Number.isInteger(now) || now < 0 || now > 100)
    throw new RangeError('copy: a start is 0 to 100');
  return `${String(now)}%`;
}

/** What a place row says comes: storms, or for cold warning days the cold warnings (a cold
 * snap is not a storm). */
function comeWords(k: StepClass): string {
  return k === 'cold' ? words(k).plural : 'storms';
}

/** A time on the school's clock in plain words: "noon" and "midnight" for 12 PM and 12 AM. */
function plainClock(instant: Date, zones: Zones): string {
  return clock(instant, zones)
    .replace(new RegExp(`^12${NBSP}PM`), 'noon')
    .replace(new RegExp(`^12${NBSP}AM`), 'midnight');
}

/**
 * That the day's alert is out, or, where it is over (the file's ``alert_over``: it ran out or was
 * called off, and still counts for the day), that it was and is no more: never "is out" then.
 * `was`: the weekday it was out for, where it is over; else null. With no day the sentence is of
 * the day the chance is for.
 */
function alertSaid(alert: string, day: string | null, was: string | null): string {
  const named = anAlert(alertOf(alert));
  return was === null
    ? `${named} is out${day === null ? '' : ` for ${day}`}.`
    : `${named} was out for ${was}. It is over now.`;
}

/** What was out over the days off before a first school day back: "A winter advisory was out over
 * the days off." */
function stormOver(storm: DaysOffStorm): string {
  return `${anAlert(alertOf(storm))} was out over the days off.`;
}

/** From this hour on the school's clock most schools are out: an alert that starts then is too late
 * for the day whenever they decide. */
const SCHOOL_OUT_HOUR = 16;

/**
 * What the headline's part does to the chance. Right above it the panel can show which way the
 * chance moved since the forecast before ("Up from 15% yesterday"), while the part is weighed
 * against a usual day here ("less snow than usual, so the chance goes down"): both true, and read
 * together a contradiction. `against`: that line says the other way, so the part keeps the chance
 * where it is.
 */
function moves(up: boolean, against: boolean): string {
  return `${against ? 'That keeps the chance' : 'So the chance goes'} ${up ? 'up' : 'down'}.`;
}

/** The same in the one sentence of what the forecast has: "..., so the chance goes up.", or
 * "... That keeps the chance up." */
function andMoves(said: string, up: boolean, against: boolean): string {
  return against
    ? `${said}. ${moves(up, true)}`
    : `${said}, so the chance goes ${up ? 'up' : 'down'}.`;
}

/**
 * An extreme cold warning day, as the words say it (the file's `cold_start` base; docs/predict.md,
 * "Where an extreme cold warning day starts"): the start follows how many such days a place gets.
 */
export interface ColdStartInput {
  readonly points: number;
  /** What the number rests on: the records of Illinois, Ohio and Missouri where such days are rare
   * (`three_states`), North Dakota's where they are common (`often`; `own` in the state itself),
   * nothing anybody counted in between (`between`), or this winter's own days in the state, set by
   * hand (`winter`). */
  readonly rests: 'three_states' | 'between' | 'often' | 'own' | 'winter';
  /** Cold warning days in a row just before with school on (9: 9 or more). */
  readonly run?: number;
  /** No school on the school day before. */
  readonly after?: true;
  /** The morning feels too warm for all of the start (`part`) or any (`none`), or was not read. */
  readonly felt?: 'part' | 'none' | 'unread';
  /** The stronger alert out beside the cold warning, by its kind or its weather. */
  readonly alert?: AlertKind;
  readonly weather?: CountedWeather;
}

/** The feel at 7 AM (F) from which on a cold warning day's start counts in full, and from which on
 * it does not count: `feels_full` and `feels_none` of `cold_start` in pipeline/config/predict.yaml
 * (held there by pipeline/tests/predict/test_why_steps.py). */
const COLD_FULL = -5;
const COLD_NONE = 15;
/** Where a first such day starts where they are rare, and one after a day off, in points
 * (`rare.first` and `rare.after` there): a start away from its number was moved by this winter's
 * days or by the limit on days off. */
const COLD_RARE = 80;
const COLD_RARE_AFTER = 96;

/** Where the number does not follow the cold but the old lists: the morning is too warm, or was not
 * read. */
function coldUnfelt(cold: ColdStartInput): boolean {
  return cold.felt === 'none' || cold.felt === 'unread';
}

/** Whether a colder morning would raise this start for sure: not where it stands at North Dakota's
 * low number, which is about what the day had, nor at one set by hand. */
function coldFalls(cold: ColdStartInput): boolean {
  return cold.felt === 'part' && (cold.rests === 'three_states' || cold.rests === 'between');
}

/** What the start of a cold warning day rests on, said under the chance. */
function coldRests(cold: ColdStartInput): string {
  const after = cold.after === true;
  switch (cold.rests) {
    case 'three_states':
      return after
        ? 'We look at Illinois, Ohio and Missouri. Schools there stayed closed or remote on more than 9 in 10 days like this.'
        : 'We look at Illinois, Ohio and Missouri. Schools there closed or went remote on about 8 in 10 days like this.';
    case 'between':
      return `We don’t know yet how often schools ${after ? 'stay closed' : 'close'} on such days here.`;
    case 'often':
      return after
        ? COLD_LOW
        : 'Schools in North Dakota get many of them and rarely close for one.';
    case 'own':
      return after ? COLD_LOW : 'Schools in North Dakota rarely close for one.';
    case 'winter':
      return 'We set this start by what schools in this state did this winter.';
  }
}
const COLD_LOW = 'Cold warning days start low here, even after a day off.';

/** That a start is well away from the share of the three states said right before it: this winter's
 * cold days moved it, or the limit on days off did (the start's row says so). */
function coldApart(cold: ColdStartInput): readonly string[] {
  if (cold.rests !== 'three_states' || cold.felt !== undefined) return [];
  const [low, high] = cold.after === true ? [90, 100] : [COLD_RARE - 5, COLD_RARE + 5];
  if (cold.points >= low && cold.points <= high) return [];
  return [`This chance starts ${cold.points < low ? 'lower' : 'higher'} than that.`];
}

/**
 * A very cold morning with no cold warning out, as the words say it (the file's `cold_morning` base;
 * docs/predict.md, "A very cold morning with no warning").
 */
export interface ColdMorningInput {
  /** Where the day starts, in whole percent (its whole chance). */
  readonly points: number;
  /** How cold it is forecast to feel at 7 AM, or null where the file left it out for room. */
  readonly feels: number | null;
  /** On how many school mornings a winter it gets this cold there (0: under half a one), or null. */
  readonly often: number | null;
  /** The number is the state's own. */
  readonly own: boolean;
  /** The cold weather advisory: `new` since the chance the page shows as the last one, or over but
   * still counted. Null: none, or a snow alert names the day and the file says nothing of it. */
  readonly out: 'new' | 'advisory' | 'over' | null;
  /** How many days before school was last on through such a morning. */
  readonly open: number | null;
  /** The snow alert that is out for the day too, by its kind or its weather. */
  readonly alert?: AlertKind;
  readonly weather?: CountedWeather;
}

/** What the lines of a very cold morning need of the page around them. */
export interface ColdMorningSaid {
  /** The line of a watch, or of an alert that starts too late, said first. */
  readonly beside: string | null;
  /** Another winter alert is out now, or starts too late for the day: which one is not known (a cold
   * warning until noon today, say), so nothing is said of a cold warning, and the advisory is said
   * to be this day's (by the weekday the line would read over grade 6). */
  readonly other: boolean;
  /** The page says right above that the chance went up. */
  readonly rose: boolean;
  /** The day by name, where the snow alert is over. */
  readonly was: string | null;
}

/** The coldest feel at 7 AM (F) that school mornings were counted at (pipeline/snowlight/predict/
 * cold_places.py): of a colder one no count is said. It is one of the coldest mornings of its place
 * only where the day starts over 1%: at 1% cold near that comes there about six mornings a winter or
 * more, or it is North Dakota. */
const COLD_COUNTED = -24;

/** The snow or ice that raised a day with no alert of its own. */
const SNOW_OR_ICE = 'The forecast has snow or ice';

/** Why a chance is lowered so that a whole winter's alert days do not come to too many days off, or
 * raised. A raise comes only of the pull toward a typical district's chance (pipeline
 * predict/anchor.py plausibility_pull; none today), so it says that and claims nothing of days off. */
function heldSaid(up: boolean): string {
  return up
    ? 'We raise this chance to bring it nearer to a typical district’s.'
    : 'Chances this high all winter would mean too many days off. So we lower this one.';
}

/** The cold warning days in a row with school on: "the last cold warning day", "the last 3 cold
 * warning days"; the file counts to 9 and no further. */
function coldRun(run: number): string {
  if (!Number.isInteger(run) || run < 1 || run > 9) throw new RangeError('copy: a run is 1 to 9');
  if (run === 1) return 'the last cold warning day';
  return `${run === 9 ? 'at least ' : ''}the last ${String(run)} cold warning days`;
}

/** Whose cold warning days a start is said by: how many a winter, and whether they are its
 * county's. */
export interface ColdPlace {
  readonly days: number | null;
  readonly county: 'school' | 'district' | null;
  readonly d: string;
}

/** How often cold warnings come: "Cold warnings come on about 4 school days in 10 winters here."
 * Not known (no standing file): as often as the start's own kind of place gets them. */
function coldCount(days: number | null, rests: ColdStartInput['rests']): string | null {
  if (days === null) return COLD_OFTEN[rests];
  const said = schoolDays(days);
  if (said === null) return 'Cold warnings almost never come here.';
  return `Cold warnings come on about ${String(said.n)} school ${said.n === 1 ? 'day' : 'days'} ${said.over} here.`;
}
const COLD_OFTEN = {
  three_states: 'Cold warnings are rare here.',
  between: 'Cold warnings come now and then here.',
  often: 'Cold warnings are common here.',
  own: null,
  winter: null,
} as const satisfies Record<ColdStartInput['rests'], string | null>;

/** Where the number comes from, said after how often such days come. */
const COLD_FROM = {
  three_states: 'So we go by what schools did in Illinois, Ohio and Missouri.',
  between: 'So we start between the numbers for places with few and places with many.',
  often: 'So we go by what schools in North Dakota did.',
  own: 'We go by what schools in North Dakota did.',
  winter: 'This winter’s cold days in this state made us change our old start.',
} as const satisfies Record<ColdStartInput['rests'], string>;
/** A first day away from the number of the three states. The limit only ever lowers one. */
const COLD_HIGHER = 'This winter’s cold days moved it up.';
const COLD_LOWER = 'This winter’s cold days or our limit on days off moved it down.';

/** The headline reason (WHY-PLAIN 3b): the part that moved the chance most, in its own words. */
const headline = {
  // "When one comes" is one alert. "Close more", not "more often", which reads at grade 6.3 of a
  // winter advisory.
  moreOwn: (d: string, k: StepClass) =>
    `${d} gets more ${words(k).plural} than a typical district. Places like that close less often when one comes.`,
  fewerOwn: (d: string, k: StepClass) =>
    `${d} gets fewer ${words(k).plural} than a typical district. Places like that close more when one comes.`,
  /** "This county" is the school's or the district's own: a district with only charter or online
   * schools borrows its county's days too. */
  moreCounty: (k: StepClass) =>
    `A typical district in this county gets lots of ${words(k).plural}. Places like that close less often when one comes.`,
  fewerCounty: (k: StepClass) =>
    `A typical district in this county gets few ${words(k).plural}. Places like that close more when one comes.`,
  region: (k: StepClass, up: boolean, against = false) =>
    `Districts in this part of the country close ${up ? 'more' : 'less'} on ${words(k).days}. ${moves(up, against)}`,
  held: heldSaid,
  snow: (up: boolean, against = false) =>
    andMoves(`The forecast has ${up ? 'more' : 'less'} snow than usual here`, up, against),
  ice: (against = false) => andMoves('The forecast has ice', true, against),
  cold: (day: string, against = false) =>
    andMoves(`It will be very cold at 7 AM${day}`, true, against),
  saidOpen: (d: string) => `${d} said school is on, so the chance is low.`,
  /** What the district itself did on past storm days, only where its two counts bear it out. */
  history: (d: string, up: boolean, against = false) =>
    `${d} had no school ${up ? 'more' : 'less'} often than districts near it. ${moves(up, against)}`,
  start: (alert: string, day: string, over = false) =>
    over
      ? `${anAlert(alertOf(alert))} was out for ${day}. It is over now, but it still sets this chance.`
      : `${alertSaid(alert, day, null)} That sets this chance.`,
  /** Where the part that moved it most cannot be said in its own words (how often the alerts
   * come, against the side its sign takes): never that the alert alone sets the chance. */
  parts: (alert: string, day: string, over = false) =>
    `${alertSaid(alert, day, over ? day : null)} The parts below add up to this chance.`,
  /** A day with no winter alert (the chain's ``none``): what the chance leaves out (`snowy`: the
   * forecast's snow or ice raised it, the snow-follow switch), never how
   * often schools close (the record counts a no-reason closing on such a day as unknown, so
   * its 1% is the floor, not a measured rate; docs/predict.md, "Alert-day candidates against
   * our competitor's board (modelfix)"). "Low" only where it is. */
  calm: (p: number, snowy = false, against = false) =>
    snowy
      ? `No winter warning or advisory is out. ${andMoves(SNOW_OR_ICE, true, against)}`
      : p <= LOW_POINTS
        ? 'No winter warning or advisory is out, so the chance is low. Floods, thunderstorms, wind and fog do not change it.'
        : 'No winter warning or advisory is out. Floods, thunderstorms, wind and fog do not change this chance.',
  /** The day after a day off (``none_after``: with ``serve.anchor`` on, an advisory day after a
   * day off is a class day, so only a no-alert day takes this base), with no claim of how often
   * schools stay closed (the record holds 1 such day of 2). */
  after: (day: string, p: number, snowy = false, against = false) =>
    snowy
      ? `School was off ${closedWhen(day)}. No winter warning or advisory is out now. ${andMoves(SNOW_OR_ICE, true, against)}`
      : p <= LOW_POINTS
        ? `School was off ${closedWhen(day)}. No winter warning or advisory is out now, so the chance is low.`
        : `School was off ${closedWhen(day)}. No winter warning or advisory is out now.`,
  alertDays: (alert: string, p: number, was: string | null = null) =>
    `${alertSaid(alert, null, was)} Schools here ${oftenWords(p)[0]} on days like this.`,
  /** A day with no alert of its own while a winter alert is out now (it ends before the day or
   * starts too late to count): never "No winter warning or advisory is out". Only the forecast's
   * raise is said; with none, no headline. The day after a winter closing by its forecast high says
   * its snow or ice this way too, where no watch or late alert has. */
  calmOut: (snowy = false, against = false) =>
    snowy ? andMoves(SNOW_OR_ICE, true, against) : null,
  /** The day after a day off (``day_after``) while a winter alert is out now. */
  afterOut: (day: string, snowy = false, against = false) =>
    snowy
      ? `School was off ${closedWhen(day)}. ${andMoves(SNOW_OR_ICE, true, against)}`
      : `School was off ${closedWhen(day)}.`,
  /** A day with no alert of its own on which a winter alert starts too late to count (at 9 AM or
   * later): which, when, and that the chance leaves it out, as most schools have decided by then
   * or, from SCHOOL_OUT_HOUR on, are out ("decide before then" is an odd reason for 9 PM).
   * The words follow the school's clock at `now`: the weekday is named on every day but the
   * alert's own ("starts at 10 AM on Tuesday", then "starts at 10 AM"; never "today", as a school
   * page is read later than it is written), and from its hour on it "started". No `now`: the time
   * alone. `snowy`: the forecast's snow or ice raised the day. */
  late: (alert: string, at: Date, now: Date | null, zones: Zones, snowy = false) => {
    const day = dayOf(at, zones.school);
    const on = now === null || dayOf(now, zones.school) === day ? '' : ` on ${weekday(day)}`;
    const starts = now !== null && now.getTime() >= at.getTime() ? 'started' : 'starts';
    const why =
      localHour(at, zones.school) >= SCHOOL_OUT_HOUR
        ? 'Most schools are out by then'
        : 'Most schools decide before then';
    return [
      `${anAlert(alertOf(alert))} ${starts} at ${plainClock(at, zones)}${on}.`,
      `${why}, so it does not raise this chance.`,
      ...(snowy ? ['The snow or ice in the forecast does raise it.'] : []),
    ].join(' ');
  },
  /** A day with no alert that counts, for which a watch is out: which one, for which day (always
   * its weekday, never "today"), what it is about, and what the chance does if it turns into a
   * warning. `rise`: it goes up in every district (`goes`), or in nearly every one (`can`); null:
   * a warning would not raise the day, and then nothing is said of it.
   * `snowy`: the forecast's snow or ice raised the day already; `against`: as :func:`moves`'. The
   * words claim nothing they hedge: the house style has no "may". */
  watch: (
    alert: WatchKind,
    day: string,
    rise: 'goes' | 'can' | null,
    snowy = false,
    against = false,
  ) => {
    const { name, of } = WATCH_WORDS[checkKey(WATCH_WORDS, alert, 'watch')];
    const up = rise === 'can' ? 'can go up' : 'goes up';
    return [
      `${anAlert(name)} is out for ${day}. The National Weather Service is watching for ${of}.`,
      ...(snowy ? [andMoves(SNOW_OR_ICE, true, against)] : []),
      ...(rise === null
        ? []
        : [`If the watch turns into a warning, ${snowy ? `it ${up} more` : `this chance ${up}`}.`]),
    ].join(' ');
  },
  /** The day after a winter closing, from a state's own school records (a ``state_record``
   * base): what happened the school day before, and how often that state's districts stay closed
   * the next day ("more than 3 in 10" at 32%, true to the whole percent). `borrowed`: a
   * district of another state, told plainly that the number is that state's record. */
  afterRecord: (day: string, state: RecordState, p: number, borrowed = false) =>
    borrowed
      ? `School was closed or remote for winter weather ${closedWhen(day)}. In ${recordName(state)}, ${levelShare(p)} districts have no school ${nextDaySaid(day, true)}. We use ${recordName(state)}’s number here.`
      : `School was closed or remote for winter weather ${closedWhen(day)}. In ${RECORD_STATE_NAMES[checkKey(RECORD_STATE_NAMES, state, 'state')]}, ${levelShare(p)} districts have no school ${nextDaySaid(day, true)}.`,
  /** The day after a winter closing by its forecast high (an ``after_high`` base): that school was
   * off, how warm the day gets, and what that does. At 32 degrees or less the chance is at its
   * highest, so colder does not raise it; from 45 degrees on it is at its lowest (pipeline
   * ``model.day_after_high``); only in between does each degree move it. Null: no high was read,
   * as on every such day in Alaska and Hawaii, so the words promise none. `snowy`: the forecast's
   * snow or ice raised the day. It raises to a number of its own whatever the high, so there a
   * degree colder need not add and the high is said alone. */
  afterHigh: (day: string, high: number | null, snowy = false) => {
    const off = `School was off ${closedWhen(day)}`;
    if (high === null) {
      return `${off}. We have no forecast high for ${weekday(day)}. So the chance starts at a set number.`;
    }
    if (high <= FREEZING) {
      return `${off}, ${freezingSaid(high)}. The forecast high is ${degreesSaid(high)}. ${COLD_DAYS}`;
    }
    if (high >= THAW) {
      return `${off}, but it warms up to ${degreesSaid(high)}. On days this warm, most schools open again.`;
    }
    const said = `${off}. The forecast high is ${degreesSaid(high)}.`;
    return snowy ? said : `${said} ${COLDER}`;
  },
  /** An alert day right after a winter closing at the chance of its forecast high, which it
   * starts no lower than: the closing and the cold, which set the chance, and the alert. The rule
   * holds up no day as warm as 45 degrees, so such a high is said alone. `was`: as alertSaid's. */
  highFloor: (day: string, high: number, named: string, was: string | null = null) => {
    const off = `School was off ${closedWhen(day)}`;
    const alert =
      was === null ? `${anAlert(alertOf(named))} is out too.` : alertSaid(named, null, was);
    if (high <= FREEZING) return `${off}, ${freezingSaid(high)}. ${alert} ${COLD_DAYS}`;
    const said = `${off}. The forecast high is ${degreesSaid(high)}. ${alert}`;
    return high < THAW ? `${said} ${COLDER}` : said;
  },
  /** The first school day after days off that a winter storm was out over, from a state's own
   * school records (a ``days_off`` base): what was out, and how often that state's districts have
   * no school on such a day ("more than 2 in 5" at 42%, true to the whole percent). */
  daysOff: (state: RecordState, storm: DaysOffStorm, p: number) =>
    `${stormOver(storm)} In ${recordName(state)}, ${levelShare(p)} districts have no school the first day back.`,
  /** An alert day from a state's own school records (a ``state_record`` base with an alert or
   * a weather): the alert, and how often that state's districts have no school on such days
   * ("more than 1 in 3" at 39%, true to the whole percent). */
  alertRecord: (
    day: string,
    state: RecordState,
    named: RecordAlert | RecordWeather,
    after: boolean,
    p: number,
    was: string | null = null,
  ) =>
    `${after ? `School was off ${closedWhen(day)}. ` : ''}${alertSaid(named, null, was)} In ${recordName(state)}, ${levelShare(p)} districts have no school on days like this.`,
  /** An extreme cold warning day (a ``cold_start`` base): the alert, then what its number comes
   * from: another state's schools, that nobody has counted here, the days in a row with school, or
   * the forecast where the morning is not that cold. `was`: as alertSaid's, of the cold warning. A
   * stronger alert beside it is the row's to say: the file does not tell whether that one is over. */
  coldStart: (day: string, cold: ColdStartInput, was: string | null = null) => {
    const { run, felt } = cold;
    const alert = alertSaid('cold', null, was);
    const start = cold.after === true ? `School was off ${closedWhen(day)}. ${alert}` : alert;
    if (felt === 'none') {
      return `${start} It will feel like ${degreesSaid(COLD_NONE)} or warmer at 7 AM. So the chance starts low.`;
    }
    if (felt === 'unread') {
      return `${start} We have no forecast of how cold it will feel at 7 AM. So the chance starts low.`;
    }
    if (run !== undefined) {
      return `${start} School was on for ${coldRun(run)}. So this chance starts lower.`;
    }
    return [
      start,
      coldRests(cold),
      ...(coldFalls(cold)
        ? [
            `It will feel warmer than ${degreesSaid(COLD_FULL)} at 7 AM. So this chance starts lower.`,
          ]
        : coldApart(cold)),
    ].join(' ');
  },
  /** A very cold morning with no cold warning out (a ``cold_morning`` base): the snow alert beside
   * it, how cold it feels, the cold weather advisory, how often it gets this cold here, the last such
   * morning with school, and that nobody has counted it here. A line whose case is not there is left
   * out. */
  coldMorning: (
    day: string,
    cold: ColdMorningInput,
    { beside, other, rose, was }: ColdMorningSaid,
  ) => {
    const { feels, often, out, open } = cold;
    const named = cold.alert ?? cold.weather ?? null;
    return [
      beside,
      ...(named === null
        ? []
        : [
            alertSaid(named, was === null ? weekday(day) : null, was),
            'But the cold sets this chance.',
          ]),
      feels === null
        ? 'It will be very cold at 7 AM.'
        : `It will feel like ${degreesSaid(feels)} at 7 AM.`,
      out === null
        ? named === null && !other
          ? 'No cold warning is out.'
          : null
        : out === 'over'
          ? // Of no day: from 6 PM on one counts for the next day, and it may end before midnight.
            'A cold weather advisory was out. It is over now, but it still sets this chance.'
          : out === 'new' && rose
            ? 'A cold weather advisory is out now.'
            : other
              ? 'A cold weather advisory is out for that day.'
              : 'A cold weather advisory is out, not a warning.',
      often === null
        ? feels !== null && feels < COLD_COUNTED && cold.points > 1
          ? 'This is one of the coldest mornings here.'
          : null
        : often === 0
          ? 'Cold like this is very rare here on school mornings.'
          : `It gets this cold here about ${often === 1 ? 'one school morning' : `${String(often)} school mornings`} a winter.`,
      open === null
        ? null
        : `School was open on ${weekday(daysBefore(day, open))}, and it was just as cold then.`,
      cold.own || named !== null
        ? null
        : 'We don’t know yet how often schools here close for cold like this.',
    ]
      .filter((text) => text !== null)
      .join(' ');
  },
  /** An alert day right after a winter closing at a state's record of the day after (its
   * ``floor`` of ``day_after``): what happened the school day before, the alert, how often that
   * state's districts stay closed the next day, and then that the chance starts at that number or
   * higher.
   * `borrowed`: a district of another state, told plainly that the number is that state's. */
  afterFloor: (
    day: string,
    state: RecordState,
    named: string,
    p: number,
    borrowed: boolean,
    was: string | null = null,
  ) =>
    `School was closed or remote for winter weather ${closedWhen(day)}. ${alertSaid(named, null, was)} In ${recordName(state)}, ${levelShare(p)} districts have no school ${nextDaySaid(day, true)}. The chance starts at least that high.${borrowed ? ` We use ${recordName(state)}’s number here.` : ''}`,
  /** An ice storm or blizzard warning day at a state record's advisory days' share (its
   * ``floor``): the alert, which days we look at (row.ordRecordAlert's own, never "like this": this
   * day's alert is another), how often that state's districts have no school on them, and then that
   * the chance starts at that number or higher. */
  floorRecord: (
    day: string,
    state: RecordState,
    alert: FloorAlert,
    after: boolean,
    p: number,
    was: string | null = null,
  ) =>
    `${after ? `School was off ${closedWhen(day)}. ` : ''}${alertSaid(alert, null, was)} We look at winter advisory days${after ? ' right after a day off' : ''}. In ${recordName(state)}, ${levelShare(p)} districts have no school on them. The chance starts at least that high.`,
};

/** That an alert's day starts at the share just said or higher. */
function startsThatHigh(alert: string): string {
  return `With ${withArticle(alertOf(alert))}, the chance starts at least that high.`;
}

/** How far the forecast can lower a chance, said where it went that far. */
const FORECAST_LOW = 'The National Weather Service forecast can lower the chance only this far.';

/** The rows' sentences (WHY-PLAIN 3d), `{end}` filled by the caller's clock. */
const row = {
  start: (alert: string, day: string, now: number, over = false) =>
    `${alertSaid(alert, day, over ? day : null)} Days like that start at ${String(now)}%.`,
  /** The start row's line in build.startLine's place on a day whose alert is over, where the
   * headline names another part. The row's title names the alert ("Winter storm warning"). */
  startOver: (now: number) =>
    `This alert is over now, but the chance still starts at ${startLabel(now)}.`,
  startMoved: (prior: number) => `This winter’s storms changed it from ${String(prior)}%.`,
  placeOwn: (d: string, f: number, k: StepClass) => {
    const said = perWinter(f);
    return said === null
      ? `In a winter, ${d} has almost no school days with a ${words(k).alert}.`
      : `In a winter, ${d} has about ${said} school ${said === '1' ? 'day' : 'days'} with a ${words(k).alert}.`;
  },
  placeCountyWhy: (d: string) =>
    `${d} has only charter or online schools. So we use the districts in its county.`,
  placeCountyPrivate: 'For a private school, we use the districts in its county.',
  placeCounty: (f: number, k: StepClass) => {
    const said = perWinter(f);
    return said === null
      ? `A typical district there has almost no school days with a ${words(k).alert}.`
      : `A typical district there has about ${said} school ${said === '1' ? 'day' : 'days'} a winter with a ${words(k).alert}.`;
  },
  placeRef: (ref: number) =>
    `A typical district in the US that gets them has about ${perWinter(ref) ?? '0'} of those days.`,
  /** After build.placeCount, whose last words are school days: "of them" would be those days, so
   * the alerts are named. */
  placeMore: 'Districts that get more of these alerts close less often when one comes.',
  placeFewer: 'Districts that get fewer of these alerts close more often when one comes.',
  placeSame: 'That is about the same as a typical district.',
  /** Under a title that says "This part of the country", which is where "here" is: one line on a
   * phone, where two would run the card over its 1,250 px (e2e/app.spec.ts). */
  placeRegion: (less: boolean, join: 'also' | 'but' | null) =>
    `${join === 'but' ? 'But districts' : 'Districts'} here ${join === 'also' ? 'also ' : ''}close ${less ? 'less' : 'more'} on days like this.`,
  down: 'So the chance goes down.',
  up: 'So the chance goes up.',
  notHabit: (d: string, k: StepClass) =>
    `This is about how often ${comeWords(k)} come, not what ${d} did on them.`,
  notHabitPrivate: (k: StepClass) =>
    `This is about how often ${comeWords(k)} come, not what this school did on them.`,
  snow: (s: number, end: string) =>
    s === 0
      ? `The forecast shows no snow by ${end}.`
      : s < 1
        ? `The forecast shows under 1 inch of snow by ${end}.`
        : `The forecast shows at least ${inchesSaid(s)} of snow by ${end}.`,
  half: (d: string, kind: 'snow' | 'under' | 'ice' | 'cold') =>
    kind === 'cold'
      ? `At least half of ${d}’s schools get this cold.`
      : kind === 'under'
        ? `At least half of ${d}’s schools get less than 1 inch.`
        : `Half of ${d}’s schools get at least this much.`,
  mainOnly: 'We leave out its charter and online schools.',
  usual: (u: number, b: number | null) =>
    b === null
      ? `About ${inchesSaid(u)} is usual here on days like this.`
      : `About ${inchTenths(b)} to ${inchesSaid(u)} is usual here on days like this.`,
  /** The snow's part by its sign alone, where the amounts as shown do not take its side (LR-V5). */
  snowMoves: (up: boolean) => `This snow ${up ? 'raises' : 'lowers'} the chance.`,
  same: 'This forecast has about that much, so its snow does not change it.',
  high: 'Each extra inch adds a little less.',
  /** The forecast met its lower bound (`held` "low"): less snow would not lower the chance more. */
  low: FORECAST_LOW,
  capped: 'Days like this never go higher than storm warning days with this forecast.',
  iceJoined: (i: string | null) =>
    i === null
      ? 'The forecast also shows a little ice.'
      : `The forecast also shows at least ${i} ${inchWord(i)} of ice.`,
  iceSmall: 'The ice adds less than 1%.',
  snowSmall: 'The snow changes it by less than 1%.',
  coldSmall: 'The cold adds less than 1%.',
  iceAdds: 'Ice adds to the chance.',
  coldLine: (feels: number, day: string) =>
    `At 7 AM${day} it will feel like ${degreesSaid(feels)} or colder.`,
  coldAdds: 'That adds a little.',
  /** The same with the ice or the cold there, which would raise it and does not. */
  lowNoChange: (ice: boolean, cold: boolean) =>
    `${FORECAST_LOW} The ${ice && cold ? 'ice and cold do' : ice ? 'ice does' : 'cold does'} not bring it back up.`,
  floorSnow: 'The National Weather Service forecast’s snow can lower the chance only this far.',
  ice: (i: string | null, end: string) =>
    i === null
      ? `The forecast shows a little ice by ${end}.`
      : `The forecast shows at least ${i} ${inchWord(i)} of ice by ${end}.`,
  coldRow: 'Very cold mornings raise the chance a little.',
  /** An older file, made while an alert day waited for its 9 PM read (`fc` 0, until the change of
   * Dec 21, 2026). No day waits for an hour any more, so none is named. */
  wait: 'The National Weather Service forecast is not in this chance yet.',
  offAll: 'The National Weather Service forecast is not in any chance right now.',
  unread:
    'The National Weather Service forecast did not come in this time. So it is not in this chance.',
  limit:
    'The National Weather Service forecast is left out of this chance. With it, a winter would have too many days off.',
  /** The kind of day has no usual snow here: no past forecast of one (`fc` 8), or no amount that
   * balances its days (`fc` 9), so only what is true of both is said. */
  noPast:
    'We have no usual snow to compare with here. So the National Weather Service forecast is left out.',
  coldDay:
    'The National Weather Service forecast does not change a cold warning day. The cold is the warning.',
  blizzard:
    'The National Weather Service forecast does not change a blizzard warning day. Wind matters as much as snow, and we do not count wind.',
  tropical:
    'The National Weather Service forecast does not change a hurricane or tropical storm warning day. Its danger is not snow.',
  privateDay: 'The National Weather Service forecast does not change a private school’s chance.',
  saidOpen: (d: string) => `${d} said school is on, so the chance drops this far.`,
  ordFrom: (who: string) => `This chance comes from past days like this. We look at ${who}.`,
  ordOwn: (d: string) => `This chance comes from ${d}’s own past days like this.`,
  ordCalm: 'Those are days with no winter warning or advisory.',
  ordAfter: 'Those are days right after a day with no school for snow.',
  /** The day after a winter closing, from a state's own school records. `late`: a winter alert
   * starts on this day too late to count, and the panel names it, so the days are not said to have
   * none at all. `watch`: the same where the panel names a watch, which those days may have had. */
  ordRecord: (state: RecordState, late = false, watch = false) =>
    `This chance comes from ${recordName(state)}’s list of school days lost to weather. We look at the school day after a day off for winter weather. No winter ${watch && !late ? 'warning or advisory' : 'alert'} was out ${late ? 'before school ' : ''}on those days.`,
  /** A state's record of the day after, lent to a district of another state. */
  ordLent: (state: RecordState) => `We use ${recordName(state)}’s list in other states too.`,
  /** The day after a winter closing by its forecast high, from Missouri's own school records. A
   * high not read starts at the share of all those days, said as :func:`ordRecord` says it. `lower`:
   * a state that starts lower (`here`: one that Missouri's list or its own calendars speak for). A
   * state at Missouri's level but Missouri says :func:`ordLent` too. */
  ordHigh: (p: number, high: number | null, lower: boolean | 'here', late = false, watch = false) =>
    [
      high === null && !lower
        ? `${row.ordRecord('MO', late, watch)} ${row.ordRecordShare(p, true)}`
        : 'This chance comes from Missouri’s list of school days lost to weather. We look at the school day after a day off for winter weather.',
      ...(high === null ? [] : [row.ordHighEnds()]),
      ...(lower ? [lower === 'here' ? row.ordHighHere : row.ordHighLower] : []),
    ].join(' '),
  /** The two highs the chance stops at: it moves only between them. A function, as every sentence
   * here that is put together: one made while the file loads keeps all of `row` in the small script
   * of a school's page (tests/pages-live-size.test.ts), which says none of it. */
  ordHighEnds: () =>
    `The chance is highest when the day’s high is ${String(FREEZING)} degrees or less. It is lowest at ${String(THAW)} degrees or more.`,
  /** An alert day at the chance of its forecast high. No share stands before it, so it says what
   * the day is held to: the same day with no alert. */
  ordHighFloor: (named: string, p: number) =>
    `With no alert, this day starts at ${startLabel(p)}. ${startsThatHigh(named)}`,
  ordHighLower: 'In most other states, fewer schools stay closed a second day, so we start lower.',
  /** The same in Missouri or Kentucky: the record there shows no fewer, so it gives no such reason
   * (pipeline `model.day_after_high`: `mo_ky` over 0, or a Kentucky not in `full`). */
  ordHighHere: 'We start lower here than that list says.',
  /** The first school day after days off that a winter storm was out over, from a state's own
   * school records: where the chance comes from, and which days. The record counts the days after
   * any of the three storm warnings as one. `late` and `watch`: as :func:`ordRecord`'s. */
  ordDaysOff: (state: RecordState, storm: DaysOffStorm, late = false, watch = false) => {
    const was =
      storm === 'advisory'
        ? withArticle(alertOf(storm))
        : 'a winter storm, ice storm or blizzard warning';
    return `This chance comes from ${recordName(state)}’s list of school days lost to weather. Those are first days back after ${was}. ${
      late
        ? 'They had no winter alert before school.'
        : watch
          ? 'They had no winter warning or advisory.'
          : 'They had no winter alert.'
    }`;
  },
  /** An alert day from a state's own school records: where the chance comes from, and which
   * days ("We look at winter advisory days, right after a day with no school."). */
  ordRecordAlert: (state: RecordState, named: RecordAlert | RecordWeather, after: boolean) =>
    `This chance comes from ${recordName(state)}’s own list of school days lost to weather. We look at ${recordDays(named)}${after ? ', right after a day with no school' : ''}.`,
  /** An alert day from another state's own school records: how its days compare, then the start.
   * No share of its days: the number leans toward the other states' where its records hold few.
   * `floor`: an ice storm or blizzard warning day at the state's winter advisory days' start.
   * `over`: the alert is over and the headline does not say so. */
  ordLevel: (state: string, side: LevelSide, p: number, floor: boolean, over = false) => {
    const days = floor ? 'winter advisory days' : 'days like this';
    const said = `In ${stateSaid(state)}, ${days} close ${LEVEL_SAID[checkKey(LEVEL_SAID, side, 'side')]}.`;
    if (over) return `${row.startOver(p)} ${said}`;
    return floor
      ? `${said} They start at ${startLabel(p)}, so this day does too.`
      : `${said} So the chance starts at ${startLabel(p)}.`;
  },
  /** How many of the days a state's list counts had no school, after the sentences that name
   * them. `again`: they are days right after a day off. */
  ordRecordShare: (points: number, again: boolean) =>
    `School was off ${again ? 'again ' : ''}on ${shareWords(points)} of them.`,
  /** The start of an extreme cold warning day: how often they come here (`days` a winter, from the
   * standing file; null: not known), what the number is where they come that often, and what else
   * moved it. `county`: they are its county's, for a private school or for `d`, a district of only
   * charter or online schools. */
  coldStart: (
    cold: ColdStartInput,
    { days, county, d }: ColdPlace = { days: null, county: null, d: '' },
  ): string => {
    const { points: at, rests, run, felt } = cold;
    if (coldUnfelt(cold)) {
      return [
        // The days in a row may hold the number under the lists' own.
        ...(run === undefined ? ['This start comes from past school closing lists.'] : []),
        felt === 'none'
          ? `It goes up only when it feels colder than ${degreesSaid(COLD_NONE)} at 7 AM.`
          : 'A forecast for that hour can raise it.',
      ].join(' ');
    }
    // A stronger alert beside it (never where the cold does not count: that alert's own start is the
    // higher one then).
    const other = cold.alert ?? (cold.weather === 'cold' ? null : (cold.weather ?? null));
    const beside =
      other === null
        ? []
        : [`${anAlert(alertOf(other))} would start lower. So the cold sets this chance.`];
    // Only a start that counts in full, with no days in a row, is said against the three states'.
    const full = rests === 'three_states' && run === undefined && felt === undefined;
    const moved = !full
      ? 0
      : cold.after === true
        ? Math.min(at - COLD_RARE_AFTER, 0)
        : at - COLD_RARE;
    return [
      ...(county === 'school' ? [row.placeCountyPrivate] : []),
      ...(county === 'district' ? [row.placeCountyWhy(d)] : []),
      coldCount(days, rests),
      COLD_FROM[rests],
      ...(Math.abs(moved) > 2 ? [moved > 0 ? COLD_HIGHER : COLD_LOWER] : []),
      ...(felt === 'part' && rests !== 'often' && rests !== 'own'
        ? [
            `The colder it feels at 7 AM, the more this counts. It counts in full at ${degreesSaid(COLD_FULL)}.`,
          ]
        : []),
      ...beside,
    ]
      .filter((text) => text !== null)
      .join(' ');
  },
  /** The start of a very cold morning with no cold warning out: how it follows the cold, what the
   * snow alert beside it would do, and what lowers it. One that starts as low as any day does
   * (North Dakota's own number, and cold that a place gets often) says only that. None out is said
   * of the morning alone: one may be out right now for today, or start later on the day. */
  coldMorning: (day: string, cold: ColdMorningInput): string => {
    if (cold.points <= 1) return 'No day starts lower than this.';
    const named = cold.alert ?? cold.weather ?? null;
    return [
      'The rarer such cold is here, the higher this day starts.',
      ...(named === null ? [] : [`${anAlert(alertOf(named))} would start lower.`]),
      ...(cold.out === null && named === null
        ? [`With no cold weather advisory out for 7 AM ${weekday(day)}, it starts much lower.`]
        : []),
      ...(cold.open === null
        ? []
        : ['School was open in such cold just before. That lowers it too.']),
    ].join(' ');
  },
  /** An ice storm or blizzard warning day at a state record's advisory days' share, said right
   * after that share ("With an ice storm warning, the chance starts at least that high."). */
  ordFloor: (alert: FloorAlert) => startsThatHigh(alert),
  /** An alert day right after a winter closing at a state's record of the day after, said right
   * after its share ("With a winter advisory, the chance starts at least that high."). */
  ordAfterFloor: (named: string) => startsThatHigh(named),
  ordAlert: (alert: string) => `Those are days with ${withArticle(alertOf(alert))}.`,
  ordShare: (points: number, own: boolean) =>
    own
      ? `${shareStart(points)} of them had no school.`
      : `${shareStart(points)} of those days had no school.`,
  fallbackStart: (alert: string, day: string, d: string, at: number, over = false) =>
    `${alertSaid(alert, day, over ? day : null)} For ${d}, days like that start at ${String(at)}%.`,
};

/** Whose past days an ordinary day's chance counts, after "We look at". The sentence names no
 * school or district, so each place is "this" one, never "its". */
const ordinaryWho = {
  nearby: (d: string) => `districts near ${d}`,
  county: () => 'districts in this county',
  state: () => 'districts in this state',
  region: () => 'districts in this part of the country',
  nation: () => 'districts across the country',
};
const ordinaryWhoPrivate = {
  nearby: () => 'private schools near here',
  county: () => 'private schools in this county',
  state: () => 'private schools in this state',
  region: () => 'private schools in this part of the country',
  nation: () => 'private schools across the country',
};

function ordinaryWhoOf(scope: string, d: string, school: boolean): string {
  return school
    ? ordinaryWhoPrivate[checkKey(ordinaryWhoPrivate, scope, 'pool')]()
    : ordinaryWho[checkKey(ordinaryWho, scope, 'pool')](d);
}

// The lines the plain rows word one by one (WHY-PLAIN B3): every line a default row can show
// that is not the forecast's snow, ice or cold amounts (and those too on a bus-hour timing day,
// a private school's day, an ordinary day, or a file with no forecast fields), in short plain
// sentences with degrees in words. Each says what today's sentence says (`reason`), true to the
// same fields; copy-chance.test.ts holds every form to grade 6 and the banned words.

/** "12 degrees", "15 to 22 degrees below zero": a feel, or a range of feels, in words. */
function feelsSaid(low: number, high: number): string {
  const lo = Math.round(low);
  const hi = Math.round(high);
  if (lo === hi) return degreesSaid(lo);
  if (lo >= 0) return `${String(lo)} to ${degreeCount(hi)}`;
  if (hi < 0) return `${String(-hi)} to ${String(-lo)} degrees below zero`;
  return `${String(-lo)} below zero to ${degreeCount(hi)}`;
}

/** The way a line moves the chance, said last: nothing at 0. */
function signSaid(points: number): string[] {
  return points > 0 ? [row.up] : points < 0 ? [row.down] : [];
}

/** When snow falls against the buses: "just before the buses go out". */
function restSaid(start: Date, end: Date, buses: Date): string {
  const rest = timingRest(start, end, buses);
  return rest === 'after the buses are out' || rest === 'while the buses are out'
    ? rest
    : `${rest} go out`;
}

/** The district's record in storms like this, as recordSentence counts it, in plain words: a
 * day closed or remote is a day with no school. */
function recordPlain(record: RecordCount, subject: string): string {
  recordSentence(record, subject);
  const { closed, remote, days, inches: least } = record;
  const did = remote === 0 ? 'closed' : remote === closed ? 'went remote' : 'had no school';
  const snow = `${inchWords(least, least)} of snow or more`;
  if (days === 1) {
    return closed === 1
      ? `${subject} ${did} the last time it got ${snow}.`
      : `${subject} stayed open the last time it got ${snow}.`;
  }
  const whose = subject === 'It' ? 'its' : `${subject}’s`;
  const count =
    closed === days
      ? days === 2
        ? 'both'
        : 'all of them'
      : closed === 0
        ? 'none of them'
        : `${String(closed)} of them`;
  return `We looked at ${whose} last ${String(days)} days with ${snow}. It ${closed === 0 ? 'closed on none of them' : `${did} on ${count}`}.`;
}

/** What a district next door did, in a kid's words. */
const DONE_SAID = {
  closed: 'closed',
  delayed: 'started late',
  remote: 'went remote',
  earlyDismissal: 'let out early',
} as const;

/** The alerts an outlook's cases ended with, by OUT_BY_FIVE's index, as the panel names them. */
const OUT_SAID = [
  '',
  'a winter advisory',
  'a hurricane or tropical storm warning',
  'a cold warning',
  'a lake effect snow warning',
  'a winter storm warning',
  'an ice storm warning',
  'a blizzard warning',
] as const;

/** The heads-ups by index, as the panel names them. */
const HEADS_SAID = [
  '',
  'a winter storm watch',
  'a cold watch',
  'a cold weather advisory',
  'a hurricane watch',
  'a tropical storm watch',
] as const;

/** How many of an outlook's cases, from the published whole percent, in a sentence's middle. */
function casesSaid(share: number): string {
  if (share <= 1) return 'almost none';
  if (share >= 100) return 'all';
  if (share >= 99) return 'almost all';
  const { some, of, more } = shareOf(share);
  const said = some === 1 && of === 2 ? 'half' : `${String(some)} in ${String(of)}`;
  return more ? `over ${said}` : said;
}

/** The outlook's line in plain words: what is out, the forecast, how times like it ended. */
function outlookSaid(input: OutlookInput, district: string, zones: Zones): string[] {
  const { c0, heads, forecast, scope, share, to, at, day } = input;
  const named = HEADS_SAID[heads];
  const outcome = OUT_SAID[to];
  if (named === undefined || outcome === undefined || to === c0) {
    throw new RangeError('copy: an outlook names a heads-up or a class it does not have');
  }
  const said: string[] = [];
  if (c0 === 1) {
    said.push(heads > 0 ? `A winter advisory and ${named} are out.` : 'A winter advisory is out.');
  } else if (heads > 0) {
    said.push(`${capital(named)} is out.`);
  } else {
    said.push(`Most of ${district}’s schools have no winter warning, advisory or watch yet.`);
  }
  if (forecast === null) {
    said.push(
      'The forecast has little or no snow at most of its schools.',
      'It has little or no ice at most of them.',
    );
  } else if (forecast.kind === 'feels') {
    said.push(
      `At ${onDayPlain(input.busTime, zones)}, it will feel like ${feelsSaid(forecast.low, forecast.high)}.`,
    );
  } else {
    const { from, until } = outlookWindow(day);
    const amount =
      forecast.kind === 'snow'
        ? `${wholeInches(forecast.low, forecast.high)} of snow`
        : `${iceInches(forecast.low, forecast.high)} of ice`;
    said.push(
      `The forecast has ${amount} at its schools.`,
      at >= from
        ? `That much falls by ${onDayPlain(until, zones)}.`
        : `That much falls from ${onDayPlain(from, zones)} to ${onDayPlain(until, zones)}.`,
    );
  }
  let where: string;
  if (scope === 'state') {
    const name = STATES.find(([code]) => code === input.state)?.[1];
    if (name === undefined) throw new RangeError('copy: a state share needs its state');
    where = `in ${name}`;
  } else {
    where = scope === 'region' ? 'in this part of the country' : 'across the country';
  }
  said.push(`We looked at past times like this ${where}.`);
  const by = plainClock(input.record, zones);
  const many = casesSaid(share);
  said.push(
    to === 0
      ? c0 === 1
        ? `By ${by}, ${many} no longer had a winter advisory.`
        : `By ${by}, ${many} still had nothing out.`
      : `By ${by}, ${many} had ${outcome}.`,
  );
  return said;
}

/** A time with its weekday in plain words: "noon Tuesday", "7 AM Wednesday". */
function onDayPlain(at: Date, zones: Zones): string {
  return `${plainClock(at, zones)} ${weekday(dayOf(at, zones.school))}`;
}

/** The day a time of the forecast names after it while today's same time is still to come (a day
 * off or more: tomorrow's forecast is in the chance from the morning on), as in "by 1 PM Tuesday"
 * and "At 7 AM Tuesday"; `short` for a row's title on a phone, "by 1 PM Tue". Else nothing. */
function ahead(at: Date, now: Date, zones: Zones, short = false): string {
  if (at.getTime() - now.getTime() < 24 * HOUR_MS) return '';
  return ` ${format.dateTimeFormat(short ? 'weekdayShort' : 'weekday', zones.school).format(at)}`;
}

/** What an outlook's times had out, in plain sentences (each a 50% value). */
function outlookHadSaid(input: OutlookInput): string[] {
  const { c0, like } = input;
  const named = HEADS_SAID[like.heads];
  if (c0 === 0) {
    if (like.heads === 0)
      return ['It had no winter warning, advisory or watch for half its schools.'];
    if (like.heads === ANY_HEADS_UP) {
      return [
        'It had no warning or winter advisory for half its schools.',
        'Some had a watch or a cold weather advisory, and some did not.',
      ];
    }
    if (named === undefined) throw new RangeError('copy: no such heads-up');
    return [`It had ${named} out.`, 'It had no warning or winter advisory for half its schools.'];
  }
  if (like.heads === 0) {
    return [
      'It had a winter advisory out.',
      'It had no watch or cold weather advisory for half its schools.',
    ];
  }
  if (like.heads === ANY_HEADS_UP) {
    return ['It had a winter advisory out.', 'Some also had a watch or a cold weather advisory.'];
  }
  if (named === undefined) throw new RangeError('copy: no such heads-up');
  return [`It had a winter advisory and ${named} out.`];
}

/** What an outlook's times had in the forecast, in plain sentences. */
function outlookForecastSaid(low: number, high: number): string[] {
  if (low === 0 && high === LAST_BUCKET) return ['Times with any forecast count.'];
  if (low === 0 && high === 0) {
    return [
      'Fewer than half its schools had a forecast of 0.5 inches of snow or more.',
      'Fewer than half had 0.01 inches of ice or more.',
      'Fewer than half would feel 10 degrees or colder at 7 AM.',
    ];
  }
  if (low >= 1 && high <= 5) {
    return [
      `Half its schools or more had a forecast of ${SNOW_FROM[low - 1] ?? ''} inches of snow or more.`,
      ...(high < 5 ? [`Fewer than half had ${SNOW_FROM[high] ?? ''} inches or more.`] : []),
    ];
  }
  if (low >= 6 && high <= 8) {
    return [
      `Half its schools or more had a forecast of ${ICE_FROM[low - 6] ?? ''} inches of ice or more.`,
      ...(high < 8 ? [`Fewer than half had ${ICE_FROM[high - 5] ?? ''} inches or more.`] : []),
    ];
  }
  if (low >= 9 && high <= 12) {
    const at = (bucket: number): string => degreesSaid(FEELS_FROM[bucket - 9] ?? 0);
    return [
      `It would feel ${at(low)} or colder at 7 AM.`,
      'That is at half or more of its schools.',
      ...(high < 12 ? [`Fewer than half would feel ${at(high + 1)} or colder.`] : []),
    ];
  }
  throw new RangeError(`copy: no cases like buckets ${String(low)} to ${String(high)}`);
}

/** The outlook's help line in plain words: what one of its times is. */
function outlookHelpSaid(input: OutlookInput, zones: Zones): string {
  const slot = outlookSlot(input.generatedAt, input.day, zones.school);
  const hours = SLOT_HOURS[slot];
  if (slot === 0 || hours === undefined) throw new RangeError('copy: no outlook from 5 AM on');
  return [
    'Each time is one district at one hour.',
    `The hour is ${hours}.`,
    ...outlookHadSaid(input),
    ...outlookForecastSaid(input.like.low, input.like.high),
  ].join(' ');
}

/** One line of the why in plain words, its way up or down said last. */
function lineSaid(input: ReasonInput, district: string, now: Date, zones: Zones): string {
  points(input.points);
  const zone = zones.school;
  const said: string[] = [];
  switch (input.kind) {
    case 'snow_total': {
      const than = input.points > 0 ? 'more' : 'less';
      const most =
        input.against === 'advisory'
          ? 'most winter advisory days bring'
          : input.against === 'here'
            ? 'is usual here'
            : input.against === 'storms'
              ? 'most storms bring'
              : null;
      const until = input.until ?? null;
      const { low, high } = input;
      if ((low === null) !== (high === null)) throw new RangeError('copy: half a snow range');
      if (high === 0 && input.overnight) throw new RangeError('copy: no snow overnight');
      const when = input.overnight
        ? ' overnight'
        : until === null
          ? ''
          : ` by ${plainClock(until, zones)}${ahead(until, now, zones)}`;
      if (low === null || high === null || (input.said === true && most !== null)) {
        // The chart gives the amount (`said`), or the forecast leaves the range: the comparison.
        if (low === null && input.overnight) throw new RangeError('copy: overnight with no amount');
        if (most === null) {
          if (input.charted !== true) throw new RangeError('copy: no amount and no comparison');
          said.push(
            input.points < 0
              ? `We count how much snow the forecast has${when}.`
              : `The forecast has snow${when}.`,
          );
        } else {
          const by = input.said === true ? '' : when;
          said.push(`The forecast has ${than} snow${by} than ${most.replace(/ bring$/, '')}.`);
        }
      } else {
        if (high === 0 && most === null) throw new RangeError('copy: no snow with no comparison');
        said.push(
          `The forecast has ${high === 0 ? 'no new snow' : `${inchWords(low, high)} of snow`}${when}.`,
        );
        if (most !== null) said.push(`That is ${than} than ${most}.`);
      }
      if (input.record !== null) said.push(recordPlain(input.record, 'It'));
      break;
    }
    case 'record':
      said.push(recordPlain(input.record, district));
      break;
    case 'neighbors': {
      const { count, status } = input;
      if (!Number.isInteger(count) || count < 1) {
        throw new RangeError(`copy: ${String(count)} districts next door`);
      }
      const done = DONE_SAID[checkKey(DONE_SAID, status, 'status')];
      if (input.otherwise === true) {
        said.push(
          count === 1
            ? 'A district next door posted about school.'
            : 'Districts next door posted about school.',
        );
      } else if (input.said === true) {
        // The timeline names them.
        said.push(count === 1 ? `A district next door ${done}.` : `Districts next door ${done}.`);
      } else if (input.names === null || input.names.length === 0) {
        said.push(
          count === 1
            ? `A district next door ${done}.`
            : `${String(count)} districts next door ${done}.`,
        );
      } else {
        said.push(`Next door, ${names(input.names)} ${done}.`);
      }
      break;
    }
    case 'timing':
    case 'snow_hours': {
      if (input.end.getTime() <= input.start.getTime()) {
        throw new RangeError('copy: the snow ends before it starts');
      }
      if (input.kind === 'timing' && input.said === true && input.buses !== null) {
        // The chart gives its hours.
        said.push(`The heaviest snow falls ${restSaid(input.start, input.end, input.buses)}.`);
        break;
      }
      const span = `${hourSpan(input.start, input.end, zones)}${ahead(input.end, now, zones)}`;
      said.push(
        input.kind === 'timing'
          ? `The heaviest snow falls from ${span}.`
          : `Snow falls from ${span}.`,
      );
      if (input.buses !== null) {
        said.push(`That is ${restSaid(input.start, input.end, input.buses)}.`);
      }
      break;
    }
    case 'wind_chill':
      // The bus stop's feel; `at` is when the forecast was issued, never said.
      said.push(
        input.feelsLike === null || input.said === true
          ? 'It will be cold at the bus stop.'
          : `It will feel like ${feelsSaid(input.feelsLike, input.feelsLike)} at the bus stop.`,
      );
      break;
    case 'cold':
      said.push(
        input.said === true
          ? `It will be cold at the bus stop ${weekday(input.day)} morning.`
          : `It will feel like ${feelsSaid(input.feelsLike, input.feelsLike)} at the bus stop ${weekday(input.day)} morning.`,
      );
      break;
    case 'snow_stops': {
      const at = plainClock(input.at, zones);
      const buses = input.buses?.getTime() ?? null;
      if (input.at.getTime() <= now.getTime()) {
        const full = dayOf(input.at, zone) < input.day;
        said.push(
          input.said === true ? 'The snow has stopped.' : `The snow stopped at ${at}.`,
          full ? 'The plows get a full day.' : 'The plows get a head start.',
        );
      } else if (buses !== null && input.at.getTime() > buses) {
        said.push(`Snow keeps falling until ${at}.`, 'That is after the buses go out.');
      } else if (buses !== null && input.at.getTime() === buses) {
        said.push(
          input.busesSaid === true
            ? 'The snow ends as the buses go out.'
            : `The snow ends at ${at}, as the buses go out.`,
        );
      } else {
        said.push(`The snow ends by ${at}.`, 'The plows get a head start.');
      }
      break;
    }
    case 'sun': {
      const before = dayOf(new Date(parseLocalDate(input.day).getTime() - MS_PER_DAY), 'UTC');
      const today = dayOf(now, zone);
      if (today < before) {
        said.push(`The forecast has sun ${weekday(before)} afternoon.`, 'Sun helps melt the ice.');
      } else if (today > before) {
        said.push(
          today === input.day
            ? 'Sun yesterday afternoon helped melt the ice.'
            : `Sun ${weekday(before)} afternoon helped melt the ice.`,
        );
      } else if (localHour(now, zone) < 15) {
        said.push('The forecast has sun this afternoon.', 'Sun helps melt the ice.');
      } else {
        said.push('Sun earlier today helped melt the ice.');
      }
      break;
    }
    case 'icy_roads':
      said.push(`Side streets stay icy after ${inchWords(input.inches, input.inches)} of snow.`);
      break;
    case 'ice': {
      const until = input.until ?? null;
      said.push(
        until === null
          ? 'The forecast has freezing rain.'
          : `The forecast has freezing rain by ${plainClock(until, zones)}${ahead(until, now, zones)}.`,
      );
      if (input.inches !== null) {
        // Under a twentieth of an inch the amount reads 0, and it does leave ice.
        said.push(
          tenths(input.inches) === '0'
            ? 'It leaves a little ice.'
            : `It leaves ${inchWords(input.inches, input.inches)} of ice.`,
        );
      }
      break;
    }
    case 'said_open':
      said.push(`${district} said school is on.`);
      break;
    case 'trial':
      said.push(trialSaid(input.state, input.days));
      break;
    case 'outlook':
      said.push(...outlookSaid(input, district, zones));
      break;
  }
  return [...said, ...signSaid(input.points)].join(' ');
}

/** The one fold's lines: each part a joined row adds, then the row's total. */
const partWords = {
  standing: 'How often these alerts come here',
  region: 'This part of the country',
  held: 'A limit on days off',
  snow: 'Snow',
  ice: 'Ice',
  cold: 'Cold at 7 AM',
  sum: 'Together',
};

/** A gap of half an inch or more of snow, in plain inches: "half an inch" under 0.75, then whole
 * ones, "1 inch", "3 inches". */
function snowGapSaid(gap: number): string {
  if (gap < 0.75) return 'half an inch';
  const whole = Math.round(gap);
  return whole === 1 ? '1 inch' : `${String(whole)} inches`;
}

/** "inch" after a said "1", else "inches" (never "1 inches"). */
function inchWord(said: string): string {
  return said === '1' ? 'inch' : 'inches';
}

/** The kind of day a line row is, as its short title (WHY-V2 V2: no two rows alike). */
const LINE_TITLES = {
  snow_total: 'Snow',
  record: 'Its own past closings',
  neighbors: 'Districts next door',
  timing: 'Heaviest snow',
  snow_hours: 'Hours of snow',
  wind_chill: 'Wind chill at the bus stop',
  cold: 'Cold at the bus stop',
  snow_stops: 'When the snow ends',
  sun: 'Sun before the day',
  icy_roads: 'Icy side streets',
  ice: 'Ice',
  said_open: 'Said school is on',
  outlook: 'The outlook',
  trial: 'This winter’s alert days',
} as const;

/**
 * The Why card as the build-up (WHY-V2, Direction A): one bar a step from the start to the
 * total, a row only for a part that moved the chance, one quiet line for every part that did
 * not, and the district's past days of the kind, what is different first (COPY-RULES 1 to 5).
 */
const build = {
  total: 'All together',
  /** The track's scale under the total: 0%, 50% and 100%. */
  scale: (): readonly string[] => [0, 50, 100].map((n) => `${String(n)}%`),
  /** The start row: the day's alert, or what kind of day it is. */
  startTitle: (alert: string) => capital(alertOf(alert)),
  startCalm: 'No winter alert',
  /** A day with no alert of its own while a winter alert is out now. */
  startCalmOut: 'No winter alert for this day',
  /** The same, where the alert out starts on the day itself, too late to count for it. */
  startLate: 'No winter alert before school',
  /** The same, where a watch is out for the day. */
  startWatch: 'No warning or advisory for this day',
  startAfter: 'Right after a day with no school',
  /** The first school day after days off that a winter storm was out over. */
  startDaysOff: 'First day back after a storm',
  startColdMorning: 'A very cold morning',
  /** What the row's number is: the chance every such day starts at (`now`, the row's own), before
   * the rows below change it. */
  startLine: (k: StepClass, now: number) =>
    `The chance starts at ${startLabel(now)} on a ${words(k).day}.`,
  /** How often the kind of alert comes here, by the side it falls on; "common" and "rare" only
   * at twice or half the typical district. */
  placeTitle: (k: StepClass, more: boolean, f: number, ref: number) =>
    perWinter(f) === perWinter(ref)
      ? `How often ${words(k).plural} come here`
      : more
        ? f >= 2 * ref
          ? `${capital(words(k).plural)} are common here`
          : `${capital(words(k).plural)} come more often here`
        : f <= ref / 2
          ? `${capital(words(k).plural)} are rare here`
          : `${capital(words(k).plural)} come less often here`,
  /**
   * How many school days a winter have such an alert, then the same of a typical district: "About
   * 11 school days a winter. That is 8 times as many as a typical district gets." Two short
   * sentences, as one reads over grade 6. Under 2 a winter it is said over 10 winters, so no
   * visitor meets "0.7 days" (schoolDays). The typical district's own number is named only in the
   * same unit. "Less than half" only where both the count and the two numbers as said are under
   * half; "half" at half, exactly or as said (0.7 of 1.4, 2 of 4). Equal counts take no side: on
   * a school's page (pages/history.ts) thousands of districts get just what a typical one does.
   */
  placeCount: (f: number, ref: number) => {
    const said = perWinter(f);
    const typical = Number(perWinter(ref) ?? '0');
    const own: SchoolDays = schoolDays(f) ?? { n: 0, over: ref < 2 ? 'in 10 winters' : 'a winter' };
    const start =
      own.n === 0
        ? `Almost none ${own.over}.`
        : `About ${String(own.n)} school ${own.n === 1 ? 'day' : 'days'} ${own.over}.`;
    const than = (many: string, named = ''): string =>
      `${start} That is ${many} ${named}a typical district gets.`;
    const ratio = ref > 0 ? f / ref : 1;
    const times = Math.round(ratio);
    if (said !== null) {
      if (ratio >= 2) return than(`${times === 2 ? 'twice' : `${String(times)} times`} as many as`);
      if (ratio < 0.5 && Number(said) / typical < 0.5) return than('less than half as many as');
      if (ratio <= 0.5) return than('half as many as');
    }
    if (f === ref) return than('about the same as');
    const side = f > ref ? 'more than' : 'less than';
    const other = typicalDays(ref, own.over);
    if (other === own.n) return than(own.n === 0 ? 'about the same as' : `a bit ${side}`);
    return than(side, other === null || other === 0 ? '' : `the ${String(other)} `);
  },
  /** What the district itself did on past storm days, beside the districts near it. */
  historyTitle: (d: string) => `What ${d} did before`,
  /** How they move the chance. `beside`: under the block that says it closes about as much as the
   * districts near it, or the other way: the counts are totals, and this is worked out by storm. */
  historyLine: (up: boolean, beside: boolean) =>
    beside
      ? `Storm by storm, that still ${up ? 'raises' : 'lowers'} this chance a bit.`
      : `Next to districts nearby, storm by storm, that ${up ? 'raises' : 'lowers'} this chance.`,
  /** The same with its counts: its storm days with no school (`home`: some of them at home), then
   * about how many of the same days the districts near it had none. */
  historyCounts: (none: number, days: number, home: number, near: number) => {
    const whole = [none, days, home, near].every((n) => Number.isInteger(n) && n >= 0);
    if (!whole || days < 2 || none > days || home > none || near > days)
      throw new RangeError('copy: a district’s past days add up');
    const off = `No school${home > 0 ? ' in the building' : ''}`;
    const own =
      none === 0
        ? `School was on for all ${String(days)} storm days.`
        : none === days
          ? `${off} on all ${String(days)} storm days.`
          : `${off} on ${String(none)} of ${String(days)} storm days.`;
    const nearby =
      near === 0
        ? 'almost none of them'
        : near === days
          ? 'nearly all of them'
          : `about ${String(near)} of the same ${String(days)}`;
    return `${own} Nearby: ${nearby}.`;
  },
  regionTitle: 'This part of the country',
  heldTitle: (up: boolean) => (up ? 'Nearer to a typical district' : 'A limit on days off'),
  heldLine: heldSaid,
  /** The snow by the window's end, floored to tenths over its schools, hence "About". */
  snowTitle: (s: number, end: string) =>
    s === 0
      ? `No snow by ${end}`
      : s < 1
        ? `Under 1 inch of snow by ${end}`
        : `About ${inchesSaid(s)} of snow by ${end}`,
  /** How the forecast differs from the usual, by its side and size, for the two amounts as the
   * panel shows them, in tenths (LR-V5): "more than twice" and "less than half" only when they
   * hold as shown, "twice" and "half" at exactly so, "about the" when they show the same, and the
   * usual named only when it says more than 0. */
  snowGap: (s: number, u: number) => {
    const said = inchTenths(u);
    const usual = `${said} ${inchWord(said)} usual here`;
    const named = said !== '0';
    // Whole tenths, so the edges are exact.
    const a = Math.round(Number(inchTenths(s)) * 10);
    const b = Math.round(Number(said) * 10);
    const gap = Math.abs(a - b) / 10;
    // A usual shown as 0 is never named, so nothing shown can disagree with "a bit".
    if (a === b) return named ? `About the ${usual}.` : 'A bit less than usual here.';
    if (a > b) {
      if (named && a > 2 * b) return `More than twice the ${usual}.`;
      if (named && a === 2 * b) return `Twice the ${usual}.`;
      if (named && 4 * a >= 7 * b) return `Almost twice the ${usual}.`;
      if (gap >= 0.5) return `About ${snowGapSaid(gap)} more than usual here.`;
      return named ? `A bit more than the ${usual}.` : 'A bit more than usual here.';
    }
    if (2 * a < b) return `Less than half the ${usual}.`;
    if (2 * a === b) return `Half the ${usual}.`;
    if (gap >= 0.5) return `About ${snowGapSaid(gap)} less than usual here.`;
    return `A bit less than the ${usual}.`;
  },
  /** At least this much ice, as today's ice sentence says it. */
  iceTitle: (i: string | null, end: string) =>
    i === null ? `A little ice by ${end}` : `At least ${i} ${inchWord(i)} of ice by ${end}`,
  coldTitle: (day: string) => `Cold at 7 AM${day}`,
  saidOpenTitle: (d: string) => `${d} said school is on`,
  saidOpenLine: 'So the chance drops this far.',
  lineTitle: (kind: string) => LINE_TITLES[checkKey(LINE_TITLES, kind, 'line')],
  /** The one quiet line for the parts that did not move the chance (COPY-RULES 1), the ice and
   * cold that joined a snow row that folded named with the snow. Each sentence says that the thing
   * does not change the chance; how often the alerts come is its own, as one for both runs over 15
   * words. */
  still: (
    k: StepClass,
    place: boolean,
    snow: 'usual' | 'plain' | null,
    joined: 'ice' | 'cold' | 'both' | null = null,
  ): string | null => {
    const often = `How often ${words(k).plural} come here does not change the chance.`;
    // The National Weather Service forecast's snow (S4): the test step reads another forecast,
    // so "the snow does not change the chance" alone would be false beside its row. Always its
    // snow, never the whole forecast: its cold or ice can have a row of its own above.
    const nws = 'The National Weather Service forecast';
    if (snow === null) return place ? often : null;
    const what =
      joined === 'both' ? 'snow, ice or cold' : joined === null ? 'snow' : `snow or ${joined}`;
    const usual = snow === 'usual' ? ' The snow is about usual here.' : '';
    return place
      ? `${often} ${nws}’s ${what} does not change it.${usual}`
      : `${nws}’s ${what} does not change the chance.${usual}`;
  },
  /** The quiet line of an extreme cold warning day: its forecast counts by the cold alone. */
  coldStill: 'The National Weather Service forecast’s snow and ice do not change this chance.',
  /** A place's past days of one kind, on its page (src/pages/history.ts): plain counts. */
  recordTitle: (d: string, k: StepClass) => `${d}’s past ${words(k).days}`,
  recordLead: (noSchool: number, of: number) => {
    if (!Number.isInteger(noSchool) || !Number.isInteger(of) || noSchool < 0 || noSchool > of)
      throw new RangeError('copy: a complete record adds up');
    if (of < SAY_ALL_FROM) return `No school on ${String(noSchool)} of ${String(of)}.`;
    if (noSchool === of) return `No school on all ${String(of)}.`;
    if (noSchool === 0) return `School on all ${String(of)}.`;
    return `No school on ${String(noSchool)} of ${String(of)}.`;
  },
  keyClosed: (n: number) => `Closed ${String(n)}`,
  keyRemote: (n: number) => `Remote ${String(n)}`,
  keySchool: (n: number) => `School ${String(n)}`,
  /**
   * The districts near it on those same days (`near`, their shares with no school on each,
   * summed), as a count beside its own: which of the two is more is for the reader to see, and
   * never that a school's own days are too few (the owner, Nov 30). One day is said by its share.
   */
  recordNear: (of: number, near: number) => {
    if (!Number.isInteger(of) || of < 1 || !(near >= 0 && near <= of))
      throw new RangeError('copy: the districts near it are counted on its own days');
    if (of > 1)
      return `Districts near it had no school on about ${String(Math.round(near))} of those ${String(of)} days.`;
    if (near === 0.5) return 'Half the districts near it had no school that day.';
    return near > 0.5
      ? 'Most districts near it had no school that day.'
      : 'Most districts near it had school that day.';
  },
  /**
   * A closings-only record: how many days of the title's kind the lists show, then on how many of
   * them `d` closed. The last sentence is why that number looks high, so none where it closed on
   * none. Never that days are missing or too few (the owner, Nov 30).
   */
  recordLists: (d: string, closed: number, of: number) => {
    if (!Number.isInteger(closed) || !Number.isInteger(of) || of < 1 || closed < 0 || closed > of)
      throw new RangeError('copy: the lists show each day it closed');
    const own =
      of === 1
        ? closed === 1
          ? 'closed that day'
          : 'did not close that day'
        : closed === 0
          ? 'closed on none of them'
          : closed < of
            ? `closed on ${String(closed)} of them`
            : of === 2
              ? 'closed on both of them'
              : `closed on all ${String(of)}`;
    const said = `Past closing lists show ${String(of)} of these days. ${d} ${own}.`;
    return closed === 0 ? said : `${said} Those lists show mostly days off.`;
  },
};

/** From how many days of one kind a record says "on all" of them. */
const SAY_ALL_FROM = 5;

/** The why in plain words, as chanceFormat.plain holds it. */
const plain = /* @__PURE__ */ deepFreeze({
  build,
  alertOf,
  words,
  perWinter,
  inchTenths,
  shareStart,
  oftenWords,
  rowPoints,
  startLabel,
  clock: plainClock,
  ahead,
  line: lineSaid,
  outlookHelp: outlookHelpSaid,
  why: (n: number) => `Why ${String(n)}%`,
  total: (n: number) => `Add these up and you get ${String(n)}%.`,
  totalLabel: (n: number) => `= ${String(n)}%`,
  headline,
  row,
  ordinaryWhoOf,
  part: partWords,
});

export const chanceFormat = /* @__PURE__ */ deepFreeze({
  weekday,
  chanceOn,
  waiting,
  chanceNumber,
  points,
  shortTime,
  clock,
  zoneAfter,
  zoneName,
  hourSpan,
  moved,
  countdown,
  momentTime,
  neighborPosted,
  inState,
  district,
  usuallyAnnounces,
  weatherEvent,
  inches,
  degrees,
  announcesKey,
  announcesWidest,
  heaviestKey,
  busesKey,
  endKey,
  nightSummary,
  chartSummary,
  delayInstead,
  shareOf,
  baseReason,
  reason,
  outlookHelp,
  outlookSlot,
  outlookWindow,
  plain,
});

export type ChanceFormat = typeof chanceFormat;

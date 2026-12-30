/**
 * What a forecast in predictions/latest.json says beyond its chances, for the
 * school panel's chance section (pipeline/snowlight/schemas/predictions.py):
 * the run before, when the district usually announces and its buses run, the
 * night hour by hour, how the chance adds up, the district's record and the
 * weather that already happened.
 *
 * Each part is read on its own and checked here as the schema states it,
 * the checks across parts too: each reason's points on the side its weather
 * pushes, the timing reason on the chart's heaviest hours, the districts next
 * door in the reason among the district's neighbors, and the district's times
 * on the day forecast in its own time zone. The file leaves every part at its
 * default out (a null, a false, an empty list; base.CompactModel), so a missing
 * part reads as that default; a part that is there but not what the schema says
 * reads as null (an event is left out), and the rest still shows: the headline
 * never waits on a chart. Whether the sum adds up to the
 * chance is the view's to check (app/chance.ts), since that is where the
 * number and its sum meet.
 */

import { format } from '../copy-format';
import { parseInstant } from '../state/instant';
import { nightOf } from './night';
import type { NightDetail } from './night';
import type {
  AlertKind,
  AlertRecordState,
  CountedWeather,
  LateAlert,
  LocalDate,
  Status,
  WatchKind,
} from '../types/generated';

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR_MS = 3_600_000;
const MAX_HOURS = 36;
const MAX_INDEX = 4_294_967_294;
const STATUS_COUNT = 4;
/** Status codes (types/generated Status): a closing or a remote day next door only adds. */
const CLOSED = 0;
const REMOTE = 2;
const SCOPES = ['nearby', 'county', 'state', 'region', 'nation'] as const;
/** Whose recorded days a pooled base counts: districts', or private schools' only (C3). */
const POOLED_OF = ['districts', 'private_schools'] as const;
/** How often a district gets a storm class's alerts against most districts (a class base). */
const STANDINGS = ['usual', 'more', 'fewer'] as const;
/** The states whose own school records count the day after a winter closing (a
 * `state_record` base's `state`). */
const RECORD_STATES = ['MO'] as const;
/** The alert, or the weather of a class that mixes codes, a state record's alert day names. */
const RECORD_ALERTS = ['winter_storm_warning'] as const;
const RECORD_WEATHERS = ['advisory', 'cold'] as const;
/** The other states whose alert days start from their own school records (a `state_record` base
 * too): their number is a level, not a count of days, so it is never said as one. */
const LEVEL_KEYS = { IL: true, ND: true, OH: true, RI: true, SC: true } as const satisfies Record<
  Exclude<AlertRecordState, 'MO'>,
  true
>;
const LEVEL_STATES = Object.keys(LEVEL_KEYS) as readonly LevelState[];
/** What such a day names: a state's storm warning days are counted as one, whichever is out. */
const LEVEL_WEATHERS = ['advisory', 'cold', 'lake_snow'] as const;
/** The alerts whose days start no lower than a state record's advisory days (its `floor`). */
const FLOOR_ALERTS = ['ice_storm_warning', 'blizzard_warning'] as const;
/** The alerts an alert class day names where it starts no lower than a state's record of the
 * day after (its `floor` of `day_after`): a class of one alert kind (else it names its weather). */
const DAY_AFTER_ALERTS = ['winter_storm_warning', 'ice_storm_warning', 'blizzard_warning'] as const;
/** What was out over the days off just before a first school day back (a `days_off` base's
 * `storm`): the strongest of them, never an alert of the day itself. */
const DAYS_OFF_STORMS = [
  'advisory',
  'winter_storm_warning',
  'ice_storm_warning',
  'blizzard_warning',
] as const;
/** What stands behind the start of an extreme cold warning day (`cold_start`), and why it does not
 * count in full: every value the pipeline writes (ColdStartBase). */
const COLD_RESTS = ['three_states', 'between', 'often', 'own', 'winter'] as const;
const COLD_FELT = ['part', 'none', 'unread'] as const;
/** The most cold warning days in a row a start names (9: 9 or more). */
const COLD_RUN = 9;
/** What a very cold morning with no cold warning out says of the cold weather advisory
 * (`cold_morning`): every value the pipeline writes (ColdMorningBase). */
const COLD_OUT = ['new', 'advisory', 'over'] as const;
/** The bounds of what else it says: the feel at 7 AM, the school mornings a winter, the days back. */
const COLD_FEELS = [-99, 20] as const;
const COLD_OFTEN = 99;
const COLD_BACK = 7;
const ALERTS: readonly AlertKind[] = [
  'winter_storm_warning',
  'winter_weather_advisory',
  'ice_storm_warning',
  'blizzard_warning',
  'extreme_cold_warning',
];
/**
 * The weather a base with no one alert kind names its days by ("winter advisory days"): every
 * value of the contract's enum, which `satisfies` holds complete, so a new one fails the
 * type check instead of dropping the why section of forecasts that name it.
 */
const WEATHER_KEYS = {
  advisory: true,
  cold: true,
  lake_snow: true,
  tropical: true,
} as const satisfies Record<CountedWeather, true>;
export const WEATHERS = Object.keys(WEATHER_KEYS) as readonly CountedWeather[];
/** The winter alerts a day names as starting too late for it (`alert_from`): the whole enum. */
const LATE_ALERT_KEYS = {
  winter_storm_warning: true,
  ice_storm_warning: true,
  blizzard_warning: true,
  advisory: true,
  cold: true,
  lake_snow: true,
} as const satisfies Record<LateAlert, true>;
export const LATE_ALERTS = Object.keys(LATE_ALERT_KEYS) as readonly LateAlert[];
/** The watches a day names (`watch`): the whole enum. */
const WATCH_KEYS = {
  winter_storm_watch: true,
  extreme_cold_watch: true,
} as const satisfies Record<WatchKind, true>;
export const WATCHES = Object.keys(WATCH_KEYS) as readonly WatchKind[];
/** The forecast highs a day after a winter closing can name (whole degrees F). */
const HIGH_FROM = -70;
const HIGH_TO = 135;
/** An alert counts for a school day when it starts before this hour on it, on the school's clock. */
const ALERT_COUNTS_UNTIL_HOUR = 9;

/** The run before this one: its chance of no school, and when it was made. */
export interface PreviousRun {
  readonly noSchool: number;
  readonly at: Date;
}

/** One measure an hour, from `start` to the bus hour. */
export interface HoursDetail {
  readonly kind: 'snow_total' | 'wind_chill';
  readonly start: Date;
  readonly values: readonly number[];
  /** The total's range at the bus hour (snow only), or null. */
  readonly range: { readonly low: number; readonly high: number } | null;
  /** The hours the snow falls fastest, by position, or null. */
  readonly heavy: { readonly first: number; readonly last: number } | null;
}

/** Where the districts of a pooled base are, around the district. */
export type PoolScope = (typeof SCOPES)[number];

/** Whose recorded days a pooled base counts. */
export type PoolOf = (typeof POOLED_OF)[number];

/** A state whose own school records count the day after a winter closing. */
export type RecordState = (typeof RECORD_STATES)[number];

/** A state other than Missouri whose alert days start from its own school records. */
export type LevelState = keyof typeof LEVEL_KEYS;

/** What was out over the days off before a first school day back. */
export type DaysOffStorm = (typeof DAYS_OFF_STORMS)[number];

/** What stands behind the start of an extreme cold warning day. */
export type ColdRests = (typeof COLD_RESTS)[number];

/** Why that start does not count in full: the morning's feel, or none read. */
export type ColdFelt = (typeof COLD_FELT)[number];
/** What is said of the cold weather advisory on a very cold morning. */
export type ColdOut = (typeof COLD_OUT)[number];

/** A district's standing in a storm class: it gets more of its alerts than most, fewer, or not. */
export type ClassStanding = (typeof STANDINGS)[number];

/**
 * Where the chance starts. `borrowed`: the day's own weather (or the day after a snow day)
 * has too few recorded days, so the chance is counted over other recorded days, which the
 * sentence names. `live`: the days counted are days the live pipeline read, not the
 * archive's recorded days, and the sentence says so.
 */
export type BaseDetail =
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
      /** The weather of the days counted, or null (or missing) for days with no winter alert. */
      readonly weather?: CountedWeather | null;
      readonly borrowed: boolean;
      readonly live: boolean;
    }
  | {
      readonly kind: 'pooled';
      readonly points: number;
      readonly scope: PoolScope;
      readonly alert: AlertKind | null;
      /** With no alert, the weather of the days counted (null or missing: no winter alert). */
      readonly weather?: CountedWeather | null;
      readonly borrowed: boolean;
      readonly live: boolean;
      /** Whose days: districts', or private schools' only (a private school's chance). */
      readonly of: PoolOf;
    }
  | {
      /**
       * The days counted are this state's own school records. With no alert and no weather:
       * the day comes right after a day the district had no school under a winter alert, with
       * no alert class of its own. With one: a day of that alert class, `after` when the
       * district had no school the school day before.
       */
      readonly kind: 'state_record';
      readonly points: number;
      readonly state: RecordState;
      readonly alert?: (typeof RECORD_ALERTS)[number] | (typeof FLOOR_ALERTS)[number];
      readonly weather?: (typeof RECORD_WEATHERS)[number];
      readonly after?: true;
      /** The days counted are winter advisory days, which this ice storm or blizzard warning
       * day starts no lower than. */
      readonly floor?: 'advisory';
      /** The day after only: the district is in another state, with no such record of its own,
       * so the days counted are this state's (Missouri's), lent to it. */
      readonly borrowed: boolean;
      readonly live: false;
    }
  | {
      /**
       * A day of an alert class right after a day the district had no school under a winter
       * alert, which starts no lower than this state's record of the day after: the days counted
       * are that record's (no alert class of their own), the day named by its own alert or, for
       * a class that mixes codes, its weather. `borrowed`: the record is lent, as the day after's.
       */
      readonly kind: 'state_record';
      readonly points: number;
      readonly state: RecordState;
      readonly alert?: (typeof DAY_AFTER_ALERTS)[number];
      readonly weather?: CountedWeather;
      readonly floor: 'day_after';
      readonly borrowed: boolean;
      readonly live: false;
    }
  | {
      /**
       * An alert day of a state other than Missouri that starts from that state's own school
       * records (pipeline `own_part.state_level`): the file's `state_record` with another state.
       * `points` leans toward the storm class's level where the records hold few storms, so it is
       * no count of days. `after` and `floor` as a Missouri alert day's.
       */
      readonly kind: 'state_level';
      readonly points: number;
      readonly state: LevelState;
      readonly alert?: (typeof DAY_AFTER_ALERTS)[number];
      readonly weather?: (typeof LEVEL_WEATHERS)[number];
      readonly after?: true;
      readonly floor?: 'advisory';
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * The school day right after a day the district had no school under a winter alert, whose
       * chance follows its forecast high (pipeline `model.day_after_high`), by a rule counted from
       * Missouri's own school records. With an alert or a weather: a day of that alert class, which
       * starts no lower than this chance.
       */
      readonly kind: 'after_high';
      readonly points: number;
      /** The day's forecast high, whole degrees F, or null where it was not read. */
      readonly high: number | null;
      /** The district's state starts lower than Missouri. */
      readonly lower: boolean;
      readonly alert?: (typeof DAY_AFTER_ALERTS)[number];
      readonly weather?: CountedWeather;
      /** Never lent as a number, and never a count of days read live. */
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * The first school day after days off that a winter storm was out over, with no alert class
       * of its own: the days counted are such days in this state's own school records. `storm` is
       * what was out over the days off. Served only where the state's switch is on (pipeline
       * `model.days_off`).
       */
      readonly kind: 'days_off';
      readonly points: number;
      readonly state: RecordState;
      readonly storm: DaysOffStorm;
      /** Never lent to another state, and never a count of days read live. */
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * An extreme cold warning day, whose start follows how many of them the place gets
       * (pipeline `cold_start`; docs/predict.md, "Where an extreme cold warning day starts"):
       * `rests` is what stands behind the number. Named by `cold`, or by the stronger alert out
       * beside the cold warning, whose own start is lower.
       */
      readonly kind: 'cold_start';
      readonly points: number;
      readonly rests: ColdRests;
      /** The cold warning days in a row just before on which school was on (9: 9 or more), which
       * lower the start. Never with `after`. */
      readonly run?: number;
      /** No school on the school day before. */
      readonly after?: true;
      /** Why the start does not count in full; absent, it does. */
      readonly felt?: ColdFelt;
      readonly alert?: (typeof DAY_AFTER_ALERTS)[number];
      readonly weather?: Exclude<CountedWeather, 'advisory'>;
      /** Never counted over other days, and never a count of days read live. */
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * A very cold morning with no cold warning out (pipeline `cold_morning`; docs/predict.md, "A
       * very cold morning with no warning"), whose start is over what every other rule gives the
       * day. A snow alert that is out for it too names it.
       */
      readonly kind: 'cold_morning';
      readonly points: number;
      /** How cold it is forecast to feel at 7 AM, in whole degrees F. Null: left out for room. */
      readonly feels: number | null;
      /** On how many school mornings a winter it gets that cold there. Null: not counted, or left
       * out for room. */
      readonly often: number | null;
      /** The number is the state's own. */
      readonly own: boolean;
      /** The cold weather advisory. Null: none, or the day has a snow alert. */
      readonly out: ColdOut | null;
      /** How many days before school was last on through such a morning. */
      readonly open: number | null;
      readonly alert?: (typeof DAY_AFTER_ALERTS)[number];
      readonly weather?: Exclude<CountedWeather, 'cold'>;
      /** Never counted over other days, and never a count of days read live. */
      readonly borrowed: false;
      readonly live: false;
    }
  | {
      /**
       * A storm-class day: the class's level for districts like this one (never a share of
       * recorded days), named by the day's own alert, or with none by its weather.
       */
      readonly kind: 'class';
      readonly points: number;
      readonly alert: AlertKind | null;
      readonly weather?: CountedWeather | null;
      readonly standing: ClassStanding;
      /**
       * With a standing: the class's level for a usual district, in points, which the
       * district's chance is under (more of the class's alerts) or over (fewer).
       */
      readonly usual?: number;
      /**
       * On a warning-class day: the district (a private school: its county) has had hurricane
       * or tropical storm warning days, so its warnings are named storm warnings; absent:
       * winter storm warnings.
       */
      readonly tropical?: true;
      /** A district's chance, or a private school's (which has no standing of its own). */
      readonly of: PoolOf;
      /** Never counted over other days, and never a count of days read live. */
      readonly borrowed: false;
      readonly live: false;
    };

export type ReasonDetail =
  | {
      readonly kind: 'snow_total';
      readonly points: number;
      /**
       * The range the line states, or both null: a deciding school's forecast leaves the
       * range the line could state, so it states only the comparison.
       */
      readonly low: number | null;
      readonly high: number | null;
      readonly overnight: boolean;
      /**
       * What the snow is weighed against, as the pipeline states it: recorded storms or
       * advisory days, the snow usual on the district's own days of its alert's class, or
       * nothing (`none`: its deciding schools' snow lies on both sides of the usual, so the
       * line states the range alone).
       */
      readonly against: 'storms' | 'advisory' | 'here' | 'none';
      /** When the forecast the amount is from was issued, or null where the file gives none. */
      readonly at: Date | null;
    }
  | { readonly kind: 'record'; readonly points: number }
  | {
      readonly kind: 'neighbors';
      readonly points: number;
      readonly districts: readonly number[];
      readonly status: Status;
    }
  | { readonly kind: 'timing'; readonly points: number; readonly start: Date; readonly end: Date }
  /** Snow in these hours, where they are not the heaviest snow's (the forecast adjustment). */
  | {
      readonly kind: 'snow_hours';
      readonly points: number;
      readonly start: Date;
      readonly end: Date;
    }
  | {
      readonly kind: 'wind_chill';
      readonly points: number;
      /** How cold it feels, or null where the schools' forecasts do not all read it. */
      readonly feelsLike: number | null;
      /** When the forecast it is from was issued, or null. */
      readonly at: Date | null;
    }
  | { readonly kind: 'cold'; readonly points: number; readonly feelsLike: number }
  | { readonly kind: 'snow_stops'; readonly points: number; readonly at: Date }
  | { readonly kind: 'sun'; readonly points: number }
  | { readonly kind: 'icy_roads'; readonly points: number; readonly inches: number }
  | {
      readonly kind: 'ice';
      readonly points: number;
      /** The ice, or null where the schools' forecasts do not all read it. */
      readonly inches: number | null;
      /** When the forecast it is from was issued, or null. */
      readonly at: Date | null;
    }
  /** The district or the school said school is on: it takes the chance down to the floor. */
  | { readonly kind: 'said_open'; readonly points: number }
  /**
   * The test step (stage 2): served only once its live record switched it on. Always the last
   * line, on a district's storm-class day: C less the chance without it. `state` is the
   * district's state (two capitals), `days` the state's alert days this winter it learned from,
   * `delayBefore` the late start without it where the step held it, else null.
   */
  | {
      readonly kind: 'trial';
      readonly points: number;
      readonly state: string;
      readonly days: number;
      readonly delayBefore: number | null;
    }
  | OutlookDetail;

/** The forecast kind an outlook line reads: snow, ice, or how cold it feels at 7 AM. */
export type OutlookKind = 'snow' | 'ice' | 'feels';

/**
 * The night-before outlook (S7-F, pipeline/snowlight/schemas/predictions.py OutlookReason):
 * before 5 AM on the day with no warning yet, how the cases like this one ended. `c0` and
 * `heads` are what was out at the file's time; `forecast` the forecast's kind and its least
 * and most over the district's schools (null: little or no snow or ice); `like` the cases
 * counted (bucket range and heads-up, 6 for any); `to` the weather class the cases moved the
 * chance toward; `share` the percent of those cases at `scope` whose 5 AM record was `to`.
 * `at` is the forecast's time and `generatedAt` the file's, from which the line's hours come.
 */
export interface OutlookDetail {
  readonly kind: 'outlook';
  readonly points: number;
  readonly c0: 0 | 1;
  readonly heads: number;
  readonly forecast: {
    readonly kind: OutlookKind;
    readonly low: number;
    readonly high: number;
  } | null;
  readonly like: { readonly low: number; readonly high: number; readonly heads: number };
  readonly to: number;
  readonly share: number;
  readonly scope: 'state' | 'region' | 'nation';
  readonly at: Date;
  readonly generatedAt: Date;
}

const OUTLOOK_KINDS: readonly OutlookKind[] = ['snow', 'ice', 'feels'];
const OUTLOOK_SCOPES = ['state', 'region', 'nation'] as const;
const HEADS_UPS = 6;
const BUCKETS = 14;
const CLASSES = 8;

/** An outlook line's forecast range, as the contract states it: null where it is quiet. */
function outlookRange(value: unknown): OutlookDetail['forecast'] | undefined {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length !== 3) return undefined;
  const [kind, low, high] = value as readonly unknown[];
  if (!isWhole(kind, 0, 2) || typeof low !== 'number' || typeof high !== 'number') return undefined;
  if (!Number.isFinite(low) || !Number.isFinite(high) || low > high) return undefined;
  const named = OUTLOOK_KINDS[kind];
  if (named === undefined) return undefined;
  if (named === 'ice') {
    const hundredths = (n: number): boolean => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
    return low >= 0 && high <= 120 && hundredths(low) && hundredths(high)
      ? { kind: named, low, high }
      : undefined;
  }
  if (!Number.isInteger(low) || !Number.isInteger(high)) return undefined;
  if (named === 'snow') return low >= 0 && high <= 120 ? { kind: named, low, high } : undefined;
  return low >= -80 && high <= 130 ? { kind: named, low, high } : undefined;
}

/** An outlook line, checked as the contract states it, or null. */
function outlookOf(
  reason: Fields,
  points: number,
  times: { readonly forecastAt: Date | null; readonly generatedAt: Date },
): OutlookDetail | null {
  const { now, like, to, share, scope } = reason;
  const { forecastAt, generatedAt } = times;
  // The line names the forecast's time: a file without it says no outlook line truly.
  if (forecastAt === null || forecastAt > generatedAt) return null;
  if (!isWhole(now, 0, 2 * HEADS_UPS - 1) || !isWhole(to, 0, CLASSES - 1)) return null;
  if (!isWhole(share, 1, 100) || !isWhole(scope, 0, 2)) return null;
  const c0 = Math.floor(now / HEADS_UPS);
  if (to === c0 || (c0 !== 0 && c0 !== 1)) return null;
  if (!Array.isArray(like) || like.length !== 3) return null;
  const [low, high, heads] = like as readonly unknown[];
  if (!isWhole(low, 0, BUCKETS - 1) || !isWhole(high, low, BUCKETS - 1)) return null;
  if (!isWhole(heads, 0, HEADS_UPS)) return null;
  const forecast = outlookRange(reason.f);
  if (forecast === undefined) return null;
  const named = OUTLOOK_SCOPES[scope];
  if (named === undefined) return null;
  return {
    kind: 'outlook',
    points,
    c0,
    heads: now % HEADS_UPS,
    forecast,
    like: { low, high, heads },
    to,
    share,
    scope: named,
    at: forecastAt,
    generatedAt,
  };
}

/** The winter alert that starts on a day too late to count for it: which, and when it starts. */
export interface LateAlertDetail {
  readonly alert: LateAlert;
  readonly at: Date;
}

/** The watch out for a day with no alert of its own: which, and when it starts. */
export interface WatchDetail {
  readonly alert: WatchKind;
  readonly at: Date;
}

export interface WhyDetail {
  readonly base: BaseDetail;
  readonly reasons: readonly ReasonDetail[];
  /**
   * A winter alert is out for the district now (issued and not over), though none counts for
   * this day: the day is not said to have no alert. Absent: none is out.
   */
  readonly alertOut?: true;
  /**
   * With `alertOut`: the alert that is out starts on this very day, at 9 AM or later on the
   * school's clock, so it does not count for it. Absent: none does, or the file does not say.
   */
  readonly alertFrom?: LateAlertDetail;
  /**
   * A winter storm watch or an extreme cold watch is out for this day, which has no alert that
   * counts. It moves no chance. Absent: none is out, or the file does not say.
   */
  readonly watch?: WatchDetail;
  /**
   * The alert the base names for this day is over (it ran out or was called off), though it still
   * counts for the day: the day's words say it was out, never that it is. Absent: it is out.
   */
  readonly alertOver?: true;
  /**
   * What a district's storm-class day's forecast step read (WHY-TRANSPARENT): `fc` where the
   * forecast is not in the chance, else the snow it read with the ice, the feel and what held
   * the total where they count. Null where the file says neither, or says it wrong.
   */
  readonly read?: ReadDetail | null;
}

export interface ReadDetail {
  readonly fc: number | null;
  readonly snow: number | null;
  readonly feels: number | null;
  readonly ice: number | null;
  readonly held: 'low' | 'high' | 'cap' | 'floor' | null;
}

const HELD = new Set(['low', 'high', 'cap', 'floor']);

/** The why's forecast step fields, checked as the contract has them, or null. */
function readOf(why: Record<string, unknown> | null): ReadDetail | null {
  if (why === null) return null;
  const { fc, snow, feels, ice, held } = why;
  const number = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value);
  const found: ReadDetail = {
    fc: number(fc) && Number.isInteger(fc) && fc >= 0 && fc <= 9 ? fc : null,
    snow: number(snow) && snow >= 0 ? snow : null,
    feels: number(feels) && Number.isInteger(feels) && feels >= -99 && feels <= 15 ? feels : null,
    ice: number(ice) && ice >= 0 ? ice : null,
    held: typeof held === 'string' && HELD.has(held) ? (held as ReadDetail['held']) : null,
  };
  const given = [fc, snow, feels, ice, held].filter(
    (value) => value !== undefined && value !== null,
  );
  const kept = [found.fc, found.snow, found.feels, found.ice, found.held].filter(
    (value) => value !== null,
  );
  // A field the file gives that does not read is a step the panel cannot say: none of them.
  if (given.length !== kept.length || kept.length === 0) return null;
  if (found.fc !== null && found.snow !== null) return null;
  if (found.fc === null && found.snow === null) return null;
  return found;
}

export interface PastDayDetail {
  readonly day: LocalDate;
  readonly inches: number | null;
  /** What the district did; null when it opened. */
  readonly status: Status | null;
}

export interface RecordDetail {
  readonly proves: 'base' | 'snow_total' | 'record';
  readonly inches: number | null;
  readonly days: readonly PastDayDetail[];
}

export type EventDetail =
  | { readonly kind: 'snow_started'; readonly at: Date }
  | { readonly kind: 'snow_stopped'; readonly at: Date; readonly inches: number };

export interface ForecastDetail {
  readonly previous: PreviousRun | null;
  readonly announcesAt: Date | null;
  readonly busesAt: Date | null;
  readonly hours: HoursDetail | null;
  readonly why: WhyDetail | null;
  /**
   * The base names the nation because the district's region holds too few recorded days of the
   * weather (`why.base.thin`): few local records. Read from the base alone, so it holds even
   * where the sum's other parts do not read; false where the file does not say it. No panel
   * says it: nothing a person sees says there are few records (the owner, Nov 30).
   */
  readonly thin: boolean;
  readonly record: RecordDetail | null;
  readonly events: readonly EventDetail[];
  /** The night chart (data/night.ts), checked as the contract checks it, or null. */
  readonly night: NightDetail | null;
}

export const NO_DETAIL: ForecastDetail = Object.freeze({
  previous: null,
  announcesAt: null,
  busesAt: null,
  hours: null,
  why: null,
  thin: false,
  record: null,
  events: [],
  night: null,
});

type Fields = Readonly<Record<string, unknown>>;

function fields(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : null;
}

function isWhole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** A chance of no school: never a certainty, 0.01 to 0.99. */
function isChance(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0.01 && value <= 0.99;
}

/** A measure in tenths within [min, max]. */
function isTenths(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    Math.abs(Math.round(value * 10) - value * 10) < 1e-9
  );
}

function isInches(value: unknown): value is number {
  return isTenths(value, 0, 120);
}

function isStatus(value: unknown): value is Status {
  return isWhole(value, 0, STATUS_COUNT - 1);
}

function previousOf(value: unknown): PreviousRun | null {
  const run = fields(value);
  const at = parseInstant(run?.at);
  return run !== null && isChance(run.p_no_school) && at !== null
    ? { noSchool: run.p_no_school, at }
    : null;
}

function hoursOf(value: unknown, busesAt: Date | null): HoursDetail | null {
  const series = fields(value);
  if (series === null || busesAt === null) return null;
  const { kind, values } = series;
  // A compact file leaves a null range and heavy hours out.
  const low = series.low ?? null;
  const high = series.high ?? null;
  const heavy = series.heavy ?? null;
  const start = parseInstant(series.start);
  if (kind !== 'snow_total' && kind !== 'wind_chill') return null;
  if (start === null || start.getTime() % HOUR_MS !== 0) return null;
  if (!Array.isArray(values) || values.length < 2 || values.length > MAX_HOURS) return null;
  if (!values.every((item) => isTenths(item, -80, 130))) return null;
  const numbers = values as readonly number[];
  // The last value is the bus hour's.
  const busHour = Math.floor(busesAt.getTime() / HOUR_MS) * HOUR_MS;
  if (start.getTime() + (numbers.length - 1) * HOUR_MS !== busHour) return null;
  const last = numbers.at(-1) ?? 0;
  if (kind === 'wind_chill') {
    return low === null && high === null && heavy === null
      ? { kind, start, values: numbers, range: null, heavy: null }
      : null;
  }
  if (numbers.some((item, i) => item < 0 || (i > 0 && item < (numbers[i - 1] ?? 0)))) return null;
  let range: HoursDetail['range'] = null;
  if (low !== null || high !== null) {
    if (!isInches(low) || !isInches(high) || !(low <= last && last <= high)) return null;
    range = { low, high };
  }
  let span: HoursDetail['heavy'] = null;
  if (heavy !== null) {
    const lit = fields(heavy);
    const first = lit?.first;
    const final = lit?.last;
    if (!isWhole(first, 1, numbers.length - 1) || !isWhole(final, first, numbers.length - 1)) {
      return null;
    }
    span = { first, last: final };
  }
  return { kind, start, values: numbers, range, heavy: span };
}

/** The weather a base names its days by, as a part of the base only when it names one. */
function weatherOf(named: CountedWeather | null): { readonly weather?: CountedWeather } {
  return named === null ? {} : { weather: named };
}

/** The one of `list` that `value` is: null where the file says nothing, undefined for a value this
 * page does not know. */
function oneOf<T>(list: readonly T[], value: unknown): T | null | undefined {
  return value === undefined || value === null ? null : list.find((item) => item === value);
}

/** An alert day from another state's own school records, or null where its names do not agree. */
function levelOf(
  base: Fields,
  points: number,
  state: LevelState,
  named: CountedWeather | null,
): BaseDetail | null {
  const alert = DAY_AFTER_ALERTS.find((item) => item === base.alert);
  const weather = LEVEL_WEATHERS.find((item) => item === named);
  const after = base.after ?? false;
  const floor = base.floor ?? null;
  if (typeof after !== 'boolean' || (base.borrowed ?? false) !== false) return null;
  if ((base.live ?? false) !== false || (floor !== null && floor !== 'advisory')) return null;
  if ((base.alert ?? null) !== null && alert === undefined) return null;
  if (named !== null && weather === undefined) return null;
  // One name for the day, its alert or its weather.
  if ((alert === undefined) === (weather === undefined)) return null;
  if (floor !== null && (alert === undefined || alert === 'winter_storm_warning')) return null;
  return {
    kind: 'state_level',
    points,
    state,
    ...(alert === undefined ? {} : { alert }),
    ...(weather === undefined ? {} : { weather }),
    ...(after ? { after: true as const } : {}),
    ...(floor === null ? {} : { floor }),
    borrowed: false,
    live: false,
  };
}

function baseOf(value: unknown): BaseDetail | null {
  const base = fields(value);
  if (base === null || !isWhole(base.points, 0, 100)) return null;
  const { points } = base;
  // Which days the sentence counts must be known, or it could name the wrong ones: other
  // weather's days, or the archive's recorded days for days read live. A compact file leaves
  // a false flag out; a flag that is there must be a boolean.
  const borrowed = base.borrowed ?? false;
  const live = base.live ?? false;
  if (typeof borrowed !== 'boolean' || typeof live !== 'boolean') return null;
  const lent = borrowed;
  // The weather the days are named by must be one the sentence can say, and a pooled base
  // names its days one way only.
  const weather = base.weather ?? null;
  if (weather !== null && !WEATHERS.includes(weather as CountedWeather)) return null;
  const named = weather as CountedWeather | null;
  switch (base.kind) {
    case 'alert':
      return ALERTS.includes(base.alert as AlertKind)
        ? { kind: 'alert', points, alert: base.alert as AlertKind, borrowed: lent, live }
        : null;
    case 'day_after':
      return { kind: 'day_after', points, live };
    case 'similar_days':
      return { kind: 'similar_days', points, ...weatherOf(named), borrowed: lent, live };
    case 'pooled': {
      const scope = oneOf(SCOPES, base.scope);
      const alert = base.alert ?? null;
      const of = oneOf(POOLED_OF, base.of ?? 'districts');
      if (!scope || (alert !== null && !ALERTS.includes(alert as AlertKind))) {
        return null;
      }
      if (alert !== null && named !== null) return null;
      if (!of) return null;
      return {
        kind: 'pooled',
        points,
        scope,
        alert: alert as AlertKind | null,
        ...weatherOf(named),
        borrowed: lent,
        live,
        of,
      };
    }
    case 'state_record': {
      // A state's record names its days by one alert or one weather, or by none (the day after).
      // An ice storm or blizzard warning day at the record's advisory days' share names its
      // alert and the floor.
      const level = LEVEL_STATES.find((item) => item === base.state);
      if (level !== undefined) return levelOf(base, points, level, named);
      const state = RECORD_STATES.find((item) => item === base.state);
      const floor = base.floor ?? null;
      if (floor === 'day_after') {
        // An alert day right after a winter closing at the record of the day after: one name
        // for the day, its alert or its weather, never a later day's flag.
        const alert = oneOf(DAY_AFTER_ALERTS, base.alert);
        if (state === undefined || live || (base.after ?? false) !== false) return null;
        if (alert === undefined || (alert === null) === (named === null)) return null;
        return {
          kind: 'state_record',
          points,
          state,
          ...(alert && { alert }),
          ...weatherOf(named),
          floor,
          borrowed: lent,
          live: false,
        };
      }
      if (floor !== null && floor !== 'advisory') return null;
      const alert = oneOf(floor === null ? RECORD_ALERTS : FLOOR_ALERTS, base.alert);
      const weather = oneOf(RECORD_WEATHERS, named);
      const after = base.after ?? false;
      if (state === undefined || live || typeof after !== 'boolean') return null;
      if (alert === undefined || weather === undefined || (alert && weather)) return null;
      // A later day is an alert day's; a record lent to another state, the day after's.
      if ((alert ?? weather) === null ? after : lent) return null;
      if (floor !== null && alert === null) return null;
      return {
        kind: 'state_record',
        points,
        state,
        ...(alert && { alert }),
        ...(weather && { weather }),
        ...(after && { after }),
        ...(floor === null ? {} : { floor }),
        borrowed: lent,
        live: false,
      };
    }
    case 'after_high': {
      // The day's own name, its alert or its weather or none; a day held up by the chance of its
      // high has one.
      const alert = oneOf(DAY_AFTER_ALERTS, base.alert);
      const high = base.high ?? null;
      const lower = base.lower ?? false;
      if (lent || live || typeof lower !== 'boolean') return null;
      if (high !== null && !isWhole(high, HIGH_FROM, HIGH_TO)) return null;
      if (alert === undefined || (alert && named)) return null;
      if (high === null && (alert ?? named)) return null;
      return {
        kind: 'after_high',
        points,
        high,
        lower,
        ...(alert && { alert }),
        ...weatherOf(named),
        borrowed: false,
        live: false,
      };
    }
    case 'days_off': {
      const state = RECORD_STATES.find((item) => item === base.state);
      const storm = oneOf(DAYS_OFF_STORMS, base.storm);
      if (state === undefined || !storm || lent || live) return null;
      return { kind: 'days_off', points, state, storm, borrowed: false, live: false };
    }
    case 'cold_start': {
      // What the number rests on must be known, or the sentence could name the wrong records: a
      // value this page does not know leaves the reason out. One name for the day, its weather or
      // the stronger alert beside it, and never a run of days with school after a day with none.
      const rests = oneOf(COLD_RESTS, base.rests);
      const alert = oneOf(DAY_AFTER_ALERTS, base.alert);
      const felt = oneOf(COLD_FELT, base.felt);
      const run = base.run ?? null;
      const after = base.after ?? false;
      if (!rests || alert === undefined || felt === undefined || lent || live) return null;
      if (named === 'advisory' || (alert === null) === (named === null)) return null;
      if (typeof after !== 'boolean') return null;
      if (run !== null && (!isWhole(run, 1, COLD_RUN) || after)) return null;
      return {
        kind: 'cold_start',
        points,
        rests,
        ...(run && { run }),
        ...(after && { after }),
        ...(felt && { felt }),
        ...(alert && { alert }),
        ...(named && { weather: named }),
        borrowed: false,
        live: false,
      };
    }
    case 'cold_morning': {
      // A value this page does not know leaves the reason out. A snow alert names the day alone:
      // the file then says nothing of the advisory, of whose number it is or of the days before.
      const alert = oneOf(DAY_AFTER_ALERTS, base.alert);
      const out = oneOf(COLD_OUT, base.out);
      const own = base.own ?? false;
      const [feels, often, open] = [base.feels ?? null, base.often ?? null, base.open ?? null];
      if (alert === undefined || out === undefined || lent || live) return null;
      if (named === 'cold' || (alert !== null && named !== null)) return null;
      if (typeof own !== 'boolean') return null;
      if (feels !== null && !isWhole(feels, ...COLD_FEELS)) return null;
      if (often !== null && !isWhole(often, 0, COLD_OFTEN)) return null;
      if (open !== null && !isWhole(open, 1, COLD_BACK)) return null;
      if ((alert ?? named) !== null && (out !== null || open !== null || own)) return null;
      return {
        kind: 'cold_morning',
        points,
        feels,
        often,
        own,
        out,
        open,
        ...(alert && { alert }),
        ...(named && { weather: named }),
        borrowed: false,
        live: false,
      };
    }
    case 'class': {
      // One name for the day, its alert or its weather, and a standing only a district has.
      const alert = base.alert ?? null;
      const standing = oneOf(STANDINGS, base.standing ?? 'usual');
      const of = oneOf(POOLED_OF, base.of ?? 'districts');
      if (alert !== null && !ALERTS.includes(alert as AlertKind)) return null;
      if ((alert === null) === (named === null)) return null;
      if (!standing || !of) return null;
      if (of === 'private_schools' && standing !== 'usual') return null;
      if (borrowed || live) return null;
      // A standing comes with the usual level it is said against, on its side of it.
      const usual = base.usual ?? null;
      if ((standing === 'usual') !== (usual === null)) return null;
      if (usual !== null) {
        if (!isWhole(usual, 0, 100)) return null;
        if (standing === 'more' ? points >= usual : points <= usual) return null;
      }
      return {
        kind: 'class',
        points,
        alert: alert as AlertKind | null,
        ...weatherOf(named),
        standing,
        ...(usual === null ? {} : { usual }),
        // Additive: a file without it names the warnings winter storm warnings.
        ...(base.tropical === true ? { tropical: true as const } : {}),
        of,
        borrowed: false,
        live: false,
      };
    }
    default:
      return null;
  }
}

/** A forecast's issue time: null where the file leaves it out, undefined where it is not one. */
function issuedAt(value: unknown): Date | null | undefined {
  if (value === undefined || value === null) return null;
  return parseInstant(value) ?? undefined;
}

/** The side each kind's points are on, where its weather only ever pushes one way. */
const ADDS = new Set(['wind_chill', 'cold', 'icy_roads', 'ice']);
const TAKES_AWAY = new Set(['sun', 'said_open']);

function reasonOf(
  value: unknown,
  districts: number,
  times: { readonly forecastAt: Date | null; readonly generatedAt: Date },
): ReasonDetail | null {
  const reason = fields(value);
  if (reason === null || !isWhole(reason.points, -100, 100) || reason.points === 0) return null;
  const { points } = reason;
  const kind = String(reason.kind);
  // A sign the weather cannot have: the sum would explain the chance with a false reason.
  if ((ADDS.has(kind) && points < 0) || (TAKES_AWAY.has(kind) && points > 0)) return null;
  switch (reason.kind) {
    case 'snow_total': {
      const { low, high, overnight } = reason;
      // A key the file leaves out is at its default: storms, and no forecast time.
      const against = reason.against ?? 'storms';
      const at = issuedAt(reason.at);
      if (
        against !== 'storms' &&
        against !== 'advisory' &&
        against !== 'here' &&
        against !== 'none'
      ) {
        return null;
      }
      if (at === undefined || typeof overnight !== 'boolean') return null;
      // No amount (both keys missing or null): the line states only the comparison, which is
      // of the window's snow, so never "overnight".
      if ((low ?? null) === null && (high ?? null) === null) {
        // A line with no comparison states its range: with neither, it would say nothing.
        return overnight || against === 'none'
          ? null
          : { kind: 'snow_total', points, low: null, high: null, overnight, against, at };
      }
      return isInches(low) && isInches(high) && low <= high
        ? { kind: 'snow_total', points, low, high, overnight, against, at }
        : null;
    }
    case 'record':
    case 'sun':
    case 'said_open':
      return { kind: reason.kind, points };
    case 'neighbors': {
      const list = reason.districts;
      if (!Array.isArray(list) || list.length === 0 || !isStatus(reason.status)) return null;
      if (!list.every((item) => isWhole(item, 0, Math.min(districts - 1, MAX_INDEX)))) return null;
      if (new Set(list).size !== list.length) return null;
      if ((reason.status === CLOSED || reason.status === REMOTE) && points < 0) return null;
      return {
        kind: 'neighbors',
        points,
        districts: list,
        status: reason.status,
      };
    }
    case 'timing': {
      const start = parseInstant(reason.start);
      const end = parseInstant(reason.end);
      return start !== null && end !== null && start < end
        ? { kind: 'timing', points, start, end }
        : null;
    }
    case 'snow_hours': {
      const start = parseInstant(reason.start);
      const end = parseInstant(reason.end);
      return start !== null && end !== null && start < end
        ? { kind: 'snow_hours', points, start, end }
        : null;
    }
    case 'wind_chill': {
      const at = issuedAt(reason.at);
      const feelsLike = reason.feels_like ?? null;
      return (feelsLike === null || isWhole(feelsLike, -80, 130)) && at !== undefined
        ? { kind: 'wind_chill', points, feelsLike, at }
        : null;
    }
    case 'cold':
      return isWhole(reason.feels_like, -80, 130)
        ? { kind: 'cold', points, feelsLike: reason.feels_like }
        : null;
    case 'snow_stops': {
      const at = parseInstant(reason.at);
      return at === null ? null : { kind: 'snow_stops', points, at };
    }
    case 'icy_roads':
      return isInches(reason.inches) ? { kind: 'icy_roads', points, inches: reason.inches } : null;
    case 'ice': {
      const at = issuedAt(reason.at);
      const inches = reason.inches ?? null;
      return (inches === null || isInches(inches)) && at !== undefined
        ? { kind: 'ice', points, inches, at }
        : null;
    }
    case 'outlook':
      return outlookOf(reason, points, times);
    case 'trial': {
      const state = reason.state;
      const before = reason.delay_before ?? null;
      if (typeof state !== 'string' || !/^[A-Z]{2}$/.test(state)) return null;
      if (!isWhole(reason.days, 0, 366)) return null;
      if (before !== null && !isHundredths(before)) return null;
      return { kind: 'trial', points, state, days: reason.days, delayBefore: before };
    }
    default:
      return null;
  }
}

/** A chance in hundredths from 0 to 1 (a late start the test step held). */
function isHundredths(value: unknown): value is number {
  return (
    typeof value === 'number' && value >= 0 && value <= 1 && Math.round(value * 100) / 100 === value
  );
}

/** What a sum's parts are checked against: the day, the district's neighbors, buses and chart. */
interface WhyContext {
  readonly day: LocalDate;
  readonly timeZone: string;
  readonly districts: number;
  readonly forecastAt: Date | null;
  readonly generatedAt: Date;
  readonly neighbors: readonly number[];
  readonly busesAt: Date | null;
  readonly hours: HoursDetail | null;
}

/** Whether a reason agrees with the rest of the forecast. */
function agrees(reason: ReasonDetail, context: WhyContext): boolean {
  const { neighbors, busesAt, hours } = context;
  switch (reason.kind) {
    case 'neighbors':
      return reason.districts.every((district) => neighbors.includes(district));
    case 'snow_stops':
      // Snow that stops before the buses only makes the morning easier.
      return busesAt === null || reason.at >= busesAt || reason.points < 0;
    case 'timing': {
      const heavy = hours?.heavy ?? null;
      if (hours === null || heavy === null) return true;
      const from = hours.start.getTime() + (heavy.first - 1) * HOUR_MS;
      const to = hours.start.getTime() + heavy.last * HOUR_MS;
      return reason.start.getTime() === from && reason.end.getTime() === to;
    }
    default:
      return true;
  }
}

/** Whether a base names an alert, or the weather of a class whose alerts mix kinds. */
function namesAlert(base: BaseDetail): boolean {
  const alert = 'alert' in base ? base.alert : null;
  const weather = 'weather' in base ? base.weather : null;
  return (alert ?? weather ?? null) !== null;
}

/**
 * The alert that starts on the day too late to count for it (`alert_from`), or null. It changes
 * the day's words alone, so one that is not what the schema says (another alert, another day, a
 * start that would count) is left out and the rest of the why stands: the day then says what a
 * day whose file has no room for it says.
 */
function lateOf(value: unknown, { day, timeZone }: WhyContext): LateAlertDetail | null {
  const late = fields(value);
  const alert = LATE_ALERTS.find((item) => item === late?.alert);
  const at = parseInstant(late?.at);
  if (alert === undefined || at === null || dayIn(at, timeZone) !== day) return null;
  return hourIn(at, timeZone) >= ALERT_COUNTS_UNTIL_HOUR ? { alert, at } : null;
}

/**
 * The watch out for the day (`watch`), or null. Like `lateOf` it changes the day's words alone, so
 * one that is not what the schema says (another alert, a start once the day's hours are over) is
 * left out and the rest of the why stands: the day then says what it says with no watch out.
 */
function watchOf(value: unknown, { day, timeZone }: WhyContext): WatchDetail | null {
  const watch = fields(value);
  const alert = WATCHES.find((item) => item === watch?.alert);
  const at = parseInstant(watch?.at);
  const on = at === null ? null : dayIn(at, timeZone);
  if (alert === undefined || at === null || on === null || on > day) return null;
  return on < day || hourIn(at, timeZone) < ALERT_COUNTS_UNTIL_HOUR ? { alert, at } : null;
}

/** The hour (0 to 23) an instant falls in on a time zone's clock. */
function hourIn(instant: Date, timeZone: string): number {
  const clock = format.dateTimeFormat('clock', timeZone).formatToParts(instant);
  return Number(format.part(clock, 'hour')) % 24;
}

/** The sum's parts, all of them read, or null: a sum with a part left out would be false. */
function whyOf(value: unknown, context: WhyContext): WhyDetail | null {
  const why = fields(value);
  const base = baseOf(why?.base);
  // A compact file leaves a base with no reasons as the base alone.
  const list = why?.reasons ?? [];
  if (base === null || !Array.isArray(list)) return null;
  const reasons = list.map((item) => reasonOf(item, context.districts, context));
  if (!reasons.every((item): item is ReasonDetail => item !== null)) return null;
  if (new Set(reasons.map((item) => item.kind)).size !== reasons.length) return null;
  // The test step is last, on a district's storm-class day only, or an alert day from a
  // state's own list (never with a said-open or outlook line): anywhere else the sum would not
  // say what the file means.
  const step = reasons.findIndex((item) => item.kind === 'trial');
  const stormy =
    (base.kind === 'class' && base.of === 'districts') ||
    base.kind === 'state_level' ||
    ((base.kind === 'state_record' || base.kind === 'after_high') &&
      (base.alert ?? base.weather ?? null) !== null);
  if (
    step !== -1 &&
    (step !== reasons.length - 1 ||
      !stormy ||
      reasons.some((item) => item.kind === 'said_open' || item.kind === 'outlook'))
  ) {
    return null;
  }
  if (!reasons.every((item) => agrees(item, context))) return null;
  // An alert out now is said only of a day with no alert class of its own.
  const out = why?.alert_out ?? false;
  if (typeof out !== 'boolean' || (out && base.kind === 'class')) return null;
  // An alert that is over is said only of a day whose base names one.
  const over = why?.alert_over ?? false;
  if (typeof over !== 'boolean' || (over && (out || !namesAlert(base)))) return null;
  const late = out && !namesAlert(base) ? lateOf(why?.alert_from, context) : null;
  const watch = base.kind === 'class' || namesAlert(base) ? null : watchOf(why?.watch, context);
  const read = readOf(why);
  return {
    base,
    reasons,
    ...(read === null ? {} : { read }),
    ...(out ? { alertOut: true as const } : {}),
    ...(late === null ? {} : { alertFrom: late }),
    ...(watch === null ? {} : { watch }),
    ...(over ? { alertOver: true as const } : {}),
  };
}

/**
 * Whether a forecast's base says few local records: a pooled base over the nation's recorded
 * days with the flag set, as the contract allows it only there (never one read live). A flag
 * on any other base, or one that is not `true`, says nothing.
 */
function thinOf(value: unknown): boolean {
  const base = fields(fields(value)?.base);
  return (
    base !== null &&
    base.thin === true &&
    base.kind === 'pooled' &&
    base.scope === 'nation' &&
    (base.live ?? false) === false
  );
}

function recordOf(value: unknown, day: LocalDate): RecordDetail | null {
  const record = fields(value);
  if (record === null) return null;
  const { proves, days } = record;
  const inches = record.inches ?? null;
  if (proves !== 'base' && proves !== 'snow_total' && proves !== 'record') return null;
  if (inches !== null && !isInches(inches)) return null;
  if (!Array.isArray(days) || days.length === 0 || days.length > 8) return null;
  const read: PastDayDetail[] = [];
  for (const item of days as unknown[]) {
    const past = fields(item);
    const date = past?.day;
    const snow = past?.inches ?? null;
    const status = past?.status ?? null;
    if (typeof date !== 'string' || !LOCAL_DATE.test(date) || date >= day) return null;
    if ((snow !== null && !isInches(snow)) || (status !== null && !isStatus(status))) return null;
    if (read.length > 0 && date <= (read.at(-1)?.day ?? '')) return null;
    read.push({ day: date, inches: snow, status });
  }
  // A record of storms counts storms of at least its inches, and says how much fell each time.
  if (proves !== 'base') {
    if (inches === null) return null;
    if (read.some((past) => past.inches === null || past.inches < inches)) return null;
  }
  return { proves, inches, days: read };
}

function eventsOf(value: unknown, generatedAt: Date): EventDetail[] {
  if (!Array.isArray(value)) return [];
  const events: EventDetail[] = [];
  for (const item of value as unknown[]) {
    const event = fields(item);
    const at = parseInstant(event?.at);
    // Only what has already happened, in time order.
    if (at === null || at > generatedAt || (events.at(-1)?.at ?? at) > at) continue;
    if (event?.kind === 'snow_started') events.push({ kind: 'snow_started', at });
    else if (event?.kind === 'snow_stopped' && isInches(event.inches)) {
      events.push({ kind: 'snow_stopped', at, inches: event.inches });
    }
  }
  return events;
}

/** What a forecast is read against. */
export interface DetailContext {
  /** The day it is for. */
  readonly day: LocalDate;
  /** The directory's district count. */
  readonly districts: number;
  /** The file's time: what already happened is before it. */
  readonly generatedAt: Date;
  /**
   * When the forecast the file's outlook lines read was issued (its `forecast_at`), or null
   * where the file gives none: an outlook line then does not read, and nor does its sum.
   */
  readonly forecastAt?: Date | null;
  /** The district's neighbors, as the file lists them. */
  readonly neighbors: readonly number[];
  /** The district's time zone, where its days and wall-clock times are. */
  readonly timeZone: string;
  /**
   * The hourly forecast every night chart of the file is from (its `night_at`), or null where
   * the file gives none or gives one that does not read: then no night reads.
   */
  readonly nightAt?: Date | null;
}

/** The calendar day of an instant in a time zone, or null. */
function dayIn(instant: Date, timeZone: string): LocalDate | null {
  try {
    return format.localDay(instant, timeZone);
  } catch {
    return null;
  }
}

/** The calendar day before `day` (YYYY-MM-DD). */
function dayBefore(day: LocalDate): LocalDate {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 24 * HOUR_MS).toISOString().slice(0, 10);
}

/**
 * The chance section's parts of one forecast, each checked on its own and
 * against the rest: the buses run on the day forecast and the district
 * announces that day or the evening before, before its buses, in its own
 * time zone; a time that does not reads as null.
 */
export function forecastDetail(value: unknown, context: DetailContext): ForecastDetail {
  const { day, generatedAt, timeZone } = context;
  const forecast = fields(value);
  if (forecast === null) return NO_DETAIL;
  const buses = parseInstant(forecast.buses_at);
  const busesAt = buses !== null && dayIn(buses, timeZone) === day ? buses : null;
  const announces = parseInstant(forecast.announces_at);
  const announceDay = announces === null ? null : dayIn(announces, timeZone);
  const announcesAt =
    announces !== null &&
    (announceDay === day || announceDay === dayBefore(day)) &&
    (busesAt === null || announces < busesAt)
      ? announces
      : null;
  const previous = previousOf(forecast.previous);
  const hours = hoursOf(forecast.hours, busesAt);
  return {
    previous: previous !== null && previous.at < generatedAt ? previous : null,
    announcesAt,
    busesAt,
    hours,
    why: whyOf(forecast.why, {
      ...context,
      forecastAt: context.forecastAt ?? null,
      busesAt,
      hours,
    }),
    thin: thinOf(forecast.why),
    record: recordOf(forecast.record, day),
    events: eventsOf(forecast.events, generatedAt),
    night: nightIn(forecast.night, context),
  };
}

/** The forecast's night, or null: whatever fails in reading it, the rest of the forecast stands. */
function nightIn(value: unknown, context: DetailContext): NightDetail | null {
  try {
    return nightOf(value, {
      day: context.day,
      timeZone: context.timeZone,
      generatedAt: context.generatedAt,
      nightAt: context.nightAt ?? null,
    });
  } catch {
    return null;
  }
}

/** A district's neighbors, as the file lists them: other districts in the directory, or none. */
export function neighborsOf(value: unknown, district: number, districts: number): number[] {
  if (!Array.isArray(value)) return [];
  const list = value.filter(
    (item): item is number => isWhole(item, 0, districts - 1) && item !== district,
  );
  return [...new Set(list)];
}

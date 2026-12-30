/**
 * The chance of no school for one school or one district (docs/open-api.md, The chance), for the
 * owner's plan alone. It is the site's own number for the same day the site would name, and none
 * where the site has none: never one for a day with a closing, a delay or a day online posted (for
 * a district: at every school of it), for a day that has begun, or from a forecast that is too old.
 * Where there is none, `why_none` says why.
 *
 * These are the rules of the school panel (web/src/data/school-day.ts schoolOutlook, web/src/app/
 * chance.ts headlineDay and waitsForNextDay), written again because those files need a browser.
 * test/open-chance.test.ts holds the two to each other over some thousand made-up mornings.
 *
 * Only one place at a time: a state's districts are spread over all 127 parts of the forecast, more
 * files than a request may ask for, and the whole file takes longer to read than a request has.
 */

import { nextChance } from '../../../web/src/data/school-calendar.ts';
import { parseInstant } from '../../../web/src/state/instant.ts';
import type { ClosingsFile, DayForecast, PredictionsFile } from '../../../web/src/types/generated';
import { addDays, localDate, localMinute } from '../days';
import { isoSeconds } from '../util';
import { SITE, Unreadable, walk, type DistrictPlace, type SchoolPlace } from './answer';

const CREDIT = 'Chances from Snowlight, https://snowlightmap.com';
const MINUTE = 60_000;
/** The site shows no chance from an older forecast, or from one of a clock gone wrong. */
export const TOO_OLD = 90 * MINUTE;
const TOO_NEW = 15 * MINUTE;
/** From 7:30 AM on its own clock, or once its buses run, a day has begun and has no chance. */
const BEGINS = 7 * 60 + 30;

/** Why there is no number. */
export type None = 'posted' | 'no_school_day' | 'not_yet' | 'not_here' | 'too_old';
const SAYS = {
  posted: 'A closing or a delay is posted already. Ask /open/v1/closings.',
  not_yet: 'We have no chance for the next school day yet. Ask again later.',
  not_here: 'We have no chance for this place right now.',
  too_old: 'Our last forecast is too old to trust. Ask again later.',
} as const;

/** A place in the directory: its district's position, or a private school's own, and its schools. */
export interface Place {
  readonly district: number | null;
  readonly school: number;
  readonly schools: number;
}

/** The days, from `today` on, for which every school of the place has something posted. */
function postedDays(closings: ClosingsFile, place: Place, today: string): Set<string> {
  const posted = new Set<string>();
  if (place.schools === 0) return posted;
  const runs = { from: [place.school], to: [place.school + place.schools] };
  for (const day of closings.days) {
    if (day.day < today) continue;
    let count = 0;
    walk(day, runs, () => count++);
    if (count === place.schools) posted.add(day.day);
  }
  return posted;
}

/** The place's own entry: its time zone and a forecast for each day of the file. */
function entryOf(
  file: PredictionsFile,
  { district, school }: Place,
): { zone: string; days: readonly (DayForecast | undefined)[] } | null {
  if (district !== null) {
    const found = file.districts.find((each) => each.district === district);
    return found === undefined ? null : { zone: found.time_zone, days: found.days };
  }
  const found = file.schools?.find((each) => each.school === school);
  const zone = found && file.zones?.[found.zone];
  if (found === undefined || zone === undefined) return null;
  return { zone, days: found.days.map((n) => file.outlooks?.[n]) };
}

/** Whether `day` has begun, so that its chance is spent. */
function begun(day: string, forecast: DayForecast, zone: string, now: number): boolean {
  const buses = parseInstant((forecast as { buses_at?: unknown }).buses_at)?.getTime() ?? null;
  if (buses !== null && now >= buses && localDate(buses, zone) === day) return true;
  const today = localDate(now, zone);
  return today > day || (today === day && localMinute(now, zone) >= BEGINS);
}

/** A chance as the site writes it: never a flat 0% or 100%. */
export function percent(chance: number): string {
  const whole = Math.round(chance * 100);
  return whole < 1 ? '<1%' : whole > 99 ? '>99%' : `${whole}%`;
}

export interface Chance {
  /** The day the number is for. */
  readonly day: string | null;
  /** Whole percent, and the same as the site writes it. */
  readonly no_school: number | null;
  readonly no_school_text: string | null;
  readonly delay: number | null;
  readonly delay_text: string | null;
  readonly why_none: None | null;
  /** The day the next chance comes, where that is known. */
  readonly comes_on: string | null;
  readonly message: string | null;
}

function without(none: None, message: string, comesOn: string | null = null): Chance {
  return {
    day: null,
    no_school: null,
    no_school_text: null,
    delay: null,
    delay_text: null,
    why_none: none,
    comes_on: comesOn,
    message,
  };
}

/** The forecast the site shows for a place, or why it shows none. */
export type Outlook =
  | {
      readonly none: null;
      readonly day: string;
      readonly forecast: Extract<DayForecast, { state: 'forecast' }>;
      readonly zone: string;
    }
  | {
      readonly none: None;
      /** The place's own clock, where the forecast has the place. */
      readonly zone: string | null;
      /** The last day a status is posted for at every school of it, or null. */
      readonly posted: string | null;
    };

/**
 * The chance the site shows for a place at `now`, as the forecast has it, or why it shows none.
 * `postedOn` says which days have none because of what is posted.
 */
export function outlookAt(
  place: Place,
  closings: ClosingsFile,
  file: PredictionsFile,
  now: number,
  postedOn = postedDays,
): Outlook {
  const made = Date.parse(file.generated_at);
  const entry = entryOf(file, place);
  const zone = entry?.zone ?? null;
  if (now - made > TOO_OLD || made - now > TOO_NEW) return { none: 'too_old', zone, posted: null };
  if (entry === null || zone === null) return { none: 'not_here', zone, posted: null };
  const today = localDate(now, zone);
  const at = file.days.indexOf(today);
  if (at < 0 || entry.days[at] === undefined) return { none: 'not_here', zone, posted: null };
  const posted = postedOn(closings, place, today);
  const tomorrow = addDays(today, 1);
  /** The two days a chance is given for, and whether each has none for now. */
  let waits = true;
  for (const [day, forecast] of [
    [today, entry.days[at]],
    [tomorrow, entry.days[at + 1]],
  ] as const) {
    // After a place's midnight the next forecast still has to bring its tomorrow.
    if (forecast === undefined) waits &&= at > 0;
    else if (forecast.state === 'forecast' && !begun(day, forecast, zone, now)) {
      if (!posted.has(day)) return { none: null, day, forecast, zone };
    }
  }
  if (posted.size > 0) return { none: 'posted', zone, posted: [...posted].sort().at(-1)! };
  // Our calendar has a school day tomorrow and the forecast has none: then no day is named.
  const named = waits && nextChance(today).shows !== today;
  return { none: named ? 'no_school_day' : 'not_yet', zone, posted: null };
}

/** The same as this API says it. */
export function chanceAt(
  place: Place,
  closings: ClosingsFile,
  file: PredictionsFile,
  now: number,
): Chance {
  const outlook = outlookAt(place, closings, file, now);
  if (outlook.none === null) {
    const { p_no_school: noSchool, p_delay: delay } = outlook.forecast;
    return {
      day: outlook.day,
      no_school: Math.round(noSchool * 100),
      no_school_text: percent(noSchool),
      delay: Math.round(delay * 100),
      delay_text: percent(delay),
      why_none: null,
      comes_on: null,
      message: null,
    };
  }
  if (outlook.none !== 'no_school_day') return without(outlook.none, SAYS[outlook.none]);
  const next = nextChance(localDate(now, outlook.zone!));
  return without(
    'no_school_day',
    `There is no school day ahead in our forecast. The chance for ${next.day} comes on ${next.shows}.`,
    next.shows,
  );
}

function answer(place: Place, closings: ClosingsFile, file: PredictionsFile, now: number) {
  const made = Date.parse(file.generated_at);
  if (!Number.isFinite(made)) throw new Unreadable('no time of the forecast');
  return {
    ...chanceAt(place, closings, file, now),
    made_at: isoSeconds(made),
    age_seconds: Math.max(0, Math.floor((now - made) / 1000)),
    credit: CREDIT,
  };
}

export function schoolChance(
  { id, name, city, state, district, position, districtPosition }: SchoolPlace,
  closings: ClosingsFile,
  file: PredictionsFile,
  now: number,
) {
  return {
    school: { id, name, city, state, district },
    ...answer({ district: districtPosition, school: position, schools: 1 }, closings, file, now),
    link: `${SITE}/?school=${id}`,
  };
}

export function districtChance(
  { id, name, state, position, first, ids }: DistrictPlace,
  closings: ClosingsFile,
  file: PredictionsFile,
  now: number,
) {
  return {
    district: { id, name, state, schools: ids.length },
    ...answer({ district: position, school: first, schools: ids.length }, closings, file, now),
    link: `${SITE}/?district=${id}`,
  };
}

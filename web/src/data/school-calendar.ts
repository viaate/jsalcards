/**
 * The school days of the site's one calendar, as the pipeline that writes the chances holds them
 * (pipeline/snowlight/predict/calendar.py is_school_day): Monday to Friday from August 15 to June
 * 15, except Thanksgiving Thursday and Friday and December 24 to January 1. It is no school's own
 * calendar, so nothing here says that a school is off; it says which day the next chance is for.
 */

import type { LocalDate } from '../types/generated/index.ts';

const DAY_MS = 86_400_000;

/** A long time off, by what most schools call it. */
export type LongBreak = 'winter' | 'summer';

/** The next chance: the day it is for, the day it first shows, and the long break before it. */
export interface NextChance {
  readonly day: LocalDate;
  readonly shows: LocalDate;
  readonly after: LongBreak | null;
}

/** `days` calendar days after `day`. */
function plus(day: LocalDate, days: number): LocalDate {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The long break `day` is in, or null. */
function longBreak(day: LocalDate): LongBreak | null {
  const monthDay = day.slice(5);
  if (monthDay >= '12-24' || monthDay === '01-01') return 'winter';
  return monthDay > '06-15' && monthDay < '08-15' ? 'summer' : null;
}

/** Whether `day` is a school day in the calendar the chances are made by. */
export function isSchoolDay(day: LocalDate): boolean {
  const at = new Date(`${day}T00:00:00Z`);
  const weekday = at.getUTCDay();
  if (weekday === 0 || weekday === 6 || longBreak(day) !== null) return false;
  if (at.getUTCMonth() !== 10) return true;
  // Thanksgiving, the fourth Thursday of November, and the Friday after it.
  const date = at.getUTCDate();
  return !(
    (weekday === 4 && date >= 22 && date <= 28) ||
    (weekday === 5 && date >= 23 && date <= 29)
  );
}

/**
 * The school day before `day`, for a day the pipeline counts as one right after a closing
 * (pipeline/snowlight/predict/day_after.py closed_day): Friday for a Monday and for the Tuesday
 * after Martin Luther King Jr. Day or Presidents' Day (the third Monday of January and of
 * February), else the day before. No file has such a day after a longer break, so this is the
 * pipeline's day on every day it is asked of (test_day_after.py holds the two to each other).
 */
export function schoolDayBefore(day: LocalDate): LocalDate {
  const [, month, date] = day.split('-').map(Number) as [number, number, number];
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 1) return plus(day, -3);
  return plus(day, weekday === 2 && month <= 2 && date >= 16 && date <= 22 ? -4 : -1);
}

/**
 * The next chance after `today`, a school's own day: for the next school day, and first shown the
 * day before it, as each file holds a day and the next one alone (calendar.py forecast_days). The
 * break is the one in the whole run of days off around `today`: Saturday, January 2, is still
 * winter break, though its own weekend is not named one.
 */
export function nextChance(today: LocalDate): NextChance {
  let after: LongBreak | null = null;
  for (let day = today; !isSchoolDay(day); day = plus(day, -1)) after ??= longBreak(day);
  let day = plus(today, 1);
  for (; !isSchoolDay(day); day = plus(day, 1)) after ??= longBreak(day);
  return { day, shows: plus(day, -1), after };
}

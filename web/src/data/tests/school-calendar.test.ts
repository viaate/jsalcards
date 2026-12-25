/**
 * The site's calendar is the pipeline's (pipeline/snowlight/predict/calendar.py): the weekdays off
 * by hand for two school years, and the lines of that file the rule is copied from, so a change
 * there fails here until this side follows.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { isSchoolDay, nextChance, schoolDayBefore } from '../school-calendar';

/** Every weekday from `first` to `last` that is no school day. */
function weekdaysOff(first: string, last: string): string[] {
  const off: string[] = [];
  for (let at = Date.parse(first); at <= Date.parse(last); at += 86_400_000) {
    const day = new Date(at).toISOString().slice(0, 10);
    const weekday = new Date(at).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !isSchoolDay(day)) off.push(day.slice(5));
  }
  return off;
}

describe('the school days the chances are made for', () => {
  it('are Monday to Friday but Thanksgiving’s two and winter break', () => {
    expect(weekdaysOff('2026-08-15', '2027-06-15')).toEqual([
      '11-26',
      '11-27',
      '12-24',
      '12-25',
      '12-28',
      '12-29',
      '12-30',
      '12-31',
      '01-01',
    ]);
    // Thanksgiving at its latest, Nov 28, and at its earliest, Nov 22.
    expect(weekdaysOff('2024-11-01', '2024-11-30')).toEqual(['11-28', '11-29']);
    expect(weekdaysOff('2029-11-01', '2029-11-30')).toEqual(['11-22', '11-23']);
    // Outside August 15 to June 15.
    expect(isSchoolDay('2027-06-15')).toBe(true);
    expect(isSchoolDay('2027-06-16')).toBe(false);
    expect(isSchoolDay('2028-08-14')).toBe(false);
    expect(isSchoolDay('2028-08-15')).toBe(true);
    expect([isSchoolDay('2027-01-09'), isSchoolDay('2027-01-10')]).toEqual([false, false]);
  });

  it('give the next chance its day, the day it first shows and the break before it', () => {
    const next = { day: '2027-01-04', shows: '2027-01-03', after: 'winter' };
    for (const day of ['2026-12-23', '2026-12-25', '2027-01-01', '2027-01-02', '2027-01-03']) {
      expect([day, nextChance(day)]).toEqual([day, next]);
    }
    expect(nextChance('2026-12-18')).toEqual({
      day: '2026-12-21',
      shows: '2026-12-20',
      after: null,
    });
    expect(nextChance('2026-11-25')).toEqual({
      day: '2026-11-30',
      shows: '2026-11-29',
      after: null,
    });
    expect(nextChance('2027-01-12')).toEqual({
      day: '2027-01-13',
      shows: '2027-01-12',
      after: null,
    });
    expect(nextChance('2027-06-15').shows).toBe('2027-08-15');
  });

  it('are the pipeline’s own', () => {
    const file = path.join(process.cwd(), '../pipeline/snowlight/predict/calendar.py');
    const python = readFileSync(file, 'utf8');
    for (const line of [
      'FIRST_DAY: Final = (8, 15)',
      'LAST_DAY: Final = (6, 15)',
      'return (day.month == DECEMBER and day.day >= 24) or (day.month == 1 and day.day == 1)',
      'if day.weekday() > FRIDAY or not in_season(day) or winter_break(day):',
      'return day not in (feast, feast + _ONE_DAY)',
      'return today, today + _ONE_DAY',
    ]) {
      expect(python).toContain(line);
    }
  });
});

describe('the school day before a day right after a closing', () => {
  it('is the day before, and Friday over a weekend and over a holiday Monday', () => {
    for (const [day, before] of [
      ['2027-01-13', '2027-01-12'],
      ['2027-01-15', '2027-01-14'],
      ['2027-01-11', '2027-01-08'],
      // Martin Luther King Jr. Day and Presidents' Day at their earliest and their latest.
      ['2029-01-16', '2029-01-12'],
      ['2030-01-22', '2030-01-18'],
      ['2027-02-16', '2027-02-12'],
      ['2028-02-22', '2028-02-18'],
      // The Tuesdays beside them, and the month's change.
      ['2027-01-12', '2027-01-11'],
      ['2027-01-26', '2027-01-25'],
      ['2027-03-16', '2027-03-15'],
      ['2027-03-01', '2027-02-26'],
    ] as const) {
      expect(schoolDayBefore(day), day).toBe(before);
    }
  });

  it('is the calendar the pipeline tells it by, line for line', () => {
    const source = readFileSync(
      path.join(import.meta.dirname, '../../../../pipeline/snowlight/predict/day_after.py'),
      'utf8',
    );
    expect(source).toContain(
      'if day in (_nth_weekday(year, 1, 0, 3), _nth_weekday(year, 2, 0, 3)):',
    );
    expect(source).toContain('MAX_GAP_DAYS: Final = 4');
  });
});

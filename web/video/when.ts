/** When a reel goes out: 7:15 on the morning after the day it shows, on the clock of its area. */
import { TURN, offsetOf } from './record.ts';
import type { DayRecord } from './record.ts';

const MORNING = 7 * 60 + 15;
/** The last of the country's clocks to turn. */
const WEST = 'America/Los_Angeles';
/** A reel made late goes out at once until then; after it, it is old news. */
const NOON = 12 * 60;

/** The day after `day`. */
export function dayAfter(day: string): string {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** `minute` of `day` on the clock of `zone`, as an instant (ms). Right after 4 AM, on every day. */
export function instant(day: string, minute: number, zone: string): number {
  // offsetOf reads the clock at noon UTC, 4 to 8 AM here: past the hour the clocks change.
  return Date.parse(`${day}T00:00:00Z`) + (minute - offsetOf(zone, day)) * 60_000;
}

/** "2026-12-16T07:15:00-05:00": `at` on the clock of `zone`. */
function isoOn(at: number, day: string, zone: string): string {
  const offset = offsetOf(zone, day);
  const wall = new Date(at + offset * 60_000).toISOString().slice(0, 19);
  const ahead = Math.abs(offset);
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${wall}${offset < 0 ? '-' : '+'}${two(Math.floor(ahead / 60))}:${two(ahead % 60)}`;
}

/** The time the reel of `day` goes out when it is planned at `now`, or null when it is too late. */
export function outAt(day: string, zone: string, now: number): string | null {
  const morning = dayAfter(day);
  if (now >= instant(morning, NOON, zone)) return null;
  return isoOn(Math.max(now, instant(morning, MORNING, zone)), morning, zone);
}

/** The newest day whose story is whole at `now`, once the site has written it (isTold). */
export function lastTold(now: number): string {
  // The map turns in the West at 11:30 PM UTC in winter, so it is today's there or an earlier one.
  let day = new Date(now).toISOString().slice(0, 10);
  while (now < instant(day, TURN, WEST)) {
    day = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  }
  return day;
}

/** The day to plan at `now` when none is named. Stops where one is over and the next not whole. */
export function dayToPlan(now: number): string {
  const day = lastTold(now);
  if (outAt(day, 'America/New_York', now) !== null) return day;
  throw new Error(
    `It is ${eastern(now)}: too late for the reels of ${day}, and too early for those of the next ` +
      'day. Run it from 6:30 PM ET on, or name a day with --day',
  );
}

const EASTERN = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
/** "Tue, Dec 15, 7:00 PM ET". */
const eastern = (at: number): string => `${EASTERN.format(at).replaceAll('\u202f', ' ')} ET`;

/**
 * What to do about a day whose story is not whole at `now`. The machine's own date may be tomorrow's
 * already, so it names the time and the day to plan now.
 */
export function notYet(day: string, now: number): string {
  const last = lastTold(now);
  const time = `It is ${eastern(now)}`;
  return last === day
    ? `${time}, and the site writes a day anew about every 5 minutes: run the same command again ` +
        'in a few minutes'
    : `${time}: the day to plan now is ${last}`;
}

/** Why the record of `day` is not planned from yet. */
export const tooSoon = (
  { day, written }: Pick<DayRecord, 'day' | 'written'>,
  now: number,
): string =>
  `the record of ${day} can still change: the site wrote it ${eastern(written.getTime())}, and it is ` +
  `whole once written after 6:30 PM ET on ${day}. ${notYet(day, now)}`;

/**
 * Whether a record holds all a video of its day will ever tell: it was written after the map had
 * turned to the next day everywhere (record.ts TURN). An earlier one can still change, so a
 * caption written from it could say another number than a video made an hour later.
 */
export function isTold({ day, written }: Pick<DayRecord, 'day' | 'written'>): boolean {
  return written.getTime() >= instant(day, TURN, WEST);
}

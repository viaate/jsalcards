/** When a reel goes out: 7:15 on the morning after the day it shows, on the clock of its area. */
import { offsetOf } from './record.ts';

const MORNING = 7 * 60 + 15;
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

/** Whether the story of `day` is whole everywhere: a video tells it up to noon (story.ts). */
export function isTold(day: string, now: number): boolean {
  return now >= instant(day, NOON, 'America/Los_Angeles');
}

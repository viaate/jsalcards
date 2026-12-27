/**
 * The words a frame writes: the clock, the numbers and what they count. Every fixed word burned
 * into a video is here, where the tests hold it to the site's word rules (scripts/check-copy.mjs).
 */
import { CLOSED } from './record.ts';
import type { Shown } from './record.ts';

const DAY = 1440;

/** "5:26 AM", for minutes after midnight (negative: the evening before). */
export function clockText(minute: number): string {
  const whole = ((Math.floor(minute) % DAY) + DAY) % DAY;
  const hour = Math.floor(whole / 60);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(twelve)}:${String(whole % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** The clocks a video can be on, and their letters. */
const CLOCKS: Readonly<Record<string, string>> = {
  'America/New_York': 'ET',
  'America/Chicago': 'CT',
  'America/Denver': 'MT',
  'America/Phoenix': 'MT',
  'America/Los_Angeles': 'PT',
};

/** "ET", for a time zone. */
export function clockLetters(zone: string): string {
  return CLOCKS[zone] ?? '';
}

/** "1,550". */
export function numberText(value: number): string {
  return String(value).replaceAll(/\B(?=(\d{3})+$)/g, ',');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Dec 15". */
export function dateText(day: string): string {
  return `${MONTHS[Number(day.slice(5, 7)) - 1] ?? ''} ${String(Number(day.slice(8, 10)))}`;
}

/** "Tuesday". */
export function weekdayText(day: string): string {
  return WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? '';
}

/** What --why can say the schools closed for. The record names a reason for very few, so it is weather by default. */
export const WHYS: readonly string[] = ['weather', 'snow', 'ice', 'cold', 'wind'];

/** Where to find the map. */
export const ADDRESS = 'snowlightmap.com';
/** What is said while the clock runs back. */
export const REWIND = 'Rewind';

const saysOf = (kind: Shown, count: number): string => {
  if (kind === CLOSED) return 'closed';
  return count === 1 ? 'starts late' : 'start late';
};

/** "schools closed for weather", under the number `count`. */
export function labelWords(lead: Shown, count: number, why: string): string {
  return `${count === 1 ? 'school' : 'schools'} ${saysOf(lead, count)} for ${why}`;
}

/** "529 start late", the line under the label. */
export function secondWords(kind: Shown, count: number): string {
  return `${numberText(count)} ${saysOf(kind, count)}`;
}

/** The day `minute` falls on, for a school day's own minutes: "Mon, Dec 14" the evening before Dec 15. */
export function dayWords(day: string, minute: number): string {
  const on = new Date(`${day}T00:00:00Z`);
  on.setUTCDate(on.getUTCDate() + Math.floor(minute / DAY));
  const that = on.toISOString().slice(0, 10);
  return `${weekdayText(that).slice(0, 3)}, ${dateText(that)}`;
}

/** "5:04 PM ET": the moment `at` on `zone`'s clock. */
export function momentText(at: string, zone: string): string {
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(at));
  return `${time.replace(/\s/gu, ' ')} ${clockLetters(zone)}`.trim();
}

/** "928 schools closed Tue, Dec 15": what the lights at the end of a spoken video are. */
export function closedWords(count: number, day: string): string {
  return `${numberText(count)} ${count === 1 ? 'school' : 'schools'} closed ${dayWords(day, 0)}`;
}

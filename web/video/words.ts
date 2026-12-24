/** The words a frame writes: the clock and the numbers. Pure, tested without a page. */

const DAY = 1440;

/** "5:26 AM", for minutes after midnight (negative: the evening before). */
export function clockText(minute: number): string {
  const whole = ((Math.floor(minute) % DAY) + DAY) % DAY;
  const hour = Math.floor(whole / 60);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(twelve)}:${String(whole % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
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

/** The day `minute` falls on, for a school day's own minutes: "Mon, Dec 14" the evening before Dec 15. */
export function dayWords(day: string, minute: number): string {
  const on = new Date(`${day}T00:00:00Z`);
  on.setUTCDate(on.getUTCDate() + Math.floor(minute / DAY));
  const that = on.toISOString().slice(0, 10);
  return `${weekdayText(that).slice(0, 3)}, ${dateText(that)}`;
}

/** A clock's letters as people write them, the same all year: "ET". */
const CLOCKS: Readonly<Record<string, string>> = {
  Eastern: 'ET',
  Central: 'CT',
  Mountain: 'MT',
  Pacific: 'PT',
};

/** The letters of `zone`'s clock on `day`: "ET", "CT", "MT", "PT". */
export function zoneLetters(zone: string, day: string): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find(({ type }) => type === 'timeZoneName')?.value;
  return CLOCKS[name?.split(' ')[0] ?? ''] ?? '';
}

/** "5:04 PM ET": the moment `at` on `zone`'s clock. */
export function momentText(at: string, zone: string): string {
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(at));
  return `${time.replace(/\s/gu, ' ')} ${zoneLetters(zone, at.slice(0, 10))}`.trim();
}

/** "Thu, Jan 21". */
export function shortDay(day: string): string {
  return `${weekdayText(day).slice(0, 3)}, ${dateText(day)}`;
}

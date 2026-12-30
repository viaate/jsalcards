/**
 * What a school's or a district's own page was served with of its day, for the panel the map opens
 * over it (pages/takeover.ts), while the live files the panel says its day from cannot be read: on
 * a network that blocks them, or with their server gone. The page is built every few minutes and
 * its lines each name their day, with the time they are as of, so they stand in the panel until it
 * has its own: a page that said a school is closed never turns into a panel that says nothing.
 *
 * They go with the first live file that answers for them, whatever it says, and once they are as
 * old as a live file the panel would say nothing from (PREDICTIONS_FRESH_MS).
 */
import { PREDICTIONS_FRESH_MS } from '../data/school-day';
import { servedPage } from './page-link';

/** Which of a panel's live files are not read: the closings, and the chance with them, or that alone. */
export type Unread = 'closings' | 'chance';

/** What of the day a panel waits for once it has settled, or null where it has read all it asked for. */
export function unreadOf(live: {
  readonly closings: object | null;
  readonly predictions: object | null;
}): Unread | null {
  if (live.closings === null) return 'closings';
  return live.predictions === null ? 'chance' : null;
}

/** The parts of a panel's view that say whether its day is known (school.ts, district.ts). */
export interface DayView {
  readonly page?: string;
  readonly loading: boolean;
  readonly status: readonly unknown[];
  readonly chance: unknown;
  readonly waitLine?: string | null;
  readonly unread?: Unread;
}

/** What a panel shows of its own page's day. */
export interface PageDay {
  /** The page's latest status and its chance, each as it was served, or none. */
  readonly parts: readonly HTMLElement[];
  /** Whether what the page's lists say is posted stands too. */
  readonly lists: boolean;
}

const NOTHING: PageDay = { parts: [], lists: false };

/** What `view`'s panel shows of its own page's day at `now`. */
export function pageDay(view: DayView, now: number = Date.now()): PageDay {
  const day = servedPage(view.page)?.day;
  if (day === undefined || view.unread === undefined || view.loading) return NOTHING;
  // A line of the panel's own is newer than any the page has, for either part of the day.
  if (view.status.length > 0) return NOTHING;
  const stands = (part: HTMLElement | null): part is HTMLElement => {
    const at = Date.parse(part?.querySelector('time')?.dateTime ?? '');
    return now - at <= PREDICTIONS_FRESH_MS;
  };
  const status = view.unread === 'closings' && stands(day.status);
  const chance = view.chance === null && (view.waitLine ?? null) === null && stands(day.chance);
  return {
    parts: [...(status ? [day.status] : []), ...(chance ? [day.chance] : [])],
    lists: status,
  };
}

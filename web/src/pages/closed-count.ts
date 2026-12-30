/**
 * How many districts are closed, in a sentence a news story can quote, at one address that never
 * moves: /schools/#closed-today and /schools/<state>/#closed-today (words in copy-closed-count.ts).
 * It counts what the page's own lists hold (posted.ts statePosts and districtsWith), so it is the
 * number they give, and each state's count is its part of the whole map's.
 *
 * The number is of districts with at least half their schools closed, as a list's row says
 * "Closed". Private schools, delays, remote days, early dismissals and districts with fewer schools
 * closed stand beside it, each district once.
 *
 * The days are the page's own (posted.ts saidDays): the day it is, and the next school day once
 * something is posted for it. When the day is over by the clock of the state (on /schools/, of
 * every state), the next one comes first and the day over is told as past, where anything was
 * posted for it. With no closings file a page may use there is no number, and the address stays.
 */
import { STATUS_KEYS } from '../copy.ts';
import type { StatusKey } from '../copy.ts';
import { closedCountCopy, closedCountFormat } from '../copy-closed-count.ts';
import type { Beside, ClosedDay, When } from '../copy-closed-count.ts';
import { format } from '../copy-format.ts';
import type { LocalDate } from '../types/generated/index.ts';
import { districtsWith, saidDays } from './posted.ts';
import type { DayEntry, StatePosts } from './posted.ts';
import { escapeHtml } from './render.ts';
import type { StateEntry } from './render.ts';

/** The count's fixed place on each page that has it: links to it stand in other people's stories. */
export const CLOSED_ID = 'closed-today';

/** How many of a day's entries have what. */
function besideOf(entries: readonly DayEntry[]): Beside {
  const schools = (kind: 'private' | 'public'): Record<StatusKey, number> => {
    const own = entries.filter(({ unit }) => unit.kind === kind);
    // A school has one status a day.
    const having = (status: StatusKey): number =>
      own.filter(({ posts }) => posts[0]?.status === status).length;
    return Object.fromEntries(STATUS_KEYS.map((status) => [status, having(status)])) as Record<
      StatusKey,
      number
    >;
  };
  const { partly, ...districts } = districtsWith(entries);
  return { districts, partly, privates: schools('private'), publics: schools('public') };
}

/** The days a page says a count of, in its order, from what each of `posted` holds. */
function daysOf(
  posted: readonly StatePosts[],
  timeZone: string,
  state: string | null,
  /** Whether the file, close to midnight, has let go of the day's closings of a zone further east. */
  halfGone: (today: LocalDate) => boolean,
): ClosedDay[] {
  const at = posted[0]?.at;
  if (at === undefined) return [];
  const today = format.localDay(at, timeZone);
  const entriesOn = (day: LocalDate): readonly DayEntry[] =>
    posted.flatMap(({ days }) => days.find((listed) => listed.day === day)?.entries ?? []);
  const counted = (day: LocalDate, when: When): ClosedDay => ({
    day,
    when,
    state,
    beside: besideOf(entriesOn(day)),
  });
  const days = saidDays(today);
  const next = days.at(-1) ?? today;
  // On a weekend the next school day is the one it is about.
  if (days.length === 1) return [counted(next, 'ahead')];
  if (posted.some(({ said }) => said.includes(today))) {
    return [counted(today, 'now'), ...(entriesOn(next).length > 0 ? [counted(next, 'ahead')] : [])];
  }
  const past = entriesOn(today).length > 0 && !halfGone(today);
  return [counted(next, 'ahead'), ...(past ? [counted(today, 'over')] : [])];
}

/**
 * The count in the lists' own type (render.ts PAGE_CSS): that sheet's name stands on every school's
 * page, so a rule of its own there would change them all. `big` where no large sentence is over it.
 */
function markup(
  days: readonly ClosedDay[],
  { at, timeZone }: { readonly at: Date; readonly timeZone: string },
  rest: string,
  big: boolean,
): string {
  const said = days.map((day) => {
    const others = escapeHtml(closedCountFormat.others(day.beside));
    const text = escapeHtml(closedCountFormat.sentence(day, at, timeZone));
    if (big)
      return `<p class="answer">${text}${others === '' ? '' : ` <small>${others}</small>`}</p>`;
    return `<p><strong>${text}</strong>${others === '' ? '' : ` ${others}`}</p>`;
  });
  return [
    `<div id="${CLOSED_ID}">${said.join('')}`,
    `<p class="at">${escapeHtml(closedCountCopy.from)}</p>`,
    `<p class="at">${escapeHtml(`${closedCountCopy.counts} ${rest}`)}</p>`,
    `<p><a class="ask" href="#${CLOSED_ID}">${escapeHtml(closedCountCopy.link)}</a></p></div>`,
  ].join('');
}

/** Where no page may say: the place a link leads to, without a number. */
function missing(): string {
  return `<div id="${CLOSED_ID}"><p>${escapeHtml(closedCountCopy.missing)}</p></div>`;
}

/** On a state's page, told by its clock; `rest` is its line on what is not posted. */
export function stateCount(
  { name, posted, districts, privates }: StateEntry,
  rest: string,
): string {
  if (posted === null) return missing();
  const { at, timeZone } = posted;
  const halfGone = (today: LocalDate): boolean => {
    const zones = new Set(
      [...districts, ...privates].flatMap(({ status }) => status?.timeZone ?? []),
    );
    return [...zones].some((zone) => format.localDay(at, zone) > today);
  };
  return markup(daysOf([posted], timeZone, name, halfGone), posted, rest, false);
}

/** On /schools/, for the whole map, told by `timeZone`, the clock furthest east. */
export function countryCount(states: readonly StateEntry[], timeZone: string): string {
  const posted = states.flatMap((state) => state.posted ?? []);
  const at = posted[0]?.at;
  if (at === undefined) return missing();
  const days = daysOf(posted, timeZone, null, () => false);
  return markup(days, { at, timeZone }, closedCountCopy.limits, true);
}

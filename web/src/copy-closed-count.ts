/**
 * The words of the count of closed districts (pages/closed-count.ts), on /schools/ and on each
 * state's page: sentences somebody can put in a news story as they stand. Only the build reads this
 * file. The same rules hold here as in src/copy.ts, and `npm run lint:copy` reads it as the site's
 * copy (scripts/check-copy.mjs COPY_MODULES).
 *
 * - Every day has its date, and is never "today" or "tomorrow": a page, and a story that quotes it,
 *   is read later (copy-pages.ts). A day that is over "was", the next one "will be".
 * - Every sentence has the time of the closings file, and a state's has the state's name.
 * - It is what is posted, never what is so: never "all" or "only", and never that a school is open.
 */
import { copy } from './copy.ts';
import type { StatusKey } from './copy.ts';
import { format } from './copy-format.ts';
import { listFormat, pagesFormat } from './copy-pages.ts';

export const closedCountCopy = /* @__PURE__ */ Object.freeze({
  /** To this count itself, for whoever wants its address. */
  link: 'Link to this count',
  /** Where the closings could not be read. */
  missing: 'The count of closed districts can’t be shown right now. Look again in a few minutes.',
  /**
   * Where it comes from (docs/live.md, "The reader": every 5 minutes from 4 to 9 AM and from 6 to
   * 11 PM where the list is, and in a weather alert; else every 30).
   */
  from: `${copy.appName} counts closings posted by school districts, news stations and states. It reads most lists again about every 5 minutes in the morning and evening, and about every 30 minutes at other times.`,
  /** What a district is, and when it is closed (pages/posted.ts districtsWith). */
  counts:
    'A district counts as closed when at least half of its schools are. A charter school that runs on its own counts as a district. Planned days off are not counted.',
  /** On /schools/; a state's page has a line of its own that says so (stateFormat). */
  limits:
    'Some closings can be missing, and more can be posted at any time. Alaska and Hawaii are not on the map.',
});

/** Whether the day is over, the one it is, or still to come. */
export type When = 'over' | 'now' | 'ahead';

const ARE: Readonly<Record<When, readonly [one: string, several: string]>> = {
  over: ['was', 'were'],
  now: ['is', 'are'],
  ahead: ['will be', 'will be'],
};

/** What is posted for a day besides the districts that are closed; every number can be 0. */
export interface Beside {
  /** The districts with a status for at least half their schools; `closed` is said before them. */
  readonly districts: Readonly<Record<StatusKey, number>>;
  /** The districts with less than that: with a closing among it, and without. */
  readonly partly: { readonly closed: number; readonly other: number };
  /** The schools outside a district. */
  readonly privates: Readonly<Record<StatusKey, number>>;
  readonly publics: Readonly<Record<StatusKey, number>>;
}

export interface ClosedDay {
  readonly day: string;
  readonly when: When;
  /** The state's name; null for the whole map. */
  readonly state: string | null;
  readonly beside: Beside;
}

/** The time of the file, "6:40 AM EST"; with its day where the sentence is about another. */
function by(at: Date, timeZone: string, day: string): string {
  const said = pagesFormat.moment(at, timeZone);
  const cut = said.lastIndexOf(', ');
  const time = said.slice(cut + 2);
  return format.localDay(at, timeZone) === day ? time : `${time} on ${said.slice(0, cut)}`;
}

/** "a", "a and b", "a, b and c". */
function listed(parts: readonly string[]): string {
  return parts.length < 2
    ? parts.join('')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`;
}

/** "30 closed and 4 delayed", in the statuses' order; '' for none. */
function counts(of: Readonly<Record<StatusKey, number>>): string {
  return listed(
    (Object.keys(of) as StatusKey[])
      .filter((status) => of[status] > 0)
      .map((status) => listFormat.counted(of[status], status)),
  );
}

/**
 * The sentence with the number: "212 school districts are closed Tue, Jan 5, as posted by 6:40 AM
 * EST."; on a state's page "in Ohio" too. With no district closed: "No school district is posted
 * as closed for Tue, Jan 5 so far, as of 6:40 AM EST."; with nothing at all: "Nothing is posted for
 * Tue, Jan 5 so far, as of 6:40 AM EST."
 */
function sentence({ day, when, state, beside }: ClosedDay, at: Date, timeZone: string): string {
  const n = beside.districts.closed;
  const where = state === null ? '' : ` in ${state}`;
  const time = by(at, timeZone, day);
  // One piece, so no line of the large sentence ends inside it.
  const on = format.day(day).replace(/ /gu, '\u00a0');
  if (n > 0) {
    const [one, several] = ARE[when];
    return `${format.number(n)} school ${n === 1 ? 'district' : 'districts'}${where} ${n === 1 ? one : several} closed ${on}, as posted by ${time}.`;
  }
  const of = `for ${on} so far, as of ${time}.`;
  return others(beside) === ''
    ? `Nothing is posted${where} ${of}`
    : `No school district${where} is posted as closed ${of}`;
}

/**
 * The others beside it, each apart: "Also posted: 14 districts delayed, 2 remote and 5 with some
 * schools closed. Private schools: 30 closed and 4 delayed."; '' where there are none.
 */
function others({ districts, partly, privates, publics }: Beside): string {
  const own = [
    ...(['delayed', 'remote', 'earlyDismissal'] as const).map(
      (status) => [districts[status], listFormat.counted(districts[status], status)] as const,
    ),
    [partly.closed, `${format.number(partly.closed)} with some schools closed`] as const,
    [partly.other, `${format.number(partly.other)} with other changes at some schools`] as const,
  ].filter(([n]) => n > 0);
  // The first number says what is counted: "14 districts delayed, 2 remote".
  const named = own.map(([n, text], i) =>
    i > 0 ? text : text.replace(' ', n === 1 ? ' district ' : ' districts '),
  );
  return [
    ['Also posted', listed(named)],
    ['Private schools', counts(privates)],
    ['Public schools outside a district', counts(publics)],
  ]
    .filter(([, said]) => said !== '')
    .map(([lead, said]) => `${lead ?? ''}: ${said ?? ''}.`)
    .join(' ');
}

export const closedCountFormat = /* @__PURE__ */ Object.freeze({ sentence, others });

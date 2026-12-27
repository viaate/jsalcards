/**
 * What is posted for a district, a private school or a state, as the state pages, the district
 * pages and "Near here" say it (render.ts): each school's own status, read as its page and the map
 * read it (lines.ts statusAt), added up by day and status. A district says a status whole where
 * every school of it has it, and gives how many do where they do not. A delay's length and the
 * weather are said only where every school with the status gives the same.
 *
 * An online school has no building a storm can close, so closings lists seldom name one: a district
 * counts it only where something is posted for it too.
 *
 * Nothing is said of a school whose clock is not known, and nothing at all without a closings file
 * a page may use (lines.ts closingsAt), as on a school's own page.
 */

import { STATUS_KEYS } from '../copy.ts';
import type { StatusKey } from '../copy.ts';
import { format } from '../copy-format.ts';
import { pagesFormat } from '../copy-pages.ts';
import type { LocalDate } from '../types/generated/index.ts';
import { shortKey } from './changes.ts';
import { closingsAt, nextDay, postedRows, rowDetail, rowReason } from './lines.ts';
import { schoolZoneOf, statusAt, statusKey } from './lines.ts';
import type { Block, LiveContext, PostedDay } from './lines.ts';

const DOT = ' · ';

/** A status posted for a day: how many of the unit's schools have it, of how many. */
export interface Posted {
  readonly day: LocalDate;
  readonly status: StatusKey;
  readonly count: number;
  readonly of: number;
  /** "2-hour delay", where every school with it says the same; or null. */
  readonly detail: string | null;
  /** "Winter storm", likewise. */
  readonly reason: string | null;
}

/** What the closings file says of a district or a school. */
export interface UnitPosts {
  /** The clock its days are told by. */
  readonly timeZone: string;
  readonly at: Date;
  readonly generatedAt: string;
  /** Its today at the file's time. */
  readonly today: LocalDate;
  /** By day, then in the statuses' order; empty where nothing is posted. */
  readonly posts: readonly Posted[];
  /** Whether every school of it has a status today, and tomorrow. */
  readonly settled: { readonly today: boolean; readonly tomorrow: boolean };
}

/** The one value they all give, or null. */
function shared(values: readonly (string | null)[]): string | null {
  const first = values[0] ?? null;
  return values.every((value) => value === first) ? first : null;
}

/**
 * A district's posts from its `schools`' (positions in the directory), or one school's; or null.
 * `virtual` says which of them are online alone.
 */
export function unitPosts(
  context: LiveContext,
  schools: readonly number[],
  district: number,
  virtual: (school: number) => boolean = () => false,
): UnitPosts | null {
  const at = closingsAt(context);
  const first = schools[0];
  if (at === null || first === undefined) return null;
  const timeZone = schoolZoneOf(context, first, district);
  if (timeZone === null) return null;
  try {
    const today = format.localDay(at, timeZone);
    const counted = schools.filter((s) => !virtual(s) || context.listed.has(s)).length;
    const found = new Map<LocalDate, Map<StatusKey, [string | null, string | null][]>>();
    for (const school of schools) {
      if (!context.listed.has(school)) continue;
      for (const { day, row } of postedRows(statusAt(context, school, timeZone, at), today)) {
        const statuses = found.get(day) ?? new Map<StatusKey, [string | null, string | null][]>();
        found.set(day, statuses);
        const key = statusKey(row.status);
        const rows = statuses.get(key) ?? [];
        statuses.set(key, rows);
        rows.push([rowDetail(row), rowReason(row)]);
      }
    }
    const posts: Posted[] = [];
    for (const day of [...found.keys()].sort()) {
      for (const status of STATUS_KEYS) {
        const rows = found.get(day)?.get(status);
        if (rows === undefined) continue;
        posts.push({
          day,
          status,
          count: rows.length,
          of: counted,
          detail: shared(rows.map(([detail]) => detail)),
          reason: shared(rows.map(([, reason]) => reason)),
        });
      }
    }
    const all = (day: LocalDate): boolean =>
      posts.reduce((sum, post) => sum + (post.day === day ? post.count : 0), 0) === schools.length;
    return {
      timeZone,
      at,
      generatedAt: context.live.closings?.generated_at ?? '',
      today,
      posts,
      settled: { today: all(today), tomorrow: all(nextDay(today)) },
    };
  } catch {
    // A zone or a value the formatters refuse: nothing rather than something wrong.
    return null;
  }
}

/** What follows a post's status: "12 of 41 schools", "2-hour delay", "Winter storm". */
function noteOf(post: Posted): string[] {
  return [
    post.count < post.of ? pagesFormat.someSchools(post.count, post.of) : null,
    post.detail,
    post.reason,
  ].filter((part): part is string => part !== null);
}

/** A post under its day's heading: "Closed · 12 of 41 schools · Winter storm". */
export function postText(post: Posted): string {
  return [pagesFormat.statusName(post.status), ...noteOf(post)].join(DOT);
}

/** A post with its day: "Closed Tue, Dec 1 · 12 of 41 schools · Winter storm". */
export function postLine(post: Posted): string {
  return [pagesFormat.statusOn(post.status, post.day), ...noteOf(post)].join(DOT);
}

/** Whether a calendar day is a Saturday or a Sunday. */
function weekend(day: LocalDate): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** The days a page says something of, posted or not: today, unless it is a weekend's, and the next school day. */
export function saidDays(today: LocalDate): LocalDate[] {
  let next = nextDay(today);
  while (weekend(next)) next = nextDay(next);
  return weekend(today) ? [next] : [today, next];
}

/**
 * A district's status as its page says it: a line for each status posted for a day, and one for
 * today and for the next school day where nothing is; null where no page may say.
 */
export function districtBlock(unit: UnitPosts | null): Block | null {
  if (unit === null) return null;
  const rows = [
    ...unit.posts.map((post) => ({ day: post.day, status: post.status, line: postLine(post) })),
    ...saidDays(unit.today)
      .filter((day) => !unit.posts.some((post) => post.day === day))
      .map((day) => ({ day, status: null, line: pagesFormat.nothingPosted(day) })),
  ].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return {
    lines: rows.map((row) => row.line),
    at: unit.at,
    generatedAt: unit.generatedAt,
    timeZone: unit.timeZone,
    key: shortKey(unit.posts),
    days: [...new Set(rows.map((row) => row.day))].map((day) => mostPosted(unit, day)),
  };
}

/** The status most of a district's schools have that day, for its first sentence. */
function mostPosted(unit: UnitPosts, day: LocalDate): PostedDay {
  const [most] = unit.posts
    .filter((post) => post.day === day)
    .sort(
      (a, b) => b.count - a.count || STATUS_KEYS.indexOf(a.status) - STATUS_KEYS.indexOf(b.status),
    );
  if (most === undefined) return { day, status: null };
  const { status, count, of } = most;
  return count < of ? { day, status, some: [count, of] } : { day, status };
}

/**
 * A state's first sentence, or its private schools': for today and the next school day, how many
 * districts and schools outside one have something posted. Null where no page may say.
 */
export function stateAnswer(
  posted: StatePosts | null,
  state: string,
  privates: boolean,
): string | null {
  if (posted === null) return null;
  return pagesFormat.stateAnswer(
    state,
    posted.days.slice(0, 2).map(({ day, entries }) => {
      const districts = entries.filter(({ unit }) => unit.district).length;
      return { day, districts, schools: entries.length - districts };
    }),
    privates,
  );
}

/** A district or a school on a state's list. */
export interface ListedUnit {
  readonly name: string;
  readonly path: string;
  readonly county: string | null;
  /** Whether it is a district, or a school outside one. */
  readonly district: boolean;
  readonly posts: UnitPosts | null;
}

/** One entry of a day: who it is for, and what is posted for that day. */
export interface DayEntry {
  readonly unit: ListedUnit;
  readonly posts: readonly Posted[];
}

/** A day of a state's list, with everyone who has something posted for it. */
export interface PostedDays {
  readonly day: LocalDate;
  readonly entries: readonly DayEntry[];
}

/** What is posted across a state, by day. */
export interface StatePosts {
  readonly at: Date;
  /** The clock most of the state's units keep. */
  readonly timeZone: string;
  /** Today and the next school day, and every other day something is posted for; earliest first. */
  readonly days: readonly PostedDays[];
}

/** What is posted for `units`, or null where no page may say (no unit of it has any answer). */
export function statePosts(units: readonly ListedUnit[]): StatePosts | null {
  const clocks = new Map<string, { count: number; posts: UnitPosts }>();
  for (const { posts } of units) {
    if (posts === null) continue;
    const known = clocks.get(posts.timeZone);
    if (known === undefined) clocks.set(posts.timeZone, { count: 1, posts });
    else known.count++;
  }
  const most = [...clocks.values()].sort((a, b) => b.count - a.count)[0]?.posts;
  if (most === undefined) return null;
  const days = new Map<LocalDate, DayEntry[]>(saidDays(most.today).map((day) => [day, []]));
  for (const unit of units) {
    const by = new Map<LocalDate, Posted[]>();
    for (const post of unit.posts?.posts ?? []) {
      by.set(post.day, [...(by.get(post.day) ?? []), post]);
    }
    for (const [day, posts] of by) days.set(day, [...(days.get(day) ?? []), { unit, posts }]);
  }
  return {
    at: most.at,
    timeZone: most.timeZone,
    days: [...days.entries()]
      .map(([day, entries]) => ({ day, entries }))
      .sort((a, b) => (a.day < b.day ? -1 : 1)),
  };
}

/**
 * What of a state's list its page's lastmod counts as a change (changes.ts): who has what posted
 * for each day; a day with nothing says nothing new. Null where no page may say.
 */
export function postedKey(posted: StatePosts | null): string | null {
  if (posted === null) return null;
  return shortKey(
    posted.days.flatMap(({ entries }) => entries.map(({ unit, posts }) => [unit.path, posts])),
  );
}

/** The most entries a day lists in one run; a longer day is grouped by county, whole. */
export const LIST_WHOLE = 40;

/** A day's entries by county, by name, with those whose county is not known last (null). */
export function byCounty(
  entries: readonly DayEntry[],
): { readonly county: string | null; readonly entries: readonly DayEntry[] }[] {
  const groups = new Map<string | null, DayEntry[]>();
  for (const entry of entries) {
    const group = groups.get(entry.unit.county);
    if (group === undefined) groups.set(entry.unit.county, [entry]);
    else group.push(entry);
  }
  return [...groups.entries()]
    .map(([county, group]) => ({ county, entries: group }))
    .sort((a, b) =>
      a.county === null ? 1 : b.county === null ? -1 : a.county.localeCompare(b.county, 'en'),
    );
}

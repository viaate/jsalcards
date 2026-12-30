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

import { copy, STATUS_KEYS } from '../copy.ts';
import type { StatusKey } from '../copy.ts';
import { format } from '../copy-format.ts';
import { localHour } from '../copy-chance.ts';
import { listFormat, pagesFormat } from '../copy-pages.ts';
import type { LocalDate } from '../types/generated/index.ts';
import { shortKey } from './changes.ts';
import { closingsAt, nextDay, postedRows, rowDelay, rowDetail, rowReason } from './lines.ts';
import { schoolZoneOf, statusAt, statusKey } from './lines.ts';
import type { Block, LiveContext, PostedDay } from './lines.ts';
import type { StatusRow } from '../data/school-day.ts';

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
  /** A delay's length alone, without when it starts ("2-hour delay"), likewise. */
  readonly delay: string | null;
  /** The schools that have it, by position in the directory. */
  readonly schools: readonly number[];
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
  /** Whether every school of it has a status today and tomorrow, and all the days for which every one has. */
  readonly settled: {
    readonly today: boolean;
    readonly tomorrow: boolean;
    readonly days: readonly LocalDate[];
  };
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
    const found = new Map<LocalDate, Map<StatusKey, Map<number, StatusRow>>>();
    for (const school of schools) {
      if (!context.listed.has(school)) continue;
      for (const { day, row } of postedRows(statusAt(context, school, timeZone, at), today)) {
        const statuses = found.get(day) ?? new Map<StatusKey, Map<number, StatusRow>>();
        found.set(day, statuses);
        const key = statusKey(row.status);
        const having = statuses.get(key) ?? new Map<number, StatusRow>();
        statuses.set(key, having.set(school, row));
      }
    }
    const posts: Posted[] = [];
    for (const day of [...found.keys()].sort()) {
      for (const status of STATUS_KEYS) {
        const having = found.get(day)?.get(status);
        if (having === undefined) continue;
        const rows = [...having.values()];
        posts.push({
          day,
          status,
          count: rows.length,
          of: counted,
          detail: shared(rows.map(rowDetail)),
          reason: shared(rows.map(rowReason)),
          delay: shared(rows.map(rowDelay)),
          schools: [...having.keys()],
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
      settled: {
        today: all(today),
        tomorrow: all(nextDay(today)),
        days: [...found.keys()].filter(all),
      },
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

/** A post with its day: "Closed Tue, Dec 1 · 12 of 41 schools · Winter storm". */
export function postLine(post: Posted): string {
  return [pagesFormat.statusOn(post.status, post.day), ...noteOf(post)].join(DOT);
}

/** What of a post postLine says, for the key of a page that says it (changes.ts). */
export function saidOf({ day, status, count, of, detail, reason }: Posted): object {
  return { day, status, count, of, detail, reason };
}

/**
 * What of a district's posts its page says, by day (changes.ts PostedKey): each day's own posts, and
 * where only some of its schools have one, each school's (`members`, by its id). A day's key is the
 * same whatever is posted for another.
 */
export function postedByDay(
  unit: UnitPosts,
  members: readonly (readonly [id: string | undefined, posts: UnitPosts])[],
): string {
  return [...new Set(unit.posts.map(({ day }) => day))]
    .map((day) => {
      const of = ({ posts }: UnitPosts): Posted[] => posts.filter((post) => post.day === day);
      const said = of(unit);
      const own = said.some(({ count, of: all }) => count < all)
        ? members.map(([id, posts]) => [id, of(posts).map(saidOf)])
        : [];
      return `${day}:${shortKey([said.map(saidOf), own])}`;
    })
    .join(' ');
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
    key: shortKey(unit.posts.map(saidOf)),
    days: [...new Set(rows.map((row) => row.day))].map((day) => mostPosted(unit, day)),
  };
}

/** Of a day's posts, the one most of the unit's schools have. */
function mostHave(posts: readonly Posted[]): Posted | undefined {
  return [...posts].sort(
    (a, b) => b.count - a.count || STATUS_KEYS.indexOf(a.status) - STATUS_KEYS.indexOf(b.status),
  )[0];
}

/** The status most of a district's schools have that day, for its first sentence. */
function mostPosted(unit: UnitPosts, day: LocalDate): PostedDay {
  const most = mostHave(unit.posts.filter((post) => post.day === day));
  if (most === undefined) return { day, status: null };
  const { status, count, of } = most;
  return count < of ? { day, status, some: [count, of] } : { day, status };
}

/** A district or a school on a state's list. */
export interface ListedUnit {
  readonly name: string;
  readonly path: string;
  /** Its county: for a district, the one most of its schools are in. */
  readonly county: string | null;
  /** Its town, where its name may not say which it is: a school's, and a district's that shares its name. */
  readonly town: string | null;
  /** A district, or a school outside one, private or public. */
  readonly kind: 'district' | 'private' | 'public';
  readonly posts: UnitPosts | null;
}

/** One entry of a day: who it is for, and what is posted for that day. */
export interface DayEntry {
  readonly unit: ListedUnit;
  readonly posts: readonly Posted[];
  /**
   * The counties it is listed under on a long day: its own, and each that a school of it with
   * something posted is in, so a parent there finds it too. None where no county is known.
   */
  readonly counties: readonly string[];
}

/** A day of a state's list, with everyone who has something posted for it. */
export interface PostedDays {
  readonly day: LocalDate;
  /** Whether its school day is over by the state's clock at the build. */
  readonly over: boolean;
  readonly entries: readonly DayEntry[];
}

/** What a state's list is told by, besides its units. */
export interface StatePlace {
  /** The state's own clock: the one most of its schools keep; null where none is known. */
  readonly timeZone: string | null;
  /** How many counties its schools are in. */
  readonly counties: number;
  /** The county of a school, by its position in the directory. */
  readonly countyOf: (school: number) => string | null;
}

/** What is posted across a state, by day. */
export interface StatePosts {
  readonly at: Date;
  readonly timeZone: string;
  readonly counties: number;
  /** The days its first sentence speaks of: today and the next school day (saidDays), but none that is over. */
  readonly said: readonly LocalDate[];
  /** Each day something is posted for, those that are over last; empty where nothing is. */
  readonly days: readonly PostedDays[];
}

/** The hour a school day is over, as the map's own editor takes it (admin/overview.ts). */
const SCHOOL_DAY_ENDS_HOUR = 15;

/**
 * What is posted for `units`, told by the state's clock, or null where no page may say (no unit
 * of it has any answer). Earliest first, but once a school day is over by the clock at `now`, the
 * build's, that day goes last: whoever reads the page that evening wants the next one.
 */
export function statePosts(
  units: readonly ListedUnit[],
  { timeZone, counties, countyOf }: StatePlace,
  now: Date,
): StatePosts | null {
  const at = units.find(({ posts }) => posts !== null)?.posts?.at;
  if (timeZone === null || at === undefined) return null;
  const days = new Map<LocalDate, DayEntry[]>();
  for (const unit of units) {
    const by = new Map<LocalDate, Posted[]>();
    for (const post of unit.posts?.posts ?? []) {
      by.set(post.day, [...(by.get(post.day) ?? []), post]);
    }
    for (const [day, posts] of by) {
      const places = [unit.county, ...posts.flatMap(({ schools }) => schools.map(countyOf))];
      const known = new Set(places.filter((county) => county !== null));
      days.set(day, [...(days.get(day) ?? []), { unit, posts, counties: [...known] }]);
    }
  }
  const today = format.localDay(now, timeZone);
  const ended = localHour(now, timeZone) >= SCHOOL_DAY_ENDS_HOUR;
  const over = (day: LocalDate): boolean => day < today || (ended && day === today);
  const listed = [...days]
    .map(([day, entries]): PostedDays => ({ day, over: over(day), entries }))
    .sort((a, b) => Number(a.over) - Number(b.over) || (a.day < b.day ? -1 : 1));
  return {
    at,
    timeZone,
    counties,
    said: saidDays(format.localDay(at, timeZone)).filter((day) => !over(day)),
    days: listed,
  };
}

/** What a unit has posted for a day. */
export interface FirstPosted {
  readonly day: LocalDate;
  readonly posts: readonly Posted[];
}

/**
 * What each unit has posted for the first day that is not over, by its page's address: what its
 * row in the list of every district or private school says.
 */
export function firstPosted(posted: StatePosts | null): ReadonlyMap<string, FirstPosted> {
  const first = new Map<string, FirstPosted>();
  for (const { day, over, entries } of posted?.days ?? []) {
    if (over) continue;
    for (const { unit, posts } of entries) {
      if (!first.has(unit.path)) first.set(unit.path, { day, posts });
    }
  }
  return first;
}

/** The days a state's first sentence names: the first it speaks of, and the next where something is posted for it. */
export function answeredDays(posted: StatePosts): LocalDate[] {
  return posted.said.filter(
    (day, i) => i === 0 || posted.days.some((listed) => listed.day === day),
  );
}

/**
 * A state's first sentence, or its private schools', for each of those days. Schools that are all
 * private are called so, or "174 districts and 42 schools" reads as if only 42 schools were closed.
 */
export function stateAnswer(posted: StatePosts, privates: boolean): string[] {
  return answeredDays(posted).map((day) => {
    const entries = posted.days.find((listed) => listed.day === day)?.entries ?? [];
    if (entries.length === 0) return listFormat.dayClear(day, privates);
    const districts = entries.filter(({ unit }) => unit.kind === 'district').length;
    const has = new Set(entries.flatMap(({ posts }) => posts.map(({ status }) => status)));
    return listFormat.dayPosted(
      day,
      { districts, schools: entries.length - districts },
      STATUS_KEYS.filter((status) => has.has(status)),
      entries.every(({ unit }) => unit.kind !== 'public'),
    );
  });
}

/** A status in a list, in words, with the status it is for its color. */
export interface Said {
  readonly status: StatusKey;
  readonly text: string;
}

/**
 * What an entry's row says for its day: its status whole where every school of it has it, or at
 * least half do, and then how many beside its name; else how many do, for each status posted. A
 * delay is its length where that is known. The weather is left to the entry's own page.
 */
export function rowSays(posts: readonly Posted[]): {
  readonly says: readonly Said[];
  readonly some: string | null;
} {
  const [post] = posts;
  if (post !== undefined && posts.length === 1 && post.count * 2 >= post.of) {
    const { status, count, of, delay } = post;
    return {
      says: [{ status, text: delay ?? copy.status[status] }],
      some: count < of ? pagesFormat.someSchools(count, of) : null,
    };
  }
  return {
    says: posts.map(({ status, count, of }) => ({
      status,
      text: listFormat.someOf(count, of, status),
    })),
    some: null,
  };
}

/**
 * How many of a day's entries have each status ("10 closed", "1 delayed"), each entry counted
 * once, by the status most of its schools have: together they are the entries.
 */
export function countSays(entries: readonly DayEntry[]): Said[] {
  const most = entries.map(({ posts }) => mostHave(posts)?.status);
  return STATUS_KEYS.map((status) => ({
    status,
    count: most.filter((one) => one === status).length,
  }))
    .filter(({ count }) => count > 0)
    .map(({ status, count }) => ({ status, text: listFormat.counted(count, status) }));
}

/**
 * How many of a day's entries are districts with at least half their schools closed, delayed and so
 * on; and, `partly`, with fewer: a closing among what is posted for them, or none. Each district
 * once: of two halves, by the first of the statuses.
 */
export function districtsWith(entries: readonly DayEntry[]): Readonly<Record<StatusKey, number>> & {
  readonly partly: { readonly closed: number; readonly other: number };
} {
  const count = { closed: 0, delayed: 0, remote: 0, earlyDismissal: 0 };
  const partly = { closed: 0, other: 0 };
  for (const { unit, posts } of entries) {
    if (unit.kind !== 'district') continue;
    const most = mostHave(posts);
    if (most !== undefined && most.count * 2 >= most.of) count[most.status]++;
    else partly[posts.some(({ status }) => status === 'closed') ? 'closed' : 'other']++;
  }
  return { ...count, partly };
}

/**
 * What of a state's list its page's lastmod counts as a change (changes.ts): who has what posted
 * for each day, as its row says it. A day with nothing says nothing new, and neither does the
 * afternoon, which only turns the days around. Null where no page may say.
 */
export function postedKey(posted: StatePosts | null): string | null {
  if (posted === null) return null;
  return shortKey(
    [...posted.days]
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .flatMap(({ day, entries }) =>
        entries.map(({ unit, posts }) => {
          const { says, some } = rowSays(posts);
          return [unit.path, day, ...says.map(({ text }) => text), some];
        }),
      ),
  );
}

/** The most entries a day lists in one run; a longer day is folded by county, whole. */
export const LIST_WHOLE = 40;

/**
 * A day's entries by county, by name, with those whose county is not known last (null). A district
 * with something posted in two counties is under both.
 */
export function byCounty(
  entries: readonly DayEntry[],
): { readonly county: string | null; readonly entries: readonly DayEntry[] }[] {
  const groups = new Map<string | null, DayEntry[]>();
  for (const entry of entries) {
    for (const county of entry.counties.length === 0 ? [null] : entry.counties) {
      const group = groups.get(county);
      if (group === undefined) groups.set(county, [entry]);
      else group.push(entry);
    }
  }
  return [...groups.entries()]
    .map(([county, group]) => ({ county, entries: group }))
    .sort((a, b) =>
      a.county === null ? 1 : b.county === null ? -1 : a.county.localeCompare(b.county, 'en'),
    );
}

/**
 * Which addresses the site tells IndexNow about (docs/school-pages.md, "Telling search engines"):
 * search engines that take IndexNow (Bing and others) are told a page changed right after the
 * deploy that changed it, rather than finding out on their own days later.
 *
 * The switch is `on` in web/indexnow.json. While it is on, the school pages' writer picks the
 * addresses that changed since the last build (pickAddresses) and counts them for the day in the
 * record the deploy keeps (web/.pages/, SENT_FILE), before anything is sent; the deploy's last step
 * sends exactly those (scripts/indexnow.mjs), and only from a record that was kept, so the day's
 * count can never fall behind what was sent. While it is off, or an answer of too many holds
 * everything back (isHeld), a build picks nothing and keeps the record as it is (pickNothing), so
 * that a round goes on from where it was and never starts again.
 *
 * New words, or a new chance day, are on every page at once, over 130,000 of them, and a day has no
 * room for all. New words have one round: every district's page and then every high school's, each
 * once, as many a day as there is room for (NewWords). The new chances of a day are told for a part
 * of those pages, another each day (ROUND_DAYS). The rest are found by their lastmod in the
 * sitemaps. A page is only ever told for what is new on it: IndexNow is not for old changes or for
 * pages that stayed the same (https://www.indexnow.org/faq), so there is no round for old copies,
 * and one for new words ends when they are no longer new (WORDS_DAYS).
 *
 * The closings go first. A round takes only what leaves them ROUNDS_LEAVE of the day, whatever they
 * took before, and a few addresses with each build (PARCEL): an answer of too many would silence the
 * closings as well.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The site IndexNow is told about. */
export const INDEXNOW_SITE = 'https://snowlightmap.com';

/** The most addresses sent in one UTC day, whatever changed. */
export const DAY_MOST = 10_000;
/**
 * The most of them that are not about a status. Every school's chance turns to a new day within a
 * few hours, over 100,000 pages, and must never use up what a storm's closings need.
 */
export const DAY_MOST_OTHER = 5_000;
/**
 * In how many parts the districts and high schools are told of a new chance day: 18,227 and 19,066
 * in 8 parts are about 4,700 a day. A page's part comes back on another day of the week each time.
 */
export const ROUND_DAYS = 8;
/** From this chance of no school on, a page is told whenever its chance is for a new day. */
export const HIGH_CHANCE = 0.3;
/**
 * What the rounds leave of every day, whatever was told of it before them: the closings that are
 * still to come have at least this much of the day when a round has taken its part.
 */
export const ROUNDS_LEAVE = 5_000;
/** The most addresses of the rounds in one build; there is one every five minutes or so. */
export const PARCEL = 500;
/**
 * The hour, UTC, from which the round of new words takes its part of a day: the day's new chances
 * are on the pages by then (7:30 AM on the Pacific coast is 15:30), and the high ones told.
 */
const WORDS_HOUR = 16;
/** That round begins this many days after the words came, so words that change twice are told once. */
export const WORDS_WAIT = 2;
/** And this many days after they came it is over, however far it is: they are not new any more. */
export const WORDS_DAYS = 21;
/**
 * The most of those for pages whose posted day is only over. A storm day ends at local midnight,
 * early in the UTC day the new morning's closings are counted on: its thousands of pages must use
 * up neither those closings' room nor that of the day's chances.
 */
export const DAY_MOST_OVER = 1_000;

/** Beside what the last build saw of each page (SEEN_FILE), the day's count and this build's pick. */
export const SENT_FILE = 'indexnow.json';
/** Until when nothing is told after an answer of too many (scripts/indexnow.mjs), in the web folder. */
const HOLD_FILE = '.hold/indexnow.json';

export interface IndexNowSettings {
  readonly on: boolean;
  /** Whether districts' and high schools' pages take turns; without it only high chances are told. */
  readonly rounds: boolean;
  /** The key IndexNow checks the sender by: public/<key>.txt holds it. Not a secret. */
  readonly key: string;
}

/** The switch and the key (web/indexnow.json); anything it cannot read is off. */
export function indexNowSettings(file: string): IndexNowSettings {
  try {
    const { on, rounds, key } = JSON.parse(readFileSync(file, 'utf8')) as Partial<IndexNowSettings>;
    if (typeof key === 'string' && /^[0-9a-f]{32}$/u.test(key))
      return { on: on === true, rounds: rounds === true, key };
  } catch {
    // No file, or not JSON: off.
  }
  return { on: false, rounds: false, key: '' };
}

/** A page the build found changed (src/pages/changes.ts ChangedPage). */
export interface Changed {
  readonly path: string;
  readonly why: 'status' | 'chance' | 'facts' | 'words' | 'over';
  /** Its chance of no school, 0 to 1, or null for none. */
  readonly chance: number | null;
  /** A district's and a high school's page take turns; left out for a list. */
  readonly kind?: 'district' | 'high' | 'school';
}

/** When the words of every page were last new, and the pages that have a round then (changes.ts Rewrite). */
export interface NewWords {
  readonly at: Date | null;
  readonly pages: readonly Changed[];
}

/** The day's count, and the addresses of this build. */
export interface SentRecord {
  readonly schema_version: 1;
  /** The UTC day the counts are of. */
  readonly day: string;
  readonly sent: number;
  /** How many of `sent` were not about a status, those that were only over among them. */
  readonly other: number;
  /** How many of `other` were only over; a record from before it was counted has none. */
  readonly over?: number;
  /** How far the round of the new words is that came at `of`: the last address told. */
  readonly round?: { readonly of: string; readonly last: string };
  /** Pages with a new chance whose turn is on this day, for the next builds' parcels of it. */
  readonly waiting?: readonly string[];
  readonly urls: readonly string[];
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/** What was counted on `day` so far; none for another day's record. */
function countedOn(
  day: string,
  before: unknown,
): { readonly sent: number; readonly other: number; readonly over: number } | null {
  if (typeof before !== 'object' || before === null) return null;
  const record = before as Partial<SentRecord>;
  if (record.schema_version !== 1 || typeof record.day !== 'string') return null;
  if (!isCount(record.sent) || !isCount(record.other)) return null;
  if (record.day !== day) return { sent: 0, other: 0, over: 0 };
  return {
    sent: record.sent,
    other: record.other,
    over: isCount(record.over) ? record.over : 0,
  };
}

/** How far a record says the round of new words is, or null where it says nothing of one. */
function roundOf(before: unknown): NonNullable<SentRecord['round']> | null {
  const round = (before as Partial<SentRecord> | null)?.round;
  return typeof round?.of === 'string' && typeof round.last === 'string' ? round : null;
}

/** The pages a record of `day` still has to tell, or none. */
function waitingOn(day: string, before: unknown): readonly string[] {
  const record = before as Partial<SentRecord> | null;
  if (record?.day !== day || !Array.isArray(record.waiting)) return [];
  return (record.waiting as readonly unknown[]).filter(
    (path): path is string => typeof path === 'string' && path.startsWith('/'),
  );
}

/** A UTC day's number. */
function dayNumber(at: Date): number {
  return Math.floor(at.getTime() / 86_400_000);
}

/** Whether it is this page's day to be told of a new chance. */
function hasTurn({ path, kind }: Changed, today: number): boolean {
  if (kind !== 'district' && kind !== 'high') return false;
  let sum = 0;
  for (let i = 0; i < path.length; i++) sum = (sum * 31 + path.charCodeAt(i)) % 1_000_003;
  return sum % ROUND_DAYS === today % ROUND_DAYS;
}

/** What a day has had, by its record; with none, nothing says how much, so all of it. */
function hadOn(
  day: string,
  before: unknown,
): { readonly sent: number; readonly other: number; readonly over: number } {
  return countedOn(day, before) ?? { sent: DAY_MOST, other: DAY_MOST_OTHER, over: DAY_MOST_OVER };
}

/** Whether an answer of too many still holds everything back (`file`, scripts/indexnow.mjs). */
export function isHeld(file: string, at: Date): boolean {
  try {
    const { until } = JSON.parse(readFileSync(file, 'utf8')) as { readonly until?: unknown };
    return typeof until === 'string' && Date.parse(until) > at.getTime();
  } catch {
    return false;
  }
}

/** The record of a build that tells nothing: the day's count and the round as they were. */
export function pickNothing(before: unknown, builtAt: Date): SentRecord {
  const day = builtAt.toISOString().slice(0, 10);
  const round = roundOf(before);
  const waiting = waitingOn(day, before);
  return {
    schema_version: 1,
    day,
    ...hadOn(day, before),
    ...(round === null ? {} : { round }),
    ...(waiting.length === 0 ? {} : { waiting }),
    urls: [],
  };
}

/**
 * The addresses to send for this build, within what is left of the day: what a status changed
 * first, then what was only over, then the highest chances from HIGH_CHANCE on, then new facts, then
 * the rounds (`rounds`), which are for districts and high schools alone: the next pages of the one for
 * new words (`words`), then of those with a new chance day the ones whose day it is.
 *
 * The round for new words begins WORDS_WAIT days after they came, so that words that change twice
 * are told once. It goes through the pages by address, so all districts come before the first
 * school, and a day whose room the closings took only makes it longer. A page with a high chance is
 * passed over: it is told when its chance comes to be that high, and for each new day of one.
 *
 * `before` is the last build's record. With none, nothing says how much of today was sent, so today
 * counts as used and sending starts tomorrow.
 */
export function pickAddresses(
  changed: readonly Changed[],
  before: unknown,
  builtAt: Date,
  rounds = true,
  words: NewWords = { at: null, pages: [] },
): SentRecord {
  const day = builtAt.toISOString().slice(0, 10);
  const { sent, other, over } = hadOn(day, before);
  const today = dayNumber(builtAt);
  const round = roundOf(before);
  const of = words.at?.toISOString() ?? null;
  const last = round !== null && round.of === of ? round.last : '';
  const age = words.at === null ? WORDS_DAYS : today - dayNumber(words.at);
  const isNext = ({ path, kind, chance }: Changed): boolean =>
    (kind === 'district' || kind === 'high') && path > last && (chance ?? 0) < HIGH_CHANCE;
  /** Whether the round of new words has pages left: the new chances of a day wait until it is over. */
  const isOpen = age < WORDS_DAYS && [...changed, ...words.pages].some(isNext);
  const isRound = isOpen && age >= WORDS_WAIT && builtAt.getUTCHours() >= WORDS_HOUR;
  const orderOf = (page: Changed): number | null => {
    if (page.why === 'status') return 0;
    if (page.why === 'over') return 1;
    if (page.why === 'chance' && (page.chance ?? 0) >= HIGH_CHANCE) return 2;
    if (page.why === 'facts') return 3;
    if (!rounds) return null;
    if (isOpen) return isRound && isNext(page) ? 4 : null;
    if (page.why !== 'chance' || !hasTurn(page, today)) return null;
    return page.kind === 'district' ? 5 : 6;
  };
  const sorted = [...changed, ...(isRound ? words.pages : [])]
    .flatMap((page) => {
      const order = orderOf(page);
      return order === null ? [] : [{ page, order }];
    })
    .sort(
      (a, b) =>
        a.order - b.order ||
        (a.order === 4 ? 0 : (b.page.chance ?? 0) - (a.page.chance ?? 0)) ||
        (a.page.path < b.page.path ? -1 : a.page.path > b.page.path ? 1 : 0),
    );
  const pathsOf = (least: number, most = least): string[] =>
    sorted.flatMap(({ page, order }) => (order >= least && order <= most ? [page.path] : []));

  const status = pathsOf(0).slice(0, DAY_MOST - sent);
  const ended = pathsOf(1).slice(0, Math.max(0, DAY_MOST_OVER - over));
  const news = [...ended, ...pathsOf(2, 3)].slice(
    0,
    Math.max(0, Math.min(DAY_MOST_OTHER - other, DAY_MOST - sent - status.length)),
  );
  // The rounds, last: a parcel, and never what the closings still to come may need.
  const first = new Set([...status, ...news]);
  const turns = !rounds || isOpen ? [] : [...waitingOn(day, before), ...pathsOf(5, 6)];
  const queue = [...new Set([...pathsOf(4), ...turns])].filter((path) => !first.has(path));
  const parcel = queue.slice(
    0,
    Math.max(
      0,
      Math.min(
        PARCEL,
        DAY_MOST_OTHER - other - news.length,
        DAY_MOST - ROUNDS_LEAVE - sent - status.length - news.length,
      ),
    ),
  );
  const told = isOpen ? parcel.at(-1) : undefined;
  const next = told === undefined || of === null ? round : { of, last: told };
  const waiting = isOpen ? [] : queue.slice(parcel.length);
  return {
    schema_version: 1,
    day,
    sent: sent + status.length + news.length + parcel.length,
    other: other + news.length + parcel.length,
    over: over + Math.min(ended.length, news.length),
    ...(next === null ? {} : { round: next }),
    ...(waiting.length === 0 ? {} : { waiting }),
    urls: [...status, ...news, ...parcel].map((path) => `${INDEXNOW_SITE}${path}`),
  };
}

/**
 * What a build keeps for the deploy and the next build, by the settings under `root` (the web folder):
 * the addresses it picked, or none while the switch is off or an answer of too many holds.
 */
export function recordFor(
  root: string,
  changed: readonly Changed[],
  before: unknown,
  builtAt: Date,
  words: NewWords,
): SentRecord {
  const { on, rounds } = indexNowSettings(join(root, 'indexnow.json'));
  return on && !isHeld(join(root, HOLD_FILE), builtAt)
    ? pickAddresses(changed, before, builtAt, rounds, words)
    : pickNothing(before, builtAt);
}

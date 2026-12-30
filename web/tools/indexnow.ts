/**
 * Which addresses the site tells IndexNow about (docs/school-pages.md, "Telling search engines"):
 * search engines that take IndexNow (Bing and others) are told a page changed right after the
 * deploy that changed it, rather than finding out on their own days later.
 *
 * The switch is `on` in web/indexnow.json. While it is off a build picks nothing. While it is on,
 * the school pages' writer picks the addresses that changed since the last build (pickAddresses)
 * and counts them for the day in the record the deploy keeps (web/.pages/, SENT_FILE), before
 * anything is sent; the deploy's last step sends exactly those (scripts/indexnow.mjs), and only
 * from a record that was kept, so the day's count can never fall behind what was sent.
 *
 * New words, or a new chance day, are on every page at once, over 130,000 of them, and a day has no
 * room for all. New words have one round: every district's page and then every high school's, each
 * once, as many a day as there is room for (NewWords). The new chances of a day are told for a part
 * of those pages, another each day (ROUND_DAYS). The rest are found by their lastmod in the
 * sitemaps. A page is only ever told for what is new on it: IndexNow is not for old changes or for
 * pages that stayed the same (https://www.indexnow.org/faq), so there is no round for old copies.
 */
import { readFileSync } from 'node:fs';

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
 * The hour, UTC, from which the round of new words takes what is left of a day: the day's new
 * chances are on the pages by then (7:30 AM on the Pacific coast is 15:30), and the high ones told.
 */
const WORDS_HOUR = 16;
/**
 * The most of those for pages whose posted day is only over. A storm day ends at local midnight,
 * early in the UTC day the new morning's closings are counted on: its thousands of pages must use
 * up neither those closings' room nor that of the day's chances.
 */
export const DAY_MOST_OVER = 1_000;

/** Beside what the last build saw of each page (SEEN_FILE), the day's count and this build's pick. */
export const SENT_FILE = 'indexnow.json';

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

/**
 * The addresses to send for this build, within what is left of the day: what a status changed
 * first, then what was only over, then the highest chances from HIGH_CHANCE on, then new facts, then
 * the rounds (`rounds`), which are for districts and high schools alone: the next pages of the one for
 * new words (`words`), then of those with a new chance day the ones whose day it is.
 *
 * The round for new words begins the day after they came, so that words that change twice within a
 * day are told once. It goes through the pages by address, so all districts come before the first
 * school, and a day whose room the closings took only makes it longer. A page with a high chance is
 * told whenever that is for a new day, so the round passes it over.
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
  const { sent, other, over } = countedOn(day, before) ?? {
    sent: DAY_MOST,
    other: DAY_MOST_OTHER,
    over: DAY_MOST_OVER,
  };
  const today = dayNumber(builtAt);
  const round = roundOf(before);
  const of = words.at?.toISOString() ?? null;
  const last = round !== null && round.of === of ? round.last : '';
  const isNext = ({ path, kind, chance }: Changed): boolean =>
    (kind === 'district' || kind === 'high') && path > last && (chance ?? 0) < HIGH_CHANCE;
  /** Whether the round of new words has pages left: the new chances of a day wait until it is over. */
  const isOpen = words.at !== null && [...changed, ...words.pages].some(isNext);
  const isRound =
    words.at !== null && dayNumber(words.at) < today && builtAt.getUTCHours() >= WORDS_HOUR;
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
    )
    .map(({ page, order }) => ({ ...page, order }));
  const status = sorted.filter(({ why }) => why === 'status').slice(0, DAY_MOST - sent);
  const ended = sorted
    .filter(({ why }) => why === 'over')
    .slice(0, Math.max(0, DAY_MOST_OVER - over));
  const rest = [...ended, ...sorted.filter(({ why }) => why !== 'status' && why !== 'over')].slice(
    0,
    Math.max(0, Math.min(DAY_MOST_OTHER - other, DAY_MOST - sent - status.length)),
  );
  const picked = [...status, ...rest];
  const told = rest.filter(({ order }) => order === 4).at(-1)?.path;
  const next = told === undefined || of === null ? round : { of, last: told };
  return {
    schema_version: 1,
    day,
    sent: sent + picked.length,
    other: other + rest.length,
    over: over + rest.filter(({ why }) => why === 'over').length,
    ...(next === null ? {} : { round: next }),
    urls: picked.map(({ path }) => `${INDEXNOW_SITE}${path}`),
  };
}

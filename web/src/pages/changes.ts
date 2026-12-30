/**
 * When each page last really changed: the lastmod its sitemap gives and its JSON-LD's
 * dateModified. A search engine trusts a lastmod only where it is always right, and the site is
 * built every few minutes with the files' newest times, so the time of a file or of a build says
 * nothing. What counts as a change, for a school's page and a district's:
 *
 * - a closing, delay, remote day or early dismissal posted, changed or taken down, or over as its
 *   day ends (lines.ts statusBlock's key: the rows themselves, never the line that says nothing is
 *   posted, which only names another day);
 * - a chance for another day; for the same day, one that rises to another of a few steps (STEPS), or
 *   an alert that comes, goes or is over, which the plain reason under a school's chance is from
 *   (chanceKey). Within a step the number moves with every forecast and is no change. Then a chance
 *   that leaves the page as its day gets under way with no school day after it, and the first one
 *   after a weekend or a break. The words in a chance's place meanwhile are one key (''), whatever
 *   they say: they turn with the calendar alone;
 * - what the page says of the school or the district itself: a new directory, or past winters
 *   that a new standing file changed;
 * - the words all these pages share, written anew (REWRITTEN).
 *
 * One build cannot tell a change: each keeps what it saw of every page (`file`), and the next
 * reads it. A part that a build cannot say (its live file not read, or for the facts the past
 * winters' files) is kept as it was seen last and is no change. A page the record does not have is
 * new with this build. A build that has no record to compare with knows no page's time, and gives
 * no lastmod until something of the page changes.
 *
 * A posted day that is only over, with nothing else new, is a change as any other, but told apart
 * ('over'): thousands of pages lose the day's closings at midnight, and the search engines are to
 * hear of the new morning's first (tools/indexnow.ts). For that the record keeps each page's posted
 * rows by day, beside `pages` and not in it: an earlier build reads `pages` as ever and passes over
 * the rest. After a record without them such a page's change is a status, as it was then.
 */
import type { WhyDetail } from '../data/forecast-detail.ts';
import type { LocalDate } from '../types/generated/index.ts';

/** The chances of no school from which a chance is another step: 10%, 30% and 50%. */
const STEPS = [0.1, 0.3, 0.5] as const;

/**
 * What of a chance counts as a change, from its `day` (lines.ts Block.key, '' while the page says
 * when the next one shows): the day, its step, and with `why`, for a page that gives a reason, the
 * alert or the weather the reason is from. "2026-12-02 2 winter_storm_warning".
 */
export function chanceKey(day: string, noSchool: number, why: WhyDetail | null = null): string {
  if (day === '') return day;
  const step = STEPS.filter((least) => noSchool >= least).length;
  const from = why === null ? null : signOf(why);
  return [day, step, ...(from === null ? [] : [from])].join(' ');
}

/** The alert, or the weather, a chance's reason is from in one word, or null for a calm day's. */
function signOf({ base, alertOver, alertOut, watch }: WhyDetail): string | null {
  if (alertOver === true) return 'over';
  const alert = 'alert' in base ? base.alert : null;
  const weather = 'weather' in base ? base.weather : null;
  if (watch === undefined) return alert ?? weather ?? (alertOut === true ? 'out' : null);
  return alert ?? weather ?? 'watch';
}

/**
 * `is`, with the highest step its day has had on the page (`was`): a chance that falls and rises
 * again over the same step says nothing new.
 */
function risen(was: string | null | undefined, is: string): string {
  const [day, step = '', ...from] = is.split(' ');
  const [dayWas, stepWas = ''] = (was ?? '').split(' ');
  return day === dayWas && stepWas > step ? [day, stepWas, ...from].join(' ') : is;
}

/**
 * When the words every school's and district's page shares were last rewritten. Move it by hand to
 * the day a change of them goes live, whenever they change on all of these pages at once
 * (tests/page-words.test.ts says when), and never for anything else: the first build that has it
 * dates every one of these pages by itself, once, for the new words are first on them then.
 */
export const REWRITTEN = '2026-12-31T06:00:00Z';

/**
 * What a page is of, for one with the words REWRITTEN is about; the lists have others. A district's
 * and a high school's are told to the search engines in rounds (tools/indexnow.ts).
 */
export type PageKind = 'district' | 'high' | 'school';

/** What is posted on a page, day by day, and the day it is there. */
export interface PostedKey {
  /** A key for each day's rows, its day first ("2026-12-01:…"), with a space between; '' for none. */
  readonly rows: string;
  /** Its own today, at the time of the file they are from. */
  readonly today: LocalDate;
}

/** What a page says that counts, each part made short; null for one this build cannot say. */
export interface PageKeys {
  readonly status: string | null;
  /** Its chance (chanceKey); '' while it says when the next one shows. */
  readonly chance: string | null;
  readonly facts: string | null;
  /** The status by day; left out where a day that is over is not told apart. */
  readonly posted?: PostedKey;
}

/** What a page is remembered by: its keys, and when it last changed in seconds, 0 where unknown. */
type Seen = readonly [
  status: string | null,
  chance: string | null,
  facts: string | null,
  at: number,
];

/** The record a build keeps for the next. */
export interface ChangesFile {
  readonly schema_version: 1;
  readonly pages: Readonly<Record<string, Seen>>;
  /** Each page's posted rows by day (PostedKey), of the pages with any. */
  readonly posted?: Readonly<Record<string, string>>;
  /** REWRITTEN as the build that kept this had it, and when a build first had it, in seconds. */
  readonly rewritten?: string;
  readonly rewrittenAt?: number;
}

function isSeen(value: unknown): value is Seen {
  if (!Array.isArray(value) || value.length !== 4) return false;
  const keys = value.slice(0, 3) as unknown[];
  return (
    keys.every((key) => key === null || typeof key === 'string') && Number.isSafeInteger(value[3])
  );
}

/** The pages an earlier build saw, or null for no record, or one this build cannot read. */
function recordOf(value: unknown): Readonly<Record<string, unknown>> | null {
  if (typeof value !== 'object' || value === null) return null;
  const file = value as Partial<ChangesFile>;
  if (file.schema_version !== 1 || typeof file.pages !== 'object') return null;
  return file.pages;
}

/** The posted rows a record keeps, or none: an earlier build's has none. */
function postedOf(value: unknown): Readonly<Record<string, unknown>> {
  const { posted } = value as { readonly posted?: unknown };
  return typeof posted === 'object' && posted !== null ? { ...posted } : {};
}

/** Whether all that is new since `before` is that a day of it, or more, is over. */
function onlyOver(before: unknown, { rows, today }: PostedKey): boolean {
  if (typeof before !== 'string') return false;
  const was = before.split(' ').filter((row) => row !== '');
  const is = rows.split(' ').filter((row) => row !== '');
  const gone = was.filter((row) => !is.includes(row));
  return (
    gone.length > 0 &&
    gone.every((row) => row.slice(0, today.length) < today) &&
    is.every((row) => was.includes(row))
  );
}

/**
 * A page this build found changed, and what of it did: a status before a chance before a fact, new
 * words ('words') where only those did, and 'over' where a posted day that is over is all of it. A
 * page that is new is a fact.
 */
export interface ChangedPage {
  readonly path: string;
  readonly why: 'status' | 'chance' | 'facts' | 'words' | 'over';
  /** Its chance of no school now, 0 to 1, or null for none. */
  readonly chance: number | null;
  /** What it is of; left out for a list. */
  readonly kind?: PageKind;
}

/**
 * When REWRITTEN's words came, and the districts' and high schools' pages that have a round then
 * (tools/indexnow.ts): those with nothing posted that this build found nothing new on.
 */
export interface Rewrite {
  /** When a build first had those words, or null where no record says. */
  readonly at: Date | null;
  readonly pages: readonly ChangedPage[];
}

/** One build's look at every page, beside the last build's. */
export class PageChanges {
  readonly #before: Readonly<Record<string, unknown>> | null;
  readonly #after: Record<string, Seen> = {};
  readonly #postedBefore: Readonly<Record<string, unknown>>;
  readonly #posted: Record<string, string> = {};
  readonly #now: number;
  /** Whether this build is the first with REWRITTEN's words. */
  readonly #isRewrite: boolean;
  /** When REWRITTEN's words came, in seconds, or null where the record does not say. */
  readonly #rewrittenAt: number | null;
  readonly #same: ChangedPage[] = [];
  /** The pages this build found changed. */
  readonly changed: ChangedPage[] = [];
  /** How many have a known time. */
  dated = 0;

  /** `before` is what the last build's `file` gave, as read; `builtAt`, when this build ran. */
  constructor(before: unknown, builtAt: Date) {
    this.#before = recordOf(before);
    this.#postedBefore = this.#before === null ? {} : postedOf(before);
    this.#now = Math.floor(builtAt.getTime() / 1000);
    const { rewritten, rewrittenAt } = (
      this.#before === null ? {} : before
    ) as Partial<ChangesFile>;
    this.#isRewrite = this.#before !== null && rewritten !== REWRITTEN;
    const known = typeof rewrittenAt === 'number' ? rewrittenAt : null;
    this.#rewrittenAt = this.#isRewrite ? this.#now : known;
  }

  /**
   * When the page of this NCES id, at `path`, last changed, this build included; null where it is
   * unknown. `kind` is given for a school's and a district's page, `now` is its chance of no school.
   */
  see(
    id: string,
    path: string,
    keys: PageKeys,
    kind: PageKind | null = null,
    now: number | null = null,
  ): Date | null {
    const found = this.#before?.[id];
    const before = isSeen(found) ? found : null;
    const isNew = this.#before !== null && found === undefined;
    const status = keys.status ?? before?.[0] ?? null;
    const chance = keys.chance === null ? (before?.[1] ?? null) : risen(before?.[1], keys.chance);
    const facts = keys.facts ?? before?.[2] ?? null;
    const differs = (was: string | null | undefined, is: string | null): boolean =>
      typeof was === 'string' && is !== was;
    // As the status itself, the rows are kept through a build that cannot say.
    const rows = this.#postedBefore[id];
    const posted = keys.status === null ? rows : keys.posted?.rows;
    if (typeof posted === 'string' && posted !== '') this.#posted[id] = posted;
    const moved = differs(before?.[0], status);
    const over = moved && keys.posted !== undefined && onlyOver(rows, keys.posted);
    const rewritten = kind !== null && before !== null && this.#isRewrite;
    const why =
      moved && !over
        ? 'status'
        : differs(before?.[1], chance)
          ? 'chance'
          : differs(before?.[2], facts) || isNew
            ? 'facts'
            : rewritten
              ? 'words'
              : over
                ? 'over'
                : null;
    const at = why === null ? (before?.[3] ?? 0) : this.#now;
    this.#after[id] = [status, chance, facts, at];
    const page = { path, chance: now, ...(kind === null ? {} : { kind }) };
    if (why !== null) this.changed.push({ ...page, why });
    // One with something posted was told of that.
    else if (kind !== null && kind !== 'school' && this.#posted[id] === undefined)
      this.#same.push({ ...page, why: 'words' });
    if (at > 0) this.dated++;
    return at > 0 ? new Date(at * 1000) : null;
  }

  /** What this build saw, for the next. */
  file(): ChangesFile {
    return {
      schema_version: 1,
      pages: this.#after,
      posted: this.#posted,
      rewritten: REWRITTEN,
      ...(this.#rewrittenAt === null ? {} : { rewrittenAt: this.#rewrittenAt }),
    };
  }

  /** What the search engines' round of REWRITTEN's words is made of. */
  rewrite(): Rewrite {
    const at = this.#rewrittenAt;
    return { at: at === null ? null : new Date(at * 1000), pages: this.#same };
  }
}

/** A value's words made short, to compare with another build's: the same words, the same key. */
export function shortKey(value: unknown): string {
  // cyrb53: 53 bits, so two of a page's versions never meet by chance.
  const text = JSON.stringify(value);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

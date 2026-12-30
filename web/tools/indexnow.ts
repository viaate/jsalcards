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
export const DAY_MOST_OTHER = 3_000;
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
  /** The key IndexNow checks the sender by: public/<key>.txt holds it. Not a secret. */
  readonly key: string;
}

/** The switch and the key (web/indexnow.json); anything it cannot read is off. */
export function indexNowSettings(file: string): IndexNowSettings {
  try {
    const { on, key } = JSON.parse(readFileSync(file, 'utf8')) as Partial<IndexNowSettings>;
    if (typeof key === 'string' && /^[0-9a-f]{32}$/u.test(key)) return { on: on === true, key };
  } catch {
    // No file, or not JSON: off.
  }
  return { on: false, key: '' };
}

/** A page the build found changed (src/pages/changes.ts ChangedPage). */
export interface Changed {
  readonly path: string;
  readonly why: 'status' | 'chance' | 'facts' | 'words' | 'over';
  /** Its chance of no school, 0 to 1, or null for none. */
  readonly chance: number | null;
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

const ORDER = { status: 0, over: 1, chance: 2, facts: 3, words: 4 } as const;

/**
 * The addresses to send for this build: what a status changed first, then what was only over, then
 * the highest chances, then the rest, within what is left of the day. `before` is the last build's
 * record. With none, nothing says how much of today was sent, so today counts as used and sending
 * starts tomorrow.
 */
export function pickAddresses(
  changed: readonly Changed[],
  before: unknown,
  builtAt: Date,
): SentRecord {
  const day = builtAt.toISOString().slice(0, 10);
  const { sent, other, over } = countedOn(day, before) ?? {
    sent: DAY_MOST,
    other: DAY_MOST_OTHER,
    over: DAY_MOST_OVER,
  };
  const sorted = [...changed].sort(
    (a, b) =>
      ORDER[a.why] - ORDER[b.why] ||
      (b.chance ?? 0) - (a.chance ?? 0) ||
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
  );
  const status = sorted.filter(({ why }) => why === 'status').slice(0, DAY_MOST - sent);
  const ended = sorted
    .filter(({ why }) => why === 'over')
    .slice(0, Math.max(0, DAY_MOST_OVER - over));
  const rest = [...ended, ...sorted.filter(({ why }) => why !== 'status' && why !== 'over')].slice(
    0,
    Math.max(0, Math.min(DAY_MOST_OTHER - other, DAY_MOST - sent - status.length)),
  );
  const picked = [...status, ...rest];
  return {
    schema_version: 1,
    day,
    sent: sent + picked.length,
    other: other + rest.length,
    over: over + rest.filter(({ why }) => why === 'over').length,
    urls: picked.map(({ path }) => `${INDEXNOW_SITE}${path}`),
  };
}

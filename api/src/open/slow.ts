/**
 * Waiting: the cheapest guard there is. A refused request costs no row, but it counts toward the
 * 100,000 requests a day of the whole Cloudflare account, and a program stuck in a loop could use
 * them all up in hours. So the first three refusals are answered at once, for a person trying things
 * out, and the next ones after 2, 4, 8, 16 and then 20 seconds each, until there was none for ten
 * minutes. Waiting uses no computing time. A loop so gets about 4,300 answers a day.
 *
 * The lists are in this running copy of the Worker alone: a brake, not a count. They hold no key,
 * only its hash, and start over when full.
 */

import type { OpenError } from './errors';

const MOST = 1_000;
/** A caller with no refusal for this long starts over. */
const FORGET_MS = 10 * 60_000;
/** How long a refusal that came from the database is repeated without asking it again. */
const REPEAT_MS = 60_000;
const WAITS = [0, 0, 0, 2_000, 4_000, 8_000, 16_000, 20_000];

const refusals = new Map<string, { count: number; at: number }>();
const repeats = new Map<string, { error: OpenError; from: number; until: number }>();
/** How often a key asked for its usage in a clock minute: the one answer the database never counts. */
const looks = new Map<string, { minute: number; count: number }>();

/** The clock's part that a test replaces. */
export const pause = { wait: (ms: number): Promise<void> => scheduler.wait(ms) };

function put<T>(map: Map<string, T>, key: string, value: T): void {
  if (map.size >= MOST && !map.has(key)) map.clear();
  map.set(key, value);
}

/** Counts one more refusal of `who`, and says how many ms this one waits. */
export function waitFor(who: string, now: number): number {
  const last = refusals.get(who);
  const fresh = last === undefined || now - last.at >= FORGET_MS || now < last.at;
  const count = fresh ? 1 : last.count + 1;
  put(refusals, who, { count, at: now });
  return WAITS[Math.min(count, WAITS.length) - 1]!;
}

/** Counts one more look at a key's usage; false when `most` were had in this clock minute. */
export function mayLook(key: string, most: number, now: number): boolean {
  const minute = Math.floor(now / 60_000);
  const last = looks.get(key);
  const count = last?.minute === minute ? last.count + 1 : 1;
  put(looks, key, { minute, count });
  return count <= most;
}

/** Keeps a refusal of a key, to be given again for a minute, or until asking can help. */
export function keep(what: string, error: OpenError, now: number): void {
  const until = Math.min(now + REPEAT_MS, error.until ?? Infinity);
  put(repeats, what, { error, from: now, until });
}

export function kept(what: string, now: number): OpenError | null {
  const held = repeats.get(what);
  return held !== undefined && held.from <= now && now < held.until ? held.error : null;
}

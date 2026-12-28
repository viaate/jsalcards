/**
 * Counting what an account asks (docs/open-api.md, For us). The count belongs to the account, so
 * its keys share it and a new key gains nothing. Months, days and clock minutes are UTC, and turn
 * by themselves with the next call: no timer, no row for anybody who doesn't call.
 *
 * A call is looked up first (reads only: most refusals end here), then answered, then counted, so
 * nobody pays for an answer we could not give. The count is one transaction that holds every limit
 * itself, so calls sent at the same moment can't get past one. It writes 2 rows; refused, none.
 *
 * What the admin's own account asks is not counted at all: it has no limit, and writes no row.
 */

import { adminLogin } from '../account';
import { DAY_MS, type UserRow } from '../auth';
import type { Env } from '../http';
import { b64url, isoSeconds, randomBytes, utcDay } from '../util';
import { OpenError, tryAgain } from './errors';
import { ASKS_A_DAY, FINDS_A_DAY, planOf, type Plan } from './plans';

const MINUTE = 60_000;

/** A question about closings or the chance, or a search for an id. */
export type Ask = 'question' | 'find';

/** What all keys together may ask in a day. */
const CEILING = { question: ASKS_A_DAY, find: FINDS_A_DAY } as const;

export const monthOf = (now: number): string => utcDay(now).slice(0, 7);

export function monthBefore(month: string): string {
  return monthOf(Date.parse(`${month}-01T00:00:00Z`) - DAY_MS);
}

/** When the next month begins. */
function monthEnds(now: number): number {
  const at = new Date(now);
  return Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1);
}

const dayEnds = (now: number): number => (Math.floor(now / DAY_MS) + 1) * DAY_MS;

export interface Usage {
  readonly plan: string;
  readonly month: string;
  readonly used: number;
  readonly minute: number;
  readonly in_minute: number;
  readonly day: string;
  readonly finds: number;
}

/** Whether this is the admin's own account: the role and the one login that role is given to. */
export function isOwner(env: Env, user: Pick<UserRow, 'role' | 'login'>): boolean {
  return user.role === 'admin' && user.login === adminLogin(env);
}

/** A key with its account's counts, as `lookUp` reads them. */
export interface Held extends Usage {
  /** The plan that holds for it: `plan` is only the word that is stored. */
  readonly has: Plan;
  readonly slot: number;
  readonly stopped: number;
  readonly disabled: number;
  readonly user_id: string;
  readonly asks_today: number;
  readonly finds_today: number;
}

/** The key with this hash and what its account used; null when there is none. Writes nothing. */
export async function lookUp(env: Env, hash: string, now: number): Promise<Held | null> {
  const row = await env.DB.prepare(
    `SELECT k.slot, k.stopped, u.disabled, u.role, u.login, a.user_id, a.plan, a.month, a.used,
            a.minute, a.in_minute, a.day, a.finds,
            COALESCE(d.asks, 0) AS asks_today, COALESCE(d.finds, 0) AS finds_today
       FROM open_keys k JOIN open_accounts a ON a.user_id = k.user_id JOIN users u ON u.id = k.user_id
       LEFT JOIN open_days d ON d.day = ?2
      WHERE k.key_hash = ?1`,
  )
    .bind(hash, utcDay(now))
    .first<Omit<Held, 'has'> & Pick<UserRow, 'role' | 'login'>>();
  return row && { ...row, has: planOf(row.plan, isOwner(env, row)) };
}

/** The counts that hold at `now`: a month, a day or a minute that is over counts nothing. */
export function usedNow(
  usage: Usage,
  now: number,
): { used: number; finds: number; inMinute: number } {
  return {
    used: usage.month >= monthOf(now) ? usage.used : 0,
    finds: usage.day >= utcDay(now) ? usage.finds : 0,
    inMinute: usage.minute >= Math.floor(now / MINUTE) ? usage.in_minute : 0,
  };
}

/** Where there is no limit nothing is counted, so there is nothing to tell. */
const NO_LIMIT = { used: null, left: null, starts_over: null } as const;

/** `calls` of an answer: what was used and what is left this month. */
export function callsOf(plan: Plan, used: number, now: number) {
  if (plan.calls === null) return NO_LIMIT;
  return {
    used,
    left: Math.max(0, plan.calls - used),
    starts_over: isoSeconds(monthEnds(now)),
  };
}

/** `finds` of an answer: the searches of today. */
export function findsOf(plan: Plan, finds: number, now: number) {
  if (plan.finds_a_day === null) return NO_LIMIT;
  return {
    used: finds,
    left: Math.max(0, plan.finds_a_day - finds),
    starts_over: isoSeconds(dayEnds(now)),
  };
}

/** Why a key can ask nothing at all. */
export function stoppedError(held: Held): OpenError | null {
  return held.stopped !== 0 || held.disabled !== 0
    ? new OpenError('key_stopped', 'We stopped this key. Write to us if you do not know why.')
    : null;
}

/** More than a minute's calls, until the next clock minute. */
export function tooFast(most: number, now: number): OpenError {
  return new OpenError(
    'too_fast',
    `At most ${most} calls a minute. Wait and ask again.`,
    (Math.floor(now / MINUTE) + 1) * MINUTE,
  );
}

/** Why `held` can't ask this now, or null when it can. A plan without a limit always can. */
export function refusal(held: Held, ask: Ask, price: number, now: number): OpenError | null {
  const stopped = stoppedError(held);
  const plan = held.has;
  if (stopped !== null || plan.calls === null || plan.finds_a_day === null) return stopped;
  const { used, finds, inMinute } = usedNow(held, now);
  if (inMinute >= plan.a_minute) return tooFast(plan.a_minute, now);
  if (ask === 'question' && used + price > plan.calls) {
    const next = monthEnds(now);
    return new OpenError(
      'month_used_up',
      `You used your ${plan.calls} calls. They start over on ${utcDay(next)} at 00:00 UTC.`,
      next,
    );
  }
  if (ask === 'find' && finds >= plan.finds_a_day)
    return new OpenError(
      'finds_used_up',
      `You looked for ${plan.finds_a_day} ids today. That starts over at 00:00 UTC. Save the ids you find.`,
      dayEnds(now),
    );
  if ((ask === 'question' ? held.asks_today : held.finds_today) >= CEILING[ask])
    return new OpenError(
      'all_used_today',
      `All keys together used up today's ${ask === 'question' ? 'calls' : 'searches'}. That starts over at 00:00 UTC. This one was not counted.`,
      dayEnds(now),
    );
  return null;
}

/*
 * >= and MAX in place of = below: at the turn of a month or a minute two servers' clocks differ by
 * a moment, and the slower one must not set the month back and wipe the count.
 */
const TURN_MONTH = `
  last_month = CASE WHEN month >= ?2 THEN last_month WHEN month = ?3 THEN used ELSE 0 END,
  used = CASE WHEN month >= ?2 THEN used ELSE 0 END + ?4,
  used_1 = CASE WHEN month >= ?2 THEN used_1 ELSE 0 END + CASE WHEN ?5 = 1 THEN ?4 ELSE 0 END,
  used_2 = CASE WHEN month >= ?2 THEN used_2 ELSE 0 END + CASE WHEN ?5 = 2 THEN ?4 ELSE 0 END,
  month = MAX(month, ?2),
  in_minute = CASE WHEN minute >= ?6 THEN in_minute ELSE 0 END + 1,
  minute = MAX(minute, ?6),
  mark = ?7`;
const MAY_ASK = `
  user_id = ?1
  AND CASE WHEN minute >= ?6 THEN in_minute ELSE 0 END < ?9
  AND EXISTS (SELECT 1 FROM open_keys WHERE key_hash = ?12 AND user_id = ?1 AND stopped = 0)
  AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND disabled = 0)`;

const COUNT = {
  question: `UPDATE open_accounts SET ${TURN_MONTH}
    WHERE ${MAY_ASK}
      AND CASE WHEN month >= ?2 THEN used ELSE 0 END + ?4 <= ?8
      AND COALESCE((SELECT asks FROM open_days WHERE day = ?10), 0) < ?11`,
  find: `UPDATE open_accounts SET ${TURN_MONTH},
      finds = CASE WHEN day >= ?10 THEN finds ELSE 0 END + 1,
      day = MAX(day, ?10)
    WHERE ${MAY_ASK}
      AND CASE WHEN day >= ?10 THEN finds ELSE 0 END < ?8
      AND COALESCE((SELECT finds FROM open_days WHERE day = ?10), 0) < ?11`,
} as const;
/** The mark is new and random: it is there only if the statement before put it there. */
const COUNT_DAY = {
  question: `INSERT INTO open_days (day, asks) SELECT ?1, 1
      WHERE EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?2 AND mark = ?3)
    ON CONFLICT (day) DO UPDATE SET asks = asks + 1`,
  find: `INSERT INTO open_days (day, finds) SELECT ?1, 1
      WHERE EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?2 AND mark = ?3)
    ON CONFLICT (day) DO UPDATE SET finds = finds + 1`,
} as const;

/**
 * Counts one call of `price`, whose answer is ready, and gives the counts after it. Throws the
 * reason when another call took the last place since `held` was read, or the key was stopped or
 * deleted: then nothing was counted and the answer must not go out. Where there is no limit it
 * only looks whether the key still holds, and writes nothing.
 */
export async function count(
  env: Env,
  held: Held,
  hash: string,
  ask: Ask,
  price: number,
  now: number,
): Promise<{ used: number; finds: number }> {
  const { calls, finds_a_day, a_minute } = held.has;
  if (calls === null || finds_a_day === null) {
    const still = await lookUp(env, hash, now);
    const no = still === null ? unknownKey() : stoppedError(still);
    if (no !== null) throw no;
    return { used: 0, finds: 0 };
  }
  const month = monthOf(now);
  const today = utcDay(now);
  const mark = b64url(randomBytes(12));
  const [, , after] = await env.DB.batch<{ used: number; finds: number; counted: number }>([
    env.DB.prepare(COUNT[ask]).bind(
      held.user_id,
      month,
      monthBefore(month),
      price,
      held.slot,
      Math.floor(now / MINUTE),
      mark,
      ask === 'question' ? calls : finds_a_day,
      a_minute,
      today,
      CEILING[ask],
      hash,
    ),
    env.DB.prepare(COUNT_DAY[ask]).bind(today, held.user_id, mark),
    env.DB.prepare(
      'SELECT used, finds, mark = ?2 AS counted FROM open_accounts WHERE user_id = ?1',
    ).bind(held.user_id, mark),
  ]);
  const row = after!.results[0];
  if (row?.counted === 1) return { used: row.used, finds: row.finds };
  const then = await lookUp(env, hash, now);
  throw then === null ? unknownKey() : (refusal(then, ask, price, now) ?? tryAgain(now));
}

export function unknownKey(): OpenError {
  return new OpenError('wrong_key', 'We do not know this key. Copy it again, or make a new one.');
}

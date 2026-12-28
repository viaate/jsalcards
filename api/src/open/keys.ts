/**
 * Keys of the Snowlight API: what one looks like, and the routes an account makes, renames,
 * replaces and deletes its own with (docs/open-api.md). They use the site's own sign-in and answer
 * the site's own page only; src/index.ts leaves them out while OPEN_API is off.
 *
 * A key is shown once. The database holds its SHA-256 and its last four characters.
 */

import { bucket, countToday, requireSession, tokenHash } from '../auth';
import { HttpError, json, readBody, type Env } from '../http';
import { isoSeconds, randomBytes, sha256, utcDay } from '../util';
import { plain } from '../validate';
import { callsOf, findsOf, monthOf, usedNow } from './count';
import { CHANGES_A_DAY, CHANGES_FROM_ONE, MAX_ACCOUNTS, MAX_KEYS, TERMS, planOf } from './plans';

/** Digits and small letters without i, l, o and u: easy to select and to read out. */
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const PREFIX = 'snow_';
/** Random characters, five bits each, then characters that prove the others were copied right. */
const RANDOM = 26;
const CHECK = 6;
const KEY = /^snow_[0-9a-hjkmnp-tv-z]{32}$/;

/** The first 30 bits of the SHA-256 of the rest of the key. */
async function checkOf(start: string): Promise<string> {
  const [a = 0, b = 0, c = 0, d = 0] = await sha256(start);
  let bits = ((a << 24) | (b << 16) | (c << 8) | d) >>> 2;
  let text = '';
  for (let i = 0; i < CHECK; i++) {
    text = ALPHABET[bits & 31]! + text;
    bits >>>= 5;
  }
  return text;
}

export async function newKey(): Promise<string> {
  const start = PREFIX + [...randomBytes(RANDOM)].map((byte) => ALPHABET[byte & 31]).join('');
  return start + (await checkOf(start));
}

/** Whether a text can be a key at all: a mistyped or invented one is told without the database. */
export async function isKey(text: string): Promise<boolean> {
  return KEY.test(text) && (await checkOf(text.slice(0, -CHECK))) === text.slice(-CHECK);
}

interface AccountRow {
  plan: string;
  month: string;
  used: number;
  used_1: number;
  used_2: number;
  minute: number;
  in_minute: number;
  day: string;
  finds: number;
}
interface KeyRow {
  slot: number;
  name: string;
  hint: string;
  stopped: number;
  made_at: number;
}

/** GET /open/v1/keys: the account's keys and what they used. */
export async function listKeys(env: Env, request: Request, now: number): Promise<Response> {
  const { user } = await requireSession(env, request, now);
  const [accounts, keys] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM open_accounts WHERE user_id = ?1').bind(user.id),
    env.DB.prepare(
      'SELECT slot, name, hint, stopped, made_at FROM open_keys WHERE user_id = ?1 ORDER BY slot',
    ).bind(user.id),
  ]);
  const account = accounts!.results[0] as AccountRow | undefined;
  const plan = planOf(account?.plan ?? 'free');
  const { used, finds } = account === undefined ? { used: 0, finds: 0 } : usedNow(account, now);
  return json(200, {
    plan: account?.plan ?? 'free',
    calls: { limit: plan.calls, ...callsOf(plan, used, now) },
    finds: { limit: plan.finds_a_day, ...findsOf(plan, finds, now) },
    keys: (keys!.results as unknown as KeyRow[]).map((key) => ({
      slot: key.slot,
      name: key.name,
      hint: key.hint,
      made_at: isoSeconds(key.made_at),
      used: used === 0 ? 0 : key.slot === 1 ? account!.used_1 : account!.used_2,
      stopped: key.stopped !== 0,
    })),
  });
}

interface Standing {
  /** Whether the account has its row, and so its place. */
  has_place: number;
  places: number;
  keys: number;
  stopped: number;
  changes: number;
}

async function standing(env: Env, userId: string, now: number): Promise<Standing> {
  const row = await env.DB.prepare(
    `SELECT EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?1) AS has_place,
            (SELECT COUNT(*) FROM open_accounts) AS places,
            (SELECT COUNT(*) FROM open_keys WHERE user_id = ?1) AS keys,
            (SELECT COUNT(*) FROM open_keys WHERE user_id = ?1 AND stopped = 1) AS stopped,
            COALESCE((SELECT changes FROM open_days WHERE day = ?2), 0) AS changes`,
  )
    .bind(userId, utcDay(now))
    .first<Standing>();
  return row!;
}

const tomorrow = (now: number): number => 86_400 - Math.floor((now % 86_400_000) / 1000);
const tooManyChanges = (now: number): HttpError =>
  new HttpError(429, 'slow_down', { retry_after: tomorrow(now) });

/** Why the account can't have one more key now, or null. */
function noNewKey(at: Standing, now: number): HttpError | null {
  if (at.stopped > 0) return new HttpError(403, 'key_stopped');
  if (at.keys >= MAX_KEYS) return new HttpError(409, 'two_keys');
  if (at.has_place === 0 && at.places >= MAX_ACCOUNTS) return new HttpError(503, 'full');
  return at.changes >= CHANGES_A_DAY ? tooManyChanges(now) : null;
}

/** Counts one change of the account's own, before the change writes anything. */
async function countOwn(env: Env, userId: string, now: number): Promise<void> {
  await countToday(env, await bucket('open-change', userId), CHANGES_FROM_ONE, now);
}

/** Counts one change of today for all accounts, if the key with this hash is there. */
function countChange(env: Env, hash: string, now: number): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO open_days (day, changes) SELECT ?1, 1 WHERE EXISTS (SELECT 1 FROM open_keys WHERE key_hash = ?2)
     ON CONFLICT (day) DO UPDATE SET changes = changes + 1`,
  ).bind(utcDay(now), hash);
}

/** Whether today still has room for a change, as a condition on `?day`. */
const ROOM = (day: string): string =>
  `COALESCE((SELECT changes FROM open_days WHERE day = ${day}), 0) < ${CHANGES_A_DAY}`;

/** POST /open/v1/keys { name, terms }: a new key, in this one answer and never again. */
export async function makeKey(env: Env, request: Request, now: number): Promise<Response> {
  const { user } = await requireSession(env, request, now);
  const body = await readBody(request);
  const name = plain(body.name, 1, 40);
  if (name === null) throw new HttpError(400, 'bad_name');
  if (body.terms !== TERMS) throw new HttpError(400, 'terms');
  const no = noNewKey(await standing(env, user.id, now), now);
  if (no !== null) throw no;
  await countOwn(env, user.id, now);
  const key = await newKey();
  const hash = await tokenHash(key);
  const hint = key.slice(-4);
  const today = utcDay(now);
  const written = await env.DB.batch([
    // The account may have been deleted, or turned off, since its session was read.
    env.DB.prepare(
      `INSERT INTO open_accounts (user_id, terms, month, day, made_at) SELECT ?1, ?2, ?3, ?4, ?5
        WHERE (SELECT COUNT(*) FROM open_accounts) < ${MAX_ACCOUNTS}
          AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND disabled = 0) AND ${ROOM('?4')}
       ON CONFLICT (user_id) DO NOTHING`,
    ).bind(user.id, TERMS, monthOf(now), today, now),
    env.DB.prepare(
      `INSERT INTO open_keys (key_hash, user_id, slot, name, hint, made_at)
       SELECT ?1, ?2, CASE WHEN EXISTS (SELECT 1 FROM open_keys WHERE user_id = ?2 AND slot = 1) THEN 2 ELSE 1 END, ?3, ?4, ?5
        WHERE EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?2)
          AND (SELECT COUNT(*) FROM open_keys WHERE user_id = ?2) < ${MAX_KEYS}
          AND NOT EXISTS (SELECT 1 FROM open_keys WHERE user_id = ?2 AND stopped = 1)
          AND ${ROOM('?6')}`,
    ).bind(hash, user.id, name, hint, now, today),
    countChange(env, hash, now),
    env.DB.prepare('SELECT slot FROM open_keys WHERE key_hash = ?1').bind(hash),
  ]);
  const made = written[3]!.results[0] as { slot: number } | undefined;
  if (made === undefined) {
    await requireSession(env, request, now);
    throw noNewKey(await standing(env, user.id, now), now) ?? new HttpError(503, 'try_again');
  }
  return json(201, { key, slot: made.slot, name, hint, made_at: isoSeconds(now) });
}

/** The key in this slot of the account's, or a 404. */
async function ownKey(env: Env, userId: string, slot: string): Promise<KeyRow> {
  const row = await env.DB.prepare(
    'SELECT slot, name, hint, stopped, made_at FROM open_keys WHERE user_id = ?1 AND slot = ?2',
  )
    .bind(userId, Number(slot))
    .first<KeyRow>();
  if (row === null) throw new HttpError(404, 'not_found');
  return row;
}

/** Stopping a key would mean nothing if its owner could put a new one in its place. */
function refuseStopped(row: KeyRow): void {
  if (row.stopped !== 0) throw new HttpError(403, 'key_stopped');
}

/** PUT /open/v1/keys/<slot> { name }: another name for a key. */
export async function renameKey(
  env: Env,
  request: Request,
  now: number,
  slot: string,
): Promise<Response> {
  const { user } = await requireSession(env, request, now);
  const name = plain((await readBody(request)).name, 1, 40);
  if (name === null) throw new HttpError(400, 'bad_name');
  const row = await ownKey(env, user.id, slot);
  if (row.name === name) return json(200, { ok: true });
  if ((await standing(env, user.id, now)).changes >= CHANGES_A_DAY) throw tooManyChanges(now);
  await countOwn(env, user.id, now);
  const today = utcDay(now);
  const [renamed] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE open_keys SET name = ?3 WHERE user_id = ?1 AND slot = ?2 AND ${ROOM('?4')}`,
    ).bind(user.id, row.slot, name, today),
    env.DB.prepare(
      `INSERT INTO open_days (day, changes)
       SELECT ?1, 1 WHERE EXISTS (SELECT 1 FROM open_keys WHERE user_id = ?2 AND slot = ?3 AND name = ?4)
       ON CONFLICT (day) DO UPDATE SET changes = changes + 1`,
    ).bind(today, user.id, row.slot, name),
  ]);
  if ((renamed!.meta.changes ?? 0) === 0) {
    await ownKey(env, user.id, slot);
    throw tooManyChanges(now);
  }
  return json(200, { ok: true });
}

/** POST /open/v1/keys/<slot>/replace: a new key in the old one's place, with its name and count. */
export async function replaceKey(
  env: Env,
  request: Request,
  now: number,
  slot: string,
): Promise<Response> {
  const { user } = await requireSession(env, request, now);
  const row = await ownKey(env, user.id, slot);
  refuseStopped(row);
  if ((await standing(env, user.id, now)).changes >= CHANGES_A_DAY) throw tooManyChanges(now);
  await countOwn(env, user.id, now);
  const key = await newKey();
  const hash = await tokenHash(key);
  const hint = key.slice(-4);
  const [replaced] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE open_keys SET key_hash = ?3, hint = ?4, made_at = ?5
        WHERE user_id = ?1 AND slot = ?2 AND stopped = 0 AND ${ROOM('?6')}`,
    ).bind(user.id, row.slot, hash, hint, now, utcDay(now)),
    countChange(env, hash, now),
  ]);
  if ((replaced!.meta.changes ?? 0) === 0)
    throw (await whyNot(env, user.id, slot)) ?? tooManyChanges(now);
  return json(200, { key, slot: row.slot, name: row.name, hint, made_at: isoSeconds(now) });
}

/** DELETE /open/v1/keys/<slot>: gone at once. Never held back by a limit. */
export async function deleteKey(
  env: Env,
  request: Request,
  now: number,
  slot: string,
): Promise<Response> {
  const { user } = await requireSession(env, request, now);
  const gone = await env.DB.prepare(
    'DELETE FROM open_keys WHERE user_id = ?1 AND slot = ?2 AND stopped = 0',
  )
    .bind(user.id, Number(slot))
    .run();
  if ((gone.meta.changes ?? 0) === 0)
    throw (await whyNot(env, user.id, slot)) ?? new HttpError(503, 'try_again');
  return json(200, { ok: true });
}

/** Why a change found no key to change: it is gone, or stopped. Null when it is neither. */
async function whyNot(env: Env, userId: string, slot: string): Promise<HttpError | null> {
  try {
    refuseStopped(await ownKey(env, userId, slot));
    return null;
  } catch (error) {
    if (error instanceof HttpError) return error;
    throw error;
  }
}

/**
 * The daily run's part: days gone by, accounts unused for a year with their keys, and accounts
 * whose keys were deleted, once their month is over and there is no count left to get around.
 */
export function sweepOpen(env: Env, now: number): D1PreparedStatement[] {
  const month = monthOf(now);
  const yearAgo = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
  return [
    env.DB.prepare('DELETE FROM open_days WHERE day < ?1').bind(utcDay(now - 62 * 86_400_000)),
    env.DB.prepare('DELETE FROM open_accounts WHERE month < ?1').bind(yearAgo),
    env.DB.prepare(
      `DELETE FROM open_accounts WHERE month < ?1
          AND NOT EXISTS (SELECT 1 FROM open_keys k WHERE k.user_id = open_accounts.user_id)`,
    ).bind(month),
  ];
}

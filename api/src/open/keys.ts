/**
 * Keys of the Snowlight API: what one looks like, and the routes an account makes, renames,
 * replaces and deletes its own with (docs/open-api.md). They use the site's own sign-in and answer
 * the site's own page only; src/index.ts leaves them out while OPEN_API is off.
 *
 * A key is shown once. The database holds its SHA-256 and its last four characters.
 *
 * The admin's own account makes its keys here like anybody, at most ten changes a day. It needs no
 * free place, and what all accounts together changed today neither holds it back nor counts it.
 */

import { adminLogin } from '../account';
import { bucket, countToday, requireSession, tokenHash } from '../auth';
import { HttpError, json, readBody, type Env } from '../http';
import { isoSeconds, randomBytes, sha256, utcDay } from '../util';
import { plain } from '../validate';
import { callsOf, findsOf, isOwner, monthOf, usedNow } from './count';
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

/** Marks that turn the text after them around, and what a name needs to be seen at all. */
const TURNS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
const SHOWS = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** A key's name as its owner's page and the admin's list can show it beside other text, or null. */
function nameIn(value: unknown): string | null {
  const name = plain(value, 1, 40);
  return name !== null && SHOWS.test(name) && !TURNS.test(name) ? name : null;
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
  const plan = planOf(account?.plan ?? 'free', isOwner(env, user));
  const { used, finds } = account === undefined ? { used: 0, finds: 0 } : usedNow(account, now);
  return json(200, {
    plan: plan.name,
    calls: { limit: plan.calls, ...callsOf(plan, used, now) },
    finds: { limit: plan.finds_a_day, ...findsOf(plan, finds, now) },
    keys: (keys!.results as unknown as KeyRow[]).map((key) => ({
      slot: key.slot,
      name: key.name,
      hint: key.hint,
      made_at: isoSeconds(key.made_at),
      used:
        plan.calls === null
          ? null
          : used === 0
            ? 0
            : key.slot === 1
              ? account!.used_1
              : account!.used_2,
      stopped: key.stopped !== 0,
    })),
  });
}

/** The changes of keys a day had, and whether it has room for one more of this account's, in SQL. */
const CHANGES = (day: string): string =>
  `COALESCE((SELECT changes FROM open_days WHERE day = ${day}), 0)`;
const ROOM = (day: string, owner: boolean): string =>
  `(${Number(owner)} OR ${CHANGES(day)} < ${CHANGES_A_DAY})`;

interface Standing {
  /** The places taken, told only when the account has none and needs one. */
  places: number | null;
  keys: number;
  stopped: number;
  changes: number;
}

/** How long "every place is taken" is believed before the places are counted again. */
const FULL_MS = 60_000;
let fullAt = -Infinity;

/**
 * Counting the places reads a row for each of them, and a refused try is free to repeat: a program
 * in a loop could read the database's 5 million rows of a day. So they are counted only for an
 * account that needs one, and once a minute while there is none.
 */
async function standing(env: Env, userId: string, owner: boolean, now: number): Promise<Standing> {
  const full = Math.abs(now - fullAt) < FULL_MS;
  const row = await env.DB.prepare(
    `SELECT keys, stopped, changes,
            CASE WHEN ${Number(owner)} OR changes >= ${CHANGES_A_DAY} OR EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?1) THEN NULL
                 WHEN ?3 THEN ${MAX_ACCOUNTS}
                 ELSE (SELECT COUNT(*) FROM open_accounts) END AS places
       FROM (SELECT (SELECT COUNT(*) FROM open_keys WHERE user_id = ?1) AS keys,
                    (SELECT COUNT(*) FROM open_keys WHERE user_id = ?1 AND stopped = 1) AS stopped,
                    IIF(${Number(owner)}, 0, ${CHANGES('?2')}) AS changes)`,
  )
    .bind(userId, utcDay(now), full ? 1 : 0)
    .first<Standing>();
  if (!full && (row!.places ?? 0) >= MAX_ACCOUNTS) fullAt = now;
  return row!;
}

/** Refuses a change when all accounts together had the day's. */
async function roomToday(env: Env, owner: boolean, now: number): Promise<void> {
  if (owner) return;
  const row = await env.DB.prepare(`SELECT ${CHANGES('?1')} AS changes`)
    .bind(utcDay(now))
    .first<{ changes: number }>();
  if (row!.changes >= CHANGES_A_DAY) throw tooManyChanges(now);
}

const tomorrow = (now: number): number => 86_400 - Math.floor((now % 86_400_000) / 1000);
const tooManyChanges = (now: number): HttpError =>
  new HttpError(429, 'slow_down', { retry_after: tomorrow(now) });

/** Why the account can't have one more key now, or null. */
function noNewKey(at: Standing, now: number): HttpError | null {
  if (at.stopped > 0) return new HttpError(403, 'key_stopped');
  if (at.keys >= MAX_KEYS) return new HttpError(409, 'two_keys');
  if ((at.places ?? 0) >= MAX_ACCOUNTS) return new HttpError(503, 'full');
  return at.changes >= CHANGES_A_DAY ? tooManyChanges(now) : null;
}

/** Counts one change of the account's own, before the change writes anything. */
async function countOwn(env: Env, userId: string, now: number): Promise<void> {
  await countToday(env, await bucket('open-change', userId), CHANGES_FROM_ONE, now);
}

/** Counts one change of today for all accounts, if the key with this hash is there. */
function countChange(env: Env, hash: string, owner: boolean, now: number): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO open_days (day, changes)
     SELECT ?1, 1 WHERE NOT ${Number(owner)} AND EXISTS (SELECT 1 FROM open_keys WHERE key_hash = ?2)
     ON CONFLICT (day) DO UPDATE SET changes = changes + 1`,
  ).bind(utcDay(now), hash);
}

/** POST /open/v1/keys { name, terms }: a new key, in this one answer and never again. */
export async function makeKey(env: Env, request: Request, now: number): Promise<Response> {
  const { user } = await requireSession(env, request, now);
  const body = await readBody(request);
  const name = nameIn(body.name);
  if (name === null) throw new HttpError(400, 'bad_name');
  if (body.terms !== TERMS) throw new HttpError(400, 'terms');
  const owner = isOwner(env, user);
  const no = noNewKey(await standing(env, user.id, owner, now), now);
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
        WHERE NOT EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?1)
          AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND disabled = 0) AND ${ROOM('?4', owner)}
          AND (${Number(owner)} OR (SELECT COUNT(*) FROM open_accounts) < ${MAX_ACCOUNTS})
       ON CONFLICT (user_id) DO NOTHING`,
    ).bind(user.id, TERMS, monthOf(now), today, now),
    env.DB.prepare(
      `INSERT INTO open_keys (key_hash, user_id, slot, name, hint, made_at)
       SELECT ?1, ?2, CASE WHEN EXISTS (SELECT 1 FROM open_keys WHERE user_id = ?2 AND slot = 1) THEN 2 ELSE 1 END, ?3, ?4, ?5
        WHERE EXISTS (SELECT 1 FROM open_accounts WHERE user_id = ?2)
          AND (SELECT COUNT(*) FROM open_keys WHERE user_id = ?2) < ${MAX_KEYS}
          AND NOT EXISTS (SELECT 1 FROM open_keys WHERE user_id = ?2 AND stopped = 1)
          AND ${ROOM('?6', owner)}`,
    ).bind(hash, user.id, name, hint, now, today),
    // The calls of a deleted key stay in the account's month, but they are not this one's.
    env.DB.prepare(
      `UPDATE open_accounts SET used_1 = IIF(k.slot = 1, 0, used_1), used_2 = IIF(k.slot = 2, 0, used_2)
         FROM (SELECT user_id, slot FROM open_keys WHERE key_hash = ?1) AS k
        WHERE open_accounts.user_id = k.user_id AND IIF(k.slot = 1, used_1, used_2) > 0`,
    ).bind(hash),
    countChange(env, hash, owner, now),
    env.DB.prepare('SELECT slot FROM open_keys WHERE key_hash = ?1').bind(hash),
  ]);
  const made = written[4]!.results[0] as { slot: number } | undefined;
  if (made === undefined) {
    await requireSession(env, request, now);
    throw (
      noNewKey(await standing(env, user.id, owner, now), now) ?? new HttpError(503, 'try_again')
    );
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
  const name = nameIn((await readBody(request)).name);
  if (name === null) throw new HttpError(400, 'bad_name');
  const row = await ownKey(env, user.id, slot);
  if (row.name === name) return json(200, { ok: true });
  const owner = isOwner(env, user);
  await roomToday(env, owner, now);
  await countOwn(env, user.id, now);
  const today = utcDay(now);
  const [renamed] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE open_keys SET name = ?3 WHERE user_id = ?1 AND slot = ?2 AND ${ROOM('?4', owner)}`,
    ).bind(user.id, row.slot, name, today),
    env.DB.prepare(
      `INSERT INTO open_days (day, changes)
       SELECT ?1, 1 WHERE NOT ${Number(owner)}
          AND EXISTS (SELECT 1 FROM open_keys WHERE user_id = ?2 AND slot = ?3 AND name = ?4)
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
  const owner = isOwner(env, user);
  await roomToday(env, owner, now);
  await countOwn(env, user.id, now);
  const key = await newKey();
  const hash = await tokenHash(key);
  const hint = key.slice(-4);
  const [replaced] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE open_keys SET key_hash = ?3, hint = ?4, made_at = ?5
        WHERE user_id = ?1 AND slot = ?2 AND stopped = 0 AND ${ROOM('?6', owner)}`,
    ).bind(user.id, row.slot, hash, hint, now, utcDay(now)),
    countChange(env, hash, owner, now),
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
 * The daily run's part: days gone by, accounts unused for a year with their keys (a key made since
 * then keeps them), and accounts whose keys were deleted, once their month is over and there is no
 * count left to get around. Whether the admin's keys are used is written nowhere, so they stay.
 */
export function sweepOpen(env: Env, now: number): D1PreparedStatement[] {
  const month = monthOf(now);
  const yearAgo = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
  return [
    env.DB.prepare('DELETE FROM open_days WHERE day < ?1').bind(utcDay(now - 62 * 86_400_000)),
    env.DB.prepare(
      `DELETE FROM open_accounts WHERE month < ?1
          AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = open_accounts.user_id AND u.role = 'admin' AND u.login = ?3)
          AND NOT EXISTS (SELECT 1 FROM open_keys k WHERE k.user_id = open_accounts.user_id AND k.made_at >= ?2)`,
    ).bind(yearAgo, Date.parse(`${yearAgo}-01T00:00:00Z`), adminLogin(env)),
    env.DB.prepare(
      `DELETE FROM open_accounts WHERE month < ?1
          AND NOT EXISTS (SELECT 1 FROM open_keys k WHERE k.user_id = open_accounts.user_id)`,
    ).bind(month),
  ];
}

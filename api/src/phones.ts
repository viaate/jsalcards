/**
 * iPhones that want alerts, with no account (docs/accounts.md, Phones and friends).
 *
 * The Worker only stores. The sender runs in GitHub Actions (pipeline/snowlight/notify), reads
 * these tables over the Cloudflare API and writes `sent`, `failures`, `failing_since` and a dead
 * `start_token`; nothing here reads or changes `sent`. A phone proves who it is with
 * "<id>.<secret>", both made here at random; only the secret's SHA-256 is kept.
 *
 * Rows written matter more than CPU here (100,000 a day for the whole site): a phone that only
 * says "still here" writes one row a day at most, and its schools' rows change only when its
 * schools do.
 */

import { DAY_MS, bucket, hitUpTo, slowDown, tokenHash } from './auth';
import { HttpError, clientIp, clientOf, json, readBody, type Env } from './http';
import { DEFAULTS, changedSettings, type NotifySettings } from './notify';
import { b64url, fromB64url, bytesEqual, randomBytes, sha256, utcDay } from './util';
import * as v from './validate';

const HOUR_MS = 60 * 60 * 1000;
/** New phones from one address in an hour, from everywhere in a day, and in all. */
export const NEW_PER_HOUR = 60;
export const NEW_PER_DAY = 2000;
export const MAX_PHONES = 10_000;
/**
 * Changes in a UTC day, from one address and from everywhere: a phone's new choices, and a known
 * token sent as new. A change writes up to 20 rows, so without these one address could use up
 * what the whole site may write in a day. A "still here" is not a change.
 */
export const CHANGES_FROM_ONE = 300;
export const CHANGES_PER_DAY = 3000;
/** Days a phone is kept after it was last seen. */
export const KEEP_DAYS = 90;

const TOKEN = /^[0-9a-f]{64,200}$/;
const START_TOKEN = /^[0-9a-f]{64,512}$/;
const BEARER = /^Bearer ([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const ENVS = ['production', 'sandbox'] as const;

/** What a phone sends, whole each time. */
interface Phone {
  token: string;
  env: (typeof ENVS)[number];
  schools: { id: string; name: string }[];
  settings: NotifySettings;
  card: boolean;
  startToken: string | null;
}

/** The columns a phone's body fills, as stored. */
interface PhoneRow {
  token: string;
  env: string;
  schools: string;
  status: number;
  chance: number;
  threshold: number;
  night_before: number;
  night_time: string;
  quiet_from: string;
  quiet_to: string;
  card: number;
  start_token: string | null;
}

/** All but `token`: an UPDATE that names it rewrites its index too, so it is set only when new. */
const COLUMNS = [
  'env',
  'schools',
  'status',
  'chance',
  'threshold',
  'night_before',
  'night_time',
  'quiet_from',
  'quiet_to',
  'card',
  'start_token',
] as const;

function requireOn(env: Env): void {
  if (env.PHONES !== 'on') throw new HttpError(404, 'not_found');
}

/** Counts one in a bucket of this UTC day, as the database's own limit of rows written goes. */
async function countToday(env: Env, name: string, limit: number, now: number): Promise<void> {
  if ((await hitUpTo(env, `${name}:${utcDay(now)}`, limit, DAY_MS, now)) !== null)
    throw new HttpError(429, 'slow_down', {
      retry_after: Math.ceil((DAY_MS - (now % DAY_MS)) / 1000),
    });
}

async function countChange(env: Env, request: Request, now: number): Promise<void> {
  const from = await bucket('phone-changes', clientOf(clientIp(request)));
  await countToday(env, from, CHANGES_FROM_ONE, now);
  await countToday(env, 'phone-changes', CHANGES_PER_DAY, now);
}

function hex(value: unknown, form: RegExp): string | null {
  if (typeof value !== 'string') return null;
  const text = value.toLowerCase();
  return form.test(text) ? text : null;
}

function phoneOf(body: Record<string, unknown>): Phone {
  const bad = new HttpError(400, 'bad_phone');
  const token = hex(body.token, TOKEN);
  const env = v.oneOf(ENVS, body.env);
  if (token === null || env === null) throw bad;
  if (!Array.isArray(body.schools) || body.schools.length > v.MAX_SCHOOLS) throw bad;
  const schools: Phone['schools'] = [];
  for (const item of body.schools as unknown[]) {
    const school = v.schoolOf(item);
    if (school === null) throw bad;
    if (!schools.some((s) => s.id === school.id)) schools.push(school);
  }
  if (schools.length === 0) throw bad;
  const sent = body.settings;
  if (!v.isRecord(sent) || Object.keys(DEFAULTS).some((field) => sent[field] === undefined))
    throw bad;
  const settings = changedSettings(DEFAULTS, sent);
  if (settings === null) throw bad;
  const card = body.card;
  if (!v.isRecord(card) || typeof card.on !== 'boolean') throw bad;
  const startToken = card.start_token === null ? null : hex(card.start_token, START_TOKEN);
  if (card.start_token !== null && startToken === null) throw bad;
  return { token, env, schools, settings, card: card.on, startToken };
}

function rowOf(phone: Phone): PhoneRow {
  const { settings } = phone;
  return {
    token: phone.token,
    env: phone.env,
    schools: JSON.stringify(phone.schools),
    status: settings.status ? 1 : 0,
    chance: settings.chance ? 1 : 0,
    threshold: settings.threshold,
    night_before: settings.night_before ? 1 : 0,
    night_time: settings.night_time,
    quiet_from: settings.quiet_from,
    quiet_to: settings.quiet_to,
    card: phone.card ? 1 : 0,
    start_token: phone.startToken,
  };
}

/** One row per school of the phone `id`, in one statement; none if the phone is gone. */
function addSchools(env: Env, id: string, schools: Phone['schools']): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO phone_schools (school_id, phone_id)
     SELECT value, ?1 FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM phones WHERE id = ?1)
     ON CONFLICT DO NOTHING`,
  ).bind(id, JSON.stringify(schools.map((s) => s.id)));
}

/**
 * POST /v1/phones: a new phone, or a phone that lost its key: the same token again puts the new
 * one in the old one's place, so no iPhone is ever told a thing twice. What the sender already
 * told that token stays with it. The counts are one row each (`counters`, `rate_limits`), never
 * a count of the table.
 */
export async function addPhone(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const phone = phoneOf(await readBody(request));
  const from = await bucket('phone-new', clientOf(clientIp(request)));
  await slowDown(env, from, NEW_PER_HOUR, HOUR_MS, now);
  const id = b64url(randomBytes(16));
  const secret = b64url(randomBytes(32));
  const hash = await tokenHash(secret);
  const row = rowOf(phone);
  const values = COLUMNS.map((column) => row[column]);
  const today = utcDay(now);
  let counted = false;
  let changed = false;
  // Again only when the token was new when looked up and taken when written, or the other way round.
  for (let tries = 0; tries < 3; tries++) {
    const held = await env.DB.prepare(
      `SELECT EXISTS (SELECT 1 FROM phones WHERE token = ?1) AS known,
              (SELECT value FROM counters WHERE name = 'phones') AS total`,
    )
      .bind(phone.token)
      .first<{ known: number; total: number | null }>();
    if (held !== null && held.known !== 0) {
      if (!changed) await countChange(env, request, now);
      changed = true;
      const replaced = await env.DB.batch([
        env.DB.prepare(
          'DELETE FROM phone_schools WHERE phone_id = (SELECT id FROM phones WHERE token = ?1)',
        ).bind(phone.token),
        env.DB.prepare(
          `UPDATE phones SET id = ?2, secret_hash = ?3, seen_on = ?4, failures = 0, failing_since = NULL,
             ${COLUMNS.map((column, i) => `${column} = ?${i + 5}`).join(', ')}
           WHERE token = ?1`,
        ).bind(phone.token, id, hash, today, ...values),
        addSchools(env, id, phone.schools),
      ]);
      if ((replaced[1]!.meta.changes ?? 0) > 0) return json(201, { id, secret });
      continue;
    }
    if ((held?.total ?? 0) >= MAX_PHONES) throw new HttpError(503, 'full');
    if (!counted) await countToday(env, 'phone-day', NEW_PER_DAY, now);
    counted = true;
    const written = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO phones (id, secret_hash, created_on, seen_on, token, ${COLUMNS.join(', ')})
         SELECT ?1, ?2, ?3, ?3, ?4, ${COLUMNS.map((_, i) => `?${i + 5}`).join(', ')}
          WHERE COALESCE((SELECT value FROM counters WHERE name = 'phones'), 0) < ${MAX_PHONES}
         ON CONFLICT (token) DO NOTHING`,
      ).bind(id, hash, today, phone.token, ...values),
      // The id is new and random: it is there only if the statement above put it there.
      env.DB.prepare(
        `INSERT INTO counters (name, value) SELECT 'phones', 1 WHERE EXISTS (SELECT 1 FROM phones WHERE id = ?1)
         ON CONFLICT (name) DO UPDATE SET value = value + 1`,
      ).bind(id),
      addSchools(env, id, phone.schools),
    ]);
    if ((written[0]!.meta.changes ?? 0) > 0) return json(201, { id, secret });
  }
  throw new HttpError(503, 'full');
}

interface HeldPhone extends PhoneRow {
  id: string;
  secret_hash: string;
  seen_on: string;
}

/**
 * The phone a request's key belongs to. A key of the wrong form, an id nobody has and a wrong
 * secret all get the one answer, so asking tells nothing.
 */
async function requirePhone(env: Env, request: Request): Promise<HeldPhone> {
  const match = BEARER.exec(request.headers.get('Authorization') ?? '');
  if (match === null) throw new HttpError(404, 'no_phone');
  const [row, sent] = await Promise.all([
    env.DB.prepare(
      `SELECT id, secret_hash, seen_on, token, ${COLUMNS.join(', ')} FROM phones WHERE id = ?1`,
    )
      .bind(match[1]!)
      .first<HeldPhone>(),
    sha256(match[2]!),
  ]);
  const right = bytesEqual(sent, row === null ? new Uint8Array(32) : fromB64url(row.secret_hash));
  if (row === null || !right) throw new HttpError(404, 'no_phone');
  return row;
}

function idsOf(schools: string): string[] {
  return (JSON.parse(schools) as { id: string }[]).map((s) => s.id).sort();
}

/**
 * PUT /v1/phones/me: the whole body again, after a change or once in 7 days as "still here". Only
 * what differs is written. `sent` is the sender's and stays as it is.
 */
export async function putPhone(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const phone = phoneOf(await readBody(request));
  const held = await requirePhone(env, request);
  const row = rowOf(phone);
  const today = utcDay(now);
  const moved = row.token !== held.token;
  const columns = COLUMNS.filter((column) => row[column] !== held[column]);
  if (!moved && columns.length === 0) {
    if (held.seen_on !== today)
      await env.DB.prepare('UPDATE phones SET seen_on = ?2 WHERE id = ?1')
        .bind(held.id, today)
        .run();
    return json(200, { ok: true });
  }
  await countChange(env, request, now);
  const sets = columns.map((column, i) => `${column} = ?${i + 3}`);
  const values: unknown[] = columns.map((column) => row[column]);
  const statements: D1PreparedStatement[] = [];
  if (moved) {
    // Apple's refusals were of the old address.
    sets.push(`token = ?${values.length + 3}`, 'failures = 0', 'failing_since = NULL');
    values.push(row.token);
    // The same iPhone under an older key: one iPhone, one row.
    statements.push(
      env.DB.prepare(
        `UPDATE counters SET value = MAX(value - 1, 0)
          WHERE name = 'phones' AND EXISTS (SELECT 1 FROM phones WHERE token = ?1 AND id != ?2)`,
      ).bind(row.token, held.id),
      env.DB.prepare('DELETE FROM phones WHERE token = ?1 AND id != ?2').bind(row.token, held.id),
    );
  }
  const at = statements.length;
  statements.push(
    env.DB.prepare(`UPDATE phones SET seen_on = ?2, ${sets.join(', ')} WHERE id = ?1`).bind(
      held.id,
      today,
      ...values,
    ),
  );
  const ids = phone.schools.map((s) => s.id).sort();
  if (idsOf(held.schools).join() !== ids.join())
    statements.push(
      env.DB.prepare(
        `DELETE FROM phone_schools WHERE phone_id = ?1
            AND school_id NOT IN (SELECT value FROM json_each(?2))`,
      ).bind(held.id, JSON.stringify(ids)),
      addSchools(env, held.id, phone.schools),
    );
  const written = await env.DB.batch(statements);
  if ((written[at]!.meta.changes ?? 0) === 0) throw new HttpError(404, 'no_phone');
  return json(200, { ok: true });
}

/** DELETE /v1/phones/me: the phone and everything kept for it. Works with the switch off too. */
export async function deletePhone(env: Env, request: Request, _now: number): Promise<Response> {
  const held = await requirePhone(env, request);
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE counters SET value = MAX(value - 1, 0)
        WHERE name = 'phones' AND EXISTS (SELECT 1 FROM phones WHERE id = ?1)`,
    ).bind(held.id),
    env.DB.prepare('DELETE FROM phones WHERE id = ?1').bind(held.id),
  ]);
  return json(204, null);
}

/** The daily run's part: phones not seen for KEEP_DAYS, and the count set right (the sender deletes too). */
export function sweepPhones(env: Env, now: number): D1PreparedStatement[] {
  return [
    env.DB.prepare('DELETE FROM phones WHERE seen_on < ?1').bind(utcDay(now - KEEP_DAYS * DAY_MS)),
    env.DB.prepare(
      `INSERT INTO counters (name, value) SELECT 'phones', COUNT(*) FROM phones WHERE true
       ON CONFLICT (name) DO UPDATE SET value = excluded.value WHERE value != excluded.value`,
    ),
  ];
}

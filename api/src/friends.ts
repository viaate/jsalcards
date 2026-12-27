/**
 * Small groups of friends for the game Call it, with no account (docs/accounts.md, Phones and
 * friends): the evening before a school day each picks closed or open.
 *
 * A phone makes its own key (32 random bytes) and the server keeps only its SHA-256. A person is
 * a made-up name (a number in friend-names.json), a color and a short ref; a school is never sent
 * or kept. The server's clock in the group's zone decides everything: a pick is taken for
 * tomorrow from 3:30 PM to 9 PM there.
 *
 * One rule guards the picks, in one place (groupFor): another person's side leaves the server
 * only once the asker looked, or from 9 PM. No other answer here carries one.
 */

import { requireAdmin, DAY_MS, bucket, countSomeToday, slowDown, tokenHash } from './auth';
import { audit } from './account';
import { addDays, calendarDate, endOfDay, localClock } from './days';
import { HttpError, clientIp, clientOf, json, readBody, type Env } from './http';
import { checkUsername } from './usernames/check';
import { b64url, randomBytes, utcDay } from './util';
import * as v from './validate';

const HOUR_MS = 60 * 60 * 1000;
export const GROUP_SIZE = 10;
/** People in all groups together. */
export const MAX_PEOPLE = 3000;
export const NAMES = 1600;
export const COLORS = 8;
/** Picks are taken from 3:30 PM to 9 PM, in minutes since the zone's midnight. */
export const PICKS_FROM = 15 * 60 + 30;
export const PICKS_TO = 21 * 60;
/** Days an invite code works after the day picks are about, to the end of the last one. */
export const CODE_DAYS = 7;
/** Days a person is kept after they were last seen. */
export const KEEP_DAYS = 60;

/** For one address: new groups in an hour, people joining in an hour, wrong codes in 15 minutes. */
export const GROUPS_PER_HOUR = 20;
export const JOINS_PER_HOUR = 60;
export const WRONG_CODES = 20;
const WRONG_WINDOW = 15 * 60 * 1000;
/** New invite codes one person may ask for in a day. */
export const CODES_PER_DAY = 20;
/**
 * Changes of picks and counts from one address in a UTC day, counted one in eight, so about 2,400.
 * Each writes a row, and the rows of a day are the whole site's: without this one phone could use
 * them all up, and the site's own notifications with them.
 */
export const CHANGES_FROM_ONE = 300;

/** The time zones of US schools, by exact name: a formatter is kept for each one ever used. */
const ZONES = [
  ...['New_York', 'Chicago', 'Denver', 'Los_Angeles', 'Phoenix', 'Anchorage', 'Detroit', 'Boise'],
  ...['Adak', 'Juneau', 'Metlakatla', 'Nome', 'Sitka', 'Yakutat', 'Menominee', 'Puerto_Rico'],
  ...['St_Thomas', 'Louisville', 'Kentucky/Louisville', 'Kentucky/Monticello', 'Indianapolis'],
  ...['Indiana/Indianapolis', 'Indiana/Knox', 'Indiana/Marengo', 'Indiana/Petersburg'],
  ...['Indiana/Tell_City', 'Indiana/Vevay', 'Indiana/Vincennes', 'Indiana/Winamac'],
  ...['North_Dakota/Beulah', 'North_Dakota/Center', 'North_Dakota/New_Salem'],
]
  .map((city) => `America/${city}`)
  .concat(['Honolulu', 'Guam', 'Saipan', 'Pago_Pago'].map((city) => `Pacific/${city}`));

/** Digits and consonants: no two that look alike, and no vowels, so no code spells a word. */
const LETTERS = '23456789BCDFGHJKMNPQRSTVWXYZ';
const CODE = /^[2-9BCDFGHJKMNPQRSTVWXYZ]{12}$/;
const REF = /^[2-9bcdfghjkmnpqrstvwxyz]{6}$/;
const BEARER = /^Bearer ([A-Za-z0-9_-]{43})$/;
const SIDES = ['closed', 'open'] as const;
const COUNT_MAX = 1_000_000;
const FLAKES_MAX = 1_000_000_000;

interface GroupRow {
  id: string;
  zone: string;
  /** The keeper's ref. */
  keeper: string;
}

interface MemberRow {
  key_hash: string;
  ref: string;
  name: number;
  color: number;
  day: string | null;
  side: string | null;
  looked: number;
  streak: number | null;
  right_picks: number | null;
  told_picks: number | null;
  flakes: number | null;
  seen_on: string;
}

interface Seat {
  group: GroupRow;
  me: MemberRow;
  /** Everyone in the group, in the order they joined. */
  all: MemberRow[];
}

function requireOn(env: Env): void {
  if (env.FRIENDS !== 'on') throw new HttpError(404, 'not_found');
}

/** `length` random letters, each as likely as any other. */
function randomLetters(length: number): string {
  let out = '';
  while (out.length < length)
    for (const byte of randomBytes(length * 2))
      if (byte < LETTERS.length * 9 && out.length < length) out += LETTERS[byte % LETTERS.length];
  return out;
}

/** Random letters that hold no blocked abbreviation or number (usernames/blocklist.ts). */
function cleanLetters(length: number): string {
  let out = randomLetters(length);
  for (let i = 0; i < 20 && checkUsername(out) !== null; i++) out = randomLetters(length);
  return out;
}

const newRef = (): string => cleanLetters(6).toLowerCase();

/** The day picks are about now: tomorrow from 3:30 PM, else today. */
function dayNow(zone: string, now: number): string {
  const { date, minutes } = localClock(now, zone);
  return minutes >= PICKS_FROM ? addDays(date, 1) : date;
}

/** Whether a pick for `day` is taken now. */
function isOpen(day: string, zone: string, now: number): boolean {
  const { date, minutes } = localClock(now, zone);
  return day === addDays(date, 1) && minutes >= PICKS_FROM && minutes < PICKS_TO;
}

/** Whether everyone may see the sides for `day`: from 9 PM the evening before. */
function isTold(day: string, zone: string, now: number): boolean {
  const { date, minutes } = localClock(now, zone);
  return day <= date || (day === addDays(date, 1) && minutes >= PICKS_TO);
}

/**
 * The group as one person may see it for `day`: the only place a side is put in an answer.
 * Another's side is there only for the day asked about, and only when the asker looked that day
 * or it is 9 PM the evening before in the group's zone.
 */
export function groupFor(seat: Seat, day: string, now: number): Record<string, unknown> {
  const { group, me, all } = seat;
  const looked = me.day === day && me.looked !== 0;
  const shown = looked || isTold(day, group.zone, now);
  const person = (m: MemberRow): Record<string, unknown> => {
    const picked = m.day === day && m.side !== null;
    return {
      ref: m.ref,
      name: m.name,
      color: m.color,
      picked,
      side: picked && (m === me || shown) ? m.side : null,
      streak: m.streak,
      right: m.right_picks,
      told: m.told_picks,
      flakes: m.flakes,
      fresh: picked,
    };
  };
  return {
    zone: group.zone,
    keeper: group.keeper === me.ref,
    day,
    open: isOpen(day, group.zone, now),
    looked,
    picked: all.filter((m) => m.day === day && m.side !== null).length,
    me: person(me),
    others: all.filter((m) => m !== me).map(person),
  };
}

function answer(seat: Seat, now: number, day = dayNow(seat.group.zone, now)): Response {
  return json(200, { group: groupFor(seat, day, now) });
}

/** The SHA-256 of the request's key; a request with none is refused. */
async function keyHashOf(request: Request): Promise<string> {
  const match = BEARER.exec(request.headers.get('Authorization') ?? '');
  if (match === null) throw new HttpError(401, 'bad_key');
  return tokenHash(match[1]!);
}

/** The key's seat with everyone in its group, in one query of at most GROUP_SIZE rows; or null. */
async function seatOf(env: Env, keyHash: string): Promise<Seat | null> {
  const { results } = await env.DB.prepare(
    `SELECT g.id AS g_id, g.zone AS g_zone, g.keeper AS g_keeper,
            m.key_hash, m.ref, m.name, m.color, m.day, m.side, m.looked, m.streak,
            m.right_picks, m.told_picks, m.flakes, m.seen_on, m.joined_at
       FROM friend_members me
       JOIN friend_groups g ON g.id = me.group_id
       JOIN friend_members m ON m.group_id = me.group_id
      WHERE me.key_hash = ?1`,
  )
    .bind(keyHash)
    .all<MemberRow & { g_id: string; g_zone: string; g_keeper: string; joined_at: number }>();
  const me = results.find((m) => m.key_hash === keyHash);
  if (me === undefined) return null;
  results.sort((a, b) => a.joined_at - b.joined_at || (a.ref < b.ref ? -1 : 1));
  return { group: { id: me.g_id, zone: me.g_zone, keeper: me.g_keeper }, me, all: results };
}

async function requireSeat(env: Env, request: Request): Promise<Seat> {
  const seat = await seatOf(env, await keyHashOf(request));
  if (seat === null) throw new HttpError(404, 'no_group');
  return seat;
}

function whole(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
    ? value
    : null;
}

function nameAndColor(
  body: Record<string, unknown>,
  code: string,
): { name: number; color: number } {
  const name = whole(body.name, NAMES - 1);
  const color = whole(body.color, COLORS - 1);
  if (name === null || color === null) throw new HttpError(400, code);
  return { name, color };
}

/** A fresh code for a group in `zone`: the letters, their hash, and when it ends. */
async function codeFor(
  zone: string,
  now: number,
): Promise<{ code: string; hash: string; until: string; ends: number }> {
  const code = cleanLetters(12);
  const until = addDays(dayNow(zone, now), CODE_DAYS);
  return { code, hash: await tokenHash(code), until, ends: endOfDay(until, zone) };
}

/** One more person in all, only if the seat ?1 with the new ref ?2 was just taken. */
function countSeat(env: Env, keyHash: string, ref: string): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO counters (name, value)
       SELECT 'friends', 1 WHERE EXISTS (SELECT 1 FROM friend_members WHERE key_hash = ?1 AND ref = ?2)
     ON CONFLICT (name) DO UPDATE SET value = value + 1`,
  ).bind(keyHash, ref);
}

const ROOM_FOR_ALL = `COALESCE((SELECT value FROM counters WHERE name = 'friends'), 0) < ${MAX_PEOPLE}`;

/**
 * The statements that take one person out of a group, to run in one batch: their row, their
 * keeper's place (to whoever joined first of those left), and the group with its last person.
 */
async function takeOut(env: Env, group: string, who: MemberRow): Promise<D1PreparedStatement[]> {
  return [
    env.DB.prepare(
      `UPDATE counters SET value = MAX(value - 1, 0) WHERE name = 'friends'
          AND EXISTS (SELECT 1 FROM friend_members WHERE key_hash = ?1 AND group_id = ?2)`,
    ).bind(who.key_hash, group),
    env.DB.prepare('DELETE FROM friend_members WHERE key_hash = ?1 AND group_id = ?2').bind(
      who.key_hash,
      group,
    ),
    env.DB.prepare(
      `UPDATE friend_groups SET keeper = (SELECT ref FROM friend_members WHERE group_id = ?1
                                           ORDER BY joined_at, ref LIMIT 1)
        WHERE id = ?1 AND keeper = ?2 AND EXISTS (SELECT 1 FROM friend_members WHERE group_id = ?1)`,
    ).bind(group, who.ref),
    env.DB.prepare(
      `DELETE FROM friend_groups
        WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM friend_members WHERE group_id = ?1)`,
    ).bind(group),
    env.DB.prepare('DELETE FROM rate_limits WHERE bucket = ?1').bind(
      await bucket('friend-code', who.key_hash),
    ),
  ];
}

/**
 * POST /v1/friends: a new group with its maker as keeper, and its first invite code. A maker who
 * is still alone in a group (its answer never reached the phone) gets the new one in its place.
 */
export async function makeGroup(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const body = await readBody(request);
  const zone = v.oneOf(ZONES, body.zone);
  if (zone === null) throw new HttpError(400, 'bad_group');
  const { name, color } = nameAndColor(body, 'bad_group');
  const keyHash = await keyHashOf(request);
  const from = await bucket('friend-new', clientOf(clientIp(request)));
  await slowDown(env, from, GROUPS_PER_HOUR, HOUR_MS, now);
  const held = await seatOf(env, keyHash);
  if (held !== null) {
    if (held.all.length > 1) throw new HttpError(409, 'in_group');
    await env.DB.batch(await takeOut(env, held.group.id, held.me));
  }
  const id = b64url(randomBytes(16));
  const ref = newRef();
  const { code, hash, until, ends } = await codeFor(zone, now);
  const written = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO friend_groups (id, code_hash, code_until, zone, keeper, made_on)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
        WHERE ${ROOM_FOR_ALL} AND NOT EXISTS (SELECT 1 FROM friend_members WHERE key_hash = ?7)`,
    ).bind(id, hash, ends, zone, ref, localClock(now, zone).date, keyHash),
    env.DB.prepare(
      `INSERT INTO friend_members (key_hash, group_id, ref, name, color, seen_on, joined_at)
       SELECT ?1, id, ?3, ?4, ?5, ?6, ?7 FROM friend_groups WHERE id = ?2`,
    ).bind(keyHash, id, ref, name, color, utcDay(now), now),
    countSeat(env, keyHash, ref),
  ]);
  if ((written[0]!.meta.changes ?? 0) === 0) {
    if ((await seatOf(env, keyHash)) !== null) throw new HttpError(409, 'in_group');
    throw new HttpError(503, 'full_house');
  }
  const seat = await seatOf(env, keyHash);
  if (seat === null) throw new HttpError(404, 'no_group');
  return json(201, { code, until, group: groupFor(seat, dayNow(zone, now), now) });
}

/** Three names nobody in the group has. */
async function freeNames(env: Env, group: string): Promise<number[]> {
  const { results } = await env.DB.prepare('SELECT name FROM friend_members WHERE group_id = ?1')
    .bind(group)
    .all<{ name: number }>();
  const taken = new Set(results.map((m) => m.name));
  const free: number[] = [];
  while (free.length < 3) {
    const [high = 0, low = 0] = randomBytes(2);
    const name = (high * 256 + low) % NAMES;
    if (taken.has(name)) continue;
    taken.add(name);
    free.push(name);
  }
  return free;
}

/**
 * POST /v1/friends/join: takes a seat with an invite code. The seat is one statement that checks
 * everything as it writes, so ten people joining at once are ten and never eleven. Only wrong
 * codes are counted; past the limit a right one is refused too, and nothing refused is written.
 */
export async function join(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const body = await readBody(request);
  const { name, color } = nameAndColor(body, 'bad_join');
  const keyHash = await keyHashOf(request);
  const code = typeof body.code === 'string' ? body.code.toUpperCase() : '';
  if (!CODE.test(code)) throw new HttpError(404, 'no_code');
  const client = clientOf(clientIp(request));
  const wrong = await bucket('friend-wrong', client);
  const over = await env.DB.prepare(
    'SELECT window_start FROM rate_limits WHERE bucket = ?1 AND count >= ?2 AND window_start > ?3',
  )
    .bind(wrong, WRONG_CODES, now - WRONG_WINDOW)
    .first<{ window_start: number }>();
  if (over !== null)
    throw new HttpError(429, 'slow_down', {
      retry_after: Math.max(1, Math.ceil((over.window_start + WRONG_WINDOW - now) / 1000)),
    });
  const hash = await tokenHash(code);
  const ref = newRef();
  // The second time only says why the seat could not be taken.
  for (let tries = 0; tries < 2; tries++) {
    const found = await env.DB.prepare(
      `SELECT g.id,
              (SELECT COUNT(*) FROM friend_members WHERE group_id = g.id) AS people,
              EXISTS (SELECT 1 FROM friend_members WHERE group_id = g.id AND name = ?4) AS named,
              EXISTS (SELECT 1 FROM friend_bars WHERE group_id = g.id AND key_hash = ?3) AS barred,
              (SELECT group_id FROM friend_members WHERE key_hash = ?3) AS mine,
              (SELECT value FROM counters WHERE name = 'friends') AS total
         FROM friend_groups g WHERE g.code_hash = ?1 AND g.code_until > ?2`,
    )
      .bind(hash, now, keyHash, name)
      .first<{
        id: string;
        people: number;
        named: number;
        barred: number;
        mine: string | null;
        total: number | null;
      }>();
    if (found === null) {
      await slowDown(env, wrong, WRONG_CODES, WRONG_WINDOW, now);
      throw new HttpError(404, 'no_code');
    }
    if (found.barred !== 0) throw new HttpError(403, 'removed');
    if (found.mine === found.id) {
      const seat = await seatOf(env, keyHash);
      if (seat !== null) return answer(seat, now);
    }
    if (found.mine !== null) throw new HttpError(409, 'in_group');
    if (found.people >= GROUP_SIZE) throw new HttpError(409, 'full');
    if (found.named !== 0)
      throw new HttpError(409, 'name_taken', { free: await freeNames(env, found.id) });
    if ((found.total ?? 0) >= MAX_PEOPLE) throw new HttpError(503, 'full_house');
    if (tries > 0) break;
    await slowDown(env, await bucket('friend-join', client), JOINS_PER_HOUR, HOUR_MS, now);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO friend_members (key_hash, group_id, ref, name, color, seen_on, joined_at)
         SELECT ?1, g.id, ?2, ?3, ?4, ?5, ?6 FROM friend_groups g
          WHERE g.code_hash = ?7 AND g.code_until > ?6
            AND (SELECT COUNT(*) FROM friend_members WHERE group_id = g.id) < ${GROUP_SIZE}
            AND NOT EXISTS (SELECT 1 FROM friend_bars WHERE group_id = g.id AND key_hash = ?1)
            AND ${ROOM_FOR_ALL}
         ON CONFLICT DO NOTHING`,
      ).bind(keyHash, ref, name, color, utcDay(now), now, hash),
      countSeat(env, keyHash, ref),
    ]);
  }
  throw new HttpError(409, 'full');
}

/** GET /v1/friends?day=: the group for that day (none asked: the day picks are about now). */
export async function getGroup(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const asked = new URL(request.url).searchParams.get('day');
  const day = asked === null ? undefined : calendarDate(asked);
  if (day === null) throw new HttpError(400, 'bad_day');
  const seat = await requireSeat(env, request);
  const today = utcDay(now);
  if (seat.me.seen_on !== today)
    await env.DB.prepare('UPDATE friend_members SET seen_on = ?2 WHERE key_hash = ?1')
      .bind(seat.me.key_hash, today)
      .run();
  return answer(seat, now, day);
}

/**
 * PUT /v1/friends/me: a pick for tomorrow and the counts the phone keeps, or the counts alone. The
 * pick already kept may be sent again at any time (its answer never reached the phone); another
 * one is taken only while picks are open and before the person looked, which the UPDATE checks
 * itself, so a look and a change sent together cannot both win. The time that counts is when the
 * whole request is here: one begun before 9 PM and finished after is late, and its answer still
 * shows no more than when it began.
 */
export async function putPick(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const started = Date.now();
  const body = await readBody(request);
  const bad = new HttpError(400, 'bad_pick');
  const day = body.day === undefined ? null : calendarDate(body.day);
  const side = body.side === undefined ? null : v.oneOf(SIDES, body.side);
  if ((body.day !== undefined && day === null) || (body.side !== undefined && side === null))
    throw bad;
  if ((day === null) !== (side === null)) throw bad;
  const counts: Partial<MemberRow> = {};
  for (const [field, column, max] of [
    ['streak', 'streak', COUNT_MAX],
    ['right', 'right_picks', COUNT_MAX],
    ['told', 'told_picks', COUNT_MAX],
    ['flakes', 'flakes', FLAKES_MAX],
  ] as const) {
    if (body[field] === undefined) continue;
    const value = whole(body[field], max);
    if (value === null) throw bad;
    counts[column] = value;
  }
  const seat = await requireSeat(env, request);
  const { me, group } = seat;
  const arrived = now + (Date.now() - started);
  const newPick = day !== null && !(me.day === day && me.side === side);
  if (newPick) {
    if (!isOpen(day, group.zone, arrived)) throw new HttpError(409, 'closed_now');
    if (me.day === day && me.looked !== 0) throw new HttpError(409, 'looked');
  }
  const next: MemberRow = { ...me, ...counts, seen_on: utcDay(now) };
  if (newPick) Object.assign(next, { day, side, looked: me.day === day ? me.looked : 0 });
  const columns = (
    ['day', 'side', 'streak', 'right_picks', 'told_picks', 'flakes', 'seen_on'] as const
  ).filter((column) => next[column] !== me[column]);
  if (columns.length > 0) {
    const from = await bucket('friend-changes', clientOf(clientIp(request)));
    await countSomeToday(env, from, CHANGES_FROM_ONE, now);
    const sets = columns.map((column, i) => `${column} = ?${i + 5}`);
    // From the row as it is when written: a look for this day stays, one for another day does not.
    if (newPick) sets.push('looked = looked * (day IS ?2)');
    const written = await env.DB.prepare(
      `UPDATE friend_members SET ${sets.join(', ')}
        WHERE key_hash = ?1 AND group_id = ?4
          AND (?2 IS NULL OR NOT (day IS ?2 AND looked != 0 AND side IS NOT ?3))`,
    )
      .bind(
        me.key_hash,
        newPick ? day : null,
        side,
        group.id,
        ...columns.map((column) => next[column]),
      )
      .run();
    if ((written.meta.changes ?? 0) === 0) {
      if ((await seatOf(env, me.key_hash)) === null) throw new HttpError(404, 'no_group');
      throw new HttpError(409, 'looked');
    }
  }
  const after: Seat = { group, me: next, all: seat.all.map((m) => (m === me ? next : m)) };
  return answer(after, now, day ?? undefined);
}

/**
 * POST /v1/friends/look {day}: shows the others' picks for a day the person has picked for, and
 * from then on their own pick for it stays. The look is written before the group is read.
 */
export async function look(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const day = calendarDate((await readBody(request)).day);
  if (day === null) throw new HttpError(400, 'bad_day');
  const keyHash = await keyHashOf(request);
  await env.DB.prepare(
    `UPDATE friend_members SET looked = 1, seen_on = ?3
      WHERE key_hash = ?1 AND day = ?2 AND side IS NOT NULL AND looked = 0`,
  )
    .bind(keyHash, day, utcDay(now))
    .run();
  const seat = await seatOf(env, keyHash);
  if (seat === null) throw new HttpError(404, 'no_group');
  if (seat.me.day !== day || seat.me.side === null) throw new HttpError(409, 'pick_first');
  return answer(seat, now, day);
}

/** POST /v1/friends/code: a new invite code, from anyone in the group; the one before it ends. */
export async function newCode(env: Env, request: Request, now: number): Promise<Response> {
  requireOn(env);
  const { me, group } = await requireSeat(env, request);
  await slowDown(env, await bucket('friend-code', me.key_hash), CODES_PER_DAY, DAY_MS, now);
  const { code, hash, until, ends } = await codeFor(group.zone, now);
  const written = await env.DB.prepare(
    `UPDATE friend_groups SET code_hash = ?2, code_until = ?3 WHERE id = ?1
        AND EXISTS (SELECT 1 FROM friend_members WHERE key_hash = ?4 AND group_id = ?1)`,
  )
    .bind(group.id, hash, ends, me.key_hash)
    .run();
  if ((written.meta.changes ?? 0) === 0) throw new HttpError(404, 'no_group');
  return json(200, { code, until });
}

/** DELETE /v1/friends/me: leaves the group; nothing of the person stays. Works switched off too. */
export async function leave(env: Env, request: Request, _now: number): Promise<Response> {
  const { me, group } = await requireSeat(env, request);
  await env.DB.batch(await takeOut(env, group.id, me));
  return json(204, null);
}

/**
 * DELETE /v1/friends/members/<ref>: the keeper removes someone, whose key cannot join this group
 * again. The invite code ends too: a new key with the old link would be a way back in.
 */
export async function removeMember(
  env: Env,
  request: Request,
  now: number,
  ref: string,
): Promise<Response> {
  const seat = await requireSeat(env, request);
  const { me, group } = seat;
  if (group.keeper !== me.ref) throw new HttpError(403, 'not_keeper');
  const who = seat.all.find((m) => m.ref === ref);
  if (who === undefined || who === me) throw new HttpError(404, 'no_member');
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO friend_bars (group_id, key_hash)
       SELECT group_id, key_hash FROM friend_members WHERE group_id = ?1 AND ref = ?2
       ON CONFLICT DO NOTHING`,
    ).bind(group.id, ref),
    env.DB.prepare(
      'UPDATE friend_groups SET code_hash = NULL, code_until = NULL WHERE id = ?1',
    ).bind(group.id),
    ...(await takeOut(env, group.id, who)),
  ]);
  return answer({ group, me, all: seat.all.filter((m) => m !== who) }, now);
}

/**
 * DELETE /v1/admin/friends/<ref>: what the admin does with a report. Removes that person as a
 * keeper would, or with {"group": true} their whole group. In the audit log by the ref alone.
 */
export async function adminDelete(
  env: Env,
  request: Request,
  now: number,
  ref: string,
): Promise<Response> {
  const { user: admin } = await requireAdmin(env, request, now);
  const body = request.headers.get('Content-Type') === null ? {} : await readBody(request);
  if (!REF.test(ref)) throw new HttpError(404, 'no_member');
  const { results } = await env.DB.prepare('SELECT key_hash FROM friend_members WHERE ref = ?1')
    .bind(ref)
    .all<{ key_hash: string }>();
  // A ref is one person's in a group, and almost surely in all; if not, nobody is guessed at.
  if (results.length > 1) throw new HttpError(409, 'two_match');
  const seat = results.length === 0 ? null : await seatOf(env, results[0]!.key_hash);
  if (seat === null) throw new HttpError(404, 'no_member');
  const { group, me, all } = seat;
  if (body.group === true) {
    const buckets = await Promise.all(all.map((m) => bucket('friend-code', m.key_hash)));
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE counters SET value = MAX(value - (SELECT COUNT(*) FROM friend_members WHERE group_id = ?1), 0)
          WHERE name = 'friends'`,
      ).bind(group.id),
      env.DB.prepare('DELETE FROM friend_groups WHERE id = ?1').bind(group.id),
      env.DB.prepare(
        'DELETE FROM rate_limits WHERE bucket IN (SELECT value FROM json_each(?1))',
      ).bind(JSON.stringify(buckets)),
    ]);
    await audit(env, now, admin, 'delete_friend_group', ref, { people: all.length });
  } else {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO friend_bars (group_id, key_hash) VALUES (?1, ?2) ON CONFLICT DO NOTHING`,
      ).bind(group.id, me.key_hash),
      env.DB.prepare(
        'UPDATE friend_groups SET code_hash = NULL, code_until = NULL WHERE id = ?1',
      ).bind(group.id),
      ...(await takeOut(env, group.id, me)),
    ]);
    await audit(env, now, admin, 'delete_friend', ref);
  }
  return json(200, { ok: true });
}

/** The newest June 30 that is not after `today` (both YYYY-MM-DD). */
export function schoolYearEnd(today: string): string {
  const year = Number(today.slice(0, 4));
  return today >= `${year}-06-30` ? `${year}-06-30` : `${year - 1}-06-30`;
}

/**
 * The daily run's part: every group from before the last June 30 (so a run missed that day is
 * made up on the next), people not seen for KEEP_DAYS, groups with nobody left, a keeper for each
 * group that lost its own, invite codes that ended, and the count set right.
 */
export function sweepFriends(env: Env, now: number): D1PreparedStatement[] {
  const today = utcDay(now);
  return [
    env.DB.prepare('DELETE FROM friend_groups WHERE made_on < ?1').bind(schoolYearEnd(today)),
    env.DB.prepare('DELETE FROM friend_members WHERE seen_on < ?1').bind(
      utcDay(now - KEEP_DAYS * DAY_MS),
    ),
    env.DB.prepare(
      'DELETE FROM friend_groups WHERE id NOT IN (SELECT group_id FROM friend_members)',
    ),
    env.DB.prepare(
      `UPDATE friend_groups SET keeper = (SELECT ref FROM friend_members m
                                           WHERE m.group_id = friend_groups.id
                                           ORDER BY m.joined_at, m.ref LIMIT 1)
        WHERE NOT EXISTS (SELECT 1 FROM friend_members m
                           WHERE m.group_id = friend_groups.id AND m.ref = friend_groups.keeper)`,
    ),
    env.DB.prepare(
      'UPDATE friend_groups SET code_hash = NULL, code_until = NULL WHERE code_until <= ?1',
    ).bind(now),
    env.DB.prepare(
      `INSERT INTO counters (name, value) SELECT 'friends', COUNT(*) FROM friend_members WHERE true
       ON CONFLICT (name) DO UPDATE SET value = excluded.value WHERE value != excluded.value`,
    ),
  ];
}

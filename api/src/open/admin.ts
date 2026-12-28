/**
 * What the admin sees of the Snowlight API: who has keys, how many calls they made and what is left
 * of the day for everyone, and a way to stop a key. Never what was asked for, and no key: only its
 * name and last four characters.
 */

import { audit } from '../account';
import { targetUser, who } from '../admin';
import { DAY_MS, requireAdmin, type UserRow } from '../auth';
import { HttpError, json, type Env } from '../http';
import { isoSeconds, utcDay } from '../util';
import { isOwner, monthBefore, monthOf, usedNow, type Usage } from './count';
import { ASKS_A_DAY, CHANGES_A_DAY, FINDS_A_DAY, MAX_ACCOUNTS, planOf } from './plans';

const PAGE_SIZE = 50;
/** Days of everyone's use that are shown, today with them. */
const DAYS = 31;

interface AccountRow extends Usage, Pick<UserRow, 'role' | 'login'> {
  user_id: string;
  username: string | null;
  join_number: number | null;
  used_1: number;
  used_2: number;
  last_month: number;
}
interface KeyRow {
  user_id: string;
  slot: number;
  name: string;
  hint: string;
  stopped: number;
  made_at: number;
}
interface DayRow {
  day: string;
  asks: number;
  finds: number;
  changes: number;
}

/** GET /open/v1/admin/use?page=1: the accounts with keys, the most calls this month first. */
export async function everyonesUse(env: Env, request: Request, now: number): Promise<Response> {
  await requireAdmin(env, request, now);
  const page = Math.max(
    1,
    Math.min(1_000, Number.parseInt(new URL(request.url).searchParams.get('page') ?? '1', 10) || 1),
  );
  const month = monthOf(now);
  const today = utcDay(now);
  const listed = `SELECT a.*, u.username, u.join_number, u.role, u.login FROM open_accounts a JOIN users u ON u.id = a.user_id
    ORDER BY CASE WHEN a.month >= ?1 THEN a.used ELSE 0 END DESC, a.made_at DESC, a.user_id LIMIT ?2 OFFSET ?3`;
  const place = [month, PAGE_SIZE, (page - 1) * PAGE_SIZE] as const;
  const [accounts, keys, days, total] = await env.DB.batch([
    env.DB.prepare(listed).bind(...place),
    env.DB.prepare(
      `SELECT k.user_id, k.slot, k.name, k.hint, k.stopped, k.made_at
         FROM (${listed}) a JOIN open_keys k ON k.user_id = a.user_id ORDER BY k.slot`,
    ).bind(...place),
    env.DB.prepare('SELECT * FROM open_days WHERE day > ?1 ORDER BY day DESC').bind(
      utcDay(now - DAYS * DAY_MS),
    ),
    env.DB.prepare('SELECT COUNT(*) AS n FROM open_accounts'),
  ]);
  const dayRows = days!.results as unknown as DayRow[];
  const { asks, finds, changes } = dayRows.find(({ day }) => day === today) ?? {
    asks: 0,
    finds: 0,
    changes: 0,
  };
  const allKeys = keys!.results as unknown as KeyRow[];
  return json(200, {
    today: {
      asks: { used: asks, limit: ASKS_A_DAY },
      finds: { used: finds, limit: FINDS_A_DAY },
      changes: { used: changes, limit: CHANGES_A_DAY },
    },
    accounts: (total!.results[0] as { n: number }).n,
    max_accounts: MAX_ACCOUNTS,
    days: dayRows,
    list: (accounts!.results as unknown as AccountRow[]).map((row) => {
      const held = usedNow(row, now);
      const turned = row.month >= month;
      const plan = planOf(row.plan, isOwner(env, row));
      // The admin's own account has no limit, and what it asks is not counted.
      const counted = <T>(value: T): T | null => (plan.calls === null ? null : value);
      return {
        user_id: row.user_id,
        username: row.username,
        join_number: row.join_number,
        plan: plan.name,
        used: counted(held.used),
        limit: plan.calls,
        last_month: counted(
          turned ? row.last_month : row.month === monthBefore(month) ? row.used : 0,
        ),
        finds_today: counted(held.finds),
        keys: allKeys
          .filter((key) => key.user_id === row.user_id)
          .map((key) => ({
            slot: key.slot,
            name: key.name,
            hint: key.hint,
            made_at: isoSeconds(key.made_at),
            used: counted(!turned ? 0 : key.slot === 1 ? row.used_1 : row.used_2),
            stopped: key.stopped !== 0,
          })),
      };
    }),
    page,
    page_size: PAGE_SIZE,
  });
}

/** POST /open/v1/admin/keys/<user id>/<slot>/stop and /start: works on the key's next call. */
export async function setStopped(
  env: Env,
  request: Request,
  now: number,
  which: string,
  stopped: boolean,
): Promise<Response> {
  const { user: admin } = await requireAdmin(env, request, now);
  const [id = '', slot = ''] = which.split('/');
  const target = await targetUser(env, id);
  const { meta } = await env.DB.prepare(
    'UPDATE open_keys SET stopped = ?3 WHERE user_id = ?1 AND slot = ?2',
  )
    .bind(id, Number(slot), stopped ? 1 : 0)
    .run();
  if ((meta.changes ?? 0) === 0) throw new HttpError(404, 'not_found');
  await audit(env, now, admin, stopped ? 'stop_api_key' : 'start_api_key', id, who(target));
  return json(200, { ok: true });
}

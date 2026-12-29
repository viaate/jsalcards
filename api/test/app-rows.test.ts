/**
 * What each route of phones and friends costs in D1 rows with both full: 5,000 phones with two
 * schools each, and 3,000 people in groups of ten. The free plan gives the whole site 5 million
 * rows read and 100,000 written a day, so a route that starts to read a table shows here.
 * ROWS=show prints what each one read and wrote.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, it } from 'node:test';
import { MAX_ADMIN_TERMS } from '../src/usernames/check.ts';
import { startApi, type Api } from './harness.ts';

const NOW = Date.parse('2027-01-11T17:00:00-05:00');
const DAY_MS = 86_400_000;
const DAY = '2027-01-12';
const hash = (text: string) => createHash('sha256').update(text).digest('base64url');
const key = (n: number) => String(n).padStart(43, 'k');
const id = (n: number) => String(n).padStart(22, 'p');
const token = (n: number) => String(n).padStart(64, '0');

let api: Api;
before(async () => {
  api = await startApi({ PHONES: 'on', FRIENDS: 'on' }, { clock: true });
  const n = `WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ?1)`;
  await api.sql(
    `${n} INSERT INTO phones (id, secret_hash, token, env, schools, status, chance, threshold, night_before,
       night_time, quiet_from, quiet_to, card, created_on, seen_on)
     SELECT substr('pppppppppppppppppppppp' || i, -22), '${hash(key(1))}', printf('%064d', i), 'production',
       '[{"id":"130000000001","name":"Lincoln High"},{"id":"130000000002","name":"Maple Grove Middle"}]',
       1, 1, 50, 0, '20:00', '22:00', '05:00', 0, '2027-01-04', '2027-01-04' FROM n`,
    4998,
  );
  await api.sql(
    `INSERT INTO phone_schools SELECT s.value, p.id FROM phones p, json_each('["130000000001","130000000002"]') s`,
  );
  await api.sql(
    `${n} INSERT INTO friend_groups SELECT 'g' || i, 'h' || i, ${NOW + 7 * DAY_MS}, 'America/New_York', 'r0', '2027-01-04' FROM n`,
    299,
  );
  await api.sql(
    `${n} INSERT INTO friend_members SELECT 'm' || i, 'g' || (i / 10), 'r' || (i % 10), 'Name ' || (i % 10),
       'name' || (i % 10), 0, '2027-01-11', 'open', 0, 1, 1, 1, 1, '2027-01-04', i FROM n`,
    2988,
  );
  // Three people whose keys the test holds, each in a group of ten.
  for (const [i, k] of [10, 21, 32].entries())
    await api.sql(
      'UPDATE friend_members SET key_hash = ?1 WHERE key_hash = ?2',
      hash(key(i)),
      `m${k}`,
    );
  // As many words of the admin's as there can be: each name that is judged reads them all.
  for (const kind of ['substring', 'token', 'allow', 'raw'])
    await api.sql(
      `${n} INSERT INTO moderation_terms (term, kind, added_at) SELECT '${kind}' || i, '${kind}', 0 FROM n`,
      MAX_ADMIN_TERMS - 1,
    );
  await api.sql("INSERT INTO counters (name, value) VALUES ('phones', 4999), ('friends', 2989)");
});
after(() => api.close());

it('stays within a few rows a request with 5,000 phones and 3,000 friends', async () => {
  const table: Record<string, { read: number; written: number; queries: number }> = {};
  let ip = 0;
  async function cost(
    name: string,
    most: [read: number, written: number],
    method: string,
    path: string,
    o: { token?: string; send?: unknown; at?: number; status?: number } = {},
  ) {
    const r = await api.call(method, path, {
      token: o.token,
      body: o.send,
      origin: null,
      ip: `10.6.0.${++ip}`,
      headers: { 'X-Test-Now': String(o.at ?? NOW) },
    });
    assert.equal(r.status, o.status ?? 200, `${name}: ${JSON.stringify(r.body)}`);
    const [read, written] = r.headers.get('X-Test-Rows')!.split(',').map(Number) as [
      number,
      number,
    ];
    table[name] = { read, written, queries: Number(r.headers.get('X-Test-Calls')) };
    if (process.env.ROWS !== 'show') {
      assert.ok(read <= most[0], `${name} reads ${read}, at most ${most[0]}`);
      assert.ok(written <= most[1], `${name} writes ${written}, at most ${most[1]}`);
    }
    return r.body;
  }
  const phone = (n: number, more: Record<string, unknown> = {}) => ({
    token: token(n),
    env: 'production',
    schools: [
      { id: '130000000001', name: 'Lincoln High' },
      { id: '130000000002', name: 'Maple Grove Middle' },
    ],
    settings: {
      status: true,
      chance: true,
      threshold: 50,
      night_before: false,
      night_time: '20:00',
      quiet_from: '22:00',
      quiet_to: '05:00',
    },
    card: { on: false, start_token: null },
    ...more,
  });
  const mine = (n: number) => `${id(n)}.${key(1)}`;
  const P = '/v1/phones';
  await cost('POST phones, new', [12, 12], 'POST', P, { send: phone(20_000), status: 201 });
  await cost('POST phones, refused: full', [3, 2], 'POST', P, { send: phone(20_001), status: 503 });
  await cost('POST phones, same token again', [18, 14], 'POST', P, { send: phone(5), status: 201 });
  await cost('PUT phones, still here', [2, 1], 'PUT', `${P}/me`, {
    token: mine(6),
    send: phone(6),
  });
  await cost('PUT phones, still here again', [1, 0], 'PUT', `${P}/me`, {
    token: mine(6),
    send: phone(6),
  });
  await cost('PUT phones, a choice', [6, 4], 'PUT', `${P}/me`, {
    token: mine(7),
    send: phone(7, { card: { on: true, start_token: null } }),
  });
  await cost('PUT phones, another school', [18, 7], 'PUT', `${P}/me`, {
    token: mine(8),
    send: phone(8, {
      schools: [
        { id: '130000000001', name: 'Lincoln High' },
        { id: '130000000003', name: 'Hill' },
      ],
    }),
  });
  await cost('PUT phones, a new token', [7, 5], 'PUT', `${P}/me`, {
    token: mine(9),
    send: phone(20_002),
  });
  await cost('DELETE phones', [14, 4], 'DELETE', `${P}/me`, { token: mine(10), status: 204 });
  await cost('PUT phones, wrong key', [1, 0], 'PUT', `${P}/me`, {
    token: `${id(11)}.${key(2)}`,
    send: phone(11),
    status: 404,
  });

  const F = '/v1/friends';
  const [a, b, c, d] = [key(0), key(1), key(2), key(9)] as [string, string, string, string];
  const pick = { day: DAY, side: 'closed', streak: 2, right: 2, told: 2, flakes: 2 };
  await cost('GET friends, first of the day', [16, 1], 'GET', `${F}?day=${DAY}`, { token: a });
  await cost('GET friends', [15, 0], 'GET', `${F}?day=${DAY}`, { token: a });
  await cost('PUT friends, a pick, counted', [17, 3], 'PUT', `${F}/me`, {
    token: a,
    send: { ...pick, side: 'open' },
  });
  await cost('PUT friends, a pick', [17, 1], 'PUT', `${F}/me`, {
    token: a,
    send: pick,
    at: NOW + 1,
  });
  await cost('PUT friends, nothing new', [15, 0], 'PUT', `${F}/me`, { token: a, send: pick });
  await cost('POST look', [16, 1], 'POST', `${F}/look`, { token: a, send: { day: DAY } });
  const { code } = await cost('POST code', [20, 4], 'POST', `${F}/code`, { token: a });
  await cost('POST friends', [212, 10], 'POST', F, {
    token: d,
    send: { zone: 'America/New_York', name: 'Zoë', color: 1 },
    status: 201,
  });
  await cost('POST join, wrong code', [3, 2], 'POST', `${F}/join`, {
    token: key(8),
    send: { code: '222222222222', name: 'Zoë', color: 1 },
    status: 404,
  });
  await cost('POST join, full', [20, 0], 'POST', `${F}/join`, {
    token: key(8),
    send: { code, name: 'Zoë', color: 1 },
    status: 409,
  });
  await cost('DELETE me', [25, 2], 'DELETE', `${F}/me`, { token: b, status: 204 });
  await cost('DELETE me, the keeper alone', [12, 3], 'DELETE', `${F}/me`, {
    token: d,
    status: 204,
  });
  await api.sql("UPDATE friend_groups SET keeper = 'r2' WHERE id = 'g3'");
  await cost('DELETE member', [28, 6], 'DELETE', `${F}/members/r4`, { token: c });
  const open = (await cost('POST code again', [20, 4], 'POST', `${F}/code`, { token: c })).code;
  await cost('POST join', [265, 7], 'POST', `${F}/join`, {
    token: key(8),
    send: { code: open, name: 'Zoë', color: 1 },
  });
  await cost('PUT name', [220, 6], 'PUT', `${F}/name`, { token: key(8), send: { name: 'Sam' } });
  await cost('PUT name, the same', [15, 0], 'PUT', `${F}/name`, {
    token: key(8),
    send: { name: 'Sam' },
  });
  await cost('PUT name, taken', [230, 2], 'PUT', `${F}/name`, {
    token: key(8),
    send: { name: 'Name 2' },
    status: 409,
  });
  await cost('PUT name, refused', [220, 2], 'PUT', `${F}/name`, {
    token: key(8),
    send: { name: 'Snowlight' },
    status: 400,
  });
  await cost('GET friends, unknown key', [1, 0], 'GET', F, { token: key(7), status: 404 });
  await cost('the daily run', [35_000, 20], 'POST', '/test/daily', { at: NOW + DAY_MS });
  if (process.env.ROWS === 'show') console.table(table);
});

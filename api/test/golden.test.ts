/**
 * The answers the app and the server agree on: friends-golden.json and phones-golden.json hold one
 * named example of every answer, written from the real routes. The app's own tests read copies.
 *
 * After a change that is meant, write them again:
 *   GOLDEN=write node --test test/golden.test.ts
 * Without GOLDEN the tests fail when a file is not what the routes answer.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { startApi, type Api } from './harness.ts';

const WRITE = process.env.GOLDEN === 'write';
/** 5 PM in New York on Monday, Jan 11, 2027. */
const NOW = Date.parse('2027-01-11T17:00:00-05:00');
const NINE = Date.parse('2027-01-11T21:00:00-05:00');
const DAY = '2027-01-12';
/** A code no group has. */
const WRONG = '222222222222';

interface Example {
  method: string;
  path: string;
  send: unknown;
  status: number;
  answer: unknown;
}

let api: Api;
before(async () => {
  api = await startApi({ PHONES: 'on', FRIENDS: 'on' }, { clock: true });
});
after(() => api.close());

const keyOf = (n: number) => Buffer.alloc(32, n).toString('base64url');

/** Random parts of an answer, each written as one fixed value, the same one every time it comes up. */
function steady() {
  const REFS = [
    'q7x2kd',
    'm4tb9w',
    'h8rn3c',
    'v5dj6p',
    'z2gk7s',
    'w9fc4x',
    'b3sp8t',
    'n6vh2r',
    'k5wz9m',
    't7cq3g',
    'd4xj8b',
    'r2pf6v',
  ];
  const refs = new Map<string, string>();
  const codes = new Map<string, string>();
  const CODES = ['K7QM2XWD9FTR', 'P4HB8NZT3CVG', 'X9DR5JKW2MSF', 'T6WC4RNB9QHZ'];
  const held = (map: Map<string, string>, list: string[], value: string) => {
    if (!map.has(value))
      map.set(value, list[map.size] ?? assert.fail('more examples than fixed values'));
    return map.get(value)!;
  };
  const clean = (value: unknown, field = ''): unknown => {
    if (Array.isArray(value))
      return field === 'free'
        ? ['Wintry Eagle', 'Lucky Penguin', 'Helpful Mitten']
        : value.map((v) => clean(v));
    if (typeof value === 'object' && value !== null)
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v, k)]));
    if (field === 'ref') return held(refs, REFS, value as string);
    if (field === 'code' && value !== WRONG && /^[2-9B-Z]{12}$/.test(String(value)))
      return held(codes, CODES, value as string);
    if (field === 'id' && /^[\w-]{22}$/.test(String(value))) return 'Zk3vQ8sT1nYb6RwXe0LmPg';
    if (field === 'secret') return 'u2Jf9KcVx7Ha4TqLz0WmBn5RsYd8GpEo1Ni6XbQv3Mk';
    return value;
  };
  return {
    clean,
    path: (p: string) => p.replace(/members\/(\w+)$/, (_, r) => `members/${held(refs, REFS, r)}`),
  };
}

function recorder() {
  const examples: Record<string, Example> = {};
  const { clean, path: cleanPath } = steady();
  let address = 0;
  async function ask(
    name: string | null,
    method: string,
    path: string,
    o: { key?: string; send?: unknown; at?: number; ip?: string } = {},
  ) {
    const r = await api.call(method, path, {
      token: o.key,
      body: o.send,
      origin: null,
      ip: o.ip ?? `10.7.0.${++address}`,
      headers: { 'X-Test-Now': String(o.at ?? NOW) },
    });
    if (name !== null) {
      assert.ok(!(name in examples), name);
      examples[name] = {
        method,
        path: cleanPath(path),
        send: o.send === undefined ? null : clean(o.send),
        status: r.status,
        answer: clean(r.body),
      };
    } else assert.ok(r.status < 300, `${method} ${path}: ${JSON.stringify(r.body)}`);
    return r.body;
  }
  return { examples, ask };
}

function compare(file: string, examples: Record<string, Example>) {
  const url = new URL(file, import.meta.url);
  const text = `${JSON.stringify(examples, null, 2)}\n`;
  if (WRITE) writeFileSync(url, text);
  assert.equal(
    text,
    readFileSync(url, 'utf8'),
    `${file} is stale: GOLDEN=write node --test test/golden.test.ts`,
  );
}

describe('the examples the app’s tests read', () => {
  it('friends-golden.json is what the friends routes answer', async () => {
    const { examples, ask } = recorder();
    const F = '/v1/friends';
    const [a, b, c, d] = [keyOf(1), keyOf(2), keyOf(3), keyOf(4)] as [
      string,
      string,
      string,
      string,
    ];
    const zone = 'America/New_York';
    const ROBIN = 'Happy Robin';
    const get = `${F}?day=${DAY}`;
    const counts = { streak: 6, right: 41, told: 60, flakes: 1240 };
    const pick = (side: string, more = counts) => ({ day: DAY, side, ...more });

    const { code } = await ask('make', 'POST', F, {
      key: a,
      send: { zone, name: ROBIN, color: 2 },
    });
    await ask('make_name_length', 'POST', F, { key: b, send: { zone, name: 'J.', color: 2 } });
    await ask('make_bad', 'POST', F, { key: a, send: { zone: 'Nowhere', name: ROBIN, color: 2 } });
    await ask('no_key', 'GET', get);
    await ask('no_group', 'GET', get, { key: b });
    await ask('join_no_code', 'POST', `${F}/join`, {
      key: b,
      send: { code: WRONG, name: 'Frosty Eagle', color: 5 },
    });
    await ask('join_name_chars', 'POST', `${F}/join`, {
      key: b,
      send: { code, name: 'Zoë \u{1f98a}', color: 5 },
    });
    // A reserved word, refused as a bad one is.
    await ask('join_name_blocked', 'POST', `${F}/join`, {
      key: b,
      send: { code, name: 'Snowlight Staff', color: 5 },
    });
    await ask('join_name_taken', 'POST', `${F}/join`, {
      key: b,
      send: { code, name: ROBIN, color: 5 },
    });
    await ask('join_bad', 'POST', `${F}/join`, { key: b, send: { code, name: 7, color: 5 } });
    const joined = await ask('join', 'POST', `${F}/join`, {
      key: b,
      send: { code, name: '  Zoë   B. ', color: 5 },
      at: NOW + 1000,
    });
    await ask(null, 'POST', `${F}/join`, {
      key: c,
      send: { code, name: 'Wise Cardinal', color: 0 },
      at: NOW + 2000,
    });
    await ask('make_in_group', 'POST', F, { key: a, send: { zone, name: ROBIN, color: 2 } });

    await ask('nobody_picked', 'GET', get, { key: a });
    await ask('name_bad', 'PUT', `${F}/name`, { key: b, send: { name: 7 } });
    await ask('name_blocked', 'PUT', `${F}/name`, { key: b, send: { name: 'Snowlight Staff' } });
    await ask('name_taken', 'PUT', `${F}/name`, { key: b, send: { name: 'happy_robin' } });
    await ask('name_no_group', 'PUT', `${F}/name`, { key: d, send: { name: 'Zoë' } });
    await ask('name', 'PUT', `${F}/name`, { key: b, send: { name: 'Zoë O’Neil' } });
    await ask('look_pick_first', 'POST', `${F}/look`, { key: a, send: { day: DAY } });
    await ask(null, 'PUT', `${F}/me`, {
      key: b,
      send: pick('open', { streak: 2, right: 9, told: 15, flakes: 310 }),
    });
    await ask('one_friend_picked', 'GET', get, { key: a });
    await ask('pick', 'PUT', `${F}/me`, { key: a, send: pick('closed') });
    await ask('picked_not_looked', 'GET', get, { key: a });
    await ask('look', 'POST', `${F}/look`, { key: a, send: { day: DAY } });
    await ask('pick_looked', 'PUT', `${F}/me`, { key: a, send: pick('open') });
    await ask('counts_alone', 'PUT', `${F}/me`, { key: a, send: { ...counts, streak: 7 } });
    await ask('pick_bad', 'PUT', `${F}/me`, { key: a, send: { day: DAY } });
    await ask('day_bad', 'GET', `${F}?day=soon`, { key: a });
    await ask('nine_pm', 'GET', get, { key: c, at: NINE });
    await ask('pick_closed_now', 'PUT', `${F}/me`, { key: c, send: pick('closed'), at: NINE });
    await ask('next_day', 'GET', `${F}?day=2027-01-13`, { key: c, at: NOW + 24 * 3600 * 1000 });

    const { code: second } = await ask('code', 'POST', `${F}/code`, { key: a });
    await ask('remove_not_keeper', 'DELETE', `${F}/members/${joined.group.others[0].ref}`, {
      key: b,
    });
    await ask('remove', 'DELETE', `${F}/members/${joined.group.me.ref}`, { key: a });
    await ask('remove_no_member', 'DELETE', `${F}/members/${joined.group.me.ref}`, { key: a });
    const { code: third } = await ask(null, 'POST', `${F}/code`, { key: a });
    assert.notEqual(second, third);
    await ask('join_removed', 'POST', `${F}/join`, {
      key: b,
      send: { code: third, name: 'Zoë', color: 5 },
    });
    for (let n = 0; n < 8; n++)
      await ask(null, 'POST', `${F}/join`, {
        key: keyOf(20 + n),
        send: { code: third, name: `Penguin ${'ABCDEFGH'[n]}`, color: 1 },
        at: NOW + 3000 + n,
      });
    await ask('ten_people', 'GET', get, { key: a });
    const own = "UPDATE rate_limits SET count = 10 WHERE bucket LIKE 'friend-name:%'";
    await ask(null, 'PUT', `${F}/name`, { key: a, send: { name: 'Robin' } });
    await api.sql(own);
    await ask('name_slow_down', 'PUT', `${F}/name`, {
      key: a,
      send: { name: 'Robin H' },
      at: NOW + 60_000,
    });
    await ask('join_full', 'POST', `${F}/join`, {
      key: d,
      send: { code: third, name: 'Sam', color: 1 },
    });
    await ask('leave', 'DELETE', `${F}/me`, { key: a });
    await ask('leave_again', 'DELETE', `${F}/me`, { key: a });

    const ip = '203.0.113.9';
    for (let n = 0; n < 20; n++)
      await api.call('POST', `${F}/join`, {
        token: d,
        origin: null,
        ip,
        body: { code: WRONG, name: 'Sam', color: 1 },
        headers: { 'X-Test-Now': String(NOW) },
      });
    await ask('join_slow_down', 'POST', `${F}/join`, {
      key: d,
      ip,
      at: NOW + 60_000,
      send: { code: WRONG, name: 'Sam', color: 1 },
    });
    await api.sql("UPDATE counters SET value = 3000 WHERE name = 'friends'");
    await ask('full_house', 'POST', F, { key: d, send: { zone, name: 'Sam', color: 1 } });
    compare('friends-golden.json', examples);
  });

  it('phones-golden.json is what the phones routes answer', async () => {
    const { examples, ask } = recorder();
    const P = '/v1/phones';
    const phone = {
      token: '0a1b2c3d'.repeat(8),
      env: 'production',
      schools: [{ id: '130000000001', name: 'Lincoln High' }],
      settings: {
        status: true,
        chance: true,
        threshold: 50,
        night_before: false,
        night_time: '20:00',
        quiet_from: '22:00',
        quiet_to: '05:00',
      },
      card: { on: true, start_token: '4e5f6a7b'.repeat(8) },
    };
    const { id, secret } = await ask('add', 'POST', P, { send: phone });
    const key = `${id}.${secret}`;
    await ask('add_bad', 'POST', P, { send: { ...phone, schools: [] } });
    await ask('still_here', 'PUT', `${P}/me`, { key, send: phone });
    await ask('change', 'PUT', `${P}/me`, {
      key,
      send: {
        ...phone,
        env: 'sandbox',
        schools: [...phone.schools, { id: '130000000002', name: 'Maple Grove Middle' }],
        settings: { ...phone.settings, threshold: 30, night_before: true, night_time: '19:30' },
        card: { on: false, start_token: null },
      },
    });
    await ask('change_bad', 'PUT', `${P}/me`, { key, send: { ...phone, env: 'test' } });
    await ask('delete', 'DELETE', `${P}/me`, { key });
    await ask('no_phone', 'PUT', `${P}/me`, { key, send: phone });
    await ask('delete_again', 'DELETE', `${P}/me`, { key });
    await api.sql("UPDATE rate_limits SET count = 2000 WHERE bucket LIKE 'phone-day:%'");
    await ask('add_slow_down', 'POST', P, { at: NOW + 60_000, send: phone });
    await api.sql("UPDATE counters SET value = 5000 WHERE name = 'phones'");
    await ask('add_full', 'POST', P, { send: phone });
    compare('phones-golden.json', examples);
  });

  it('are served nowhere: with both switches off the same calls answer 404', async () => {
    const off = await startApi({ PHONES: 'off', FRIENDS: 'off' });
    try {
      for (const file of ['friends-golden.json', 'phones-golden.json'])
        for (const [name, e] of Object.entries(
          JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8')) as Record<
            string,
            Example
          >,
        )) {
          if (e.method === 'DELETE') continue;
          const r = await off.call(e.method, e.path, { origin: null, body: e.send ?? undefined });
          assert.deepEqual([r.status, r.body], [404, { error: 'not_found' }], name);
        }
    } finally {
      await off.close();
    }
  });
});

/** iPhones that want alerts (src/phones.ts): every route and every answer, the limits, and what is kept. */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import { startApi, type Api } from './harness.ts';

const NOW = Date.parse('2027-01-12T18:00:00Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let api: Api;
before(async () => {
  api = await startApi({ PHONES: 'on' }, { clock: true });
});
after(() => api.close());
beforeEach(async () => {
  await api.sql('DELETE FROM phones');
  await api.sql('DELETE FROM rate_limits');
  await api.sql("DELETE FROM counters WHERE name = 'phones'");
});

const hex = (bytes = 32) => Buffer.from(randomBytes(bytes)).toString('hex');
const SCHOOLS = [
  { id: '130000000001', name: 'Lincoln High' },
  { id: '130000000002', name: 'Maple Grove Middle' },
];
const body = (over: Record<string, unknown> = {}) => ({
  token: hex(),
  env: 'production',
  schools: SCHOOLS,
  settings: {
    status: true,
    chance: true,
    threshold: 50,
    night_before: false,
    night_time: '20:00',
    quiet_from: '22:00',
    quiet_to: '05:00',
  },
  card: { on: true, start_token: hex(64) },
  ...over,
});

let address = 0;
type Call = { token?: string; at?: number; ip?: string; headers?: Record<string, string> };
function call(method: string, path: string, data?: unknown, options: Call = {}, target = api) {
  return target.call(method, path, {
    body: data,
    token: options.token,
    origin: null,
    ip: options.ip ?? `10.9.${(++address >> 8) & 255}.${address & 255}`,
    headers: { 'X-Test-Now': String(options.at ?? NOW), ...options.headers },
  });
}
async function add(
  data: unknown = body(),
  options: Call = {},
): Promise<{ key: string; id: string }> {
  const r = await call('POST', '/v1/phones', data, options);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(Object.keys(r.body), ['id', 'secret']);
  assert.match(r.body.id, /^[A-Za-z0-9_-]{22}$/);
  assert.match(r.body.secret, /^[A-Za-z0-9_-]{43}$/);
  return { key: `${r.body.id}.${r.body.secret}`, id: r.body.id };
}
const phone = async (id: string) => (await api.sql('SELECT * FROM phones WHERE id = ?1', id))[0];
const schoolsIn = async (id: string) =>
  (await api.sql('SELECT school_id FROM phone_schools WHERE phone_id = ?1 ORDER BY 1', id)).map(
    (r) => r.school_id,
  );
const total = async () =>
  (await api.sql("SELECT value FROM counters WHERE name = 'phones'"))[0]?.value ?? 0;
const written = (r: { headers: Headers }) => Number(r.headers.get('X-Test-Rows')!.split(',')[1]);

describe('POST /v1/phones', () => {
  it('keeps the phone, its schools and only the hash of its secret', async () => {
    const data = body();
    const { key, id } = await add(data);
    const row = await phone(id);
    const secret = key.split('.')[1]!;
    assert.deepEqual(row, {
      id,
      secret_hash: createHash('sha256').update(secret).digest('base64url'),
      token: data.token,
      env: 'production',
      schools: JSON.stringify(SCHOOLS),
      status: 1,
      chance: 1,
      threshold: 50,
      night_before: 0,
      night_time: '20:00',
      quiet_from: '22:00',
      quiet_to: '05:00',
      card: 1,
      start_token: data.card.start_token,
      sent: '{}',
      created_on: '2027-01-12',
      seen_on: '2027-01-12',
      failures: 0,
      failing_since: null,
    });
    assert.deepEqual(await schoolsIn(id), ['130000000001', '130000000002']);
    assert.equal(await total(), 1);
  });

  it('refuses anything that is not a whole, right phone', async () => {
    const s = body().settings;
    const without = (key: string) => {
      const copy: Record<string, unknown> = body();
      delete copy[key];
      return copy;
    };
    const { quiet_to: _gone, ...short } = s;
    const bad: unknown[] = [
      ...['token', 'env', 'schools', 'settings', 'card'].map(without),
      body({ token: hex(31) }),
      body({ token: hex(101) }),
      body({ token: 'z'.repeat(64) }),
      body({ env: 'Production' }),
      body({ schools: [] }),
      body({
        schools: Array.from({ length: 6 }, (_, i) => ({ id: `13000000001${i}`, name: 'A' })),
      }),
      body({ schools: [{ id: '13', name: 'A' }] }),
      body({ schools: [{ id: '130000000001', name: '<b>' }] }),
      body({ schools: 'all' }),
      body({ settings: short }),
      body({ settings: { ...s, threshold: 40 } }),
      body({ settings: { ...s, status: 1 } }),
      body({ settings: { ...s, night_time: '20:15' } }),
      body({ settings: { ...s, quiet_from: '22:30' } }),
      body({ settings: { ...s, extra: 1 } }),
      body({ card: { on: 'yes', start_token: null } }),
      body({ card: { on: true } }),
      body({ card: { on: true, start_token: hex(31) } }),
      body({ card: { on: true, start_token: hex(257) } }),
    ];
    for (const data of bad) {
      const r = await call('POST', '/v1/phones', data);
      assert.equal(r.status, 400, JSON.stringify(data));
      assert.deepEqual(r.body, { error: 'bad_phone' });
    }
    const big = await call('POST', '/v1/phones', body({ more: 'x'.repeat(4096) }));
    assert.deepEqual([big.status, big.body], [413, { error: 'too_large' }]);
    const text = await call('POST', '/v1/phones', body(), {
      headers: { 'Content-Type': 'text/plain' },
    });
    assert.equal(text.status, 415);
    assert.deepEqual(await api.sql('SELECT 1 FROM phones'), []);
    assert.deepEqual(await api.sql('SELECT 1 FROM rate_limits'), []);
  });

  it('puts the same token in the old one’s place, with what it was told, however it is written', async () => {
    const data = body();
    const first = await add(data);
    await api.sql(`UPDATE phones SET sent = '{"a":"b"}', failures = 3, failing_since = 5`);
    const again = await add(
      body({ token: data.token.toUpperCase(), schools: [{ id: '130000000003', name: 'Hill' }] }),
      { at: NOW + DAY },
    );
    assert.notEqual(again.id, first.id);
    const rows = await api.sql(
      'SELECT id, sent, failures, failing_since, created_on, seen_on FROM phones',
    );
    assert.deepEqual(rows, [
      {
        id: again.id,
        sent: '{"a":"b"}',
        failures: 0,
        failing_since: null,
        created_on: '2027-01-12',
        seen_on: '2027-01-13',
      },
    ]);
    assert.deepEqual(await api.sql('SELECT * FROM phone_schools'), [
      { school_id: '130000000003', phone_id: again.id },
    ]);
    assert.equal(await total(), 1);
    assert.equal((await call('PUT', '/v1/phones/me', data, { token: first.key })).status, 404);
  });

  it('keeps one row when the same token comes ten times at once', async () => {
    const data = body();
    const all = await Promise.all(
      Array.from({ length: 10 }, () => call('POST', '/v1/phones', data)),
    );
    for (const r of all) assert.equal(r.status, 201, JSON.stringify(r.body));
    const rows = await api.sql('SELECT id FROM phones');
    assert.equal(rows.length, 1);
    assert.ok(all.some((r) => r.body.id === rows[0].id));
    assert.deepEqual(await schoolsIn(rows[0].id), ['130000000001', '130000000002']);
    assert.equal((await api.sql('SELECT 1 FROM phone_schools')).length, 2);
    assert.equal(await total(), 1);
  });

  it('takes 60 phones an hour from one address, and a refused one writes nothing', async () => {
    const ip = '203.0.113.77';
    const all = await Promise.all(
      Array.from({ length: 70 }, () => call('POST', '/v1/phones', body(), { ip })),
    );
    assert.equal(all.filter((r) => r.status === 201).length, 60);
    const refused = await call('POST', '/v1/phones', body(), { ip, at: NOW + 10 * MINUTE });
    assert.deepEqual(
      [refused.status, refused.body],
      [429, { error: 'slow_down', retry_after: 3000 }],
    );
    assert.equal(written(refused), 0);
    assert.equal(await total(), 60);
    await add(body(), { ip: '203.0.113.78' });
    await add(body(), { ip, at: NOW + HOUR });
    // An IPv6 line has a whole /64 to pick from: it counts as one.
    await api.sql('UPDATE rate_limits SET count = 60');
    await add(body(), { ip: '2001:db8:1:2::1' });
    await api.sql('UPDATE rate_limits SET count = 60 WHERE bucket LIKE ?1', 'phone-new:%');
    assert.equal(
      (await call('POST', '/v1/phones', body(), { ip: '2001:db8:1:2:ffff::9' })).status,
      429,
    );
  });

  it('takes 2,000 a day from everywhere, and a known token still gets through', async () => {
    const data = body();
    await add(data);
    await api.sql("UPDATE rate_limits SET count = 2000 WHERE bucket = 'phone-day:2027-01-12'");
    const r = await call('POST', '/v1/phones', body(), { at: NOW + HOUR });
    assert.deepEqual([r.status, r.body], [429, { error: 'slow_down', retry_after: 5 * 3600 }]);
    await add(data);
    // The next UTC day is a new count, seconds later or not.
    const midnight = Date.parse('2027-01-13T00:00:00Z');
    assert.equal(
      (await call('POST', '/v1/phones', body(), { at: midnight - 1 })).body.retry_after,
      1,
    );
    await add(body(), { at: midnight });
  });

  it('holds 10,000 in all, also when the last places are asked for at once', async () => {
    await add();
    await api.sql("UPDATE counters SET value = 9998 WHERE name = 'phones'");
    const all = await Promise.all(
      Array.from({ length: 8 }, () => call('POST', '/v1/phones', body())),
    );
    assert.equal(all.filter((r) => r.status === 201).length, 2);
    for (const r of all.filter((x) => x.status !== 201))
      assert.deepEqual([r.status, r.body], [503, { error: 'full' }]);
    assert.equal(await total(), 10_000);
    assert.equal((await api.sql('SELECT 1 FROM phones')).length, 3);
  });
});

describe('PUT /v1/phones/me', () => {
  it('writes one row a day at most for "still here", and nothing of the schools or of sent', async () => {
    const data = body();
    const { key, id } = await add(data);
    await api.sql(`UPDATE phones SET sent = '{"k":"v"}', failures = 2`);
    const same = await call('PUT', '/v1/phones/me', data, { token: key });
    assert.deepEqual([same.status, same.body, written(same)], [200, { ok: true }, 0]);
    const later = await call('PUT', '/v1/phones/me', data, { token: key, at: NOW + 7 * DAY });
    assert.equal(written(later), 1);
    const once = await call('PUT', '/v1/phones/me', data, { token: key, at: NOW + 7 * DAY + HOUR });
    assert.equal(written(once), 0);
    const row = await phone(id);
    assert.deepEqual([row.seen_on, row.sent, row.failures], ['2027-01-19', '{"k":"v"}', 2]);
  });

  it('saves a change, moves the schools’ rows only when the schools change, and never touches sent', async () => {
    const data = body();
    const { key, id } = await add(data);
    await api.sql(`UPDATE phones SET sent = '{"k":"v"}', failures = 2, failing_since = 9`);
    const before = await phone(id);
    const settings = { ...data.settings, threshold: 70, night_before: true, night_time: '19:30' };
    const swapped = [SCHOOLS[1]!, SCHOOLS[0]!];
    const one = await call(
      'PUT',
      '/v1/phones/me',
      { ...data, settings, schools: swapped },
      { token: key },
    );
    assert.equal(one.status, 200);
    assert.deepEqual(await phone(id), {
      ...before,
      threshold: 70,
      night_before: 1,
      night_time: '19:30',
      schools: JSON.stringify(swapped),
    });
    const schools = [SCHOOLS[1]!, { id: '130000000009', name: 'Oak Elementary' }];
    const moved = body({
      settings,
      schools,
      card: { on: false, start_token: null },
      env: 'sandbox',
    });
    assert.equal((await call('PUT', '/v1/phones/me', moved, { token: key })).status, 200);
    assert.deepEqual(await schoolsIn(id), ['130000000002', '130000000009']);
    const row = await phone(id);
    assert.deepEqual(
      [row.token, row.env, row.card, row.start_token, row.sent, row.failures, row.failing_since],
      [moved.token, 'sandbox', 0, null, '{"k":"v"}', 0, null],
    );
  });

  it('keeps one row for one iPhone when its token sits under an older key', async () => {
    const old = body();
    const a = await add(old);
    const b = await add();
    assert.equal((await call('PUT', '/v1/phones/me', old, { token: b.key })).status, 200);
    assert.equal(await phone(a.id), undefined);
    assert.equal((await phone(b.id)).token, old.token);
    assert.deepEqual(await schoolsIn(a.id), []);
    assert.equal(await total(), 1);
  });

  it('gives one answer to a missing, malformed, wrong, old and somebody else’s key', async () => {
    const data = body();
    const a = await add(data);
    const b = await add();
    const wrong = [
      undefined,
      'x',
      a.key.replace('.', ''),
      `${a.id}.${b.key.split('.')[1]}`,
      `${b.id}.${a.key.split('.')[1]}`,
      `${'A'.repeat(22)}.${a.key.split('.')[1]}`,
    ];
    const kept = await api.sql('SELECT * FROM phones ORDER BY id');
    for (const token of wrong)
      for (const method of ['PUT', 'DELETE']) {
        const r = await call(method, '/v1/phones/me', method === 'PUT' ? body() : undefined, {
          token,
        });
        assert.deepEqual([r.status, r.body], [404, { error: 'no_phone' }], `${method} ${token}`);
        assert.equal(written(r), 0);
      }
    assert.deepEqual(await api.sql('SELECT * FROM phones ORDER BY id'), kept);
    const bad = await call('PUT', '/v1/phones/me', { ...data, env: 'x' }, { token: a.key });
    assert.deepEqual([bad.status, bad.body], [400, { error: 'bad_phone' }]);
  });

  it('takes 300 changes a day from one address and 3,000 in all; "still here" is never one', async () => {
    const data = body();
    const { key } = await add(data);
    const change = (threshold: number) => ({ ...data, settings: { ...data.settings, threshold } });
    const ip = '203.0.113.80';
    const slow = [429, { error: 'slow_down', retry_after: 6 * 3600 }];
    for (const [bucket, limit] of [
      ['phone-changes:%:2027-01-12', 300],
      ['phone-changes:2027-01-12', 3000],
    ] as const) {
      await api.sql("DELETE FROM rate_limits WHERE bucket LIKE 'phone-changes:%'");
      assert.equal(
        (await call('PUT', '/v1/phones/me', change(30), { token: key, ip })).status,
        200,
      );
      await api.sql('UPDATE rate_limits SET count = ?2 WHERE bucket LIKE ?1', bucket, limit);
      const r = await call('PUT', '/v1/phones/me', change(70), { token: key, ip });
      assert.deepEqual([r.status, r.body], slow);
      // A known token sent as new writes as much as a change, and counts as one.
      const again = await call('POST', '/v1/phones', data, { ip });
      assert.deepEqual([again.status, again.body], slow);
      const same = await call('PUT', '/v1/phones/me', change(30), { token: key, ip });
      assert.equal(same.status, 200);
      await api.sql("DELETE FROM rate_limits WHERE bucket LIKE 'phone-changes:%'");
      assert.equal(
        (await call('PUT', '/v1/phones/me', change(50), { token: key, ip })).status,
        200,
      );
    }
  });
});

describe('DELETE /v1/phones/me', () => {
  it('takes everything of the phone away, and says so once', async () => {
    const data = body();
    const { key } = await add(data);
    await add();
    await call('PUT', '/v1/phones/me', { ...data, env: 'sandbox' }, { token: key });
    const r = await call('DELETE', '/v1/phones/me', undefined, { token: key });
    assert.deepEqual([r.status, r.body], [204, null]);
    assert.equal((await api.sql('SELECT 1 FROM phones')).length, 1);
    assert.equal((await api.sql('SELECT 1 FROM phone_schools')).length, 2);
    assert.equal(await total(), 1);
    assert.equal((await call('DELETE', '/v1/phones/me', undefined, { token: key })).status, 404);
    assert.equal(await total(), 1);
  });
});

describe('the switch', () => {
  it('answers 404 to all but DELETE while PHONES is not exactly "on"', async () => {
    for (const value of ['off', 'ON', 'true', '']) {
      const off = await startApi(value === '' ? {} : { PHONES: value }, { clock: true });
      try {
        const id = 'A'.repeat(22);
        const secret = 'B'.repeat(43);
        for (const [method, path] of [
          ['POST', '/v1/phones'],
          ['PUT', '/v1/phones/me'],
        ] as const) {
          const r = await call(method, path, body(), { token: `${id}.${secret}` }, off);
          assert.deepEqual([r.status, r.body], [404, { error: 'not_found' }]);
          assert.equal(r.headers.get('X-Test-Calls'), '0');
        }
        await off.sql(
          `INSERT INTO phones (id, secret_hash, token, env, schools, status, chance, threshold, night_before,
             night_time, quiet_from, quiet_to, created_on, seen_on)
           VALUES (?1, ?2, 'ab', 'production', '[]', 1, 1, 50, 0, '20:00', '22:00', '05:00', '2027-01-01', '2027-01-01')`,
          id,
          createHash('sha256').update(secret).digest('base64url'),
        );
        const gone = await call(
          'DELETE',
          '/v1/phones/me',
          undefined,
          { token: `${id}.${secret}` },
          off,
        );
        assert.equal(gone.status, 204);
        assert.deepEqual(await off.sql('SELECT 1 FROM phones'), []);
      } finally {
        await off.close();
      }
    }
  });
});

describe('the daily run', () => {
  it('drops phones not seen for 90 days and sets the count right', async () => {
    const old = await add();
    const edge = await add(body(), { at: NOW + DAY });
    await api.sql("UPDATE counters SET value = 77 WHERE name = 'phones'");
    const r = await call('POST', '/test/daily', undefined, { at: NOW + 91 * DAY });
    assert.equal(r.status, 200);
    assert.equal(await phone(old.id), undefined);
    assert.ok(await phone(edge.id));
    assert.equal((await api.sql('SELECT 1 FROM phone_schools')).length, 2);
    assert.equal(await total(), 1);
  });
});

/**
 * The switch, the keys and the admin's view of the API for other people's programs
 * (docs/open-api.md, src/open/keys.ts, src/open/admin.ts). Keys are made while the tests run: none
 * is ever written into a file.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { ADMIN_KEY, ORIGIN, fakeKey, startApi, type Api } from './harness.ts';
import { moduleOf, ms, startWorld, type World } from './open-world.ts';
import { signupOn } from './signup.ts';
import type * as Keys from '../src/open/keys.ts';
import type * as Plans from '../src/open/plans.ts';

const NOON = '2027-01-12T17:00:00Z';
const OFF_BODY = { error: 'not_found' };

/** Every path of the API, with a method that works there when it is on. */
const PATHS: readonly [method: string, path: string][] = [
  ['GET', 'closings?school=269999000001'],
  ['GET', 'closings?state=mi&fresh=now'],
  ['GET', 'find?name=pine+hollow&state=mi'],
  ['GET', 'usage'],
  ['GET', 'chance'],
  ['GET', 'nothing'],
  ['GET', ''],
  ['GET', 'keys'],
  ['POST', 'keys'],
  ['PUT', 'keys/1'],
  ['DELETE', 'keys/1'],
  ['POST', 'keys/1/replace'],
  ['GET', 'admin/use'],
  ['POST', `admin/keys/${'0'.repeat(32)}/1/stop`],
  ['POST', `admin/keys/${'0'.repeat(32)}/1/start`],
];

const deployed = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');

const adminOn = async (api: Api, at: number | string = NOON): Promise<string> => {
  const r = await api.call('POST', '/v1/login', {
    body: { login: /^ADMIN_USERNAME = "(\w+)"$/m.exec(deployed)![1], key: ADMIN_KEY },
    headers: { 'X-Test-Now': String(ms(at)) },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token as string;
};

describe('the switch', () => {
  it('stands once in the file that is deployed, as "on" or "off"', () => {
    assert.match(
      deployed.match(/^OPEN_API = .*$/gm)?.join('\n') ?? '',
      /^OPEN_API = "(?:on|off)"$/,
    );
  });

  for (const value of [undefined, 'off', 'ON', '1', 'true', ''])
    it(`${value === undefined ? 'not set' : `"${value}"`} answers every path as one that never was`, async () => {
      const asked: string[] = [];
      const api = await startApi(value === undefined ? {} : { OPEN_API: value }, {
        clock: true,
        outbound: (request) => {
          asked.push(request.url);
          return new Response('', { status: 404 });
        },
      });
      try {
        const { token } = await signupOn(api, 'off', 1);
        const admin = await adminOn(api, Date.now());
        const before = await api.sql('SELECT COUNT(*) AS n FROM rate_limits');
        const show = (r: Awaited<ReturnType<Api['call']>>) => {
          const headers = Object.fromEntries(r.headers);
          delete headers.date;
          return { status: r.status, body: r.body, headers };
        };
        // Every way to ask with the two values that will be there, the plain one with the others.
        const whole = value === undefined || value === 'off';
        for (const origin of whole ? [null, ORIGIN, 'https://board.example'] : [null])
          for (const auth of whole ? [undefined, token, admin] : [token])
            for (const [usual, path] of PATHS)
              for (const method of new Set([usual, 'GET', 'POST', 'OPTIONS', 'DELETE'])) {
                const options = {
                  origin,
                  ...(auth === undefined ? {} : { token: auth }),
                  ...(method === 'POST' || method === 'PUT'
                    ? { body: { name: 'My board', terms: 1 } }
                    : {}),
                };
                const seen = show(await api.call(method, `/open/v1/${path}`, options));
                const other = show(await api.call(method, '/v1/nothing', options));
                assert.deepEqual(seen, other, `${method} /open/v1/${path} from ${origin}`);
                if (origin === null && method !== 'OPTIONS') {
                  assert.deepEqual([seen.status, seen.body], [404, OFF_BODY]);
                  assert.equal(seen.headers['x-test-rows'], '0,0');
                }
              }
        for (const table of ['open_accounts', 'open_keys', 'open_days'])
          assert.deepEqual(await api.sql(`SELECT * FROM ${table}`), []);
        assert.deepEqual(await api.sql('SELECT COUNT(*) AS n FROM rate_limits'), before);
        assert.deepEqual(asked, []);
      } finally {
        await api.close();
      }
    });

  it('on leaves the site’s own paths as they are', async () => {
    const off = await startApi({}, { clock: true });
    const on = await startApi({ OPEN_API: 'on' }, { clock: true });
    try {
      for (const origin of [null, ORIGIN, 'https://board.example'])
        for (const [method, path] of [
          ['GET', '/v1/health'],
          ['GET', '/v1/me'],
          ['GET', '/v1/overrides'],
          ['GET', '/v1/search?q=h&state=california'],
          ['OPTIONS', '/v1/me'],
          ['POST', '/v1/login'],
          ['GET', '/open/v1'],
          ['GET', '/open/v2/closings'],
          ['GET', '/v1/open/v1/closings'],
          ['GET', '/'],
        ] as const) {
          const [a, b] = await Promise.all(
            [off, on].map((api) => api.call(method, path, { origin })),
          );
          assert.deepEqual([b!.status, b!.body], [a!.status, a!.body], `${method} ${path}`);
          const names = (r: typeof a) => [...r!.headers].filter(([name]) => name !== 'date');
          assert.deepEqual(names(b), names(a));
        }
    } finally {
      await Promise.all([off.close(), on.close()]);
    }
  });
});

describe('what a key looks like', () => {
  let keys: typeof Keys;
  before(async () => {
    keys = await moduleOf<typeof Keys>('open/keys.ts');
  });

  it('is snow_ and 32 letters and digits, every one as likely as another', async () => {
    const seen = new Set<string>();
    const counts = new Map<string, number>();
    for (let n = 0; n < 10_000; n++) {
      const key = await keys.newKey();
      assert.match(key, /^snow_[0-9a-hjkmnp-tv-z]{32}$/);
      seen.add(key);
      for (const letter of key.slice(5, 31)) counts.set(letter, (counts.get(letter) ?? 0) + 1);
    }
    assert.equal(seen.size, 10_000);
    assert.equal(counts.size, 32);
    // 260,000 letters, 8,125 of each on average: six standard deviations either way.
    for (const [letter, n] of counts) assert.ok(Math.abs(n - 8_125) < 540, `${letter}: ${n}`);
  });

  it('shows a slip in any place by itself', async () => {
    const key = await keys.newKey();
    assert.ok(await keys.isKey(key));
    // By the rule in docs/open-api.md: the first 30 bits of the SHA-256 of what is before them.
    const digest = createHash('sha256').update(key.slice(0, 31)).digest('hex');
    const bits = Number.parseInt(digest.slice(0, 8), 16) >>> 2;
    const letters = '0123456789abcdefghjkmnpqrstvwxyz';
    const check = [25, 20, 15, 10, 5, 0].map((by) => letters[(bits >>> by) & 31]).join('');
    assert.equal(key.slice(31), check);
    for (let at = 0; at < key.length; at++) {
      const other = key[at] === '7' ? '8' : '7';
      assert.ok(!(await keys.isKey(key.slice(0, at) + other + key.slice(at + 1))), `at ${at}`);
    }
    for (const text of ['', 'snow_', key.toUpperCase(), ` ${key}`, `${key}\n`, key + key])
      assert.ok(!(await keys.isKey(text)));
  });
});

describe('an account’s keys', () => {
  let world: World;
  let api: Api;
  before(async () => {
    world = await startWorld();
    api = world.api;
  });
  after(() => api.close());

  let made = 100;
  const account = (at: number | string = NOON) => signupOn(api, 'keys', (made += 1), ms(at));
  const make = (
    token: string,
    at: number | string = NOON,
    body: unknown = { name: 'My board', terms: 1 },
  ) => world.own('POST', '/open/v1/keys', { token, at, body });
  const usage = (key: string, at: number | string = NOON) => world.ask('usage', { key, at });

  it('are made with a name, shown once and stored as a digest', async () => {
    const { token, id } = await account();
    const none = await world.own('GET', '/open/v1/keys', { token, at: NOON });
    assert.deepEqual(none.body, {
      plan: 'free',
      calls: { limit: 100, used: 0, left: 100, starts_over: '2027-02-01T00:00:00Z' },
      finds: { limit: 50, used: 0, left: 50, starts_over: '2027-01-13T00:00:00Z' },
      keys: [],
    });
    const r = await make(token, NOON, { name: '  My   board ', terms: 1 });
    assert.equal(r.status, 201);
    const { key, ...others } = r.body;
    assert.deepEqual(others, {
      slot: 1,
      name: 'My board',
      hint: key.slice(-4),
      made_at: NOON,
    });
    assert.equal((await usage(key)).status, 200);
    const list = await world.own('GET', '/open/v1/keys', { token, at: NOON });
    assert.deepEqual(list.body.keys, [{ ...others, used: 0, stopped: false }]);
    // Nowhere in the database, but for its digest.
    const [row] = await api.sql('SELECT * FROM open_keys WHERE user_id = ?', id);
    assert.equal(row.key_hash, createHash('sha256').update(key).digest('base64url'));
    const tables = await api.sql("SELECT name FROM sqlite_master WHERE type = 'table'");
    for (const { name } of tables)
      if (!String(name).startsWith('_'))
        assert.ok(!JSON.stringify(await api.sql(`SELECT * FROM "${name}"`)).includes(key), name);
  });

  it('need a name, the terms, a session of ours and our own page', async () => {
    const { token } = await account();
    for (const [body, code] of [
      [{ terms: 1 }, 'bad_name'],
      [{ name: '', terms: 1 }, 'bad_name'],
      [{ name: 'x'.repeat(41), terms: 1 }, 'bad_name'],
      [{ name: '<b>', terms: 1 }, 'bad_name'],
      // Nothing to see, or a mark that turns the words after it around in the admin's list.
      [{ name: '\u200b\u200b', terms: 1 }, 'bad_name'],
      [{ name: 'My \u202eboard', terms: 1 }, 'bad_name'],
      [{ name: 'My board' }, 'terms'],
      [{ name: 'My board', terms: 2 }, 'terms'],
    ] as const) {
      const r = await make(token, NOON, body);
      assert.deepEqual([r.status, r.body.error, r.rows[1]], [400, code, 0]);
    }
    const { key } = (await make(token)).body;
    // A key is no session, a session is no key.
    for (const [method, path] of [
      ['GET', '/open/v1/keys'],
      ['POST', '/open/v1/keys'],
      ['DELETE', '/open/v1/keys/1'],
      ['GET', '/v1/me'],
    ] as const) {
      const r = await world.own(method, path, { token: key, at: NOON });
      assert.equal(r.status, 401, `${method} ${path}`);
    }
    assert.equal((await world.own('GET', '/open/v1/keys', { at: NOON })).status, 401);
    assert.equal((await usage(token)).body.error, 'wrong_key');
    // Another site's page can neither read them nor change them.
    const elsewhere = { token, at: NOON, origin: 'https://board.example' };
    const read = await world.own('GET', '/open/v1/keys', elsewhere);
    assert.equal(read.headers.get('Access-Control-Allow-Origin'), null);
    const change = await world.own('DELETE', '/open/v1/keys/1', elsewhere);
    assert.deepEqual([change.status, change.body.error], [403, 'origin']);
    const ours = await world.own('GET', '/open/v1/keys', { token, at: NOON });
    assert.equal(ours.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  });

  it('are two at the most, also when many are asked for at once', async () => {
    const { token, id } = await account();
    const answers = await Promise.all(Array.from({ length: 9 }, () => make(token)));
    const by = (status: number) => answers.filter((r) => r.status === status);
    assert.equal(by(201).length, 2);
    assert.deepEqual(
      by(201)
        .map((r) => r.body.slot)
        .sort(),
      [1, 2],
    );
    for (const r of answers)
      if (r.status !== 201) assert.deepEqual([r.status, r.body.error], [409, 'two_keys']);
    assert.equal((await api.sql('SELECT 1 FROM open_keys WHERE user_id = ?', id)).length, 2);
    const third = await make(token);
    assert.deepEqual([third.status, third.body.error, third.rows[1]], [409, 'two_keys', 0]);
  });

  it('can be renamed, replaced and deleted', async () => {
    const { token, id } = await account();
    const first = (await make(token)).body;
    const second = (await make(token, NOON, { name: 'Lobby', terms: 1 })).body;
    assert.equal(
      (await world.ask('closings?school=269999000001', { key: first.key, at: NOON })).status,
      200,
    );
    const put = (slot: number, name: unknown) =>
      world.own('PUT', `/open/v1/keys/${slot}`, { token, at: NOON, body: { name } });
    assert.deepEqual((await put(1, 'Gym')).body, { ok: true });
    // The same name again is no change.
    assert.deepEqual((await put(1, 'Gym')).rows[1], 0);
    assert.equal((await put(1, '')).body.error, 'bad_name');
    assert.equal((await put(3, 'Gym')).status, 404);
    const r = await world.own('POST', '/open/v1/keys/1/replace', { token, at: NOON });
    assert.equal(r.status, 200);
    assert.notEqual(r.body.key, first.key);
    assert.deepEqual([r.body.slot, r.body.name], [1, 'Gym']);
    assert.equal((await usage(first.key)).body.error, 'wrong_key');
    // The count is the account's: a new key brings no new calls.
    const { calls } = (await usage(r.body.key)).body;
    assert.deepEqual([calls.used, calls.left], [1, 99]);
    const list = await world.own('GET', '/open/v1/keys', { token, at: NOON });
    assert.deepEqual(
      list.body.keys.map((k: any) => [k.slot, k.name, k.used]),
      [
        [1, 'Gym', 1],
        [2, 'Lobby', 0],
      ],
    );
    for (const slot of [1, 2]) {
      const gone = await world.own('DELETE', `/open/v1/keys/${slot}`, { token, at: NOON });
      assert.deepEqual([gone.status, gone.body], [200, { ok: true }]);
    }
    assert.equal((await usage(r.body.key)).body.error, 'wrong_key');
    assert.equal((await usage(second.key)).body.error, 'wrong_key');
    assert.equal((await world.own('DELETE', '/open/v1/keys/1', { token, at: NOON })).status, 404);
    // Deleting and making one again gives no new calls either, and the new key is not said to have
    // made the old one's.
    const again = (await make(token)).body;
    assert.equal((await usage(again.key)).body.calls.used, 1);
    const anew = await world.own('GET', '/open/v1/keys', { token, at: NOON });
    assert.deepEqual(
      [anew.body.calls.used, anew.body.keys.map((k: any) => [k.slot, k.used])],
      [1, [[1, 0]]],
    );
    assert.equal((await api.sql('SELECT 1 FROM open_accounts WHERE user_id = ?', id)).length, 1);
  });

  it('can’t be touched by another account', async () => {
    const owner = await account();
    const other = await account();
    const { key } = (await make(owner.token)).body;
    for (const [method, path, body] of [
      ['PUT', '/open/v1/keys/1', { name: 'Mine' }],
      ['POST', '/open/v1/keys/1/replace', undefined],
      ['DELETE', '/open/v1/keys/1', undefined],
    ] as const) {
      const r = await world.own(method, path, { token: other.token, at: NOON, body });
      assert.equal(r.status, 404);
    }
    assert.equal((await usage(key)).status, 200);
    const list = await world.own('GET', '/open/v1/keys', { token: other.token, at: NOON });
    assert.deepEqual(list.body.keys, []);
  });

  it('go with the account, and so does what they counted', async () => {
    const { token, id, email } = await account();
    const keys = [(await make(token)).body.key, (await make(token)).body.key];
    await world.ask('closings?state=mi', { key: keys[0], at: NOON });
    const gone = await world.own('DELETE', '/v1/me', {
      token,
      at: NOON,
      body: { key: fakeKey(email) },
    });
    assert.equal(gone.status, 200, JSON.stringify(gone.body));
    for (const table of ['open_accounts', 'open_keys'])
      assert.deepEqual(await api.sql(`SELECT * FROM ${table} WHERE user_id = ?`, id), []);
    for (const key of keys) assert.equal((await usage(key)).body.error, 'wrong_key');
    assert.equal((await make(token)).status, 401);
  });

  it('stop with an account that is turned off, and come back with it', async () => {
    const { token, id } = await account();
    const { key } = (await make(token)).body;
    const admin = await adminOn(api);
    const at = ms(NOON);
    await world.own('POST', `/v1/admin/users/${id}/disable`, { token: admin, at });
    assert.deepEqual((await usage(key)).body.error, 'key_stopped');
    assert.equal((await make(token)).status, 401);
    await world.own('POST', `/v1/admin/users/${id}/enable`, { token: admin, at });
    // The refusal is repeated from memory for a minute.
    assert.equal((await usage(key, at + 59_000)).body.error, 'key_stopped');
    assert.equal((await usage(key, at + 60_000)).status, 200);
  });

  it('change ten times a day for one account and 50 times for all, and no limit stops a delete', async () => {
    const day = '2027-03-01T10:00:00Z';
    const { token } = await account(day);
    const answers = [];
    for (let n = 0; n < 11; n++)
      answers.push(
        n === 0
          ? await make(token, day)
          : await world.own('PUT', '/open/v1/keys/1', {
              token,
              at: day,
              body: { name: `Name ${n}` },
            }),
      );
    assert.deepEqual(
      answers.map((r) => r.status),
      [201, ...Array(9).fill(200), 429],
    );
    assert.deepEqual(answers.at(-1)!.body, { error: 'slow_down', retry_after: 14 * 3600 });
    const [{ changes }] = await api.sql("SELECT changes FROM open_days WHERE day = '2027-03-01'");
    assert.equal(changes, 10);
    await api.sql("UPDATE open_days SET changes = 48 WHERE day = '2027-03-01'");
    // Six accounts at once with room for two.
    const others = [];
    for (let n = 0; n < 6; n++) others.push(await account(day));
    const tried = await Promise.all(others.map((each) => make(each.token, day)));
    assert.deepEqual(tried.map((r) => r.status).sort(), [201, 201, 429, 429, 429, 429]);
    const full = await api.sql("SELECT changes FROM open_days WHERE day = '2027-03-01'");
    assert.equal(full[0].changes, 50);
    // A place is not taken either by the ones that were refused.
    const refused = others[tried.findIndex((r) => r.status === 429)]!;
    assert.deepEqual(
      await api.sql('SELECT 1 FROM open_accounts WHERE user_id = ?', refused.id),
      [],
    );
    const late = await make(refused.token, day);
    assert.deepEqual([late.status, late.body.error, late.rows[1]], [429, 'slow_down', 0]);
    const winner = others[tried.findIndex((r) => r.status === 201)]!;
    for (const [method, path, body] of [
      ['PUT', '/open/v1/keys/1', { name: 'Another' }],
      ['POST', '/open/v1/keys/1/replace', undefined],
    ] as const) {
      const r = await world.own(method, path, { token: winner.token, at: day, body });
      assert.deepEqual([r.status, r.body.error, r.rows[1]], [429, 'slow_down', 0]);
    }
    const gone = await world.own('DELETE', '/open/v1/keys/1', { token: winner.token, at: day });
    assert.equal(gone.status, 200);
    assert.equal((await make(refused.token, '2027-03-02T00:00:00Z')).status, 201);
  });

  it('go by what is true when they are written, not by what was looked up before', async () => {
    const day = '2027-03-06T10:00:00Z';
    const change = 'UPDATE open_days SET changes = 100';
    /** Runs `work` with this happening between its look and its writing. */
    const meanwhile = async <T>(sql: string, work: () => Promise<T>): Promise<T> => {
      await api.sql("INSERT OR REPLACE INTO open_days (day, changes) VALUES ('2027-03-06', 1)");
      for (const event of ['INSERT', 'UPDATE'])
        await api.sql(
          `CREATE TRIGGER meanwhile_${event} AFTER ${event} ON rate_limits
            WHEN NEW.bucket LIKE 'open-change%' BEGIN ${sql}; END`,
        );
      try {
        return await work();
      } finally {
        for (const event of ['INSERT', 'UPDATE']) await api.sql(`DROP TRIGGER meanwhile_${event}`);
      }
    };
    const said = (r: { status: number; body: any }) => [r.status, r.body.error];
    const rows = (id: string) =>
      api.sql('SELECT slot, name, stopped, hint FROM open_keys WHERE user_id = ?', id);
    const changes = async () =>
      (await api.sql("SELECT changes FROM open_days WHERE day = '2027-03-06'"))[0].changes;

    // The day filled up: for one without a place, with one, and for each change of a key.
    const fresh = await account(day);
    assert.deepEqual(said(await meanwhile(change, () => make(fresh.token, day))), [
      429,
      'slow_down',
    ]);
    assert.deepEqual(await api.sql('SELECT 1 FROM open_accounts WHERE user_id = ?', fresh.id), []);
    const { token, id } = await account(day);
    await api.sql("UPDATE open_days SET changes = 0 WHERE day = '2027-03-06'");
    assert.equal((await make(token, day)).status, 201);
    const before = await rows(id);
    const rename = () =>
      world.own('PUT', '/open/v1/keys/1', { token, at: day, body: { name: 'Other' } });
    const replace = () => world.own('POST', '/open/v1/keys/1/replace', { token, at: day });
    for (const work of [() => make(token, day), rename, replace]) {
      assert.deepEqual(said(await meanwhile(change, work)), [429, 'slow_down']);
      assert.equal(await changes(), 100);
    }
    assert.deepEqual(await rows(id), before);

    // The key was stopped: no other in its place, and none beside it. Its name can change.
    const stop = `UPDATE open_keys SET stopped = 1 WHERE user_id = '${id}'`;
    for (const work of [replace, () => make(token, day)]) {
      await api.sql('UPDATE open_keys SET stopped = 0 WHERE user_id = ?', id);
      assert.deepEqual(said(await meanwhile(stop, work)), [403, 'key_stopped']);
      assert.equal(await changes(), 1);
    }
    assert.deepEqual(await rows(id), [{ ...before[0], stopped: 1 }]);
    assert.equal((await meanwhile('SELECT 1', rename)).status, 200);
    await api.sql("UPDATE open_keys SET name = 'My board' WHERE user_id = ?", id);

    // The key was deleted, or the account turned off.
    await api.sql('UPDATE open_keys SET stopped = 0 WHERE user_id = ?', id);
    for (const work of [rename, replace]) {
      await api.sql(
        "INSERT OR IGNORE INTO open_keys (key_hash, user_id, slot, name, hint, made_at) VALUES (?, ?, 1, 'A', 'aaaa', 1)",
        'a'.repeat(64),
        id,
      );
      const gone = `DELETE FROM open_keys WHERE user_id = '${id}'`;
      assert.deepEqual(said(await meanwhile(gone, work)), [404, 'not_found']);
      assert.equal(await changes(), 1);
    }
    const off = `UPDATE users SET disabled = 1 WHERE id = '${fresh.id}'`;
    assert.notEqual((await meanwhile(off, () => make(fresh.token, day))).status, 201);
    assert.deepEqual(await rows(fresh.id), []);
  });

  it('are for 300 accounts at first', async () => {
    const at = '2027-03-03T10:00:00Z';
    const [{ n }] = await api.sql('SELECT COUNT(*) AS n FROM open_accounts');
    const holder = await account(at);
    const { key } = (await make(holder.token, at)).body;
    await api.sql(
      `WITH RECURSIVE i(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM i WHERE n < ?)
       INSERT INTO users (id, login, name, created_at) SELECT 'filler' || n, 'filler' || n, 'F', 0 FROM i`,
      300 - n - 1,
    );
    await api.sql(
      `INSERT INTO open_accounts (user_id, terms, month, day, made_at)
       SELECT id, 1, '2027-03', '2027-03-03', 0 FROM users WHERE id LIKE 'filler%'`,
    );
    const late = await account(at);
    const r = await make(late.token, at);
    assert.deepEqual([r.status, r.body.error, r.rows[1]], [503, 'full', 0]);
    // Counting the places reads them all. A try that is refused is free to repeat, so the next ones
    // do not count again.
    assert.ok(r.rows[0]! >= 300, `${r.rows[0]} rows read`);
    const again = await make(late.token, at);
    assert.deepEqual([again.status, again.body.error], [503, 'full']);
    assert.ok(again.rows[0]! <= 12, `${again.rows[0]} rows read`);
    // An account with a place can still have its second key, and no change of its own counts them.
    const second = await make(holder.token, at);
    assert.equal(second.status, 201);
    const third = await make(holder.token, at);
    assert.deepEqual([third.status, third.body.error], [409, 'two_keys']);
    const other = await world.own('PUT', '/open/v1/keys/2', {
      token: holder.token,
      at,
      body: { name: 'Gym' },
    });
    const replaced = await world.own('POST', '/open/v1/keys/2/replace', {
      token: holder.token,
      at,
    });
    assert.deepEqual([other.status, replaced.status], [200, 200]);
    for (const [what, seen] of Object.entries({ second, third, other, replaced }))
      assert.ok(seen.rows[0]! <= 30, `${what}: ${seen.rows[0]} rows read`);
    assert.equal((await usage(key, at)).status, 200);
    // Within a minute of a place being free, there is one.
    await api.sql("DELETE FROM users WHERE id LIKE 'filler%'");
    assert.equal((await make(late.token, ms(at) + 60_000)).status, 201);
  });
});

describe('the admin', () => {
  let world: World;
  let api: Api;
  before(async () => {
    world = await startWorld();
    api = world.api;
  });
  after(() => api.close());

  const use = async (at: number | string, page = 1) =>
    world.own('GET', `/open/v1/admin/use?page=${page}`, { token: await adminOn(api, at), at });

  it('sees who uses how much, the most first, and never a key or an email', async () => {
    const quiet = await world.asker('2027-01-31T23:00:00Z');
    const busy = await world.asker('2027-01-31T23:00:00Z');
    for (let n = 0; n < 3; n++)
      await world.ask('closings?school=269999000001', {
        key: busy.key,
        at: '2027-01-31T23:30:00Z',
      });
    await world.ask('closings?state=mi', { key: quiet.key, at: '2027-01-31T23:31:00Z' });
    await world.ask('find?name=pine&state=mi', { key: quiet.key, at: '2027-01-31T23:32:00Z' });
    const r = await use('2027-01-31T23:40:00Z');
    assert.equal(r.status, 200);
    assert.equal(r.rows[1], 0);
    assert.deepEqual(r.body.today, {
      asks: { used: 4, limit: 1000 },
      finds: { used: 1, limit: 300 },
      changes: { used: 2, limit: 50 },
    });
    assert.deepEqual(r.body.days, [{ day: '2027-01-31', asks: 4, finds: 1, changes: 2 }]);
    assert.deepEqual([r.body.accounts, r.body.max_accounts], [2, 300]);
    assert.deepEqual(
      r.body.list.map((row: any) => [row.user_id, row.plan, row.used, row.limit, row.finds_today]),
      [
        [busy.userId, 'free', 3, 100, 0],
        [quiet.userId, 'free', 1, 100, 1],
      ],
    );
    assert.deepEqual(r.body.list[0].keys, [
      {
        slot: 1,
        name: 'My board',
        hint: busy.key.slice(-4),
        made_at: '2027-01-31T23:00:00Z',
        used: 3,
        stopped: false,
      },
    ]);
    const text = JSON.stringify(r.body);
    assert.doesNotMatch(text, /snow_|@|hash|2699990|pine/i);
    // A month later, whether the account asked again or not.
    await world.ask('closings?state=mi', { key: quiet.key, at: '2027-02-02T12:00:00Z' });
    const later = (await use('2027-02-02T13:00:00Z')).body;
    assert.deepEqual(
      later.list.map((row: any) => [row.user_id, row.used, row.last_month, row.keys[0].used]),
      [
        [quiet.userId, 1, 1, 1],
        [busy.userId, 0, 3, 0],
      ],
    );
    assert.equal((await use('2027-03-02T13:00:00Z')).body.list[0].used, 0);
    assert.deepEqual((await use('2027-02-02T13:00:00Z', 2)).body.list, []);
  });

  it('can stop a key and start it again', async () => {
    const at = ms('2027-02-10T12:00:00Z');
    const { key, token, userId } = await world.asker(at);
    const second = await world.own('POST', '/open/v1/keys', {
      token,
      at,
      body: { name: 'Second', terms: 1 },
    });
    const admin = await adminOn(api, at);
    const press = (what: 'stop' | 'start', slot = 1, id = userId) =>
      world.own('POST', `/open/v1/admin/keys/${id}/${slot}/${what}`, { token: admin, at });
    assert.equal((await world.ask('usage', { key, at })).status, 200);
    assert.deepEqual((await press('stop')).body, { ok: true });
    // On the very next call, and only that key.
    const r = await world.ask('closings?state=mi', { key, at });
    assert.deepEqual([r.status, r.body.error, r.rows[1]], [403, 'key_stopped', 0]);
    assert.equal((await world.ask('usage', { key: second.body.key, at })).status, 200);
    const list = await world.own('GET', '/open/v1/keys', { token, at });
    assert.deepEqual(
      list.body.keys.map((k: any) => k.stopped),
      [true, false],
    );
    // Its owner can't get around that.
    await world.own('DELETE', '/open/v1/keys/2', { token, at });
    for (const [method, path, body] of [
      ['POST', '/open/v1/keys/1/replace', undefined],
      ['DELETE', '/open/v1/keys/1', undefined],
      ['POST', '/open/v1/keys', { name: 'Another', terms: 1 }],
    ] as const) {
      const tried = await world.own(method, path, { token, at, body });
      assert.deepEqual([tried.status, tried.body.error], [403, 'key_stopped']);
    }
    assert.deepEqual((await press('start')).body, { ok: true });
    assert.equal((await world.ask('closings?state=mi', { key, at: at + 60_000 })).status, 200);
    const log = await api.sql(
      'SELECT action, target, detail FROM audit WHERE target = ? ORDER BY id',
      userId,
    );
    assert.deepEqual(
      log.map((row) => row.action),
      ['stop_api_key', 'start_api_key'],
    );
    assert.doesNotMatch(JSON.stringify(log), /snow_|@/);
    assert.equal((await press('stop', 2)).status, 404);
    assert.equal((await press('stop', 1, 'f'.repeat(32))).status, 404);
    assert.equal((await press('stop', 3)).status, 404);
  });

  it('is the only one who can', async () => {
    const at = ms('2027-02-11T12:00:00Z');
    const { key, token, userId } = await world.asker(at);
    for (const [method, path] of [
      ['GET', '/open/v1/admin/use'],
      ['POST', `/open/v1/admin/keys/${userId}/1/stop`],
    ] as const) {
      for (const who of [token, key]) {
        const r = await world.own(method, path, { token: who, at });
        assert.ok([401, 403].includes(r.status), `${r.status}`);
        assert.equal(r.body.list, undefined);
      }
      assert.equal((await world.own(method, path, { at })).status, 401);
    }
    assert.equal((await world.ask('usage', { key, at })).status, 200);
  });
});

describe('the daily run', () => {
  it('drops old days, keys unused for a year and accounts without keys, switched on or not', async () => {
    for (const OPEN_API of ['on', 'off']) {
      const api = await startApi({ OPEN_API }, { clock: true });
      try {
        const people = [];
        for (let n = 0; n < 6; n++) people.push((await signupOn(api, 'sweep', 200 + n)).id);
        const put = async (id: string, month: string, withKey: boolean, madeAt = 0) => {
          await api.sql(
            'INSERT INTO open_accounts (user_id, terms, month, day, made_at) VALUES (?, 1, ?, ?, 0)',
            id,
            month,
            `${month}-01`,
          );
          if (withKey)
            await api.sql(
              "INSERT INTO open_keys (key_hash, user_id, slot, name, hint, made_at) VALUES (?, ?, 1, 'x', 'abcd', ?)",
              `hash${id}`,
              id,
              madeAt,
            );
        };
        await put(people[0]!, '2026-01', true);
        await put(people[1]!, '2026-02', true);
        await put(people[2]!, '2027-01', false);
        await put(people[3]!, '2027-02', false);
        await put(people[4]!, '2027-02', true);
        // Its last call was long ago, but it made this key last week.
        await put(people[5]!, '2026-01', true, ms('2027-02-04T12:00:00Z'));
        for (const day of ['2026-12-10', '2026-12-11', '2027-02-10'])
          await api.sql('INSERT INTO open_days (day, asks) VALUES (?, 1)', day);
        await api.call('GET', '/test/daily', {
          headers: { 'X-Test-Now': String(ms('2027-02-11T08:23:00Z')) },
        });
        const left = await api.sql('SELECT user_id FROM open_accounts');
        assert.deepEqual(
          new Set(left.map((row) => row.user_id)),
          new Set([people[1], people[3], people[4], people[5]]),
        );
        const keys = await api.sql('SELECT user_id FROM open_keys');
        assert.deepEqual(
          new Set(keys.map((k) => k.user_id)),
          new Set([people[1], people[4], people[5]]),
        );
        const days = await api.sql('SELECT day FROM open_days ORDER BY day');
        assert.deepEqual(
          days.map(({ day }) => day),
          ['2026-12-11', '2027-02-10'],
        );
      } finally {
        await api.close();
      }
    }
  });
});

describe('the plans', () => {
  let plans: typeof Plans;
  before(async () => {
    plans = await moduleOf<typeof Plans>('open/plans.ts');
  });

  it('are on only for free: 100 calls a month, closings alone', () => {
    const on = Object.entries(plans.PLANS).filter(([, plan]) => plan.on);
    assert.deepEqual(
      on.map(([name]) => name),
      ['free'],
    );
    const { calls, a_minute, finds_a_day, chance, dollars } = plans.PLANS.free;
    assert.deepEqual([calls, a_minute, finds_a_day, chance, dollars], [100, 10, 50, false, 0]);
    assert.deepEqual(plans.PRICES, { closings: 1, chance: 5, find: 0 });
    // The owner's is no stored word's either.
    for (const name of ['builder', 'newsroom', 'owner', 'nothing', 'constructor', ''])
      assert.equal(plans.planOf(name, false), plans.PLANS.free);
    for (const name of ['free', 'builder', '']) assert.equal(plans.planOf(name, true), plans.OWNER);
  });

  it('can’t be turned on before what they need is there', () => {
    for (const [name, plan] of Object.entries({ ...plans.PLANS, owner: plans.OWNER }) as [
      string,
      Plans.Plan,
    ][]) {
      assert.equal(plan.name, name);
      assert.deepEqual(Object.keys(plan.kinds).sort(), [...plans.KINDS].sort());
      if (!plan.on) continue;
      assert.notEqual(plan.dollars, null, `${name} is on and has no price`);
      if (Object.values(plan.kinds).includes(false))
        assert.ok(
          plans.ROWS_HAVE_KINDS,
          `${name} leaves a kind out, and closings don’t say theirs`,
        );
      if (plan.chance) assert.ok(plans.CHANCE_READY, `${name} has the chance, which has no answer`);
    }
    // No route gives a plan to anybody.
    const files = readdirSync(new URL('../src/open/', import.meta.url));
    for (const file of files) {
      const text = readFileSync(new URL(`../src/open/${file}`, import.meta.url), 'utf8');
      assert.doesNotMatch(text, /SET plan|\bplan = \?|\(user_id, plan/, file);
    }
  });

  it('name the kinds of list as the reader does', () => {
    const text = readFileSync(
      new URL('../../pipeline/snowlight/live/provenance.py', import.meta.url),
      'utf8',
    );
    for (const kind of plans.KINDS) assert.ok(text.includes(`"${kind}"`), kind);
  });

  it('come with no package for payments', () => {
    const { dependencies = {}, devDependencies } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    assert.deepEqual(dependencies, {});
    assert.deepEqual(Object.keys(devDependencies).sort(), [
      '@cloudflare/workers-types',
      // The tool server's tests ask it as other programs do (mcp.test.ts).
      '@modelcontextprotocol/client',
      '@types/node',
      'esbuild',
      'miniflare',
      'typescript',
      'wrangler',
    ]);
  });
});

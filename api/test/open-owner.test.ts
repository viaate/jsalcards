/**
 * The owner's plan of the API for other people's programs (docs/open-api.md, src/open/plans.ts):
 * the admin's own account alone has it. No limit, no row written, no part of what all keys together
 * may use, one brake of 600 a minute, and a key that reads like every other and does nothing else.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import type { Api } from './harness.ts';
import { forecast, ms, startWorld, type Asker, type World } from './open-world.ts';
import { signupOn } from './signup.ts';

const SCHOOL = 'closings?school=269999000001';
const FIND = 'find?name=pine+hollow&state=mi';
const CHANCE = 'chance?school=269999000001';
const MINUTE = 60_000;
const NO_LIMIT = { used: null, left: null, starts_over: null };
/** One of each kind of question, all of them answered. */
const EVERY = [SCHOOL, 'closings?district=2699990', 'closings?state=mi', FIND, CHANCE, 'usage'];

let world: World;
let api: Api;
let owner: Asker;
before(async () => {
  world = await startWorld();
  api = world.api;
  owner = await world.owner('2027-01-04T12:00:00Z');
});
after(() => api.close());

/** Asks at `at`, with a forecast on the host that is 20 minutes old then. */
const ask = (who: Pick<Asker, 'key'>, question: string, at: number | string) => {
  const made = new Date(ms(at) - 20 * MINUTE).toISOString().replace(/\.\d+/, '');
  const day = made.slice(0, 10);
  const next = new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);
  world.host.forecast = forecast(made, [day, next], {
    '2699990': { zone: 'America/Detroit', days: [null, [0.41, 0.2]] },
  });
  return world.ask(question, { key: who.key, at });
};
/** All that the API keeps. */
const kept = async () => [
  await api.sql('SELECT * FROM open_accounts ORDER BY user_id'),
  await api.sql('SELECT * FROM open_keys ORDER BY key_hash'),
  await api.sql('SELECT * FROM open_days ORDER BY day'),
];

describe('the owner’s plan', () => {
  it('has no limit, and what it asks is written nowhere', async () => {
    const at = ms('2027-01-05T17:00:00Z');
    const before = await kept();
    for (const question of EVERY) {
      const r = await ask(owner, question, at);
      assert.deepEqual([r.status, r.rows[1]], [200, 0], question);
      // Its key is looked at before the answer and after it.
      const most = question === 'usage' ? 4 : 8;
      assert.ok(r.rows[0]! <= most, `${question} read ${r.rows[0]} rows`);
      const { limit, ...calls } = r.body.calls;
      if (question === 'usage') {
        assert.deepEqual([r.body.plan, r.body.a_minute, limit], ['owner', 600, null]);
        assert.deepEqual(r.body.finds, { limit: null, ...NO_LIMIT });
        assert.deepEqual(calls, NO_LIMIT);
      } else assert.deepEqual(calls, { cost: 0, ...NO_LIMIT }, question);
      if (question === FIND) assert.deepEqual(r.body.finds, NO_LIMIT);
    }
    for (const [question, error] of [
      ['closings?school=269999000999', 'no_such_school'],
      ['chance?district=2699998', 'no_such_district'],
    ] as const) {
      const r = await ask(owner, question, at);
      assert.deepEqual([r.status, r.body.error, r.rows[1]], [404, error, 0]);
      assert.match(r.body.message, /\/open\/v1\/find\.$/);
    }
    // More in a month than anybody else has.
    for (let n = 0; n < 150; n++)
      assert.equal((await ask(owner, SCHOOL, at + n * 1_000)).status, 200);
    assert.deepEqual(await kept(), before);
  });

  it('still answers when all others together used up the day', async () => {
    const at = ms('2027-01-06T17:00:00Z');
    const other = await world.asker(at);
    await api.sql("UPDATE open_days SET asks = 1000, finds = 300 WHERE day = '2027-01-06'");
    const all = await kept();
    for (const question of [SCHOOL, FIND]) {
      const r = await ask(other, question, at);
      assert.deepEqual([r.status, r.body.error], [429, 'all_used_today']);
    }
    for (const question of EVERY) assert.equal((await ask(owner, question, at)).status, 200);
    assert.deepEqual(await kept(), all);
  });

  it('has one brake: 600 calls a minute for its keys together', async () => {
    const at = ms('2027-01-07T17:00:00Z');
    const body = { name: 'Second', terms: 1 };
    const second = await world.own('POST', '/open/v1/keys', { token: owner.token, at, body });
    const keys = [owner, { key: second.body.key as string }];
    const answers = [];
    for (let n = 0; n < 600; n += 50)
      answers.push(
        ...(await Promise.all(
          Array.from({ length: 50 }, (_, k) =>
            ask(keys[k % 2]!, EVERY[(n + k) % EVERY.length]!, at + n * 50),
          ),
        )),
      );
    assert.deepEqual(new Set(answers.map((r) => r.status)), new Set([200]));
    for (const who of keys) {
      const r = await ask(who, SCHOOL, at + 45_000);
      assert.deepEqual([r.status, r.body.error, r.body.retry_after], [429, 'too_fast', 15]);
      assert.equal(r.body.message, 'At most 600 calls a minute. Wait and ask again.');
      // Asked again it reads no database.
      assert.deepEqual((await ask(who, SCHOOL, at + 45_000)).rows, [0, 0]);
    }
    assert.equal((await ask(owner, SCHOOL, at + MINUTE)).status, 200);
    await world.own('DELETE', '/open/v1/keys/2', { token: owner.token, at });
  });

  it('is nobody else’s, whatever is stored for an account', async () => {
    const at = ms('2027-01-08T17:00:00Z');
    const named = await world.asker(at);
    await api.sql("UPDATE open_accounts SET plan = 'owner' WHERE user_id = ?", named.userId);
    // An account that only has the admin's role, without being the admin's.
    const role = await world.asker(at);
    await api.sql("UPDATE users SET role = 'admin' WHERE id = ?", role.userId);
    for (const who of [named, role]) {
      const usage = await ask(who, 'usage', at);
      assert.deepEqual([usage.body.plan, usage.body.calls.limit], ['free', 100]);
      const r = await ask(who, SCHOOL, at);
      assert.deepEqual([r.body.calls.used, r.body.calls.cost, r.rows[1]], [1, 1, 2]);
      const no = await ask(who, CHANCE, at);
      assert.deepEqual([no.status, no.body.error, no.rows[1]], [403, 'not_in_plan', 0]);
      assert.equal(no.body.message, 'The chance of no school is not in your plan.');
      // Asked in a loop it reads no database either.
      assert.deepEqual((await ask(who, CHANCE, at)).rows, [0, 0]);
    }
    await api.sql("UPDATE users SET role = 'user' WHERE id = ?", role.userId);
    // And another word stored for the admin's takes nothing from it.
    await api.sql("UPDATE open_accounts SET plan = 'builder' WHERE user_id = ?", owner.userId);
    assert.equal((await ask(owner, 'usage', at)).body.plan, 'owner');
    await api.sql("UPDATE open_accounts SET plan = 'free' WHERE user_id = ?", owner.userId);
  });
});

describe('the owner’s key', () => {
  it('opens no route but the ones that read', async () => {
    const at = '2027-01-11T17:00:00Z';
    const text = ['index', 'open/index']
      .map((file) => readFileSync(new URL(`../src/${file}.ts`, import.meta.url), 'utf8'))
      .join('\n');
    const routes = [
      ...text.matchAll(/'(GET|POST|PUT|PATCH|DELETE)',\s*\/\^(.*?)\$\/,\s*(?:[\w.]+|\()/g),
    ].map(([, method, pattern]) => [
      method!,
      pattern!
        .replaceAll('\\/', '/')
        .replace('([0-9a-f]{32}/[12])', `${owner.userId}/1`)
        .replace('([12])', '1')
        .replaceAll('([^/]+)', owner.userId),
    ]);
    const signedIn = routes.filter(([, path]) =>
      /\/(?:me|admin|keys|internal)(?:\/|$)/.test(path!),
    );
    assert.ok(signedIn.length > 35, `${signedIn.length} routes`);
    const before = await kept();
    for (const [method, path] of signedIn) {
      assert.doesNotMatch(path!, /[()[\]\\^$]/, 'an address');
      const body = method === 'GET' ? undefined : {};
      const r = await world.own(method!, path!, { token: owner.key, at, body });
      assert.ok([401, 403].includes(r.status), `${method} ${path} answered ${r.status}`);
      assert.deepEqual(Object.keys(r.body), ['error'], path);
    }
    assert.deepEqual(await kept(), before);
    // The session does open them: it is the key that does not.
    const use = await world.own('GET', '/open/v1/admin/use', { token: owner.token, at });
    assert.equal(use.status, 200);
  });

  it('is made like anybody’s, and shown as one without a limit', async () => {
    const at = '2027-01-12T17:00:00Z';
    const mine = await world.own('GET', '/open/v1/keys', { token: owner.token, at });
    assert.deepEqual(mine.body, {
      plan: 'owner',
      calls: { limit: null, ...NO_LIMIT },
      finds: { limit: null, ...NO_LIMIT },
      keys: [
        {
          slot: 1,
          name: 'My board',
          hint: owner.key.slice(-4),
          made_at: '2027-01-04T12:00:00Z',
          used: null,
          stopped: false,
        },
      ],
    });
    const use = await world.own('GET', '/open/v1/admin/use', { token: owner.token, at });
    const row = use.body.list.find((each: any) => each.user_id === owner.userId);
    assert.deepEqual(
      [row.plan, row.limit, row.used, row.last_month, row.finds_today, row.keys[0].used],
      ['owner', null, null, null, null, null],
    );
  });

  it('needs no free place, and no room in what all others may change today', async () => {
    const at = '2027-01-13T17:00:00Z';
    const other = await world.asker(at);
    const { token } = owner;
    const press = (method: string, path: string, body?: object) =>
      world.own(method, `/open/v1/keys${path}`, { token, at, body });
    assert.equal((await press('DELETE', '/1')).status, 200);
    await api.sql('DELETE FROM open_accounts WHERE user_id = ?', owner.userId);
    const { n } = (await api.sql('SELECT COUNT(*) AS n FROM open_accounts'))[0];
    for (let k = n as number; k < 300; k++)
      await api.sql(
        "INSERT INTO users (id, login, name, created_at) VALUES (?1, ?1, 'x', 0)",
        `filler${k}`,
      );
    await api.sql(
      `INSERT INTO open_accounts (user_id, terms, month, day, made_at)
       SELECT id, 1, '2027-01', '2027-01-13', 0 FROM users WHERE id LIKE 'filler%'`,
    );
    await api.sql("UPDATE open_days SET changes = 50 WHERE day = '2027-01-13'");
    const full = await world.own('PUT', '/open/v1/keys/1', {
      token: other.token,
      at,
      body: { name: 'Another' },
    });
    assert.equal(full.status, 429);
    const made = await press('POST', '', { name: 'Mine', terms: 1 });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal((await press('PUT', '/1', { name: 'Still mine' })).status, 200);
    const replaced = await press('POST', '/1/replace');
    assert.equal(replaced.status, 200);
    // The old one is gone, and nothing of it counted for the others.
    assert.equal((await ask(made.body, SCHOOL, at)).status, 401);
    owner = { ...owner, key: replaced.body.key };
    assert.equal((await ask(owner, SCHOOL, at)).status, 200);
    const [{ changes }] = await api.sql("SELECT changes FROM open_days WHERE day = '2027-01-13'");
    assert.equal(changes, 50);
    // Two keys and ten changes a day are the most here too.
    for (let k = 3; k < 10; k++)
      assert.equal((await press('PUT', '/1', { name: `Name ${k}` })).status, 200);
    assert.deepEqual((await press('PUT', '/1', { name: 'Name 11' })).body.error, 'slow_down');
    await api.sql("DELETE FROM users WHERE id LIKE 'filler%'");
  });

  it('ends when it is deleted, or stopped in the database', async () => {
    const at = '2027-01-14T17:00:00Z';
    // Nobody stops the admin's own key on the page: it can be deleted there.
    const stop = await world.own('POST', `/open/v1/admin/keys/${owner.userId}/1/stop`, {
      token: owner.token,
      at,
    });
    assert.deepEqual([stop.status, stop.body.error], [400, 'admin_managed']);
    const set = (stopped: number) =>
      api.sql('UPDATE open_keys SET stopped = ? WHERE user_id = ?', stopped, owner.userId);
    await set(1);
    for (const question of EVERY)
      assert.equal((await ask(owner, question, at)).body.error, 'key_stopped');
    await set(0);
    assert.equal((await ask(owner, SCHOOL, ms(at) + MINUTE)).status, 200);
    const { token } = owner;
    await world.own('DELETE', '/open/v1/keys/1', { token, at });
    const r = await ask(owner, SCHOOL, ms(at) + 2 * MINUTE);
    assert.deepEqual([r.status, r.body.error], [401, 'wrong_key']);
    const body = { name: 'Mine', terms: 1 };
    const again = await world.own('POST', '/open/v1/keys', { token, at, body });
    owner = { ...owner, key: again.body.key };
  });

  it('is kept by the daily run, though nobody can tell when it was last used', async () => {
    const { id } = await signupOn(api, 'sweep', 240, ms('2027-01-15T12:00:00Z'));
    await api.sql(
      "INSERT INTO open_accounts (user_id, plan, terms, month, day, made_at) VALUES (?, 'owner', 1, '2027-01', '2027-01-15', 0)",
      id,
    );
    await api.sql(
      "INSERT INTO open_keys (key_hash, user_id, slot, name, hint, made_at) VALUES ('sweep', ?, 1, 'x', 'abcd', 0)",
      id,
    );
    const at = ms('2029-03-01T08:23:00Z');
    await api.call('GET', '/test/daily', { headers: { 'X-Test-Now': String(at) } });
    const left = await api.sql('SELECT user_id FROM open_accounts');
    assert.deepEqual(left, [{ user_id: owner.userId }]);
    assert.equal((await ask(owner, SCHOOL, at)).status, 200);
  });
});

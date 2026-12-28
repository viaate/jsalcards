/**
 * Counting (src/open/count.ts, docs/open-api.md): what a call costs, in calls and in rows of the
 * database, every limit exactly, also when many calls come at the same moment, and how a month, a
 * day and a minute turn.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { Api } from './harness.ts';
import { closings, moduleOf, ms, startWorld, type Asker, type World } from './open-world.ts';
import type { Env } from '../src/http.ts';
import type * as Count from '../src/open/count.ts';
import type { OpenError } from '../src/open/errors.ts';

const SCHOOL = 'closings?school=269999000001';
const FIND = 'find?name=pine+hollow&state=mi';
const MINUTE = 60_000;

let world: World;
let api: Api;
let direct: typeof Count;
let env: Env;
before(async () => {
  world = await startWorld();
  api = world.api;
  direct = await moduleOf<typeof Count>('open/count.ts');
  env = { DB: await api.mf.getD1Database('DB') } as unknown as Env;
});
after(() => api.close());

const ask = (who: Asker, question: string, at: number | string) =>
  world.ask(question, { key: who.key, at });
const rowOf = async (who: Asker) =>
  (await api.sql('SELECT * FROM open_accounts WHERE user_id = ?', who.userId))[0];
const dayOf = async (day: string) =>
  (await api.sql('SELECT asks, finds FROM open_days WHERE day = ?', day))[0] ?? {
    asks: 0,
    finds: 0,
  };
const setUsed = (who: Asker, used: number, month: string) =>
  api.sql(
    'UPDATE open_accounts SET used = ?, month = ? WHERE user_id = ?',
    used,
    month,
    who.userId,
  );
/** How many of the answers were given, and the errors of the others. */
const tally = (answers: { status: number; body: any }[]) => {
  const errors = answers.filter((r) => r.status !== 200).map((r) => r.body.error as string);
  return { given: answers.length - errors.length, errors: [...new Set(errors)] };
};

describe('what a call writes', () => {
  it('is two rows, and none when it is refused', async () => {
    const at = ms('2027-01-05T12:00:00Z');
    const who = await world.asker(at);
    const first = await ask(who, SCHOOL, at);
    assert.deepEqual([first.status, first.rows[1]], [200, 2]);
    // The day's row is there now.
    const second = await ask(who, SCHOOL, at);
    assert.deepEqual([second.status, second.rows[1]], [200, 2]);
    assert.ok(second.rows[0]! <= 10, `${second.rows[0]} rows read`);
    const find = await ask(who, FIND, at);
    assert.deepEqual([find.status, find.rows[1]], [200, 2]);
    const usage = await ask(who, 'usage', at);
    assert.deepEqual([usage.status, usage.rows[1]], [200, 0]);
    assert.ok(usage.rows[0]! <= 4);
    // Refused by the look-up: a few rows read, none written; the next time none read either.
    await setUsed(who, 100, '2027-01');
    const later = at + MINUTE;
    const refused = await ask(who, SCHOOL, later);
    assert.deepEqual([refused.status, refused.rows[1]], [429, 0]);
    assert.ok(refused.rows[0]! <= 4, `${refused.rows[0]} rows read`);
    assert.deepEqual((await ask(who, SCHOOL, later)).rows, [0, 0]);
  });

  it('is none when the key is no key, and a few read when it is unknown', async () => {
    const at = ms('2027-01-05T13:00:00Z');
    for (const key of ['snow_', 'hello', `snow_${'7'.repeat(32)}`]) {
      const r = await world.ask(SCHOOL, { key, at });
      assert.deepEqual([r.status, r.body.error, r.rows], [401, 'wrong_key', [0, 0]]);
    }
    const start = `snow_${'k'.repeat(26)}`;
    const bits = Number.parseInt(createHash('sha256').update(start).digest('hex').slice(0, 8), 16);
    const letters = '0123456789abcdefghjkmnpqrstvwxyz';
    const check = [27, 22, 17, 12, 7, 2].map((by) => letters[(bits >>> by) & 31]).join('');
    const r = await world.ask(SCHOOL, { key: start + check, at });
    assert.deepEqual([r.status, r.body.error, r.rows[1]], [401, 'wrong_key', 0]);
    assert.ok(r.rows[0]! <= 1);
  });
});

describe('the month', () => {
  it('has 100 calls, and the 101st is told when they start over', async () => {
    const who = await world.asker('2027-01-06T00:00:00Z');
    let at = ms('2027-01-06T00:00:00Z');
    for (let n = 1; n <= 100; n++) {
      if (n % 10 === 1) at += MINUTE;
      const r = await ask(who, SCHOOL, at);
      assert.equal(r.status, 200, `call ${n}: ${JSON.stringify(r.body)}`);
      assert.deepEqual(r.body.calls, {
        cost: 1,
        used: n,
        left: 100 - n,
        starts_over: '2027-02-01T00:00:00Z',
      });
    }
    const r = await ask(who, SCHOOL, at + MINUTE);
    assert.equal(r.status, 429);
    assert.equal(r.body.error, 'month_used_up');
    assert.equal(
      r.body.message,
      'You used your 100 calls. They start over on 2027-02-01 at 00:00 UTC.',
    );
    assert.equal(r.body.retry_after, (ms('2027-02-01T00:00:00Z') - at - MINUTE) / 1000);
    assert.equal(r.headers.get('Retry-After'), String(r.body.retry_after));
    // Finding an id and looking at the count still work, and cost nothing.
    assert.equal((await ask(who, FIND, at + MINUTE)).body.calls.used, 100);
    assert.equal((await ask(who, 'usage', at + MINUTE)).body.calls.left, 0);
    assert.equal((await rowOf(who)).used, 100);
  });

  it('is never overdrawn by calls that come at the same moment', async () => {
    const at = ms('2027-01-07T12:00:00Z');
    const who = await world.asker(at);
    await setUsed(who, 97, '2027-01');
    const day = await dayOf('2027-01-07');
    const answers = await Promise.all(Array.from({ length: 9 }, () => ask(who, SCHOOL, at)));
    assert.deepEqual(tally(answers), { given: 3, errors: ['month_used_up'] });
    assert.equal((await rowOf(who)).used, 100);
    assert.equal((await dayOf('2027-01-07')).asks, day.asks + 3);
  });

  it('turns with the first call of the next, whichever kind it is', async () => {
    const start = ms('2027-12-31T23:59:59Z');
    const [asks, finds] = [await world.asker(start), await world.asker(start)];
    for (const who of [asks, finds]) {
      await setUsed(who, 99, '2027-12');
      assert.equal((await ask(who, SCHOOL, start)).body.calls.left, 0);
      assert.equal((await ask(who, SCHOOL, start)).body.error, 'month_used_up');
    }
    const next = ms('2028-01-01T00:00:00Z');
    // What a look at the count says before anything was asked, though the row is still last year's.
    assert.deepEqual((await ask(asks, 'usage', next)).body.calls, {
      limit: 100,
      used: 0,
      left: 100,
      starts_over: '2028-02-01T00:00:00Z',
    });
    assert.equal((await ask(asks, SCHOOL, next)).body.calls.used, 1);
    const found = await ask(finds, FIND, next);
    assert.equal(found.body.calls.used, 0);
    for (const who of [asks, finds]) {
      const row = await rowOf(who);
      assert.deepEqual([row.month, row.last_month], ['2028-01', 100]);
      assert.equal(row.used_1, who === asks ? 1 : 0);
    }
    // A month in which nothing was asked: the one before the next call is empty.
    assert.equal((await ask(asks, SCHOOL, '2028-03-15T12:00:00Z')).body.calls.used, 1);
    assert.equal((await rowOf(asks)).last_month, 0);
  });

  it('is not brought back by a server whose clock is a second behind', async () => {
    const turn = ms('2028-05-01T00:00:00Z');
    const who = await world.asker(turn - 1_000);
    await setUsed(who, 98, '2028-04');
    assert.equal((await ask(who, SCHOOL, turn + 200)).body.calls.used, 1);
    const behind = await ask(who, SCHOOL, turn - 800);
    assert.equal(behind.status, 200);
    assert.equal(behind.body.calls.used, 2);
    const row = await rowOf(who);
    assert.deepEqual([row.month, row.used, row.last_month], ['2028-05', 2, 98]);
    assert.equal(row.minute, turn / MINUTE);
    assert.equal(row.in_minute, 2);
  });
});

describe('the minute', () => {
  it('has ten calls for an account’s keys together, finds with them', async () => {
    const at = ms('2027-01-08T12:00:10Z');
    const who = await world.asker(at);
    const other = await world.own('POST', '/open/v1/keys', {
      token: who.token,
      at,
      body: { name: 'Second', terms: 1 },
    });
    const second = { ...who, key: other.body.key as string };
    for (let n = 0; n < 5; n++) {
      assert.equal((await ask(who, n === 4 ? FIND : SCHOOL, at)).status, 200);
      assert.equal((await ask(second, SCHOOL, at)).status, 200);
    }
    const r = await ask(second, SCHOOL, at);
    assert.deepEqual([r.status, r.body.error, r.body.retry_after], [429, 'too_fast', 50]);
    assert.equal(r.body.message, 'At most 10 calls a minute. Wait and ask again.');
    assert.equal((await ask(who, FIND, at)).body.error, 'too_fast');
    // A look at the count is no call.
    assert.equal((await ask(who, 'usage', at)).status, 200);
    const next = ms('2027-01-08T12:01:00Z');
    assert.equal((await ask(second, SCHOOL, next)).status, 200);
    assert.equal((await ask(who, FIND, next)).status, 200);
    const row = await rowOf(who);
    assert.deepEqual([row.used, row.used_1, row.used_2, row.in_minute], [10, 4, 6, 2]);
  });

  it('lets ten of forty through at once', async () => {
    const at = ms('2027-01-08T13:00:00Z');
    const who = await world.asker(at);
    const answers = await Promise.all(Array.from({ length: 40 }, () => ask(who, SCHOOL, at)));
    assert.deepEqual(tally(answers), { given: 10, errors: ['too_fast'] });
    assert.equal((await rowOf(who)).used, 10);
  });
});

describe('the finds of a day', () => {
  it('are 50, cost no call, and start over at midnight UTC', async () => {
    const at = ms('2027-01-09T23:50:00Z');
    const who = await world.asker(at);
    await api.sql(
      "UPDATE open_accounts SET finds = 47, day = '2027-01-09' WHERE user_id = ?",
      who.userId,
    );
    const answers = await Promise.all(Array.from({ length: 8 }, () => ask(who, FIND, at)));
    assert.deepEqual(tally(answers), { given: 3, errors: ['finds_used_up'] });
    const r = await ask(who, FIND, at);
    // The sixth refusal in a row waited 8 seconds of the ten minutes that are left.
    assert.deepEqual([r.body.error, r.waited, r.body.retry_after], ['finds_used_up', 8_000, 592]);
    // Questions go on, and none was used up.
    assert.equal((await ask(who, SCHOOL, at + MINUTE)).body.calls.used, 1);
    const next = await ask(who, FIND, '2027-01-10T00:00:00Z');
    assert.deepEqual(next.body.finds, {
      used: 1,
      left: 49,
      starts_over: '2027-01-11T00:00:00Z',
    });
    assert.equal(next.body.calls.cost, 0);
  });
});

describe('the day’s limit for all keys together', () => {
  it('holds exactly with many keys at once, and nothing beyond it is counted', async () => {
    const at = ms('2027-01-11T12:00:00Z');
    const people = [];
    for (let n = 0; n < 20; n++) people.push(await world.asker(at));
    await api.sql("UPDATE open_days SET asks = 993, finds = 295 WHERE day = '2027-01-11'");
    const answers = await Promise.all(people.map((who) => ask(who, SCHOOL, at)));
    assert.deepEqual(tally(answers), { given: 7, errors: ['all_used_today'] });
    const finds = await Promise.all(people.map((who) => ask(who, FIND, at)));
    assert.deepEqual(tally(finds), { given: 5, errors: ['all_used_today'] });
    assert.deepEqual(await dayOf('2027-01-11'), { asks: 1000, finds: 300 });
    for (const [n, who] of people.entries())
      assert.equal((await rowOf(who)).used, answers[n]!.status === 200 ? 1 : 0);
    const r = await ask(people[0]!, SCHOOL, at + 2 * MINUTE);
    assert.deepEqual([r.status, r.body.error, r.rows[1]], [429, 'all_used_today', 0]);
    assert.equal(r.body.retry_after, 12 * 3600 - 120);
    const said = 'That starts over at 00:00 UTC. This one was not counted.';
    assert.equal(r.body.message, `All keys together used up today's calls. ${said}`);
    // The searches have a sum of their own, and their own word for it.
    const last = people.find((_, n) => finds[n]!.status !== 200)!;
    const find = await ask(last, FIND, at + 2 * MINUTE);
    assert.equal(find.body.message, `All keys together used up today's searches. ${said}`);
    assert.equal((await ask(people[0]!, SCHOOL, '2027-01-12T00:00:00Z')).status, 200);
  });
});

describe('what is counted', () => {
  it('is an answer, an unknown id with it, and nothing we could not answer', async () => {
    let at = ms('2027-01-13T12:00:00Z');
    const who = await world.asker(at);
    const used = async () => (await rowOf(who)).used as number;
    for (const [question, status, error, cost] of [
      ['closings?school=269999000999', 404, 'no_such_school', 1],
      ['closings?district=2699998', 404, 'no_such_district', 1],
      ['closings?school=Z9999999', 404, 'no_such_school', 1],
      ['closings?school=1', 400, 'bad_question', 0],
      ['closings?state=ak', 400, 'not_covered', 0],
      ['closings?state=mi&day=2027-01-20', 400, 'bad_day', 0],
      ['closings?school=Z9999901&day=2027-01-20', 400, 'bad_day', 0],
      ['chance?school=269999000001', 403, 'not_in_plan', 0],
      ['nothing', 404, 'no_such_path', 0],
      ['find?name=zzzz&state=mi', 200, undefined, 0],
    ] as const) {
      const before = await used();
      const r = await ask(who, question, (at += MINUTE));
      assert.deepEqual([r.status, r.body.error], [status, error], question);
      assert.equal(await used(), before + cost, question);
      assert.equal(r.rows[1], cost === 1 || status === 200 ? 2 : 0, question);
      assert.equal(/This call was counted\./.test(r.body.message ?? ''), cost === 1);
    }
    // Every reason of ours, one after the other.
    const usual = world.host.closings;
    const before = await used();
    for (const [state, error] of [
      [500, 'try_again'],
      ['{', 'try_again'],
      [closings('2027-01-13T08:00:00Z', {}), 'no_fresh_data'],
      [
        closings(
          '2027-01-13T12:20:00Z',
          {},
          { generated_on: '2026-11-01', schools: 1, districts: 1 },
        ),
        'updating',
      ],
      [' '.repeat(196_609), 'too_many_today'],
    ] as const) {
      world.host.closings = state;
      const r = await ask(who, `${SCHOOL}&fresh=now`, (at += MINUTE));
      assert.deepEqual([r.status, r.body.error, r.rows[1]], [503, error, 0]);
      assert.ok(r.body.retry_after > 0);
    }
    world.host.closings = usual;
    assert.equal(await used(), before);
    assert.equal((await dayOf('2027-01-13')).asks, 3);
  });

  it('is at the price of the question, whole or not at all', async () => {
    const now = ms('2027-01-14T12:00:00Z');
    const who = await world.asker(now);
    const hash = createHash('sha256').update(who.key).digest('base64url');
    const held = async () => (await direct.lookUp(env, hash, now))!;
    const five = async () => direct.count(env, await held(), hash, 'question', 5, now);
    assert.equal((await five()).used, 5);
    await setUsed(who, 95, '2027-01');
    assert.equal((await five()).used, 100);
    await setUsed(who, 97, '2027-01');
    const refusal = direct.refusal(await held(), 'question', 5, now);
    assert.equal(refusal?.code, 'month_used_up');
    await assert.rejects(five, (error: OpenError) => error.code === 'month_used_up');
    assert.equal((await rowOf(who)).used, 97);
    // Three are left for questions of one.
    assert.equal(direct.refusal(await held(), 'question', 1, now), null);
  });

  it('is not counted, and not given, when the key went away while the answer was made', async () => {
    const now = ms('2027-01-14T13:00:00Z');
    const day = async () => (await dayOf('2027-01-14')).asks as number;
    for (const [sql, code] of [
      ['UPDATE open_keys SET stopped = 1 WHERE user_id = ?', 'key_stopped'],
      ['UPDATE users SET disabled = 1 WHERE id = ?', 'key_stopped'],
      ["UPDATE open_keys SET key_hash = 'another' WHERE user_id = ?", 'wrong_key'],
      ['DELETE FROM open_keys WHERE user_id = ?', 'wrong_key'],
      ['DELETE FROM users WHERE id = ?', 'wrong_key'],
    ] as const) {
      const who = await world.asker(now);
      const hash = createHash('sha256').update(who.key).digest('base64url');
      const held = (await direct.lookUp(env, hash, now))!;
      const before = await day();
      // The same key in a plan without a limit, where nothing is counted.
      const free = { ...held, has: { ...held.has, calls: null, finds_a_day: null } };
      const none = await direct.count(env, free, hash, 'question', 1, now);
      assert.deepEqual(none, { used: 0, finds: 0 });
      await api.sql(sql, who.userId);
      for (const which of [held, free])
        await assert.rejects(
          () => direct.count(env, which, hash, 'question', 1, now),
          (error: OpenError) => error.code === code,
          sql,
        );
      assert.equal((await rowOf(who))?.used ?? 0, 0, sql);
      assert.equal(await day(), before, sql);
    }
  });

  it('is never an answer that the database did not count', async () => {
    const at = ms('2027-01-15T12:00:00Z');
    const who = await world.asker(at);
    await api.sql('ALTER TABLE open_days RENAME TO open_days_away');
    try {
      const r = await ask(who, SCHOOL, at);
      assert.deepEqual([r.status, r.body.error, r.body.days], [503, 'try_again', undefined]);
    } finally {
      await api.sql('ALTER TABLE open_days_away RENAME TO open_days');
    }
    assert.equal((await rowOf(who)).used, 0);
    assert.equal((await ask(who, SCHOOL, at + MINUTE)).body.calls.used, 1);
  });
});

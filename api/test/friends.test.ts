/**
 * Friends in Call it (src/friends.ts): every route and every answer, the hours picks are taken,
 * that nobody's side is read early, the seats, and that nothing is left after a person goes.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import { BLOCKLIST } from '../src/usernames/blocklist.ts';
import { ADMIN_KEY, startApi, type Api } from './harness.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NY = 'America/New_York';
/** 4 PM in New York on Monday, Jan 11: picks for the 12th are taken. */
const NOW = Date.parse('2027-01-11T16:00:00-05:00');
const NINE = Date.parse('2027-01-11T21:00:00-05:00');
const TOMORROW = '2027-01-12';

let api: Api;
before(async () => {
  api = await startApi({ FRIENDS: 'on' }, { clock: true });
});
after(() => api.close());
const clear = async () => {
  await api.sql('DELETE FROM friend_groups');
  await api.sql('DELETE FROM rate_limits');
  await api.sql("DELETE FROM counters WHERE name = 'friends'");
};
beforeEach(clear);

let address = 0;
type Call = { at?: number; ip?: string; slow?: number };
function call(
  method: string,
  path: string,
  key?: string,
  data?: unknown,
  o: Call = {},
  target = api,
) {
  return target.call(method, path, {
    body: data,
    token: key,
    origin: null,
    ip: o.ip ?? `10.8.${(++address >> 8) & 255}.${address & 255}`,
    headers: { 'X-Test-Now': String(o.at ?? NOW), 'X-Test-Slow': String(o.slow ?? 0) },
  });
}
const newKey = () => Buffer.from(randomBytes(32)).toString('base64url');
const hashOf = (text: string) => createHash('sha256').update(text).digest('base64url');
const fails = (r: { status: number; body: any }, status: number, error: string) =>
  assert.deepEqual([r.status, r.body.error], [status, error], JSON.stringify(r.body));
const lists = JSON.parse(
  readFileSync(new URL('../src/friend-names.json', import.meta.url), 'utf8'),
) as { first: string[]; second: string[] };
/** The nth made-up name: "Frosty Penguin" for 0. */
const called = (n: number) => `${lists.first[Math.floor(n / 40)]} ${lists.second[n % 40]}`;
const COUNTS = { streak: 6, right: 41, told: 60, flakes: 1240 };

async function make(o: Call = {}, zone = NY, name = called(523)) {
  const key = newKey();
  const r = await call('POST', '/v1/friends', key, { zone, name, color: 2 }, o);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { key, code: r.body.code as string, group: r.body.group, until: r.body.until as string };
}
async function joined(code: string, who: number | string, o: Call = {}) {
  const key = newKey();
  const name = typeof who === 'number' ? called(who) : who;
  const r = await call('POST', '/v1/friends/join', key, { code, name, color: 3 }, o);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { key, ref: r.body.group.me.ref as string, group: r.body.group };
}
const pick = (key: string, side: string, o: Call = {}, day = TOMORROW) =>
  call('PUT', '/v1/friends/me', key, { day, side, ...COUNTS }, o);
const get = (key: string, o: Call = {}, day = TOMORROW) =>
  call('GET', `/v1/friends?day=${day}`, key, undefined, o);
const total = async () =>
  (await api.sql("SELECT value FROM counters WHERE name = 'friends'"))[0]?.value ?? 0;
const rows = async () => ({
  groups: (await api.sql('SELECT 1 FROM friend_groups')).length,
  members: (await api.sql('SELECT 1 FROM friend_members')).length,
  bars: (await api.sql('SELECT 1 FROM friend_bars')).length,
});

describe('making a group', () => {
  it('gives a code, keeps only hashes, and makes the maker the keeper', async () => {
    const { key, code, group, until } = await make();
    assert.match(code, /^[2-9BCDFGHJKMNPQRSTVWXYZ]{12}$/);
    assert.equal(until, '2027-01-19');
    const { ref } = group.me;
    assert.match(ref, /^[2-9b-df-hjkmnp-tv-z]{6}$/);
    const me = {
      ref,
      name: called(523),
      color: 2,
      picked: false,
      side: null,
      streak: null,
      right: null,
      told: null,
      flakes: null,
      fresh: false,
    };
    assert.deepEqual(group, {
      zone: NY,
      keeper: true,
      day: TOMORROW,
      open: true,
      looked: false,
      picked: 0,
      me,
      others: [],
    });
    const [held] = await api.sql('SELECT * FROM friend_groups');
    assert.deepEqual(
      [held.code_hash, held.code_until, held.zone, held.keeper, held.made_on],
      [hashOf(code), Date.parse('2027-01-20T00:00:00-05:00'), NY, ref, '2027-01-11'],
    );
    const everything = JSON.stringify([
      await api.sql('SELECT * FROM friend_groups'),
      await api.sql('SELECT * FROM friend_members'),
      await api.sql('SELECT * FROM rate_limits'),
    ]);
    assert.ok(everything.includes(hashOf(key)));
    assert.ok(!everything.includes(key) && !everything.includes(code));
    assert.equal(await total(), 1);
  });

  it('refuses a wrong zone, name, color or key', async () => {
    const good = { zone: NY, name: called(1), color: 1 };
    for (const data of [
      { ...good, zone: 'Mars/Base' },
      { ...good, zone: 5 },
      // A formatter is kept for each zone, so only exact names of US zones count.
      { ...good, zone: 'America/nEW_yORK' },
      { ...good, zone: 'Europe/Paris' },
      // A name is text: a number was the old way.
      { ...good, name: 7 },
      { ...good, name: null },
      { ...good, name: ['Sam'] },
      { zone: NY, color: 1 },
      { ...good, color: 8 },
      {},
    ])
      fails(await call('POST', '/v1/friends', newKey(), data), 400, 'bad_group');
    for (const key of [undefined, 'short', `${newKey()}x`])
      fails(await call('POST', '/v1/friends', key, good), 401, 'bad_key');
    fails(
      await call('POST', '/v1/friends', newKey(), { ...good, x: 'x'.repeat(4096) }),
      413,
      'too_large',
    );
    assert.deepEqual(await rows(), { groups: 0, members: 0, bars: 0 });
  });

  it('makes it again for a maker who is alone, and not for one with friends', async () => {
    const a = await make();
    const again = await call('POST', '/v1/friends', a.key, { zone: NY, name: called(7), color: 1 });
    assert.equal(again.status, 201);
    assert.deepEqual(await rows(), { groups: 1, members: 1, bars: 0 });
    assert.equal(await total(), 1);
    fails(
      await call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(1), color: 1 }),
      404,
      'no_code',
    );
    await joined(again.body.code, 8);
    fails(
      await call('POST', '/v1/friends', a.key, { zone: NY, name: called(7), color: 1 }),
      409,
      'in_group',
    );
  });

  it('makes 20 an hour for one address', async () => {
    const ip = '203.0.113.5';
    await Promise.all(Array.from({ length: 20 }, () => make({ ip })));
    const r = await call(
      'POST',
      '/v1/friends',
      newKey(),
      { zone: NY, name: called(1), color: 1 },
      { ip },
    );
    assert.deepEqual([r.status, r.body], [429, { error: 'slow_down', retry_after: 3600 }]);
    await make({ ip, at: NOW + HOUR });
  });
});

describe('joining', () => {
  it('gives a seat, the same seat again, and the reasons it can’t', async () => {
    const a = await make();
    const b = await joined(a.code.toLowerCase(), 7);
    assert.equal(b.group.keeper, false);
    assert.deepEqual(
      b.group.others.map((m: any) => m.name),
      [called(523)],
    );
    const again = await call('POST', '/v1/friends/join', b.key, {
      code: a.code,
      name: called(9),
      color: 1,
    });
    assert.deepEqual([again.status, again.body.group.me.name], [200, called(7)]);
    assert.equal(again.headers.get('X-Test-Rows')!.split(',')[1], '0');
    const taken = await call('POST', '/v1/friends/join', newKey(), {
      code: a.code,
      name: called(7),
      color: 1,
    });
    fails(taken, 409, 'name_taken');
    assert.equal(new Set(taken.body.free).size, 3);
    for (const name of taken.body.free) {
      const [first, second] = name.split(' ');
      assert.ok(lists.first.includes(first) && lists.second.includes(second), name);
      assert.ok(name !== called(7) && name !== called(523));
    }
    const other = await make();
    fails(
      await call('POST', '/v1/friends/join', b.key, {
        code: other.code,
        name: called(7),
        color: 1,
      }),
      409,
      'in_group',
    );
    for (const code of ['2222222222AA', '', 5, '222222222222'])
      fails(
        await call('POST', '/v1/friends/join', newKey(), { code, name: called(7), color: 1 }),
        404,
        'no_code',
      );
    fails(
      await call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(7) }),
      400,
      'bad_join',
    );
    fails(
      await call('POST', '/v1/friends/join', undefined, {
        code: a.code,
        name: called(7),
        color: 1,
      }),
      401,
      'bad_key',
    );
    // The code works to the end of its last day there, and not after.
    await joined(a.code, 11, { at: Date.parse('2027-01-19T23:59:00-05:00') });
    fails(
      await call(
        'POST',
        '/v1/friends/join',
        newKey(),
        { code: a.code, name: called(12), color: 1 },
        { at: Date.parse('2027-01-20T00:00:00-05:00') },
      ),
      404,
      'no_code',
    );
    assert.equal(await total(), 4);
  });

  it('seats ten when fifteen ask at once, and never eleven', async () => {
    const a = await make();
    const all = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(i), color: 1 }),
      ),
    );
    assert.equal(all.filter((r) => r.status === 200).length, 9);
    for (const r of all.filter((x) => x.status !== 200)) fails(r, 409, 'full');
    assert.equal((await rows()).members, 10);
    assert.equal(await total(), 10);
    assert.equal((await get(a.key)).body.group.others.length, 9);
  });

  it('gives a name to one of ten who ask for it at once', async () => {
    const a = await make();
    const all = await Promise.all(
      Array.from({ length: 10 }, () =>
        call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(40), color: 1 }),
      ),
    );
    assert.equal(all.filter((r) => r.status === 200).length, 1);
    for (const r of all.filter((x) => x.status !== 200)) fails(r, 409, 'name_taken');
    assert.equal(await total(), 2);
  });

  it('stops an address at 20 wrong codes in 15 minutes, also all at once, and right ones are free', async () => {
    const ip = '203.0.113.6';
    const a = await make();
    await joined(a.code, 1, { ip });
    const guess = () =>
      call(
        'POST',
        '/v1/friends/join',
        newKey(),
        { code: '222222222222', name: called(3), color: 1 },
        { ip },
      );
    const all = await Promise.all(Array.from({ length: 30 }, guess));
    assert.equal(all.filter((r) => r.status === 404).length, 20);
    assert.equal(all.filter((r) => r.status === 429).length, 10);
    const r = await call(
      'POST',
      '/v1/friends/join',
      newKey(),
      { code: a.code, name: called(3), color: 1 },
      { ip },
    );
    assert.deepEqual([r.status, r.body], [429, { error: 'slow_down', retry_after: 900 }]);
    await joined(a.code, 3, { ip, at: NOW + 15 * MINUTE });
  });

  it('seats 60 people an hour from one address, and 3,000 in all', async () => {
    const ip = '203.0.113.7';
    const a = await make();
    await joined(a.code, 1, { ip });
    await api.sql("UPDATE rate_limits SET count = 60 WHERE bucket LIKE 'friend-join:%'");
    const slow = await call(
      'POST',
      '/v1/friends/join',
      newKey(),
      { code: a.code, name: called(3), color: 1 },
      { ip },
    );
    fails(slow, 429, 'slow_down');
    await api.sql("UPDATE counters SET value = 2998 WHERE name = 'friends'");
    const all = await Promise.all([
      ...[1, 2].map(() =>
        call('POST', '/v1/friends', newKey(), { zone: NY, name: called(1), color: 1 }),
      ),
      ...[4, 5].map((n) =>
        call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(n), color: 1 }),
      ),
    ]);
    assert.equal(all.filter((r) => r.status < 300).length, 2);
    for (const r of all.filter((x) => x.status >= 300)) fails(r, 503, 'full_house');
    assert.equal(await total(), 3000);
  });
});

describe('a name people type', () => {
  const rename = (key: string, name: unknown, o: Call = {}) =>
    call('PUT', '/v1/friends/name', key, { name }, o);
  /** Every row of the database there is a text in, for a name that must not be there. */
  const everything = async () => {
    const tables = await api.sql(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    );
    const all = [];
    for (const { name } of tables) all.push(await api.sql(`SELECT * FROM "${name}"`));
    return JSON.stringify(all);
  };
  const term = BLOCKLIST.substring.find((t) => t.length === 7)!;

  it('is kept tidy, shown to the others, and can be changed', async () => {
    const a = await make({}, NY, '  Zoë   B. ');
    assert.equal(a.group.me.name, 'Zoë B');
    const b = await joined(a.code, 'Rory O’Neil');
    assert.deepEqual([b.group.me.name, b.group.others[0].name], ["Rory O'Neil", 'Zoë B']);
    const r = await rename(b.key, 'Lil  Snow_7');
    assert.deepEqual([r.status, r.body.group.me.name], [200, 'Lil Snow_7']);
    assert.equal(r.body.group.me.ref, b.ref);
    assert.equal((await get(a.key)).body.group.others[0].name, 'Lil Snow_7');
    // Only the accents or the capitals of one's own name are a change too.
    assert.equal((await rename(a.key, 'zoe b')).body.group.me.name, 'zoe b');
  });

  it('is refused by its form, for all three calls, and nothing is made', async () => {
    const a = await make();
    const b = await joined(a.code, 7);
    for (const [name, code] of [
      ['', 'name_length'],
      [' . ', 'name_length'],
      ['J', 'name_length'],
      ['x'.repeat(21), 'name_length'],
      ['x'.repeat(500), 'name_length'],
      ['\u{1f98a} Fox', 'name_chars'],
      ['@snowfox', 'name_chars'],
      ['Sam 55512', 'name_chars'],
    ] as const) {
      const before = await rows();
      for (const r of [
        await call('POST', '/v1/friends', newKey(), { zone: NY, name, color: 1 }),
        await call('POST', '/v1/friends/join', newKey(), { code: a.code, name, color: 1 }),
        await rename(b.key, name),
      ])
        assert.deepEqual([r.status, r.body], [400, { error: code }], name);
      assert.deepEqual(await rows(), before);
    }
    for (const name of [7, null, undefined, ['Sam']])
      fails(await rename(b.key, name), 400, 'bad_name');
    fails(await rename(newKey(), 'Sam'), 404, 'no_group');
  });

  it('is refused by the word list, the reserved words and the admin’s words, and leaves no trace', async () => {
    const a = await make();
    const b = await joined(a.code, 7);
    await api.sql(
      "INSERT INTO moderation_terms (term, kind, added_at) VALUES ('snorkel', 'substring', 0), ('gloob', 'token', 0)",
    );
    try {
      for (const name of [
        term,
        `${term.slice(0, 3)} ${term.slice(3)}`,
        'Snowlight Staff',
        'Snorkel Sam',
        'Snor kel',
        'big gloob',
      ])
        for (const r of [
          await call('POST', '/v1/friends', newKey(), { zone: NY, name, color: 1 }),
          await call('POST', '/v1/friends/join', newKey(), { code: a.code, name, color: 1 }),
          await rename(b.key, name),
        ])
          assert.deepEqual([r.status, r.body], [400, { error: 'name_blocked' }]);
    } finally {
      await api.sql('DELETE FROM moderation_terms');
    }
    assert.deepEqual(await rows(), { groups: 1, members: 2, bars: 0 });
    assert.ok(!(await everything()).toLowerCase().includes(term));
    // Nor in a log: these files write none, and a fault's line (index.ts) has no request in it.
    for (const file of ['friends.ts', 'usernames/check.ts', 'names.ts'])
      assert.doesNotMatch(
        readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'),
        /console\./,
        file,
      );
    assert.equal((await get(b.key)).body.group.me.name, called(7));
    // The admin's word is gone again: the name is all right from the next request on.
    assert.equal((await rename(b.key, 'Snorkel Sam')).status, 200);
  });

  it('is one person’s in a group, whatever its spelling, and free in the next', async () => {
    const a = await make({}, NY, 'Zoë');
    const b = await joined(a.code, 'Sam');
    for (const name of ['Zoe', 'ZOË', 'Z0e', 'z.o.e', 'Zo-ë', 'Zoee']) {
      const r = await call('POST', '/v1/friends/join', newKey(), { code: a.code, name, color: 1 });
      fails(r, 409, 'name_taken');
      assert.equal(new Set(r.body.free).size, 3);
      fails(await rename(b.key, name), 409, 'name_taken');
    }
    assert.equal((await rename(b.key, 'Sam 2')).status, 200);
    await joined(a.code, 'Sam');
    await make({}, NY, 'Zoë');
    // One who left takes the name along.
    await call('DELETE', '/v1/friends/me', a.key);
    assert.equal((await rename(b.key, 'Zoe')).status, 200);
  });

  it('offers names the admin’s words let through', async () => {
    const a = await make({}, NY, 'Zoë');
    // All but one of the first words are refused.
    await api.sql(
      `INSERT INTO moderation_terms (term, kind, added_at) SELECT value, 'substring', 0 FROM json_each(?1)`,
      JSON.stringify(lists.first.slice(0, 30).map((word) => word.toLowerCase())),
    );
    try {
      const r = await call('POST', '/v1/friends/join', newKey(), {
        code: a.code,
        name: 'Zoe',
        color: 1,
      });
      for (const name of r.body.free)
        assert.ok(lists.first.indexOf(name.split(' ')[0]) >= 30, name);
    } finally {
      await api.sql('DELETE FROM moderation_terms');
    }
  });

  it('goes to one of two who ask for it at the same time', async () => {
    for (let round = 0; round < 10; round++) {
      await clear();
      const a = await make();
      const b = await joined(a.code, 'Sam');
      const all = await Promise.all([
        rename(a.key, 'Zoë'),
        rename(b.key, 'Zoe'),
        call('POST', '/v1/friends/join', newKey(), { code: a.code, name: 'ZOE', color: 1 }),
      ]);
      assert.equal(all.filter((r) => r.status === 200).length, 1);
      for (const r of all.filter((x) => x.status !== 200)) fails(r, 409, 'name_taken');
    }
  });

  it('is changed 10 times a day at most, and the same one again is no change', async () => {
    const a = await make({}, NY, 'Zoë');
    const tries = await Promise.all(
      Array.from({ length: 14 }, (_, n) => rename(a.key, `Zoë ${'abcdefghjkmnpq'[n]}`)),
    );
    assert.equal(tries.filter((r) => r.status === 200).length, 10);
    for (const r of tries.filter((x) => x.status !== 200))
      assert.deepEqual([r.status, r.body], [429, { error: 'slow_down', retry_after: 86_400 }]);
    const now = (await get(a.key)).body.group.me.name;
    const same = await rename(a.key, ` ${now} `);
    assert.deepEqual([same.status, same.headers.get('X-Test-Rows')!.split(',')[1]], [200, '0']);
    // A refused one costs none of the ten, and past them the list is not asked.
    fails(await rename(a.key, term), 429, 'slow_down');
    assert.equal((await rename(a.key, 'Zoë', { at: NOW + DAY })).status, 200);
    // The count goes with the person.
    await call('DELETE', '/v1/friends/me', a.key);
    assert.deepEqual(
      await api.sql("SELECT 1 FROM rate_limits WHERE bucket LIKE 'friend-name:%'"),
      [],
    );
  });

  it('counts with the changes of one address', async () => {
    const a = await make({}, NY, 'Zoë');
    const ip = '203.0.113.7';
    for (let ms = 1; ms <= 9; ms++)
      assert.equal(
        (await rename(a.key, `Zoë ${'abcdefghj'[ms - 1]}`, { ip, at: NOW + ms })).status,
        200,
      );
    const count = "SELECT count FROM rate_limits WHERE bucket LIKE 'friend-changes:%'";
    assert.equal((await api.sql(count))[0].count, 1);
    await api.sql("UPDATE rate_limits SET count = 300 WHERE bucket LIKE 'friend-changes:%'");
    fails(await rename(a.key, 'Zed', { ip }), 429, 'slow_down');
  });

  it('is not guessed at: 30 refused ones in 15 minutes from one address, over all the calls', async () => {
    const ip = '203.0.113.9';
    const a = await make();
    const b = await joined(a.code, 'Sam');
    const tries = await Promise.all(
      Array.from({ length: 36 }, (_, n) =>
        n % 3 === 0
          ? call('POST', '/v1/friends', newKey(), { zone: NY, name: term, color: 1 }, { ip })
          : n % 3 === 1
            ? call(
                'POST',
                '/v1/friends/join',
                newKey(),
                { code: a.code, name: 'sam', color: 1 },
                { ip },
              )
            : rename(b.key, term, { ip }),
      ),
    );
    assert.equal(tries.filter((r) => r.status === 429).length, 6);
    // Then a good one is not looked at either, until the 15 minutes are over.
    const slow = await rename(b.key, 'Zoë', { ip });
    assert.deepEqual([slow.status, slow.body], [429, { error: 'slow_down', retry_after: 900 }]);
    assert.equal((await rename(b.key, 'Zoë')).status, 200);
    assert.equal((await rename(b.key, 'Zed', { ip, at: NOW + 15 * MINUTE })).status, 200);
  });

  it('is asked for last: a link that is over or a full group says so first', async () => {
    const a = await make();
    const join = (code: string, name: string, key = newKey()) =>
      call('POST', '/v1/friends/join', key, { code, name, color: 1 });
    fails(await join('222222222222', term), 404, 'no_code');
    const b = await joined(a.code, 0);
    // One who is in already gets the group and keeps their name.
    const again = await join(a.code, term, b.key);
    assert.deepEqual([again.status, again.body.group.me.name], [200, called(0)]);
    for (let n = 1; n < 9; n++) await joined(a.code, n);
    fails(await join(a.code, term), 409, 'full');
  });
});

describe('picking', () => {
  it('takes a pick, a change of it and the counts, and says who picked but not what', async () => {
    const a = await make();
    const b = await joined(a.code, 7);
    const mine = await pick(a.key, 'closed');
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.group.me, {
      ref: a.group.me.ref,
      name: called(523),
      color: 2,
      picked: true,
      side: 'closed',
      ...COUNTS,
      fresh: true,
    });
    const seen = (await get(b.key)).body.group;
    assert.equal(seen.picked, 1);
    assert.deepEqual(
      [seen.others[0].picked, seen.others[0].fresh, seen.others[0].side],
      [true, true, null],
    );
    assert.equal((await pick(a.key, 'open')).body.group.me.side, 'open');
    const counts = await call('PUT', '/v1/friends/me', a.key, { ...COUNTS, streak: 0 });
    assert.deepEqual([counts.body.group.me.streak, counts.body.group.me.side], [0, 'open']);
  });

  it('refuses a pick of the wrong form', async () => {
    const a = await make();
    for (const data of [
      { day: TOMORROW },
      { side: 'open' },
      { day: TOMORROW, side: 'delayed' },
      { day: '2027-02-30', side: 'open' },
      { day: null, side: null },
      { streak: -1 },
      { streak: 1.5 },
      { right: '4' },
      { told: 1e9 },
      { flakes: null },
    ])
      fails(await call('PUT', '/v1/friends/me', a.key, data), 400, 'bad_pick');
    fails(await get(a.key, {}, 'soon'), 400, 'bad_day');
    fails(await call('POST', '/v1/friends/look', a.key, {}), 400, 'bad_day');
  });

  it('takes it only for tomorrow, from 3:30 PM to 9 PM in the group’s zone', async () => {
    const times: [string, string, boolean][] = [
      ['2027-01-11T15:29:59-05:00', TOMORROW, false],
      ['2027-01-11T15:30:00-05:00', TOMORROW, true],
      ['2027-01-11T20:59:59-05:00', TOMORROW, true],
      ['2027-01-11T21:00:00-05:00', TOMORROW, false],
      ['2027-01-11T18:00:00-05:00', '2027-01-11', false],
      ['2027-01-11T18:00:00-05:00', '2027-01-13', false],
      ['2027-01-12T00:10:00-05:00', TOMORROW, false],
    ];
    for (const [at, day, taken] of times) {
      await clear();
      const a = await make();
      const o = { at: Date.parse(at) };
      const r = await pick(a.key, 'open', o, day);
      if (taken) assert.equal(r.status, 200, at);
      else fails(r, 409, 'closed_now');
      assert.equal((await get(a.key, o, day)).body.group.open, taken, `${at} ${day}`);
    }
  });

  it('takes the same pick again at any time, so a lost answer is no trouble', async () => {
    const a = await make();
    await pick(a.key, 'open', { at: NINE - 1000 });
    const again = await pick(a.key, 'open', { at: NINE + MINUTE });
    assert.deepEqual([again.status, again.body.group.me.side], [200, 'open']);
    fails(await pick(a.key, 'closed', { at: NINE + MINUTE }), 409, 'closed_now');
  });

  it('shows the sides after a look, and then holds the looker to their pick', async () => {
    const a = await make();
    const b = await joined(a.code, 7);
    const look = (key: string, o: Call = {}) =>
      call('POST', '/v1/friends/look', key, { day: TOMORROW }, o);
    await pick(b.key, 'closed');
    const early = await look(a.key);
    fails(early, 409, 'pick_first');
    assert.deepEqual(Object.keys(early.body), ['error']);
    assert.equal((await get(a.key)).body.group.others[0].side, null);
    await pick(a.key, 'open');
    const r = await look(a.key);
    assert.deepEqual(
      [r.status, r.body.group.looked, r.body.group.others[0].side],
      [200, true, 'closed'],
    );
    fails(await pick(a.key, 'closed'), 409, 'looked');
    assert.equal((await pick(a.key, 'open')).status, 200);
    // The other one did not look: still free to change, still told nothing.
    assert.equal((await get(b.key)).body.group.others[0].side, null);
    assert.equal((await pick(b.key, 'open')).status, 200);
    assert.equal((await get(a.key)).body.group.others[0].side, 'open');
    // The next evening is a new pick, and its sides are hidden again.
    const next = { at: NOW + DAY };
    await pick(b.key, 'closed', next, '2027-01-13');
    const after = (await pick(a.key, 'closed', next, '2027-01-13')).body.group;
    assert.deepEqual(
      [after.looked, after.others[0].picked, after.others[0].side],
      [false, true, null],
    );
  });

  it('never lets a look and a change sent together both win', async () => {
    for (let round = 0; round < 12; round++) {
      await clear();
      const a = await make();
      await pick(a.key, 'open');
      const [looked, changed] = await Promise.all([
        call('POST', '/v1/friends/look', a.key, { day: TOMORROW }),
        pick(a.key, 'closed'),
      ]);
      assert.equal(looked.status, 200);
      const [row] = await api.sql('SELECT side, looked FROM friend_members');
      assert.equal(row.looked, 1);
      // The look answered with the pick it holds the person to.
      assert.equal(looked.body.group.me.side, row.side);
      assert.equal(row.side, changed.status === 200 ? 'closed' : 'open');
    }
  });
});

describe('changes from one address', () => {
  const written = (r: { headers: Headers }) => Number(r.headers.get('X-Test-Rows')!.split(',')[1]);

  it('are counted one in eight, and stop at the limit until the next UTC day', async () => {
    const { key } = await make();
    const ip = '203.0.113.7';
    const change = (n: number, at: number, from = ip) =>
      call('PUT', '/v1/friends/me', key, { ...COUNTS, flakes: n }, { ip: from, at });
    const count = async () =>
      (await api.sql("SELECT count FROM rate_limits WHERE bucket LIKE 'friend-changes:%'"))[0]
        ?.count ?? 0;
    for (let ms = 1; ms <= 24; ms++) assert.equal((await change(ms, NOW + ms)).status, 200);
    assert.equal(await count(), 3);
    // The same again is no change, so it is not counted.
    assert.equal(written(await change(24, NOW + 32)), 0);
    assert.equal(await count(), 3);

    await api.sql("UPDATE rate_limits SET count = 300 WHERE bucket LIKE 'friend-changes:%'");
    for (const at of [NOW + 40, NOW + 41]) {
      const r = await change(99, at);
      assert.deepEqual([r.status, r.body], [429, { error: 'slow_down', retry_after: 3 * 3600 }]);
      assert.equal(written(r), 0);
      fails(await pick(key, 'closed', { ip, at }), 429, 'slow_down');
    }
    // Looking at the group goes on, and so do the others.
    assert.equal((await get(key, { ip })).status, 200);
    assert.equal((await change(100, NOW + 41, '203.0.113.8')).status, 200);
    const midnight = Date.parse('2027-01-12T00:00:00Z');
    assert.equal((await change(101, midnight)).status, 200);
  });
});

describe('a pick is never changed with the others’ in sight', () => {
  it('by a request begun before 9 PM and finished after', async () => {
    const a = await make();
    await pick(a.key, 'closed');
    const sent = new TextEncoder().encode(JSON.stringify({ day: TOMORROW, side: 'open' }));
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(sent.slice(0, 10));
        await new Promise((done) => setTimeout(done, 600));
        controller.enqueue(sent.slice(10));
        controller.close();
      },
    });
    const r = await api.mf.dispatchFetch('https://api.test/v1/friends/me', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${a.key}`,
        'Content-Type': 'application/json',
        'X-Test-Now': String(NINE - 300),
      },
      body,
      duplex: 'half',
    } as any);
    fails({ status: r.status, body: await r.json() }, 409, 'closed_now');
    assert.equal((await api.sql('SELECT side FROM friend_members'))[0].side, 'closed');
  });

  it('by a slow first pick that lands after the look', async () => {
    const a = await make();
    const next = '2027-01-13';
    const o = { at: NOW + DAY };
    await pick(a.key, 'open');
    await call('POST', '/v1/friends/look', a.key, { day: TOMORROW });
    const late = pick(a.key, 'closed', { ...o, slow: 400 }, next);
    await new Promise((done) => setTimeout(done, 150));
    await pick(a.key, 'closed', o, next);
    const seen = await call('POST', '/v1/friends/look', a.key, { day: next }, o);
    assert.equal(seen.body.group.looked, true);
    assert.equal((await late).status, 200);
    fails(await pick(a.key, 'open', o, next), 409, 'looked');
  });

  it('by a look at the day before that lands beside the new pick', async () => {
    for (let round = 0; round < 12; round++) {
      await clear();
      const a = await make();
      const o = { at: NOW + DAY };
      await pick(a.key, 'open');
      await Promise.all([
        call('POST', '/v1/friends/look', a.key, { day: TOMORROW }, o),
        pick(a.key, 'closed', o, '2027-01-13'),
      ]);
      assert.deepEqual(await api.sql('SELECT day, looked FROM friend_members'), [
        { day: '2027-01-13', looked: 0 },
      ]);
    }
  });
});

describe('nobody’s side is read early', () => {
  /** Zone, the evening the pick is made, and the UTC offset there that evening. */
  const EVENINGS: [zone: string, evening: string, offset: string, note: string][] = [
    ['America/New_York', '2027-01-11', '-05:00', 'a winter night'],
    ['America/Chicago', '2027-01-11', '-06:00', 'a winter night'],
    ['America/Phoenix', '2027-01-11', '-07:00', 'a winter night'],
    ['Pacific/Honolulu', '2027-01-11', '-10:00', 'a winter night'],
    ...(
      [
        ['America/New_York', '-05:00', '-04:00'],
        ['America/Chicago', '-06:00', '-05:00'],
        ['America/Denver', '-07:00', '-06:00'],
        ['America/Anchorage', '-09:00', '-08:00'],
      ] as const
    ).flatMap(([zone, winter, summer]): [string, string, string, string][] => [
      [zone, '2027-03-13', winter, 'the night clocks go forward'],
      [zone, '2027-03-14', summer, 'the evening after'],
      [zone, '2027-11-06', summer, 'the night clocks go back'],
      [zone, '2027-11-07', winter, 'the evening after'],
    ]),
  ];
  const next = (day: string, n = 1) =>
    new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

  for (const [zone, evening, offset, note] of EVENINGS)
    it(`in ${zone} on ${evening}, ${note}`, async () => {
      const at = (time: string) => Date.parse(`${evening}T${time}${offset}`);
      const day = next(evening);
      const nine = at('21:00:00');
      const a = await make({ at: at('14:00:00') }, zone);
      const b = await joined(a.code, 7, { at: at('14:00:00') });
      const looker = await joined(a.code, 8, { at: at('14:00:01') });
      fails(await pick(b.key, 'closed', { at: at('15:29:59') }, day), 409, 'closed_now');
      assert.equal((await pick(b.key, 'closed', { at: at('15:30:00') }, day)).status, 200);
      assert.equal((await pick(looker.key, 'open', { at: at('15:30:00') }, day)).status, 200);
      const looked = await call(
        'POST',
        '/v1/friends/look',
        looker.key,
        { day },
        { at: at('15:31:00') },
      );
      assert.equal(looked.body.group.others.filter((m: any) => m.side !== null).length, 1);
      const times = [at('15:31:00'), at('17:00:00'), at('20:00:00'), at('20:59:59'), nine - 1];
      for (const now of times) {
        const o = { at: now };
        const answers = [
          await get(a.key, o, day),
          await get(a.key, o, next(day, -1)),
          await get(a.key, o, next(day)),
          await call('GET', '/v1/friends', a.key, undefined, o),
          await call('PUT', '/v1/friends/me', a.key, COUNTS, o),
          await call('POST', '/v1/friends/look', a.key, { day }, o),
          await call(
            'POST',
            '/v1/friends/join',
            a.key,
            { code: a.code, name: called(1), color: 1 },
            o,
          ),
          await call(
            'POST',
            '/v1/friends/join',
            newKey(),
            { code: a.code, name: called(7), color: 1 },
            o,
          ),
          await call('POST', '/v1/friends/code', a.key, undefined, o),
        ];
        // The code just ended with the new one: keep the newest for the next round.
        a.code = answers.at(-1)!.body.code;
        // One who picked and did not look is told no more than one who did not pick.
        answers.push(await get(b.key, o, day));
        for (const r of answers) {
          const group = r.body.group;
          if (group !== undefined)
            for (const m of group.others) assert.equal(m.side, null, new Date(now).toISOString());
          assert.ok(
            !JSON.stringify({ ...r.body, group: { ...group, me: null } }).includes('closed"'),
          );
        }
      }
      // From 9 PM all of them, to everyone, through midnight and until the next pick.
      for (const now of [
        nine,
        nine + 2 * HOUR,
        nine + 4 * HOUR,
        nine + 5.5 * HOUR,
        nine + 11 * HOUR,
      ]) {
        const { group } = (await get(a.key, { at: now }, day)).body;
        assert.deepEqual(
          group.others.map((m: any) => m.side),
          ['closed', 'open'],
          new Date(now).toISOString(),
        );
        assert.equal(group.open, false);
        fails(await pick(a.key, 'open', { at: now }, day), 409, 'closed_now');
      }
    });
});

describe('going', () => {
  it('hands the keeper’s place to whoever joined first, and the last one takes the group along', async () => {
    const a = await make();
    const b = await joined(a.code, 7, { at: NOW + 1000 });
    const c = await joined(a.code, 8, { at: NOW + 2000 });
    await call('POST', '/v1/friends/code', a.key);
    assert.deepEqual((await call('DELETE', '/v1/friends/me', a.key)).status, 204);
    assert.equal((await get(b.key)).body.group.keeper, true);
    assert.equal((await get(c.key)).body.group.keeper, false);
    for (const [method, path] of [
      ['GET', '/v1/friends'],
      ['DELETE', '/v1/friends/me'],
      ['POST', '/v1/friends/code'],
    ] as const)
      fails(await call(method, path, a.key), 404, 'no_group');
    fails(await call('PUT', '/v1/friends/me', a.key, COUNTS), 404, 'no_group');
    fails(await call('POST', '/v1/friends/look', a.key, { day: TOMORROW }), 404, 'no_group');
    fails(await call('GET', '/v1/friends'), 401, 'bad_key');
    const all = await Promise.all(
      [b.key, c.key, c.key].map((k) => call('DELETE', '/v1/friends/me', k)),
    );
    assert.ok(all.every((r) => r.status === 204 || r.status === 404));
    assert.deepEqual(await rows(), { groups: 0, members: 0, bars: 0 });
    assert.deepEqual(
      await api.sql("SELECT 1 FROM rate_limits WHERE bucket LIKE 'friend-code:%'"),
      [],
    );
    assert.equal(await total(), 0);
  });

  it('lets the keeper alone remove someone, who cannot come back with any link', async () => {
    const a = await make();
    const b = await joined(a.code, 7);
    const c = await joined(a.code, 8);
    const remove = (key: string, ref: string) => call('DELETE', `/v1/friends/members/${ref}`, key);
    fails(await remove(b.key, c.ref), 403, 'not_keeper');
    fails(await remove(a.key, 'zzzzzz'), 404, 'no_member');
    fails(await remove(a.key, a.group.me.ref), 404, 'no_member');
    const r = await remove(a.key, b.ref);
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.body.group.others.map((m: any) => m.ref),
      [c.ref],
    );
    fails(await get(b.key), 404, 'no_group');
    // The link they came by ended, also for a new key; a new link still knows the old one.
    fails(
      await call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(7), color: 1 }),
      404,
      'no_code',
    );
    const { code } = (await call('POST', '/v1/friends/code', c.key)).body;
    fails(
      await call('POST', '/v1/friends/join', b.key, { code, name: called(7), color: 1 }),
      403,
      'removed',
    );
    await joined(code, 7);
    assert.deepEqual(await rows(), { groups: 1, members: 3, bars: 1 });
    assert.equal(await total(), 3);
  });

  it('ends the old code when a new one is made, 20 a day for one person', async () => {
    const a = await make();
    const r = await call('POST', '/v1/friends/code', a.key, undefined, { at: NOW + DAY });
    assert.deepEqual(
      [r.status, Object.keys(r.body), r.body.until],
      [200, ['code', 'until'], '2027-01-20'],
    );
    fails(
      await call('POST', '/v1/friends/join', newKey(), { code: a.code, name: called(7), color: 1 }),
      404,
      'no_code',
    );
    await joined(r.body.code, 7);
    await api.sql("UPDATE rate_limits SET count = 20 WHERE bucket LIKE 'friend-code:%'");
    fails(
      await call('POST', '/v1/friends/code', a.key, undefined, { at: NOW + DAY }),
      429,
      'slow_down',
    );
  });

  it('forgets after 60 days and on June 30, and leaves no row', async () => {
    const run = (at: number) => call('POST', '/test/daily', undefined, undefined, { at });
    const a = await make();
    const b = await joined(a.code, 7);
    const c = await joined(a.code, 8);
    await call('DELETE', `/v1/friends/members/${c.ref}`, a.key);
    await call('POST', '/v1/friends/code', a.key);
    await get(b.key, { at: NOW + 5 * DAY });
    await run(NOW + 9 * DAY);
    assert.deepEqual(await api.sql('SELECT code_hash, code_until FROM friend_groups'), [
      { code_hash: null, code_until: null },
    ]);
    await run(NOW + 60 * DAY);
    assert.equal((await rows()).members, 2);
    await run(NOW + 61 * DAY);
    assert.deepEqual(await rows(), { groups: 1, members: 1, bars: 1 });
    assert.equal(await total(), 1);
    assert.equal((await get(b.key, { at: NOW + 61 * DAY })).body.group.keeper, true);
    await run(Date.parse('2027-03-30T08:23:00Z'));
    assert.equal((await rows()).members, 1);
    await run(NOW + 200 * DAY);
    assert.deepEqual(await rows(), { groups: 0, members: 0, bars: 0 });
    assert.deepEqual(await api.sql('SELECT 1 FROM rate_limits'), []);

    await make({ at: Date.parse('2027-06-29T20:00:00Z') });
    await run(Date.parse('2027-06-29T08:23:00Z'));
    assert.equal((await rows()).groups, 1);
    // The run of June 30 was missed: the next day's makes it up.
    await run(Date.parse('2027-07-01T08:23:00Z'));
    assert.deepEqual(await rows(), { groups: 0, members: 0, bars: 0 });
    // June 29 there is June 30 in UTC already: that group is of the old school year too.
    await make({ at: Date.parse('2027-06-29T20:30:00-04:00') });
    await run(Date.parse('2027-06-30T08:23:00Z'));
    assert.deepEqual(await rows(), { groups: 0, members: 0, bars: 0 });
    await make({ at: Date.parse('2027-08-30T20:00:00Z') });
    await run(Date.parse('2027-08-31T08:23:00Z'));
    assert.equal((await rows()).groups, 1);
    assert.equal(await total(), 1);
  });
});

describe('the admin', () => {
  it('removes a reported person or the whole group, and the log names only the ref', async () => {
    const login = await call('POST', '/v1/login', undefined, { login: 'Olivia', key: ADMIN_KEY });
    const { token } = login.body;
    const a = await make();
    const b = await joined(a.code, 7);
    const c = await joined(a.code, 8);
    const del = (ref: string, data?: unknown, key = token) =>
      call('DELETE', `/v1/admin/friends/${ref}`, key, data);
    fails(await del(b.ref, undefined, b.key), 401, 'signed_out');
    fails(await del('zzzzzz'), 404, 'no_member');
    assert.deepEqual((await del(b.ref)).body, { ok: true });
    fails(await get(b.key), 404, 'no_group');
    assert.deepEqual(await rows(), { groups: 1, members: 2, bars: 1 });
    await call('POST', '/v1/friends/code', c.key);
    assert.deepEqual((await del(c.ref, { group: true })).body, { ok: true });
    assert.deepEqual(await rows(), { groups: 0, members: 0, bars: 0 });
    assert.deepEqual(
      await api.sql("SELECT 1 FROM rate_limits WHERE bucket LIKE 'friend-code:%'"),
      [],
    );
    assert.equal(await total(), 0);
    const log = (await call('GET', '/v1/admin/audit', token)).body.entries.slice(0, 2);
    assert.deepEqual(
      log.map((e: any) => [e.action, e.target, e.detail]),
      [
        ['delete_friend_group', c.ref, { people: 2 }],
        ['delete_friend', b.ref, null],
      ],
    );
  });
});

describe('the admin and a name that should not stand there', () => {
  it('sees who a report is about by name, and gives them a made-up one that stays a day', async () => {
    const settings = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
    const login = await call('POST', '/v1/login', undefined, {
      login: /^ADMIN_USERNAME = "(\w+)"/m.exec(settings)![1],
      key: ADMIN_KEY,
    });
    const { token } = login.body;
    const a = await make({}, NY, 'Zoë');
    const b = await joined(a.code, 'Not Nice');
    const path = `/v1/admin/friends/${b.ref}`;
    for (const [method, p] of [
      ['GET', path],
      ['PUT', `${path}/name`],
    ] as const) {
      fails(await call(method, p, b.key), 401, 'signed_out');
      fails(await call(method, p.replace(b.ref, 'zzzzzz'), token), 404, 'no_member');
      fails(await call(method, p.replace(b.ref, 'NOPE'), token), 404, 'no_member');
    }
    await pick(b.key, 'closed');
    assert.deepEqual((await call('GET', path, token)).body, {
      person: { ref: b.ref, name: 'Not Nice' },
      others: [{ ref: a.group.me.ref, name: 'Zoë' }],
    });
    const r = await call('PUT', `${path}/name`, token);
    assert.deepEqual(Object.keys(r.body), ['ok', 'name']);
    const [first, second] = r.body.name.split(' ');
    assert.ok(lists.first.includes(first) && lists.second.includes(second), r.body.name);
    const seen = (await get(b.key)).body.group;
    assert.deepEqual([seen.me.name, seen.me.side, seen.others.length], [r.body.name, 'closed', 1]);
    const back = () => call('PUT', '/v1/friends/name', b.key, { name: 'Not Nice' });
    assert.deepEqual((await back()).body, { error: 'slow_down', retry_after: 86_400 });
    const [entry] = (await call('GET', '/v1/admin/audit', token)).body.entries;
    assert.deepEqual([entry.action, entry.target, entry.detail], ['rename_friend', b.ref, null]);
    const log = JSON.stringify(await api.sql('SELECT * FROM audit'));
    assert.ok(!log.includes('Not Nice') && !log.includes(r.body.name));
    const change = await call(
      'PUT',
      '/v1/friends/name',
      b.key,
      { name: 'Kind One' },
      { at: NOW + DAY },
    );
    assert.equal(change.status, 200);
  });
});

describe('the switch', () => {
  it('answers 404 to all but the DELETE routes while FRIENDS is not "on"', async () => {
    const off = await startApi({ FRIENDS: 'off', PHONES: 'on' }, { clock: true });
    try {
      const key = newKey();
      for (const [method, path] of [
        ['POST', '/v1/friends'],
        ['GET', '/v1/friends'],
        ['POST', '/v1/friends/join'],
        ['PUT', '/v1/friends/me'],
        ['PUT', '/v1/friends/name'],
        ['POST', '/v1/friends/look'],
        ['POST', '/v1/friends/code'],
      ] as const) {
        const r = await call(method, path, key, method === 'GET' ? undefined : {}, {}, off);
        assert.deepEqual([r.status, r.body], [404, { error: 'not_found' }], `${method} ${path}`);
        assert.equal(r.headers.get('X-Test-Calls'), '0');
      }
      await off.sql(
        "INSERT INTO friend_groups VALUES ('g', NULL, NULL, 'America/New_York', 'kkkkkk', '2027-01-01')",
      );
      const add = (hash: string, ref: string, n: number) =>
        off.sql(
          `INSERT INTO friend_members (key_hash, group_id, ref, name, name_key, color, seen_on, joined_at)
           VALUES (?1, 'g', ?2, ?3, ?3, 0, '2027-01-01', ?4)`,
          hash,
          ref,
          called(n),
          n,
        );
      await add(hashOf(key), 'kkkkkk', 1);
      await add('other', 'mmmmmm', 2);
      assert.equal(
        (await call('DELETE', '/v1/friends/members/mmmmmm', key, undefined, {}, off)).status,
        200,
      );
      assert.equal((await call('DELETE', '/v1/friends/me', key, undefined, {}, off)).status, 204);
      assert.deepEqual(await off.sql('SELECT 1 FROM friend_groups'), []);
    } finally {
      await off.close();
    }
  });
});

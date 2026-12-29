/** The tables of phones and friends (migrations 0007 and 0008) on a database in use, and the made-up names. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { shownName, shownNameBlocked } from '../src/usernames/check.ts';
import { startApi, type Api } from './harness.ts';
import { signupOn } from './signup.ts';

const NEW = ['0007_phones.sql', '0008_friends.sql'];

describe('migrations 0007 and 0008', () => {
  let api: Api;
  before(async () => {
    api = await startApi({}, { skipMigrations: (file) => NEW.includes(file) });
  });
  after(() => api.close());

  const tables = async () =>
    (
      await api.sql(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
      )
    ).map((r) => r.name as string);
  const all = async (names: string[]) => {
    const out: Record<string, unknown> = {};
    for (const name of names)
      out[name] = [
        await api.sql('SELECT sql FROM sqlite_master WHERE tbl_name = ?1 ORDER BY name', name),
        await api.sql(`SELECT * FROM "${name}"`),
      ];
    return out;
  };

  it('only add tables: every table there before, filled, is the same after, and the site works on', async () => {
    const user = await signupOn(api, 'tables', 1);
    const values = ["'x'", '1'];
    const old = await tables();
    // A row in every table that is still empty, whatever its columns ask for.
    for (const name of old) {
      if ((await api.sql(`SELECT 1 FROM "${name}" LIMIT 1`)).length > 0) continue;
      const columns = await api.sql(`SELECT name, type FROM pragma_table_info('${name}')`);
      const { sql } = (await api.sql('SELECT sql FROM sqlite_master WHERE name = ?1', name))[0];
      const value = (column: { name: string; type: string }) => {
        if (column.name === 'user_id') return `'${user.id}'`;
        const listed = new RegExp(`${column.name} IN \\(([^,)]+)`).exec(sql);
        return listed !== null ? listed[1] : column.type === 'INTEGER' ? values[1] : values[0];
      };
      await api.sql(
        `INSERT INTO "${name}" (${columns.map((c) => c.name).join(', ')}) VALUES (${columns.map(value).join(', ')})`,
      );
    }
    const before = await all(old);
    for (const [name, [, rows]] of Object.entries(before) as [string, [unknown, unknown[]]][])
      assert.ok(rows.length > 0, `${name} has a row`);
    for (const file of NEW) await api.migrate(file);
    assert.deepEqual(await all(old), before);
    assert.deepEqual(
      (await tables()).filter((name) => !old.includes(name)),
      ['friend_bars', 'friend_groups', 'friend_members', 'phone_schools', 'phone_state', 'phones'],
    );
    assert.equal((await api.call('GET', '/v1/me', { token: user.token })).status, 200);
  });

  it('are not needed by the rest: without them the site and its daily run do as before', async () => {
    const bare = await startApi({}, { skipMigrations: (file) => NEW.includes(file), clock: true });
    try {
      const user = await signupOn(bare, 'bare', 1);
      const later = String(Date.now() + 31 * 86_400_000);
      const r = await bare.call('POST', '/test/daily', { headers: { 'X-Test-Now': later } });
      assert.equal(r.status, 200);
      assert.deepEqual(await bare.sql('SELECT 1 FROM sessions WHERE user_id = ?1', user.id), []);
    } finally {
      await bare.close();
    }
  });
});

describe('the made-up names', () => {
  const lists = JSON.parse(
    readFileSync(new URL('../src/friend-names.json', import.meta.url), 'utf8'),
  ) as { first: string[]; second: string[] };

  it('are 40 and 40 plain words, each once', () => {
    assert.deepEqual(Object.keys(lists), ['first', 'second']);
    const both = [...lists.first, ...lists.second];
    assert.deepEqual([lists.first.length, lists.second.length, new Set(both).size], [40, 40, 80]);
    for (const word of both) assert.match(word, /^[A-Z][a-z]{2,8}$/);
  });

  it('are good names in every pair, as they stand, and no two of them compare as the same', () => {
    const keys = new Set<string>();
    for (const first of lists.first)
      for (const second of lists.second) {
        const shown = shownName(`${first} ${second}`);
        assert.ok(typeof shown !== 'string', `${first} ${second}`);
        assert.equal(shown.name, `${first} ${second}`);
        assert.equal(shownNameBlocked(shown), false, shown.name);
        keys.add(shown.key);
      }
    assert.equal(keys.size, 1600);
  });
});

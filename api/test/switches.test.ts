/**
 * The app's two switches (docs/accounts.md, Phones and friends): both are off in the file that is
 * deployed, and each can be turned on alone.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { startApi } from './harness.ts';

const FRIEND = Buffer.alloc(32, 7).toString('base64url');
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
  card: { on: false, start_token: null },
};
const group = { zone: 'America/New_York', name: 'Zoë', color: 2 };

it('ships with both off', () => {
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  for (const name of ['PHONES', 'FRIENDS'])
    assert.deepEqual(toml.match(new RegExp(`^${name} = .*$`, 'gm')), [`${name} = "off"`]);
});

for (const [PHONES, FRIENDS] of [
  ['on', 'off'],
  ['off', 'on'],
] as const)
  it(`works with PHONES ${PHONES} and FRIENDS ${FRIENDS}`, async () => {
    const api = await startApi({ PHONES, FRIENDS });
    try {
      const added = await api.call('POST', '/v1/phones', { origin: null, body: phone });
      const made = await api.call('POST', '/v1/friends', {
        origin: null,
        token: FRIEND,
        body: group,
      });
      const off = [404, { error: 'not_found' }];
      if (PHONES === 'on') {
        assert.equal(added.status, 201);
        const token = `${added.body.id}.${added.body.secret}`;
        const same = await api.call('PUT', '/v1/phones/me', { origin: null, token, body: phone });
        assert.equal(same.status, 200);
      } else assert.deepEqual([added.status, added.body], off);
      if (FRIENDS === 'on') {
        assert.equal(made.status, 201);
        const seen = await api.call('GET', '/v1/friends', { origin: null, token: FRIEND });
        assert.equal(seen.status, 200);
      } else assert.deepEqual([made.status, made.body], off);
      assert.equal((await api.sql('SELECT 1 FROM phones')).length, PHONES === 'on' ? 1 : 0);
      assert.equal((await api.sql('SELECT 1 FROM friend_groups')).length, FRIENDS === 'on' ? 1 : 0);
    } finally {
      await api.close();
    }
  });

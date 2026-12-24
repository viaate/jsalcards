// Where the key comes from, shown with the whole command on a network of this machine alone.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { morningAfter } from '../plan.mjs';
import { put } from '../schedule.mjs';
import { fakeZernio, KEY } from './fake.mjs';
import { network, ZERNIO } from './network.mjs';

const PLACEHOLDER = 'Bearer placeholder-the-network-puts-the-key-here';

let folder;
let plan;
let day;
before(() => {
  folder = mkdtempSync(join(tmpdir(), 'key-'));
  day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=540x960:r=30:d=6'],
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
    join(folder, 'michigan-tiktok.mp4'),
  ]); // prettier-ignore
  plan = join(folder, 'plan.json');
  const song = { clip: '748318139477067571', name: 'A song', artist: 'Someone' };
  writeFileSync(
    plan,
    JSON.stringify({
      day,
      reels: [
        {
          area: 'michigan',
          at: `${morningAfter(day)}T07:15:00-05:00`,
          caption: 'Schools closed.\n\n#Michigan',
          tiktok: { file: 'michigan-tiktok.mp4', song: { ...song, startMs: 0, endMs: 6000 } },
        },
      ],
    }),
  );
});
after(() => rmSync(folder, { recursive: true }));

let net;
afterEach(() => {
  net?.close();
  net = undefined;
});

/** What every reel's way to Zernio has to be, whoever has the key. */
function sentOne(api, said) {
  assert.equal(said.code, 0, said.out + said.err);
  assert.match(said.out, /post post-1 is scheduled/);
  assert.equal(api.posts.length, 1);
  const uploads = net.sent.filter(({ host }) => !ZERNIO.includes(host));
  assert.deepEqual(
    uploads.map(({ host, method }) => `${method} ${host}`),
    ['PUT store.test'],
  );
  for (const { headers, body } of uploads) {
    assert.equal('authorization' in headers, false);
    assert.doesNotMatch(JSON.stringify(headers), /placeholder|sk_/);
    assert.ok(body.length > 1000);
  }
}
const keys = () => [
  ...new Set(
    net.sent
      .filter(({ host }) => ZERNIO.includes(host))
      .map(({ headers }) => headers.authorization),
  ),
];

test('with the key in the environment, that one is sent', async () => {
  const api = fakeZernio();
  net = await network(api);
  // Through the proxy only so that nothing can reach the real Zernio.
  const env = { ZERNIO_API_KEY: KEY, NODE_USE_ENV_PROXY: '1' };
  const said = await net.run(['schedule', plan, '--yes'], env);
  sentOne(api, said);
  assert.deepEqual(keys(), [`Bearer ${KEY}`]);
  assert.doesNotMatch(said.out + said.err, new RegExp(KEY));
});

test('with the switch, the network puts the key where the placeholder is', async () => {
  const api = fakeZernio();
  net = await network(api, { adds: KEY });
  const said = await net.run(['schedule', plan, '--yes'], { ZERNIO_KEY_FROM_PROXY: '1' });
  sentOne(api, said);
  assert.deepEqual(keys(), [PLACEHOLDER]);
  assert.doesNotMatch(said.out + said.err, new RegExp(KEY));
  // The same command again finds the reel there.
  const again = await net.run(['schedule', plan, '--yes'], { ZERNIO_KEY_FROM_PROXY: '1' });
  assert.match(again.out, /already there: post post-1/);
  assert.equal(api.posts.length, 1);
});

test('with the switch, a key in the environment is not used', async () => {
  const api = fakeZernio();
  net = await network(api, { adds: KEY });
  const own = 'sk_old0000000000000000000000000000';
  const said = await net.run(['list'], { ZERNIO_KEY_FROM_PROXY: '1', ZERNIO_API_KEY: own });
  assert.equal(said.code, 0, said.err);
  assert.deepEqual(keys(), [PLACEHOLDER]);
});

test('without a key and without the switch nothing is asked, and it says both ways', async () => {
  net = await network(fakeZernio(), { adds: KEY });
  for (const more of [{}, { ZERNIO_KEY_FROM_PROXY: '0' }]) {
    const said = await net.run(['list'], more);
    assert.equal(said.code, 1);
    assert.match(said.err, /ZERNIO_API_KEY.*ZERNIO_KEY_FROM_PROXY=1/s);
  }
  assert.equal(net.sent.length, 0);
});

test('with the switch and no proxy in use nothing is asked', async () => {
  net = await network(fakeZernio(), { adds: KEY });
  for (const more of [{ HTTPS_PROXY: '' }, { NODE_USE_ENV_PROXY: '0' }]) {
    const said = await net.run(['list'], { ZERNIO_KEY_FROM_PROXY: '1', ...more });
    assert.equal(said.code, 1);
    assert.match(said.err, /proxy/);
  }
  assert.equal(net.sent.length, 0);
});

test('with the switch, a network that adds no key is named as the reason', async () => {
  net = await network(fakeZernio());
  const said = await net.run(['list'], { ZERNIO_KEY_FROM_PROXY: '1' });
  assert.equal(said.code, 1);
  assert.match(said.err, /^The network adds no key for api\.zernio\.com and zernio\.com/);
});

test('the songs go the same way, over both hosts', async () => {
  const api = fakeZernio();
  api.lists.US = ['1'];
  net = await network(api, { adds: KEY });
  const said = await net.run(['next-songs', day, 'michigan'], { ZERNIO_KEY_FROM_PROXY: '1' });
  assert.equal(said.code, 0, said.err);
  assert.equal(typeof JSON.parse(said.out).michigan.clip, 'string');
  assert.deepEqual([...new Set(net.sent.map(({ host }) => host))].sort(), ZERNIO);
  assert.deepEqual(keys(), [PLACEHOLDER]);
});

test('a host the network does not let through is told by its reason', async () => {
  net = await network(fakeZernio(), { adds: KEY });
  // Nobody listens on port 1.
  const more = { ZERNIO_KEY_FROM_PROXY: '1', HTTPS_PROXY: 'http://127.0.0.1:1' };
  assert.match((await net.run(['list'], more)).err, /could not be reached.*\n.*ECONNREFUSED/);
});

test('an upload that does not get through names its host, which the network may have to let in', async () => {
  const url = 'http://127.0.0.1:1/a?X-Amz-Signature=secret';
  await assert.rejects(put(url, Buffer.from('x'), 'video/mp4'), (error) => {
    assert.match(error.message, /^The upload to 127\.0\.0\.1:1 was refused: /);
    assert.doesNotMatch(error.message, /fetch failed|secret/);
    return true;
  });
});

test('a network that lets no upload through says so in its own words', async (t) => {
  const cause = new Error('cut', { cause: new Error('Proxy response (403) !== 200') });
  t.mock.method(globalThis, 'fetch', () => Promise.reject(new TypeError('failed', { cause })));
  await assert.rejects(
    put('https://store.test/a', Buffer.from('x'), 'video/mp4'),
    /Proxy resp.*403/,
  );
});

import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { checkPlan } from '../plan.mjs';
import { schedule } from '../schedule.mjs';
import { cancel, list, result, resultAt } from '../watch.mjs';
import { fakeZernio, KEY } from './fake.mjs';
import { inspect, NOW, plan } from './plans.mjs';

let folder;
let api;
let said;
let puts;
const say = (line) => said.push(line);

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'reels-'));
  for (const name of ['voice.mp4', 'silent.mp4']) await writeFile(join(folder, name), name);
});
after(() => rm(folder, { recursive: true }));
beforeEach(() => {
  api = fakeZernio();
  said = [];
  puts = [];
});

const posts = async (change = () => {}) => {
  const made = plan();
  change(made.reels[0]);
  const { posts: good, problems } = await checkPlan(made, { folder, inspect, now: NOW });
  assert.deepEqual(problems, []);
  return good;
};
const send = async (url) => void puts.push(url);
const go = async (change, yes = true) => schedule(api.v2, await posts(change), { yes, say, send });
const text = () => said.join('\n');

test('without --yes nothing is written, and the whole post is shown', async () => {
  assert.equal(await go(undefined, false), true);
  assert.deepEqual([...new Set(api.calls.map((c) => c.method))], ['GET']);
  assert.match(text(), /"musicSoundId": "7483181394770675713"/);
  assert.match(text(), /Wed, Dec 16, 7:15 AM ET/);
  assert.match(text(), /AI label: on/);
  assert.match(text(), /Nothing was sent/);
});

test('with --yes each platform gets its own file, scheduled for its time', async () => {
  assert.equal(await go(), true);
  assert.deepEqual(
    api.posts.map((p) => [p.externalId, p.status, p.scheduledFor]),
    [
      ['reel-2026-12-15-michigan-instagram', 'scheduled', '2026-12-16T12:15:00.000Z'],
      ['reel-2026-12-15-michigan-tiktok', 'scheduled', '2026-12-16T12:15:00.000Z'],
    ],
  );
  assert.deepEqual(
    api.posts.map((p) => p.mediaItems[0].url),
    ['https://media.test/1.mp4', 'https://media.test/2.mp4'],
  );
  assert.equal(puts.length, 2);
});

test('a second run sends nothing, a day later too', async () => {
  await go();
  api.clock += 3 * 86_400_000;
  assert.equal(await go(), true);
  assert.equal(api.posts.length, 2);
  assert.equal(api.uploads, 2);
  assert.match(text(), /already there: post post-1/);
});

test('two runs at once make one post', async () => {
  assert.deepEqual(await Promise.all([go(), go()]), [true, true]);
  assert.equal(api.posts.length, 2);
});

test('a run that finds nothing but comes second is refused by the key', async () => {
  // The other run's post is made between this one's last look and its own post.
  api.meddle = (call) => {
    if (call.method !== 'POST' || call.pathname !== '/v2/posts') return undefined;
    api.meddle = () => undefined;
    return go().then(() => undefined);
  };
  assert.equal(await go(), true);
  assert.equal(api.posts.length, 2);
});

test('a crash between upload and post leaves nothing, and the next run posts once', async () => {
  api.meddle = (call) => {
    if (call.method === 'POST' && call.pathname === '/v2/posts') throw new Error('gone');
  };
  assert.equal(await go(), false);
  assert.equal(api.posts.length, 0);
  api.meddle = () => undefined;
  assert.equal(await go(), true);
  assert.equal(api.posts.length, 2);
});

test('an answer lost after the post was made does not make a second', async () => {
  let lost = 0;
  api.meddle = async (call) => {
    if (call.method === 'POST' && call.pathname === '/v2/posts' && lost === 0) {
      lost += 1;
      api.posts.push({
        id: 'made',
        status: 'scheduled',
        externalId: call.body.externalId,
        scheduledFor: call.body.scheduledFor,
        platforms: [{ status: 'pending' }],
      });
      throw new Error('connection reset');
    }
    return undefined;
  };
  assert.equal(await go(), true);
  assert.deepEqual(
    api.posts.map((p) => p.id),
    ['made', 'post-1'],
  );
});

test('a cancelled post is not sent again by itself, only with "again"', async () => {
  await go();
  assert.equal(await cancel(api.v2, 'post-2', { say }), true);
  assert.equal(api.posts.length, 1);
  assert.equal(await go(), false);
  assert.equal(api.posts.length, 1);
  assert.match(text(), /put "again": 1/);
  assert.equal(await go((reel) => (reel.tiktok.again = 1)), true);
  assert.equal(api.posts.length, 2);
});

test('a failed post says why and waits for a person', async () => {
  await go();
  const [, tiktok] = api.posts;
  tiktok.status = 'failed';
  Object.assign(tiktok.platforms[0], {
    status: 'failed',
    error: { message: 'The song is not available.', category: 'media' },
  });
  assert.equal(await go(), false);
  assert.match(text(), /failed: The song is not available/);
  assert.equal(api.posts.length, 2);
  assert.equal(await go((reel) => (reel.tiktok.again = 1)), true);
  assert.equal(api.posts.length, 3);
  assert.equal(await go((reel) => (reel.tiktok.again = 1)), true);
  assert.equal(api.posts.length, 3);
});

test('a post called failed that has a link on the platform counts as out', async () => {
  await go();
  api.posts[1].status = 'failed';
  Object.assign(api.posts[1].platforms[0], {
    status: 'failed',
    platformPostUrl: 'https://tiktok.test/1',
  });
  assert.equal(await go((reel) => (reel.tiktok.again = 1)), true);
  assert.equal(api.posts.length, 2);
});

test('any other account stops the whole plan before the first post', async () => {
  for (const broken of [
    { username: 'someone' },
    { status: 'disconnected' },
    { needsReconnection: true },
  ]) {
    api = fakeZernio();
    Object.assign(api.accounts[1], broken);
    await assert.rejects(go(), /tiktok/);
    assert.deepEqual([api.uploads, api.posts.length], [0, 0]);
  }
});

test('a post saved as a draft or for another time is called out', async () => {
  const answer = (more) => (call) =>
    call.method === 'POST' && call.pathname === '/v2/posts'
      ? api.json(201, {
          id: 'odd',
          status: 'scheduled',
          externalId: call.body.externalId,
          scheduledFor: call.body.scheduledFor,
          platforms: [],
          ...more,
        })
      : undefined;
  api.meddle = answer({ status: 'draft' });
  assert.equal(await go(), false);
  assert.match(text(), /it is "draft", not scheduled\. Stop it with: cancel odd/);
  api.meddle = answer({ scheduledFor: '2026-12-16T07:15:00Z' });
  assert.equal(await go(), false);
  assert.match(text(), /its time is Wed, Dec 16, 2:15 AM ET/);
});

test('what Zernio would refuse is not posted', async () => {
  api.meddle = (call) =>
    call.pathname === '/v2/posts/validations'
      ? api.json(200, {
          valid: false,
          issues: [{ severity: 'error', platform: 'tiktok', code: 'x', message: 'Too long.' }],
          destinations: [],
        })
      : undefined;
  assert.equal(await go(), false);
  assert.match(text(), /would refuse it: Too long/);
  assert.equal(api.count('POST', '/v2/posts'), 0);
});

test('an error shows its own words and never the key', async () => {
  api.meddle = (call) =>
    call.method === 'POST' && call.pathname === '/v2/posts'
      ? api.refuse(400, 'unknown_field', `Bad field, Bearer ${KEY}`)
      : undefined;
  assert.equal(await go(), false);
  assert.match(text(), /Bad field, Bearer \[key\] \(400 unknown_field\)/);
  assert.match(text(), /req-1/);
  assert.ok(!text().includes(KEY));
});

test('list shows what waits and what holds it', async () => {
  await list(api.v2, { say });
  assert.match(text(), /Nothing is waiting/);
  await go();
  api.posts[1].platforms[0].hold = { reason: 'account_inactive' };
  api.posts.push({ ...api.posts[0], id: 'other', platforms: [{ accountId: 'elsewhere' }] });
  said = [];
  await list(api.v2, { say });
  assert.match(
    said[0],
    /^post-1 {2}Wed, Dec 16, 7:15 AM ET {2}instagram {2}scheduled {2}reel-2026-12-15-michigan-instagram$/,
  );
  assert.match(text(), /HELD: the account lost its connection/);
  assert.ok(!text().includes('other'));
});

test('cancel leaves alone what is out and what is not ours', async () => {
  await go();
  Object.assign(api.posts[0], { status: 'published' });
  assert.equal(await cancel(api.v2, 'post-1', { say }), false);
  api.posts[1].platforms[0].accountId = 'elsewhere';
  await assert.rejects(cancel(api.v2, 'post-2', { say }), /not one of @snowlightmap/);
  assert.equal(api.posts.length, 2);
});

test("result gives the link, or the platform's own reason", async () => {
  await go();
  Object.assign(api.posts[0], { status: 'published' });
  Object.assign(api.posts[0].platforms[0], {
    status: 'published',
    publishedAt: '2026-12-16T12:15:20Z',
    platformPostUrl: 'https://instagram.test/reel/1',
  });
  assert.equal(await result(api.v2, 'post-1', { say }), true);
  assert.match(text(), /out at Wed, Dec 16, 7:15 AM ET {2}https:\/\/instagram.test\/reel\/1/);
  Object.assign(api.posts[1], { status: 'failed' });
  Object.assign(api.posts[1].platforms[0], {
    status: 'failed',
    error: { message: 'It failed.', category: null, source: null },
    platformError: { code: null, subcode: null, reason: 'spam_risk', message: 'Try later' },
  });
  assert.equal(await resultAt(api.v2, 'reel-2026-12-15-michigan-tiktok', { say }), false);
  assert.match(text(), /tiktok itself: spam_risk, Try later/);
});

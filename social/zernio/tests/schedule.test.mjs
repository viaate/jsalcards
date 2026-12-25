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
let pauses;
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
  pauses = [];
});

const posts = async (change = () => {}) => {
  const made = plan();
  change(made.reels[0]);
  const { posts: good, problems } = await checkPlan(made, { folder, inspect, now: NOW });
  assert.deepEqual(problems, []);
  return good;
};
const send = async (url) => void puts.push(url);
const pause = async (ms) => void pauses.push(ms);
const go = async (change, yes = true) =>
  schedule(api.v2, await posts(change), { yes, say, send, pause });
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
  assert.match(text(), /puts "again": 1/);
  assert.equal(await go((reel) => (reel.tiktok.again = 1)), true);
  assert.equal(api.posts.length, 2);
});

/** Answers the first `times` calls of `method` to a path that ends in `end` with a 503. */
const busy = (method, end, times = 1) => {
  let left = times;
  api.meddle = (call) =>
    call.method === method && call.pathname.endsWith(end) && left-- > 0
      ? api.refuse(503, 'temporarily_unavailable', 'Busy.')
      : undefined;
};

test('a service that is busy for a moment costs no reel, and makes no second', async () => {
  for (const [method, end] of [
    ['POST', '/posts/validations'],
    ['POST', '/complete'],
    ['POST', '/v2/posts'],
  ]) {
    api = fakeZernio();
    busy(method, end);
    assert.equal(await go(), true, end);
    assert.equal(api.posts.length, 2);
  }
  // The look after the post was made fails: the post is there, and that is found.
  api = fakeZernio();
  let made = false;
  api.meddle = (call) => {
    if (call.method === 'POST' && call.pathname === '/v2/posts') made = true;
    else if (made && call.method === 'GET') {
      made = false;
      return api.refuse(500, 'internal_error', 'Broken.');
    }
    return undefined;
  };
  assert.equal(await go(), true);
  assert.equal(api.posts.length, 2);
  // Busy for good: told once, with the way on.
  api = fakeZernio();
  busy('POST', '/posts/validations', 99);
  assert.equal(await go(), false);
  assert.match(text(), /Busy\..*\n.*\n?.*Run the same command again: it never sends a second one/);
});

test('a post that is there but will not go out in time is no good answer', async () => {
  const [, more] = await posts();
  const spoil = async (change) => {
    api = fakeZernio();
    said = [];
    await go();
    change(api.posts[0]);
    said = [];
    assert.equal(await go(), false);
    assert.equal(api.posts.length, 2);
    assert.match(text(), /already there: post post-1 .*\n {2}But it will not go out as planned/);
    return text();
  };
  assert.equal(more.area, 'michigan');
  assert.match(await spoil((post) => (post.status = 'draft')), /"draft".*cancel post-1/);
  assert.match(await spoil((post) => (post.status = 'pending_approval')), /pending_approval/);
  const later = '2026-12-18T02:00:00.000Z';
  assert.match(await spoil((post) => (post.scheduledFor = later)), /Thu, Dec 17, 9:00 PM ET/);
  const hold = { reason: 'account_inactive' };
  assert.match(await spoil((post) => (post.platforms[0].hold = hold)), /lost its connection/);
  // One for an earlier time is that of a plan made in time.
  api = fakeZernio();
  await go();
  assert.equal(await go((reel) => (reel.at = '2026-12-16T08:30:00-05:00')), true);
});

test('a plan made anew with another area adds nothing to a full day', async () => {
  const day = async (...areas) => {
    const made = plan();
    const [reel] = made.reels;
    made.reels = areas.map((area, i) => ({
      ...reel,
      area,
      caption: `Closed.\n\n#snowday #${area}`,
      tiktok: { ...reel.tiktok, song: { ...reel.tiktok.song, clip: `748318139477067571${i}` } },
    }));
    const { posts: good, problems } = await checkPlan(made, { folder, inspect, now: NOW });
    assert.deepEqual(problems, []);
    said = [];
    return schedule(api.v2, good, { yes: true, say, send, pause });
  };
  const there = () => [...new Set(api.posts.map(({ externalId }) => externalId.split('-')[4]))];
  assert.equal(await day('michigan', 'indiana'), true);
  assert.equal(await day('michigan', 'missouri'), false);
  assert.match(text(), /Missouri on tiktok: not sent: .*michigan and indiana.*2 reels at most/);
  assert.deepEqual(there(), ['michigan', 'indiana']);
  // Another run sends its own while this one is at its upload.
  api = fakeZernio();
  let other = 0;
  api.meddle = (call) => {
    if (call.pathname.endsWith('/posts/validations') && other === 0) {
      for (const area of ['kentucky', 'ohio']) {
        api.posts.push({
          ...{ id: `other-${++other}`, status: 'scheduled', platforms: [] },
          externalId: `reel-2026-12-15-${area}-tiktok`,
        });
      }
    }
    return undefined;
  };
  assert.equal(await day('michigan', 'indiana'), false);
  assert.deepEqual(there(), ['kentucky', 'ohio']);
  // One that was made and is not right is there all the same.
  api = fakeZernio();
  assert.equal(await day('michigan'), true);
  api.posts.push({
    ...{ id: 'odd', status: 'draft', platforms: [], scheduledFor: '2026-12-16T12:15:00Z' },
    externalId: 'reel-2026-12-15-kentucky-instagram',
  });
  assert.equal(await day('kentucky', 'texas'), false);
  assert.ok(!there().includes('texas'));
  // One is there: another may come beside it, unless it shows the same schools.
  api = fakeZernio();
  assert.equal(await day('michigan'), true);
  assert.equal(await day('midwest'), false);
  assert.match(text(), /michigan shows some of the same schools/);
  assert.equal(await day('indiana'), true);
  // A region and a state in it that one plan chose together are fine.
  api = fakeZernio();
  assert.equal(await day('midwest', 'michigan'), true);
  assert.equal(await day('midwest', 'michigan'), true);
  assert.equal(api.posts.length, 4);
});

test('a post stopped by a person is left so, and another run is waited for', async () => {
  await go();
  await cancel(api.v2, 'post-2', { say });
  said = [];
  assert.equal(await go(), false);
  assert.match(text(), /somebody cancelled it. Leave it so.\n {2}Only a person/);
  assert.deepEqual(pauses, [10_000]);
  // The other run's post shows up while this one waits.
  const [other] = api.posts;
  api.posts = [];
  const late = async () => void api.posts.push(other);
  said = [];
  const [instagram] = await posts();
  assert.equal(await schedule(api.v2, [instagram], { yes: true, say, send, pause: late }), true);
  assert.match(text(), /already there: post post-1/);
  assert.equal(api.posts.length, 1);
});

test('one account cut off stops the plan and names the way for the other', async () => {
  api.accounts[1].status = 'disconnected';
  await assert.rejects(go(), /tiktok is not connected.*\nNothing was sent\..*take "tiktok" out/s);
  assert.equal(api.posts.length, 0);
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

test('a reel deleted in the app can be sent again, once Zernio saw it or a person says so', async () => {
  await go();
  const out = (post) => {
    post.status = 'published';
    Object.assign(post.platforms[0], { status: 'published', platformPostId: '7' });
  };
  api.posts.forEach(out);
  const other = (more) => (reel) => {
    Object.assign(reel.tiktok, more);
    reel.tiktok.song.clip = '7483181394770675714';
  };
  // Nobody says it is gone: it is out, and the line says how to go on.
  assert.equal(await go(other({ again: 1 })), true);
  assert.equal(api.posts.length, 2);
  assert.match(text(), /post-2 is published. Not sent again.\n.*"gone": "post-2" and "again": 1/);
  // Saying so without a new try sends nothing either, nor does another post's id.
  assert.equal(await go(other({ gone: 'post-2' })), false);
  assert.match(text(), /post-2 for it was deleted on the platform\n.*"again": 1/);
  assert.equal(await go(other({ gone: 'post-1', again: 1 })), true);
  assert.equal(api.posts.length, 2);
  assert.equal(await go(other({ gone: 'post-2', again: 1 })), true);
  assert.equal(api.posts.length, 3);
  assert.equal(api.posts[2].platforms[0].platformOptions.musicSoundInfo.musicSoundId.at(-1), '4');
  // The new one is there now, and is not made twice.
  assert.equal(await go(other({ gone: 'post-2', again: 1 })), true);
  assert.equal(api.posts.length, 3);
  // Later Zernio sees for itself that a post was taken down.
  out(api.posts[2]);
  api.posts[1].platforms[0].removedFromPlatformAt = '2026-12-16T15:00:00Z';
  api.posts[2].platforms[0].removedFromPlatformAt = '2026-12-16T15:00:00Z';
  assert.equal(await go(other({ again: 1 })), false);
  assert.match(text(), /"again": 2/);
  assert.equal(await go(other({ again: 2 })), true);
  assert.equal(api.posts.length, 4);
});

test('a post that still waits is never called gone', async () => {
  await go();
  assert.equal(await go((reel) => Object.assign(reel.tiktok, { gone: 'post-2', again: 1 })), false);
  assert.match(text(), /is gone, but it is scheduled\. .*cancel post-2/);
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

test('list tells of the reels that failed in the last days', async () => {
  await go();
  Object.assign(api.posts[1], { status: 'failed' });
  Object.assign(api.posts[1].platforms[0], {
    status: 'failed',
    error: { message: 'The song is not available.' },
  });
  const at = async (time) => {
    said = [];
    assert.equal(await list(api.v2, { say, now: Date.parse(time) }), true);
    return text();
  };
  assert.match(
    await at('2026-12-17T19:00:00-05:00'),
    /Did not go out:\n.*michigan-tiktok.*\n.*\n {2}why: The song is not available/,
  );
  assert.doesNotMatch(await at('2026-12-20T19:00:00-05:00'), /Did not go out/);
});

test('a post past its time and not out is late, and no good result', async () => {
  await go();
  const at = async (time) => {
    said = [];
    return result(api.v2, 'post-1', { say, now: Date.parse(time) });
  };
  assert.equal(await at('2026-12-16T07:20:00-05:00'), true);
  assert.equal(await at('2026-12-16T07:30:00-05:00'), false);
  assert.match(text(), /LATE: due Wed, Dec 16, 7:15 AM ET and not out\..*cancel post-1/);
  api.posts[0].scheduledFor = null;
  assert.equal(await at('2026-12-16T07:30:00-05:00'), true);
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

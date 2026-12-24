import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { STAND_IN } from '../client.mjs';
import { bodyOf } from '../post.mjs';
import { explain } from '../say.mjs';
import { songsFor, tiktoks } from '../used.mjs';
import { fakeZernio, KEY } from './fake.mjs';

const songs = ['100000000000000001', '100000000000000002', '100000000000000003'].map((clip) => ({
  clip,
  name: `Song ${clip.at(-1)}`,
}));
const day = '2027-01-06';

let api;
beforeEach(() => {
  api = fakeZernio();
});

/** Sends one reel as the tool does. */
async function send(slot, at, song, platform = 'tiktok') {
  const post = { slot, platform, caption: 'Words', at, song: { ...song, startMs: 0, endMs: 9000 } };
  const body = bodyOf(post, { url: 'https://media.test/1.mp4', accountId: `acc-${platform}` });
  return api.v2.posts.createPost({ body, headers: { 'idempotency-key': `${slot}-0` } });
}

const pick = async (areas, on = day) => {
  const chosen = songsFor(songs, await tiktoks(api.v2), { day: on, areas });
  return areas.map((area) => chosen[area].name);
};

test('the songs that went out are read from the posts, and none comes again too soon', async () => {
  assert.deepEqual(await pick(['michigan']), ['Song 1']);
  // Sent in another order than they go out.
  await send('reel-2027-01-05-ohio-tiktok', '2027-01-06T12:15:00Z', songs[1]);
  await send('reel-2027-01-04-ohio-tiktok', '2027-01-05T12:15:00Z', songs[0]);
  await send('reel-2027-01-05-ohio-instagram', '2027-01-06T12:15:00Z', songs[2], 'instagram');
  assert.deepEqual(
    (await tiktoks(api.v2)).map(({ clip }) => clip),
    [songs[0].clip, songs[1].clip],
  );
  assert.deepEqual(await pick(['michigan']), ['Song 3']);
});

test('each reel of a day has a song of its own', async () => {
  await send('reel-2027-01-04-ohio-tiktok', '2027-01-05T12:15:00Z', songs[0]);
  assert.deepEqual(await pick(['michigan', 'indiana']), ['Song 2', 'Song 3']);
});

test('a reel that is there already keeps its song on a machine that knows nothing', async () => {
  await send('reel-2027-01-06-michigan-tiktok', '2027-01-07T12:15:00Z', songs[1]);
  assert.deepEqual(await pick(['michigan', 'indiana']), ['Song 2', 'Song 1']);
});

test('a song TikTok turned down is not the next one to try', async () => {
  const slot = 'reel-2027-01-06-michigan-tiktok';
  await send(slot, '2027-01-07T12:15:00Z', songs[0]);
  Object.assign(api.posts[0], { status: 'failed' });
  Object.assign(api.posts[0].platforms[0], { status: 'failed' });
  assert.deepEqual(await pick(['michigan']), ['Song 2']);
});

test('another song can be asked for, whatever is there', async () => {
  const slot = 'reel-2027-01-06-michigan-tiktok';
  await send(slot, '2027-01-07T12:15:00Z', songs[1]);
  const held = await tiktoks(api.v2);
  const chosen = songsFor(songs, held, { day, areas: ['michigan'], not: songs[1].clip });
  assert.equal(chosen.michigan.name, 'Song 1');
  // Not there: nothing went out yet with the song that is not wanted.
  const next = songsFor(songs, [], { day, areas: ['michigan'], not: songs[0].clip });
  assert.equal(next.michigan.name, 'Song 2');
});

test('a TikTok that names no song does no harm, and is told', async () => {
  await send('by-hand', '2027-01-05T12:15:00Z', songs[0]);
  delete api.posts[0].platforms[0].platformOptions;
  assert.equal((await tiktoks(api.v2))[0].clip, null);
  assert.deepEqual(await pick(['michigan']), ['Song 1']);
});

test('with every song refused it says so', () => {
  const none = songs.map((song) => ({ ...song, refused: true }));
  assert.throws(() => songsFor(none, [], { day, areas: ['michigan'] }), /Every song/);
});

test('the key is sent when there is one, else a stand-in the network can replace', async () => {
  await tiktoks(api.v2);
  assert.equal(api.calls[0].headers.get('authorization'), `Bearer ${KEY}`);
  const bare = fakeZernio({ env: {} });
  await tiktoks(bare.v2);
  assert.equal(bare.calls[0].headers.get('authorization'), `Bearer ${STAND_IN}`);
});

test('without a key anywhere it says that in one sentence', async () => {
  const bare = fakeZernio({ env: {} });
  bare.meddle = () => bare.refuse(401, 'invalid_credentials', 'Invalid API key.');
  const error = await tiktoks(bare.v2).catch((thrown) => thrown);
  assert.match(explain(error, {}), /^Zernio's key is missing in both places: [^\n]+\.$/);
  // With a key of its own, and for an account that lost its connection, Zernio's words stand.
  assert.match(explain(error, { ZERNIO_API_KEY: KEY }), /^Invalid API key\. \(401 invalid_cred/);
  bare.meddle = () => bare.refuse(401, 'reconnect_required', 'Reconnect it.');
  const lost = await tiktoks(bare.v2).catch((thrown) => thrown);
  assert.match(explain(lost, {}), /^Reconnect it\./);
});

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { bodyOf } from '../post.mjs';
import { explain } from '../say.mjs';
import { onLists } from '../songs.mjs';
import { songsFor, tiktoks, unnamed } from '../used.mjs';
import { fakeZernio, KEY } from './fake.mjs';

const songs = ['100000000000000001', '100000000000000002', '100000000000000003'].map((clip) => ({
  clip,
  name: `Song ${clip.at(-1)}`,
  artist: 'Somebody',
  lists: ['US 13', `${['CA', 'GB', 'DE'][clip.at(-1) - 1]} 40`],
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
  const chosen = await songsFor(songs, await tiktoks(api.v2), { day: on, areas });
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
  const chosen = await songsFor(songs, held, { day, areas: ['michigan'], not: [songs[1].clip] });
  assert.equal(chosen.michigan.name, 'Song 1');
  // Not there: nothing went out yet with the song that is not wanted.
  const next = await songsFor(songs, [], { day, areas: ['michigan'], not: [songs[0].clip] });
  assert.equal(next.michigan.name, 'Song 2');
  // Nor one another reel of the day has.
  const not = [songs[0].clip, songs[1].clip];
  const third = await songsFor(songs, [], { day, areas: ['michigan'], not });
  assert.equal(third.michigan.name, 'Song 3');
});

/** The song for Michigan, with TikTok's lists as they are. */
const listed = async (log = []) => {
  const held = log.map((song) => ({ slot: null, dead: false, clip: song.clip }));
  const onList = onLists(api.zernio);
  return (await songsFor(songs, held, { day, areas: ['michigan'], onList })).michigan;
};
const [one, two, three] = songs.map(({ clip }) => clip);

test('a song TikTok still lists goes before one that is on none of its lists any more', async () => {
  api.lists = { US: ['9'], CA: ['9'], GB: [two], DE: [three] };
  const { name, look } = await listed();
  assert.deepEqual([name, look], ['Song 2', undefined]);
  // Each list is read once, and none that is not needed.
  assert.equal(api.calls.filter((c) => c.pathname.endsWith('commercial-music')).length, 3);
  // On its first list: no other is asked for.
  api.lists = { US: [one] };
  assert.equal((await listed()).look, undefined);
});

test('when none is listed any more the next one is taken, and a person is told', async () => {
  api.lists = { US: ['9'], CA: ['9'], GB: ['9'], DE: ['9'] };
  const { name, look } = await listed();
  assert.equal(name, 'Song 1');
  assert.match(look.join(), /"Song 1" by Somebody is on none of the lists/);
  // Only songs whose turn it is: one that went out last time does not come again for being listed.
  api.lists = { US: ['9'], CA: ['9'], GB: [two], DE: ['9'] };
  assert.equal((await listed([songs[0], songs[2], songs[1]])).name, 'Song 1');
});

test('a list that does not read takes no song out', async () => {
  api.lists = { CA: ['9'] };
  const { name, look } = await listed();
  assert.equal(name, 'Song 1');
  assert.match(look.join(), /did not read/);
});

test('a list that never answers is waited for once', async () => {
  api.meddle = (call) =>
    call.pathname.endsWith('commercial-music') ? new Promise(() => {}) : undefined;
  const onList = onLists(api.zernio, 30);
  // Something has to keep node awake: a real request would.
  const awake = setTimeout(() => {}, 5000);
  const { michigan } = await songsFor(songs, [], { day, areas: ['michigan'], onList });
  clearTimeout(awake);
  assert.match(michigan.look.join(), /did not read/);
  assert.equal(api.calls.filter((c) => c.pathname.endsWith('commercial-music')).length, 1);
});

test('lists that answer are all read, however long they take together', async () => {
  api.lists = { US: ['9'], CA: ['9'], GB: ['9'], DE: [three] };
  api.meddle = (call) =>
    call.pathname.endsWith('commercial-music')
      ? new Promise((done) => setTimeout(done, 40))
      : undefined;
  const onList = onLists(api.zernio, 100);
  const { michigan } = await songsFor(songs, [], { day, areas: ['michigan'], onList });
  assert.deepEqual([michigan.name, michigan.look], ['Song 3', undefined]);
});

test('an account that lost its connection is named before the long work', async () => {
  api.accounts[1].status = 'disconnected';
  assert.match((await listed()).look.join(), /did not read \(@snowlightmap on tiktok is not conn/);
});

test('a TikTok that names no song does no harm, and is told', async () => {
  await send('by-hand', '2027-01-05T12:15:00Z', songs[0]);
  delete api.posts[0].platforms[0].platformOptions;
  assert.equal((await tiktoks(api.v2))[0].clip, null);
  assert.deepEqual(await pick(['michigan']), ['Song 1']);
  assert.match(unnamed(await tiktoks(api.v2)), /these TikToks play.*: by-hand\. .*--used/);
  assert.equal(unnamed([{ slot: 'x', clip: '1' }]), null);
});

test('with every song refused it says so', async () => {
  const none = songs.map((song) => ({ ...song, refused: true }));
  await assert.rejects(songsFor(none, [], { day, areas: ['michigan'] }), /Every song/);
});

test('a key the network adds wrongly is told from an account that lost its connection', async () => {
  const env = { ZERNIO_KEY_FROM_PROXY: '1', HTTPS_PROXY: 'http://127.0.0.1:1' };
  const bare = fakeZernio({ env });
  bare.meddle = () => bare.refuse(401, 'invalid_credentials', 'Invalid API key.');
  const error = await tiktoks(bare.v2).catch((thrown) => thrown);
  assert.match(
    explain(error, env),
    /^The network adds no key for api\.zernio\.com and zernio\.com[^\n]+\.$/,
  );
  // With a key of its own, and for an account that lost its connection, Zernio's words stand.
  assert.match(explain(error, { ZERNIO_API_KEY: KEY }), /^Invalid API key\. \(401 invalid_cred/);
  bare.meddle = () => bare.refuse(401, 'reconnect_required', 'Reconnect it.');
  const lost = await tiktoks(bare.v2).catch((thrown) => thrown);
  assert.match(explain(lost, env), /^Reconnect it\./);
});

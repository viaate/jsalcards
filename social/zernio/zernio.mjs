// Posts to Instagram and TikTok through Zernio (API v2). A tool to run by hand: the site never loads it.
// The key comes from ZERNIO_API_KEY in the .env file at the top of the repository, which git ignores, or
// with ZERNIO_KEY_FROM_PROXY=1 from a network that adds it by itself (client.mjs).
// The runbook for the storm reels is docs/reels.md.
//
//   npm run zernio -- check <plan.json>
//   npm run zernio -- schedule <plan.json> [--yes]
//   npm run zernio -- list
//   npm run zernio -- cancel <postId>
//   npm run zernio -- result <postId>
//   npm run zernio -- result <closing day> <area>
//   npm run zernio -- songs <folder>
//   npm run zernio -- next-songs <closing day> <area> [<area>] [--not <clip>]... [--used <clip>,<clip>]
//
//   npm run zernio -- accounts
//   npm run zernio -- connect instagram
//   npm run zernio -- connection <connectionId>
//   npm run zernio -- upload <file.jpg or file.mp4>
//   npm run zernio -- draft instagram <image or video URL> "<caption>"
//   npm run zernio -- publish <postId>
//
// "schedule" sends only with --yes. A post made with "draft" goes out only with "publish" and its id.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { placeOf } from '../../web/video/place.ts';
import { throughProxy } from '../../web/video/proxy.ts';
import { accountFor, mustBeOurs, ours } from './accounts.mjs';
import { clientOf, fromProxy, noKey } from './client.mjs';
import { inspect } from './file.mjs';
import { morningAfter, PLATFORMS, readPlan } from './plan.mjs';
import { slotOf } from './post.mjs';
import { explain, redact } from './say.mjs';
import { schedule, upload } from './schedule.mjs';
import { onLists, songs } from './songs.mjs';
import { songsFor, tiktoks, unnamed } from './used.mjs';
import { cancel, list, report, result, resultAt } from './watch.mjs';

const BACK = 'https://snowlightmap.com/';
const TYPES = { '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };

const say = (line) => console.log(redact(line));

function fail(message) {
  throw new Error(message);
}

let client;
function zernio() {
  client ??= clientOf(process.env);
  return client;
}

/** A path as typed: npm runs this from its own folder and keeps the caller's in INIT_CWD. */
function path(typed, what) {
  if (!typed) fail(`Give ${what}.`);
  return resolve(process.env.INIT_CWD ?? process.cwd(), typed);
}

function platform(name) {
  if (!PLATFORMS.includes(name)) fail(`Name one of: ${PLATFORMS.join(', ')}.`);
  return name;
}

/** Checks a plan and says what it found. Gives its posts, or null when it may not go. */
async function checked(typed) {
  const { posts, problems, notes } = await readPlan(path(typed, 'the plan file'), { inspect });
  for (const note of notes) say(`Look at: ${note}`);
  for (const problem of problems) say(`WRONG: ${problem}`);
  if (problems.length > 0) say(`${problems.length} to mend. Nothing was sent.`);
  return problems.length > 0 ? null : posts;
}

const commands = {
  async check(plan) {
    const posts = await checked(plan);
    if (posts !== null) say(`The plan is good: ${posts.length} posts. Nothing was sent.`);
    return posts !== null;
  },
  async schedule(...words) {
    const plans = words.filter((w) => !w.startsWith('--'));
    const wrong = words.filter((w) => w.startsWith('--') && w !== '--yes');
    if (plans.length !== 1 || wrong.length > 0) fail('Use: schedule <plan.json> [--yes]');
    const posts = await checked(plans[0]);
    return posts !== null && schedule(zernio().v2, posts, { yes: words.includes('--yes'), say });
  },
  list: () => list(zernio().v2, { say }),
  cancel: (postId) => cancel(zernio().v2, postId ?? fail('Give the id of the post.'), { say }),
  async result(first, area) {
    if (!first) fail('Give the id of the post, or the closing day and the area.');
    if (area === undefined) return result(zernio().v2, first, { say });
    if (morningAfter(first) === null) fail('Give the closing day like 2026-12-15.');
    const { slug } = placeOf(area);
    let good = true;
    for (const name of PLATFORMS) {
      if (!(await resultAt(zernio().v2, slotOf(first, slug, name), { say }))) good = false;
    }
    return good;
  },
  songs: (folder) => songs(zernio(), path(folder, 'a folder for the lists'), { say }),
  async 'next-songs'(...words) {
    const { values, positionals } = parseArgs({
      args: words,
      allowPositionals: true,
      options: {
        // Songs that are not to come now: the ones the day's other reels have, and one not wanted.
        not: { type: 'string', multiple: true },
        // The clips that went out, the oldest first, instead of asking Zernio.
        used: { type: 'string' },
      },
    });
    const [day, ...names] = positionals;
    if (morningAfter(day) === null || names.length === 0)
      fail('Give the closing day like 2026-12-15, then the areas.');
    const areas = names.map((name) => placeOf(name).slug);
    const held =
      values.used === undefined
        ? await tiktoks(zernio().v2)
        : values.used.split(',').map((clip) => ({ slot: null, dead: false, clip }));
    const list = JSON.parse(readFileSync(new URL('songs.json', import.meta.url), 'utf8'));
    const onList = values.used === undefined ? onLists(zernio()) : undefined;
    const chosen = await songsFor(list, held, { day, areas, not: values.not, onList });
    const line = unnamed(held);
    if (line !== null) {
      const [first] = areas;
      chosen[first] = { ...chosen[first], look: [...(chosen[first].look ?? []), line] };
    }
    // The songs alone, for web/video/reels.ts reads them.
    say(JSON.stringify(chosen));
  },

  async accounts() {
    const { data } = await zernio().v2.accounts.listAccounts();
    if (!data.length) say('No account is connected yet.');
    for (const a of data) say(`${a.platform} ${a.username ?? ''} ${a.id} ${a.status}`);
  },
  async connect(name) {
    const { v2 } = zernio();
    const { data } = await v2.profiles.listProfiles();
    const profile =
      data.find((p) => p.isDefault) ??
      data[0] ??
      (await v2.profiles.createProfile({ body: { name: 'Snowlight' } }));
    const started = await v2.connections.createConnection({
      body: { platform: platform(name), profileId: profile.id, redirectUrl: BACK },
    });
    say(`Connection ${started.id}. Open this and approve:\n${started.authUrl}`);
  },
  async connection(connectionId) {
    const c = await zernio().v2.connections.getConnection({ path: { connectionId } });
    say(
      `${c.platform} ${c.status} ${c.accountIds.join(' ')} ${c.error ? JSON.stringify(c.error) : ''}`,
    );
  },
  async upload(typed) {
    const file = path(typed, 'a .jpg or .mp4 file');
    say(await upload(zernio().v2, file, TYPES[extname(file)] ?? fail('Give a .jpg or .mp4 file.')));
  },
  async draft(name, url, content) {
    if (!/^https:\/\//.test(url ?? '')) fail('Give a public https address of the image or video.');
    if (!content) fail('Give the caption.');
    const { v2 } = zernio();
    const account = accountFor(await ours(v2), platform(name));
    const type = /\.(mp4|mov)(\?|$)/i.test(url) ? 'video' : 'image';
    const post = await v2.posts.createPost({
      body: {
        content,
        mediaItems: [{ type, url }],
        platforms: [{ platform: name, accountId: account.id }],
        isDraft: true,
      },
      headers: { 'idempotency-key': randomUUID() },
    });
    say(`Draft ${post.id} (${post.status}). Nothing is public yet.`);
  },
  async publish(postId) {
    if (!postId) fail('Give the id of the draft.');
    const { v2 } = zernio();
    const before = await v2.posts.getPost({ path: { postId } });
    if (before.status !== 'draft')
      fail(`Post ${postId} is "${before.status}", not a draft. Nothing was sent.`);
    mustBeOurs(before, await ours(v2));
    // publishNow alone leaves it a draft: isDraft wins over it.
    await v2.posts.updatePost({ path: { postId }, body: { isDraft: false, publishNow: true } });
    return report(await v2.posts.getPost({ path: { postId } }), { say });
  },
};

// Where the network adds the key, everything goes through its proxy.
if (fromProxy(process.env) && noKey(process.env) === null) throughProxy();
const [command, ...rest] = process.argv.slice(2);
try {
  if (!Object.hasOwn(commands, command ?? ''))
    fail(`Use one of: ${Object.keys(commands).join(', ')}.`);
  if ((await commands[command](...rest)) === false) process.exitCode = 1;
} catch (error) {
  console.error(explain(error));
  process.exitCode = 1;
}

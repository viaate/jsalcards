// Turns the posts of a checked plan into scheduled posts at Zernio, never the same slot twice:
//
// 1. Zernio is asked what it holds for the slot before the upload, and once more before the post.
// 2. The post carries the slot's idempotency key, so of two runs at the same moment one is refused.
// 3. The answer is read: the right time, really scheduled, and alone in its slot.
//
// And a day has two reels at most, also when two runs planned it differently: what Zernio holds of the
// day is read first.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { placeOf } from '../../web/video/place.ts';
import { accountFor, NAME, ours } from './accounts.mjs';
import { AREAS } from './plan.mjs';
import { areaIn, bodyOf, keyOf } from './post.mjs';
import { explain, rootOf, when } from './say.mjs';
import { isDead, isOut, postsAt } from './slots.mjs';
import { holdsOf } from './watch.mjs';

/** The upload address works for an hour; the file is small, so ten minutes is plenty. */
const PUT_MS = 10 * 60_000;
const TRIES = 3;
/** How long to wait before a reel is tried again after no answer or a passing one, in ms. */
const PAUSES = [5_000, 15_000];
/** How long another run may take to show the post it is sending. */
const TWIN_MS = 10_000;

/** An error that another try would only meet again. */
class Final extends Error {}

/** Whether Zernio may answer another time: too busy, broken, or not reached. */
const passes = (error) =>
  !(error instanceof Final) && (!error.status || error.status === 429 || error.status >= 500);

/** Why a post is no more. */
const ended = (post) =>
  isOut(post)
    ? 'was deleted on the platform'
    : `failed: ${post.platforms.map((leg) => leg.error?.message).find(Boolean) ?? 'no reason given'}`;

/** Puts bytes at Zernio's upload address: signed as it is, so no key ever goes with them. */
export async function put(url, bytes, contentType) {
  for (let attempt = 1; ; attempt++) {
    let said;
    try {
      const answer = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': contentType },
        body: bytes,
        signal: AbortSignal.timeout(PUT_MS),
      });
      if (answer.ok) return;
      said = `${answer.status}`;
      if (answer.status < 500) attempt = TRIES;
    } catch (error) {
      said = rootOf(error).message;
    }
    if (attempt >= TRIES)
      throw new Final(
        `The upload to ${new URL(url).host} was refused: ${said}. Nothing was posted for it.`,
      );
  }
}

/** Uploads one file and gives its address. An upload no post uses is deleted after 7 days. */
export async function upload(v2, file, contentType, send = put) {
  const bytes = await readFile(file);
  const up = await v2.media.createMediaUpload({
    body: { filename: basename(file), contentType, size: bytes.length },
    headers: { 'idempotency-key': randomUUID() },
  });
  await send(up.uploadUrl, bytes, contentType);
  return (await v2.media.completeMediaUpload({ path: { uploadId: up.id } })).url;
}

/** What of a post already there is not as `post` wants it, so that it would not go out in time. */
function amiss(there, post) {
  const wrong = [];
  if (!['scheduled', 'publishing', 'published'].includes(there.status))
    wrong.push(`it is "${there.status}", not scheduled`);
  // An earlier time is one of a plan made earlier, and right.
  if (Date.parse(there.scheduledFor) > Date.parse(post.at) + 60_000)
    wrong.push(`its time is ${when(there.scheduledFor)}, not ${when(post.at)}`);
  return [...wrong, ...there.platforms.flatMap(holdsOf)];
}

/** Why the slot takes no post now, or null when it is free. */
async function taken(v2, post) {
  const { live, dead } = await postsAt(v2, post.slot, post.gone);
  const [there] = live;
  if (there !== undefined) {
    // A person says it is deleted, and it was never out: it may still go out.
    if (there.id === post.gone) {
      return {
        ok: false,
        text: `the plan says post ${there.id} is gone, but it is ${there.status}. Not sent again. One that is not out yet is stopped with: cancel ${there.id}`,
      };
    }
    const how = isOut(there)
      ? `\n  Deleted it in the app to send another? Put "gone": "${there.id}" and "again": ${dead.length + 1} beside its "file" in the plan, and run this again.`
      : '';
    // One with a link is out, whatever its status says.
    const out = there.platforms.some((leg) => leg.platformPostId || leg.platformPostUrl);
    const wrong = isOut(there) || out ? [] : amiss(there, post);
    const time = isOut(there) ? '' : `, for ${when(there.scheduledFor)}`;
    const text = `already there: post ${there.id} is ${there.status}${time}. Not sent again.${how}`;
    if (wrong.length === 0) return { ok: true, text };
    return {
      ok: false,
      text: `${text}\n  But it will not go out as planned: ${wrong.join('; ')}. Mend that, or stop it with: cancel ${there.id}`,
    };
  }
  if (dead.length > post.again) {
    return {
      ok: false,
      text: `post ${dead[0].id} for it ${ended(dead[0])}\n  Mend that, put "again": ${dead.length} beside its "file" in the plan, and run this again.`,
    };
  }
  return null;
}

async function create(v2, post, account, { send, pause, full }) {
  const url = await upload(v2, post.file, 'video/mp4', send);
  const body = bodyOf(post, { url, accountId: account.id });
  const verdict = await v2.posts.validatePost({ body });
  const wrong = verdict.issues.filter((i) => i.severity === 'error');
  if (!verdict.valid || wrong.length > 0) {
    throw new Final(
      `Zernio would refuse it: ${wrong.map((i) => i.message).join('; ') || 'it gave no reason'}. Nothing was posted for it.`,
    );
  }
  const meanwhile = await taken(v2, post);
  if (meanwhile !== null) return meanwhile;
  const no = await full(post);
  if (no !== null) return no;
  let made;
  try {
    made = await v2.posts.createPost({ body, headers: { 'idempotency-key': keyOf(post) } });
  } catch (error) {
    // Refused as a twin, or the answer was lost: what Zernio holds now says which.
    const reused = error.code === 'idempotency_key_reused';
    if (reused) await pause(TWIN_MS);
    const after = await taken(v2, post).catch(() => null);
    if (after !== null) return after;
    if (reused) {
      return {
        ok: false,
        text: `a post for it was sent within the last 24 hours and is gone now: somebody cancelled it. Leave it so.\n  Only a person who wants it back puts "again": ${post.again + 1} beside its "file" in the plan, and runs this again.`,
      };
    }
    throw error;
  }
  return read(v2, post, made);
}

async function read(v2, post, made) {
  const wrong = [];
  if (!['scheduled', 'publishing', 'published'].includes(made.status))
    wrong.push(`it is "${made.status}", not scheduled`);
  if (Date.parse(made.scheduledFor) !== Date.parse(post.at))
    wrong.push(`its time is ${when(made.scheduledFor)}, not ${when(post.at)}`);
  if (made.externalId !== post.slot)
    wrong.push('it lost its name, so a second run would not find it');
  const { live } = await postsAt(v2, post.slot, post.gone);
  const twins = live.filter((p) => p.id !== made.id).map((p) => p.id);
  if (twins.length > 0) wrong.push(`the same reel is there twice (${twins.join(', ')})`);
  const warnings = (made.warnings ?? []).map((w) => `\n  Zernio warns: ${w}`).join('');
  if (wrong.length > 0) {
    return {
      ok: false,
      text: `post ${made.id} was made, but ${wrong.join('; ')}. Stop it with: cancel ${made.id}${warnings}`,
    };
  }
  return {
    ok: true,
    text: `post ${made.id} is ${made.status} for ${when(made.scheduledFor)}.${warnings}`,
  };
}

/** What a person looks at before the yes. */
function show(post, account) {
  const { seen, song } = post;
  const lines = [
    `${post.place} on ${post.platform} (@${account.username}), ${when(post.at)}`,
    `  file: ${post.file} (${seen.width}x${seen.height}, ${seen.seconds.toFixed(1)} s, ${(seen.size / 1e6).toFixed(1)} MB, ${seen.audio === null ? 'silent' : 'with sound'})`,
  ];
  if (post.platform === 'tiktok')
    lines.push(
      `  song: ${song.name} by ${song.artist}, ${song.startMs / 1000} to ${song.endMs / 1000} s`,
    );
  if (post.platform === 'instagram')
    lines.push(
      `  AI label: ${post.syntheticVoice ? 'on (the voice is made by a computer)' : 'off'}`,
    );
  const body = bodyOf(post, {
    url: `(the address of ${basename(post.file)} once uploaded)`,
    accountId: account.id,
  });
  lines.push(
    `  Idempotency-Key: ${keyOf(post)}`,
    JSON.stringify(body, null, 2).replaceAll(/^/gm, '  '),
  );
  return lines.join('\n');
}

/**
 * Why no reel of `post`'s area may go beside those that are there for its day, or null. Another run
 * may have planned the day anew and found other areas. `planned` are the areas of this plan.
 */
function crowded(post, live, planned) {
  const others = [...live].filter((area) => !planned.has(area));
  if (live.has(post.area) || others.length === 0) return null;
  const { states } = placeOf(post.area);
  const same = others.find((area) => [...placeOf(area).states].some((state) => states.has(state)));
  if (same === undefined && live.size < AREAS) return null;
  const why =
    same === undefined
      ? `a day has ${AREAS} reels at most`
      : `${same} shows some of the same schools`;
  return `not sent: another plan of ${post.day} has reels of ${[...live].join(' and ')} there already, and ${why}. Look at "list"; keep the ones that are there.`;
}

/** The areas Zernio holds a reel of for `day`: waiting, or out. */
async function areasOn(v2, day) {
  const areas = new Set();
  for await (const post of v2.posts.listPostsAll({ query: { includeHidden: true, limit: 100 } })) {
    const area = areaIn(post.externalId, day);
    if (area !== null && !isDead(post)) areas.add(area);
  }
  return areas;
}

/** The account of each post, all of them known before the first post goes. */
function targetsOf(accounts, posts) {
  return posts.map((post) => {
    try {
      return { post, account: accountFor(accounts, post.platform) };
    } catch (error) {
      const others = posts.some(({ platform }) => platform !== post.platform);
      const way = others
        ? ` To send the others without it, take "${post.platform}" out of each reel in the plan and run this again.`
        : '';
      throw new Error(`${error.message}\nNothing was sent.${way}`, { cause: error });
    }
  });
}

/**
 * Schedules `posts`. Without `yes` it only reads and prints. Gives true when nothing is left to do.
 * One post that fails does not hold back the others.
 */
export async function schedule(v2, posts, { yes, say, send = put, pause = wait }) {
  // Every account is checked before the first post goes, so a plan is never half sent for that.
  const targets = targetsOf(await ours(v2), posts);
  const planned = new Set(posts.map(({ area }) => area));
  /** Read before the upload and again before the post: another run may be sending right now. */
  const full = async (post) => {
    const text = crowded(post, await areasOn(v2, post.day), planned);
    return text === null ? null : { ok: false, text };
  };
  /** Asks Zernio what is there before each try, so a second try never makes a second post. */
  const settle = async (post, account) => {
    for (let go = 0; ; go++) {
      try {
        const before = await taken(v2, post);
        if (before !== null) return before;
        const no = await full(post);
        if (no !== null || !yes) return no;
        return await create(v2, post, account, { send, pause, full });
      } catch (error) {
        if (!passes(error) || PAUSES[go] === undefined) throw error;
        await pause(PAUSES[go]);
      }
    }
  };
  let good = true;
  for (const { post, account } of targets) {
    const label = `${post.place} on ${post.platform}`;
    try {
      const result = await settle(post, account);
      if (result === null) {
        say(`${show(post, account)}\n`);
        continue;
      }
      if (!result.ok) good = false;
      say(`${label}: ${result.text}`);
    } catch (error) {
      good = false;
      const again = passes(error)
        ? '\n  Run the same command again: it never sends a second one.'
        : '';
      say(`${label}: ${explain(error)}${again}`);
    }
  }
  if (!yes) say(`Nothing was sent. To send it to @${NAME}, run the same command with --yes.`);
  return good;
}

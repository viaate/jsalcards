// Turns the posts of a checked plan into scheduled posts at Zernio, never the same slot twice:
//
// 1. Zernio is asked what it holds for the slot before the upload, and once more before the post.
// 2. The post carries the slot's idempotency key, so of two runs at the same moment one is refused.
// 3. The answer is read: the right time, really scheduled, and alone in its slot.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { accountFor, NAME, ours } from './accounts.mjs';
import { bodyOf, keyOf } from './post.mjs';
import { explain, when } from './say.mjs';
import { isOut, postsAt } from './slots.mjs';

/** The upload address works for an hour; the file is small, so ten minutes is plenty. */
const PUT_MS = 10 * 60_000;
const TRIES = 3;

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
      said = error.cause?.message ?? error.message;
    }
    if (attempt >= TRIES)
      throw new Error(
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
    return {
      ok: true,
      text: `already there: post ${there.id} is ${there.status}. Not sent again.${how}`,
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

async function create(v2, post, account, send) {
  const url = await upload(v2, post.file, 'video/mp4', send);
  const body = bodyOf(post, { url, accountId: account.id });
  const verdict = await v2.posts.validatePost({ body });
  const wrong = verdict.issues.filter((i) => i.severity === 'error');
  if (!verdict.valid || wrong.length > 0) {
    throw new Error(
      `Zernio would refuse it: ${wrong.map((i) => i.message).join('; ') || 'it gave no reason'}. Nothing was posted for it.`,
    );
  }
  const meanwhile = await taken(v2, post);
  if (meanwhile !== null) return meanwhile;
  let made;
  try {
    made = await v2.posts.createPost({ body, headers: { 'idempotency-key': keyOf(post) } });
  } catch (error) {
    // Refused as a twin, or the answer was lost: what Zernio holds now says which.
    const after = await taken(v2, post).catch(() => null);
    if (after?.ok) return after;
    if (error.code === 'idempotency_key_reused') {
      return {
        ok: false,
        text: `a post for it was sent within the last 24 hours and is gone now (cancelled), or another run is sending it this minute.\n  Look at "list". To send a new one, put "again": ${post.again + 1} beside its "file" in the plan, and run this again.`,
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
 * Schedules `posts`. Without `yes` it only reads and prints. Gives true when nothing is left to do.
 * One post that fails does not hold back the others.
 */
export async function schedule(v2, posts, { yes, say, send = put }) {
  const accounts = await ours(v2);
  // Every account is checked before the first post goes, so a plan is never half sent for that.
  const targets = posts.map((post) => ({ post, account: accountFor(accounts, post.platform) }));
  let good = true;
  for (const { post, account } of targets) {
    const label = `${post.place} on ${post.platform}`;
    try {
      const before = await taken(v2, post);
      if (before === null && !yes) {
        say(`${show(post, account)}\n`);
        continue;
      }
      const result = before ?? (await create(v2, post, account, send));
      if (!result.ok) good = false;
      say(`${label}: ${result.text}`);
    } catch (error) {
      good = false;
      say(`${label}: ${explain(error)}`);
    }
  }
  if (!yes) say(`Nothing was sent. To send it to @${NAME}, run the same command with --yes.`);
  return good;
}

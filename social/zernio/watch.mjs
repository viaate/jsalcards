// Looks after posts already made: what is waiting, taking one back, and how one did.
import { mustBeOurs, ours } from './accounts.mjs';
import { when } from './say.mjs';
import { postsAt } from './slots.mjs';

const WAITING = ['scheduled', 'publishing', 'pending_approval', 'draft'];
/** What can be taken back: nothing of it is on a platform yet. */
const STOPPABLE = ['scheduled', 'pending_approval', 'draft', 'failed', 'cancelled'];

const HOLDS = {
  account_inactive: 'HELD: the account lost its connection. Run "connect" for it.',
  account_parked: 'HELD: the account is parked at Zernio.',
};

/** Why one platform's part will not go out by itself. */
export const holdsOf = (leg) =>
  leg.hold ? [HOLDS[leg.hold.reason] ?? `HELD: ${leg.hold.reason}`] : [];

/** What keeps one platform's part from going out, as lines. */
function held(leg) {
  const lines = holdsOf(leg);
  if (leg.deferral) {
    const estimate = leg.deferral.estimatedPublishAt;
    lines.push(
      `WAITS on a TikTok limit (${leg.deferral.reason})${estimate ? `, about ${when(estimate)}` : ''}`,
    );
  }
  return lines;
}

/** For this long `list` still tells of a reel that did not go out. */
const TOLD_MS = 3 * 86_400_000;
/** A post this long past its time and not out is late: Zernio sends on the minute. */
const LATE_MS = 10 * 60_000;

/** Prints our posts that have not gone out, soonest first, and the reels that failed of late. */
export async function list(v2, { say, now = Date.now() }) {
  const ids = new Set([...(await ours(v2)).values()].flat().map((a) => a.id));
  const posts = new Map();
  for (const status of WAITING) {
    for await (const post of v2.posts.listPostsAll({ query: { status, limit: 100 } })) {
      if (post.platforms.some((leg) => ids.has(leg.accountId))) posts.set(post.id, post);
    }
  }
  if (posts.size === 0) say('Nothing is waiting.');
  const time = (post) => Date.parse(post.scheduledFor ?? '') || Infinity;
  for (const post of [...posts.values()].sort((a, b) => time(a) - time(b))) {
    const at = post.status === 'draft' ? 'a draft, no time' : when(post.scheduledFor);
    say(
      `${post.id}  ${at}  ${post.platforms.map((leg) => leg.platform).join('+')}  ${post.status}  ${post.externalId ?? (post.content ?? '').split('\n')[0].slice(0, 60)}`,
    );
    for (const line of post.platforms.flatMap(held)) say(`  ${line}`);
  }
  const failed = [];
  for (const status of ['failed', 'partial']) {
    for await (const post of v2.posts.listPostsAll({ query: { status, limit: 100 } })) {
      const isRecent = now - Date.parse(post.scheduledFor ?? '') < TOLD_MS;
      if (post.externalId?.startsWith('reel-') && isRecent) failed.push(post);
    }
  }
  if (failed.length > 0) say('Did not go out:');
  for (const post of failed) report(post, { say, now });
  return true;
}

/** Takes back a post that has not gone out. */
export async function cancel(v2, postId, { say }) {
  const post = await v2.posts.getPost({ path: { postId } });
  mustBeOurs(post, await ours(v2));
  const out = post.platforms.some((leg) =>
    ['published', 'processing', 'uploading'].includes(leg.status),
  );
  if (!STOPPABLE.includes(post.status) || out) {
    say(`Post ${postId} is "${post.status}": it is out or on its way. Delete it in the app.`);
    return false;
  }
  await v2.posts.deletePost({ path: { postId } });
  if (post.externalId) {
    const { live } = await postsAt(v2, post.externalId);
    if (live.length > 0) {
      say(
        `Zernio still holds ${live.map((p) => `${p.id} (${p.status})`).join(', ')} for it. Look at "result ${live[0].id}" and in the app.`,
      );
      return false;
    }
  }
  say(
    `Post ${postId} is cancelled, and no run sends it again by itself. A person who wants another for the same day and area raises "again" by one in the plan.`,
  );
  return true;
}

/** Prints how one post did. False when it failed, is late or is gone from the platform. */
export function report(post, { say, now = Date.now() }) {
  say(`${post.id}  ${post.externalId ?? ''}  ${post.status}, for ${when(post.scheduledFor)}`);
  let good = post.status !== 'failed' && post.status !== 'cancelled';
  for (const leg of post.platforms) {
    if (leg.status === 'published') {
      say(
        `  ${leg.platform}: out at ${when(leg.publishedAt)}  ${leg.platformPostUrl ?? '(no link yet: TikTok gives it some minutes later, ask again)'}`,
      );
    } else {
      say(`  ${leg.platform}: ${leg.status}`);
      if (leg.status !== 'failed' && now > Date.parse(post.scheduledFor ?? '') + LATE_MS) {
        good = false;
        say(
          `  LATE: due ${when(post.scheduledFor)} and not out. Ask again in 10 minutes. No longer morning? Stop it with: cancel ${post.id}`,
        );
      }
    }
    for (const line of held(leg)) say(`  ${line}`);
    if (leg.removedFromPlatformAt)
      say(`  GONE from ${leg.platform} since ${when(leg.removedFromPlatformAt)}`);
    if (leg.error)
      say(`  why: ${leg.error.message}${leg.error.category ? ` (${leg.error.category})` : ''}`);
    const own = leg.platformError;
    if (own) {
      say(
        `  ${leg.platform} itself: ${[own.reason, own.code, own.subcode, own.message].filter((x) => x !== null && x !== undefined && x !== '').join(', ')}`,
      );
      if (own.requestId) say(`  its request id: ${own.requestId}`);
    }
    if (leg.status === 'failed' || leg.removedFromPlatformAt) good = false;
  }
  return good;
}

/** How a post did, by its id. */
export async function result(v2, postId, told) {
  return report(await v2.posts.getPost({ path: { postId } }), told);
}

/** How the posts of a slot did, for when the id is lost. */
export async function resultAt(v2, slot, told) {
  const { live, dead } = await postsAt(v2, slot);
  if (live.length + dead.length === 0) {
    told.say(`${slot}: Zernio holds no post for it.`);
    return false;
  }
  for (const post of dead) report(post, told);
  return live.map((post) => report(post, told)).every(Boolean) && live.length > 0;
}

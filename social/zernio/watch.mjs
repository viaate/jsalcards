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

/** What keeps one platform's part from going out, as lines. */
function held(leg) {
  const lines = [];
  if (leg.hold) lines.push(HOLDS[leg.hold.reason] ?? `HELD: ${leg.hold.reason}`);
  if (leg.deferral) {
    const estimate = leg.deferral.estimatedPublishAt;
    lines.push(
      `WAITS on a TikTok limit (${leg.deferral.reason})${estimate ? `, about ${when(estimate)}` : ''}`,
    );
  }
  return lines;
}

/** Prints our posts that have not gone out, soonest first. */
export async function list(v2, { say }) {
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
    `Post ${postId} is cancelled. To send a new one for the same day and area, raise "again" by one in the plan.`,
  );
  return true;
}

/** Prints how one post did. False when it failed or is gone from the platform. */
export function report(post, { say }) {
  say(`${post.id}  ${post.externalId ?? ''}  ${post.status}, for ${when(post.scheduledFor)}`);
  let good = post.status !== 'failed' && post.status !== 'cancelled';
  for (const leg of post.platforms) {
    if (leg.status === 'published') {
      say(
        `  ${leg.platform}: out at ${when(leg.publishedAt)}  ${leg.platformPostUrl ?? '(no link yet: TikTok gives it some minutes later, ask again)'}`,
      );
    } else {
      say(`  ${leg.platform}: ${leg.status}`);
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
export async function result(v2, postId, { say }) {
  return report(await v2.posts.getPost({ path: { postId } }), { say });
}

/** How the posts of a slot did, for when the id is lost. */
export async function resultAt(v2, slot, { say }) {
  const { live, dead } = await postsAt(v2, slot);
  if (live.length + dead.length === 0) {
    say(`${slot}: Zernio holds no post for it.`);
    return false;
  }
  for (const post of dead) report(post, { say });
  return live.map((post) => report(post, { say })).every(Boolean) && live.length > 0;
}

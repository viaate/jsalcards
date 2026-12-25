// What Zernio already holds for a slot (one closing day, area and platform). Zernio's own list is
// the memory: this machine is wiped now and then, so nothing is kept on it.
const DEAD = ['failed', 'cancelled'];

/**
 * A post that did not go out and will not, or that is no longer on its platform: Zernio keeps one
 * deleted in the app as published and only notes when it saw it gone. Anything unclear counts as out.
 */
export function isDead(post) {
  const gone = (leg) => Boolean(leg.removedFromPlatformAt);
  return (
    (DEAD.includes(post.status) || post.platforms.some(gone)) &&
    post.platforms.every(
      (leg) =>
        gone(leg) || (DEAD.includes(leg.status) && !leg.platformPostId && !leg.platformPostUrl),
    )
  );
}

/** Whether a post is out: only then can somebody have deleted it in the app. */
export const isOut = (post) =>
  post.platforms.length > 0 && post.platforms.every((leg) => leg.status === 'published');

/**
 * The posts of a slot, the live ones and the dead ones. `gone` is the id of one a person deleted in
 * the app: Zernio may take hours to see that.
 */
export async function postsAt(v2, slot, gone) {
  const posts = [];
  // Posts deleted at Zernio but still on the platform are hidden, and count.
  for await (const post of v2.posts.listPostsAll({
    query: { externalId: slot, includeHidden: true, limit: 100 },
  })) {
    if (post.externalId === slot) posts.push(post);
  }
  const dead = posts.filter((post) => isDead(post) || (post.id === gone && isOut(post)));
  return { live: posts.filter((post) => !dead.includes(post)), dead };
}

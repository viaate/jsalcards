// What Zernio already holds for a slot (one closing day, area and platform). Zernio's own list is
// the memory: this machine is wiped now and then, so nothing is kept on it.
const DEAD = ['failed', 'cancelled'];

/** A post that did not go out and will not. Anything unclear counts as out. */
export function isDead(post) {
  return (
    DEAD.includes(post.status) &&
    post.platforms.every(
      (leg) => DEAD.includes(leg.status) && !leg.platformPostId && !leg.platformPostUrl,
    )
  );
}

/** The posts of a slot, the live ones and the dead ones. */
export async function postsAt(v2, slot) {
  const posts = [];
  // Posts deleted at Zernio but still on the platform are hidden, and count.
  for await (const post of v2.posts.listPostsAll({
    query: { externalId: slot, includeHidden: true, limit: 100 },
  })) {
    if (post.externalId === slot) posts.push(post);
  }
  return { live: posts.filter((p) => !isDead(p)), dead: posts.filter(isDead) };
}

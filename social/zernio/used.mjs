// Which song each reel of a day gets. Zernio's own list of posts is the memory of the songs that were
// used, so a machine that was wiped does not play one again.
import { nextSong } from './next-song.mjs';
import { slotOf } from './post.mjs';
import { isDead } from './slots.mjs';

/**
 * Every TikTok Zernio holds, the oldest first: its song, and the slot it fills. One that failed or was
 * cancelled is there too: a song TikTok turned down is not the next one to try.
 */
export async function tiktoks(v2) {
  const posts = [];
  for await (const post of v2.posts.listPostsAll({
    query: { platform: 'tiktok', includeHidden: true, sort: 'scheduled-asc', limit: 100 },
  })) {
    const options = post.platforms.find((leg) => leg.platform === 'tiktok')?.platformOptions;
    posts.push({
      slot: post.externalId,
      at: Date.parse(post.scheduledFor ?? '') || 0,
      dead: isDead(post),
      clip: options?.musicSoundInfo?.musicSoundId ?? null,
    });
  }
  return posts.sort((a, b) => a.at - b.at);
}

/**
 * The song of each of `areas`, by area: the one of its reel that is there already, else the next, a
 * different one for each. `held` is what `tiktoks` gave; `not` is a clip that is not to come now.
 */
export function songsFor(songs, held, { day, areas, not }) {
  const log = [...held.map(({ clip }) => clip), not].filter(Boolean);
  return Object.fromEntries(
    areas.map((area) => {
      const slot = slotOf(day, area, 'tiktok');
      const there = held.find((post) => post.slot === slot && !post.dead);
      const own = songs.find(({ clip }) => clip === there?.clip && clip !== not);
      if (own !== undefined) return [area, own];
      const next = nextSong(songs, log);
      if (next === null) throw new Error('Every song in songs.json is refused: pick new ones.');
      log.push(next.clip);
      return [area, next];
    }),
  );
}

// Which song each reel of a day gets. Zernio's own list of posts is the memory of the songs that were
// used, so a machine that was wiped does not play one again.
import { turns } from './next-song.mjs';
import { slotOf } from './post.mjs';
import { explain } from './say.mjs';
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

const words = ({ name, artist }) => `"${name}" by ${artist}`;

/**
 * The song of each of `areas`, by area: the one of its reel that is there already, else the next, a
 * different one for each. `held` is what `tiktoks` gave; `not` are clips that are not to come now.
 *
 * `onList` says of a song whether TikTok still lists it (songs.mjs), or null when that is not known.
 * One that is on no list goes behind the others whose turn it is. It is not refused, for the lists
 * are only what trends: `look` beside the song says what a person tries first.
 */
export async function songsFor(songs, held, { day, areas, not = [], onList }) {
  const log = [...held.map(({ clip }) => clip), ...not].filter(Boolean);
  const chosen = {};
  for (const area of areas) {
    const slot = slotOf(day, area, 'tiktok');
    const there = held.find((post) => post.slot === slot && !post.dead);
    const own = songs.find(({ clip }) => clip === there?.clip && !not.includes(clip));
    if (own !== undefined) {
      chosen[area] = own;
      continue;
    }
    const turn = turns(songs, log);
    let [next] = turn;
    if (next === undefined) throw new Error('Every song in songs.json is refused: pick new ones.');
    const look = [];
    if (onList !== undefined) {
      let listed = false;
      let why = '';
      for (const song of turn) {
        listed = await onList(song).catch((error) => {
          why = ` (${explain(error)})`;
          return null;
        });
        if (listed === false) continue;
        next = song;
        break;
      }
      if (listed === false)
        look.push(
          `${words(next)} is on none of the lists it was picked from any more, nor is any other song whose turn it is. It may have left TikTok's library: play it in the app first, or pick new songs (docs/reels.md, "The songs").`,
        );
      if (listed === null)
        look.push(
          `TikTok's lists did not read${why}, so it is not known if ${words(next)} is on one.`,
        );
    }
    log.push(next.clip);
    chosen[area] = look.length > 0 ? { ...next, look } : next;
  }
  return chosen;
}

/** What to say of the TikToks Zernio holds without a song: one of those may come again. Or null. */
export function unnamed(held) {
  const silent = held.filter(({ clip }) => clip === null).map(({ slot }) => slot ?? 'one by hand');
  if (silent.length === 0) return null;
  return `Zernio does not say which song these TikToks play, so it may be the same: ${silent.join(', ')}. Name the clips that went out with --used if it is.`;
}

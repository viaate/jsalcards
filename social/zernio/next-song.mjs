// Picks the song for the next TikTok reel out of songs.json. Pure: the caller keeps the log.
//
// A song in songs.json: its name, artist and TikTok clip id; startMs and endMs, the part of the clip
// that plays; bpm and seconds for `npm run video` (the build then starts and ends on its
// beat, and the length is a whole number of bars); the country lists it stood on, with its rank; the month it was picked; and
// sure: false where the beat is hard to pin down, so listen before it goes out. "refused": true takes
// a song out, for one TikTok turned down or that nobody wants to hear again. A slow song has twice its
// count as bpm: its half beats sound too.

/**
 * The songs whose turn it is, the next one first: those in `songs` never used, and once all were used
 * the half used longest ago. So none comes twice before every other came once, and a song added later
 * just goes first. Any after the first is only for when that one will not do.
 *
 * `log` is the clip ids that went out, oldest first. Empty when every song is refused.
 */
export function turns(songs, log) {
  const last = (song) => log.lastIndexOf(song.clip);
  const left = songs
    .filter((song) => song.refused !== true)
    .toSorted((a, b) => last(a) - last(b));
  const unused = left.filter((song) => last(song) < 0);
  return unused.length > 0 ? unused : left.slice(0, Math.ceil(left.length / 2));
}

/** The next song, or null when every song is refused. */
export const nextSong = (songs, log) => turns(songs, log)[0] ?? null;

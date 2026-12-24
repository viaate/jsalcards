// Picks the song for the next TikTok reel out of songs.json. Pure: the caller keeps the log.
//
// A song in songs.json: its name, artist and TikTok clip id; startMs and endMs, the part of the clip
// that plays; bpm and seconds for `npm run video` (the lights then fall on its beat, and the length is
// a whole number of bars); the country lists it stood on, with its rank; the month it was picked; and
// sure: false where the beat is hard to pin down, so listen before it goes out. "refused": true takes
// a song out, for one TikTok turned down or that nobody wants to hear again. A slow song has twice its
// count as bpm: its half beats sound too, and slow steps look dull.

/**
 * The next song: the first one in `songs` never used, and once all were used the one used longest ago.
 * So none comes twice before every other came once, and a song added later just goes first.
 *
 * `log` is the clip ids that went out, oldest first. Gives null when every song is refused.
 */
export function nextSong(songs, log) {
  const left = songs.filter((song) => song.refused !== true);
  if (left.length === 0) return null;
  const last = (song) => log.lastIndexOf(song.clip);
  return left.reduce((best, song) => (last(song) < last(best) ? song : best));
}

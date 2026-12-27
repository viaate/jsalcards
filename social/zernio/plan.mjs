// Reads a plan (docs/reels.md, "The plan file") and checks all of it on this machine: nothing here
// talks to the network. What passes is a flat list of posts, one for each reel and platform.
import { readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { STATES } from '../../web/src/search/states.ts';
import { MOST } from '../../web/video/area.ts';
import { placeOf } from '../../web/video/place.ts';
import { slotOf } from './post.mjs';

export const PLATFORMS = ['instagram', 'tiktok'];

/** As many reels as a day gets (web/video/area.ts MOST). */
export const AREAS = MOST;

const CAPTION = 2200;
/** Both apps stop at five hashtags. Their APIs may let more through, so the count is held here. */
const TAGS = 5;
/** Zernio may not shrink a file over 200 MB to what a platform takes; a storm video has under 20. */
const BYTES = 100_000_000;
/** Instagram shows a Reel in its Reels tab from 5 to 90 seconds; TikTok takes 3 seconds and up. */
const SECONDS = { least: 5, most: 90 };
/** Zernio sends at most this many TikTok videos of one account in 24 hours, and holds the rest. */
const TIKTOKS = 15;

const KEYS = {
  instagram: ['file', 'caption', 'syntheticVoice', 'coverMs', 'again', 'gone'],
  tiktok: ['file', 'caption', 'song', 'coverMs', 'again', 'gone'],
  song: ['clip', 'name', 'artist', 'startMs', 'endMs', 'volume'],
};

/** What web/video/reels.ts also writes in a plan, for a person: not read here. */
const TOLD = {
  plan: ['day', 'reels', 'refused', 'states'],
  reel: [
    'area',
    'at',
    'caption',
    'instagram',
    'tiktok',
    'tags',
    'name',
    'zone',
    'closed',
    'late',
    'lead',
    'end',
  ],
};

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isCount = (value) => Number.isInteger(value) && value >= 0;

/** The hashtags of a caption, without their #, in small letters. */
export function hashtags(caption) {
  return [...caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase());
}

/** The day after `day` (YYYY-MM-DD), or null when that is no date. */
export function morningAfter(day) {
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(day ?? '') || Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== day) return null;
  return new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10);
}

function unknown(value, kind, say) {
  for (const key of Object.keys(value)) {
    if (!KEYS[kind].includes(key))
      say(`"${key}" is not a field of ${kind}. It takes: ${KEYS[kind].join(', ')}.`);
  }
}

/** In the plan's outer parts a field nobody knows is only pointed out: it may be a slip. */
function unread(value, kind, note) {
  const more = Object.keys(value).filter((key) => !TOLD[kind].includes(key));
  if (more.length > 0) note(`not read: ${more.join(', ')}. Is a name misspelled?`);
}

function checkTime(at, day, now, say) {
  const parts = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)(?::\d\d)?-0([4-8]):00$/.exec(at ?? '');
  const instant = parts === null ? NaN : Date.parse(at);
  if (Number.isNaN(instant)) {
    say(
      `"at" must be the area's own time with its offset, like 2026-12-16T07:15:00-05:00 (-04:00 to -08:00), not ${JSON.stringify(at)}.`,
    );
    return;
  }
  const next = morningAfter(day);
  if (next !== null && parts[1] !== next)
    say(
      `"at" is on ${parts[1]}, but schools closed on ${day}: the reel goes out the morning after, ${next}.`,
    );
  const hour = Number(parts[2]);
  if (hour < 5 || hour > 11)
    say(`"at" is ${parts[2]}:${parts[3]}, not in the morning (5:00 to 11:59).`);
  // Zernio sends a post whose time has passed at once, and by noon a reel is old news (when.ts).
  if (next !== null && now >= Date.parse(`${next}T12:00:00-0${parts[4]}:00`))
    say(`the morning after ${day} is over: from noon on nothing of it is sent.`);
}

function checkCaption(caption, place, say, note) {
  if (typeof caption !== 'string' || caption.trim() === '') return say('the caption is missing.');
  if (caption.length > CAPTION)
    say(`the caption has ${caption.length} characters, the most is ${CAPTION}.`);
  const tags = hashtags(caption);
  if (tags.length === 0)
    say('the caption has no hashtag, and hashtags are what places the reel in its area.');
  if (tags.length > TAGS) say(`the caption has ${tags.length} hashtags, the most is ${TAGS}.`);
  if (new Set(tags).size < tags.length) say('the caption has the same hashtag twice.');
  const names = STATES.filter(([code]) => place?.states.has(code)).map(([, name]) => name);
  const words = [...names, place?.name ?? ''].map((n) =>
    n.toLowerCase().replaceAll(/^the |[^a-z]/g, ''),
  );
  if (place && !tags.some((t) => words.some((w) => w !== '' && t.includes(w)))) {
    note(
      `no hashtag names ${place.name} or a state in it. Fine when one names a city there; look at it.`,
    );
  }
}

function checkFile(file, seen, day, platform, say) {
  const dated = /\d{4}-\d\d-\d\d/.exec(basename(file))?.[0];
  if (dated !== undefined && dated !== day)
    say(`the file is named for ${dated}, but the plan's day is ${day}.`);
  if (!seen.whole) say('the file is cut off: it ends in the middle.');
  if (seen.video !== 'h264' || seen.pixels !== 'yuv420p')
    say(`the picture is ${seen.video} ${seen.pixels}; it must be h264 yuv420p.`);
  if (seen.height <= seen.width) say(`the picture is ${seen.width}x${seen.height}, not upright.`);
  else if (
    Math.abs(seen.width / seen.height - 9 / 16) > 0.005 ||
    seen.width < 540 ||
    seen.width > 1080
  ) {
    say(`the picture is ${seen.width}x${seen.height}; it must be 9 by 16, 1080x1920 at most.`);
  }
  if (seen.fps < 23 || seen.fps > 60)
    say(`the file has ${seen.fps.toFixed(1)} frames a second; both take 23 to 60.`);
  if (seen.seconds < SECONDS.least || seen.seconds > SECONDS.most)
    say(
      `the file is ${seen.seconds.toFixed(1)} seconds long; it must be ${SECONDS.least} to ${SECONDS.most}.`,
    );
  if (seen.size > BYTES)
    say(`the file has ${Math.round(seen.size / 1e6)} MB, the most is ${BYTES / 1e6}.`);
  if (!seen.moovFirst)
    say(
      'the file has its index at the end. Mend it: ffmpeg -i in.mp4 -c copy -movflags +faststart out.mp4',
    );
  if (platform === 'tiktok' && seen.audio !== null)
    say(
      'the file has a sound track. TikTok plays the song itself, so its file must have none: ffmpeg -i in.mp4 -c copy -an -movflags +faststart out.mp4',
    );
  if (platform === 'instagram' && seen.audio !== null && seen.audio !== 'aac')
    say(`the sound is ${seen.audio}; Instagram takes aac.`);
}

function checkSong(song, seconds, say, note) {
  if (!isObject(song))
    return say('"song" is missing: the file is silent, so the reel would be too.');
  unknown(song, 'song', say);
  if (typeof song.clip !== 'string' || !/^\d{15,21}$/.test(song.clip))
    say(
      '"song.clip" must be the clip\'s id in quotes, 15 to 21 digits (tracks[].clip.id, never commercialMusicId).',
    );
  if (
    typeof song.name !== 'string' ||
    typeof song.artist !== 'string' ||
    !song.name ||
    !song.artist
  )
    say('"song" needs its name and artist, so a person can see which one goes out.');
  if (
    song.volume !== undefined &&
    !(isCount(song.volume) && song.volume >= 1 && song.volume <= 100)
  )
    say('"song.volume" must be 1 to 100.');
  if (!isCount(song.startMs) || !isCount(song.endMs) || song.endMs <= song.startMs)
    return say('"song" needs startMs and endMs, whole milliseconds, the end after the start.');
  const spare = song.endMs - song.startMs - seconds * 1000;
  if (spare < -100)
    say(
      `the song's part is ${(-spare / 1000).toFixed(1)} s shorter than the video, so the end would be silent.`,
    );
  if (spare > 1000)
    note(`the song's part is ${(spare / 1000).toFixed(1)} s longer than the video.`);
}

/**
 * Checks a plan already read. `folder` is where its files are looked for, `inspect` reads one file
 * (file.mjs). Gives the posts it asks for, what is wrong, and what is only worth a look.
 */
export async function checkPlan(plan, { folder, inspect, now = Date.now() }) {
  const problems = [];
  const notes = [];
  const posts = [];
  if (!isObject(plan)) return { posts, problems: ['The plan is not a JSON object.'], notes };
  const top = (text) => problems.push(`plan: ${text}`);
  unread(plan, 'plan', (text) => notes.push(`plan: ${text}`));
  if (morningAfter(plan.day) === null)
    top('"day" must be the day schools closed, like 2026-12-15.');
  if (!Array.isArray(plan.reels) || plan.reels.length === 0) {
    top('"reels" must hold at least one reel.');
    return { posts, problems, notes };
  }
  const slots = new Set();
  for (const [index, reel] of plan.reels.entries()) {
    const label = `reel ${index + 1}${isObject(reel) && reel.area ? ` (${reel.area})` : ''}`;
    const say = (text) => problems.push(`${label}: ${text}`);
    if (!isObject(reel)) {
      say('is not an object.');
      continue;
    }
    unread(reel, 'reel', (text) => notes.push(`${label}: ${text}`));
    let place = null;
    try {
      place = placeOf(String(reel.area ?? ''));
    } catch (error) {
      say(error.message);
    }
    checkTime(reel.at, plan.day, now, say);
    if (!PLATFORMS.some((p) => reel[p] !== undefined)) say('needs "instagram", "tiktok" or both.');
    for (const platform of PLATFORMS) {
      const part = reel[platform];
      if (part === undefined) continue;
      const tell = (text) => problems.push(`${label} on ${platform}: ${text}`);
      const note = (text) => notes.push(`${label} on ${platform}: ${text}`);
      if (!isObject(part)) {
        tell('is not an object.');
        continue;
      }
      if (platform === 'instagram' && 'song' in part)
        tell("TikTok's songs are for TikTok only; an Instagram reel has its sound in the file.");
      else unknown(part, platform, tell);
      const caption = part.caption ?? reel.caption;
      checkCaption(caption, place, tell, note);
      if (part.again !== undefined && !isCount(part.again)) tell('"again" must be a whole number.');
      if (part.gone !== undefined && (typeof part.gone !== 'string' || part.gone === ''))
        tell('"gone" must be the id of the post that was deleted in the app.');
      if (part.coverMs !== undefined && !isCount(part.coverMs))
        tell('"coverMs" must be whole milliseconds.');
      if (place !== null) {
        const slot = slotOf(plan.day, place.slug, platform);
        if (slots.has(slot)) tell(`the plan has ${place.name} twice.`);
        slots.add(slot);
      }
      if (typeof part.file !== 'string' || part.file === '') {
        tell('"file" is missing.');
        continue;
      }
      const file = resolve(folder, part.file);
      let seen;
      try {
        seen = await inspect(file);
      } catch (error) {
        tell(
          `cannot read ${file}: ${error.code === 'ENOENT' ? 'no such file (or ffprobe is not installed)' : 'it is not a video ffprobe can open'}.`,
        );
        continue;
      }
      checkFile(file, seen, plan.day, platform, tell);
      if (part.coverMs !== undefined && part.coverMs >= seen.seconds * 1000)
        tell('"coverMs" is past the end of the video.');
      if (platform === 'tiktok') checkSong(part.song, seen.seconds, tell, note);
      if (platform === 'instagram') {
        const voice = part.syntheticVoice;
        if (seen.audio !== null && typeof voice !== 'boolean')
          tell(
            'the file has sound, so say "syntheticVoice": true when the voice is made by a computer, else false.',
          );
        if (seen.audio === null && voice === true)
          tell('"syntheticVoice" is true, but the file has no sound.');
        if (seen.audio === null) note('the file has no sound.');
        if (voice !== undefined && typeof voice !== 'boolean')
          tell('"syntheticVoice" must be true or false.');
      }
      if (place === null) continue;
      posts.push({
        slot: slotOf(plan.day, place.slug, platform),
        platform,
        area: place.slug,
        place: place.name,
        day: plan.day,
        at: reel.at,
        file,
        seen,
        caption,
        again: part.again ?? 0,
        gone: part.gone,
        coverMs: part.coverMs,
        syntheticVoice: part.syntheticVoice === true,
        song: part.song,
      });
    }
  }
  const areas = new Set(posts.map(({ area }) => area));
  if (areas.size > AREAS)
    top(`${areas.size} areas, and a day has ${AREAS} reels at most: ${[...areas].join(', ')}.`);
  const tiktoks = posts.filter((p) => p.platform === 'tiktok');
  if (tiktoks.length > TIKTOKS)
    top(
      `${tiktoks.length} TikToks in one morning; Zernio sends ${TIKTOKS} in 24 hours and holds the rest.`,
    );
  for (const [i, { area, place, song }] of tiktoks.entries()) {
    const twin = tiktoks.slice(0, i).find((other) => other.song?.clip === song?.clip);
    if (twin !== undefined && song?.clip !== undefined)
      top(
        `${twin.place} and ${place} play the same song: "npm run reels -- --day ${plan.day} --new-song ${area}" picks another.`,
      );
  }
  return { posts, problems, notes };
}

/** Reads and checks the plan in a file. Paths in it start from the plan's own folder. */
export async function readPlan(path, { inspect, now }) {
  let plan;
  try {
    plan = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    return { posts: [], notes: [], problems: [`Cannot read the plan ${path}: ${error.message}`] };
  }
  return checkPlan(plan, { folder: dirname(path), inspect, now });
}

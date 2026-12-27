// The plan the evening's command (web/video/evening.ts) writes is one this tool takes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { evening } from '../../../web/video/evening.ts';
import { readPlan } from '../plan.mjs';
import { songsFor } from '../used.mjs';
import { seen } from './plans.mjs';

const day = '2027-02-02';
const now = Date.parse('2027-02-02T19:30:00-05:00');
let folder;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'evening-'));
});
after(() => rm(folder, { recursive: true }));

test('the plan of an evening passes every check', async () => {
  const songs = JSON.parse(await readFile(new URL('../songs.json', import.meta.url), 'utf8'));
  const song = songs.find((one) => one.refused !== true);
  const end = { second: 10, closed: 240, late: 0 };
  await writeFile(
    join(folder, 'michigan.script.json'),
    JSON.stringify({ day, place: 'michigan', text: '', moments: [] }),
  );
  const caption = '240 schools in Michigan closed.\n\nsnowlightmap.com\n\n#Michigan #SnowDay';
  const reel = { area: 'michigan', name: 'Michigan', clock: 'America/New_York' };
  const whole = await evening(
    { day, folder },
    {
      say: () => {},
      now: () => now,
      plan: async () => ({ day, notes: [], reels: [{ ...reel, caption, closed: 240, late: 0 }] }),
      songs: async () => ({ michigan: song }),
      facts: async () => [],
      read: (file) => JSON.parse(readFileSync(file, 'utf8')),
      check: async () => ({ wrong: [], look: [], ends: end }),
      ready: async () => {},
      speak: async () => ({ wrong: [], look: [], lines: [], paid: 0 }),
      make: async () => ({ first: end, last: end, frames: [], lines: [], wrong: [] }),
    },
  );
  assert.equal(whole, true);
  const inspect = async (file) =>
    file.includes('tiktok')
      ? seen({ seconds: song.seconds })
      : seen({ seconds: 18.67, audio: 'aac' });
  const { posts, problems, notes } = await readPlan(join(folder, 'plan.json'), { inspect, now });
  assert.deepEqual(problems, []);
  assert.deepEqual(notes, []);
  assert.deepEqual(
    posts.map(({ platform, syntheticVoice, song: of }) => [platform, syntheticVoice, of?.clip]),
    [
      ['instagram', true, undefined],
      ['tiktok', false, song.clip],
    ],
  );
});

test('another song for one reel is never the one the other reel has', async () => {
  const own = await mkdtemp(join(tmpdir(), 'evening-'));
  after(() => rm(own, { recursive: true }));
  const songs = JSON.parse(await readFile(new URL('../songs.json', import.meta.url), 'utf8'));
  const held = [{ slot: null, dead: false, clip: songs[0].clip }];
  const end = { second: 10, closed: 240, late: 0 };
  const caption = 'Schools closed.\n\nsnowlightmap.com\n\n#Michigan #Indiana #SnowDay';
  const reel = { clock: 'America/New_York', caption, closed: 240, late: 0 };
  const tools = {
    say: () => {},
    ready: async () => {},
    now: () => now,
    plan: async () => ({
      day,
      notes: [],
      reels: [
        { ...reel, area: 'michigan', name: 'Michigan' },
        { ...reel, area: 'indiana', name: 'Indiana' },
      ],
    }),
    songs: (of, areas, not) => songsFor(songs, held, { day: of, areas, not }),
    make: async () => ({ first: end, last: end, frames: [], lines: [], wrong: [] }),
  };
  const run = async (newSong) => {
    await evening({ day, folder: own, tiktokOnly: true, newSong }, tools);
    const { reels } = JSON.parse(await readFile(join(own, 'plan.json'), 'utf8'));
    return reels.map(({ tiktok }) => tiktok.song.clip);
  };
  const [michigan, indiana] = await run();
  const again = await run('michigan');
  assert.equal(again[1], indiana);
  assert.equal(new Set([michigan, indiana, again[0], songs[0].clip]).size, 4);
  // What was given is kept.
  assert.deepEqual(await run(), again);
});

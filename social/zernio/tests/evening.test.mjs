// The plan the evening's command (web/video/evening.ts) writes is one this tool takes.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { evening } from '../../../web/video/evening.ts';
import { readPlan } from '../plan.mjs';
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
      check: async (file) => ({
        script: JSON.parse(await readFile(file, 'utf8')),
        wrong: [],
        look: [],
      }),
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

// @vitest-environment node
/**
 * The evening's run (video/evening.ts), step by step and again after a crash, and what is measured
 * in a finished video (video/look.ts). Nothing here reaches the network, a browser or ffmpeg.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { evening } from '../video/evening.ts';
import type { Asked, Song, Tools } from '../video/evening.ts';
import { Flicker, linesOf, madeBefore, stillIn, wrongIn } from '../video/look.ts';
import type { Measured, Report } from '../video/look.ts';
import { Unread } from '../video/site.ts';
import type { DayPlan } from '../video/plan-day.ts';
import { readLoudness } from '../video/voice-mix.ts';

const DAY = '2027-02-02';
const PLAN: DayPlan = {
  day: DAY,
  notes: ['Michigan: 240 closed, 50 late'],
  reels: ['michigan', 'missouri'].map((area, i) => ({
    area,
    name: area,
    clock: i === 0 ? 'America/New_York' : 'America/Chicago',
    caption: `Words of ${area}\n\n#SnowDay`,
    closed: 240 - i,
    late: 50,
  })),
};

const songOf = (n: number): Song => ({
  clip: `10000000000000000${String(n)}`,
  name: `Song ${String(n)}`,
  artist: 'Somebody',
  startMs: 1000,
  endMs: 12_000,
  bpm: 120 + n,
  seconds: 11,
});

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'evening-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** The tools, each writing down what it was asked, with what is given in place of its own. */
function toolsOf(more: Partial<Tools> = {}): { tools: Tools; asked: string[]; said: string[] } {
  const asked: string[] = [];
  const said: string[] = [];
  let next = 1;
  const usual: Tools = {
    say: (line) => said.push(line),
    now: () => Date.parse('2027-02-02T19:30:00-05:00'),
    plan: () => Promise.resolve(PLAN),
    songs: (_, areas) =>
      Promise.resolve(Object.fromEntries(areas.map((area) => [area, songOf(next++)]))),
    facts: (_, area) => Promise.resolve([`facts of ${area}`]),
    read: (file) => {
      const script = JSON.parse(readFileSync(file, 'utf8')) as { day: string; place: string };
      return { ...script, text: '', moments: [] };
    },
    check: (file) => {
      const script = JSON.parse(readFileSync(file, 'utf8')) as { day: string; place: string };
      const reel = PLAN.reels.find(({ area }) => area === script.place);
      const ends = { closed: reel?.closed ?? 0, late: reel?.late ?? 0 };
      return Promise.resolve({ wrong: [], look: [], ends });
    },
    ready: () => Promise.resolve(),
    speak: () => Promise.resolve({ wrong: [], look: ['a pause'], lines: ['a line'], paid: 250 }),
    make: (args) => {
      const missouri = args.some((arg) => arg.includes('missouri'));
      return Promise.resolve(reportOf(missouri ? 239 : 240));
    },
  };
  const given = { ...usual, ...more };
  const note = (name: string, ...words: readonly string[]): void => {
    asked.push([name, ...words].join(' ').replaceAll(`${folder}/`, ''));
  };
  const tools: Tools = {
    ...given,
    plan: (day) => (note('plan', day), given.plan(day)),
    songs: (day, areas, not) => (note('songs', ...areas), given.songs(day, areas, not)),
    ready: () => (note('ready'), given.ready()),
    speak: (file) => (note('speak', file), given.speak(file)),
    make: (args, out) => (note('make', ...args), given.make(args, out)),
  };
  return { tools, asked, said };
}

const reportOf = (closed: number, wrong: readonly string[] = []): Report => {
  const last = { second: 10, closed, late: 50 };
  const measured = { lines: ['11.00 s, 6.0 MB'], wrong };
  return {
    made: 'x',
    bytes: 1,
    place: '',
    day: DAY,
    first: last,
    last,
    frames: [last],
    ...measured,
  };
};

const write = (area: string, more = {}): void => {
  const script = { day: DAY, place: area, ...more };
  writeFileSync(join(folder, `${area}.script.json`), JSON.stringify(script));
};
const run = (tools: Tools, more: Partial<Asked> = {}): Promise<boolean> =>
  evening({ day: DAY, folder, ...more }, tools);
/** The parts of the plan that say what is ready. */
const planned = (): Record<string, unknown>[] =>
  (JSON.parse(readFileSync(join(folder, 'plan.json'), 'utf8')) as { reels: [] }).reels;

describe('the evening', () => {
  it('stops before the long work where an area has no script, with the facts to write it', async () => {
    write('michigan');
    const { tools, asked, said } = toolsOf();
    expect(await run(tools)).toBe(false);
    expect(asked).toEqual([`plan ${DAY}`, 'songs michigan missouri']);
    expect(said.join('\n')).toContain('facts of missouri');
    expect(said.join('\n')).not.toContain('facts of michigan');
    expect(said.join('\n')).toContain('STOPPED: missouri has no script yet');
    expect(readFileSync(join(folder, 'missouri.facts.txt'), 'utf8')).toBe('facts of missouri\n');
  });

  it('makes both files of each area and the whole plan', async () => {
    write('michigan');
    write('missouri');
    const { tools, asked, said } = toolsOf();
    expect(await run(tools)).toBe(true);
    expect(asked).toEqual([
      `plan ${DAY}`,
      'songs michigan missouri',
      'ready',
      'speak michigan.script.json',
      'speak missouri.script.json',
      `make --day ${DAY} --place michigan --bpm 121 --seconds 11 --out michigan-tiktok.mp4 --keep`,
      'make --script michigan.script.json --out michigan-instagram.mp4 --keep',
      `make --day ${DAY} --place missouri --bpm 122 --seconds 11 --out missouri-tiktok.mp4 --keep`,
      'make --script missouri.script.json --out missouri-instagram.mp4 --keep',
    ]);
    expect(planned()).toEqual([
      {
        area: 'michigan',
        at: '2027-02-03T07:15:00-05:00',
        caption: 'Words of michigan\n\n#SnowDay',
        instagram: { file: 'michigan-instagram.mp4', syntheticVoice: true },
        tiktok: {
          file: 'michigan-tiktok.mp4',
          song: {
            clip: '100000000000000001',
            name: 'Song 1',
            artist: 'Somebody',
            startMs: 1000,
            endMs: 12_000,
          },
        },
      },
      expect.objectContaining({ area: 'missouri', at: '2027-02-03T07:15:00-06:00' }),
    ]);
    // It says how to go on, and does not do it.
    expect(said.at(-1)).toContain('npm run zernio -- schedule');
    const report = readFileSync(join(folder, 'report.txt'), 'utf8');
    expect(report).toContain('ends on 240 closed, 50 late');
    // When each number is heard, for whoever cannot listen.
    expect(report).toContain("michigan's voice\n  a line\n  Look at  a pause");
  });

  it('goes on after a crash with the same plan and the same songs', async () => {
    write('michigan');
    write('missouri');
    const crash = toolsOf({ make: () => Promise.reject(new Error('the machine died')) });
    await expect(run(crash.tools)).rejects.toThrow('died');
    const { tools, asked } = toolsOf({ plan: () => Promise.reject(new Error('planned twice')) });
    expect(await run(tools)).toBe(true);
    expect(asked.filter((line) => /^(plan|songs)/.test(line))).toEqual([]);
    expect(JSON.stringify(planned())).toContain('Song 2');
  });

  it('asks for the songs again when they were not known, and plans no second time', async () => {
    const { tools } = toolsOf({ songs: () => Promise.reject(new Error('no key')) });
    await expect(run(tools)).rejects.toThrow('no key');
    const again = toolsOf();
    await run(again.tools);
    expect(again.asked).toEqual(['songs michigan missouri']);
  });

  it('leaves Instagram out when the voice fails, says so, and TikTok still goes', async () => {
    write('michigan');
    write('missouri');
    const { tools, said, asked } = toolsOf({
      speak: (file) =>
        file.includes('missouri')
          ? Promise.reject(new Error('12 letters are left at ElevenLabs this month'))
          : Promise.resolve({ wrong: [], look: [], lines: [], paid: 0 }),
    });
    expect(await run(tools)).toBe(false);
    expect(said).toContain(
      'NO INSTAGRAM for missouri: 12 letters are left at ElevenLabs this month',
    );
    expect(asked.some((line) => line.includes('missouri-instagram'))).toBe(false);
    expect(planned().map((reel) => ['instagram' in reel, 'tiktok' in reel])).toEqual([
      [true, true],
      [false, true],
    ]);
    // Said once more at the end, where it is read.
    expect(said.slice(-5).join('\n')).toContain('NO INSTAGRAM for missouri');
  });

  it('takes no voice that does not fit the picture', async () => {
    write('michigan');
    const bad = { wrong: ['a pause of 0.90 s'], look: [], lines: [], paid: 260 };
    const { tools, said } = toolsOf({ speak: () => Promise.resolve(bad) });
    expect(await run(tools, { tiktokOnly: true })).toBe(false);
    expect(said.join('\n')).toContain('NO INSTAGRAM for michigan: a pause of 0.90 s');
    expect(planned().every((reel) => !('instagram' in reel))).toBe(true);
  });

  it('goes on without a voice when it is told to', async () => {
    const { tools, asked } = toolsOf();
    expect(await run(tools, { tiktokOnly: true })).toBe(true);
    expect(asked.some((line) => line.startsWith('speak'))).toBe(false);
    expect(planned()).toHaveLength(2);
  });

  it('pays for nothing while a script is wrong, or of another day', async () => {
    write('michigan');
    write('missouri', { day: '2027-02-01' });
    const { tools, asked, said } = toolsOf();
    expect(await run(tools)).toBe(false);
    expect(asked.some((line) => /^(speak|make)/.test(line))).toBe(false);
    expect(said).toContain('WRONG    missouri: it is the script of missouri on 2027-02-01');
    // Nor is the site asked for a day it may not have, for it would be blamed.
    write('missouri', { day: '2026-02-02' });
    const { check } = toolsOf().tools;
    const slip = toolsOf({
      check: (file) =>
        file.includes('missouri') ? Promise.reject(new Unread('no such day')) : check(file),
    });
    expect(await run(slip.tools, { tiktokOnly: true })).toBe(true);
    expect(slip.said).toContain('WRONG    missouri: it is the script of missouri on 2026-02-02');
    // One that is no script at all is named with its area too.
    const broken = toolsOf({ check: () => Promise.reject(new Error('it does not read')) });
    expect(await run(broken.tools)).toBe(false);
    expect(broken.said).toContain('WRONG    michigan: it does not read');
  });

  it('blames no script for a site that does not answer', async () => {
    write('michigan');
    write('missouri');
    const down = () => Promise.reject(new Unread('the live data does not answer: try again'));
    const { tools, asked, said } = toolsOf({ check: down });
    await expect(run(tools)).rejects.toThrow('the live data does not answer');
    expect(said.join('\n')).not.toContain('WRONG');
    expect(asked.some((line) => /^(speak|make)/.test(line))).toBe(false);
  });

  it('stops when the record changed after the plan, before a word of a script is changed', async () => {
    write('michigan');
    write('missouri');
    const { check } = toolsOf().tools;
    const { tools, asked, said } = toolsOf({
      check: async (file) => ({
        ...(await check(file)),
        ends: { closed: 243, late: 50 },
        wrong: ['she says 240'],
      }),
    });
    await expect(run(tools)).rejects.toThrow(
      /michigan ends on 243 closed, 50 late now, and the plan says 240 closed, 50 late\. Delete .*day\.json/,
    );
    expect(said.join('\n')).not.toContain('she says');
    expect(asked.some((line) => /^(speak|make)/.test(line))).toBe(false);
  });

  it('pays for no voice where no video can be drawn', async () => {
    write('michigan');
    write('missouri');
    const none = () => Promise.reject(new Error('no browser starts'));
    const { tools, asked } = toolsOf({ ready: none });
    await expect(run(tools)).rejects.toThrow('no browser starts');
    expect(asked.some((line) => /^(speak|make)/.test(line))).toBe(false);
    // With every video there, nothing is left to draw and no browser is needed.
    for (const area of ['michigan', 'missouri'])
      for (const end of ['tiktok', 'instagram'])
        writeFileSync(join(folder, `${area}-${end}.mp4`), '');
    expect(await run(tools)).toBe(true);
  });

  it('sends nobody to the posting tool without a file to post', async () => {
    const { tools, said } = toolsOf({ make: () => Promise.resolve(null) });
    expect(await run(tools, { tiktokOnly: true })).toBe(false);
    expect(said.at(-1)).toBe('No file is ready, so there is nothing to schedule.');
  });

  it('takes a folder over from a dead run that had its own number', async () => {
    // A new container counts its processes from the start again.
    writeFileSync(join(folder, 'running'), String(process.pid));
    expect(await run(toolsOf().tools, { tiktokOnly: true })).toBe(true);
  });

  it('puts no file into the plan that is wrong, or counts another number than its caption', async () => {
    const { tools, said } = toolsOf({
      make: (args) =>
        Promise.resolve(
          args.includes('missouri') ? reportOf(200) : reportOf(240, ['nothing moves for 0.60 s']),
        ),
    });
    expect(await run(tools, { tiktokOnly: true })).toBe(false);
    expect(planned()).toEqual([]);
    expect(said).toContain('NO TIKTOK for michigan: nothing moves for 0.60 s');
    expect(said.join('\n')).toContain(
      'NO TIKTOK for missouri: it ends on 200 closed, 50 late, and the caption says 239 and 50',
    );
  });

  it('leaves out only the video that could not be made', async () => {
    const { tools } = toolsOf({
      make: (args) => Promise.resolve(args.includes('missouri') ? null : reportOf(240)),
    });
    expect(await run(tools, { tiktokOnly: true })).toBe(false);
    expect(planned().map(({ area }) => area)).toEqual(['michigan']);
  });

  it('takes another song when asked, and keeps the number of the try', async () => {
    const first = toolsOf();
    await run(first.tools, { tiktokOnly: true });
    const file = join(folder, 'plan.json');
    const plan = JSON.parse(readFileSync(file, 'utf8')) as {
      reels: { tiktok: { again?: number; gone?: string; song: Song } }[];
    };
    for (const reel of plan.reels) Object.assign(reel.tiktok, { again: 1, gone: 'post-1' });
    writeFileSync(file, JSON.stringify(plan));
    let refused: readonly string[] = [];
    const { tools, asked } = toolsOf({
      songs: (_, areas, not) => {
        refused = not;
        return Promise.resolve(Object.fromEntries(areas.map((area) => [area, songOf(7)])));
      },
    });
    await run(tools, { tiktokOnly: true, newSong: 'missouri' });
    expect(asked[0]).toBe('songs missouri');
    // Neither its own nor the one the other reel has.
    expect(refused).toEqual([songOf(1).clip, songOf(2).clip]);
    expect(planned()).toMatchObject([
      { tiktok: { again: 1, gone: 'post-1', song: { name: 'Song 1' } } },
      { tiktok: { again: 1, gone: 'post-1', song: { name: 'Song 7' } } },
    ]);
    await expect(run(tools, { tiktokOnly: true, newSong: 'ohio' })).rejects.toThrow('no reel of');
    // The only one left is the one that is not wanted.
    const day = readFileSync(join(folder, 'day.json'), 'utf8');
    await expect(run(tools, { tiktokOnly: true, newSong: 'missouri' })).rejects.toThrow('no other');
    // Nor is the song of another reel taken, and nothing of it is kept.
    const same = toolsOf({ songs: () => Promise.resolve({ missouri: songOf(1) }) });
    await expect(run(same.tools, { newSong: 'missouri' })).rejects.toThrow('no other');
    expect(readFileSync(join(folder, 'day.json'), 'utf8')).toBe(day);
  });

  it('tells in its report what there is to look at in a song', async () => {
    const look = ['play it in the app first'];
    const { tools } = toolsOf({
      songs: () => Promise.resolve({ michigan: { ...songOf(1), look }, missouri: songOf(2) }),
    });
    expect(await run(tools, { tiktokOnly: true })).toBe(true);
    const report = readFileSync(join(folder, 'report.txt'), 'utf8');
    expect(report).toContain("michigan's song: Song 1 by Somebody\n  Look at  play it in the app");
    expect(JSON.stringify(planned())).not.toContain('play it');
  });

  it('goes on without a script that is wrong when it is told to, and names the way', async () => {
    write('michigan');
    write('missouri');
    const tools = (): ReturnType<typeof toolsOf> => {
      const { check } = toolsOf().tools;
      return toolsOf({
        check: async (file) => ({
          ...(await check(file)),
          wrong: file.includes('missouri') ? ['too many'] : [],
        }),
      });
    };
    const stopped = tools();
    expect(await run(stopped.tools)).toBe(false);
    expect(stopped.said.at(-1)).toContain('--tiktok-only');
    const { tools: on, asked, said } = tools();
    expect(await run(on, { tiktokOnly: true })).toBe(true);
    expect(said).toContain('WRONG    missouri: too many');
    expect(asked).not.toContain('speak missouri.script.json');
    expect(planned().map((reel) => ['instagram' in reel, 'tiktok' in reel])).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(readFileSync(join(folder, 'report.txt'), 'utf8')).toContain('its script is not right');
  });

  it('lets one run at a time into a folder, and takes over from one that died', async () => {
    let go = (): void => undefined;
    const waits = new Promise<void>((done) => (go = done));
    const first = toolsOf({ make: () => waits.then(() => reportOf(240)) });
    const running = run(first.tools, { tiktokOnly: true });
    const second = toolsOf();
    await expect(run(second.tools, { tiktokOnly: true })).rejects.toThrow('another run is at work');
    expect(second.asked).toEqual([]);
    go();
    await running;
    // No process has this number: Linux and macOS both end far below it.
    writeFileSync(join(folder, 'running'), '99999999');
    expect(await run(second.tools, { tiktokOnly: true })).toBe(true);
    expect(existsSync(join(folder, 'running'))).toBe(false);
  });

  it('has nothing to do on a quiet day, nor once the morning after is over', async () => {
    const quiet = toolsOf({ plan: () => Promise.resolve({ day: DAY, reels: [], notes: [] }) });
    expect(await run(quiet.tools)).toBe(true);
    // Nothing of it is kept: with a storm after all, the same command finds it.
    expect(existsSync(join(folder, 'day.json'))).toBe(false);
    writeFileSync(join(folder, 'day.json'), JSON.stringify({ ...PLAN, reels: [], songs: {} }));
    const storm = toolsOf();
    expect(await run(storm.tools, { tiktokOnly: true })).toBe(true);
    expect(storm.asked[0]).toBe(`plan ${DAY}`);
    expect(planned()).toHaveLength(2);
    expect(quiet.asked).toEqual([`plan ${DAY}`]);
    writeFileSync(join(folder, 'day.json'), JSON.stringify({ ...PLAN, songs: {} }));
    const late = toolsOf({ now: () => Date.parse('2027-02-03T14:00:00-05:00') });
    expect(await run(late.tools)).toBe(true);
    expect(late.said).toContain('no reel of missouri: the morning after is over');
    await expect(evening({ day: '2027-02-05', folder }, late.tools)).rejects.toThrow('folder of');
  });
});

describe('a video that is there already', () => {
  it('is drawn anew when something was wrong with it', () => {
    const out = join(folder, 'a.mp4');
    writeFileSync(out, 'x');
    const report = (more: object): void => {
      writeFileSync(join(folder, 'a.json'), JSON.stringify({ ...reportOf(1), ...more }));
    };
    report({});
    expect(madeBefore(out, 'x')?.last.closed).toBe(1);
    expect(madeBefore(out, 'y')).toBeNull();
    report({ bytes: 2 });
    expect(madeBefore(out, 'x')).toBeNull();
    report({ wrong: ['59% of the frames flicker'] });
    expect(madeBefore(out, 'x')).toBeNull();
  });
});

describe('what is measured in a video', () => {
  const good: Measured = {
    seconds: 18.67,
    bytes: 9_000_000,
    still: 0.03,
    flicker: 0,
    sound: {
      lufs: -14.1,
      peak: -4.3,
      from: 0.01,
      to: 18.47,
      gaps: [{ from: 6.2, to: 6.75 }],
      edges: { first: -48, last: -120 },
    },
  };
  const sound = (more: object): Measured =>
    ({ ...good, sound: { ...good.sound, ...more } }) as Measured;

  it('lets a good one go, and says what it is', () => {
    expect(wrongIn(good)).toEqual([]);
    expect(wrongIn({ ...good, sound: null })).toEqual([]);
    expect(linesOf(good).join('\n')).toContain(
      '-14.1 LUFS, peak -4.3 dB, heard from 0.01 to 18.47',
    );
    expect(linesOf(good).join('\n')).toContain('pauses over half a second: 0.55 s at 6.2');
  });

  it.each([
    [{ ...good, still: 0.5 }, 'nothing moves for 0.50 s'],
    [{ ...good, flicker: 0.59 }, '59% of the frames flicker'],
    [{ ...good, bytes: 21_000_000 }, '21,000,000 bytes'],
    [sound({ lufs: -15.2 }), '-15.2 LUFS'],
    [sound({ peak: -0.9 }), 'its peak is -0.9'],
    [sound({ from: 0.2 }), 'starts only at 0.20 s'],
    [sound({ to: 17.9 }), 'ends 0.77 s after her last word'],
    [sound({ edges: { first: -12, last: -120 } }), 'a click'],
    [sound({ gaps: [{ from: 3, to: 3.9 }] }), 'a pause of 0.90 s'],
  ])('holds back a bad one (%#)', (measured, why) => {
    expect(wrongIn(measured).join('\n')).toContain(why);
  });

  it('tells a flicker from what only moves', () => {
    const share = (frames: readonly number[]): number => {
      const flicker = new Flicker();
      for (const value of frames) flicker.add(new Uint8Array(100).fill(value));
      return flicker.share;
    };
    const steps = Array.from({ length: 40 }, (_, i) => i);
    expect(share(steps.map((i) => 2 * i))).toBe(0);
    expect(share(steps.map(() => 7))).toBe(0);
    // Two browsers in turn, one drawing a little brighter.
    expect(share(steps.map((i) => 2 * i + (i % 2) * 20))).toBe(1);
  });

  it('reads what ffmpeg says', () => {
    const said = 'freeze_start: 1.2\nfreeze_duration: 0.1\nfreeze_end: 1.3\nfreeze_start: 9.5\n';
    expect(stillIn(said, 10)).toBeCloseTo(0.5);
    expect(stillIn('', 10)).toBe(0);
    const summary =
      'I: -70.0 LUFS\nIntegrated loudness:\n    I:         -14.1 LUFS\n  True peak:\n    Peak:       -4.3 dBFS';
    expect(readLoudness(summary)).toEqual({ lufs: -14.1, peak: -4.3 });
    expect(() => readLoudness('nothing')).toThrow('does not read');
  });
});

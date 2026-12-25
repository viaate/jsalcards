/**
 * The evening of a day schools closed, from the plan to files ready to go out, one step after the
 * other. What a step made is kept in the day's folder and found there again, so the same command
 * after a crash goes on where it stopped, and pays for no voice and draws no video twice.
 *
 * Nothing here schedules or posts. What reaches the network, the browser and ffmpeg is in `Tools`
 * (reels.ts), so a test can stand in for it.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Report } from './look.ts';
import { beside } from './look.ts';
import { hold } from './lock.ts';
import { placeOf } from './place.ts';
import { Unread } from './site.ts';
import type { DayPlan, Planned } from './plan-day.ts';
import type { Script } from './script-check.ts';
import type { Count } from './script-scene.ts';
import { outAt } from './when.ts';
import { numberText } from './words.ts';

/** A song of social/zernio/songs.json, as far as it is needed here. */
export interface Song {
  readonly clip: string;
  readonly name: string;
  readonly artist: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly bpm: number;
  readonly seconds: number;
  /** What a person looks at before it goes out: it is on no list any more, for one. */
  readonly look?: readonly string[];
}

/** What is found in a script or a voice: why it may not go, and what a person looks at. */
export interface Found {
  readonly wrong: readonly string[];
  readonly look: readonly string[];
}

export interface Tools {
  readonly plan: (day: string) => Promise<DayPlan>;
  /** The next song for each area, and none of the clips `not`. Throws when it cannot be known. */
  readonly songs: (
    day: string,
    areas: readonly string[],
    not: readonly string[],
  ) => Promise<Readonly<Record<string, Song>>>;
  /** What there is to write a script from. */
  readonly facts: (day: string, area: string) => Promise<readonly string[]>;
  /** Reads a script. Throws when it is none. */
  readonly read: (file: string) => Script;
  /**
   * Holds a script to its day, whose video ends on `ends`. Throws Unread when the day did not read.
   */
  readonly check: (file: string) => Promise<Found & { readonly ends: Count }>;
  /** Throws when no video can be drawn on this machine. */
  readonly ready: () => Promise<void>;
  /** Has it said, or takes the voice that is there. Throws when there is none to be had. */
  readonly speak: (
    file: string,
  ) => Promise<Found & { readonly lines: readonly string[]; readonly paid: number }>;
  /** Runs the video command, which leaves a file made from the same as it is. Null: no video. */
  readonly make: (args: readonly string[], out: string) => Promise<Report | null>;
  readonly say: (line: string) => void;
  readonly now: () => number;
}

export interface Asked {
  readonly day: string;
  readonly folder: string;
  /** Go on without a voice where nobody wrote a script. */
  readonly tiktokOnly?: boolean;
  /** An area whose song is to be another one. */
  readonly newSong?: string | undefined;
}

/** What the folder remembers of the day: day.json. */
interface Kept extends DayPlan {
  readonly songs: Readonly<Record<string, Song>>;
}

/** Whole or not at all, for a run can be stopped at any moment. */
function write(file: string, value: string): void {
  writeFileSync(`${file}.part`, value);
  renameSync(`${file}.part`, file);
}
const writeJson = (file: string, value: unknown): void => {
  write(file, `${JSON.stringify(value, null, 2)}\n`);
};
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8')) as unknown;

const counted = ({ closed, late }: Count): string =>
  `${numberText(closed)} closed, ${numberText(late)} late`;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * The part of a post a person may have written into the plan (docs/reels.md): which try it is, and
 * the post that was deleted in the app.
 */
interface Try {
  readonly again?: number;
  readonly gone?: string;
}
type OldPlan = { reels?: readonly { area: string; instagram?: Try; tiktok?: Try }[] } | null;

/** One reel as the posting tool reads it (docs/reels.md, "The plan file"). */
interface Reel {
  readonly area: string;
  readonly at: string;
  readonly caption: string;
  readonly instagram?: Try & { readonly file: string; readonly syntheticVoice: true };
  readonly tiktok?: Try & {
    readonly file: string;
    readonly song: Pick<Song, 'clip' | 'name' | 'artist' | 'startMs' | 'endMs'>;
  };
}

/** Makes everything that can be made. Whether every reel is ready. */
export async function evening(asked: Asked, tools: Tools): Promise<boolean> {
  const done = hold(join(asked.folder, 'running'));
  try {
    return await steps(asked, tools);
  } finally {
    done();
  }
}

async function steps(asked: Asked, tools: Tools): Promise<boolean> {
  const { day, folder } = asked;
  const { say } = tools;
  const file = (name: string): string => join(folder, name);
  const planFile = file('plan.json');

  // 1. The plan, the same however often this runs. One without a reel is not kept: nothing is
  // built on it, and a storm must not be missed for it.
  const dayFile = file('day.json');
  const old = existsSync(dayFile) ? (readJson(dayFile) as Kept) : null;
  if (old !== null && old.day !== day) {
    throw new Error(`${folder} is the folder of ${old.day}: take another`);
  }
  let kept: Kept;
  if (old !== null && old.reels.length > 0) kept = old;
  else {
    kept = { ...(await tools.plan(day)), songs: {} };
    if (kept.reels.length > 0) writeJson(dayFile, kept);
  }
  for (const note of kept.notes) say(note);
  const reels = kept.reels.flatMap((reel) => {
    const at = outAt(day, reel.clock, tools.now());
    if (at === null) say(`no reel of ${reel.area}: the morning after is over`);
    return at === null ? [] : [{ ...reel, at }];
  });
  if (reels.length === 0) {
    say(`no reel for ${day}: there is nothing to do`);
    return true;
  }
  for (const { area, at, caption } of reels) say(`\n${area}, out ${at}\n${caption}`);
  say('');

  // 2. A song for each.
  const { newSong } = asked;
  if (newSong !== undefined && !reels.some(({ area }) => area === newSong)) {
    throw new Error(`there is no reel of ${newSong} on ${day}`);
  }
  const without = reels.map(({ area }) => area).filter((area) => kept.songs[area] === undefined);
  /** New songs for `areas`, none of them one the day has already: kept only when that is so. */
  const take = async (areas: readonly string[]): Promise<void> => {
    if (areas.length === 0) return;
    const not = Object.values(kept.songs).map(({ clip }) => clip);
    const given = await tools.songs(day, areas, not);
    const clips = [...not, ...areas.map((area) => given[area]?.clip)];
    if (new Set(clips).size < clips.length) {
      throw new Error('there is no other song left: add one to social/zernio/songs.json');
    }
    kept = { ...kept, songs: { ...kept.songs, ...given } };
    writeJson(dayFile, kept);
  };
  await take(without);
  if (newSong !== undefined && !without.includes(newSong)) await take([newSong]);

  // 3. The words, before the long work: a person or an agent writes them from the facts.
  const scriptOf = (area: string): string => file(`${area}.script.json`);
  const missing = reels.filter(({ area }) => !existsSync(scriptOf(area)));
  if (missing.length > 0 && asked.tiktokOnly !== true) {
    for (const { area } of missing) {
      const facts = await tools.facts(day, area);
      write(file(`${area}.facts.txt`), `${facts.join('\n')}\n`);
      say(`${facts.join('\n')}\n`);
    }
    for (const { area } of missing)
      say(`STOPPED: ${area} has no script yet. Write ${scriptOf(area)}`);
    say(
      'from the facts above (docs/reels.md, "The script"), then run the same command again. With\n' +
        '--tiktok-only it goes on without a voice, and without a reel on Instagram.',
    );
    return false;
  }
  const about = missing.map(({ area }) => `no reel of ${area} on Instagram: it has no script`);
  const voiced: string[] = [];
  let mend = 0;
  for (const { area, closed, late } of reels.filter((reel) => !missing.includes(reel))) {
    const all: string[] = [];
    let look: readonly string[] = [];
    try {
      const { day: of, place } = tools.read(scriptOf(area));
      // Before the site is asked: it may have no such day, and would be blamed for it.
      if (of !== day || placeOf(place).slug !== area) {
        throw new Error(`it is the script of ${place} on ${of}`);
      }
      const held = await tools.check(scriptOf(area));
      if (held.ends.closed !== closed || held.ends.late !== late) {
        // Told before what is wrong with the words: they may be right for the plan.
        throw new Unread(
          `the record of ${day} changed since it was planned: ${area} ends on ` +
            `${counted(held.ends)} now, and the plan says ${counted({ closed, late })}. Delete ` +
            `${dayFile} and run the same command again`,
        );
      }
      ({ look } = held);
      all.push(...held.wrong);
    } catch (error) {
      // The site did not answer, or has another day by now: no script is at fault.
      if (error instanceof Unread) throw error;
      all.push(messageOf(error));
    }
    for (const line of all) say(`WRONG    ${area}: ${line}`);
    for (const line of look) say(`Look at  ${area}: ${line}`);
    if (all.length === 0) voiced.push(area);
    else if (asked.tiktokOnly === true) {
      about.push(`no reel of ${area} on Instagram: its script is not right`);
    } else mend += all.length;
  }
  if (mend > 0) {
    say(
      'STOPPED: mend the script, then run the same command again. Nothing was paid for. With\n' +
        '--tiktok-only it goes on without that reel on Instagram.',
    );
    return false;
  }

  // What a video needs of this machine, before a voice is paid for.
  const files = [
    ...reels.map(({ area }) => `${area}-tiktok`),
    ...voiced.map((area) => `${area}-instagram`),
  ];
  if (files.some((name) => !existsSync(file(`${name}.mp4`)))) await tools.ready();

  // 4. The voices. One that cannot be had takes only its own reel with it.
  const left: string[] = [];
  const leave = (words: string): void => {
    left.push(words);
    say(words);
  };
  const spoken = new Set<string>();
  for (const area of voiced) {
    try {
      const { wrong, look, lines, paid } = await tools.speak(scriptOf(area));
      say(`\n${area}: the voice is there, ${numberText(paid)} letters paid for now`);
      for (const line of lines) say(line);
      for (const line of look) say(`Look at  ${area}: ${line}`);
      about.push(
        `${area}'s voice`,
        ...lines.map((line) => `  ${line}`),
        ...look.map((line) => `  Look at  ${line}`),
      );
      if (wrong.length === 0) spoken.add(area);
      else {
        leave(
          `NO INSTAGRAM for ${area}: ${wrong.join('; ')}. Mend its script and run the same command ` +
            'again',
        );
      }
    } catch (error) {
      leave(`NO INSTAGRAM for ${area}: ${messageOf(error)}`);
    }
  }

  // 5. The videos, each looked at by the command that makes it.
  const before = existsSync(planFile) ? (readJson(planFile) as OldPlan) : null;
  const tryOf = (area: string, platform: 'instagram' | 'tiktok'): Try => {
    const said: Try = before?.reels?.find((reel) => reel.area === area)?.[platform] ?? {};
    const { again, gone } = said;
    return { ...(again === undefined ? {} : { again }), ...(gone === undefined ? {} : { gone }) };
  };
  /** The file's name when it may go out, else null. */
  const make = async (
    { area, closed, late }: Planned,
    platform: 'Instagram' | 'TikTok',
    args: readonly string[],
  ): Promise<string | null> => {
    const name = `${area}-${platform.toLowerCase()}.mp4`;
    say(`\n${name}`);
    const report = await tools.make([...args, '--out', file(name), '--keep'], file(name));
    const wrong = report === null ? ['the video was not made'] : [...report.wrong];
    if (report !== null) {
      const { last, lines } = report;
      const ends = counted(last);
      if (last.closed !== closed || last.late !== late) {
        wrong.push(
          `it ends on ${ends}, and the caption says ${numberText(closed)} and ` +
            `${numberText(late)}: delete ${dayFile} and run the same command again`,
        );
      }
      about.push(name, `  ends on ${ends}`, ...lines.map((line) => `  ${line}`));
      about.push(`  look at ${beside(file(name), '.jpg')}`);
    }
    if (wrong.length === 0) return name;
    leave(`NO ${platform.toUpperCase()} for ${area}: ${wrong.join('; ')}`);
    return null;
  };
  const ready: Reel[] = [];
  for (const reel of reels) {
    const { area, at, caption } = reel;
    const song = kept.songs[area];
    if (song === undefined) throw new Error(`no song was given for ${area}`);
    const tiktok = await make(reel, 'TikTok', [
      ...['--day', day, '--place', area],
      ...['--bpm', String(song.bpm), '--seconds', String(song.seconds)],
    ]);
    const instagram = spoken.has(area)
      ? await make(reel, 'Instagram', ['--script', scriptOf(area)])
      : null;
    const { clip, name, artist, startMs, endMs, look = [] } = song;
    if (tiktok !== null) {
      about.push(
        `  ${area}'s song: ${name} by ${artist}`,
        ...look.map((line) => `  Look at  ${line}`),
      );
    }
    ready.push({
      area,
      at,
      caption,
      ...(instagram === null
        ? {}
        : { instagram: { file: instagram, syntheticVoice: true, ...tryOf(area, 'instagram') } }),
      ...(tiktok === null
        ? {}
        : {
            tiktok: {
              file: tiktok,
              song: { clip, name, artist, startMs, endMs },
              ...tryOf(area, 'tiktok'),
            },
          }),
    });
    // After each, so a run that is stopped leaves a plan of what is ready.
    writeJson(planFile, {
      day,
      reels: ready.filter((one) => one.instagram !== undefined || one.tiktok !== undefined),
    });
  }

  // 6. What there is to look at.
  const report = [...about, ...left].join('\n');
  write(file('report.txt'), `${report}\n`);
  say(`\n${report}\n`);
  if (ready.every((one) => one.instagram === undefined && one.tiktok === undefined)) {
    say('No file is ready, so there is nothing to schedule.');
    return false;
  }
  say(`${planFile}: look at every file, then`);
  say('  cd ../social/zernio');
  say(`  npm run zernio -- check ${planFile}`);
  say(`  npm run zernio -- schedule ${planFile}`);
  return left.length === 0;
}

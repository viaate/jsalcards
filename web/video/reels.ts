/**
 * The evening of a day schools closed: `npm run reels -- --day 2026-12-15`.
 *
 * Plans the day, picks the songs, has the scripts said and makes the videos (evening.ts), and leaves
 * a plan for social/zernio to check and to schedule. It posts nothing. docs/reels.md has the run.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { canDraw } from './browser.ts';
import { evening } from './evening.ts';
import type { Song, Tools } from './evening.ts';
import { MADE_WRONG, beside } from './look.ts';
import type { Report } from './look.ts';
import { placeOf } from './place.ts';
import { planDay } from './plan-day.ts';
import { QUIET, throughProxy } from './proxy.ts';
import { isDay } from './record.ts';
import { readScene } from './script-day.ts';
import { factsOf } from './script-facts.ts';
import { countAt } from './script-scene.ts';
import { holdScript, planOf, scriptIn } from './script-run.ts';
import { outside } from './voice-net.ts';
import { speak } from './voice.ts';
import { dayToPlan } from './when.ts';
import { numberText } from './words.ts';

const here = import.meta.dirname;
const TOP = join(here, '../..');

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const USAGE = `npm run reels -- [--day YYYY-MM-DD (the day schools closed; the last whole one)] [--folder FOLDER (web/video/out/reels-<day>)]
  [--plan (only say which areas get a reel)]
  [--tiktok-only (go on where an area has no script)]
  [--new-song AREA (another song for its TikTok)]
  [--used CLIP,CLIP (the songs that went out, oldest first, instead of asking Zernio)]
  [--now 2026-12-16T03:00:00-05:00 (as if it were then, to look at a past day)]
  [--browsers N] [--chromium PATH (or CHROMIUM)]`;

interface Options {
  readonly used: string | undefined;
  readonly now: number;
  readonly chromium: string | undefined;
  /** What the video command is given beside what the evening asks of it. */
  readonly drawing: readonly string[];
}

const toolsOf = ({ used, now, chromium, drawing }: Options): Tools => ({
  say,
  now: () => now,
  plan: (day) => planDay(day, now),
  ready: () => canDraw(chromium),
  songs(day, areas, not) {
    // On its own: it knows whether to go through the proxy, by the key it has.
    const own = join(TOP, '.env');
    const env = { ...process.env };
    delete env.NODE_USE_ENV_PROXY;
    const run = spawnSync(
      process.execPath,
      [
        ...(existsSync(own) ? [`--env-file=${own}`] : []),
        join(TOP, 'social/zernio/zernio.mjs'),
        ...['next-songs', day, ...areas],
        ...not.flatMap((clip) => ['--not', clip]),
        ...(used === undefined ? [] : ['--used', used]),
      ],
      { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', env },
    );
    if (run.status !== 0) {
      throw new Error(
        'no song was picked, and the reason is above. Nothing is lost: run the same command again ' +
          'once that is mended (docs/reels.md, "When something goes wrong")',
      );
    }
    return Promise.resolve(JSON.parse(run.stdout) as Record<string, Song>);
  },
  async facts(day, area) {
    return factsOf((await readScene(day, area)).scene);
  },
  read: scriptIn,
  async check(file) {
    const { told, result } = await holdScript(file);
    const ends = countAt(told.scene, told.scene.end);
    return { wrong: result.wrong, look: result.look, ends };
  },
  async speak(file) {
    const held = await holdScript(file);
    const spoken = await speak(held.script.text, dirname(file), outside);
    const { wrong, look, lines, cut } = planOf(held, spoken);
    const long = `the video is ${cut.seconds.toFixed(2)} s, ${numberText(held.script.text.length)} letters`;
    return { wrong, look, lines: [...lines, long], paid: spoken.paid };
  },
  make(args, out) {
    // On its own: a browser that dies takes no more than its own video with it.
    const { status } = spawnSync(
      process.execPath,
      [QUIET, join(here, 'make.ts'), ...args, ...drawing],
      {
        stdio: 'inherit',
      },
    );
    const report = beside(out, '.json');
    const made = (status === 0 || status === MADE_WRONG) && existsSync(report);
    return Promise.resolve(made ? (JSON.parse(readFileSync(report, 'utf8')) as Report) : null);
  },
});

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      day: { type: 'string' },
      folder: { type: 'string' },
      plan: { type: 'boolean', default: false },
      'tiktok-only': { type: 'boolean', default: false },
      'new-song': { type: 'string' },
      used: { type: 'string' },
      now: { type: 'string' },
      browsers: { type: 'string' },
      chromium: { type: 'string', default: process.env.CHROMIUM },
      help: { type: 'boolean', default: false },
    },
  });
  const now = args.now === undefined ? Date.now() : Date.parse(args.now);
  if (Number.isNaN(now)) throw new Error('--now is a time like 2026-12-16T03:00:00-05:00');
  const { day = args.help ? '' : dayToPlan(now), folder: asked, browsers, chromium } = args;
  if (args.help || !isDay(day)) {
    say(USAGE);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  if (args.day === undefined) say(`The day schools closed: ${day}`);
  if (args.plan) {
    const { reels, notes } = await planDay(day, now);
    for (const note of notes) say(note);
    for (const { area, caption } of reels) say(`\n${area}\n${caption}`);
    if (reels.length === 0) say(`no reel for ${day}`);
    return;
  }
  const folder = resolve(asked ?? join(here, 'out', `reels-${day}`));
  mkdirSync(folder, { recursive: true });
  const newSong = args['new-song'];
  const drawing = [
    ...(browsers === undefined ? [] : ['--browsers', browsers]),
    ...(chromium === undefined ? [] : ['--chromium', chromium]),
  ];
  const whole = await evening(
    {
      day,
      folder,
      tiktokOnly: args['tiktok-only'],
      newSong: newSong === undefined ? undefined : placeOf(newSong).slug,
    },
    toolsOf({ used: args.used, now, chromium, drawing }),
  );
  if (!whole) process.exitCode = 1;
}

throughProxy();
try {
  await main();
} catch (error) {
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    process.stderr.write(`${at.message}\n`);
  }
  process.exitCode = 1;
}

/**
 * Makes a storm's video: `npm run video -- --day 2026-12-15 --place michigan`. Which places of a
 * day are worth one, `npm run reels` says (area.ts).
 *
 * Reads the site's own public files (the school directory, the time zones, the day's record),
 * works out the story (story.ts), draws every frame of it on a page of its own (stage.ts) in
 * headless Chromium, and packs the frames with ffmpeg. With --script the clock follows the voice
 * (voice-plan.ts), which is laid under it (voice-mix.ts). Beside the video it leaves a sheet of
 * its frames and what was measured in it (look.ts). docs/video.md has the options.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';

import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'vite';

import { aimOf } from './aim.ts';
import { SCALE, SCREEN } from './camera.ts';
import { mayTurn } from './day.ts';
import type { Told } from './day.ts';
import type { Job } from './design.ts';
import { ffmpeg } from './ffmpeg.ts';
import { linesOf, measure, sheet, wrongIn } from './look.ts';
import type { Shown } from './look.ts';
import { openDay } from './open.ts';
import type { Opened } from './open.ts';
import { placeOf } from './place.ts';
import { isDay } from './record.ts';
import { checkScript, readScript } from './script-check.ts';
import type { Script } from './script-check.ts';
import { toldScene } from './script-day.ts';
import type { Drawn } from './stage.ts';
import { FPS, builds, oneByOne } from './story.ts';
import type { School } from './story.ts';
import { layVoice } from './voice-mix.ts';
import { voicePlan } from './voice-plan.ts';
import { heardIn, loudness, readSound } from './voice-sound.ts';
import type { Cut, Pair } from './voice-times.ts';
import { keptVoice } from './voice.ts';
import { isTold } from './when.ts';
import { WHYS, clockLetters, clockText, numberText } from './words.ts';

const here = import.meta.dirname;

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** The lower 48 from corner to corner. */
const COUNTRY: readonly School[] = [
  { lon: -124.8, lat: 49.4 },
  { lon: -66.9, lat: 24.5 },
];

/** How a video is asked for beside its place. */
interface Wish {
  readonly why: string;
  readonly bpm: number | null;
  readonly clock: readonly Pair[] | null;
  readonly seconds: number;
}

/** What the page needs to draw `place`'s day. */
function jobOf({ day, site, shapes }: Opened, told: Told, wish: Wish): Job {
  const { place, story, clock } = told;
  const name = day.record.day;
  if (!builds(story)) {
    const count = story.closed + story.late;
    const all = count === 1 ? 'the only school' : `all ${numberText(count)} schools`;
    throw new Error(
      `${all} in ${place.name} came on in the same minute, so there is nothing to build up: ` +
        'try a bigger place',
    );
  }
  if (told.dark > 0) {
    say(
      `${place.name}: the site's map had ${numberText(told.dark)} of these ` +
        `${numberText(told.lit.size)} schools dark at ${clockText(story.end)}, a gap in the ` +
        'reading (docs/video.md)',
    );
  }
  return {
    story: oneByOne(story),
    place: place.name,
    day: name,
    ...wish,
    zone: clockLetters(clock),
    aim: aimOf(place, story.schools, shapes),
    wide: place.slug === 'us' ? COUNTRY : null,
    dots: [...site.lngLat],
  };
}

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

/** Serves the page built in `root` to this machine alone. */
async function serve(root: string): Promise<Server> {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = resolve(root, `.${path}`);
    if (relative(root, file).startsWith('..') || !existsSync(file) || extname(file) === '') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    });
    createReadStream(file).pipe(response);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return server;
}

const USAGE = `npm run video -- --day YYYY-MM-DD [--place us|michigan|great-lakes]
  [--bpm 120] [--why snow] [--seconds 10] [--browsers N] [--out FILE.mp4]
npm run video -- --script FILE.json (its day and place, told by its voice) [--why ...]
  [--keep (leave the file as it is when it was made from the same)]
  [--stills 0,90,180 (PNG frames beside the video's name, no video)]
  [--chromium PATH (or CHROMIUM; Playwright's own by default)]`;

/** A voice for the video: its file, the part of it that is heard, and when what is said. */
interface Voice {
  readonly sound: string;
  readonly cut: Cut;
  readonly said: readonly { readonly second: number; readonly words: string }[];
}

/** The video to make: what is on it, and the file it goes to. */
interface Film {
  readonly job: Job;
  readonly voice: Voice | null;
  readonly out: string;
}

/** What stands beside a finished video, for `--keep`, the evening's run (reels.ts) and a person. */
export interface Report {
  /** What the video was made from. */
  readonly made: string;
  readonly bytes: number;
  readonly place: string;
  readonly day: string;
  /** What the first and the last frame count. */
  readonly first: Shown;
  readonly last: Shown;
  /** The frames of the sheet, in its order. */
  readonly frames: readonly Shown[];
  /** The measured file in words, and why it is not to go out. */
  readonly lines: readonly string[];
  readonly wrong: readonly string[];
}

const beside = (out: string, end: string): string => out.replace(/\.mp4$/, end);

const madeFrom = ({ job, voice }: Film): string => {
  const hash = createHash('sha256').update(JSON.stringify(job));
  if (voice !== null) hash.update(JSON.stringify(voice.cut)).update(readFileSync(voice.sound));
  return hash.digest('hex').slice(0, 16);
};

/** The report of `film` when its file is there whole and was made from the same. */
function madeBefore(film: Film): Report | null {
  try {
    const report = JSON.parse(readFileSync(beside(film.out, '.json'), 'utf8')) as Report;
    const same = report.made === madeFrom(film) && statSync(film.out).size === report.bytes;
    return same ? report : null;
  } catch {
    return null;
  }
}

function tell({ frames, lines, wrong }: Report): void {
  for (const { second, closed, late, words } of frames) {
    if (words === undefined) continue;
    const counts = `${numberText(closed)} closed, ${numberText(late)} late`;
    say(`${second.toFixed(2).padStart(5)} s  ${counts} as she says "${words}"`);
  }
  for (const line of lines) say(line);
  for (const line of wrong) say(`WRONG: ${line}`);
  if (wrong.length > 0) process.exitCode = 1;
}

/** How many frames of a video without a voice are on its sheet. */
const SHEET = 12;

/** Measures the finished `file` and draws its sheet; the report is written once it is in place. */
async function lookAt(film: Film, file: string, drawn: readonly Drawn[]): Promise<Report> {
  const { job, voice, out } = film;
  const end = drawn.length - 1;
  const shown = (second: number, words?: string): Shown => {
    const frame = Math.min(end, Math.max(0, Math.round(second * FPS)));
    const { closed = 0, late = 0 } = drawn[frame] ?? {};
    return { second: frame / FPS, closed, late, ...(words === undefined ? {} : { words }) };
  };
  const [first, last] = [shown(0), shown(end / FPS)];
  const middle =
    voice === null
      ? Array.from({ length: SHEET - 2 }, (_, i) => shown((end * (i + 1)) / (SHEET - 1) / FPS))
      : voice.said.map(({ second, words }) => shown(second, words));
  const frames = [first, ...middle, last].sort((a, b) => a.second - b.second);
  const measured = await measure(file, drawn.length, voice !== null);
  const wrong = wrongIn(measured);
  for (const [name, { closed, late }] of Object.entries({ first, last })) {
    if (closed !== job.story.closed || late !== job.story.late) {
      wrong.push(
        `the ${name} frame counts ${numberText(closed)} closed and ${numberText(late)} late, not ` +
          `${numberText(job.story.closed)} and ${numberText(job.story.late)}`,
      );
    }
  }
  sheet(file, [...new Set(frames.map(({ second }) => second))], beside(out, '.jpg'));
  return {
    made: madeFrom(film),
    bytes: measured.bytes,
    place: job.place,
    day: job.day,
    first,
    last,
    frames,
    lines: linesOf(measured),
    wrong,
  };
}

async function draw(
  film: Film,
  {
    stills,
    browsers,
    chromium: executablePath,
  }: { stills: readonly number[] | undefined; browsers: number; chromium: string | undefined },
): Promise<void> {
  const { job, voice, out } = film;
  const browser = await chromium.launch({
    ...(executablePath === undefined ? {} : { executablePath }),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  // Its own folder, so two videos can be made at once.
  const folder = mkdtempSync(join(tmpdir(), 'snowlight-video-'));
  // Stopped halfway (Ctrl-C), too, it leaves nothing behind.
  const clean = (): void => {
    rmSync(folder, { recursive: true, force: true });
  };
  process.once('exit', clean);
  const root = join(folder, 'page');
  let server: Server | null = null;
  try {
    await build({
      configFile: join(here, 'vite.config.ts'),
      logLevel: 'warn',
      build: { outDir: root },
    });
    server = await serve(root);
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/video/index.html`;
    const open = async (): Promise<{ page: Page; frames: number }> => {
      const context = await browser.newContext({
        viewport: SCREEN,
        deviceScaleFactor: SCALE,
        serviceWorkers: 'block',
      });
      // The page is this machine's alone: nothing in it reaches the network.
      await context.route(
        (asked) => asked.hostname !== '127.0.0.1',
        (route) => route.abort(),
      );
      const page = await context.newPage();
      page.on('pageerror', (error) => {
        say(`page: ${error.message}`);
      });
      await page.goto(url);
      await page.waitForFunction(() => 'stage' in window);
      const frames = await page.evaluate((given) => window.stage.open(given), job);
      return { page, frames };
    };
    const pictures = join(folder, 'pictures');
    mkdirSync(pictures);
    const began = Date.now();
    mkdirSync(dirname(out), { recursive: true });
    const first = await open();
    const todo = stills ?? Array.from({ length: first.frames }, (_, i) => i);
    const { closed, late } = job.story;
    say(
      `${job.place}, ${job.day}: ${String(closed)} closed, ${String(late)} late; ` +
        `${String(todo.length)} frames`,
    );
    const drawn: Drawn[] = [];
    const drawer = async (page: Page): Promise<(frame: number) => Promise<string>> => {
      const camera = await page.context().newCDPSession(page);
      return async (frame) => {
        drawn[frame] = await page.evaluate((n) => window.stage.draw(n), frame);
        // The browser's own picture of the page, as it stands: whole and lossless.
        const { data } = await camera.send('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: true,
          clip: { x: 0, y: 0, ...SCREEN, scale: SCALE },
        });
        return data;
      };
    };
    // The browsers take the frames in turn, so what one draws unlike the others would flicker.
    // Each draws the nearest view and the widest first, and all must be the same picture.
    const widest = job.clock?.[0]?.[0] ?? 1.4;
    const trial = [0, Math.min(first.frames - 1, Math.round(widest * FPS))];
    const pattern = (async () => {
      const draw = await drawer(first.page);
      const same: string[] = [];
      for (const frame of trial) same.push(await draw(frame));
      return { draw, same };
    })();
    let next = 0;
    const work = async (page: Page): Promise<void> => {
      const { draw: firstDraws, same } = await pattern;
      const draw = page === first.page ? firstDraws : await drawer(page);
      if (page !== first.page) {
        for (const [i, frame] of trial.entries()) {
          if ((await draw(frame)) !== same[i]) {
            throw new Error(
              `two browsers drew frame ${String(frame)} differently: the video would flicker`,
            );
          }
        }
      }
      for (let at = next++; at < todo.length; at = next++) {
        const frame = todo[at] ?? 0;
        const data = await draw(frame);
        writeFileSync(
          stills === undefined
            ? join(pictures, `${String(at).padStart(5, '0')}.png`)
            : beside(out, `-${String(frame).padStart(3, '0')}.png`),
          Buffer.from(data, 'base64'),
        );
      }
    };
    const others = Array.from(
      { length: Math.min(browsers, Math.ceil(todo.length / 30)) - 1 },
      async () => work((await open()).page),
    );
    await Promise.all([work(first.page), ...others]);
    if (stills === undefined) {
      const silent = join(folder, 'silent.mp4');
      ffmpeg([
        ...['-framerate', String(FPS), '-i', join(pictures, '%05d.png')],
        ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
        ...['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '17'],
        ...['-maxrate', '10M', '-bufsize', '10M', '-g', String(FPS), '-an'],
        ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
        ...['-map_metadata', '-1', '-movflags', '+faststart', silent],
      ]);
      // Whole or not at all, for a run can be stopped at any moment.
      const part = `${out}.part.mp4`;
      if (voice === null) copyFileSync(silent, part);
      else layVoice({ picture: silent, ...voice }, part, folder);
      const report = await lookAt(film, part, drawn);
      renameSync(part, out);
      writeFileSync(beside(out, '.json'), `${JSON.stringify(report, null, 2)}\n`);
      tell(report);
      say(`look at ${beside(out, '.jpg')}`);
    }
    say(
      `${stills === undefined ? out : `${String(stills.length)} pictures beside ${out}`} in ` +
        `${String(Math.round((Date.now() - began) / 1000))} s`,
    );
  } finally {
    await browser.close();
    server?.close();
    clean();
  }
}

/** The voice of `script`, kept beside it (script-cli.ts speak), and the clock it gives the day. */
function voicedBy(
  script: Script,
  folder: string,
  opened: Opened,
  told: Told,
): { voice: Voice; clock: readonly Pair[]; seconds: number } {
  const { scene, names, parts } = toldScene(opened, told);
  const result = checkScript(script, scene, names, parts);
  const spoken = result.wrong.length > 0 ? null : keptVoice(script.text, folder);
  if (spoken === null) {
    const why = result.wrong.length > 0 ? result.wrong.join('\n') : 'nobody has said it yet';
    throw new Error(`the script is not ready (video/script-cli.ts speak):\n${why}`);
  }
  const plan = voicePlan(result, scene, spoken.letters, heardIn(loudness(readSound(spoken.sound))));
  if (plan.wrong.length > 0) throw new Error(plan.wrong.join('\n'));
  const { cut, pairs, said } = plan;
  return {
    voice: { sound: spoken.sound, cut, said },
    clock: pairs,
    seconds: cut.seconds,
  };
}

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      day: { type: 'string' },
      place: { type: 'string' },
      script: { type: 'string' },
      keep: { type: 'boolean', default: false },
      seconds: { type: 'string' },
      why: { type: 'string', default: 'weather' },
      bpm: { type: 'string' },
      out: { type: 'string' },
      browsers: { type: 'string' },
      stills: { type: 'string' },
      chromium: { type: 'string', default: process.env.CHROMIUM },
      help: { type: 'boolean', default: false },
    },
  });
  const script =
    args.script === undefined ? null : readScript(JSON.parse(readFileSync(args.script, 'utf8')));
  const name = script?.day ?? args.day;
  if (args.help || name === undefined || !isDay(name)) {
    say(USAGE);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  const own = [args.day, args.place, args.bpm, args.seconds];
  if (script !== null && own.some((given) => given !== undefined)) {
    throw new Error('with --script, the day, the place and the length come from it, and no beat');
  }
  const seconds = Number(args.seconds ?? 10);
  if (!(seconds >= 8 && seconds <= 15)) throw new Error('--seconds is 8 to 15');
  const bpm = args.bpm === undefined ? null : Number(args.bpm);
  if (bpm !== null && !(bpm >= 60 && bpm <= 200)) throw new Error('--bpm is 60 to 200');
  const browsers = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error('--browsers is 1 or more');
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  if (!WHYS.includes(args.why)) throw new Error(`--why is one of ${WHYS.join(', ')}`);
  const stills = args.stills?.split(',').map(Number);
  // Asked for now, not after minutes of drawing.
  if (stills === undefined) ffmpeg(['-version']);
  const place = placeOf(script?.place ?? args.place ?? 'us');
  const opened = await openDay(name);
  const { record } = opened.day;
  const told = opened.day.tell(place);
  if (told === null) throw new Error(`no school in ${place.name} was closed or late on ${name}`);
  if (!isTold(record)) say(`${name} is not over yet: this is the record so far`);
  if (mayTurn(told, record.final)) {
    say(
      `${place.name} is mostly late starts, and many of those still close or go remote until ` +
        'about 9 AM: it is best made after that',
    );
  }
  const voiced =
    script === null || args.script === undefined
      ? { voice: null, clock: null, seconds }
      : voicedBy(script, dirname(resolve(args.script)), opened, told);
  const film: Film = {
    job: jobOf(opened, told, {
      why: args.why,
      bpm,
      clock: voiced.clock,
      seconds: voiced.seconds,
    }),
    voice: voiced.voice,
    out: resolve(args.out ?? join(here, 'out', `${name}-${place.slug}.mp4`)),
  };
  const frames = Math.round(film.job.seconds * FPS);
  if (stills?.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  const before = args.keep && stills === undefined ? madeBefore(film) : null;
  if (before !== null) {
    say(`${film.out} is there already`);
    tell(before);
    return;
  }
  await draw(film, { stills, browsers, chromium: args.chromium });
}

try {
  await main();
} catch (error) {
  // One line for whoever typed the command; the cause, if there is one, on the next.
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    process.stderr.write(`${at.message}\n`);
  }
  process.exitCode = 1;
}

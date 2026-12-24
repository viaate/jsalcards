/**
 * Makes a storm's video: `npm run video -- --day 2026-12-15 --place michigan`. On a storm morning
 * `npm run video -- --storms 2026-12-15` says which places are worth one (storms.ts), and with
 * `--make 3` makes the best three.
 *
 * Reads the site's own public files (the school directory, the time zones, the day's record),
 * works out the story (story.ts), draws every frame of it on a page of its own (stage.ts) in
 * headless Chromium, and packs the frames with ffmpeg. docs/video.md has the options.
 */
import { spawnSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
import { dayIn, mayTurn } from './day.ts';
import type { Day, Told } from './day.ts';
import type { Job } from './design.ts';
import { PLACES, placeOf } from './place.ts';
import type { Place, Shape } from './place.ts';
import { isDay, readDay, sameStamp } from './record.ts';
import { dayFile, readSite } from './site.ts';
import type { Site } from './site.ts';
import { WAIT, picksOf, tableOf } from './storms.ts';
import { FPS, builds, oneByOne } from './story.ts';
import type { School } from './story.ts';
import { WHYS, clockLetters, clockText, numberText } from './words.ts';

const here = import.meta.dirname;

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** One line for whoever typed the command; the cause, if there is one, on the next. */
function complain(error: unknown): void {
  for (let at = error; at instanceof Error; at = at.cause) process.stderr.write(`${at.message}\n`);
  process.exitCode = 1;
}

/** The lower 48 from corner to corner. */
const COUNTRY: readonly School[] = [
  { lon: -124.8, lat: 49.4 },
  { lon: -66.9, lat: 24.5 },
];

/** The states' shapes the map itself carries. */
function shapes(): Shape[] {
  const source = readFileSync(join(here, '../src/map/basemap/us-geo.ts'), 'utf8');
  const file = /geo\/us-states\.[0-9a-f]+\.json/.exec(source)?.[0];
  if (file === undefined) throw new Error('the map names no file of state shapes');
  const data = JSON.parse(readFileSync(join(here, '../public', file), 'utf8')) as {
    states: Shape[];
  };
  return data.states;
}

/** `day` from the site's public record, read once however many videos it makes. */
interface Read {
  readonly day: Day;
  readonly site: Site;
  readonly states: readonly Shape[];
}

async function read(name: string): Promise<Read> {
  const [site, file] = await Promise.all([readSite(join(here, 'out/cache')), dayFile(name)]);
  const record = readDay(file);
  if (!sameStamp(record.directory, site.stamp)) {
    throw new Error(
      `the record of ${name} is for another edition of the school directory: try again later ` +
        '(the site writes its last 30 days again after a new edition)',
    );
  }
  const states = shapes();
  return { day: dayIn(record, site, states), site, states };
}

/** How a video is asked for beside its place. */
interface Wish {
  readonly why: string;
  readonly bpm: number | null;
  readonly seconds: number;
}

/** What the page needs to draw `place`'s day. */
function jobOf({ day, site, states }: Read, place: Place, told: Told, wish: Wish): Job {
  const { story, clock } = told;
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
        `${numberText(told.lit.length)} schools dark at ${clockText(story.end)}, a gap in the ` +
        'reading (docs/video.md)',
    );
  }
  return {
    story: oneByOne(story),
    place: place.name,
    day: name,
    ...wish,
    zone: clockLetters(clock),
    aim: aimOf(place, story.schools, states),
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

/** Runs ffmpeg and answers with what it said. */
function ffmpeg(args: readonly string[]): string {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], {
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
  if (run.error !== undefined) throw new Error('ffmpeg is not installed', { cause: run.error });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr}`);
  return run.stderr;
}

/** A video that stands still this long loses its viewer, and the apps take no more than this. */
const STILL_SECONDS = 0.5;
const MOST_BYTES = 20_000_000;

/** Whether the finished file is what it must be: moving all the time, and small enough. */
function check(file: string): void {
  const said = ffmpeg([
    ...['-i', file, '-vf', `freezedetect=n=0.0001:d=${String(STILL_SECONDS)}`],
    ...['-f', 'null', '-'],
  ]);
  const still = /freeze_start: ([\d.]+)/.exec(said)?.[1];
  if (still !== undefined) {
    say(`WARNING: nothing moves for half a second from ${still} s on`);
    process.exitCode = 1;
  }
  const bytes = statSync(file).size;
  if (bytes > MOST_BYTES) {
    say(`WARNING: ${String(bytes)} bytes is more than ${String(MOST_BYTES)}`);
    process.exitCode = 1;
  }
}

const USAGE = `npm run video -- --day YYYY-MM-DD [--place us|michigan|great-lakes]
npm run video -- --storms YYYY-MM-DD [--make N]
  The first makes a place's video. The second says which places are worth one, best first, and
  makes the best N of them. Both take [--bpm 120] [--why snow] [--seconds 10] [--browsers N]
  [--stills 0,90,180 (PNG frames beside the video's name, no video)]
  [--chromium PATH (or CHROMIUM; Playwright's own by default)]; the first [--out FILE.mp4] too.`;

/** One video to make: what is on it, and the file it goes to. */
interface Film {
  readonly job: Job;
  readonly out: string;
}

/** Draws `films` one after another; one that fails leaves the rest to be made. */
async function draw(
  films: readonly Film[],
  {
    stills,
    browsers,
    chromium: executablePath,
  }: { stills: readonly number[] | undefined; browsers: number; chromium: string | undefined },
): Promise<void> {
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
    const open = async (job: Job): Promise<{ page: Page; frames: number }> => {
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
    const film = async ({ job, out }: Film, pictures: string): Promise<void> => {
      const began = Date.now();
      mkdirSync(dirname(out), { recursive: true });
      const first = await open(job);
      const todo = stills ?? Array.from({ length: first.frames }, (_, i) => i);
      const { closed, late } = job.story;
      say(
        `${job.place}, ${job.day}: ${String(closed)} closed, ${String(late)} late; ` +
          `${String(todo.length)} frames`,
      );
      const drawer = async (page: Page): Promise<(frame: number) => Promise<string>> => {
        const camera = await page.context().newCDPSession(page);
        return async (frame) => {
          await page.evaluate((n) => window.stage.draw(n), frame);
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
      const trial = [0, Math.min(first.frames - 1, Math.round(1.4 * FPS))];
      const pattern = (async () => {
        const draw = await drawer(first.page);
        const pictures: string[] = [];
        for (const frame of trial) pictures.push(await draw(frame));
        return { draw, pictures };
      })();
      let next = 0;
      const work = async (page: Page): Promise<void> => {
        const { draw: firstDraws, pictures: same } = await pattern;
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
              : out.replace(/\.mp4$/, `-${String(frame).padStart(3, '0')}.png`),
            Buffer.from(data, 'base64'),
          );
        }
      };
      const others = Array.from(
        { length: Math.min(browsers, Math.ceil(todo.length / 30)) - 1 },
        async () => work((await open(job)).page),
      );
      await Promise.all([work(first.page), ...others]);
      if (stills === undefined) {
        ffmpeg([
          ...['-framerate', String(FPS), '-i', join(pictures, '%05d.png')],
          ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
          ...['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '17'],
          ...['-maxrate', '10M', '-bufsize', '10M', '-g', String(FPS), '-an'],
          ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
          ...['-map_metadata', '-1', '-movflags', '+faststart', out],
        ]);
        check(out);
      }
      say(
        `${stills === undefined ? out : `${String(stills.length)} pictures beside ${out}`} in ` +
          `${String(Math.round((Date.now() - began) / 1000))} s`,
      );
    };
    for (const [i, one] of films.entries()) {
      const pictures = join(folder, String(i));
      mkdirSync(pictures);
      try {
        await film(one, pictures);
      } catch (error) {
        complain(error);
      } finally {
        // Its pages hold a whole map each, and its pictures a gigabyte: gone before the next.
        await Promise.all(browser.contexts().map((context) => context.close()));
        rmSync(pictures, { recursive: true, force: true });
      }
    }
  } finally {
    await browser.close();
    server?.close();
    clean();
  }
}

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      day: { type: 'string' },
      place: { type: 'string' },
      storms: { type: 'string' },
      make: { type: 'string' },
      seconds: { type: 'string', default: '10' },
      why: { type: 'string', default: 'weather' },
      bpm: { type: 'string' },
      out: { type: 'string' },
      browsers: { type: 'string' },
      stills: { type: 'string' },
      chromium: { type: 'string', default: process.env.CHROMIUM },
      help: { type: 'boolean', default: false },
    },
  });
  const name = args.day ?? args.storms;
  if (args.help || name === undefined || !isDay(name)) {
    say(USAGE);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  if (args.storms === undefined) {
    if (args.make !== undefined) throw new Error('--make goes with --storms');
  } else if (args.day !== undefined || args.place !== undefined || args.out !== undefined) {
    throw new Error('--storms finds the places itself: no --day, --place or --out with it');
  }
  const most = args.make === undefined ? 0 : Number(args.make);
  if (!Number.isInteger(most) || most < 0 || args.make === '') {
    throw new Error('--make is how many videos to make');
  }
  const seconds = Number(args.seconds);
  if (!(seconds >= 8 && seconds <= 15)) throw new Error('--seconds is 8 to 15');
  const bpm = args.bpm === undefined ? null : Number(args.bpm);
  if (bpm !== null && !(bpm >= 60 && bpm <= 200)) throw new Error('--bpm is 60 to 200');
  const browsers = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error('--browsers is 1 or more');
  const stills = args.stills?.split(',').map(Number);
  const frames = Math.round(seconds * FPS);
  if (stills?.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  if (!WHYS.includes(args.why)) throw new Error(`--why is one of ${WHYS.join(', ')}`);
  // Asked for now, not after minutes of drawing.
  if (stills === undefined && (args.storms === undefined || most > 0)) ffmpeg(['-version']);
  const place = placeOf(args.place ?? 'us');
  const wish = { why: args.why, bpm, seconds };
  const given = await read(name);
  const { day } = given;
  const outOf = ({ slug }: Place): string =>
    resolve(args.out ?? join(here, 'out', `${name}-${slug}.mp4`));

  const films: Film[] = [];
  if (args.storms === undefined) {
    const told = day.tell(place);
    if (told === null) throw new Error(`no school in ${place.name} was closed or late on ${name}`);
    if (!day.record.final) say(`${name} is not over yet: this is the record so far`);
    if (mayTurn(told, day.record.final)) say(`${place.name} is mostly late starts: ${WAIT}`);
    films.push({ job: jobOf(given, place, told, wish), out: outOf(place) });
  } else {
    const all = PLACES.flatMap((one) => {
      const told = day.tell(one);
      return told === null ? [] : [{ place: one, told }];
    });
    const picks = picksOf(all);
    const country = all.find((one) => one.place.slug === 'us')?.told ?? null;
    for (const line of tableOf(day.record, country, picks)) say(line);
    for (const one of picks.best.slice(0, most)) {
      films.push({ job: jobOf(given, one.place, one.told, wish), out: outOf(one.place) });
    }
  }
  if (films.length > 0) await draw(films, { stills, browsers, chromium: args.chromium });
}

try {
  await main();
} catch (error) {
  complain(error);
}

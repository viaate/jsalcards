/**
 * Makes a storm's video: `npm run video -- --day 2026-12-15 --place michigan`.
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

import { SCALE, SCREEN } from './camera.ts';
import type { Job } from './design.ts';
import { placeOf, stateOf } from './place.ts';
import type { Place, Shape } from './place.ts';
import { isDay, onOneClock, readDay, sameStamp } from './record.ts';
import { WHYS } from './words.ts';
import { dayFile, readSite } from './site.ts';
import { FPS, tell } from './story.ts';
import type { School, Story } from './story.ts';

const here = import.meta.dirname;

const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** The clocks a video can be on, and their letters. */
const CLOCKS: Readonly<Record<string, string>> = {
  'America/New_York': 'ET',
  'America/Chicago': 'CT',
  'America/Denver': 'MT',
  'America/Phoenix': 'MT',
  'America/Los_Angeles': 'PT',
};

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

/**
 * What the camera frames: a state's own outline (its biggest piece of land), so its shape is
 * known at once; the lit schools themselves for anything bigger.
 */
function aimOf(place: Place, story: Story, states: readonly Shape[]): readonly School[] {
  const [code, second] = [...place.states];
  if (code === undefined || second !== undefined) return story.schools;
  const rings = states.find(({ name }) => name === place.name)?.rings ?? [];
  const corners = rings.map((ring) =>
    Array.from({ length: ring.length / 2 }, (_, i) => ({
      lon: ring[i * 2] ?? 0,
      lat: ring[i * 2 + 1] ?? 0,
    })),
  );
  const area = (ring: readonly School[]): number =>
    Math.abs(
      ring.reduce((sum, a, i) => {
        const b = ring[(i + 1) % ring.length] ?? a;
        return sum + a.lon * b.lat - b.lon * a.lat;
      }, 0),
    );
  return corners.sort((a, b) => area(b) - area(a))[0] ?? story.schools;
}

/** The story of `day` in `asked`, from the site's public record. */
async function job(
  { day, asked, why }: { day: string; asked: string; why: string },
  seconds: number,
  bpm: number | null,
): Promise<Job> {
  const place = placeOf(asked);
  const cache = join(here, 'out/cache');
  const [site, file] = await Promise.all([readSite(cache), dayFile(day)]);
  const record = readDay(file);
  if (!sameStamp(record.directory, site.stamp)) {
    throw new Error(`the record of ${day} is for another edition of the school directory`);
  }
  const states = shapes();
  const lon = (school: number): number => site.lngLat[school * 2] ?? 0;
  const lat = (school: number): number => site.lngLat[school * 2 + 1] ?? 0;
  const timed = record.runs.filter(({ school }) => site.zoneOf(school) !== null);
  const inPlace = ({ school }: { school: number }): boolean => {
    const state = stateOf(site.ids[school] ?? '', lon(school), lat(school), states);
    return state !== null && place.states.has(state);
  };
  const runs = timed.filter(inPlace);
  if (runs.length === 0) throw new Error(`no school in ${place.name} was closed or late on ${day}`);
  // The clock most of the story's schools keep.
  const zones = new Map<string, number>();
  const zoneOf = (school: number): string => site.zoneOf(school) ?? 'America/New_York';
  for (const { school } of runs) zones.set(zoneOf(school), (zones.get(zoneOf(school)) ?? 0) + 1);
  const clock = [...zones].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'America/New_York';
  const around = timed.filter((run) => !inPlace(run));
  const story = tell(
    onOneClock({ day, runs }, zoneOf, clock),
    (school) => ({ lon: lon(school), lat: lat(school) }),
    onOneClock({ day, runs: around }, zoneOf, clock),
  );
  if (!record.final) say(`${day} is not over yet: this is the record so far`);
  return {
    story,
    place: place.name,
    day,
    why,
    zone: CLOCKS[clock] ?? '',
    bpm,
    seconds,
    aim: aimOf(place, story, states),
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

const USAGE = `npm run video -- --day YYYY-MM-DD [--place us|michigan|great-lakes] [--bpm 120]
  [--why snow] [--seconds 10] [--out FILE.mp4] [--browsers N] [--stills 0,90,180 (PNG frames
  beside the video's name, no video)] [--chromium PATH (or CHROMIUM; Playwright's own by default)]`;

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      day: { type: 'string' },
      place: { type: 'string', default: 'us' },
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
  if (args.help || args.day === undefined || !isDay(args.day)) {
    say(USAGE);
    process.exitCode = args.help ? 0 : 1;
    return;
  }
  const seconds = Number(args.seconds);
  if (!(seconds >= 8 && seconds <= 15)) throw new Error('--seconds is 8 to 15');
  const bpm = args.bpm === undefined ? null : Number(args.bpm);
  if (bpm !== null && !(bpm >= 60 && bpm <= 200)) throw new Error('--bpm is 60 to 200');
  const count = Number(args.browsers ?? Math.max(1, Math.min(3, availableParallelism() - 1)));
  if (!Number.isInteger(count) || count < 1) throw new Error('--browsers is 1 or more');
  const asked = args.stills?.split(',').map(Number);
  const frames = Math.round(seconds * FPS);
  if (asked?.some((frame) => !Number.isInteger(frame) || frame < 0 || frame >= frames) === true) {
    throw new Error(`--stills are frames from 0 to ${String(frames - 1)}`);
  }
  // Asked for now, not after minutes of drawing.
  if (asked === undefined) ffmpeg(['-version']);
  if (!(args.out ?? '.mp4').endsWith('.mp4')) throw new Error('--out is a file that ends in .mp4');
  const began = Date.now();
  if (!WHYS.includes(args.why)) throw new Error(`--why is one of ${WHYS.join(', ')}`);
  const made = await job({ day: args.day, asked: args.place, why: args.why }, seconds, bpm);
  const out = resolve(args.out ?? join(here, 'out', `${args.day}-${placeOf(args.place).slug}.mp4`));
  mkdirSync(dirname(out), { recursive: true });
  const browser = await chromium.launch({
    ...(args.chromium === undefined ? {} : { executablePath: args.chromium }),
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
      const frames = await page.evaluate((given) => window.stage.open(given), made);
      return { page, frames };
    };
    const first = await open();
    const todo = asked ?? Array.from({ length: first.frames }, (_, i) => i);
    const { story } = made;
    say(
      `${made.place}, ${args.day}: ${String(story.closed)} closed, ${String(story.late)} late; ` +
        `${String(todo.length)} frames`,
    );
    let next = 0;
    const work = async ({ page }: { page: Page }): Promise<void> => {
      const camera = await page.context().newCDPSession(page);
      for (let at = next++; at < todo.length; at = next++) {
        const frame = todo[at] ?? 0;
        await page.evaluate((n) => window.stage.draw(n), frame);
        // The browser's own picture of the page, as it stands: whole and lossless.
        const { data } = await camera.send('Page.captureScreenshot', {
          format: 'png',
          optimizeForSpeed: true,
          clip: { x: 0, y: 0, ...SCREEN, scale: SCALE },
        });
        writeFileSync(
          asked === undefined
            ? join(folder, `${String(at).padStart(5, '0')}.png`)
            : out.replace(/\.mp4$/, `-${String(frame).padStart(3, '0')}.png`),
          Buffer.from(data, 'base64'),
        );
      }
    };
    const others = Array.from(
      { length: Math.min(count, Math.ceil(todo.length / 30)) - 1 },
      async () => work(await open()),
    );
    await Promise.all([work(first), ...others]);
    if (asked === undefined) {
      ffmpeg([
        ...['-framerate', String(FPS), '-i', join(folder, '%05d.png')],
        ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
        ...['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '17'],
        ...['-maxrate', '10M', '-bufsize', '10M', '-g', String(FPS), '-an'],
        ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
        ...['-map_metadata', '-1', '-movflags', '+faststart', out],
      ]);
      check(out);
    }
  } finally {
    await browser.close();
    server?.close();
    clean();
  }
  say(
    `${asked === undefined ? out : `${String(asked.length)} pictures beside ${out}`} in ${String(Math.round((Date.now() - began) / 1000))} s`,
  );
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

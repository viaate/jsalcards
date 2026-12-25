/**
 * Films a page: serves the videos' page to this machine alone, draws every frame of a job on it in
 * headless Chromium, a few browsers at once, and packs the frames into one H.264 file, with a voice
 * under it when there is one (voice-mix.ts).
 */
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import process from 'node:process';

import { chromium } from '@playwright/test';
import type { Page } from '@playwright/test';
import { build } from 'vite';

import { SCALE, SCREEN } from './camera.ts';
import { ffmpeg } from './ffmpeg.ts';
import { beside } from './look.ts';
import { FPS } from './story.ts';
import { giveTiles, tileKeeper } from './tiles.ts';
import { layVoice } from './voice-mix.ts';
import type { Cut } from './voice-times.ts';

const here = import.meta.dirname;

export const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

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

/** What a page answers with once a frame is drawn on it is a `D`. */
export interface Film<D> {
  /** The page in this folder, and what its window.stage.open is given. */
  readonly page: string;
  readonly job: unknown;
  /** The hosts the page may read; no other request leaves it. */
  readonly hosts: readonly string[];
  /** The file of the voice, and the part of it that is heard. */
  readonly voice: { readonly sound: string; readonly cut: Cut } | null;
  readonly out: string;
  /** Only these frames, as pictures beside `out`; every one, as a video, when not given. */
  readonly stills: readonly number[] | undefined;
  readonly browsers: number;
  readonly chromium: string | undefined;
  /** The most bits a second the picture may take: `10M`. */
  readonly rate: string;
  /** The frames, of so many, that every browser draws first. */
  readonly trial: (frames: number) => readonly number[];
  /** What to say once the job is open, for this many frames. */
  readonly told: (frames: number) => string;
  /** Looks at the whole video, which has no name of its own yet, and gives it one. */
  readonly finish: (part: string, drawn: readonly D[]) => Promise<void>;
}

/** Makes `film`; answers with how many seconds it took. */
export async function shoot<D>(film: Film<D>): Promise<number> {
  const { job, out, stills } = film;
  const began = Date.now();
  const browser = await chromium.launch({
    ...(film.chromium === undefined ? {} : { executablePath: film.chromium }),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  // Its own folder, so two videos can be made at once.
  const folder = mkdtempSync(join(tmpdir(), 'snowlight-video-'));
  // Its own too: another run may be making the same video.
  const part = `${out}.${String(process.pid)}.part.mp4`;
  // Stopped halfway (Ctrl-C), too, it leaves nothing behind.
  const clean = (): void => {
    rmSync(folder, { recursive: true, force: true });
    rmSync(part, { force: true });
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
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/video/${film.page}`;
    const tile = tileKeeper(join(here, 'out/cache/tiles'));
    // A page that is gone answers nothing any more: without this the film would wait for it forever.
    let stop: (error: Error) => void = () => undefined;
    const crashed = new Promise<never>((_, reject) => {
      stop = reject;
    });
    crashed.catch(() => undefined);
    const open = async (): Promise<{ page: Page; frames: number }> => {
      const context = await browser.newContext({
        viewport: SCREEN,
        deviceScaleFactor: SCALE,
        serviceWorkers: 'block',
      });
      // The page is this machine's alone: nothing in it reaches the network but the hosts given.
      await context.route(
        ({ hostname }) => hostname !== '127.0.0.1' && !film.hosts.includes(hostname),
        (route) => route.abort(),
      );
      const page = await context.newPage();
      page.on('crash', () => {
        stop(new Error('a browser page crashed, most likely for lack of memory'));
      });
      await giveTiles(page, film.hosts, tile);
      page.on('pageerror', (error) => {
        say(`page: ${error.message}`);
      });
      await page.goto(url);
      await page.waitForFunction(() => 'stage' in window);
      const frames = await page.evaluate((given) => window.stage.open(given as never), job);
      return { page, frames };
    };
    const pictures = join(folder, 'pictures');
    mkdirSync(pictures);
    mkdirSync(dirname(out), { recursive: true });
    const first = await Promise.race([crashed, open()]);
    const todo = stills ?? Array.from({ length: first.frames }, (_, i) => i);
    say(film.told(todo.length));
    const drawn: D[] = [];
    const drawer = async (page: Page): Promise<(frame: number) => Promise<string>> => {
      const camera = await page.context().newCDPSession(page);
      return async (frame) => {
        drawn[frame] = (await page.evaluate((n) => window.stage.draw(n) as unknown, frame)) as D;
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
    // Each draws the same few first, and all must be the same picture.
    const trial = film.trial(first.frames);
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
      { length: Math.min(film.browsers, Math.ceil(todo.length / 30)) - 1 },
      async () => work((await open()).page),
    );
    await Promise.race([crashed, Promise.all([work(first.page), ...others])]);
    if (stills === undefined) {
      const silent = join(folder, 'silent.mp4');
      ffmpeg([
        ...['-framerate', String(FPS), '-i', join(pictures, '%05d.png')],
        ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
        ...['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '17'],
        ...['-maxrate', film.rate, '-bufsize', film.rate, '-g', String(FPS), '-an'],
        ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
        ...['-map_metadata', '-1', '-movflags', '+faststart', silent],
      ]);
      // Whole or not at all, for a run can be stopped at any moment.
      if (film.voice === null) copyFileSync(silent, part);
      else layVoice({ picture: silent, ...film.voice }, part, folder);
      await film.finish(part, drawn);
    }
  } finally {
    await browser.close();
    server?.close();
    clean();
  }
  return Math.round((Date.now() - began) / 1000);
}

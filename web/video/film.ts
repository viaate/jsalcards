/**
 * Films a page: serves the videos' page to this machine alone, draws every frame of a job on it in
 * headless Chromium, a few browsers at once, and packs the frames, with a sound if there is one,
 * into one H.264 file. Then it looks at the finished file.
 */
import {
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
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
import { FPS } from './story.ts';
import { ffmpeg, say } from './tools.ts';

const here = import.meta.dirname;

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

/** A video that stands still this long loses its viewer, and the apps take no more than this. */
const STILL_SECONDS = 0.5;

/** Whether the finished file is what it must be: moving all the time, and small enough. */
function check(file: string, most: number): void {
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
  if (bytes > most) {
    say(`WARNING: ${String(bytes)} bytes is more than ${String(most)}`);
    process.exitCode = 1;
  }
}

export interface Film {
  /** The page in this folder, and what its window.stage.open is given. */
  readonly page: string;
  readonly job: unknown;
  readonly out: string;
  /** Only these frames, as pictures beside `out`; every one, as a video, when not given. */
  readonly stills: readonly number[] | undefined;
  readonly browsers: number;
  readonly chromium: string | undefined;
  /** The hosts the page may read; no other request leaves it. */
  readonly hosts: readonly string[];
  /** The sound, as long as the video. */
  readonly sound: string | null;
  readonly mostBytes: number;
  /** The most bits a second the picture may take: `10M`. */
  readonly rate: string;
  /** What to say once the job is open, for this many frames. */
  readonly told: (frames: number) => string;
}

export async function film(given: Film): Promise<void> {
  const { out, stills: asked } = given;
  const began = Date.now();
  mkdirSync(dirname(out), { recursive: true });
  const browser = await chromium.launch({
    ...(given.chromium === undefined ? {} : { executablePath: given.chromium }),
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
    const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/video/${given.page}`;
    const open = async (): Promise<{ page: Page; frames: number }> => {
      const context = await browser.newContext({
        viewport: SCREEN,
        deviceScaleFactor: SCALE,
        serviceWorkers: 'block',
      });
      // The page is this machine's alone: nothing in it reaches the network but the hosts given.
      await context.route(
        ({ hostname }) => hostname !== '127.0.0.1' && !given.hosts.includes(hostname),
        (route) => route.abort(),
      );
      const page = await context.newPage();
      page.on('pageerror', (error) => {
        say(`page: ${error.message}`);
      });
      await page.goto(url);
      await page.waitForFunction(() => 'stage' in window);
      const frames = await page.evaluate((job) => window.stage.open(job as never), given.job);
      return { page, frames };
    };
    const first = await open();
    const todo = asked ?? Array.from({ length: first.frames }, (_, i) => i);
    say(given.told(todo.length));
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
      { length: Math.min(given.browsers, Math.ceil(todo.length / 30)) - 1 },
      async () => work(await open()),
    );
    await Promise.all([work(first), ...others]);
    if (asked === undefined) {
      ffmpeg([
        ...['-framerate', String(FPS), '-i', join(folder, '%05d.png')],
        ...(given.sound === null ? ['-an'] : ['-i', given.sound, '-c:a', 'aac', '-b:a', '160k']),
        ...['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'],
        ...['-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '17'],
        ...['-maxrate', given.rate, '-bufsize', given.rate, '-g', String(FPS)],
        ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
        ...['-map_metadata', '-1', '-movflags', '+faststart', out],
      ]);
      check(out, given.mostBytes);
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

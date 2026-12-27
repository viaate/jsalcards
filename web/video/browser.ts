/** The browser that draws the frames, found the same way before the voices are paid for and after. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

import { chromium } from '@playwright/test';
import type { Browser } from '@playwright/test';

import { ffmpeg } from './ffmpeg.ts';

const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

/**
 * `path`, else Playwright's own, else the one a cloud machine has beside it: its build may be another
 * than this Playwright asks for by name.
 */
export async function launch(path: string | undefined): Promise<Browser> {
  const folder = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const beside = folder === undefined ? '' : join(folder, 'chromium');
  const paths = path === undefined ? [undefined, ...(existsSync(beside) ? [beside] : [])] : [path];
  let last: unknown;
  for (const executablePath of paths) {
    try {
      return await chromium.launch({
        ...(executablePath === undefined ? {} : { executablePath }),
        args: ARGS,
      });
    } catch (error) {
      last = error;
    }
  }
  throw new Error(
    'no browser starts, and one draws the videos. Get one with "npx playwright install chromium" ' +
      'in web, or name one with CHROMIUM=/path/to/chromium',
    { cause: last },
  );
}

/** Stops where a video could not be drawn on this machine. */
export async function canDraw(path: string | undefined): Promise<void> {
  ffmpeg(['-version']);
  await (await launch(path)).close();
}

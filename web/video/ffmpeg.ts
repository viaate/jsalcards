/** The one door to ffmpeg for the tools of a video. */
import { spawnSync } from 'node:child_process';

/** Runs ffmpeg and answers with what it said. */
export function ffmpeg(args: readonly string[]): string {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], {
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  if (run.error !== undefined) throw new Error('ffmpeg is not installed', { cause: run.error });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr}`);
  return run.stderr;
}

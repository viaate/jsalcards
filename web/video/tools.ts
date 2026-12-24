/** The machine's own ffmpeg, and one line to whoever typed the command. */
import { spawnSync } from 'node:child_process';
import process from 'node:process';

export const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

/** Runs ffmpeg and answers with what it said. */
export function ffmpeg(args: readonly string[]): string {
  const run = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], {
    stdio: ['ignore', 'ignore', 'pipe'],
    encoding: 'utf8',
  });
  if (run.error !== undefined) throw new Error('ffmpeg is not installed', { cause: run.error });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${run.stderr}`);
  return run.stderr;
}

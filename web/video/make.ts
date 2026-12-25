/**
 * `npm run video`: a storm's video (storm.ts), or with --kind a spoken one: `why`, a school that
 * closed for an odd reason, and `ready`, the evening before winter weather (spoken.ts), or `town`,
 * an odd reason told as "In this town, ..." on a song's bars (town.ts).
 */
import process from 'node:process';

import { spoken } from './spoken.ts';
import { storm } from './storm.ts';
import { town } from './town.ts';

const argv = process.argv.slice(2);
const at = argv.findIndex((arg) => arg === '--kind' || arg.startsWith('--kind='));
const kind = at < 0 ? 'storm' : (argv[at]?.split('=')[1] ?? argv[at + 1] ?? '');

try {
  if (kind === 'storm') await storm(argv);
  else if (kind === 'why' || kind === 'ready') await spoken(kind, argv);
  else if (kind === 'town') await town(argv);
  else throw new Error('--kind is storm, why, ready or town');
} catch (error) {
  // One line for whoever typed the command; the cause, if there is one, on the next.
  for (let at: unknown = error; at instanceof Error; at = at.cause) {
    process.stderr.write(`${at.message}\n`);
  }
  process.exitCode = 1;
}

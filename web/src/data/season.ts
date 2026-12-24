/**
 * live/season.json (pipeline/snowlight/live/season.py): each school's closed,
 * delayed, remote and early-dismissal days this school year, counted from the
 * final day timelines, for the school panel's season line.
 *
 * The panel says a count only when the file holds it and still speaks for
 * now: a file that is missing, does not read, is for another directory, is
 * emptied (a blank) or stale (its last day counted is older than the last day
 * over everywhere, an hour of grace after it) says nothing, and neither does a
 * school it does not list (no day counted, or a school the map does not
 * cover). The file is read when a panel opens, never with the page, and at
 * most once a SEASON_READ_MS while panels open.
 */

import { PUBLISHED_PATHS } from '../types/generated';
import type { SeasonFile } from '../types/generated';
import { fetchJson } from './files';
import { liveFetch } from './live-roots';
import type { DataFiles } from './files';
import { parseSeason } from './season-file';

export { lastDayOver, parseSeason, schoolSeason, SEASON_GRACE_MS } from './season-file';
export type { SchoolSeason } from './season-file';

export const SEASON_PATH = PUBLISHED_PATHS.liveSeason;
/** How often a panel reads the file again: it changes once a day. */
export const SEASON_READ_MS = 10 * 60_000;

interface Read {
  readonly at: number;
  readonly file: Promise<SeasonFile | null>;
}

const reads = new WeakMap<DataFiles, Read>();

/**
 * The season file, read now or at most SEASON_READ_MS ago (one read for every
 * panel opened in that time); null when this build has none (its live root's
 * or its own), it cannot be read or it does not check.
 */
export function readSeason(
  files: DataFiles,
  now: () => number = Date.now,
): Promise<SeasonFile | null> {
  const last = reads.get(files);
  const at = now();
  if (last !== undefined && at - last.at >= 0 && at - last.at < SEASON_READ_MS) return last.file;
  if (!files.has(SEASON_PATH)) return Promise.resolve(null);
  const file = fetchJson(files, SEASON_PATH, { cache: 'no-cache' }, liveFetch).then(
    parseSeason,
    () => null,
  );
  reads.set(files, { at, file });
  return file;
}

/**
 * The site's own public files a video is made from: the school directory and where each file is
 * (snowlightmap.com/data/files.json), each district's time zone (predictions/latest.json) and
 * the day's record (live/days/<day>.json). The directory's files are kept between runs, named by
 * their content and held to that name; the rest is read fresh each time.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import process from 'node:process';

import { readStamp, sameStamp } from './record.ts';
import type { Stamp } from './record.ts';

export const SITE = 'https://snowlightmap.com/';
/** Where the site reads its live files from (data/files.json names the same). */
const LIVE = 'https://viaate.github.io/snowlight-live/v1/';
const TIMEOUT_MS = 60_000;

/** How long to wait before asking again, once and then once more. */
const PAUSES_MS = [3_000, 10_000];

/**
 * The site's files did not come, or do not belong together yet: the same command may do better in a
 * few minutes, and nothing a person wrote is at fault.
 */
export class Unread extends Error {}

/** The host has no such file: asking at once again would not help. */
export class Missing extends Unread {}

/**
 * What `parse` makes of the file at `url`. An answer it throws on is a bad one, like no answer at
 * all: a sign-in page or half a file comes with a 200 too. Asks three times, and says so.
 */
async function read<T>(url: string, parse: (bytes: Buffer) => T): Promise<T> {
  for (let go = 0; ; go++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 404) {
        throw new Missing(
          `${url} is not there: the site may be publishing a new edition. Run the same command ` +
            'again in a few minutes',
        );
      }
      if (!response.ok) throw new Error(`the answer was ${String(response.status)}`);
      return parse(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      if (error instanceof Missing) throw error;
      const pause = PAUSES_MS[go];
      if (pause === undefined) throw new Unread(`${url} did not read`, { cause: error });
      const why = error instanceof Error ? error.message : String(error);
      process.stderr.write(
        `${url} did not read (${why}): asking again in ${String(pause / 1000)} s\n`,
      );
      await new Promise((done) => setTimeout(done, pause));
    }
  }
}

export const readJson = (url: string): Promise<unknown> =>
  read(url, (bytes) => JSON.parse(bytes.toString('utf8')) as unknown);

/** Whether `bytes` are the file `path` names: its name carries the start of their sha256. */
function isWhole(path: string, bytes: Buffer): boolean {
  const start = /\.([0-9a-f]{8,64})\.\w+$/.exec(path)?.[1];
  return start !== undefined && createHash('sha256').update(bytes).digest('hex').startsWith(start);
}

/** A file of the directory, kept in `cache` once it is the one its name says. */
export async function kept(cache: string, path: string): Promise<Buffer> {
  const file = join(cache, basename(path));
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    if (isWhole(path, bytes)) return bytes;
  }
  const bytes = await read(`${SITE}data/${path}`, (answer) => {
    if (!isWhole(path, answer)) throw new Error('it is not the file its name says');
    return answer;
  });
  mkdirSync(cache, { recursive: true });
  // Whole or not at all: another video may be made, and read it, at the same time.
  const fresh = `${file}.${String(process.pid)}`;
  writeFileSync(fresh, bytes);
  renameSync(fresh, file);
  return bytes;
}

export interface Site {
  readonly stamp: Stamp;
  readonly ids: readonly string[];
  /** Longitude and latitude of each school in turn. */
  readonly lngLat: Float64Array;
  /** Each school's public district by its place in the directory, or -1. */
  readonly district: Int32Array;
  /** A school's time zone, or null where the site gives none. */
  zoneOf(school: number): string | null;
}

const HEADER = 16;
const RECORD = 13;
const NO_DISTRICT = 0xffffffff;

/** points.bin (pipeline/snowlight/directory/points.py): each school's place and district. */
export function readPoints(
  bytes: Buffer,
  stamp: Stamp,
): { lngLat: Float64Array; district: Int32Array } {
  if (
    bytes.toString('latin1', 0, 4) !== 'SLPT' ||
    bytes.readUInt16LE(4) !== 1 ||
    bytes.readUInt16LE(6) !== RECORD ||
    bytes.readUInt32LE(8) !== stamp.schools ||
    bytes.length !== HEADER + RECORD * stamp.schools
  ) {
    throw new Error("the directory's points do not read");
  }
  const lngLat = new Float64Array(stamp.schools * 2);
  const district = new Int32Array(stamp.schools);
  for (let i = 0, at = HEADER; i < stamp.schools; i++, at += RECORD) {
    lngLat[i * 2] = bytes.readInt32LE(at) / 1e6;
    lngLat[i * 2 + 1] = bytes.readInt32LE(at + 4) / 1e6;
    const index = bytes.readUInt32LE(at + 8);
    district[i] = index === NO_DISTRICT ? -1 : index;
  }
  return { lngLat, district };
}

interface Zoned {
  readonly directory: unknown;
  readonly zones: readonly string[];
  readonly districts: readonly { readonly district: number; readonly time_zone: string }[];
  readonly schools: readonly { readonly school: number; readonly zone: number }[];
}

/** The school directory alone: where every school is, by its id. */
export interface Schools {
  readonly stamp: Stamp;
  readonly ids: readonly string[];
  readonly names: readonly string[];
  readonly districtNames: readonly string[];
  /** Longitude and latitude of each school in turn. */
  readonly lngLat: Float64Array;
  readonly district: Int32Array;
  /** The files it was read from, kept on this machine. */
  readonly files: { readonly meta: string; readonly points: string };
}

export async function readSchools(cache: string): Promise<Schools> {
  const list = (await readJson(`${SITE}data/files.json`)) as {
    directory: unknown;
    files: Record<string, string>;
  };
  const stamp = readStamp(list.directory);
  const named = (plain: string): string => {
    const path = list.files[plain];
    if (path === undefined) throw new Error(`the site lists no ${plain}`);
    return path;
  };
  const paths = { meta: named('schools/meta.json'), points: named('schools/points.bin') };
  const [meta, points] = await Promise.all([kept(cache, paths.meta), kept(cache, paths.points)]);
  const { ids, names, districts } = JSON.parse(meta.toString('utf8')) as {
    ids: string[];
    names: string[];
    districts: { names: string[] };
  };
  if (ids.length !== stamp.schools || names.length !== ids.length) {
    throw new Error('the directory does not read');
  }
  const files = {
    meta: join(cache, basename(paths.meta)),
    points: join(cache, basename(paths.points)),
  };
  return { stamp, ids, names, districtNames: districts.names, ...readPoints(points, stamp), files };
}

/** Tonight's chances and closings, as the site publishes them, byte for byte. */
export async function tonight(): Promise<{ predictions: Buffer; closings: Buffer }> {
  const whole = (bytes: Buffer): Buffer => {
    JSON.parse(bytes.toString('utf8'));
    return bytes;
  };
  const [predictions, closings] = await Promise.all([
    read(`${LIVE}predictions/latest.json`, whole),
    read(`${LIVE}live/closings.json`, whole),
  ]);
  return { predictions, closings };
}

/** The directory and its schools' time zones. */
export async function readSite(cache: string): Promise<Site> {
  const [{ stamp, ids, lngLat, district }, zoned] = await Promise.all([
    readSchools(cache),
    readJson(`${LIVE}predictions/latest.json`) as Promise<Zoned>,
  ]);
  if (!sameStamp(readStamp(zoned.directory), stamp)) {
    throw new Unread('the time zones are for another edition of the directory: try again later');
  }
  const ofDistrict = new Map(zoned.districts.map((row) => [row.district, row.time_zone]));
  const ofSchool = new Map(zoned.schools.map((row) => [row.school, zoned.zones[row.zone]]));
  return {
    stamp,
    ids,
    lngLat,
    district,
    zoneOf: (school) => ofDistrict.get(district[school] ?? -1) ?? ofSchool.get(school) ?? null,
  };
}

/**
 * Whether the site itself says that no school had a status on `day`: its list of days was written
 * once `isOver` and does not name it. A day without a record is not quiet by that alone, for the
 * day may be to come, or the host may have lost a file for a moment.
 */
export async function wasQuiet(day: string, isOver: (written: Date) => boolean): Promise<boolean> {
  const { generated_at, days } = (await readJson(`${LIVE}live/days/index.json`)) as {
    generated_at: string;
    days: readonly { readonly day: string }[];
  };
  return isOver(new Date(generated_at)) && days.every((one) => one.day !== day);
}

/** The day's record, as the site publishes it. */
export async function dayFile(day: string): Promise<unknown> {
  try {
    return await readJson(`${LIVE}live/days/${day}.json`);
  } catch (error) {
    if (error instanceof Missing) {
      throw new Unread(`the site has no record of ${day}`, { cause: error });
    }
    throw new Unread('the live data does not answer: try again in a few minutes', {
      cause: error,
    });
  }
}

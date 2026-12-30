/**
 * The open files (src/data/open-format.ts): what a link to one school or one district needs from
 * the directory before its panel can show, a few KB each, written into the build's
 * data/schools/open/<version>/ from the directory staged in public/data/ (npm run stage).
 *
 * The page gets the version, and so the files' address, from the module
 * `virtual:snowlight/open-files`: empty in a build that ships no directory, on the dev server and
 * with details that do not match it, where a link opens from the directory's own files instead.
 * <version> is made from those files' names, each of which names its content (src/data/paths.ts),
 * and the format.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import type { Plugin } from 'vite';

import type { DetailRow } from '../src/data/details-format.ts';
import { districtBucket, openFolder, schoolBucket } from '../src/data/open-address.ts';
import { OPEN_FORMAT, packDistrict, packSchools } from '../src/data/open-format.ts';
import type { DistrictsFile, OpenDistrict } from '../src/data/open-format.ts';
import { plainPath } from '../src/data/paths.ts';
import { stateOfId } from '../src/text/school-names.ts';
import { listDataFiles, stampOf } from './data-files.ts';

export const OPEN_FILES_MODULE = 'virtual:snowlight/open-files';
const RESOLVED_ID = `\0${OPEN_FILES_MODULE}`;

/** points.bin: its header's bytes, and each school's (src/data/directory.ts). */
const POINTS_HEADER = 16;
const POINTS_RECORD = 13;

/** The staged directory's files that the open files are made from, by their published names. */
export interface OpenSources {
  readonly meta: string;
  readonly points: string;
  readonly details: string;
}

/** Those among `files`, or null when the directory is not staged whole. */
export function openSources(files: readonly string[]): OpenSources | null {
  const named = (plain: string): string | undefined =>
    files.find((file) => plainPath(file) === plain);
  const meta = named('schools/meta.json');
  const points = named('schools/points.bin');
  const details = named('schools/details/index.json');
  return meta === undefined || points === undefined || details === undefined
    ? null
    : { meta, points, details };
}

/** The version the open files made from `sources` go under. */
export function openVersion(sources: OpenSources): string {
  return createHash('sha256')
    .update([OPEN_FORMAT, sources.meta, sources.points, sources.details].join('\n'))
    .digest('hex')
    .slice(0, 10);
}

interface Placed {
  readonly position: number;
  readonly row: DetailRow;
}

/** Every open file made from `sources` in `dir` (public/data/), handed to `write`, gzipped. */
export function writeOpenFiles(
  dir: string,
  sources: OpenSources,
  write: (name: string, bytes: Uint8Array) => void,
): void {
  const json = (file: string): unknown =>
    JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as unknown;
  const meta = json(sources.meta) as {
    readonly districts: { readonly ids: readonly string[]; readonly names: readonly string[] };
  };
  const directory = stampOf(meta);
  if (directory === null) throw new Error(`${sources.meta} is not a directory`);
  const points = readFileSync(path.join(dir, sources.points));
  if (points.length !== POINTS_HEADER + POINTS_RECORD * directory.schools) {
    throw new Error(`${sources.points} does not place ${String(directory.schools)} schools`);
  }
  const placeOf = (position: number): readonly [number, number] => {
    const at = POINTS_HEADER + POINTS_RECORD * position;
    return [points.readInt32LE(at), points.readInt32LE(at + 4)];
  };
  const put = (name: string, file: object): void => {
    write(name, gzipSync(JSON.stringify(file), { level: 9 }));
  };

  const folder = path.posix.dirname(sources.details);
  const index = json(sources.details) as { readonly files: readonly string[] };
  const schools = new Map<number, Placed[]>();
  const districts = new Map<number, Placed[]>();
  const add = (map: Map<number, Placed[]>, key: number, placed: Placed): void => {
    const known = map.get(key);
    if (known === undefined) map.set(key, [placed]);
    else known.push(placed);
  };
  let count = 0;
  for (const file of index.files) {
    const shard = json(`${folder}/${file}`) as {
      readonly first: number;
      readonly rows: readonly DetailRow[];
    };
    shard.rows.forEach((row, n) => {
      const placed = { position: shard.first + n, row };
      add(schools, schoolBucket(row[0]), placed);
      if (row[3] !== null) add(districts, row[3], placed);
      count += 1;
    });
  }
  if (count !== directory.schools) {
    throw new Error(`the details hold ${String(count)} schools, not ${String(directory.schools)}`);
  }
  for (const [bucket, rows] of schools) {
    put(`s${String(bucket)}.bin`, packSchools(rows, directory, placeOf));
  }
  const buckets = new Map<number, Record<string, OpenDistrict>>();
  meta.districts.ids.forEach((id, n) => {
    const name = meta.districts.names[n] ?? '';
    const rows = districts.get(n) ?? [];
    const packed = packDistrict(id, n, name, rows, placeOf);
    if (packed === null) return;
    const bucket = districtBucket(id);
    const state = stateOfId(id) === null ? rows[0]?.row[8] : undefined;
    const own = state === undefined ? packed : { ...packed, state };
    buckets.set(bucket, { ...buckets.get(bucket), [id]: own });
  });
  for (const [bucket, d] of buckets) {
    put(`d${String(bucket)}.bin`, { v: OPEN_FORMAT, directory, d } satisfies DistrictsFile);
  }
}

export interface OpenFilesOptions {
  /** False to ship no data, whatever is staged. Default true. */
  readonly ship?: boolean;
}

/** The plugin, for data published under `dataDir` ("data/") of the site. */
export function openFiles(dataDir: string, options: OpenFilesOptions = {}): Plugin {
  const ship = options.ship ?? true;
  let dir = '';
  let builtDir = '';
  let building = false;
  const sources = (): OpenSources | null =>
    dir === '' || !ship || !building ? null : openSources(listDataFiles(dir));
  return {
    name: 'snowlight:open-files',
    configResolved(config) {
      building = config.command === 'build';
      dir =
        config.publicDir === '' || !config.build.copyPublicDir
          ? ''
          : path.join(config.publicDir, dataDir);
      builtDir = path.join(path.resolve(config.root, config.build.outDir), dataDir);
    },
    // With a query, a module of its own: the opener shares none with the app's code (opener.ts).
    resolveId(id) {
      return id.split('?', 1)[0] === OPEN_FILES_MODULE ? `\0${id}` : null;
    },
    load(id) {
      if (id.split('?', 1)[0] !== RESOLVED_ID) return null;
      const found = sources();
      return `export default ${JSON.stringify(found === null ? '' : openVersion(found))};\n`;
    },
    writeBundle() {
      const found = sources();
      if (found === null) return;
      const folder = path.join(builtDir, openFolder(openVersion(found)));
      mkdirSync(folder, { recursive: true });
      writeOpenFiles(dir, found, (name, bytes) => {
        writeFileSync(path.join(folder, name), bytes);
      });
    },
  };
}

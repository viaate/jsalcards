/**
 * The finder's files (src/search/find-format.ts): every school and district by the words of its
 * name, for the Worker's search (api/src/finder.ts), written into the build's
 * data/schools/find/<version>/ from the directory staged in public/data/ (npm run stage).
 *
 * <version> is made from the directory's files' names, each of which names its content, and the
 * format, as the open files' is (tools/open-files.ts), so the Worker works it out from files.json.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import type { Plugin } from 'vite';

import { format } from '../src/copy-format.ts';
import { AREAS_INDEX_PATH } from '../src/data/areas-format.ts';
import { KIND_FLAGS, type DetailRow } from '../src/data/details-format.ts';
import { plainPath } from '../src/data/paths.ts';
import { FIND_FORMAT, findFolder, packFind } from '../src/search/find-format.ts';
import type { Listed } from '../src/search/find-format.ts';
import { casedName } from '../src/text/names.ts';
import { stateOfId } from '../src/text/school-names.ts';
import { listDataFiles, stampOf } from './data-files.ts';
import { openSources } from './open-files.ts';
import type { OpenSources } from './open-files.ts';
import { zipPlaces } from './zip-places.ts';

/** The version the finder's files made from `sources` go under. */
export function findVersion(sources: OpenSources): string {
  return createHash('sha256')
    .update(['find', FIND_FORMAT, sources.meta, sources.points, sources.details].join('\n'))
    .digest('hex')
    .slice(0, 10);
}

/** An NCES grade code as a number: kindergarten 0, what comes before it -1; null for none. */
function gradeNumber(code: string | null): number | null {
  if (code === null) return null;
  const grade = Number(code);
  return Number.isNaN(grade) ? (code === 'KG' ? 0 : -1) : grade;
}

/** Every school and district of the directory in `dir` (public/data/), as the pages name them. */
export function listedIn(dir: string, sources: OpenSources): Listed[] {
  const json = (file: string): unknown =>
    JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as unknown;
  const folder = path.posix.dirname(sources.details);
  const index = json(sources.details) as { readonly files: readonly string[] };
  const schools: Listed[] = [];
  const districts = new Map<number, { listed: Listed; readonly states: Set<string> }>();
  for (const file of index.files) {
    const shard = json(`${folder}/${file}`) as {
      readonly first: number;
      readonly rows: readonly DetailRow[];
      /** The names as the site says them; a directory without them has its own (row). */
      readonly shown?: readonly (readonly [string, string | null])[];
    };
    shard.rows.forEach((row, n) => {
      const [name, districtName] = shard.shown?.[n] ?? [row[1], row[5]];
      const [id, , flags, district, districtId, , , city, state, , , low, high, pupils] = row;
      const position = shard.first + n;
      schools.push({
        id,
        position,
        name,
        city: city === null ? null : casedName(city),
        state,
        grades: low === null || high === null ? null : format.grades(low, high),
        low: gradeNumber(low),
        high: gradeNumber(high),
        district,
        districtName,
        first: null,
        schools: null,
        pupils,
        charter: (flags & KIND_FLAGS.charter) !== 0,
        online: (flags & KIND_FLAGS.virtual) !== 0,
      });
      if (district === null || districtId === null) return;
      const known = districts.get(district);
      if (known !== undefined) {
        known.states.add(state);
        known.listed = { ...known.listed, schools: (known.listed.schools ?? 0) + 1 };
        return;
      }
      const own = stateOfId(districtId) ?? state;
      const listed = {
        id: districtId,
        position: district,
        name: districtName ?? '',
        // Several towns: its own name says where it is.
        city: null,
        state: own,
        grades: null,
        low: null,
        high: null,
        district: null,
        districtName: null,
        first: position,
        schools: 1,
      };
      districts.set(district, { listed, states: new Set([own, state]) });
    });
  }
  // A district over a state's line is found in both.
  const both = [...districts.values()].flatMap(({ listed, states }) =>
    [...states].map((state) => ({ ...listed, state })),
  );
  return [...schools, ...both];
}

/** Every file of the finder made from `sources` in `dir`, handed to `write`, gzipped. */
export function writeFindFiles(
  dir: string,
  sources: OpenSources,
  write: (name: string, bytes: Uint8Array) => void,
  /** The index of the schools around each ZIP code, where that is staged. */
  areas: string | null = null,
): void {
  const directory = stampOf(JSON.parse(readFileSync(path.join(dir, sources.meta), 'utf8')));
  if (directory === null) throw new Error(`${sources.meta} is not a directory`);
  const listed = listedIn(dir, sources);
  const zips =
    areas === null ? new Map<string, Listed[]>() : zipPlaces(dir, areas, sources, listed);
  for (const [name, text] of packFind(listed, directory, zips))
    write(name, gzipSync(text, { level: 6 }));
}

/** The plugin, for data published under `dataDir` ("data/") of the site. */
export function findFiles(
  dataDir: string,
  { ship = true }: { readonly ship?: boolean } = {},
): Plugin {
  let dir = '';
  let builtDir = '';
  return {
    name: 'snowlight:find-files',
    apply: 'build',
    configResolved(config) {
      dir =
        config.publicDir === '' || !config.build.copyPublicDir || !ship
          ? ''
          : path.join(config.publicDir, dataDir);
      builtDir = path.join(path.resolve(config.root, config.build.outDir), dataDir);
    },
    writeBundle() {
      const files = dir === '' ? [] : listDataFiles(dir);
      const found = openSources(files);
      if (found === null) return;
      const areas = files.find((file) => plainPath(file) === AREAS_INDEX_PATH) ?? null;
      const folder = path.join(builtDir, findFolder(findVersion(found)));
      mkdirSync(folder, { recursive: true });
      const write = (name: string, bytes: Uint8Array): void => {
        writeFileSync(path.join(folder, name), bytes);
      };
      writeFindFiles(dir, found, write, areas);
    },
  };
}

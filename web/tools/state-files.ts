/**
 * The state files (src/data/state-format.ts): every school of one state by its position in the
 * directory, for the API for other people's programs (docs/open-api.md). Made from the directory
 * staged in public/data/ (npm run stage), under the open files' version, which is made from the
 * names of the same files. The page asks for none of them.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { DetailRow, ShownNames } from '../src/data/details-format.ts';
import { packStates } from '../src/data/state-format.ts';
import type { StateSchool } from '../src/data/state-format.ts';
import { casedName } from '../src/text/names.ts';
import { stampOf } from './data-files.ts';
import type { OpenSources } from './open-files.ts';

/** The most bytes all of them may hold together: 2.1 MB with 118,211 schools. */
export const STATE_BYTES_MOST = 3_000_000;

/**
 * Every state's file made from `sources` in `dir` (public/data/), handed to `write` as "mi.json"
 * and its text. Throws, before it writes any, when a school is in none or in two, or when they are
 * larger together than the site has room for.
 */
export function writeStateFiles(
  dir: string,
  sources: OpenSources,
  write: (name: string, text: string) => void,
): void {
  const json = (file: string): unknown =>
    JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as unknown;
  const directory = stampOf(json(sources.meta));
  if (directory === null) throw new Error(`${sources.meta} is not a directory`);
  const folder = path.posix.dirname(sources.details);
  const index = json(sources.details) as { readonly files: readonly string[] };
  function* schools(): Generator<StateSchool> {
    for (const file of index.files) {
      const shard = json(`${folder}/${file}`) as {
        readonly first: number;
        readonly rows: readonly DetailRow[];
        readonly shown: readonly ShownNames[];
      };
      for (const [n, row] of shard.rows.entries()) {
        const [name, district] = shard.shown[n] ?? [row[1], row[5]];
        yield {
          position: shard.first + n,
          id: row[0],
          name,
          city: casedName(row[7] ?? ''),
          state: row[8],
          district: row[4] === null ? null : { id: row[4], name: district ?? '' },
        };
      }
    }
  }
  const files = [...packStates(schools(), directory)].map(
    ([state, file]) => [`${state.toLowerCase()}.json`, JSON.stringify(file), file] as const,
  );
  let count = 0;
  let bytes = 0;
  for (const [, text, { districts, others }] of files) {
    count += others.at.length + districts.count.reduce((sum, each) => sum + each, 0);
    bytes += Buffer.byteLength(text);
  }
  if (count !== directory.schools) {
    throw new Error(
      `the state files hold ${String(count)} schools, not ${String(directory.schools)}`,
    );
  }
  if (bytes > STATE_BYTES_MOST) {
    throw new Error(
      `the state files hold ${String(bytes)} bytes, over ${String(STATE_BYTES_MOST)}`,
    );
  }
  for (const [name, text] of files) write(name, text);
}

/** The town and the students of a school, from the site's own school pages (data/schools/details). */
import { DETAILS_INDEX_PATH, SCHOOLS_PER_SHARD, isDetailRow } from '../src/data/details-format.ts';
import { readStamp, sameStamp } from './record.ts';
import type { Stamp } from './record.ts';
import { SITE, kept, readJson } from './site.ts';

export interface Known {
  readonly town: string | null;
  readonly students: number;
}

const TOWN = 7;
const STUDENTS = 13;
/** Files read at once. */
const AT_ONCE = 6;

/** Each of `schools` in turn; the files are kept in `cache`, named by their content. */
export async function readRows(
  cache: string,
  stamp: Stamp,
  schools: readonly number[],
): Promise<Known[]> {
  const list = (await readJson(`${SITE}data/files.json`)) as { files: Record<string, string> };
  const path = list.files[DETAILS_INDEX_PATH];
  if (path === undefined) throw new Error(`the site lists no ${DETAILS_INDEX_PATH}`);
  const index = JSON.parse((await kept(cache, path)).toString('utf8')) as {
    directory: unknown;
    files: string[];
  };
  if (!sameStamp(readStamp(index.directory), stamp)) {
    throw new Error('the school pages are for another edition of the directory: try again later');
  }
  const wanted = [...new Set(schools.map((school) => Math.floor(school / SCHOOLS_PER_SHARD)))];
  const rows = new Map<number, unknown[]>();
  const work = async (): Promise<void> => {
    for (let shard = wanted.pop(); shard !== undefined; shard = wanted.pop()) {
      const name = index.files[shard];
      if (name === undefined) throw new Error('a school has no page');
      const text = (await kept(cache, `schools/details/${name}`)).toString('utf8');
      rows.set(shard, (JSON.parse(text) as { rows: unknown[] }).rows);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return schools.map((school) => {
    const row = rows.get(Math.floor(school / SCHOOLS_PER_SHARD))?.[school % SCHOOLS_PER_SHARD];
    if (!isDetailRow(row)) throw new Error("a school's page does not read");
    return { town: row[TOWN], students: row[STUDENTS] ?? 0 };
  });
}

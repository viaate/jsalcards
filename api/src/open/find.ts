/**
 * Finding an id (docs/open-api.md): a state's districts and schools whose names match, with their
 * ids. It costs no call, answers no status and names thirteen at most, so it is no way to copy the
 * directory. Districts match anywhere in their name; schools by its start, as the site's own lists
 * of names are kept (src/search.ts).
 */

import type { StateFile } from '../../../web/src/data/state-format.ts';
import { plainName, schoolsNamed } from '../search';
import { Unreadable, lineReader } from './answer';
import { readStateNames, type Reader } from './source';

const DISTRICTS = 5;
const SCHOOLS = 8;
/** Letters and digits a name needs. */
export const LEAST = 3;
/** The most of a name that is looked at. */
export const MOST = 80;

const THE = /^the\s+/iu;

/** The plain form of what is looked for; a leading "The" counts for nothing when more follows. */
function wantedOf(name: string): string {
  const bare = plainName(name.replace(THE, ''));
  return bare.length >= LEAST ? bare : plainName(name);
}

/** The rows of the first `most` districts by name, those whose names start with it first. */
function districtRows(file: StateFile, wanted: string, most: number): number[] {
  // All names at once, a line each, made plain as plainName makes one.
  const plain = file.districts.names
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\n]+/gu, '');
  const first: number[] = [];
  const later: number[] = [];
  const ids = new Set<string>();
  const { ids: allIds } = file.districts;
  let row = 0;
  let from = 0;
  while (from <= plain.length && first.length < most) {
    const at = plain.indexOf(wanted, from);
    if (at < 0) break;
    const start = plain.lastIndexOf('\n', at) + 1;
    for (let next = plain.indexOf('\n', from); next >= 0 && next < at; ) {
      row++;
      next = plain.indexOf('\n', next + 1);
    }
    const end = plain.indexOf('\n', at);
    // Seven digits and a line's end for each: a district with two runs is told once.
    const id = allIds.slice(row * 8, row * 8 + 7);
    if (!ids.has(id)) {
      ids.add(id);
      if (at === start || (at === start + 3 && plain.startsWith('the', start))) first.push(row);
      else if (later.length < most) later.push(row);
    }
    if (end < 0) break;
    row++;
    from = end + 1;
  }
  return [...first, ...later].slice(0, most);
}

export interface Found {
  readonly districts: readonly { readonly id: string; readonly name: string }[];
  readonly schools: readonly {
    readonly id: string;
    readonly name: string;
    readonly city: string | null;
    readonly grades: string | null;
  }[];
  readonly more: boolean;
}

export async function find(reader: Reader, name: string, state: string): Promise<Found> {
  const wanted = wantedOf(name);
  const [file, schools] = await Promise.all([
    readStateNames(reader, state),
    schoolsNamed(
      name,
      state.toLowerCase(),
      async (url) => {
        const response = await reader.get(url);
        // No list of names is an answer; a host that can't say is not.
        if (!response.ok && response.status !== 404) throw new Unreadable('a list of names');
        return response;
      },
      SCHOOLS + 1,
    ),
  ]);
  const rows = districtRows(file, wanted, DISTRICTS + 1);
  const shown = rows.slice(0, DISTRICTS);
  const nameAt = new Map<number, string>();
  const read = lineReader(file.districts.names);
  for (const row of [...shown].sort((a, b) => a - b)) nameAt.set(row, read(row));
  return {
    districts: shown.map((row) => ({
      id: file.districts.ids.slice(row * 8, row * 8 + 7),
      name: nameAt.get(row)!,
    })),
    schools: schools
      .filter((school) => school.id !== null)
      .slice(0, SCHOOLS)
      .map(({ id, name: called, city, grades }) => ({
        id: id!,
        name: called,
        city: city === '' ? null : city,
        // The site writes K–5 with a long dash, which few keyboards have.
        grades: grades === '' ? null : grades.replaceAll('\u2013', '-'),
      })),
    more: rows.length > DISTRICTS || schools.length > SCHOOLS,
  };
}

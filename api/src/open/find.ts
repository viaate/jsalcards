/**
 * Finding an id (docs/open-api.md): the districts and schools a name fits, with their ids, by the
 * one finder (src/finder.ts). It costs no call, answers no status and names thirteen at most, so it
 * is no way to copy the directory. Where the finder has nothing for all of the words, schools whose
 * name starts with what was typed ("Pine Hol") come before what it has for some of them, as the
 * site's own lists of names are kept (src/search.ts).
 */

import { schoolsNamed } from '../search';
import { Unreadable } from './answer';
import { readPlaces, type Reader } from './source';

const DISTRICTS = 5;
const SCHOOLS = 8;
/** Letters and digits a name needs. */
export const LEAST = 3;
/** The most of a name that is looked at. */
export const MOST = 80;

interface SchoolId {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly grades: string | null;
}

export interface Found {
  readonly districts: readonly { readonly id: string; readonly name: string }[];
  readonly schools: readonly SchoolId[];
  readonly more: boolean;
}

/** The site writes K–5 with a long dash, which few keyboards have. */
export const plainGrades = (grades: string | null): string | null =>
  grades === null || grades === '' ? null : grades.replaceAll('\u2013', '-');

export async function find(reader: Reader, name: string, state: string): Promise<Found> {
  const { finding } = await readPlaces(reader, name, state);
  let districts = finding.found.filter(({ entry }) => entry.isDistrict);
  let schools: SchoolId[] = finding.found
    .filter(({ entry }) => !entry.isDistrict)
    .slice(0, SCHOOLS + 1)
    .map(({ entry: { id, name: called, town, grades } }) => ({
      id,
      name: called,
      city: town,
      grades: plainGrades(grades),
    }));
  if (finding.found.length === 0 || finding.without.length > 0) {
    const named = await schoolsNamed(
      name,
      state.toLowerCase(),
      async (url) => {
        const response = await reader.get(url);
        // No list of names is an answer; a host that can't say is not.
        if (!response.ok && response.status !== 404) throw new Unreadable('a list of names');
        return response;
      },
      SCHOOLS + 1,
    );
    if (named.length > 0) {
      districts = [];
      schools = named.flatMap(({ id, name: called, city, grades }) =>
        id === null
          ? []
          : [{ id, name: called, city: city === '' ? null : city, grades: plainGrades(grades) }],
      );
    }
  }
  return {
    districts: districts
      .slice(0, DISTRICTS)
      .map(({ entry }) => ({ id: entry.id, name: entry.name })),
    schools: schools.slice(0, SCHOOLS),
    more: districts.length > DISTRICTS || schools.length > SCHOOLS,
  };
}

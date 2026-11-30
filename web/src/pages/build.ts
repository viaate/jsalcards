/**
 * Every page and file of the open site's school pages (tools/school-pages.ts writes them), from
 * what the build read: the staged directory (meta.json and the details shards, checked against
 * each other) and the live files (each null when it could not be had). Pure: no file is read or
 * written here, so the tests build from fixtures alone.
 *
 * - one page per school, at its own address (slug.ts), with its dated status and chance
 *   (lines.ts) and the directory's facts about it (render.ts);
 * - one per district, listing every school of it; one per state, listing every district (and the
 *   public schools outside one), with its private schools on a list of their own; /schools/,
 *   listing every state: so every school page is linked from another page;
 * - the sitemaps, robots.txt and llms.txt (site-files.ts).
 */

import type { SchoolKind } from '../copy-pages.ts';
import { parseClosings } from '../data/closings.ts';
import { parseShard, parseShardIndex, recordOf } from '../data/details.ts';
import type { SchoolRecord } from '../data/details.ts';
import { parseMeta } from '../data/directory.ts';
import { parsePredictions, sameStamp } from '../data/school-day.ts';
import { STATES } from '../search/states.ts';
import { casedName, displayName } from '../text/names.ts';
import { stateOfId } from '../text/school-names.ts';
import type { NameFixes } from '../text/school-names.ts';
import type { DirectoryStamp } from '../types/generated/index.ts';
import { chanceBlock, liveContext, statusBlock } from './lines.ts';
import type { LiveInputs } from './lines.ts';
import {
  districtPage,
  gradesOf,
  indexPage,
  newestOf,
  placeOf,
  privatePage,
  schoolPage,
  statePage,
  tieBreaks,
} from './render.ts';
import type { DistrictEntry, NearbyEntry, SchoolEntry, StateEntry } from './render.ts';
import { districtPath, INDEX_PATH, privatePath, schoolPath, statePath } from './slug.ts';
import { llmsText, openRobots, sitemapFiles, sitemapIndex } from './site-files.ts';
import type { SitemapPage } from './site-files.ts';

export { PAGE_CSS } from './render.ts';

/** What the build read, as read: each file's JSON, not yet checked. */
export interface RawInputs {
  readonly meta: unknown;
  readonly detailsIndex: unknown;
  /** A details shard, by the name the index gives it. */
  readonly shard: (name: string) => unknown;
  /** The directory's name fixes (tools/school-names.ts stagedNameFixes). */
  readonly fixes: NameFixes;
  /** live/closings.json and predictions/latest.json, or null when either could not be read. */
  readonly closings: unknown;
  readonly predictions: unknown;
  /** When the build ran. */
  readonly builtAt: Date;
  /** The pages' style sheet's address ("/pages/page.<hash>.css"). */
  readonly css: string;
}

/** What the build wrote, for its log and the tests. */
export interface PagesSummary {
  readonly schools: number;
  readonly districts: number;
  readonly states: number;
  readonly privateLists: number;
  readonly sitemaps: number;
  readonly withStatus: number;
  readonly withChance: number;
}

/** Takes each file as it is made, so the build never holds every page at once. */
export type WriteFile = (file: string, text: string) => void;

/** The directory as the pages need it: each school's record, and the directory's stamp. */
interface DirectoryInput {
  readonly stamp: DirectoryStamp;
  readonly records: readonly SchoolRecord[];
}

/** The staged directory, read: meta.json and every details shard, checked against each other. */
function readDirectory(raw: RawInputs): DirectoryInput {
  const meta = parseMeta(raw.meta);
  if (meta === null) throw new Error('school pages: the staged meta.json is not a directory');
  const stamp: DirectoryStamp = {
    generated_on: meta.generated_on,
    schools: meta.count,
    districts: meta.districts.ids.length,
  };
  const index = parseShardIndex(raw.detailsIndex);
  if (index === null || !sameStamp(index.directory, stamp)) {
    throw new Error('school pages: the staged details index is not the directory’s');
  }
  const records: SchoolRecord[] = [];
  for (const name of index.files) {
    const shard = parseShard(raw.shard(name));
    if (shard === null || !sameStamp(shard.directory, stamp) || shard.first !== records.length) {
      throw new Error(`school pages: details shard ${name} does not read with the directory`);
    }
    shard.rows.forEach((row, i) => records.push(recordOf(row, shard.first + i, stamp)));
  }
  if (records.length !== meta.count || records.some((record, i) => record.id !== meta.ids[i])) {
    throw new Error('school pages: the details do not list the directory’s schools in order');
  }
  return { stamp, records };
}

const STATE_NAMES: ReadonlyMap<string, string> = new Map(
  STATES.map(([code, name]) => [code, name]),
);

function kindOf(record: SchoolRecord): SchoolKind {
  if (record.private) return 'private';
  if (record.virtual) return 'virtual';
  return record.charter ? 'charter' : 'public';
}

function byName(a: { readonly name: string }, b: { readonly name: string }): number {
  return a.name.localeCompare(b.name, 'en') || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

/** A page's file under the out dir: "schools/ca/x-1/index.html" for "/schools/ca/x-1/". */
function fileOf(page: string): string {
  return `${page.replace(/^\//u, '')}index.html`;
}

/** A district as its schools' pages link it; its schools are counted before any page is made. */
interface DistrictRef {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly state: string;
  schools: number;
}

/** Every page and file of the school pages, each handed to `write` as it is made. */
export function buildPages(raw: RawInputs, write: WriteFile): PagesSummary {
  const { stamp, records } = readDirectory(raw);
  const { fixes, css } = raw;
  const live: LiveInputs = {
    closings: raw.closings === null ? null : parseClosings(raw.closings),
    predictions: raw.predictions === null ? null : parsePredictions(raw.predictions),
    builtAt: raw.builtAt,
  };
  const context = liveContext(live, stamp);

  // Names and places first, so a school's neighbors can be linked by them.
  const shown = records.map((record) =>
    displayName(record.name, { state: stateOfId(record.id) }, fixes.schools[record.id] ?? {}),
  );
  const cities = records.map((record) => (record.city === null ? null : casedName(record.city)));
  const paths = records.map((record, i) => schoolPath(record.state, shown[i] ?? '', record.id));

  // Districts, by their position in the directory, named as the panel names them.
  const refs = new Map<number, DistrictRef>();
  for (const record of records) {
    const district = record.district;
    if (district === null) continue;
    const known = refs.get(district.index);
    if (known !== undefined) {
      known.schools++;
      continue;
    }
    const state = stateOfId(district.id) ?? record.state;
    const name = displayName(
      district.name,
      { state: stateOfId(district.id), district: true },
      fixes.districts[district.id] ?? {},
    );
    refs.set(district.index, {
      id: district.id,
      name,
      path: districtPath(state, name, district.id),
      state,
      schools: 1,
    });
  }

  const base: Omit<SchoolEntry, 'extra'>[] = records.map((record, i) => {
    const ref = record.district === null ? undefined : refs.get(record.district.index);
    const nearby: NearbyEntry[] = [];
    for (const near of record.nearby) {
      const other = records[near.index];
      if (other?.id !== near.id) continue;
      const city = cities[near.index] ?? null;
      nearby.push({
        name: shown[near.index] ?? near.name,
        path: paths[near.index] ?? '',
        town: city === null ? null : `${city}, ${other.state}`,
        metres: near.metres,
      });
    }
    const districtIndex = record.district?.index ?? -1;
    return {
      index: i,
      id: record.id,
      name: shown[i] ?? record.name,
      kind: kindOf(record),
      state: record.state,
      stateName: STATE_NAMES.get(record.state) ?? record.state,
      city: cities[i] ?? null,
      street: record.street === null ? null : casedName(record.street),
      zip: record.zip,
      county: record.county,
      grades: record.grades,
      enrollment: record.enrollment,
      district:
        ref === undefined
          ? null
          : { id: ref.id, name: ref.name, path: ref.path, schools: ref.schools },
      path: paths[i] ?? '',
      nearby,
      status: statusBlock(context, i, districtIndex),
      chance: chanceBlock(context, i, districtIndex),
    };
  });

  // Titles and descriptions no two schools share: their district, grades, street, then NCES id.
  const parts = base.map((school) =>
    [
      school.district?.name ?? null,
      gradesOf(school.grades),
      school.street,
      `NCES ${school.id}`,
    ].filter((part): part is string => part !== null),
  );
  const taken = tieBreaks(
    base.length,
    (i) => {
      const school = base[i];
      return school === undefined ? '' : `${school.name}\u0000${placeOf(school)}`;
    },
    (i) => parts[i] ?? [],
  );
  const schools: SchoolEntry[] = base.map((school, i) => ({
    ...school,
    extra: (parts[i] ?? []).slice(0, taken[i] ?? 0),
  }));

  // Each district with its schools; each state with its districts and private schools.
  const members = new Map<number, SchoolEntry[]>();
  for (const school of schools) {
    const index = records[school.index]?.district?.index;
    if (index === undefined) continue;
    const list = members.get(index);
    if (list === undefined) members.set(index, [school]);
    else list.push(school);
  }
  const districtBase = [...refs.entries()].map(([index, ref]) => ({
    id: ref.id,
    name: ref.name,
    path: ref.path,
    schools: ref.schools,
    index,
    state: ref.state,
    stateName: STATE_NAMES.get(ref.state) ?? ref.state,
    members: (members.get(index) ?? []).slice().sort(byName),
    chance: chanceBlock(context, null, index),
  }));
  const districtTaken = tieBreaks(
    districtBase.length,
    (i) => `${districtBase[i]?.name ?? ''}\u0000${districtBase[i]?.state ?? ''}`,
    (i) => [`NCES ${districtBase[i]?.id ?? ''}`],
  );
  const districts: DistrictEntry[] = districtBase.map((district, i) => ({
    ...district,
    extra: districtTaken[i] === 0 ? [] : [`NCES ${district.id}`],
  }));

  const byState = new Map<string, { schools: SchoolEntry[]; districts: DistrictEntry[] }>();
  const stateOf = (code: string): { schools: SchoolEntry[]; districts: DistrictEntry[] } => {
    let found = byState.get(code);
    if (found === undefined) {
      found = { schools: [], districts: [] };
      byState.set(code, found);
    }
    return found;
  };
  for (const school of schools) stateOf(school.state).schools.push(school);
  for (const district of districts) {
    // A district is listed under a state with schools, or its schools would have no way in.
    if (!byState.has(district.state)) {
      throw new Error(`school pages: district ${district.id} is in no state with schools`);
    }
    stateOf(district.state).districts.push(district);
  }
  const states: StateEntry[] = [...byState.entries()]
    .map(([code, found]) => ({
      code,
      name: STATE_NAMES.get(code) ?? code,
      path: statePath(code),
      districts: found.districts.sort(byName),
      privates: found.schools.filter((school) => school.kind === 'private').sort(byName),
      privatePath: privatePath(code),
      others: found.schools
        .filter((school) => school.kind !== 'private' && school.district === null)
        .sort(byName),
      schools: found.schools.length,
    }))
    .sort(byName);

  const schoolPages: SitemapPage[] = [];
  for (const school of schools) {
    write(
      fileOf(school.path),
      schoolPage(school, {
        statePath: statePath(school.state),
        privatePath: privatePath(school.state),
        css,
      }),
    );
    schoolPages.push({ path: school.path, modified: newestOf([school.status, school.chance]) });
  }
  const districtPages: SitemapPage[] = [];
  for (const district of districts) {
    write(fileOf(district.path), districtPage(district, statePath(district.state), css));
    districtPages.push({ path: district.path, modified: newestOf([district.chance]) });
  }
  const hubs: SitemapPage[] = [
    { path: '/', modified: null },
    { path: INDEX_PATH, modified: null },
  ];
  write(fileOf(INDEX_PATH), indexPage(states, schools.length, css));
  let privateLists = 0;
  for (const state of states) {
    write(fileOf(state.path), statePage(state, css));
    hubs.push({ path: state.path, modified: null });
    if (state.privates.length > 0) {
      write(fileOf(state.privatePath), privatePage(state, css));
      hubs.push({ path: state.privatePath, modified: null });
      privateLists++;
    }
  }

  const sitemaps = [
    ...sitemapFiles('schools', schoolPages),
    ...sitemapFiles('districts', districtPages),
    ...sitemapFiles('hubs', hubs),
  ];
  for (const sitemap of sitemaps) write(sitemap.path, sitemap.text);
  write('sitemap.xml', sitemapIndex(sitemaps));
  write('robots.txt', openRobots());
  write('llms.txt', llmsText(schools.length, states.length));

  return {
    schools: schools.length,
    districts: districts.length,
    states: states.length,
    privateLists,
    sitemaps: sitemaps.length,
    withStatus: schools.filter((school) => school.status !== null).length,
    withChance: schools.filter((school) => school.chance !== null).length,
  };
}

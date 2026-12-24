/**
 * Every page and file of the open site's school pages (tools/school-pages.ts writes them), from
 * what the build read: the staged directory (meta.json and the details shards, checked against
 * each other) and the live files (each null when it could not be had). Pure: no file is read or
 * written here, so the tests build from fixtures alone.
 *
 * - one page per school, at its own address (slug.ts), with its dated status and chance
 *   (lines.ts), its district's past winters (a private school's own: history.ts) and the
 *   directory's facts about it (render.ts);
 * - one per district, with its past winters, listing every school of it; one per state, listing
 *   every district (and the public schools outside one), with its private schools on a list of
 *   their own; /schools/, listing every state: so every school page is linked from another page;
 * - one per county and town that more than one district runs schools in (places.ts), listing them;
 * - one plain-text list of names per state and the first two letters of a name
 *   (/schools/<st>/names/<ab>.txt, site-files.ts nameLists), so a tool finds a school's page by
 *   its name;
 * - one plain-text file per district's NCES id (and per a private id's first 5 characters),
 *   /schools/ids/<key>.txt (site-files.ts idLists): each school's status and chance as its page
 *   says them, and its page, so a tool that knows a school's id needs one fetch;
 * - the sitemaps, robots.txt and llms.txt (site-files.ts), and the page for an address with no
 *   page, 404.html (site-files.ts notFoundPage).
 */

import { shortDistrictName } from '../app/chance.ts';
import type { DistrictNaming, Names } from '../app/chance.ts';
import { pagesFormat } from '../copy-pages.ts';
import type { SchoolKind } from '../copy-pages.ts';
import { seasonFormat } from '../copy-season.ts';
import { parseClosings } from '../data/closings.ts';
import { parseShard, parseShardIndex, recordOf } from '../data/details.ts';
import type { SchoolRecord } from '../data/details.ts';
import { GRADE_CODES } from '../data/details-format.ts';
import { parseMeta } from '../data/directory.ts';
import { parsePredictions, sameStamp } from '../data/school-day.ts';
import { parseSeason, schoolSeason } from '../data/season-file.ts';
import type { SchoolSeason } from '../data/season-file.ts';
import { STATES } from '../search/states.ts';
import { casedName, displayName } from '../text/names.ts';
import { stateOfId } from '../text/school-names.ts';
import type { NameFixes } from '../text/school-names.ts';
import type { DirectoryStamp } from '../types/generated/index.ts';
import { pastWinters } from './history.ts';
import type { PastPart } from './history.ts';
import {
  chanceBlock,
  liveContext,
  placeChance,
  placeStatus,
  postedDays,
  reasonOf,
  standingFor,
  statusBlock,
} from './lines.ts';
import { byName, NYC, placesOf } from './places.ts';
import type { PlaceEntry, PlaceLink } from './places.ts';
import type { ChanceUnit, LiveInputs, PostedDays } from './lines.ts';
import {
  districtPage,
  gradesOf,
  indexPage,
  newestOf,
  placeOf,
  placePage,
  privatePage,
  schoolPage,
  statePage,
  tieBreaks,
} from './render.ts';
import type { DistrictEntry, NearbyEntry, PlaceBlocks, SchoolEntry, StateEntry } from './render.ts';
import { districtPath, INDEX_PATH, privatePath, schoolPath, statePath } from './slug.ts';
import {
  idLists,
  llmsText,
  nameLists,
  notFoundPage,
  openRobots,
  sitemapFiles,
  sitemapIndex,
} from './site-files.ts';
import type { SitemapPage } from './site-files.ts';

export { compact } from './compact.ts';
export { PAGE_CSS } from './style.ts';
export { themeScript } from './theme.ts';

/** What the build read, as read: each file's JSON, not yet checked. */
export interface RawInputs {
  readonly meta: unknown;
  readonly detailsIndex: unknown;
  /** A details shard, by the name the index gives it. */
  readonly shard: (name: string) => unknown;
  /** The directory's name fixes (tools/school-names.ts stagedNameFixes). */
  readonly fixes: NameFixes;
  /** The districts whose names another of their state shares (tools/school-names.ts). */
  readonly alike: readonly string[];
  /** live/closings.json and predictions/latest.json, or null when either could not be read. */
  readonly closings: unknown;
  readonly predictions: unknown;
  /** The standing file predictions/latest.json names, or null when it could not be read. */
  readonly standing: unknown;
  /** live/season.json, or null when it could not be read. */
  readonly season?: unknown;
  /** When the build ran. */
  readonly builtAt: Date;
  /** The pages' style sheet's address ("/pages/page.<hash>.css"). */
  readonly css: string;
  /** The live refresh's script's address ("/pages/live.<hash>.js", live.ts), when built. */
  readonly live?: string;
}

/** What the build wrote, for its log and the tests. */
export interface PagesSummary {
  readonly schools: number;
  readonly districts: number;
  readonly states: number;
  readonly privateLists: number;
  readonly counties: number;
  readonly towns: number;
  readonly sitemaps: number;
  readonly withStatus: number;
  readonly withChance: number;
  readonly withReason: number;
  readonly withPast: number;
  readonly withSeason: number;
  /** The name lists, the most bytes one holds, and their bytes together. */
  readonly nameLists: number;
  readonly nameListMost: number;
  readonly nameListBytes: number;
  /** The id files, the most bytes one holds, and their bytes together. */
  readonly idFiles: number;
  readonly idFileMost: number;
  readonly idFileBytes: number;
}

/** Takes each file as it is made, so the build never holds every page at once. */
export type WriteFile = (file: string, text: string) => void;

/** The directory as the pages need it: each school's record, the stamp, its districts' names. */
interface DirectoryInput {
  readonly stamp: DirectoryStamp;
  readonly records: readonly SchoolRecord[];
  readonly districts: { readonly ids: readonly string[]; readonly names: readonly string[] };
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
  return { stamp, records, districts: meta.districts };
}

/** Where a shown name's campus starts, as the panel cuts it (app/school.ts splitName). */
const CAMPUS_MARK = ' - ';

/**
 * A private school's own name in its chance section, as the panel says it (app/school.ts
 * splitName and ownSchool, whose module the build cannot load): the shown name up to a campus
 * after a spaced dash, without a leading "The".
 */
export function ownName(shown: string): string {
  const cut = shown.indexOf(CAMPUS_MARK);
  const name =
    cut > 0 && shown.slice(cut + CAMPUS_MARK.length).trim() !== '' ? shown.slice(0, cut) : shown;
  return name.replace(/^The\s+/u, '');
}

/** The directory's district names as the panel reads them (app/school.ts namesOf). */
function namesOf(directory: DirectoryInput, fixes: NameFixes, alike: ReadonlySet<string>): Names {
  const { ids, names } = directory.districts;
  const sizes = new Uint32Array(ids.length);
  for (const record of directory.records) {
    const d = record.district?.index ?? -1;
    if (d >= 0 && d < ids.length) sizes[d] = (sizes[d] ?? 0) + 1;
  }
  const named = new Map<number, DistrictNaming | null>();
  return {
    stamp: directory.stamp,
    districtOf: (school) => directory.records[school]?.district?.index ?? -1,
    schools: (district) => sizes[district] ?? 0,
    naming: (district) => {
      if (!named.has(district)) {
        const id = ids[district];
        const name = names[district];
        const state = stateOfId(id);
        named.set(
          district,
          id === undefined || name === undefined
            ? null
            : {
                shown: displayName(name, { state, district: true }, fixes.districts[id] ?? {}),
                state,
                alike: alike.has(id),
              },
        );
      }
      return named.get(district) ?? null;
    },
  };
}

const STATE_NAMES: ReadonlyMap<string, string> = new Map(
  STATES.map(([code, name]) => [code, name]),
);

function kindOf(record: SchoolRecord): SchoolKind {
  if (record.private) return 'private';
  if (record.virtual) return 'virtual';
  return record.charter ? 'charter' : 'public';
}

/** A page's file under the out dir: "schools/ca/x-1/index.html" for "/schools/ca/x-1/". */
function fileOf(page: string): string {
  return `${page.replace(/^\//u, '')}index.html`;
}

/** The value most of `values` hold, the first of them on a tie; null for none. */
function mostOf(values: readonly (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  let most: string | null = null;
  for (const [value, n] of counts) if (n > (counts.get(most ?? '') ?? 0)) most = value;
  return most;
}

/**
 * The page search engines are to show for each page of a school that has another: the federal
 * list has some private schools twice (one name, street and town, and no grades that say they are
 * two schools), and a district whose one
 * school has its name says no more than that school's page does. Both pages stay and open; the
 * canonical address names one, and only it is in the sitemap
 * (https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls).
 */
function samePages(schools: readonly Omit<SchoolEntry, 'extra'>[]): Map<string, string> {
  const same = new Map<string, string>();
  const first = new Map<string, Omit<SchoolEntry, 'extra'>[]>();
  for (const school of schools) {
    if (school.kind === 'private' && school.street !== null && school.city !== null) {
      const key = [school.name, school.street, school.city, school.state].join('\0').toLowerCase();
      const listed = first.get(key) ?? [];
      const known = listed.find((other) => gradesMeet(other.grades, school.grades));
      if (known === undefined) first.set(key, [...listed, school]);
      else same.set(school.path, known.path);
    }
    const { district } = school;
    if (district?.schools === 1 && district.name.toLowerCase() === school.name.toLowerCase()) {
      same.set(district.path, school.path);
    }
  }
  return same;
}

/** Whether two schools' grades have one in common, or either gives none. */
function gradesMeet(a: SchoolEntry['grades'], b: SchoolEntry['grades']): boolean {
  if (a === null || b === null) return true;
  const at = (code: string): number => GRADE_CODES.indexOf(code);
  return at(a.low) <= at(b.high) && at(b.low) <= at(a.high);
}

/** The most places a district's page links of each kind, those with most of its schools first. */
const PLACE_LINKS = 12;

/** The places a district's schools are in that have a page, most of its schools first. */
function linksOf(
  members: readonly SchoolEntry[],
  find: (school: SchoolEntry) => PlaceLink | undefined,
): PlaceLink[] {
  const counts = new Map<string, { readonly link: PlaceLink; n: number }>();
  for (const school of members) {
    const link = find(school);
    if (link === undefined) continue;
    const known = counts.get(link.path);
    if (known === undefined) counts.set(link.path, { link, n: 1 });
    else known.n++;
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, PLACE_LINKS)
    .map(({ link }) => link);
}

/** A state's counties and towns with pages, by name. */
function placesIn(
  places: ReadonlyMap<string, PlaceEntry>,
  state: string,
): { readonly counties: PlaceLink[]; readonly towns: PlaceLink[] } {
  const links = (kind: PlaceEntry['kind']): PlaceLink[] =>
    [...places.values()]
      .filter((place) => place.kind === kind && place.state === state)
      .map((place) => ({ name: place.name, path: place.path, schools: place.schools.length }))
      .sort(byName);
  return { counties: links('county'), towns: links('town') };
}

/** How many of a district's schools had a status this school year, or null for none. */
function districtSeason(
  members: readonly SchoolEntry[],
  seasons: readonly (SchoolSeason | null)[],
): string | null {
  const counted = members.flatMap((school) => seasons[school.index] ?? []);
  const first = counted[0];
  return first === undefined
    ? null
    : pagesFormat.seasonAmong(counted.length, members.length, first.since);
}

/** Who a district's chance section names, as the panel does (app/school.ts ownDistrict). */
function districtUnit(ref: DistrictRef, alike: ReadonlySet<string>): ChanceUnit {
  const state = stateOfId(ref.id);
  return { name: shortDistrictName(ref.name, alike.has(ref.id), state), state };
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
  const directory = readDirectory(raw);
  const { stamp, records } = directory;
  const { fixes, css } = raw;
  const alike = new Set(raw.alike);
  const predictions = raw.predictions === null ? null : parsePredictions(raw.predictions);
  const live: LiveInputs = {
    closings: raw.closings === null ? null : parseClosings(raw.closings),
    predictions,
    standing: standingFor(raw.standing, predictions?.standing),
    builtAt: raw.builtAt,
  };
  const context = liveContext(live, stamp, namesOf(directory, fixes, alike));
  // Each district's past winters, worked out once for its page and all its schools'.
  const pasts = new Map<number, readonly PastPart[] | null>();
  const districtPast = (index: number, name: string): readonly PastPart[] | null => {
    if (!pasts.has(index)) pasts.set(index, pastWinters(context, null, index, name));
    return pasts.get(index) ?? null;
  };

  // Each school's days this school year, where the season file holds now (data/season-file.ts).
  const seasonFile = parseSeason(raw.season ?? null);
  const seasons = records.map((_, i) =>
    seasonFile === null ? null : schoolSeason(seasonFile, i, stamp, raw.builtAt),
  );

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
    const season = seasons[i] ?? null;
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
    // Who the chance section names, as the panel does: the district's short name, or the private
    // school's own (app/school.ts ownDistrict, ownSchool).
    const unit: ChanceUnit =
      ref === undefined
        ? { name: ownName(shown[i] ?? record.name), state: record.state }
        : districtUnit(ref, alike);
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
      // An independent city, which the directory writes "Richmond city".
      county: record.county?.replace(/ city$/u, ' City') ?? null,
      grades: record.grades,
      enrollment: record.enrollment,
      district:
        ref === undefined
          ? null
          : { id: ref.id, name: ref.name, path: ref.path, schools: ref.schools },
      path: paths[i] ?? '',
      nearby,
      status: statusBlock(context, i, districtIndex),
      chance: chanceBlock(context, i, districtIndex, unit, reasonOf),
      season: season === null ? null : seasonFormat.line(season.days, season.since),
      past:
        districtIndex >= 0
          ? districtPast(districtIndex, unit.name)
          : pastWinters(context, i, districtIndex, unit.name),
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
  const same = samePages(base);
  const sameAs = (path: string): { readonly same?: string } => {
    const other = same.get(path);
    return other === undefined ? {} : { same: other };
  };
  const schools: SchoolEntry[] = base.map((school, i) => ({
    ...school,
    ...sameAs(school.path),
    district:
      school.district === null ? null : { ...school.district, ...sameAs(school.district.path) },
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
  const postedOf = (some: readonly SchoolEntry[]): PostedDays =>
    postedDays(
      context,
      some.map((school) => school.index),
    );
  const districtStatus = new Map(
    [...refs.keys()].map((index) => [
      index,
      placeStatus((members.get(index) ?? []).map((school) => school.status)),
    ]),
  );
  const districtBase = [...refs.entries()].map(([index, ref]) => ({
    id: ref.id,
    name: ref.name,
    path: ref.path,
    schools: ref.schools,
    index,
    state: ref.state,
    stateName: STATE_NAMES.get(ref.state) ?? ref.state,
    members: (members.get(index) ?? []).slice().sort(byName),
    status: districtStatus.get(index) ?? null,
    season: districtSeason(members.get(index) ?? [], seasons),
    chance: chanceBlock(context, null, index, null, null, postedOf(members.get(index) ?? [])),
    past: districtPast(index, districtUnit(ref, alike).name),
  }));
  // Two districts of a state with one name are told apart by where most of their schools are.
  const districtParts = districtBase.map((district) =>
    [
      mostOf(district.members.map((school) => school.city)),
      mostOf(district.members.map((school) => school.county)),
      `NCES ${district.id}`,
    ].filter((part): part is string => part !== null),
  );
  const districtTaken = tieBreaks(
    districtBase.length,
    (i) => `${districtBase[i]?.name ?? ''}\u0000${districtBase[i]?.state ?? ''}`,
    (i) => districtParts[i] ?? [],
  );
  const districts: DistrictEntry[] = districtBase.map((district, i) => ({
    ...district,
    ...sameAs(district.path),
    extra: (districtParts[i] ?? []).slice(0, districtTaken[i] ?? 0),
  }));

  // The counties and towns that more than one district runs schools in.
  const districtAt = new Map(districts.map((district) => [district.index, district]));
  const places = placesOf(schools, (school) =>
    districtAt.get(records[school.index]?.district?.index ?? -1),
  );
  // Each school's county and town pages, only where that page has the school.
  const linked = { county: new Map<number, PlaceLink>(), town: new Map<number, PlaceLink>() };
  for (const place of places.values()) {
    const link = { name: place.name, path: place.path, schools: place.schools.length };
    const of = linked[place.kind];
    for (const school of place.schools) {
      // A borough's own page before the city's.
      if (place.name !== NYC || !of.has(school.index)) of.set(school.index, link);
    }
  }
  const at = new Map(schools.map((school) => [school.path, school.index]));
  const linkTo =
    (kind: PlaceEntry['kind']) =>
    (school: SchoolEntry): PlaceLink | undefined =>
      linked[kind].get(school.index) ?? linked[kind].get(at.get(school.same ?? '') ?? -1);
  const countyOf = linkTo('county');
  const townOf = linkTo('town');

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
    .map(([code, found]) => {
      const privates = found.schools.filter((school) => school.kind === 'private').sort(byName);
      const status = placeStatus(found.schools.map((school) => school.status));
      const privateStatus = placeStatus(privates.map((school) => school.status));
      return {
        ...placesIn(places, code),
        status,
        chance: placeChance(
          found.districts.map((district) => district.chance),
          postedOf(found.schools),
        ),
        privateStatus,
        privateChance: placeChance(
          privates.map((school) => school.chance),
          postedOf(privates),
          'school',
        ),
        code,
        name: STATE_NAMES.get(code) ?? code,
        path: statePath(code),
        districts: found.districts.sort(byName),
        privates,
        privatePath: privatePath(code),
        others: found.schools
          .filter((school) => school.kind !== 'private' && school.district === null)
          .sort(byName),
        schools: found.schools.length,
      };
    })
    .sort(byName);

  const schoolPages: SitemapPage[] = [];
  for (const school of schools) {
    write(
      fileOf(school.path),
      schoolPage(school, {
        statePath: statePath(school.state),
        privatePath: privatePath(school.state),
        css,
        town: townOf(school),
        county: countyOf(school),
        builtAt: raw.builtAt,
        ...(raw.live === undefined
          ? {}
          : {
              live: { script: raw.live, district: records[school.index]?.district?.index ?? -1 },
            }),
      }),
    );
    if (school.same === undefined) {
      schoolPages.push({ path: school.path, modified: newestOf([school.status, school.chance]) });
    }
  }
  const districtPages: SitemapPage[] = [];
  for (const district of districts) {
    write(
      fileOf(district.path),
      districtPage(
        district,
        statePath(district.state),
        css,
        linksOf(district.members, countyOf),
        linksOf(district.members, townOf),
      ),
    );
    if (district.same === undefined) {
      districtPages.push({
        path: district.path,
        modified: newestOf([district.status, district.chance]),
      });
    }
  }
  const placePages: SitemapPage[] = [];
  const counts = { county: 0, town: 0 };
  for (const place of places.values()) {
    const blocks: PlaceBlocks = {
      status: placeStatus(place.schools.map((school) => school.status)),
      chance: placeChance(
        place.districts.map(({ district }) => district.chance),
        postedOf(place.schools),
      ),
    };
    write(fileOf(place.path), placePage(place, blocks, statePath(place.state), css));
    counts[place.kind]++;
    placePages.push({
      path: place.path,
      modified: newestOf([blocks.status, blocks.chance]),
    });
  }
  const hubs: SitemapPage[] = [
    { path: '/', modified: null },
    { path: INDEX_PATH, modified: null },
  ];
  write(fileOf(INDEX_PATH), indexPage(states, schools.length, css));
  let privateLists = 0;
  for (const state of states) {
    write(fileOf(state.path), statePage(state, css));
    hubs.push({ path: state.path, modified: newestOf([state.status, state.chance]) });
    if (state.privates.length > 0) {
      write(fileOf(state.privatePath), privatePage(state, css));
      hubs.push({
        path: state.privatePath,
        modified: newestOf([state.privateStatus, state.privateChance]),
      });
      privateLists++;
    }
  }

  // Each state's schools by the first letters of their names, one plain line a school.
  const byStateName = new Map<string, SchoolEntry[]>();
  for (const school of schools) {
    const list = byStateName.get(school.state);
    if (list === undefined) byStateName.set(school.state, [school]);
    else list.push(school);
  }
  const names = { files: 0, most: 0, bytes: 0 };
  for (const list of byStateName.values()) {
    const found = nameLists(list.sort(byName), write);
    names.files += found.files;
    names.bytes += found.bytes;
    names.most = Math.max(names.most, found.most);
  }
  // Every school by its NCES id, with its status and chance as its page says them.
  const ids = idLists(schools, write);

  const sitemaps = [
    ...sitemapFiles('schools', schoolPages),
    ...sitemapFiles('districts', districtPages),
    ...sitemapFiles('places', placePages),
    ...sitemapFiles('hubs', hubs),
  ];
  for (const sitemap of sitemaps) write(sitemap.path, sitemap.text);
  write('sitemap.xml', sitemapIndex(sitemaps));
  write('robots.txt', openRobots());
  write('llms.txt', llmsText(schools.length, states.length));
  write('404.html', notFoundPage(css));

  return {
    schools: schools.length,
    districts: districts.length,
    states: states.length,
    privateLists,
    counties: counts.county,
    towns: counts.town,
    sitemaps: sitemaps.length,
    withStatus: schools.filter((school) => school.status !== null).length,
    withChance: schools.filter((school) => school.chance?.forecast !== undefined).length,
    withReason: schools.filter((school) => (school.chance?.reason ?? null) !== null).length,
    withPast: schools.filter((school) => school.past !== null).length,
    withSeason: schools.filter((school) => school.season !== null).length,
    nameLists: names.files,
    nameListMost: names.most,
    nameListBytes: names.bytes,
    idFiles: ids.files,
    idFileMost: ids.most,
    idFileBytes: ids.bytes,
  };
}

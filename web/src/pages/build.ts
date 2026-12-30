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
 * - /about/, which says what the site is (about.ts);
 * - /snow-day-chance/, where a snow day is most likely (snow-day.ts);
 * - one plain-text list of names per state and the first two letters of a name
 *   (/schools/<st>/names/<ab>.txt, site-files.ts nameLists), so a tool finds a school's page by
 *   its name;
 * - one plain-text file per district's NCES id (and per a private id's first 5 characters),
 *   /schools/ids/<key>.txt (site-files.ts idLists): each school's status and chance as its page
 *   says them, and its page, so a tool that knows a school's id needs one fetch;
 * - each page's lastmod in its sitemap and its JSON-LD, moved only when the page really changed,
 *   told by what the last build saw of it (changes.ts);
 * - the sitemaps, robots.txt and llms.txt (site-files.ts), and the page for an address with no
 *   page, 404.html (site-files.ts notFoundPage).
 */

import { shortDistrictName } from '../app/chance.ts';
import type { DistrictNaming, Names } from '../app/chance.ts';
import { format } from '../copy-format.ts';
import { lookupFormat } from '../copy-pages.ts';
import type { SchoolKind } from '../copy-pages.ts';
import { decodedDay, parseClosings } from '../data/closings.ts';
import { parseShard, parseShardIndex, recordOf } from '../data/details.ts';
import type { SchoolRecord } from '../data/details.ts';
import { parseMeta, parsePoints } from '../data/directory.ts';
import type { Points } from '../data/directory.ts';
import { parsePredictions, sameStamp } from '../data/school-day.ts';
import { STATES } from '../search/states.ts';
import { parseInstant } from '../state/instant.ts';
import { casedName, displayName } from '../text/names.ts';
import { stateOfId } from '../text/school-names.ts';
import { oneAddress } from '../one-address.ts';
import type { AddressStates } from '../one-address.ts';
import type { NameFixes } from '../text/school-names.ts';
import type { DirectoryStamp, LocalDate } from '../types/generated/index.ts';
import { chanceNow, unitKey } from '../data/answer.ts';
import type { AnswerPlaces } from '../data/answer.ts';
import { aboutKey, aboutPage, DEVELOPERS_PATH } from './about.ts';
import { builtAnswer, frontAnswer, NOW_FILE, stateChances, unitChances } from './answer.ts';
import type { UnitChance } from './answer.ts';
import { snowDayOf, snowDayPage } from './snow-day.ts';
import type { UnitFacts } from './snow-day.ts';
import { pastWinters } from './history.ts';
import type { PastPart } from './history.ts';
import { chanceKey, PageChanges, shortKey } from './changes.ts';
import type { ChangedPage, ChangesFile, Rewrite } from './changes.ts';
import { chanceBlock, closingsAt, liveContext, reasonOf } from './lines.ts';
import { schoolZoneOf, standingFor, statusBlock } from './lines.ts';
import type { Block, ChanceUnit, LiveInputs } from './lines.ts';
import { middleOf, NEAR_LISTED_MOST, NEAR_ON_SCHOOL, nearFinder } from './near.ts';
import type { Spot } from './near.ts';
import {
  answeredDays,
  districtBlock,
  postedByDay,
  postedKey,
  saidOf,
  statePosts,
  unitPosts,
} from './posted.ts';
import type { ListedUnit, StatePlace, UnitPosts } from './posted.ts';
import {
  districtPage,
  gradesOf,
  INDEX_ZONE,
  indexPage,
  listName,
  placeOf,
  privatePage,
  schoolPage,
  schoolType,
  statePage,
  tieBreaks,
} from './render.ts';
import type {
  DistrictEntry,
  ExampleSchool,
  NearbyEntry,
  NearDistrict,
  SchoolEntry,
  StateEntry,
} from './render.ts';
import {
  ABOUT_PATH,
  SNOW_DAY_PATH,
  districtPath,
  INDEX_PATH,
  nameKey,
  namesPath,
  privatePath,
  schoolPath,
  statePath,
  idKey,
  idsPath,
} from './slug.ts';
import {
  idLists,
  llmsText,
  letterKeys,
  letterLists,
  nameKeys,
  nameLists,
  NOT_FOUND_FINDER,
  notFoundFinder,
  notFoundPage,
  openRobots,
  sitemapFiles,
  sitemapIndex,
} from './site-files.ts';
import type { SitemapPage } from './site-files.ts';

export { PAGE_CSS } from './render.ts';

/** What the build read, as read: each file's JSON, not yet checked. */
export interface RawInputs {
  readonly meta: unknown;
  readonly detailsIndex: unknown;
  /** points.bin, where each school is; without it, or with another directory's, no page has "Near here". */
  readonly points?: ArrayBuffer | null;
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
  /** When the build ran. */
  readonly builtAt: Date;
  /** The pages' style sheet's address ("/pages/<hash>.css"). */
  readonly css: string;
  /** The live refresh's script's address ("/pages/<hash>.js", live.ts), when built. */
  readonly live?: string;
  /**
   * The script that opens the live map on a school's or a district's page ("/assets/p/<hash>.js",
   * takeover.ts), when built. A page names it in the states of `addresses` alone, and is their one
   * address; elsewhere it sends a person on to the map, as it did.
   */
  readonly map?: string;
  /** Those states; default one-address.ts's list. */
  readonly addresses?: AddressStates;
  /** Whether the page for developers is built (tools/developers-page.ts openApiOn); default no. */
  readonly developers?: boolean;
  /** What the last build saw of each page (changes.ts), or absent or null without one. */
  readonly seen?: unknown;
  /** Takes what this build saw of each page, for the next to read as `seen`, and what changed. */
  readonly keep?: (seen: ChangesFile, changed: readonly ChangedPage[], rewrite: Rewrite) => void;
  /**
   * Asked once everything is written: whether the site is then larger than it may be. Where it is,
   * the school pages are written again without "Near here"; their districts' pages keep it.
   */
  readonly over?: () => boolean;
  /** Takes the front page's paragraph (answer.ts), which tools/front-answer.ts puts in it. */
  readonly front?: (markup: string) => void;
}

/** The school whose page /schools/ and the guide give as their example. */
export const EXAMPLE_ID = '062271003088';

/** The example at the foot of /schools/: that school, or the first there is where it is gone. */
function exampleOf(schools: readonly SchoolEntry[]): ExampleSchool | null {
  const school = schools.find(({ id }) => id === EXAMPLE_ID) ?? schools[0];
  if (school === undefined) return null;
  const { path, name, state } = school;
  const stateName = STATE_NAMES.get(state) ?? state;
  const start = nameKey(name);
  return {
    path,
    name,
    town: school.city ?? stateName,
    state: stateName,
    namesPath: namesPath(state, start),
    start,
    statePath: statePath(state),
    idsPath: idsPath(idKey(school.id)),
  };
}

/**
 * What a state's page shows as asked about one of its schools: the high school with the most
 * students that is a building, not an online one, or where it has none the school with the most, by
 * its name and city.
 */
function askExampleIn(schools: readonly SchoolEntry[]): string {
  const rank = ({ name, kind, grades, enrollment }: SchoolEntry): number =>
    (kind === 'virtual' || /\b(?:online|virtual)\b/iu.test(name) ? 0 : 2e9) +
    (schoolType(grades) === 'HighSchool' ? 1e9 : 0) +
    (enrollment ?? 0);
  const [first] = [...schools].sort((a, b) => rank(b) - rank(a) || (a.id < b.id ? -1 : 1));
  return [first?.name, first?.city].filter((part) => typeof part === 'string').join(' ');
}

/** What the build wrote, for its log and the tests. */
export interface PagesSummary {
  readonly schools: number;
  readonly districts: number;
  readonly states: number;
  readonly privateLists: number;
  readonly sitemaps: number;
  readonly withStatus: number;
  /** Those with a chance, and those that say when the next one shows in its place. */
  readonly withChance: number;
  readonly withWait: number;
  readonly withReason: number;
  readonly withPast: number;
  /** The pages that changed since the last build, and those with a known time (changes.ts). */
  readonly changed: number;
  readonly dated: number;
  /** The name lists, the most bytes one holds, and their bytes together. */
  readonly nameLists: number;
  readonly nameListMost: number;
  readonly nameListBytes: number;
  /** The id files, the most bytes one holds, and their bytes together. */
  readonly idFiles: number;
  readonly idFileMost: number;
  readonly idFileBytes: number;
  /** Their copies whose name has a small letter where the id has a capital, and those' bytes. */
  readonly idCopies: number;
  readonly idCopyBytes: number;
  /** Whether the school pages were written without "Near here", to keep the site in its size. */
  readonly nearLeftOut: boolean;
  /**
   * The school and district pages that are their one address, the map opening on them
   * (one-address.ts), and those that send a person on to the map as before.
   */
  readonly oneAddress: number;
  readonly sentOn: number;
}

/** Takes each file as it is made, so the build never holds every page at once. */
export type WriteFile = (file: string, text: string) => void;

/** The directory as the pages need it: each school's record, the stamp, its districts' names. */
interface DirectoryInput {
  readonly stamp: DirectoryStamp;
  readonly records: readonly SchoolRecord[];
  readonly points: Points | null;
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
  const bytes = raw.points ?? null;
  const points = bytes === null ? null : parsePoints(bytes, meta);
  return { stamp, records, points, districts: meta.districts };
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

function byName(a: { readonly name: string }, b: { readonly name: string }): number {
  return a.name.localeCompare(b.name, 'en') || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

/** What most of the schools give, the first by name of those most give; null where none gives any. */
function mostOf(values: readonly (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return sorted[0]?.[0] ?? null;
}

/** Where a district's schools are: an online school's address is an office, so it counts only alone. */
function placesOf(
  members: readonly SchoolEntry[],
): Pick<DistrictEntry, 'town' | 'towns' | 'counties'> {
  const placed = members.filter((school) => school.kind !== 'virtual');
  const schools = placed.length > 0 ? placed : members;
  const every = (values: readonly (string | null)[]): string[] =>
    [...new Set(values.filter((value): value is string => value !== null))].sort((a, b) =>
      a.localeCompare(b, 'en'),
    );
  const towns = schools.map((school) => school.city);
  return {
    town: mostOf(towns),
    towns: every(towns),
    counties: every(schools.map((school) => school.county)),
  };
}

/** A page's file under the out dir: "schools/ca/x-1/index.html" for "/schools/ca/x-1/". */
function fileOf(page: string): string {
  return `${page.replace(/^\//u, '')}index.html`;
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

  // Whether the past winters can be said at all: with either file they are read from out of reach,
  // a page that leaves them out has not changed (changes.ts).
  const pastRead =
    predictions !== null &&
    sameStamp(predictions.directory, stamp) &&
    (typeof predictions.standing !== 'string' ||
      (live.standing !== undefined &&
        live.standing !== null &&
        sameStamp(live.standing.directory, stamp)));
  const factsKey = (facts: unknown): string | null => (pastRead ? shortKey(facts) : null);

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

  // What is posted for each district, from its schools' statuses, and the districts near each.
  const { points } = directory;
  const membersAt = new Map<number, number[]>();
  records.forEach((record, i) => {
    if (record.district === null) return;
    const list = membersAt.get(record.district.index);
    if (list === undefined) membersAt.set(record.district.index, [i]);
    else list.push(i);
  });
  const isVirtual = (school: number): boolean => records[school]?.virtual === true;
  const districtPosts = new Map<number, UnitPosts | null>();
  for (const [index, list] of membersAt) {
    districtPosts.set(index, unitPosts(context, list, index, isVirtual));
  }
  const finder =
    points === null
      ? null
      : nearFinder(points, (i) => isVirtual(i) || records[i]?.charter === true);
  const nearOf = (from: Spot | null, skip: number, state: string): NearDistrict[] => {
    if (finder === null || from === null) return [];
    return finder(from, skip).flatMap(({ district, metres }) => {
      const ref = refs.get(district);
      if (ref === undefined) return [];
      return [
        {
          name: ref.name,
          path: ref.path,
          state: ref.state === state ? null : ref.state,
          metres,
          posts: districtPosts.get(district) ?? null,
        },
      ];
    });
  };
  // A district's own, once for its page and all its schools'.
  const districtNear = new Map<number, readonly NearDistrict[]>();
  for (const [index, list] of membersAt) {
    const placed = list.filter((i) => !isVirtual(i));
    const middle = points === null ? null : middleOf(points, placed.length > 0 ? placed : list);
    districtNear.set(index, nearOf(middle, index, refs.get(index)?.state ?? ''));
  }

  // There are some 118,000 school pages: the nearest few, and of the rest only those with something
  // posted, keep the site under Pages' 1 GB. The district's own page names them all.
  const few = context.listed.size > NEAR_LISTED_MOST;
  const onSchool = (near: readonly NearDistrict[]): readonly NearDistrict[] =>
    near.filter(
      ({ posts }, n) => n < NEAR_ON_SCHOOL || (!few && posts !== null && posts.posts.length > 0),
    );
  const schoolNear = new Map([...districtNear].map(([index, near]) => [index, onSchool(near)]));

  const base: Omit<SchoolEntry, 'extra' | 'modified'>[] = records.map((record, i) => {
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
      county: record.county,
      grades: record.grades,
      enrollment: record.enrollment,
      district:
        ref === undefined
          ? null
          : { id: ref.id, name: ref.name, path: ref.path, schools: ref.schools },
      path: paths[i] ?? '',
      nearby,
      near:
        districtIndex >= 0
          ? (schoolNear.get(districtIndex) ?? [])
          : onSchool(nearOf(points === null ? null : middleOf(points, [i]), -1, record.state)),
      status: statusBlock(context, i, districtIndex),
      chance: chanceBlock(context, i, districtIndex, unit, reasonOf),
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
  const changes = new PageChanges(raw.seen, raw.builtAt);
  /** A status's own today; every one is of the closings file's one time. */
  const todays = new Map<string, LocalDate>();
  const todayOf = ({ at, timeZone }: Block): LocalDate => {
    const today = todays.get(timeZone) ?? format.localDay(at, timeZone);
    todays.set(timeZone, today);
    return today;
  };
  const schools: SchoolEntry[] = base.map((school, i) => {
    const extra = (parts[i] ?? []).slice(0, taken[i] ?? 0);
    const { status, chance } = school;
    // All the page says but its days, and its place in the directory, which no page shows.
    // Nor what is near it: another district's closing is no news of this school.
    const facts = { ...school, index: null, near: undefined, status: null, chance: null };
    return {
      ...school,
      extra,
      modified: changes.see(
        school.id,
        school.path,
        {
          status: status?.key ?? null,
          chance:
            chance === null ? null : chanceKey(chance.key, chance.chance ?? 0, chance.why ?? null),
          facts: factsKey([facts, extra]),
          ...(status === null ? {} : { posted: { rows: status.key, today: todayOf(status) } }),
        },
        schoolType(school.grades) === 'HighSchool' ? 'high' : 'school',
        chance?.chance,
      ),
    };
  });

  // Each district with its schools; each state with its districts and private schools.
  const members = new Map<number, SchoolEntry[]>();
  for (const school of schools) {
    const index = records[school.index]?.district?.index;
    if (index === undefined) continue;
    const list = members.get(index);
    if (list === undefined) members.set(index, [school]);
    else list.push(school);
  }
  const districtBase = [...refs.entries()].map(([index, ref]) => {
    const posts = districtPosts.get(index) ?? null;
    const memberPosts = new Map<number, UnitPosts>();
    if (posts?.posts.some((post) => post.count < post.of) === true) {
      for (const i of membersAt.get(index) ?? []) {
        const own = unitPosts(context, [i], index);
        if (own !== null) memberPosts.set(i, own);
      }
    }
    return {
      id: ref.id,
      name: ref.name,
      path: ref.path,
      schools: ref.schools,
      index,
      state: ref.state,
      stateName: STATE_NAMES.get(ref.state) ?? ref.state,
      members: (members.get(index) ?? []).slice().sort(byName),
      memberPosts,
      near: districtNear.get(index) ?? [],
      ...placesOf(members.get(index) ?? []),
      status: districtBlock(posts),
      chance: chanceBlock(context, null, index, null, null, posts),
      past: districtPast(index, districtUnit(ref, alike).name),
    };
  });
  const districtTaken = tieBreaks(
    districtBase.length,
    (i) => `${districtBase[i]?.name ?? ''}\u0000${districtBase[i]?.state ?? ''}`,
    (i) => [`NCES ${districtBase[i]?.id ?? ''}`],
  );
  // Names two districts of a state have alike, as its lists show them: each has its town there.
  const listed = districtBase.map(({ name, state }) => `${listName(name)}\u0000${state}`);
  const once = new Set<string>();
  const twice = new Set(listed.filter((name) => once.has(name) || !once.add(name)));
  /** What a district's schools have posted, each by its id. */
  const membersKey = (posts: ReadonlyMap<number, UnitPosts>): unknown =>
    [...posts].map(([i, own]) => [records[i]?.id, own.posts.map(saidOf)]);
  const districts: DistrictEntry[] = districtBase.map((district, i) => {
    const extra = districtTaken[i] === 0 ? [] : [`NCES ${district.id}`];
    const { id, name, path, past, chance, status, memberPosts, towns, counties } = district;
    const own = district.members.map((school) => [school.path, school.name, school.city]);
    const posts = districtPosts.get(district.index) ?? null;
    return {
      ...district,
      extra,
      listTown: twice.has(listed[i] ?? '') ? district.town : null,
      modified: changes.see(
        id,
        path,
        {
          status: status === null ? null : shortKey([status.key, membersKey(memberPosts)]),
          // Its page gives the number alone, with no reason.
          chance: chance === null ? null : chanceKey(chance.key, chance.chance ?? 0),
          facts: factsKey([name, path, past, own, extra, towns, counties]),
          ...(posts === null
            ? {}
            : {
                posted: {
                  rows: postedByDay(
                    posts,
                    [...memberPosts].map(([i, own]) => [records[i]?.id, own]),
                  ),
                  today: posts.today,
                },
              }),
        },
        'district',
        chance?.chance,
      ),
    };
  });
  const districtListed = (district: DistrictEntry): ListedUnit => ({
    name: district.name,
    path: district.path,
    county: mostOf(district.members.map((school) => school.county)),
    town: district.listTown,
    kind: 'district',
    posts: districtPosts.get(district.index) ?? null,
  });
  /** A school outside a district, on its state's list. */
  const schoolListed = (school: SchoolEntry): ListedUnit => ({
    name: school.name,
    path: school.path,
    county: school.county,
    town: school.city,
    kind: school.kind === 'private' ? 'private' : 'public',
    posts: unitPosts(context, [school.index], -1),
  });

  // The country's answer, for the front page and /schools/, and each state's highest chance.
  const places: AnswerPlaces = {
    districtOf: (school) => records[school]?.district?.index ?? -1,
    stateOfSchool: (school) => records[school]?.state ?? null,
    stateOfDistrict: (district) => refs.get(district)?.state ?? null,
  };
  const chances = unitChances(context, places);
  /** A district's or a school's name and page, and what the answer calls its place. */
  const unitNamed = (unit: UnitChance['unit']): UnitFacts & { place: string; schools: number } => {
    const district = 'district' in unit ? refs.get(unit.district) : undefined;
    const school = 'school' in unit ? schools[unit.school] : undefined;
    const state = district?.state ?? school?.state ?? '';
    const stateName = STATE_NAMES.get(state) ?? state;
    const town = school?.city ?? null;
    return {
      name: district?.name ?? school?.name ?? '',
      path: district?.path ?? school?.path ?? '',
      town,
      place: town === null ? stateName : `${town}, ${stateName}`,
      schools: district?.schools ?? 1,
    };
  };
  const statesOn = new Set(records.map(({ state }) => state));
  const answer = builtAnswer(context, places, chances, statesOn, (key) => {
    const at = Number(key.slice(1));
    const {
      name,
      place,
      path,
      schools: of,
    } = unitNamed(key.startsWith('d') ? { district: at } : { school: at });
    return [name, place, path, of];
  });
  // Of the districts and schools still to decide: not of one with something posted for the day, for
  // at least half its schools.
  const decided = new Map<string, number>();
  /** The states with something posted, by day. */
  const postedIn = new Map<string, Set<string>>();
  for (const group of closingsAt(context) === null ? [] : (context.live.closings?.days ?? [])) {
    for (const school of decodedDay(group).schools) {
      const key = `${group.day} ${unitKey(school, places)}`;
      decided.set(key, (decided.get(key) ?? 0) + 1);
      const district = places.districtOf(school);
      const state = district < 0 ? places.stateOfSchool(school) : places.stateOfDistrict(district);
      if (state === null) continue;
      const inDay = postedIn.get(group.day);
      if (inDay === undefined) postedIn.set(group.day, new Set([state]));
      else inDay.add(state);
    }
  }
  const isDecided = ({ unit, day }: UnitChance): boolean => {
    const key = 'district' in unit ? `d${String(unit.district)}` : `s${String(unit.school)}`;
    return 2 * (decided.get(`${day} ${key}`) ?? 0) >= unitNamed(unit).schools;
  };
  const highest = new Map<string, UnitChance>();
  for (const each of chances ?? []) {
    if (isDecided(each)) continue;
    const known = highest.get(each.state);
    if (known === undefined || each.noSchool > known.noSchool) highest.set(each.state, each);
  }
  const highestIn = (
    code: string,
    inState: readonly DistrictEntry[],
  ): Pick<StateEntry, 'highest' | 'highestUntil'> => {
    const top = highest.get(code);
    if (top === undefined) {
      const wait = inState.find(({ chance }) => chance?.waits === true)?.chance;
      return { highest: wait?.lines[0] ?? null, highestUntil: wait?.until ?? null };
    }
    const { name, path } = unitNamed(top.unit);
    return {
      highest: { name, path, noSchool: top.noSchool, day: top.day },
      highestUntil: top.day,
    };
  };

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
      const inState = found.districts.sort(byName);
      const privates = found.schools.filter((school) => school.kind === 'private').sort(byName);
      const others = found.schools
        .filter((school) => school.kind !== 'private' && school.district === null)
        .sort(byName);
      const privateListed = privates.map(schoolListed);
      // Its own clock, which decides whether its school day is over: most of its schools'.
      const place: StatePlace = {
        timeZone: mostOf(
          found.schools.map((school) =>
            schoolZoneOf(context, school.index, records[school.index]?.district?.index ?? -1),
          ),
        ),
        counties: new Set(found.schools.flatMap(({ county }) => county ?? [])).size,
        countyOf: (school) => records[school]?.county ?? null,
      };
      const posted = statePosts(
        [...inState.map(districtListed), ...privateListed, ...others.map(schoolListed)].sort(
          byName,
        ),
        place,
        raw.builtAt,
      );
      const privatePosted = statePosts(privateListed, place, raw.builtAt);
      const named = (some: readonly { readonly path: string; readonly name: string }[]): unknown =>
        some.map(({ path, name }) => [path, name]);
      const example = askExampleIn(found.schools);
      return {
        code,
        name: STATE_NAMES.get(code) ?? code,
        path: statePath(code),
        districts: inState,
        privates,
        privatePath: privatePath(code),
        others,
        schools: found.schools.length,
        example,
        posted,
        privatePosted,
        ...highestIn(code, inState),
        modified: changes.see(`state ${code}`, statePath(code), {
          status: postedKey(posted),
          chance: null,
          facts: shortKey([
            named(others),
            inState.map(({ path, name, listTown }) => [path, name, listTown]),
            privates.length,
            example,
          ]),
        }),
        privateModified:
          privates.length === 0
            ? null
            : changes.see(`private ${code}`, privatePath(code), {
                status: postedKey(privatePosted),
                chance: null,
                facts: shortKey(named(privates)),
              }),
      };
    })
    .sort(byName);

  const counts = { schools: schools.length, states: states.length };
  const developers = raw.developers === true;
  const example = exampleOf(schools);
  const aboutModified = changes.see('about', ABOUT_PATH, {
    status: null,
    chance: null,
    facts: aboutKey(counts, example, developers),
  });

  raw.keep?.(changes.file(), changes.changed, changes.rewrite());

  /** The map's script for a page in `state`, or undefined where its pages send a person on. */
  const mapIn = (state: string): string | undefined =>
    oneAddress(state, raw.addresses) ? raw.map : undefined;
  const writeSchool = (school: SchoolEntry): void => {
    const map = mapIn(school.state);
    write(
      fileOf(school.path),
      schoolPage(school, {
        statePath: statePath(school.state),
        privatePath: privatePath(school.state),
        css,
        builtAt: raw.builtAt,
        ...(raw.live === undefined
          ? {}
          : {
              live: { script: raw.live, district: records[school.index]?.district?.index ?? -1 },
            }),
        ...(map === undefined ? {} : { map }),
      }),
    );
  };
  const schoolPages: SitemapPage[] = [];
  for (const school of schools) {
    writeSchool(school);
    schoolPages.push({ path: school.path, modified: school.modified });
  }
  const districtPages: SitemapPage[] = [];
  for (const district of districts) {
    write(
      fileOf(district.path),
      districtPage(district, statePath(district.state), css, mapIn(district.state)),
    );
    districtPages.push({ path: district.path, modified: district.modified });
  }
  const hubs: SitemapPage[] = [
    { path: '/', modified: null },
    { path: INDEX_PATH, modified: null },
    { path: SNOW_DAY_PATH, modified: null },
    { path: ABOUT_PATH, modified: aboutModified },
    // A build of its own writes that page, after this one, so its day is not known here.
    ...(developers ? [{ path: DEVELOPERS_PATH, modified: null }] : []),
  ];
  write(fileOf(ABOUT_PATH), aboutPage(counts, example, aboutModified, css, developers));
  // A district has its town only where its state has another of its name, as in the state's list.
  const listTowns = new Map(districts.map(({ path, listTown }) => [path, listTown]));
  const snowUnit = (unit: UnitChance['unit']): UnitFacts => {
    const { name, path, town } = unitNamed(unit);
    return { name, path, town: town ?? listTowns.get(path) ?? null };
  };

  write(
    fileOf(SNOW_DAY_PATH),
    snowDayPage(
      snowDayOf(
        {
          chances: chances ?? [],
          states:
            chances === null
              ? null
              : stateChances(chances, predictions?.days ?? [], statesOn, raw.builtAt),
          decided: isDecided,
          postedIn: (day) => postedIn.get(day) ?? new Set(),
          unit: snowUnit,
          state: (code) => ({ name: STATE_NAMES.get(code) ?? code, path: statePath(code) }),
        },
        chanceNow(answer.facts, raw.builtAt),
        chances === null ? null : parseInstant(predictions?.generated_at ?? ''),
        {
          at: raw.builtAt,
          today: format.localDay(raw.builtAt, INDEX_ZONE),
          closings: closingsAt(context) !== null,
        },
      ),
      css,
    ),
  );
  write(fileOf(INDEX_PATH), indexPage(states, schools.length, example, css, answer.input));
  write(NOW_FILE, `${JSON.stringify(answer.facts)}\n`);
  raw.front?.(frontAnswer(answer, raw.builtAt));
  // Each state's schools by the first letters of their names, one plain line a school.
  const byStateName = new Map<string, SchoolEntry[]>();
  for (const school of schools) {
    const list = byStateName.get(school.state);
    if (list === undefined) byStateName.set(school.state, [school]);
    else list.push(school);
  }
  const names = { files: 0, most: 0, bytes: 0 };
  let privateLists = 0;
  for (const state of states) {
    const own = (byStateName.get(state.code) ?? []).sort(byName);
    const lettered = { ...state, schools: own };
    write(fileOf(state.path), statePage(state, css, nameKeys(own), letterKeys(lettered)));
    hubs.push({ path: state.path, modified: state.modified });
    if (state.privates.length > 0) {
      write(fileOf(state.privatePath), privatePage(state, css));
      hubs.push({ path: state.privatePath, modified: state.privateModified });
      privateLists++;
    }
    const { posted, highest: chance } = state;
    const day = {
      read: posted === null ? null : { ...posted, days: answeredDays(posted) },
      // A state's own is null where no chances could be read: its schools' pages have none then.
      chance: chance === null || typeof chance === 'string' ? chance : lookupFormat.namesChance,
    };
    for (const found of [nameLists(own, day, write), letterLists(lettered, write)]) {
      names.files += found.files;
      names.bytes += found.bytes;
      names.most = Math.max(names.most, found.most);
    }
  }
  // Every school by its NCES id, with its status and chance as its page says them.
  const ids = idLists(schools, write);

  const sitemaps = [
    ...sitemapFiles('schools', schoolPages),
    ...sitemapFiles('districts', districtPages),
    ...sitemapFiles('hubs', hubs),
  ];
  for (const sitemap of sitemaps) write(sitemap.path, sitemap.text);
  write('sitemap.xml', sitemapIndex(sitemaps));
  write('robots.txt', openRobots());
  write('llms.txt', llmsText(schools.length, states.length));
  write('404.html', notFoundPage(css));
  write(NOT_FOUND_FINDER.slice(1), notFoundFinder(states));

  // Too large with everything in it: a deploy that never came would leave every page old, so the
  // part that is on 118,000 pages and on their districts' too goes from the schools' for this build.
  const own = [...schools, ...districts].filter(({ state }) => mapIn(state) !== undefined).length;
  const nearLeftOut = raw.over?.() === true && schools.some(({ near }) => near.length > 0);
  if (nearLeftOut) {
    for (const school of schools) {
      if (school.near.length > 0) writeSchool({ ...school, near: [] });
    }
  }

  return {
    schools: schools.length,
    districts: districts.length,
    states: states.length,
    privateLists,
    sitemaps: sitemaps.length,
    withStatus: schools.filter((school) => school.status !== null).length,
    withChance: schools.filter(({ chance }) => chance !== null && chance.waits !== true).length,
    withWait: schools.filter(({ chance }) => chance?.waits === true).length,
    withReason: schools.filter((school) => (school.chance?.reason ?? null) !== null).length,
    withPast: schools.filter((school) => school.past !== null).length,
    changed: changes.changed.length,
    dated: changes.dated,
    nameLists: names.files,
    nameListMost: names.most,
    nameListBytes: names.bytes,
    idFiles: ids.files,
    idFileMost: ids.most,
    idFileBytes: ids.bytes,
    idCopies: ids.copies,
    idCopyBytes: ids.copyBytes,
    nearLeftOut,
    oneAddress: own,
    sentOn: schools.length + districts.length - own,
  };
}

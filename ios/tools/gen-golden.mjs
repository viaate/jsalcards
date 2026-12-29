// gen-golden.mjs: the iPhone app's golden answers, made by running the site's own code.
//
//   node ios/tools/gen-golden.mjs            write the golden files
//   node ios/tools/gen-golden.mjs --check    write nothing; compare with what is committed
//
// It imports the site's modules (web/src) through node-hooks.mjs, runs each family's
// cases, and writes ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/golden/<family>.json,
// the app's list of time zone names, ios/SnowlightCore/Sources/SnowlightCore/Files/
// ZoneNames.swift, the land block of the map's limits (the site's bounds and land map, between
// two marked lines of Sources/SnowlightCore/Screens/MapView.swift, whose port around it is
// written by hand), and the rules version, Fixtures/rules-version.json (outside golden/). The
// Swift tests must give the same answers, character for character. The closings,
// predictions and season cases read the copies of the pipeline's synthetic files in
// Fixtures/site/ (sync-fixtures.mjs): run that first. The school panel's cases also read the
// picture tour's fixtures in Fixtures/tour/, which are the source from M1 on.
//
// The rules version is {"number", "sha256"}: the sha256 over every family's cases, family by
// family in name order, each as its name and then its case lines, one per line, as the
// golden files write them. Writing keeps the number while the sha256 is the same and raises
// it by one when it is not; the same commit sets RulesVersion.number in
// Sources/SnowlightCore/State/RulesVersion.swift to it (RulesVersionTests holds the two
// equal). --check writes nothing and fails on any difference in the sha256.
//
// Every answer comes from the site's code. This script never builds a sentence itself.
//
// A golden file is
//   {"family", "min_cases", "made_from": [{"path", "sha256"} for each site file loaded],
//    "cases": [one case per line]}
// written with sorted keys, ASCII only, a fixed order and no time stamp, so two runs give
// the same bytes on any machine and in any time zone.
//
// --check compares answers, not files: `family`, `min_cases` and `cases`. A site file whose
// bytes changed while every answer stayed the same (a comment, say) is printed as a note
// and fails nothing. The zone list and the land block are compared whole, and the rules
// version's sha256 is made again and compared.
//
// Exit codes:
//   0  everything matches (or, when writing, everything was written)
//   1  an answer differs from the committed golden files, or a family is below its minimum
//   2  the site's code could not be loaded or run
//   3  Node is older than 22.18, or the arguments are wrong
//   4  a site file that was loaded, or that a site file imports, lies outside what the
//      words watch covers (anywhere outside web/src and web/scripts/check-copy.mjs: under
//      web/, under pipeline/ or at the repository root), each judged by the real file it
//      is, through any symbolic link to a file or a folder
//
// Node's built-in modules only: it needs no `npm ci`.

// A site function that leaned on the machine's time zone must show up as a difference, so
// this never runs on a UTC clock. CI runs it under two odd zones.
if (process.env.TZ === undefined || process.env.TZ === '' || process.env.TZ === 'UTC') {
  process.env.TZ = 'America/St_Johns';
}

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXIT_DIFFERS = 1;
const EXIT_CANNOT_LOAD = 2;
const EXIT_USAGE = 3;
const EXIT_OUTSIDE_WATCH = 4;

const HERE = dirname(fileURLToPath(import.meta.url));
/** The repository's real path, through any symbolic link, as every site file is judged by its real path. */
const REPO = realpathSync(join(HERE, '..', '..'));
const FIXTURES = join(REPO, 'ios', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures');
const GOLDEN = join(FIXTURES, 'golden');
/** The copies of the pipeline's synthetic files (sync-fixtures.mjs): the files the Swift tests read. */
const SITE_FIXTURES = join(FIXTURES, 'site');
/** The app's list of time zone names (item 27), a Swift source written here and compared whole. */
const ZONE_NAMES = join(REPO, 'ios', 'SnowlightCore', 'Sources', 'SnowlightCore', 'Files', 'ZoneNames.swift');
/**
 * The port of the map's limits (M3 SPEC r6 2.5). Its block between LAND_BEGIN and LAND_END is
 * the site's US_BOUNDS (map/basemap/us-geo.ts) and US_LAND (map/basemap/us-reach.ts), written
 * here and compared whole; the rest of the file is the port, written by hand.
 */
const MAP_VIEW_SWIFT = join(REPO, 'ios', 'SnowlightCore', 'Sources', 'SnowlightCore', 'Screens', 'MapView.swift');
const LAND_BEGIN = '    // BEGIN: written by ios/tools/gen-golden.mjs. Generated: do not edit.';
const LAND_END = '    // END: written by ios/tools/gen-golden.mjs.';
/** The picture tour's fixtures (M1 5.1): whole files, each a school, its record and its two live files. */
const TOUR_FIXTURES = join(FIXTURES, 'tour');
/** The rules version (PLAN 5, lock 5): written beside the families, never inside golden/. */
const RULES_VERSION = join(FIXTURES, 'rules-version.json');
/** Where RulesVersion.number lives, named in the message when the number is raised. */
const RULES_VERSION_SWIFT = join(REPO, 'ios', 'SnowlightCore', 'Sources', 'SnowlightCore', 'State', 'RulesVersion.swift');

/**
 * What the words watch (.github/workflows/ios-words-watch.yml) covers. A site file loaded
 * from anywhere else could change without the watch running, so that is refused.
 */
const WATCHED_FOLDER = 'web/src/';
const WATCHED_FILES = ['web/scripts/check-copy.mjs'];

// Inputs ---------------------------------------------------------------------------------
//
// Everything in this part makes INPUTS only: instants, days, texts, mutated files. No answer
// is ever made here. Every answer in a golden file is what a site function returned.

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** A site function's answer, or the mark that it threw. Only RangeError is the site refusing. */
const THROWS = Object.freeze({ throws: true });
function answer(call) {
  try {
    return call();
  } catch (error) {
    if (error instanceof RangeError) return THROWS;
    throw error;
  }
}

/** A number as an input: JSON cannot hold NaN or the infinities, so those are written as text. */
function num(value) {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Infinity) return 'Infinity';
  if (value === -Infinity) return '-Infinity';
  return value;
}

/** An instant (a Date the site returned, or one given) as whole milliseconds; null stays null. */
function ms(date) {
  if (date === null) return null;
  return num(date.getTime());
}

/** A JSON copy, so a mutation never changes the fixture it starts from. */
function copyOf(value) {
  return JSON.parse(JSON.stringify(value));
}

/** The four text traps (TT), each applied to an otherwise good value. */
const TEXT_TRAPS = [
  ['full-width digits', (text) => text.replace(/[0-9]/g, (d) => String.fromCharCode(0xff10 + Number(d)))],
  ['Arabic-Indic digits', (text) => text.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)))],
  ['a trailing newline', (text) => `${text}\n`],
  ['a leading U+FEFF', (text) => `﻿${text}`],
];
const trapped = (text) => TEXT_TRAPS.map(([, trap]) => trap(text));

/** A small fixed pseudo-random sequence, so the larger sets are the same on every run. */
function sequence(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** The wall clock of an instant on a zone's clock, as that day and time counted in UTC. */
const wallFormats = new Map();
function wallMs(at, zone) {
  let formatter = wallFormats.get(zone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    wallFormats.set(zone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
}

/** The calendar day an instant falls on, on a zone's clock. */
function wallDay(at, zone) {
  return new Date(wallMs(at, zone)).toISOString().slice(0, 10);
}

/** The instant a day's minute strikes on a zone's clock (an input to the site, never an answer). */
function atLocal(day, minute, zone) {
  const target = Date.parse(`${day}T00:00:00Z`) + minute * MINUTE_MS;
  let at = target;
  for (let i = 0; i < 3; i += 1) at += target - wallMs(at, zone);
  return at;
}

function addDays(day, n) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Z8: the zones the time of day is said in. */
const Z8 = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'UTC',
];
/** Z10: the seven US zones, no zone, the unread zone and the unknown zone. */
const Z10 = [...Z8.slice(0, 7), null, '*', '?'];
/** The five viewer zones the stamps and the status lines are told in. */
const Z5 = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Pacific/Honolulu'];
/** ZX: the odd zone names. */
const ZX = [
  'america/chicago',
  'AMERICA/CHICAGO',
  'US/Central',
  'EST',
  'PST',
  'CDT',
  'EST5EDT',
  'GMT',
  'GMT+5',
  'GMT+0500',
  'UTC+5',
  '+05:00',
  '-0600',
  'Etc/GMT+5',
  'Etc/Unknown',
  'Z',
  'America/Kiev',
  'Europe/Kiev',
  'Europe/Kyiv',
  'America/Indianapolis',
  'America/Indiana/Indianapolis',
  'America/Louisville',
  'America/Kentucky/Louisville',
  ' America/Chicago',
  'America/Chicago ',
  'America/Chicago\n',
  '',
  'Mars/Olympus',
];
/** W3: three 72-hour windows, by their first instant. */
const W3 = ['2026-10-31T00:00:00Z', '2027-03-13T00:00:00Z', '2027-01-11T00:00:00Z'].map((text) => Date.parse(text));
const WINDOW_MS = 72 * HOUR_MS;

/** The long US spellings Node's list leaves out (it lists the short ones); the site's region table uses these. */
const LONG_US_ZONES = ['America/Indiana/Indianapolis', 'America/Kentucky/Louisville'];
/** How many names on the list have a region other than `other`: the size of the site's region table today. */
const REGIONED_ZONES = 28;

/**
 * The zone list (item 27): Node's own zone names, UTC and the long US spellings, each kept only
 * if the site's isTimeZone accepts it, so the list is never wider than the site.
 * @returns {string[]} sorted
 */
function zoneList(mapDay) {
  const candidates = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', ...LONG_US_ZONES]);
  const kept = [...candidates].filter((name) => mapDay.isTimeZone(name)).sort();
  // Written into a Swift source as plain literals: only letters, digits and _ + - /.
  const odd = kept.filter((name) => !/^[A-Za-z0-9_+\-/]+$/.test(name));
  if (odd.length > 0) throw new Stop(EXIT_CANNOT_LOAD, `zone names a Swift literal would not hold as written: ${odd.join(', ')}`);
  const regioned = kept.filter((name) => mapDay.regionOf(name) !== 'other');
  if (regioned.length !== REGIONED_ZONES) {
    throw new Stop(
      EXIT_CANNOT_LOAD,
      `the zone list has ${regioned.length} names with a region, not ${REGIONED_ZONES}: the site's region table changed (web/src/data/map-day.ts regionOf). Look at the list again (item 27) before changing REGIONED_ZONES`,
    );
  }
  return kept;
}

/** Whether the site accepted a zone name the app's list does not hold: there the app must refuse. */
function narrowerZone(zone, onList, mapDay) {
  return typeof zone === 'string' && zone !== '*' && zone !== '?' && !onList.has(zone) && mapDay.isTimeZone(zone);
}

/** A fixture copy (Fixtures/site/...), read as JSON. */
function fixture(path) {
  const file = join(SITE_FIXTURES, ...path.split('/'));
  if (!existsSync(file)) {
    throw new Stop(EXIT_USAGE, `the fixture copy site/${path} is missing: copy the fixtures first (node ios/tools/sync-fixtures.mjs)`);
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** A tour fixture (Fixtures/tour/<name>.json), read as JSON. */
function tourFixture(name) {
  const file = join(TOUR_FIXTURES, `${name}.json`);
  if (!existsSync(file)) {
    throw new Stop(EXIT_USAGE, `the tour fixture tour/${name}.json is missing`);
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Applies one change to a copy of a file: `path` is a list of keys and positions, and the
 * value is set there (or the key is removed, for REMOVE).
 */
const REMOVE = Symbol('remove');
function changed(base, path, value) {
  const copy = copyOf(base);
  let here = copy;
  for (const key of path.slice(0, -1)) here = here[key];
  const last = path[path.length - 1];
  if (value === REMOVE) {
    if (Array.isArray(here)) here.splice(last, 1);
    else delete here[last];
  } else {
    here[last] = value;
  }
  return copy;
}

/** A file made by a function of a copy (for changes that are not one key's value). */
function made(base, change) {
  const copy = copyOf(base);
  change(copy);
  return copy;
}

// The search families' inputs (lane PICK, R36) ---------------------------------------------
//
// Every school, district, town and ZIP code here is invented.

/** A record as the index's builder reads it. */
function searchRecord(kind, id, name, sub, state, lat, lon, weight, shown) {
  const record = { kind, id, name, sub, state, lat, lon, weight };
  return shown === undefined ? record : { ...record, shown };
}

/** The made-up index: towns, ZIP codes, districts and schools, with the forms names come in. */
const SEARCH_RECORDS = [
  searchRecord('city', '9000001', 'Wrenwood', 'Pennsylvania', 'PA', 40.5, -76.5, 60000),
  searchRecord('city', '9000002', 'Wrenwood', 'Ohio', 'OH', 40.1, -82.5, 900),
  searchRecord('city', '9000003', 'Wrenwood Falls', 'Minnesota', 'MN', 45.1, -94.2, 210000),
  searchRecord('city', '9000004', 'Old Foxmere', 'Connecticut', 'CT', 41.4, -71.9, 3600),
  searchRecord('city', '9000005', 'Foxmere', 'New York', 'NY', 42.9, -77.2, 12000),
  searchRecord('city', '9000006', 'Tarnby', 'Missouri', 'MO', 39.1, -94.5, 480000),
  searchRecord('city', '9000007', 'Tarnby', 'Kansas', 'KS', 39.1, -94.7, 150000),
  searchRecord('city', '9000008', 'Cañada Brack', 'New Mexico', 'NM', 36.5, -104.9, 800),
  searchRecord('city', '9000009', 'Saint Hollin', 'Minnesota', 'MN', 44.9, -93.1, 300000),
  searchRecord('city', '9000010', 'Penn Tarn', 'Pennsylvania', 'PA', 40.8, -77.9, 4100),
  searchRecord('zip', '00001', '00001', 'Tarnby, MO', 'MO', 39.05, -94.6, 21000),
  searchRecord('zip', '00002', '00002', 'Wrenwood, PA', 'PA', 40.51, -76.52, 30000),
  searchRecord('zip', '00012', '00012', 'Foxmere, NY', 'NY', 42.91, -77.21, 9000),
  searchRecord('district', '4200000', 'Wrenwood SD', 'Wrenwood, PA', 'PA', 40.5, -76.51, 11000),
  searchRecord('district', '4200001', 'WRENWOOD TWP SD', 'Penn Tarn, PA', 'PA', 40.79, -77.8, 900),
  searchRecord('district', '3900000', 'Quillmarsh Pub Sch', 'Wrenwood, OH', 'OH', 40.12, -82.51, 1500, 'Quillmarsh Public Schools'),
  searchRecord('district', '2900000', 'Tarnby School District 12', 'Tarnby, MO', 'MO', 39.1, -94.55, 14000),
  searchRecord('school', '420000000101', 'Wrenwood High School', 'Wrenwood, PA', 'PA', 40.49, -76.5, 1700),
  searchRecord('school', '420000000102', 'WRENWOOD EL SCH', 'Wrenwood, PA', 'PA', 40.5, -76.49, 420),
  searchRecord('school', '420000000103', 'The Wrenwood Hill School - Foxmere Campus', 'Wrenwood, PA', 'PA', 40.52, -76.53, 240),
  searchRecord('school', '420000000104', 'Franklin Academy Wrenwood Pines', 'Penn Tarn, PA', 'PA', 40.81, -77.9, 610),
  searchRecord('school', '420000100105', 'Penn Tarn Jr/Sr HS', 'Penn Tarn, PA', 'PA', 40.82, -77.91, 800),
  searchRecord('school', '390000000201', 'Wrenwood HS', 'Wrenwood, OH', 'OH', 40.1, -82.49, 310),
  searchRecord('school', '390000000202', 'QUILLMARSH EL', 'Wrenwood, OH', 'OH', 40.13, -82.52, 280),
  searchRecord('school', '390000000203', 'Quillmarsh Middle School', 'Wrenwood, OH', 'OH', 40.13, -82.51, 330),
  searchRecord('school', '360000000301', 'PS 12 Tarn and Hollin', 'Foxmere, NY', 'NY', 42.9, -77.2, 500),
  searchRecord('school', '360000000302', 'Foxmere County Public Schools Virtual School K-12', 'Foxmere, NY', 'NY', 42.95, -77.3, 2600),
  searchRecord('school', '360000000303', 'P.S. 121', 'Foxmere, NY', 'NY', 42.89, -77.25, 700),
  searchRecord('school', '360000000304', 'FOXMERE & BRACK MS', 'Foxmere, NY', 'NY', 42.92, -77.22, 640),
  searchRecord('school', '290000000401', 'Tarnby Central High', 'Tarnby, MO', 'MO', 39.12, -94.52, 1900),
  searchRecord('school', '290000000402', 'Brackenfell Elementary', 'Tarnby, MO', 'MO', 39.0, -94.45, 520),
  searchRecord('school', '290000000403', 'BRACKENFELL MIDDLE', 'Tarnby, MO', 'MO', 39.01, -94.46, 560),
  searchRecord('school', '290000000404', 'Brackenfell East Elementary', 'Tarnby, MO', 'MO', 39.02, -94.47, 480),
  searchRecord('school', '200000000501', 'Brackenfell Elem', 'Tarnby, KS', 'KS', 39.08, -94.75, 390),
  searchRecord('school', '200000000502', 'Hollin Voc Tech Ctr', 'Tarnby, KS', 'KS', 39.07, -94.74, 150),
  searchRecord('school', 'A1000001', 'St. Anne Catholic School', 'Tarnby, KS', 'KS', 39.05, -94.71, 330),
  searchRecord('school', 'A1000002', 'ST ANN SCHOOL', 'Prairie Hollin, KS', 'KS', 39.0, -94.63, 290),
  searchRecord('school', 'A1000003', "St. Anne's Academy", 'Foxmere, NY', 'NY', 42.88, -77.19, 120),
  searchRecord('school', 'A1000004', 'Elementary School', 'Saint Hollin, MN', 'MN', 44.95, -93.12, 210, 'Citizens of the Tarn Charter - Elementary School'),
  searchRecord('school', 'A1000005', "O'Hollin Montessori", 'Saint Hollin, MN', 'MN', 44.91, -93.08, 60),
  searchRecord('school', '270000000601', 'Escuela Peñasco de la Cañada', 'Cañada Brack, NM', 'NM', 36.51, -104.91, 95),
  searchRecord('school', '270000000602', 'SAINT HOLLIN SR HIGH', 'Saint Hollin, MN', 'MN', 44.93, -93.11, 1500),
  searchRecord('school', '270000000603', 'Wrenwood Falls Area Learning Center', 'Wrenwood Falls, MN', 'MN', 45.11, -94.21, 200),
  searchRecord('school', '270000000604', 'Beth El Day School', 'Saint Hollin, MN', 'MN', 44.94, -93.17, 180),
  searchRecord('school', '270000000605', 'Hollin Middle  School', 'Saint Hollin, MN', 'MN', 44.96, -93.18, 700),
  searchRecord('school', '270000000606', 'Hollin Middle School', 'Saint Hollin, MN', 'MN', 44.961, -93.181, 700),
];

/** The build's fix for the one school named only by its level (tools/school-names.ts NameFix). */
const SEARCH_FIXES = { schools: { A1000004: { district: 'Citizens of the Tarn Charter' } }, districts: {} };

/** What is typed: [text, limit, [lat, lon, km]]; 16 results a group and no place where not said. */
const SEARCH_TEXTS = [
  [''], ['   '], ['!?'], ['w'], ['wr'], ['wren'], ['wrenwood'], ['Wrenwood', 1], ['wrenwood', 5, [40.1, -82.5, 40]], ['wrenwood', 5, [45.1, -94.2, 60]],
  ['wrenwood '], ['wrenwood h'], ['wrenwood hi'], ['wrenwood high'], ['wrenwood high school'], ['WRENWOOD HS'], ['wrenwood hs oh'], ['wrenwood, ohio'], ['wrenwood oh'],
  ['wrenwood pa'], ['wrenwood penn'], ['wrenwood pennsylvania'], ['wrenwood pensylvania'], ['wrenwod'], ['wernwood'], ['wrenwodo high'], ['wrnwood'], ['wrenwood elementary'], ['wrenwood el'],
  ['wrenwood hill'], ['the wrenwood'], ['the wrenwood hill'], ['foxmere campus'], ['franklin wrenwood'], ['wrenwood franklin'], ['wrenwood falls'], ['wrenwood f'],
  ['ps 12'], ['ps12'], ['p.s. 12'], ['PS 121'], ['12'], ['121'], ['public school 12'], ['k-12'],
  ['foxmere'], ['old foxmere'], ['old fox'], ['old foxmere ct'], ['foxmere ny'], ['foxmere new york'], ['foxmere & brack'], ['foxmere and brack middle school'], ['foxmere county'],
  ['tarnby'], ['tarnby mo'], ['tarnby ks'], ['tarnby, kansas'], ['tarnby central'], ['tarnby central high'], ['central tarnby'], ['tarnby school district 12'], ['brackenfell'], ['brackenfell elem'],
  ['brackenfell elementary school'], ['brackenfel elementry'], ['brackenfell tarnby'], ['brackenfell elementary tarnby ks'], ['brackenfell middle in tarnby'], ['brackenfell ks'], ['brackenfell quillmarsh'],
  ['st ann'], ['st anne'], ['saint anne'], ['st annes'], ["st anne's"], ['st annes catholic school tarnby'], ['st ann school tarnby ks'], ['st ann 00001'], ['st annes near tarnby'], ['saint anne foxmere'], ['st anne quillmarsh'],
  ['st'], ['saint'], ['st hollin'], ['saint hollin'], ['saint hollin mn'], ['sr high'], ['senior high'], ['jr sr hs'], ['penn tarn'], ['penn tarn junior senior high school'],
  ['0'], ['00'], ['00001'], ['00001-1234'], ['00012'], ['00002 wrenwood'], ['wrenwood 00002'], ['99999'],
  ['pennsylvania'], ['minnesota'], ['new york'], ['pa'], ['mn'], ['minne'], ['kansas'], ['missuri'],
  ['escuela'], ['penasco'], ['Peñasco'], ['canada brack'], ['Cañada'], ['CAÑADA BRACK'], ['ohollin'], ["o'hollin"], ['O’Hollin montessori'],
  ['citizens of the tarn'], ['citizens tarn elementary'], ['elementary school'], ['quillmarsh public schools'], ['quillmarsh pub sch'], ['quillmarsh el'], ['quillmarsh elementary'], ['quilmarsh'],
  ['beth el'], ['beth elementary'], ['hollin middle'], ['hollin voc tech'], ['hollin vocational'], ['hollin technology center'], ['hollin'], ['hollin', 50], ['hollin', 2], ['s', 50], ['school', 3], ['high', 50],
  // Read again without the word before the town, then without "school" (engine.ts looser).
  ['quillmarsh middle in prairie hollin'], ['st ann school in prairie hollin'], ['st ann school At prairie hollin ks'], ['tarnby central high school'], ['tarnby central high school in tarnby'], ['brackenfell middle schools near tarnby, mo'], ['wrenwood sd school'], ['old foxmere in zzzz'],
  ['schools near me'], ['High School Near Me'], ['wrenwood high school near me'], ['wrenwood high school in me'], ['school in tarnby'], ['in tarnby'],
  ['wrenwood high school wrenwood high school one two three four'], ['zzzz'], ['wrenwood zzzz'], ['zzzz wrenwood'], ['a b c d e f g h i j'], ['e'], ['éa'], ['ﬁne'], ['½'], ['名'],
];

/** Words the site always spells out (names.ts ALWAYS), as inputs. */
const NAME_ALWAYS = ('SCH SCHL SCHS SCHLS ELEM ACAD CTR CNTR CHTR INTRMD LRNG HTS HGTS TWP VOC EDUC EDU DIST DST PGM PRG PRGM PROG ALT COOP INTL ENGR UNIV HOSP MTN INST LRN LRNING DEPT DIAG CNTY CHRTR ACD ACDY KDGN KDG ' +
  'INTERMED INTERM RECEP RECEPT CONG TRMNT TRTMT REGNL REGL RGNL COMMUN BLDG CMPS EXCEP SPECL JUV JVNL FACIL MDLE JRSR CENTR LDRSHP SCI SCIS DEV ENV HMN EGNG APPL ACADS CHRTRS CHRT SRVS SRVCS SPCL BLND IMPRD CLTRL ' +
  'CNTRL FRACTNL HNTNGTN TWNSHP HGHT HBR JNT NTH CMP SYS PRIV VIRT PRGS STDY LK').split(' ');
/** Words the site spells out only beside some others, or reads by their place, as inputs. */
const NAME_KEYS = ('EL ES HS MS JHS JH SHS JSHS CS PCS INT PRI PUB COM COMM CO SD MT BLVD RD CTY ALTER JR SR HI FT WM CONS AVE REG ED SP SPEC SERV PERF MID SEC CORR DET SEV CENT AC ACA ACADE ELE SCHO SCHOO SC KIND FAC TREAT ' +
  'GR COL SOC JUST IND VIS PROF PT MO PA').split(' ');
/** The words beside them, as inputs. */
const NAME_CONTEXTS = ('SCH SCHL School SCHS Schools Elem ELEMENTARY Middle HIGH Hi HS JH MS Primary Grade SD DIST ISD H HSD EL D SR Senior JR Junior Comm COM Community County CO Sp Special ALT Adult Career Voc General CTR CENTER Prog ' +
  'Program COOP Services ED Education AND A B SCI Academy Charter Magnet C Inst Correctional Learning View VALLEY Beth PREP Treat FAC Juvenile Arts Art DISABLED Ninth KING PUB Just SOC STDY Study IMPRD Dev 12 9th Arbor').split(' ');
/** Names of odd forms: [written, state, district]. */
const NAME_ODD = [
  ['THE TARN HILL SCHOOL - HOLLIN CAMPUS'], ['TARN OF THE HOLLIN AND BRACK'], ['MCTARN MIDDLE'], ['MCT HIGH'], ["O'TARN ACADEMY"], ["TARN'S PLACE"], ["INT'L TARN"], ['TARN’S'], ['JOHN H TARN'], ['TARN II'], ['TARN XXXIX HS'], ['TARN XXXX'], ['TARN VIII'],
  ['KIPP TARN'], ['TARN STEM ACADEMY'], ['TARN CISD'], ['WCJJAEP TARN'], ['ABCDEISD'], ['TARN 21ST CENTURY'], ['63RD STREET'], ['1ST TARN'], ['PS 15'], ['Ps 15 Tarn'], ['MS 45'], ['JHS 22'], ['TARN HS 9'], ['TARN H S'], ['TARN H.S.'], ['TARN H.S. OF HOLLIN'], ['H S TARN'], ['TARN H  S'],
  ['TARN EL'], ['TARN EL/MS'], ['TARN EL - HOLLIN'], ['EL TARN'], ['BETH EL'], ['TARN EL.'], ['TARN SCH.OF ART'], ['TARN  EL   SCH'], ['WESTERN MO TARN CENTER', 'MO'], ['MO TARN FOR THE BLIND', 'MO'], ['MO-TARN', 'MO'], ['WESTERN PA TARN', 'PA'], ['TARN IN INDIANA', 'IN'], ['CO TARN', 'CO'], ['TARN CO-OP', 'CO'], ['TARN CO/HOLLIN'],
  ['SHAW TARN PUB SCH', 'KS', true], ['Tarn Pub Schs', 'IL', true], ['Tarn Pub Sch', 'KS', false], ['TARN SD 12', 'SD', true], ['TARN SD 12', 'IL', true], ['TARN-HOLLIN COMM ARTS'], ['Tarn.com'], ['TARN J-SHS'], ['TARN (EL)'], ['TARN AC (90334)'],
  ['Jr High Tarn'], ['Tarn Jr/Sr HS'], ['Martin Tarn King Jr High'], ['Escuela de la Cañada'], ['ESCUELA DE LA CAÑADA'], ['ÉCOLE TARN'], ['tarn lower'], ['Tarn'], [''], [' '], ['  TARN  '], ['TARN 12'], ['12'], ['Gr Tarn Voc'], ['GR 9-12 TARN'], ['Ninth Gr Ctr'], ['TARN MT'], ['Mt Tarn'], ['MT. TARN'], ['MT 12'],
  ['TARN ACAD FOR SCI & TECH'], ['A TARN'], ['THE'], ['OF TARN'], ['TARN NY'], ['ST TARN'], ['DR TARN'], ['TARN LLC'], ['FT. HOLLIN'], ['WM TARN ELEM'], ['TARN INT'], ["TARN INT'L"],
];

// The families -----------------------------------------------------------------------------
//
// Each case is one line: an array whose first entries are the inputs and whose last entries
// are the site's answers, in the order the family's comment gives. Where a family holds more
// than one kind of case, the first entry names the kind. Instants are whole milliseconds since
// 1970 (UTC); days are YYYY-MM-DD; {"throws": true} is the site refusing (a RangeError), apart
// from null, the site saying nothing. A number input JSON cannot hold is the text "NaN",
// "Infinity" or "-Infinity".

/** The closings rows a file holds for a school on a day, as rowOn gives them. */
function rowCase(row) {
  if (row === null) return null;
  return [row.status, row.reason, ms(row.announcedAt), row.shiftMinutes, row.clockMinute, row.manual, [...row.details]];
}

/** The 22 detail codes of the closings file's details column (the site's DETAIL_COUNT). */
const DETAIL_CODES = 22;

/**
 * The pipeline's synthetic school directory (pipeline/tests/schemas/examples/
 * synthetic-school-directory.json), its ids and names as written there: made-up schools and
 * districts, the inputs of the shown-name cases.
 */
const SYNTHETIC_DIRECTORY = Object.freeze({
  ids: ['000000000001', '000000000002', '000000000003', '000000000004', '0000000A', '0000000B'],
  names: [
    'Synthetic Elementary School A',
    'Synthetic Middle School B',
    'Synthetic High School C',
    'Synthetic Academy D',
    'Synthetic Private School E',
    'Synthetic Private School F',
  ],
  districts: { ids: ['0000001', '0000002'], names: ['Synthetic District One', 'Synthetic District Two'] },
});

/**
 * A predictions file the chance families read, as the golden file names it: a copy by its path
 * under Fixtures/site/, or another file of the family (`base`) with each change, [keys and
 * positions, value], made to a copy of it. Changes, not whole files: the examples file is
 * 6,650 bytes, and a family holds several of it.
 */
function withChanges(base, changes) {
  let file = base;
  for (const [path, value] of changes) file = changed(file, path, value);
  return file;
}

/** The directory of the tour fixtures, and of the pipeline's examples predictions file. */
const TOUR_DIRECTORY = Object.freeze({ generated_on: '2026-09-24', schools: 6, districts: 2 });

/**
 * Every distinct answer of a family once, by its index: a case names its answer by that
 * index, so a family of many cases and few answers stays small.
 */
function answerTable() {
  const answers = new Map();
  return {
    index(shown) {
      const text = JSON.stringify(shown);
      if (!answers.has(text)) answers.set(text, { index: answers.size, shown });
      return answers.get(text).index;
    },
    lines() {
      return [...answers.values()].map(({ index, shown }) => ['answer', index, shown]);
    },
    get size() {
      return answers.size;
    },
  };
}

/** The rows of a why in plain words, each [key, number, points, title, text, parts, holds], a part [label, number]. */
function whyRows(why) {
  return why.rows.map((row) => [row.key, row.number, row.points, row.title, row.text, row.parts?.map((part) => [part.label, part.number]) ?? [], row.holds === true]);
}

/**
 * A piece of the site restated here: lines the generator runs as the site runs them, because
 * they sit inside a function that reads the network and the page (school.ts watchSchool) and
 * cannot be called in plain Node. The lines, as written, must still be in the site's file once,
 * or the restatement is stale and the family stops (exit 1: restate them again); their place
 * and sha256 are printed on every run, so a change of them is seen.
 */
function restated(file, name, text) {
  const site = readFileSync(join(REPO, ...file.split('/')), 'utf8');
  const at = site.indexOf(text);
  if (at < 0 || site.indexOf(text, at + 1) >= 0) {
    throw new Stop(EXIT_DIFFERS, `${file}: the lines of ${name} that gen-golden.mjs restates are not there once, as written: restate them again`);
  }
  const from = site.slice(0, at).split('\n').length;
  const to = from + text.split('\n').length - 1;
  say(`restated: ${name}, ${file}:${from}-${to}, sha256 ${createHash('sha256').update(text).digest('hex')}`);
}

/**
 * The lines of school.ts watchSchool's show() that school-chance restates, exactly as the site
 * writes them: which chances it reads, the outlook, the school's zone, its status, the zones of the
 * schools nearby, its view and the panel's next turn.
 */
const WATCH_SCHOOL = 'web/src/app/school.ts';
const WATCH_PART = `    if (part !== null && !partInUse(part, live.predictions)) part = null;
    const predictions = part ?? live.predictions;`;
const WATCH_OUTLOOK = `    const outlook =
      record === null
        ? null
        : schoolOutlook({
            district: record.district?.index ?? null,
            school: record.district === null ? record.index : null,
            directory: record.directory,
            shipped: files.has(PUBLISHED_PATHS.predictions),
            predictions: unheard(live, reader) ? null : predictions,
            now: at,
          });`;
const WATCH_ZONE = `    const told: ToldZones =
      record === null ? null : toldZones(files, record.directory, predictions);
    let zone: string | null = null;
    if (record !== null) {
      zone =
        told === undefined
          ? unreadZoneOf(record.state)
          : told === null
            ? null
            : zoneOf(told, record.index, record.district?.index ?? -1);
    }`;
const WATCH_STATUS = `    const status =
      record === null
        ? NO_STATUS
        : schoolStatus({
            school: record.index,
            directory: record.directory,
            closings: live.closings,
            covered: live.covered,
            now: at,
            timeZone: zone,
          });`;
const WATCH_NEARBY = `    const whole = record === null || part === null ? told : toldZones(files, record.directory);
    const nearbyZones: NearbyZones =
      whole === undefined && part !== null
        ? { told, districtOf: null }
        : { told: whole, districtOf };`;
const WATCH_VIEW = `    const view = schoolView({
      id,
      hint: hint ?? (record === null ? null : hintOf(id, record)),
      // Until its day has been read, its name alone: the rest of the record with no day beside it
      // would read as nothing posted.
      record: settled ? record : null,
      settled,
      status,
      outlook,
      steps,
      zone,
      closings: live.closings,
      nearbyZones,
      names,
      now: at,
      timeZone: timeZone(),
      replay,
      season,
      habits,
    });`;
const WATCH_TURN = `      const lights = nearbyTurn(record, zone, nearbyZones, at);
      turn.set(earlier(nextTurn(outlook, latestZone(record.state), at), lights), at);`;

/** Holds the lines of watchSchool's show() that watchedPanel restates to the site's file. */
function restatedWatch() {
  for (const [name, text] of [['the chances read', WATCH_PART], ['the outlook', WATCH_OUTLOOK], ["the school's zone", WATCH_ZONE], ['the status', WATCH_STATUS], ["the nearby schools' zones", WATCH_NEARBY], ['the view', WATCH_VIEW], ['the next turn', WATCH_TURN]]) {
    restated(WATCH_SCHOOL, `watchSchool, ${name}`, text);
  }
}

/** The modules watchedPanel runs. */
const WATCH_MODULES = ['app/school.ts', 'app/chance.ts', 'data/live.ts', 'data/school-day.ts', 'data/map-day.ts', 'data/closings.ts', 'data/season.ts', 'data/details.ts'];

/**
 * The school panel at a moment as watchSchool shows it (its show(), restated: restatedWatch
 * holds the lines), for a build that ships the predictions file (the app always reads it), with
 * no directory read (no names: no neighbour's reason, LR-18) and settled: a tour fixture's
 * closings and season, a predictions file (null for none read), a details row and its school's
 * position. The app reads whole files alone, so no part of one (`part` is null), and the closings
 * file has answered here (`unheard` is false: with none the site gives no chance). The files are read by the site's own readers; `closings` is null where it refuses.
 */
function watchedPanel(site, { closings: rawClosings, season: rawSeason, predictions: rawPredictions, row, school, now, viewer, habits = false, names = null }) {
  const { schoolView, schoolLines, nearbyTurn, earlier, habitsRoot } = site['app/school.ts'];
  const { nextTurn, latestZone } = site['app/chance.ts'];
  const { toldZones } = site['data/live.ts'];
  const { schoolOutlook, schoolStatus } = site['data/school-day.ts'];
  const { unreadZoneOf, zoneOf, parsePredictions } = site['data/map-day.ts'];
  const { parseClosings } = site['data/closings.ts'];
  const { parseSeason } = site['data/season.ts'];
  const { recordOf } = site['data/details.ts'];
  // A build's files, as watchSchool asks them: this one ships the predictions file. A fresh
  // object, so no zones are held for it (live.ts zonesHeld) and no reader of its own.
  const files = { has: () => true };
  const closings = parseClosings(copyOf(rawClosings));
  if (closings === null) return { closings };
  const season = rawSeason === null ? null : parseSeason(copyOf(rawSeason));
  const file = rawPredictions === null ? null : parsePredictions(copyOf(rawPredictions));
  const record = recordOf(row, school, closings.directory);
  const at = new Date(now);
  // watchSchool's show(), restated (WATCH_PART, WATCH_OUTLOOK, WATCH_ZONE, WATCH_STATUS,
  // WATCH_NEARBY, WATCH_VIEW).
  const outlook = schoolOutlook({
    district: record.district?.index ?? null,
    school: record.district === null ? record.index : null,
    directory: record.directory,
    shipped: files.has(),
    predictions: file,
    now: at,
  });
  const told = toldZones(files, record.directory, file);
  const zone =
    told === undefined ? unreadZoneOf(record.state) : told === null ? null : zoneOf(told, record.index, record.district?.index ?? -1);
  const status = schoolStatus({ school: record.index, directory: record.directory, closings, covered: null, now: at, timeZone: zone });
  const view = schoolView({
    id: record.id,
    hint: null,
    record,
    settled: true,
    status,
    outlook,
    steps: null,
    zone,
    closings,
    nearbyZones: { told, districtOf: null },
    names,
    now: at,
    timeZone: viewer,
    replay: null,
    season,
    // The block on how easily it closes is asked for by the family habits alone.
    habits: habits ? habitsRoot({ url: () => 'https://snowlightmap.com/data/predictions/latest.json' }, file) : null,
  });
  // The panel's next turn (WATCH_TURN).
  const lights = nearbyTurn(record, zone, { told, districtOf: null }, at);
  const turn = earlier(nextTurn(outlook, latestZone(record.state), at), lights);
  const { decided } = schoolLines({
    id: record.id,
    status,
    outlook,
    zone,
    closings,
    names: null,
    now: at,
    timeZone: viewer,
    replay: null,
    district: record.district?.index ?? null,
    state: record.state,
  });
  return { closings, record, zone, view, turn, decided };
}

/**
 * How big the app draws a school's light and its dot by the map's zoom, [zoom, radius] in points,
 * straight between two (SnowlightCore's MapMarks, which export-style.mjs holds to the drawn styles
 * and MapTapTests to these), and the zoom the dots are drawn from.
 */
const TAP_LIGHT = [[2, 0.9], [4, 1.5], [6, 2.6], [8, 4.7], [9, 5.625], [12, 8.2], [16, 10.2]];
const TAP_DOT = [[9, 1.7], [10, 2.4], [11, 2.7], [12, 2.9], [13, 3.1], [15, 4.5], [17, 6]];
/** The map-tap family's windows: [width, height, top, leading, bottom, trailing], the last the open iPhone Duo's behind a panel. */
const TAP_WINDOWS = [
  [402, 874, 62, 0, 83, 0],
  [466, 678, 0, 0, 34, 84],
  [951, 669, 24, 408, 0, 84],
];
/** Its zooms: the country, a region, where the dots begin, a metro, a town, and the last levels before the closest (16). */
const TAP_ZOOMS = [2.29, 5, 8.9, 9, 10.4, 12.5, 14.6, 15.4, 15.6, 16];
/**
 * What is round the finger, a line a scene: each school is [dx, dy] from the finger in points at the
 * tap's zoom, then the status of its light (the closings file's code, 0 to 3), or null for a school
 * with a dot alone.
 */
const TAP_SCENES = [
  [[200, 0, 0]],
  [[3, -4, 1]],
  [[-12, 5, 0], [60, 0, 0]],
  [[0, 0, 2], [13, 0, 0]],
  [[9, 0, 0], [-10, 2, 1]],
  [[5, 0, 1], [-5, 0, 0], [0, 6, 3]],
  [[6, 0, 3], [6, 0, 0], [6, 0, 1]],
  [[0, 0, 1], [0, 0, 0]],
  [[2, 2, null]],
  [[12, 0, null], [-9, 0, 0]],
  [[7, 7, null], [-8, 3, null], [3, -14, null]],
  [[0.5, 0, null], [15, 0, null]],
  [[4, 0, 0], [4, 0, null]],
  [[4, 0, 0], [4, 0, null], [-11, 0, 2]],
  [[1, 0, 0], [0, 0.4, 1]],
  [[16, 0, 0], [-16, 0, 0], [0, 16, 0], [0, -16, 0]],
];
/** Where the finger is, [lon, lat], scene by scene in turn: inland, on a coast, by a border. */
const TAP_SPOTS = [
  [-98.5, 39.5],
  [-74, 40.7],
  [-99.2, 26.6],
];

/** The map-view family's rounding (see the family): degrees and zooms to 1e-7, world units to 1e-10. */
const MAP_VIEW_DEGREES = 1e7;
const MAP_VIEW_WORLD = 1e10;
/** The map-view family's four zooms: below every window's widest, two between, and past the deepest (16). */
const MAP_VIEW_ZOOMS = [1, 3, 7, 17];
/**
 * Its twenty centers, [lon, lat]: eight on land (inland, on coasts, a lake shore, the Rio
 * Grande), four over water inside the bounds (the Atlantic, the Pacific, the Gulf, Lake
 * Michigan), three off the US inside CENTER_BOUNDS (Canada, Mexico, its north-east corner),
 * and five outside CENTER_BOUNDS.
 */
const MAP_VIEW_CENTERS = [
  [-98.5, 39.5],
  [-74, 40.7],
  [-122.3, 47.6],
  [-80.2, 25.8],
  [-87.6, 41.9],
  [-69.3, 43.9],
  [-99.2, 26.4],
  [-111.9, 40.8],
  [-70, 35],
  [-126, 40],
  [-90, 26],
  [-86.5, 44.5],
  [-100, 51],
  [-105, 23],
  [-64, 47],
  [-140, 30],
  [-50, 40],
  [-100, 60],
  [-100, 10],
  [-180, 85],
];
/** Three views no camera can be: no zoom, no latitude, an infinite longitude. */
const MAP_VIEW_ODD = [
  { zoom: NaN, lon: -98.5, lat: 39.5 },
  { zoom: 7, lon: -98.5, lat: NaN },
  { zoom: 7, lon: Infinity, lat: 39.5 },
];
/** Its places a map opens near: six on land or within a quarter degree of it, three farther off (NEARBY_SLACK). */
const MAP_VIEW_NEAR = [
  [-98.5, 39.5],
  [-74, 40.7],
  [-124.9, 48.2],
  [-80.2, 25.8],
  [-81.8, 24.6],
  [-69.9, 41.3],
  [-150, 61.25],
  [-157.9, 21.3],
  [-66.1, 18.4],
];
/** The windows the app lays a map out in (ios/tools/map-windows.json, M3 SPEC r6 2.2), in its order. */
const MAP_WINDOWS = join(REPO, 'ios', 'tools', 'map-windows.json');
function mapWindows() {
  const rows = JSON.parse(readFileSync(MAP_WINDOWS, 'utf8'));
  const fields = ['width', 'height', 'top', 'leading', 'bottom', 'trailing'];
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every((row) => typeof row === 'object' && row !== null && fields.every((field) => Number.isFinite(row[field])))) {
    throw new Stop(EXIT_USAGE, `${repoPath(MAP_WINDOWS)} is not a list of windows, each with a width, height, top, leading, bottom and trailing in points`);
  }
  return rows;
}

/**
 * The map-glow family's zooms, from under the whole country's on a phone to past the last street zoom: on every stop of the
 * site's curves and between them. Its windows, [width, height, pixels a point]: a phone, an open Duo, an iPad on its side, whose light is
 * gathered on fewer pixels a point, and one with a single pixel a point. Its grays: the app's state lines' by night, and none told.
 */
const MAP_GLOW_ZOOMS = [1.9, 2.3, 3, 3.6, 4, 4.3, 4.5, 4.8, 5, 5.3, 5.5, 6, 6.5, 7, 8, 8.7, 9, 9.6, 10, 10.6, 10.9, 11, 13, 16.4];
const MAP_GLOW_WINDOWS = [
  [402, 874, 3],
  [669, 951, 3],
  [1376, 1032, 2],
  [200, 100, 1],
];
const MAP_GLOW_GRAYS = [77 / 255, null];
/** The lines of GlowLayer.ts beginFrame that say how big the picture is the light is gathered on, as map-glow restates them. */
const GLOW_LAYER = 'web/src/map/glow/GlowLayer.ts';
const GLOW_TARGET = `    const guarded = (cssW + 2 * GUARD_CSS_PX) * (cssH + 2 * GUARD_CSS_PX);
    const targetPxPerCss = Math.min(
      this.options.lightResolution ?? LIGHT_RESOLUTION_CAP,
      deviceRatio,
      // The 8-bit fallback runs on the weakest GPUs, where four times the fill costs the most.
      res.float ? Infinity : 1,
      // A target the GPU cannot allocate would leave the glow undrawn.
      maxW / (cssW + 2 * GUARD_CSS_PX),
      maxH / (cssH + 2 * GUARD_CSS_PX),
      // Never under one per CSS pixel for the cap alone, as the glow was drawn before it.
      Math.max(Math.min(1, deviceRatio), Math.sqrt(MAX_LIGHT_TARGET_PX / guarded)),
    );`;
const GLOW_SIZE = `    const w0 = Math.max(1, Math.min(maxW, Math.ceil((cssW + 2 * GUARD_CSS_PX) * targetPxPerCss)));
    const h0 = Math.max(1, Math.min(maxH, Math.ceil((cssH + 2 * GUARD_CSS_PX) * targetPxPerCss)));`;
const GLOW_GUARD = 'const GUARD_CSS_PX = 48;';
const GLOW_LARGEST = 'const MAX_LIGHT_TARGET_PX = 3200 * 2000;';

/**
 * The map-lights family's made-up directory: eleven schools, [longitude, latitude, district (-1
 * for none), kind], in millionths of a degree, at round places in each of the clocks the
 * country keeps: the East twice, Central twice, Mountain, Arizona, the West, Alaska and Hawaii
 * in one district each, then a private school with a zone of its own and one with none.
 */
const LIGHT_PLACES = [
  [-74000000, 41000000, 0, 0],
  [-84250000, 42500000, 0, 2],
  [-87500000, 41900000, 1, 0],
  [-96000000, 36000000, 1, 0],
  [-105000000, 40000000, 2, 0],
  [-112000000, 33500000, 3, 0],
  [-118000000, 34000000, 4, 0],
  [-150000000, 61250000, 5, 0],
  [-157900000, 21300000, 6, 0],
  [-71000000, 42300000, -1, 1],
  [-90000000, 32000000, -1, 1],
];
const LIGHT_ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];
const LIGHT_STAMP = Object.freeze({ generated_on: '2027-01-10', schools: LIGHT_PLACES.length, districts: LIGHT_ZONES.length });
const LIGHT_META = Object.freeze({
  schema_version: 1,
  generated_on: LIGHT_STAMP.generated_on,
  count: LIGHT_STAMP.schools,
  ids: LIGHT_PLACES.map((_, i) => `99999900000${i}`.slice(-12)),
  names: LIGHT_PLACES.map((_, i) => `Synthetic School ${i + 1}`),
  districts: { ids: LIGHT_ZONES.map((_, i) => `999990${i}`), names: LIGHT_ZONES.map((_, i) => `Synthetic District ${i + 1}`) },
  school_years: { public: '2025-2026', private: '2023-2024' },
});
/** points.bin for these places, as pipeline/snowlight/directory/points.py writes it. */
function pointsBytes(places, districts, change = () => undefined) {
  const bytes = Buffer.alloc(16 + 13 * places.length);
  bytes.write('SLPT', 0, 'latin1');
  bytes.writeUInt16LE(1, 4);
  bytes.writeUInt16LE(13, 6);
  bytes.writeUInt32LE(places.length, 8);
  bytes.writeUInt32LE(districts, 12);
  places.forEach(([x, y, district, kind], i) => {
    const at = 16 + 13 * i;
    bytes.writeInt32LE(x, at);
    bytes.writeInt32LE(y, at + 4);
    bytes.writeUInt32LE(district < 0 ? 0xffffffff : district, at + 8);
    bytes.writeUInt8(kind, at + 12);
  });
  return change(bytes) ?? bytes;
}
/** One day of a closings file for the lights: [school, status code] rows, in school order. */
function lightDay(day, rows) {
  const shifted = rows.filter(([, status]) => status === 1 || status === 3).length;
  return {
    day,
    gaps: rows.map(([school], i) => school - (i === 0 ? -1 : rows[i - 1][0]) - 1),
    statuses: rows.map(([, status]) => status),
    announced: rows.map(() => null),
    reasons: rows.map(() => null),
    shifts: Array.from({ length: shifted }, () => 120),
    clocks: Array.from({ length: shifted }, () => null),
  };
}

/**
 * The live-roots family's two roots, made up, and the texts it asks `liveRootOf` about: the two
 * the site is built with, roots like them, and everything a list could name that is none.
 */
const VISIT_ROOTS = Object.freeze({ first: 'https://live.snow.test/v1/', second: 'https://status.snow.test/live/v1/' });
const VISIT_PATHS = Object.freeze({ closings: 'live/closings.json', predictions: 'predictions/latest.json', season: 'live/season.json' });
const ROOT_TEXTS = [
  'https://viaate.github.io/snowlight-live/v1/', 'https://status.snowlightmap.com/api/live/v1/',
  'https://live.snow.test/', 'https://a.b-c.d1.test/x_y/~z/v1.2/', 'https://live.snow.test:8443/v1/', 'https://live.snow.test/V1/A-b/',
  '', 'live', '/live/', '//live.snow.test/v1/', 'https:', 'https://', 'https:///v1/', 'https://live.snow.test', 'https://live.snow.test/v1',
  'http://live.snow.test/v1/', 'http://localhost/v1/', 'http://127.0.0.1:8080/', 'ftp://live.snow.test/v1/', 'data:text/html,/', 'javascript:alert(1)/',
  'file:///v1/', 'HTTPS://live.snow.test/v1/', 'https://LIVE.snow.test/v1/', 'https://live.snow.test:443/v1/', 'https://live.snow.test:/v1/',
  'https://live.snow.test:0443/v1/', 'https://live.snow.test:65536/v1/', 'https://live.snow.test/v1/?a=1', 'https://live.snow.test/v1/?', 'https://live.snow.test/v1/#a',
  'https://live.snow.test/v1/?/', 'https://live.snow.test/v1/#/', 'https://a@live.snow.test/v1/', 'https://a:b@live.snow.test/v1/', 'https://live.snow.test/../v1/', 'https://live.snow.test/./v1/',
  'https://live.snow.test/v1/../', 'https://live.snow.test\\v1/', ' https://live.snow.test/v1/', 'https://live.snow.test/v1/ ', 'https://live.snow.test/v1/\n',
  'https://live .snow.test/v1/', 'https://live.snow.test/v 1/', 'https://live..snow.test/v1/', 'https://-.test/v1/', 'https://sn\u00f6w.test/v1/', 'https://live.snow.test/sn\u00f6w/',
  'https://live.snow.test/%2e%2e/v1/', 'https://live.snow.test/a%2Fb/', 'https://live.snow.test//v1/', 'https://10.0.0.1/v1/', 'https://1/v1/', 'https://[::1]/v1/', 'https://localhost/v1/',
  'https://live.snow.test/v1/(a)/', 'https://live.snow.test/v1/a:b@c/', 'https://live.snow.test./v1/', 'https://xn--a.test/v1/', 'https://live.snow.test/.../', 'https://live.snow.test/v1/<a>/',
];
/** What each root answers in a visit of one read: [after how many ms, what]. Never at a wait's own end, 4,000 ms. */
const FIRST_ANSWERS = [
  [100, 'file'], [100, 'failed'], [100, 'page'], [100, 'blocked'], [100, '404'], [100, '429'], [100, '500'], [3990, 'file'], [4010, 'file'], [4500, 'failed'], [6000, '500'], [9000, 'file'], [0, 'never'],
];
const SECOND_ANSWERS = [
  [200, 'file'], [200, '404'], [200, '410'], [200, '403'], [200, '429'], [200, '502'], [200, 'failed'], [200, 'page'], [3990, 'file'], [4010, 'file'], [0, 'never'],
];
/**
 * One visit's reads through the site's own `rootedFetch`, on a clock and a network made here. A
 * read is [when it begins, how far the wall clock is set off from then on, its file, the first
 * root's answer, the second's]; the caller gives each up 20 s after it begins. The network says to
 * the page what a browser would: an answer without the host's leave ('blocked', a filter's 403)
 * is a failed read. Gives, for each read: what was asked of which root and when, when it ended
 * and with which root's answer, and the visit's memory of the two roots then, all in ms from the
 * read's own beginning but the memory, which is from the visit's.
 */
async function siteVisit(roots, reads) {
  const { rootedFetch, LIVE_ROOT_KEY, LIVE_ROOT_OFF_KEY } = roots;
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  const start = Date.parse('2027-01-12T11:55:00Z');
  let now = 0;
  let wallOff = 0;
  let made = 0;
  let timers = [];
  const later = (call, wait) => {
    made += 1;
    timers.push({ at: now + Math.max(0, wait ?? 0), id: made, call });
    return made;
  };
  const kept = new Map();
  const store = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  const current = new Map();
  const network = (input, init) => {
    const place = input.startsWith(VISIT_ROOTS.second) ? 'second' : 'first';
    const read = current.get(input.slice(VISIT_ROOTS[place].length));
    read.asked.push([now - read.at, place]);
    const [after, what] = read[place];
    return new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('given up', 'AbortError')), { once: true });
      if (what === 'never') return;
      later(() => {
        if (what === 'failed' || what === 'blocked') reject(new TypeError('Failed to fetch'));
        else if (what === 'file') resolve(new Response('{}', { headers: { 'content-type': 'application/json; charset=utf-8', 'x-from': place, 'x-what': what } }));
        else if (what === 'page') resolve(new Response('<p>', { headers: { 'content-type': 'text/html', 'x-from': place, 'x-what': what } }));
        else resolve(new Response('', { status: Number(what), headers: { 'x-from': place, 'x-what': what } }));
      }, after);
    });
  };
  const read = rootedFetch({ primary: VISIT_ROOTS.first, fallback: VISIT_ROOTS.second, fetch: network, store, now: () => start + now + wallOff });
  const since = (key) => (kept.has(key) ? Number(kept.get(key)) - start : null);
  const told = reads.map(([at, off, file, first, second]) => ({ at, off, file, first, second, asked: [], ended: null, memory: null }));
  for (const one of told) {
    timers.push({
      at: one.at,
      id: (made += 1),
      call: () => {
        wallOff = one.off;
        current.set(VISIT_PATHS[one.file], one);
        const caller = new AbortController();
        later(() => caller.abort(), 20_000);
        const end = (response) => {
          one.ended = [now - one.at, response?.headers.get('x-from') ?? null, response?.headers.get('x-what') ?? 'failed'];
          one.memory = [since(LIVE_ROOT_KEY), since(LIVE_ROOT_OFF_KEY)];
        };
        read(`${VISIT_ROOTS.first}${VISIT_PATHS[one.file]}`, { signal: caller.signal }).then(end, () => end(null));
      },
    });
  }
  try {
    globalThis.setTimeout = later;
    globalThis.clearTimeout = (id) => {
      timers = timers.filter((timer) => timer.id !== id);
    };
    while (timers.length > 0) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const next = timers.shift();
      now = next.at;
      next.call();
      for (let i = 0; i < 4; i += 1) await new Promise((done) => setImmediate(done));
    }
  } finally {
    globalThis.setTimeout = real.set;
    globalThis.clearTimeout = real.clear;
  }
  return told.map((one) => {
    if (one.ended === null) throw new Error('a read of a visit never ended');
    return [one.asked, one.ended, one.memory];
  });
}
/** Visits of several reads, made from a fixed sequence: minutes and moments apart, some at once, with the wall clock set off now and then. */
function visitScripts(count) {
  const next = sequence(0x51ee7);
  const pick = (list) => list[Math.floor(next() * list.length)];
  const gaps = [1_000, 60_000, 61_000, 119_000, 178_000, 181_000, 300_000, 598_000, 602_000, 700_000];
  const files = Object.keys(VISIT_PATHS);
  const scripts = [];
  for (let i = 0; i < count; i += 1) {
    // Half of the visits are on a network that blocks the first root, a quarter on one that blocks both.
    const blocks = i % 4;
    const lastOf = new Map();
    let at = 0;
    let off = 0;
    const reads = [];
    for (let k = 0; k < 6; k += 1) {
      if (k > 0) at += pick(gaps) + 13 * k;
      if (next() < 0.08) off += pick([-3_600_000, 700_000, -30_000]);
      const file = next() < 0.6 ? 'closings' : pick(files);
      at = Math.max(at, (lastOf.get(file) ?? -20_100) + 20_100);
      lastOf.set(file, at);
      const mostly = next() < 0.75;
      const first = mostly ? (blocks < 2 ? pick([[100, 'failed'], [0, 'never'], [150, 'blocked'], [120, 'page']]) : blocks === 2 ? [100, 'failed'] : [140, 'file']) : pick(FIRST_ANSWERS);
      const second = mostly ? (blocks === 2 ? pick([[230, 'failed'], [0, 'never'], [210, '502']]) : [260, 'file']) : pick(SECOND_ANSWERS);
      reads.push([at, off, file, first, second]);
    }
    scripts.push(reads);
  }
  return scripts;
}

const FAMILIES = [
  {
    // The site's fixed words, as they are: one case, {copy, detailsCopy,
    // chanceCopy: {noSchool, waitLine}}.
    family: 'copy',
    minCases: 1,
    modules: ['copy.ts', 'copy-details.ts', 'copy-chance.ts'],
    cases: (site) => [
      {
        copy: site['copy.ts'].copy,
        detailsCopy: site['copy-details.ts'].detailsCopy,
        chanceCopy: { noSchool: site['copy-chance.ts'].chanceCopy.noSchool, waitLine: site['copy-chance.ts'].chanceCopy.waitLine },
      },
    ],
  },
  {
    // The three pages of the site that the app's Settings links to, in the app's order: the name the
    // site's address asks for each by, and its title.
    family: 'pages',
    minCases: 3,
    modules: ['copy-app-privacy.ts', 'copy-how.ts', 'copy-support.ts'],
    cases: (site) => [
      { page: 'how', title: site['copy-how.ts'].howCopy.title },
      { page: 'app-privacy', title: site['copy-app-privacy.ts'].appPrivacyCopy.title },
      { page: 'support', title: site['copy-support.ts'].supportCopy.title },
    ],
  },
  {
    // [minute, format.clock(minute)]
    family: 'clock',
    minCases: 1443,
    modules: ['copy-format.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const minutes = [...Array.from({ length: 1440 }, (_, m) => m), 1440, -1, 1.5];
      return minutes.map((m) => [num(m), answer(() => format.clock(m))]);
    },
  },
  {
    // [instant, zone, format.time(instant, zone)]: every 37 minutes over W3 in each zone of Z8,
    // then an invalid instant and a zone no clock knows.
    family: 'time',
    minCases: 2500,
    modules: ['copy-format.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const cases = [];
      for (const zone of Z8) {
        for (const start of W3) {
          for (let at = start; at < start + WINDOW_MS; at += 37 * MINUTE_MS) {
            cases.push([at, zone, answer(() => format.time(new Date(at), zone))]);
          }
        }
      }
      cases.push([num(NaN), 'America/Chicago', answer(() => format.time(new Date(NaN), 'America/Chicago'))]);
      cases.push([W3[0], 'Mars/Olympus', answer(() => format.time(new Date(W3[0]), 'Mars/Olympus'))]);
      return cases;
    },
  },
  {
    // [text, parseInstant(text)]: the answer is the instant, or null.
    family: 'instant',
    minCases: 50,
    modules: ['state/instant.ts'],
    cases: (site) => {
      const { parseInstant } = site['state/instant.ts'];
      const good = [
        '1970-01-01T00:00:00Z',
        '0000-01-01T00:00:00Z',
        '0001-12-31T23:59:59Z',
        '1969-12-31T23:59:59Z',
        '1999-12-31T23:59:59Z',
        '2000-02-29T12:00:00Z',
        '2024-02-29T00:00:00Z',
        '2028-02-29T23:59:59Z',
        '2026-01-01T00:00:00Z',
        '2026-07-01T04:00:00Z',
        '2026-10-31T23:59:59Z',
        '2026-11-01T05:59:59Z',
        '2026-11-01T06:00:00Z',
        '2026-11-01T07:00:00Z',
        '2026-12-31T23:59:59Z',
        '2027-01-11T23:00:00Z',
        '2027-01-12T11:00:00Z',
        '2027-01-12T13:05:00Z',
        '2027-01-12T21:30:00Z',
        '2027-01-13T05:59:00Z',
        '2027-03-14T06:59:59Z',
        '2027-03-14T07:00:00Z',
        '2027-03-14T10:00:00Z',
        '2027-04-30T12:34:56Z',
        '2027-06-30T23:59:59Z',
        '2027-12-31T23:59:59Z',
        '2038-01-19T03:14:08Z',
        '2100-03-01T00:00:00Z',
        '2400-02-29T00:00:00Z',
        '9999-12-31T23:59:59Z',
      ];
      const bad = [
        '2027-02-30T00:00:00Z',
        '2027-13-01T00:00:00Z',
        '2027-01-00T00:00:00Z',
        '2027-01-32T00:00:00Z',
        '2027-01-12T24:00:00Z',
        '2027-01-12T13:60:00Z',
        '2027-01-12T13:05:60Z',
        '2027-01-12T13:05:00',
        '2027-01-12T13:05:00z',
        '2027-01-12t13:05:00Z',
        '2027-01-12T13:05:00+00:00',
        '2027-01-12T13:05:00.000Z',
      ];
      const traps = ['2027-01-12T13:05:00Z', '2026-11-01T06:00:00Z'].flatMap(trapped);
      return [...good, ...bad, ...traps].map((text) => [text, ms(parseInstant(text))]);
    },
  },
  {
    // [text, format.day, format.dayWithYear, chanceFormat.weekday, chanceFormat.chanceOn]
    family: 'days',
    minCases: 373,
    modules: ['copy-format.ts', 'copy-chance.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const { chanceFormat } = site['copy-chance.ts'];
      const texts = [];
      for (let day = '2026-07-01'; day <= '2027-06-30'; day = addDays(day, 1)) texts.push(day);
      texts.push('2026-02-30', '2026-13-01', '26-1-1', 'abc', ...trapped('2027-01-12'));
      return texts.map((text) => [
        text,
        answer(() => format.day(text)),
        answer(() => format.dayWithYear(text)),
        answer(() => chanceFormat.weekday(text)),
        answer(() => chanceFormat.chanceOn(text)),
      ]);
    },
  },
  {
    // [instant, zone, now, format.liveAt(instant, zone), format.updatedAt(instant, zone, now),
    //  format.offline(instant, zone, now), format.posted(instant, zone, now)]: in each viewer zone,
    // four values of now (5 minutes each side of local midnight, and two on the days the clocks
    // change), each with ten instants on now's local day, ten the day before and ten the day after.
    family: 'stamps',
    minCases: 600,
    modules: ['copy-format.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const nows = [
        ['2027-01-11', 23 * 60 + 55],
        ['2027-01-12', 5],
        ['2026-11-01', 6 * 60 + 42],
        ['2027-03-14', 15 * 60 + 30],
      ];
      const times = [0, 1, 5 * 60 + 12, 6 * 60 + 42, 9 * 60, 12 * 60, 12 * 60 + 30, 15 * 60 + 30, 20 * 60 + 30, 23 * 60 + 59];
      const cases = [];
      for (const zone of Z5) {
        for (const [nowDay, nowMinute] of nows) {
          const now = atLocal(nowDay, nowMinute, zone);
          for (const offset of [0, -1, 1]) {
            const day = addDays(nowDay, offset);
            for (const minute of times) {
              const at = atLocal(day, minute, zone);
              const instant = new Date(at);
              const when = new Date(now);
              cases.push([
                at,
                zone,
                now,
                answer(() => format.liveAt(instant, zone)),
                answer(() => format.updatedAt(instant, zone, when)),
                answer(() => format.offline(instant, zone, when)),
                answer(() => format.posted(instant, zone, when)),
              ]);
            }
          }
        }
      }
      return cases;
    },
  },
  {
    // [status, day, now, zone, format.statusOn(status, day, now, zone)]: each status, the days
    // -1, 0, 1, 2 and 7 from now's local day, in each viewer zone, at four values of now; then
    // status keys the site does not have.
    family: 'status-on',
    minCases: 400,
    modules: ['copy.ts', 'copy-format.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const { STATUS_KEYS } = site['copy.ts'];
      const nows = [
        ['2027-01-11', 23 * 60 + 55],
        ['2027-01-12', 5],
        ['2026-11-01', 15 * 60 + 29],
        ['2027-03-14', 15 * 60 + 31],
      ];
      const cases = [];
      for (const status of STATUS_KEYS) {
        for (const offset of [-1, 0, 1, 2, 7]) {
          for (const zone of Z5) {
            for (const [nowDay, nowMinute] of nows) {
              const now = atLocal(nowDay, nowMinute, zone);
              const day = addDays(wallDay(now, zone), offset);
              cases.push([status, day, now, zone, answer(() => format.statusOn(status, day, new Date(now), zone))]);
            }
          }
        }
      }
      const now = atLocal('2027-01-12', 9 * 60, 'America/Chicago');
      for (const status of ['open', 'toString', 'Closed']) {
        cases.push([status, '2027-01-12', now, 'America/Chicago', answer(() => format.statusOn(status, '2027-01-12', new Date(now), 'America/Chicago'))]);
      }
      return cases;
    },
  },
  {
    // [shift, clock, format.delay(shift, clock), format.dismissal(shift, clock)]
    family: 'shift',
    minCases: 880,
    modules: ['copy-format.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const pairs = [];
      for (let shift = 1; shift <= 720; shift += 1) pairs.push([shift, null]);
      const shifts = [null, 1, 2, 15, 30, 45, 59, 60, 61, 75, 89, 90, 91, 105, 119, 120, 121, 135, 150, 180, 210, 240, 330, 720];
      const clocks = [null, 0, 450, 600, 630, 750, 1439];
      for (const shift of shifts) for (const clock of clocks) pairs.push([shift, clock]);
      pairs.push([0, null], [721, null], [1.5, null], [null, 1440], [null, -1], [null, 1.5]);
      return pairs.map(([shift, clock]) => [
        shift === null ? null : num(shift),
        clock === null ? null : num(clock),
        answer(() => format.delay(shift, clock)),
        answer(() => format.dismissal(shift, clock)),
      ]);
    },
  },
  {
    // [p, format.chance(p), chanceFormat.chanceNumber(p), chanceFormat.delayInstead(p)]
    family: 'chance',
    minCases: 200,
    modules: ['copy-format.ts', 'copy-chance.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const { chanceFormat } = site['copy-chance.ts'];
      const ps = [0, 0.001, 0.004, 0.005];
      for (let k = 2; k <= 199; k += 1) ps.push(Number((k * 0.005).toFixed(3)));
      ps.push(0.999, 1, -0.1, 1.1, NaN, Infinity, -Infinity);
      return ps.map((p) => [
        num(p),
        answer(() => format.chance(p)),
        answer(() => chanceFormat.chanceNumber(p)),
        answer(() => chanceFormat.delayInstead(p)),
      ]);
    },
  },
  {
    // ["grades", low, high, format.grades(low, high)] and ["number", n, format.number(n)]
    family: 'grades',
    minCases: 270,
    modules: ['copy-format.ts'],
    cases: (site) => {
      const { format } = site['copy-format.ts'];
      const codes = ['PK', 'TK', 'KG', ...Array.from({ length: 13 }, (_, i) => String(i + 1).padStart(2, '0'))];
      const cases = [];
      for (const low of codes) for (const high of codes) cases.push(['grades', low, high, answer(() => format.grades(low, high))]);
      for (const low of ['00', '14', 'K', ...trapped('01')]) cases.push(['grades', low, '12', answer(() => format.grades(low, '12'))]);
      for (const n of [0, 1, 12, 999, 1000, 1284, 12345, 118211, 1234567, -1, 1.5]) {
        cases.push(['number', num(n), answer(() => format.number(n))]);
      }
      return cases;
    },
  },
  {
    // [codes, detailsFormat.said(codes)]
    family: 'details',
    minCases: 320,
    modules: ['copy-details.ts'],
    cases: (site) => {
      const { detailsFormat } = site['copy-details.ts'];
      const sets = [];
      for (let i = 0; i < DETAIL_CODES; i += 1) sets.push([i]);
      for (let i = 0; i < DETAIL_CODES; i += 1) for (let j = i + 1; j < DETAIL_CODES; j += 1) sets.push([i, j]);
      for (let i = 0; i + 2 < DETAIL_CODES; i += 1) sets.push([i, i + 1, i + 2]);
      // Fifty larger sets, in any order and with repeats, as a column read on another day might hold.
      const next = sequence(20261110);
      for (let k = 0; k < 50; k += 1) {
        const size = 4 + Math.floor(next() * 9);
        sets.push(Array.from({ length: size }, () => Math.floor(next() * DETAIL_CODES)));
      }
      sets.push([], [3, 22, 5], [99, 0]);
      return sets.map((codes) => [codes, answer(() => detailsFormat.said(codes))]);
    },
  },
  {
    // [closed, delayed, remote, earlyDismissal, since, seasonFormat.line(days, since)]
    family: 'season-line',
    minCases: 1000,
    modules: ['copy-season.ts'],
    cases: (site) => {
      const { seasonFormat } = site['copy-season.ts'];
      const counts = [0, 1, 2, 11];
      const cases = [];
      for (const since of [null, '2026-10-26', '2026-10-27', '2027-01-04']) {
        for (const closed of counts) for (const delayed of counts) for (const remote of counts) for (const early of counts) {
          if (closed + delayed + remote + early === 0 && since !== null) continue;
          const days = { closed, delayed, remote, earlyDismissal: early };
          cases.push([closed, delayed, remote, early, since, answer(() => seasonFormat.line(days, since))]);
        }
      }
      return cases;
    },
  },
  {
    // ["file", name, path, json, parseSeason accepts]: the site fixture (path, json null) and
    //   one-change mutations of it (path null, json the file);
    // ["school", school, directory, now, schoolSeason(fixture, school, directory, now)]: the
    //   answer null or [closed, delayed, remote, earlyDismissal, since];
    // ["lastDayOver", now, lastDayOver(now)].
    family: 'season-file',
    minCases: 200,
    modules: ['data/season.ts'],
    cases: (site) => {
      const { parseSeason, schoolSeason, lastDayOver } = site['data/season.ts'];
      const path = 'schemas/examples/synthetic-live-season.json';
      const base = fixture(path);
      const cases = [['file', 'fixture', path, null, parseSeason(copyOf(base)) !== null]];
      const mutations = [
        ['schema 2', changed(base, ['schema_version'], 2)],
        ['schema as text', changed(base, ['schema_version'], '1')],
        ['no season', changed(base, ['season'], REMOVE)],
        ['season two years', changed(base, ['season'], '2026-2028')],
        ['season short', changed(base, ['season'], '2026-27')],
        ['season full-width', changed(base, ['season'], trapped('2026-2027')[0])],
        ['since before July', changed(base, ['since'], '2026-06-30')],
        ['since on July 1', changed(base, ['since'], '2026-07-01')],
        ['since Feb 30', changed(base, ['since'], '2027-02-30')],
        ['since after through', changed(base, ['since'], '2027-01-13')],
        ['through after June', changed(base, ['through'], '2027-07-01')],
        ['through with a newline', changed(base, ['through'], '2027-01-12\n')],
        ['digest upper case', changed(base, ['content_sha256'], '5'.repeat(63) + 'A')],
        ['digest short', changed(base, ['content_sha256'], '5'.repeat(63))],
        ['digest null with rows', changed(base, ['content_sha256'], null)],
        ['emptied', made(base, (file) => {
          file.content_sha256 = null;
          for (const key of ['gaps', 'closed', 'delayed', 'remote', 'early_dismissal']) file[key] = [];
        })],
        ['gap negative', changed(base, ['gaps', 1], -1)],
        ['gap not whole', changed(base, ['gaps', 1], 1.5)],
        ['gap true', changed(base, ['gaps', 0], true)],
        ['gap past the directory', changed(base, ['gaps', 2], 3)],
        ['closed column short', changed(base, ['closed', 2], REMOVE)],
        ['no remote column', changed(base, ['remote'], REMOVE)],
        ['a row of no days', made(base, (file) => {
          file.closed[0] = 0;
          file.delayed[0] = 0;
        })],
        ['a row past its span', changed(base, ['closed', 0], 79)],
        ['a row at its span', made(base, (file) => {
          file.closed[0] = 78;
          file.delayed[0] = 0;
        })],
        ['a count of 367', changed(base, ['remote', 2], 367)],
        ['a count as text', changed(base, ['closed', 0], '2')],
        ['directory schools not whole', changed(base, ['directory', 'schools'], 6.5)],
        ['directory day bad', changed(base, ['directory', 'generated_on'], '2026-9-24')],
        ['no directory', changed(base, ['directory'], REMOVE)],
        ['an unknown key', changed(base, ['note'], 'x')],
        // The days behind the counts, which the app alone reads: the site has the same counts with
        // them, with days that are not the ones counted, and with a list that is none.
        ['the days', changed(base, ['marks'], [8, 33, 172, 291, 170, 292])],
        ['the days of other counts', changed(base, ['marks'], [8, 33])],
        ['the days null', changed(base, ['marks'], null)],
        ['the days as text', changed(base, ['marks'], '8 33')],
      ];
      for (const [name, json] of mutations) cases.push(['file', name, null, json, parseSeason(copyOf(json)) !== null]);
      const file = parseSeason(copyOf(base));
      const own = base.directory;
      const other = { ...own, generated_on: '2026-09-25' };
      const nows = [
        '2027-01-12T12:00:00Z',
        '2027-01-13T12:00:00Z',
        '2027-01-14T07:59:59Z',
        '2027-01-14T08:00:00Z',
        '2027-01-14T08:59:59Z',
        '2027-01-14T09:00:00Z',
        '2027-01-14T09:00:01Z',
        '2027-01-14T10:00:00Z',
        '2027-01-15T09:00:00Z',
        '2026-12-01T00:00:00Z',
        '2026-10-01T00:00:00Z',
      ].map((text) => Date.parse(text));
      nows.push(NaN);
      for (const directory of [own, other]) {
        for (let school = 0; school <= own.schools; school += 1) {
          for (const now of nows) {
            const found = answer(() => schoolSeason(file, school, directory, new Date(now)));
            const shown = found === null || found === THROWS ? found : [found.days.closed, found.days.delayed, found.days.remote, found.days.earlyDismissal, found.since];
            cases.push(['school', school, directory, num(now), shown]);
          }
        }
      }
      for (let hour = 0; hour < 24; hour += 1) {
        const now = Date.parse('2027-01-12T00:00:00Z') + hour * HOUR_MS;
        cases.push(['lastDayOver', now, answer(() => lastDayOver(new Date(now)))]);
      }
      return cases;
    },
  },
  {
    // [now, zone, mapDay, nextMapTurn, localDay, todayEverywhere, clockToday, schoolToday, narrower]
    // (all of now and zone; nextMapTurn an instant). `narrower` is true where the site accepted a
    // zone name that is not on the app's list: there the app must answer as for a zone it cannot
    // read. Every 30 minutes over W3 in each zone of Z10, every minute within 2 minutes of each
    // 3:30 PM, midnight and 7:30 AM there and of each clock change, then each odd name at 6
    // instants.
    family: 'map-day',
    minCases: 5000,
    modules: ['data/map-day.ts', 'data/school-day.ts'],
    cases: (site, context) => {
      const mapDay = site['data/map-day.ts'];
      const { schoolToday } = site['data/school-day.ts'];
      const one = (now, zone) => {
        const date = new Date(now);
        return [
          num(now),
          zone,
          answer(() => mapDay.mapDay(date, zone)),
          answer(() => {
            const turn = mapDay.nextMapTurn(date, zone);
            return turn === null ? null : ms(turn);
          }),
          answer(() => mapDay.localDay(date, zone)),
          answer(() => mapDay.todayEverywhere(date)),
          answer(() => mapDay.clockToday(date, zone)),
          answer(() => schoolToday(date, zone)),
          narrowerZone(zone, context.onList, mapDay),
        ];
      };
      const CONTIGUOUS = Z8.slice(0, 5);
      const cases = [];
      for (const zone of Z10) {
        const instants = new Set();
        for (const start of W3) {
          for (let at = start; at < start + WINDOW_MS; at += 30 * MINUTE_MS) instants.add(at);
          const near = (at) => {
            for (let k = -2; k <= 2; k += 1) {
              const t = at + k * MINUTE_MS;
              if (t >= start && t < start + WINDOW_MS) instants.add(t);
            }
          };
          const clocks = zone === null ? [] : zone === '*' ? CONTIGUOUS : zone === '?' ? [] : [zone];
          for (const clock of clocks) {
            for (let day = addDays(new Date(start).toISOString().slice(0, 10), -1); day <= addDays(new Date(start).toISOString().slice(0, 10), 3); day = addDays(day, 1)) {
              for (const minute of [0, 7 * 60 + 30, 15 * 60 + 30]) near(atLocal(day, minute, clock));
            }
            // Each clock change: the first minute whose offset differs from the minute before.
            for (let at = start; at < start + WINDOW_MS; at += MINUTE_MS) {
              if (wallMs(at, clock) - at !== wallMs(at - MINUTE_MS, clock) - (at - MINUTE_MS)) near(at);
            }
          }
          if (zone === null || zone === '*') {
            // The hours the day that is today everywhere begins and ends: 04:00 and 08:00 UTC.
            for (let day = start; day < start + WINDOW_MS; day += DAY_MS) {
              near(day + 4 * HOUR_MS);
              near(day + 8 * HOUR_MS);
            }
          }
        }
        for (const at of [...instants].sort((a, b) => a - b)) cases.push(one(at, zone));
      }
      const odd = ['2026-11-01T05:59:00Z', '2026-11-01T06:01:00Z', '2027-01-12T21:29:00Z', '2027-01-12T21:31:00Z', '2027-03-14T07:59:00Z', '2027-03-14T08:01:00Z'].map((text) => Date.parse(text));
      for (const zone of ZX) for (const at of odd) cases.push(one(at, zone));
      cases.push(one(NaN, 'America/Chicago'), one(NaN, null), one(NaN, '*'));
      return cases;
    },
  },
  {
    // ["unread", state, unreadZoneOf(state)]: every two-letter code AA ... ZZ, then the traps
    //   (lower and mixed case, padded, full-width, the Kelvin sign, a dotted DC, empty, one and
    //   three letters), so the app's copy of the contiguous states is held to the site's.
    // ["nextTurn", now, zones, nextTurnOf(now, zones)] (an instant, or null): each zone list
    //   every 3 hours over W3 and within a minute of each 3:30 PM on its clocks.
    family: 'turns',
    minCases: 1500,
    modules: ['data/map-day.ts'],
    cases: (site) => {
      const { unreadZoneOf, nextTurnOf } = site['data/map-day.ts'];
      const cases = [];
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      for (const a of letters) for (const b of letters) cases.push(['unread', `${a}${b}`, unreadZoneOf(`${a}${b}`)]);
      const fullWidth = (text) => text.replace(/[A-Z]/g, (letter) => String.fromCharCode(0xff21 + letter.charCodeAt(0) - 65));
      const traps = [];
      for (const state of ['KS', 'NY', 'DC', 'AK', 'HI', 'PR']) {
        traps.push(state.toLowerCase(), `${state[0]}${state[1].toLowerCase()}`, ` ${state}`, `${state} `, `${state}\n`, fullWidth(state), `\ufeff${state}`);
      }
      traps.push('\u212aS', '\u212aY', 'D.C.', '', 'K', 'KSS', 'USA', 'AL ', 'W');
      for (const state of traps) cases.push(['unread', state, unreadZoneOf(state)]);
      const lists = [
        ['America/Chicago', 'America/New_York'],
        ['America/New_York', 'America/Chicago'],
        ['America/Los_Angeles', 'Pacific/Honolulu'],
        ['America/Phoenix', 'America/Denver'],
        ['America/Anchorage'],
        [null],
        ['?'],
        ['*'],
        [],
        [null, 'America/Denver'],
        ['?', 'America/Anchorage', '*'],
        ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'],
      ];
      for (const zones of lists) {
        const instants = new Set();
        for (const start of W3) {
          for (let at = start; at < start + WINDOW_MS; at += 3 * HOUR_MS) instants.add(at);
          for (const clock of zones.filter((zone) => zone !== null && zone.length > 1)) {
            const first = new Date(start).toISOString().slice(0, 10);
            for (let day = first; day <= addDays(first, 2); day = addDays(day, 1)) {
              const turn = atLocal(day, 15 * 60 + 30, clock);
              for (const k of [-1, 0, 1]) instants.add(turn + k * MINUTE_MS);
            }
          }
        }
        for (const at of [...instants].sort((a, b) => a - b)) {
          cases.push(['nextTurn', num(at), zones, answer(() => ms(nextTurnOf(new Date(at), zones)))]);
        }
      }
      return cases;
    },
  },
  {
    // [name, isTimeZone(name), regionOf(name), on the app's list]: every name on the list, then
    // every odd name.
    family: 'zones',
    minCases: 440,
    modules: ['data/map-day.ts'],
    cases: (site, context) => {
      const { isTimeZone, regionOf } = site['data/map-day.ts'];
      return [...context.zoneNames, ...ZX].map((name) => [name, isTimeZone(name), regionOf(name), context.onList.has(name)]);
    },
  },
  {
    // ["file", name, path, json, parseClosings accepts, rows]: the three copied closings files
    //   (path, json null) and one-change mutations of the first (path null, json the file); the
    //   "status" cases are of the three copies and of the mutation "three days". For a
    //   file the site accepts, rows holds, for each of its days in order, [day, [rowOn(file, day,
    //   school) for each school 0 ... schools]] (one past the end included); else null.
    // ["status", name, directory, school, zone, now, schoolStatus, litStatus]: the site's
    //   schoolStatus({school, directory, closings, covered: null, now, timeZone: zone}) as
    //   [today, tomorrow, later] (later: [[day, row]...], empty for none), and
    //   litStatus(closings, directory, school, zone, now). `directory` is null for the file's
    //   own directory stamp, else the stamp given.
    // A row is [status, reason, announcedAt, shiftMinutes, clockMinute, manual, details].
    family: 'closings',
    minCases: 3000,
    modules: ['data/closings.ts', 'data/school-day.ts'],
    cases: (site) => {
      const { parseClosings, litStatus } = site['data/closings.ts'];
      const { rowOn, schoolStatus } = site['data/school-day.ts'];
      const rowsOf = (file) => {
        if (file === null) return null;
        return file.days.map((group) => {
          const rows = [];
          for (let school = 0; school <= file.directory.schools; school += 1) rows.push(rowCase(rowOn(file, group.day, school)));
          return [group.day, rows];
        });
      };
      const sources = [
        ['examples', 'schemas/examples/synthetic-closings.json'],
        ['live', 'live/golden/synthetic_closings.json'],
        ['manual', 'live/golden/synthetic_manual_closings.json'],
      ];
      const cases = [];
      const files = [];
      for (const [name, path] of sources) {
        const file = parseClosings(fixture(path));
        cases.push(['file', name, path, null, file !== null, rowsOf(file)]);
        if (file !== null) files.push([name, file]);
      }
      const base = fixture(sources[0][1]);
      const day2 = (file) => file.days[1];
      const mutations = [
        ['schema 2', changed(base, ['schema_version'], 2)],
        ['schema as text', changed(base, ['schema_version'], '1')],
        ['generated_at without Z', changed(base, ['generated_at'], '2027-01-12T13:05:00')],
        ['generated_at Feb 30', changed(base, ['generated_at'], '2027-02-30T13:05:00Z')],
        ['no directory', changed(base, ['directory'], REMOVE)],
        ['stamp day short', changed(base, ['directory', 'generated_on'], '2026-9-24')],
        ['stamp day full-width', changed(base, ['directory', 'generated_on'], trapped('2026-09-24')[0])],
        ['stamp day with a newline', changed(base, ['directory', 'generated_on'], trapped('2026-09-24')[2])],
        ['stamp schools not whole', changed(base, ['directory', 'schools'], 1.5)],
        ['stamp schools negative', changed(base, ['directory', 'schools'], -1)],
        ['stamp districts as text', changed(base, ['directory', 'districts'], '2')],
        ['days not a list', changed(base, ['days'], {})],
        ['no days', changed(base, ['days'], [])],
        ['three days', made(base, (file) => file.days.push({ ...copyOf(day2(file)), day: '2027-01-14' }))],
        ['four days', made(base, (file) => {
          file.days.push({ ...copyOf(day2(file)), day: '2027-01-14' });
          file.days.push({ ...copyOf(day2(file)), day: '2027-01-15' });
        })],
        ['days unsorted', made(base, (file) => file.days.reverse())],
        ['a day twice', made(base, (file) => { file.days[1].day = file.days[0].day; })],
        ['a day short', changed(base, ['days', 0, 'day'], '2027-1-12')],
        ['a day full-width', changed(base, ['days', 0, 'day'], trapped('2027-01-12')[0])],
        ['no gaps column', changed(base, ['days', 0, 'gaps'], REMOVE)],
        ['no announced column', changed(base, ['days', 0, 'announced'], REMOVE)],
        ['no shifts column', changed(base, ['days', 1, 'shifts'], REMOVE)],
        ['a day of no rows', made(base, (file) => {
          for (const key of ['gaps', 'statuses', 'announced', 'reasons']) file.days[1][key] = [];
          file.days[1].manual = [];
        })],
        ['status 4', changed(base, ['days', 0, 'statuses', 0], 4)],
        ['status negative', changed(base, ['days', 0, 'statuses', 0], -1)],
        ['status not whole', changed(base, ['days', 0, 'statuses', 0], 0.5)],
        ['status true', changed(base, ['days', 0, 'statuses', 0], true)],
        ['a gap not whole', changed(base, ['days', 0, 'gaps', 1], 1.5)],
        ['a gap negative', changed(base, ['days', 0, 'gaps', 1], -1)],
        ['a gap true', changed(base, ['days', 0, 'gaps', 0], true)],
        ['announced at the limit', changed(base, ['days', 0, 'announced', 0], 20160)],
        ['announced past the limit', changed(base, ['days', 0, 'announced', 0], 20161)],
        ['a reason past the names', changed(base, ['days', 0, 'reasons', 0], 99)],
        ['a reason negative', changed(base, ['days', 0, 'reasons', 0], -1)],
        ['a reason true', changed(base, ['days', 0, 'reasons', 0], true)],
        ['a shift for a closed row', made(base, (file) => file.days[1].shifts.push(60))],
        ['a shift of 0', changed(base, ['days', 0, 'shifts', 0], 0)],
        ['a shift of 720', changed(base, ['days', 0, 'shifts', 0], 720)],
        ['a shift of 721', changed(base, ['days', 0, 'shifts', 0], 721)],
        ['a clock of 1439', changed(base, ['days', 0, 'clocks', 0], 1439)],
        ['a clock of 1440', changed(base, ['days', 0, 'clocks', 0], 1440)],
        ['statuses longer', made(base, (file) => file.days[0].statuses.push(0))],
        ['no manual column', changed(base, ['days', 1, 'manual'], REMOVE)],
        ['manual unsorted', changed(base, ['days', 0, 'manual'], [1, 0])],
        ['manual past the rows', changed(base, ['days', 0, 'manual'], [5])],
        ['manual twice', changed(base, ['days', 0, 'manual'], [0, 0])],
        ['manual as text', changed(base, ['days', 0, 'manual'], ['0'])],
        ['manual set', changed(base, ['days', 0, 'manual'], [1, 4])],
        ['details as text', changed(base, ['days', 0, 'details'], 'x')],
        ['details read', changed(base, ['days', 0, 'details'], [[0, [1, 4]], [3, [0, 21]]])],
        ['details code 22', changed(base, ['days', 0, 'details'], [[0, [22]]])],
        ['details codes unsorted', changed(base, ['days', 0, 'details'], [[0, [3, 1]]])],
        ['details rows unsorted', changed(base, ['days', 0, 'details'], [[1, [2]], [0, [1]]])],
        ['details no codes', changed(base, ['days', 0, 'details'], [[0, []]])],
        ['details a pair of three', changed(base, ['days', 0, 'details'], [[0, [1], 2]])],
        ['no details column', changed(base, ['days', 0, 'details'], REMOVE)],
        ['an unknown key', changed(base, ['note'], 'x')],
      ];
      for (const [name, json] of mutations) {
        const file = parseClosings(copyOf(json));
        cases.push(['file', name, null, json, file !== null, rowsOf(file)]);
        // A file of three days also has rows after tomorrow: schoolStatus's later rows.
        if (file !== null && name === 'three days') files.push([name, file]);
      }
      // Hours after the first day's UTC midnight: across the files' days, 4 or more before
      // 3:30 PM and 4 or more from 3:30 PM to midnight on every US clock (24.5 and 25 are
      // Anchorage's 3:30 and 4:00 PM), and evenings of the second day too (47 and 50).
      const offsets = [9, 12, 15, 19, 20.5, 21.5, 22.5, 23.5, 24.5, 25, 26, 28, 30, 33, 36, 40, 44, 47, 50].map((hours) => hours * HOUR_MS);
      for (const [name, file] of files) {
        const first = Date.parse(`${file.days[0].day}T00:00:00Z`);
        const others = [null, { ...file.directory, generated_on: addDays(file.directory.generated_on, 1) }];
        for (const directory of others) {
          const stamp = directory ?? file.directory;
          const zones = directory === null ? Z10 : ['America/Chicago'];
          const times = directory === null ? offsets : offsets.slice(0, 3);
          for (let school = 0; school <= file.directory.schools; school += 1) {
            for (const zone of zones) {
              for (const offset of times) {
                const now = new Date(first + offset);
                const status = answer(() => schoolStatus({ school, directory: stamp, closings: file, covered: null, now, timeZone: zone }));
                const shown =
                  status === THROWS
                    ? status
                    : [
                        status.today === 'open' ? 'open' : rowCase(status.today),
                        rowCase(status.tomorrow),
                        (status.later ?? []).map((later) => [later.day, rowCase(later.row)]),
                      ];
                cases.push(['status', name, directory, school, zone, ms(now), shown, answer(() => litStatus(file, stamp, school, zone, now))]);
              }
            }
          }
        }
      }
      return cases;
    },
  },
  {
    // ["file", name, path, json, parsePredictions accepts, narrower, zones]: the two copied
    //   predictions files (path, json null), mutations of them (path null, json the file), one
    //   for each odd zone name in a district's time_zone and one in the private schools' zones.
    //   zones, for a file the site accepts: [[zoneOf(z, -1, d) for d in 0 ... districts],
    //   [zoneOf(z, s, -1) for s in 0 ... schools]] with z = zonesOf(file) (one past the end of
    //   each included); else null. `narrower` is true where the site accepted the file and one of
    //   its zones is not on the app's list: there the app must refuse the file.
    // ["outlook", name, directory, shipped, district, school, now, outlook, headline]: the site's
    //   schoolOutlook({district, school, directory, shipped, predictions, now}) as [timeZone,
    //   today, tomorrow], each day as ["forecast", noSchool, delay, day, busesAt, reasons] or
    //   ["no_threat"]; then headlineDay(outlook, decided, now)'s day for decided {today, tomorrow}
    //   = [false, false], [true, false], [false, true], [true, true]. `directory` is null for
    //   the file's own stamp.
    // ["underWay", day, now, zone, buses, underWay(day, now, zone, buses), narrower]: `narrower`
    //   is true where the site accepted a zone name that is not on the app's list (the app then
    //   reads no clock: the day is not said, as for a zone the site cannot read).
    family: 'predictions',
    minCases: 1500,
    modules: ['data/map-day.ts', 'data/school-day.ts', 'app/chance.ts'],
    cases: (site, context) => {
      const mapDay = site['data/map-day.ts'];
      const { parsePredictions, zonesOf, zoneOf } = mapDay;
      const { schoolOutlook } = site['data/school-day.ts'];
      const { headlineDay, underWay } = site['app/chance.ts'];
      const sources = [
        ['examples', 'schemas/examples/synthetic-predictions.json'],
        ['golden', 'predict/golden/synthetic_predictions.json'],
      ];
      const zonesCase = (file) => {
        if (file === null) return null;
        const zones = zonesOf(file);
        const districts = [];
        for (let d = 0; d <= file.directory.districts; d += 1) districts.push(zoneOf(zones, -1, d));
        const schools = [];
        for (let s = 0; s <= file.directory.schools; s += 1) schools.push(zoneOf(zones, s, -1));
        return [districts, schools];
      };
      const narrower = (file) =>
        file !== null &&
        [...file.districts.map((entry) => entry.time_zone), ...(file.zones ?? [])].some((zone) => narrowerZone(zone, context.onList, mapDay));
      const cases = [];
      const usable = [];
      const addFile = (name, path, json) => {
        const file = parsePredictions(copyOf(json));
        cases.push(['file', name, path, path === null ? json : null, file !== null, narrower(file), zonesCase(file)]);
        return file;
      };
      const bases = sources.map(([name, path]) => {
        const json = fixture(path);
        const file = addFile(name, path, json);
        if (file !== null) usable.push([name, file]);
        return json;
      });
      const [one, two] = bases;
      const mutations = [
        ['schema 2', changed(one, ['schema_version'], 2)],
        ['generated_at without Z', changed(one, ['generated_at'], '2027-01-12T11:00:00')],
        ['no directory', changed(one, ['directory'], REMOVE)],
        ['stamp schools not whole', changed(one, ['directory', 'schools'], 6.5)],
        ['no days', changed(one, ['days'], [])],
        ['days apart', changed(one, ['days', 1], '2027-01-14')],
        ['days backwards', made(one, (file) => file.days.reverse())],
        ['a day full-width', changed(one, ['days', 0], trapped('2027-01-12')[0])],
        ['districts not a list', changed(one, ['districts'], {})],
        ['a district not whole', changed(one, ['districts', 0, 'district'], 0.5)],
        ['a district short a day', changed(one, ['districts', 0, 'days', 1], REMOVE)],
        ['no time_zone', changed(one, ['districts', 0, 'time_zone'], REMOVE)],
        ['a state unknown', changed(one, ['districts', 0, 'days', 0, 'state'], 'storm')],
        ['a chance of 0', changed(one, ['districts', 0, 'days', 0, 'p_no_school'], 0)],
        ['a chance of 0.01', changed(one, ['districts', 0, 'days', 0, 'p_no_school'], 0.01)],
        ['a chance of 0.99', changed(one, ['districts', 0, 'days', 0, 'p_no_school'], 0.99)],
        ['a chance of 0.995', changed(one, ['districts', 0, 'days', 0, 'p_no_school'], 0.995)],
        ['a chance as text', changed(one, ['districts', 0, 'days', 0, 'p_no_school'], '0.62')],
        ['a delay above 1', changed(one, ['districts', 0, 'days', 0, 'p_delay'], 1.01)],
        ['a delay of 0', changed(one, ['districts', 0, 'days', 0, 'p_delay'], 0)],
        ['no reasons', changed(one, ['districts', 0, 'days', 0, 'reasons'], REMOVE)],
        ['a reason of 8', changed(one, ['districts', 0, 'days', 0, 'reasons', 0], 8)],
        ['a reason of 7', changed(one, ['districts', 0, 'days', 0, 'reasons', 0], 7)],
        ['a reason true', changed(one, ['districts', 0, 'days', 0, 'reasons', 0], true)],
        ['buses on another day', changed(one, ['districts', 0, 'days', 0, 'buses_at'], '2027-01-13T13:00:00Z')],
        ['buses unreadable', changed(one, ['districts', 0, 'days', 0, 'buses_at'], '7 AM')],
        ['buses early', changed(one, ['districts', 0, 'days', 1, 'buses_at'], '2027-01-13T11:20:00Z')],
        ['schools unsorted', made(one, (file) => file.schools.reverse())],
        ['a school zone past the list', changed(one, ['schools', 0, 'zone'], 1)],
        ['a school short a day', changed(one, ['schools', 0, 'days', 1], REMOVE)],
        ['a school outlook past the list', changed(one, ['schools', 0, 'days', 0], 3)],
        ['an outlook unknown', changed(one, ['outlooks', 0, 'state'], 'storm')],
        ['no private schools', made(one, (file) => {
          delete file.schools;
          delete file.outlooks;
          delete file.zones;
        })],
        ['zones not a list', changed(one, ['zones'], 'America/Chicago')],
        ['late', changed(one, ['generated_at'], '2027-01-12T13:00:00Z')],
        ['golden late', changed(two, ['generated_at'], '2026-01-07T13:00:00Z')],
        ['golden district in Denver', changed(two, ['districts', 0, 'time_zone'], 'America/Denver')],
      ];
      for (const [name, json] of mutations) {
        const file = addFile(name, null, json);
        if (file !== null && (name === 'late' || name === 'golden late')) usable.push([name, file]);
      }
      for (const zone of ZX) {
        addFile(`district zone ${JSON.stringify(zone)}`, null, changed(one, ['districts', 1, 'time_zone'], zone));
        addFile(`school zone ${JSON.stringify(zone)}`, null, changed(one, ['zones', 0], zone));
      }
      const day = (value) => {
        if (value === null) return null;
        if (value.state === 'no_threat') return ['no_threat'];
        return ['forecast', value.noSchool, value.delay, value.day ?? null, ms(value.detail?.busesAt ?? null), [...value.reasons]];
      };
      const DECIDED = [
        { today: false, tomorrow: false },
        { today: true, tomorrow: false },
        { today: false, tomorrow: true },
        { today: true, tomorrow: true },
      ];
      for (const [name, file] of usable) {
        const generated = Date.parse(file.generated_at);
        const nows = [];
        for (let minutes = -20; minutes <= 100; minutes += 5) nows.push(generated + minutes * MINUTE_MS);
        // Each of the file's two gates (stamped at most 15 minutes ahead, at most 90 minutes
        // old) also at 1 ms, 1 s and 1 min to either side, so a bound moved by any of those
        // changes an answer.
        for (const bound of [-15 * MINUTE_MS, 90 * MINUTE_MS]) {
          for (const step of [1, 1000, MINUTE_MS]) nows.push(generated + bound - step, generated + bound + step);
        }
        const units = [];
        for (let d = 0; d <= file.directory.districts; d += 1) units.push([d, null]);
        for (let s = 0; s <= file.directory.schools; s += 1) units.push([null, s]);
        units.push([null, null]);
        const outlookCase = (directory, shipped, [district, school], now) => {
          const at = new Date(now);
          const outlook = answer(() =>
            schoolOutlook({ district, school, directory: directory ?? file.directory, shipped, predictions: file, now: at }),
          );
          const shown = outlook === null || outlook === THROWS ? outlook : [outlook.timeZone, day(outlook.today), day(outlook.tomorrow)];
          const headline =
            outlook === THROWS
              ? THROWS
              : DECIDED.map((decided) => answer(() => headlineDay(outlook, decided, at)?.day ?? null));
          return ['outlook', name, directory, shipped, district, school, now, shown, headline];
        };
        for (const unit of units) for (const now of nows) cases.push(outlookCase(null, true, unit, now));
        const other = { ...file.directory, generated_on: addDays(file.directory.generated_on, 1) };
        cases.push(outlookCase(other, true, [0, null], generated));
        cases.push(outlookCase(null, false, [0, null], generated));
      }
      // underWay: around 7:30 AM on each school day's clock, with no bus time, buses before
      // 7:30 and buses after it; on two winter days of each year and on the days the clocks
      // turn back (2026-11-01) and forward (2027-03-14), with nows in the hour a clock change
      // repeats or skips (1:30 and 2:30 AM) too.
      const days = ['2026-01-06', '2026-01-07', '2027-01-12', '2027-01-13', '2026-11-01', '2027-03-14'];
      for (const zone of [...Z8.slice(0, 7), 'Mars/Olympus', 'america/chicago']) {
        for (const schoolDay of days) {
          const clock = zone === 'Mars/Olympus' || zone === 'america/chicago' ? 'America/Chicago' : zone;
          const busTimes = [null, atLocal(schoolDay, 6 * 60 + 45, clock), atLocal(schoolDay, 8 * 60, clock)];
          for (const minute of [90, 150, 6 * 60 + 44, 6 * 60 + 45, 7 * 60 + 29, 7 * 60 + 30, 7 * 60 + 31, 8 * 60, 23 * 60 + 59]) {
            const now = atLocal(schoolDay, minute, clock);
            for (const buses of busTimes) {
              cases.push([
                'underWay',
                schoolDay,
                now,
                zone,
                buses,
                answer(() => underWay(schoolDay, new Date(now), zone, buses === null ? null : new Date(buses))),
                narrowerZone(zone, context.onList, mapDay),
              ]);
            }
          }
        }
      }
      return cases;
    },
  },
  {
    // [generatedAt, now, heldMs, online, zone, updateState(...)]: the answer [text, live] or null.
    family: 'freshness',
    minCases: 400,
    modules: ['state/freshness.ts'],
    cases: (site) => {
      const { updateState } = site['state/freshness.ts'];
      const generatedAt = '2027-01-12T13:05:00Z';
      const generated = Date.parse(generatedAt);
      const S = 1000;
      const M = MINUTE_MS;
      const ages = [-3 * M, -2 * M - S, -2 * M, -2 * M + S, -M, -S, 0, S, M, 2 * M - S, 2 * M, 2 * M + S, 10 * M, 20 * M - S, 20 * M, 20 * M + S, 21 * M, 59 * M, 2 * HOUR_MS, 11 * HOUR_MS, 23 * HOUR_MS, 25 * HOUR_MS];
      const cases = [];
      for (const zone of ['America/New_York', 'America/Denver', 'Pacific/Honolulu']) {
        for (const online of [true, false]) {
          for (const heldMs of [0, 19 * M, 20 * M, 21 * M]) {
            for (const age of ages) {
              const now = generated + age;
              const state = answer(() => updateState({ generatedAt, online, timeZone: zone, now: new Date(now), heldMs }));
              cases.push([generatedAt, now, heldMs, online, zone, state === null || state === THROWS ? state : [state.text, state.live]]);
            }
          }
        }
      }
      for (const bad of ['2027-02-30T13:05:00Z', '2027-01-12T13:05:00', '', trapped(generatedAt)[0]]) {
        const state = answer(() => updateState({ generatedAt: bad, online: true, timeZone: 'America/Chicago', now: new Date(generated), heldMs: 0 }));
        cases.push([bad, generated, 0, true, 'America/Chicago', state === null || state === THROWS ? state : [state.text, state.live]]);
      }
      return cases;
    },
  },
  {
    // [text, isSchoolId(text), parseSchoolId(text)]
    family: 'ids',
    minCases: 60,
    modules: ['state/ids.ts'],
    cases: (site) => {
      const { isSchoolId, parseSchoolId } = site['state/ids.ts'];
      const PUBLIC = '170993000713';
      const PRIVATE = 'A1B2C3D4';
      const plain = [
        PUBLIC,
        '010000500870',
        '000000000000',
        '999999999999',
        PRIVATE,
        '00000000',
        'ZZZZZZZZ',
        'K9100314',
        'a1b2c3d4',
        'k9100314',
        'A1b2C3d4',
        ` ${PUBLIC}`,
        `${PUBLIC} `,
        `  ${PRIVATE}  `,
        ` a1b2c3d4 `,
        '17099300071',
        '1709930007134',
        'A1B2C3D',
        'A1B2C3D45',
        'A1B2-C3D',
        'A1B2C3D!',
        '1709930 00713',
        '',
        ' ',
        '   ',
        '0',
        '12345',
        '1709930',
        '-17099300071',
        '+17099300071',
        '1.7099300071',
        '1e1099300071',
        'ÄÖÜ12345',
        'A1B2C3D4E5F6G7H8',
        'A1B2C3D4E5F6G7H8I',
        '170993000713170993000713',
        'null',
        'undefined',
        'ABCDEFGH',
        'abcdefgh',
      ];
      const traps = (id) => [
        ...trapped(id),
        ` ${id} `,
        `\t${id}\t`,
        `${' '.repeat(Math.floor((16 - id.length) / 2))}${id}${' '.repeat(Math.ceil((16 - id.length) / 2))}`,
        `${' '.repeat(Math.floor((17 - id.length) / 2))}${id}${' '.repeat(Math.ceil((17 - id.length) / 2))}`,
        `${id}${' '.repeat(17 - id.length - 2)}\u{1D7CE}`,
      ];
      const texts = [...plain, ...traps(PUBLIC), ...traps(PRIVATE), 'ß1b2c3d', 'ǅ1B2C3D4'];
      return texts.map((text) => [text, isSchoolId(text), parseSchoolId(text)]);
    },
  },
  {
    // The school panel's lines (web/src/app/school.ts schoolView), for the app's My School
    // model (M1 4.3): the site's schoolStatus, schoolView, mapDay and litStatus over four blocks
    // of inputs, each a cross product inside itself, the blocks added and never crossed:
    //   A. six closings files (the three copies and the three tour fixtures) x every school
    //      position of each x six school zones x twelve times on the school's clock;
    //   B. 30 one-change mutations of row 0 of synthetic-closings x three zones x twelve times;
    //   C. five season files x tour-closed, school 1, New York x twelve times;
    //   D. 4 kinds x 5 grade forms x tour-closed, school 1, New York x three times.
    // The viewer's zone is always another than the school's. The kinds of case:
    // ["closings", key, path, part, json]: a closings file the cases name: a copy or a tour
    //   fixture by its path under Fixtures/ (part null, or "closings" for a tour fixture's
    //   part; json null), or a mutation (path and part null; json the file);
    // ["season", key, path, part, json]: a season file named the same way; all three null for
    //   none;
    // ["record", key, row]: a details row in data/details.ts recordOf's order; the site's
    //   recordOf makes the record, with the case's school as its index and the closings
    //   file's stamp as its directory;
    // ["answer", index, answer]: every distinct answer once: "refused" where the site refuses
    //   the closings file, else [lines, kind, season, mapDay, litStatus], each line [tone,
    //   headline, detail, note, said, later, dated] (later and dated true or false);
    // ["case", closings, school, schoolZone, viewerZone, now, season, record, answer].
    // M1 has no outlook, so no line names what districts nearby said (that comes in M2).
    family: 'school-view',
    minCases: 4000,
    maxBytes: 600_000,
    modules: ['app/school.ts', 'data/closings.ts', 'data/school-day.ts', 'data/map-day.ts', 'data/season.ts', 'data/details.ts'],
    cases: (site) => {
      const { schoolView } = site['app/school.ts'];
      const { parseClosings, litStatus } = site['data/closings.ts'];
      const { schoolStatus } = site['data/school-day.ts'];
      const { mapDay } = site['data/map-day.ts'];
      const { parseSeason } = site['data/season.ts'];
      const { recordOf } = site['data/details.ts'];

      const tour = Object.fromEntries(['tour-closed', 'tour-details', 'tour-tomorrow'].map((name) => [name, tourFixture(name)]));
      const copies = [
        ['synthetic-closings', 'schemas/examples/synthetic-closings.json'],
        ['golden-closings', 'live/golden/synthetic_closings.json'],
        ['golden-manual', 'live/golden/synthetic_manual_closings.json'],
      ];
      /** Every closings file by key: [path, part, json], and the file itself. */
      const closings = new Map();
      for (const [key, path] of copies) closings.set(key, { line: [`site/${path}`, null, null], raw: fixture(path) });
      for (const [key, file] of Object.entries(tour)) closings.set(key, { line: [`tour/${key}.json`, 'closings', null], raw: file.closings });

      const base = fixture('schemas/examples/synthetic-closings.json');
      const mutations = [];
      const mutate = (name, change) => mutations.push([`mut:${name}`, made(base, (file) => change(file.days[0]))]);
      for (const reason of [0, 1, 2, 3, 4, 5, 6, 7, 99, null]) mutate(`reason ${reason}`, (day) => { day.reasons[0] = reason; });
      mutate('manual', (day) => { day.manual = [0]; });
      mutate('manual, no reason', (day) => {
        day.manual = [0];
        day.reasons[0] = null;
      });
      for (const ago of [null, 0, 1, 59, 60, 719, 720, 1440]) mutate(`posted ${ago}`, (day) => { day.announced[0] = ago; });
      mutate('details one', (day) => { day.details = [[0, [7]]]; });
      mutate('details two', (day) => { day.details = [[0, [7, 16]]]; });
      mutate('details all 22', (day) => { day.details = [[0, Array.from({ length: DETAIL_CODES }, (_, code) => code)]]; });
      mutate('details unread', (day) => { day.details = [[0, [16, 7]]]; });
      // Row 0 becomes the day's first shifted row, so its shift and clock go first.
      const shifted = (status, shift, clock) => (day) => {
        day.statuses[0] = status;
        day.shifts = [shift, ...day.shifts];
        day.clocks = [clock, ...day.clocks];
      };
      mutate('delayed 120 no clock', shifted(1, 120, null));
      mutate('delayed 120 at 600', shifted(1, 120, 600));
      mutate('early 180 at 750', shifted(3, 180, 750));
      mutate('early no shift at 750', shifted(3, null, 750));
      mutate('remote', (day) => { day.statuses[0] = 2; });
      mutate('shift 0 (refused)', shifted(1, 0, null));
      for (const [key, json] of mutations) closings.set(key, { line: [null, null, json], raw: json });

      const tourSeason = tour['tour-closed'].season;
      /** Every season file by key: [path, part, json], and the file itself (null for none). */
      const seasons = new Map([
        ['synthetic', { line: ['site/schemas/examples/synthetic-live-season.json', null, null], raw: fixture('schemas/examples/synthetic-live-season.json') }],
        ['tour', { line: ['tour/tour-closed.json', 'season', null], raw: tourSeason }],
        ['none', { line: [null, null, null], raw: null }],
      ]);
      const seasonMutations = [
        ['refused', changed(tourSeason, ['schema_version'], 2)],
        ['stale', changed(tourSeason, ['through'], '2026-12-01')],
        ['other-directory', changed(tourSeason, ['directory', 'generated_on'], '2026-09-25')],
        ['remote-early', made(tourSeason, (file) => {
          file.remote = [1, 0, 1];
          file.early_dismissal = [1, 1, 0];
        })],
      ];
      for (const [key, json] of seasonMutations) seasons.set(key, { line: [null, null, json], raw: json });

      // The tour's row (M1 5.1): only its kind flags and its grades reach an answer.
      const tourRow = tour['tour-closed'].record.row;
      const records = new Map([['directory', tourRow]]);
      const kinds = [['public', 0], ['private', 0x01], ['charter', 0x02], ['virtual', 0x04]];
      const grades = [['none', null, null], ['KG-05', 'KG', '05'], ['06-08', '06', '08'], ['PK-12', 'PK', '12'], ['ZZ-08', 'ZZ', '08']];
      for (const [kind, flags] of kinds) {
        for (const [form, low, high] of grades) {
          const row = copyOf(tourRow);
          row[2] = flags;
          row[11] = low;
          row[12] = high;
          records.set(`${kind} ${form}`, row);
        }
      }

      const SCHOOL_ZONES = ['America/New_York', 'America/Chicago', 'America/Los_Angeles', null, '*', '?'];
      const VIEWERS = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];
      // The next viewer zone after the school's; New York for no zone, the unread and the unknown.
      const viewerFor = (zone) => VIEWERS[(VIEWERS.indexOf(zone) + 1) % VIEWERS.length];
      const clockOf = (zone) => (zone === null || zone === '*' || zone === '?' ? 'America/New_York' : zone);
      const TIMES = [[0, '00:00'], [0, '05:41'], [0, '07:29'], [0, '07:30'], [0, '07:31'], [0, '12:00'], [0, '15:29'], [0, '15:30'], [0, '15:31'], [0, '23:59'], [1, '00:00'], [1, '15:31']];
      /** A wall time on the school's clock (New York's for a zone that is none), as an instant. */
      const at = (firstDay, plus, time, zone) => {
        const [hour, minute] = time.split(':').map(Number);
        return atLocal(addDays(firstDay, plus), hour * 60 + minute, clockOf(zone));
      };

      const answers = new Map();
      const caseLines = [];
      const blocks = { A: 0, B: 0, C: 0, D: 0 };
      let block = 'A';
      const one = (fileKey, school, zone, now, seasonKey, recordKey) => {
        blocks[block] += 1;
        const viewer = viewerFor(zone);
        let shown;
        const file = parseClosings(copyOf(closings.get(fileKey).raw));
        if (file === null) {
          shown = 'refused';
        } else {
          const seasonRaw = seasons.get(seasonKey).raw;
          const season = seasonRaw === null ? null : parseSeason(copyOf(seasonRaw));
          const record = recordOf(records.get(recordKey), school, file.directory);
          const when = new Date(now);
          const status = schoolStatus({ school, directory: file.directory, closings: file, covered: null, now: when, timeZone: zone });
          const view = schoolView({ id: record.id, hint: null, record, settled: true, status, outlook: null, zone, closings: file, names: null, now: when, timeZone: viewer, season });
          shown = [
            view.status.map((line) => [line.tone, line.headline, line.detail, line.note, line.said, line.later === true, line.dated === true]),
            view.kind,
            view.season ?? null,
            mapDay(when, zone),
            litStatus(file, file.directory, school, zone, when),
          ];
        }
        const text = JSON.stringify(shown);
        if (!answers.has(text)) answers.set(text, { index: answers.size, shown });
        caseLines.push(['case', fileKey, school, zone, viewer, now, seasonKey, recordKey, answers.get(text).index]);
      };

      // A. Every copy and tour fixture, every school of it, six zones, twelve times.
      for (const key of ['synthetic-closings', 'golden-closings', 'golden-manual', 'tour-closed', 'tour-details', 'tour-tomorrow']) {
        const raw = closings.get(key).raw;
        for (let school = 0; school < raw.directory.schools; school += 1) {
          for (const zone of SCHOOL_ZONES) {
            for (const [plus, time] of TIMES) {
              one(key, school, zone, at(raw.days[0].day, plus, time, zone), key.startsWith('tour') ? 'tour' : 'synthetic', 'directory');
            }
          }
        }
      }
      // B. The mutations of school 0's first row, three zones, twelve times.
      block = 'B';
      for (const [key] of mutations) {
        for (const zone of ['America/New_York', 'America/Chicago', 'America/Los_Angeles']) {
          for (const [plus, time] of TIMES) one(key, 0, zone, at(base.days[0].day, plus, time, zone), 'synthetic', 'directory');
        }
      }
      // C. The season files (the tour's own is block A's), tour-closed, school 1, New York.
      const tourDay = tour['tour-closed'].closings.days[0].day;
      block = 'C';
      for (const key of ['none', 'refused', 'stale', 'other-directory', 'remote-early']) {
        for (const [plus, time] of TIMES) one('tour-closed', 1, 'America/New_York', at(tourDay, plus, time, 'America/New_York'), key, 'directory');
      }
      // D. The record forms, tour-closed, school 1, New York, at 7:29, 7:31 and 3:31 PM.
      block = 'D';
      for (const [kind] of kinds) {
        for (const [form] of grades) {
          for (const time of ['07:29', '07:31', '15:31']) {
            one('tour-closed', 1, 'America/New_York', at(tourDay, 0, time, 'America/New_York'), 'tour', `${kind} ${form}`);
          }
        }
      }

      const header = [
        ...[...closings].map(([key, { line }]) => ['closings', key, ...line]),
        ...[...seasons].map(([key, { line }]) => ['season', key, ...line]),
        ...[...records].map(([key, row]) => ['record', key, row]),
        ...[...answers.values()].map(({ index, shown }) => ['answer', index, shown]),
      ];
      const seen = new Set();
      for (const line of caseLines) {
        const inputs = JSON.stringify(line.slice(1, 8));
        if (seen.has(inputs)) throw new Stop(EXIT_CANNOT_LOAD, `school-view: two cases have the same inputs: ${inputs}`);
        seen.add(inputs);
      }
      if (caseLines.length < 4000) throw new Stop(EXIT_DIFFERS, `school-view has ${caseLines.length} cases, fewer than 4,000`);
      say(`school-view: ${caseLines.length} cases (A ${blocks.A}, B ${blocks.B}, C ${blocks.C}, D ${blocks.D}), ${answers.size} distinct answers, ${mutations.length} mutations`);
      return [...header, ...caseLines];
    },
  },
  {
    // ["school", id, raw, shownName(id, raw), name, campus]: the site's shown name for a school
    //   and the name and campus its panel shows (schoolView's name and campus);
    // ["district", id, raw, districtShown(id, raw)]: the site's shown name for a district.
    // Every school (6) and district (2) of the pipeline's synthetic directory, each written 7
    // ways: as written; with " - North Campus"; with a dangling " - "; with " - " in front; with
    // doubled spaces; in capitals; with "School" written "Sch". The build's name tables are
    // given empty here (node-hooks.mjs), which is the deployed site's answer for these made-up
    // ids: its tables are keyed by real ones.
    family: 'school-names',
    minCases: 56,
    modules: ['app/school.ts', 'data/closings.ts', 'data/school-day.ts'],
    cases: (site) => {
      const { schoolView, shownName, districtShown } = site['app/school.ts'];
      const { parseClosings } = site['data/closings.ts'];
      const { schoolStatus } = site['data/school-day.ts'];
      const file = parseClosings(fixture('schemas/examples/synthetic-closings.json'));
      const now = new Date(Date.parse('2027-01-12T12:00:00Z'));
      const zone = 'America/New_York';
      const status = schoolStatus({ school: 0, directory: file.directory, closings: file, covered: null, now, timeZone: zone });
      const forms = (name) => [name, `${name} - North Campus`, `${name} - `, ` - ${name}`, name.replace(/ /g, '  '), name.toUpperCase(), name.replace('School', 'Sch')];
      const cases = [];
      SYNTHETIC_DIRECTORY.ids.forEach((id, i) => {
        for (const raw of forms(SYNTHETIC_DIRECTORY.names[i])) {
          const record = { id, index: 0, name: raw, private: false, charter: false, virtual: false, district: null, street: null, city: null,
            state: 'GA', zip: null, county: null, grades: null, enrollment: null, phone: null, nearby: [], directory: file.directory };
          const view = schoolView({ id, hint: null, record, settled: true, status, outlook: null, zone, closings: file, names: null, now, timeZone: zone, season: null });
          cases.push(['school', id, raw, shownName(id, raw), view.name, view.campus]);
        }
      });
      SYNTHETIC_DIRECTORY.districts.ids.forEach((id, i) => {
        for (const raw of forms(SYNTHETIC_DIRECTORY.districts.names[i])) cases.push(['district', id, raw, districtShown(id, raw)]);
      });
      return cases;
    },
  },
  {
    // Where the map opens and how far it zooms and pans (M3 SPEC r6 2.5 and 4.3), for the
    // windows the app lays a map out in: each row of ios/tools/map-windows.json, then the same
    // windows with no insets.
    // ["window", width, height, top, leading, bottom, trailing, limits]: viewLimits(size,
    //   insets) with no place near (the site's default), its leading inset the site's left
    //   and its trailing the site's right. limits is {fit, home: [zoom, lon, lat], minZoom,
    //   maxZoom, area: [x0, y0, x1, y1] in world units, areaDegrees: [west, south, east, north]
    //   (the area's corners by the site's own lngFromMercatorX and latFromMercatorY), frame:
    //   [width, height, dx, dy]}.
    // ["view", window, zoom, lon, lat, [zoom, lon, lat]]: constrainView(that window's limits,
    //   the view), the window by its place among the "window" cases. MAP_VIEW_ZOOMS by
    //   MAP_VIEW_CENTERS for each window, then three views no camera can be (MAP_VIEW_ODD).
    // ["near", window, lon, lat, home]: viewLimits' home view for the window with a place near
    //   it: the area around the place, or the national view for one off the US (nearUs).
    // Every degree and zoom an answer holds is rounded to MAP_VIEW_DEGREES and every world
    // unit to MAP_VIEW_WORLD, by Math.round, as the tests round the app's own: a hundredth of
    // a point at the deepest zoom (16) or finer. The two machines' math libraries (V8's here,
    // the C library's under Swift) may differ in a number's last bit, which never shows at
    // that size. The inputs are short decimals, given to both exactly as written.
    family: 'map-view',
    minCases: 320,
    maxBytes: 25_000,
    modules: ['map/basemap/limits.ts', 'map/glow/mercator.ts'],
    cases: (site) => {
      const { viewLimits, constrainView } = site['map/basemap/limits.ts'];
      const { lngFromMercatorX, latFromMercatorY } = site['map/glow/mercator.ts'];
      const degrees = (value) => Math.round(value * MAP_VIEW_DEGREES) / MAP_VIEW_DEGREES;
      const world = (value) => Math.round(value * MAP_VIEW_WORLD) / MAP_VIEW_WORLD;
      const view = (camera) => [degrees(camera.zoom), degrees(camera.lon), degrees(camera.lat)];
      const rows = mapWindows();
      const windows = [...rows, ...rows.map((row) => ({ ...row, top: 0, leading: 0, bottom: 0, trailing: 0 }))];
      const cases = [];
      const limitsOf = [];
      for (const w of windows) {
        const limits = viewLimits({ width: w.width, height: w.height }, { top: w.top, right: w.trailing, bottom: w.bottom, left: w.leading });
        limitsOf.push(limits);
        const { area, frame } = limits;
        cases.push(['window', w.width, w.height, w.top, w.leading, w.bottom, w.trailing, {
          fit: view(limits.fit),
          home: view(limits.home),
          minZoom: degrees(limits.minZoom),
          maxZoom: degrees(limits.maxZoom),
          area: [world(area.x0), world(area.y0), world(area.x1), world(area.y1)],
          areaDegrees: [degrees(lngFromMercatorX(area.x0)), degrees(latFromMercatorY(area.y1)), degrees(lngFromMercatorX(area.x1)), degrees(latFromMercatorY(area.y0))],
          frame: [frame.width, frame.height, frame.dx, frame.dy],
        }]);
      }
      limitsOf.forEach((limits, index) => {
        const views = [];
        for (const zoom of MAP_VIEW_ZOOMS) for (const [lon, lat] of MAP_VIEW_CENTERS) views.push({ zoom, lon, lat });
        views.push(...MAP_VIEW_ODD);
        for (const one of views) {
          cases.push(['view', index, num(one.zoom), num(one.lon), num(one.lat), view(constrainView(limits, { lat: one.lat, lon: one.lon, zoom: one.zoom }))]);
        }
      });
      windows.forEach((w, index) => {
        for (const [lon, lat] of MAP_VIEW_NEAR) {
          const { home } = viewLimits({ width: w.width, height: w.height }, { top: w.top, right: w.trailing, bottom: w.bottom, left: w.leading }, { lat, lon });
          cases.push(['near', index, lon, lat, view(home)]);
        }
      });
      return cases;
    },
  },
  {
    // The light the lit schools are drawn as (map/glow/curves.ts, region.ts, pack.ts).
    // ["frame", width, height, pixels a point, zoom, gray or null, answers]: one picture's; the pixels a point its light is
    //   gathered on and that picture's size as GlowLayer.ts beginFrame has them (restated: its lines are held), then the style
    //   by zoom, one light's shape, the steps of the bloom and the blend's blur, the grain's share and a lone light's peaks;
    // ["box", matrix, bounds, scale, size, reach, box], ["halved", box, from, to, box], ["blurred", box, size, radius, across, down]:
    //   where the blur runs; null where it cannot be told;
    // ["pack", [[lon, lat, status]...], [[x, y, status]...]]: the lights in the order packed, each at its two halves' sum.
    // Numbers are rounded to 12 digits: the engines' own exponentials may differ in the last ones.
    family: 'map-glow',
    minCases: 140,
    maxBytes: 160_000,
    modules: ['map/glow/curves.ts', 'map/glow/region.ts', 'map/glow/pack.ts', 'map/glow/mercator.ts'],
    cases: (site) => {
      const glow = site['map/glow/curves.ts'];
      const { targetBox, levelBox, blurBoxes } = site['map/glow/region.ts'];
      const { packPoints, STRIDE_FLOATS, OFFSET_STATUS, STRIDE_BYTES } = site['map/glow/pack.ts'];
      const { mercatorXFromLng, mercatorYFromLat, worldSizePx } = site['map/glow/mercator.ts'];
      restated(GLOW_LAYER, "the light's pixels a point", GLOW_TARGET);
      restated(GLOW_LAYER, "the light picture's size", GLOW_SIZE);
      restated(GLOW_LAYER, 'the room round it', GLOW_GUARD);
      restated(GLOW_LAYER, 'its most pixels', GLOW_LARGEST);
      const short = (value) => Number(value.toPrecision(12));
      const list = (values) => values.map(short);
      const cases = [];
      for (const [width, height, ratio] of MAP_GLOW_WINDOWS) {
        const [w, h] = [width + 96, height + 96];
        const t = Math.min(glow.LIGHT_RESOLUTION_CAP, ratio, Math.max(Math.min(1, ratio), Math.sqrt((3200 * 2000) / (w * h))));
        const size = [Math.max(1, Math.ceil(w * t)), Math.max(1, Math.ceil(h * t))];
        for (const zoom of MAP_GLOW_ZOOMS) {
          for (const gray of width === 402 ? MAP_GLOW_GRAYS : [MAP_GLOW_GRAYS[0]]) {
            const style = glow.glowStyleAtZoom(zoom, gray ?? undefined, t);
            const kernel = glow.kernelUniforms(style, t);
            const plan = glow.bloomPlan(style, t, Math.min(...size));
            const { blur } = plan;
            cases.push(['frame', width, height, ratio, zoom, gray, {
              target: [short(t), ...size, short((width * t) / size[0]), short((height * t) / size[1])],
              style: list([style.sizeScale, style.coreSigmaPx, style.coreFocus, style.coreShare, style.denseShare, style.gain, style.haloRadiusPx, style.haloEnergy, style.blend, style.blendSigmaPx, style.floorGain, style.floorKnee, style.glyphOpacity, style.glyphRadiusPx]),
              light: list([kernel.radius, kernel.coreFalloff, kernel.coreWeight, kernel.haloFalloff, kernel.haloWeight, kernel.hole]),
              bloom: list(plan.weights),
              blur: blur === null ? null : list([blur.level, blur.sigmaTexels, blur.radius, blur.weight, blur.floorGain, blur.floorKnee]),
              dense: short(glow.denseShareAt(style, t)),
              peaks: list([glow.fieldPeak(style), kernel.coreWeight * style.gain, glow.fieldReachPx(style) * t]),
            }]);
          }
        }
      }
      // Where the blur runs: over a storm, one school, a camera that looks down a slope, and one that has a corner behind it.
      const camera = (lon, lat, zoom, width, height, slope = 0) => {
        const [x, y, world] = [mercatorXFromLng(lon), mercatorYFromLat(lat), worldSizePx(zoom)];
        const [sx, sy] = [(2 * world) / width, (-2 * world) / height];
        return list([sx, 0, 0, 0, 0, sy, 0, slope * world, 0, 0, 1, 0, -sx * x, -sy * y, 0, 1 - slope * world * y]);
      };
      const area = (west, south, east, north) => list([mercatorXFromLng(west), mercatorYFromLat(north), mercatorXFromLng(east), mercatorYFromLat(south)]);
      const sizes = [[996, 1940], [498, 970], [249, 485], [125, 243]];
      const shares = [0.8072, 0.901];
      for (const [matrix, bounds, reach] of [
        [camera(-90, 40, 4, 402, 874), area(-93, 38, -86, 43), 6],
        [camera(-90, 40, 7, 402, 874), area(-93, 38, -86, 43), 9],
        [camera(-90, 40, 6, 402, 874), area(-90.2, 40.1, -90.2, 40.1), 4.5],
        [camera(-120, 47, 5, 402, 874), area(-93, 38, -86, 43), 4.5],
        [camera(-90, 40, 4, 402, 874, 0.0004), area(-93, 38, -86, 43), 6],
        [camera(-90, 40, 6, 402, 874, 0.02), area(-93, 38, -86, 43), 6],
      ]) {
        let box = targetBox(bounds, matrix, shares, sizes[0], reach);
        cases.push(['box', matrix, bounds, shares, sizes[0], reach, box]);
        for (let i = 1; i < sizes.length && box !== null; i++) {
          const next = levelBox(box, sizes[i - 1], sizes[i]);
          cases.push(['halved', box, sizes[i - 1], sizes[i], next]);
          box = next;
        }
        if (box !== null) {
          const both = blurBoxes(box, sizes[3], 7);
          cases.push(['blurred', box, sizes[3], 7, both.across, both.down]);
        }
      }
      // Every status in turn, two at one place, and the ends of the world.
      const lights = [[-93.1, 44.9, 0], [-87.65, 41.85, 1], [-87.65, 41.85, 0], [-157.86, 21.31, 3], [-71.06, 42.36, 2], [-149.9, 61.2, 3], [-80.19, 25.76, 0], [-104.99, 39.74, 1], [180, 85, 2], [-180, -85, 2]];
      const packed = packPoints({ lngLat: Float64Array.from(lights.flatMap(([lon, lat]) => [lon, lat])), status: Uint8Array.from(lights.map((light) => light[2])) }, { originMs: 0, nowMs: 0 });
      const floats = new Float32Array(packed.bytes.buffer, packed.bytes.byteOffset, packed.count * STRIDE_FLOATS);
      cases.push(['pack', lights, lights.map((_, i) => [short(floats[i * STRIDE_FLOATS] + floats[i * STRIDE_FLOATS + 2]), short(floats[i * STRIDE_FLOATS + 1] + floats[i * STRIDE_FLOATS + 3]), packed.bytes[i * STRIDE_BYTES + OFFSET_STATUS]])]);
      return cases;
    },
  },
  {
    // What a tap on the map does (map/school-taps.ts tapAction), a finger's, with the marks as big
    // as the app draws them: school-taps.ts asks the modules that draw the site's for their sizes, and
    // node-hooks.mjs answers it with these.
    // ["marks", light, dot, reach]: TAP_LIGHT, TAP_DOT, and the site's reach for a finger;
    // ["window", width, height, top, leading, bottom, trailing];
    // ["tap", window, zoom, lon, lat, lights, dots, does]: the window by its place among those cases,
    //   the finger's place, the lit schools as [status, lon, lat] and the others as [lon, lat], each
    //   school by its place in the two lists together. does is null, ["open", school], or ["zoom", zoom,
    //   lon, lat]: the camera drillView gives for the free part of the window, held to the window's
    //   limits by constrainView as the site's map holds every camera, rounded to MAP_VIEW_DEGREES.
    family: 'map-tap',
    minCases: 480,
    maxBytes: 70_000,
    modules: ['map/school-taps.ts', 'map/basemap/ids.ts', 'map/basemap/limits.ts', 'map/glow/mercator.ts'],
    cases: (site) => {
      const { HIT_RADIUS, tapAction } = site['map/school-taps.ts'];
      const { BASEMAP_IDS, SCHOOL_LIT_STATE, SCHOOL_COVERED_STATE } = site['map/basemap/ids.ts'];
      const { viewLimits, constrainView } = site['map/basemap/limits.ts'];
      const { mercatorXFromLng, mercatorYFromLat, lngFromMercatorX, latFromMercatorY } = site['map/glow/mercator.ts'];
      const sizeAt = (stops, zoom) => {
        if (zoom <= stops[0][0]) return stops[0][1];
        for (let i = 1; i < stops.length; i += 1) {
          const [low, small] = stops[i - 1];
          const [high, big] = stops[i];
          if (zoom <= high) return small + ((big - small) * (zoom - low)) / (high - low);
        }
        return stops[stops.length - 1][1];
      };
      globalThis.snowlightTapMarks = {
        litRadius: (zoom) => sizeAt(TAP_LIGHT, zoom),
        schoolDotRadius: (zoom) => sizeAt(TAP_DOT, zoom),
        schoolDotOpacity: (zoom) => (zoom >= TAP_DOT[0][0] ? 1 : 0),
        // The app takes no tap on the dust, the faint dots further out than the archive's, and draws no school's name.
        schoolDustOpacity: () => 0,
        schoolNameOpacity: () => 0,
      };
      const degrees = (value) => Math.round(value * MAP_VIEW_DEGREES) / MAP_VIEW_DEGREES;
      const place = (value) => Math.round(value * 1e6) / 1e6;
      const cases = [['marks', TAP_LIGHT, TAP_DOT, HIT_RADIUS.touch], ...TAP_WINDOWS.map((row) => ['window', ...row])];
      TAP_WINDOWS.forEach(([width, height, top, leading, bottom, trailing], window) => {
        const limits = viewLimits({ width, height }, { top, right: trailing, bottom, left: leading });
        for (const zoom of TAP_ZOOMS) {
          TAP_SCENES.forEach((scene, turn) => {
            const [lon, lat] = TAP_SPOTS[turn % TAP_SPOTS.length];
            const scale = 512 * 2 ** zoom;
            const at = (dx, dy) => [place(lngFromMercatorX(mercatorXFromLng(lon) + dx / scale)), place(latFromMercatorY(mercatorYFromLat(lat) + dy / scale))];
            const lights = scene.filter(([, , status]) => status !== null).map(([dx, dy, status]) => [status, ...at(dx, dy)]);
            const dots = scene.filter(([, , status]) => status === null).map(([dx, dy]) => at(dx, dy));
            const all = [...lights.map(([, x, y]) => [x, y]), ...dots];
            const idOf = (index) => `9999990000${String(index).padStart(2, '0')}`;
            // The map with the finger's place in the middle of the window.
            const map = {
              getZoom: () => zoom,
              getMaxZoom: () => limits.maxZoom,
              getContainer: () => ({ clientWidth: width, clientHeight: height }),
              getLayer: (id) => (id === BASEMAP_IDS.schoolDots ? {} : undefined),
              project: ([x, y]) => ({ x: width / 2 + (mercatorXFromLng(x) - mercatorXFromLng(lon)) * scale, y: height / 2 + (mercatorYFromLat(y) - mercatorYFromLat(lat)) * scale }),
              unproject: ([x, y]) => ({ lng: lngFromMercatorX(mercatorXFromLng(lon) + (x - width / 2) / scale), lat: latFromMercatorY(mercatorYFromLat(lat) + (y - height / 2) / scale) }),
              queryRenderedFeatures: () =>
                all.map(([x, y], index) => ({
                  properties: { id: idOf(index), name: '' },
                  geometry: { type: 'Point', coordinates: [x, y] },
                  state: {
                    [SCHOOL_LIT_STATE]: index < lights.length,
                    [SCHOOL_COVERED_STATE]: index >= lights.length && lights.some(([, a, b]) => a === x && b === y),
                  },
                })),
            };
            const lit = {
              ids: lights.map((_, index) => idOf(index)),
              names: lights.map(() => ''),
              status: lights.map(([status]) => status),
              lngLat: lights.flatMap(([, x, y]) => [x, y]),
            };
            const area = { left: leading, top, right: width - trailing, bottom: height - bottom };
            const action = tapAction(map, { x: width / 2, y: height / 2 }, HIT_RADIUS.touch, lit, area);
            let does = null;
            if (action?.kind === 'open') does = ['open', Number(action.school.id.slice(-2))];
            if (action?.kind === 'zoom') {
              const view = constrainView(limits, action.view);
              does = ['zoom', degrees(view.zoom), degrees(view.lon), degrees(view.lat)];
            }
            cases.push(['tap', window, zoom, lon, lat, lights, dots, does]);
          });
        }
      });
      delete globalThis.snowlightTapMarks;
      return cases;
    },
  },
  {
    // The map's lights, the days it names and its credit, over the made-up directory
    // LIGHT_PLACES. The kinds of case:
    // ["points", base64, read]: parsePoints (data/directory.ts) of these bytes for LIGHT_META:
    //   [each longitude and latitude in millionths, each district], or null;
    // ["stamp", stamp]: the directory every case is of;
    // ["file", key, file]: a closings file, whole;
    // ["zones", key, file]: a predictions file, whole, of which the zones are read; or null for
    //   none had (the site's `unread`);
    // ["lights", file, zones, now, [schools, statuses], counts, days, words]: what
    //   lightAndSee (data/closings.ts) lights, countStatuses of it, the days shown (map-day.ts
    //   shownDays) for the zones data/live.ts planFor names, each [day, zones, today], and
    //   the site's day line for them for a visitor with no clock (copy-format.ts mapDays);
    // ["credit", html, html]: the street tiles' credit and the school heights'.
    family: 'map-lights',
    minCases: 150,
    maxBytes: 60_000,
    modules: ['data/closings.ts', 'data/map-day.ts', 'data/directory.ts', 'copy-format.ts', 'map/basemap/attribution.ts', 'map/basemap/openfreemap.ts'],
    cases: (site) => {
      const { parseClosings, lightAndSee, countStatuses, decodeDay } = site['data/closings.ts'];
      const { parsePredictions, zonesOf, zonesFor, zoneOf, shownDays, regionOf, UNREAD_ZONE } = site['data/map-day.ts'];
      const { parsePoints, createDirectory, sameDirectory } = site['data/directory.ts'];
      const { format } = site['copy-format.ts'];
      const cases = [];
      const good = pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length);
      const whole = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const variants = [
        good,
        Buffer.alloc(0),
        good.subarray(0, 15),
        good.subarray(0, good.length - 1),
        Buffer.concat([good, Buffer.from([0])]),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.write('SLPX', 0, 'latin1')),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.writeUInt16LE(2, 4)),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.writeUInt16LE(14, 6)),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length + 1),
        pointsBytes(LIGHT_PLACES.slice(1), LIGHT_ZONES.length),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.writeUInt32LE(LIGHT_ZONES.length, 16 + 8)),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.writeInt32LE(180000001, 16)),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.writeInt32LE(-180000000, 16)),
        pointsBytes(LIGHT_PLACES, LIGHT_ZONES.length, (b) => void b.writeInt32LE(90000001, 20)),
      ];
      for (const bytes of variants) {
        const read = parsePoints(whole(bytes), LIGHT_META);
        cases.push(['points', bytes.toString('base64'), read === null ? null : [[...read.e6], [...read.district]]]);
      }
      cases.push(['stamp', LIGHT_STAMP]);
      const directory = createDirectory(LIGHT_META, parsePoints(whole(good), LIGHT_META));
      const every = LIGHT_PLACES.map((_, i) => [i, i % 4]);
      const file = (days, directoryStamp = LIGHT_STAMP) => ({ schema_version: 1, generated_at: '2027-01-12T11:55:00Z', directory: directoryStamp, days });
      const files = {
        storm: file([lightDay('2027-01-12', every), lightDay('2027-01-13', [[0, 1], [3, 0], [6, 2], [8, 3]]), lightDay('2027-01-14', [[1, 0]])]),
        one: file([lightDay('2027-01-12', [[2, 0]])]),
        quiet: file([]),
        later: file([lightDay('2027-01-19', [[2, 0]])]),
        broken: file([lightDay('2027-01-12', [[2, 0], [LIGHT_PLACES.length, 0]])]),
        other: file([lightDay('2027-01-12', every)], { ...LIGHT_STAMP, generated_on: '2027-01-11' }),
      };
      for (const [key, value] of Object.entries(files)) cases.push(['file', key, value]);
      const calm = { state: 'no_threat' };
      const zonesFile = (directoryStamp = LIGHT_STAMP) => ({
        schema_version: 1,
        generated_at: '2027-01-12T11:50:00Z',
        directory: directoryStamp,
        days: ['2027-01-12'],
        districts: LIGHT_ZONES.map((zone, district) => ({ district, time_zone: zone, days: [calm] })),
        schools: [{ school: 9, zone: 0, days: [0] }],
        outlooks: [calm],
        zones: ['America/New_York'],
      });
      const mainland = zonesFile();
      mainland.districts = mainland.districts.slice(0, 5);
      const zones = { all: zonesFile(), mainland, other: zonesFile({ ...LIGHT_STAMP, schools: 12 }), unread: null };
      for (const [key, value] of Object.entries(zones)) cases.push(['zones', key, value]);
      const instants = new Set();
      for (let at = Date.parse('2027-01-12T00:00:00Z'); at < Date.parse('2027-01-14T00:00:00Z'); at += 3 * HOUR_MS) instants.add(at);
      for (const zone of LIGHT_ZONES) for (const minute of [-1, 0]) instants.add(atLocal('2027-01-12', 15 * 60 + 30 + minute, zone));
      const storm = [...instants].sort((a, b) => a - b);
      const few = ['2027-01-12T11:55:00Z', '2027-01-12T21:00:00Z', '2027-01-13T05:30:00Z'].map((text) => Date.parse(text));
      const one = (fileKey, zonesKey, at) => {
        const closings = parseClosings(copyOf(files[fileKey]));
        if (closings === null) throw new Stop(EXIT_CANNOT_LOAD, `map-lights: the site does not read the closings file '${fileKey}'`);
        const predictions = zones[zonesKey] === null ? null : parsePredictions(copyOf(zones[zonesKey]));
        if (zones[zonesKey] !== null && predictions === null) throw new Stop(EXIT_CANNOT_LOAD, `map-lights: the site does not read the predictions file '${zonesKey}'`);
        const told = predictions === null ? undefined : zonesOf(predictions);
        const now = new Date(at);
        const lit = lightAndSee(closings, directory, { now, previous: null, bornMs: 0, zones: told ?? null, unread: told === undefined }).lit;
        // planFor's own list (data/live.ts), whose parts are inputs here. It reads the zones of
        // the listed schools only where the file, the zones and the directory are one another's.
        const ours = sameDirectory(directory, closings.directory) && (told === undefined || zonesFor(told, closings.directory));
        const listed = ours ? closings.days.flatMap((group) => [...decodeDay(group).schools]) : [];
        const unzoned = told !== undefined && listed.some((school) => school < directory.count && zoneOf(told, school, directory.district[school]) === null);
        const named = told === undefined ? [UNREAD_ZONE] : unzoned || told.names.length === 0 ? [...told.names, null] : told.names;
        const days = shownDays(now, named);
        const words = format.mapDays(days.map((shown) => ({ day: shown.day, regions: shown.zones.map(regionOf), today: shown.today })), null);
        cases.push(['lights', fileKey, zonesKey, at, [[...lit.schools], [...lit.status]], countStatuses(lit), days.map((shown) => [shown.day, [...shown.zones], shown.today]), words]);
      };
      for (const at of storm) for (const key of ['all', 'mainland', 'unread']) one('storm', key, at);
      for (const at of few) {
        one('storm', 'other', at);
        for (const fileKey of ['one', 'quiet', 'later', 'broken', 'other']) for (const key of ['all', 'mainland', 'unread']) one(fileKey, key, at);
      }
      cases.push(['credit', site['map/basemap/openfreemap.ts'].OPENFREEMAP_ATTRIBUTION, site['map/basemap/attribution.ts'].TERRAIN_ATTRIBUTION]);
      return cases;
    },
  },
  {
    // The chance section's headline (web/src/app/chance.ts chanceView), for the app's My
    // School (route-to-phone step 1a): of all the section says, the four answers the app
    // reads, over the pipeline's examples predictions file around its generated_at; the same
    // file stamped two hours later ("late"), whose 90 minutes hold the buses (7:00 AM in
    // Chicago) and 7:30 AM; the golden file, of another directory (no section); and one-change
    // mutations at the bounds of the number and of the late start's line. The school is
    // always of the tour fixtures' directory, the examples file's own. The kinds of case:
    // ["directory", stamp]: the directory every case's school is of;
    // ["file", key, path, base, changes]: a predictions file (withChanges): a copy by its path
    //   under Fixtures/site/ (base null, changes empty), or the file `base` names with each
    //   change [keys and positions, value] made to a copy of it (path null);
    // ["answer", index, answer]: every distinct answer once: null where the site gives no
    //   chance section, else [day, number, meaning, delay];
    // ["case", file, district, school, now, decidedToday, decidedTomorrow, viewer, answer]:
    //   chanceView({outlook, decided, status: [], the district's or the private school's own
    //   name (ownDistrict, ownSchool) and state, closings: null, names: null, now, timeZone:
    //   viewer}) with outlook = schoolOutlook({district, school, directory, shipped: true,
    //   predictions: the file, now}). The viewer's zone never reaches the four answers; two
    //   are given to show it.
    family: 'chance-view',
    minCases: 600,
    maxBytes: 60_000,
    modules: ['app/chance.ts', 'app/school.ts', 'data/school-day.ts', 'data/map-day.ts'],
    cases: (site) => {
      const { chanceView } = site['app/chance.ts'];
      const { ownDistrict, ownSchool } = site['app/school.ts'];
      const { schoolOutlook } = site['data/school-day.ts'];
      const { parsePredictions } = site['data/map-day.ts'];

      const EXAMPLES = 'schemas/examples/synthetic-predictions.json';
      const GOLDEN_FILE = 'predict/golden/synthetic_predictions.json';
      const examples = fixture(EXAMPLES);
      const today = (key) => ['districts', 0, 'days', 0, key];
      /** Every file by key: [path, base, changes], and its JSON. */
      const files = new Map([
        ['examples', { line: [EXAMPLES, null, []], raw: examples }],
        ['golden', { line: [GOLDEN_FILE, null, []], raw: fixture(GOLDEN_FILE) }],
      ]);
      const add = (key, changes) => files.set(key, { line: [null, 'examples', changes], raw: withChanges(examples, changes) });
      add('late', [[['generated_at'], '2027-01-12T13:00:00Z']]);
      for (const p of [0.01, 0.99]) add(`chance ${p}`, [[today('p_no_school'), p]]);
      for (const p of [0, 0.004, 0.0049999999, 0.005, 1]) add(`delay ${p}`, [[today('p_delay'), p]]);
      const parsed = new Map([...files].map(([key, { raw }]) => [key, parsePredictions(copyOf(raw))]));
      for (const key of ['examples', 'late']) {
        if (parsed.get(key) === null) throw new Stop(EXIT_CANNOT_LOAD, `chance-view: the site refuses the ${key} file`);
      }

      // The ways today and tomorrow can be decided. Both decided gives no chance on any file,
      // so that pair is asked at each unit's two generated_at times only.
      const DECIDED = [[false, false], [true, false], [false, true]];
      const BOTH = [[true, true]];
      const VIEWERS = ['America/New_York', 'Pacific/Honolulu'];
      // The units with an outlook: the two districts and the two private schools; and three
      // with none: a district past the list, a public school's position, a position past it.
      const UNITS = [[0, null], [1, null], [null, 4], [null, 5]];
      const NONE = [[2, null], [null, 0], [null, 6]];
      const naming = ([district, school]) => {
        if (district === 1) return ownDistrict('0000002', 'Synthetic District Two');
        if (district !== null) return ownDistrict('0000001', 'Synthetic District One');
        return { district: ownSchool(school === 5 ? 'Synthetic Private School F' : 'Synthetic Private School E'), state: 'GA' };
      };
      const answers = answerTable();
      const caseLines = [];
      let said = 0;
      const one = (key, unit, now, pairs = DECIDED) => {
        const file = parsed.get(key);
        const [district, school] = unit;
        for (const [decidedToday, decidedTomorrow] of pairs) {
          for (const viewer of VIEWERS) {
            const at = new Date(now);
            const outlook = schoolOutlook({ district, school, directory: TOUR_DIRECTORY, shipped: true, predictions: file, now: at });
            const view = chanceView({
              outlook,
              decided: { today: decidedToday, tomorrow: decidedTomorrow },
              status: [],
              ...naming(unit),
              closings: null,
              names: null,
              now: at,
              timeZone: viewer,
              steps: null,
            });
            const shown = view === null ? null : [view.day, view.number, view.meaning, view.delay];
            if (shown !== null) said += 1;
            caseLines.push(['case', key, district, school, now, decidedToday, decidedTomorrow, viewer, answers.index(shown)]);
          }
        }
      };
      const at = (text) => Date.parse(text);
      const EX = at(examples.generated_at);
      const LATE = at('2027-01-12T13:00:00Z');
      // Around the examples file's generated_at, and each of its two gates (15 minutes ahead,
      // 90 minutes old) and 1 ms past each.
      const aroundExamples = [-20, -15, -10, -5, 0, 15, 30, 45, 55, 75, 85, 90].map((minutes) => EX + minutes * MINUTE_MS);
      aroundExamples.push(EX - 15 * MINUTE_MS - 1, EX + 90 * MINUTE_MS + 1);
      // The late file: across the buses of district 0's today (13:00Z, 7:00 AM in Chicago) and
      // 7:30 AM in Chicago (13:30Z), and its 90 minutes' end.
      const acrossTheMorning = ['12:59:59.999', '13:00:00.000', '13:00:00.001', '13:29:59.999', '13:30:00.000', '13:30:00.001', '14:30:00.000', '14:30:00.001'].map(
        (time) => at(`2027-01-12T${time}Z`),
      );
      for (const unit of UNITS) {
        for (const now of aroundExamples) one('examples', unit, now);
        for (const now of acrossTheMorning) one('late', unit, now);
        one('examples', unit, EX, BOTH);
        one('late', unit, LATE, BOTH);
      }
      for (const unit of NONE) {
        one('examples', unit, EX);
        one('late', unit, LATE);
      }
      // Another directory: the golden file's stamp is not the school's.
      one('golden', [0, null], at(parsed.get('golden')?.generated_at ?? '2026-01-07T02:15:00Z'));
      one('golden', [0, null], EX);
      // The bounds of the number and of the late start's line, for district 0's today.
      for (const key of files.keys()) {
        if (key.startsWith('chance ') || key.startsWith('delay ')) one(key, [0, null], EX + 55 * MINUTE_MS, [[false, false], [true, false]]);
      }
      if (said < 300) throw new Stop(EXIT_DIFFERS, `chance-view: ${said} cases give a chance, fewer than 300`);
      say(`chance-view: ${caseLines.length} cases, ${said} giving a chance, ${answers.size} distinct answers, ${files.size} files`);
      return [
        ['directory', TOUR_DIRECTORY],
        ...[...files].map(([key, { line }]) => ['file', key, ...line]),
        ...answers.lines(),
        ...caseLines,
      ];
    },
  },
  {
    // The chance's details (R36, lane CHANCE): what the site's chance section says beyond its
    // headline, as far as the app draws it: what moved the chance (web/src/app/chance.ts
    // `movedView`), the night's chart (web/src/data/night.ts through `chanceView`'s `chart`) and
    // the why in plain words (`whyView`), with no directory read (names: null, LR-18), the district
    // named whole. The standing file is a made-up one, of the pipeline's example with its rows
    // replaced; a storm-class day the district's own past did not move is asked of the site with none
    // (steps: null), as the app says such a day from the predictions file alone. While the night's chart shows, the
    // snow's reason leaves its amount to it, as chanceView's `partsWith` says it; the rest of
    // what the site's own timeline and hourly chart already say is said by the why here, since
    // the app draws neither. The files are the pipeline's examples file with one day's parts
    // replaced: every kind of base, reason and forecast step the contract has, in made-up sums,
    // and the ways each is refused. The kinds of case:
    // ["directory", stamp]; ["file", key, path, base, changes]; ["answer", index, answer], as in
    //   chance-view; ["viewers", zone, zone]: the readers' zones, once for all the cases;
    // ["standing", key, path, base, changes], as "file"; ["past", index, standing or null, [days,
    //   none, home, near] or null, told]: what is known of the district's own past;
    // ["case", file, district, school, now, decidedToday, viewer's place in "viewers", answer, state, past]: null where the site
    //   gives no chance, else [moved, night, why]: moved a text or null; night null, or [start,
    //   end, least, low, high, first, last, the chart's summary, its key's texts, until, the
    //   countdown to its end]; why null, or [title, headline, rows, still, total's label,
    //   total's number], a row [key, number, points, title, text, parts, holds], a part [label,
    //   number].
    family: 'chance-details',
    minCases: 350,
    // 250,000 until the site's chance.ts came to load its school calendar: one more file named in
    // `made_from`, with no case added, took it 60 bytes past that.
    // 420,000 with the day after a winter closing by its forecast high, the watches, and the days after days off.
    // 740,000 with the other states' own records and what a district did before.
    // 840,000 with the extreme cold warning days' own starts.
    maxBytes: 840_000,
    modules: ['app/chance.ts', 'data/school-day.ts', 'data/map-day.ts', 'data/night.ts', 'copy-chance.ts'],
    cases: (site) => {
      const { chanceView, headlineDay, movedView, whyView, NOTHING_SAID } = site['app/chance.ts'];
      const { schoolOutlook } = site['data/school-day.ts'];
      const { parsePredictions } = site['data/map-day.ts'];
      const { nightShows } = site['data/night.ts'];
      const { chanceFormat } = site['copy-chance.ts'];
      const EXAMPLES = 'schemas/examples/synthetic-predictions.json';
      const examples = fixture(EXAMPLES);
      const files = new Map([['examples', { line: [EXAMPLES, null, []], raw: examples }]]);
      const TODAY = ['districts', 0, 'days', 0];
      const TOMORROW = ['districts', 0, 'days', 1];
      const plus = (key, changes) => files.set(key, { line: [null, 'examples', changes], raw: withChanges(examples, changes) });
      /** A day whose chance is its sum's. */
      const dayOf = (why, more = {}) => {
        const sum = why.base.points + (why.reasons ?? []).reduce((all, one) => all + one.points, 0);
        return JSON.parse(JSON.stringify({ state: 'forecast', p_no_school: Math.min(99, Math.max(1, sum)) / 100, p_delay: 0, reasons: [], why, ...more }));
      };

      // Every base, bare and with a reason after it.
      const base = (kind, points, more = {}) => ({ kind, points, ...more });
      const snow = (points, more = {}) => ({ kind: 'snow_total', points, low: 3, high: 5, overnight: false, at: '2027-01-12T06:00:00Z', ...more });
      const chill = (points, feels_like = -4) => ({ kind: 'wind_chill', points, feels_like });
      const ice = (points, inches = 0.2) => ({ kind: 'ice', points, inches, at: '2027-01-12T06:00:00Z' });
      const ALERTS = ['winter_storm_warning', 'winter_weather_advisory', 'ice_storm_warning', 'blizzard_warning', 'extreme_cold_warning'];
      const WEATHERS = ['advisory', 'cold', 'lake_snow', 'tropical'];
      const DAY_AFTER_ALERTS = ['winter_storm_warning', 'ice_storm_warning', 'blizzard_warning'];
      const sums = [];
      for (const alert of ALERTS) sums.push({ base: base('alert', 41, { alert }) }, { base: base('class', 45, { alert }) });
      for (const weather of WEATHERS) sums.push({ base: base('similar_days', 12, { weather }) }, { base: base('class', 30, { weather }) });
      for (const scope of ['nearby', 'county', 'state', 'region', 'nation']) {
        sums.push({ base: base('pooled', 2, { scope }) }, { base: base('pooled', 7, { scope, of: 'private_schools' }) });
      }
      for (const points of [1, 5, 6, 14, 20, 32, 33, 40, 50, 60, 66, 98, 99]) {
        sums.push({ base: base('pooled', points, { scope: 'state', alert: 'winter_storm_warning' }) });
      }
      sums.push(
        { base: base('alert', 41, { alert: 'winter_storm_warning', borrowed: true }) },
        { base: base('similar_days', 3) },
        { base: base('similar_days', 9, { borrowed: true, live: true }) },
        { base: base('day_after', 4) },
        { base: base('day_after', 25, { live: true }), reasons: [snow(6)] },
        { base: base('day_after', 25), alert_out: true },
        { base: base('day_after', 25), alert_out: true, reasons: [ice(3)] },
        { base: base('pooled', 2, { scope: 'state' }), alert_out: true },
        { base: base('pooled', 2, { scope: 'state' }), alert_out: true, reasons: [snow(4, { against: 'none' })] },
        { base: base('pooled', 2, { scope: 'state' }), reasons: [snow(4, { against: 'none' })] },
        { base: base('pooled', 2, { scope: 'state' }), reasons: [ice(4, null)] },
        { base: base('pooled', 12, { scope: 'state' }) },
        { base: base('state_record', 32, { state: 'MO' }) },
        { base: base('state_record', 32, { state: 'MO', borrowed: true }) },
        { base: base('state_record', 39, { state: 'MO', alert: 'winter_storm_warning', after: true }) },
        { base: base('state_record', 61, { state: 'MO', weather: 'advisory' }), reasons: [{ kind: 'trial', points: 5, state: 'MO', days: 3 }] },
        { base: base('state_record', 20, { state: 'MO', weather: 'cold', after: true }) },
        { base: base('state_record', 61, { state: 'MO', alert: 'ice_storm_warning', floor: 'advisory' }) },
        { base: base('state_record', 61, { state: 'MO', alert: 'blizzard_warning', floor: 'advisory', after: true }) },
        { base: base('state_record', 32, { state: 'MO', alert: 'blizzard_warning', floor: 'day_after' }) },
        { base: base('state_record', 32, { state: 'MO', weather: 'lake_snow', floor: 'day_after', borrowed: true }) },
        { base: base('class', 30, { alert: 'winter_storm_warning', of: 'private_schools' }) },
        { base: base('class', 30, { alert: 'winter_storm_warning', of: 'private_schools' }), reasons: [snow(5)] },
        { base: base('class', 14, { weather: 'advisory', standing: 'more', usual: 22 }), reasons: [snow(-3, { against: 'here' })], snow: 0 },
        { base: base('class', 52, { alert: 'extreme_cold_warning', standing: 'fewer', usual: 30, tropical: true }) },
      );
      // The storm-class day's forecast step: each way the total was held, with the ice and the
      // cold joined and not, and each reason it is not in the chance.
      const storm = base('class', 45, { alert: 'winter_storm_warning' });
      for (const held of [undefined, 'low', 'high', 'cap', 'floor']) {
        sums.push(
          { base: storm, reasons: [snow(12, { against: 'here' })], snow: 5.63, held },
          { base: storm, reasons: [snow(-8, { against: 'here' })], snow: 0.44, feels: -3, held },
          { base: storm, reasons: [snow(6, { against: 'here' }), ice(4), chill(3)], snow: 7, ice: 0.155, feels: 4, held },
          { base: storm, reasons: [snow(6, { against: 'here' }), ice(4)], snow: 1, ice: 1, held },
          { base: storm, reasons: [ice(4), chill(2, 9)], snow: 0, ice: 0.02, feels: 9, held },
          { base: storm, reasons: [chill(3)], snow: 2.2, ice: 0, feels: 15, held },
          { base: storm, reasons: [], snow: 2.2, ice: 0.1, feels: -1, held },
          { base: storm, reasons: [snow(4, { against: 'here' }), chill(4)], snow: 3, feels: 2, held },
          { base: storm, reasons: [snow(-4, { against: 'here' }), chill(4)], snow: 3, feels: 2, held },
        );
      }
      for (let fc = 0; fc <= 9; fc += 1) sums.push({ base: storm, fc });
      sums.push(
        { base: storm, fc: 6, reasons: [{ kind: 'timing', points: 5, start: '2027-01-12T09:00:00Z', end: '2027-01-12T13:00:00Z' }] },
        { base: storm, fc: 1, snow: 2 },
        { base: storm, held: 'low' },
        { base: storm, snow: 3, feels: 40 },
        { base: storm, reasons: [ice(4)], snow: 3 },
        { base: storm, reasons: [snow(3, { against: 'here' }), { kind: 'said_open', points: -47 }], snow: 4 },
        { base: storm, reasons: [snow(3, { against: 'here' }), { kind: 'trial', points: 9, state: 'GA', days: 1 }], snow: 4 },
        { base: storm, reasons: [snow(13, { against: 'here' }), { kind: 'trial', points: -9, state: 'DC', days: 0, delay_before: 0.12 }], snow: 4 },
        { base: storm, reasons: [{ kind: 'trial', points: 9, state: 'ZZ', days: 12 }, snow(3)], snow: 4 },
        { base: base('class', 30, { weather: 'advisory' }), reasons: [{ kind: 'trial', points: 9, state: 'ZZ', days: 12 }] },
      );
      // Each line said one by one, on an ordinary day.
      const own = base('similar_days', 40);
      const line = (one) => sums.push({ base: own, reasons: [one] });
      for (const points of [7, -7]) {
        for (const against of ['storms', 'advisory', 'here', 'none']) {
          line(snow(points, { against }));
          line(snow(points, { against, low: null, high: null }));
        }
      }
      line(snow(7, { overnight: true, low: 1, high: 1 }));
      line(snow(-7, { low: 0, high: 0 }));
      line(snow(-7, { low: 0, high: 0, against: 'none' }));
      line(snow(7, { low: 0.5, high: 1, at: null }));
      line(snow(7, { low: 6, high: 5 }));
      line(chill(7, null));
      line(chill(-7));
      line(chill(7, 1));
      line(chill(7, -1));
      line(ice(7, 0.04));
      line(ice(7, null));
      line({ kind: 'ice', points: 7, inches: 1 });
      line({ kind: 'cold', points: 7, feels_like: 12 });
      line({ kind: 'sun', points: -7 });
      line({ kind: 'icy_roads', points: 7, inches: 8 });
      for (const at of ['2027-01-11T22:00:00Z', '2027-01-12T10:00:00Z', '2027-01-12T12:00:00Z', '2027-01-12T13:00:00Z', '2027-01-12T18:00:00Z']) {
        line({ kind: 'snow_stops', points: 7, at });
        line({ kind: 'snow_stops', points: -7, at });
      }
      for (const [start, end] of [['06', '09'], ['09', '12'], ['11', '14'], ['14', '16'], ['06', '18']]) {
        for (const kind of ['timing', 'snow_hours']) line({ kind, points: 7, start: `2027-01-12T${start}:00:00Z`, end: `2027-01-12T${end}:00:00Z` });
      }
      for (const status of [0, 1, 2, 3]) line({ kind: 'neighbors', points: 7, districts: [1], status });
      line({ kind: 'neighbors', points: -7, districts: [1], status: 0 });
      line({ kind: 'neighbors', points: 7, districts: [0], status: 0 });
      line({ kind: 'unknown', points: 7 });

      const day0 = examples.districts[0].days[0];
      // Today: a file made at 5 AM in Chicago, its buses at 7 AM.
      sums.forEach((why, at) => plus(`today ${at}`, [[TODAY, dayOf(why, { buses_at: day0.buses_at })]]));
      // The same with the day's alert over: one of each sentence that names it, in the site's
      // words. The days that never say it, and the test step's, are ChanceDetailsTests' own.
      const over = [
        { base: base('class', 45, { alert: 'winter_storm_warning' }) },
        { base: storm, fc: 6, reasons: [{ kind: 'timing', points: 5, start: '2027-01-12T09:00:00Z', end: '2027-01-12T13:00:00Z' }] },
        { base: base('alert', 41, { alert: 'winter_storm_warning' }) },
        { base: base('state_record', 20, { state: 'MO', weather: 'cold', after: true }) },
        { base: base('state_record', 61, { state: 'MO', alert: 'ice_storm_warning', floor: 'advisory' }) },
        { base: base('state_record', 32, { state: 'MO', alert: 'blizzard_warning', floor: 'day_after' }) },
      ];
      for (const why of over) {
        const at = sums.findIndex((one) => JSON.stringify(one) === JSON.stringify(why));
        const changes = [[[...TODAY, 'why', 'alert_over'], true]];
        files.set(`over ${at}`, { line: [null, `today ${at}`, changes], raw: withChanges(files.get(`today ${at}`).raw, changes) });
      }
      // The same, no buses, and a record to cite.
      const record = (statuses, more = {}) => ({
        proves: 'snow_total', inches: 6, days: statuses.map((status, at) => ({ day: `2025-01-0${at + 1}`, inches: 7, ...(status === null ? {} : { status }) })), ...more,
      });
      const cited = [[0], [null], [2], [0, 0], [null, 1], [2, 2, 2], [0, 2, null], [0, null, null]];
      cited.forEach((statuses, at) => {
        plus(`record ${at}`, [[TODAY, dayOf({ base: own, reasons: [snow(7)] }, { record: record(statuses) })]]);
        plus(`own record ${at}`, [[TODAY, dayOf({ base: own, reasons: [{ kind: 'record', points: 7 }] }, { record: record(statuses, { proves: 'record' }) })]]);
      });
      plus('no record', [[TODAY, dayOf({ base: own, reasons: [{ kind: 'record', points: 7 }] })]]);
      // A sum that does not make the chance is no why.
      plus('no sum', [[TODAY, { ...dayOf({ base: own }), p_no_school: 0.41 }]]);

      // The evening before: made at 7:37 PM in Chicago for the next day, with its night.
      const evening = (night, why, more = []) => [
        [['generated_at'], '2027-01-12T01:37:00Z'], [['days'], ['2027-01-11', '2027-01-12']], [['night_at'], '2027-01-12T00:00:00Z'],
        [TOMORROW, dayOf(why, { night, previous: { p_no_school: 0.41, at: '2027-01-11T23:00:00Z' } })], ...more,
      ];
      const LEAST = [0, 0.1, 0.4, 1.2, 2.4, 3.6, 4.1, 4.4, 4.5, 4.5, 4.6];
      const NIGHT = { least: LEAST, low: 4, high: 6, heavy: [2, 6] };
      const stormy = { base: storm, reasons: [snow(12, { against: 'here' })], snow: 5.6 };
      const nights = [
        NIGHT, { ...NIGHT, heavy: null }, { least: LEAST.map((n) => n / 4).map((n) => Math.round(n * 10) / 10), low: 0.9, high: 1.6, heavy: [2, 5] },
        { ...NIGHT, heavy: [2, 4] }, { ...NIGHT, low: 5 }, { ...NIGHT, high: 6.5 }, { ...NIGHT, least: LEAST.slice(1) }, { ...NIGHT, least: [...LEAST].reverse() },
        { ...NIGHT, low: 0, high: 0.8, least: LEAST.map(() => 0.1) },
      ];
      nights.forEach((night, at) => plus(`night ${at}`, evening(night, stormy)));
      plus('night, a calm day', evening(NIGHT, { base: base('pooled', 2, { scope: 'state' }), reasons: [snow(4, { against: 'here' })] }));
      plus('night, no comparison', evening(NIGHT, { base: base('pooled', 2, { scope: 'state' }), reasons: [snow(4, { against: 'none' })] }));
      plus('night, no comparison, less', evening(NIGHT, { base: own, reasons: [snow(-7, { against: 'none' })] }));
      plus('night, too old', evening(NIGHT, stormy, [[['night_at'], '2027-01-11T23:00:00Z']]));
      plus('no night time', evening(NIGHT, stormy, [[['night_at'], null]]));

      // What moved it: the run before at every distance the words know.
      const moves = ['2027-01-12T10:00:00Z', '2027-01-12T05:59:00Z', '2027-01-11T23:00:00Z', '2027-01-11T22:59:00Z', '2027-01-09T18:00:00Z', '2027-01-06T18:00:00Z', '2027-01-05T18:00:00Z', '2027-01-12T11:00:00Z'];
      moves.forEach((at, i) => plus(`moved ${i}`, [[[...TODAY, 'previous'], { at, p_no_school: [0.41, 0.62, 0.624, 0.99, 0.01][i % 5] }]]));

      // Days ahead: made at 5 AM the day before, with that day decided, so its times name it.
      const AHEAD = [[['generated_at'], '2027-01-11T11:00:00Z'], [['days'], ['2027-01-11', '2027-01-12']]];
      const aheadSums = [
        stormy, { base: storm, reasons: [ice(4), chill(5)], snow: 1, ice: 0.1, feels: -2 }, { base: own, reasons: [snow(7), { kind: 'timing', points: 5, start: '2027-01-12T12:00:00Z', end: '2027-01-12T15:00:00Z' }] },
        { base: own, reasons: [ice(6), { kind: 'sun', points: -3 }, { kind: 'cold', points: 4, feels_like: -8 }] },
      ];
      aheadSums.forEach((why, at) => plus(`ahead ${at}`, [...AHEAD, [TOMORROW, dayOf(why)]]));
      // The morning before, 8:05 AM in Chicago: the whole night, of a day like the app's Closed picture.
      const LONG = { least: [0, 0, 0, 0.1, 0.3, 0.6, 1, 1.5, 2, 2.4, 2.7, 2.9, 3], low: 2, high: 4, heavy: [6, 10] };
      plus('the next night', evening(LONG, { base: base('day_after', 25), reasons: [snow(13, { low: 2, high: 4, overnight: true, at: '2027-01-11T12:00:00Z' }), { ...chill(3, 9), at: '2027-01-11T12:00:00Z' }] }, [
        [['generated_at'], '2027-01-11T14:05:00Z'], [['night_at'], '2027-01-11T13:00:00Z'], [[...TOMORROW, 'previous'], { p_no_school: 0.3, at: '2027-01-11T03:00:00Z' }],
      ]));

      // School said to be on, where the snow moved the chance more.
      plus('said open', [[TODAY, dayOf({ base: storm, reasons: [snow(-30, { against: 'here' }), { kind: 'said_open', points: -14 }], snow: 1 })]]);

      // The day right after a winter closing by its forecast high, a watch, and the first day back
      // after a storm over the days off: on a Tuesday, the day after a school day. Each with the
      // moment it is asked at, and the school's state where it is not Georgia.
      const asked = new Map();
      const TUESDAY = Date.parse('2027-01-12T11:05:00Z');
      const tuesday = (why, state) => {
        const key = `next ${asked.size}`;
        plus(key, [[TODAY, dayOf(why)]]);
        asked.set(key, [TUESDAY, state]);
      };
      const high = (points, degrees, more = {}) => base('after_high', points, { high: degrees, ...more });
      const watch = (alert, at = '2027-01-12T06:00:00Z') => ({ alert, at });
      const late = (at) => ({ alert_out: true, alert_from: { alert: 'advisory', at } });
      const SO_WARM = [[49, -12], [49, -1], [49, 1], [49, 0], [49, 31], [49, 32], [46, 33], [11, 44], [8, 45], [8, 60]];
      for (const [points, degrees] of SO_WARM) {
        tuesday({ base: high(points, degrees) });
        tuesday({ base: high(points, degrees, { alert: 'winter_storm_warning' }) }, 'MO');
      }
      for (const lower of [false, true]) {
        tuesday({ base: base('after_high', lower ? 8 : 32, { lower }) });
        tuesday({ base: base('after_high', lower ? 8 : 32, { lower }), reasons: [ice(4)] }, 'MO');
        tuesday({ base: high(14, 30, { lower }) });
        // Kentucky's own calendars speak for it as Missouri's list does for Missouri; and a start as high as the list's one number.
        for (const state of ['KY', 'MO']) tuesday({ base: high(14, 30, { lower }) }, state);
        for (const alert of ['winter_storm_watch', 'extreme_cold_watch']) tuesday({ base: high(32, 30, { lower }), watch: watch(alert) });
        for (const degrees of [30, 40, 50]) tuesday({ base: high(14, degrees, { lower }), reasons: [snow(6, { against: 'none' })] });
        tuesday({ base: high(14, 30, { lower }), alert_out: true });
        tuesday({ base: high(14, 40, { lower }), ...late('2027-01-12T16:00:00Z') });
        tuesday({ base: high(14, 40, { lower }), ...late('2027-01-12T16:00:00Z'), reasons: [snow(6, { against: 'none' })] });
      }
      tuesday({ base: high(49, 20) }, 'MO');
      tuesday({ base: base('after_high', 32), ...late('2027-01-12T16:00:00Z') });
      for (const [k, named] of [...DAY_AFTER_ALERTS.map((alert) => ({ alert })), ...WEATHERS.map((weather) => ({ weather }))].entries()) {
        for (const over of [false, true]) tuesday({ base: high(33, [32, 25, 40, 50][k % 4], { ...named, lower: k % 2 === 0 }), ...(over ? { alert_over: true } : {}) });
      }
      const heldUp = high(33, 25, { weather: 'advisory' });
      tuesday({ base: heldUp, reasons: [{ kind: 'trial', points: 5, state: 'MO', days: 3 }] }, 'MO');
      tuesday({ base: heldUp, reasons: [snow(9, { against: 'advisory' })] });
      tuesday({ base: high(49, 25), reasons: [{ kind: 'said_open', points: -48 }] });
      // What the page refuses of one: then the chance has no why.
      for (const more of [
        { high: 136 }, { high: -71 }, { high: 30.5 }, { high: '30' }, { high: 30, lower: 'yes' }, { high: 30, borrowed: true }, { high: 30, live: true },
        { alert: 'winter_storm_warning' }, { weather: 'cold' }, { high: 30, alert: 'extreme_cold_warning' }, { high: 30, alert: 'blizzard_warning', weather: 'cold' },
      ]) tuesday({ base: base('after_high', 33, more) });
      tuesday({ base: high(33, 25), reasons: [{ kind: 'trial', points: 5, state: 'MO', days: 3 }] });
      tuesday({ base: high(33, 25), alert_over: true });
      // A watch on every kind of day it can stand on, as it is and with the forecast raising the day.
      const WATCHES = ['winter_storm_watch', 'extreme_cold_watch'];
      const watched = [
        base('similar_days', 4), base('pooled', 2, { scope: 'state' }), base('pooled', 7, { scope: 'state', borrowed: true }), base('day_after', 4), base('state_record', 32, { state: 'MO' }),
        base('state_record', 32, { state: 'MO', borrowed: true }), high(49, 20), high(31, 36), high(14, 20, { lower: true }), base('after_high', 32), base('days_off', 42, { state: 'MO', storm: 'advisory' }),
      ];
      for (const of of watched) {
        for (const alert of WATCHES) for (const reasons of [[], [snow(4, { against: 'none' })]]) tuesday({ base: of, reasons, watch: watch(alert) });
      }
      tuesday({ base: watched[0], watch: watch(WATCHES[0]), alert_out: true });
      tuesday({ base: watched[0], watch: watch(WATCHES[0]), ...late('2027-01-12T16:00:00Z') });
      tuesday({ base: watched[4], watch: watch(WATCHES[0]), ...late('2027-01-12T16:00:00Z') });
      tuesday({ base: watched[0], watch: watch(WATCHES[0]), reasons: [{ kind: 'said_open', points: -3 }] });
      tuesday({ base: watched[0], watch: watch(WATCHES[1], '2027-01-12T14:59:59Z') });
      // A watch the page refuses leaves the rest: it starts too late, is one it does not know, or
      // stands on a day whose base names an alert.
      for (const refused of [watch(WATCHES[0], '2027-01-12T15:00:00Z'), watch(WATCHES[0], '2027-01-13T06:00:00Z'), watch('flood_watch'), watch(WATCHES[0], null), true]) {
        tuesday({ base: watched[0], watch: refused });
      }
      for (const of of [storm, heldUp, base('similar_days', 12, { weather: 'advisory' })]) tuesday({ base: of, watch: watch(WATCHES[0]) });
      // Counted over other places' days and not the day's own: nothing is said of the day before.
      tuesday({ base: base('pooled', 7, { scope: 'state', borrowed: true }) });
      for (const storm of ['advisory', ...DAY_AFTER_ALERTS]) tuesday({ base: base('days_off', 42, { state: 'MO', storm }) }, 'MO');
      tuesday({ base: base('days_off', 42, { state: 'MO', storm: 'advisory' }), ...late('2027-01-12T16:00:00Z') }, 'MO');
      for (const more of [{ state: 'KY', storm: 'advisory' }, { state: 'MO', storm: 'cold' }, { state: 'MO', storm: 'advisory', borrowed: true }]) tuesday({ base: base('days_off', 42, more) });
      // The line over the headline says which way the chance moved ("Down from 99% ..."): under it a
      // part that goes the other way keeps the chance where it is, and never moves it.
      const none = [snow(4, { against: 'none' })];
      const pulled = [
        { base: storm, reasons: [snow(12, { against: 'here' })], snow: 5.6 }, { base: storm, reasons: [snow(-12, { against: 'here' })], snow: 1 },
        { base: storm, reasons: [ice(4)], snow: 1, ice: 0.1 }, { base: storm, reasons: [chill(5)], snow: 1, feels: -2 },
        { base: watched[1], reasons: none }, { base: watched[1], reasons: none, alert_out: true }, { base: watched[3], reasons: none }, { base: watched[3], reasons: none, alert_out: true },
        { base: high(14, 40, { lower: true }), reasons: none }, { base: watched[0], reasons: none, watch: watch(WATCHES[0]) }, { base: watched[1], reasons: none, ...late('2027-01-12T16:00:00Z') },
      ];
      for (const why of pulled) {
        for (const before of [0.01, 0.99]) {
          const key = `next ${asked.size}`;
          plus(key, [[TODAY, dayOf(why, { previous: { p_no_school: before, at: '2027-01-11T23:00:00Z' } })]]);
          asked.set(key, [TUESDAY, undefined]);
        }
      }
      // Right after days off: a Monday, and the Tuesday after a holiday Monday, in January and in
      // February; and the Tuesdays on both sides, whose day before is a school day.
      const afterDaysOff = [
        { base: base('day_after', 4) }, { base: base('day_after', 25) }, { base: base('day_after', 25), reasons: [ice(3)] }, { base: base('day_after', 25), alert_out: true },
        { base: base('day_after', 25), alert_out: true, reasons: [ice(3)] }, { base: base('state_record', 32, { state: 'MO' }) }, { base: base('state_record', 32, { state: 'MO', borrowed: true }) },
        { base: base('state_record', 39, { state: 'MO', alert: 'winter_storm_warning', after: true }) }, { base: base('state_record', 61, { state: 'MO', alert: 'blizzard_warning', floor: 'advisory', after: true }) },
        { base: base('state_record', 32, { state: 'MO', weather: 'lake_snow', floor: 'day_after', borrowed: true }) }, { base: high(49, 20) }, { base: high(40, 38) }, { base: high(8, 50) },
        { base: base('after_high', 32) }, { base: heldUp }, { base: high(49, 20), watch: watch(WATCHES[0], '2027-01-10T06:00:00Z') },
      ];
      const onDay = (day, why) => {
        const key = `${day} ${asked.size}`;
        plus(key, [[['generated_at'], `${day}T11:00:00Z`], [['days'], [day, addDays(day, 1)]], [TODAY, dayOf(why)]]);
        asked.set(key, [Date.parse(`${day}T11:05:00Z`), undefined]);
      };
      // The pipeline's own evening of watches, as it made it, for the app's directory.
      const PIPELINES = 'predict/golden/watch_predictions.json';
      const watches = fixture(PIPELINES);
      files.set('watches', { line: [PIPELINES, null, []], raw: watches });
      const oneDirectory = [[['directory'], TOUR_DIRECTORY]];
      files.set('its watches', { line: [null, 'watches', oneDirectory], raw: withChanges(watches, oneDirectory) });
      for (const why of afterDaysOff) onDay('2027-01-11', why);
      for (const day of ['2027-01-19', '2027-02-16', '2027-02-09', '2027-02-23', '2027-03-16', '2028-01-18']) onDay(day, { base: high(49, 20) });

      // What the district did before, and the full rows of a day it moved.
      const STANDING = 'schemas/examples/synthetic-standing.json';
      const standings = new Map([['plain', { line: [STANDING, null, []], raw: fixture(STANDING) }]]);
      const standing = (key, changes, from = 'plain') => standings.set(key, { line: [null, from, changes], raw: withChanges(standings.get(from).raw, changes) });
      const pasts = [];
      const pastAt = (key, habit = null, told = false) => {
        const line = [key, habit, told];
        const at = pasts.findIndex((one) => JSON.stringify(one) === JSON.stringify(line));
        return at >= 0 ? at : pasts.push(line) - 1;
      };
      const UNREAD = pastAt(null);
      const PLAIN = pastAt('plain');
      const MORE = [12, 9, 0, 5];
      const HOME = [12, 9, 3, 5];
      const LESS = [14, 3, 0, 8];
      const EVEN = [16, 8, 0, 8];
      // Each kind of alert day by its own column of the district's row, up and down, and each way its counts are said.
      const ROW = [0, 3, 4, 5, 6, 8, 9, 10, 45];
      const DOWN = [0, -2, -3, -5, -6, -8, -9, 10, 45];
      standing('up', [[['history'], [ROW]]]);
      standing('down', [[['history'], [DOWN]]]);
      standing('small', [[['history'], [[0, 1, 1, 1, 2, 2, 2, 10, 45]]]]);
      standing('others', [[['history'], [[3, 9, 9, 9, 9, 9, 9, 10, 45]]]]);
      const told = (why, pastOf, more = {}) => {
        const key = `past ${asked.size}`;
        plus(key, [[TODAY, dayOf(why, more)]]);
        asked.set(key, [TUESDAY, more.state, pastOf]);
      };
      const NAMED = [
        { alert: 'winter_storm_warning' }, { alert: 'ice_storm_warning', floor: 'advisory' }, { alert: 'blizzard_warning', floor: 'advisory' },
        { weather: 'advisory' }, { weather: 'cold' },
      ];
      const LEVELS = [{ alert: 'winter_storm_warning' }, { alert: 'ice_storm_warning' }, { alert: 'blizzard_warning' }, { weather: 'lake_snow' }, ...NAMED.slice(1)];
      const EACH = [pastAt('up', MORE), pastAt('up', HOME, true), pastAt('up'), pastAt('up', EVEN), pastAt('up', EVEN, true), pastAt('down', LESS), pastAt('down', LESS, true), pastAt('down'), pastAt('small', MORE), pastAt('up', HOME)];
      for (const [k, of] of LEVELS.entries()) {
        for (const [i, state] of ['OH', 'ND', 'IL', 'RI', 'SC'].entries()) {
          const points = [33, 45, 62, 10, 21][(k + i) % 5];
          told({ base: base('state_record', points, { state, ...of, ...(i % 2 === 0 ? {} : { after: true }) }) }, i === 0 ? UNREAD : i === 1 ? PLAIN : EACH[(k + 3 * i) % EACH.length]);
        }
      }
      for (const [k, pastOf] of EACH.entries()) {
        const over = k % 2 === 0 ? {} : { alert_over: true };
        told({ base: base('state_record', 45, { state: 'OH', alert: 'winter_storm_warning' }), ...over }, pastOf);
        told({ base: base('state_record', 41, { state: 'OH', weather: 'advisory', after: true }), reasons: [snow(4)], ...over }, pastOf);
        told({ base: base('state_record', 41, { state: 'ND', weather: 'lake_snow' }), reasons: [{ kind: 'trial', points: 5, state: 'ND', days: 3 }], ...over }, pastOf);
        for (const of of NAMED) told({ base: base('state_record', 52, { state: 'MO', ...of }), ...over }, pastOf);
        told({ base: base('state_record', 39, { state: 'MO', alert: 'winter_storm_warning', after: true }), reasons: [snow(-6)] }, pastOf);
        told({ base: base('state_record', 32, { state: 'MO', alert: 'blizzard_warning', floor: 'day_after' }) }, pastOf);
        told({ base: base('class', 60, { alert: 'extreme_cold_warning' }) }, pastOf);
        told({ base: base('similar_days', 12, { weather: 'advisory' }) }, pastOf);
      }
      for (const of of [...NAMED, { alert: 'blizzard_warning', floor: 'day_after' }]) told({ base: base('state_record', 61, { state: 'MO', ...of }), alert_over: true }, UNREAD);
      told({ base: base('state_record', 41, { state: 'OH', weather: 'advisory' }), reasons: [ice(5)] }, UNREAD);
      told({ base: base('state_record', 41, { state: 'OH', weather: 'advisory' }), reasons: [chill(5), snow(-9)] }, PLAIN);
      told({ base: base('state_record', 41, { state: 'OH', weather: 'advisory' }), reasons: [{ kind: 'said_open', points: -40 }] }, EACH[0]);
      told({ base: base('state_record', 45, { state: 'OH', alert: 'winter_storm_warning' }) }, pastAt('others', MORE));
      // The line over the headline says that the chance moved the other way.
      for (const before of [0.01, 0.99]) for (const pastOf of [EACH[0], EACH[5]]) {
        told({ base: base('state_record', 45, { state: 'OH', alert: 'winter_storm_warning' }) }, pastOf, { previous: { p_no_school: before, at: '2027-01-11T23:00:00Z' } });
      }
      // What the page refuses of another state's record: then the chance has no why.
      for (const more of [
        { state: 'OH' }, { state: 'OH', alert: 'winter_storm_warning', weather: 'cold' }, { state: 'OH', alert: 'winter_storm_warning', floor: 'advisory' }, { state: 'OH', weather: 'tropical' },
        { state: 'OH', weather: 'cold', borrowed: true }, { state: 'OH', weather: 'cold', live: true }, { state: 'OH', weather: 'cold', floor: 'advisory' }, { state: 'OH', alert: 'extreme_cold_warning' },
        { state: 'OH', alert: 'blizzard_warning', floor: 'day_after' }, { state: 'OH', weather: 'cold', after: 'yes' }, { state: 'KY', weather: 'cold' },
      ]) told({ base: base('state_record', 33, more) }, PLAIN);
      // A storm-class day the district's own past moved: every part of its sum, and each way the snow
      // stands to the usual here.
      const STORM = { alert: 'winter_storm_warning' };
      const classes = [
        ['up', 50, {}], ['down', 40, {}], ['small', 46, {}],
        // How often the alerts come, more and less than a typical district's, and as many.
        ...[[9, -7], [0.3, 8], [9, 7], [2.8, -2], [1.4, 0], [1.38, 2], [2.4, -4], [0.01, 5], [0.7, 3], [0.9, 3], [4.4, -6], [2.6, 3]].map(([days, by], k) => [`winter ${k}`, 50 + by, { winter: days }]),
        ['borrowed', 30, { winter: 9, flags: 1 }], ['borrowed fewer', 60, { winter: 0.3, flags: 1 }], ['held', 41, { held: [0, -6, -2, -1, 1] }], ['raised', 58, { held: [0, 8, 0, 0, 1] }],
        ['no days', 50, { winter: null }], ['no days, moved', 53, { winter: null }], ['prior', 50, { prior: 41 }], ['none of its starts', 52, {}],
      ];
      for (const [name, points, { winter = 1.4, flags = 0, held = null, prior = 45 }] of classes) {
        const key = `class ${name}`;
        const by = name === 'down' ? DOWN : name === 'small' ? [0, 1, 1, 1, 2, 2, 2, 10, 45] : [...ROW.slice(0, 8), name.startsWith('none') ? 45 : points - 5];
        standing(key, [
          [['history'], [by]], [['winter', 0], winter === null ? null : [3, winter, 0]], [['flags', 0], flags], [['levels', 'warning', 'prior'], prior],
          ...(held === null ? [] : [[['held', 'warning'], [held]]]),
        ]);
        for (const [i, habit] of [MORE, LESS, null].entries()) told({ base: base('class', points, STORM), ...(i === 1 ? { alert_over: true } : {}) }, pastAt(key, habit, i === 1));
        told({ base: base('class', points, STORM), reasons: [snow(4, { against: 'here' })], snow: 5.63 }, pastAt(key, MORE));
      }
      standing('advisory', [[['history'], [[0, 3, 4, 5, 6, 8, 9, 14, 45]]], [['region', 'advisory'], [[0, 4, 1]]], [['winter', 0], [4, 0.5, 0]], [['flags', 0], 0]]);
      standing('advisory, region down', [[['region', 'advisory'], [[0, -7, 1]]], [['history'], [[0, 3, 4, 5, 6, 8, 9, 3, 45]]]], 'advisory');
      for (const [key, points] of [['advisory', 17], ['advisory', 18], ['advisory, region down', 6]]) {
        for (const named of [{ weather: 'advisory' }, { alert: 'winter_weather_advisory' }]) {
          told({ base: base('class', points, named) }, pastAt(key, MORE));
          told({ base: base('class', points, named), reasons: [ice(6)], snow: 1.8, ice: 0.1, alert_over: true }, pastAt(key));
        }
      }
      standing('warning, region', [[['history'], [[...ROW.slice(0, 8), 45]]], [['region', 'warning'], [[0, 4, 1]]]]);
      told({ base: base('class', 50, STORM) }, pastAt('warning, region', MORE));
      // The forecast's rows beside the usual snow here, by how many schools the district has.
      const usuals = [[3.56, null], [3.56, 1.2], [0.04, null], [1, null]];
      for (const [u, [usual, alone]] of usuals.entries()) {
        for (const flags of [0, 2, 4]) {
          const key = `usual ${u} ${flags}`;
          standing(key, [
            [['history'], [ROW]], [['winter', 0], [3, 1.4, 0]], [['flags', 0], flags], [['usual', 'warning', 0], Math.round(usual * 100)], [['alone', 'warning', 0], alone === null ? null : alone * 100],
          ]);
          const place = pastAt(key, MORE);
          const amounts = u === 0 && flags === 0 ? [0, 1, 1.78, 2.4, 3.4, 3.6, 3.8, 5.2, 6.3, 7.2, 8] : [0.5, 3.6, 7.2];
          for (const amount of amounts) {
            for (const by of [6, -6]) told({ base: base('class', 50, STORM), reasons: [snow(by, { against: 'here' })], snow: amount }, place);
          }
          for (const amount of [3.6, 6]) {
            told({ base: base('class', 50, STORM), reasons: [ice(4), chill(3)], snow: amount, ice: 0.155, feels: 4 }, place);
            told({ base: base('class', 50, STORM), snow: amount, ice: 0.1, feels: 15, held: 'cap' }, place);
          }
          told({ base: base('class', 50, STORM), reasons: [snow(-6, { against: 'here' }), ice(2)], snow: 2, ice: 0.1, held: 'low' }, place);
        }
      }
      for (const fc of [0, 6]) told({ base: base('class', 50, STORM), fc, ...(fc === 6 ? { reasons: [{ kind: 'sun', points: -2 }] } : {}) }, pastAt('up', MORE));
      told({ base: base('class', 53, { alert: 'blizzard_warning' }) }, pastAt('up', MORE));
      told({ base: base('class', 45, { weather: 'tropical' }) }, pastAt('up', MORE));
      told({ base: base('class', 50, STORM), reasons: [{ kind: 'trial', points: 9, state: 'GA', days: 1 }], snow: 3.5 }, pastAt('up', MORE));
      told({ base: base('class', 50, STORM), reasons: [{ kind: 'said_open', points: -49 }], snow: 3.5 }, pastAt('up', MORE));

      // An extreme cold warning day, whose start follows how many of them the place gets: what the number
      // rests on, how often they come here (or no standing file), and what else moved it.
      const COLD_RESTS = ['three_states', 'between', 'often', 'own', 'winter'];
      const coldDay = (points, more = {}) => base('cold_start', points, { rests: 'three_states', weather: 'cold', ...more });
      const frost = [0, 0.1, 0.4, 0.8, 1, 1.3, 2, 6.6].map((days) => {
        standing(`cold ${days}`, [[['winter', 0], [3, 1.4, days]], [['flags', 0], 0]]);
        return pastAt(`cold ${days}`);
      });
      standing('cold lent', [[['winter', 0], [3, 1.4, 0.4]], [['flags', 0], 1]]);
      standing('cold unknown', [[['winter', 0], null], [['flags', 0], 0]]);
      const LENT_COLD = pastAt('cold lent');
      for (const [k, rests] of COLD_RESTS.entries()) {
        const points = [80, 45, 9, 9, 35][k];
        for (const pastOf of [UNREAD, frost[(k * 2) % frost.length], frost[(k * 2 + 1) % frost.length]]) {
          told({ base: coldDay(points, { rests }) }, pastOf);
          told({ base: coldDay(points, { rests, after: true }) }, pastOf);
          told({ base: coldDay(points, { rests, felt: 'part' }), alert_over: true }, pastOf);
        }
        for (const felt of ['part', 'none', 'unread']) {
          told({ base: coldDay(points, { rests, felt, after: true }) }, frost[k]);
          told({ base: coldDay(points, { rests, felt, run: k + 1 }) }, frost[k]);
        }
        told({ base: coldDay(points, { rests, run: 9 - k }) }, frost[k]);
        told({ base: coldDay(points, { rests }), alert_over: true }, LENT_COLD);
      }
      for (const pastOf of frost) told({ base: coldDay(80) }, pastOf);
      told({ base: coldDay(80) }, pastAt('cold unknown'));
      // Away from the number of the three states: this winter's days moved it, or the limit on days off.
      for (const points of [57, 74, 75, 77, 78, 82, 83, 85, 86, 91]) told({ base: coldDay(points) }, frost[2]);
      for (const points of [80, 89, 90, 93, 94, 96, 98]) told({ base: coldDay(points, { after: true }) }, frost[2]);
      // The stronger alert beside it, and the cold warning over.
      for (const named of [...DAY_AFTER_ALERTS.map((alert) => ({ alert, weather: null })), { weather: 'lake_snow' }, { weather: 'tropical' }]) {
        for (const over of [false, true]) told({ base: coldDay(80, named), ...(over ? { alert_over: true } : {}) }, frost[2]);
        told({ base: coldDay(11, { ...named, felt: 'none' }) }, UNREAD);
      }
      // The day after days off, and the district's own word that school is on.
      for (const day of ['2027-01-11', '2027-01-19']) onDay(day, { base: coldDay(96, { after: true }) });
      told({ base: coldDay(80), reasons: [{ kind: 'said_open', points: -79 }] }, frost[2]);
      // What the page refuses of one: then the chance has no why.
      for (const more of [
        { rests: 'two_states' }, { rests: null }, { felt: 'warm' }, { run: 0 }, { run: 10 }, { run: 1.5 }, { run: 2, after: true }, { after: 'yes' }, { weather: null }, { weather: 'advisory' },
        { alert: 'winter_storm_warning' }, { weather: null, alert: 'winter_weather_advisory' }, { weather: null, alert: 'extreme_cold_warning' }, { borrowed: true }, { live: true },
      ]) told({ base: coldDay(80, more) }, PLAIN);
      told({ base: coldDay(80), reasons: [{ kind: 'trial', points: 5, state: 'GA', days: 3 }] }, PLAIN);
      told({ base: coldDay(80), alert_out: true }, PLAIN);

      const parsed = new Map([...files].map(([key, { raw }]) => [key, parsePredictions(copyOf(raw))]));
      const answers = answerTable();
      const caseLines = [];
      const seen = { past: 0, why: 0, night: 0, moved: 0, none: 0 };
      const NAMES = ['Synthetic District One', 'Synthetic District Two'];
      const one = (key, [district, school], now, decidedToday, viewer, state = 'GA', pastOf = PLAIN) => {
        const file = parsed.get(key);
        if (file === null) throw new Stop(EXIT_CANNOT_LOAD, `chance-details: the site refuses the ${key} file`);
        const at = new Date(now);
        const outlook = schoolOutlook({ district, school, directory: TOUR_DIRECTORY, shipped: true, predictions: file, now: at });
        const decided = { today: decidedToday, tomorrow: false };
        const forecast = headlineDay(outlook, decided, at);
        let shown = null;
        if (forecast !== null) {
          const name = district === null ? 'Synthetic Private School' : (NAMES[district] ?? 'Synthetic Private School');
          const zones = { school: outlook.timeZone, viewer };
          const { detail, noSchool: chance, day } = forecast;
          const view = chanceView({ outlook, decided, status: [], district: name, state, closings: null, names: null, now: at, timeZone: viewer, steps: null });
          const night = detail.night !== null && nightShows(detail.night, at) ? detail.night : null;
          const chart = view.chart?.night === true ? view.chart : null;
          if ((night === null) !== (chart === null)) throw new Stop(EXIT_DIFFERS, `chance-details: ${key}: the night shows and its chart does not`);
          const moved = movedView(chance, detail.previous, at, zones);
          const [from, habit, block] = pasts[pastOf];
          const steps = from === null ? null : {
            file: standings.get(from).raw, forecastCheck: [], told: block, unit: district === null ? { kind: 'school', index: 0 } : { kind: 'district', index: district },
            habit: habit === null ? null : { part: 0, tier: 3, days: habit[0], none: habit[1], home: habit[2], near: habit[3], storms: 6, winters: 2 },
          };
          const whyOf = (source) => whyView({
            detail, chance, day, district: name, nameOf: () => null, now: at, zones, state, steps: source, moved: moved?.direction ?? null,
            said: night === null ? NOTHING_SAID : { ...NOTHING_SAID, snow: { low: night.range.low, high: night.range.high }, night: true },
          });
          const full = whyOf(steps);
          const history = full?.rows.some((row) => row.key === 'history') ?? false;
          const why = detail.why?.base.kind === 'class' && !history ? whyOf(null) : full;
          seen.past += history ? 1 : 0;
          shown = [
            moved?.text ?? null,
            night === null
              ? null
              : [night.start.getTime(), night.end.getTime(), night.least, night.range.low, night.range.high, night.heavy?.first ?? null, night.heavy?.last ?? null,
                chart.summary, chart.key.filter((row) => row.mark !== 'announces').map((row) => (row.mark === 'end' ? `${row.value}${row.rest}` : row.text)), chart.until.getTime(),
                chanceFormat.countdown(night.end, at, outlook.timeZone)],
            why === null
              ? null
              : [why.title, why.headline, whyRows(why), why.still, why.total.label, why.total.number],
          ];
          seen.moved += shown[0] === null ? 0 : 1;
          seen.night += shown[1] === null ? 0 : 1;
          seen.why += shown[2] === null ? 0 : 1;
        } else seen.none += 1;
        caseLines.push(['case', key, district, school, now, decidedToday, VIEWERS.indexOf(viewer), answers.index(shown), state, pastOf]);
      };
      const at = (text) => Date.parse(text);
      const VIEWERS = ['America/Chicago', 'America/New_York'];
      const MORNING = at('2027-01-12T11:05:00Z');
      const EVENING = [at('2027-01-12T01:40:00Z'), at('2027-01-12T02:14:30Z'), at('2027-01-12T02:59:59.999Z'), at('2027-01-12T03:00:00Z')];
      for (const unit of [[0, null], [1, null], [2, null], [3, null], [4, null], [null, 7], [null, 8], [null, 9]]) {
        for (const decided of [false, true]) one('its watches', unit, at('2026-01-07T13:05:00Z'), decided, VIEWERS[0]);
      }
      for (const key of files.keys()) {
        if (key.endsWith('watches')) continue;
        const units = key === 'examples' ? [[0, null], [1, null], [null, 4], [null, 5]] : [[0, null]];
        for (const unit of units) {
          if (asked.has(key)) {
            const [now, state, pastOf] = asked.get(key);
            one(key, unit, now, false, VIEWERS[0], state, pastOf);
          } else if (key === 'said open' || key.endsWith(', less')) {
            // One moment says it: these hold a word, not a clock.
            one(key, unit, key.endsWith(', less') ? EVENING[1] : MORNING, false, VIEWERS[0]);
          } else if (key.startsWith('night') || key === 'no night time') {
            for (const now of EVENING) one(key, unit, now, false, VIEWERS[0]);
            one(key, unit, EVENING[1], false, VIEWERS[1]);
          } else if (key === 'the next night') {
            for (const now of [at('2027-01-11T14:14:00Z'), at('2027-01-11T15:35:00Z'), at('2027-01-11T15:35:00.001Z')]) one(key, unit, now, true, VIEWERS[0]);
          } else if (key.startsWith('ahead')) {
            for (const now of [at('2027-01-11T11:05:00Z'), at('2027-01-11T12:20:00Z')]) for (const viewer of VIEWERS) one(key, unit, now, true, viewer);
          } else {
            // The zone's name after a time is the same rule for every sentence: a third of them hold it.
            const sum = /^today (\d+)$/.exec(key);
            for (const viewer of key.startsWith('over') || (sum !== null && Number(sum[1]) % 3 !== 0) ? VIEWERS.slice(0, 1) : VIEWERS) one(key, unit, MORNING, false, viewer);
            if (key === 'examples') for (const viewer of VIEWERS) one(key, unit, MORNING, true, viewer);
          }
        }
      }
      // A night beside a status posted for the day before it: the same section, chart and why.
      for (const key of ['night 0', 'night 2']) one(key, [0, null], EVENING[1], true, VIEWERS[0]);
      const headlines = answers.lines().map((entry) => entry[2]?.[2]?.[1] ?? '');
      const wants = [
        'was off on Friday, and it stays below freezing.', 'it does not get above freezing', 'it warms up to', 'no forecast high for Tuesday', 'degrees below zero', ' 1 degree.', '1 degree below zero.', 'is out too.',
        'weather on Friday. In Missouri', 'no school the next school day.', 'winter storm watch is out for', 'cold watch is out for', 'this chance goes up.', 'this chance can go up.', 'it can go up more.', 'over the days off.',
        'on Friday. A', 'right after a day off.', 'had no school more often than districts near it. So the chance goes up.', 'had no school less often than districts near it. That keeps the chance down.',
        'on about 8 in 10 days like this.', 'on more than 9 in 10 days like this.', 'We don’t know yet how often schools close', 'Schools in North Dakota rarely close for one.', 'for at least the last 9 cold warning days.',
        'or warmer at 7 AM. So the chance starts low.', 'We have no forecast of how cold it will feel', 'This chance starts higher than that.',
        'Chances this high all winter', 'in this county gets lots of', 'in this county gets few', 'Districts in this part of the country close less',
      ];
      const missing = wants.filter((want) => !headlines.some((headline) => headline?.includes(want)));
      if (missing.length > 0) throw new Stop(EXIT_DIFFERS, `chance-details: no headline says ${missing.map((want) => `'${want}'`).join(', ')}`);
      const texts = JSON.stringify(answers.lines());
      const lines = [
        'In Ohio, days like this close more schools than in most states.', 'close fewer schools than in most states.', 'about as many schools as in most states.', 'They start at', 'No school in the building on 9 of 12',
        'What Synthetic District One did before', 'Storm by storm, that still raises', 'storm by storm, that lowers', 'Almost none', 'half as many as', 'times as many as', 'Twice the', 'Half the', 'Less than half the', 'Almost twice', 'Districts here close less',
      ].filter((line) => !texts.includes(line));
      if (lines.length > 0) throw new Stop(EXIT_DIFFERS, `chance-details: no row says ${lines.map((line) => `'${line}'`).join(', ')}`);
      if (seen.past < 100 || seen.why < 300 || seen.night < 20 || seen.moved < 20) throw new Stop(EXIT_DIFFERS, `chance-details: too few answers: ${JSON.stringify(seen)}`);
      say(`chance-details: ${caseLines.length} cases, ${JSON.stringify(seen)}, ${answers.size} distinct answers, ${files.size} files`);
      return [
        ['directory', TOUR_DIRECTORY],
        ['viewers', ...VIEWERS],
        ...[...files].map(([key, { line }]) => ['file', key, ...line]),
        ...[...standings].map(([key, { line }]) => ['standing', key, ...line]),
        ...pasts.map((line, at) => ['past', at, ...line]),
        ...answers.lines(),
        ...caseLines,
      ];
    },
  },
  {
    // A winter alert that starts too late to count for the day (`why.alert_from`, docs/predict.md, "An
    // alert that starts too late"): what `whyView` says of it, over the detail the site reads from the
    // file (`schoolOutlook`), with no directory read and no standing file, as in chance-details. The
    // words follow the clock, and every alert of the kind starts after 7:30 AM, when the panel leaves
    // the day: so the why is asked here of a day at any moment, from the evening before it to the
    // midnight it ends, and not only while the panel shows it. The files are the examples file with its
    // first day changed, and the pipeline's own late_alert_predictions.json. The cases: every start
    // on both sides of 9 AM and 4 PM, at noon, on the half hour and to the day's last minute; every
    // alert the site names (LATE_ALERTS); each clock a US school keeps, on both sides of its midnights
    // and of the alert's own minute, for a reader on it and one elsewhere; the days both clocks change,
    // and the day after each; every kind of day, with the forecast raising it and not; and an alert the
    // page refuses, which leaves the rest of the why. The kinds of case:
    // ["file", key, path, base, changes], as chance-view names one;
    // ["said", index, headline]: every distinct headline once, null where the why has none (or there is none);
    // ["sum", index, sum]: the rest of the why once, null for none, else [title, rows, still, total's
    //   label, total's number], a row as in chance-details;
    // ["case", file, district, school, day, now, viewer, said, sum].
    family: 'late-alert',
    minCases: 650,
    maxBytes: 115_000,
    modules: ['app/chance.ts', 'data/school-day.ts', 'data/map-day.ts', 'data/forecast-detail.ts'],
    cases: (site) => {
      const { whyView, NOTHING_SAID } = site['app/chance.ts'];
      const { schoolOutlook } = site['data/school-day.ts'];
      const { parsePredictions } = site['data/map-day.ts'];
      const { LATE_ALERTS } = site['data/forecast-detail.ts'];
      const EXAMPLES = 'schemas/examples/synthetic-predictions.json';
      const PIPELINES = 'predict/golden/late_alert_predictions.json';
      const files = new Map([
        ['examples', { line: [EXAMPLES, null, []], raw: fixture(EXAMPLES) }],
        ['pipeline', { line: [PIPELINES, null, []], raw: fixture(PIPELINES) }],
      ]);
      const plus = (key, from, changes) => files.set(key, { line: [null, from, changes], raw: withChanges(files.get(from).raw, changes) });
      const TODAY = ['districts', 0, 'days', 0];
      const TOMORROW = ['districts', 0, 'days', 1];
      const FROM = [...TODAY, 'why', 'alert_from'];
      /** A day whose chance is its sum's. */
      const dayOf = (why) => {
        const sum = why.base.points + (why.reasons ?? []).reduce((all, one) => all + one.points, 0);
        return { state: 'forecast', p_no_school: sum / 100, p_delay: 0, reasons: [], why };
      };
      const iso = (at) => new Date(at).toISOString().replace('.000Z', 'Z');
      const starts = (day, minute, zone, alert = 'advisory') => ({ alert, at: iso(atLocal(day, minute, zone)) });
      const TEN = 10 * 60;
      const SIX = 18 * 60;

      const said = answerTable();
      const sums = answerTable();
      const caseLines = [];
      let raised = 0;
      const parsed = new Map();
      const one = (key, [district, school], day, now, viewer) => {
        if (!parsed.has(key)) parsed.set(key, parsePredictions(copyOf(files.get(key).raw)));
        const file = parsed.get(key);
        if (file === null) throw new Stop(EXIT_CANNOT_LOAD, `late-alert: the site refuses the ${key} file`);
        const outlook = schoolOutlook({ district, school, directory: file.directory, shipped: true, predictions: file, now: new Date(file.generated_at) });
        const forecast = [outlook?.today, outlook?.tomorrow].find((found) => found?.state === 'forecast' && found.day === day);
        if (forecast === undefined) throw new Stop(EXIT_CANNOT_LOAD, `late-alert: the ${key} file has no forecast for ${day}`);
        const why = whyView({
          detail: forecast.detail, chance: forecast.noSchool, day, district: district === null ? 'Synthetic Private School' : 'Synthetic District', nameOf: () => null,
          now: new Date(now), zones: { school: outlook.timeZone, viewer }, state: 'GA', steps: null, said: NOTHING_SAID,
        });
        raised += why?.headline?.includes(' does raise it.') === true ? 1 : 0;
        caseLines.push([
          'case', key, district, school, day, now, viewer,
          said.index(why === null ? null : why.headline),
          sums.index(why === null ? null : [why.title, whyRows(why), why.still, why.total.label, why.total.number]),
        ]);
      };
      const CHICAGO = 'America/Chicago';
      const NEW_YORK = 'America/New_York';
      const DISTRICT = [0, null];
      const TUESDAY = '2027-01-12';
      /** From the evening before to the midnight after, and each side of every turn of the words. */
      const around = (day, minute, zone) => {
        const [first, start, next] = [atLocal(day, 0, zone), atLocal(day, minute, zone), atLocal(addDays(day, 1), 0, zone)];
        return [atLocal(addDays(day, -1), 19 * 60, zone), first - 1, first, start - 1, start, next - 1, next];
      };

      // A day like any other, in Chicago: every start, all the day, for a reader there and one an hour on.
      const calm = dayOf({ base: { kind: 'similar_days', points: 1 }, alert_out: true });
      plus('calm', 'examples', [[TODAY, calm]]);
      for (const minute of [9 * 60, TEN, 10 * 60 + 30, 12 * 60, 12 * 60 + 45, 16 * 60 - 1, 16 * 60, 18 * 60 + 30, 24 * 60 - 1]) {
        plus(`at ${minute}`, 'calm', [[FROM, starts(TUESDAY, minute, CHICAGO)]]);
        for (const now of around(TUESDAY, minute, CHICAGO)) for (const viewer of [CHICAGO, NEW_YORK]) one(`at ${minute}`, DISTRICT, TUESDAY, now, viewer);
      }
      // Every alert the site names.
      for (const alert of LATE_ALERTS) {
        plus(alert, 'calm', [[FROM, starts(TUESDAY, TEN, CHICAGO, alert)]]);
        for (const now of around(TUESDAY, TEN, CHICAGO).slice(3, 7)) one(alert, DISTRICT, TUESDAY, now, CHICAGO);
      }
      // Every clock, each side of its own midnights, for a reader on it and for one on another.
      const CLOCKS = [
        NEW_YORK, 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'America/Adak', 'Pacific/Honolulu', 'Pacific/Pago_Pago',
        'Pacific/Guam', 'America/Puerto_Rico',
      ];
      for (const zone of CLOCKS) {
        for (const minute of [TEN + 30, 16 * 60 - 1, 16 * 60]) {
          const key = `${zone} ${minute}`;
          plus(key, 'calm', [[['districts', 0, 'time_zone'], zone], [FROM, starts(TUESDAY, minute, zone)]]);
          const moments = around(TUESDAY, minute, zone);
          for (const now of minute === TEN + 30 ? moments.slice(1) : moments.slice(1, 2)) one(key, DISTRICT, TUESDAY, now, zone);
          if (minute === TEN + 30) for (const now of moments.slice(1, 3)) one(key, DISTRICT, TUESDAY, now, CHICAGO);
        }
      }
      // The Sundays the clocks change, whose hours do not count from midnight, and their Mondays.
      for (const [sunday, monday] of [['2026-11-01', '2026-11-02'], ['2027-03-14', '2027-03-15']]) {
        for (const minute of [9 * 60 - 1, 9 * 60, 16 * 60 - 1, 16 * 60]) {
          const key = `${sunday} ${minute}`;
          plus(key, 'calm', [
            [['generated_at'], `${sunday}T14:00:00Z`], [['days'], [sunday, monday]], [FROM, starts(sunday, minute, CHICAGO)],
            [TOMORROW, dayOf({ base: { kind: 'similar_days', points: 1 }, alert_out: true, alert_from: starts(monday, minute, CHICAGO) })],
          ]);
          for (const day of [sunday, monday]) {
            const moments = around(day, minute, CHICAGO);
            for (const now of minute === 9 * 60 ? moments : moments.slice(1, 2)) one(key, DISTRICT, day, now, CHICAGO);
          }
        }
      }
      // Every kind of day with no alert of its own, as it is and with the forecast raising it, the alert
      // at 10 AM and at 6 PM in turn; then what else a forecast says, which is no raise by snow or ice.
      const base = (kind, points, more = {}) => ({ kind, points, ...more });
      const snow = (points, more = {}) => ({ kind: 'snow_total', points, low: 3, high: 5, overnight: false, at: '2027-01-12T06:00:00Z', against: 'none', ...more });
      const ice = { kind: 'ice', points: 3, inches: 0.2, at: '2027-01-12T06:00:00Z' };
      const kinds = [
        base('similar_days', 4), base('similar_days', 9, { borrowed: true, live: true }), base('pooled', 2, { scope: 'state' }), base('pooled', 3, { scope: 'nearby', borrowed: true }),
        base('day_after', 4), base('state_record', 32, { state: 'MO' }), base('state_record', 32, { state: 'MO', borrowed: true }),
        base('pooled', 7, { scope: 'state', of: 'private_schools' }), base('pooled', 7, { scope: 'nation', of: 'private_schools', borrowed: true }),
        base('after_high', 49, { high: 20 }), base('after_high', 8, { lower: true }), base('days_off', 42, { state: 'MO', storm: 'advisory' }),
      ];
      const whys = kinds.flatMap((of) => [[], [snow(4)], [ice]].map((reasons) => ({ base: of, reasons })));
      const own = base('similar_days', 40);
      for (const reasons of [
        [snow(-7, { against: 'here' })], [snow(4), ice], [{ kind: 'cold', points: 4, feels_like: -8 }], [{ kind: 'sun', points: -7 }], [{ kind: 'said_open', points: -39 }],
      ]) whys.push({ base: own, reasons });
      whys.forEach((why, at) => {
        const late = starts(TUESDAY, at % 2 === 0 ? TEN : SIX, CHICAGO, LATE_ALERTS[at % LATE_ALERTS.length]);
        const day = dayOf({ ...why, alert_out: true, alert_from: late });
        const school = why.base.of === 'private_schools';
        plus(`day ${at}`, 'examples', [[school ? ['outlooks', 0] : TODAY, day]]);
        one(`day ${at}`, school ? [null, 4] : DISTRICT, TUESDAY, atLocal('2027-01-11', 19 * 60, CHICAGO), CHICAGO);
      });
      // An alert the page refuses: one that would count, another day's, one it does not know or that is
      // not whole. The rest of the why stands, but for a flag the file may not hold.
      const at = starts(TUESDAY, TEN, CHICAGO).at;
      const refused = [
        starts(TUESDAY, 9 * 60 - 1, CHICAGO), starts(TUESDAY, 0, CHICAGO), starts('2027-01-11', TEN, CHICAGO), starts('2027-01-13', 0, CHICAGO), starts('2027-01-13', TEN, CHICAGO),
        { alert: 'tropical', at }, { alert: 'winter_storm_watch', at }, { alert: 'winter_weather_advisory', at }, { alert: 'extreme_cold_warning', at }, { alert: null, at }, { at },
        { alert: 'advisory' }, { alert: 'advisory', at: null }, { alert: 'advisory', at: 'ten in the morning' }, { alert: 'advisory', at: Date.parse(at) },
        'advisory', true, [], [{ alert: 'advisory', at }], {}, null,
      ];
      const alone = { base: calm.why.base };
      const named = { base: base('similar_days', 12, { weather: 'advisory' }) };
      const late = { alert_from: { alert: 'advisory', at } };
      const beside = [
        { ...alone, ...late }, { ...alone, alert_out: false, ...late }, { ...alone, alert_out: 1, ...late }, { ...alone, alert_over: true, ...late }, { ...alone, alert_out: true, alert_over: true, ...late },
        { ...named, alert_out: true, ...late }, { ...named, alert_over: true, ...late }, { ...named, ...late },
        { base: base('state_record', 32, { state: 'MO', alert: 'blizzard_warning', floor: 'day_after' }), alert_out: true, ...late },
        { base: base('class', 45, { alert: 'winter_storm_warning' }), ...late }, { base: base('class', 45, { alert: 'winter_storm_warning' }), alert_out: true, ...late },
        // More beside the two is passed over, as everywhere in the file.
        { ...alone, alert_out: true, alert_from: { ...late.alert_from, until: at } },
      ];
      refused.forEach((value, i) => {
        plus(`refused ${i}`, 'calm', [[FROM, value]]);
        one(`refused ${i}`, DISTRICT, TUESDAY, atLocal('2027-01-11', 19 * 60, CHICAGO), CHICAGO);
      });
      beside.forEach((why, i) => {
        plus(`beside ${i}`, 'examples', [[TODAY, dayOf(why)]]);
        one(`beside ${i}`, DISTRICT, TUESDAY, atLocal('2027-01-11', 19 * 60, CHICAGO), CHICAGO);
      });
      // The pipeline's own morning, on both its days: five districts and three private schools.
      const { days, districts, schools } = files.get('pipeline').raw;
      for (const unit of [...districts.map((entry) => [entry.district, null]), ...schools.map((entry) => [null, entry.school])]) {
        for (const day of days) {
          for (const now of ['2026-01-07T13:05:00Z', '2026-01-07T16:00:00Z', '2026-01-08T07:00:00Z', '2026-01-08T19:00:00Z']) one('pipeline', unit, day, Date.parse(now), CHICAGO);
        }
      }

      const lines = said.lines().map(([, index, line]) => ['said', index, line]);
      const wants = [
        ' starts at ', ' started at ', ' at noon.', ' at noon on Tuesday.', ':30\u00a0AM', ' on Sunday.', ' on Monday.', ' on Thursday.', 'decide before then', 'are out by then',
        '\u00a0CT ', '\u00a0MST ', ' does raise it.', 'School was off the day before. A', 'the next day too. A', 'Missouri’s number here. A',
      ];
      const missing = wants.filter((want) => !lines.some(([, , line]) => line?.includes(want)));
      if (missing.length > 0) throw new Stop(EXIT_DIFFERS, `late-alert: no case says ${missing.map((want) => `'${want}'`).join(', ')}`);
      say(`late-alert: ${caseLines.length} cases, ${raised} with a raise, ${said.size} distinct headlines, ${sums.size} distinct sums, ${files.size} files`);
      return [
        ...[...files].map(([key, { line }]) => ['file', key, ...line]),
        ...lines,
        ...sums.lines().map(([, index, sum]) => ['sum', index, sum]),
        ...caseLines,
      ];
    },
  },
  {
    // My School with the chances file (route-to-phone step 1b): the school panel as
    // watchSchool shows it, its lines restated (restated(): the chances read, the outlook, the school's zone, its
    // status, its view and its next turn, each printed with its sha256), for a build that
    // ships the predictions file (the app always reads it), with no directory read (no
    // names: no neighbour's reason, LR-18) and settled. The four tour fixtures (closed,
    // details, tomorrow, chance: their closings, season and record) by the examples
    // predictions file or none read yet (the unread zone), over a sweep of 16 moments; the
    // closed one with two more records (a private school, and the tour's with two nearby
    // schools); the closed and chance ones by the examples file stamped at 7:00 AM in Chicago
    // ("late"), across the buses and 7:30 AM; the chance one in two more viewer zones, and by
    // the examples file with Tuesday's chance of a late start at 0 ("no-delay", D1's file, which
    // tour-chance-no-delay holds; route step 6) over the sweep. The kinds of case:
    // ["fixture", key, path]: a tour fixture by its path under Fixtures/;
    // ["predictions", key, path, base, changes]: a predictions file as chance-view names one
    //   (withChanges), or all three null for none read;
    // ["record", key, row]: a details row in recordOf's order; null for the fixture's own;
    // ["latest", state, latestZone(state), nextTurn(null, latestZone(state), at)]: the
    //   chance's clock with no outlook, for each state (and some traps), at the examples
    //   file's generated_at; a zone the site hands back that is not text is written null;
    // ["answer", index, [zone, lines, decided, chance, mapDay, light]]: every distinct answer
    //   once: the school's zone as the panel tells it; its status lines as [tone, dated];
    //   schoolLines' decided [today, tomorrow]; the chance section's headline [day, number,
    //   meaning, delay] or null; the school's map day; its light (litStatus);
    // ["case", fixture, predictions, record, school, now, viewer, turn, answer]: turn the
    //   panel's next turn (earlier(nextTurn(...), nearbyTurn(...))), an instant or null.
    family: 'school-chance',
    minCases: 200,
    maxBytes: 40_000,
    modules: WATCH_MODULES,
    cases: (site) => {
      const { nextTurn, latestZone } = site['app/chance.ts'];
      const { mapDay } = site['data/map-day.ts'];
      const { litStatus } = site['data/closings.ts'];
      restatedWatch();

      const FIXTURES = ['tour-closed', 'tour-details', 'tour-tomorrow', 'tour-chance'];
      const fixtures = new Map(FIXTURES.map((key) => [key, tourFixture(key)]));
      const EXAMPLES = 'schemas/examples/synthetic-predictions.json';
      const examples = fixture(EXAMPLES);
      const NO_DELAY = [[['districts', 0, 'days', 0, 'p_delay'], 0]];
      const predictions = new Map([
        ['examples', { line: [EXAMPLES, null, []], raw: examples }],
        ['late', { line: [null, 'examples', [[['generated_at'], '2027-01-12T13:00:00Z']]], raw: withChanges(examples, [[['generated_at'], '2027-01-12T13:00:00Z']]) }],
        // D1's file (route step 6): the first district's chance of a late start on Tuesday at
        // 0, so the site gives no late start; the tour fixture tour-chance-no-delay holds it.
        ['no-delay', { line: [null, 'examples', NO_DELAY], raw: withChanges(examples, NO_DELAY) }],
        ['none', { line: [null, null, null], raw: null }],
      ]);
      const tourRow = fixtures.get('tour-closed').record.row;
      const privateRow = ['0000000A', 'Synthetic Private School E', 0x01, null, null, null, null, null, 'GA', null, null, 'PK', '12', null, null, []];
      const nearbyRow = made(tourRow, (row) => {
        row[15] = [
          [0, '000000000001', 'Synthetic Elementary School A', 1200, -84.39, 33.75],
          [4, '0000000A', 'Synthetic Private School E', 5100, -157.86, 21.31],
        ];
      });
      const records = new Map([['fixture', null], ['private', privateRow], ['nearby', nearbyRow]]);

      const answers = answerTable();
      const caseLines = [];
      let said = 0;
      const one = (fixtureKey, predictionsKey, recordKey, now, viewer) => {
        const tour = fixtures.get(fixtureKey);
        const row = records.get(recordKey) ?? tour.record.row;
        const school = recordKey === 'private' ? 4 : tour.school;
        const { closings, zone, view, turn, decided } = watchedPanel(site, {
          closings: tour.closings,
          season: tour.season,
          predictions: predictions.get(predictionsKey).raw,
          row,
          school,
          now,
          viewer,
        });
        if (closings === null) throw new Stop(EXIT_CANNOT_LOAD, `school-chance: the site refuses ${fixtureKey}'s closings`);
        const at = new Date(now);
        const chance = view.chance === null ? null : [view.chance.day, view.chance.number, view.chance.meaning, view.chance.delay];
        if (chance !== null) said += 1;
        const shown = [
          zone,
          view.status.map((line) => [line.tone, line.dated === true]),
          [decided.today, decided.tomorrow],
          chance,
          answer(() => mapDay(at, zone)),
          litStatus(closings, closings.directory, school, zone, at),
        ];
        caseLines.push(['case', fixtureKey, predictionsKey, recordKey, school, now, viewer, ms(turn), answers.index(shown)]);
      };

      const at = (text) => Date.parse(text);
      const SWEEP = [
        '2027-01-12T10:40:00.000Z',
        '2027-01-12T10:44:59.999Z',
        '2027-01-12T10:45:00.000Z',
        '2027-01-12T11:00:00.000Z',
        '2027-01-12T11:30:00.000Z',
        '2027-01-12T11:55:00.000Z',
        '2027-01-12T12:30:00.000Z',
        '2027-01-12T12:30:00.001Z',
        '2027-01-12T12:59:59.999Z',
        '2027-01-12T13:00:00.000Z',
        '2027-01-12T13:30:00.000Z',
        '2027-01-12T20:30:00.000Z',
        '2027-01-12T21:15:00.000Z',
        '2027-01-12T21:30:00.000Z',
        '2027-01-13T05:00:00.000Z',
        '2027-01-13T06:00:00.000Z',
      ].map(at);
      const MORNING = ['12:59:59.999', '13:00:00.000', '13:29:59.999', '13:30:00.000', '14:30:00.000', '14:30:00.001'].map((time) => at(`2027-01-12T${time}Z`));
      const NEW_YORK = 'America/New_York';
      for (const key of FIXTURES) {
        for (const file of ['examples', 'none']) for (const now of SWEEP) one(key, file, 'fixture', now, NEW_YORK);
      }
      for (const record of ['private', 'nearby']) {
        for (const file of ['examples', 'none']) for (const now of SWEEP) one('tour-closed', file, record, now, NEW_YORK);
      }
      for (const key of ['tour-closed', 'tour-chance']) for (const now of MORNING) one(key, 'late', 'fixture', now, NEW_YORK);
      for (const now of SWEEP) one('tour-chance', 'no-delay', 'fixture', now, NEW_YORK);
      for (const viewer of ['America/Los_Angeles', 'Pacific/Honolulu']) {
        for (const now of ['11:55:00', '12:30:00', '21:15:00'].map((time) => at(`2027-01-12T${time}Z`))) one('tour-chance', 'examples', 'fixture', now, viewer);
      }

      // The chance's clock with no outlook (chance.ts latestZone), for every state and
      // territory, a state not known and some traps.
      const STATES = [
        'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME',
        'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI',
        'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'AS', 'GU', 'MP', 'PR', 'VI',
        'ZZ', 'ga', ' GA', 'GA ', '', 'toString', 'constructor', '__proto__', 'hasOwnProperty',
      ];
      const atExamples = new Date(at(examples.generated_at));
      const latest = STATES.map((state) => {
        const zone = latestZone(state);
        return ['latest', state, typeof zone === 'string' ? zone : null, ms(answer(() => nextTurn(null, zone, atExamples)))];
      });

      if (said < 40) throw new Stop(EXIT_DIFFERS, `school-chance: ${said} cases give a chance, fewer than 40`);
      say(`school-chance: ${caseLines.length} cases, ${said} giving a chance, ${answers.size} distinct answers, ${latest.length} states`);
      return [
        ...[...fixtures.keys()].map((key) => ['fixture', key, `tour/${key}.json`]),
        ...[...predictions].map(([key, { line }]) => ['predictions', key, ...line]),
        ...[...records].map(([key, row]) => ['record', key, row]),
        ...latest,
        ...answers.lines(),
        ...caseLines,
      ];
    },
  },
  {
    // My School's other states (route steps 9 and 12 to 14, sheet D's D1c, D2, D3, D4, D7 and
    // D8): the school panel as watchSchool shows it (watchedPanel) over the tour fixtures that
    // draw them, each at its own moment and over a sweep of the two days, and over changed
    // copies of the one with nothing posted, for the line that says when the next chance shows
    // (chance.ts waitsForNextDay): a Friday before and after 7:30 AM, a weekend, the hours after
    // its midnight, a file of one day, a stale one, one for another directory, none at all, a
    // closing posted for the Monday after, and the days round each break (next-chance.json has
    // every day). The kinds of case:
    // ["variant", key, path, changes]: a tour fixture by its path under Fixtures/, and the
    //   changes made to a copy of it, each [path, value];
    // ["answer", index, [zone, lines, chance, waitLine, season, mapDay, light]]: every distinct
    //   answer once: the school's zone as the panel tells it; its status lines, each [tone,
    //   headline, detail, note, said, day, dated]; the chance section's [day, number, meaning,
    //   delay] or null; the line in the chance's place or null; the season line or null; the
    //   school's map day; its light (litStatus);
    // ["case", variant, now, answer].
    family: 'school-states',
    minCases: 60,
    maxBytes: 60_000,
    modules: WATCH_MODULES,
    cases: (site) => {
      const { mapDay, parsePredictions } = site['data/map-day.ts'];
      const { litStatus } = site['data/closings.ts'];
      restatedWatch();
      const at = (text) => Date.parse(text);
      const FIXTURES = ['tour-delayed', 'tour-remote', 'tour-early', 'tour-nothing', 'tour-beside', 'tour-days', 'tour-evening', 'tour-early-posted', 'tour-note', 'tour-season'];
      const variants = new Map(FIXTURES.map((key) => [key, { base: key, changes: [] }]));
      // The one with nothing posted, by other predictions files. Friday Jan 15 2027 is a school
      // day with a chance; Saturday and Sunday are none.
      const nothing = tourFixture('tour-nothing');
      const fridays = copyOf(tourFixture('tour-chance').predictions.districts[0].days[0]);
      fridays.buses_at = null;
      const DAYS = ['predictions', 'days'];
      const FIRST = ['predictions', 'districts', 0, 'days', 0];
      const STAMP = ['predictions', 'generated_at'];
      const none = nothing.predictions.districts[0].days[0];
      const variant = (key, changes) => variants.set(key, { base: 'tour-nothing', changes });
      variant('friday', [[DAYS, ['2027-01-15', '2027-01-16']], [FIRST, fridays], [STAMP, '2027-01-15T12:10:00Z']]);
      variant('friday-later', [[DAYS, ['2027-01-15', '2027-01-16']], [FIRST, fridays], [STAMP, '2027-01-15T13:35:00Z']]);
      variant('friday-alone', [[DAYS, ['2027-01-15']], [FIRST, fridays], [STAMP, '2027-01-15T13:35:00Z'], ...nothing.predictions.districts.map((_, at) => [['predictions', 'districts', at, 'days'], [at === 0 ? fridays : none]]), ...nothing.predictions.schools.map((_, at) => [['predictions', 'schools', at, 'days'], [0]])]);
      variant('saturday-night', [[STAMP, '2027-01-17T03:40:00Z']]);
      variant('sunday-early', [[STAMP, '2027-01-17T05:55:00Z']]);
      variant('stale', [[STAMP, '2027-01-16T13:12:00Z']]);
      variant('other-directory', [[['predictions', 'directory', 'generated_on'], '2026-10-01']]);
      variant('no-chances', [[['predictions'], null]]);
      variant('monday-posted', [[['closings', 'days'], [{ day: '2027-01-18', gaps: [1], statuses: [0], announced: [30], reasons: [0], shifts: [], clocks: [], manual: [], details: [] }]]]);
      // The days a break is round, as the file holds them, for the words of the line and its turn at the
      // school's midnight: the last school day before winter break, a day of it and its end, on New York's clock
      // and on Honolulu's; the day before Thanksgiving; a summer day; and a day off the file alone knows.
      const TODAY = (key, days, first, made, more = []) => variant(key, [[DAYS, days], [FIRST, first], [STAMP, made], ...more]);
      const HONOLULU = [[['predictions', 'districts', 0, 'time_zone'], 'Pacific/Honolulu']];
      TODAY('last-day', ['2026-12-23', '2026-12-24'], fridays, '2026-12-23T13:35:00Z');
      TODAY('last-night', ['2026-12-23', '2026-12-24'], fridays, '2026-12-24T03:45:00Z');
      TODAY('winter', ['2026-12-29', '2026-12-30'], none, '2026-12-29T15:00:00Z');
      TODAY('winter-ends', ['2027-01-02', '2027-01-03'], none, '2027-01-03T03:45:00Z');
      TODAY('winter-ends-west', ['2027-01-02', '2027-01-03'], none, '2027-01-03T08:45:00Z', HONOLULU);
      TODAY('thanksgiving', ['2026-11-25', '2026-11-26'], fridays, '2026-11-25T13:35:00Z');
      TODAY('summer', ['2027-07-04', '2027-07-05'], none, '2027-07-04T15:00:00Z');
      TODAY('off-in-the-file', ['2027-01-12', '2027-01-13'], fridays, '2027-01-12T13:35:00Z');
      variant('monday-posted-elsewhere', [[['closings', 'days'], [{ day: '2027-01-18', gaps: [0], statuses: [0], announced: [30], reasons: [0], shifts: [], clocks: [], manual: [], details: [] }]]]);

      const answers = answerTable();
      const caseLines = [];
      const seen = { waits: 0, lines: 0 };
      const files = new Map();
      for (const [key, { base, changes }] of variants) {
        const file = withChanges(tourFixture(base), changes);
        if (file.predictions !== undefined && file.predictions !== null && parsePredictions(copyOf(file.predictions)) === null) {
          throw new Stop(EXIT_CANNOT_LOAD, `school-states: the site refuses ${key}'s predictions file`);
        }
        files.set(key, file);
      }
      const one = (key, now) => {
        const file = files.get(key);
        const { closings, zone, view } = watchedPanel(site, {
          closings: file.closings,
          season: file.season,
          predictions: file.predictions ?? null,
          row: file.record.row,
          school: file.school,
          now,
          viewer: file.viewer_zone,
        });
        if (closings === null) throw new Stop(EXIT_CANNOT_LOAD, `school-states: the site refuses ${key}'s closings`);
        if (view.waitLine) seen.waits += 1;
        seen.lines += view.status.length;
        const shown = [
          zone,
          view.status.map((line) => [line.tone, line.headline, line.detail, line.note, line.said, line.day ?? null, line.dated === true]),
          view.chance === null ? null : [view.chance.day, view.chance.number, view.chance.meaning, view.chance.delay],
          view.waitLine ?? null,
          view.season ?? null,
          answer(() => mapDay(new Date(now), zone)),
          litStatus(closings, closings.directory, file.school, zone, new Date(now)),
        ];
        caseLines.push(['case', key, now, answers.index(shown)]);
      };
      for (const key of FIXTURES) {
        const own = at(files.get(key).now);
        const day = files.get(key).now.slice(0, 10);
        const next = new Date(at(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
        // The fixture's own moment; 7:30 AM, 3:30 PM and 8:00 PM in New York, each side of the
        // turns; and the small hours, the morning and the afternoon of the day after.
        for (const now of [own, ...[`${day}T12:29:59.999Z`, `${day}T12:30:00.000Z`, `${day}T20:29:59.999Z`, `${day}T20:30:00.000Z`, `${next}T01:00:00.000Z`, `${next}T05:00:00.000Z`, `${next}T12:30:00.000Z`, `${next}T20:30:00.000Z`].map(at)]) one(key, now);
      }
      for (const now of ['2027-01-15T12:15:00Z', '2027-01-15T12:29:59.999Z', '2027-01-15T12:30:00Z'].map(at)) one('friday', now);
      for (const key of ['friday-later', 'friday-alone']) for (const now of ['2027-01-15T13:41:00Z', '2027-01-16T04:59:59Z'].map(at)) one(key, now);
      for (const now of ['2027-01-17T03:45:00Z', '2027-01-17T04:59:59.999Z', '2027-01-17T05:00:00Z'].map(at)) one('saturday-night', now);
      for (const now of ['2027-01-17T06:00:00Z', '2027-01-17T07:25:00Z', '2027-01-17T07:25:00.001Z'].map(at)) one('sunday-early', now);
      for (const key of ['stale', 'other-directory', 'no-chances', 'monday-posted', 'monday-posted-elsewhere']) one(key, at(nothing.now));
      for (const [key, times] of [
        ['last-day', ['2026-12-23T14:00:00Z']],
        ['last-night', ['2026-12-24T04:59:59.999Z', '2026-12-24T05:00:00Z']],
        ['winter', ['2026-12-29T15:12:00Z']],
        ['winter-ends', ['2027-01-03T04:59:59.999Z', '2027-01-03T05:00:00Z']],
        ['winter-ends-west', ['2027-01-03T09:59:59.999Z', '2027-01-03T10:00:00Z']],
        ['thanksgiving', ['2026-11-25T14:00:00Z']],
        ['summer', ['2027-07-04T15:12:00Z']],
        ['off-in-the-file', ['2027-01-12T14:00:00Z']],
      ]) {
        for (const now of times.map(at)) one(key, now);
      }

      if (seen.waits < 18 || seen.lines < 15) throw new Stop(EXIT_DIFFERS, `school-states: ${seen.waits} cases give the wait line and ${seen.lines} lines, too few`);
      say(`school-states: ${caseLines.length} cases, ${seen.waits} with the wait line, ${answers.size} distinct answers`);
      return [
        ...[...variants].map(([key, { base, changes }]) => ['variant', key, `tour/${base}.json`, changes]),
        ...answers.lines(),
        ...caseLines,
      ];
    },
  },
  {
    // When the next chance shows (data/school-calendar.ts `isSchoolDay` and `nextChance`,
    // app/chance.ts `waitLine`, copy-chance.ts `waiting`): the calendar the chances are made by and
    // the line in the chance's place while the file holds no school day ahead. The kinds of case:
    // ["days", year, text]: isSchoolDay for every day of the year, a "1" for true and a "0" for
    //   false: 28 years on end, so each kind of year there is;
    // ["next", from, to, day, shows, after]: nextChance(today), the same answer for every today
    //   from `from` to `to`: each day of two whole school years, and of the six after them the weeks
    //   round each break, so summer's two ends, Thanksgiving and winter's two ends on every weekday
    //   they can fall on;
    // ["answer", index, line]: every distinct line once;
    // ["line", zone, now, fileDay, tomorrow, answer]: waitLine for an outlook on that clock whose
    //   today is no school day, `tomorrow` "no_threat", "forecast" or null (not in the file, whose
    //   second day today is then), or for no outlook where the zone is null: noon of every day of
    //   a school year in New York, for both kinds of tomorrow; the last and the first millisecond of
    //   the days the line turns on, on clocks from Guam's to American Samoa's; winter's and
    //   summer's end in seven years; and what no day can be named for.
    family: 'next-chance',
    minCases: 1800,
    maxBytes: 135_000,
    modules: ['data/school-calendar.ts', 'app/chance.ts', 'copy-chance.ts'],
    cases: (site) => {
      const { isSchoolDay, nextChance } = site['data/school-calendar.ts'];
      const { waitLine } = site['app/chance.ts'];
      const { chanceCopy } = site['copy-chance.ts'];
      const days = [];
      for (let year = 2024; year < 2024 + 28; year += 1) {
        let text = '';
        for (let day = `${year}-01-01`; day <= `${year}-12-31`; day = addDays(day, 1)) text += isSchoolDay(day) ? '1' : '0';
        days.push(['days', year, text]);
      }

      const ROUND_BREAKS = [['06-08', '08-24'], ['11-16', '12-04'], ['12-14', '12-31'], ['01-01', '01-12']];
      const wanted = (day) => day < '2028-07-01' || ROUND_BREAKS.some(([from, to]) => day.slice(5) >= from && day.slice(5) <= to);
      const next = [];
      for (let today = '2026-07-01'; today <= '2034-06-30'; today = addDays(today, 1)) {
        if (!wanted(today)) continue;
        const { day, shows, after } = nextChance(today);
        const last = next.at(-1);
        if (last !== undefined && last[2] === addDays(today, -1) && last[3] === day && last[4] === shows && last[5] === after) last[2] = today;
        else next.push(['next', today, today, day, shows, after]);
      }

      const answers = answerTable();
      const lines = [];
      const NEW_YORK = 'America/New_York';
      const DAY = { no_threat: { state: 'no_threat' }, forecast: { state: 'forecast', noSchool: 0.12, delay: 0, reasons: [] } };
      const one = (timeZone, now, fileDay, tomorrow) => {
        const outlook = timeZone === null ? null : { today: DAY.no_threat, tomorrow: tomorrow === null ? null : DAY[tomorrow], timeZone, fileDay };
        lines.push(['line', timeZone, now, fileDay, tomorrow, answers.index(waitLine(outlook, new Date(now)))]);
      };
      for (let day = '2026-08-10'; day <= '2027-06-20'; day = addDays(day, 1)) {
        one(NEW_YORK, atLocal(day, 12 * 60, NEW_YORK), 0, 'no_threat');
        one(NEW_YORK, atLocal(day, 12 * 60, NEW_YORK), 1, null);
      }
      // The school's own midnight, each side of it: into and out of a weekend, Thanksgiving and each
      // break, and into the two days the clocks change. After it the file as it was has its second
      // day for today, and the one the next pass makes its first.
      const TURNS = [
        '2026-08-15', '2026-08-16', '2026-11-01', '2026-11-26', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-23', '2026-12-24', '2027-01-01',
        '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-09', '2027-01-10', '2027-03-14', '2027-06-15', '2027-06-16', '2027-08-15', '2027-08-16',
      ];
      for (const zone of ['Pacific/Guam', NEW_YORK, 'America/Chicago', 'America/Phoenix', 'America/Los_Angeles', 'Pacific/Honolulu', 'Pacific/Pago_Pago']) {
        for (const day of TURNS) {
          const midnight = atLocal(day, 0, zone);
          one(zone, midnight - 1, 0, 'no_threat');
          one(zone, midnight, 1, null);
          one(zone, midnight, 0, 'no_threat');
        }
      }
      for (let year = 2027; year <= 2033; year += 1) {
        for (const [from, to] of [[`${year}-08-13`, `${year}-08-17`], [`${year}-12-22`, `${year + 1}-01-05`]]) {
          for (let day = from; day <= to; day = addDays(day, 1)) one(NEW_YORK, atLocal(day, 12 * 60, NEW_YORK), 0, 'no_threat');
        }
      }
      // A file that gives tomorrow a chance after all, a file of one day, a clock not known and no outlook.
      for (const day of ['2027-01-03', '2027-01-08', '2027-01-10', '2027-01-12']) {
        const noon = atLocal(day, 12 * 60, NEW_YORK);
        one(NEW_YORK, noon, 0, 'forecast');
        one(NEW_YORK, noon, 0, null);
        one('Not/A_Zone', noon, 0, 'no_threat');
        one(null, noon, 0, null);
      }

      const said = new Set(answers.lines().map(([, , line]) => line));
      const kinds = ['later today', 'shows up here on', 'on winter break. ', 'after winter break', 'out for the summer. ', 'after summer break'];
      const missing = [chanceCopy.waitLine, ...kinds].filter((kind) => ![...said].some((line) => line.includes(kind)));
      if (missing.length > 0) throw new Stop(EXIT_DIFFERS, `next-chance: no case has ${missing.map((kind) => `'${kind}'`).join(', ')}`);
      say(`next-chance: ${days.length} years, ${next.length} runs of days, ${lines.length} lines, ${answers.size} distinct`);
      return [...days, ...next, ...answers.lines(), ...lines];
    },
  },
  {
    // The share card's picture: what it says for the tour's schools (app/share-card.ts `cardModel` over the panel as
    // watchSchool shows it), and the arrangement of the site's own made-up samples (ui/tests/share-card-samples.ts), a story
    // and a post of each, by ui/share-card.ts `layoutCard` with a made-up face that both sides reckon alike: a letter's
    // advance is 34 to 74 by its code, a pair's kern 0 to -2, and the ink starts 3 inside and ends 2 inside. The kinds:
    // ["said", fixture, now, viewer, card or null]; ["model", index, card];
    // ["card", model, kind, K, big size, big lines, dropped, [[role, text, x, y, size, weight, color, width, first letter's x,
    //   the letters' x added up], ...], ticks or null, [r, cy, ceiling], [x, y, u]];
    // ["shape", index, [[step, ...], ...]]: the mark's shapes; ["tones", [tone, colors] ...].
    family: 'share-card',
    minCases: 100,
    maxBytes: 170_000,
    modules: [...WATCH_MODULES, 'app/share-card.ts', 'ui/share-card.ts', 'ui/share-card-art.ts', 'ui/tests/share-card-samples.ts', 'state/url.ts', 'pages/render.ts'],
    cases: (site) => {
      const { cardModel } = site['app/share-card.ts'];
      const { layoutCard, CARD_TONES, TICK_COLORS } = site['ui/share-card.ts'];
      const { MARK_SHAPES } = site['ui/share-card-art.ts'];
      const { SAMPLES } = site['ui/tests/share-card-samples.ts'];
      const { shareHref } = site['state/url.ts'];
      const { SITE } = site['pages/render.ts'];
      restatedWatch();
      const cardOf = (card) =>
        card === null ? null : [
          card.name, card.campus, card.place, card.lines.map((line) => [line.tone, line.headline, line.day, line.detail, line.reason, line.said]),
          card.chance === null ? null : [card.chance.number, card.chance.meaning, card.chance.day], card.season, card.asOf, card.host,
        ];
      const said = [
        'tour-closed', 'tour-details', 'tour-tomorrow', 'tour-delayed', 'tour-remote', 'tour-early', 'tour-nothing', 'tour-beside', 'tour-days',
        'tour-evening', 'tour-early-posted', 'tour-note', 'tour-season', 'tour-chance', 'tour-chance-no-delay', 'tour-night', 'tour-calm',
      ].flatMap((key) => {
        const file = tourFixture(key);
        return ['America/New_York', 'America/Chicago'].map((viewer) => {
          const now = Date.parse(file.now);
          const { view } = watchedPanel(site, {
            closings: file.closings, season: file.season, predictions: file.predictions ?? null, row: file.record.row, school: file.school, now, viewer,
          });
          const url = shareHref(`${SITE}/`, { selection: { kind: 'school', id: view.id }, view: null });
          return ['said', key, now, viewer, cardOf(cardModel({ view, url, now: new Date(now), timeZone: viewer }))];
        });
      });

      const face = (text) => {
        let advance = 0;
        let before = 0;
        for (let at = 0; at < text.length; at++) {
          const code = text.charCodeAt(at);
          advance += 34 + ((code * 7) % 41);
          if (at > 0) advance -= (before + code) % 3;
          before = code;
        }
        return { advance, left: -3, right: advance - 2 };
      };
      const round = (value) => Math.round(value * 100) / 100;
      const models = [];
      const cards = [];
      for (const { model, kind } of SAMPLES) {
        let index = models.indexOf(model);
        if (index < 0) index = models.push(model) - 1;
        const made = layoutCard(model, kind, face);
        cards.push([
          'card', index, kind, made.K, made.big.size, made.big.lines, made.dropped,
          made.runs.map((run) => [
            run.role, run.text, round(run.x), round(run.y), run.size, run.weight, run.color, round(run.width), round(run.at[0]),
            round(run.at.reduce((sum, at) => sum + at, 0)),
          ]),
          made.ticks === null ? null : [round(made.ticks.y), round(made.ticks.bar), round(made.ticks.height), made.ticks.lit],
          [round(made.art.r), round(made.art.cy), round(made.art.ceiling)], [round(made.mark.x), round(made.mark.y), made.mark.u],
        ]);
      }
      const dropped = new Set(cards.flatMap((card) => card[6]));
      if (dropped.size === 0) throw new Stop(EXIT_DIFFERS, 'share-card: no card leaves a line out');
      const tones = Object.entries(CARD_TONES).map(([name, colors]) => ['tone', name, colors.field, colors.type, colors.big, colors.small, colors.flake, colors.hill]);
      const shapes = MARK_SHAPES.map((shape, at) => ['shape', at, shape.map(([kind, ...points]) => [kind, ...points.map((point) => Math.round(point * 1e6) / 1e6)])]);
      say(`share-card: ${said.length} schools' cards, ${models.length} samples, ${cards.length} arrangements, left out: ${[...dropped].join(', ')}`);
      return [...said, ...models.map((model, at) => ['model', at, cardOf(model)]), ...cards, ...tones, ['ticks', TICK_COLORS.lit, TICK_COLORS.unlit], ...shapes];
    },
  },
  {
    // How easily a school closes next to those nearby ("How cooked are you"): the row the site reads (data/habit.ts
    // `habitOf`), when its panel has the block at all (app/school.ts `habitFits`, through schoolView), the words
    // (copy-habit.ts), and the numbers of the block's drawing (ui/HabitCard.svelte, restated below; ui/habit-art.ts) and of
    // the picture a student sends (ui/habit-card.ts `drawHabit`, run on a context that writes down what it is told, with the
    // share-card family's made-up face). The kinds:
    // ["row", id, whose, charter, file, row or null]: the row as [part, tier, days, none, home, near, storms, winters];
    // ["word", key, text]; ["phrase", tier, part, closed today, text]; ["scale", tier, text];
    // ["proof", whose, none, days, home, nearby, winters, [[parts], [parts]], title, [[count, name], ...]];
    // ["message", tier, whose, name, text]; ["how", key, text]: a sentence of the page "How Snowlight guesses";
    // ["variant", key, tour file, changes]; ["fits", variant, now, each school's district or null, null or
    //   [id, whose, charter, closed today]]: null where the panel says nothing or waits;
    // ["look", tier, at, size, falling, night, sky, flake, glow]; ["scene", tier, r, x, crest, height, cy, [[x, y, r, opacity], ...]];
    // ["picture", tier, part, whose, name, none, days, home, near, winters, kind, [[words, size, weight, color, first x, y,
    //   the letters' x added up], ...], [[x, y, r, color], ...], [crest, drop, lift, x, cy, r]].
    family: 'habits',
    minCases: 700,
    maxBytes: 330_000,
    modules: [...WATCH_MODULES, 'data/habit.ts', 'copy-habit.ts', 'copy-how.ts', 'ui/habit-art.ts', 'ui/habit-card.ts'],
    cases: (site) => {
      const { habitOf } = site['data/habit.ts'];
      const { habitCopy, ladder, proofParts, pictureProof, message } = site['copy-habit.ts'];
      const { LOOKS, TIERS, STANDS, SNOW, INK, GAP, hillAt, snowfall } = site['ui/habit-art.ts'];
      const { drawHabit } = site['ui/habit-card.ts'];
      restatedWatch();
      restated('web/src/ui/HabitCard.svelte', 'the phrase', `    const { tier, part } = habit;
    if (ask.closedToday && (tier === 1 || tier === 2)) return habitCopy.closedToday[tier];
    return habitCopy.phrases[tier][ladder(part)] ?? '';`);
      restated('web/src/ui/HabitCard.svelte', 'the scene', `  const r = $derived(58 * look.size);
  const x = $derived(W * look.at);
  /** The hill's top: as low as this snowflake needs, and never so high that the night is a strip. */
  const crest = $derived(Math.max(56, r * STANDS + 10 - DROP * (2 * look.at - 1) ** 2));
  const H = $derived(crest + DROP + 16);
  const cy = $derived(hillAt(x, W, crest, DROP) - r * (STANDS - 1));`);
      restated('web/src/ui/HabitCard.svelte', 'the scene\'s snow', `    snowfall(Math.round(look.falling * 0.6)).filter(
      (flake) => Math.hypot(flake.x * W - x, flake.y * crest - cy) > r * 1.1,
    ),`);
      restated('web/src/ui/HabitCard.svelte', 'a falling flake', `          cx={flake.x * W}
          cy={flake.y * crest}
          r={0.6 + flake.size * 1.1}
          opacity={(0.25 + flake.size * 0.5) * Math.min(1, 0.15 + 1.6 * flake.y)}`);
      const round = (value) => Math.round(value * 100) / 100;

      // The rows, good and bad: the pipeline's own list, then files and rows of every other wrong form.
      const golden = fixture('predict/golden/habit_rows.json');
      const example = fixture('schemas/examples/synthetic-habits.json');
      const WHOSE = ['public', 'district', 'private'];
      const rows = [];
      const row = (id, whose, charter, file) => {
        const found = habitOf(file, { id, whose, charter });
        rows.push(['row', id, whose, charter, file, found === null ? null : [found.part, found.tier, found.days, found.none, found.home, found.near, found.storms, found.winters]]);
      };
      const partFor = (id) => parseInt(id, id.length === 8 ? 36 : 10) % 127;
      const fileOf = (one, part) => ({ schema_version: 1, part, parts: 127, districts: [one], schools: [] });
      for (const one of golden.taken) for (const charter of [false, true]) row(one[0], 'public', charter, fileOf(one, partFor(one[0])));
      for (const [, one] of golden.refused) row(one[0], 'public', false, fileOf(one, one[0] === golden.taken[0][0] ? partFor(one[0]) : golden.another));
      for (const [, one] of golden.refused) row(one[0], 'district', false, fileOf(one, partFor(one[0])));
      for (const whose of WHOSE) for (const id of ['9900017', '9900144', 'Z990002F', '9900018']) row(id, whose, false, example);
      const good = golden.taken[4];
      const own = partFor(good[0]);
      const base = fileOf(good, own);
      for (const [path, value] of [
        [['schema_version'], 2], [['schema_version'], '1'], [['part'], own + 1], [['part'], String(own)], [['parts'], 128], [['districts'], null], [['districts'], {}],
        [['districts'], []], [['districts', 0], good.slice(0, 8)], [['districts', 0], [...good, 0]], [['districts', 0], 'row'],
        ...good.slice(1).flatMap((_, at) => [-1, 1.5, '3', null, 10000].map((wrong) => [['districts', 0, at + 1], wrong])),
      ]) row(good[0], 'public', false, changed(base, path, value));
      // Two rows of one district: the first counts. A private school's own list, by its own id.
      row(good[0], 'public', false, { ...base, districts: [[good[0], 9], good] });
      row('Z990002F', 'private', false, { ...example, schools: [], districts: example.schools });
      for (const file of [null, [], 'file', 7]) row(good[0], 'public', false, file);

      // The words.
      const words = [
        ...['less', 'more', 'nearby', 'button', 'story', 'chat', 'ask'].map((key) => ['word', key, habitCopy[key]]),
        ...WHOSE.map((whose) => ['word', whose, habitCopy.whose[whose]]),
        ...TIERS.map((tier) => ['scale', tier, habitCopy.scale[tier]]),
      ];
      const phraseOf = (tier, part, closedToday) => {
        if (closedToday && (tier === 1 || tier === 2)) return habitCopy.closedToday[tier];
        return habitCopy.phrases[tier][ladder(part)] ?? '';
      };
      for (const tier of TIERS) {
        for (const part of [0, 1, 2, 3, 4, 113, 126]) words.push(['phrase', tier, part, false, phraseOf(tier, part, false)]);
        words.push(['phrase', tier, 113, true, phraseOf(tier, 113, true)]);
      }
      const proofs = [];
      for (const whose of WHOSE) {
        for (const [none, days, home, nearby] of [
          [0, 8, 0, 5], [8, 8, 0, 4], [8, 8, 2, 4], [6, 8, 0, 3], [6, 8, 1, 3], [6, 8, 6, 6], [5, 12, 0, 0], [5, 12, 0, 12], [5, 12, 1, 11], [1, 6, 0, 1], [21, 40, 0, 11],
        ]) {
          for (const winters of [1, 4]) {
            const { title, counts } = pictureProof(whose, none, days, home, nearby, winters);
            proofs.push(['proof', whose, none, days, home, nearby, winters, proofParts(whose, none, days, home, nearby), title, counts]);
          }
        }
      }
      const NAMES = ['Synthetic Middle School B', 'Synthetic School No. 2.', 'St. Synthetic Academy'];
      const messages = TIERS.flatMap((tier) => WHOSE.flatMap((whose) => NAMES.map((name) => ['message', tier, whose, name, message(tier, whose, name)])));
      const page = site['copy-how.ts'].howCopy.sections.flatMap(({ blocks }) => blocks).map(({ p }) => p ?? '').join(' ');
      const how = [['habit', 'The more storms we know, the more it counts.']].map(([key, text]) => {
        if (page.split(text).length !== 2) throw new Stop(EXIT_DIFFERS, `habits: the page How Snowlight guesses does not say '${text}' once`);
        return ['how', key, text];
      });

      // When the block stands.
      const variants = new Map();
      const variant = (key, from, changes) => variants.set(key, { from, changes });
      const ROW = ['record', 'row'];
      const ON = [['predictions', 'habits'], '0123456789ab'];
      const today = (at, value) => [['closings', 'days', 0, 'reasons', at], value];
      const DAY0 = ['predictions', 'districts', 0, 'days', 0];
      const heads = (now) => [[...DAY0, 'why', 'reasons'], [
        { kind: 'snow_total', points: 14, low: 6, high: 9, overnight: true }, { kind: 'outlook', points: 5, now, like: [3, 5, 1], to: 2, share: 40, scope: 0, f: [0, 6, 9] },
      ]];
      variant('off', 'tour-chance', []);
      variant('off-empty', 'tour-chance', [[['predictions', 'habits'], '']]);
      variant('off-number', 'tour-chance', [[['predictions', 'habits'], 7]]);
      variant('no-predictions', 'tour-closed', []);
      variant('chance', 'tour-chance', [ON]);
      variant('chance-calm', 'tour-calm', [ON]);
      variant('chance-beside', 'tour-beside', [ON]);
      for (let reason = 0; reason < 8; reason += 1) {
        variant(`chance-reason-${reason}`, 'tour-chance', [ON, [[...DAY0, 'reasons'], [0, reason]]]);
        variant(`tomorrow-reason-${reason}`, 'tour-chance', [ON, [['predictions', 'districts', 0, 'days', 1, 'reasons'], [reason]]]);
        // Another school listed today: of this district (0), of the one next door (3, 5).
        variant(`listed-own-${reason}`, 'tour-chance', [ON, today(0, reason)]);
        variant(`listed-by-${reason}`, 'tour-chance', [ON, today(3, reason)]);
        variant(`listed-tomorrow-${reason}`, 'tour-chance', [ON, today(3, null), [['closings', 'days', 1, 'reasons', 0], reason]]);
      }
      for (let now = 0; now < 12; now += 1) variant(`outlook-${now}`, 'tour-chance', [ON, today(3, null), heads(now), [['predictions', 'forecast_at'], '2027-01-12T10:00:00Z']]);
      const posted = [[['predictions'], { ...tourFixture('tour-chance').predictions, habits: '0123456789ab' }], today(4, null)];
      for (const reason of [null, 0, 1, 2, 3, 4, 5, 6, 7, 8, 255]) {
        variant(`closed-reason-${reason}`, 'tour-closed', [...posted, today(1, reason)]);
        variant(`day-after-reason-${reason}`, 'tour-tomorrow', [[['predictions'], posted[0][1]], today(3, null), [['closings', 'days', 1, 'reasons', 1], reason]]);
        variant(`later-reason-${reason}`, 'tour-days', [...posted, [['closings', 'days', 2, 'reasons', 0], reason]]);
      }
      for (const key of ['tour-delayed', 'tour-remote', 'tour-early']) variant(key, key, posted.slice(0, 1));
      variant('charter', 'tour-chance', [ON, [[...ROW, 2], 2]]);
      variant('online', 'tour-chance', [ON, [[...ROW, 2], 4]]);
      variant('private', 'tour-chance', [ON, [[...ROW, 0], '0000000A'], [[...ROW, 1], 'Synthetic Private School E'], [[...ROW, 2], 1], [[...ROW, 3], null], [[...ROW, 4], null], [[...ROW, 5], null], [['school'], 4]]);
      variant('another-directory', 'tour-chance', [ON, [['closings', 'directory', 'generated_on'], '2026-10-01']]);
      const fits = [];
      const PLACES = [null, [0, 0, 0, 1, -1, 1], [0, 0, 0, 1, -1, -1]];
      const said = new Set();
      for (const [key, { from, changes }] of variants) {
        const file = withChanges(tourFixture(from), changes);
        const now = Date.parse(file.now);
        for (const places of PLACES) {
          const names = places === null ? null : { stamp: TOUR_DIRECTORY, districtOf: (school) => places[school] ?? -1, schools: () => 2, naming: () => null };
          const { view } = watchedPanel(site, {
            closings: file.closings, season: file.season, predictions: file.predictions ?? null, row: file.record.row, school: file.school, now, viewer: file.viewer_zone,
            habits: true, names,
          });
          const block = view.habit;
          said.add(block === undefined ? 'none' : String(block.closedToday));
          fits.push(['fits', key, now, places, block === undefined ? null : [block.id, block.whose, block.charter, block.closedToday]]);
        }
      }
      if (said.size !== 3) throw new Stop(EXIT_DIFFERS, `habits: the panels say only ${[...said].join(', ')}`);

      // The drawing.
      const looks = TIERS.map((tier) => {
        const look = LOOKS[tier];
        return ['look', tier, look.at, look.size, look.falling, look.night, look.sky, look.flake, look.glow];
      });
      const scenes = TIERS.map((tier) => {
        const look = LOOKS[tier];
        const [W, DROP] = [360, 13];
        const r = 58 * look.size;
        const x = W * look.at;
        const crest = Math.max(56, r * STANDS + 10 - DROP * (2 * look.at - 1) ** 2);
        const cy = hillAt(x, W, crest, DROP) - r * (STANDS - 1);
        const snow = snowfall(Math.round(look.falling * 0.6)).filter((flake) => Math.hypot(flake.x * W - x, flake.y * crest - cy) > r * 1.1);
        return ['scene', tier, round(r), round(x), round(crest), round(crest + DROP + 16), round(cy), snow.map((flake) => [
          round(flake.x * W), round(flake.y * crest), round(0.6 + flake.size * 1.1), round((0.25 + flake.size * 0.5) * Math.min(1, 0.15 + 1.6 * flake.y)),
        ])];
      });
      const face = (text) => {
        let advance = 0;
        let before = 0;
        for (let at = 0; at < text.length; at++) {
          const code = text.charCodeAt(at);
          advance += 34 + ((code * 7) % 41);
          if (at > 0) advance -= (before + code) % 3;
          before = code;
        }
        return { advance, left: -3, right: advance - 2 };
      };
      const drawn = (picture, kind) => {
        const letters = [];
        const dots = [];
        const curves = [];
        const shade = { addColorStop: () => undefined };
        const gradients = [];
        const context = {
          font: '', fillStyle: '',
          fillText(text, x, y) {
            const [, weight, size] = /^(\d+) (\d+)px/u.exec(this.font);
            letters.push({ text, size: Number(size), weight: Number(weight), color: this.fillStyle, x, y });
          },
          arc(x, y, r) { dots.push([round(x), round(y), round(r), this.fillStyle]); },
          createLinearGradient: () => shade,
          createRadialGradient: (...at) => { gradients.push(at); return shade; },
          quadraticCurveTo: (...at) => void curves.push(at),
          moveTo: (...at) => void curves.push(at),
        };
        for (const name of ['fillRect', 'beginPath', 'closePath', 'fill', 'save', 'clip', 'restore', 'lineTo']) context[name] = () => undefined;
        drawHabit(context, picture, kind, face);
        const runs = [];
        for (const one of letters) {
          const last = runs.at(-1);
          if (last !== undefined && last.y === one.y && last.size === one.size && last.color === one.color && one.x > last.x && one.x - last.x < 1.1 * one.size) {
            last.text += one.text;
            last.sum += one.x;
            last.x = one.x;
          } else runs.push({ ...one, from: one.x, sum: one.x });
        }
        // The first curve is the night's edge under the snowflake, the last the snow's own.
        const quads = curves.filter((at) => at.length === 4);
        const middle = (at) => (at[1] + at[3]) / 2;
        const drop = (quads.at(-1)[3] - quads.at(-1)[1]) / 2;
        const crest = middle(quads.at(-1));
        const [x, cy, , , , reach] = gradients[0];
        return [
          runs.map((run) => [run.text, run.size, run.weight, run.color, round(run.from), round(run.y), round(run.sum)]), dots,
          [round(crest), round(drop), round(crest - middle(quads[0])), round(x), round(cy), round(reach / 2.1)],
        ];
      };
      const pictures = [];
      const LONG = [
        'Synthetic Middle School B', 'Oak', 'Synthetic Street-Pine Hollow Regional High School of Science and Technology',
        'The Synthetic Consolidated Independent School District of Upper Pine Hollow and Lower Oak Township', 'Syntheticpinehollowconsolidatedschool',
      ];
      const ROWS = { 1: [3, 9], 2: [4, 8], 3: [6, 6], 4: [8, 4], 5: [10, 5] };
      for (const tier of TIERS) {
        for (let part = 0; part < 5; part += 1) {
          const [none, near] = ROWS[tier];
          const whose = WHOSE[part % 3];
          const [home, winters] = [part === 3 ? 1 : 0, part === 1 ? 1 : 5];
          const name = LONG[(tier + part) % LONG.length];
          const habit = { part, tier, days: 12, none, home, near, storms: 8, winters };
          for (const kind of ['story', 'chat']) {
            pictures.push(['picture', tier, part, whose, name, none, 12, home, near, winters, kind, ...drawn({ id: '9900017', name, whose, habit, host: 'snowlightmap.com' }, kind)]);
          }
        }
      }
      const inks = [['ink', 'snow', ...SNOW], ...Object.entries(INK).map(([key, color]) => ['ink', key, color]), ['reach', round(STANDS), round(GAP)]];
      say(`habits: ${rows.length} rows, ${rows.filter((one) => one[5] !== null).length} taken; ${fits.length} panels, ${fits.filter((one) => one[4] !== null).length} with the block; ${pictures.length} pictures`);
      return [...rows, ...words, ...proofs, ...messages, ...how, ...[...variants].map(([key, { from, changes }]) => ['variant', key, `tour/${from}.json`, changes]), ...fits, ...looks, ...scenes, ...inks, ...pictures];
    },
  },
  {
    // What the share button hands over and the school's phone and address (lead R39): the site's own
    // share card for the panel as watchSchool shows it (watchedPanel), its text alone (app/share-card.ts
    // `cardModel`, copy-share.ts `alt`), over the tour fixtures, each at its own moment and over a sweep
    // of days and viewers, and over changed copies of some: a campus, a private school, a file of the
    // night before, another directory's, no predictions file and one made before the closings file; the
    // facts under the panel; the phone's form; and the link the site shares. The kinds of case:
    // ["variant", key, path, changes]: as school-states names one;
    // ["answer", index, text]: every distinct text once, null where the site offers no card;
    // ["case", variant, now, viewer, answer];
    // ["facts", row, [[label, lines, href], ...]]: the panel's Address and Phone facts for a details
    //   row, in the site's order;
    // ["phone", digits, format.phone(digits)]; ["link", id, the site's link to the school].
    family: 'school-share',
    minCases: 120,
    maxBytes: 60_000,
    modules: [...WATCH_MODULES, 'app/share-card.ts', 'copy.ts', 'copy-format.ts', 'state/url.ts', 'pages/render.ts'],
    cases: (site) => {
      const { cardModel } = site['app/share-card.ts'];
      const { copy } = site['copy.ts'];
      const { format } = site['copy-format.ts'];
      const { shareHref } = site['state/url.ts'];
      const { SITE } = site['pages/render.ts'];
      restatedWatch();
      const at = (text) => Date.parse(text);
      const linkOf = (id) => shareHref(`${SITE}/`, { selection: { kind: 'school', id }, view: null });
      const FIXTURES = [
        'tour-closed', 'tour-details', 'tour-tomorrow', 'tour-delayed', 'tour-remote', 'tour-early', 'tour-nothing', 'tour-beside', 'tour-days',
        'tour-evening', 'tour-early-posted', 'tour-note', 'tour-season', 'tour-chance', 'tour-chance-no-delay', 'tour-night', 'tour-calm',
      ];
      const variants = new Map(FIXTURES.map((key) => [key, { base: key, changes: [] }]));
      const variant = (key, base, changes) => variants.set(key, { base, changes });
      const ROW = ['record', 'row'];
      variant('campus', 'tour-closed', [[[...ROW, 1], 'Synthetic Middle School B - North Campus']]);
      variant('campus-chance', 'tour-chance', [[[...ROW, 1], 'Synthetic Middle School B - North Campus']]);
      variant('full-stop', 'tour-closed', [[[...ROW, 1], 'Synthetic School No. 2.']]);
      const PRIVATE = [[[...ROW, 0], '0000000A'], [[...ROW, 1], 'Synthetic Private School E'], [[...ROW, 2], 1], [[...ROW, 3], null], [[...ROW, 4], null], [[...ROW, 5], null], [['school'], 4]];
      variant('private', 'tour-chance', PRIVATE);
      variant('night-before', 'tour-delayed', [[['closings', 'generated_at'], '2027-01-12T03:20:00Z']]);
      variant('another-directory', 'tour-closed', [[['closings', 'directory', 'generated_on'], '2026-10-01']]);
      variant('no-chances', 'tour-chance', [[['predictions'], null]]);
      variant('status-first', 'tour-beside', [[['closings', 'generated_at'], '2027-01-12T11:40:00Z'], [['predictions', 'generated_at'], '2027-01-12T11:45:00Z']]);
      variant('chance-first', 'tour-beside', [[['closings', 'generated_at'], '2027-01-12T11:50:00Z'], [['predictions', 'generated_at'], '2027-01-12T11:30:00Z']]);

      const answers = answerTable();
      const caseLines = [];
      let offered = 0;
      const one = (key, now, viewer) => {
        const { base, changes } = variants.get(key);
        const file = withChanges(tourFixture(base), changes);
        const { closings, view } = watchedPanel(site, {
          closings: file.closings, season: file.season, predictions: file.predictions ?? null, row: file.record.row, school: file.school, now, viewer,
        });
        if (closings === null) throw new Stop(EXIT_CANNOT_LOAD, `school-share: the site refuses ${key}'s closings`);
        const card = cardModel({ view, url: linkOf(view.id), now: new Date(now), timeZone: viewer });
        if (card !== null) offered += 1;
        caseLines.push(['case', key, now, viewer, answers.index(card === null ? null : card.alt)]);
      };
      const VIEWERS = ['America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Phoenix', 'Pacific/Honolulu'];
      for (const [key, { base }] of variants) {
        const own = tourFixture(base);
        const now = at(own.now);
        for (const viewer of VIEWERS) one(key, now, viewer);
        // Two hours, eight and a day on: a file of an hour before, of the day before, and none that says the day.
        for (const later of [2 * HOUR_MS, 8 * HOUR_MS, DAY_MS]) one(key, now + later, own.viewer_zone);
      }

      const tourRow = tourFixture('tour-closed').record.row;
      const rows = [
        [], [[6, '12 SAMPLE ST'], [7, 'SAMPLETON'], [9, '00000'], [14, '4045550100']], [[6, '12 Sample Street NW'], [7, 'Sampleton'], [14, '4045550100']],
        [[6, "9 O'SAMPLE RD, STE 4B"], [9, '00000']], [[7, 'ST SAMPLE']], [[7, 'MCSAMPLE'], [9, '00000']], [[9, '00000'], [14, '2125550199']], [[14, '8005550142']],
      ].map((changes) => {
        const row = copyOf(tourRow);
        for (const [column, value] of changes) row[column] = value;
        return row;
      });
      const wanted = new Set([copy.detail.address, copy.detail.phone]);
      const tour = tourFixture('tour-closed');
      const facts = rows.map((row) => {
        const { view } = watchedPanel(site, {
          closings: tour.closings, season: tour.season, predictions: null, row, school: tour.school, now: at(tour.now), viewer: tour.viewer_zone,
        });
        return ['facts', row, view.facts.filter((fact) => wanted.has(fact.label)).map((fact) => [fact.label, fact.lines, fact.href])];
      });
      const PHONES = ['4045550100', '0000000000', '404555010', '40455501000', '404-555-0100', ' 4045550100', '4045550100 ', '+14045550100', '404555010x', ''];
      for (const [, trap] of TEXT_TRAPS) PHONES.push(trap('4045550100'));
      const phones = [...new Set(PHONES)].map((digits) => ['phone', digits, answer(() => format.phone(digits))]);
      const links = [tourRow[0], '0000000A', 'A1900000'].map((id) => ['link', id, linkOf(id)]);

      if (offered < 60 || offered === caseLines.length) throw new Stop(EXIT_DIFFERS, `school-share: ${offered} of ${caseLines.length} cases offer a card`);
      say(`school-share: ${caseLines.length} cases, ${offered} with a card, ${answers.size} distinct texts`);
      return [
        ...[...variants].map(([key, { base, changes }]) => ['variant', key, `tour/${base}.json`, changes]),
        ...answers.lines(),
        ...caseLines,
        ...facts,
        ...phones,
        ...links,
      ];
    },
  },
  {
    // Which live file the screen keeps, how often it reads each and when it shows again by
    // the clock (route-to-phone step 1c): the site's own rules and numbers, for the app's
    // LiveSchedule. The kinds of case:
    // ["closings", prev, next, answer]: newerClosings(prev, next) for two closings files,
    //   each the pipeline's file (prev: the examples file, next: the live golden file, so the
    //   two are told apart) with its generated_at set to the stamp given, or null for none;
    //   the answer "prev", "next" or null, as the file handed back;
    // ["predictions", prev, next, answer]: newerPredictions the same way (prev: the examples
    //   predictions file, next: the golden one);
    // ["pace", {closingsEvery, closingsTimeout, chancesEvery, chancesTimeout, seasonEvery, copyWait, copyAge, chanceAge}]:
    //   the site's LIVE_POLL_MS, LIVE_READ_TIMEOUT_MS, LIVE_SIDE_POLL_MS,
    //   PREDICTIONS_READ_TIMEOUT_MS and SEASON_READ_MS, in milliseconds; and what its copies
    //   go by, for the app's KeptRules (lead ruling R39): its worker's LIVE_TIMEOUT_SECONDS and
    //   the age it keeps the directory to (CACHE_LIMITS.staticData), and PREDICTIONS_FRESH_MS;
    // ["turn", now, at, wait]: the site's turnTimer set to `at` (an instant, "NaN", or null for
    //   none) at `now`: the wait it asks setTimeout for, in milliseconds, or null for no timer.
    //   The timer is the site's own; setTimeout is a stand-in that only notes the wait.
    family: 'newer',
    minCases: 80,
    maxBytes: 15_000,
    modules: ['data/live.ts', 'data/season.ts', 'data/closings.ts', 'data/map-day.ts', 'data/school-day.ts', 'pwa/config.ts'],
    cases: (site) => {
      const { PREDICTIONS_FRESH_MS } = site['data/school-day.ts'];
      const { LIVE_TIMEOUT_SECONDS, CACHE_LIMITS } = site['pwa/config.ts'];
      const live = site['data/live.ts'];
      const { newerClosings, newerPredictions, turnTimer } = live;
      const { SEASON_READ_MS } = site['data/season.ts'];
      const { parseClosings } = site['data/closings.ts'];
      const { parsePredictions } = site['data/map-day.ts'];
      const STAMPS = [null, '2027-01-12T11:50:00Z', '2027-01-12T11:50:01Z', '2027-01-12T11:49:59Z', '2027-01-13T00:00:00Z', '2026-12-31T23:59:59Z'];
      const PAIRS = [
        ['closings', newerClosings, parseClosings, 'schemas/examples/synthetic-closings.json', 'live/golden/synthetic_closings.json'],
        ['predictions', newerPredictions, parsePredictions, 'schemas/examples/synthetic-predictions.json', 'predict/golden/synthetic_predictions.json'],
      ];
      const cases = [];
      for (const [kind, newer, parse, prevPath, nextPath] of PAIRS) {
        const fileOf = (path, stamp) => {
          if (stamp === null) return null;
          const file = parse(changed(fixture(path), ['generated_at'], stamp));
          if (file === null) throw new Stop(EXIT_CANNOT_LOAD, `newer: the site refuses ${path} stamped ${stamp}`);
          return file;
        };
        for (const prevStamp of STAMPS) {
          for (const nextStamp of STAMPS) {
            const prev = fileOf(prevPath, prevStamp);
            const next = fileOf(nextPath, nextStamp);
            const kept = newer(prev, next);
            cases.push([kind, prevStamp, nextStamp, kept === null ? null : kept === prev ? 'prev' : kept === next ? 'next' : 'neither']);
          }
        }
      }
      cases.push([
        'pace',
        {
          closingsEvery: live.LIVE_POLL_MS,
          closingsTimeout: live.LIVE_READ_TIMEOUT_MS,
          chancesEvery: live.LIVE_SIDE_POLL_MS,
          chancesTimeout: live.PREDICTIONS_READ_TIMEOUT_MS,
          seasonEvery: SEASON_READ_MS,
          copyWait: LIVE_TIMEOUT_SECONDS * 1000,
          copyAge: CACHE_LIMITS.staticData.maxAgeSeconds * 1000,
          chanceAge: PREDICTIONS_FRESH_MS,
        },
      ]);
      // The turn timer's wait: the site's own timer, its setTimeout a stand-in that notes the
      // wait it is asked for (and never runs anything).
      const NOW = Date.parse('2027-01-12T11:55:00Z');
      const MINUTE = MINUTE_MS;
      const offsets = [null, NaN, -MINUTE, -1, 0, 1, MINUTE, HOUR_MS, 6 * HOUR_MS - 1, 6 * HOUR_MS, 6 * HOUR_MS + 1, 2 * DAY_MS];
      const realSet = globalThis.setTimeout;
      const realClear = globalThis.clearTimeout;
      try {
        for (const offset of offsets) {
          let asked = null;
          globalThis.setTimeout = (run, wait) => {
            asked = wait;
            return 0;
          };
          globalThis.clearTimeout = () => undefined;
          const timer = turnTimer(() => undefined, () => NOW);
          const at = offset === null ? null : NOW + offset;
          timer.set(at === null ? null : new Date(at), new Date(NOW));
          cases.push(['turn', NOW, at === null ? null : num(at), asked]);
        }
      } finally {
        globalThis.setTimeout = realSet;
        globalThis.clearTimeout = realClear;
      }
      return cases;
    },
  },
  {
    // The school details (route step 7): the index and the shards as details.ts reads them, over
    // a made-up directory of six schools, and one school's record through the site's own reader
    // (createDetailsSource), whose fetch is a stand-in that answers with these files. Kinds of
    // case:
    // ["index", name, json, accepted]: an index file, and whether parseShardIndex takes it;
    // ["base", json]: the shard the next ones change; its `shown` column (S3) is no part of
    //   any site answer: the site reads none here;
    // ["shard", name, changes, accepted]: that shard with each change made (withChanges), and
    //   whether parseShard takes it;
    // ["shardOf", firstIds, id, n] and ["compare", a, b, sign]: details-format.ts shardOf and
    //   the sign of compareSchoolIds;
    // ["get", id, indexStamp, shardStamp, record]: the reader's answer for a school, the index
    //   and the shard each stamped with a directory (null for their own): the site's record as
    //   JSON, or null for no such school.
    family: 'details-shards',
    minCases: 110,
    maxBytes: 25_000,
    modules: ['data/details.ts', 'data/details-format.ts', 'data/files.ts'],
    cases: async (site) => {
      const { parseShardIndex, parseShard, createDetailsSource } = site['data/details.ts'];
      const { shardOf, compareSchoolIds } = site['data/details-format.ts'];
      const { createDataFiles } = site['data/files.ts'];
      const { ids, names, districts } = SYNTHETIC_DIRECTORY;
      const near = (at, metres) => [at, ids[at], names[at], metres, -84.25 - at / 100, 33.5 + at / 100];
      const row = (at, flags, district, rest) => [
        ids[at],
        names[at],
        flags,
        district,
        district === null ? null : districts.ids[district],
        district === null ? null : districts.names[district],
        ...rest,
      ];
      const shard = {
        schema_version: 1,
        directory: TOUR_DIRECTORY,
        first: 0,
        rows: [
          row(0, 0, 0, ['1 EXAMPLE ST', 'EXAMPLE', 'GA', '00000', 'Example County', 'PK', '05', 412, '2005550100', [near(1, 0), near(2, 1609)]]),
          row(1, 0, 0, [null, null, 'GA', null, null, '06', '08', null, null, []]),
          row(2, 2, 1, ['3 Example Ave', 'Example', 'GA', '00000', null, '09', '12', 0, null, [near(3, 8047)]]),
          row(3, 4, 1, [null, null, 'GA', null, null, null, '13', 1000000, '9995550199', []]),
          row(4, 1, null, ['5 EXAMPLE RD', 'EXAMPLE', 'AK', '99999', 'Example Borough', 'KG', null, 85, null, [near(0, 12), near(1, 13), near(2, 14), near(5, 15)]]),
          row(5, 7, null, [null, null, 'GA', null, null, 'TK', '01', 1, null, []]),
        ],
        shown: [
          [names[0], districts.names[0]],
          [names[1], districts.names[0]],
          [names[2], districts.names[1]],
          [names[3], districts.names[1]],
          [names[4], null],
          [names[5], null],
        ],
      };
      const index = { schema_version: 1, directory: TOUR_DIRECTORY, shards: 1, first_ids: [ids[0]], files: ['0.0123456789.json'] };
      const cases = [];

      const without = (key) => changed(index, [key], REMOVE);
      const INDEXES = [
        ['as it is', index],
        ['two shards, one unhashed', { ...index, shards: 2, first_ids: [ids[0], ids[4]], files: ['0.0123456789.json', '1.json'] }],
        ['another version', { ...index, schema_version: 2 }],
        ['the version as text', { ...index, schema_version: '1' }],
        ['no directory', without('directory')],
        ['a stamp with no day', { ...index, directory: { schools: 6, districts: 2 } }],
        ['a stamp with a day not a day', { ...index, directory: { ...TOUR_DIRECTORY, generated_on: '2026-9-24' } }],
        ['a stamp with a negative count', { ...index, directory: { ...TOUR_DIRECTORY, schools: -1 } }],
        ['a count of shards not the shards', { ...index, shards: 2 }],
        ['no count of shards', without('shards')],
        ['no first ids', without('first_ids')],
        ['no files', without('files')],
        ['no shard at all', { ...index, shards: 0, first_ids: [], files: [] }],
        ['a file short', { ...index, shards: 2, first_ids: [ids[0], ids[4]] }],
        ['a first id a number', { ...index, first_ids: [1] }],
        ['a first id that is no id', { ...index, first_ids: ['x'] }],
        ['a file a number', { ...index, files: [0] }],
        ['a file up a folder', { ...index, files: ['../0.json'] }],
        ['a file elsewhere', { ...index, files: ['//example.com/0.json'] }],
        ['a file with no number', { ...index, files: ['.json'] }],
        ['a short hash', { ...index, files: ['0.012345678.json'] }],
        ['a hash in capitals', { ...index, files: ['0.ABCDEF0123.json'] }],
        ['a file and a line', { ...index, files: ['0.json\n'] }],
        ['full-width digits', { ...index, files: ['\uff10.json'] }],
        ['a list', [index]],
        ['null', null],
      ];
      for (const [name, file] of INDEXES) cases.push(['index', name, file, parseShardIndex(file) !== null]);

      cases.push(['base', shard]);
      const at = (column, value) => [[['rows', 0, column], value]];
      const long = 'x'.repeat(200);
      const SHARDS = [
        ['as it is', []],
        ['another version', [[['schema_version'], 2]]],
        ['no stamp', [[['directory'], null]]],
        ['a first not at a shard', [[['first'], 1]]],
        ['a first past the directory', [[['first'], 256]]],
        ['a later shard', [[['first'], 256], [['directory', 'schools'], 262]]],
        ['a school past the directory', [[['directory', 'schools'], 5]]],
        ['a first that is text', [[['first'], '0']]],
        ['a first that is not whole', [[['first'], 0.5]]],
        ['no rows', [[['rows'], []]]],
        ['rows an object', [[['rows'], {}]]],
        ['a row an object', [[['rows', 5], {}]]],
        ['a row short', [[['rows', 5], []]]],
        ['a nameless id', at(0, '')],
        ['an id short', at(0, '00000000001')],
        ['a private id in small letters', at(0, '0000000a')],
        ['an id a number', at(0, 1)],
        ['a blank name', at(1, ' \u00a0\ufeff')],
        ['a name of 200', at(1, long)],
        ['a name of 201', at(1, `${long}x`)],
        ['a name of one U+0085', at(1, '\u0085')],
        ['flags 8', at(2, 8)],
        ['flags true', at(2, true)],
        ['flags negative', at(2, -1)],
        ['a district with no id', at(4, null)],
        ['a district id short', at(4, '000001')],
        ['a district id in Arabic-Indic digits', at(4, '\u0660\u0660\u0660\u0660\u0660\u0660\u0661')],
        ['a district with a blank name', at(5, '')],
        ['a district id with no district', at(3, null)],
        ['a district past any index', at(3, 4294967295)],
        ['the last index a district may be', at(3, 4294967294)],
        ['a street a number', at(6, 1)],
        ['a blank street', at(6, '')],
        ['a blank city', at(7, '\n')],
        ['a state in small letters', at(8, 'ga')],
        ['no state', at(8, null)],
        ['a state of three', at(8, 'GAA')],
        ['a zip of nine', at(9, '00000-0000')],
        ['a zip a number', at(9, 0)],
        ['a county of 201', at(10, `${long}x`)],
        ['a grade not a code', at(11, '1')],
        ['an ungraded grade', at(12, 'UG')],
        ['a grade a number', at(12, 5)],
        ['students not whole', at(13, 1.5)],
        ['students past the most', at(13, 1000001)],
        ['a phone from 1', at(14, '1995550100')],
        ['a phone of nine', at(14, '200555010')],
        ['nearby null', at(15, null)],
        ['five nearby', at(15, [near(1, 0), near(1, 0), near(1, 0), near(1, 0), near(1, 0)])],
        ['a nearby short', at(15, [near(1, 0).slice(0, 5)])],
        ['a nearby too far', at(15, [near(1, 8048)])],
        ['a nearby not whole', at(15, [near(1, 0.5)])],
        ['a nearby with no place', at(15, [[null, ...near(1, 0).slice(1)]])],
        ['a nearby off the earth', at(15, [[...near(1, 0).slice(0, 4), -181, 0]])],
        ['a nearby past the pole', at(15, [[...near(1, 0).slice(0, 4), 0, 90.5]])],
        ['a nearby on the line', at(15, [[...near(1, 0).slice(0, 4), -180, -90]])],
        ['a nearby id short', at(15, [[1, '1', ...near(1, 0).slice(2)]])],
        ['no shown names', [[['shown'], null]]],
        ['shown names short', [[['shown'], []]]],
      ];
      for (const [name, changes] of SHARDS) {
        cases.push(['shard', name, changes, parseShard(withChanges(shard, changes)) !== null]);
      }

      const FIRSTS = [[], [ids[0]], [ids[0], '000000000003', ids[4]], ['000000000002', 'A0000000', 'Z0000000'], ['', 'x']];
      for (const firsts of FIRSTS) {
        for (const id of [...ids, '000000000000', '999999999999', '00000000', 'ZZZZZZZZ']) cases.push(['shardOf', firsts, id, shardOf(firsts, id)]);
      }
      const PAIRS = [[ids[0], ids[1]], [ids[1], ids[0]], [ids[0], ids[0]], [ids[4], ids[0]], [ids[3], ids[4]], ['Z0000000', 'A0000000'], ['x', 'X'], ['\u212a', 'K'], ['\ufffd', '\u{10000}']];
      for (const [a, b] of PAIRS) cases.push(['compare', a, b, Math.sign(compareSchoolIds(a, b))]);

      // The site's own reader of one school, its files answered from here.
      const OTHER = { ...TOUR_DIRECTORY, generated_on: '2026-09-25' };
      const files = createDataFiles(['schools/details/index.fedcba9876.json'], 'https://site.invalid/data/');
      const GETS = [
        ...ids.map((id) => [id, null, null]),
        ['000000000005', null, null],
        ['000000000000', null, null],
        ['0000000C', null, null],
        [ids[0], OTHER, null],
        [ids[0], null, OTHER],
        [ids[0], OTHER, OTHER],
      ];
      for (const [id, indexStamp, shardStamp] of GETS) {
        const answers = {
          'https://site.invalid/data/schools/details/index.fedcba9876.json': { ...index, directory: indexStamp ?? TOUR_DIRECTORY },
          'https://site.invalid/data/schools/details/0.0123456789.json': { ...shard, directory: shardStamp ?? TOUR_DIRECTORY },
        };
        const source = createDetailsSource(files, async (url) => Response.json(answers[url]));
        cases.push(['get', id, indexStamp, shardStamp, await source.get(id)]);
      }
      return cases;
    },
  },
  {
    // The site's search (lane PICK, R36) over a made-up index its own builder wrote: every name,
    // town, id and place below is invented, and the ZIP codes are none the mail uses.
    // ["index", base64 of encodeIndex(SEARCH_RECORDS)'s bytes]: the file, inflated;
    // ["record", place in the file, id, kind, name, shown or null, sub, state, lat, lon]: every
    //   record, as SearchIndex.record gives it (kind as the file codes it: 0 school, 1 district,
    //   2 city, 3 ZIP);
    // ["search", text, limit, near or null, [schools], [cities], [zips], order]: SearchEngine.search
    //   (near as [lat, lon, km]; order by group: 0 schools, 1 cities, 2 ZIPs). A hit is
    //   [id, kind, match (0 exact, 1 prefix, 2 fuzzy), highlight, shown highlight or null];
    // ["rows", text, [[id, [[text, matched]...], second line]...]]: the schools and districts
    //   among searchOptions' rows, as the site's list draws them, with the one fix its build
    //   would make for these names (SEARCH_FIXES), which the index carries as a shown name;
    // ["refused", what, [[offset, byte]...], length kept or null]: the index with these bytes
    //   changed, then cut, which loadIndex refuses.
    family: 'search',
    minCases: 250,
    maxBytes: 200_000,
    modules: ['search/encode.ts', 'search/decode.ts', 'search/engine.ts', 'app/search.ts'],
    cases: (site) => {
      const { encodeIndex } = site['search/encode.ts'];
      const { loadIndex } = site['search/decode.ts'];
      const { SearchEngine } = site['search/engine.ts'];
      const { searchOptions } = site['app/search.ts'];
      const { bytes } = encodeIndex(SEARCH_RECORDS);
      const index = loadIndex(bytes);
      const engine = new SearchEngine(index);
      const kinds = ['school', 'district', 'city', 'zip'];
      const matched = ['exact', 'prefix', 'fuzzy'];
      const groups = ['schools', 'cities', 'zips'];
      const ranges = (list) => list.map(([from, to]) => [from, to]);
      const hit = (h) => [h.id, kinds.indexOf(h.kind), matched.indexOf(h.match), ranges(h.highlight), h.shownHighlight === undefined ? null : ranges(h.shownHighlight)];
      const cases = [['index', Buffer.from(bytes).toString('base64')]];
      for (let file = 0; file < index.recordCount; file += 1) {
        const r = index.record(file);
        cases.push(['record', file, r.id, kinds.indexOf(r.kind), r.name, r.shown ?? null, r.sub, r.state, r.lat, r.lon]);
      }
      for (const [text, limit = 16, near = null] of SEARCH_TEXTS) {
        const found = engine.search(text, limit, near === null ? undefined : { lat: near[0], lon: near[1], km: near[2] });
        cases.push(['search', text, limit, near, found.schools.map(hit), found.cities.map(hit), found.zips.map(hit), found.order.map((name) => groups.indexOf(name))]);
        if (limit === 16 && near === null) {
          const rows = searchOptions(found, 'x', SEARCH_FIXES).filter((row) => row.section === 'school' || row.section === 'district');
          cases.push(['rows', text, rows.map((row) => [row.hit.id, row.parts.map((part) => [part.text, part.match]), row.sub])]);
        }
      }
      for (const [what, changes, kept] of [
        ['another first number', [[0, 0]], null],
        ['a later format', [[4, 3]], null],
        ['a later normalizer', [[6, 3]], null],
        ['one record more', [[8, (bytes[8] + 1) & 0xff]], null],
        ['a group one larger', [[20, (bytes[20] + 1) & 0xff]], null],
        ['coordinates of eight decimals', [[32, 8]], null],
        ['another section count', [[34, 12]], null],
        ['a section past the end', [[43, 0x7f]], null],
        ['a dictionary cut short', [[40 + 8 * 8 + 4, (bytes[40 + 8 * 8 + 4] + 255) & 0xff]], null],
        ['half the file', [], bytes.length >> 1],
        ['the header alone', [], 40],
        ['nothing', [], 0],
      ]) {
        const changed = bytes.slice();
        for (const [at, value] of changes) changed[at] = value;
        let refused = false;
        try {
          loadIndex(kept === null ? changed : changed.slice(0, kept));
        } catch {
          refused = true;
        }
        if (!refused) throw new Error(`the site's reader takes an index with ${what}`);
        cases.push(['refused', what, changes, kept]);
      }
      return cases;
    },
  },
  {
    // School, district and place names as the site shows them (lane PICK, R36): made-up names
    // ("Tarn", "Hollin", "Ox") around each word the site's rules read.
    // ["name", state or null, district, written, shown, [ranges in], [ranges out]]: nameLayout's
    //   pieces joined, with no fix, and shownRanges of three stretches of the written name;
    // ["place", written, casedName(written)];
    // ["words", contexts]: the words NAME_CONTEXTS, then for each word NAME_KEYS
    // ["pairs", word, state or null, [shown...]]: the shown form of `Ox <word> <context> Yu`
    //   and then of `Ox <context> <word>` for each context, in order;
    // ["state", id, stateOfId(id)].
    family: 'written-names',
    minCases: 400,
    maxBytes: 270_000,
    modules: ['text/names.ts', 'text/school-names.ts'],
    cases: (site) => {
      const { nameLayout, shownRanges, casedName } = site['text/names.ts'];
      const { stateOfId } = site['text/school-names.ts'];
      const shown = (raw, hint) => nameLayout(raw, hint).map((piece) => piece.text).join('');
      const cases = [];
      const name = (raw, state = null, district = false) => {
        const layout = nameLayout(raw, { state, district });
        const size = raw.length;
        const given = [[0, Math.min(2, size)], [size >> 1, Math.min(size, (size >> 1) + 3)], [Math.max(0, size - 4), size]];
        cases.push(['name', state, district, raw, layout.map((piece) => piece.text).join(''), given, shownRanges(layout, raw, given)]);
      };
      for (const word of NAME_ALWAYS) {
        name(`TARN ${word} HOLLIN`);
        name(`Tarn ${word.charAt(0)}${word.slice(1).toLowerCase()}. of Hollin`);
        name(`${word}. TARN/${word}`, 'PA');
      }
      for (const [raw, state, district] of NAME_ODD) name(raw, state ?? null, district ?? false);
      for (const raw of ['TARNBY, PA', 'Tarnby, PA', "O'HOLLIN SPRINGS, OH", 'ST TARN, MN', 'MCTARN OF THE HOLLIN, NJ']) cases.push(['place', raw, casedName(raw)]);
      cases.push(['words', NAME_CONTEXTS]);
      for (const word of NAME_KEYS) {
        for (const state of word === 'MS' || word === 'SC' || word === 'MO' || word === 'PA' ? [null, word] : [null]) {
          cases.push(['pairs', word, state, NAME_CONTEXTS.flatMap((context) => [shown(`Ox ${word} ${context} Yu`, { state }), shown(`Ox ${context} ${word}`, { state })])]);
        }
      }
      for (const id of ['420000000101', '4200000', 'A1B2C3D4', '990000000001', '720000000001', '42000000010', '', '12 456789012']) cases.push(['state', id, stateOfId(id)]);
      return cases;
    },
  },
  {
    // The two live roots (lane NET, R36d): the site's own `rootedFetch` on a fake clock and a fake
    // network (`siteVisit`), and `liveRootOf`.
    // ["root", text, liveRootOf(text)];
    // ["visit", [read...], [what came of each...]], as `siteVisit` says them.
    family: 'live-roots',
    minCases: 250,
    maxBytes: 110_000,
    modules: ['data/live-roots.ts', 'pwa/config.ts'],
    cases: async (site) => {
      const roots = site['data/live-roots.ts'];
      const { liveRootOf } = site['pwa/config.ts'];
      const cases = [['times', roots.LIVE_ROOT_RETRY_MS, roots.LIVE_ROOT_SECOND_EVERY_MS, roots.LIVE_ROOT_WAIT_MS]];
      for (const text of ROOT_TEXTS) cases.push(['root', text, liveRootOf(text)]);
      for (const first of FIRST_ANSWERS) {
        for (const second of SECOND_ANSWERS) {
          const reads = [[0, 0, 'closings', first, second]];
          cases.push(['visit', reads, await siteVisit(roots, reads)]);
        }
      }
      for (const reads of visitScripts(72)) cases.push(['visit', reads, await siteVisit(roots, reads)]);
      return cases;
    },
  },
];

class Stop extends Error {
  /**
   * @param {number} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function say(line) {
  process.stdout.write(`${line}\n`);
}

/** The real file a path names, through every symbolic link; the path itself if there is none. */
function realFile(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** A repository path with forward slashes, whatever the machine. */
function repoPath(absolute) {
  return relative(REPO, absolute).split(sep).join('/');
}

function nodeIsNewEnough() {
  const [major, minor] = process.versions.node.split('.').map((part) => Number(part));
  return major > 22 || (major === 22 && minor >= 18);
}

// Writing ------------------------------------------------------------------------------

/** A JSON string in ASCII: everything outside it is written as a \u escape. */
function quote(text) {
  return JSON.stringify(text).replace(
    /[\u007f-\uffff]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * One value as JSON on one line, with sorted keys. Refuses what JSON cannot hold: a
 * golden answer is null, true, false, a finite number, a string, a list or a plain object.
 * @param {unknown} value
 * @param {string} where
 * @returns {string}
 */
function canonical(value, where) {
  if (value === null) return 'null';
  if (typeof value === 'string') return quote(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Stop(EXIT_CANNOT_LOAD, `${where} is ${value}, which JSON cannot hold`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item, index) => canonical(item, `${where}[${index}]`)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const kind = Object.getPrototypeOf(value);
    if (kind !== Object.prototype && kind !== null) {
      throw new Stop(EXIT_CANNOT_LOAD, `${where} is not a plain object`);
    }
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${quote(key)}:${canonical(value[key], `${where}.${key}`)}`).join(',')}}`;
  }
  throw new Stop(EXIT_CANNOT_LOAD, `${where} is a ${typeof value}, which a golden file cannot hold`);
}

/** The whole text of a golden file. */
function fileText(made) {
  const lines = [`{"family": ${quote(made.family)}, "min_cases": ${made.minCases}, "made_from": [`];
  made.madeFrom.forEach((source, index) => {
    const comma = index < made.madeFrom.length - 1 ? ',' : '';
    lines.push(`{"path": ${quote(source.path)}, "sha256": ${quote(source.sha256)}}${comma}`);
  });
  lines.push('], "cases": [');
  made.caseLines.forEach((line, index) => {
    lines.push(line + (index < made.caseLines.length - 1 ? ',' : ''));
  });
  lines.push(']}');
  return `${lines.join('\n')}\n`;
}

// Loading the site's code ----------------------------------------------------------------

/**
 * Loads the site's modules and runs every family.
 * @returns {Promise<Array<{ family: string, minCases: number, madeFrom: Array<{ path: string, sha256: string }>, caseLines: string[] }>>}
 */
async function makeAll() {
  // The site is built with the forecast's own setting for the day after a winter closing
  // (web/vite.config.ts), which its code reads as a global: without it the site's panel would say
  // here what no visitor reads. Before the hooks below, which take every load for the site's.
  const { dayAfterLent } = await import('../../web/tools/day-after-switch.ts');
  globalThis.__DAY_AFTER_LENT__ = dayAfterLent();
  const { reported, siteRoot } = await import('./node-register.mjs');
  /** @type {Map<string, Set<string>>} which site file imports which */
  const imports = new Map();
  /** @type {Set<string>} */
  const loaded = new Set();
  const takeReports = () => {
    for (const message of reported()) {
      if (message.kind === 'load') loaded.add(message.path);
      if (message.kind === 'import') {
        if (!imports.has(message.from)) imports.set(message.from, new Set());
        imports.get(message.from).add(message.to);
      }
    }
  };

  // The zone list comes first: two families mark the zone names the site accepts and the
  // list does not hold.
  const mapDayFile = join(siteRoot, 'data', 'map-day.ts');
  let zoneNames;
  try {
    zoneNames = zoneList(await import(pathToFileURL(mapDayFile).href));
  } catch (error) {
    if (error instanceof Stop) throw error;
    takeReports();
    throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(mapDayFile)}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const context = { zoneNames, onList: new Set(zoneNames) };

  // The bounds and the land map the map's limits read, written into MapView.swift.
  const geoFile = join(siteRoot, 'map', 'basemap', 'us-geo.ts');
  const reachFile = join(siteRoot, 'map', 'basemap', 'us-reach.ts');
  let land;
  try {
    land = landBlock((await import(pathToFileURL(geoFile).href)).US_BOUNDS, (await import(pathToFileURL(reachFile).href)).US_LAND);
  } catch (error) {
    if (error instanceof Stop) throw error;
    takeReports();
    throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(reachFile)}: ${error instanceof Error ? error.message : String(error)}`);
  }

  const made = [];
  for (const spec of FAMILIES) {
    /** @type {Record<string, unknown>} */
    const site = {};
    for (const name of spec.modules) {
      const file = join(siteRoot, ...name.split('/'));
      try {
        site[name] = await import(pathToFileURL(file).href);
      } catch (error) {
        takeReports();
        throw new Stop(EXIT_CANNOT_LOAD, `${repoPath(file)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    takeReports();

    let cases;
    try {
      cases = await spec.cases(site, context);
    } catch (error) {
      if (error instanceof Stop) throw error;
      throw new Stop(
        EXIT_CANNOT_LOAD,
        `the family '${spec.family}' could not be run: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const caseLines = cases.map((one, index) => canonical(one, `${spec.family} case ${index}`));

    // Every site file this family's modules pulled in, found by following the imports.
    const files = new Set();
    const queue = spec.modules.map((name) => join(siteRoot, ...name.split('/')));
    while (queue.length > 0) {
      const file = queue.pop();
      if (files.has(file)) continue;
      files.add(file);
      for (const next of imports.get(file) ?? []) queue.push(next);
    }
    const madeFrom = [...files]
      .map((file) => ({
        path: repoPath(file),
        sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
      }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

    made.push({ family: spec.family, minCases: spec.minCases, maxBytes: spec.maxBytes, madeFrom, caseLines });
  }

  // Nothing may have been loaded from outside what the words watch covers: neither a file
  // the hooks saw loaded, nor a module this generator imports, nor any file in the resolved
  // import graph (the set made_from is built from), wherever it lies, inside web/ or not.
  // Each is judged by its real file: a symbolic link inside web/src, to a file or through a
  // folder, counts where it points, since that is the file Node reads.
  const everyFile = new Set(loaded);
  everyFile.add(mapDayFile);
  everyFile.add(geoFile);
  everyFile.add(reachFile);
  for (const spec of FAMILIES) for (const name of spec.modules) everyFile.add(join(siteRoot, ...name.split('/')));
  for (const [from, targets] of imports) {
    everyFile.add(from);
    for (const to of targets) everyFile.add(to);
  }
  const outside = [...new Set([...everyFile].map(realFile))]
    .map(repoPath)
    .filter((path) => !path.startsWith(WATCHED_FOLDER) && !WATCHED_FILES.includes(path))
    .sort();
  if (outside.length > 0) {
    throw new Stop(
      EXIT_OUTSIDE_WATCH,
      `loaded from outside ${WATCHED_FOLDER} and ${WATCHED_FILES.join(', ')}, which the words watch does not cover:\n  ${outside.join('\n  ')}`,
    );
  }
  return { made, zoneNames, land };
}

/** The text of ZoneNames.swift. */
function zoneNamesText(names) {
  const lines = [
    '// ZoneNames.swift: written by ios/tools/gen-golden.mjs. Generated: do not edit.',
    '//',
    "// The time zone names the app accepts (item 27 of the M0 spec). A name is a time zone only",
    "// if it is on this list, letter for letter, and this machine's Foundation knows it. The",
    "// candidates are Node's own zone names, UTC and the long US spellings Node leaves out; each",
    "// is kept only if the site's isTimeZone accepts it (web/src/data/map-day.ts), so the list is",
    "// never wider than the site. `gen-golden.mjs --check` compares this file whole.",
    '',
    'enum ZoneNames {',
    '    static let all: Set<String> = [',
    ...names.map((name) => `        ${quote(name)},`),
    '    ]',
    '}',
  ];
  return `${lines.join('\n')}\n`;
}

/** A number as a Swift literal of the land block: the shortest form that reads back as it, with no exponent. */
function swiftNumber(value, where) {
  const text = String(value);
  if (!Number.isFinite(value) || !/^-?[0-9]+(?:\.[0-9]+)?$/.test(text)) {
    throw new Stop(EXIT_CANNOT_LOAD, `${where} is ${text}, which the land block does not write`);
  }
  return text;
}

/**
 * The block of MapView.swift between LAND_BEGIN and LAND_END: the site's US_BOUNDS and every
 * run of US_LAND, as the site's own module holds them.
 */
function landBlock(bounds, usLand) {
  if (!Array.isArray(bounds) || bounds.length !== 4) throw new Stop(EXIT_CANNOT_LOAD, 'US_BOUNDS is not west, south, east, north');
  if (typeof usLand !== 'object' || usLand === null || !Array.isArray(usLand.runs)) throw new Stop(EXIT_CANNOT_LOAD, 'US_LAND has no runs');
  const lines = [
    LAND_BEGIN,
    '    //',
    "    // The site's US_BOUNDS (web/src/map/basemap/us-geo.ts): west, south, east, north of the",
    '    // bundled continental US lines, in degrees.',
    `    static let usBounds: [Double] = [${bounds.map((value, index) => swiftNumber(value, `US_BOUNDS[${index}]`)).join(', ')}]`,
    '',
    "    // The site's US_LAND.runs (web/src/map/basemap/us-reach.ts): band by band of latitude,",
    '    // the pieces of land in it as west, east, south, north quadruples in degrees.',
    '    static let usLandRuns: [[Double]] = [',
    ...usLand.runs.map((run, index) => {
      if (!Array.isArray(run) || run.length % 4 !== 0) throw new Stop(EXIT_CANNOT_LOAD, `US_LAND.runs[${index}] is not a list of quadruples`);
      return `        [${run.map((value, k) => swiftNumber(value, `US_LAND.runs[${index}][${k}]`)).join(', ')}],`;
    }),
    '    ]',
    LAND_END,
  ];
  return lines.join('\n');
}

/** The land block in MapView.swift's text: its start and end, or null where its two lines are not there once each. */
function landBlockIn(text) {
  const begin = text.indexOf(`${LAND_BEGIN}\n`);
  const end = text.indexOf(`\n${LAND_END}\n`);
  if (begin < 0 || end < begin || text.indexOf(`${LAND_BEGIN}\n`, begin + 1) >= 0 || text.indexOf(`\n${LAND_END}\n`, end + 1) >= 0) return null;
  return { start: begin, stop: end + 1 + LAND_END.length };
}

/** The sha256 the rules version keeps: every family's name and case lines, in name order. */
function rulesDigest(made) {
  const hash = createHash('sha256');
  const families = [...made].sort((a, b) => (a.family < b.family ? -1 : a.family > b.family ? 1 : 0));
  for (const one of families) {
    hash.update(`${one.family}\n`);
    for (const line of one.caseLines) hash.update(`${line}\n`);
  }
  return hash.digest('hex');
}

/** The text of rules-version.json. */
function rulesVersionText(number, sha256) {
  return `{"number": ${number}, "sha256": ${quote(sha256)}}\n`;
}

/** The committed rules version, or null where there is none or it does not read. */
function readRulesVersion() {
  if (!existsSync(RULES_VERSION)) return null;
  let value;
  try {
    value = JSON.parse(readFileSync(RULES_VERSION, 'utf8'));
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== 'number' || keys[1] !== 'sha256') return null;
  if (!Number.isSafeInteger(value.number) || value.number < 1) return null;
  if (typeof value.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(value.sha256)) return null;
  return { number: value.number, sha256: value.sha256 };
}

// Checking -------------------------------------------------------------------------------

function shorten(text) {
  return text.length <= 300 ? text : `${text.slice(0, 300)}... (${text.length} characters)`;
}

/**
 * Where two JSON values first differ, as a path and the two values there; null when
 * they are the same.
 * @param {unknown} committed
 * @param {unknown} now
 * @param {string} path
 * @returns {{ path: string, committed: string, now: string } | null}
 */
function firstDifference(committed, now, path) {
  const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
  if (Array.isArray(committed) && Array.isArray(now)) {
    for (let index = 0; index < Math.max(committed.length, now.length); index += 1) {
      const found = firstDifference(committed[index], now[index], `${path}[${index}]`);
      if (found !== null) return found;
    }
    return null;
  }
  if (isObject(committed) && isObject(now)) {
    for (const key of [...new Set([...Object.keys(committed), ...Object.keys(now)])].sort()) {
      const found = firstDifference(committed[key], now[key], path === '' ? key : `${path}.${key}`);
      if (found !== null) return found;
    }
    return null;
  }
  if (committed === now) return null;
  const show = (value) => (value === undefined ? '(nothing)' : shorten(JSON.stringify(value)));
  return { path: path === '' ? '(the whole case)' : path, committed: show(committed), now: show(now) };
}

/**
 * Compares what was made with what is committed. Prints what differs.
 * @returns {boolean} true when every answer matches
 */
function check(made) {
  let same = true;
  const wanted = new Set(made.map((one) => `${one.family}.json`));
  const present = existsSync(GOLDEN) ? readdirSync(GOLDEN).filter((name) => name.endsWith('.json')) : [];
  for (const name of present.sort()) {
    if (!wanted.has(name)) {
      say(`differs: golden/${name} is committed, and no family makes it`);
      same = false;
    }
  }

  for (const one of made) {
    const path = join(GOLDEN, `${one.family}.json`);
    if (!existsSync(path)) {
      say(`differs: ${one.family}: golden/${one.family}.json is not committed`);
      same = false;
      continue;
    }
    let committed;
    try {
      committed = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      say(`differs: ${one.family}: the committed file does not parse (${error instanceof Error ? error.message : error})`);
      same = false;
      continue;
    }
    const committedSources = new Map(
      (Array.isArray(committed.made_from) ? committed.made_from : []).map((source) => [source.path, source.sha256]),
    );
    const changedSources = [];
    for (const source of one.madeFrom) {
      if (!committedSources.has(source.path)) changedSources.push(`${source.path} (now loaded)`);
      else if (committedSources.get(source.path) !== source.sha256) changedSources.push(source.path);
    }
    for (const path of committedSources.keys()) {
      if (!one.madeFrom.some((source) => source.path === path)) changedSources.push(`${path} (no longer loaded)`);
    }

    const problems = [];
    if (committed.family !== one.family) problems.push(`the file says family '${committed.family}'`);
    if (committed.min_cases !== one.minCases) {
      problems.push(`min_cases is ${committed.min_cases} in the file and ${one.minCases} in the generator`);
    }
    const committedCases = Array.isArray(committed.cases) ? committed.cases : [];
    const committedLines = committedCases.map((value, index) => canonical(value, `${one.family} committed case ${index}`));
    const most = Math.max(committedLines.length, one.caseLines.length);
    for (let index = 0; index < most; index += 1) {
      if (committedLines[index] !== one.caseLines[index]) {
        const where =
          committedLines[index] === undefined || one.caseLines[index] === undefined
            ? null
            : firstDifference(committedCases[index], JSON.parse(one.caseLines[index]), '');
        problems.push(
          where === null
            ? `case ${index} is the first that differs\n    committed: ${shorten(committedLines[index] ?? '(no such case)')}\n    the site now: ${shorten(one.caseLines[index] ?? '(no such case)')}`
            : `case ${index} is the first that differs, at ${where.path}\n    committed: ${where.committed}\n    the site now: ${where.now}`,
        );
        break;
      }
    }

    if (problems.length > 0) {
      same = false;
      say(`differs: ${one.family}: ${problems.join('; ')}`);
      if (changedSources.length > 0) {
        say(`  site files changed since this golden file was made:\n    ${changedSources.join('\n    ')}`);
      } else {
        say('  no site file this family loads has changed since the golden file was made');
      }
    } else {
      for (const path of changedSources) say(`note: ${path} changed, no answer changed`);
    }
  }
  return same;
}

// Main -----------------------------------------------------------------------------------

async function main(argv) {
  if (!nodeIsNewEnough()) {
    throw new Stop(EXIT_USAGE, `this needs Node 22.18 or newer to load the site's TypeScript; this is ${process.versions.node}`);
  }
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== '--check')) {
    throw new Stop(EXIT_USAGE, 'usage: node ios/tools/gen-golden.mjs [--check]');
  }
  const checking = argv[0] === '--check';

  const started = Date.now();
  const { made, zoneNames, land } = await makeAll();
  const zoneText = zoneNamesText(zoneNames);
  const mapViewText = existsSync(MAP_VIEW_SWIFT) ? readFileSync(MAP_VIEW_SWIFT, 'utf8') : '';
  const landAt = landBlockIn(mapViewText);
  if (landAt === null) {
    throw new Stop(EXIT_USAGE, `${repoPath(MAP_VIEW_SWIFT)} has no land block: one line '${LAND_BEGIN.trim()}' and, below it, one line '${LAND_END.trim()}'`);
  }
  say(`zones: ${zoneNames.length} names on the list`);
  for (const one of made) {
    say(`${one.family}: ${one.caseLines.length} cases`);
    if (one.caseLines.length < one.minCases) {
      throw new Stop(EXIT_DIFFERS, `the family '${one.family}' has ${one.caseLines.length} cases, below its minimum of ${one.minCases}`);
    }
    if (one.maxBytes !== undefined) {
      const bytes = Buffer.byteLength(fileText(one));
      say(`${one.family}: ${bytes} bytes (at most ${one.maxBytes})`);
      if (bytes > one.maxBytes) {
        throw new Stop(EXIT_DIFFERS, `the family '${one.family}' is ${bytes} bytes, above its cap of ${one.maxBytes}`);
      }
    }
  }
  const digest = rulesDigest(made);
  const committedRules = readRulesVersion();

  if (checking) {
    const zonesSame = existsSync(ZONE_NAMES) && readFileSync(ZONE_NAMES, 'utf8') === zoneText;
    if (!zonesSame) say(`differs: ${repoPath(ZONE_NAMES)} is not the zone list the site's code gives now`);
    const rulesSame = committedRules !== null && committedRules.sha256 === digest;
    if (committedRules === null) {
      say(`differs: ${repoPath(RULES_VERSION)} is missing or is not {"number": a whole number from 1, "sha256": 64 hex digits}`);
    } else if (!rulesSame) {
      say(`differs: the rules version's sha256 is ${committedRules.sha256} in ${repoPath(RULES_VERSION)} and ${digest} over the families now: an answer changed, so make the files again and raise the rules version`);
    }
    const landSame = mapViewText.slice(landAt.start, landAt.stop) === land;
    if (!landSame) say(`differs: the land block of ${repoPath(MAP_VIEW_SWIFT)} is not the site's US_BOUNDS and US_LAND now`);
    if (!check(made) || !zonesSame || !rulesSame || !landSame) {
      throw new Stop(
        EXIT_DIFFERS,
        "an answer of the site's code differs from the committed golden files. Make them again (node ios/tools/gen-golden.mjs) and update the Swift port",
      );
    }
    say(`golden: ${made.length} ${made.length === 1 ? 'family matches' : 'families match'} the site's code, the zone list and the land block, and rules version ${committedRules.number} (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
    return;
  }

  mkdirSync(GOLDEN, { recursive: true });
  const stale = readdirSync(GOLDEN).filter(
    (name) => name.endsWith('.json') && !made.some((one) => `${one.family}.json` === name),
  );
  if (stale.length > 0) {
    throw new Stop(EXIT_DIFFERS, `no family makes these files in golden/: ${stale.join(', ')}. Remove them`);
  }
  for (const one of made) writeFileSync(join(GOLDEN, `${one.family}.json`), fileText(one));
  mkdirSync(dirname(ZONE_NAMES), { recursive: true });
  writeFileSync(ZONE_NAMES, zoneText);
  writeFileSync(MAP_VIEW_SWIFT, mapViewText.slice(0, landAt.start) + land + mapViewText.slice(landAt.stop));
  const sameRules = committedRules !== null && committedRules.sha256 === digest;
  const number = sameRules ? committedRules.number : (committedRules?.number ?? 0) + 1;
  writeFileSync(RULES_VERSION, rulesVersionText(number, digest));
  if (!sameRules) {
    say(`rules version: ${committedRules === null ? 'none was committed' : `was ${committedRules.number}`}, now ${number}: set RulesVersion.number in ${repoPath(RULES_VERSION_SWIFT)} to ${number} in the same commit`);
  }
  say(`golden: wrote ${made.length} ${made.length === 1 ? 'file' : 'files'}, the zone list, the land block and rules version ${number} (zone ${process.env.TZ}, ${Date.now() - started} ms)`);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  if (error instanceof Stop) {
    if (error.code === EXIT_CANNOT_LOAD) say("could not load the site's code");
    say(`gen-golden: ${error.message}`);
    process.exitCode = error.code;
  } else {
    // Anything unforeseen is a fault of this script or of the site's code under it, never
    // a changed word: it gets the loader's exit code, not the words message.
    say("could not load the site's code");
    say(`gen-golden: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exitCode = EXIT_CANNOT_LOAD;
  }
}

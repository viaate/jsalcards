// sync-fixtures.mjs: the pipeline's synthetic test files, copied byte for byte into the
// iPhone app's test fixtures, so the Swift tests read exactly what the pipeline and the site
// are tested with; and the picture tour's fixtures, written into the debug tour's code.
//
//   node ios/tools/sync-fixtures.mjs            copy them, and write the tour's file
//   node ios/tools/sync-fixtures.mjs --check    write nothing; fail if a copy or the
//                                               tour's file differs
//
// The copies sit in ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/site/, under the
// same names they have under pipeline/tests/. They are never edited by hand. Every school
// and district in them is made up.
//
// The tour's fixtures (M1 5.1, M3 5.1) are the files under Fixtures/tour/, the source: every
// file at any depth and of every kind (M1's three .json files; from M3 the map's school
// archive, tiles/tour-map-schools.pmtiles). The app holds no resource of them:
// ios/SnowlightKit/Sources/SnowlightKit/Tour/TourFixtures.swift holds each as the base64
// text of its bytes, on one line in one literal, every line of code inside one `#if DEBUG`
// block, so a release build holds none of them (ios/tools/build.sh looks). A fixture's name
// there is its path under Fixtures/tour/, with `.json` dropped (so M1's names stay
// "tour-closed" and the rest); any other file keeps its whole path, such as
// "tiles/tour-map-schools.pmtiles". That file is written here and never edited by hand.
//
// Some of the tour's word files (ios/tools/tour-words/, TOUR_WORDS below) are copied under
// Fixtures/tour-words/, byte for byte and by the same names: a core test may read nothing of the
// machine but its own bundle, and TourWordsTests.swift holds each to the model's own words, so
// that a wrong word file fails on Linux and not first on a Mac. The source is
// ios/tools/tour-words/; the copies are never edited by hand.
//
// Exit codes:
//   0  every copy matches (or, when copying, every file was copied and the tour's written)
//   1  a copy differs from its source, is missing, or a file there is not one of the copies;
//      or the tour's file differs from what its fixtures make, or is missing
//   3  wrong usage, or a source file is missing
//
// Node's built-in modules only: it needs no `npm ci`.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const SOURCE = join(REPO, 'pipeline', 'tests');
const TARGET = join(REPO, 'ios', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'site');
/** The tour's fixtures, the source (M1 5.1). */
const TOUR_SOURCE = join(REPO, 'ios', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'tour');
/** The debug tour's file that holds them (M1 5.1). */
const TOUR_FILE = 'ios/SnowlightKit/Sources/SnowlightKit/Tour/TourFixtures.swift';

/** The files copied, named from pipeline/tests/. `*` stands for every .json file in a folder. */
const FILES = [
  'schemas/examples/synthetic-closings.json',
  'schemas/examples/synthetic-predictions.json',
  'schemas/examples/synthetic-live-season.json',
  'schemas/examples/synthetic-standing.json',
  'schemas/examples/synthetic-habits.json',
  'schemas/examples/synthetic-directory-edition.json',
  'live/golden/*',
  'predict/golden/late_alert_predictions.json',
  'predict/golden/watch_predictions.json',
  'predict/golden/synthetic_predictions.json',
  'predict/golden/habit_rows.json',
];

/** The tour's word files, and where the ones the core tests hold are copied. */
const WORDS_SOURCE = join(REPO, 'ios', 'tools', 'tour-words');
const WORDS_TARGET = join(REPO, 'ios', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'tour-words');
/** Those word files, named from ios/tools/tour-words/. TourWordsTests.swift holds each to the model, or a dark one to its light one. */
const TOUR_WORDS = [
  'dark-myschool-cant-reach.txt',
  'dark-myschool-late.txt',
  'dark-pick-first.txt',
  'duo/light-myschool-pick-first.txt',
  'duo/light-myschool-why.txt',
  'light-myschool-cant-reach-named.txt',
  'light-myschool-cant-reach.txt',
  'light-myschool-closed-cold.txt',
  'light-myschool-late.txt',
  // What is outside the school now.
  'light-myschool-now-chance.txt',
  'light-myschool-now-closed.txt',
  'light-myschool-now-delayed.txt',
  'light-myschool-now-nothing.txt',
  'light-myschool-now-why.txt',
  'light-myschool-now-why-rows.txt',
  'light-search-now-saved.txt',
  'light-myschool-open-town.txt',
  'light-myschool-slow.txt',
  'light-myschool-why-late.txt',
  'light-myschool-why-after.txt',
  'dark-myschool-why-after.txt',
  'light-pick-first.txt',
  'light-pick-town.txt',
  // The map of tomorrow's chances, a school open by its own word, and the share cards.
  'light-map-chance.txt',
  'dark-map-chance.txt',
  'light-myschool-opens.txt',
  'dark-myschool-opens.txt',
  'light-myschool-opens-chance.txt',
  'light-card-closed-story.txt',
  'light-card-closed-post.txt',
  'light-card-delayed-story.txt',
  'light-card-delayed-post.txt',
  'light-card-night-story.txt',
  'light-card-night-post.txt',
  // "How cooked are you", at three places of the scale, on a closed day, on another school's page and beside the why.
  'dark-myschool-cooked-1.txt',
  'dark-myschool-cooked-5.txt',
  'dark-myschool-cooked-closed.txt',
  'dark-school-page-cooked.txt',
  'light-cooked-chat.txt',
  'light-cooked-story.txt',
  'light-myschool-before-why-rows.txt',
  'light-myschool-cooked-1.txt',
  'light-myschool-cooked-3.txt',
  'light-myschool-cooked-5.txt',
  'light-myschool-cooked-closed.txt',
  'light-myschool-cooked-why-rows.txt',
  'light-myschool-cooked-why.txt',
  'light-school-page-cooked.txt',
  // Call it's, every state of -tour.callit.
  'light-callit-free.txt',
  'dark-callit-free.txt',
  'light-callit-picked.txt',
  'dark-callit-picked.txt',
  'duo/light-callit-picked.txt',
  'light-callit-chosen.txt',
  'dark-callit-chosen.txt',
  'light-callit-chosen-ax5.txt',
  'light-callit-on.txt',
  'dark-callit-on.txt',
  'light-callit-on-ax5.txt',
  'light-callit-sold.txt',
  'dark-callit-sold.txt',
  'light-callit-won.txt',
  'dark-callit-won.txt',
  'light-callit-closed.txt',
  'dark-callit-closed.txt',
  'light-callit-waits.txt',
  'dark-callit-waits.txt',
  'light-callit-told.txt',
  'dark-callit-told.txt',
  'light-callit-asks.txt',
  'dark-callit-asks.txt',
  'light-callit-first.txt',
  'dark-callit-first.txt',
  'light-callit-first-ax5.txt',
  'light-callit-used.txt',
  'dark-callit-used.txt',
  'light-callit-how.txt',
  'dark-callit-how.txt',
  'light-callit-how-ax5.txt',
  'light-callit-rules.txt',
  'dark-callit-rules.txt',
  'light-callit-detail.txt',
  'dark-callit-detail.txt',
  'light-callit-back.txt',
  'dark-callit-back.txt',
  'light-callit-break.txt',
  'dark-callit-break.txt',
  'light-callit-town.txt',
  'dark-callit-town.txt',
  // The friends on it, every state of -tour.friends.
  'light-callit-friends-unpicked.txt',
  'light-callit-friends-before.txt',
  'light-callit-friends-looked.txt',
  'dark-callit-friends-looked.txt',
  'light-callit-friends-looked-ax5.txt',
  'light-callit-friends-told.txt',
  'light-callit-friends-ten.txt',
  'light-callit-friends-make.txt',
  'light-callit-friends-ready.txt',
  'light-callit-friends-join.txt',
  'light-callit-friends-refused.txt',
  'light-settings-rename.txt',
  'light-search-saved.txt',
  'light-search.txt',
  // Dark pictures and their light ones, whose words are the same.
  'dark-callit.txt',
  'light-callit.txt',
  'dark-map-lights.txt',
  'light-map-lights.txt',
  'dark-map-now-saved.txt',
  'light-map-now-saved.txt',
  'dark-map-offline.txt',
  'light-map-offline.txt',
  'dark-map-quiet.txt',
  'light-map-quiet.txt',
  'dark-map-saved.txt',
  'light-map-saved.txt',
  'dark-map-unreached.txt',
  'light-map-unreached.txt',
  'dark-map-updated.txt',
  'light-map-updated.txt',
  'dark-map.txt',
  'light-map.txt',
  'dark-myschool-beside.txt',
  'light-myschool-beside.txt',
  'dark-myschool-chance-delay.txt',
  'light-myschool-chance-delay.txt',
  'dark-myschool-chance.txt',
  'light-myschool-chance.txt',
  'dark-myschool-closed-friday.txt',
  'light-myschool-closed-friday.txt',
  'dark-myschool-closed-next.txt',
  'light-myschool-closed-next.txt',
  'dark-myschool-closed.txt',
  'light-myschool-closed.txt',
  'dark-myschool-days.txt',
  'light-myschool-days.txt',
  'dark-myschool-delayed.txt',
  'light-myschool-delayed.txt',
  'dark-myschool-details.txt',
  'light-myschool-details.txt',
  'dark-myschool-early-posted.txt',
  'light-myschool-early-posted.txt',
  'dark-myschool-early.txt',
  'light-myschool-early.txt',
  'dark-myschool-evening.txt',
  'light-myschool-evening.txt',
  'dark-myschool-live.txt',
  'light-myschool-live.txt',
  'dark-myschool-loading.txt',
  'light-myschool-loading.txt',
  'dark-myschool-map.txt',
  'light-myschool-map.txt',
  'dark-myschool-night.txt',
  'light-myschool-night.txt',
  'dark-myschool-note.txt',
  'light-myschool-note.txt',
  'dark-myschool-nothing.txt',
  'light-myschool-nothing.txt',
  'dark-myschool-now-chance.txt',
  'dark-myschool-now-closed.txt',
  'dark-myschool-now-delayed.txt',
  'dark-myschool-now-nothing.txt',
  'dark-myschool-now-others.txt',
  'light-myschool-now-others.txt',
  'dark-myschool-now-why.txt',
  'dark-myschool-now-why-rows.txt',
  'dark-myschool-open-closed.txt',
  'light-myschool-open-closed.txt',
  'dark-myschool-others.txt',
  'light-myschool-others.txt',
  'dark-myschool-remote.txt',
  'light-myschool-remote.txt',
  'dark-myschool-season.txt',
  'light-myschool-season.txt',
  'dark-myschool-tomorrow.txt',
  'light-myschool-tomorrow.txt',
  'dark-myschool-why.txt',
  'light-myschool-why.txt',
  'dark-pick.txt',
  'light-pick.txt',
  'dark-search-now-saved.txt',
  'dark-search-saved.txt',
  'dark-search.txt',
  'dark-settings.txt',
  'light-settings.txt',
];

/** The server's examples of a group of friends and its list of made-up names, held to the app's own (FriendsBookTests.swift). */
const FRIENDS_TARGET = join(REPO, 'ios', 'SnowlightCore', 'Tests', 'SnowlightCoreTests', 'Fixtures', 'friends');
const FRIENDS = [['api/test/friends-golden.json', 'golden.json'], ['api/src/friend-names.json', 'names.json']];

/**
 * The copies of the server's two files that differ. The server's part for friends (api/src/friends.ts) is joined on a branch
 * of its own: until it is here with them, there is nothing to hold the copies to, and that is said.
 */
function friendsDiffering(copies) {
  if (!existsSync(join(REPO, 'api', 'src', 'friends.ts'))) {
    say("fixtures: the server's part for friends is not on this branch, so its two copies are not compared");
    return [];
  }
  return FRIENDS.filter(([from, to]) => {
    const source = readFileSync(join(REPO, ...from.split('/')));
    const copy = join(FRIENDS_TARGET, to);
    if (copies) writeFileSync(copy, source);
    return !existsSync(copy) || !source.equals(readFileSync(copy));
  }).map(([from, to]) => `friends/${to} is not a copy of ${from}`);
}

function say(line) {
  process.stdout.write(`${line}\n`);
}

/** Every file the list names, sorted, as paths under pipeline/tests/ with forward slashes. */
function wanted() {
  const names = [];
  for (const entry of FILES) {
    if (entry.endsWith('/*')) {
      const folder = entry.slice(0, -2);
      const found = readdirSync(join(SOURCE, ...folder.split('/')))
        .filter((name) => name.endsWith('.json'))
        .sort();
      if (found.length === 0) throw new Error(`no .json file in pipeline/tests/${folder}`);
      for (const name of found) names.push(`${folder}/${name}`);
    } else {
      names.push(entry);
    }
  }
  for (const name of names) {
    if (!existsSync(join(SOURCE, ...name.split('/')))) throw new Error(`pipeline/tests/${name} is missing`);
  }
  return names.sort();
}

/** Every file under a folder, at any depth, as paths under it with forward slashes, sorted. */
function filesUnder(folder, base = folder) {
  const names = [];
  for (const name of readdirSync(folder).sort()) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) names.push(...filesUnder(path, base));
    else names.push(relative(base, path).split(sep).join('/'));
  }
  return names.sort();
}

/** The two folders of copies: where each comes from, the names, and what they are called here. */
function copies() {
  for (const name of TOUR_WORDS) {
    if (!existsSync(join(WORDS_SOURCE, ...name.split('/')))) throw new Error(`ios/tools/tour-words/${name} is missing`);
  }
  return [
    { source: SOURCE, from: 'pipeline/tests', target: TARGET, to: 'site', names: wanted() },
    { source: WORDS_SOURCE, from: 'ios/tools/tour-words', target: WORDS_TARGET, to: 'tour-words', names: TOUR_WORDS },
  ];
}

/** The files now in a folder of copies that are none of its copies. */
function extras({ target, names }) {
  return existsSync(target) ? filesUnder(target).filter((name) => !names.includes(name)) : [];
}

/**
 * The tour's fixtures: every file under Fixtures/tour/, at any depth and of every kind, by
 * name (its path there, `.json` dropped), sorted by path.
 */
function tourFixtures() {
  if (!existsSync(TOUR_SOURCE)) throw new Error('ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/ is missing');
  const paths = filesUnder(TOUR_SOURCE);
  if (paths.length === 0) throw new Error('no file under Fixtures/tour/');
  return paths.map((path) => {
    const name = path.endsWith('.json') ? path.slice(0, -'.json'.length) : path;
    // Each part of the path: letters, digits and hyphens, the last with one extension.
    if (!/^([A-Za-z0-9-]+\/)*[A-Za-z0-9-]+(\.[A-Za-z0-9]+)?$/.test(name)) {
      throw new Error(`Fixtures/tour/${path}: a fixture's path is letters, digits and hyphens, folders and one extension only`);
    }
    return { name, base64: readFileSync(join(TOUR_SOURCE, ...path.split('/'))).toString('base64') };
  });
}

/** The text of Tour/TourFixtures.swift for these fixtures. */
function tourFile(fixtures) {
  const lines = [
    '// The picture tour\'s fixtures: My School\'s (M1 5.1) and the map\'s (M3 5.1). Debug builds',
    '// only: nothing in this folder exists in a release build, and no package holds the fixtures',
    '// as a resource.',
    '//',
    '// Written by ios/tools/sync-fixtures.mjs from every file under',
    '// ios/SnowlightCore/Tests/SnowlightCoreTests/Fixtures/tour/, the source: each fixture is the',
    '// base64 text of that file\'s bytes, on one line, by its path there (`.json` dropped).',
    '// Never edited by hand;',
    '// `node ios/tools/sync-fixtures.mjs --check` fails when this file differs from its fixtures.',
    '',
    '#if DEBUG',
    '',
    'import Foundation',
    '',
    '/// The tour\'s fixtures, each by its path under Fixtures/tour/ (`.json` dropped): M1\'s by the',
    '/// name -tour.fixture gives it.',
    'enum TourFixtures {',
    '    /// The bytes of the fixture of this name, or nil when there is none.',
    '    static func bytes(named name: String) -> Data? {',
    '        switch name {',
  ];
  for (const { name, base64 } of fixtures) {
    lines.push(`        case "${name}":`);
    lines.push(`            return Data(base64Encoded: "${base64}")`);
  }
  lines.push(
    '        default:',
    '            return nil',
    '        }',
    '    }',
    '}',
    '',
    '#endif',
  );
  return `${lines.join('\n')}\n`;
}

function main(argv) {
  if (argv.length > 1 || (argv.length === 1 && argv[0] !== '--check')) {
    say('usage: node ios/tools/sync-fixtures.mjs [--check]');
    return 3;
  }
  const checking = argv[0] === '--check';
  let folders;
  let tour;
  let tourCount = 0;
  let tourNames = [];
  try {
    folders = copies();
    const fixtures = tourFixtures();
    tourCount = fixtures.length;
    tourNames = fixtures.map((fixture) => fixture.name);
    tour = tourFile(fixtures);
  } catch (error) {
    say(`sync-fixtures: ${error instanceof Error ? error.message : String(error)}`);
    return 3;
  }

  const [site, words] = folders;
  if (checking) {
    const differing = new Set();
    for (const folder of folders) {
      const { source, from, target, to, names } = folder;
      for (const name of names) {
        const copy = join(target, ...name.split('/'));
        if (!existsSync(copy)) {
          say(`differs: ${to}/${name} is missing (${from}/${name})`);
          differing.add(folder);
        } else if (!readFileSync(join(source, ...name.split('/'))).equals(readFileSync(copy))) {
          say(`differs: ${to}/${name} is not a copy of ${from}/${name}`);
          differing.add(folder);
        }
      }
      for (const name of extras(folder)) {
        say(`differs: ${to}/${name} is not one of the copies`);
        differing.add(folder);
      }
    }
    const tourPath = join(REPO, ...TOUR_FILE.split('/'));
    let tourSame = true;
    if (!existsSync(tourPath)) {
      say(`differs: ${TOUR_FILE} is missing`);
      tourSame = false;
    } else if (readFileSync(tourPath, 'utf8') !== tour) {
      say(`differs: ${TOUR_FILE} is not what Fixtures/tour/ makes`);
      tourSame = false;
    }
    if (differing.has(site)) {
      say('A shared fixture changed. Copy them again (node ios/tools/sync-fixtures.mjs), make the golden files again (node ios/tools/gen-golden.mjs) and update the Swift port.');
    }
    if (differing.has(words)) {
      say('A word file of the tour and its copy differ. Copy it again (node ios/tools/sync-fixtures.mjs); the source is ios/tools/tour-words/, and TourWordsTests.swift holds it to the model.');
    }
    if (!tourSame) {
      say(`The tour's fixtures and ${TOUR_FILE} differ. Write it again (node ios/tools/sync-fixtures.mjs); it is never edited by hand.`);
    }
    const friends = friendsDiffering(false);
    for (const line of friends) say(`differs: ${line}. Copy it again (node ios/tools/sync-fixtures.mjs).`);
    if (differing.size > 0 || !tourSame || friends.length > 0) return 1;
    say(`fixtures: ${site.names.length} copies match the pipeline's files, ${words.names.length} the tour's word files; ${TOUR_FILE} matches Fixtures/tour/ (${tourCount} files: ${tourNames.join(', ')})`);
    return 0;
  }

  let removed = 0;
  for (const folder of folders) {
    const { source, target, names } = folder;
    for (const name of extras(folder)) {
      rmSync(join(target, ...name.split('/')));
      removed += 1;
    }
    for (const name of names) {
      const copy = join(target, ...name.split('/'));
      mkdirSync(dirname(copy), { recursive: true });
      writeFileSync(copy, readFileSync(join(source, ...name.split('/'))));
    }
  }
  friendsDiffering(true);
  writeFileSync(join(REPO, ...TOUR_FILE.split('/')), tour);
  say(`fixtures: copied ${site.names.length + words.names.length} files${removed > 0 ? `, removed ${removed}` : ''}; wrote ${TOUR_FILE} (${tourCount} files: ${tourNames.join(', ')})`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
